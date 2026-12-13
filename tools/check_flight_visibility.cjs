// Exercise the actual scene hooks with a nested second camera. No WebGL
// context is required for the CPU visibility and buffer lifetime checks.
const assert=require('node:assert/strict');
const T=require('../game/three.min.js');
global.window=globalThis;
window.aerieCanopyProfile=()=>({});
window.getCanopyWind=()=>({flowGLSL:'',uniforms:{}});
require('../game/approach-botany.js');
require('../game/approach-canopy.js');
require('../game/unseen-draws.js');
for(const touch of [false,true]){
  const scene=new T.Scene(),world={region:'dixville',height:()=>0,update(){}};
  const renderer={capabilities:{getMaxAnisotropy:()=>8}};
  const canopy=world.approachCanopy=makeApproachCanopy(T,renderer,scene,world,
    {approachGround:{value:null}},null,null,touch);
  const camera=new T.PerspectiveCamera(60,1,.1,800);
  camera.position.y=5.7;camera.updateMatrixWorld();
  const mirror=camera.clone();mirror.rotation.y=Math.PI;
  mirror.userData.lakeReflection=true;mirror.updateMatrixWorld();
  function before(c){scene.onBeforeRender(renderer,scene,c,null);}
  function after(c){scene.onAfterRender(renderer,scene,c);}
  function tree(z,x=0){return [x,0,z,10,4,5,.25,.74];}
  canopy.branches([tree(52),tree(-60),tree(-130),tree(-20,12),tree(-100)],100);
  skipUnseenDraws(T,renderer,scene,world);
  const mesh=canopy.group.children[0],full=mesh.geometry;
  const list=g=>Array.from({length:g.instanceCount},(_,i)=>g.attributes.treeAnchor.getZ(i));
  assert.deepEqual(list(full),[52,-60,-130,-20,-100]);
  before(camera);
  const direct=mesh.geometry;
  // The fourth tree straddles the frustum edge. Keep the whole specimen.
  assert.deepEqual(list(direct),[-60,-20,-100]);
  for(const k of ['treeBody','treeAnchor','treeLight','groundGrade']){
    const a=direct.attributes[k],b=full.attributes[k],n=b.itemSize;
    for(const [to,from] of [[0,1],[1,3],[2,4]]){
      assert.deepEqual(a.array.slice(to*n,to*n+n),b.array.slice(from*n,from*n+n));
    }
  }
  before(mirror);
  assert.deepEqual(list(mesh.geometry),[52]);
  assert.deepEqual(list(direct),[-60,-20,-100]);
  after(mirror);assert.equal(mesh.geometry,direct);
  after(camera);assert.equal(mesh.geometry,full);
  before(camera);assert.equal(mesh.geometry,direct);after(camera);
  let retired=false;direct.addEventListener('dispose',()=>{retired=true;});
  canopy.branches(Array.from({length:16},(_,i)=>tree(-40-i)),100);
  assert.ok(retired);
  before(camera);assert.equal(mesh.geometry.instanceCount,16);after(camera);
  canopy.branches([tree(60)],100);
  before(camera);assert.equal(mesh.geometry.instanceCount,0);after(camera);
  assert.equal(mesh.geometry.instanceCount,1);
  canopy.dispose();
}
console.log('Approach visibility, reach, edge overlap, nested cameras, instance data and buffer reuse passed');
