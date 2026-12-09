'use client';
import {useEffect,useRef,useState} from 'react';
import type {MappedPost,Post,Species} from '@/lib/catalog';
import type {Map as LeafletMap,LayerGroup} from 'leaflet';
import {Button} from '@/components/ui/button';
import {LocateFixed} from 'lucide-react';
export default function BioMap({posts,species,onSelect,focus,onEncounter,onLocation}:{posts:MappedPost[];species:Species[];onSelect:(p:Post)=>void;focus?:[number,number];onEncounter?:(s:Species)=>void;onLocation?:(p:{latitude:number;longitude:number;accuracy:number})=>void}){const div=useRef<HTMLDivElement>(null);const map=useRef<LeafletMap|null>(null);const layer=useRef<LayerGroup|null>(null);const click=useRef(onSelect);click.current=onSelect;const [ready,setReady]=useState(false);const [error,setError]=useState('');const [locating,setLocating]=useState(false);const player=useRef<LayerGroup|null>(null);const encounter=useRef(onEncounter);encounter.current=onEncounter;const located=useRef(onLocation);located.current=onLocation;
useEffect(()=>{let cancelled=false;import('leaflet').then(L=>{if(cancelled||!div.current)return;const m=L.map(div.current,{scrollWheelZoom:false,zoomControl:true,minZoom:2,maxZoom:12}).setView([-17,-49],5);void fetch('/maps/countries.geo.json').then(r=>{if(!r.ok)throw new Error('base');return r.json();}).then(data=>{if(cancelled||map.current!==m)return;L.geoJSON(data as Parameters<typeof L.geoJSON>[0],{style:feature=>({color:'#94af9f',weight:0.9,fillColor:feature?.properties?.ADM0_A3==='BRA'?'#e1edda':'#f4f3ea',fillOpacity:1}),onEachFeature:(feature,outline)=>{const name=document.createElement('span');name.textContent=feature.properties?.NAME_PT||feature.properties?.ADMIN||'';outline.bindTooltip(name,{direction:'center',permanent:feature.properties?.ADM0_A3==='BRA',className:'country-label'});}}).addTo(m);m.attributionControl.addAttribution('<a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener noreferrer">Natural Earth</a> · Países de referência');}).catch(()=>{if(!cancelled)setError('Não foi possível carregar a base geográfica. Os pontos e a lista continuam disponíveis.');});layer.current=L.layerGroup().addTo(m);player.current=L.layerGroup().addTo(m);map.current=m;setReady(true);const observer=new ResizeObserver(()=>m.invalidateSize());observer.observe(div.current);(m as any).__resizeObserver=observer;}).catch(()=>setError('Não foi possível carregar o mapa. Os avistamentos continuam disponíveis na lista.'));return()=>{cancelled=true;(map.current as any)?.__resizeObserver?.disconnect();map.current?.remove();map.current=null;};},[]);
useEffect(() => {
  const activeMap = map.current;
  const group = layer.current;
  if (!ready || !activeMap || !group) return;

  let cancelled = false;
  let removeListeners: (() => void) | undefined;
  void import('leaflet').then(L => {
    if (cancelled) return;
    const draw = () => {
      group.clearLayers();
      const zoom = activeMap.getZoom();
      const grids = new globalThis.Map<string, MappedPost[]>();
      for (const post of posts) {
        const [lat, lon] = post.map_point;
        const key = zoom < 7 ? Math.round(lat / 3) + ':' + Math.round(lon / 3) : post.id;
        grids.set(key, [...(grids.get(key) ?? []), post]);
      }
      for (const rows of grids.values()) {
        const post = rows[0];
        const clustered = rows.length > 1;
        const observed = species.find(s => s.id === post.species_ids[0]);
        const element = document.createElement('div');
        element.className = 'wildlife-pin' + (clustered ? ' cluster-pin' : '');
        if (clustered) {
          element.textContent = String(rows.length);
        } else {
          const img = document.createElement('img');
          img.src = post.image;
          img.alt = observed?.common || 'Avistamento';
          element.append(img, document.createElement('i'));
        }
        const label = clustered ? rows.length + ' avistamentos' : observed?.common || post.title;
        const icon = L.divIcon({ html: element, className: 'bio-marker', iconSize: [52, 52], iconAnchor: [26, 49] });
        const marker = L.marker(post.map_point, { icon, keyboard: true, alt: label }).addTo(group);
        const popup = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = label;
        const description = document.createElement('p');
        description.textContent = clustered ? 'Aproxime para visualizar os registros.' : observed?.scientific || post.meeting_location || '';
        const open = document.createElement('button');
        open.textContent = clustered ? 'Aproximar' : 'Ver avistamento';
        open.onclick = () => clustered ? activeMap.setView(post.map_point, 9) : click.current(post);
        popup.append(title, description, open);
        if (!clustered && observed && encounter.current) {
          const learn = document.createElement('button');
          learn.className = 'map-learn-button';
          learn.textContent = 'Desafio educativo · +40 XP';
          learn.onclick = () => encounter.current?.(observed);
          popup.append(learn);
        }
        marker.bindPopup(popup);
      }
    };
    draw();
    activeMap.on('zoomend', draw);
    removeListeners = () => { activeMap.off('zoomend', draw); };
  });
  return () => {
    cancelled = true;
    removeListeners?.();
  };
}, [ready, posts, species]);
useEffect(()=>{if(ready&&focus)map.current?.setView(focus,9);},[focus,ready]);
function locate(){if(!navigator.geolocation){setError('Este navegador não oferece geolocalização.');return;}setError('');setLocating(true);navigator.geolocation.getCurrentPosition(p=>{setLocating(false);const position={latitude:p.coords.latitude,longitude:p.coords.longitude,accuracy:p.coords.accuracy};map.current?.setView([position.latitude,position.longitude],10);located.current?.(position);void import('leaflet').then(L=>{if(!player.current)return;player.current.clearLayers();L.circle([position.latitude,position.longitude],{radius:Math.min(position.accuracy,5000),color:'#3088e9',weight:1,fillOpacity:0.12}).addTo(player.current);L.circleMarker([position.latitude,position.longitude],{radius:9,color:'#fff',weight:3,fillColor:'#3088e9',fillOpacity:1}).bindTooltip('Você está aqui').addTo(player.current);});},()=>{setLocating(false);setError('Não foi possível obter sua localização. Verifique a permissão de GPS.');},{enableHighAccuracy:true,timeout:15000,maximumAge:60000});}
return <div className="map-frame"><div ref={div} className="live-map" aria-label="Mapa interativo de avistamentos"/>{!ready&&!error&&<div className="map-loading">Carregando mapa…</div>}<Button className="map-locate" variant="outline" onClick={locate} disabled={locating}><LocateFixed size={16}/>{locating?'Obtendo GPS…':'Minha localização'}</Button>{error&&<div className="map-error" role="status">{error}</div>}<div className="map-caption">{posts.length} registros com localização · Limites gerais de referência</div></div>;}
