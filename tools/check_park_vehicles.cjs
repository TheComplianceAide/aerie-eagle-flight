// Exercise the emitted roofs on two different surfaces. Keep the mesh
// coordinates and the world queries independent of the parking row tables.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');
const T=require('../game/three.min.js');
const game=path.join(__dirname,'../game');

function staging(t){
  const loader=T.TextureLoader.prototype,original=[loader.load,loader.loadAsync];
  t.after(()=>{[loader.load,loader.loadAsync]=original;});
  loader.load=()=>new T.Texture();
  loader.loadAsync=async()=>new T.Texture();
  const window={},cars=[];
  const ctx=vm.createContext({window,atob,console,
    fetch:async file=>new Response(await fs.promises.readFile(path.join(game,file))),
    document:{createElement:()=>({getContext:()=>({
      scale(){},fillRect(){},beginPath(){},lineTo(){},stroke(){},arc(){},fill(){}
    })})}
  });
  const script=name=>vm.runInContext(fs.readFileSync(path.join(game,name),'utf8'),ctx);
  script('survey-parked-cars.js');
  const emitter=window.makeSurveyCarEmitter;
  window.makeSurveyCarEmitter=(T,face)=>{
    let points;
    const emit=emitter(T,(kind,color,polygon)=>{
      assert.ok(polygon.flat().every(Number.isFinite));
      if(kind==='carPaint')points.push(...polygon);
      face(kind,color,polygon);
    });
    return (project,...args)=>{
      points=[];
      const size=emit(project,...args);
      const top=points.reduce((a,b)=>a[1]>b[1]?a:b);
      cars.push({center:project(0,0,0),top,size});
      return size;
    };
  };
  return {window,cars,script};
}
test('Rockwood registers all eleven vehicles at their rendered height',async t=>{
  const {script,window,cars}=staging(t);
  for(const file of ['moosehead-rockwood-data.js','moosehead-rockwood.js','atlas-moosehead-survey.js','regional-landforms.js'])script(file);
  await window.aerieRegionalLandforms.prepare('rockwood');
  const landing=window.makeRockwoodLanding(T,new T.Scene(),()=>315,312.25);
  assert.equal(cars.length,11);
  for(const {center:[x,,z],top:[a,y,b],size} of cars){
    assert.ok(size.len>4&&size.w>.8);
    assert.ok(Math.abs(landing.supportHeight(x,z)-y)<1e-5);
    assert.ok(Math.abs(landing.supportHeight(a,b)-y)<1e-5);
  }
  assert.equal(landing.supportHeight(-296,1663),-Infinity);
});
test('Rim Village pavement, roofs and vegetation share the same coordinates',async t=>{
  const {script,window,cars}=staging(t);
  script('world-buildings/districts.js');
  await window.prepareParkSettlements('crater');
  const scene=new T.Scene(),elevation=(x,z)=>2166+.031*(x+1461)-.024*(z-3980);
  const site=await window.installParkSettlements(T,scene,{region:'crater',elevation});
  t.after(()=>site.dispose());
  assert.equal(cars.length,29);
  for(const {center:[x,,z],top:[a,y,b]} of cars){
    assert.ok(window.rimVillagePaving(x,z));
    assert.ok(Math.abs(site.clearance(a,b)-y)<1e-5);
  }
  for(const [x,z] of [[-1445.45,3990.59],[-1445.12,3994.83],[-1421.37,4019]])assert.ok(window.rimVillagePaving(x,z));
  for(const [x,z] of [[-1473.90,3985.85],[-1474.97,3985.20]])assert.equal(window.rimVillagePaving(x,z),false);
  const x=-1461-.609*4.5,z=3980+.793*4.5;
  assert.ok(Math.abs(site.clearance(x,z)-elevation(x,z)-.55)<1e-5);
  site.setEnabled(false);
  assert.ok(cars.every(({center:[x,,z]})=>site.clearance(x,z)===-Infinity));
});
