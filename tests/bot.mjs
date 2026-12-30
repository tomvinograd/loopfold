// A player made of numbers: err = how unsure its hand is (seconds), slip = share of moves it leaves out.
import { Engine } from '../src/engine.js';
export function play({ err = 0, slip = 0, late = 0, lanes = ['flip', 'steer', 'wind'], seed = 7, hard = false, each = () => {}, fps = 60, save = true } = {}) {
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, bell = () => rnd() + rnd() + rnd() - 1.5;
  const e = new Engine({ hard }), log = [], plan = new Map();
  for (let t = 0; t < 200 && e.phase !== 'end'; t += 1 / fps) {
    for (const l of Object.values(e.lanes)) for (const n of l.notes) if (!plan.has(n) && n.t - t < 0.3) plan.set(n, rnd() < slip || !lanes.includes(l.key) ? Infinity : n.t + late + bell() * 2 * err);
    for (const n of e.lanes.flip.notes) { const at = plan.get(n); if (at !== undefined && at <= t && !n.tried && (save || e.lanes.flip.state !== 'wobble')) { n.tried = true; e.flick(t, [0, 1]); } }
    if (lanes.includes('steer')) { const next = e.lanes.steer.notes.find(n => n.t > t - 0.06); const goal = next && plan.get(next) === Infinity ? -next.gap : e.own(t + 0.05); e.theta += (goal + bell() * err * 4 - e.theta) * 0.5; }
    e.winding(t, n => { const at = plan.get(n); return at !== undefined && t >= at && t < at + 0.12; });
    e.step(t); each(e); for (const v of e.take()) log.push({ t, ...v });
  }
  return { e, log, result: e.result() };
}
