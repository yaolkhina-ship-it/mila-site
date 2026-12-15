// Уведомление Prodamus об оплате: проверяем подпись и записываем доступ.
// Секреты только в переменных окружения Vercel. Без верной подписи доступ не открывается.

export const config = { api: { bodyParser: false } };

async function readRaw(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

function parseBody(raw, contentType, unflatten) {
  const ct = String(contentType || '');
  if (ct.includes('application/json')) return JSON.parse(raw);
  const flat = {};
  if (ct.includes('multipart/form-data')) {
    const boundary = (ct.match(/boundary="?([^";]+)"?/) || [])[1];
    if (!boundary) return {};
    for (const part of raw.split('--' + boundary)) {
      const m = part.match(/name="([^"]+)"[^\r\n]*\r?\n(?:[^\r\n]+\r?\n)*\r?\n([\s\S]*?)\r?\n?$/);
      if (m) flat[m[1]] = m[2];
    }
    return unflatten(flat);
  }
  for (const [k, v] of new URLSearchParams(raw)) flat[k] = v;
  return unflatten(flat);
}

async function sendMail(to, { subject, html, sendAt }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'Мила Ушакова <style@milaushakova.com>',
      to,
      reply_to: 'yaolkhina@gmail.com',
      subject,
      html,
      ...(sendAt ? { scheduled_at: sendAt } : {}),
    }),
  });
  if (!r.ok) console.error('prodamus: mail status ' + r.status);
  return r.ok;
}

async function sendWelcome(email, access, welcomeMail) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return;
  const { subject, html } = welcomeMail(email, access);
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'Мила Ушакова <mila@milaushakova.com>',
      to: email,
      reply_to: 'yaolkhina@gmail.com',
      subject,
      html,
    }),
  });
  if (!r.ok) console.error('prodamus: mail status ' + r.status);
}

export default async function handler(req, res) {
  const { applyPayment, verifySign, unflatten, upstashStore, welcomeMail, addonMail } = await import('../lib/access-core.mjs');
  if (req.method !== 'POST') return res.status(200).send('ok');
  const secret = process.env.PRODAMUS_SECRET, url = process.env.KV_REST_API_URL, token = process.env.KV_REST_API_TOKEN;
  if (!secret || !url || !token) { console.error('prodamus: not configured'); return res.status(503).send('not configured'); }
  const raw = await readRaw(req);
  let data;
  try { data = parseBody(raw, req.headers['content-type'], unflatten); } catch (e) { return res.status(400).send('bad body'); }
  const sign = req.headers['sign'] || req.headers['Sign'];
  const signed = data && typeof data.submit === 'object' ? data.submit : data;
  // В журнал только служебное: ни почты, ни телефона
  console.log('prodamus: fields=' + Object.keys(data || {}).sort().join(',') + ' signPresent=' + !!sign);
  if (!verifySign(signed, sign, secret) && !verifySign(data, sign, secret)) {
    console.warn('prodamus: signature mismatch');
    return res.status(401).send('signature incorrect');
  }
  // 15.12: каждая успешная оплата в журнал продаж (Внутренняя система, отчёт в 10:00). Ошибка журнала не мешает выдаче доступа.
  if (String(signed.payment_status || data.payment_status || '').toLowerCase() === 'success') {
    try { const L = await import('../lib/sales-log.mjs'); await L.recordSale(url, token, L.saleFromProdamus(signed.products ? signed : data)); }
    catch (e) { console.error('prodamus: sales log failed'); }
  }
  // Подарочный сертификат: до «Вечера» и имиджа, иначе доступ получил бы плательщик, а не получатель.
  const C = await import('../lib/certificates.mjs');
  const certId = C.prodamusCertId(signed);
  if (certId) {
    if (String(signed.payment_status || '').toLowerCase() !== 'success') return res.status(200).send('success');
    try {
      const r = await C.fulfillCertificate(upstashStore(url, token), certId, C.prodamusPaid(signed));
      console.log('prodamus: cert=' + (r.error || r.skipped || 'granted'));
      const mails = r.ok ? r.emails || [] : [{ to: 'yaolkhina@gmail.com', ...C.certProblemMail(certId, signed, r.error) }];
      for (const m of mails) {
        const sent = await sendMail(m.to, m).catch(() => false);
        if (!sent) {
          console.error('prodamus: cert mail failed');
          await sendMail('yaolkhina@gmail.com', C.certMailFailed(certId, m)).catch(() => false);
        }
      }
      return res.status(200).send('success');
    } catch (e) {
      console.error('prodamus: cert store failed'); // 500: Prodamus повторит уведомление
      return res.status(500).send('error');
    }
  }
  // «Вечер» — отдельный продукт (предпродажа до 12.12.2026): applyPayment его
  // пропускает как other-product, поэтому выдача здесь, до логики «Системы имиджа».
  const V = await import('../lib/vecher.mjs');
  if (V.isVecherProdamus(data)) {
    if (String(data.payment_status || '').toLowerCase() !== 'success') return res.status(200).send('success');
    try {
      const r = await V.applyVecherPayment(upstashStore(url, token), { ...V.prodamusVecherFields(data), source: 'prodamus' });
      console.log('prodamus: vecher=' + (r.skipped || 'granted'));
      if (r.email && !r.skipped) {
        await sendMail(r.email, V.presaleMail()).catch((e) => console.error('prodamus: vecher mail failed'));
        await sendMail('yaolkhina@gmail.com', V.noticeMail(r)).catch((e) => console.error('prodamus: vecher notice failed'));
      }
      return res.status(200).send('success');
    } catch (e) {
      console.error('prodamus: vecher store failed'); // 500: Prodamus повторит уведомление
      return res.status(500).send('error');
    }
  }
  try {
    const r = await applyPayment(upstashStore(url, token), data);
    console.log('prodamus: result=' + (r.skipped || r.error || 'granted'));
    if (r.access && r.email && r.addon) await sendWelcome(r.email, r.access, addonMail).catch((e) => console.error('prodamus: addon mail failed'));
    else if (r.access && r.email) await sendWelcome(r.email, r.access, welcomeMail).catch((e) => console.error('prodamus: mail failed'));
    else if (r.skipped === 'addon-without-access' && r.email) {
      const note = String(r.email).replace(/[<>&"]/g, '');
      await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: 'Мила Ушакова <mila@milaushakova.com>', to: 'yaolkhina@gmail.com', reply_to: 'yaolkhina@gmail.com', subject: 'Продамус: доплата не открыла мужскую версию', html: `<p>Доплата пришла на почту ${note}, но действующего доступа на ней нет. Мужская версия не открылась.</p>` }) }).catch(() => {});
    }
    return res.status(200).send('success');
  } catch (e) {
    console.error('prodamus: store failed'); // 500: Prodamus повторит уведомление
    return res.status(500).send('error');
  }
}
