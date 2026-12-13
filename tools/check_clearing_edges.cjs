// Exercise the normal canopy loader, instance attributes and tile cache.
// A flat synthetic site isolates roots from unrelated wild vegetation.
const assert=require('node:assert/strict');
const T=require('../game/three.min.js');
global.window=globalThis;
window.aerieCanopyProfile=()=>({landAt:()=>5,zone:()=>({developed:true})});
window.getCanopyWind=()=>({flowGLSL:'',uniforms:{}});
window.makeApproachSpecimen=()=>new T.InstancedBufferGeometry();
require('../game/approach-canopy.js');
require('../game/dixville-resort-park.js');
window.KEENE_CITY={trees:[[1979,4550,9,6],[2001,4560,8,5],[1960,4544,9,7]]};
const sites={
  dixville:[-155,-309],surry:[1980,4553],moosehead:[-227,1722],crater:[-1343,4030],
  yellowstone:[-572,22],yosemite:[4509,-1338],lofoten:[3023,3526],acadia:[-1374,-7408],
  winnipesaukee:[-12458,-3518],swiss:[-855,398],labrador:[-28,1752],alaska:[15,1752],canyon:[706,166]
};
function fixture(region,touch,block){
  const [x,z]=sites[region];
  const floor=()=>100,trees=region==='surry'||region==='dixville';
  const parts={grounds:{beds:[],floor},visitor:{onTrail:()=>block==='trail'}};
  if(region==='yellowstone')parts.inn={point:(a,h,b)=>({x:x+a,z:z+b})};
  const world={region,height:floor,elevation:floor,waterLevel:region==='surry'?130:50,
    clearance:()=>trees||block==='structure'?111:100,structureHeightAt:()=>block==='structure'?104:100,
    openRoadAt:()=>region==='dixville'||block==='road',
    buildings:{parts,clearance:()=>block==='building'?112:-Infinity},
    habitat:{surface:floor,wet:()=>block==='wet'}};
  const scene=new T.Scene();
  const canopy=makeApproachCanopy(T,{capabilities:{getMaxAnisotropy:()=>1}},scene,world,
    {approachGround:{value:null}},null,null,touch);
  function read(){
    canopy.update({x,z});
    const items=[];
    for(const mesh of canopy.group.children){
      if(!mesh.visible)continue;
      const geo=mesh.geometry;
      for(let i=0;i<geo.instanceCount;i++){
        const a=geo.getAttribute('treeAnchor'),size=geo.getAttribute('treeBody');
        const px=a.getX(i),pz=a.getZ(i);
        assert(Number.isFinite(px)&&Number.isFinite(pz)&&Math.abs(a.getY(i)-100)<.21);
        assert(size.getX(i)>0&&size.getY(i)>0);
        if(region==='yellowstone'){
          assert(Math.abs(px-x)>1.5);
          assert(Math.hypot((px-x)/24,(pz-z+26)/17)<1);
        }
        items.push([mesh.name,px,pz,size.getX(i),size.getY(i)]);
      }
    }
    assert.equal(canopy.counts.stems,0);
    assert.equal(canopy.counts.lowPlantsAndStone,items.length);
    return items;
  }
  const rows=read();
  if(!block){
    canopy.update({x:x+940,z:z+940});
    assert.equal(canopy.counts.instances,0);
    assert.deepEqual(read(),rows,region+' tile reload');
  }
  canopy.dispose();
  assert.equal(scene.children.length,0);
  return rows;
}
const result={};
for(const region of Object.keys(sites)){
  const full=fixture(region,false),small=fixture(region,true);
  assert(full.length>0&&small.length>0&&small.length<=full.length,region);
  for(const reason of ['wet','trail','structure','building']){
    assert.equal(fixture(region,false,reason).length,0,region+' '+reason);
  }
  if(!['dixville','yellowstone'].includes(region))assert.equal(fixture(region,false,'road').length,0,region);
  result[region]={desktop:full.length,touch:small.length};
}
console.log(JSON.stringify({syntheticSites:result},null,2));
