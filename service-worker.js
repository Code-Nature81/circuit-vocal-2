// Simple service worker for PWA offline caching
const CACHE_NAME = 'pwa-leaflet-route-v1';
const ASSETS = [
'/', '/index.html', '/styles.css', '/app.js', '/manifest.json',
'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
'https://unpkg.com/leaflet-draw@1.0.4/dist/leaflet.draw.css',
'https://unpkg.com/leaflet-draw@1.0.4/dist/leaflet.draw.js'
];
self.addEventListener('install', ev=>{
self.skipWaiting();
ev.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(ASSETS)));
});
self.addEventListener('activate', ev=>{
ev.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', ev=>{
const url = new URL(ev.request.url);
// fallback to network for Nominatim reverse requests to keep up-to-date
if (url.hostname.includes('nominatim.openstreetmap.org')) return;
ev.respondWith(caches.match(ev.request).then(cached=>cached ||
fetch(ev.request).then(resp=>{
// put in cache for future
return caches.open(CACHE_NAME).then(cache=>{ cache.put(ev.request,
resp.clone()); return resp; });
}).catch(()=>caches.match('/index.html'))));
});