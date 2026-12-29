// La pagina arriva dalla rete quando c'è, così gli aggiornamenti si vedono subito;
// senza rete, o se la rete è lenta, si usa l'ultima copia salvata.
const CACHE = 'battimani-1'
const FILES = ['./', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png']
const PATIENCE = 3000

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (e) => {
  // Lo stesso dominio può ospitare altri siti: si toccano solo le cache di questo.
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('battimani-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()))
})

self.addEventListener('fetch', (e) => {
  const { request } = e
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  const key = request.mode === 'navigate' ? './' : request
  const saved = () => caches.open(CACHE).then((c) => c.match(key))
  const fresh = fetch(request).then(async (r) => {
    if (r.ok) await (await caches.open(CACHE)).put(key, r.clone())
    return r
  })
  e.waitUntil(fresh.catch(() => {}))
  const late = new Promise((ok) => setTimeout(ok, PATIENCE)).then(saved).then((r) => r ?? fresh)
  e.respondWith(Promise.race([fresh, late]).catch(async () => (await saved()) ?? Response.error()))
})
