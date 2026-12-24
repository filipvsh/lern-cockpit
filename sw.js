/* Lern-Cockpit · Service Worker: App-Shell offline, Daten immer live (Supabase wird nie gecacht)
   GitHub Pages erlaubt dem Browser, jede Datei 10 Minuten lang ungefragt weiterzuverwenden. Direkt nach einem Update käme so die neue
   index.html mit alten js-Dateien zusammen. Darum: beim Installieren alles frisch holen (no-store), danach immer kurz nachfragen, ob sich
   etwas geändert hat (no-cache, bei „nein“ kostet das fast nichts). Bricht das Installieren ab, bleibt die alte Version vollständig liegen. */
const CACHE="lc-v55";
const SHELL=["./","./index.html","./manifest.webmanifest","./icon-192.png","./icon-512.png","./icon-maskable-512.png","./apple-touch-icon.png","./favicon-64.png","./js/engine.js","./js/fr-grammar.js","./js/lesson.js","./js/drill.js","./js/mathe.js","./js/mathekurs.js","./js/mathe-check.js","./js/physik.js","./js/physik-kurs.js","./js/erdkunde.js","./js/englisch.js","./js/kurs-db.js","./js/fr-check.js","./js/api.js","./js/speichern.js","./js/store.js","./js/ai.js","./js/trainer.js","./js/views-learn.js","./js/views-test.js","./js/views-mission.js","./js/views-material.js","./js/views-games.js","./js/deutsch-extrem-data.js","./js/views-deutsch.js","./js/videos.js","./js/grammar-notes.js","./js/views-klausur.js","./js/views-writing.js","./js/views-lesson.js","./js/views-drill.js","./js/views-mathe.js","./js/views-faecher.js","./js/fehler.js","./js/views-checkliste.js","./js/kurs-begriffe.js","./js/views-kurs.js","./js/kurs-buch.js","./js/views-buch.js","./js/kurs-training.js","./js/views-training.js","./js/merken.js","./js/views-merken.js","./js/views-rueckblick.js","./css/buch.css","./css/training.css","./css/vokabeln.css","./js/views-wiederholung.js","./js/motivation.js","./js/push.js","./js/rechner.js","./js/content-packs.js","./js/views-vokabeln.js","./js/app.js"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:"no-store"})))));self.skipWaiting();});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))));self.clients.claim();});
// Gehört die geladene Seite zu dieser Version? Nur dann den Offline-Speicher auffrischen, sonst mischen sich dort alte und neue Dateien
let gleich=false;
self.addEventListener("fetch",e=>{const u=new URL(e.request.url);
 if(u.origin!==location.origin||e.request.method!=="GET")return; // Supabase, KI, Fonts: nie cachen
 if(e.request.mode==="navigate"||SHELL.some(s=>u.pathname.endsWith(s.replace("./","/")))){
  e.respondWith(fetch(e.request.url,{cache:"no-cache",credentials:"same-origin"}).then(async r=>{
   if(!r.ok)throw r.status; // Fehlerseite des Servers: wie ohne Netz
   if(e.request.mode==="navigate")gleich=(await r.clone().text()).includes('APP_VERSION="'+CACHE.slice(4)+'"');
   if(gleich){const cp=r.clone();caches.open(CACHE).then(c=>c.put(e.request,cp)).catch(()=>{});}
   return r;}).catch(()=>caches.match(e.request).then(m=>m||caches.match("./index.html"))));}});
// Push (Edge Function „push-reminder“): Nachricht anzeigen
self.addEventListener("push",e=>{let d={};try{d=e.data?e.data.json():{};}catch(x){d={title:"Lern-Cockpit",body:e.data?e.data.text():""};}
 e.waitUntil(self.registration.showNotification(d.title||"Lern-Cockpit",{body:d.body||"",tag:d.tag||"lc-push",icon:"icon-192.png",badge:"icon-192.png",data:{url:d.url||"#/dashboard"}}));});
// Antippen: offenes Fenster nach vorn holen und zur passenden Seite springen, sonst neu öffnen
self.addEventListener("notificationclick",e=>{e.notification.close();const url=(e.notification.data&&e.notification.data.url)||"#/dashboard";
 e.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then(cs=>{const c=cs.find(x=>"focus" in x);if(c){if("navigate" in c)c.navigate("./"+url).catch(()=>{});return c.focus();}return clients.openWindow("./"+url);}));});
