export const STORAGE_KEY='vne-pary-v1';
export const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function moscowDay(now=new Date()){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 return ['year','month','day'].map(t=>parts.find(p=>p.type===t).value).join('-');
}
export function dateLabel(date,year=false){return date?new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',...(year?{year:'numeric'}:{}),timeZone:'Europe/Moscow'}).format(new Date(date.length===10?date+'T12:00:00+03:00':date)):'Дата уточняется';}
export function eventStatus(event,now=new Date()){
 const day=moscowDay(now);
 if(event.deadlineAt&&now.getTime()>=Date.parse(event.deadlineAt))return 'closed';
 if(event.deadline&&event.deadline<day)return 'closed';
 if(event.type==='Стажировка'&&!event.deadline){
  if(event.intakeEndsMonth&&day.slice(0,7)>event.intakeEndsMonth)return 'closed';
  const age=(Date.parse(day+'T00:00:00Z')-Date.parse(event.verifiedOn+'T00:00:00Z'))/86400000;
  if(!Number.isFinite(age)||age>14)return 'stale';
  return ['open','rolling'].includes(event.intake)?'rolling':'positions';
 }
 if(event.announcement||!event.deadline)return 'announced';
 if(event.opensOn&&event.opensOn>day)return 'upcoming';
 if(event.conflictingDates)return 'uncertain';
 const age=(Date.parse(day+'T00:00:00Z')-Date.parse(event.verifiedOn+'T00:00:00Z'))/86400000;
 if(!Number.isFinite(age)||age>14)return 'stale';
 return event.deadline===day?'today':'open';
}
export function daysToDeadline(event,now=new Date()){
 if(!event.deadline)return null;
 return Math.round((Date.parse(event.deadline+'T00:00:00Z')-Date.parse(moscowDay(now)+'T00:00:00Z'))/86400000);
}
export function filterEvents(items,filters={},saved=[],now=new Date()){
 const q=String(filters.query||'').trim().toLocaleLowerCase('ru');
 return items.filter(ev=>{
  const status=eventStatus(ev,now);
  if(filters.view==='archive'&&status!=='closed')return false;
  if(filters.view!=='archive'&&filters.view!=='saved'&&status==='closed')return false;
  if(filters.view==='saved'&&!saved.includes(ev.id))return false;
  if(q&&![ev.title,ev.organizer,ev.description,ev.location,ev.category,...ev.tags].join(' ').toLocaleLowerCase('ru').includes(q))return false;
  if(filters.category&&ev.category!==filters.category)return false;
  if(filters.type&&ev.type!==filters.type)return false;
  if(filters.format&&ev.format!==filters.format)return false;
  if(filters.solo&&!ev.solo)return false;
  if(filters.entryKind&&(ev.type!=='Стажировка'||(ev.entryKind||'program')!==filters.entryKind))return false;
  if(filters.paidOnly&&!(ev.type==='Стажировка'&&ev.paid===true))return false;
  if(filters.maxHours&&!(ev.type==='Стажировка'&&Number.isFinite(ev.minHours)&&ev.minHours<=Number(filters.maxHours)))return false;
  if(filters.openOnly&&!['open','today','rolling'].includes(status))return false;
  const days=daysToDeadline(ev,now);
  if(filters.soon&&(days===null||days<0||days>7||!['open','today'].includes(status)))return false;
  return true;
 }).sort((a,b)=>filters.sort==='title'?a.title.localeCompare(b.title,'ru'):filters.sort==='verified'?b.verifiedOn.localeCompare(a.verifiedOn):(a.deadlineAt||a.deadline||'9999').localeCompare(b.deadlineAt||b.deadline||'9999'));
}
export const safeAvatar=value=>typeof value==='string'&&value.length<=240000&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)?value:'';
export function blankProfile(){return {id:'me',name:'',avatar:'',university:'',group:'',role:'',skills:[],interests:[],about:'',portfolio:'',contact:'',hours:5,format:'Онлайн',openToTeam:true,publicProfile:false,shareContact:false};}
const textField=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
export function skillList(value){const list=Array.isArray(value)?value:typeof value==='string'?value.split(','):[];const seen=new Set();return list.filter(x=>typeof x==='string').map(x=>x.trim().slice(0,40)).filter(x=>{const key=x.toLocaleLowerCase('ru');if(!x||seen.has(key))return false;seen.add(key);return true;}).slice(0,20);}
export function normalizeProfile(raw={}){const base=blankProfile();return {...base,name:textField(raw.name,60),avatar:safeAvatar(raw.avatar),university:textField(raw.university,100)||base.university,group:textField(raw.group,40),role:textField(raw.role,60),skills:skillList(raw.skills),interests:skillList(raw.interests).slice(0,6),about:textField(raw.about,1000),portfolio:textField(raw.portfolio,250),contact:textField(raw.contact,100),hours:Number.isFinite(Number(raw.hours))?Math.max(1,Math.min(40,Number(raw.hours))):5,format:['Онлайн','Очно','Любой формат'].includes(raw.format)?raw.format:base.format,openToTeam:raw.openToTeam!==false,publicProfile:raw.publicProfile===true,shareContact:raw.shareContact===true};}
export function initialState(){return {saved:[],profile:blankProfile(),teams:[],applications:[]};}
export function loadState(storage){try{
 const raw=JSON.parse(storage.getItem(STORAGE_KEY)||storage.getItem('mirea-opportunities-v1'));const base=initialState();if(!raw||typeof raw!=='object')return base;
 base.saved=Array.isArray(raw.saved)?[...new Set(raw.saved.filter(s=>typeof s==='string'))]:[];
 if(raw.profile&&typeof raw.profile==='object')base.profile=normalizeProfile(raw.profile);
 if(Array.isArray(raw.teams))base.teams=raw.teams.filter(t=>t&&typeof t.id==='string'&&typeof t.eventId==='string'&&typeof t.title==='string'&&typeof t.description==='string'&&Array.isArray(t.roles)&&t.roles.every(r=>typeof r==='string')&&Array.isArray(t.skills)&&t.skills.every(s=>typeof s==='string')&&Number.isInteger(t.capacity)&&t.capacity>=2&&t.capacity<=20&&Number.isInteger(t.members)&&t.members>=1&&t.members<=t.capacity&&typeof t.ownerId==='string'&&typeof t.category==='string'&&typeof t.createdAt==='string'&&Number.isFinite(t.hours)).slice(0,100).map(t=>({...t,mine:true,ownerId:'me',demo:false,roles:skillList(t.roles),skills:skillList(t.skills)}));
 if(Array.isArray(raw.applications)){const seen=new Set();base.applications=raw.applications.filter(a=>{if(!a||typeof a.teamId!=='string'||typeof a.message!=='string'||typeof a.createdAt!=='string'||seen.has(a.teamId))return false;seen.add(a.teamId);return true;}).slice(0,100).map(a=>({...a,message:a.message.slice(0,1200),status:'draft'}));}
 return base;
 }catch{return initialState();}}
export function saveState(storage,state){storage.setItem(STORAGE_KEY,JSON.stringify(state));}
export const safeURL=url=>{try{const parsed=new URL(url);return parsed.protocol==='https:'?parsed.href:'#';}catch{return '#';}};
const icsEscape=s=>String(s).replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');
function foldICS(line){let result='',current='',size=0;for(const char of line){const bytes=new TextEncoder().encode(char).length;if(size+bytes>74){result+=current+'\r\n';current=' ';size=1;}current+=char;size+=bytes;}return result+current;}
export function calendarFile(event,now=new Date()){
 if(!event.deadline)throw new Error('У события нет точной даты дедлайна.');
 const stamp=date=>new Date(date).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
 const start=event.deadlineAt?'DTSTART:'+stamp(event.deadlineAt):'DTSTART;VALUE=DATE:'+event.deadline.replaceAll('-','');
 const end=event.deadlineAt?'DTEND:'+stamp(Date.parse(event.deadlineAt)+15*60000):'DTEND;VALUE=DATE:'+new Date(Date.parse(event.deadline+'T12:00:00Z')+86400000).toISOString().slice(0,10).replaceAll('-','');
 return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Vne Pary//Student Calendar//RU','CALSCALE:GREGORIAN','BEGIN:VEVENT','UID:'+event.id+'-deadline@vne-pary.local','DTSTAMP:'+stamp(now),start,end,'SUMMARY:'+icsEscape('Дедлайн: '+event.title),'DESCRIPTION:'+icsEscape(event.deadlineNote+'\n'+event.url+'\nПроверьте срок на сайте организатора.'),'URL:'+safeURL(event.url),'END:VEVENT','END:VCALENDAR'].map(foldICS).join('\r\n')+'\r\n';
}
