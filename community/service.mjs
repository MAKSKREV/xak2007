import {randomBytes,randomUUID,scrypt as scryptCallback,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {events} from '../dist/data.js';
import {blankProfile} from '../dist/core.js';
import {validateProfile,createTeam,teamAccepts} from '../dist/community.js';
const scrypt=promisify(scryptCallback),SESSION_MS=7*86400000;
export class APIError extends Error{constructor(status,message){super(message);this.status=status;}}
const fail=(status,message)=>{throw new APIError(status,message);};
const digest=value=>createHash('sha256').update(value).digest('hex');
const tokenFrom=cookie=>String(cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('vp_session='))?.slice(11)||'';
const publicUser=u=>({id:u.id,username:u.username,role:u.role});
const exposedProfile=(u,includeContact=false)=>({...u.profile,id:u.id,contact:includeContact||u.profile.shareContact?u.profile.contact:'',mine:false});
const requireUser=u=>u||fail(401,'Войдите в аккаунт.');

export function createCommunityService(store,{now=()=>new Date(),getEvents=async()=>events}={}){
 const attempts=new Map();
 function limit(key){const time=now().getTime(),previous=attempts.get(key);if(!previous||time-previous.start>15*60000){attempts.set(key,{start:time,count:1});if(attempts.size>5000)for(const[k,v]of attempts)if(time-v.start>15*60000)attempts.delete(k);return;}if(++previous.count>20)fail(429,'Слишком много попыток. Попробуйте через 15 минут.');}
 async function session(cookie){const token=tokenFrom(cookie);if(!token)return null;const data=await store.read(),found=data.sessions.find(s=>s.hash===digest(token)&&s.expiresAt>now().getTime());return found?data.users.find(u=>u.id===found.userId)||null:null;}
 function addSession(data,user){const token=randomBytes(32).toString('base64url'),time=now().getTime();data.sessions=data.sessions.filter(s=>s.expiresAt>time);const own=data.sessions.filter(s=>s.userId===user.id);if(own.length>=10){const oldest=own.sort((a,b)=>a.expiresAt-b.expiresAt)[0];data.sessions=data.sessions.filter(s=>s!==oldest);}data.sessions.push({userId:user.id,hash:digest(token),expiresAt:time+SESSION_MS});return token;}
 function snapshot(data,actor){
  const teams=data.teams.map(t=>({...t,ownerName:data.users.find(u=>u.id===t.ownerId)?.profile.name||'Участник',mine:t.ownerId===actor?.id,demo:false}));
  const people=actor?data.users.filter(u=>u.profile.publicProfile&&u.profile.name&&u.profile.skills.length).map(u=>({...exposedProfile(u),mine:u.id===actor.id})):[];
  if(!actor)return {teams,people,me:null};
  const applications=data.applications.filter(a=>a.userId===actor.id||data.teams.some(t=>t.id===a.teamId&&t.ownerId===actor.id)).map(a=>{const team=data.teams.find(t=>t.id===a.teamId);return {...a,incoming:team.ownerId===actor.id,teamTitle:team.title,applicant:a.userId===actor.id?undefined:a.profile};});
  return {teams,people,me:{profile:{...actor.profile,id:actor.id},saved:actor.saved,applications}};
 }
 async function handle({method,pathname,body={},cookie='',ip='local'}){
  const actor=await session(cookie);
  if(method==='GET'&&pathname==='/api/session')return {body:{server:true,user:actor?publicUser(actor):null}};
  if(method==='GET'&&pathname==='/api/community')return {body:snapshot(await store.read(),actor)};
  if(method==='POST'&&['/api/auth/register','/api/auth/login'].includes(pathname)){
   limit('ip:'+ip);
   const username=String(body.username||'').trim().toLowerCase(),password=body.password;
   if(!/^[a-z0-9_]{3,30}$/.test(username))fail(400,'Логин: от 3 до 30 латинских букв, цифр или знаков _.');
   if(typeof password!=='string'||password.length<10||password.length>128)fail(400,'Пароль должен содержать от 10 до 128 символов.');
   if(pathname.endsWith('/register')){
    const salt=randomBytes(16).toString('hex'),hash=Buffer.from(await scrypt(password,salt,64)).toString('hex');
    return store.mutate(data=>{if(data.users.some(u=>u.username===username))fail(409,'Этот логин уже занят.');const user={id:randomUUID(),username,passwordHash:hash,salt,role:'member',profile:blankProfile(),saved:[],createdAt:now().toISOString()};data.users.push(user);return {status:201,body:{user:publicUser(user)},token:addSession(data,user)};});
   }
   const user=(await store.read()).users.find(u=>u.username===username),salt=user?.salt||'00000000000000000000000000000000',actual=Buffer.from(await scrypt(password,salt,64));
   if(!user||!timingSafeEqual(actual,Buffer.from(user.passwordHash,'hex')))fail(401,'Неверный логин или пароль.');
   return store.mutate(data=>{const fresh=data.users.find(u=>u.id===user.id);return {body:{user:publicUser(fresh)},token:addSession(data,fresh)};});
  }
  if(method==='POST'&&pathname==='/api/auth/logout'){const hash=digest(tokenFrom(cookie));await store.mutate(data=>{data.sessions=data.sessions.filter(s=>s.hash!==hash);});return {body:{ok:true},clearCookie:true};}
  if(!/^\/api\/(?:me\/|teams(?:\/|$)|applications\/)/.test(pathname))return null;
  requireUser(actor);
  const catalog=await getEvents();
  return store.mutate(data=>{
   const user=data.users.find(u=>u.id===actor.id);
   if(method==='PUT'&&pathname==='/api/me/profile'){
    user.profile=validateProfile(body);return {body:{ok:true}};
   }
   if(method==='PUT'&&pathname==='/api/me/saved'){
    if(!Array.isArray(body.saved)||body.saved.length>1000||body.saved.some(id=>typeof id!=='string'||id.length>100))fail(400,'Некорректное избранное.');user.saved=[...new Set(body.saved)];return {body:{ok:true}};
   }
   if(method==='POST'&&pathname==='/api/teams'){
    const team=createTeam(body,user.profile,randomUUID(),now(),catalog);Object.assign(team,{ownerId:user.id,mine:undefined,memberIds:[user.id]});data.teams.unshift(team);return {status:201,body:{id:team.id}};
   }
   const teamRoute=pathname.match(/^\/api\/teams\/([a-z0-9-]+)(\/applications)?$/);
   if(teamRoute){const team=data.teams.find(t=>t.id===teamRoute[1]);if(!team)fail(404,'Команда не найдена.');
    if(method==='PATCH'&&!teamRoute[2]){if(team.ownerId!==user.id)fail(403,'Изменять набор может только капитан.');if(typeof body.closed!=='boolean')fail(400,'Укажите состояние набора.');team.closed=body.closed;return {body:{ok:true}};}
    if(method==='POST'&&teamRoute[2]){
     validateProfile(user.profile);if(team.ownerId===user.id||team.memberIds.includes(user.id))fail(409,'Вы уже в этой команде.');if(!teamAccepts(team,now(),catalog))fail(409,'Набор в эту команду недоступен.');
     if(data.applications.some(a=>a.teamId===team.id&&a.userId===user.id&&['pending','accepted'].includes(a.status)))fail(409,'У вас уже есть отклик на эту команду.');
     const message=String(body.message||'').trim();if(message.length<15||message.length>1200)fail(400,'Отклик: от 15 до 1200 символов.');
     const application={id:randomUUID(),teamId:team.id,userId:user.id,message,profile:exposedProfile(user,body.shareContact===true),createdAt:now().toISOString(),status:'pending'};data.applications.unshift(application);return {status:201,body:{id:application.id}};
    }
   }
   const applicationRoute=pathname.match(/^\/api\/applications\/([a-z0-9-]+)$/);
   if(method==='PATCH'&&applicationRoute){const a=data.applications.find(a=>a.id===applicationRoute[1]);if(!a)fail(404,'Отклик не найден.');const team=data.teams.find(t=>t.id===a.teamId),status=body.status;
    if(status==='withdrawn'){if(a.userId!==user.id)fail(403,'Это чужой отклик.');}
    else{if(team.ownerId!==user.id)fail(403,'Ответить может только капитан.');if(!['accepted','rejected'].includes(status))fail(400,'Неизвестный ответ.');}
    if(a.status!=='pending')fail(409,'На этот отклик уже ответили.');
    if(status==='accepted'){if(!teamAccepts(team,now(),catalog))fail(409,'В команде нет свободных мест или набор завершён.');if(team.memberIds.includes(a.userId))fail(409,'Участник уже в команде.');team.members++;team.memberIds.push(a.userId);}
    a.status=status;a.updatedAt=now().toISOString();return {body:{ok:true}};
   }
   fail(404,'Метод API не найден.');
  });
 }
 return {session,handle};
}
