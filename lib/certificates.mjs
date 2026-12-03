// Подарочный сертификат: форма называет продукт и получателя, оплата подтверждает сумму,
// письмо уходит на почту получателя. Цены только те, что уже стоят на сайте.
import { applyPayment, normEmail } from './access-core.mjs';

export const CATALOG = {
  image: {
    title: 'Система имиджа',
    terms: {
      base: { title: 'База', price: 7000, months: 6 },
      premium: { title: 'Премиум', price: 9900, months: 6 },
    },
  },
  color: { title: 'Система цветовых сочетаний', price: 1990 },
  evening: { title: 'Система цветовых сочетаний. Вечер', soon: true },
  club: {
    title: 'Вход в клуб «В моём стиле»',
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

export function prepareOrder(input = {}) {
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
  if (item.soon) return { error: 'soon' };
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
  } else {
    order.price = item.price;
    order.detail = 'Доступ открывается по ссылке в письме';
    order.grant = 'color';
  }
  return { order };
}

function letter(cert, access, guideUrl, page) {
  const who = esc(cert.toName);
  const from = esc(cert.fromName);
  const wish = cert.wish ? `<p style="margin:22px 0 0;font-family:Georgia,serif;font-style:italic;font-size:18px;line-height:1.5;color:#3a342c;">${esc(cert.wish)}</p>` : '';
  let accessHtml = '';
  if (cert.grant === 'image') {
    const until = access && access.until
      ? new Date(access.until).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Moscow' }).replace(/\s*г\.?$/, ' года')
      : '';
    accessHtml = `<p style="margin:28px 0 0;font-family:Georgia,serif;font-size:15px;line-height:1.55;color:#3a342c;">Доступ открыт на почту ${esc(cert.toEmail)}${until ? ' до ' + esc(until) : ''}. Войдите по ней: код придёт на это письмо.</p>
<p style="margin:20px 0 0;"><a href="https://www.milaushakova.com/vhod" style="display:inline-block;background:#111;color:#F7F5F1;text-decoration:none;padding:15px 34px;font-family:Verdana,sans-serif;font-size:12px;letter-spacing:.22em;text-transform:uppercase;">Войти</a></p>`;
  } else if (cert.grant === 'color' && guideUrl) {
    accessHtml = `<p style="margin:28px 0 0;font-family:Georgia,serif;font-size:15px;line-height:1.55;color:#3a342c;">Система открывается по ссылке ниже.</p>
<p style="margin:20px 0 0;"><a href="${esc(guideUrl)}" style="display:inline-block;background:#111;color:#F7F5F1;text-decoration:none;padding:15px 34px;font-family:Verdana,sans-serif;font-size:12px;letter-spacing:.22em;text-transform:uppercase;">Открыть систему</a></p>`;
  } else if (cert.grant === 'color') {
    accessHtml = `<p style="margin:28px 0 0;font-family:Georgia,serif;font-size:15px;line-height:1.55;color:#3a342c;">Ссылка на систему придёт следом на эту же почту.</p>`;
  } else {
    accessHtml = `<p style="margin:28px 0 0;font-family:Georgia,serif;font-size:15px;line-height:1.55;color:#3a342c;">Вход в клуб откроется в Telegram. Команда напишет на эту почту.</p>`;
  }
  return `<!doctype html><html lang="ru"><body style="margin:0;background:#E7E2DA;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#E7E2DA;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:#FCFAF6;border:1px solid #111;">
<tr><td style="padding:10px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #C9A96A;"><tr><td style="padding:34px 34px 30px;">
<p style="margin:0;text-align:center;font-family:Verdana,sans-serif;font-size:11px;letter-spacing:.4em;text-transform:uppercase;color:#111;">Мила Ушакова</p>
<p style="margin:12px 0 0;text-align:center;font-family:Verdana,sans-serif;font-size:10px;letter-spacing:.32em;text-transform:uppercase;color:#B08F57;">Подарочный сертификат</p>
<p style="margin:20px auto 0;width:44px;border-top:1px solid #C9A96A;font-size:0;line-height:0;">&nbsp;</p>
<p style="margin:22px 0 0;text-align:center;font-family:Georgia,serif;font-size:34px;line-height:1.1;color:#111;">${esc(cert.title)}</p>
<p style="margin:12px 0 0;text-align:center;font-family:Georgia,serif;font-style:italic;font-size:16px;line-height:1.45;color:#5c554a;">${esc(cert.detail)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:26px;"><tr>
<td style="font-family:Verdana,sans-serif;font-size:10px;letter-spacing:.22em;text-transform:uppercase;color:#7A756C;padding:3px 0;">Кому</td>
<td style="font-family:Georgia,serif;font-size:16px;color:#111;padding:3px 0;">${who}</td></tr><tr>
<td style="font-family:Verdana,sans-serif;font-size:10px;letter-spacing:.22em;text-transform:uppercase;color:#7A756C;padding:3px 0;">От</td>
<td style="font-family:Georgia,serif;font-size:16px;color:#111;padding:3px 0;">${from}</td></tr></table>
${wish}${accessHtml}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:30px;"><tr>
<td style="font-family:Georgia,serif;font-style:italic;font-size:20px;color:#111;">Мила Ушакова</td>
<td align="right" style="font-family:Verdana,sans-serif;font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:#7A756C;">№ ${esc(page.num)}</td>
</tr></table>
<p style="margin:18px 0 0;text-align:center;"><a href="${esc(page.url)}" style="font-family:Verdana,sans-serif;font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#B08F57;text-decoration:none;border-bottom:1px solid #C9A96A;padding-bottom:3px;">Открыть страницу сертификата</a></p>
</td></tr></table>
</td></tr>
<tr><td style="padding:18px 34px 22px;font-family:Georgia,serif;font-size:11px;line-height:1.6;color:#7A7A7A;"><a href="https://www.milaushakova.com/oferta" style="color:#7A7A7A;">Договор оферты</a> · <a href="https://www.milaushakova.com/privacy" style="color:#7A7A7A;">Политика конфиденциальности</a> · <a href="https://t.me/MilaUshakova_ClubBot?start=support" style="color:#7A7A7A;">Поддержка</a><br>ИП Ольхина Я.Ф.</td></tr>
</table></td></tr></table></body></html>`;
}

export function certificateEmails(cert, access, guideUrl, page) {
  const emails = [{
    to: cert.toEmail,
    subject: 'Подарочный сертификат № ' + page.num + '. ' + cert.title,
    html: letter(cert, access, guideUrl, page),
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
    await store.setJson('cert:' + id, { ...cert, status: 'paid' });
    const page = { num: certNumber(id), url: certPageUrl(id) };
    return { ok: true, emails: certificateEmails(cert, access, opts.guideUrl || '', page), access };
  } catch (e) {
    await store.del('certpaid:' + id);
    throw e;
  }
}
