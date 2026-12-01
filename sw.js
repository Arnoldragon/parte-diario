// Service worker de Entrada-Salida: guarda la app para que abra sin internet.
// Si cambiás algún archivo de la app, subí el número de versión (v6 -> v7) para que se actualice.
//
// Importante: GitHub Pages comparte el almacenamiento entre todas las apps del mismo usuario
// (arnoldragon.github.io). Por eso esta app SOLO borra cachés con su propio prefijo y nunca
// toca los de otras apps. Además guarda una segunda copia en IndexedDB: si algo borra la caché,
// la app sigue abriendo sin internet.

const PREFIX = 'entrada-salida-';
const CACHE = PREFIX + 'v6';
const SCOPE_PATH = new URL('./', self.location).pathname;
const FILES = ['index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];
const PATHS = FILES.map((f) => SCOPE_PATH + f);
const INDEX = SCOPE_PATH + 'index.html';

/* ---- Segunda copia en IndexedDB ---- */
const DB_NAME = 'entrada-salida-shell', STORE = 'files';
function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbPut(key, val) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(val, key);
    tx.oncomplete = () => { db.close(); res(); };
    tx.onerror = () => { db.close(); rej(tx.error); };
  });
}
async function idbGet(key) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const q = db.transaction(STORE).objectStore(STORE).get(key);
    q.onsuccess = () => { db.close(); res(q.result); };
    q.onerror = () => { db.close(); rej(q.error); };
  });
}

/* ---- Guardar y buscar archivos de la app ---- */
async function store(path, res) {
  const forCache = res.clone(), forDb = res.clone();
  try { const c = await caches.open(CACHE); await c.put(path, forCache); } catch (e) {}
  try { await idbPut(path, { type: res.headers.get('content-type') || '', body: await forDb.arrayBuffer() }); } catch (e) {}
}
async function lookup(path) {
  try {
    const c = await caches.open(CACHE);
    const hit = await c.match(path);
    if (hit) return hit;
  } catch (e) {}
  try {
    const v = await idbGet(path);
    if (v) {
      const r = new Response(v.body, { status: 200, headers: { 'Content-Type': v.type } });
      try { const c = await caches.open(CACHE); await c.put(path, r.clone()); } catch (e) {}
      return r;
    }
  } catch (e) {}
  return null;
}

/* ---- Ciclo de vida ---- */
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    for (const p of PATHS) {
      try {
        const res = await fetch(new Request(p, { cache: 'reload' }));
        if (res.ok) await store(p, res);
        else if (p === INDEX) throw new Error('No se pudo descargar index.html');
      } catch (err) {
        if (p === INDEX) throw err; // sin index.html no se instala; queda la versión anterior
      }
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    // Solo se borran versiones viejas de ESTA app; nunca cachés de otras apps.
    await Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

/* ---- Respuestas ---- */
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const isNav = req.mode === 'navigate';
  const path = isNav ? INDEX : url.pathname;     // cualquier forma de abrir la página sirve el mismo index
  if (!isNav && !PATHS.includes(path)) return;
  e.respondWith(serve(e, req, path, isNav));
});

async function serve(e, req, path, isNav) {
  const hit = await lookup(path);
  const refresh = fetch(isNav ? new Request(INDEX, { cache: 'no-cache' }) : req)
    .then(async (res) => {
      if (res && res.ok && res.type === 'basic') await store(path, res);
      return res;
    })
    .catch(() => null);
  if (hit) { e.waitUntil(refresh); return hit; }
  const res = await refresh;
  if (res && res.ok) return res;
  if (isNav) {
    return new Response(
      '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<body style="font-family:system-ui;padding:2rem"><h1>Entrada-Salida</h1>' +
      '<p>Para usar la app sin internet, abrila una vez con conexión.</p>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
  return new Response('', { status: 504 });
}
