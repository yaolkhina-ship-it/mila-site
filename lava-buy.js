/* 15.12.2026: кнопки Lava на сайте → оплата через API сайта (api/lava-pay.js).
   Перехватываем клики по ссылкам app.lava.top/products/<id> для продуктов из MAP, спрашиваем почту и валюту,
   создаём счёт и отправляем на страницу оплаты Lava. После оплаты Lava вернёт в «Мои продукты» (/moi/?paid=1). */
(function(){
  if (window.__lavaBuy) return; window.__lavaBuy = 1;
  var MAP = { '7999e143-b412-4ca9-a18f-6aef972cc5ea': ['color', 'Система цветовых сочетаний'], 'ab157579-523f-4f1e-b33c-91f8b9a86658': ['vecher', 'Система цвета «Вечер»'] };
  var PRICE = { RUB: '1 990 ₽', EUR: '22,29 €', USD: '23,88 $' };
  var CARE = 'https://t.me/MilaUshakova_ClubBot?start=support';
  function ls(k, v){ try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  var css = '#lvb{position:fixed;inset:0;z-index:2147483600;background:rgba(10,10,10,.72);display:flex;align-items:center;justify-content:center;padding:20px;font-family:"PT Serif",Georgia,serif;font-style:normal}' +
    '#lvb *{box-sizing:border-box;font-style:normal}' +
    '#lvb .bx{position:relative;width:100%;max-width:420px;background:#F4F2EE;color:#111;padding:38px 30px 30px;text-align:center}' +
    '#lvb .x{position:absolute;top:10px;right:14px;border:0;background:none;font-size:26px;line-height:1;color:#777;cursor:pointer}' +
    '#lvb .k{font-size:11px;letter-spacing:.3em;text-transform:uppercase;color:#8a7a5c}' +
    '#lvb h3{font-weight:400;font-size:26px;line-height:1.2;margin:12px 0 4px}' +
    '#lvb .pr{font-size:17px;color:#555;margin:0 0 20px}' +
    '#lvb .cur{display:flex;gap:8px;justify-content:center;margin:0 0 18px}' +
    '#lvb .cur button{flex:1;padding:10px 0;border:1px solid #c9bfae;background:transparent;font:inherit;font-size:15px;color:#111;cursor:pointer}' +
    '#lvb .cur button.on{border-color:#111;background:#111;color:#F4F2EE}' +
    '#lvb input{width:100%;border:0;border-bottom:1px solid #111;background:transparent;font:inherit;font-size:18px;padding:10px 0;text-align:center;border-radius:0;outline:none;color:#111}' +
    '#lvb .go{display:block;width:100%;margin-top:20px;padding:15px 0;border:1px solid #111;background:#111;color:#F4F2EE;font:inherit;font-size:12px;letter-spacing:.26em;text-transform:uppercase;cursor:pointer}' +
    '#lvb .go:disabled{opacity:.5}' +
    '#lvb .n{font-size:13px;line-height:1.5;color:#666;margin:14px 0 0;min-height:1.5em}' +
    '#lvb .n a{color:#8a6d3b}';
  function open(prod, name, href){
    if (document.getElementById('lvb')) return;
    if (!document.getElementById('lvbcss')) { var st = document.createElement('style'); st.id = 'lvbcss'; st.textContent = css; document.head.appendChild(st); }
    var cur = 'RUB', el = document.createElement('div'); el.id = 'lvb';
    el.innerHTML = '<form class="bx" novalidate><button type="button" class="x" aria-label="Закрыть">×</button><div class="k">Мила Ушакова</div><h3></h3><p class="pr"></p>' +
      '<div class="cur"><button type="button" data-c="RUB" class="on">₽</button><button type="button" data-c="EUR">€</button><button type="button" data-c="USD">$</button></div>' +
      '<input type="email" placeholder="Ваша почта" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false">' +
      '<button type="submit" class="go">Перейти к оплате</button><p class="n">На эту почту откроется доступ.</p></form>';
    document.body.appendChild(el);
    var f = el.querySelector('form'), inp = el.querySelector('input'), go = el.querySelector('.go'), n = el.querySelector('.n'), pr = el.querySelector('.pr');
    el.querySelector('h3').textContent = name; pr.textContent = PRICE[cur];
    inp.value = ls('msEmail') || ls('colorEmail') || ls('vecherEmail') || '';
    function close(){ el.remove(); }
    el.querySelector('.x').onclick = close;
    el.addEventListener('click', function(e){ if (e.target === el) close(); });
    el.querySelectorAll('.cur button').forEach(function(b){ b.onclick = function(){ cur = b.dataset.c; pr.textContent = PRICE[cur]; el.querySelectorAll('.cur button').forEach(function(x){ x.classList.toggle('on', x === b); }); }; });
    f.addEventListener('submit', function(e){
      e.preventDefault();
      var v = inp.value.trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { n.textContent = 'Проверьте, правильно ли написана почта.'; return; }
      go.disabled = true; n.textContent = 'Готовим оплату…';
      fetch('/api/access?do=lava-create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ product: prod, email: v, currency: cur }) })
        .then(function(r){ return r.json(); })
        .then(function(r){
          if (r.ok && r.paymentUrl) { ls('lavaInvoice', r.id); ls('msEmail', v.toLowerCase()); location.href = r.paymentUrl; return; }
          // Оплата через сайт не настроена или Lava не ответила: старая прямая ссылка Lava
          if (r.error === 'not-configured' || r.error === 'lava') { location.href = href; return; }
          go.disabled = false;
          n.innerHTML = r.error === 'email' ? 'Проверьте, правильно ли написана почта.' : r.error === 'limit' ? 'Слишком много попыток. Попробуйте через час.' : 'Не получилось открыть оплату. Попробуйте ещё раз или напишите в <a href="' + CARE + '" target="_blank" rel="noopener">Службу заботы</a>.';
        }, function(){ location.href = href; });
    });
    setTimeout(function(){ if (!inp.value) inp.focus(); }, 50);
  }
  // 15.12: купленное открывается сразу. Почта с этого устройства (одна на все продукты) → /api/access?do=moi
  var PF = { '5qdfibt': 'vecher' }, OPEN = { color: '/guide', vecher: '/vecher/app/' }, KEYS = { color: 'colorEmail', vecher: 'vecherEmail' };
  var owned = {}, mail = ls('msEmail') || ls('colorEmail') || ls('vecherEmail');
  function prodOf(a){
    var m = a.href.match(/lava\.top\/products\/([0-9a-f-]{36})/i); if (m && MAP[m[1].toLowerCase()]) return { p: MAP[m[1].toLowerCase()], lava: true };
    m = a.href.match(/payform\.ru\/([A-Za-z0-9]+)/); if (m && PF[m[1]]) return { p: [PF[m[1]]], lava: false };
    return null;
  }
  function mark(){
    if (!owned.color && !owned.vecher) return;
    document.querySelectorAll('a[href*="lava.top/products/"],a[href*="payform.ru/"]').forEach(function(a){
      var x = prodOf(a); if (!x || !owned[x.p[0]]) return;
      if (/купить|приобрести|оплатить|хочу|оформить|получить доступ/i.test(a.textContent) && !a.children.length) a.textContent = 'Открыть';
    });
  }
  if (mail) {
    var c = null; try { c = JSON.parse(sessionStorage.getItem('msOwned') || 'null'); } catch (e) {}
    if (c && c.e === mail) { owned = c.o; mark(); }
    else fetch('/api/access?do=moi', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: mail }) })
      .then(function(r){ return r.json(); })
      .then(function(r){
        if (!r.ok) return;
        owned = { color: r.products.color.owned, vecher: r.products.vecher.owned };
        try { sessionStorage.setItem('msOwned', JSON.stringify({ e: mail, o: owned })); } catch (e) {}
        mark();
      }).catch(function(){});
    document.addEventListener('DOMContentLoaded', mark); setTimeout(mark, 1500); setTimeout(mark, 4000);
  }
  document.addEventListener('click', function(e){
    var a = e.target.closest && e.target.closest('a[href*="lava.top/products/"],a[href*="payform.ru/"]'); if (!a) return;
    var x = prodOf(a); if (!x) return;
    if (owned[x.p[0]]) { e.preventDefault(); e.stopPropagation(); ls(KEYS[x.p[0]], mail); location.href = OPEN[x.p[0]]; return; }
    if (!x.lava) return;
    e.preventDefault(); e.stopPropagation(); open(x.p[0], x.p[1], a.href);
  }, true);
})();
