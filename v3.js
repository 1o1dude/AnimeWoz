;(function(){
const glyphs={search:'M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0',heart:'M12 21 3 12C-2 5 7 0 12 7c5-7 14-2 9 5Z',left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',play:'M6 4v16l14-8Z',info:'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18M12 11v5m0-9v.5',shuffle:'M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-3-3 3 3-3 3',close:'M5 5l14 14M19 5 5 19',star:'M12 1C13 9 15 11 23 12 15 13 13 15 12 23 11 15 9 13 1 12 9 11 11 9 12 1Z'}
const icon=k=>'<svg width="21" height="21" viewBox="0 0 24 24" fill="'+(['play','star'].includes(k)?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+glyphs[k]+'"/></svg>'
const q=s=>document.querySelector(s),nav=q('header nav')
nav.insertAdjacentHTML('afterbegin','<a href="#" id="awHome">Главная</a>')
nav.querySelector('.watch-catalog-link').before(Object.assign(document.createElement('a'),{href:'#selection',textContent:'Подборки'}))
q('.top-actions').insertAdjacentHTML('afterbegin','<button id="awSearch" aria-label="Быстрый поиск">'+icon('search')+'<span>Поиск</span><kbd>Ctrl K</kbd></button>')
q('#saved span').innerHTML=icon('heart')
$('saved').after($('account'))
const features=[
['aot','Атака титанов','Сто лет человечество пряталось за стенами. В день, когда рухнула первая, Эрен поклялся уничтожить всех титанов.','Тёмное фэнтези'],
['jjk','Магическая битва','Чтобы спасти друзей, Юдзи проглатывает проклятый палец. Теперь он делит тело с королём проклятий.','Экшен'],
['demon-slayer','Клинок, рассекающий демонов','Нэдзуко стала демоном. Чтобы вернуть сестре человеческий облик, Тандзиро вступает в ряды охотников.','Приключения'],
['ani-22319','Токийский Гуль','После свидания Канеки просыпается в больнице. Обычная еда вызывает отвращение, а прохожие пахнут слишком вкусно.','Ужасы']]
const picks='chainsaw frieren jjk solo-leveling dandadan demon-slayer apothecary vinland blue-lock one-punch-man death-note spy-family aot'.split(' ').map(i=>byId.get(i))
const arrow=(k,label)=>'<button class="awCircle" aria-label="'+label+'">'+icon(k)+'</button>'
$('home-view').insertAdjacentHTML('afterbegin',`
<section class="awStage" aria-label="Выбор редакции">
<div id="awArt"></div>
<div class="shell awIn">
<div class="awStory">
<div class="awKicker">${icon('star')} Выбор редакции</div>
<h2 id="awName"></h2><div id="awMeta"></div><p id="awSynopsis"></p>
<div class="awButtons"><button id="awPlay">${icon('play')} Смотреть</button><button id="awMore">${icon('info')} Подробнее</button><button id="awFav"></button></div>
</div>
<div class="awBottom"><div id="awDots"></div><div class="awPair"><span id="awPage"></span>${arrow('left','Предыдущий тайтл')}${arrow('right','Следующий тайтл')}</div></div>
</div></section>
<section class="shell awShelf"><div class="awHeading"><h2>Популярное</h2><a href="#watch-catalog">Смотреть все ${icon('right')}</a><div class="awPair">${arrow('left','Назад')}${arrow('right','Вперёд')}</div></div><div id="awRail"></div></section>
<section class="shell awShelf" id="selection"><div class="awHeading"><h2>Что посмотреть?</h2><button id="awLuck">${icon('shuffle')} Случайное аниме</button></div>
<div id="awMoods"></div><div id="awChoices"></div></section>
<section class="shell awClub"><div><strong>Кого возьмёшь за стену?</strong><p>Выбери напарника из «Атаки титанов». Открой один из 12 финалов.</p></div><a href="#sea" id="awGame">Играть ${icon('right')}</a><a href="https://t.me/AnimeWoz" target="_blank" rel="noopener">AnimeWoz в Telegram ↗</a></section>`)
let idx=0
function show(i){
 idx=(i+features.length)%features.length
 const [id,name,desc,genre]=features[idx],t=byId.get(id)
 $('awArt').style.backgroundImage='url("art/feature-'+(id==='ani-22319'?'ghoul':id)+'.webp")'
 $('awName').textContent=name;$('awName').classList.toggle('long',name.length>20)
 $('awSynopsis').textContent=desc
 $('awMeta').textContent=[t.year,t.format,genre].join('   •   ')
 $('awPage').innerHTML='<b>0'+(idx+1)+'</b> / 04'
 $('awPlay').onclick=()=>openWatchRoute(t);$('awMore').onclick=()=>openTitle(t)
 $('awFav').onclick=()=>{toggleFavorite(t,$('awFav'),true);paint()}
 Array.from($('awDots').children).forEach((b,j)=>b.setAttribute('aria-pressed',j===idx))
 paint()
}
function paint(){
 const b=$('awFav');setFavorite(b,byId.get(features[idx][0]),true);b.innerHTML=icon('heart')
 document.querySelectorAll('.awMini button[data-id]').forEach(x=>x.setAttribute('aria-pressed',favorites.has(x.dataset.id)))
}
features.forEach(([id,name],i)=>{const b=node('button','');b.setAttribute('aria-label',name);b.onclick=()=>show(i);$('awDots').append(b)})
document.querySelectorAll('.awBottom button.awCircle').forEach((b,i)=>b.onclick=()=>show(idx+(i?1:-1)))
let start
q('.awStage').addEventListener('touchstart',e=>start=e.touches[0],{passive:true})
q('.awStage').addEventListener('touchend',e=>{let d=e.changedTouches[0];if(start&&Math.abs(start.clientX-d.clientX)>Math.max(50,Math.abs(start.clientY-d.clientY)))show(idx+(start.clientX>d.clientX?1:-1))})
show(0)
new MutationObserver(paint).observe($('saved-count'),{childList:true})
function mini(t){
 const el=node('article','','awMini'),a=node('a',''),img=new Image(),fav=node('button','')
 img.alt='';img.loading='lazy';a.append(img);cover(img,t,true)
 a.href=t===favoriteTitle?'#admin-favorites':hasWatchPage(t)?'#watch='+t.id:'#info='+t.id
 a.title=t.name;a.append(img,node('strong',t.name),node('small',[t.year,t.genres[0]].filter(Boolean).join(' · ')))
 fav.innerHTML=icon('heart');fav.dataset.id=t.id;fav.setAttribute('aria-label','В избранное — '+t.name)
 fav.setAttribute('aria-pressed',favorites.has(t.id));fav.onclick=()=>{toggleFavorite(t,fav,true);fav.innerHTML=icon('heart');paint()}
 el.append(a,fav);return el
}
$('awRail').append(...picks.map(mini))
document.querySelectorAll('.awShelf .awCircle').forEach((b,i)=>b.onclick=()=>$('awRail').scrollBy({left:(i?1:-1)*$('awRail').clientWidth*.96,behavior:'smooth'}))
let pool=[]
const moods={'На вечер':'Фильм','Хочу экшен':'Экшен','Посмеяться':'Комедия','До слёз':'Драма','Разгадать тайну':'Детектив','Влюбиться':'Романтика','В другой мир':'Фэнтези'}
Object.entries(moods).forEach(([name,key],i)=>{
 const b=node('button',name);$('awMoods').append(b)
 b.onclick=()=>{
  pool=titles.filter(t=>hasWatchPage(t)&&(t.genres.includes(key)||t.format===key)).sort((a,b)=>Number(!!b.localCover)-Number(!!a.localCover))
  Array.from($('awMoods').children).forEach(x=>x.setAttribute('aria-pressed',x===b))
  $('awChoices').replaceChildren(...pool.slice(0,6).map(mini))
 };if(!i)b.click()
})
$('awLuck').onclick=()=>openTitle(pool[Math.floor(Math.random()*pool.length)])

const dlg=node('dialog');dlg.id='awFind';document.body.append(dlg)
dlg.innerHTML='<div>'+icon('search')+'<input autocomplete="off" type="search" aria-label="Поиск аниме" placeholder="Название на русском или английском"><button aria-label="Закрыть">'+icon('close')+'</button></div><p></p><section></section>'
const input=dlg.querySelector('input'),results=dlg.querySelector('section')
function filter(){
 const s=normalize(input.value.trim())
 const found=s?titles.filter(t=>s.split(' ').every(word=>searchIndex.get(t.id).includes(word))).sort((a,b)=>Number(normalize(b.name).startsWith(s))-Number(normalize(a.name).startsWith(s))):picks
 allResults.hidden=!s||found.length<=20;allResults.textContent='Все результаты · '+found.length;dlg.querySelector('p').textContent=!s?'Популярное':found.length?'Найдено · '+found.length:'Ничего не нашли. Попробуй часть названия.'
 results.replaceChildren(...found.slice(0,20).map(t=>{
  const b=node('button',''),im=new Image();im.alt='';im.loading='lazy';b.append(im);cover(im,t,true);b.append(im,node('span',t.name),node('small',t.year+' · '+t.format))
  b.onclick=()=>{dlg.close();hasWatchPage(t)?openWatchRoute(t):openTitle(t)};return b
 }))
}
input.oninput=filter;dlg.querySelector('button').onclick=()=>dlg.close()
dlg.onclick=e=>{if(e.target===dlg)dlg.close()}
dlg.onkeydown=e=>{
 if(e.key==='Enter'&&e.target===input){e.preventDefault();results.firstChild?.click()}
 if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();(e.key==='ArrowDown'?(e.target===input?results.firstChild:e.target.nextElementSibling):e.target.previousElementSibling||input)?.focus()}
}
$('awSearch').onclick=()=>{input.value='';filter();dlg.showModal();input.focus()}
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.code==='KeyK'&&!q('dialog[open]')){e.preventDefault();$('awSearch').click()}})
const index=$('anime-index')
if(index){
const list=node('details','','awIndex shell'),sum=node('summary','Все аниме по алфавиту · '+titles.length)
index.before(list);list.append(sum,index)
if(location.hash==='#anime-index')list.open=true
}
function active(){
 if(location.hash==='#anime-index'&&index){index.parentElement.open=true;index.scrollIntoView()}
 nav.querySelectorAll('a').forEach(a=>a.classList.toggle('awActive',a.hash===location.hash))
 if(location.hash==='#selection')$('selection').scrollIntoView()
}
window.addEventListener('hashchange',active);active()
$('awHome').onclick=()=>window.scrollTo(0,0)

// Hero filmstrip and touch-friendly navigation
const rail=$('awRail'),stage=q('.awStage')
const artPaths=features.map(([id])=>'art/feature-'+(id==='ani-22319'?'ghoul':id)+'.webp')
dlg.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();dlg.close()}})
q('.awClub').style.setProperty('--awClubArt','url("'+artPaths[0]+'")')
const strip=node('div','','awStrip')
q('.awPair').prepend(strip)
features.forEach(([id,title],i)=>{
 const b=node('button','');b.title=title;b.setAttribute('aria-label','Выбрать «'+title+'»')
 const im=new Image();im.src=artPaths[i];im.alt='';b.append(im);strip.append(b)
 b.onclick=()=>show(i)
})
function film(){
 Array.from(strip.children).forEach((b,j)=>b.setAttribute('aria-pressed',j===idx))
 const t=byId.get(features[idx][0]), r=lastView(t.id)
 $('awPlay').innerHTML=icon('play')+(r?' Продолжить':' Смотреть')
 stage.dataset.slide=idx
}
new MutationObserver(film).observe($('awName'),{childList:true})
film()

function attachArrows(row,wrap){
 const [back,next]=wrap.querySelectorAll('button')
 function sync(){back.disabled=row.scrollLeft<2;next.disabled=row.scrollWidth-row.clientWidth-row.scrollLeft<2}
 row.addEventListener('scroll',sync,{passive:true});new ResizeObserver(sync).observe(row);sync()
}
attachArrows(rail,q('.awShelf .awPair'))
// Signed-in continuation and recommendations
const keep=node('section','','shell awShelf');keep.hidden=true;stage.after(keep)
const moreLike=node('section','','shell awShelf awSimilar')
$('talk').before(moreLike)
function recommendations(){
 if($('admin-favorites').hidden)return
 const scene=features.findIndex(x=>x[0]===watchTitle.id)
const src=scene>=0?artPaths[scene]:watchTitle.localCover
if(src)$('admin-favorites').style.setProperty('--awStill','url("'+src+'")')
else $('admin-favorites').style.removeProperty('--awStill')
const t=watchTitle,similar=titles.filter(x=>x!==t&&hasWatchPage(x)&&x.localCover)
 const rank=x=>x.genres.filter(g=>t.genres.includes(g)).length*10+Number(t.format===x.format)*3-Math.min(2,Math.abs((x.year||2000)-(t.year||2000))/10)
 similar.sort((a,b)=>rank(b)-rank(a))
 const h=node('div','','awHeading');h.append(node('h2','Похожее аниме'))
 const row=node('div','','awRow');row.append(...similar.slice(0,6).map(mini));moreLike.replaceChildren(h,row)
}
function resume(){
 film()
 const watched=accountUser?[...new Set([...pendingViews.keys(),...shelf.filter(x=>x.kind==='view').map(x=>x.item)])].filter(id=>byId.has(id)&&lastView(id)&&hasWatchPage(byId.get(id))).slice(0,4):[]
 keep.hidden=!watched.length
 keep.replaceChildren()
 if(!watched.length)return
 const row=node('div','','awContinue')
 for(const id of watched){
 const t=byId.get(id),r=lastView(id),b=node('button',''),im=new Image(),line=node('span','')
 im.alt='';line.append(node('strong',t.name),node('small',(catalogPlayback[id]?.[r.season]?.name||'Сезон '+(r.season+1))+' · Серия '+r.episode))
 b.append(im,line);cover(im,t,true);b.insertAdjacentHTML('beforeend',icon('play'));b.onclick=()=>reopen(r);row.append(b)
 }
 keep.append(node('h2','Продолжить просмотр'),row)
}
new MutationObserver(resume).observe($('account'),{childList:true})
window.addEventListener('hashchange',()=>{resume();recommendations()})
resume();recommendations()
// Jump directly to an available episode
const jump=node('form','','awJump')
jump.innerHTML='<label>К серии <input inputmode="numeric" pattern="[0-9]+" required maxlength="5" autocomplete="off" placeholder="№"></label><button aria-label="Перейти к серии">'+icon('right')+'</button><output role="status"></output>'
$('one-punch-seasons').after(jump)
const field=jump.querySelector('input'),note=jump.querySelector('output')
function episodes(){
 const nums=$('admin-favorites').hidden?[]:availableNumbers(watchSeasons[watchState.season])||[]
 jump.hidden=nums.length<2
 field.value='';field.placeholder='№ '+watchState.episode;note.textContent=''
}
jump.onsubmit=e=>{
 e.preventDefault()
 const num=Number(field.value),nums=availableNumbers(watchSeasons[watchState.season])||[]
 if(!nums.includes(num)){note.textContent='Такой серии нет. Доступны номера от '+nums[0]+' до '+nums.at(-1)+'.';field.select();return}
 if(!activePlayback||num!==watchState.episode)moveToEpisode(num)
 $('watch-screen').scrollIntoView({block:'center'})
}
new MutationObserver(episodes).observe($('one-punch-episodes'),{childList:true});episodes()
// Catalog controls
const bar=node('div','','awTools'),kind=node('select'),date=node('select'),set=node('select')
function select(label,el,pairs){
 el.setAttribute('aria-label',label)
 for(const [v,k] of pairs)el.add(new Option(k,v))
 bar.append(el)
}
select('Подборка',set,Array.from(document.querySelectorAll('.view-filter')).map(x=>[x.dataset.view,x.textContent]))
select('Формат',kind,[['','Любой формат'],...[...new Set(titles.map(t=>t.format).filter(Boolean))].map(x=>[x,x])])
select('Год выхода',date,[['','Все годы'],...Array.from(new Set(titles.map(t=>t.year).filter(Boolean))).sort((a,b)=>b-a).map(y=>[y,y])])
bar.append(q('.filter-row .sort'));q('.filter-row').hidden=true
const clear=node('button','Сбросить');clear.onclick=()=>$('reset').click();bar.append(clear)
$('genres').before(bar)
set.onchange=()=>q('[data-view="'+set.value+'"]').click()
kind.onchange=date.onchange=()=>{state.format=kind.value;state.year=date.value;updateCatalog()}
function resetExtra(){state.format=state.year=kind.value=date.value=''}
for(const b of [$('reset'),$('saved'),q('nav a[href="#catalog"]'),q('.awHeading a')])b.addEventListener('click',resetExtra,true)
function reflect(){
 set.value=state.view;kind.value=state.format||'';date.value=state.year||''
 clear.hidden=!state.format&&!state.year&&!state.savedOnly&&!$('search').value&&state.genre==='Все'&&state.view==='all'&&$('sort').value==='featured'
}
new MutationObserver(reflect).observe($('results'),{childList:true});reflect()
const allResults=node('button','Показать все совпадения','awAll')
dlg.append(allResults);allResults.hidden=true
allResults.onclick=()=>{
 const value=input.value
 dlg.close();resetExtra();state.savedOnly=false;state.view='all';state.genre='Все';$('search').value=value;updateCatalog()
 if(location.hash!=='#catalog')location.hash='#catalog'
 else $('catalog').scrollIntoView()
}
document.addEventListener('keydown',e=>{
 if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.target.closest('input,textarea,select,[contenteditable]')&&!q('dialog[open]')){
 e.preventDefault();e.stopImmediatePropagation();$('awSearch').click()
 }
},true)
const shuffle=node('button','Ещё шесть','awSwap')
$('awMoods').after(shuffle)
let offset=0
function moreChoices(){offset=(offset+6)%pool.length;$('awChoices').replaceChildren(...Array.from({length:Math.min(6,pool.length)},(_,i)=>mini(pool[(offset+i)%pool.length])))}
shuffle.onclick=moreChoices
$('awMoods').addEventListener('click',()=>{offset=0;shuffle.hidden=pool.length<=6})
$('awChoices').after(shuffle)
const house=q('.top .brand')
house.addEventListener('click',()=>window.scrollTo(0,0))

})();