/* Service worker: guarda os ficheiros da app no telemóvel para que
   abra rapidamente e funcione sem internet. */
const VERSION = 'db-v1.30.0';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/styles.css', './css/perola.css',
  './js/storage.js', './js/calc.js', './js/seed-plans.js', './js/seed-foods.js', './js/ui.js', './js/food.js', './js/kitchen.js', './js/training.js', './js/habits.js', './js/challenges.js', './js/stats.js', './js/calendar.js', './js/work.js', './js/todos.js', './js/agenda.js', './js/journal.js', './js/books.js', './js/life.js', './js/sync-config.js', './js/sync.js', './js/extcal.js', './js/whoop-config.js', './js/whoop.js', './js/whoop-import.js', './js/app.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/* Primeiro tenta a internet (para receber logo as atualizações);
   sem internet, usa a cópia guardada no telemóvel. */
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // Só os ficheiros da própria app e as letras; dados de outros servidores (WHOOP) nunca ficam guardados
  const u = new URL(e.request.url);
  if (u.origin !== self.location.origin && !/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) return;
  e.respondWith(
    // cache 'no-cache': pergunta sempre ao servidor se há versão nova (evita ficar presa numa versão antiga)
    fetch(e.request, { cache: 'no-cache' }).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)).catch(() => {}); }
      return res;
    }).catch(() => caches.match(e.request).then(hit => hit || caches.match('./index.html')))
  );
});
