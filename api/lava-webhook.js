// Пересылка вебхуков Lava в бот клуба на Railway.
// Сервер Lava (Россия) не достаёт до Railway напрямую, а до сайта на Vercel достаёт.
// Запрос пропускаем, если он пришёл с IP Lava (из их документации) или с верным X-Api-Key.
// Ключ для бота берётся из переменной окружения LAVA_WEBHOOK_KEY (в репозитории его нет).

const BOT_WEBHOOK = 'https://mila-bot-production-14c0.up.railway.app/lava/webhook';
// 20.12.2026: в документации Lava (developers.lava.top, «Ошибки») адрес 45.89.26.129; прежний 158.160.60.174 оставлен на случай возврата.
const LAVA_IPS = ['45.89.26.129', '158.160.60.174'];

async function readRaw(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

async function sendMail(to, { subject, html }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'Мила Ушакова <style@milaushakova.com>',
      to,
      reply_to: 'yaolkhina@gmail.com',
      subject,
      html,
    }),
  });
  if (!r.ok) console.error('lava: mail status ' + r.status);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(200).send('ok');
  }
  const key = process.env.LAVA_WEBHOOK_KEY || '';
  const ip = String(req.headers['x-real-ip'] || '').trim();
  const sentKey = String(req.headers['x-api-key'] || '');
  const fromLava = LAVA_IPS.includes(ip);
  console.log(`lava-webhook: ip=${ip} fromLava=${fromLava} keyHeader=${sentKey ? 'yes' : 'no'} keyOk=${!!key && sentKey === key}`);
  if (!key || (!fromLava && sentKey !== key)) {
    return res.status(403).send('forbidden');
  }
  let body = await readRaw(req);
  if (!body && req.body) body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
  // «Вечер» — продукт сайта, бот о нём не знает: выдача предпродажи здесь,
  // боту такие события не пересылаем (иначе он ответит «пользователь не найден»).
  let json = null;
  try { json = JSON.parse(body); } catch (e) { /* не JSON — проксируем боту как раньше */ }
  // 15.12: счёт создан сайтом через API (api/lava-pay.js) — открываем доступ здесь, боту не пересылаем
  const cid = json && String(json.contractId || json.invoiceId || json.id || '');
  if (cid && process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
    const { upstashStore } = await import('../lib/access-core.mjs');
    const store = upstashStore(process.env.KV_REST_API_URL, process.env.KV_REST_API_TOKEN);
    if (await store.getJson('lavapay:' + cid)) {
      const ev = String(json.eventType || '');
      if (ev !== 'payment.success') { console.log('lava: site invoice event=' + ev); return res.status(200).send('ok'); }
      try {
        const { grantLavaInvoice } = await import('../lib/lava-pay.mjs');
        const r = await grantLavaInvoice(store, process.env.LAVA_API_KEY || '', cid, { status: 'success', mail: process.env.RESEND_API_KEY, receipt: json.amount != null ? { amount: json.amount, currency: json.currency } : null });
        console.log('lava: site invoice ' + (r.paid ? (r.again ? 'again' : 'granted') : r.error || r.status));
        return res.status(200).send('ok');
      } catch (e) { console.error('lava: site invoice failed'); return res.status(502).send('error'); }
    }
  }
  const V = await import('../lib/vecher.mjs');
  if (json && V.isVecherLava(json, process.env.VECHER_LAVA_OFFER_ID || '')) {
    const url = process.env.KV_REST_API_URL, token = process.env.KV_REST_API_TOKEN;
    if (!url || !token) { console.error('lava: vecher not configured'); return res.status(503).send('not configured'); }
    try {
      const { upstashStore } = await import('../lib/access-core.mjs');
      const r = await V.applyVecherPayment(upstashStore(url, token), { ...V.lavaVecherFields(json), source: 'lava' });
      console.log('lava: vecher=' + (r.skipped || 'granted'));
      if (r.email && !r.skipped) {
        await sendMail(r.email, V.presaleMail()).catch(() => console.error('lava: vecher mail failed'));
        await sendMail('yaolkhina@gmail.com', V.noticeMail(r)).catch(() => console.error('lava: vecher notice failed'));
      }
      return res.status(200).send('ok');
    } catch (e) {
      console.error('lava: vecher store failed'); // 502: Lava повторит уведомление
      return res.status(502).send('error');
    }
  }
  // В журнал — только id продукта/оффера: по ним видно, что пришло не-«Вечер» (и id оффера «Вечера», если Lava шлёт его вместо product.id)
  if (json) console.log('lava: forward event=' + String(json.eventType || '?') + ' product=' + String((json.product && json.product.id) || '?') + ' offer=' + String(json.offerId || '?'));
  try {
    const r = await fetch(BOT_WEBHOOK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Api-Key': key },
      body,
      signal: AbortSignal.timeout(8000),
    });
    const text = await r.text();
    return res.status(r.status).send(text);
  } catch (e) {
    return res.status(502).send('bot unreachable');
  }
}
