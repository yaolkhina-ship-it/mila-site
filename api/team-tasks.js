// Задачи «Внутренней системы» (/team). Лежат в KV, хеш team:tasks: одно поле = одна задача,
// поэтому правки Милы и Яны с разных телефонов не затирают друг друга. В репозитории самих задач нет.
// GET → {tasks} · POST {op:'save', task} · POST {op:'del', id}. Заголовок X-Team-Token тот же, что у /club/api/team.
import crypto from 'node:crypto';

const TOKEN_HASH = 'aff907068d09423e29910d21f8ecd1a162bd30b74e971a86dee54f206ac84993'; // sha256 от токена, не сам токен
const KEY = 'team:tasks';
const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

export function cleanTask(t) {
  t = t || {};
  const id = str(t.id, 40), text = str(t.text, 400), block = str(t.block, 80);
  if (!/^[a-z0-9-]{3,40}$/.test(id) || !text || !block) return null;
  const pct = Math.round(Math.min(100, Math.max(0, Number(t.pct) || 0)) / 25) * 25;
  return { id, text, block, pct, ord: Number(t.ord) || 0, due: /^\d{4}-\d\d-\d\d$/.test(t.due) ? t.due : '', ask: !!t.ask, at: new Date().toISOString() };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const given = crypto.createHash('sha256').update(String(req.headers['x-team-token'] || '')).digest('hex');
  if (given !== TOKEN_HASH) return res.status(403).json({ ok: false });
  const url = process.env.KV_REST_API_URL, token = process.env.KV_REST_API_TOKEN;
  if (!url || !token) return res.status(503).json({ ok: false, error: 'not-configured' });
  const kv = async (...args) => {
    const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    if (!r.ok) throw new Error('kv ' + r.status);
    return (await r.json()).result;
  };
  try {
    if (req.method === 'GET') {
      const flat = (await kv('HGETALL', KEY)) || [], tasks = [];
      for (let i = 1; i < flat.length; i += 2) tasks.push(JSON.parse(flat[i]));
      return res.status(200).json({ ok: true, tasks });
    }
    if (req.method !== 'POST') return res.status(405).json({ ok: false });
    const b = req.body || {};
    if (b.op === 'del') { await kv('HDEL', KEY, str(b.id, 40)); return res.status(200).json({ ok: true }); }
    const task = b.op === 'save' ? cleanTask(b.task) : null;
    if (!task) return res.status(400).json({ ok: false });
    await kv('HSET', KEY, task.id, JSON.stringify(task));
    return res.status(200).json({ ok: true, task });
  } catch (e) {
    console.error('team-tasks', e && e.message);
    return res.status(502).json({ ok: false });
  }
}
