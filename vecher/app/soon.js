/* «Вечер»: заставка «скоро» до 12.12.2026 00:00 мск. Обход: ?preview=1 (запоминается), снять: ?preview=0 */
(function(){
  var OPEN = Date.UTC(2026, 11, 11, 21, 0, 0); // 12.12.2026 00:00 МСК
  try {
    var q = new URLSearchParams(location.search).get('preview');
    if (q === '1') localStorage.setItem('vecherPreview', '1');
    if (q === '0') localStorage.removeItem('vecherPreview');
    if (localStorage.getItem('vecherPreview') === '1') return;
  } catch (e) {}
  if (Date.now() >= OPEN) return;
  var d = document.documentElement; d.classList.add('vsoon');
  var st = document.createElement('style');
  st.textContent =
    'html.vsoon,html.vsoon body{background:#100C09!important;overflow:hidden!important;height:100%}' +
    'html.vsoon body>*:not(#vsoon){display:none!important}' +
    '#vsoon{position:fixed;top:0;left:0;right:0;bottom:0;width:100%;height:100%;margin:0;padding:0;transform:none;text-align:center;color:#F4EFE8;' +
      "font-family:'PT Serif',Georgia,serif;background:#100C09 url(/vecher/app/cover-lustra.jpg) center/cover no-repeat}" +
    '#vsoon:before{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(16,12,9,.72),rgba(16,12,9,.86))}' +
    '#vsoon .f{position:absolute;inset:18px;border:1px solid rgba(196,181,164,.42);pointer-events:none}' +
    '#vsoon .f:after{content:"";position:absolute;inset:6px;border:1px solid rgba(196,181,164,.22)}' +
    '#vsoon .in{position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);margin:0 auto;box-sizing:border-box;width:100%;max-width:520px;padding:0 32px;text-align:center}' +
    '#vsoon *{box-sizing:border-box;float:none}' +
    '#vsoon .k{font-size:12px;letter-spacing:.32em;text-transform:uppercase;color:#C4B5A4}' +
    '#vsoon h1{font-weight:400;font-size:clamp(56px,16vw,104px);line-height:1;margin:28px 0 22px;letter-spacing:.01em}' +
    '#vsoon .r{width:56px;height:1px;background:#C4B5A4;margin:0 auto 22px;opacity:.7}' +
    '#vsoon .d{font-size:clamp(20px,5.4vw,26px);font-style:italic;color:#D4CBC0}' +
    '#vsoon .c{margin-top:14px;font-size:14px;letter-spacing:.14em;color:#C4B5A4}';
  (document.head || d).appendChild(st);
  function pad(n){return (n<10?'0':'')+n}
  function show(){
    var el = document.createElement('div'); el.id = 'vsoon';
    el.innerHTML = '<div class="f"></div><div class="in"><div class="k">Мила Ушакова</div><h1>Вечер</h1><div class="r"></div>' +
      '<div class="d">Откроется 12 декабря</div><div class="c" id="vsoonc"></div></div>';
    document.body.appendChild(el);
    var c = document.getElementById('vsoonc');
    (function tick(){
      var s = Math.floor((OPEN - Date.now())/1000);
      if (s <= 0) { location.reload(); return; }
      var dd = Math.floor(s/86400), h = Math.floor(s%86400/3600), m = Math.floor(s%3600/60);
      c.textContent = (dd ? dd + ' дн. ' : '') + pad(h) + ' ч ' + pad(m) + ' мин';
      setTimeout(tick, 20000);
    })();
  }
  if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
})();
