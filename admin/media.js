// The media library of the admin (replaces Decap's own one) and the list of places for the Location field.
// Both talk to GitHub directly with the login Decap already has. Needs exif.js.
(function () {
  const PHOTOS = 'content/photos', PLACES = 'content/locations.json', MAX = 50e6;
  const OK_TYPES = /\.(jpe?g|png|webp|tiff?)$/i;

  // ---------------------------------------------------------------- GitHub
  const conf = fetch('config.yml').then((r) => r.text()).then((t) => {
    const g = (k) => (new RegExp('^  ' + k + ':\\s*(\\S+)', 'm').exec(t) || [])[1];
    const root = (g('api_root') || 'https://api.github.com') + '/repos/', owner = g('repo').split('/')[0];
    return { api: root + g('repo'), site: root + owner + '/' + owner + '.github.io', branch: g('branch') || 'main', login: g('base_url') };
  });
  function token() { try { return JSON.parse(localStorage.getItem('decap-cms-user')).token; } catch (e) { return ''; } }
  function fail(status) {
    const e = new Error(status === 401 ? 'Your login has expired. Log out and in again.' : status === 0 ? 'No connection to GitHub.' : 'GitHub answered with error ' + status + '.');
    e.status = status; return e;
  }
  async function gh(path, opt) {
    const c = await conf; opt = opt || {};
    let r;
    try {
      r = await fetch((opt.site ? c.site : c.api) + path, {
        method: opt.method || 'GET', cache: 'no-store',
        headers: { Authorization: 'token ' + token(), Accept: opt.raw ? 'application/vnd.github.raw' : 'application/vnd.github+json' },
        body: opt.body ? JSON.stringify(opt.body) : undefined
      });
    } catch (e) { throw fail(0); }
    if (!r.ok) throw fail(r.status);
    return opt.raw ? r.text() : r.json();
  }
  const headSha = async () => (await gh('/git/ref/heads/' + (await conf).branch)).object.sha;
  const list = (head, dir) => gh('/git/trees/' + head + ':' + dir).then((t) => t.tree.filter((x) => x.type === 'blob'), (e) => { if (e.status === 404) return []; throw e; });
  const texts = {};  // blob sha -> text (the content of a sha never changes)
  const text = async (sha) => texts[sha] || (texts[sha] = await gh('/git/blobs/' + sha, { raw: true }));
  async function fileText(head, path) {
    const i = path.lastIndexOf('/'), f = (await list(head, path.slice(0, i))).find((x) => x.path === path.slice(i + 1));
    return f ? text(f.sha) : null;
  }
  // One commit. make(head) returns the changes against that commit: [{path, sha}] (sha null = delete) or [{path, content}].
  // When somebody else (the form, the Telegram step) committed in between, it starts again from the newest version.
  async function commit(message, make) {
    for (let n = 0; ; n++) {
      const head = await headSha(), changes = await make(head);
      if (!changes.length) return head;
      const root = (await gh('/git/commits/' + head)).tree.sha;
      const tree = await gh('/git/trees', { method: 'POST', body: { base_tree: root, tree: changes.map((c) => Object.assign({ mode: '100644', type: 'blob' }, c)) } });
      const made = await gh('/git/commits', { method: 'POST', body: { message: message, tree: tree.sha, parents: [head] } });
      try {
        await gh('/git/refs/heads/' + (await conf).branch, { method: 'PATCH', body: { sha: made.sha } });
        return made.sha;
      } catch (e) {
        if (n >= 3 || (e.status !== 422 && e.status !== 409)) throw e;
        await new Promise((r) => setTimeout(r, 600));
      }
    }
  }
  function xhr(method, url, opt) {  // like gh(), with progress
    return new Promise((res, rej) => {
      const x = new XMLHttpRequest();
      x.open(method, url);
      x.setRequestHeader('Authorization', 'token ' + token());
      if (opt.blob) { x.responseType = 'blob'; x.setRequestHeader('Accept', 'application/vnd.github.raw'); }
      if (opt.up) x.upload.onprogress = (e) => opt.up(e.loaded / e.total);
      if (opt.down) x.onprogress = (e) => opt.down(e.loaded);
      x.onload = () => (x.status < 300 ? res(opt.blob ? x.response : JSON.parse(x.responseText)) : rej(fail(x.status)));
      x.onerror = () => rej(fail(0));
      x.onabort = () => rej(Object.assign(new Error('Cancelled'), { cancelled: true }));
      if (opt.keep) opt.keep(x);
      x.send(opt.body || null);
    });
  }
  async function asJson(blob) {  // the way GitHub sends and takes a file
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('The file cannot be read.')); r.readAsDataURL(blob); });
    return new Blob(['{"encoding":"base64","content":"', url.slice(url.indexOf(',') + 1), '"}'], { type: 'application/json' });
  }
  async function uploadBlob(blob, progress, keep) {
    const body = await asJson(blob);
    const sha = (await xhr('POST', (await conf).api + '/git/blobs', { body: body, up: progress, keep: keep })).sha;
    local[sha] = blob;
    return sha;
  }
  async function shaOf(blob) {  // the name git gives to this content: the same photo is found again under any file name
    const h = new TextEncoder().encode('blob ' + blob.size + '\0'), b = new Uint8Array(h.length + blob.size);
    b.set(h); b.set(new Uint8Array(await blob.arrayBuffer()), h.length);
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', b)), (x) => x.toString(16).padStart(2, '0')).join('');
  }
  const local = {};  // sha -> file: what this page uploaded or downloaded is not downloaded again
  async function original(f, progress) {
    return local[f.sha] || (local[f.sha] = await xhr('GET', (await conf).api + '/git/blobs/' + f.sha, { blob: true, down: progress }));
  }
  // the photo form asks GitHub for the picture as well: give it the copy that is already here
  const net = window.fetch;
  window.fetch = function (u) {
    const m = /\/git\/blobs\/([0-9a-f]{40})/.exec(typeof u === 'string' ? u : (u && u.url) || '');
    return m && local[m[1]] ? asJson(local[m[1]]).then((b) => new Response(b)) : net.apply(this, arguments);
  };

  // ------------------------------------------------- one-line values in a photo's .yml
  function block(t, key) {
    const m = new RegExp('^' + key + ':[ \\t]*(.*)$', 'm').exec(t);
    if (!m) return null;
    let end = t.indexOf('\n', m.index); end = end < 0 ? t.length : end + 1;
    const more = /^(?:[ \t]+.*(?:\n|$)|[ \t\r]*\n)*/.exec(t.slice(end))[0];
    return { start: m.index, end: end + more.length, first: m[1].trim(), more: more };
  }
  const fold = (s) => s.replace(/\\\r?\n[ \t]*/g, '').replace(/[ \t]*\r?\n[ \t\r\n]*/g, (x) => { const n = x.split('\n').length - 1; return n > 1 ? '\n'.repeat(n - 1) : ' '; });
  function yget(t, key) {
    const b = block(t, key);
    if (!b) return '';
    if (/^[|>]/.test(b.first)) {
      const s = b.more.replace(/\r/g, '').replace(/\n+$/, ''), pad = (/^[ \t]+/.exec(s) || [''])[0];
      const x = s.split('\n').map((l) => (l.indexOf(pad) === 0 ? l.slice(pad.length) : l.trim())).join('\n');
      return b.first[0] === '>' ? fold(x) : x;
    }
    const s = fold((b.first + '\n' + b.more).replace(/\s+$/, ''));
    let m;
    if (s[0] === '"' && (m = /^"((?:[^"\\]|\\[\s\S])*)"/.exec(s))) {
      return m[1].replace(/\\(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8})|([\s\S]))/g, (_, x, u, U, c) => (c ? ({ n: '\n', t: '\t', r: '\r', 0: '\0', _: ' ' }[c] || c) : String.fromCodePoint(parseInt(x || u || U, 16))));
    }
    if (s[0] === "'" && (m = /^'((?:[^']|'')*)'/.exec(s))) return m[1].replace(/''/g, "'");
    const p = s.replace(/(^|\s)#.*$/, '').trim();
    return /^(null|~)$/i.test(p) ? '' : p;
  }
  function yset(t, key, val) {
    const b = block(t, key), line = val ? key + ': ' + JSON.stringify(val) + '\n' : '';
    if (b) return t.slice(0, b.start) + line + t.slice(b.end);
    return t.replace(/\n*$/, '\n') + line;
  }

  const unquote = (v) => yget('x: ' + v, 'x');
  function ylist(t, key) {  // tags: [a, b]  or one per line
    const b = block(t, key);
    if (!b) return [];
    if (b.first[0] === '[') return b.first.replace(/^\[|\].*$/g, '').split(',').map((x) => unquote(x.trim())).filter(Boolean);
    const out = [], rows = t.slice(b.start).split('\n').slice(1);
    for (const r of rows) { const m = /^\s*- (.*)$/.exec(r); if (m) out.push(unquote(m[1].trim())); else if (r.trim()) break; }
    return out.filter(Boolean);
  }
  function ymap(t, key) {  // one level of "name: value" lines
    const b = block(t, key), out = {};
    if (!b) return out;
    const s = b.more.replace(/^  /gm, '').replace(/^["'](\w+)["']:/gm, '$1:');
    (s.match(/^\w+(?=:)/gm) || []).forEach((k) => { const v = yget(s, k); if (v) out[k] = v; });
    return out;
  }

  // ---------------------------------------------------------------- what is there
  const base = (p) => p.slice(p.lastIndexOf('/') + 1);
  const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  let files = [], photos = [], thumbs = {};
  const fresh = [];  // names uploaded since the page was opened: shown first
  const toFiles = (l) => l.filter((f) => OK_TYPES.test(f.path)).map((f) => ({ name: f.path, sha: f.sha, size: f.size }));
  async function loadPhotoList(head) {
    const l = (await list(head, PHOTOS)).filter((f) => /\.ya?ml$/.test(f.path));
    photos = await Promise.all(l.map(async (f) => {
      const t = await text(f.sha), stem = f.path.replace(/\.ya?ml$/, '');
      return {
        stem: stem, path: PHOTOS + '/' + f.path, image: base(yget(t, 'image')), category: yget(t, 'category'), title: yget(t, 'title') || stem, alt: yget(t, 'alt'),
        location: yget(t, 'location'), slug: slugify(yget(t, 'slug') || stem), date: !!yget(t, 'date'), camera: /^camera_info:\s*\n\s+\S/m.test(t),
        when: /^\d{4}-\d\d/.test(yget(t, 'date')) ? yget(t, 'date').slice(0, 10) : '', cam: ymap(t, 'camera_info').camera || '', tags: ylist(t, 'tags'), links: ymap(t, 'links'),
        featured: yget(t, 'featured') === 'true', hidden: yget(t, 'hidden') === 'true', description: yget(t, 'description')
      };
    }));
  }
  async function load() {
    const head = await headSha();
    const r = await Promise.all([list(head, 'uploads'), loadPhotoList(head), fetch('/search.json').then((x) => x.json()).catch(() => [])]);
    files = toFiles(r[0]);
    thumbs = {}; r[2].forEach((x) => { thumbs[x.s] = '/' + x.i; });
  }
  const usedBy = (f) => photos.filter((p) => p.image.toLowerCase() === f.name.toLowerCase());
  const mb = (n) => (n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB');

  // small pictures, kept on this device by content
  const idb = new Promise((res) => {
    try { const q = indexedDB.open('admin-thumbs', 1); q.onupgradeneeded = () => q.result.createObjectStore('t'); q.onsuccess = () => res(q.result); q.onerror = () => res(null); } catch (e) { res(null); }
  });
  const store = (mode, fn) => idb.then((db) => db && new Promise((res) => { const q = fn(db.transaction('t', mode).objectStore('t')); q.onsuccess = () => res(q.result); q.onerror = () => res(null); }));
  const urls = {};
  async function makeThumb(sha, blob) {
    try {
      const im = await createImageBitmap(blob), k = Math.min(1, 480 / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.max(1, im.width * k); c.height = Math.max(1, im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); im.close();
      const b = await new Promise((r) => c.toBlob(r, 'image/webp', 0.8));
      store('readwrite', (s) => s.put(b, sha));
      return (urls[sha] = URL.createObjectURL(b));
    } catch (e) { return ''; }  // a format the browser cannot show (TIFF)
  }
  let line = Promise.resolve();
  async function thumbOf(f) {
    if (urls[f.sha]) return urls[f.sha];
    const b = await store('readonly', (s) => s.get(f.sha));
    if (b) return (urls[f.sha] = URL.createObjectURL(b));
    if (local[f.sha]) return makeThumb(f.sha, local[f.sha]);
    const p = usedBy(f).find((x) => thumbs[x.slug]);
    if (p) return thumbs[p.slug];
    if (f.size > 8e6 || /\.tiff?$/i.test(f.name)) return '';
    return (line = line.then(() => original(f)).then((o) => makeThumb(f.sha, o)).catch(() => ''));
  }

  // ---------------------------------------------------------------- window
  function el(tag, props, kids) {
    const e = document.createElement(tag);
    Object.assign(e, props);
    [].concat(kids || []).forEach((k) => { if (k) e.append(k); });
    return e;
  }
  let dlg, body, note, queueBox, tabs, pick = null, insert = null, view = null, find = '', only = 'all', sort = 'name';
  function build() {
    const input = el('input', { type: 'file', multiple: true, accept: '.jpg,.jpeg,.png,.webp,.tif,.tiff', hidden: true, onchange: () => { add(input.files); input.value = ''; } });
    note = el('p', { className: 'ml-note' }); queueBox = el('div', { className: 'ml-queue' }); body = el('div', { className: 'ml-body' });
    note.setAttribute('role', 'status');
    dlg = el('dialog', { id: 'ml', ariaLabel: 'Media' }, [
      el('header', {}, [
        tabs = el('nav', {}, [
          el('button', { type: 'button', textContent: 'Media', onclick: () => leave(grid) }),
          el('button', { type: 'button', textContent: 'Statistics', onclick: () => leave(statistics) }),
          el('button', { type: 'button', textContent: 'Storage', onclick: () => leave(storage) })]),
        el('button', { type: 'button', className: 'ml-main', textContent: 'Upload photos', onclick: () => input.click() }),
        el('button', { type: 'button', className: 'ml-x', ariaLabel: 'Close', textContent: '✕', onclick: () => leave(close) }), input
      ]), note, queueBox, body]);
    dlg.addEventListener('cancel', (e) => { if (e.target !== dlg) return; e.preventDefault(); leave(view ? grid : close); });
    document.body.append(dlg);
  }
  function say(msg, bad) { note.textContent = msg || ''; note.className = 'ml-note' + (bad ? ' bad' : ''); }
  function leave(then) { if (!view || !view.dirty() || window.confirm('Leave without saving your changes?')) { say(''); then(); } }
  function close() { view = null; pick = null; dlg.close(); }
  async function show(opt) {
    if (!dlg) build();
    pick = opt && opt.id ? { value: base(String(opt.value || '')) } : null;
    view = null; say(''); tab(0);
    if (!dlg.open) dlg.showModal();
    if (opt && opt.page) { opt.page(); return; }
    if (!files.length) body.replaceChildren(el('p', { className: 'ml-empty', textContent: 'Loading…' })); else grid();
    try { await load(); if (!view) grid(); } catch (e) { say(e.message, true); if (!files.length) body.replaceChildren(); }
  }
  function choose(name) { if (!pick) return; close(); chosen = { hash: location.hash, name: name }; insert('uploads/' + name); }

  function tab(n) { Array.from(tabs.children).forEach((b, i) => { b.setAttribute('aria-current', i === n); b.hidden = !!pick && i > 0; }); }
  function grid() {
    view = null; tab(0);
    const cards = el('div', { className: 'ml-grid' }), count = el('span', { className: 'ml-count' });
    const draw = () => {
      const q = find.trim().toLowerCase();
      const l = files.filter((f) => {
        const u = usedBy(f);
        return (only === 'all' || !u.length) && (!q || f.name.toLowerCase().includes(q) || u.some((p) => p.title.toLowerCase().includes(q)));
      });
      l.sort((a, b) => (fresh.indexOf(b.name) - fresh.indexOf(a.name)) || (sort === 'size' ? b.size - a.size : a.name.localeCompare(b.name, undefined, { numeric: true })));
      count.textContent = l.length + (l.length === 1 ? ' file' : ' files') + ', ' + mb(l.reduce((s, f) => s + f.size, 0));
      cards.replaceChildren(...(l.length ? l.map(card) : [el('p', { className: 'ml-empty', textContent: files.length ? 'Nothing found.' : 'No photos yet. Drop some here.' })]));
    };
    const search = el('input', { type: 'search', placeholder: 'Search file or photo name', ariaLabel: 'Search', value: find, oninput: () => { find = search.value; draw(); } });
    const select = (label, opts, val, set) => {
      const s = el('select', { ariaLabel: label, onchange: () => { set(s.value); draw(); } }, opts.map((o) => el('option', { value: o[0], textContent: o[1] })));
      s.value = val; return s;
    };
    body.replaceChildren(
      el('div', { className: 'ml-tools' }, [search,
        select('Show', [['all', 'All files'], ['free', 'Not used in a photo']], only, (v) => { only = v; }),
        select('Sort', [['name', 'By name'], ['size', 'Largest first']], sort, (v) => { sort = v; }), count]),
      cards);
    draw();
  }
  const seen = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    seen.unobserve(e.target);
    thumbOf(e.target.file).then((u) => { if (u) e.target.style.backgroundImage = 'url("' + u + '")'; else e.target.textContent = 'Open to see it'; });
  }), { rootMargin: '300px' });
  function card(f) {
    const u = usedBy(f), pic = el('span', { className: 'ml-pic' });
    pic.file = f; seen.observe(pic);
    const main = el('button', { type: 'button', className: 'ml-card', onclick: () => (pick ? choose(f.name) : details(f)) }, [pic,
      el('span', { className: 'ml-name', textContent: f.name }),
      el('span', { className: 'ml-sub', textContent: mb(f.size) + ' · ' + (u.length ? u.map((p) => p.title).join(', ') : 'not used') })]);
    const cell = el('div', { className: 'ml-cell' + (pick && pick.value === f.name ? ' on' : '') }, main);
    if (pick) cell.append(el('button', { type: 'button', className: 'ml-info', textContent: 'Details', onclick: () => details(f) }));
    return cell;
  }

  async function categoryTitles(head) {
    const out = {};
    await Promise.all((await list(head, 'content/categories')).filter((x) => /\.ya?ml$/.test(x.path)).map(async (x) => {
      const stem = x.path.replace(/\.ya?ml$/, ''); out[stem] = yget(await text(x.sha), 'title') || stem;
    }));
    return out;
  }
  async function statistics() {  // the page itself is in stats.js
    const me = view = { dirty: () => false };
    tab(1); dlg.scrollTop = 0;
    body.replaceChildren(el('p', { className: 'ml-empty', textContent: 'Counting…' }));
    try {
      const head = await headSha();
      const r = await Promise.all([categoryTitles(head), fileText(head, 'content/telegram-posted.json'), fileText(head, 'content/settings.yml'), load()]);
      if (view !== me) return;
      const channel = ymap(r[2] || '', 'social').telegram || '';
      const box = el('div');
      await window.Studio.drawStats(box, { photos: photos, titles: r[0], posted: JSON.parse(r[1] || '{}'), channel: channel.replace(/^.*\//, '').replace(/^@/, '') }, (p) => { close(); window.openPhoto(p.stem); });
      if (view === me) body.replaceChildren(box);
    } catch (e) { if (view === me) { body.replaceChildren(); say(e.message, true); } }
  }

  // ---------------------------------------------------------------- storage: what takes how much room in the two repositories
  // GitHub's limits for a free account: a Pages site and its repository 1 GB, any other repository 10 GB (recommended).
  const SITE_MAX = 1e9, SOURCE_MAX = 10e9;
  async function storage() {
    const me = view = { dirty: () => false };
    tab(2); dlg.scrollTop = 0;
    body.replaceChildren(el('p', { className: 'ml-empty', textContent: 'Measuring…' }));
    let src, site, srcInfo, siteInfo, titles = {};
    try {
      const all = (opt) => gh('/git/trees/' + opt.ref + '?recursive=1', opt).then((t) => t.tree.filter((x) => x.type === 'blob'));
      const head = await headSha();
      [src, site, srcInfo, siteInfo] = await Promise.all([all({ ref: head }), all({ ref: 'main', site: true }), gh(''), gh('', { site: true }), load()]);
      titles = await categoryTitles(head);
    } catch (e) { if (view === me) { body.replaceChildren(); say(e.message, true); } return; }
    if (view !== me) return;
    const sum = (l, re) => l.filter((x) => !re || re.test(x.path)).reduce((s, x) => s + x.size, 0), count = (l, re) => l.filter((x) => re.test(x.path)).length;
    const rest = (total, rows) => total - rows.reduce((s, r) => s + r[1], 0);

    const srcSum = sum(src), siteSum = sum(site);
    const srcRows = [['Original photos (' + count(src, /^uploads\//) + ')', sum(src, /^uploads\//)], ['Logo and design files', sum(src, /^brand\//)], ['Texts and settings', sum(src, /^content\//)]];
    srcRows.push(['The program of the site', rest(srcSum, srcRows)]);
    const siteRows = [['Photos, large (2000 px)', sum(site, /^img\/.*-2000\.jpg$/)], ['Photos, medium (1280 px)', sum(site, /^img\/.*-1280\.webp$/)], ['Photos, small (640 px)', sum(site, /^img\/.*-640\.webp$/)],
      ['Pages (' + count(site, /\.html$/) + ')', sum(site, /^(?!admin\/).*\.html$/)]];
    siteRows.push(['Logo, icons, admin and the rest', rest(siteSum, siteRows)]);
    // GitHub's own figure also counts older versions, but it is updated late and can be behind the files themselves
    const old = (info, s) => Math.max(0, info.size * 1024 - s);
    const srcOld = old(srcInfo, srcSum), siteOld = old(siteInfo, siteSum);
    if (srcOld > 1e6) srcRows.push(['Older versions and deleted files', srcOld]);
    if (siteOld > 1e6) siteRows.push(['Older versions', siteOld]);

    const onSite = {};  // page name -> bytes of its three pictures
    site.forEach((x) => { const m = /^img\/(.+)-[0-9a-f]{10}-(?:640\.webp|1280\.webp|2000\.jpg)$/.exec(x.path); if (m) onSite[m[1]] = (onSite[m[1]] || 0) + x.size; });
    const slugs = Object.keys(onSite).length, room = (max, used, bytes, n) => (n ? Math.max(0, Math.floor((max - used) / (bytes / n) / 10) * 10) : 0);
    const cats = {}, counted = {};
    photos.forEach((p) => {
      const c = cats[p.category] = cats[p.category] || { name: titles[p.category] || p.category || 'No category', n: 0, src: 0, site: 0 }, f = files.find((x) => x.name.toLowerCase() === p.image.toLowerCase());
      c.n++; c.site += onSite[p.slug] || 0;
      if (f && !counted[f.name]) { counted[f.name] = true; c.src += f.size; }
    });
    const free = files.filter((f) => !usedBy(f).length), rows = Object.values(cats).sort((a, b) => b.src - a.src);
    const pct = (a, b) => { const x = a / b * 100; return (x > 0 && x < 0.1 ? 'under 0.1' : x < 10 ? x.toFixed(1) : Math.round(x)) + '%'; };

    const box = (title, name, note, used, max, list, more) => {
      const bar = el('div', { className: 'ml-bar' + (used / max > 0.8 ? ' full' : '') }, el('i')); bar.firstChild.style.width = Math.max(0.5, Math.min(100, used / max * 100)) + '%';
      return el('section', { className: 'ml-box' }, [el('h3', { textContent: title }), el('p', { className: 'ml-sub', textContent: name }),
        el('p', { className: 'ml-size' }, [el('b', { textContent: mb(used) }), ' of ' + mb(max).replace('.0', '') + ' (' + pct(used, max) + ')']), bar,
        el('p', { className: 'ml-sub', textContent: more }),
        el('table', {}, list.filter((r) => r[1] > 0).map((r) => el('tr', {}, [el('td', { textContent: r[0] }), el('td', { textContent: mb(r[1]) })]))),
        el('p', { className: 'ml-sub', textContent: note })]);
    };
    const about = (n) => (n ? 'Room for about ' + n.toLocaleString('en') + ' more photos like yours.' : '');
    const cell = (t, tag) => el(tag || 'td', { textContent: t });
    const line = (c) => el('tr', {}, [cell(c.name), cell(c.n), cell(mb(c.src)), cell(c.site ? mb(c.site) : '-'), cell(c.site && c.src ? pct(c.site, c.src) : '-')]);
    const total = rows.reduce((t, c) => ({ name: 'Total', n: t.n + c.n, src: t.src + c.src, site: t.site + c.site }), { n: 0, src: 0, site: 0 });
    if (free.length) { total.n += free.length; total.src += free.reduce((s, f) => s + f.size, 0); }
    body.replaceChildren(
      el('div', { className: 'ml-boxes' }, [
        box('Public site', siteInfo.full_name, 'Visitors only get these smaller copies.', siteSum + siteOld, SITE_MAX, siteRows, about(room(SITE_MAX, siteSum + siteOld, sum(site, /^img\//), slugs))),
        box('Private source', srcInfo.full_name, 'The original photos stay here at full size. A deleted or replaced file still takes room, as an older version.', srcSum + srcOld, SOURCE_MAX, srcRows, about(room(SOURCE_MAX, srcSum + srcOld, srcRows[0][1], files.length)))
      ]),
      saveRoom(free, sum(src, /^brand\//)),
      el('h3', { textContent: 'By category' }),
      el('div', { className: 'ml-scroll' }, el('table', { className: 'ml-cats' }, [
        el('thead', {}, el('tr', {}, ['Category', 'Photos', 'Originals (private)', 'On the site (public)', 'Public / original'].map((t) => cell(t, 'th')))),
        el('tbody', {}, rows.map(line).concat(free.length ? [line({ name: 'Not used in a photo', n: free.length, src: free.reduce((s, f) => s + f.size, 0), site: 0 })] : [])),
        el('tfoot', {}, line(total))])),
      el('div', { className: 'ml-row' }, [
        el('button', { type: 'button', textContent: 'Largest files', onclick: () => { only = 'all'; sort = 'size'; find = ''; grid(); } }),
        free.length && el('button', { type: 'button', textContent: 'Show unused files', onclick: () => { only = 'free'; find = ''; grid(); } })]),
      el('p', { className: 'ml-sub', textContent: 'Limits of a free GitHub account: 1 GB for a public site and 100 GB of visits a month, 10 GB recommended for a repository, 100 MB for one file (50 MB here). A change you just saved is counted on the public side after 1-2 minutes.' }));
  }
  // Ways to keep it small. What is already in the history stays there, so the useful moment is before the upload.
  const shrinkOn = () => { try { return localStorage.getItem('admin-shrink') === '1'; } catch (e) { return false; } };
  function saveRoom(free, design) {
    const row = (title, note, act) => el('div', { className: 'ml-tip' }, [el('div', {}, [el('b', { textContent: title }), el('p', { className: 'ml-sub', textContent: note })]), act]);
    const on = el('input', { type: 'checkbox', checked: shrinkOn(), onchange: () => { try { localStorage.setItem('admin-shrink', on.checked ? '1' : '0'); } catch (e) {} } });
    on.setAttribute('role', 'switch'); on.ariaLabel = 'Make new photos smaller';
    const big = files.filter((f) => f.size > 8e6), bigSum = big.reduce((s, f) => s + f.size, 0), freeSum = free.reduce((s, f) => s + f.size, 0);
    return el('section', { className: 'ml-tips' }, [el('h3', { textContent: 'Keep it small' }),
      row('Make new photos smaller before upload', 'JPEGs over 4000 pixels are saved at 4000, with their camera data. The site shows 2000 pixels at most, so visitors see no difference. Keep the original on your computer. For this device only.', on),
      free.length && row('Delete unused files: ' + free.length + ', ' + mb(freeSum), 'They are in the library but in no photo.', el('button', { type: 'button', className: 'ml-del', textContent: 'Delete all', onclick: (e) => removeFree(free, e.target) })),
      big.length && row('Large originals: ' + big.length + ' over 8 MB, ' + mb(bigSum) + ' together', 'Replacing one now does not free its room, because the older version stays. It helps only for the next photos.', el('button', { type: 'button', textContent: 'Show', onclick: () => { only = 'all'; sort = 'size'; find = ''; grid(); } })),
      design > 5e6 && row('Logo and design files: ' + mb(design), 'The PSD files in brand/source are not used by the site. Keep new ones on your computer or a cloud drive instead.')]);
  }
  async function removeFree(free, btn) {
    const names = free.map((f) => f.name);
    if (!window.confirm('Delete ' + (names.length === 1 ? 'this file' : 'these ' + names.length + ' files') + '?\n\n' + names.slice(0, 12).join('\n') + (names.length > 12 ? '\n…' : ''))) return;
    btn.disabled = true; say('Deleting…');
    try {
      await load();
      const go = files.filter((f) => names.includes(f.name) && !usedBy(f).length).map((f) => f.name);
      await commit('Admin: delete ' + go.length + (go.length === 1 ? ' unused photo' : ' unused photos') + ' [skip ci]', async (head) => (await list(head, 'uploads')).filter((x) => go.includes(x.path)).map((x) => ({ path: 'uploads/' + x.path, sha: null })));
      await load(); storage(); say(go.length + (go.length === 1 ? ' file was' : ' files were') + ' deleted.');
    } catch (e) { btn.disabled = false; say(e.message, true); }
  }
  async function smaller(file) {  // -> a JPEG of at most 4000 px, or the same file when that does not help
    if (!/\.jpe?g$/i.test(file.name)) return file;
    try {
      const im = await createImageBitmap(file), k = 4000 / Math.max(im.width, im.height);
      if (k >= 1) { im.close(); return file; }
      const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); im.close();
      const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
      if (!b || b.size > file.size * 0.9) return file;
      const out = Exif.carry(new Uint8Array(await file.arrayBuffer()), new Uint8Array(await b.arrayBuffer()), c.width, c.height);
      return new File([out], file.name, { type: 'image/jpeg' });
    } catch (e) { return file; }
  }
  setInterval(() => {  // "Storage" under the collections, next to Photos and Categories
    const ul = document.querySelector('[class*="SidebarNavList"]');
    if (!ul || ul.querySelector('#nav-storage')) return;
    const a = ul.querySelector('a'); if (!a) return;
    const item = (id, name, page) => el('li', {}, el('a', { id: id, href: '#', textContent: name, className: a.className.replace(/\S*active\S*/g, ''), onclick: (e) => { e.preventDefault(); show({ page: page }); } }));
    ul.append(item('nav-stats', 'Statistics', statistics), item('nav-storage', 'Storage', storage));
  }, 600);

  // ---------------------------------------------------------------- one file
  const openStem = () => { const m = /#\/collections\/photos\/entries\/([^\/?#]+)/.exec(location.hash); return m ? decodeURIComponent(m[1]) : ''; };
  async function details(f) {
    const u = usedBy(f), p = u[0], inForm = !!((pick && pick.value === f.name) || u.some((x) => x.stem === openStem()));
    const dot = f.name.lastIndexOf('.'), ext = f.name.slice(dot), jpg = /\.jpe?g$/i.test(f.name);
    const fields = {}, start = {};
    const field = (key, label, val, opt) => {
      opt = opt || {};
      const i = el('input', { type: opt.type || 'text', disabled: !!opt.off, placeholder: opt.ph || '' });
      if (opt.type === 'datetime-local') i.step = 1;
      i.value = val || '';
      fields[key] = i; start[key] = i.value;
      return el('label', { className: 'ml-f' + (opt.wide ? ' wide' : '') }, [el('span', { textContent: label }), i, opt.hint && el('small', { textContent: opt.hint })]);
    };
    const button = (label, cls, fn) => el('button', { type: 'button', className: cls, textContent: label, onclick: fn });
    const group = (title, kids) => el('section', {}, [el('h3', { textContent: title })].concat(kids));
    const img = el('div', { className: 'ml-big', textContent: 'Loading…' }), meta = el('p', { className: 'ml-sub', textContent: mb(f.size) });
    const cam = el('div', {}, el('p', { className: 'ml-sub', textContent: jpg ? 'Reading the file…' : 'Camera data can only be read and changed in JPEG files.' }));
    const changed = () => Object.keys(fields).filter((k) => fields[k].value.trim() !== start[k].trim());
    const me = view = { dirty: () => changed().length > 0 };
    const bar = el('div', { className: 'ml-bar', hidden: true }, el('i'));
    const progress = (x) => { bar.hidden = x === null; bar.firstChild.style.width = Math.round((x || 0) * 100) + '%'; };
    const save = button('Save', 'ml-main', () => saveFile(f, p, fields, changed(), { save: save, progress: progress, me: me, ext: ext }));

    const left = el('div', { className: 'ml-left' }, [img, meta, el('div', { className: 'ml-row' }, [
      pick && button('Use this photo', 'ml-main', () => leave(() => choose(f.name))),
      !pick && !u.length && button('Make a photo page', 'ml-main', () => leave(() => { close(); location.hash = '#/collections/photos/new?image=' + encodeURIComponent('uploads/' + f.name); })),
      !pick && p && !inForm && button('Open the photo', '', () => leave(() => { close(); window.openPhoto(p.stem); })),
      button('Download', '', async () => {
        try { const a = el('a', { href: URL.createObjectURL(await original(f)), download: f.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); } catch (e) { say(e.message, true); }
      }),
      !u.length && !inForm && button('Delete', 'ml-del', () => remove(f))
    ])]);
    const right = el('form', { className: 'ml-right', onsubmit: (e) => { e.preventDefault(); save.click(); } }, [
      group('File', el('div', { className: 'ml-fields' }, field('name', 'File name (' + ext + ')', f.name.slice(0, dot), { wide: true, off: inForm,
        hint: inForm ? 'In use in the form that is open now, so the name cannot change here.' : 'English letters, numbers and dashes. The address of the photo page stays the same.' }))),
      p && group(u.length > 1 ? 'Photo page: ' + p.title + ' (and ' + (u.length - 1) + ' more)' : 'Photo page', el('div', { className: 'ml-fields' }, [
        field('title', 'Title', p.title, { wide: true, off: inForm }),
        field('alt', 'Image description (alt)', p.alt, { wide: true, off: inForm, hint: inForm ? 'Change these two in the form that is open now.' : 'What is in the photo, for Google and for people who cannot see it. Empty = the description.' })])),
      group('Camera data in the file (EXIF)', cam),
      el('div', { className: 'ml-save' }, [bar, save])
    ]);
    body.replaceChildren(button('← All files', 'ml-back', () => leave(grid)), el('div', { className: 'ml-one' }, [left, right]));
    dlg.scrollTop = 0;

    let blob;
    try { blob = await original(f, (n) => { img.textContent = 'Loading… ' + Math.min(100, Math.round(n / f.size * 100)) + '%'; }); } catch (e) { img.textContent = e.message; cam.replaceChildren(); return; }
    if (view !== me) return;
    const pic = el('img', { alt: '' });
    pic.onload = () => {
      meta.textContent = pic.naturalWidth + ' × ' + pic.naturalHeight + ' · ' + mb(f.size); img.replaceChildren(pic);
      URL.revokeObjectURL(pic.src);
      if (!urls[f.sha]) makeThumb(f.sha, blob);
    };
    pic.onerror = () => { img.textContent = 'The browser cannot show this format.'; };
    pic.src = URL.createObjectURL(blob);
    if (!jpg) return;
    let x;
    try { x = Exif.read(new Uint8Array(await blob.arrayBuffer())); } catch (e) { cam.replaceChildren(el('p', { className: 'ml-sub', textContent: e.message })); return; }
    if (view !== me) return;
    const own = [p && p.date && 'date', p && p.camera && 'camera data'].filter(Boolean);
    cam.replaceChildren(el('div', { className: 'ml-fields' }, [
      field('x.make', 'Camera maker', x.make), field('x.model', 'Camera model', x.model),
      field('x.lens', 'Lens', x.lens, { wide: true }),
      field('x.aperture', 'Aperture (f/)', x.aperture, { ph: '2.8' }), field('x.shutter', 'Shutter (seconds)', x.shutter, { ph: '1/250' }),
      field('x.iso', 'ISO', x.iso, { ph: '400' }), field('x.focal', 'Focal length (mm)', x.focal, { ph: '35' }),
      field('x.taken', 'Date taken', /^\d{4}(:\d\d){2} \d\d(:\d\d){2}$/.test(x.taken) ? x.taken.slice(0, 10).replace(/:/g, '-') + 'T' + x.taken.slice(11) : '', { type: 'datetime-local', wide: true }),
      field('x.title', 'Title in the file', x.title, { wide: true }),
      field('x.artist', 'Photographer', x.artist), field('x.copyright', 'Copyright', x.copyright),
      field('x.gps', 'GPS (latitude, longitude)', x.gps, { wide: true, ph: 'None', hint: 'Empty it to remove the exact place from the file. The site does not publish it.' })
    ]), own.length ? el('p', { className: 'ml-sub', textContent: 'This photo has its own ' + own.join(' and ') + ' in its form, and the site shows that instead of what is in the file.' }) : '');
  }

  async function saveFile(f, p, fields, keys, ui) {
    if (!keys.length) { say('Nothing has changed.'); return; }
    const own = slugify(fields.name.value), name = keys.includes('name') ? own + ui.ext.toLowerCase() : f.name, renamed = name !== f.name;
    if (renamed && !own) { say('The file name needs English letters or numbers.', true); return; }
    if (renamed && files.some((o) => o !== f && o.name.toLowerCase() === name)) { say(name + ' already exists.', true); return; }
    if (keys.includes('title') && !fields.title.value.trim()) { say('The title cannot be empty.', true); return; }
    ui.save.disabled = true; say('Saving…');
    try {
      let sha = f.sha, size = f.size;
      const ex = {};
      keys.filter((k) => k.indexOf('x.') === 0).forEach((k) => { const v = fields[k].value.trim(); ex[k.slice(2)] = k === 'x.taken' && v ? (v.replace(/-/g, ':').replace('T', ' ') + ':00').slice(0, 19) : v; });
      if (Object.keys(ex).length) {
        const old = await original(f), out = new Blob([Exif.write(new Uint8Array(await old.arrayBuffer()), ex)], { type: 'image/jpeg' });
        sha = await uploadBlob(out, ui.progress); size = out.size;
        ui.progress(null);
        const t = await store('readonly', (s) => s.get(f.sha));  // the picture is the same: keep its small copy
        if (t) store('readwrite', (s) => s.put(t, sha));
      }
      const used = usedBy(f), words = keys.filter((k) => k === 'title' || k === 'alt');
      await commit('Admin: edit "uploads/' + name + '"' + (used.length ? '' : ' [skip ci]'), async (head) => {
        const ch = [];
        if (renamed) ch.push({ path: 'uploads/' + f.name, sha: null });
        if (renamed || sha !== f.sha) ch.push({ path: 'uploads/' + name, sha: sha });
        for (const q of used) {
          if (!renamed && !(q === p && words.length)) continue;
          const t = await fileText(head, q.path);
          if (t === null) continue;
          let n = renamed ? yset(t, 'image', 'uploads/' + name) : t;
          if (q === p) words.forEach((k) => { n = yset(n, k, fields[k].value.trim()); });
          if (n !== t) ch.push({ path: q.path, content: n });
        }
        return ch;
      });
      await load().catch(() => {});
      const now = files.find((o) => o.name === name) || { name: name, sha: sha, size: size };
      if (view === ui.me) { details(now); say('Saved.' + (used.length ? ' On the site in 1-2 minutes.' : '')); }
    } catch (e) { ui.progress(null); say(e.message, true); ui.save.disabled = false; }
  }
  async function remove(f) {
    if (!window.confirm('Delete ' + f.name + '?')) return;
    say('Deleting…');
    try {
      await load();
      if (usedBy(f).length) { say('A photo uses this file now, so it was not deleted.', true); return; }
      await commit('Admin: delete "uploads/' + f.name + '" [skip ci]', async (head) => ((await list(head, 'uploads')).some((x) => x.path === f.name) ? [{ path: 'uploads/' + f.name, sha: null }] : []));
      files = files.filter((x) => x.name !== f.name);
      grid(); say(f.name + ' was deleted.');
    } catch (e) { say(e.message, true); }
  }

  // ---------------------------------------------------------------- uploading
  // Two files at a time; when all are there, one commit puts them in uploads/. An unused file does not change the site,
  // so that commit does not start a build ([skip ci]): saving the photo does.
  let queue = [];
  const busy = () => queue.some((q) => /wait|check|up|ready|commit/.test(q.state));
  function freeName(q) {
    const i = q.name.lastIndexOf('.'), ext = q.name.slice(i).toLowerCase();
    const b = slugify(q.name.slice(0, i).normalize('NFKD').replace(/[̀-ͯ]/g, '')) || 'photo-' + new Date().toISOString().slice(0, 10);
    const taken = (x) => files.some((f) => f.name.toLowerCase() === x) || queue.some((o) => o !== q && o.name === x && /up|ready|commit/.test(o.state));
    let x = b + ext, k = 2;
    while (taken(x)) x = b + '-' + k++ + ext;
    return x;
  }
  function add(l) {
    l = Array.from(l);
    if (!l.length) return;
    if (!busy()) queue = [];
    const auto = pick && l.length === 1 ? pick : null;
    l.forEach((file) => {
      const q = { file: file, name: file.name, state: 'wait', p: 0, auto: auto };
      q.final = /\.hei[cf]$/i.test(file.name) ? 'iPhone HEIC photos do not work here. Export it as JPEG first.'
        : !OK_TYPES.test(file.name) ? 'Only JPG, PNG, WebP and TIFF files.'
        : !file.size ? 'The file is empty.'
        : file.size > MAX ? mb(file.size) + ' is too large. The limit is 50 MB.' : '';
      if (q.final) { q.state = 'error'; q.msg = q.final; }
      queue.push(q);
    });
    say(''); drawQueue(); pump();
  }
  function drawQueue() {
    const rows = queue.map((q) => {
      if (!q.row) {
        q.pic = el('span', { className: 'ml-qp' }); q.txt = el('span', { className: 'ml-sub' }); q.label = el('b'); q.fill = el('i');
        q.btn = el('button', { type: 'button' });
        q.row = el('div', { className: 'ml-q' }, [q.pic, el('div', {}, [q.label, q.txt, el('div', { className: 'ml-bar' }, q.fill)]), q.btn]);
      }
      paint(q); return q.row;
    });
    const done = !busy(), past = queue.filter((q) => /done|same|error|ready|commit/.test(q.state)).length;
    if (queue.length) rows.unshift(el('div', { className: 'ml-qh' }, [
      el('span', { textContent: done ? summary() : 'Uploading ' + Math.min(queue.length, past + 1) + ' of ' + queue.length }),
      done && el('button', { type: 'button', textContent: 'Clear', onclick: () => { queue = []; drawQueue(); } })]));
    queueBox.replaceChildren(...rows);
  }
  function summary() {
    const n = (s) => queue.filter((q) => q.state === s).length, o = [];
    if (n('done')) o.push(n('done') + ' uploaded');
    if (n('same')) o.push(n('same') + ' already there');
    if (n('error')) o.push(n('error') + ' not uploaded');
    return o.join(', ');
  }
  function paint(q) {
    const size = q.file.size;
    q.label.textContent = q.name;
    q.fill.style.width = (/ready|commit/.test(q.state) ? 100 : Math.round(q.p * 100)) + '%';
    q.row.className = 'ml-q ' + q.state;
    q.txt.textContent = { wait: 'Waiting · ' + mb(size), check: 'Checking…', up: q.p < 1 ? mb(size * q.p) + ' of ' + mb(size) : 'Almost done…', ready: 'Uploaded, waiting for the others', commit: 'Saving…',
      done: 'Uploaded · ' + mb(size) + (q.was ? ', was ' + mb(q.was) : ''), same: 'Already in the library', error: q.msg }[q.state];
    const open = () => { const f = files.find((x) => x.name === q.name); if (f) leave(() => (pick ? choose(f.name) : details(f))); };
    const again = () => { q.state = q.sha ? 'ready' : 'wait'; q.p = 0; drawQueue(); pump(); };
    const use = [pick ? 'Use' : 'Open', open];
    const b = { wait: ['Cancel', () => drop(q)], up: ['Cancel', () => (q.x ? q.x.abort() : drop(q))], done: use, same: use, error: q.final ? null : ['Try again', again] }[q.state];
    q.btn.hidden = !b;
    if (b) { q.btn.textContent = b[0]; q.btn.onclick = b[1]; }
  }
  function drop(q) { q.state = 'gone'; queue = queue.filter((x) => x !== q); drawQueue(); pump(); }
  async function pump() {
    while (queue.filter((q) => /check|up/.test(q.state)).length < 2) {
      const q = queue.find((x) => x.state === 'wait');
      if (!q) break;
      one(q);
    }
    const ready = queue.filter((q) => q.state === 'ready');
    if (!ready.length || queue.some((q) => /wait|check|up|commit/.test(q.state))) return;
    ready.forEach((q) => { q.state = 'commit'; }); drawQueue();
    try {
      await commit(ready.length === 1 ? 'Admin: upload "uploads/' + ready[0].name + '" [skip ci]' : 'Admin: upload ' + ready.length + ' photos [skip ci]', async (head) => {
        files = toFiles(await list(head, 'uploads'));
        ready.forEach((q) => { if (files.some((f) => f.name.toLowerCase() === q.name && f.sha !== q.sha)) q.name = freeName(q); });
        return ready.map((q) => ({ path: 'uploads/' + q.name, sha: q.sha }));
      });
      ready.forEach((q) => {
        q.state = 'done';
        files = files.filter((f) => f.name !== q.name).concat({ name: q.name, sha: q.sha, size: q.file.size });
        fresh.push(q.name);
      });
    } catch (e) { ready.forEach((q) => { q.state = 'error'; q.msg = e.message; }); }
    drawQueue();
    if (dlg.open && !view) grid();
    finish();
    pump();
  }
  function finish() {  // a file dropped on the form goes straight into it
    const q = queue.length === 1 && queue[0];
    if (q && q.auto && q.auto === pick && /done|same/.test(q.state)) { choose(q.name); queue = []; drawQueue(); }
  }
  async function one(q) {
    q.state = 'check'; paint(q);
    try {
      q.hash = await shaOf(q.file);
      if (!files.length) await load();
      if (shrinkOn() && !files.some((f) => f.sha === q.hash)) {
        const s = await smaller(q.file);
        if (s !== q.file) { q.was = q.file.size; q.file = s; q.hash = await shaOf(s); }
      }
      const twin = files.find((f) => f.sha === q.hash) || queue.find((x) => x !== q && x.hash === q.hash && /up|ready|commit|done/.test(x.state));
      if (twin) { q.state = 'same'; q.name = twin.name; local[q.hash] = q.file; }
      else {
        q.state = 'up'; q.name = freeName(q); drawQueue();
        makeThumb(q.hash, q.file).then((u) => { if (u) q.pic.style.backgroundImage = 'url("' + u + '")'; });
        q.sha = await uploadBlob(q.file, (p) => { q.p = p; paint(q); }, (x) => { q.x = x; });
        q.state = 'ready';
      }
    } catch (e) {
      q.x = null;
      if (e.cancelled) { drop(q); return; }
      q.state = 'error'; q.msg = e.message;
    }
    drawQueue(); finish(); pump();
  }
  window.addEventListener('beforeunload', (e) => { if (busy()) e.preventDefault(); });

  // drop anywhere: on the photo form the file goes into the Image field, elsewhere into the library
  const imageButton = () => {
    const l = document.querySelector('label[for^="image-field"]');
    return l && Array.from(l.closest('[class*="ControlContainer"]').querySelectorAll('button')).find((b) => /choose/i.test(b.textContent));
  };
  const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
  let off = 0;
  document.addEventListener('dragover', (e) => {
    if (!hasFiles(e) || !token()) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
    const h = document.getElementById('ml-drop') || el('div', { id: 'ml-drop' }), home = dlg && dlg.open ? dlg : document.body;
    h.textContent = (dlg && dlg.open ? pick : imageButton()) ? 'Drop the photo to use it here' : 'Drop to upload';
    if (h.parentElement !== home) home.append(h);
    clearTimeout(off); off = setTimeout(() => h.remove(), 250);
  });
  document.addEventListener('drop', (e) => {
    if (!hasFiles(e) || !token()) return;
    e.preventDefault();
    const l = Array.from(e.dataTransfer.files);
    if (!dlg || !dlg.open) { const b = imageButton(); if (b) b.click(); else show(); }
    if (dlg && dlg.open) add(l);
  });

  window.Studio = { el: el, conf: conf, token: token };
  CMS.registerMediaLibrary({
    name: 'studio',
    init: async (o) => { insert = o.handleInsert; return { show: show, hide: () => dlg && dlg.open && close(), enableStandalone: () => true }; }
  });

  // Decap often leaves the picture in the Image field empty (it shows the asset it had before loading): put our small copy under it
  let chosen = null, loading = null;
  window.addEventListener('hashchange', (e) => {
    const to = '#' + (e.newURL.split('#')[1] || '');
    if (chosen && /\/photos\/new/.test(chosen.hash) && /\/photos\/entries\//.test(to)) chosen.hash = to; else chosen = null;
  });
  setInterval(async () => {
    const l = document.querySelector('label[for^="image-field"]'), w = l && l.closest('[class*="ControlContainer"]').querySelector('[class*="ImageWrapper"]');
    if (!w || !token()) return;
    const of = () => {
      const p = photos.find((x) => x.stem === openStem()), q = /[?&]image=([^&]+)/.exec(location.hash);
      return chosen && chosen.hash === location.hash ? chosen.name : p ? p.image : q ? base(decodeURIComponent(q[1])) : '';
    };
    if (!files.length) { loading = loading || load().catch(() => {}); await loading; }
    const f = files.find((x) => x.name === of());
    if (!f || w.dataset.sha === f.sha) return;
    w.dataset.sha = f.sha;
    const u = await thumbOf(f);
    w.style.background = u ? 'center / cover url("' + u + '")' : '';
  }, 600);

  // ---------------------------------------------------------------- Location field: a list to pick from
  let places = null;
  async function readPlaces(head) {
    const t = await fileText(head, PLACES);
    if (t) return JSON.parse(t);
    await loadPhotoList(head);  // no list yet: start with the places of the photos
    return photos.map((p) => p.location).filter((x, i, l) => x && l.findIndex((y) => eq(x, y)) === i).sort((x, y) => x.localeCompare(y));
  }
  const loadPlaces = () => places || (places = headSha().then((h) => Promise.all([readPlaces(h), loadPhotoList(h)])).then((r) => r[0]).catch((e) => { places = null; throw e; }));
  const eq = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  async function changePlaces(message, fn) {
    let l;
    await commit(message + ' [skip ci]', async (head) => {
      const old = await readPlaces(head);
      l = fn(old).sort((a, b) => a.localeCompare(b));
      return l.length === old.length ? [] : [{ path: PLACES, content: JSON.stringify(l, null, 1) + '\n' }];
    });
    places = Promise.resolve(l);
    return l;
  }
  CMS.registerWidget('place', createClass({
    getInitialState: function () { return { open: false, list: null, all: true, at: -1, msg: '' }; },
    componentWillUnmount: function () { this.gone = true; },
    set: function (s) { if (!this.gone) this.setState(s); },
    open: function () {
      if (this.state.open) return;
      this.set({ open: true, all: true, at: -1, msg: '' });
      loadPlaces().then((l) => this.set({ list: l }), (e) => this.set({ list: [], msg: e.message }));
    },
    pick: function (v) { this.props.onChange(v); this.set({ open: false }); },
    add: function (v) {
      this.pick(v);
      this.set({ msg: 'Adding to the list…' });
      changePlaces('Admin: add location "' + v + '"', (l) => (l.some((x) => eq(x, v)) ? l : l.concat(v)))
        .then((l) => this.set({ list: l, msg: '' }), (e) => this.set({ msg: 'Not added to the list: ' + e.message }));
    },
    del: function (v, n) {
      if (!window.confirm('Remove "' + v + '" from the list?' + (n ? ' The ' + (n === 1 ? 'photo that uses it keeps it.' : n + ' photos that use it keep it.') : ''))) return;
      const before = this.state.list;
      this.set({ list: before.filter((x) => x !== v), msg: '' });
      changePlaces('Admin: remove location "' + v + '"', (l) => l.filter((x) => x !== v))
        .then((l) => this.set({ list: l }), (e) => this.set({ list: before, msg: 'Not removed: ' + e.message }));
    },
    render: function () {
      const self = this, s = this.state, val = this.props.value || '', typed = val.trim(), id = this.props.forID;
      const l = (s.list || []).filter((x) => s.all || !typed || x.toLowerCase().includes(typed.toLowerCase()));
      const isNew = typed && s.list && !s.list.some((x) => eq(x, typed));
      const rows = l.map((x) => ({ v: x, n: photos.filter((p) => eq(p.location, x)).length })).concat(isNew ? [{ v: typed, isNew: true }] : []);
      const go = (r) => (r.isNew ? self.add(r.v) : self.pick(r.v));
      const key = (e) => {
        if (e.key === 'Escape') self.set({ open: false });
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (!s.open) self.open();
          else if (rows.length) self.set({ at: (s.at + (e.key === 'ArrowDown' ? 1 : s.at < 0 ? 0 : -1) + rows.length) % rows.length });
        } else if (e.key === 'Enter' && s.open && rows[s.at]) { e.preventDefault(); go(rows[s.at]); }
      };
      return h('div', { className: 'place' },
        h('input', { type: 'text', id: id, className: this.props.classNameWrapper, value: val, autoComplete: 'off', role: 'combobox', 'aria-expanded': s.open, 'aria-controls': id + '-list',
          onChange: function (e) { self.props.onChange(e.target.value); self.open(); self.set({ open: true, all: false, at: -1 }); },
          onFocus: function () { self.props.setActiveStyle(); self.open(); }, onClick: function () { self.open(); },
          onBlur: function () { self.props.setInactiveStyle(); self.set({ open: false }); }, onKeyDown: key }),
        s.open ? h('ul', { className: 'place-list', id: id + '-list', role: 'listbox', onMouseDown: function (e) { e.preventDefault(); } },
          s.list === null ? h('li', { className: 'place-msg' }, 'Loading…') : null,
          s.list && !rows.length ? h('li', { className: 'place-msg' }, 'No places yet. Type one to add it.') : null,
          rows.map(function (r, i) {
            return h('li', { key: (r.isNew ? '+' : '') + r.v, role: 'option', 'aria-selected': i === s.at, className: (i === s.at ? 'at' : '') + (!r.isNew && eq(r.v, typed) ? ' now' : '') },
              h('button', { type: 'button', tabIndex: -1, className: 'place-pick', onClick: function () { go(r); } },
                r.isNew ? 'Add “' + r.v + '” to the list' : r.v, r.n ? h('small', null, r.n + (r.n === 1 ? ' photo' : ' photos')) : null),
              r.isNew ? null : h('button', { type: 'button', tabIndex: -1, className: 'place-del', title: 'Remove from the list', 'aria-label': 'Remove ' + r.v + ' from the list', onClick: function () { self.del(r.v, r.n); } }, '✕'));
          })) : null,
        s.msg ? h('p', { className: 'place-msg', role: 'status' }, s.msg) : null);
    }
  }));
})();
