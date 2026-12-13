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
  const shade={map:new T.Texture(),center:new T.Vector2()};
  const forms=await makeFlightLandforms(T,world,scene,()=>[0,0,0,0],()=>-Infinity,eye,[.5,.5,.5],[.3,.4,.2],shade);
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

test('rocks follow the moving shadow field and keep moonlight separate from daylight',async()=>{
  const keys=new Set();
  for(const region of ['acadia','lofoten']){
    const scene=new T.Scene(),eye=new T.Vector2();
    const world={region,height:x=>.09*x,waterLevel:0,sunDirection:new T.Vector3(.4,.8,.4)};
    const shade={map:new T.Texture(),center:new T.Vector2()};
    const forms=await makeFlightLandforms(T,world,scene,()=>[0,0,0,0],()=>-Infinity,eye,[.5,.5,.5],[.3,.4,.2],shade);
    forms.rebuild(0,0);
    const material=scene.children[0].children.find(mesh=>mesh.count>0).material;
    keys.add(material.customProgramCacheKey());
    const shader={...T.ShaderLib.standard,uniforms:{}};
    material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.stoneShade.value,shade.map);
    assert.equal(shader.uniforms.shadeOrigin.value,shade.center);
    assert.match(shader.vertexShader,/stoneSite=vec3/);
    assert.match(shader.fragmentShader,/texture2D\(stoneShade/);
    assert.equal(shader.fragmentShader.includes('reflectedLight.indirectDiffuse+=diffuseColor.rgb'),region==='acadia');
    forms.dispose();
    shade.map.dispose();
  }
  assert.equal(keys.size,2);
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

function loadTerrain(landAt=()=>3,phone=false,wall=null){
  const window={
    aerieCanopyProfile:()=>({landAt}),
    aerieRegionalLandforms:{get:()=>wall},
    makeFlightGroundShade:()=>({update(){},dispose(){}}),
    makeFlightLandforms:()=>({time(){},rebuild(){},dispose(){},stones:[],clearance:()=>-Infinity})
  };
  const source=fs.readFileSync(path.join(__dirname,'../game/terrain-surface.js'),'utf8');
  require('node:vm').runInNewContext(source,{window,fetch:global.fetch,matchMedia:()=>({matches:phone})});
  return window.installFlightTerrain;
}

test('the shingle material shares its scan and leaves flight clearance on the surveyed triangles',async()=>{
  const installFlightTerrain=loadTerrain();
  // Mount Major already uses the pebble scan for the shore. Oeschinen
  // has a separate deposit. Both must load and dispose each map once.
  for(const region of ['winnipesaukee','swiss']){
    const scene=new T.Scene(),requests=[],released=[];
    class Loader {
      async loadAsync(url){
        assert.ok(fs.existsSync(path.join(__dirname,'../game',url)),url);
        requests.push(url);
        const texture=new T.Texture();
        texture.addEventListener('dispose',()=>released.push(url));
        return texture;
      }
    }
    const world={region,height:()=>1.5,waterLevel:0,openRoadAt:x=>x>24};
    const bank=await installFlightTerrain({...T,TextureLoader:Loader},scene,world);
    const {shoreMap,shingleMap}=bank.groundMaterial.uniforms;
    assert.equal(shingleMap.value===shoreMap.value,region==='winnipesaukee');
    assert.equal(new Set(requests).size,requests.length);
    bank.update({x:0,z:0});
    const down=new T.Raycaster(new T.Vector3(8.7,20,6.1),new T.Vector3(0,-1,0));
    const hit=down.intersectObject(bank.group,true)[0];
    assert.ok(hit&&Math.abs(hit.point.y-bank.clearance(8.7,6.1))<1e-5);
    assert.equal(bank.clearance(38,6),-Infinity);
    const clusters=()=>bank.group.children.filter(m=>m.name==='Loose shingle and scree'&&m.visible);
    const first=clusters().map(m=>Array.from(m.geometry.attributes.bed.array));
    assert.ok(first.length>0);
    for(const m of clusters()){
      const {bed,shape}=m.geometry.attributes;
      assert.equal(shape.count,bed.count);
      for(let j=0;j<bed.count;j++){
        const x=bed.getX(j),z=bed.getZ(j);
        assert.ok(x<=24,'Open road must stay clear');
        assert.ok(Math.abs(bed.getY(j)-bank.clearance(x,z))<1e-4);
      }
      m.onBeforeRender(null,null,{position:new T.Vector3(0,650,0)});
      assert.equal(m.geometry.drawRange.count,0);
      m.onBeforeRender(null,null,{position:m.geometry.boundingSphere.center});
      assert.equal(m.geometry.drawRange.count,Infinity);
    }
    bank.update({x:850,z:0});
    assert.equal(clusters().length,0);
    bank.update({x:0,z:0});
    assert.deepEqual(clusters().map(m=>Array.from(m.geometry.attributes.bed.array)),first);
    bank.dispose();
    assert.deepEqual(released.sort(),requests.sort());
    assert.equal(scene.children.length,0);
  }
});

test('a crossing survey carries relief only on exposed faces without moving roots or clearance',async()=>{
  const installFlightTerrain=loadTerrain(),scene=new T.Scene(),leafSheet=new T.Texture();
  const world={region:'swiss',height:()=>30,waterLevel:0,approachCanopy:{leafSheet}};
  const ground=await installFlightTerrain(T,scene,world);
  ground.update({x:0,z:0});
  // Split a tilted square across the two-metre grid, with its west side buried.
  const survey=new T.Group(),plane=new T.BufferGeometry(),height=x=>30+(x-9)*.5;
  survey.userData.aerieLandform=true;
  plane.setAttribute('position',new T.Float32BufferAttribute(
    [[3,3],[3,15],[15,3],[15,15]].flatMap(([x,z])=>[x,height(x),z]),3));
  plane.setIndex([0,1,2,2,1,3]);
  survey.add(new T.Mesh(plane));scene.add(survey);
  const terrain=await installFlightTerrain(T,scene,world);
  terrain.update({x:0,z:0});
  const tile=t=>t.group.getObjectByName('Ground relief 0 0');
  const original=tile(ground).geometry,mesh=tile(terrain),{index,attributes}=mesh.geometry;
  const p=attributes.position;
  assert.ok(index.count>3456&&p.count>625);
  assert.deepEqual(index.array.slice(0,3456),original.index.array);
  assert.deepEqual(p.array.slice(0,625*3),original.attributes.position.array);
  for(let i=625;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    assert.ok(x>=3&&x<=15&&z>=3&&z<=15);
    assert.ok(Math.abs(y-height(x))<1e-5&&y>=ground.clearance(x,z)-1e-5);
  }
  // Sample off the grid and both diagonals. Each exposed point needs exactly one new face.
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  for(let x=2.17;x<16;x++)for(let z=2.38;z<16;z++){
    const bed=ground.clearance(x,z);
    assert.equal(terrain.clearance(x,z),bed);
    ray.ray.origin.set(x,40,z);
    const hits=ray.intersectObject(mesh,false).filter(h=>h.faceIndex>=3456/3);
    assert.equal(hits.length,Number(x>3&&x<15&&z>3&&z<15&&height(x)>bed));
  }
  const roots=t=>t.group.children.filter(m=>m.material===t.tuftMaterial)
    .map(m=>m.geometry.attributes.foot.array).find(a=>a[0]>=0&&a[0]<48&&a[2]>=0&&a[2]<48);
  assert.ok(roots(ground)?.length);
  assert.deepEqual(roots(terrain),roots(ground));
  terrain.update({x:850,z:0});
  assert.equal(tile(terrain),undefined);
  terrain.update({x:0,z:0});
  assert.deepEqual(tile(terrain).geometry.index.array,index.array);
  assert.deepEqual(tile(terrain).geometry.attributes.position.array,p.array);
  assert.deepEqual(roots(terrain),roots(ground));
  terrain.dispose();ground.dispose();leafSheet.dispose();plane.dispose();survey.children[0].material.dispose();
});

test('ferns stay rooted when forest tiles stream and leave protected ground clear',async()=>{
  const source=fs.readFileSync(path.join(__dirname,'../game/terrain-surface.js'),'utf8');
  for(const region of ['yellowstone','labrador'])for(const touch of [false,true]){
    const window={
      aerieCanopyProfile:()=>({landAt:()=>1}),
      makeFlightGroundShade:()=>({update(){},dispose(){}}),
      makeFlightLandforms:()=>({time(){},rebuild(){},dispose(){},stones:[],clearance:()=>-Infinity})
    };
    require('node:vm').runInNewContext(source,{window,fetch:global.fetch,matchMedia:()=>({matches:touch})});
    const scene=new T.Scene(),leafSheet=new T.Texture();
    const world={
      region,height:(x,z)=>78+.04*x-.05*z,waterLevel:0,approachCanopy:{leafSheet},
      openRoadAt:x=>Math.abs(x)<3,buildings:{clearance:(x,z)=>z>25?200:-Infinity},
      channelWater:(x,z)=>z>8&&z<9?200:undefined,habitat:{wet:(x,z)=>x>40},blockVegetationAt:(x,z)=>z< -36
    };
    const terrain=await window.installFlightTerrain(T,scene,world);
    const plants=()=>terrain.group.children.filter(m=>m.material===terrain.tuftMaterial&&m.visible);
    terrain.update({x:0,z:0});
    const first=plants().map(m=>Array.from(m.geometry.attributes.foot.array));
    const seedlings=()=>plants().flatMap(m=>m.children.filter(c=>c.name==='Woodland regeneration'));
    const saplings=()=>seedlings().map(m=>Array.from(m.geometry.attributes.foot.array));
    const firstTrees=saplings();
    assert.ok(firstTrees.length>0,region);
    let retired=0;
    for(const mesh of seedlings()){
      const {geometry:g,parent}=mesh;
      g.addEventListener('dispose',()=>retired++);
      assert.equal(mesh.material,terrain.tuftMaterial);
      const {foot,grade,rootLight,position}=g.attributes;
      assert.equal(foot.count,g.instanceCount);
      assert.equal(foot.count,rootLight.count);
      assert.equal(grade.count,foot.count);
      assert.ok(position.count>24&&g.index.array.every(i=>i<position.count));
      const fern=parent.geometry.attributes.foot;
      const roots=new Set(Array.from({length:fern.count},(_,i)=>[fern.getX(i),fern.getY(i),fern.getZ(i)].join()));
      for(let i=0;i<foot.count;i++){
        const x=foot.getX(i),y=foot.getY(i),z=foot.getZ(i);
        assert.ok(roots.has([x,y,z].join()));
        assert.ok(Math.abs(terrain.clearance(x,z)-y)<.001);
        assert.ok(foot.getW(i)>0&&foot.getW(i)<=2.021&&rootLight.getZ(i)===-1);
      }
      mesh.onBeforeRender(null,null,{position:new T.Vector3(0,900,0)});
      assert.equal(g.drawRange.count,0);
      mesh.onBeforeRender(null,null,{position:g.boundingSphere.center});
      assert.equal(g.drawRange.count,Infinity);
    }
    assert.ok(first.length>0);
    for(const mesh of plants()){
      const {foot,grade}=mesh.geometry.attributes;
      for(let n=0;n<foot.count;n++){
        const x=foot.getX(n),z=foot.getZ(n);
        assert.ok(Math.abs(x)>=3&&x<=40&&z<=25&&z>=-36&&!(z>8&&z<9),JSON.stringify([x,z,foot.getY(n),mesh.name]));
        assert.ok(grade.getW(n)<0&&foot.getW(n)>0&&foot.getW(n)<1.321);
        assert.ok(Math.abs(terrain.clearance(x,z)-foot.getY(n))<.001);
      }
    }
    terrain.update({x:850,z:0});
    assert.equal(plants().length,0);
    assert.equal(retired,firstTrees.length);
    terrain.update({x:0,z:0});
    assert.deepEqual(plants().map(m=>Array.from(m.geometry.attributes.foot.array)),first);
    assert.deepEqual(saplings(),firstTrees);
    terrain.dispose();leafSheet.dispose();
  }
});

test('native grid crossings use the detailed index and exclude unrelated shadow casters',async()=>{
  const scene=new T.Scene(),ground=loadTerrain(),world={region:'crater',height:()=>30,waterLevel:0};
  function addPlane(x,y,base){
    const g=new T.PlaneGeometry(8,8,1,1);
    g.rotateX(-Math.PI/2);g.translate(x,y,16);
    const m=new T.Mesh(g);m.userData.terrainCaster=true;
    if(base)m.userData.reliefBase=true;
    scene.add(m);
    return m;
  }
  const tile=addPlane(16,31,true),roof=addPlane(30,34,false);
  const terrain=await ground(T,scene,world);
  const find=()=>terrain.group.getObjectByName('Ground relief 0 0');
  const ray=new T.Raycaster(new T.Vector3(16.31,42,16.69),new T.Vector3(0,-1,0));
  const caps=()=>ray.intersectObject(find()).filter(h=>h.faceIndex>=3456/3);
  terrain.update({x:0,z:0});
  const clearance=terrain.clearance(16.31,16.69);
  assert.ok(clearance>30&&clearance<31);
  assert.equal(caps().length,1);
  assert.ok(Math.abs(caps()[0].point.y-31)<1e-5);
  const {position,exposure}=find().geometry.attributes;
  assert.equal(position.count,exposure.count);
  assert.equal(exposure.itemSize,3);
  ray.ray.origin.x=30.31;
  assert.equal(caps().length,0);
  const indices=find().geometry.index.array;
  terrain.update({x:850,z:0});
  assert.equal(find(),undefined);
  tile.geometry.setIndex([0,2,1]); // Simplified distant draw.
  terrain.update({x:0,z:0});
  assert.deepEqual(find().geometry.index.array,indices);
  assert.equal(terrain.clearance(16.31,16.69),clearance);
  terrain.dispose();
  for(const m of [tile,roof]){m.geometry.dispose();m.material.dispose();}
});

test('ground cover follows supported terrain in all 13 profiles and respects missing map data',async()=>{
  for(const region of ['alaska','canyon','swiss','acadia','winnipesaukee','yosemite','crater',
                       'lofoten','labrador','yellowstone','dixville','moosehead','surry']){
    const scene=new T.Scene(),leafSheet=new T.Texture();
    const wall={rect:[-40,-40,40,40],edge:x=>x<0?1:0,surfacePatch:()=>null};
    // Missing cover on either side of the measured wall boundary.
    const landAt=(x,z)=>z<-12?0:z>14?7:3;
    const ground=loadTerrain(landAt,true,wall);
    const world={region,height:(x,z)=>200+.06*x-.04*z,waterLevel:0,approachCanopy:{leafSheet},
      openRoadAt:x=>Math.abs(x)<2,buildings:{clearance:x=>x>24?330:-Infinity},
      channelWater:x=>x<-23?330:undefined,glacierDistance:(x,z)=>z<-36?2:-1};
    const terrain=await ground(T,scene,world);
    terrain.update({x:0,z:0});
    // The three slope projections and the shingle wash share the existing
    // tile maps. Keep the ground pass within its seven-sampler budget.
    const {fragmentShader,uniforms}=terrain.groundMaterial;
    const maps=Array.from(fragmentShader.matchAll(/uniform\s+sampler2D\s+([^;]+);/g),
                          m=>m[1].split(',').map(name=>name.trim())).flat();
    assert.deepEqual(maps.sort(),['broadMap','litterMap','openMap','rockMap','shadowField','shingleMap','shoreMap'],region);
    assert.ok(uniforms.rockMap.value.isTexture&&uniforms.shingleMap.value.isTexture,region);
    for(const plane of ['crestUV','cutU','cutV']){
      assert.ok(fragmentShader.includes('textureGrad(rockMap,'+plane+','),region);
    }
    assert.doesNotMatch(fragmentShader,/undefined|NaN/);
    let count=0,unmapped=0;
    for(const mesh of terrain.group.children.filter(m=>m.material===terrain.tuftMaterial)){
      const {foot,rootLight,position}=mesh.geometry.attributes;
      assert.equal(rootLight.count,foot.count);
      assert.equal(rootLight.itemSize,3);
      assert.equal(position.count,24);
      assert.equal(mesh.children.length,0,'No saplings on open meadow or unclassified land');
      for(let i=0;i<foot.count;i++){
        const x=foot.getX(i),z=foot.getZ(i);
        assert.ok(x>=-23&&x<=24&&Math.abs(x)>=2&&z>=-36&&z<=14);
        const meadow=landAt(x,z)===3;
        assert.equal(rootLight.getZ(i),Number(meadow));
        if(meadow)assert.ok(foot.getW(i)<=1.091);
        if(landAt(x,z)===0){assert.ok(x<0&&region==='lofoten');unmapped++;}
        assert.ok(Math.abs(foot.getY(i)-terrain.clearance(x,z))<.001);
        assert.ok(rootLight.getX(i)>=0&&rootLight.getX(i)<=1);
        assert.ok(rootLight.getY(i)>=0&&rootLight.getY(i)<=1);
        count++;
      }
      mesh.onBeforeRender(null,null,{position:new T.Vector3(0,800,0)});
      assert.equal(mesh.geometry.drawRange.count,0);
      mesh.onBeforeRender(null,null,{position:mesh.geometry.boundingSphere.center});
      assert.equal(mesh.geometry.drawRange.count,Infinity);
    }
    assert.ok(count>0,region);
    assert.equal(unmapped>0,region==='lofoten');
    terrain.dispose();leafSheet.dispose();
    assert.equal(scene.children.length,0);
  }
});

test('the night shore borrows the sky map without changing collision or owning its lifetime',async()=>{
  const ground=loadTerrain(),scene=new T.Scene(),skyTexture=new T.Texture();
  let skyDisposals=0;
  skyTexture.addEventListener('dispose',()=>skyDisposals++);
  class Loader{async loadAsync(){return new T.Texture();}}
  const world={region:'acadia',height:(x,z)=>4+.08*x,waterLevel:1};
  let reference;
  for(const sky of [undefined,skyTexture]){
    const terrain=await ground({...T,TextureLoader:Loader},scene,{...world,skyTexture:sky});
    terrain.update({x:0,z:0});
    const mat=terrain.groundMaterial;
    assert.equal(mat.uniforms.waterline.value,1);
    assert.equal(mat.uniforms.tideSky?.value,sky);
    assert.equal(mat.fragmentShader.includes('textureLod(tideSky'),!!sky);
    assert.equal(mat.depthWrite,false);
    const heights=[0,7,23,42].map(x=>terrain.clearance(x,1.25));
    assert.ok(heights.every(Number.isFinite));
    if(reference)assert.deepEqual(heights,reference);
    reference=heights;
    terrain.dispose();
    assert.equal(skyDisposals,0);
    assert.equal(scene.children.length,0);
  }
  skyTexture.dispose();
  assert.equal(skyDisposals,1);
});

test('meadow lighting follows grass and marsh cover without spilling onto rock or woodland',async()=>{
  const scene=new T.Scene(),leafSheet=new T.Texture();
  const landAt=(x,z)=>z<0?(x<0?3:9):(x<0?1:6);
  const ground=loadTerrain(landAt,true);
  const world={region:'yosemite',height:()=>45,waterLevel:0,approachCanopy:{leafSheet}};
  const terrain=await ground(T,scene,world);
  terrain.update({x:0,z:0});
  const classes=new Set(),stands=new Set();
  const isMeadow=land=>Number(land===3||land===9);
  for(const mesh of terrain.group.children){
    const {position,exposure,foot,rootLight}=mesh.geometry.attributes;
    if(mesh.material===terrain.groundMaterial&&exposure){
      for(let i=0;i<position.count;i+=19){
        const x=position.getX(i),z=position.getZ(i);
        if(Math.min(Math.abs(x),Math.abs(z))<12)continue;
        const land=landAt(x,z);
        classes.add(land);
        assert.equal(exposure.getY(i),isMeadow(land));
      }
    }
    if(mesh.material===terrain.tuftMaterial){
      for(let i=0;i<foot.count;i++){
        const x=foot.getX(i),z=foot.getZ(i),land=landAt(x,z);
        stands.add(land);
        assert.equal(rootLight.getZ(i),isMeadow(land));
        assert.ok(Math.abs(foot.getY(i)-terrain.clearance(x,z))<.001);
      }
    }
  }
  assert.deepEqual(classes,new Set([1,3,6,9]));
  assert.deepEqual(stands,new Set([1,3,9]));
  terrain.dispose();leafSheet.dispose();
  assert.equal(scene.children.length,0);
});

test('exposed beds share light and collision heights across tile boundaries and reloads',async()=>{
  const install=loadTerrain(()=>6,true);
  for(const region of ['canyon','lofoten','acadia']){
    const scene=new T.Scene();
    const world={region,waterLevel:0,sunDirection:new T.Vector3(.83,.21,.43),
      height:(x,z)=>36+.085*x+2*Math.cos(.23*z)+1.6*Math.sin(.38*x-.15*z),
      openRoadAt:(x,z)=>z>26&&z<46,buildings:{clearance:(x,z)=>x>12&&x<26?95:-Infinity}};
    const bed=await install(T,scene,world);
    bed.update({x:1,z:8});
    const tile=x=>bed.group.getObjectByName('Ground relief '+x+' 0');
    const read=()=>tile(0).geometry.attributes;
    const first=read(),other=tile(-1).geometry.attributes;
    const colours=first.bedHorizon.array.slice(),vertices=first.position.array.slice();
    assert.equal(first.bedHorizon.normalized,true);
    assert.equal(first.bedHorizon.itemSize,2);
    assert.equal(first.bedHorizon.count,first.position.count);
    assert.ok(new Set(colours).size>20);
    for(let i=0;i<25;i++){
      const left=i*25+24,right=i*25;
      assert.equal(other.position.getY(left),first.position.getY(right));
      assert.equal(other.bedHorizon.array[2*left],colours[2*right]);
      assert.equal(other.bedHorizon.array[2*left+1],colours[2*right+1]);
    }
    const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
    for(const x of [-8.52,-2.11,-.005,.005,2.85,6.36,33.1]){
      for(const z of [1.35,7.76,10.13,19.3]){
        ray.ray.origin.set(x,100,z);
        const face=ray.intersectObject(tile(x<0?-1:0),false)[0];
        assert.ok(face&&Math.abs(face.point.y-bed.clearance(x,z))<1e-5);
      }
    }
    assert.equal(bed.clearance(1,36),-Infinity);
    assert.equal(bed.clearance(18,8),-Infinity);
    bed.update({x:49,z:8});
    assert.deepEqual(read().bedHorizon.array,colours);
    bed.update({x:902,z:8});
    assert.equal(tile(0),undefined);
    bed.update({x:-1,z:8});
    assert.deepEqual(read().position.array,vertices);
    assert.deepEqual(read().bedHorizon.array,colours);
    bed.dispose();
    assert.equal(scene.children.length,0);
  }
});

test('wide scans remain on supported slopes and never bridge a steep drop',async()=>{
  const scene=new T.Scene(),eye=new T.Vector2(),shade={map:new T.Texture(),center:new T.Vector2()};
  const height=x=>x<0?.35*x:3.2*x;
  const world={region:'lofoten',height,sunDirection:new T.Vector3(.4,.8,.4)};
  const forms=await makeFlightLandforms(T,world,scene,()=>[1,0,0,1],()=>-Infinity,eye,[.5,.5,.5],[.3,.4,.2],shade);
  const wide=scene.children[0].children.filter(m=>m.name==='ledge0'||m.name==='shelf0');
  const matrix=new T.Matrix4(),point=new T.Vector3();
  function check(){
    forms.rebuild(0,0);
    assert.equal(wide.length,2);
    for(const m of wide){
      assert.ok(m.count>0,'the supported side should retain '+m.name);
      m.geometry.computeBoundingBox();
      const size=m.geometry.boundingBox.getSize(new T.Vector3());
      for(let i=0;i<m.count;i++){
        m.getMatrixAt(i,matrix);
        for(const u of [-.41,.41])for(const v of [-.41,.41]){
          point.set(u*size.x,0,v*size.z).applyMatrix4(matrix);
          assert.ok(point.y<=height(point.x)+.125,m.name+' extends over the drop');
        }
      }
    }
    return forms.stones.slice();
  }
  const first=check();
  eye.set(960,960);forms.rebuild(20,20);
  eye.set(0,0);assert.deepEqual(check(),first);
  forms.dispose();shade.map.dispose();
});

test('dry grass below a local reservoir uses the flood boundary and excludes channels and structures',async()=>{
  for(const region of ['surry','dixville'])for(const phone of [true,false]){
    const scene=new T.Scene(),leafSheet=new T.Texture(),install=loadTerrain(()=>3,phone);
    const world={region,height:()=>147,waterLevel:152.33,approachCanopy:{leafSheet},
      blockVegetationAt:(x,z)=>x>=30,
      openRoadAt:(x,z)=>Math.abs(z)<4,
      channelWater:(x,z)=>x<-22?147.1:-Infinity,
      habitat:{wet:(x,z)=>z<-35},
      buildings:{clearance:(x,z)=>z>45?151:-Infinity}};
    const terrain=await install(T,scene,world);
    terrain.update({x:0,z:0});
    let roots=0;
    for(const mesh of terrain.group.children.filter(m=>m.material===terrain.tuftMaterial)){
      const {foot,rootLight,position}=mesh.geometry.attributes;
      assert.equal(position.count,phone?24:36);
      const camera={position:mesh.geometry.boundingSphere.center};
      for(const height of [360,1080]){
        mesh.onBeforeRender({getCurrentViewport:v=>v.set(0,0,height*16/9,height)},scene,camera);
        assert.equal(mesh.material.uniforms.tuftViewport.value.w,height);
      }
      const uv=mesh.geometry.attributes.uv;
      let head=0;
      for(let i=0;i<uv.count;i++)if(uv.getX(i)>1.5)head++;
      assert.equal(head,6,'one existing fan supplies the seed stalk');
      for(let i=0;i<foot.count;i++){
        const x=foot.getX(i),z=foot.getZ(i);
        assert.ok(x<30&&x>=-22&&z>=-35&&z<=45&&Math.abs(z)>=4);
        assert.equal(rootLight.getZ(i),1);
        assert.ok(Math.abs(foot.getY(i)-terrain.clearance(x,z))<.001);
        roots++;
      }
    }
    assert.ok(roots>50,region+' lost its downstream meadow');
    for(const [x,z] of [[55,24],[-62,24],[6,-54],[6,68]])assert.equal(terrain.clearance(x,z),-Infinity);
    terrain.dispose();leafSheet.dispose();
    assert.equal(scene.children.length,0);
  }
});
