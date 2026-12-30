// Turns a song into notes for the piano. Which moments get a note is Keyfall's choice (the melody first, then the drums); here each one gets its key.
import { hearPitch, LOW, HIGH } from './pitch.js';
export const PIANO = [{ map: 'easy', keys: 8 }, { map: 'normal', keys: 10 }, { map: 'extreme', keys: 10 }], WHITE = [0, 2, 4, 5, 7, 9, 11];
const mod = (a, n) => ((a % n) + n) % n, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
export const isWhite = m => WHITE.includes(mod(m, 12));
// The top key of a keyboard with so many white keys that starts at lo
export const topKey = (lo, keys) => { let m = lo, n = 1; while (n < keys) if (isWhite(++m)) n++; return m; };

// L: what the listener found; maps: Keyfall's choice for each level; x: the sound
export function makePiano(x, L, maps, tell = () => {}) {
  const ons = [...L.ons].sort((a, b) => a.t - b.t), near = t => { let a = 0, z = ons.length; while (a < z) { const c = (a + z) >> 1; if (ons[c].t < t - 0.045) a = c + 1; else z = c; } let b = null; for (; a < ons.length && ons[a].t <= t + 0.045; a++) if (!b || Math.abs(ons[a].t - t) < Math.abs(b.t - t)) b = ons[a]; return b; };
  // In Keyfall one long tile can bend from note to note. On a piano every bend is a key of its own
  maps = maps.map(map => { const out = []; for (const q of map) { const at = [q.t, ...(q.path ?? []).map(([d]) => { const t = q.t + d, o = ons.reduce((b, v) => Math.abs(v.t - t) < Math.abs((b?.t ?? 9e9) - t) ? v : b, null); return o && Math.abs(o.t - t) < 0.09 ? o.t : t; })], end = q.t + (q.len ?? 0); at.forEach((t, i) => { if (!map.some(v => v !== q && Math.abs(v.t - t) < 0.06) || !i) out.push({ t, len: q.len ? Math.max(0, (at[i + 1] ?? end) - t - (at[i + 1] ? 0.05 : 0)) : 0, bend: i > 0 }); }); } return out.sort((a, b) => a.t - b.t); });
  // All moments that any level uses, heard once
  const heard = new Map(), key = t => Math.round(t * 200); for (const m of maps) for (const q of m) if (!heard.has(key(q.t))) heard.set(key(q.t), { t: q.t, o: near(q.t), bend: q.bend }); const all = [...heard.values()].sort((a, b) => a.t - b.t);
  all.forEach((q, i) => { const next = ons.find(o => o.t > q.t + 0.06); Object.assign(q, hearPitch(x, q.o ? q.o.t : q.t, next ? next.t - q.t : 9)); let top = 0; for (const v of q.hi) top = Math.max(top, v); for (let m = 0; m < q.hi.length; m++) q.hi[m] /= top || 1; q.drum = !q.bend && !(q.o && (q.o.mel || q.o.sung || (q.o.tune ?? 0) >= 0.3 || q.o.last > 0.25)); if (i % 50 === 0) tell(i / all.length); });
  // The same sound is the same note, every time it comes
  const same = new Map(); for (const q of all) if (q.o?.g !== undefined && q.o.g >= 0) { if (!same.has(q.o.g)) same.set(q.o.g, []); same.get(q.o.g).push(q); } for (const l of same.values()) if (l.length > 1) { const sum = new Float32Array(HIGH - LOW), votes = {}; for (const q of l) { q.hi.forEach((v, m) => { sum[m] += v / l.length; }); votes[q.bass] = (votes[q.bass] ?? 0) + 1; } const bass = +Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0], drum = l.filter(q => q.drum).length > l.length / 2; for (const q of l) { q.hi = sum; q.bass = bass; q.drum = drum; } }
  const tuned = all.filter(q => !q.drum), from = 55 - LOW, to = 91 - LOW, best = q => { let b = from; for (let m = from; m < to; m++) if (q.hi[m] > q.hi[b]) b = m; return b + LOW; };
  // The key of the song: how often each of the 12 notes is heard
  const count = new Array(12).fill(0); for (const q of tuned) count[best(q) % 12] += 1; for (const q of all) count[q.bass % 12] += 0.5; const mean = count.reduce((a, b) => a + b, 0) / 12; let root = 0, minor = false, top = -Infinity; for (const [P, isMinor] of [[MAJOR, false], [MINOR, true]]) { const pm = P.reduce((a, b) => a + b, 0) / 12; for (let r = 0; r < 12; r++) { let s = 0; for (let i = 0; i < 12; i++) s += (count[(i + r) % 12] - mean) * (P[i] - pm); s /= Math.hypot(...P.map(p => p - pm)); if (s > top) { top = s; root = r; minor = isMinor; } } }
  const major = minor ? (root + 3) % 12 : root, up = mod(-major + 6, 12) - 6, fits = m => WHITE.includes(mod(m - major, 12));   // moved by so many semitones, the song lies on the white keys
  for (const q of all) if (!fits(q.bass)) { let b = 0, bv = -1; q.low.forEach((v, k) => { if (fits(k + 28) && v > bv) { bv = v; b = k + 28; } }); q.bass = b; }
  // The best way through the tune: what is heard counts most, then the song's own notes, then small steps
  let old = null; const size = to - from, back = []; for (const q of tuned) { const now = new Float32Array(size), b = new Int16Array(size), far = back.length ? q.t - tuned[back.length - 1].t : 9; for (let m = 0; m < size; m++) { let v = 0; if (old && far < 1.5) { v = -Infinity; for (let p = 0; p < size; p++) { const d = Math.abs(m - p), w = old[p] - (d <= 7 ? 0 : 0.02 * (d - 7)); if (w > v) { v = w; b[m] = p; } } } else if (old) { let p = 0; for (let i = 1; i < size; i++) if (old[i] > old[p]) p = i; v = old[p]; b[m] = p; } now[m] = v + q.hi[m + from] * (fits(m + from + LOW) ? 1.25 : 1); } back.push(b); old = now; }
  if (old) { let m = 0; for (let i = 1; i < size; i++) if (old[i] > old[m]) m = i; for (let i = tuned.length - 1; i >= 0; i--) { tuned[i].note = m + from + LOW; m = back[i][m]; } }
  return { up, key: ['C', 'C sharp', 'D', 'E flat', 'E', 'F', 'F sharp', 'G', 'A flat', 'A', 'B flat', 'B'][root] + (minor ? ' minor' : ' major'), inKey: tuned.filter(q => fits(best(q))).length / (tuned.length || 1), levels: maps.map((map, l) => hands(map.map(q => ({ t: q.t, len: q.len ?? 0, q: heard.get(key(q.t)) })), PIANO[l].keys, up, l === 0)) };
}

// One level: every note on a keyboard that fits on a phone. Notes outside it move by whole octaves.
function hands(list, keys, up, plain) {
  list = list.sort((a, b) => a.t - b.t).slice(); const notes = []; list.forEach((n, i) => { const second = i && n.t - list[i - 1].t < 0.02, left = second || n.q.drum; notes.push({ t: +n.t.toFixed(3), len: n.len > 0.2 ? +n.len.toFixed(2) : 0, m: (left ? n.q.bass : n.q.note) + up, left: left ? 1 : 0, drum: n.q.drum && !second }); });
  if (plain) for (const n of notes) if (!isWhite(n.m)) n.m -= 1;   // Easy: white keys only
  const right = notes.filter(n => !n.left); let lo = 60, least = Infinity; for (let k = 48; k <= 77; k++) { if (!isWhite(k)) continue; const hi = topKey(k, keys); let s = 0, was = null; for (const n of right) { const out = n.m < k || n.m > hi, m = fold(n.m, k, hi, was); s += out ? 1 : 0; if (was !== null) s += Math.abs(m - was) * 0.03; was = m; } if (s < least) { least = s; lo = k; } }
  const hi = topKey(lo, keys); let was = null; for (const n of notes) { if (n.left) n.m = lo + mod(n.m - lo, 12); else was = n.m = fold(n.m, lo, hi, was); }
  // A drum has no pitch, so a quick row of them does not have to stay on one key. Two notes at once never share a key.
  for (let i = 1; i < notes.length; i++) { const n = notes[i], p = notes[i - 1]; if (n.t - p.t < 0.02) { if (n.m === p.m) n.m = [n.m - 12, n.m + 12, n.m - 5, n.m + 7, n.m - 4, n.m + 4].find(m => m >= lo && m <= hi && (!plain || isWhite(m))) ?? (n.m === lo ? topKey(lo, 3) : lo); } else if (n.drum && n.m === p.m && n.t - p.t < 0.26) n.m = [n.m + 7, n.m - 5, n.m + 5, n.m + 4].find(m => m >= lo && m <= hi && isWhite(m)) ?? n.m; }
  for (let i = notes.length - 1; i > 0; i--) if (notes[i].m === notes[i - 1].m && notes[i].t - notes[i - 1].t < 0.14) notes.splice(i, 1);   // no thumb repeats one key that fast
  const last = {}; for (let i = notes.length - 1; i >= 0; i--) { const n = notes[i]; if (last[n.m] !== undefined) n.len = Math.max(0, Math.min(n.len, last[n.m] - n.t - 0.1)); last[n.m] = n.t; delete n.drum; } return { lo, hi, keys, notes };
}
function fold(m, lo, hi, was) { if (m >= lo && m <= hi) return m; const c = []; for (let k = lo + mod(m - lo, 12); k <= hi; k += 12) c.push(k); return c.reduce((a, b) => Math.abs(b - (was ?? (lo + hi) / 2)) < Math.abs(a - (was ?? (lo + hi) / 2)) ? b : a); }
