// 15.12: журнал продаж для Внутренней системы и утреннего отчёта.
// Каждая успешная оплата Продамуса попадает в список KV «sales:ГГГГ-ММ-ДД» (день по Москве).
// Хранится 400 дней. Повтор уведомления с тем же заказом не дублирует запись.

const mskDay = (d) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(d);

export async function upstashCmd(url, token, ...args) {
  const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  if (!r.ok) throw new Error('store ' + r.status);
  return (await r.json()).result;
}

export function saleFromProdamus(data, now = new Date()) {
  const items = Array.isArray(data.products) ? data.products : data.products && typeof data.products === 'object' ? Object.values(data.products) : [];
  const name = String((items[0] && items[0].name) || data.order_num || '').trim();
  return {
    at: now.toISOString(),
    src: 'prodamus',
    product: name,
    order: String(data.order_num || ''),
    sum: Number(String(data.sum || '0').replace(',', '.')) || 0,
    // 16.12: Продамус в currency пишет валюту карты покупателя (BYN и т.п.), а sum всегда в рублях по цене формы
    cur: 'RUB',
    payCur: String(data.currency || 'RUB').toUpperCase(),
    email: String(data.customer_email || '').trim().toLowerCase(),
    id: String(data.order_id || ''),
  };
}

export async function recordSale(url, token, sale, now = new Date()) {
  if (sale.id && (await upstashCmd(url, token, 'SET', 'salelog:' + sale.id, '1', 'NX', 'EX', 400 * 86400)) !== 'OK') return false;
  const key = 'sales:' + mskDay(now);
  await upstashCmd(url, token, 'RPUSH', key, JSON.stringify(sale));
  await upstashCmd(url, token, 'EXPIRE', key, 400 * 86400);
  return true;
}

export async function salesOfDay(url, token, day) {
  const rows = (await upstashCmd(url, token, 'LRANGE', 'sales:' + day, 0, -1)) || [];
  return rows.map((x) => { try { return JSON.parse(x); } catch { return null; } }).filter(Boolean);
}

// Продукт для отчёта: по названию в Продамусе
export function productLabel(s) {
  const p = String(s.product || '') + ' ' + String(s.order || '');
  if (/все системы/i.test(p)) return 'Все системы Милы';
  if (/вечер/i.test(p)) return 'Система «Вечер»';
  if (/сертификат|подар/i.test(p)) return 'Подарочный сертификат';
  if (/имидж|обучающим материалам/i.test(p)) return 'Система имиджа';
  if (/клуб|базов|vip/i.test(p)) return 'Клуб';
  if (/лекци|эфир/i.test(p)) return 'Лекция';
  if (/цвет/i.test(p)) return 'Система цветовых сочетаний';
  return s.product || 'Другое';
}

export { mskDay };
