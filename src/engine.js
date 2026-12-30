// The rules, without picture or sound. The caller tells it the time in the song and what the fingers do; it answers with events.
import { BEAT, BAR, LANES, DROP_BARS, barOf, dropRound, rewind } from './song.js';
export const WINDOW = { good: 0.17, perfect: 0.06, pin: 0.16 }, STEER = { perfect: 0.3, good: 0.55 };
const NEED = { flip: 16, steer: 20, wind: 24, pull: 6, turn: 16, hold: 8, pads: 16 }, LONGEST = { flip: 10, steer: 18, wind: 14 };
const smooth = x => (x = Math.min(1, Math.max(0, x)), x * x * (3 - 2 * x));

export class Engine {
  constructor({ hard = false } = {}) {
    rewind(); this.hard = hard; this.need = { ...NEED }; this.t = -1; this.nextBar = 0; this.phase = 'flip'; this.events = []; this.theta = 0; this.misses = []; this.offsets = []; this.drop = null; this.rounds = DROP_BARS / 4 + (hard ? 2 : 0); this.round = n => dropRound(hard ? n + 1 : n);
    this.lanes = Object.fromEntries(LANES.map(k => [k, { key: k, state: 'off', grip: 0, notes: [], perfect: 0, good: 0, miss: 0, from: null, opened: null }]));
    this.open('flip', 0, 2); this.lanes.flip.state = 'demo'; this.add('flip', 1, 1); this.lanes.flip.notes.sort((a, b) => a.t - b.t);
  }
  emit(type, d) { this.events.push({ type, ...d }); }
  take() { const e = this.events; this.events = []; return e; }
  open(k, bar, from = bar + 1) { const l = this.lanes[k]; l.state = 'play'; l.opened = bar; l.from = from; l.made = from - 1; this.emit('open', { lane: k }); this.fill(k, bar); this.settle(); }
  fill(k, bar) { const l = this.lanes[k]; while (l.made < bar + 2) this.add(k, ++l.made, l.made - l.from); }
  add(k, bar, age) { for (const n of barOf(k, bar, Math.max(0, age), this.phase === 'duo', this.hard)) this.lanes[k].notes.push({ ...n, lane: k, t: bar * BAR + n.b * BEAT, done: null }); }
  lock(k) { const l = this.lanes[k]; if (l.state === 'locked') return; l.state = 'locked'; l.since = this.t; l.grip = Math.max(l.grip, 1); this.emit('lock', { lane: k }); this.emit('layer', { lane: k, on: 1 }); }
  // A player has two fingers. A loop may only come loose while one of them is free, and it locks by itself when a second job starts.
  busy() { return LANES.reduce((s, k) => s + (this.lanes[k].state === 'play' ? (k === 'pads' ? 2 : 1) : 0), 0); }
  settle() { if (this.busy() > 1) for (const k of LANES) if (this.lanes[k].state === 'wobble') { this.lanes[k].state = 'locked'; this.emit('saved', { lane: k, alone: true }); this.emit('layer', { lane: k, on: 1 }); } }
  wobble(k) { const l = this.lanes[k]; if (l.state !== 'locked' || this.busy() > 1) return; l.state = 'wobble'; l.saves = 0; this.emit('wobble', { lane: k }); this.emit('layer', { lane: k, on: 0 }); }

  onBar(b) {
    const { flip, steer, wind } = this.lanes;
    this.emit('bar', { bar: b });
    if (flip.state === 'demo' && b >= 2) { flip.state = 'play'; this.emit('layer', { lane: 'flip', on: 0 }); }
    const ready = l => l.state === 'play' && (l.grip >= 1 || b - l.from >= LONGEST[l.key]);
    if (this.phase === 'flip' && b >= 2 && ready(flip)) { this.lock('flip'); this.phase = 'steer'; this.since = b; this.open('steer', b); }
    else if (this.phase === 'steer') {
      if (b === this.since + 3 || (this.hard && b === this.since + 6)) this.wobble('flip');
      if (b >= this.since + 5 && (steer.grip >= 0.5 || b >= this.since + 9)) { this.phase = 'duo'; this.since = b; this.open('wind', b); }
    } else if (this.phase === 'duo') {
      for (const l of [steer, wind]) if (l.state !== 'locked' && ready(l)) { this.lock(l.key); this.free ??= b; }
      if (steer.state === 'locked' && wind.state === 'locked') this.startBreak(b); else if (b === this.free + 1 || (this.hard && (b - this.free) % 3 === 1)) this.wobble('flip');   // one pane is locked, so one finger is free
    } else if (this.phase === 'break' && b >= this.dropBar) { this.phase = 'drop'; this.emit('drop', {}); for (const k of LANES) this.lanes[k].state = 'play'; }
    if (['flip', 'steer', 'duo'].includes(this.phase)) for (const l of [flip, steer, wind]) if (l.opened !== null) this.fill(l.key, b);
  }
  startBreak(b) {
    this.phase = 'break'; this.dropBar = b + 2; this.drop = this.dropBar * BAR; this.held = false; for (const k of LANES) this.lock(k);
    const cut = n => n.t < this.drop - 0.01;
    for (const k of LANES) this.lanes[k].notes = this.lanes[k].notes.filter(cut);
    this.setDrop(this.drop); this.emit('break', { drop: this.drop });
  }
  setDrop(at) {
    this.drop = at; for (let r = 0; r < this.rounds; r++) { const all = this.round(r); for (const k of LANES) for (const n of all[k] ?? []) this.lanes[k].notes.push({ ...n, lane: k, round: r, drop: true, t: this.drop + (r * 16 + n.b) * BEAT, done: null }); }
    this.last = this.drop + this.rounds * 4 * BAR; this.lanes.flip.notes.push({ lane: 'flip', drop: true, round: this.rounds, final: true, b: 0, t: this.last, done: null });
  }
  // Time in beats since the drop.
  beats(t) { return (t - this.drop) / BEAT; }
  over(t) { return t > this.last + 2 * BAR; }
  // Which part of the machine the object is in, during the drop.
  segment(t = this.t) { const p = this.beats(t) % 16; return t >= this.last - 0.8 ? 'flip' : p < 3.3 ? 'flip' : p < 7.5 ? 'steer' : p < 14.6 ? 'wind' : 'flip'; }

  judge(n, grade, dt = 0) {
    const l = this.lanes[n.lane]; n.done = grade; n.dt = dt;
    if (grade === 'auto') return this.emit('hit', { note: n, grade, lane: n.lane });
    l[grade]++; const step = 1 / this.need[n.lane];
    if (grade === 'miss') { this.misses.push(n.t); l.grip = Math.max(0, l.grip - 1.5 * step); this.emit('miss', { note: n, lane: n.lane }); }
    else { l.grip = Math.min(1, l.grip + (grade === 'perfect' ? 1 : 0.8) * step); this.emit('hit', { note: n, grade, lane: n.lane, dt }); }
    this.emit('layer', { lane: n.lane, on: grade === 'miss' ? 0 : 1 });
  }
  step(t) {
    if (t <= this.t || this.phase === 'end') return; this.t = t;
    while (t >= this.nextBar * BAR) this.onBar(this.nextBar++);
    for (const k of LANES) {
      const l = this.lanes[k]; if (l.state === 'off') continue;
      for (const n of l.notes) {
        if (n.done) continue; if (n.t > t + 0.2) break;
        if (l.state === 'locked' || l.state === 'demo') { if (t >= n.t) this.judge(n, 'auto'); continue; }
        if (l.state === 'wobble') { if (t > n.t + WINDOW.good) n.done = 'off'; continue; }
        if (k === 'steer') { const off = Math.abs(this.theta - n.gap); if (Math.abs(t - n.t) <= 0.05) n.off = Math.min(n.off ?? 9, off); if (t > n.t + 0.05) { const o = Math.min(n.off ?? 9, off); this.judge(n, o <= STEER.perfect ? 'perfect' : o <= STEER.good ? 'good' : 'miss'); } }
        else if (k === 'wind') { if (n.pre !== undefined && t >= n.t - 0.07) this.judge(n, 'good', n.pre - n.t); else if (t > n.t + WINDOW.pin) this.judge(n, 'miss'); }
        else if (n.tail) { const head = l.notes[l.notes.indexOf(n) - 1]; if (head && !['perfect', 'good'].includes(head.done)) { if (t > n.t) n.done = 'off'; } else if (t > n.t + 0.25) this.judge(n, this.holding ? 'good' : 'miss', 0.25); }
        else if (t > n.t + WINDOW.good) this.judge(n, 'miss');
      }
      if (l.notes.length > 80 && l.notes[40].done && l.notes[40].t < t - 6) l.notes.splice(0, 40);
    }
    if (this.phase === 'drop' && this.over(t)) { this.phase = 'end'; this.emit('end', {}); }
  }
  flick(t, dir) {
    const l = this.lanes.flip; // The first move of a part may come a little before the part itself.
    const mine = l.state === 'play' || l.state === 'wobble' ? () => true : l.state === 'demo' ? n => n.t >= l.from * BAR - 0.01 : this.phase === 'break' ? n => n.drop : () => false;
    let best = null; for (const n of l.notes) if (!n.done && mine(n) && Math.abs(n.t - t) <= WINDOW.good && (!best || Math.abs(n.t - t) < Math.abs(best.t - t))) best = n;
    if (!best) return; const dt = t - best.t; best.dir = dir;
    if (l.state === 'wobble') { best.done = 'save'; this.emit('hit', { note: best, grade: 'save', lane: 'flip' }); if (++l.saves >= 2) { l.state = 'locked'; this.emit('saved', { lane: 'flip' }); this.emit('layer', { lane: 'flip', on: 1 }); } return; }
    this.offsets.push(dt); this.judge(best, Math.abs(dt) <= WINDOW.perfect ? 'perfect' : 'good', dt);
  }
  // The first move of a lane near this moment that is not done yet.
  near(k, t, w, ok = () => true) { let best = null; for (const n of this.lanes[k].notes) { if (n.t > t + w) break; if (!n.done && Math.abs(n.t - t) <= w && ok(n) && (!best || Math.abs(n.t - t) < Math.abs(best.t - t))) best = n; } return best; }
  // The sling is let go. far: how far it was pulled, 0 to 1. Answers whether that did anything.
  release(t, far) { if (this.lanes.pull.state !== 'play' || far < 0.45) return false; const n = this.near('pull', t, WINDOW.good); if (!n) return false; const dt = t - n.t; this.judge(n, Math.abs(dt) <= WINDOW.perfect ? 'perfect' : 'good', dt); return true; }
  // The press goes down, and comes up again. A long sound is two moves: its start and its end.
  press(t) { this.holding = true; if (this.lanes.hold.state !== 'play') return false; const n = this.near('hold', t, this.wait ? 0.6 : WINDOW.good, q => !q.tail); if (!n) return false; const dt = t - n.t; this.judge(n, Math.abs(dt) <= WINDOW.perfect ? 'perfect' : 'good', dt); return true; }
  letUp(t) {
    this.holding = false; const l = this.lanes.hold; if (l.state !== 'play') return; const i = l.notes.findIndex(q => !q.done), n = l.notes[i], head = l.notes[i - 1]; if (!n?.tail || !['perfect', 'good'].includes(head?.done)) return;
    const dt = t - n.t; if (dt < -0.25 && this.wait) return; this.judge(n, dt < -0.25 ? 'miss' : Math.abs(dt) <= 0.12 ? 'perfect' : 'good', dt);
  }
  tapped(t, pad) { if (this.lanes.pads.state !== 'play') return false; const n = this.near('pads', t, WINDOW.good, q => q.pad === pad); if (!n) return false; const dt = t - n.t; this.judge(n, Math.abs(dt) <= WINDOW.perfect ? 'perfect' : 'good', dt); return true; }
  // The dial is turned: dir 1 = right, -1 = left.
  turned(t, dir) { if (this.lanes.turn.state !== 'play') return false; const n = this.near('turn', t, WINDOW.good, q => q.dir === dir); if (!n) return false; const dt = t - n.t; this.judge(n, Math.abs(dt) <= WINDOW.perfect ? 'perfect' : 'good', dt); return true; }
  // inside(note): is a finger on this pin right now?
  winding(t, inside) {
    const l = this.lanes.wind; if (l.state !== 'play') return; const open = l.notes.filter(n => !n.done && Math.abs(n.t - t) <= WINDOW.pin);
    for (const n of open) if (inside(n)) {
      if (t < n.t - 0.07) { n.pre ??= t; continue; }
      for (const m of open) if (m.t < n.t && !m.done) this.judge(m, 'miss');
      this.judge(n, Math.abs(t - n.t) <= 0.075 ? 'perfect' : 'good', t - n.t);
    }
  }
  // Fingers held down through the break, and let go on the drop.
  letGo(t) { if (this.drop !== null && !this.held && Math.abs(t - this.drop) < 0.22) { this.held = true; this.emit('clean', {}); } }
  // Where a pane that plays by itself steers.
  own(t) {
    const ns = this.lanes.steer.notes; let a = null, b = null; for (const n of ns) { if (n.t <= t) a = n; else { b = n; break; } }
    if (!b) return a ? a.gap : 0; if (!a) return b.gap * smooth((t - b.t + 0.8) / 0.7);
    return a.gap + (b.gap - a.gap) * smooth(((t - a.t) / (b.t - a.t) - 0.15) / 0.7);
  }
  result() {
    const L = LANES.filter((k, i) => i < 3 || this.lanes[k].perfect + this.lanes[k].good + this.lanes[k].miss).map(k => { const l = this.lanes[k], n = l.perfect + l.good + l.miss; return { lane: k, share: n ? (l.perfect + 0.6 * l.good) / n : 0, n, ...{ perfect: l.perfect, good: l.good, miss: l.miss } }; });
    const n = L.reduce((s, l) => s + l.n, 0), sorted = [...this.offsets].sort((a, b) => a - b);
    return { score: n ? L.reduce((s, l) => s + l.share * l.n, 0) / n : 0, lanes: L, misses: this.misses, lean: sorted.length > 11 ? sorted[sorted.length >> 1] : 0 };
  }
}
