const CACHE='freewave-v8';
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    const shell=await fetch('./index.html',{cache:'reload'});
    if(!shell.ok)throw new Error('Freewave shell unavailable');
    const html=await shell.clone().text();
    const files=[...html.matchAll(/(?:src|href)="([\w./-]+\.(?:js|css)(?:\?v=\d+)?)"/g)].map(m=>m[1]);
    await cache.addAll([...new Set(files),'./manifest.webmanifest','./assets/logo.png','./assets/moonlight.webp']);
    await cache.put('./index.html',shell);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(k=>k.startsWith('freewave-v')&&k!==CACHE).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==location.origin||url.pathname.startsWith('/api/'))return;
  const home=req.mode==='navigate' && ['/', '/index.html'].includes(url.pathname);
  if(!home&&!/\.(js|css|jpg|png|webp|webmanifest|json)$/.test(url.pathname))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const key=home?'./index.html':req;
    try{
      const response=await fetch(req);
      if(response.ok&&response.status===200)await cache.put(key,response.clone()).catch(()=>{});
      return response;
    }catch{
      return await cache.match(key)||Response.error();
    }
  })());
});
