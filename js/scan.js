'use strict';
/* Reading scans, PDF passwords, tables out of PDFs, and blacking out. */

/* ---------- text recognition, in a worker so the page stays responsive ---------- */
const ocrWorker = () => {
  let api, m, report = () => {};
  onmessage = async ({ data }) => {
    try {
      if (!api) {
        m = await self.TesseractCore({ TesseractProgress: p => report(p) });
        m.FS.writeFile('eng.traineddata', data.model);
        api = new m.TessBaseAPI();
        if (api.Init(null, 'eng', 1) === -1) throw new Error('model');
      }
      report = p => postMessage({ id: data.id, progress: Math.max(0, (p - 30) / 70) });
      m.FS.writeFile('/input', data.png);
      if (api.SetImageFile(1, 0) === 1) throw new Error('image');
      if (data.find) { api.FindLines(); return postMessage({ id: data.id, answer: api.GetGradient ? api.GetGradient() : api.GetAngle() }); }
      api.Recognize(null);
      postMessage({ id: data.id, answer: api.GetTSVText(0) });
    } catch (e) { postMessage({ id: data.id, error: String(e?.message || e) }); }
  };
};
const BULLET = /^[*•°»«¢.·e©®]$/; // what a round bullet is usually mistaken for
let ocrReady, ocrIdle;
async function ocrStart() {
  await need('ocr');
  const model = new Uint8Array(await new Response(new Blob([Uint8Array.from(atob(OCR_ENGLISH), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const url = URL.createObjectURL(new Blob([`(${OCR_CORE})();(${ocrWorker})()`], { type: 'text/javascript' }));
  return { worker: new Worker(url), model, sent: false, next: 0 };
}
async function askReader(canvas, find, onprogress = () => {}) {
  clearTimeout(ocrIdle);
  const o = await (ocrReady ||= ocrStart().catch(e => { ocrReady = null; throw e; })), id = ++o.next;
  const png = await bytes(await canvasBlob(canvas, 'png'));
  const answer = await new Promise((ok, bad) => {
    const fail = e => { o.worker.terminate(); ocrReady = null; console.error('Text recognition', e); bad(new Problem('The text in this picture couldn’t be read. Try a smaller or clearer picture.')); };
    o.worker.addEventListener('error', fail);
    o.worker.addEventListener('message', function get({ data }) {
      if (data.id !== id) return;
      if (data.progress != null) return onprogress(data.progress);
      o.worker.removeEventListener('message', get); o.worker.removeEventListener('error', fail);
      if (data.error) fail(data.error); else ok(data.answer);
    });
    o.worker.postMessage({ id, png, find, model: o.sent ? null : o.model }); o.sent = true; o.model = null;
  });
  // The model takes a lot of memory, so it is let go after a while.
  ocrIdle = setTimeout(() => { o.worker.terminate(); ocrReady = null; }, 60000);
  return answer;
}

/* Turns the page straight and wipes out ruled lines, which otherwise hide the words in a table. */
function tidyScan(from, turn) {
  const W = from.width, H = from.height, c = el('canvas', { width: W, height: H }), g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.translate(W / 2, H / 2); g.rotate(turn); g.drawImage(from, -W / 2, -H / 2); g.setTransform(1, 0, 0, 1, 0, 0);
  const img = g.getImageData(0, 0, W, H), d = img.data, grey = new Uint8Array(W * H), count = new Uint32Array(256);
  for (let i = 0; i < grey.length; i++) count[grey[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 151 + d[i * 4 + 2] * 28) >> 8]++;
  let paper = 255; for (let n = 0; paper > 0 && (n += count[paper]) < grey.length / 2;) paper--;
  const dark = Math.max(40, paper - 55), hits = [];
  // A line is one long dark run, longer than any letter is wide or tall.
  const scan = (rows, length, at, least) => { for (let r = 0; r < rows; r++) for (let i = 0, start = -1, miss = 0; i <= length; i++) {
    if (i < length && grey[at(r, i)] < dark) { if (start < 0) start = i; miss = 0; }
    else if (start >= 0 && (i === length || ++miss > 2)) { if (i - miss - start >= least) hits.push([at, r, start, i - miss, rows]); start = -1; miss = 0; }
  } };
  scan(H, W, (y, x) => y * W + x, W / 14); scan(W, H, (x, y) => y * W + x, H / 32);
  const line = new Uint8Array(W * H);
  for (const [at, r, a, b] of hits) for (let i = a; i <= b; i++) if (i >= 0) line[at(r, i)] = 1;
  for (const [at, r, a, b, rows] of hits) {
    let up = r, down = r, thin = Infinity;
    for (let n = 1; n < 10; n++) { // measured in several places, as one may be where two lines cross
      const i = a + Math.floor((b - a) * n / 10); let u = r, v = r;
      while (u > 0 && r - u < 20 && line[at(u, i)]) u--; while (v < rows - 1 && v - r < 20 && line[at(v, i)]) v++;
      if (v - u < thin) { thin = v - u; up = u; down = v; }
    }
    if (thin > 14) continue; // a solid block, not a line
    up = Math.max(0, up - 3); down = Math.min(rows - 1, down + 3);
    for (let i = a; i <= b; i++) { const u = at(up, i), v = at(down, i), s = (grey[u] > grey[v] ? u : v) * 4; for (let q = Math.max(0, r - 2); q <= Math.min(rows - 1, r + 2); q++) { const t = at(q, i) * 4; d[t] = d[s]; d[t + 1] = d[s + 1]; d[t + 2] = d[s + 2]; } }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/* Finds the lines of words in a picture. Places are in pixels of the straightened page; back() gives the spot on the original. */
async function readPicture(canvas, { onprogress } = {}) {
  let turn = await askReader(canvas, true);
  if (!(Math.abs(turn) >= 0.003 && Math.abs(turn) < 0.5)) turn = 0;
  const tsv = await askReader(tidyScan(canvas, turn), false, onprogress);
  const lines = new Map();
  for (const row of tsv.split('\n')) {
    const [kind, , block, para, n, , x, y, w, h, sure, ...rest] = row.split('\t'), text = rest.join('\t').trim();
    if (kind !== '5' || !text || (+sure < 30 && !BULLET.test(text))) continue;
    if (/^[|;:!'"`~_[\]{}\\]+$/.test(text)) continue; // specks
    const key = `${block}.${para}.${n}`;
    if (!lines.has(key)) lines.set(key, { para: `${block}.${para}`, words: [] });
    lines.get(key).words.push({ text, sure: +sure, x0: +x, y0: +y, x1: +x + +w, y1: +y + +h });
  }
  // A photo without writing gives scattered junk. Real text is mostly clear words.
  const words = [...lines.values()].flatMap(l => l.words), clear = words.filter(w => w.sure >= 70 && /[\p{L}\d]{2}/u.test(w.text));
  if (clear.length < 2 || clear.length < words.length * 0.4) return [];
  const tall = a => a.sort((x, y) => x - y)[a.length >> 1] || 0;
  const list = [...lines.values()].map(l => ({ ...l, y0: Math.min(...l.words.map(w => w.y0)), y1: Math.max(...l.words.map(w => w.y1)), h: tall(l.words.map(w => w.y1 - w.y0)) }));
  const usual = tall(list.flatMap(l => l.words.map(() => l.h)));
  for (const l of list) if (Math.abs(l.h - usual) < usual * 0.35) l.h = usual; // small differences are only noise
  for (const l of list) if (l.words.length > 1 && BULLET.test(l.words[0].text) && l.words[1].x0 - l.words[0].x1 > l.h * 0.4) l.words[0].text = '•';
  const cx = canvas.width / 2, cy = canvas.height / 2, cos = Math.cos(-turn), sin = Math.sin(-turn);
  list.back = (x, y) => [cx + (x - cx) * cos - (y - cy) * sin, cy + (x - cx) * sin + (y - cy) * cos];
  return list;
}
const scanText = lines => { let out = '', at = ''; for (const l of lines) { if (at && l.para !== at) out += '\n'; at = l.para; out += l.words.map(w => w.text).join(' ') + '\n'; } return out; };
const scanScale = (w, h) => Math.min(300 / 72, 3400 / Math.max(w, h));

/* A scanned page in the same shape pageLines() gives for a page with text. */
async function scanLines(page, onprogress) {
  const v = page.getViewport({ scale: 1 }), k = scanScale(v.width, v.height), found = await readPicture(await drawPage(page, k), { onprogress });
  return groupLines(found.flatMap(l => l.words.map(w => ({ text: w.text, x: w.x0 / k, y: l.y1 / k, w: (w.x1 - w.x0) / k, size: Math.max(6, Math.round(l.h / k * 1.28)), bold: false, italic: false, font: 'Calibri' }))), v);
}

/* Lays invisible words over a page, so it can be searched and copied. */
function hideWords(page, font, key, lines, place) {
  const P = PDFLib;
  for (const l of lines) for (const w of l.words) {
    const text = [...w.text].filter(c => { try { font.encodeText(c); return true; } catch { return false; } }).join('');
    if (!text) continue;
    const [ax, ay] = place(w.x0, l.y1), [bx, by] = place(w.x1, l.y1), [cx, cy] = place(w.x0, l.y0);
    const long = Math.hypot(bx - ax, by - ay) || 1, s = Math.max(1, Math.hypot(cx - ax, cy - ay) * 0.8), cos = (bx - ax) / long, sin = (by - ay) / long;
    page.pushOperators(P.pushGraphicsState(), P.beginText(), P.setTextRenderingMode(P.TextRenderingMode.Invisible), P.setFontAndSize(key, s),
      P.setCharacterSqueeze(100 * long / Math.max(0.1, font.widthOfTextAtSize(text, s))), P.setTextMatrix(cos, sin, -sin, cos, ax, ay), P.showText(font.encodeText(text + ' ')), P.endText(), P.popGraphicsState());
  }
}

async function readScan(f, o, step) {
  const name = stem(f.name), pdfIn = extOf(f.name) === 'pdf';
  const none = new Problem('No words were found. Try a sharper or straighter picture. Only English and similar Latin letters can be read.');
  const pictures = [];
  let pdf;
  if (pdfIn) pdf = await readPdf(f, o.password);
  else { const i = await loadImage(f), k = Math.min(3, Math.max(1, 1600 / Math.max(i.width, i.height)), 3800 / Math.max(i.width, i.height)); pictures.push(paint(i, i.width * k, i.height * k, '#fff')); }
  const total = pdf ? pdf.numPages : 1, tick = n => p => step(n + p, total);
  if (o.to === 'pdf') {
    await need('pdflib');
    const d = pdfIn ? await openPdf(f, o.password) : await PDFLib.PDFDocument.create(), font = await d.embedFont(PDFLib.StandardFonts.Helvetica);
    let words = 0, had = 0;
    for (let n = 0; n < total; n++) {
      let page, place, c;
      if (pdf) {
        const p = await pdf.getPage(n + 1);
        if ((await p.getTextContent()).items.some(t => t.str.trim())) { had++; await step(n + 1, total); continue; }
        const size1 = p.getViewport({ scale: 1 }), k = scanScale(size1.width, size1.height), v = p.getViewport({ scale: k });
        c = await drawPage(p, k); page = d.getPage(n); place = (x, y) => v.convertToPdfPoint(x, y); p.cleanup();
      } else {
        c = pictures[0]; const k = Math.min(0.75, 842 / Math.max(c.width, c.height));
        page = d.addPage([c.width * k, c.height * k]); page.drawImage(await d.embedJpg(await bytes(await canvasBlob(c, 'jpg', 0.88))), { x: 0, y: 0, width: c.width * k, height: c.height * k });
        place = (x, y) => [x * k, (c.height - y) * k];
      }
      const lines = await readPicture(c, { onprogress: tick(n) }); words += lines.length;
      if (lines.length) hideWords(page, font, page.node.newFontDictionary('Scan', font.ref), lines, (x, y) => place(...lines.back(x, y)));
      await step(n + 1, total);
    }
    pdf?.destroy();
    if (had === total) throw new Problem('Every page of this PDF already has text you can search.');
    if (!words) throw none;
    return [await savePdf(d, `${name}-searchable.pdf`, 'Looks the same, but you can now search and copy its words')];
  }
  if (o.to === 'docx' && pdf) { pdf.destroy(); return pdfToWord(f, { mode: 'text', ocr: true, password: o.password }, step); }
  let text = '';
  const all = [];
  for (let n = 0; n < total; n++) {
    let c = pictures[0];
    if (pdf) { const p = await pdf.getPage(n + 1), v = p.getViewport({ scale: 1 }); c = await drawPage(p, scanScale(v.width, v.height)); p.cleanup(); }
    const lines = await readPicture(c, { onprogress: tick(n) }); all.push(...lines);
    text += scanText(lines) + (n < total - 1 ? '\n' : ''); await step(n + 1, total);
  }
  pdf?.destroy();
  if (!text.trim()) throw none;
  if (o.to === 'txt') return [make(`${name}.txt`, text, plural(text.trim().split(/\s+/).length, 'word'))];
  await need('docx');
  const paragraphs = text.trim().split(/\n{2,}/).map(p => new docx.Paragraph({ spacing: { after: 160 }, children: [new docx.TextRun({ text: p.replace(/-\n(?=[a-z])/g, '').replace(/\n/g, ' '), font: 'Calibri', size: 22 })] }));
  return [make(`${name}.docx`, await docx.Packer.toBlob(new docx.Document({ sections: [{ children: paragraphs }] })))];
}
pdfTool({ id: 'read-scan', name: 'Read a scan', desc: 'Turn a scan or photo into text you can search and edit.', icon: 'search-code', words: 'ocr text recognition image to text photo scanned searchable extract picture', accept: ['pdf', ...PICS], each: true, verb: 'Read the text', run: readScan,
  opts: [{ id: 'to', label: 'Make', choices: [['txt', 'Plain text'], ['pdf', 'Searchable PDF'], ['docx', 'Word document']] }, PASSWORD],
  about: 'Reads printed English and similar Latin letters, right on your device. It works best on sharp, straight pictures. Handwriting is hit and miss, so check the result.' });

/* ---------- tables ---------- */
const cellValue = s => { const t = s.trim(); return /^-?(\d{1,3}(,\d{3})+|\d{1,15})(\.\d+)?$/.test(t) && !/^-?0\d/.test(t) ? Number(t.replaceAll(',', '')) : t; };
/* The tables on a page as rows of text: ruled ones first, then words that line up. */
function tablesOn(info, ink) {
  const out = [], say = runs => runText(runs).trim(), blockText = b => b.type === 'table' ? b.rows.map(r => r.map(say).join(' ')).join('\n') : b.runs ? say(b.runs) : '';
  for (const b of pageLayout(info, ink).bands.flatMap(b => b.cols.flatMap(c => c.blocks)).flatMap(b => b.items || [b])) {
    if (b.type === 'table') out.push(b.rows.map(r => r.map(say)));
    if (b.type !== 'grid') continue;
    const at = v => b.cols.findIndex(x => Math.abs(x - v) < 0.5), rows = [];
    for (const [i, r] of b.grid.entries()) {
      const row = Array(b.cols.length - 1).fill(''), inner = r.find(c => c.blocks.length === 1 && c.blocks[0].type === 'table' && c.cs > 1);
      for (const c of r) row[Math.max(0, at(c.box.x0))] = c.blocks.map(blockText).filter(Boolean).join('\n');
      if (inner && r.length === 1) { rows.push(...inner.blocks[0].rows.map(q => q.map(say))); continue; } // several rows between two rules
      rows.push(row);
    }
    const used = rows[0] && [...Array(Math.max(...rows.map(r => r.length))).keys()].filter(c => rows.some(r => r[c])), kept = rows.filter(r => r.some(Boolean)).map(r => used.map(c => r[c] ?? ''));
    if (kept.length > 1 && used.length > 1) out.push(kept);
  }
  return out;
}
pdfTool({ id: 'pdf-to-excel', name: 'PDF to Excel', desc: 'Pull the tables out of a PDF into a spreadsheet.', icon: 'table', words: 'xlsx csv table extract bank statement', each: true,
  opts: [{ id: 'how', label: 'Put tables on', choices: [['each', 'A sheet for each table'], ['one', 'One sheet together']] }, { id: 'ocr', label: 'Read scanned pages', type: 'check', value: true }, PASSWORD],
  about: 'Tables are found by how the words line up. If a table comes out uneven, tidy it in the Table editor.',
  async run(f, o, step) {
    await need('xlsx');
    const pdf = await readPdf(f, o.password), book = XLSX.utils.book_new(), tables = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n); let info = await pageLines(page), read = false;
      if (!info.lines.length && o.ocr) read = info = await scanLines(page, p => step(n - 1 + p, pdf.numPages));
      if (info.lines.length) for (const t of tablesOn(info, read ? undefined : await pageInk(page))) tables.push({ n, rows: t.map(r => r.map(cellValue)) });
      page.cleanup(); await step(n, pdf.numPages);
    }
    pdf.destroy();
    if (!tables.length) throw new Problem('No tables were found in this PDF. PDF to Word may suit it better.');
    const add = (rows, name) => {
      const s = XLSX.utils.aoa_to_sheet(rows), wide = Math.max(...rows.map(r => r.length));
      s['!cols'] = Array.from({ length: wide }, (_, c) => ({ wch: Math.min(50, 2 + Math.max(6, ...rows.map(r => String(r[c] ?? '').length))) }));
      XLSX.utils.book_append_sheet(book, s, name);
    };
    if (o.how === 'one') add(tables.flatMap((t, i) => i ? [[], ...t.rows] : t.rows), 'Tables'); else tables.forEach((t, i) => add(t.rows, `Table ${i + 1} (page ${t.n})`));
    return [make(`${stem(f.name)}.xlsx`, XLSX.write(book, { bookType: 'xlsx', type: 'array' }), `${plural(tables.length, 'table')} found`)];
  } });

/* ---------- passwords ---------- */
pdfTool({ id: 'protect-pdf', name: 'Protect PDF', desc: 'Lock a PDF so it needs a password to open.', icon: 'lock', words: 'encrypt password secure lock', each: true, private: true, verb: 'Protect',
  opts: [{ id: 'pw', label: 'Password', type: 'password', strong: true }, { id: 'pw2', label: 'Same password again', type: 'password' }, { id: 'print', label: 'Allow printing', type: 'check', value: true }, { id: 'copy', label: 'Allow copying text', type: 'check', value: true }],
  about: 'Uses AES-256, and any up-to-date PDF reader can open it with the password. There is no way to recover a forgotten password. The printing and copying choices are requests that some readers ignore.',
  async run(f, o) {
    if (o.pw.length < 4) throw new Problem('Use a password of at least 4 characters. Longer is safer.');
    if (o.pw !== o.pw2) throw new Problem('The two passwords are different.');
    const d = await openPdf(f), owner = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
    d.encrypt({ userPassword: o.pw, ownerPassword: owner, permissions: { printing: o.print ? 'highResolution' : false, copying: o.copy, contentAccessibility: true, modifying: false } });
    return [await savePdf(d, `${stem(f.name)}-protected.pdf`, 'Needs your password to open')];
  } });
pdfTool({ id: 'unlock-pdf', name: 'Unlock PDF', desc: 'Remove the password from a PDF you can open.', icon: 'lock-open', words: 'decrypt password remove', each: true, private: true, verb: 'Unlock',
  opts: [{ id: 'pw', label: 'Its password', type: 'password' }], about: 'You need to know the password. This doesn’t guess or break passwords.',
  async run(f, o) {
    await need('pdflib');
    const data = await bytes(f), d = await openPdf(f, o.pw);
    if (!(await PDFLib.PDFDocument.load(data, { ignoreEncryption: true })).isEncrypted) throw new Problem(`${f.name} isn’t locked.`);
    const free = await PDFLib.PDFDocument.create();
    for (const p of await free.copyPages(d, d.getPageIndices())) free.addPage(p);
    return [await savePdf(free, `${stem(f.name)}-unlocked.pdf`, 'Opens without a password')];
  } });

/* ---------- blacking out ---------- */
pdfTool({ id: 'redact-pdf', name: 'Black out PDF', desc: 'Cover private details so they are really gone.', icon: 'eraser', words: 'redact hide censor remove private', accept: null, takes: ['pdf'],
  about: 'Pages you mark are saved as pictures, so the words under the black boxes are removed, not just covered. Other pages stay as they were.',
  view(root, first) {
    startWith(root, first, { accept: ['pdf'], async onfile(f, stage) {
      await openPdf(f); // stops early for locked or damaged files
      const pdf = await readPdf(f), out = el('div', { class: 'results' }), marks = [], paper = el('div', { class: 'paper marking' }), where = el('span', {});
      let n = 0, from = null, box = null;
      const place = (b, m) => Object.assign(b.style, { left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.w * 100}%`, height: `${m.h * 100}%` });
      async function show() {
        const at = n, page = await pdf.getPage(n + 1), c = await drawPage(page, 1100 / page.getViewport({ scale: 1 }).width);
        if (at !== n) return;
        paper.replaceChildren(c, ...marks.filter(m => m.n === n).map(m => { const b = el('div', { class: 'mark' }); place(b, m); return b; })); tell();
      }
      const tell = () => { where.textContent = `Page ${n + 1} of ${pdf.numPages}`; back.disabled = !n; next.disabled = n === pdf.numPages - 1; undo.disabled = save.disabled = !marks.length; count.textContent = marks.length ? `${plural(marks.length, 'box').replace('boxs', 'boxes')} on ${plural(new Set(marks.map(m => m.n)).size, 'page')}` : 'Drag over anything you want gone.'; };
      const back = iconButton('Previous page', 'arrow-left', () => { n--; show(); }), next = iconButton('Next page', 'arrow-right', () => { n++; show(); });
      const undo = button('Undo', () => { n = marks.pop().n; show(); }, {}, 'rotate-ccw'), count = el('p', { class: 'status' });
      const spot = e => { const r = paper.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height].map(v => Math.max(0, Math.min(1, v))); };
      const area = e => { const [x, y] = spot(e); return { n, x: Math.min(x, from[0]), y: Math.min(y, from[1]), w: Math.abs(x - from[0]), h: Math.abs(y - from[1]) }; };
      paper.onpointerdown = e => { if (e.button) return; e.preventDefault(); paper.setPointerCapture(e.pointerId); from = spot(e); box = el('div', { class: 'mark' }); paper.append(box); };
      paper.onpointermove = e => { if (from) place(box, area(e)); };
      paper.onpointerup = e => { if (!from) return; const m = area(e); from = null; if (m.w > 0.004 && m.h > 0.003) { marks.push(m); tell(); } else box.remove(); };
      paper.onpointercancel = () => { from = null; box?.remove(); };
      const save = button('Save blacked-out PDF', async () => {
        save.disabled = true; count.textContent = 'Working…';
        try {
          // Built as a new file, so nothing from the marked pages is left behind.
          const d = await openPdf(f), free = await PDFLib.PDFDocument.create(), hit = new Set(marks.map(m => m.n));
          for (let i = 0; i < pdf.numPages; i++) {
            if (!hit.has(i)) { const [p] = await free.copyPages(d, [i]); free.addPage(p); continue; }
            const page = await pdf.getPage(i + 1), v = page.getViewport({ scale: 1 }), c = await drawPage(page, Math.min(200 / 72, 5000 / Math.max(v.width, v.height))), g = c.getContext('2d');
            g.fillStyle = '#000'; for (const m of marks.filter(x => x.n === i)) g.fillRect(m.x * c.width, m.y * c.height, m.w * c.width, m.h * c.height);
            free.addPage([v.width, v.height]).drawImage(await free.embedJpg(await bytes(await canvasBlob(c, 'jpg', 0.9))), { x: 0, y: 0, width: v.width, height: v.height });
            page.cleanup(); await breathe();
          }
          const list = [await savePdf(free, `${stem(f.name)}-blacked-out.pdf`, 'The covered words are gone from the file')];
          await saved.add(list, 'redact-pdf'); showResults(out, list);
        } catch (e) { showResults(out, [], [explain(e)]); }
        tell();
      }, { class: 'solid' });
      stage.replaceChildren(el('div', { class: 'split' }, el('div', {}, el('div', { class: 'bar' }, back, where, next, undo), paper), el('div', { class: 'side' }, el('h2', {}, 'Black out'), count, save, out)));
      await show();
    } });
  } });
