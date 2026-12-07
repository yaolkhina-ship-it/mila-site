// Публичная страница сертификата: номер, статус, QR и печать. Ссылка живёт в письме получателя.
// lib/*.mjs подключаются через import(): статический импорт на Vercel падает с ERR_REQUIRE_ESM.

const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function qrSvg(qrcode, text) {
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

export async function page(cert, id) {
  const { certNumber, certPageUrl, VECHER_START } = await import('../lib/certificates.mjs');
  const { default: qrcode } = await import('../lib/qrcodegen.mjs');
  const photo = '/sertifikat/img/' + (['color', 'evening', 'club'].includes(cert.product) ? cert.product : 'image-app') + '.jpg';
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
  } else if (paid && cert.grant === 'evening') {
    action = '<p class="note">' + (Date.now() < VECHER_START ? 'Доступ откроется 12 декабря 2026 года. Письмо со ссылкой придёт на почту получателя.' : 'Ссылка на систему приходит на почту получателя.') + '</p>';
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
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bodoni+Moda:opsz,wght@6..96,400&family=Montserrat:wght@300;400;500&display=swap">
<link rel="stylesheet" href="/sertifikat/site.css">
<link rel="stylesheet" href="/sertifikat/cert.css?v=2">
<style>
.page{max-width:520px;margin:0 auto;padding:28px 20px 56px}
.status{display:flex;justify-content:space-between;align-items:center;margin-bottom:24px}
.status b{font-weight:400;font-size:12px;letter-spacing:.08em}
.action{margin-top:28px;text-align:center}
.action .btn{width:100%;min-height:54px}
.note{font-size:14px;color:#6A6A6A}
.tools{display:flex;flex-wrap:wrap;justify-content:center;gap:14px 28px;margin-top:26px}
@media print{
  @page{margin:12mm}
  .status,.tools,.action,.docs{display:none}
  .page{padding:0;max-width:150mm}
  .cert{box-shadow:none;break-inside:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact}
}
</style>
</head>
<body>
<main class="page">
  <div class="status"><a class="monogram" href="/" aria-label="Мила Ушакова">MU</a><b>${paid ? 'Активен' : 'Ожидает оплаты'}</b></div>
  <div class="cert">
    <div class="cert-photo${photo.includes('image-app') ? ' app' : ''}">
      <img src="${photo}" alt="">
      <div class="cert-head"><span class="cert-mu">MU</span><span class="cert-kind">Подарочный<br>сертификат</span></div>
      <div><div class="cert-title">${esc(cert.title)}</div><div class="cert-detail">${esc(cert.detail)}</div></div>
    </div>
    <div class="cert-body">
      <div class="cert-who">
        <div><span class="cert-lbl">Кому</span><div class="cert-name">${esc(cert.toName)}</div></div>
        <div><span class="cert-lbl">От</span><div class="cert-name">${esc(cert.fromName)}</div></div>
      </div>
      ${wish}
      <div class="cert-foot">
        <div><div class="cert-sign">Мила Ушакова</div><div class="cert-num">№ ${esc(num)}</div></div>
        <div class="cert-qr">${qrSvg(qrcode, url)}</div>
      </div>
    </div>
  </div>
  <div class="action">${action}</div>
  <div class="tools">
    <button class="btn-line" type="button" onclick="window.print()">Распечатать</button>
    <a class="btn-line" href="/sertifikat/">Подарить ещё один</a>
  </div>
</main>
<footer class="docs"><div class="g"><div class="in"><a href="/oferta">Договор оферты</a><a href="/privacy">Политика конфиденциальности</a><a href="https://t.me/MilaUshakova_ClubBot?start=support">Служба заботы</a><span>ИП Ольхина Я.Ф.</span></div></div></footer>
</body>
</html>`;
}

export default async function handler(req, res) {
  const id = String((req.query && req.query.id) || '').slice(0, 64);
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  if (!url || !token) return res.status(503).send('config');
  const { upstashStore } = await import('../lib/access-core.mjs');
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
  return res.status(200).send(await page(cert, id));
}
