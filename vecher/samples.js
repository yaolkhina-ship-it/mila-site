// 19.12: блок «Палитры и образы» сразу после обложки: три примера из приложения (p22, p13, m01), без ссылок на магазины.
// Бандл без исходника, поэтому вставка скриптом, как fragment.js.
(function () {
  var S = [
    { id: 'green', tone: 'Зелёный', who: 'Женский образ', sw: ['#030303', '#11261E', '#31240B', '#203A2F', '#335246'],
      pal: 'Изумрудные туфли на бархатной подушке',
      dots: [[22, 25], [50, 52], [77, 22], [13, 57], [20, 78]],
      items: ['Шарф из искусственного меха', 'Атласный топ с баской', 'Бархатные брюки', 'Браслет с тигровым глазом', 'Туфли-лодочки'] },
    { id: 'orange', tone: 'Оранжевый', who: 'Женский образ', sw: ['#170B05', '#3C1307', '#561F08', '#8E3D10', '#CB621D'],
      pal: 'Складки оранжевого бархата',
      dots: [[28, 15], [60, 35], [18, 55], [86, 13], [78, 72], [50, 88]],
      items: ['Меховой снуд', 'Пиджак с бархатными лацканами', 'Прямые брюки с бархатом', 'Серьги из смолы', 'Клатч из рафии', 'Бархатные слиперы'] },
    { id: 'blue', tone: 'Синий', who: 'Мужской образ', sw: ['#141526', '#E6E5EB', '#714224', '#6B6B6E', '#0B0B0C'],
      pal: 'Бокал виски в синем дыму',
      dots: [[28, 36], [63, 22], [78, 62], [40, 63], [44, 82]],
      items: ['Шерстяной пиджак', 'Рубашка с манишкой', 'Вельветовые брюки', 'Серебряные запонки', 'Дерби из натуральной кожи'] }
  ];
  function card(s) {
    return '<li class="vs-card"><figure class="vs-pal"><img src="./samples/' + s.id + '-pal.jpg" alt="' + s.pal + '" decoding="async">' +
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
    '<a class="btn vf-btn btn-cur" href="#buy">' + (Date.now() >= Date.parse('2027-01-01T00:00:00+03:00') ? 'Продажи закрыты' : 'Приобрести за 1&nbsp;990&nbsp;₽<small>Оплата любой картой мира</small>') + '</a></div>';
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
