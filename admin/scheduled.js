// The page "Scheduled" (see pages.js): photos whose "Publish on" time is still to come, and those that came online that way.
(function () {
  const S = window.Studio, el = S.el;
  const full = (d) => d.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const left = (ms) => { const m = Math.round(ms / 6e4), h = Math.round(m / 60), n = m < 60 ? [m, 'minute'] : h < 48 ? [h, 'hour'] : [Math.round(h / 24), 'day']; return 'in ' + S.many(Math.max(1, n[0]), n[1]); };
  // written without a time zone = UTC, as in build.py
  const time = (s) => { const d = new Date(/T.*(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : s.replace(' ', 'T').replace(/^(\d{4}-\d\d-\d\d)$/, '$1T00:00:00') + 'Z'); return isNaN(d) ? null : d; };

  S.pages.scheduled = async (box, t) => {
    await S.load();
    const now = Date.now(), l = S.photos.filter((p) => p.publish).map((p) => Object.assign({ at: time(p.publish) }, p)).sort((a, b) => (a.at || 0) - (b.at || 0));
    const wait = l.filter((p) => !p.at || p.at > now), past = l.filter((p) => p.at && p.at <= now);
    const late = past.filter((p) => !p.hidden && !S.thumbs[p.slug]), done = past.filter((p) => !late.includes(p)).reverse();
    const row = (p, state) => {
      const pic = el('img', { className: 'pg-thumb', alt: '' }), f = S.files.find((x) => x.name.toLowerCase() === p.image.toLowerCase());
      pic.style.visibility = 'hidden'; pic.onload = () => { pic.style.visibility = ''; };
      if (S.thumbs[p.slug]) pic.src = S.thumbs[p.slug]; else if (f) S.thumbOf(f, true).then((u) => { if (u) pic.src = u; });
      const to = [p.telegram && 'Telegram', p.metricool && 'Metricool', p.hidden && 'hidden on the site'].filter(Boolean).join(', ');
      return el('li', {}, [pic, el('div', {}, [el('button', { type: 'button', className: 'st-link', textContent: p.title, onclick: () => S.openPhoto(p) }),
        el('b', { textContent: p.at ? full(p.at) + (state ? ', ' + state : '') : 'The time is not understood. Open the photo and pick it again.' }), to && el('small', { textContent: 'Also: ' + to })])]);
    };
    const part = (title, kids) => el('section', { className: 'st-sec' }, [el('div', { className: 'st-head' }, el('h3', { textContent: title }))].concat(kids));
    if (late.length) {
      const go = el('button', { type: 'button', className: 'ml-main', textContent: 'Put online now', onclick: async () => {
        go.disabled = true;
        try { await S.gh('/actions/workflows/publish.yml/dispatches', { method: 'POST', body: { ref: 'main' }, raw: true }); t.say('Started. The site is ready in two or three minutes.'); } catch (e) { go.disabled = false; t.say(e.message, true); }
      } });
      box.append(part('Time has come, not on the site yet', [el('ul', { className: 'sc' }, late.map((p) => row(p, ''))), el('p', { className: 'ml-sub', textContent: 'GitHub looks about every two hours and is sometimes late.' }), go]));
    }
    box.append(part('Waiting', wait.length ? [el('ul', { className: 'sc' }, wait.map((p) => row(p, p.at && left(p.at - now)))), el('p', { className: 'ml-sub', textContent: 'A photo comes online up to about two hours after its time. To cancel or move it, open it and change "Publish on".' })] : el('p', { className: 'ml-sub', textContent: 'No photo is waiting. To schedule one, open it and set "Publish on".' })));
    if (done.length) box.append(part('Came online by schedule', el('ul', { className: 'sc' }, done.slice(0, 20).map((p) => row(p, '')))));
  };
})();
