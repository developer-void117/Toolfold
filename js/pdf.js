'use strict';
/* PDF tools. pdf-lib edits files; PDF.js reads and draws them. */

async function openPdf(file, password) { // for editing
  await need('pdflib');
  try { return await PDFLib.PDFDocument.load(await bytes(file), password ? { password } : {}); }
  catch (e) {
    if (/encrypt|password/i.test(e.message)) throw new Problem(password ? 'That password is wrong.' : `${file.name} is locked with a password. Open it with Unlock PDF first.`);
    throw new Problem(`${file.name} is damaged or isn't really a PDF.`);
  }
}
async function readPdf(file, password) { // for reading and drawing
  await need('pdfjs');
  try {
    // isEvalSupported off: a crafted font must never be able to run code
    return await pdfjsLib.getDocument({ data: await bytes(file), password: password || undefined, isEvalSupported: false, useSystemFonts: true, verbosity: 0 }).promise;
  } catch (e) {
    if (e.name === 'PasswordException') throw new Problem(password ? 'That password is wrong.' : 'This PDF is locked. Enter its password and try again.');
    throw new Problem(`${file.name} is damaged or isn't really a PDF.`);
  }
}
async function drawPage(page, scale) {
  const v = page.getViewport({ scale });
  const c = el('canvas', { width: Math.max(1, Math.round(v.width)), height: Math.max(1, Math.round(v.height)) });
  await page.render({ canvasContext: c.getContext('2d'), viewport: v, background: '#fff' }).promise;
  return c;
}
const savePdf = async (doc, name, note) => make(name, await doc.save(), note);
const PASSWORD = { id: 'password', label: 'Password, if locked', type: 'password' };
const PAGES = { id: 'pages', label: 'Pages (empty for all)', type: 'text', hint: '1-3, 5' };

/* Draws an image at a spot given as the reader sees the page (from its top left),
   whatever rotation or crop the page has. */
function stampPage(page, img, x, y, w, h, opacity = 1) {
  const { degrees } = PDFLib, box = page.getCropBox(), r = ((page.getRotation().angle % 360) + 360) % 360;
  const H = r % 180 ? box.width : box.height, W = r % 180 ? box.height : box.width;
  const up = H - y - h;
  const [px, py] = { 0: [x, up], 90: [box.width - up, x], 180: [W - x, H - up], 270: [up, box.height - x] }[r];
  page.drawImage(img, { x: box.x + px, y: box.y + py, width: w, height: h, rotate: degrees(r), opacity });
}
const seenSize = page => { const b = page.getCropBox(); return page.getRotation().angle % 180 ? [b.height, b.width] : [b.width, b.height]; };
/* Text goes in as a picture so any language works. */
async function textPicture(doc, text, px, colour, font = '700 {}px Geist, sans-serif', angle = 0) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), f = font.replace('{}', px);
  g.font = f;
  const w = g.measureText(text).width + px * 0.3, h = px * 1.35, a = angle * Math.PI / 180;
  c.width = Math.ceil(Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a)));
  c.height = Math.ceil(Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a)));
  g.font = f; g.fillStyle = colour; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.translate(c.width / 2, c.height / 2); g.rotate(-a); g.fillText(text, 0, 0);
  return { img: await doc.embedPng(await bytes(await canvasBlob(c, 'png'))), w: c.width, h: c.height };
}

/* ---------- PDF to Word ---------- */
const PUA = { '\uf0b7': '•', '\uf0a7': '▪', '\uf0d8': '➢', '\uf0fc': '✓', '\uf076': '❖', '\uf0a8': '◻', '\uf06f': '□', '\uf0e0': '→' };
const realBullets = s => s.replace(/[\uf000-\uf0ff]/g, c => PUA[c] || c);
/* What the page draws besides words: straight rules, filled boxes and artwork, all from its top left. */
async function pageInk(page) {
  const { OPS, Util } = pdfjsLib, view = page.getViewport({ scale: 1 }), rules = [], art = [], boxes = [], stack = [];
  let ops; try { ops = await page.getOperatorList(); } catch { return { rules, art, boxes }; }
  let m = view.transform, path = null; const W = view.width, H = view.height;
  const P = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  let fill = '#000000', line = '#000000'; const hex = a => '#' + [a[0], a[1], a[2]].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const done = how => {
    for (const s of path || []) {
      const xs = s.p.map(p => p[0]), ys = s.p.map(p => p[1]), b = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }, w = b.x1 - b.x0, h = b.y1 - b.y0;
      if (b.x1 < 0 || b.y1 < 0 || b.x0 > W || b.y0 > H || !Number.isFinite(w + h)) continue;
      const colour = how === 'fill' ? fill : line, white = /^#f[c-f]f[c-f]f[c-f]$/i.test(colour);
      if (s.curved || !s.square) { if (w > 2 || h > 2) if (w < 2.2 && !s.curved) rules.push({ ...b, up: true, colour }); else if (h < 2.2 && !s.curved) rules.push({ ...b, colour }); else if (!white) art.push(b); continue; }
      if (h < 4.6 && w > Math.max(4, h * 8)) { if (!white) rules.push({ ...b, colour }); }
      else if (w < 2.6 && h > 4) { if (!white) rules.push({ ...b, up: true, colour }); }
      else if (how === 'stroke') rules.push({ x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y0, colour }, { x0: b.x0, x1: b.x1, y0: b.y1, y1: b.y1, colour }, { x0: b.x0, x1: b.x0, y0: b.y0, y1: b.y1, up: true, colour }, { x0: b.x1, x1: b.x1, y0: b.y0, y1: b.y1, up: true, colour });
      else if (!white && w < W * 0.97) boxes.push({ ...b, colour });
    }
    path = null;
  };
  for (let i = 0; i < ops.fnArray.length; i++) {
    const a = ops.argsArray[i];
    switch (ops.fnArray[i]) {
      case OPS.save: stack.push([m, fill, line]); break;
      case OPS.restore: case OPS.paintFormXObjectEnd: [m, fill, line] = stack.pop() || [view.transform, fill, line]; break;
      case OPS.transform: m = Util.transform(m, a); break;
      case OPS.paintFormXObjectBegin: stack.push([m, fill, line]); if (a[0]) m = Util.transform(m, a[0]); break;
      case OPS.setFillRGBColor: fill = hex(a); break; case OPS.setStrokeRGBColor: line = hex(a); break;
      case OPS.shadingFill: break;
      case OPS.constructPath: {
        const [list, c] = a; let k = 0, s; path ||= []; const start = (x, y) => { s = { p: [P(x, y)], raw: [[x, y]], curved: false, square: true }; path.push(s); }, to = (x, y) => { const [px, py] = s.raw.at(-1); if (Math.abs(px - x) > 0.6 && Math.abs(py - y) > 0.6) s.square = false; s.raw.push([x, y]); s.p.push(P(x, y)); };
        for (const op of list) {
          if (op === OPS.rectangle) { const [x, y, w, h] = [c[k], c[k + 1], c[k + 2], c[k + 3]]; k += 4; start(x, y); to(x + w, y); to(x + w, y + h); to(x, y + h); }
          else if (op === OPS.moveTo) { start(c[k], c[k + 1]); k += 2; } else if (op === OPS.lineTo) { if (!s) start(c[k], c[k + 1]); to(c[k], c[k + 1]); k += 2; }
          else if (op === OPS.curveTo) { if (!s) start(c[k], c[k + 1]); for (let q = 0; q < 6; q += 2) s.p.push(P(c[k + q], c[k + q + 1])); s.raw.push([c[k + 4], c[k + 5]]); s.curved = true; k += 6; }
          else if (op === OPS.curveTo2 || op === OPS.curveTo3) { if (!s) start(c[k], c[k + 1]); for (let q = 0; q < 4; q += 2) s.p.push(P(c[k + q], c[k + q + 1])); s.raw.push([c[k + 2], c[k + 3]]); s.curved = true; k += 4; }
        }
        break;
      }
      case OPS.fill: case OPS.eoFill: done('fill'); break;
      case OPS.stroke: case OPS.closeStroke: done('stroke'); break;
      case OPS.fillStroke: case OPS.eoFillStroke: case OPS.closeFillStroke: case OPS.closeEOFillStroke: { const p = path; done('fill'); path = p; done('stroke'); break; }
      case OPS.endPath: path = null; break;
    }
  }
  return { rules, art, boxes };
}
const joined = (list, near) => { // merges boxes that touch
  const out = list.map(b => ({ ...b, n: b.n || 1 }));
  for (let again = true; again;) { again = false; for (let i = 0; i < out.length; i++) for (let j = out.length - 1; j > i; j--) { const a = out[i], b = out[j]; if (a.x0 - near < b.x1 && b.x0 - near < a.x1 && a.y0 - near < b.y1 && b.y0 - near < a.y1) { a.x0 = Math.min(a.x0, b.x0); a.y0 = Math.min(a.y0, b.y0); a.x1 = Math.max(a.x1, b.x1); a.y1 = Math.max(a.y1, b.y1); a.n += b.n; out.splice(j, 1); again = true; } } }
  return out;
};
const inside = (s, y, b, slack = 2) => (s.x0 + s.x1) / 2 > b.x0 - slack && (s.x0 + s.x1) / 2 < b.x1 + slack && y > b.y0 - slack && y < b.y1 + slack;

/* Works out where drawings and ruled tables are. */
function regions(ink, pics, info) {
  const { width: W, height: H } = info, segs = info.lines.flatMap(l => l.segs.map(s => ({ ...s, y: l.y, size: l.size })));
  // drawings: clusters of curves, slanted lines and small filled shapes
  const small = ink.boxes.filter(b => (b.x1 - b.x0) * (b.y1 - b.y0) < W * H * 0.03 && !segs.some(s => inside(s, s.y - s.size / 3, b, 0) && s.x1 - s.x0 > (b.x1 - b.x0) * 0.5 && s.runs.map(r => r.text).join('').length > 24));
  let figures = ink.art.length > 3000 ? [] : joined([...ink.art, ...(ink.art.length ? small : [])].slice(0, 3000), 9).filter(f => f.n > 2 && f.x1 - f.x0 > 36 && f.y1 - f.y0 > 24);
  if (ink.art.length > 3000) figures = joined([{ x0: Math.min(...ink.art.map(b => b.x0)), y0: Math.min(...ink.art.map(b => b.y0)), x1: Math.max(...ink.art.map(b => b.x1)), y1: Math.max(...ink.art.map(b => b.y1)), n: 9 }], 0);
  if (pics.length > 3) figures.push(...joined(pics.map(p => ({ x0: p.x - 24, y0: p.y, x1: p.x + p.w + 24, y1: p.y + p.h })), 40).map(g => ({ ...g, x0: g.x0 + 24, x1: g.x1 - 24, pieces: true })).filter(g => g.n > 3 && g.x1 - g.x0 > 100 && g.y1 - g.y0 > 60 && (g.x1 - g.x0) * (g.y1 - g.y0) < W * H * 0.6)); // a drawing pieced together from pictures
  const labelled = f => { for (let pass = 0; pass < 3; pass++) { // take in the axes and labels around it
    for (const r of ink.rules) if (r.x0 < f.x1 + 6 && r.x1 > f.x0 - 6 && r.y0 < f.y1 + 6 && r.y1 > f.y0 - 6 && r.x1 - r.x0 < W * 0.6) { f.x0 = Math.min(f.x0, r.x0); f.x1 = Math.max(f.x1, r.x1); f.y0 = Math.min(f.y0, r.y0); f.y1 = Math.max(f.y1, r.y1); }
    for (const s of segs) { const t = s.runs.map(r => r.text).join(''); if (t.length < 22 && !/^(fig|table|abb)/i.test(t.trim()) && s.x0 < f.x1 + 14 && s.x1 > f.x0 - 14 && s.y - s.size < f.y1 + 10 && s.y > f.y0 - 8) { f.x0 = Math.min(f.x0, s.x0); f.x1 = Math.max(f.x1, s.x1); f.y0 = Math.min(f.y0, s.y - s.size); f.y1 = Math.max(f.y1, s.y + s.size * 0.3); } }
  } };
  figures.forEach(labelled);
  figures = joined([...figures, ...pics.filter(p => p.w > 20 && p.h > 20 && figures.some(f => p.x < f.x1 && p.x + p.w > f.x0 && p.y < f.y1 && p.y + p.h > f.y0)).map(p => ({ x0: p.x, y0: p.y, x1: p.x + p.w, y1: p.y + p.h }))], 2).filter(f => {
    const said = segs.filter(s => inside(s, s.y - s.size / 3, f)), text = said.reduce((n, s) => n + s.runs.map(r => r.text).join('').length, 0), area = (f.x1 - f.x0) * (f.y1 - f.y0);
    return text / area < (f.pieces ? 0.016 : f.n > 7 && text / said.length < 18 ? 0.03 : 0.008) && area < W * H * 0.92; // mostly words: it's decoration around text
  });
  for (let again = true; again;) { again = false; for (const a of figures) { const b = figures.find(b => b !== a && b.x0 >= a.x1 - 2 && b.x0 - a.x1 < 26 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.6 * Math.min(a.y1 - a.y0, b.y1 - b.y0)); if (b) { a.x1 = b.x1; a.y0 = Math.min(a.y0, b.y0); a.y1 = Math.max(a.y1, b.y1); figures.splice(figures.indexOf(b), 1); again = true; break; } } }
  for (const f of figures) { f.x0 = Math.max(0, f.x0 - 3); f.y0 = Math.max(0, f.y0 - 3); f.x1 = Math.min(W, f.x1 + 3); f.y1 = Math.min(H, f.y1 + 3); }
  const off = r => !figures.some(f => r.x0 > f.x0 - 4 && r.x1 < f.x1 + 4 && r.y0 > f.y0 - 4 && r.y1 < f.y1 + 4);
  // ruled tables: rules that meet
  const flat = ink.rules.filter(r => !r.up && off(r) && r.x1 - r.x0 > 12), tall = ink.rules.filter(r => r.up && off(r) && r.y1 - r.y0 > 5), tables = [];
  const uniq = (list, gap) => { const out = []; for (const v of list.sort((a, b) => a - b)) if (!out.length || v - out.at(-1) > gap) out.push(v); return out; };
  if (flat.length + tall.length < 4000) for (const g of joined([...flat, ...tall], 2.5)) {
    if (g.x1 - g.x0 < 50 || g.y1 - g.y0 < 14) continue;
    const mine = r => r.x0 >= g.x0 - 3 && r.x1 <= g.x1 + 3 && r.y0 >= g.y0 - 3 && r.y1 <= g.y1 + 3, ups = tall.filter(mine), rows = uniq([g.y0, ...flat.filter(r => mine(r)).map(r => (r.y0 + r.y1) / 2), g.y1], 5), cols = uniq([g.x0, ...ups.map(r => (r.x0 + r.x1) / 2), g.x1], 6);
    if (rows.length > 2 && cols.length > 2 || (rows.length > 1 && cols.length > 2 && ups.length > 2)) tables.push({ ...g, rows, cols, ups, flats: flat.filter(mine) });
  }
  // tables with rules across only, as in journals: three or more of the same width
  const groups = [];
  for (const r of flat.filter(r => r.x1 - r.x0 > 80 && !tables.some(t => r.y0 > t.y0 - 3 && r.y1 < t.y1 + 3 && r.x0 > t.x0 - 4 && r.x1 < t.x1 + 4)).sort((a, b) => a.y0 - b.y0)) { const g = groups.find(g => Math.abs(g.x0 - r.x0) < 4 && Math.abs(g.x1 - r.x1) < 4 && r.y0 - g.y1 < 260); if (g) { g.y1 = r.y1; g.n++; g.at.push(r.y0); } else groups.push({ x0: r.x0, x1: r.x1, y0: r.y0, y1: r.y1, n: 1, at: [r.y0] }); }
  for (const g of groups) if (g.n >= 3 && g.y1 - g.y0 > 20) { const rows = segs.filter(s => inside(s, s.y - s.size / 3, g)), lines = new Map(); for (const s of rows) lines.set(Math.round(s.y), (lines.get(Math.round(s.y)) || 0) + 1); if ([...lines.values()].filter(n => n > 1).length >= Math.max(2, lines.size * 0.5)) tables.push({ ...g, open: true }); }
  // boxes joined by arrows are a flow chart, not a table
  for (const t of [...tables]) if (!t.open && (t.rows.length - 1) * (t.cols.length - 1) < 170 && ink.art.filter(a => a.x0 > t.x0 - 4 && a.x1 < t.x1 + 4 && a.y0 > t.y0 - 4 && a.y1 < t.y1 + 4 && a.x1 - a.x0 < 14 && a.y1 - a.y0 < 14).length > 2 && ink.boxes.filter(b => b.x0 > t.x0 && b.x1 < t.x1 && b.y0 > t.y0 && b.y1 < t.y1).length < 3) { tables.splice(tables.indexOf(t), 1); figures.push({ x0: t.x0 - 2, y0: t.y0 - 2, x1: t.x1 + 2, y1: t.y1 + 2 }); }
  // bars of many lengths and hardly a word: a bar chart
  for (const t of [...tables]) { if (t.open || t.cols.length < 7 || segs.some(s => inside(s, s.y - s.size / 3, t) && /[^\d\s%.,–-][^%]{33}/.test(s.runs.map(r => r.text).join(''))) || new Set(t.flats.map(f => Math.round(f.x1 / 3))).size < 10) continue;
    const own = segs.filter(s => inside(s, s.y - s.size / 3, t)), tall_ = uniq(t.ups.filter(u => u.y1 - u.y0 > (t.y1 - t.y0) * 0.4).map(u => u.x0), 3); if (own.length >= (t.rows.length - 1) * 1.5 && (tall_.length > 3 || own.reduce((n, s) => n + s.runs.map(r => r.text).join('').length, 0) / own.length > 16)) continue;
    tables.splice(tables.indexOf(t), 1); const f = { x0: t.x0, y0: t.y0, x1: t.x1, y1: t.y1 }; labelled(f); figures.push(f); }
  return { figures, tables };
}

const isMarker = s => /^([•▪➢✓❖◻□◦○●■‣·–-]|\(?(\d{1,3}|[a-zA-Z])[.)])$/.test(s.trim());

async function pageLines(page, turned = 0) {
  const view = page.getViewport({ scale: 1 });
  const { items, styles } = await page.getTextContent(); let sideways = 0;
  const ink = await inkOf(page), links = (await page.getAnnotations().catch(() => [])).filter(a => a.url && /^(https?|mailto):/i.test(a.url));
  const names = {};
  const bits = [];
  for (const it of items) {
    if (!it.str?.trim()) continue;
    const t = pdfjsLib.Util.transform(view.transform, it.transform);
    if (Math.abs(t[1]) > Math.abs(t[0]) * 0.3) { if (!turned && Math.abs(t[1]) > Math.abs(t[0])) sideways++; continue; } // words up the side of the page
    if (!(it.fontName in names)) {
      let n = ''; try { n = page.commonObjs.get(it.fontName)?.name || ''; } catch { /* not loaded */ }
      n = n.replace(/^[A-Z]{6}\+/, ''); const kind = styles[it.fontName]?.fontFamily || '';
      names[it.fontName] = FAMILY.some(([r]) => r.test(n)) ? n : `${n} ${kind === 'serif' ? 'Times' : kind === 'monospace' ? 'Courier' : 'Arial'}`; // an unknown font: go by its kind
    }
    const n = names[it.fontName];
    bits.push({ text: realBullets(it.str), x: t[4], y: t[5], w: it.width, size: Math.hypot(t[2], t[3]) || 10, bold: /bold|black|heavy|semibold|demi|medi(?!um)|cmbx|-bd|\bbd\b|[-,](b|bi|be)$/i.test(n), italic: /ital|obli|cmti|[-,](i|it|bi|ri)$/i.test(n), font: n, colour: ink(it.transform[4], it.transform[5]), link: links.find(a => within(a.rect, it.transform[4] + it.width / 2, it.transform[5] + 2))?.url });
  }
  return Object.assign(groupLines(bits, view), { sideways });
}
const within = ([a, b, c, d], x, y) => x >= Math.min(a, c) && x <= Math.max(a, c) && y >= Math.min(b, d) - 1 && y <= Math.max(b, d) + 1;

/* Follows the page's drawing steps to learn the colour of the text at each spot. */
async function inkOf(page) {
  const { OPS, Util } = pdfjsLib, spots = [];
  let ops; try { ops = await page.getOperatorList(); } catch { return () => undefined; }
  const start = () => ({ m: [1, 0, 0, 1, 0, 0], colour: [0, 0, 0], size: 1, way: 1, gap: 0, space: 0, squeeze: 1, lead: 0, rise: 0 });
  let s = start(), t = [1, 0, 0, 1, 0, 0], row = t; const stack = [];
  const down = (x, y) => { row = Util.transform(row, [1, 0, 0, 1, x, y]); t = row; };
  for (let i = 0; i < ops.fnArray.length; i++) {
    const a = ops.argsArray[i];
    switch (ops.fnArray[i]) {
      case OPS.save: stack.push({ ...s }); break;
      case OPS.restore: case OPS.paintFormXObjectEnd: s = stack.pop() || start(); break;
      case OPS.transform: s.m = Util.transform(s.m, a); break;
      case OPS.paintFormXObjectBegin: stack.push({ ...s }); if (a[0]) s.m = Util.transform(s.m, a[0]); break;
      case OPS.setFillRGBColor: s.colour = [a[0], a[1], a[2]]; break;
      case OPS.setFillColorN: s.colour = null; break;
      case OPS.beginText: t = row = [1, 0, 0, 1, 0, 0]; break;
      case OPS.setTextMatrix: t = row = [...(a.length === 1 ? a[0] : a)]; break;
      case OPS.moveText: down(a[0], a[1]); break;
      case OPS.setLeadingMoveText: s.lead = -a[1]; down(a[0], a[1]); break;
      case OPS.nextLine: down(0, -s.lead); break;
      case OPS.setLeading: s.lead = a[0]; break;
      case OPS.setFont: s.size = Math.abs(a[1]); s.way = a[1] < 0 ? -1 : 1; break;
      case OPS.setCharSpacing: s.gap = a[0]; break;
      case OPS.setWordSpacing: s.space = a[0]; break;
      case OPS.setHScale: s.squeeze = a[0] / 100; break;
      case OPS.setTextRise: s.rise = a[0]; break;
      case OPS.showText: {
        const m = Util.transform(s.m, t); let wide = 0;
        for (const g of a[0]) wide += typeof g === 'number' ? -g * s.size / 1000 : g ? (g.width || 0) * s.size / 1000 + s.gap + (g.isSpace ? s.space : 0) : 0;
        spots.push({ x: m[4], y: m[5], colour: s.colour }); t = Util.transform(t, [1, 0, 0, 1, wide * s.squeeze * s.way, 0]); break;
      }
    }
  }
  return (x, y) => {
    let best = null, far = Infinity;
    for (const p of spots) { if (Math.abs(p.y - y) > 2.5 || p.x > x + 1.5) continue; const d = x - p.x; if (d <= far) { far = d; best = p; } }
    const c = best?.colour; if (!c) return undefined;
    const light = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
    // White words are used only where their dark background comes along; near-black is just black.
    return light > 240 ? 'ffffff' : light > 205 || Math.max(...c) < 40 ? undefined : c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  };
}

function groupLines(bits, view, walls = [], apart = 1.7) { // walls: gutters no line may cross
  bits.sort((a, b) => a.y - b.y || a.x - b.x);
  if (!bits.settled) { // small raised or lowered characters belong to the line they touch
    for (const [i, b] of bits.entries()) for (const way of [1, -1]) { let hit = false; for (let j = i + way; bits[j] && Math.abs(bits[j].y - b.y) < 12; j += way) { const h = bits[j]; if (h.size * 0.82 < b.size || h.up || h.down || b.text.length > 12) continue; const d = h.y - b.y; if (d > h.size * 0.75 || d < -h.size * 0.4 || Math.abs(d) < 0.4) continue; if (Math.abs(b.x - h.x - h.w) < h.size * 0.45 || Math.abs(h.x - b.x - b.w) < h.size * 0.45 || (b.x > h.x && b.x < h.x + h.w)) { b.to = [h.y, h.size, d > 0]; hit = true; break; } } if (hit) break; }
    for (const b of bits) if (b.to) { [b.y, b.size] = b.to; if (b.to[2]) b.up = true; else b.down = true; delete b.to; }
    bits.settled = true; bits.sort((a, b) => a.y - b.y || a.x - b.x);
  }
  const lines = [];
  for (const b of bits) {
    const l = lines.findLast(l => Math.abs(l.y - b.y) < Math.min(l.size, b.size) * 0.45);
    if (l) { l.bits.push(b); l.size = Math.max(l.size, b.size); } else lines.push({ y: b.y, size: b.size, bits: [b] });
  }
  for (const l of lines) {
    l.bits.sort((a, b) => a.x - b.x);
    l.segs = [];
    for (const b of l.bits) {
      const s = l.segs.at(-1), gap = s ? b.x - s.x1 : 0;
      const wall = s && walls.some(w => w.x > s.x1 - 2 && w.x < b.x + 2 && b.y > w.y0 - 2 && b.y - b.size * 0.7 < w.y1 + 2);
      if (s && !wall && (gap < l.size * apart || isMarker(s.runs.map(r => r.text).join('')))) {
        const last = s.runs.at(-1);
        const space = gap > l.size * 0.14 && !/\s$/.test(last.text) && !/^\s/.test(b.text) ? (gap > l.size * 0.7 && s.runs.length === 1 && /^\(?[\dA-Z]?[\d.]*\)?$/.test(last.text) ? ' '.repeat(Math.round(gap / l.size / 0.27)) : ' ') : '';
        if (last.bold === b.bold && last.italic === b.italic && last.colour === b.colour && last.link === b.link && !last.up === !b.up && !last.down === !b.down && Math.abs(last.size - b.size) < 0.5) last.text += space + b.text;
        else s.runs.push({ ...b, text: space + b.text });
        s.x1 = Math.max(s.x1, b.x + b.w);
      } else l.segs.push({ x0: b.x, x1: b.x + b.w, y: b.y, runs: [{ ...b }] });
    }
  }
  return { lines: lines.sort((a, b) => a.y - b.y), width: view.width, height: view.height, bits };
}

/* Finds the empty strips between columns of text. */
function gutters(bits, blocks, W, H) {
  const X = 2, Y = 3, nx = Math.ceil(W / X), ny = Math.ceil(H / Y), g = new Uint8Array(nx * ny), out = [], deep = Math.ceil(38 / Y), wide = 4;
  const mark = (x0, y0, x1, y1, v) => { for (let y = Math.max(0, Math.floor(y0 / Y)); y < Math.min(ny, Math.ceil(y1 / Y)); y++) for (let x = Math.max(0, Math.floor(x0 / X)); x < Math.min(nx, Math.ceil(x1 / X)); x++) g[y * nx + x] = v; };
  for (const b of bits) mark(b.x, b.y - b.size * 0.7, b.x + b.w, b.y, 1);
  for (const b of blocks) mark(b.x0, b.y0, b.x1, b.y1, 2);
  const reach = Math.round(100 / X), side = (y, from, dir) => { let n = 0; for (let i = 0; i < reach; i++) { const x = from + dir * i; if (x < 0 || x >= nx) break; if (g[y * nx + x] === 1) n++; } return n / reach; };
  for (let x = Math.round(40 / X); x < nx - 40 / X; x++) {
    for (let y = 0; y < ny;) {
      const free = q => { for (let i = 0; i < wide; i++) if (g[q * nx + x + i]) return false; return true; };
      if (!free(y)) { y++; continue; }
      let z = y; while (z < ny && free(z)) z++;
      if (z - y >= deep) {
        let a = y, b = z - 1, l = 0, r = 0, ln = 0, rn = 0, both = 0; const L = [], R = [];
        for (let q = y; q < z; q++) { L[q] = side(q, x - 1, -1); R[q] = side(q, x + wide, 1); }
        while (a < b && !(L[a] || R[a])) a++; while (b > a && !(L[b] || R[b])) b--;
        for (let q = a; q <= b; q++) { if (L[q]) { l += L[q]; ln++; } if (R[q]) { r += R[q]; rn++; } if (L[q] && R[q]) both++; }
        const long = b - a >= 66 / Y, fill = long ? 0.45 : 0.66, px = x * X, count = left => new Set(bits.filter(t => t.y > a * Y && t.y <= (b + 2) * Y && (left ? t.x < px && t.x + t.w > px - 100 : t.x > px && t.x < px + 100)).map(t => Math.round(t.y / 3))).size;
        if (b - a >= deep && l / ln > fill && r / rn > fill && both > 9 && count(true) > (long ? 4 : 3) && count(false) > (long ? 4 : 3)) out.push({ x: (x + wide / 2) * X, y0: a * Y, y1: (b + 1) * Y });
      }
      y = z + 1;
    }
  }
  const kept = []; for (const c of out.sort((a, b) => (b.y1 - b.y0) - (a.y1 - a.y0))) if (!kept.some(k => Math.abs(k.x - c.x) < 40 && k.y0 < c.y1 && c.y0 < k.y1)) kept.push(c);
  return kept.sort((a, b) => a.x - b.x);
}

/* The page as bands from top to bottom, each with one or more columns of blocks. */
function pageLayout(info, ink = { rules: [], art: [], boxes: [] }, pics = [], seen = new Set()) {
  const { width: W, height: H } = info, { figures, tables: found } = regions(ink, pics, info);
  // pictures side by side stay side by side
  const loose = pics.filter(p => !figures.some(f => p.x + p.w / 2 > f.x0 && p.x + p.w / 2 < f.x1 && p.y + p.h / 2 > f.y0 && p.y + p.h / 2 < f.y1)), under = loose.filter(p => p.w * p.h > W * H * 0.8 && info.bits.length > 5);
  const free = b => !figures.some(f => b.x + b.w / 2 > f.x0 && b.x + b.w / 2 < f.x1 && b.y - b.size * 0.3 > f.y0 && b.y - b.size * 0.3 < f.y1), bits = info.bits.filter(free);
  const within_ = (b, t) => b.x + b.w / 2 > t.x0 - 2 && b.x + b.w / 2 < t.x1 + 2 && b.y - b.size * 0.3 > t.y0 && b.y - b.size * 0.3 < t.y1;
  const rowsFor = (list, walls, apart) => groupLines(list, info, walls, apart), tables = [];
  const paint_ = (x, y) => ink.boxes.filter(b => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1).at(-1)?.colour;
  for (const t of found) {
    const mine = bits.filter(b => within_(b, t)); if (!mine.length) continue;
    if (t.open) { const lines = rowsFor(mine, [], 0.75).lines, c = columnsOf(lines); if (c) tables.push({ type: 'table', y: t.y0, y0: t.y0, y1: t.y1, x0: t.x0, x1: t.x1, rows: c.rows, widths: c.widths, open: true, size: lines[0].size }); continue; }
    const R = t.rows.length - 1, C = t.cols.length - 1; if (R * C > 6000) continue;
    const wall = (r, c) => t.ups.some(u => Math.abs((u.x0 + u.x1) / 2 - t.cols[c + 1]) < 4 && Math.min(u.y1, t.rows[r + 1]) - Math.max(u.y0, t.rows[r]) > (t.rows[r + 1] - t.rows[r]) * 0.5), floor = (r, c) => t.flats.some(f => Math.abs((f.y0 + f.y1) / 2 - t.rows[r + 1]) < 4 && Math.min(f.x1, t.cols[c + 1]) - Math.max(f.x0, t.cols[c]) > (t.cols[c + 1] - t.cols[c]) * 0.5);
    const used = Array.from({ length: R }, () => Array(C).fill(false)), grid = []; let huge = false;
    for (let r = 0; r < R; r++) { const row = []; grid.push(row); for (let c = 0; c < C; c++) {
      if (used[r][c]) continue; let cs = 1, rs = 1; while (c + cs < C && !used[r][c + cs] && !wall(r, c + cs - 1)) cs++;
      const open = q => { for (let i = 0; i < cs; i++) if (used[q + 1]?.[c + i] || floor(q, c + i) || (i < cs - 1 && q + 1 < R && wall(q + 1, c + i))) return false; return true; };
      while (r + rs < R && open(r + rs - 1)) rs++;
      for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) used[r + i][c + j] = true;
      const box = { x0: t.cols[c], x1: t.cols[c + cs], y0: t.rows[r], y1: t.rows[r + rs] }; if ((box.x1 - box.x0) * (box.y1 - box.y0) > W * H * 0.45) huge = true;
      const own = mine.filter(b => { const x = Math.min(b.x + b.w / 2, b.x + 12), y = b.y - b.size * 0.3; return x >= box.x0 && x < box.x1 && y >= box.y0 && y < box.y1; });
      row.push({ cs, rs, box, fill: paint_((box.x0 + box.x1) / 2, box.y0 + Math.min(4, (box.y1 - box.y0) / 2)), blocks: own.length ? toBlocks(rowsFor(own).lines, own[0].size, seen, box) : [], pics: loose.filter(p => p.x + p.w / 2 > box.x0 && p.x + p.w / 2 < box.x1 && p.y + p.h / 2 > box.y0 && p.y + p.h / 2 < box.y1 && !under.includes(p)) });
    } }
    if (R < 4 && grid.flat().some(c => c.blocks.some(q => q.type === 'table'))) { // hardly any rules: go by how the words line up
      const lines = rowsFor(mine, [], 0.75).lines, c = columnsOf(lines); if (c && c.rows.length > 2 && c.widths.length < 12) { tables.push({ type: 'table', y: t.y0, y0: t.y0, y1: t.y1, x0: t.x0, x1: t.x1, rows: c.rows, widths: c.widths, open: true, size: lines[0].size }); continue; }
    }
    if (huge || grid.flat().length < 2) continue;
    for (const c of grid.flat()) for (const p of c.pics) p.taken = true;
    tables.push({ type: 'grid', y: t.y0, y0: t.y0, y1: t.y1, x0: t.x0, x1: t.x1, grid, cols: t.cols, rows: t.rows });
  }
  const plain = bits.filter(b => !tables.some(t => within_(b, t))), shown = loose.filter(p => !p.taken && !under.includes(p)).map(p => ({ type: 'image', pic: p, y: p.y, y0: p.y, y1: p.y + p.h, x0: p.x, x1: p.x + p.w }));
  const things = [...tables, ...figures.map(f => ({ type: 'figure', y: f.y0, ...f })), ...shown], long = ink.rules.filter(r => !r.up && r.x1 - r.x0 > W * 0.3).map(r => ({ x0: r.x0, x1: r.x1, y0: r.y0 - 1.5, y1: r.y1 + 1.5 })), walls = gutters(plain, [...things, ...long], W, H), { lines } = rowsFor(plain, walls);
  const alone = ink.rules.filter(r => !r.up && r.x1 - r.x0 > 60 && !things.some(t => t.type !== 'image' && r.y0 > t.y0 - 4 && r.y1 < t.y1 + 4 && r.x0 > t.x0 - 6 && r.x1 < t.x1 + 6) && !lines.some(l => r.y0 - l.y > -1 && r.y0 - l.y < 4 && l.segs.some(s => s.x0 < r.x1 && s.x1 > r.x0 && s.x1 - s.x0 < (r.x1 - r.x0) * 1.3))).map(r => ({ type: 'rule', y: r.y0, y0: r.y0, y1: r.y1, x0: r.x0, x1: r.x1, colour: r.colour }));
  for (const r of alone) if (!things.some(t => t.type === 'rule' && Math.abs(t.y - r.y) < 3 && t.x0 < r.x1 && r.x0 < t.x1)) things.push(r);
  // cut the page wherever a gutter starts or ends
  const cuts = [0]; for (const y of walls.flatMap(w => [w.y0, w.y1]).sort((a, b) => a - b)) if (y - cuts.at(-1) > 14) cuts.push(y); cuts.push(H + 1);
  const bands = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], b = cuts[i + 1], mid = w => Math.min(w.y1, b) - Math.max(w.y0, a) > (b - a) * 0.5, xs = walls.filter(mid).map(w => w.x), key = xs.map(Math.round).join();
    if (bands.length && bands.at(-1).key === key) bands.at(-1).y1 = b; else bands.push({ key, xs, y0: a, y1: b });
  }
  // a strip above columns that something in one of them reaches into is part of the columns
  for (let i = bands.length - 2; i >= 0; i--) { const a = bands[i], b = bands[i + 1]; if (a.xs.length || !b.xs.length) continue; const crosses = t => b.xs.some(x => t.x0 < x - 2 && t.x1 > x + 2);
    if (things.some(t => t.y0 < a.y1 - 4 && t.y0 > a.y0 && t.y1 > a.y1 + 20 && !crosses(t)) && !things.some(t => t.y0 >= a.y0 && t.y0 < a.y1 && crosses(t)) && !lines.some(l => l.y > a.y0 && l.y - l.size * 0.35 <= a.y1 && l.segs.some(crosses))) { b.y0 = a.y0; bands.splice(i, 1); } }
  const last = [];
  for (const [n, b] of bands.entries()) {
    const inBand = y => y > b.y0 - (n ? 0 : 99) && y <= b.y1, cols = [-1, ...b.xs, W + 1].slice(0, -1).map((x, i) => ({ from: x, to: [...b.xs, W + 1][i], lines: [], things: [] }));
    for (const l of lines) if (inBand(l.y - l.size * 0.35)) for (const c of cols) { const s = l.segs.filter(s => (s.x0 + Math.min(s.x1, s.x0 + 20)) / 2 > c.from && s.x0 < c.to - 1); if (s.length) { const by = {}; for (const r of s.flatMap(q => q.runs)) by[r.size] = (by[r.size] || 0) + r.text.length; c.lines.push({ ...l, y: s[0].y ?? l.y, size: +Object.entries(by).sort((p, q) => q[1] - p[1])[0][0], segs: s }); } }
    for (const t of things) if (inBand((t.y0 + Math.min(t.y1, t.y0 + 20)) / 2)) { const m = (t.x0 + t.x1) / 2; (cols.find(c => m > c.from && m <= c.to) || cols[0]).things.push(t); }
    const across = []; // something as wide as the page, just above or below the columns
    if (b.xs.length) for (const c of cols) c.things = c.things.filter(t => { const over = b.xs.some(x => t.x0 < x - 6 && t.x1 > x + 6), up = !cols.some(q => q.lines.some(l => l.y - l.size < t.y0)), down = !cols.some(q => q.lines.some(l => l.y > t.y1 + 2)); if (over && (up || down)) { across.push([up, t]); return false; } return true; });
    const alone_ = up => { const list = across.filter(a => a[0] === up).map(a => a[1]).sort((p, q) => p.y0 - q.y0); if (list.length) last.push({ key: '', xs: [], cols: [{ from: -1, to: W + 1, x0: Math.min(...list.map(t => t.x0)), x1: Math.max(...list.map(t => t.x1)), blocks: list }] }); };
    alone_(true);
    for (const c of cols) {
      const xs = [...c.lines.flatMap(l => l.segs.flatMap(s => [s.x0, s.x1])), ...c.things.flatMap(t => [t.x0, t.x1])]; if (!xs.length) { c.blocks = []; continue; }
      c.x0 = Math.max(c.from, Math.min(...xs)); c.x1 = Math.min(c.to, Math.max(...xs)); c.blocks = []; for (const t of c.things) if (t.type === 'rule') { t.x0 = Math.max(t.x0, c.x0); t.x1 = Math.min(t.x1, c.x1); }
      c.things.sort((p, q) => p.y0 - q.y0);
      // a small picture within a line, such as a number or a symbol, goes in that line
      for (const t of c.things.filter(t => t.type === 'image')) {
        const l = c.lines.find(l => l.y > t.y0 + 2 && l.y < t.y1 + l.size * 0.6 && t.y1 - t.y0 < l.size * 1.7 && l.segs[0].x0 > t.x1 - 3 && l.segs[0].x0 - t.x1 < 60);
        if (!l) continue; const s = l.segs[0]; l.segs = [{ ...s, x0: t.x0, runs: [{ ...s.runs[0], text: '', link: undefined, pic: t.pic, w: t.x1 - t.x0, size: l.size }, { ...s.runs[0], text: ' '.repeat(Math.max(1, Math.round((s.x0 - t.x1) / l.size / 0.27))) }, ...s.runs] }, ...l.segs.slice(1)]; c.things.splice(c.things.indexOf(t), 1);
      }
      // things next to each other stay next to each other
      const rows_ = []; for (const t of c.things) {
        const r = t.type !== 'rule' && rows_.find(r => r.items && r.items.every(q => (t.x0 > q.x1 - 6 || t.x1 < q.x0 + 6) && Math.min(t.y1, q.y1) - Math.max(t.y0, q.y0) > 0.5 * Math.min(t.y1 - t.y0, q.y1 - q.y0)));
        if (r) { r.items.push(t); r.x0 = Math.min(r.x0, t.x0); r.x1 = Math.max(r.x1, t.x1); r.y0 = Math.min(r.y0, t.y0); r.y1 = Math.max(r.y1, t.y1); } else rows_.push(t.type === 'rule' ? t : { type: 'row', y: t.y0, y0: t.y0, y1: t.y1, x0: t.x0, x1: t.x1, items: [t] });
      }
      c.things = rows_.map(r => {
        if (!r.items) return r;
        const one = r.items.length === 1 && r.items[0], held = l => l.y - l.size * 0.35 > r.y0 - 2 && l.y - l.size * 0.35 < r.y1 + 3;
        if (one && /image|figure/.test(one.type) && one.x1 - one.x0 < (c.x1 - c.x0) * 0.62) { // words beside a picture
          const near = c.lines.filter(held), right = near.length && near.every(l => l.segs[0].x0 > one.x1 - 3), left = near.length && near.every(l => l.segs.at(-1).x1 < one.x0 + 3);
          if (right || left) {
            // the paragraph may carry on just below the picture, still set in from it
            if (right) for (const l of c.lines) if (l.y > near.at(-1).y && l.y - near.at(-1).y < l.size * 1.6 && l.segs[0].x0 > one.x1 - 3) near.push(l);
            const xs = near.flatMap(l => l.segs.flatMap(s => [s.x0, s.x1])), box = { x0: Math.min(...xs), x1: right ? c.x1 : Math.max(...xs) }; c.lines = c.lines.filter(l => !near.includes(l));
            const words = { type: 'words', x0: box.x0, x1: box.x1, y0: near[0].y - near[0].size, y1: near.at(-1).y + 2, blocks: toBlocks(near, near[0].size, seen, { ...box, lines: true }, paint_) };
            return { ...r, x1: Math.max(r.x1, box.x1), x0: Math.min(r.x0, box.x0), y0: Math.min(r.y0, words.y0), y1: Math.max(r.y1, words.y1), items: right ? [one, words] : [words, one] };
          }
        }
        return one || { ...r, items: r.items.sort((p, q) => p.x0 - q.x0) };
      });
      // words between two objects are read together
      const order = c.things.sort((p, q) => p.y0 - q.y0), size_ = c.lines[0]?.size || 10; let rest = c.lines.sort((p, q) => p.y - q.y);
      for (const t of [...order, null]) { const above = t ? rest.filter(l => l.y - l.size * 0.35 < t.y0 + 1) : rest; rest = rest.filter(l => !above.includes(l)); if (above.length) c.blocks.push(...toBlocks(above, size_, seen, c, paint_)); if (t) c.blocks.push(t); }
    }
    b.cols = cols.filter(c => c.blocks.length); if (b.cols.length) last.push(b); alone_(false);
  }
  return { bands: last, under, width: W, height: H };
}

/* Rows and columns of words that line up. */
function columnsOf(part) {
  const cols = [], most = Math.max(...part.map(l => l.segs.length));
  // rows with nearly all the columns say where they are; a heading over several columns doesn't
  for (const s of part.filter(l => l.segs.length >= most * 0.7).flatMap(l => l.segs).sort((a, b) => a.x0 - b.x0)) { const c = cols.at(-1); if (c && s.x0 < c.x1 - 1) c.x1 = Math.max(c.x1, s.x1); else cols.push({ x0: s.x0, x1: s.x1 }); }
  if (cols.length < 2) return null;
  const rows = [], right = Math.max(...cols.map(c => c.x1));
  for (const l of part) {
    const row = l.segs.length === 1 && rows.length && l.segs[0].x0 > cols[0].x1 ? rows.at(-1) : (rows.push(cols.map(() => [])), rows.at(-1));
    for (const s of l.segs) { const over = cols.map(c => Math.min(c.x1, s.x1) - Math.max(c.x0, s.x0)), cell = row[over.findIndex(v => v > -1)] || row[over.indexOf(Math.max(...over))]; if (cell.length) cell.push({ ...s.runs[0], text: ' ' }); cell.push(...s.runs); }
  }
  return { rows, widths: cols.map((c, n) => (cols[n + 1]?.x0 ?? Math.max(right, c.x1)) - c.x0) };
}

const HYPHEN = /[\p{L}\d]+(?:-[\p{L}\d]+)+/gu;
/* How much closer the letters must sit for a line to keep its width in Word's own font. */
const STAND_IN = { 'Arial': 'sans', 'Verdana': 'sans', 'Arial Narrow': 'narrow', 'Times New Roman': 'serif', 'Georgia': 'serif', 'Courier New': 'mono', 'Calibri': 'carlito', 'Cambria': 'caladea' };
function tooWide(runs, room) {
  if (!window.OFFICE_FONTS) return 0;
  let w = 0, n = 0;
  for (const r of runs) { if (r.pic) { w += r.w; continue; } const f = face(STAND_IN[wordFont(r.font)], r.bold, r.italic), k = r.size * (r.up || r.down ? 0.6 : 1); for (const ch of r.text) { const g = f.map.get(ch.codePointAt(0)); w += (g ? f.wide(g) : 0.5) * k; n++; } }
  return n > 3 ? Math.min((w - room + 0.3) / n, runs[0].size * 0.07) : 0;
}

function toBlocks(lines, body, seen = new Set(), room, paint_ = () => undefined) {
  const blocks = [], right = Math.max(room?.lines ? room.x1 : 0, ...lines.flatMap(l => l.segs.map(s => s.x1))), left = Math.min(room?.lines ? room.x0 : Infinity, ...lines.flatMap(l => l.segs.map(s => s.x0)));
  const say = l => l.segs.map(s => s.runs.map(r => r.text).join('')).join(' ');
  for (const l of lines) for (const m of say(l).matchAll(HYPHEN)) seen.add(m[0].toLowerCase());
  for (const [i, l] of lines.entries()) if (l.segs.length > 2 && l.segs[0].x0 < left + 14 && l.segs.at(-1).x1 > right - 3 && l.segs.every(s => /\p{L}/u.test(runText(s.runs)) && s.runs.length === 1 && s.runs[0].text.trim().split(' ').length < 3) && [lines[i - 1], lines[i + 1]].some(n => n?.segs.length === 1 && Math.abs(n.y - l.y) < l.size * 1.6)) l.segs = [{ ...l.segs[0], x1: l.segs.at(-1).x1, runs: l.segs.flatMap((s, n) => n ? [{ ...s.runs[0], text: ' ' + s.runs[0].text }] : s.runs) }]; // words spread out to fill a narrow column
  for (let i = 0; i < lines.length;) {
    // a table without rules: neighbouring lines that each hold several separate pieces
    let j = i, multi = 0, most = 0;
    while (j < lines.length) {
      const near = j === i || lines[j].y - lines[j - 1].y < Math.max(lines[j].size, body) * 3.2; if (!near) break;
      if (lines[j].segs.length > 1) { multi++; most = Math.max(most, lines[j].segs.length); j++; } else if (j > i && lines[j + 1]?.segs.length > 1 && lines[j].y - lines[j - 1].y < lines[j].size * 1.5) j++; else break;
    }
    if (multi >= 3 || (multi === 2 && most > 2)) {
      const part = lines.slice(i, j), t = columnsOf(part), leaders = part.filter(l => /\.{4,}|(\. ){4,}|…{2,}/.test(say(l))).length;
      if (t && leaders < part.length / 2 && t.rows.length > 1) { blocks.push({ type: 'table', y: part[0].y, y0: part[0].y - part[0].size, y1: part.at(-1).y + 3, x0: left, rows: t.rows, widths: t.widths, open: true, size: part[0].size }); i = j; continue; }
    }
    const l = lines[i], runs = l.segs.flatMap((s, n) => n ? [{ ...s.runs[0], text: '\t' }, ...s.runs] : s.runs), x0 = l.segs[0].x0, x1 = l.segs.at(-1).x1, prev = lines[i - 1], p = blocks.at(-1);
    const squeeze = l.segs.length === 1 ? tooWide(runs, x1 - x0) : 0, first = runs[0].text.trimStart(), full = p && p.x1 > right - 3, whole = runs.map(r => r.text).join('').trimStart(), mark = /^([•▪➢✓❖◻□◦○●■‣])\s*/.exec(first), numbered = /^(\(?(\d{1,3}|[a-zA-Z])[.)]|\[\d+\])\s/.test(whole), gap = prev ? l.y - prev.y : 0, bold = runs.every(r => r.bold);
    if (p?.type === 'text' && !mark && !(numbered && Math.abs(x0 - p.x0) < 3 && (p.numbered || !full)) && !((p.end || p.centred) && p.x1 - p.x0 < (right - left) * 0.8) && l.segs.length === 1 && Math.abs(p.size - l.size) < 0.8 && gap > 0 && gap < l.size * 1.9 && (!p.gap || gap < p.gap * 1.22)
      && p.x1 > right - (right - left) * 0.2 && (Math.abs(x0 - p.next) < 3 || (p.lines === 1 && Math.abs(x0 - p.x0) < 40)) && (p.bold === bold || (p.bold && runs[0].bold && full)) && !p.tabs.length) {
      const tail = p.runs.at(-1), word = /([\p{L}\d-]*\p{L})-$/u.exec(tail.text)?.[1], next = /^[\p{Ll}]+/u.exec(whole)?.[0];
      if (/\u00ad$/.test(tail.text)) tail.text = tail.text.slice(0, -1);
      else if (word && next) { if (!seen.has(`${word}-${next}`.toLowerCase())) tail.text = tail.text.slice(0, -1); }
      else if (!/[\s-]$/.test(tail.text)) tail.text += ' ';
      const same = (a, b) => !a.pic && !b.pic && a.bold === b.bold && a.italic === b.italic && a.colour === b.colour && a.link === b.link && a.font === b.font && Math.abs(a.size - b.size) < 0.5 && !a.up === !b.up && !a.down === !b.down;
      for (const r of runs) { const z = p.runs.at(-1); if (same(z, r)) z.text += r.text; else p.runs.push({ ...r }); }
      p.bold = bold; p.x1 = x1; p.far = Math.max(p.far, x1); p.full += Math.abs(right - x1) < 2 ? 1 : 0; p.lines++; p.squeeze = Math.max(p.squeeze, squeeze); p.next = x0; p.gap = Math.max(p.gap || 0, gap); p.y1 = l.y;
    } else {
      const copy = runs.map(r => ({ ...r })); if (mark) copy[0].text = first.slice(mark[0].length);
      const space = mark && copy[0].text === '' ? copy.shift() && 0 : 0; if (mark && copy[0]) copy[0].text = copy[0].text.trimStart();
      const text0 = mark ? x0 + l.size * 1.4 : x0, box = room || { x0: left, x1: right }, centred = Math.abs((x0 - box.x0) - (box.x1 - x1)) < Math.max(4, (box.x1 - box.x0) * 0.02) && x0 - box.x0 > (box.x1 - box.x0) * 0.04, end = !centred && box.x1 - x1 < 6 && x0 - box.x0 > (box.x1 - box.x0) * 0.35;
      blocks.push({ type: 'text', squeeze, y: l.y, y0: l.y - l.size, y1: l.y, runs: copy.length ? copy : [{ ...runs[0], text: '' }], size: l.size, x0, next: text0, x1, far: x1, full: Math.abs(right - x1) < 2 ? 1 : 0, lines: 1, numbered, bullet: !!mark, sign: mark?.[1], indent: x0 - left, centred, end, bold, tabs: l.segs.slice(1).map(s => s.x0), left, right, shade: paint_((x0 + x1) / 2, l.y - l.size * 0.3) });
    }
    i++;
  }
  return blocks;
}

/* JPG for photos; PNG when there is transparency or it is smaller. */
async function compact(c) {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, png = await canvasBlob(c, 'png');
  for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return { blob: png, kind: 'png' };
  const jpg = await canvasBlob(c, 'jpg', 0.9);
  return jpg.size < png.size ? { blob: jpg, kind: 'jpg' } : { blob: png, kind: 'png' };
}

async function pagePictures(page) {
  const { OPS, Util } = pdfjsLib, ops = await page.getOperatorList(), view = page.getViewport({ scale: 1 });
  const out = [], stack = [];
  let m = view.transform;
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i], a = ops.argsArray[i];
    if (fn === OPS.save) stack.push(m);
    else if (fn === OPS.restore || fn === OPS.paintFormXObjectEnd) m = stack.pop() || view.transform;
    else if (fn === OPS.transform) m = Util.transform(m, a);
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(m); if (a[0]) m = Util.transform(m, a[0]); }
    else if (fn === OPS.paintImageXObject) {
      const box = Util.getAxialAlignedBoundingBox([0, 0, 1, 1], m), w = box[2] - box[0], h = box[3] - box[1];
      if (w < 8 || h < 8) continue;
      const store_ = a[0].startsWith('g_') ? page.commonObjs : page.objs;
      const o = await Promise.race([new Promise(r => store_.get(a[0], r)), new Promise(r => setTimeout(r, 4000))]);
      if (!o) continue;
      const c = el('canvas', { width: o.width, height: o.height }), g = c.getContext('2d');
      if (o.bitmap) g.drawImage(o.bitmap, 0, 0);
      else if (o.data) {
        const d = g.createImageData(o.width, o.height), s = o.data;
        if (o.kind === 3) d.data.set(s);
        else if (o.kind === 2) for (let p = 0, q = 0; q < d.data.length; p += 3, q += 4) { d.data[q] = s[p]; d.data[q + 1] = s[p + 1]; d.data[q + 2] = s[p + 2]; d.data[q + 3] = 255; }
        else { const row = (o.width + 7) >> 3; for (let y = 0; y < o.height; y++) for (let x = 0; x < o.width; x++) { const v = s[y * row + (x >> 3)] >> (7 - (x & 7)) & 1 ? 255 : 0; d.data.set([v, v, v, 255], (y * o.width + x) * 4); } }
        g.putImageData(d, 0, 0);
      } else continue;
      out.push({ type: 'image', y: box[1], x: box[0], w, h, ...await compact(c) });
    }
  }
  return out;
}

function wordFont(n) {
  if (/arial ?narrow|helvetica.*(cond|narrow)/i.test(n)) return 'Arial Narrow';
  if (/arial|helvet/i.test(n)) return 'Arial';
  if (/times|roman|serif(?!.*sans)/i.test(n) && !/sans/i.test(n)) return 'Times New Roman';
  if (/calibri|carlito/i.test(n)) return 'Calibri';
  if (/cambria|caladea/i.test(n)) return 'Cambria';
  if (/georgia/i.test(n)) return 'Georgia';
  if (/cour|mono|consol/i.test(n)) return 'Courier New';
  if (/verdana/i.test(n)) return 'Verdana';
  return { serif: 'Times New Roman', mono: 'Courier New', carlito: 'Calibri', caladea: 'Cambria', narrow: 'Arial Narrow' }[familyOf(n)] || 'Arial';
}

/* How many lines a paragraph takes in Word, from the letter widths of its fonts. by: how much closer the letters sit. */
function linesIn(runs, room, first, by) {
  let lines = 1, x = first, word = 0, gap = 0; // word: width since the last place it may break; gap: spaces before it
  for (const r of runs) {
    if (r.pic) { word += r.w; continue; }
    const f = face(STAND_IN[wordFont(r.font)], r.bold, r.italic), k = r.size * (r.up || r.down ? 0.6 : 1);
    for (const ch of r.text) {
      const g = f.map.get(ch.codePointAt(0)), w = (g ? f.wide(g) : 0.5) * k - by;
      if (ch === ' ') { x += gap + word; word = 0; gap = w; continue; }
      if (x + gap + word + w > room) { if (x > 0.01 || gap) { lines++; x = 0; gap = 0; } else { lines++; word = 0; } }
      word += w; if (ch === '-' || ch === '–') { x += gap + word; word = gap = 0; }
    }
  }
  return lines;
}
/* The least squeeze that keeps a paragraph to the lines it had. */
function squeezeFor(b, room, first) {
  if (!window.OFFICE_FONTS || !b.runs.length) return [b.squeeze || 0, b.lines];
  if (b.tabs.length) { // pieces set apart: each must stop before the next one starts
    const parts = [[]]; for (const r of b.runs) r.text === '\t' ? parts.push([]) : parts.at(-1).push(r); const xs = [b.x0, ...b.tabs, b.x0 - first + room];
    return [Math.max(0, ...parts.map((p, i) => p.length ? tooWide(p, xs[i + 1] - xs[i] - 2) : 0)), b.lines];
  }
  const most = b.size * 0.1; let by = 0, n = linesIn(b.runs, room - 0.6, first, 0);
  while (n > b.lines && by < most) { by += 0.05; n = linesIn(b.runs, room - 0.6, first, by); }
  return [by, n];
}

/* Blocks as Word paragraphs and tables. ctx: {x0, x1} of the column, and where the last thing ended. */
const T20 = v => Math.round(v * 20); // points to Word's twentieths
function wordBlocks(D, blocks, box, body, pageHeight, cell) {
  const inline = b => b.type === 'words' ? b.blocks : [b];
  const out = [], fit = box.fit || 0, gapK = 1 - fit * 0.6, lineK = 1 - fit * 0.09; let at = box.at ?? box.top; out.tall = 0; // fit: 0 as it was, 1 as close together as it may get
  const run = (r, dark, by = 0) => r.pic ? r.pic.data && new D.ImageRun({ type: r.pic.kind, data: r.pic.data, transformation: { width: r.w * Math.min(1, r.size * 1.1 / r.pic.h) / 0.75, height: Math.min(r.pic.h, r.size * 1.1) / 0.75 } }) : new D.TextRun({ text: r.text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ''), bold: r.bold, italics: r.italic, size: Math.max(2, Math.round(r.size * 2)), font: wordFont(r.font), color: r.colour === 'ffffff' && !dark ? undefined : r.colour, underline: r.link ? {} : undefined, characterSpacing: by > 0.02 ? -Math.ceil(by * 20) : undefined, superScript: r.up || undefined, subScript: r.down || undefined });
  const spans = (runs, dark, by) => runs.map(r => r.link ? new D.ExternalHyperlink({ link: r.link, children: [run(r, dark, by)] }) : run(r, dark, by)).filter(Boolean);
  const isDark = c => { if (!c) return false; const [r, g, b] = hexRgb(c.slice(1)); return 0.299 * r + 0.587 * g + 0.114 * b < 140; };
  // the gap above something: back to where it was on the page, so a paragraph that ran long is made up for by the next gaps
  const before = y => { const own = Math.max(0, y - at), n = Math.max(own * 0.4, y - box.top - out.tall); const v = Math.min(n, pageHeight) * gapK; out.tall += v; return T20(v); }, thin = (extra = {}) => new D.Paragraph({ spacing: { before: 0, after: 0, line: 20, lineRule: 'exact' }, ...extra, children: extra.children || [] });
  const none = { style: 'none', size: 0, color: 'auto' }, clear = { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none };
  const wideOf = box.x1 - box.x0;
  for (const b of blocks) {
    if (b.type === 'rule') { out.push(new D.Paragraph({ spacing: { before: before(b.y - 1), after: 0, line: 20, lineRule: 'exact' }, indent: { left: T20(Math.max(0, b.x0 - box.x0)), right: T20(Math.max(0, box.x1 - b.x1)) }, border: { bottom: { style: 'single', size: Math.max(4, Math.round((b.y1 - b.y0) * 8)), color: b.colour.slice(1), space: 0 } }, children: [] })); out.tall += 1 + b.y1 - b.y0; at = Math.max(at, b.y + 1); continue; }
    if (b.type === 'image') {
      const k = Math.min(1, wideOf / b.w, (pageHeight - 60) / b.h) * (1 - fit * 0.08), mid = Math.abs((b.x0 + b.x1) / 2 - (box.x0 + box.x1) / 2) < 12;
      out.tall += b.h * k + 0.6; out.push(new D.Paragraph({ run: { size: 2 }, spacing: { before: before(b.y0), after: 0, line: 240, lineRule: 'auto' }, alignment: mid ? 'center' : 'left', indent: mid ? undefined : { left: T20(Math.max(0, Math.min(b.x0 - box.x0, wideOf - b.w * k))) }, children: [new D.ImageRun({ type: b.kind, data: b.data, transformation: { width: b.w * k / 0.75, height: b.h * k / 0.75 } })] })); at = Math.max(at, b.y1); continue;
    }
    if (b.type === 'row') { // side by side: a table without lines
      const gap = before(b.y0); out.push(thin({ spacing: { before: gap, after: 0, line: 20, lineRule: 'exact' } })); out.tall += 2;
      const xs = [box.x0, ...b.items.slice(1).map((q, i) => (b.items[i].x1 + q.x0) / 2), box.x1], w = xs.slice(1).map((x, i) => Math.max(100, T20(x - xs[i]))); let deep = 0;
      const cells = b.items.map((q, i) => { const made = wordBlocks(D, inline(q), { x0: xs[i], x1: xs[i + 1], top: b.y0, fit }, body, pageHeight, cell); deep = Math.max(deep, made.tall); return new D.TableCell({ width: { size: w[i], type: 'dxa' }, borders: { top: none, bottom: none, left: none, right: none }, margins: { left: 0, right: 0, top: 0, bottom: 0 }, children: made.length && !(made.at(-1) instanceof D.Table) ? made : [...made, thin()] }); });
      out.push(new D.Table({ layout: 'fixed', columnWidths: w, width: { size: w.reduce((x, y) => x + y), type: 'dxa' }, borders: clear, margins: { left: 0, right: 0, top: 0, bottom: 0 }, rows: [new D.TableRow({ children: cells })] }), thin());
      out.tall += deep + 1; at = Math.max(at, b.y1 + 1); continue;
    }
    if (b.type === 'table' || b.type === 'grid') {
      const gap = before(b.y0); out.tall += 2; if (gap > 30 || !out.length) out.push(thin({ spacing: { before: Math.max(0, gap - 20), after: 0, line: 20, lineRule: 'exact' } }));
      if (b.type === 'table') {
        const total = b.widths.reduce((x, y) => x + y), k = Math.min(1, wideOf / total), w = b.widths.map((x, i) => T20(x * k) + (i === b.widths.length - 1 ? 90 : 0)), rule = { style: 'single', size: 6, color: '000000' };
        out.push(new D.Table({ layout: 'fixed', columnWidths: w, width: { size: w.reduce((x, y) => x + y), type: 'dxa' }, indent: { size: T20(Math.max(0, Math.min((b.x0 ?? box.x0) - box.x0, wideOf - total * k))), type: 'dxa' }, borders: b.y1 && b.type === 'table' && b.x1 ? { ...clear, top: rule, bottom: rule } : clear, margins: { left: 0, right: 60, top: 0, bottom: 0 },
          rows: b.rows.map(r => { const line = (b.pitch || b.size * 1.18) * lineK, sq = r.map((c, i) => c.length ? squeezeFor({ runs: c, tabs: [], lines: 1, size: b.size }, w[i] / 20 - 3, 0) : [0, 1]); out.tall += line * Math.max(...sq.map(q => q[1])); return new D.TableRow({ children: r.map((c, i) => new D.TableCell({ width: { size: w[i], type: 'dxa' }, borders: b.x1 ? undefined : { top: none, bottom: none, left: none, right: none }, children: [new D.Paragraph({ spacing: { before: 0, after: 0, line: Math.max(20, T20(line)), lineRule: 'exact' }, children: spans(c, false, sq[i][0]) })] })) }); }) }));
      } else {
        const k = Math.min(1, (wideOf + 12) / (b.cols.at(-1) - b.cols[0])), w = b.cols.slice(1).map((x, i) => Math.max(40, T20((x - b.cols[i]) * k))), line = { style: 'single', size: 4, color: '808080' };
        out.push(new D.Table({ layout: 'fixed', columnWidths: w, width: { size: w.reduce((x, y) => x + y), type: 'dxa' }, indent: { size: T20(Math.max(-6, b.x0 - box.x0)), type: 'dxa' }, margins: { left: 0, right: 0, top: 0, bottom: 0 }, borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
          rows: b.grid.map((r, n) => { let deep = 0; const least = Math.max(1, (b.rows[n + 1] - b.rows[n] - 1) * (1 - fit * 0.1)); const row = new D.TableRow({ cantSplit: true, height: { value: Math.max(20, T20(least)), rule: 'atLeast' }, children: r.map(c => {
            const kids = [...c.pics.filter(p => p.data).map(p => ({ type: 'image', ...p, x0: p.x, x1: p.x + p.w, y0: p.y, y1: p.y + p.h })), ...c.blocks].sort((p, q) => p.y0 - q.y0), near = Math.max(0, Math.min(8, Math.min(...c.blocks.map(q => q.x0), c.box.x0 + 3) - c.box.x0));
            const inner = wordBlocks(D, kids, { x0: c.box.x0 + near, x1: c.box.x1 - 1, top: c.box.y0 + 1, fit }, body, c.box.y1 - c.box.y0 + 60, { dark: isDark(c.fill) });
            if (c.rs === 1) deep = Math.max(deep, inner.tall); return new D.TableCell({ columnSpan: c.cs, rowSpan: c.rs, margins: { left: T20(near), right: 10, top: 0, bottom: 0 }, shading: c.fill ? { type: 'clear', color: 'auto', fill: c.fill.slice(1) } : undefined, children: inner.length ? inner : [thin()] });
          }) }); out.tall += Math.max(least, deep) + 0.6; return row; }) }));
      }
      out.push(thin()); at = Math.max(at, b.y1 + 1); continue;
    }
    const pitch = (b.lines > 1 ? (b.y1 - b.y) / (b.lines - 1) : b.size * 1.18), top = b.y - pitch * 0.8, big = b.size / body, short = b.lines <= 2 && !b.bullet && !cell, dark = cell?.dark || isDark(b.shade), text = b.runs.map(r => r.text).join('');
    const first = b.x0 - box.x0, rest = (b.lines > 1 || b.bullet ? b.next : b.x0) - box.x0, hung = b.bullet && rest > first + 3, justified = b.lines > 2 && b.full >= b.lines - 1 && !b.centred;
    const left = b.centred || b.end ? 0 : Math.max(0, rest), rightBy = b.centred || b.end || !(b.lines > 1 && !cell && box.x1 - b.far > 8) ? 0 : box.x1 - b.far - 3, sign = b.bullet && !hung ? [{ ...b.runs[0], text: `${b.sign} ` }] : [];
    const [by, lines] = squeezeFor(sign.length ? { ...b, runs: [...sign, ...b.runs] } : b, wideOf - left - rightBy, b.centred || b.end || hung ? 0 : Math.max(0, first) - left); out.tall += lines * pitch * lineK;
    out.push(new D.Paragraph({
      children: spans(b.bullet ? [{ ...b.runs[0], text: hung ? `${b.sign}\t` : `${b.sign} `, link: null }, ...b.runs] : b.runs, dark, by), spacing: { before: before(top), after: 0, line: Math.max(20, T20(pitch * lineK)), lineRule: 'exact' },
      heading: !short || text.length > 160 ? undefined : big > 1.6 ? 'Heading1' : big > 1.18 || (b.bold && big > 1.04) ? 'Heading2' : undefined,
      alignment: b.centred && b.lines <= 4 ? 'center' : b.end ? 'right' : justified ? 'both' : 'left', shading: b.shade && !cell ? { type: 'clear', color: 'auto', fill: b.shade.slice(1) } : undefined,
      indent: b.centred || b.end ? undefined : { left: T20(Math.max(0, rest)), ...(first < rest - 1 ? { hanging: Math.max(0, T20(Math.max(0, rest) - Math.max(0, first))) } : first > rest + 1 ? { firstLine: T20(first - Math.max(0, rest)) } : {}), right: T20(rightBy) },
      tabStops: hung ? [{ type: 'left', position: T20(Math.max(1, rest)) }] : b.tabs.length ? b.tabs.map(x => ({ type: 'left', position: T20(x - box.x0) })) : undefined,
    }));
    at = Math.max(at, b.y1 + pitch * 0.2);
  }
  return out;
}

async function pdfToWord(file, o, step) {
  await need('docx', 'zip', 'office');
  const D = docx, pdf = await readPdf(file, o.password), sections = [], seen = new Set(); let words = 0, scans = 0, drawnPages = 0;
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n), v = page.getViewport({ scale: 1 }), size_ = { width: T20(v.width), height: T20(v.height) };
    const whole = async () => { const c = await drawPage(page, 2); sections.push({ properties: { type: 'nextPage', page: { size: size_, margin: { top: 0, bottom: 0, left: 0, right: 0, header: 0, footer: 0 } } }, children: [new D.Paragraph({ children: [new D.ImageRun({ type: 'jpg', data: await bytes(await canvasBlob(c, 'jpg', 0.88)), transformation: { width: v.width / 0.75, height: v.height / 0.75 }, floating: { horizontalPosition: { offset: 0 }, verticalPosition: { offset: 0 } } })] })] }); };
    if (o.mode === 'picture') { await whole(); page.cleanup(); await step(n, pdf.numPages); continue; }
    let pics = await pagePictures(page), info = await pageLines(page), ink = await pageInk(page);
    if (!info.lines.length && pics.length && o.ocr) { const read = await scanLines(page, p => step(n - 1 + p, pdf.numPages)); if (read.lines.length) { info = read; pics = []; ink = undefined; scans++; } }
    if (info.sideways > 15 && info.sideways > info.bits.length) { await whole(); drawnPages++; page.cleanup(); await step(n, pdf.numPages); continue; } // a page printed on its side
    words += info.lines.length;
    const weight = {}; for (const r of info.bits) { const k = Math.round(r.size * 2) / 2; weight[k] = (weight[k] || 0) + r.text.length; }
    const body = +(Object.entries(weight).sort((a, b) => b[1] - a[1])[0]?.[0] || 11), lay = pageLayout(info, ink, pics, seen);
    for (const p of pics) p.data = await bytes(p.blob);
    const all = lay.bands.flatMap(b => b.cols.flatMap(c => c.blocks)).flatMap(b => b.items ? [b, ...b.items.flatMap(q => q.type === 'words' ? q.blocks : [q])] : [b]); let sharp;
    const crop = async b => {
      sharp ||= await drawPage(page, Math.min(3, 4000 / Math.max(v.width, v.height))); const k = sharp.width / v.width, w = b.x1 - b.x0, h = b.y1 - b.y0, c = el('canvas', { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) });
      c.getContext('2d').drawImage(sharp, b.x0 * k, b.y0 * k, c.width, c.height, 0, 0, c.width, c.height); const s = await compact(c); return { type: 'image', data: await bytes(s.blob), kind: s.kind, w, h };
    };
    for (const b of all) {
      if (b.type === 'image') Object.assign(b, { data: b.pic.data, kind: b.pic.kind, w: b.pic.w, h: b.pic.h });
      if (b.type === 'figure') { // drawings come through as a sharp picture of that part of the page
        Object.assign(b, await crop(b));
      }
    }
    const top = Math.min(...all.map(b => b.type === 'text' ? b.y - (b.gap || b.size * 1.18) * 0.8 : b.y0), v.height * 0.5), behind = [];
    for (const p of lay.under) behind.push(new D.ImageRun({ type: p.kind, data: p.data, transformation: { width: p.w / 0.75, height: p.h / 0.75 }, floating: { behindDocument: true, horizontalPosition: { relative: 'page', offset: Math.round(p.x * 12700) }, verticalPosition: { relative: 'page', offset: Math.round(p.y * 12700) } } }));
    // the page number and what sits beside it become a real footer
    const final = lay.bands.at(-1), foot = [], bottom = T20(12); let lift = 0;
    if (final?.cols.length === 1) { const list = final.cols[0].blocks; while (list.length && foot.length < 3 && list.at(-1).type === 'text' && list.at(-1).lines < 3 && list.at(-1).y > v.height * 0.9) foot.unshift(list.pop()); const over = list.at(-1) || lay.bands.at(-2)?.cols.flatMap(c => c.blocks).sort((a, b) => a.y1 - b.y1).at(-1); if (foot.length && over && foot[0].y - foot[0].size * 1.5 < over.y1) list.push(...foot.splice(0)); }
    const footer = () => ({ default: new D.Footer({ children: foot.length ? wordBlocks(D, foot, { x0: sides[0], x1: sides[1] + 2, top: foot[0].y - foot[0].size }, body, v.height) : [new D.Paragraph({ spacing: { before: 0, after: 0, line: 20, lineRule: 'exact' } })] }) });
    if (foot.length) lift = T20(Math.max(4, v.height - foot.at(-1).y1 - foot.at(-1).size * 0.3));
    const floor = v.height - Math.max(12, foot.length ? lift / 20 + wordBlocks(D, foot, { x0: 0, x1: v.width, top: foot[0].y - foot[0].size }, body, v.height).tall : 0) - 5;
    const sides = [Math.min(...lay.bands.map(b => b.cols[0].x0)), Math.max(...lay.bands.map(b => b.cols.at(-1).x1))];
    for (const b of lay.bands) { b.cols[0].x0 = sides[0]; for (const [i, c] of b.cols.entries()) c.x1 = b.cols[i + 1] ? Math.max(c.x1, Math.min(b.cols[i + 1].x0 - 8, c.to)) : sides[1]; }
    // set the page as it was; if that would run past the bottom in Word's fonts, close the spacing up a little at a time
    const levels = [0, 0.15, 0.3, 0.5, 0.75, 1, 1.3, 1.6]; let redone = false;
    for (const fit of levels) {
    const made_ = []; let end = Math.max(6, top), seenTo = end;
    for (const [i, b] of lay.bands.entries()) {
      if (!b.cols.some(c => c.blocks.length) && (i || lay.bands.length > 1)) continue;
      const x0 = Math.min(...b.cols.map(c => c.x0)), x1 = Math.max(...b.cols.map(c => c.x1)), children = [], many = b.cols.length > 1;
      if (i && (many || lay.bands[i - 1].cols.length > 1)) { // the space above columns is a strip of its own
        const want = Math.min(...b.cols.map(c => { const q = c.blocks[0]; return q.type === 'text' ? q.y - (q.gap || q.size * 1.18) * 0.8 : q.y0; })), room = Math.max(want - end - 3, (want - seenTo) * 0.4) * (1 - fit * 0.6);
        if (room > 1) { made_.push({ footers: footer(), properties: { type: 'continuous', page: { size: size_, margin: { top: T20(Math.max(6, top)), bottom, left: T20(Math.max(0, x0)), right: T20(Math.max(0, v.width - x1 - 2)), header: 0, footer: lift } } }, children: [new D.Paragraph({ spacing: { before: 0, after: 0, line: T20(room), lineRule: 'exact' } })] }); end += room + 1; seenTo = Math.max(seenTo, end); }
      }
      let low = end, down = 0;
      for (const [k, c] of b.cols.entries()) {
        const near = { x0: c.x0, x1: c.x1 + 2, top: end, at: seenTo, fit }, made = wordBlocks(D, c.blocks, near, body, v.height);
        if (k) children.push(new D.Paragraph({ spacing: { before: 0, after: 0, line: 20, lineRule: 'exact' }, children: [new D.ColumnBreak()] }));
        children.push(...made); down = Math.max(down, made.tall + (k ? 1 : 0)); low = Math.max(low, ...c.blocks.map(q => q.type === 'text' ? q.y1 + (q.gap || q.size * 1.18) * 0.2 : q.y1));
      }
      if (!i && behind.length) children.unshift(new D.Paragraph({ spacing: { before: 0, after: 0, line: 20, lineRule: 'exact' }, children: behind }));
      const next = q => b.cols[q + 1] ? Math.max(4, b.cols[q + 1].x0 - b.cols[q].x1 - 2) : 0;
      made_.push({ footers: footer(), properties: { type: i ? 'continuous' : 'nextPage', page: { size: size_, margin: { top: T20(Math.max(6, top)), bottom, left: T20(Math.max(0, x0)), right: T20(Math.max(0, v.width - x1 - 2)), header: 0, footer: lift } },
        column: many ? { count: b.cols.length, equalWidth: false, children: b.cols.map((c, q) => new D.Column({ width: T20(c.x1 - c.x0 + 2), space: T20(next(q)) })) } : undefined }, children: children.length ? children : [new D.Paragraph({})] });
      end += down + 1 + (!i && behind.length ? 1 : 0); seenTo = low;
    }
    if (fit === 1.6 && end > floor + 3 && !redone) { // still too long: a table that grows a lot in Word's fonts comes through as a picture
      const all = info.lines.reduce((n, l) => n + l.segs.reduce((m, s) => m + s.runs.map(r => r.text).join('').length, 0), 0), inIt = q => info.lines.reduce((n, l) => n + l.segs.filter(s => inside(s, l.y - l.size / 3, q)).reduce((m, s) => m + s.runs.map(r => r.text).join('').length, 0), 0);
      let worst, by = 12; for (const c of lay.bands.flatMap(b => b.cols)) for (const q of c.blocks) if (q.type === 'grid' && (q.x1 - q.x0) * (q.y1 - q.y0) < v.width * v.height * 0.45 && inIt(q) < all * 0.3) { const grew = wordBlocks(D, [q], { x0: c.x0, x1: c.x1 + 2, top: q.y0, fit: 1 }, body, v.height).tall - (q.y1 - q.y0); if (grew > by) { by = grew; worst = q; } }
      if (worst) { redone = true; const s = await crop({ x0: worst.x0 - 1, y0: worst.y0 - 1, x1: worst.x1 + 1, y1: worst.y1 + 1 }); for (const k of ['grid', 'rows', 'cols']) delete worst[k]; Object.assign(worst, s); levels.push(0, 0.3, 0.6, 1, 1.6); continue; }
    }
    if (end <= floor || fit === 1.6) { sections.push(...made_); if (end > floor) globalThis.OVER?.push([n, Math.round(end - floor)]); break; }
    }
    if (!lay.bands.length) sections.push({ properties: { type: 'nextPage', page: { size: size_ } }, children: [new D.Paragraph({ children: behind })] });
    page.cleanup(); await step(n, pdf.numPages);
  }
  pdf.destroy();
  const black = { run: { color: '000000' } }, doc = new D.Document({ sections, styles: { default: { heading1: black, heading2: black } } });
  const note = o.mode === 'picture' ? '' : scans ? `Read from ${scans === 1 ? 'a scanned page' : `${scans} scanned pages`}, so check it for mistakes` : !words ? 'This is a scan, so its pages came through as pictures' : drawnPages ? `${plural(drawnPages, 'sideways page')} came through as pictures` : '';
  // the library ends each section with an empty line; make those take no room
  const zip = await JSZip.loadAsync(await D.Packer.toBlob(doc)), main = 'word/document.xml';
  zip.file(main, (await zip.file(main).async('string')).replace(/<w:p><w:pPr><w:sectPr/g, '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:sectPr'));
  return [make(`${stem(file.name)}.docx`, await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), note)];
}

/* The words of a page in reading order. Words inside drawings come last. */
const runText = r => r.map(x => x.text).join('');
function layoutText({ bands }) {
  const say = b => b.type === 'row' ? b.items.flatMap(q => q.type === 'words' ? q.blocks.map(say) : [say(q)]).filter(Boolean).join('\n') : b.type === 'text' ? (b.bullet ? `${b.sign} ` : '') + runText(b.runs).trim() : b.type === 'table' ? b.rows.map(r => r.map(c => runText(c).trim()).join('\t')).join('\n') : b.type === 'grid' ? b.grid.map(r => r.map(c => c.blocks.map(say).join(' ').replace(/\s*\n\s*/g, ' ')).join('\t')).filter(t => t.trim()).join('\n') : '';
  return bands.flatMap(b => b.cols.flatMap(c => c.blocks.map(say))).filter(Boolean).join('\n');
}
/* ---------- the tools ---------- */
const pdfTool = t => tool({ cat: 'pdf', accept: ['pdf'], ...t });

pdfTool({ id: 'pdf-to-word', name: 'PDF to Word', desc: 'Turn a PDF into a Word file you can edit.', icon: 'file-type', words: 'docx convert', each: true,
  opts: [{ id: 'mode', label: 'Make it', choices: [['text', 'Editable text'], ['picture', 'Look exactly the same (not editable)']] }, { id: 'ocr', label: 'Read scanned pages (English)', type: 'check', value: true, show: o => o.mode === 'text' }, PASSWORD], run: pdfToWord,
  about: 'PDFs don’t store paragraphs or tables, so these are worked out from the layout. Text colours, links and pictures are kept. Complex designs will need touching up.' });

pdfTool({ id: 'pdf-to-image', name: 'PDF to images', desc: 'Save each page as a JPG or PNG.', icon: 'images', words: 'jpg png convert', each: true,
  opts: [{ id: 'type', label: 'Format', choices: [['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']] }, { id: 'dpi', label: 'Sharpness', value: '150', choices: [['96', 'Screen (96 dpi)'], ['150', 'Good (150 dpi)'], ['300', 'Print (300 dpi)']] }, PAGES, PASSWORD],
  async run(f, o, step) {
    const pdf = await readPdf(f, o.password), list = pageList(o.pages, pdf.numPages), out = [];
    for (const [i, n] of list.entries()) {
      const page = await pdf.getPage(n + 1), v = page.getViewport({ scale: 1 });
      const c = await drawPage(page, Math.min(o.dpi / 72, 8000 / Math.max(v.width, v.height)));
      out.push(make(`${stem(f.name)}${pdf.numPages > 1 ? `-page-${String(n + 1).padStart(String(pdf.numPages).length, '0')}` : ''}.${o.type}`, await canvasBlob(c, o.type, 0.9)));
      page.cleanup(); await step(i + 1, list.length);
    }
    pdf.destroy(); return out;
  } });

pdfTool({ id: 'pdf-to-text', name: 'PDF to text', desc: 'Pull all the text out of a PDF.', icon: 'type', words: 'extract txt', each: true, opts: [PASSWORD],
  async run(f, o, step) {
    const pdf = await readPdf(f, o.password), pages = [], seen = new Set();
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n), info = await pageLines(page, 1);
      pages.push(layoutText(pageLayout(info, await pageInk(page), [], seen))); page.cleanup();
      await step(n, pdf.numPages);
    }
    pdf.destroy();
    if (!pages.join('').trim()) throw new Problem('This PDF is a scan with no text in it. Try Read a scan.');
    return [make(`${stem(f.name)}.txt`, pages.join('\n\n') + '\n')];
  } });

pdfTool({ id: 'merge-pdf', name: 'Merge PDFs', desc: 'Join several PDFs into one, in your order.', icon: 'merge', words: 'combine join', multi: true, order: true, min: 2, verb: 'Merge',
  opts: [{ id: 'even', label: 'Start each file on a new sheet, for two-sided printing', type: 'check' }], about: 'Put the files in order with the arrows. Password-locked files need Unlock PDF first.',
  async run(files, o, step) {
    await need('pdflib');
    const all = await PDFLib.PDFDocument.create();
    for (const [i, f] of files.entries()) {
      const d = await openPdf(f);
      for (const p of await all.copyPages(d, d.getPageIndices())) all.addPage(p);
      if (o.even && i < files.length - 1 && all.getPageCount() % 2) { const s = all.getPage(all.getPageCount() - 1).getSize(); all.addPage([s.width, s.height]); }
      await step(i + 1, files.length);
    }
    return [await savePdf(all, 'merged.pdf', plural(all.getPageCount(), 'page'))];
  } });

pdfTool({ id: 'split-pdf', name: 'Split PDF', desc: 'Pull out pages, or cut a PDF into parts.', icon: 'scissors', words: 'extract pages separate', verb: 'Split',
  opts: [{ id: 'how', label: 'Split into', choices: [['pick', 'One file with chosen pages'], ['each', 'One file per page'], ['every', 'Parts of equal length']] },
    { id: 'pages', label: 'Pages to keep', type: 'text', hint: '1-3, 5', show: o => o.how === 'pick' }, { id: 'n', label: 'Pages in each part', type: 'number', value: 2, min: 1, max: 5000, show: o => o.how === 'every' }],
  async run([f], o, step) {
    const d = await openPdf(f), total = d.getPageCount();
    if (o.how === 'pick' && !o.pages.trim()) throw new Problem('Type which pages to keep, such as 1-3, 5.');
    const n = o.how === 'each' ? 1 : o.n;
    const sets = o.how === 'pick' ? [pageList(o.pages, total)] : Array.from({ length: Math.ceil(total / n) }, (_, i) => [...Array(Math.min(n, total - i * n)).keys()].map(k => i * n + k));
    const out = [];
    for (const [i, s] of sets.entries()) {
      const p = await PDFLib.PDFDocument.create();
      for (const x of await p.copyPages(d, s)) p.addPage(x);
      const label = o.how === 'pick' ? 'pages' : s.length > 1 ? `pages-${s[0] + 1}-${s.at(-1) + 1}` : `page-${s[0] + 1}`;
      out.push(await savePdf(p, `${stem(f.name)}-${label}.pdf`, plural(s.length, 'page')));
      await step(i + 1, sets.length);
    }
    return out;
  } });

pdfTool({ id: 'compress-pdf', name: 'Compress PDF', desc: 'Make a PDF smaller by shrinking its photos.', icon: 'minimize-2', words: 'reduce size smaller', each: true, verb: 'Compress',
  opts: [{ id: 'level', label: 'Strength', value: 'mid', choices: [['low', 'Light: best quality'], ['mid', 'Balanced'], ['high', 'Strong: smallest file']] }],
  about: 'Text stays sharp and selectable. PDFs without photos have little to shrink.',
  async run(f, o, step) {
    const d = await openPdf(f), { PDFName: N, PDFRawStream, PDFArray, PDFDict, PDFNumber } = PDFLib;
    const [side, q] = { low: [2400, 0.82], mid: [1600, 0.68], high: [1000, 0.5] }[o.level];
    const list = d.context.enumerateIndirectObjects(), look = x => d.context.lookup(x);
    for (const [i, [ref, s]] of list.entries()) {
      if (i % 50 === 0) await step(i, list.length);
      if (!(s instanceof PDFRawStream) || s.dict.get(N.of('Subtype')) !== N.of('Image') || s.dict.has(N.of('Decode'))) continue;
      let filter = look(s.dict.get(N.of('Filter')));
      if (filter instanceof PDFArray) filter = filter.size() === 1 ? look(filter.get(0)) : null;
      if (filter !== N.of('DCTDecode')) continue;
      let space = look(s.dict.get(N.of('ColorSpace')));
      if (space instanceof PDFArray) space = look(space.get(0)) === N.of('ICCBased') && [1, 3].includes(look(look(space.get(1)).dict.get(N.of('N')))?.asNumber()) ? N.of('DeviceRGB') : null;
      if (![N.of('DeviceRGB'), N.of('DeviceGray')].includes(space)) continue; // print colours are left alone
      try {
        const pic = await createImageBitmap(new Blob([s.contents], { type: 'image/jpeg' }), { imageOrientation: 'none' });
        const k = Math.min(1, side / Math.max(pic.width, pic.height));
        const c = el('canvas', { width: Math.max(1, Math.round(pic.width * k)), height: Math.max(1, Math.round(pic.height * k)) });
        c.getContext('2d').drawImage(pic, 0, 0, c.width, c.height); pic.close();
        const b = await bytes(await canvasBlob(c, 'jpg', q));
        if (b.length >= s.contents.length * 0.95) continue;
        const dict = PDFDict.withContext(d.context);
        for (const [key, v] of s.dict.entries()) dict.set(key, v);
        dict.set(N.of('Width'), PDFNumber.of(c.width)); dict.set(N.of('Height'), PDFNumber.of(c.height));
        dict.set(N.of('ColorSpace'), N.of('DeviceRGB')); dict.set(N.of('BitsPerComponent'), PDFNumber.of(8)); dict.set(N.of('Length'), PDFNumber.of(b.length)); dict.delete(N.of('DecodeParms'));
        d.context.assign(ref, PDFRawStream.of(dict, b));
      } catch { /* a picture the browser can't read stays as it was */ }
    }
    const b = await d.save({ useObjectStreams: true });
    if (b.length >= f.size * 0.98) return [make(`${stem(f.name)}-small.pdf`, await bytes(f), 'Already compact, so nothing was changed')];
    return [make(`${stem(f.name)}-small.pdf`, b, `${Math.round((1 - b.length / f.size) * 100)}% smaller than ${size(f.size)}`)];
  } });

pdfTool({ id: 'watermark-pdf', name: 'Watermark PDF', desc: 'Put text such as DRAFT across the pages.', icon: 'stamp', words: 'stamp', each: true, verb: 'Add watermark',
  opts: [{ id: 'text', label: 'Text', type: 'text', value: 'DRAFT' }, { id: 'where', label: 'Position', choices: [['slant', 'Diagonal, centre'], ['centre', 'Straight, centre'], ['top', 'Top'], ['bottom', 'Bottom']] },
    { id: 'colour', label: 'Colour', type: 'color', value: '#d23b2f' }, { id: 'fade', label: 'Strength', type: 'range', min: 5, max: 100, value: 20, unit: '%' }, PAGES],
  async run(f, o, step) {
    if (!o.text.trim()) throw new Problem('Type the watermark text first.');
    const d = await openPdf(f), pic = await textPicture(d, o.text, 160, o.colour, undefined, o.where === 'slant' ? 45 : 0), list = pageList(o.pages, d.getPageCount());
    for (const n of list) {
      const p = d.getPage(n), [W, H] = seenSize(p), k = (['slant', 'centre'].includes(o.where) ? Math.min(W * 0.8 / pic.w, H * 0.8 / pic.h, 1) : Math.min(W * 0.5 / pic.w, 28 / pic.h));
      const w = pic.w * k, h = pic.h * k;
      stampPage(p, pic.img, (W - w) / 2, o.where === 'top' ? 16 : o.where === 'bottom' ? H - h - 16 : (H - h) / 2, w, h, o.fade / 100);
    }
    await step(1, 1);
    return [await savePdf(d, `${stem(f.name)}-watermarked.pdf`)];
  } });

pdfTool({ id: 'number-pdf', name: 'Page numbers', desc: 'Add page numbers to a PDF.', icon: 'hash', words: 'numbering footer', each: true, verb: 'Add numbers',
  opts: [{ id: 'style', label: 'Style', choices: [['n', '1'], ['of', '1 of 10'], ['page', 'Page 1']] }, { id: 'where', label: 'Position', choices: [['bc', 'Bottom centre'], ['br', 'Bottom right'], ['bl', 'Bottom left'], ['tc', 'Top centre'], ['tr', 'Top right']] },
    { id: 'start', label: 'First number', type: 'number', value: 1, min: 0, max: 99999 }, { id: 'skip', label: 'Skip the first page', type: 'check' }],
  async run(f, o, step) {
    const d = await openPdf(f), pages = d.getPages().slice(o.skip ? 1 : 0), last = o.last ?? o.start + pages.length - 1;
    for (const [i, p] of pages.entries()) {
      const n = o.start + i, pic = await textPicture(d, { n: `${n}`, of: `${n} of ${last}`, page: `Page ${n}` }[o.style], 44, '#333', '500 {}px Geist, sans-serif');
      const [W, H] = seenSize(p), h = 15, w = pic.w * h / pic.h;
      stampPage(p, pic.img, { l: 36, c: (W - w) / 2, r: W - w - 36 }[o.where[1]], o.where[0] === 't' ? 20 : H - 20 - h, w, h);
      await step(i + 1, pages.length);
    }
    return [await savePdf(d, `${stem(f.name)}-numbered.pdf`)];
  } });

pdfTool({ id: 'pdf-details', name: 'PDF details', desc: 'Change or remove a PDF’s title and author.', icon: 'tags', words: 'metadata properties privacy', verb: 'Save details',
  opts: [{ id: 'how', label: 'Do what', choices: [['remove', 'Remove all details'], ['set', 'Set new details']] }, { id: 'title', label: 'Title', type: 'text', show: o => o.how === 'set' }, { id: 'author', label: 'Author', type: 'text', show: o => o.how === 'set' }, { id: 'subject', label: 'Subject', type: 'text', show: o => o.how === 'set' }],
  async run([f], o) {
    const d = await openPdf(f), N = PDFLib.PDFName;
    if (d.context.trailerInfo.Info) { d.context.delete(d.context.trailerInfo.Info); d.context.trailerInfo.Info = undefined; }
    const meta = d.catalog.get(N.of('Metadata')); if (meta) { d.context.delete(meta); d.catalog.delete(N.of('Metadata')); }
    if (o.how === 'set') { d.setTitle(o.title); d.setAuthor(o.author); d.setSubject(o.subject); }
    return [make(`${stem(f.name)}-details.pdf`, await d.save({ updateFieldAppearances: false }), o.how === 'set' ? 'New details saved' : 'Details removed')];
  } });

/* Draws small pages for the two visual tools. */
async function thumbs(file, width, each, password) {
  const pdf = await readPdf(file, password);
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n), c = await drawPage(page, width / page.getViewport({ scale: 1 }).width);
    if (each(c, n - 1) === false) break;
    page.cleanup(); await breathe();
  }
  pdf.destroy();
}
/* A drop area for tools that draw their own page. */
function startWith(root, first, { accept, title, onfile }) {
  const input = el('input', { type: 'file', id: 'picker', accept: accept.map(e => '.' + e).join(','), hidden: true, onchange: () => { if (input.files[0]) take([...input.files]); input.value = ''; } });
  const stage = el('div', { class: 'stage' });
  const drop = el('div', { class: 'drop' }, el('div', { class: 'fan n1' }, sheet(accept[0])), el('div', { class: 'say' }, el('h2', {}, title || 'Drop a file here'), el('p', {}, accept.map(e => e.toUpperCase()).join(', '))), button('Choose file', () => input.click(), { class: 'solid' }), input);
  async function take(files) {
    const f = files.find(f => accept.includes(extOf(f.name)));
    if (!f) return toast(`This tool takes ${accept.map(e => e.toUpperCase()).join(', ')}`);
    stage.replaceChildren(el('p', { class: 'status' }, 'Opening…'));
    try { await onfile(f, stage); } catch (e) { stage.replaceChildren(el('ul', { class: 'errors' }, el('li', {}, explain(e)))); }
  }
  root.append(drop, stage); root.addFiles = take;
  if (first) take(first);
}

pdfTool({ id: 'organise-pdf', name: 'Organise pages', desc: 'Reorder, rotate or delete pages by eye.', icon: 'square-stack', words: 'organize rotate delete reorder rearrange', accept: null, takes: ['pdf'],
  view(root, first) {
    let alive = true;
    startWith(root, first, { accept: ['pdf'], async onfile(f, stage) {
      const d = await openPdf(f), out = el('div', { class: 'results' });
      let pages = d.getPageIndices().map(n => ({ n, turn: 0, pic: el('div', { class: 'sheet' }) })), drag = null;
      const grid = el('ul', { class: 'pages' });
      const draw = () => grid.replaceChildren(...pages.map((p, i) => {
        const go = by => { pages.splice(i, 1); pages.splice(i + by, 0, p); draw(); };
        const li = el('li', { draggable: true }, p.pic, el('b', {}, `Page ${p.n + 1}`), el('div', {},
          iconButton('Move earlier', 'arrow-left', () => go(-1), { disabled: !i }), iconButton('Rotate', 'rotate-cw', () => { p.turn = (p.turn + 90) % 360; draw(); }),
          iconButton('Delete', 'trash-2', () => { pages.splice(i, 1); draw(); }), iconButton('Move later', 'arrow-right', () => go(1), { disabled: i === pages.length - 1 })));
        p.pic.style.setProperty('--turn', p.turn + 'deg');
        li.ondragstart = e => { drag = p; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); };
        li.ondragover = e => { if (drag) e.preventDefault(); };
        li.ondrop = e => { if (!drag) return; e.preventDefault(); const from = pages.indexOf(drag); pages.splice(from, 1); pages.splice(i, 0, drag); drag = null; draw(); };
        li.ondragend = () => { drag = null; };
        return li;
      }));
      const save = button('Save PDF', async () => {
        if (!pages.length) return toast('Every page is deleted. Keep at least one.');
        const r = await PDFLib.PDFDocument.create();
        (await r.copyPages(d, pages.map(p => p.n))).forEach((p, i) => { p.setRotation(PDFLib.degrees((p.getRotation().angle + pages[i].turn) % 360)); r.addPage(p); });
        const list = [await savePdf(r, `${stem(f.name)}-organised.pdf`, plural(pages.length, 'page'))];
        await saved.add(list, 'organise-pdf'); showResults(out, list); out.scrollIntoView({ block: 'nearest' });
      }, { class: 'solid' });
      stage.replaceChildren(el('div', { class: 'bar' }, el('span', {}, f.name), button('Rotate all', () => { for (const p of pages) p.turn = (p.turn + 90) % 360; draw(); }, {}, 'rotate-cw'), button('Reverse', () => { pages.reverse(); draw(); }, {}, 'shuffle'), button('Undo all', () => { for (const p of all) p.turn = 0; pages = [...all]; draw(); }, {}, 'rotate-ccw'), save), out, grid);
      const all = [...pages];
      draw();
      await thumbs(f, 200, (c, n) => { all[n].pic.append(c); return alive; });
    } });
    return () => { alive = false; };
  } });

pdfTool({ id: 'sign-pdf', name: 'Sign PDF', desc: 'Draw or type your signature and place it.', icon: 'pen-line', words: 'signature esign', accept: null, takes: ['pdf'],
  about: 'This adds a picture of your signature. It isn’t a certificate-based digital signature.',
  view(root, first) {
    startWith(root, first, { accept: ['pdf'], async onfile(f, stage) {
      const d = await openPdf(f), pdf = await readPdf(f), out = el('div', { class: 'results' });
      let ink = null, n = 0; const marks = [];
      const pad = el('canvas', { width: 900, height: 300, class: 'pad', aria: { label: 'Draw your signature here' } }), g = pad.getContext('2d');
      Object.assign(g, { lineWidth: 6, lineCap: 'round', lineJoin: 'round' });
      const typed = el('input', { id: 'typed', type: 'text', placeholder: 'Or type your name' }), colour = el('select', { id: 'ink' }, el('option', { value: '#10131a' }, 'Black'), el('option', { value: '#1740a8' }, 'Blue'));
      let at = null;
      const spot = e => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) * pad.width / r.width, (e.clientY - r.top) * pad.height / r.height]; };
      const keep = () => { // trims the empty space around the signature
        const px = g.getImageData(0, 0, pad.width, pad.height).data; let [x0, y0, x1, y1] = [pad.width, pad.height, 0, 0];
        for (let y = 0; y < pad.height; y++) for (let x = 0; x < pad.width; x++) if (px[(y * pad.width + x) * 4 + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        if (x1 <= x0) { ink = null; return; }
        ink = el('canvas', { width: x1 - x0 + 9, height: y1 - y0 + 9 }); ink.getContext('2d').drawImage(pad, 4 - x0, 4 - y0);
      };
      pad.onpointerdown = e => { pad.setPointerCapture(e.pointerId); at = spot(e); g.strokeStyle = colour.value; g.beginPath(); g.moveTo(...at); g.lineTo(at[0] + 0.1, at[1]); g.stroke(); };
      pad.onpointermove = e => { if (!at) return; const p = spot(e); g.beginPath(); g.moveTo(...at); g.lineTo(...p); g.stroke(); at = p; };
      pad.onpointerup = pad.onpointercancel = () => { at = null; keep(); };
      const wipe = () => g.clearRect(0, 0, pad.width, pad.height);
      typed.oninput = () => { wipe(); g.fillStyle = colour.value; let s = 150; do g.font = `italic ${s -= 6}px "Segoe Script","Brush Script MT","Snell Roundhand",cursive`; while (g.measureText(typed.value).width > 840 && s > 30); g.textBaseline = 'middle'; g.fillText(typed.value, 30, 150); keep(); };
      const wide = el('input', { type: 'range', id: 'wide', min: 5, max: 70, value: 28 });
      const paper = el('div', { class: 'paper' }), where = el('span', {});
      async function show() {
        const page = await pdf.getPage(n + 1), c = await drawPage(page, 1100 / page.getViewport({ scale: 1 }).width);
        paper.replaceChildren(c, ...marks.filter(m => m.n === n).map(m => { const i = el('img', { alt: 'Signature', src: m.url, style: `left:${m.x * 100}%;top:${m.y * 100}%;width:${m.w * 100}%` }); return i; }));
        where.textContent = `Page ${n + 1} of ${pdf.numPages}`; back.disabled = !n; next.disabled = n === pdf.numPages - 1; undo.disabled = !marks.length;
      }
      const back = iconButton('Previous page', 'arrow-left', () => { n--; show(); }), next = iconButton('Next page', 'arrow-right', () => { n++; show(); });
      const undo = button('Undo', () => { n = marks.pop().n; show(); }, {}, 'rotate-ccw');
      paper.onclick = e => {
        if (!ink) return toast('Draw or type your signature first');
        const r = paper.getBoundingClientRect(), w = wide.value / 100, h = w * ink.height / ink.width * r.width / r.height;
        marks.push({ n, url: ink.toDataURL('image/png'), w, h, x: Math.max(0, Math.min(1 - w, (e.clientX - r.left) / r.width - w / 2)), y: Math.max(0, Math.min(1 - h, (e.clientY - r.top) / r.height - h / 2)) }); show();
      };
      const save = button('Save signed PDF', async () => {
        if (!marks.length) return toast('Click the page to place your signature');
        const copy_ = await openPdf(f), pics = {};
        for (const m of marks) { const p = copy_.getPage(m.n), [W, H] = seenSize(p); pics[m.url] ||= await copy_.embedPng(m.url); stampPage(p, pics[m.url], m.x * W, m.y * H, m.w * W, m.h * H); }
        const list = [await savePdf(copy_, `${stem(f.name)}-signed.pdf`)]; await saved.add(list, 'sign-pdf'); showResults(out, list);
      }, { class: 'solid' });
      stage.replaceChildren(el('div', { class: 'split' }, el('div', {}, el('div', { class: 'bar' }, back, where, next, undo), paper),
        el('div', { class: 'side' }, el('h2', {}, 'Your signature'), pad, el('div', { class: 'bar' }, typed, colour, button('Clear', () => { wipe(); typed.value = ''; ink = null; })),
          el('label', { class: 'field range', htmlFor: 'wide' }, el('span', {}, 'Size on page'), wide), el('p', { class: 'status' }, 'Then click the page where it should go.'), save, out)));
      await show();
    } });
  } });
