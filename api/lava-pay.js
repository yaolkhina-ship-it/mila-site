// 15.12.2026: оплата Lava через API вместо прямых ссылок app.lava.top/products/…
// Lava присылает вебхуки и показывает оплату в API только для счетов, созданных через API.
// POST /api/lava-pay?do=create {product, email, currency} → счёт Lava, возвращаем ссылку оплаты.
//   После оплаты Lava возвращает покупателя на /moi/?paid=<invoiceId>.
// POST /api/lava-pay?do=check {id} → спрашиваем у Lava статус счёта (GET /api/v1/invoices/{id}); оплачен → открываем доступ.
// Тот же доступ открывает вебхук payment.success (api/lava-webhook.js → grantLavaInvoice). Повтор ничего не задваивает.
import { upstashStore } from '../lib/access-core.mjs';
import { LAVA_PRODUCTS, createLavaInvoice, grantLavaInvoice } from '../lib/lava-pay.mjs';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  const url = process.env.KV_REST_API_URL, token = process.env.KV_REST_API_TOKEN, key = process.env.LAVA_API_KEY;
  if (!url || !token || !key) return res.status(503).json({ ok: false, error: 'not-configured' });
  const store = upstashStore(url, token), action = req.query.do;
  let body = req.body || {};
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  try {
    if (action === 'create') {
      if (ip && (await store.incrExpire('rl:lavapay:' + ip, 3600)) > 20) return res.status(429).json({ ok: false, error: 'limit' });
      if (!LAVA_PRODUCTS[body.product]) return res.status(400).json({ ok: false, error: 'product' });
      const r = await createLavaInvoice(store, key, body);
      return res.status(r.ok ? 200 : 400).json(r);
    }
    if (action === 'check') {
      if (ip && (await store.incrExpire('rl:lavacheck:' + ip, 3600)) > 200) return res.status(429).json({ ok: false, error: 'limit' });
      const r = await grantLavaInvoice(store, key, String(body.id || ''), { mail: process.env.RESEND_API_KEY });
      return res.status(200).json(r);
    }
    return res.status(400).json({ ok: false });
  } catch (e) {
    console.error('lava-pay: ' + action + ' ' + e.message);
    return res.status(502).json({ ok: false, error: 'lava' });
  }
}
