/* Система цветовых сочетаний: вход по почте покупки, без кода (15.12.2026, как «Вечер»).
   Проверка: POST /api/access?do=color {email} — покупатели «Система цветовых сочетаний» (Внутренняя система) и штаб.
   Почта хранится в localStorage «colorEmail» (её же кладёт «Личный кабинет» /moi); при каждом открытии перепроверяется тихо.
   Не купившим — кнопка на страницу продажи /color-guide. */
(function(){
  var KEY = 'colorEmail', CARE = 'https://t.me/MilaUshakova_ClubBot?start=support', SALE = '/color-guide';
  var d = document.documentElement, saved = null;
  // 15.12: одна почта на все продукты: msEmail (кабинет), почта «Вечера»
  try { saved = localStorage.getItem(KEY) || localStorage.getItem('msEmail') || localStorage.getItem('vecherEmail'); } catch (e) {}
  var st = document.createElement('style');
  st.textContent =
    'html.cgate,html.cgate body{background:#0D1A1E!important;overflow:hidden!important;height:100%}' +
    'html.cgate body>*:not(#cgate){display:none!important}' +
    '#cgate{position:fixed;inset:0;z-index:2147483000;color:#f2edf0;font-family:"PT Serif",Georgia,serif;font-style:normal;background:#0D1A1E;text-align:center}' +
    '#cgate *{box-sizing:border-box;font-style:normal}' +
    '#cgate .f{position:absolute;inset:18px;border:1px solid rgba(201,169,110,.45);pointer-events:none}' +
    '#cgate .f:after{content:"";position:absolute;inset:6px;border:1px solid rgba(201,169,110,.2)}' +
    '#cgate .in{position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);margin:0 auto;width:100%;max-width:440px;padding:0 40px}' +
    '#cgate .k{font-size:12px;letter-spacing:.32em;text-transform:uppercase;color:#c9a96e}' +
    '#cgate h1{font-weight:400;font-size:clamp(34px,9vw,48px);line-height:1.1;margin:22px 0 0;color:#f2edf0}' +
    '#cgate .r{width:56px;height:1px;background:#c9a96e;margin:24px auto;opacity:.8}' +
    '#cgate .l{font-size:15px;line-height:1.5;color:rgba(242,237,240,.8);margin:0 0 6px}' +
    '#cgate input{width:100%;background:transparent;border:0;border-bottom:1px solid rgba(201,169,110,.5);color:#f2edf0;font:inherit;font-size:18px;padding:12px 0;text-align:center;border-radius:0;outline:none}' +
    '#cgate input:focus{border-bottom-color:#c9a96e}' +
    '#cgate input::placeholder{color:rgba(242,237,240,.45)}' +
    '#cgate button,#cgate .b2{display:block;width:100%;margin-top:22px;padding:15px 0;border:1px solid #c9a96e;background:transparent;color:#f2edf0;font:inherit;font-size:13px;letter-spacing:.3em;text-transform:uppercase;cursor:pointer;text-align:center;text-decoration:none}' +
    '#cgate button:hover,#cgate .b2:hover{background:#c9a96e;color:#0D1A1E}' +
    '#cgate button:disabled{opacity:.5}' +
    '#cgate .m{min-height:3em;margin-top:14px;font-size:14px;line-height:1.5;color:rgba(242,237,240,.8)}' +
    '#cgate .m a{color:#c9a96e}';
  (document.head || d).appendChild(st);

  // Покупатель Lava приходит по ссылке из продукта: /guide/?lv=<токен>. Токен держим в sessionStorage и убираем из адреса.
  var LV = null;
  try {
    var q = new URLSearchParams(location.search), t = q.get('lv');
    if (t) { sessionStorage.setItem('colorLv', t); q.delete('lv'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); }
    LV = sessionStorage.getItem('colorLv');
  } catch (e) {}
  function ask(email){
    var b = { email: email }; if (LV && email !== saved) b.t = LV;
    return fetch('/api/access?do=color', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })
      .then(function(r){ return r.json(); })
      .then(function(r){ if (b.t && r.ok) { try { sessionStorage.removeItem('colorLv'); } catch (e) {} LV = null; } return r; });
  }
  function lock(){
    d.classList.add('cgate');
    function show(){
      if (document.getElementById('cgate')) return;
      var el = document.createElement('div'); el.id = 'cgate';
      el.innerHTML = '<div class="f"></div><div class="in"><div class="k">Мила Ушакова</div><h1>Система цветовых сочетаний</h1><div class="r"></div>' +
        '<form id="cgForm" novalidate><p class="l">Введите почту, с которой покупали Систему</p>' +
        '<input type="email" id="cgEmail" placeholder="Ваша почта" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false">' +
        '<button type="submit" id="cgBtn">Войти</button><p class="m" id="cgMsg" role="status"></p></form></div>';
      document.body.appendChild(el);
      var f = document.getElementById('cgForm'), inp = document.getElementById('cgEmail'), btn = document.getElementById('cgBtn'), msg = document.getElementById('cgMsg');
      if (saved) inp.value = saved;
      f.addEventListener('submit', function(e){
        e.preventDefault();
        var v = inp.value.trim(); if (!v) { msg.textContent = 'Введите почту.'; return; }
        btn.disabled = true; msg.textContent = 'Проверяем…';
        ask(v).then(function(r){
          btn.disabled = false;
          if (r.ok) { try { localStorage.setItem(KEY, r.email); localStorage.setItem('msEmail', r.email); } catch (e) {} el.remove(); d.classList.remove('cgate'); return; }
          msg.innerHTML = r.error === 'email' ? 'Проверьте, правильно ли написана почта.'
            : r.error === 'limit' ? 'Слишком много попыток. Попробуйте через час или напишите в <a href="' + CARE + '" target="_blank" rel="noopener">Службу заботы</a>.'
            : 'Этой почты нет среди покупателей Системы. Проверьте почту, с которой оплачивали, или напишите в <a href="' + CARE + '" target="_blank" rel="noopener">Службу заботы</a>.<a class="b2" href="' + SALE + '">Узнать о Системе</a>';
        }).catch(function(){ btn.disabled = false; msg.textContent = 'Нет связи. Попробуйте ещё раз.'; });
      });
    }
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  }

  window.colorLogout = function(){ try { localStorage.removeItem(KEY); } catch (e) {} location.reload(); };
  if (!saved) { lock(); return; }
  // Уже входили: Система открыта сразу, почта перепроверяется тихо. Нет связи — не запираем.
  ask(saved).then(function(r){
    if (r.ok) { try { localStorage.setItem(KEY, r.email); localStorage.setItem('msEmail', r.email); } catch (e) {} return; }
    if (r.error === 'limit') return;
    try { localStorage.removeItem(KEY); } catch (e) {}
    saved = null; lock();
  }).catch(function(){});
})();
