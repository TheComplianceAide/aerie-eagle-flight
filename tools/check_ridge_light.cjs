// Analytic surfaces exercise the same horizon estimator used by the flight
// view without requiring a WebGL context or any regional asset downloads.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const T=require('../game/three.min.js');
const page={window:{},Math,Number,Uint8Array,Float32Array};
require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../game/flight-light.js'),'utf8'),page);
const build=page.window.makeRidgeLight;
const bounds={minX:-1600,minZ:-800,maxX:1600,maxZ:800};
function sample(map,u=.5,v=.5){
  const {data,width,height}=map.tex.image;
  const k=4*(Math.floor(u*width)+Math.floor(v*height)*width);
  return [...data.slice(k,k+4)];
}
test('an open field has an unobstructed sky at both budgets',()=>{
  for(const coarse of [false,true]){
    let calls=0;
    const map=build(T,{bounds,height:()=>{calls++;return 115;}},coarse);
    const n=coarse?160:288;
    assert.equal(calls,n*n);
    assert.equal(map.tex.image.width,n);
    assert.equal(map.tex.image.height,n);
    assert.equal(map.tex.generateMipmaps,true);
    assert.equal(map.tex.minFilter,T.LinearMipmapLinearFilter);
    assert.deepEqual(map.uniforms.ridgeArea.value.toArray(),[-1600,-800,1/3200,1/1600]);
    assert.deepEqual(sample(map),[128,128,0,128]);
    map.tex.dispose();
  }
});
test('bowl and peak have opposite sky exposure and prominence',()=>{
  const bowl=(x,z)=>Math.hypot(x,z)*.5;
  const valley=build(T,{bounds,elevation:bowl},true);
  const peak=build(T,{bounds,elevation:(x,z)=>1900-bowl(x,z)},true);
  assert.ok(sample(valley)[2]>70&&sample(peak)[2]<2);
  assert.ok(sample(valley)[3]<60&&sample(peak)[3]>195);
  assert.ok(sample(valley,.75)[0]<128&&sample(valley,.25)[0]>128);
  assert.ok(sample(peak,.5,.75)[1]>128&&sample(peak,.5,.25)[1]<128);
  valley.tex.dispose();peak.tex.dispose();
});
test('different survey spacings preserve slope, and submerged relief stays below the lake',()=>{
  const elevation=(x,z)=>.25*x-.25*z-700;
  const field=build(T,{bounds,elevation},true);
  const lake=build(T,{bounds,elevation,waterLevel:0},true);
  const [a,b]=sample(field);
  assert.ok(a<110&&b>145&&Math.abs(a+b-255)<=1);
  assert.deepEqual(sample(lake),[128,128,0,128]);
  field.tex.dispose();lake.tex.dispose();
});
test('missing and non-finite survey data preserve the direct path',()=>{
  for(const world of [{},{bounds},{bounds,elevation:()=>NaN},{bounds:{...bounds,maxX:-1600},height:()=>1}])
    assert.equal(build(T,world,true),null);
});

test('mist samples the survey floor to a fraction of a metre, including flooded valleys',()=>{
  for(const small of [false,true]){
    const world={bounds,waterLevel:10,elevation:(x,z)=>x*.24+.54*z+170};
    const map=build(T,world,small);
    const tex=map.uniforms.basinHeight.value;
    const {data,width:n,height}=tex.image;
    assert.equal(tex.format,T.RGBAFormat);
    assert.equal(n,height);
    assert.equal(n,small?160:288);
    assert.equal(tex.minFilter,T.LinearMipmapLinearFilter);
    assert(tex.generateMipmaps);
    const [min,span]=map.uniforms.basinRange.value.toArray();
    const decode=k=>min+span*(data[k]*256+data[k+1])/65535;
    for(let j=0;j<n;j+=5)for(let i=0;i<n;i+=3){
      const x=-1600+3200*(i+.5)/n,z=-800+1600*(j+.5)/n;
      const ground=Math.max(world.waterLevel,world.elevation(x,z));
      assert.ok(Math.abs(decode(4*(j*n+i))-ground)<.011);
    }
    let disposed=0;
    for(const t of [tex,map.tex])t.addEventListener('dispose',()=>disposed++);
    map.dispose();
    assert.equal(disposed,2);
  }
});
test('an elevated plateau retains its absolute altitude with zero relief',()=>{
  const map=build(T,{bounds,height:()=>1814.5},true);
  assert.deepEqual(map.uniforms.basinRange.value.toArray(),[1814.5,1]);
  assert(map.uniforms.basinHeight.value.image.data.every((x,i)=>i%4===2?x===255:x===0));
  map.dispose();
});

function exposureAt(map,u=.5,v=.5){
  const {data,width:n}=map.uniforms.basinHeight.value.image;
  const k=4*(Math.floor(u*n)+n*Math.floor(v*n));
  return [data[k+2]/255,data[k+3]/255];
}
test('the light passes through an off-axis col, using metres on a rectangular grid',()=>{
  for(const small of [true,false]){
    const sunDirection=new T.Vector3(1,.14,.45).normalize();
    const sample=(gap)=>{
      const elevation=(x,z)=>x>270&&x<402&&Math.abs(z-.45*x)>gap?172:0;
      const map=build(T,{bounds,sunDirection,elevation},small);
      const light=exposureAt(map);
      map.dispose();
      return light;
    };
    // At this azimuth neither east nor north-east looks through the col.
    assert.equal(sample(48)[0],1);
    assert.equal(sample(-1)[0],0);
  }
});
test('opposite cliffs return light when the facing wall can see the sun',()=>{
  const read=sign=>{
    const sunDirection=new T.Vector3(sign,.16,0).normalize();
    const map=build(T,{bounds,sunDirection,height:x=>Math.max(0,-x-51)*.9},true);
    const light=exposureAt(map);
    map.dispose();
    return light;
  };
  const [morning,lit]=read(1),[evening,dark]=read(-1);
  assert.equal(morning,1);
  assert.equal(evening,0);
  assert.ok(lit>.37&&dark===0);
});
test('submerged hills never block sunlight and a vertical sun stays visible',()=>{
  for(const sunDirection of [new T.Vector3(1,.14,0).normalize(),new T.Vector3(0,1,0)]){
    const map=build(T,{bounds,waterLevel:8,sunDirection,height:x=>-40+33*Math.sin(x*.02)},true);
    assert.deepEqual(exposureAt(map),[1,0]);
    map.dispose();
  }
});
test('a reservoir does not flatten the valley below its dam',()=>{
  for(const region of ['surry','dixville']){
    const elevation=x=>x<0?113:128;
    const height=x=>x<0?152.49:x<100?152.33:elevation(x);
    const map=build(T,{region,bounds,waterLevel:152.33,elevation,height},true);
    const {data,width:n}=map.uniforms.basinHeight.value.image;
    const [lo,range]=map.uniforms.basinRange.value.toArray();
    const level=i=>lo+range*(256*data[4*i]+data[4*i+1])/65535;
    assert.ok(Math.abs(level(0)-152.49)<.001);
    assert.equal(level(n-1),128);
    assert.equal(data[3],0);
    assert.ok(data[4*n/2+3]>=128);
    assert.ok(data[4*n-1]>=128);
    map.dispose();
  }
});
