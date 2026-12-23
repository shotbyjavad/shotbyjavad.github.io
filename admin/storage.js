// The Storage pages: what takes how much room in the public and the private repository, and ways to need less.
(function () {
  const S = window.Studio, el = S.el, mb = S.mb;
  // GitHub's limits for a free account: a Pages site and its repository 1 GB, any other repository 10 GB (recommended)
  const SITE_MAX = 1e9, SOURCE_MAX = 10e9;
  const IMG = /^img\/(.+)-[0-9a-f]{10}-(?:640\.webp|1280\.webp|\d+\.jpg)$/;
  const sum = (l, re) => l.filter((x) => !re || re.test(x.path)).reduce((s, x) => s + x.size, 0), count = (l, re) => l.filter((x) => re.test(x.path)).length;
  const pct = (a, b) => { const x = a / b * 100; return (x > 0 && x < 0.1 ? 'under 0.1' : x < 10 ? x.toFixed(1) : Math.round(x)) + '%'; };
  const button = (label, cls, fn) => el('button', { type: 'button', className: cls, textContent: label, onclick: fn });
  const cell = (t, tag) => el(tag || 'td', { textContent: t });

  const measure = () => S.keep('storage', async () => {
    const all = (ref, opt) => S.gh('/git/trees/' + ref + '?recursive=1', opt).then((t) => t.tree.filter((x) => x.type === 'blob'));
    const head = await S.headSha();
    const r = await Promise.all([all(head), all('main', { site: true }), S.gh(''), S.gh('', { site: true }), S.categoryTitles(head), S.fileText(head, 'content/settings.yml'), S.fileText(head, 'content/dates.json'), S.load()]);
    const d = { src: r[0], site: r[1], srcInfo: r[2], siteInfo: r[3], titles: r[4], cleaned: r[6] ? JSON.parse(r[6])._cleaned || '' : '', size: S.yget(r[5] || '', 'photo_size') || '2000', quality: S.yget(r[5] || '', 'photo_quality') || 'best', onSite: {} };
    d.site.forEach((x) => { const m = IMG.exec(x.path); if (m) d.onSite[m[1]] = (d.onSite[m[1]] || 0) + x.size; });  // page name -> bytes of its three pictures
    d.old = Math.max(0, d.srcInfo.size * 1024 - sum(d.src));
    return d;
  });
  const unused = () => S.files.filter((f) => !S.usedBy(f).length);

  S.pages.storage = async (box) => {
    const d = await measure(), rest = (total, rows) => total - rows.reduce((s, r) => s + r[1], 0);
    const srcSum = sum(d.src), siteSum = sum(d.site);
    const srcRows = [['Original photos (' + count(d.src, /^uploads\//) + ')', sum(d.src, /^uploads\//)], ['Logo and design files', sum(d.src, /^brand\//)], ['Texts and settings', sum(d.src, /^content\//)]];
    srcRows.push(['The program of the site', rest(srcSum, srcRows)]);
    const siteRows = [['Photos, large (' + d.size + ' px)', sum(d.site, /^img\/.*\.jpg$/)], ['Photos, medium (1280 px)', sum(d.site, /^img\/.*-1280\.webp$/)], ['Photos, small (640 px)', sum(d.site, /^img\/.*-640\.webp$/)],
      ['Pages (' + count(d.site, /\.html$/) + ')', sum(d.site, /^(?!admin\/).*\.html$/)]];
    siteRows.push(['Logo, icons, admin and the rest', rest(siteSum, siteRows)]);
    // GitHub's own figure also counts older versions, but it is updated late and can be behind the files themselves
    const srcOld = d.old, siteOld = Math.max(0, d.siteInfo.size * 1024 - siteSum);
    if (srcOld > 1e6) srcRows.push(['Older versions and deleted files' + (d.cleaned ? ' (cleared ' + d.cleaned + ', GitHub frees the room later)' : ''), srcOld]);
    if (siteOld > 1e6) siteRows.push(['Older versions', siteOld]);
    const room = (max, used, bytes, n) => {
      const x = n ? Math.max(0, Math.floor((max - used) / (bytes / n) / 10) * 10) : 0;
      return x ? 'Room for about ' + x.toLocaleString('en') + ' more photos like yours.' : '';
    };
    const card = (title, name, note, used, max, list, more) => {
      const bar = el('div', { className: 'ml-bar' + (used / max > 0.8 ? ' full' : '') }, el('i')); bar.firstChild.style.width = Math.max(0.5, Math.min(100, used / max * 100)) + '%';
      return el('section', { className: 'ml-box' }, [el('h3', { textContent: title }), el('p', { className: 'ml-sub', textContent: name }),
        el('p', { className: 'ml-size' }, [el('b', { textContent: mb(used) }), ' of ' + mb(max).replace('.0', '') + ' (' + pct(used, max) + ')']), bar,
        el('p', { className: 'ml-sub', textContent: more }),
        el('table', {}, list.filter((r) => r[1] > 0).map((r) => el('tr', {}, [cell(r[0]), cell(mb(r[1]))]))),
        el('p', { className: 'ml-sub', textContent: note })]);
    };
    box.append(
      el('div', { className: 'ml-boxes' }, [
        card('Public site', d.siteInfo.full_name, 'Visitors only get these smaller copies.', siteSum + siteOld, SITE_MAX, siteRows, room(SITE_MAX, siteSum + siteOld, sum(d.site, /^img\//), Object.keys(d.onSite).length)),
        card('Private source', d.srcInfo.full_name, 'The original photos stay here. A deleted or replaced file still takes room, as an older version.', srcSum + srcOld, SOURCE_MAX, srcRows, room(SOURCE_MAX, srcSum + srcOld, srcRows[0][1], S.files.length))
      ]),
      el('div', { className: 'ml-row' }, [button('Make it smaller', 'ml-main', () => S.go('storage.smaller')), button('See every photo', '', () => S.go('storage.files')), srcOld > 1e6 && button('Clear older versions', '', () => S.go('storage.smaller'))]),
      el('p', { className: 'ml-sub', textContent: 'Limits of a free GitHub account: 1 GB for a public site and 100 GB of visits a month, 10 GB recommended for a repository, 100 MB for one file (50 MB here). A change you just saved is counted on the public side after 1-2 minutes.' }));
  };

  // ---------------------------------------------------------------- categories and files
  const thumb = (p) => (p && S.thumbs[p.slug] ? el('img', { className: 'pg-thumb', src: S.thumbs[p.slug], alt: '', loading: 'lazy' }) : el('span', { className: 'pg-thumb' }));
  S.pages['storage.files'] = async (box, t) => {
    const d = await measure(), cats = {}, counted = {};
    const rows = S.files.map((f) => { const u = S.usedBy(f); return { f: f, p: u[0], size: f.size, site: u.reduce((s, p) => s + (d.onSite[p.slug] || 0), 0) }; });
    S.photos.forEach((p) => {
      const c = cats[p.category] = cats[p.category] || { name: d.titles[p.category] || p.category || 'No category', n: 0, src: 0, site: 0 }, r = rows.find((x) => x.f.name.toLowerCase() === p.image.toLowerCase());
      c.n++; c.site += d.onSite[p.slug] || 0;
      if (r && !counted[r.f.name]) { counted[r.f.name] = true; c.src += r.size; }
    });
    const list = Object.values(cats).sort((a, b) => b.src - a.src), free = unused();
    if (free.length) list.push({ name: 'Not used in a photo', n: free.length, src: free.reduce((s, f) => s + f.size, 0), site: 0 });
    const line = (c) => el('tr', {}, [cell(c.name), cell(c.n), cell(mb(c.src)), cell(c.site ? mb(c.site) : '-'), cell(c.site && c.src ? pct(c.site, c.src) : '-')]);
    const files = el('div', { className: 'ml-scroll' });
    const draw = () => {
      const by = S.pref('files') || 'size';
      rows.sort((a, b) => (by === 'name' ? a.f.name.localeCompare(b.f.name) : b[by] - a[by]));
      files.replaceChildren(el('table', { className: 'pg-list' }, [
        el('thead', {}, el('tr', {}, [cell('', 'th'), cell('File', 'th'), cell('Original (private)', 'th'), cell('On the site (public)', 'th')].map((x, i) => { if (!i) x.className = 'pg-t'; return x; }))),
        el('tbody', {}, rows.map((r) => el('tr', {}, [el('td', { className: 'pg-t' }, thumb(r.p)),
          el('td', {}, [el('button', { type: 'button', className: 'st-link', textContent: r.f.name, onclick: () => S.show({ file: r.f }) }), el('span', { className: 'ml-sub', textContent: r.p ? r.p.title : 'Not used in a photo' })]),
          cell(mb(r.size)), cell(r.site ? mb(r.site) : '-')])))]));
    };
    draw();
    box.append(el('section', {}, [el('h3', { textContent: 'By category' }), el('div', { className: 'ml-scroll' }, el('table', { className: 'ml-cats' }, [
      el('thead', {}, el('tr', {}, ['Category', 'Photos', 'Originals (private)', 'On the site (public)', 'Public / original'].map((x) => cell(x, 'th')))),
      el('tbody', {}, list.map(line)),
      el('tfoot', {}, line(list.reduce((a, c) => ({ name: 'Total', n: a.n + c.n, src: a.src + c.src, site: a.site + c.site }), { n: 0, src: 0, site: 0 })))]))]),
    el('section', { className: 'st-sec' }, [el('div', { className: 'st-head' }, [el('h3', { textContent: 'Every file' }), S.choice('Sort', [['size', 'Largest original'], ['site', 'Largest on the site'], ['name', 'By name']], S.pref('files') || 'size', (v) => { S.pref('files', v); draw(); })]), files]));
  };

  // ---------------------------------------------------------------- make smaller
  // share of the pictures' size compared with 2000 px / best, measured on the photos of this site
  const SHARE = { 2000: { best: 1, small: 0.72 }, 1600: { best: 0.75, small: 0.55 }, 1280: { best: 0.57, small: 0.43 } };
  function publicPart(d, t) {
    const now = sum(d.site, /^img\//), say = el('p', { className: 'pg-note' });
    let size = SHARE[d.size] ? d.size : '2000', quality = d.quality === 'small' ? 'small' : 'best';
    const was = SHARE[size][quality];
    const save = button('Use this size', 'ml-main', async () => {
      save.disabled = true; t.say('Saving…');
      try {
        await S.commit('Admin: published photos ' + size + ' px, ' + (quality === 'small' ? 'smaller files' : 'best quality'), async (head) => {
          const path = 'content/settings.yml', old = await S.fileText(head, path), n = S.yset(S.yset(old, 'photo_size', size), 'photo_quality', quality);
          return n === old ? [] : [{ path: path, content: n }];
        });
        t.again('Saved. All photos are made again; on the site in 2-3 minutes.');
      } catch (e) { save.disabled = false; t.say(e.message, true); }
    });
    const tell = () => {
      const same = SHARE[size][quality] === was;
      save.disabled = same;
      say.textContent = same ? 'The pictures on the site now take ' + mb(now) + '.' : 'Now ' + mb(now) + ', with this choice about ' + mb(now * SHARE[size][quality] / was) + '.';
    };
    tell();
    return el('section', {}, [el('h3', { textContent: 'Public site: the pictures visitors get' }),
      el('p', { className: 'pg-note', textContent: 'For all photos at once. The originals are not touched, so you can go back at any time.' }),
      el('div', { className: 'pg-form' }, [
        el('label', {}, ['Largest size', S.choice('Largest size', [['2000', '2000 px, sharpest'], ['1600', '1600 px, good on most screens'], ['1280', '1280 px, smallest']], size, (v) => { size = v; tell(); })]),
        el('label', {}, ['Quality', S.choice('Quality', [['best', 'Best'], ['small', 'Smaller files']], quality, (v) => { quality = v; tell(); })]), save]), say]);
  }

  function privatePart(t) {
    const rows = S.files.filter((f) => /\.jpe?g$/i.test(f.name) && f.size > 1.5e6).sort((a, b) => b.size - a.size).map((f) => ({ f: f, p: S.usedBy(f)[0] }));
    if (!rows.length) return el('section', {}, [el('h3', { textContent: 'Private source: the originals' }), el('p', { className: 'pg-note', textContent: 'There is no JPEG over 1.5 MB, so nothing to gain here.' })]);
    let max = 4000, busy = false;
    const info = el('p', { className: 'pg-note' });
    info.setAttribute('role', 'status');
    const keep = el('input', { type: 'checkbox', checked: true }), all = el('input', { type: 'checkbox', ariaLabel: 'All', onchange: () => { rows.forEach((r) => { r.tick.checked = all.checked; }); tell(); } });
    const picked = () => rows.filter((r) => r.tick.checked), ready = () => picked().filter((r) => r.out);
    const tell = () => {
      const p = picked(), o = ready(), left = p.filter((r) => !r.tried).length;
      all.checked = p.length === rows.length; all.indeterminate = p.length > 0 && !all.checked;
      check.disabled = busy || !left; swap.disabled = busy || !o.length || left > 0;
      swap.textContent = o.length && !left ? 'Replace ' + S.many(o.length, 'file') : 'Replace';
      if (!busy) info.textContent = !p.length ? 'Choose the photos to make smaller.' : left ? S.many(p.length, 'photo') + ', ' + mb(p.reduce((s, r) => s + r.f.size, 0)) + '. Nothing is changed until you press Replace.'
        : o.length ? mb(o.reduce((s, r) => s + r.f.size, 0)) + ' becomes ' + mb(o.reduce((s, r) => s + r.out.size, 0)) + '.' : 'These are already small enough for this size.';
    };
    const reset = () => { rows.forEach((r) => { r.out = null; r.tried = false; r.after.textContent = '-'; }); tell(); };
    const lock = (on) => { busy = on; sel.disabled = keep.disabled = all.disabled = on; rows.forEach((r) => { r.tick.disabled = on; }); };
    const check = button('See the new sizes', '', async () => {
      lock(true); tell();
      const todo = picked().filter((r) => !r.tried);
      for (let i = 0; i < todo.length && t.on(); i++) {
        const r = todo[i];
        info.textContent = 'Trying ' + (i + 1) + ' of ' + todo.length + '…'; r.after.textContent = '…';
        try {
          const old = new File([await S.original(r.f)], r.f.name, { type: 'image/jpeg' }), s = await S.smaller(old, max, 0.9);
          r.out = s === old ? null : s; r.tried = true; r.after.textContent = r.out ? mb(s.size) : 'stays';
        } catch (e) { r.after.textContent = '-'; r.tick.checked = false; t.say(r.f.name + ': ' + e.message, true); }
      }
      lock(false); tell();
    });
    const swap = button('Replace', 'ml-main', async () => {
      const go = ready();
      if (!window.confirm('Replace ' + S.many(go.length, 'original') + ' in the private repository with the smaller version?' + (keep.checked ? '\n\nThe full-size files are saved on this computer first.' : '\n\nYou chose NOT to save the full-size files first.'))) return;
      lock(true); tell();
      try {
        if (keep.checked) for (const r of go) {
          const a = el('a', { href: URL.createObjectURL(await S.original(r.f)), download: r.f.name }); a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 60000);
          await new Promise((ok) => setTimeout(ok, 400));
        }
        for (let i = 0; i < go.length; i++) { info.textContent = 'Uploading ' + (i + 1) + ' of ' + go.length + '…'; go[i].sha = go[i].sha || await S.uploadBlob(go[i].out); }
        let n = 0;
        await S.commit('Admin: make ' + S.many(go.length, 'original') + ' smaller' + (go.some((r) => r.p) ? '' : ' [skip ci]'), async (head) => {
          const is = await S.list(head, 'uploads');  // a file that was changed meanwhile is left alone
          const ch = go.filter((r) => is.some((x) => x.path === r.f.name && x.sha === r.f.sha)).map((r) => ({ path: 'uploads/' + r.f.name, sha: r.sha }));
          n = ch.length; return ch;
        });
        t.again(S.many(n, 'original') + (n === 1 ? ' is' : ' are') + ' smaller now.');
      } catch (e) { lock(false); tell(); t.say(e.message, true); }
    });
    const sel = S.choice('Longest side', [['4000', '4000 px, enough for prints'], ['3000', '3000 px'], ['2000', '2000 px, only as large as the site']], '4000', (v) => { max = +v; reset(); });
    const table = el('table', { className: 'pg-list' }, [
      el('thead', {}, el('tr', {}, [el('th', { className: 'pg-t', style: 'width:34px' }, all), el('th', { className: 'pg-c', textContent: 'File' }), cell('Now', 'th'), cell('After', 'th')])),
      el('tbody', {}, rows.map((r) => {
        r.tick = el('input', { type: 'checkbox', id: 'sm-' + r.f.name, onchange: () => { tell(); } }); r.after = cell('-');
        return el('tr', {}, [el('td', { className: 'pg-t', style: 'width:34px' }, r.tick), el('td', {}, el('label', { htmlFor: r.tick.id, textContent: r.f.name }, el('span', { className: 'ml-sub', textContent: r.p ? r.p.title : 'Not used in a photo' }))), cell(mb(r.f.size)), r.after]);
      }))]);
    tell();
    return el('section', {}, [el('h3', { textContent: 'Private source: the originals' }),
      el('p', { className: 'pg-note', textContent: 'Puts a smaller version, with its camera data, in place of the original. The site looks the same.' }),
      el('p', { className: 'pg-note', textContent: 'GitHub keeps the old version in the history. So the files get smaller now, but the repository itself only after you clear the older versions, below.' }),
      el('div', { className: 'pg-form' }, [el('label', {}, ['Longest side', sel]), check, swap]),
      el('label', { className: 'pg-tick' }, [keep, 'First save the full-size files on this computer']), info, table]);
  }

  // Started here, done by .github/workflows/clean-history.yml (tools/clean_history.py)
  const FLOW = '/actions/workflows/clean-history.yml';
  function historyPart(d, t) {
    const info = el('p', { className: 'pg-note' }), wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    info.setAttribute('role', 'status');
    const lastRun = async () => (await S.gh(FLOW + '/runs?per_page=1')).workflow_runs[0];
    const go = button('Clear older versions', 'ml-del', async () => {
      if (!window.confirm('Remove all older versions from the private repository?\n\nThe photos, texts and settings of today stay exactly as they are, and so does the site. You can no longer go back to how a photo or text was before today.')) return;
      go.disabled = true; info.textContent = 'Starting…';
      try {
        const before = await lastRun();
        if (before && before.status !== 'completed') { await follow(null); return; }
        await S.gh(FLOW + '/dispatches', { method: 'POST', body: { ref: 'main', inputs: { really: 'yes' } }, raw: true });
        await follow(before);
      } catch (e) { failed(e); }
    });
    const failed = (e) => { info.textContent = ''; go.disabled = false; t.say(e.message, true); };
    async function follow(before) {
      for (let i = 0; i < 150 && t.on(); i++) {
        await wait(i ? 8000 : 4000);
        const r = await lastRun().catch(() => null);
        if (!r || (before && r.id === before.id)) continue;
        if (r.status !== 'completed') { info.textContent = 'Working, about 2 minutes. Please do not save anything until it is done.'; continue; }
        if (r.conclusion === 'success') { t.again('Done: the older versions are removed. GitHub frees the room later, so the number here can stay the same for days or weeks.'); return; }
        throw new Error('It did not work, and nothing was removed. Try again in a few minutes.');
      }
      if (t.on()) info.textContent = 'This takes longer than usual. Look again in a few minutes.';
    }
    // still busy from before this page was opened (or left): show that, instead of a button that starts it twice
    lastRun().then((r) => {
      if (!r || r.status === 'completed' || go.disabled) return;
      go.disabled = true; info.textContent = 'Working, about 2 minutes. Please do not save anything until it is done.';
      follow(null).catch(failed);
    }, () => {});
    return el('section', {}, [el('h3', { textContent: 'Private source: older versions and deleted files' }),
      el('p', { className: 'pg-note', textContent: 'Every photo you replaced or deleted is still kept here. ' + (d.old > 1e6 ? 'GitHub counts about ' + mb(d.old) + ' of it now.' : 'GitHub counts almost nothing of it now.') + (d.cleaned ? ' Last cleared on ' + d.cleaned + '.' : '') }),
      el('p', { className: 'pg-note', textContent: 'Clearing does not change the site, the photos or their dates. It is worth it after you replaced or deleted many large photos. The saved releases (v1.0 to v1.2.1) stay. A copy of the older versions is kept for 30 days, in case something has to come back.' }),
      el('div', { className: 'ml-row' }, go), info]);
  }

  function more(d, t) {
    const row = (title, note, act) => el('div', { className: 'ml-tip' }, [el('div', {}, [el('b', { textContent: title }), el('p', { className: 'ml-sub', textContent: note })]), act]);
    const on = el('input', { type: 'checkbox', checked: S.shrinkOn(), onchange: () => { try { localStorage.setItem('admin-shrink', on.checked ? '1' : '0'); } catch (e) {} } });
    on.setAttribute('role', 'switch'); on.ariaLabel = 'Make new photos smaller';
    const free = unused(), design = sum(d.src, /^brand\//);
    return el('section', { className: 'ml-tips' }, [el('h3', { textContent: 'From now on' }),
      row('Make new photos smaller before upload', 'JPEGs over 4000 pixels are saved at 4000, with their camera data. This saves room in the history too, so it helps the most. Keep the original on your computer. For this device only.', on),
      free.length && row('Delete unused files: ' + free.length + ', ' + mb(free.reduce((s, f) => s + f.size, 0)), 'They are in the library but in no photo.', button('Delete all', 'ml-del', async (e) => {
        const names = free.map((f) => f.name);
        if (!window.confirm('Delete ' + (names.length === 1 ? 'this file' : 'these ' + names.length + ' files') + '?\n\n' + names.slice(0, 12).join('\n') + (names.length > 12 ? '\n…' : ''))) return;
        e.target.disabled = true; t.say('Deleting…');
        try { const n = await S.removeFree(names); t.again(S.many(n, 'file') + (n === 1 ? ' was' : ' were') + ' deleted.'); } catch (x) { e.target.disabled = false; t.say(x.message, true); }
      })),
      design > 5e6 && row('Logo and design files: ' + mb(design), 'The PSD files in brand/source are not used by the site. Keep new ones on your computer or a cloud drive instead.')]);
  }
  S.pages['storage.smaller'] = async (box, t) => { const d = await measure(); box.append(publicPart(d, t), privatePart(t), historyPart(d, t), more(d, t)); };
})();
