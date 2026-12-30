// The site for the app's tests, with a stand-in for a Newgrounds song page: node android/tests/serve.mjs  (then adb reverse tcp:8123 tcp:8123, and 8124)
import http from 'node:http'; import { readFileSync } from 'node:fs'; const T = { html: 'text/html', js: 'text/javascript', png: 'image/png', webmanifest: 'application/manifest+json' }, song = readFileSync('tests/out/123456_My-Test---Song.wav');   // made by tests/library.mjs
const answer = (q, r) => {
  const p = q.url.split('?')[0];
  if (p.endsWith('/page')) { r.writeHead(200, { 'content-type': 'text/html' }); return r.end('<meta name=viewport content="width=device-width"><h1>Stand-in song</h1><p><a id=ok href=get style="font-size:30px">Download</a>'); }
  if (p.endsWith('/get')) { r.writeHead(302, { location: '/stand-in/123456_Stand-In.mp3?f1' }); return r.end(); }
  if (p.endsWith('.mp3')) { r.writeHead(200, { 'content-type': 'audio/mpeg', 'content-disposition': 'attachment; filename="123456_Stand-In.mp3"', 'content-length': song.length }); let i = 0; const go = () => { if (i >= song.length) return r.end(); r.write(song.subarray(i, i += 1 << 18)); setTimeout(go, 80); }; return go(); }
  const f = p === '/' ? 'index.html' : p.slice(1); try { const b = readFileSync('docs/' + f); r.writeHead(200, { 'content-type': T[f.split('.').pop()] || 'text/plain' }); r.end(b); } catch { r.writeHead(404); r.end(); }
};
for (const port of [8123, 8124]) http.createServer(answer).listen(port, '127.0.0.1');   // 8124 = the stand-in, an address of its own
