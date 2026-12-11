const CACHE='snapdish-mobile-100-rc1';
const APP=['./','./index.html','./app.js','./barcode.js','./style.css','./bootstrap.mjs','./cloud-auth.mjs','./mobile-api.mjs','./product.mjs','./logic.mjs','./recipes.mjs','./online-recipes.mjs','./manifest.webmanifest','./privacy.html','./support.html','./icon-192.png','./icon-512.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(APP)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('snapdish-mobile-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==location.origin)return;
 const appURLs=APP.map(p=>new URL(p,self.registration.scope).href);
 if(!appURLs.includes(url.href)&&event.request.mode!=='navigate')return;
 event.respondWith(caches.match(event.request,{ignoreSearch:event.request.mode==='navigate'}).then(cached=>cached||fetch(event.request).catch(()=>event.request.mode==='navigate'?caches.match('./index.html'):Response.error())));
});
