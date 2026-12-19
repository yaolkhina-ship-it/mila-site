// 19.12: ролик из приложения внутри телефона в блоке «Как устроена система» (бандл без исходника, вставка скриптом).
// Загружается и играет, только когда телефон на экране; без звука, по кругу. Касание: пауза и продолжение.
(function () {
  function place() {
    if (document.getElementById('vphone')) return true;
    var box = document.querySelector('#preview .dark-scope > div');
    if (!box) return false;
    var v = document.createElement('video');
    v.id = 'vphone'; v.src = './samples/phone.mp4?v=2'; v.poster = './samples/phone.jpg';
    v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'none';
    v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
    v.setAttribute('aria-label', 'Как работает «Вечер»: палитра переворачивается в готовый образ, касание вещи открывает её в магазине');
    v.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:2;cursor:pointer;background:#100C09';
    box.appendChild(v);
    var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches, stopped = still;
    function play() { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
    v.addEventListener('click', function () { if (v.paused) { stopped = false; play(); } else { stopped = true; v.pause(); } });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        var on = es[es.length - 1].isIntersecting;
        if (on && !stopped) play(); else if (!on) v.pause();
      }, { threshold: 0.25 }).observe(v);
    } else if (!still) play();
    return true;
  }
  if (place()) return;
  var mo = new MutationObserver(function () { if (place()) mo.disconnect(); });
  mo.observe(document.documentElement, { childList: true, subtree: true });
})();
