const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const T=require('../game/three.min.js');

const game=path.join(__dirname,'../game'),data=path.join(game,'yellowstone-data');
const surface=JSON.parse(fs.readFileSync(path.join(data,'terrain.json')));
const window={matchMedia:()=>({matches:true})};
const context=vm.createContext({window});
function load(name,expose=''){
  const source=fs.readFileSync(path.join(game,name),'utf8');
  vm.runInContext(source.replace(/}\)\(\);\s*$/,expose+'\n})();'),context,{filename:name});
}

load('yellowstone-world.js','window.qaElevation=elevationReader;window.qaHabitat=mappedHabitat;');
load('water-surface.js');
load('yellowstone-water.js');
load('yellowstone-features.js','window.qaArchitecture=architecture;window.qaSteam=condensate;');
const keys=[...surface.tiles.map(([x,z])=>`${x}_${z}`),...surface.details.map(([key])=>key)];
const heights=new Map(keys.map(key=>[key,new Uint16Array(Uint8Array.from(fs.readFileSync(path.join(data,key+'.bin'))).buffer)]));
const elevation=window.qaElevation(surface,heights);
const cover=window.qaHabitat(Uint8Array.from(fs.readFileSync(path.join(data,'landfire-cover.bin'))).buffer);
assert.ok(cover.source);
assert.equal(cover.form(-9000,0),0);
assert.equal(cover.cover(0,8500),0);

const scene=new T.Scene(),texture=new T.Texture();
const rocks=window.qaArchitecture(T,scene,surface,elevation,{load:()=>texture});
scene.updateMatrixWorld(true);
const roof=scene.getObjectByName('Yellowstone · mapped timber buildings');
const ray=new T.Raycaster(),down=new T.Vector3(0,-1,0);
let samples=0;
for(const [name,footprint] of surface.buildings){
  const x=footprint.reduce((n,q)=>n+q[0],0)/footprint.length,z=footprint.reduce((n,q)=>n+q[1],0)/footprint.length;
  ray.set(new T.Vector3(x,800,z),down);
  const hit=ray.intersectObject(roof,true).find(p=>/roof/i.test(p.object.name));
  if(!hit)continue;
  assert.ok(rocks.clearance(x,z)>=hit.point.y-.002,`Flight clearance at ${name||`${x},${z}`} reaches the visible roof`);
  samples++;
}
assert.ok(samples>=180);

const water=window.makeYellowstoneWater(T,new T.Scene(),surface,elevation,new T.Vector3(0,1,0),new T.Color(),texture);
for(const p of water.pools){
  for(const [x,z] of p.ring){
    const u=p.x+(x-p.x)*.86,v=p.z+(z-p.z)*.86;
    assert.equal(water.poolAt(u,v).name,p.name);
    assert.ok(water.terrainAt(u,v)<p.level-.1,`${p.name} keeps the bottom under the water`);
  }
}
for(const q of water.reach.filter((_,i)=>i%19===0)){
  const nearest=water.nearest(q.x,q.z);
  if(!nearest||nearest.distance>.5)continue;
  assert.ok(water.terrainAt(q.x,q.z)<nearest.y-.19,'The surveyed channel stays clear at its center');
}
console.log(`Verified ${samples} visible roof samples and ${water.pools.length} modeled pool beds against the shipped surveys`);

// Sources over thermal pools must follow the surface, including when the
// carved floor is well below it. The runoff vent is a separate land source.
const steamScene=new T.Scene();
const steam=window.qaSteam(T,steamScene,elevation,surface.landmarks,new T.Vector3(0,1,0),new T.Color(),water);
const plume=id=>steamScene.getObjectByName('Yellowstone · windborne steam · '+id).material.uniforms;
for(const {name,level} of water.pools){
  const key=name==='black-sand'?'blacksand':name;
  assert.equal(plume(key).vent.value.y,level,key+' rests on the water surface');
}
const out=plume('excelsior runoff');
assert.equal(out.runoff.value,1);
assert.ok(out.density.value<plume('prismatic').density.value);
const [x,z]=surface.landmarks.runoff;
steam.update(17,{x,z},{sample(){return {windX:6,windZ:-3};}});
assert.equal(out.clock.value,17);
assert.deepEqual(out.wind.value.toArray(),[6*.58,-3*.58]);
assert.equal(steam.cycle('prismatic',17).power,0);
assert.ok(steam.cycle('faithful',10).power>.9);
console.log('Verified steam height, drifting runoff and geyser cycle');

// The photographed bed borrows the ground atlas. Changing the material
// must leave the surveyed channel and the geothermal pools in place.
{
  const channel=new T.Scene(),atlas=new T.Texture();
  const shared=window.makeYellowstoneWater(T,channel,surface,elevation,new T.Vector3(0,1,0),new T.Color(),texture,atlas);
  const drawn=channel.children.filter(o=>o.userData.fireholeSurface);
  assert.ok(drawn.length>0);
  for(const mesh of drawn)assert.equal(mesh.material.uniforms.streamBed.value,atlas);
  assert.deepEqual(shared.reach,water.reach);
  assert.deepEqual(shared.pools,water.pools);
  for(const q of shared.reach.filter((_,i)=>i%19===0))
    assert.equal(shared.terrainAt(q.x,q.z),water.terrainAt(q.x,q.z));
}
