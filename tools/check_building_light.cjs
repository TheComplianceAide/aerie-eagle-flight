// Exercise the real cell loader and the two architectural depth passes
// without a display. The browser flight checks also compile the shaders.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const T=require('../game/three.min.js');
function town(maxTextures=16){
  const ctx=vm.createContext({window:{},matchMedia:()=>({matches:false})});
  for(const f of ['architecture','terrain-shadows']){
    vm.runInContext(fs.readFileSync(require.resolve('../game/'+f+'.js'),'utf8'),ctx);
  }
  const scene=new T.Scene(),paints=[],draws=[];
  scene.userData.buildingLight={glaze:m=>m};
  const world={region:'moosehead',sunDirection:new T.Vector3(.8,.6,0),skyTexture:new T.Texture(),
    receiveWeather(o){paints.push(o);}};
  const render={capabilities:{maxTextures},getRenderTarget(){},setRenderTarget(){},clear(){},
    domElement:{addEventListener(){},removeEventListener(){}},
    render(scene){draws.push(scene.children.filter(m=>m.visible).map(m=>m.instanceMatrix));}};
  const add=()=>ctx.window.makeBuildingFittings(T,scene);
  const start=()=>ctx.makeAerieArchitectureOcclusion(T,render,scene,world,
    (s,extra)=>s.replace(/}$/,extra+'}'));
  return {scene,world,paints,draws,start,add};
}

test('joinery streams before both passes, even in a town without the eastern builder',()=>{
  const {scene,paints,draws,start,add}=town();
  const register=add(),neighbour=add();
  register(0,0,(_,sash)=>sash(0,3,0,1,0,2,1,0xffffff,0x448899));
  neighbour(10,0,(box)=>box(10,3,0,1,0,1,2,1,0xffffff));
  const lighting=start(),pos=new T.Vector3(0,10,0);
  lighting.update(pos);
  assert.equal(paints.length,3);
  assert.equal(lighting.stats.casters,3);
  assert.equal(draws.length,4);
  for(const pass of draws)assert.deepEqual(pass,paints.map(o=>o.instanceMatrix));
  const pane=paints.find(m=>m.name==='Exterior pane');
  assert.equal(pane.geometry.attributes.position.count,4);
  assert.equal(pane.geometry.attributes.bayOpening,undefined);
  const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
  pane.material.onBeforeCompile(shader);
  assert.match(shader.vertexShader,/aperture=vec4\(uv,roomId,length\(instanceMatrix/);
  assert.doesNotMatch(shader.vertexShader,/attribute vec4 bayOpening/);
  lighting.update(pos.setX(50));
  assert.equal(paints.length,3);
  lighting.update(pos.setX(1500));
  assert.equal(lighting.stats.casters,0);
  assert.equal(scene.userData.buildingFittings.active.size,0);
  lighting.update(pos.setX(0));
  assert.equal(lighting.stats.casters,3);
  assert.notEqual(paints.at(-1),paints[2]);
  lighting.dispose();
  assert.equal(scene.userData.buildingFittings.managed,false);
});

test('ordinary camera streams frames without the atlas and the mirror never moves the loaded cells',()=>{
  const {add,scene}=town();
  add()(0,0,(box)=>box(0,3,0,1,0,1,2,1,0xffffff));
  const camera=new T.PerspectiveCamera();
  scene.onBeforeRender(null,scene,camera);
  const cells=scene.userData.buildingFittings.active;
  assert.equal(cells.size,1);
  camera.position.x=1800;camera.userData.lakeReflection=true;
  scene.onBeforeRender(null,scene,camera);
  assert.equal(cells.size,1);
  camera.userData.lakeReflection=false;
  scene.onBeforeRender(null,scene,camera);
  assert.equal(cells.size,0);
});

test('the pier shadow respects the last texture unit and the grazing reflection',()=>{
  for(const count of [3,15]){
    const {scene,start}=town();
    const mat=new T.ShaderMaterial({userData:{standWater:true}});
    const lake=new T.Mesh(new T.PlaneGeometry(),mat);lake.isWater=true;scene.add(lake);
    const lighting=start();
    const samplers=Array.from({length:count},(_,i)=>'s'+i).join(',');
    const shader={uniforms:{},fragmentShader:'uniform sampler2D '+samplers+';void main(){gl_FragColor=vec4(radiance,alpha);}'};
    mat.onBeforeCompile(shader);
    assert.equal(shader.fragmentShader.includes('pierRay.y'),count===3);
    assert.equal(!!shader.uniforms.builtDepth,count===3);
    lighting.dispose();
  }
});

test('a passing cloud changes direct roof light before the surface reflects the sky',()=>{
  const {scene,start}=town();
  const mat=new T.MeshStandardMaterial({roughness:.85});
  const roof=new T.Mesh(new T.PlaneGeometry(),mat);
  roof.userData.builtScenery=true;roof.name='Tin roof';scene.add(roof);
  mat.onBeforeCompile=shader=>{
    assert.equal(shader.architecturalSun,true);
    shader.fragmentShader='#define AERIE_CLOUD_SHADE cloudShade\n'+shader.fragmentShader;
  };
  const lighting=start();
  const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
  mat.onBeforeCompile(shader);
  const frag=shader.fragmentShader;
  assert.match(frag,/reflectedLight.directDiffuse\*=sunBalance/);
  assert.match(frag,/builtIrradiance\(builtPoint,directShare\)/);
  assert.match(frag,/n=pitchNormal\(p,n,builtPlane\)/);
  assert.ok(frag.indexOf('float directShare=')<frag.indexOf('outgoingLight=architecturalLight('));
  lighting.dispose();
});

test('native building batches share sky and sun coverage with additions, excluding Hamnøy road geometry',()=>{
  const {scene,start}=town();
  const add=(name,parent=scene)=>{
    const mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.8}));
    mesh.name=name;parent.add(mesh);return mesh;
  };
  const facades=[
    'Lake survey · boards','Lake survey · metal','Lake survey · fieldstone','Lake survey · shingles',
    'Hamnøy district · siding','Hamnøy district · quayZinc','Hamnøy ribbed metal roofs',
    'Hamnøy timber siding','Surry gatehouse · coursed granite and dressed surrounds',
    'Crater Lake · registered structures'
  ].map(n=>add(n));
  const station=add('');station.userData.stationFine=false;facades.push(station);
  const park=new T.Group();park.name='Yellowstone · mapped timber buildings';scene.add(park);
  facades.push(add('Yellowstone · timber façade',park));
  const excluded=[add('Hamnøy trim, decks and concrete'),add('Lake survey · water'),add('')];
  const saved=[...facades,...excluded].map(o=>o.material.onBeforeCompile);
  const lighting=start();
  assert.equal(lighting.stats.casters,facades.length);
  for(const [i,o] of [...facades,...excluded].entries()){
    if(i>=facades.length){assert.equal(o.material.onBeforeCompile,saved[i]);continue;}
    assert.notEqual(o.material.onBeforeCompile,saved[i]);
    const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
    o.material.onBeforeCompile(shader);
    assert.ok(shader.uniforms.builtDepth);
    if(/metal|Zinc/.test(o.name))assert.match(shader.fragmentShader,/float fluting=/,o.name);
  }
  lighting.dispose();
  [...facades,...excluded].forEach((o,i)=>assert.equal(o.material.onBeforeCompile,saved[i]));
});

test('standing ribs retain one profile and glazing stays separate from the roof',()=>{
  const {scene,start}=town();
  const add=(name,roughness)=>{
    const m=new T.MeshStandardMaterial({roughness});
    const o=new T.Mesh(new T.PlaneGeometry(3,5),m);
    o.name=name;o.userData.builtScenery=true;scene.add(o);
    return m;
  };
  const roof=add('Regional architectural detail · moosehead · roofMetal',.56);
  const glass=add('Regional architectural detail · moosehead · metal',.42);
  const panel=add('Lake survey · metal',.56);
  const cedar=add('Old Faithful · cedar shingle roof',.87);
  const deck=add('Keene roofPhoto',.94);
  const lighting=start();
  function compile(m){
    const s={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
    m.onBeforeCompile(s);
    assert.ok(s.uniforms.builtDepth);
    return s.fragmentShader;
  }
  const fitted=compile(roof),sheets=compile(panel),pane=compile(glass);
  assert.match(fitted,/vec3 bent=/);
  assert.doesNotMatch(fitted,/n=pitchNormal\(|response\*=cladding\(/);
  assert.match(sheets,/n=pitchNormal\(/);
  assert.match(pane,/float reflection=mix/);
  assert.doesNotMatch(pane,/vec3 bent=|float overlap=/);
  assert.match(compile(cedar),/float overlap=/);
  assert.match(compile(deck),/float warmRoll=/);
  assert.equal(new Set([roof,glass,panel,cedar,deck].map(m=>m.customProgramCacheKey())).size,5);
  lighting.dispose();
});

test('paving keeps the terrain scan while fitted roof coverings use their own materials',()=>{
  const {world,scene,start}=town();
  const stone=new T.Texture();
  world.approachMaterial={approachGround:{value:stone}};
  const geometry=new T.PlaneGeometry(5,5);
  const add=name=>{
    const o=new T.Mesh(geometry,new T.MeshStandardMaterial({roughness:.83}));
    o.name=name;o.userData.builtScenery=true;scene.add(o);
    return o.material;
  };
  const pavement=add('Lodge forecourt paving');
  const roofs=['Old Faithful · cedar shingle roof','Keene roofPhoto','Lake survey · metal'].map(add);
  const light=start();
  function compile(material){
    const s={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
    material.onBeforeCompile(s);
    return s;
  }
  assert.equal(compile(pavement).uniforms.finishScan.value,stone);
  for(const roof of roofs){
    const s=compile(roof);
    assert.equal(s.uniforms.finishScan,undefined);
    assert.equal(s.uniforms.builtHorizon.value,world.skyTexture);
    assert.ok(s.uniforms.builtDepth);
  }
  light.dispose();
  geometry.dispose();stone.dispose();
  for(const material of [pavement,...roofs])material.dispose();
});

test('Sakrisøy roofs sharing the wall atlas use only their own covering',()=>{
  const {scene,world,start}=town();
  world.region='lofoten';
  const tile=new T.Texture();
  const keys=['slateLocal:cloud','metalLocal:cloud','slatePhoto','metalPhoto','sakris-vertical-boards'];
  const materials=keys.map(key=>{
    const m=new T.MeshStandardMaterial({map:tile,roughness:.78});
    m.customProgramCacheKey=()=>key;
    const mesh=new T.Mesh(new T.PlaneGeometry(2,2),m);
    mesh.name='Western building detail';mesh.userData.builtScenery=true;scene.add(mesh);
    return m;
  });
  const lighting=start();
  materials.forEach((m,i)=>{
    const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
    m.onBeforeCompile(shader);
    assert.equal(shader.fragmentShader.includes('islandSky'),i<4);
    assert.equal(shader.fragmentShader.includes('vec3 bent='),keys[i].startsWith('metal'));
    assert.equal(shader.fragmentShader.includes('float overlap='),keys[i].startsWith('slate'));
  });
  lighting.dispose();
});

test('low sky light reaches shaded walls separately from occupied rooms',()=>{
  function compile(region,height){
    const {scene,world,start}=town();
    world.region=region;
    world.sunDirection.set(0,height,Math.sqrt(1-height*height));
    function face(name,roughness,window=false){
      const m=new T.MeshStandardMaterial({roughness});
      if(window)m.userData.aerieOpening='clear';
      const o=new T.Mesh(new T.PlaneGeometry(3,5),m);
      o.name=name;o.userData.builtScenery=true;scene.add(o);
      return m;
    }
    const boards=face('Weirs historic pier · boards',.92);
    const pane=face('Weirs historic pier · glass',.21,true);
    const street=face('Pier · pavement',.91);
    const light=start();
    function source(m){
      const s={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
      m.onBeforeCompile(s);
      assert.ok(s.uniforms.builtDepth);
      return s.fragmentShader;
    }
    const result={wall:source(boards),glass:source(pane),road:source(street),key:boards.customProgramCacheKey()};
    light.dispose();
    return result;
  }
  const sunset=compile('winnipesaukee',.08),night=compile('acadia',.26),day=compile('moosehead',.62);
  assert.equal(new Set([sunset.key,night.key,day.key]).size,3);
  const direct=sunset.wall.lastIndexOf('outgoingLight*=');
  assert.ok(direct>=0&&sunset.wall.indexOf('outgoingLight+=albedo*indirect')>direct);
  assert.match(sunset.wall,/textureLod\(builtHorizon/);
  assert.match(sunset.glass,/float warmth=/);
  assert.doesNotMatch(sunset.wall+night.glass+day.glass,/float warmth=/);
  assert.doesNotMatch(day.wall+sunset.glass+sunset.road,/outgoingLight\+=albedo\*indirect/);
});
