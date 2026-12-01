import {events,communityRoles,categories} from './data.js';
import {eventStatus,normalizeProfile,skillList} from './core.js';
export const profileReady=profile=>Boolean(profile?.name?.trim()&&profile?.role&&profile?.skills?.length);
export function validateProfile(raw){
 const p=normalizeProfile(raw);
 if(!p.name)throw new Error('Укажите имя.');
 if(!communityRoles.includes(p.role))throw new Error('Выберите основную роль.');
 if(!p.skills.length)throw new Error('Добавьте хотя бы один навык.');
 if(!p.interests.length||p.interests.some(c=>!categories.includes(c)))throw new Error('Выберите хотя бы одно направление.');
 if(p.portfolio){try{if(new URL(p.portfolio).protocol!=='https:')throw new Error();}catch{throw new Error('Ссылка на портфолио должна начинаться с https://.');}}
 return p;
}
const normalized=s=>s.trim().toLocaleLowerCase('ru');
export function teamMatch(team,profile){
 if(!profileReady(profile))return {score:0,reasons:[],ready:false};
 let score=0;const reasons=[],known=new Set(profile.skills.map(normalized));
 if(team.roles.includes(profile.role)){score+=35;reasons.push('В команде нужна ваша роль');}
 const common=team.skills.filter(s=>known.has(normalized(s)));
 if(common.length){score+=Math.round(35*common.length/Math.max(1,team.skills.length));reasons.push('Совпали навыки: '+common.join(', '));}
 if(profile.interests.includes(team.category)){score+=20;reasons.push('Совпало направление');}
 if(profile.hours>=team.hours){score+=10;reasons.push('Подходит нагрузка');}
 return {score,reasons,ready:true};
}
export function teamAccepts(team,now=new Date(),catalog=events){
 const ev=catalog.find(e=>e.id===team.eventId);
 return !!ev&&ev.type!=='Стажировка'&&['open','today'].includes(eventStatus(ev,now))&&team.members<team.capacity&&!team.closed;
}
export function filterTeams(teams,filters={},profile={},now=new Date()){
 const q=String(filters.query||'').trim().toLocaleLowerCase('ru');
 return teams.filter(t=>(!q||[t.title,t.description,t.ownerName,...t.skills,...t.roles].join(' ').toLocaleLowerCase('ru').includes(q))&&(!filters.eventId||t.eventId===filters.eventId)&&(!filters.role||t.roles.includes(filters.role))&&(!filters.format||t.format===filters.format||t.format==='Любой формат')&&(!filters.beginner||t.beginner)&&(!filters.openOnly||teamAccepts(t,now)))
 .sort((a,b)=>filters.sort==='new'?b.createdAt.localeCompare(a.createdAt):teamMatch(b,profile).score-teamMatch(a,profile).score||b.createdAt.localeCompare(a.createdAt));
}
export function filterPeople(people,filters={}){const q=String(filters.query||'').trim().toLocaleLowerCase('ru');return people.filter(p=>(!q||[p.name,p.about,p.role,p.university,...p.skills].join(' ').toLocaleLowerCase('ru').includes(q))&&(!filters.role||p.role===filters.role)&&(!filters.available||p.openToTeam)&&(!filters.category||p.interests.includes(filters.category)));}
export function createTeam(raw,profile,id,now=new Date(),catalog=events){
 if(!profileReady(profile))throw new Error('Сначала заполните имя, роль и навыки в профиле.');
 const ev=catalog.find(e=>e.id===raw.eventId);
 if(!ev||ev.type==='Стажировка'||!['open','today'].includes(eventStatus(ev,now)))throw new Error('Выберите событие с подтверждённым приёмом заявок.');
 const title=String(raw.title||'').trim().slice(0,70),description=String(raw.description||'').trim().slice(0,1200),roles=skillList(raw.roles).filter(r=>communityRoles.includes(r)),skills=skillList(raw.skills),capacity=Number(raw.capacity),members=Number(raw.members),hours=Number(raw.hours);
 if(title.length<3||description.length<30)throw new Error('Добавьте название от 3 символов и описание от 30 символов.');
 if(!roles.length||!skills.length)throw new Error('Выберите роли и добавьте навыки для команды.');
 if(!Number.isInteger(capacity)||capacity<2||capacity>20||!Number.isInteger(members)||members<1||members>=capacity)throw new Error('Размер команды — от 2 до 20; оставьте хотя бы одно свободное место.');
 if(ev.maxTeamSize&&capacity>ev.maxTeamSize)throw new Error('Для этого события в команде может быть не больше '+ev.maxTeamSize+' человек.');
 if(!Number.isFinite(hours)||hours<1||hours>40)throw new Error('Нагрузка должна быть от 1 до 40 часов в неделю.');
 return {id,eventId:ev.id,title,description,roles,skills,category:ev.category,hours,format:['Онлайн','Очно','Любой формат'].includes(raw.format)?raw.format:'Онлайн',members,capacity,beginner:!!raw.beginner,ownerId:'me',ownerName:profile.name,color:'lavender',mine:true,demo:false,createdAt:now.toISOString()};
}
export function createApplication(state,team,message,now=new Date()){
 if(!profileReady(state.profile))throw new Error('Сначала заполните имя, роль и навыки в профиле.');
 if(team.ownerId==='me')throw new Error('Это ваша команда.');
 if(!teamAccepts(team,now))throw new Error('Набор в эту команду недоступен.');
 if(state.applications.some(a=>a.teamId===team.id))throw new Error('У вас уже есть отклик на эту команду.');
 const clean=String(message||'').trim();if(clean.length<15)throw new Error('Расскажите о себе хотя бы в 15 символах.');
 return {...state,applications:[...state.applications,{teamId:team.id,message:clean.slice(0,1200),createdAt:now.toISOString(),status:'draft'}]};
}
