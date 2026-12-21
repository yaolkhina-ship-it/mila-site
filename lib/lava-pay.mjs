// 15.12.2026: оплаты Lava через API (POST /api/access?do=lava-create / lava-check). Счёт создаём сами, поэтому Lava
// присылает вебхук и отдаёт статус по номеру счёта; доступ открываем по любому из двух сигналов.
import { normEmail } from './access-core.mjs';

const GATE = 'https://gate.lava.top';
export const ALL_OFFER_ID = '';
const SITE = 'https://www.milaushakova.com';

// Продукт сайта → оффер Lava (цены в Lava: 1 990 ₽ / 22,29 € / 23,88 $)
export const LAVA_PRODUCTS = {
  color: { offerId: '3054d882-d6e1-4e48-a49a-05a78d98b54c', name: 'Система цветовых сочетаний' },
  vecher: { offerId: 'ba146f55-039d-41c3-9c72-2857152b1b45', name: 'Система цвета «Вечер»' },
  // Система имиджа: claim как в LAVA_CLAIMS (lib/access-core.mjs); «доплата для двоих» только добавляет мужскую версию
  'image-w-base': { offerId: '53a07636-e1a5-4656-a980-0de2eb88e7c0', name: 'Система имиджа · Базовый', claim: 'base' },
  'image-w-premium': { offerId: 'c5d80f7c-ed14-4bf4-90aa-538c37162fca', name: 'Система имиджа · Премиум', claim: 'premium' },
  'image-m-base': { offerId: '67bcfc93-9b48-417a-bc0c-07fd7c1cb8fa', name: 'Система имиджа для мужчин · Базовый', claim: { tier: 'base', versions: ['m'] } },
  'image-m-premium': { offerId: 'd3ad669a-806a-41a5-8291-d0edc71b8cf2', name: 'Система имиджа для мужчин · Премиум', claim: { tier: 'premium', versions: ['m'] } },
  'image-wm-base': { offerId: '70ea9436-d31b-46a1-aead-7dfa57bdcf34', name: 'Система имиджа для двоих · Базовый', claim: { tier: 'base', versions: ['w', 'm'] } },
  'image-wm-premium': { offerId: '185ee087-17ec-4bc4-b728-ed5a4910b095', name: 'Система имиджа для двоих · Премиум', claim: { tier: 'premium', versions: ['w', 'm'] } },
  'image-addon-base': { offerId: '1e929122-0d34-4e70-8f7d-bb8ce137d99d', name: 'Система имиджа · доплата для двоих (Базовый)', claim: { tier: 'base', addon: true } },
  'image-addon-premium': { offerId: '65489841-ed7b-45fb-96ac-517fccecccee', name: 'Система имиджа · доплата для двоих (Премиум)', claim: { tier: 'premium', addon: true } },
  // 21.12.2026: «Все системы Милы» одной оплатой (Цвет + «Вечер» + Имидж Премиум, 13 880 ₽), только для тех, у кого их ещё нет.
  // offerId заполняется, когда продукт заведён в Lava; пока он пустой, счёт не создаётся.
  all: { offerId: ALL_OFFER_ID, name: 'Все системы Милы', bundle: true },
};
// Прямые ссылки на эти продукты на сайте перехватывает guide/lava-buy.js
export const LAVA_PRODUCT_PAGES = { '7999e143-b412-4ca9-a18f-6aef972cc5ea': 'color', 'ab157579-523f-4f1e-b33c-91f8b9a86658': 'vecher' };
const CURRENCIES = ['RUB', 'EUR', 'USD'];
const PAID = /^(completed|success|paid)$/i;

export async function createLavaInvoice(store, apiKey, { product, email, currency }, fetchFn = fetch) {
  const p = LAVA_PRODUCTS[product], e = normEmail(email), cur = String(currency || 'RUB').toUpperCase();
  if (!p || !p.offerId) return { ok: false, error: 'product' };
  if (!e) return { ok: false, error: 'email' };
  if (!CURRENCIES.includes(cur)) return { ok: false, error: 'currency' };
  const r = await fetchFn(GATE + '/api/v3/invoice', {
    method: 'POST',
    headers: { 'X-Api-Key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      offerId: p.offerId, email: e, currency: cur,
      successful_return_url: SITE + '/moi/?paid=1',
      failure_return_url: SITE + (product === 'vecher' ? '/vecher/' : product.startsWith('image') ? '/image' : '/color-guide'),
    }),
  });
  const text = await r.text();
  if (r.status !== 201 && r.status !== 200) { console.error('lava-pay: create ' + r.status + ' ' + text.slice(0, 200)); return { ok: false, error: 'lava' }; }
  const d = JSON.parse(text);
  if (!d.id || !d.paymentUrl) return { ok: false, error: 'lava' };
  await store.setJson('lavapay:' + d.id, { product, email: e, currency: cur, at: new Date().toISOString() }, 90 * 86400);
  return { ok: true, id: d.id, paymentUrl: d.paymentUrl };
}

// Счёт оплачен? Спрашиваем Lava (если статус не передан вебхуком) и открываем доступ один раз.
export async function grantLavaInvoice(store, apiKey, id, { status = null, mail = '', fetchFn = fetch, receipt: given = null } = {}) {
  if (!/^[0-9a-f-]{20,}$/i.test(id)) return { ok: false, error: 'id' };
  const pend = await store.getJson('lavapay:' + id);
  if (!pend) return { ok: false, error: 'unknown' };
  if (await store.getJson('lavapaid:' + id)) return { ok: true, paid: true, product: pend.product, email: pend.email, again: true };
  let st = status, buyer = '', amount = given ? given.amount + ' ' + given.currency : '', receipt = given;
  if (!st) {
    const r = await fetchFn(GATE + '/api/v1/invoices/' + encodeURIComponent(id), { headers: { 'X-Api-Key': apiKey, Accept: 'application/json' } });
    if (!r.ok) { console.error('lava-pay: status ' + r.status); return { ok: false, error: 'lava' }; }
    const d = JSON.parse(await r.text());
    st = String(d.status || '');
    buyer = (d.buyer && d.buyer.email) || '';
    amount = d.receipt ? d.receipt.amount + ' ' + d.receipt.currency : '';
    receipt = d.receipt || null;
  }
  if (!PAID.test(st)) return { ok: true, paid: false, status: st.toLowerCase(), product: pend.product };
  if (!(await store.setNx('lavapaid:' + id, '1'))) return { ok: true, paid: true, product: pend.product, email: pend.email, again: true };
  const email = normEmail(buyer) || pend.email;
  // 16.12: в журнал продаж (sales:<день>), чтобы утренний отчёт видел Lava сразу, без выгрузки в Внутреннюю систему
  try {
    if (!receipt && status) {
      const d = await lavaGet(apiKey, id, fetchFn).catch(() => null);
      receipt = (d && d.receipt) || null; if (receipt && !amount) amount = receipt.amount + ' ' + receipt.currency;
    }
    const url = process.env.KV_REST_API_URL, token = process.env.KV_REST_API_TOKEN;
    if (url && token) {
      const S = await import('./sales-log.mjs');
      await S.recordSale(url, token, { at: new Date().toISOString(), src: 'lava', product: (LAVA_PRODUCTS[pend.product] || {}).name || pend.product, order: 'lava-api', sum: receipt ? Number(receipt.amount) || 0 : 0, cur: receipt ? String(receipt.currency || 'RUB').toUpperCase() : 'RUB', email, id: 'lava-' + id });
    }
  } catch (e) { console.error('lava-pay: sales log ' + e.message); }
  if (pend.product === 'color') {
    if (!(await store.getJson('color:buyer:' + email))) await store.setJson('color:buyer:' + email, { at: new Date().toISOString(), source: 'lava-api', invoice: id });
    if (mail) {
      await sendMail(mail, email, colorMail(), fetchFn);
      await sendMail(mail, 'yaolkhina@gmail.com', noticeMail('Система цветовых сочетаний', email, id, amount), fetchFn);
    }
  } else if (LAVA_PRODUCTS[pend.product] && LAVA_PRODUCTS[pend.product].bundle) {
    // Набор: три доступа сразу. Имидж Премиум с тем же order_id, что у ссылки из продукта Lava (повтор не продлит срок).
    if (!(await store.getJson('color:buyer:' + email))) await store.setJson('color:buyer:' + email, { at: new Date().toISOString(), source: 'lava-api-all', invoice: id });
    const V = await import('./vecher.mjs');
    await V.applyVecherPayment(store, { email, orderId: 'lava-' + id, amount, source: 'lava-api-all' });
    const A = await import('./access-core.mjs');
    const r = await A.applyLavaClaim(store, 'premium', email);
    if (!r.ok) console.error('lava-pay: all image grant ' + r.error);
    if (mail) {
      await sendMail(mail, email, allMail(), fetchFn);
      await sendMail(mail, 'yaolkhina@gmail.com', noticeMail(LAVA_PRODUCTS[pend.product].name + ' (Цвет + Вечер + Имидж Премиум)', email, id, amount), fetchFn);
    }
  } else if (LAVA_PRODUCTS[pend.product] && LAVA_PRODUCTS[pend.product].claim) {
    const A = await import('./access-core.mjs');
    const r = await A.applyLavaClaim(store, LAVA_PRODUCTS[pend.product].claim, email); // order_id как у ссылки из продукта Lava: переход по ней после оплаты не продлит срок второй раз
    if (!r.ok) { console.error('lava-pay: image grant ' + r.error); return { ok: true, paid: true, product: pend.product, email, error: r.error }; }
    if (mail && !r.again) {
      const m = r.addon ? A.addonMail(email) : A.welcomeMail(email, r.access);
      await sendMail(mail, email, m, fetchFn);
      await sendMail(mail, 'yaolkhina@gmail.com', noticeMail(LAVA_PRODUCTS[pend.product].name, email, id, amount), fetchFn);
    }
  } else if (pend.product === 'vecher') {
    const V = await import('./vecher.mjs');
    const r = await V.applyVecherPayment(store, { email, orderId: 'lava-' + id, amount, source: 'lava-api' });
    if (mail && !r.skipped) {
      await sendMail(mail, email, V.presaleMail(), fetchFn);
      await sendMail(mail, 'yaolkhina@gmail.com', V.noticeMail({ ...r, email, source: 'lava-api' }), fetchFn);
    }
  }
  console.log('lava-pay: granted ' + pend.product);
  return { ok: true, paid: true, product: pend.product, email };
}

async function sendMail(key, to, { subject, html }, fetchFn) {
  const r = await fetchFn('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: 'Мила Ушакова <style@milaushakova.com>', to, reply_to: 'yaolkhina@gmail.com', subject, html }),
  }).catch(() => null);
  if (!r || !r.ok) console.error('lava-pay: mail failed');
}

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function colorMail() {
  const p = (t, extra = '') => `<p style="margin:16px 0 0;font-family:'PT Serif',Georgia,serif;font-size:17px;line-height:1.65;color:#f2edf0;${extra}">${t}</p>`;
  return {
    subject: 'Ваш доступ к Системе цветовых сочетаний открыт',
    html: `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#0D1A1E;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#0D1A1E;"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#0D1A1E;">
<tr><td style="padding:40px 40px 8px;font-family:'PT Serif',Georgia,serif;font-size:12px;letter-spacing:.18em;text-transform:uppercase;color:#c9a96e;">Мила Ушакова</td></tr>
<tr><td style="padding:8px 40px 40px;">
<h1 style="margin:0;font-family:'PT Serif',Georgia,serif;font-weight:400;font-size:34px;line-height:1.15;color:#f2edf0;">Система цветовых сочетаний</h1>
${p('Дорогой друг! Спасибо, что Вы с нами.', 'margin-top:28px;')}
${p('Ваш доступ к Системе открыт. Палитры, образы и тренды уже ждут Вас.')}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:30px 0 0;"><tr><td style="border:1px solid #c9a96e;"><a href="${SITE}/moi/?go=color" style="display:inline-block;padding:15px 34px;font-family:'PT Serif',Georgia,serif;font-size:13px;letter-spacing:.24em;text-transform:uppercase;color:#f2edf0;text-decoration:none;">Открыть Систему</a></td></tr></table>
${p('Вход по почте, на которую пришло это письмо.', 'font-size:13px;color:#9aa3a6;')}
${p('С теплом,<br>Мила Ушакова', 'margin-top:30px;')}
</td></tr>
<tr><td style="padding:22px 40px 34px;border-top:1px solid #23343a;font-family:'PT Serif',Georgia,serif;font-size:12px;line-height:1.8;color:#8b9599;">
<a href="${SITE}/oferta" style="color:#8b9599;">Договор оферты</a> · <a href="${SITE}/privacy" style="color:#8b9599;">Политика конфиденциальности</a> · <a href="https://t.me/MilaUshakova_ClubBot?start=support" style="color:#8b9599;">Служба заботы</a><br>ИП Ольхина Я.Ф.</td></tr>
</table></td></tr></table></body></html>`,
  };
}

export function allMail() {
  const p = (t, extra = '') => `<p style="margin:16px 0 0;font-family:'PT Serif',Georgia,serif;font-size:17px;line-height:1.65;color:#D4CBC0;${extra}">${t}</p>`;
  const li = (t) => `<p style="margin:10px 0 0;font-family:'PT Serif',Georgia,serif;font-size:17px;line-height:1.5;color:#F4EFE8;">${t}</p>`;
  return {
    subject: 'Ваш доступ ко всем системам Милы открыт',
    html: `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#100C09;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#100C09;"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#100C09;">
<tr><td style="padding:40px 40px 8px;font-family:'PT Serif',Georgia,serif;font-size:12px;letter-spacing:.18em;text-transform:uppercase;color:#C4B5A4;">Мила Ушакова</td></tr>
<tr><td style="padding:8px 40px 40px;">
<h1 style="margin:0;font-family:'PT Serif',Georgia,serif;font-weight:400;font-size:34px;line-height:1.15;color:#F4EFE8;">Все системы Милы</h1>
${p('Дорогой друг! Спасибо, что Вы с нами.', 'margin-top:28px;')}
${p('Ваш доступ открыт ко всем трём системам:')}
${li('Система цветовых сочетаний')}${li('Система цветовых сочетаний «Вечер»')}${li('Система имиджа · Премиум')}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:30px 0 0;"><tr><td style="border:1px solid #C4B5A4;"><a href="${SITE}/moi/" style="display:inline-block;padding:15px 34px;font-family:'PT Serif',Georgia,serif;font-size:13px;letter-spacing:.24em;text-transform:uppercase;color:#F4EFE8;text-decoration:none;">Открыть мои продукты</a></td></tr></table>
${p('Всё собрано в одном месте. Вход по почте, на которую пришло это письмо.', 'font-size:13px;color:#8f8578;')}
${p('С теплом,<br>Мила Ушакова', 'margin-top:30px;color:#F4EFE8;')}
</td></tr>
<tr><td style="padding:22px 40px 34px;border-top:1px solid #2A1C14;font-family:'PT Serif',Georgia,serif;font-size:12px;line-height:1.8;color:#8f8578;">
<a href="${SITE}/oferta" style="color:#8f8578;">Договор оферты</a> · <a href="${SITE}/privacy" style="color:#8f8578;">Политика конфиденциальности</a> · <a href="https://t.me/MilaUshakova_ClubBot?start=support" style="color:#8f8578;">Служба заботы</a><br>ИП Ольхина Я.Ф., ИНН 222411003828, ОГРНИП 326220200112474</td></tr>
</table></td></tr></table></body></html>`,
  };
}

function noticeMail(product, email, id, amount) {
  return {
    subject: '💰 Новая покупка (' + product + ') — ' + email,
    html: `<p><b>Продукт:</b> ${esc(product)} <span style="color:#999">(Lava, оплата через сайт)</span></p><p><b>Email покупателя:</b> ${esc(email)}</p><p><b>Счёт Lava:</b> ${esc(id)}${amount ? ' · ' + esc(amount) : ''}</p><p>Доступ открыт автоматически.</p>`,
  };
}

async function lavaGet(apiKey, id, fetchFn) {
  if (!apiKey) return null;
  const r = await fetchFn(GATE + '/api/v1/invoices/' + encodeURIComponent(id), { headers: { 'X-Api-Key': apiKey, Accept: 'application/json' } });
  return r.ok ? JSON.parse(await r.text()) : null;
}
