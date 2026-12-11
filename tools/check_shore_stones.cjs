// Exercise the real scanned rock meshes on a repeatable sloping beach.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),three=require('../game/three.min.js');
global.window=global;
global.fetch=async file=>new Response(fs.readFileSync(path.join(__dirname,'../game',file)));
require('../game/terrain-forms.js');
require('../game/wind-water.js');
const T={...three,TextureLoader:class{async loadAsync(){return new three.Texture();}}};

test('bank remains aligned with the scanned stone tops after a tile unload',async()=>{
  const scene=new T.Scene(),eye=new T.Vector2();
  const height=(x,z)=>.09*x+.35*Math.sin(z*.1);
  const world={region:'lofoten',height,waterLevel:0,sunDirection:new T.Vector3(.4,.8,.4),
    openRoadAt:(x,z)=>Math.abs(z)<8,blocksLooseStone:(x,z)=>z>100,
    buildings:{clearance:(x,z)=>z>42&&z<60?8:-Infinity}};
  const forms=await makeFlightLandforms(T,world,scene,()=>[0,0,0,0],()=>-Infinity,eye,[.5,.5,.5],[.3,.4,.2]);
  forms.rebuild(0,0);
  const first=forms.stones.slice();
  assert.ok(first.length>40);
  assert.equal(first.length,forms.stats.bank);
  const ray=new T.Raycaster(),down=new T.Vector3(0,-1,0);
  const meshes=scene.children[0].children.filter(o=>o.count>0);
  for(const rock of first){
    const {x,z}=rock;
    assert.ok(rock.bank&&Math.abs(z)>=8&&z<=100&&!(z>42&&z<60));
    assert.ok(height(x,z)>-.34&&height(x,z)<1.36);
    if(Math.abs(z)>70)continue;
    ray.set(new T.Vector3(x,10,z),down);
    const top=ray.intersectObjects(meshes,false)[0];
    assert.ok(top,'missing scanned surface');
    assert.ok(Math.abs(top.point.y-forms.clearance(x,z))<.002);
  }
  eye.set(960,960);forms.rebuild(20,20);
  assert.equal(forms.stones.length,0);
  assert.equal(forms.clearance(first[0].x,first[0].z),-Infinity);
  eye.set(0,0);forms.rebuild(0,0);
  assert.deepEqual(forms.stones,first);
  forms.dispose();assert.equal(scene.children.length,0);
});

test('the water response travels with rocks, preserves bank survey channels and clears on departure',()=>{
  const scene=new T.Scene(),pixels=new Uint8Array(16*16*4).fill(255);
  const field=new T.DataTexture(pixels,16,16,T.RGBAFormat);
  const origin=new T.Vector2(-8,-8);
  const m=new T.ShaderMaterial({uniforms:{localBank:{value:field},bankSpan:{value:16},bankOrigin:{value:origin},shoreField:{value:null}}});
  const mesh=new T.Mesh(new T.PlaneGeometry(10,10),m);
  mesh.isWater=true;scene.add(mesh);
  global.getCanopyWind=()=>({uniforms:{},flowGLSL:'',update(){}});
  const terrain={stats:{revision:1},stones:[{bank:true,x:.5,z:.5,width:2,depth:2}]};
  const world={region:'lofoten',windField:{origin:{x:0,z:0},direction:{x:1,z:0}},flightTerrain:terrain,update(){}};
  addReadableWindWater(T,scene,world);
  world.update(0,0,{});
  const at=(i,j)=>pixels[(j*16+i)*4+3];
  assert.equal(at(8,8),0);
  const version=field.version;
  world.update(0,1,{});assert.equal(field.version,version);
  origin.x+=4;world.update(0,2,{});
  assert.equal(at(4,8),0);assert.equal(at(8,8),255);
  assert.ok(pixels.every((v,i)=>i%4===3||v===255));
  terrain.stats.revision++;terrain.stones=[];world.update(0,3,{});
  assert.ok(pixels.every(x=>x===255));
  m.dispose();mesh.geometry.dispose();field.dispose();
});
