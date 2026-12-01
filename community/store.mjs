import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import path from 'node:path';

// One application process owns this file. Mutations and atomic replacements are serialized.
export function createCommunityStore(directory){
 const filename=path.join(directory,'community.json');
 let queue=Promise.resolve();
 const empty=()=>({version:1,users:[],sessions:[],teams:[],applications:[]});
 async function read(){try{const data=JSON.parse(await readFile(filename,'utf8'));if(data.version!==1||!['users','sessions','teams','applications'].every(k=>Array.isArray(data[k])))throw new Error('Неверный формат базы сообщества.');return data;}catch(err){if(err.code==='ENOENT')return empty();throw err;}}
 async function persist(data){await mkdir(directory,{recursive:true});await writeFile(filename+'.tmp',JSON.stringify(data),{mode:0o600});await rename(filename+'.tmp',filename);}
 function mutate(fn){const task=queue.then(async()=>{const data=await read(),result=await fn(data);await persist(data);return result;});queue=task.catch(()=>{});return task;}
 return {read:async()=>{await queue;return read();},mutate};
}
