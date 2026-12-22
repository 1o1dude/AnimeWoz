const fs=require('node:fs');
const path=require('node:path');
const out=process.argv[2];
const base=process.env.AW_BASE || 'https://1o1dude.github.io/AnimeWoz/';
const home=path.join(out,'index.html');
const html=fs.readFileSync(home,'utf8');
const {titles,catalogPlayback:playback,catalogPosters:posters}=require('./catalog.json');
const {images, jsHash, cssHash}=require('./assets.cjs')(out);
const player=fs.readFileSync(path.join(__dirname,'player.js'),'utf8');
playback['one-punch-man']=[...player.split('const favoriteSeasons = [')[1].split('];')[0].matchAll(/name:'([^']+)',count:([1-9]\d*)/g)].map(m=>({name:m[1]}));
if(new Set(titles.map(t=>t.id)).size!==titles.length || Object.keys(playback).some(id=>!titles.some(t=>t.id===id))) throw Error('Catalog mismatch');
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const json=x=>JSON.stringify(x).replaceAll('<','\\u003c');
const url=t=>base+'anime/'+t.id+'/';
const link=t=>'<a href="'+url(t)+'">'+esc(t.name)+'</a>';
const map=[base];
const css=`
*{box-sizing:border-box}body{margin:0 auto;width:min(1060px,90%);background:#101211;color:#f6f7f4;font:16px/1.6 system-ui,sans-serif}a{color:inherit;text-decoration:none}a:hover,a:focus-visible,em{color:#c9fc75}em{font-style:normal}nav,footer{display:flex;align-items:center;justify-content:space-between;padding:20px 0;gap:12px;flex-wrap:wrap}nav{border-bottom:1px solid #303532}nav a:first-child{font-size:24px;font-weight:900;letter-spacing:-1px}article{display:grid;grid-template-columns:30% 1fr;gap:5%;margin:48px 0}img{width:100%;aspect-ratio:2/3;object-fit:cover;border-radius:20px;background:#202421}h1{font-size:clamp(30px,5vw,58px);letter-spacing:-.04em;line-height:1.07;margin:12px 0;overflow-wrap:anywhere}p{color:#ced3cf;margin:14px 0}h2{font-size:21px;margin:26px 0 10px}.links{display:flex;flex-wrap:wrap;gap:9px}.links a,.play{border-radius:12px;background:#242825;padding:10px 15px;font-weight:600}.play{display:inline-block;background:#c9fc75;color:#132010;margin-top:8px}.play:hover,.play:focus-visible{background:white;color:#101211}footer{margin-top:42px;border-top:1px solid #303532;color:#b1b8b2}@media(max-width:680px){article{display:block;margin:24px 0}img{float:right;width:30%;margin:0 0 14px 14px;border-radius:12px}h1{font-size:29px}h2{clear:both}nav a:first-child{font-size:21px}nav{font-size:14px}}
`;
for(const t of titles){
 if(!/^[a-z0-9-]+$/.test(t.id)||!t.summary||!t.name)throw Error(t.id);
 const seasons=playback[t.id]||[];
 const player=base+'#'+(t.watchPage||'watch='+t.id);
 const art=images[t.id]?new URL(images[t.id],base).href:[...(posters[t.id]||[]),t.poster].find(p=>/^https:\/\//.test(p));
 const name=t.name+(t.year?' ('+t.year+')':'');
 const title=name+(seasons.length?(t.format==='Фильм'?' — смотреть фильм':' — смотреть аниме онлайн'):' — описание аниме')+' | AnimeWoz';
 const summary=t.summary.replace(/\s+/g,' ').trim();
 const desc=[t.name,t.english].filter(Boolean).join(' / ')+' — '+(summary.length>130?summary.slice(0,128).replace(/\s+\S*$/,'')+'…':summary);
 const related=titles.filter(a=>a!==t).map(a=>[a,a.genres.filter(g=>t.genres.includes(g)).length*10+Number(t.format===a.format)+Number(t.name.split(' ')[0]===a.name.split(' ')[0])*20]).sort((a,b)=>b[1]-a[1]).slice(0,5).map(a=>link(a[0])).join('');
 const data={'@context':'https://schema.org','@type':t.format==='Фильм'?'Movie':'TVSeries',name:t.name,alternateName:t.english||undefined,url:url(t),description:summary,image:art,genre:t.genres};
 const page=`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${url(t)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url(t)}"><meta property="og:site_name" content="AnimeWoz"><meta property="og:type" content="website">${art?'<meta property="og:image" content="'+esc(art)+'">':''}
<script type="application/ld+json">${json(data)}</script><style>${css}</style></head>
<body><nav><a href="${base}">Anime<em>Woz</em></a><a href="${base}#catalog">← Каталог аниме</a></nav>
<main><article><div>${art?'<img alt="Постер «'+esc(t.name)+'»" src="'+esc(art)+'" onerror="this.hidden=true">':''}</div>
<div><em>${esc([t.format,t.year,...t.genres].filter(Boolean).join(' · '))}</em><h1>${esc(t.name)}</h1>${t.english?'<p lang="en">'+esc(t.english)+'</p>':''}
${seasons.length?'<a class="play" href="'+player+'">▶ Смотреть на AnimeWoz</a>':'<a class="play" href="'+base+'#info='+t.id+'">Где посмотреть</a>'}
<h2>О чём аниме</h2><p>${esc(summary)}</p>
${t.guide?'<h2>Перед просмотром</h2><p>'+esc(t.guide)+'</p>':''}
${seasons.length>1?'<h2>Сезоны и выпуски</h2><div class="links">'+seasons.map((s,i)=>'<a href="'+player+'&amp;season='+i+'">'+esc(s.name)+'</a>').join('')+'</div>':''}</div></article>
<h2>Похожее аниме</h2><div class="links">${related}</div></main>
<footer><a href="${base}#anime-index">Все аниме по алфавиту</a><a href="https://t.me/AnimeWoz">Telegram · @AnimeWoz</a></footer></body></html>`;
 const dir=path.join(out,'anime',t.id);
 fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,'index.html'),page);
 map.push(url(t));
}
const index='<section class="shell" id="anime-index" aria-labelledby="index-name"><h2 id="index-name">Все аниме по алфавиту · '+titles.length+'</h2><div class="alphabet-grid" tabindex="0" role="region" aria-label="Аниме по алфавиту">'+titles.sort((a,b)=>a.name.localeCompare(b.name,'ru')).map(t=>'<div style="break-inside:avoid;padding:5px 0">'+link(t)+'</div>').join('')+'</div></section>';
if(!html.includes('<!--anime-index-->'))throw Error('Missing index slot');
fs.writeFileSync(home,html.replace('art/haikyu.webp',images.haikyu||'art/haikyu.webp').replace('art/bg-hero.webp',images['bg-hero']).replace('src="app.js"','src="app.js?v='+jsHash+'"').replace('href="site.css"','href="site.css?v='+cssHash+'"').replace('<!--anime-index-->',()=>index));
fs.writeFileSync(path.join(out,'sitemap.xml'),'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+map.map(u=>'<url><loc>'+esc(u)+'</loc></url>').join('\n')+'\n</urlset>\n');
// Plain-text alternative for Search Console, generated from the same canonical URLs.
fs.writeFileSync(path.join(out,'sitemap.txt'),map.join('\n')+'\n');
const homeText=fs.readFileSync(home,'utf8');
if (!homeText.includes('app.js?v=') || !homeText.includes('site.css?v=') ||
    map.length!==titles.length+1 || new Set(map).size!==map.length ||
    !titles.every(t=>homeText.includes(url(t)))) throw Error('Incomplete release');
console.log('Generated',map.length,'URLs');
