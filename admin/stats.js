// The pages "Visits" and "Photo statistics" (see pages.js).
// Photos come live from the repository; camera data and "added" dates from admin/stats.json, which build.py writes at every publish.
// Visits come from Cloudflare Web Analytics through the login Worker (worker/worker.js, /stats?days=N, at most 90).
(function () {
  const S = window.Studio, el = S.el, many = S.many, choice = S.choice, open = S.openPhoto;
  const NETS = { telegram: 'Telegram', instagram: 'Instagram', '500px': '500px', x: 'X', flickr: 'Flickr', vsco: 'VSCO', unsplash: 'Unsplash', behance: 'Behance', pinterest: 'Pinterest', threads: 'Threads', facebook: 'Facebook', tiktok: 'TikTok', youtube: 'YouTube' };
  const p2 = (n) => String(n).padStart(2, '0');

  // ---------------------------------------------------------------- parts
  const tile = (label, value, small) => el('div', { className: 'st-tile' }, [el('span', { textContent: label }), el('b', { textContent: typeof value === 'number' ? value.toLocaleString('en') : value }), small && el('small', { textContent: small })]);
  const tiles = (l) => el('div', { className: 'st-tiles' }, l);
  const section = (title, kids, side) => el('section', { className: 'st-sec' }, [title && el('div', { className: 'st-head' }, [el('h3', { textContent: title })].concat(side || []))].concat(kids));
  const thumb = (p) => (p && S.thumbs[p.slug] ? el('img', { className: 'pg-thumb', src: S.thumbs[p.slug], alt: '', loading: 'lazy' }) : el('span', { className: 'pg-thumb' }));
  const strip = (l) => el('div', { className: 'pg-strip' }, l.map((p) => el('button', { type: 'button', onclick: () => open(p) }, [S.thumbs[p.slug] && el('img', { src: S.thumbs[p.slug], alt: '', loading: 'lazy' }), p.title])));
  const note = (t) => el('p', { className: 'ml-sub', textContent: t });
  // rows: [[name, number, onclick]], in the order to show
  function bars(title, rows, total, word, max) {
    const top = Math.max(1, ...rows.map((r) => r[1])), cut = rows.slice(0, max || 8);
    return el('div', { className: 'st-card' }, [title && el('h4', { textContent: title }),
      el('table', { className: 'st-bars' }, cut.map((r) => {
        const b = el('i'); b.style.width = r[1] / top * 100 + '%';
        const name = r[2] ? el('button', { type: 'button', className: 'st-link', textContent: r[0], onclick: r[2] }) : r[0];
        return el('tr', { title: r[0] + ': ' + many(r[1], word || 'photo') + (total ? ', ' + Math.round(r[1] / total * 100) + '%' : '') }, [el('td', {}, name), el('td', {}, el('div', {}, b)), el('td', { textContent: r[1].toLocaleString('en') })]);
      })),
      !rows.length && note('Nothing yet.'), rows.length > cut.length && note('and ' + (rows.length - cut.length) + ' more')]);
  }
  // cols: [[full name, number, text under the column or '']]
  function columns(cols, word, caps) {
    const top = Math.max(1, ...cols.map((c) => c[1])), read = el('p', { className: 'ml-sub st-read' });
    const best = cols.reduce((a, c) => (c[1] > a[1] ? c : a), cols[0]);
    const rest = () => { read.textContent = cols.length && best[1] ? 'Most: ' + best[0] + ', ' + many(best[1], word) : ''; };
    const plot = el('div', { className: 'st-cols' + (cols.length > 14 ? ' thin' : '') }, cols.map((c) => {
      const i = el('i'); i.style.height = c[1] / top * 100 + '%';
      const b = el('button', { type: 'button', ariaLabel: c[0] + ': ' + many(c[1], word) }, [el('span', { className: 'st-plot' }, [caps && c[1] ? el('em', { textContent: c[1] }) : '', i]), el('small', { textContent: c[2] })]);
      b.onmouseenter = b.onfocus = b.onclick = () => { read.textContent = c[0] + ': ' + many(c[1], word); };
      b.onmouseleave = b.onblur = rest;
      return b;
    }));
    rest();
    return [read, el('div', { className: 'ml-scroll' }, plot)];
  }
  // One year as squares, a column a week from Monday, darker = more photos. days: {'2026-12-29': [photo, ...]}
  function calendar(year, days, open1) {
    const at = (n) => new Date(Date.UTC(year, 0, 1 + n)), first = (at(0).getUTCDay() + 6) % 7, len = Math.round((Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 864e5);
    const read = el('p', { className: 'ml-sub st-read' }), cells = [], months = [], today = new Date().toISOString().slice(0, 10);
    const full = (d) => d.toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    let sum = 0, active = 0;
    for (let i = 0; i < len; i++) {
      const d = at(i), k = d.toISOString().slice(0, 10), l = days[k] || [], n = l.length, text = full(d) + ': ' + (n ? many(n, 'photo') : 'no photos');
      const c = el(n ? 'button' : 'i', { className: 'l' + (n > 4 ? 4 : n > 2 ? 3 : n) + (k === today ? ' now' : ''), title: text });
      if (n) { c.type = 'button'; c.setAttribute('aria-label', text); c.onclick = () => { c.parentElement.querySelectorAll('.at').forEach((x) => x.classList.remove('at')); c.classList.add('at'); open1(full(d), l); }; sum += n; active++; }
      c.style.gridColumn = Math.floor((i + first) / 7) + 2; c.style.gridRow = (i + first) % 7 + 2;
      if (d.getUTCDate() === 1) { const m = el('small', { textContent: d.toLocaleDateString('en', { month: 'short', timeZone: 'UTC' }) }); m.style.gridColumn = (Math.floor((i + first) / 7) + 2) + ' / span 4'; m.style.gridRow = 1; months.push(m); }
      cells.push(c);
    }
    ['Mon', 'Wed', 'Fri'].forEach((w, i) => { const s = el('small', { textContent: w }); s.style.gridColumn = 1; s.style.gridRow = i * 2 + 2; months.push(s); });
    read.textContent = many(sum, 'photo') + ' in ' + year + (sum ? ', on ' + many(active, 'day') : '');
    return [read, el('div', { className: 'ml-scroll' }, el('div', { className: 'st-cal' }, months.concat(cells))),
      el('p', { className: 'st-key ml-sub' }, ['Less '].concat([0, 1, 2, 3, 4].map((n) => el('i', { className: 'l' + n, title: ['No photos', '1 photo', '2 photos', '3 or 4 photos', '5 photos or more'][n] })), [' More']))];
  }
  const tally = (l) => { const m = {}; l.forEach((x) => { if (x) m[x] = (m[x] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])); };
  const num = (s) => parseFloat(String(s).replace(/^\D+/, '')) || 0;
  const byNumber = (l) => l.sort((a, b) => num(a[0]) - num(b[0]));
  // "NIKON CORPORATION NIKON D5300" and "Nikon D5300" are one camera
  const camera = (c) => c.replace(/\/.*$/, '').replace(/ (corporation|corp\.?|co\.?,? ?ltd\.?)(?= |$)/i, '').trim().replace(/^(\S+) \1(?= )/i, '$1')
    .replace(/^\S+/, (w) => (/^(nikon|samsung|canon|sony|apple|fujifilm|panasonic|olympus|xiaomi|huawei|google|pentax|leica)$/i.test(w) ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w));

  // ---------------------------------------------------------------- the photos
  const read = () => S.keep('photos', async () => {
    const head = await S.headSha();
    const r = await Promise.all([S.categoryTitles(head), S.fileText(head, 'content/telegram-posted.json'), S.fileText(head, 'content/settings.yml'), fetch('stats.json', { cache: 'no-store' }).then((x) => x.json()).catch(() => ({})), S.load()]);
    const posted = JSON.parse(r[1] || '{}'), channel = (S.ymap(r[2] || '', 'social').telegram || '').replace(/^.*\//, '').replace(/^@/, '');
    return S.photos.filter((p) => !p.draft).map((p) => {
      const x = r[3][p.slug] || {}, links = Object.assign({}, p.links), t = posted[p.slug];
      if (t && !links.telegram) links.telegram = channel ? 'https://t.me/' + channel + '/' + t.message_id : 'yes';
      return Object.assign({}, x, p, { links: links, taken: p.when || x.taken || '', added: x.added || '', camera: camera(p.cam || x.camera || ''), cat: r[0][p.category] || p.category || 'No category' });
    }).sort((a, b) => (b.taken || '').localeCompare(a.taken || ''));
  });
  const shared = (p) => Object.keys(p.links).length > 0;
  const country = (p) => (p.location.includes(',') ? p.location.split(',').pop().trim() : '');
  const tagsOf = (l) => tally([].concat(...l.map((p) => Array.from(new Set(p.tags.map((t) => t.toLowerCase()))))));
  const WANT = [['Description', (p) => !p.description], ['Image description (alt)', (p) => !p.alt], ['Tags', (p) => !p.tags.length], ['Location', (p) => !p.location], ['Links to other sites', (p) => !shared(p)], ['Date taken', (p) => !p.taken]];

  function yearCard(l) {  // the year calendar with its two menus; a click on a day lists its photos
    const out = el('div'), head = el('span', { className: 'ml-row', style: 'margin:0' });
    let by = S.pref('calby') || 'taken', year = 0;
    const draw = () => {
      const days = {}, now = new Date().getFullYear();
      l.forEach((p) => { if (p[by]) (days[p[by].slice(0, 10)] = days[p[by].slice(0, 10)] || []).push(p); });
      const years = Array.from(new Set(Object.keys(days).map((d) => +d.slice(0, 4)).concat(now))).sort((a, b) => b - a);
      if (!years.includes(year)) year = years.find((y) => Object.keys(days).some((d) => +d.slice(0, 4) === y)) || now;
      const list = el('div', { className: 'st-day' });
      out.replaceChildren(...calendar(year, days, (name, photos) => list.replaceChildren(el('h4', { textContent: name }), strip(photos))), list);
      head.replaceChildren(choice('Date', [['taken', 'Date taken'], ['added', 'Date added to the site']], by, (v) => { by = v; S.pref('calby', v); year = 0; draw(); }),
        choice('Year', years.map((y) => [String(y), String(y)]), String(year), (v) => { year = +v; draw(); }));
    };
    draw();
    return section('The year in photos', out, head);
  }

  S.pages.photos = async (box) => {
    const l = await read(), some = (f) => l.filter(f).length, now = new Date().toISOString();
    const recent = l.filter((p) => p.added).sort((a, b) => b.added.localeCompare(a.added)).slice(0, 6);
    const full = Math.round(100 - WANT.reduce((s, w) => s + some(w[1]), 0) / Math.max(1, l.length * WANT.length) * 100);
    box.append(
      tiles([tile('Photos', l.length), tile('Added this month', some((p) => p.added.startsWith(now.slice(0, 7)))), tile('Taken this year', some((p) => p.taken.startsWith(now.slice(0, 4)))), tile('Featured', some((p) => p.featured)), tile('Hidden', some((p) => p.hidden))]),
      tiles([tile('Categories', tally(l.map((p) => p.category)).length), tile('Places', tally(l.map((p) => p.location)).length), tile('Countries', tally(l.map(country)).length), tile('On other sites', some(shared)), tile('Filled in', full + '%')]),
      yearCard(l),
      section('Newest on the site', strip(recent)),
      section('', el('div', { className: 'st-grid' }, [bars('Categories', tally(l.map((p) => p.cat)), l.length), bars('Places', tally(l.map((p) => p.location)), l.length, '', 5)])));
  };

  S.pages['photos.time'] = async (box, t) => {
    const photos = await read(), out = el('div');
    let by = S.pref('by') || 'taken', unit = S.pref('unit') || 'year';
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
      const month = (n, w) => new Date(2024, n, 15).toLocaleDateString('en', { month: w });
      const year = Array.from({ length: 12 }, (_, i) => [month(i, 'long'), days.filter((d) => +d.slice(5, 7) === i + 1).length, month(i, 'short')]);
      const no = photos.length - days.length;
      out.replaceChildren(
        section(unit === 'year' ? 'Photos a year' : 'Photos a month', (cols.length ? columns(cols, 'photo', unit === 'year') : [note('No dates yet.')]).concat(no ? note(many(no, 'photo') + (by === 'taken' ? ' without a date, or with the date hidden on its page.' : ' not published yet.')) : [])),
        section('Time of the year, all years together', columns(year, 'photo', true)));
    };
    t.side([choice('Date', [['taken', 'Date taken'], ['added', 'Date added to the site']], by, (v) => { by = v; S.pref('by', v); draw(); }),
      choice('Step', [['year', 'By year'], ['month', 'By month']], unit, (v) => { unit = v; S.pref('unit', v); draw(); })]);
    draw(); box.append(out);
  };

  S.pages['photos.subjects'] = async (box) => {
    const l = await read(), n = l.length;
    box.append(el('div', { className: 'st-grid' }, [bars('Category', tally(l.map((p) => p.cat)), n, '', 15), bars('Place', tally(l.map((p) => p.location)), n, '', 15), bars('Country', tally(l.map(country)), n), bars('Tag', tagsOf(l), n, '', 15), bars('Shape', tally(l.map((p) => p.shape)), n)]));
  };
  S.pages['photos.camera'] = async (box) => {
    const l = await read(), n = l.length, no = l.filter((p) => !p.camera).length;
    box.append(el('div', { className: 'st-grid' }, [bars('Camera', tally(l.map((p) => p.camera)), n, '', 12), bars('Lens', tally(l.map((p) => p.lens)), n, '', 12), bars('Focal length', byNumber(tally(l.map((p) => p.focal))), n, '', 12), bars('Aperture', byNumber(tally(l.map((p) => p.aperture))), n, '', 12), bars('ISO', byNumber(tally(l.map((p) => p.iso))), n, '', 12)]),
      no ? el('p', { className: 'ml-sub', style: 'margin-top:22px', textContent: many(no, 'photo') + ' without camera data, or with it hidden on the page.' }) : '');
  };

  S.pages['photos.shared'] = async (box, t) => {
    const photos = await read(), nets = Object.keys(NETS).filter((n) => photos.some((p) => p.links[n])), table = el('div', { className: 'ml-scroll' });
    const draw = (show) => {
      const l = photos.filter((p) => (show === 'all' ? true : show === 'none' ? !shared(p) : !p.links[show]));
      table.replaceChildren(el('table', { className: 'st-matrix' }, [
        el('thead', {}, el('tr', {}, [el('th', { textContent: many(l.length, 'photo') })].concat(nets.map((n) => el('th', { textContent: NETS[n] }))))),
        el('tbody', {}, l.map((p) => el('tr', {}, [el('td', {}, el('button', { type: 'button', className: 'st-link', textContent: p.title, onclick: () => open(p) }))].concat(nets.map((n) => el('td', {},
          p.links[n] ? (/^https?:/.test(p.links[n]) ? el('a', { href: p.links[n], target: '_blank', rel: 'noopener', textContent: '✓', ariaLabel: p.title + ' on ' + NETS[n] }) : '✓') : el('span', { className: 'no', textContent: '–', ariaLabel: 'No' })))))))]));
    };
    t.side(choice('Show', [['all', 'All photos'], ['none', 'On no other site']].concat(nets.map((n) => [n, 'Not on ' + NETS[n]])), 'all', draw));
    draw('all');
    box.append(section('', bars('Photos on each site', nets.map((n) => [NETS[n], photos.filter((p) => p.links[n]).length]).sort((a, b) => b[1] - a[1]), photos.length, '', 20)),
      table, note('From "Links to this photo on other sites" in each photo. Telegram is filled in by itself. A tick opens the post.'));
  };

  S.pages['photos.missing'] = async (box) => {
    const l = await read(), rows = WANT.map((k) => [k[0], l.filter(k[1])]).filter((r) => r[1].length);
    box.append(...(rows.length ? rows.map((r) => section(r[0] + ': ' + r[1].length + ' of ' + l.length, strip(r[1]))) : [note('Every photo is complete.')]));
  };

  // ---------------------------------------------------------------- visits
  const fetchDays = (days) => S.keep('visits' + days, async () => {
    let r;
    try {
      const a = await fetch((await S.conf).login + '/stats?days=' + days, { headers: { Authorization: 'Bearer ' + S.token() }, cache: 'no-store' });
      r = await a.json();
    } catch (e) { throw new Error('The visits could not be read. Is the connection to Cloudflare open? The steps to connect it are in SETUP-CMS-fa.html, under «آمار بازدید».'); }
    if (r.error === 'setup') throw new Error('The Worker still needs CF_ACCOUNT_ID and CF_ANALYTICS_TOKEN. The steps are in SETUP-CMS-fa.html, under «آمار بازدید».');
    if (r.error) throw new Error('Cloudflare: ' + r.error);
    return r;
  });
  const views = (d) => {  // page name -> views; /photo/x/ and /photo/x are one page
    const m = {};
    d.pages.forEach((x) => { const a = /^\/photo\/([^/]+)/.exec(x.name); if (a) m[a[1]] = (m[a[1]] || 0) + x.views; });
    return m;
  };
  const adding = (l) => { const m = {}; l.forEach((x) => { m[x[0]] = (m[x[0]] || 0) + x[1]; }); return Object.entries(m).filter((x) => x[1]).sort((a, b) => b[1] - a[1]); };
  const day = (back) => new Date(Date.now() - back * 864e5).toISOString().slice(0, 10);
  const where = (c) => { try { return c.length === 2 ? new Intl.DisplayNames(['en'], { type: 'region' }).of(c) : c || 'Unknown'; } catch (e) { return c; } };
  const total = (l, k) => l.reduce((s, x) => s + x[k], 0);
  const period = (t) => {
    const d = S.pref('days') || '30';
    t.side(choice('Days', [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days']], d, (v) => { S.pref('days', v); t.again(); }));
    return +d;
  };
  const source = () => el('p', { className: 'ml-sub', style: 'margin-top:22px' }, ['From Cloudflare Web Analytics. It uses no cookies and rounds numbers; visitors with an ad blocker are not counted. ',
    el('a', { className: 'st-out', href: 'https://dash.cloudflare.com/?to=/:account/web-analytics', target: '_blank', rel: 'noopener', textContent: 'Open Cloudflare' }), ' · ', el('a', { className: 'st-out', href: 'https://search.google.com/search-console', target: '_blank', rel: 'noopener', textContent: 'Open Google Search Console' })]);

  S.pages.visits = async (box, t) => {
    const n = period(t), r = await Promise.all([fetchDays(n), read(), n <= 45 ? fetchDays(n * 2) : null]), d = r[0], photos = r[1];
    const first = day(n - 1), old = r[2] ? r[2].days.filter((x) => x.name < first) : null;
    const than = (k, now) => {
      if (!old) return '';
      const was = total(old, k); if (!was) return 'None in the ' + n + ' days before';
      const x = Math.round((now - was) / was * 100); return x ? Math.abs(x) + (x > 0 ? '% more' : '% less') + ' than the ' + n + ' days before' : 'Same as the ' + n + ' days before';
    };
    const v = total(d.days, 'visits'), w = total(d.days, 'views'), by = {}, seen = views(d);
    d.days.forEach((x) => { by[x.name] = x.views; });
    const cols = Array.from({ length: n }, (_, i) => {
      const k = n - 1 - i, f = (m) => new Date(day(k) + 'T12:00Z').toLocaleDateString('en', { day: 'numeric', month: m, timeZone: 'UTC' });
      return [f('long'), by[day(k)] || 0, k % Math.ceil(n / 6) === 0 ? f('short') : ''];
    });
    const top = photos.filter((p) => seen[p.slug]).sort((a, b) => seen[b.slug] - seen[a.slug]);
    box.append(
      tiles([tile('Visits', v, than('visits', v)), tile('Page views', w, than('views', w)), tile('Views of photos', Object.values(seen).reduce((a, b) => a + b, 0)), tile('Pages a visit', v ? (w / v).toFixed(1) : '-'), tile('Page views a day', Math.round(w / n))]),
      section('Page views a day', columns(cols, 'view')),
      section('', el('div', { className: 'st-grid' }, [bars('Most viewed photos', top.map((p) => [p.title, seen[p.slug], () => open(p)]), 0, 'view', 5), bars('Countries', adding(d.countries.map((x) => [where(x.name), x.views])), 0, 'view', 5)])), source());
  };

  S.pages['visits.photos'] = async (box, t) => {
    const n = period(t), r = await Promise.all([fetchDays(n), read()]), seen = views(r[0]), l = r[1].filter((p) => !p.hidden).map((p) => ({ p: p, n: seen[p.slug] || 0 })).sort((a, b) => b.n - a.n);
    const sum = total(l, 'n');
    const th = (x, c) => el('th', { textContent: x, className: c || '' });
    box.append(tiles([tile('Views of photos', sum), tile('Photos that were viewed', l.filter((x) => x.n).length + ' of ' + l.length), tile('Views a photo', l.length ? (sum / l.length).toFixed(1) : '-')]),
      section('', bars('Views by category', adding(l.map((x) => [x.p.cat, x.n])), sum, 'view', 12)),
      el('div', { className: 'ml-scroll' }, el('table', { className: 'pg-list' }, [
        el('thead', {}, el('tr', {}, [th('', 'pg-t'), th('Photo'), th('Category', 'pg-c pg-wide'), th('On the site since', 'pg-c pg-wide'), th('Views'), th('Share')])),
        el('tbody', {}, l.map((x) => el('tr', {}, [el('td', { className: 'pg-t' }, thumb(x.p)), el('td', {}, el('button', { type: 'button', className: 'st-link', textContent: x.p.title, onclick: () => open(x.p) })),
          el('td', { className: 'pg-c pg-wide', textContent: x.p.cat }), el('td', { className: 'pg-c pg-wide', textContent: x.p.added }), el('td', { textContent: x.n.toLocaleString('en') }), el('td', { textContent: sum ? Math.round(x.n / sum * 100) + '%' : '-' })])))])), source());
  };

  // The Worker counts the last N days. Months follow from that: the days since the 1st of last month minus those since the 1st of this month.
  S.pages['visits.month'] = async (box) => {
    const now = new Date(), y = now.getUTCFullYear(), m = now.getUTCMonth(), spans = [];
    for (let i = 0, n = now.getUTCDate(); n <= 90; i++, n += new Date(Date.UTC(y, m - i + 1, 0)).getUTCDate()) spans.push({ n: n, name: new Date(Date.UTC(y, m - i, 15)).toLocaleDateString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }) });
    const r = await Promise.all([read()].concat(spans.map((s) => fetchDays(s.n)))), seen = r.slice(1).map(views);
    box.append(el('div', { className: 'pg-months' }, spans.map((s, i) => {
      const l = r[0].filter((p) => !p.hidden).map((p) => [p.title, Math.max(0, (seen[i][p.slug] || 0) - (i ? seen[i - 1][p.slug] || 0 : 0)), () => open(p), p]).filter((x) => x[1]).sort((a, b) => b[1] - a[1]);
      const w = l[0], title = el('h3', { textContent: s.name + (i ? '' : ', so far') });
      if (!w) return el('div', { className: 'pg-card' }, [title, note('No photo was viewed in this month.')]);
      return el('div', { className: 'pg-card pg-month' }, [S.thumbs[w[3].slug] ? el('img', { src: S.thumbs[w[3].slug], alt: w[0] }) : el('span'),
        el('div', {}, [title, el('button', { type: 'button', className: 'st-link pg-win', textContent: w[0], onclick: w[2] }), note([many(w[1], 'view'), w[3].cat, w[3].location].filter(Boolean).join(' · ')),
          l.length > 1 && bars('After it', l.slice(1), 0, 'view', 5)])]);
    })), el('p', { className: 'ml-sub', style: 'margin-top:22px', textContent: 'The most viewed photo of each month, in UTC time. Cloudflare keeps no more than the last 90 days for this page, so older months are not shown.' }));
  };

  S.pages['visits.people'] = async (box, t) => {
    const d = await fetchDays(period(t));
    const kind = (p) => (p === '/' ? 'Home' : /^\/photo\//.test(p) ? 'Photo pages' : /^\/(category|categories)\b/.test(p) ? 'Categories' : /^\/(tag|tags)\b/.test(p) ? 'Tags' : /^\/(location|locations)\b/.test(p) ? 'Locations' : /^\/photos\b/.test(p) ? 'All photos' : /^\/admin\b/.test(p) ? 'Admin (you)' : /^\/about\b/.test(p) ? 'About' : /^\/search\b/.test(p) ? 'Search' : 'Other pages');
    box.append(el('div', { className: 'st-grid' }, [
      bars('Visits came from', adding(d.referers.filter((x) => x.name !== location.hostname).map((x) => [x.name || 'Direct, or unknown', x.visits])), 0, 'visit', 12),
      bars('Countries', adding(d.countries.map((x) => [where(x.name), x.views])), total(d.countries, 'views'), 'view', 12),
      bars('Devices', adding(d.devices.map((x) => [x.name ? x.name[0].toUpperCase() + x.name.slice(1) : 'Unknown', x.views])), total(d.devices, 'views'), 'view'),
      bars('Parts of the site', adding(d.pages.map((x) => [kind(x.name), x.views])), total(d.pages, 'views'), 'view', 12)]), source());
  };
})();
