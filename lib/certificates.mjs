// Подарочный сертификат: форма называет продукт и получателя, оплата подтверждает сумму,
// письмо уходит на почту получателя. Цены только те, что уже стоят на сайте.
import { applyPayment, normEmail } from './access-core.mjs';
import { applyVecherPayment } from './vecher.mjs';

// «Вечер»: предпродажа и запуск, та же граница, что в api/create-payment.js.
export const VECHER_START = Date.parse('2026-12-12T00:00:00+03:00');

export const CATALOG = {
  image: {
    title: 'Система имиджа',
    terms: {
      base: { title: 'База', price: 7000, months: 6 },
      premium: { title: 'Премиум', price: 9900, months: 6 },
    },
  },
  color: { title: 'Система цветовых сочетаний', price: 1990 },
  evening: { title: 'Система цветовых сочетаний «Вечер»', presale: 1500, price: 1990 },
  club: {
    title: 'Вход в клуб «В\u00a0моём стиле»',
    terms: { 2: { title: '2 месяца', price: 7100 }, 3: { title: '3 месяца', price: 9100 } },
  },
};

const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const PAGE_BASE = 'https://www.milaushakova.com/sertifikat/c/';

// Номер сертификата выводится из id детерминированно, хранить его отдельно не нужно.
export function certNumber(id) {
  const s = String(id || '');
  let bytes = Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  if (bytes.length < 4) bytes = Buffer.from(s, 'utf8');
  let out = '';
  let acc = 0;
  let nbits = 0;
  for (const b of bytes) {
    acc = (acc << 8) | b;
    nbits += 8;
    while (nbits >= 5 && out.length < 15) {
      out += B32[(acc >>> (nbits - 5)) & 31];
      nbits -= 5;
    }
  }
  if (nbits > 0 && out.length < 15) out += B32[(acc << (5 - nbits)) & 31];
  out = (out + '000000000000000').slice(0, 15);
  return 'MU-' + out.slice(0, 5) + '-' + out.slice(5, 10) + '-' + out.slice(10, 15);
}

export function certPageUrl(id) {
  return PAGE_BASE + encodeURIComponent(String(id || ''));
}

export function prepareOrder(input = {}, now = new Date()) {
  const product = String(input.product || '');
  const item = CATALOG[product];
  const toName = clip(input.toName, 80);
  const fromName = clip(input.fromName, 80);
  const wish = clip(input.wish, 240);
  const toEmail = normEmail(input.toEmail);
  const payerEmail = normEmail(input.payerEmail);
  if (!toName || !fromName) return { error: 'name' };
  if (!toEmail || !payerEmail) return { error: 'email' };
  if (!item) return { error: 'product' };
  const order = { product, title: item.title, toName, fromName, wish, toEmail, payerEmail };
  if (product === 'image') {
    const term = item.terms[input.tier];
    if (!term || (input.sex !== 'w' && input.sex !== 'm')) return { error: 'option' };
    order.tier = input.tier;
    order.sex = input.sex;
    order.price = term.price;
    order.detail = term.title + ', ' + (input.sex === 'm' ? 'мужская' : 'женская') + ', ' + term.months + ' месяцев';
    order.grant = 'image';
  } else if (product === 'club') {
    const term = item.terms[input.months];
    if (!term) return { error: 'option' };
    order.months = Number(input.months);
    order.price = term.price;
    order.detail = term.title;
    order.grant = 'club';
  } else if (product === 'evening') {
    const presale = now.getTime() < VECHER_START;
    order.price = presale ? item.presale : item.price;
    order.detail = presale ? 'Доступ откроется 12 декабря 2026 года, на 6 месяцев' : 'Доступ на 6 месяцев';
    order.grant = 'evening';
  } else {
    order.price = item.price;
    order.detail = 'Доступ открывается по ссылке в письме';
    order.grant = 'color';
  }
  return { order };
}

function letter(cert, access, guideUrl, page, now) {
  const who = esc(cert.toName);
  const from = esc(cert.fromName);
  const wish = cert.wish ? `<p style="margin:22px 0 0;font-family:Montserrat,'Helvetica Neue',Arial,sans-serif;font-size:15px;line-height:1.65;color:#111;">${esc(cert.wish)}</p>` : '';
  let accessHtml = '';
  if (cert.grant === 'image') {
    const until = access && access.until
      ? new Date(access.until).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Moscow' }).replace(/\s*г\.?$/, ' года')
      : '';
    accessHtml = `<p style="margin:28px 0 0;font-family:Montserrat,'Helvetica Neue',Arial,sans-serif;font-size:15px;line-height:1.6;color:#111;">Доступ открыт на почту ${esc(cert.toEmail)}${until ? ' до ' + esc(until) : ''}. Войдите по ней: код придёт на это письмо.</p>
<p style="margin:20px 0 0;"><a href="https://www.milaushakova.com/vhod" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:17px 34px;font-family:Montserrat,'Helvetica Neue',Arial,sans-serif;font-size:12px;letter-spacing:.18em;text-transform:uppercase;">Войти</a></p>`;
  } else if (cert.grant === 'color' && guideUrl) {
    accessHtml = `<p style="margin:28px 0 0;font-family:Montserrat,'Helvetica Neue',Arial,sans-serif;font-size:15px;line-height:1.6;color:#111;">Система открывается по ссылке ниже.</p>
<p style="margin:20px 0 0;"><a href="${esc(guideUrl)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:17px 34px;font-family:Montserrat,'Helvetica Neue',Arial,sans-serif;font-size:12px;letter-spacing:.18em;text-transform:uppercase;">Открыть систему</a></p>`;
  } else if (cert.grant === 'evening' && now.getTime() < VECHER_START) {
    accessHtml = `<p style="margin:28px 0 0;font-family:Montserrat,'Helvetica Neue',Arial,sans-serif;font-size:15px;line-height:1.6;color:#111;">Доступ откроется 12 декабря 2026 года. В этот день на эту почту придёт письмо со ссылкой на систему.</p>`;
  } else if (cert.grant === 'color' || cert.grant === 'evening') {
    accessHtml = `<p style="margin:28px 0 0;font-family:Montserrat,'Helvetica Neue',Arial,sans-serif;font-size:15px;line-height:1.6;color:#111;">Ссылка на систему придёт следом на эту же почту.</p>`;
  } else {
    accessHtml = `<p style="margin:28px 0 0;font-family:Montserrat,'Helvetica Neue',Arial,sans-serif;font-size:15px;line-height:1.6;color:#111;">Вход в клуб откроется в Telegram. Команда напишет на эту почту.</p>`;
  }
  const photo = 'sertifikat/img/' + (['color', 'evening', 'club'].includes(cert.product) ? cert.product : 'image') + '.jpg';
  const label = "font-family:Montserrat,'Helvetica Neue',Arial,sans-serif;font-size:10px;letter-spacing:.2em;text-transform:uppercase;color:#6A6A6A;";
  const name = "font-family:Didot,'Times New Roman',serif;font-size:22px;line-height:1.2;color:#111;";
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;background:#F7F5F1;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#F7F5F1" style="background:#F7F5F1;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" bgcolor="#FFFFFF" style="width:100%;max-width:560px;background:#FFFFFF;">
<tr><td bgcolor="#111111" style="background:#111111;padding:24px 32px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="font-family:'Bodoni Moda',Didot,'Times New Roman',serif;font-size:30px;line-height:1;letter-spacing:.08em;color:#C9A96A;">MU</td>
<td align="right" style="font-family:Montserrat,'Helvetica Neue',Arial,sans-serif;font-size:10px;line-height:1.6;letter-spacing:.2em;text-transform:uppercase;color:#FFFFFF;">Подарочный<br>сертификат</td></tr></table></td></tr>
<tr><td style="font-size:0;line-height:0;"><img src="https://www.milaushakova.com/${photo}" width="560" alt="" style="display:block;width:100%;height:auto;border:0;"></td></tr>
<tr><td bgcolor="#111111" style="background:#111111;padding:30px 32px;">
<p style="margin:0;font-family:Didot,'Times New Roman',serif;font-size:32px;line-height:1.08;letter-spacing:.04em;text-transform:uppercase;color:#FFFFFF;">${esc(cert.title)}</p>
<p style="margin:12px 0 0;font-family:Montserrat,'Helvetica Neue',Arial,sans-serif;font-size:14px;line-height:1.5;color:#DDDDDD;">${esc(cert.detail)}</p></td></tr>
<tr><td style="padding:30px 32px 32px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="50%" valign="top" style="padding-right:12px;"><span style="${label}">Кому</span><br><span style="${name}">${who}</span></td>
<td width="50%" valign="top"><span style="${label}">От</span><br><span style="${name}">${from}</span></td></tr></table>
${wish}${accessHtml}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:30px;border-top:1px solid #E3E3E3;"><tr><td style="padding-top:20px;">
<p style="margin:0;font-family:Didot,'Times New Roman',serif;font-size:17px;letter-spacing:.06em;text-transform:uppercase;color:#111;">Мила Ушакова</p>
<p style="margin:8px 0 0;font-family:Montserrat,'Helvetica Neue',Arial,sans-serif;font-size:12px;color:#6A6A6A;">№ ${esc(page.num)}</p>
<p style="margin:18px 0 0;"><a href="${esc(page.url)}" style="font-family:Montserrat,'Helvetica Neue',Arial,sans-serif;font-size:13px;color:#111;text-decoration:underline;">Открыть страницу сертификата</a></p>
</td></tr></table></td></tr>
<tr><td style="padding:18px 32px 22px;border-top:1px solid #E3E3E3;font-family:Montserrat,'Helvetica Neue',Arial,sans-serif;font-size:11px;line-height:1.6;color:#6A6A6A;"><a href="https://www.milaushakova.com/oferta" style="color:#6A6A6A;">Договор оферты</a> · <a href="https://www.milaushakova.com/privacy" style="color:#6A6A6A;">Политика конфиденциальности</a> · <a href="https://t.me/MilaUshakova_ClubBot?start=support" style="color:#6A6A6A;">Служба заботы</a><br>ИП Ольхина Я.Ф.</td></tr>
</table></td></tr></table></body></html>`;
}

export function certificateEmails(cert, access, guideUrl, page, now = new Date()) {
  const emails = [{
    to: cert.toEmail,
    subject: 'Подарочный сертификат № ' + page.num + '. ' + cert.title,
    html: letter(cert, access, guideUrl, page, now),
  }, {
    to: cert.payerEmail,
    subject: 'Сертификат отправлен',
    html: `<p>Оплата прошла. Сертификат «${esc(cert.title)}» № ${esc(page.num)} отправлен на ${esc(cert.toEmail)}. Страница сертификата: ${esc(page.url)}</p><p>Мила Ушакова</p>`,
  }];
  if (cert.grant === 'club' || (cert.grant === 'color' && !guideUrl)) {
    emails.push({
      to: 'yaolkhina@gmail.com',
      subject: cert.grant === 'club' ? 'Сертификат: открыть вход в клуб' : 'Сертификат: нет ссылки на систему цвета',
      html: `<p>${esc(cert.title)}, ${esc(cert.detail)}.</p><p>Получатель: ${esc(cert.toName)}, ${esc(cert.toEmail)}. От: ${esc(cert.fromName)}.</p>`,
    });
  }
  if (cert.grant === 'evening') {
    const presale = now.getTime() < VECHER_START;
    emails.push({
      to: 'yaolkhina@gmail.com',
      subject: presale ? 'Сертификат: «Вечер», предпродажа' : 'Сертификат: отправить ссылку на «Вечер»',
      html: `<p>Получатель: ${esc(cert.toName)}, ${esc(cert.toEmail)}. От: ${esc(cert.fromName)}. Сумма: ${esc(cert.price)} ₽.</p><p>${presale ? 'Получатель записан в список предпродажи, ссылка уходит 12.12 вместе со всеми.' : 'Система уже запущена: отправьте получателю ссылку.'}</p>`,
    });
  }
  return emails;
}

// Вебхук ЮKassa не подписан, поэтому перед выдачей доступа платёк запрашивается у самой ЮKassa.
// ok = платёк подтверждён; reject = ЮKassa ответила, но платёк не успешен; retry = не удалось спросить (сеть, конфиг).
export async function fetchVerifiedPayment(paymentId, opts = {}) {
  const id = String(paymentId || '');
  if (!/^[\w-]{8,64}$/.test(id) || !opts.shopId || !opts.secretKey) return { state: 'retry' };
  const fetchFn = opts.fetchFn || fetch;
  let data;
  try {
    const r = await fetchFn('https://api.yookassa.ru/v3/payments/' + encodeURIComponent(id), {
      headers: { Authorization: 'Basic ' + Buffer.from(opts.shopId + ':' + opts.secretKey).toString('base64') },
    });
    if (!r.ok) return { state: 'retry' };
    data = await r.json();
  } catch (e) {
    return { state: 'retry' };
  }
  if (!data || data.status !== 'succeeded' || data.paid !== true) return { state: 'reject' };
  return { state: 'ok', payment: data };
}

export async function fulfillCertificate(store, id, paidValue, opts = {}) {
  const cert = await store.getJson('cert:' + id);
  if (!cert || cert.price == null) return { ok: false, error: 'missing' };
  const paid = Number(String(paidValue == null ? '' : paidValue).replace(/\s/g, '').replace(',', '.'));
  if (paid !== Number(cert.price)) return { ok: false, error: 'amount' };
  const first = await store.setNx('certpaid:' + id, '1');
  if (!first) return { ok: true, skipped: 'duplicate' };
  let access = null;
  try {
    if (cert.grant === 'image') {
      const name = (cert.tier === 'premium' ? 'Система Имиджа Премиум' : 'Система Имиджа Базовый') + (cert.sex === 'm' ? ' · Мужская' : ' · Женская');
      const r = await (opts.applyPayment || applyPayment)(store, {
        payment_status: 'success',
        order_id: 'cert-' + id,
        order_num: name,
        customer_email: cert.toEmail,
      }, opts.now || new Date());
      if (!r.access) throw new Error(r.skipped || 'access');
      access = r.access;
    }
    if (cert.grant === 'evening') {
      await applyVecherPayment(store, { email: cert.toEmail, orderId: 'cert-' + id, amount: cert.price, source: 'certificate' }, opts.now || new Date());
    }
    await store.setJson('cert:' + id, { ...cert, status: 'paid' });
    const page = { num: certNumber(id), url: certPageUrl(id) };
    return { ok: true, emails: certificateEmails(cert, access, opts.guideUrl || '', page, opts.now || new Date()), access };
  } catch (e) {
    await store.del('certpaid:' + id);
    throw e;
  }
}
