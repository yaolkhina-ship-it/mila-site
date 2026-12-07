// Форма сертификата ведёт на оплату в Продамус. Сумма берётся из каталога, не из браузера.
// Подтверждает оплату только подписанное уведомление: api/prodamus-webhook.js.
// lib/*.mjs подключаются через import() внутри обработчика: статический импорт на Vercel падает с ERR_REQUIRE_ESM.
import crypto from 'node:crypto';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const { prepareOrder, prodamusLink } = await import('../lib/certificates.mjs');
  const { upstashStore } = await import('../lib/access-core.mjs');
  const prepared = prepareOrder(req.body || {});
  if (prepared.error) return res.status(400).json({ error: prepared.error });
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  const secret = process.env.PRODAMUS_SECRET;
  if (!url || !token || !secret) return res.status(503).json({ error: 'config' });
  const id = crypto.randomBytes(9).toString('base64url');
  try {
    await upstashStore(url, token).setJson('cert:' + id, prepared.order);
  } catch (e) {
    console.error('certificate: store failed');
    return res.status(502).json({ error: 'pay' });
  }
  return res.status(200).json({ confirmationUrl: prodamusLink(id, prepared.order, secret) });
}
