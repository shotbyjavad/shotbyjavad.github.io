// Reads and writes the camera data (EXIF) inside a JPEG, in the browser. The picture itself is never re-encoded.
// Writing keeps the old block as it is and adds the changed tables at its end, so everything else in it
// (maker notes, thumbnail) keeps its position and stays valid.
(function (root) {
  const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 13: 4 };
  const TAGS = {  // name: [table, tag]
    title: ['ifd0', 0x010E], make: ['ifd0', 0x010F], model: ['ifd0', 0x0110], artist: ['ifd0', 0x013B], copyright: ['ifd0', 0x8298],
    taken: ['exif', 0x9003], lens: ['exif', 0xA434], aperture: ['exif', 0x829D], shutter: ['exif', 0x829A], iso: ['exif', 0x8827], focal: ['exif', 0x920A]
  };
  const str = (b, a, n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(b[a + i]); return s; };

  // where things are in the file: {app1: [start, end] or null, insert: place for a new block, xmp: [[start, end], ...], scan: start of the picture data}
  function layout(b) {
    if (b[0] !== 0xFF || b[1] !== 0xD8) throw new Error('This is not a JPEG file.');
    const out = { app1: null, insert: 2, xmp: [], scan: b.length };
    let p = 2;
    while (p + 4 <= b.length) {
      if (b[p] !== 0xFF) throw new Error('The file is damaged.');
      const m = b[p + 1];
      if (m === 0xFF) { p++; continue; }
      if (m === 0xDA) { out.scan = p; break; }
      const end = p + 2 + (b[p + 2] << 8 | b[p + 3]);
      if (end > b.length || end < p + 4) throw new Error('The file is damaged.');
      if (m === 0xE0 && p === 2) out.insert = end;
      if (m === 0xE1 && str(b, p + 4, 6) === 'Exif\0\0') { if (!out.app1) out.app1 = [p, end]; }
      else if (m === 0xE1 && str(b, p + 4, 20) === 'http://ns.adobe.com/') out.xmp.push([p + 4, end]);
      p = end;
    }
    return out;
  }

  function open(tiff) {
    const t = { b: tiff, v: new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength) };
    const mark = str(tiff, 0, 2);
    if (mark !== 'II' && mark !== 'MM') throw new Error('The camera data is damaged.');
    t.le = mark === 'II';
    t.table = (off) => {
      const r = { off: off, list: [], next: 0 };
      if (!off || off + 2 > tiff.length) return r;
      const n = t.v.getUint16(off, t.le);
      if (off + 2 + n * 12 > tiff.length) return r;
      for (let i = 0; i < n; i++) {
        const e = off + 2 + i * 12, type = t.v.getUint16(e + 2, t.le), count = t.v.getUint32(e + 4, t.le), size = (SIZE[type] || 1) * count;
        r.list.push({ tag: t.v.getUint16(e, t.le), type: type, count: count, size: size, at: size <= 4 ? e + 8 : t.v.getUint32(e + 8, t.le), raw: tiff.slice(e, e + 12) });
      }
      if (off + 2 + n * 12 + 4 <= tiff.length) r.next = t.v.getUint32(off + 2 + n * 12, t.le);
      return r;
    };
    t.num = (e, i) => {
      const a = e.at + (i || 0) * (SIZE[e.type] || 1);
      if (a + (SIZE[e.type] || 1) > tiff.length) return NaN;
      if (e.type === 3) return t.v.getUint16(a, t.le);
      if (e.type === 4) return t.v.getUint32(a, t.le);
      if (e.type === 5) return t.v.getUint32(a, t.le) / t.v.getUint32(a + 4, t.le);
      if (e.type === 10) return t.v.getInt32(a, t.le) / t.v.getInt32(a + 4, t.le);
      return tiff[a];
    };
    t.text = (e) => new TextDecoder().decode(tiff.subarray(e.at, Math.min(e.at + e.size, tiff.length))).replace(/\0[\s\S]*$/, '').trim();
    t.ifd0 = t.table(t.v.getUint32(4, t.le));
    const sub = (tag) => { const e = t.ifd0.list.find((x) => x.tag === tag); return t.table(e ? t.num(e) : 0); };
    t.exif = sub(0x8769); t.gps = sub(0x8825);
    return t;
  }
  const trim = (n, d) => String(+n.toFixed(d));

  function read(bytes) {
    const lay = layout(bytes), out = { gps: '' };
    Object.keys(TAGS).forEach((k) => { out[k] = ''; });
    if (!lay.app1) return out;
    const t = open(bytes.slice(lay.app1[0] + 10, lay.app1[1]));
    Object.keys(TAGS).forEach((k) => {
      const e = t[TAGS[k][0]].list.find((x) => x.tag === TAGS[k][1]);
      if (!e || !e.count) return;
      if (e.type === 2) { out[k] = t.text(e); return; }
      const n = t.num(e);
      if (!isFinite(n) || n <= 0) return;
      out[k] = k === 'shutter' ? (n < 1 ? '1/' + trim(1 / n, 1 / n < 10 ? 1 : 0) : trim(n, 1)) : trim(n, 2);
    });
    const g = (tag) => t.gps.list.find((x) => x.tag === tag);
    const deg = (ref, val) => {
      if (!g(val) || g(val).count < 3) return NaN;
      const x = t.num(g(val), 0) + (t.num(g(val), 1) || 0) / 60 + (t.num(g(val), 2) || 0) / 3600;
      return g(ref) && /[SW]/.test(t.text(g(ref))) ? -x : x;
    };
    const la = deg(1, 2), lo = deg(3, 4);
    if (isFinite(la) && isFinite(lo)) out.gps = trim(la, 6) + ', ' + trim(lo, 6);
    return out;
  }

  // text typed in a field -> value to store; throws a message for the person
  function parse(k, s) {
    s = s.replace(/[۰-۹]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x06F0 + 48)).trim();
    if (!s) return null;
    const rat = (n) => { const d = n >= 1000 ? 1 : 10000; return { type: 5, n: [[Math.round(n * d), d]] }; };
    const need = (ok, msg) => { if (!ok) throw new Error(msg); };
    if (k === 'aperture') { const n = parseFloat(s.replace(/^f\s*\/?\s*/i, '')); need(n > 0 && n < 200, 'Aperture: write it like 2.8'); return rat(n); }
    if (k === 'focal') { const n = parseFloat(s); need(n > 0 && n < 10000, 'Focal length: write it like 35'); return rat(n); }
    if (k === 'shutter') {
      const m = /^(?:(\d+)\s*\/\s*)?(\d+(?:\.\d+)?)\s*s?$/i.exec(s);
      need(m && +m[2] > 0 && (m[1] === undefined || +m[1] > 0), 'Shutter: write it like 1/250 or 2.5');
      return m[1] ? { type: 5, n: [[+m[1] * 10, Math.round(+m[2] * 10)]] } : { type: 5, n: [[Math.round(+m[2] * 10), 10]] };
    }
    if (k === 'iso') { const n = parseInt(s.replace(/^iso\s*/i, ''), 10); need(n > 0 && n < 5e6, 'ISO: write it like 400'); return { type: n > 65535 ? 4 : 3, n: [n] }; }
    if (k === 'taken') { need(/^\d{4}:\d\d:\d\d \d\d:\d\d:\d\d$/.test(s), 'The date is not complete.'); return { type: 2, s: s }; }
    if (k === 'gps') {
      const m = /^(-?\d+(?:\.\d+)?)\s*[,،\s]\s*(-?\d+(?:\.\d+)?)$/.exec(s);
      need(m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180, 'GPS: write it like 32.6573, 51.6777');
      return [+m[1], +m[2]];
    }
    return { type: 2, s: s };
  }

  function entry(t, tag, val) {  // -> {tag, raw} or {tag, head, data} when it does not fit in 4 bytes
    let data, count;
    if (val.type === 2) { const u = new TextEncoder().encode(val.s + '\0'); data = u; count = u.length; }
    else if (val.type === 1) { data = Uint8Array.from(val.n); count = data.length; }
    else {
      data = new Uint8Array(val.n.length * SIZE[val.type]); count = val.n.length;
      const v = new DataView(data.buffer);
      val.n.forEach((x, i) => {
        if (val.type === 3) v.setUint16(i * 2, x, t.le);
        else if (val.type === 4) v.setUint32(i * 4, x, t.le);
        else { v.setUint32(i * 8, x[0], t.le); v.setUint32(i * 8 + 4, x[1], t.le); }
      });
    }
    const raw = new Uint8Array(12), v = new DataView(raw.buffer);
    v.setUint16(0, tag, t.le); v.setUint16(2, val.type, t.le); v.setUint32(4, count, t.le);
    if (data.length <= 4) { raw.set(data, 8); return { tag: tag, raw: raw }; }
    return { tag: tag, raw: raw, data: data };
  }

  // The block may be 64 KB at most, and Nikon fills it up with zeros: cut that empty tail off. noThumb also drops the
  // small preview stored inside, when it is the last thing in the block.
  function shorten(tiff, noThumb) {
    const t = open(tiff), one = t.table(t.ifd0.next);
    let used = 8, cut = 0;
    const ptr = (l, tag) => { const e = l.list.find((x) => x.tag === tag); return e ? t.num(e) : 0; };
    [t.ifd0, t.exif, t.gps, one, t.table(ptr(t.exif, 0xA005))].forEach((d) => {
      if (!d.off) return;
      used = Math.max(used, d.off + 2 + d.list.length * 12 + 4);
      d.list.forEach((e) => { if (e.size > 4) used = Math.max(used, e.at + e.size); });
    });
    const th = ptr(one, 0x0201), tl = ptr(one, 0x0202);
    if (th && tl) { if (th >= used) cut = th; used = Math.max(used, th + tl); }
    let end = tiff.length;
    while (end > used && tiff[end - 1] === 0) end--;
    if (noThumb && cut && end === used) {
      end = cut;
      t.v.setUint32(t.ifd0.off + 2 + t.ifd0.list.length * 12, 0, t.le);
    }
    return tiff.slice(0, end);
  }

  // changes: {aperture: '2.8', gps: '', ...}  ('' removes it). Returns the new file.
  function write(bytes, changes, noThumb) {
    const lay = layout(bytes);
    const tiff = lay.app1 ? shorten(bytes.slice(lay.app1[0] + 10, lay.app1[1]), noThumb) : Uint8Array.from([0x4D, 0x4D, 0, 42, 0, 0, 0, 0]);
    const t = open(tiff), parts = [tiff];
    let len = tiff.length;
    const put = (b) => { const at = len; parts.push(b); len += b.length; if (len & 1) { parts.push(new Uint8Array(1)); len++; } return at; };
    const wipe = (e) => { if (e.size > 4 && e.at + e.size <= tiff.length) tiff.fill(0, e.at, e.at + e.size); };
    const build = (list, next) => {
      if (len & 1) put(new Uint8Array(0));
      list.sort((a, b) => a.tag - b.tag);
      const tab = new Uint8Array(2 + list.length * 12 + 4), v = new DataView(tab.buffer);
      let at = len + tab.length;
      const datas = [];
      v.setUint16(0, list.length, t.le);
      list.forEach((e, i) => {
        tab.set(e.raw, 2 + i * 12);
        if (e.data) { v.setUint32(2 + i * 12 + 8, at, t.le); datas.push(e.data); at += e.data.length + (e.data.length & 1); }
      });
      v.setUint32(tab.length - 4, next, t.le);
      const off = put(tab);
      datas.forEach(put);
      return off;
    };
    const edit = (name) => {
      let list = t[name].list, hit = false;
      Object.keys(changes).forEach((k) => {
        if (!TAGS[k] || TAGS[k][0] !== name) return;
        const val = parse(k, changes[k]), tag = TAGS[k][1];
        list.filter((e) => e.tag === tag).forEach(wipe);
        list = list.filter((e) => e.tag !== tag);
        if (val) list.push(entry(t, tag, val));
        hit = true;
      });
      return { list: list, hit: hit };
    };
    const ex = edit('exif'), main = edit('ifd0');
    const point = (tag, off) => { main.list = main.list.filter((e) => e.tag !== tag); if (off) main.list.push(entry(t, tag, { type: 4, n: [off] })); };
    if (len & 1) put(new Uint8Array(0));
    if (ex.hit) {
      if (!ex.list.some((e) => e.tag === 0x9000)) { const v = entry(t, 0x9000, { type: 1, n: [48, 50, 51, 48] }); v.raw[3] = t.le ? 0 : 7; v.raw[2] = t.le ? 7 : 0; ex.list.push(v); }
      point(0x8769, build(ex.list, 0));
    }
    let xmp = null;
    if ('gps' in changes) {
      const g = parse('gps', changes.gps);
      t.gps.list.forEach(wipe);
      if (t.gps.list.length) tiff.fill(0, t.gps.off, t.gps.off + 2 + t.gps.list.length * 12);
      const dms = (x) => {
        const s = Math.round(Math.abs(x) * 3600 * 10000), d = Math.floor(s / 36000000), m = Math.floor((s % 36000000) / 600000);
        return { type: 5, n: [[d, 1], [m, 1], [s % 600000, 10000]] };
      };
      point(0x8825, g ? build([entry(t, 0, { type: 1, n: [2, 3, 0, 0] }), entry(t, 1, { type: 2, s: g[0] < 0 ? 'S' : 'N' }), entry(t, 2, dms(g[0])),
        entry(t, 3, { type: 2, s: g[1] < 0 ? 'W' : 'E' }), entry(t, 4, dms(g[1]))], 0) : 0);
      // the same place can be written a second time in the Lightroom / Photoshop block (XMP): blank it, keeping the length
      xmp = (b) => lay.xmp.forEach((r) => {
        const s = str(b, r[0], r[1] - r[0]);
        const c = s.replace(/\sexif:GPS\w+\s*=\s*("[^"]*"|'[^']*')|<exif:GPS(\w+)[^>]*\/>|<exif:GPS(\w+)[^>]*>[\s\S]*?<\/exif:GPS\3>/g, (m) => ' '.repeat(m.length));
        for (let i = 0; i < c.length; i++) b[r[0] + i] = c.charCodeAt(i);
      });
    }
    const top = build(main.list, t.ifd0.next);
    t.v.setUint32(4, top, t.le);
    if (len + 8 > 65535) {
      if (!noThumb) return write(bytes, changes, true);
      throw new Error('This file has no room left for more camera data.');
    }
    const src = bytes.slice();
    if (xmp) xmp(src);
    const a = lay.app1 ? lay.app1[0] : lay.insert, z = lay.app1 ? lay.app1[1] : lay.insert;
    const out = new Uint8Array(a + 10 + len + (src.length - z));
    out.set(src.subarray(0, a), 0);
    out.set([0xFF, 0xE1, (len + 8) >> 8, (len + 8) & 255, 0x45, 0x78, 0x69, 0x66, 0, 0], a);
    let p = a + 10;
    parts.forEach((x) => { out.set(x, p); p += x.length; });
    out.set(src.subarray(z), p);
    // check the result before anything is uploaded
    const lb = layout(out);
    if (out.length - lb.scan !== bytes.length - lay.scan) throw new Error('The camera data could not be written.');
    read(out);
    return out;
  }
  // Puts the camera data of one JPEG into another that shows the same picture, already upright, in a new size.
  function carry(from, to, width, height) {
    const lay = layout(from);
    if (!lay.app1) return to;
    const tiff = shorten(from.slice(lay.app1[0] + 10, lay.app1[1])), t = open(tiff);
    const put = (l, tag, n) => { const e = l.list.find((x) => x.tag === tag); if (!e) return 0; const old = t.num(e); if (e.type === 3) t.v.setUint16(e.at, n, t.le); else if (e.type === 4) t.v.setUint32(e.at, n, t.le); return old; };
    if (put(t.ifd0, 0x0112, 1) > 1) t.v.setUint32(t.ifd0.off + 2 + t.ifd0.list.length * 12, 0, t.le);  // the small preview inside is not upright: leave it out
    put(t.exif, 0xA002, width); put(t.exif, 0xA003, height);
    const at = layout(to).insert, out = new Uint8Array(to.length + 10 + tiff.length);
    out.set(to.subarray(0, at), 0);
    out.set([0xFF, 0xE1, (tiff.length + 8) >> 8, (tiff.length + 8) & 255, 0x45, 0x78, 0x69, 0x66, 0, 0], at);
    out.set(tiff, at + 10); out.set(to.subarray(at), at + 10 + tiff.length);
    return out;
  }
  root.Exif = { read: read, write: write, carry: carry };
})(typeof window === 'undefined' ? globalThis : window);
