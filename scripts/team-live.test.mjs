// node --test scripts/team-live.test.mjs — живые оплаты во Внутренней системе (lib/team-live.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeLive, readJournal } from '../lib/team-live.mjs';
const now = new Date('2026-12-21T08:00:00Z');
const base = { built: 'x', source: 'Отчёт по продажам 2026.10.01-2026.12.21.xlsx + до 01.10 из Отчёт по продажам 2026.05.01-2026.11.16.xlsx', sales: [{ d: '2026-12-20 09:10', p: 'Система цвета «Вечер»', email: 'a@x.ru', sum: 1830.8, cur: 'RUB' }] };
const j = (at, o) => ({ at, src: 'lava', product: 'Система «Вечер»', email: 'a@x.ru', sum: 1990, cur: 'RUB', ...o });

test('оплата из отчёта Lava не задваивается, новая добавляется с комиссией', () => {
  const r = mergeLive(base, [j('2026-12-20T07:11:00Z'), j('2026-12-21T07:30:00Z', { src: 'prodamus', email: 'B@x.ru' })], now);
  assert.equal(r.sales.length, 2);
  assert.deepEqual([r.sales[1].d, r.sales[1].p, r.sales[1].sum, r.sales[1].fee, r.sales[1].email], ['2026-12-21 10:30', 'Система цвета «Вечер»', 1914.38, 75.62, 'b@x.ru']);
  assert.equal(r.built, '21.12.2026 11:00'); assert.equal(r.lava_to, '21.12');
});
test('две покупки подряд при одной строке отчёта: вторая остаётся', () => {
  assert.equal(mergeLive(base, [j('2026-12-20T07:11:00Z'), j('2026-12-20T07:40:00Z')], now).sales.length, 2);
});
test('до точки сверки журнал не берём', () => {
  assert.equal(mergeLive(base, [j('2026-12-16T10:00:00Z', { email: 'c@x.ru' })], now).sales.length, 1);
});
test('журнал читается по дням с 17 по 21, ошибка хранилища не глотается', async () => {
  let q; const ok = async (u, o) => { q = JSON.parse(o.body); return { ok: true, json: async () => q.map((_, i) => ({ result: i ? [] : ['{"at":"1"}'] })) }; };
  assert.equal((await readJournal('https://kv/', 't', now, ok)).length, 1);
  assert.deepEqual(q.map((x) => x[1].slice(-2)), ['17', '18', '19', '20', '21']);
  await assert.rejects(readJournal('https://kv', 't', now, async () => ({ ok: false, status: 500 })));
});
