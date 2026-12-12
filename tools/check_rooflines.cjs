// Match the mesh and the clearance reported for every fitted member, including
// sloping returns. Use a deliberately rotated, indexed roof in a nested group.
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),T=require('../game/three.min.js');
const window={};
const code=fs.readFileSync(require.resolve('../game/world-buildings/loader.js'),'utf8');
vm.runInNewContext(code.replace('  window.installWorldBuildings=', '  window.fit=roofDetails;\n  window.installWorldBuildings='),{window});
function fixture(region,name,x,z,rise){
  const scene=new T.Scene(),group=new T.Group(),geometry=new T.BufferGeometry();
  scene.add(group);
  group.rotation.y=.59;group.position.set(x,12,z);
  geometry.setAttribute('position',new T.Float32BufferAttribute([
    -8,0,-4,8,0,-4,8,rise,0,-8,rise,0,-8,0,4,8,0,4
  ],3));
  geometry.setIndex([0,1,2,0,2,3,3,2,5,3,5,4]);
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial());
  mesh.name=name;group.add(mesh);
  mesh.visible=false;
  assert.equal(window.fit(T,scene,region).stats.members,0);
  mesh.visible=true;
  const {stats,clearance}=window.fit(T,scene,region);
  const fitted=scene.children[1];
  assert(fitted.userData.structureCaster);
  assert.equal(scene.children.length,2);
  assert.equal(clearance(x+50,z+2),-Infinity);
  const p=fitted.geometry.attributes.position;
  assert.equal(p.count,24*stats.members);
  for(let i=0;i<p.count;i+=24){
    const point=j=>new T.Vector3().fromBufferAttribute(p,i+j);
    // Top quad vertices are 4,5,6,7. Check both ends on a slope.
    const a=point(4).lerp(point(5),.5),b=point(6).lerp(point(7),.5);
    for(const f of [.2,.75]){
      const q=a.clone().lerp(b,f);
      assert(clearance(q.x,q.z)>=q.y-.002,region+' member '+i/24);
    }
  }
  return stats;
}
const gable=fixture('swiss','Oeschinensee · measured hotel roofs',-855,398,2.5);
assert.equal(gable.ridges,1);
assert.equal(gable.returns,4);
assert.equal(gable.eaves,2);
assert.equal(gable.guards,2);
const shed=fixture('surry','Keene roofing',1980,4553,0);
assert.equal(shed.ridges,0);
assert.equal(shed.eaves,6);
assert.equal(shed.vents,0);
const house=fixture('lofoten','Western building detail',3023,3526,2);
assert(house.vents>0);
console.log('PASS roof clearance, common edges, vents, hidden meshes and rotations');
