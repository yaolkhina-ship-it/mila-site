// Форма сертификата создаёт оплату. Сумма берётся из каталога, не из браузера.
// lib/*.mjs подключаются через import() внутри обработчика: статический импорт на Vercel падает с ERR_REQUIRE_ESM.
import crypto from 'node:crypto';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const { prepareOrder } = await import('../lib/certificates.mjs');
  const { upstashStore } = await import('../lib/access-core.mjs');
  const prepared = prepareOrder(req.body || {});
  if (prepared.error) return res.status(400).json({ error: prepared.error });
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  const shopId = process.env.YOOKASSA_SHOP_ID;
  const secretKey = process.env.YOOKASSA_SECRET_KEY;
  if (!url || !token || !shopId || !secretKey) return res.status(503).json({ error: 'config' });
  const order = prepared.order;
  const id = crypto.randomBytes(9).toString('base64url');
  const store = upstashStore(url, token);
  await store.setJson('cert:' + id, order);
  const amount = order.price.toFixed(2);
  try {
    const response = await fetch('https://api.yookassa.ru/v3/payments', {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(shopId + ':' + secretKey).toString('base64'),
        'Content-Type': 'application/json',
        'Idempotence-Key': id,
      },
      body: JSON.stringify({
        amount: { value: amount, currency: 'RUB' },
        confirmation: { type: 'redirect', return_url: 'https://www.milaushakova.com/sertifikat/?sent=1' },
        description: 'Подарочный сертификат. ' + order.title,
        metadata: { cert: id },
        receipt: {
          customer: { email: order.payerEmail },
          items: [{
            description: 'Подарочный сертификат. ' + order.title,
            quantity: '1',
            amount: { value: amount, currency: 'RUB' },
            vat_code: 1,
            payment_subject: 'service',
            payment_mode: 'full_prepayment',
          }],
        },
      }),
    });
    const data = await response.json();
    if (!response.ok || !data.confirmation || !data.confirmation.confirmation_url) {
      console.error('certificate: yookassa ' + response.status + ' ' + (data.code || '') + ' ' + (data.parameter || '') + ' ' + (data.description || ''));
      await store.del('cert:' + id);
      return res.status(502).json({ error: 'pay' });
    }
    return res.status(200).json({ confirmationUrl: data.confirmation.confirmation_url });
  } catch (e) {
    await store.del('cert:' + id);
    return res.status(502).json({ error: 'pay' });
  }
}
