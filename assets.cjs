// Emit individual, browser-cacheable assets. The image pack stays on the build host.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');

module.exports = function buildAssets(out) {
  const file = name => path.join(__dirname, name);
  const read = name => fs.readFileSync(file(name), 'utf8');
  const write = (name, data) => fs.writeFileSync(path.join(out, name), data);
  const version = data => crypto.createHash('sha256').update(data).digest('hex').slice(0,12);
  const images = {};
  fs.mkdirSync(path.join(out, 'art'), {recursive:true});
  const local=fs.existsSync(file('covers.json'));
  if(!local) for(const id of ['bg-hero','bg-one-punch-man','haikyu']) images[id]='https://1o1dude.github.io/AnimeWoz/art/'+id+'.webp';
  for (const [id, encoded] of Object.entries(local?require('./covers.json'):{})) {
    const data = Buffer.from(encoded,'base64');
    if (!/^[a-z0-9-]+$/.test(id) || data.toString('ascii',8,12) !== 'WEBP') throw Error('Invalid image '+id);
    const name = 'art/'+id+'.webp';
    write(name,data);
    images[id] = name+'?v='+version(data);
  }
  for(const name of ['hls-1.6.13.js','hls-LICENSE.txt']) fs.copyFileSync(file(name),path.join(out,name));
  for(const name of ['aot','jjk','ghoul','demon-slayer']){
    const fileName='feature-'+name+'.webp';
    write('art/'+fileName,fs.readFileSync(file(fileName)));
  }
  const catalog = JSON.parse(read('catalog.json'));
  catalog.voiceTracks = JSON.parse(read('voices.json'));
  // Only serve the voice index for the selected release.
  const extra = JSON.parse(read('extra-voices.json'));
  fs.mkdirSync(path.join(out,'voices'),{recursive:true});
  for (const seasons of Object.values(catalog.catalogPlayback)) {
    for (const season of seasons) {
      const entries = extra[season.alias];
      if (!entries) continue;
      season.hasKodik = Object.values(entries).some(rows=>rows.some(r=>typeof r[1]==='string'));
      const tracks=[], keys=new Map(), episodes={};
      for(const [number,rows] of Object.entries(entries)) episodes[number]=rows.map(([name,id,n])=>{
        const key=JSON.stringify([name,id]);
        if(!keys.has(key)) keys.set(key,tracks.push([name,id])-1);
        return n==null ? keys.get(key) : [keys.get(key),n];
      });
      const data = JSON.stringify({tracks,episodes});
      season.voiceFile = 'voices/'+version(data)+'.json';
      write(season.voiceFile,data);
    }
  }
  for (const t of catalog.titles) if (images[t.id]) t.localCover = images[t.id];
  const js = ["'use strict';", ...Object.entries(catalog).map(([key,data])=>'const '+key+'='+JSON.stringify(data)+';'),read('app.js'),read('community.js'),read('player.js'),read('v3.js')].join('\n');
  new vm.Script(js);
  write('app.js',js);
  const css = (read('site.css')+'\n'+read('v3.css')).replace(/art\/(bg-[a-z-]+)\.webp/g,(_,id)=>images[id] || (()=>{throw Error(id)})());
  write('site.css',css);
  return {images, jsHash:version(js), cssHash:version(css)};
};
