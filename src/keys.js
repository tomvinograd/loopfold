// The piano and the falling notes, drawn flat. One canvas, no 3D.
import { isWhite } from './piano.js'; const INK = '#15130f', CREAM = '#fff3de', RIGHT = '#e8a72e', LEFT = '#2fa394', RED = '#d4452b', SEE = 1.75;   // SEE: seconds from the top of the screen to the keys
const shade = (c, k) => { const n = parseInt(c.slice(1), 16); return `rgb(${[16, 8, 0].map(s => Math.round((n >> s & 255) * k)).join()})`; }, DARK = { [RIGHT]: shade(RIGHT, 0.72), [LEFT]: shade(LEFT, 0.72) };
export class Keys {
  constructor(canvas) { this.c = canvas; this.g = canvas.getContext('2d', { alpha: false }); this.lit = new Map(); this.bad = new Map(); this.t = 0; }
  open(level, top) { this.level = level; this.lit.clear(); this.bad.clear(); this.hint = ''; this.fit(top); }
  fit(top) { if (!this.level) return; const w = this.w = innerWidth, h = this.h = innerHeight, d = this.d = Math.min(2, devicePixelRatio || 1); this.top = top; this.c.width = w * d; this.c.height = h * d; const { lo, hi, keys } = this.level; this.deep = Math.min(250, Math.max(150, h * 0.27)); this.low = Math.min(26, h * 0.03); this.line = h - this.deep - this.low; const wide = Math.min(w, keys * 84), kw = this.kw = wide / keys, x0 = (w - wide) / 2; this.at = new Map(); let n = 0; for (let m = lo; m <= hi; m++) if (isWhite(m)) this.at.set(m, { x: x0 + n++ * kw, w: kw, white: true }); else this.at.set(m, { x: x0 + n * kw - kw * 0.31, w: kw * 0.62, white: false }); }
  // Is a finger at x, y on this key? Fingers are wide, so a little beside it counts as well.
  hits(x, y, m) { const k = this.at.get(m); if (!k || y < this.line - 30) return false; const more = this.kw * (k.white ? 0.34 : 0.3); if (!k.white && y > this.line + this.deep * 0.82) return false; return x >= k.x - more && x <= k.x + k.w + more; }
  under(x, y) { let white = null; for (const [m, k] of this.at) if (x >= k.x && x < k.x + k.w) { if (!k.white && y < this.line + this.deep * 0.62) return m; if (k.white) white = m; } return white; }
  light(m, left, sec, now) { this.lit.set(m, { left, until: now + Math.max(0.14, sec) * 1000 }); } wrong(m, now) { if (m !== null) this.bad.set(m, now + 220); }
  bar(k, y, h, color) { const g = this.g, w = k.w * (k.white ? 0.84 : 0.96), x = k.x + (k.w - w) / 2; g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, Math.min(7, h / 2)); g.fill(); return [x, w]; }
  draw(p, t, now) {
    const { g, w, h, line, d, top } = this, v = (line - top) / SEE; this.t = t; g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = INK; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2b2720'; for (const [m, k] of this.at) if (m % 12 === 0 || m % 12 === 5) g.fillRect(Math.round(k.x), top, 1, line - top);
    // Notes, the far ones first
    g.save(); g.beginPath(); g.rect(0, top, w, line - top); g.clip(); const due = p.next ? p.due() : [], notes = p.notes; let a = p.i; while (a > 0 && notes[a - 1].t > t - 3.2) a--; let z = a; while (z < notes.length && notes[z].t < t + SEE + 0.1) z++;
    for (let i = z - 1; i >= a; i--) { const n = notes[i], k = this.at.get(n.m), len = Math.max(26, n.len * v), y = line - (n.t - t) * v - len, c = n.left ? LEFT : RIGHT; if (y > line || (n.done && !n.len && n.t < t)) continue; const [x, bw] = this.bar(k, y, len, k.white ? c : DARK[c]); if (due.includes(n)) { g.lineWidth = 3; g.strokeStyle = CREAM; g.beginPath(); g.roundRect(x + 1.5, y + 1.5, bw - 3, len - 3, 6); g.stroke(); } }
    g.restore();
    // Keys: the next one is coloured when the song waits for it
    const wait = p.stopped ? new Map(due.map(n => [n.m, n.left])) : new Map(), beat = 0.5 + 0.5 * Math.sin(now / 130); g.fillStyle = RED; g.fillRect(0, line, w, 4);
    for (const white of [true, false]) for (const [m, k] of this.at) { if (k.white !== white) continue; const l = this.lit.get(m), on = l && l.until > now, bad = (this.bad.get(m) ?? 0) > now; let c = white ? CREAM : INK; if (bad) c = RED; else if (on) c = l.left ? LEFT : RIGHT; else if (wait.has(m)) { const q = wait.get(m) ? LEFT : RIGHT; c = white ? q : DARK[q]; }
      const y = line + 4 + (on ? 3 : 0), hh = white ? h - y : this.deep * 0.6; g.fillStyle = c; if (wait.has(m) && !on && !bad) g.globalAlpha = 0.55 + 0.45 * beat; if (white && g.globalAlpha < 1) { const al = g.globalAlpha; g.globalAlpha = 1; g.fillStyle = CREAM; g.fillRect(k.x + 1, y, k.w - 2, hh); g.globalAlpha = al; g.fillStyle = c; } g.beginPath(); g.roundRect(k.x + 1, y - 4, k.w - 2, hh + 4, [0, 0, 6, 6]); g.fill(); g.globalAlpha = 1; if (!white && !on && !bad && !wait.has(m)) { g.fillStyle = '#3a352b'; g.fillRect(k.x + 4, y, k.w - 8, hh - 12); } }
    g.fillStyle = INK; g.fillRect(0, line, w, 1); g.fillStyle = '#3b362d'; g.fillRect(0, top - 4, w, 3); g.fillStyle = CREAM; g.fillRect(0, top - 4, w * Math.min(1, Math.max(0, t / p.dur)), 3);
    if (this.hint) { g.fillStyle = CREAM; g.font = `700 24px ${this.font ??= getComputedStyle(document.body).fontFamily}`; g.textAlign = 'center'; const y = top + (line - top) * 0.3, ls = this.hint.split('\n'), bw = Math.max(...ls.map(s => g.measureText(s).width)) + 36; g.fillStyle = INK; g.fillRect((w - bw) / 2, y - 34, bw, ls.length * 32 + 20); g.fillStyle = CREAM; ls.forEach((s, i) => g.fillText(s, w / 2, y + i * 32)); }
  }
}
