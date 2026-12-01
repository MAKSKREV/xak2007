import {eventStatus,daysToDeadline} from './core.js';
export function opportunityMatch(event,profile={}){
 const reasons=[],notes=[],skills=profile.skills||[],interests=profile.interests||[];const personal=!!(skills.length||interests.length);let score=0;
 if(interests.includes(event.category)){score+=40;reasons.push('Твоё направление');}
 const text=[event.title,event.description,...(event.tags||[])].join(' ').toLocaleLowerCase('ru');
 const common=skills.filter(skill=>{const needle=skill.toLocaleLowerCase('ru');return needle.length>1&&text.includes(needle);});
 if(common.length){score+=Math.min(30,common.length*15);reasons.push('Навыки: '+common.slice(0,3).join(', '));}
 if(personal&&profile.format==='Онлайн'&&event.format==='Онлайн'){score+=10;reasons.push('Можно онлайн');}
 if(personal&&event.type==='Стажировка'){
  if(Number.isFinite(event.minHours)&&Number.isFinite(profile.hours)){
   if(profile.hours>=event.minHours){score+=20;reasons.push('Подходит по времени');}
   else{score-=40;notes.push('Нужно от '+event.minHours+' ч/нед., у тебя '+profile.hours);}
  }else notes.push('График нужно уточнить');
 }
 return {score,reasons,notes,personal};
}
export function recommendOpportunities(events,profile={},now=new Date()){
 const ranked=events.filter(ev=>['open','today','rolling','positions','announced','upcoming'].includes(eventStatus(ev,now))).map(event=>({event,...opportunityMatch(event,profile)})).sort((a,b)=>b.score-a.score||(a.event.deadline||'9999').localeCompare(b.event.deadline||'9999'));
 if(ranked[0]?.personal)return ranked;
 const picked=[],directions=new Set();
 const internship=ranked.find(x=>x.event.type==='Стажировка'&&['open','today','rolling'].includes(eventStatus(x.event,now)));
 if(internship){picked.push(internship);directions.add(internship.event.category);}
 for(const item of ranked){if(picked.length>=4)break;if(!directions.has(item.event.category)){picked.push(item);directions.add(item.event.category);}}
 return [...picked,...ranked.filter(x=>!picked.includes(x))];
}
export function upcomingDeadlines(events,now=new Date()){
 return events.filter(ev=>['open','today'].includes(eventStatus(ev,now))&&daysToDeadline(ev,now)>=0&&daysToDeadline(ev,now)<=7).sort((a,b)=>(a.deadlineAt||a.deadline).localeCompare(b.deadlineAt||b.deadline));
}
