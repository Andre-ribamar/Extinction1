'use client';
import {Leaf,ImageOff} from 'lucide-react';
import {useState} from 'react';
import {risks} from '@/lib/catalog';
import {Select,SelectTrigger,SelectValue,SelectContent,SelectItem} from '@/components/ui/select';
import {initials} from '@/lib/client';
export function Brand(){return <a className="brand" href="/" aria-label="Extinction1, início"><Leaf size={28}/>Extinction1</a>;}
export function Photo({src,alt,className=''}:{src:string;alt:string;className?:string}){const [broken,setBroken]=useState(false);return broken?<div className={'photo-fallback '+className}><ImageOff/><span>Foto indisponível</span></div>:<img className={className} src={src} alt={alt} onError={()=>setBroken(true)} loading="lazy"/>;}
export function Avatar({name,src,size=''}:{name:string;src?:string;size?:string}){return <span className={'avatar '+size}>{src?<Photo src={src} alt={'Foto de '+name}/>:initials(name)}</span>;}
export function Risk({code}:{code:string}){return <span className={'risk risk-'+code}><span>{code}</span>{risks[code]||'Em identificação'}</span>;}
export function Choice({label,value,onChange,options}:{label:string;value:string;onChange:(v:string)=>void;options:[string,string][]}){return <label className="choice"><span className="sr-only">{label}</span><Select value={value} onValueChange={onChange}><SelectTrigger aria-label={label}><SelectValue placeholder={label}/></SelectTrigger><SelectContent>{options.map(([k,v])=><SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select></label>;}
