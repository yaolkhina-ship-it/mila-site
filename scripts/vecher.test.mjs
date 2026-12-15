// node --test scripts/vecher.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../lib/vecher.mjs';

function memStore() {
  const m = new Map();
  return {
    m,
    getJson: async (k) => (m.has(k) ? JSON.parse(m.get(k)) : null),
    setJson: async (k, v) => { m.set(k, JSON.stringify(v)); },
    setNx: async (k, v) => { if (m.has(k)) return false; m.set(k, v); return true; },
    incrExpire: async (k) => { const n = (+m.get(k) || 0) + 1; m.set(k, String(n)); return n; },
    del: async (k) => { m.delete(k); },
  };
}
const NOW = new Date('2026-12-05T10:00:00Z');

// ── Распознавание оплаты «Вечера» в уведомлении Prodamus ──

test('prodamus: «Вечер» в названии позиции', () => {
  const body = { payment_status: 'success', order_num: 'Заказ 4815', customer_email: 'a@b.ru', products: [{ name: 'Система цветовых сочетаний «Вечер» (предпродажа)', sum: '1500' }] };
  assert.equal(V.isVecherProdamus(body), true);
});
test('prodamus: «Вечер» в номере заказа', () => {
  const body = { payment_status: 'success', order_num: 'Система «Вечер»', products: [{ name: 'Доступ', sum: '1500' }] };
  assert.equal(V.isVecherProdamus(body), true);
});
test('prodamus: общее название + сумма предпродажи 1500', () => {
  const body = { payment_status: 'success', order_num: 'Доступ к обучающим материалам', order_sum: '1500', products: [{ name: 'Доступ к обучающим материалам', sum: '1500' }] };
  assert.equal(V.isVecherProdamus(body), true);
});
test('prodamus: общее название + сумма после предпродажи 1990', () => {
  const body = { payment_status: 'success', order_sum: '1990', products: [{ name: 'Доступ к обучающим материалам', sum: '1990' }] };
  assert.equal(V.isVecherProdamus(body), true);
});
test('prodamus: «Система имиджа» не перехватывается', () => {
  const premium = { payment_status: 'success', order_num: 'Система Имиджа Премиум', products: [{ name: 'Система Имиджа Премиум', sum: '9900' }] };
  assert.equal(V.isVecherProdamus(premium), false);
  const genericBase = { payment_status: 'success', order_sum: '7000', products: [{ name: 'Доступ к обучающим материалам', sum: '7000' }] };
  assert.equal(V.isVecherProdamus(genericBase), false);
  const addon = { payment_status: 'success', order_sum: '4900', products: [{ name: 'Доступ к обучающим материалам', sum: '4900' }] };
  assert.equal(V.isVecherProdamus(addon), false);
});
test('prodamus: products объектом (unflatten) тоже читается', () => {
  const body = { payment_status: 'success', products: { 0: { name: 'Система «Вечер»', sum: '1500' } } };
  assert.equal(V.isVecherProdamus(body), true);
});

// ── Распознавание оплаты «Вечера» в вебхуке Lava ──

test('lava: по id продукта из ссылки оплаты', () => {
  assert.equal(V.isVecherLava({ eventType: 'payment.success', product: { id: V.VECHER_LAVA_PRODUCT } }), true);
});
test('lava: по offerId из переменной окружения', () => {
  assert.equal(V.isVecherLava({ offerId: 'offer-123' }, 'offer-123'), true);
  assert.equal(V.isVecherLava({ offerId: 'offer-123' }, ''), false);
});
test('lava: клубный продукт не перехватывается', () => {
  assert.equal(V.isVecherLava({ eventType: 'payment.success', product: { id: '16ee8e34-95b0-485e-9ee0-f9e812cb2782', name: 'Клуб «В моём стиле»' } }), false);
});

// ── Поля из вебхуков ──

test('prodamus: поля покупателя', () => {
  const f = V.prodamusVecherFields({ customer_email: 'A@B.ru', order_id: '991', order_sum: '1500', products: [{ name: '«Вечер»', sum: '1500' }] });
  assert.deepEqual(f, { email: 'A@B.ru', orderId: '991', amount: '1500' });
});
test('lava: поля покупателя', () => {
  const f = V.lavaVecherFields({ buyer: { email: 'a@b.ru' }, contractId: 'c-1', amount: { value: 1500 } });
  assert.deepEqual(f, { email: 'a@b.ru', orderId: 'c-1', amount: '1500' });
});

// ── Запись покупателя ──

test('покупатель записывается для доступа 12.12', async () => {
  const s = memStore();
  const r = await V.applyVecherPayment(s, { email: ' Vera@Gmail.com ', orderId: 'o1', amount: '1500', source: 'prodamus' }, NOW);
  assert.equal(r.ok, true); assert.equal(r.isNew, true); assert.equal(r.email, 'vera@gmail.com');
  const rec = await s.getJson('vecher:buyer:vera@gmail.com');
  assert.equal(rec.paymentId, 'o1'); assert.equal(rec.amount, '1500'); assert.equal(rec.source, 'prodamus');
});
test('повтор того же уведомления — дубликат, записей не дублирует', async () => {
  const s = memStore();
  await V.applyVecherPayment(s, { email: 'a@b.ru', orderId: 'o1', amount: '1500', source: 'lava' }, NOW);
  const r2 = await V.applyVecherPayment(s, { email: 'a@b.ru', orderId: 'o1', amount: '1500', source: 'lava' }, NOW);
  assert.equal(r2.skipped, 'duplicate');
});
test('вторая покупка с другим заказом обновляет запись (для возврата дубля)', async () => {
  const s = memStore();
  await V.applyVecherPayment(s, { email: 'a@b.ru', orderId: 'o1', amount: '1500', source: 'prodamus' }, NOW);
  const r2 = await V.applyVecherPayment(s, { email: 'a@b.ru', orderId: 'o2', amount: '1500', source: 'prodamus' }, NOW);
  assert.equal(r2.ok, true); assert.equal(r2.isNew, false); assert.equal(r2.paymentId, 'o2');
});
test('без почты — на ручной разбор, доступ не теряется', async () => {
  const s = memStore();
  const r = await V.applyVecherPayment(s, { email: '', orderId: 'o9', amount: '1500', source: 'lava' }, NOW);
  assert.equal(r.skipped, 'no-email');
  assert.ok(await s.getJson('vecher:review:o9'));
});

// ── Письма ──

test('письмо после оплаты: доступ открыт, ссылка на приложение', () => {
  const m = V.presaleMail();
  assert.match(m.subject, /ВЕЧЕР/);
  assert.match(m.html, /доступ к системе/);
  assert.match(m.html, /moi\/\?go=vecher/); // 15.12: письма ведут в «Мои продукты»
});
test('уведомление о покупке: почта и сумма экранируются', () => {
  const m = V.noticeMail({ email: 'a@b.ru', paymentId: 'o1', amount: '1500', source: 'lava' });
  assert.match(m.subject, /Вечер.*a@b\.ru/);
  assert.match(m.html, /1500/);
  const evil = V.noticeMail({ email: '<b>@b.ru', paymentId: '', amount: '', source: '' });
  assert.ok(!evil.html.includes('<b>@'));
});

// ── Кинозал ──
test('кинозал: покупатель видит видео, чужая почта нет', async () => {
  const s = memStore();
  await V.applyVecherPayment(s, { email: ' Buyer@Mail.ru ', orderId: 'k1', amount: '1500', source: 'prodamus' }, NOW);
  assert.deepEqual(await V.kinoAccess(s, 'buyer@mail.ru'), { ok: true, email: 'buyer@mail.ru', video: null });
  await s.setJson('vecher:kino', { id: 'abc123', title: 'Винтаж' });
  const r = await V.kinoAccess(s, 'BUYER@mail.ru ');
  assert.equal(r.ok, true); assert.equal(r.video.id, 'abc123');
  const no = await V.kinoAccess(s, 'stranger@mail.ru');
  assert.equal(no.ok, false); assert.equal(no.error, 'not-buyer'); assert.equal(no.video, undefined);
  assert.equal((await V.kinoAccess(s, 'не почта')).error, 'email');
});
test('кинозал: ручной список и штаб', async () => {
  const s = memStore();
  await s.setJson('vecher:kino:extra', ['Gift@Ya.ru']);
  assert.equal((await V.kinoAccess(s, 'gift@ya.ru')).ok, true);
  assert.equal((await V.kinoAccess(s, 'yaolkhina@gmail.com')).ok, true);
});
test('кинозал: лимит попыток с одного IP', async () => {
  const s = memStore();
  for (let i = 0; i < V.KINO_LIMIT; i++) await V.kinoAccess(s, 'x' + i + '@a.ru', '1.2.3.4');
  assert.equal((await V.kinoAccess(s, 'yaolkhina@gmail.com', '1.2.3.4')).error, 'limit');
  assert.equal((await V.kinoAccess(s, 'yaolkhina@gmail.com', '5.6.7.8')).ok, true);
});

// ── Lava по ссылке из продукта ──
test('claimVecherLava: верный токен записывает покупателя, повтор не дублирует, чужой токен отклоняется', async () => {
  const s = memStore();
  const crypto = await import('node:crypto');
  const claims = new Set([crypto.createHash('sha256').update('tok123').digest('hex')]);
  assert.deepEqual(await V.claimVecherLava(s, 'bad', 'a@b.ru', new Date(), claims), { ok: false, error: 'link' });
  assert.equal((await V.claimVecherLava(s, 'tok123', 'нет', new Date(), claims)).error, 'email');
  const r = await V.claimVecherLava(s, 'tok123', 'Lava@Mail.ru', new Date(), claims);
  assert.equal(r.ok, true); assert.equal(r.again, false); assert.equal(r.email, 'lava@mail.ru');
  assert.equal((await s.getJson('vecher:buyer:lava@mail.ru')).source, 'lava-link');
  assert.equal((await V.claimVecherLava(s, 'tok123', 'lava@mail.ru', new Date(), claims)).again, true);
  assert.equal((await V.kinoAccess(s, 'lava@mail.ru')).ok, true);
});
