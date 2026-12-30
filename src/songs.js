// The songs of this device: files in IndexedDB, what was heard in them, and the way in from Newgrounds.
import { Track } from './track.js'; import { makeChart } from './chart.js';
export const FIRST = { id: 'first', title: 'First Loop', by: 'It waits for you' }, SECOND = { id: 'long', title: 'Long Way Round', by: 'All seven motions' };
const EAR = 2;   // a change in analyze.cjs or in slim() = a new number, so songs are heard again
const db = (name, mode, f) => new Promise((ok, no) => { const o = indexedDB.open(name); if (name === 'loopfold') o.onupgradeneeded = () => o.result.createObjectStore('files'); else o.onupgradeneeded = () => o.transaction.abort(); o.onerror = () => no(o.error); o.onsuccess = () => { let t, r; try { t = o.result.transaction('files', mode); r = f(t.objectStore('files')); } catch (e) { o.result.close(); return no(e); } t.oncomplete = () => { o.result.close(); ok(r.result); }; t.onerror = t.onabort = () => { o.result.close(); no(t.error); }; }; });
const own = (mode, f) => db('loopfold', mode, f);
export const titleOf = n => { n = n.replace(/\.\w+$/, ''); return (/^\d{3,}_/.test(n) ? n.replace(/^\d+_/, '').replace(/-{2,}/g, ' – ').replace(/-/g, ' ') : n).replace(/_/g, ' ').trim() || 'Song'; };
export class Songs {
  constructor(store, workers) { this.store = store; this.workers = workers; this.list = store.get('songs', []); this.jobs = new Map(); this.neighbours = []; this.look(); }
  save() { this.store.set('songs', this.list); }
  // Keyfall lives on the same address, so in the same browser its songs can be played here too. They are only read.
  async look() { try { if (!(await indexedDB.databases()).some(d => d.name === 'keyfall')) return; const S = JSON.parse(localStorage.getItem('keyfall') || '{}'); this.neighbours = (S.songs || []).filter(s => s.file && s.id !== 'demo').map(s => ({ id: 'k' + s.id, title: s.title, by: 'From Keyfall', size: s.size, keyfall: s.id })); this.changed?.(); } catch {} }
  all() { const mine = this.list; return [...mine, ...this.neighbours.filter(k => !mine.some(s => s.title === k.title && s.size === k.size)), FIRST, SECOND]; }
  file(s) { return s.keyfall ? db('keyfall', 'readonly', t => t.get(s.keyfall)) : own('readonly', t => t.get(s.id)); }
  async add(f) {
    for (const s of this.list) if (s.size === f.size) { const old = await this.file(s).catch(() => null); if (!old) continue; const a = new Uint8Array(await f.arrayBuffer()), b = new Uint8Array(await old.arrayBuffer()); if (a.length === b.length && a.every((v, i) => v === b[i])) return s; }
    const s = { id: 'f' + Date.now(), title: titleOf(f.name || 'Song'), by: 'Your song', size: f.size }; await own('readwrite', t => t.put(f, s.id)); this.list.unshift(s); this.save(); navigator.storage?.persist?.().catch(() => {}); return s;
  }
  async remove(s) { this.list = this.list.filter(q => q !== s); this.save(); await own('readwrite', t => { t.delete('heard:' + s.id); return t.delete(s.id); }).catch(() => {}); }
  // The sound, and what was heard in it. tell: words for the page while it takes time.
  async open(s, tell) {
    let buffer; if (s === SECOND) { tell('Playing it in…'); const r = await this.workers.compose(); buffer = new AudioBuffer({ length: r.n, numberOfChannels: 2, sampleRate: 49612 }); r.ch.forEach((c, i) => buffer.copyToChannel(c, i)); }
    else { tell('Opening the file…'); const f = await this.file(s); if (!f) throw new Error('gone'); try { buffer = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(await f.arrayBuffer()); } catch { throw new Error('format'); } }
    if (buffer.duration > 900) throw new Error('long'); if (buffer.duration < 25) throw new Error('short'); const key = 'heard:' + s.id; let got = await own('readonly', t => t.get(key)).catch(() => null);
    if (got?.v !== EAR) { tell('Listening to the song…'); let job = this.jobs.get(s.id); if (!job) { job = this.hear(buffer, p => tell(`Listening to the song… ${Math.round(p * 100)}%`)).finally(() => this.jobs.delete(s.id)); this.jobs.set(s.id, job); } got = { v: EAR, ...await job }; await own('readwrite', t => t.put(got, key)).catch(() => {}); }
    return { buffer, heard: got.heard, piano: got.piano };
  }
  async hear(buffer, part) { const o = new OfflineAudioContext(1, Math.ceil(buffer.duration * 22050), 22050), s = o.createBufferSource(); s.buffer = buffer; s.connect(o.destination); s.start(); return this.workers.hear((await o.startRendering()).getChannelData(0).slice(), part); }
}
export const trackOf = (heard, level) => new Track(makeChart(heard, level));
export const why = e => ({ gone: 'The file is not on this device any more. Add it again.', format: 'This file is not music that the phone can open. An mp3 works best.', long: 'This is longer than 15 minutes. Pick a shorter song.', short: 'This is too short. A song needs at least 25 seconds.' })[e.message] ?? (/beat/.test(e.message) ? 'No clear beat was found in this song. Electronic music works best.' : 'Something went wrong with this song. Try it again.');
