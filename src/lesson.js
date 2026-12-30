// The lessons. Every motion is learned in the same order: first the game waits for you, then slowly with the music, then at full speed.
import { Engine } from './engine.js'; import { BAR, BEAT, LANES, barOf, dropRound } from './song.js';
const FIRST = 4, two = [0, 2], four = [0, 1, 2, 3], SIDES = [-0.9, 0.8, -0.5, 1.1, -1, 0.4, -0.7, 0.9];
export const LESSONS = [
  { id: 'flip', name: 'Coin', learn: 'Flick it on the beat', steps: [
    { wait: 1, play: { flip: two }, need: 4, title: 'Flick the coin up', text: 'Put a finger on the screen and slide it up quickly. The game waits for you.' },
    { rate: 0.7, play: { flip: two }, need: 6, title: 'Flick when the ring touches the coin', text: 'The white ring closes in. When it reaches the coin, flick.' },
    { rate: 0.8, play: { flip: four }, need: 10, title: 'Now on every beat', text: 'Each flick is a drum. The coin lands exactly when you should flick again.' },
    { rate: 1, play: { flip: four }, need: 12, title: 'Full speed', text: 'This is the speed of the song.' }] },
  { id: 'steer', name: 'Ball', learn: 'Steer it through the gaps', steps: [
    { wait: 1, play: { steer: two }, need: 5, title: 'Slide left or right', text: 'Bring the ball to the gap in the gate. The gate waits for you.' },
    { rate: 0.7, band: ['flip'], play: { steer: two }, need: 6, title: 'Be in the gap when the gate arrives', text: 'Look at the bright gate. It is always the next one.' },
    { rate: 1, band: ['flip'], play: { steer: [0, 1.5, 3] }, need: 10, title: 'Full speed', text: 'Move early, then stay still until the gate has passed.' }] },
  { id: 'wind', name: 'Thread', learn: 'Wind it around the pins', steps: [
    { wait: 1, play: { wind: four }, need: 8, title: 'Touch the red dot and keep holding', text: 'Then slide to the next red dot. Do not lift your finger.' },
    { rate: 0.65, band: ['flip', 'steer'], play: { wind: four }, need: 8, title: 'Reach the red dot as its ring closes', text: 'The thin line shows where to go next.' },
    { rate: 1, band: ['flip', 'steer'], play: { wind: four }, need: 12, title: 'Full speed', text: 'Each dot is a note of the tune.' }] },
  { id: 'all', name: 'Together', learn: 'Two thumbs, then the big finish', steps: [
    { wait: 1, play: { steer: [0], wind: four }, self: { flip: four }, need: 10, title: 'Two thumbs', text: 'Left thumb steers the ball, right thumb winds the thread. The game waits for both.' },
    { rate: 0.7, play: { steer: [0], wind: four }, self: { flip: four }, need: 14, title: 'Both, with the music', text: 'The ball needs you only once in four beats. Look at the thread most of the time.' },
    { rate: 0.75, play: { steer: [0] }, self: { flip: four }, loose: 1, need: 2, title: 'The coin can get loose', text: 'When its frame blinks, flick the small coin twice as its ring closes.' },
    { wait: 1, machine: 1, need: 12, title: 'One machine', text: 'Follow the brass. Flick the coin, steer the ball, wind the thread.' },
    { rate: 0.7, machine: 2, hold: 1, need: 16, title: 'Hold with both thumbs', text: 'Let go when the panes burst. Then follow the brass.' }] },
];

export class Lesson extends Engine {
  constructor(step) {
    super(); this.events = []; this.plan = step; this.wait = !!step.wait; this.score = 0; this.wrong = 0; this.passed = false; this.saves = 0; this.phase = 'lesson'; this.nextBar = FIRST - 1; this.t = this.start = this.wait ? FIRST * BAR - 1 : (FIRST - 1) * BAR; this.demo = this.wait || step.loose || step.machine ? 0 : 1;
    for (const k of LANES) { const l = this.lanes[k]; l.state = 'off'; l.notes = []; l.grip = 0; l.opened = null; }
    if (step.machine) { this.rounds = step.machine; this.round = () => dropRound(0); if (step.hold) for (const k of LANES) { this.lanes[k].state = 'locked'; this.lanes[k].from = FIRST; this.lanes[k].grip = 1; } else { this.phase = 'drop'; this.setDrop(FIRST * BAR); for (const k of LANES) this.lanes[k].state = 'play'; } return; }
    for (const k of Object.keys(step.self ?? {})) { this.lanes[k].state = 'locked'; this.lanes[k].grip = 1; } for (const k of Object.keys(step.play)) { this.lanes[k].state = this.demo ? 'demo' : 'play'; this.lanes[k].from = FIRST + this.demo; }
    this.make(FIRST); this.make(FIRST + 1);
  }
  beats(k) { return this.plan.play?.[k] ?? this.plan.self?.[k]; }
  make(bar) {
    for (const k of LANES) { const bs = this.beats(k); if (!bs) continue; const i = bar - FIRST; bs.forEach((b, j) => { if (this.demo && i === this.demo && b < 2 && this.plan.play?.[k]) return;   // "Your turn": two beats to get ready
      const more = k === 'steer' ? { gap: SIDES[(i * bs.length + j) % SIDES.length] } : k === 'wind' ? barOf('wind', i, 0)[j] : {}; this.lanes[k].notes.push({ ...more, b, lane: k, t: bar * BAR + b * BEAT, done: null }); }); }
  }
  onBar(b) {
    if (this.plan.machine) { if (this.plan.hold && b === FIRST) this.startBreak(b); else if (this.phase === 'break' && b >= this.dropBar) { this.phase = 'drop'; this.emit('drop', {}); for (const k of LANES) this.lanes[k].state = 'play'; } return; }
    this.emit('bar', { bar: b }); if (b >= FIRST) this.make(b + 2);
    if (this.demo && b === FIRST + this.demo) { for (const k of Object.keys(this.plan.play)) { this.lanes[k].state = 'play'; this.emit('layer', { lane: k, on: 0 }); } this.emit('turn', {}); }
    if (this.plan.loose && b > FIRST && !this.passed && this.lanes.flip.state === 'locked') this.wobble('flip');
  }
  // While the game waits, time stops at the next move until it is done.
  tick(dt) {
    let stop = Infinity; for (const k of LANES) { const l = this.lanes[k]; if (l.state !== 'play') continue; const n = l.notes.find(q => !q.done && !q.clear); if (!n) continue; const at = n.t - (k === 'steer' ? 0.16 : 0); if (k === 'steer' && this.t >= at - 0.4 && Math.abs(this.theta - n.gap) < 0.32) { n.clear = true; n.off = 0; continue; } stop = Math.min(stop, at); }
    return Math.max(this.t, Math.min(this.t + dt, stop));
  }
  due(k) { return this.lanes[k].notes.find(n => !n.done && !n.clear); }
  judge(n, grade, dt) {
    super.judge(n, grade, dt); if (grade === 'auto' || this.passed || this.plan.loose) return;
    if (grade === 'miss') { this.wrong++; this.score = Math.max(0, this.score - (this.plan.machine ? 0 : 1)); } else this.score++; this.check();
  }
  flick(t, dir) { const was = this.lanes.flip.state; super.flick(t, dir); if (this.plan.loose && was === 'wobble' && this.lanes.flip.state === 'locked') { this.score++; this.check(); } }
  check() { this.emit('score', { score: this.score }); if (!this.passed && this.score >= this.plan.need) { this.passed = true; this.emit('passed', {}); } }
}
