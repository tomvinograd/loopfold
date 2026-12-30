// Plays the parts. All loops run on one clock from the first moment; a part that is not played well is not stopped, only muffled.
import { SR, NAMES } from './synth.js';
import { LANES, BAR } from './song.js';
const LOOP = { flip: 'drums', steer: 'bass', wind: 'lead', pull: 'drums', turn: 'xArp', hold: 'pad', pads: 'drums' }, DROP = { flip: 'xDrums', steer: 'xBass', wind: 'xLead' };
const LEVEL = { tick: 1.1, pad: 0.8, drums: 0.95, bass: 0.58, lead: 1.35, xDrums: 0.8, xBass: 0.5, xChords: 1, xLead: 1.15, xArp: 1.3, riser: 1, impact: 0.8, ting: 0.45, thump: 0.8, bump: 0.8, pluck: 1.1, thud: 0.6, clunk: 0.6, last: 1 };
export class Audio {
  constructor(src) {
    this.raw = {}; this.ready = new Promise(ok => { const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), w = new Worker(url); this.src = url; w.onmessage = e => { this.raw[e.data.name] = e.data; this.part?.(Object.keys(this.raw).length / NAMES.length); if (Object.keys(this.raw).length === NAMES.length) { w.terminate(); ok(); } }; });
    this.off = null;
  }
  compose() { return new Promise((ok, no) => { const w = new Worker(this.src, { name: 'compose' }); w.onmessage = e => { w.terminate(); ok(e.data); }; w.onerror = no; }); }
  // Must be called from a tap.
  wake() {
    if (!this.ctx) { const c = this.ctx = new AudioContext({ latencyHint: 'interactive' }); this.out = c.createGain(); this.out.gain.value = 0.62; const k = c.createDynamicsCompressor(); k.threshold.value = -10; k.ratio.value = 5; k.attack.value = 0.004; k.release.value = 0.14; this.out.connect(k).connect(c.destination); }
    return this.ctx.resume();
  }
  buffer(name) { this.bufs ??= {}; if (!this.bufs[name]) { const r = this.raw[name], b = this.ctx.createBuffer(r.ch.length, r.n, SR); r.ch.forEach((c, i) => b.copyToChannel(c, i)); this.bufs[name] = b; } return this.bufs[name]; }
  start({ skip = 0, rate = 1, wait = false, band = [] } = {}) {   // skip: begin in the middle; rate: how fast; wait: only the background; band: parts that play along
    this.halt(); const c = this.ctx; this.rate = rate; this.t0 = c.currentTime + 0.25 - skip / rate; this.off = null; this.end = 0; this.live = []; this.g = {};
    const loop = (n, at, vol, muffled) => { const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(); s.buffer = this.buffer(n); s.loop = true; f.type = 'lowpass'; f.Q.value = 0.4; f.frequency.value = muffled ? 260 : 19000; g.gain.value = vol * LEVEL[n]; s.connect(f).connect(g).connect(this.out); s.playbackRate.value = this.rate; s.start(Math.max(at, c.currentTime), Math.max(0, c.currentTime - at) * this.rate % 8); this.live.push(s); return { g: g.gain, f: f.frequency, n }; };
    this.eq = null; this.loop = loop; for (const n of ['tick', 'pad', 'drums', 'bass', 'lead', 'xArp']) this.g[n] = loop(n, this.t0, n === 'tick' ? (wait ? 0 : 1) : n === 'pad' ? 0.8 : 0, true); for (const k of band) this.layer(k, 1); this.g.tick.f.value = 19000; this.g.pad.f.value = 1400;
  }
  // A finished song. It cannot be taken apart, so a missed move turns down the part of the sound where its instrument lives.
  song(buffer, from) {
    this.halt(); const c = this.ctx; this.rate = 1; this.g = {}; this.live = []; this.end = 0; this.off = null; this.t0 = c.currentTime + 0.2 - from; const s = c.createBufferSource(); s.buffer = buffer; s.start(Math.max(c.currentTime, this.t0), Math.max(0, c.currentTime - this.t0)); this.live.push(s);
    const f = (type, frequency, Q = 0.6) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = frequency; b.Q.value = Q; b.gain.value = 0; return b; }; this.eq = { flip: f('lowshelf', 130), steer: f('peaking', 230), hold: f('peaking', 480), wind: f('peaking', 1300, 0.5), pull: f('peaking', 700, 0.3), pads: f('peaking', 3200), turn: f('highshelf', 5200) };
    let at = s; for (const b of Object.values(this.eq)) at = at.connect(b); const g = c.createGain(); g.gain.value = 1.25; at.connect(g).connect(this.out);
  }
  // For the piano: the song from here on, until it is braked like a record under a hand
  play(buffer, from) { this.halt(); const c = this.ctx, at = c.currentTime + 0.012, s = c.createBufferSource(), g = c.createGain(); this.eq = null; this.rate = 1; this.off = null; this.end = 0; s.buffer = buffer; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1.25, at + 0.006); s.connect(g).connect(this.out); s.start(at + Math.max(0, -from), Math.max(0, from)); this.t0 = at - from; this.live = [s]; this.one = { s, g }; }
  brake() { if (!this.one) return; const { s, g } = this.one, t = this.ctx.currentTime; s.playbackRate.setValueAtTime(1, t); s.playbackRate.linearRampToValueAtTime(0.25, t + 0.16); g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(1.25, t); g.gain.linearRampToValueAtTime(0, t + 0.17); s.stop(t + 0.18); this.one = null; }
  halt() { this.one = null; for (const s of this.live ?? []) try { s.stop(); } catch {} this.live = []; }
  turn(n, vol, open, slow = 0.02) { const p = this.g[n]; if (!p) return; const t = this.ctx.currentTime; p.g.setTargetAtTime(vol * LEVEL[n], t, slow); p.f.setTargetAtTime(open ? 19000 : 300, t, open ? 0.012 : 0.05); }
  // on: played well; otherwise the part is heard as if from the next room.
  layer(lane, on, drop) { if (this.eq) { this.eq[lane].gain.setTargetAtTime(on ? 0 : -15, this.ctx.currentTime, on ? 0.012 : 0.03); return; } if (this.end && this.ctx.currentTime > this.end - 0.25) return; this.turn((drop ? DROP : LOOP)[lane], on ? 1 : 0.5, on); }
  shot(n, vol = 1, at = 0, rate = 1) { if (!this.raw[n]) return; const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = this.buffer(n); s.playbackRate.value = rate; g.gain.value = vol * LEVEL[n]; s.connect(g).connect(this.out); s.start(at); this.live.push(s); if (this.live.length > 40) this.live = this.live.filter(x => x.loop || x === s || !x.over); s.onended = () => { s.over = true; }; return g.gain; }
  // The answer to a touch comes late over Bluetooth, so there it stays silent; the music itself never does.
  touch(n, vol, rate) { if (this.lag() < 0.09) this.shot(n, vol, 0, rate); }
  rise(drop, bars = 16) {   // the break: everything thins out while the noise climbs, and the big part is set to the exact moment
    const c = this.ctx, r = this.rate, at = this.t0 + drop / r, now = c.currentTime; this.shot('riser', 1, Math.max(now, at - 4 / r), r);
    for (const n of ['tick', 'pad', 'drums', 'bass', 'lead']) { const p = this.g[n]; p.g.cancelScheduledValues(now); p.g.setTargetAtTime(n === 'pad' ? 0.7 : n === 'lead' ? 0.6 : 0, now, n === 'lead' ? 1.2 : 0.25); p.f.setTargetAtTime(n === 'lead' ? 500 : 3000, now, 1); p.g.setTargetAtTime(0, at - 0.12, 0.02); }
    this.shot('impact', 1, at); for (const n of ['xDrums', 'xBass', 'xChords', 'xLead', 'xArp']) this.g[n] = this.loop(n, at, n === 'xArp' ? 0 : 1, false); this.g.xArp.g.setValueAtTime(LEVEL.xArp, at + 4 * BAR / r);
    this.end = at + bars * BAR / r;
    for (const n of ['xDrums', 'xBass', 'xChords', 'xLead', 'xArp']) this.g[n].g.setValueAtTime(0, this.end); this.shot('last', 1, this.end); this.shot('impact', 0.8, this.end);
  }
  lag() { const c = this.ctx; return c ? Math.min(0.5, c.outputLatency || c.baseLatency || 0) : 0; }
  // Time in the song that is heard at this moment of the page's clock. Smooth, because the sound card reports its clock in steps.
  time(ms = performance.now()) { const raw = this.ctx.currentTime - performance.now() / 1000; this.off = this.off === null || Math.abs(raw - this.off) > 0.06 ? raw : this.off + (raw - this.off) * 0.04; return (ms / 1000 + this.off - this.t0 - this.lag() - (this.shift || 0)) * this.rate; }
  // For the moves right after a jump
  async pause() { await this.ctx?.suspend(); } async go() { this.off = null; await this.ctx?.resume(); this.off = null; }
}
export { LANES };
