'use strict';
/* Image tools, drawn with the browser's own canvas. */

const PICS = ['jpg', 'png', 'webp', 'gif', 'bmp', 'avif', 'svg', 'heic'];
const canvasBlob = (c, type, q) => new Promise((ok, bad) => c.toBlob(b => {
  if (!b) bad(new Problem('This image is too large for the browser to save.'));
  else if (type !== 'png' && b.type === 'image/png') bad(new Problem(`This browser can't save ${type.toUpperCase()} files.`));
  else ok(b);
}, MIME[type], q));

/* Loading through <img> turns phone photos the right way up. */
async function loadImage(src) {
  if (src.name && extOf(src.name) === 'heic') return loadHeic(src);
  const url = typeof src === 'string' ? src : URL.createObjectURL(src.type ? src : new Blob([src], { type: MIME[extOf(src.name)] }));
  const i = new Image();
  try { i.src = url; await i.decode(); } catch { throw new Problem(`${src.name || 'This image'} is damaged or a type this browser can't open.`); }
  finally { if (url !== src) setTimeout(() => URL.revokeObjectURL(url), 30000); }
  if (!i.naturalWidth) { i.width = i.height = 1024; }
  return i;
}
/* iPhone photos, which most browsers can't open. */
let heif;
async function loadHeic(f) {
  await need('heif');
  try {
    heif ||= await libheif();
    const [i] = new heif.HeifDecoder().decode(await bytes(f)), w = i.get_width(), h = i.get_height(), c = el('canvas', { width: w, height: h }), g = c.getContext('2d'), d = g.createImageData(w, h);
    await new Promise((ok, bad) => i.display(d, r => r ? ok() : bad(new Error('display'))));
    g.putImageData(d, 0, 0); return c;
  } catch (e) { console.warn(e); throw new Problem(`${f.name} is damaged or a kind of iPhone photo this app can't open.`); }
}
function paint(img, w = img.width, h = img.height, back) {
  const c = el('canvas', { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) }), g = c.getContext('2d');
  if (back) { g.fillStyle = back; g.fillRect(0, 0, c.width, c.height); }
  g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
async function moves(f) { // animated?
  const s = new TextDecoder('latin1').decode(await f.slice(0, 200000).arrayBuffer()), e = extOf(f.name);
  return e === 'webp' ? s.slice(0, 64).includes('ANIM') : e === 'png' ? s.slice(0, 400).includes('acTL') : e === 'gif' ? (s.match(/\x21\xf9\x04/g) || []).length > 1 : false;
}
const saveAs = f => ['jpg', 'png', 'webp'].includes(extOf(f.name)) ? extOf(f.name) : extOf(f.name) === 'heic' ? 'jpg' : 'png';
const SAVE = { id: 'type', label: 'Save as', choices: [['same', 'Same as original'], ['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']] };
/* What the file really is, whatever its name says. */
async function isReally(f, type) { const b = await bytes(f.slice(0, 12)), s = String.fromCharCode(...b); return type === 'jpg' ? s.startsWith('\xff\xd8') : type === 'png' ? s.startsWith('\x89PNG') : type === 'webp' ? s.startsWith('RIFF') && s.endsWith('WEBP') : false; }
const typeOf = (f, o) => o.type === 'same' ? saveAs(f) : o.type;
const STILL = 'Only the first frame of the animation was kept';

/* Stronger JPG and PNG compression than browsers have, in the background so the page stays usable. */
const squeezer = { worker: null, jobs: new Map(), next: 0, timer: 0 };
async function squeeze(job, move) {
  await need('squeeze'); const s = squeezer; clearTimeout(s.timer);
  if (!s.worker) {
    const url = URL.createObjectURL(new Blob([SQUEEZE], { type: 'text/javascript' })), end = () => { s.worker?.terminate(); s.worker = null; for (const j of s.jobs.values()) j.bad(new Error('Compressor stopped')); s.jobs.clear(); };
    s.worker = new Worker(url); s.end = end; s.worker.onerror = e => { e.preventDefault(); end(); };
    s.worker.onmessage = ({ data }) => { const j = s.jobs.get(data.id); s.jobs.delete(data.id); URL.revokeObjectURL(url); if (!s.jobs.size) s.timer = setTimeout(end, 15000); data.error ? j?.bad(new Error(data.error)) : j?.ok(data.out); };
  }
  return new Promise((ok, bad) => { const id = ++s.next; s.jobs.set(id, { ok, bad }); s.worker.postMessage({ ...job, id }, move); });
}
const MOZ = { baseline: false, arithmetic: false, progressive: true, optimize_coding: true, smoothing: 0, color_space: 3, quant_table: 3, trellis_multipass: false, trellis_opt_zero: false, trellis_opt_table: false, trellis_loops: 1, auto_subsample: true, chroma_subsample: 2, separate_chroma_quality: false, chroma_quality: 75 };
async function mozJpg(c, q) {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  return new Blob([await squeeze({ kind: 'jpg', data: d, w: c.width, h: c.height, o: { ...MOZ, quality: q } }, [d.buffer])], { type: MIME.jpg });
}
/* The browser's own JPG is best for fresh photos; MozJPEG is best for ones squeezed before. */
async function tighter(c, q) { try { if (c.width * c.height < 4e7) return await mozJpg(c, Math.round(q + (95 - q) * 0.3)); } catch (e) { console.warn(e); } return canvasBlob(c, 'jpg', q / 100); }
/* PNG with fewer colours; quality 100 keeps them all. */
async function encodeImage(c, type, q, quick) {
  const dots = c.width * c.height;
  if (type !== 'png') return canvasBlob(c, type, q / 100);
  if (!quick && dots < 2e7) { const b = await encodeImage(c, type, q, true); try { const s = await bytes(b), t = await squeeze({ kind: 'png', data: s, level: dots > 6e6 ? 1 : 2 }, [s.buffer]); return t.length < b.size ? new Blob([t], { type: MIME.png }) : b; } catch (e) { console.warn(e); return b; } }
  if (q >= 100) return canvasBlob(c, 'png');
  await need('upng');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  return new Blob([UPNG.encode([d.data.buffer], c.width, c.height, Math.max(8, Math.min(256, Math.round(q * 3.2))))], { type: 'image/png' });
}
/* How many dots to an inch, written into the file so it prints at the right size. */
async function withDpi(blob, type, dpi) {
  const b = await bytes(blob);
  if (type === 'jpg' && b[2] === 0xff && b[3] === 0xe0) { b[13] = 1; b[14] = b[16] = dpi >> 8; b[15] = b[17] = dpi & 255; return new Blob([b], { type: MIME.jpg }); }
  if (type === 'png') {
    const c = new Uint8Array(21), v = new DataView(c.buffer), m = Math.round(dpi / 0.0254); v.setUint32(0, 9); c.set([112, 72, 89, 115], 4); v.setUint32(8, m); v.setUint32(12, m); c[16] = 1;
    let crc = -1; for (const x of c.subarray(4, 17)) { crc ^= x; for (let i = 0; i < 8; i++) crc = crc >>> 1 ^ (crc & 1 ? 0xedb88320 : 0); } v.setUint32(17, ~crc >>> 0);
    return new Blob([b.subarray(0, 33), c, b.subarray(33)], { type: MIME.png });
  }
  return blob;
}
/* Some forms refuse files that are too small. A JPG can carry blank filler that programs skip. */
async function padded(blob, want) {
  const b = await bytes(blob), out = [b.subarray(0, 2)]; let need_ = want - b.length;
  while (need_ > 0) { const n = Math.min(65533, Math.max(0, need_ - 4)), c = new Uint8Array(n + 4); c.set([0xff, 0xfe, (n + 2) >> 8, (n + 2) & 255]); out.push(c); need_ -= n + 4; }
  return new Blob([...out, b.subarray(2)], { type: MIME.jpg });
}
/* The best quality at or under `limit` bytes. Null when even the lowest is too large. */
async function bestUnder(c, type, limit, top, low = 30) {
  let lo = low, hi = type === 'png' ? 80 : top, best = null, last;
  if (type === 'png') { const whole = await encodeImage(c, type, 100); if (whole.size <= limit) return { b: whole, last: whole }; }
  while (lo <= hi) { const q = (lo + hi) >> 1; last = await encodeImage(c, type, q, true); if (last.size <= limit) { best = last; lo = q + 1; } else hi = q - 1; if (type === 'png' && !best && last.size > limit * 3) break; await breathe(); }
  if (type === 'jpg' && lo < 74 && c.width * c.height < 4e7 && (best || last.size < limit * 1.3)) { // the stronger compressor fits a better picture into the same bytes
    let a = low, z = top + 5; while (a <= z) { const q = (a + z) >> 1; let b; try { b = await mozJpg(c, q); } catch (e) { console.warn(e); break; } if (b.size <= limit) { best = b; a = q + 1; if (b.size > limit * 0.97) break; } else z = q - 1; }
  } else if (type === 'png' && best) { try { const s = await bytes(best), t = await squeeze({ kind: 'png', data: s, level: 2 }, [s.buffer]); if (t.length < best.size) best = new Blob([t], { type: MIME.png }); } catch (e) { console.warn(e); } }
  return { b: best, last };
}
const seeThrough = c => { const s = paint(c, Math.min(300, c.width), Math.min(300, c.height)), d = s.getContext('2d').getImageData(0, 0, s.width, s.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true; return false; };
const LEVELS = { high: { q: 88, aim: 0.92, low: 78, by: 5 }, mid: { q: 75, aim: 0.68, by: 14 }, low: { q: 50, aim: 0.45, low: 8 } };

async function reduce(f, o) {
  if (await moves(f)) throw new Problem('Animated images can’t be reduced without losing the animation.');
  if (o.type === 'best') { // try them all and keep the smallest
    const i = await loadImage(f), clear = !['jpg', 'heic'].includes(extOf(f.name)) && seeThrough(i), all = [];
    for (const type of clear ? ['webp', 'png'] : ['webp', 'jpg', ...(extOf(f.name) === 'png' ? ['png'] : [])]) all.push((await reduce(f, { ...o, type }))[0]);
    const r = all.sort((a, b) => a.blob.size - b.blob.size)[0]; r.note += ` · ${extOf(r.name).toUpperCase()} was smallest`; return [r];
  }
  const type = typeOf(f, o), img = await loadImage(f), side = o.side === 'own' ? o.px : +o.side, k = side ? Math.min(1, side / Math.max(img.width, img.height)) : 1;
  const same = k === 1 && await isReally(f, type), back = type === 'jpg' ? '#fff' : null, notes = [];
  let c = paint(img, img.width * k, img.height * k, back), b;
  const fit = o.level === 'limit' || o.level === 'part', limit = o.level === 'part' ? f.size * o.part / 100 : o.kb * 1000, least = o.level === 'limit' && o.least > 0 ? o.least * 1000 : 0;
  if (least >= limit) throw new Problem('“At least” has to be smaller than the limit.');
  if (!fit) {
    const l = LEVELS[o.level]; b = await encodeImage(c, type, l ? (o.level === 'high' && type === 'png' ? 100 : l.q) : o.q);
    // already squeezed before? go further until there is a real difference
    if (l && type === extOf(f.name)) for (let by = l.by || 12, q = l.q - by; q >= (l.low || 26) && b.size > f.size * l.aim * k * k; q -= by) { const n = type === 'jpg' ? await tighter(c, q) : await encodeImage(c, type, q); if (n.size < b.size) b = n; await breathe(); }
  } else if (same && f.size <= limit && f.size >= least) b = f;
  else {
    const w0 = c.width;
    for (let pass = 0; pass < 9; pass++) {
      const r = await bestUnder(c, type, limit, least ? 100 : 92, 40); b = r.b || r.last;
      if (r.b || Math.max(c.width, c.height) <= 64) break;
      const s = Math.max(0.35, Math.min(0.88, Math.sqrt(limit / r.last.size))); c = paint(img, c.width * s, c.height * s, back); await breathe();
    }
    if (b.size > limit) notes.push('As small as it can go'); else if (c.width !== w0) notes.push(`Resized to ${c.width} × ${c.height} to fit`);
    if (b.size < least) { if (type === 'jpg') { b = await padded(b, Math.round((least + Math.min(limit, least * 1.1)) / 2)); notes.push('Blank filler added to reach your minimum'); } else notes.push('Smaller than your minimum. Save as JPG to reach it'); }
  }
  if (same && b !== f && b.size >= f.size && f.size >= least) b = f;
  if (b === f) notes.push(fit ? 'Already under the limit, so it was left as it is' : 'Already as small as this quality gets, so it was left as it is');
  else if (k < 1 && !notes.some(n => n.startsWith('Resized'))) notes.push(`${c.width} × ${c.height}`);
  const less = Math.round((1 - b.size / f.size) * 100);
  return [{ before: f, ...make(`${stem(f.name)}-small.${type}`, new Blob([b], { type: MIME[type] }), [less > 0 ? `${less}% smaller than ${size(f.size)}` : '', ...notes].filter(Boolean).join(' · ')) }];
}

const picTool = t => tool({ cat: 'images', accept: PICS, each: true, ...t });
picTool({ id: 'reduce-image', name: 'Reduce image size', desc: 'Make photos smaller, or fit them under a KB limit.', icon: 'minimize-2', words: 'compress kb smaller', accept: ['jpg', 'png', 'webp', 'heic'], verb: 'Reduce', run: reduce,
  opts: [{ id: 'level', label: 'How much', value: 'mid', choices: [['high', 'Light (looks the same)'], ['mid', 'Balanced (best for most)'], ['low', 'Strong (smallest file)'], ['own', 'My own quality'], ['part', 'By percentage'], ['limit', 'To a size in KB']] },
    { id: 'q', label: 'Quality', type: 'range', min: 5, max: 100, value: 70, unit: '%', show: o => o.level === 'own' }, { id: 'part', label: 'Shrink the file to', type: 'range', min: 5, max: 95, value: 50, step: 5, unit: '% of its size', show: o => o.level === 'part' },
    { id: 'kb', label: 'No larger than (KB)', type: 'number', value: 200, min: 5, max: 50000, show: o => o.level === 'limit' }, { id: 'least', label: 'At least (KB), 0 if it doesn’t matter', type: 'number', value: 0, min: 0, max: 50000, show: o => o.level === 'limit' },
    { id: 'side', label: 'Longest side', choices: [['0', 'Keep the size'], ['3840', '3840 px (4K)'], ['2560', '2560 px'], ['1920', '1920 px (Full HD)'], ['1280', '1280 px'], ['800', '800 px'], ['own', 'My own']] }, { id: 'px', label: 'Longest side in px', type: 'number', value: 1600, min: 16, max: 16000, show: o => o.side === 'own' },
    { id: 'type', label: 'Save as', choices: [['same', 'Same as original'], ['jpg', 'JPG'], ['webp', 'WebP (smaller)'], ['png', 'PNG'], ['best', 'Smallest (tries each)']] }] });
picTool({ id: 'convert-image', name: 'Convert images', desc: 'Change between JPG, PNG, WebP, iPhone HEIC and more.', icon: 'refresh-cw', words: 'format svg avif bmp gif heic iphone',
  opts: [{ id: 'type', label: 'Convert to', choices: [['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']] }, { id: 'q', label: 'Quality', type: 'range', min: 30, max: 100, value: 90, unit: '%', show: o => o.type !== 'png' }],
  async run(f, o) { const still = await moves(f), i = await loadImage(f); return [make(`${stem(f.name)}.${o.type}`, await canvasBlob(paint(i, i.width, i.height, o.type === 'jpg' ? '#fff' : null), o.type, o.q / 100), still ? STILL : '')]; } });
picTool({ id: 'image-to-pdf', name: 'Images to PDF', desc: 'Put photos or scans into one PDF.', icon: 'file-text', words: 'jpg png scan', each: false, multi: true, order: true, verb: 'Make PDF',
  opts: [{ id: 'page', label: 'Page size', choices: [['a4', 'A4'], ['letter', 'US Letter'], ['fit', 'Same as the image']] }, { id: 'gap', label: 'Margin', value: '24', choices: [['0', 'None'], ['24', 'Small'], ['54', 'Large']], show: o => o.page !== 'fit' }],
  async run(files, o, step) {
    await need('pdflib');
    const d = await PDFLib.PDFDocument.create();
    for (const [n, f] of files.entries()) {
      const img = await loadImage(f), c = paint(img, img.width, img.height, extOf(f.name) === 'png' ? null : '#fff');
      const pic = ['jpg', 'heic'].includes(extOf(f.name)) ? await d.embedJpg(await bytes(await canvasBlob(c, 'jpg', 0.92))) : await d.embedPng(await bytes(await canvasBlob(c, 'png')));
      let [W, H] = o.page === 'a4' ? [595.28, 841.89] : o.page === 'letter' ? [612, 792] : [c.width * 0.75, c.height * 0.75], m = o.page === 'fit' ? 0 : +o.gap;
      if (o.page !== 'fit' && c.width > c.height) [W, H] = [H, W];
      const k = Math.min((W - 2 * m) / c.width, (H - 2 * m) / c.height), w = c.width * k, h = c.height * k;
      d.addPage([W, H]).drawImage(pic, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h });
      await step(n + 1, files.length);
    }
    return [await savePdf(d, files.length === 1 ? `${stem(files[0].name)}.pdf` : 'images.pdf', plural(files.length, 'page'))];
  } });
/* The size a picture will have, in dots. */
const PER_INCH = { cm: 2.54, mm: 25.4, in: 1 };
function newSize(i, o) {
  const turned = o.turn === '90' || o.turn === '270', W = turned ? i.height : i.width, H = turned ? i.width : i.height, real = o.unit !== 'px', dots = v => Math.max(1, Math.round(v / PER_INCH[o.unit] * o.dpi));
  if (o.how === 'exact') return real ? [dots(o.pw), dots(o.ph)] : [o.w, o.h];
  let k = o.how === 'percent' ? o.p / 100 : o.how === 'mp' ? Math.sqrt(o.mp * 1e6 / (W * H)) : o.how === 'width' ? (real ? dots(o.pw) : o.w) / W : o.how === 'height' ? (real ? dots(o.ph) : o.h) / H : (real ? dots(o.pw) : o.w) / Math.max(W, H);
  if (!o.grow) k = Math.min(1, k); return [Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k))];
}
const inUnits = o => ['width', 'height', 'side', 'exact'].includes(o.how);
picTool({ id: 'resize-image', name: 'Resize images', desc: 'Change the size in pixels, cm or inches, for forms, prints and posts.', icon: 'scaling', words: 'dimensions pixels scale passport instagram cm mm inch dpi signature crop kb megapixel wallpaper print', verb: 'Resize',
  opts: [{ id: 'how', label: 'Resize by', choices: [['width', 'Width'], ['height', 'Height'], ['side', 'Longest side'], ['percent', 'Percentage'], ['mp', 'Megapixels'], ['exact', 'Exact size']] }, { id: 'unit', label: 'Measured in', choices: [['px', 'Pixels'], ['cm', 'cm'], ['mm', 'mm'], ['in', 'Inches']], show: inUnits },
    { id: 'w', label: 'Width or longest side in px', type: 'number', value: 1200, min: 1, max: 16000, show: o => o.unit === 'px' && ['width', 'side', 'exact'].includes(o.how) }, { id: 'h', label: 'Height in px', type: 'number', value: 800, min: 1, max: 16000, show: o => o.unit === 'px' && ['height', 'exact'].includes(o.how) },
    { id: 'pw', label: 'Width or longest side', type: 'number', value: 3.5, min: 0.1, max: 2000, step: 'any', show: o => o.unit !== 'px' && ['width', 'side', 'exact'].includes(o.how) }, { id: 'ph', label: 'Height', type: 'number', value: 4.5, min: 0.1, max: 2000, step: 'any', show: o => o.unit !== 'px' && ['height', 'exact'].includes(o.how) },
    { id: 'dpi', label: 'Print sharpness', value: '300', choices: [['96', 'Screen (96 dpi)'], ['150', 'Draft (150 dpi)'], ['200', 'Good (200 dpi)'], ['300', 'Photo (300 dpi)'], ['600', 'Finest (600 dpi)']], show: o => inUnits(o) && o.unit !== 'px' },
    { id: 'p', label: 'Percent', type: 'number', value: 50, min: 1, max: 400, show: o => o.how === 'percent' }, { id: 'mp', label: 'Megapixels', type: 'number', value: 2, min: 0.01, max: 100, step: 'any', show: o => o.how === 'mp' },
    { id: 'fit', label: 'If the shape differs', choices: [['cover', 'Crop to fill'], ['contain', 'Add a border'], ['stretch', 'Stretch']], show: o => o.how === 'exact' },
    { id: 'keep', label: 'When cropping, keep', value: 'c', choices: [['c', 'Middle'], ['t', 'Top'], ['b', 'Bottom'], ['l', 'Left'], ['r', 'Right']], show: o => o.how === 'exact' && o.fit === 'cover' },
    { id: 'edge', label: 'Border', choices: [['colour', 'A colour'], ['blur', 'Blurred photo'], ['clear', 'See-through']], show: o => o.how === 'exact' && o.fit === 'contain' }, { id: 'back', label: 'Border colour', type: 'color', value: '#ffffff', show: o => o.how === 'exact' && o.fit === 'contain' && o.edge === 'colour' },
    { id: 'grow', label: 'Enlarge pictures that are smaller', type: 'check', value: true, show: o => o.how !== 'exact' },
    { id: 'turn', label: 'Turn', choices: [['0', 'No'], ['90', 'Right'], ['180', 'Upside down'], ['270', 'Left']] }, SAVE,
    { id: 'cap', label: 'File size', choices: [['any', 'Doesn’t matter'], ['kb', 'Keep within a limit']] }, { id: 'kb', label: 'No larger than (KB)', type: 'number', value: 100, min: 1, max: 50000, show: o => o.cap === 'kb' }, { id: 'least', label: 'At least (KB), 0 if it doesn’t matter', type: 'number', value: 0, min: 0, max: 50000, show: o => o.cap === 'kb' },
    { id: 'q', label: 'Quality', type: 'range', min: 20, max: 100, value: 92, unit: '%', show: o => o.cap !== 'kb' && o.type !== 'png' }],
  async run(f, o) {
    let i = await loadImage(f); const t = typeOf(f, o), [w, h] = newSize(i, o), notes = [], size_ = o.how === 'exact';
    if (w > 16000 || h > 16000 || w * h > 1.2e8) throw new Problem(`That would be ${w.toLocaleString()} × ${h.toLocaleString()} pixels, which is too large to make. Choose a smaller size.`);
    if (o.cap === 'kb' && o.least >= o.kb) throw new Problem('“At least” has to be smaller than the limit.');
    if (+o.turn) { const side = +o.turn % 180, c = el('canvas', { width: side ? i.height : i.width, height: side ? i.width : i.height }), g = c.getContext('2d'); g.translate(c.width / 2, c.height / 2); g.rotate(o.turn * Math.PI / 180); g.drawImage(i, -i.width / 2, -i.height / 2, i.width, i.height); i = c; }
    if (w === i.width && h === i.height && !+o.turn && await isReally(f, t) && (o.cap !== 'kb' || f.size <= o.kb * 1000 && f.size >= o.least * 1000) && !(inUnits(o) && o.unit !== 'px') && !await moves(f)) return [make(f.name, new Blob([f], { type: MIME[t] }), `${w} × ${h} · Already this size, so it was left as it is`)];
    const back = t === 'jpg' ? '#fff' : null; let c;
    if (!size_ || o.fit === 'stretch') c = paint(i, w, h, back);
    else {
      c = el('canvas', { width: w, height: h }); const g = c.getContext('2d'), k = Math[o.fit === 'cover' ? 'max' : 'min'](w / i.width, h / i.height), iw = i.width * k, ih = i.height * k, border = o.fit === 'contain'; g.imageSmoothingQuality = 'high';
      if (border && o.edge === 'blur') { const z = Math.max(w / i.width, h / i.height) * 1.12, tiny = paint(i, Math.max(8, i.width * z / 12), Math.max(8, i.height * z / 12), back); g.filter = `blur(${Math.max(4, Math.max(w, h) / 45)}px) brightness(.85)`; g.drawImage(tiny, (w - i.width * z) / 2, (h - i.height * z) / 2, i.width * z, i.height * z); g.filter = 'none'; }
      else if (border && o.edge === 'colour') { g.fillStyle = o.back; g.fillRect(0, 0, w, h); } else if (back) { g.fillStyle = back; g.fillRect(0, 0, w, h); if (border) notes.push('JPG can’t be see-through, so the border is white'); }
      const at = border ? 'c' : o.keep; g.drawImage(i, at === 'l' ? 0 : at === 'r' ? w - iw : (w - iw) / 2, at === 't' ? 0 : at === 'b' ? h - ih : (h - ih) / 2, iw, ih);
      if (k > 1.6) notes.push('Enlarged a lot, so it may look soft');
    }
    let b;
    if (o.cap === 'kb') {
      const top = o.kb * 1000 - 30, r = await bestUnder(c, t, top, 100, 8); b = r.b || r.last; if (!r.b) notes.push(`Couldn’t get under ${o.kb} KB at this size${t === 'png' ? '. Try JPG' : ''}`);
      if (b.size < o.least * 1000) { if (t === 'jpg') { b = await padded(b, Math.round((o.least * 1000 + Math.min(top, o.least * 1100)) / 2)); notes.push('Blank filler added to reach your minimum'); } else notes.push('Smaller than your minimum. Save as JPG to reach it'); }
    } else b = await encodeImage(c, t, t === 'png' ? 100 : o.q);
    const real = inUnits(o) && o.unit !== 'px'; if (real) { b = await withDpi(b, t, +o.dpi); notes.unshift(t === 'webp' ? 'WebP can’t store a print size' : `Prints at ${+(w / o.dpi * PER_INCH[o.unit]).toFixed(2)} × ${+(h / o.dpi * PER_INCH[o.unit]).toFixed(2)} ${o.unit === 'in' ? 'inches' : o.unit}`); }
    return [make(`${stem(f.name)}-${w}x${h}.${t}`, b, [`${w} × ${h}`, ...notes].join(' · '))];
  } });
picTool({ id: 'join-image', name: 'Join images', desc: 'Put several pictures into one, side by side or stacked.', icon: 'layers', words: 'combine merge collage stitch screenshot', each: false, multi: true, order: true, min: 2, verb: 'Join',
  opts: [{ id: 'way', label: 'Arrange', choices: [['down', 'One under another'], ['across', 'Side by side'], ['grid', 'Grid']] }, { id: 'gap', label: 'Space between', type: 'range', min: 0, max: 100, value: 0, unit: ' px' }, { id: 'back', label: 'Background', type: 'color', value: '#ffffff' }, { id: 'type', label: 'Save as', choices: [['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']] }],
  async run(files, o, step) {
    const pics = [];
    for (const [i, f] of files.entries()) { pics.push(await loadImage(f)); await step(i + 1, files.length + 1); }
    const cols = o.way === 'down' ? 1 : o.way === 'across' ? pics.length : Math.ceil(Math.sqrt(pics.length)), g = o.gap, rows = [];
    for (let i = 0; i < pics.length; i += cols) rows.push(pics.slice(i, i + cols));
    let side = o.way === 'across' ? Math.min(4000, Math.max(...pics.map(p => p.height))) : Math.min(4000, Math.max(...pics.map(p => p.width))), places, W, H;
    for (;;) { // every row is as wide as the rest; shrink until a browser can draw it
      places = []; let y = 0;
      if (o.way === 'across') { let x = 0; for (const p of pics) { const w = p.width * side / p.height; places.push([p, x, 0, w, side]); x += w + g; } W = x - g; H = side; }
      else { W = side; for (const r of rows) { const h = (W - g * (r.length - 1)) / r.reduce((n, p) => n + p.width / p.height, 0); const tall = r.length < cols ? Math.min(h, W / cols) : h; let x = 0; for (const p of r) { const w = tall * p.width / p.height; places.push([p, x, y, w, tall]); x += w + g; } y += tall + g; } H = y - g; }
      if (W <= 16000 && H <= 16000 && W * H <= 1.2e8) break;
      side *= 0.8;
    }
    const c = el('canvas', { width: Math.round(W), height: Math.round(H) }), d = c.getContext('2d');
    d.fillStyle = o.back; d.fillRect(0, 0, c.width, c.height); d.imageSmoothingQuality = 'high';
    for (const [p, x, y, w, h] of places) d.drawImage(p, Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    return [make(`joined.${o.type}`, await canvasBlob(c, o.type, 0.92), `${c.width} × ${c.height}`)];
  } });
picTool({ id: 'watermark-image', name: 'Watermark images', desc: 'Put your name or a notice on your photos.', icon: 'stamp', words: 'copyright text', verb: 'Add watermark',
  opts: [{ id: 'text', label: 'Text', type: 'text', value: '© Your name' }, { id: 'where', label: 'Position', choices: [['br', 'Bottom right'], ['bl', 'Bottom left'], ['c', 'Centre'], ['tile', 'Repeated all over']] }, { id: 'colour', label: 'Colour', type: 'color', value: '#ffffff' }, { id: 'scale', label: 'Size', type: 'range', min: 2, max: 20, value: 5, unit: '%' }, { id: 'fade', label: 'Strength', type: 'range', min: 10, max: 100, value: 70, unit: '%' }],
  async run(f, o) {
    if (!o.text.trim()) throw new Problem('Type the watermark text first.');
    const i = await loadImage(f), t = saveAs(f), c = paint(i, i.width, i.height, t === 'jpg' ? '#fff' : null), g = c.getContext('2d'), s = Math.max(8, Math.max(c.width, c.height) * o.scale / 100), m = s * 0.7;
    g.font = `700 ${s}px Geist, sans-serif`; g.fillStyle = o.colour; g.globalAlpha = o.fade / 100; g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = s * 0.12;
    if (o.where === 'tile') { const w = g.measureText(o.text).width + s * 2; g.translate(c.width / 2, c.height / 2); g.rotate(-Math.PI / 6); const r = Math.hypot(c.width, c.height); for (let y = -r, n = 0; y < r; y += s * 3, n++) for (let x = -r - (n % 2) * w / 2; x < r; x += w) g.fillText(o.text, x, y); }
    else { g.textAlign = { br: 'right', bl: 'left', c: 'center' }[o.where]; g.textBaseline = o.where === 'c' ? 'middle' : 'bottom'; g.fillText(o.text, { br: c.width - m, bl: m, c: c.width / 2 }[o.where], o.where === 'c' ? c.height / 2 : c.height - m, c.width - 2 * m); }
    return [make(`${stem(f.name)}-watermarked.${t}`, await canvasBlob(c, t, 0.93))];
  } });
picTool({ id: 'clean-image', name: 'Remove photo details', desc: 'Strip location, camera and date from photos.', icon: 'shield-check', words: 'exif metadata gps privacy', accept: ['jpg', 'png', 'webp'], verb: 'Remove details',
  async run(f) { if (await moves(f)) throw new Problem('Animated images aren’t supported here.'); const i = await loadImage(f), t = saveAs(f); return [make(`${stem(f.name)}-clean.${t}`, await canvasBlob(paint(i), t, 0.95), 'Location, camera and date removed')]; } });
/* One square icon. */
function iconAt(i, s, o) {
  const c = el('canvas', { width: s, height: s }), g = c.getContext('2d'), room = s * (1 - o.pad / 50), k = Math[o.fit === 'fill' ? 'max' : 'min'](room / i.width, room / i.height), w = i.width * k, h = i.height * k;
  g.imageSmoothingQuality = 'high'; g.beginPath(); g.roundRect(0, 0, s, s, s * o.round / 100); g.clip();
  if (o.solid) { g.fillStyle = o.back; g.fillRect(0, 0, s, s); }
  if (o.fit === 'fill') { g.beginPath(); g.rect((s - room) / 2, (s - room) / 2, room, room); g.clip(); }
  g.drawImage(i, (s - w) / 2, (s - h) / 2, w, h); return c;
}
picTool({ id: 'favicon', name: 'Icon maker', desc: 'Turn a picture into a website icon (.ico and PNGs).', icon: 'globe', words: 'favicon ico app icon', each: false, verb: 'Make icons',
  opts: [{ id: 'fit', label: 'Picture', choices: [['whole', 'Show all of it'], ['fill', 'Fill the square']] }, { id: 'solid', label: 'Add a background', type: 'check' }, { id: 'back', label: 'Background', type: 'color', value: '#2152dc', show: o => o.solid }, { id: 'pad', label: 'Space around it', type: 'range', min: 0, max: 30, value: 0, unit: '%' }, { id: 'round', label: 'Round corners', type: 'range', min: 0, max: 50, value: 0, unit: '%' }],
  about: 'You get favicon.ico for browser tabs, and 180, 192 and 512 px icons for phones and apps.',
  async run([f], o) {
    const i = await loadImage(f), square = s => canvasBlob(iconAt(i, s, o), 'png');
    const sizes = [16, 32, 48], parts = await Promise.all(sizes.map(async s => bytes(await square(s)))), h = new DataView(new ArrayBuffer(6 + 16 * sizes.length));
    h.setUint16(2, 1, true); h.setUint16(4, sizes.length, true); let at = h.byteLength;
    sizes.forEach((s, n) => { const o = 6 + n * 16; h.setUint8(o, s); h.setUint8(o + 1, s); h.setUint16(o + 4, 1, true); h.setUint16(o + 6, 32, true); h.setUint32(o + 8, parts[n].length, true); h.setUint32(o + 12, at, true); at += parts[n].length; });
    return [make('favicon.ico', new Blob([h.buffer, ...parts], { type: MIME.ico })), ...await Promise.all([180, 192, 512].map(async s => make(`icon-${s}.png`, await square(s))))];
  } });

/* ---------- editor: adjust, turn and crop on one canvas ---------- */
picTool({ id: 'photo-editor', name: 'Photo editor', desc: 'Crop, turn, and adjust light and colour.', icon: 'sliders-horizontal', words: 'crop rotate flip brightness contrast filter black white', accept: null, each: false, takes: PICS,
  view(root, first) {
    let tidy;
    startWith(root, first, { accept: PICS, async onfile(f, stage) {
      tidy?.();
      const img = await loadImage(f), S = { bright: 100, contrast: 100, colour: 100, warm: 0, blur: 0, grey: 0 };
      let turn = 0, flipX = 1, flipY = 1, crop = null, drag = null, ratio = 0;
      const view = el('canvas', { aria: { label: 'Photo. Drag on it to crop.' } }), hold = el('div', { class: 'photo' }, view), out = el('div', { class: 'results' }), info = el('span', {});
      const filter = k => `brightness(${S.bright}%) contrast(${S.contrast}%) saturate(${S.colour}%) sepia(${S.warm}%) grayscale(${S.grey}%) blur(${S.blur * k}px)`;
      const dims = () => turn % 180 ? [img.height, img.width] : [img.width, img.height];
      function render(k) { const [W, H] = dims(), c = el('canvas', { width: Math.max(1, Math.round(W * k)), height: Math.max(1, Math.round(H * k)) }), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.filter = filter(Math.max(W, H) * k / 1000); g.translate(c.width / 2, c.height / 2); g.scale(flipX, flipY); g.rotate(turn * Math.PI / 180); g.drawImage(img, -img.width * k / 2, -img.height * k / 2, img.width * k, img.height * k); return c; }
      let queued = false;
      const draw = () => { if (queued) return; queued = true; requestAnimationFrame(() => {
        queued = false; const [W, H] = dims(), c = render(Math.min(1, 1200 / Math.max(W, H))), g = view.getContext('2d'); view.width = c.width; view.height = c.height; g.drawImage(c, 0, 0);
        if (crop) { const [x, y, w, h] = [crop.x * view.width, crop.y * view.height, crop.w * view.width, crop.h * view.height]; g.fillStyle = 'rgba(0,0,0,.6)'; g.beginPath(); g.rect(0, 0, view.width, view.height); g.rect(x, y, w, h); g.fill('evenodd'); g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(x, y, w, h); g.globalAlpha = .4; g.lineWidth = 1; for (const t of [1 / 3, 2 / 3]) { g.strokeRect(x + w * t, y, 0, h); g.strokeRect(x, y + h * t, w, 0); } g.globalAlpha = 1; }
        info.textContent = `${Math.max(1, Math.round(W * (crop?.w ?? 1)))} × ${Math.max(1, Math.round(H * (crop?.h ?? 1)))} px`; clear.disabled = !crop;
      }); };
      const spot = e => { const r = view.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]; };
      view.onpointerdown = e => { view.setPointerCapture(e.pointerId); const [x, y] = spot(e); drag = crop && x > crop.x && x < crop.x + crop.w && y > crop.y && y < crop.y + crop.h ? { move: true, dx: x - crop.x, dy: y - crop.y } : { x, y }; };
      view.onpointermove = e => {
        if (!drag) return; const [x, y] = spot(e), [W, H] = dims();
        if (drag.move) { crop.x = Math.max(0, Math.min(1 - crop.w, x - drag.dx)); crop.y = Math.max(0, Math.min(1 - crop.h, y - drag.dy)); }
        else {
          let w = Math.abs(x - drag.x), h = Math.abs(y - drag.y); const roomX = x < drag.x ? drag.x : 1 - drag.x, roomY = y < drag.y ? drag.y : 1 - drag.y;
          if (ratio) { h = w * W / ratio / H; if (h > roomY) { h = roomY; w = h * H * ratio / W; } if (w > roomX) { w = roomX; h = w * W / ratio / H; } }
          crop = w * W < 4 || h * H < 4 ? null : { x: x < drag.x ? drag.x - w : drag.x, y: y < drag.y ? drag.y - h : drag.y, w, h };
        }
        draw();
      };
      view.onpointerup = view.onpointercancel = () => { drag = null; };
      const slide = (id, label, min, max) => { const i = el('input', { type: 'range', id: `s-${id}`, min, max, value: S[id], oninput: () => { S[id] = +i.value; draw(); } }); return el('label', { class: 'field range', htmlFor: `s-${id}` }, el('span', {}, label), i); };
      const sliders = () => [slide('bright', 'Brightness', 20, 200), slide('contrast', 'Contrast', 20, 200), slide('colour', 'Colour', 0, 250), slide('warm', 'Warmth', 0, 80), slide('grey', 'Black and white', 0, 100), slide('blur', 'Blur', 0, 12)];
      const holder = el('div', { class: 'options' }, sliders());
      const clear = button('Clear crop', () => { crop = null; draw(); });
      const shape = el('select', { id: 'shape', onchange: () => { ratio = +shape.value; if (ratio) { const [W, H] = dims(); let w = 0.8, h = w * W / ratio / H; if (h > 0.8) { h = 0.8; w = h * H * ratio / W; } crop = { x: (1 - w) / 2, y: (1 - h) / 2, w, h }; } draw(); } }, [[0, 'Any shape'], [1, 'Square'], [4 / 3, '4:3'], [3 / 4, '3:4'], [16 / 9, '16:9'], [9 / 16, '9:16'], [35 / 45, 'Passport 35×45']].map(([v, t]) => el('option', { value: v }, t)));
      const type = el('select', { id: 'pic-type' }, [['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']].map(([v, t]) => el('option', { value: v }, t))); type.value = saveAs(f);
      const spin = by => { turn = (turn + by * flipX * flipY + 360) % 360; crop = null; draw(); };
      const save = button('Save photo', async () => {
        try {
          const [W, H] = dims(), all = render(1), r = crop || { x: 0, y: 0, w: 1, h: 1 }, c = el('canvas', { width: Math.max(1, Math.round(W * r.w)), height: Math.max(1, Math.round(H * r.h)) }), g = c.getContext('2d');
          if (type.value === 'jpg') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
          g.drawImage(all, -Math.round(W * r.x), -Math.round(H * r.y));
          const list = [make(`${stem(f.name)}-edited.${type.value}`, await canvasBlob(c, type.value, 0.93), `${c.width} × ${c.height}`)]; await saved.add(list, 'photo-editor'); showResults(out, list);
        } catch (e) { showResults(out, [], [explain(e)]); }
      }, { class: 'solid' });
      stage.replaceChildren(el('div', { class: 'split' }, el('div', {}, el('div', { class: 'bar' }, iconButton('Turn left', 'rotate-ccw', () => spin(-90)), iconButton('Turn right', 'rotate-cw', () => spin(90)), iconButton('Mirror', 'flip-horizontal', () => { flipX *= -1; crop = null; draw(); }), info, clear), hold),
        el('div', { class: 'side' }, el('label', { class: 'field', htmlFor: 'shape' }, el('span', {}, 'Crop: drag on the photo'), shape), holder, el('div', { class: 'bar' }, button('Reset', () => { Object.assign(S, { bright: 100, contrast: 100, colour: 100, warm: 0, blur: 0, grey: 0 }); turn = 0; flipX = flipY = 1; crop = null; shape.value = 0; ratio = 0; holder.replaceChildren(...sliders()); draw(); }, {}, 'rotate-ccw'), type), save, out)));
      draw();
    } });
  } });

picTool({ id: 'palette', name: 'Colours from image', desc: 'Pick out a picture’s main colours, or click any spot.', icon: 'palette', words: 'color picker palette hex eyedropper', accept: null, each: false, takes: PICS,
  view(root, first) {
    startWith(root, first, { accept: PICS, async onfile(f, stage) {
      const img = await loadImage(f), k = Math.min(1, 1000 / Math.max(img.width, img.height)), c = paint(img, img.width * k, img.height * k), s = paint(img, 80, 80).getContext('2d').getImageData(0, 0, 80, 80).data;
      const hex = p => '#' + [p[0], p[1], p[2]].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
      let sets = [[]]; for (let i = 0; i < s.length; i += 4) if (s[i + 3] > 128) sets[0].push([s[i], s[i + 1], s[i + 2]]);
      const spread = b => Math.max(...[0, 1, 2].map(n => { let lo = 255, hi = 0; for (const p of b) { lo = Math.min(lo, p[n]); hi = Math.max(hi, p[n]); } return hi - lo; }));
      while (sets.length < 8) { // cut the most varied group in half
        sets.sort((a, b) => spread(b) * Math.sqrt(b.length) - spread(a) * Math.sqrt(a.length)); const b = sets[0]; if (b.length < 2 || !spread(b)) break;
        const n = [0, 1, 2].sort((x, y) => { const r = q => { let lo = 255, hi = 0; for (const p of b) { lo = Math.min(lo, p[q]); hi = Math.max(hi, p[q]); } return hi - lo; }; return r(y) - r(x); })[0];
        b.sort((p, q) => p[n] - q[n]); sets.splice(0, 1, b.slice(0, b.length >> 1), b.slice(b.length >> 1));
      }
      const list = [...new Set(sets.filter(b => b.length).map(b => hex([0, 1, 2].map(n => b.reduce((t, p) => t + p[n], 0) / b.length))))];
      const chip = h => el('li', {}, button(h, () => copy(h), { style: `--chip:${h}` })), picked = el('ul', { class: 'chips' });
      c.onclick = e => { const r = c.getBoundingClientRect(), p = c.getContext('2d').getImageData((e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height, 1, 1).data; picked.prepend(chip(hex(p))); };
      stage.replaceChildren(el('div', { class: 'split' }, el('div', { class: 'photo pick' }, c), el('div', { class: 'side' }, el('h2', {}, 'Main colours'), el('ul', { class: 'chips' }, list.map(chip)), button('Copy all', () => copy(list.join('\n')), {}, 'copy'), el('h2', {}, 'Picked'), el('p', { class: 'status' }, 'Click the picture to pick a colour. Click a colour to copy it.'), picked)));
    } });
  } });
