'use strict';
/* Text, data, developer, security and everyday tools. */

const facts = (list, more = '') => el('dl', { class: `facts ${more}`.trim() }, list.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, String(v), iconButton(`Copy ${k}`, 'copy', () => copy(String(v)))))));
const asText = list => list.map(([k, v]) => `${k}: ${v}`).join('\n');
const listing = list => ({ text: asText(list), node: facts(list) });
const jsonError = (s, e) => {
  const at = /position (\d+)/.exec(e.message)?.[1];
  return new Problem(at ? `Not valid JSON: problem on line ${s.slice(0, at).split('\n').length}. ${e.message}` : `Not valid JSON. ${e.message}`);
};
const readJson = s => { let deep = 0, most = 0; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c === 91 || c === 123) most = Math.max(most, ++deep); else if (c === 93 || c === 125) deep--; } if (most > 1500) throw new Problem('This JSON is nested too deeply to show.'); try { return JSON.parse(s); } catch (e) { throw jsonError(s, e); } };
const sortKeys = v => Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])])) : v;
const toBase64 = b => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
const fromBase64 = s => { try { return Uint8Array.from(atob(s.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)); } catch { throw new Problem('That isn’t valid Base64.'); } };

/* ---------- data ---------- */
const SAMPLE = '{"name":"Example","tags":["one","two"],"size":{"w":10,"h":20}}';
/* JSON with its keys, words and numbers in different colours. */
function paintJson(s) {
  const box = el('span', { class: 'code' }); if (s.length > 150000) { box.textContent = s; return box; }
  let at = 0;
  for (const m of s.matchAll(/("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g)) { box.append(s.slice(at, m.index), el('span', { class: m[2] ? 'k' : m[1] ? 's' : m[3] ? 'b' : 'n' }, m[1] || m[0]), m[2] || ''); at = m.index + m[0].length; }
  box.append(s.slice(at)); return box;
}
/* JSON as branches that open and close. */
function jsonTree(v, name = 'Everything', open = 2, left = { n: 3000 }) {
  const label = el('span', { class: 'k' }, name);
  if (v === null || typeof v !== 'object') return el('div', { class: 'leaf' }, label, ': ', el('span', { class: typeof v === 'string' ? 's' : typeof v === 'number' ? 'n' : 'b' }, JSON.stringify(v)));
  const list = Array.isArray(v) ? v.map((x, i) => [String(i), x]) : Object.entries(v), many = Array.isArray(v) ? plural(list.length, 'item') : plural(list.length, 'key');
  const d = el('details', { open: open > 0 }, el('summary', {}, label, ' ', el('small', {}, many))); let filled = false;
  const fill = () => { if (filled) return; filled = true; for (const [k, x] of list) { if (left.n-- <= 0) { d.append(el('p', { class: 'status' }, 'The rest is hidden because it’s very long.')); break; } d.append(jsonTree(x, k, open - 1, left)); } };
  if (d.open) fill(); d.ontoggle = () => { if (d.open) { left.n = Math.max(left.n, 1000); fill(); } }; return d;
}
const jsonShape = (v, deep = 0) => { if (v === null || typeof v !== 'object') return { keys: 0, deep }; const kids = Object.values(v), all = kids.map(x => jsonShape(x, deep + 1)); return { keys: all.reduce((n, x) => n + x.keys, Array.isArray(v) ? 0 : kids.length), deep: all.reduce((n, x) => Math.max(n, x.deep), deep + 1) }; };
tool({ id: 'json-format', name: 'JSON formatter', desc: 'Tidy, check, sort or shrink JSON, or browse it as a tree.', icon: 'braces', cat: 'data', words: 'beautify validate minify pretty viewer tree', sample: SAMPLE, example: '{"order":1042,"paid":true,"customer":{"name":"Sam Lee","email":"sam@example.com"},"items":[{"name":"Notebook","price":4.5,"tags":["paper","A5"]},{"name":"Desk lamp","price":28,"tags":[]}],"note":null}', ext: () => 'json', takes: ['json'],
  opts: [{ id: 'view', label: 'Show as', choices: [['text', 'Text'], ['tree', 'Tree']] }, { id: 'space', label: 'Layout', choices: [['2', '2 spaces'], ['4', '4 spaces'], ['tab', 'Tabs'], ['0', 'One line']] }, { id: 'sort', label: 'Sort keys A to Z', type: 'check' }],
  fn(s, o) {
    if (!s.trim()) return ''; let v = readJson(s); if (o.sort) v = sortKeys(v); const t = JSON.stringify(v, null, o.space === 'tab' ? '\t' : +o.space), a = new Blob([s]).size, b = new Blob([t]).size, q = jsonShape(v);
    return { text: t, node: o.view === 'tree' ? el('div', { class: 'tree' }, jsonTree(v)) : paintJson(t), info: `Valid JSON · ${plural(q.keys, 'key')} · ${plural(q.deep, 'level')} deep · ${size(b)}${b < a ? `, ${size(a - b)} less` : ''}` };
  } });
tool({ id: 'json-csv', name: 'JSON and CSV', desc: 'Turn JSON into CSV, or CSV into JSON.', icon: 'refresh-cw', cat: 'data', words: 'convert table', sample: '[{"item":"Pen","price":1.2},{"item":"Lamp","price":28}]', ext: o => o.to,
  flip: ['csv', 'json'], opts: [{ id: 'to', label: 'Make', choices: [['csv', 'CSV from JSON'], ['json', 'JSON from CSV']] }, { id: 'view', label: 'Show as', choices: [['table', 'Table'], ['text', 'Text']], show: o => o.to === 'csv' }],
  async fn(s, o) {
    if (!s.trim()) return ''; await need('xlsx');
    if (o.to === 'csv') { const j = readJson(s); const w = XLSX.utils.json_to_sheet((Array.isArray(j) ? j : [j]).map(x => flat(x))), rows = rowsOf(w); return { text: XLSX.utils.sheet_to_csv(w), node: o.view === 'table' ? plainTable(rows) : null, info: `${plural(Math.max(0, rows.length - 1), 'row')}, ${plural(rows[0]?.length || 0, 'column')}` }; }
    if (/^\s*</.test(s)) throw new Problem('This looks like a web page or XML, not CSV.'); const b = XLSX.read(s, { type: 'string', raw: true }), w = b.Sheets[b.SheetNames[0]], list = XLSX.utils.sheet_to_json(w, { defval: '' }), t = JSON.stringify(list, null, 2); return { text: t, node: paintJson(t), info: plural(list.length, 'row') };
  } });
tool({ id: 'json-yaml', name: 'JSON and YAML', desc: 'Turn JSON into YAML, or YAML into JSON.', icon: 'file-code', cat: 'data', words: 'yml convert', sample: SAMPLE, ext: o => o.to, flip: ['yaml', 'json'], opts: [{ id: 'to', label: 'Make', choices: [['yaml', 'YAML from JSON'], ['json', 'JSON from YAML']] }],
  async fn(s, o) { if (!s.trim()) return ''; await need('yaml'); if (o.to === 'yaml') return jsyaml.dump(readJson(s), { lineWidth: -1 }); try { const t = JSON.stringify(jsyaml.load(s), null, 2); return { text: t, node: paintJson(t) }; } catch (e) { throw new Problem(`Not valid YAML. ${e.reason || ''} ${e.mark ? `Line ${e.mark.line + 1}.` : ''}`); } } });

/* ---------- text ---------- */
const LITTLE = new Set('the a an and or but of to in on at for with by from as is are was were be been it its this that these those i you he she we they me my your our their his her not no so if then than do does did has have had will would can could just about into over up out what which who when how all any some more most very'.split(' '));
tool({ id: 'word-count', name: 'Word counter', desc: 'Words, reading time, limits for posts and the words you repeat.', icon: 'type', cat: 'text', words: 'characters letters length limit keyword density', noCopy: true, example: 'Good writing is mostly rewriting. Say what you mean, then read it aloud.\n\nIf a sentence trips you up, it will trip up your reader. Cut the words that do no work, keep the words that do, and read it once more.',
  fn(s) {
    const seg = (g, f = () => true) => { const l = []; for (const x of new Intl.Segmenter(undefined, { granularity: g }).segment(s)) if (f(x)) l.push(x.segment); return l; };
    const words = seg('word', x => x.isWordLike), n = words.length, chars = seg('grapheme').length, sentences = seg('sentence', x => x.segment.trim()).length, time = m => m < 1 ? `${Math.ceil(m * 60)} sec` : `${Math.round(m)} min`;
    const top = new Map(); for (const w of words) { const k = w.toLowerCase(); if (k.length > 1 && !LITTLE.has(k) && !/^\d+$/.test(k)) top.set(k, (top.get(k) || 0) + 1); }
    const often = [...top].sort((a, b) => b[1] - a[1]).slice(0, 8), most = often[0]?.[1] || 1;
    const bar = (name, part, text, over) => el('li', { class: over ? 'over' : null }, el('span', {}, name), el('i', { style: `--to:${Math.min(100, part * 100)}%` }), el('b', {}, text));
    return { text: '', node: el('div', { class: 'stack' }, facts([['Words', n.toLocaleString()], ['Characters', chars.toLocaleString()], ['Without spaces', [...s.replace(/\s/g, '')].length.toLocaleString()], ['Sentences', sentences.toLocaleString()], ['Paragraphs', s.split(/\n\s*\n/).filter(p => p.trim()).length], ['Words per sentence', sentences ? Math.round(n / sentences) : 0], ['Reading time', time(n / 230)], ['Speaking time', time(n / 140)]]),
      el('h3', {}, 'Will it fit?'), el('ul', { class: 'bars' }, [['Google title', 60], ['Text message', 160], ['X post', 280], ['Instagram caption', 2200], ['LinkedIn post', 3000]].map(([t, m]) => bar(t, chars / m, chars > m ? `${(chars - m).toLocaleString()} over` : `${(m - chars).toLocaleString()} left`, chars > m))),
      often.length ? el('h3', {}, 'Words you use most') : null, el('ul', { class: 'bars' }, often.map(([w, c]) => bar(w, c / most, `${c} · ${(c / n * 100).toFixed(1)}%`)))) };
  } });
const wordsIn = s => s.replace(/([a-z\d])([A-Z])/g, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w => w.toLowerCase());
const cap = w => w.charAt(0).toUpperCase() + w.slice(1);
const CASES = [['upper', 'UPPER CASE'], ['lower', 'lower case'], ['title', 'Title Case'], ['sentence', 'Sentence case'], ['camel', 'camelCase'], ['pascal', 'PascalCase'], ['snake', 'snake_case'], ['kebab', 'kebab-case'], ['constant', 'CONSTANT_CASE'], ['swap', 'sWAP cASE']];
function recase(s, to) {
  const whole = { upper: () => s.toLocaleUpperCase(), lower: () => s.toLocaleLowerCase(), title: () => s.toLowerCase().replace(/(^|[^\p{L}\p{N}'’])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()), sentence: () => s.toLowerCase().replace(/(^\s*|[.!?]\s+|\n\s*)(\p{L})/gu, (m, a, b) => a + b.toUpperCase()), swap: () => [...s].map(c => c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()).join('') }[to];
  if (whole) return whole();
  return s.split('\n').map(l => { const w = wordsIn(l); return { camel: () => w.map((x, i) => i ? cap(x) : x).join(''), pascal: () => w.map(cap).join(''), snake: () => w.join('_'), kebab: () => w.join('-'), constant: () => w.join('_').toUpperCase() }[to](); }).join('\n');
}
tool({ id: 'change-case', name: 'Change case', desc: 'See your text in every style at once, and copy the one you want.', icon: 'case-sensitive', cat: 'text', words: 'uppercase lowercase capitalise title camel snake kebab', sample: 'the quick brown fox',
  opts: [{ id: 'to', label: 'Style', choices: [['all', 'Show every style'], ...CASES] }],
  fn(s, o) { if (o.to !== 'all') return recase(s, o.to); if (!s) return ''; const l = CASES.map(([id, name]) => [name, recase(s, id)]); return { text: asText(l), node: facts(l, 'wide') }; } });
tool({ id: 'clean-lines', name: 'Sort and clean lines', desc: 'Sort, remove duplicates, trim or number lines.', icon: 'list-ordered', cat: 'text', words: 'dedupe duplicate order list blank', sample: 'pear\napple\n\npear\nfig',
  opts: [{ id: 'order', label: 'Order', choices: [['keep', 'Keep order'], ['az', 'A to Z'], ['za', 'Z to A'], ['short', 'Shortest first'], ['long', 'Longest first'], ['rev', 'Upside down'], ['mix', 'Shuffle']] }, { id: 'pre', label: 'Add before each line', type: 'text' }, { id: 'post', label: 'Add after each line', type: 'text' }, { id: 'one', label: 'Remove duplicates', type: 'check', value: true }, { id: 'blank', label: 'Remove empty lines', type: 'check', value: true }, { id: 'trim', label: 'Trim spaces', type: 'check', value: true }, { id: 'tally', label: 'Count repeats', type: 'check' }, { id: 'num', label: 'Number the lines', type: 'check' }],
  presets: [['A to Z, no repeats', { order: 'az', one: true, blank: true, trim: true, tally: false, num: false, pre: '', post: '' }], ['Bullet list', { order: 'keep', one: false, tally: false, num: false, pre: '- ', post: '' }], ['Quoted, with commas', { order: 'keep', tally: false, num: false, pre: '"', post: '",' }], ['Most repeated', { order: 'keep', one: true, tally: true, num: false, pre: '', post: '' }]],
  fn(s, o) {
    let l = s ? s.split(/\r?\n/) : []; const n = l.length;
    if (o.trim) l = l.map(x => x.trim()); if (o.blank) l = l.filter(x => x.trim()); const tally = new Map(); if (o.tally) for (const x of l) tally.set(x, (tally.get(x) || 0) + 1); if (o.one) { const seen = new Set(); l = l.filter(x => !x.trim() || (!seen.has(x) && seen.add(x))); }
    const c = (a, b) => a.localeCompare(b, undefined, { numeric: true }); if (o.order === 'az') l.sort(c); if (o.order === 'za') l.sort((a, b) => c(b, a)); if (o.order === 'short') l.sort((a, b) => a.length - b.length); if (o.order === 'long') l.sort((a, b) => b.length - a.length); if (o.order === 'rev') l.reverse(); if (o.tally && o.order === 'keep') l.sort((a, b) => tally.get(b) - tally.get(a));
    if (o.order === 'mix') for (let i = l.length - 1; i > 0; i--) { const j = below(i + 1); [l[i], l[j]] = [l[j], l[i]]; }
    l = l.map(x => `${o.tally ? `${tally.get(x)}× ` : ''}${o.pre}${x}${o.post}`);
    return { text: (o.num ? l.map((x, i) => `${i + 1}. ${x}`) : l).join('\n'), info: `${plural(n, 'line')} in, ${l.length.toLocaleString()} out` };
  } });
const wordTotal = s => (s.match(/[\p{L}\p{N}]+/gu) || []).length;
tool({ id: 'compare-text', name: 'Compare text', desc: 'See exactly what changed between two texts.', icon: 'git-compare', cat: 'text', words: 'diff difference', two: true, sample: 'The meeting is on Monday.\nBring a laptop.', sample2: 'The meeting is on Tuesday.\nBring a laptop.\nLunch is included.', hint: 'Original text', hint2: 'Changed text', noCopy: true, opts: [{ id: 'by', label: 'Compare by', choices: [['words', 'Words'], ['lines', 'Lines'], ['chars', 'Characters']] }, { id: 'view', label: 'Show', choices: [['one', 'Together'], ['two', 'Side by side']] }, { id: 'ci', label: 'Ignore capitals', type: 'check' }],
  async fn(a, o, b) {
    await need('diff');
    if (a.length + b.length > 400000) o.by = 'lines';
    const parts = { words: Diff.diffWordsWithSpace, lines: Diff.diffLines, chars: Diff.diffChars }[o.by](o.ci && o.by === 'lines' ? a.toLowerCase() : a, o.ci && o.by === 'lines' ? b.toLowerCase() : b, { timeout: 4000, ignoreCase: o.ci });
    if (!parts) throw new Problem('These texts are too different to compare this way. Try “Lines”.');
    const n = parts.filter(p => p.added || p.removed).length;
    const paint = l => el('div', { class: 'diff' }, l.map(p => p.added ? el('ins', {}, p.value) : p.removed ? el('del', {}, p.value) : p.value)), count = k => parts.filter(p => p[k]).reduce((t, p) => t + wordTotal(p.value), 0);
    return { node: o.view === 'two' ? el('div', { class: 'twin' }, el('div', {}, el('h3', {}, 'Original'), paint(parts.filter(p => !p.added))), el('div', {}, el('h3', {}, 'Changed'), paint(parts.filter(p => !p.removed)))) : paint(parts), info: n ? `${plural(n, 'change')} · ${plural(count('added'), 'word')} added · ${plural(count('removed'), 'word')} removed` : 'The texts are the same.' };
  } });
tool({ id: 'find-replace', name: 'Find and replace', desc: 'Swap words across a long text.', icon: 'search', cat: 'text', words: 'substitute', opts: [{ id: 'find', label: 'Find', type: 'text' }, { id: 'to', label: 'Replace with', type: 'text' }, { id: 'case', label: 'Match capitals', type: 'check' }, { id: 'whole', label: 'Whole words only', type: 'check' }],
  sample: 'The colour of the sea. The colour of the sky.', fn(s, o) {
    if (!o.find) return { text: s, info: 'Type what to find.' };
    const e = o.find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), re = new RegExp(o.whole ? `(?<![\\p{L}\\p{N}_])${e}(?![\\p{L}\\p{N}_])` : e, o.case ? 'gu' : 'giu'), box = el('span', {}); let n = 0, at = 0;
    const text = s.replace(re, (m, i) => { if (n++ < 3000) { box.append(s.slice(at, i), o.to ? el('mark', {}, o.to) : el('del', {}, m)); at = i + m.length; } return o.to; });
    box.append(s.slice(at)); return { text, node: n > 3000 ? null : box, info: `${n.toLocaleString()} replaced` };
  } });
tool({ id: 'markdown-preview', name: 'Markdown preview', desc: 'Write Markdown and see it formatted.', icon: 'file-code', cat: 'text', words: 'md editor', sample: '# Shopping\n\n- Bread\n- **Fresh** milk\n\n| Item | Price |\n|---|---|\n| Bread | 2.40 |', ext: () => 'html', takes: ['md'], opts: [{ id: 'view', label: 'Show', choices: [['page', 'Page'], ['code', 'HTML code']] }],
  async fn(s, o) { await need('marked', 'purify'); const h = clean(marked.parse(s)), d = el('div', { class: 'prose' }); d.innerHTML = h; for (const a of d.querySelectorAll('a')) { a.target = '_blank'; a.rel = 'noopener'; } return { text: h, node: o.view === 'code' ? el('span', { class: 'code' }, h) : d, info: `${plural(wordTotal(d.textContent), 'word')} · ${plural(d.querySelectorAll('h1,h2,h3,h4,h5,h6').length, 'heading')} · ${plural(d.querySelectorAll('a').length, 'link')}` }; },
  help: () => el('details', { class: 'help' }, el('summary', {}, 'Markdown in a minute'), el('ul', { class: 'cheats' }, [['# Heading', 'Big heading, ## for smaller'], ['**bold**', 'Bold'], ['*slanted*', 'Italic'], ['- item', 'Bullet list'], ['1. item', 'Numbered list'], ['[text](https://…)', 'Link'], ['> words', 'Quote'], ['`code`', 'Code'], ['| a | b |', 'Table row']].map(([c, t]) => el('li', {}, el('code', {}, c), t)))) });
const FINDERS = {
  mail: ['Email addresses', s => s.match(/(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]{1,64}@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu)], url: ['Links', s => s.match(/https?:\/\/[^\s<>"')\]]+[^\s<>"')\].,;:!?]/g)],
  tel: ['Phone numbers', s => (s.match(/(?<![\w.\/-])\+?\(?\d[\d\s().-]{5,18}\d(?![\w-])/g) || []).filter(x => { const n = x.replace(/\D/g, '').length; return n >= 7 && n <= 15 && !/^\d{4}-\d\d-\d\d/.test(x) && !/^\d+(\.\d+)?$/.test(x); })],
  date: ['Dates', s => s.match(/\b\d{4}-\d\d-\d\d\b|\b\d{1,2}[\/.]\d{1,2}[\/.]\d{2,4}\b|\b\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}\b|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}\b/g)],
  money: ['Prices', s => s.match(/(?:[$€£¥₹]\s?\d[\d,]*(?:\.\d+)?)|\b\d[\d,]*(?:\.\d+)?\s?(?:USD|EUR|GBP|INR|JPY)\b/g)], tag: ['Hashtags and names', s => s.match(/(?<![\p{L}\p{N}_&\/])[#@][\p{L}_][\p{L}\p{N}_]*/gu)], num: ['Numbers', s => s.match(/-?\d+(?:[,.]\d+)*/g)],
};
tool({ id: 'extract', name: 'Pull out links and emails', desc: 'Find every email, link, phone number, date and price in a text.', icon: 'search-code', cat: 'text', words: 'extract url address phone date price hashtag', sample: 'Write to hello@example.com or see https://example.com/help. Call +1 (555) 555-0142 before 14 May 2026. Tickets are $12.50.',
  opts: [{ id: 'what', label: 'Find', choices: [['all', 'Everything'], ...Object.entries(FINDERS).map(([id, [name]]) => [id, name])] }, { id: 'sort', label: 'Sort A to Z', type: 'check' }],
  fn(s, o) {
    const get = id => { const l = [...new Set((FINDERS[id][1](s) || []).map(x => x.trim()))]; return o.sort ? l.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) : l; };
    if (o.what !== 'all') { const l = get(o.what); return { text: l.join('\n'), info: `${l.length} found` }; }
    const groups = Object.keys(FINDERS).filter(id => id !== 'num').map(id => [FINDERS[id][0], get(id)]).filter(g => g[1].length), n = groups.reduce((t, g) => t + g[1].length, 0);
    return { text: groups.map(([t, l]) => `${t}\n${l.join('\n')}`).join('\n\n'), node: groups.length ? el('div', { class: 'stack' }, groups.map(([t, l]) => el('section', {}, el('div', { class: 'card-head' }, el('h3', {}, t, el('small', {}, l.length)), iconButton(`Copy ${t.toLowerCase()}`, 'copy', () => copy(l.join('\n')))), el('ul', { class: 'lines' }, l.slice(0, 500).map(x => el('li', {}, el('code', {}, x), iconButton('Copy', 'copy', () => copy(x)))))))) : null, info: `${n} found` };
  } });

/* ---------- developer ---------- */
tool({ id: 'base64', name: 'Base64', desc: 'Encode text to Base64, or decode it. Pictures show as pictures.', icon: 'binary', cat: 'dev', words: 'encode decode data url', sample: 'Hello', flip: ['en', 'de'], opts: [{ id: 'to', label: 'Do', choices: [['en', 'Encode'], ['de', 'Decode']] }, { id: 'url', label: 'Safe for links', type: 'check', show: o => o.to === 'en' }],
  fn(s, o) {
    if (!s) return '';
    if (o.to === 'de') {
      const b = fromBase64(s.trim().replace(/^data:[^,]*,/, '')), type = b[0] === 0x89 && b[1] === 0x50 ? 'png' : b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 ? 'gif' : b[8] === 0x57 && b[9] === 0x45 && b[0] === 0x52 ? 'webp' : '';
      if (type) return { text: '', node: el('div', { class: 'stack' }, el('img', { alt: 'The decoded picture', src: URL.createObjectURL(new Blob([b], { type: MIME[type] })) }), button(`Download the ${type.toUpperCase()}`, () => download(`picture.${type}`, new Blob([b], { type: MIME[type] })), {}, 'download')), info: `A ${type.toUpperCase()} picture, ${size(b.length)}` };
      const t = new TextDecoder().decode(b); return { text: t, info: t.includes('\ufffd') ? 'Some of this isn’t text. It may be a file.' : size(b.length) };
    }
    const u = new TextEncoder().encode(s), b = toBase64(u), t = o.url ? b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : b; return { text: t, info: `${plural(u.length, 'byte')} in, ${plural(t.length, 'character')} out` };
  } });
tool({ id: 'file-base64', name: 'File to Base64', desc: 'Turn a file or image into a data link for code.', icon: 'file-code', cat: 'dev', words: 'data uri embed', each: true, async run(f) { if (f.size > 20e6) throw new Problem('Keep it under 20 MB.'); return [make(`${f.name}.txt`, `data:${f.type || MIME[extOf(f.name)] || 'application/octet-stream'};base64,${toBase64(await bytes(f))}`)]; } });
tool({ id: 'url-code', name: 'Link encoder', desc: 'Encode or decode text for web addresses, or take a link apart.', icon: 'link', cat: 'dev', words: 'url encode decode percent query parse utm', sample: 'café & cake?', flip: ['en', 'de'], opts: [{ id: 'to', label: 'Do', choices: [['en', 'Encode'], ['de', 'Decode'], ['parts', 'Take a link apart']] }],
  presets: [['Example link', { to: 'parts', text: 'https://shop.example.com:8080/lamps/desk?colour=blue&sort=price&utm_source=mail#reviews' }]],
  fn(s, o) {
    if (o.to !== 'parts') try { return o.to === 'en' ? encodeURIComponent(s) : decodeURIComponent(s.replace(/\+/g, ' ')); } catch { throw new Problem('That isn’t valid link encoding.'); }
    if (!s.trim()) return ''; let u; try { u = new URL(/^[a-z][\w+.-]*:/i.test(s.trim()) ? s.trim() : 'https://' + s.trim()); } catch { throw new Problem('That isn’t a web address.'); }
    const parts = [['Site', u.hostname], ['Page', decodeURI(u.pathname)], ['Port', u.port], ['Jumps to', u.hash.slice(1)], ['Protocol', u.protocol.replace(':', '')]].filter(x => x[1]), asked = [...u.searchParams], tidy = new URL(u); for (const [k] of asked) if (/^(utm_|fbclid|gclid|mc_|igsh|si$)/i.test(k)) tidy.searchParams.delete(k);
    return { text: asText([...parts, ...asked]), node: el('div', { class: 'stack' }, facts(parts), asked.length ? el('h3', {}, 'Values it carries') : null, asked.length ? plainTable([['Name', 'Value'], ...asked]) : null, tidy.href !== u.href ? el('h3', {}, 'Without tracking') : null, tidy.href !== u.href ? facts([['Clean link', tidy.href]], 'wide') : null) };
  } });
tool({ id: 'regex', name: 'Regex tester', desc: 'Try a regular expression and see what it matches.', icon: 'search-code', cat: 'dev', words: 'regular expression pattern', sample: 'Order 1042 shipped on 2026-05-14.\nOrder 1043 is waiting.', noCopy: true, opts: [{ id: 'exp', label: 'Pattern', type: 'text', value: '\\d+' }, { id: 'flags', label: 'Flags', type: 'text', value: 'g' }, { id: 'to', label: 'Replace with (optional)', type: 'text', hint: '$1, $& or words' }],
  presets: [['Email', '[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+'], ['Link', 'https?://[^\\s]+'], ['Date', '(\\d{4})-(\\d{2})-(\\d{2})'], ['Number', '-?\\d+(?:\\.\\d+)?'], ['Hex colour', '#(?:[\\da-fA-F]{3}){1,2}\\b'], ['Repeated word', '\\b(\\w+)\\s+\\1\\b']].map(([n, exp]) => [n, { exp, flags: 'g' }]),
  help: () => el('details', { class: 'help' }, el('summary', {}, 'Pattern cheat sheet'), el('ul', { class: 'cheats' }, [['.', 'Any character'], ['\\d \\w \\s', 'Digit, letter or digit, space'], ['[abc] [^abc]', 'One of these, none of these'], ['* + ?', 'Any number, one or more, maybe one'], ['{2,4}', 'Two to four times'], ['^ $', 'Start, end'], ['\\b', 'Edge of a word'], ['(…) $1', 'Group, and its text in a replacement'], ['a|b', 'a or b'], ['g i m s u', 'All, ignore capitals, each line, dot takes new lines, Unicode']].map(([c, t]) => el('li', {}, el('code', {}, c), t)))),
  async fn(s, o) {
    if (!o.exp) return { info: 'Type a pattern.' };
    try { new RegExp(o.exp, o.flags); } catch (e) { throw new Problem(e.message); }
    // Runs apart from the page, so a slow pattern can be stopped.
    const [found, swapped] = await new Promise((ok, bad) => {
      const url = URL.createObjectURL(new Blob(['onmessage=({data:[e,f,s,t]})=>{const o=[],r=new RegExp(e,f);if(!f.includes("g")&&!f.includes("y")){const m=r.exec(s);if(m)o.push([m.index,m[0],...m.slice(1)])}else for(const m of s.matchAll(new RegExp(e,f.includes("g")?f:f+"g"))){o.push([m.index,m[0],...m.slice(1)]);if(o.length>=5000)break}postMessage([o,t===""?null:s.replace(new RegExp(e,f),t)])}'], { type: 'text/javascript' }));
      const w = new Worker(url), end = () => { w.terminate(); clearTimeout(t); URL.revokeObjectURL(url); }, t = setTimeout(() => { end(); bad(new Problem('This pattern takes too long on this text.')); }, 2000);
      w.onmessage = e => { end(); ok(e.data); }; w.onerror = () => { end(); bad(new Problem('This pattern couldn’t be run.')); }; w.postMessage([o.exp, o.flags, s, o.to]);
    });
    const out = []; let at = 0;
    for (const [i, m] of found) { out.push(s.slice(at, i), el('mark', {}, m)); at = i + m.length; }
    out.push(s.slice(at));
    const wide = Math.max(0, ...found.slice(0, 100).map(m => m.length - 2)), rows = found.slice(0, 100).map((m, i) => [i + 1, m[1], m[0], ...m.slice(2).map(x => x ?? '–')]);
    return { node: el('div', { class: 'stack' }, el('div', { class: 'diff' }, out), swapped != null ? el('div', { class: 'card-head' }, el('h3', {}, 'After replacing'), iconButton('Copy', 'copy', () => copy(swapped))) : null, swapped != null ? el('div', { class: 'diff' }, swapped) : null, found.length ? el('h3', {}, 'Matches') : null, found.length ? plainTable([['No.', 'Match', 'Starts at', ...Array.from({ length: wide }, (_, i) => `Group ${i + 1}`)], ...rows], 100) : null), info: plural(found.length, 'match').replace('matchs', 'matches') };
  } });
const ago = ms => { const a = Math.abs(ms) / 1000, r = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }); for (const [u, n] of [['year', 31557600], ['month', 2629800], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]) if (a >= n) return r.format(Math.trunc(ms / 1000 / n), u); return r.format(Math.trunc(ms / 1000), 'second'); };
tool({ id: 'timestamp', name: 'Timestamp converter', desc: 'Turn Unix time into dates and back, with the time around the world.', icon: 'timer', cat: 'dev', words: 'epoch unix date iso time zone', sample: '1767225600', hint: 'A Unix time or a date', noCopy: true, line: true,
  presets: [['Now', { text: () => String(Math.floor(Date.now() / 1000)) }], ['Start of today', { text: () => String(new Date().setHours(0, 0, 0, 0) / 1000) }], ['In 24 hours', { text: () => String(Math.floor(Date.now() / 1000) + 86400) }], ['A date', { text: '2026-05-14 09:30' }]],
  fn(s) {
    s = s.trim(); if (!s) return { info: 'Type a Unix time such as 1767225600, or a date such as 2026-05-14 09:30.' };
    const digits = /^-?\d+$/.test(s), a = Math.abs(+s), unit = !digits ? '' : a < 1e11 ? 'seconds' : a < 1e14 ? 'milliseconds' : a < 1e17 ? 'microseconds' : 'nanoseconds', n = digits ? +s * { seconds: 1000, milliseconds: 1, microseconds: 1e-3, nanoseconds: 1e-6 }[unit] : Date.parse(s), d = new Date(n); if (isNaN(d)) throw new Problem('That isn’t a date or a Unix time.');
    const box = answer(); box.label.textContent = 'Your time'; box.value.textContent = d.toLocaleString([], { dateStyle: 'full', timeStyle: 'short' }); box.foot.append(el('p', {}, `${ago(n - Date.now()).replace(/^./, c => c.toUpperCase())}${unit ? ` · read as ${unit}` : ''}`));
    const near = Math.abs(n) < 8e15;
    return { node: el('div', { class: 'stack' }, box.box, facts([['ISO', d.toISOString()], ['UTC', d.toUTCString()], ['Unix seconds', Math.floor(n / 1000)], ['Milliseconds', Math.floor(n)], ['Week of the year', weekNo(d)]]), el('h3', {}, 'Around the world'), near && el('ul', { class: 'lines two' }, [['Los Angeles', 'America/Los_Angeles'], ['New York', 'America/New_York'], ['London', 'Europe/London'], ['Dubai', 'Asia/Dubai'], ['Delhi', 'Asia/Kolkata'], ['Singapore', 'Asia/Singapore'], ['Tokyo', 'Asia/Tokyo'], ['Sydney', 'Australia/Sydney']].map(([c, z]) => el('li', {}, el('span', {}, c), el('b', {}, d.toLocaleString([], { timeZone: z, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })))))) };
  } });
tool({ id: 'number-base', name: 'Number bases', desc: 'Binary, octal, decimal and hex side by side, bit by bit.', icon: 'hash', cat: 'dev', words: 'binary hexadecimal convert bits', sample: '255', noCopy: true, line: true, hint: 'A number', opts: [{ id: 'from', label: 'Your number is', choices: [['10', 'Decimal'], ['2', 'Binary'], ['8', 'Octal'], ['16', 'Hex']] }],
  fn(s, o) {
    s = s.trim().replace(/[\s_,]/g, ''); if (!s) return { info: 'Type a number.' }; let n; try { const neg = s.startsWith('-'); s = s.replace(/^-/, '').replace(/^0[xbo]/i, m => o.from === '10' ? m : ''); if (!s) throw 0; n = BigInt({ 2: '0b', 8: '0o', 16: '0x', 10: '' }[o.from] + s); if (neg) n = -n; } catch { throw new Problem('That number doesn’t fit the chosen base.'); }
    const abs = n < 0n ? -n : n, bin = abs.toString(2), wide = Math.max(8, Math.ceil(bin.length / 8) * 8), extra = [['Bits needed', bin.length], ['Base 36', n.toString(36).toUpperCase()]]; if (n > 31n && n < 1114112n && !(n >= 0xd800n && n < 0xe000n)) extra.push(['As a character', String.fromCodePoint(Number(n))]);
    return { node: el('div', { class: 'stack' }, facts([['Decimal', n], ['Hex', n.toString(16).toUpperCase()], ['Octal', n.toString(8)], ['Binary', n.toString(2)], ...extra]), wide <= 64 ? el('h3', {}, 'Bit by bit') : null, wide <= 64 ? el('div', { class: 'bits' }, [...bin.padStart(wide, '0')].map((b, i) => el('span', { class: b === '1' ? 'on' : null }, b, el('small', {}, wide - 1 - i)))) : null) };
  } });
const CLAIMS = { iss: 'Issued by', sub: 'About', aud: 'Meant for', exp: 'Expires', nbf: 'Valid from', iat: 'Issued', jti: 'Token ID', scope: 'Allows', email: 'Email', name: 'Name', role: 'Role', roles: 'Roles' };
tool({ id: 'jwt', name: 'JWT reader', desc: 'See what’s inside a JSON web token, in plain words.', icon: 'key-round', cat: 'dev', words: 'token decode bearer claims', private: true, hint: 'Paste a token', about: 'This only reads the token. It doesn’t check its signature, and nothing you paste is saved.',
  example: () => { const e = x => toBase64(new TextEncoder().encode(JSON.stringify(x))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), t = Math.floor(Date.now() / 1000); return `${e({ alg: 'HS256', typ: 'JWT' })}.${e({ sub: 'user-1042', name: 'Sam Lee', role: 'editor', iss: 'https://example.com', iat: t, exp: t + 3600 })}.ZXhhbXBsZS1zaWduYXR1cmU`; },
  fn(s) {
    s = s.trim().replace(/^Bearer\s+/i, ''); if (!s) return ''; const p = s.split('.'); if (p.length < 2) throw new Problem('That isn’t a JWT: it needs parts separated by dots.');
    const part = x => { try { return JSON.parse(new TextDecoder().decode(fromBase64(x))); } catch { throw new Problem('That token couldn’t be read.'); } }, h = part(p[0]), b = part(p[1]), a = JSON.stringify(h, null, 2), c = JSON.stringify(b, null, 2), gone = b.exp && b.exp * 1000 < Date.now();
    const say = (k, v) => ['exp', 'iat', 'nbf'].includes(k) && typeof v === 'number' ? `${new Date(v * 1000).toLocaleString()} (${ago(v * 1000 - Date.now())})` : typeof v === 'object' ? JSON.stringify(v) : String(v);
    return { text: `Header\n${a}\n\nContents\n${c}`, info: b.exp ? `${gone ? 'Expired' : 'Expires'} ${ago(b.exp * 1000 - Date.now())}` : 'No expiry date', node: el('div', { class: 'stack' },
      el('div', { class: `badge ${gone ? 'no' : 'yes'}` }, icon(gone ? 'x' : 'clock'), gone ? 'This token has expired' : b.exp ? 'Still in date' : 'Never expires'), h.alg === 'none' ? el('div', { class: 'badge no' }, icon('info'), 'It isn’t signed, so anyone could have made it') : null,
      el('p', { class: 'token' }, el('span', { class: 'k' }, p[0]), '.', el('span', { class: 's' }, p[1]), p[2] ? '.' : '', el('span', { class: 'n' }, p[2] || '')), facts(Object.entries(b).map(([k, v]) => [CLAIMS[k] || k, say(k, v)])), el('h3', {}, 'Header'), el('pre', {}, paintJson(a)), el('h3', {}, 'Contents'), el('pre', {}, paintJson(c))) };
  } });

/* ---------- security ---------- */
/* An even random number below n. */
function below(n) { const a = new Uint32Array(1), top = Math.floor(2 ** 32 / n) * n; do crypto.getRandomValues(a); while (a[0] >= top); return a[0] % n; }
const hexOf = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const subtle = () => { if (!globalThis.crypto?.subtle) throw new Problem('This browser only allows encryption on secure pages. Open the app from its folder or over https.'); return crypto.subtle; };
tool({ id: 'hash-text', name: 'Hash text', desc: 'SHA fingerprints of a text, with a secret key or a match check.', icon: 'hash', cat: 'security', words: 'sha256 sha1 sha512 checksum hmac', private: true, noCopy: true, example: 'The quick brown fox', opts: [{ id: 'as', label: 'Written as', choices: [['hex', 'Hex'], ['b64', 'Base64']] }, { id: 'key', label: 'Secret key, for HMAC (optional)', type: 'password' }, { id: 'want', label: 'Should match (optional)', type: 'text' }],
  async fn(s, o) {
    const b = new TextEncoder().encode(s), sign = async a => o.key ? subtle().sign('HMAC', await subtle().importKey('raw', new TextEncoder().encode(o.key), { name: 'HMAC', hash: a }, false, ['sign']), b) : subtle().digest(a, b), w = o.want.trim();
    const l = await Promise.all(['SHA-256', 'SHA-384', 'SHA-512', 'SHA-1'].map(async a => { const h = await sign(a); return [`${o.key ? 'HMAC ' : ''}${a}`, o.as === 'hex' ? hexOf(h) : toBase64(new Uint8Array(h))]; })), hit = w && l.find(x => o.as === 'hex' ? x[1] === w.toLowerCase() : x[1] === w);
    return { node: el('div', { class: 'stack' }, w ? el('div', { class: `badge ${hit ? 'yes' : 'no'}` }, icon(hit ? 'check' : 'x'), hit ? `It matches the ${hit[0]}` : 'It doesn’t match any of these') : null, facts(l, 'wide')), info: `${plural(b.length, 'byte')}. SHA-1 is only for old systems.` };
  } });
tool({ id: 'check-file', name: 'Check a file', desc: 'Get a file’s SHA-256 to confirm it’s genuine.', icon: 'shield-check', cat: 'security', words: 'checksum hash verify download', each: true, private: true, verb: 'Check', opts: [{ id: 'kind', label: 'Fingerprint', choices: [['SHA-256', 'SHA-256'], ['SHA-512', 'SHA-512'], ['SHA-1', 'SHA-1']] }, { id: 'want', label: 'What it should be (optional)', type: 'text', hint: 'Paste it from the website' }], about: 'Download pages often print a SHA-256. If yours is the same, the file arrived whole and unchanged.',
  async run(f, o) { const w = o.want.trim().toLowerCase(), kind = { 40: 'SHA-1', 64: 'SHA-256', 128: 'SHA-512' }[w.length] || o.kind, h = hexOf(await subtle().digest(kind, await f.arrayBuffer())); return [make(`${f.name}.${kind.replace('-', '').toLowerCase()}.txt`, `${h}  ${f.name}\n`, w ? (w === h ? `✓ Match. ${kind}: ${h}` : `✗ Doesn’t match. This file is ${h}`) : `${kind}: ${h}`)]; } });

/* Locked files: "DSH1", 16-byte salt, 12-byte IV, then AES-256-GCM data. The key comes
   from the password with PBKDF2 (SHA-256, 600,000 rounds). */
const MAGIC = 'DSH1';
async function keyFrom(password, salt) { const s = subtle(), k = await s.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']); return s.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); }
tool({ id: 'lock-file', name: 'Lock a file', desc: 'Encrypt any file with a password.', icon: 'lock', cat: 'security', words: 'encrypt protect aes', each: true, private: true, verb: 'Lock', opts: [{ id: 'pw', label: 'Password', type: 'password', strong: true }, { id: 'pw2', label: 'Password again', type: 'password' }], about: 'If you forget the password, the file can’t be recovered by anyone. Open locked files with “Unlock a file”.',
  async run(f, o) {
    if (o.pw.length < 8) throw new Problem('Use a password of at least 8 characters.'); if (o.pw !== o.pw2) throw new Problem('The two passwords are different.');
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    return [make(`${f.name}.locked`, new Blob([MAGIC, salt, iv, await subtle().encrypt({ name: 'AES-GCM', iv }, await keyFrom(o.pw, salt), await f.arrayBuffer())]))];
  } });
tool({ id: 'unlock-file', name: 'Unlock a file', desc: 'Open a file locked with this app.', icon: 'lock-open', cat: 'security', words: 'decrypt', accept: ['locked'], each: true, private: true, verb: 'Unlock', opts: [{ id: 'pw', label: 'Password', type: 'password' }],
  async run(f, o) {
    const b = await bytes(f); if (new TextDecoder().decode(b.subarray(0, 4)) !== MAGIC) throw new Problem('This file wasn’t locked with this app.');
    const key = await keyFrom(o.pw, b.slice(4, 20));
    try { return [make(f.name.replace(/\.locked$/i, ''), await subtle().decrypt({ name: 'AES-GCM', iv: b.slice(20, 32) }, key, b.slice(32)))]; } catch { throw new Problem('Wrong password, or the file has been changed.'); }
  } });

/* ---------- utilities ---------- */
tool({ id: 'zip', name: 'Make a ZIP', desc: 'Pack several files into one ZIP.', icon: 'archive', cat: 'utils', words: 'compress archive', multi: true, verb: 'Make ZIP', opts: [{ id: 'name', label: 'Name', type: 'text', value: 'files' }, { id: 'level', label: 'Squeeze', value: '6', choices: [['1', 'Fast'], ['6', 'Normal'], ['9', 'Smallest']] }],
  about: 'Photos, videos and PDFs are already squeezed, so a ZIP keeps them together more than it shrinks them.',
  async run(files, o) { const b = await zipOf(files.map(f => ({ name: f.name, blob: f })), +o.level), was = files.reduce((n, f) => n + f.size, 0); return [make(`${o.name.trim().replace(/[\\/:*?"<>|]/g, '-').replace(/\.zip$/i, '') || 'files'}.zip`, b, `${plural(files.length, 'file')}${b.size < was * 0.98 ? ` · ${Math.round((1 - b.size / was) * 100)}% smaller` : ''}`)]; } });
tool({ id: 'unzip', name: 'Open a ZIP', desc: 'Unpack a ZIP and take out what you need.', icon: 'package-open', cat: 'utils', words: 'extract unpack archive', accept: ['zip'], verb: 'Open',
  async run([f], o, step) {
    await need('zip'); let z; try { z = await JSZip.loadAsync(await f.arrayBuffer()); } catch (e) { throw new Problem(/encrypt/i.test(e.message) ? 'This ZIP is password-protected.' : 'This ZIP is damaged.'); }
    const list = Object.values(z.files).filter(x => !x.dir), out = []; let total = 0;
    if (list.length > 2000) throw new Problem('This ZIP holds more than 2,000 files.');
    for (const [i, x] of list.entries()) { const b = await x.async('blob'); if ((total += b.size) > 1.5e9) throw new Problem('This ZIP unpacks to more than 1.5 GB.'); out.push(make(x.name.split('/').pop(), b, x.name.includes('/') ? x.name : '')); await step(i + 1, list.length); }
    if (!out.length) throw new Problem('This ZIP is empty.'); return out;
  } });
