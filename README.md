# Loopfold

A rhythm game for phones with no falling notes. The screen is divided into panes. Each pane has its own motion and plays its own part of the song: flick a coin (drums), steer a ball through a tunnel (bass), wind a thread around pins (melody). A part played well for a few bars locks and goes on by itself, while a new pane opens. In the drop all panes become one machine.

Play: https://tomvinograd.github.io/loopfold/

- `src/song.js` the moves, `src/engine.js` the rules (no picture, no sound), `src/synth.js` makes every sound with arithmetic
- `src/world.js` panes and cameras, `src/toys.js` the 3D things, `src/main.js` fingers and pages
- `npm run build` writes everything into `docs/` (the site). `npm test` checks rules and sounds.
- `node tests/hands.mjs 0 26 start` plays a part with real touches in Chrome, `tests/speed.mjs` measures speed on a slowed processor, `tests/pages.mjs` checks pause and small screens

`src/lesson.js` holds the lessons: every motion first waits for the player, then goes slowly with the music, then at full speed. `src/hand.js` is the hand that shows the motion; the tests play with that same hand.
