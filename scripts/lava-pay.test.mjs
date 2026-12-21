// node --test scripts/lava-pay.test.mjs — оплата Lava через API сайта (lib/lava-pay.mjs), сеть подменена
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLavaInvoice, grantLavaInvoice } from '../lib/lava-pay.mjs';

function memStore() {
  const m = new Map();
  return {
    m,
    getJson: async (k) => (m.has(k) ? JSON.parse(m.get(k)) : null),
    setJson: async (k, v) => { m.set(k, JSON.stringify(v)); },
    setNx: async (k, v) => { if (m.has(k)) return false; m.set(k, JSON.stringify(v)); return true; },
    incrExpire: async () => 1,
  };
}
const ID = '3e758c9a-9591-446e-a2c3-099e9473a402';
function fakeLava({ status = 'COMPLETED', created = 201 } = {}) {
  const calls = [];
  const f = async (url, opt = {}) => {
    calls.push({ url, body: opt.body ? JSON.parse(opt.body) : null });
    if (url.endsWith('/api/v3/invoice')) return { status: created, ok: created < 300, text: async () => JSON.stringify({ id: ID, paymentUrl: 'https://pay.lava.top/x' }) };
    if (url.includes('/api/v1/invoices/')) return { status: 200, ok: true, text: async () => JSON.stringify({ id: ID, status, buyer: { email: 'Buyer@Example.com' }, receipt: { amount: 1990, currency: 'RUB' } }) };
    if (url.includes('api.resend.com')) return { ok: true, status: 200, text: async () => '{}' };
    throw new Error('unexpected ' + url);
  };
  f.calls = calls;
  return f;
}

test('create: счёт с оффером Цвета, почтой, валютой и возвратом в кабинет', async () => {
  const s = memStore(), f = fakeLava();
  const r = await createLavaInvoice(s, 'k', { product: 'color', email: ' Buyer@Example.com ', currency: 'eur' }, f);
  assert.equal(r.ok, true); assert.equal(r.paymentUrl, 'https://pay.lava.top/x');
  const b = f.calls[0].body;
  assert.equal(b.offerId, '3054d882-d6e1-4e48-a49a-05a78d98b54c'); assert.equal(b.email, 'buyer@example.com'); assert.equal(b.currency, 'EUR');
  assert.match(b.successful_return_url, /^https:\/\/www\.milaushakova\.com\/moi\//);
  assert.deepEqual((await s.getJson('lavapay:' + ID)).product, 'color');
});

test('create: неизвестный продукт, плохая почта, валюта', async () => {
  const s = memStore(), f = fakeLava();
  assert.equal((await createLavaInvoice(s, 'k', { product: 'x', email: 'a@b.ru' }, f)).error, 'product');
  assert.equal((await createLavaInvoice(s, 'k', { product: 'color', email: 'nope' }, f)).error, 'email');
  assert.equal((await createLavaInvoice(s, 'k', { product: 'color', email: 'a@b.ru', currency: 'GEL' }, f)).error, 'currency');
  assert.equal(f.calls.length, 0);
});

test('check: оплачено → color:buyer, письма, повтор не задваивает', async () => {
  const s = memStore(), f = fakeLava();
  await createLavaInvoice(s, 'k', { product: 'color', email: 'buyer@example.com' }, f);
  const r = await grantLavaInvoice(s, 'k', ID, { mail: 'rk', fetchFn: f });
  assert.equal(r.paid, true); assert.equal(r.product, 'color');
  assert.ok(await s.getJson('color:buyer:buyer@example.com'));
  assert.equal(f.calls.filter((c) => c.url.includes('resend')).length, 2);
  const again = await grantLavaInvoice(s, 'k', ID, { mail: 'rk', fetchFn: f });
  assert.equal(again.again, true);
  assert.equal(f.calls.filter((c) => c.url.includes('resend')).length, 2);
});

test('check: не оплачено → paid:false, доступа нет', async () => {
  const s = memStore(), f = fakeLava({ status: 'FAILED' });
  await createLavaInvoice(s, 'k', { product: 'color', email: 'buyer@example.com' }, f);
  const r = await grantLavaInvoice(s, 'k', ID, { fetchFn: f });
  assert.equal(r.paid, false); assert.equal(r.status, 'failed');
  assert.equal(await s.getJson('color:buyer:buyer@example.com'), null);
});

test('check: чужой счёт (не создан сайтом) не открывает ничего', async () => {
  const s = memStore(), f = fakeLava();
  assert.equal((await grantLavaInvoice(s, 'k', ID, { fetchFn: f })).error, 'unknown');
  assert.equal(f.calls.length, 0);
});

test('вебхук: статус success без запроса в Lava, «Вечер» записывается покупателем', async () => {
  const s = memStore(), f = fakeLava();
  await createLavaInvoice(s, 'k', { product: 'vecher', email: 'v@example.com' }, f);
  const n = f.calls.length;
  const r = await grantLavaInvoice(s, 'k', ID, { status: 'success', fetchFn: f, receipt: { amount: 1990, currency: 'RUB' } });
  assert.equal(r.paid, true); assert.equal(r.product, 'vecher');
  assert.equal(f.calls.slice(n).filter((c) => c.url.includes('/invoices/')).length, 0);
  assert.ok(await s.getJson('vecher:buyer:v@example.com'));
});

test('image: счёт Премиум для двоих → доступ w+m на 6 месяцев, письмо и уведомление', async () => {
  const s = memStore(), f = fakeLava();
  const c = await createLavaInvoice(s, 'k', { product: 'image-wm-premium', email: 'buyer@example.com', currency: 'USD' }, f);
  assert.equal(c.ok, true); assert.equal(f.calls[0].body.offerId, '185ee087-17ec-4bc4-b728-ed5a4910b095');
  assert.match(f.calls[0].body.failure_return_url, /\/image$/);
  const r = await grantLavaInvoice(s, 'k', ID, { mail: 'rk', fetchFn: f });
  assert.equal(r.paid, true); assert.equal(r.product, 'image-wm-premium'); assert.equal(r.error, undefined);
  const { getAccess } = await import('../lib/access-core.mjs');
  const a = await getAccess(s, 'buyer@example.com');
  assert.equal(a.active, true); assert.equal(a.tier, 'premium'); assert.deepEqual([...a.versions].sort(), ['m', 'w']);
  assert.equal(f.calls.filter((c) => c.url.includes('resend')).length, 2);
});

test('image: доплата добавляет мужскую версию к купленной женской', async () => {
  const s = memStore(), f = fakeLava();
  await createLavaInvoice(s, 'k', { product: 'image-w-base', email: 'buyer@example.com' }, f);
  await grantLavaInvoice(s, 'k', ID, { fetchFn: f });
  const ID2 = 'aaaaaaaa-9591-446e-a2c3-099e9473a402';
  await s.setJson('lavapay:' + ID2, { product: 'image-addon-base', email: 'buyer@example.com' });
  const f2 = async (url, o) => url.includes('/api/v1/invoices/') ? { status: 200, ok: true, text: async () => JSON.stringify({ id: ID2, status: 'COMPLETED', buyer: { email: 'buyer@example.com' } }) } : f(url, o);
  const r = await grantLavaInvoice(s, 'k', ID2, { fetchFn: f2 });
  assert.equal(r.paid, true);
  const { getAccess } = await import('../lib/access-core.mjs');
  const a = await getAccess(s, 'buyer@example.com');
  assert.equal(a.tier, 'base'); assert.deepEqual([...a.versions].sort(), ['m', 'w']);
});

test('журнал продаж: оплата Lava через сайт записывается в sales:<день> с суммой и валютой', async () => {
  const s = memStore(), f = fakeLava(), cmds = [];
  const ff = async (url, o) => { if (url.startsWith('https://kv.test')) { cmds.push(JSON.parse(o.body)); return { ok: true, status: 200, json: async () => ({ result: 'OK' }), text: async () => '{"result":"OK"}' }; } return f(url, o); };
  const old = globalThis.fetch; globalThis.fetch = ff;
  process.env.KV_REST_API_URL = 'https://kv.test'; process.env.KV_REST_API_TOKEN = 't';
  try {
    await createLavaInvoice(s, 'k', { product: 'color', email: 'buyer@example.com', currency: 'EUR' }, ff);
    await grantLavaInvoice(s, 'k', ID, { fetchFn: ff });
  } finally { globalThis.fetch = old; delete process.env.KV_REST_API_URL; delete process.env.KV_REST_API_TOKEN; }
  const push = cmds.find((c) => c[0] === 'RPUSH');
  assert.ok(push, 'RPUSH в журнал'); assert.match(push[1], /^sales:\d{4}-\d\d-\d\d$/);
  const sale = JSON.parse(push[2]);
  assert.equal(sale.src, 'lava'); assert.equal(sale.sum, 1990); assert.equal(sale.cur, 'RUB'); assert.equal(sale.email, 'buyer@example.com');
});

test('набор «Все системы Милы»: без offerId счёт не создаётся', async () => {
  const s = memStore(), f = fakeLava();
  assert.equal((await createLavaInvoice(s, 'k', { product: 'all', email: 'a@b.ru' }, f)).error, 'product');
  assert.equal(f.calls.length, 0);
});

test('набор оплачен → Цвет, «Вечер» и Имидж Премиум, одно письмо покупателю', async () => {
  const s = memStore(), f = fakeLava();
  s.incrExpire = async () => 1;
  await s.setJson('lavapay:' + ID, { product: 'all', email: 'buyer@example.com' });
  const r = await grantLavaInvoice(s, 'k', ID, { mail: 'rk', fetchFn: f });
  assert.equal(r.paid, true); assert.equal(r.product, 'all');
  assert.ok(await s.getJson('color:buyer:buyer@example.com'));
  assert.ok(await s.getJson('vecher:buyer:buyer@example.com'));
  const acc = await s.getJson('acc:buyer@example.com');
  assert.equal(acc && acc.tier, 'premium');
  const mails = f.calls.filter((c) => c.url.includes('resend'));
  assert.equal(mails.length, 2);
  assert.match(mails[0].body.subject, /всем системам/);
  assert.equal(mails[1].body.to, 'yaolkhina@gmail.com');
  const again = await grantLavaInvoice(s, 'k', ID, { mail: 'rk', fetchFn: f });
  assert.equal(again.again, true);
});
