const CACHE='biblioteca-offline-__VERSION__';
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const manifest=await (await fetch('/offline-assets.json',{cache:'no-store'})).json();
  const cache=await caches.open(CACHE);await cache.addAll(manifest);await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith('biblioteca-offline-')&&key!==CACHE)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  // Nunca cachear API, POST, Keycloak, tokens ni respuestas autenticadas.
  if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;
  if(event.request.mode==='navigate'){
    event.respondWith(fetch(event.request).catch(async()=>{const cache=await caches.open(CACHE);return await cache.match('/')||Response.error();}));return;
  }
  if(url.pathname.startsWith('/assets/')||url.pathname.startsWith('/modules/'))event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    try{
      const fresh=await fetch(event.request,{cache:'no-cache'});
      if(fresh.ok)await cache.put(url.pathname,fresh.clone());
      return fresh;
    }catch{
      return await cache.match(url.pathname)||Response.error();
    }
  })());
});
self.addEventListener('sync',event=>{if(event.tag==='access-sync')event.waitUntil((async()=>{
  for(const client of await self.clients.matchAll({type:'window'}))client.postMessage({type:'SYNC_ACCESS'});
})());});
