import test from 'node:test';
import assert from 'node:assert/strict';
import {events,categories} from '../dist/data.js';
import {eventStatus,daysToDeadline,filterEvents,moscowDay,loadState,saveState,STORAGE_KEY,initialState,escapeHTML,safeURL,calendarFile} from '../dist/core.js';
const now=new Date('2026-12-01T12:00:00+03:00');
const get=id=>events.find(e=>e.id===id);
test('статусы отделяют открытый набор, дедлайн сегодня, анонс и архив',()=>{
 assert.equal(eventStatus(get('yookassa-mcp-2026'),now),'open');
 assert.equal(eventStatus(get('vik-2026-27'),now),'today');
 assert.equal(eventStatus(get('hse-tvoyproekt-2027'),now),'announced');
 assert.equal(eventStatus(get('profi-season-10'),now),'closed');
});
test('точный дедлайн закрывается по моменту времени, а не только по дате',()=>{
 const event=get('yookassa-mcp-2026');
 assert.equal(eventStatus(event,new Date('2026-12-04T06:59:59Z')),'today');
 assert.equal(eventStatus(event,new Date('2026-12-04T07:00:00Z')),'closed');
});
test('дедлайн без часа не выдаётся за точный, дата переключается по Москве',()=>{
 const event=get('cyberfinance-2027');
 assert.equal(moscowDay(new Date('2026-12-03T21:00:00Z')),'2026-12-04');
 assert.equal(eventStatus(event,new Date('2026-12-03T20:59:59Z')),'today');
 assert.equal(eventStatus(event,new Date('2026-12-03T21:00:00Z')),'closed');
 assert.equal(daysToDeadline(event,now),2);
});
test('давно не проверенная запись не заявляет об открытой регистрации',()=>{
 assert.equal(eventStatus({...get('dialog-essay-2026'),verifiedOn:'2026-11-01'},now),'stale');
 assert.equal(eventStatus({...get('dialog-essay-2026'),conflictingDates:true},now),'uncertain');
 assert.equal(eventStatus({...get('dialog-essay-2026'),opensOn:'2026-12-10'},now),'upcoming');
});
test('афиша скрывает закрытый набор, архив показывает его отдельно',()=>{
 assert.ok(!filterEvents(events,{},[],now).some(e=>e.id==='profi-season-10'));
 assert.deepEqual(filterEvents(events,{view:'archive'},[],now).map(e=>e.id),['profi-season-10']);
 assert.deepEqual(filterEvents(events,{view:'saved'},['profi-season-10'],now).map(e=>e.id),['profi-season-10']);
});
test('направление, тип, формат и поиск работают совместно',()=>{
 const list=filterEvents(events,{category:categories[0],type:'Хакатон',format:'Онлайн',query:'MCP'},[],now);
 assert.deepEqual(list.map(e=>e.id),['yookassa-mcp-2026']);
 assert.ok(filterEvents(events,{category:categories[2]},[],now).some(e=>e.id==='artmasters-regions-2027'));
 assert.ok(filterEvents(events,{category:categories[3]},[],now).some(e=>e.id==='dialog-essay-2026'));
});
test('ближайшая неделя и открытый приём не включают анонсы или архив',()=>{
 const soon=filterEvents(events,{soon:true},[],now);
 assert.equal(soon.length,6);
 assert.ok(soon.every(e=>['open','today'].includes(eventStatus(e,now))));
 assert.equal(filterEvents(events,{openOnly:true},[],now).length,11);
 assert.equal(filterEvents(events,{query:'несуществующее слово'},[],now).length,0);
});
test('избранное переживает перезагрузку, повреждённое хранилище безопасно',()=>{
 const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
 saveState(storage,{saved:['yookassa-mcp-2026']});assert.ok(values.has(STORAGE_KEY));assert.deepEqual(loadState(storage).saved,['yookassa-mcp-2026']);
 assert.deepEqual(loadState({getItem:()=>'{broken'}),initialState());
 assert.deepEqual(loadState({getItem:()=>JSON.stringify({saved:[null,'a','a',5]})}).saved,['a']);
 assert.deepEqual(loadState({getItem:()=>{throw new Error('denied');}}),initialState());
});
test('календарь сохраняет точное время UTC и честную дату без часа',()=>{
 const timed=calendarFile(get('yookassa-mcp-2026'),now);
 assert.match(timed,/DTSTART:20261204T070000Z/);
 const daily=calendarFile(get('cyberfinance-2027'),now);
 assert.match(daily,/DTSTART;VALUE=DATE:20261203/);assert.match(daily,/DTEND;VALUE=DATE:20261204/);
 for(const line of timed.split('\r\n'))assert.ok(Buffer.byteLength(line,'utf8')<=75);
 assert.throws(()=>calendarFile(get('hse-tvoyproekt-2027'),now),/нет точной/);
});
test('пользовательский текст и ссылки не превращаются в исполняемый код',()=>{
 assert.equal(escapeHTML('<script>"&\'</script>'),'&lt;script&gt;&quot;&amp;&#39;&lt;/script&gt;');
 assert.equal(safeURL('javascript:alert(1)'),'#');assert.equal(safeURL('https://example.com/'),'https://example.com/');
});
test('все карточки имеют источник, дату проверки и опубликованные ограничения',()=>{
 assert.equal(new Set(events.map(e=>e.id)).size,events.length);
 for(const ev of events){assert.ok(ev.sources.length);assert.equal(ev.verifiedOn,'2026-12-01');assert.ok(ev.eligibility);assert.ok(ev.sources.every(s=>safeURL(s.url)!=='#'));if(ev.deadlineAt)assert.equal(moscowDay(new Date(ev.deadlineAt)),ev.deadline);}
});
