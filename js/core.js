'use strict';
/* Shared helpers, saved data and the tool list. Everything runs on this device. */

const $ = (s, root = document) => root.querySelector(s);

/* Builds elements from text, so file names and contents are never treated as HTML. */
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null) continue;
    if (k === 'class') n.className = v;
    else if (k === 'aria' || k === 'data') for (const [a, b] of Object.entries(v)) n.setAttribute(`${k}-${a}`, b);
    else if (k in n && k !== 'list') n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...kids.flat().filter(k => k != null && k !== false));
  return n;
}
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name] || ICONS.file;
  return s;
}
const button = (label, onclick, props = {}, ic) => el('button', { type: 'button', onclick, ...props }, ic && icon(ic), label);
const iconButton = (label, ic, onclick, props = {}) => el('button', { type: 'button', class: 'icon', title: label, onclick, ...props, aria: { label } }, icon(ic));

/* Ready-made settings, as small buttons. list: [name, values]. */
const presetRow = (list, use, label = 'Quick start') => el('div', { class: 'quick' }, el('span', { class: 'label' }, label), list.map(p => typeof p === 'string' ? el('span', { class: 'label' }, p) : button(p[0], () => use(p[1]))));

/* ---------- names, sizes, files ---------- */
const ALIAS = { jpeg: 'jpg', htm: 'html', heif: 'heic', markdown: 'md', yml: 'yaml' };
const extOf = name => { const e = name.includes('.') ? name.split('.').pop().toLowerCase() : ''; return ALIAS[e] || e; };
const stem = name => name.replace(/\.[^.]+$/, '') || 'file';
const size = n => n < 1000 ? `${n} B` : n < 1e6 ? `${Math.round(n / 1000)} KB` : `${(n / 1e6).toFixed(1)} MB`;
const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;
const MIME = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', ico: 'image/x-icon', mp4: 'video/mp4', webm: 'video/webm', sql: 'text/plain', tsv: 'text/tab-separated-values', mov: 'video/quicktime', mkv: 'video/x-matroska',
  txt: 'text/plain', md: 'text/markdown', html: 'text/html', csv: 'text/csv', json: 'application/json', zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ods: 'application/vnd.oasis.opendocument.spreadsheet',
};
/* A name every system accepts, and not too long. */
function safeName(name) {
  const n = String(name).replace(/[\\/:*?"<>|\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '_'), dot = n.lastIndexOf('.'), end = dot > 0 && n.length - dot < 14 ? n.slice(dot) : '';
  let head = [...n.slice(0, n.length - end.length)].slice(0, 150).join('').replace(/^[\s.]+|[\s.]+$/g, '').replace(/[\s.]+(?=-[\w]+$)/, '');
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(head)) head = '_' + head;
  return (head || 'file') + end;
}
const make = (name, data, note) => ({ name: safeName(name), note, blob: data instanceof Blob ? data : new Blob([data], { type: MIME[extOf(name)] || 'application/octet-stream' }) });
const bytes = async f => new Uint8Array(await f.arrayBuffer());

async function readText(f) {
  const b = await bytes(f);
  if (b.length > 4 && !(b[0] >= 0xfe && b[1] >= 0xfe) && b.subarray(0, 4000).includes(0)) throw new Problem(`${f.name || 'This file'} isn’t a text file.`);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}

function download(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function uniqueNames(list) {
  const used = new Set();
  return list.map(f => {
    let name = f.name;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${stem(f.name)} (${i})${/\.[^.]+$/.exec(f.name)?.[0] || ''}`;
    used.add(name.toLowerCase());
    return { ...f, name };
  });
}
async function zipOf(list, level = 6) {
  await need('zip');
  const z = new JSZip();
  for (const f of uniqueNames(list)) z.file(f.name, f.blob);
  return z.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level } });
}

let toastTimer;
function toast(text, ms = 2400) {
  $('#toast').textContent = text;
  $('#toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('on'), ms);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = el('textarea', { value: text, style: 'position:fixed;opacity:0' });
    (document.querySelector('dialog[open]') || document.body).append(t); t.select(); document.execCommand('copy'); t.remove();
  }
  toast('Copied');
}
/* A yes or no question. */
function ask(question, yes) {
  return new Promise(ok => {
    let answer = false;
    const d = el('dialog', { onclose: () => { d.remove(); ok(answer); }, aria: { label: question } }, el('h2', {}, question),
      el('div', { class: 'bar choices' }, button('Cancel', () => d.close()), button(yes, () => { answer = true; d.close(); }, { class: 'solid' })));
    document.body.append(d); d.showModal();
  });
}
/* Lets the page repaint during long work. */
const breathe = () => new Promise(r => setTimeout(r));

/* A failure whose message is meant for the person. */
class Problem extends Error {}
const explain = e => {
  if (e instanceof Problem) return e.message;
  console.error(e);
  return "This file couldn't be processed. It may be damaged or use a feature this tool doesn't support.";
};

/* ---------- libraries, loaded the first time a tool needs them ---------- */
const LIBS = {
  pdflib: ['pdf-lib.min.js'], pdfjs: ['pdf.min.js', 'pdf.worker.min.js'], docx: ['docx.js'], mammoth: ['mammoth.browser.min.js'],
  preview: ['jszip.min.js', 'docx-preview.min.js'], pdfmake: ['pdfmake.min.js', 'vfs_fonts.js', 'html-to-pdfmake.js'], zip: ['jszip.min.js'],
  marked: ['marked.umd.js'], turndown: ['turndown.js', 'turndown-plugin-gfm.js'], purify: ['purify.min.js'], xlsx: ['xlsx.full.min.js'],
  upng: ['pako.min.js', 'UPNG.js'], squeeze: ['squeeze.js'], diff: ['diff.min.js'], yaml: ['js-yaml.min.js'], qr: ['qrcode.js'], ocr: ['ocr.js'], heif: ['libheif.js'], words: ['words.js'], video: ['mediabunny.js'], office: ['office-fonts.js'],
};
const loaded = {};
const script = file => loaded[file] ||= new Promise((ok, bad) => {
  const s = el('script', { src: `vendor/${file}`, onload: ok });
  s.onerror = () => { delete loaded[file]; bad(new Problem(`Part of the app is missing (vendor/${file}). Copy the whole folder, not just the page.`)); };
  document.head.append(s);
});
let need = async (...names) => { for (const n of names) for (const f of LIBS[n]) await script(f); };

/* ---------- saved on this device ---------- */
const store = {
  get(k, or) { try { return JSON.parse(localStorage.getItem('docshift.' + k)) ?? or; } catch { return or; } },
  set(k, v) { try { localStorage.setItem('docshift.' + k, JSON.stringify(v)); } catch { /* storage off or full */ } },
};
const KEEP_COUNT = 60, KEEP_BYTES = 400e6, KEEP_ONE = 100e6;
let dbOpen;
const db = () => dbOpen ||= new Promise((ok, bad) => {
  const r = indexedDB.open('docshift', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'id', autoIncrement: true });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => bad(r.error);
});
const inStore = async (mode, fn) => {
  const t = (await db()).transaction('files', mode);
  const r = fn(t.objectStore('files'));
  return new Promise((ok, bad) => { t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => bad(t.error); });
};
const saved = {
  async all() { try { return (await inStore('readonly', s => s.getAll())).reverse().map(f => f.blob instanceof ArrayBuffer ? { ...f, blob: new Blob([f.blob], { type: f.type }) } : f); } catch { return []; } },
  async add(list, toolId) {
    if (!store.get('keep', true)) return;
    const fit = list.filter(f => f.blob.size <= KEEP_ONE); if (!fit.length) return;
    try {
      for (const f of fit) await saved.put({ name: f.name, tool: toolId, at: Date.now(), size: f.blob.size, blob: f.blob });
      let total = 0;
      for (const [i, f] of (await saved.all()).entries()) if ((total += f.size) > KEEP_BYTES || i >= KEEP_COUNT) await saved.remove(f.id);
      saved.changed?.();
    } catch (e) { console.warn('Not saved', e); }
  },
  remove: id => inStore('readwrite', s => s.delete(id)),
  async put(row) { // Safari can refuse files but take their bytes
    try { await inStore('readwrite', s => s.put(row)); } catch { const data = await row.blob.arrayBuffer(); await inStore('readwrite', s => s.put({ ...row, blob: data, type: row.blob.type })); }
  },
  clear: () => inStore('readwrite', s => s.clear()),
};

/* ---------- tools ---------- */
const CATS = {
  pdf: ['PDF', 'file-text'], docs: ['Documents', 'file-type'], images: ['Photos', 'image'], media: ['Sound & video', 'music'], data: ['Data', 'table'],
  text: ['Text', 'type'], dev: ['Developer', 'braces'], security: ['Security', 'shield-check'], utils: ['Utilities', 'ruler'],
};
/* A tool is one of:
   run(files, options, step)  files in, files out. `each` handles files one by one.
   fn(text, options)          text in, text out, updated while typing.
   view(root)                 draws its own page. */
const TOOLS = [];
const tool = t => TOOLS.push(t);
const byId = id => TOOLS.find(t => t.id === id);
const favourites = () => store.get('favourites', []);
const isFavourite = id => favourites().includes(id);
function toggleFavourite(id) { store.set('favourites', isFavourite(id) ? favourites().filter(x => x !== id) : [id, ...favourites()]); }

/* A short list of choices shown as buttons. It has a value and input events, like a select. */
let segments = 0;
function segment(o, id) {
  const name = `${id}-${++segments}`;
  const box = el('div', { class: `seg n${o.choices.length}`, id, role: 'radiogroup', aria: { label: o.label } }, o.choices.map(([v, t]) => {
    const [, main, note] = /^(.+?)(?:: | \()([^)]+)\)?$/.exec(t) || [0, t];
    return el('label', {}, el('input', { type: 'radio', name, value: v }), el('span', {}, main, note && el('small', {}, note)));
  }));
  const radios = [...box.querySelectorAll('input')];
  Object.defineProperty(box, 'value', { get: () => radios.find(r => r.checked)?.value, set: v => { for (const r of radios) r.checked = r.value === String(v); } });
  box.options = radios; box.reportValidity = () => true;
  return box;
}
/* A password box with a button to see it. `strong` adds a strength meter and a button that makes one. */
function secretBox(o, id, f, fill) {
  const eye = iconButton('Show password', 'eye', () => { const on = f.type === 'password'; f.type = on ? 'text' : 'password'; eye.replaceChildren(icon(on ? 'eye-off' : 'eye')); eye.setAttribute('aria-label', on ? 'Hide password' : 'Show password'); });
  const meter = o.strong ? el('div', {}) : null, tell = () => meter?.replaceChildren(...(f.value ? [gauge(guessBits(f.value).bits)] : []));
  f.addEventListener('input', tell);
  return el('div', { class: 'field password' }, el('label', { htmlFor: id }, o.label), el('div', { class: 'secret' }, f, eye), meter,
    o.strong && button('Make a strong one', () => { fill(newPassword({ n: 18, big: true, num: true, sym: true, clear: true }).text); if (f.type === 'password') eye.click(); tell(); toast('Copy it somewhere safe before you go on', 4000); }, {}, 'wand-sparkles'));
}
/* Option rows used by every tool. Returns the element and a function that reads the values. */
function optionFields(opts, onchange, key) {
  const before = key ? store.get('opts.' + key, {}) : {};
  const fields = {}, wraps = {}, shows = {};
  const read = () => Object.fromEntries(opts.map(o => {
    const f = fields[o.id];
    return [o.id, o.type === 'check' ? f.checked : ['number', 'range'].includes(o.type) ? Number(f.value) : f.value];
  }));
  const update = (tell = true) => {
    const v = read();
    for (const o of opts) wraps[o.id].hidden = !!o.show && !o.show(v);
    if (key) store.set('opts.' + key, Object.fromEntries(opts.filter(o => o.type !== 'password').map(o => [o.id, v[o.id]])));
    if (tell) onchange?.(v);
  };
  const box = el('div', { class: 'options' }, opts.map(o => {
    const type = o.type || 'select', id = `o-${o.id}`;
    if (o.choices) o.choices = o.choices.map(c => Array.isArray(c) ? c : [c, c]);
    const short = type === 'select' && o.choices.length <= 5;
    const f = short ? segment(o, id) : type === 'select' ? el('select', { id }, o.choices.map(([v, t]) => el('option', { value: v }, t)))
      : el('input', { id, type: type === 'check' ? 'checkbox' : type, placeholder: o.hint, autocomplete: type === 'password' ? 'new-password' : 'off' });
    for (const a of ['min', 'max', 'step']) if (o[a] != null) f[a] = o[a];
    let v = before[o.id] ?? o.value ?? '';
    if (type === 'select' && ![...f.options].some(x => x.value === String(v))) v = o.value ?? f.options[0].value;
    if (type === 'check') f.checked = !!v; else f.value = v;
    if (type === 'select' && !f.value) f.value = f.options[0].value;
    const shown = type === 'range' ? el('output', {}, f.value + (o.unit || '')) : null;
    shows[o.id] = () => { if (shown) shown.textContent = f.value + (o.unit || ''); };
    f.addEventListener('input', () => { shows[o.id](); update(); });
    fields[o.id] = f;
    if (short) return wraps[o.id] = el('div', { class: 'field choice' }, el('span', {}, o.label), f);
    if (type === 'password') return wraps[o.id] = secretBox(o, id, f, v => set(Object.fromEntries(opts.filter(x => x.type === 'password').map(x => [x.id, v]))));
    return wraps[o.id] = el('label', { class: `field ${type}`, htmlFor: id }, el('span', {}, o.label, shown), f);
  }));
  const set = v => { for (const o of opts) if (o.id in v) { if (o.type === 'check') fields[o.id].checked = !!v[o.id]; else fields[o.id].value = v[o.id]; shows[o.id](); } update(); };
  update(false);
  const valid = () => opts.every(o => wraps[o.id].hidden || fields[o.id].reportValidity());
  return { box, read, valid, fields, set };
}

/* "1-3, 5, 8-" to page indexes. Empty means every page. */
function pageList(text, total) {
  if (!text.trim()) return [...Array(total).keys()];
  const out = [];
  for (const part of text.split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d+)?(-)?(\d+)?$/.exec(part);
    if (!m || (!m[1] && !m[3])) throw new Problem(`"${part}" isn't a page range. Try something like 1-3, 5.`);
    const a = m[1] ? +m[1] : 1, b = m[3] ? +m[3] : m[2] ? total : a;
    if (a < 1 || b > total || a > b) throw new Problem(`"${part}" is outside this file, which has ${plural(total, 'page')}.`);
    for (let i = a; i <= b; i++) out.push(i - 1);
  }
  return out;
}
