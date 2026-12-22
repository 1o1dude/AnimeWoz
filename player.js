const animeWozHomeTitle = document.title;
function measurePlayback(current) {
  let previous, elapsed = 0;
  function progress(time) {
    if (current !== activePlayback || !Number.isFinite(time) || time < 0) return;
    const delta = time - previous;
    previous = time;
    if (delta > 0 && delta <= 3) {
      current.started = true;
      trackVisit('play');
      elapsed += delta;
      if (elapsed >= 30 && !current.logged) {
        current.logged=true; trackVisit('watch');
      }
    }
  }
  const signal = current.controller.signal;
  if (current.video) {
    const video = current.video;
    video.addEventListener('playing',() => {
      previous = video.currentTime;
      trackVisit('play');
    },{signal});
    video.addEventListener('seeking',() => { previous = undefined; },{signal});
    video.addEventListener('timeupdate',() => {
      if (!video.paused && !video.seeking) progress(video.currentTime);
    },{signal});
  } else if (current.source === 'kodik') {
    const origin = new URL(current.frame.src).origin;
    window.addEventListener('message',event => {
      if (event.source !== current.frame.contentWindow || event.origin !== origin) return;
      let message = event.data;
      if (typeof message === 'string') {
        try { message = JSON.parse(message); } catch { return; }
      }
      if (message?.key === 'kodik_player_time_update') progress(Number(message.value));
    },{signal});
  }
}

const favoriteSeasons = [
  {name:'Сезон 1',count:12,alias:'one-punch-man',kodik:'5377/34501152256ee747275cc4ca697ed795'},
  {name:'Сезон 2',count:12,alias:'one-punch-man-2nd-season',kodik:'16299/aaf59d562cc2db019f8a0f6da6348f72'},
  {name:'Сезон 3 · часть 1',count:12,alias:'one-punch-man-3nd-season',kodik:'70616/0b85167f7a88ca8a2bf59c69149d22ec'},
  {name:'Сезон 3 · часть 2',count:0},
];
const watchSources = {kodik:'Kodik',aniliberty:'AniLiberty',alloha:'Alloha'};
const libriaApis = ['https://aniliberty.top/api/v1','https://anilibria.top/api/v1'];
const libriaEpisodes = new Map();
const watchState = {season:0,episode:1,source:'aniliberty',episodeNumbers:null,listError:false};
const favoriteTitle = byId.get('one-punch-man');
const favoriteLinks = [...document.querySelectorAll('.favorites-link')];
let watchTitle = favoriteTitle;
let watchSeasons = favoriteSeasons;
let episodeRequest = null;
let activePlayback = null;
let hlsLibrary = null;
let routeTouched=false;
function syncWatchProfile(previousUser) {
  if ($('admin-favorites').hidden) return;
  if (previousUser) { updateWatchRoute(); return; }
  // An initial /me response can arrive after the viewer has pressed Play.
  if (activePlayback) { recordView(...activePlayback.item); return; }
  if (!routeTouched && lastView(watchTitle.id)) updateWatchRoute();
}
function moveToEpisode(episode) {
  routeTouched=true;
  stopWatch();
  watchState.episode=episode;
  watchStatus('');
  renderWatch();
  playSelectedEpisode();
}
function renderNext(numbers,season) {
  const button=$('watch-next');
  const index=numbers?.indexOf(watchState.episode)??-1;
  const next=index>=0&&!season.film?numbers[index+1]:null;
  button.parentElement.hidden=button.hidden=next==null;
  button.onclick=null;
  if(next==null)return;
  button.textContent='Следующая серия · '+next+' →';
  button.onclick=()=>{
    moveToEpisode(next);
    if(button.hidden)$('one-punch-episodes').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
  };
}

function watchStatus(text) {
  $('watch-status').textContent = text;
}

function stopWatch() {
  const current = activePlayback;
  activePlayback = null;
  $('watch-placeholder').hidden = false;
  $('watch-retry').hidden = true;
  $('watch-fallback').hidden = true;
  if (!current) return;
  current.controller.abort();
  clearTimeout(current.timer);
  current.hls?.destroy();
  if (current.master) URL.revokeObjectURL(current.master);
  if (current.video) {
    current.video.pause();
    current.video.removeAttribute('src');
    current.video.load();
    current.video.remove();
  }
  current.frame?.remove();
  current.skipButton?.remove();
}

function isWatchPreview() {
  return /(?:^|\.)web-sandbox\.oaiusercontent\.com$/.test(location.hostname);
}

function supportsKodik() {
  return !isWatchPreview() && window.origin !== 'null' && /^https?:$/.test(location.protocol);
}

const voiceKey = 'animewoz.voice.v1';
let preferredVoice = read(voiceKey,'');
const releaseVoices = new Map();
async function loadReleaseVoices(season, signal) {
  if (!season.voiceFile || releaseVoices.has(season.voiceFile)) return;
  try {
    const result = await fetch(season.voiceFile,{priority:'high',signal:AbortSignal.any([signal,AbortSignal.timeout(4500)])});
    if (!result.ok) return;
    const data = await result.json();
    const entries = data.tracks ? Object.fromEntries(Object.entries(data.episodes).map(([num,rows])=>[num,rows.map(r=>Array.isArray(r)?[...data.tracks[r[0]],r[1]]:data.tracks[r])])) : data;
    if (signal.aborted) return;
    if (releaseVoices.size >= 8) releaseVoices.delete(releaseVoices.keys().next().value);
    releaseVoices.set(season.voiceFile,entries);
  } catch { /* Native playback remains available if the voice file is offline. */ }
}
function additionalVoices(season) {
  const entries = releaseVoices.get(season.voiceFile);
  return entries?.[season.film ? 1 : watchState.episode] || [];
}
function subscriberTrack(row) { return Number.isSafeInteger(row?.[1]); }
function renderExtraMenu(season, released) {
  const menu = $('watch-voice'), note = $('voice-note');
  const native = watchState.nativeNumbers?.includes(watchState.episode);
  const rows = additionalVoices(season);
  const free = rows.filter(r=>!subscriberTrack(r)), premium = rows.filter(subscriberTrack);
  const selected = native && watchState.explicitVoice==='AniLibria' ? null : rows.find(row=>row[0]===watchState.explicitVoice && subscriberTrack(row)===watchState.explicitPaid) ||
    free.find(row=>row[0]===preferredVoice) || (!native || (!preferredVoice && state.view==='kodik') ? free[0] : null);
  watchState.track = selected || null;
  menu.replaceChildren();
  if (native) menu.add(new Option('AniLibria','AniLibria'));
  if (!native && !selected) menu.add(new Option('Выбери озвучку',''));
  for (const [label,choices] of [['Kodik',free],['Anime 365 · по подписке',premium]]) {
    if (!choices.length) continue;
    const group = document.createElement('optgroup');
    group.label = label;
    for (const row of choices) group.append(new Option(row[0]+(subscriberTrack(row)?' · подписка':''),row[0]));
    menu.append(group);
  }
  menu.value = selected?.[0] || (native?'AniLibria':'');
  menu.disabled = !released || !rows.length || (menu.options.length===1 && !!selected);
  note.hidden = !released;
  note.textContent = !releaseVoices.has(season.voiceFile) ? 'Не удалось загрузить список озвучек. Обнови страницу.' : !rows.length ? 'Для этой серии доступна только AniLibria.' :
    subscriberTrack(selected) ? 'Anime 365 · Нужна подписка у источника.' :
    premium.length ? 'Озвучки Anime 365 требуют подписки. При смене озвучки воспроизведение начнётся заново.' :
    'Вариантов озвучки — '+menu.options.length+'. При смене озвучки воспроизведение начнётся заново.';
  if (subscriberTrack(selected)) {
    note.append(' ',link('Открыть на Anime 365 ↗','https://smotret-anime.co/translations/embed/'+selected[1],'voice-provider'));
  }
}
function voiceOptions(season, episode) {
  return (voiceTracks[season.kodik] || []).filter(row => row[2] >= episode);
}
function pickVoice(season, episode) {
  const choices = voiceOptions(season, episode);
  return choices.find(row => row[0] === preferredVoice) || choices[0];
}
function renderVoices(season, released) {
  watchState.track = null;
  if (season.voiceFile) return renderExtraMenu(season,released);
  const menu = $('watch-voice');
  const native = watchState.source === 'aniliberty';
  const tracks = supportsKodik() ? voiceOptions(season,watchState.episode) : [];
  const selected = native ? 'AniLibria' : pickVoice(season,watchState.episode)?.[0] || season.kodikVoice || 'AniLibria';
  const names = new Set([...(season.alias ? ['AniLibria'] : []),...tracks.map(row=>row[0]),selected]);
  menu.replaceChildren(...Array.from(names,name => new Option(name,name,false,name===selected)));
  menu.disabled = !released || names.size < 2;
  const note = $('voice-note');
  note.hidden = !released || names.size < 2;
  note.textContent = 'Озвучки (' + names.size + ') · Запомним выбор на этом устройстве. При смене озвучки серия начнётся заново.';
}
$('watch-voice').addEventListener('change',event=>{
  const season = watchSeasons[watchState.season];
  const name = event.target.value;
  if (season.voiceFile) {
    const row = additionalVoices(season).find(v=>v[0]===name);
    if (!row && name!=='AniLibria') return;
    const play = Boolean(activePlayback);
    stopWatch();
    watchStatus('');
    watchState.explicitVoice = name;
    watchState.explicitPaid = subscriberTrack(row);
    if (!subscriberTrack(row)) { preferredVoice=name; remember(voiceKey,name); }
    renderWatch();
    if (play) playSelectedEpisode();
    return;
  }
  const native = name === 'AniLibria' && season.alias;
  if (!native && !voiceOptions(season,watchState.episode).some(row=>row[0]===name)) return;
  const play = Boolean(activePlayback);
  preferredVoice = name;
  remember(voiceKey,name);
  episodeRequest?.abort();
  stopWatch();
  watchStatus('');
  watchState.source = native ? 'aniliberty' : 'kodik';
  if (native && watchTitle !== favoriteTitle && !watchState.episodeNumbers?.length) {
    loadWatchList(play);
    return;
  }
  renderWatch();
  if (play) playSelectedEpisode();
});

function primaryWatchSource(season) {
  if (season.kodik && supportsKodik() && state.view==='kodik' && !(season.alias && preferredVoice==='AniLibria')) return 'kodik';
  if (preferredVoice && preferredVoice !== 'AniLibria' && supportsKodik() &&
      voiceOptions(season,1).some(row=>row[0]===preferredVoice)) return 'kodik';
  return season.alias ? 'aniliberty' : 'kodik';
}

function releaseSources(season) {
  return [
    ...(season.kodik ? ['kodik'] : []),
    ...(season.alias ? ['aniliberty'] : []),
    ...(season.alloha ? ['alloha'] : []),
  ];
}

function availableNumbers(season) {
  if (watchTitle !== favoriteTitle && watchState.source === 'aniliberty') return watchState.episodeNumbers;
  const first = season.kodikFirst || 1;
  return Array.from({length:season.kodikCount || season.count || 0},(_,i) => i+first);
}

function sourceAvailability(season) {
  if (watchState.source === 'alloha' && !season.alloha?.[watchState.episode]) {
    return 'Alloha ожидает подключения AnimeWoz к сервису.';
  }
  if (watchState.source === 'kodik' && !supportsKodik()) {
    return 'Kodik работает на опубликованной странице AnimeWoz.';
  }
  return '';
}

function offerWatchFallback(show) {
  const fallback = $('watch-fallback');
  const season = watchSeasons[watchState.season];
  const alternate = releaseSources(season).find(source => source !== watchState.source &&
    source !== 'alloha' && (source !== 'kodik' || supportsKodik()));
  fallback.dataset.source = alternate || '';
  fallback.textContent = alternate ? 'Смотреть через ' + watchSources[alternate] : '';
  fallback.hidden = !show || !alternate;
}

function showWatchMessage(message) {
  const notice = $('watch-message');
  notice.textContent = message;
  notice.hidden = !message;
  $('watch-play').hidden = Boolean(message);
  offerWatchFallback(Boolean(message));
}

function playbackError(current, message) {
  if (activePlayback !== current) return;
  trackVisit('error');
  stopWatch();
  watchStatus(message);
  $('watch-retry').hidden = false;
  offerWatchFallback(true);
}

function loadHls() {
  if (window.Hls) return Promise.resolve(window.Hls);
  if (!hlsLibrary) {
    hlsLibrary = new Promise((resolve,reject) => {
      const library = document.createElement('script');
      const fail = () => {
        clearTimeout(timer);
        library.remove();
        reject(new Error('HLS library unavailable'));
      };
      const timer = setTimeout(fail,8000);
      library.src = 'hls-1.6.13.js';
      library.onload = () => {
        if (!window.Hls) return fail();
        clearTimeout(timer);
        resolve(window.Hls);
      };
      library.onerror = () => {
        library.onerror = fail;
        library.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.6.13/dist/hls.light.min.js';
      };
      document.head.append(library);
    }).catch(error => {
      hlsLibrary = null;
      throw error;
    });
  }
  return hlsLibrary;
}

async function getLibriaEpisodes(alias, signal) {
  const cached = libriaEpisodes.get(alias);
  if (cached && Date.now() - cached.checkedAt < 300000) return cached.episodes;
  for (const origin of libriaApis) {
    try {
      const response = await fetch(origin + '/anime/releases/' + encodeURIComponent(alias), {
        credentials:'omit', priority:'high',
        signal:AbortSignal.any([signal,AbortSignal.timeout(origin===libriaApis[0] ? 4000 : 6500)]),
      });
      if (!response.ok) continue;
      const release = await response.json();
      if (release.alias !== alias || !Array.isArray(release.episodes)) continue;
      const episodes = release.is_blocked_by_geo || release.is_blocked_by_copyrights
        ? [] : release.episodes;
      if (signal.aborted) throw signal.reason;
      if (libriaEpisodes.size >= 12) libriaEpisodes.delete(libriaEpisodes.keys().next().value);
      libriaEpisodes.set(alias,{episodes,checkedAt:Date.now()});
      return episodes;
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  throw new Error('AniLiberty API unavailable');
}

const qualitySelect = $('quality');
const network = navigator.connection;
const limitedData = () => network?.saveData || /2g/.test(network?.effectiveType || '');
const nativeHls = Boolean(document.createElement('video').canPlayType('application/vnd.apple.mpegurl'));
function streamsFor(entry) {
  return [480,720,1080].map(height=>({height,url:webUrl(entry?.['hls_'+height])}))
    .filter(stream=>stream.url);
}

function configureQuality(entry) {
  const streams = streamsFor(entry);
  qualitySelect.replaceChildren(new Option('Авто','auto'), ...streams.map(s=>new Option(s.height===480?'Экономия':s.height+'p',String(s.height))));
  const preference = read('animewoz.quality','auto');
  qualitySelect.value = streams.some(s=>String(s.height)===preference) ? preference : 'auto';
  qualitySelect.disabled = streams.length < 2;
  return streams;
}

// Restrict automatic selection to useful resolutions. Explicit choices always win.
function updateStreamLimit(current) {
  if (!current.adaptive || activePlayback !== current) return;
  const {video, hls, streams} = current;
  const width = video.clientWidth * Math.min(window.devicePixelRatio || 1, 2);
  const expanded = document.fullscreenElement || video.webkitDisplayingFullscreen;
  const hd = streams.findIndex(s=>s.height===720);
  let cap = -1;
  if (qualitySelect.value === 'auto') {
    if (limitedData()) cap = 0;
    else if (!expanded && width > 0 && width <= 1280 && hd >= 0) cap = hd;
  }
  if (hls.autoLevelCapping !== cap) hls.autoLevelCapping = cap;
}

function applyQuality(current) {
  const hls = current.hls;
  const level = current.streams.findIndex(s=>String(s.height)===qualitySelect.value);
  if (hls && current.adaptive) {
    updateStreamLimit(current);
    if (level < 0) hls.loadLevel = -1;
    hls.nextLevel = level;
    return;
  }
  const {video,streams} = current;
  const pick = streams[level] || (limitedData() ? streams[0] : streams.find(s=>s.height===720) || streams[0]);
  const position = video.currentTime;
  const paused = video.paused;
  video.addEventListener('loadedmetadata',()=>{
    video.currentTime = position;
    if (!paused) video.play().catch(()=>{});
  },{once:true,signal:current.controller.signal});
  if (hls) hls.loadSource(pick.url);
  else video.src = pick.url;
}
qualitySelect.addEventListener('change',()=>{
  remember('animewoz.quality',qualitySelect.value);
  if (activePlayback?.streams) applyQuality(activePlayback);
});

// The provider exposes separate HLS playlists. Combine only renditions of this episode.
function masterUrl(current) {
  const rates = {480:1100000,720:2600000,1080:5100000};
  const rows = ['#EXTM3U','#EXT-X-VERSION:3'];
  for (const {height,url} of current.streams) {
    rows.push('#EXT-X-STREAM-INF:BANDWIDTH='+rates[height]+',RESOLUTION='+Math.round(height*16/9)+'x'+height,url);
  }
  current.master = URL.createObjectURL(new Blob([rows.join('\n')+'\n'],{type:'application/vnd.apple.mpegurl'}));
  return current.master;
}

function attachStream(current, Hls) {
  const {video, streams} = current;
  const fixed = streams.findIndex(s=>String(s.height)===qualitySelect.value);
  const preferred = fixed >= 0 ? fixed : limitedData() ? 0 : Math.max(0,streams.findIndex(s=>s.height===720));
  if (!Hls?.isSupported()) {
    if (!nativeHls) throw Error('HLS unavailable');
    video.src = streams[preferred].url;
    return;
  }
  const adaptive = streams.length > 1;
  const hls = new Hls({
    enableWorker:true, backBufferLength:30, maxBufferLength:20, maxMaxBufferLength:30,
    startLevel:adaptive && fixed >= 0 ? fixed : 0,
    capLevelToPlayerSize:false
  });
  current.hls = hls;
  current.adaptive = adaptive;
  if (adaptive) {
    const adjust = () => updateStreamLimit(current);
    const {signal} = current.controller;
    document.addEventListener('fullscreenchange',adjust,{signal});
    network?.addEventListener?.('change',adjust,{signal});
    if (window.ResizeObserver) {
      const resize = new ResizeObserver(adjust);
      resize.observe(video);
      signal.addEventListener('abort',()=>resize.disconnect(),{once:true});
    }
  }
  hls.on(Hls.Events.MANIFEST_PARSED,()=>{
    if (!current.adaptive) return;
    if (fixed >= 0) hls.loadLevel = fixed;
    updateStreamLimit(current);
  });
  hls.on(Hls.Events.ERROR,(_event,data)=>{
    if (!data.fatal || current !== activePlayback) return;
    if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !current.recovered) {
      current.recovered = true;
      hls.recoverMediaError();
      return;
    }
    if (current.adaptive) {
      current.adaptive = false;
      const position = video.currentTime;
      const playing = !video.paused;
      video.addEventListener('loadedmetadata',()=>{
        if (position) video.currentTime = position;
        if (playing) video.play().catch(()=>{});
      },{once:true,signal:current.controller.signal});
      qualitySelect.value = String(streams[0].height);
      hls.autoLevelCapping = -1;
      hls.loadLevel = -1;
      hls.loadSource(streams[0].url);
      return;
    }
    playbackError(current,'Не удалось загрузить видео AniLiberty. Попробуй перезапустить.');
  });
  hls.on(Hls.Events.MEDIA_ATTACHED,()=>{
    if (!current.started) {
      current.started = true;
      hls.loadSource(adaptive ? masterUrl(current) : streams[0].url);
    }
  });
  hls.attachMedia(video);
}


function episodeStream(entry) {
  return webUrl(entry?.hls_720) || webUrl(entry?.hls_480) || webUrl(entry?.hls_1080);
}

function episodeSkipRanges(entry) {
  return [
    {label:'Пропустить опенинг', range:entry?.opening},
    {label:'Пропустить эндинг', range:entry?.ending},
  ].flatMap(({label, range}) => {
    const {start, stop} = range ?? {};
    if (!Number.isFinite(start) || !Number.isFinite(stop) || start < 0 || stop <= start) return [];
    return [{label, start, stop}];
  });
}

function mountEpisodeSkip(current, entry) {
  const ranges = episodeSkipRanges(entry);
  if (!ranges.length) return;

  const {video, controller} = current;
  const button = node('button','','quiet watch-skip');
  button.type = 'button';
  button.hidden = true;
  current.skipButton = button;
  video.after(button);

  function activeRange() {
    if (activePlayback !== current || !Number.isFinite(video.duration) || video.ended) return;
    return ranges.find(({start, stop}) =>
      stop <= video.duration + 1 && video.currentTime >= start &&
      video.currentTime < Math.min(stop, video.duration));
  }

  function updateSkip() {
    const range = activeRange();
    if (range) button.textContent = range.label;
    button.hidden = !range;
  }

  for (const event of ['loadedmetadata','durationchange','timeupdate','seeking','seeked','ended','emptied']) {
    video.addEventListener(event,updateSkip,{signal:controller.signal});
  }
  button.addEventListener('click',() => {
    const range = activeRange();
    if (!range) return;
    if (document.activeElement === button) video.focus({preventScroll:true});
    video.currentTime = Math.min(range.stop,video.duration);
    updateSkip();
  },{signal:controller.signal});
  updateSkip();
}

async function mountLibriaPlayer(current, season, episode, label) {
  const episodes = await getLibriaEpisodes(season.alias,current.controller.signal);
  if (activePlayback !== current) return;
  const entry = episodes.find(item => Number(item.ordinal) === episode);
  const source = episodeStream(entry);
  if (!source) throw new Error('Episode unavailable');

  const video = document.createElement('video');
  video.controls = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.setAttribute('aria-label',watchTitle.name + ' · ' + label);
  current.video = video;
  current.streams = configureQuality(entry);
  $('quality-control').hidden = false;
  measurePlayback(current);
  video.addEventListener('loadedmetadata',() => {
    if (activePlayback !== current) return;
    clearTimeout(current.timer);
    watchStatus(label);
    video.play().catch(() => {
      // The browser may require starting playback from the video controls.
    });
  },{once:true});
  video.addEventListener('error',() => playbackError(current,'Видео AniLiberty недоступно. Попробуй перезапустить.'));
  $('watch-screen').append(video);
  mountEpisodeSkip(current,entry);

  const Hls = await loadHls().catch(() => null);
  if (activePlayback === current) attachStream(current,Hls);
}

// A frame load is not proof of playback. Bound redirects before the first
// time updates, and never retry the same embed automatically.
function repeatedKodikLoad(current, now) {
  if (current.source !== 'kodik' || current.started) return false;
  current.loads = (current.loads || []).filter(t => now - t < 15000);
  current.loads.push(now);
  current.loadCount = (current.loadCount || 0) + 1;
  return current.loads.length >= 3 || current.loadCount >= 5;
}

async function embedFailure(current, season, episode, message) {
  if (current !== activePlayback || current.recovering) return;
  if (current.source !== 'kodik' || current.started || !season.alias ||
      !/^AniLibria(?:$|[. ])/i.test(current.dub)) {
    playbackError(current,message+' Выбери другую озвучку или источник.');
    return;
  }
  current.recovering = true;
  clearTimeout(current.timer);
  current.frame?.remove();
  watchStatus('Kodik не запустился. Проверяю эту серию на AniLiberty…');
  try {
    const episodes = await getLibriaEpisodes(season.alias,current.controller.signal);
    if (activePlayback !== current) return;
    const numbers = episodes.filter(episodeStream).map(e=>Number(e.ordinal))
      .filter(n=>Number.isInteger(n) && (n>0 || (season.film && n===0)));
    if (!numbers.includes(episode)) throw Error('No matching stream');
    episodeRequest?.abort();
    stopWatch();
    watchState.nativeNumbers = numbers;
    watchState.episodeNumbers = [...new Set([...numbers,...(season.voiceFile ? watchState.episodeNumbers || [] : [])])].sort((a,b)=>a-b);
    watchState.explicitVoice = 'AniLibria';
    watchState.explicitPaid = false;
    watchState.source = 'aniliberty';
    watchState.listError = false;
    renderWatch();
    playSelectedEpisode();
  } catch {
    playbackError(current,message+' Выбери другую озвучку.');
  }
}

function mountEmbed(current, season, episode, label) {
  const track = current.track;
  if (track && !subscriberTrack(track) && !/^(serial|video)\/\d+\/[0-9a-f]{32}$/.test(track[1])) throw Error('Bad player link');
  const url = subscriberTrack(track) ? new URL('https://smotret-anime.co/translations/embed/'+track[1])
    : track ? new URL('https://kodikplayer.com/'+track[1]+'/720p')
    : current.source === 'alloha'
    ? new URL(season.alloha[episode])
    : new URL('https://kodikplayer.com/serial/' + (pickVoice(season,episode)?.[1] || season.kodik) + '/720p');
  if (url.protocol !== 'https:') throw new Error('HTTPS required');
  if (current.source === 'kodik') {
    if (!season.film) url.searchParams.set('episode',String(track?.[2] || episode));
    url.searchParams.set('auto_translation','false');
    url.searchParams.set('translations','false');
    url.searchParams.set('hide_selectors','true');
  }

  const frame = document.createElement('iframe');
  frame.title = watchTitle.name + ' · ' + label;
  frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');
  frame.setAttribute('allow','autoplay; fullscreen; picture-in-picture; encrypted-media');
  frame.allowFullscreen = true;
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.src = url.href;
  current.frame = frame;
  measurePlayback(current);
  frame.addEventListener('load',() => {
    if (activePlayback !== current || current.recovering) return;
    if (repeatedKodikLoad(current,performance.now())) {
      embedFailure(current,season,episode,'Kodik повторно загружает плеер.');
      return;
    }
    clearTimeout(current.timer);
    watchStatus(label);
  },{signal:current.controller.signal});
  frame.addEventListener('error',() => embedFailure(current,season,episode,'Встроенный источник недоступен.'),{signal:current.controller.signal});
  offerWatchFallback(true);
  $('watch-screen').append(frame);
}

document.addEventListener('securitypolicyviolation', event => {
  const current = activePlayback;
  if (!current?.frame || !['frame-src','child-src'].includes(event.effectiveDirective)) return;
  if (!event.blockedURI.startsWith(new URL(current.frame.src).origin)) return;
  playbackError(current,'Предпросмотр блокирует этот плеер.');
});

async function playSelectedEpisode() {
  const season = watchSeasons[watchState.season];
  const {episode,track} = watchState;
  if (season.voiceFile && !track && !watchState.nativeNumbers?.includes(episode)) {
    watchStatus('Сначала выбери доступную озвучку.'); return;
  }
  const source = track ? subscriberTrack(track) ? 'anime365' : 'kodik' : watchState.source;
  const available = availableNumbers(season)?.includes(episode);
  if (!available || sourceAvailability(season)) return;

  stopWatch();
  const provider = source === 'anime365' ? 'Anime 365' : watchSources[source];
  const dub = $('watch-voice').selectedOptions[0].textContent;
  const label = [provider,dub,season.name,season.film ? '' : 'серия ' + episode].filter(Boolean).join(' · ');
  const current = {source,track,dub,item:[watchTitle.id,watchState.season,episode],controller:new AbortController()};
  activePlayback = current;
  routeTouched=true;
  recordView(...current.item);
  trackVisit('attempt');
  $('watch-placeholder').hidden = true;
  $('watch-retry').hidden = false;
  watchStatus('Загружаю ' + provider + '…');
  current.timer = setTimeout(() => {
    if (source === 'kodik') embedFailure(current,season,episode,'Kodik не ответил.');
    else playbackError(current,provider + ' не ответил. Попробуй перезапустить.');
  },24000);
  try {
    if (source === 'aniliberty') await mountLibriaPlayer(current,season,episode,label);
    else mountEmbed(current,season,episode,label);
  } catch {
    const message = isWatchPreview()
      ? 'Предпросмотр не загрузил видео. Для проверки скачай HTML и открой его в браузере.'
      : provider + ' недоступен. Попробуй перезапустить.';
    playbackError(current,message);
  }
}

function renderWatch() {
  const season = watchSeasons[watchState.season];
  const favorite = watchTitle === favoriteTitle;
  const numbers = availableNumbers(season);
  const released = Boolean(numbers?.length);
  renderNext(numbers,season);
  $('watch-layout').hidden = favorite && !released;
  $('watch-screen').hidden = !released;
  $('one-punch-episodes').hidden = !released;
  $('watch-upcoming').hidden = !favorite || released;
  $('watch-list-retry').hidden = favorite || watchState.source !== 'aniliberty' ||
    released || numbers === null && !watchState.listError;
  $('episode-copy').textContent = released
    ? season.film ? 'Выбери «Смотреть фильм», чтобы начать.' : 'Выбери серию' + (releaseSources(season).length > 1 ? ' и источник видео.' : '.')
    : favorite ? 'Премьера ещё не состоялась.'
    : watchState.listError ? 'Не удалось получить список серий.'
    : numbers ? 'Сейчас у источника нет доступных видео.' : 'Загружаю список серий…';
  const saved=lastView(watchTitle.id);
  const resume=saved?.season===watchState.season&&saved.episode===watchState.episode;
  $('watch-play-label').textContent = season.film ? 'Смотреть фильм' : (resume?'Продолжить · серия ':'Смотреть серию ') + watchState.episode;
  $('start-one-punch').textContent=resume&&!season.film?'Продолжить · серия '+watchState.episode:'Смотреть';
  showWatchMessage(released ? sourceAvailability(season) : '');
  renderVoices(season,released);
  const quick=$('fast-sources');
  quick.replaceChildren();
  if (season.voiceFile && released) {
    const free=additionalVoices(season).filter(r=>!subscriberTrack(r));
    const native=watchState.nativeNumbers?.includes(watchState.episode);
    for(const [label,name,selected] of [
      ['Kodik',free.find(r=>r[0]===preferredVoice)?.[0]||free[0]?.[0],!!watchState.track&&!subscriberTrack(watchState.track)],
      ['AniLiberty',native?'AniLibria':null,!watchState.track&&native]
    ]) if(name) {
      const b=node('button',label,'quiet');
      b.setAttribute('aria-pressed',String(!!selected));
      b.onclick=()=>{if(!selected){$('watch-voice').value=name;$('watch-voice').dispatchEvent(new Event('change'));}};
      quick.append(b);
    }
  }
  quick.hidden=!quick.childElementCount;
  discussion(watchTitle.id,watchState.season,watchState.episode,season.film);
  const entry = libriaEpisodes.get(season.alias)?.episodes.find(e=>Number(e.ordinal)===watchState.episode);
  $('quality-control').hidden = !!watchState.track || !released || watchState.source !== 'aniliberty' || !entry;
  if (entry && !activePlayback) configureQuality(entry);
  if (released && !watchState.track && watchState.source === 'aniliberty' && !limitedData()) {
    loadHls().catch(()=>{});
  }

  for (const button of $('watch-sources').children) {
    button.hidden = !!season.voiceFile || !releaseSources(season).includes(button.dataset.source);
    button.setAttribute('aria-pressed',String(button.dataset.source === watchState.source));
  }
  [...$('one-punch-seasons').children].forEach((button,index) =>
    button.setAttribute('aria-pressed',String(index === watchState.season)));
  const container=$('one-punch-episodes'), options=[];
  const series=numbers||[], size=48;
  const offset=Math.max(0,Math.floor(series.indexOf(watchState.episode)/size))*size;
  if(series.length>size){
    const picker=node('select','','quiet episode-jump');
    picker.setAttribute('aria-label','Перейти к сериям');
    for(let i=0;i<series.length;i+=size){
      picker.add(new Option('Серии '+series[i]+' – '+series[Math.min(i+size,series.length)-1],i,false,i===offset));
    }
    picker.onchange=()=>{
      routeTouched=true;
      const target=series[Number(picker.value)];
      stopWatch(); watchState.episode=target; watchStatus('');renderWatch();
      container.scrollTop=0;container.querySelector('button')?.focus({preventScroll:true});
    };
    options.push(picker);
  }
  for (const episode of series.slice(offset,offset+size)) {
    const button = node('button',season.film ? 'Фильм' : 'Серия ' + episode,'quiet');
    button.type = 'button';
    button.setAttribute('aria-pressed',String(episode === watchState.episode));
    button.dataset.episode = String(episode);
    button.addEventListener('click',() => {
      if (watchState.episode === episode && activePlayback) return;
      moveToEpisode(episode);
      container.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
    });
    options.push(button);
  }
  $('one-punch-episodes').replaceChildren(...options);
}

function selectWatchSource(source) {
  const season = watchSeasons[watchState.season];
  if (watchState.source === source || !releaseSources(season).includes(source)) return;
  episodeRequest?.abort();
  stopWatch();
  watchState.source = source;
  if (source === 'aniliberty') { preferredVoice = 'AniLibria'; remember(voiceKey,preferredVoice); }
  watchStatus('');
  if (watchTitle !== favoriteTitle && source === 'aniliberty' && !watchState.episodeNumbers?.length) {
    loadWatchList(true);
    return;
  }
  const numbers = availableNumbers(season);
  if (!numbers?.includes(watchState.episode)) watchState.episode = numbers?.[0] ?? 1;
  renderWatch();
  playSelectedEpisode();
}

for (const [source,label] of Object.entries(watchSources)) {
  const button = node('button',label,'quiet');
  button.type = 'button';
  button.dataset.source = source;
  button.addEventListener('click',() => selectWatchSource(source));
  $('watch-sources').append(button);
}
function renderSeasonOptions() {
  const options = watchSeasons.map((season,index) => {
    const button = node('button',season.name,'quiet');
    button.type = 'button';
    button.addEventListener('click',() => {
      if (watchState.season === index) return;
      const wasPlaying = Boolean(activePlayback);
      stopWatch();
      routeTouched=true;
      watchState.season = index;
      const saved=lastView(watchTitle.id);
      watchState.episode = saved?.season===index?saved.episode:1;
      history.replaceState(null,'',location.hash.split('&season=')[0]+'&season='+index);
      watchState.episodeNumbers = null;
      watchState.listError = false;
      episodeRequest?.abort();
      watchStatus('');
      watchState.source = primaryWatchSource(season);
      prepareWatchSeason(wasPlaying);
    });
    return button;
  });
  $('one-punch-seasons').hidden = options.length < 2;
  $('one-punch-seasons').replaceChildren(...options);
}

function prepareWatchSeason(play = false) {
  const season = watchSeasons[watchState.season];
  if (watchTitle !== favoriteTitle && watchState.source === 'aniliberty') {
    loadWatchList(play);
    return;
  }
  if(!availableNumbers(season)?.includes(watchState.episode)) watchState.episode = availableNumbers(season)?.[0] ?? 1;
  renderWatch();
  if (play) playSelectedEpisode();
}

async function loadWatchList(play = false) {
  episodeRequest?.abort();
  const request = new AbortController();
  episodeRequest = request;
  const season = watchSeasons[watchState.season];
  watchState.episodeNumbers = null;
  watchState.nativeNumbers = [];
  watchState.explicitVoice = null;
  watchState.explicitPaid = false;
  watchState.listError = false;
  renderWatch();
  const extraReady = loadReleaseVoices(season,request.signal);
  if(season.hasKodik && !limitedData() && !$('kodik-preconnect')){
    const hint=document.createElement('link');
    hint.id='kodik-preconnect';hint.rel='preconnect';hint.href='https://kodikplayer.com';
    document.head.append(hint);
  }
  let presented=false;
  extraReady.then(()=>{
    if(request.signal.aborted || watchState.nativeNumbers.length || season.film || !season.hasKodik || preferredVoice==='AniLibria') return;
    const early=Object.entries(releaseVoices.get(season.voiceFile)||{}).filter(([,rows])=>rows.some(r=>!subscriberTrack(r))).map(([n])=>Number(n));
    if(!early.includes(watchState.episode)) return;
    watchState.episodeNumbers=early;
    presented=true;
    renderWatch();
    if(play) playSelectedEpisode();
  });
  try {
    const episodes = await getLibriaEpisodes(season.alias,request.signal);
    if (request.signal.aborted) return;
    const firstStream = episodes.find(episodeStream);
    if (firstStream && !limitedData()) {
      const host = new URL(episodeStream(firstStream)).origin;
      const hint = $('stream-connect') || document.createElement('link');
      if (hint.href !== host+'/') {
        hint.id = 'stream-connect';
        hint.rel = 'preconnect';
        hint.crossOrigin = 'anonymous';
        hint.href = host;
        document.head.append(hint);
      }
    }
    const numbers = episodes.filter(episodeStream).map(episode => Number(episode.ordinal))
      .filter(number => Number.isInteger(number) && number > 0);
    if (!numbers.length && season.film && episodes.some(episode => Number(episode.ordinal) === 0 && episodeStream(episode))) {
      numbers.push(0);
    }
    watchState.nativeNumbers = numbers;
    watchState.episodeNumbers = [...new Set(numbers)].sort((a,b) => a-b);
  } catch {
    if (request.signal.aborted) return;
    watchState.listError = true;
    trackVisit('error');
  }
  if(watchState.nativeNumbers.includes(watchState.episode) && !presented && !releaseVoices.has(season.voiceFile) && season.voiceFile){
    renderWatch();
    $('voice-note').textContent='Загружаю дополнительные озвучки…';
    if(play && (!preferredVoice||preferredVoice==='AniLibria')){playSelectedEpisode();play=false}
  }
  await extraReady;
  if(activePlayback?.video && !request.signal.aborted)watchState.explicitVoice='AniLibria';
  if(presented && !request.signal.aborted) {
    if(activePlayback?.track) watchState.explicitVoice=activePlayback.track[0];
    play=false;
  }
  if (request.signal.aborted) return;
  const extra = releaseVoices.get(season.voiceFile);
  if (extra && !(season.film && watchState.nativeNumbers.length)) {
    const numbers = new Set(watchState.nativeNumbers);
    for (const [number,rows] of Object.entries(extra)) {
      if (!watchState.nativeNumbers.length || rows.some(row=>!subscriberTrack(row))) numbers.add(Number(number));
    }
    watchState.episodeNumbers = [...numbers].sort((a,b)=>a-b);
  }
  if (watchState.episodeNumbers?.length && !watchState.episodeNumbers.includes(watchState.episode)) {
    watchState.episode = watchState.episodeNumbers[0];
  }
  if (!watchState.episodeNumbers?.length && season.kodik && supportsKodik()) {
    watchState.source = 'kodik';
    const available = availableNumbers(season);
    if (!available.includes(watchState.episode)) watchState.episode = available[0];
    watchStatus('Список AniLiberty недоступен. Выбран Kodik.');
    renderWatch();
    if (play) playSelectedEpisode();
    return;
  }
  renderWatch();
  if (play && watchState.episodeNumbers?.length) playSelectedEpisode();
}

function openWatchRoute(title) {
  const hash = title === favoriteTitle ? 'admin-favorites' : 'watch=' + title.id;
  if (location.hash !== '#' + hash) location.hash = hash;
}

function updateWatchRoute() {
  routeTouched=false;
  const [route, seasonParam, episodeParam] = location.hash.split(/&season=|&episode=/);
  const favorite = route === '#admin-favorites';
  const id = /^#watch=([a-z0-9-]+)$/.exec(route)?.[1];
  const title = favorite ? favoriteTitle : byId.get(id);
  const seasons = favorite ? favoriteSeasons : catalogPlayback[id];
  const selected = Boolean(title && seasons);
  const page = $('admin-favorites');
  $('home-view').hidden = selected;
  page.hidden = !selected;
  page.classList.toggle('catalog-watch',selected && !favorite);
  for (const link of favoriteLinks) {
    if (favorite) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  for (const link of document.querySelectorAll('.watch-catalog-link')) {
    if (location.hash === '#watch-catalog') link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  episodeRequest?.abort();
  stopWatch();
  if (!selected) {
    if(document.fullscreenElement===$('watch-screen'))document.exitFullscreen().catch(()=>{});
    discussion(null);
    document.title = animeWozHomeTitle;
    showHome();
    const info = byId.get(/^#info=([a-z0-9-]+)$/.exec(route)?.[1]);
    if (info) openTitle(info);
    else if (route === '#anime-index') {
      const index = $('anime-index');
      if (index) { index.scrollIntoView(); }
    }
    else if (location.hash === '#watch-catalog') showWatchCatalog();
    else if (['#voices','#kodik','#added'].includes(location.hash)) {
      state.savedOnly = false;
      state.view = location.hash.slice(1);
      if (state.view === 'added') $('sort').value = 'featured';
      state.genre = 'Все';
      $('search').value = '';
      updateCatalog();
      $('catalog').scrollIntoView({behavior:'instant'});
    }
    else if (location.hash === '#find-us') $('find-us').scrollIntoView();
    else if (location.hash === '#premieres') $('premieres').scrollIntoView();
    else if (location.hash === '#catalog') $('catalog').scrollIntoView();
    return;
  }

  clearInterval(carouselTimer);
  trackVisit('title');
  watchTitle = title;
  watchSeasons = seasons;
  watchState.season = /^\d+$/.test(seasonParam) && seasons[Number(seasonParam)] ? Number(seasonParam) : 0;
  const target=resumeTarget?.id===title.id?resumeTarget:lastView(title.id);
  if(seasonParam===undefined && target && seasons[target.season])watchState.season=target.season;
  else if(seasonParam===undefined && state.view==='kodik')
    watchState.season=Math.max(0,seasons.findIndex(s=>s.hasKodik||s.kodik));
  watchState.episode = target?.season===watchState.season ? target.episode : 1;
  // A scene link explicitly selects an episode without starting playback.
  if (/^#watch=[a-z0-9-]+&season=\d+&episode=[1-9]\d{0,3}$/.test(location.hash) && seasons[Number(seasonParam)]) {
    watchState.episode = Number(episodeParam);
    routeTouched = true;
    history.replaceState(history.state,'',route+'&season='+seasonParam);
  }
  resumeTarget=null;
  watchState.source = primaryWatchSource(seasons[watchState.season]);
  watchState.episodeNumbers = null;
  watchState.listError = false;
  $('watch-section-label').hidden = !favorite;
  $('watch-admin-pick').hidden = !favorite;
  $('watch-admin-next').hidden = true;
  $('watch-back').hidden = false;
  $('watch-intro').hidden = !favorite;
  $('favorites-title').textContent = favorite ? 'Любимые аниме админа' : 'Смотреть на AnimeWoz';
  $('one-punch-title').textContent = title.name;
  document.title = title.name + ' — смотреть на AnimeWoz';
  $('watch-alt').textContent = [title.english,title.year,title.genres.join(', ')].filter(Boolean).join(' · ');
  $('watch-description').textContent = title.summary;
  $('watch-meta').hidden = !favorite;
  const watchCover = $('watch-cover');
  watchCover.className = 'watch-cover';
  watchCover.setAttribute('aria-label','Постер «' + title.name + '»');
  const previous = $('watch-cover-image');
  const image = previous.cloneNode();
  image.removeAttribute('src');
  image.hidden = true;
  previous.replaceWith(image);
  cover(image,title,true);
  setFavorite($('save-one-punch'),title,false);
  $('episode-selection-title').textContent = seasons[0].film && seasons.length === 1 ? 'Просмотр' : 'Сезоны и серии';
  watchStatus('');
  renderSeasonOptions();
  prepareWatchSeason();
  $('favorites-title').focus({preventScroll:true});
  page.scrollIntoView();
}

$('share-title').addEventListener('click',async event => {
  const button = event.currentTarget;
  const url = new URL(location.pathname,location.origin);
  url.searchParams.set('utm_source','share');
  url.hash = location.hash;
  try {
    if (navigator.share) await navigator.share({title:watchTitle.name,url:url.href});
    else {
      await navigator.clipboard.writeText(url.href);
      button.textContent = 'Ссылка скопирована';
      setTimeout(() => { button.textContent = 'Поделиться'; },2000);
    }
  } catch (error) {
    if (error.name !== 'AbortError') prompt('Скопируй ссылку',url.href);
  }
});
$('watch-play').addEventListener('click',playSelectedEpisode);
$('watch-retry').addEventListener('click',playSelectedEpisode);
$('watch-list-retry').addEventListener('click',() => loadWatchList());
$('watch-fallback').addEventListener('click',event => selectWatchSource(event.currentTarget.dataset.source));
$('start-one-punch').addEventListener('click',() => {
  $('one-punch-player').scrollIntoView();
  $('episode-selection-title').focus({preventScroll:true});
  if (!activePlayback) {
    const season = watchSeasons[watchState.season];
    if (availableNumbers(season) === null) loadWatchList(true);
    else playSelectedEpisode();
  }
});
$('save-one-punch').addEventListener('click',() => toggleFavorite(watchTitle,$('save-one-punch'),false));
$('saved').addEventListener('click',() => { if (!$('admin-favorites').hidden) location.hash = 'catalog'; });
window.addEventListener('hashchange',updateWatchRoute);
updateWatchRoute();
