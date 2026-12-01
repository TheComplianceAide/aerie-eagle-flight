const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const THREE=require('../game/three.min.js'),root=path.join(__dirname,'../game');
global.window=global;
global.fetch=async file=>new Response(fs.readFileSync(path.join(root,file)));
require('../game/flight-object-forms.js');
require('../game/flight-outcrops.js');
const T={...THREE,TextureLoader:class {async loadAsync(){return new THREE.Texture();}}};
global.aerieCanopyProfile=world=>({landAt:world.landAt});

test('crown meshes contain woody stems and cutout foliage at both resolutions',async()=>{
  const models=await aerieFlightForms.read(T,'forest-forms','crown');
  assert.equal(models.length,16);assert.equal(models.envelope.length,512);
  for(let k=0;k<models.length;k++){
    const g=models[k],p=g.attributes.position,uv=g.attributes.uv;
    assert.ok(g.boundingBox.max.x-g.boundingBox.min.x>1&&g.boundingBox.max.z-g.boundingBox.min.z>1);
    const surface=Array.from({length:p.count},(_,i)=>uv.getY(i));
    assert.ok(surface.some(v=>v>2/3)&&surface.some(v=>v<2/3));
    assert.ok([...g.index.array].every(i=>i<p.count));
    if(k%2===0)assert.ok(g.index.count>models[k+1].index.count*2.5);
  }
  for(const g of models)g.dispose();
});

test('scanned outcrops follow the full sloping footprint and share the flight contact surface',async()=>{
  const ground=(x,z)=>100+.85*x+.20*z;
  const world={region:'canyon',height:ground,elevation:ground,landAt:()=>6,waterLevel:-10000,
    bounds:{minX:-400,maxX:400,minZ:-400,maxZ:400}};
  const scene=new T.Scene(),api=await makeFlightOutcrops(T,scene,world,{},false);
  api.update(new T.Vector3(0,130,0),500);
  const mesh=scene.getObjectByName('Scanned cliff faces · near');assert.ok(mesh?.count>0,'exposed cliffs on a sloping plane');
  const m=new T.Matrix4(),g=mesh.geometry,span=g.boundingBox;
  const hx=Math.max(-span.min.x,span.max.x),hz=Math.max(-span.min.z,span.max.z);
  mesh.getMatrixAt(0,m);const e=m.elements;
  const rows=['groundNorth','groundMiddle','groundSouth'].map(k=>g.attributes[k]);
  for(let j=0;j<3;j++)for(let i=0;i<3;i++){
    const x=e[12]+e[0]*(i-1)*hx+e[8]*(j-1)*hz;
    const z=e[14]+e[2]*(i-1)*hx+e[10]*(j-1)*hz;
    assert.ok(Math.abs(rows[j].array[i]-ground(x,z))<.005);
  }
  const samples=[];
  for(let j=-4;j<=4;j++)for(let i=-4;i<=4;i++){
    const x=e[12]+e[0]*hx*i/5+e[8]*hz*j/5;
    const z=e[14]+e[2]*hx*i/5+e[10]*hz*j/5;
    samples.push(api.clearance(x,z)-ground(x,z));
  }
  assert.ok(Math.max(...samples)>.3,'the exposed scan participates in flight contact');
  assert.equal(api.clearance(2000,2000),-Infinity);
  api.dispose();assert.equal(scene.children.length,0);
});

test('bare-ground returns cannot put outcrops on water or managed land',async()=>{
  const world={region:'yellowstone',height:()=>10,elevation:()=>10,landAt:()=>8,blocksLooseStone:()=>true};
  const scene=new T.Scene(),api=await makeFlightOutcrops(T,scene,world,{},true);
  api.update(new T.Vector3(0,30,0),360);
  assert.equal(scene.getObjectByName('Scanned rock exposures').children.length,0);
  assert.equal(api.clearance(0,0),-Infinity);api.dispose();
});
