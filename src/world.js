// One canvas for everything. Each pane is a piece of it with a camera of its own; in the drop one camera flies through all three toys.
import * as THREE from 'three'; import { Coin, Tunnel, Pins, Works, coinGeometry, V, clamp, smooth } from './toys.js'; import { Sling, Dial, Press, Pads } from './toys2.js'; import { C, INK, mat } from './looks.js'; import { BEAT, LANES } from './song.js';
const TZ = -16, TY = 1.6, BZ = -76, L = 92, mix = (a, b, u) => a + (b - a) * u, ease = (p, a, b) => smooth((p - a) / (b - a));
export class World {
  constructor(canvas) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false }); this.r.autoClear = false; this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = true;
    this.coin = new Coin(); this.tunnel = new Tunnel(); this.pins = new Pins(); this.works = new Works(); this.toy = { flip: this.coin, steer: this.tunnel, wind: this.pins, pull: (this.sling = new Sling()), turn: (this.dial = new Dial()), hold: (this.press = new Press()), pads: (this.padset = new Pads()) }; this.far = null; this.scene.add(this.sling.group, this.dial.group, this.press.group, this.padset.group, this.coin.group, this.tunnel.group, this.pins.group, this.works.group);
    this.tc = new THREE.Mesh(this.coin.coin.geometry, this.coin.coin.material); this.tb = new THREE.Mesh(this.tunnel.ball.geometry, this.tunnel.ball.material); this.scene.add(this.tc, this.tb);
    this.cams = Object.fromEntries([...LANES, 'all'].map(k => [k, new THREE.PerspectiveCamera(50, 1, 0.1, 160)])); this.look = Object.fromEntries([...LANES, 'all'].map(k => [k, V(0, 0, 0)]));
    this.rects = {}; this.col = Object.fromEntries(LANES.map(k => [k, new THREE.Color(C[k])])); this.fog = new THREE.Fog(C.steer, 8, 48); this.scene.fog = this.fog; this.ratio = Math.min(2, devicePixelRatio || 1); this.slow = []; this.frames = []; this.resize();
  }
  resize(top = this.top ?? 0) { this.top = top; this.w = innerWidth; this.h = innerHeight; this.r.setPixelRatio(this.ratio); this.r.setSize(this.w, this.h, false); }
  // How sharp the picture is follows how fast the phone is.
  pace(ms) { if (ms > 250) return; this.frames.push(ms); this.slow.push(ms); if (this.slow.length < 50) return; const a = this.slow.sort((x, y) => x - y)[25]; this.slow = []; if (a > 19.5 && this.ratio > 1) { this.ratio = Math.max(1, this.ratio * 0.8); this.resize(); } }

  aimed(e, t) {   // where every pane should be now
    const full = this.w > this.h * 0.72 ? this.h * 0.62 : this.w, x0 = (this.w - full) / 2, g = 8, area = { x: x0 + g, y: this.top, w: full - 2 * g, h: this.h - this.top - g }, out = {};
    if (e.phase === 'drop' || e.phase === 'end') { const y = e.plan ? this.top : 0; return { all: { x: x0, y, w: full, h: this.h - y } }; }
    const rest = LANES.filter(k => ['locked', 'wobble'].includes(e.lanes[k].state)), three = e.phase === 'break' ? LANES : [...rest].sort((a, b) => (e.lanes[b].state === 'wobble') - (e.lanes[a].state === 'wobble') || (e.lanes[b].since ?? 0) - (e.lanes[a].since ?? 0)), locked = rest.filter(k => three.indexOf(k) < 3), live = ['steer', 'pull', 'hold', 'wind', 'flip', 'turn', 'pads'].filter(k => ['play', 'demo'].includes(e.lanes[k].state));
    if (!live.length) { const u = e.drop ? clamp(1 - (e.drop - t) / 4, 0, 1) : 0, gap = g + u * u * 16, h = (area.h - (locked.length - 1) * gap) / locked.length; locked.forEach((k, i) => { const s = u * u * 7, q = t * 40 + i * 2; out[k] = { x: area.x + u * u * 14 + Math.sin(q) * s, y: area.y + i * (h + gap) + Math.cos(q * 1.3) * s, w: area.w - u * u * 28, h }; }); return out; }
    const sh = locked.length ? Math.min(area.h * 0.21, 170) : 0; let x = area.x; const weight = locked.map(k => e.lanes[k].state === 'wobble' ? 1.5 : 1), sum = weight.reduce((a, b) => a + b, 0);
    locked.forEach((k, i) => { const w = (area.w - g * (locked.length - 1)) * weight[i] / sum; out[k] = { x, y: area.y, w, h: sh }; x += w + g; });
    const y = area.y + (sh ? sh + g : 0), w = (area.w - g * (live.length - 1)) / live.length; live.forEach((k, i) => { out[k] = { x: area.x + i * (w + g), y, w, h: area.h - (y - area.y) }; }); return out;
  }
  layout(e, t, dt) {
    const aim = this.aimed(e, t), k = 1 - Math.exp(-dt * (e.phase === 'break' ? 22 : 11)); for (const n of Object.keys(this.rects)) if (!aim[n]) delete this.rects[n];
    for (const [n, a] of Object.entries(aim)) { const r = this.rects[n] ??= n === 'all' ? { x: this.w * 0.2, y: this.h * 0.25, w: this.w * 0.6, h: this.h * 0.5 } : Object.keys(this.rects).length ? { ...a, y: a.y + a.h, h: 2 } : { ...a }; for (const q of ['x', 'y', 'w', 'h']) r[q] = Math.abs(a[q] - r[q]) < 0.3 ? a[q] : mix(r[q], a[q], k); }
  }
  still(e) { this.rects = {}; this.layout(e, 0, 1); }

  // Place of a camera for one toy, seen in a pane of this shape. o = where the toy stands.
  pose(k, asp, z = 0, y = 0) {
    if (k === 'flip') { const d = 8; return { p: V(0, 3.2, 7.4), l: V(0, 0.95, 0), f: 2 * Math.atan(Math.max(2.35, 2 / asp) / d), z, y }; }
    if (k === 'steer') { const d = clamp(mix(11.5, 6.2, (asp - 0.36) / 0.26), 6.2, 11.5), a = this.tunnel.a; return { p: V(Math.sin(a) * 0.35, -0.1, d), l: V(-Math.sin(a) * 0.2, -0.5, -10), f: 2 * Math.atan(Math.max(2.45, 2.75 / asp) / d), z, y, roll: -a * 0.07, shake: this.tunnel.shake }; }
    if (k === 'pull') return { p: V(0, 1.7, 8.8), l: V(0, 0.15, -2), f: 2 * Math.atan(Math.max(2.6, 2.05 / asp) / 9), z, y };
    if (k === 'turn') return { p: V(0, 0.6, 9), l: V(0, asp > 1 ? 0 : -0.35, 0), f: 2 * Math.atan(Math.max(asp > 1 ? 2.3 : 3.7, 2.4 / asp) / 9), z, y };
    if (k === 'hold') return { p: V(0, 2.6, 9.4), l: V(0, 1.05, 0), f: 2 * Math.atan(Math.max(3.7, 2.2 / asp) / 9.4), z, y };
    if (k === 'pads') return { p: V(0, -1.6, 9), l: V(0, 0, 0), f: 2 * Math.atan(Math.max(2.5, 2.55 / asp) / 9), z, y };
    const H = asp > 1 ? 2.3 : 4; return { p: V(0, -2.7, 8.2), l: V(0, -0.12, 0), f: 2 * Math.atan(H / 8.6), z, y, H };
  }
  set(cam, a, asp, b, u = 0) {
    const p = a.p.clone().add(V(0, a.y, a.z)), l = a.l.clone().add(V(0, a.y, a.z)); let f = a.f, roll = a.roll || 0; if (b && u > 0) { p.lerp(b.p.clone().add(V(0, b.y, b.z)), u); l.lerp(b.l.clone().add(V(0, b.y, b.z)), u); f = mix(f, b.f, u); roll = mix(roll, b.roll || 0, u); }
    const s = a.shake || 0; if (s > 0.02) p.x += Math.sin(performance.now() / 14) * s * 0.18; cam.position.copy(p); cam.up.set(Math.sin(roll), Math.cos(roll), 0); cam.lookAt(l); cam.fov = f * 57.2958; cam.aspect = asp; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  on(v, e, t) {   // what the rules say happened
    if (v.type === 'hit' && v.lane === 'flip') {
      const n = v.note, ns = e.lanes.flip.notes, next = ns.find(q => q.t > n.t + 0.01), far = !next || next.round !== n.round;
      if (n.final) { this.coin.flip(t, n.t + 3, n.dir, true); this.coin.fly.top = 7; } else if (n.drop && far) this.launch = { t }; else this.coin.flip(Math.min(t, n.t + 0.12), !next || next.t - n.t > 2.1 ? n.t + BEAT : next.t, n.dir, v.grade !== 'good');
    }
    if (v.type === 'miss' && v.lane === 'flip') this.coin.rattle = t; if (v.type === 'miss' && v.lane === 'steer') this.tunnel.hit = t;
    if (v.type === 'hit') { if (v.lane === 'pull') { this.sling.shoot(t); this.sling.far = 1; } if (v.lane === 'turn') this.dial.click(t, v.note.dir); if (v.lane === 'pads') this.padset.hit(t, v.note.pad); if (v.lane === 'hold' && v.note.tail) this.press.pop = t; }
    if (v.type === 'drop') { this.coin.fly = null; this.coin.flip(t, e.drop + BEAT, [0, 1], true); this.coin.fly.top = 3; }
  }
  update(t, e, dt, theta, finger) {
    const { flip, steer, wind } = e.lanes, drop = e.phase === 'drop' || e.phase === 'end', next = flip.notes.find(n => !n.done && n.t > t - 0.12);
    if (flip.state === 'wobble' && t - this.coin.rattle > 0.5) this.coin.rattle = t; this.coin.update(t, next, flip.state !== 'locked');
    this.tunnel.update(t, steer.state === 'play' ? theta : e.own(t), steer.notes, dt);
    const R = this.rects, L = e.lanes, coming = k => L[k].notes.find(n => !n.done && n.t > t - 0.17 && !n.tail), plays = k => L[k].state === 'play';
    if (R.pull) this.sling.update(t, coming('pull'), plays('pull'), plays('pull') ? this.far ?? 0 : null, dt); if (R.turn) this.dial.update(t, coming('turn'), plays('turn'), dt); if (R.pads) { const n = coming('pads'), ns = L.pads.notes; this.padset.update(t, n, n && ns[ns.indexOf(n) + 1], plays('pads')); }
    if (R.hold) { const ns = L.hold.notes, i = ns.findIndex(n => n.tail && !n.done), a = i > 0 ? ns[i - 1] : null, now = a && a.done && a.done !== 'miss' && a.t <= t + 0.2 ? a : null; this.press.update(t, coming('hold'), now && (e.holding || !plays('hold')) ? { t: now.t, end: ns[i].t } : null, plays('hold'), e.holding, dt); }
    const auto = wind.state !== 'play'; if (auto) { const ns = wind.notes; let a = null, b = null; for (const n of ns) { if (n.t <= t) a = n; else { b = n; break; } } if (a && b) { const u = smooth((t - a.t) / (b.t - a.t)); this.pins.finger = this.pins.place(a).lerp(this.pins.place(b), u); } } else this.pins.finger = finger;
    if (this.rects.wind || drop) { const r = drop ? this.rects.all : this.rects.wind, asp = r.w / r.h, H = asp > 1 ? 2.3 : 4; this.pins.half = [Math.min(H * asp * (asp > 1 ? 0.8 : 0.74), 3.2), H * (drop ? 0.55 : 0.64)]; }
    this.pins.update(t, wind.notes, !auto, dt, drop); if (drop) this.journey(t, e);
    else { for (const k of LANES) this.toy[k].group.position.set(0, 0, 0); this.tc.visible = this.tb.visible = false; this.coin.coin.visible = this.tunnel.ball.visible = this.pins.ball.visible = true; }
  }
  journey(t, e) {   // four rounds along one road; every round the toys are set up again further on
    const beats = e.beats(t), n = clamp(Math.floor(beats / 16), 0, e.rounds), p = beats - n * 16, asp = this.rects.all ? this.rects.all.w / this.rects.all.h : 0.5, z = -n * L, last = n === e.rounds;
    const away = 1 - ease(p, 13.3, 15.2);   // the next pieces slide into place as this one ends
    this.coin.group.position.set(0, p > 10 ? -24 * away : 0, p > 10 ? z - L : z); this.tunnel.group.position.set(0, TY + (p > 9.2 ? 34 * away : 0), (p > 9.2 ? z - L : z) + TZ); this.dark = !last && p > 8.1 && p < 14.9; this.pins.group.position.set(0, 0, z + BZ);
    const between = p > 9.2 && p < 13.3; this.coin.group.visible = !between; this.tunnel.group.visible = !last && !between && !(n === e.rounds - 1 && p > 9.2); this.pins.group.visible = !last && p > 4; const c = this.cams.all, A = this.pose('flip', asp, z), B = this.pose('steer', asp, z + TZ, TY), P = this.pose('wind', asp, z + BZ), D = this.pose('flip', asp, z - L);
    let u, from, to; if (last) { this.set(c, A, asp); const w = smooth(p / 3) * (1 - smooth((p - 4.4) / 1.6)); c.position.y += w * 1.2; c.lookAt(0, 0.95 + w * 3.2, z); c.updateMatrixWorld(); from = to = 'flip'; u = 0; }
    else if (p < 7) { u = ease(p, 3.05, 4.4); this.set(c, A, asp, B, u); from = 'flip'; to = 'steer'; } else if (p < 14) { u = ease(p, 7.2, 8.6); this.set(c, B, asp, P, u); from = 'steer'; to = 'wind'; } else { u = ease(p, 14.15, 15.6); this.set(c, P, asp, D, u); from = 'wind'; to = 'flip'; }
    this.bg = this.col[from].clone().lerp(this.col[to], u);
    const tc = this.tc, tb = this.tb, ball = this.tunnel.ball.position.clone().add(this.tunnel.group.position); if (p > 9.2) ball.z += L; const pin = this.pins.ball.position.clone().add(this.pins.group.position), home = V(0, 0, z), then = V(0, 0, z - L); tc.visible = tb.visible = false; const go = this.launch && e.beats(this.launch.t) > n * 16 + 2.6 ? e.beats(this.launch.t) - n * 16 : 3.1;
    this.coin.coin.visible = this.coin.shadow.visible = last || p < go; this.tunnel.ball.visible = this.tunnel.shadow.visible = p > 4.3 && p < 7.25; this.pins.ball.visible = p >= 8.6 && p < 14.2;
    const fly = (m, a, b, w, up, s0, s1) => { m.visible = true; m.position.lerpVectors(a, b, w); m.position.y += 4 * up * w * (1 - w); m.scale.setScalar(mix(s0, s1, w)); m.rotation.set(-w * 18, 0, w * 3); };
    if (!last) { if (p >= go && p <= 4.3) { const w = (p - go) / (4.3 - go); w < 0.72 ? fly(tc, home, ball, w, 1.9, 1, 0.5) : fly(tb, home, ball, w, 1.9, 1, 1); } else if (p >= 7.25 && p < 8.6) fly(tb, ball, pin, ease(p, 7.05, 8.6) * 0.98, 0, 1, 0.5); else if (p >= 14.2) { const w = (p - 14.2) / 1.8; if (w < 0.3) fly(tb, pin, then, w, 3, 0.5, 1); else { fly(tc, pin, then, w, 3, 0.4, 1); tc.rotation.set((1 - w) * 13, 0, (1 - w) * 2); } } }
    this.works.update(t, z, L); this.scene.updateMatrixWorld();
  }
  finger(k, x, y) {   // a spot on the glass, on the board of pins
    const r = this.rects[k]; if (!r) return null; const c = this.cams[k], q = V((x - r.x) / r.w * 2 - 1, 1 - (y - r.y) / r.h * 2, 0.5).unproject(c), d = q.sub(c.position), o = this.pins.group.position, s = (o.z + 0.5 - c.position.z) / d.z; return V(c.position.x + d.x * s - o.x, c.position.y + d.y * s - o.y, 0.5);
  }
  spot(k, n) { const r = this.rects[k]; if (!r) return null; const q = this.pins.place(n).setZ(0.5).add(this.pins.group.position).project(this.cams[k]); return { x: r.x + (q.x + 1) / 2 * r.w, y: r.y + (1 - q.y) / 2 * r.h }; }

  pad(k, x, y) { const r = this.rects[k]; if (!r) return -1; const c = this.cams[k], at = i => { const q = this.padset.spot(i).clone().project(c); return Math.hypot(r.x + (q.x + 1) / 2 * r.w - x, r.y + (1 - q.y) / 2 * r.h - y); }; return [0, 1, 2, 3].reduce((a, b) => at(b) < at(a) ? b : a); }
  padSpot(i) { const r = this.rects.pads, q = this.padset.spot(i).clone().project(this.cams.pads); return { x: r.x + (q.x + 1) / 2 * r.w, y: r.y + (1 - q.y) / 2 * r.h }; }
  box(x, y, w, h, color) { if (w <= 0 || h <= 0) return; this.r.setScissor(x, this.h - y - h, w, h); this.r.setClearColor(color); this.r.clear(true, false, false); }
  frame(r, share, color) { const w = 3, o = 5, x = r.x - o, y = r.y - o, W = r.w + 2 * o, H = r.h + 2 * o; let s = share * 2 * (W + H); const take = m => { const a = clamp(s, 0, m); s -= m; return a; }; let a = take(H); this.box(x, y + H - a, w, a, color); a = take(W); this.box(x, y, a, w, color); a = take(H); this.box(x + W - w, y, w, a, color); a = take(W); this.box(x + W - a, y + H - w, a, w, color); }
  draw(t, e) {
    const { r, scene } = this; r.info.autoReset = false; r.info.reset(); r.setScissorTest(false); r.setClearColor(INK); r.clear(); r.setScissorTest(true);
    for (const [k, q] of Object.entries(this.rects)) {
      if (q.w < 3 || q.h < 3) continue; const all = k === 'all';
      if (!all) { const l = e.lanes[k]; if (l.state === 'play') this.frame(q, l.grip, '#fff3de'); else if (l.state === 'locked') this.frame(q, 1, '#c58a30'); else if (l.state === 'wobble' && (t / BEAT) % 1 < 0.5) this.frame(q, 1, '#fff3de'); for (const n of LANES) this.toy[n].group.visible = n === k; this.works.group.visible = false; this.tc.visible = this.tb.visible = false; this.set(this.cams[k], this.pose(k, q.w / q.h), q.w / q.h); } else { this.works.group.visible = true; for (const n of LANES.slice(3)) this.toy[n].group.visible = false; }
      const c = all ? this.bg ?? this.col.flip : this.col[k]; this.fog.color.copy(c); if (all) { this.fog.near = 14; this.fog.far = 75; } else { this.fog.near = k === 'steer' ? 12 : 90; this.fog.far = k === 'steer' ? 56 : 200; }
      const x = q.x, y = this.h - q.y - q.h; r.setScissor(x, y, q.w, q.h); r.setViewport(x, y, q.w, q.h); r.setClearColor(c); r.clear(true, true, false); r.render(scene, this.cams[k]);
    }
  }
}
export { ease };
