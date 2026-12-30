// The hand that shows how it is done. The tests use the very same hand as a real finger, so what it shows is sure to work.
const SLIDE = 0.0185, smooth = x => (x = Math.min(1, Math.max(0, x)), x * x * (3 - 2 * x));
// With the music. can(lane): should the hand do this lane? home: memory of the hand between pictures.
export function reach(e, w, t, theta, home, can) {
  if (e.phase === 'break') { const h = w.h * 0.72; return t < e.drop ? [{ id: 5, x: w.w * 0.28, y: h }, { id: 6, x: w.w * 0.72, y: h }] : []; }
  const out = [], all = !!w.rects.all, R = k => w.rects[all ? 'all' : k], ok = k => can(k) && R(k) && (!all || e.segment(t) === k);
  const f = e.lanes.flip.notes.find(n => !n.done && n.t > t - 0.12); if (ok('flip') && f && f.t - t < 0.45) { const r = R('flip'), u = Math.max(0, t - f.t + 0.05); out.push({ id: 1, lane: 'flip', x: r.x + r.w / 2 + u * 60, y: r.y + r.h * 0.7 - u * 450 }); }
  if (ok('steer')) { const r = R('steer'), first = !home.s; home.s ??= { x: r.x + r.w / 2, a: theta }; out.push({ id: all ? 1 : 2, lane: 'steer', x: first ? home.s.x : Math.max(r.x + 8, Math.min(r.x + r.w - 8, home.s.x + (e.own(t + 0.05) - home.s.a) / SLIDE)), y: r.y + r.h * 0.8 }); } else home.s = null;
  if (ok('wind')) { let A = null, B = null; for (const n of e.lanes.wind.notes) { if (n.t <= t) A = n; else { B = n; break; } } if (B && B.t - t < 2.1) { const k = all ? 'all' : 'wind', b = w.spot(k, B), q = A && t - A.t < 2 ? w.spot(k, A) : b, u = A ? Math.min(1, Math.max(0, (t - A.t) / (B.t - A.t) * 1.15 - 0.1)) : 1; out.push({ id: all ? 1 : 3, lane: 'wind', x: q.x + (b.x - q.x) * u, y: q.y + (b.y - q.y) * u }); } }
  return out;
}
// While the game waits: the same small move again and again. ms: the clock of the page.
export function patient(e, w, ms, theta, home) {
  const out = [], all = !!w.rects.all, R = k => w.rects[all ? 'all' : k], c = (ms % 1500) / 1500, turn = Math.floor(ms / 1500);
  for (const k of ['flip', 'steer', 'wind']) {
    if (e.lanes[k].state !== 'play' || !R(k)) continue; const n = e.due(k); if (!n || n.t - e.t > (k === 'flip' ? 0.02 : 0.45) || (all && e.segment(n.t) !== k)) continue; const r = R(k);
    if (k === 'flip' && c < 0.6) out.push({ id: 1, lane: k, x: r.x + r.w / 2, y: r.y + r.h * 0.72 - smooth((c - 0.25) / 0.3) * 130 });
    if (k === 'steer') { if (home.turn !== turn || home.n !== n) Object.assign(home, { turn, n, a: theta, d: (n.gap - theta) / SLIDE, from: c }); out.push({ id: 2, lane: k, x: r.x + r.w / 2 + home.d * (smooth((c - home.from - 0.1) / Math.max(0.2, 0.8 - home.from)) - 0.5), y: r.y + r.h * 0.8 }); }
    if (k === 'wind') { const ns = e.lanes.wind.notes, before = ns[ns.indexOf(n) - 1], key = all ? 'all' : 'wind', b = w.spot(key, n), a = before?.done && before.done !== 'miss' ? w.spot(key, before) : b, u = smooth((c - 0.1) / 0.5); out.push({ id: 3, lane: k, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u }); }
  }
  return out;
}
