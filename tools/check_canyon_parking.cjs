// The visitor site batches many painted surfaces in the same meshes.
// Verify clearance against the actual roof panels on a sloping lot.
const assert=require('node:assert/strict');
const test=require('node:test');
const T=require('../game/three.min.js');
global.window=global;
require('../game/world-buildings/visitor-sites-data.js');
require('../game/survey-parked-cars.js');
require('../game/world-buildings/canyon-entrance.js');
require('../game/world-buildings/visitor-sites.js');

test('Horseshoe Bend parking follows grade and participates in flight clearance',async t=>{
  const loader=T.TextureLoader.prototype;
  const originals=[loader.load,loader.loadAsync,window.addCanyonFeePlaza];
  t.after(()=>{[loader.load,loader.loadAsync,window.addCanyonFeePlaza]=originals;});
  loader.load=()=>new T.Texture();
  loader.loadAsync=async()=>new T.Texture();
  // Follow each actual body, including its tyres and any roof rails.
  // Measure all the vertices on the grade instead of assuming a flat roof.
  const cars=[],make=window.makeSurveyCarEmitter;
  t.after(()=>{window.makeSurveyCarEmitter=make;});
  window.makeSurveyCarEmitter=(T,face)=>{
    let samples;
    const emit=make(T,(kind,tint,points)=>{
      samples.push(...points);
      face(kind,tint,points);
    });
    return (project,...args)=>{
      samples=[];
      const size=emit(project,...args);
      cars.push({samples,center:project(0,0,size.roofH)});
      return size;
    };
  };
  window.addCanyonFeePlaza=args=>originals[2]({...args,face(key,pts,...rest){
    assert.ok(pts.flat().every(Number.isFinite));
    args.face(key,pts,...rest);
  }});
  const scene=new T.Scene();
  const land=new T.PlaneGeometry(620,652).rotateX(-Math.PI/2).translate(520,1370,146);
  scene.add(new T.Mesh(land,new T.ShaderMaterial({
    fragmentShader:'color=mix(color,haze,1.-exp(-dist*dusty));'
  })));
  const rockSurface=(x,z)=>1370+.027*x-.035*z;
  const site=await window.installVisitorBuildings(T,scene,{region:'canyon',rockSurface});
  assert.equal(cars.length,32);
  const centers=[];
  for(const {samples,center:[x,y,z]} of cars){
    const heights=samples.map(([x,y,z])=>y-rockSurface(x,z));
    const max=Math.max(...heights);
    assert.ok(max>1.4);
    assert.ok(Math.abs(max-(y-rockSurface(x,z)))<1e-5);
    assert.ok(Math.abs(Math.min(...heights))<1e-5);
    const [px,py,pz]=samples[heights.indexOf(max)].map(Math.fround);
    assert.ok(site.clearance(px,pz)>=py);
    // The centre lies on the bowed roof between the raised rails.
    assert.ok(site.clearance(x,z)>=y-.09);
    assert.ok(centers.every(([a,b])=>Math.hypot(a-x,b-z)>2.3));
    centers.push([x,z]);
  }
  // Project the independently measured roof centres into the same
  // ground coordinates as the photograph. Both rows face across the
  // slope, while the three cars at the entrance face down it.
  let road;
  scene.traverse(o=>{if(o.material?.uniforms?.vehicleShade)road=o.material.uniforms;});
  assert.ok(road);
  const {data,width,height}=road.vehicleShade.value.image;
  const shade=(u,v)=>data[Math.floor((v+24)*height/64)*width+Math.floor((u+44)*width/64)];
  const axis=road.gateAxis.value;
  for(const [x,z] of centers){
    const pos=new T.Vector2(x,z).sub(road.gateCenter.value);
    assert.ok(shade(pos.dot(axis),axis.cross(pos))>150);
  }
  for(const side of [-1,1])for(const stall of [4,9]){
    assert.ok(shade(-30+side*2.91,-14.85+stall*2.95)<15);
  }
  site.setEnabled(false);
  assert.ok(centers.every(([x,z])=>site.clearance(x,z)===-Infinity));
});
