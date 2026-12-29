// The world map on the Locations page. Places that lie close together are one number; a click goes nearer and takes them apart,
// a click on a single place opens its page. The cards under the map follow what is in view.
(function () {
  var box = document.getElementById('map');
  if (!box) return;
  var W = 7200, H = 4150, NEAR = 260;  // map units: 20 = one degree; NEAR = the smallest width in view
  var places = JSON.parse(box.querySelector('script').textContent).map(function (r) { return { s: r[0], name: r[1], land: r[2], x: r[3], y: r[4], n: r[5] }; });
  var still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  var cards = [].slice.call(document.querySelectorAll('.card[data-s]')), sub = document.querySelector('.sub'), all = sub.textContent;
  var el = function (tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  var button = function (label, sign, run) { var b = el('button', '', sign); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.onclick = run; return b; };
  var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('preserveAspectRatio', 'none');  // the view always has the shape of the box
  var pins = el('div', 'pins'), tools = el('div', 'maptools'), pick = el('select');
  var view, goal, timer = 0, chosen = '';

  var ratio = function () { return box.clientWidth / box.clientHeight; };
  var widest = function () { return Math.min(W, H * ratio()); };
  // the whole world where it fits; on a tall screen the part with the photos
  var start = function () { var w = widest(), v = around(places, 1); return clamp({ x: w < W ? v.x : W / 2, y: H / 2, w: w }); };
  function clamp(v) {
    var w = Math.max(NEAR, Math.min(widest(), v.w)), h = w / ratio();
    return { w: w, x: Math.max(w / 2, Math.min(W - w / 2, v.x)), y: Math.max(h / 2, Math.min(H - h / 2, v.y)) };
  }
  function around(l, pad) {
    var xs = l.map(function (p) { return p.x; }), ys = l.map(function (p) { return p.y; });
    var a = Math.min.apply(0, xs), b = Math.max.apply(0, xs), c = Math.min.apply(0, ys), d = Math.max.apply(0, ys);
    return { x: (a + b) / 2, y: (c + d) / 2, w: Math.max(b - a, (d - c) * ratio()) * pad };
  }
  function draw() {
    var h = view.w / ratio();
    svg.setAttribute('viewBox', [view.x - view.w / 2, view.y - h / 2, view.w, h].join(' '));
    var k = box.clientWidth / view.w;
    [].forEach.call(pins.children, function (p) { p.style.transform = 'translate(' + ((p.at.x - view.x) * k + box.clientWidth / 2) + 'px,' + ((p.at.y - view.y) * k + box.clientHeight / 2) + 'px)'; });
  }
  function groups(v) {  // places that would touch each other on the screen become one
    var k = box.clientWidth / v.w, l = places.map(function (p) { return { x: p.x, y: p.y, n: p.n, of: [p] }; });
    for (var again = true; again;) {
      again = false;
      for (var i = 0; i < l.length && !again; i++) for (var j = i + 1; j < l.length && !again; j++) {
        var a = l[i], b = l[j];
        if (Math.abs(a.x - b.x) * k < 58 && Math.abs(a.y - b.y) * k < 54) {
          var n = a.n + b.n;
          l.splice(j, 1); l[i] = { x: (a.x * a.n + b.x * b.n) / n, y: (a.y * a.n + b.y * b.n) / n, n: n, of: a.of.concat(b.of) };
          again = true;
        }
      }
    }
    return l;
  }
  var country = function (p) { return p.name.split(',').pop().trim(); };
  function names(g) {
    if (g.of.length === 1) return g.of[0].name.split(',')[0];
    // a whole country is called by its name, a part of it by its largest place: "Isfahan +2"
    var c = country(g.of[0]), same = g.of.every(function (p) { return country(p) === c; });
    if (same && g.of.length === places.filter(function (p) { return country(p) === c; }).length) return c;
    return g.of.slice().sort(function (a, b) { return b.n - a.n; })[0].name.split(',')[0] + ' +' + (g.of.length - 1);
  }
  function mark() {
    var l = groups(goal), had = document.activeElement && pins.contains(document.activeElement);
    pins.replaceChildren.apply(pins, l.map(function (g) {
      var one = g.of.length === 1, p = el(one ? 'a' : 'button', 'pin' + (one && g.of[0].s === chosen ? ' on' : '')), t = names(g);
      var dot = el('b', '', String(g.n)), size = Math.min(56, 28 + Math.sqrt(g.n) * 3);
      dot.style.width = dot.style.height = size + 'px';
      p.at = g;
      if (Math.abs(g.x - goal.x) > goal.w / 2 || Math.abs(g.y - goal.y) > goal.w / ratio() / 2) p.tabIndex = -1;  // outside the frame
      p.append(dot, el('span', '', t));
      p.setAttribute('aria-label', (one ? g.of[0].name : (t || 'Area') + ', ' + g.of.length + ' places') + ': ' + g.n + (g.n === 1 ? ' photo' : ' photos'));
      if (one) p.href = '../location/' + g.of[0].s + '/';
      else { p.type = 'button'; p.onclick = function () { nearer(g); }; }
      return p;
    }));
    if (had) box.focus({ preventScroll: true });
    var h = goal.w / ratio(), whole = goal.w >= widest() - 1;
    var seen = places.filter(function (p) { return Math.abs(p.x - goal.x) <= goal.w / 2 && Math.abs(p.y - goal.y) <= h / 2; }).map(function (p) { return p.s; });
    var shown = 0;
    cards.forEach(function (c) { var on = chosen ? c.dataset.s === chosen : whole || seen.indexOf(c.dataset.s) >= 0; c.hidden = !on; shown += on; });
    sub.textContent = shown === cards.length ? all : shown + ' of ' + all;
    back.hidden = whole; plus.disabled = goal.w <= NEAR + 1; minus.disabled = whole;
  }
  function go(v, quick) {
    goal = clamp(v);
    cancelAnimationFrame(timer);
    mark();
    if (quick || still || !view) { view = goal; draw(); return; }
    var from = view, t0 = performance.now(), ms = 520;
    (function step(now) {
      var t = Math.max(0, Math.min(1, (now - t0) / ms)), e = 1 - Math.pow(1 - t, 3), w = from.w * Math.pow(goal.w / from.w, e);
      var f = Math.abs(goal.w - from.w) < 1 ? e : (from.w - w) / (from.w - goal.w);  // the middle moves as fast as the width changes
      view = { w: w, x: from.x + (goal.x - from.x) * f, y: from.y + (goal.y - from.y) * f };
      draw();
      if (t < 1) timer = requestAnimationFrame(step);
    })(t0);
  }
  function nearer(g) {
    chosen = pick.value = '';
    var v = around(g.of, 1.7);
    if (goal.w <= NEAR + 1 || v.w === 0) {  // the same spot: show them next to each other
      g.of.forEach(function (p, i) { var a = i / g.of.length * 6.283; p.x += Math.cos(a) * NEAR / 7; p.y += Math.sin(a) * NEAR / 7; });
      v = { x: g.x, y: g.y, w: NEAR };
    }
    go({ x: v.x, y: v.y, w: Math.min(v.w, goal.w * .7) });
  }
  var by = function (f) { chosen = pick.value = ''; go({ x: goal.x, y: goal.y, w: goal.w * f }); };
  var home = function () { chosen = pick.value = ''; go(start()); };
  var plus = button('Nearer', '+', function () { by(.5); }), minus = button('Further', '−', function () { by(2); }), back = button('Whole world', 'World', home);

  pick.setAttribute('aria-label', 'Choose a place');
  pick.append(new Option('All places', ''));
  var lands = {};
  places.forEach(function (p) { (lands[country(p)] = lands[country(p)] || []).push(p); });
  Object.keys(lands).sort().forEach(function (c) {
    var g = el('optgroup'); g.label = c;
    lands[c].forEach(function (p) { g.append(new Option(p.name.split(',')[0] + ' (' + p.n + ')', p.s)); });
    pick.append(g);
  });
  pick.onchange = function () {
    chosen = pick.value;
    var p = places.filter(function (x) { return x.s === chosen; })[0];
    if (p) go({ x: p.x, y: p.y, w: 420 }); else home();
  };

  // drag to look around; a page is still scrolled with a finger moving up or down
  var hold = null;
  box.addEventListener('pointerdown', function (e) { if (e.button || e.target.closest('.maptools,.pin')) return; hold = { x: e.clientX, y: e.clientY, v: goal }; box.setPointerCapture(e.pointerId); });
  box.addEventListener('pointermove', function (e) {
    if (!hold) return;
    var k = hold.v.w / box.clientWidth, v = clamp({ x: hold.v.x - (e.clientX - hold.x) * k, y: hold.v.y - (e.clientY - hold.y) * k, w: hold.v.w });
    cancelAnimationFrame(timer); view = goal = v; draw(); box.classList.add('drag');
  });
  ['pointerup', 'pointercancel'].forEach(function (n) { box.addEventListener(n, function () { if (hold && box.classList.contains('drag')) { chosen = pick.value = ''; mark(); draw(); } hold = null; box.classList.remove('drag'); }); });
  box.addEventListener('dblclick', function (e) { if (!e.target.closest('.maptools,.pin')) by(.5); });
  box.addEventListener('keydown', function (e) {
    var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (e.target.closest('select')) return;
    if (e.key === 'Escape') home(); else if (e.key === '+' || e.key === '=') by(.5); else if (e.key === '-') by(2);
    else if (d && e.target === box) { e.preventDefault(); go({ x: goal.x + d[0] * goal.w / 5, y: goal.y + d[1] * goal.w / 5, w: goal.w }); }
  });

  fetch(document.documentElement.dataset.root + 'assets/world.json').then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (w) {
    H = w.h;
    var mine = {}; places.forEach(function (p) { mine[p.land] = 1; });
    ['', 'mine'].forEach(function (cls) {
      var p = document.createElementNS(NS, 'path');
      p.setAttribute('d', Object.keys(w.land).filter(function (c) { return !!mine[c] === !!cls; }).map(function (c) { return w.land[c]; }).join(''));
      if (cls) p.setAttribute('class', cls);
      svg.append(p);
    });
    tools.append(pick, back, plus, minus);
    box.tabIndex = 0; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Map of the locations');
    box.append(svg, pins, tools);
    box.hidden = false; document.querySelector('.mapby').hidden = false;
    go(start(), true);
    var width = box.clientWidth;
    addEventListener('resize', function () { if (box.clientWidth !== width) { width = box.clientWidth; go(goal.w >= widest() * .95 ? start() : goal, true); } });
  }).catch(function () {});  // no map: the cards under it are still there
})();
