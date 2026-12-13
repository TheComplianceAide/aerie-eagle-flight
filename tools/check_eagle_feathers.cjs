// Exercise the feather geometry on the flight skeleton. Camera and texture
// tests run in the browser. Here an opaque silhouette isolates the new vanes
// from the photographed contour and eliminates the need for a canvas library.
const assert=require('node:assert/strict');
const vm=require('node:vm'),path=require('node:path'),fs=require('node:fs');
const root=path.resolve(__dirname,'../game');
const T=require(path.join(root,'three.min.js'));
let finish;
class Loader {
  load(name,ready){
    const texture=new T.Texture();
    if(ready)finish=()=>ready(texture);
    return texture;
  }
}
const window={};
const document={createElement:()=>({getContext:()=>({
  drawImage(){},getImageData:(_x,_y,w,h)=>({data:new Uint8Array(w*h*4).fill(255)})
})})};
vm.runInNewContext(fs.readFileSync(path.join(root,'eagle.js'),'utf8'),{window,document});
const bird=window.makeEagle({...T,TextureLoader:Loader});
finish();
const mesh=bird.object.getObjectByName('Dorsal and ventral plumage');
const geo=mesh.geometry,idx=geo.index.array,attrs=geo.attributes;
const tail=geo.groups.find(g=>g.materialIndex===2);
const wings=geo.groups.find(g=>g.materialIndex===3);
assert.equal(tail.count,12*18*8*6);
const armCount=2*14*12*7,handCount=2*10*21*9;
assert.equal(wings.count,2*(14*11*6+10*20*8)*6);
assert.equal(geo.groups.reduce((n,g)=>n+g.count,0),idx.length);
const fan=idx[tail.start],first=idx[wings.start];
assert.equal(fan-first,armCount+handCount);
const primary=first+armCount;
const shaft=(side,i,j)=>primary+((side*10+i)*21+j)*9+4;
for(let i=first;i<fan;i++){
  assert.equal(attrs.bladeData.getW(i)>=2,i>=primary);
}
assert.equal(attrs.position.count-fan,12*19*9);
const bones=mesh.skeleton.bones;
for(let i=first;i<attrs.position.count;i++){
  let sum=0;
  for(let k=0;k<4;k++){
    const weight=attrs.skinWeight.array[4*i+k],bone=bones[attrs.skinIndex.array[4*i+k]];
    assert.ok(weight>=0&&bone);
    if(weight>0&&i<fan)assert.ok(!bone.name.startsWith('Rectrix'));
    if(weight>0&&i>=fan)assert.match(bone.name,/^(Rectrix |Tail base)/);
    sum+=weight;
  }
  assert.ok(Math.abs(sum-1)<1e-6);
}
const p=i=>mesh.getVertexPosition(i,new T.Vector3());
const tip=i=>p(fan+i*19*9+18*9+4);
function pose(air,bank=0){
  bird.update(0,0,false,0,bank,air);
  bird.object.updateMatrixWorld(true);
  mesh.skeleton.update();
  let minLength=1,maxLength=0;
  for(let i=0;i<12;i++){
    const length=tip(i).distanceTo(p(fan+i*19*9+4));
    minLength=Math.min(minLength,length);maxLength=Math.max(maxLength,length);
  }
  assert.ok(minLength>.204&&maxLength<.29,[minLength,maxLength]);
  for(let i=first;i<attrs.position.count;i++)assert.ok(Number.isFinite(p(i).lengthSq()));
  // A braking fan must stay feathered through most of its reach. Measure
  // across the shaft at two thirds length, before the rounded free ends.
  const across=tip(11).sub(tip(0)).normalize();
  for(let i=0;i<11;i++){
    const left=fan+i*19*9+12*9,right=left+19*9;
    assert.ok(p(right+4).sub(p(left+4)).dot(across)>0,'crossed shafts');
    assert.ok(p(left+8).sub(p(right)).dot(across)>0,'gap at two thirds span');
  }
  if(air.perchFold===1){
    // The aft tips of the secondaries extend into the tail in plan.
    // They should close with the arm, with no spikes beside the rump.
    for(let i=first;i<fan;i++)assert.ok(Math.abs(p(i).x)<.184,'unfolded vane '+i);
  }else{
    for(let side=0;side<2;side++)for(let i=0;i<10;i++){
      const at=j=>p(shaft(side,i,j));
      const span=at(0).distanceTo(at(20));
      assert.ok(span>.16&&span<.54,'primary length '+span);
      for(let j=0;j<=20;j++){
        const mid=shaft(side,i,j),width=p(mid-4).distanceTo(p(mid+4));
        assert.ok(width>.001&&width<.083,'stretched vane '+width);
        if(j)assert.ok(at(j).distanceTo(at(j-1))<.056,'unattached tip');
      }
      if(i<5)assert.ok(at(20).distanceTo(p(shaft(side,i+1,20)))>.019,'closed slot');
    }
  }
  return tip(0).distanceTo(tip(11));
}
const fast=pose({airspeed:28,tuck:.8}),cruise=pose({airspeed:17}),turn=pose({airspeed:17},.98);
const braking=pose({airspeed:9,perchFlare:1}),folded=pose({perchFold:1,perchGrip:1});
console.log({fast,cruise,turn,braking,folded});
assert.ok(folded<cruise&&fast<cruise&&cruise<turn&&turn<braking);

// Exercise recovery and drive on both hands with the opposite wing loaded.
for(const phase of [0,Math.PI/2,Math.PI,3*Math.PI/2])
  pose({phase,effort:1,airspeed:12,wingLoadLeft:.6,wingLoadRight:-.3},-.5);

// The contour atlas and the spread tail use different coordinates. Only
// their own meshes carry the inputs needed by each lighting calculation.
const contour=bird.object.getObjectByName('Individual crown, neck, mantle and wing feathers');
assert.equal(contour.material.defines.AERIE_CONTOUR_ATLAS,1);
assert.equal(mesh.material[tail.materialIndex].defines.AERIE_IVORY_FAN,1);
const fanUV=attrs.uv;
for(let i=tail.start;i<tail.start+tail.count;i++){
  const id=idx[i];
  assert.ok(fanUV.getX(id)>=0 && fanUV.getX(id)<=1);
  assert.ok(fanUV.getY(id)>=0 && fanUV.getY(id)<=1);
}
bird.object.traverse(obj=>{
  if(!obj.isMesh)return;
  for(const mat of [].concat(obj.material)){
    if(mat.defines?.AERIE_CONTOUR_ATLAS)assert.equal(obj,contour);
    if(mat.defines?.AERIE_IVORY_FAN)assert.equal(mat,mesh.material[tail.materialIndex]);
  }
});
