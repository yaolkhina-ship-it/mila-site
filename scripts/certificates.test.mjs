import test from 'node:test';
import assert from 'node:assert/strict';
import { unflatten, verifySign } from '../lib/access-core.mjs';
import { prepareOrder, fulfillCertificate, certNumber, certPageUrl, prodamusLink, prodamusCertId, prodamusPaid } from '../lib/certificates.mjs';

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
  assert.match(r.emails[1].subject, /предпродажа/);
  await s.setJson('cert:w', order);
  const late = await fulfillCertificate(s, 'w', '1500.00', { now: after });
  assert.match(late.emails[1].subject, /отправить ссылку/);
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
  assert.equal(r.emails.length, 1);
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
  assert.equal(r.emails[1].to, 'yaolkhina@gmail.com');
  assert.match(r.emails[1].subject, /клуб/);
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
  assert.ok(!r.emails.some((m) => m.to === 'ira@mail.ru'));
});

test('ссылка Продамуса: цена из каталога, подпись сходится, номер заказа узнаётся', () => {
  const { order } = prepareOrder({ ...base, product: 'evening' }, new Date('2026-12-08T10:00:00Z'));
  const u = new URL(prodamusLink('abcDEF_-1234', order, 'key'));
  const { signature, ...data } = unflatten(Object.fromEntries(u.searchParams));
  assert.equal(data.products[0].price, '1500');
  assert.equal(data.customer_email, 'ira@mail.ru');
  assert.ok(verifySign(data, signature, 'key'));
  assert.equal(prodamusCertId({ order_num: data.order_id }), 'abcDEF_-1234');
  assert.equal(prodamusCertId({ order_num: 'Система Имиджа Базовый' }), '');
});

test('оплата в другой валюте или без суммы сертификат не открывает', async () => {
  const s = memStore();
  const { order } = prepareOrder({ ...base, product: 'club', months: '2' });
  await s.setJson('cert:val', order);
  for (const body of [{ sum: '7100.00', currency: 'kzt' }, {}]) {
    assert.equal((await fulfillCertificate(s, 'val', prodamusPaid(body))).error, 'amount');
  }
  assert.equal((await fulfillCertificate(s, 'val', prodamusPaid({ sum: '7100.00', currency: 'rub' }))).ok, true);
});

test('дата отправки: письмо отложено, срок считается от неё, чужие даты не проходят', async () => {
  const now = new Date('2026-12-08T10:00:00Z');
  const img = { ...base, product: 'image', tier: 'base', sex: 'w' };
  for (const d of ['2026-12-01', '2027-03-08', 'завтра']) assert.equal(prepareOrder({ ...img, sendDay: d }, now).error, 'date');
  assert.equal(prepareOrder({ ...img, sendDay: '2027-01-06' }, now).error, undefined);
  const { order } = prepareOrder({ ...img, sendDay: '2026-12-31' }, now);
  assert.equal(order.sendAt, '2026-12-31T07:00:00.000Z');
  const s = memStore();
  await s.setJson('cert:d1', order);
  const r = await fulfillCertificate(s, 'd1', '7000', { now });
  assert.equal(r.emails[0].sendAt, order.sendAt);
  assert.equal(r.access.until.slice(0, 7), '2027-06');
  // действующий премиум не теряется до дня подарка
  const s2 = memStore();
  await s2.setJson('acc:anna@mail.ru', { tier: 'premium', until: '2026-12-20T00:00:00.000Z', versions: ['w'] });
  await s2.setJson('cert:d2', order);
  assert.equal((await fulfillCertificate(s2, 'd2', '7000', { now })).access.tier, 'premium');
  // оплатили уже после выбранного дня: письмо уходит сразу
  await s.setJson('cert:d3', order);
  assert.equal((await fulfillCertificate(s, 'd3', '7000', { now: new Date('2027-01-01T10:00:00Z') })).emails[0].sendAt, undefined);
});

test('«Вечер» на Новый год: рассылка 12.12 сюрприз не раскрывает', async () => {
  const now = new Date('2026-12-08T10:00:00Z');
  const { order } = prepareOrder({ ...base, product: 'evening', sendDay: '2026-12-31' }, now);
  assert.equal(order.price, 1500);
  assert.equal(order.detail, 'Вечерние образы для женщин и мужчин');
  const s = memStore();
  await s.setJson('cert:n', order);
  const r = await fulfillCertificate(s, 'n', '1500', { now });
  assert.equal(await s.getJson('vecher:buyer:anna@mail.ru'), null);
  assert.ok(r.emails.every((m) => m.sendAt === order.sendAt));
  assert.match(r.emails[1].subject, /отправить ссылку/);
});
