// The game host already serves ETags. CacheStorage also works for exports too
// large for a browser's HTTP cache. No classroom HTML, bundles or save data here.
const name = 'hewang-runtime-v1';
const urls = new Set(['index.pck','index.wasm'].map(s => new URL(s,self.registration.scope).href));
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !urls.has(request.url) || request.headers.has('range')) return;
  let commit;
  const response = (async () => {
    let storage, cached;
    try {
      storage = await caches.open(name);
      cached = await storage.match(request.url);
    } catch {
      return fetch(request);
    }
    const etag = cached?.headers.get('etag');
    const headers = new Headers(request.headers);
    if (etag) headers.set('If-None-Match',etag);
    // Always ask the server. An old data pack and a newer WebAssembly binary
    // must never be combined, even if the network is temporarily unavailable.
    const fresh = await fetch(request,{headers,cache:'no-store'});
    if (cached && fresh.status === 304) return cached;
    if (fresh.status === 200 && fresh.headers.has('etag') && !fresh.redirected &&
        !/no-store|private/i.test(fresh.headers.get('cache-control') || '')) {
      commit = storage.put(request.url,fresh.clone()).catch(()=>{});
    } else if (cached && fresh.status === 200) {
      commit = storage.delete(request.url).catch(()=>{});
    }
    return fresh;
  })();
  event.respondWith(response);
  event.waitUntil(response.then(()=>commit,()=>{}));
});
