'use strict';

const $ = (id) => document.getElementById(id);
const storageKey = 'animewoz.saved.v1';
const pageSize = 18;
const today = new Date().toISOString().slice(0, 10);
const posterCache = new Map();
const visibleArtwork = new WeakMap();
const posterQueue = [];
let activeCoverRequests = 0;
const regions = {'ru':'Россия','de':'Германия','pl':'Польша','us':'США','gb':'Великобритания','kz':'Казахстан','ua':'Украина','fr':'Франция','es':'Испания','ca':'Канада'};
const byId = new Map(titles.map((title) => [title.id, title]));
const state = {view:'all', genre:'Все', savedOnly:false, visible:pageSize, region:read('animewoz.region.v1','ru')};
const favorites = new Set(read(storageKey, []).filter?.((value) => byId.has(value)) ?? []);
let lastFocus;
let slides = [];
let slideIndex = 0;
let pause = read('animewoz.carousel-paused.v1', false) === true;
let carouselTimer;

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}
function remember(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}
const themeKey = 'animewoz.theme.v1';
function fillWinterSnow() {
  const snow = $('winter-snow');
  if (snow.childElementCount) return;
  for (let index = 0; index < 18; index++) {
    const flake = document.createElement('i');
    const crystal = index % 5 === 0;
    flake.style.setProperty('--left', (2 + index * 5.5 + Math.random()) + '%');
    flake.style.setProperty('--size', (crystal ? 6 + index % 3 : 1.5 + index % 3) + 'px');
    flake.style.setProperty('--fall', (19 + index % 8 * 2) + 's');
    flake.style.setProperty('--delay', (-1 - index * 7 % 23) + 's');
    flake.style.setProperty('--sway', (index % 2 ? 18 + index : -18 - index) + 'px');
    flake.style.setProperty('--fade', crystal ? '.42' : '.31');
    snow.append(flake);
  }
}
function applyTheme(winter) {
  if (winter) fillWinterSnow();
  document.documentElement.dataset.theme = winter ? 'winter' : 'classic';
  document.querySelector('meta[name="theme-color"]').content = winter ? '#101b2c' : '#101211';
  $('theme-toggle').setAttribute('aria-pressed',String(winter));
}
const themeDate = new Date();
const isHolidaySeason = themeDate.getMonth() === 11 || (themeDate.getMonth() === 0 && themeDate.getDate() <= 14);
applyTheme(read(themeKey,'classic') === 'winter');
$('theme-toggle').addEventListener('click',() => {
  const winter = document.documentElement.dataset.theme !== 'winter';
  remember(themeKey,winter ? 'winter' : 'classic');
  applyTheme(winter);
});
function node(tag, label, style) {
  const item = document.createElement(tag);
  if (label) item.textContent = label;
  if (style) item.className = style;
  return item;
}
function webUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? parsed.href : '';
  } catch { return ''; }
}
function link(label, url, style) {
  const item = node('a', label, style);
  item.href = webUrl(url);
  item.target = '_blank';
  item.rel = 'noopener noreferrer';
  return item;
}
function normalize(value) {
  return String(value || '').toLowerCase().replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
function dateLabel(date, unknown) {
  if (unknown || !date) return 'Дата уточняется';
  if (/^\d{4}$/.test(date)) return date + ' год';
  const dateObject = new Date(date.length === 7 ? date + '-01T12:00:00Z' : date + 'T12:00:00Z');
  if (Number.isNaN(dateObject.valueOf())) return 'Дата уточняется';
  return new Intl.DateTimeFormat('ru', {timeZone:'UTC', month:'long', year:'numeric',
    ...(date.length === 10 ? {day:'numeric'} : {})}).format(dateObject);
}
function status(title) {
  if (title.status === 'announced') return 'upcoming';
  if (title.status === 'upcoming') {
    const precision = title.date.length;
    return title.date >= today.slice(0,precision) ? 'upcoming' : 'recent';
  }
  if (title.status === 'airing') return today <= (title.airingUntil || '2026-12-31') ? 'airing' : 'recent';
  return title.status || title.section;
}
function freeEpisode(title) { return Boolean(title.video && title.id !== 'frieren'); }
function hasWatchPage(title) { return Boolean(title.watchPage || catalogPlayback[title.id]); }
function badge(title) {
  return {upcoming:'Скоро', airing:'Сезон в эфире', recent:'Недавний релиз', classic:'Классика'}[status(title)] || '';
}
function setFavorite(button, title, compact) {
  const active = favorites.has(title.id);
  button.setAttribute('aria-pressed', String(active));
  button.setAttribute('aria-label', (active ? 'Убрать из списка: ' : 'Добавить в список: ') + title.name);
  button.textContent = active ? (compact ? '♥' : '♥ В списке') : (compact ? '♡' : '♡ В список');
}
function toggleFavorite(title, button, compact) {
  if (favorites.has(title.id)) favorites.delete(title.id);
  else favorites.add(title.id);
  if (accountUser) syncFavorite(title.id, favorites.has(title.id)); else remember(storageKey, [...favorites]);
  $('saved-count').textContent = favorites.size;
  if (state.savedOnly) renderCatalog();
  else {
    const visibleButton = $('grid').querySelector('[data-favorite="' + title.id + '"]');
    if (visibleButton && visibleButton !== button) setFavorite(visibleButton, title, true);
  }
  setFavorite(button, title, compact);
  if (!button.isConnected) $('saved').focus();
}
const artObserver = typeof IntersectionObserver === 'function'
  ? new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      artObserver.unobserve(entry.target);
      const load = visibleArtwork.get(entry.target);
      visibleArtwork.delete(entry.target);
      load?.();
    }
  }, {rootMargin:'140px'})
  : null;

function getPoster(mal) {
  if (!Number.isInteger(mal) || mal < 1) return Promise.resolve([]);
  if (posterCache.has(mal)) return posterCache.get(mal);
  const wait = new Promise((resolve) => posterQueue.push({mal,resolve}));
  posterCache.set(mal,wait);
  startCoverRequests();
  return wait;
}
function startCoverRequests() {
  while (activeCoverRequests < 3 && posterQueue.length) {
    const {mal,resolve} = posterQueue.shift();
    activeCoverRequests++;
    fetch('https://api.ani.zip/mappings?mal_id=' + mal,{signal:AbortSignal.timeout(5500),referrerPolicy:'no-referrer'})
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!Array.isArray(data?.images) || (data.mappings?.mal_id && Number(data.mappings.mal_id) !== mal)) return [];
        return [...new Set(data.images.filter((image) => image.coverType === 'Poster').map((image) => webUrl(image.url)).filter(Boolean))].slice(0,3);
      })
      .then(resolve,() => resolve([]))
      .finally(() => { activeCoverRequests--; startCoverRequests(); });
  }
}
function cover(img, title, immediate = false) {
  const panel = img.parentElement;
  const label = panel.querySelector('.art-caption');
  img.referrerPolicy = 'no-referrer';
  const preferred = [...new Set([...(catalogPosters[title.id] || []),title.poster].map(webUrl).filter(Boolean))];
  if (title.localCover) preferred.unshift(title.localCover);
  img.decoding = 'async';
  img.fetchPriority = panel.id === 'hero-cover' ? 'high' : 'low';
  const display = (candidate, otherwise) => {
    if (!candidate || !img.isConnected) { otherwise?.(); return; }
    img.onload = () => {
      img.hidden = false;
      panel.classList.add('has-poster');
      if (label) label.hidden = true;
    };
    img.onerror = () => {
      img.hidden = true;
      panel.classList.remove('has-poster');
      if (label) label.hidden = false;
      otherwise?.();
    };
    img.src = candidate;
  };
  const lookup = () => {
    if (!img.isConnected || !title.mal) return;
    getPoster(title.mal).then((urls) => {
      const candidates = urls.filter((url) => !preferred.includes(url));
      function next() { if (candidates.length) display(candidates.shift(),next); }
      next();
    });
  };
  const load = () => {
    let index = 0;
    function next() {
      if (index < preferred.length) display(preferred[index++],next);
      else lookup();
    }
    next();
  };
  if (immediate || !artObserver) queueMicrotask(load);
  else {
    visibleArtwork.set(img.parentElement,load);
    artObserver.observe(img.parentElement);
  }
}
function card(title) {
  const tree = $('card').content.cloneNode(true);
  const poster = tree.querySelector('.poster');
  const name = tree.querySelector('.card-title');
  const heart = tree.querySelector('.heart');
  const playable = hasWatchPage(title);
  poster.setAttribute('aria-label',(playable ? 'Смотреть: ' : 'Открыть карточку: ') + title.name);
  if (playable) poster.querySelector('.card-open').textContent = 'Смотреть';
  poster.querySelector('.poster-label').textContent = title.name;
  cover(poster.querySelector('img'), title);
  name.textContent = title.name;
  name.addEventListener('click', () => openTitle(title));
  poster.addEventListener('click', () => {
    if (playable) openWatchRoute(title);
    else openTitle(title);
  });
  heart.dataset.favorite = title.id;
  setFavorite(heart, title, true);
  heart.addEventListener('click', () => toggleFavorite(title, heart, true));
  const meta = tree.querySelector('.card-meta');
  meta.append(node('span',[title.format,title.year,title.genres[0]].filter(Boolean).join(' · ')));
  if (playable) meta.append(node('span',title.format==='Фильм'?'Смотреть фильм':catalogPlayback[title.id]?.length>1?'Есть продолжение':'Есть серии','card-category'));
  if (badge(title) && status(title) !== 'classic') meta.append(node('span',badge(title),'card-category'));
  return tree;
}
function matchesView(title) {
  if (state.view === 'all') return true;
  if (state.view === 'added') return title.added || ["haikyu","mha","vinland","oshi","wind-breaker","mashle","sakamoto","golden-kamuy","code-geass","steins","cyberpunk","bocchi","gundam","kenshin","jjk"].includes(title.id);
  if (state.view === 'watch') return hasWatchPage(title);
  if (state.view === 'kodik') return (title===favoriteTitle?favoriteSeasons:catalogPlayback[title.id])?.some(s=>s.kodik||s.hasKodik);
  if (state.view === 'voices') {
    const seasons = title === favoriteTitle ? favoriteSeasons : catalogPlayback[title.id];
    return seasons?.some(season => season.voiceFile || voiceTracks[season.kodik]?.length > 1);
  }
  if (state.view === 'free') return freeEpisode(title);
  if (state.view === 'recent') return ['recent','airing'].includes(status(title));
  return status(title) === state.view;
}
const searchIndex = new Map(titles.map(t=>[t.id,normalize([t.name,t.english,t.aliases,t.id].join(' '))]));
function renderCatalog(append = false) {
  const terms = normalize($('search').value).split(' ').filter(Boolean);
  const filtered = titles.filter((title) => {
    const search = searchIndex.get(title.id);
    return (!state.format||title.format===state.format)&&(!state.year||String(title.year)===state.year)&&(!state.savedOnly || favorites.has(title.id)) && matchesView(title) &&
      (state.genre === 'Все' || title.genres.includes(state.genre)) && terms.every((term) => search.includes(term));
  });
  const sort = $('sort').value;
  if (sort === 'featured' && state.view === 'added') filtered.sort((a,b) => (b.batch || 0) - (a.batch || 0));
  if (sort === 'recent') filtered.sort((a,b) => (b.date || String(b.year)).localeCompare(a.date || String(a.year)));
  if (sort === 'title') filtered.sort((a,b) => a.name.localeCompare(b.name,'ru'));
  const visible = filtered.slice(0,state.visible);
  if (append === true) {
    $('grid').append(...visible.slice($('grid').childElementCount).map(card));
  } else {
    artObserver?.disconnect();
    $('grid').replaceChildren(...visible.map(card));
  }
  $('catalog-title').textContent = state.savedOnly ? 'Мой список'
    : state.view === 'kodik' ? 'Есть в Kodik' : state.view === 'watch' ? 'Уже можно смотреть на AnimeWoz' : 'Каталог аниме';
  $('results').textContent = filtered.length ? 'Показано ' + visible.length + ' из ' + filtered.length : 'Ничего не найдено';
  $('saved').setAttribute('aria-pressed',String(state.savedOnly));
  $('saved-count').textContent = favorites.size;
  $('empty').hidden = Boolean(filtered.length);
  $('empty-copy').textContent = state.savedOnly && !favorites.size
    ? 'Нажми на сердечко, чтобы добавить аниме в список.'
    : 'Попробуй другое название или сбрось фильтры.';
  $('more').hidden = visible.length >= filtered.length;
  document.querySelectorAll('.view-filter').forEach((button) => button.setAttribute('aria-pressed',String(button.dataset.view === state.view)));
  $('genres').querySelectorAll('button').forEach((button) => button.setAttribute('aria-pressed',String(button.textContent === state.genre)));
}
function providerRow(name, label, href, kind) {
  const row = link('',href,'provider');
  row.dataset.kind = kind;
  row.append(node('strong',name),node('span',label));
  return row;
}
function watchOptions(title) {
  const wrap = node('section');
  const upcoming = status(title) === 'upcoming';
  wrap.append(node('h3',upcoming ? 'Премьера' : 'Где смотреть','detail-heading'));
  const providers = node('div','','providers');
  if (hasWatchPage(title)) {
    const action = node('button','Смотреть на AnimeWoz','primary');
    action.type = 'button';
    action.addEventListener('click',() => { $('details').close(); openWatchRoute(title); });
    providers.append(action);
    wrap.append(providers);
    return wrap;
  }
  if (upcoming) {
    wrap.append(node('p','Запланировано на ' + dateLabel(title.date,title.dateUnknown).toLowerCase(), 'availability'));
    if (title.dateUnknown) wrap.querySelector('p').textContent = 'Дата уточняется. Проверяй новости на сайте издателя.';
    if (title.sourceLink) providers.append(providerRow(title.source,'Подробности анонса',title.sourceLink,'announcement'));
    const previous = byId.get(title.previousId);
    if (previous) {
      const earlier = node('button','Где смотреть предыдущие сезоны','quiet');
      earlier.type = 'button';
      earlier.addEventListener('click',() => openTitle(previous));
      providers.append(earlier);
    }
    wrap.append(providers);
    return wrap;
  }
  wrap.append(node('p','Площадки, озвучка и подписка зависят от страны.','availability'));
  title.providers.forEach(([name,label,url]) => providers.append(providerRow(name,label,url,'direct')));
  if (!title.providers.length && !freeEpisode(title)) wrap.append(node('p','Проверить, есть ли сериал на сервисах в твоём регионе, можно через JustWatch.','provider-note'));
  if (title.video && freeEpisode(title)) {
    const [videoId,label,channel] = title.video;
    providers.append(providerRow(channel,label,'https://www.youtube.com/watch?v=' + encodeURIComponent(videoId),'direct'));
  }
  if (title.sourceLink) providers.append(providerRow(title.source,'Официальный выпуск или расписание',title.sourceLink,'announcement'));
  const code = Object.hasOwn(regions,state.region) ? state.region : 'ru';
  const search = providerRow('JustWatch','Найти площадки в выбранной стране','https://www.justwatch.com/' + code + '/search?q=' + encodeURIComponent(title.english),'search');
  const region = node('label','Страна просмотра','region-control');
  const select = node('select');
  for (const [value,name] of Object.entries(regions)) {
    const option = node('option',name);
    option.value = value;
    select.append(option);
  }
  select.value = code;
  select.addEventListener('change',() => {
    state.region = select.value;
    remember('animewoz.region.v1',state.region);
    search.href = 'https://www.justwatch.com/' + state.region + '/search?q=' + encodeURIComponent(title.english);
  });
  region.append(select);
  providers.append(search);
  wrap.append(region,providers);
  return wrap;
}
function openTitle(title) {
  const dialog = $('details');
  if (!dialog.open) lastFocus = document.activeElement;
  const intro = node('div','','detail-info');
  const poster = node('div','','detail-poster');
  const img = node('img');
  img.alt = '';
  img.hidden = true;
  poster.append(img,node('span',title.name,'art-caption'));
  const header = node('div');
  const heading = node('h2',title.name);
  heading.id = 'detail-title';
  const save = node('button','','quiet');
  save.type = 'button';
  save.style.marginTop = '12px';
  setFavorite(save,title,false);
  save.addEventListener('click',() => toggleFavorite(title,save,false));
  const tags = node('div','','detail-meta');
  const release = title.date ? dateLabel(title.date,title.dateUnknown) : String(title.year);
  [title.format,release,...title.genres,badge(title)].filter(Boolean).forEach((tag) => tags.append(node('span',tag,'detail-pill')));
  header.append(node('p',title.english,'en'),heading,tags,save);
  intro.append(poster,header);
  const about = node('section','','detail-section');
  about.append(node('h3','О чём аниме'),node('p',title.summary));
  const infoLink = node('a','Страница аниме ↗','support-link');
  infoLink.href = 'anime/' + title.id + '/';
  about.append(infoLink);
  const sections = [intro,about];
  if (title.guide) {
    const guide = node('section','','detail-section watch-guide');
    guide.append(node('h3','Перед просмотром'),node('p',title.guide));
    sections.push(guide);
  }
  $('detail-body').replaceChildren(...sections,watchOptions(title));
  cover(img,title,true);
  if (!dialog.open) dialog.showModal();
  $('close').focus();
}
function highlightSlide(entry) {
  const title = byId.get(entry.titleId);
  if (!title) return null;
  return {id:title.id, title:title.name, summary:title.summary, date:title.date, dateUnknown:title.dateUnknown,
    label:status(title) === 'upcoming' ? 'ПРЕМЬЕРА' : 'НОВЫЙ СЕЗОН',
    source:title.source, url:title.sourceLink, art:title.poster, titleId:title.id};
}
function chooseSlides(feed) {
  const pinned = highlights.map(highlightSlide).filter(Boolean);
  const now = Date.now();
  const live = (Array.isArray(feed?.items) ? feed.items : []).filter(item => {
    const age = now - Date.parse(item?.publishedAt);
    return age >= 0 && age <= 7 * 86400000 && typeof item.title === 'string' &&
      item.title.length <= 108 && webUrl(item.url) &&
      ['shikimori.io','shikimori.one','animecorner.me','anitrendz.net'].includes(new URL(item.url).host);
  }).slice(0,4).map(item => ({
    title:item.title, url:item.url, source:item.source, label:'НОВОСТИ АНИМЕ',
    date:item.publishedAt.slice(0,10)
  }));
  const recent = pinned.filter((item) => status(byId.get(item.titleId)) !== 'recent');
  const initial = recent.length ? recent : pinned;
  slides = live.length ? [...live,...initial.slice(0,3)].filter(Boolean) : initial;
  slideIndex = 0;
  $('hero-dots').replaceChildren();
  renderSlide();
  restartCarousel();
  return live.length;
}
function renderSlide() {
  const slide = slides[slideIndex];
  if (!slide) return;
  $('hero-label').textContent = slide.label;
  const heading = $('hero-title');
  heading.classList.toggle('news-title', !slide.titleId);
  heading.textContent = slide.title;
  const date = slide.date ? dateLabel(slide.date,slide.dateUnknown) : '';
  $('hero-date').textContent = [date,slide.source].filter(Boolean).join(' · ');
  $('hero-description').textContent = slide.summary || '';
  $('hero-description').hidden = !slide.summary;
  const source = $('hero-source');
  source.href = webUrl(slide.url);
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  source.textContent = slide.titleId ? 'Официальный анонс' : 'Читать у источника';
  $('hero-details').hidden = !slide.titleId;
  const art = $('hero-art');
  const slideTitle = byId.get(slide.titleId);
  const artwork = $('hero-cover');
  if (artwork.dataset.slideId !== String(slide.titleId)) {
    artwork.dataset.slideId = String(slide.titleId);
    artwork.replaceChildren();
    artwork.hidden = !slideTitle;
    if (slideTitle) {
      artwork.classList.remove('has-poster');
      const img = node('img');
      img.alt = '';
      img.hidden = true;
      artwork.append(img);
      cover(img,slideTitle,true);
    }
  }
  const image = slideTitle ? '' : webUrl(slide.art);
  if (image) art.style.setProperty('--hero-image', 'url(' + JSON.stringify(image) + '), var(--inline-hero)');
  else art.style.removeProperty('--hero-image');
  $('hero-controls').hidden = slides.length < 2;
  const dots = $('hero-dots');
  if (dots.childElementCount !== slides.length) {
    dots.replaceChildren(...slides.map((item,index) => {
      const button = node('button','','hero-dot');
      button.type = 'button';
      button.setAttribute('aria-label',item.title);
      button.addEventListener('click',() => rotate(index));
      return button;
    }));
  }
  [...dots.children].forEach((button,index) => button.setAttribute('aria-current',String(index === slideIndex)));
  $('hero-pause').textContent = pause ? '▶' : 'Ⅱ';
  $('hero-pause').setAttribute('aria-label',pause ? 'Возобновить карусель' : 'Приостановить карусель');
}
function rotate(index) {
  if (!slides.length) return;
  slideIndex = (index + slides.length) % slides.length;
  renderSlide();
  restartCarousel();
}
function restartCarousel() {
  clearInterval(carouselTimer);
  if (pause || slides.length < 2 || $('home-view').hidden || navigator.connection?.saveData) return;
  carouselTimer = setInterval(() => {
    const focused = document.activeElement;
    const readingLink = focused?.matches(':focus-visible') && $('hero-copy').contains(focused);
    if (!document.hidden && !$('home-view').hidden && !$('details').open && !readingLink && $('hero-art').getBoundingClientRect().bottom > 0) {
      slideIndex = (slideIndex + 1) % slides.length;
      renderSlide();
    }
  },8000);
}
function updateCatalog() { state.visible = pageSize; renderCatalog(); }

function showWatchCatalog() {state.format=state.year='';
  state.savedOnly = false;
  state.view = 'watch';
  state.genre = 'Все';
  $('search').value = '';
  updateCatalog();
  $('catalog').scrollIntoView({behavior:'instant'});
}

const genres = ['Все',...new Set(titles.flatMap((title) => title.genres))];
for (const genre of genres) {
  const button = node('button',genre,'chip');
  button.type = 'button';
  button.addEventListener('click',() => { state.genre = genre; updateCatalog(); });
  $('genres').append(button);
}
document.querySelectorAll('.view-filter').forEach((button) => button.addEventListener('click',() => {
  if (['voices','kodik','added'].includes(button.dataset.view) || ['#voices','#kodik','#added'].includes(location.hash)) {
    history.replaceState(null,'',['voices','kodik','added'].includes(button.dataset.view) ? '#'+button.dataset.view : '#catalog');
  }
  if (button.dataset.view === 'added') state.savedOnly = false;
  state.view = button.dataset.view;
  updateCatalog();
}));
document.querySelectorAll('.watch-catalog-link').forEach(button => {
  button.addEventListener('click',() => {
    if (location.hash === '#watch-catalog') showWatchCatalog();
  });
});
$('search-form').addEventListener('submit',(event) => event.preventDefault());
$('search').addEventListener('input',updateCatalog);
$('sort').addEventListener('change',updateCatalog);
$('more').addEventListener('click',() => { state.visible += pageSize; renderCatalog(true); });
$('saved').addEventListener('click',() => {
  const fromWatch = $('home-view').hidden;
  state.savedOnly = fromWatch || !state.savedOnly; state.view = 'all'; state.genre = 'Все'; $('search').value = '';
  updateCatalog();
  if (fromWatch) location.hash = '#catalog';
  else $('catalog').scrollIntoView();
});
document.querySelector('nav a[href="#catalog"]').addEventListener('click',() => {
  state.savedOnly = false;
  if (['watch','added','voices','kodik'].includes(state.view)) state.view = 'all';
  updateCatalog();
});
$('reset').addEventListener('click',() => {
  state.savedOnly = false; state.view = 'all'; state.genre = 'Все'; $('search').value = ''; $('sort').value = 'featured';
  updateCatalog(); $('search').focus();
});
$('close').addEventListener('click',() => $('details').close());
$('details').addEventListener('click',(event) => {
  if (event.target !== $('details')) return;
  const box = event.target.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) event.target.close();
});
$('details').addEventListener('close',() => { $('detail-body').replaceChildren(); lastFocus?.focus(); });
document.addEventListener('keydown',(event) => {
  if (event.key !== '/' || event.ctrlKey || event.altKey || event.metaKey || $('details').open ||
      event.target.closest?.('input,textarea,select,[contenteditable]')) return;
  event.preventDefault(); $('search').focus();
});
$('hero-next').addEventListener('click',() => rotate(slideIndex + 1));
$('hero-prev').addEventListener('click',() => rotate(slideIndex - 1));
$('hero-pause').addEventListener('click',() => {
  pause = !pause;
  remember('animewoz.carousel-paused.v1', pause);
  renderSlide();
  restartCarousel();
});
$('hero-details').addEventListener('click',() => {
  const title = byId.get(slides[slideIndex]?.titleId);
  if (title) openTitle(title);
});

let homeReady = false;
function showHome() {
  if (homeReady) { restartCarousel(); return; }
  homeReady = true;
  renderCatalog();
  chooseSlides(null);
  const statusLine = $('feed-status');
  const fallback = 'Подборка премьер от ' + dateLabel(snapshotDate);
  statusLine.textContent = fallback;
  if (location.protocol === 'file:') return;
  let lastCheck = 0, lastEdition = '';
  async function refreshNews() {
    if (document.hidden || $('home-view').hidden || Date.now()-lastCheck < 900000) return;
    lastCheck = Date.now();
    try {
      const response = await fetch('release-feed.json',{cache:'no-cache',signal:AbortSignal.timeout(9000)});
      if (!response.ok) return;
      const feed = await response.json();
      const edition = JSON.stringify(feed.items?.filter(i=>Date.now()-Date.parse(i.publishedAt)<=604800000));
      if (edition === lastEdition) return;
      lastEdition = edition;
      const live = chooseSlides(feed);
      statusLine.textContent = live ? 'Новости · ' + slides[0].source + ' · ' +
        (feed.cached ? 'сохранены ' : 'проверены ') + dateLabel(feed.checkedAt.slice(0,10)) : fallback;
    } catch { /* Leave the catalog carousel usable offline. */ }
  }
  refreshNews();
  document.addEventListener('visibilitychange',refreshNews);
  window.addEventListener('hashchange',refreshNews);
  setInterval(refreshNews,1800000);
}

// Anonymous daily tab counts. No title, search text or full page URL is sent.
function createMetrics() {
  const endpoint = 'https://script.google.com/macros/s/AKfycbwL5Vw-kWDaBkWhfTD6Fnt7yf3vEqDFtKXA1rIEFYj-l9t_ho7q2-H4t0WePGjY0ztx6g/exec';
  if (location.hostname !== '1o1dude.github.io' || navigator.globalPrivacyControl ||
      navigator.doNotTrack === '1' || /bot|spider|crawler|preview/i.test(navigator.userAgent)) return () => {};
  const source = new URLSearchParams(location.search).get('utm_source');
  const channel = ['boosty','youtube','share','qa'].includes(source) ? source : 'other';
  const date = () => new Date(Date.now() + 10800000).toISOString().slice(0,10);
  let day, tab, sent;
  function send(event) {
    if (document.hidden && event === 'pulse') return;
    if (day !== date()) {
      day = date();
      const key = 'animewoz.visit.v1';
      let saved;
      try { saved = JSON.parse(sessionStorage.getItem(key)); } catch {}
      const reuse = saved?.day === day && saved.channel === channel;
      tab = reuse ? saved.tab : crypto.randomUUID().replaceAll('-','').slice(0,20);
      sent = new Set(reuse ? saved.events : []);
      if (event !== 'visit') send('visit');
    }
    if (sent.has(event)) return;
    const body = new URLSearchParams({channel,event,tab});
    fetch(endpoint,{method:'POST',body,mode:'no-cors',credentials:'omit',
      keepalive:true,referrerPolicy:'no-referrer'}).catch(() => {
        if (event !== 'pulse') { sent.delete(event); persist(); }
      });
    if (event !== 'pulse') { sent.add(event); persist(); }
  }
  function persist() {
    try { sessionStorage.setItem('animewoz.visit.v1',JSON.stringify({day,channel,tab,events:[...sent]})); } catch {}
  }
  const track = event => { try { send(event); } catch {} };
  if (!document.hidden) track('visit');
  document.addEventListener('visibilitychange',() => { if (!document.hidden) track('pulse'); });
  setInterval(() => track('pulse'),45000);
  return track;
}
const trackVisit = createMetrics();
