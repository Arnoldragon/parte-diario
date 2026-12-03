/* Parte diario - service worker (uso sin conexión)
   Si actualizás index.html en GitHub, cambiá el número de versión de abajo (v29 -> v30)
   para que los celulares descarguen la versión nueva. */
const PREFIX = 'parte-diario-';          // solo se toca lo que empieza con este nombre (no las cachés de otras apps del mismo sitio)
const CACHE = PREFIX + 'v29';
const ARCHIVOS = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];

/* Guarda en la caché los archivos que falten. Si una caché se borró, se rehace sola cuando hay Internet. */
async function precache() {
  const c = await caches.open(CACHE);
  await Promise.all(ARCHIVOS.map(async u => {
    try {
      if (!(await c.match(u))) {
        const r = await fetch(u, { cache: 'reload' });
        if (r && r.ok) await c.put(u, r);
      }
    } catch (err) { /* sin conexión: se reintenta la próxima vez */ }
  }));
  return c;
}

self.addEventListener('install', e => {
  e.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const SIN_CONEXION = () => new Response(
  '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Parte diario</title>' +
  '<body style="font:16px system-ui;padding:24px;line-height:1.5"><h2>Sin conexión</h2>' +
  '<p>Esta vez la app no encontró su copia guardada. Conectate a Internet y abrila de nuevo: se vuelve a guardar sola y después funciona sin conexión.</p></body>',
  { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
);

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);

    /* Pantalla principal: se abre al instante desde la copia guardada y se actualiza en segundo plano */
    if (req.mode === 'navigate') {
      const cached = await cache.match('index.html');
      const red = fetch('index.html', { cache: 'no-cache' })
        .then(r => { if (r && r.ok) cache.put('index.html', r.clone()); return r; })
        .catch(() => null);
      if (cached) { e.waitUntil(red.then(() => precache())); return cached; }
      const r = await red;
      if (r) { e.waitUntil(precache()); return r; }
      return SIN_CONEXION();
    }

    /* Resto de archivos: copia guardada primero, y se refresca en segundo plano */
    const cached = await cache.match(req, { ignoreSearch: true });
    const red = fetch(req)
      .then(r => { if (r && r.ok && r.type === 'basic') cache.put(req, r.clone()); return r; })
      .catch(() => null);
    if (cached) { e.waitUntil(red); return cached; }
    const r = await red;
    return r || new Response('', { status: 504 });
  })());
});
