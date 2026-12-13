// Exercise the landscaping on a known grade, independent of the world data.
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),T=require('../game/three.min.js');
const window={};
const code=fs.readFileSync(require.resolve('../game/world-buildings/loader.js'),'utf8');
vm.runInNewContext(code.replace('  window.installWorldBuildings=', '  window.grounds=courtEdges;\n  window.installWorldBuildings='),{window});
let tested=0,plants=0,fences=0;
const regions='alaska yosemite canyon yellowstone swiss surry acadia dixville moosehead winnipesaukee crater labrador lofoten'.split(' ');
for(const region of regions){
  const elevation=(x,z)=>120+.066*x-.134*z;
  function sample(wet,parts={}){
    return window.grounds(T,new T.Scene(),{region,elevation,habitat:{wet:()=>wet}},parts);
  }
  const {beds,clearance,group}=sample(false);
  assert(beds.length>0,region);
  plants+=beds.length;
  for(const [style,x,z] of beds)assert(style&&Number.isFinite(x)&&Number.isFinite(z));
  assert.equal(clearance(50000,50000),-Infinity);
  for(const empty of [sample(true),sample(false,{roof:{clearance:()=>Infinity}})]){
    assert.equal(empty.beds.length,0);
    assert.equal(empty.group.children.length,0);
  }
  const rails=['moosehead','crater','yellowstone','swiss'].includes(region);
  assert.equal(group.children.length,rails?1:0,region);
  if(!rails)continue;
  fences++;
  group.updateMatrixWorld(true);
  const mesh=group.children[0],matrix=new T.Matrix4(),at=new T.Vector3();
  assert(mesh.isInstancedMesh&&mesh.count&&mesh.material.isMeshStandardMaterial);
  for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,matrix);
    assert(matrix.elements.every(Number.isFinite));
    at.setFromMatrixPosition(matrix);
    const ray=new T.Raycaster(at.clone().add(new T.Vector3(0,4,0)),new T.Vector3(0,-1,0));
    const hit=ray.intersectObject(mesh)[0];
    const margin=clearance(at.x,at.z)-hit.point.y;
    // A ray between pickets hits the lower horizontal rail. The continuous
    // collision envelope follows the adjacent picket tops.
    const betweenPickets=region==='moosehead'&&Math.hypot(...matrix.elements.slice(0,3))>1.5;
    assert(margin>=0&&margin<=(betweenPickets?.16:.045),region+' element '+i);
    tested++;
  }
}
console.log('Verified '+plants+' planting locations on synthetic slopes in '+regions.length+' worlds, '+tested+' fence elements in '+fences+' worlds and wet and occupied exclusions.');

// Use the measured shelf and the actual stairs over a deliberately low base
// elevation. Only the texture downloads and GPU setup are stubbed here.
async function checkShelf(){
  const graphics={...T,TextureLoader:class{
    load(){return new T.Texture();}
    async loadAsync(){return this.load();}
  }};
  const read=name=>fs.readFileSync(require.resolve('../game/'+name),'utf8');
  const context=vm.createContext({window,fetch:async name=>({ok:true,json:()=>JSON.parse(read(name))})});
  for(const file of ['visitor-sites-data','mendenhall','visitor-sites']){
    vm.runInContext(read('world-buildings/'+file+'.js'),context);
  }
  const scene=new T.Scene();
  const world={region:'alaska',elevation:()=>-1,habitat:{wet:(x,z,y)=>y<0}};
  const visitor=await window.installVisitorBuildings(graphics,scene,world);
  const grounds=window.grounds(T,scene,world,{visitor});
  const clearance=(x,z)=>Math.max(visitor.clearance(x,z),grounds.clearance(x,z));
  world.buildings={parts:{visitor,grounds},clearance};
  assert(visitor.onTrail(-4.24,1745.79)&&visitor.onTrail(12.56,1748.71));
  window.aerieCanopyProfile=()=>({});
  window.getCanopyWind=()=>({flowGLSL:'',uniforms:{}});
  vm.runInContext(read('approach-canopy.js').replace('  function tile(i,j){','  return gardens;\n  function tile(i,j){'),context);
  for(const touch of [false,true]){
    const roots=window.makeApproachCanopy(T,{capabilities:{getMaxAnisotropy:()=>1}},scene,world,
      {approachGround:{value:null}},null,null,touch);
    const placed=Array.from(roots.values()).flat();
    assert(placed.length>50);
    for(const {x,y,z} of placed){
      assert(!visitor.onTrail(x,z));
      assert(Math.abs(y+.18-visitor.groundLevel(x,z))<1e-5);
      assert(clearance(x,z)<=y+.31);
    }
    console.log('Verified '+placed.length+' Mendenhall roots off mapped trails on the measured shelf ('+(touch?'touch':'desktop')+').');
  }
}
checkShelf().catch(error=>{console.error(error);process.exitCode=1;});

// Isolate the extra beds from existing lodge plantings. A synthetic
// inclined plane makes incorrect root height and bad tangents observable.
function checkMargins(){
  const window={aerieCanopyProfile:()=>({}),getCanopyWind:()=>({flowGLSL:'',uniforms:{}})};
  const source=fs.readFileSync(require.resolve('../game/approach-canopy.js'),'utf8');
  vm.runInNewContext(source.replace('  function tile(i,j){','  return gardens;\n  function tile(i,j){'),{window});
  const elevation=(x,z)=>120+.04*x-.03*z;
  const inn={point:(u,h,v)=>new T.Vector3(48-v,h,71+u)};
  const renderer={capabilities:{getMaxAnisotropy:()=>1}};
  let count=0;
  for(const region of regions)for(const touch of [true,false]){
    function plant(block){
      const floor=block==='slope'?(x,z)=>120+2*x:elevation;
      const parts={grounds:{floor,beds:[]},inn,visitor:{onTrail:()=>block==='trail'}};
      const buildings={parts,clearance:()=>block==='wall'?Infinity:-Infinity};
      const world={region,buildings,elevation:floor,habitat:{wet:()=>block==='marsh'},
        waterLevel:block==='lake'?10000:-10000,openRoadAt:()=>block==='road',
        clearance:()=>block==='structure'?Infinity:-Infinity};
      const roots=window.makeApproachCanopy(T,renderer,new T.Scene(),world,
        {approachGround:{value:null}},null,null,touch);
      return Array.from(roots.values()).flat();
    }
    const placed=plant();
    if(region==='dixville'){assert.equal(placed.length,0);continue;}
    assert(placed.length>5&&placed.length<500,region+' '+placed.length);
    assert.deepEqual(placed,plant());
    for(const {x,y,z,r,gradeX,gradeZ} of placed){
      assert(Math.abs(y+(region==='alaska'?.18:.06)-elevation(x,z))<1e-6);
      assert(Math.abs(gradeX-.04)<1e-6&&Math.abs(gradeZ+.03)<1e-6);
      if(region==='yellowstone'){
        const u=z-71,v=48-x;
        assert(Math.abs(u)>1.2+.76*r&&Math.hypot(u/24,(v+26)/17)<1);
      }
    }
    for(const block of ['lake','marsh','trail','wall','structure','road','slope']){
      if(region==='yellowstone'&&block==='road')continue; // uses the rotated kerb above
      assert.equal(plant(block).length,0,region+' '+block);
    }
    count++;
  }
  assert.equal(count,24);
  console.log('Checked garden roots, grades, clearances and deterministic placement on both tiers.');
}
checkMargins();
