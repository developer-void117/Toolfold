'use strict';
/* More PDF tools: layout, tidying up, comparing. */
const PAPER = { a4: [595.28, 841.89], letter: [612, 792], a3: [841.89, 1190.55], a5: [419.53, 595.28], legal: [612, 1008] }, MM = 72 / 25.4;
const turnOf = p => ((p.getRotation().angle % 360) + 360) % 360;
/* Puts whole pages on other pages. Filled-in forms become plain page content first, or their answers would be lost. */
async function pagesToPlace(d, out) {
  try { d.getForm().flatten(); } catch (e) { console.warn(e); }
  const all = [];
  for (const p of d.getPages()) {
    if (!p.node.Contents()) p.drawRectangle({ x: 0, y: 0, width: 0.01, height: 0.01, opacity: 0 });
    const b = p.getCropBox(); all.push({ e: await out.embedPage(p, { left: b.x, bottom: b.y, right: b.x + b.width, top: b.y + b.height }), turn: turnOf(p), size: seenSize(p) });
  }
  return all;
}
function placePage(page, { e, turn, size: [sw, sh] }, x, y, W, H, k = Math.min(W / sw, H / sh)) { // inside a box, in the middle
  const w = e.width * k, h = e.height * k; x += (W - sw * k) / 2; y += (H - sh * k) / 2;
  const [px, py] = { 0: [x, y], 90: [x, y + w], 180: [x + w, y + h], 270: [x + h, y] }[turn];
  page.drawPage(e, { x: px, y: py, width: w, height: h, rotate: PDFLib.degrees(-turn) });
}
/* Where the ink is, as parts of the page from its top left. Null for an empty page. */
async function inkArea(pdf, n) {
  const page = await pdf.getPage(n + 1), v = page.getViewport({ scale: 1 }), c = await drawPage(page, 300 / Math.max(v.width, v.height)), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; page.cleanup();
  let l = c.width, t = c.height, r = -1, b = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4; if (d[i] < 246 || d[i + 1] < 246 || d[i + 2] < 246) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; } }
  return r < 0 ? null : [l / c.width, t / c.height, (r + 1) / c.width, (b + 1) / c.height];
}

pdfTool({ id: 'crop-pdf', name: 'Crop PDF', desc: 'Trim the edges, cut white space, or add margins.', words: 'margins trim white space border cut', each: true, verb: 'Crop',
  opts: [{ id: 'how', label: 'Do what', choices: [['auto', 'Cut white space'], ['trim', 'Trim the edges'], ['add', 'Add margins']] }, { id: 'keep', label: 'Leave around the content (mm)', type: 'number', value: 8, min: 0, max: 100, show: o => o.how === 'auto' },
    ...[['t', 'Top'], ['r', 'Right'], ['b', 'Bottom'], ['l', 'Left']].map(([id, label]) => ({ id, label: `${label} (mm)`, type: 'number', value: 10, min: 0, max: 200, step: 'any', show: o => o.how !== 'auto' })), { id: 'same', label: 'Same crop on every page', type: 'check', value: true, show: o => o.how === 'auto' }, PAGES],
  about: 'Cropping hides the edges; it doesn’t delete what’s there. To remove something private, use Black out PDF.',
  async run(f, o, step) {
    const d = await openPdf(f), pages = d.getPages(), list = pageList(o.pages, pages.length), cut = new Map();
    if (o.how === 'auto') {
      const pdf = await readPdf(f); let least = null;
      for (const [i, n] of list.entries()) { const a = await inkArea(pdf, n), [W, H] = seenSize(pages[n]), m = o.keep * MM; if (a) { const c = [a[1] * H, (1 - a[2]) * W, (1 - a[3]) * H, a[0] * W].map(v => Math.max(0, v - m)); cut.set(n, c); least = least ? least.map((v, k) => Math.min(v, c[k])) : c; } await step(i + 1, list.length); }
      pdf.destroy(); if (!least) throw new Problem('These pages are empty, so there is nothing to crop to.');
      for (const n of list) cut.set(n, o.same ? least : cut.get(n) || least);
    } else for (const n of list) cut.set(n, [o.t, o.r, o.b, o.l].map(v => v * MM * (o.how === 'add' ? -1 : 1)));
    for (const n of list) {
      const p = pages[n], b = p.getCropBox(), q = turnOf(p) / 90, c = cut.get(n), side = i => c[(i + q) % 4], [t, r, bot, l] = [0, 1, 2, 3].map(side); // the edges as the file stores them
      const w = b.width - l - r, h = b.height - t - bot; if (w < 10 || h < 10) throw new Problem(`That would cut away all of page ${n + 1}.`);
      if (o.how === 'add') { const m = p.getMediaBox(); p.setMediaBox(Math.min(m.x, b.x + l), Math.min(m.y, b.y + bot), Math.max(m.width, w) + Math.max(0, m.x - b.x - l), Math.max(m.height, h) + Math.max(0, m.y - b.y - bot)); }
      p.setCropBox(b.x + l, b.y + bot, w, h);
    }
    return [await savePdf(d, `${stem(f.name)}-cropped.pdf`, plural(list.length, 'page'))];
  } });

pdfTool({ id: 'sheet-pdf', name: 'Pages per sheet', desc: 'Print 2, 4 or more pages on one sheet, or fold a booklet.', words: 'n-up nup booklet print handout 2 up 4 up imposition', each: true, verb: 'Arrange',
  opts: [{ id: 'n', label: 'On each sheet', choices: [['2', '2 pages'], ['4', '4 pages'], ['6', '6 pages'], ['9', '9 pages'], ['book', 'Booklet']] }, { id: 'paper', label: 'Paper', choices: [['a4', 'A4'], ['letter', 'US Letter'], ['a3', 'A3']] }, { id: 'gap', label: 'Space around pages', type: 'range', min: 0, max: 20, value: 6, unit: ' mm' }, { id: 'line', label: 'Draw a thin frame', type: 'check', value: true, show: o => o.n !== 'book' }],
  about: 'For a booklet, print on both sides, flip on the short edge, then fold the stack in the middle.',
  async run(f, o, step) {
    const d = await openPdf(f), out = await PDFLib.PDFDocument.create(), all = await pagesToPlace(d, out), book = o.n === 'book', per = book ? 2 : +o.n, [a, b] = PAPER[o.paper], g = o.gap * MM;
    let order = [...all.keys()]; if (book) { const m = Math.ceil(all.length / 4) * 4; order = []; for (let i = 0; i < m / 2; i++) order.push(...(i % 2 ? [i, m - 1 - i] : [m - 1 - i, i])); }
    const tall = all[0].size[1] >= all[0].size[0], wide = per === 4 || per === 9 ? !tall : tall, [W, H] = wide ? [b, a] : [a, b], long = { 2: 2, 4: 2, 6: 3, 9: 3 }[per], cols = wide ? long : per / long, rows = per / cols;
    for (let i = 0; i < order.length; i += per) {
      const p = out.addPage([W, H]);
      order.slice(i, i + per).forEach((n, k) => { if (!all[n]) return; const w = W / cols, h = H / rows, x = (k % cols) * w, y = H - (Math.floor(k / cols) + 1) * h, [sw, sh] = all[n].size, s = Math.min((w - g) / sw, (h - g) / sh); placePage(p, all[n], x + g / 2, y + g / 2, w - g, h - g); if (o.line && !book) p.drawRectangle({ x: x + (w - sw * s) / 2, y: y + (h - sh * s) / 2, width: sw * s, height: sh * s, borderWidth: 0.6, borderColor: PDFLib.grayscale(0.65), opacity: 0 }); });
      await step(i + per, order.length);
    }
    return [await savePdf(out, `${stem(f.name)}-${book ? 'booklet' : `${per}-up`}.pdf`, `${plural(all.length, 'page')} on ${plural(out.getPageCount(), 'side')}`)];
  } });

pdfTool({ id: 'stamp-pdf', name: 'Header and footer', desc: 'Add a title, date, file name or case number to every page.', words: 'bates numbering header footer date stamp text', each: true, verb: 'Add to pages',
  opts: [{ id: 'text', label: 'Text', type: 'text', value: '{file}, page {page} of {pages}' }, { id: 'where', label: 'Position', value: 'bc', choices: [['tl', 'Top left'], ['tc', 'Top centre'], ['tr', 'Top right'], ['bl', 'Bottom left'], ['bc', 'Bottom centre'], ['br', 'Bottom right']] }, { id: 'size', label: 'Size', type: 'range', min: 6, max: 28, value: 10, unit: ' pt' }, { id: 'colour', label: 'Colour', type: 'color', value: '#444444' },
    { id: 'start', label: 'First {number}', type: 'number', value: 1, min: 0, max: 99999999, show: o => o.text.includes('{number}') }, { id: 'digits', label: 'Digits in {number}', type: 'number', value: 6, min: 1, max: 12, show: o => o.text.includes('{number}') }, { id: 'edge', label: 'Distance from the edge', type: 'range', min: 3, max: 30, value: 8, unit: ' mm' }, PAGES],
  about: 'You can use {page}, {pages}, {date}, {file} and {number}. {number} keeps counting from the number you choose, like the Bates numbers used in legal papers.',
  async run(f, o, step) {
    if (!o.text.trim()) throw new Problem('Type the text first.');
    const d = await openPdf(f), pages = d.getPages(), list = pageList(o.pages, pages.length), kept = new Map(), vars = o.vars || {};
    for (const [i, n] of list.entries()) {
      const t = o.text.replace(/\{(page|pages|date|file|number)\}/g, (_, k) => ({ page: vars.page ?? n + 1, pages: vars.pages ?? pages.length, date: new Date().toLocaleDateString(), file: vars.file ?? stem(f.name), number: String(o.start + i).padStart(o.digits, '0') })[k]);
      if (!kept.has(t)) kept.set(t, await textPicture(d, t, 44, o.colour, '500 {}px Geist, sans-serif')); const pic = kept.get(t), [W, H] = seenSize(pages[n]), m = o.edge * MM;
      let h = o.size * 1.35, w = pic.w * h / pic.h; if (w > W - 2 * m) { h *= (W - 2 * m) / w; w = W - 2 * m; }
      stampPage(pages[n], pic.img, { l: m, c: (W - w) / 2, r: W - w - m }[o.where[1]], o.where[0] === 't' ? m : H - m - h, w, h); await step(i + 1, list.length);
    }
    return [await savePdf(d, `${stem(f.name)}-stamped.pdf`)];
  } });

pdfTool({ id: 'tidy-pdf', name: 'Tidy up PDF', desc: 'Drop blank pages, comments, form fields and hidden extras.', words: 'flatten blank pages annotations comments remove attachments javascript form lock answers', each: true, verb: 'Tidy up',
  opts: [{ id: 'blank', label: 'Remove blank pages', type: 'check', value: true }, { id: 'flat', label: 'Turn form answers into plain text on the page', type: 'check', value: true }, { id: 'notes', label: 'Remove comments and highlights', type: 'check' }, { id: 'links', label: 'Remove links', type: 'check' }, { id: 'extras', label: 'Remove attachments and scripts', type: 'check', value: true }, { id: 'info', label: 'Remove title and author', type: 'check' }],
  async run(f, o, step) {
    const d = await openPdf(f), N = PDFLib.PDFName, did = [];
    if (o.flat) { const form = d.getForm(), n = form.getFields().length; if (n) try { form.flatten(); did.push(`${plural(n, 'form field')} fixed in place`); } catch (e) { console.warn(e); did.push('Some form fields couldn’t be changed'); } }
    let notes = 0, links = 0;
    if (o.notes || o.links) for (const p of d.getPages()) { const a = p.node.Annots(); if (!a) continue; for (let i = a.size() - 1; i >= 0; i--) { const s = a.lookup(i)?.get?.(N.of('Subtype'))?.toString(); if (s === '/Link' ? o.links : o.notes && s !== '/Widget') { a.remove(i); s === '/Link' ? links++ : notes++; } } }
    if (notes) did.push(`${plural(notes, 'comment')} removed`); if (links) did.push(`${plural(links, 'link')} removed`);
    if (o.extras) {
      const names = d.catalog.lookup(N.of('Names')); let n = 0; for (const k of ['EmbeddedFiles', 'JavaScript']) if (names?.get?.(N.of(k))) { names.delete(N.of(k)); n++; }
      for (const k of ['OpenAction', 'AA']) if (d.catalog.get(N.of(k))) { d.catalog.delete(N.of(k)); n++; } for (const p of d.getPages()) if (p.node.get(N.of('AA'))) { p.node.delete(N.of('AA')); n++; } if (n) did.push('Attachments and scripts removed');
    }
    if (o.info) { if (d.context.trailerInfo.Info) { d.context.delete(d.context.trailerInfo.Info); d.context.trailerInfo.Info = undefined; } const m = d.catalog.get(N.of('Metadata')); if (m) { d.context.delete(m); d.catalog.delete(N.of('Metadata')); } did.push('Details removed'); }
    if (o.blank) { const pdf = await readPdf(f), empty = []; for (let n = 0; n < pdf.numPages; n++) { if (!await inkArea(pdf, n)) empty.push(n); await step(n + 1, pdf.numPages); } pdf.destroy(); if (empty.length === d.getPageCount()) throw new Problem('Every page is blank.'); for (const n of empty.reverse()) d.removePage(n); if (empty.length) did.push(`${plural(empty.length, 'blank page')} removed`); }
    // copying into a new file leaves the removed parts behind
    const out = await PDFLib.PDFDocument.create(); for (const p of await out.copyPages(d, d.getPageIndices())) out.addPage(p); const keepForm = d.catalog.get(N.of('AcroForm')) && !o.flat;
    return [make(`${stem(f.name)}-tidy.pdf`, await (keepForm ? d : out).save({ updateFieldAppearances: false }), did.join(' · ') || 'Nothing needed removing')];
  } });

pdfTool({ id: 'size-pdf', name: 'Change page size', desc: 'Make every page A4, Letter or a size of your own.', words: 'resize pages a4 letter legal scale paper', each: true, verb: 'Resize',
  opts: [{ id: 'to', label: 'Page size', value: 'a4', choices: [['a4', 'A4'], ['letter', 'US Letter'], ['a3', 'A3'], ['a5', 'A5'], ['legal', 'US Legal'], ['own', 'My own']] }, { id: 'w', label: 'Width (mm)', type: 'number', value: 148, min: 20, max: 3000, step: 'any', show: o => o.to === 'own' }, { id: 'h', label: 'Height (mm)', type: 'number', value: 210, min: 20, max: 3000, step: 'any', show: o => o.to === 'own' },
    { id: 'way', label: 'Which way up', choices: [['auto', 'Same as each page'], ['tall', 'Tall'], ['wide', 'Wide']] }, { id: 'fit', label: 'Content', choices: [['fit', 'Scale to fit'], ['same', 'Keep its size']] }],
  about: 'Links and comments don’t survive a change of page size. Form answers are kept as plain text.',
  async run(f, o, step) {
    const d = await openPdf(f), out = await PDFLib.PDFDocument.create(), all = await pagesToPlace(d, out); let s = o.to === 'own' ? [o.w * MM, o.h * MM] : PAPER[o.to]; const [a, b] = [Math.min(...s), Math.max(...s)];
    for (const [i, p] of all.entries()) { const wide = o.way === 'wide' || (o.way === 'auto' && p.size[0] > p.size[1]), [W, H] = wide ? [b, a] : [a, b]; placePage(out.addPage([W, H]), p, 0, 0, W, H, o.fit === 'same' ? 1 : undefined); await step(i + 1, all.length); }
    return [await savePdf(out, `${stem(f.name)}-${o.to === 'own' ? 'resized' : o.to}.pdf`, plural(all.length, 'page'))];
  } });

pdfTool({ id: 'mix-pdf', name: 'Mix two PDFs', desc: 'Take pages in turn from two files, for two-sided scans.', words: 'interleave alternate duplex scan odd even collate', multi: true, order: true, min: 2, verb: 'Mix',
  opts: [{ id: 'back', label: 'The second file is in reverse order', type: 'check', value: true }], about: 'For scanners that only read one side: scan all the fronts, turn the stack over, scan the backs, then mix the two files here.',
  async run(files, o) {
    if (files.length !== 2) throw new Problem('Add exactly two PDFs: the fronts, then the backs.');
    const [a, b] = await Promise.all(files.map(f => openPdf(f))), out = await PDFLib.PDFDocument.create(), pa = await out.copyPages(a, a.getPageIndices()), pb = await out.copyPages(b, b.getPageIndices()); if (o.back) pb.reverse();
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) { if (pa[i]) out.addPage(pa[i]); if (pb[i]) out.addPage(pb[i]); }
    return [await savePdf(out, `${stem(files[0].name)}-mixed.pdf`, plural(out.getPageCount(), 'page') + (pa.length === pb.length ? '' : ` · The files had ${pa.length} and ${pb.length} pages, so check the end`))];
  } });

pdfTool({ id: 'pdf-pictures', name: 'Pictures from PDF', desc: 'Pull out the photos and pictures inside a PDF.', words: 'extract images photos', each: true, verb: 'Get pictures', opts: [{ id: 'least', label: 'Skip pictures narrower than', type: 'range', min: 10, max: 500, step: 10, value: 60, unit: ' px' }, PAGES, PASSWORD],
  about: 'You get each picture at the size it’s stored. Drawings made of lines aren’t pictures; use PDF to images for those.',
  async run(f, o, step) {
    const pdf = await readPdf(f, o.password), list = pageList(o.pages, pdf.numPages), seen = new Set(), out = [];
    for (const [i, n] of list.entries()) {
      const page = await pdf.getPage(n + 1);
      for (const p of await pagePictures(page)) { const b = await bytes(p.blob); let h = b.length; for (let k = 0; k < b.length; k += 97) h = (h * 31 + b[k]) | 0; if (seen.has(h)) continue; seen.add(h); const im = await loadImage(new File([p.blob], `x.${p.kind}`)); if (im.width < o.least) continue; out.push(make(`${stem(f.name)}-picture-${out.length + 1}.${p.kind}`, p.blob, `${im.width} × ${im.height} · Page ${n + 1}`)); }
      page.cleanup(); await step(i + 1, list.length);
    }
    pdf.destroy(); if (!out.length) throw new Problem('No pictures were found. Drawings made of lines don’t count; try PDF to images.'); return out;
  } });

pdfTool({ id: 'compare-pdf', name: 'Compare PDFs', desc: 'See what changed between two versions of a PDF.', words: 'diff difference versions contract changes', accept: null, takes: ['pdf'],
  about: 'Pages are compared one to one. If a page was added in the middle, every page after it shows as changed.',
  view(root, first) {
    const got = [null, null], names = ['Original', 'New version'], out = el('div', { class: 'stage' }); let page = 0, turn = 0;
    const slot = i => { const say = el('p', {}, 'PDF'), title = el('h2', {}, names[i]), input = el('input', { type: 'file', accept: '.pdf', hidden: true, id: `pdf-${i}`, onchange: () => { if (input.files[0]) put(i, input.files[0]); input.value = ''; } }); return { say, box: el('div', { class: 'drop' }, el('div', { class: 'fan n1' }, sheet('pdf')), el('div', { class: 'say' }, title, say), button('Choose file', () => input.click(), { class: got[i] ? null : 'solid' }), input) }; };
    const slots = [slot(0), slot(1)]; slots.forEach((s, i) => { s.box.ondrop = e => { const f = [...(e.dataTransfer?.files || [])].find(f => extOf(f.name) === 'pdf'); if (f) { e.preventDefault(); e.stopPropagation(); document.body.classList.remove('dragging'); put(i, f); } }; });
    async function put(i, f) { if (extOf(f.name) !== 'pdf') return toast('This tool takes PDF'); got[i] = f; slots[i].say.textContent = f.name; root.classList.toggle('has', !!(got[0] || got[1])); if (got[0] && got[1]) { page = 0; try { await draw(true); } catch (e) { out.replaceChildren(el('ul', { class: 'errors' }, el('li', {}, explain(e)))); } } }
    let docs, texts, looks;
    async function draw(fresh) {
      const me = ++turn;
      if (fresh) {
        out.replaceChildren(el('p', { class: 'status', role: 'status' }, 'Comparing…')); docs?.forEach(d => d.destroy()); docs = [await readPdf(got[0]), await readPdf(got[1])]; await need('diff'); texts = []; looks = [];
        const most = Math.max(docs[0].numPages, docs[1].numPages);
        for (let n = 1; n <= most; n++) {
          const both = await Promise.all(docs.map(async d => { if (n > d.numPages) return null; const p = await d.getPage(n), t = (await p.getTextContent()).items.map(x => x.str + (x.hasEOL ? '\n' : ' ')).join('').replace(/[ \t]+/g, ' ').trim(), v = p.getViewport({ scale: 1 }), c = await drawPage(p, 220 / Math.max(v.width, v.height)); p.cleanup(); return { t, c }; })); if (me !== turn) return;
          const parts = Diff.diffWordsWithSpace(both[0]?.t || '', both[1]?.t || '', { timeout: 3000 }) || []; texts.push(parts); looks.push(!both[0] ? 'added' : !both[1] ? 'removed' : parts.some(p => (p.added || p.removed) && p.value.trim()) ? 'text' : pixels(both[0].c, both[1].c).n > 6 ? 'look' : ''); await breathe();
        }
        page = Math.max(0, looks.findIndex(Boolean));
      }
      const changed = looks.filter(Boolean).length, word = { '': 'No change', text: 'Words changed', look: 'Only the look changed', added: 'New page', removed: 'Page removed' }, view = el('div', { class: 'twin' });
      out.replaceChildren(el('section', { class: 'answer' }, el('p', { class: 'answer-label' }, `${plural(docs[0].numPages, 'page')} and ${plural(docs[1].numPages, 'page')} compared`), el('div', { class: 'answer-value', role: 'status' }, changed ? `${plural(changed, 'page')} changed` : 'The two files match')),
        el('div', { class: 'quick' }, looks.map((l, i) => (l || looks.length <= 40) && button(`${i + 1}`, () => { page = i; draw(); }, { class: l ? 'changed' : null, title: word[l], aria: { pressed: i === page, label: `Page ${i + 1}, ${word[l]}` } }))),
        card(`Page ${page + 1}: ${word[looks[page]]}`, view, looks[page] === 'text' && el('div', { class: 'out' }, el('div', { class: 'diff' }, texts[page].map(p => p.added ? el('ins', {}, p.value) : p.removed ? el('del', {}, p.value) : p.value.length > 400 ? `${p.value.slice(0, 160)} … ${p.value.slice(-160)}` : p.value)))));
      const pics = await Promise.all(docs.map(async d => { if (page >= d.numPages) return null; const p = await d.getPage(page + 1), v = p.getViewport({ scale: 1 }); return drawPage(p, 1100 / Math.max(v.width, v.height)); })); if (me !== turn) return;
      const marks = pics[0] && pics[1] ? pixels(...pics) : null;
      view.append(...pics.map((c, i) => { if (c && marks) { const g = c.getContext('2d'); g.fillStyle = i ? '#12b76a55' : '#f0443855'; for (const [x, y] of marks.spots) g.fillRect(x, y, 12, 12); } return el('div', {}, el('h3', {}, names[i]), c ? el('div', { class: 'peek-pic' }, c) : el('p', { class: 'status' }, 'This version has no such page.')); }));
    }
    function pixels(a, b) { // small squares that differ
      const w = Math.min(a.width, b.width), h = Math.min(a.height, b.height), x = a.getContext('2d').getImageData(0, 0, w, h).data, y = b.getContext('2d').getImageData(0, 0, w, h).data, spots = [], s = 12; let n = 0;
      for (let q = 0; q < h; q += s) for (let p = 0; p < w; p += s) { let k = 0; for (let j = q; j < Math.min(h, q + s); j++) for (let i = p; i < Math.min(w, p + s); i++) { const z = (j * w + i) * 4; if (Math.abs(x[z] - y[z]) + Math.abs(x[z + 1] - y[z + 1]) + Math.abs(x[z + 2] - y[z + 2]) > 120) k++; } if (k > 2) { spots.push([p, q]); n += k; } }
      return { spots, n };
    }
    root.append(el('div', { class: 'pair-drop' }, slots.map(s => s.box)), out); root.addFiles = files => { for (const f of files.filter(f => extOf(f.name) === 'pdf').slice(0, 2)) put(got[0] ? 1 : 0, f); }; if (first) root.addFiles(first);
    return () => { turn++; docs?.forEach(d => d.destroy()); };
  } });
