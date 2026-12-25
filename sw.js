'use strict';
/* =====================================================================
   Service worker: a small script that the browser keeps, so the game opens without internet.

   With internet, the game always comes from the server. This is important for playing with friends:
   everybody needs the same version. The saved copy is only for when the server does not answer.
   After each start with internet, the whole copy is saved again, so there is no version number to change here.

   A new file in the game? Add it to FILES.
   ===================================================================== */
const CACHE = 'twin-beacons';
const FILES = [
  './', 'manifest.webmanifest', 'css/style.css', 'css/mobile.css',
  'fonts/fonts.css', 'fonts/cabin-latin.woff2', 'fonts/cabin-latin-ext.woff2', 'fonts/limelight-latin.woff2', 'fonts/limelight-latin-ext.woff2',
  'fonts/oswald-latin.woff2', 'fonts/oswald-latin-ext.woff2', 'fonts/oswald-cyrillic.woff2',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/data.js', 'js/game.js', 'js/twin.js', 'js/street.js', 'js/park.js', 'js/bots.js', 'js/orders.js', 'js/audio.js', 'js/post.js', 'js/world.js', 'js/units.js',
  'js/juice.js', 'js/forest.js', 'js/portraits.js', 'js/ui.js', 'js/relay.js', 'js/net.js', 'js/lag.js', 'js/pwa.js', 'js/main.js',
];
const PATIENCE = 5000;         // ms to wait for the server before the saved copy opens

// All files or none: addAll saves nothing if one file fails, so the copy never mixes two versions.
const saveCopy = async () => (await caches.open(CACHE)).addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })));
const saved = async request => (await caches.open(CACHE)).match(request, { ignoreSearch: true });

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(saveCopy()); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

const fromCopy = new Set();    // pages that opened from the saved copy. Their other files come from there too
async function openPage(e) {
  const home = await saved('./'), stop = new AbortController();
  const timer = home && setTimeout(() => stop.abort(), PATIENCE);
  try {
    const answer = await fetch(e.request.url, { cache: 'no-cache', signal: stop.signal });
    if (answer.status >= 500 && home) throw new Error('server');
    if (answer.ok) e.waitUntil(saveCopy().catch(() => {}));      // no internet now? The old copy stays
    return answer;
  } catch (err) {
    if (!home) throw err;
    fromCopy.add(e.resultingClientId);
    return home;
  } finally { clearTimeout(timer); }
}
// GitHub Pages lets a browser use a file for 10 minutes without asking again. Then a refresh could mix old and new files, so we do not allow it.
function askAgain(answer) {
  if (!answer || !answer.ok) return answer;
  const headers = new Headers(answer.headers); headers.set('cache-control', 'no-cache');
  return new Response(answer.body, { status: answer.status, statusText: answer.statusText, headers });
}
async function findFile(e) {
  if (fromCopy.has(e.clientId)) return (await saved(e.request)) || fetch(e.request);
  try { return await fetch(e.request, { cache: 'no-cache' }); }      // no-cache: ask the server if the file is still the newest
  catch (err) { const copy = await saved(e.request); if (copy) return copy; throw err; }
}
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  if (e.request.mode !== 'navigate') e.respondWith(findFile(e).then(askAgain));
  else if (url.pathname === new URL('./', self.registration.scope).pathname || url.pathname.endsWith('/index.html')) e.respondWith(openPage(e));
});
