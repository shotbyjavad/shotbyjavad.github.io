(function () {
  var root = document.documentElement.dataset.root || './';

  // e-mail links: the address is not in the HTML (anti-spam); join it here
  // (stored reversed + base64 in data-m; decoded only in a real browser)
  document.querySelectorAll('a[data-m]').forEach(function (a) {
    var m = '';
    try { m = atob(a.dataset.m).split('').reverse().join(''); } catch (e) { return; }
    a.href = 'mailto:' + m;
    if (a.classList.contains('mail')) a.textContent = m;
  });

  // theme toggle
  var tbtn = document.getElementById('theme');
  if (tbtn) tbtn.addEventListener('click', function () {
    var el = document.documentElement;
    var dark = el.dataset.theme ? el.dataset.theme === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches;
    el.dataset.theme = dark ? 'light' : 'dark';
    try { localStorage.setItem('theme', el.dataset.theme); } catch (e) {}
  });

  // the menu button on phones
  (function () {
    var burger = document.querySelector('.burger'), nav = document.querySelector('.top nav');
    var show = function (on) { nav.classList.toggle('open', on); burger.setAttribute('aria-expanded', on); };
    burger.onclick = function () { show(!nav.classList.contains('open')); };
    document.addEventListener('click', function (e) { if (!burger.contains(e.target)) show(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('open')) { show(false); burger.focus(); }
    });
  })();

  // round "back to top" button, after about one screen of scrolling
  var top = document.createElement('button');
  top.type = 'button'; top.className = 'totop'; top.innerHTML = '&uarr;';
  top.title = 'Back to top'; top.setAttribute('aria-label', 'Back to top');
  top.addEventListener('click', function () {
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  document.body.appendChild(top);
  var onScroll = function () { top.classList.toggle('on', window.scrollY > Math.min(600, window.innerHeight * 0.8)); };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); };
  var photosP = null;
  var loadPhotos = function () { return photosP = photosP || fetch(root + 'search.json').then(function (r) { return r.json(); }); };
  var found = function (d, text) {  // the photos that match all words of a search
    var terms = text.toLowerCase().split(/\s+/).filter(Boolean);
    return !terms.length ? [] : d.filter(function (p) {
      var hay = (p.t + ' ' + p.l + ' ' + p.c + ' ' + p.g.join(' ') + ' ' + p.d).toLowerCase();
      return terms.every(function (t) { return hay.indexOf(t) > -1; });
    });
  };

  // photo page: the list the visitor came from is in the address (#in=category/cities, #in=location/..., #in=tag/...,
  // #in=featured, #q=words). Newer / Older, the arrow keys and the full-screen view then stay inside that list.
  var art = document.querySelector('article.photo'), here = art && art.dataset.slug;
  var ctx = /^#(in|q)=(.+)$/.exec(location.hash), ctxP = null;  // ctxP -> the photos of that list, or null = all photos
  if (art && ctx) {
    var pnav = document.getElementById('pnav'), val = '';
    try { val = decodeURIComponent(ctx[2]); } catch (e) {}
    pnav.style.visibility = 'hidden';
    ctxP = loadPhotos().then(function (d) {
      var l = ctx[1] === 'q' ? found(d, val) : d.filter(function (p) { return p.in[val]; });
      var i = l.findIndex(function (p) { return p.s === here; });
      if (i < 0) { ctx = null; return null; }
      var kind = val.split('/')[0], up = { category: ['categories/', 'Categories'], location: ['locations/', 'Locations'], tag: ['tags/', 'Tags'], featured: ['', 'Home'] }[kind];
      var name = ctx[1] === 'q' ? '“' + val + '”' : l[i].in[val];
      var href = root + (ctx[1] === 'q' ? 'search/?q=' + encodeURIComponent(val) : val === 'featured' ? '#featured' : val + '/');
      if (ctx[1] === 'q') up = ['search/', 'Search'];
      var link = '<a href="' + esc(href) + '">' + esc(name) + '</a>';
      var to = function (p, rel, text) { return p ? '<a rel="' + rel + '" href="' + root + 'photo/' + p.s + '/' + esc(location.hash) + '">' + text + '</a>' : ''; };
      document.getElementById('crumb').innerHTML = '<a href="' + root + up[0] + '">' + up[1] + '</a><span>/</span>' + link;
      pnav.innerHTML = to(l[i - 1], 'prev', '&larr; Newer') + '<span class="where">' + link + ' &middot; ' + (i + 1) + ' / ' + l.length + '</span>' + to(l[i + 1], 'next', 'Older &rarr;');
      return l;
    }).catch(function () { ctx = null; return null; }).then(function (l) { pnav.style.visibility = ''; return l; });
  }
  if (art) window.addEventListener('hashchange', function () { location.reload(); });

  // photo page: arrow-key navigation + share
  document.addEventListener('keydown', function (ev) {
    if (document.querySelector('dialog[open]')) return;  // the full-screen view has its own keys
    if (/INPUT|TEXTAREA/.test(document.activeElement.tagName) || ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey) return;  // Alt+Left = browser back
    var sel = ev.key === 'ArrowLeft' ? 'a[rel=prev]' : ev.key === 'ArrowRight' ? 'a[rel=next]' : null;
    var a = sel && document.querySelector(sel);
    if (a) location.href = a.href;
  });
  var share = document.getElementById('share'), menu = document.getElementById('sharemenu');
  if (share && menu) {
    var url = location.origin + location.pathname, title = share.dataset.title;
    var img = document.querySelector('.photo figure img');
    var media = img ? new URL(img.getAttribute('src'), location.href).href : '';
    var u = encodeURIComponent(url), t = encodeURIComponent(title);
    var nets = {
      x: ['X', 'https://twitter.com/intent/tweet?url=' + u + '&text=' + t],
      facebook: ['Facebook', 'https://www.facebook.com/sharer/sharer.php?u=' + u],
      whatsapp: ['WhatsApp', 'https://wa.me/?text=' + t + '%20' + u],
      telegram: ['Telegram', 'https://t.me/share/url?url=' + u + '&text=' + t],
      linkedin: ['LinkedIn', 'https://www.linkedin.com/sharing/share-offsite/?url=' + u],
      pinterest: ['Pinterest', 'https://pinterest.com/pin/create/button/?url=' + u + '&media=' + encodeURIComponent(media) + '&description=' + t],
      reddit: ['Reddit', 'https://www.reddit.com/submit?url=' + u + '&title=' + t],
      email: ['Email', 'mailto:?subject=' + t + '&body=' + u]
    };
    // the menu (with icons) is already in the HTML; here we only fill in the links
    menu.querySelectorAll('a[data-net]').forEach(function (a) {
      var n = nets[a.dataset.net];
      if (n) a.href = n[1]; else a.hidden = true;
    });
    var nat = menu.querySelector('[data-act=native]');
    if (nat && navigator.share) nat.hidden = false;
    var setOpen = function (o) { menu.hidden = !o; share.setAttribute('aria-expanded', o); };
    share.addEventListener('click', function (ev) { ev.stopPropagation(); setOpen(menu.hidden); });
    document.addEventListener('click', function (ev) { if (!menu.contains(ev.target)) setOpen(false); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') setOpen(false); });
    menu.addEventListener('click', function (ev) {
      var b = ev.target.closest('button');
      if (!b) return;
      if (b.dataset.act === 'native') navigator.share({ title: title, url: url }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () {
        var lbl = b.querySelector('.lbl');
        lbl.textContent = 'Copied ✓';
        setTimeout(function () { lbl.textContent = 'Copy link'; }, 1600);
      });
    });
  }

  // photos: no right-click "Save image" and no dragging to the desktop. This only discourages; see /license/.
  ['contextmenu', 'dragstart'].forEach(function (n) {
    document.addEventListener(n, function (ev) {
      if (ev.target.closest && ev.target.closest('.grid img, .card img, .photo figure, .strip img')) ev.preventDefault();
    });
  });

  // full-screen view: swipe (phone), arrow keys or buttons (PC) through the list the visitor came from, else all photos.
  // The slides are a sideways scroll-snap strip, so swiping and pinch-zoom are the browser's own.
  var fs = document.getElementById('fs');
  if (art && fs && window.HTMLDialogElement) {
    var fimg = art.querySelector('figure img');
    var dlg = null, shown = false, moving = false, strip, cap, prevB, nextB, list = [], at = 0, list_p = null;

    var load = function (i) {
      var s = strip.children[i], p = list[i];
      if (!s || s.firstChild) return;
      var im = document.createElement('img'), r = p.w / p.h;
      im.alt = p.t;
      im.style.cssText = 'aspect-ratio:' + p.w + '/' + p.h + ';width:min(100vw,' + p.w + 'px,calc(100vh*' + r + '));width:min(100vw,' + p.w + 'px,calc(100dvh*' + r + '));background:' + p.k;
      im.src = p.i;  // small copy at once, full size when it has arrived
      s.appendChild(im);
      var big = new Image();
      big.onload = function () { im.src = p.f; };
      big.src = p.f;
    };
    var show = function (i) {
      at = i;
      load(i); load(i + 1); load(i - 1);
      cap.textContent = list[i].t + (list.length > 1 ? '  ·  ' + (i + 1) + ' / ' + list.length : '');
      prevB.disabled = i === 0;
      nextB.disabled = i === list.length - 1;
    };
    var go = function (d, jump) {
      var i = Math.max(0, Math.min(list.length - 1, at + d));
      var calm = jump || matchMedia('(prefers-reduced-motion: reduce)').matches;
      moving = !calm;
      strip.scrollTo({ left: i * strip.clientWidth, behavior: calm ? 'instant' : 'smooth' });
      show(i);
      settle(400);
    };
    var timer, settle = function (ms) {  // once the strip is at rest
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (!dlg.open) return;
        var i = Math.round(strip.scrollLeft / strip.clientWidth);
        if (moving && i !== at) strip.scrollTo({ left: at * strip.clientWidth, behavior: 'instant' });  // the smooth move got stuck: finish it
        else if (i !== at && list[i]) show(i);  // swiped
        moving = false;
      }, ms);
    };
    var close = function () { history.back(); };  // the phone's back button does the same: see popstate
    var build = function () {
      dlg = document.createElement('dialog');
      dlg.className = 'lb';
      dlg.setAttribute('aria-label', 'Full-screen photo');
      dlg.innerHTML = '<div class="strip"></div><p class="lbcap" aria-live="polite"></p>' +
        '<button type="button" class="lbx" aria-label="Close">&times;</button>' +
        '<button type="button" class="lbp" aria-label="Newer photo">&#8249;</button>' +
        '<button type="button" class="lbn" aria-label="Older photo">&#8250;</button>';
      document.body.appendChild(dlg);
      strip = dlg.querySelector('.strip'); cap = dlg.querySelector('.lbcap');
      prevB = dlg.querySelector('.lbp'); nextB = dlg.querySelector('.lbn');
      list.forEach(function () { strip.appendChild(document.createElement('div')); });
      dlg.querySelector('.lbx').onclick = close;
      prevB.onclick = function () { go(-1); };
      nextB.onclick = function () { go(1); };
      strip.addEventListener('click', function (ev) { if (ev.target.tagName !== 'IMG') close(); });
      strip.addEventListener('scroll', function () { settle(90); });
      // a finger or the wheel takes over from a running arrow-key move
      ['pointerdown', 'wheel'].forEach(function (n) { strip.addEventListener(n, function () { moving = false; }, { passive: true }); });
      window.addEventListener('resize', function () { if (dlg.open) go(0, true); });  // phone turned sideways
      dlg.addEventListener('cancel', function (ev) { ev.preventDefault(); close(); });  // Esc
      dlg.addEventListener('close', function () { if (shown) close(); });  // some browsers close it on Esc / back without asking
      dlg.addEventListener('keydown', function (ev) {
        if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
        if (ev.key === 'ArrowLeft') { ev.preventDefault(); go(-1); }
        if (ev.key === 'ArrowRight') { ev.preventDefault(); go(1); }
      });
    };
    var open = function () {
      if (dlg && dlg.open) return;
      // a hidden photo is not in the list, and offline the list may be missing: then show this photo alone
      var alone = [{ s: here, t: art.querySelector('h1').textContent, i: fimg.src, f: fimg.src, w: +fimg.getAttribute('width'), h: +fimg.getAttribute('height'), k: 'none' }];
      list_p = list_p || Promise.resolve(ctxP).then(function (l) { return l || loadPhotos(); }).then(function (d) {
        d.forEach(function (p) { p.i = root + p.i; p.f = root + p.f; p.w = +p.w; });
        return d.some(function (p) { return p.s === here; }) ? d : alone;
      }).catch(function () { return alone; });
      list_p.then(function (d) {
        if (dlg && dlg.open) return;
        list = d;
        if (!dlg) build();
        at = list.findIndex(function (p) { return p.s === here; });
        history.pushState({ lb: 1 }, '');
        document.documentElement.style.overflow = 'hidden';
        dlg.showModal();
        shown = true;
        go(0, true);
      });
    };
    window.addEventListener('popstate', function () {
      if (!shown) return;
      shown = false;
      if (dlg.open) dlg.close();
      document.documentElement.style.overflow = '';
      if (list[at].s !== here) location.href = root + 'photo/' + list[at].s + '/' + (ctx ? location.hash : '');  // page of the photo you stopped at
      else fs.focus();
    });
    fimg.addEventListener('click', open);
    fs.addEventListener('click', open);
  }

  // search page
  var q = document.getElementById('q');
  if (q) {
    var out = document.getElementById('results'), status = document.getElementById('status'), data = [];
    var render = function () {
      if (!q.value.trim()) { out.innerHTML = ''; status.textContent = ''; return; }
      var hits = found(data, q.value), from = '#q=' + encodeURIComponent(q.value.trim());
      status.textContent = hits.length + ' result' + (hits.length === 1 ? '' : 's');
      out.innerHTML = hits.map(function (p) {
        return '<a class="tile" href="' + root + 'photo/' + p.s + '/' + from + '" style="aspect-ratio:' + p.w + '/' + p.h + ';background:' + p.k +
          '"><img loading="lazy" src="' + root + p.i + '"' +
          (p.mw > p.iw ? ' srcset="' + root + p.i + ' ' + p.iw + 'w, ' + root + p.m + ' ' + p.mw + 'w" sizes="(max-width:520px) 100vw, (max-width:900px) 50vw, 410px"' : '') +
          ' alt="' + esc(p.t) + '"><span class="cap">' + esc(p.t) + '</span></a>';
      }).join('');
    };
    q.value = new URLSearchParams(location.search).get('q') || '';
    q.addEventListener('input', render);
    loadPhotos().then(function (d) { data = d; render(); });
  }

  // service worker (only works over http(s), not file://)
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    navigator.serviceWorker.register(root + 'sw.js').catch(function () {});
  }
})();
