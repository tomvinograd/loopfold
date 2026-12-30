import { Engine } from './engine.js'; import { Audio } from './audio.js'; import { World } from './world.js'; import { LANES, BAR, BEAT } from './song.js'; import { TEXT, C } from './looks.js';
const $ = id => document.getElementById(id), web = location.protocol.startsWith('http'), test = new URLSearchParams(location.search).has('test');
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('loopfold.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('loopfold.' + k, JSON.stringify(v)); } catch {} } };
const world = new World($('view')), audio = new Audio(WORKER); let engine = new Engine(), mode = 'title', theta = 0, shown = 0, lastT = -1, before = performance.now(), loaded = 0;
audio.shift = store.get('shift', 0) / 1000; const fingers = new Map(), buzz = ms => { try { navigator.vibrate?.(ms); } catch {} };

// Words over the panes
const panes = {}; for (const k of [...LANES, 'all']) { const d = document.createElement('div'); d.className = 'pane'; d.hidden = true; d.innerHTML = '<div class="ask"></div><div class="hand"></div><div class="say"></div>'; $('over').append(d); panes[k] = { d, ask: d.children[0], hand: d.children[1], say: d.children[2] }; }
const ASK = { flip: 'Flick the coin each time it lands', steer: 'Slide to steer through the gaps', wind: 'Hold, and reach each pin as its ring closes' };
const until = {}; const ask = (k, text, sec, hand) => { const p = panes[k]; p.ask.textContent = text; p.ask.style.opacity = text ? 1 : 0; p.hand.className = 'hand ' + (hand || ''); until[k] = shown + sec; };
const say = (k, text) => { const s = panes[k]?.say; if (!s) return; s.textContent = text; s.getAnimations().forEach(a => a.cancel()); s.animate([{ opacity: 1, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none', offset: 0.2 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: 520 }); };
function words() {
  for (const k of [...LANES, 'all']) { const r = mode === 'play' && world.rects[k], p = panes[k]; p.d.hidden = !r; if (!r) continue; const st = p.d.style; st.transform = `translate(${r.x}px,${r.y}px)`; st.width = r.w + 'px'; st.height = r.h + 'px'; p.d.classList.toggle('small', r.h < 220); st.color = k !== 'all' ? TEXT[k] : world.dark ? TEXT.wind : TEXT.flip; st.setProperty('--pane', C[k] ?? 'transparent'); p.ask.style.marginTop = k === 'all' ? '40px' : ''; if (until[k] && shown > until[k]) { p.ask.style.opacity = 0; p.hand.className = 'hand'; until[k] = 0; } }
  const s = Math.max(0, Math.floor(shown)), c = `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; if ($('clock').textContent !== c) $('clock').textContent = c; $('bar').style.color = engine.phase === 'drop' && world.dark ? TEXT.wind : '';
}
const clock = t => `${t / 60 | 0}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

function happened(v, t) {
  world.on(v, engine, t); const k = v.lane, drop = engine.phase === 'drop', at = drop ? 'all' : k;
  if (v.type === 'layer') audio.layer(k, v.on, drop);
  if (v.type === 'open') ask(k, k === 'flip' ? '' : ASK[k], 5, k === 'steer' ? 'steer' : '');
  if (v.type === 'bar' && v.bar === 1 && engine.phase === 'flip') ask('flip', ASK.flip, 6, 'flip');
  if (v.type === 'hit' && v.grade !== 'auto') { if (k === 'flip') { audio.touch('ting', v.grade === 'perfect' ? 1 : 0.6); buzz(14); } else if (k === 'wind') buzz(8); say(at, v.grade === 'perfect' ? 'Perfect' : v.grade === 'save' ? 'Got it' : v.dt < -0.06 ? 'Early' : v.dt > 0.06 ? 'Late' : 'Good'); }
  if (v.type === 'miss') { audio.touch('thud', 1); buzz(35); say(at, 'Missed'); }
  if (v.type === 'lock' && engine.phase !== 'break') { audio.shot('clunk'); buzz(25); }
  if (v.type === 'wobble') ask('flip', 'Loose! Flick it twice', 60); if (v.type === 'saved') { ask('flip', '', 0); audio.shot('clunk', 0.7); }
  if (v.type === 'break') { audio.rise(v.drop); for (const q of LANES) ask(q, '', 0); ask('flip', 'Press and hold. Let go on the drop.', 4); }
  if (v.type === 'drop') { buzz(60); for (const q of LANES) { audio.layer(q, 1, true); } ask('all', 'One machine now. Follow the brass.', 3); }
  if (v.type === 'clean') say('all', 'Clean drop'); if (v.type === 'end') finish();
}

// Fingers
const paneAt = (x, y) => world.rects.all ? 'all' : LANES.find(k => { const r = world.rects[k]; return r && x >= r.x - 5 && x <= r.x + r.w + 5 && y >= r.y - 5 && y <= r.y + r.h + 5; });
const uses = (f, k) => f.lane === k || f.lane === 'all', live = k => ['play', 'wobble'].includes(engine.lanes[k].state);
$('view').addEventListener('pointerdown', e => { if (mode !== 'play') return; e.preventDefault(); try { $('view').setPointerCapture(e.pointerId); } catch {} const f = { lane: paneAt(e.clientX, e.clientY), x: e.clientX, y: e.clientY, ax: e.clientX, ay: e.clientY, armed: true, at: e.timeStamp }; fingers.set(e.pointerId, f); wind(f, f.x, f.y, audio.time(e.timeStamp)); });
$('view').addEventListener('pointermove', e => {
  const f = fingers.get(e.pointerId); if (!f || mode !== 'play') return; const t = audio.time(e.timeStamp), x = e.clientX, y = e.clientY, dx = x - f.x, dy = y - f.y, ms = Math.max(1, e.timeStamp - f.at), px = f.x, py = f.y; f.x = x; f.y = y; f.at = e.timeStamp;
  if (!f.lane || (f.lane !== 'all' && !live(f.lane)) || (world.rects.all && f.lane !== 'all')) { f.lane = paneAt(x, y); f.ax = x; f.ay = y; }
  if (uses(f, 'steer') && engine.lanes.steer.state === 'play') theta = Math.max(-1.75, Math.min(1.75, theta + dx * 0.0185));
  if (uses(f, 'flip')) {   // a flick is a quick move of about a finger's half width; the next one needs a new touch, a stop, or a turn back
    if (!f.armed && (Math.hypot(dx, dy) / ms < 0.12 || dx * f.fx + dy * f.fy < 0)) { f.armed = true; f.ax = px; f.ay = py; f.since = e.timeStamp; }
    if (f.armed) { if (Math.hypot(dx, dy) / ms < 0.12) { f.ax = x; f.ay = y; } const qx = x - f.ax, qy = y - f.ay, d = Math.hypot(qx, qy); if (d > 20) { f.armed = false; f.fx = qx / d; f.fy = qy / d; engine.flick(t, [f.fx, -f.fy]); } }
  }
  wind(f, x, y, t, px, py);
});
const up = e => { const f = fingers.get(e.pointerId); if (!f) return; fingers.delete(e.pointerId); if (mode === 'play' && !fingers.size) engine.letGo(audio.time(e.timeStamp)); }; for (const n of ['pointerup', 'pointercancel']) $('view').addEventListener(n, up);
function wind(f, x, y, t, px = x, py = y) { if (!uses(f, 'wind') || engine.lanes.wind.state !== 'play') return; const k = f.lane; engine.winding(t, n => { const s = world.spot(k, n); if (!s) return false; const dx = x - px, dy = y - py, l = dx * dx + dy * dy, u = l ? Math.max(0, Math.min(1, ((s.x - px) * dx + (s.y - py) * dy) / l)) : 0; return Math.hypot(px + dx * u - s.x, py + dy * u - s.y) < 40; }); }

// Every picture
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (now - before) / 1000); const gap = now - before; before = now; if (document.hidden) return;
  if (mode === 'play') {
    world.pace(gap); const t = Math.max(lastT, audio.time(now)); lastT = t; shown = t; for (const f of fingers.values()) wind(f, f.x, f.y, t); if (engine.lanes.steer.state !== 'play') theta = engine.own(t); engine.theta = theta; engine.step(t); for (const v of engine.take()) happened(v, t); if (mode !== 'play') return;
    const f = [...fingers.values()].find(q => uses(q, 'wind')), k = world.rects.all ? 'all' : 'wind'; world.layout(engine, t, dt); world.update(t, engine, dt, theta, f && engine.lanes.wind.state === 'play' ? world.finger(k, f.x, f.y) : null); world.draw(t, engine); words();
  } else if (mode === 'title') { shown += dt; idle(shown, dt); }
}
// Behind the title the coin flips by itself.
const calm = new Engine(); calm.lanes.flip.state = 'locked'; let flipped = 0; world.rects = {};
function idle(t, dt) { world.rects = { all: { x: 0, y: 0, w: world.w, h: world.h } }; if (t > flipped) { world.coin.flip(t, t + 1, [Math.sin(t) * 0.5, 1], true); flipped = t + 1.02; } world.coin.update(t, null, false); for (const k of LANES) world.toy[k].group.visible = k === 'flip'; world.coin.group.position.set(0, 0, 0); world.coin.coin.visible = true; world.works.group.visible = world.tc.visible = world.tb.visible = false; const a = world.w / world.h, p = world.pose('flip', a); p.l.y = 1.35; world.set(world.cams.all, p, a); world.bg = world.col.flip; const v = world.works.group; world.r.setScissorTest(false); world.r.setClearColor(world.bg); world.r.clear(); world.fog.near = 90; world.fog.far = 200; world.r.setViewport(0, 0, world.w, world.h); world.r.render(world.scene, world.cams.all); v.visible = false; }

// Pages
const show = id => { for (const k of ['title', 'stop', 'done']) $(k).hidden = k !== id; $('bar').hidden = id !== null; };
const top = () => 42 + (parseFloat(getComputedStyle($('bar')).top) || 0);
async function play(from = 0) {
  const woke = audio.wake(); if (loaded < 1) { $('play').textContent = 'Tuning…'; $('play').disabled = true; await audio.ready; $('play').textContent = 'Play'; $('play').disabled = false; } await woke;
  engine = new Engine(); theta = 0; lastT = -1; shown = -1; fingers.clear(); for (const k in until) until[k] = 0; for (const k in panes) { panes[k].ask.textContent = ''; panes[k].hand.className = 'hand'; } world.coin.fly = null; world.coin.rattle = world.tunnel.hit = -9; world.launch = null; world.frames = []; world.slow = []; world.pins.finger = null; show(null); world.resize(top()); if (from > 0) for (let t = 0; t < from; t += 1 / 120) { for (const n of engine.lanes.flip.notes) if (!n.done && t >= n.t) engine.flick(t, [0, 1]); engine.winding(t, n => t >= n.t); if (engine.lanes.steer.state === 'play') engine.theta = engine.own(t); engine.step(t); }
  world.still(engine); audio.start(from > 0 ? from : 0); if (from > 0) { theta = engine.own(from); for (const v of engine.take()) if (v.type === 'layer') audio.layer(v.lane, v.on); } mode = 'play'; wake();
}
async function pause() { if (mode !== 'play') return; mode = 'pause'; fingers.clear(); $('stopped').textContent = 'Paused at ' + clock(Math.max(0, shown)); $('resume').hidden = $('again').hidden = false; $('resume').textContent = 'Go on'; show('stop'); await audio.pause(); }
async function resume() { if (mode === 'setup') { mode = 'title'; return show('title'); } if (mode !== 'pause') return; mode = 'count'; show(null); $('count').hidden = false; for (const n of [3, 2, 1]) { $('count').textContent = n; await new Promise(r => setTimeout(r, 450)); if (mode !== 'count') return; } $('count').hidden = true; await audio.go(); before = performance.now(); mode = 'play'; }
const shift = d => { const v = Math.max(-300, Math.min(300, Math.round(audio.shift * 1000) + d)); audio.shift = v / 1000; store.set('shift', v); $('shift').textContent = (v > 0 ? '+' : '') + v + ' ms'; }; shift(0);
function finish() {
  mode = 'done'; const r = engine.result(), pc = Math.round(r.score * 100), best = store.get('best', 0); if (pc > best) store.set('best', pc); $('score').textContent = pc + '%';
  $('word').textContent = pc > best && best ? `New best, before ${best}%` : pc >= 95 ? 'The whole band' : pc >= 80 ? 'A tight set' : pc >= 55 ? 'Holding together' : 'Rehearsal';
  $('parts').innerHTML = r.lanes.map(l => `<div><span>${{ flip: 'Drums', steer: 'Bass', wind: 'Melody' }[l.lane]}</span><b><i style="width:${l.share * 100}%;background:${{ flip: '#d4452b', steer: '#2f9092', wind: '#e8dcc3' }[l.lane]}"></i></b><span>${Math.round(l.share * 100)}</span></div>`).join('');
  const at = [...new Set(r.misses.map(t => clock(t)))]; $('notes').textContent = at.length ? `Missed ${r.misses.length}: ${at.slice(0, 7).join(', ')}${at.length > 7 ? ' and later' : ''}` : 'Nothing missed.';
  const f = [...world.frames].sort((a, b) => a - b), mean = f.reduce((a, b) => a + b, 0) / (f.length || 1); $('smooth').textContent = `Version ${VERSION}. ${Math.round(1000 / mean)} pictures a second, slowest ${Math.round(1000 / (f[Math.floor(f.length * 0.99)] || 16))}`;
  const lean = Math.round(r.lean * 100) * 10; $('fix').hidden = Math.abs(lean) < 40; $('fix').textContent = `You flick ${Math.abs(lean)} ms ${lean > 0 ? 'late' : 'early'}. Move the timing`; $('fix').onclick = () => { shift(lean); $('fix').hidden = true; }; show('done');
}
let awake; async function wake() { try { awake = await navigator.wakeLock?.request('screen'); } catch {} }
$('play').onclick = () => play(); $('replay').onclick = () => play(); $('again').onclick = async () => { await audio.go(); play(); }; $('pause').onclick = pause; $('resume').onclick = resume; $('less').onclick = () => shift(-20); $('more').onclick = () => shift(20);
$('setup').onclick = () => { mode = 'setup'; $('stopped').textContent = 'Timing'; $('resume').textContent = 'Done'; $('again').hidden = true; show('stop'); };
$('tunehelp').textContent = 'If the coin lands before you hear the beat, press Later. If it lands after, press Earlier.';
addEventListener('resize', () => { world.resize(mode === 'play' ? top() : world.top); }); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (mode === 'count') { mode = 'play'; $('count').hidden = true; } pause(); } }); addEventListener('contextmenu', e => e.preventDefault());
audio.part = p => { loaded = p; }; $('version').textContent = 'Version ' + VERSION; requestAnimationFrame(frame);
if (web && !test && 'serviceWorker' in navigator) { const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.register('sw.js').catch(() => {}); navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) { const go = () => mode === 'title' ? location.reload() : setTimeout(go, 3000); go(); } }); document.addEventListener('visibilitychange', () => { if (!document.hidden) navigator.serviceWorker.getRegistration().then(r => r?.update()).catch(() => {}); }); }
if (test) window.loopfold = { world, audio, get engine() { return engine; }, get mode() { return mode; }, get t() { return lastT; }, get theta() { return theta; }, finish, play };
