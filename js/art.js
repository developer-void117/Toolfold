'use strict';
/* The drawings: coloured file icons, and one picture for each tool. All are made from the shapes below. */
{
  const INK = {
    red: ['#ff8272', '#d92a2b'], blue: ['#6ba1ff', '#2150dd'], green: ['#45d695', '#0a8250'], violet: ['#c09bff', '#7038de'], pink: ['#ff9bc8', '#d23a80'], amber: ['#ffcf5c', '#e88a0c'],
    orange: ['#ffa966', '#dd5312'], teal: ['#4fd8cb', '#0c7f80'], cyan: ['#62cdf7', '#1378b8'], slate: ['#93a2bd', '#4d5b77'], night: ['#4a5875', '#222b40'], paper: ['#ffffff', '#dde5f5'], sky: ['#9fd6ff', '#ffe3c4'],
  };
  const FILE = { PDF: 'red', DOC: 'blue', XLS: 'green', CSV: 'green', ODS: 'green', JSON: 'teal', YAML: 'orange', MP3: 'pink', WAV: 'violet', M4A: 'pink', OGG: 'teal', SQL: 'teal', JPG: 'violet', PNG: 'pink', WEBP: 'cyan', GIF: 'pink', SVG: 'amber', ICO: 'cyan', HEIC: 'violet', TXT: 'slate', MD: 'night', ZIP: 'amber', HTML: 'orange', PPT: 'orange', CODE: 'teal', LOCK: 'night', MP4: 'blue', MOV: 'violet', WEBM: 'teal', MKV: 'slate' };
  const NAME = { DOCX: 'DOC', XLSX: 'XLS', TSV: 'CSV', PPTX: 'PPT', LOCKED: 'LOCK', AVIF: 'WEBP', AAC: 'M4A', OPUS: 'OGG', FLAC: 'WAV', BMP: 'JPG', HEIF: 'HEIC', M4V: 'MP4' };
  let count = 0;

  const at = (x, y, turn, body, k = 1) => `<g transform="translate(${x} ${y}) rotate(${turn})${k === 1 ? '' : ` scale(${k})`}">${body}</g>`;
  const box = (x, y, w, h, r, fill, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${more}/>`;
  const dot = (x, y, r, fill, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${more}/>`;
  const line = (d, colour = '#fff', w = 2.6, more = '') => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}" ${more}/>`;
  const shape = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
  const word = (x, y, s, t, fill = '#fff', more = '') => `<text x="${x}" y="${y}" font-size="${s}" text-anchor="middle" fill="${fill}" ${more}>${t}</text>`;

  /* What is drawn on a file, in an area 22 wide and 16 high. */
  const lines = (c = '#fff') => line('M0 2h13M0 8h22M0 14h17', c);
  const cells = c => box(0, 0, 22, 16, 2.5, c) + line('M0 5.6h22M0 10.8h22M7.6 0v16M14.8 0v16', '#00000038', 1.4);
  const view = () => dot(5, 3.5, 3.2, '#ffe28a') + shape('M0 16l7-8 4.5 4.5L16 6l6 7v3z', '#fff');
  const play = () => shape('M5-1l14 9-14 9z', '#fff', 'stroke="#fff" stroke-width="2" stroke-linejoin="round"');
  const tune = () => line('M7 14V1.500L18-1v12.500', '#fff', 2.600) + dot(4.200, 14, 3.200, '#fff') + dot(15.200, 11.700, 3.200, '#fff');
  const INSIDE = {
    MP3: tune, WAV: tune, M4A: tune, OGG: tune,
    PDF: () => box(0, 0, 9, 9, 2, '#fff') + line('M13 1.5h9M13 7h9M0 14h22'), DOC: lines, TXT: () => word(6, 14, 17, 'T') + line('M14 3h8M14 8.5h8M14 14h8', '#fff', 2.2), XLS: () => cells('#fff'), CSV: () => cells('#fff'), ODS: () => cells('#fff'),
    JPG: view, PNG: view, WEBP: view, GIF: view, SVG: view, HEIC: view, MP4: play, MOV: play, WEBM: play, MKV: play, ICO: () => shape('M11-1l3 6.3 7 .8-5.200 4.700 1.500 6.800L11 13.200 4.700 16.600l1.500-6.800L1 5.100l7-.8z', '#fff'),
    MD: () => word(11, 15, 19, '#'), JSON: () => word(11, 14, 18, '{ }'), YAML: () => word(11, 14, 18, '- :'), HTML: () => word(11, 13, 15, '&lt;/&gt;'), CODE: () => line('M1 2l6 6-6 6M11 14h10', '#fff', 3),
    ZIP: () => [0, 4, 8].map(y => box(8, y, 4, 2.6, 0.6, '#fff') + box(11, y + 2, 4, 2.6, 0.6, '#fff')).join('') + box(8, 12, 7, 6, 2, '#fff'), PPT: () => shape('M10 0a8 8 0 1 0 8 8h-8z', '#fff') + shape('M13-2a7 7 0 0 1 7 7h-7z', '#ffffffb0'),
    LOCK: () => box(4, 6, 14, 11, 3, '#fff') + line('M7 6V3.500a4 4 0 0 1 8 0V6', '#fff', 2.400),
  };

  function draw(size, scene) {
    const id = `a${count++}-`, used = new Set();
    const ink = name => { used.add(name); return `url(#${id}${name})`; };
    /* A coloured file, 34 by 43. */
    const file = (kind, x, y, turn = 0, k = 1) => {
      const label = NAME[kind] || kind;
      return at(x, y, turn, shape('M6 2h17l11 11v26a5 5 0 0 1-5 5H5a5 5 0 0 1-5-5V8a6 6 0 0 1 6-6z', '#0a1230', 'opacity=".2" transform="translate(0 1.500)"')
        + shape('M6 0h17l11 11v27a5 5 0 0 1-5 5H5a5 5 0 0 1-5-5V6a6 6 0 0 1 6-6z', ink(FILE[label] || 'slate')) + shape('M23 0l11 11h-7a4 4 0 0 1-4-4z', '#ffffff80')
        + at(6, 12.5, 0, (INSIDE[label] || lines)()) + word(17, 39.5, label.length > 4 ? 7 : label.length > 3 ? 8.500 : 9.500, label), k);
    };
    /* A white page, w by h, with something on it. */
    const page = (x, y, turn, body = '', w = 34, h = 43, k = 1) => at(x, y, turn, box(0, 1.800, w, h, 5, '#0a1230', 'opacity=".2"') + box(0, 0, w, h, 5, ink('paper'), 'stroke="#23407826" stroke-width=".8"') + body, k);
    const text = (x, y, w, n, c = '#a9b7d1') => Array.from({ length: n }, (_, i) => box(x, y + i * 5.500, i === n - 1 ? w * 0.62 : w, 2.600, 1.300, c)).join('');
    /* A photo print. */
    const photo = (x, y, w, h, turn = 0, sky = 'cyan', hill = 'green') => at(x, y, turn, box(0, 1.800, w, h, 4, '#0a1230', 'opacity=".22"') + box(0, 0, w, h, 4, '#fff') + box(2.500, 2.500, w - 5, h - 5, 2.500, ink(sky))
      + dot(w * 0.3, h * 0.33, h * 0.11, '#fff3b8') + shape(`M2.500 ${h - 5}V${h * 0.78}L${w * 0.34} ${h * 0.5}L${w * 0.54} ${h * 0.72}L${w * 0.68} ${h * 0.56}L${w - 2.500} ${h * 0.82}V${h - 5}a2.500 2.500 0 0 1-2.500 2.500H5a2.500 2.500 0 0 1-2.500-2.500z`, ink(hill)));
    /* A round button holding an icon from the app's own set. */
    const badge = (name, x, y, r, colour) => dot(x, y + 1.500, r, '#0a1230', 'opacity=".25"') + dot(x, y, r, ink(colour), 'stroke="#fff" stroke-width="1.800"') + at(x - r * 0.58, y - r * 0.58, 0, `<g fill="none" stroke="#fff" stroke-width="2.600">${ICONS[name]}</g>`, r * 1.16 / 24);
    const lock = (x, y, turn, colour, open) => at(x, y, turn, line(open ? 'M6 13V8a6.500 6.500 0 0 1 12.600-2.200' : 'M6 13V8.500a6.500 6.500 0 0 1 13 0V13', ink('slate'), 4) + box(0, 13.500, 25, 19, 5, '#0a1230', 'opacity=".25"') + box(0, 12, 25, 19, 5, ink(colour)) + dot(12.500, 19.500, 2.800, '#fff') + box(11.300, 20, 2.400, 6, 1.200, '#fff'));
    const pen = (x, y, turn) => at(x, y, turn, shape('M0 0l4-9h-8z', '#ffe2bd') + shape('M0 0l1.500-3.500h-3z', '#2b3550') + box(-4, -30, 8, 21, 0, ink('amber')) + box(-4, -33, 8, 4, 0, '#c9d3e6') + box(-4, -38, 8, 6, 2.500, ink('pink')));
    const tile = (x, y, w, h, colour, body, turn = 0) => at(x, y, turn, box(0, 1.800, w, h, 6, '#0a1230', 'opacity=".22"') + box(0, 0, w, h, 6, ink(colour)) + body);
    const pair = (a, b) => file(a, 3, 5, -7, 0.88) + file(b, 35, 12, 5) + dot(25, 51, 8.200, '#0a1230', 'opacity=".25"') + dot(25, 49.800, 8.200, '#fff') + line('M21.300 49.800h7.400M25.600 46.600l3.200 3.200-3.200 3.200', '#2150dd', 2.400);
    const body = scene({ ink, file, page, text, photo, badge, lock, pen, tile, pair });
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', size); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'drawing');
    s.innerHTML = `<defs>${[...used].map(n => `<linearGradient id="${id}${n}" x2=".25" y2="1"><stop stop-color="${INK[n][0]}"/><stop offset="1" stop-color="${INK[n][1]}"/></linearGradient>`).join('')}</defs>${body}`;
    return s;
  }

  const pairs = {
    'pdf-to-word': ['PDF', 'DOC'], 'pdf-to-image': ['PDF', 'JPG'], 'pdf-to-text': ['PDF', 'TXT'], 'pdf-to-excel': ['PDF', 'XLS'], 'word-to-pdf': ['DOC', 'PDF'], 'convert-document': ['DOC', 'HTML'], 'markdown-to-word': ['MD', 'DOC'], 'markdown-to-pdf': ['MD', 'PDF'],
    'slides-to-text': ['PPT', 'TXT'], 'slides-to-pdf': ['PPT', 'PDF'], 'excel-to-pdf': ['XLS', 'PDF'], 'convert-image': ['JPG', 'PNG'], 'image-to-pdf': ['JPG', 'PDF'], spreadsheet: ['XLS', 'CSV'], 'json-csv': ['JSON', 'CSV'], 'json-yaml': ['JSON', 'YAML'], 'file-base64': ['PNG', 'CODE'], 'video-to-gif': ['MP4', 'GIF'], 'json-more': ['JSON', 'CODE'],
  };
  const GO = (a, x, y, r, c = 'blue') => at(x, y, r, line('M0 0h11M6.500-4.500L11 0 6.500 4.500', a.ink(c), 3.800)), screen = (a, x, y, w, h, c, body = '') => a.tile(x, y, w, h, 'night', box(4, 4, w - 8, h - 8, 3, a.ink(c)) + body), bars = (a, x, y, l, c, w = 4.200, g = 7) => l.map((h, i) => box(x + i * g, y - h / 2, w, h, w / 2, a.ink(Array.isArray(c) ? c[i % c.length] : c))).join('');
  const scenes = {
    'crop-pdf': a => a.page(17, 7, 0, a.text(8, 11, 22, 5), 38, 46) + line('M23 2v44h44M5 15h44v43', a.ink('blue'), 4.600),
    'sheet-pdf': a => a.page(7, 6, 0, [[4, 4, 'red'], [31, 4, 'amber'], [4, 25, 'green'], [31, 25, 'blue']].map(([x, y, c]) => box(x, y, 23, 17, 3, a.ink(c)) + line(`M${x + 5} ${y + 6}h13M${x + 5} ${y + 11}h8`, '#fff', 2.200)).join(''), 58, 46),
    'stamp-pdf': a => a.page(15, 4, 0, box(6, 6, 30, 6, 2, a.ink('blue')) + a.text(6, 17, 30, 4) + box(6, 41, 18, 5, 2, a.ink('amber')), 42, 51) + a.badge('hash', 58, 45, 10, 'red'),
    'tidy-pdf': a => a.file('PDF', 8, 6, -6, 1.050) + at(47, 8, 28, box(-3, -4, 6, 26, 3, a.ink('amber')) + shape('M-9 21h18l4 20h-26z', a.ink('cyan')) + line('M-5 29v11M0 29v11M5 29v11', '#ffffff90', 1.800)),
    'size-pdf': a => box(8, 5, 34, 47, 4, 'none', 'stroke="#8ea4d0" stroke-width="2.200" stroke-dasharray="4 3.500"') + a.file('PDF', 34, 14, 0, 0.9) + GO(a, 15, 20, 40),
    'mix-pdf': a => a.page(5, 10, -10, box(6, 7, 20, 6, 2, a.ink('red')) + a.text(6, 18, 20, 4), 32, 42) + a.page(35, 4, 10, box(6, 7, 20, 6, 2, a.ink('blue')) + a.text(6, 18, 20, 4), 32, 42) + a.badge('shuffle', 36, 46, 11, 'green'),
    'pdf-pictures': a => a.file('PDF', 4, 5, -6, 1.050) + a.photo(29, 23, 40, 31, 5, 'cyan', 'green'),
    'compare-pdf': a => a.page(4, 6, -4, a.text(5, 7, 21, 6) + box(3, 16.500, 25, 6.500, 2, '#ff827299'), 32, 46) + a.page(37, 4, 4, a.text(5, 7, 21, 6) + box(3, 27, 25, 6.500, 2, '#45d695aa'), 32, 46) + a.badge('search', 36.500, 45, 10.500, 'red'),
    'photo-effects': a => a.photo(5, 10, 40, 34, -8, 'paper', 'slate') + a.photo(25, 14, 42, 36, 6, 'orange', 'pink') + at(56, 10, 0, shape('M0-9l2.600 6.400L9 0 2.600 2.600 0 9l-2.600-6.400L-9 0l6.400-2.600z', a.ink('amber'))),
    'remove-background': a => box(6, 5, 60, 48, 7, '#e9eefa') + [0, 1, 2, 3, 4].flatMap(x => [0, 1, 2, 3].filter(y => (x + y) % 2).map(y => box(6 + x * 12, 5 + y * 12, 12, 12, 0, '#c2cde4'))).join('') + shape('M20 53c0-13 7-19 16-19s16 6 16 19z', a.ink('violet')) + dot(36, 22, 10.500, a.ink('orange')) + a.badge('eraser', 59, 45, 10, 'pink'),
    'hide-in-photo': a => a.photo(5, 6, 60, 46, -2, 'sky', 'cyan') + at(24, 15, -2, [0, 1, 2, 3].flatMap(x => [0, 1, 2].map(y => box(x * 7, y * 7, 7, 7, 0, ['#2a3350', '#4a5a86', '#7d8fc0', '#39456d'][(x * 3 + y * 5) % 4]))).join('')) + a.badge('eye-off', 58, 44, 10.500, 'night'),
    'caption-image': a => a.photo(5, 5, 60, 47, 0, 'orange', 'violet') + box(11, 34, 48, 13, 3, '#0b1020', 'opacity=".72"') + word(35, 44, 10.500, 'HELLO', '#fff') ,
    'frame-image': a => box(3, 4, 66, 51, 9, a.ink('violet')) + at(11, 12, 0, box(0, 2, 50, 36, 5, '#0a1230', 'opacity=".35"') + box(0, 0, 50, 36, 5, '#fff') + dot(6, 5, 1.700, '#ff5f57') + dot(11, 5, 1.700, '#febc2e') + dot(16, 5, 1.700, '#28c840') + box(4, 10, 42, 22, 2.500, a.ink('cyan')) + shape('M4 29l13-11 9 8 6-5 14 9v0a2.500 2.500 0 0 1-2.500 2H6.500a2.500 2.500 0 0 1-2.500-2z', a.ink('green'))),
    'split-image': a => [0, 1, 2].flatMap(x => [0, 1, 2].map(y => box(8 + x * 19.500, 3 + y * 18.500, 17, 16, 3.500, a.ink([['cyan', 'cyan', 'teal'], ['cyan', 'violet', 'violet'], ['amber', 'cyan', 'violet']][x][y])))).join('') ,
    'make-gif': a => a.photo(3, 12, 32, 27, -8, 'cyan', 'green') + a.photo(12, 8, 32, 27, 0, 'amber', 'orange') + a.photo(22, 6, 32, 27, 8, 'sky', 'pink') + a.tile(28, 32, 40, 23, 'pink', word(20, 17, 15.500, 'GIF')),
    'gif-frames': a => a.file('GIF', 3, 6, -6, 1) + [0, 1, 2].map(i => a.photo(33 + i * 5, 6 + i * 13, 29, 22, 0, ['cyan', 'amber', 'sky'][i], ['green', 'orange', 'violet'][i])).join(''),
    'ascii-art': a => a.photo(3, 9, 34, 40, -4, 'sky', 'violet') + a.tile(33, 8, 36, 44, 'night', ['.:-=+', ':=*#+', '=#@@#', '+@@#*'].map((t, i) => word(18, 13 + i * 9, 8.600, t, [INK.cyan[0], INK.green[0], INK.amber[0], INK.pink[0]][i], 'letter-spacing=".6"')).join('')),
    'edit-audio': a => a.tile(4, 10, 64, 34, 'night', bars(a, 7, 17, [8, 17, 25, 14, 22, 28, 12, 7], ['slate', 'pink', 'pink', 'pink', 'pink', 'pink', 'slate', 'slate'])) + line('M19 6v43M53 6v43', a.ink('amber'), 3.600) + a.badge('scissors', 58, 46, 10, 'blue'),
    'join-audio': a => a.tile(3, 7, 34, 26, 'violet', bars(a, 5, 13, [7, 14, 9, 16], 'paper', 3.600, 6.800)) + a.tile(35, 26, 34, 26, 'teal', bars(a, 5, 13, [12, 8, 16, 7], 'paper', 3.600, 6.800)) + a.badge('plus', 36.500, 30, 9.500, 'blue'),
    'edit-video': a => screen(a, 4, 9, 50, 38, 'blue', shape('M20 12l12 7-12 7z', '#fff', 'stroke="#fff" stroke-width="2" stroke-linejoin="round"')) + a.badge('rotate-cw', 57, 15, 10.500, 'amber') + a.badge('scissors', 53, 45, 10.500, 'pink'),
    'video-frames': a => a.tile(3, 6, 66, 22, 'night', [6, 27, 48].map((x, i) => box(x, 4, 17, 14, 2, a.ink(['cyan', 'violet', 'amber'][i]))).join('')) + a.photo(18, 22, 38, 31, -4, 'cyan', 'violet') + a.badge('download', 57, 47, 9.500, 'green'),
    record: a => a.tile(4, 6, 58, 41, 'night', box(5, 5, 48, 31, 3, a.ink('cyan')) + box(10, 11, 22, 4, 2, '#ffffff90') + box(10, 18, 14, 4, 2, '#ffffff60')) + dot(56, 43, 12.500, '#fff') + dot(56, 43, 9, a.ink('red')) + box(26, 48, 14, 6, 2, '#8ea4d0'),
    money: a => a.tile(4, 17, 52, 32, 'green', dot(26, 16, 9, '#ffffff38') + word(26, 21.500, 15, '$') + dot(7, 7, 2.200, '#ffffff80') + dot(45, 25, 2.200, '#ffffff80'), -5) + [0, 1, 2].map(i => dot(56, 46 - i * 7, 11.500, a.ink('amber'), 'stroke="#fff3cf" stroke-width="1.600"')).join('') + line('M56 26.500v11M52.500 32h7', '#fff', 2.400),
    calculator: a => a.tile(15, 3, 42, 53, 'night', box(5, 5, 32, 13, 3, a.ink('cyan')) + word(30, 15.500, 11, '42') + [0, 1, 2].flatMap(y => [0, 1, 2].map(x => box(5 + x * 11.500, 23 + y * 9.500, 9, 7, 2.200, x === 2 ? a.ink(y === 2 ? 'orange' : 'blue') : '#c9d3e8'))).join('')),
    timer: a => box(31, 1, 10, 7, 2, a.ink('slate')) + box(52, 8, 8, 6, 2, a.ink('slate'), 'transform="rotate(42 56 11)"') + dot(36, 33, 23.500, a.ink('orange')) + dot(36, 33, 17.500, '#fff') + shape('M36 33V18a15 15 0 0 1 13 22.500z', a.ink('amber')) + line('M36 33V21', INK.night[1], 3.400) + dot(36, 33, 3, INK.night[1]),
    'world-clock': a => dot(29, 29, 23, a.ink('blue')) + shape('M13 17c7-3 9 3 16 2s6-9 12-7l5 6c-6 2-4 8-10 9s-6 9-11 8-3-7-8-8-6-3-6-6z', a.ink('green')) + dot(51, 41, 15, '#fff') + dot(51, 41, 12, a.ink('paper'), `stroke="${INK.night[0]}" stroke-width="2.600"`) + line('M51 34v7l5 3', INK.red[1], 2.800),
    random: a => a.tile(5, 16, 34, 34, 'red', [[9, 9], [25, 9], [17, 17], [9, 25], [25, 25]].map(([x, y]) => dot(x, y, 3.200, '#fff')).join(''), -10) + a.tile(38, 6, 30, 30, 'blue', [[8, 8], [15, 15], [22, 22]].map(([x, y]) => dot(x, y, 3, '#fff')).join(''), 12),
    health: a => shape('M36 54C14 39 6 30 6 19A14 14 0 0 1 36 14 14 14 0 0 1 66 19c0 11-8 20-30 35z', a.ink('red')) + line('M8 29h15l5-10 7 20 6-13 3 3h20', '#fff', 3.600),
    barcode: a => a.page(5, 10, 0, [[5, 3], [10, 1.600], [14, 4], [20, 1.600], [24, 3], [30, 1.600], [34, 4.500], [41, 1.600], [45, 3], [51, 4]].map(([x, w]) => box(x, 6, w, 22, 0.600, '#1d2939')).join('') + word(30, 36.500, 7.500, '4 006381 3', '#1d2939'), 61, 40) + box(3, 25, 66, 3.200, 1.600, a.ink('red')),
    invoice: a => a.page(13, 3, 0, box(6, 6, 13, 9, 2.500, a.ink('blue')) + box(25, 7, 13, 4, 2, '#a9b7d1') + a.text(6, 21, 19, 4) + a.text(31, 21, 7, 4, '#c8d2e6') + box(25, 43, 13, 5, 2, a.ink('green')), 44, 53) + a.badge('check', 59, 45, 10.500, 'green'),
    'fancy-text': a => a.tile(4, 8, 30, 30, 'pink', word(15, 23.500, 23, 'A', '#fff', 'font-family="Georgia,serif" font-style="italic"'), -6) + a.tile(37, 4, 30, 30, 'violet', word(15, 23, 22, 'B', '#fff', 'font-family="Georgia,serif"'), 5) + dot(36, 41, 14.500, a.ink('amber'), 'stroke="#fff" stroke-width="2"') + word(36, 48, 20, 'c'),
    'text-codes': a => a.tile(4, 9, 64, 41, 'night', [[8, 5], [16, 5], [24, 5]].map(([x]) => dot(x + 2, 13, 3, INK.amber[0])).join('') + box(33, 10.500, 11, 5, 2.500, INK.cyan[0]) + box(47, 10.500, 11, 5, 2.500, INK.cyan[0]) + box(8, 26, 11, 5, 2.500, INK.pink[0]) + dot(26, 28.500, 3, INK.green[0]) + dot(34, 28.500, 3, INK.green[0]) + box(41, 26, 11, 5, 2.500, INK.pink[0])),
    'tidy-text': a => a.page(6, 6, -4, a.text(6, 8, 30, 7), 42, 48) + at(53, 16, 20, shape('M0-13l3.600 9.400L13 0 3.600 3.600 0 13l-3.600-9.400L-13 0l9.400-3.600z', a.ink('amber'))) + at(56, 43, 0, shape('M0-8l2.200 5.800L8 0 2.200 2.200 0 8l-2.200-5.800L-8 0l5.800-2.200z', a.ink('pink'))),
    'number-words': a => a.tile(4, 5, 34, 28, 'blue', word(17, 20, 18, '12')) + a.tile(20, 29, 49, 25, 'orange', word(24.500, 17, 13.500, 'twelve')),
    'sample-data': a => a.page(5, 7, 0, [0, 1, 2].map(i => dot(10, 10 + i * 13, 4.500, a.ink(['pink', 'cyan', 'amber'][i])) + box(19, 7 + i * 13, 22, 3, 1.500, '#8f9fbf') + box(19, 12 + i * 13, 14, 2.600, 1.300, '#c3cee2')).join(''), 48, 44) + a.badge('wand-sparkles', 57, 44, 11, 'violet'),
    'clean-table': a => at(5, 6, 0, box(0, 1.800, 54, 44, 6, '#0a1230', 'opacity=".2"') + box(0, 0, 54, 44, 6, a.ink('paper')) + shape('M6 0h42a6 6 0 0 1 6 6v7H0V6a6 6 0 0 1 6-6z', a.ink('green')) + line('M0 23h54M0 33.500h54M18 13v31M36 13v31', '#b9c7de', 1.600) + box(1, 23.800, 52, 9, 0, '#ff827255') + line('M5 28.300h44', INK.red[1], 2.200)) + a.badge('check', 58, 45, 11, 'green'),
    chart: a => a.page(5, 5, 0, [[7, 14, 'cyan'], [18, 23, 'green'], [29, 18, 'amber'], [40, 32, 'pink']].map(([x, h, c]) => box(x, 42 - h, 8, h, 2.500, a.ink(c))).join('') + line('M9 21l12-8 11 5L50 5', a.ink('blue'), 3.200), 59, 49),
    statistics: a => a.tile(4, 6, 64, 46, 'teal', shape('M5 37C19 37 20 10 32 10S45 37 59 37z', '#ffffff55') + line('M5 37C19 37 20 10 32 10S45 37 59 37', '#fff', 3) + line('M32 10v28', INK.amber[0], 3, 'stroke-dasharray="4 3"')),
    'format-code': a => a.tile(4, 6, 62, 45, 'night', [[7, 9, 16, 'pink'], [13, 17, 28, 'cyan'], [13, 25, 20, 'green'], [7, 33, 10, 'pink']].map(([x, y, w, c]) => box(x, y, w, 4, 2, INK[c][0])).join('')) + a.badge('wand-sparkles', 59, 44, 11, 'orange'),
    'code-image': a => box(3, 4, 66, 51, 9, a.ink('orange')) + a.tile(11, 11, 50, 36, 'night', dot(6, 6, 1.800, '#ff5f57') + dot(11.500, 6, 1.800, '#febc2e') + dot(17, 6, 1.800, '#28c840') + box(6, 13, 18, 3.500, 1.700, INK.violet[0]) + box(11, 20, 26, 3.500, 1.700, INK.green[0]) + box(6, 27, 12, 3.500, 1.700, INK.cyan[0])),
    lookup: a => a.tile(5, 5, 44, 49, 'blue', box(6, 0, 3, 49, 0, '#0002') + word(27, 21, 15, '404') + line('M15 30h24M15 37h16', '#ffffffa0', 2.800)) + line('M57 45l9 9', a.ink('night'), 6) + dot(50, 37, 11.500, '#d8ecff', 'opacity=".92"') + dot(50, 37, 11.500, 'none', `stroke="${INK.amber[1]}" stroke-width="4"`),
    cron: a => at(5, 7, 0, box(0, 2, 46, 42, 7, '#0a1230', 'opacity=".2"') + box(0, 0, 46, 42, 7, a.ink('paper')) + shape('M7 0h32a7 7 0 0 1 7 7v5H0V7a7 7 0 0 1 7-7z', a.ink('violet')) + [0, 1, 2].flatMap(c => [0, 1].map(r => box(7 + c * 11.500, 18 + r * 11, 7.500, 7.500, 2, (c + r) % 2 ? INK.violet[0] : '#c5d0e6'))).join('')) + dot(52, 41, 14.500, '#fff') + dot(52, 41, 12, a.ink('teal')) + line('M52 34v7l5 3', '#fff', 2.800),
    subnet: a => line('M36 20v11M36 31H14v8M36 31h22v8M36 31v8', '#8ea4d0', 3) + a.tile(22, 3, 28, 19, 'blue', dot(7, 9.500, 2.200, '#fff') + line('M13 9.500h9', '#fff', 2.600)) + [3, 26, 49].map((x, i) => a.tile(x, 37, 20, 17, ['green', 'amber', 'pink'][i], dot(10, 8.500, 2.600, '#fff'))).join(''),
    'css-maker': a => box(5, 7, 40, 40, 12, a.ink('pink'), 'transform="rotate(-6 25 27)"') + box(23, 14, 42, 38, 13, '#ffffff', 'opacity=".45"') + box(23, 14, 42, 38, 13, 'none', 'stroke="#fff" stroke-width="2"') + word(44, 40, 21, '{ }', INK.blue[1]) ,
    'lock-text': a => shape('M10 6h42a7 7 0 0 1 7 7v20a7 7 0 0 1-7 7H27L15 51V40h-5a7 7 0 0 1-7-7V13a7 7 0 0 1 7-7z', a.ink('cyan')) + line('M13 18h30M13 27h18', '#fff', 3.600) + a.lock(43, 25, 5, 'violet'),
    totp: a => a.tile(17, 2, 36, 55, 'night', box(3.500, 5, 29, 44, 3, a.ink('blue')) + word(18, 23, 11, '482') + word(18, 35, 11, '913') + box(8, 41, 20, 3.500, 1.700, '#ffffff50') + box(8, 41, 12, 3.500, 1.700, INK.green[0])) + a.badge('shield-check', 56, 44, 10.500, 'green'),
    'key-pair': a => [['amber', 4, 9, -8], ['cyan', 13, 31, 8]].map(([c, x, y, r]) => at(x, y, r, dot(10, 9, 9.500, a.ink(c)) + dot(8, 9, 3.200, '#fff') + box(18, 6, 34, 6.500, 2, a.ink(c)) + box(38, 11, 5, 7, 1.500, a.ink(c)) + box(46, 11, 5, 5, 1.500, a.ink(c)))).join(''),
    'merge-pdf': a => a.file('PDF', 6, 11, -14, 0.9) + a.file('PDF', 36, 4, 14, 0.9) + a.badge('plus', 36, 44, 11, 'blue'),
    'split-pdf': a => at(17, 3, -5, box(0, 0, 34, 22, 5, a.ink('red')) + at(6, 6, 0, INSIDE.PDF())) + at(22, 32, 5, box(0, 1.500, 34, 22, 5, '#0a1230', 'opacity=".2"') + box(0, 0, 34, 22, 5, a.ink('red')) + word(17, 15, 11, 'PDF')) + line('M6 29.500h60', '#8ea4d0', 2, 'stroke-dasharray="4 4"') + a.badge('scissors', 61, 29.500, 9.500, 'amber'),
    'compress-pdf': a => a.file('PDF', 22, 9, 0, 0.84) + [[6, 6, 45], [66, 6, 135], [66, 54, 225], [6, 54, 315]].map(([x, y, r]) => at(x, y, r, line('M0 0h12M7-5l5.500 5-5.500 5', a.ink('blue'), 4.200))).join(''),
    'watermark-pdf': a => a.page(17, 4, 0, a.text(6, 7, 26, 7), 38, 50) + at(36, 30, -24, box(-29, -10, 58, 20, 4, '#fff', 'opacity=".75"') + box(-29, -10, 58, 20, 4, 'none', `stroke="${INK.red[1]}" stroke-width="3"`) + word(0, 5.500, 15, 'DRAFT', INK.red[1])),
    'number-pdf': a => a.page(8, 10, -8, '', 32, 42) + a.page(20, 6, 0, a.text(6, 7, 22, 4), 34, 45) + a.badge('hash', 52, 45, 11, 'blue') + word(37, 46, 11, '3', '#2b3a5c'),
    'pdf-details': a => a.file('PDF', 9, 6, -6) + at(37, 26, 14, shape('M0 7L8 0h20a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4H8L0 15z', a.ink('amber')) + dot(8, 11, 2.600, '#fff') + line('M15 7.500h11M15 14h8', '#fff', 2.600)),
    'organise-pdf': a => [['1', 6, 4, 0], ['3', 6, 32, 0], ['4', 44, 32, 0]].map(([n, x, y]) => at(x, y, 0, box(0, 0, 22, 25, 4, a.ink('red')) + word(11, 18, 15, n))).join('') + box(44, 4, 22, 25, 4, 'none', 'stroke="#8ea4d0" stroke-width="2" stroke-dasharray="4 3.500"') + at(28, 9, 12, box(0, 2, 22, 25, 4, '#0a1230', 'opacity=".25"') + box(0, 0, 22, 25, 4, a.ink('amber')) + word(11, 18, 15, '2')),
    'sign-pdf': a => a.page(12, 5, -4, a.text(6, 7, 26, 3) + line('M6 38c4-12 7-12 6-4s4 2 6-2 3 5 7 1 4-2 7-1', a.ink('blue'), 2.800), 38, 48) + a.pen(48, 42, 32),
    'read-scan': a => a.page(15, 5, 0, a.text(7, 9, 28, 6, '#7d8dad'), 42, 50) + box(10, 25, 52, 12, 0, a.ink('cyan'), 'opacity=".35"') + box(8, 35, 56, 3.400, 1.700, a.ink('cyan')) + line('M6 14V8a5 5 0 0 1 5-5h6M55 3h6a5 5 0 0 1 5 5v6M66 46v6a5 5 0 0 1-5 5h-6M17 57h-6a5 5 0 0 1-5-5v-6', a.ink('blue'), 3.800),
    'protect-pdf': a => a.file('PDF', 10, 5, -6, 1.08) + a.lock(39, 23, 4, 'amber'),
    'unlock-pdf': a => a.file('PDF', 10, 5, -6, 1.08) + a.lock(39, 23, 4, 'green', true),
    'redact-pdf': a => a.page(15, 4, 0, a.text(6, 7, 29, 7), 42, 51) + box(19, 20, 25, 7.500, 1.500, '#111827') + box(31, 31.500, 24, 7.500, 1.500, '#111827') + a.badge('eraser', 58, 47, 10, 'red'),
    'reduce-image': a => box(5, 5, 48, 38, 5, 'none', 'stroke="#8ea4d0" stroke-width="2" stroke-dasharray="4 3.500"') + a.photo(35, 28, 32, 27, 0) + line('M14 14l14 11M28.500 17v8.500h-9', a.ink('violet'), 4),
    'reduce-video': a => a.tile(5, 7, 54, 42, 'night', [6, 15, 24, 33].map(y => box(4, y, 5, 5, 1.200, '#ffffffa0') + box(45, y, 5, 5, 1.200, '#ffffffa0')).join('') + box(12, 5, 30, 32, 3, a.ink('violet')) + shape('M22 14l12 7-12 7z', '#fff', 'stroke="#fff" stroke-width="2" stroke-linejoin="round"')) + a.badge('minimize-2', 57, 45, 11, 'blue'),
    'resize-image': a => a.photo(12, 9, 48, 40, 0, 'cyan', 'violet') + [[12, 9], [60, 9], [12, 49], [60, 49]].map(([x, y]) => box(x - 4.500, y - 4.500, 9, 9, 2.500, '#fff', `stroke="${INK.blue[1]}" stroke-width="2.600"`)).join(''),
    'watermark-image': a => a.photo(7, 7, 56, 44, -3, 'orange', 'violet') + dot(47, 37, 12, '#fff', 'opacity=".92"') + dot(47, 37, 8.500, 'none', `stroke="${INK.violet[1]}" stroke-width="2.400"`) + line('M50 34a4.300 4.300 0 1 0 0 6', a.ink('violet'), 2.600),
    'clean-image': a => a.photo(5, 13, 46, 38, -5) + at(41, 6, 6, shape('M13 0a13 13 0 0 1 13 13c0 9-13 21-13 21S0 22 0 13A13 13 0 0 1 13 0z', a.ink('red')) + dot(13, 12.500, 5, '#fff')) + line('M40 45L67 8', '#fff', 7) + line('M40 45L67 8', a.ink('night'), 3.600),
    favicon: a => a.tile(5, 7, 62, 46, 'night', box(3, 13, 56, 30, 4, '#fff') + dot(8, 6.500, 2, '#ff7a70') + dot(14.500, 6.500, 2, '#ffd05a') + dot(21, 6.500, 2, '#4fd697')) + at(24, 24, 0, shape('M12 0l3.600 7.400 8.100 1-6 5.600 1.600 8L12 18.100 4.700 22l1.600-8-6-5.600 8.100-1z', a.ink('amber'))),
    'photo-editor': a => a.photo(5, 5, 50, 40, -3, 'sky', 'violet') + a.tile(33, 25, 34, 30, 'night', line('M6 8h22M6 15h22M6 22h22', '#ffffff50', 2.400) + dot(20, 8, 3.400, INK.amber[0]) + dot(11, 15, 3.400, INK.pink[0]) + dot(23, 22, 3.400, INK.cyan[0])),
    palette: a => a.photo(12, 3, 46, 32, 0, 'sky', 'pink') + ['pink', 'amber', 'cyan', 'violet'].map((c, i) => dot(14 + i * 14.700, 46, 8.300, a.ink(c), 'stroke="#fff" stroke-width="2"')).join(''),
    'join-image': a => a.photo(3, 9, 34, 40, -3, 'cyan', 'green') + a.photo(36, 9, 34, 40, 3, 'orange', 'violet') + a.badge('plus', 36.500, 46, 10, 'blue'),
    'table-editor': a => at(5, 6, 0, box(0, 1.800, 56, 44, 6, '#0a1230', 'opacity=".2"') + box(0, 0, 56, 44, 6, a.ink('paper')) + shape('M6 0h44a6 6 0 0 1 6 6v7H0V6a6 6 0 0 1 6-6z', a.ink('green')) + line('M0 23h56M0 33.500h56M19 13v31M37.500 13v31', '#b9c7de', 1.600) + box(19.800, 23.800, 17, 9, 0, '#45d69560')) + a.pen(42, 46, 38),
    'json-format': a => a.tile(9, 4, 54, 51, 'night', [[6, 8, 10, 'amber'], [12, 15.500, 24, 'cyan'], [12, 23, 32, 'pink'], [18, 30.500, 22, 'green'], [12, 38, 16, 'cyan']].map(([x, y, w, c]) => box(x, y, w, 3.600, 1.800, INK[c][0])).join('')) + a.badge('braces', 59, 46, 10.500, 'teal'),
    'word-count': a => a.page(8, 5, -4, a.text(6, 8, 28, 6), 40, 48) + a.tile(32, 27, 36, 25, 'blue', word(18, 18, 16, '123')),
    'change-case': a => a.tile(4, 6, 36, 44, 'violet', word(18, 33, 32, 'A')) + a.tile(37, 20, 31, 34, 'amber', word(15.500, 24, 27, 'a')),
    'clean-lines': a => a.page(6, 6, 0, [['pink', 32], ['amber', 26], ['green', 19], ['cyan', 12]].map(([c, w], i) => box(7, 8 + i * 9.500, w, 5, 2.500, a.ink(c))).join(''), 46, 47) + at(58, 8, 0, line('M4 2v38M-4 31l8 9 8-9', a.ink('blue'), 5)),
    'compare-text': a => a.page(4, 6, -4, a.text(5, 7, 21, 6) + box(3, 16.500, 25, 6.500, 2, '#ff827299'), 32, 46) + a.page(37, 4, 4, a.text(5, 7, 21, 6) + box(3, 16.500, 25, 6.500, 2, '#45d695aa'), 32, 46),
    'find-replace': a => a.page(7, 5, -4, a.text(6, 8, 30, 7) + box(5, 17.500, 20, 7, 2, '#ffcf5ccc'), 42, 49) + line('M53 42l12 12', a.ink('night'), 7) + dot(44, 32, 13.500, '#d8ecff', 'opacity=".9"') + dot(44, 32, 13.500, 'none', `stroke="${INK.blue[1]}" stroke-width="4"`) + word(44, 37, 14, 'ab', INK.blue[1]),
    'markdown-preview': a => a.tile(4, 6, 36, 47, 'night', word(11, 18, 16, '#', INK.amber[0]) + line('M19 12.500h11M7 24h22M7 31h16M7 38h20', '#ffffff80', 2.600)) + a.page(34, 9, 4, box(6, 7, 20, 5, 2.500, a.ink('blue')) + a.text(6, 17, 22, 4), 34, 43),
    extract: a => a.page(6, 5, -4, a.text(6, 8, 28, 7), 40, 48) + a.tile(33, 6, 34, 21, 'blue', word(17, 16.500, 19, '@'), 4) + a.tile(30, 32, 38, 21, 'green', at(9, 0.500, 0, `<g fill="none" stroke="#fff" stroke-width="2.600">${ICONS.link}</g>`, 0.84)),
    base64: a => a.tile(5, 5, 62, 49, 'night', ['0110100', '1001011', '0011010'].map((t, i) => word(31, 16 + i * 12.500, 11.500, t, [INK.cyan[0], INK.green[0], INK.amber[0]][i], 'letter-spacing="1"')).join('')),
    'url-code': a => a.tile(4, 9, 64, 25, 'paper', dot(11, 12.500, 5, a.ink('green')) + box(21, 10.500, 34, 4, 2, '#a9b7d1')) + a.tile(27, 28, 38, 26, 'cyan', word(19, 18.500, 16, '%20')) + a.badge('link', 17, 43, 11, 'blue'),
    regex: a => a.tile(5, 8, 62, 44, 'teal', word(31, 32, 32, '.*?')) + dot(61, 11, 7, a.ink('amber'), 'stroke="#fff" stroke-width="1.800"') + line('M58 11l2.200 2.200 4-4.500', '#fff', 2.200),
    timestamp: a => dot(33, 31.500, 25, '#0a1230', 'opacity=".2"') + dot(33, 29.500, 25, a.ink('cyan')) + dot(33, 29.500, 19, '#fff') + line('M33 17.500v12l8 5', INK.night[1], 3.800) + a.badge('refresh-cw', 58, 46, 10, 'orange'),
    'number-base': a => a.tile(4, 5, 34, 25, 'blue', word(17, 18, 16, '255')) + a.tile(27, 30, 41, 24, 'green', word(20.500, 17, 15, '0xFF')) + a.tile(42, 6, 25, 20, 'amber', word(12.500, 15, 13, '01')),
    jwt: a => at(5, 13, -5, box(0, 2, 62, 34, 8, '#0a1230', 'opacity=".2"') + box(0, 0, 62, 34, 8, a.ink('night')) + [['pink', 5, 14], ['violet', 22, 20], ['cyan', 45, 12]].map(([c, x, w]) => box(x, 9, w, 6, 3, INK[c][0])).join('') + line('M5 24h34', '#ffffff55', 3)) + a.badge('key-round', 57, 44, 11, 'amber'),
    password: a => a.tile(4, 11, 64, 25, 'violet', [11, 23, 35, 47].map(x => word(x, 21.500, 24, '*')).join('')) + a.badge('shuffle', 55, 43, 11.500, 'green'),
    uuid: a => a.tile(6, 8, 60, 43, 'blue', box(6, 7, 21, 27, 4, '#ffffff38') + at(6.500, 10, 0, `<g fill="none" stroke="#fff" stroke-width="2">${ICONS.fingerprint}</g>`, 0.83) + line('M33 11h20M33 19h15M33 27h18', '#fff', 3)),
    'hash-text': a => a.page(5, 6, -5, a.text(6, 8, 24, 6), 36, 46) + a.tile(31, 16, 36, 36, 'pink', word(18, 29, 32, '#')),
    'check-file': a => a.page(7, 5, -4, a.text(6, 8, 26, 6), 38, 48) + at(33, 15, 0, shape('M17 0l17 6v12c0 11-8 18-17 21C8 36 0 29 0 18V6z', a.ink('green')) + line('M9.500 18.500l5.500 5.500 10-11', '#fff', 4)),
    'lock-file': a => a.file('DOC', 9, 5, -6, 1.08) + a.lock(39, 23, 4, 'pink'),
    'unlock-file': a => a.file('DOC', 9, 5, -6, 1.08) + a.lock(39, 23, 4, 'green', true),
    'qr-code': a => a.page(12, 5, 0, [[5, 5], [29, 5], [5, 29]].map(([x, y]) => box(x, y, 14, 14, 3.500, a.ink('blue')) + box(x + 3, y + 3, 8, 8, 2, '#fff') + box(x + 5, y + 5, 4, 4, 1, INK.blue[1])).join('') + [[29, 29], [36, 29], [32.500, 34], [39, 36], [29, 39], [36, 40], [21.500, 8], [21.500, 15], [8, 22], [21.500, 22], [30, 22], [39, 22], [21.500, 32], [21.500, 39]].map(([x, y]) => box(x, y, 4, 4, 1.200, INK.teal[1])).join(''), 48, 48),
    units: a => at(2, 36, -24, box(0, 2, 70, 20, 4, '#0a1230', 'opacity=".2"') + box(0, 0, 70, 20, 4, a.ink('amber')) + line('M8 0v9M16 0v6M24 0v9M32 0v6M40 0v9M48 0v6M56 0v9M63 0v6', '#7a4300', 2.200)) + a.badge('refresh-cw', 57, 45, 10, 'blue'),
    colour: a => `<g style="isolation:isolate">${dot(27, 23, 17, '#ff5c7a')}${dot(45, 23, 17, '#3f8cff', 'opacity=".85"')}${dot(36, 38, 17, '#ffce3d', 'opacity=".85"')}</g>`,
    dates: a => at(9, 7, 0, box(0, 2, 52, 46, 7, '#0a1230', 'opacity=".2"') + box(0, 0, 52, 46, 7, a.ink('paper')) + shape('M7 0h38a7 7 0 0 1 7 7v7H0V7a7 7 0 0 1 7-7z', a.ink('red')) + line('M14-4v9M38-4v9', INK.night[0], 4) + [0, 1, 2, 3].flatMap(c => [0, 1].map(r => box(7 + c * 10.300, 19.500 + r * 11.500, 7, 7, 2, c === 2 && r === 1 ? INK.blue[1] : '#bccae2'))).join('')),
    percent: a => at(10, 27, -18, shape('M0 12L14 0h34a6 6 0 0 1 6 6v18a6 6 0 0 1-6 6H14L0 18z', '#0a1230', 'opacity=".2" transform="translate(0 2)"') + shape('M0 12L14 0h34a6 6 0 0 1 6 6v18a6 6 0 0 1-6 6H14L0 18z', a.ink('green')) + dot(12, 15, 3.400, '#fff') + word(34, 24, 25, '%')),
    zip: a => a.page(13, 2, -6, a.text(5, 6, 18, 3), 28, 34) + a.file('PDF', 36, 1, 8, 0.78) + at(5, 20, 0, shape('M5 0h17l6 6h29a5 5 0 0 1 5 5v19a5 5 0 0 1-5 5H5a5 5 0 0 1-5-5V5a5 5 0 0 1 5-5z', a.ink('amber')) + [6, 11, 16, 21].map((y, i) => box(i % 2 ? 31 : 27, y, 5, 3.600, 1, '#fff')).join('') + box(26.500, 26, 10, 7, 2.500, '#fff')),
    unzip: a => shape('M10 20h17l6 6h29v27H10z', INK.amber[1]) + a.file('DOC', 11, 1, -9, 0.78) + a.file('JPG', 34, 2, 9, 0.78) + shape('M9 31h58a3 3 0 0 1 3 4l-5 17a5 5 0 0 1-5 4H10a5 5 0 0 1-5-4L3 35a3 3 0 0 1 3-4z', a.ink('amber')) + line('M30 47l6-6 6 6M36 41.500v10', '#fff', 3),
  };

  window.sheet = kind => el('span', { class: 'sheet-icon' }, draw('-1 -1 36 46', a => a.file((kind || 'file').toUpperCase().slice(0, 6), 0, 0)));
  window.art = t => el('span', { class: 'art' }, draw('0 0 72 60', pairs[t.id] ? a => a.pair(...pairs[t.id]) : scenes[t.id] || (a => a.file({ pdf: 'PDF', docs: 'DOC', images: 'JPG', data: 'XLS', text: 'TXT' }[t.cat] || 'CODE', 19, 8))));
  window.ART_IDS = [...Object.keys(pairs), ...Object.keys(scenes)];
}
