// Which piano key is it? For moments in a song (one channel, 22050 a second): the note that begins there, and the bass under it. MIDI numbers, 60 = middle C.
const RATE = 22050, N = 4096, LOW = 24, HIGH = 100, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const COS = new Float32Array(N / 2), SIN = new Float32Array(N / 2), REV = new Uint16Array(N); for (let i = 0; i < N / 2; i++) { COS[i] = Math.cos(2 * Math.PI * i / N); SIN[i] = -Math.sin(2 * Math.PI * i / N); } for (let i = 0, j = 0; i < N; i++) { REV[i] = j; let b = N >> 1; while (j & b) { j ^= b; b >>= 1; } j |= b; }
const re = new Float32Array(N), im = new Float32Array(N);
function fft() { for (let s = 2; s <= N; s <<= 1) { const h = s >> 1, d = N / s; for (let i = 0; i < N; i += s) for (let k = 0; k < h; k++) { const c = COS[k * d], w = SIN[k * d], p = i + k, q = p + h, x = re[q] * c - im[q] * w, y = re[q] * w + im[q] * c; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; } } }
// The strength of each frequency from a to z (seconds), up to N samples, faded at both ends
function look(x, a, z) { const from = Math.round(a * RATE), n = clamp(Math.round((z - a) * RATE), 256, N); re.fill(0); im.fill(0); let sum = 0; for (let i = 0; i < n; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / n); sum += w; re[REV[i]] = (x[from + i] ?? 0) * w; } fft(); const m = new Float32Array(N / 2); for (let i = 0; i < N / 2; i++) m[i] = Math.hypot(re[i], im[i]) / sum; return m; }
// Three steps in every semitone, the strongest frequency in each
const STEPS = (HIGH + 30 - LOW) * 3, EDGE = new Float32Array(STEPS + 1); for (let i = 0; i <= STEPS; i++) EDGE[i] = 440 * 2 ** ((LOW + (i - 0.5) / 3 - 0.333 - 69) / 12) * N / RATE;
function strips(m) { const out = new Float32Array(STEPS); for (let i = 0; i < STEPS; i++) { const a = EDGE[i], z = EDGE[i + 1]; if (z >= N / 2 - 1) break; let v = 0; if (z - a < 1.2) { const c = (a + z) / 2, k = Math.floor(c); v = m[k] + (m[k + 1] - m[k]) * (c - k); } else for (let k = Math.ceil(a); k <= z; k++) v = Math.max(v, m[k]); out[i] = v; } return out; }
const OVER = [0, 12, 19.02, 24, 27.86, 31.02, 33.69, 36].map(s => Math.round(s * 3)), WEIGHT = [1, 0.8, 0.62, 0.5, 0.36, 0.3, 0.2, 0.18];
// How well each key explains what is heard: its own tone and the overtones over it
function explain(s) { const top = Math.max(...s) || 1, v = s.map(q => Math.sqrt(q / top)), out = new Float32Array(HIGH - LOW); for (let m = 0; m < HIGH - LOW; m++) { let best = 0; for (let d = 0; d < 3; d++) { let q = 0; OVER.forEach((o, h) => { q += WEIGHT[h] * (v[m * 3 + d + o] ?? 0); }); const own = v[m * 3 + d]; best = Math.max(best, q * (0.25 + 0.75 * Math.min(1, own * 2.2))); } out[m] = best; } return out; }
export function hearPitch(x, t, next = 9) {
  const len = clamp(next, 0.07, 0.17), after = strips(look(x, t + 0.008, t + 0.008 + len)), before = strips(look(x, t - 0.012 - len, t - 0.012)), fresh = after.map((v, i) => Math.max(0, v - 0.9 * before[i])), hi = explain(fresh.map((v, i) => v + 0.12 * after[i]));
  const low = strips(look(x, t + 0.01, t + 0.17)); let bass = 0, bv = -1; for (let m = 28; m <= 52; m++) { const i = (m - LOW) * 3, v = Math.max(low[i], low[i + 1], low[i + 2]) + 0.5 * Math.max(low[i + 36], low[i + 37], low[i + 38]); if (v > bv) { bv = v; bass = m; } } return { hi, bass, low: Float32Array.from({ length: 25 }, (_, k) => { const i = (k + 28 - LOW) * 3; return Math.max(low[i], low[i + 1], low[i + 2]) + 0.5 * Math.max(low[i + 36], low[i + 37], low[i + 38]); }) };
}
export { LOW, HIGH };
