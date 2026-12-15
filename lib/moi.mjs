// 15.12.2026: «Все мои продукты» (/moi). Одна почта → что у человека куплено.
// Имидж: acc:<email> (getAccess). «Вечер»: vecher:buyer:<email> / vecher:kino:extra.
// Система цветов, Клуб, лекции: продажи из Внутренней системы (team/data.json: Lava, Продамус, ЮKassa).
// Сами продукты открываются как раньше, по своим ссылкам; эта страница только собирает их вместе.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { normEmail, getAccess, STAFF_BOTH } from './access-core.mjs';

const DATA_URL = 'https://www.milaushakova.com/team/data.json';
// 15.12: /team на www закрыт (404), поэтому таблицу продаж читаем из файла, который лежит рядом с функцией (vercel.json includeFiles).
const DATA_FILE = path.join(process.cwd(), 'team', 'data.json');
let cache = { at: 0, by: null };

async function salesByEmail(fetchFn = fetch) {
  if (cache.by && Date.now() - cache.at < 5 * 60e3) return cache.by;
  let j;
  try { j = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); }
  catch (err) { j = await (await fetchFn(DATA_URL, { cache: 'no-store' })).json(); }
  const by = new Map();
  for (const s of j.sales || []) {
    if (s.refund) continue;
    const e = normEmail(s.email);
    if (!e) continue;
    if (!by.has(e)) by.set(e, []);
    by.get(e).push({ d: String(s.d || ''), p: String(s.p || ''), tariff: String(s.tariff || '') });
  }
  cache = { at: Date.now(), by };
  return by;
}

const isoOf = (d) => new Date(d.replace(' ', 'T') + ':00+03:00');

export async function moiStatus(store, email, now = new Date(), fetchFn = fetch) {
  const e = normEmail(email);
  if (!e) return { ok: false, error: 'email' };
  const staff = STAFF_BOTH.includes(e);
  let sales = [];
  try { sales = (await salesByEmail(fetchFn)).get(e) || []; } catch (err) { console.log('moi: data.json ' + err.message); }

  const img = await getAccess(store, e, now);
  const extra = (await store.getJson('vecher:kino:extra')) || [];
  const vecher = staff || !!(await store.getJson('vecher:buyer:' + e)) || (Array.isArray(extra) && extra.map(normEmail).includes(e)) || sales.some((s) => /Вечер/.test(s.p));
  const color = staff || sales.some((s) => s.p === 'Система цветовых сочетаний') || !!(await store.getJson('color:buyer:' + e));

  // Клуб: срок по последней оплате (тариф «Базовый 2 месяца» → 2 мес., без числа → 1 мес.)
  let club = null;
  for (const s of sales.filter((x) => /Клуб/.test(x.p)).sort((a, b) => a.d.localeCompare(b.d))) {
    const m = +((s.tariff.match(/(\d+)\s*мес/) || [])[1] || 1);
    const until = isoOf(s.d); until.setMonth(until.getMonth() + m);
    club = { until: until.toISOString(), active: until > now };
  }
  if (staff) club = { until: null, active: true };
  const lectures = [...new Set(sales.filter((s) => /^Лекция/.test(s.p)).map((s) => s.p))];

  if (!img.active && !img.until && !vecher && !color && !club && !lectures.length) return { ok: false, error: 'not-buyer' };
  return {
    ok: true, email: e,
    products: {
      color: { owned: color },
      image: { owned: !!img.until || img.active, active: !!img.active, tier: img.tier || null, until: img.until || null, versions: img.versions || [] },
      vecher: { owned: vecher },
      club: club ? { owned: true, active: club.active, until: club.until } : { owned: false },
      lectures,
    },
  };
}

// 15.12: Lava не присылает покупки Цвета, а таблица продаж обновляется вручную.
// В содержимом продукта Lava лежит секретная ссылка /guide/?lv=<токен> (храним только хэш):
// покупатель открывает её и вводит почту, почта записывается в KV «color:buyer:<email>».
export const COLOR_LAVA_CLAIMS = new Set(['cfbaf8aaf05a40efd1a23b2154b917649371f24ac3dc4fc7be20b2282ce0e30f']);
export async function claimColorLava(store, t, email, now = new Date(), claims = COLOR_LAVA_CLAIMS) {
  const hash = t ? crypto.createHash('sha256').update(String(t)).digest('hex') : '';
  if (!claims.has(hash)) return { ok: false, error: 'link' };
  const e = normEmail(email);
  if (!e) return { ok: false, error: 'email' };
  if (await store.getJson('color:buyer:' + e)) return { ok: true, email: e, again: true };
  await store.setJson('color:buyer:' + e, { at: now.toISOString(), source: 'lava-link' });
  return { ok: true, email: e };
}
