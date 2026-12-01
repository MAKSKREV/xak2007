import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import path from 'node:path';
import {DEFAULT_SOURCES,validateSource} from './sources.mjs';
const empty=()=>({version:1,sources:structuredClone(DEFAULT_SOURCES),sourceStatus:{},candidates:[],publishedEvents:[],lastRunAt:null,lastRunStatus:'never',lastRunSummary:null});
export function createStore(directory){
 const filename=path.join(directory,'collector.json');let value,queue=Promise.resolve();
 const ready=(async()=>{await mkdir(directory,{recursive:true});try{const raw=JSON.parse(await readFile(filename,'utf8'));if(raw.version!==1||!Array.isArray(raw.sources)||!Array.isArray(raw.candidates)||!Array.isArray(raw.publishedEvents))throw new Error('Unsupported collector data');value={...empty(),...raw,sources:raw.sources.map(validateSource).filter(Boolean)};for(const preset of DEFAULT_SOURCES)if(!value.sources.some(s=>s.id===preset.id||s.url===preset.url))value.sources.push(structuredClone(preset));}catch(err){if(err.code!=='ENOENT')throw new Error('Не удалось прочитать базу сбора. Сохраните файл collector.json и исправьте его перед запуском.');value=empty();}})();
 return {async read(){await ready;await queue;return structuredClone(value);},async transaction(fn){await ready;const task=queue.then(async()=>{const draft=structuredClone(value),result=await fn(draft);const temporary=filename+'.'+process.pid+'.tmp';await writeFile(temporary,JSON.stringify(draft,null,2),{mode:0o600});await rename(temporary,filename);value=draft;return result;});queue=task.catch(()=>{});return task;}};
}
