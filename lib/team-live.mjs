// 21.12: Внутренняя система обновляется сама. К team/data.json (отчёт Lava и сверенные продажи)
// при каждом открытии добавляем оплаты из журнала KV «sales:<день>»: Продамус и Lava через сайт.
// Прямые покупки на страницах Lava в журнал не попадают (Lava о них не сообщает), они приходят с отчётом Lava.
import { productLabel, mskDay } from './sales-log.mjs';

export const LIVE_FROM = '2026-12-17T07:10:00Z'; // до этого времени (17.12 10:10 МСК) всё сверено вручную
const NAMES = { 'Система «Вечер»': 'Система цвета «Вечер»', 'Клуб': 'Клуб «В моём стиле»' };
const FEE = { prodamus: 0.038, lava: 0.08 }; // точную комиссию журнал не знает
const r2 = (n) => Math.round(n * 100) / 100;
const msk = (d) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(d);
const time = (d) => Date.parse(d.replace(' ', 'T') + ':00+03:00');

export function toRow(s) {
  const src = s.src === 'lava' ? 'lava' : 'prodamus', label = productLabel(s), fee = r2((Number(s.sum) || 0) * FEE[src]);
  return {
    d: msk(new Date(s.at)), p: NAMES[label] || label, tariff: (s.product || label) + (src === 'lava' ? '' : ' · Продамус'),
    sum: r2((Number(s.sum) || 0) - fee), fee, fp: src === 'lava' ? 'Creator' : '', cur: src === 'lava' ? s.cur || 'RUB' : 'RUB',
    email: String(s.email || '').toLowerCase(), name: '', promo: '', refund: false, kind: '', manual: src === 'lava' ? 'Lava' : 'Продамус', live: true,
  };
}

// Одна оплата в двух источниках: та же почта и продукт, ±3 часа (время в отчёте Lava на час раньше московского).
// Каждая строка отчёта закрывает только одну запись журнала, поэтому две настоящие покупки подряд не теряются.
export function mergeLive(data, journal, now = new Date()) {
  const used = new Set(), sales = [...data.sales], add = [];
  for (const s of [...journal].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    const t = Date.parse(s.at);
    if (!(t > Date.parse(LIVE_FROM))) continue;
    const row = toRow(s);
    const i = sales.findIndex((x, k) => !used.has(k) && String(x.email || '').toLowerCase() === row.email && x.p === row.p && Math.abs(time(x.d) - t) < 3 * 3600e3);
    if (i >= 0) used.add(i); else add.push(row);
  }
  const m = String(data.source || '').match(/-\d{4}\.(\d\d)\.(\d\d)\.xlsx/);
  const b = msk(now);
  return { ...data, built: `${b.slice(8, 10)}.${b.slice(5, 7)}.${b.slice(0, 4)} ${b.slice(11)}`, lava_to: m ? `${m[2]}.${m[1]}` : '', sales: [...sales, ...add] };
}

export async function readJournal(url, token, now = new Date(), fetchFn = fetch) {
  const days = [];
  for (let t = Date.parse(LIVE_FROM); t < now.getTime() + 864e5; t += 864e5) { const d = mskDay(new Date(t)); if (d <= mskDay(now)) days.push(d); }
  const r = await fetchFn(url.replace(/\/$/, '') + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(days.map((d) => ['LRANGE', 'sales:' + d, 0, -1])) });
  if (!r.ok) throw new Error('store ' + r.status);
  return (await r.json()).flatMap((x) => { if (x.error) throw new Error('store'); return x.result || []; }).map((x) => { try { return typeof x === 'string' ? JSON.parse(x) : x; } catch { return null; } }).filter(Boolean);
}
