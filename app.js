'use strict';

// --- Utilitaires géo ---
function toRad(d){return d*Math.PI/180}
function toDeg(d){return d*180/Math.PI}
function haversineDistance([lat1,lon1],[lat2,lon2]){
  const R=6371000; const dLat=toRad(lat2-lat1); const dLon=toRad(lon2-lon1);
  const a=Math.sin(dLat/2)**2 + Math.cos(toRad(lat1))*Math.cos(toRad(lat2))*Math.sin(dLon/2)**2;
  return 2*R*Math.asin(Math.sqrt(a));
}
function bearing([lat1,lon1],[lat2,lon2]){
  const y=Math.sin(toRad(lon2-lon1))*Math.cos(toRad(lat2));
  const x=Math.cos(toRad(lat1))*Math.sin(toRad(lat2)) - Math.sin(toRad(lat1))*Math.cos(toRad(lat2))*Math.cos(toRad(lon2-lon1));
  return (toDeg(Math.atan2(y,x))+360)%360;
}
function cardinalTurn(delta){
  if (delta>135 || delta<-135) return 'fait demi-tour';
  if (delta>45) return 'tournez à droite fortement';
  if (delta>15) return 'tournez à droite';
  if (delta<-45) return 'tournez à gauche fortement';
  if (delta<-15) return 'tournez à gauche';
  return 'continuez tout droit';
}

// --- Carte ---
const map = L.map('map', {zoomControl: false}).setView([48.8566,2.3522], 13);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom: 19, attribution: '© OpenStreetMap'}).addTo(map);

// UI
const status = id('status');
const gpsAccuracyEl = id('gps-accuracy');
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
const btnFollow = id('btn-follow');

// Layers
let routeLayer = L.polyline([], {color:'red',weight:6}).addTo(map);
let positionMarker = null;
let positionCircle = null;

// État
let guiding=false; let following=true; let lastSpoken=0;
let speechVoices=[]; let selectedVoice=null; let speechRate=1; let speechVol=1;

// Init
registerServiceWorker();
initUI();
loadVoices();
startGeolocation();

function id(x){return document.getElementById(x)}

function initUI(){
  btnStart.addEventListener('click', ()=>{ routeLayer.setLatLngs([]); updateStatus('Route réinitialisée'); });
  btnToggleGuidance.addEventListener('click', ()=>{ guiding=!guiding; updateStatus(guiding?'Guidage ON':'Guidage OFF'); });
  btnVoiceSettings.addEventListener('click', ()=>voiceModal.classList.remove('hidden'));
  voiceClose.addEventListener('click', ()=>voiceModal.classList.add('hidden'));
  voiceTest.addEventListener('click', ()=>speakText('Test de la voix. Tournez à droite dans 200 mètres.'));
  gpxInput.addEventListener('change', handleGpxImport);
  btnFollow.addEventListener('click', ()=>{ following=!following; updateStatus(following?'Suivi activé':'Suivi désactivé'); });

  map.on('click', e=>{
    const pts = routeLayer.getLatLngs();
    pts.push(e.latlng);
    routeLayer.setLatLngs(pts);
  });
}

function updateStatus(s){ status.textContent=s; setTimeout(()=>{if(status.textContent===s)status.textContent='';},4000); }

// --- Géolocalisation ---
function startGeolocation(){
  if (!navigator.geolocation) { updateStatus('Pas de GPS'); return; }
  navigator.geolocation.watchPosition(pos=>{
    const lat=pos.coords.latitude, lon=pos.coords.longitude, acc=pos.coords.accuracy;
    gpsAccuracyEl.textContent=`Précision : ${Math.round(acc)} m`;
    const latlng=[lat,lon];
    if (!positionMarker){
      positionMarker=L.circleMarker(latlng,{radius:8,color:'#2b9cff',fillColor:'#2b9cff',fillOpacity:1}).addTo(map);
      positionCircle=L.circle(latlng,{radius:acc,color:'#2b9cff',fillColor:'#2b9cff',fillOpacity:0.1}).addTo(map);
    }
    positionMarker.setLatLng(latlng);
    positionCircle.setLatLng(latlng).setRadius(acc);
    if (following) map.setView(latlng,17);
    if (guiding) computeGuidance(latlng);
  }, err=>{ updateStatus('Erreur GPS: '+err.message); }, {enableHighAccuracy:true, maximumAge:0, timeout:5000});
}

// --- Guidage vocal ---
async function computeGuidance(user){
  const pts=routeLayer.getLatLngs(); if(pts.length<2) return;
  let closestIdx=0; let minDist=1e9;
  pts.forEach((p,i)=>{ const d=haversineDistance([user[0],user[1]],[p.lat,p.lng]); if(d<minDist){minDist=d;closestIdx=i;} });
  if(closestIdx>=pts.length-1) return;
  const nextPt=pts[closestIdx+1];
  const dist=haversineDistance(user,[nextPt.lat,nextPt.lng]);
  const brg=bearing(user,[nextPt.lat,nextPt.lng]);
  const now=Date.now();
  if(dist<20){ if(now-lastSpoken>5000){speakText('Vous avez atteint un point du parcours'); lastSpoken=now;} return; }
  if(dist<300 && now-lastSpoken>10000){
    const prevBrg=bearing(pts[closestIdx],[nextPt.lat,nextPt.lng]);
    const delta=brg-prevBrg; const dir=cardinalTurn(delta);
    const street=await fetchStreetName(nextPt.lat,nextPt.lng);
    speakText(`Dans ${Math.round(dist)} mètres, ${dir}${street? ' sur '+street:''}.`);
    lastSpoken=now;
  }
}

async function fetchStreetName(lat,lon){
  try{
    const r=await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}`);
    const j=await r.json(); return j.address.road||''; 
  }catch{ return ''; }
}

function loadVoices(){
  function fill(){
    speechVoices=window.speechSynthesis.getVoices();
    voiceSelect.innerHTML='';
    speechVoices.forEach((v,i)=>{ const o=document.createElement('option'); o.value=i; o.textContent=`${v.name} (${v.lang})`; voiceSelect.appendChild(o); });
    if(!selectedVoice && speechVoices.length>0){selectedVoice=speechVoices[0];}
  }
  fill(); if(speechSynthesis.onvoiceschanged!==undefined){speechSynthesis.onvoiceschanged=fill;}
  voiceSelect.addEventListener('change',()=>{selectedVoice=speechVoices[voiceSelect.value];});
  voiceRate.addEventListener('input',()=>speechRate=parseFloat(voiceRate.value));
  voiceVolume.addEventListener('input',()=>speechVol=parseFloat(voiceVolume.value));
}

function speakText(txt){
  if(!window.speechSynthesis) return;
  const u=new SpeechSynthesisUtterance(txt);
  u.voice=selectedVoice; u.rate=speechRate; u.volume=speechVol;
  speechSynthesis.speak(u);
}

// --- GPX ---
function handleGpxImport(e){
  const file=e.target.files[0]; if(!file) return;
  const reader=new FileReader();
  reader.onload=ev=>{
    const parser=new DOMParser(); const xml=parser.parseFromString(ev.target.result,'application/xml');
    const pts=[...xml.getElementsByTagName('trkpt')].map(p=>L.latLng(parseFloat(p.getAttribute('lat')),parseFloat(p.getAttribute('lon'))));
    routeLayer.setLatLngs(pts); updateStatus('GPX importé avec succès');
  };
  reader.readAsText(file);
}

// --- Service Worker ---
function registerServiceWorker(){
  if('serviceWorker' in navigator){navigator.serviceWorker.register('service-worker.js');}
}
