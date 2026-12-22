// Offline-Betrieb: alle Dateien werden beim Installieren geladen und danach vom Gerät bedient.
// VERSION und FILES schreibt `npm run stamp`.
const VERSION = '0b1e3030e69b';
const FILES = ["./","manifest.webmanifest","css/app.css","fonts/mono-latin.woff2","fonts/next-latin-ext.woff2","fonts/next-latin.woff2","icons/icon-180.png","icons/icon-192.png","icons/icon-512.png","icons/icon.svg","js/app.js","js/audio.js","js/core/parser.js","js/core/pitch.js","js/core/tab.js","js/core/theory.js","js/core/voicings.js","js/examples.js","js/model.js","js/nav.js","js/store.js","js/ui/chords.js","js/ui/dom.js","js/ui/editor.js","js/ui/icons.js","js/ui/keypanel.js","js/ui/library.js","js/ui/player.js","js/ui/settings.js","js/ui/share.js","js/ui/sheet.js","js/ui/tools.js"];

self.addEventListener('install', e => e.waitUntil(
  caches.open('chords-' + VERSION).then(c => Promise.all(FILES.map(async f => {
    const r = await fetch(new Request(f, { cache: 'reload' }));
    if (!r.ok) throw new Error(f);
    await c.put(f, r);
  }))).then(() => self.skipWaiting()),
));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('chords-') && k !== 'chords-' + VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()),
));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open('chords-' + VERSION).then(async c =>
    (await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })) || fetch(e.request)));
});
