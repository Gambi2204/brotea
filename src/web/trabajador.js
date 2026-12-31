// Guarda la aplicación para que abra sin internet. Los datos no pasan por aquí: los maneja sinConexion.ts.
const VERSION = '__VERSION__', ARCHIVOS = __ARCHIVOS__;
const CACHE = `brotea-${VERSION}`;

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' })));
  // Durante una publicación podría llegar la página anterior: mejor reintentar que mezclar versiones.
  const pagina = await (await cache.match('/')).text();
  if (!ARCHIVOS.some((a) => a.endsWith('.js') && pagina.includes(a))) { await caches.delete(CACHE); throw new Error('Versiones distintas'); }
  await self.skipWaiting();
})()));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const c of await caches.keys()) if (c.startsWith('brotea-') && c !== CACHE) await caches.delete(c);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /^\/(api|auth|entrada)\//.test(u.pathname)) return;
  if (e.request.mode === 'navigate') {
    // Primero la red, para abrir siempre lo último; si no responde, la copia.
    e.respondWith(fetch(e.request, { signal: AbortSignal.timeout(4000) }).catch(async () =>
      (await caches.match(u.pathname === '/privacidad' ? '/privacidad' : '/')) ?? Response.error()));
  } else e.respondWith(caches.match(u.pathname).then((r) => r ?? fetch(e.request)));
});
