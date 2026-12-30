// Colours and materials. Light is painted into small pictures (matcaps), so phones do not have to work it out.
import * as THREE from 'three';
export const INK = '#15130f', C = { flip: '#d4452b', steer: '#0e5558', wind: '#e8dcc3', pull: '#1f2f5c', turn: '#e3a52f', hold: '#54203f', pads: '#b4cfc3' }, TEXT = { flip: '#fff3de', steer: '#fff3de', wind: '#15130f', pull: '#fff3de', turn: '#15130f', hold: '#fff3de', pads: '#15130f' };
export function cap(dark, mid, light, shine = 0) {
  const s = 128, c = Object.assign(document.createElement('canvas'), { width: s, height: s }), g = c.getContext('2d'); let f = g.createRadialGradient(s * 0.42, s * 0.3, s * 0.04, s * 0.5, s * 0.5, s * 0.56);
  f.addColorStop(0, light); f.addColorStop(0.45, mid); f.addColorStop(1, dark); g.fillStyle = f; g.fillRect(0, 0, s, s);
  if (shine) { g.globalAlpha = shine; f = g.createLinearGradient(0, s * 0.1, 0, s * 0.95); for (const [p, a] of [[0, 0], [0.18, 0.9], [0.26, 0.1], [0.5, 0], [0.62, 0.5], [0.68, 0], [1, 0.25]]) f.addColorStop(p, `rgba(255,250,230,${a})`); g.fillStyle = f; g.fillRect(0, 0, s, s); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export const mat = (d, m, l, s, more = {}) => new THREE.MeshMatcapMaterial({ matcap: cap(d, m, l, s), ...more });
export const flat = (color, more = {}) => new THREE.MeshBasicMaterial({ color, ...more });
let blob; export function shade(w, h = w, a = 0.35) { if (!blob) { const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), g = c.getContext('2d'), f = g.createRadialGradient(32, 32, 4, 32, 32, 32); f.addColorStop(0, 'rgba(0,0,0,1)'); f.addColorStop(0.5, 'rgba(0,0,0,.55)'); f.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); blob = new THREE.CanvasTexture(c); } const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: blob, transparent: true, opacity: a, depthWrite: false })); return m; }
