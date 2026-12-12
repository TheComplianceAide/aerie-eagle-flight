const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const THREE=require('../game/three.min.js'),root=path.join(__dirname,'../game');
global.window=global;
global.fetch=async file=>new Response(fs.readFileSync(path.join(root,file)));
require('../game/flight-object-forms.js');
require('../game/woodland.js');
require('../game/flight-outcrops.js');
const T={...THREE,TextureLoader:class {async loadAsync(){return new THREE.Texture();}}};
global.aerieCanopyProfile=world=>({landAt:world.landAt});

test('photographed crowns have six textured depth layers along each of three axes',()=>{
  const g=aerieWoodland.geometry(T);
  const p=g.getAttribute('position'),section=g.getAttribute('section');
  // Twelve uprights each have two shaping rows. Four also have a stem.
  // The three upper cross sections also meet at the raised central leader.
  assert.equal(p.count,3*6*4+12*4+4*2+3);
  let start=0,faceStart=0;
  for(let axis=0;axis<3;axis++)for(let layer=0;layer<6;layer++){
    const coord=[2,0,1][axis];
    const segments=axis===2?1:(layer===2||layer===3)?4:3;
    const leader=axis===2&&layer>=3;
    const vertices=2*(segments+1)+(leader?1:0);
    for(let i=start;i<start+vertices;i++){
      assert.equal(section.getX(i),axis);assert.equal(section.getY(i),layer);
      assert.ok(Math.abs(p.array[i*3+coord]-((layer+.5)/3-1))<1e-6);
    }
    if(leader){
      for(const [a,b] of [[0,1],[1,3],[3,2],[2,0]]){
        assert.deepEqual([...g.index.array.subarray(faceStart,faceStart+3)],[start+a,start+b,start+4]);
        faceStart+=3;
      }
    }else for(let k=0;k<segments;k++){
      const a=start+2*k;
      const corners=new Set(g.index.array.subarray(faceStart,faceStart+6));
      assert.deepEqual(corners,new Set([a,a+1,a+2,a+3]));
      faceStart+=6;
    }
    start+=vertices;
  }
  assert.equal(start,p.count);
  assert.equal(faceStart,g.index.count);
  g.dispose();
});

test('desktop and touch crown colour and normal sheets have matching RGBA WebP grids',()=>{
  for(const [folder,size] of [['',2304],['touch',1152]]){
    for(const channel of ['colour','normals']){
      const bytes=fs.readFileSync(path.join(root,'flight-objects',folder,'woodland-'+channel+'.webp'));
      assert.equal(bytes.toString('ascii',8,16),'WEBPVP8X');
      assert.ok(bytes[20]&16,'the cutout alpha channel is present');
      assert.equal(bytes.readUIntLE(24,3)+1,size);assert.equal(bytes.readUIntLE(27,3)+1,size);
    }
  }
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
