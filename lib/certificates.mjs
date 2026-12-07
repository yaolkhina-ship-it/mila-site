// Подарочный сертификат: форма называет продукт и получателя, оплата подтверждает сумму,
// письмо уходит на почту получателя. Цены только те, что уже стоят на сайте.
import { applyPayment, normEmail, signVariants } from './access-core.mjs';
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
  // Дневная Система цветовых сочетаний снята с сертификатов 07.12.2026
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

// День отправки из формы: письмо уходит в 10:00 по Москве. Resend откладывает не дальше 30 дней.
export function sendTime(day, now = new Date()) {
  if (!day) return { at: null };
  const t = /^\d{4}-\d\d-\d\d$/.test(day) ? Date.parse(day + 'T10:00:00+03:00') : NaN;
  if (!(t > now.getTime() - 864e5) || t > now.getTime() + 30 * 864e5) return { error: 'date' };
  return { at: t > now.getTime() ? new Date(t).toISOString() : null };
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
  const send = sendTime(String(input.sendDay || ''), now);
  if (send.error) return { error: send.error };
  const order = { product, title: item.title, toName, fromName, wish, toEmail, payerEmail };
  if (send.at) order.sendAt = send.at;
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
    order.detail = presale && !(send.at && Date.parse(send.at) >= VECHER_START) ? 'Доступ откроется 12 декабря 2026 года, на 6 месяцев' : 'Доступ на 6 месяцев';
    order.grant = 'evening';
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
  const photo = 'sertifikat/img/' + (['evening', 'club'].includes(cert.product) ? cert.product : 'image') + '-mail.jpg';
  const label = "font-family:Montserrat,'Helvetica Neue',Arial,sans-serif;font-size:10px;letter-spacing:.2em;text-transform:uppercase;color:#6A6A6A;";
  const name = "font-family:Didot,'Times New Roman',serif;font-size:22px;line-height:1.2;color:#111;";
  // Верх письма повторяет сертификат на сайте (sertifikat/cert.css): имидж = экран приложения справа, остальные = текст поверх фото
  const sans = "font-family:Montserrat,'Helvetica Neue',Arial,sans-serif;";
  const mu = `<div style="font-family:'Bodoni Moda',Didot,'Times New Roman',serif;font-size:32px;line-height:1;letter-spacing:.08em;color:#C9A96A;">MU</div>`;
  const kind = `<div style="${sans}font-size:10px;line-height:1.6;letter-spacing:.2em;text-transform:uppercase;color:#FFFFFF;">Подарочный<br>сертификат</div>`;
  const heading = (size) => `<div style="font-family:'Bodoni Moda',Didot,'Times New Roman',serif;font-size:${size}px;line-height:1.05;letter-spacing:.02em;text-transform:uppercase;color:#FFFFFF;">${esc(cert.title)}</div><div style="margin-top:12px;${sans}font-size:13px;line-height:1.5;color:#E0E0E0;">${esc(cert.detail)}</div>`;
  const src = 'https://www.milaushakova.com/' + photo;
  const top = cert.grant === 'image'
    ? `<tr><td bgcolor="#111111" style="background:#111111;padding:28px 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td width="54%" valign="top" style="padding-right:12px;">${mu}<div style="height:14px;line-height:14px;font-size:0;">&nbsp;</div>${kind}</td>
<td width="46%" rowspan="2" align="right" valign="top" style="font-size:0;line-height:0;"><img src="${src}" width="216" alt="Система имиджа" style="display:inline-block;width:100%;max-width:216px;height:auto;border:0;"></td></tr>
<tr><td valign="bottom" style="padding:24px 12px 6px 0;">${heading(25)}</td></tr></table></td></tr>`
    : `<tr><td background="${src}" bgcolor="#111111" valign="top" style="background:#111111 url('${src}') center/cover no-repeat;"><table role="presentation" width="100%" height="460" cellpadding="0" cellspacing="0" style="height:460px;">
<tr><td valign="top" style="padding:28px 0 0 28px;">${mu}</td><td align="right" valign="top" style="padding:28px 28px 0 0;">${kind}</td></tr>
<tr><td colspan="2" valign="bottom" style="padding:0 28px 28px;">${heading(32)}</td></tr></table></td></tr>`;
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;background:#F7F5F1;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#F7F5F1" style="background:#F7F5F1;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" bgcolor="#FFFFFF" style="width:100%;max-width:560px;background:#FFFFFF;">
${top}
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

// Одно письмо, только получателю (решение Яны 07.12). Чек покупателю шлёт Продамус.
export function certificateEmails(cert, access, guideUrl, page, now = new Date()) {
  const emails = [{
    to: cert.toEmail,
    subject: 'Подарочный сертификат № ' + page.num + '. ' + cert.title,
    html: letter(cert, access, guideUrl, page, now),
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

// Ссылка на форму Продамуса. order_id возвращается в уведомлении как order_num.
export function prodamusLink(id, order, secret) {
  const data = {
    order_id: 'cert-' + id,
    customer_email: order.payerEmail,
    products: [{ name: 'Подарочный сертификат. ' + order.title.replace(/\u00a0/g, ' ') + (order.grant === 'evening' ? '' : '. ' + order.detail), price: String(order.price), quantity: '1' }],
    do: 'pay',
    urlReturn: 'https://www.milaushakova.com/sertifikat/',
    urlSuccess: 'https://www.milaushakova.com/sertifikat/?sent=1',
  };
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(data)) {
    if (k === 'products') for (const [f, x] of Object.entries(v[0])) q.set('products[0][' + f + ']', x);
    else q.set(k, v);
  }
  q.set('signature', signVariants(data, secret)[1]); // [1] = как json_encode в PHP: косая черта экранирована
  return 'https://milaushakova.payform.ru/?' + q;
}

// Номер сертификата из уведомления Продамуса или пустая строка, если это другая покупка.
export function prodamusCertId(body) {
  const m = /^cert-([\w-]{6,40})$/.exec(String((body && body.order_num) || '').trim());
  return m ? m[1] : '';
}

// Сумма в рублях. Другая валюта даёт NaN: 7000 тенге не должны открыть подарок за 7000 рублей.
export function prodamusPaid(body) {
  if (body.currency && String(body.currency).toLowerCase() !== 'rub') return NaN;
  return body.sum != null ? body.sum : body.order_sum;
}

// Почтовый сервис не принял письмо: Яна узнаёт сразу и отправляет страницу сертификата сама.
export function certMailFailed(id, m) {
  return {
    subject: 'Сертификат оплачен, но письмо не ушло',
    html: `<p>Не отправлено письмо «${esc(m.subject)}» на ${esc(m.to)}${m.sendAt ? ', дата отправки ' + esc(m.sendAt.slice(0, 10)) : ''}.</p><p>Страница сертификата: ${esc(certPageUrl(id))}</p>`,
  };
}

// Деньги пришли, а сертификат не выдан: чужая сумма (промокод, валюта) или заказ не найден.
export function certProblemMail(id, body, error) {
  return {
    subject: 'Сертификат оплачен, но не отправлен',
    html: `<p>${error === 'amount' ? 'Сумма или валюта не совпала с ценой сертификата (например, промокод).' : 'Заказ сертификата не найден.'} Проверьте оплату в Продамусе и выдайте сертификат вручную.</p><p>Заказ: cert-${esc(id)}, номер в Продамусе: ${esc(body.order_id)}. Оплачено: ${esc(body.sum)} ${esc(body.currency)}. Почта: ${esc(body.customer_email)}.</p>`,
  };
}

export async function fulfillCertificate(store, id, paidValue, opts = {}) {
  const cert = await store.getJson('cert:' + id);
  if (!cert || cert.price == null) return { ok: false, error: 'missing' };
  const paid = Number(String(paidValue == null ? '' : paidValue).replace(/\s/g, '').replace(',', '.'));
  if (paid !== Number(cert.price)) return { ok: false, error: 'amount' };
  const first = await store.setNx('certpaid:' + id, '1');
  if (!first) return { ok: true, skipped: 'duplicate' };
  const now = opts.now || new Date();
  // Отложенный подарок: срок, тексты и письмо Яне считаются от дня отправки, чтобы не раскрыть сюрприз
  const deferred = cert.sendAt && Date.parse(cert.sendAt) > now.getTime();
  const day = deferred ? new Date(cert.sendAt) : now;
  let access = null;
  try {
    if (cert.grant === 'image') {
      const name = (cert.tier === 'premium' ? 'Система Имиджа Премиум' : 'Система Имиджа Базовый') + (cert.sex === 'm' ? ' · Мужская' : ' · Женская');
      // У получателя уже есть доступ: продлеваем его как обычно, чтобы не потерять текущий тариф
      const cur = deferred ? await store.getJson('acc:' + cert.toEmail) : null;
      const from = cur && new Date(cur.until) > now ? now : day;
      const r = await (opts.applyPayment || applyPayment)(store, {
        payment_status: 'success',
        order_id: 'cert-' + id,
        order_num: name,
        customer_email: cert.toEmail,
      }, from);
      if (!r.access) throw new Error(r.skipped || 'access');
      access = r.access;
    }
    // Подарок на день после запуска в список рассылки 12.12 не попадает: ссылку отправляет Яна по письму в день подарка
    if (cert.grant === 'evening' && !(deferred && day.getTime() >= VECHER_START)) {
      await applyVecherPayment(store, { email: cert.toEmail, orderId: 'cert-' + id, amount: cert.price, source: 'certificate' }, now);
    }
    await store.setJson('cert:' + id, { ...cert, status: 'paid' });
    const page = { num: certNumber(id), url: certPageUrl(id) };
    const emails = certificateEmails(cert, access, opts.guideUrl || '', page, day);
    if (deferred) for (const m of emails) m.sendAt = cert.sendAt;
    return { ok: true, emails, access };
  } catch (e) {
    await store.del('certpaid:' + id);
    throw e;
  }
}
