// 14.12: блок «Фрагмент лекции о винтаже» сразу после «Что внутри». Бандл без исходника, поэтому вставка скриптом.
(function () {
  var html =
    '<div class="vf-in">' +
    '<p class="vf-eye"><span></span>Фрагмент лекции</p>' +
    '<h2 class="vf-h font-serif-display">Винтаж</h2>' +
    '<p class="vf-lead">Винтаж не про старые вещи. Винтаж про вещи с историей.</p>' +
    '<div class="vf-video"><video controls playsinline preload="none" poster="./evening/vintage-fragment.jpg">' +
    '<source src="./evening/vintage-fragment.mp4" type="video/mp4"></video></div>' +
    '<p class="vf-text">Отрывок из моей лекции о винтаже. Целиком она находится внутри «Вечера»: как ориентироваться в эпохах, как понять ценность украшений, часов и аксессуаров, как выбирать их онлайн и вплетать в собственный стиль.</p>' +
    '<a class="btn vf-btn btn-cur" href="#buy">' + (Date.now() >= Date.parse('2027-01-01T00:00:00+03:00') ? 'Продажи закрыты' : 'Приобрести за 1&nbsp;990&nbsp;₽<small>Оплата любой картой мира</small>') + '</a>' +
    '</div>';
  function place() {
    if (document.getElementById('vintage')) return true;
    var h = Array.prototype.find.call(document.querySelectorAll('h2'), function (e) { return e.textContent.trim() === 'Что внутри'; });
    var sec = h && h.closest('section');
    if (!sec) return false;
    var s = document.createElement('section');
    s.id = 'vintage'; s.className = 'vf snap-screen'; s.innerHTML = html;
    sec.parentNode.insertBefore(s, sec.nextSibling);
    s.querySelector('.vf-btn').addEventListener('click', function (ev) {
      var b = document.getElementById('buy');
      if (b) { ev.preventDefault(); b.scrollIntoView({ behavior: 'smooth' }); }
    });
    return true;
  }
  if (place()) return;
  var mo = new MutationObserver(function () { if (place()) mo.disconnect(); });
  mo.observe(document.documentElement, { childList: true, subtree: true });
})();
