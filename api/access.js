// Вход по почте (с 13.12 без кода), проверка доступа.
// POST /api/access?do=gift-status|gift-open {token}: подарочная ссылка
// POST /api/access?do=vecher-kino {email}: Кинозал «Вечера»
// POST /api/access?do=vecher-lava {t, email}: покупатель Lava пришёл по ссылке из продукта «Вечер»
// POST /api/access?do=moi {email} · GET do=moi: «Все мои продукты» (/moi)
// POST /api/access?do=code {email} · POST /api/access?do=verify {email, code} · POST /api/access?do=logout · GET /api/access?do=me

async function sendCode(email, code) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'Система имиджа <mila@milaushakova.com>', to: email, subject: 'Код для входа: ' + code,
      html: `<p>Ваш код для входа в Систему имиджа:</p><p style="font-size:30px;letter-spacing:6px"><b>${code}</b></p><p>Код действует 10 минут. Если вы не запрашивали его, просто ничего не делайте.</p><p style="font-size:12px;color:#777"><a href="https://www.milaushakova.com/oferta">Договор оферты</a> · <a href="https://www.milaushakova.com/privacy">Политика конфиденциальности</a> · <a href="https://t.me/MilaUshakova_ClubBot?start=support">Поддержка</a><br>ИП Ольхина Я.Ф., ИНН 222411003828, ОГРНИП 326220200112474</p>`,
    }),
  });
  if (!r.ok) throw new Error('mail ' + r.status);
}

const VIDEOS = [{ key: 'watch', title: 'Часовой этикет' }, { key: 'accessories', title: 'Этикет аксессуаров' }, { key: 'perfume', title: 'Парфюмерный этикет' }, { key: 'dresscode', title: 'Дресс-код' }];
const READY = ['watch', 'perfume', 'dresscode'];
const MASTER_DRIVE_ID = '1cNwjv18TXONE8FQpTyfnf9aUW8rJUNdS'; // Google Drive: «Первая закрытая встреча. Мастер-класс»
const cookieOf = (req) => (String(req.headers.cookie || '').match(/(?:^|;\s*)ms_s=([^;]+)/) || [])[1];
const setCookie = (res, val, age) => res.setHeader('Set-Cookie', `ms_s=${val}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  // Apex без www иногда остаётся Origin: milaushakova.com после 307: разрешаем читать JSON, cookie всё равно на www.
  const origin = String(req.headers.origin || '');
  if (origin === 'https://milaushakova.com' || origin === 'https://www.milaushakova.com') {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  const { requestCode, verifyCode, directLogin, linkLogin, getAccess, currentSession, renewSession, upstashStore, giftStatus, redeemGift, SESSION_DAYS } = await import('../lib/access-core.mjs');
  const secret = process.env.SESSION_SECRET, url = process.env.KV_REST_API_URL, token = process.env.KV_REST_API_TOKEN;
  if (!secret || !url || !token || !process.env.RESEND_API_KEY) return res.status(503).json({ ok: false, error: 'not-configured' });
  const store = upstashStore(url, token), action = req.query.do, body = req.body || {};
  try {
    // 16.12: Внутренняя система (/team): только Яна и Мила, ссылкой из письма; устройство помнится год
    if (action === 'team-link' || action === 'team-in' || action === 'team-data') {
      const T = await import('../lib/team-auth.mjs');
      const host = /^[a-z0-9-]+\.vercel\.app$/i.test(String(req.headers.host || '')) ? req.headers.host : 'project-u63bo.vercel.app';
      if (action === 'team-link' && req.method === 'POST') {
        const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
        if (ip && (await store.incrExpire('rl:team:' + ip, 3600)) > 10) return res.status(429).json({ ok: false, error: 'limit' });
        const e = String(body.email || '').trim().toLowerCase();
        if (T.TEAM.includes(e)) {
          const m = T.teamMail('https://' + host + '/api/access?do=team-in&t=' + T.teamSign('link', e, T.LINK_MIN * 60, secret));
          await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: 'Внутренняя система <mila@milaushakova.com>', to: e, subject: m.subject, html: m.html }) });
        }
        return res.status(200).json({ ok: true }); // одинаковый ответ для любой почты
      }
      if (action === 'team-in' && req.method === 'GET') {
        const e = T.teamVerify('link', req.query.t, secret);
        if (!e) return res.status(403).send('Ссылка устарела. Запросите новую на странице Внутренней системы.');
        res.setHeader('Set-Cookie', `ms_team=${T.teamSign('dev', e, T.COOKIE_DAYS * 86400, secret)}; Path=/; Max-Age=${T.COOKIE_DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`);
        res.statusCode = 302; res.setHeader('Location', '/team/'); return res.end();
      }
      if (action === 'team-data' && req.method === 'GET') {
        const c = (String(req.headers.cookie || '').match(/(?:^|;\s*)ms_team=([^;]+)/) || [])[1];
        if (!T.teamVerify('dev', c, secret)) return res.status(401).json({ ok: false, error: 'login' });
        const fs = await import('node:fs'), path = await import('node:path');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        const raw = fs.readFileSync(path.join(process.cwd(), 'team', 'data.json'), 'utf8');
        try { // 21.12: свежие оплаты из журнала; журнал недоступен — отдаём файл с его собственной датой
          const L = await import('../lib/team-live.mjs');
          return res.status(200).send(JSON.stringify(L.mergeLive(JSON.parse(raw), await L.readJournal(url, token))));
        } catch (e) { console.error('team-data: live ' + e.message); return res.status(200).send(raw); }
      }
      return res.status(405).json({ ok: false });
    }
    if (action === 'link' && req.method === 'GET') {
      const r = await linkLogin(store, req.query.t, secret);
      if (!r.ok) { res.setHeader('Location', '/vhod'); return res.status(302).end(); }
      // Не 302: встроенные браузеры (Telegram) теряют cookie из ответа-перенаправления. Ставим на обычной странице и переходим скриптом.
      setCookie(res, r.session, SESSION_DAYS * 86400);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Система имиджа</title><body style="background:#111;color:#ede8df;font-family:sans-serif;text-align:center;padding-top:40vh">Открываем Систему имиджа…<script>setTimeout(function(){location.replace("/sistem-image")},300)</script><noscript><a href="/sistem-image" style="color:#b8975a">Открыть</a></noscript></body>');
    }
    if (action === 'me' && req.method === 'GET') {
      const { email } = await currentSession(store, cookieOf(req), secret);
      if (!email) return res.status(200).json({ signedIn: false });
      const fresh = await renewSession(store, cookieOf(req), secret);
      if (fresh) setCookie(res, fresh, SESSION_DAYS * 86400);
      return res.status(200).json({ signedIn: true, email, ...(await getAccess(store, email)) });
    }
    if (action === 'videos' && req.method === 'GET') {
      const { email } = await currentSession(store, cookieOf(req), secret);
      const a = email ? await getAccess(store, email) : { active: false, tier: null };
      const premium = a.active && a.tier === 'premium';
      const ids = premium ? (await store.getJson('videos')) || {} : {};
      const items = VIDEOS.map((v) => ({ key: v.key, title: v.title, id: ids[v.key] || null, ready: READY.includes(v.key) }));
      return res.status(200).json({ signedIn: !!email, active: !!a.active, tier: a.tier || null, items });
    }
    // 27.11: запись первой закрытой встречи. Отдаём ID только при активном доступе любого тарифа и пола.
    if (action === 'master' && req.method === 'GET') {
      const { email } = await currentSession(store, cookieOf(req), secret);
      const a = email ? await getAccess(store, email) : { active: false };
      if (!a.active) return res.status(200).json({ signedIn: !!email, active: false });
      return res.status(200).json({ signedIn: true, active: true, id: MASTER_DRIVE_ID });
    }
    // 15.12: «Все мои продукты». GET: по входу в Имидж (cookie); POST {email}: почта без кода, как в «Вечере».
    if (action === 'moi') {
      const { moiStatus } = await import('../lib/moi.mjs');
      let email = body.email;
      if (req.method === 'GET') email = (await currentSession(store, cookieOf(req), secret)).email;
      else {
        const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
        if (ip && (await store.incrExpire('rl:moi:' + ip, 3600)) > 30) return res.status(429).json({ ok: false, error: 'limit' });
      }
      if (!email) return res.status(200).json({ ok: false, error: 'signed-out' });
      return res.status(200).json(await moiStatus(store, email));
    }
    // 15.12: Система цвета по почте покупки (без кода): только покупатели «Система цветовых сочетаний» и штаб
    if (action === 'color' && req.method === 'POST') {
      const { moiStatus } = await import('../lib/moi.mjs');
      const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      if (ip && (await store.incrExpire('rl:color:' + ip, 3600)) > 30) return res.status(429).json({ ok: false, error: 'limit' });
      if (body.t) {
        const { claimColorLava } = await import('../lib/moi.mjs');
        const c = await claimColorLava(store, body.t, body.email);
        console.log('access: color-lava ' + (c.ok ? (c.again ? 'again' : 'granted') : c.error));
        if (c.ok || c.error === 'email') return res.status(200).json(c.ok ? { ok: true, email: c.email } : c);
      }
      const r = await moiStatus(store, body.email);
      if (r.error === 'email') return res.status(200).json({ ok: false, error: 'email' });
      return res.status(200).json(r.ok && r.products.color.owned ? { ok: true, email: r.email } : { ok: false, error: 'not-buyer' });
    }
    // 15.12: оплата Lava через API сайта (lib/lava-pay.mjs). Отдельной функцией нельзя: на Hobby не больше 12 функций.
    if ((action === 'lava-create' || action === 'lava-check') && req.method === 'POST') {
      const L = await import('../lib/lava-pay.mjs');
      const key = process.env.LAVA_API_KEY;
      if (!key) return res.status(503).json({ ok: false, error: 'not-configured' });
      const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      try {
        if (action === 'lava-create') {
          if (ip && (await store.incrExpire('rl:lavapay:' + ip, 3600)) > 20) return res.status(429).json({ ok: false, error: 'limit' });
          const r = await L.createLavaInvoice(store, key, body);
          return res.status(r.ok ? 200 : 400).json(r);
        }
        if (ip && (await store.incrExpire('rl:lavacheck:' + ip, 3600)) > 200) return res.status(429).json({ ok: false, error: 'limit' });
        return res.status(200).json(await L.grantLavaInvoice(store, key, String(body.id || ''), { mail: process.env.RESEND_API_KEY }));
      } catch (e) {
        console.error('lava-pay: ' + action + ' ' + e.message);
        return res.status(502).json({ ok: false, error: 'lava' });
      }
    }
    if (req.method !== 'POST') return res.status(405).json({ ok: false });
    // 12.12: Кинозал «Вечера» — почта покупателя без кода, отдаём номер видео Kinescope
    if (action === 'vecher-lava') {
      const V = await import('../lib/vecher.mjs');
      const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      if (ip && (await store.incrExpire('rl:vlava:' + ip, 3600)) > 10) return res.status(429).json({ ok: false, error: 'limit' });
      const c = await V.claimVecherLava(store, body.t, body.email);
      console.log('access: vecher-lava ' + (c.ok ? (c.again ? 'again' : 'granted') : c.error));
      if (!c.ok) return res.status(c.error === 'link' ? 404 : 400).json(c);
      if (!c.again) {
        const mail = (to, m) => fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: 'Мила Ушакова <mila@milaushakova.com>', to, reply_to: 'yaolkhina@gmail.com', subject: m.subject, html: m.html }) }).catch(() => {});
        await mail(c.email, V.presaleMail());
        await mail('yaolkhina@gmail.com', V.noticeMail(c));
      }
      const r = await V.kinoAccess(store, c.email, '');
      return res.status(200).json(r);
    }
    if (action === 'vecher-kino') {
      const { kinoAccess } = await import('../lib/vecher.mjs');
      const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      const r = await kinoAccess(store, body.email, ip);
      return res.status(r.error === 'limit' ? 429 : 200).json(r);
    }
    if (action === 'code') {
      const d = await directLogin(store, body.email, secret);
      if (d.ok) { setCookie(res, d.session, SESSION_DAYS * 86400); return res.status(200).json({ ok: true, direct: true }); }
      return res.status(400).json({ ok: false, error: d.error || 'no-access' });
    }
    if (action === 'verify') {
      const r = await verifyCode(store, body.email, body.code, secret);
      if (!r.ok) return res.status(401).json(r);
      setCookie(res, r.session, SESSION_DAYS * 86400);
      return res.status(200).json({ ok: true });
    }
    if (action === 'gift-status' || action === 'gift-open') {
      const { GIFTS } = await import('../lib/gifts.mjs');
      if (action === 'gift-status') return res.status(200).json(await giftStatus(store, body.token, cookieOf(req), secret, GIFTS));
      const r = await redeemGift(store, body.token, cookieOf(req), secret, GIFTS);
      if (!r.ok) return res.status(r.error === 'used' ? 409 : 404).json(r);
      if (r.session) setCookie(res, r.session, r.seconds);
      return res.status(200).json({ ok: true });
    }
    if (action === 'lava') {
      // Покупатель Lava открыл ссылку из содержимого продукта и ввёл почту
      const { claimLava, welcomeMail, addonMail } = await import('../lib/access-core.mjs');
      const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      if ((await store.incrExpire('rl:lava:' + ip, 3600)) > 10) return res.status(429).json({ ok: false, error: 'limit' });
      const r = await claimLava(store, body.t, body.email);
      console.log('access: lava ' + (r.ok ? (r.again ? 'again' : 'granted ' + r.tier) : r.error));
      if (!r.ok) {
        if (r.error === 'addon-without-access' && body.email) {
          const note = String(body.email).replace(/[<>&"]/g, '');
          fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: 'Мила Ушакова <mila@milaushakova.com>', to: 'yaolkhina@gmail.com', reply_to: 'yaolkhina@gmail.com', subject: 'Lava: доплата не открыла мужскую версию', html: `<p>Доплата пришла на почту ${note}, но действующего доступа на ней нет.</p>` }) }).catch(() => {});
        }
        return res.status(r.error === 'link' ? 404 : 400).json({ ok: false, error: r.error });
      }
      if (!r.again && r.addon) {
        const mailAddon = (to, subject, html) => fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: 'Мила Ушакова <mila@milaushakova.com>', to, reply_to: 'yaolkhina@gmail.com', subject, html }) }).catch(() => {});
        const opened = addonMail(r.email);
        await mailAddon(r.email, opened.subject, opened.html);
        await mailAddon('yaolkhina@gmail.com', 'Lava: доплата за мужскую версию · ' + (r.tier === 'premium' ? 'Премиум' : 'База'), `<p>Покупатель Lava открыл мужскую версию.</p><p>Почта: <b>${String(r.email).replace(/[<>&"]/g, '')}</b></p>`);
      } else if (!r.again) {
        const mail = (to, subject, html) => fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: 'Мила Ушакова <mila@milaushakova.com>', to, reply_to: 'yaolkhina@gmail.com', subject, html }) }).catch(() => {});
        const w = welcomeMail(r.email, r.access);
        await mail(r.email, w.subject, w.html);
        const verLabel = (r.versions || []).includes('w') && (r.versions || []).includes('m') ? 'Женская и мужская' : (r.versions || []).includes('m') ? 'Мужская' : 'Женская';
        await mail('yaolkhina@gmail.com', `Lava: открыт доступ ${r.tier === 'premium' ? 'Премиум' : 'База'} · ${verLabel}`, `<p>Покупатель Lava открыл доступ по ссылке из продукта.</p><p>Почта: <b>${String(r.email).replace(/[<>&"]/g, '')}</b><br>Тариф: ${r.tier === 'premium' ? 'Премиум' : 'База'}<br>Версия: ${verLabel}<br>До: ${String(r.until).slice(0, 10)}</p><p>Сверьте с продажами в Lava.</p>`);
      }
      return res.status(200).json({ ok: true, email: r.email, tier: r.tier, until: r.until, again: !!r.again, addon: !!r.addon });
    }
    if (action === 'logout') { setCookie(res, '', 0); return res.status(200).json({ ok: true }); }
    return res.status(404).json({ ok: false });
  } catch (e) {
    console.error('access: ' + action + ' failed');
    return res.status(500).json({ ok: false, error: 'server' });
  }
}
