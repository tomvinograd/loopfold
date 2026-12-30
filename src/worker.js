import { render, compose, NAMES } from './synth.js';
if (self.name === 'compose') { const b = compose(); postMessage(b, b.ch.map(c => c.buffer)); } else for (const n of NAMES) { const b = render(n); postMessage({ name: n, ch: b.ch, n: b.n, loop: b.loop }, b.ch.map(c => c.buffer)); }
