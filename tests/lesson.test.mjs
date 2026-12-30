import test from 'node:test'; import assert from 'node:assert/strict'; import { Lesson, LESSONS } from '../src/lesson.js'; import { LANES } from '../src/song.js';
// skill: how far off the hand is; idle: does nothing
function learn(step, { late = 0, idle = false } = {}) {
  const e = new Lesson(step); let t = e.start, real = 0, held = 0; const tried = new Set(), log = [];
  while (!e.passed && real < 70 && e.phase !== 'end') { real += 1 / 60; t = e.wait ? e.tick(1 / 60) : t + (step.rate / 60); held = t === e.t ? held + 1 : 0;
    if (!idle) { for (const n of e.lanes.flip.notes) if (!n.done && !tried.has(n) && t >= n.t + late && ['play', 'wobble'].includes(e.lanes.flip.state)) { tried.add(n); e.flick(t, [0, 1]); } if (e.lanes.steer.state === 'demo') e.theta = e.own(t); if (e.lanes.steer.state === 'play') { const n = e.lanes.steer.notes.find(q => !q.done); if (n) e.theta += (n.gap - e.theta) * 0.15; } }
    if (!idle) for (const k of ['pull', 'turn', 'hold', 'pads']) { const n = e.lanes[k].notes.find(q => !q.done); if (e.lanes[k].state !== 'play' || !n || t < n.t + late || t > n.t + late + 0.1) continue; k === 'pull' ? e.release(t, 1) : k === 'turn' ? e.turned(t, n.dir) : k === 'pads' ? e.tapped(t, n.pad) : n.tail ? e.letUp(t) : e.press(t); } e.step(t); if (!idle) e.winding(t, n => t >= n.t + late); for (const v of e.take()) log.push(v.type); }
  return { e, real, log };
}
const steps = LESSONS.flatMap(l => l.steps.map((s, i) => [`${l.name} ${i + 1}`, s]));
test('every step can be passed, and none takes long', () => { for (const [name, s] of steps) { const r = learn(s); console.log(name.padEnd(11), r.real.toFixed(0) + ' s'); assert.ok(r.e.passed, name); assert.ok(r.real < 45, name + ' ' + r.real); assert.equal(r.e.wrong, 0, name); } });
test('nobody passes by doing nothing, and the waiting steps wait for ever', () => { for (const [name, s] of steps) { const r = learn(s, { idle: true }); assert.ok(!r.e.passed, name); if (s.wait) { assert.equal(r.e.wrong, 0, name); assert.ok(r.e.t < r.e.start + 5, name); } } });
test('100 ms late still passes', () => { for (const [name, s] of steps) if (!s.wait) assert.ok(learn(s, { late: 0.1 }).e.passed, name); });
test('each lesson starts with a step that waits', () => { for (const l of LESSONS) assert.ok(l.steps[0].wait); });
test('the machine in the lesson knows which motion comes when', () => { const e = new Lesson(LESSONS[3].steps.at(-1)); e.setDrop(8); assert.deepEqual([0, 2.5, 5, 0].map((s, i) => e.segment(8 + s)), ['flip', 'steer', 'wind', 'flip']); });
