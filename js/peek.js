'use strict';
/* Live previews: what a tool's settings will do, shown before anything is made.
   peek(files, options, { set, memory, current }) returns an element, or null for none. */
{
  const titled = (title, note, ...kids) => el('div', { class: 'peek-in' }, el('div', { class: 'peek-head' }, el('b', {}, title), note && el('span', {}, note)), ...kids);
  const pdfPicture = async (blob, width) => { const pdf = await readPdf(blob); try { const p = await pdf.getPage(1), v = p.getViewport({ scale: 1 }); return await drawPage(p, width / Math.max(v.width, v.height)); } finally { pdf.destroy(); } };
  const picture = (node, plain) => el('div', { class: `peek-pic${plain ? ' plain' : ''}` }, node);

  /* A small copy of an image, so previews are quick. */
  async function little(f, side, memory) {
    memory.little ||= new WeakMap(); if (memory.little.get(f)?.side === side) return memory.little.get(f);
    const i = await loadImage(f), k = Math.min(1, side / Math.max(i.width, i.height)), type = saveAs(f) === 'jpg' ? 'jpg' : 'png', c = paint(i, i.width * k, i.height * k);
    const r = { side, k, w: i.width, h: i.height, file: new File([await canvasBlob(c, type, 0.9)], `${stem(f.name)}.${type}`, { type: MIME[type] }) };
    memory.little.set(f, r); return r;
  }

  window.beforeAfter = async (before, after) => {
    const old = await loadImage(before), now = await loadImage(after), w = Math.min(1800, now.naturalWidth || now.width), h = Math.round(w * now.height / now.width);
    const box = el('div', { class: 'compare' }, paint(now, w, h), paint(old, w, h), el('span', { class: 'side was' }, 'Before'), el('span', { class: 'side is' }, 'After'), el('span', { class: 'grip' }));
    box.append(el('input', { type: 'range', min: 0, max: 100, value: 50, aria: { label: 'Show more of the original or the new picture' }, oninput: e => { const v = +e.target.value; box.style.setProperty('--cut', v + '%'); box.classList.toggle('no-was', v < 25); box.classList.toggle('no-is', v > 75); } }));
    return box;
  };
  window.plainTable = (rows, most = 200) => el('div', { class: 'scroll' }, el('table', { class: 'plain' }, el('thead', {}, el('tr', {}, (rows[0] || []).map(c => el('th', {}, String(c))))), el('tbody', {}, rows.slice(1, most + 1).map(r => el('tr', {}, r.map(c => el('td', {}, String(c))))))), rows.length > most + 1 && el('p', { class: 'status' }, `Showing the first ${most} of ${(rows.length - 1).toLocaleString()} rows.`));

  /* ---------- PDF pages to click ---------- */
  const ranges = list => { const out = []; for (let i = 0; i < list.length; i++) { const a = list[i]; while (list[i + 1] === list[i] + 1) i++; out.push(a === list[i] ? `${a + 1}` : `${a + 1}-${list[i] + 1}`); } return out.join(', '); };
  const pageGrid = style => async ([f], o, api) => {
    const m = api.memory; const MOST = 150;
    if (m.file !== f) {
      const d = await readPdf(f, o.password), total = d.numPages; d.destroy(); if (!api.current()) return null;
      m.file = f; m.total = total; m.title = el('span', {});
      m.cells = Array.from({ length: Math.min(MOST, total) }, (_, i) => el('button', { type: 'button', class: 'page', onclick: () => m.click(i) }, el('span', { class: 'page-pic' }), el('span', { class: 'page-no' }, `${i + 1}`)));
      m.bar = el('div', { class: 'quick' }, [['All', () => true], ['None', () => false], ['Odd', i => i % 2 === 0], ['Even', i => i % 2 === 1]].map(([t, ok]) => button(t, () => m.pick([...Array(total).keys()].filter(ok)))));
      m.node = titled('Pages', null, m.bar, el('div', { class: 'page-grid' }, m.cells)); $('.peek-head', m.node).append(m.title);
      const cells = m.cells;
      thumbs(f, 150, (c, n) => { if (m.file !== f || !cells[n]) return false; cells[n].firstChild.append(c); return n + 1 < cells.length && (n < 1 || m.node.isConnected); }, o.password).catch(() => {});
    }
    const mode = style(o); let on;
    if (mode.pick) { try { on = new Set(o.pages.trim() || mode.empty ? pageList(o.pages, m.total) : []); } catch { on = new Set(); } } else on = new Set(Array(m.total).keys());
    m.on = on; const marks = () => m.cells.forEach((c, i) => c.setAttribute('aria-pressed', m.on.has(i)));
    m.pick = list => { m.on = new Set(list); marks(); api.set({ pages: list.length === m.total && mode.empty ? '' : ranges(list) }); };
    m.click = i => { const s = new Set(m.on); if (mode.empty && s.size === m.total) s.clear(); s.has(i) ? s.delete(i) : s.add(i); m.pick([...s].sort((a, b) => a - b)); };
    m.bar.hidden = !mode.pick;
    m.cells.forEach((c, i) => { c.setAttribute('aria-pressed', on.has(i)); c.disabled = !mode.pick; c.classList.toggle('cut', !mode.pick && (i + 1) % mode.each === 0 && i + 1 < m.total); c.setAttribute('aria-label', `Page ${i + 1}`); });
    m.title.textContent = (mode.pick ? `${on.size} of ${plural(m.total, 'page')} chosen` : `${plural(m.total, 'page')} into ${plural(Math.ceil(m.total / mode.each), 'file')}`) + (m.total > MOST ? `. Showing the first ${MOST}` : '');
    return m.node;
  };

  /* One page of a PDF, run through the real tool. */
  const onePage = (change, zoom) => async ([f], o, api) => {
    const m = api.memory;
    if (m.file !== f) { m.doc = await openPdf(f); m.file = f; m.pages = {}; }
    const total = m.doc.getPageCount(), n = change.page(o, total); if (n == null) return null;
    if (!m.pages[n]) { const d = await PDFLib.PDFDocument.create(); const [p] = await d.copyPages(m.doc, [n]); d.addPage(p); m.pages[n] = new File([await d.save()], 'one.pdf'); }
    const [r] = await byId(change.id).run(m.pages[n], { ...o, ...change.options(o, total) }, async () => {});
    return titled('Preview', `Page ${n + 1} of ${total}`, picture(await pdfPicture(r.blob, 900)), zoom && await zoom(r.blob, o));
  };
  /* The strip of the page that holds its number, larger. */
  async function strip(blob, o) {
    const c = await pdfPicture(blob, 2000), h = Math.min(c.height, 150), w = Math.min(c.width, 1000), x = { l: 0, c: (c.width - w) / 2, r: c.width - w }[o.where[1]], s = el('canvas', { width: w, height: h });
    s.getContext('2d').drawImage(c, x, o.where[0] === 't' ? 0 : c.height - h, w, h, 0, 0, w, h); return el('div', { class: 'peek-pic close' }, s);
  }

  const small = (a, b) => b < a ? `${Math.round((1 - b / a) * 100)}% smaller` : b > a ? `${Math.round((b / a - 1) * 100)}% larger` : 'Same size';
  const sizes = (f, r) => el('div', { class: 'weigh' }, el('div', {}, el('span', {}, 'Before'), el('b', {}, size(f.size))), icon('arrow-right'), el('div', {}, el('span', {}, 'After'), el('b', {}, size(r.blob.size))), el('strong', { class: r.blob.size < f.size ? 'good' : null }, small(f.size, r.blob.size)));
  const weighed = id => async ([f], o) => {
    if (f.size > 25e6) return null;
    const [r] = await byId(id).run(f, o, async () => {});
    return titled('Preview', 'Drag the line to compare', sizes(f, r), await beforeAfter(f, r.blob));
  };
  const drawn = (id, side = 1100) => async ([f], o, api) => {
    const s = await little(f, side, api.memory), [r] = await byId(id).run(s.file, o, async () => {}); return titled('Preview', f.name, picture(await loadImage(r.blob)));
  };

  /* ---------- what a photo says about itself ---------- */
  window.photoFacts = async f => {
    const b = await bytes(f), s = new TextDecoder('latin1').decode(b), find = (t, n) => { const i = s.indexOf(t); return i < 0 ? -1 : i + n; };
    let at = extOf(f.name) === 'jpg' ? find('Exif\0\0', 6) : extOf(f.name) === 'webp' ? find('EXIF', 8) : find('eXIf', 4);
    if (extOf(f.name) === 'webp' && s.startsWith('Exif\0\0', at)) at += 6;
    if (at < 6 || at + 8 > b.length) return null;
    const v = new DataView(b.buffer, b.byteOffset + at), le = s.startsWith('II', at), u16 = p => v.getUint16(p, le), u32 = p => v.getUint32(p, le);
    const read = p => { const out = {}; try { for (let n = u16(p), i = 0; i < n && i < 200; i++) { const e = p + 2 + i * 12, type = u16(e + 2), count = u32(e + 4), wide = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 10: 8 }[type] || 1, q = count * wide > 4 ? u32(e + 8) : e + 8; out[u16(e)] = type === 2 ? s.substr(at + q, count).replace(/\0.*$/s, '').trim() : type === 3 ? u16(q) : type === 4 ? u32(q) : type === 5 ? Array.from({ length: Math.min(count, 4) }, (_, k) => u32(q + k * 8) / u32(q + k * 8 + 4)) : null; } } catch { /* cut short */ } return out; };
    const main = read(u32(4)), more = main[0x8769] ? read(main[0x8769]) : {}, gps = main[0x8825] ? read(main[0x8825]) : {}, deg = (l, r) => l?.length === 3 ? (l[0] + l[1] / 60 + l[2] / 3600) * (/[SW]/.test(r) ? -1 : 1) : NaN, lat = deg(gps[2], gps[1]), lon = deg(gps[4], gps[3]);
    const when = more[0x9003] || main[0x0132], list = [['Location', isNaN(lat) || isNaN(lon) ? '' : `${lat.toFixed(5)}, ${lon.toFixed(5)}`], ['Taken', when ? when.replace(/^(\d+):(\d+):/, '$1-$2-') : ''], ['Camera', [main[0x010f], main[0x0110]].filter(Boolean).join(' ')], ['Lens', more[0xa434] || ''], ['Software', main[0x0131] || ''], ['Author', main[0x013b] || ''], ['Copyright', main[0x8298] || '']].filter(x => x[1]);
    return list.length ? list : [['Hidden details', 'Technical camera data']];
  };

  const PEEK = {
    'split-pdf': pageGrid(o => ({ pick: o.how === 'pick', each: o.how === 'every' ? Math.max(1, Math.round(o.n) || 1) : 1 })),
    'pdf-to-image': pageGrid(() => ({ pick: true, empty: true })),
    'watermark-pdf': onePage({ id: 'watermark-pdf', page: (o, n) => o.text.trim() ? pageList(o.pages, n)[0] : null, options: () => ({ pages: '' }) }),
    'number-pdf': onePage({ id: 'number-pdf', page: (o, n) => o.skip && n > 1 ? 1 : o.skip ? null : 0, options: (o, n) => ({ skip: false, last: o.start + n - 1 - (o.skip ? 1 : 0) }) }, strip),
    async 'pdf-details'([f]) {
      const pdf = await readPdf(f); try {
        const { info } = await pdf.getMetadata(), d = s => { const m = /^D:(\d{4})(\d\d)(\d\d)/.exec(s || ''); return m ? `${m[1]}-${m[2]}-${m[3]}` : ''; };
        const list = [['Title', info.Title], ['Author', info.Author], ['Subject', info.Subject], ['Keywords', info.Keywords], ['Made with', info.Creator], ['Saved by', info.Producer], ['Created', d(info.CreationDate)], ['Changed', d(info.ModDate)]].filter(x => x[1]);
        return titled('What this PDF says now', list.length ? plural(list.length, 'detail') : 'Nothing', list.length ? facts(list) : el('p', { class: 'status' }, 'It has no title, author or other details.'));
      } finally { pdf.destroy(); }
    },
    'crop-pdf': onePage({ id: 'crop-pdf', page: (o, n) => pageList(o.pages, n)[0], options: () => ({ pages: '' }) }), 'stamp-pdf': onePage({ id: 'stamp-pdf', page: (o, n) => o.text.trim() ? pageList(o.pages, n)[0] : null, options: (o, n) => ({ pages: '', vars: { page: pageList(o.pages, n)[0] + 1, pages: n } }) }), 'size-pdf': onePage({ id: 'size-pdf', page: () => 0, options: () => ({}) }),
    async 'sheet-pdf'([f], o) { if (f.size > 2e7) return null; const [r] = await byId('sheet-pdf').run(f, o, async () => {}); return titled('Preview', r.note, picture(await pdfPicture(r.blob, 900))); },
    'pdf-pictures': pageGrid(() => ({ pick: true, empty: true })),
    'photo-effects': drawn('photo-effects', 1000), 'remove-background': async ([f], o, api) => { const s = await little(f, 1000, api.memory), [r] = await byId('remove-background').run(s.file, o); return titled('Preview', f.name, el('div', { class: 'peek-pic checks' }, await loadImage(r.blob))); }, 'caption-image': async ([f], o, api) => (o.top + o.low).trim() ? drawn('caption-image')([f], o, api) : null, 'frame-image': drawn('frame-image', 1000),
    async 'split-image'([f], o, api) { const s = await little(f, 1000, api.memory), i = await loadImage(s.file); let W = i.width, H = i.height; if (o.square) { const q = Math.min(W / o.cols, H / o.rows); W = q * o.cols; H = q * o.rows; } const c = el('canvas', { width: W, height: H }), g = c.getContext('2d'); g.drawImage(i, (W - i.width) / 2, (H - i.height) / 2); g.strokeStyle = '#fff'; g.lineWidth = Math.max(3, W / 160); for (let x = 1; x < o.cols; x++) { g.beginPath(); g.moveTo(W * x / o.cols, 0); g.lineTo(W * x / o.cols, H); g.stroke(); } for (let y = 1; y < o.rows; y++) { g.beginPath(); g.moveTo(0, H * y / o.rows); g.lineTo(W, H * y / o.rows); g.stroke(); } return titled('Preview', plural(o.cols * o.rows, 'piece'), picture(c)); },
    async 'make-gif'(files, o) { if (files.length < 2 || files.length > 40) return null; const [r] = await byId('make-gif').run(files, { ...o, side: 320 }, async () => {}); return titled('Preview', 'Small version', picture(await loadImage(r.blob))); },
    async 'edit-audio'([f], o, api) {
      const m = api.memory; if (m.file !== f) { m.file = f; m.sound = await openSound(f); m.play = el('audio', { controls: true, src: URL.createObjectURL(f) }); m.draw = el('div', {}); const at = () => { const t = m.play.currentTime; return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`; }; m.node = titled('Your sound', clock(m.sound.duration), m.draw, m.play, el('div', { class: 'quick' }, button('Start here', () => api.set({ start: at() })), button('End here', () => api.set({ end: at() })), button('Whole sound', () => api.set({ start: '', end: '' })))); }
      let a = 0, z = m.sound.duration; try { a = seconds(o.start, 0); z = seconds(o.end, z); } catch { /* still typing */ } m.draw.replaceChildren(wave(m.sound, 1100, 120, a, z)); return m.node;
    },
    'reduce-image': weighed('reduce-image'), 'convert-image': weighed('convert-image'), 'watermark-image': drawn('watermark-image'),
    async 'resize-image'([f], o) {
      const i = await loadImage(f), [w, h] = newSize(i, o); if (!(w * h > 0) || w * h > 2.5e7) return null;
      const [r] = await byId('resize-image').run(f, o); return titled('Preview', `${i.width} × ${i.height} becomes ${r.note}`, sizes(f, r), picture(await loadImage(r.blob)));
    },
    async 'reduce-video'([f], o, api) {
      const m = api.memory; if (m.film !== f) { m.film = f; m.facts = await filmFacts(f); m.node = null; } const v = m.facts, p = filmPlan(v, f, o);
      if (!m.node) {
        m.screen = el('video', { controls: true, preload: 'metadata', playsInline: true, src: URL.createObjectURL(f), onerror: () => m.screen.remove() }); m.text = el('div', {});
        const at = () => { const t = m.screen.currentTime; return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`; };
        m.node = titled('Preview', `${v.w} × ${v.h}, ${clock(v.length)}, ${Math.round(v.fps)} frames a second`, el('div', { class: 'film' }, m.screen), el('div', { class: 'quick' }, button('Start here', () => api.set({ start: at() })), button('End here', () => api.set({ end: at() })), button('Whole video', () => api.set({ start: '', end: '' }))), m.text);
      }
      m.text.replaceChildren(el('div', { class: 'weigh' }, el('div', {}, el('span', {}, 'Before'), el('b', {}, size(f.size))), icon('arrow-right'), el('div', {}, el('span', {}, 'About'), el('b', {}, size(p.guess))), el('strong', { class: p.guess < f.size ? 'good' : null }, `${p.w} × ${p.h}, ${clock(p.end - p.start)}`))); return m.node;
    },
    async 'join-image'(files, o, api) {
      if (files.length < 2 || files.length > 40) return null; const list = []; const real = await Promise.all(files.map(f => little(f, 500, api.memory))), k = Math.min(...real.map(r => r.k));
      for (const r of real) { const i = await loadImage(r.file), s = k / r.k; list.push(s > 0.999 ? r.file : new File([await canvasBlob(paint(i, i.width * s, i.height * s), 'png')], 'x.png', { type: MIME.png })); }
      const [r] = await byId('join-image').run(list, { ...o, gap: o.gap * k }, async () => {}); return titled('Preview', plural(files.length, 'picture'), picture(await loadImage(r.blob)));
    },
    async 'image-to-pdf'(files, o, api) { const s = await little(files[0], 900, api.memory), [r] = await byId('image-to-pdf').run([s.file], o, async () => {}); return titled('Preview', `Page 1 of ${files.length}`, picture(await pdfPicture(r.blob, 700))); },
    async 'clean-image'(files) {
      const all = await Promise.all(files.slice(0, 30).map(photoFacts)), n = all.findIndex(Boolean);
      if (n < 0) return titled('What’s hidden inside', 'Nothing found', el('p', { class: 'status' }, 'No location, camera or date was found in these photos. You can still make a clean copy.'));
      return titled('What’s hidden inside', files.length > 1 ? files[n].name : 'This will be removed', facts(all[n]));
    },
    async favicon([f], o) {
      const i = await loadImage(f), at = s => { const c = iconAt(i, s * 2, o); c.style.width = `${s}px`; return c; };
      return titled('Preview', null, el('div', { class: 'icon-peek' }, el('div', { class: 'tab-mock' }, at(16), el('span', {}, 'Your website'), icon('x')), el('div', { class: 'app-mock' }, at(64), el('small', {}, 'Your app')), el('div', { class: 'app-mock' }, at(32), el('small', {}, '32 px')), el('div', { class: 'app-mock' }, at(128), el('small', {}, '128 px'))));
    },
  };
  for (const [id, fn] of Object.entries(PEEK)) byId(id).peek = fn;

  /* A note for tools with little to set. */
  for (const [id, text] of Object.entries({
    'markdown-to-word': 'Headings, lists, tables, links and bold text become real Word styles, so you can restyle the whole document at once.',
    'markdown-to-pdf': 'Headings, lists, tables and links are laid out on pages ready to send or print.',
    'slides-to-pdf': 'Each slide becomes a page, with its pictures, tables and charts. Animations and videos can’t move in a PDF, so you get the finished slide.',
    'slides-to-text': 'You get the words from every slide in order, with the speaker notes. Pictures and designs are left out.',
    'file-base64': 'Paste the result into HTML or CSS to include the file without a separate download. It comes out about a third larger than the original.',
  })) byId(id).about ||= text;

  /* Common settings, one press away. */
  const plain = { cap: 'any', least: 0, turn: '0', fit: 'cover', keep: 'c', grow: true }, px = (w, h, more) => ({ ...plain, how: 'exact', unit: 'px', w, h, ...more }), real = (unit, pw, ph, more) => ({ ...plain, how: 'exact', unit, pw, ph, dpi: '300', ...more }), form = (kb, least) => ({ type: 'jpg', cap: 'kb', kb, least });
  byId('resize-image').presets = [['Half size', { ...plain, how: 'percent', p: 50 }], ['For a website', { ...plain, how: 'side', unit: 'px', w: 1600, grow: false }], ['For email', { ...plain, how: 'side', unit: 'px', w: 1280, grow: false, type: 'jpg' }],
    'Photos and signatures for forms', ['Passport 35 × 45 mm', real('mm', 35, 45, { keep: 't', type: 'jpg' })], ['Visa 2 × 2 in', real('in', 2, 2, { keep: 't', type: 'jpg' })], ['Form photo 20–50 KB', px(200, 230, { keep: 't', ...form(50, 20) })], ['Signature 10–20 KB', px(140, 60, { fit: 'contain', edge: 'colour', back: '#ffffff', ...form(20, 10) })],
    'Social media', ['Instagram post', px(1080, 1350)], ['Square post', px(1080, 1080)], ['Story or reel', px(1080, 1920, { fit: 'contain', edge: 'blur' })], ['YouTube cover', px(1280, 720)], ['Profile picture', px(800, 800)], ['Facebook cover', px(1640, 624)], ['LinkedIn cover', px(1584, 396)], ['X header', px(1500, 500)],
    'Printing', ['4 × 6 in', real('in', 6, 4)], ['5 × 7 in', real('in', 7, 5)], ['A4', real('mm', 210, 297)], 'Screens', ['Full HD', px(1920, 1080)], ['4K', px(3840, 2160)], ['Phone wallpaper', px(1080, 2400)]];
  byId('reduce-image').presets = [['For email', { level: 'mid', side: '1920', type: 'same' }], ['For WhatsApp', { level: 'mid', side: '1280', type: 'jpg' }], ['For a website', { level: 'mid', side: '1920', type: 'webp' }], ...[[5000, '5 MB'], [2000, '2 MB'], [1000, '1 MB'], [500, '500 KB'], [200, '200 KB'], [100, '100 KB'], [50, '50 KB']].map(([kb, t]) => ['Under ' + t, { level: 'limit', kb, least: 0 }]), ['20 to 50 KB', { level: 'limit', kb: 50, least: 20, type: 'jpg' }], ['Tiniest', { level: 'low', side: '1280', type: 'best' }]];
  byId('reduce-video').presets = [['For email', { level: 'limit', mb: 20, side: '720' }], ['For WhatsApp', { level: 'limit', mb: 16, side: '720' }], ['For Discord', { level: 'limit', mb: 10, side: '720' }], ['Under 50 MB', { level: 'limit', mb: 50, side: '0' }], ['Half the size', { level: 'part', part: 50 }], ['Full HD', { level: 'mid', side: '1080' }]];
  byId('watermark-pdf').presets = [['Draft', { text: 'DRAFT', where: 'slant', colour: '#d23b2f', fade: 20 }], ['Confidential', { text: 'CONFIDENTIAL', where: 'slant', colour: '#d23b2f', fade: 18 }], ['Copy', { text: 'COPY', where: 'slant', colour: '#5a6478', fade: 20 }], ['Paid', { text: 'PAID', where: 'slant', colour: '#0a8a55', fade: 30 }]];
  byId('watermark-image').presets = [['Corner name', { where: 'br', scale: 4, fade: 75 }], ['Proof all over', { text: 'PROOF', where: 'tile', scale: 5, fade: 30 }], ['Large centre', { where: 'c', scale: 10, fade: 40 }]];
}
