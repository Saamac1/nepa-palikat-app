// Service worker: editori toimii ilman verkkoa. Omat tiedostot haetaan ensin verkosta (päivitykset
// näkyvät heti) ja välimuistista vain verkon puuttuessa; versioitu three.js suoraan välimuistista.
const CACHE = 'nepa-v1';
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/';
const FILES = [
  './', 'style.css', 'main.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'lib/nepa_palikat.glb', 'lib/nepa_palikat.json', 'lib/c64_paletti.json', 'lib/maailma_esimerkki.json',
  THREE_URL + 'build/three.module.js',
  THREE_URL + 'examples/jsm/loaders/GLTFLoader.js',
  THREE_URL + 'examples/jsm/controls/OrbitControls.js',
  THREE_URL + 'examples/jsm/utils/BufferGeometryUtils.js',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('nepa-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (e.request.url.startsWith(THREE_URL)) {
    e.respondWith(caches.match(e.request.url).then((r) => r ?? fetch(e.request)));
    return;
  }
  if (url.origin !== location.origin) return;
  url.search = '';                                           // ?v=… ei tee omaa kopiotaan
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok && r.status === 200) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(url.href, copy))); }
    return r;
  }).catch(async () => (await caches.match(url.href)) ?? Response.error()));
});
