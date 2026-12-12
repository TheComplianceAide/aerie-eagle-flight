// Sample the visible fitted Inn, the native fallback and the shared tree grid.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const T=require('../game/three.min.js');
const game=path.resolve(__dirname,'../game'),scripts=process.env.AERIE_INN_GAME||game;
const data=file=>fs.readFileSync(path.join(game,'yellowstone-data',file));
const meta=JSON.parse(data('terrain.json'));
const window={matchMedia:()=>({matches:true})};
const document={createElement:()=>({getContext:()=>({fillRect(){},drawImage(){}})})};
const ctx=vm.createContext({window,document});
function load(file,expose=''){
  const source=fs.readFileSync(path.join(scripts,file),'utf8');
  vm.runInContext(expose?source.replace(/}\)\(\);\s*$/,expose+'\n})();'):source,ctx,{filename:file});
}
load('yellowstone-world.js','window.elevationReader=elevationReader;window.growForest=growForest;');
load('yellowstone-features.js','window.architecture=architecture;');
load('world-buildings/inn.js');
const tiles=[...meta.tiles.map(([x,z])=>x+'_'+z),...meta.details.map(([name])=>name)];
const heights=new Map(tiles.map(key=>[key,new Uint16Array(Uint8Array.from(data(key+'.bin')).buffer)]));
const elevation=window.elevationReader(meta,heights);
const scene=new T.Scene(),texture=new T.Texture(),loader={load:()=>texture};
const native=window.architecture(T,scene,meta,elevation,loader);
const buildings=scene.getObjectByName('Yellowstone · mapped timber buildings');
scene.fog=new T.Fog(0x888888,10,1000);

// Use measured roots near the Inn only. No synthetic wet or thermal masks.
const raw=data('crowns.bin'),survey=new Int16Array(raw.buffer,raw.byteOffset,raw.length/2);
const local=[];
for(let i=0;i<survey.length;i+=4){
  const x=survey[i]/2,z=survey[i+1]/2;
  if(x>-720&&x<-440&&z>-30&&z<150)local.push(...survey.subarray(i,i+4));
}
const forest=window.growForest({...T,TextureLoader:class{load(){return texture;}}},
  scene,new Int16Array(local).buffer,elevation,new T.Vector3(0,1,0),
  {at:()=>-Infinity},()=>false,{form:()=>1},native.clearance);
assert.ok(forest.trees.length>0&&forest.structureRoots.length>0);
assert.equal(forest.trees.length+forest.structureRoots.length,local.length/4);
for(const t of forest.trees){
  assert.equal(native.clearance(t.x,t.z),-Infinity);
  assert.ok(forest.treeGrid.cells.get(forest.treeGrid.cell(t.x,t.z)).includes(t));
}
let rendered=0;
for(const o of scene.children){
  const roots=o.geometry?.attributes.root;
  if(!roots)continue;
  rendered+=roots.count;
  for(let i=0;i<roots.count;i++)assert.equal(native.clearance(roots.getX(i),roots.getZ(i)),-Infinity);
}
assert.equal(rendered,forest.trees.length);
const world={elevation,yellowstone:{structureRoots:forest.structureRoots}};
const inn=window.installOldFaithfulInn(T,scene,world);
assert.ok(inn.roofTrees>0);
scene.updateMatrixWorld(true);
const ray=new T.Raycaster(),down=new T.Vector3(0,-1,0);
const visibleTop=(x,z)=>{
  ray.set(new T.Vector3(x,800,z),down);
  // Raycaster ignores Object3D.visible. Exclude hidden members explicitly.
  const active=buildings.children.filter(o=>o.visible);
  return ray.intersectObjects(active,true)[0]?.point.y??-Infinity;
};
const clearance=(x,z)=>Math.max(native.clearance(x,z),inn.clearance(x,z));
const samples=[
  [-32,15],[-21.5,19],[25.6,19],[43.8,15], // four front gables
  [-68,15],[56,72],[0,57],                // connected wings
  [0,5.5],[0,11],[0,20],[0,38],           // dormers and main pitches
  [12.1,22.3],[-13,21.15],[0,21.15],      // chimney, flagstaff, deck
  [0,0],[0,1],[0,2.7],[0,4],[0,-5]       // porch rail, driveway and paving
].map(([u,v])=>inn.point(u,0,v));
const fallback=samples.map(({x,z})=>clearance(x,z));
const unchanged=[];
for(const [name,ring] of meta.buildings){
  if(name==='Old Faithful Inn')continue;
  const x=ring.reduce((s,p)=>s+p[0],0)/ring.length,z=ring.reduce((s,p)=>s+p[1],0)/ring.length;
  const y=clearance(x,z);
  if(Number.isFinite(y))unchanged.push([x,z,y]);
}
assert.ok(unchanged.length>=180);
for(const enabled of [true,false,true]){
  inn.setEnabled(enabled);
  assert.equal(inn.group.visible,enabled);
  for(const [x,z,y] of unchanged)assert.equal(clearance(x,z),y);
  for(const [i,{x,z}] of samples.entries()){
    const actual=clearance(x,z),visible=visibleTop(x,z);
    if(!enabled){
      assert.equal(inn.clearance(x,z),-Infinity);
      assert.equal(actual,fallback[i]);
    }else assert.ok(Number.isFinite(visible));
    if(Number.isFinite(visible))assert.ok(Math.abs(actual-visible)<.003,
      'Sample '+i+' enabled='+enabled+' clearance '+actual+' visible '+visible);
  }
}
console.log('Verified '+samples.length+' Inn surfaces, '+unchanged.length+' other building samples and '+inn.roofTrees+' masked Inn crowns.');
