// Turns the sound of a song into tiles. Runs in a worker (app.js) and in node (tests/map.test.js).
// listen(): hears the note starts, the tempo and the beats.  makeMap(): picks which of them become tiles.
'use strict';
const RATE = 22050, N = 1024, HOP = 220, FRAME = HOP / RATE, BANDS = 36, M = 2048, STEP = 880, TOP = 372, TONES = 145, ALIKE = 0.93, LEADS = 1.25;   // M, STEP, TOP: the slower, finer look of lasting(), up to 4000 Hz

function fft(re, im) {   // in place, length = power of 2
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1, st = M / len;
    for (let k = 0; k < h; k++) {
      const c = COS[k * st], s = SIN[k * st];
      for (let i = k; i < n; i += len) {
        const j = i + h, xr = re[j] * c - im[j] * s, xi = re[j] * s + im[j] * c;
        re[j] = re[i] - xr; im[j] = im[i] - xi; re[i] += xr; im[i] += xi;
      }
    }
  }
}
const COS = new Float32Array(M / 2), SIN = new Float32Array(M / 2), WIN = new Float32Array(N), WIDE = new Float32Array(M);
for (let i = 0; i < M / 2; i++) { COS[i] = Math.cos(2 * Math.PI * i / M); SIN[i] = -Math.sin(2 * Math.PI * i / M); }
for (let i = 0; i < M; i++) WIDE[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / M);
for (let i = 0; i < N; i++) WIN[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function movingMean(a, r) {
  const o = new Float32Array(a.length); let s = 0, lo = 0, hi = 0;
  for (let i = 0; i < a.length; i++) {
    while (hi < Math.min(a.length, i + r + 1)) s += a[hi++];
    while (lo < i - r) s -= a[lo++];
    o[i] = s / (hi - lo);
  }
  return o;
}

function listen(x) {   // x = one channel at RATE
  let peak = 0; for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  const n = Math.max(0, Math.floor((x.length - N) / HOP) + 1), dur = x.length / RATE;
  if (peak < 1e-4 || n < 200) return { dur, bpm: 0, beats: [], ons: [], loud: [], sub: 4, glides: [], joins: [] };
  const tall = new Float32Array((n + 1 >> 1) * TONES), spot = Array.from({ length: TONES }, (_, i) => 220 * 2 ** (i / 36) * N / RATE);   // a picture of the pitch at every second moment, for zips()
  const edge = []; for (let b = 0; b <= BANDS; b++) edge.push(60 * Math.pow(9500 / 60, b / BANDS) * N / RATE);
  const flux = new Float32Array(n), pitch = new Float32Array(n), loud = new Float32Array(n), band = new Float32Array(n * BANDS);
  const re = new Float32Array(N), im = new Float32Array(N), hist = [0, 1, 2].map(() => new Float32Array(BANDS));
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < N; i++) { re[i] = x[k * HOP + i] / peak * WIN[i]; im[i] = 0; }
    fft(re, im);
    const now = hist[k % 3], old = hist[(k + 1) % 3]; let f = 0, p = 0, e = 0;   // compared with 2 frames ago
    for (let b = 0; b < BANDS; b++) {
      const a = Math.floor(edge[b]), z = Math.max(a + 1, Math.floor(edge[b + 1])); let s = 0;
      for (let i = a; i < z; i++) s += re[i] * re[i] + im[i] * im[i];
      e += s; band[k * BANDS + b] = Math.sqrt(s); const v = Math.log1p(20 * Math.sqrt(s / (z - a))), d = k > 1 ? v - old[b] : 0; now[b] = v;
      if (d > 0) { f += d; p += d * b; }
    }
    if (k % 2 === 0) for (let i = 0; i < TONES; i++) { const p = Math.floor(spot[i]), q = spot[i] - p; tall[(k >> 1) * TONES + i] = Math.sqrt(Math.hypot(re[p], im[p]) * (1 - q) + Math.hypot(re[p + 1], im[p + 1]) * q); }
    flux[k] = f; pitch[k] = f > 0 ? p / f / BANDS : 0; loud[k] = Math.sqrt(e);
  }
  // how much each moment stands out from its surroundings; quiet parts are lifted a little, silence is not
  const mean = movingMean(flux, 30), env = new Float32Array(n);
  for (let k = 0; k < n; k++) env[k] = Math.max(0, flux[k] - mean[k]);
  const near = movingMean(env.map((v) => v * v), 400); let all = 0; for (const v of near) all += v; all = Math.sqrt(all / n) || 1;
  for (let k = 0; k < n; k++) env[k] /= 0.6 * Math.max(Math.sqrt(Math.max(0, near[k])), all * 0.25) + 0.4 * all;

  const at = (k) => (k * HOP + N / 2) / RATE + 0.004, ons = [];   // 0.004: measured on tunes with known times
  for (let k = 3; k < n - 3; k++) {
    const v = env[k]; if (v < 0.45) continue;
    let top = true; for (let j = -3; j <= 3; j++) if (env[k + j] > v || (j < 0 && env[k + j] === v)) top = false;
    if (!top) continue;
    const a = env[k - 1], c = env[k + 1], sh = (a - c) / (2 * (a - 2 * v + c) || -1);
    ons.push({ t: at(k + clamp(sh, -0.5, 0.5)), s: v, p: pitch[k], k });
  }

  // tempo: how well the song matches itself one beat later, leaning towards usual tempos
  const soft = movingMean(env, 1), maxLag = Math.min(n - 1, Math.ceil(60 / 55 / FRAME) * 4), ac = new Float32Array(maxLag + 2);
  for (let l = 20; l <= maxLag; l++) { let s = 0; for (let k = l; k < n; k++) s += soft[k] * soft[k - l]; ac[l] = s / (n - l); }
  const ac1 = (l) => { const i = Math.floor(l), f = l - i; return i + 1 > maxLag ? 0 : ac[i] * (1 - f) + ac[i + 1] * f; };
  let best = 0, per = 50;
  for (let l = 60 / 200 / FRAME; l <= 60 / 60 / FRAME; l += 0.1) {
    const oct = Math.log2(60 / (l * FRAME) / 118), s = (ac1(l) + 0.6 * ac1(2 * l) + 0.3 * ac1(3 * l) + 0.5 * ac1(4 * l)) * Math.exp(-0.5 * (oct / 0.75) ** 2);
    if (s > best) { best = s; per = l; }
  }
  // beats: the best chain of strong moments that are about one beat apart
  const score = new Float32Array(n), from = new Int32Array(n).fill(-1), lo = Math.round(per * 0.6), hi = Math.round(per * 1.6), cost = [];
  for (let d = lo; d <= hi; d++) cost[d] = -60 * Math.log(d / per) ** 2;
  for (let k = 0; k < n; k++) {
    let b = 0, f = -1;
    for (let d = lo; d <= hi && d <= k; d++) { const s = score[k - d] + cost[d]; if (s > b) { b = s; f = k - d; } }
    score[k] = soft[k] + b; from[k] = f;
  }
  let end = n - 1; for (let k = Math.max(0, n - Math.round(per * 1.5)); k < n; k++) if (score[k] > score[end]) end = k;
  const bk = []; for (let k = end; k >= 0; k = from[k]) bk.push(k); bk.reverse();
  while (bk.length && bk[0] - per > -per * 0.1) bk.unshift(Math.max(0, Math.round(bk[0] - per)));
  const same = steady(ons, bk.map(at), per * FRAME, dur, band), beats = same ? same.beats : bk.map(at); if (same) { per = same.per / FRAME; bk.length = 0; for (const t of beats) bk.push(clamp(Math.round((t * RATE - N / 2) / HOP), 0, n - 1)); }
  // does the song divide a beat in 4, or in 3 (shuffle, 6/8)?
  const pow = (parts) => { let s = 0, c = 0; for (let i = 0; i + 1 < bk.length; i++) for (const p of parts) { const k = Math.round(bk[i] + (bk[i + 1] - bk[i]) * p); s += Math.max(soft[k] || 0, soft[k - 1] || 0, soft[k + 1] || 0); c++; } return s / (c || 1); };
  const sub = pow([1 / 3, 2 / 3]) > 1.25 * Math.max(pow([1 / 2]), pow([1 / 4, 3 / 4])) ? 3 : 4;
  const back = phrases(beats, band, tall, n); { let y = 0; for (const o of ons) {   // o.twin: the same note when this phrase was played before
    while (y + 2 < beats.length && beats[y + 1] <= o.t) y++; const m = back[y]; if (!m || o.t < beats[y]) continue; const q = y - m, t = beats[q] + (o.t - beats[y]) / (beats[y + 1] - beats[y]) * (beats[q + 1] - beats[q]);
    let a = 0, z = ons.length; while (a < z) { const c = (a + z) >> 1; if (ons[c].t < t) a = c + 1; else z = c; } if (a && (a === ons.length || t - ons[a - 1].t < ons[a].t - t)) a--; if (ons[a] && Math.abs(ons[a].t - t) < 0.05) o.twin = ons[a].k; } }
  let { glides, joins } = lasting(x, peak, ons, band, edge); zips(ons, tall, n + 1 >> 1); crashes(ons, band, n, per);
  for (const q of swooping(swoops(x, peak), per * FRAME)) {   // a swoop takes the place of what the voice seemed to do there
    if (glides.some((g) => g.a < q.t + 0.25 && g.z > q.t - 0.1) || ons.some((o) => o.zip && o.t > q.t - 0.09 && o.t < q.t + 0.15)) continue; for (const o of ons) if (o.zip * q.d > 0 && o.t > q.t - 0.25 && o.t < q.t) o.zip = 0;   // a zip starts with its note; this one only heard the swoop begin
    const v = joins.lead.find((o) => o.a < q.t - 0.15 && o.z > q.t - 0.12); joins = Object.assign(joins.filter((j) => Math.abs(j.t - q.t - 0.1) > 0.2), { lead: joins.lead }); joins.push({ t: q.t + 0.1, d: q.d, from: v ? Math.max(v.a, q.t - 1.2) : q.t - 0.6, to: q.t + 0.4, swoop: true });
  }
  joins.sort((a, b) => a.t - b.t); glides = echoes(ons, beats, band, n, glides);
  tunes(ons); const gentle = melody(ons, joins.lead, beats, sub, back, (t) => pitch[clamp(Math.round((t * RATE - N / 2) / HOP), 0, n - 1)]); return { steady: !!same, soft: gentle, full: fullness(beats, band, n), dur, bpm: 60 / (per * FRAME), beats, ons, loud, sub, glides, joins };
}

// Music made on a computer keeps one tempo to the end. Then every beat is known exactly, also where nothing marks it, and all beats come from one tempo that fits the starts
// of all sounds together; following from beat to beat loses its way in busy parts. Returned: { per: seconds, beats }, or null for music that speeds up and slows down
function steady(ons, beats, per, dur, band) {
  const O = ons.filter((o) => o.s >= 0.6), W = O.reduce((a, o) => a + o.s, 0); if (O.length < 40 || beats.length < 16) return null;
  const vec = (p, h, list = O) => { let c = 0, s = 0; const f = 2 * Math.PI * h / p; for (const o of list) { c += o.s * Math.cos(f * o.t); s += o.s * Math.sin(f * o.t); } return [c, s]; };   // do the starts fall on the parts of the beat?
  let best = 0, p = per; for (let q = per * 0.985; q < per * 1.015; q += per * per / dur / 40) { let all = 0, top = 0; for (const h of [1, 2, 4, 8, 3, 6]) { const v = Math.hypot(...vec(q, h)) / W; if (h % 3) all += v; top = Math.max(top, v); } if (top + 0.3 * all > best) { best = top + 0.3 * all; p = q; } }
  const low = (o) => { let v = 0; for (let b = 0; b < 7; b++) v += Math.max(0, band[Math.min(o.k + 2, band.length / BANDS - 1) * BANDS + b] - band[Math.max(0, o.k - 4) * BANDS + b]); return v; }, kick = O.map(low), all = kick.reduce((a, v) => a + v, 0) || 1;
  const drum = (q) => { let c = 0, s = 0; O.forEach((o, i) => { c += kick[i] * Math.cos(2 * Math.PI * o.t / q); s += kick[i] * Math.sin(2 * Math.PI * o.t / q); }); return Math.hypot(c, s) / all; };
  for (const k of [2 / 3, 4 / 3]) if (60 / (p * k) > 70 && 60 / (p * k) < 200 && drum(p * k) > 0.35 && drum(p * k) > 2.5 * drum(p)) { p *= k; break; }   // counted in threes by mistake: the kicks are even on a beat of two thirds that length, and not on this one
  const long = [4, 8, 2, 3, 6].map((h) => { const v = vec(p, h); return { h, v: Math.hypot(...v) / W, a: Math.atan2(v[1], v[0]) }; }), fine = long[0].v > 0.7 * Math.max(...long.map((q) => q.v)) ? long[0] : long.sort((a, b) => b.v - a.v)[0]; if (fine.v < 0.4) return null;
  let other = 0; for (let a = 0; a < dur; a += 20) { const part = O.filter((o) => o.t >= a && o.t < a + 20), w = part.reduce((x, o) => x + o.s, 0), v = vec(p, fine.h, part); if (part.length > 20 && Math.hypot(...v) > 0.4 * w && v[0] * Math.cos(fine.a) + v[1] * Math.sin(fine.a) < 0.1 * w) other += w; } if (other > 0.12 * W) return null;   // another tempo somewhere
  const first = fine.a / 2 / Math.PI / fine.h * p, weigh = (parts, from) => { const w = new Float64Array(parts); O.forEach((o, i) => { const u = (o.t - from) / p * parts, r = Math.round(u); if (Math.abs(u - r) < 0.25) w[((r % parts) + parts) % parts] += o.s / W + 1.5 * kick[i] / all; }); for (const t of beats) { const u = (t - from) / p * parts, r = Math.round(u); w[((r % parts) + parts) % parts] += 0.5 / beats.length; } return w; };
  const w = weigh(fine.h, first); let one = 0; for (let i = 0; i < fine.h; i++) if (w[i] > w[one]) one = i; let from = first + one * p / fine.h;
  if (120 / p <= 200) { const v = new Float64Array(8); for (const o of O) { const u = (o.t - from) / p * 8, r = Math.round(u); if (Math.abs(u - r) < 0.25) v[((r % 8) + 8) % 8] += o.s; } const odd = v[1] + v[3] + v[5] + v[7]; if (odd > 0.13 * (odd + v[0] + v[2] + v[4] + v[6])) p /= 2; }   // notes on every eighth part: the beat is really twice as fast
  from = ((from % p) + p) % p; const all2 = []; for (let t = from; t < dur - 0.05; t += p) all2.push(t);
  const old = p < 0.7 * per ? beats.flatMap((t, i) => (i + 1 < beats.length ? [t, (t + beats[i + 1]) / 2] : [t])) : beats, out = [];   // a part that was moved in the studio, often the first or the last: there the followed beats fit clearly better, and stay
  const fit = (B, a, z) => { let y = 0, on = 0, sum = 0; for (const o of O) { if (o.t < a || o.t >= z) continue; while (y + 2 < B.length && B[y + 1] <= o.t) y++; const l = (B[y + 1] - B[y]) / 4, u = (o.t - B[y]) / l; sum += o.s; if (Math.abs(u - Math.round(u)) * l < 0.025) on += o.s; } return sum ? on / sum : 0; };
  for (let i = 0; i < all2.length; i += 16) {
    const a = all2[i] - p / 2, z = i + 16 < all2.length ? all2[i + 16] - p / 2 : dur, mine = fit(all2, a, z), theirs = fit(old, a, z);
    for (const t of theirs > mine + 0.25 ? old.filter((t) => t >= a && t < z) : all2.slice(i, i + 16)) { const gap = t - out[out.length - 1]; if (gap < 0.6 * p) continue; if (gap > 1.5 * p) out.push(t - gap / 2); out.push(t); }
  }
  return { per: p, beats: out };
}

// o.zip: a sound that shoots up or down in less than a fifth of a second, in semitones, or 0. The whole picture of the pitch (3 steps in a semitone) moves along with it
function zips(ons, tall, n) {
  const flat = (k) => { const a = tall.subarray(k * TONES, k * TONES + TONES), m = movingMean(a, 6), v = new Float32Array(TONES); let s = 0; for (let i = 0; i < TONES; i++) { v[i] = Math.max(0, a[i] - m[i]); s += v[i] * v[i]; } s = Math.sqrt(s) || 1; for (let i = 0; i < TONES; i++) v[i] /= s; return v; };
  for (const o of ons) {
    o.zip = 0; const k0 = Math.round(o.k / 2) + 1; if (o.s < 0.8 || k0 + 11 >= n) continue; const F = []; for (let i = 0; i < 11; i++) F.push(flat(k0 + i));
    const moves = []; for (let i = 0; i + 2 < 11; i++) {   // from each moment to 0.04 seconds later
      let best = 0, top = 0, zero = 0; for (let d = -9; d <= 9; d++) { let c = 0; for (let b = Math.max(0, -d); b < Math.min(TONES, TONES - d); b++) c += F[i][b] * F[i + 2][b + d]; if (!d) zero = c; if (c > top) { top = c; best = d; } } moves.push(top > 0.45 && top > 1.3 * zero ? best / 3 : 0);
    }
    for (const up of [1, -1]) { let run = 0, sum = 0; for (const v of moves) { if (v * up >= 0.6) { run++; sum += v / 2; } else { run = 0; sum = 0; } if (run >= 3 && Math.abs(sum) > Math.max(2.9, Math.abs(o.zip))) o.zip = sum; } }
  }
}

// o.crash: a cymbal that rings out over everything: the highest sounds stay up after the hit, more than in the beats before it (an open hi-hat on every beat is not one)
function crashes(ons, band, n, per) {
  const high = new Float32Array(n + 1); for (let k = 0; k < n; k++) { let s = 0; for (let b = BANDS - 9; b < BANDS; b++) s += Math.log(1e-3 + band[k * BANDS + b]); high[k + 1] = high[k] + Math.exp(s / 9); }   // noise fills all of them; the overtones of a note leave holes
  const mean = (a, z) => { a = clamp(Math.round(a), 0, n); z = clamp(Math.round(z), 0, n); return z > a ? (high[z] - high[a]) / (z - a) : 0; }, all = high[n] / n || 1;
  for (const o of ons) { let now = 1e9; for (let k = o.k + 10; k < o.k + 34; k += 3) now = Math.min(now, mean(k, k + 3)); o.crash = o.s > 0.8 && o.k > per && now > 1.3 * all && now > 1.7 * mean(o.k - 4 * per, o.k - 4) && now > 1.25 * mean(o.k + 60, o.k + 90) ? now / all : 0; }
}

// The same sound again some bars later was made the same way, so what was heard in one of them counts for the others too: how long it goes on, where it moves
function echoes(ons, beats, band, n, glides) {
  const T = 6, SIZE = T * BANDS, print = (o) => {   // how it sounds in its first 0.36 seconds
    const v = new Float32Array(SIZE); if (o.k + T * 6 >= n) return null; for (let q = 0; q < T; q++) for (let b = 0; b < BANDS; b++) { let s = 0; for (let j = 0; j < 6; j++) s += band[(o.k + q * 6 + j) * BANDS + b]; v[q * BANDS + b] = Math.log1p(4 * s); }
    let m = 0, e = 0; for (const a of v) m += a; m /= SIZE; for (let i = 0; i < SIZE; i++) { v[i] -= m; e += v[i] * v[i]; } e = Math.sqrt(e) || 1; for (let i = 0; i < SIZE; i++) v[i] /= e; return v;
  };
  const P = ons.map((o) => (o.s > 0.5 ? print(o) : null)), was = ons.map((o) => ({ last: o.last, step: o.step, zip: o.zip })), extra = [], tone = []; { let l = -1; ons.forEach((o, i) => { tone[i] = l; if (o.last > 0.1) l = i; }); }
  const dot = (p, q) => { let c = 0; for (let j = 0; j < SIZE; j++) c += p[j] * q[j]; return c; }, alike = (i, a) => { let c = 0; if (P[i] && P[a]) for (let j = 0; j < SIZE; j++) c += P[i][j] * P[a][j]; return c > ALIKE; }, own = ons.map((o) => glides.filter((g) => g.z > o.t - 0.02 && g.a < o.t + 0.6)); let y = 0;
  ons.forEach((o, i) => {
    if (!P[i]) return; while (y + 2 < beats.length && beats[y + 1] <= o.t) y++; const u = (o.t - beats[y]) / (beats[y + 1] - beats[y]), same = [];
    for (const m of [-8, -4, -2, -1, 1, 2, 4, 8]) {
      const q = y + 4 * m; if (q < 0 || q + 1 >= beats.length) continue; const t = beats[q] + u * (beats[q + 1] - beats[q]); let a = 0, z = ons.length; while (a < z) { const c = (a + z) >> 1; if (ons[c].t < t - 0.04) a = c + 1; else z = c; }
      for (; a < ons.length && ons[a].t < t + 0.04; a++) if (alike(i, a)) same.push(a);
    }
    if (!same.length) return;
    const lasts = [was[i].last, ...same.map((a) => was[a].last)].sort((a, b) => b - a), l = lasts[Math.floor((lasts.length - 1) / 3)]; if (l > o.last) { o.last = l; o.tone = l > 0.1; }
    const most = (k, of = same) => { const v = of.map((a) => was[a][k]).filter(Boolean).sort((a, b) => a - b); return v.length * 2 >= of.length && v.length && v[0] * v[v.length - 1] > 0 ? v[v.length >> 1] : 0; };
    if (!o.step) o.step = most('step', same.filter((a) => { const p = tone[i], q = tone[a]; return p >= 0 && q >= 0 && Math.abs(o.t - ons[p].t - ons[a].t + ons[q].t) < 0.05 && alike(p, q); }));   // a step needs the same note before it too
     if (!o.zip && !own[i].some((g) => g.a < o.t + 0.1)) o.zip = most('zip');
    if (!own[i].length) { const g = same.flatMap((a) => own[a].map((g) => ({ ...g, a: g.a - ons[a].t + o.t, z: g.z - ons[a].t + o.t }))); if (g.length && g.length * 2 >= same.length && g.every((q) => q.d * g[0].d > 0) && !extra.some((q) => Math.abs(q.a - g[0].a) < 0.1) && !glides.some((q) => q.a < g[0].z && q.z > g[0].a)) extra.push(g[0]); }
  });
  const from = new Map(ons.map((o, i) => [o.k, i])); ons.forEach((o, i) => { const j = from.get(o.twin); if (o.twin === undefined) return; const c = P[i] && P[j] ? dot(P[i], P[j]) : 0; if (c < 0.6) o.twin = undefined; o.exact = c > 0.85; });   // the same place in the phrase, but another sound
  // o.g: the number of its sound. All starts with one number sound nearly the same, wherever they are in the song
  // How near is nearly the same: nearer than 99 of 100 pairs taken from anywhere in this song
  const some = ons.map((o, i) => i).filter((i) => P[i]), pairs = []; for (let i = 0; i < some.length; i++) for (const m of [0.29, 0.53, 0.77]) { const j = (i + Math.round(some.length * m)) % some.length; if (j !== i) pairs.push(dot(P[some[i]], P[some[j]])); }
  const near = clamp(pairs.sort((a, b) => b - a)[Math.floor(pairs.length / 100)] || ALIKE, 0.9, ALIKE);
  const kinds = []; some.sort((a, b) => ons[b].s - ons[a].s).forEach((i) => {
    let best = near, g = -1; kinds.forEach((q, k) => { const c = dot(P[i], q); if (c > best) { best = c; g = k; } }); if (g < 0) { g = kinds.length; kinds.push(P[i]); } ons[i].g = g; });
  // what turned out to be one sound in two groups: the middle of each group is compared, and they are put together
  const size = kinds.map(() => 0), mids = kinds.map(() => new Float32Array(SIZE)); some.forEach((i) => { size[ons[i].g]++; const c = mids[ons[i].g]; for (let j = 0; j < SIZE; j++) c[j] += P[i][j]; });
  mids.forEach((c) => { const e = Math.sqrt(dot(c, c)) || 1; for (let j = 0; j < SIZE; j++) c[j] /= e; }); const into = kinds.map((_, k) => k), order = [...into].sort((a, b) => size[b] - size[a]);
  order.forEach((g, k) => { let best = ALIKE; for (let j = 0; j < k; j++) { const h = order[j]; if (into[h] !== h) continue; const c = dot(mids[g], mids[h]); if (c > best) { best = c; into[g] = h; } } }); some.forEach((i) => { ons[i].g = into[ons[i].g]; });
  return [...glides, ...extra].sort((a, b) => a.a - b.a);
}

// The lead voice: the one pitch that stands out most, followed over the whole song as an ear follows a melody. [{ t, d, from, to }]: at t it goes straight on to
// another pitch, d semitones away, without a new start; from and to are the beginning of the note before and the end of the one after
function voice(m, n, ons) {
  const LOW = 175, PER = 3, Q = 118, S = new Float32Array(n * Q), w = new Float32Array(TOP), at = []; for (let q = 0; q < Q; q++) { const f = LOW * 2 ** (q / 12 / PER) * M / RATE; at.push([1, 2, 3, 4, 5, 6, 7].map((h) => f * h).filter((b) => b < TOP - 3)); }
  let top = 0; for (let k = 0; k < n; k++) {   // how well each pitch explains what is heard, with its overtones
    const row = m.subarray(k * TOP, k * TOP + TOP), mean = movingMean(row, 9); for (let b = 2; b < TOP; b++) w[b] = Math.sqrt(Math.max(0, row[b] - 1.3 * mean[b]) * Math.sqrt(b)); let best = 0;
    for (let q = 0; q < Q; q++) { let s = 0, g = 1; for (const b of at[q]) { const i = Math.floor(b), r = b - i; s += g * Math.max(w[i] * (1 - r) + w[i + 1] * r, 0.7 * Math.max(w[i], w[i + 1])); g *= 0.82; } S[k * Q + q] = s; best = Math.max(best, s); } top += best;
  }
  if (!top) return Object.assign([], { lead: [] }); top /= n; const from = new Uint8Array(n * Q); let old = new Float32Array(Q), now = new Float32Array(Q), q = 0;
  for (let k = 0; k < n; k++) {   // the best way through: small moves cost little, a jump costs more
    let hi = 0; for (let i = 1; i < Q; i++) if (old[i] > old[hi]) hi = i; const floor = old[hi];
    for (let i = 0; i < Q; i++) { let b = floor - 0.9 * top, f = hi; for (let p = Math.max(0, i - 5); p <= Math.min(Q - 1, i + 5); p++) { const v = old[p] - 0.045 * top * Math.abs(p - i); if (v > b) { b = v; f = p; } } now[i] = b - floor + S[k * Q + i]; from[k * Q + i] = f; } [old, now] = [now, old];
  }
  for (let i = 1; i < Q; i++) if (old[i] > old[q]) q = i; const P = new Float32Array(n), loud = new Float32Array(n); for (let k = n - 1; k >= 0; k--) { P[k] = q / PER; loud[k] = S[k * Q + q] / top; q = from[k * Q + q]; }
  const N = []; let c = null; for (let k = 0; k < n; k++) {   // its notes: where the pitch stays, a vibrato is staying
    if (loud[k] < 0.5) continue; if (c && k - c.z <= 4 && Math.abs(P[k] - c.p) < 0.85) { c.z = k; c.v.push(loud[k]); c.p += (P[k] - c.p) * 0.2; } else { c = { a: k, z: k, p: P[k], v: [loud[k]] }; N.push(c); } }
  for (const q of N) {   // how far it stands out above any other voice; octaves, fourths and fifths are mostly its own overtones
    let x = 0, y = 0; for (let k = q.a; k <= q.z; k++) { let o = 0; for (let i = 0; i < Q; i++) { const d = Math.abs(i / PER - q.p) % 12; if (d > 1.2 && d < 10.8 && Math.abs(d - 7) > 0.8 && Math.abs(d - 5) > 0.8) o = Math.max(o, S[k * Q + i]); } x += loud[k] * top; y += o; } q.lead = x / (y || 1);
  }
  const solid = N.filter((q) => q.z - q.a >= 3), time = (k) => (k * STEP + M / 2) / RATE, out = [];
  for (let i = 1; i < solid.length; i++) {
    const a = solid[i - 1], b = solid[i], end = a.v.slice(-3), stays = end.reduce((x, y) => x + y, 0) / end.length > 0.6 * Math.max(...a.v), d = b.p - a.p; if (b.a - a.z > 4 || !stays || Math.abs(d) < 0.8 || Math.abs(d) > 11.4 || Math.min(a.lead, b.lead) < (Math.max(a.lead, b.lead) > 1.8 ? 1 : LEADS)) continue;   // an octave is mostly a mistake of this ear
    let t = (time(a.z) + time(b.a)) / 2, near = null; for (const o of ons) if (o.s > 0.3 && Math.abs(o.t - t) < 0.07 && (!near || o.s > near.s)) near = o; if (near) t = near.t; out.push({ t, d, from: time(a.a) - STEP / RATE / 2, to: time(b.z) + STEP / RATE / 2, i, held: Math.max(a.z - a.a, b.z - b.a) >= 9 });
  }
  return Object.assign(out.filter((q, k) => q.held || [1, 2].some((j) => out[k + j] && out[k + j].i === q.i + j && out[k + j].held)), { lead: solid.map((q) => ({ clear: q.lead > LEADS && Math.max(...q.v) > 0.8 && q.z - q.a >= 3, a: time(q.a) - STEP / RATE / 2, z: time(q.z) + STEP / RATE / 2 })) });   // two short notes stay two short notes, but short ones that run into a held one belong to it
}

// Swoops: everything that rings falls (or shoots up) together, half an octave or more in a moment. For lasting() that is a blur, so this looks with short windows: the lines
// that were there just before are followed on straight ways up and down, and one way has to fit much better than the same way in the other direction. [{ t, d, v: how sure }]
function swoops(x, peak) {
  const W = 1100, SIZE = 2048, U = 104, n = Math.max(0, Math.floor((x.length - W) / HOP)), S = new Float32Array(n * U), E = new Float32Array(n), done = new Uint8Array(n), row = new Float32Array(U), at = Float32Array.from({ length: U }, (_, u) => 250 * 2 ** (u / 24) * SIZE / RATE), win = Float32Array.from({ length: W }, (_, i) => (0.5 - 0.5 * Math.cos(2 * Math.PI * i / W)) / peak), re = new Float32Array(SIZE), im = new Float32Array(SIZE), mag = new Float32Array(SIZE / 2);
  const put = (k) => { let all = 0; for (let u = 0; u < U; u++) { const i = Math.floor(at[u]), f = at[u] - i; row[u] = (mag[i] * (1 - f) + mag[i + 1] * f) * Math.sqrt(at[u]); all += row[u]; } E[k] = all / U; const mean = movingMean(row, 9); for (let u = 0; u < U; u++) S[k * U + u] = clamp(row[u] / (mean[u] + 1e-4) - 1, -0.4, 1.6); done[k] = 1; };
  const look = (k, q) => {   // two moments in one transform
    re.fill(0); im.fill(0); for (let i = 0; i < W; i++) { re[i] = x[k * HOP + i] * win[i]; im[i] = x[q * HOP + i] * win[i]; } fft(re, im);
    for (let b = 20; b < 480; b++) mag[b] = Math.sqrt((re[b] + re[SIZE - b]) ** 2 + (im[b] - im[SIZE - b]) ** 2) / 2; put(k); for (let b = 20; b < 480; b++) mag[b] = Math.sqrt((im[b] + im[SIZE - b]) ** 2 + (re[SIZE - b] - re[b]) ** 2) / 2; put(q);
  };
  const on = (k, u) => { const i = Math.floor(u), f = u - i, p = k * U + i; return S[p] * (1 - f) + S[p + 1] * f; }, was = new Float32Array(U), last = 14;
  const fits = (k, by) => {   // [how well, semitones] for a swoop that begins at moment k, seen at every moment or at every second one
    was.fill(0); for (let j = by; j <= 8; j += by) for (let u = 0, p = (k - j) * U; u < U; u++) was[u] += S[p + u] * by / 8; const lines = []; for (let u = 2; u < U - 2; u++) if (was[u] > 0.55 && was[u] >= was[u - 1] && was[u] > was[u + 1]) lines.push(u); let v = 0, d = 0; if (lines.length < 2) return [v, d];
    for (let r = 0.85; r < 2.3; r += 0.12 * by) for (const up of [1, -1]) {   // r: twenty-fourths of an octave in a hundredth of a second
      let sum = 0, good = 0; for (const u of lines) {
        let a = 0, c = 0, z = 0, o = 0, t = 2 + by; for (; t <= last; t += by) { const p = u + up * r * (t - 1); if (p < 0 || p >= U - 1) break; a += on(k + t, p); c++; } if (c * by < last - 4 || a <= 0.3 * c) continue;
        for (let q = 2 + by; q < t; q += by) { const p = u - up * r * (q - 1); if (p >= 0 && p < U - 1) z += on(k + q, p); o += S[(k + q) * U + u]; } const g = (a - Math.max(0, z) - 0.3 * Math.max(0, o)) / c; if (g > 0.2) { good++; sum += g; }
      }
      if (good > 1 && sum > v) { v = sum; d = r * up * last / 2; } }
    return [v, d];
  };
  let loud = 0, m = 0; for (let k = 0; k + 2 < n; k += 4) { look(k, k + 2); loud += E[k] + E[k + 2]; m += 2; } loud /= m || 1; const all = [], near = [];
  for (let k = 10; k < n - 24; k += 2) if (E[k] >= 0.25 * loud && E[k]) { const v = fits(k, 2)[0]; if (v > 1) near.push([v, k]); }
  const seen = new Uint8Array(n); for (const [, k] of near) for (let q = k - 2; q <= k + 2; q++) { if (q < 10 || q > n - 24 || seen[q]) continue; seen[q] = 1; for (let t = q - 8; t <= q + last; t++) if (!done[t]) { let z = t + 2; while (z < n - 1 && done[z]) z += 2; look(t, z); } const [v, d] = fits(q, 1); if (v > 0.9 && Math.abs(d) > 6.5) all.push({ t: (q * HOP + W / 2) / RATE, d, v }); }
  const out = []; for (const q of all.sort((a, b) => b.v - a.v)) if (!out.some((o) => Math.abs(o.t - q.t) < 0.3)) out.push(q); return out;
}
// The sure ones, and those less sure that come whole bars before or after a sure one
function swooping(all, per) { const sure = all.filter((q) => q.v > 1.6), bar = 4 * per; return all.filter((q) => sure.some((o) => o === q || (o.d * q.d > 0 && Math.abs(o.t - q.t) < 33 * per && Math.abs((q.t - o.t) / bar - Math.round((q.t - o.t) / bar)) * bar < 0.07))).sort((a, b) => a.t - b.t); }

// How long does the tone that starts at each note go on (o.last, in seconds; 0 = a drum, or nothing new; o.tone: it is a note, not a drum)? The tone is followed by its own
// overtones, so drums over it do not end it. The next note of the tune does, and so does the same note played again.
function lasting(x, peak, ons, band, edge) {
  const n = Math.max(0, Math.floor((x.length - M) / STEP) + 1), m = new Float32Array(n * TOP), re = new Float32Array(M), im = new Float32Array(M);
  for (let k = 0; k < n; k += 2) {   // two moments in one transform
    const two = k + 1 < n; for (let i = 0; i < M; i++) { re[i] = x[k * STEP + i] / peak * WIDE[i]; im[i] = two ? x[(k + 1) * STEP + i] / peak * WIDE[i] : 0; } fft(re, im);
    for (let b = 1; b < TOP; b++) { const a = re[b], c = im[b], d = re[M - b], e = im[M - b]; m[k * TOP + b] = Math.sqrt((a + d) ** 2 + (c - e) ** 2) / 2; if (two) m[(k + 1) * TOP + b] = Math.sqrt((c + e) ** 2 + (d - a) ** 2) / 2; }
  }
  const wide = (b) => 1 + Math.round(b * 0.012), near = (k, b) => { let v = 0; for (let i = Math.max(1, b - wide(b)); i <= Math.min(TOP - 1, b + wide(b)); i++) v = Math.max(v, m[k * TOP + i]); return v; };
  const around = (k, b) => { const r = 8 + Math.round(b * 0.06), a = Math.max(4, b - r), z = Math.min(TOP - 1, b + r); let s = 0; for (let i = a; i <= z; i++) s += m[k * TOP + i]; return s / (z - a + 1); };
  const sum = (P) => P.reduce((s, q) => s + q.w, 0), slot = (b) => { let i = 0; while (i < BANDS - 1 && edge[i + 1] * M / N <= b) i++; return i; };
  const info = ons.map((o) => {   // the overtones that are new at this note, strongest first
    const k = Math.ceil((o.t + 0.012) * RATE / STEP), before = Math.max(0, Math.floor((o.t * RATE - M + 300) / STEP)), pk = []; if (k + 1 >= n) return { P: [], w: 0, all: 0, k: n - 1, before };
    for (let b = 14; b < TOP - 3; b++) {
      const at = (i) => (m[k * TOP + i] + m[(k + 1) * TOP + i]) / 2, v = at(b); if (v < 1e-3 || at(b - 1) > v || at(b + 1) > v || at(b - 2) > v || at(b + 2) > v) continue;
      if (v >= 3 * around(k, b) || v >= 3 * around(k + 1, b)) pk.push({ b, v, w: v * Math.sqrt(b), fresh: v > 1.6 * near(before, b) });
    }
    const best = pk.sort((a, b) => b.w - a.w).slice(0, 8), P = best.filter((q) => q.fresh); return { P, w: sum(P), all: sum(best), k, before };
  });
  ons.forEach((o, i) => {
    const I = info[i]; o.fresh = I.all ? I.w / I.all : 0; o.ring = I.w; o.last = 0; o.tone = false; if (!I.P.length || I.w < 0.33 * I.all) return;
    let end = I.k, miss = 0;
    for (let k = I.k; k < Math.min(n, I.k + 75); k++) { let v = 0; for (const q of I.P) { const u = near(k, q.b); if (u > 1.6 * around(k, q.b)) v += Math.min(u, q.v) / q.v * q.w; } if (v >= 0.45 * I.w) { end = k; miss = 0; } else if (++miss > 3) break; }
    let e = (end * STEP + M / 2) / RATE; const slots = [...new Set(I.P.map((q) => slot(q.b)))];
    for (let j = i + 1; j < ons.length && ons[j].t < e; j++) {
      const q = ons[j], J = info[j]; if (q.t < o.t + 0.06) continue;
      const other = sum(J.P.filter((a) => !I.P.some((z) => Math.abs(z.b - a.b) <= wide(a.b)))); let was = 0, is = 0; for (const a of I.P) { was += near(J.before, a.b) * Math.sqrt(a.b); is += near(J.k, a.b) * Math.sqrt(a.b); }
      const level = (a, z, f) => { let v = f === Math.min ? 1e9 : 0, c = 0; for (let k = Math.max(0, q.k + a); k <= Math.min(band.length / BANDS - 1, q.k + z); k++) { let s = 0; for (const b of slots) s += band[k * BANDS + b]; if (f) v = f(v, s); else v += s; c++; } return f ? v : v / (c || 1); };
      const old = level(-16, -7), dip = level(-6, 0, Math.min), now = level(3, 8);   // a short hole, then as loud as before = played again
      if (other >= 0.6 * I.w || is > 1.5 * was || (dip < 0.72 * old && now > 0.8 * old)) { e = q.t; break; }
    }
    o.last = Math.max(0, e - o.t); o.tone = o.last > 0.1;   // a drum rings out sooner
  });
  // o.step: how many semitones the tune goes at this note: the tones that stop here against those that begin here. 0 = none, or not clear
  const exact = (k, b) => { let i = b; for (let j = b - 2; j <= b + 2; j++) if (m[k * TOP + j] > m[k * TOP + i]) i = j; const l = m[k * TOP + i - 1], v = m[k * TOP + i], c = m[k * TOP + i + 1]; return 12 * Math.log2(i + clamp((l - c) / (2 * (l - 2 * v + c) || -1), -0.5, 0.5)); };
  let heard = null;   // the last tone and when it ended, for a tune with small gaps
  ons.forEach((o, i) => {
    const I = info[i], k = I.before, z = Math.min(n - 1, I.k + 1), gone = []; o.step = 0; if (!I.P.length || k < 2) return;
    for (let b = 12; b < TOP - 3; b++) { const v = m[k * TOP + b]; if (v < 1e-3 || v < m[k * TOP + b - 1] || v <= m[k * TOP + b + 1] || v < 3 * around(k, b) || near(z, b) > 0.5 * v) continue; gone.push([exact(k, b), v * Math.sqrt(b)]); }
    gone.sort((a, b) => b[1] - a[1]).splice(8); const come = I.P.map((q) => [exact(I.k, q.b), q.w]); let A = gone.reduce((x, q) => x + q[1], 0); const B = come.reduce((x, q) => x + q[1], 0); if (B < 0.25 * I.all || o.last < 0.1) return; const was = heard; heard = { t: o.t, z: o.t + o.last, come }; if (!A && was && o.t - was.t < 1.3 && o.t > was.z) gone.push(...was.come); A ||= gone.reduce((x, q) => x + q[1], 0); if (!A) return;
    let best = 0, top = 0, next = 0; const val = []; for (let d = -14; d <= 14; d += 0.25) { let v = 0; for (const [p, w] of gone) for (const [q, u] of come) { const e = q - p - d; if (Math.abs(e) < 0.7) v += Math.min(w / A, u / B) * Math.exp(-e * e * 10); } v *= 1 - Math.abs(d) / 45; val.push([d, v]); if (v > top) { top = v; best = d; } }
    for (const [d, v] of val) if (d * best < 0) next = Math.max(next, v); if (top > 0.35 && next < 0.8 * top && Math.abs(best) > 0.7) { const mid = (Q) => Q.reduce((x, q) => x + q[0] * q[1], 0) / Q.reduce((x, q) => x + q[1], 0), way = mid(come) - mid(gone); if (way * best > 0 || Math.abs(way) < 3) o.step = best; }   // and what begins is not clearly on the other side of what stops
  });
  // Where does the pitch glide? Every clear line in the sound is followed from moment to moment; a glide is where several lines bend the same way together
  // (a sung or played note always has overtones that move with it). [{ a, z: from and to when, d: semitones, share: how much of what is heard moves }]
  const lines = [], sum1 = new Float32Array(n); let open = [];
  for (let k = 0; k < n; k++) {
    let top = 0; for (let b = 10; b < TOP - 3; b++) top = Math.max(top, m[k * TOP + b] * Math.sqrt(b)); const pk = [];
    if (top > 0.02) for (let b = 10; b < TOP - 3; b++) { const v = m[k * TOP + b], l = m[k * TOP + b - 1], r = m[k * TOP + b + 1], w = v * Math.sqrt(b); if (v < l || v <= r || w < 0.045 * top || v < 2.6 * around(k, b)) continue; pk.push({ s: 12 * Math.log2(b + clamp((l - r) / (2 * (l - 2 * v + r) || -1), -0.5, 0.5)), w }); sum1[k] += w; }
    pk.sort((x, y) => y.w - x.w); const go = [];
    for (const q of open.sort((x, y) => y.w - x.w)) {   // each line goes on to the nearest peak
      const e = q.s.length - 1, want = q.s[e] + (e ? clamp(q.s[e] - q.s[e - 1], -1.3, 1.3) * 0.6 : 0); let best = null, d = e && Math.abs(q.s[e] - q.s[e - 1]) > 0.5 ? 1.3 : 0.9; for (const p of pk) if (!p.used && Math.abs(p.s - want) < d && p.w > 0.3 * q.w && p.w < 4 * q.w) { d = Math.abs(p.s - want); best = p; }
      if (best) { best.used = true; q.s.push(best.s); q.ws.push(best.w); q.w = best.w; go.push(q); } else if (q.s.length > 3) lines.push(q);
    }
    for (const p of pk) if (!p.used) go.push({ k, s: [p.s], ws: [p.w], w: p.w }); open = go;
  }
  lines.push(...open.filter((q) => q.s.length > 3));
  const bend = [];   // the parts of the lines that keep going up, or down
  for (const q of lines) for (const up of [1, -1]) for (let i = 1; i < q.s.length; i++) { if ((q.s[i] - q.s[i - 1]) * up < 0.12) continue; let e = i; while (e + 1 < q.s.length && (q.s[e + 1] - q.s[e]) * up > 0.12) e++; const d = q.s[e] - q.s[i - 1]; if (Math.abs(d) >= 1.1 && e - i >= 1) bend.push({ a: q.k + i - 1, z: q.k + e, d, s: q.s[i - 1], w: q.ws.slice(i - 1, e + 1).reduce((x, y) => x + y, 0) }); i = e; }
  bend.sort((x, y) => y.w - x.w); const glides = [];
  for (const q of bend) { if (q.in) continue; const with_ = bend.filter((p) => !p.in && p.d * q.d > 0 && Math.min(p.z, q.z) - Math.max(p.a, q.a) >= 0.5 * Math.min(p.z - p.a, q.z - q.a) && Math.abs(p.d - q.d) < 0.45 * Math.max(Math.abs(p.d), Math.abs(q.d)) + 0.3); for (const p of with_) p.in = true;
    const far = with_.filter((p, i) => with_.every((o, j) => j >= i || Math.abs(o.s - p.s) > 1.7)).length; let all = 0; for (let k = q.a; k <= q.z; k++) all += sum1[k]; const share = with_.reduce((x, p) => x + p.w, 0) / all; if (far > 1 ? share >= (q.z - q.a > 2 ? 0.17 : 0.27) : share >= 0.35 && q.z - q.a > 2 && Math.abs(q.d) > 1.8) glides.push({ a: (q.a * STEP + M / 2) / RATE, z: (q.z * STEP + M / 2) / RATE, d: q.d, n: far, share, lines: with_.map((p) => p.s) }); }
  return { glides: glides.sort((x, y) => x.a - y.a), joins: voice(m, n, ons) };
}

// holds = how many tiles may be long, hold = the longest one, in beats
// faint = a sound weaker than this does not end a long tile (none: every sound ends it)
// same = two tiles in one column are never closer than this; the height of the tiles in game.js depends on it (APART)
// run = how many tiles there must be room for in 4 beats before an even run gets all its notes, and not only the beats
// fill = where there is a tune, this much of the room it leaves is for drums
// quick = how many times in a row the next tile may come within QUICK (or near): a burst, not a drum roll
// turns = how often a slide may bend, bend = seconds between its turns at least
// flicks = seconds between two flick tiles at least, free = the time after one before the next tile
// gap = shortest time between tiles, rate = tiles a second, fall = seconds a tile needs to reach the line
const LEVELS = {
  easy: { run: 7, same: 0.6, gap: 0.24, rate: 2.7, fill: 0.8, fall: 1.7, w: [1.4, 0.8, 0.2], pairs: 0, holds: 0.4, hold: 3, turns: 1, bend: 0.42, flicks: 1.3, flick: 8, many: 20, free: 0.55, other: 0.5 },
  normal: { run: 6, same: 0.5, gap: 0.16, quick: 2, rate: 5.3, fill: 0.8, fall: 1.4, w: [1.3, 1, 0.55], pairs: 0.06, holds: 0.35, hold: 3, turns: 2, bend: 0.34, flicks: 0.85, flick: 13, many: 20, free: 0.4, other: 0.34 },
  hard: { run: 4, same: 0.42, gap: 0.1, quick: 2, rate: 6.4, fill: 0.3, fall: 1.25, w: [1.2, 1, 0.65], pairs: 0.09, holds: 0.3, hold: 3, faint: 0.7, turns: 3, bend: 0.25, flicks: 0.7, flick: 16, many: 20, free: 0.31, other: 0.25 },
  extreme: { run: 1, same: 0.36, gap: 0.09, quick: 4, near: 0.165, rate: 7.6, fill: 0.3, fall: 1.15, w: [1.18, 1, 0.75], pairs: 0.1, holds: 0.3, hold: 3, faint: 0.7, turns: 4, bend: 0.22, flicks: 0.6, flick: 18, many: 20, free: 0.25, other: 0.22 },
};
const NOTE = 0.45;   // o.tune from here on: a note, not a drum
const QUICK = 0.2, rattles = (all, t, most, near = QUICK) => {   // would a tile at t make a run of quick ones longer than that?
  if (!most) return false; let n = 0; for (const by of [-1, 1]) for (let at = t, z; ; at = z) { z = undefined; for (const q of all) { const d = (q.t - at) * by; if (d > 0.03 && d < near && (z === undefined || d < (z - at) * by)) z = q.t; } if (z === undefined) break; if (++n > most) return true; } return false;
};
const LONG = 0.36, HELD = 0.2;   // a shorter sound is an ordinary tile; a note that is heard to go on for LONG is held for HELD at least
const FREE = 0.15;   // after a long tile: time to lift the finger
const TAIL = 0.14, LIFT = 0.145;   // a slide goes on at least this long after its last bend, and then there is time to lift the finger
const TONAL = 0.25;   // the starts of an even run bring new tones at least this much; a kick and a hi-hat in turn do not
const CALM = 0.15;   // so much of a level's tiles a second is taken from the drums in the calmest parts
const SHORT = 0.75;   // a slide over a busy riff is no longer than this
const FAST = 0.5;   // the same sound again this soon: taps, depending on the sound
const AGAIN = 0.58;   // two bars are the same phrase from here on; places that have nothing to do with each other are at about 0.1
const PLAIN = 0.5;   // stands out no more than the notes around it
const KEPT = { flick: 0.6, hold: 0.5 }, SHARE = { flick: 0.4, hold: 0.25 };   // a sound that would be a flick (or held) this often is one always
const ONTO = 0.16, BEND = 0.16;   // a slide starts to bend this many seconds before a turn, and ends as long after it, or less when turns are close (game.js)

// The same sound gets the same kind of tile every time it comes: the map is made once, then it is decided for every sound what it is, and the map is made again
function makeMap(L, level, flicking) {   // flicking: only to find out where flicks fit, see withFlicks
  const C = LEVELS[level], names = naming(L), first = build(L, level, undefined, flicking), not = new Set(); let m = first;
  for (let round = 0; round < 8; round++) {   // what cannot be kept most of the times is not done at all: then that sound is a tap, always
    const want = kinds(L, C, first, names, not, flicking), tiles = new Map(), count = new Map(); m = build(L, level, want, flicking); for (const n of m.out) if (n.flick || n.len) tiles.set(n.t, n);
    const by = new Map(m.notes.map((o) => [o.k, tiles.get(o.t)])); for (const [k, w] of want) { if (!w.key) continue; const n = by.get(k), v = count.get(w.key) || [0, 0, w.flick ? KEPT.flick : KEPT.hold]; v[0]++; if (n && (w.flick ? n.flick : n.len)) v[1]++; count.set(w.key, v); }
    let more = false; for (const [key, [all, ok, part]] of count) if (ok < all * part) { not.add(key); more = true; } if (!more) break;
  }
  return m.out;
}
// Where the song comes back to something it played before: for each beat the earlier beat it repeats, or -1. The pitch and the sound of each beat, without what is always there, are compared over two bars
function phrases(beats, band, tall, n) {
  const B = beats.length - 1, PARTS = 4, TONE = Math.floor(TONES / 3), D = PARTS * (BANDS + TONE), F = Array.from({ length: Math.max(0, B) }, () => new Float32Array(D)), frame = (t) => clamp(Math.round((t * RATE - N / 2) / HOP), 0, n - 1);
  for (let b = 0; b < B; b++) for (let p = 0; p < PARTS; p++) {
    const len = beats[b + 1] - beats[b], a = frame(beats[b] + len * p / PARTS), z = Math.max(a + 2, frame(beats[b] + len * (p + 1) / PARTS)), o = p * (BANDS + TONE);
    for (let k = a; k < z && k < n; k++) { for (let i = 0; i < BANDS; i++) F[b][o + i] += Math.sqrt(band[k * BANDS + i]) / (z - a); if (k % 2 === 0) for (let i = 0; i < TONE; i++) F[b][o + BANDS + i] += (tall[(k >> 1) * TONES + i * 3] + tall[(k >> 1) * TONES + i * 3 + 1] + tall[(k >> 1) * TONES + i * 3 + 2]) / (z - a); }
  }
  for (const [from, size] of [[0, BANDS], [BANDS, TONE]]) {   // the two halves weigh the same
    const mean = new Float32Array(D); for (const f of F) for (let i = 0; i < D; i++) mean[i] += f[i] / B;
    for (const f of F) { let e = 0; for (let p = 0; p < PARTS; p++) for (let i = 0; i < size; i++) { const j = p * (BANDS + TONE) + from + i; f[j] -= mean[j]; e += f[j] * f[j]; } e = Math.sqrt(2 * e) || 1; for (let p = 0; p < PARTS; p++) for (let i = 0; i < size; i++) f[p * (BANDS + TONE) + from + i] /= e; }
  }
  const line = new Float32Array(Math.max(0, B)), top = new Float32Array(Math.max(0, B)).fill(-1), back = new Int32Array(Math.max(0, B)), rows = new Map();
  for (let m = 4; m < B; m += 4) {
    for (let b = m; b < B; b++) { const p = F[b], q = F[b - m]; let c = 0; for (let j = 0; j < D; j++) c += p[j] * q[j]; line[b] = c; }
    const row = new Float32Array(B).fill(-1); rows.set(m, row); let c = 0; for (let b = m; b < B; b++) { c += line[b] - (b >= m + 8 ? line[b - 8] : 0); if (b >= m + 7) for (let j = b - 7; j <= b; j++) row[j] = Math.max(row[j], c / 8); }
    for (let b = m; b < B; b++) if (row[b] > top[b]) { top[b] = row[b]; back[b] = m; }
  }
  for (let b = 1; b < B; b++) if (back[b - 1] && rows.get(back[b - 1])[b] > Math.max(AGAIN, top[b] - 0.08)) back[b] = back[b - 1]; else if (top[b] <= AGAIN) back[b] = 0;   // it stays with the same earlier place as long as that fits nearly as well
  if (B > 0 && top[0] <= AGAIN) back[0] = 0; return back;
}
// o.tune: how much this start is a note with a pitch, new at this moment, from 0 (a drum) to 1. A sound is one or the other all through the song, so all starts that sound the same are asked together
function tunes(ons) {
  const by = new Map(); for (const o of ons) if (o.g !== undefined) { const v = by.get(o.g) || [0, 0]; v[0]++; v[1] += o.fresh; by.set(o.g, v); }
  let a = 0, z = 0; for (const o of ons) {   // compared with the notes in the seconds around it
    while (ons[a].t < o.t - 8) a++; while (z < ons.length && ons[z].t < o.t + 8) z++; const near = []; for (let i = a; i < z; i++) if (ons[i].fresh > 0.4) near.push(ons[i].ring); near.sort((p, q) => p - q);
    const v = by.get(o.g), f = v ? 0.5 * o.fresh + 0.5 * v[1] / v[0] : o.fresh; o.tune = near.length ? f * Math.sqrt(Math.min(1, o.ring / (near[near.length >> 1] || 1))) : 0;
  }
  for (const v of again(ons).values()) { const m = v.reduce((x, o) => x + o.tune, 0) / v.length; for (const o of v) o.tune = m; }   // and it is the same every time the phrase comes back
}
// o.mel: a note of the main melody starts here. These are the notes a player hears first, so they get a tile before any drum. Returned: those that begin so
// softly that there is no start to hear in the sound; they are put on the beat if they are close to it
const again = (ons) => { const by = new Map(ons.map((o) => [o.k, o])), first = new Map(), all = new Map(); for (const o of ons) { const f = by.has(o.twin) ? first.get(o.twin) : o.k; first.set(o.k, f); if (!all.has(f)) all.set(f, []); all.get(f).push(o); } return all; };   // the same note of a phrase, every time it comes back
function melody(ons, lead, beats, sub, back, pitchAt) {
  const soft = [];
  for (const q of lead || []) { if (!q.clear) continue; let o = null; for (const e of ons) if (e.s > 0.3 && Math.abs(e.t - q.a) < 0.08 && (!o || Math.abs(e.t - q.a) < Math.abs(o.t - q.a))) o = e; if (o) o.mel = true; else soft.push({ t: q.a }); }
  for (const v of again(ons).values()) if (v.filter((o) => o.mel).length >= v.length / 3) for (const o of v) o.sung = !o.mel;   // heard as the melody in a third of them: the others (o.sung) come next in line for a tile
  let y = 0; soft.forEach((o, i) => {
    while (y + 2 < beats.length && beats[y + 1] <= o.t) y++; const len = beats[y + 1] - beats[y], g = beats[y] + Math.round((o.t - beats[y]) / len * sub) * len / sub; if (Math.abs(g - o.t) < 0.06) o.t = g; Object.assign(o, { k: -1 - i, p: pitchAt(o.t), mel: true, soft: true, s: 0.5, w: 0.5 });
    const m = back[y]; if (!m || o.t < beats[y] - 0.01) return; const t = beats[y - m] + (o.t - beats[y]) / len * (beats[y - m + 1] - beats[y - m]), was = [...soft.slice(0, i), ...ons].find((v) => Math.abs(v.t - t) < 0.06); if (was) o.twin = was.k;
  });
  return soft.filter((o, i) => !i || o.t - soft[i - 1].t > 0.05);
}
// How full the song sounds at each beat, from 0 (its calmest parts) to 1 (its biggest): how much there is in all bands together. A song that is the same all through is 0.5 everywhere
function fullness(beats, band, n) {
  const B = beats.length - 1, at = (t) => clamp(Math.round((t * RATE - N / 2) / HOP), 0, n), sum = new Float32Array(n + 1); for (let k = 0; k < n; k++) { let s = 0; for (let b = 0; b < BANDS; b++) s += Math.sqrt(band[k * BANDS + b]); sum[k + 1] = sum[k] + s; }
  const mean = (a, z) => { a = at(beats[clamp(a, 0, B)]); z = at(beats[clamp(z, 0, B)]); return z > a ? (sum[z] - sum[a]) / (z - a) : 0; }, v = []; for (let b = 0; b < B; b++) { const f = b - b % 4; v.push(0.6 * mean(f, f + 4) + 0.4 * mean(f, f + 16)); }
  if (B < 16) return v.map(() => 0.5); const q = [...v].sort((a, b) => a - b), lo = q[Math.floor(B * 0.1)], hi = q[Math.floor(B * 0.85)], sure = clamp((hi / (lo || 1) - 1) / 0.5, 0, 1); return v.map((e) => 0.5 + sure * (clamp((e - lo) / (hi - lo || 1), 0, 1) - 0.5));
}
// Every sound gets a name: how it starts (o.g), and whether it rings on (L), shoots up or down (Z) or is short (S), with a tone in it (T) or not. A few that were heard otherwise than the rest go with the rest
function naming(L) {
  const sets = new Map(), names = new Map(); for (const o of L.ons) if (o.g !== undefined) { const v = sets.get(o.g) || [0, 0, 0, 0, 0]; v[0]++; if (o.last > 0.1) v[4]++; if (o.zip && o.last < LONG) v[o.zip > 0 ? 1 : 2]++; else if (o.last > LONG) v[3]++; sets.set(o.g, v); }
  for (const o of L.ons) {
    if (o.g === undefined) continue; const [all, up, down, long, tones] = sets.get(o.g), tone = tones > 0.7 * all || (tones >= 0.3 * all && o.last > 0.1) ? 'T' : '', own = o.last > LONG ? 'L' : o.zip > 0 ? 'Z+' : o.zip < 0 ? 'Z-' : 'S';
    const most = up >= 0.6 * all ? 'Z+' : down >= 0.6 * all ? 'Z-' : long >= 0.6 * all ? 'L' : up + down + long <= 0.2 * all ? 'S' : own; const n = own === 'L' && o.last > 0.6 ? 'L' : most; o.kind = n; names.set(o, o.g + (n === 'S' ? tone : '') + n);
  }
  return names;
}
function kinds(L, C, { out, notes, flicks }, names, not, flicking) {
  const want = new Map(), tile = new Map(out.map((n) => [n.t, n])), at = new Map(notes.map((o) => [o.k, o])), mid = (v) => v.sort((a, b) => a - b)[v.length >> 1], bends = out.flatMap((n) => (n.path || []).map(([d]) => n.t + d));
  const group = (list, name) => { const m = new Map(); for (const o of list) { const k = name(o); if (!m.has(k)) m.set(k, []); m.get(k).push(o); } return m; }, short = (key) => key.endsWith('S');
  const judge = (key, all) => {   // how many of them would be a flick, held, or a bend in a slide, on their own
    const seen = all.map((o) => at.get(o.k)).filter(Boolean), n = seen.length || 1, stands = key.includes('Z') ? 1 : seen.reduce((a, o) => a + o.out, 0) / n, F = stands < PLAIN ? [] : seen.map((o) => flicks.get(o.t)).filter(Boolean), H = seen.map((o) => tile.get(o.t)).filter((q) => q && q.len), up = F.filter((f) => f[1] > 0).length;
    const gaps = all.slice(1).map((o, i) => o.t - all[i].t), slow = (t) => gaps.filter((v) => v >= t).length >= gaps.length * 0.75;
    return { stands, key, all, H, dir: up * 2 >= F.length ? 1 : -1, sure: F.reduce((a, f) => a + f[0], 0) / (F.length || 1), flick: slow(C.flicks) && !not.has(key) ? F.length / n : 0, hold: slow(HELD + FREE) && !not.has(key) ? H.length / n : 0, bend: seen.filter((o) => bends.some((t) => Math.abs(t - o.t) < 0.06)).length / n };
  };
  const named = L.ons.filter((o) => names.has(o)), quick = new Set(), last = new Map(); for (const o of named) { if (!short(names.get(o))) continue; const p = last.get(o.g); if (p && o.t - p.t < FAST) { quick.add(p); quick.add(o); } last.set(o.g, o); }   // a short sound that repeats fast is for taps, every one of them
  for (const v of group(named.filter((o) => short(names.get(o))), (o) => o.g).values()) if (v.filter((o) => quick.has(o)).length > 0.3 * v.length) for (const o of v) quick.add(o);
  for (const o of quick) want.set(o.k, { tap: true, quick: true });
  const rest = named.filter((o) => !quick.has(o)), tune = named.filter((o) => o.last > 0.1 || o.s > 1), place = new Map(tune.map((o, i) => [o, i]));
  let left = C.many * L.dur / 60; const taps = [], flick = (q) => { for (const o of q.all) want.set(o.k, { flick: q.dir, key: q.key }); left -= q.all.length; };
  for (const q of [...group(rest, (o) => names.get(o))].filter(([, v]) => v.length > 1).map(([k, v]) => judge(k, v)).sort((a, b) => b.flick * b.sure * b.stands - a.flick * a.sure * a.stands)) {
    const rings = q.key.endsWith('L'), len = q.H.length ? mid(q.H.map((n) => n.len)) : 0;
    if (!rings && q.flick >= SHARE.flick && q.flick >= q.hold && left > 0) flick(q); else if (q.hold >= (rings ? SHARE.hold : 0.5)) { for (const o of q.all) want.set(o.k, { hold: len, key: q.key }); }
    else if (!rings) { taps.push(...q.all); for (const o of q.all) want.set(o.k, { tap: q.bend <= 0.5 }); } else for (const o of q.all) want.set(o.k, { open: true });   // a slide may bend at it only if it mostly does
  }
  const where = group(taps, (o) => names.get(o)), elsewhere = (q) => { const mine = new Set(q.all); let a = 0, b = 0; for (const o of q.all) for (const p of where.get(names.get(o)) || []) if (Math.abs(p.t - o.t) < 10) { if (mine.has(p)) a++; else b++; } return b > a; };   // that sound is mostly a tap in the seconds around
  // the end of the same phrase, or the same leap: that sound after the same one before it, as long after it. Every time, or not at all
  const after = (o) => { const p = tune[place.get(o) - 1]; return p ? `${names.get(o)}<${names.get(p)}` + Math.round((o.t - p.t) * 12) : ''; };
  for (const q of [...group(taps.filter((o) => place.has(o)), after)].filter(([k]) => k).map(([k, v]) => judge(k, v)).sort((a, b) => b.flick * b.sure * b.stands - a.flick * a.sure * a.stands)) if (q.flick > 0.5 && left > 0 && !elsewhere(q)) flick(q);
  // still few of them: the sounds that stand out most, first where there is no flick for a while, so that every part of the song has some
  const inTime = (list) => list.map((o) => o.t).sort((a, b) => a - b), flicked = L.ons.filter((o) => (want.get(o.k) || {}).flick && at.has(o.k)), clash = (o, d) => flicked.some((q) => Math.abs(q.t - o.t) < d);
  const held = out.filter((n) => n.len), under = (o) => held.some((n) => o.t > n.t + 0.02 && o.t < n.t + n.len + LIFT), before = (o) => { const i = notes.indexOf(o); return i > 0 ? o.p - notes[i - 1].p : 0; }; let more = C.flick * L.dur / 60 - flicked.length;
  const could = [...group(rest.filter((o) => { const w = want.get(o.k); return o.last <= LONG && (!w || !(w.flick || w.hold)); }), (o) => names.get(o))].map(([key, all]) => {
    const seen = all.map((o) => at.get(o.k)).filter(Boolean), n = seen.length || 1, t = inTime(seen), gaps = t.slice(1).map((v, i) => v - t[i]), up = seen.reduce((a, o) => a + (Math.sign(o.step || 0) || Math.sign(before(o)) / 2), 0);
    return { key, all, seen, stands: seen.reduce((a, o) => a + o.out, 0) / n, leap: seen.reduce((a, o) => a + Math.min(1, Math.abs(o.step || 0) / 7), 0) / n, ok: seen.length > all.length / 2 && gaps.filter((v) => v >= C.flicks).length >= gaps.length * 0.8 && seen.filter(under).length <= n * 0.3, dir: up < 0 ? -1 : 1 };
  }).filter((q) => q.ok && !not.has(q.key) && q.stands >= (q.all.length > 1 ? 0.6 : 0.7)).sort((a, b) => b.stands + 0.3 * b.leap - a.stands - 0.3 * a.leap);
  if (flicking) for (const far of [4, 2, C.flicks]) for (const q of could) {
    if (more < q.seen.length || q.used || q.seen.filter((o) => !clash(o, far)).length < q.seen.length * 0.7) continue; q.used = true; flick(q); flicked.push(...q.seen); more -= q.seen.length; }
  return want;
}
function build(L, level, want = new Map(), flicking = false) {
  const C = LEVELS[level], { beats, sub } = L, spots = [], special = (o) => { const w = want.get(o.k); return !!w && !!(w.flick || w.hold); };
  // 0. in loud electronic music every kick pushes the rest down, and it swells back about 0.04 seconds later. That is heard as one hit, on the beat, and not as a second one behind it
  const swell = new Map(), gone = new Set(); if (L.steady) {
    let a = 0; const at = beats.map((g) => { while (a < L.ons.length && L.ons[a].t < g - 0.015) a++; let on = null, late = null; for (let m = a; m < L.ons.length && L.ons[m].t < g + 0.06; m++) { const o = L.ons[m]; if (o.t < g + 0.015) { if (!on || o.s > on.s) on = o; } else if (o.t > g + 0.028 && (!late || o.s > late.s)) late = o; } return { on, late }; });
    at.forEach(({ on, late }, i) => { if (!late || (on && late.s < 0.8)) return; const near = at.slice(Math.max(0, i - 4), i + 5), sure = near.filter((q) => q.on).length >= 5 && near.filter((q) => q.late).length >= 3; if (!sure) return;
      gone.add(late); if (on) gone.add(on); swell.set(i, { ...late, ...on, s: Math.max(late.s, on ? on.s : 0), t: on ? on.t : beats[i], mel: late.mel || (on && on.mel), sung: late.sung || (on && on.sung), tune: Math.max(late.tune || 0, (on && on.tune) || 0), last: Math.max(late.last, on ? on.last : 0), tone: late.tone || (on && on.tone) }); });
  }
  // 1. note starts that sit on the beat or on an even part of it
  let j = 0; const rate = (o) => o.s + 9 * special(o) + 5 * !!o.mel + 3 * !!o.sung + 3 * (o.tune >= NOTE);
  for (let i = 0; i + 1 < beats.length; i++) for (let q = 0; q < sub; q++) {
    const len = beats[i + 1] - beats[i], g = beats[i] + len * q / sub, r = Math.min(0.045, len / sub * 0.45); let o = null;
    while (j < L.ons.length && L.ons[j].t < g - 0.2) j++;
    for (let m = j; m < L.ons.length && L.ons[m].t <= g + r; m++) if (L.ons[m].t >= g - r && !gone.has(L.ons[m]) && (!o || (rate(L.ons[m]) > rate(o)))) o = L.ons[m];
    if (!q && swell.has(i)) o = swell.get(i);
    if (o) spots.push({ t: g + (o.t - g) * 0.75, s: o.s, p: o.p, k: o.k, mel: o.mel, sung: o.sung, tune: o.tune >= NOTE || !!o.zip, tuned: o.zip ? 1 : o.tune, last: o.last, tone: o.tone, step: o.step, zip: o.zip, crash: o.crash, twin: o.twin, exact: o.exact, kind: o.kind, w: o.s * (o.last > LONG ? 1.6 : 1) * C.w[q === 0 ? 0 : sub === 3 ? 1 : q === 2 ? 1 : 2], beat: len, main: q === 0, half: 2 * q % sub === 0, fine: 2 * q % sub !== 0 && len / sub < 0.1 });
  }
  // clear notes between those parts get a tile too, exactly where they sound
  const seen = spots.map((s) => s.t); let y = 0;
  for (const o of L.ons) { while (y + 1 < seen.length && seen[y + 1] <= o.t) y++; if (!gone.has(o) && (o.s >= 1 || o.mel || (o.tune >= 0.6 && o.s >= 0.7) || special(o)) && beats.length && Math.min(Math.abs(o.t - (seen[y] ?? -9)), Math.abs((seen[y + 1] ?? 1e9) - o.t)) >= 0.08) spots.push({ t: o.t, s: o.s, p: o.p, k: o.k, mel: o.mel, sung: o.sung, tune: o.tune >= NOTE || !!o.zip, tuned: o.zip ? 1 : o.tune, last: o.last, tone: o.tone, step: o.step, zip: o.zip, crash: o.crash, twin: o.twin, exact: o.exact, kind: o.kind, w: o.s * (o.last > LONG ? 1.6 : 1) * C.w[2] * 0.9, beat: 60 / L.bpm, main: false }); }
  // 2. in every stretch of 4 beats take the melody, then other notes that ring, then the strongest drums; busy parts of the song get more tiles
  const rings = (s) => (s.s >= 1.5 && s.last > 0.1 ? 1 : 0), avg = L.ons.reduce((a, o) => a + o.s, 0) / (L.dur || 1), notes = [], chosen = new Set(), own = (s) => !!(s.mel || s.sung || s.tune), beat = (s) => (s.s < 1 ? 0 : s.main ? 2 : s.half ? 1 : 0), like = (s) => (s.twin === undefined ? 0 : chosen.has(s.twin) ? 1 : -1);   // a phrase that comes back has the same tiles
  // a drum that stands in the way of a note, or of a stronger beat, gets no tile. Where the beat is fast the same goes for the notes in between, so that the tiles keep the beat
  const row = [...spots].sort((a, b) => a.t - b.t), weaker = new Set();
  row.forEach((s, i) => { const p = row[i - 1]; if (!s.fine || !own(s) || special(s) || !p || p.fine || !beat(p) || s.t - p.t > 0.1) return;   // a note less than a tenth of a second behind a strong beat is heard together with it: one tile, on the beat
    p.mel = p.mel || s.mel; p.sung = p.sung || s.sung; p.tune = true; p.tuned = Math.max(p.tuned, s.tuned); s.mel = s.sung = s.tune = false; weaker.add(s); });
  const stuck = (j, i) => { const o = row[j]; if (o.mel || special(o)) return false; for (const by of [-1, 1]) for (let k = j + by; row[k] && Math.abs(row[k].t - o.t) < C.gap; k += by) if (k !== i && own(row[k]) && beat(row[k]) > beat(o)) return true; return false; };   // a note too close to a stronger one gets no tile, so it pushes nothing away
  row.forEach((s, i) => { if (s.mel || special(s) || (own(s) && !s.fine)) return; if (s.fine && s.s < 1 && !own(s)) weaker.add(s); for (const by of [-1, 1]) for (let j = i + by; row[j] && Math.abs(row[j].t - s.t) < C.gap; j += by) if ((own(row[j]) && !row[j].fine && !stuck(j, i)) || beat(row[j]) > beat(s)) weaker.add(s); });
  // an even run: in these 4 beats there is a clear start on every beat and between every two, all of much the same strength; a note of the tune may be softer. It gets all of them, or where that is too much for the level all the beats, but never some here and some there
  const even = new Set(), keep = new Set();
  const halves = row.filter((s) => s.half); let from4 = 0;
  for (let i = 0; i + 4 < beats.length; i++) {   // from any beat on
    while (from4 < halves.length && halves[from4].t < beats[i] - 0.05) from4++; const at = []; for (let q = from4; q < halves.length && halves[q].t < beats[i + 4] - 0.05; q++) at.push(halves[q]);
    const mid = at.map((s) => s.s).sort((a, b) => b - a)[3] || 0; if (mid < 1) continue;
    const run = at.filter((s) => s.s >= Math.max(0.9, 0.4 * mid) || (own(s) && s.s >= 0.6 && s.tuned >= TONAL)); if (run.length >= 7 && run.filter((s) => s.tuned >= TONAL).length >= run.length - 2) for (const s of run) even.add(s.k);
  }
  for (let i = 0; i + 1 < beats.length; i += 4) {
    const a = i === 0 ? -1 : beats[i] - 0.05, z = i + 4 < beats.length ? beats[i + 4] - 0.05 : 1e9, here = spots.filter((s) => s.t >= a && s.t < z);
    const len = beats[Math.min(i + 4, beats.length - 1)] - beats[i], busy = here.reduce((x, s) => x + s.s, 0) / (len * avg || 1);
    let drums = false; const big = L.full[i] ?? 0.5; let left = Math.max(1, Math.round(C.rate * len * clamp(0.4 + 0.6 * busy, 0.5, 1.35) * (1 + 0.6 * big)));   // calm parts have a little fewer tiles than big ones; the drums there fewer still, but not the tune
    const run = here.filter((s) => s.half && even.has(s.k)).sort((x, y) => x.t - y.t), inRun = (s) => run.length > 0 && s.t > run[0].t - 0.05 && s.t < run[run.length - 1].t + 0.05, step = (beats[i + 1] - beats[i]) / 2, all = left >= C.run * run.length / 8 && step >= C.gap, few = step < (C.near || QUICK), odd = (s) => Math.round((s.t - beats[i]) / step) % 4 === 3;   // few: only so many quick ones in a row, so always the same ones
    const first = new Set(run.filter((s) => s.main || (all && (!few || odd(s))))); left = Math.max(left, first.size); for (const s of first) keep.add(s.k);
    for (const s of here.sort((x, y) => special(y) - special(x) || !!y.mel - !!x.mel || first.has(y) - first.has(x) || (first.has(x) && !!y.main - !!x.main) || !!y.mel - !!x.mel || own(y) - own(x) || (own(x) ? like(y) - like(x) || !!x.fine - !!y.fine || y.w * y.tuned - x.w * x.tuned : beat(y) - beat(x) || like(y) - like(x) || rings(y) - rings(x) || y.w - x.w))) {
      if (inRun(s) && !first.has(s) && !special(s) && !s.mel && !(all && !few && own(s))) continue;
      if (!own(s) && !special(s) && !first.has(s) && !drums) { let tune = 0; for (const o of notes) if (o.t >= a && o.t < z && own(o)) tune++; drums = true; left = Math.max(0, left - Math.round(C.rate * len * CALM * (1 - big))); if (tune >= 2) left = Math.round(left * C.fill); }
      if (!left && !special(s) && !s.mel) break;
      if ((weaker.has(s) && !first.has(s)) || notes.some((o) => Math.abs(o.t - s.t) < C.gap)) continue;
      if (rattles(notes, s.t, C.quick, C.near)) {   // too many quick ones: a note on the beat, or of the melody, takes the place of a weak one between the beats
        const lead = first.has(s) && s.main, weak = notes.filter((o) => (lead ? !o.main && !o.mel : (own(s) || !o.half) && !own(o) && !(keep.has(o.k) && (o.main || !s.mel))) && !special(o) && Math.abs(o.t - s.t) < QUICK), rest = notes.filter((o) => !weak.includes(o)); if (!special(s) && (!(s.half || own(s)) || !weak.length || rattles(rest, s.t, C.quick, C.near))) continue; for (const o of weak) { notes.splice(notes.indexOf(o), 1); chosen.delete(o.k); }
      }
      notes.push({ ...s, big }); chosen.add(s.k); if (left) left--;
    }
  }
  for (let i = 0, by = [...notes].sort((a, b) => a.t - b.t); i + 1 < by.length; i++) {   // nothing for a long time though there is something to hear: the strongest sounds there
    const a = by[i].t + Math.max(0.45, C.gap), z = by[i + 1].t - Math.max(0.45, C.gap); if (z < a || by[i + 1].t - by[i].t < 1.2) continue;
    const o = spots.filter((q) => q.t >= a && q.t <= z && q.s >= 0.8).sort((p, q) => q.w - p.w)[0]; if (o) { const v = { ...o, big: 0 }; notes.push(v); chosen.add(o.k); by.splice(i + 1, 0, v); i--; }
  }
  notes.sort((a, b) => a.t - b.t); notes.forEach((o, i) => { let all = 0, less = 0; for (const by of [-1, 1]) for (let j = i + by; notes[j] && Math.abs(notes[j].t - o.t) < 4; j += by) { all++; if (notes[j].s < o.s) less++; } o.out = all ? less / all : 0.5; });   // o.out: how much it stands out from the notes around it, 0 to 1
  // 3. columns: higher sounds go right, lower ones go left, compared with the tiles around
  const last = [-9, -9, -9, -9]; let prev = 1, heldTo = -9, holds = 0;
  const drops = beats.filter((_, i) => i >= 4 && i % 4 === 0 && L.full[i] - L.full[i - 4] > 0.35);   // where it suddenly gets big
  const strong = notes.filter((o) => o.main).map((o) => o.s).sort((a, b) => b - a), out = [], pairMin = strong[Math.floor(notes.length * C.pairs)] ?? 1e9;
  const struck = L.ons.filter((q) => q.mel && q.s >= 0.7 && !L.joins.some((v) => Math.abs(v.t - q.t) < (v.swoop ? 0.45 : 0.16)) && !L.glides.some((g) => q.t > g.a - 0.1 && q.t < g.z + 0.15));   // melody notes that begin with a start of their own, not joined to the one before
  const rare = (t) => L.joins.filter((j) => j.swoop && Math.abs(j.t - t) < 8).length < 3;   // where the bass growls all the time, a swoop is nothing special
  const riff = L.ons.filter((q) => (q.tune >= NOTE || even.has(q.k)) && q.s >= 0.9);
  let flowed = -9, quiet = -9;   // no tile before this: a finger is holding
  const made = new Map(), lengthLike = (o, l) => { const z = L.ons.find((q) => q.t > o.t + 0.06 && q.tone && q.s >= 1), v = overRiff(o, Math.min(l, (z ? z.t : L.dur) - o.t - FREE, nextOne(o) - o.t - FREE)); return v >= HELD && !twice(o, v) ? v : 0; };   // made: the tile for each sound
  const over = L.joins.filter((j) => !j.swoop).map((j) => ({ t: j.t, own: L.ons.some((q) => q.s >= 0.9 && Math.abs(q.t - j.t) < 0.05) }));   // own: the next note has a clear start too
  const glides = (t) => { const near = over.filter((j) => j.t > t - 0.5 && j.t < t + 5); return near.length >= 4 && near.filter((j) => j.own).length < 0.8 * near.length; };   // here the lead goes over from note to note without a new start: that is the tune, and not the run under it
  const overRiff = (o, len) => {   // notes go on and on: a hold is only for the lead over them, as long as it sings; over an even run there is none
    const under = riff.filter((q) => q.t > o.t + 0.06 && q.t < o.t + len + FREE - 0.02); if (under.length < 2 || under.length <= 1.5 * len) return len;
    if (!glides(o.t) && under.filter((q) => even.has(q.k)).length > 2 * len) return Math.min(len, under[0].t - o.t - FREE);
    const v = L.joins.lead.find((q) => q.clear && q.a < o.t + 0.08 && q.z > o.t + 0.1); return Math.min(len, Math.max(under[0].t - o.t - FREE, v ? v.z - o.t : 0));
  };
  const nextOne = (o, flick) => { const q = notes.find((q) => q.t > o.t + HELD + FREE && special(q) && (!flick || want.get(q.k).flick)); return q ? q.t : 1e9; };   // a hold ends before the next sound that has to be a flick or a hold
  const twice = (o, len) => { if (o.mel || o.tuned >= NOTE) return false; const me = L.ons.find((q) => q.k === o.k); return !!me && me.g !== undefined && L.ons.some((q) => q.g === me.g && q.t > o.t + 0.06 && q.t < o.t + len && q.s >= 0.7 * me.s); };   // a start without a new note that comes again meanwhile is something struck, not held
  const lengthOf = (o, i) => {   // how long the tile for this note may be; 0 = an ordinary one
    const w = want.get(o.k); if (w && !w.hold && !w.open) return 0; const stop = nextOne(o) - o.t - FREE; let len = ownLength(o, i);
    if (w && w.hold && len < w.hold) { const z = L.ons.find((q) => q.t > o.t + 0.06 && q.tone && q.s >= 1); len = Math.max(len, Math.min(w.hold, (z ? z.t : L.dur) - o.t - FREE)); }
    const sung = struck.find((q) => q.t > o.t + 0.06); if (sung) len = Math.min(len, sung.t - o.t - FREE - 0.015);   // the next note of the melody is a tile of its own
    len = overRiff(o, len);
    len = Math.min(len, stop); return len >= HELD && !twice(o, len) ? len : 0;
  };
  const ownLength = (o, i) => {
    const e = (a, b) => { let s = 0, m = 0; for (let k = Math.round(a / FRAME); k < b / FRAME; k++) { s += L.loud[k] || 0; m++; } return s / (m || 1); };
    const start = e(o.t, o.t + 0.12), wall = L.ons.find((q) => q.t > o.t + 0.06 && q.s >= (C.faint || 0)), room = Math.min(o.beat * C.hold, (wall ? wall.t : L.dur) - o.t - FREE); let on = 0.1;
    while (on < room && e(o.t + on, o.t + on + 0.1) > 0.3 * start) on += 0.05;
    on = Math.min(on, room);
    if (o.last > LONG) { const after = notes.slice(i + 1).find((q) => q.t > o.t + o.last - 0.06); on = Math.max(on, Math.min(3, o.last, (after ? after.t : L.dur) - o.t - FREE)); }
    return on > (o.last > LONG ? HELD : LONG) ? on : 0;
  };
  const busy = (a, z) => { let c = 0, t = a; for (const q of L.ons) if (q.t > a + 0.06 && q.t < z && q.tone && q.s >= 1 && q.t - t > 0.08 && Math.abs(z - TAIL - q.t) > 0.06) { c++; t = q.t; } return c > Math.max(1, Math.floor((z - a) * C.bend * 5)); };   // a slide does not take the place of a tune of struck notes, least of all on the levels with many tiles
  const sings = (t) => L.joins.filter((j) => Math.abs(j.t - t) < 5).length >= 5;   // the lead goes from note to note here
  const slid = [], flowing = (a, z) => { let s = z - a; for (const [p, q] of slid) s += Math.max(0, q - Math.max(p, a - 4)); const m = (a + z) / 2, many = L.joins.filter((j) => Math.abs(j.t - m) < 5).length; return s < (0.45 + 0.35 * clamp((many - 5) / 5, 0, 1)) * (z - a + 4); };   // some room for taps stays, less of it where the lead sings on and on
  // A slide is where the sound itself moves: a glide in pitch bends it at that moment, and so does a held tone that goes over into the next one
  const only = (q) => !!(want.get(q.k) || {}).tap;   // a sound that is a tap every time
  const moves = (t) => L.joins.some((j) => Math.abs(j.t - t) < 0.12) || L.glides.some((g) => g.a < t + 0.1 && g.z > t - 0.1) || L.ons.some((q) => q.last > 0.2 && q.step && Math.abs(q.t - t) < 0.06);   // is there anything in the sound here that a slide could follow
  const slideOf = (o, i, len) => {
    if ((want.get(o.k) || {}).quick) return null;
    const turns = []; let end = o.t + len, at = i, from = o;
    const tone = (k) => { while (notes[k] && !notes[k].tone) k++; return notes[k]; };   // the next note of the tune; drums get no tile, as under every long one
    while (turns.length < C.turns) {
      const was = turns.length ? turns[turns.length - 1].t : o.t, soon = was + (turns.length ? C.bend : 0.2), z = tone(at + 1);
      const g = L.glides.find((q) => q.z > soon && (q.a + q.z) / 2 > was + 0.02 && q.a >= o.t - 0.1), t = g && Math.max(soon, (g.a + g.z) / 2);
      if (g && t <= g.z + 0.06 && g.a <= Math.max(end, from.t + from.last, was + 0.25) + 0.12 && (!z || (z.t > g.a - 0.1 && !(z.zip && z.t < g.z)))) { turns.push({ t, d: g.d }); end = Math.max(end, g.z + 0.16, t + 0.22); while (notes[at + 1] && notes[at + 1].t < g.z + 0.08) at++; continue; }
      // the lead goes on to its next note without a break: that is a bend, whatever else plays under it
      let v = L.joins.find((q) => q.t >= was + Math.max(0.2, C.bend) && q.to - q.t >= TAIL); const w = L.joins.find((q) => q.swoop && q.t >= was + Math.max(0.2, C.bend) && q.t < was + 1.4);
      if (v && w && w !== v && (turns.length + 1 === C.turns || w.t - v.t < C.bend)) v = w;   // the last bend is for the swoop, if one is near
      if (v && (v.swoop ? v.t - was < 1.4 : turns.length ? v.from < was + 0.3 && v.t - was < 1.2 && v.t - o.t < 2.4 : v.from < o.t + 0.25 && (v.from > o.t - 0.16 || v.from < flowed + 0.2) && v.t - o.t < Math.max(1, 2 * o.beat)) && (v.swoop || ((sings(v.t) || Math.abs(v.d) >= 2.5) && flowing(o.t, v.t + TAIL) && !busy(was, v.t + TAIL)))) { turns.push({ t: v.t, d: v.d, swoop: v.swoop }); end = v.t + Math.max(TAIL, Math.min(v.to - v.t - (v.to - v.t > 0.5 ? 0.1 : 0), !v.swoop && turns.length === C.turns && !busy(v.t, v.to - 0.1) ? 1.2 : 0.3)); while (notes[at + 1] && notes[at + 1].t < v.t + TAIL + LIFT) at++; from = { t: v.t, last: v.to - v.t }; continue; }
      if (z && turns.length && z.step && !only(z) && z.t < Math.max(was + TAIL, end - 0.1) + LIFT && z.t - was >= C.bend) { turns.push({ t: z.t, d: z.step }); end = z.t + Math.min(Math.max(TAIL, z.last), 0.5); from = z; at = notes.indexOf(z); continue; }   // the tune steps on right after a bend: it bends there too, so that note is not lost
      const j = notes.findIndex((q, k) => k > at && q.t > from.t + from.last - 0.06), q = notes[j];
      if (j < 0 || only(q) || notes.slice(at + 1, j).some((v) => v.tone) || (o.t - flowed < 2 * o.beat && from.last < 0.6) || from.last < 0.3 || q.last < 0.1 || q.t - from.t - from.last > 0.12 || q.t < soon || q.t - o.t > 3) break;
      const d = q.step, y = !C.faint && tone(j + 1), more = Math.min(Math.max(lengthOf(q, j), q.last), (y ? y.t : L.dur) - q.t - LIFT); if (!d || (more < TAIL && !(y.step && y.t - q.t >= C.bend && turns.length + 1 < C.turns))) break;
      turns.push({ t: q.t, d }); end = q.t + Math.max(more, TAIL); from = q; at = j; 
    }
    const z = tone(at + 1), room = (z ? z.t : L.dur) - LIFT; while (turns.length && turns[turns.length - 1].t + TAIL > room) turns.pop();
    return turns.length ? { turns, end: Math.max(turns[turns.length - 1].t + TAIL, Math.min(end, room)) } : null;
  };
  // A flick is for a sound that goes like one: a short one that zips up or down, the end of a quick run, a hit after which it stops, and a hit far above all others around it
  const mean = (a, b) => { let s = 0, m = 0; for (let k = Math.max(0, Math.round(a / FRAME)); k < b / FRAME; k++) { s += L.loud[k] || 0; m++; } return s / (m || 1); };
  const flickOf = (o, i) => {   // [how sure, direction]
    const W = want.get(o.k); if (W) return W.flick ? [5, W.flick] : null;
    const g = L.glides.find((q) => q.a > o.t - 0.09 && q.a < o.t + 0.14 && q.z < o.t + 0.4); if (o.zip) return [3 + Math.min(0.9, Math.abs(o.zip) / 12), o.zip]; if (g) return [3 + g.share, g.d];
    const a = notes[i - 1], b = notes[i - 2], beat = o.beat;
    if (a && b && o.t - a.t < Math.min(0.32, beat * 0.55) && a.t - b.t < Math.min(0.32, beat * 0.55)) { const S = [o.step, a.step, b.step], up = S.filter((v) => v > 0).length, dn = S.filter((v) => v < 0).length, w = notes.slice(i + 1).find((q) => q.last > 0.1); if (o.last > 0.1 && Math.max(up, dn) > 1 && !Math.min(up, dn) && (!w || w.t - o.t > 1.6 * (o.t - a.t) || w.step * (up - dn) < 0)) return [2 + Math.min(0.9, Math.abs(S[0] + S[1] + S[2]) / 14), up - dn]; }
    if (o.crash) return [1.9, o.step]; if (L.ons.some((q) => q.crash && q.t < o.t && q.t > o.t - 1.5)) return null;   // its noise covers what comes next
    if (Math.abs(o.step) >= 5 && o.s > 0.8 && o.last < 0.45) return [1.6 + Math.abs(o.step) / 100, o.step];
    const hit = mean(o.t, o.t + 0.08), hush = Math.max(0.35, beat * 0.8); if (o.s > 0.9 && hit > 0.5 * mean(o.t - 2, o.t) && mean(o.t + 0.2, o.t + hush) < 0.22 * hit && !L.ons.some((q) => q.t > o.t + 0.06 && q.t < o.t + hush - 0.05 && q.s > 0.7)) return [1.5, o.step];
    if (tuneAt.has(o.k)) return [1.52, o.step + (a ? a.step : 0) + (b ? b.step : 0)];   // the last note of a phrase
    let top = 0; for (const q of L.ons) if (q !== o && Math.abs(q.t - o.t) > 0.06 && Math.abs(q.t - o.t) < 4 * beat) top = Math.max(top, q.s); if (o.s > 1.25 * top && hit > 1.3 * mean(o.t - 0.35, o.t - 0.05)) return [1 + Math.min(0.4, o.s / top - 1.25), o.step];
    return null;
  };
  const flicks = new Map(), tuneAt = new Set(), tune = L.ons.filter((o) => o.last > 0.1 && o.s > 0.7), pulse = 60 / (L.bpm || 120);   // where the tune takes a breath: some notes close together, then none for a good beat, also when the drums go on
  tune.forEach((o, i) => { const a = tune[i - 1], b = tune[i - 2], z = tune[i + 1], w = pulse * 1.05; if (a && b && o.t - a.t < w && a.t - b.t < w && (!z || z.t - o.t > Math.max(1.4 * pulse, 1.7 * (o.t - a.t)))) tuneAt.add(o.k); });
  notes.forEach((o, i) => {
    if (o.t < quiet) return;
    const w = notes.slice(Math.max(0, i - 6), i + 7), rank = w.filter((q) => q.p < o.p).length / Math.max(1, w.length - 1);
    const same = made.get(o.twin), twin = same && o.exact && same.kind === o.kind ? same : undefined; let c = clamp(Math.floor(rank * 4), 0, 3); const before = notes[i - 1], next = notes[i + 1];
    if (same && o.t - last[same.c] >= C.same * 0.8) c = same.c; else if (before && c === prev && Math.abs(o.p - before.p) > 0.02) c = clamp(c + (o.p > before.p ? 1 : -1), 0, 3);
    const kept = !!same && same.c === c && o.t - last[c] >= C.same * 0.8, soon = new Set(); for (let j = i + 1; j < notes.length && notes[j].t - o.t < C.same; j++) { const q = made.get(notes[j].twin); if (q) soon.add(q.c); }   // columns that a phrase coming back needs in a moment
    if (!kept && soon.size) { const good = [0, 1, 2, 3].filter((q) => !soon.has(q) && o.t - last[q] >= C.same).sort((a, b) => (a === prev) - (b === prev) || Math.abs(a - c) - Math.abs(b - c)); if (good.length) c = good[0]; }
    if ((!kept && o.t - last[c] < C.same) || (!kept && c === prev && last.filter((t) => t > -9).length && out.length > 1 && out[out.length - 2].c === c)) {
      const free = [0, 1, 2, 3].filter((q) => q !== c && o.t - last[q] >= C.same).sort((a, b) => Math.abs(a - c) - Math.abs(b - c) || last[a] - last[b]); if (free.length) c = free[0]; else return;
    }
    // 4. long tiles: a tone that goes on until the tune moves (o.last; drums may play over it), or any sound with silence after it
    let gap = (next ? next.t : L.dur) - o.t, len = special(o) || holds < 1 + out.length * C.holds ? lengthOf(o, i) : 0; let F = flicking ? flickOf(o, i) : null; if (F && F[0] < 3 && !o.crash && want.size && !want.get(o.k) && o.out < PLAIN + 0.1) F = null;   // a flick is for what stands out
     if (twin && want.size && !want.get(o.k)) F = twin.F; if (F) flicks.set(o.t, F); if (F && F[0] >= 1.5 && o.last < LONG) len = 0; if (twin && !special(o) && !twin.len && !(o.last > LONG)) len = 0; else if (twin && twin.len && !len && !twin.path && !(F && F[0] >= 1.5)) len = lengthLike(o, twin.len); const held = !!len; let S = (want.get(o.k) || {}).flick || (o.zip && o.last < LONG) ? null : slideOf(o, i, len); if (twin && !(F && F[0] >= 1.5)) { if (!twin.path) S = S && S.turns.some((m) => L.joins.some((j) => (j.held || j.swoop) && Math.abs(j.t - m.t) < 0.02)) ? S : null; else if (!S && flowing(o.t, o.t + twin.len) && !busy(o.t, o.t + twin.len) && twin.turns.some((m) => moves(m.t - twin.t + o.t))) S = { turns: twin.turns.map((m) => ({ ...m, t: m.t - twin.t + o.t })), end: o.t + twin.len }; }
    if (S) { const sung = struck.find((q) => q.t > o.t + 0.06 && !S.turns.some((m) => Math.abs(m.t - q.t) < 0.12)); if (sung) { const stop = sung.t - LIFT - 0.015, t = S.turns.filter((m) => m.t + TAIL <= stop); if (!S.turns.some((m) => m.swoop && m.t + TAIL > stop)) S = t.length ? { turns: t, end: Math.min(S.end, stop) } : null; } }   // or for the next note of the melody
    if (S) {   // a riff goes on under it: a short slide is fine, after that the riff is what the player plays
      const under = riff.filter((q) => (q.tune >= NOTE || !glides(o.t)) && q.t > o.t + 0.06 && q.t < S.end && !S.turns.some((m) => Math.abs(m.t - q.t) < 0.06)); if (!glides(o.t) && riff.filter((q) => even.has(q.k) && q.t > o.t + 0.06 && q.t < S.end).length > Math.max(2, 2.5 * (S.end - o.t))) { S = null; len = overRiff(o, len); if (len < HELD) len = 0; } else if (under.length > 2 && under.length > 1.8 * (S.end - o.t)) { const stop = Math.max(o.t + SHORT, under[1].t - LIFT), t = S.turns.filter((m) => m.t + TAIL <= stop); S = t.length && (o.mel || t.some((m) => m.swoop && rare(m.t))) ? { turns: t, end: Math.min(S.end, stop) } : null; if (!S && len > HELD && o.s < 0.9) len = 0; }
    }
    if (S) S.end = Math.min(S.end, Math.max(S.turns[S.turns.length - 1].t + TAIL, nextOne(o, true) - LIFT));   // a slide only for a flick
   
    let path = [], col = c;
    if (S) {   // up in the music = to the right; it starts in a column from which it can go all the way
      const free = (q, t) => t - last[q] >= C.same * 0.8, tries = [0, 1, 2, 3].filter((q) => q === c || o.t - last[q] >= C.same).sort((x, y) => Math.abs(x - c) - Math.abs(y - c));
      const go = (q, k) => {   // the longest way from here; a big move in the music goes two columns if there is room
        const m = S.turns[k]; let best = []; if (m) for (const by of Math.abs(m.d) >= 5 ? [2, 1] : [1]) { const to = q + Math.sign(m.d) * by; if (to < 0 || to > 3 || !free(to, m.t - BEND) || (by === 2 && !free((to + q) / 2, m.t - BEND))) continue; const way = [[m.t - o.t, to], ...go(to, k + 1)]; if (way.length > best.length) best = way; } return best; };
      const find = () => { path = []; for (const q of tries) { const way = go(q, 0); if (way.length > path.length) { path = way; col = q; } } return path.length === S.turns.length; };
      if (!find() && S.turns.slice(path.length).some((m) => m.swoop)) { const all = S.turns; if (!all.some((m) => !m.swoop && ((S.turns = all.filter((q) => q !== m)), find()))) { S.turns = all; find(); } }   // no room for every bend: rather lose a small one than the swoop
      if (path.length) { c = col; len = (path.length === S.turns.length ? S.end : Math.min(S.end, S.turns[path.length].t - 0.05)) - o.t; let q = c; for (const [d, to] of path) { last[q] = o.t + d + BEND; q = to; } col = q; }
    }
    if (len) {
      if (held) holds++; quiet = o.t + len + (path.length ? LIFT : FREE) - 0.001; gap = len + FREE;
    }
    out.push({ t: o.t, c, len, ...(path.length && { path }) }); made.set(o.k, { kind: o.kind, t: o.t, c, len, F, path: path.length > 0, turns: S && path.length ? S.turns.slice(0, path.length) : null }); if (path.length) { c = col; flowed = o.t + len; slid.push([o.t, flowed]); if (slid.length > 8) slid.shift(); } last[c] = o.t + len;
    // 5. two at once on the strongest beats
    if (!len && C.pairs && o.main && (o.s > pairMin * (1.4 - 0.7 * o.big) || drops.some((t) => Math.abs(t - o.t) < 0.06)) && o.t > heldTo && (!before || o.t - before.t > 0.22) && gap > 0.22) {
      const c2 = [(c + 2) % 4, (c + 1) % 4, (c + 3) % 4].find((q) => o.t - last[q] >= C.same); if (c2 !== undefined) { out.push({ t: o.t, c: c2, len: 0 }); last[c2] = o.t; }
    }
    if (len) heldTo = o.t + len; prev = c;
  });
  // 6. the flick tiles: the clearest reasons first
  const can = []; out.forEach((n, i) => { const y = flicks.get(n.t); if (y && !n.len && !(out[i - 1] && out[i - 1].t === n.t)) can.push([y, n, i]); });
  const from = new Map(notes.map((o) => [o.t, o]));
  const flown = new Map(), took = []; for (const [[sure, d], n, i] of can.sort((x, y) => y[0][0] - x[0][0] || x[1].t - y[1].t)) {
    if (took.some((t) => Math.abs(t - n.t) < C.flicks)) continue; if (n.gone) continue; let a = out.slice(0, i).reverse().find((q) => !q.gone); const two = out[i + 1] && out[i + 1].t === n.t ? out[i + 1] : null, later = out.slice(i + (two ? 2 : 1), i + 8).filter((q) => !q.gone); let [z, y] = later, drop = null;
    if (sure >= 1.5 && z && z.t - n.t < C.free && !z.len && !z.flick && (!y || y.t - n.t >= C.free) && !(from.get(z.t).last > 0.1) && !from.get(z.t).mel && from.get(z.t).s < from.get(n.t).s) { drop = z; z = y; }   // a weaker drum right behind it makes room
    if (sure >= 5) for (const q of out) if (!q.gone && !q.len && q !== n && q !== two && q.t > n.t - 0.1 && q.t < n.t + C.free && !special(from.get(q.t) || {}) && !(from.get(q.t) || {}).mel && (from.get(q.t) || n).s < 1.3 * from.get(n.t).s) q.gone = true;
    if (sure >= 5) { a = out.slice(0, i).reverse().find((q) => !q.gone); [z, y] = out.slice(i + (two ? 2 : 1), i + 10).filter((q) => !q.gone); drop = null; }
    let way = Math.sign(d) || (z && z.c !== n.c ? Math.sign(z.c - n.c) : n.c < 2 ? 1 : -1);
    const clear = (n, c) => out.every((q) => q === n || q === two || q === drop || q.gone || Math.abs(q.t - n.t) > 4 || Math.max(n.t - q.t - q.len, q.t - n.t - n.len) >= C.same * 0.8 || (q.c !== c && !(q.path || []).some((l) => l[1] === c)));
    if (a && n.t - a.t - a.len < 0.1) continue; const room = !z || z.t - n.t >= C.free, near = z && z.t - n.t >= ONTO && !(y && y.t - z.t < 0.1);   // with little room the next tile comes right beside it: the flick carries the finger onto it
    const place = () => [...(flown.has(from.get(n.t).twin) ? [flown.get(from.get(n.t).twin)] : []), n.c, n.c - way, n.c + way, n.c - 2 * way].find((c) => { if (c < 0 || c > 3 || c + way < 0 || c + way > 3) return false; const old = n.c; if (c !== old && !clear(n, c)) return false; if (room) return true; if (!near) return false; n.c = c; const ok = z.c === c + way || (!z.path && !z.flick && clear(z, c + way)); n.c = old; return ok; });   // never off the screen: there Android's own back swipe is
    let c = place(); if (c === undefined && sure < 1.6 && Math.abs(d) < 3) { way = -way; c = place(); }   // the pitch says little here: the other way is as good
    if (c === undefined) continue; if (!room) z.c = c + way; n.c = c; n.flick = way; flown.set(from.get(n.t).k, c); took.push(n.t); if (two) two.gone = true; if (drop) drop.gone = true;   // a flick is played alone, also where two tiles would come together
  }
  // 7. while a finger holds, the other one plays on: one tile at a time, never two on top of the hold. A hold in the right half is the right hand's, so the tiles come to the left of it, and the other way round: hands never cross
  const kept = out.filter((n) => !n.gone), more = [], beside = new Map(), soft = L.soft || [];
  const ofRun = (q) => { const o = from.get(q.t); return !!o && o.main && keep.has(o.k); };   // a beat of an even run stays
  for (const o of [...spots.filter((o) => o.mel), ...soft].sort((a, b) => a.t - b.t)) {   // a note of the melody that has no tile yet gets one wherever a finger is free
    const drum = (q) => !q.len && !q.flick && !(from.get(q.t) || o).mel, tight = kept.filter((q) => Math.abs(q.t - o.t) < Math.max(C.gap, 0.12)); if (tight.length && !kept.some((q) => Math.abs(q.t - o.t) < 0.06) && !o.soft && tight.every(drum)) for (const q of tight) kept.splice(kept.indexOf(q), 1);   // a drum right beside it makes room
    if (kept.some((q) => q.t - o.t < Math.max(C.gap, 0.12) && o.t - q.t - q.len < (q.path ? LIFT : q.len ? FREE - 0.01 : q.flick ? C.free : Math.max(C.gap, 0.12)))) continue;
    if (rattles(kept, o.t, C.quick, C.near)) { let left = kept; if (!o.soft) for (const q of kept.filter((q) => drum(q) && !ofRun(q) && Math.abs(q.t - o.t) < QUICK).sort((x, y) => (from.get(x.t) || o).s - (from.get(y.t) || o).s)) if (rattles(left, o.t, C.quick, C.near)) left = left.filter((p) => p !== q); if (rattles(left, o.t, C.quick, C.near)) continue; kept.splice(0, kept.length, ...left); }   // too many quick ones: here too a drum makes room, else no tile
    const i = kept.findIndex((q) => q.t > o.t), at = i < 0 ? kept.length : i, a = kept[at - 1], twin = made.get(o.twin), near = notes.filter((q) => Math.abs(q.t - o.t) < 1.5), want = twin ? twin.c : near.length ? 3 * near.filter((q) => q.p < o.p).length / near.length : 1.5;
    const c = [0, 1, 2, 3].filter((c) => kept.every((q) => Math.abs(q.t - o.t) > 4 || Math.max(o.t - q.t - q.len, q.t - o.t) >= C.same * 0.8 || (q.c !== c && !(q.path || []).some((l) => l[1] === c)))).sort((x, y) => Math.abs(x - want) - Math.abs(y - want) + 0.6 * ((a && a.c === x) - (a && a.c === y)))[0];
    if (c !== undefined) { kept.splice(at, 0, { t: o.t, c, len: 0 }); made.set(o.k, { kind: o.kind, t: o.t, c, len: 0 }); }
  }
  for (const [i, h] of kept.entries()) {
    if (!h.len || (h.path && !C.pairs)) continue;   // on Easy a slide is enough by itself
    const end = h.t + h.len, next = kept.slice(i + 1).find((q) => q.t > h.t), way = h.path || [];
    const at = (t) => { let c = h.c; for (const [d, to] of way) if (t >= h.t + d) c = to; return c; }, around = (t) => [h.c, ...way.map((l) => l[1])].filter((c, k) => (k ? h.t + way[k - 1][0] : -9) < t + 0.4 && (way[k] ? h.t + way[k][0] : 1e9) > t - 0.4);
    const here = [...notes, ...soft].filter((o) => o.t >= h.t + C.other && o.t < end + 0.05 && (!next || next.t - o.t >= Math.max(C.gap, 0.12)) && (C.pairs || o.main || o.mel) && !way.some(([d]) => Math.abs(h.t + d - o.t) < 0.15)).sort((a, b) => !!b.mel - !!a.mel || beside.has(b.twin) - beside.has(a.twin) || b.w - a.w), pick = [];
    for (const o of here) if (pick.every((q) => Math.abs(q.t - o.t) >= C.other)) pick.push(o);
    pick.sort((a, b) => a.t - b.t); const side = h.c < 2 ? 1 : -1, got = [];
    for (const o of pick) {
      const near = around(o.t), before = got[got.length - 1], can = [0, 1, 2, 3].filter((c) => near.every((q) => (c - q) * side > 0) && [...kept, ...more, ...got].every((q) => q === h || Math.max(o.t - q.t - q.len, q.t - o.t) >= C.same || (q.c !== c && !(q.path || []).some((l) => l[1] === c))));
      if (!can.length) continue; const up = before ? Math.sign(o.p - before.p) : 0;   // it moves about, up with the pitch if there is room
      const cost = (c) => (before ? (c === before.c ? 4 : (c - before.c) * up < 0 ? 1 : 0) : 0) + Math.abs(c - at(o.t) - 2 * side) * 0.4 - (beside.get(o.twin) === c ? 9 : 0); can.sort((a, b) => cost(a) - cost(b)); got.push({ t: o.t, c: can[0], len: 0, p: o.p }); beside.set(o.k, can[0]);
    }
    for (const { t, c } of got) more.push({ t, c, len: 0 });
  }
  return { out: [...kept, ...more].sort((a, b) => a.t - b.t), notes, flicks };
}

// Flick notes are a choice of the player, song by song. This gives the same map with some of its taps as flicks, at the sounds that are flicks in a map made for flicking.
// All other tiles stay as they are, except right beside a flick: a drum there makes room, and the tile itself may move over one column
function withFlicks(L, level, map) {
  const C = LEVELS[level], tiles = map.map((n) => ({ ...n })), mel = L.ons.filter((o) => o.mel).map((o) => o.t), sung = (n) => n.len || mel.some((t) => Math.abs(t - n.t) < 0.045), holds = map.filter((n) => n.len); let last = -9;
  const clear = (n, c, but) => tiles.every((q) => q === n || but.includes(q) || Math.abs(q.t - n.t) > 4 || Math.max(n.t - q.t - q.len, q.t - n.t) >= C.same * 0.8 || (q.c !== c && !(q.path || []).some((l) => l[1] === c)));
  for (const f of makeMap(L, level, true)) {
    if (!f.flick || f.t - last < C.flicks) continue; const all = tiles.filter((n) => Math.abs(n.t - f.t) < 0.03), n = all.find((q) => q.c === f.c) || all[0]; if (!n || all.some((q) => q.len) || holds.some((h) => n.t > h.t && n.t < h.t + h.len + 0.1)) continue;
    const drop = all.filter((q) => q !== n), at = tiles.indexOf(n), next = tiles.slice(at + 1).filter((q) => !drop.includes(q)); while (next.length && next[0].t - n.t < C.free && !sung(next[0])) drop.push(next.shift());
    const [z, y] = next, room = !z || z.t - n.t >= C.free, near = z && z.t - n.t >= ONTO && !(y && y.t - z.t < 0.1);
    const way = [[n.c, f.flick], [n.c - f.flick, f.flick], [n.c - 2 * f.flick, f.flick], [n.c, -f.flick], [n.c + f.flick, -f.flick]].find(([c, w]) => c >= 0 && c <= 3 && c + w >= 0 && c + w <= 3 && (room || (near && z.c === c + w)) && (c === n.c || clear(n, c, drop))); if (!way) continue;
    [n.c, n.flick] = way; last = n.t; for (const q of drop) tiles.splice(tiles.indexOf(q), 1);
  }
  return tiles;
}
const allMaps = (x) => { const L = listen(x), m = {}, f = {}; for (const k in LEVELS) { m[k] = makeMap(L, k); f[k] = withFlicks(L, k, m[k]); } return { dur: L.dur, bpm: L.bpm, beats: L.beats, maps: m, flicks: f }; };
if (typeof module !== 'undefined') module.exports = { RATE, LEVELS, FREE, listen, makeMap, withFlicks, melody, allMaps };
else if (typeof WorkerGlobalScope !== 'undefined') onmessage = (e) => { try { postMessage(allMaps(e.data)); } catch (x) { postMessage({ error: String(x) }); } };
