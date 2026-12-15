// Продукт «Вечер» (система цветовых сочетаний, предпродажа до 12.12.2026):
// распознавание оплаты в вебхуках Prodamus и Lava, запись покупателя и письма.
// Покупатели лежат в KV «vecher:buyer:<email>» — 12.12.2026 им уходит доступ
// отдельной рассылкой. Оплата через ЮKassa (api/webhook.js) пишет туда же.
import crypto from 'node:crypto';
import { normEmail, STAFF_BOTH } from './access-core.mjs';

const VECHER_RE = /вечер/i; // «Вечер», «Вечерняя капсула» и т.п. — других продуктов с «вечер» в названии нет
// Запасной вариант, если на форме Prodamus общее название (как у «Системы имиджа»):
// о продукте говорит сумма — 1500 ₽ предпродажа, 1990 ₽ после 12.12.2026.
// Других продуктов с такими суммами через Prodamus нет (тарифы имиджа 4900–15900).
const GENERIC_NAME = 'доступ к обучающим материалам';
const VECHER_SUMS = new Set([1500, 1990]);

// Продукт Lava из ссылки оплаты на лендинге (/vecher → «Другие страны»).
export const VECHER_LAVA_PRODUCT = 'ab157579-523f-4f1e-b33c-91f8b9a86658';

function items(body) {
  return Array.isArray(body.products) ? body.products : Object.values(body.products || {});
}
function sumOf(v) {
  return Number(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.'));
}

// Оплата «Вечера» в уведомлении Prodamus: по названию позиции или заказа,
// а при общем названии — по сумме. Неизвестное не трогаем: его разберёт applyPayment.
export function isVecherProdamus(body) {
  if (!body || typeof body !== 'object') return false;
  const names = [body.order_num, ...items(body).map((it) => it && it.name)]
    .map((n) => String(n || '').trim())
    .filter(Boolean);
  if (names.some((n) => VECHER_RE.test(n))) return true;
  if (names.length && names.every((n) => n.toLowerCase() === GENERIC_NAME)) {
    const sum = sumOf(body.order_sum != null ? body.order_sum : (items(body)[0] || {}).sum);
    if (VECHER_SUMS.has(sum)) return true;
  }
  return false;
}

// Оплата «Вечера» в вебхуке Lava: только по id продукта/оффера. По названию не
// определяем — в клубных продуктах бота «вечер» встретиться не должен, но риск
// перехватить чужую оплату важнее. Если Lava шлёт только offerId, его id
// добавляем в переменную окружения VECHER_LAVA_OFFER_ID (виден в логах вебхука).
export function isVecherLava(body, offerIdEnv = '') {
  if (!body || typeof body !== 'object') return false;
  const productId = String((body.product && body.product.id) || body.productId || '');
  if (productId === VECHER_LAVA_PRODUCT) return true;
  return !!offerIdEnv && String(body.offerId || '') === offerIdEnv;
}

export function prodamusVecherFields(body) {
  const it = items(body)[0] || {};
  return {
    email: body.customer_email || '',
    orderId: String(body.order_id || body.order_num || ''),
    amount: String(body.order_sum != null ? body.order_sum : (it.sum != null ? it.sum : it.price) || ''),
  };
}

// Поля вебхука Lava v3: почта покупателя в buyer.email, id оплаты — contractId/id.
export function lavaVecherFields(body) {
  const amount = body.amount && typeof body.amount === 'object' ? body.amount.value : body.amount;
  return {
    email: (body.buyer && body.buyer.email) || body.email || '',
    orderId: String(body.contractId || body.id || ''),
    amount: String(amount != null ? amount : ''),
  };
}

// Записать покупателя предпродажи. Повтор того же уведомления (тот же orderId)
// ничего не меняет и писем не шлёт. Повторная покупка с другим заказом
// обновляет запись — уведомление о ней уходит, чтобы можно было вернуть дубль.
export async function applyVecherPayment(store, { email, orderId, amount, source }, now = new Date()) {
  const e = normEmail(email);
  if (!e) {
    await store.setJson('vecher:review:' + (orderId || now.getTime()), { reason: 'no-email', source, at: now.toISOString() });
    return { ok: true, skipped: 'no-email' };
  }
  if (!(await store.setNx('vecher_ord:' + (orderId || e), '1'))) return { ok: true, skipped: 'duplicate', email: e };
  const prev = await store.getJson('vecher:buyer:' + e);
  await store.setJson('vecher:buyer:' + e, {
    email: e,
    paymentId: orderId || '',
    amount: String(amount || ''),
    source: source || '',
    at: now.toISOString(),
  });
  return { ok: true, email: e, isNew: !prev, paymentId: orderId || '', amount: String(amount || ''), source: source || '' };
}

// Письмо покупателю после оплаты (единый шаблон для Prodamus, Lava и ЮKassa).
// С 12.12.2026 доступ открыт: письмо Милы «Ваш доступ открыт» с кнопкой на /vecher/app/ (вход по почте).
const PRESALE_HTML = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link href="https://fonts.googleapis.com/css2?family=PT+Serif&display=swap" rel="stylesheet">
<style>@media (max-width:620px){.pad{padding-left:26px !important;padding-right:26px !important}.title{font-size:46px !important}}</style></head>
<body style="margin:0;padding:0;background:#100C09;"><div style="display:none;max-height:0;overflow:hidden;">Дорогой друг! Спасибо, что Вы с нами.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#100C09;"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#100C09;">
<tr><td align="left" class="pad" style="padding:22px 48px;font-family:'PT Serif',Georgia,'Times New Roman',serif;font-size:12px;letter-spacing:.18em;text-transform:uppercase;color:#D4CBC0;">Мила Ушакова</td></tr>
<tr><td class="pad" background="https://raw.githubusercontent.com/yaolkhina-ship-it/mila-mnogosloynost-email-assets/main/vecher-otkryt-bg.jpg" bgcolor="#100C09" valign="top" style="background:#100C09 url('https://raw.githubusercontent.com/yaolkhina-ship-it/mila-mnogosloynost-email-assets/main/vecher-otkryt-bg.jpg') center top / cover no-repeat;background-image:url('https://raw.githubusercontent.com/yaolkhina-ship-it/mila-mnogosloynost-email-assets/main/vecher-otkryt-bg.jpg');background-size:cover;background-position:center top;padding:56px 48px 64px;"><p style="margin:0;font-family:'PT Serif',Georgia,'Times New Roman',serif;font-size:12px;letter-spacing:.18em;text-transform:uppercase;color:#C4B5A4;text-align:left;">Система цветовых сочетаний</p><h1 class="title" style="margin:12px 0 0;font-family:'PT Serif',Georgia,'Times New Roman',serif;font-weight:400;font-size:64px;line-height:1;color:#F4EFE8;text-align:left;">«Вечер»</h1><div style="height:150px;line-height:150px;font-size:0;">&nbsp;</div><p style="margin:0px 0 0;font-family:'PT Serif',Georgia,'Times New Roman',serif;font-size:19px;line-height:1.65;color:#F4EFE8;text-align:left;">Дорогой друг!</p><p style="margin:18px 0 0;font-family:'PT Serif',Georgia,'Times New Roman',serif;font-size:17px;line-height:1.65;color:#D4CBC0;text-align:left;">Спасибо, что, приобретая систему цветовых сочетаний «ВЕЧЕР», Вы ещё раз подтвердили своё желание быть красивыми.</p><p style="margin:18px 0 0;font-family:'PT Serif',Georgia,'Times New Roman',serif;font-size:17px;line-height:1.65;color:#D4CBC0;text-align:left;">Пусть в наступающем году у Вас будет много поводов использовать систему по цвету «Вечер», услышать комплименты и прожить вечера, которые захочется запомнить.</p><p style="margin:26px 0 0;font-family:'PT Serif',Georgia,'Times New Roman',serif;font-size:17px;line-height:1.65;color:#F4EFE8;text-align:left;">Ваш доступ к системе «ВЕЧЕР» уже открыт.</p><table role="presentation" align="left" cellpadding="0" cellspacing="0" border="0" style="margin:30px 0 0;"><tr><td align="center" style="border:1px solid #C4B5A4;background:rgba(16,12,9,.35);"><a href="https://www.milaushakova.com/moi/?go=vecher" style="display:block;padding:17px 34px;font-family:'PT Serif',Georgia,'Times New Roman',serif;font-size:13px;letter-spacing:.18em;text-transform:uppercase;color:#F4EFE8;text-decoration:none;">Перейти к системе</a></td></tr></table><div style="clear:both;height:0;font-size:0;line-height:0;">&nbsp;</div><p style="margin:14px 0 0;font-family:'PT Serif',Georgia,'Times New Roman',serif;font-size:13px;line-height:1.65;color:#8f8578;text-align:left;">Вход по почте, на которую пришло это письмо.</p><div style="height:44px;line-height:44px;font-size:0;">&nbsp;</div><table role="presentation" align="left" cellpadding="0" cellspacing="0" border="0" style="margin:0;"><tr><td style="width:48px;height:1px;background:#C4B5A4;font-size:0;line-height:0;">&nbsp;</td></tr></table><div style="clear:both;height:0;font-size:0;line-height:0;">&nbsp;</div><p style="margin:24px 0 0;font-family:'PT Serif',Georgia,'Times New Roman',serif;font-size:17px;line-height:1.65;color:#D4CBC0;text-align:left;">С теплом и верой в лучшее,</p><p style="margin:6px 0 0;font-family:'PT Serif',Georgia,'Times New Roman',serif;font-size:19px;line-height:1.65;color:#F4EFE8;text-align:left;">Мила Ушакова</p></td></tr>
<tr><td class="pad" align="left" style="padding:24px 48px 34px;border-top:1px solid #2A1C14;font-family:'PT Serif',Georgia,'Times New Roman',serif;font-size:12px;line-height:1.8;color:#8f8578;">
<a href="https://www.milaushakova.com/oferta" style="color:#8f8578;">Договор оферты</a> · <a href="https://www.milaushakova.com/privacy" style="color:#8f8578;">Политика конфиденциальности</a> · <a href="https://t.me/MilaUshakova_ClubBot?start=support" style="color:#8f8578;">Поддержка</a> · <a href="mailto:yaolkhina@gmail.com?subject=%D0%9E%D1%82%D0%BF%D0%B8%D1%81%D0%B0%D1%82%D1%8C%D1%81%D1%8F" style="color:#8f8578;">Отписаться от рассылки</a><br>ИП Ольхина Я.Ф., ИНН 222411003828, ОГРНИП 326220200112474</td></tr>
</table></td></tr></table></body></html>`;

export function presaleMail() {
  return { subject: 'Ваш доступ к системе «ВЕЧЕР» открыт', html: PRESALE_HTML };
}

// Уведомление Яне о покупке «Вечера» (все источники: Prodamus, Lava, ЮKassa).
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function noticeMail({ email, paymentId, amount, source }) {
  const src = source ? ` <span style="color:#999">(${esc(source)})</span>` : '';
  return {
    subject: '💰 Новая покупка (Вечер) — ' + String(email || ''),
    html: `<p><b>Продукт:</b> Система цветовых сочетаний «Вечер»${src}</p><p><b>Email покупателя:</b> ${esc(email)}</p><p><b>ID платежа:</b> ${esc(paymentId || 'нд')}</p><p><b>Сумма:</b> ${esc(amount)} руб.</p>`,
  };
}

// ── Кинозал «Вечера» (12.12.2026): лекция Kinescope по почте покупателя, без кода ──
// Пускаем: покупатели vecher:buyer:<email>, ручной список vecher:kino:extra (подарки, исключения) и штаб.
// Видео: KV «vecher:kino» = { id: '<kinescope id>', title: 'Винтаж' }; номер видео отдаём только пропущенным.
export const KINO_LIMIT = 30; // попыток в час с одного IP
export async function kinoAccess(store, email, ip = '') {
  if (ip && (await store.incrExpire('rl:kino:' + ip, 3600)) > KINO_LIMIT) return { ok: false, error: 'limit' };
  const e = normEmail(email);
  if (!e) return { ok: false, error: 'email' };
  const extra = (await store.getJson('vecher:kino:extra')) || [];
  const allowed = STAFF_BOTH.includes(e) || !!(await store.getJson('vecher:buyer:' + e)) || (Array.isArray(extra) && extra.map(normEmail).includes(e));
  if (!allowed) return { ok: false, error: 'not-buyer' };
  const v = await store.getJson('vecher:kino');
  return { ok: true, email: e, video: v && v.id ? { id: String(v.id), title: String(v.title || '') } : null };
}

// ── Lava без вебхука (12.12.2026), как claimLava в Системе имиджа ──
// В содержимом продукта Lava лежит секретная ссылка /vecher/app/?lv=<токен>; видит её только оплативший.
// Покупатель открывает её и вводит почту: почта попадает в vecher:buyer, ему уходит письмо, Яне уведомление.
// В репозитории (публичном) только sha256 токена; сами ссылки в имидж/ссылки-lava.txt.
export const VECHER_LAVA_CLAIMS = new Set([
  '031aac2025583ce836dfddd216585f374daf30649150ec0873b2cec9091738e8',
]);
export async function claimVecherLava(store, t, email, now = new Date(), claims = VECHER_LAVA_CLAIMS) {
  const h = t ? crypto.createHash('sha256').update(String(t)).digest('hex') : '';
  if (!claims.has(h)) return { ok: false, error: 'link' };
  const e = normEmail(email);
  if (!e) return { ok: false, error: 'email' };
  if (await store.getJson('vecher:buyer:' + e)) return { ok: true, email: e, again: true };
  const r = await applyVecherPayment(store, { email: e, orderId: 'lava-link-' + e, amount: '', source: 'lava-link' }, now);
  return { ok: true, email: e, again: r.skipped === 'duplicate', paymentId: r.paymentId || '', amount: '', source: 'lava-link' };
}
