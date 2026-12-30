// The three things you move: a coin that flips, a ball in a tunnel, a thread that winds around pins.
import * as THREE from 'three'; import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { C, INK, mat, flat, shade } from './looks.js'; import { BEAT } from './song.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = x => (x = clamp(x, 0, 1), x * x * (3 - 2 * x)), O = new THREE.Object3D(), tint = (g, c) => { const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };
const gone = (m, i) => { O.position.set(0, -999, 0); O.scale.setScalar(0.0001); O.rotation.set(0, 0, 0); O.updateMatrix(); m.setMatrixAt(i, O.matrix); };
const inst = (geo, material, n) => { const m = new THREE.InstancedMesh(geo, material, n); m.frustumCulled = false; for (let i = 0; i < n; i++) gone(m, i); return m; };

export function coinGeometry() {   // brass with a raised edge; one side shows a loop, the other a red disc, so that every flip can be seen
  const g = [], add = (q, c, y = 0) => { q.translate(0, y, 0); g.push(tint(q, c)); }, brass = '#ffffff', red = '#d4452b', dark = '#8a6a3a';
  add(new THREE.CylinderGeometry(1, 1, 0.17, 44), brass); for (const y of [0.09, -0.09]) add(new THREE.TorusGeometry(0.93, 0.055, 8, 44).rotateX(Math.PI / 2), brass, y);
  add(new THREE.CylinderGeometry(0.7, 0.7, 0.03, 36), red, -0.095); add(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 24), brass, -0.1);
  add(new THREE.TorusGeometry(0.46, 0.09, 8, 36).rotateX(Math.PI / 2), dark, 0.09); add(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 20), dark, 0.08);
  return mergeGeometries(g);
}
const brassMat = () => mat('#5a3210', '#d99a35', '#ffe6a0', 0.75, { vertexColors: true });

export class Coin {
  constructor() {
    const g = this.group = new THREE.Group(), pad = this.pad = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.72, 0.6, 48), mat('#4a100a', '#a62f1b', '#d9583f')); pad.position.y = -0.42; g.add(pad);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 14, 32), flat('#8c2716')); base.position.y = -7.6; g.add(base);
    this.shadow = shade(2.9); this.shadow.rotation.x = -Math.PI / 2; this.shadow.position.y = -0.1; g.add(this.shadow);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.955, 1, 56), flat('#fff3de', { transparent: true, depthWrite: false })); this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = -0.06; g.add(this.ring);
    this.coin = new THREE.Mesh(coinGeometry(), brassMat()); g.add(this.coin); this.q = new THREE.Quaternion(); this.fly = null; this.t = 0; this.rattle = -9; this.dip = -9;
  }
  // from: moment of the flick. to: moment it comes down.
  flip(from, to, dir, clean) { const d = Math.max(0.12, to - from), y0 = this.coin.position.y; if (this.fly) this.q.copy(this.fly.end); const [x, y] = dir ?? [0, 1], axis = V(-y, 0, -x).normalize(), turns = Math.max(1, Math.round(d / 0.5)) * 2 - 1, start = this.q.clone(), a = turns * Math.PI, end = new THREE.Quaternion().setFromAxisAngle(axis, a).multiply(start); this.fly = { from, to: from + d, d, y0, axis, a, start, end, top: Math.min(3.1, 0.5 + 2.1 * d), side: clamp(x, -1, 1) * 0.25, clean }; this.dip = from; }
  update(t, next, live) {
    const c = this.coin, f = this.fly; this.t = t; this.gone = false;
    if (f) { const u = clamp((t - f.from) / f.d, 0, 1); c.position.y = f.y0 * (1 - u) + 4 * f.top * u * (1 - u); c.position.x = Math.sin(u * Math.PI) * f.side; c.quaternion.setFromAxisAngle(f.axis, f.a * u).multiply(f.start); if (u >= 1) { this.q.copy(f.end); this.fly = null; c.position.set(0, 0, 0); c.quaternion.copy(this.q); this.dip = t; this.landed = true; } }
    else { c.position.set(0, 0, 0); c.quaternion.copy(this.q); const r = t - this.rattle; if (r < 0.9 && r >= 0) { const a = 0.24 * (1 - r / 0.9), w = r * (26 + r * 30); O.rotation.set(Math.sin(w) * a, 0, Math.cos(w) * a); c.quaternion.premultiply(O.quaternion); c.position.y = a * 0.8; } }
    const p = t < this.dip ? 0 : Math.exp(-(t - this.dip) * 14); this.pad.position.y = -0.42 - 0.13 * p; const h = c.position.y; this.shadow.scale.setScalar(1 + h * 0.22); this.shadow.material.opacity = 0.6 / (1 + h * 0.9);
    const left = next ? next.t - t : 9; this.ring.visible = live && left < 0.75 && left > -0.1; if (this.ring.visible) { this.ring.scale.setScalar(1.12 + Math.max(0, left) * 2.1); this.ring.material.opacity = clamp((0.75 - left) * 3, 0, 1); }
  }
}

const R = 3, BALL = 0.56, SPEED = 15, GAP = 0.7;
export class Tunnel {
  constructor() {
    const g = this.group = new THREE.Group(), c = Object.assign(document.createElement('canvas'), { width: 256, height: 128 }), x = c.getContext('2d'); x.fillStyle = '#11666a'; x.fillRect(0, 0, 256, 128); x.fillStyle = '#0d565a'; for (let i = 0; i < 8; i += 2) x.fillRect(i * 32, 0, 32, 128); x.fillStyle = '#0a4548'; x.fillRect(0, 0, 256, 7); for (let i = 0; i < 8; i++) x.fillRect(i * 32 - 1, 0, 2, 128);
    const tex = this.tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(2, 13); tex.anisotropy = 4;
    this.tube = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 52, 40, 1, true).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide })); this.tube.position.z = -18; g.add(this.tube);
    this.lips = [8, -44].map(z => { const m = new THREE.Mesh(new THREE.TorusGeometry(R + 0.12, 0.3, 12, 56), mat('#2a1c08', '#c58a30', '#ffe6a0', 0.6)); m.position.z = z; g.add(m); return m; });
    const s = new THREE.Shape(), a = GAP - Math.PI / 2, b = 2 * Math.PI - GAP - Math.PI / 2; s.absarc(0, 0, R - 0.03, a, b, false); s.absarc(0, 0, 1.35, b, a, true); s.closePath();
    this.gates = inst(new THREE.ExtrudeGeometry(s, { depth: 0.35, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 1, curveSegments: 22 }), mat('#8d8d8d', '#e4e4e4', '#ffffff'), 14); for (let i = 0; i < 14; i++) this.gates.setColorAt(i, new THREE.Color('#fff')); g.add(this.gates);
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL, 28, 20), mat('#5a3210', '#d99a35', '#ffe6a0', 0.75)); g.add(this.ball); this.stripe = new THREE.Mesh(new THREE.TorusGeometry(BALL, 0.05, 6, 32), flat('#7a4a18')); this.ball.add(this.stripe);
    this.shadow = shade(1.7, 2.1, 0.55); g.add(this.shadow); this.a = 0; this.hit = -9; this.colours = { next: new THREE.Color('#fff1d6'), far: new THREE.Color('#2f9092'), bad: new THREE.Color('#d4452b') };
  }
  update(t, theta, notes, dt) {
    this.a += (theta - this.a) * (1 - Math.exp(-dt * 26)); const a = this.a; this.tex.offset.y = (t * SPEED / 4) % 1;
    const shake = Math.exp(-(t - this.hit) * 7) * (t >= this.hit ? 1 : 0), r = R - BALL - shake * 0.5 * Math.abs(Math.sin((t - this.hit) * 18)); this.ball.position.set(Math.sin(a) * r, -Math.cos(a) * r, 0); this.ball.rotation.x = -(t * SPEED / BALL) % 6.283; this.ball.rotation.y = 0;
    this.shadow.position.set(Math.sin(a) * (R - 0.05), -Math.cos(a) * (R - 0.05), 0.1); this.shadow.quaternion.setFromUnitVectors(V(0, 0, 1), V(-Math.sin(a), Math.cos(a), 0)); this.shake = shake;
    let i = 0, first = true; for (const n of notes) { const z = (t - n.t) * SPEED; if (z > 7 || i > 13) continue; if (z < -46) break; const bad = n.done === 'miss', k = bad ? (t - n.t) : 0; O.position.set(0, -k * k * 12, z); O.rotation.set(k * 5, 0, n.gap + k * 3); O.scale.setScalar(1); O.updateMatrix(); this.gates.setMatrixAt(i, O.matrix); const next = first && !n.done; if (next) first = false; this.gates.setColorAt(i, bad ? this.colours.bad : next || n.done ? this.colours.next : this.colours.far); i++; }
    for (; i < 14; i++) gone(this.gates, i); this.gates.instanceMatrix.needsUpdate = true; this.gates.instanceColor.needsUpdate = true;
  }
}

const PINS = 28;
export class Pins {
  constructor() {
    const g = this.group = new THREE.Group(); this.board = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), flat(C.wind)); this.board.position.z = -0.02; g.add(this.board);
    const pin = mergeGeometries([new THREE.CylinderGeometry(0.075, 0.095, 0.62, 14).rotateX(Math.PI / 2).translate(0, 0, 0.31), new THREE.SphereGeometry(0.17, 16, 12).translate(0, 0, 0.66)]);
    this.pins = inst(pin, mat('#050403', '#2b2722', '#8d8577', 0.3), PINS); this.dots = inst(new THREE.CircleGeometry(0.2, 20), flat('#b9a883'), PINS); this.shades = inst(new THREE.PlaneGeometry(0.95, 0.28).translate(0.42, 0, 0), shade(1, 1, 0.3).material, PINS);
    const box = new THREE.CylinderGeometry(1, 1, 1, 8).rotateX(Math.PI / 2).translate(0, 0, 0.5); this.thread = inst(box, mat('#6d170b', '#d4452b', '#ff9b7e'), PINS); this.guide = inst(new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0), flat('#cbbb96'), PINS); this.drops = inst(new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0), flat('#000', { transparent: true, opacity: 0.13, depthWrite: false }), PINS);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), flat('#d4452b', { transparent: true, depthTest: false })); this.next = new THREE.Mesh(new THREE.CircleGeometry(0.4, 32), flat('#d4452b')); this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.27, 24, 16), mat('#5a3210', '#d99a35', '#ffe6a0', 0.75));
    g.add(this.guide, this.dots, this.shades, this.drops, this.pins, this.thread, this.next, this.ring, this.ball); this.half = [2, 3]; this.pop = new Map(); this.finger = null; this.home = V(0, 0, 0.7);
  }
  place(n) { return V(n.x * this.half[0], n.y * this.half[1], 0.62); }
  update(t, notes, live, dt, floating) {
    this.board.visible = this.guide.visible = !floating; this.guide.visible = true; this.shades.visible = this.drops.visible = !floating;
    // Pins of the figure being made, and of the next one once this one is nearly full.
    let now = null; for (const n of notes) { if (!n.done || n.done === 'miss' && t < n.t + 0.2 || n.t > t - 0.45) { now = n.figure; break; } } const show = []; for (const n of notes) if (n.figure === now || (n.t > t && n.t < t + 1.1)) show.push(n);
    let p = 0, s = 0, d = 0, prev = null, next = null, lastHit = null; const seg = (m, i, a, b, w, z) => { const dx = b.x - a.x, dy = b.y - a.y; O.position.set(a.x, a.y, z); O.rotation.set(0, 0, Math.atan2(dy, dx)); O.scale.set(Math.hypot(dx, dy), w, 1); O.updateMatrix(); m.setMatrixAt(i, O.matrix); };
    const cord = (i, a, b, w) => { O.position.copy(a); O.scale.set(w, w, a.distanceTo(b)); O.up.set(0, 0, 1); O.lookAt(b); O.updateMatrix(); this.thread.setMatrixAt(i, O.matrix); O.up.set(0, 1, 0); };
    for (const n of show.slice(0, PINS)) {
      const at = this.place(n), age = clamp((t - (n.t - 2.2)) * 5, 0, 1), grow = age * age * (3 - 2 * age), hit = n.done && n.done !== 'miss', kick = hit ? Math.exp(-Math.max(0, t - n.t) * 9) : 0, sink = n.done === 'miss' ? 0.35 : 1;
      O.rotation.set(0, 0, 0); O.position.set(at.x, at.y, 0); O.scale.set((1 + kick * 0.6) * grow + 0.001, (1 + kick * 0.6) * grow + 0.001, Math.max(0.01, grow * sink)); O.updateMatrix(); this.pins.setMatrixAt(p, O.matrix); O.scale.setScalar(grow + 0.001); O.position.z = 0.012; O.updateMatrix(); this.dots.setMatrixAt(p, O.matrix); O.rotation.z = -0.7; O.position.z = 0.016; O.updateMatrix(); this.shades.setMatrixAt(p, O.matrix); p++;
      if (prev && prev.figure === n.figure) { const a = this.place(prev), w = grow; if (hit && prev.done && prev.done !== 'miss') { cord(s, a.setZ(0.42), V(at.x, at.y, 0.42), 0.05 + kick * 0.05); seg(this.drops, s, V(a.x + 0.16, a.y - 0.14, 0), V(at.x + 0.16, at.y - 0.14, 0), 0.12, 0.02); s++; } else if (!hit) seg(this.guide, d++, a, V(a.x + (at.x - a.x) * w, a.y + (at.y - a.y) * w, 0), 0.06, 0.008); }
      if (hit) lastHit = n; if (!n.done && !next) next = n; prev = n;
    }
    const goal = this.finger ?? this.home; if (lastHit && (!next || next.figure === lastHit.figure) && live) { cord(s, this.place(lastHit).setZ(0.42), V(goal.x, goal.y, 0.5), 0.05); s++; }
    for (; p < PINS; p++) for (const m of [this.pins, this.dots, this.shades]) gone(m, p); for (let i = s; i < PINS; i++) { gone(this.thread, i); gone(this.drops, i); } for (; d < PINS; d++) gone(this.guide, d);
    for (const m of [this.pins, this.dots, this.shades, this.thread, this.guide, this.drops]) m.instanceMatrix.needsUpdate = true;
    if (this.finger) this.home.copy(this.finger); else if (lastHit) this.home.lerp(this.place(lastHit), 1 - Math.exp(-dt * 12)); else if (next) { const q = this.place(next); this.home.set(q.x, q.y - 0.75, 0.7); } this.ball.position.set(goal.x, goal.y, 0.72);
    const left = next ? next.t - t : 9; this.next.visible = left < 1.3; this.ring.visible = live && left < 0.75; if (next) { const at = this.place(next); this.next.position.set(at.x, at.y, 0.014); this.ring.position.set(at.x, at.y, 0.75); this.ring.scale.setScalar(0.42 + Math.max(0, left) * 1.35); this.ring.material.opacity = clamp((0.75 - left) * 3, 0, 1); }
  }
}

// Big wheels and beams beside the road, seen only when all the panes have become one machine.
export class Works {
  constructor() {
    const g = this.group = new THREE.Group(), s = new THREE.Shape(), n = 16; for (let i = 0; i <= n * 4; i++) { const a = i / (n * 4) * Math.PI * 2, r = i % 4 < 2 ? 1 : 0.84; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } const hole = new THREE.Path(); hole.absarc(0, 0, 0.5, 0, Math.PI * 2, true); s.holes.push(hole);
    this.wheels = inst(mergeGeometries([new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: false }), ...[0, 1, 2].map(i => new THREE.BoxGeometry(1.1, 0.09, 0.08).rotateZ(i * Math.PI / 3).translate(0, 0, 0.07).toNonIndexed())]), mat('#3a332a', '#d8c9a8', '#fffaf0'), 16);
    this.list = [[-6.5, 3, -9, 3.4], [7, -1.5, -14, 4], [-7.5, -3, -22, 3], [7.5, 5, -30, 4.4], [-8, 4, -40, 4.6], [8, -3, -50, 4], [-7, -4, -60, 3.6], [6.5, 6, -70, 3.4], [-6.5, 5.5, -81, 3], [6.8, -3.5, -84, 3.2]]; g.add(this.wheels);
    const beams = inst(new THREE.BoxGeometry(0.5, 60, 0.5), flat('#15130f'), 10); this.beams = beams; g.add(beams);
  }
  update(t, base, L) { let i = 0; const beat = t / BEAT, turn = (Math.floor(beat) + smooth((beat % 1) * 3)) * Math.PI / 16; for (const k of [0, 1]) for (const [j, [x, y, z, r]] of this.list.entries()) { if (i > 15) break; O.position.set(x, y, base - k * L + z); O.rotation.set(0, x < 0 ? 0.5 : -0.5, (j % 2 ? -1 : 1) * turn * 4 / r); O.scale.set(r, r, 2.5); O.updateMatrix(); this.wheels.setMatrixAt(i, O.matrix); if (i < 10) { O.rotation.set(0, 0, 0); O.scale.setScalar(1); O.position.z -= 0.6; O.updateMatrix(); this.beams.setMatrixAt(i, O.matrix); } i++; } this.wheels.instanceMatrix.needsUpdate = this.beams.instanceMatrix.needsUpdate = true; }
}
export { INK, V, clamp, smooth, SPEED };
