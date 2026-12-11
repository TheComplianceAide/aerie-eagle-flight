// Exercise the actual canopy geometry and the terrain-aware stand attributes.
const test=require('node:test'),assert=require('node:assert/strict');
const T=require('../game/three.min.js');
global.window=global;
require('../game/woodland.js');
require('../game/stand-depth.js');
require('../game/landscape-canopy.js');
require('../game/distant-scenery.js');
global.aerieCanopyProfile=()=>({landAt:()=>1});

test('only the two central upright sections get a separate stem segment',()=>{
  const g=aerieWoodland.geometry(T);
  const {position,section,uv}=g.attributes;
  const slices=new Map();
  for(let j=0;j<position.count;j++){
    const axis=section.getX(j),k=section.getY(j),id=axis*6+k;
    slices.set(id,(slices.get(id)||0)+1);
    const row=axis===2?position.getZ(j):position.getY(j);
    assert.ok(Math.abs(uv.getY(j)-(.5-.5*row))<1e-6);
  }
  assert.equal(slices.size,18);
  for(const [id,n] of slices)assert.equal(n,id>=12?4:[2,3,8,9].includes(id)?10:8);
  for(let j=0;j<g.index.count;j+=3){
    const [a,b,c]=[0,1,2].map(i=>new T.Vector3().fromBufferAttribute(position,g.index.getX(j+i)));
    assert.ok(new T.Triangle(a,b,c).getArea()>0);
  }
  g.dispose();
});

function tree(slope,solarX,x,width=10,h=18,inspect=false){
  const scene=new T.Scene(),height=X=>120+(X-x)*slope;
  // Suppress optional infill so this test sees just the measured root.
  const world={region:'canyon',height};
  const survey={closureAt:()=>.92,heightAt:()=>18,lightAt:()=>.8,
    addInBlock(left,top,right,bottom,contains,append){
      if(x>=left&&x<right&&top===0)append(x,height(x),160,h,width,true,true,false,'spruce',true);
    }};
  const params={landscapeSun:{value:new T.Vector3(solarX,.25,0).normalize()},
    landscapeStation:{value:new T.Vector3()}};
  const canopy=makeLandscapeCanopy(T,scene,world,params,'',true,[null,null],survey);
  canopy.update({position:new T.Vector3(x,150,160)});
  const crowns=scene.getObjectByName('Photographed forest crowns');
  assert.equal(crowns.geometry.instanceCount,1);
  const horizon=crowns.geometry.attributes.standExposure.getZ(0);
  const {treeRoot,crownSize}=crowns.geometry.attributes;
  const specimen=[treeRoot.getX(0),treeRoot.getY(0),treeRoot.getZ(0),crownSize.getX(0),crownSize.getZ(0)];
  canopy.dispose();
  return inspect?specimen:horizon;
}

test('ground under the neighbouring crown changes its shadow, including across block edges',()=>{
  for(const edge of [0.1,159,319.9])for(const sign of [-1,1]){
    const down=tree(-sign*.7,sign,edge),level=tree(0,sign,edge),up=tree(sign*.7,sign,edge);
    assert.ok(down<level&&level<up);
    assert.ok(Math.abs(level-.875)<1e-5);
    assert.ok(Number.isFinite(tree(sign*.6,sign,edge,40)));
  }
});

test('infill respects river channels and lake level even when the wet mask is missing',()=>{
  const survey={heightAt:()=>19,closureAt:()=>.9},points=[];
  const world={region:'labrador',height:x=>x<50?4:10,waterLevel:4,channelWater:(x,z)=>z<60?11:null};
  addStandInterior(world,survey,0,0,160,false,[],(x,y,z)=>points.push([x,y,z]));
  assert.ok(points.length>20);
  assert.ok(points.every(([x,y,z])=>x>=50&&z>=60&&y>4));
});

test('a distant stand tapers into clearings and leaves the opening empty',()=>{
  const group=new T.Group(),survey={heightAt:(x,z)=>x===129&&z===129?0:20,closureAt:()=>1};
  const world={region:'labrador',height:()=>33};
  const result=aerieDistanceScenery.addStands(T,group,world,[0,0,258,258],survey,{},false);
  const {position,crownHeight}=group.children[0].geometry.attributes;
  let full=0,edge=0;
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),z=position.getZ(i),h=crownHeight.getX(i);
    assert.ok(x!==129||z!==129);
    if(x===86&&z===129){assert.ok(h>0&&h<10);edge++;}
    if(x===43&&z===43){assert.ok(h>15);full++;}
  }
  assert.equal(full,1);assert.equal(edge,1);
  group.children[0].geometry.dispose();result.material.dispose();
});


test('short spruce vary by root and keep the same scan when daylight changes',()=>{
  const scans=new Set();
  for(let x=2;x<300;x+=13){
    const root=tree(0,1,x,4,7,true);
    assert.deepEqual(root.slice(0,4),[x,120,160,7]);
    assert.deepEqual(root,tree(0,-1,x,4,7,true));
    scans.add(root[4]);
  }
  assert.deepEqual([...scans].sort(),[4,5,6]);
});
