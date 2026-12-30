// A game made from a finished song. The song does not wait: panes open and lock at the times the chart says.
import { Engine } from './engine.js'; import { LANES } from './song.js';
export class Track extends Engine {
  constructor(chart) {
    super(); this.events = []; this.chart = chart; this.phase = 'track'; this.nextBar = Infinity; this.track = true; this.at = 0; this.t = this.start = Math.min(-1.5, chart.events[0].t - 2.5); this.drop = null;
    for (const k of LANES) Object.assign(this.lanes[k], { state: 'off', notes: chart.notes[k].map(n => ({ ...n })), grip: 0, opened: null }); const first = chart.events[0]; for (const k of first.live ?? []) this.set(k, 'play');
  }
  set(k, state) { const l = this.lanes[k], was = l.state; if (was === state) return; l.state = state; if (was === 'wobble') this.emit('saved', { lane: k, alone: true }); if (state === 'play' && was !== 'play') { l.grip = 0; if (this.phase !== 'drop') this.emit('open', { lane: k, first: l.opened === null }); l.opened ??= this.t; } if (state === 'locked') { if (was === 'play' || l.since === undefined) l.since = this.t; l.opened ??= this.t; if (was === 'play') this.emit('lock', { lane: k }); this.emit('layer', { lane: k, on: 1 }); } }
  beats(t) { return this.chart.index(t) - this.from; }
  over() { return false; }
  step(t) {
    const E = this.chart.events; while (this.at < E.length && t >= E[this.at].t && this.phase !== 'end') { const v = E[this.at++];
      if (v.do === 'scene') { this.phase = 'track'; for (const k of LANES) { if (v.live.includes(k)) { this.set(k, 'play'); this.need[k] = Math.max(4, v[k] * 0.85); this.lanes[k].grip = 0; } else if (this.lanes[k].opened !== null) this.set(k, 'locked'); } this.settle(); }
      if (v.do === 'break') { this.phase = 'break'; this.drop = v.drop; this.from = v.at + 4; this.held = false; for (const k of LANES) if (this.lanes[k].opened !== null || LANES.indexOf(k) < 3) this.set(k, 'locked'); this.emit('break', { drop: v.drop }); }
      if (v.do === 'drop') { this.phase = 'drop'; this.from = v.a; this.drop = v.t; this.rounds = v.rounds; this.last = v.last; this.emit('drop', {}); for (const k of LANES.slice(0, 3)) this.set(k, 'play'); }
      if (v.do === 'wobble') this.wobble('flip'); if (v.do === 'end') { super.step(t); this.phase = 'end'; this.emit('end', {}); return; } }
    super.step(t);
  }
}
