// Near trees use volume-fitted boughs and trunks. Distant crowns select an
// azimuth and elevation capture of the same tree as the eagle circles it.
// The survey selects nearby trees in spatial order. Small consecutive groups
// let the main and reflection cameras independently cull entire branch meshes.
// Each group shares the surveyed transforms, colors and native branch geometry.
window.aerieCrownTransition = `
  float crownDetail(float distanceToTree,float inner,float outer) {
    return 1.-smoothstep(inner,outer,distanceToTree);
  }
  float crownPixel(vec2 pixel) {
    return fract(dot(floor(pixel),vec2(.75487767,.5698403)));
  }
  // A tree between two forms gives up whole leaf clusters that travel with it.
  // A screen pattern reads as netting across the crown.
  float crownCluster(vec3 at) {
    // Turned, so the cell faces never line up with a crown card.
    vec3 p=mat3(.80,.48,-.36,-.60,.64,-.48,0.,.60,.80)*at;
    return fract(sin(dot(floor(p+.35*sin(p.yzx*3.1+p.zxy*1.7)),vec3(12.9898,78.233,37.719)))*4375.85);
  }`;
window.partitionSurveyCrowns=function(T,scene,source,label){
  const size=32,pool=[],matrix=new T.Matrix4(),sphere=new T.Sphere();
  const geometry=source.geometry;
  if(!geometry.boundingSphere)geometry.computeBoundingSphere();
  source.visible=false;
  function slice(attribute,start,end){
    const n=attribute.itemSize;
    return new T.InstancedBufferAttribute(attribute.array.subarray(start*n,end*n),n,attribute.normalized)
      .setUsage(T.DynamicDrawUsage);
  }
  function page(start){
    const end=Math.min(start+size,source.instanceMatrix.count);
    const g=new T.BufferGeometry();g.setIndex(geometry.index);
    const live=[];
    for(const [name,attribute] of Object.entries(geometry.attributes)){
      const attr=attribute.isInstancedBufferAttribute?slice(attribute,start,end):attribute;
      g.setAttribute(name,attr);if(attr!==attribute)live.push(attr);
    }
    const mesh=new T.InstancedMesh(g,source.material,end-start);
    mesh.instanceMatrix=slice(source.instanceMatrix,start,end);live.push(mesh.instanceMatrix);
    if(source.instanceColor){mesh.instanceColor=slice(source.instanceColor,start,end);live.push(mesh.instanceColor);}
    mesh.boundingSphere=new T.Sphere();mesh.name=label;scene.add(mesh);
    const result={mesh,live};pool.push(result);return result;
  }
  return ()=>{
    let used=0;
    for(let start=0;start<source.count;start+=size){
      const {mesh,live}=pool[used++]||page(start);
      mesh.count=Math.min(size,source.count-start);mesh.visible=true;mesh.boundingSphere.makeEmpty();
      for(let i=0;i<mesh.count;i++){
        source.getMatrixAt(start+i,matrix);
        sphere.copy(geometry.boundingSphere).applyMatrix4(matrix);
        sphere.radius=sphere.radius*1.25+1; // Allow swept needle tips and leaf motion.
        mesh.boundingSphere.union(sphere);
      }
      for(const attr of live)attr.needsUpdate=true;
    }
    for(let k=used;k<pool.length;k++)pool[k].mesh.visible=false;
  };
};
window.addForest = function addForest(THREE, scene, world) {
  let forest = world.firTrees || world.trees;
  if (!forest || !forest.length || !window.firAsset) return;
  // Moosehead's young fir sits after the surveyed list, so no surveyed stem
  // changes its model, turn or shade.
  if (world.youngFirs?.length) forest = forest.concat(world.youngFirs);
  const asset = window.firAsset;
  const wind=window.getCanopyWind(THREE,scene),squall=scene.userData.calderaCanopy;
  const mobile=matchMedia("(pointer: coarse)").matches;
  const sunlightSpan=(world.forestLightSpan || 8000).toFixed(1);
  const loader = new THREE.TextureLoader();
  function colorMap(path) {
    const map = loader.load(path);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  }
  const crown = colorMap(asset.nearTexture);
  const distant = colorMap(asset.farTexture);
  const nearMaterial = new THREE.MeshStandardMaterial({
    map: crown, alphaTest: .22, alphaToCoverage: true, roughness: 1,
    side: THREE.DoubleSide, metalness: 0
  });
  // A small movement at the ends of the boughs; the trunk remains anchored.
  const time = {value: 0};
  const observer = {value:new THREE.Vector3()};
  const lakeCrowns=world.region==='moosehead'?window.mooseheadCrowns(THREE,scene,time):null;
  const lakeFar=lakeCrowns?.material(true);
  nearMaterial.userData.canopyRoot="instanceMatrix[3].xyz";
  if(world.region==='moosehead')nearMaterial.userData.prepareRangeMap=true;
  nearMaterial.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,wind.uniforms,squall?.uniforms);
    shader.uniforms.firTime = time;
    shader.uniforms.surveyLight = {value:world.sunMask};
    shader.vertexShader = window.aerieWoodland.growthGLSL+(squall?.glsl||'')+wind.glsl+window.aerieCrownTransition+'\nattribute vec2 nearBand;varying float modelWeight;varying vec3 crownAt;uniform float firTime;uniform sampler2D surveyLight;varying float inSun;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float eyeRange=distance(cameraPosition,instanceMatrix[3].xyz+vec3(0.,nearBand.y*.5,0.));
       crownAt=position*2.+instanceMatrix[3].xyz*.37;
       modelWeight=crownDetail(eyeRange,nearBand.x*.78,nearBand.x);
       if(modelWeight<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
       inSun = texture2D(surveyLight,vec2(.5+instanceMatrix[3].x/${sunlightSpan},.5-instanceMatrix[3].z/${sunlightSpan})).r;
       ${squall?'inSun*=1.-.82*craterShade(instanceMatrix[3].xyz);':''}
       vec2 anchor=instanceMatrix[3].xz,front=plantFront(anchor),motion=plantMotion(anchor,front,firTime,.13);
       vec3 basisX=instanceMatrix[0].xyz,basisZ=instanceMatrix[2].xyz;
       float relativeHeight=clamp(length(instanceMatrix[1].xyz)*position.y/max(nearBand.y,.01),0.,1.);
       float spread=.26*nearBand.y/max(.01,length(basisX));
       transformed.xz=grownBranch(position.xz/spread,relativeHeight,crownHabit(anchor),1.)*spread;
       vec2 disp=length(instanceMatrix[1].xyz)*position.y*clamp(position.y*.085,0.,1.)*.22*motion;
       transformed.x+=dot(disp,basisX.xz)/max(.001,dot(basisX,basisX));
       transformed.z+=dot(disp,basisZ.xz)/max(.001,dot(basisZ,basisZ));
       float flutter=sin(firTime*2.8+dot(anchor,vec2(.014,.027))+dot(position.xz,vec2(2.1,1.3)));
       transformed.y+=length(position.xz)*(.006+.045*front.x)*flutter;`);
    shader.fragmentShader=window.aerieCrownTransition+'varying float modelWeight,inSun;varying vec3 crownAt;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\n if (modelWeight<=crownCluster(crownAt)) discard; diffuseColor.rgb *= mix(vec3(.47,.55,.65),vec3(.94,.98,.88),inSun);');
  };
  if(world.berteCanopyAir){
    const prepare=nearMaterial.onBeforeCompile;
    nearMaterial.onBeforeCompile=shader=>{prepare(shader);world.berteCanopyAir(shader,'standard');};
  }
  // Boughs and trunks at the lens open so the eagle stays in sight.
  window.aerieLens?.material(nearMaterial);
  const cellSize = 80;
  const cells = new Map();
  const key = (i,j) => (i+2000)*4096 + j+2000;
  const pseudo = n => (Math.sin(n*127.1+29.4)*43758.5453)%1 + 1;
  function random(n) {return pseudo(n)%1;}
  // The survey owns the roots for the life of the world. Keep cell entries
  // as survey indices instead of a second object per tree. Retain the original
  // precision for near transforms, including rotation before matrix conversion.
  const variants=new Uint16Array(forest.length),sizesByTree=new Float64Array(4*forest.length);
  const standIds=new Uint32Array(forest.length),slots=new Uint32Array(forest.length);
  const nearFlags=new Uint8Array(forest.length),standMasks=[];
  forest.forEach((tree,index) => {
    const h = tree.height;
    if (!(h > 3 && Number.isFinite(tree.y))) return;
    const i = Math.floor(tree.x/cellSize), j = Math.floor(tree.z/cellSize);
    const k = key(i,j);
    if (!cells.has(k)) cells.set(k,[]);
    const variantIndex = Math.min(asset.variants.length-1,Math.floor(random(index+3)*asset.variants.length));
    const variant = asset.variants[variantIndex];
    const sy = h / variant.height;
    const sx = tree.width ? tree.width*(tree.crownScale||1)/variant.width : sy*(.91+random(index+19)*.21);
    variants[index]=variantIndex;
    const offset=index*4;
    sizesByTree[offset]=sx;
    sizesByTree[offset+1]=sy;
    sizesByTree[offset+2]=random(index+51)*Math.PI*2;
    sizesByTree[offset+3]=.83+.25*random(index+97);
    cells.get(k).push(index);
  });
  // At a few pixels the scanned fir reads as a lime block on Crater's skyline.
  // Its far picture is narrowed to a point there.
  const spire=world.region==='crater';
  const farVertex = `
    ${spire?'varying vec2 farAt;':''}
    ${squall?.glsl||''}
    ${wind.glsl}
    uniform float firTime;
    attribute vec3 rootPosition;
    attribute vec4 dimensions;
    uniform vec4 uvCrops[8];
    uniform vec3 observer,sunDirection;
    uniform sampler2D surveyLight;
    uniform vec2 captureSizes[8];
    uniform vec3 captureCenters[8];
    varying vec2 uvFirst,uvMiddle,uvLast;
    varying vec3 farTaper;
    varying vec3 blend;
    varying vec3 tint;
    #include <fog_pars_vertex>
    void main(){
      float spin = dimensions.z;
      vec3 viewDir = normalize(cameraPosition-rootPosition-vec3(0.,dimensions.y*7.,0.));
      float yaw = (atan(viewDir.x,viewDir.z)-spin)*.63661977;
      int first=int(mod(floor(yaw),4.)),next=int(mod(floor(yaw)+1.,4.));
      float az=smoothstep(.20,.80,fract(yaw));
      float elevation=smoothstep(.28,.71,max(viewDir.y,0.));
      // Barycentric interpolation between three surrounding captures preserves
      // the silhouette as the eagle flies over, banks, or sees a lake reflection.
      int middle=az>elevation?next:first+4,last=next+4;
      blend=vec3(1.-max(az,elevation),abs(az-elevation),min(az,elevation));
      vec3 c=(blend.x*captureCenters[first]+blend.y*captureCenters[middle]+blend.z*captureCenters[last])*vec3(dimensions.x,dimensions.y,dimensions.x);
      c.xz = mat2(cos(spin),-sin(spin),sin(spin),cos(spin))*c.xz;
      vec3 right = normalize(vec3(viewDir.z,0.,-viewDir.x)+vec3(.00001,0.,0.));
      vec3 up = normalize(cross(viewDir,right));
      vec2 size = (blend.x*captureSizes[first]+blend.y*captureSizes[middle]+blend.z*captureSizes[last])*dimensions.xy;
      ${spire?`farAt=vec2(position.x,uv.y);
      // A skyline of equal trees reads as a fence: open gaps, gather clumps and
      // vary the heights, each tree still rooted where it was surveyed.
      float aerieSeed=fract(sin(dot(rootPosition.xz,vec2(12.9898,78.233)))*43758.5453);
      float aerieClump=sin(rootPosition.x*.061+1.9*sin(rootPosition.z*.023))*sin(rootPosition.z*.053+1.7*sin(rootPosition.x*.019));
      if(aerieSeed<.34-.62*aerieClump){gl_Position=vec4(2.,2.,2.,1.);return;}
      float aerieTall=max(.38,(.42+1.15*fract(aerieSeed*7.31))*(1.+.36*aerieClump));
      c*=aerieTall;size*=vec2(.76*mix(1.,aerieTall,.6),aerieTall);`:''}
      vec3 wp = rootPosition+c+right*(position.x*size.x)+up*(position.y*size.y);
      vec2 field=plantFront(rootPosition.xz),motion=plantMotion(rootPosition.xz,field,firTime,.13);
      wp.xz+=motion*.22*max(0.,wp.y-rootPosition.y)*uv.y;
      uvFirst=mix(uvCrops[first].xy,uvCrops[first].zw,uv);
      uvMiddle=mix(uvCrops[middle].xy,uvCrops[middle].zw,uv);
      uvLast=mix(uvCrops[last].xy,uvCrops[last].zw,uv);
      float localSun=texture2D(surveyLight,vec2(.5+rootPosition.x/${sunlightSpan},.5-rootPosition.z/${sunlightSpan})).r;
      float facing=dot(normalize(vec3(viewDir.x,max(.2,viewDir.y),viewDir.z)),sunDirection);
      tint=dimensions.w*mix(vec3(.47,.58,.67),vec3(.89,.98,.90)*(.92+.14*facing),localSun);
      ${squall?'tint*=mix(vec3(1.23,1.04,.76),vec3(.375,.50,.66),craterShade(rootPosition));':''}
      vec4 mvPosition=viewMatrix*vec4(wp,1.);
      gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
    }`;
  const farFragment = `
    ${spire?'varying vec2 farAt;':''}
    uniform sampler2D captures;
    varying vec2 uvFirst,uvMiddle,uvLast;
    varying vec3 farTaper;
    varying vec3 blend;
    varying vec3 tint;
    #include <common>
    #include <fog_pars_fragment>
    void main(){
      ${spire?'if(abs(farAt.x)>.04+.54*(1.-farAt.y))discard;':''}
      vec4 sampleA=texture2D(captures,uvFirst);
      vec4 sampleB=texture2D(captures,uvMiddle);
      vec4 sampleC=texture2D(captures,uvLast);
      vec3 weights=pow(blend,vec3(1.75));weights/=max(dot(weights,vec3(1.)),.0001);
      vec3 opacity=weights*vec3(sampleA.a,sampleB.a,sampleC.a);
      float coverage=opacity.x+opacity.y+opacity.z;
      // Retire the last photographed branches from the outside in.
      // Screen-space stippling here used to move across a distant
      // hillside whenever the camera turned.
      float rim=max(abs(farTaper.x),abs(farTaper.y));
      if (coverage < .16 || farTaper.z > .57*(1.-rim)+.43*coverage) discard;
      vec3 color=(sampleA.rgb*opacity.x+sampleB.rgb*opacity.y+sampleC.rgb*opacity.z)/coverage;
      gl_FragColor=vec4(color*tint,1.);
      ${spire?`// After the relight, which otherwise lifts these to a lime fringe
      // above slopes that stand in their own shade.
      gl_FragColor.rgb*=vec3(.23,.21,.30);`:''}
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`;
  const records = asset.variants.map(v => {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position',new THREE.Float32BufferAttribute(v.positions,3));
    geom.setAttribute('normal',new THREE.Float32BufferAttribute(v.normals,3));
    geom.setAttribute('uv',new THREE.Float32BufferAttribute(v.uv,2));
    geom.setIndex(v.indices);
    const near = new THREE.InstancedMesh(geom,nearMaterial,mobile?400:780);
    const nearBand=new THREE.InstancedBufferAttribute(new Float32Array(near.instanceMatrix.count*2),2).setUsage(THREE.DynamicDrawUsage);
    geom.setAttribute('nearBand',nearBand);
    near.frustumCulled=false;
    near.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    near.count=0;
    scene.add(near);
    const rectangle = new THREE.PlaneGeometry(1,1);
    const views=v.farViews;
    const uniforms=THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
    Object.assign(uniforms,wind.uniforms,squall?.uniforms,{firTime:time,
      observer,sunDirection:{value:world.sunDirection||new THREE.Vector3(-.5,.65,-.55)},surveyLight:{value:world.sunMask},captures:{value:distant},uvCrops:{value:views.map(f=>new THREE.Vector4(...f.uv))},
      captureSizes:{value:views.map(f=>new THREE.Vector2(f.width,f.height))},
      captureCenters:{value:views.map(f=>new THREE.Vector3(...f.center))}
    });
    const standMaterial=new THREE.ShaderMaterial({uniforms,fog:true,
      fragmentShader:window.aerieCrownTransition+'varying float modelWeight;varying vec3 crownAt;\n'+farFragment.replace('vec4 sampleA=', 'if(modelWeight>crownCluster(crownAt)) discard; vec4 sampleA='),
      vertexShader:window.aerieCrownTransition+"attribute vec2 promoted;attribute float reachSquared;varying float modelWeight;varying vec3 crownAt;\n"+farVertex.replace("float spin = dimensions.z;", `
        vec3 delta=observer-rootPosition;
        modelWeight=promoted.x>0.?crownDetail(distance(cameraPosition,rootPosition+vec3(0.,promoted.y*.5,0.)),promoted.x*.78,promoted.x):0.;
        float farLimit=sqrt(reachSquared);
        farTaper=vec3(uv*2.-1.,smoothstep(.76*farLimit,farLimit,length(delta)));
        crownAt=vec3(uv*vec2(12.,28.),0.)+rootPosition*.37;
        if(max(modelWeight,farTaper.z)>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
        float spin = dimensions.z;`)
    });
    world.berteCanopyAir?.(standMaterial,'wp');
    standMaterial.userData.canopyRoot="rootPosition";
    window.aerieLens?.material(standMaterial);
    const pages=world.region==='moosehead'?window.partitionSurveyCrowns(THREE,scene,near,'Nearby surveyed spruce'):null;
    return {near,nearBand,rectangle,standMaterial,pages};
  });
  // Keep ridgeline crowns resident in spatial batches. As the viewer approaches
  // the same tree, its surveyed root and silhouette are retained through the
  // switch to fully modelled branches. Only nearby promotions change on the CPU.
  let promoted=[];
  const rangeCulls=[];
  {
    const groups=new Map();
    for(const bucket of cells.values())for(const index of bucket){
      const t=forest[index];
      const key=(lakeCrowns?0:variants[index])+":"+Math.floor(t.x/1600)+":"+Math.floor(t.z/1600);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(index);
    }
    for(const stand of groups.values()){
      const record=records[variants[stand[0]]];
      const g=new THREE.InstancedBufferGeometry();
      g.setIndex(record.rectangle.index);
      g.setAttribute("position",record.rectangle.attributes.position);
      g.setAttribute("uv",record.rectangle.attributes.uv);
      const roots=new Float32Array(3*stand.length),sizes=new Float32Array(4*stand.length);
      const surveyForms=lakeCrowns?new Float32Array(4*stand.length):null;
      const limits=new Float32Array(stand.length),hidden=new THREE.InstancedBufferAttribute(new Float32Array(stand.length*2),2);
      const bounds=new THREE.Box3();
      const point=new THREE.Vector3();
      let maxReach=0;
      const id=standMasks.push(hidden)-1;
      stand.forEach((index,k)=>{
        const t=forest[index];
        roots.set([t.x,t.y-.2,t.z],3*k);
        for(let j=0;j<4;j++)sizes[4*k+j]=sizesByTree[4*index+j];
        if(surveyForms)surveyForms.set(lakeCrowns.traits(t,true),4*k);
        const maxDistance=(t.young?1500:Math.min(11200,Math.max(2900,t.height*(mobile?240:360))))*(.83+.34*random(t.x*.73+t.z*.21));
        limits[k]=maxDistance*maxDistance;
        if(maxDistance>maxReach)maxReach=maxDistance;
        standIds[index]=id;slots[index]=k;
        bounds.expandByPoint(point.set(t.x,t.y,t.z));
      });
      bounds.expandByScalar(45);
      g.boundingSphere=bounds.getBoundingSphere(new THREE.Sphere());
      g.instanceCount=stand.length;
      g.setAttribute("rootPosition",new THREE.InstancedBufferAttribute(roots,3));
      g.setAttribute("dimensions",new THREE.InstancedBufferAttribute(sizes,4));
      if(surveyForms)g.setAttribute('crownForm',new THREE.InstancedBufferAttribute(surveyForms,4));
      g.setAttribute("reachSquared",new THREE.InstancedBufferAttribute(limits,1));
      g.setAttribute("promoted",hidden.setUsage(THREE.DynamicDrawUsage));
      const canopy=new THREE.Mesh(g,lakeFar||record.standMaterial);
      canopy.name="Surveyed spruce stand";scene.add(canopy);
      if(world.region==='moosehead'){
        const sphere=g.boundingSphere;
        rangeCulls.push({mesh:canopy,center:sphere.center,maxSq:(sphere.radius+maxReach+64)**2});
      }
    }
  }
  const transform=new THREE.Object3D(), color=new THREE.Color();
  const previous=new THREE.Vector3(Infinity,Infinity,Infinity);
  let previousStand,previousCards=false;
  function update(player,elapsed) {
    time.value=elapsed;observer.value.copy(player);
    const stands=world.landscape?.woodland;
    // Once this range's own trees are photographed, their pictures and close
    // crowns hold every paired stem, and the scanned fir is not drawn again.
    const cards=!lakeCrowns&&!!world.firCards;
    if(stands===previousStand&&cards===previousCards&&player.distanceToSquared(previous)<100)return;
    previousStand=stands;previousCards=cards;
    previous.copy(player);
    for(const stand of rangeCulls)stand.mesh.visible=stand.center.distanceToSquared(player)<=stand.maxSq;
    for(const b of records)b.near.count=0;
    const i0=Math.floor(player.x/cellSize),j0=Math.floor(player.z/cellSize);
    const maxCells=Math.ceil((mobile?400:690)/cellSize);
    const previousPromoted=promoted;
    promoted=[];
    // Visit closer cells first to keep the nearest canopy at full density.
    for(let ring=0;ring<=maxCells;ring++) {
      for(let i=-ring;i<=ring;i++) {
        for(let j=-ring;j<=ring;j++) {
          if(Math.max(Math.abs(i),Math.abs(j))!==ring)continue;
          const trees=cells.get(key(i+i0,j+j0));
          if(!trees)continue;
          for(const index of trees){
            const t=forest[index],hidden=standMasks[standIds[index]],slot=slots[index];
            const dx=player.x-t.x,dz=player.z-t.z,dy=player.y-t.y-t.height*.55;
            const d2=dx*dx+dz*dz+dy*dy;
            const b=records[variants[index]];
            const nativeRange=lakeCrowns?Math.min(145,Math.max(70,t.height*6.2)):Math.min(mobile?360:620,Math.max(145,t.height*(mobile?17:26)));
            const held=cards&&hidden.woodlandPairs?.[slot];
            // A held stem keeps its distant picture aside until the card beneath
            // has fully taken over at 84 m, so no root shows twice.
            // The scanned crown is complete at 126 m. Drawing a second
            // full tree inside it darkens its gaps and doubles the branches.
            const nearRange=held?112:stands&&hidden.woodlandPairs?.[slot]?Math.min(84,nativeRange):nativeRange;
            if(d2<(nearRange+18)**2 && (held||b.near.count<b.near.instanceMatrix.count)){
              promoted.push(index);nearFlags[index]=1;
              if(hidden.getX(slot)!==nearRange){hidden.setXY(slot,nearRange,t.height);hidden.needsUpdate=true;}
              if(held)continue;
              const n=b.near.count++;
              b.nearBand.setXY(n,nearRange,t.height);
              transform.position.set(t.x,t.y-.20,t.z);
              const offset=index*4,sx=sizesByTree[offset],shade=sizesByTree[offset+3];
              transform.rotation.y=sizesByTree[offset+2];
              transform.scale.set(sx,sizesByTree[offset+1],sx);
              transform.updateMatrix();b.near.setMatrixAt(n,transform.matrix);
              if(lakeCrowns){
                // Young fir is fresher; older stems run from blue-dark to olive.
                const hue=random(index+131),lift=t.young?1.24:.82+.36*random(index+173);
                color.setRGB(shade*lift*(.90+.24*hue),shade*lift*(1.02+.06*hue),shade*lift*(t.young?.90:1.08-.28*hue));
              }else color.setRGB(shade,shade,shade);
              b.near.setColorAt(n,color);

            }
          }
        }
      }
    }
    for(const index of previousPromoted)if(!nearFlags[index]){
      const mask=standMasks[standIds[index]];
      mask.setX(slots[index],0);mask.needsUpdate=true;
    }
    for(const index of promoted)nearFlags[index]=0;
    for(const b of records){
      b.near.instanceMatrix.needsUpdate=true;
      b.nearBand.needsUpdate=true;
      if(b.near.instanceColor)b.near.instanceColor.needsUpdate=true;
      b.pages?.();
    }
  }
  update(new THREE.Vector3(world.spawn.x,world.spawn.y,world.spawn.z),0);
  return update;
};
