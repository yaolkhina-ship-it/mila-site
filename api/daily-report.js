// 15.12: утренний отчёт о продажах. Запускает Vercel Cron в 07:00 UTC = 10:00 МСК.
// Окно: с момента прошлого отчёта (KV «report:last») до сейчас, без дыр между отчётами.
// Источники: журнал KV «sales:<день>» (Продамус пишется сам) + team/data.json (Lava и всё, что внесено вручную).
// Повторы одной оплаты в двух источниках склеиваются (почта + продукт, ±3 часа).
// Отчёт уходит письмом Яне; в Telegram тоже, если в Vercel заданы TG_BOT_TOKEN и TG_CHAT_ID.
// Один раз в сутки (по дате запуска). GET /api/daily-report

const TO = 'yaolkhina@gmail.com';
const START = '2026-12-13T22:04:00Z'; // 14.12 01:04 МСК — последняя сверка перед запуском отчёта
const rub = (n) => Math.round(n).toLocaleString('ru-RU').replace(/\u00a0/g, ' ').replace(/ /g, ' ') + ' ₽';
const pl = (n) => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'оплата' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'оплаты' : 'оплат');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (d) => d.toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '');

export default async function handler(req, res) {
  const L = await import('../lib/sales-log.mjs');
  const url = process.env.KV_REST_API_URL, token = process.env.KV_REST_API_TOKEN;
  if (!url || !token) return res.status(503).send('not configured');
  const now = new Date();
  const runDay = L.mskDay(now);
  if ((await L.upstashCmd(url, token, 'SET', 'report:run:' + runDay, '1', 'NX', 'EX', 40 * 86400)) !== 'OK') return res.status(200).send('already sent ' + runDay);
  const from = new Date((await L.upstashCmd(url, token, 'GET', 'report:last')) || START);

  // 1) журнал Продамуса
  const days = new Set();
  for (let t = from.getTime(); t <= now.getTime() + 864e5; t += 864e5) days.add(L.mskDay(new Date(t)));
  const auto = [];
  for (const d of days) for (const s of await L.salesOfDay(url, token, d)) auto.push({ ...s, t: new Date(s.at), label: L.productLabel(s), src: s.src === 'lava' ? 'Lava' : 'Продамус', cur: s.src === 'prodamus' ? 'RUB' : (s.cur || 'RUB') });
  // 2) Внутренняя система (Lava и ручные записи); суммы там «к выплате», в отчёт идёт оплаченная сумма
  let manual = [], built = '';
  try {
    const fs = await import('node:fs'), path = await import('node:path');
    const j = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'team', 'data.json'), 'utf8')); // 16.12: файл больше не публичный
    built = j.built || '';
    manual = (j.sales || []).filter((x) => !x.refund).map((x) => ({ t: new Date(x.d.replace(' ', 'T') + ':00+03:00'), label: L.productLabel({ product: x.p + ' ' + x.tariff }), email: String(x.email || '').toLowerCase(), sum: Math.round(((x.sum || 0) + (x.fee || 0)) * 100) / 100, cur: x.cur || 'RUB', src: x.manual || (x.fp ? 'Lava' : 'Продамус') }));
  } catch (e) { console.log('data.json', e.message); }
  const all = [];
  for (const s of [...manual, ...auto]) {
    if (!(s.t > from && s.t <= now)) continue;
    if (all.some((o) => o.email === s.email && o.label === s.label && Math.abs(o.t - s.t) < 3 * 3600e3)) continue;
    all.push(s);
  }
  all.sort((a, b) => a.t - b.t);
  const sales = all;
  const title = `Продажи с ${fmt(from)} по ${fmt(now)}`;
  const by = {};
  for (const s of sales) { const k = s.label; (by[k] ||= { n: 0, sum: 0 }); by[k].n++; by[k].sum += s.cur === 'RUB' ? s.sum : 0; }
  const total = sales.reduce((a, s) => a + (s.cur === 'RUB' ? s.sum : 0), 0);
  const other = sales.filter((s) => s.cur !== 'RUB');
  const fx = {}; for (const s of other) fx[s.cur] = Math.round(((fx[s.cur] || 0) + s.sum) * 100) / 100;
  const fxs = Object.entries(fx).map(([c, v]) => ({ EUR: '€', USD: '$' }[c] || c + ' ') + v).join(' + ');
  const rows = Object.entries(by).sort((a, b) => b[1].sum - a[1].sum);

  const text = [
    `📊 ${title}`,
    sales.length ? `${pl(sales.length)}, ${rub(total)}${other.length ? ` + ${fxs}` : ''}` : 'Новых оплат не было',
    ...rows.map(([k, v]) => `• ${k}: ${v.n} шт., ${rub(v.sum)}`),
    '',
    `Lava — по Внутренней системе (обновлена ${built}).`,
  ].join('\n');

  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#111">
<h2 style="margin:0 0 6px">${esc(title)}</h2>
<p style="margin:0 0 14px;color:#555">${sales.length ? `${pl(sales.length)}, <b>${rub(total)}</b>${other.length ? ` + ${fxs}` : ''}` : 'Новых оплат не было'}</p>
${rows.length ? `<table cellpadding="6" style="border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="border-top:1px solid #ddd">${esc(k)}</td><td style="border-top:1px solid #ddd;text-align:right">${v.n} шт.</td><td style="border-top:1px solid #ddd;text-align:right">${rub(v.sum)}</td></tr>`).join('')}</table>` : ''}
${sales.length ? `<h3 style="margin:22px 0 6px;font-size:15px">Оплаты</h3><table cellpadding="5" style="border-collapse:collapse;font-size:14px">${sales.map((s) => `<tr><td style="border-top:1px solid #eee">${esc(fmt(s.t))}</td><td style="border-top:1px solid #eee">${esc(s.label)} · ${esc(s.src)}</td><td style="border-top:1px solid #eee">${esc(s.email)}</td><td style="border-top:1px solid #eee;text-align:right">${esc(s.sum)} ${esc(s.cur)}</td></tr>`).join('')}</table>` : ''}
<p style="margin:22px 0 0;color:#777;font-size:13px">Продамус приходит сам; Lava — по Внутренней системе (обновлена ${esc(built)}). Полная картина во <a href="https://www.milaushakova.com/team">Внутренней системе</a>.</p></div>`;

  const out = [];
  if (process.env.RESEND_API_KEY) {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: 'Внутренняя система <mila@milaushakova.com>', to: TO, subject: `📊 ${title}: ${sales.length ? pl(sales.length) + ', ' + rub(total) + (other.length ? ' + ' + fxs : '') : 'новых оплат не было'}`, html }) });
    out.push('mail ' + r.status);
  }
  if (process.env.TG_BOT_TOKEN && process.env.TG_CHAT_ID) {
    const r = await fetch(`https://api.telegram.org/bot${process.env.TG_BOT_TOKEN}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: process.env.TG_CHAT_ID, text }) });
    out.push('tg ' + r.status);
  }
  await L.upstashCmd(url, token, 'SET', 'report:last', now.toISOString());
  console.log('daily-report ' + runDay + ': ' + sales.length + ' sales, ' + out.join(', '));
  return res.status(200).send('ok ' + runDay + ' ' + out.join(', '));
}
