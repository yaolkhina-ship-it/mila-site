// Доступ к платным продуктам: кто что купил и до какого числа.
// Логика без привязки к серверу: хранилище и отправка писем передаются снаружи, поэтому всё проверяется тестами.
import crypto from 'node:crypto';

export const CODE_TTL = 600;        // код из письма живёт 10 минут
export const MAX_ATTEMPTS = 5;      // попыток ввода одного кода
const KEEP_CODES = 3;             // сколько последних кодов действуют одновременно
export const MAX_CODES_HOUR = 10;    // кодов на почту в час
export const SESSION_DAYS = 365;    // сколько держится вход на устройстве (13.12: почту вводят один раз)
export const ACCESS_MONTHS = 6;

// Штаб: вход по почте на /sistem-image всегда с Ж и М (не зависит от Redis versions).
export const STAFF_BOTH = ['yaolkhina@gmail.com', 'stylefromila@gmail.com', 'mila@milaushakova.com'];
// Ручная версия по почте (купил до раздельных ссылок и т.п.): важнее Redis, слабее штаба/team.
export const FORCE_VERSIONS = {
  'aen-ekosfera@mail.ru': ['m'],
  // 03.12: женский Премиум на maria@, мужская доплата Lava пришла отдельно. Оба раздела на обеих почтах.
  'maria@pmelectrical.bg': ['w', 'm'],
  'peter@pmelectrical.bg': ['w', 'm'],
};
// Вход с почты, которой нет в базе: берём срок и тариф покупки. Версии всё равно из FORCE_VERSIONS.
export const SHARED_ACCESS = {
  'peter@pmelectrical.bg': 'maria@pmelectrical.bg',
};

// 17.12: одна покупательница, две почты: все продукты открываются по любой из них.
// Репозиторий открытый, поэтому почт в коде нет: ключ = sha256(почта), значение = основная почта,
// зашифрованная ключом из той же почты (прочитать может только тот, кто её ввёл).
// Добавить: node -e со скриптом из git log этого коммита (mu-alias| / mu-iv|, aes-256-cbc).
const EMAIL_ALIAS = {
  '9e67f2a201d3acc811636dda528f7cbf6e2afa11dbbc22983fb0040e4b363230': '4ea8fa68ae43ee7376bb6d3674e177869f70c46c7687142ea31eebd64a73102b',
  '27bd68f75e96d5638b40540db196d279272eadf879191c846311622b11a86444': '1182499f2b3d30012ea629ba75f89d4d',
  '947a7c7ebea61eb8c95d396775bbb389bfd3c14cf00df6cc560a5cef719d57a6': '08108a8f56d8dd431dd6c5b2e27adbf9a584970b46c0bb773cf412aa8903d8fb',
  '65d47fa47a183d41a0134161518bc4a891300ddf0359daa2ed7339da088d8641': '1492ad19e55510370c513e0b8b4b436234a185e475ac83778c7a59a64060869f',
};
function aliasOf(s) {
  const v = EMAIL_ALIAS[crypto.createHash('sha256').update(s).digest('hex')];
  if (!v) return s;
  try {
    const key = crypto.createHash('sha256').update('mu-alias|' + s).digest();
    const iv = crypto.createHash('sha256').update('mu-iv|' + s).digest().subarray(0, 16);
    const d = crypto.createDecipheriv('aes-256-cbc', key, iv);
    return Buffer.concat([d.update(Buffer.from(v, 'hex')), d.final()]).toString('utf8');
  } catch (err) { return s; }
}
export function normEmail(e) {
  const s = String(e || '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? aliasOf(s) : '';
}

// Какой продукт куплен, определяем по названию товара в Prodamus. Неизвестное название доступ не даёт.
export function tierFromName(name) {
  const n = String(name || '').toLowerCase();
  if (!n.includes('систем') || !n.includes('имидж')) return null;
  // 01.12: отдельной доплаты «База → Премиум» нет. Любая «доплата» только добавляет мужскую версию, тариф и срок не меняет.
  if (n.includes('доплат')) return 'addon_m';
  if (n.includes('премиум')) return 'premium';
  if (n.includes('база') || n.includes('базов')) return 'base';
  return null;
}

// Какая версия Системы открыта: женская (w), мужская (m) или обе.
// В названии продукта: «· Женская» / «· Мужская» / «· Женская и мужская» (старое «· Комбо» тоже читаем).
export function versionsFromName(name) {
  const n = String(name || '').toLowerCase();
  if (/комбо|для\s*двоих|обе\s*верс|женск\w*\s+и\s+мужск|женщин\s*и\s*мужчин|для женщин и мужчин|women\s*(and|&)\s*men/.test(n)) return ['w', 'm'];
  const m = /мужск|для мужчин|\bmen\b/.test(n);
  const w = /женск|для женщин|\bwomen\b/.test(n);
  if (m && w) return ['w', 'm'];
  if (m) return ['m'];
  if (w) return ['w'];
  return ['w'];
}
export function mergeVersions(...lists) {
  const s = new Set();
  for (const list of lists) for (const x of list || []) if (x === 'w' || x === 'm') s.add(x);
  return ['w', 'm'].filter((x) => s.has(x));
}
export function normalizeVersions(v) {
  const n = mergeVersions(v);
  return n.length ? n : ['w'];
}

// На форме Prodamus у обоих тарифов общее название, поэтому при нём тариф определяется по точной сумме.
// Другая сумма доступа не даёт: так случайная оплата с похожим названием ничего не откроет.
const GENERIC_NAME = 'доступ к обучающим материалам';
// 11000/15000 = старые «вместе»; 11900/15900 = «Для двоих» (База / Премиум) с 23.11.
// 01.12: тарифы не поднимали. 11900 остаётся «База для двоих», женский Премиум по-прежнему 9900.
const TIER_BY_SUM = { 7000: 'base', 8500: 'base', 9900: 'premium', 11000: 'base', 11900: 'base', 15000: 'premium', 15900: 'premium', 4900: 'addon_m', 6000: 'addon_m' };
const VERSIONS_BY_SUM = { 11000: ['w', 'm'], 11900: ['w', 'm'], 15000: ['w', 'm'], 15900: ['w', 'm'] };
function itemSum(item) {
  return Number(String(item && (item.sum != null ? item.sum : item.price)).replace(/\s/g, '').replace(',', '.'));
}
export function versionsFromSum(itemOrSum) {
  const sum = typeof itemOrSum === 'number' ? itemOrSum : itemSum(itemOrSum);
  return VERSIONS_BY_SUM[sum] || null;
}
export function tierFromItem(item) {
  const byName = tierFromName(item && item.name);
  if (byName) return byName;
  if (String((item && item.name) || '').trim().toLowerCase() !== GENERIC_NAME) return null;
  return TIER_BY_SUM[itemSum(item)] || null;
}

export function addMonths(date, months) {
  const d = new Date(date.getTime());
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  if (d.getUTCDate() !== day) d.setUTCDate(0); // 31 августа + 6 месяцев = конец февраля, а не март
  return d;
}

// Подпись Prodamus: HMAC-SHA256 от JSON с отсортированными ключами и значениями-строками.
// Сериализацию подтверждаем на первой настоящей оплате: варианты отличаются только экранированием.
function sortStr(v) {
  if (Array.isArray(v)) return v.map(sortStr);
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v).sort()) o[k] = sortStr(v[k]);
    return o;
  }
  return v == null ? '' : String(v);
}
export function signVariants(data, secret) {
  const plain = JSON.stringify(sortStr(data));
  const esc = plain.replace(/\//g, '\\/');
  const asciiEsc = esc.replace(/[\u0080-￿]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  return [plain, esc, asciiEsc].map((s) => crypto.createHmac('sha256', secret).update(s).digest('hex'));
}
function safeEq(a, b) {
  const x = Buffer.from(String(a).toLowerCase());
  const y = Buffer.from(String(b).toLowerCase());
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
export function verifySign(data, sign, secret) {
  if (!sign || !secret) return false;
  return signVariants(data, secret).some((h) => safeEq(h, sign));
}

// Плоские поля формы вида products[0][name] превращаем в вложенный объект
export function unflatten(flat) {
  const out = {};
  for (const [key, val] of Object.entries(flat)) {
    const parts = key.replace(/\]/g, '').split('[');
    let cur = out;
    parts.forEach((p, i) => {
      if (i === parts.length - 1) { cur[p] = val; return; }
      if (cur[p] === undefined) cur[p] = /^\d+$/.test(parts[i + 1]) ? [] : {};
      cur = cur[p];
    });
  }
  return out;
}

// Оплата пришла: записать доступ. Повтор того же уведомления ничего не меняет.
export async function applyPayment(store, payment, now = new Date()) {
  const body = payment.submit && typeof payment.submit === 'object' ? payment.submit : payment;
  if (String(body.payment_status || '').toLowerCase() !== 'success') return { ok: true, skipped: 'not-paid' };
  const items = Array.isArray(body.products) ? body.products : Object.values(body.products || {});
  // Номер заказа на ссылке («Система Имиджа Базовый», «Система Имиджа Премиум») надёжнее суммы: при оплате в валюте сумма другая
  // 27.11: доплата за мужскую версию важнее названия заказа: если в позициях или номере заказа есть «Мужская доплата» (или сумма 4900/6000), это доплата
  const byOrder = tierFromName(body.order_num);
  const itemTiers = items.map(tierFromItem).filter(Boolean);
  const tiers = itemTiers.includes('addon_m') || byOrder === 'addon_m' ? ['addon_m'] : byOrder ? [byOrder] : itemTiers;
  if (!tiers.length) return { ok: true, skipped: 'other-product' };
  const orderId = String(body.order_id || body.order_num || '');
  const email = normEmail(body.customer_email);
  if (!email) {
    // Оплата есть, почты нет: сохраняем для ручной выдачи, чтобы покупатель не потерялся
    await store.setJson('review:' + (orderId || now.getTime()), { reason: 'no-email', phone: String(body.customer_phone || ''), tiers, at: now.toISOString() });
    return { ok: true, skipped: 'no-email' };
  }
  if (orderId) {
    const first = await store.setNx('ord:' + orderId, '1');
    if (!first) return { ok: true, skipped: 'duplicate' };
  }
  const tier = tiers.every((x) => x === 'addon_m') ? 'addon_m' : tiers.includes('premium') ? 'premium' : tiers.includes('upgrade') ? 'upgrade' : 'base';
  // Версии из номера заказа, названий и уникальных сумм (11k/15k = обе); без пометки → женская
  const verSrc = [];
  if (byOrder) verSrc.push(versionsFromName(body.order_num));
  for (const it of items) {
    if (!(tierFromItem(it) || tierFromName(it && it.name))) continue;
    const bySum = versionsFromSum(it);
    verSrc.push(bySum || versionsFromName(it && it.name));
  }
  const boughtVersions = mergeVersions(...(verSrc.length ? verSrc : [['w']]));
  const cur = await store.getJson('acc:' + email);
  const active = cur && new Date(cur.until) > now;
  let next;
  if (tier === 'addon_m') {
    // Мужская доплата: только к действующему доступу; срок и тариф прежние, добавляется версия «m». Без доступа уходит на ручной разбор.
    if (!active) { await store.setJson('review:' + (orderId || email), { email, reason: 'addon-without-access', order: orderId, at: now.toISOString() }); return { ok: true, skipped: 'addon-without-access', email }; }
    next = { ...cur, versions: mergeVersions(normalizeVersions(cur.versions), ['m']), addon_m: { at: now.toISOString(), order: orderId } };
  } else if (tier === 'upgrade') {
    // Доплата не продлевает срок. Без действующей базы отдаём на ручной разбор, а не открываем молча.
    if (!active) { await store.setJson('review:' + (orderId || email), { email, reason: 'upgrade-without-base', at: now.toISOString() }); return { ok: true, skipped: 'upgrade-without-base' }; }
    next = { ...cur, tier: 'premium', versions: mergeVersions(cur.versions, boughtVersions) };
  } else {
    // Новая покупка считается от конца текущего срока, тариф не понижается; версии складываются
    const from = active ? new Date(cur.until) : now;
    next = {
      tier: active && cur.tier === 'premium' ? 'premium' : tier,
      until: addMonths(from, ACCESS_MONTHS).toISOString(),
      since: (cur && cur.since) || now.toISOString(),
      versions: mergeVersions(active ? cur.versions : null, boughtVersions),
    };
  }
  await store.setJson('acc:' + email, next);
  return { ok: true, email, access: next, isNew: !cur, addon: tier === 'addon_m' };
}

// Покупки через Lava: ссылка из содержимого продукта Lava открывает доступ по почте покупателя.
// sha256 секрета ссылки → тариф (строка) или { tier, versions }. Сами ссылки у Яны, не в репо.
// Строка = женская версия (старые продукты). Объект с versions: ['m'] / ['w','m'] = мужская / комбо.
export const LAVA_CLAIMS = {
  // Женская (строка = только w). URL в имидж/ссылки-lava.txt
  '6d7a3f0934e242c1379af89a89a66a5b8d7638d6935ead1a946cdf9c15bf0ce1': 'base',
  '9eca0c5c297fa879a295c073146e71a7713cef73e792909975e50b5a3969c6b4': 'premium',
  // Мужская · 23.11
  '3747a5ea3b61e4e80219194d0a3d50f0a46a994639a983ea127642aec6697519': { tier: 'base', versions: ['m'] },
  'de7387f99d8f3e5b1624e7988c2b695e4612bd793439d6956fe1ee565e3c520d': { tier: 'premium', versions: ['m'] },
  // Женская и мужская · 23.11
  '5e5a482e53e25cee8ca0ef666e94d1ed3fc8553ce38da4365dbf5a25f21ab514': { tier: 'base', versions: ['w', 'm'] },
  'bb4ed1ce9572a54e1b17ad1a05f89ea056c5db1b81ccdf3fe0fe9d05f2558f04': { tier: 'premium', versions: ['w', 'm'] },
  // 27.11: доплата за мужскую версию в Lava (только добавляет m, срок не трогает). Ссылки в содержимом продуктов «Мужская доплата»
  '8236c5c6922c48332887c2b25e369aa36b28b08eaa6ea4233197683e82342bfa': { tier: 'base', addon: true },
  '1808f08f1a2b1236d6174b0ef00f0c1395d27caba6a1f87e91b93a2c1bb97471': { tier: 'premium', addon: true },
};

function lavaClaimOf(raw) {
  if (!raw) return null;
  if (typeof raw === 'string') return { tier: raw, versions: ['w'] };
  // 27.11: доплата за мужскую версию (продукты Lava «Мужская доплата»): только добавляет версию m, срок не трогает
  if (raw.addon && (raw.tier === 'base' || raw.tier === 'premium')) return { tier: raw.tier, versions: ['m'], addon: true };
  if (raw.tier === 'base' || raw.tier === 'premium') return { tier: raw.tier, versions: normalizeVersions(raw.versions) };
  return null;
}
function lavaOrderLabel(claim) {
  const base = claim.tier === 'premium' ? 'Система Имиджа Премиум' : 'Система Имиджа Базовый';
  const v = normalizeVersions(claim.versions);
  if (v.includes('w') && v.includes('m')) return base + ' · Для двоих';
  if (v.includes('m')) return base + ' · Мужская';
  return base + ' · Женская';
}

export async function claimLava(store, t, email, now = new Date(), claims = LAVA_CLAIMS) {
  const raw = t ? claims[crypto.createHash('sha256').update(String(t)).digest('hex')] : null;
  return applyLavaClaim(store, raw, email, null, now);
}
// 15.12: общая выдача для ссылки из продукта Lava (claimLava) и оплаты Lava через сайт (lib/lava-pay.mjs, orderId = счёт Lava)
export async function applyLavaClaim(store, raw, email, forcedOrderId = null, now = new Date()) {
  const claim = lavaClaimOf(raw);
  if (!claim) return { ok: false, error: 'link' };
  const e = normEmail(email);
  if (!e) return { ok: false, error: 'email' };
  // Старые строковые claims: order_id без версии, чтобы повтор не продлевал срок после выкладки
  const orderId = forcedOrderId ? forcedOrderId : claim.addon ? `lava-addon-${claim.tier}-${e}` : typeof raw === 'string' ? `lava-${claim.tier}-${e}` : `lava-${claim.tier}-${normalizeVersions(claim.versions).join('')}-${e}`;
  const tierName = claim.tier === 'premium' ? 'Премиум' : 'Базовый';
  const orderLabel = claim.addon ? `Система Имиджа ${tierName} · Мужская доплата` : typeof raw === 'string' ? (claim.tier === 'premium' ? 'Система Имиджа Премиум' : 'Система Имиджа Базовый') : lavaOrderLabel(claim);
  const r = await applyPayment(store, { payment_status: 'success', order_num: orderLabel, order_id: orderId, customer_email: e }, now);
  if (r.skipped === 'duplicate') { const a = await getAccess(store, e, now); return { ok: !!a.active, email: e, tier: claim.tier, again: true, until: a.until || null, versions: a.versions }; }
  if (!r.access) return { ok: false, error: r.skipped || 'error' };
  return { ok: true, email: e, tier: r.access.tier, until: r.access.until, access: r.access, isNew: r.isNew, versions: normalizeVersions(r.access.versions), addon: !!r.addon };
}

async function accountOf(store, email) {
  const e = normEmail(email);
  if (!e) return null;
  const own = await store.getJson('acc:' + e);
  if (own) return own;
  const src = SHARED_ACCESS[e];
  return src ? await store.getJson('acc:' + src) : null;
}

// 12.12: закрытый доступ по просьбе Яны. Хранится sha256 почты: репозиторий публичный, почты сюда не пишем.
export const BLOCKED = new Set([
  "59cdda19f460ee38a7e1fe6d5bbfc232b5ee0caf3272c515f71e9e4fa298586c", // 12.12.2026, Имидж Базовый от 10.12
]);
const isBlocked = (e) => BLOCKED.has(crypto.createHash('sha256').update(e).digest('hex'));
export async function getAccess(store, email, now = new Date()) {
  const e = normEmail(email);
  if (e && isBlocked(e)) return { active: false, tier: null, until: null, versions: [] };
  const a = await accountOf(store, e);
  // Штаб: доступ всегда действует, даже без записи в базе (ссылка Яны и Милы без почты)
  if (!a && STAFF_BOTH.includes(e)) return { active: true, tier: 'premium', until: '2099-12-31T00:00:00.000Z', versions: ['w', 'm'] };
  if (!a) return { active: false, tier: null, until: null, versions: [] };
  // 13.11: подарок, убранный из lib/gifts.mjs, сразу перестаёт открывать Систему (так закрываем доступ после ознакомления)
  let gift = null;
  if (e.endsWith('@gift.milaushakova.com')) {
    gift = Object.values((await import('./gifts.mjs')).GIFTS).find((g) => g.id + '@gift.milaushakova.com' === e) || null;
    if (!gift) return { active: false, tier: a.tier, until: a.until, versions: normalizeVersions(a.versions) };
  }
  // team / штаб = обе версии. У подарка versions из GIFTS важнее Redis.
  // FORCE_VERSIONS = ручная правка по почте. Старые acc без versions = женская.
  const versions = (a.team || STAFF_BOTH.includes(e)) ? ['w', 'm']
    : FORCE_VERSIONS[e] ? normalizeVersions(FORCE_VERSIONS[e])
    : gift && gift.versions ? normalizeVersions(gift.versions)
    : normalizeVersions(a.versions);
  return { active: new Date(a.until) > now, tier: a.tier, until: a.until, versions };
}

const hashCode = (email, code, secret) => crypto.createHmac('sha256', secret).update(email + ':' + code).digest('hex');

// Запросить код. Ответ всегда одинаковый, чтобы по нему нельзя было узнать, кто покупатель.
export async function requestCode(store, email, secret, send, now = new Date()) {
  const e = normEmail(email);
  if (!e) return { ok: false, error: 'bad-email' };
  const a = await accountOf(store, e);
  if (!a) return { ok: true };
  const n = await store.incrExpire('rl:' + e, 3600);
  if (n > MAX_CODES_HOUR) return { ok: true };
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  // Письмо может идти дольше, чем человек ждёт: прежние неистёкшие коды продолжают работать
  const prev = await store.getJson('code:' + e);
  const earlier = prev ? [].concat(prev.hs || prev.h || []).slice(-(KEEP_CODES - 1)) : [];
  await store.setJson('code:' + e, { hs: [...earlier, hashCode(e, code, secret)], left: MAX_ATTEMPTS }, CODE_TTL);
  await send(e, code);
  return { ok: true };
}

export async function verifyCode(store, email, code, secret, now = new Date()) {
  const e = normEmail(email);
  const rec = e ? await store.getJson('code:' + e) : null;
  if (!rec) return { ok: false, error: 'expired' };
  const given = hashCode(e, String(code || '').trim(), secret);
  if (![].concat(rec.hs || rec.h || []).some((h) => safeEq(h, given))) {
    const left = rec.left - 1;
    if (left <= 0) await store.del('code:' + e);
    else await store.setJson('code:' + e, { ...rec, left }, CODE_TTL);
    return { ok: false, error: 'wrong', left: Math.max(left, 0) };
  }
  await store.del('code:' + e);
  // Один вход на почту: новый вход отключает предыдущее устройство
  const sid = crypto.randomBytes(12).toString('base64url');
  await addDevice(store, e, sid);
  return { ok: true, session: makeSession(e, secret, now, sid) };
}

// 13.12 (Яна): вход без кода для всех, только почта. Список NO_CODE больше не нужен, оставлен для истории.
export const NO_CODE = ['lanakravtsovaprof@mail.ru'];

// Личные ссылки входа: sha256 от секрета → почта. Ссылка Ланы (женская версия) выдана 26.11, доступ на 7 месяцев.
export const LOGIN_LINKS = {
  '25f72c3f10b291777411fb8ab50c15873cb88c7746b1d1b01cda14fcc3df291d': 'lanakravtsovaprof@mail.ru',
  // 27.11: общая ссылка Яны и Милы (штаб: обе версии, без почты и без лимита устройств)
  '6dc60b875b278bd835111199d3537a4c2af74f81ad15771077e047f50f7672da': 'yaolkhina@gmail.com',
};

export async function linkLogin(store, t, secret, now = new Date()) {
  if (!t) return { ok: false };
  const email = LOGIN_LINKS[crypto.createHash('sha256').update(String(t)).digest('hex')];
  if (!email) return { ok: false };
  const a = await getAccess(store, email, now);
  if (!a.active) return { ok: false };
  const sid = crypto.randomBytes(12).toString('base64url');
  await addDevice(store, email, sid);
  return { ok: true, session: makeSession(email, secret, now, sid) };
}

export async function directLogin(store, email, secret, now = new Date()) {
  const e = normEmail(email);
  if (!e) return { ok: false, error: 'bad-email' };
  const a = await getAccess(store, e, now);
  if (!a.active) return { ok: false, error: 'no-access' };
  const sid = crypto.randomBytes(12).toString('base64url');
  await addDevice(store, e, sid);
  return { ok: true, session: makeSession(e, secret, now, sid) };
}

const b64 = (s) => Buffer.from(s).toString('base64url');
export function makeSession(email, secret, now = new Date(), sid = null, expires = null) {
  const body = b64(JSON.stringify({ e: email, x: expires || now.getTime() + SESSION_DAYS * 864e5, ...(sid ? { s: sid } : {}) }));
  return body + '.' + crypto.createHmac('sha256', secret).update(body).digest('base64url');
}
// Текущий вход: подпись и срок верны, и это последнее устройство, с которого вошли.
// replaced = подпись верна, но вход перекрыт новым устройством.
// Устройства на одну почту: до MAX_DEVICES последних входов (07.11 Яна: «на несколько устройств»).
// Подарочная ссылка по-прежнему пишет { s } и остаётся на одном устройстве.
export const MAX_DEVICES = 3;
export const sidList = (cur) => (cur ? [].concat(cur.ss || cur.s || []) : []);
// 27.11: для отдельных почт больше устройств (Лана: личная ссылка, 3 устройства не хватило).
export const DEVICE_LIMIT = { 'lanakravtsovaprof@mail.ru': 6 };
// 27.11: без лимита устройств вообще (штаб + личная ссылка Ланы)
export const NO_DEVICE_LIMIT = [...STAFF_BOTH, 'lanakravtsovaprof@mail.ru'];
export async function addDevice(store, email, sid) {
  const cur = await store.getJson('sid:' + email);
  const acc = await getAccess(store, email);
  const both = acc.versions.includes('w') && acc.versions.includes('m');
  const limit = DEVICE_LIMIT[email] || (both ? 6 : MAX_DEVICES);
  const ss = [...sidList(cur).filter((x) => x !== sid), sid].slice(-limit);
  await store.setJson('sid:' + email, { ss }, SESSION_DAYS * 86400);
}

export async function currentSession(store, token, secret, now = new Date()) {
  const email = readSession(token, secret, now);
  if (!email) return { email: null, replaced: false };
  // Штаб (Яна, Мила, Стиль) и Лана: без ограничения по устройствам, вход не перекрывается
  if (NO_DEVICE_LIMIT.includes(email)) return { email, replaced: false };
  let sid = null;
  try { sid = JSON.parse(Buffer.from(String(token).split('.')[0], 'base64url').toString()).s || null; } catch (e) { /* подпись уже проверена */ }
  const cur = await store.getJson('sid:' + email);
  if (sid && sidList(cur).includes(sid)) return { email, replaced: false };
  // Команда (team:true) работает с нескольких устройств
  const acc = await store.getJson('acc:' + email);
  if (acc && acc.team) return { email, replaced: false };
  return { email: null, replaced: true };
}
// 06.11: вход продлевается сам. Если с выдачи прошло больше суток, выдаём новый токен на SESSION_DAYS
// с тем же устройством и продлеваем запись устройства. Вызывать только после успешного currentSession.
export async function renewSession(store, token, secret, now = new Date()) {
  const email = readSession(token, secret, now);
  if (!email) return null;
  let d;
  try { d = JSON.parse(Buffer.from(String(token).split('.')[0], 'base64url').toString()); } catch (e) { return null; }
  if (d.x - now.getTime() > (SESSION_DAYS - 1) * 864e5) return null;
  if (d.s) {
    const cur = await store.getJson('sid:' + email);
    if (sidList(cur).includes(d.s)) await store.setJson('sid:' + email, cur, SESSION_DAYS * 86400);
  }
  return makeSession(email, secret, now, d.s || null);
}
export function readSession(token, secret, now = new Date()) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  const good = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const x = Buffer.from(sig), y = Buffer.from(good);
  if (x.length !== y.length || !crypto.timingSafeEqual(x, y)) return null;
  try {
    const d = JSON.parse(Buffer.from(body, 'base64url').toString());
    return d.x > now.getTime() ? d.e : null;
  } catch (e) { return null; }
}

// Подарочная ссылка: одна ссылка, одно устройство. Почты у получателя нет, поэтому вход держится весь срок подарка.
const giftHash = (token) => crypto.createHash('sha256').update(String(token || '')).digest('hex');
const giftEmail = (id) => id + '@gift.milaushakova.com';

const giftSlots = (hash, gift) => Array.from({ length: gift.devices || 1 }, (_, i) => 'giftused:' + hash + (gift.reset ? ':' + gift.reset : '') + (i ? ':d' + (i + 1) : ''));

export async function giftStatus(store, token, cookie, secret, gifts, now = new Date()) {
  const hash = giftHash(token), gift = gifts[hash];
  if (!gift) return { state: 'invalid' };
  const { email } = await currentSession(store, cookie, secret, now);
  if (email === giftEmail(gift.id) && (await getAccess(store, email, now)).active) return { state: 'mine' };
  let free = false;
  for (const k of giftSlots(hash, gift)) if (!(await store.getJson(k))) { free = true; break; }
  return { state: free ? 'new' : 'used', tier: gift.tier, months: gift.months, days: gift.days };
}

export async function redeemGift(store, token, cookie, secret, gifts, now = new Date()) {
  const hash = giftHash(token), gift = gifts[hash];
  if (!gift) return { ok: false, error: 'invalid' };
  const email = giftEmail(gift.id);
  const { email: signedIn } = await currentSession(store, cookie, secret, now);
  if (signedIn === email && (await getAccess(store, email, now)).active) return { ok: true, session: null };
  let slot = null;
  for (const k of giftSlots(hash, gift)) if (await store.setNx(k, '1')) { slot = k; break; }
  if (!slot) return { ok: false, error: 'used' };
  try {
    const cur = await store.getJson('acc:' + email);
    const until = cur ? new Date(cur.until) : gift.days ? new Date(now.getTime() + gift.days * 864e5) : new Date(addMonths(now, gift.months));   // 13.11: days — короткий доступ для ознакомления
    const vers = normalizeVersions(gift.versions);
    if (!cur) await store.setJson('acc:' + email, { tier: gift.tier, until: until.toISOString(), since: now.toISOString(), gift: true, versions: vers });
    else if (gift.versions) await store.setJson('acc:' + email, { ...cur, versions: mergeVersions(cur.versions, vers) });
    const sid = crypto.randomBytes(12).toString('base64url');
    const seconds = Math.max(Math.ceil((until.getTime() - now.getTime()) / 1000), 1);
    // 13.11: devices — на скольких устройствах открывается одна ссылка; при 1 новое устройство заменяет прежнее
    const prev = (gift.devices || 1) > 1 ? sidList(await store.getJson('sid:' + email)) : [];
    await store.setJson('sid:' + email, prev.length ? { ss: [...prev, sid].slice(-(gift.devices || 1)) } : { s: sid }, seconds);
    return { ok: true, session: makeSession(email, secret, now, sid, until.getTime()), seconds };
  } catch (e) {
    await store.del(slot); // запись не удалась: ссылка не должна сгореть
    throw e;
  }
}

// Хранилище Upstash Redis по REST: на Vercel нет своего постоянного диска
export function upstashStore(url, token, fetchFn = fetch) {
  const cmd = async (...args) => {
    const r = await fetchFn(url, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    if (!r.ok) throw new Error('store ' + r.status);
    return (await r.json()).result;
  };
  return {
    getJson: async (k) => { const v = await cmd('GET', k); return v ? JSON.parse(v) : null; },
    setJson: (k, v, ttl) => (ttl ? cmd('SET', k, JSON.stringify(v), 'EX', ttl) : cmd('SET', k, JSON.stringify(v))),
    setNx: async (k, v) => (await cmd('SET', k, v, 'NX')) === 'OK',
    incrExpire: async (k, ttl) => { const n = await cmd('INCR', k); if (n === 1) await cmd('EXPIRE', k, ttl); return n; },
    del: (k) => cmd('DEL', k),
  };
}


// Приветственное письмо покупателю (текст Милы, 05.11). Имени в уведомлении Prodamus нет, поэтому без обращения по имени.
const WELCOME_HTML = "<!doctype html><html lang=\"ru\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><link href=\"https://fonts.googleapis.com/css2?family=Oswald:wght@300;400;500&family=Jost:wght@300;400;500&display=swap\" rel=\"stylesheet\"><style>@media (max-width:620px){.pad{padding-left:24px !important;padding-right:24px !important}.t{font-size:40px !important}}</style></head><body style=\"margin:0;padding:0;background:#0b0b0b;\"><div style=\"display:none;max-height:0;overflow:hidden;\">Добро пожаловать в «Систему имиджа»!</div>\n<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"background:#0b0b0b;\"><tr><td align=\"center\">\n<table role=\"presentation\" width=\"600\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"width:100%;max-width:600px;background:#111111;\">\n<tr><td class=\"pad\" style=\"padding:22px 40px;border-bottom:1px solid #2a2622;\"><table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr><td style=\"font-family:'Oswald','Arial Narrow',Arial,sans-serif;font-size:13px;letter-spacing:4px;color:#ede8df;text-transform:uppercase;\">Mila Ushakova</td><td align=\"right\" style=\"font-family:'Oswald','Arial Narrow',Arial,sans-serif;font-size:11px;letter-spacing:3px;color:#b8975a;text-transform:uppercase;\">Система имиджа</td></tr></table></td></tr>\n<tr><td class=\"pad\" style=\"padding:56px 40px 0;\"><p style=\"margin:0 0 14px;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">Здравствуйте!</p><h1 class=\"t\" style=\"margin:0;font-family:'Oswald','Arial Narrow',Arial,sans-serif;font-weight:400;font-size:50px;line-height:1.02;letter-spacing:1px;color:#ede8df;text-transform:uppercase;\">Добро пожаловать в «Систему имиджа»!</h1></td></tr>\n<tr><td class=\"pad\" style=\"padding:32px 40px 0;\">\n<p style=\"margin:0px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">Перед вами приложение, в котором собраны экспертные знания о стиле, психологии восприятия, невербальной коммуникации и искусстве первого впечатления.</p>\n<p style=\"margin:18px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">Здесь вы не найдёте привычных рекомендаций о том, как сочетать пиджак с рубашкой или какую юбку выбрать к жакету.</p>\n<p style=\"margin:18px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">«Система имиджа» не о правильных сочетаниях одежды. Она о том, как с помощью внешнего вида и поведения управлять впечатлением о себе.</p>\n<p style=\"margin:18px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">Впечатление: вещь практически неосязаемая, но при этом удивительно управляемая.</p>\n<p style=\"margin:18px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">На то, как нас воспринимают окружающие, влияют фактуры, силуэты, аксессуары, манера держаться, жесты и даже скорость речи.</p>\n<p style=\"margin:18px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">Мы собрали эти знания в одном приложении, чтобы вы могли использовать их в повседневной жизни.</p>\n<p style=\"margin:42px 0 0;font-family:'Oswald','Arial Narrow',Arial,sans-serif;font-weight:300;font-size:26px;line-height:1.2;letter-spacing:1px;color:#ede8df;text-transform:uppercase;\">Как пользоваться «Системой имиджа»?</p>\n<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin-top:20px;border-bottom:1px solid #2a2622;\"><tr><td valign=\"top\" style=\"padding:22px 0;border-top:1px solid #2a2622;\"><p style=\"margin:0;font-family:'Oswald','Arial Narrow',Arial,sans-serif;font-size:12px;letter-spacing:3px;color:#b8975a;text-transform:uppercase;\">Шаг 1</p><p style=\"margin:6px 0 0;font-family:'Oswald','Arial Narrow',Arial,sans-serif;font-size:16px;letter-spacing:1px;line-height:1.35;color:#ede8df;\">Выберите, куда вы направляетесь.</p><p style=\"margin:8px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">Это может быть офис, деловая встреча, мероприятие вне офиса или вечернее событие.</p></td></tr><tr><td valign=\"top\" style=\"padding:22px 0;border-top:1px solid #2a2622;\"><p style=\"margin:0;font-family:'Oswald','Arial Narrow',Arial,sans-serif;font-size:12px;letter-spacing:3px;color:#b8975a;text-transform:uppercase;\">Шаг 2</p><p style=\"margin:6px 0 0;font-family:'Oswald','Arial Narrow',Arial,sans-serif;font-size:16px;letter-spacing:1px;line-height:1.35;color:#ede8df;\">Определите из списка, какое впечатление вы хотите произвести.</p><p style=\"margin:8px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">Допустим, вы выбрали офис.<br>Теперь подумайте, какую задачу вам необходимо решить. Вы хотите вызвать доверие? Продемонстрировать компетентность? Обозначить личные границы? Показать способность к креативному мышлению? Или заявить о своих амбициях?</p><p style=\"margin:14px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">Каждое из этих впечатлений требует собственных инструментов.</p></td></tr><tr><td valign=\"top\" style=\"padding:22px 0;border-top:1px solid #2a2622;\"><p style=\"margin:0;font-family:'Oswald','Arial Narrow',Arial,sans-serif;font-size:12px;letter-spacing:3px;color:#b8975a;text-transform:uppercase;\">Шаг 3</p><p style=\"margin:6px 0 0;font-family:'Oswald','Arial Narrow',Arial,sans-serif;font-size:16px;letter-spacing:1px;line-height:1.35;color:#ede8df;\">Изучите рекомендации и примеры образов.</p><p style=\"margin:8px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">Выбрав желаемое впечатление, вы получите конкретные рекомендации: какие фактуры, фасоны, аксессуары и особенности поведения помогут вам достичь цели.</p><p style=\"margin:14px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">В приложении вы найдёте объяснения этих механизмов, примеры образов и мои аудиоразборы, которые помогут понять значение каждой детали.</p></td></tr><tr><td valign=\"top\" style=\"padding:22px 0;border-top:1px solid #2a2622;\"><p style=\"margin:0;font-family:'Oswald','Arial Narrow',Arial,sans-serif;font-size:12px;letter-spacing:3px;color:#b8975a;text-transform:uppercase;\">Шаг 4</p><p style=\"margin:6px 0 0;font-family:'Oswald','Arial Narrow',Arial,sans-serif;font-size:16px;letter-spacing:1px;line-height:1.35;color:#ede8df;\">Примените знания к собственному гардеробу.</p><p style=\"margin:8px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">Вам не нужно покупать вещи.</p></td></tr></table>\n<p style=\"margin:42px 0 0;font-family:'Oswald','Arial Narrow',Arial,sans-serif;font-weight:300;font-size:26px;line-height:1.2;letter-spacing:1px;color:#ede8df;text-transform:uppercase;\">Что ещё есть в приложении?</p>\n<p style=\"margin:16px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">Мы предусмотрели ситуации, с которыми вы сталкиваетесь в жизни.</p>\n<p style=\"margin:18px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">Как одеться на бизнес-завтрак, обед или ужин? Чем отличается корпоратив от коктейльного мероприятия?</p>\n<p style=\"margin:18px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">Как учитывать дресс-код, не отказываясь от собственного характера и стиля?</p>\n__LECTURES__\n<p style=\"margin:24px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">Постепенно вы начнёте замечать, как меняется не только ваш подход к выбору одежды, но и реакция окружающих.</p>\n<p style=\"margin:18px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">Мы продолжим дополнять и совершенствовать «Систему имиджа», чтобы у вас под рукой был полноценный инструмент для самых разных жизненных ситуаций.</p>\n<p style=\"margin:34px 0 0;font-family:'Oswald','Arial Narrow',Arial,sans-serif;font-weight:300;font-size:22px;line-height:1.35;letter-spacing:1px;color:#b8975a;text-transform:uppercase;\">Пользуйтесь. Экспериментируйте.<br>Наблюдайте за реакцией окружающих.</p>\n</td></tr>\n<tr><td class=\"pad\" style=\"padding:36px 40px 0;\"><p style=\"margin:0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;font-size:15px;line-height:1.6;color:#8f877b;\">Доступ открыт до __UNTIL__. Вход по почте __EMAIL__: введите её один раз, и Система запомнит вас на этом устройстве.</p><table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin-top:14px;\"><tr><td style=\"background:#b8975a;padding:16px 44px;\"><a href=\"https://www.milaushakova.com/moi/?go=image\" style=\"font-family:'Oswald','Arial Narrow',Arial,sans-serif;font-size:14px;letter-spacing:4px;color:#0b0b0b;text-decoration:none;text-transform:uppercase;\">Войти</a></td></tr></table></td></tr>\n__EXTRA__\n<tr><td class=\"pad\" style=\"padding:42px 40px 44px;\"><p style=\"margin:0 0 22px;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;font-size:15px;line-height:1.6;color:#8f877b;\">Если есть вопросы, пишите в Telegram: <a href=\"https://t.me/YanaOlkhina\" style=\"color:#b8975a;\">@YanaOlkhina</a></p><p style=\"margin:0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">С уважением,</p><p style=\"margin:10px 0 0;font-family:'Oswald','Arial Narrow',Arial,sans-serif;font-size:18px;letter-spacing:3px;color:#ede8df;text-transform:uppercase;\">Мила Ушакова и команда</p></td></tr>\n<tr><td class=\"pad\" style=\"padding:24px 40px 30px;border-top:1px solid #2a2622;font-family:'Jost',Helvetica,Arial,sans-serif;font-size:11px;line-height:1.7;color:#6f685e;\"><a href=\"https://www.milaushakova.com/oferta\" style=\"color:#8f877b;\">Договор оферты</a> · <a href=\"https://www.milaushakova.com/privacy\" style=\"color:#8f877b;\">Политика конфиденциальности</a> · <a href=\"https://t.me/MilaUshakova_ClubBot?start=support\" style=\"color:#8f877b;\">Поддержка</a><br>ИП Ольхина Я.Ф., ИНН 222411003828, ОГРНИП 326220200112474</td></tr>\n</table></td></tr></table></body></html>";
const WELCOME_LECTURES = { base: "<p style=\"margin:18px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">Помимо рекомендаций, в тарифе «Премиум» доступны три экспертные лекции:</p><p style=\"margin:10px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">•&nbsp;Этикет часов<br>•&nbsp;Парфюмерный этикет<br>•&nbsp;Дресс-код</p>", premium: "<p style=\"margin:18px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">Помимо рекомендаций, вам уже доступны экспертные лекции в разделе «Видео»:</p><p style=\"margin:10px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;\">•&nbsp;Этикет часов<br>•&nbsp;Парфюмерный этикет<br>•&nbsp;Дресс-код появится скоро</p>" };
// 01.12: инструкция после оплаты внутри приветственного письма (раньше уходила отдельной рассылкой 30.11).
// Что внутри: как поставить Систему на экран телефона, первая встреча, Telegram, мужской раздел (по версиям покупателя).
const WL_TG = 'https://t.me/MilaUshakova_ClubBot?start=master2611';
const WL_SUPPORT = 'https://t.me/MilaUshakova_ClubBot?start=support';
const WL_P = "margin:16px 0 0;font-family:'Jost',Helvetica,Arial,sans-serif;font-weight:300;font-size:17px;line-height:1.75;color:#d9d3c9;";
const WL_H = "margin:42px 0 0;font-family:'Oswald','Arial Narrow',Arial,sans-serif;font-weight:300;font-size:26px;line-height:1.2;letter-spacing:1px;color:#ede8df;text-transform:uppercase;";
const WL_LABEL = "margin:22px 0 0;font-family:'Oswald','Arial Narrow',Arial,sans-serif;font-size:12px;letter-spacing:3px;color:#b8975a;text-transform:uppercase;";
const wlP = (t) => `<p style="${WL_P}">${t}</p>`;
const wlH = (t) => `<p style="${WL_H}">${t}</p>`;
const wlOl = (xs) => `<p style="${WL_P}">${xs.map((x, i) => `${i + 1}.&nbsp;${x}`).join('<br>')}</p>`;
const wlBtn = (url, text) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:18px;"><tr><td style="background:#b8975a;padding:14px 32px;"><a href="${url}" style="font-family:'Oswald','Arial Narrow',Arial,sans-serif;font-size:13px;letter-spacing:3px;color:#0b0b0b;text-decoration:none;text-transform:uppercase;">${text}</a></td></tr></table>`;
export function welcomeInstructions(access) {
  const vers = Array.isArray(access && access.versions) ? access.versions : [];
  const hasMale = vers.includes('m');
  const parts = [
    wlH('Поставьте Систему на экран телефона'),
    wlP('Тогда она будет открываться как обычное приложение, одним нажатием.'),
    `<p style="${WL_LABEL}">iPhone</p>`,
    wlOl(['Откройте ссылку на вход в Safari.', 'Нажмите значок «Поделиться» внизу экрана: квадрат со стрелкой вверх.', 'Выберите «На экран „Домой“», затем «Добавить».', 'Откройте значок «Имидж» и войдите по почте, с которой вы оплатили.']),
    `<p style="${WL_LABEL}">Android</p>`,
    wlOl(['Откройте ссылку на вход в Chrome.', 'Нажмите ⋮ в правом верхнем углу и выберите «Установить приложение» или «Добавить на главный экран».', 'Откройте значок «Имидж» и войдите по почте, с которой вы оплатили.']),
    wlH('Запись первой встречи'),
    wlP('Запись нашей первой закрытой встречи от 26 ноября уже в приложении. Нажмите внизу экрана кнопку «Первая встреча». Она открыта на любом тарифе.'),
    wlH('Уведомления в Telegram'),
    wlP('Чтобы не пропускать новые материалы и даты следующих закрытых встреч, перейдите в Telegram и нажмите «Старт». Все уведомления Системы имиджа я присылаю туда.'),
    wlBtn(WL_TG, 'Подключить уведомления'),
    wlH('Мужской раздел'),
    hasMale
      ? wlP('Мужская версия уже открыта в вашем доступе, ничего делать не нужно.')
      : wlP('Если захотите добавить мужскую версию, это доплата. Срок и тариф не меняются. Выберите тариф, который у вас уже есть.')
        + wlBtn('https://payform.ru/8rd7KcX/', 'База · 4 900 ₽ · карты России')
        + wlBtn('https://app.lava.top/products/845dafbd-579a-4344-9e23-b600a55d61c1', 'База · карты всех стран')
        + wlBtn('https://payform.ru/b8d7Kef/', 'Премиум · 6 000 ₽ · карты России')
        + wlBtn('https://app.lava.top/products/f6cd752b-53fa-41a7-ad96-6a40b2159511', 'Премиум · карты всех стран')
        + wlP('После оплаты введите ту же почту, с которой покупали Систему. На картах России версия откроется сама. На картах всех стран откройте ссылку из оплаты и нажмите «Открыть доступ».'),
  ];
  return `<tr><td class="pad" style="padding:0 40px 8px;">${parts.join('\n')}</td></tr>`;
}
export function addonMail(email) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return {
    subject: 'Мужская версия открыта',
    html: `<p>Мужская версия добавлена к вашему доступу. Срок и тариф не изменились.</p><p>Войдите с почтой ${esc(email)}.</p><p><a href="https://www.milaushakova.com/moi/?go=image">Войти</a></p><p>Мила Ушакова</p>`,
  };
}
export function welcomeMail(email, access) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const until = new Date(access.until).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Moscow' }).replace(/\s*г\.?$/, ' года');
  const lectures = access.tier === 'premium' ? WELCOME_LECTURES.premium : WELCOME_LECTURES.base;
  return {
    subject: 'Добро пожаловать в «Систему имиджа»',
    html: WELCOME_HTML.replace('__LECTURES__', () => lectures).replace('__EXTRA__', () => welcomeInstructions(access)).replace('__UNTIL__', () => esc(until)).replace('__EMAIL__', () => esc(email)),
  };
}
