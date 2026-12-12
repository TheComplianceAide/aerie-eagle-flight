// Exercise the same masonry and clearance function with a sloping surface.
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const THREE=require('../game/three.min.js');
const src=fs.readFileSync(require.resolve('../game/atlas-worlds.js'),'utf8');
const start=src.indexOf('function phippenHut()');
const end=src.indexOf('const hut=region===',start);
assert(start>0&&end>start);
function build(){
  const scene=new THREE.Scene();
  const model=vm.runInNewContext(src.slice(start,end)+'\nphippenHut()',{
    THREE,scene,elevation:(x,z)=>544+.13*(z-7405.1)-.04*(x-1079.7)
  });
  assert.equal(scene.children.length,1);
  const mesh=scene.children[0];
  assert(mesh.userData.terrainCaster&&mesh.userData.builtScenery);
  return {mesh,model};
}
const {mesh,model}=build();
assert.deepEqual(mesh.geometry.attributes.position.array,build().mesh.geometry.attributes.position.array);
assert.equal(model.contains(1060,7405),false);
const angle=-.398,c=Math.cos(angle),s=Math.sin(angle);
function probe(u,v,solid){
  const x=1079.7+c*u-s*v,z=7405.1+s*u+c*v;
  assert(model.contains(x,z));
  const cast=new THREE.Raycaster(new THREE.Vector3(x,552,z),new THREE.Vector3(0,-1,0));
  const hit=cast.intersectObject(mesh)[0];
  const ceiling=model.clearance(x,z);
  assert.equal(Boolean(hit),solid);
  if(!solid)assert.equal(ceiling,-Infinity);
  else assert(ceiling>=hit.point.y-.001&&ceiling<hit.point.y+.1);
}
probe(0,0,false);
probe(1.97,0,false);
for(const [u,v] of [[-1.97,0],[0,-2.48],[0,2.48],[0,-1.94],[1.97,-1.72]])probe(u,v,true);
console.log('PASS Mount Major shelter, open center, east door, masonry and bench');
