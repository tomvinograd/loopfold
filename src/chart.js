// Turns what was heard in a song into a game: which panes are open when, and every move in them. Works from the slim result of the listener (hear.worker.js), so any level can be made at once.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mid = a => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0, mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
export const LEVELS = {
  easy: { flip: 0.42, half: 9, wind: 0.62, turn: 0.42, gates: 1, pulls: 8, hold: 0.9, pads: 0.42, kit: 1, two: 0, loose: 0, more: [] },
  normal: { flip: 0.3, half: 1.25, wind: 0.4, turn: 0.3, gates: 2, pulls: 4, hold: 0.6, pads: 0.3, kit: 2, two: 1, loose: 1, more: [10.5, 12.5] },
  hard: { flip: 0.24, half: 0.8, wind: 0.27, turn: 0.21, gates: 3, pulls: 2, hold: 0.45, pads: 0.21, kit: 4, two: 2, loose: 2, more: [9.5, 10.5, 11.5, 12.5, 13.5] },
};
const DENSE = ['flip', 'wind', 'turn', 'pads'], SLOW = ['steer', 'pull', 'hold'];

// What the listener found, without what a game does not need.
export function slim(L) {
  const at = t => clamp(Math.round((t - 0.027) * 22050 / 220), 0, L.loud.length - 1), beats = L.beats.map(t => +t.toFixed(4));
  return { dur: L.dur, bpm: L.bpm, steady: !!L.steady, sub: L.sub, beats, loud: beats.map((t, i) => { const a = at(t), z = Math.max(a + 1, at(beats[i + 1] ?? t + 0.5)); let s = 0; for (let k = a; k < z; k++) s += L.loud[k]; return +(s / (z - a)).toFixed(3); }), full: [...(L.full ?? [])].map(v => +v.toFixed(2)),
    ons: [...L.ons, ...(L.soft ?? [])].filter(o => o.s > 0.3).sort((a, b) => a.t - b.t).map(o => ({ t: +o.t.toFixed(3), s: +o.s.toFixed(2), p: +(o.p ?? 0.5).toFixed(3), m: o.mel ? 2 : o.sung ? 1 : 0, u: +(o.tune ?? 0).toFixed(2), l: +(o.last ?? 0).toFixed(2), g: o.g ?? -1 })),
    held: ((L.joins && L.joins.lead) || []).filter(q => q.z - q.a > 0.45).map(q => ({ t: +q.a.toFixed(3), z: +q.z.toFixed(3), clear: !!q.clear })), slides: (L.glides ?? []).map(q => ({ t: +q.a.toFixed(3), z: +q.z.toFixed(3), d: +q.d.toFixed(1) })) };
}

export function makeChart(S, level = 'normal') {
  const V = LEVELS[level]; if (S.beats.length < 40 || S.ons.length < 40) throw new Error('beat');
  // Pulses: beats at a speed that hands can follow, between 0.42 and 0.84 seconds
  const len0 = mid(S.beats.slice(1).map((t, i) => t - S.beats[i])); let P = S.beats, loud = S.loud, full = S.full;
  const near = (t, w, val) => { let a = 0, z = S.ons.length; while (a < z) { const c = (a + z) >> 1; if (S.ons[c].t < t - w) a = c + 1; else z = c; } let best = null, bv = -1; for (; a < S.ons.length && S.ons[a].t <= t + w; a++) { const v = val(S.ons[a]); if (v > bv) { bv = v; best = S.ons[a]; } } return best; };
  const drum = o => o.s * (1.35 - o.p);
  if (len0 < 0.42) { const odd = [0, 1].map(k => mean(S.beats.filter((_, i) => i % 2 === k).map(t => { const o = near(t, 0.06, drum); return o ? drum(o) : 0; }))), k = odd[1] > odd[0] * 1.05 ? 1 : 0, pick = a => a.filter((_, i) => i % 2 === k); P = pick(P); loud = pick(loud); full = pick(full); }
  else if (len0 > 0.86) { const two = []; P.forEach((t, i) => { two.push(t); if (i + 1 < P.length) two.push((t + P[i + 1]) / 2); }); loud = two.map((_, i) => S.loud[i >> 1]); full = two.map((_, i) => S.full[i >> 1]); P = two; }
  const len = mid(P.slice(1).map((t, i) => t - P[i])), N = P.length, time = i => { const k = clamp(Math.floor(i), 0, N - 2); return P[k] + (P[k + 1] - P[k]) * (i - k); }, index = t => { let a = 0, z = N - 1; while (a < z - 1) { const c = (a + z) >> 1; if (P[c] <= t) a = c; else z = c; } return a + (t - P[a]) / (P[a + 1] - P[a]); };
  const cut = S.sub === 3 ? 6 : 4, snap = o => { if (!S.steady) return o.t; const i = index(o.t), g = time(Math.round(i * cut) / cut); return Math.abs(g - o.t) < 0.045 ? g : o.t; };
  // Where do bars and phrases begin? Where the song changes most.
  const top = mean(loud) || 1, avg = (a, z) => mean(loud.slice(Math.max(0, a), Math.max(0, z))), change = P.map((_, i) => i < 4 || i > N - 5 ? 0 : (Math.abs(avg(i, i + 8) - avg(i - 8, i)) / top) ** 2), beat = P.map(t => { const o = near(t, 0.06, drum); return o ? drum(o) : 0; }), loudest = mean(beat) || 1;
  const best = (n, val) => { let b = 0, bv = -1; for (let k = 0; k < n; k++) { const v = val(k); if (v > bv + 1e-9) { bv = v; b = k; } } return b; };
  const bar = best(4, k => { let s = 0, d = 0, c = 0; for (let i = k; i < N; i += 4) { s += change[i]; d += beat[i]; c++; } return s + 0.15 * d / c / loudest; }), phrase = bar + 4 * best(8, k => { let s = 0; for (let i = bar + 4 * k; i < N; i += 32) s += change[i]; return s; });
  const blocks = []; let a = phrase % 32; while (a - 32 >= 0) a -= 32; if (a >= 8) blocks.push([a % 4, a]); for (; a + 16 <= N; a += 32) blocks.push([a, Math.min(a + 32, N - 1)]);
  const B = blocks.map(([a, z]) => ({ a, z, full: mean(full.slice(a, z)) })); if (B.length && B.at(-1).z - B.at(-1).a < 16) B.pop();
  // The biggest parts become the machine: never at once, never more than two in a row, about a third of the song
  const fit = i => B[i].z - B[i].a === 32 && i > 1 || (i === 1 && B.length < 5 && B[1].z - B[1].a === 32), order = B.map((_, i) => i).filter(fit).sort((x, y) => B[y].full - B[x].full || y - x), most = Math.max(1, Math.round(B.length * 0.36)), half = mid(B.map(b => b.full));
  let made = 0; for (const i of order) { if (made >= most || (made && B[i].full < half)) break; const run = d => { let n = 0; for (let k = i + d; B[k]?.big; k += d) n++; return n; }; if (run(-1) + run(1) >= 2) continue; B[i].big = true; made++; }

  const notes = { flip: [], steer: [], wind: [], pull: [], turn: [], hold: [], pads: [] }, events = [], inside = (a, z) => S.ons.filter(o => o.t >= time(a) - 0.03 && o.t < time(z) - 0.03);
  const space = (list, gap, val) => { const out = []; for (const o of [...list].sort((x, y) => val(y) - val(x) || x.t - y.t)) if (out.every(q => Math.abs(q.at - o.at) >= gap - 0.012)) out.push(o); return out.sort((x, y) => x.at - y.at); };
  const heard = (a, z) => inside(a, z).map(o => ({ ...o, at: snap(o) }));
  let side = 1, hand = 1, big = 0, figure = 0, pinned = null;
  const gate = (t, before) => { side = -side; const o = near(t, 0.08, q => q.s), g = side * (0.68 + 0.42 * (o ? (o.p * 7.3) % 1 : 0.5)), d = before ? t - before.t : 9, was = before?.gap ?? 0; return was + clamp(g - was, -3.6 * d, 3.6 * d); };
  const lay = (n, set) => {   // a place for a pin: height follows the sound, never close to another one, as far as a hand gets in the time
    let bv = 1e9, bx = 0, by = 0; const yt = clamp((n.p - lows) / (highs - lows || 1), 0, 1) * 1.4 - 0.7, last = set.at(-1) ?? pinned, dt = last ? clamp(n.t - last.t, 0.2, 1) : 1, want = clamp(dt * 4.2, 1.15, 2.7);
    for (let x = -0.84; x < 0.85; x += 0.24) for (let y = -0.8; y < 0.82; y += 0.2) { let c = Math.abs(y - yt) * 0.9; const far = q => Math.hypot((x - q.x) * 1.9, (y - q.y) * 2.6); if (last) c += Math.abs(far(last) - want) * 0.7; for (const q of set) { const d = far(q); if (d < 1) c += 6 * (1 - d) + 1; } const w = set.at(-2); if (w && last) { const u = Math.atan2(y - last.y, x - last.x) - Math.atan2(last.y - w.y, last.x - w.x), k = Math.cos(u); if (k < -0.8) c += 0.5; } if (c < bv - 1e-9) { bv = c; bx = x; by = y; } }
    n.x = +bx.toFixed(2); n.y = +by.toFixed(2); set.push(n); pinned = n;
  };
  const mels = S.ons.filter(o => o.m === 2), ps = (mels.length > 20 ? mels : S.ons).map(o => o.p).sort((x, y) => x - y), lows = ps[Math.floor(ps.length * 0.1)], highs = ps[Math.floor(ps.length * 0.9)];
  // Long sounds: a held voice, a pad, a wobble. Each one from its start to its end.
  const longs = []; { const all = [...S.held.map(q => ({ ...q, w: (q.clear ? 2 : 1) * Math.min(3, q.z - q.t) })), ...S.slides.map(q => ({ ...q, w: 2 * Math.min(3, q.z - q.t) })), ...S.ons.filter(o => o.l > 0.4).map(o => ({ t: o.t, z: o.t + o.l, w: 1.2 * Math.min(3, o.l) }))].filter(q => q.z - q.t > 0.4).sort((x, y) => y.w - x.w); for (const q of all) { if (q.z - q.t > 4.5) q.z = q.t + 4.5; if (longs.every(l => q.t > l.z + 0.3 || q.z < l.t - 0.3)) longs.push(q); } longs.sort((x, y) => x.t - y.t); }
  // Drum pads: the same sound always lies on the same pad. Low sounds are at the bottom.
  const sounds = new Map(); for (const o of S.ons) { if (!sounds.has(o.g)) sounds.set(o.g, []); sounds.get(o.g).push(o.p); } const height = o => o.g >= 0 && sounds.get(o.g).length > 1 ? mid(sounds.get(o.g)) : o.p, quarter = (() => { const v = S.ons.map(height).sort((x, y) => x - y); return [0.25, 0.5, 0.75].map(q => v[Math.floor(v.length * q)]); })(), padOf = o => { const h = height(o); return h < quarter[0] ? 0 : h < quarter[1] ? 1 : h < quarter[2] ? 2 : 3; };
  const tune = o => (o.m === 2 ? 3 : o.m === 1 ? 2 : o.u) + o.s * 0.3;
  const make = {
    flip(a, z, V) { const out = []; for (let i = Math.ceil(a); i < z; i++) { const o = near(P[i], 0.065, drum); if (o || !out.length || i - out.at(-1).i > 1) out.push({ t: o ? snap(o) : P[i], i }); const h = V && near(time(i + 0.5), 0.05, drum); if (h && i + 0.5 < z && h.s > V.half * 1 && drum(h) > V.half * loudest * 0.75 && len / 2 >= V.flip) out.push({ t: snap(h), i: i + 0.5 }); } return out.filter((n, k) => !k || n.t - out[k - 1].t >= (V?.flip ?? 0.4) - 0.02).map(n => ({ t: n.t })); },
    steer(a, z, V) { const out = [], parts = V?.gates ?? 2, least = V === LEVELS.hard ? 0.55 : 0.75; for (let i = Math.ceil(a); i < z; i += 4) for (let j = 0; j < parts; j++) { const lo = i + j * 4 / parts, o = space(heard(lo, Math.min(z, lo + (parts === 1 ? 2 : 4 / parts))), 9, q => drum(q) * (Math.abs(index(q.at) - Math.round(index(q.at))) < 0.1 ? 1.5 : 1))[0]; const t = o ? o.at : time(lo); if (lo >= z || (out.length && t - out.at(-1).t < least)) continue; const n = { t }; n.gap = +gate(t, out.at(-1)).toFixed(2); out.push(n); } return out; },
    wind(a, z, V) { const g = V?.wind ?? 0.62, all = heard(a, z), out = space(all.filter(o => o.m || o.u > 0.35 || o.s > 0.9), g, tune); const L = out.map(o => ({ t: o.at, p: o.p, m: o.m })), res = []; let set = [], from = a; pinned = null; for (const n of L) { while (index(n.t) >= from + 8 - 0.05) { from += 8; if (set.length) { set = []; figure++; } } n.figure = figure; lay(n, set); res.push(n); } figure++; return res; },
    turn(a, z, V) { return space(heard(a, z), V?.turn ?? 0.42, o => o.s + (Math.abs(index(o.at) * 2 - Math.round(index(o.at) * 2)) < 0.1 ? 0.5 : 0)).map(o => ({ t: o.at, dir: (hand = -hand) })); },
    pads(a, z, V, two) { return space(heard(a, z), Math.max(two ? 0.3 : 0, V?.pads ?? 0.42), o => o.s + (Math.abs(index(o.at) * 2 - Math.round(index(o.at) * 2)) < 0.1 ? 0.5 : 0)).map(o => ({ t: o.at, pad: V === LEVELS.easy || two ? padOf(o) >> 1 : padOf(o) })); },
    hold(a, z, V) { const least = V?.hold ?? 0.6, out = []; let end = -9; for (const q of longs) { const o = near(q.t, 0.06, x => x.s), t = o ? snap(o) : q.t, e = Math.min(q.z, time(z) - 0.1); if (t < time(a) - 0.03 || e - t < least || t < end + 0.35) continue; end = e; out.push({ t, end: e }, { t: e, tail: true }); } return out; },
    pull(a, z, V) { const each = V?.pulls ?? 4, out = []; for (let i = Math.ceil(a); i < z; i += each) { const o = space(heard(i, Math.min(z, i + Math.max(2, each / 2))), 9, q => q.s * (Math.abs(index(q.at) - i) < 0.1 ? 1.6 : Math.abs(index(q.at) - Math.round(index(q.at))) < 0.1 ? 1.15 : 0.7))[0]; if (!o || o.at - time(a) < 0.4 || (out.length && o.at - out.at(-1).t < Math.max(0.8, 1.7 * len))) continue; const gap = out.length ? o.at - out.at(-1).t : 9; out.push({ t: o.at, from: o.at - Math.min(gap - 0.35, clamp(2 * len, 0.7, 1.3)) }); } return out; },
  };
  // Scenes
  const used = {}, opened = new Set(), recent = k => used[k] ?? -9; let last = null, turnOf = 0; const lively = [];
  // How well each motion fits the sounds between two moments. What a motion stands for: flip the beat, wind the tune, turn quick runs, pads chopped and drummed sounds, pull lonely big hits, hold long sounds, steer the low pulse.
  const fits = (a, z) => {
    const all = inside(a, z), n = z - a, secs = time(z) - time(a), c = v => clamp(v, 0, 1), mel = all.filter(o => o.m === 2).length / n, fast = all.filter((o, k) => k && o.t - all[k - 1].t < 0.3), runs = fast.filter(o => o.l > 0.08 || o.u > 0.4 || o.m).length / n, chops = fast.filter(o => o.m < 2 && o.l <= 0.12 && o.s > 0.6).length / n;
    const ringing = longs.filter(q => q.t >= time(a) - 0.03 && q.t < time(z)).reduce((s, q) => s + Math.min(q.z, time(z)) - q.t, 0) / secs, s0 = mean(all.map(o => o.s)) || 1, hits = all.filter((o, k) => o.s > 1.7 * s0 && Math.abs(index(o.t) - Math.round(index(o.t))) < 0.12).length / (n / 4);
    return { flip: 0.35 + 0.35 * c(mean(beat.slice(a, z)) / loudest), wind: 1.25 * c(mel * 1.4), turn: 1.1 * c(runs / 1.3), pads: 1.05 * c(chops / 1.3), steer: 0.45, pull: 0.25 + 0.6 * c(hits / 1.5), hold: 1.2 * c(ringing * 1.7) };
  };
  // The kit: a few motions for the whole song, so that nobody has to learn everything at once. Coin, ball and thread are always there; the machine needs them.
  const parts = B.filter(b => !b.big), whole = {}; for (const b of parts.length ? parts : B) { const f = fits(b.a, b.z); for (const k in f) whole[k] = (whole[k] ?? 0) + f[k] ** 2 * (b.z - b.a); }
  const spare = ['turn', 'pads', 'pull', 'hold'].sort((x, y) => whole[y] - whole[x]), kit = new Set(['flip', 'steer', 'wind', ...spare.slice(0, V.kit)]);
  B.forEach((b, i) => {
    if (b.big) { if (last?.big) { last.rounds += 2; last.z = b.z; } else { events.push({ t: time(b.a - 4), do: 'break', at: b.a - 4, drop: time(b.a) }); last = { big: true, a: b.a, z: b.z, rounds: 2 }; events.push(last); last.do = 'drop'; last.t = time(b.a); } big++; return; }
    const z = B[i + 1]?.big ? b.z - 4 : b.z, n = b.z - b.a, calm = b.full < 0.3, rank = i, score = fits(b.a, z);
    // The sound decides; a motion that was just played only has to fit clearly better to come again at once.
    const fit = { ...score }; for (const k in score) { const ago = rank - recent(k); score[k] += ago === 1 ? -0.3 : ago > 4 ? 0.12 : 0; }
    const pickOf = list => list.filter(k => kit.has(k)).reduce((x, y) => score[y] > score[x] ? y : x); let main = opened.size ? pickOf(V.two ? DENSE : [...DENSE, ...SLOW]) : 'flip'; used[main] = rank;
    const cuts = n >= 24 ? [[b.a, b.a + 16], [b.a + 16, z]] : [[b.a, z]]; cuts.forEach(([a, z], h) => {
      const live = [main], first = !lively.length, slow = V.two === 2 ? !first && (h > 0 || i % 2 === 1) : V.two === 1 ? !calm && !first && h === cuts.length - 1 : false; if (slow) { const s = SLOW.filter(k => kit.has(k) && (k !== lively.at(-1)?.slow || SLOW.filter(q => kit.has(q)).length < 2)).reduce((x, y) => score[y] - 0.04 * ((turnOf + SLOW.indexOf(y)) % 3) > score[x] - 0.04 * ((turnOf + SLOW.indexOf(x)) % 3) ? y : x); turnOf++; live.push(s); used[s] = rank; score[s] -= 0.2; }
      const fresh = k => !(lively.at(-1)?.live.includes(k) && Math.abs(lively.at(-1).z - a) < 0.1); const sc = { do: 'scene', t: time(a), live, a, z, slow: slow ? live[1] : null, fit: +fit[main].toFixed(2) }; events.push(sc);
      for (const k of [...live]) { let list = make[k](a + (fresh(k) ? 2 : 0), z, V, slow), lane = k; if (k !== main && list.length < 3 && k !== 'steer') { lane = 'steer'; live[1] = sc.slow = lane; list = make.steer(a + (fresh(lane) ? 2 : 0), z, V); }   // too little to do there: the ball instead
        put(lane, list); }
      function put(k, list) { opened.add(k); sc[k] = list.length; notes[k].push(...list.map(n => ({ ...n, real: true }))); }
      lively.push(sc); if (V.loose && !live.includes('flip') && opened.has('flip') && !slow && main !== 'pads' && z - a >= 12)   // one finger must be free
         events.push({ t: time(a + 7) + 0.02, do: 'wobble' });
      for (const k of opened) if (!live.includes(k)) notes[k].push(...make[k](a, z, null));
    });
    last = events.at(-1);
  });
  // The machine: the same road as always (flip, steer, wind in 16 beats), its moves put on the sounds of the song
  for (const e of events.filter(q => q.do === 'drop')) {
    for (let r = 0; r < e.rounds; r++) { const o = e.a + r * 16, spot = (b, w, val) => { const q = near(time(o + b), w, val); return q ? snap(q) : null; }, put = (k, b, t, more) => notes[k].push({ ...more, t, b, round: r, drop: true, real: true });
      for (const b of [0, 1, 2, ...(level === 'hard' && len / 2 >= 0.24 ? [2.5] : []), 3]) if (r || b) put('flip', b, (b % 1 ? null : spot(b, 0.06, drum)) ?? time(o + b)); let was = null; for (const b of [5, 6, ...(level === 'hard' && len / 2 >= 0.3 ? [6.5] : []), 7]) { const t = spot(b, 0.06, drum) ?? time(o + b), g = +gate(t, was).toFixed(2); was = { t, gap: g }; put('steer', b, t, { gap: g }); }
      const set = []; pinned = null; for (const b of [9, 10, 11, 12, 13, 14, ...V.more].sort((x, y) => x - y)) { const whole = b % 1 === 0, q = near(time(o + b), 0.06, tune); if (!whole && (!q || len / 2 < V.wind - 0.05 || (level === 'normal' && !q.m && q.s < 1))) continue; const n = { t: q ? snap(q) : time(o + b), p: q?.p ?? 0.5, m: q?.m }; n.figure = figure; lay(n, set); put('wind', b, n.t, n); } figure++; }
    for (const k of ['flip', 'steer', 'wind']) opened.add(k); e.last = time(e.a + e.rounds * 16); if (e.a + e.rounds * 16 >= N - 6) { e.last = Math.min(e.last, S.dur - 0.5); notes.flip.push({ t: e.last, b: 0, round: e.rounds, drop: true, final: true, real: true }); e.end = true; }
  }
  for (const k in notes) { notes[k].sort((x, y) => x.t - y.t); const out = []; for (const n of notes[k]) { const p = out.at(-1), least = k === 'hold' || n.final ? 0.05 : n.real ? Math.min(V[k] ?? 0.5, n.drop ? len * (n.b % 1 || p?.b % 1 ? 0.5 : 1) : 9) * 0.88 : 0.12; if (!p || n.t - p.t > least) out.push(n); } notes[k] = out.map(n => ({ ...n, lane: k, done: null })); }
  const order2 = { scene: 0, break: 0, drop: 0, wobble: 1 }; events.sort((x, y) => x.t - y.t || order2[x.do] - order2[y.do]); const until = Math.max(...Object.values(notes).map(l => l.at(-1)?.t ?? 0)); events.push({ do: 'end', t: Math.min(S.dur + 0.3, until + 2.5) });
  return { level, len, kit: ['flip', 'steer', 'wind', 'turn', 'pads', 'pull', 'hold'].filter(k => notes[k].some(n => n.real)), events, notes, pulses: P, index, time, blocks: B, bar };
}
