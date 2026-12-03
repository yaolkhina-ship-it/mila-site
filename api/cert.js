// Публичная страница сертификата: номер, статус, QR и печать. Ссылка живёт в письме получателя.
import { certNumber, certPageUrl } from '../lib/certificates.mjs';
import { upstashStore } from '../lib/access-core.mjs';
import qrcode from '../lib/qrcodegen.mjs';

const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function qrSvg(text) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (q.isDark(r, c)) d += 'M' + c + ' ' + r + 'h1v1h-1z';
    }
  }
  return '<svg viewBox="0 0 ' + n + ' ' + n + '" role="img" aria-label="QR-код сертификата" shape-rendering="crispEdges"><path d="' + d + '" fill="#111"/></svg>';
}

function page(cert, id) {
  const num = certNumber(id);
  const url = certPageUrl(id);
  const paid = cert.status === 'paid';
  let action = '';
  if (paid && cert.grant === 'image') {
    action = '<a class="btn" href="https://www.milaushakova.com/vhod">Войти в систему</a>';
  } else if (paid && cert.grant === 'color' && process.env.GUIDE_DOWNLOAD_URL) {
    action = '<a class="btn" href="' + esc(process.env.GUIDE_DOWNLOAD_URL) + '">Открыть систему</a>';
  } else if (paid && cert.grant === 'club') {
    action = '<p class="note">Вход в клуб откроется в Telegram. Команда напишет на почту получателя.</p>';
  } else if (!paid) {
    action = '<p class="note">Сертификат ожидает оплаты. Доступ откроется сразу после неё.</p>';
  }
  const wish = cert.wish ? '<div class="cert-wish">' + esc(cert.wish) + '</div>' : '';
  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Сертификат № ${esc(num)} · Мила Ушакова</title>
<style>
@font-face{font-family:'Cormorant';src:url('/fonts/cormorant-normal.woff2') format('woff2');font-weight:300 600;font-display:swap}
@font-face{font-family:'Cormorant';src:url('/fonts/cormorant-italic.woff2') format('woff2');font-style:italic;font-weight:300 600;font-display:swap}
@font-face{font-family:'Jost';src:url('/fonts/jost.woff2') format('woff2');font-weight:300 600;font-display:swap}
:root{--paper:#F7F5F1;--card:#FCFAF6;--ink:#111;--mute:#7A756C;--gold:#B08F57;--gold-2:#C9A96A;
  --serif:'PT Serif',Georgia,serif;--disp:'Cormorant',Georgia,serif;--ui:'Jost',system-ui,sans-serif}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:400 16px/1.55 var(--serif);min-height:100vh;display:grid;place-items:center;padding:32px 16px}
.wrap{width:100%;max-width:640px}
.status{display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;font:500 11px/1 var(--ui);letter-spacing:.24em;text-transform:uppercase}
.status b{font-weight:500;color:${paid ? '#3d6b35' : '#8a6d2f'}}
.status span{color:var(--mute)}
.cert{background:var(--card);border:1px solid var(--ink);padding:10px;box-shadow:0 30px 60px -30px rgba(17,17,17,.25)}
.cert-in{border:1px solid var(--gold-2);padding:clamp(28px,5vw,50px) clamp(22px,4vw,44px);position:relative}
.cert-in::before{content:'';position:absolute;inset:5px;border:1px solid rgba(201,169,106,.35);pointer-events:none}
.cert-brand{text-align:center;font:500 11px/1 var(--ui);letter-spacing:.42em;text-transform:uppercase}
.cert-kind{text-align:center;margin-top:10px;font:500 10px/1 var(--ui);letter-spacing:.34em;text-transform:uppercase;color:var(--gold)}
.cert-rule{width:44px;height:1px;background:var(--gold-2);margin:18px auto}
.cert-title{text-align:center;font:400 clamp(30px,5.4vw,42px)/1.08 var(--disp)}
.cert-detail{text-align:center;margin-top:10px;font:italic 400 17px/1.45 var(--disp);color:#5c554a}
.cert-to{margin-top:26px;display:grid;gap:8px;font-size:15px}
.cert-to span{color:var(--mute);display:inline-block;min-width:56px;font:500 10px/2.1 var(--ui);letter-spacing:.24em;text-transform:uppercase}
.cert-wish{margin-top:16px;font:italic 400 18px/1.5 var(--disp);color:#3a342c}
.cert-foot{margin-top:30px;display:flex;justify-content:space-between;align-items:flex-end;gap:16px}
.seal{width:76px;height:76px;flex:none}
.cert-sign{text-align:right}
.cert-sign i{display:block;font:italic 400 22px/1.1 var(--disp)}
.cert-num{margin-top:6px;font:400 10.5px/1 var(--ui);letter-spacing:.18em;color:var(--mute);text-transform:uppercase}
.qr{display:flex;align-items:center;gap:18px;margin-top:26px;padding-top:22px;border-top:1px solid rgba(201,169,106,.4)}
.qr svg{width:86px;height:86px;flex:none}
.qr p{margin:0;font:400 12.5px/1.6 var(--ui);letter-spacing:.04em;color:var(--mute);word-break:break-all}
.qr a{color:var(--gold);text-decoration:none;border-bottom:1px solid var(--gold-2)}
.action{margin-top:26px;text-align:center}
.btn{display:inline-block;background:var(--ink);color:var(--paper);text-decoration:none;padding:16px 34px;font:500 12px/1 var(--ui);letter-spacing:.24em;text-transform:uppercase}
.btn:hover{background:var(--gold)}
.note{color:var(--mute);font-size:14px}
.tools{display:flex;justify-content:center;gap:22px;margin-top:22px}
.tools button,.tools a{background:none;border:0;padding:0;cursor:pointer;font:500 11px/1 var(--ui);letter-spacing:.2em;text-transform:uppercase;color:var(--mute);text-decoration:none;border-bottom:1px solid transparent}
.tools button:hover,.tools a:hover{color:var(--gold)}
.foot{margin-top:26px;text-align:center;color:var(--mute);font:400 11px/1.7 var(--ui);letter-spacing:.04em}
.foot a{color:inherit}
@media print{
  body{background:#fff;padding:0}
  .status,.tools,.action,.foot,.qr p{display:none}
  .cert{box-shadow:none}
  .qr{justify-content:center;border-top:0}
}
</style>
</head>
<body>
<div class="wrap">
  <div class="status"><b>${paid ? 'Активен' : 'Ожидает оплаты'}</b><span>№ ${esc(num)}</span></div>
  <div class="cert">
    <div class="cert-in">
      <div class="cert-brand">Мила Ушакова</div>
      <div class="cert-kind">Подарочный сертификат</div>
      <div class="cert-rule"></div>
      <div class="cert-title">${esc(cert.title)}</div>
      <div class="cert-detail">${esc(cert.detail)}</div>
      <div class="cert-to">
        <div><span>Кому</span>${esc(cert.toName)}</div>
        <div><span>От</span>${esc(cert.fromName)}</div>
      </div>
      ${wish}
      <div class="cert-foot">
        <svg class="seal" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="48" fill="none" stroke="#B08F57" stroke-width="1.4"/>
          <circle cx="50" cy="50" r="41" fill="none" stroke="#C9A96A" stroke-width=".8"/>
          <circle cx="50" cy="50" r="48" fill="rgba(176,143,87,.07)"/>
          <text x="50" y="57" text-anchor="middle" font-family="Cormorant,Georgia,serif" font-size="26" fill="#B08F57" letter-spacing="2">МУ</text>
        </svg>
        <div class="cert-sign">
          <i>Мила Ушакова</i>
          <div class="cert-num">№ ${esc(num)}</div>
        </div>
      </div>
      <div class="qr">
        ${qrSvg(url)}
        <p>Страница сертификата, его номер и доступ:<br><a href="${esc(url)}">${esc(url.replace('https://', ''))}</a></p>
      </div>
    </div>
  </div>
  <div class="action">${action}</div>
  <div class="tools">
    <button type="button" onclick="window.print()">Распечатать</button>
    <a href="/sertifikat/">Подарить ещё один</a>
  </div>
  <div class="foot"><a href="/oferta">Договор оферты</a> · <a href="/privacy">Политика конфиденциальности</a> · <a href="https://t.me/MilaUshakova_ClubBot?start=support">Поддержка</a><br>ИП Ольхина Я.Ф.</div>
</div>
</body>
</html>`;
}

export default async function handler(req, res) {
  const id = String((req.query && req.query.id) || '').slice(0, 64);
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  if (!url || !token) return res.status(503).send('config');
  let cert = null;
  try {
    cert = id ? await upstashStore(url, token).getJson('cert:' + id) : null;
  } catch (e) {
    console.error('cert: store failed');
    return res.status(503).send('Сервис временно недоступен. Обновите страницу через минуту.');
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (!cert) {
    return res.status(404).send('<!DOCTYPE html><html lang="ru"><meta charset="utf-8"><title>Сертификат не найден</title><body style="font-family:Georgia,serif;background:#F7F5F1;color:#111;display:grid;place-items:center;min-height:100vh;margin:0"><p>Сертификат не найден. Проверьте ссылку из письма.</p></body></html>');
  }
  return res.status(200).send(page(cert, id));
}
