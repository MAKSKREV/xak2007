import http from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {createStore} from './collector/store.mjs';
import {createCollector} from './collector/collector.mjs';
import {events as seedEvents} from './dist/data.js';
import {createCommunityStore} from './community/store.mjs';
import {createCommunityService} from './community/service.mjs';
import {DEFAULT_INTERVAL_MS} from './collector/sources.mjs';
const projectRoot=fileURLToPath(new URL('./',import.meta.url)),root=path.join(projectRoot,'dist');
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml'};
function json(res,status,body,headers={}){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}).end(JSON.stringify(body));}
async function readJSON(req){let bytes=0,text='';for await(const chunk of req){bytes+=Buffer.byteLength(chunk);if(bytes>1000000)throw new Error('Слишком большой запрос.');text+=chunk;}try{return JSON.parse(text||'{}');}catch{throw new Error('Некорректный JSON.');}}
export function localMutationAllowed(req){try{const host=new URL('http://'+req.headers.host);if(!['127.0.0.1','localhost','[::1]'].includes(host.hostname))return false;return !req.headers.origin||req.headers.origin===host.origin;}catch{return false;}}
export function sameOriginAllowed(req,appOrigin){try{if(appOrigin)return req.headers.origin===new URL(appOrigin).origin&&req.headers.host===new URL(appOrigin).host;return localMutationAllowed(req);}catch{return false;}}
export function createHandler(store,collector,community,{appOrigin=process.env.APP_ORIGIN}={}){return async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname.startsWith('/api/')){
   if(req.method!=='GET'&&!sameOriginAllowed(req,appOrigin)){json(res,403,{error:'Запрос должен поступить со страницы приложения.'});return;}
   if(community&&!url.pathname.startsWith('/api/collector')&&url.pathname!=='/api/events'){
    const result=await community.handle({method:req.method,pathname:url.pathname,body:['GET','HEAD'].includes(req.method)?{}:await readJSON(req),cookie:req.headers.cookie,ip:req.socket?.remoteAddress||'local'});
    if(result){const headers={};if(result.token||result.clearCookie)headers['Set-Cookie']='vp_session='+(result.token||'')+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+(result.clearCookie?'0':'604800')+(appOrigin?.startsWith('https:')?'; Secure':'');json(res,result.status||200,result.body,headers);return;}
   }
   if(url.pathname.startsWith('/api/collector')){const actor=await community?.session(req.headers.cookie);if(!actor){json(res,401,{error:'Войдите в аккаунт редактора.'});return;}if(actor.role!=='editor'){json(res,403,{error:'Панель доступна только редактору.'});return;}}
   if(req.method==='GET'&&url.pathname==='/api/events'){const data=await store.read();json(res,200,{events:data.publishedEvents,updatedAt:data.lastRunAt});return;}
   if(req.method==='GET'&&url.pathname==='/api/collector'){json(res,200,await collector.status());return;}
   if(req.method==='POST'&&url.pathname==='/api/collector/sync'){collector.run().catch(()=>{});json(res,202,{started:true});return;}
   if(req.method==='POST'&&url.pathname==='/api/collector/sources'){const body=await readJSON(req);const source=await collector.addSource(body.channel);json(res,201,{source});return;}
   const sourceMatch=url.pathname.match(/^\/api\/collector\/sources\/([a-z0-9-]+)$/);
   if(req.method==='PATCH'&&sourceMatch){const body=await readJSON(req);if(typeof body.enabled!=='boolean')throw new Error('Укажите enabled: true или false.');await collector.toggleSource(sourceMatch[1],body.enabled);json(res,200,{ok:true});return;}
   const review=url.pathname.match(/^\/api\/collector\/candidates\/(import-[a-f0-9]+)\/review$/);
   if(req.method==='POST'&&review){const body=await readJSON(req);const event=await collector.reviewCandidate(review[1],body.action,body.fields||{});json(res,200,{event});return;}
   json(res,404,{error:'Метод API не найден.'});return;
  }
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{'Allow':'GET, HEAD'}).end();return;}
  const name=decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname),target=path.resolve(root,'.'+name);
  if(!target.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  const data=await readFile(target);res.writeHead(200,{'Content-Type':types[path.extname(target)]||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).end(req.method==='HEAD'?undefined:data);
 }catch(err){if(req.url?.startsWith('/api/'))json(res,err.status||400,{error:err.message});else res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'}).end('Страница не найдена');}
};}
export async function startServer(){
 const directory=process.env.COLLECTOR_DATA_DIR||path.join(projectRoot,'runtime/collector');await mkdir(directory,{recursive:true});const store=createStore(directory);
 const requested=Number(process.env.COLLECTOR_INTERVAL_MINUTES);const minutes=Number.isFinite(requested)&&requested>=15?requested:DEFAULT_INTERVAL_MS/60000;
 const collector=createCollector(store,{intervalMs:minutes*60000});const communityStore=createCommunityStore(process.env.COMMUNITY_DATA_DIR||path.join(projectRoot,'runtime/community'));const community=createCommunityService(communityStore,{getEvents:async()=>{const data=await store.read();return [...seedEvents,...data.publishedEvents.filter(ev=>!seedEvents.some(seed=>seed.id===ev.id))];}});const server=http.createServer(createHandler(store,collector,community));
 const port=Number(process.env.PORT)||4173;
 server.on('error',err=>{console.error(err.code==='EPERM'?'Эта среда не разрешает запуск HTTP-сервера. Исходники и автономный HTML готовы для запуска на вашем компьютере.':err.message);collector.stop();process.exitCode=1;});
 server.on('close',()=>collector.stop());
 server.listen(port,process.env.HOST||'127.0.0.1',()=>{console.log('Вне пары — http://127.0.0.1:'+port);if(process.env.COLLECTOR_ENABLED!=='0'){collector.start();console.log('Автосбор: при запуске и каждые '+minutes+' минут.');}else console.log('Автосбор отключён переменной COLLECTOR_ENABLED.');});
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{collector.stop();server.close();});return {server,collector,store,communityStore};
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)startServer().catch(err=>{console.error(err.message);process.exitCode=1;});
