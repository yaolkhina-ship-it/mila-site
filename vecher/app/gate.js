/* «Вечер»: вход в приложение по почте покупателя, без кода (12.12.2026).
   Проверка: POST /api/access?do=vecher-kino {email}; по ссылке из Lava (?lv=) POST do=vecher-lava {t, email} — покупатели vecher:buyer, ручной список vecher:kino:extra, штаб.
   Почта хранится в localStorage «vecherEmail»; при каждом открытии перепроверяется тихо.
   Ответ сервера кладётся в window.vecherAccess и событие «vecher-access» (его ждёт Кинозал). */
(function(){
  var KEY = 'vecherEmail', CARE = 'https://t.me/MilaUshakova_ClubBot?start=support';
  var d = document.documentElement, saved = null, last = null;
  // 15.12: одна почта на все продукты: msEmail (кабинет), почта Цвета
  try { saved = localStorage.getItem(KEY) || localStorage.getItem('vecherKinoEmail') || localStorage.getItem('msEmail') || localStorage.getItem('colorEmail'); } catch (e) {}
  var st = document.createElement('style');
  st.textContent =
    'html.vgate,html.vgate body{background:#100C09!important;overflow:hidden!important;height:100%}' +
    'html.vgate body>*:not(#vgate):not(#vsoon){display:none!important}' +
    '#vgate{position:fixed;inset:0;z-index:50;color:#F4EFE8;font-family:"PT Serif",Georgia,serif;background:#100C09 url(/vecher/app/cover-lustra.jpg) center 18%/cover no-repeat;text-align:center}' +
    '#vgate:before{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(16,12,9,.55),rgba(16,12,9,.9) 60%,#100C09)}' +
    '#vgate .f{position:absolute;inset:18px;border:1px solid rgba(196,181,164,.42);pointer-events:none}' +
    '#vgate .f:after{content:"";position:absolute;inset:6px;border:1px solid rgba(196,181,164,.22)}' +
    '#vgate .in{position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);margin:0 auto;box-sizing:border-box;width:100%;max-width:440px;padding:0 40px}' +
    '#vgate *{box-sizing:border-box}' +
    '#vgate .k{font-size:12px;letter-spacing:.32em;text-transform:uppercase;color:#C4B5A4}' +
    '#vgate h1{font-weight:400;font-size:clamp(52px,15vw,84px);line-height:1;margin:22px 0 16px}' +
    '#vgate .s{font-size:16px;font-style:normal;color:#D4CBC0}' +
    '#vgate .r{width:56px;height:1px;background:#C4B5A4;margin:22px auto;opacity:.7}' +
    '#vgate .l{font-size:15px;line-height:1.5;color:#D4CBC0;margin:0 0 6px}' +
    '#vgate input{width:100%;background:transparent;border:0;border-bottom:1px solid rgba(196,181,164,.42);color:#F4EFE8;font:inherit;font-size:18px;padding:12px 0;text-align:center;border-radius:0;outline:none}' +
    '#vgate input:focus{border-bottom-color:#C4B5A4}' +
    '#vgate input::placeholder{color:rgba(212,203,192,.5)}' +
    '#vgate button{display:block;width:100%;margin-top:22px;padding:15px 0;border:1px solid #C4B5A4;background:rgba(16,12,9,.4);color:#F4EFE8;font:inherit;font-size:13px;letter-spacing:.3em;text-transform:uppercase;cursor:pointer;text-align:center}' +
    '#vgate button:hover{background:#C4B5A4;color:#100C09}' +
    '#vgate button:disabled{opacity:.5}' +
    '#vgate .m{min-height:3em;margin-top:14px;font-size:14px;line-height:1.5;color:#D4CBC0}' +
    '#vgate .m a{color:#C9A96A}';
  (document.head || d).appendChild(st);

  function done(r){ window.vecherAccess = r; try { document.dispatchEvent(new CustomEvent('vecher-access', { detail: r })); } catch (e) {} }
  // Покупатель Lava приходит по ссылке из продукта: /vecher/app/?lv=<токен>. Токен держим в sessionStorage и убираем из адреса.
  var LV = null;
  try {
    var q = new URLSearchParams(location.search), t = q.get('lv');
    if (t) { sessionStorage.setItem('vecherLv', t); q.delete('lv'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); }
    LV = sessionStorage.getItem('vecherLv');
  } catch (e) {}
  function ask(email){
    var lv = LV && email !== saved;
    return fetch('/api/access?do=' + (lv ? 'vecher-lava' : 'vecher-kino'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(lv ? { t: LV, email: email } : { email: email }) })
      .then(function(r){ return r.json(); })
      .then(function(r){ if (lv && r.ok) { try { sessionStorage.removeItem('vecherLv'); } catch (e) {} LV = null; } return r; });
  }
  function lock(){
    d.classList.add('vgate');
    function show(){
      if (document.getElementById('vgate')) return;
      var el = document.createElement('div'); el.id = 'vgate';
      el.innerHTML = '<div class="f"></div><div class="in"><div class="k">Мила Ушакова</div><h1>Вечер</h1><div class="s">Система цветовых сочетаний</div><div class="r"></div>' +
        '<form id="vgForm" novalidate><p class="l">Введите почту, с которой покупали «Вечер»</p>' +
        '<input type="email" id="vgEmail" placeholder="Ваша почта" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false">' +
        '<button type="submit" id="vgBtn">Войти</button><p class="m" id="vgMsg" role="status"></p></form></div>';
      document.body.appendChild(el);
      var f = document.getElementById('vgForm'), inp = document.getElementById('vgEmail'), btn = document.getElementById('vgBtn'), msg = document.getElementById('vgMsg');
      if (last) inp.value = last;
      f.addEventListener('submit', function(e){
        e.preventDefault();
        var v = inp.value.trim(); if (!v) { msg.textContent = 'Введите почту.'; return; }
        btn.disabled = true; msg.textContent = 'Проверяем…';
        ask(v).then(function(r){
          btn.disabled = false;
          if (r.ok) { try { localStorage.setItem(KEY, r.email); localStorage.setItem('msEmail', r.email); } catch (e) {} el.remove(); d.classList.remove('vgate'); done(r); return; }
          msg.innerHTML = r.error === 'email' ? 'Проверьте, правильно ли написана почта.'
            : r.error === 'limit' ? 'Слишком много попыток. Попробуйте через час или напишите в <a href="' + CARE + '" target="_blank" rel="noopener">Службу заботы</a>.'
            : 'Этой почты нет среди покупателей «Вечера». Проверьте почту, с которой оплачивали, или напишите в <a href="' + CARE + '" target="_blank" rel="noopener">Службу заботы</a>.';
        }).catch(function(){ btn.disabled = false; msg.textContent = 'Нет связи. Попробуйте ещё раз.'; });
      });
    }
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  }

  window.vecherLogout = function(){ try { localStorage.removeItem(KEY); localStorage.removeItem('vecherKinoEmail'); } catch (e) {} location.reload(); };
  if (!saved) { lock(); return; }
  // Уже входили: приложение открыто сразу, почта перепроверяется тихо. Нет связи — не запираем.
  ask(saved).then(function(r){
    if (r.ok) { done(r); return; }
    if (r.error === 'limit') return;
    try { localStorage.removeItem(KEY); } catch (e) {}
    // 20.12: сохранённая почта (например, от «Цвета») ещё не покупатель «Вечера». Сбрасываем saved, иначе ask() не отправит
    // ссылку Lava (?lv=) для этой же почты и оплативший увидит «почты нет среди покупателей».
    last = saved; saved = null; lock();
  }).catch(function(){});
})();
