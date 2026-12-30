// Four more things to move: a sling, a dial, a press and drum pads.
import * as THREE from 'three'; import { mat, flat, shade } from './looks.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = x => (x = clamp(x, 0, 1), x * x * (3 - 2 * x)), O = new THREE.Object3D(), RED = '#d4452b', CREAM = '#fff3de';
const add = (g, geo, m, x = 0, y = 0, z = 0) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); g.add(q); return q; };
const ringOf = (g, color) => { const r = add(g, new THREE.RingGeometry(0.92, 1, 48), flat(color, { transparent: true, depthTest: false })); r.renderOrder = 5; return r; };
// The closing ring, the same for every motion: it touches the goal at the moment to move.
const close = (r, left, size, live, wide = 1.7, soon = 0.75) => { r.visible = live && left < soon && left > -0.12; if (r.visible) { r.scale.setScalar(size + Math.max(0, left) * wide); r.material.opacity = clamp((soon - left) * 3, 0, 1); } };
const brass = () => mat('#5a3210', '#d99a35', '#ffe6a0', 0.75);

export class Sling {
  constructor() {
    const g = this.group = new THREE.Group(), post = new THREE.CylinderGeometry(0.13, 0.17, 3.4, 16), wood = mat('#8f8468', '#eadfc6', '#ffffff'); for (const x of [-1.55, 1.55]) { add(g, post, wood, x, -0.75, 0); add(g, new THREE.SphereGeometry(0.22, 16, 12), brass(), x, 1, 0); }
    this.gong = new THREE.Group(); this.gong.position.set(0, 3.1, -13); g.add(this.gong); add(this.gong, new THREE.CylinderGeometry(2.1, 2.1, 0.22, 44).rotateX(Math.PI / 2), brass(), 0, -1.9); add(this.gong, new THREE.TorusGeometry(1.45, 0.09, 8, 44), mat('#4a2a0c', '#a8701f', '#ffd98a', 0.5), 0, -1.9, 0.12); add(this.gong, new THREE.CylinderGeometry(0.5, 0.5, 0.3, 28).rotateX(Math.PI / 2), flat(RED), 0, -1.9, 0.02);
    const beam = mat('#0b1226', '#33457c', '#7086c4'); add(g, new THREE.BoxGeometry(5.6, 0.3, 0.3), beam, 0, 3.6, -13); for (const x of [-2.7, 2.7]) add(g, new THREE.BoxGeometry(0.3, 12, 0.3), beam, x, -2.3, -13);
    this.ball = add(g, new THREE.SphereGeometry(0.42, 26, 18), brass()); const cord = new THREE.CylinderGeometry(1, 1, 1, 8).rotateX(Math.PI / 2).translate(0, 0, 0.5); this.cords = [0, 1].map(() => add(g, cord, mat('#6d170b', RED, '#ff9b7e')));
    this.goal = add(g, new THREE.RingGeometry(0.44, 0.5, 40), flat(CREAM, { transparent: true, opacity: 0.55 })); this.ring = ringOf(g, CREAM); this.wave = add(g, new THREE.RingGeometry(0.93, 1, 48), flat(CREAM, { transparent: true })); this.back = V(0, -1.35, 1.5); this.goal.position.copy(this.back); this.hit = this.shot = -99; this.far = 0;
  }
  shoot(t) { this.shot = t; this.hit = t + 0.2; }
  update(t, n, live, far, dt) {   // n: the next move; far: how far the finger pulls, or null when the pane plays by itself
    const own = n ? smooth((t - n.from) / Math.max(0.2, (n.t - n.from) * 0.55)) : 0, want = far ?? own; this.far += (want - this.far) * (1 - Math.exp(-dt * (want < this.far ? 40 : 24))); const s = t - this.shot, b = this.ball, rest = V(0, 0.6, 0);
    if (s >= 0 && s < 0.2) { b.visible = true; b.position.lerpVectors(this.back, V(0, 1.2, -12.7), s / 0.2); b.scale.setScalar(1); } else { b.position.copy(rest).lerp(this.back, this.far); b.scale.setScalar(s >= 0.2 && s < 0.5 ? smooth((s - 0.25) / 0.2) + 0.001 : 1); }
    const hold = s >= 0 && s < 0.25 ? rest : b.position, spring = s >= 0 && s < 0.5 ? Math.sin(s * 60) * 0.25 * (1 - s * 2) : 0; this.cords.forEach((c, i) => { const p = V(i ? 1.55 : -1.55, 1, 0); c.position.copy(p); c.up.set(0, 0, 1); const q = hold.clone(); q.z -= spring; c.scale.set(0.055, 0.055, p.distanceTo(q)); c.lookAt(q); });
    const h = t - this.hit; this.gong.rotation.x = h > 0 && h < 3 ? -Math.sin(h * 11) * 0.5 * Math.exp(-h * 2.2) : 0; this.wave.visible = h > 0 && h < 0.5; if (this.wave.visible) { this.wave.position.set(0, 1.2, -12.4); this.wave.scale.setScalar(2.1 + h * 9); this.wave.material.opacity = 1 - h * 2; }
    const left = n ? n.t - t : 9; this.goal.visible = live && !!n && t > n.from - 0.4; this.ring.position.copy(this.back); close(this.ring, left, 0.52, live, 1.5, 1);
  }
}

export class Dial {
  constructor() {
    const g = this.group = new THREE.Group(), w = this.wheel = new THREE.Group(); w.rotation.x = 1.15; g.add(w); const spin = this.spin = new THREE.Group(); w.add(spin); add(spin, new THREE.CylinderGeometry(2, 2.12, 0.5, 56), mat('#050403', '#2b2722', '#8d8577', 0.3));
    const tick = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.05, 0.36), flat(CREAM), 24); for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, r = i % 4 ? 1.76 : 1.68; O.position.set(Math.sin(a) * r, 0.26, -Math.cos(a) * r); O.rotation.set(0, -a, 0); O.scale.set(i % 4 ? 1 : 1.8, 1, i % 4 ? 0.7 : 1.1); O.updateMatrix(); tick.setMatrixAt(i, O.matrix); } spin.add(tick);
    add(spin, new THREE.CylinderGeometry(0.85, 0.95, 0.55, 40), brass(), 0, 0.5); add(spin, new THREE.BoxGeometry(0.16, 0.1, 0.85), flat(RED), 0, 0.8, -0.45); const mark = new THREE.Shape(); mark.moveTo(-0.26, 0.5); mark.lineTo(0.26, 0.5); mark.lineTo(0, 0); mark.closePath(); this.mark = add(g, new THREE.ShapeGeometry(mark), flat(RED), 0, 2.15, 0.4);
    const s = new THREE.Shape(); [[-0.3, 0.16], [0.02, 0.16], [0.02, 0.4], [0.42, 0], [0.02, -0.4], [0.02, -0.16], [-0.3, -0.16]].forEach(([x, y], i) => s[i ? 'lineTo' : 'moveTo'](x, y)); s.closePath(); const arrow = new THREE.ShapeGeometry(s);
    this.sides = [-1, 1].map(d => { const disc = add(g, new THREE.CircleGeometry(0.62, 40), flat('#c98c22'), d * 1.15, -2.75, 0.2), a = add(g, arrow, flat('#15130f'), d * 1.15, -2.75, 0.24); a.scale.x = d; return { d, disc, a }; });
    this.ring = ringOf(g, '#15130f'); this.a = this.to = 0; this.hit = -9; this.red = new THREE.Color(RED); this.off = new THREE.Color('#c98c22'); this.ink = new THREE.Color('#15130f'); this.white = new THREE.Color(CREAM);
  }
  click(t, dir) { this.to += dir * 0.52; this.hit = t; }
  update(t, n, live, dt) { this.a += (this.to - this.a) * (1 - Math.exp(-dt * 30)); this.spin.rotation.y = -this.a; const k = Math.exp(-Math.max(0, t - this.hit) * 12) * (t >= this.hit ? 1 : 0); this.mark.position.y = 2.15 + k * 0.18; this.wheel.scale.setScalar(1 + k * 0.03);
    const left = n ? n.t - t : 9; for (const s of this.sides) { const on = live && n?.dir === s.d && left < 1; s.disc.material.color.copy(on ? this.red : this.off); s.a.material.color.copy(on ? this.white : this.ink); s.disc.visible = s.a.visible = live; } if (n) this.ring.position.set(n.dir * 1.15, -2.75, 0.3); close(this.ring, left, 0.66, live, 1.6); }
}

export class Press {
  constructor() {
    const g = this.group = new THREE.Group(); add(g, new THREE.CylinderGeometry(1.75, 1.95, 0.7, 48), mat('#1c0a16', '#6d2f53', '#b9688f'), 0, -1.75, 0.6); this.button = add(g, new THREE.CylinderGeometry(1.15, 1.2, 0.7, 44), brass(), 0, -1.1, 0.6); this.top = add(g, new THREE.CylinderGeometry(0.8, 0.8, 0.06, 40), flat(RED), 0, -0.73, 0.6);
    const z = -1.6; this.z = z; add(g, new THREE.CylinderGeometry(0.72, 0.72, 5, 32, 1, true), new THREE.MeshBasicMaterial({ color: '#8b4a6c', transparent: true, opacity: 0.45, side: THREE.BackSide }), 0, 1.5, z); this.fill = add(g, new THREE.CylinderGeometry(0.62, 0.62, 1, 32).translate(0, 0.5, 0), mat('#8f8468', '#f3e6cb', '#ffffff'), 0, -1, z);
    for (const y of [-1, 4]) add(g, new THREE.TorusGeometry(0.76, 0.11, 10, 40).rotateX(Math.PI / 2), brass(), 0, y, z); this.lid = add(g, new THREE.CylinderGeometry(0.66, 0.66, 0.28, 32), mat('#6d170b', RED, '#ff9b7e'), 0, 4.1, z); this.lift = add(g, new THREE.SphereGeometry(0.4, 24, 16), brass(), 0, -0.6, z);
    this.shadow = shade(4.6, 4.6, 0.4); this.shadow.rotation.x = -Math.PI / 2; this.shadow.position.set(0, -2.09, 0.6); g.add(this.shadow); this.ring = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 56), flat(CREAM, { transparent: true, depthTest: false })); this.ring.rotation.x = -Math.PI / 2; this.ring.position.set(0, -0.68, 0.6); this.ring.renderOrder = 5; g.add(this.ring); this.down = 0; this.level = 0; this.pop = -9;
  }
  update(t, n, now, live, held, dt) {   // now: the long sound being held, or null
    const down = live ? held : !!now; this.down += ((down ? 1 : 0) - this.down) * (1 - Math.exp(-dt * 30)); this.button.position.y = -1.1 - this.down * 0.32; this.top.position.y = -0.73 - this.down * 0.32;
    const want = now ? clamp((t - now.t) / (now.end - now.t), 0, 1) : 0; this.level = now ? want : this.level * Math.exp(-dt * 7); this.fill.scale.y = 0.02 + this.level * 4.75; this.lift.position.y = -0.62 + this.level * 4.35; const p = t - this.pop; this.lid.position.y = 4.1 + (p >= 0 && p < 0.7 ? 4 * 1.5 * (p / 0.7) * (1 - p / 0.7) : 0); this.lid.rotation.z = p >= 0 && p < 0.7 ? p / 0.7 * Math.PI * 2 : 0;
    const left = n ? n.t - t : 9; close(this.ring, left, 1.24, live, 1.6);
  }
}

export class Pads {
  constructor() {
    const g = this.group = new THREE.Group(), w = this.box = new THREE.Group(); w.rotation.x = -0.42; g.add(w); add(w, new THREE.BoxGeometry(4.5, 4.5, 0.5), mat('#1d2b26', '#47635a', '#8fb0a4'), 0, 0, -0.4); this.off = new THREE.Color('#2a3b35'); this.on = new THREE.Color(RED); this.soon = new THREE.Color('#e0a63f'); this.pads = [0, 1, 2, 3].map(i => { const p = new THREE.Group(); p.position.set(i % 2 ? 1.05 : -1.05, i > 1 ? 1.05 : -1.05, 0); w.add(p); const body = add(p, new THREE.BoxGeometry(1.86, 1.86, 0.55), mat('#111a17', '#33473f', '#7d998e'), 0, 0, 0.1), face = add(p, new THREE.PlaneGeometry(1.6, 1.6), flat('#2a3b35'), 0, 0, 0.385); return { p, body, face, hit: -9 }; });
    this.ring = ringOf(w, '#15130f'); this.at = V(0, 0, 0);
  }
  hit(t, i) { this.pads[i].hit = t; }
  spot(i) { return this.pads[i].p.getWorldPosition(this.at); }
  update(t, n, then, live) { for (const [i, q] of this.pads.entries()) { const s = t - q.hit, k = s >= 0 ? Math.exp(-s * 11) : 0; q.p.position.z = -0.3 * k; const c = q.face.material.color; if (k > 0.05) c.copy(this.off).lerp(this.white ??= new THREE.Color(CREAM), k); else if (live && n && n.pad === i && n.t - t < 0.9) c.copy(this.on); else if (live && then && then.pad === i && then.t - t < 1.1) c.copy(this.soon); else c.copy(this.off); }
    const left = n ? n.t - t : 9; if (n) this.ring.position.set(n.pad % 2 ? 1.05 : -1.05, n.pad > 1 ? 1.05 : -1.05, 0.45); close(this.ring, left, 0.62, live, 1.5, 0.6); }
}
