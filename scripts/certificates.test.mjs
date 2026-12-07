import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareOrder, fulfillCertificate, certNumber, certPageUrl, fetchVerifiedPayment } from '../lib/certificates.mjs';

function memStore() {
  const m = new Map();
  return {
    getJson: async (k) => (m.has(k) ? JSON.parse(m.get(k)) : null),
    setJson: async (k, v) => { m.set(k, JSON.stringify(v)); },
    setNx: async (k, v) => { if (m.has(k)) return false; m.set(k, v); return true; },
    del: async (k) => { m.delete(k); },
  };
}

const base = { toName: 'Анна', fromName: 'Ира', toEmail: 'Anna@Mail.ru', payerEmail: 'ira@mail.ru', wish: 'С теплом' };

test('вечер: 1500 до запуска 12.12, потом 1990; получатель попадает в список предпродажи', async () => {
  const before = new Date('2026-12-11T20:59:00Z');
  const after = new Date('2026-12-11T21:00:00Z');
  const { order } = prepareOrder({ ...base, product: 'evening' }, before);
  assert.equal(order.price, 1500);
  assert.equal(prepareOrder({ ...base, product: 'evening' }, after).order.price, 1990);
  const s = memStore();
  await s.setJson('cert:v', order);
  const r = await fulfillCertificate(s, 'v', '1500.00', { now: before });
  assert.equal((await s.getJson('vecher:buyer:anna@mail.ru')).source, 'certificate');
  assert.match(r.emails[0].html, /12 декабря 2026/);
  assert.match(r.emails[2].subject, /предпродажа/);
  await s.setJson('cert:w', order);
  const late = await fulfillCertificate(s, 'w', '1500.00', { now: after });
  assert.match(late.emails[2].subject, /отправить ссылку/);
});

test('дневную систему цвета в подарок не купить', () => {
  assert.equal(prepareOrder({ ...base, product: 'color' }).error, 'product');
});

test('имидж: сумма и версия не берутся из браузера', () => {
  const r = prepareOrder({ ...base, product: 'image', tier: 'premium', sex: 'm', price: 1 });
  assert.equal(r.order.price, 9900);
  assert.equal(r.order.sex, 'm');
  assert.equal(prepareOrder({ ...base, product: 'image', tier: 'base' }).error, 'option');
});

test('после оплаты доступ открывается получателю, повтор письма не шлёт', async () => {
  const s = memStore();
  const { order } = prepareOrder({ ...base, product: 'image', tier: 'base', sex: 'w' });
  await s.setJson('cert:abc', order);
  const now = new Date('2026-12-02T10:00:00Z');
  const r = await fulfillCertificate(s, 'abc', '7000.00', { now });
  assert.equal(r.ok, true);
  assert.equal(r.access.tier, 'base');
  assert.deepEqual(r.access.versions, ['w']);
  assert.equal(r.emails[0].to, 'anna@mail.ru');
  assert.match(r.emails[0].html, /Анна/);
  assert.equal(r.emails[1].to, 'ira@mail.ru');
  const again = await fulfillCertificate(s, 'abc', '7000.00', { now });
  assert.equal(again.skipped, 'duplicate');
});

test('чужая сумма доступ не открывает', async () => {
  const s = memStore();
  const { order } = prepareOrder({ ...base, product: 'club', months: '2' });
  await s.setJson('cert:c', order);
  const r = await fulfillCertificate(s, 'c', '1.00');
  assert.equal(r.error, 'amount');
  assert.equal(await s.getJson('certpaid:c'), null);
});

test('клуб не пишет доступ на сайт, а зовёт открыть вход', async () => {
  const s = memStore();
  const { order } = prepareOrder({ ...base, product: 'club', months: '3' });
  assert.equal(order.price, 9100);
  await s.setJson('cert:k', order);
  const r = await fulfillCertificate(s, 'k', '9100');
  assert.equal(r.access, null);
  assert.equal(r.emails[2].to, 'yaolkhina@gmail.com');
  assert.match(r.emails[2].subject, /клуб/);
});

test('номер сертификата детерминирован и читаем', () => {
  const id = 'dGVzdC1jZXJ0LWlk';
  const n = certNumber(id);
  assert.equal(n, certNumber(id));
  assert.match(n, /^MU-[0-9A-Z]{5}-[0-9A-Z]{5}-[0-9A-Z]{5}$/);
  assert.ok(!/[ILOU]/.test(n.replace(/^MU-/, '')));
  assert.notEqual(n, certNumber('другой-id'));
  assert.equal(certPageUrl(id), 'https://www.milaushakova.com/sertifikat/c/' + id);
});

test('письмо несёт номер и ссылку на страницу сертификата', async () => {
  const s = memStore();
  const { order } = prepareOrder({ ...base, product: 'club', months: '2' });
  await s.setJson('cert:pg1', order);
  const r = await fulfillCertificate(s, 'pg1', '7100.00');
  const num = certNumber('pg1');
  assert.ok(r.emails[0].html.includes(num));
  assert.ok(r.emails[0].html.includes('https://www.milaushakova.com/sertifikat/c/pg1'));
  assert.ok(r.emails[0].subject.includes(num));
  assert.ok(r.emails[1].html.includes(num));
});

test('платёк подтверждается только ответом ЮKassa', async () => {
  const creds = { shopId: 'shop', secretKey: 'key' };
  const paid = { status: 'succeeded', paid: true, amount: { value: '7000.00' }, metadata: { cert: 'abc' } };
  const ok = await fetchVerifiedPayment('2f5b8f2c-000f-5000-9000-13e8a2b3c4d5', { ...creds, fetchFn: async () => ({ ok: true, json: async () => paid }) });
  assert.equal(ok.state, 'ok');
  assert.equal(ok.payment.metadata.cert, 'abc');
  const pending = await fetchVerifiedPayment('2f5b8f2c-000f-5000-9000-13e8a2b3c4d5', { ...creds, fetchFn: async () => ({ ok: true, json: async () => ({ status: 'pending', paid: false }) }) });
  assert.equal(pending.state, 'reject');
  const bad = await fetchVerifiedPayment('2f5b8f2c-000f-5000-9000-13e8a2b3c4d5', { ...creds, fetchFn: async () => ({ ok: false, json: async () => ({}) }) });
  assert.equal(bad.state, 'retry');
  const down = await fetchVerifiedPayment('2f5b8f2c-000f-5000-9000-13e8a2b3c4d5', { ...creds, fetchFn: async () => { throw new Error('net'); } });
  assert.equal(down.state, 'retry');
  assert.equal((await fetchVerifiedPayment('2f5b8f2c-000f-5000-9000-13e8a2b3c4d5', {})).state, 'retry');
  assert.equal((await fetchVerifiedPayment('плохой id!', creds)).state, 'retry');
});
