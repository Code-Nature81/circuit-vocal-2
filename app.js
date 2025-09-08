// app.js — logique principale
'use strict';
// --- Helpers (distance, bearing) ---
function toRad(d){return d*Math.PI/180}
function toDeg(d){return d*180/Math.PI}
function haversineDistance([lat1,lon1],[lat2,lon2]){
const R=6371000; const dLat=toRad(lat2-lat1); const dLon=toRad(lon2-lon1);
const a=Math.sin(dLat/2)**2 +
Math.cos(toRad(lat1))*Math.cos(toRad(lat2))*Math.sin(dLon/2)**2;
return 2*R*Math.asin(Math.sqrt(a));
}
function bearing([lat1,lon1],[lat2,lon2]){
const y=Math.sin(toRad(lon2-lon1))*Math.cos(toRad(lat2));
const x=Math.cos(toRad(lat1))*Math.sin(toRad(lat2)) -
Math.sin(toRad(lat1))*Math.cos(toRad(lat2))*Math.cos(toRad(lon2-lon1));
return (toDeg(Math.atan2(y,x))+360)%360;
}
function cardinalTurn(delta){ // delta in degrees (-180..180)
if (delta>135 || delta<-135) return 'fait demi-tour';
if (delta>45) return 'tournez à droite fortement';
if (delta>15) return 'tournez à droite';
if (delta<-45) return 'tournez à gauche fortement';
if (delta<-15) return 'tournez à gauche';
return 'continuez tout droit';
}
// --- Map init ---
const map = L.map('map', {zoomControl: false}).setView([48.8566,2.3522], 13);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:
19, attribution: '© OpenStreetMap'}).addTo(map);
// UI elements
const status = id('status');
const btnStart = id('btn-start-route');
const btnToggleGuidance = id('btn-toggle-guidance');
const gpxInput = id('gpx-input');
const btnVoiceSettings = id('btn-voice-settings');
const voiceModal = id('voice-modal');
const voiceSelect = id('voice-select');
const voiceRate = id('voice-rate');
const voiceVolume = id('voice-volume');
const voiceTest = id('voice-test');
const voiceClose = id('voice-close');
const btnDownloadGpx = id('btn-download-gpx');
const editBar = id('edit-bar');
const btnEditToggle = id('btn-edit-toggle');
// Layer for route
let routeLayer = L.polyline([], {color:'red',weight:6}).addTo(map);
let editable = false;
let drawControl = null;
// Geolocation marker
let positionMarker = null;
let positionCircle = null;
// Guidance state
let guiding = false;
let guidanceInterval = null;
let currentTargetIndex = 0;
let lastSpoken = 0;
// Speech settings
let speechVoices = [];
let selectedVoice = null;
let speechRate = 1;
let speechVol = 1;
// Boot
registerServiceWorker();
initUI();
loadVoices();
startGeolocation();
function id(x){return document.getElementById(x)}
function initUI(){
// Draw control for adding route points
const drawOptions = {draw:{polyline:true, polygon:false, circle:false,
rectangle:false, marker:false, circlemarker:false}, edit:{featureGroup:
L.featureGroup().addTo(map)}};
drawControl = new L.Control.Draw(drawOptions);
map.addControl(drawControl);

map.on(L.Draw.Event.CREATED, function(e){
const layer = e.layer;
if (e.layerType === 'polyline'){
const latlngs = layer.getLatLngs();
routeLayer.setLatLngs(latlngs);
map.addLayer(routeLayer);
}
});
// Buttons
btnStart.addEventListener('click', ()=>{ routeLayer.setLatLngs([]);
currentTargetIndex=0; updateStatus('Route réinitialisée'); });
btnToggleGuidance.addEventListener('click', toggleGuidance);
btnVoiceSettings.addEventListener('click',
()=>voiceModal.classList.remove('hidden'));
voiceClose.addEventListener('click',
()=>voiceModal.classList.add('hidden'));
voiceTest.addEventListener('click',
()=>speakText('Test de la voix. Tournez à droite dans 200 mètres.'));
gpxInput.addEventListener('change', handleGpxImport);
btnDownloadGpx.addEventListener('click', exportGPX);
// Editing bar basic (toggling Leaflet.EditMode)
btnEditToggle.addEventListener('click', ()=>{
editable = !editable; btnEditToggle.textContent = editable ? 'Désactiverédition' : 'Activer édition';
routeLayer.editing[editable ? 'enable' : 'disable']?.();
});
// Make route layer editable using Leaflet.Edit plugin compatibility
// If editing not available, provide simple dragging of markers (fallback)
try{ routeLayer.enableEdit && routeLayer.enableEdit(); }catch(e){}
// Big mobile-friendly map tap to add points
map.on('click', function(e){
// if user is in draw mode, ignore
if (document.querySelector('.leaflet-draw-draw-polyline.leafletcontrol') ) return;
const pts = routeLayer.getLatLngs(); pts.push(e.latlng);
routeLayer.setLatLngs(pts);
});
}
function updateStatus(s){ status.textContent = s; setTimeout(()=>{ if
(status.textContent===s) status.textContent=''; },4000); }
// --- Geolocation ---
function startGeolocation(){
    if (!navigator.geolocation) { updateStatus('Géo non supportée'); return; }
navigator.geolocation.watchPosition(pos=>{
map.on(L.Draw.Event.CREATED, function(e){
const layer = e.layer;
if (e.layerType === 'polyline'){
const latlngs = layer.getLatLngs();
routeLayer.setLatLngs(latlngs);
map.addLayer(routeLayer);
}
})});
// Buttons
btnStart.addEventListener('click', ()=>{ routeLayer.setLatLngs([]);
currentTargetIndex=0; updateStatus('Route réinitialisée'); });
btnToggleGuidance.addEventListener('click', toggleGuidance);
btnVoiceSettings.addEventListener('click',
()=>voiceModal.classList.remove('hidden'));
voiceClose.addEventListener('click',
()=>voiceModal.classList.add('hidden'));
voiceTest.addEventListener('click',
()=>speakText('Test de la voix. Tournez à droite dans 200 mètres.'));
gpxInput.addEventListener('change', handleGpxImport);
btnDownloadGpx.addEventListener('click', exportGPX);
// Editing bar basic (toggling Leaflet.EditMode)
btnEditToggle.addEventListener('click', ()=>{
editable = !editable; btnEditToggle.textContent = editable ? 'Désactiverédition' : 'Activer édition';
routeLayer.editing[editable ? 'enable' : 'disable']?.();
});
// Make route layer editable using Leaflet.Edit plugin compatibility
// If editing not available, provide simple dragging of markers (fallback)
try{ routeLayer.enableEdit && routeLayer.enableEdit(); }catch(e){}
// Big mobile-friendly map tap to add points
map.on('click', function(e){
// if user is in draw mode, ignore
if (document.querySelector('.leaflet-draw-draw-polyline.leafletcontrol') ) return;
const pts = routeLayer.getLatLngs(); pts.push(e.latlng);
routeLayer.setLatLngs(pts);
});
}
function updateStatus(s){ status.textContent = s; setTimeout(()=>{ if
(status.textContent===s) status.textContent=''; },4000); }
// --- Geolocation ---
function startGeolocation(){
if (!navigator.geolocation) { updateStatus('Géo non supportée'); return; }
navigator.geolocation.watchPosition(pos=>{
const lat = pos.coords.latitude, lon = pos.coords.longitude;
const latlng = [lat,lon];
if (!positionMarker){ positionMarker = L.marker(latlng, {icon:
L.circleMarker(latlng,{radius:8}).options}).addTo(map); positionCircle =
L.circle(latlng,{radius:pos.coords.accuracy || 15,
color:'#2b9cff',fillColor:'#2b9cff',fillOpacity:0.12}).addTo(map); }
positionMarker.setLatLng(latlng); positionCircle.setLatLng(latlng);
positionCircle.setRadius(pos.coords.accuracy || 15);
if (!map._userMoved) map.setView(latlng, 17);
if (guiding) computeGuidance(latlng);
}, err=>{ console.error(err); updateStatus('Géo erreur: '+err.message); },
{enableHighAccuracy:true, maximumAge:1000});
}
// --- Guidance ---
function toggleGuidance(){
guiding = !guiding; btnToggleGuidance.textContent = guiding ? 'Arrêterguidage' : 'Démarrer guidage';
if (guiding){ updateStatus('Guidage démarré'); currentTargetIndex = 1; }
else { updateStatus('Guidage arrêté'); }
}
function computeGuidance(userLatLng){
const pts = routeLayer.getLatLngs(); if (!pts || pts.length<2) return;
// find nearest segment index ahead
let bestIdx = null; let bestDist = Infinity; let distToPoint=Infinity;
for (let i=0;i<pts.length-1;i++){
// distance to node i+1
const d = haversineDistance([userLatLng.lat,userLatLng.lng],
[pts[i+1].lat, pts[i+1].lng]);
if (d < bestDist){ bestDist = d; bestIdx = i+1; distToPoint=d; }
}
if (bestIdx===null) return;
currentTargetIndex = bestIdx;
const target = pts[bestIdx];
const dist = distToPoint; // meters
// compute bearing to target and compare with route bearing
const userPos = [userLatLng.lat, userLatLng.lng];
const nextPos = [target.lat, target.lng];
const bToTarget = bearing(userPos, nextPos);
const segBearing = bestIdx<pts.length-1 ?
bearing([pts[bestIdx-1].lat,pts[bestIdx-1].lng],[target.lat,target.lng]) :
bToTarget;
let delta = ((segBearing - bToTarget + 540)%360)-180; // difference
const turn = cardinalTurn(delta);
// fetch street name from Nominatim for nicer instruction (async)
fetchStreetName(target.lat, target.lng).then(street=>{
const streetText = street ? `sur ${street}` : '';
const humanDistance = dist>1000? `${(dist/1000).toFixed(1)}
kilomètres` : `${Math.round(dist)} mètres`;
const pre = dist>50 ? `Dans ${humanDistance}, ` : '';
const instr = `${pre}${turn} ${streetText}`.replace(/\s+/g,' ').trim();
// Throttle speaking (minimum 2.5s between utterances)
const now = Date.now();
if (now - lastSpoken > 2000){ speakText(instr); lastSpoken = now; }
updateStatus(instr);
}).catch(err=>{ console.warn(err); });
}
async function fetchStreetName(lat, lon){
try{
const url = `https://nominatim.openstreetmap.org/reverse?
format=jsonv2&lat=${lat}&lon=${lon}`;
const res = await fetch(url, {headers: {'Accept-Language':'fr'}});
if (!res.ok) return null;
const j = await res.json();
// try road, then neighbourhood
return j.address?.road || j.address?.pedestrian || j.address?.footway ||
j.address?.residential || j.address?.neighbourhood || j.name || null;
}catch(e){ return null; }
}
// --- Speech (SSML-like) ---
function loadVoices(){
function populate(){
speechVoices = speechSynthesis.getVoices();
voiceSelect.innerHTML = '';
speechVoices.forEach((v,i)=>{
const opt = document.createElement('option'); opt.value=i;
opt.textContent = `${v.name} — ${v.lang}`; voiceSelect.appendChild(opt);
});
// choose a french voice if present
const fr = speechVoices.find(v=>v.lang.startsWith('fr')) ||
speechVoices[0];
selectedVoice = fr; if (fr) {
const idx = speechVoices.indexOf(fr); voiceSelect.value = idx;
}
}
populate(); if (speechSynthesis.onvoiceschanged!==undefined)
speechSynthesis.onvoiceschanged = populate;
voiceSelect.addEventListener('change', ()=>{ selectedVoice =
speechVoices[+voiceSelect.value]; });
voiceRate.addEventListener('input', ()=>{ speechRate =
+voiceRate.value; });
voiceVolume.addEventListener('input', ()=>{ speechVol =
+voiceVolume.value; });
}
function speakText(text){
if (!('speechSynthesis' in window)) return;
// support simple '<break time="200ms">' tokens to emulate SSML
const parts = text.split(/<break time="(\d+)ms">/i).filter(Boolean);
// parts will be alternating text and numbers if regex captured — adjust
const queue = [];
for (let i=0;i<parts.length;i++){
if (/^\d+$/.test(parts[i])){ queue.push({pause:parseInt(parts[i],10)}); }
else queue.push({text:parts[i]});
}
// speak sequentially
(async ()=>{
for (const item of queue){
if (item.pause){ await new Promise(r=>setTimeout(r,item.pause));
continue; }
const u = new SpeechSynthesisUtterance(item.text);
if (selectedVoice) u.voice = selectedVoice;
u.rate = speechRate; u.volume = speechVol; u.lang =
selectedVoice?.lang || 'fr-FR';
await new Promise(res=>{ u.onend = res; speechSynthesis.speak(u); });
}
})();
}
// --- GPX import/export ---
function handleGpxImport(ev){
const f = ev.target.files[0]; if (!f) return; const reader = new
FileReader();
reader.onload = e=>{
try{
const parser = new DOMParser(); const xml =
parser.parseFromString(e.target.result,'application/xml');
const trkpts = xml.querySelectorAll('trkpt');
if (trkpts.length){
const pts =
Array.from(trkpts).map(n=>L.latLng(parseFloat(n.getAttribute('lat')),
parseFloat(n.getAttribute('lon'))));
routeLayer.setLatLngs(pts); map.fitBounds(routeLayer.getBounds());
updateStatus('GPX importé');
} else {
// fallback parse <rtept>
const rtepts = xml.querySelectorAll('rtept');
if (rtepts.length){ const pts =
Array.from(rtepts).map(n=>L.latLng(parseFloat(n.getAttribute('lat')),
parseFloat(n.getAttribute('lon')))); routeLayer.setLatLngs(pts);
map.fitBounds(routeLayer.getBounds()); updateStatus('GPX importé'); }
else updateStatus('Aucun point GPX trouvé');
}
}catch(err){ updateStatus('Erreur lecture GPX'); console.error(err); }
};
reader.readAsText(f);
}
function exportGPX(){
const pts = routeLayer.getLatLngs(); if (!pts.length){
updateStatus('Rien à exporter'); return; }
const now = new Date().toISOString();
const trkseg = pts.map(p=>` <trkpt lat="${p.lat}" lon="${p.lng}"></
trkpt>`).join('\n');
const gpx = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1"
creator="PWA-Leaflet-Route">\n <metadata><time>${now}</time></metadata>\n
<trk><name>Trace exportée</name>\n <trkseg>\n${trkseg}\n </trkseg>\n </
trk>\n</gpx>`;
const blob = new Blob([gpx], {type:'application/gpx+xml'});
const url = URL.createObjectURL(blob); const a =
document.createElement('a'); a.href = url; a.download = 'trace.gpx';
a.click(); URL.revokeObjectURL(url);
}
// --- Service worker registration ---
function registerServiceWorker(){
if ('serviceWorker' in navigator){ navigator.serviceWorker.register('/service-worker.js').then(()=>console.log('SWregistered')).catch(e=>console.warn('SW registration failed',e)); }
}
// --- Utilities ---
// (none)