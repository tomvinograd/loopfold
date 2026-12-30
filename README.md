# Loopfold

Turns a song into falling notes on a piano, for phones. The music is the song itself. It goes on only as far as the notes that were played: stop playing, and it stops; press the right key, and it goes on from that note.

Play: https://tomvinograd.github.io/loopfold/

- `src/piano.js` makes the notes. Which moments get one is Keyfall's choice (`src/analyze.cjs`); `src/pitch.js` finds the key of each. The same sound is always the same key. The picture is moved by up to half an octave so that the song lies on the white keys, and notes outside the keyboard move by whole octaves; the sound is never changed. Gold = the tune, teal = bass and drums.
- `src/player.js` the rules, `src/keys.js` the picture. `tests/keys.mjs` plays with real touches and checks that the song really falls silent. `tests/piano.test.mjs` checks the notes on a song whose notes are known: nearly all are right where the tune is alone, about 6 of 10 where an arpeggio of the same loudness plays at the same moments.

## With panes

The first form of the game, still there for every song: the screen is divided into panes, each with its own motion for its own kind of sound. A pane that was played well locks and goes on by itself, while a new one opens. In the drop, all panes become one machine.

| Motion | What you do | What it stands for |
|---|---|---|
| Coin | flick | the beat |
| Ball | steer into the gaps | the low pulse |
| Thread | hold and wind around pins | the tune |
| Sling | pull, let go on the hit | lonely big hits |
| Dial | twist left and right | quick runs of notes |
| Press | press and hold | long sounds |
| Pads | tap | chopped and drummed sounds |

## A game from a song

- `src/analyze.cjs` listens to a finished song (copied from Keyfall: beat, sounds, tune, long sounds). `src/chart.js` turns that into a game: it cuts the song into parts, makes the loudest ones the machine, and gives every other part the motion that fits its sounds best (`fits`). A song gets a small kit of motions (4 on Easy, 5 on Normal, 7 on Hard), so nobody has to use everything at once. `src/track.js` plays it.
- **A player has two fingers.** At most two panes are open at once, and a locked loop comes loose only while one finger is free (`busy` and `settle` in `src/engine.js`).
- A finished song cannot be taken apart into instruments. A miss turns down the part of the sound where that motion lives, until the next hit.
- Songs stay on the device (`src/songs.js`). They come from Newgrounds by download (its own page opens; the site does not let others look into it), from a music file, from the Share menu, or from Keyfall in the same browser.
- **Android app (`android/`):** shows the live site, so the game updates by itself. Newgrounds opens inside it, and a downloaded song goes straight into the game. `android/build.ps1` makes `docs/Loopfold.apk`.

## Code

- `src/song.js` the moves of the first song, `src/engine.js` the rules (no picture, no sound), `src/synth.js` makes every sound of the two built-in songs with arithmetic
- `src/world.js` panes and cameras, `src/toys.js` and `src/toys2.js` the 3D things, `src/main.js` fingers and pages
- `src/lesson.js` the lessons: every motion first waits for the player, then goes slowly with the music, then at full speed. `src/hand.js` is the hand that shows the motion; the tests play with that same hand.
- `npm run build` writes everything into `docs/` (the site). `npm test` checks rules, lessons, sounds and made games.
- In Chrome with real touches: `tests/hands.mjs` (see its first lines), `tests/pages.mjs`, `tests/library.mjs`, `tests/download.mjs`, `tests/speed.mjs`, `tests/memory.mjs`. On an Android emulator, with a stand-in for the song page: `android/tests/serve.mjs` and `app.mjs`.
- `tests/hear.mjs` and `tests/seen.mjs` show what is made of a song of your own. Songs never go into this repository.
