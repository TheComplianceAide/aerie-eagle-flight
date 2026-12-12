// The two new scenery paths share real terrain, building and canopy data.
const test=require('node:test'),assert=require('node:assert/strict');
const T=require('../game/three.min.js');
global.window=global;
require('../game/stand-depth.js');
const stableCover={landAt:(x,z)=>x<17?8:x<30?5:1};
global.aerieCanopyProfile=()=>stableCover;
const survey={heightAt:()=>19,closureAt:()=>.92};
test('forest infill respects mapped openings, roads, roofs, ice and native crowns',()=>{
  const world={region:'swiss',height:()=>4,habitat:{wet:(x,z)=>z<15},glacierDistance:(x,z)=>z>95?1:-1,
    openRoadAt:(x,z)=>x>64&&x<82,buildings:{clearance:(x,z)=>z>36&&z<49?18:-Infinity}};
  function populate(){
    const positions=[];addStandInterior(world,survey,0,0,128,false,[53,4,64,0],(...tree)=>positions.push(tree));
    return positions;
  }
  const points=populate();assert.ok(points.length>12);assert.deepEqual(points,populate());
  for(const [x,y,z,h,w] of points){
    assert.ok(x>=30&&z>=15&&z<=95&&!(x>64&&x<82)&&!(z>36&&z<49));
    assert.ok(Math.hypot(x-53,z-64)>=Math.max(3.4,Math.min(11,w*.53)));
    assert.equal(y,4);assert.ok(h>10&&h<26);
  }
});
test('cast shade follows the sun and roofing while shoreline coordinates stay on the terrain',()=>{
  const sun=new T.Vector3(1,.30,0).normalize(),world={height:()=>0,sunDirection:sun,waterLevel:0,region:'swiss',
    buildings:{clearance:(x,z)=>x>55&&x<85?30:-Infinity},habitat:{wet:()=>false}};
  const canvas=new EventTarget(),host={image:{width:1024}},controls={
    standFieldBounds:{value:new T.Vector4()},standFieldUV:{value:new T.Vector4()},approachGround:{value:host}};
  let copy=0,data,unit=33985;
  const renderer={domElement:canvas,getContext:()=>({TEXTURE0:33984}),
    state:{activeTexture:value=>{unit=value;}},copyTextureToTexture(pos,src,dst){
    assert.equal(unit,33984,'atlas uploads must target unit zero even after a depth pass');
    unit=33985;
    assert.equal(dst,host);assert.ok(pos.x>=512&&pos.y>=512);copy++;data=src.image.data.slice();}};
  const light=makeStandLightField(T,renderer,world,controls,null,null,false);
  const eye={x:100,z:0};light.update(eye);
  function at(x,z,channel){const b=controls.standFieldBounds.value,n=480;
    const u=Math.floor((x-b.x)*b.z*n),v=Math.floor((z-b.y)*b.z*n);return data[(v*n+u)*4+channel];}
  assert.ok(at(39,0,0)>200);assert.ok(at(120,0,0)<20);
  assert.ok(at(0,0,2)>128&&at(40,0,2)<128);
  light.update(eye);assert.equal(copy,1);
  sun.set(-1,.3,0).normalize();light.update(eye);
  assert.ok(at(39,0,0)<20&&at(115,0,0)>200);
  canvas.dispatchEvent(new Event('webglcontextrestored'));light.update(eye);assert.equal(copy,3);
  light.dispose();assert.equal(controls.standFieldBounds.value.w,0);
});
test('optional missing ground atlas allocates no shadow map',()=>{
  const controls={approachGround:{value:null},standFieldUV:{value:new T.Vector4(0,0,0,1)},standFieldBounds:{value:new T.Vector4(0,0,0,1)}};
  const light=makeStandLightField(T,null,null,controls,null,null,false);
  light.update({x:0,z:0});assert.equal(light.stats.cells,0);
  assert.equal(controls.standFieldUV.value.w,0);assert.equal(controls.standFieldBounds.value.w,0);light.dispose();
});

for(const touch of [false,true])test('a spruce shadow follows the sun across atlas refreshes on '+(touch?'touch':'desktop'),()=>{
  const sun=new T.Vector3(1,.5,0).normalize(),world={height:()=>15,sunDirection:sun,region:'labrador'};
  const width=touch?512:1024,n=touch?240:480;
  const controls={standFieldBounds:{value:new T.Vector4()},standFieldUV:{value:new T.Vector4()},
    approachGround:{value:{image:{width}}}};
  let data;
  const renderer={domElement:new EventTarget(),getContext:()=>({TEXTURE0:33984}),
    state:{activeTexture:value=>assert.equal(value,33984)},copyTextureToTexture(pos,src){
    assert.equal(src.image.width,n);assert.equal(src.image.height,n);
    for(const v of [pos.x,pos.y])assert.ok(v>width/2&&v+n<width);
    data=src.image.data.slice();
  }};
  const stands={visit:(left,top,right,bottom,add)=>add(100,15,0,20,10,4)};
  const light=makeStandLightField(T,renderer,world,controls,null,stands,touch);
  function shadow(x,channel=0){
    const b=controls.standFieldBounds.value;
    const i=Math.floor((x-b.x)*b.z*n),j=Math.floor(-b.y*b.z*n);
    return data[(j*n+i)*4+channel];
  }
  light.update({x:100,z:0});
  const sample=shadow(80),root=shadow(100,1);
  assert.ok(root>100+Math.max(shadow(80,1),shadow(120,1)));
  assert.ok(sample>125&&shadow(120)===0&&shadow(40)===0);
  light.update({x:210,z:190});
  assert.equal(shadow(80),sample);
  sun.x*=-1;light.update({x:210,z:190});
  assert.ok(shadow(80)===0&&shadow(120)>125);
  assert.equal(shadow(100,1),root);
  light.dispose();
});

for(const touch of [false,true])test('short spruce follow the survey outside reserved plots on '+(touch?'touch':'desktop'),()=>{
  const edge=(x,z)=>x>70&&x<117&&z>42&&z<158;
  const patch={region:'labrador',height:()=>76,waterLevel:61};
  const short={heightAt:()=>7,closureAt:()=>.83};
  function sample(blocksInfillTree){
    const points=[];
    addStandInterior({...patch,blocksInfillTree},short,0,0,192,touch,[],
      (x,y,z,h,w,needle)=>points.push({x,y,z,h,w,needle}));
    return points;
  }
  assert.ok(sample().some(p=>edge(p.x,p.z)));
  const stand=sample(edge);
  assert.deepEqual(stand,sample(edge));
  assert.ok(stand.every(p=>!edge(p.x,p.z)&&p.y===76&&p.h>=.62*7&&p.h<=1.12*7));
  assert.ok(stand.some(p=>p.h<.72*7)&&stand.some(p=>p.h>7));
  // A dense 7 m return can still represent mature black spruce.
  const perHectare=stand.length*10000/(162*192-47*116);
  assert.ok(perHectare>(touch?75:170),perHectare);
});

for(const touch of [false,true])test('boreal gaps survive infill at flight scale on '+(touch?'touch':'desktop'),()=>{
  // A constant survey return isolates the placement model. Compare equally
  // sized groups of plots, so a single empty corner cannot pass this check.
  const plots=new Array(64).fill(0);
  const world={region:'labrador',height:()=>76,waterLevel:61};
  const short={heightAt:()=>7,closureAt:()=>.83};
  addStandInterior(world,short,320,0,320,touch,[],(x,y,z)=>{
    assert.ok(x>=320&&x<640&&z>=0&&z<320);
    plots[Math.floor((x-320)/40)+8*Math.floor(z/40)]++;
  });
  plots.sort((a,b)=>a-b);
  const stems=list=>list.reduce((a,b)=>a+b,0);
  assert.ok(stems(plots.slice(0,8))<.60*stems(plots.slice(-8)));
  assert.ok(plots[32]>=(touch?14:36));
});
