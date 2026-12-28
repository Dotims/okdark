// answers swapped.css with a sheet of another origin that the page may use but not read
const other = new URL(location.href).searchParams.get('other');
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  if (new URL(event.request.url).pathname.endsWith('/swapped.css')) {
    event.respondWith(fetch(`${other}/opaque/foreign.css`, { mode: 'no-cors' }));
  }
});
