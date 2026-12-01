import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const FixedDate=class extends Date{constructor(...args){super(...(args.length?args:['2026-12-01T09:00:00Z']));}static now(){return new Date('2026-12-01T09:00:00Z').getTime();}};
test('одиночный HTML запускается и открывает афишу, избранное, календарь и архив',()=>{
 const html=readFileSync(new URL('../portable/vne-pary.html',import.meta.url),'utf8');
 const script=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
 assert.doesNotMatch(script,/^import /m);assert.doesNotMatch(html,/src="\.\/app.js"|href="\.\/style.css"/);
 const handlers={},nodes=new Map();
 for(const name of ['#app','#modal','#results','#toast','.catalog','#source-cards','#source-count'])nodes.set(name,{innerHTML:'',addEventListener(){},showModal(){this.open=true;},close(){this.open=false;},classList:{add(){},remove(){}},scrollIntoView(){}});
 const storage=new Map();
 const context=vm.createContext({Date:FixedDate,URL,TextEncoder,document:{querySelector:s=>nodes.get(s),addEventListener:(type,fn)=>handlers[type]=fn,body:{classList:{add(){},remove(){}}}},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},window:{scrollTo(){}},setTimeout:()=>0,clearTimeout(){},setInterval:()=>0});
 new vm.Script(script).runInContext(context);
 const click=dataset=>handlers.click({target:{closest:()=>({dataset,matches:()=>false})}});
 assert.match(nodes.get('#results').innerHTML,/УЧЁБА/);assert.match(nodes.get('#results').innerHTML,/Успеть за 7 дней/);assert.equal((nodes.get('#app').innerHTML.match(/class="nav-item /g)||[]).length,5);assert.match(nodes.get('#app').innerHTML,/Вне пары/);assert.doesNotMatch(nodes.get('#app').innerHTML,/МИРЭА/);
 click({view:'events'});assert.match(nodes.get('#results').innerHTML,/АртМастерс/);assert.match(nodes.get('#results').innerHTML,/Открытый диалог/);
 assert.doesNotMatch(nodes.get('#results').innerHTML,/Я — профессионал/);
 click({detail:'yookassa-mcp-2026'});assert.match(nodes.get('#modal').innerHTML,/Кто может участвовать/);assert.match(nodes.get('#modal').innerHTML,/https:\/\/promo.yookassa.ru/);
 nodes.get('#modal').open=false;
 click({save:'yookassa-mcp-2026'});assert.ok(storage.has('vne-pary-v1'));
 click({view:'saved'});assert.match(nodes.get('#results').innerHTML,/Хакатон ЮKassa/);assert.doesNotMatch(nodes.get('#results').innerHTML,/АртМастерс/);
 click({view:'calendar'});assert.match(nodes.get('#results').innerHTML,/calendar-table/);assert.match(nodes.get('#results').innerHTML,/декабрь 2026/);
 click({month:'1'});assert.match(nodes.get('#results').innerHTML,/январь 2027/);
 click({view:'archive'});assert.match(nodes.get('#results').innerHTML,/Я — профессионал/);assert.doesNotMatch(nodes.get('#results').innerHTML,/Хакатон ЮKassa/);
 click({view:'events'});click({category:'Творчество и дизайн'});assert.match(nodes.get('#results').innerHTML,/АртМастерс/);assert.doesNotMatch(nodes.get('#results').innerHTML,/Хакатон ЮKassa/);
 click({action:'sources'});assert.match(nodes.get('#results').innerHTML,/Источники сбора/);assert.match(nodes.get('#results').innerHTML,/Автономный просмотр/);assert.match(nodes.get('#results').innerHTML,/36/);handlers.input({target:{id:'source-query',value:'Росатом'}});assert.match(nodes.get('#source-cards').innerHTML,/Карьера в Росатоме/);assert.doesNotMatch(nodes.get('#source-cards').innerHTML,/Ozon Camp/);handlers.input({target:{id:'source-query',value:''}});handlers.change({target:{id:'source-state',value:'disabled'}});assert.match(nodes.get('#source-cards').innerHTML,/МТС Старт/);assert.match(nodes.get('#source-cards').innerHTML,/HTTP 403/);assert.doesNotMatch(nodes.get('#source-cards').innerHTML,/Карьера в Росатоме/);
});

test('готовый HTML сохраняет профиль с аватаром, создаёт команду и отклик, не теряя избранное',async()=>{
 const html=readFileSync(new URL('../portable/vne-pary.html',import.meta.url),'utf8');
 const script=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
 const handlers={},nodes=new Map(),storage=new Map();
 const makeNode=()=>({innerHTML:'',textContent:'',open:false,addEventListener(){},showModal(){this.open=true;},close(){this.open=false;},classList:{add(){},remove(){}},scrollIntoView(){}});
 for(const name of ['#app','#modal','#results','#toast','.catalog','#avatar-preview','#avatar-message','#avatar-input'])nodes.set(name,makeNode());
 class MockFormData{constructor(form){this.values=form.values;}get(name){const value=this.values[name];return Array.isArray(value)?value[0]??null:value??null;}getAll(name){const value=this.values[name];return Array.isArray(value)?value:value===undefined?[]:[value];}has(name){return this.values[name]!==undefined;}}
 const imageData='data:image/webp;base64,AAAA';let imageDrawn=false;
 class MockReader{readAsDataURL(){this.result='data:image/png;base64,AAAA';queueMicrotask(()=>this.onload());}}
 class MockImage{constructor(){this.naturalWidth=800;this.naturalHeight=600;}set src(value){queueMicrotask(()=>this.onload());}}
 const context=vm.createContext({Date:FixedDate,URL,TextEncoder,FormData:MockFormData,crypto:globalThis.crypto,FileReader:MockReader,Image:MockImage,document:{querySelector:s=>nodes.get(s),createElement:type=>{assert.equal(type,'canvas');return {width:0,height:0,getContext:()=>({drawImage:()=>{imageDrawn=true;}}),toDataURL:()=>imageData};},addEventListener:(type,fn)=>handlers[type]=fn,body:{classList:{add(){},remove(){}}}},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},window:{scrollTo(){}},setTimeout:()=>0,clearTimeout(){},setInterval:()=>0});
 new vm.Script(script).runInContext(context);
 const click=dataset=>handlers.click({target:{closest:()=>({dataset,matches:()=>false})}});
 const error=makeNode();
 const submit=(id,values,dataset={})=>{error.textContent='';handlers.submit({preventDefault(){},target:{id,values,dataset,querySelector:()=>error}});assert.equal(error.textContent,'');};
 click({view:'profile'});assert.match(nodes.get('#results').innerHTML,/Мои навыки|Навыки/);assert.match(nodes.get('#results').innerHTML,/Редактировать/);
 click({community:'edit-profile'});assert.match(nodes.get('#modal').innerHTML,/Загрузить аватар/);assert.match(nodes.get('#modal').innerHTML,/name="about"/);
 handlers.change({target:{id:'avatar-input',files:[{type:'image/png',size:1024}]}});
 for(let i=0;i<8;i++)await Promise.resolve();
 assert.ok(imageDrawn);assert.match(nodes.get('#avatar-preview').innerHTML,/data:image\/webp;base64,AAAA/);
 submit('profile-form',{name:'Ирина Тестовая',university:'РТУ МИРЭА',group:'ИКБО-01-26',role:'Дизайнер',skills:'Figma, React',about:'Люблю интерфейсы и хочу участвовать в хакатоне.',interests:['ИТ и технологии'],hours:'6',format:'Онлайн',portfolio:'https://example.com/',contact:'@irina',openToTeam:'on'});
 assert.match(nodes.get('#results').innerHTML,/Ирина Тестовая/);assert.match(nodes.get('#results').innerHTML,/data:image\/webp;base64,AAAA/);
 let saved=JSON.parse(storage.get('vne-pary-v1'));assert.equal(saved.profile.avatar,imageData);assert.equal(saved.profile.about,'Люблю интерфейсы и хочу участвовать в хакатоне.');
 click({community:'create-team'});assert.match(nodes.get('#modal').innerHTML,/team-form/);
 submit('team-form',{eventId:'yookassa-mcp-2026',title:'Тестовая команда',description:'Собираем команду для создания полезного приложения на хакатоне.',roles:['Бэкенд-разработчик'],skills:'Python, FastAPI',members:'1',capacity:'4',hours:'6',format:'Онлайн',beginner:'on'});
 assert.match(nodes.get('#results').innerHTML,/Тестовая команда/);
 click({save:'yookassa-mcp-2026'});saved=JSON.parse(storage.get('vne-pary-v1'));assert.equal(saved.profile.name,'Ирина Тестовая');assert.equal(saved.teams.length,1);assert.deepEqual(saved.saved,['yookassa-mcp-2026']);
 click({joinTeam:'demo-agents'});assert.match(nodes.get('#modal').innerHTML,/team-application-form/);
 submit('team-application-form',{message:'Могу взять дизайн интерфейса и прототипирование.'},{team:'demo-agents'});
 assert.match(nodes.get('#results').innerHTML,/Черновик · не отправлен/);saved=JSON.parse(storage.get('vne-pary-v1'));assert.equal(saved.applications.length,1);
 click({deleteApplication:'demo-agents'});assert.equal(JSON.parse(storage.get('vne-pary-v1')).applications.length,0);
 click({view:'people'});assert.match(nodes.get('#results').innerHTML,/Ирина Тестовая/);assert.match(nodes.get('#results').innerHTML,/Анна Морозова/);
 click({view:'events'});click({eventTeams:'avito-ml-2026'});assert.match(nodes.get('#results').innerHTML,/Данные решают/);assert.doesNotMatch(nodes.get('#results').innerHTML,/Агенты хороших идей/);
});

test('серверная афиша получает опубликованные события и показывает живую очередь источников',async()=>{
 const html=readFileSync(new URL('../portable/vne-pary.html',import.meta.url),'utf8'),script=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1],handlers={},nodes=new Map();
 for(const name of ['#app','#modal','#results','#toast','.catalog'])nodes.set(name,{innerHTML:'',addEventListener(){},showModal(){this.open=true;},close(){this.open=false;},classList:{add(){},remove(){}},scrollIntoView(){}});
 const candidate={id:'import-aaaaaaaaaaaaaaaaaaaa',title:'Конкурс исследований для студентов',excerpt:'Приглашаем студентов разных направлений представить исследования городской среды.',category:'Инженерия и наука',type:'Конкурс',format:'Онлайн',sourceName:'Тестовый источник',sourceUrl:'https://contest.example/research',url:'https://contest.example/research',reviewNote:'Проверьте условия',deadline:'2026-12-20',provenance:[],deadlineEvidence:['Заявки до 20 декабря 2026']};
 const live={serverAvailable:true,running:false,schedulerActive:true,intervalMinutes:30,lastRunAt:'2026-12-01T09:00:00Z',lastRunStatus:'succeeded',sources:[{id:'tg-test',kind:'telegram',name:'Тестовый канал',url:'https://t.me/s/test_channel',enabled:true,status:'ok'}],pending:[candidate]},published=[];
 const requests=[];const mockFetch=async(url,options={})=>{requests.push({url,method:options.method,body:options.body});let payload;if(url==='/api/session')payload={server:true,user:{id:'editor',username:'editor',role:'editor'}};else if(url==='/api/community')payload={teams:[],people:[],me:{profile:{id:'editor',name:'',avatar:'',university:'',group:'',role:'',skills:[],interests:[],about:'',portfolio:'',contact:'',hours:5,format:'Онлайн',openToTeam:true},saved:[],applications:[]}};else if(url==='/api/events')payload={events:published};else if(url==='/api/collector')payload=live;else if(url.endsWith('/review')){const body=JSON.parse(options.body);assert.equal(body.action,'publish');published.push({...candidate,...body.fields,id:candidate.id,verifiedOn:'2026-12-01',deadlineAt:null,tags:['Найдено автоматически'],color:'lavender',symbol:'calendar',sources:[{label:'Тестовый канал',url:candidate.sourceUrl}],eligibility:body.fields.eligibility,dates:'Декабрь 2026',team:'Индивидуально',prize:'Диплом',location:'Онлайн',deadlineNote:'Проверено'});live.pending=[];payload={event:published[0]};}else throw new Error('Unexpected request '+url);return new Response(JSON.stringify(payload),{headers:{'content-type':'application/json'}});};
 class MockFormData{constructor(form){this.values=form.values;}entries(){return Object.entries(this.values)[Symbol.iterator]();}get(name){return this.values[name]??null;}has(name){return this.values[name]!==undefined;}}
 const context=vm.createContext({Date:FixedDate,URL,TextEncoder,AbortSignal,fetch:mockFetch,location:{protocol:'http:'},FormData:MockFormData,document:{querySelector:s=>nodes.get(s),addEventListener:(type,fn)=>handlers[type]=fn,body:{classList:{add(){},remove(){}}}},localStorage:{getItem:()=>null,setItem(){}},window:{scrollTo(){}},setTimeout:()=>0,clearTimeout(){},setInterval:()=>0});new vm.Script(script).runInContext(context);
 const flush=async()=>{for(let i=0;i<35;i++)await Promise.resolve();};await flush();
 const click=dataset=>handlers.click({target:{closest:()=>({dataset,matches:()=>false})}});
 click({action:'sources'});await flush();assert.match(nodes.get('#results').innerHTML,/Автосбор включён/);assert.match(nodes.get('#results').innerHTML,/Конкурс исследований/);
 click({review:candidate.id});assert.match(nodes.get('#modal').innerHTML,/review-event-form/);
 const error={textContent:''},submit={disabled:false};handlers.submit({preventDefault(){},target:{id:'review-event-form',dataset:{candidate:candidate.id},values:{title:candidate.title,description:candidate.excerpt,category:candidate.category,type:'Конкурс',format:'Онлайн',eligibility:'Студенты любых вузов и направлений.',deadline:'2026-12-20',url:candidate.url,confirmed:'on'},querySelector:s=>s==='.form-error'?error:submit}});await flush();assert.equal(error.textContent,'');assert.equal(published.length,1);
 click({view:'events'});assert.match(nodes.get('#results').innerHTML,/Конкурс исследований/);click({detail:candidate.id});assert.match(nodes.get('#modal').innerHTML,/Студенты любых вузов/);assert.ok(requests.some(r=>r.method==='POST'&&r.url.endsWith('/review')));
});

test('стажировки доступны отдельной кнопкой, фильтруются и не предлагают командную заявку',()=>{
 const html=readFileSync(new URL('../portable/vne-pary.html',import.meta.url),'utf8'),script=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1],handlers={},nodes=new Map();
 for(const name of ['#app','#modal','#results','#toast','.catalog'])nodes.set(name,{innerHTML:'',addEventListener(){},showModal(){this.open=true;},close(){this.open=false;},classList:{add(){},remove(){}},scrollIntoView(){}});
 const context=vm.createContext({Date:FixedDate,URL,TextEncoder,document:{querySelector:s=>nodes.get(s),addEventListener:(type,fn)=>handlers[type]=fn,body:{classList:{add(){},remove(){}}}},localStorage:{getItem:()=>null,setItem(){}},window:{scrollTo(){}},setTimeout:()=>0,clearTimeout(){},setInterval:()=>0});new vm.Script(script).runInContext(context);
 const click=dataset=>handlers.click({target:{closest:()=>({dataset,matches:()=>false})}});
 click({kind:'Стажировка'});assert.match(nodes.get('#app').innerHTML,/Только оплачиваемые/);assert.match(nodes.get('#results').innerHTML,/Ozon Camp/);assert.match(nodes.get('#results').innerHTML,/ДРТ: стажировка/);assert.doesNotMatch(nodes.get('#results').innerHTML,/Хакатон ЮKassa/);assert.doesNotMatch(nodes.get('#results').innerHTML,/Найти команду на событие/);
 handlers.change({target:{id:'paidOnly-filter',type:'checkbox',checked:true}});assert.doesNotMatch(nodes.get('#results').innerHTML,/ДРТ: стажировка/);assert.match(nodes.get('#results').innerHTML,/Young&amp;&amp;Yandex/);
 handlers.change({target:{id:'maxHours-filter',value:'20'}});assert.match(nodes.get('#results').innerHTML,/T2:/);assert.match(nodes.get('#results').innerHTML,/Альфа-Будущее/);assert.doesNotMatch(nodes.get('#results').innerHTML,/Ozon Camp/);
 click({detail:'intern-alfa'});assert.match(nodes.get('#modal').innerHTML,/На сайт работодателя/);assert.match(nodes.get('#modal').innerHTML,/Оплата и занятость/);assert.match(nodes.get('#modal').innerHTML,/Индивидуальный/);assert.doesNotMatch(nodes.get('#modal').innerHTML,/Собрать свою команду/);
 click({kind:''});assert.match(nodes.get('#results').innerHTML,/Хакатон ЮKassa/);assert.match(nodes.get('#results').innerHTML,/Ozon Camp/);click({action:'competitions'});assert.match(nodes.get('#results').innerHTML,/Хакатон ЮKassa/);assert.doesNotMatch(nodes.get('#results').innerHTML,/Ozon Camp/);click({kind:''});assert.match(nodes.get('#results').innerHTML,/Ozon Camp/);click({kind:'Стажировка'});handlers.change({target:{id:'entryKind-filter',value:'vacancy'}});assert.doesNotMatch(nodes.get('#results').innerHTML,/Ozon Camp/);handlers.change({target:{id:'entryKind-filter',value:'program'}});assert.match(nodes.get('#results').innerHTML,/Ozon Camp/);
});
