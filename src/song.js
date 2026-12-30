// The song on paper: tempo, tune, and which moves each pane asks for. Times are in seconds, beats in quarter notes.
export const BEAT = 0.5, BAR = 2, LANES = ['flip', 'steer', 'wind', 'pull', 'turn', 'hold', 'pads'];
export const DROP_BARS = 16;
// Tune while winding, four bars. One pin for each note; the pins lie so that higher notes are mostly higher on the board.
export const TUNE = [72, 77, 80, 79, 77, 80, 77, 75, 72, 75, 80, 82, 84, 82, 79, 75];
const PINS = [[-0.8, -0.75], [-0.3, -0.2], [0.7, 0.45], [-0.6, 0.15], [0.6, -0.1], [0, 0.6], [-0.9, -0.3], [0.3, -0.65],
  [-0.5, -0.8], [0.7, -0.4], [-0.2, 0.1], [0.6, 0.5], [-0.5, 0.85], [0.1, 0.35], [-0.8, -0.1], [0.2, -0.55]];
const GAPS = [-0.8, 0.7, -0.2, 1.1, -0.6, 0.5, -1.1, 0.3, -0.9, 0.9, 0, -1];
let gapAt = 0;
const gap = () => GAPS[gapAt++ % GAPS.length];
export const rewind = () => { gapAt = 0; };

// Moves of one bar. age = bars since the pane started to ask for something.
export function barOf(lane, bar, age, duo, hard) {
  if (lane === 'hold') return [0].flatMap(b => [{ b, len: 1 }, { b: b + 2, tail: true }]); if (lane === 'pads') return [0, 1, 2, 3].map(b => ({ b, pad: b }));
  if (lane === 'pull') return [0].map(b => ({ b, from: 1 })); if (lane === 'turn') return [0, 1, 2, 3].map(b => ({ b, dir: b % 2 ? -1 : 1 }));
  if (hard && lane === 'flip') return [[0, 1, 2, 2.5, 3], [0, 0.5, 1, 2, 3], [0, 1, 1.5, 2, 3], [0, 1, 2, 2.5, 3, 3.5]][age % 4].map(b => ({ b }));
  if (hard && lane === 'steer') return (duo ? [0, 2] : age % 2 ? [0, 1, 2, 3] : [0, 1.5, 3]).map(b => ({ b, gap: gap() }));
  if (hard && lane === 'wind') { const k = bar % 4, all = []; for (let b = 0; b < 4; b++) { const [x, y] = PINS[k * 4 + b], at = { b, x, y, m: TUNE[k * 4 + b], figure: bar >> 1 }; all.push(at); if (b === 1 + k % 2 && age > 0) { const [u, v] = PINS[k * 4 + b + 1], dx = u - x, dy = v - y, l = Math.hypot(dx, dy); all.push({ ...at, b: b + 0.5, x: Math.max(-0.95, Math.min(0.95, (x + u) / 2 - dy / l * 0.35)), y: Math.max(-0.9, Math.min(0.9, (y + v) / 2 + dx / l * 0.3)) }); } } return all; }
  if (lane === 'flip') return (age % 4 === 3 ? [0, 1, 2, 2.5, 3] : age === 0 ? [0, 2] : [0, 1, 2, 3]).map(b => ({ b }));
  if (lane === 'steer') return (duo ? (age % 8 < 4 ? [0] : [0, 2]) : age < 2 ? [0, 2] : [0, 1.5, 3]).map(b => ({ b, gap: gap() }));
  const k = bar % 4; return [0, 1, 2, 3].map(b => ({ b, x: PINS[k * 4 + b][0], y: PINS[k * 4 + b][1], m: TUNE[k * 4 + b], figure: bar >> 1 }));
}
const HIGH = { 9: 75, 10: 80, 10.5: 82, 11: 84, 12: 87, 12.5: 84, 13: 82, 14: 79 };
// The drop: four rounds of four bars. One object is flipped, steered and wound, again and again. Beats count from the start of a round.
export function dropRound(n) {
  const busy = n > 0, wild = n > 1, m = n % 2 ? -1 : 1;
  return {
    flip: (wild ? [0, 1, 2, 2.5, 3] : busy ? [0, 1, 2, 3] : [1, 2, 3])   // the first beat of the drop is for letting go
      .map(b => ({ b })),
    steer: (busy ? [[5, 0.9], [6, -0.7], [6.5, -0.1], [7, 0.8]] : [[5, 0.7], [6, -0.8], [7, 0.4]]).map(([b, g]) => ({ b, gap: g * m })),
    wind: [[9, -0.6, -0.55], [10, 0.5, -0.3], ...(busy ? [[10.5, -0.1, 0.1]] : []), [11, -0.7, 0.45], [12, 0.5, 0.75], ...(wild ? [[12.5, 0.85, 0.2]] : []), [13, -0.35, -0.1], [14, 0.25, -0.7]].map(([b, x, y]) => ({ b, x: x * m, y, m: HIGH[b], figure: 'd' + n })),
  };
}
