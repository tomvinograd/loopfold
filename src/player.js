// The rules of the piano, without picture or sound. The song goes on only as far as the notes that were played: at a note nobody plays, it stops and waits.
export const EARLY = 0.35;
export class Player {
  constructor(level, dur) { this.level = level; this.notes = level.notes.map(n => ({ ...n, done: false, clean: true })); this.dur = dur; this.i = 0; this.stopped = false; this.stops = 0; this.wrong = 0; this.row = this.best = 0; this.from = -Infinity; this.end = Math.min(dur, (this.notes.at(-1)?.t ?? 0) + 3); this.over = false; }
  get next() { return this.notes[this.i]; }
  // The notes that may be played now: the next one, and any that belongs to the same moment
  due() { const a = []; for (let k = this.i; k < this.notes.length && this.notes[k].t < this.next.t + 0.06; k++) if (!this.notes[k].done) a.push(this.notes[k]); return a; }
  // hits: is the finger on this key? Answers { note, go } for a note that was played (go: the song has to start again here), { wrong } for another key, or null when it is not time for any note yet.
  press(t, hits) {
    if (!this.next || (!this.stopped && this.next.t - t > EARLY)) return null; const due = this.due(), note = due.find(n => hits(n.m));
    if (!note) { this.wrong++; this.row = 0; for (const n of due) n.clean = false; return { wrong: true }; }
    note.done = true; note.at = t; if (note.clean) this.best = Math.max(this.best, ++this.row); while (this.next?.done) this.i++; const go = this.stopped && !due.some(n => !n.done); if (go) { this.stopped = false; this.from = note.t; } return { note, go };
  }
  // t: the time that is heard. Answers 'stop' at the moment the song has to stop, 'end' when it is over.
  step(t, grace) { if (this.over) return null; if (!this.next) { if (t < this.end) return null; this.over = true; return 'end'; } if (this.stopped || t < this.next.t + grace) return null; this.stopped = true; this.stops++; this.row = 0; for (const n of this.due()) n.clean = false; return 'stop'; }
  result() { const n = this.notes.length || 1, clean = this.notes.filter(q => q.done && q.clean).length; return { score: clean / n, clean, all: n, stops: this.stops, wrong: this.wrong, best: this.best }; }
}
