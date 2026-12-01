import {escapeHTML as e,initialState} from './core.js';
export function createAccountUI(host){
 let available=false,user=null,catalog={teams:[],people:[]},busy=false,mode='login';
 const online=()=>available;
 const loggedIn=()=>!!user;
 const isEditor=()=>user?.role==='editor';
 async function request(url,method='GET',body){
  const response=await fetch(url,{method,credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:{},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(12000)});
  const payload=await response.json();if(!response.ok)throw new Error(payload.error||'Запрос не выполнен.');return payload;
 }
 async function refresh(render=true){
  const previousID=user?.id;
  const [session,data]=await Promise.all([request('/api/session'),request('/api/community')]);
  user=session.user;catalog=data;available=true;
  host.setRemoteState(user&&data.me?{...initialState(),...data.me,teams:data.teams.filter(t=>t.mine)}:null);
  if(render||previousID!==user?.id)host.shell();else host.renderResults();
 }
 async function mutate(url,method,body){if(!user)throw new Error('Войдите в аккаунт, чтобы продолжить.');await request(url,method,body);await refresh();}
 function button(){return `<button class="button secondary account-button" data-account="${user?'manage':'login'}">${user?e(user.username):available?'Войти':'Аккаунт'}</button>`;}
 function show(next='login'){
  if(!available){host.openModal(`<span class="modal-eyebrow">АВТОНОМНЫЙ ПРОСМОТР</span><h2 id="modal-title">Аккаунты работают на сервере</h2><p>Здесь можно посмотреть сайт и заполнить локальный профиль. Чтобы участники видели друг друга, открой серверную версию приложения.</p><button class="button primary full" data-action="close">Понятно</button>`);return;}
  if(user){host.openModal(`<span class="modal-eyebrow">ТВОЙ АККАУНТ</span><h2 id="modal-title">${e(user.username)}</h2><p>Профиль, избранное, команды и отклики сохраняются на сервере.</p><div class="detail-actions"><button class="button primary" data-view="profile">Мой профиль</button>${isEditor()?'<button class="button secondary" data-view="sources">Панель редактора</button>':''}<button class="button secondary" data-account="logout">Выйти</button></div><p class="disclaimer">После выхода на этом устройстве снова будет показан локальный профиль.</p>`);return;}
  mode=next;
  host.openModal(`<span class="modal-eyebrow">ВНЕ ПАРЫ · АККАУНТ</span><h2 id="modal-title">${mode==='register'?'Давай знакомиться':'С возвращением'}</h2><form id="auth-form"><label>Логин<input name="username" required minlength="3" maxlength="30" pattern="[a-zA-Z0-9_]{3,30}" autocomplete="username" placeholder="Латинские буквы, цифры и _"></label><label>Пароль<input name="password" type="password" required minlength="10" maxlength="128" autocomplete="${mode==='register'?'new-password':'current-password'}" placeholder="Не меньше 10 символов"></label><p class="form-error" role="alert"></p><button class="button primary full" type="submit">${mode==='register'?'Создать аккаунт':'Войти'}</button></form><button class="text-button auth-switch" data-account="${mode==='register'?'login':'register'}">${mode==='register'?'Уже есть аккаунт? Войти':'Впервые здесь? Зарегистрироваться'}</button><p class="disclaimer">Локальный профиль останется на устройстве. После входа можно перенести его через редактор профиля. Восстановление пароля пока не подключено.</p>`);
 }
 function handleClick(button){const action=button.dataset.account;if(!action)return false;if(action==='logout'){if(busy)return true;busy=true;request('/api/auth/logout','POST',{}).then(()=>refresh()).then(()=>{host.modal.close();host.toast('Вы вышли из аккаунта.');}).catch(err=>host.toast(err.message)).finally(()=>busy=false);}else show(action==='manage'?'login':action);return true;}
 async function submit(form){if(form.id!=='auth-form')return false;if(busy)return true;busy=true;const data=new FormData(form),error=form.querySelector('.form-error'),button=form.querySelector('[type=submit]');if(button)button.disabled=true;
  try{await request('/api/auth/'+mode,'POST',{username:data.get('username'),password:data.get('password')});await refresh();host.modal.close();host.navigate('home');host.toast(mode==='register'?'Аккаунт создан. Заполни профиль для рекомендаций.':'Вы вошли в аккаунт.');}catch(err){if(error)error.textContent=err.message;}finally{busy=false;if(button)button.disabled=false;}return true;
 }
 async function init(){if(typeof location==='undefined'||!/^https?:$/.test(location.protocol)||typeof fetch!=='function')return;try{await refresh();setInterval(()=>{if(!busy&&!host.modal.open)refresh(false).catch(()=>{});},30000);}catch{/* Static hosting and portable HTML keep the local experience. */}}
 return {init,refresh,mutate,online,loggedIn,isEditor,button,handleClick,submit,show,teams:()=>catalog.teams,people:()=>catalog.people};
}
