'use strict';
/* The video reducer. Mediabunny opens the file; the browser's own video encoder makes the smaller one. */
const FILMS = ['mp4', 'mov', 'm4v', 'webm', 'mkv'];
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/* "1:05", "1:02:03" or "65" as seconds. */
function seconds(t, or) {
  t = t.trim(); if (!t) return or;
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(t)) throw new Problem(`“${t}” isn't a time. Write it like 0:45 or 1:30.`);
  return t.split(':').reduce((n, x) => n * 60 + +x, 0);
}
const openFilm = f => new Mediabunny.Input({ source: new Mediabunny.BlobSource(f), formats: Mediabunny.ALL_FORMATS });

async function filmFacts(f) {
  await need('video');
  if (typeof VideoEncoder === 'undefined') throw new Problem('This browser can’t make videos. Use Chrome, Edge or the Windows app.');
  const film = openFilm(f);
  try {
    let v, a; try { v = await film.getPrimaryVideoTrack(); a = await film.getPrimaryAudioTrack(); } catch (e) { console.warn(e); throw new Problem(`${f.name} is damaged, or isn’t really a ${extOf(f.name).toUpperCase()} video.`); }
    if (!v) throw new Problem(`${f.name} has no picture in it, only sound.`);
    if (!await v.canDecode()) throw new Problem(`${f.name} uses a kind of video this device can’t open. For iPhone videos in HEVC, Windows may need “HEVC Video Extensions” from the Microsoft Store.`);
    const [w, h, length, begins, s, sa] = await Promise.all([v.getDisplayWidth(), v.getDisplayHeight(), film.computeDuration(), film.getFirstTimestamp?.() ?? 0, v.computePacketStats(200), a ? a.computePacketStats(200) : null]);
    return { w, h, length, begins: Math.max(0, begins || 0), fps: Math.min(240, s.averagePacketRate || 30), rate: s.averageBitrate, sound: a ? { rate: sa.averageBitrate, opens: await a.canDecode() } : null };
  } finally { film.dispose?.(); }
}

/* Works out the picture size and how many bits a second to spend. */
const FILM_LEVEL = { high: [0.1, 0.75], mid: [0.065, 0.5], low: [0.038, 0.28] }; // bits for each dot, and the most of the original to use
function filmPlan(v, f, o) {
  const start = seconds(o.start, 0), end = Math.min(v.length, seconds(o.end, v.length)); if (end - start < 0.1) throw new Problem(`The end has to come after the start. This video is ${clock(v.length)} long.`);
  const long = end - start, fps = Math.min(v.fps, +o.fps || 999), sound = v.sound && o.sound === 'keep'; let audio = sound ? Math.min(128000, Math.max(48000, v.sound.rate || 128000)) : 0, video, side = +o.side || 99999;
  const shape = s => { const k = Math.min(1, s / Math.min(v.w, v.h)), even = n => Math.max(2, Math.round(n * k / 2) * 2); return [even(v.w), even(v.h)]; }, dots = s => { const [w, h] = shape(s); return w * h * Math.min(fps, 60) ** 0.75 * 30 ** 0.25; };
  if (o.level === 'limit' || o.level === 'part') {
    const total = (o.level === 'limit' ? o.mb * 1e6 : f.size * (long / v.length) * o.part / 100) * 8 * 0.96 / long; if (audio > total * 0.25) audio = Math.max(32000, total * 0.25); video = Math.min(total - audio, Math.max(v.rate, 200000) * 1.05);
    if (video < 25000) throw new Problem(`${size(o.level === 'limit' ? o.mb * 1e6 : f.size * o.part / 100)} is too small for ${clock(long)} of video. Raise the limit, shorten the video or remove the sound.`);
    for (const s of [1080, 720, 540, 360, 240]) if (video < v.rate * 0.55 && video / dots(side) < 0.028 && s < Math.min(side, v.w, v.h)) side = s; // too few bits for this many dots
  } else { const [bits, most] = FILM_LEVEL[o.level]; video = Math.max(60000, Math.min(bits * dots(side), v.rate * most * Math.min(1, fps / v.fps + 0.15))); }
  const [w, h] = shape(side); return { start, end, w, h, fps, sound, audio, video, limit: o.level === 'limit' ? o.mb * 1e6 : 0, guess: Math.min((video + audio) * long / 8, f.size * 1.02) };
}

async function reduceVideo(f, o, step) {
  const v = await filmFacts(f), M = Mediabunny, p = filmPlan(v, f, o);
  const codec = await M.getFirstEncodableVideoCodec(['avc', 'hevc', 'av1'], { width: p.w, height: p.h, bitrate: Math.round(p.video) });
  if (!codec) throw new Problem('This device can’t make videos at this size. Choose a smaller picture size.');
  const voice = !p.sound ? null : !v.sound.opens ? null : await M.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate: 128000 }) ? 'aac' : 'opus';
  let rate = p.video, best = null, conv; const stop = () => conv?.cancel().catch(() => {}); addEventListener('hashchange', stop, { once: true });
  try {
    for (let pass = 0; pass < 4; pass++) {
      const film = openFilm(f), target = new M.BufferTarget(), output = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
      conv = await M.Conversion.init({ input: film, output, tracks: 'primary', showWarnings: false, trim: { start: v.begins + p.start, end: v.begins + p.end },
        video: { width: p.w, height: p.h, fit: 'fill', codec, bitrate: Math.round(rate), forceTranscode: true, keyFrameInterval: 4, alpha: 'discard', ...(p.fps < v.fps - 0.5 && { frameRate: p.fps }) },
        audio: voice ? { codec: voice, bitrate: Math.round(p.audio), numberOfChannels: p.audio < 60000 ? 1 : 2, sampleRate: 48000, forceTranscode: true } : { discard: true } });
      if (!conv.isValid) throw new Problem(`${f.name} uses a kind of video this device can’t change.`);
      conv.onProgress = n => step((pass + n) / (pass + 1), 1);
      await conv.execute(); const b = new Blob([target.buffer], { type: MIME.mp4 }); film.dispose?.();
      if (!best || (best.size > (p.limit || Infinity) || best.size >= f.size ? b.size < best.size : b.size > best.size && b.size <= (p.limit || 0))) best = b;
      const want = p.limit || Math.min(f.size * 0.92, p.guess * (o.level === 'part' ? 1.1 : 1.3)); if (b.size <= want) break;
      rate = Math.max(20000, rate * want / b.size * 0.9); // the encoder spent more than it was given
    }
  } catch (e) { if (e instanceof M.ConversionCanceledError) return []; throw e; } finally { removeEventListener('hashchange', stop); }
  const cut = p.end - p.start < v.length - 0.2, notes = [`${p.w} × ${p.h}`, clock(p.end - p.start)];
  if (best.size >= f.size && !cut) { best = new Blob([f], { type: f.type }); return [{ before: f, ...make(f.name, best, 'Already this small, so it was left as it is') }]; }
  const less = Math.round((1 - best.size / f.size) * 100); if (less > 0) notes.unshift(`${less}% smaller than ${size(f.size)}`);
  if (p.limit && best.size > p.limit) notes.push('As small as it can go'); if (p.sound && !voice) notes.push('The sound couldn’t be opened, so it was left out');
  return [{ before: f, ...make(`${stem(f.name)}-small.mp4`, best, notes.join(' · ')) }];
}

tool({ id: 'reduce-video', cat: 'images', name: 'Reduce video size', desc: 'Make videos smaller to send, upload or keep.', icon: 'minimize-2', words: 'compress mp4 mov mb smaller whatsapp discord email trim cut mute film movie', accept: FILMS, each: true, verb: 'Reduce', run: reduceVideo,
  about: 'Your device does the work, so long videos take a while. Keep this page open until it finishes. You get an MP4.',
  opts: [{ id: 'level', label: 'How much', value: 'mid', choices: [['high', 'Light (looks the same)'], ['mid', 'Balanced (best for most)'], ['low', 'Strong (smallest file)'], ['part', 'By percentage'], ['limit', 'To a size in MB']] },
    { id: 'mb', label: 'No larger than (MB)', type: 'number', value: 25, min: 0.2, max: 2000, step: 'any', show: o => o.level === 'limit' }, { id: 'part', label: 'Shrink the file to', type: 'range', min: 5, max: 90, step: 5, value: 50, unit: '% of its size', show: o => o.level === 'part' },
    { id: 'side', label: 'Picture size, at most', choices: [['0', 'Keep the size'], ['1440', '1440p'], ['1080', '1080p (Full HD)'], ['720', '720p (good for phones)'], ['480', '480p'], ['360', '360p']] },
    { id: 'fps', label: 'Frames a second, at most', choices: [['0', 'Keep'], ['60', '60'], ['30', '30'], ['24', '24'], ['15', '15']] },
    { id: 'sound', label: 'Sound', choices: [['keep', 'Keep'], ['drop', 'Remove']] },
    { id: 'start', label: 'Start at (leave empty for the beginning)', type: 'text', hint: '0:00' }, { id: 'end', label: 'End at (leave empty for the end)', type: 'text', hint: '1:30' }] });
