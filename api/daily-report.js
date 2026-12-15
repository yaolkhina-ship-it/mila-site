// 15.12: утренний отчёт о продажах за вчера (по Москве). Запускает Vercel Cron в 07:00 UTC = 10:00 МСК.
// Источник: журнал KV «sales:<день>» (оплаты Продамуса пишутся сами). Lava сюда пока не приходит.
// Отчёт уходит письмом Яне; в Telegram тоже, если в Vercel заданы TG_BOT_TOKEN и TG_CHAT_ID.
// Каждый день отправляется один раз: повторный вызов с тем же днём ничего не шлёт.
// GET /api/daily-report[?day=ГГГГ-ММ-ДД]

const TO = 'yaolkhina@gmail.com';
const rub = (n) => Math.round(n).toLocaleString('ru-RU').replace(/ /g, ' ') + ' ₽';
const pl = (n) => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'оплата' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'оплаты' : 'оплат');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export default async function handler(req, res) {
  const L = await import('../lib/sales-log.mjs');
  const url = process.env.KV_REST_API_URL, token = process.env.KV_REST_API_TOKEN;
  if (!url || !token) return res.status(503).send('not configured');
  const q = new URL(req.url, 'https://x').searchParams;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(q.get('day') || '') ? q.get('day') : L.mskDay(new Date(Date.now() - 864e5));
  if ((await L.upstashCmd(url, token, 'SET', 'report:sent:' + day, '1', 'NX', 'EX', 40 * 86400)) !== 'OK') return res.status(200).send('already sent ' + day);

  const sales = await L.salesOfDay(url, token, day);
  const by = {};
  for (const s of sales) { const k = L.productLabel(s); (by[k] ||= { n: 0, sum: 0 }); by[k].n++; by[k].sum += s.cur === 'RUB' ? s.sum : 0; }
  const total = sales.reduce((a, s) => a + (s.cur === 'RUB' ? s.sum : 0), 0);
  const other = sales.filter((s) => s.cur !== 'RUB');
  const [y, m, d] = day.split('-');
  const title = `Продажи за ${d}.${m}.${y}`;
  const rows = Object.entries(by).sort((a, b) => b[1].sum - a[1].sum);

  const text = [
    `📊 ${title}`,
    sales.length ? `Продамус: ${pl(sales.length)}, ${rub(total)}${other.length ? ` + ${other.length} в валюте` : ''}` : 'Продамус: оплат не было',
    ...rows.map(([k, v]) => `• ${k}: ${v.n} шт., ${rub(v.sum)}`),
    '',
    'Lava: пока по отчёту из кабинета, в эту сводку не входит.',
  ].join('\n');

  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#111">
<h2 style="margin:0 0 6px">${esc(title)}</h2>
<p style="margin:0 0 14px;color:#555">Продамус: ${sales.length ? `${pl(sales.length)}, <b>${rub(total)}</b>${other.length ? ` + ${other.length} в валюте` : ''}` : 'оплат не было'}</p>
${rows.length ? `<table cellpadding="6" style="border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="border-top:1px solid #ddd">${esc(k)}</td><td style="border-top:1px solid #ddd;text-align:right">${v.n} шт.</td><td style="border-top:1px solid #ddd;text-align:right">${rub(v.sum)}</td></tr>`).join('')}</table>` : ''}
${sales.length ? `<h3 style="margin:22px 0 6px;font-size:15px">Оплаты</h3><table cellpadding="5" style="border-collapse:collapse;font-size:14px">${sales.map((s) => `<tr><td style="border-top:1px solid #eee">${esc(new Date(s.at).toLocaleTimeString('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit' }))}</td><td style="border-top:1px solid #eee">${esc(L.productLabel(s))}</td><td style="border-top:1px solid #eee">${esc(s.email)}</td><td style="border-top:1px solid #eee;text-align:right">${esc(s.sum)} ${esc(s.cur)}</td></tr>`).join('')}</table>` : ''}
<p style="margin:22px 0 0;color:#777;font-size:13px">Lava пока в сводку не входит: её продажи по отчёту из кабинета. Полная картина во <a href="https://www.milaushakova.com/team">Внутренней системе</a>.</p></div>`;

  const out = [];
  if (process.env.RESEND_API_KEY) {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: 'Внутренняя система <mila@milaushakova.com>', to: TO, subject: `📊 ${title}: ${sales.length ? rub(total) : 'нет оплат'}`, html }) });
    out.push('mail ' + r.status);
  }
  if (process.env.TG_BOT_TOKEN && process.env.TG_CHAT_ID) {
    const r = await fetch(`https://api.telegram.org/bot${process.env.TG_BOT_TOKEN}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: process.env.TG_CHAT_ID, text }) });
    out.push('tg ' + r.status);
  }
  console.log('daily-report ' + day + ': ' + sales.length + ' sales, ' + out.join(', '));
  return res.status(200).send('ok ' + day + ' ' + out.join(', '));
}
