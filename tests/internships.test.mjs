import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {events,internships} from '../dist/data.js';
import {eventStatus,filterEvents,calendarFile,blankProfile} from '../dist/core.js';
import {createTeam,teamAccepts} from '../dist/community.js';
import {candidateFromText,extractInternshipDetails,isEventAnnouncement} from '../collector/parser.mjs';
import {SOURCE_PRESETS} from '../dist/source-presets.js';
import {createStore} from '../collector/store.mjs';
import {createCollector,candidateToEvent} from '../collector/collector.mjs';
import {validImportedEvent} from '../dist/collector-ui.js';
const now=new Date('2026-12-01T12:00:00+03:00'),by=id=>events.find(e=>e.id===id);
test('добавлены восемь программ с разными работодателями и направлениями',()=>{
 assert.equal(internships.length,8);assert.equal(events.length,16);assert.equal(new Set(internships.map(e=>e.url)).size,8);
 assert.ok(internships.some(e=>e.category==='Бизнес и маркетинг'));assert.ok(internships.some(e=>e.category==='Инженерия и наука'));
 assert.equal(filterEvents(events,{type:'Стажировка'},[],now).length,8);
 for(const ev of internships){assert.equal(ev.type,'Стажировка');assert.ok(ev.sources.length&&ev.eligibility&&ev.salaryText&&ev.duration);}
});
test('открытый приём без дедлайна отделён от программы с неизвестными позициями',()=>{
 assert.equal(eventStatus(by('intern-yandex'),now),'rolling');assert.equal(eventStatus(by('intern-alfa'),now),'rolling');assert.equal(eventStatus(by('intern-t2'),now),'positions');
 assert.equal(eventStatus(by('intern-yandex'),new Date('2026-12-20T12:00:00+03:00')),'stale');
 assert.equal(eventStatus(by('intern-drt-audit'),new Date('2027-01-01T12:00:00+03:00')),'closed');
 assert.equal(by('intern-drt-audit').deadline,null);assert.throws(()=>calendarFile(by('intern-alfa'),now),/нет точной/);
});
test('оплата и минимальная нагрузка фильтруются без приписывания неизвестных условий',()=>{
 const paid=filterEvents(events,{type:'Стажировка',paidOnly:true},[],now);assert.equal(paid.length,7);assert.ok(!paid.some(e=>e.id==='intern-drt-audit'));
 const partTime=filterEvents(events,{type:'Стажировка',maxHours:20},[],now);assert.deepEqual(new Set(partTime.map(e=>e.id)),new Set(['intern-t2','intern-tstart','intern-alfa']));
 assert.ok(!partTime.some(e=>e.id==='intern-yandex'));assert.ok(!partTime.some(e=>e.id==='intern-ozon-camp'));
 assert.equal(filterEvents(events,{type:'Стажировка',soon:true},[],now)[0].id,'intern-ozon-camp');
 assert.ok(!filterEvents(events,{type:'Стажировка',openOnly:true},[],now).some(e=>e.id==='intern-t2'));
});
test('поиск команд не предлагает коллективную заявку на индивидуальную стажировку',()=>{
 const profile={...blankProfile(),name:'Студент',role:'Дизайнер',skills:['Figma'],interests:['Бизнес и маркетинг']};
 const team={eventId:'intern-ozon-camp',members:1,capacity:4};assert.equal(teamAccepts(team,now),false);
 assert.throws(()=>createTeam({...team,title:'Группа',description:'Достаточно длинное описание команды для стажировки.',roles:['Дизайнер'],skills:'Figma',hours:4},profile,'local-intern',now),/приёмом/);
});
test('сборщик узнаёт стажировку без слова «конкурс» и отличает обычные вакансии',()=>{
 const source={id:'tg-career',kind:'telegram',name:'Карьера',url:'https://t.me/s/career_example'};
 const candidate=candidateFromText({text:'Стажировка в команде маркетинга\nПриглашаем студентов. Оплачиваемая программа на 6 месяцев, от 20 часов в неделю. Отклик до 15 декабря 2026 года.',url:'https://t.me/career_example/10',links:['https://company.example/internship']},source,now);
 assert.equal(candidate.type,'Стажировка');assert.equal(candidate.paid,true);assert.equal(candidate.minHours,20);assert.equal(candidate.duration,'6 месяцев');assert.equal(candidate.deadline,'2026-12-15');
 assert.equal(isEventAnnouncement('Менеджер отдела продаж. Нужен опыт от 3 лет. Откликнуться на вакансию.'),false);
 assert.equal(extractInternshipDetails('Неоплачиваемая стажировка, от 15 часов в неделю').paid,false);
 assert.equal(extractInternshipDetails('Стажировка, отправляйте резюме').paid,null);
});
test('модерация сохраняет зарплату, занятость, срок и статус без общего дедлайна',()=>{
 const candidate={id:'import-bbbbbbbbbbbbbbbbbbbb',title:'Стажировка в аналитике',excerpt:'Практическая стажировка для студентов в команде аналитики.',category:'Бизнес и маркетинг',type:'Стажировка',format:'Онлайн',sourceName:'Работодатель',url:'https://company.example/internship',provenance:[{name:'Работодатель',url:'https://company.example/internship'}],discoveredAt:now.toISOString()};
 const event=candidateToEvent(candidate,{title:candidate.title,description:candidate.excerpt,eligibility:'Студенты от 3 курса и выпускники.',type:'Стажировка',category:candidate.category,format:'Онлайн',paid:'yes',minHours:'20',salaryText:'Оплачивается, сумма на собеседовании.',duration:'6 месяцев',intake:'open'},now);
 assert.equal(event.paid,true);assert.equal(event.minHours,20);assert.equal(event.duration,'6 месяцев');assert.equal(event.announcement,false);assert.equal(eventStatus(event,now),'rolling');assert.ok(validImportedEvent(event));
 assert.throws(()=>candidateToEvent(candidate,{eligibility:'Студенты и выпускники.',type:'Стажировка',category:candidate.category,format:'Онлайн',minHours:80},now),/нагрузка/);
});
test('обновление базы добавляет карьерные источники и сохраняет отключения и свои каналы',async()=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'vne-pary-migration-'));try{const old=SOURCE_PRESETS.find(s=>s.id==='web-hacklist');const custom={id:'tg-custom',kind:'telegram',channel:'custom_career',name:'Мой канал',url:'https://t.me/s/custom_career',enabled:false};await writeFile(path.join(directory,'collector.json'),JSON.stringify({version:1,sources:[{...old,enabled:false},custom],candidates:[],publishedEvents:[]}));const state=await createStore(directory).read();assert.equal(state.sources.find(s=>s.id===old.id).enabled,false);assert.ok(state.sources.some(s=>s.channel==='custom_career'&&!s.enabled));assert.ok(state.sources.some(s=>s.id==='web-alfa-positions'));assert.ok(state.sources.some(s=>s.id==='tg-ozoncamp'));assert.equal(new Set(state.sources.map(s=>s.id)).size,state.sources.length);}finally{await rm(directory,{recursive:true,force:true});}
});
test('адаптер карьерной страницы собирает программу напрямую, не требуя списка ссылок',async()=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'vne-pary-career-'));try{const store=createStore(directory),source=SOURCE_PRESETS.find(s=>s.id==='web-t2-intern');await store.transaction(s=>{s.sources=[source];});const html='<html><main><h1>Стань новым героем</h1><p>Приходи на оплачиваемую стажировку. Набор открыт для студентов. От 20 часов в неделю. Подать заявку.</p><a href="https://forms.example/apply">Откликнуться</a></main></html>';const collector=createCollector(store,{now:()=>now,fetchImpl:async()=>new Response(html,{headers:{'content-type':'text/html'}})});const result=await collector.run();assert.equal(result.added,1);const found=(await store.read()).candidates[0];assert.equal(found.type,'Стажировка');assert.equal(found.url,'https://intern.t2.ru/');assert.equal(found.title,source.eventTitle);assert.equal(found.paid,true);}finally{await rm(directory,{recursive:true,force:true});}
});
