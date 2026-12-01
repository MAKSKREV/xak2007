import {SOURCE_PRESETS} from '../dist/source-presets.js';
export const MAX_SOURCES=100;
export const DEFAULT_INTERVAL_MS=30*60*1000;
export const DEFAULT_SOURCES=SOURCE_PRESETS;
export function parseChannel(input){const value=String(input||'').trim();const match=value.match(/^(?:@|https:\/\/(?:t\.me|telegram\.me)\/(?:s\/)?)?([a-zA-Z][a-zA-Z0-9_]{3,31})\/?$/);if(!match)throw new Error('Укажите публичный канал: @channel или https://t.me/channel.');const channel=match[1].toLowerCase();return {id:'tg-channel-'+channel,kind:'telegram',name:'@'+channel,channel,url:'https://t.me/s/'+channel,enabled:true};}
export function validateSource(raw){
 if(!raw||typeof raw!=='object')return null;
 if(raw.kind==='telegram'){
  try{
   const parsed=parseChannel(raw.channel||raw.url),preset=DEFAULT_SOURCES.find(s=>s.kind==='telegram'&&s.channel===parsed.channel);
   return {...(preset||{}),...parsed,id:typeof raw.id==='string'&&/^[a-z0-9-]+$/.test(raw.id)?raw.id:preset?.id||parsed.id,name:typeof raw.name==='string'?raw.name.slice(0,100):preset?.name||parsed.name,enabled:raw.enabled!==false};
  }catch{return null;}
 }
 const known=DEFAULT_SOURCES.find(s=>s.id===raw.id&&s.kind==='website');
 return known?{...known,enabled:raw.enabled!==false}:null;
}
