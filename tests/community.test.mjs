import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProfile,normalizeProfile,skillList,safeAvatar,initialState,loadState,saveState} from '../dist/core.js';
import {sampleTeams,samplePeople} from '../dist/data.js';
import {validateProfile,profileReady,teamMatch,filterTeams,filterPeople,teamAccepts,createTeam,createApplication} from '../dist/community.js';
const now=new Date('2026-12-01T12:00:00+03:00');
const profile={...blankProfile(),name:'Тестовый студент',role:'Дизайнер',skills:[' Figma ','React','JavaScript'],interests:['ИТ и технологии'],hours:8,about:'Хочу собирать понятные интерфейсы.',avatar:'data:image/png;base64,AAAA'};
const rawTeam={eventId:'yookassa-mcp-2026',title:'Новая команда',description:'Делаем полезный прототип для хакатона и ищем участников.',roles:['Дизайнер'],skills:'Figma, React',members:1,capacity:4,hours:5,format:'Онлайн',beginner:true};
test('профиль сохраняет скиллы, рассказ о себе, аватар и контакты после перезагрузки',()=>{
 const p=validateProfile({...profile,skills:'Figma, figma, React',portfolio:'https://example.com/',contact:'@student'});
 assert.deepEqual(p.skills,['Figma','React']);assert.ok(profileReady(p));
 const storage=new Map(),api={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
 saveState(api,{...initialState(),saved:['yookassa-mcp-2026'],profile:p});
 const loaded=loadState(api);assert.deepEqual(loaded.profile,p);assert.deepEqual(loaded.saved,['yookassa-mcp-2026']);
});
test('неполный профиль не теряется при миграции старого избранного',()=>{
 const state=loadState({getItem:()=>JSON.stringify({saved:['yookassa-mcp-2026']})});
 assert.deepEqual(state.saved,['yookassa-mcp-2026']);assert.deepEqual(state.profile,blankProfile());assert.deepEqual(state.teams,[]);assert.deepEqual(state.applications,[]);
});
test('аватар принимает изображения и отбрасывает SVG, javascript и чрезмерный размер',()=>{
 assert.equal(safeAvatar(profile.avatar),profile.avatar);
 for(const src of ['javascript:alert(1)','data:image/svg+xml;base64,AAAA','https://example.com/photo.png','data:image/png;base64,'+'A'.repeat(240000)])assert.equal(safeAvatar(src),'');
 assert.equal(normalizeProfile({...profile,avatar:'malformed'}).avatar,'');
 assert.throws(()=>validateProfile({...profile,portfolio:'javascript:alert(1)'}),/https/);
 assert.throws(()=>validateProfile({...profile,name:'   '}),/имя/);
 assert.throws(()=>validateProfile({...profile,skills:[]}),/навык/);
});
test('подбор объясняет совпадения, учитывает навыки без регистра и не оценивает пустой профиль',()=>{
 const match=teamMatch(sampleTeams[0],profile);assert.equal(match.score,100);assert.equal(match.reasons.length,4);
 assert.equal(teamMatch(sampleTeams[0],blankProfile()).ready,false);
 assert.equal(teamMatch(sampleTeams[0],{...profile,hours:1}).score,90);
});
test('команды фильтруются по событию, роли, формату, навыку и готовности взять новичка',()=>{
 const list=filterTeams(sampleTeams,{eventId:'yookassa-mcp-2026',role:'Дизайнер',format:'Онлайн',beginner:true,query:'REACT',openOnly:true},profile,now);
 assert.deepEqual(list.map(t=>t.id),['demo-agents']);
 assert.equal(filterTeams(sampleTeams,{query:'неизвестный-навык'},profile,now).length,0);
 const people=filterPeople(samplePeople,{role:'Видеограф',query:'монтаж',available:true});assert.equal(people[0].id,'demo-nikita');
});
test('создание команды проверяет профиль, событие, роли и свободные места',()=>{
 const team=createTeam(rawTeam,profile,'local-1',now);assert.equal(team.ownerId,'me');assert.equal(team.demo,false);assert.equal(team.eventId,'yookassa-mcp-2026');
 assert.throws(()=>createTeam(rawTeam,blankProfile(),'bad',now),/профиле/);
 assert.throws(()=>createTeam({...rawTeam,eventId:'profi-season-10'},profile,'bad',now),/приёмом/);
 assert.throws(()=>createTeam({...rawTeam,members:4},profile,'bad',now),/место/);
 assert.throws(()=>createTeam({...rawTeam,roles:[]},profile,'bad',now),/роли/);
 assert.throws(()=>createTeam({...rawTeam,capacity:6},profile,'bad',now),/не больше 5/);
});
test('отклики не дублируются и недоступны на свою, полную или закрытую команду',()=>{
 const state={...initialState(),profile};
 const next=createApplication(state,sampleTeams[0],'Могу помочь с дизайном интерфейса.',now);
 assert.equal(next.applications[0].status,'draft');assert.equal(state.applications.length,0);
 assert.throws(()=>createApplication(next,sampleTeams[0],'Ещё один длинный текст отклика.',now),/уже/);
 assert.throws(()=>createApplication(state,{...sampleTeams[0],ownerId:'me'},'Могу помочь с интерфейсом.',now),/ваша/);
 assert.throws(()=>createApplication(state,{...sampleTeams[0],members:4},'Могу помочь с интерфейсом.',now),/недоступен/);
 assert.throws(()=>createApplication(state,sampleTeams[0],'Могу помочь с интерфейсом.',new Date('2026-12-07T12:00:00+03:00')),/недоступен/);
 assert.equal(teamAccepts({...sampleTeams[0],closed:true},now),false);
});
test('свои команды и отклики переживают перезагрузку вместе с профилем и избранным',()=>{
 const team=createTeam(rawTeam,profile,'local-1',now),values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
 let state={...initialState(),profile:validateProfile(profile),saved:['cyberfinance-2027'],teams:[team]};state=createApplication(state,sampleTeams[0],'Хочу помочь с дизайном интерфейса.',now);
 saveState(storage,state);assert.deepEqual(loadState(storage),state);
});
test('повреждённые записи не ломают каталог, навыки очищаются от дублей',()=>{
 const state=loadState({getItem:()=>JSON.stringify({saved:[],profile:{name:8,skills:[null,'React','react'],avatar:'data:image/svg+xml;base64,AAAA'},teams:[null,{id:'bad'}],applications:[null]})});
 assert.equal(state.profile.name,'');assert.equal(state.profile.avatar,'');assert.deepEqual(state.profile.skills,['React']);assert.deepEqual(state.teams,[]);assert.deepEqual(state.applications,[]);
 assert.deepEqual(skillList(' React, react, ,Figma'),['React','Figma']);
});

test('вуз не обязателен, старый профиль и избранное читаются при смене названия сервиса',()=>{
 const state={...initialState(),saved:['yookassa-mcp-2026'],profile:validateProfile({...profile,university:''})};
 const storage={getItem:key=>key==='mirea-opportunities-v1'?JSON.stringify(state):null};
 const loaded=loadState(storage);assert.equal(loaded.profile.university,'');assert.equal(loaded.profile.name,state.profile.name);assert.deepEqual(loaded.saved,state.saved);
});
