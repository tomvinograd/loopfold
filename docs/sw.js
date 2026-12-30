// Keeps the game on the device: it opens at once, also with no network. build.mjs writes a new cache name for every change.
const CACHE = 'loopfold-f6f0c3a4889c', FILES = ['./', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(async f => {
  const r = await fetch(new Request(f, { cache: 'reload' })); if (!r.ok) throw new Error(f);
  // The site's servers can still hand out the page before this one for a while. Then try again later.
  if (f === './' && !(await r.clone().text()).includes('content="f6f0c3a4889c"')) throw new Error('old page'); await c.put(f, r);
}))).then(() => self.skipWaiting())));
// Other games live on the same address: only this game's old copies are removed.
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('loopfold-') && k !== CACHE && k !== 'loopfold-in').map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method === 'POST' && new URL(e.request.url).pathname.endsWith('/share')) return e.respondWith(shared(e.request));
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin || new URL(e.request.url).pathname.endsWith('.apk')) return;   // the app is a download, not a page
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
// The phone's Share menu sends a music file or a link here. The file waits in a cache until the page takes it.
async function shared(request) {
  let q = '?shared=1'; try { const f = await request.formData(), file = f.getAll('file').find(x => x && x.size); if (file) await (await caches.open('loopfold-in')).put('song', new Response(file, { headers: { 'x-name': encodeURIComponent(file.name || 'Song') } })); else q = '?' + new URLSearchParams(['text', 'url'].map(k => [k, f.get(k) || ''])); } catch {}
  return Response.redirect(new URL('./' + q, self.registration.scope), 303);
}
