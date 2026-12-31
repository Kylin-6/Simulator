'use strict';
// Pin each document to its own verified files, even after a worker restart.
const base = new URL(self.registration.scope).pathname;
const maps = new Map();
const mapKey = id => '/__artinx_client/' + id;
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('message', event => {
  if (!event.source || new URL(event.source.url).pathname !== base && new URL(event.source.url).pathname !== base+'index.html' || !event.ports[0]) return;
  event.waitUntil((async () => {
    const id = event.source.id;
    const paths = event.data.paths;
    const index = await caches.open('artinx-clients-v1');
    await index.put(mapKey(id), Response.json(paths));
    maps.set(id, paths);
    event.ports[0].postMessage(true);
    const live = new Set((await self.clients.matchAll()).map(c => mapKey(c.id)));
    for (const key of await index.keys()) {
      if (!live.has(new URL(key.url).pathname)) await index.delete(key);
    }
    for (const key of maps.keys()) if (!live.has(mapKey(key))) maps.delete(key);
    // Only prune when there are no other tabs preparing a different release.
    if (live.size === 1 && live.has(mapKey(id))) {
      const keep = new Set(Object.values(paths));
      const files = await caches.open('artinx-files-v1');
      for (const key of await files.keys()) {
        if (!keep.has(new URL(key.url).pathname)) await files.delete(key);
      }
    }
  })());
});
async function serve(event, path) {
  const id = event.clientId;
  if (!maps.has(id)) {
    const entry = await caches.match(mapKey(id), {cacheName:'artinx-clients-v1'});
    if (!entry) return fetch(event.request);
    maps.set(id, await entry.json());
  }
  const key = maps.get(id)[path];
  const file = key && await caches.match(key, {cacheName:'artinx-files-v1'});
  if (!file) {
    const response=await fetch(event.request);
    if(key&&response.status===200){
      const bytes=await response.clone().arrayBuffer();
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
      if(key==='/__artinx/'+hash)await (await caches.open('artinx-files-v1')).put(key,response.clone()).catch(()=>{});
    }
    return response;
  }
  const range = event.request.headers.get('range');
  if (!range) return file;
  const parts = /^bytes=(\d+)-(\d*)$/.exec(range);
  if (!parts) return fetch(event.request);
  const blob = await file.blob();
  const first = Number(parts[1]), last = parts[2] ? Math.min(Number(parts[2]), blob.size-1) : blob.size-1;
  if (first > last) return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+blob.size}});
  return new Response(blob.slice(first,last+1,blob.type), {status:206,headers:{
    'Accept-Ranges':'bytes','Content-Length':String(last-first+1),
    'Content-Range':'bytes '+first+'-'+last+'/'+blob.size
  }});
}
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.clientId && event.request.method === 'GET' && url.origin === location.origin &&
      (base==='/' ? url.pathname.startsWith('/assets/')||url.pathname.startsWith('/phone/assets/') : url.pathname.startsWith(base)) && event.request.mode!=='navigate' && !url.pathname.endsWith('.html') && !url.searchParams.has('download'))
    event.respondWith(serve(event, url.pathname));
});
