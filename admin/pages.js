// Whole pages of our own inside the admin: Drafts and Scheduled (scheduled.js), Visits and Photo statistics (stats.js) and Storage (storage.js).
// The address is #/collections/photos?page=<id>, so Decap stays on its photo list (hidden by the class "own"), and the back
// button and a reload work. Every page is a function in Studio.pages: async (box, tools) => void.
(function () {
  const S = window.Studio, el = S.el, HOME = '#/collections/photos';
  const MENU = [
    ['Drafts', [['drafts', 'Overview']]],
    ['Scheduled', [['scheduled', 'Overview']]],
    ['Visits', [['visits', 'Overview'], ['visits.photos', 'Viewed photos'], ['visits.month', 'Photo of the month'], ['visits.people', 'Visitors']]],
    ['Photo statistics', [['photos', 'Overview'], ['photos.time', 'Over time'], ['photos.subjects', 'Subjects and places'], ['photos.camera', 'Camera'], ['photos.shared', 'On other sites'], ['photos.missing', 'To complete']]],
    ['Storage', [['storage', 'Overview'], ['storage.smaller', 'Make smaller'], ['storage.files', 'Categories and files']]]
  ];
  S.pages = {};
  S.pref = (k, v) => { try { if (v === undefined) return localStorage.getItem('admin-stats-' + k); localStorage.setItem('admin-stats-' + k, v); } catch (e) {} return null; };
  S.many = (n, w) => n.toLocaleString('en') + ' ' + w + (n === 1 ? '' : 's');
  S.choice = (label, opts, val, set) => {
    const s = el('select', { ariaLabel: label, onchange: () => set(s.value) }, opts.map((o) => el('option', { value: o[0], textContent: o[1] })));
    s.value = val; return s;
  };
  S.openPhoto = (p) => window.openPhoto(p.stem);
  S.go = (id) => { location.hash = HOME + '?page=' + id; };

  // what was read from GitHub is kept for two minutes, so going from page to page is quick
  const kept = {};
  S.keep = (key, make) => {
    const k = kept[key];
    if (k && Date.now() - k.at < 120000) return k.val;
    const val = make(); kept[key] = { at: Date.now(), val: val };
    val.catch(() => { if (kept[key] && kept[key].val === val) delete kept[key]; });
    return val;
  };
  S.forget = () => Object.keys(kept).forEach((k) => delete kept[k]);

  const here = () => { const m = /^#\/collections\/photos\?page=([\w.]+)/.exec(location.hash); return m && S.pages[m[1]] ? m[1] : ''; };
  const groupOf = (id) => MENU.find((g) => g[1].some((p) => p[0] === id));
  const link = (p, id) => { const a = el('a', { href: HOME + '?page=' + p[0], textContent: p[1] }); if (p[0] === id) a.setAttribute('aria-current', 'page'); return a; };
  let drawn = '', run = 0;

  function menu(id) {
    const ul = document.querySelector('[class*="SidebarNavList"]');
    if (!ul) return;
    let nav = document.getElementById('nav-own');
    if (nav && nav.parentElement === ul.parentElement && nav.dataset.at === id) return;
    if (nav) nav.remove();
    nav = el('ul', { id: 'nav-own' }, MENU.map((g) => el('li', { className: groupOf(id) === g ? 'on' : '' }, [el('a', { href: HOME + '?page=' + g[1][0][0], textContent: g[0] }), g[1].length > 1 && el('ul', {}, g[1].map((p) => el('li', {}, link(p, id))))])));
    nav.querySelectorAll(':scope > li > a').forEach((a) => { a.dataset.icon = a.textContent; });
    nav.dataset.at = id;
    ul.after(nav);
  }
  async function draw(pg, id) {
    const me = ++run, g = groupOf(id), p = g[1].find((x) => x[0] === id), box = el('div'), side = el('div', { className: 'ml-row', style: 'margin:0' }), note = el('p', { className: 'pg-say' });
    note.setAttribute('role', 'status');
    const t = {
      say: (msg, bad) => { note.textContent = msg || ''; note.className = 'pg-say' + (bad ? ' bad' : ''); if (msg) note.scrollIntoView({ block: 'nearest' }); },
      side: (kids) => side.replaceChildren(...[].concat(kids)), on: () => me === run, again: (msg) => { S.forget(); if (me !== run) return; draw(pg, id).then(() => { const n = pg.querySelector('.pg-say'); if (msg && n) n.textContent = msg; }); }
    };
    pg.replaceChildren(el('nav', { className: 'pg-tabs', ariaLabel: g[0], hidden: g[1].length < 2 }, g[1].length > 1 ? g[1].map((x) => link(x, id)) : []),
      el('div', { className: 'pg-top' }, [el('h1', { textContent: p[1] === 'Overview' ? g[0] : p[1] }), side]), note, box);
    const now = pg.querySelector('.pg-tabs [aria-current]');
    if (now && now.parentElement.offsetParent) now.parentElement.scrollLeft = now.offsetLeft - 16;
    box.replaceChildren(el('p', { className: 'pg-wait', textContent: 'Loading…' }));
    try { const out = el('div'); await S.pages[id](out, t); if (t.on()) box.replaceChildren(out); } catch (e) { if (t.on()) { box.replaceChildren(); t.say(e.message, true); } }
  }
  function tick() {
    const id = S.token() ? here() : '';
    document.documentElement.classList.toggle('own', !!id);
    menu(id);
    let pg = document.getElementById('pg');
    if (!id) { if (pg) pg.remove(); drawn = ''; run++; return; }
    const home = document.querySelector('[class*="CollectionContainer"]');
    if (!home) return;
    if (!pg || pg.parentElement !== home) { if (pg) pg.remove(); pg = el('main', { id: 'pg' }); home.append(pg); drawn = ''; }
    if (drawn !== id) { if (drawn) window.scrollTo(0, 0); drawn = id; draw(pg, id); }
  }
  window.addEventListener('hashchange', tick);
  setInterval(tick, 400);
})();
