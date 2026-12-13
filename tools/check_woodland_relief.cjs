// Exercise the actual canopy geometry and the terrain-aware stand attributes.
const test=require('node:test'),assert=require('node:assert/strict');
const T=require('../game/three.min.js');
global.window=global;
require('../game/woodland.js');
require('../game/stand-depth.js');
require('../game/landscape-canopy.js');
require('../game/distant-scenery.js');
global.aerieCanopyProfile=()=>({landAt:()=>1});

test('only the two central upright sections get a separate stem segment',()=>{
  const g=aerieWoodland.geometry(T);
  const {position,section,uv}=g.attributes;
  const slices=new Map();
  for(let j=0;j<position.count;j++){
    const axis=section.getX(j),k=section.getY(j),id=axis*6+k;
    slices.set(id,(slices.get(id)||0)+1);
    const row=axis===2?position.getZ(j):position.getY(j);
    assert.ok(Math.abs(uv.getY(j)-(.5-.5*row))<1e-6);
  }
  assert.equal(slices.size,18);
  for(const [id,n] of slices)assert.equal(n,id>=12?5:[2,3,8,9].includes(id)?10:8);
  // Each horizontal section has a centre vertex at the leader.
  for(let slice=0;slice<6;slice++){
    const centre=[];
    for(let j=0;j<position.count;j++)if(section.getX(j)===2&&section.getY(j)===slice&&
      position.getX(j)===0&&position.getZ(j)===0)centre.push(j);
    assert.equal(centre.length,1);
    assert.equal(uv.getX(centre[0]),.5);
    assert.equal(uv.getY(centre[0]),.5);
    assert.equal([...g.index.array].filter(k=>k===centre[0]).length,4);
  }
  for(let j=0;j<g.index.count;j+=3){
    const [a,b,c]=[0,1,2].map(i=>new T.Vector3().fromBufferAttribute(position,g.index.getX(j+i)));
    assert.ok(new T.Triangle(a,b,c).getArea()>0);
  }
  g.dispose();
});

function tree(slope,solarX,x,width=10,h=18,inspect=false,renderCheck=null,touch=true){
  const scene=new T.Scene(),height=X=>120+(X-x)*slope;
  // Suppress optional infill so this test sees just the measured root.
  const world={region:'canyon',height};
  const survey={closureAt:()=>.92,heightAt:()=>18,lightAt:()=>.8,
    addInBlock(left,top,right,bottom,contains,append){
      if(x>=left&&x<right&&top===0)append(x,height(x),160,h,width,true,true,false,'spruce',true);
    }};
  const params={landscapeSun:{value:new T.Vector3(solarX,.25,0).normalize()},
    landscapeStation:{value:new T.Vector3()}};
  const canopy=makeLandscapeCanopy(T,scene,world,params,'',touch,[null,null],survey);
  canopy.update({position:new T.Vector3(x,150,160)});
  const crowns=scene.getObjectByName('Photographed forest crowns');
  assert.equal(crowns.geometry.instanceCount,1);
  if(renderCheck)renderCheck(canopy,crowns);
  const horizon=crowns.geometry.attributes.standExposure.getZ(0);
  const aspect=crowns.geometry.attributes.standExposure.getW(0);
  assert.ok(Number.isFinite(aspect)&&Math.abs(aspect)<=1);
  if(slope)assert.equal(Math.sign(aspect),-Math.sign(slope*solarX));
  const {treeRoot,crownSize}=crowns.geometry.attributes;
  const specimen=[treeRoot.getX(0),treeRoot.getY(0),treeRoot.getZ(0),crownSize.getX(0),crownSize.getZ(0)];
  canopy.dispose();
  return inspect?specimen:horizon;
}

test('culled blocks retain roots and render again for the next camera',()=>{
  for(const touch of [false,true])tree(0,1,160,10,18,false,(canopy,mesh)=>{
    const geo=mesh.geometry;
    const draw=d=>{
      mesh.onBeforeRender(null,null,{position:new T.Vector3(160+d,120,160)});
      return geo.drawRange.count;
    };
    assert.equal(draw(.90*canopy.reach),Infinity);
    assert.equal(draw(.93*canopy.reach),0);
    const roots=[];
    canopy.visit(0,0,320,320,(x,y,z)=>roots.push([x,y,z]));
    assert.deepEqual(roots,[[160,120,160]]);
    assert.equal(geo.instanceCount,1);
    assert.equal(draw(42),Infinity);
    // Even the slowest outer fade is below the minimum leaf cut at this range.
    for(let i=0;i<=100;i++){
      const phase=i/100,inner=.57+.07*phase,outer=.86+.11*phase;
      assert.ok(1-T.MathUtils.smoothstep(.92,inner,outer)<.096);
    }
  },touch);
});

test('ground under the neighbouring crown changes its shadow, including across block edges',()=>{
  for(const edge of [0.1,159,319.9])for(const sign of [-1,1]){
    const down=tree(-sign*.7,sign,edge),level=tree(0,sign,edge),up=tree(sign*.7,sign,edge);
    assert.ok(down<level&&level<up);
    assert.ok(Math.abs(level-.875)<1e-5);
    assert.ok(Number.isFinite(tree(sign*.6,sign,edge,40)));
  }
});

test('infill respects river channels and lake level even when the wet mask is missing',()=>{
  const survey={heightAt:()=>19,closureAt:()=>.9},points=[];
  const world={region:'labrador',height:x=>x<50?4:10,waterLevel:4,channelWater:(x,z)=>z<60?11:null};
  addStandInterior(world,survey,0,0,160,false,[],(x,y,z)=>points.push([x,y,z]));
  assert.ok(points.length>20);
  assert.ok(points.every(([x,y,z])=>x>=50&&z>=60&&y>4));
});

test('distant foliage follows the season without adding a texture or changing a root',()=>{
  const survey={heightAt:()=>21,closureAt:()=>.84};
  for(const touch of [false,true]){
    const snapshots=[];
    for(const region of ['dixville','winnipesaukee']){
      const group=new T.Group(),world={region,height:()=>37};
      const result=aerieDistanceScenery.addStands(T,group,world,[0,0,372,372],survey,{},touch);
      const {material,tips}=result;
      assert.equal(!!material.defines.AUTUMN_CANOPY,region==='dixville');
      assert.equal((material.fragmentShader.match(/uniform sampler2D/g)||[]).length,1);
      const start=material.fragmentShader.indexOf('vec3 standSurface(');
      assert.ok(start>=0);
      const patch=material.fragmentShader.slice(start,material.fragmentShader.indexOf('vec3 woodedSlope(',start));
      assert.ok(aerieDistanceScenery.slopeSource.includes(patch));
      assert.doesNotMatch(patch,/gl_FragCoord|cameraPosition|discard/);
      const roots=[];
      for(const obj of group.children){
        const root=obj.geometry.attributes.standRoot;
        if(root)roots.push(...root.array);
        obj.geometry.dispose();
      }
      assert.ok(roots.length);
      snapshots.push(roots);
      material.dispose();tips.dispose();
    }
    assert.deepEqual(snapshots[0],snapshots[1]);
  }
});

test('Moosehead close shoots reuse the optional mature plate across tree batches',()=>{
  const source=require('node:fs').readFileSync(require.resolve('../game/moosehead-crowns.js'),'utf8');
  for(const touch of [false,true]){
    const window={aerieCanopyProfile:()=>({}),ATLAS_PROFILES:{moosehead:{water:314}},
      getCanopyWind:()=>({uniforms:{},glsl:''}),aerieCrownTransition:'',aerieCanopyBranchCoverage:''};
    require('node:vm').runInNewContext(source,{window,matchMedia:()=>({matches:touch})});
    const scene=new T.Scene(),requests=[];
    scene.material={uniforms:{aerial:{},ranges:{},terrainLight:{}}};
    class Loader {
      load(url,ready){const texture=new T.Texture();requests.push({url,ready,texture});return texture;}
    }
    const crowns=window.mooseheadCrowns({...T,TextureLoader:Loader},scene,{value:0});
    const mats=[crowns.material(true),crowns.material(false,true),crowns.material(false,false,true)];
    assert.equal(requests.length,2);
    assert.equal(requests[1].url,touch?'moosehead-mature-crowns-mobile.webp':'moosehead-mature-crowns.webp');
    for(const mat of mats){
      assert.equal(mat.uniforms.matureReady.value,0);
      assert.equal(mat.uniforms.maturePlate.value,requests[1].texture);
      assert.match(mat.fragmentShader,/nearView=matureReady\*/);
      assert.match(mat.fragmentShader,/textureGrad\(maturePlate/);
    }
    requests[1].ready();
    for(const mat of mats){assert.equal(mat.uniforms.matureReady.value,1);mat.dispose();}
    for(const req of requests)req.texture.dispose();
  }
});

test('a distant stand tapers into clearings and leaves the opening empty',()=>{
  const group=new T.Group(),survey={heightAt:(x,z)=>x===129&&z===129?0:20,closureAt:()=>1};
  const world={region:'labrador',height:()=>33};
  const result=aerieDistanceScenery.addStands(T,group,world,[0,0,258,258],survey,{},false);
  const {position,crownHeight}=group.children[0].geometry.attributes;
  let full=0,edge=0;
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),z=position.getZ(i),h=crownHeight.getX(i);
    assert.ok(x!==129||z!==129);
    if(x===86&&z===129){assert.ok(h>0&&h<10);edge++;}
    if(x===43&&z===43){assert.ok(h>15);full++;}
  }
  assert.equal(full,1);assert.equal(edge,1);
  for(const o of group.children)o.geometry.dispose();
  result.material.dispose();result.tips.dispose();
});


test('short spruce vary by root and keep the same scan when daylight changes',()=>{
  const scans=new Set();
  for(let x=2;x<300;x+=13){
    const root=tree(0,1,x,4,7,true);
    assert.deepEqual(root.slice(0,4),[x,120,160,7]);
    assert.deepEqual(root,tree(0,-1,x,4,7,true));
    scans.add(root[4]);
  }
  assert.deepEqual([...scans].sort(),[4,5,6]);
});

test('inferred forest groups follow terrain across block edges and keep measured peaks fixed',()=>{
  const measured=[[319,120,100,16],[321,120,100,19]];
  function collect(offset,side){
    const scene=new T.Scene();
    const survey={closureAt:()=>.89,heightAt:()=>17,lightAt:()=>.85,
      addInBlock(l,t,r,b,contains,append){
        for(const [x,y,z,h] of measured)if(x>=l&&x<r&&z>=t&&z<b)
          append(x,y,z,h,9,true,true,false,null,true);
        for(let x=6;x<640;x+=12)if(x>=l&&x<r&&t===0)
          append(x,120,132,18,10,false,true,false,null,false);
      }};
    // Suppress additional infill outside the synthetic transect.
    const world={region:'moosehead',height:()=>120,blockVegetationAt:()=>true};
    const params={landscapeSun:{value:new T.Vector3(side,.25,0).normalize()},
      landscapeStation:{value:new T.Vector3()}};
    const canopy=makeLandscapeCanopy(T,scene,world,params,'',true,[null,null],survey);
    const move=x=>canopy.update({position:new T.Vector3(x,155,160)});
    move(offset);move(3000);move(320);
    const trees=[];
    canopy.visit(0,0,640,320,(...tree)=>trees.push(tree));
    canopy.dispose();
    return trees.sort((a,b)=>a[0]-b[0]);
  }
  const rows=collect(3,1);
  assert.deepEqual(collect(632,-1),rows);
  assert.deepEqual(rows.filter(r=>r[2]===100).map(t=>t.slice(0,4)),measured);
  const fill=rows.filter(t=>t[2]===132);
  assert.equal(fill.length,53);
  assert.ok(fill.every(([x,y,z,h,w])=>y===120&&h>12&&h<22&&w>0));
  assert.ok(fill.some(t=>t[5]<4)&&fill.some(t=>t[5]>=4));
  assert.ok(new Set(fill.map(t=>Math.round(t[3]))).size>=4);
});

test('inferred conifers keep a leader above their skirt without narrowing survey measurements',()=>{
  for(const region of ['labrador','yosemite','moosehead']){
    const survey={closureAt:()=>1,heightAt:()=>13,lightAt:()=>.7,
      addInBlock(left,top,right,bottom,contains,append){
        if(left!==0||top!==0)return;
        for(let x=5;x<320;x+=10){
          append(x,80,50,6,4.3,true,true);
          append(x,80,80,20,13,true,true);
          append(x,80,110,10,10,true,true,false,'spruce',true);
        }
      }};
    const scene=new T.Scene(),world={region,height:()=>80,blockVegetationAt:()=>true};
    const params={landscapeSun:{value:new T.Vector3(1,.25,0).normalize()},
      landscapeStation:{value:new T.Vector3()}};
    const forest=makeLandscapeCanopy(T,scene,world,params,'',true,[null,null],survey);
    const collect=()=>{
      forest.update({position:new T.Vector3(160,110,110)});
      const trees=[];
      forest.visit(0,0,320,320,(...row)=>trees.push(row));
      return trees;
    };
    const all=collect();
    assert.equal(all.length,96);
    for(const z of [50,80,110]){
      const sample=all.filter(t=>t[2]===z&&t[5]>=4);
      assert.ok(sample.length>=5);
      for(const [x,y,z,h,w,id] of sample){
        if(z===110){
          assert.equal(h,10);
          assert.ok(Math.abs(w-12.3)<1e-5);
        }else{
          const cap=(region==='labrador'?.56:.75)+(id>=6?.09:0)+.09;
          assert.ok(w>0&&w<=h*cap);
        }
      }
    }
    forest.update({position:new T.Vector3(2900,110,110)});
    assert.deepEqual(all,collect());
    forest.dispose();
  }
});

test('near branches follow survey roots across a tile boundary and fall back to the scan',()=>{
  for(const touch of [false,true]){
    const roots=[[319,120,100,15],[321,120,100,19]];
    const scene=new T.Scene(), batches=[];
    const world={region:'moosehead',height:()=>120,blockVegetationAt:()=>true,
      approachCanopy:{group:{visible:true},branches:(rows,radius)=>batches.push({rows,radius})}};
    const survey={closureAt:()=>.83,heightAt:()=>18,lightAt:()=>.85,
      addInBlock(l,t,r,b,contains,add){
        for(const [x,y,z,h] of roots)if(x>=l&&x<r&&z>=t&&z<b)
          add(x,y,z,h,8,true,true,false,null,true);
        // Native trees already have a close representation.
        if(l===0&&t===0)add(310,120,98,16,7,true,false,true);
      }};
    const params={landscapeSun:{value:new T.Vector3(1,.25,0).normalize()},landscapeStation:{value:new T.Vector3()}};
    const forest=makeLandscapeCanopy(T,scene,world,params,'',touch,[null,null],survey);
    const move=x=>forest.update({position:new T.Vector3(x,130,100)});
    move(318);
    const extra=[],all=[];
    forest.visit(300,90,340,110,(...row)=>extra.push(row.slice(0,4)),true);
    forest.visit(300,90,340,110,(x)=>all.push(x));
    assert.deepEqual(extra,roots);
    assert.deepEqual(all.sort((a,b)=>a-b),[310,319,321]);
    const first=batches[0];
    assert.deepEqual(first.rows.map(row=>row.slice(0,4)),roots);
    const uniforms=scene.getObjectByName('Photographed forest crowns').material.uniforms;
    assert.equal(uniforms.branchRadius.value,first.radius);
    assert.equal(first.radius,touch?36:56);
    move(320);
    assert.equal(batches.length,1);
    move(326);
    assert.deepEqual(batches.at(-1),first);
    world.approachCanopy.group.visible=false;
    move(326);
    assert.equal(uniforms.branchRadius.value,0);
    world.approachCanopy.group.visible=true;
    move(326);
    assert.equal(uniforms.branchRadius.value,first.radius);
    move(600);
    assert.deepEqual(batches.at(-1).rows,[]);
    move(318);
    assert.deepEqual(batches.at(-1),first);
    forest.dispose();
  }
});

test('far crowns stay on surveyed dry land and keep their roots across distance changes',()=>{
  for(const touch of [false,true]){
    const group=new T.Group(),survey={heightAt:()=>18,closureAt:(x,z)=>z>310?0:.94};
    const world={region:'surry',height:(x,z)=>100+x*.05,waterLevel:90,
      channelWater:(x,z)=>z<65?103:null,glacierDistance:x=>x-410,
      blockVegetationAt:x=>x<65,buildings:{clearance:(x,z)=>x>101&&x<180?200:-Infinity}};
    const result=aerieDistanceScenery.addStands(T,group,world,[0,0,520,520],survey,{},touch);
    const tiles=group.children.filter(o=>o.name==='Surveyed stand crowns');
    assert.ok(tiles.length);
    const move=x=>result.update({position:new T.Vector3(x,165,160)});
    for(const o of tiles){
      const attr=o.geometry.attributes.standRoot;
      assert.ok(attr.count>20);
      for(let j=0;j<attr.count;j++){
        const x=attr.getX(j),z=attr.getZ(j);
        const sphere=o.geometry.boundingSphere;
        assert.ok(sphere.center.distanceTo(new T.Vector3(x,attr.getY(j),z))+64<=sphere.radius+1e-5);
        assert.ok(x>=65&&x<=410&&(x<=101||x>=180)&&z>=65&&z<=310);
        assert.ok(Math.abs(attr.getY(j)-world.height(x,z))<1e-4);
        assert.ok(attr.getW(j)>0&&attr.getW(j)<=18);
      }
      const copy=attr.array.slice();
      move(1700);assert.equal(o.visible,true);
      move(12000);assert.equal(o.visible,false);
      move(1700);assert.equal(o.visible,true);
      assert.deepEqual(attr.array,copy);
    }
    for(const mesh of group.children)mesh.geometry.dispose();
    result.material.dispose();result.tips.dispose();
  }
});

test('dry canyon and absent survey leave the distant canopy empty',()=>{
  for(const [region,survey] of [['canyon',{}],['alaska',null]]){
    const group=new T.Group();
    assert.equal(aerieDistanceScenery.addStands(T,group,{region},[0,0,100,100],survey,{},false).triangles,0);
    assert.equal(group.children.length,0);
  }
});

test('solar transects follow a neighbouring leader across a tile boundary',()=>{
  function trace(direction,obstruction){
    const scene=new T.Scene();
    // Suppress inferred stems. Make both measured crowns the same height
    // and put the caster in the next tile, just off the recipient's axis.
    const world={region:'canyon',height:()=>110};
    const survey={closureAt:()=>0,heightAt:()=>0,lightAt:()=>1,
      addInBlock(left,top,right,bottom,contains,append){
        if(top!==0)return;
        if(left===0)append(315,110,105,20,14,false,true,false,'maple',true);
        if(left===320&&obstruction)append(327,110,108.36,20,7,false,true,false,'maple',true);
      }};
    const params={landscapeSun:{value:new T.Vector3(direction,.25,0).normalize()},
      landscapeStation:{value:new T.Vector3()}};
    const canopy=makeLandscapeCanopy(T,scene,world,params,'',true,[null,null],survey);
    const read=()=>{
      const root=scene.children.find(o=>o.geometry?.attributes.treeRoot?.getX(0)===315);
      const {solarLine,skyline}=root.geometry.attributes;
      assert.equal(skyline.normalized,true);
      const covered=direction>0?0:3;
      for(let i=0;i<4;i++){
        if(obstruction&&i===covered)assert.ok(skyline.array[i]>0);
        else assert.equal(skyline.array[i],0);
      }
      return [...solarLine.array];
    };
    const move=x=>canopy.update({position:new T.Vector3(x,145,105)});
    move(279);const rays=read();
    move(370);assert.deepEqual(read(),rays);
    move(-2180);move(315);assert.deepEqual(read(),rays);
    canopy.dispose();return rays;
  }
  assert.deepEqual(trace(1,false),[0,0,0]);
  assert.deepEqual(trace(-1,true),[0,0,0]);
  const [left,centre,right]=trace(1,true);
  assert.equal(left,0);assert.equal(centre,0);
  assert.ok(Math.abs(right-.85)<.0001);
});

test('only matched spruce retire at the surveyed crown, including a stationary landscape switch',()=>{
  const window={getCanopyWind:()=>({glsl:'',uniforms:{}}),firAsset:{variants:[{
    height:15,width:5,positions:[0,0,0,1,0,0,0,1,0],normals:[0,0,1,0,0,1,0,0,1],
    uv:[0,0,1,0,0,1],indices:[0,1,2],farViews:[]
  }]}};
  const source=require('node:fs').readFileSync(require.resolve('../game/forest.js'),'utf8');
  require('node:vm').runInNewContext(source,{window,matchMedia:()=>({matches:false})});
  const three={...T,TextureLoader:class{load(){return new T.Texture();}}};
  const scene=new T.Scene(),eye=new T.Vector3(0,8,0);
  const trees=[200,204,50].map(x=>({x,y:0,z:0,height:15,width:6}));
  const world={region:'yosemite',trees,spawn:eye,height:()=>0,
    treeGrid:{size:320,cell:()=>0,cells:new Map([[0,[trees[0],trees[2]]]])}};
  const update=window.addForest(three,scene,world);
  const stand=scene.children.find(m=>m.name==='Surveyed spruce stand');
  const {rootPosition,promoted}=stand.geometry.attributes;
  assert.match(stand.material.vertexShader,/farTaper=vec3\(uv/);
  assert.doesNotMatch(stand.material.vertexShader,/modelWeight=max\(modelWeight,smoothstep\(\.76/);
  assert.match(stand.material.fragmentShader,/farTaper.z > .*coverage/);
  const range=x=>promoted.getX(Array.from({length:rootPosition.count},(_,i)=>rootPosition.getX(i)).indexOf(x));
  assert.deepEqual([200,204,50].map(range),[390,390,390]);
  const params={landscapeSun:{value:new T.Vector3(1,.5,0)},landscapeStation:{value:new T.Vector3()}};
  world.landscape={woodland:makeLandscapeCanopy(T,scene,world,params,'',true,[null,null],null)};
  update(eye,1);
  assert.deepEqual([200,204,50].map(range),[0,390,126]);
  world.landscape=null;
  update(eye,2);
  assert.deepEqual([200,204,50].map(range),[390,390,390]);
});

test('the section footprint maps to the same texel distance on every scan axis',()=>{
  const g=aerieWoodland.geometry(T);
  const {position,uv}=g.attributes;
  for(const width of [2304,1152]){
    const texelsPerCell=width/12;
    const scanWidth=texelsPerCell*184/192;
    const material=aerieWoodland.material(T,{region:'yosemite'},
      {landscapeStation:{value:new T.Vector3()}},'',[{image:{width}},null],900,false);
    const shader=material.fragmentShader;
    assert.equal(material.alphaToCoverage,false);
    assert.match(shader,/textureLod\(woodlandColour,sampleUV,level\)/);
    assert.match(shader,/textureLod\(woodlandNormals,sampleUV,level\)/);
    assert.doesNotMatch(shader,/fwidth\(tierY\)|dFd[xy]\(branch\)/);
    const radius=scanWidth/2;
    for(let i=0;i<g.index.count;i+=3){
      const ids=[0,1,2].map(j=>g.index.getX(i+j));
      for(let j=0;j<3;j++){
        const a=ids[j],b=ids[(j+1)%3];
        const distance=(V,attr)=>new V().fromBufferAttribute(attr,a).distanceTo(new V().fromBufferAttribute(attr,b));
        assert.ok(Math.abs(radius*distance(T.Vector3,position)-scanWidth*distance(T.Vector2,uv))<.00002);
      }
    }
    material.dispose();
  }
  g.dispose();
});

test('fir and pine fan centres follow the bent limb through to the bud',()=>{
  require('../game/approach-botany.js');
  for(const form of ['fir','pine'])for(const close of [false,true])for(let id=0;id<3;id++){
    const g=makeApproachSpecimen(T,form,id,false,close);
    const {position,uv,organ}=g.attributes;
    const point=i=>new T.Vector3().fromBufferAttribute(position,i);
    const middle=(i,j)=>point(i).lerp(point(j),.5);
    let i=6*16,limbs=0;
    while(i<position.count){
      const root=middle(i,i+2),joint=middle(i+5,i+7);
      const tip=point(i+14).add(point(i+15)).add(point(i+16)).multiplyScalar(1/3);
      const segments=[new T.Line3(root,joint),new T.Line3(joint,tip)];
      i+=18;limbs++;
      const fans=close?5:3;
      for(let k=0;k<fans;k++,i+=9){
        const attachment=point(i+1);
        assert.ok(segments.some(line=>line.closestPointToPoint(attachment,true,new T.Vector3()).distanceTo(attachment)<.00001));
        assert.equal(uv.getY(i+1),0);
        assert.equal(uv.getY(i+7),1);
        assert.ok(organ.getX(i+1)<2);
        if(k===fans-1)assert.ok(point(i+7).y>tip.y);
      }
    }
    assert.equal(i,position.count);
    assert.ok(limbs>=35);
    g.dispose();
  }
});

test('spray tilt follows the crown radius while twig ends follow the measured height',()=>{
  require('../game/approach-botany.js');
  for(const form of ['pine','fir','broad','shrub','fern','sedge','stone']){
    for(let variant=0;variant<3;variant++){
      const g=makeApproachSpecimen(T,form,variant,true);
      const {position,normal,organ,sprayRoll}=g.attributes;
      assert.equal(sprayRoll.count,position.count);
      const woody=['pine','fir','broad','shrub'].includes(form);
      const radius=form==='fir'||form==='pine'?1.5:4,height=15;
      const y=i=>height*position.getY(i)+(radius-height)*sprayRoll.getY(i);
      let fans=0;
      for(let i=0;i<position.count;){
        if(!woody||organ.getX(i)===12){
          assert.deepEqual(new T.Vector3().fromBufferAttribute(sprayRoll,i).toArray(),[0,0,0]);
          i++;
          continue;
        }
        for(const k of [i+1,i+7])assert.ok(Math.abs(y(k)-position.getY(k)*height)<.00001);
        for(let k=i;k<i+9;k+=3){
          const width=radius*Math.hypot(position.getX(k+2)-position.getX(k),position.getZ(k+2)-position.getZ(k));
          const rise=radius*(position.getY(k+2)-position.getY(k));
          assert.ok(Math.abs(y(k+2)-y(k)-rise)<.00001);
          assert.ok(Math.abs(rise)<width*1.32);
        }
        for(let j=i;j<i+9;j++){
          const ratio=radius/height;
          const n=new T.Vector3(normal.getX(j)+(ratio-1)*sprayRoll.getX(j),
            normal.getY(j)*ratio,normal.getZ(j)+(ratio-1)*sprayRoll.getZ(j));
          assert.ok(Number.isFinite(n.length())&&n.length()>.00001&&n.y>=0);
        }
        i+=9;fans++;
      }
      assert.equal(fans>0,woody);
      g.dispose();
    }
  }
});

test('terminal and side clusters grow from the actual hardwood twig in both seasons',()=>{
  require('../game/approach-botany.js');
  for(const autumn of [false,true])for(const form of ['broad','shrub'])for(let id=0;id<3;id++){
    const g=makeApproachSpecimen(T,form,id,autumn);
    const {position,organ}=g.attributes;
    const point=i=>new T.Vector3().fromBufferAttribute(position,i);
    let twigs=0;
    for(let i=0;i<position.count;){
      if(organ.getX(i)===12){i++;continue;}
      // The four-sided twig ends in two rings of five vertices each.
      const a=point(i-10).lerp(point(i-8),.5),b=point(i-5).lerp(point(i-3),.5);
      const twig=new T.Line3(a,b);
      const axes=[];
      do {
        const root=point(i+1),tip=point(i+7);
        assert.ok(twig.closestPointToPoint(root,true,new T.Vector3()).distanceTo(root)<1e-5);
        assert.ok(root.distanceTo(tip)>.05);
        axes.push(tip.sub(root).normalize());
        i+=9;
      }while(i<position.count&&organ.getX(i)!==12);
      assert.equal(axes.length,form==='broad'?3:2);
      assert.ok(axes.some(axis=>axis.dot(axes[0])<.99));
      twigs++;
    }
    assert.ok(twigs>=40);
    g.dispose();
  }
});

test('spruce keep survey indices through skipped rows, stand changes and a return flight',()=>{
  const window={getCanopyWind:()=>({glsl:'',uniforms:{}})};
  const context=require('node:vm').createContext({window,matchMedia:()=>({matches:true})});
  for(const file of ['fir-data','forest']){
    const source=require('node:fs').readFileSync(require.resolve('../game/'+file+'.js'),'utf8');
    require('node:vm').runInContext(source,context);
  }
  const three={...T,TextureLoader:class{load(){return new T.Texture();}}};
  const scene=new T.Scene(),eye=new T.Vector3(-42,10,0);
  const firTrees=[-42,NaN,1776,-47,1772,-45,1781].map((x,i)=>Object.freeze({
    x,z:0,y:Number.isFinite(x)?0:NaN,width:4+i,height:i===4?2:15,crownScale:.83
  }));
  const move=window.addForest(three,scene,{region:'alaska',trees:[],firTrees,spawn:eye});
  const stands=scene.children.filter(o=>o.name==='Surveyed spruce stand');
  const near=scene.children.filter(o=>o.isInstancedMesh);
  function snapshot(expected){
    const roots=[],local=[],details=[];
    for(const {geometry} of stands){
      const {rootPosition,promoted}=geometry.attributes;
      for(let i=0;i<promoted.count;i++)if(promoted.getX(i))roots.push(rootPosition.getX(i));
    }
    for(const mesh of near){
      for(let i=0;i<mesh.count;i++){
        const matrix=new T.Matrix4(),color=new T.Color();
        mesh.getMatrixAt(i,matrix);mesh.getColorAt(i,color);
        local.push(matrix.elements[12]);
        details.push([near.indexOf(mesh),matrix.elements,color.toArray()]);
      }
    }
    assert.deepEqual(roots.sort((a,b)=>a-b),expected);
    assert.deepEqual(local.sort((a,b)=>a-b),expected);
    return details;
  }
  const first=snapshot([-47,-45,-42]);
  move(new T.Vector3(1770,9,0),1);snapshot([1776,1781]);
  move(new T.Vector3(800,9,0),2);snapshot([]);
  move(eye,3);assert.deepEqual(snapshot([-47,-45,-42]),first);
});

test('hardwood forks meet their own trunk and lateral twigs in both seasons',()=>{
  require('../game/approach-botany.js');
  for(const form of ['broad','shrub'])for(let variant=0;variant<3;variant++){
    const summer=makeApproachSpecimen(T,form,variant,false);
    const autumn=makeApproachSpecimen(T,form,variant,true);
    const p=summer.attributes.position;
    assert.deepEqual(p.array,autumn.attributes.position.array);
    const point=i=>new T.Vector3().fromBufferAttribute(p,i);
    // A limb consists of two rings. Ignore the seam's duplicated vertex.
    let i=0;
    function limb(sides){
      const ring=()=>{
        const centre=new T.Vector3();
        for(let n=0;n<sides;n++)centre.add(point(i++));
        i++;
        return centre.divideScalar(sides);
      };
      return new T.Line3(ring(),ring());
    }
    const bush=form==='shrub',levels=bush?4:10;
    const spine=Array.from({length:levels},()=>limb(7));
    assert.ok(spine[0].start.y<0);
    for(let j=0;j<levels;j++){
      assert.ok(spine[j].end.y>spine[j].start.y);
      if(j)assert.ok(spine[j-1].end.distanceTo(spine[j].start)<1e-5);
    }
    const onBranch=(line,q)=>line.closestPointToPoint(q,true,new T.Vector3()).distanceTo(q)<1e-5;
    for(let j=0;j<2*levels;j++){
      const low=limb(5),high=limb(4);
      assert.ok(onBranch(spine[Math.floor(j/2)],low.start));
      assert.ok(low.end.distanceTo(high.start)<1e-5);
      for(let k=0;k<(bush?5:3);k++){
        const twig=limb(4);
        assert.ok(onBranch(high,twig.start));
        assert.ok(twig.end.y>twig.start.y);
        i+=9*(bush?2:3);
      }
    }
    assert.equal(i,p.count);
    summer.dispose();autumn.dispose();
  }
});

test('fallback crowns hand off at the outer range only and keep unmatched trees',()=>{
  for(const touch of [true,false]){
    const scene=new T.Scene(),material=new T.ShaderMaterial();
    Object.assign(material.userData,{surveyedFallback:true,canopyRoot:'root',landscapeCrownRoot:'root.xyz'});
    const geometry=new T.InstancedBufferGeometry();
    const roots=[[11,101,24,16],[15,102,25,4],[29,103,29,9],[30,103,29,9]];
    geometry.setAttribute('root',new T.InstancedBufferAttribute(new Float32Array(roots.flat()),4));
    scene.add(new T.Mesh(geometry,material));
    const trees=roots.slice(0,3).map(([x,y,z,height],i)=>({x,y,z,height,width:i===2?1:6,conifer:true}));
    const cell=(x,z)=>Math.floor(x/50)+':'+Math.floor(z/50);
    const treeGrid={cells:new Map([['0:0',trees]]),size:50,cell};
    const world={region:'yellowstone',treeGrid,height:()=>100};
    const params={landscapeSun:{value:new T.Vector3(1,.5,0).normalize()},landscapeStation:{value:new T.Vector3()}};
    const forest=makeLandscapeCanopy(T,scene,world,params,'',touch,[null,null],null);
    assert.deepEqual(Array.from(geometry.attributes.pairedCrown.array),[1,0,0,0]);
    assert.equal(material.userData.pairedCrownReach,forest.reach);
    for(const x of [12,5000,12]){
      forest.update({position:new T.Vector3(x,120,24)});
      const mesh=scene.getObjectByName('Photographed forest crowns');
      if(x===5000){assert.equal(mesh,undefined);continue;}
      assert.equal(mesh.geometry.instanceCount,1);
      const {treeRoot,crownSize}=mesh.geometry.attributes;
      assert.equal(treeRoot.getX(0),11);
      assert.equal(treeRoot.getY(0),101);
      assert.equal(crownSize.getX(0),16);
      // The native paired mode shrinks the inner scan. A fallback
      // instead remains fully sectioned up to the close tree mask.
      assert.ok(crownSize.getW(0)<.999);
    }
    forest.dispose();material.dispose();geometry.dispose();
  }
});
