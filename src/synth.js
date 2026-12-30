// Plays every instrument into memory with plain arithmetic, so the song needs no files and each part is truly separate.
import { TUNE } from './song.js';
export const SR = 44100;
const B = 0.5, hz = m => 440 * 2 ** ((m - 69) / 12), TAU = Math.PI * 2;
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1;
const CHORDS = [[53, 60, 63, 67, 68], [49, 60, 63, 65, 68], [56, 60, 63, 67, 72], [51, 58, 62, 65, 67]], ROOT = [29, 37, 32, 39];   // Fm9 Dbmaj9 Abmaj7 Eb9

const make = (sec, ch, loop = true) => { const n = Math.round(sec * SR); return { n, loop, ch: Array.from({ length: ch }, () => new Float32Array(n)) }; };
const put = (b, c, i, v) => { if (i >= b.n) { if (!b.loop) return; i %= b.n; } b.ch[c][i] += v; };
const blep = (p, d) => p < d ? (p /= d, p + p - p * p - 1) : p > 1 - d ? (p = (p - 1) / d, p * p + p + p + 1) : 0;

// One note: a few saws (or a triangle, a square) through a filter that closes. pump: the sound ducks under a kick on every beat.
function note(b, { t, d, m, v = 0.2, wave = 'saw', n = 1, spread = 0, cut = 4000, dip = 0, fall = 5, res = 0.3, a = 0.004, dec = 0, r = 0.05, pump = 0, wide = 0.6, vib = 0 }) {
  const len = Math.floor((d + r) * SR), s0 = Math.floor(t * SR), st = b.ch.length > 1, ph = [], inc = [], pl = [], pr = [];
  for (let k = 0; k < n; k++) { const u = n > 1 ? k / (n - 1) * 2 - 1 : 0; ph.push((rnd() + 1) / 2 * (n > 1 ? 1 : 0)); inc.push(hz(m + u * spread) / SR); const p = u * wide; pl.push(Math.sqrt((1 - p) / 2)); pr.push(Math.sqrt((1 + p) / 2)); }
  let l1 = 0, l2 = 0, r1 = 0, r2 = 0, f = 0; const q = 1 - res, amp = v / Math.sqrt(n) * (st ? 1.3 : 1);
  for (let i = 0; i < len; i++) {
    const s = i / SR; let L = 0, R = 0;
    if (!(i & 31)) f = 2 * Math.sin(Math.PI * Math.min(0.16, (cut + dip * Math.exp(-s * fall)) / SR));
    for (let k = 0; k < n; k++) {
      const dt = vib ? inc[k] * (1 + vib * Math.sin(s * 34) * Math.min(1, s * 3)) : inc[k]; let p = ph[k] + dt; if (p >= 1) p -= 1; ph[k] = p;
      const x = wave === 'saw' ? 2 * p - 1 - blep(p, dt) : wave === 'sine' ? Math.sin(TAU * p) : wave === 'tri' ? 4 * Math.abs(p - 0.5) - 1 : (p < 0.5 ? 1 : -1) + blep(p, dt) - blep((p + 0.5) % 1, dt);
      L += x * (st ? pl[k] : 1); if (st) R += x * pr[k];
    }
    l1 += f * (L - l2 - q * l1); l2 += f * l1; if (st) { r1 += f * (R - r2 - q * r1); r2 += f * r1; }
    let e = Math.min(1, s / a) * (dec ? Math.exp(-s * dec) : 1); if (s > d) e *= Math.max(0, 1 - (s - d) / r);
    if (pump) { const beat = ((t + s) / B) % 1; e *= 1 - pump * Math.exp(-beat * 5) * Math.min(1, beat * 60); }
    put(b, 0, s0 + i, l2 * e * amp); if (st) put(b, 1, s0 + i, r2 * e * amp);
  }
}
function kick(b, t, v = 0.9, top = 160) { let p = 0; const s0 = Math.floor(t * SR); for (let i = 0; i < 0.34 * SR; i++) { const s = i / SR; p += (47 + top * Math.exp(-s * 38)) / SR; put(b, 0, s0 + i, v * (Math.sin(TAU * p) * Math.exp(-s * 9) * Math.min(1, (0.34 - s) * 20) + 0.25 * rnd() * Math.exp(-s * 500))); } }
function noise(b, t, { v = 0.3, dec = 20, lo = 0.5, hi = 0, d = 0.3, taps = [0] }) {   // lo, hi: how much of the low and high ends stays
  const s0 = Math.floor(t * SR); let a = 0, h = 0; for (let i = 0; i < d * SR; i++) { const s = i / SR; let e = 0; for (const q of taps) if (s >= q) e = Math.max(e, Math.exp(-(s - q) * (q === taps.at(-1) ? dec : 160))); const x = rnd(); a += lo * (x - a); h += hi * (a - h); put(b, 0, s0 + i, v * (a - (hi ? h : 0)) * e * Math.min(1, (d - s) * 60)); }
}
const snare = (b, t, v = 0.5) => { noise(b, t, { v, dec: 17, lo: 0.75, hi: 0.12, d: 0.26 }); note(b, { t, d: 0.07, m: 55, v: v * 0.7, wave: 'tri', dec: 26, cut: 3000 }); };
const clap = (b, t, v = 0.5) => noise(b, t, { v, dec: 15, lo: 0.5, hi: 0.18, d: 0.28, taps: [0, 0.011, 0.023] });
const hat = (b, t, v = 0.2, dec = 60) => noise(b, t, { v, dec, lo: 1, hi: 0.75, d: Math.min(0.3, 6 / dec) });
function echo(b, sec, back, mix) { const d = Math.round(sec * SR), [L, R] = b.ch, x = Float32Array.from(L), y = Float32Array.from(R), wl = new Float32Array(b.n), wr = new Float32Array(b.n); for (let i = 0; i < b.n * 2; i++) { const k = i % b.n, j = (k - d + b.n) % b.n; if (!b.loop && i < d) continue; if (!b.loop && i >= b.n) break; wl[k] = y[j] + wr[j] * back; wr[k] = x[j] * 0.6 + wl[j] * back; } for (let i = 0; i < b.n; i++) { L[i] += wl[i] * mix; R[i] += wr[i] * mix; } }
function room(b, mix, back = 0.8) {   // a small hall: four echoes and two smearers for each side; loops run twice so that the end rings into the start
  b.ch.forEach((x, c) => { const wet = new Float32Array(b.n), combs = [1557, 1617, 1491, 1422].map(d => ({ z: new Float32Array(d + c * 23), i: 0, l: 0 })), all = [225, 556].map(d => ({ z: new Float32Array(d + c * 23), i: 0 }));
    for (let i = 0; i < b.n * (b.loop ? 2 : 1); i++) { const k = i % b.n, v = x[k] * 0.12; let s = 0; for (const q of combs) { const o = q.z[q.i]; q.l = o * 0.7 + q.l * 0.3; q.z[q.i] = v + q.l * back; if (++q.i === q.z.length) q.i = 0; s += o; } for (const q of all) { const o = q.z[q.i], y = o - s * 0.5; q.z[q.i] = s + o * 0.5; if (++q.i === q.z.length) q.i = 0; s = y; } wet[k] = s; }
    for (let i = 0; i < b.n; i++) x[i] += wet[i] * mix; });
}

const PARTS = {
  tick: () => { const b = make(8, 1); for (let i = 0; i < 16; i++) { hat(b, i * B, i % 4 ? 0.12 : 0.2, 90); note(b, { t: i * B, d: 0.03, m: i % 4 ? 84 : 91, v: 0.05, wave: 'sine', dec: 60, cut: 9000 }); } return b; },
  pad: () => { const b = make(8, 2); CHORDS.forEach((c, i) => c.forEach(m => note(b, { t: i * 2, d: 1.85, m, v: 0.075, n: 3, spread: 0.12, cut: 900, dip: -400, fall: 1.5, res: 0.15, a: 0.25, r: 0.5, wide: 0.9 }))); room(b, 0.9, 0.86); return b; },
  drums: () => { const b = make(8, 1); for (let k = 0; k < 4; k++) { const t = k * 2; kick(b, t); kick(b, t + 1); kick(b, t + 0.75, 0.5); snare(b, t + 0.5); snare(b, t + 1.5); for (let i = 0; i < 8; i++) hat(b, t + i * 0.25, i % 2 ? 0.2 : 0.1, i % 2 ? 30 : 70); if (k % 2) snare(b, t + 1.25, 0.3); snare(b, t + 1.875, 0.1); } return b; },
  bass: () => { const b = make(8, 1); ROOT.forEach((m, k) => [[0, 0.32, 0], [0.75, 0.2, 0], [1, 0.2, 12], [1.5, 0.22, 0], [1.75, 0.12, 12]].forEach(([t, d, up]) => { note(b, { t: k * 2 + t, d, m: m + up, v: 0.42, n: 2, spread: 0.06, cut: 260, dip: 1500, fall: 13, res: 0.55, r: 0.04 }); note(b, { t: k * 2 + t, d, m: m + up, v: 0.34, wave: 'sine', cut: 2000, r: 0.04 }); })); return b; },
  lead: () => { const b = make(8, 2); TUNE.forEach((m, i) => { note(b, { t: i * B, d: 0.4, m, v: 0.24, n: 3, spread: 0.08, cut: 1500, dip: 5000, fall: 9, dec: 2.2, r: 0.12, wide: 0.5, vib: 0.002 }); note(b, { t: i * B, d: 0.3, m: m + 12, v: 0.06, wave: 'tri', cut: 6000, dec: 7, r: 0.1 }); }); echo(b, 0.375, 0.35, 0.32); room(b, 0.55, 0.8); return b; },
  xDrums: () => { const b = make(8, 1); for (let i = 0; i < 16; i++) { kick(b, i * B, 0.95, 190); if (i % 2) { clap(b, i * B, 0.6); snare(b, i * B, 0.3); } hat(b, i * B + 0.25, 0.32, 16); hat(b, i * B + 0.125, 0.1, 80); hat(b, i * B + 0.375, 0.13, 80); }
    [0, 0.5, 1, 1.25, 1.5].forEach((t, i) => note(b, { t, d: 0.12, m: 65 - i * 3, v: 0.4, wave: 'sine', dec: 13, cut: 4000, r: 0.05 })); for (let i = 0; i < 4; i++) snare(b, 7.5 + i * 0.125, 0.18 + i * 0.07); return b; },
  xBass: () => { const b = make(8, 1); ROOT.forEach((m, k) => { for (let i = 0; i < 8; i++) if (i % 2 || k === 1) { const up = k === 1 && i > 3 ? 12 : i === 7 ? 12 : 0; note(b, { t: k * 2 + i * 0.25, d: 0.2, m: m + up, v: 0.42, n: 3, spread: 0.1, cut: 420, dip: 2600, fall: 12, res: 0.5, r: 0.03, pump: 0.6 }); } note(b, { t: k * 2, d: 1.95, m: m + (m < 32 ? 12 : 0), v: 0.34, wave: 'sine', cut: 1500, a: 0.01, r: 0.05, pump: 0.95 }); }); return b; },
  xChords: () => { const b = make(8, 2); CHORDS.forEach((c, k) => [[0, 0.35], [0.375, 0.3], [0.75, 0.4], [1.25, 0.2], [1.5, 0.45]].forEach(([t, d]) => c.slice(1).forEach(m => note(b, { t: k * 2 + t, d, m, v: 0.115, n: 5, spread: 0.18, cut: 2600, dip: 3500, fall: 6, res: 0.1, r: 0.08, pump: 0.8, wide: 1 })))); room(b, 0.5, 0.8); return b; },
  xLead: () => { const b = make(8, 2), hook = [[0, 77, 0.3], [0.75, 80, 0.3], [1.5, 84, 0.4], [2.5, 80, 0.3], [3, 79, 0.5], [4, 77, 0.3], [4.75, 80, 0.3], [5.5, 77, 0.3], [6.5, 75, 0.4], [8, 72, 0.4], [9, 75, 0.4], [10, 80, 0.24], [10.5, 82, 0.24], [11, 84, 0.45], [12, 87, 0.24], [12.5, 84, 0.24], [13, 82, 0.45], [14, 79, 0.6]];
    for (const [q, m, d] of hook) { const v = q < 8 ? 0.15 : 0.23; note(b, { t: q * B, d, m, v, n: 5, spread: 0.14, cut: 3200, dip: 5000, fall: 6, r: 0.1, wide: 0.8, pump: 0.35, vib: 0.0025 }); note(b, { t: q * B, d, m: m - 12, v: v * 0.45, wave: 'square', cut: 2200, r: 0.08, pump: 0.35 }); } echo(b, 0.375, 0.4, 0.3); room(b, 0.6, 0.82); return b; },
  xArp: () => { const b = make(8, 2); for (let i = 0; i < 64; i++) { const c = CHORDS[i >> 4]; note(b, { t: i * 0.125, d: 0.09, m: c[1 + [0, 2, 3, 1][i % 4]] + 12 + (i % 8 > 5 ? 12 : 0), v: 0.075, n: 2, spread: 0.1, cut: 3000, dip: 4000, fall: 20, dec: 12, r: 0.05, pump: 0.5, wide: 1 }); } echo(b, 0.375, 0.45, 0.45); return b; },
  // Single sounds
  riser: () => { const b = make(4.1, 2, false); let a = [0, 0], h = [0, 0], p = 0, p2 = 0; for (let i = 0; i < 4 * SR; i++) { const s = i / SR / 4, g = s * s * 0.4, k = 0.02 + s * s * 0.7; p += hz(41 + 24 * s * s) / SR; p2 += hz(41.15 + 24 * s * s) / SR; const saw = ((p % 1) + (p2 % 1) - 1) * 0.3; for (let c = 0; c < 2; c++) { a[c] += k * (rnd() * 0.8 + saw - a[c]); h[c] += 0.01 * (a[c] - h[c]); b.ch[c][i] = (a[c] - h[c]) * g; } } let t = 0; while (t < 3.74) { const g = 0.12 + 0.3 * t / 4; const mono = { n: b.n, loop: false, ch: [b.ch[0]] }, other = { n: b.n, loop: false, ch: [b.ch[1]] }; snare(mono, t, g); snare(other, t, g); t += t < 2 ? 0.5 : t < 3 ? 0.25 : 0.125; } return b; },
  impact: () => { const b = make(2.6, 1, false); kick(b, 0, 0.9, 90); noise(b, 0, { v: 0.5, dec: 2.6, lo: 0.6, hi: 0.05, d: 2.4 }); room(b, 0.5, 0.86); return b; },
  ting: () => { const b = make(0.5, 1, false); [[2310, 0.1, 13], [3790, 0.07, 18], [5230, 0.05, 26]].forEach(([f, v, d]) => { for (let i = 0; i < b.n; i++) b.ch[0][i] += Math.sin(TAU * f * i / SR) * v * Math.exp(-i / SR * d) * Math.min(1, (b.n - i) / 900); }); return b; },
  thud: () => { const b = make(0.25, 1, false); note(b, { t: 0, d: 0.16, m: 38, v: 0.5, wave: 'tri', dec: 22, cut: 700 }); noise(b, 0, { v: 0.25, dec: 50, lo: 0.12, d: 0.12 }); return b; },
  // For the lessons that wait: one drum, one bass note, one plucked note
  thump: () => { const b = make(0.45, 1, false); kick(b, 0, 0.9); snare(b, 0, 0.25); return b; },
  bump: () => { const b = make(0.7, 1, false); note(b, { t: 0, d: 0.4, m: 41, v: 0.5, n: 2, spread: 0.06, cut: 300, dip: 1600, fall: 11, res: 0.5, r: 0.2 }); return b; },
  pluck: () => { const b = make(1.4, 2, false); note(b, { t: 0, d: 0.5, m: 72, v: 0.3, n: 3, spread: 0.08, cut: 1500, dip: 5000, fall: 9, dec: 4, r: 0.2, wide: 0.5 }); room(b, 0.5, 0.75); return b; },
  clunk: () => { const b = make(1.2, 1, false); kick(b, 0, 0.5, 60); [0, 0.07].forEach(t => noise(b, t, { v: 0.4, dec: 70, lo: 0.4, hi: 0.05, d: 0.08 })); [1240, 1866, 2790].forEach((f, k) => { for (let i = 0; i < b.n; i++) b.ch[0][i] += Math.sin(TAU * f * i / SR) * 0.05 * Math.exp(-i / SR * (7 + k * 4)); }); room(b, 0.35, 0.7); return b; },
  last: () => { const b = make(5, 2, false); [29, 41, 53, 60, 63, 67, 72, 79].forEach(m => note(b, { t: 0, d: 2.5, m, v: 0.15, n: 5, spread: 0.12, cut: 700, dip: 5200, fall: 1.6, dec: 0.8, r: 1.8, wide: 1 })); room(b, 0.8, 0.88); return b; },
};
export const NAMES = Object.keys(PARTS);
export function render(name) { seed = 1 + NAMES.indexOf(name) * 977; return PARTS[name](); }

// "Long Way Round": the same instruments with another tune, 16 parts of 8 seconds. It is played a little faster than it is written, see SECOND in songs.js.
const TUNE2 = [[0, 80, 0.9], [1, 79, 0.4], [1.5, 77, 0.9], [2.5, 72, 1.4], [4, 73, 0.4], [4.5, 77, 0.4], [5, 80, 1.4], [6.5, 79, 0.4], [7, 77, 0.9], [8, 75, 1.4], [9.5, 72, 0.4], [10, 75, 0.4], [10.5, 80, 0.4], [11, 82, 0.9], [12, 79, 2.4], [14.5, 77, 0.4], [15, 75, 0.9]];
export function compose() {
  seed = 4242; const tune = make(8, 2), S = {}; for (const [q, m, d] of TUNE2) { note(tune, { t: q * B, d: d * B, m, v: 0.24, n: 5, spread: 0.12, cut: 2800, dip: 4500, fall: 6, r: 0.1, wide: 0.7, vib: 0.0025 }); note(tune, { t: q * B, d: d * B, m: m - 12, v: 0.1, wave: 'square', cut: 1800, r: 0.08 }); } echo(tune, 0.375, 0.35, 0.28); room(tune, 0.55, 0.8);
  for (const n of ['pad', 'drums', 'bass', 'xArp', 'xDrums', 'xBass', 'xChords', 'riser', 'last']) S[n] = render(n); S.tune = tune;
  const calm = { pad: 0.8, xArp: 1.5 }, walk = { drums: 0.95, bass: 0.58, pad: 0.4 }, big = { xDrums: 0.8, xBass: 0.5, xChords: 1, xArp: 1.1, tune: 1.1 }, plan = [calm, { ...calm, drums: 0.9 }, { ...walk, xArp: 1.2 }, { ...walk, tune: 1.2 }, { pad: 0.8, tune: 1.1, xArp: 0.9 }, { ...calm, riser: 1 }, big, big, { ...walk, xArp: 1.5 }, { ...walk, tune: 1.2 }, { pad: 0.8, tune: 1.1 }, { ...calm, riser: 1 }, big, big, big, big];
  const L = 8 * SR, n = plan.length * L + 5 * SR, ch = [new Float32Array(n), new Float32Array(n)], lay = (b, at, v) => { for (let c = 0; c < 2; c++) { const x = b.ch[c] ?? b.ch[0], y = ch[c]; for (let i = 0; i < b.n && at + i < n; i++) y[at + i] += x[i] * v; } };
  plan.forEach((p, i) => { for (const k in p) lay(S[k], i * L + (k === 'riser' ? 4 * SR : 0), p[k]); }); lay(S.last, plan.length * L, 0.9); let top = 0; for (const c of ch) for (let i = 0; i < n; i++) { const v = c[i] * 0.8; c[i] = Math.tanh(v); top = Math.max(top, Math.abs(c[i])); } return { ch, n, top };
}
