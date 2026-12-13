// Exercise selection and geometry allocation without loading any world assets.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const T=require('../game/three.min.js');
const src=fs.readFileSync(require.resolve('../game/canopy-stream.js'),'utf8');
function part(start,stop){
  const a=src.indexOf(start),b=src.indexOf(stop,a);
  assert.ok(a>=0&&b>a);
  return src.slice(a,b);
}
const rank=new Function('T','detailCamera','selected','capacity',
  part('const clamp =','const urlFor =')+
  'const detailEye=detailCamera.position,highLimit=100,midLimit=200;'+
  part('// A bank rolls','// After holding still')+
  'return [[...nearRoots],[...middleRoots]];');
function row(x,y,z,h=10,radius=2,lod=2){
  return {t:{x,y:y-.58*h,z,h,radius},d:Math.hypot(x,y,z),old:{lod}};
}
function lens(roll=0){
  const cam=new T.PerspectiveCamera(60,2,.1,1000);
  cam.rotation.z=roll;
  return cam;
}
test('a bank changes which crown fits the long axis of the frame',()=>{
  const a=row(30,0,-30),b=row(0,30,-30);
  for(const [roll,first] of [[0,a],[Math.PI/2,b],[-Math.PI/2,b]]){
    const [[front]]=rank(T,lens(roll),[a,b],[1,1]);
    assert.equal(front,first.t);
  }
});
test('a nearby hidden tree loses to a visible one',()=>{
  const a=row(0,0,10),b=row(0,0,-26);
  assert.equal(rank(T,lens(),[a,b],[1,1])[0][0],b.t);
});
test('size matters and a small motion preserves a tie',()=>{
  const a=row(0,0,-25),b=row(0,0,-26,10,2,0),c=row(0,0,-31,19,6);
  assert.equal(rank(T,lens(),[a,b],[1,1])[0][0],b.t);
  assert.equal(rank(T,lens(),[a,b,c],[1,1])[0][0],c.t);
});
test('detail tiers stay disjoint and within capacity',()=>{
  const rows=Array.from({length:100},(_,i)=>row(0,0,-10-i*.4));
  for(const caps of [[4,12],[4,20],[8,26],[10,64]]){
    const tiers=rank(T,lens(),rows,caps);
    assert.deepEqual(tiers.map(t=>t.length),caps);
    assert.equal(new Set(tiers.flat()).size,caps[0]+caps[1]);
  }
});
const createBatch=new Function('clamp','TAU',
  part('function createCrownBatch','window.makeCanopyStream')+'return createCrownBatch;')(
    (x,lo,hi)=>Math.min(hi,Math.max(lo,x)),2*Math.PI);
for(const [level,limit] of [[1,14],[2,52]]){
  test('tier '+level+' allocates on demand, reuses slots and releases idle geometry',()=>{
    const parent=new T.Group(), form={geometry:new T.BoxGeometry(),cell:2,r:[.3]};
    const batch=createBatch(T,{},parent,level,'test',[form],new T.ShaderMaterial(),new T.ShaderMaterial());
    const draw=(n,time)=>{
      for(let id=0;id<n;id++){
        const tree={id,x:id,y:0,z:-4,h:8,seed:1,env:new Uint8Array(45).fill(60),color:[.2,.4,.1],leafTone:.4};
        batch.queue.push({tree,form,record:id,low:0,high:1});
      }
      batch.finish(time);
      const seen=[];
      for(const child of parent.children){
        const image=child.material.uniforms.rootParameters.value.image;
        assert.ok(image.height<=limit);
        assert.equal(image.width,2);
        if(child.visible)for(let i=0;i<image.height;i++){
          const record=image.data[i*8+1];
          if(image.data[i*8+2]&&child.getVisibleAt(i))seen.push(record);
        }
      }
      assert.deepEqual(seen.sort((a,b)=>a-b),Array.from({length:n},(_,i)=>i));
    };
    draw(1,0);
    const sizes=()=>parent.children.map(c=>c.material.uniforms.rootParameters.value.image.height);
    assert.deepEqual(sizes(),[4]);
    draw(limit+6,100);
    assert.deepEqual(sizes(),[4,limit,4]);
    draw(2,200);
    draw(limit+6,500);
    assert.deepEqual(sizes(),[4,limit,4]);
    draw(0,600);
    assert.equal(batch.retireIdleChunk(800),false);
    assert.equal(batch.retireIdleChunk(13000),true);
    assert.equal(parent.children.length,2);
    draw(3,14000);
    batch.dispose();
    assert.equal(parent.children.length,0);
  });
}
