// Exercise coverage sampling and the camera callback independently of GL.
// In-flight comparisons cover compilation and the rendered wave motion.
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs'),path=require('node:path');
const T=require('../game/three.min.js');
global.window=global;
require('../game/scenery-relief.js');
const wind={value:new T.Vector2(.6,.8)};
window.getCanopyWind=()=>({uniforms:{canopyDownwind:wind}});
function makeScene(){
  const scene=new T.Scene(),calls=[];
  const sky=new T.Mesh(new T.BufferGeometry(),new T.ShaderMaterial({
    vertexShader:'varying vec3 ray;void main(){ray=position;gl_Position=vec4(position,1.);}',
    fragmentShader:'void main(){gl_FragColor=vec4(.5,.6,.7,1.);}'
  }));
  sky.renderOrder=-1000;
  sky.onBeforeRender=function(renderer,view,camera){
    assert.equal(this,sky);assert.equal(view,scene);calls.push(camera);
  };
  scene.add(sky);
  return {scene,sky,calls};
}
test('without a lake the sky remains untouched',()=>{
  const {scene,sky}=makeScene(),before=sky.onBeforeRender;
  assert.equal(aerieSceneryRelief.water(T,scene,{region:'canyon'}),0);
  assert.equal(sky.onBeforeRender,before);
  assert.equal(sky.material.uniforms.skyCoverage,undefined);
});
for(const [name,region] of [['atlas-worlds','lofoten'],['atlas-worlds','dixville'],['atlas-worlds','acadia'],['atlas-worlds','crater'],['atlas-worlds','moosehead'],
    ['atlas-worlds','labrador'],['atlas-worlds','winnipesaukee'],['atlas-worlds','surry'],['world','swiss'],['alaska-world','alaska']]){
  test(region+' uses the existing mirror and restores the main sky after reflection',()=>{
    const {scene,sky,calls}=makeScene();
    const source=fs.readFileSync(path.join(__dirname,'../game/'+name+'.js'),'utf8');
    const fragmentShader=source.match(/fragmentShader:\s*(?:\/\* glsl \*\/)?\s*`([\s\S]*?)`/)[1];
    const tex={value:new T.Texture()};
    tex.value.generateMipmaps=false;
    tex.value.minFilter=T.LinearFilter;
    const mat=new T.ShaderMaterial({fragmentShader,uniforms:{mirrorSampler:tex,waterColor:{value:new T.Color()}}});
    const lake=new T.Mesh(new T.BufferGeometry(),mat);
    lake.isWater=true;scene.add(lake);
    assert.equal(aerieSceneryRelief.water(T,scene,{region}),1);
    assert.equal(aerieSceneryRelief.water(T,scene,{region}),0);
    assert.equal(mat.fragmentShader.includes('lod+.92*smoothstep(.065,.76,pixel)'),region==='dixville');
    // The crossing trains share the original normal texture. Resolve the
    // open water only after classifying the reflected shoreline. The
    // nighttime coast keeps its separate aurora reflection.
    const glsl=mat.fragmentShader;
    const restoresSky=()=>{
      assert.equal(mat.uniforms.mirrorSampler,tex);
      assert.equal(mat.uniforms.reachWind,wind);
      assert.equal(glsl.match(/uniform sampler2D/g).length,fragmentShader.match(/uniform sampler2D/g).length);
      assert.match(sky.material.fragmentShader,/gl_FragColor.a=skyCoverage;/);
      const camera=new T.PerspectiveCamera(),mirror=camera.clone();
      mirror.userData.lakeReflection=true;
      for(const view of [camera,mirror,mirror,camera]){
        sky.onBeforeRender(null,scene,view);
        assert.equal(sky.material.uniforms.skyCoverage.value,view===mirror?0:1);
      }
      assert.deepEqual(calls,[camera,mirror,mirror,camera]);
    };
    if(name==='atlas-worlds'&&region!=='acadia'){
      // Atlas lakes mirror the sky through a surface of random slopes. One
      // function owns the open water, with no screen derivative of its own.
      assert.equal(glsl.match(/=coxOpenWater\(/g)?.length,1);
      assert.equal(glsl.match(/=coxGustField\(/g)?.length,1);
      assert.doesNotMatch(glsl,/=(?:windCrests|facetLight|lakeReach|reflectedRidge|inletReturn|surfaceMirror)\(/);
      const open=glsl.slice(glsl.indexOf('vec3 coxOpenWater('),glsl.indexOf('return below*(1.-share)'));
      assert.match(open,/textureMatrix\*vec4\(/);
      assert.doesNotMatch(open,/dFdx|dFdy|fwidth|texture2D\(|gl_FragCoord/);
      assert.ok(glsl.indexOf('=coxGustField(')<glsl.indexOf('=coxOpenWater('));
      assert.equal(tex.value.generateMipmaps,false);
      assert.equal(tex.value.minFilter,T.LinearFilter);
      restoresSky();
      return;
    }
    if(name!=='atlas-worlds'){
      // The glacial lakes are one body of water under one mirror, with the
      // wet bank drawn inside it.
      assert.equal(glsl.match(/=coxOpenWater\(/g)?.length,1);
      assert.equal(glsl.match(/=coxGustField\(/g)?.length,1);
      assert.doesNotMatch(glsl,/=(?:windCrests|facetLight|lakeReach|reflectedRidge|inletReturn|surfaceMirror)\(/);
      assert.ok(glsl.indexOf('=coxGustField(')<glsl.indexOf('=coxOpenWater('));
      assert.ok(glsl.indexOf('=coxOpenWater(')<glsl.indexOf('float shallows='));
      assert.ok(glsl.includes('min(littoral.y,edgeDistance'));
      // The pier shade is attached at this statement.
      assert.ok(glsl.includes('gl_FragColor = vec4( outgoingLight, alpha );'));
      assert.equal(glsl.includes('vec2 cxAt='),region==='swiss');
      assert.equal(glsl.includes('float cxPlume=flour;'),region==='alaska');
      assert.equal(tex.value.generateMipmaps,true);
      assert.equal(tex.value.minFilter,T.LinearMipmapLinearFilter);
      restoresSky();
      return;
    }
    // Reuse the planar reflection on the visible face of each crest.
    // Differentiate before any distance branch, including during a roll.
    const start=glsl.indexOf('vec3 windCrests(');
    const finish=glsl.indexOf('return mix(base,crest,',start);
    assert.ok(start>=0&&finish>start);
    const crest=glsl.slice(start,finish);
    assert.equal(glsl.match(/=windCrests\(/g)?.length,1);
    assert.ok(glsl.indexOf('=windCrests(')>glsl.indexOf('=facetLight('));
    assert.match(crest,/dFdx\(phase\).*dFdy\(phase\)/);
    assert.ok(crest.indexOf('dFdy(phase)')<crest.indexOf('if(reach'));
    assert.match(crest,/smoothstep\(1\.,13\.,shore\)/);
    assert.match(crest,/textureMatrix\*vec4\(mix\(flatRay,ray,/);
    assert.equal(crest.match(/textureLod\(image,/g)?.length,1);
    assert.doesNotMatch(crest,/gl_FragCoord|texture2D\(|sampler2DShadow/);
    const invoke=glsl.slice(glsl.indexOf('=windCrests(')).split(';')[0];
    assert.ok(invoke.includes('mirrorSampler'));
    assert.equal(invoke.includes('sunDirection,0.'),region==='acadia');
    const openWater=region!=='acadia';
    // Each frequency band must filter itself before adding its tilt.
    assert.match(glsl,/sqrt\(9\.81\*k\)/);
    assert.equal(glsl.match(/=waveBand\(/g)?.length,openWater?8:7);
    // Bank angle alone must not change the width of a projected wave.
    assert.ok(glsl.includes('vec4 width=sqrt(dx*dx+dy*dy)'));
    assert.ok(glsl.includes('float width=length(vec2(dFdx(metres.y),dFdy(metres.y)))'));
    assert.ok(glsl.includes('float ridge=1.-.67*land;'));
    assert.ok(glsl.includes('float breeze=amount*smoothstep('));
    const glacial=['alaska','swiss'].includes(region);
    assert.equal(glsl.includes('tint=mix(tint,sediment*'),glacial);
    assert.equal(glsl.includes('float ruffle='),glacial);
    if(glacial){
      assert.ok(glsl.includes('vec2 bed=position*'));
      assert.ok(glsl.includes('dFdx(crossSea)')&&glsl.includes('dFdy(crossSea)'));
      assert.ok(glsl.includes('reachMask*leeWater*.86'));
    }
    assert.equal(glsl.includes('float reachMask='),openWater);
    assert.equal(glsl.includes('vec2 shortWaves='),openWater);
    assert.equal(glsl.includes('vec3 riffle=waveBand('),openWater);
    if(openWater){
      // Both short-wave fields use the resident normal map. Filter in
      // their own warped coordinates, including through a bank.
      assert.ok(glsl.includes(',time,normalSampler);'));
      assert.ok(glsl.includes('frontUV,dFdx(frontUV),dFdy(frontUV)'));
      assert.ok(glsl.includes('crossUV,dFdx(crossUV),dFdy(crossUV)'));
      assert.ok(glsl.includes('1.-smoothstep(5.,27.,pixel)'));
      assert.ok(glsl.includes('mix(basinLight,facet,distinct)'));
      // Filter the projected width of the short crests. Preserve the
      // shallow bed and the existing distant reflection at either limit.
      const near=glsl.slice(glsl.indexOf('float nearField='),glsl.indexOf('return mix(margin,basinLight,'));
      assert.ok(near.includes('smoothstep(.14,.59,pixel)'));
      assert.ok(near.includes('smoothstep(1.6,12.,shore)'));
      assert.ok(near.includes('length(fwidth(lanesUV))'));
      assert.ok(near.includes('margin=mix(margin,wrinkled,nearField)'));
      assert.doesNotMatch(near,/gl_FragCoord|texture(?:2D|Lod|Grad)?\s*\(/);
      // Leave the waterline intact. Resolve each pattern in screen space
      // before combining it with the reflected sky and the far bank.
      assert.ok(glsl.includes('vec3 margin=mix(surface,broken,breeze)'));
      assert.ok(glsl.includes('smoothstep(2.,38.,shore)'));
      assert.ok(glsl.includes('dFdx(curls),gy=dFdy(curls)'));
      assert.ok(glsl.includes('dFdx(threads),dy=dFdy(threads)'));
      assert.ok(glsl.includes('mix(tint,reflection,skyShare*escape)'));
      assert.ok(glsl.includes('return mix(margin,basinLight,reachMask*leeWater*'));
    }else assert.ok(glsl.includes('return mix(surface,broken,breeze)'));
    // The long fetch and crossing sea use filtered wave bands too.
    // Use the alpha coverage of the same mirror tap as the colour.
    const tap=name==='atlas-worlds'?'tilting,tiltedReturn.a':'mountain,sceneReturn.a';
    assert.ok(glsl.includes(','+tap+','));
    assert.ok(glsl.includes('float land=clamp(coverage,.0,1.)'));
    assert.match(glsl,/rolling=waveBand\(bend,t/);
    assert.match(glsl,/crossing=waveBand\(bend.yx,t/);
    assert.equal(glsl.match(/=facetLight\(/g)?.length,1);
    assert.match(glsl,/textureGrad\(normals,windrow,/);
    assert.match(glsl,/textureGrad\(normals,crossRow,/);
    // Suppress unresolved crests in the direction of propagation
    // before the short waves perturb the reflected shoreline.
    assert.match(glsl,/fwidth\(phase\)/);
    assert.match(glsl,/vec2 faces=sin\(phase\)\*pass/);
    assert.equal(glsl.match(/=nearRippleTrain\(/g)?.length,1);
    const pass=name==='atlas-worlds'?'radiance':'outgoingLight';
    const resolve=glsl.indexOf(pass+'=lakeReach(');
    assert.equal(resolve!==-1,region!=='acadia');
    if(resolve!==-1){
      assert.ok(resolve>glsl.indexOf(pass+'=reflectedRidge('));
      assert.ok(resolve<glsl.lastIndexOf('gl_FragColor'));
    }else assert.match(glsl,/float aurora=/);
    // The two legacy lakes supply simple render targets. Their
    // explicit LOD reads need a complete mip chain. The atlas owns
    // its own filter and should retain it across reinstallation.
    const alpine=name!=='atlas-worlds';
    assert.equal(tex.value.generateMipmaps,alpine);
    assert.equal(tex.value.minFilter,alpine?T.LinearMipmapLinearFilter:T.LinearFilter);
    assert.equal(glsl.includes('min(littoral.y,edgeDistance'),alpine);
    assert.equal(glsl.includes('float oceanFace='),region==='acadia');
    assert.equal(glsl.includes('depthWindPatch,packet,'),region!=='acadia');
    assert.equal(mat.uniforms.mirrorSampler,tex);
    assert.equal(mat.uniforms.reachWind,wind);
    assert.match(mat.fragmentShader,/vec4 sceneReturn=surfaceMirror\(mirrorSampler/);
    assert.match(mat.fragmentShader,/=reflectedRidge\(\w+,sceneReturn,/);
    assert.equal(mat.fragmentShader.match(/uniform sampler2D/g).length,fragmentShader.match(/uniform sampler2D/g).length);
    assert.match(sky.material.fragmentShader,/gl_FragColor.a=skyCoverage;/);
    const camera=new T.PerspectiveCamera(),mirror=camera.clone();
    mirror.userData.lakeReflection=true;
    for(const view of [camera,mirror,mirror,camera]){
      sky.onBeforeRender(null,scene,view);
      assert.equal(sky.material.uniforms.skyCoverage.value,view===mirror?0:1);
    }
    assert.deepEqual(calls,[camera,mirror,mirror,camera]);
  });
}
