'use strict';
/* Documents and spreadsheets. Documents pass through HTML on their way to another format. */

const clean = html => DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe'], ALLOW_DATA_ATTR: false });
const parse = html => new DOMParser().parseFromString(html, 'text/html').body;
const escapeHtml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

async function toHtml(file) {
  await need('purify');
  const e = extOf(file.name);
  if (e === 'docx') {
    await need('mammoth');
    let r;
    try { r = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, { styleMap: ["p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => h2:fresh"] }); }
    catch { throw new Problem(`${file.name} is damaged, locked or isn't really a Word file.`); }
    return clean(r.value);
  }
  const text = await readText(file);
  if (e === 'md') { await need('marked'); return clean(marked.parse(text)); }
  if (e === 'html') return clean(text);
  return text.split(/\r?\n/).map(l => `<p>${escapeHtml(l) || '&nbsp;'}</p>`).join('');
}

/* Pictures the PDF and Word writers can use: PNG or JPG, with a known size. */
async function fixPictures(root) {
  for (const img of [...root.querySelectorAll('img')]) {
    const src = img.getAttribute('src') || '';
    if (!src.startsWith('data:image/')) { img.replaceWith(img.alt ? `[${img.alt}]` : ''); continue; }
    try {
      const p = await loadImage(src);
      if (!/^data:image\/(png|jpe?g)/.test(src)) { const c = el('canvas', { width: p.width, height: p.height }); c.getContext('2d').drawImage(p, 0, 0, p.width, p.height); img.src = c.toDataURL('image/png'); }
      const w = Math.min(p.width, 640);
      img.setAttribute('width', w); img.setAttribute('height', Math.round(p.height * w / p.width));
    } catch { img.remove(); }
  }
}

const BEYOND = /[^\u0000-\u052f\u1e00-\u1eff\u2000-\u20bf\u2100-\u215f\u2190-\u2193\u2200-\u22ff\ufb00-\ufb06\ufeff]/u;
async function makePdf(definition, text = '') {
  await need('pdfmake');
  const blob = await new Promise((ok, bad) => {
    const fail = e => bad(e.reason || e.error || e);
    addEventListener('unhandledrejection', fail, { once: true }); addEventListener('error', fail, { once: true });
    const done = b => { removeEventListener('unhandledrejection', fail); removeEventListener('error', fail); ok(b); };
    try { pdfMake.createPdf(definition).getBlob(done); } catch (e) { bad(e); }
  });
  return [blob, BEYOND.test(text) ? 'Some symbols or scripts aren’t in the built-in font and may show as boxes' : ''];
}

async function htmlToPdf(html, name) {
  await need('pdfmake');
  const body = parse(html);
  await fixPictures(body);
  for (const i of body.querySelectorAll('img')) i.removeAttribute('height');
  // line breaks between blocks would print as empty lines
  for (const n of [body, ...body.querySelectorAll('ul,ol,table,thead,tbody,tr,blockquote,div,section')]) for (const t of [...n.childNodes]) if (t.nodeType === 3 && !t.data.trim() && t.data.includes('\n')) t.remove();
  const content = htmlToPdfmake(body.innerHTML || '<p></p>', { window, tableAutoSize: true, defaultStyles: { a: { color: '#0a4fdc', decoration: 'underline' }, p: { margin: [0, 0, 0, 7] }, h1: { fontSize: 22, bold: true, margin: [0, 6, 0, 8], marginBottom: null }, h2: { fontSize: 16, bold: true, margin: [0, 10, 0, 6], marginBottom: null }, h3: { fontSize: 13, bold: true, margin: [0, 8, 0, 5], marginBottom: null }, th: { bold: true, fillColor: '#eef0f3' } } });
  const [blob, note] = await makePdf({ content, defaultStyle: { fontSize: 11, lineHeight: 1.2 }, pageMargins: [54, 54, 54, 54], info: { title: stem(name) } }, body.textContent);
  return make(`${stem(name)}.pdf`, blob, note);
}

async function htmlToWord(html, name) {
  await need('docx');
  const D = docx, body = parse(html);
  await fixPictures(body);
  let lists = 0;
  const inline = async (node, s = {}) => {
    const out = [];
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { const t = s.pre ? n.data : n.data.replace(/\s+/g, ' '); if (t) t.split('\n').forEach((x, i) => out.push(new D.TextRun({ text: x, break: i ? 1 : 0, bold: s.b, italics: s.i, strike: s.s, underline: s.u ? {} : undefined, font: s.code ? 'Consolas' : undefined, color: s.link ? '0A4FDC' : undefined, superScript: s.sup, subScript: s.sub }))); continue; }
      if (n.nodeType !== 1) continue;
      const t = n.localName;
      if (t === 'br') out.push(new D.TextRun({ break: 1 }));
      else if (t === 'img') out.push(new D.ImageRun({ type: n.src.startsWith('data:image/png') ? 'png' : 'jpg', data: Uint8Array.from(atob(n.src.split(',')[1]), c => c.charCodeAt(0)), transformation: { width: +n.getAttribute('width'), height: +n.getAttribute('height') } }));
      else {
        const next = { ...s, b: s.b || ['strong', 'b', 'th'].includes(t), i: s.i || ['em', 'i'].includes(t), s: s.s || ['del', 's', 'strike'].includes(t), u: s.u || t === 'u', code: s.code || t === 'code', sup: s.sup || t === 'sup', sub: s.sub || t === 'sub' };
        if (t === 'a' && /^(https?:|mailto:)/i.test(n.getAttribute('href') || '')) out.push(new D.ExternalHyperlink({ link: n.getAttribute('href'), children: await inline(n, { ...next, link: true, u: true }) }));
        else out.push(...await inline(n, next));
      }
    }
    return out;
  };
  const BLOCK = 'p,h1,h2,h3,h4,h5,h6,ul,ol,table,pre,blockquote,div,section,article,hr,main,header,footer';
  const blocks = async (root, ctx = {}) => {
    const out = []; let loose = document.createElement('span');
    const para = async (n, extra = {}, s) => out.push(new D.Paragraph({ spacing: { after: 120 }, ...(ctx.quote ? { indent: { left: 480 } } : {}), ...extra, children: await inline(n, { ...(ctx.quote ? { i: true } : {}), ...(ctx.bold ? { b: true } : {}), ...s }) }));
    const flush = async () => { if (loose.textContent.trim() || loose.querySelector('img')) await para(loose, ctx.first?.() || {}); loose = document.createElement('span'); };
    for (const n of [...root.childNodes]) {
      if (n.nodeType !== 1 || !n.matches(BLOCK)) { loose.append(n.cloneNode(true)); continue; }
      await flush();
      const t = n.localName;
      if (/^h[1-6]$/.test(t)) await para(n, { heading: `Heading${t[1]}`, spacing: { before: 240, after: 120 } });
      else if (t === 'p') await para(n, ctx.first?.() || {});
      else if (t === 'pre') await para(n, { shading: { type: 'clear', fill: 'F1F3F5' } }, { pre: true, code: true });
      else if (t === 'hr') out.push(new D.Paragraph({ thematicBreak: true }));
      else if (t === 'blockquote') out.push(...await blocks(n, { quote: true }));
      else if (t === 'ul' || t === 'ol') {
        const level = Math.min(ctx.level ?? 0, 8), instance = ++lists;
        for (const li of n.children) {
          let used = false;
          const first = () => used ? { indent: { left: 720 * (level + 1) } } : (used = true, { spacing: { after: 60 }, ...(t === 'ul' ? { bullet: { level } } : { numbering: { reference: 'numbers', level, instance } }) });
          out.push(...await blocks(li, { level: level + 1, first }));
        }
      } else if (t === 'table') {
        const rows = [...n.rows], wide = Math.max(1, ...rows.map(r => [...r.cells].reduce((s, c) => s + c.colSpan, 0)));
        if (rows.length) out.push(new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE }, columnWidths: Array(wide).fill(Math.floor(9000 / wide)), rows: await Promise.all(rows.map(async r => new D.TableRow({ children: await Promise.all((r.cells.length ? [...r.cells] : [document.createElement('td')]).map(async c => {
          const kids = await blocks(c, { bold: c.localName === 'th' }); return new D.TableCell({ columnSpan: c.colSpan, rowSpan: c.rowSpan || 1, margins: { left: 100, right: 100, top: 50, bottom: 50 }, children: kids.length ? kids : [new D.Paragraph({})] });
        })) }))) }), new D.Paragraph({}));
      } else out.push(...await blocks(n, ctx));
    }
    await flush();
    return out;
  };
  const children = await blocks(body);
  const levels = [...Array(9).keys()].map(level => ({ level, format: ['decimal', 'lowerLetter', 'lowerRoman'][level % 3], text: `%${level + 1}.`, alignment: 'left', style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } } }));
  const head = (size_, color = '1B2330') => ({ run: { size: size_, bold: true, color, font: 'Calibri' } });
  const doc = new D.Document({ numbering: { config: [{ reference: 'numbers', levels }] }, styles: { default: { document: { run: { font: 'Calibri', size: 22 } }, heading1: head(36), heading2: head(28), heading3: head(24) } }, sections: [{ children: children.length ? children : [new D.Paragraph({})] }] });
  return make(`${stem(name)}.docx`, await D.Packer.toBlob(doc));
}

async function convertDoc(file, to, step) {
  if (to === 'pdf' && extOf(file.name) === 'docx') return wordToPdf(file, step);
  const from = extOf(file.name), html = await toHtml(file), name = file.name;
  if (to === 'pdf') return htmlToPdf(html, name);
  if (to === 'docx') return htmlToWord(html, name);
  if (to === 'html') return make(`${stem(name)}.html`, `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(stem(name))}</title>\n<style>body{max-width:46rem;margin:2rem auto;padding:0 1rem;font:1rem/1.6 system-ui,sans-serif}img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:.4rem .6rem}pre{overflow:auto;background:#f3f4f6;padding:1rem}</style></head>\n<body>\n${html}\n</body></html>\n`);
  if (to === 'md') {
    if (from === 'txt') return make(`${stem(name)}.md`, await readText(file));
    await need('turndown');
    const root = parse(html);
    for (const t of root.querySelectorAll('table')) { // Markdown tables need a heading row and one line per cell
      for (const p of t.querySelectorAll('td p, th p')) p.replaceWith(...p.childNodes, ' ');
      const r = t.rows[0]; if (r && !r.querySelector('th')) for (const c of [...r.cells]) { const h = document.createElement('th'); h.append(...c.childNodes); c.replaceWith(h); }
    }
    const td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' }); td.use(turndownPluginGfm.gfm);
    return make(`${stem(name)}.md`, td.turndown(root) + '\n');
  }
  return make(`${stem(name)}.txt`, plainText(parse(html)));
}
function plainText(root) {
  let s = '';
  const walk = n => {
    if (n.nodeType === 3) { s += n.data.replace(/[^\S\u00a0]+/g, ' '); return; }
    if (n.nodeType !== 1) return;
    const t = n.localName;
    if (t === 'br') s += '\n'; if (t === 'li') s += '- '; if (t === 'pre') { s += n.textContent + '\n\n'; return; }
    n.childNodes.forEach(walk);
    if (t === 'td' || t === 'th') s = s.trimEnd() + '\t'; else if (t === 'tr' || t === 'li') s = s.trimEnd() + '\n'; else if (/^(p|h\d|ul|ol|table|blockquote)$/.test(t) && !n.closest('li,td,th')) s = s.trimEnd() + '\n\n';
  };
  walk(root);
  return s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

/* Opens the browser's print window with the document drawn as it looks in Word. */
async function printWord(file) {
  await need('preview');
  $('#print-frame')?.remove();
  const frame = el('iframe', { id: 'print-frame', title: 'Print preview' });
  document.body.append(frame);
  const d = frame.contentDocument;
  try { await docx_preview().renderAsync(await file.arrayBuffer(), d.body, d.head, { inWrapper: false, useBase64URL: true, ignoreLastRenderedPageBreak: false }); }
  catch { throw new Problem(`${file.name} is damaged, locked or isn't really a Word file.`); }
  const first = d.querySelector('section.docx');
  d.head.append(el('style', {}, `@page{margin:0;size:${first?.style.width || '210mm'} ${first?.style.minHeight || '297mm'}}html,body{margin:0}section.docx{break-after:page;margin:0;box-shadow:none}section.docx:last-of-type{break-after:auto}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}`));
  await d.fonts.ready; await Promise.all([...d.images].map(i => i.decode().catch(() => {})));
  frame.contentWindow.focus(); frame.contentWindow.print();
}
/* docx-preview and docx both call themselves "docx"; keep them apart. */
let previewLib;
function docx_preview() { return previewLib; }
{
  const load = need;
  need = async (...names) => { // eslint-disable-line no-func-assign
    if (names.includes('preview') && !previewLib) {
      const mine = window.docx; await load('preview'); previewLib = window.docx; window.docx = mine;
      names = names.filter(n => n !== 'preview');
    }
    return load(...names);
  };
}

const docTool = t => tool({ cat: 'docs', each: true, ...t });
docTool({ id: 'word-to-pdf', name: 'Word to PDF', desc: 'Turn a Word document into a PDF.', icon: 'file-text', words: 'docx convert', accept: ['docx'],
  opts: [{ id: 'how', label: 'Method', choices: [['exact', 'Like the original'], ['print', 'Use the print window']] }],
  about: 'Pages, fonts, colours, headers, tables and pictures are kept close to the original. Common Office fonts are swapped for free ones with the same letter widths. Words in Hindi, Chinese, Arabic and similar scripts are added as pictures; to keep them selectable, choose the print window and pick “Save as PDF” there.',
  async run(f, o, step) { if (o.how === 'print') { await printWord(f); return { message: 'In the print window, choose “Save as PDF” as the printer.' }; } return [await convertDoc(f, 'pdf', step)]; } });
docTool({ id: 'convert-document', name: 'Document converter', desc: 'Change between Word, PDF, Markdown, HTML and text.', icon: 'refresh-cw', words: 'docx md html txt', accept: ['docx', 'md', 'html', 'txt'],
  opts: [{ id: 'to', label: 'Convert to', choices: [['pdf', 'PDF'], ['docx', 'Word (.docx)'], ['md', 'Markdown'], ['html', 'Web page (.html)'], ['txt', 'Plain text']] }],
  async run(f, o, step) { if (extOf(f.name) === o.to) throw new Problem('It’s already in that format.'); return [await convertDoc(f, o.to, step)]; } });
docTool({ id: 'markdown-to-word', name: 'Markdown to Word', desc: 'Turn a Markdown file into a styled Word document.', icon: 'file-type', words: 'md docx', accept: ['md'], run: async f => [await convertDoc(f, 'docx')] });
docTool({ id: 'markdown-to-pdf', name: 'Markdown to PDF', desc: 'Turn a Markdown file into a tidy PDF.', icon: 'file-text', words: 'md', accept: ['md'], run: async f => [await convertDoc(f, 'pdf')] });
docTool({ id: 'slides-to-pdf', name: 'PowerPoint to PDF', desc: 'Turn a slide deck into a PDF, one slide per page.', icon: 'presentation', words: 'pptx slides ppt convert deck', accept: ['pptx'],
  opts: [{ id: 'hidden', label: 'Include hidden slides', type: 'check' }], run: async (f, o, step) => [await slidesToPdf(f, o, step)],
  about: 'Text, shapes, pictures, tables and simple charts are kept. Animations, videos and shadows aren’t. Older .ppt files need saving as .pptx first.' });
docTool({ id: 'slides-to-text', name: 'PowerPoint to text', desc: 'Pull the words and notes out of a slide deck.', icon: 'presentation', words: 'pptx slides extract', accept: ['pptx'],
  async run(f) {
    await need('zip');
    let z; try { z = await JSZip.loadAsync(await f.arrayBuffer()); } catch { throw new Problem(`${f.name} is damaged, locked or isn't really a PowerPoint file.`); }
    const xml = async p => new DOMParser().parseFromString(await z.file(p).async('string'), 'application/xml');
    const lines = d => [...d.getElementsByTagName('a:p')].map(p => [...p.getElementsByTagName('a:t')].map(t => t.textContent).join('')).filter(s => s.trim());
    const rels = async p => Object.fromEntries([...(z.file(p) ? (await xml(p)).getElementsByTagName('Relationship') : [])].map(r => [r.getAttribute('Id'), r.getAttribute('Target')]));
    if (!z.file('ppt/presentation.xml')) throw new Problem(`${f.name} isn't really a PowerPoint file.`);
    const map = await rels('ppt/_rels/presentation.xml.rels'), out = [];
    for (const [i, s] of [...(await xml('ppt/presentation.xml')).getElementsByTagName('p:sldId')].entries()) {
      const path = `ppt/${map[s.getAttribute('r:id')]?.replace(/^\/ppt\//, '')}`; if (!z.file(path)) continue;
      out.push(`Slide ${i + 1}`, ...lines(await xml(path)));
      const note = Object.values(await rels(path.replace('slides/', 'slides/_rels/') + '.rels')).find(t => t.includes('notesSlide'));
      if (note && z.file(note.replace('..', 'ppt'))) { const n = lines(await xml(note.replace('..', 'ppt'))).filter(t => t !== String(i + 1)); if (n.length) out.push('Notes:', ...n); }
      out.push('');
    }
    return [make(`${stem(f.name)}.txt`, out.join('\n'))];
  } });

/* ---------- spreadsheets ---------- */
const SHEETS = ['xlsx', 'xls', 'ods', 'csv', 'tsv'];
async function readBook(file, dense = false) {
  await need('xlsx');
  const e = extOf(file.name), first = await bytes(file.slice(0, 4));
  if (['xlsx', 'ods'].includes(e) && !(first[0] === 0x50 && first[1] === 0x4b) && !(first[0] === 0xd0 && first[1] === 0xcf)) throw new Problem(`${file.name} is damaged or isn't really a spreadsheet.`);
  try {
    if (e === 'csv' || e === 'tsv') return XLSX.read(await readText(file), { type: 'string', raw: true, dense, FS: e === 'tsv' ? '\t' : undefined });
    if (e === 'json') { const j = JSON.parse(await readText(file)); const b = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(b, XLSX.utils.json_to_sheet((Array.isArray(j) ? j : [j]).map(flat), { dense }), 'Data'); return b; }
    return XLSX.read(await file.arrayBuffer(), { cellDates: false, dense, cellHTML: false, cellFormula: !dense });
  } catch (x) { if (x instanceof Problem) throw x; throw new Problem(/password/i.test(x.message) ? `${file.name} is password-protected.` : `${file.name} couldn't be read. It may be damaged.`); }
}
const flat = (o, at = '', out = {}) => {
  if (o === null || typeof o !== 'object') { out[at || 'value'] = o; return out; }
  for (const [k, v] of Object.entries(o)) { const n = at ? `${at}.${k}` : k; if (v && typeof v === 'object' && !Array.isArray(v)) flat(v, n, out); else out[n] = Array.isArray(v) ? JSON.stringify(v) : v; }
  return out;
};
const rowsOf = sheet => XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' });

async function convertBook(f, to, step = () => {}) {
  if (to === 'pdf') return sheetsToPdf(f, step);
  const book = await readBook(f), name = stem(f.name), many = book.SheetNames.length > 1;
  const each = (e, fn) => book.SheetNames.map(s => make(`${name}${many ? `-${s.replace(/[\\/:*?"<>|]/g, '_')}` : ''}.${e}`, fn(book.Sheets[s])));
  if (to === 'csv') return each('csv', s => '\ufeff' + XLSX.utils.sheet_to_csv(s));
  if (to === 'json') return each('json', s => JSON.stringify(XLSX.utils.sheet_to_json(s, { defval: null }), null, 2));
  return [make(`${name}.${to}`, XLSX.write(book, { bookType: to, type: 'array' }))];
}
tool({ id: 'excel-to-pdf', name: 'Excel to PDF', desc: 'Turn a spreadsheet into a clean, printable PDF.', icon: 'file-text', cat: 'docs', words: 'xlsx csv sheet convert', accept: SHEETS, each: true, run: (f, o, step) => convertBook(f, 'pdf', step), about: 'Keeps fonts, colours, borders, merged cells, pictures and common charts. Wide sheets shrink a little or run on to extra pages. Colours that come from rules (conditional formatting) aren’t shown.' });
tool({ id: 'spreadsheet', name: 'Spreadsheet converter', desc: 'Change between Excel, CSV, OpenDocument and JSON.', icon: 'refresh-cw', cat: 'data', words: 'xlsx xls csv ods json convert', accept: [...SHEETS, 'json'], each: true,
  opts: [{ id: 'to', label: 'Convert to', choices: [['xlsx', 'Excel (.xlsx)'], ['csv', 'CSV'], ['json', 'JSON'], ['ods', 'OpenDocument (.ods)'], ['pdf', 'PDF']] }], run: (f, o, step) => convertBook(f, o.to, step) });

tool({ id: 'table-editor', name: 'Table editor', desc: 'Open, edit, sort and filter a CSV or Excel sheet.', icon: 'table', cat: 'data', words: 'csv studio excel viewer edit', takes: SHEETS,
  view(root, first) {
    const rest = store.get('table', null);
    const open = (name, rows) => {
      const wide = Math.max(1, ...rows.map(r => r.length));
      let head = Array.from({ length: wide }, (_, i) => String(rows[0]?.[i] ?? '')), data = rows.slice(1).map(r => Array.from({ length: wide }, (_, i) => String(r[i] ?? '')));
      let at = 0, query = '', order = null; const PAGE = 100, past = [];
      const keep = () => { const all = [head, ...data]; if (all.length * head.length < 40000) store.set('table', { name, rows: all }); };
      const change = fn => { past.push([head.slice(), data.map(r => r.slice())]); if (past.length > 30) past.shift(); fn(); keep(); draw(); };
      const seen = () => data.map((r, i) => [r, i]).filter(([r]) => !query || r.some(c => c.toLowerCase().includes(query)));
      const table = el('table', { class: 'grid' }), count = el('span', { class: 'grow' });
      const cell = (value, set, label) => el('input', { value, aria: { label }, onchange: e => { const v = e.target.value; past.push([head.slice(), data.map(r => r.slice())]); set(v); keep(); } });
      function draw() {
        const list = seen(); at = Math.min(at, Math.max(0, Math.floor((list.length - 1) / PAGE)));
        table.replaceChildren(el('thead', {}, el('tr', {}, el('th', {}), head.map((h, c) => el('th', {}, el('div', {}, cell(h, v => { head[c] = v; }, `Name of column ${c + 1}`),
          iconButton(`Sort by ${h || 'column ' + (c + 1)}`, order?.[0] === c && order[1] < 0 ? 'arrow-up' : 'arrow-down', () => { const dir = order?.[0] === c ? -order[1] : 1; order = [c, dir]; change(() => data.sort((a, b) => a[c].localeCompare(b[c], undefined, { numeric: true }) * dir)); }),
          iconButton(`Delete ${h || 'column ' + (c + 1)}`, 'x', () => { if (head.length > 1) change(() => { head.splice(c, 1); data.forEach(r => r.splice(c, 1)); }); })))))),
          el('tbody', {}, list.slice(at * PAGE, (at + 1) * PAGE).map(([r, i]) => el('tr', {}, el('th', {}, iconButton(`Delete row ${i + 1}`, 'x', () => change(() => data.splice(i, 1)))), r.map((v, c) => el('td', {}, cell(v, x => { r[c] = x; }, `${head[c]}, row ${i + 1}`)))))));
        count.textContent = `${plural(list.length, 'row')}, ${plural(head.length, 'column')}${list.length > PAGE ? ` · page ${at + 1} of ${Math.ceil(list.length / PAGE)}` : ''}`;
        back.disabled = !at; next.disabled = (at + 1) * PAGE >= list.length; undo.disabled = !past.length;
      }
      const back = iconButton('Previous rows', 'arrow-left', () => { at--; draw(); }), next = iconButton('Next rows', 'arrow-right', () => { at++; draw(); });
      const undo = button('Undo', () => { [head, data] = past.pop(); keep(); draw(); }, {}, 'rotate-ccw');
      const type = el('select', { id: 'table-type', aria: { label: 'File type' } }, [['csv', 'CSV'], ['xlsx', 'Excel'], ['json', 'JSON']].map(([v, t]) => el('option', { value: v }, t)));
      const save = button('Save', async () => {
        await need('xlsx');
        // Plain numbers become real numbers in Excel; codes such as 007 and long IDs stay as typed.
        const typed = v => /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(v) ? Number(v) : v;
        const s = XLSX.utils.aoa_to_sheet([head, ...data.map(r => type.value === 'csv' ? r : r.map(typed))]);
        const b = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(b, s, 'Sheet1');
        const r = make(`${stem(name)}-edited.${type.value}`, type.value === 'csv' ? '\ufeff' + XLSX.utils.sheet_to_csv(s) : type.value === 'json' ? JSON.stringify(XLSX.utils.sheet_to_json(s, { defval: '' }), null, 2) : XLSX.write(b, { bookType: 'xlsx', type: 'array' }));
        await saved.add([r], 'table-editor'); download(r.name, r.blob);
      }, { class: 'solid' }, 'download');
      stage().replaceChildren(el('div', { class: 'bar' }, el('input', { id: 'filter', type: 'search', placeholder: 'Filter rows', oninput: e => { query = e.target.value.toLowerCase(); at = 0; draw(); } }), button('Add row', () => change(() => { data.push(head.map(() => '')); query = ''; at = Infinity; }), {}, 'plus'), button('Add column', () => change(() => { head.push(`Column ${head.length + 1}`); data.forEach(r => r.push('')); }), {}, 'plus'),
        button('Remove duplicates', () => change(() => { const s = new Set(), n = data.length; data = data.filter(r => { const k = JSON.stringify(r); return !s.has(k) && s.add(k); }); toast(`${plural(n - data.length, 'duplicate')} removed`); })), undo, type, save), el('div', { class: 'scroll' }, table), el('div', { class: 'bar' }, count, back, next));
      draw();
    };
    const stage = () => $('.stage', root);
    startWith(root, first, { accept: SHEETS, title: 'Open a table', async onfile(f) { const b = await readBook(f); open(f.name, rowsOf(b.Sheets[b.SheetNames[0]])); if (b.SheetNames.length > 1) toast(`Opened the first of ${b.SheetNames.length} sheets`); } });
    if (!first) open(rest?.name || 'example.csv', rest?.rows || [['Item', 'Category', 'Price'], ['Notebook', 'Paper', '4.50'], ['Pen', 'Writing', '1.20'], ['Desk lamp', 'Lighting', '28.00']]);
  } });
