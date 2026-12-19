// 19.12: блок «Палитры и образы» сразу после обложки: три примера из приложения, которые уже выходили в постах (p05, p03, m01), без ссылок на магазины.
// Бандл без исходника, поэтому вставка скриптом, как fragment.js.
(function () {
  var S = [
    { id: 'emerald', tone: 'Зелёный', who: 'Женский образ', sw: ['#080A0C', '#0D2123', '#984C38', '#81745A', '#E2DCCD'],
      pal: 'Вышивка камнями и металлической нитью на зелёном бархате',
      dots: [[35, 26], [48, 66], [72, 12], [79, 56], [22, 89]],
      items: ['Бархатный бюстье', 'Джинсы клёш', 'Серьги с бирюзой', 'Сумка из бисера', 'Белые туфли'] },
    { id: 'wine', tone: 'Винный', who: 'Женский образ', sw: ['#040104', '#3C0D16', '#897167', '#AD535E', '#D6CCC2'], pos: '50% 30%',
      pal: 'Портрет в комнате с винными стенами',
      dots: [[30, 34], [65, 22], [80, 64], [49, 68], [44, 89]],
      items: ['Пальто с мехом', 'Топ с пайетками', 'Бархатные палаццо', 'Носки с цветами', 'Бархатные босоножки'] },
    { id: 'blue', tone: 'Синий', who: 'Мужской образ', sw: ['#141526', '#E6E5EB', '#714224', '#6B6B6E', '#0B0B0C'],
      pal: 'Бокал виски в синем дыму',
      dots: [[28, 36], [63, 22], [78, 62], [40, 63], [44, 82]],
      items: ['Шерстяной пиджак', 'Рубашка с манишкой', 'Вельветовые брюки', 'Серебряные запонки', 'Дерби из натуральной кожи'] }
  ];
  function card(s) {
    return '<li class="vs-card"><figure class="vs-pal"><img src="./samples/' + s.id + '-pal.jpg"' + (s.pos ? ' style="object-position:' + s.pos + '"' : '') + ' alt="' + s.pal + '" decoding="async">' +
      '<figcaption><b>' + s.tone + '</b><span>' + s.who + '</span></figcaption></figure>' +
      '<div class="vs-sw" aria-hidden="true">' + s.sw.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join('') + '</div>' +
      '<div class="vs-look"><img src="./samples/' + s.id + '-look.jpg" alt="' + s.who + ': ' + s.items.join(', ').toLowerCase() + '" loading="lazy" decoding="async" width="900" height="1125">' +
      s.dots.map(function (d) { return '<i class="vs-dot" style="left:' + d[0] + '%;top:' + d[1] + '%"></i>'; }).join('') + '</div>' +
      '<p class="vs-items">' + s.items.join(' · ') + '</p></li>';
  }
  var html = '<div class="vs-in"><p class="vf-eye"><span></span>Примеры из системы</p>' +
    '<h2 class="vf-h font-serif-display">Палитры и образы</h2>' +
    '<p class="vf-lead">Сначала палитра, затем готовый образ в этих оттенках.</p>' +
    '<ul class="vs-row" tabindex="0" aria-label="Примеры палитр и образов">' + S.map(card).join('') + '</ul>' +
    '<p class="vs-note">Внутри «Вечера» 28 образов: 21 женский и 7 мужских. У вещей стоят точки со ссылками на магазины.</p>' +
    '<a class="btn vf-btn btn-cur" href="#buy">' + 'Приобрести за 1&nbsp;990&nbsp;₽<small>Оплата любой картой мира</small>' + '</a></div>';
  function place() {
    if (document.getElementById('samples')) return true;
    var first = document.getElementById('evening');
    if (!first) return false;
    var s = document.createElement('section');
    s.id = 'samples'; s.className = 'vf vs'; s.innerHTML = html;
    first.parentNode.insertBefore(s, first);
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
