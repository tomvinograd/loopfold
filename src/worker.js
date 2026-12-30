import { render, NAMES } from './synth.js';
for (const n of NAMES) { const b = render(n); postMessage({ name: n, ch: b.ch, n: b.n, loop: b.loop }, b.ch.map(c => c.buffer)); }
