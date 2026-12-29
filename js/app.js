'use strict';
/* The page around the tools: menu, dashboard, search and the shared tool layouts. */
{
  const main = $('main');
  const DESKTOP = window.DOCSHIFT; // set by the Windows app
  let handoff = null;    // files chosen before a tool was opened
  let leave = null;      // clean-up for the page being left
  const QUICK = ['pdf-to-word', 'word-to-pdf', 'slides-to-pdf', 'reduce-image', 'reduce-video', 'merge-pdf', 'sign-pdf', 'excel-to-pdf', 'read-scan', 'convert-image', 'compress-pdf', 'resize-image', 'remove-background', 'edit-audio', 'invoice'];
  /* The converter on the home page. to: [tool, name, format, what it is, preset option]. also: [tool, name]. */
  const FROM = [
    { name: 'PDF', kind: 'PDF', note: 'Fixed pages, looks the same everywhere', ext: ['pdf'],
      to: [['pdf-to-word', 'Word', 'DOC', 'A document you can edit'], ['pdf-to-image', 'JPG pictures', 'JPG', 'One picture per page', 'jpg'], ['pdf-to-image', 'PNG pictures', 'PNG', 'Sharpest, larger files', 'png'], ['pdf-to-excel', 'Excel', 'XLS', 'Only the tables, if it has any'], ['pdf-to-text', 'Plain text', 'TXT', 'Just the words']],
      also: [['compress-pdf', 'Smaller'], ['sign-pdf', 'Signed'], ['merge-pdf', 'Merged'], ['split-pdf', 'Split'], ['protect-pdf', 'Locked'], ['redact-pdf', 'Blacked out']] },
    { name: 'Word', kind: 'DOC', note: 'A .docx document', ext: ['docx'],
      to: [['word-to-pdf', 'PDF', 'PDF', 'Ready to send or print'], ['convert-document', 'Markdown', 'MD', 'Plain text with formatting marks', 'md'], ['convert-document', 'Web page', 'HTML', 'Opens in any browser', 'html'], ['convert-document', 'Plain text', 'TXT', 'Just the words', 'txt']] },
    { name: 'Picture', kind: 'JPG', note: 'JPG, PNG, WebP, iPhone HEIC and more', ext: PICS,
      to: [['convert-image', 'JPG', 'JPG', 'Small, opens everywhere', 'jpg'], ['convert-image', 'PNG', 'PNG', 'Exact, keeps transparency', 'png'], ['convert-image', 'WebP', 'WEBP', 'Usually the smallest', 'webp'], ['image-to-pdf', 'PDF', 'PDF', 'All pictures in one file'], ['read-scan', 'Text', 'TXT', 'Reads the words in the picture', 'txt']],
      also: [['reduce-image', 'Smaller'], ['resize-image', 'Resized'], ['photo-editor', 'Cropped'], ['clean-image', 'Without location']] },
    { name: 'Spreadsheet', kind: 'XLS', note: 'Excel, CSV or OpenDocument', ext: SHEETS,
      to: [['excel-to-pdf', 'PDF', 'PDF', 'With its colours and borders'], ['spreadsheet', 'Excel', 'XLS', 'An .xlsx workbook', 'xlsx'], ['spreadsheet', 'CSV', 'CSV', 'Opens in any table app', 'csv'], ['spreadsheet', 'JSON', 'JSON', 'Data for code', 'json'], ['spreadsheet', 'OpenDocument', 'ODS', 'For LibreOffice', 'ods']],
      also: [['table-editor', 'Edited']] },
    { name: 'Video', kind: 'MP4', note: 'MP4, MOV, WebM and MKV', ext: FILMS, to: [['reduce-video', 'Smaller MP4', 'MP4', 'Plays on any phone or computer']] },
    { name: 'Text or Markdown', kind: 'MD', note: '.txt and .md files', ext: ['md', 'txt'],
      to: [['convert-document', 'PDF', 'PDF', 'Ready to send or print', 'pdf'], ['convert-document', 'Word', 'DOC', 'A document you can edit', 'docx'], ['convert-document', 'Web page', 'HTML', 'Opens in any browser', 'html']] },
    { name: 'Web page', kind: 'HTML', note: 'Saved .html files', ext: ['html'],
      to: [['convert-document', 'PDF', 'PDF', 'Ready to send or print', 'pdf'], ['convert-document', 'Word', 'DOC', 'A document you can edit', 'docx'], ['convert-document', 'Markdown', 'MD', 'Plain text with formatting marks', 'md'], ['convert-document', 'Plain text', 'TXT', 'Just the words', 'txt']] },
    { name: 'PowerPoint', kind: 'PPT', note: 'A .pptx presentation', ext: ['pptx'], to: [['slides-to-pdf', 'PDF', 'PDF', 'Looks the same on any device'], ['slides-to-text', 'Plain text', 'TXT', 'The words from every slide']] },
  ];
  let start = false;     // begin converting as soon as the tool opens
  const open = (t, files, now = false) => { handoff = files || null; start = now; const to = `#/t/${t.id}`; location.hash === to ? route() : location.hash = to; };

  function card(t) {
    const star = iconButton(isFavourite(t.id) ? 'Remove from favourites' : 'Add to favourites', 'star', () => {
      toggleFavourite(t.id); star.classList.toggle('on', isFavourite(t.id));
    }, { class: `icon star${isFavourite(t.id) ? ' on' : ''}` });
    return el('li', {}, el('a', { href: `#/t/${t.id}` }, art(t), el('b', {}, t.name), el('span', { class: 'desc' }, t.desc)), star);
  }
  const cards = list => el('ul', { class: 'cards' }, list.map(card));

  function menu() {
    const here = location.hash || '#/';
    for (const a of document.querySelectorAll('#menu a')) {
      if (a.hash === here || (a.hash === '#/all' && /^#\/[tc]\//.test(here))) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    }
  }

  /* Tabs over a grid of cards. */
  function browser() {
    const grid = el('div', {});
    const tabs = [['Popular', () => QUICK.map(byId)], ...Object.entries(CATS).map(([id, [name]]) => [name, () => TOOLS.filter(t => t.cat === id)])];
    if (favourites().length) tabs.unshift(['Favourites', () => favourites().map(byId).filter(Boolean)]);
    const bar = el('div', { class: 'tabs', role: 'group', aria: { label: 'Kind of tool' } }, tabs.map(([name, list]) => {
      const b = el('button', { type: 'button', onclick: () => { for (const x of bar.children) x.setAttribute('aria-pressed', x === b); grid.replaceChildren(cards(list())); } }, name);
      b.setAttribute('aria-pressed', name === 'Popular');
      return b;
    }));
    grid.append(cards(QUICK.map(byId)));
    return el('section', { class: 'browse' }, el('div', { class: 'browse-head' }, el('h2', {}, 'Tools'), bar), grid);
  }

  /* ---------- pages ---------- */
  const head = (title, text, ...extra) => el('header', { class: 'band' }, el('div', { class: 'words' }, el('h1', {}, title), text && el('p', {}, text)), ...extra);

  function chooser(onfiles, { accept, multi = true, label, id = 'picker' }) {
    const input = el('input', { type: 'file', multiple: multi, accept: accept || '', hidden: true, id, onchange: () => { if (input.files.length) onfiles([...input.files]); input.value = ''; } });
    return [button(label || (multi ? 'Choose files' : 'Choose a file'), () => input.click(), { class: 'solid' }), input];
  }
  const fan = kinds => el('div', { class: `fan n${kinds.length}` }, kinds.map(k => sheet(k)));
  const dropCard = (onfiles, { title, text, ...o }) => el('div', { class: 'drop' }, fan(o.kinds || []), el('div', { class: 'say' }, el('h2', {}, title), el('p', {}, text)), chooser(onfiles, o));

  /* The file's icon, swapped for a small picture of what's inside when there is one. */
  const seen = new WeakMap();
  function badge(name, blob, note) {
    const box = sheet(extOf(name) || 'file'), e = extOf(name);
    if (!blob || blob.size > 4e7 || !['pdf', 'jpg', 'png', 'webp', 'gif', 'svg', 'avif', 'bmp'].includes(e)) return box;
    if (!seen.has(blob)) seen.set(blob, small(blob, e).catch(() => null));
    seen.get(blob).then(r => { if (!r) return; box.replaceWith(el('img', { class: e === 'pdf' ? 'thumb tall' : 'thumb', alt: '', src: r.url })); if (note) note.append(` · ${r.what}`); });
    return box;
  }
  async function small(blob, e) {
    let c, what;
    if (e === 'pdf') {
      await need('pdfjs');
      const pdf = await pdfjsLib.getDocument({ data: await bytes(blob), isEvalSupported: false, useSystemFonts: true, verbosity: 0 }).promise;
      try { what = plural(pdf.numPages, 'page'); const p = await pdf.getPage(1), v = p.getViewport({ scale: 1 }); c = await drawPage(p, 130 / Math.max(v.width, v.height)); } finally { pdf.destroy(); }
    } else { const i = await loadImage(new File([blob], `x.${e}`, { type: MIME[e] || blob.type })), k = Math.min(1, 130 / Math.min(i.width, i.height)); what = `${i.width} × ${i.height}`; c = paint(i, i.width * k, i.height * k); }
    return { url: c.toDataURL('image/webp', 0.8), what };
  }

  let boardFiles = null; // takes files dropped on the home page
  function studio() {
    let from = FROM[0], to = from.to[0], files = null;
    const fits = ([id]) => { const t = byId(id); return !files || files.length < 2 || t.multi || t.each; };
    const zone = el('div', { class: 'zone' }), form = el('div', { class: 'form' });
    const pickers = chooser(receive, { label: 'Choose files' });

    /* A button that opens a list of formats. */
    function picker(id, label, now, list, choose) {
      const line = (x, tag, props) => el(tag, props, sheet(x.kind), el('span', {}, el('b', {}, x.name), el('small', {}, x.note)));
      const menu = el('ul', { class: 'menu', hidden: true }, list.map(x => {
        const b = line(x, 'button', { type: 'button', onclick: () => { choose(x.value); $(`#${id}`, form).focus(); } });
        if (x.value === now.value) b.setAttribute('aria-current', 'true');
        return el('li', {}, b);
      }));
      const b = line(now, 'button', { type: 'button', class: 'format', id, onclick: () => show(menu.hidden) });
      b.append(icon('chevron-right')); b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-label', `${label} ${now.name}`);
      const box = el('div', { class: 'picker' }, el('span', { class: 'label' }, label), b, menu);
      const show = on => {
        menu.hidden = !on; b.setAttribute('aria-expanded', on);
        if (on) { ($('[aria-current]', menu) || $('button', menu)).focus({ preventScroll: true }); menu.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
      };
      box.addEventListener('focusout', e => { if (!box.contains(e.relatedTarget)) show(false); });
      box.addEventListener('keydown', e => {
        if (menu.hidden) return;
        const all = [...menu.querySelectorAll('button')], i = all.indexOf(document.activeElement);
        if (e.key === 'Escape') { show(false); b.focus(); }
        else if (e.key === 'ArrowDown') all[(i + 1) % all.length].focus();
        else if (e.key === 'ArrowUp') all[(i - 1 + all.length) % all.length].focus();
        else return;
        e.preventDefault();
      });
      return box;
    }
    const asFrom = f => ({ name: f.name, kind: f.kind, note: f.note, value: f }), asTo = r => ({ name: r[1], kind: r[2], note: r[3], value: r });
    function convert() {
      const t = byId(to[0]), o = t.opts?.[0];
      if (to[4] && o) store.set('opts.' + t.id, { ...store.get('opts.' + t.id, {}), [o.id]: to[4] });
      open(t, files, !!files);
    }
    /* The same pair the other way round, when there is one. */
    const reverse = () => { for (const f of FROM) if (f.kind === to[2] && f !== from) { const r = f.to.find(x => x[2] === from.kind); if (r) return [f, r]; } return null; };
    function draw() {
      const back = reverse(), also = (from.also || []).filter(fits);
      const swap = iconButton(back ? `Swap: ${to[1]} to ${from.name}` : 'Swap', 'arrow-down', () => { [from, to] = back; files = null; draw(); $('.swap', form).focus(); }, { class: 'icon swap', disabled: !back });
      form.replaceChildren(...[
        picker('from', 'Convert from', asFrom(from), FROM.map(asFrom), f => { if (files && !files.every(x => f.ext.includes(extOf(x.name)))) files = null; from = f; to = f.to.find(fits); draw(); }),
        swap,
        picker('to', 'To', asTo(to), from.to.filter(fits).map(asTo), r => { to = r; draw(); }),
        also.length ? el('div', { class: 'also' }, el('span', { class: 'label' }, 'Or make it'), also.map(([id, name]) => el('button', { type: 'button', title: byId(id).desc, onclick: () => open(byId(id), files) }, name))) : null,
        button(files ? `Convert to ${to[1]}` : `Open ${byId(to[0]).name}`, convert, { class: files ? 'solid run' : 'run' }, 'arrow-right'),
      ].filter(Boolean));
      if (files) zone.replaceChildren(el('div', { class: 'held' }, el('h2', {}, plural(files.length, 'file') + ' ready'),
        el('ul', { class: 'rows' }, files.map((f, i) => el('li', {}, badge(f.name, f), el('div', { class: 'grow' }, el('b', { title: f.name }, f.name), el('small', {}, size(f.size))),
          iconButton(`Remove ${f.name}`, 'x', () => { files = files.filter((_, n) => n !== i); if (!files.length) files = null; draw(); })))), el('div', {}, button('Add more', () => pickers[1].click(), {}, 'plus'))), pickers[1]);
      else zone.replaceChildren(fan([from.kind, to[2], from.kind === 'JPG' || to[2] === 'JPG' ? 'PDF' : 'JPG']), el('h2', {}, 'Drop your files here'), el('p', {}, 'PDF, Word, Excel, pictures and more'), ...pickers);
      root.dataset.from = from.kind;
    }
    const root = el('section', { class: 'studio' }, zone, form);
    leave = () => { boardFiles = null; };
    boardFiles = list => {
      const all = [...(files || []), ...list];
      const f = FROM.find(r => all.every(x => r.ext.includes(extOf(x.name))));
      if (!f) return suggest(list);
      files = all;
      if (f !== from || !fits(to)) { from = f; to = f.to.find(fits); }
      draw(); scrollTo({ top: 0, behavior: 'smooth' });
    };
    draw();
    return root;
  }
  const getApp = () => el('section', { class: 'get-app' }, el('img', { src: 'icon.svg', alt: '', width: 60, height: 60 }),
    el('div', { class: 'grow' }, el('h2', {}, 'Toolfold for Windows'), el('p', {}, `The same ${TOOLS.length} tools in an app of their own. Works offline.`)),
    el('a', { class: 'get solid', href: $('#get-app').href }, icon('download'), 'Download the app'));
  const home = () => el('div', { class: 'home' }, el('div', { class: 'hero' }, el('h1', {}, 'Your files, in any format.'), el('p', {}, 'Convert, shrink, sign and edit. Everything stays on your device.')),
    studio(), $('#get-app').hidden ? null : getApp(), browser());

  const pages = {
    '': home,
    all: () => el('div', {}, head('All tools', `${TOOLS.length} tools. Press Ctrl K anywhere to search.`), el('nav', { class: 'jump', aria: { label: 'Kinds of tools' } }, Object.entries(CATS).map(([id, [name, pic]]) => button(name, () => { const h = $(`#g-${id}`); h.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); h.focus({ preventScroll: true }); }, {}, pic))),
      Object.entries(CATS).map(([id, [name]]) => el('section', { class: 'group', id: `g-${id}`, tabIndex: -1 }, el('h2', {}, el('a', { href: `#/c/${id}` }, name)), el('ul', { class: 'cards small' }, TOOLS.filter(t => t.cat === id).map(card))))),
    favourites: () => el('div', {}, head('Favourites'), favourites().length ? cards(favourites().map(byId).filter(Boolean))
      : el('div', { class: 'empty wide' }, icon('star'), el('p', {}, 'Press the star on any tool to keep it here.'))),
    how: () => el('div', { class: 'read' }, head('How it works'),
      el('p', {}, 'Each tool is a small program that runs on your own device. Your file is read from your disk, changed in memory, and saved back to your disk. There is no server behind it, so contracts, IDs and private photos stay with you.'),
      el('h2', {}, 'What does the work'), el('p', {}, 'PDFs are read with PDF.js and edited with pdf-lib. Scans are read by Tesseract. Images are drawn on the browser’s own canvas, libheif opens iPhone photos, and Mediabunny reads and writes videos. Word files use mammoth and docx, spreadsheets use SheetJS, and locking files uses your browser’s built-in AES-256 encryption. All of it sits in the app’s folder, so it works offline.'),
      el('h2', {}, 'What is kept'), el('p', {}, 'Files you make, favourites, unfinished text and your last choices are stored on this device only. Passwords, and files from the Security, Protect PDF and Unlock PDF tools, are never stored. You can turn saving off or delete everything in ', el('a', { href: '#/settings' }, 'Settings'), '.'),
      el('h2', {}, 'What is counted'), el('p', {}, 'Nothing. There are no visitor counts, cookies or accounts. The tools are also blocked from connecting to the internet, so a mistake in one couldn’t send your file anywhere.' + (DESKTOP ? ' The app goes online only to look for a new version on GitHub: when you press Check for updates, or when it opens if you turn that on in Settings.' : ''))),
    settings() {
      const keep = el('input', { type: 'checkbox', id: 'keep', checked: store.get('keep', true), onchange: () => store.set('keep', keep.checked) });
      const theme = el('select', { id: 'theme', onchange: () => setTheme(theme.value) }, [['auto', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']].map(([v, t]) => el('option', { value: v }, t)));
      theme.value = themeChoice();
      return el('div', {}, head('Settings', DESKTOP ? `Toolfold for Windows, version ${DESKTOP.version}` : ''), el('div', { class: 'panel settings' },
        el('label', {}, el('span', {}, el('b', {}, 'Keep finished files'), el('small', {}, 'Stores what you make on this device. Files from the Security tools, Protect PDF and Unlock PDF are never kept.')), keep),
        el('label', {}, el('span', {}, el('b', {}, 'Theme')), theme),
        DESKTOP && (() => { const auto = el('input', { type: 'checkbox', id: 'autocheck', checked: store.get('autocheck', false), onchange: () => store.set('autocheck', auto.checked) }); return el('label', {}, el('span', {}, el('b', {}, 'Look for updates when Toolfold opens'), el('small', {}, 'Asks GitHub which version is newest. Nothing about you or your files is sent.')), auto); })(),
        el('div', {}, el('span', {}, el('b', {}, 'Delete everything saved'), el('small', {}, 'Files, favourites, drafts and choices.')), button('Delete', async () => {
          if (!await ask('Delete all recent files, favourites, drafts and choices?', 'Delete')) return;
          await saved.clear().catch(() => {}); recent.draw();
          for (const k of Object.keys(localStorage)) if (k.startsWith('docshift.')) localStorage.removeItem(k);
          location.hash = '#/'; location.reload();
        }))));
    },
  };

  /* ---------- recent files ---------- */
  let depth = 0; const over = on => document.body.classList.toggle('dragging', on);
  let dragged = null; // a recent file being pulled into a tool
  const recent = (() => {
    const box = $('#recent'), opener = $('#open-recent'), rows = new Map(), open_ = new Set(); let undo = null, first = true;
    const list = el('div', { class: 'recent-list' }), sum = el('small', {}), find = el('input', { type: 'search', placeholder: 'Find a file', aria: { label: 'Find a recent file' }, oninput: () => draw() });
    const clear = button('Clear all', async () => { if (await ask('Delete every recent file? Copies you downloaded are kept.', 'Delete')) { undo = null; await saved.clear(); draw(); } }, { class: 'quiet' });
    box.append(el('header', {}, el('div', { class: 'grow' }, el('h2', {}, 'Recent files'), sum), clear, iconButton('Close recent files', 'x', () => show(false))), find, list,
      el('p', { class: 'recent-foot' }, icon('shield-check'), el('span', {}, `The last ${KEEP_COUNT} files you made, kept only on this device.`)));
    const ago = t => { const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? 'Just now' : m < 60 ? `${m} min ago` : new Date(t).toLocaleString([], dayOf(t) === 'Earlier' ? { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' } : { hour: 'numeric', minute: '2-digit' }); };
    const dayOf = t => { const d = new Date().setHours(0, 0, 0, 0); return t >= d ? 'Today' : t >= d - 864e5 ? 'Yesterday' : 'Earlier'; };
    const asFile = f => new File([f.blob], f.name, { type: f.blob.type });
    const narrow = () => matchMedia('(max-width:700px)').matches;
    const actions = f => el('div', { class: 'acts' },
      canView(f.name) && iconButton(`View ${f.name}`, 'eye', () => view(f)), iconButton(`Download ${f.name}`, 'download', () => download(f.name, f.blob)),
      iconButton(`Use ${f.name} in another tool`, 'arrow-right', () => { if (narrow()) show(false); suggest([asFile(f)]); }),
      iconButton(`Delete ${f.name}`, 'trash-2', async () => { await saved.remove(f.id); undo = f; await draw(); $('.undone button', list)?.focus(); }));
    const drag = f => ({ draggable: true, ondragstart: e => { e.stopPropagation(); dragged = asFile(f); e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData('text/plain', f.name); }, ondragend: () => { dragged = null; depth = 0; over(false); } });
    function entry([f, ...older]) {
      const key = f.name + f.tool, act = () => canView(f.name) ? view(f) : download(f.name, f.blob);
      const more = older.length ? el('details', { open: open_.has(key), ontoggle: e => open_[e.target.open ? 'add' : 'delete'](key) }, el('summary', {}, plural(older.length, 'older version')), el('ul', {}, older.map(o => el('li', drag(o), el('small', { class: 'grow' }, `${ago(o.at)} · ${size(o.size)}`), actions(o))))) : null;
      return el('li', drag(f), el('div', { class: 'one' }, badge(f.name, f.blob), el('div', { class: 'grow' }, el('button', { type: 'button', class: 'name', title: f.name, onclick: act }, f.name), el('small', {}, [ago(f.at), size(f.size), byId(f.tool)?.name].filter(Boolean).join(' · ')), actions(f))), more);
    }
    let turn = 0;
    async function draw() {
      if (box.hidden) return; const me = ++turn, all = (await saved.all()).map(f => { if (!rows.has(f.id)) rows.set(f.id, f); return rows.get(f.id); }); if (me !== turn) return;
      const words = find.value.toLowerCase().split(/\s+/).filter(Boolean), some = all.filter(f => { const t = `${f.name} ${byId(f.tool)?.name || ''}`.toLowerCase(); return words.every(w => t.includes(w)); });
      const groups = new Map(); for (const f of some) { const k = f.name + f.tool; groups.has(k) ? groups.get(k).push(f) : groups.set(k, [f]); }
      const days = {}; for (const g of groups.values()) (days[dayOf(g[0].at)] ||= []).push(g);
      sum.textContent = all.length ? `${plural(all.length, 'file')}, ${size(all.reduce((n, f) => n + f.size, 0))}` : ''; clear.hidden = !all.length; find.hidden = all.length < 6 && !find.value;
      const at = list.scrollTop;
      list.replaceChildren(...[
        undo && el('div', { class: 'undone', role: 'status' }, el('span', { class: 'grow' }, `Deleted ${undo.name}`), button('Undo', async () => { const f = undo; undo = null; await saved.put(f); draw(); })),
        ...Object.entries(days).map(([d, gs]) => el('section', {}, el('h3', {}, d), el('ul', {}, gs.map(entry)))),
        !some.length && el('div', { class: 'none' }, all.length ? el('p', {}, 'No recent file has that name.') : !store.get('keep', true) ? el('p', {}, 'Keeping files is turned off. You can turn it on in ', el('a', { href: '#/settings' }, 'Settings'), '.') : [fan(['PDF', 'DOC', 'JPG']), el('b', {}, 'Nothing here yet'), el('p', {}, 'Files you make show up here, so you can download them again or drag them into another tool.')]),
      ].filter(Boolean)); list.scrollTop = at;
    }
    function show(on) {
      if (box.hidden === !on) return; box.hidden = !on; opener.setAttribute('aria-expanded', on); document.body.classList.toggle('with-recent', on);
      if (on) { opener.classList.remove('new'); undo = null; find.value = ''; draw(); $('header button.icon', box).focus({ preventScroll: true, focusVisible: false }); } else if (box.contains(document.activeElement) || document.activeElement === document.body) opener.focus({ preventScroll: true });
    }
    opener.onclick = () => show(box.hidden);
    addEventListener('keydown', e => { if (e.key === 'Escape' && !box.hidden && !e.defaultPrevented && !$('dialog[open]')) { e.preventDefault(); show(false); } });
    saved.changed = () => { if (box.hidden) opener.classList.add('new'); else draw(); };
    setInterval(() => { if (!box.hidden && !box.matches(':hover,:focus-within')) draw(); }, 60000);
    addEventListener('hashchange', () => { if (narrow()) show(false); });
    return { show, draw };
  })();

  /* ---------- tool layouts ---------- */
  function toolPage(t) {
    const star = button(isFavourite(t.id) ? 'Favourite' : 'Add to favourites', () => {
      toggleFavourite(t.id); star.classList.toggle('on', isFavourite(t.id)); star.lastChild.textContent = isFavourite(t.id) ? 'Favourite' : 'Add to favourites';
    }, { class: `star${isFavourite(t.id) ? ' on' : ''}` }, 'star');
    const root = el('div', { class: 'work' });
    const files = handoff; handoff = null;
    if (t.view) leave = t.view(root, files) || null;
    else if (t.fn) textTool(t, root, files);
    else fileTool(t, root, files);
    if (t.id !== store.get('recent', [])[0]) store.set('recent', [t.id, ...store.get('recent', []).filter(x => x !== t.id)].slice(0, 8));
    const top = head(t.name, t.desc, star); top.prepend(art(t));
    return el('div', { class: 'tool' }, el('nav', { class: 'trail', aria: { label: 'You are here' } }, el('a', { href: '#/all' }, 'All tools'), icon('chevron-right'), el('a', { href: `#/c/${t.cat}` }, CATS[t.cat][0])), top, root,
      t.about && !(t.run && !t.fn && !t.view) && el('p', { class: 'about' }, icon('info'), el('span', {}, t.about)));
  }

  function fileTool(t, root, first) {
    let items = [], busy = false, results = [], last = [];
    const accept = t.accept?.map(e => '.' + e).concat(t.accept.includes('jpg') ? '.jpeg' : [], t.accept.includes('html') ? '.htm' : []).join(',');
    const list = el('ul', { class: 'rows' }), status = el('p', { class: 'status', role: 'status' }), out = el('div', { class: 'results' });
    const meter = el('progress', { max: 1, value: 0, hidden: true });
    const go = button(t.verb || 'Convert', work, { class: 'solid go' });
    const fields = optionFields(t.opts || [], () => peek(), t.id);
    /* A live preview of what the settings do to the first file. */
    const peekBox = el('div', { class: 'peek', hidden: true }), memory = {}; let turn = 0, wait;
    function peek() {
      clearTimeout(wait); const me = ++turn; if (!t.peek || !items.length) { peekBox.hidden = true; return; }
      wait = setTimeout(async () => {
        let node = null; try { node = await t.peek(items, fields.read(), { set: fields.set, memory, current: () => me === turn && root.isConnected }); } catch (e) { if (!(e instanceof Problem)) console.warn(e); }
        if (me !== turn) return; peekBox.hidden = !node; if (node && peekBox.firstChild !== node) peekBox.replaceChildren(node);
      }, 160);
    }
    const add = files => {
      if (busy) return;
      const good = t.accept ? files.filter(f => t.accept.includes(extOf(f.name))) : files;
      if (good.length < files.length) toast(`${plural(files.length - good.length, 'file')} skipped: this tool takes ${t.accept.map(e => e.toUpperCase()).join(', ')}`);
      items = t.multi || t.each ? [...items, ...good] : good.slice(-1).concat(good.length ? [] : items);
      draw();
    };
    const move = (i, by) => { const [f] = items.splice(i, 1); items.splice(i + by, 0, f); draw(); };
    function draw() {
      list.replaceChildren(...items.map((f, i) => { const note = el('small', {}, size(f.size)); return el('li', {}, badge(f.name, f, note), el('div', { class: 'grow' }, el('b', { title: f.name }, f.name), note),
        t.order && items.length > 1 && [iconButton(`Move ${f.name} up`, 'arrow-up', () => move(i, -1), { disabled: !i }), iconButton(`Move ${f.name} down`, 'arrow-down', () => move(i, 1), { disabled: i === items.length - 1 })],
        iconButton(`Remove ${f.name}`, 'x', () => { items.splice(i, 1); draw(); })); }));
      if (items.some((f, i) => f !== last[i]) || items.length !== last.length) { last = [...items]; peek(); }
      root.classList.toggle('has', !!items.length);
      go.disabled = busy || items.length < (t.min || 1);
      if (!busy) status.textContent = items.length && items.length < (t.min || 1) ? `Add at least ${t.min} files.` : '';
    }
    async function work() {
      if (!fields.valid()) return;
      busy = true; draw(); results = []; out.replaceChildren(); status.className = 'status'; status.textContent = 'Working…'; meter.hidden = false; meter.removeAttribute('value');
      const o = fields.read(), failed = [];
      let message = '';
      const step = async (done, total) => { meter.value = done / total; await breathe(); };
      const take = r => { if (r?.message) message = r.message; else results.push(...r); };
      await breathe();
      const empty = t.accept && items.find(f => !f.size);
      if (empty && !t.each) failed.push(`${empty.name} is empty. Remove it and try again.`);
      else if (t.each) for (const [i, f] of items.entries()) {
        try { if (t.accept && !f.size) throw new Problem('This file is empty.'); take(await t.run(f, o, (d, n) => step(i + d / n, items.length))); } catch (e) { failed.push(`${f.name}: ${explain(e)}`); }
        await step(i + 1, items.length);
      } else try { take(await t.run(items, o, step)); } catch (e) { failed.push(explain(e)); }
      busy = false; meter.hidden = true; draw();
      if (results.length && !t.private) await saved.add(results, t.id);
      status.textContent = message || (results.length ? `${plural(results.length, 'file')} ready.` : '');
      showResults(out, results, failed);
    }
    const side = el('div', { class: 'side' }, t.presets && presetRow(t.presets, v => fields.set(v)), fields.box, go, meter, status, t.about && el('p', { class: 'aside' }, icon('info'), el('span', {}, t.about)));
    root.append(el('div', { class: 'split' }, el('div', {}, dropCard(add, { title: t.multi || t.each ? 'Drop files here' : 'Drop a file here', text: t.accept ? t.accept.map(e => e.toUpperCase()).join(', ') : 'Any file', accept, multi: !!(t.multi || t.each), kinds: (t.accept || ['pdf', 'jpg', 'zip']).slice(0, 3) }), peekBox, list, out), side));
    root.addFiles = add;
    draw();
    const now = start; start = false;
    if (first) { add(first); if (now && !go.disabled) go.click(); }
  }

  window.showResults = (box, results, failed = []) => {
    box.replaceChildren(...[
      failed.length && el('ul', { class: 'errors' }, failed.map(f => el('li', {}, f))),
      results.length > 0 && el('div', { class: 'panel-head' }, el('h2', {}, 'Ready'), results.length > 1 ? button('Download all', async () => download('toolfold-files.zip', await zipOf(results)), {}, 'archive') : null),
      results.length > 0 && el('ul', { class: 'rows' }, results.map(r => {
        return el('li', {}, badge(r.name, r.blob), el('div', { class: 'grow' }, el('b', { title: r.name }, r.name), el('small', {}, size(r.blob.size) + (r.note ? ` · ${r.note}` : ''))),
          canView(r.name) && button('View', () => view(r), {}, 'eye'),
          r.before && extOf(r.name) !== 'mp4' && r.before.size !== r.blob.size && button('Compare', () => compare(r), {}, 'search'),
          iconButton(`Use ${r.name} in another tool`, 'arrow-right', () => suggest([new File([r.blob], r.name, { type: r.blob.type })])),
          button('Download', () => download(r.name, r.blob), { class: 'solid' }, 'download'));
      }))].filter(Boolean));
  };

  /* A look inside a finished file, without downloading it. */
  const canView = name => ['pdf', 'jpg', 'png', 'webp', 'gif', 'svg', 'ico', 'mp4', 'webm', 'm4a', 'wav', 'ogg', 'sql', 'txt', 'md', 'json', 'yaml', 'html', 'csv', 'xlsx', 'ods', 'docx'].includes(extOf(name));
  async function view(r) {
    const e = extOf(r.name), box = el('div', { class: 'viewer', tabIndex: 0 }, el('p', { class: 'status' }, 'Opening…')); let on = true;
    const d = el('dialog', { class: 'big', onclose: () => { on = false; d.remove(); }, onclick: x => { if (x.target === d) d.close(); }, aria: { label: r.name } },
      el('div', { class: 'panel-head' }, el('div', { class: 'grow' }, el('h2', {}, r.name), el('p', {}, size(r.blob.size))), button('Download', () => download(r.name, r.blob), { class: 'solid' }, 'download'), iconButton('Close', 'x', () => d.close())), box);
    document.body.append(d); d.showModal();
    try {
      const f = new File([r.blob], r.name, { type: r.blob.type });
      if (e === 'pdf') {
        const pdf = await readPdf(f), most = Math.min(40, pdf.numPages); box.replaceChildren();
        for (let n = 1; n <= most && on; n++) { const p = await pdf.getPage(n); box.append(await drawPage(p, 1000 / p.getViewport({ scale: 1 }).width)); p.cleanup(); }
        if (most < pdf.numPages) box.append(el('p', { class: 'status' }, `Showing the first ${most} of ${pdf.numPages} pages.`)); pdf.destroy();
      } else if (['csv', 'xlsx', 'ods'].includes(e)) { const b = await readBook(f); box.replaceChildren(...b.SheetNames.slice(0, 10).flatMap(s => [b.SheetNames.length > 1 && el('h2', {}, s), plainTable(rowsOf(b.Sheets[s]))].filter(Boolean))); }
      else if (e === 'docx') { await need('preview'); const holder = el('div', { class: 'word' }); await docx_preview().renderAsync(r.blob, holder, holder, { inWrapper: false, ignoreHeight: true, ignoreWidth: true, breakPages: false }); box.replaceChildren(holder); }
      else if (e === 'html') { await need('purify'); const h = el('div', { class: 'prose' }); h.innerHTML = clean(await r.blob.text()); box.replaceChildren(h); }
      else if (['txt', 'md', 'json', 'yaml', 'sql'].includes(e)) { const t = await readText(f); box.replaceChildren(el('pre', {}, t.length > 300000 ? t.slice(0, 300000) + '\n…' : t || 'This file is empty.')); }
      else if (['m4a', 'wav', 'ogg'].includes(e)) box.replaceChildren(el('audio', { controls: true, autoplay: true, src: URL.createObjectURL(r.blob) }));
      else if (e === 'mp4' || e === 'webm') box.replaceChildren(el('video', { controls: true, autoplay: true, src: URL.createObjectURL(r.blob) }));
      else box.replaceChildren(el('img', { alt: r.name, src: URL.createObjectURL(r.blob) }));
    } catch (x) { box.replaceChildren(el('ul', { class: 'errors' }, el('li', {}, explain(x)))); }
  }

  /* Before and after, with a line to drag between them. */
  async function compare(r) {
    const view = await beforeAfter(r.before, r.blob);
    const slide = $('input', view);
    const d = el('dialog', { class: 'big', onclose: () => d.remove(), onclick: e => { if (e.target === d) d.close(); }, aria: { label: 'Before and after' } },
      el('div', { class: 'panel-head' }, el('h2', {}, 'Before and after'), iconButton('Close', 'x', () => d.close())), view,
      el('div', { class: 'ends' }, el('span', {}, `Original, ${size(r.before.size)}`), el('span', {}, `New, ${size(r.blob.size)}`)));
    document.body.append(d); d.showModal(); slide.focus();
  }

  function textTool(t, root, first) {
    const draft = !t.private && store.get('draft.' + t.id);
    const area = (id, label, value) => t.line ? el('input', { id, type: 'text', class: 'line-in', spellcheck: false, autocomplete: 'off', value, placeholder: label, aria: { label } }) : el('textarea', { id, spellcheck: false, value, placeholder: label });
    const a = area('in', t.hint || 'Type or paste here', draft?.[0] ?? t.sample ?? ''), b = t.two && area('in2', t.hint2 || 'Second text', draft?.[1] ?? t.sample2 ?? '');
    const out = el('div', { class: 'out', tabIndex: 0, role: 'region', aria: { label: 'Result' } }), info = el('p', { class: 'status', role: 'status' });
    let text = '', turn = 0;
    const fields = optionFields(t.opts || [], () => go(), t.id);
    async function go() {
      const me = ++turn;
      if (!t.private) store.set('draft.' + t.id, [a.value, b?.value].map(v => v && v.length > 200000 ? '' : v));
      try {
        const r = await t.fn(a.value, fields.read(), b?.value);
        if (me !== turn) return;
        text = typeof r === 'string' ? r : r.text ?? '';
        out.replaceChildren(r.node || text);
        info.textContent = r.info || '';
        info.className = 'status';
      } catch (e) {
        if (me !== turn) return;
        text = ''; out.replaceChildren(); info.className = 'status bad'; info.textContent = e instanceof Problem ? e.message : `${e.message}`;
      }
    }
    a.oninput = go; if (b) b.oninput = go;
    const load = async files => { a.value = await readText(files[0]); go(); };
    const pick = el('input', { type: 'file', hidden: true, onchange: () => pick.files[0] && load([...pick.files]) });
    root.addFiles = load;
    const extra = [
      t.example && button('Example', () => { a.value = typeof t.example === 'function' ? t.example() : t.example; go(); }, {}, 'wand-sparkles'),
      t.flip && button('Swap', () => { if (!text) return; a.value = text; const o = fields.read(); fields.set({ to: o.to === t.flip[0] ? t.flip[1] : t.flip[0] }); }, { title: 'Use the result as the new text, the other way round' }, 'arrow-left-right')];
    const setup = t.opts?.length || t.presets ? el('div', { class: 'setup' }, t.presets && presetRow(t.presets, v => { if ('text' in v) a.value = typeof v.text === 'function' ? v.text() : v.text; fields.set(v); }), t.opts?.length && fields.box) : null;
    if (t.line) {
      root.append(...[el('div', { class: 'line-row' }, a, ...extra.filter(Boolean)), setup, info, el('div', { class: 'free' }, out), t.help?.()].filter(Boolean));
      if (first) load(first); else go();
      return;
    }
    root.append(...[setup,
      el('div', { class: `panes${t.two ? ' two' : ''}` },
        el('div', { class: 'pane' }, el('div', { class: 'bar' }, el('label', { htmlFor: 'in' }, t.two ? 'Original' : 'Your text'), ...extra.filter(Boolean), button('Open file', () => pick.click(), {}, 'upload'), pick, button('Clear', () => { a.value = ''; if (b) b.value = ''; go(); a.focus(); })), a),
        b && el('div', { class: 'pane' }, el('div', { class: 'bar' }, el('label', { htmlFor: 'in2' }, t.label2 || 'Changed')), b),
        el('div', { class: 'pane result' }, el('div', { class: 'bar' }, el('span', {}, 'Result'), !t.noCopy && button('Copy', () => copy(text), {}, 'copy'),
          !t.noCopy && iconButton('Use the result in another tool', 'arrow-right', () => { if (text) { const n = `${t.id}.${t.ext?.(fields.read()) || 'txt'}`; suggest([new File([text], n)]); } }),
          !t.noCopy && button('Download', () => { const n = `${t.id}.${t.ext?.(fields.read()) || 'txt'}`; download(n, make(n, text).blob); }, {}, 'download')), out)), info, t.help?.()].filter(Boolean));
    if (first) load(first); else go();
  }

  /* ---------- "what can I do with this file" ---------- */
  function suggest(files) {
    const exts = [...new Set(files.map(f => extOf(f.name)))];
    const fits = TOOLS.filter(t => (t.takes || t.accept || (t.run && !t.fn)) && !(files.length > 1 && !(t.multi || t.each)) && (!(t.takes || t.accept) || exts.every(e => (t.takes || t.accept).includes(e))));
    fits.sort((x, y) => !(x.takes || x.accept) - !(y.takes || y.accept));
    const d = $('#suggest');
    d.replaceChildren(el('div', { class: 'panel-head' }, el('div', {}, el('h2', {}, files.length === 1 ? files[0].name : plural(files.length, 'file')), el('p', {}, 'What do you want to do?')), iconButton('Close', 'x', () => d.close())),
      el('ul', { class: 'found' }, fits.map(t => el('li', {}, el('button', { type: 'button', onclick: () => { d.close(); open(t, files); } }, art(t), el('span', {}, el('b', {}, t.name), el('small', {}, t.desc)))))));
    if (!d.open) d.showModal();
  }

  function receive(files) { const w = $('.work', main); if (w?.addFiles) w.addFiles(files); else (boardFiles || suggest)(files); }

  /* ---------- search ---------- */
  const box = $('#search'), field = $('#search-in'), found = $('#search-out');
  function find() {
    const words = field.value.toLowerCase().split(/\s+/).filter(Boolean);
    const score = t => {
      const name = t.name.toLowerCase(), all = `${name} ${t.desc} ${t.words || ''} ${CATS[t.cat][0]}`.toLowerCase();
      return words.every(w => all.includes(w)) ? words.reduce((n, w) => n + (name.startsWith(w) ? 4 : name.includes(w) ? 2 : 1), 1) : 0;
    };
    const list = words.length ? TOOLS.map(t => [score(t), t]).filter(x => x[0]).sort((a, b) => b[0] - a[0]).map(x => x[1]) : [...new Set([...store.get('recent', []), ...favourites(), ...QUICK])].map(byId).filter(Boolean);
    found.replaceChildren(...(list.length ? list.slice(0, 30).map(t => el('li', {}, el('a', { href: `#/t/${t.id}`, onclick: () => box.close() }, art(t), el('span', {}, el('b', {}, t.name), el('small', {}, t.desc))))) : [el('li', { class: 'none' }, `No tool matches “${field.value}”.`)]));
    found.scrollTop = 0; mark(0);
  }
  let at = 0;
  function mark(i) {
    const links = [...found.querySelectorAll('a')];
    at = Math.max(0, Math.min(i, links.length - 1));
    links.forEach((a, n) => a.classList.toggle('on', n === at));
    links[at]?.scrollIntoView({ block: 'nearest' });
  }
  const openSearch = () => { if (!box.open) { field.value = ''; box.showModal(); find(); } };
  field.oninput = find;
  field.onkeydown = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); mark(at + 1); }
    if (e.key === 'ArrowUp') { e.preventDefault(); mark(at - 1); }
    if (e.key === 'Enter') { e.preventDefault(); found.querySelector('a.on')?.click(); }
  };
  for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { if (e.target === d) d.close(); });

  /* ---------- the Windows app ---------- */
  const tell = text => { if (DESKTOP) window.chrome.webview.postMessage(text); };
  if (DESKTOP) {
    const b = $('#update'), num = v => v.replace(/^v/, ''); let state = 'idle', found = null, quiet = false, hidden = false;
    b.hidden = false; $('#get-app').hidden = true;
    const label = (t, solid) => { b.lastElementChild.textContent = t; b.classList.toggle('solid', !!solid); };
    /* One window for the whole update: what's new, the download, then the restart. */
    const title = el('h2', {}), text = el('p', {}), bar = el('progress', { max: 1 }), notes = el('div', { class: 'news' }), row = el('div', { class: 'actions' });
    const box = el('dialog', { id: 'updater', aria: { label: 'Update' }, onclose: () => { hidden = true; } }, el('div', { class: 'up-head' }, el('img', { src: 'icon.svg', alt: '', width: 56, height: 56 }), el('div', { class: 'grow' }, title, text)), bar, notes, row); document.body.append(box);
    const draw = (t, x, buttons, at) => { title.textContent = t; text.textContent = x; bar.hidden = at === undefined; if (at === null) bar.removeAttribute('value'); else if (at !== undefined) bar.value = at; row.replaceChildren(...buttons); };
    const open_ = () => { hidden = false; if (!box.open) box.showModal(); };
    /* The release text, as plain words. */
    const news = s => { notes.replaceChildren(); let list = null; for (const l of (s || '').split(/\r?\n/).slice(0, 60)) { const t = l.replace(/\*\*|`|^#+\s*|\[([^\]]*)\]\([^)]*\)/g, '$1').trim(); if (!t) { list = null; continue; } if (/^[-*] /.test(t)) { if (!list) notes.append(list = el('ul', {})); list.append(el('li', {}, t.slice(2))); } else { list = null; notes.append(el('p', {}, t)); } } notes.hidden = !notes.childNodes.length; };
    /* Something that a restart would lose: a tool at work, or files that are open. */
    const working = () => !!$('main progress:not([hidden])'), holding = () => !!$('main .work.has') || !!$('main .results .rows');
    const offer = () => { state = 'found'; news(found.notes); label(`Update to ${num(found.version)}`, true); draw(`Toolfold ${num(found.version)} is ready`, `You have ${DESKTOP.version}.${found.size ? ` The download is ${size(found.size)}.` : ''} Toolfold restarts by itself when it’s done.`, [button('Later', () => box.close()), button('Update now', begin, { class: 'solid' }, 'download')]); };
    const begin = () => { state = 'loading'; notes.hidden = true; label('Updating…', true); draw(`Getting Toolfold ${num(found.version)}`, 'Starting the download…', [button('Cancel', () => tell('update:cancel')), button('Hide', () => box.close())], null); tell('update:install'); };
    const restart = () => { state = 'restarting'; label('Restarting…', true); draw('Restarting Toolfold', 'It opens again in a moment, on the page you were on.', [], null); open_(); store.set('resume', { at: location.hash, from: DESKTOP.version, when: Date.now() }); setTimeout(() => tell('update:restart'), 700); };
    const finish = () => {
      if (!working() && !holding()) return restart();
      state = 'waiting'; label('Restart to update', true); notes.hidden = true; let wait = 0;
      draw('The update is ready', working() ? 'A file is still being made, so the restart waits for it.' : 'You have files open here. Download what you need first, because open files are closed by the restart.', [button('Not yet', () => { clearInterval(wait); box.close(); }), button('Restart now', restart, { class: 'solid' }, 'refresh-cw')]); open_();
      const busy = working(); wait = setInterval(() => { if (state !== 'waiting') return clearInterval(wait); if (busy ? !working() && !holding() : !holding() && !working()) { clearInterval(wait); restart(); } else if (busy && !working()) { clearInterval(wait); finish(); } }, 700);
    };
    const check = q => { quiet = q; state = 'checking'; b.disabled = true; if (!q) label('Checking…'); tell('update:check'); };
    b.onclick = () => state === 'found' ? (offer(), open_()) : state === 'waiting' ? open_() : state === 'loading' ? open_() : state === 'idle' ? check(false) : null;
    window.chrome.webview.addEventListener('message', ({ data: r }) => {
      b.disabled = false;
      if (r.update === 'latest') { state = 'idle'; label('Check for updates'); if (!quiet) toast(`You have the newest version, ${DESKTOP.version}.`); }
      else if (r.update === 'available') { found = r; offer(); if (!quiet) open_(); }
      else if (r.update === 'progress') { if (state !== 'loading') return; const part = r.size ? Math.min(1, r.done / r.size) : null; label(part === null ? 'Updating…' : `Updating ${Math.round(part * 100)}%`, true); text.textContent = r.size ? `${size(r.done)} of ${size(r.size)}` : size(r.done); if (part !== null) bar.value = part; }
      else if (r.update === 'installed') finish();
      else if (r.update === 'cancelled') { offer(); box.close(); toast('The update was stopped. Nothing changed.'); }
      else if (state === 'restarting') { state = 'idle'; label('Check for updates'); draw('Almost there', r.message, [button('Close', () => box.close())]); open_(); }
      else if (state === 'loading') { state = 'found'; label('Try the update again', true); draw('The update didn’t finish', `${r.message} Your current version still works.`, [button('Close', () => box.close()), button('Try again', begin, { class: 'solid' }, 'refresh-cw')]); open_(); }
      else { state = 'idle'; label('Check for updates'); if (!quiet) toast(r.message, 6000); }
    });
    const back = store.get('resume', null); store.set('resume', null);
    if (back && back.from !== DESKTOP.version && Date.now() - back.when < 600000) { if (back.at && !location.hash) location.hash = back.at; setTimeout(() => toast(`Toolfold is now version ${DESKTOP.version}.`, 5000), 900); }
    if (store.get('autocheck', false)) setTimeout(() => state === 'idle' && check(true), 4000);
  } else if (/Android|iPhone|iPad|Mobile/.test(navigator.userAgent) || /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) $('#get-app').hidden = true;

  /* ---------- start ---------- */
  function setTheme(v) {
    store.set('theme', v);
    const now = themeNow(v), root = document.documentElement;
    const apply = () => { root.dataset.theme = now; $('#theme-button').setAttribute('aria-checked', now === 'dark'); };
    if (root.dataset.theme !== now && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(apply); else apply();
    tell(`theme:${now}`);
  }
  systemDark.addEventListener('change', () => { if (themeChoice() === 'auto') setTheme('auto'); });
  let turn = 0;
  async function route() {
    const me = ++turn;
    if (typeof leave === 'function') leave();
    leave = null;
    const [, a = '', b] = (location.hash || '#/').split('/');
    if (a === 'files') { history.replaceState(null, '', '#/'); recent.show(true); return route(); } // an old link
    let page;
    const t = a === 't' && byId(b);
    if (t) page = toolPage(t);
    else if (a === 'c' && CATS[b]) page = el('div', {}, head(CATS[b][0], plural(TOOLS.filter(x => x.cat === b).length, 'tool')), cards(TOOLS.filter(x => x.cat === b)));
    else page = await (Object.hasOwn(pages, a) ? pages[a] : home)();
    if (me !== turn) return;
    if (typeof page === 'function') page = page();
    page.classList.add('pg');
    document.title = t ? `${t.name} – Toolfold` : 'Toolfold';
    main.replaceChildren(page);
    scrollTo(0, 0);
    menu();
  }

  $('#open-search').onclick = openSearch;
  $('#theme-button').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  for (const n of document.querySelectorAll('[data-icon]')) n.prepend(icon(n.dataset.icon));
  setTheme(themeChoice());
  addEventListener('hashchange', route);
  addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); } });

  const hasFiles = e => dragged || e.dataTransfer?.types.includes('Files');
  addEventListener('dragenter', e => { if (hasFiles(e)) { depth++; over(true); } });
  addEventListener('dragleave', e => { if (hasFiles(e) && --depth <= 0) { depth = 0; over(false); } });
  addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
  addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); depth = 0; over(false); const own = dragged; dragged = null; if (own) { if (!$('#recent').contains(e.target)) receive([own]); } else if (e.dataTransfer.files.length) receive([...e.dataTransfer.files]); });
  addEventListener('paste', e => {
    const files = [...(e.clipboardData?.files || [])];
    if (files.length && !document.querySelector('dialog[open]')) { e.preventDefault(); receive(files); }
  });
  route();
}
