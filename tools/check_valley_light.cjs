// Exercise the runtime shader hooks without a display. The real flight checks
// separately cover shader compilation in Chrome across the regional materials.
const test=require('node:test'),assert=require('node:assert/strict');
const T=require('../game/three.min.js');
global.window=global;
global.matchMedia=()=>({matches:false});
require('../game/moving-weather.js');
require('../game/landscape-sheet.js');

async function flight(advanced,region='surry',withRain=false){
  const three={...T,TextureLoader:class {async loadAsync(){return new T.Texture({width:512,height:256});}}};
  const scene=new T.Scene(),sun=new T.DirectionalLight();
  function mesh(){
    return new T.Mesh(new T.BufferGeometry(),new T.ShaderMaterial({
      vertexShader:'varying vec3 ray;void main(){ray=position;gl_Position=vec4(position,1.);}',
      fragmentShader:'varying vec3 ray;void main(){gl_FragColor=vec4(1.);\n#include <colorspace_fragment>\n}'
    }));
  }
  const sky=mesh(),ground=mesh(),water=mesh();water.isWater=true;
  if(withRain)sky.material.fragmentShader=sky.material.fragmentShader.replace('#include <colorspace_fragment>',
    '/* before local precipitation */\ngl_FragColor.rgb*=.75;\n#include <colorspace_fragment>');
  sky.renderOrder=-1000;scene.add(sky,ground,water,sun);
  const world={region,spawn:{x:0,y:30,z:0},sunDirection:new T.Vector3(.8,.6,0),
    windField:{phase:.3,direction:{x:.8,z:.6},advection:4}};
  const tick=await makeMovingWeather(three,scene,world,advanced);
  const compile=({material:m})=>{
    const shader={vertexShader:m.vertexShader,fragmentShader:m.fragmentShader,uniforms:{...m.uniforms}};
    m.onBeforeCompile(shader);return shader;
  };
  const stand=mesh();
  world.receiveWeather?.(stand);
  world.receiveWeather?.(stand);
  return {tick,world,mesh,compile,sky:compile(sky),ground:compile(ground),stand:compile(stand),water:compile(water)};
}
test('one advected volume feeds sky, ground, reflected view and streamed stands',async()=>{
  const {tick,sky,ground,stand,water}=await flight(true);
  const volume=sky.uniforms.valleyVapour.value;
  assert.equal(volume.image.data.length,2*64**3);
  assert.equal(volume.format,T.RGFormat);
  const humidity=volume.image.data.filter((_,i)=>i%2===0);
  const cell=volume.image.data.filter((_,i)=>i%2===1);
  // Preserve the old humidity field that drives the shadow and mist maps.
  assert.equal(require('node:crypto').createHash('sha256').update(humidity).digest('hex'),
    'b305ebea9e66ce1170c05c05def2282e60543670cb880bb2c09caf23859d37c9');
  assert.ok(new Set(cell).size>225);
  // Distance to the nearest centre varies by at most one voxel per step,
  // including across the repeating edges on all three axes.
  for(const stride of [1,64,4096])for(let i=0;i<cell.length;i++){
    const next=i+stride*((Math.floor(i/stride)&63)===63?-63:1);
    assert.ok(Math.abs(cell[i]-cell[next])<=32);
  }
  assert.equal(volume.wrapR,T.RepeatWrapping);
  assert.ok(new Set(humidity).size>225);
  for(const material of [ground,stand,water]){
    assert.equal(material.uniforms.valleyVapour.value,volume);
    assert.equal(material.uniforms.valleyDrift,sky.uniforms.valleyDrift);
  }
  assert.equal(stand.vertexShader.match(/float valleyCover\(/g).length,1);
  assert.match(water.fragmentShader,/valleyCover\(valleyFoot\)/);
  tick(10);const first=sky.uniforms.valleyDrift.value;
  tick(16);assert.ok(ground.uniforms.valleyDrift.value>first);
  tick(10);assert.equal(sky.uniforms.valleyDrift.value,first);
  assert.deepEqual((await flight(true,'acadia')).sky.uniforms.valleyVapour.value.image.data,volume.image.data);
});
test('light reaches the mirror and main camera before their output transforms',async()=>{
  const {world,mesh,compile,ground,water,sky}=await flight(true);
  function precedes(fragment,first,last){
    const i=fragment.indexOf(first),j=fragment.indexOf(last);
    assert.ok(i>=0 && j>i,first+' must precede '+last);
  }
  for(const {fragmentShader:source} of [ground,water])
    precedes(source,'softened*spectral','#include <colorspace_fragment>');
  precedes(sky.fragmentShader,'weatherLight =','#include <colorspace_fragment>');
  const sample=mesh(),legacy=mesh(),wet=mesh();
  const adjust=(m,marker)=>{
    m.material.fragmentShader=m.material.fragmentShader.replace('#include <colorspace_fragment>',marker);
    world.receiveWeather(m);
    return compile(m).fragmentShader;
  };
  const finish='#include <tonemapping_fragment>\n#include <colorspace_fragment>';
  precedes(adjust(sample,finish),'softened*spectral','#include <tonemapping_fragment>');
  precedes(adjust(legacy,'if(linearOutput){gl_FragColor.rgb*=.8;}'),'softened*spectral','if(linearOutput)');
  const rain=adjust(wet,'/* before local precipitation */\nvec3 localRain=vec3(1.);\n'+finish);
  precedes(rain,'softened*spectral','vec3 localRain');
  assert.equal(rain.match(/softened\*spectral/g).length,1);
});
test('streamed relief receives the same projected cloud once and skips distant air',async()=>{
  const {world,mesh,compile,ground}=await flight(true);
  const local=mesh(),overlay=mesh();
  for(const obj of [local,overlay]){
    obj.material.transparent=true;
    obj.material.depthWrite=false;
  }
  local.material.userData.groundWeather=true;
  world.receiveWeather(local);world.receiveWeather(local);world.receiveWeather(overlay);
  const tile=compile(local);
  assert.equal(tile.uniforms.valleyVapour.value,ground.uniforms.valleyVapour.value);
  assert.equal(tile.vertexShader.match(/float valleyCover\(/g).length,1);
  assert.match(tile.vertexShader,/valleyFoot/);
  assert.doesNotMatch(tile.vertexShader,/sunInAir|airLight/);
  assert.match(tile.fragmentShader,/underCloud/);
  assert.doesNotMatch(compile(overlay).vertexShader,/valleyFoot/);
  const dark=await flight(false,'acadia');
  assert.doesNotMatch(dark.sky.fragmentShader,/valleyDrift|sampler3D/);
});
test('fallback retains cirrus without 3D sampling',async()=>{
  const {sky,ground,water}=await flight(false);
  assert.match(sky.fragmentShader,/scatterCirrus/);
  for(const shader of [sky,ground,water])assert.doesNotMatch(shader.vertexShader+shader.fragmentShader,/sampler3D/);
});
test('crown atlas wraps inside its margin and keeps the survey dimensions',()=>{
  let tile;
  global.document={createElement:()=>({getContext:()=>({
    drawImage(){},createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    putImageData:image=>{tile=image.data;}
  })})};
  const square={width:512,height:512};
  const params=makeLandscapeSheet(T,{capabilities:{maxTextureSize:4096,getMaxAnisotropy:()=>4}},
    {width:1024,height:1280},null,null,square,null,null,{wide:square,core:square,approach:square});
  assert.equal(Math.round(params.scale.x*params.tex.image.width),1024);
  assert.ok(params.crowns.z>0);
  const pixel=(i,j)=>4*(i+384*j);
  for(let i=0;i<384;i++)for(let j=0;j<64;j++){
    for(const [a,b] of [[pixel(i,j),pixel(i,j+320)],[pixel(j,i),pixel(j+320,i)]]){
      for(let c=0;c<4;c++)assert.equal(tile[a+c],tile[b+c]);
    }
  }
});

test('a shallow inversion follows the regional water and streamed canopy',async()=>{
  for(const [region,low,high] of [['yosemite',1190,1430],['lofoten',30,240],['yellowstone',108,152]]){
    const {ground,water,stand,sky}=await flight(true,region);
    for(const shader of [ground.vertexShader,stand.vertexShader,water.fragmentShader]){
      assert.ok(shader.includes('floorY='+low+'.')&&shader.includes('capY='+high+'.'));
      assert.equal(shader.split('float bankShadow=').length,2);
    }
    assert.equal(water.uniforms.valleyVapour.value,sky.uniforms.valleyVapour.value);
    assert.doesNotMatch((await flight(false,region)).ground.vertexShader,/bankShadow|valleyVapour/);
  }
  assert.doesNotMatch((await flight(true,'crater')).water.fragmentShader,/bankShadow|floorY=/);
});

test('slant light shares a sun path on foliage, terrain and water without a mist layer',async()=>{
  for(const region of ['alaska','canyon','swiss','moosehead','winnipesaukee','labrador','surry','dixville','crater']){
    const {ground,stand,water,sky}=await flight(true,region);
    for(const source of [ground.vertexShader,stand.vertexShader,water.fragmentShader]){
      assert.match(source,/bankUV\(valleyFoot-shear,\.11\)/);
      assert.match(source,/bankUV\(valleyFoot\+shear,\.70\)/);
      assert.ok(source.includes(region==='winnipesaukee'?'215./max':'122./max'));
      assert.doesNotMatch(source,/floorY=/);
    }
    assert.equal(water.uniforms.valleyVapour.value,sky.uniforms.valleyVapour.value);
    assert.doesNotMatch((await flight(false,region)).ground.vertexShader,/valleyFoot/);
  }
  assert.doesNotMatch((await flight(true,'acadia')).water.fragmentShader,/valleyFoot-shear/);
});

require('../game/valley-mist.js');
test('ridge clouds stay at the condensation height as the viewer moves',()=>{
  for(const region of ['swiss','lofoten','crater','surry']){
    const scene=new T.Scene(),waterLevel=region==='crater'?1880.62:0;
    const world={region,waterLevel,sunDirection:new T.Vector3(.8,.6,0),
      windField:{direction:{x:.8,z:.6},advection:4},height:()=>waterLevel+900,elevation:()=>waterLevel};
    const advance=addValleyMist(T,scene,world);
    const banks=scene.children.filter(m=>m.material.uniforms.condensation.value);
    assert.equal(banks.length,region==='surry'?0:3);
    for(const bank of banks){
      const center=bank.position.clone(),u=bank.material.uniforms;
      assert.ok(center.y-u.radii.value.y>waterLevel && center.y<waterLevel+900);
      assert.ok(bank.material.depthTest && !bank.material.depthWrite);
      advance(new T.Vector3(25000,0,25000),120);
      assert.equal(bank.visible,false);
      advance(center.clone().addScalar(250),131);
      assert.ok(bank.visible && center.equals(bank.position));
      assert.equal(u.clock.value,131);
      assert.ok(u.mistWind.value.length()>0);
    }
  }
});

require('../game/terrain-shadows.js');
test('air samples share the regional shadow tile without adding lake sampler pressure',async()=>{
  const scene=new T.Scene(),sun=new T.DirectionalLight();
  const three={...T,TextureLoader:class {async loadAsync(){return new T.Texture({width:512,height:256});}}};
  const world={region:'winnipesaukee',spawn:{x:0,y:30,z:0},sunDirection:new T.Vector3(.8,.6,0),
    windField:{phase:.3,direction:{x:.8,z:.6},advection:4},elevation:()=>0,
    bounds:{minX:-8000,maxX:8000,minZ:-8000,maxZ:8000}};
  const mesh=()=>new T.Mesh(new T.BoxGeometry(),new T.ShaderMaterial({
    vertexShader:'varying vec3 ray;void main(){ray=position;gl_Position=vec4(position,1.);}',
    fragmentShader:'varying vec3 ray;void main(){gl_FragColor=vec4(1.);\n#include <colorspace_fragment>\n}'
  }));
  const sky=mesh(),land=mesh(),water=mesh();sky.renderOrder=-1000;water.isWater=true;
  land.userData.terrainCaster=true;water.userData.terrainReceiver=true;
  scene.add(sky,land,water,sun);
  const renderer={capabilities:{isWebGL2:true,maxTextures:16},domElement:{addEventListener(){},removeEventListener(){}}};
  await makeMovingWeather(three,scene,world,true);
  global.location={search:''};
  const lighting=makeTerrainShadows(three,renderer,scene,world);
  const compile=o=>{
    const m=o.material,s={vertexShader:m.vertexShader,fragmentShader:m.fragmentShader,uniforms:{...m.uniforms}};
    m.onBeforeCompile(s,renderer);return s;
  };
  const terrain=compile(land),lake=compile(water),clouds=compile(sky);
  assert.match(terrain.vertexShader,/ridgeToSun\*vec4\(point/);
  assert.match(terrain.vertexShader,/fraction\+=clearPath\*gap/);
  assert.equal(terrain.uniforms.terrainDepth.value,world.ridgeAir.uniforms.terrainDepth.value);
  assert.equal(lake.uniforms.terrainDepth.value,terrain.uniforms.terrainDepth.value);
  assert.doesNotMatch(lake.fragmentShader,/ridgeToSun/);
  assert.match(lake.fragmentShader,/terrainOcclusion\(localSunCoord\)/);
  assert.match(clouds.fragmentShader,/textureLod\(valleyVapour,displaced,edgeMip\)/);
  lighting.dispose();
  assert.equal(world.ridgeAir,undefined);
});

test('nearby plumage receives direct cloud shade separately from sky and feather sheen',async()=>{
  for(const advanced of [false,true]){
    const {world,mesh,compile}=await flight(advanced,'surry');
    const bird=mesh();
    bird.material.userData.eagleLight=true;
    bird.material.fragmentShader='void main(){\n#include <lights_fragment_end>\n#include <tonemapping_fragment>\n}';
    world.receiveWeather(bird);
    const {fragmentShader,vertexShader}=compile(bird);
    assert.match(vertexShader,/varying float cloudShade/);
    assert.match(fragmentShader,/reflectedLight.directDiffuse\*=solarCover/);
    assert.match(fragmentShader,/reflectedLight.directSpecular\*=solarCover/);
    assert.doesNotMatch(fragmentShader,/airLight|softened\*spectral|indirectSpecular\*=solarCover/);
    assert.ok(fragmentShader.indexOf('float solarCover')<fragmentShader.indexOf('#include <tonemapping_fragment>'));
  }
});

for(const advanced of [true,false])test('crown lighting takes the cloud field once, advanced='+advanced,async()=>{
  const {world,mesh,compile,ground}=await flight(advanced);
  const crown=mesh();
  crown.material.userData.crownLight=true;
  world.receiveWeather(crown);
  world.receiveWeather(crown);
  const {fragmentShader:fragment}=compile(crown);
  assert.equal(fragment.match(/#define AERIE_CLOUD_SHADE cloudShade/g)?.length,1);
  assert.equal(fragment.match(/varying float cloudShade;/g)?.length,1);
  assert.doesNotMatch(fragment,/softened|gl_FragColor.rgb\s*\*=/);
  assert.equal(fragment.includes('airLight.rgb'),advanced);
  if(advanced)assert.ok(fragment.indexOf('airLight.rgb')<fragment.indexOf('#include <colorspace_fragment>'));
  assert.notEqual(fragment,ground.fragmentShader);
});

test('nearby cumulus occludes the upper cloud deck before local precipitation',async()=>{
  const source=(await flight(true,'surry',true)).sky.fragmentShader;
  const deck=source.indexOf('lit = weatherLight;');
  const towers=source.indexOf('lit=brokenCumulus(lit,sight);');
  assert.ok(deck>=0&&towers>deck);
  assert.equal(source.match(/weatherLight =/g)?.length,1);
  // The towers sit on the photograph as it is; no recolouring of clear air.
  assert.doesNotMatch(source,/clearSky|silverSky/);
  assert.doesNotMatch(source,/upper weather deck/);
  const marker=source.indexOf('/* before local precipitation */');
  const composite=source.indexOf('gl_FragColor.rgb = scatterCirrus(');
  assert.ok(composite>towers&&marker>composite);
  const classic=(await flight(false)).sky.fragmentShader;
  assert.match(classic,/gl_FragColor.rgb = weatherLight/);
  assert.doesNotMatch(classic,/brokenCumulus/);
  const night=(await flight(true,'acadia')).sky.fragmentShader;
  assert.match(night,/vec3 arcLight=/);
  assert.doesNotMatch(night,/weatherLight =/);
});

test('cloud samples stay within the layer as the camera pitches through a shell boundary',async()=>{
  for(const touch of [false,true]){
    const previous=global.matchMedia;
    global.matchMedia=()=>({matches:touch});
    try{
      const {sky}=await flight(true,'canyon');
      const shader=sky.fragmentShader;
      const count=touch?11:22;
      assert.ok(shader.includes('const int steps='+count+';'));
      assert.ok(shader.includes('ceil(log(path/3600.)/logStep)*logStep'));
      assert.ok(shader.includes('float h=(along-path)/depth;'));
      assert.ok(shader.includes('float border=smoothstep(.0,.085,h)*(1.-smoothstep(.82,1.,h))'));
      assert.ok(shader.includes('textureLod(valleyVapour,cell,cellMip).g'));
      for(const rise of [1,120,475,970,1800,3200])for(const depth of [420,880,1230]){
        const logStep=Math.log(1+depth/rise)/count;
        for(let y=.074;y<=1;y+=.007){
          const path=rise/y,first=Math.ceil(Math.log(path/3600)/logStep)*logStep;
          const h=i=>(3600*Math.exp(first+i*logStep)-path)*y/depth;
          assert.ok(h(-1)<=1e-8&&h(0)>=-1e-8&&h(count-1)<1+1e-8&&h(count)>=1-1e-8);
        }
      }
    }finally{global.matchMedia=previous;}
  }
});

test('the sky and receivers share regional cloud size and humidity',async()=>{
  const profiles=[];
  for(const region of ['canyon','alaska','winnipesaukee']){
    const {sky,ground,stand,water}=await flight(true,region);
    const profile=shader=>['bankScale','humidityBias'].map(name=>{
      const value=Number(shader.match(new RegExp('const float '+name+'=([^;]+);'))?.[1]);
      assert.ok(Number.isFinite(value));
      return value;
    });
    const bank=profile(sky.fragmentShader);
    for(const source of [ground.vertexShader,stand.vertexShader,water.fragmentShader])assert.deepEqual(profile(source),bank);
    profiles.push(bank);
  }
  assert.ok(profiles[0][0]>profiles[1][0]);
  assert.ok(profiles[0][1]<profiles[2][1]&&profiles[2][1]<profiles[1][1]);
});
