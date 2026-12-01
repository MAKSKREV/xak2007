import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {Readable} from 'node:stream';
import {createCommunityStore} from '../community/store.mjs';
import {createCommunityService} from '../community/service.mjs';
import {createHandler} from '../server.mjs';
const FixedDate=class extends Date{constructor(...args){super(...(args.length?args:['2026-12-01T09:00:00Z']));}static now(){return new Date('2026-12-01T09:00:00Z').getTime();}};

test('интерфейс двух пользователей: аккаунт, профиль, команда, отправка и принятие отклика',async()=>{
 const html=await readFile(new URL('../portable/vne-pary.html',import.meta.url),'utf8'),script=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
 const directory=await mkdtemp(path.join(os.tmpdir(),'vp-ui-'));
 try{
  const service=createCommunityService(createCommunityStore(directory),{now:()=>new Date(FixedDate.now())});
  const handler=createHandler({read:async()=>({publishedEvents:[]})},{status:async()=>({})},service);
  function browser(){
   let cookie='',pending=0;const handlers={},nodes=new Map(),storage=new Map(),requests=[],timers=[];
   const node=()=>({innerHTML:'',textContent:'',open:false,disabled:false,addEventListener(){},showModal(){this.open=true;},close(){this.open=false;},classList:{add(){},remove(){}},scrollIntoView(){}});
   for(const name of ['#app','#modal','#results','#toast','.catalog'])nodes.set(name,node());
   const mockFetch=async(url,options={})=>{
    pending++;requests.push(url);
    try{const req=Readable.from(options.body?[options.body]:[]);Object.assign(req,{method:options.method||'GET',url,headers:{host:'localhost:4173',origin:'http://localhost:4173',cookie},socket:{remoteAddress:'local'}});let status,body,headers;
     await handler(req,{writeHead(code,h){status=code;headers=h;return this;},end(text){body=text;return this;}});
     if(headers?.['Set-Cookie'])cookie=headers['Set-Cookie'].split(';')[0];return new Response(body,{status,headers});
    }finally{pending--;}
   };
   class Forms{constructor(form){this.values=form.values;}get(name){const value=this.values[name];return Array.isArray(value)?value[0]??null:value??null;}getAll(name){const value=this.values[name];return Array.isArray(value)?value:value===undefined?[]:[value];}has(name){return this.values[name]!==undefined;}}
   const context=vm.createContext({Date:FixedDate,URL,Response,TextEncoder,AbortSignal,fetch:mockFetch,location:{protocol:'http:'},FormData:Forms,crypto:globalThis.crypto,document:{querySelector:s=>nodes.get(s),addEventListener:(type,fn)=>handlers[type]=fn,body:{classList:{add(){},remove(){}}}},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},window:{scrollTo(){}},setTimeout:()=>0,clearTimeout(){},setInterval:(fn,ms)=>{timers.push({fn,ms});return 0;}});new vm.Script(script).runInContext(context);
   const settle=async()=>{for(let i=0;i<400;i++){await new Promise(resolve=>setTimeout(resolve,2));if(!pending&&i>8)return;}throw new Error('UI requests did not settle');};
   const click=async dataset=>{handlers.click({target:{closest:()=>({dataset,matches:()=>false})}});await settle();};
   const submit=async(id,values,dataset={})=>{const error=node(),submit=node();handlers.submit({preventDefault(){},target:{id,values,dataset,querySelector:s=>s==='.form-error'?error:submit}});await settle();assert.equal(error.textContent,'');};
   return {nodes,requests,storage,settle,click,submit,poll:async()=>{timers.find(t=>t.ms===30000).fn();await settle();},get cookie(){return cookie;}};
  }
  const owner=browser(),applicant=browser();await owner.settle();await applicant.settle();
  await owner.click({view:'people'});assert.doesNotMatch(owner.nodes.get('#results').innerHTML,/Анна Морозова|Пример профиля/);
  async function signUp(browser,username,name){await browser.click({account:'register'});assert.match(browser.nodes.get('#modal').innerHTML,/auth-form/);await browser.submit('auth-form',{username,password:'long-passphrase-123'});assert.match(browser.nodes.get('#app').innerHTML,new RegExp(username));await browser.click({community:'edit-profile'});assert.match(browser.nodes.get('#modal').innerHTML,/name="publicProfile"/);await browser.submit('profile-form',{name,role:'Дизайнер',skills:'Figma, React',interests:['ИТ и технологии'],hours:'8',format:'Онлайн',about:'Люблю создавать интерфейсы.',openToTeam:'on',publicProfile:'on'});assert.match(browser.nodes.get('#results').innerHTML,new RegExp(name));}
  await signUp(owner,'captain','Капитан');await signUp(applicant,'designer','Дизайнер');
  await owner.click({community:'create-team'});await owner.submit('team-form',{eventId:'yookassa-mcp-2026',title:'Живая команда',description:'Собираем команду для разработки полезного приложения на хакатоне.',roles:['Дизайнер'],skills:'Figma, React',members:'1',capacity:'3',hours:'6',format:'Онлайн',beginner:'on'});
  assert.match(owner.nodes.get('#results').innerHTML,/Живая команда/);assert.doesNotMatch(owner.nodes.get('#results').innerHTML,/Пример команды/);
  // Refresh uses the same service as a new browser session, without a listening socket.
  const list=(await service.handle({method:'GET',pathname:'/api/community',cookie:applicant.cookie})).body;const teamId=list.teams[0].id;
  await applicant.poll();await applicant.click({view:'teams'});assert.match(applicant.nodes.get('#results').innerHTML,/Живая команда/);
  await applicant.click({joinTeam:teamId});assert.match(applicant.nodes.get('#modal').innerHTML,/Капитан увидит/);await applicant.submit('team-application-form',{message:'Могу взять дизайн интерфейсов.',shareContact:'on'},{team:teamId});
  assert.match(applicant.nodes.get('#results').innerHTML,/Ожидает ответа/);assert.doesNotMatch(applicant.nodes.get('#results').innerHTML,/Черновик/);
  await owner.poll();await owner.click({view:'applications'});
  assert.match(owner.nodes.get('#results').innerHTML,/Дизайнер/);assert.match(owner.nodes.get('#results').innerHTML,/Принять/);
  const incoming=(await service.handle({method:'GET',pathname:'/api/community',cookie:owner.cookie})).body.me.applications[0];await owner.click({application:incoming.id,response:'accepted'});assert.match(owner.nodes.get('#results').innerHTML,/Принят в команду/);await applicant.poll();assert.match(applicant.nodes.get('#results').innerHTML,/Принят в команду/);
  await owner.click({save:'yookassa-mcp-2026'});assert.deepEqual((await service.handle({method:'GET',pathname:'/api/community',cookie:owner.cookie})).body.me.saved,['yookassa-mcp-2026']);assert.equal(owner.storage.has('vne-pary-v1'),false);
  await owner.click({account:'logout'});assert.doesNotMatch(owner.nodes.get('#app').innerHTML,/captain/);assert.equal(await service.session(owner.cookie),null);
 }finally{await rm(directory,{recursive:true,force:true});}
});
