import test from 'node:test'; import assert from 'node:assert/strict'; import { play } from './bot.mjs'; import { Engine } from '../src/engine.js'; import { LANES, BAR } from '../src/song.js';
const at = (log, type, lane) => log.find(e => e.type === type && (!lane || e.lane === lane))?.t;
test('an exact player gets everything, and the song is about 90 seconds', () => {
  const { e, log, result } = play(); assert.equal(e.phase, 'end'); assert.equal(e.misses.length, 0); assert.ok(result.score > 0.97, String(result.score));
  assert.ok(at(log, 'end') > 75 && at(log, 'end') < 105, 'length ' + at(log, 'end'));
  assert.ok(at(log, 'lock', 'flip') < at(log, 'open', 'steer') + 0.1); assert.ok(at(log, 'open', 'steer') < at(log, 'open', 'wind')); assert.ok(at(log, 'break') < at(log, 'drop'));
});
test('the song waits for a player who misses, but not forever', () => {
  const good = play(), weak = play({ err: 0.05, slip: 0.25 }), none = play({ lanes: [] });
  assert.ok(at(weak.log, 'drop') > at(good.log, 'drop')); assert.equal(none.e.phase, 'end'); assert.ok(at(none.log, 'end') < 145, 'nobody playing: ' + at(none.log, 'end')); assert.ok(none.result.score < 0.15, String(none.result.score));
});
test('playing only one kind of move does not win', () => { for (const k of LANES) assert.ok(play({ lanes: [k] }).result.score < 0.6, k + ' ' + play({ lanes: [k] }).result.score); });
test('a loose loop is silent until it is saved with two flicks', () => {
  const a = play(), w = at(a.log, 'wobble'), s = at(a.log, 'saved'); assert.ok(w && s > w && s - w < 2, w + ' ' + s);
  const b = play({ save: false }); assert.ok(at(b.log, 'wobble') && !b.log.some(v => v.type === 'saved' && !v.alone));   // alone: it locked by itself, because a second pane opened
});
test('two moves of one pane are never closer than a quarter of a second, and sides leave time to steer', () => {
  const { log } = play(); const by = {}; for (const e of log) if (e.type === 'hit') (by[e.lane] ??= []).push(e.note);
  for (const k of LANES) for (let i = 1; i < (by[k] ?? []).length; i++) { const d = by[k][i].t - by[k][i - 1].t; assert.ok(d > 0.249, k + ' ' + d); if (k === 'steer') assert.ok(Math.abs(by[k][i].gap - by[k][i - 1].gap) / d < 4.4, 'steer ' + d); }
});
test('the first move of a part may be a little early', () => { const r = play({ late: -0.05 }).result; assert.equal(r.lanes[0].miss, 0); });
test('changes happen on bar lines', () => { for (const e of play().log) if (['open', 'lock', 'drop', 'break', 'wobble'].includes(e.type) && e.t > 0) assert.ok(e.t % BAR < 0.05, e.type + ' ' + e.t); });
test('in the drop only the part that holds the object asks for something', () => { const { log, e } = play(); for (const v of log) if (v.type === 'hit' && v.note.drop && !v.note.final) assert.equal(e.segment(v.note.t), v.lane); });
test('timing: 100 ms late is good, 200 ms late is a miss, the lean is measured', () => {
  const l = play({ late: 0.1 }).result; assert.ok(l.lanes[0].good > l.lanes[0].perfect); assert.ok(Math.abs(l.lean - 0.1) < 0.02); assert.ok(play({ late: 0.2 }).result.score < 0.3);
});
test('slow phones: 20 pictures a second still count everything', () => assert.ok(play({ fps: 20 }).result.score > 0.85));
test('letting go counts only on the drop', () => { const { e } = play(); e.held = false; e.letGo(e.drop - 1); assert.ok(!e.held); e.letGo(e.drop + 0.1); assert.ok(e.held); });

test('two busy fingers never get a third job', () => { for (const hard of [false, true]) for (const err of [0, 0.05, 0.12]) { const { e, log } = play({ hard, err, seed: 11 + err * 100, each: e => { const L = Object.values(e.lanes), play = L.filter(l => l.state === 'play').length, loose = L.some(l => l.state === 'wobble'); if (!['drop', 'end'].includes(e.phase)) assert.ok(play + (loose ? 1 : 0) <= 2, 'at ' + e.t); } }); assert.ok(log.some(v => v.type === 'wobble'), 'a loop still comes loose'); assert.equal(e.phase, 'end'); } });
