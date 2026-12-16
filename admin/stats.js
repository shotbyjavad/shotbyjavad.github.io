// The Statistics tab of the media window (see media.js): numbers about the photos, where they are shared, and visits.
// Photos come live from the repository; camera and "added" dates from admin/stats.json, which build.py writes at every publish.
// Visits come from Cloudflare Web Analytics through the login Worker (worker/worker.js, /stats).
(function () {
  const S = window.Studio, el = S.el;
  const NETS = { telegram: 'Telegram', instagram: 'Instagram', '500px': '500px', x: 'X', flickr: 'Flickr', vsco: 'VSCO', unsplash: 'Unsplash', behance: 'Behance', pinterest: 'Pinterest', threads: 'Threads', facebook: 'Facebook', tiktok: 'TikTok', youtube: 'YouTube' };
  const p2 = (n) => String(n).padStart(2, '0'), many = (n, w) => n.toLocaleString('en') + ' ' + w + (n === 1 ? '' : 's');
  const pref = (k, v) => { try { if (v === undefined) return localStorage.getItem('admin-stats-' + k); localStorage.setItem('admin-stats-' + k, v); } catch (e) {} return null; };

  const tile = (label, value, hint) => el('div', { className: 'st-tile', title: hint || '' }, [el('span', { textContent: label }), el('b', { textContent: typeof value === 'number' ? value.toLocaleString('en') : value })]);
  const section = (title, kids, side) => el('section', { className: 'st-sec' }, [el('div', { className: 'st-head' }, [el('h3', { textContent: title })].concat(side || []))].concat(kids));
  const choice = (label, opts, val, set) => {
    const s = el('select', { ariaLabel: label, onchange: () => set(s.value) }, opts.map((o) => el('option', { value: o[0], textContent: o[1] })));
    s.value = val; return s;
  };
  // rows: [[name, number, onclick or link]], longest first
  function bars(title, rows, total, word, max) {
    const top = Math.max(1, ...rows.map((r) => r[1])), cut = rows.slice(0, max || 8);
    return el('div', { className: 'st-card' }, [el('h4', { textContent: title }),
      el('table', { className: 'st-bars' }, cut.map((r) => {
        const b = el('i'); b.style.width = r[1] / top * 100 + '%';
        const name = r[2] ? el('button', { type: 'button', className: 'st-link', textContent: r[0], onclick: r[2] }) : r[0];
        return el('tr', { title: r[0] + ': ' + many(r[1], word || 'photo') + (total ? ', ' + Math.round(r[1] / total * 100) + '%' : '') }, [el('td', {}, name), el('td', {}, el('div', {}, b)), el('td', { textContent: r[1].toLocaleString('en') })]);
      })),
      !rows.length && el('p', { className: 'ml-sub', textContent: 'Nothing yet.' }),
      rows.length > cut.length && el('p', { className: 'ml-sub', textContent: 'and ' + (rows.length - cut.length) + ' more' })]);
  }
  // cols: [[full name, number, text under the column or '']]
  function columns(cols, word, caps) {
    const top = Math.max(1, ...cols.map((c) => c[1])), read = el('p', { className: 'ml-sub st-read' });
    const best = cols.reduce((a, c) => (c[1] > a[1] ? c : a), cols[0]);
    const rest = () => { read.textContent = cols.length ? 'Most: ' + best[0] + ', ' + many(best[1], word) : ''; };
    const plot = el('div', { className: 'st-cols' + (cols.length > 40 ? ' thin' : '') }, cols.map((c) => {
      const i = el('i'); i.style.height = c[1] / top * 100 + '%';
      const b = el('button', { type: 'button', ariaLabel: c[0] + ': ' + many(c[1], word) }, [el('span', { className: 'st-plot' }, [caps && c[1] ? el('em', { textContent: c[1] }) : '', i]), el('small', { textContent: c[2] })]);
      b.onmouseenter = b.onfocus = b.onclick = () => { read.textContent = c[0] + ': ' + many(c[1], word); };
      b.onmouseleave = b.onblur = rest;
      return b;
    }));
    rest();
    return [read, el('div', { className: 'ml-scroll' }, plot)];
  }
  const tally = (l) => { const m = {}; l.forEach((x) => { if (x) m[x] = (m[x] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])); };

  // "NIKON CORPORATION NIKON D5300" and "Nikon D5300" are one camera
  const camera = (c) => c.replace(/\/.*$/, '').replace(/ (corporation|corp\.?|co\.?,? ?ltd\.?)(?= |$)/i, '').trim().replace(/^(\S+) \1(?= )/i, '$1')
    .replace(/^\S+/, (w) => (/^(nikon|samsung|canon|sony|apple|fujifilm|panasonic|olympus|xiaomi|huawei|google|pentax|leica)$/i.test(w) ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w));

  function timeline(photos) {
    const box = el('div');
    let by = pref('by') || 'taken', unit = pref('unit') || 'year';
    const draw = () => {
      const days = photos.map((p) => p[by]).filter(Boolean).sort(), keys = [];
      if (days.length) {
        let y = +days[0].slice(0, 4), m = unit === 'year' ? 0 : +days[0].slice(5, 7);
        const end = days[days.length - 1], ey = +end.slice(0, 4), em = +end.slice(5, 7);
        while (keys.length < 1200 && (y < ey || (y === ey && (unit === 'year' || m <= em)))) {
          keys.push(unit === 'year' ? String(y) : y + '-' + p2(m));
          if (unit === 'year') y++; else if (++m > 12) { m = 1; y++; }
        }
      }
      const name = (k) => (unit === 'year' ? k : new Date(k + '-15').toLocaleDateString('en', { month: 'long', year: 'numeric' }));
      const cols = keys.map((k, i) => [name(k), days.filter((d) => d.startsWith(k)).length, unit === 'year' ? k : k.endsWith('-01') || !i ? k.slice(0, 4) : '']);
      const no = photos.length - days.length;
      box.replaceChildren(...(cols.length ? columns(cols, 'photo', unit === 'year') : [el('p', { className: 'ml-sub', textContent: 'No dates yet.' })]),
        no ? el('p', { className: 'ml-sub', textContent: many(no, 'photo') + (by === 'taken' ? ' without a date, or with the date hidden on its page.' : ' not published yet.') }) : '');
    };
    draw();
    return section('Photos over time', box, [
      choice('Date', [['taken', 'Date taken'], ['added', 'Date added to the site']], by, (v) => { by = v; pref('by', v); draw(); }),
      choice('Step', [['year', 'By year'], ['month', 'By month']], unit, (v) => { unit = v; pref('unit', v); draw(); })]);
  }

  function shared(photos, open) {
    const nets = Object.keys(NETS).filter((n) => photos.some((p) => p.links[n]));
    const box = el('div');
    let show = 'all';
    const draw = () => {
      const l = photos.filter((p) => (show === 'all' ? true : show === 'none' ? !Object.keys(p.links).length : !p.links[show]));
      box.replaceChildren(
        el('div', { className: 'st-grid' }, bars('Photos on each site', nets.map((n) => [NETS[n], photos.filter((p) => p.links[n]).length]).sort((a, b) => b[1] - a[1]), photos.length, 'photo', 20)),
        el('div', { className: 'ml-scroll' }, el('table', { className: 'st-matrix' }, [
          el('thead', {}, el('tr', {}, [el('th', { textContent: many(l.length, 'photo') })].concat(nets.map((n) => el('th', { textContent: NETS[n] }))))),
          el('tbody', {}, l.map((p) => el('tr', {}, [el('td', {}, el('button', { type: 'button', className: 'st-link', textContent: p.title, onclick: () => open(p) }))].concat(nets.map((n) => el('td', {},
            p.links[n] ? (/^https?:/.test(p.links[n]) ? el('a', { href: p.links[n], target: '_blank', rel: 'noopener', textContent: '✓', ariaLabel: p.title + ' on ' + NETS[n] }) : '✓') : el('span', { className: 'no', textContent: '–', ariaLabel: 'No' })))))))])));
    };
    draw();
    return section('On other sites', [box, el('p', { className: 'ml-sub', textContent: 'From "Links to this photo on other sites" in each photo. Telegram is filled in by itself. A tick opens the post.' })],
      [choice('Show', [['all', 'All photos'], ['none', 'On no other site']].concat(nets.map((n) => [n, 'Not on ' + NETS[n]])), show, (v) => { show = v; draw(); })]);
  }

  function missing(photos, open) {
    const kinds = [['Description', (p) => !p.description], ['Image description (alt)', (p) => !p.alt], ['Tags', (p) => !p.tags.length], ['Location', (p) => !p.location], ['Links to other sites', (p) => !Object.keys(p.links).length], ['Date taken', (p) => !p.taken]];
    const rows = kinds.map((k) => [k[0], photos.filter(k[1])]).filter((r) => r[1].length);
    return section('What is missing', rows.length ? rows.map((r) => el('details', { className: 'st-miss' }, [
      el('summary', {}, [el('span', { textContent: r[0] }), el('b', { textContent: r[1].length + ' of ' + photos.length })]),
      el('p', {}, r[1].map((p) => el('button', { type: 'button', className: 'st-link', textContent: p.title, onclick: () => open(p) })))])) : el('p', { className: 'ml-sub', textContent: 'Every photo is complete.' }));
  }

  function visits(photos, open) {
    const box = el('div');
    let days = pref('days') || '30';
    const country = (c) => { try { return c.length === 2 ? new Intl.DisplayNames(['en'], { type: 'region' }).of(c) : c || 'Unknown'; } catch (e) { return c; } };
    const help = (msg) => box.replaceChildren(
      el('p', { textContent: msg }),
      el('p', { className: 'ml-sub', textContent: 'The steps are in SETUP-CMS-fa.html, under «آمار بازدید».' }));
    const draw = async () => {
      box.replaceChildren(el('p', { className: 'ml-sub', textContent: 'Loading…' }));
      let d;
      try {
        const r = await fetch((await S.conf).login + '/stats?days=' + days, { headers: { Authorization: 'Bearer ' + S.token() }, cache: 'no-store' });
        d = await r.json();
      } catch (e) { help('Visits are not connected yet. The login Worker on Cloudflare needs its new version once.'); return; }
      if (d.error === 'setup') { help('The Worker is ready, but it still needs CF_ACCOUNT_ID and CF_ANALYTICS_TOKEN.'); return; }
      if (d.error) { box.replaceChildren(el('p', { className: 'bad', textContent: 'Cloudflare: ' + d.error })); return; }
      const by = {}; d.days.forEach((x) => { by[x.name] = x; });
      const cols = [];
      for (let i = +days - 1; i >= 0; i--) {
        const t = new Date(Date.now() - i * 864e5), k = t.toISOString().slice(0, 10);
        cols.push([t.toLocaleDateString('en', { day: 'numeric', month: 'long', timeZone: 'UTC' }), by[k] ? by[k].views : 0, i % Math.ceil(days / 6) === 0 ? t.toLocaleDateString('en', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '']);
      }
      const paths = {};  // /photo/x/ and /photo/x are one page
      d.pages.forEach((x) => { const m = /^\/photo\/([^/]+)/.exec(x.name), k = m ? m[1] : ''; if (k) paths[k] = (paths[k] || 0) + x.views; });
      const top = Object.entries(paths).map((x) => { const p = photos.find((q) => q.slug === x[0]); return [p ? p.title : x[0], x[1], p && (() => open(p))]; }).sort((a, b) => b[1] - a[1]);
      const list = (l, f) => tallyViews(l.map((x) => [f ? f(x.name) : x.name, x.views]));
      const sum = (k) => d.days.reduce((s, x) => s + x[k], 0);
      box.replaceChildren(
        el('div', { className: 'st-tiles' }, [tile('Visits', sum('visits'), 'Somebody came from another site or typed the address'), tile('Page views', sum('views')), tile('Views of photos', top.reduce((s, x) => s + x[1], 0))]),
        el('h4', { textContent: 'Page views a day' }), ...columns(cols, 'view'),
        el('div', { className: 'st-grid after' }, [bars('Most viewed photos', top, 0, 'view', 10), bars('Visits came from', list(d.referers.map((x) => ({ name: x.name, views: x.visits })).filter((x) => x.views && x.name !== location.hostname), (n) => n || 'Direct, or unknown'), 0, 'visit'),
          bars('Countries', list(d.countries, country), 0, 'view'), bars('Devices', list(d.devices, (n) => n && n[0].toUpperCase() + n.slice(1)), 0, 'view')]),
        el('p', { className: 'ml-sub', textContent: 'From Cloudflare Web Analytics. It uses no cookies and rounds numbers; visitors with an ad blocker are not counted.' }));
    };
    const tallyViews = (l) => { const m = {}; l.forEach((x) => { m[x[0]] = (m[x[0]] || 0) + x[1]; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
    draw();
    const link = (href, t) => el('a', { className: 'st-out', href: href, target: '_blank', rel: 'noopener', textContent: t });
    return section('Visits', [box, el('p', { className: 'st-outs' }, [link('https://dash.cloudflare.com/?to=/:account/web-analytics', 'Open Cloudflare'), link('https://search.google.com/search-console', 'Open Google Search Console')])],
      [choice('Days', [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days']], days, (v) => { days = v; pref('days', v); draw(); })]);
  }

  // data: {photos, titles (category file name -> title), posted (Telegram), channel}; open(photo) opens its form
  S.drawStats = async function (body, data, open) {
    const extra = await fetch('stats.json', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({}));
    const photos = data.photos.map((p) => {
      const x = extra[p.slug] || {}, links = Object.assign({}, p.links), t = data.posted[p.slug];
      if (t && !links.telegram) links.telegram = data.channel ? 'https://t.me/' + data.channel + '/' + t.message_id : 'yes';
      return Object.assign({}, p, { links: links, taken: p.when || x.taken || '', added: x.added || '', camera: camera(p.cam || x.camera || '') });
    }).sort((a, b) => (b.taken || '').localeCompare(a.taken || ''));
    const n = photos.length, some = (f) => photos.filter(f).length;
    const places = tally(photos.map((p) => p.location)), tags = tally([].concat(...photos.map((p) => Array.from(new Set(p.tags.map((t) => t.toLowerCase()))))));
    body.replaceChildren(
      el('div', { className: 'st-tiles' }, [tile('Photos', n), tile('Featured', some((p) => p.featured)), tile('Hidden', some((p) => p.hidden)),
        tile('On other sites', some((p) => Object.keys(p.links).length)), tile('Places', places.length), tile('Tags', tags.length)]),
      timeline(photos),
      section('What the photos are', el('div', { className: 'st-grid' }, [
        bars('Category', tally(photos.map((p) => data.titles[p.category] || p.category || 'No category')), n), bars('Place', places, n), bars('Tag', tags, n), bars('Camera', tally(photos.map((p) => p.camera || 'Not known, or hidden on the page')), n)])),
      shared(photos, open), missing(photos, open), visits(photos, open));
  };
})();
