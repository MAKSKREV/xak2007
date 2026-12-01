import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Readable} from 'node:stream';
import {createCommunityStore} from '../community/store.mjs';
import {createCommunityService} from '../community/service.mjs';
import {createHandler,sameOriginAllowed} from '../server.mjs';
import {recommendOpportunities,opportunityMatch,upcomingDeadlines} from '../dist/recommendations.js';
import {events} from '../dist/data.js';
const fixed=new Date('2026-12-01T09:00:00Z');
const profile=name=>({name,role:'Дизайнер',skills:['Figma','React'],interests:['ИТ и технологии'],hours:8,format:'Онлайн',about:'Люблю создавать интерфейсы.',portfolio:'https://example.com',contact:'@private',publicProfile:false,shareContact:false});
const team={eventId:'yookassa-mcp-2026',title:'Тестовая команда',description:'Собираемся вместе сделать полезный сервис на студенческом хакатоне.',roles:['Дизайнер'],skills:'Figma, React',members:1,capacity:2,hours:6,format:'Онлайн',beginner:true};
async function setup(fn){const directory=await mkdtemp(path.join(os.tmpdir(),'vp-accounts-'));try{const store=createCommunityStore(directory),service=createCommunityService(store,{now:()=>fixed});await fn({directory,store,service});}finally{await rm(directory,{recursive:true,force:true});}}
async function register(service,username){const result=await service.handle({method:'POST',pathname:'/api/auth/register',body:{username,password:'long-passphrase-123'},ip:username});return {cookie:'vp_session='+result.token,user:result.body.user};}
const call=(service,cookie,method,pathname,body={})=>service.handle({cookie,method,pathname,body});

test('аккаунты сохраняются после перезапуска, пароль и сессия не хранятся открытым текстом',()=>setup(async({service,store,directory})=>{
 const a=await register(service,'alice');assert.equal(a.user.role,'member');await call(service,a.cookie,'PUT','/api/me/profile',profile('Алиса'));await call(service,a.cookie,'PUT','/api/me/saved',{saved:['yookassa-mcp-2026']});
 const text=await readFile(path.join(directory,'community.json'),'utf8');assert.ok(!text.includes('long-passphrase-123'));assert.ok(!text.includes(a.cookie.slice(11)));assert.match(text,/passwordHash/);
 const second=createCommunityService(createCommunityStore(directory),{now:()=>fixed});assert.equal((await second.session(a.cookie)).id,a.user.id);const snapshot=(await call(second,a.cookie,'GET','/api/community')).body;assert.equal(snapshot.me.profile.name,'Алиса');assert.deepEqual(snapshot.me.saved,['yookassa-mcp-2026']);assert.ok(!JSON.stringify(snapshot).includes('passwordHash'));
 await assert.rejects(call(service,'','POST','/api/auth/login',{username:'alice',password:'wrong-password'}),/Неверный логин/);
 await assert.rejects(register(service,'Alice'),/занят/);
 await call(second,a.cookie,'POST','/api/auth/logout');assert.equal(await second.session(a.cookie),null);assert.equal((await store.read()).users.length,1);
}));

test('публикация профиля и контакта независимы, входящий отклик видят только автор и капитан',()=>setup(async({service})=>{
 const a=await register(service,'alice'),b=await register(service,'bob'),c=await register(service,'carol');
 await call(service,a.cookie,'PUT','/api/me/profile',profile('Алиса'));await call(service,b.cookie,'PUT','/api/me/profile',{...profile('Борис'),publicProfile:true});
 let catalog=(await call(service,c.cookie,'GET','/api/community')).body;assert.equal(catalog.people.length,1);assert.equal(catalog.people[0].name,'Борис');assert.equal(catalog.people[0].contact,'');
 await call(service,b.cookie,'PUT','/api/me/profile',{...profile('Борис'),publicProfile:true,shareContact:true});catalog=(await call(service,c.cookie,'GET','/api/community')).body;assert.equal(catalog.people[0].contact,'@private');assert.equal((await call(service,'','GET','/api/community')).body.people.length,0);
 const created=(await call(service,b.cookie,'POST','/api/teams',team)).body;
 await call(service,a.cookie,'POST',`/api/teams/${created.id}/applications`,{message:'Могу взять дизайн интерфейсов.',shareContact:true});
 const incoming=(await call(service,b.cookie,'GET','/api/community')).body.me.applications;assert.equal(incoming.length,1);assert.equal(incoming[0].incoming,true);assert.equal(incoming[0].applicant.name,'Алиса');assert.equal(incoming[0].applicant.contact,'@private');
 assert.equal((await call(service,c.cookie,'GET','/api/community')).body.me.applications.length,0);
}));

test('разные аккаунты обмениваются откликами; права, дубли и последнее место проверяются сервером',()=>setup(async({service})=>{
 const captain=await register(service,'captain'),first=await register(service,'first'),second=await register(service,'second');
 for(const a of [captain,first,second])await call(service,a.cookie,'PUT','/api/me/profile',profile(a.user.username));
 const id=(await call(service,captain.cookie,'POST','/api/teams',team)).body.id;
 await assert.rejects(call(service,first.cookie,'PATCH','/api/teams/'+id,{closed:true}),/капитан/);
 await assert.rejects(call(service,captain.cookie,'POST',`/api/teams/${id}/applications`,{message:'Хочу присоединиться к команде.'}),/уже в этой/);
 const a=(await call(service,first.cookie,'POST',`/api/teams/${id}/applications`,{message:'Могу взять интерфейс приложения.'})).body.id;
 const b=(await call(service,second.cookie,'POST',`/api/teams/${id}/applications`,{message:'Могу взять дизайн приложения.'})).body.id;
 await assert.rejects(call(service,first.cookie,'POST',`/api/teams/${id}/applications`,{message:'Повторный отклик в команду.'}),/уже есть отклик/);
 await assert.rejects(call(service,second.cookie,'PATCH','/api/applications/'+a,{status:'accepted'}),/капитан/);
 const accepted=await Promise.allSettled([call(service,captain.cookie,'PATCH','/api/applications/'+a,{status:'accepted'}),call(service,captain.cookie,'PATCH','/api/applications/'+b,{status:'accepted'})]);
 assert.equal(accepted.filter(r=>r.status==='fulfilled').length,1);assert.equal(accepted.filter(r=>r.status==='rejected').length,1);
 const snapshot=(await call(service,first.cookie,'GET','/api/community')).body;assert.equal(snapshot.teams[0].members,2);assert.equal(snapshot.me.applications[0].status,'accepted');
 await assert.rejects(call(service,first.cookie,'PATCH','/api/applications/'+a,{status:'withdrawn'}),/уже ответили/);
 await call(service,second.cookie,'PATCH','/api/applications/'+b,{status:'withdrawn'});assert.equal((await call(service,second.cookie,'GET','/api/community')).body.me.applications[0].status,'withdrawn');
}));

test('HTTP: cookie HttpOnly, запрет чужого origin и доступ к автосбору только у редактора',()=>setup(async({service,store})=>{
 const collectorStore={read:async()=>({publishedEvents:[]})},collector={status:async()=>({pending:[]})},handler=createHandler(collectorStore,collector,service,{appOrigin:'https://vp.example'});
 async function request(method,url,body,headers={}){const req=Readable.from(body?[JSON.stringify(body)]:[]);Object.assign(req,{method,url,headers:{host:'vp.example',origin:'https://vp.example',...headers},socket:{remoteAddress:'local'}});const res={status:0,headers:{},body:'',writeHead(status,headers){this.status=status;this.headers=headers;return this;},end(text){this.body=text||'';return this;}};await handler(req,res);return res;}
 let response=await request('POST','/api/auth/register',{username:'owner',password:'long-passphrase-123'});assert.equal(response.status,201);const cookie=response.headers['Set-Cookie'];assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Strict/);assert.match(cookie,/Secure/);assert.ok(!response.body.includes('token'));
 response=await request('PUT','/api/me/saved',{saved:[]},{cookie,origin:'https://evil.example'});assert.equal(response.status,403);
 response=await request('GET','/api/collector');assert.equal(response.status,401);response=await request('GET','/api/collector',null,{cookie});assert.equal(response.status,403);
 await store.mutate(data=>{data.users[0].role='editor';});response=await request('GET','/api/collector',null,{cookie});assert.equal(response.status,200);
 response=await request('POST','/api/auth/logout',{}, {cookie});assert.equal(response.status,200);assert.match(response.headers['Set-Cookie'],/Max-Age=0/);
 response=await request('PUT','/api/me/saved',{saved:[]},{cookie});assert.equal(response.status,401);
 assert.equal(sameOriginAllowed({headers:{host:'evil.example',origin:'https://vp.example'}},'https://vp.example'),false);
}));

test('просроченная сессия не даёт доступ; повторные попытки входа ограничены',()=>setup(async({service,store})=>{
 const user=await register(service,'alice');await store.mutate(data=>data.sessions.forEach(s=>s.expiresAt=fixed.getTime()-1));assert.equal(await service.session(user.cookie),null);
 for(let i=0;i<20;i++)await assert.rejects(service.handle({method:'POST',pathname:'/api/auth/login',body:{username:'x',password:'x'},ip:'attacker'}),/Логин/);
 await assert.rejects(service.handle({method:'POST',pathname:'/api/auth/login',body:{username:'x',password:'x'},ip:'attacker'}),err=>err.status===429);
}));

test('подбор объясняет интересы и навыки, учитывает часы и не продвигает архив',()=>{
 const p={...profile('Алиса'),hours:20,interests:['Бизнес и маркетинг'],skills:['Excel']};
 const ozon=events.find(e=>e.id==='intern-ozon-camp'),alfa=events.find(e=>e.id==='intern-alfa');
 assert.ok(opportunityMatch(ozon,p).notes.some(s=>s.includes('30 ч/нед.')));assert.ok(opportunityMatch(alfa,p).reasons.includes('Подходит по времени'));
 const artProfile={...p,interests:['Творчество и дизайн'],skills:['монтаж'],format:'Очно'};const ranked=recommendOpportunities(events,artProfile,fixed);assert.equal(ranked[0].event.id,'artmasters-regions-2027');assert.ok(ranked[0].reasons.includes('Твоё направление'));assert.ok(!ranked.some(x=>x.event.id==='profi-season-10'));
 const nearest=upcomingDeadlines(events,fixed);assert.ok(nearest.length);assert.ok(nearest.every(e=>e.deadline&&e.deadline>='2026-12-01'&&e.deadline<='2026-12-08'));
});

test('команда создаётся и для опубликованной сборщиком возможности, а не только для стартовой базы',()=>setup(async({service,store})=>{
 const imported={...events.find(e=>e.id==='yookassa-mcp-2026'),id:'import-aaaaaaaaaaaaaaaaaaaa',title:'Новый студенческий хакатон'};
 const withFeed=createCommunityService(store,{now:()=>fixed,getEvents:async()=>[...events,imported]});
 const account=await register(service,'alice');await call(service,account.cookie,'PUT','/api/me/profile',profile('Алиса'));
 const created=await call(withFeed,account.cookie,'POST','/api/teams',{...team,eventId:imported.id});assert.ok(created.body.id);
 const snapshot=(await call(withFeed,account.cookie,'GET','/api/community')).body;assert.equal(snapshot.teams[0].eventId,imported.id);
}));
