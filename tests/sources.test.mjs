import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {SOURCE_PRESETS} from '../dist/source-presets.js';
import {filterSourceList} from '../dist/collector-ui.js';
import {MAX_SOURCES,validateSource,parseChannel} from '../collector/sources.mjs';
import {discoverWebsiteLinks,candidateFromText,parseWebsiteDetail,parseTelegram} from '../collector/parser.mjs';
import {allowedURL} from '../collector/fetch.mjs';
import {createStore} from '../collector/store.mjs';
import {createCollector} from '../collector/collector.mjs';
const now=new Date('2026-12-01T09:00:00Z');
async function temporary(fn){const directory=await mkdtemp(path.join(os.tmpdir(),'vp-sources-'));try{await fn(directory);}finally{await rm(directory,{recursive:true,force:true});}}
const preset=id=>SOURCE_PRESETS.find(s=>s.id===id);
const response=html=>new Response(html,{headers:{'content-type':'text/html; charset=utf-8'}});

test('52 источника без повторов и частных приглашений, 36 адресов с явным способом проверки',()=>{
 assert.equal(SOURCE_PRESETS.length,52);assert.equal(SOURCE_PRESETS.filter(s=>s.addressCheckedOn==='2026-12-01').length,36);assert.equal(SOURCE_PRESETS.filter(s=>s.enabled).length,50);
 assert.equal(new Set(SOURCE_PRESETS.map(s=>s.id)).size,SOURCE_PRESETS.length);assert.equal(new Set(SOURCE_PRESETS.map(s=>s.url)).size,SOURCE_PRESETS.length);
 for(const source of SOURCE_PRESETS){assert.ok(validateSource(source));assert.ok(allowedURL(source.url,source));assert.ok(source.group);if(source.kind==='telegram')assert.equal(parseChannel(source.url).channel,source.channel);}
 assert.equal(preset('tg-futuretoday-it').enabled,false);assert.equal(preset('web-mts-start').enabled,false);assert.match(preset('web-mts-start').accessNote,/403/);
});

test('добавление источников не включает старые выключатели и сохраняет свои каналы и метаданные',()=>temporary(async directory=>{
 const old=preset('tg-sberstudent'),custom=parseChannel('my_own_channel');
 await writeFile(path.join(directory,'collector.json'),JSON.stringify({version:1,sources:[{id:old.id,kind:'telegram',name:old.name,channel:old.channel,url:old.url,enabled:false},custom],candidates:[],publishedEvents:[]}));
 const state=await createStore(directory).read();assert.equal(state.sources.length,SOURCE_PRESETS.length+1);assert.equal(state.sources.find(s=>s.id===old.id).enabled,false);assert.equal(state.sources.find(s=>s.id===old.id).group,'Стажировки');assert.equal(state.sources.find(s=>s.id===old.id).addressCheckedOn,'2026-12-01');assert.ok(state.sources.some(s=>s.channel==='my_own_channel'));assert.equal(state.sources.find(s=>s.id==='web-mts-start').enabled,false);
}));

test('узкие списки стажировок читают заголовки без слова «стажировка» и не идут на соседние сайты',()=>{
 const future=discoverWebsiteLinks('<a href="/internship/b1/intern-b1">Твой зелёный свет с первого проекта</a><a href="/internship/b1/intern-b1">Подробнее</a><a href="https://other.example/internship/a/b">Стажировка</a><a href="/internship">Назад</a>',preset('web-futuretoday'));
 assert.equal(future.length,1);assert.equal(future[0].title,'Твой зелёный свет с первого проекта');
 const kontur=discoverWebsiteLinks('<a href="/education/internship/internship-backend">Бэкенд-разработка</a><a href="/education/course/test">Курс</a><a href="/career">Карьера</a>',preset('web-kontur-intern'));
 assert.equal(kontur.length,1);assert.equal(kontur[0].title,'Бэкенд-разработка');
 assert.equal(discoverWebsiteLinks('<a href="/events/random">Нет ключевых слов</a>',preset('web-hacklist')).length,0);
 const candidate=parseWebsiteDetail('<main><h1>Бэкенд-разработка</h1><p>Оплачиваемая стажировка для студентов. Приём заявок до 15 декабря 2026 года. От 20 часов в неделю.</p></main>',preset('web-kontur-intern'),kontur[0].url,kontur[0].title,now);assert.equal(candidate.type,'Стажировка');assert.equal(candidate.deadline,'2026-12-15');assert.equal(candidate.minHours,20);
});

test('агрегатор конкурсов берёт заголовки карточек и распознаёт стипендии, не собирая рекламное меню',()=>{
 const source=preset('web-vsekonkursy'),links=discoverWebsiteLinks('<nav><a href="/reklama.html">Разместить рекламу</a></nav><h2><a href="/snezhnyj-dozor.html">Снежный дозор 2026–2027</a></h2><h2><a href="/stipendiya.html">Стипендия для студентов</a></h2><a href="/random.html">Случайная ссылка</a>',source);
 assert.equal(links.length,2);assert.ok(!links.some(l=>/reklama|random/.test(l.url)));
 const candidate=candidateFromText({title:'Стипендия для студентов',text:'Открыт приём заявок на стипендию для студентов магистратуры. Дедлайн — 23 декабря 2026 года.',url:'https://vsekonkursy.ru/stipendiya.html'},source,now);assert.ok(candidate);assert.equal(candidate.type,'Конкурс');assert.equal(candidate.deadline,'2026-12-23');
 const competition=candidateFromText({title:'Инженерный чемпионат',text:'Студенты решают кейсы. Регистрация открыта. Победителей ждут стажировки в компаниях.',url:'https://t.me/case_in/123'},preset('tg-case-in'),now);assert.equal(competition.type,'Чемпионат');
});

test('расширенный сбор импортирует разные источники без отключённых и не публикует анонсы сам',()=>temporary(async directory=>{
 const store=createStore(directory),chosen=['web-futuretoday','web-kontur-intern','tg-artmasters'];
 await store.transaction(data=>{for(const source of data.sources)source.enabled=chosen.includes(source.id);});
 const requests=[];const collector=createCollector(store,{now:()=>now,fetchImpl:async url=>{requests.push(url);
  if(url==='https://fut.ru/internship')return response('<a href="/internship/b1/intern-b1">Начни карьеру в аудите</a>');
  if(url==='https://kontur.ru/education/internship')return response('<a href="/education/internship/internship-backend">Бэкенд-разработка</a>');
  if(url==='https://t.me/s/artmasters_russia')return response('<div class="tgme_widget_message" data-post="artmasters_russia/9000"><div class="tgme_widget_message_text">Творческий конкурс для студентов: открыта регистрация. Приём заявок до 20 декабря 2026 года.</div><time datetime="2026-12-01T08:00:00Z"></time></div>');
  return response('<main><h1>Стажировка для студентов</h1><p>Открыт приём заявок на оплачиваемую стажировку. От 20 часов в неделю, заявки до 18 декабря 2026 года.</p></main>');
 }});
 const summary=await collector.run(),state=await store.read();assert.equal(summary.checked,3);assert.equal(summary.errors,0);assert.equal(summary.added,3);assert.equal(state.candidates.length,3);assert.equal(state.publishedEvents.length,0);assert.ok(!requests.some(url=>url.includes('job.mts.ru')));
}));

test('после расширения можно добавить собственный канал; лимит 100 проверяется отдельно от старого 25',()=>temporary(async directory=>{
 const store=createStore(directory),collector=createCollector(store);await collector.addSource('additional_channel');assert.equal((await store.read()).sources.length,SOURCE_PRESETS.length+1);
 await assert.rejects(collector.addSource('additional_channel'),/уже добавлен/);
 await store.transaction(data=>{while(data.sources.length<MAX_SOURCES)data.sources.push(parseChannel('extra_channel_'+data.sources.length));});await assert.rejects(collector.addSource('one_more_channel'),/100/);
}));

test('панель фильтрует каналы, сайты, направления, выключенные источники и ошибки',()=>{
 assert.equal(filterSourceList(SOURCE_PRESETS,{query:'Росатом'}).length,1);assert.equal(filterSourceList(SOURCE_PRESETS,{state:'disabled'}).length,2);
 const list=filterSourceList(SOURCE_PRESETS,{kind:'telegram',group:'Гранты и стипендии'});assert.equal(list.length,4);assert.ok(list.every(s=>s.kind==='telegram'));
 assert.equal(filterSourceList([{...preset('web-futuretoday'),status:'error'},preset('web-hacklist')],{state:'error'}).length,1);
});

test('источники вне ИТ распознают литературные и творческие опен-коллы, науку и социальные объявления',()=>{
 const added=SOURCE_PRESETS.filter(s=>s.nonITFocus);assert.equal(added.length,16);assert.ok(added.every(s=>s.enabled));assert.ok(new Set(added.map(s=>s.group)).size>=7);
 const samples=[
  ['tg-art-competitions','Опен-колл для художников','Приём портфолио в творческую резиденцию до 12 декабря 2026 года. Приглашаем студентов представить свои рисунки.','Творчество и дизайн'],
  ['tg-literary-competitions','Литературная резиденция','Приглашаем авторов, студентов и переводчиков. Приём портфолио до 20 декабря 2026 года.','Общество и гуманитарные науки'],
  ['tg-biomolecula','Конкурс научных иллюстраций','Студенты-медики и биологи могут подать заявку до 18 декабря 2026 года. Программа включает научные статьи и инфографику.','Инженерия и наука'],
  ['tg-dobro','Грант на социальный проект','Приём заявок до 22 декабря 2026 года. Студенты и волонтёры представляют инициативы для жителей города.','Общество и гуманитарные науки']
 ];
 for(const[id,title,text,category]of samples){const source=preset(id),candidate=candidateFromText({title,text,url:source.url.replace('/s/','/')+'/100'},source,now);assert.ok(candidate,title);assert.equal(candidate.category,category);assert.equal(candidate.status,'pending');assert.notEqual(candidate.type,'Стажировка');}
 const creative=preset('tg-tavrida');assert.ok(candidateFromText({title:'Open call for artists',text:'Apply with your portfolio. Students are welcome.',url:'https://t.me/tavrida_art/123'},creative,now));
 assert.equal(candidateFromText({title:'Опен-колл',text:'Приём портфолио до 1 ноября 2026 года.',url:'https://t.me/art_konkursy/12'},preset('tg-art-competitions'),now),null);
 const generic=candidateFromText({title:'Стажировка для студентов',text:'Набор в программу подготовки кадров. Приём заявок открыт.',url:'https://t.me/general/12'},parseChannel('general'),now);assert.ok(generic);assert.notEqual(generic.category,'ИТ и технологии');
});

test('новый каталог Б1 извлекает стажировки в налогах и сохраняет ограничение своего домена',()=>temporary(async directory=>{
 const source=preset('web-b1-intern'),listing='<a href="/vacancies/internship/tax-trainee/">Стажёр в налоговое консультирование</a><a href="https://other.example/vacancies/internship/trainee/">Стажёр</a><a href="/vacancies/experienced/">Менеджер с опытом</a>';
 const links=discoverWebsiteLinks(listing,source);assert.equal(links.length,1);assert.equal(links[0].url,'https://b1.ru/vacancies/internship/tax-trainee');
 const store=createStore(directory);await store.transaction(data=>{for(const s of data.sources)s.enabled=s.id===source.id;});
 const collector=createCollector(store,{now:()=>now,fetchImpl:async url=>url===source.url?response(listing):response('<main><h1>Стажёр в налоговое консультирование</h1><p>Приглашаем студентов юридических и экономических направлений. Оплачиваемая стажировка, от 20 часов в неделю. Приём заявок до 16 декабря 2026 года.</p></main>')});
 const summary=await collector.run(),data=await store.read();assert.equal(summary.checked,1);assert.equal(summary.added,1);assert.equal(data.candidates[0].type,'Стажировка');assert.equal(data.candidates[0].category,'Бизнес и маркетинг');assert.equal(data.candidates[0].minHours,20);assert.equal(data.publishedEvents.length,0);
 const reloaded=(await createStore(directory).read()).sources.find(s=>s.id==='tg-art-competitions');assert.equal(reloaded.nonITFocus,true);assert.equal(reloaded.categoryHint,'Творчество и дизайн');assert.equal(reloaded.enabled,false);
}));
