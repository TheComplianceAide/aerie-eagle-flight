// Check real material assembly and water heights without opening a browser.
// Moving flight captures compile the shaders and check rendered output.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const T=require('../game/three.min.js');
const source=name=>fs.readFileSync(path.join(__dirname,'../game',name),'utf8');
function environment(touch){
  const window={matchMedia:()=>({matches:touch})};
  const context=vm.createContext({window});
  for(const name of ['water-surface.js','yellowstone-water.js','wind-water.js'])
    vm.runInContext(source(name),context,{filename:name});
  window.attachLocalWaterReflection=()=>{};
  return window;
}
function checkBankReturn(w,scene,world,m){
  const inputs=Object.keys(m.uniforms).filter(k=>m.uniforms[k].value?.isTexture);
  w.aerieGustGLSL='';
  w.getCanopyWind=()=>({uniforms:{},flowGLSL:'',update(){}});
  world.windField={origin:{x:0,z:0},direction:{x:1,z:0},frontGain:1,phase:0,advection:1};
  w.addReadableWindWater(T,scene,world);
  assert.equal(m.fragmentShader.match(/vec3 riverReturn\(/g)?.length,1);
  assert.equal(m.fragmentShader.match(/=riverReturn\(/g)?.length,1);
  assert.deepEqual(Object.keys(m.uniforms).filter(k=>m.uniforms[k].value?.isTexture),inputs);
}
function folds(shader){
  assert.equal(shader.match(/vec3 riverFolds\(/g)?.length,1);
  const group=shader.slice(shader.indexOf('vec3 riverFolds('),shader.indexOf('vec4 cobbleWake('));
  assert.match(group,/dFdx\(trace\),dy=dFdy\(trace\)/);
  assert.match(group,/mix\(cos\(first\),cos\(next\),blend\)/);
  assert.doesNotMatch(group,/gl_FragCoord|sampler|discard/);
}
test('Merced current bends with the channel without moving the mapped bed',()=>{
  const w=environment(true),scene=new T.Scene();
  const mock={...T,TextureLoader:class{load(){return new T.Texture()}}};
  w.aerieChannels=[[12,[[0,0],[35,0],[53,18],[76,22]]]];
  const floor=(x,z)=>7-.01*x;
  const world={region:'yosemite',habitat:{surface:floor},height:floor,skyTexture:new T.Texture(),
    sunDirection:new T.Vector3(0,1,0),update(){}};
  w.addFlightWater(mock,scene,world);
  const river=scene.getObjectByName('Mapped stream channels');
  const m=river.material;
  folds(m.fragmentShader);
  assert.match(m.fragmentShader,/riverFolds\(reach,parcel,parcel2,blend/);
  assert.match(m.fragmentShader,/riverLace\(reach,parcel2,px/);
  checkBankReturn(w,scene,world,m);
  const before=world.clearance(15,0);
  assert.ok(before>floor(15,0));
  assert.equal(world.clearance(15,50),floor(15,50));
  world.update(.01,13,{});
  assert.equal(m.uniforms.t.value,13);
  assert.equal(world.clearance(15,0),before);
});
for(const touch of [false,true])test('Firehole flow and separate thermal pools, touch '+touch,()=>{
  const w=environment(touch),scene=new T.Scene();
  const meta=JSON.parse(source('yellowstone-data/terrain.json'));
  const water=w.makeYellowstoneWater(T,scene,meta,()=>0,new T.Vector3(0,1,0),new T.Color(),new T.Texture(),new T.Texture());
  const m=scene.children.find(o=>o.userData.fireholeSurface).material;
  folds(m.fragmentShader);
  assert.equal(m.fragmentShader.includes('uniform sampler2D sceneReflection'),!touch);
  assert.match(m.fragmentShader,/if\(stream>\.5\)\{\s*vec2 parcel=coord-/);
  assert.ok(m.fragmentShader.includes('riverLace(coord,q,'));
  checkBankReturn(w,scene,{region:'yellowstone',update(){}},m);
  const levels=water.pools.map(q=>q.level);
  assert.ok(levels.length>=6&&levels.every(Number.isFinite));
  water.update(19);
  assert.equal(m.uniforms.time.value,19);
  assert.deepEqual(water.pools.map(q=>q.level),levels);
});
test('Colorado reflects the mapped bank with a single terrain trace and no extra foam',()=>{
  const s=source('canyon.js');
  assert.equal(s.match(/=canyonReflection\(/g)?.length,1);
  assert.match(s,/riverFolds\(here,p0,p1,weight,clock,/);
  assert.match(s,/textureLod\(terrainField,hitUv,0\.\)\.b/);
  assert.match(s,/openChannel=wet\*/);
  assert.doesNotMatch(s,/riverLace\(/);
});

for(const firehole of [false,true])test((firehole?'Firehole':'Merced')+' bank stones follow the rendered triangle diagonal',()=>{
  const w=environment(true);
  // The fourth corner rises above the plane of the other three.
  // Reversing sides must still select the same physical triangles.
  const points=[0,7,0,0,7.3,4, 16,7.16,0,16,8.26,4];
  const scene=new T.Scene(),sun=new T.Vector3(0,1,0);
  const beds=w.makeRiverStones(T,scene,sun,firehole);
  beds.span(points,0,6,1,28);
  beds.span(points,3,9,-1,41);
  beds.build();
  assert.ok(scene.children.length>0);
  let stones=0;
  for(const mesh of scene.children){
    assert.ok(mesh.isInstancedMesh&&mesh.layers.isEnabled(1));
    for(let i=0;i<mesh.count;i++){
      const matrix=new T.Matrix4(),scale=new T.Vector3();
      mesh.getMatrixAt(i,matrix);scale.setFromMatrixScale(matrix);
      const [x,y,z]=matrix.elements.slice(12,15);
      const u=x/16,v=z/4;
      assert.ok(u>=0&&u<=1&&v>=0&&v<=1);
      const diagonal=firehole?Math.max(0,u+v-1):Math.min(u,v);
      const level=7+.16*u+.30*v+.80*diagonal;
      assert.ok(Math.abs(level-(y+.046*scale.x))<1e-5);
      assert.ok(scale.y>0&&scale.y<=.311);
      stones++;
    }
  }
  assert.ok(stones>=20);
  const gap=new T.Scene(),broken=w.makeRiverStones(T,gap,sun,firehole);
  broken.span([0,7,0,0,7,4,70,7,0,70,7,4],0,6,1,28);
  broken.span([0,7,0,0,7,4,16,15,0,16,15,4],0,6,1,41);
  broken.build();
  assert.equal(gap.children.length,0);
});
