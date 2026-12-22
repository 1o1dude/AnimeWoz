let accountUser=null, shelf=[], resumeTarget=null, currentRoom='',roomVersion=0, apiOnline=false, queue=Promise.resolve();
const profileDialog=$('profile'), panel=$('profile-body');
function action(text,fn,style='quiet'){
 const b=node('button',text,style);b.type='button';b.onclick=fn;return b;
}
const communityHost='https://animewoz.adeptghost4096.chatgpt.site';
const pagesHost=location.origin==='https://1o1dude.github.io';
// Private mode fallback stays in this page's memory only.
const pendingViews=new Map();
function offlineViews() {
 if(!accountUser)return [];
 const rows=read('animewoz.retry.v1.'+accountUser,[]);
 return Array.isArray(rows)?rows.filter(r=>r?.kind==='view'&&byId.has(r.item)&&Number.isSafeInteger(r.season)&&Number.isSafeInteger(r.episode)):[];
}
function cacheFailedView(item,row){
 if(!accountUser)return false;
 const key='animewoz.retry.v1.'+accountUser;
 const list=offlineViews().filter(r=>r.item!==item);
 if(row)list.unshift(row);
 try{
   if(list.length)localStorage.setItem(key,JSON.stringify(list));else localStorage.removeItem(key);
   return true;
 }catch{return false}
}
function includeOffline(){
 for(const row of offlineViews().reverse())shelf=[row,...shelf.filter(r=>r.kind!=='view'||r.item!==row.item)];
}
function lastView(id) {
 if(!accountUser)return null;
 const row=pendingViews.get(id)||shelf.find(r=>r.kind==='view'&&r.item===id);
 return Number.isInteger(row?.season)&&row.season>=0&&Number.isInteger(row.episode)&&row.episode>0?row:null;
}
let tabSession='';
async function requestApi(route,body){
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),15000);
 const headers={};
 if(body)headers['Content-Type']='application/json';
 if(tabSession)headers.Authorization='Bearer '+tabSession;
 let res,data;
 try{
  res=await fetch((pagesHost?communityHost:'')+'/api/'+route,{
   method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,
   credentials:tabSession||body?.sessionMode==='tab'?'omit':pagesHost?'include':'same-origin',
   keepalive:route==='shelf',cache:'no-store',signal:ctrl.signal,redirect:'error'
  });
  if(!res.headers.get('Content-Type')?.includes('application/json'))throw Error();
  data=await res.json();
 }catch{throw Error('Нет ответа от сервера. Проверь подключение и повтори попытку.')}
 finally{clearTimeout(timer)}
 if(!res.ok){
  if(res.status===401&&accountUser&&route!=='login'){
   tabSession='';applyProfile({});refreshDiscussion();if(profileDialog.open)showProfile();
   notice('Сеанс завершён. Войди снова.');
  }
  throw Error(data.error||'Попробуй ещё раз');
 }
 return data;
}
async function authenticate(registering,credentials){
 const data=await requestApi(registering?'register':'login',credentials);
 const verified=await requestApi('me');
 if(verified.name===data.name)return verified;
 const temp=await requestApi('login',{...credentials,sessionMode:'tab'});
 if(!/^[a-f0-9]{64}$/.test(temp.tabSession||''))throw Error('Браузер не сохранил вход. Обнови страницу.');
 tabSession=temp.tabSession;
 try{
  const profile=await requestApi('me');
  if(profile.name!==data.name)throw Error('Не удалось подтвердить вход.');
  return profile;
 }catch(e){tabSession='';throw e}
}
function applyProfile(data){
 const previousUser=accountUser;
 if(previousUser!==(data.name||null)){pendingViews.clear();resumeTarget=null}
 accountUser=data.name||null;shelf=data.items||[];includeOffline();
 $('account').textContent=accountUser?'Мой профиль':'Войти';
 favorites.clear();
 for(const id of accountUser?shelf.filter(r=>r.kind==='heart').map(r=>r.item):read(storageKey,[]))if(byId.has(id))favorites.add(id);
 $('saved-count').textContent=favorites.size;
 if(previousUser!==accountUser){
   retryViews();
   syncWatchProfile(previousUser);
 }
 if(homeReady)renderCatalog();
 if(watchTitle)setFavorite($('save-one-punch'),watchTitle,false);
 for(const b of document.querySelectorAll('[data-favorite]'))if(byId.has(b.dataset.favorite))setFavorite(b,byId.get(b.dataset.favorite),true);
}
function changeShelf(item,kind,on,season=0,episode=1){
 const actor=accountUser;
 queue=queue.then(async()=>{
  if(!actor||actor!==accountUser)return;
  try{
   const data=await requestApi('shelf',{actor,item,kind,on,season,episode});
   if(actor===accountUser){if(kind==='view')cacheFailedView(item,null);shelf=data.items;includeOffline();if(profileDialog.open)showProfile()}
  }catch{
   if(actor===accountUser&&kind==='view'&&on&&cacheFailedView(item,{item,kind,season,episode})){
    includeOffline();
    notice('Серия сохранена на этом устройстве. Повторим синхронизацию при подключении.');
    if(profileDialog.open)showProfile();
    return;
   }
   if(actor===accountUser){applyProfile({name:actor,items:shelf});notice('Изменение не сохранено. Проверь подключение.')}
  }
 });
 return queue;
}
function notice(text){
 const toast=node('div',text,'aw-toast');toast.role='status';document.body.append(toast);setTimeout(()=>toast.remove(),4800);
}
function syncFavorite(id,on){changeShelf(id,'heart',on)}
function retryViews(){
 for(const row of offlineViews().reverse())if(!pendingViews.has(row.item))recordView(row.item,row.season,row.episode);
}
window.addEventListener('online',retryViews);
function recordView(id,season,episode){
 if(!accountUser||!Number.isInteger(episode)||episode<1)return;
 const row={item:id,season,episode,kind:'view'};
 pendingViews.set(id,row);
 changeShelf(id,'view',true,season,episode).finally(()=>{
   if(pendingViews.get(id)===row)pendingViews.delete(id);
 });
}
function reopen(item){
 profileDialog.close();
 const title=byId.get(item.item);
 if(!hasWatchPage(title)){openTitle(title);return}
 item=lastView(item.item)||item;
 resumeTarget={id:item.item,season:item.season,episode:item.episode};
 const hash='#'+(title===favoriteTitle?'admin-favorites':'watch='+title.id)+'&season='+item.season;
 if(location.hash===hash)updateWatchRoute();else location.hash=hash;
}
function showProfile(){
 panel.replaceChildren(node('h2',accountUser?'@'+accountUser:'Профиль AnimeWoz'));
 if(!profileDialog.open)profileDialog.showModal();
 if(!apiOnline){
  panel.append(node('p','Сервер профилей недоступен. Избранное гостя хранится на этом устройстве.'),action('Повторить',async()=>{await connectProfile();showProfile()}));return;
 }
 if(!accountUser){
  const form=node('form'),user=node('input'),pass=node('input'),msg=node('p');
  let registering=false;
  const help=node('p','Ник от 3 до 24 символов. Подойдут русские и латинские буквы, цифры и знак _. Пароль от 10 до 128 символов.');
  help.id='account-help';help.hidden=true;
  msg.setAttribute('role','alert');
  user.autocapitalize='none';user.spellcheck=false;user.autocomplete='username';
  user.setAttribute('aria-describedby',help.id);
  pass.setAttribute('aria-describedby',help.id);
  const validate=()=>{
   const nick=user.value.trim().toLowerCase();
   user.setCustomValidity(!/^[a-zа-яё0-9_]{3,24}$/.test(nick)?'Ник должен содержать 3–24 буквы, цифры или знак _. Пробелы внутри ника не допускаются.':'');
   pass.setCustomValidity(pass.value.length<10?'Добавь ещё '+(10-pass.value.length)+' симв. Минимум — 10.':'');
  };
  form.addEventListener('input',validate);
  form.addEventListener('invalid',e=>{if(e.target===user||user.validity.valid)msg.textContent=e.target.validationMessage},true);
  user.placeholder='Ник';user.autocomplete='username';user.required=true;user.maxLength=24;
  pass.placeholder='Пароль от 10 символов';pass.type='password';pass.autocomplete='current-password';pass.required=true;pass.minLength=10;pass.maxLength=128;
  for(const field of [user,pass])field.setAttribute('aria-label',field.placeholder);
  const submit=node('button','Войти','primary');
  const mode=action('Создать аккаунт',()=>{registering=!registering;help.hidden=!registering;mode.textContent=registering?'Уже есть аккаунт':'Создать аккаунт';submit.textContent=registering?'Зарегистрироваться':'Войти';pass.autocomplete=registering?'new-password':'current-password';msg.textContent=''});
  form.append(node('p','Сохраняй любимые аниме, возвращайся к сериям и обсуждай их. Ник виден в комментариях.'),help,user,pass,submit,mode,msg);
  form.onsubmit=async e=>{
   e.preventDefault();validate();if(!form.reportValidity())return;submit.disabled=mode.disabled=true;
   try{const data=await authenticate(registering,{name:user.value,password:pass.value});
    pass.value='';
    applyProfile(data);refreshDiscussion();showProfile()}
   catch(err){msg.textContent=err.message}finally{submit.disabled=mode.disabled=false}
  };
  panel.append(form);user.focus();return;
 }
 if(tabSession)panel.append(node('p','Вход действует в этой вкладке до 6 часов. После обновления страницы войди снова. Список и история сохраняются в аккаунте.'));
 panel.append(action('Выйти',async()=>{try{await queue;await requestApi('logout',{});tabSession='';applyProfile({});refreshDiscussion();profileDialog.close()}catch{notice('Не удалось выйти')}}));
 for(const [key,label,empty] of [['pin','Закреплено','Закрепи тайтл из списка или истории.'],['view','История просмотра','Здесь появятся запущенные серии. Сезон и серия сохраняются при смене плеера.'],['heart','Мой список','Добавляй аниме сердечком на карточке.']]){
  const list=shelf.filter(r=>r.kind===key&&byId.has(r.item));
  panel.append(node('h3',label+' · '+list.length));
  if(!list.length)panel.append(node('p',empty));
  for(const row of list){
   const line=node('div','','aw-line'),pin=shelf.some(r=>r.item===row.item&&r.kind==='pin');
   const name=byId.get(row.item).name+(key==='view'?' · '+(catalogPlayback[row.item]?.[row.season]?.name||('Сезон '+(row.season+1)))+' · Серия '+row.episode:'');
   line.append(action(name,()=>reopen(row)),action(pin?'Открепить':'Закрепить',()=>changeShelf(row.item,'pin',!pin)));
   if(key==='view')line.append(action('Убрать',()=>changeShelf(row.item,'view',false)));
   panel.append(line);
  }
 }
}
$('account').onclick=showProfile;
$('close-profile').onclick=()=>profileDialog.close();
function refreshDiscussion(){
 if(!currentRoom)return;
 const room=currentRoom,version=++roomVersion;
 const feed=$('thread'),composer=$('composer');
 feed.replaceChildren();composer.replaceChildren();
 if(!apiOnline){composer.append(node('p','Подключение к обсуждению…'),action('Повторить',connectProfile));return}
 let parent=null;
 const area=node('textarea'),prompt=node('p'),error=node('p'),send=action('Отправить',async()=>{
  if(!area.value.trim())return;
  send.disabled=true;
  try{await requestApi('comment',{actor:accountUser,room,parent,body:area.value});if(version===roomVersion)refreshDiscussion()}
  catch(e){error.textContent=e.message}finally{send.disabled=false}
 },'primary');
 area.maxLength=800;area.placeholder='Поделись впечатлениями без спойлеров';area.setAttribute('aria-label','Комментарий');
 const cancel=action('Отменить ответ',()=>{parent=null;prompt.textContent='';cancel.hidden=true});
 cancel.hidden=true;
 if(accountUser)composer.append(prompt,cancel,area,send,error);else composer.append(action('Войти для обсуждения',showProfile));
 async function load(){
  const data=await requestApi('thread?room='+encodeURIComponent(room));
  if(version!==roomVersion)return;
  feed.replaceChildren();
  if(!data.length)feed.append(node('p','Пока тихо. Начни обсуждение первым.'));
  for(const c of data){
   const article=node('article','','aw-comment');
   article.append(node('strong','@'+c.name),node('small',' · '+new Date(c.ts).toLocaleString('ru-RU')));
   if(c.reply){
    const original=data.find(x=>x.id===c.parent);
    article.append(node('blockquote','↳ @'+c.reply+(original?.body?' · '+original.body.slice(0,95):'')));
   }
   article.append(node('p',c.body||'Комментарий удалён'));
   if(c.body&&accountUser)article.append(action('Ответить',()=>{parent=c.id;prompt.textContent='Ответ @'+c.name;cancel.hidden=false;area.focus()}));
   if(c.body&&accountUser===c.name)article.append(action('Удалить',async()=>{
    if(!confirm('Удалить свой комментарий?'))return;
    try{await requestApi('remove',{actor:accountUser,id:c.id});await load()}catch(e){error.textContent=e.message}
   }));
   feed.append(article);
  }
 }
 let loading=false;
 const reload=async()=>{
  if(loading)return;
  loading=true;
  try{await load()}catch{
   if(version===roomVersion){
    if(feed.childElementCount)notice('Не удалось обновить обсуждение. Показаны предыдущие сообщения.');
    else feed.replaceChildren(node('p','Сообщения не загрузились. Нажми «Обновить».'));
   }
  }finally{loading=false}
 };
 composer.append(action('Обновить',reload));reload();
}
function discussion(id,season,episode,film){
 const key=id?id+':'+season+':'+episode:'';
 if(currentRoom===key)return;
 currentRoom=key;roomVersion++;
 if(!id)return;
 $('talk-context').textContent=byId.get(id).name+' · '+(film?'Фильм':'Серия '+episode);
 refreshDiscussion();
}
async function connectProfile(){
 try{const data=await requestApi('me');apiOnline=true;if(data.name||accountUser)applyProfile(data);else $('account').textContent='Войти'}
 catch{apiOnline=false}
 refreshDiscussion();
}
connectProfile();
