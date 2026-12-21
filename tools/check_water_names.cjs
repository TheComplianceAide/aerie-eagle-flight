// Regional files extend the shared lake shader after water-surface.js. GLSL
// rejects the whole program when two of them declare one name in main(), and
// the lake then renders black. Compare every name the shared optics introduce.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const game=path.join(__dirname,'../game'),read=f=>fs.readFileSync(path.join(game,f),'utf8');
const declared=text=>new Set([...text.matchAll(/\b(?:float|vec[234]|int|bool)\s+([A-Za-z_]\w*)\s*=/g)].map(m=>m[1]));
test('Shared water optics do not redeclare a name from a regional water shader',()=>{
  const water=read('water-surface.js');
  const optics=water.slice(water.indexOf('const optics=['),water.indexOf('for(const [from,to] of optics)'));
  assert.ok(optics.length>500,'The shared optics moved. Update this check.');
  const base=read('atlas-worlds.js');
  const own=[...declared(optics)].filter(name=>!declared(base).has(name)&&name.startsWith('facet'));
  assert.ok(own.length>=4);
  for(const name of declared(optics))assert.ok(name.startsWith('facet')||declared(base).has(name),name+' needs the facet prefix');
  for(const file of ['crater-weather.js','wind-water.js','moving-weather.js','sky-optics.js','shore-contact.js','acadia-coast.js','acadia-night.js']){
    const names=declared(read(file));
    for(const name of own)assert.ok(!names.has(name),`${file} also declares ${name}`);
  }
});
