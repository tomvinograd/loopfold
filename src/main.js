import { Engine } from './engine.js'; import { Lesson, LESSONS } from './lesson.js'; import { reach, patient } from './hand.js'; import { Audio } from './audio.js'; import { World } from './world.js'; import { LANES } from './song.js'; import { TEXT, C } from './looks.js';
const $ = id => document.getElementById(id), web = location.protocol.startsWith('http'), test = new URLSearchParams(location.search).has('test'), limit = (x, a, b) => Math.min(b, Math.max(a, x));
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('loopfold.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('loopfold.' + k, JSON.stringify(v)); } catch {} } };
const world = new World($('view')), audio = new Audio(WORKER); let engine = new Engine(), mode = 'title', theta = 0, shown = 0, lastT = -1, before = performance.now(), loaded = 0, rate = 1;
let school = null;   // the lesson being learned: { set, i, rate }
audio.shift = store.get('shift', 0) / 1000; let lean = store.get('lean', 0) / 1000; const fingers = new Map(), buzz = ms => { try { navigator.vibrate?.(ms); } catch {} };
const timeOf = ms => engine.wait ? engine.t : audio.time(ms);

// Words over the panes
const panes = {}; for (const k of [...LANES, 'all']) { const d = document.createElement('div'); d.className = 'pane ' + k; d.hidden = true; d.innerHTML = '<div class="ask"></div><div class="say"></div>'; $('over').append(d); panes[k] = { d, ask: d.children[0], say: d.children[1] }; }
const ghosts = [1, 2, 3].map(() => { const g = document.createElement('div'); g.className = 'ghost'; g.hidden = true; $('over').append(g); return g; }), home = {};
const ASK = { flip: 'Flick the coin when the ring touches it', steer: 'Slide to steer into the gaps', wind: 'Hold, and reach each red dot as its ring closes' };
const until = {}; const ask = (k, text, sec) => { const p = panes[k]; p.ask.textContent = text; p.ask.style.opacity = text ? 1 : 0; until[k] = shown + sec; };
const say = (k, text) => { const s = panes[k]?.say; if (!s) return; s.textContent = text; s.getAnimations().forEach(a => a.cancel()); s.animate([{ opacity: 1, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none', offset: 0.2 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 700 }); };
const clock = t => `${t / 60 | 0}:${String(Math.floor(t % 60)).padStart(2, '0')}`; let part = '';
function words(now) {
  for (const k of [...LANES, 'all']) { const r = world.rects[k], p = panes[k]; p.d.hidden = !r; if (!r) continue; const st = p.d.style; st.transform = `translate(${r.x}px,${r.y}px)`; st.width = r.w + 'px'; st.height = r.h + 'px'; p.d.classList.toggle('small', r.h < 220 && k !== 'all'); st.color = k !== 'all' ? TEXT[k] : world.dark ? TEXT.wind : TEXT.flip; st.setProperty('--pane', C[k] ?? 'transparent'); if (until[k] && shown > until[k]) { p.ask.style.opacity = 0; until[k] = 0; } }
  if (!school) { const c = clock(Math.max(0, shown)); if ($('clock').textContent !== c) $('clock').textContent = c; } $('bar').style.color = !school && engine.phase === 'drop' && world.dark ? TEXT.wind : '';
  // In the machine, the next motion is named a moment before it starts.
  if (engine.phase === 'drop') { const s = engine.segment(shown + 0.35), n = (shown - engine.drop) / 8; if (s !== part) { part = s; if (n < 2 && shown < engine.last - 1) ask('all', { flip: 'Flick', steer: 'Steer', wind: 'Wind' }[s], 1.6); } } else part = '';
  // The showing hand
  let hands = []; if (school && !engine.passed) { if (engine.wait) hands = engine.score < engine.plan.need * 0.6 ? patient(engine, world, now, theta, home) : []; else if (engine.phase === 'break') hands = reach(engine, world, shown, theta, home, () => false); else if (engine.lanes[Object.keys(engine.plan.play ?? { flip: 1 })[0]].state === 'demo') hands = reach(engine, world, shown, theta, home, k => engine.lanes[k].state === 'demo'); }
  ghosts.forEach((g, i) => { const h = hands[i]; g.hidden = !h; if (h) g.style.transform = `translate(${h.x}px,${h.y}px)`; });
}

// Lessons
let tipEnd = 0; const tip = text => { if (!school || engine.passed) return; $('how').textContent = text; $('coach').className = 'tip'; tipEnd = performance.now() + 2200; };
const calmTip = now => { if (tipEnd && now > tipEnd && !engine.passed) { tipEnd = 0; $('how').textContent = engine.plan.text; $('coach').className = ''; } };
function pips() { const n = engine.plan.need; if ($('pips').children.length !== n) $('pips').innerHTML = '<i></i>'.repeat(n); [...$('pips').children].forEach((p, i) => p.classList.toggle('on', i < engine.score)); }
async function begin(set, i, speed) { const step = LESSONS[set].steps[i]; await tuned($('next')); school = { set, i, rate: speed ?? step.rate ?? 1 }; engine = new Lesson(step); fresh(); audio.start({ skip: engine.wait ? 0 : engine.start, rate: school.rate, wait: engine.wait, band: [...(step.band ?? []), ...Object.keys(step.self ?? {}), ...(step.hold ? LANES : [])] });
  lastT = shown = engine.start; tipEnd = 0; $('clock').textContent = `${LESSONS[set].name}, ${i + 1} of ${LESSONS[set].steps.length}`; $('coach').className = ''; $('what').textContent = (engine.demo ? 'Watch: ' : '') + (engine.demo ? step.title[0].toLowerCase() + step.title.slice(1) : step.title); $('how').textContent = step.text; pips(); mode = 'play'; }
function passed() {
  $('coach').className = 'good'; $('what').textContent = ['Good', 'Yes, that is it', 'You have it'][school.i % 3]; $('how').textContent = ''; audio.shot('clunk'); buzz(40); const at = engine;
  setTimeout(function on() { if (engine !== at || !school) return; if (mode !== 'play') return setTimeout(on, 400); const { set, i } = school; if (i + 1 < LESSONS[set].steps.length) begin(set, i + 1); else learned(set); }, 1300);
}
function learned(set) { adapt(); const done = store.get('done', []); if (!done.includes(set)) store.set('done', [...done, set]); mode = 'page'; audio.halt(); school = null; classes(`${LESSONS[set].name} learned`, set); }
function classes(head = 'Learn to play', after = -1) {
  const done = store.get('done', []), next = LESSONS.findIndex((_, i) => !done.includes(i)), all = next < 0; mode = 'page'; $('head').textContent = head; $('lead').textContent = after < 0 ? 'Four short lessons. The game waits for you, then gets faster step by step.' : all ? 'You know everything the song asks for.' : '';
  $('list').innerHTML = LESSONS.map((l, i) => `<button data-set="${i}"><i>${i + 1}</i><div><b>${l.name}</b><span>${l.learn}</span></div><i>${done.includes(i) ? 'Done' : ''}</i></button>`).join(''); for (const b of $('list').children) b.onclick = () => begin(+b.dataset.set, 0);
  $('next').textContent = all ? 'Play the song' : `${done.length ? 'Next' : 'Start'}: ${LESSONS[next].name}`; $('next').onclick = () => all ? speeds() : begin(next, 0); show('school');
}

function happened(v, t) {
  world.on(v, engine, t); const k = v.lane, drop = engine.phase === 'drop', at = drop ? 'all' : k;
  if (v.type === 'layer') audio.layer(k, v.on, drop);
  if (!school) { if (v.type === 'open' && k !== 'flip') ask(k, ASK[k], 6); if (v.type === 'bar' && v.bar === 1 && engine.phase === 'flip') ask('flip', ASK.flip, 7); if (v.type === 'lock' && engine.phase !== 'break') { audio.shot('clunk'); buzz(25); } if (v.type === 'break') ask('flip', 'Press and hold. Let go on the drop.', 4); }
  if (v.type === 'hit' && v.grade !== 'auto') { if (engine.wait) audio.shot({ flip: 'thump', steer: 'bump', wind: 'pluck' }[k], 1, 0, k === 'wind' ? 2 ** (((v.note.m ?? 72) - 72) / 12) : 1); else if (k === 'flip') audio.touch('ting', v.grade === 'perfect' ? 1 : 0.6); if (k !== 'steer') buzz(k === 'flip' ? 14 : 8); say(at, engine.wait ? 'Yes' : v.grade === 'perfect' ? 'Perfect' : v.grade === 'save' ? 'Got it' : v.dt < -0.06 ? 'A bit early' : v.dt > 0.06 ? 'A bit late' : 'Good'); }
  if (v.type === 'miss') { audio.touch('thud', 1); buzz(35); say(at, k === 'steer' ? 'Hit the gate' : 'Missed'); if (k === 'steer') tip('The ball has to be inside the gap when the gate reaches it.'); if (k === 'wind') tip(fingers.size ? 'Be on the red dot when its ring closes.' : 'Keep your finger down all the time.'); if (k === 'flip' && !fingers.size && t - tried > 0.6) tip('Flick each time the ring touches the coin.'); }
  if (v.type === 'wobble') ask('flip', 'Loose! Flick it twice', 60); if (v.type === 'saved') { ask('flip', '', 0); audio.shot('clunk', 0.7); }
  if (v.type === 'break') audio.rise(v.drop, engine.rounds * 4); if (v.type === 'drop') { buzz(60); for (const q of LANES) { audio.layer(q, 1, true); ask(q, '', 0); } }
  if (v.type === 'clean') say('all', 'Clean drop'); if (v.type === 'end' && !school) finish();
  if (!school) return;
  if (v.type === 'turn') { $('what').textContent = engine.plan.title; tip('Your turn now.'); } if (v.type === 'score') pips(); if (v.type === 'passed') passed();
  const again = (text, r) => { const { set, i } = school; begin(set, i, r).then(() => tip(text)); };
  if (v.type === 'end' && !engine.passed) again('Once more. Follow the brass.', school.rate); else if (v.type === 'miss' && !engine.wait && !engine.plan.machine && engine.wrong >= 8 && !engine.passed && mode === 'play') again('A little slower now.', Math.max(0.5, school.rate - 0.12));
}

// Fingers
let tried = -9; const paneAt = (x, y) => world.rects.all ? 'all' : LANES.find(k => { const r = world.rects[k]; return r && x >= r.x - 5 && x <= r.x + r.w + 5 && y >= r.y - 5 && y <= r.y + r.h + 5; });
const uses = (f, k) => f.lane === k || f.lane === 'all', live = k => ['play', 'wobble'].includes(engine.lanes[k].state), flipping = () => live('flip') && (engine.phase !== 'drop' || engine.segment() === 'flip');
function flicked(t, dir) {   // the player's own habit (always a little early or late) is taken off first
  t -= engine.wait ? 0 : lean; const near = engine.lanes.flip.notes.filter(n => !n.done).sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))[0], hit = near && Math.abs(near.t - t) <= 0.17; tried = t; engine.flick(t, dir);
  if (!hit && near && flipping() && !engine.wait) { const early = t < near.t; if (school) tip(early ? 'Too early. Wait until the ring touches the coin.' : 'Too late. Flick at the moment the ring touches the coin.'); }
}
$('view').addEventListener('pointerdown', e => { if (mode !== 'play') return; e.preventDefault(); try { $('view').setPointerCapture(e.pointerId); } catch {} const f = { lane: paneAt(e.clientX, e.clientY), x: e.clientX, y: e.clientY, ax: e.clientX, ay: e.clientY, x0: e.clientX, y0: e.clientY, armed: true, at: e.timeStamp, from: e.timeStamp, born: e.timeStamp }; fingers.set(e.pointerId, f); wind(f, f.x, f.y, timeOf(e.timeStamp)); });
$('view').addEventListener('pointermove', e => {
  const f = fingers.get(e.pointerId); if (!f || mode !== 'play') return; const t = timeOf(e.timeStamp), x = e.clientX, y = e.clientY, dx = x - f.x, dy = y - f.y, ms = Math.max(1, e.timeStamp - f.at), px = f.x, py = f.y, was = f.at; f.x = x; f.y = y; f.at = e.timeStamp;
  if (!f.lane || (f.lane !== 'all' && !live(f.lane)) || (world.rects.all && f.lane !== 'all')) { f.lane = paneAt(x, y); f.ax = x; f.ay = y; }
  if (uses(f, 'steer') && engine.lanes.steer.state === 'play') theta = limit(theta + dx * 0.0185, -1.75, 1.75);
  if (uses(f, 'flip')) {   // a flick is a quick move of about a finger's half width; the next one needs a new touch, a stop, or a turn back
    const slow = Math.hypot(dx, dy) / ms < 0.12; if (!f.armed && (slow || dx * f.fx + dy * f.fy < 0)) { f.armed = true; f.ax = px; f.ay = py; f.from = was; }
    if (f.armed) { if (slow) { f.ax = x; f.ay = y; f.from = e.timeStamp; } const qx = x - f.ax, qy = y - f.ay, d = Math.hypot(qx, qy); if (d > 18) { f.armed = false; f.flew = true; f.fx = qx / d; f.fy = qy / d; flicked(timeOf(e.timeStamp - Math.min(60, (e.timeStamp - f.from) / 2)), [f.fx, -f.fy]); } }
  }
  wind(f, x, y, t, px, py);
});
const up = e => { const f = fingers.get(e.pointerId); if (!f) return; fingers.delete(e.pointerId); if (mode !== 'play') return; if (!fingers.size) engine.letGo(timeOf(e.timeStamp));
  if (uses(f, 'flip') && flipping() && !f.flew && e.timeStamp - f.born < 350 && Math.hypot(e.clientX - f.x0, e.clientY - f.y0) < 18) { tried = timeOf(e.timeStamp); if (school) tip('That was a tap. Slide your finger up quickly.'); else say(world.rects.all ? 'all' : 'flip', 'Flick, do not tap'); } }; for (const n of ['pointerup', 'pointercancel']) $('view').addEventListener(n, up);
function wind(f, x, y, t, px = x, py = y) { if (!uses(f, 'wind') || engine.lanes.wind.state !== 'play') return; const k = f.lane; engine.winding(t, n => { const s = world.spot(k, n); if (!s) return false; const dx = x - px, dy = y - py, l = dx * dx + dy * dy, u = l ? limit(((s.x - px) * dx + (s.y - py) * dy) / l, 0, 1) : 0; return Math.hypot(px + dx * u - s.x, py + dy * u - s.y) < 44; }); }

// Every picture
function frame(now) {
  requestAnimationFrame(frame); const gap = now - before, dt = Math.min(0.1, gap / 1000); before = now; if (document.hidden) return;
  if (mode === 'play') {
    world.pace(gap); const t = engine.wait ? engine.tick(dt) : Math.max(lastT, audio.time(now)); lastT = shown = t; if (engine.lanes.steer.state !== 'play') theta = engine.own(t); engine.theta = theta; for (const f of fingers.values()) wind(f, f.x, f.y, t); engine.step(t); for (const v of engine.take()) { happened(v, t); if (mode !== 'play') return; }
    const f = [...fingers.values()].find(q => uses(q, 'wind')), k = world.rects.all ? 'all' : 'wind'; world.layout(engine, t, dt); world.update(t, engine, dt, theta, f && engine.lanes.wind.state === 'play' ? world.finger(k, f.x, f.y) : null); world.draw(t, engine); words(now); if (school) calmTip(now);
  } else if (mode === 'title') { shown += dt; idle(shown); }
}
// Behind the title the coin flips by itself.
let flipped = 0; function idle(t) { world.rects = {}; if (t > flipped || flipped > t + 2) { world.coin.flip(t, t + 1, [Math.sin(t) * 0.5, 1], true); flipped = t + 1.02; } world.coin.update(t, null, false); for (const k of LANES) world.toy[k].group.visible = k === 'flip'; world.coin.group.position.set(0, 0, 0); world.coin.coin.visible = world.coin.shadow.visible = true; world.works.group.visible = world.tc.visible = world.tb.visible = false; const a = world.w / world.h, p = world.pose('flip', a); p.l.y = 0.75; world.set(world.cams.all, p, a); world.r.setScissorTest(false); world.r.setClearColor(world.col.flip); world.r.clear(); world.fog.near = 90; world.fog.far = 200; world.r.setViewport(0, 0, world.w, world.h); world.r.render(world.scene, world.cams.all); }

// Pages
const PAGES = ['title', 'school', 'speed', 'stop', 'done'], show = id => { for (const k of PAGES) $(k).hidden = k !== id; $('bar').hidden = id !== null; $('coach').hidden = id !== null || !school; $('skip').hidden = !school; $('over').hidden = id !== null; };
const top = () => 42 + (parseFloat(getComputedStyle($('bar')).top) || 0) + (school ? 146 : 0);
async function tuned(button) { const woke = audio.wake(); if (loaded < 1) { const was = button.textContent; button.textContent = 'Tuning…'; button.disabled = true; await audio.ready; button.textContent = was; button.disabled = false; } await woke; }
function fresh() { theta = 0; tried = -9; part = ''; fingers.clear(); for (const k in until) until[k] = 0; for (const k in panes) panes[k].ask.textContent = panes[k].say.textContent = ''; const c = world.coin; c.fly = null; c.rattle = c.dip = world.tunnel.hit = -9; c.coin.position.set(0, 0, 0); c.shadow.visible = world.tunnel.shadow.visible = true; world.launch = null; world.frames = []; world.slow = []; world.pins.finger = null; world.dark = false; for (const k in home) delete home[k]; show(null); world.resize(top()); world.still(engine); awake(); }
async function song(speed = 1, from = 0) {
  await tuned($('play')); school = null; rate = speed; engine = new Engine(); lastT = shown = -1; if (from > 0) for (let t = 0; t < from; t += 1 / 120) { for (const n of engine.lanes.flip.notes) if (!n.done && t >= n.t) engine.flick(t, [0, 1]); engine.winding(t, n => t >= n.t); if (engine.lanes.steer.state === 'play') engine.theta = engine.own(t); engine.step(t); }
  fresh(); audio.start({ skip: from, rate }); if (from > 0) { theta = engine.own(from); for (const v of engine.take()) if (v.type === 'layer') audio.layer(v.lane, v.on); } mode = 'play';
}
const speeds = () => { mode = 'page'; show('speed'); }; for (const b of document.querySelectorAll('[data-rate]')) b.onclick = () => song(+b.dataset.rate);
function menu() { mode = 'title'; school = null; audio.halt(); audio.go(); const all = store.get('done', []).length >= LESSONS.length; $('title').querySelector('.foot').classList.toggle('able', all); show('title'); }
async function pause() { if (mode !== 'play') return; mode = 'pause'; fingers.clear(); $('stopped').textContent = school ? 'Paused' : 'Paused at ' + clock(Math.max(0, shown)); $('again').hidden = $('leave').hidden = false; $('resume').textContent = 'Go on'; show('stop'); await audio.pause(); }
async function resume() { if (mode === 'setup') return menu(); if (mode !== 'pause') return; mode = 'count'; show(null); $('count').hidden = false; for (const n of [3, 2, 1]) { $('count').textContent = n; await new Promise(r => setTimeout(r, 450)); if (mode !== 'count') return; } $('count').hidden = true; await audio.go(); before = performance.now(); mode = 'play'; }
const shift = d => { const v = limit(Math.round(audio.shift * 1000) + d, -300, 300); audio.shift = v / 1000; store.set('shift', v); $('shift').textContent = (v > 0 ? '+' : '') + v + ' ms'; }; shift(0);
// Whoever always flicks a little early or late gets judged by that habit from then on.
function adapt() { const l = engine.result().lean; if (l) { lean = limit(lean + l * 0.7, -0.09, 0.09); store.set('lean', Math.round(lean * 1000)); } }
function finish() {
  mode = 'done'; adapt(); const r = engine.result(), pc = Math.round(r.score * 100), key = 'best' + (rate < 1 ? rate : ''), best = store.get(key, 0); if (pc > best) store.set(key, pc); $('score').textContent = pc + '%';
  $('word').textContent = pc > best && best ? `New best, before ${best}%` : pc >= 95 ? 'The whole band' : pc >= 80 ? 'A tight set' : pc >= 55 ? 'Holding together' : 'Rehearsal';
  $('parts').innerHTML = r.lanes.map(l => `<div><span>${{ flip: 'Drums', steer: 'Bass', wind: 'Melody' }[l.lane]}</span><b><i style="width:${l.share * 100}%;background:${{ flip: '#d4452b', steer: '#2f9092', wind: '#e8dcc3' }[l.lane]}"></i></b><span>${Math.round(l.share * 100)}</span></div>`).join('');
  const at = [...new Set(r.misses.map(t => clock(t)))]; $('notes').textContent = at.length ? `Missed ${r.misses.length}: ${at.slice(0, 7).join(', ')}${at.length > 7 ? ' and later' : ''}` : 'Nothing missed.';
  const f = [...world.frames].sort((a, b) => a - b), mean = f.reduce((a, b) => a + b, 0) / (f.length || 1); $('smooth').textContent = `Version ${VERSION}. ${Math.round(1000 / mean)} pictures a second, slowest ${Math.round(1000 / (f[Math.floor(f.length * 0.99)] || 16))}`;
  const weak = r.lanes.reduce((a, b) => b.share < a.share ? b : a), set = LESSONS.findIndex(l => l.id === weak.lane); $('fix').hidden = weak.share >= 0.75; $('fix').textContent = `Practise the ${LESSONS[set].name.toLowerCase()}`; $('fix').onclick = () => begin(set, 0); show('done');
}
async function awake() { try { await navigator.wakeLock?.request('screen'); } catch {} }
$('learn').onclick = () => classes(); $('play').onclick = speeds; $('replay').onclick = () => song(rate); $('menu').onclick = $('home').onclick = $('back').onclick = menu; $('leave').onclick = () => { mode = 'page'; menu(); };
$('again').onclick = async () => { await audio.go(); school ? begin(school.set, school.i, school.rate) : song(rate); }; $('skip').onclick = () => { if (mode !== 'play' || !school) return; const { set, i } = school; i + 1 < LESSONS[set].steps.length ? begin(set, i + 1) : (audio.halt(), classes()); };
$('pause').onclick = pause; $('resume').onclick = resume; $('less').onclick = () => shift(-20); $('more').onclick = () => shift(20); $('setup').onclick = () => { mode = 'setup'; $('stopped').textContent = 'Timing'; $('resume').textContent = 'Done'; $('again').hidden = $('leave').hidden = true; show('stop'); };
$('tunehelp').textContent = 'If the coin lands before you hear the beat, press Later. If it lands after, press Earlier.';
addEventListener('resize', () => { world.resize(mode === 'play' ? top() : world.top); }); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (mode === 'count') { mode = 'play'; $('count').hidden = true; } pause(); } }); addEventListener('contextmenu', e => e.preventDefault());
audio.part = p => { loaded = p; }; $('version').textContent = 'Version ' + VERSION; $('title').querySelector('.foot').classList.toggle('able', store.get('done', []).length >= LESSONS.length); requestAnimationFrame(frame);
if (web && !test && 'serviceWorker' in navigator) { const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.register('sw.js').catch(() => {}); navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) { const go = () => mode === 'title' ? location.reload() : setTimeout(go, 3000); go(); } }); document.addEventListener('visibilitychange', () => { if (!document.hidden) navigator.serviceWorker.getRegistration().then(r => r?.update()).catch(() => {}); }); }
if (test) window.loopfold = { world, audio, get engine() { return engine; }, get mode() { return mode; }, get t() { return lastT; }, get theta() { return theta; }, get school() { return school; }, finish, play: (f, r = 1) => song(r, f), begin, reach, patient, clock: () => timeOf(performance.now()) };
