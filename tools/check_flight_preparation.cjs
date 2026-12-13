// Link-only preparation must not load distant images or retain the
// reflection target, including when a linker fails during a nested pass.
const test=require('node:test'),assert=require('node:assert/strict');
const T=require('../game/three.min.js');
global.window=globalThis;
require('../game/terrain-shadows.js');

function setup(water){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),original={};
  let target=original,disposed=0,pending=0,peak=0;
  const cache=new Map(),programs=[],uploads=[],temporary=new Set();
  const renderer={
    getRenderTarget:()=>target,getActiveCubeFace:()=>2,getActiveMipmapLevel:()=>1,
    properties:cache,getContext:()=>({isContextLost:()=>false}),
    setRenderTarget(t,f,l){
      if(t===original){assert.equal(f,2);assert.equal(l,1);}
      else if(t&&!temporary.has(t)){temporary.add(t);t.addEventListener('dispose',()=>disposed++);}
      target=t;
    },
    initTexture(t){uploads.push(t);},
    compile(mesh){
      const material=mesh.material;
      programs.push([material.name,!!target]);
      peak=Math.max(peak,++pending);
      cache.set(material,{currentProgram:{
        isReady(){assert.equal(target,original);return true;},
        getAttributes(){pending--;},getUniforms(){}
      }});
      return new Set([material]);
    }
  };
  if(water)scene.add(new T.Mesh(new T.BufferGeometry(),new T.ShaderMaterial({uniforms:{mirrorSampler:{value:null}}})));
  for(let i=0;i<9;i++){
    const m=new T.MeshBasicMaterial({map:new T.Texture()});m.name='surface'+i;
    const mesh=new T.Mesh(new T.BufferGeometry(),m);
    mesh.userData[i%2?'builtScenery':'terrainCaster']=true;
    scene.add(mesh,mesh.clone());
  }
  return {renderer,scene,programs,uploads,run:()=>prepareFlightMaterials(T,renderer,scene,camera),
    state:()=>({peak,pending,disposed,restored:target===original})};
}

for(const water of [true,false])test('Bounded launch compilation '+(water?'with':'without')+' lake',async()=>{
  const f=setup(water);
  await f.run();
  assert.deepEqual(f.state(),{peak:4,pending:0,disposed:Number(water),restored:true});
  assert.equal(f.programs.length,water?18:9);
  assert.equal(new Set(f.programs.map(String)).size,f.programs.length);
  assert.equal(f.uploads.length,0);
});
test('Restore the target and dispose the scratch mirror after an error',async()=>{
  const f=setup(true),compile=f.renderer.compile;
  f.renderer.compile=mesh=>{if(f.programs.length===9)throw Error('test fault');return compile(mesh);};
  await assert.rejects(f.run(),/test fault/);
  assert.equal(f.state().disposed,1);assert.ok(f.state().restored);
});
