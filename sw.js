// Service worker CinéADN — installabilité PWA, sans jamais servir
// une ancienne version en silence (bug du 13/12/2026 : Yoann bloqué
// sur une vieille version en cache, perte de données à la clé).
//
// Stratégie :
// - Page (navigation) : RÉSEAU D'ABORD, toujours. Le cache ne sert
//   qu'en secours hors-ligne, avec la dernière version reçue.
// - Fichiers du site (même origine) : réseau d'abord aussi, cache
//   en secours. Aucun contenu périmé quand le réseau répond.
// - Vérifications de version (_vcheck, _fresh, appv) : réseau seul,
//   jamais de cache, pour que le bandeau de mise à jour voie la
//   vraie version servie.
// - Tout le reste (TMDB, GitHub API, fonts, images externes) :
//   pas d'interception du tout.
// - Aucune touche aux données localStorage de l'appli.
const CACHE_NAME = 'cineadn-pwa-v30';
const OFFLINE_URLS = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    for (const u of OFFLINE_URLS) {
      try {
        const resp = await fetch(u, { cache: 'reload' });
        if (resp && resp.ok) await cache.put(u, resp);
      } catch (e) { /* hors-ligne à l'installation : on réessaiera au fetch */ }
    }
  })());
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return; // externe : pas d'interception

  // Vérification de version / rechargement forcé : réseau seul.
  if (url.searchParams.has('_vcheck') || url.searchParams.has('_fresh') || url.searchParams.has('appv')) {
    event.respondWith(fetch(req, { cache: 'no-store' }));
    return;
  }

  // Navigation et fichiers du site : réseau d'abord, cache en secours.
  event.respondWith((async () => {
    try {
      const fresh = await fetch(req, { cache: 'no-cache' });
      if (fresh && fresh.ok) {
        const copy = fresh.clone();
        const cache = await caches.open(CACHE_NAME);
        cache.put(req, copy.clone()).catch(() => {});
        if (req.mode === 'navigate') {
          cache.put('./index.html', copy.clone()).catch(() => {});
          cache.put('./', copy).catch(() => {});
        }
      }
      return fresh;
    } catch (e) {
      const cache = await caches.open(CACHE_NAME);
      const cached = (await cache.match(req, { ignoreSearch: true }))
        || (req.mode === 'navigate' ? await cache.match('./index.html') : null)
        || (req.mode === 'navigate' ? await cache.match('./') : null);
      if (cached) return cached;
      throw e;
    }
  })());
});
