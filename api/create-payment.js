// Платежи ЮKassa для цифровых продуктов сайта.
// product: 'guide' — дневная система (по умолчанию), 'vecher' — «Вечер».
// У «Вечера» предпродажа до 12.12.2026 (мск): 1 500 ₽, затем 1 990 ₽.
const PRESALE_END = Date.parse('2026-12-12T00:00:00+03:00');

const PRODUCTS = {
  guide: {
    amount: () => '1990.00',
    description: () => 'Система цветовых сочетаний',
    returnUrl: () => 'https://www.milaushakova.com/thank-you',
  },
  vecher: {
    amount: () => (Date.now() < PRESALE_END ? '1500.00' : '1990.00'),
    description: () =>
      Date.now() < PRESALE_END
        ? 'Система цветовых сочетаний «Вечер» (предпродажа)'
        : 'Система цветовых сочетаний «Вечер»',
    returnUrl: () => 'https://www.milaushakova.com/vecher/?paid=1',
  },
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { email, product } = req.body || {};

  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Некорректный email' });
  }

  const productId = typeof product === 'string' && PRODUCTS[product] ? product : 'guide';
  const offer = PRODUCTS[productId];
  const amount = offer.amount();
  const description = offer.description();

  const shopId = process.env.YOOKASSA_SHOP_ID;
  const secretKey = process.env.YOOKASSA_SECRET_KEY;
  const idempotenceKey = crypto.randomUUID();

  try {
    const response = await fetch('https://api.yookassa.ru/v3/payments', {
      method: 'POST',
      headers: {
        'Authorization': 'Basic ' + Buffer.from(`${shopId}:${secretKey}`).toString('base64'),
        'Content-Type': 'application/json',
        'Idempotence-Key': idempotenceKey,
      },
      body: JSON.stringify({
        amount: { value: amount, currency: 'RUB' },
        confirmation: {
          type: 'redirect',
          return_url: offer.returnUrl(),
        },
        description,
        metadata: { email, product: productId },
        receipt: {
          customer: { email },
          items: [{
            description,
            quantity: '1',
            amount: { value: amount, currency: 'RUB' },
            vat_code: 1,
            payment_subject: 'commodity',
            payment_mode: 'full_prepayment',
          }],
        },
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('YooKassa error:', JSON.stringify(data));
      return res.status(500).json({ error: 'Ошибка создания платежа' });
    }

    return res.status(200).json({
      confirmationUrl: data.confirmation.confirmation_url,
    });

  } catch (err) {
    console.error('Server error:', err);
    return res.status(500).json({ error: 'Внутренняя ошибка' });
  }
}
