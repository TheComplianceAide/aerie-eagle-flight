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
