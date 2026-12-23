// Surveyed terrain casts into two adjacent tiles of the same sunlight atlas.
// Receivers sample it in their normal draw, including reflected views of the land.
window.makeTerrainShadows=function makeTerrainShadows(T,renderer,scene,world){
  if(new URLSearchParams(location.search).get('terrainShadows')==='off')return null;
  const hardware=renderer.capabilities.isWebGL2;
  // Phones: a 2048 x 1024 atlas (10 MB) instead of 4096 x 2048 (40 MB) of GPU memory.
  const tile=Math.min(matchMedia('(pointer: coarse)').matches?1024:2048,Math.floor(renderer.capabilities.maxTextureSize/2));
  const atlas=new T.WebGLRenderTarget(2*tile,tile,{
    // WebGL 2 samples the depth attachment. Its unused color attachment only
    // needs one byte per pixel. WebGL 1 still packs depth into all four channels.
    format:hardware?T.RedFormat:T.RGBAFormat,
    minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false,stencilBuffer:false
  });
  if(hardware){
    atlas.depthTexture=new T.DepthTexture(2*tile,tile,T.UnsignedIntType);
    atlas.depthTexture.compareFunction=T.LessEqualCompare;
    atlas.depthTexture.minFilter=atlas.depthTexture.magFilter=T.LinearFilter;
  }
  atlas.scissorTest=true;
  const casters=new T.Scene(),sources=[],cuts=new Map(),receivers=new Map();
  const bounds=world.bounds;
  const center=new T.Vector3((bounds.minX+bounds.maxX)/2,0,(bounds.minZ+bounds.maxZ)/2);
  const height=world.elevation||world.height;
  let bottom=Infinity,top=-Infinity;
  for(let i=0;i<=8;i++)for(let j=0;j<=8;j++){
    const h=height(T.MathUtils.lerp(bounds.minX,bounds.maxX,i/8),T.MathUtils.lerp(bounds.minZ,bounds.maxZ,j/8));
    if(Number.isFinite(h)){bottom=Math.min(bottom,h);top=Math.max(top,h);}
  }
  center.y=Number.isFinite(top)?(top+bottom)/2:0;
  const relief=Number.isFinite(top-bottom)?top-bottom:0;
  const regionalRadius=.52*Math.hypot(bounds.maxX-bounds.minX,bounds.maxZ-bounds.minZ,relief)+1200;
  const depthRange=Math.max(18000,regionalRadius*2.8);
  const regional=new T.OrthographicCamera(-regionalRadius,regionalRadius,regionalRadius,-regionalRadius,1,depthRange);
  const local=new T.OrthographicCamera(-1900,1900,1500,-1500,1,depthRange);
  const focus=new T.Vector3(Infinity,Infinity,Infinity),direction=new T.Vector3();
  const uniforms={
    terrainDepth:{value:hardware?atlas.depthTexture:atlas.texture},
    terrainLocalPV:{value:new T.Matrix4()},terrainToRegion:{value:new T.Vector4()},terrainRegionZ:{value:0},
    terrainBias:{value:new T.Vector2()},terrainShadeStrength:{value:1}
  };
  const regionalPV=new T.Matrix4(),previousColor=new T.Color(),nextSun=new T.Vector3();
  let drawings=0;
  function depthMaterial(material){
    const cut=material.userData.terrainShadowCut||'';
    if(cuts.has(cut))return cuts.get(cut);
    const depth=new T.MeshDepthMaterial({side:T.DoubleSide,depthPacking:T.RGBADepthPacking,
      colorWrite:!hardware,blending:T.NoBlending,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});
    if(cut){
      depth.customProgramCacheKey=()=>cut;
      depth.onBeforeCompile=s=>{
        s.vertexShader='varying vec3 shadowGround;\n'+s.vertexShader.replace('#include <project_vertex>',
          '#include <project_vertex>\nshadowGround=(modelMatrix*vec4(position,1.)).xyz;');
        s.fragmentShader='varying vec3 shadowGround;\n'+s.fragmentShader.replace('#include <clipping_planes_fragment>',
          '#include <clipping_planes_fragment>\nif('+cut+')discard;');
      };
    }
    cuts.set(cut,depth);return depth;
  }
  // Append to main itself. Some regional materials declare helpers after main.
  function finishMain(source,statement){
    const match=/void\s+main\s*\(\s*(?:void\s*)?\)\s*\{/.exec(source);
    if(!match)throw Error('Terrain shadow receiver has no shader entry point');
    let i=match.index+match[0].length,nesting=1;
    while(i<source.length&&nesting){if(source[i]==='{')nesting++;if(source[i]==='}')nesting--;i++;}
    return source.slice(0,i-1)+'\n'+statement+'\n'+source.slice(i-1);
  }
  // Share the stable regional tile with the air column. Using the moving
  // near tile would shift an entire shaft at each projection change.
  const depthUniform=`
    #ifndef AERIE_HAS_RIDGE_DEPTH
    #define AERIE_HAS_RIDGE_DEPTH
    uniform highp sampler2DShadow terrainDepth;
    #endif
  `;
  const pathSource=depthUniform+`
    uniform mat4 ridgeToSun;
    float sunInAir(vec3 point){
      vec3 p=(ridgeToSun*vec4(point,1.)).xyz*.5+.5;
      vec2 edge=min(p.xy,1.-p.xy);
      float inside=smoothstep(.006,.047,min(edge.x,edge.y));
      if(inside<=0.||p.z<=0.||p.z>=1.)return 1.;
      vec3 q=vec3(p.x*.5+.5,p.y,p.z-${(6/depthRange).toFixed(9)});
      return mix(1.,texture(terrainDepth,q),inside);
    }
  `;
  if(hardware)world.ridgeAir={source:pathSource,uniforms:{ridgeToSun:{value:regionalPV},terrainDepth:uniforms.terrainDepth}};
  const vary='varying highp vec3 localSunCoord;\n';
  // A ridge kilometres away obscures the solar disc gradually. Compare
  // again two kilometres towards the sun so buildings and local ledges
  // retain their short contact shadows. The lookup stays in the same tile.
  const fjord=world.region==='lofoten';
  const lighting='uniform vec2 terrainBias; uniform float terrainShadeStrength,terrainRegionZ; uniform vec4 terrainToRegion;\n'+
    (hardware?depthUniform:'uniform highp sampler2D terrainDepth;')+`
    float terrainBlocked(vec3 p,float column,float bias){
      if(p.z<=0.||p.z>=1.)return 0.;
      vec2 uv=vec2(p.x*.5+column,p.y);
      float ref=p.z-bias;
      ${hardware?'return 1.-texture(terrainDepth,vec3(uv,ref));':`
        vec4 rgba=texture2D(terrainDepth,uv);
        float depth=dot(rgba,(255./256.)*vec4(1./16777216.,1./65536.,1./256.,1.));
        return smoothstep(depth,depth+bias*.55,ref);`}
    }
    float terrainEdge(vec3 p){
      return min(min(p.x,1.-p.x),min(p.y,1.-p.y));
    }
    ${fjord?`
    float ridgeShadow(vec3 p,float column,float bias,vec2 footprint){
      float core=terrainBlocked(p,column,bias);
      vec3 offset=vec3(0.,0.,${(2000/depthRange).toFixed(8)});
      float back=terrainBlocked(p-offset,column,bias);
      // Filter the distant component on both sides of the terminator.
      float shade=back*2.;
      for(int i=0;i<8;i++){
        float a=float(i)*2.39996323;
        vec2 q=vec2(cos(a),sin(a))*sqrt((float(i)+.5)/8.);
        vec3 tap=vec3(clamp(p.xy+footprint*q,.001,.999),p.z);
        shade+=terrainBlocked(tap-offset,column,bias);
      }
      float local=clamp(core-back,0.,1.);
      return local+(1.-local)*shade*.10;
    }`:''}
    float terrainOcclusion(vec3 localSunCoord){
      float e=terrainEdge(localSunCoord);
      float closeShade=0.;
      if(e>.01)closeShade=${fjord?'ridgeShadow(localSunCoord,0.,terrainBias.x,vec2(25./3800.,25./3000.))':'terrainBlocked(localSunCoord,0.,terrainBias.x)'};
      if(e>=.085)return closeShade;
      vec3 regional=vec3(localSunCoord.xy*terrainToRegion.xy+terrainToRegion.zw,localSunCoord.z+terrainRegionZ);
      float wide=${fjord?`ridgeShadow(regional,.5,terrainBias.y,vec2(${(25/(2*regionalRadius)).toFixed(8)}))`:'terrainBlocked(regional,.5,terrainBias.y)'}*smoothstep(.002,.045,terrainEdge(regional));
      if(e<=.01)return wide;
      return mix(wide,closeShade,smoothstep(.01,.085,e));
    }\n`;
  // A mountain across the lake covers the solar disc over several metres.
  // Offset in the sun's image plane before choosing the local or regional
  // shadow tile. Only the direct beam is occluded on the glacial lakes.
  const lakePenumbra=`
    float lakeOcclusion(vec3 coord){
      float shade=terrainOcclusion(coord)*2.;
      for(int i=0;i<8;i++){
        float a=float(i)*2.39996323;
        vec2 q=vec2(cos(a),sin(a))*sqrt((float(i)+.5)/8.);
        shade+=terrainOcclusion(coord+vec3(q*vec2(6./3800.,6./3000.),0.));
      }
      return shade*.1;
    }
  `;
  // Yosemite: the south wall's shadow crosses a level valley floor. Looked up
  // once it ends on a ruled line, so read it a little north and south of each
  // point, further where the crest and its trees would break it up.
  const floorSoft=world.region==='yosemite';
  const floorShade=`
    float aerieShadeNoise(vec2 q){
      vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);
      vec4 h=fract(sin(vec4(dot(i,vec2(12.9898,78.233)),dot(i+vec2(1.,0.),vec2(12.9898,78.233)),
        dot(i+vec2(0.,1.),vec2(12.9898,78.233)),dot(i+1.,vec2(12.9898,78.233))))*43758.5453);
      return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
    }
    float floorOcclusion(vec3 coord,vec3 at){
      float low=1.-smoothstep(1330.,1520.,at.y);
      if(low<=0.)return terrainOcclusion(coord);
      vec2 q=mod(at.xz,4096.);
      float stray=(aerieShadeNoise(q/128.)-.5)*150.+(aerieShadeNoise(q/32.+7.)-.5)*55.;
      float shade=0.;
      for(int i=0;i<5;i++){
        float slide=stray+(float(i)-2.)*30.;
        shade+=terrainOcclusion(coord+mat3(terrainLocalPV)*vec3(slide*.3,3.,slide)*.5);
      }
      return mix(terrainOcclusion(coord),shade*.2,low);
    }
  `;
  function receive(mat,staticGround){
    if(receivers.has(mat))return;
    const previous=mat.onBeforeCompile,cacheKey=mat.customProgramCacheKey,baseKey=cacheKey.call(mat);
    receivers.set(mat,{previous,cacheKey});
    const directWater=mat.userData.shadowDirectWater===true;
    const alpineLake=!!mat.uniforms?.mirrorSampler&&(world.region==='swiss'||world.region==='alaska');
    mat.customProgramCacheKey=()=>baseKey+(alpineLake?'|lake-penumbra':'')+'|survey-sun-'+Number(staticGround)+'-'+(hardware?'pcf':'packed')+(directWater?'-water-light':'')+(fjord?'-fjord':'')+(floorSoft?'-floor':'');
    mat.onBeforeCompile=function(shader,...args){
      previous.call(this,shader,...args);
      // The sky volume has already shaded the stand before tone mapping.
      if(mat.userData.groveLight&&shader.vertexShader.includes('float canopySun=sunInAir(cloudWorld);'))return;
      Object.assign(shader.uniforms,uniforms);
      // Recover the final, animated vertex from its projected XY and eye depth.
      // This also follows instance transforms and the water's reflected camera.
      const worldPosition=staticGround?'vec3 surveyPosition=(modelMatrix*vec4(position,1.)).xyz;':`
        vec3 surveyEye=vec3((gl_Position.xy+projectionMatrix[2].xy*gl_Position.w)/
            vec2(projectionMatrix[0][0],projectionMatrix[1][1]),-gl_Position.w);
        vec3 surveyPosition=cameraPosition+surveyEye*mat3(viewMatrix);`;
      // Some geological materials already fill every fragment texture unit.
      // Their dense survey vertices can sample the very same atlas in the vertex stage.
      const declarations=shader.fragmentShader.matchAll(/uniform\s+(?:(?:lowp|mediump|highp)\s+)?[iu]?sampler\w*\s+([^;]+);/g);
      let slots=0;
      for(const declaration of declarations)if(declaration[1]!=='terrainDepth')slots+=declaration[1].split(',').length;
      const atVertex=slots>=renderer.capabilities.maxTextures-1;
      const softAt=floorSoft&&!atVertex;
      const interpolator=(atVertex?'varying highp float vertexRidgeShade;\n':vary)+(softAt?'varying highp vec3 aerieShadeAt;\n':'');
      shader.vertexShader=interpolator+'uniform mat4 terrainLocalPV;\n'+(atVertex?lighting+(floorSoft?floorShade:''):'')+
        finishMain(shader.vertexShader,worldPosition+
          'vec3 ridgePoint=(terrainLocalPV*vec4(surveyPosition,1.)).xyz*.5+.5;'+
          (atVertex?'vertexRidgeShade='+(floorSoft?'floorOcclusion(ridgePoint,surveyPosition)':'terrainOcclusion(ridgePoint)')+';':
            'localSunCoord=ridgePoint;'+(softAt?'aerieShadeAt=surveyPosition;':'')));
      const shade='terrainShadeStrength*'+(atVertex?'vertexRidgeShade':
        alpineLake?'lakeOcclusion(localSunCoord)':softAt?'floorOcclusion(localSunCoord,aerieShadeAt)':'terrainOcclusion(localSunCoord)');
      // The ridge blocks the sun on the wave and lake bed. The same wave
      // still sees the open sky, as well as shore already shaded in the mirror.
      const visibility='1. /* direct terrain visibility */';
      const receiveSun=shader.fragmentShader.includes(visibility)?
        shader.fragmentShader.replaceAll(visibility,'(1.-'+shade+')'):
        directWater?shader.fragmentShader.replace('float visibleSun=getShadowMask();',
        'float visibleSun=getShadowMask()*(1.-'+shade+');'):
        finishMain(shader.fragmentShader,'float ridgeShade='+shade+';gl_FragColor.rgb*=mix(vec3(1.),'+
          // Steep rock relit by the sky already holds its shade.
          (shader.fragmentShader.includes('aerieSkyShade=0.')?'mix(vec3(.63,.66,.70),vec3(.88,.90,.94),aerieSkyShade)':'vec3(.63,.66,.70)')+
          ',ridgeShade);');
      shader.fragmentShader=interpolator+(atVertex?'uniform float terrainShadeStrength;\n':
        lighting+(alpineLake?lakePenumbra:'')+(softAt?'uniform mat4 terrainLocalPV;\n'+floorShade:''))+receiveSun;
      if(hardware&&world.region==='acadia'){
        // Moonlight over the islands. Keep the warm windows and the black
        // water near the bird, and separate successive headlands at range.
        Object.assign(shader.uniforms,world.ridgeAir.uniforms);
        shader.uniforms.ridgeMoon={value:world.sunDirection};
        const moon='varying vec3 islandLight;\n';
        shader.vertexShader=moon+pathSource+'uniform vec3 ridgeMoon;\n'+finishMain(shader.vertexShader,`
          vec3 toCoast=surveyPosition-cameraPosition;
          float reach=length(toCoast);
          islandLight=vec3(0.);
          if(reach>190.){
            vec3 ray=toCoast/reach;
            float moonlit=.5*(sunInAir(cameraPosition+.34*toCoast)+sunInAir(cameraPosition+.72*toCoast));
            float phase=pow(max(.0,dot(ray,ridgeMoon)),5.);
            float beam=moonlit*(.26+.74*phase);
            float air=smoothstep(190.,3600.,reach);
            islandLight=air*mix(vec3(.006,.014,.037),vec3(.066,.125,.151),beam);
          }`);
        shader.fragmentShader=moon+finishMain(shader.fragmentShader,
          'gl_FragColor.rgb+=islandLight*(1.-smoothstep(.16,.47,gl_FragColor.g));');
      }
    };
    mat.needsUpdate=true;
  }
  scene.updateMatrixWorld(true);
  scene.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const roof=mesh.userData.structureCaster||/roof|fa[çc]ade|masonry wall/i.test(mesh.name)&&!mesh.isInstancedMesh&&
      !mesh.isSkinnedMesh&&!mesh.material?.transparent&&mesh.geometry?.attributes.position?.count>=6;
    if(mesh.userData.terrainCaster||roof){
      const depth=Array.isArray(mesh.material)?mesh.material.map(depthMaterial):depthMaterial(mesh.material);
      const proxy=new T.Mesh(mesh.geometry,depth);
      proxy.matrixAutoUpdate=false;proxy.matrix.copy(mesh.matrixWorld);casters.add(proxy);sources.push(mesh);
    }
    for(const mat of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
      if(mesh.userData.terrainCaster||mesh.userData.terrainReceiver||mesh.userData.streetLightReceiver||mat.uniforms?.mirrorSampler||
         mat.uniforms?.surveyLight||mat.uniforms?.terrainLight&&mat.uniforms?.lightSpan||
         !mesh.isInstancedMesh&&/pavement|sidewalk|road surface|street surface/i.test(mesh.name))receive(mat,!!(mesh.userData.terrainCaster||mesh.userData.terrainReceiver));
    }
  });
  const buildings=hardware?makeAerieArchitectureOcclusion(T,renderer,scene,world,finishMain):null;
  function draw(cam,anchor,column,matrix){
    cam.position.copy(anchor).addScaledVector(direction,depthRange*.5);
    cam.lookAt(anchor);cam.updateMatrixWorld(true);
    // Snap the projection in light space. Overlapping texels retain the same
    // world positions when the near tile follows a bird or a landmark jump.
    const e=cam.matrixWorldInverse.elements;
    const dx=(cam.right-cam.left)/tile,dy=(cam.top-cam.bottom)/tile;
    cam.projectionMatrix.elements[12]=(Math.round(e[12]/dx)*dx-e[12])*2/(cam.right-cam.left);
    cam.projectionMatrix.elements[13]=(Math.round(e[13]/dy)*dy-e[13])*2/(cam.top-cam.bottom);
    matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    atlas.viewport.set(column*tile,0,tile,tile);atlas.scissor.copy(atlas.viewport);
    renderer.setRenderTarget(atlas);renderer.clear();renderer.render(casters,cam);drawings++;
  }
  function update(position){
    buildings?.update(position);
    nextSun.copy(world.sunDirection).normalize();
    const turned=direction.dot(nextSun)<.999999;
    if(!turned&&position.distanceToSquared(focus)<650*650)return;
    const target=renderer.getRenderTarget(),alpha=renderer.getClearAlpha();
    renderer.getClearColor(previousColor);renderer.setClearColor(0xffffff,1);
    try{
      for(let i=0;i<sources.length;i++){
        const proxy=casters.children[i],source=sources[i];
        proxy.geometry=source.geometry;
        proxy.matrix.copy(source.matrixWorld);proxy.matrixWorldNeedsUpdate=true;
      }
      if(turned){
        direction.copy(nextSun);
        uniforms.terrainShadeStrength.value=T.MathUtils.smoothstep(direction.y,0,.08);
        draw(regional,center,1,regionalPV);
      }
      focus.copy(position);
      draw(local,focus,0,uniforms.terrainLocalPV.value);
      const l=uniforms.terrainLocalPV.value.elements,r=regionalPV.elements;
      const sx=local.right/regional.right,sy=local.top/regional.top;
      uniforms.terrainToRegion.value.set(sx,sy,(1+r[12]-(1+l[12])*sx)*.5,(1+r[13]-(1+l[13])*sy)*.5);
      uniforms.terrainRegionZ.value=(r[14]-l[14])*.5;
      uniforms.terrainBias.value.set(1.6/depthRange,Math.max(1.6,regionalRadius/tile*1.1)/depthRange);
    }finally{
      renderer.setRenderTarget(target);renderer.setClearColor(previousColor,alpha);
    }
  }
  const invalidate=()=>direction.set(0,0,0);
  renderer.domElement.addEventListener('webglcontextrestored',invalidate);
  function dispose(){
    buildings?.dispose();
    if(world.ridgeAir?.uniforms.terrainDepth===uniforms.terrainDepth)delete world.ridgeAir;
    renderer.domElement.removeEventListener('webglcontextrestored',invalidate);
    for(const [mat,{previous,cacheKey}] of receivers){
      mat.onBeforeCompile=previous;mat.customProgramCacheKey=cacheKey;mat.needsUpdate=true;
    }
    for(const material of cuts.values())material.dispose();
    atlas.dispose();casters.clear();cuts.clear();receivers.clear();sources.length=0;
  }
  return {update,dispose,get stats(){return {drawings,casters:casters.children.length,receivers:receivers.size,
    buildings:buildings?.stats,sun:direction.toArray(),nativeCompare:hardware,tile};}};
};

// Prepare first-use range materials with the assembled flight lights. Waterfalls
// draw into the mirror and the display. Lake-wash detail draws only on the display.
window.prepareFlightMaterials=async function prepareFlightMaterials(T,renderer,scene,camera,canopy){
  const materials=new Set(),instanced=new Set(),meshes=[],textures=new Set();
  const bank=[],seenBank=new Set();
  let mirror=false;
  scene.traverse(object=>{
    const material=object.material;
    if(material?.userData?.prepareRangeMap)collect(material.map);
    if(material?.uniforms?.mirrorSampler)mirror=true;
    if(!object.userData.prepareFlightMaterial&&!object.userData.prepareDirectMaterial){
      // A turn can expose a whole surveyed wall or town in both views at
      // once. Link its programs during launch, without uploading distant
      // textures, vertex buffers or any additional scenery.
      if(object.isMesh&&!object.isSkinnedMesh&&!object.isInstancedMesh&&material&&
          (object.userData.terrainCaster||object.userData.prepareBank||object.userData.builtScenery)&&
          !Array.isArray(material)&&!seenBank.has(material)){
        seenBank.add(material);bank.push(object);
      }
      return;
    }
    // Waterfront materials are shared by ordinary and instanced geometry.
    const seen=object.isInstancedMesh?instanced:materials;
    if(!seen.has(material)){seen.add(material);meshes.push(object);}
  });
  // The linked program still has to upload its images on first draw. The
  // surveyed bed, stream and bank stones can enter view on consecutive frames.
  function collect(texture){
    if(texture?.isTexture&&texture.image&&!texture.isRenderTargetTexture&&!texture.isDepthTexture&&!texture.isVideoTexture)
      textures.add(texture);
  }
  for(const material of instanced)materials.add(material);
  for(const material of materials){
    for(const value of Object.values(material))collect(value);
    for(const uniform of Object.values(material.uniforms||{})){
      if(Array.isArray(uniform.value))uniform.value.forEach(collect);else collect(uniform.value);
    }
  }
  for(const texture of textures)renderer.initTexture(texture);
  if(!meshes.length&&!bank.length&&!canopy?.primeCrownPrograms)return;
  const original=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
  const reflection=mirror||meshes.some(mesh=>mesh.userData.prepareFlightMaterial)?new T.WebGLRenderTarget(1,1):null;
  const programs=new Set();
  try{
    for(const target of reflection?[null,reflection]:[null]){
      renderer.setRenderTarget(target);
      if(!target)canopy?.primeCrownPrograms?.(camera,programs);
      for(const mesh of meshes){
        if(target&&mesh.userData.prepareDirectMaterial)continue;
        for(const material of renderer.compile(mesh,camera,scene)){
          const properties=renderer.properties.get(material);
          if(mesh.userData.prepareDirectMaterial){
            // Three compiles BackSide and FrontSide for transparent double-sided detail.
            // currentProgram refers only to the second one.
            for(const program of properties.programs.values())programs.add(program);
          }else programs.add(properties.currentProgram);
        }
      }
    }
    renderer.setRenderTarget(original,face,mip);
    await ready();
    // Bound outstanding compiler work and restore the player's framebuffer
    // before every yield. Reflections use a different output colour space.
    for(const target of mirror?[null,reflection]:[null]){
      for(let start=0;start<bank.length;start+=4){
        if(renderer.getContext().isContextLost())return;
        try{
          renderer.setRenderTarget(target);
          for(let i=start;i<Math.min(start+4,bank.length);i++){
            const mesh=bank[i];
            if(materials.has(mesh.material))continue;
            for(const mat of renderer.compile(mesh,camera,scene))programs.add(renderer.properties.get(mat).currentProgram);
          }
        }finally{renderer.setRenderTarget(original,face,mip);}
        await ready();
      }
    }
  }finally{
    renderer.setRenderTarget(original,face,mip);reflection?.dispose();
  }
  async function ready(){
    while(programs.size){
      if(renderer.getContext().isContextLost())return;
      for(const program of programs){
        if(!program.isReady())continue;
        program.getUniforms();program.getAttributes();programs.delete(program);
      }
      if(programs.size)await new Promise(resolve=>setTimeout(resolve,12));
    }
  }
};

// Two local depth views resolve the parts of a building smaller than a texel
// in the regional atlas. The overhead view supplies sky occlusion under eaves
// and beside walls. Both remain fixed while the camera turns.
function makeAerieArchitectureOcclusion(T,renderer,scene,world,finishMain) {
  const small=matchMedia('(pointer: coarse)').matches;
  const size=small?512:1024, radius=93, span=1024;
  const atlas=new T.WebGLRenderTarget(size*2,size*2,{
    format:T.RedFormat,minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false
  });
  const depth=atlas.depthTexture=new T.DepthTexture(size*2,size*2,T.UnsignedIntType);
  depth.compareFunction=T.LessEqualCompare;depth.minFilter=depth.magFilter=T.LinearFilter;
  atlas.scissorTest=true;
  const camera=new T.OrthographicCamera(-radius,radius,radius,-radius,1,span);
  const casters=new T.Scene(),pairs=[],receivers=new Map();
  const material=new T.MeshDepthMaterial({side:T.DoubleSide,colorWrite:false,blending:T.NoBlending,
    polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:2});
  const townSun=new T.Matrix4(),townSky=new T.Matrix4(),townPos=new T.Vector3(Infinity,Infinity,Infinity);
  const sunPV=new T.Matrix4(),skyPV=new T.Matrix4(),station=new T.Vector3();
  const uniforms={builtStation:{value:station},builtDepth:{value:depth},builtSun:{value:sunPV},builtSky:{value:skyPV},
    districtSun:{value:townSun},districtSky:{value:townSky},
    builtLight:{value:world.sunDirection},builtHorizon:{value:world.skyTexture},
    builtTexel:{value:1/size},builtStrength:{value:world.region==='acadia'?.26:1}};
  // Share the four existing architectural projections with the resolved
  // camera. No extra render target, depth copy or new terrain sampler.
  const street={builtStation:uniforms.builtStation,builtDepth:uniforms.builtDepth,
    builtTexel:uniforms.builtTexel,builtSun:uniforms.builtSun,builtSky:uniforms.builtSky,
    districtSun:uniforms.districtSun,districtSky:uniforms.districtSky};
  world.streetDepth=street;
  const glsl=`
    uniform highp sampler2DShadow builtDepth;
    uniform mat4 builtSun,builtSky,districtSun,districtSky;
    uniform vec3 builtStation;
    uniform float builtTexel,builtStrength;
    float coverAt(vec3 coord,vec2 tile,float spacing,float bias) {
      vec2 edge=min(coord.xy,1.-coord.xy);
      // Keep every tap inside its quadrant, including on a half-size atlas.
      float inset=max(.017,(spacing*.5+.5)*builtTexel);
      float fade=smoothstep(inset,inset+.037,min(edge.x,edge.y));
      if(fade<=0.||coord.z<=.001||coord.z>=.999)return 0.;
      vec3 q=vec3(coord.xy*.5+tile,coord.z-bias/1023.);
      vec2 r=vec2(.5)*spacing*builtTexel;
      vec3 a=vec3(r.x,r.y*.38,0.),b=vec3(-r.x*.38,r.y,0.);
      float visibility=.25*(texture(builtDepth,q+a)+texture(builtDepth,q-a)+
                             texture(builtDepth,q+b)+texture(builtDepth,q-b));
      return (1.-visibility)*fade;
    }
    vec3 builtIrradiance(vec3 p,float direct){
      vec3 sky=(builtSky*vec4(p,1.)).xyz*.5+.5;
      vec3 beam=(builtSun*vec4(p,1.)).xyz*.5+.5;
      // Restrict local shade to the part shared by successive snapped
      // projections. Follow the bird continuously, even in a water mirror.
      float d=length(p-builtStation);
      if(d>=245.)return vec3(1.);
      // The wider tiles hold structures only. Keep street shadows under
      // distant blocks without projecting a second woodland canopy.
      vec3 wide=vec3(1.);
      if(d>42.){
        vec3 block=(districtSun*vec4(p,1.)).xyz*.5+.5;
        vec3 cap=(districtSky*vec4(p,1.)).xyz*.5+.5;
        float beamShade=coverAt(block,vec2(0.,.5),.85,.49);
        float shelter=clamp(.52*coverAt(cap,vec2(.5),1.22,.74)+.32*coverAt(cap,vec2(.5),4.8,2.6)
                     +.28*coverAt(cap,vec2(.5),10.6,5.9),0.,1.);
        vec3 sun=mix(vec3(1.),vec3(.22,.30,.44),beamShade*builtStrength*direct);
        vec3 ambient=mix(vec3(1.),vec3(.27,.33,.41),shelter);
        wide=mix(.09+.91*sun*ambient,vec3(1.),smoothstep(164.,245.,d));
        if(d>=64.)return wide;
      }
      float reach=1.-smoothstep(42.,64.,d);
      float shade=coverAt(beam,vec2(0.),.78,.13);
      // A narrow contact edge at the sill and three successively wider
      // apertures. At the edge of a covered walk, cool light can still
      // enter from one side. Under a deep canopy only bounced light remains.
      float sill=coverAt(sky,vec2(.5,0.),1.35,.27);
      float porch=coverAt(sky,vec2(.5,0.),6.1,1.22);
      float street=coverAt(sky,vec2(.5,0.),19.,3.6);
      // A corner sees less sky than either adjoining wall. The broad
      // overhead taps reach the ground outside the eave as well.
      float block=coverAt(sky,vec2(.5,0.),35.,6.5);
      float contact=clamp(.38*sill+.34*porch+.36*street+.29*block,0.,1.);
      vec3 penumbra=mix(vec3(1.),vec3(.26,.355,.51),shade*builtStrength*direct);
      vec3 indirect=mix(vec3(1.),vec3(.28,.34,.42),contact);
      return mix(wide,.058+.942*penumbra*indirect,reach);
    }`;
  // The terrain and its transparent relief use the same world-space lookup
  // as the walls. With no free sampler on the fragment stage, interpolate
  // visibility from the survey vertices instead of dropping an existing map.
  function groundReceiver(m,water=false){
    if(!m||receivers.has(m))return;
    const prev=m.onBeforeCompile,cache=m.customProgramCacheKey,key=cache.call(m);
    receivers.set(m,{prev,cache});
    m.customProgramCacheKey=()=>key+(water?'|pier-shade':'|ground-structure-shade');
    m.onBeforeCompile=function(s,...args){
      prev.call(this,s,...args);
      const names=s.fragmentShader.matchAll(/uniform\s+(?:(?:lowp|mediump|highp)\s+)?[iu]?sampler\w*\s+([^;]+);/g);
      let slots=0;
      for(const match of names)slots+=match[1].split(',').length;
      const vertex=slots>=renderer.capabilities.maxTextures-1;
      if(water){
        // Lake vertices can be kilometres apart. Sample the architectural
        // atlas at the water surface, never at the corners of the quad.
        // Reserve the final unit for Three's directional shadow.
        if(vertex)return;
        const atlas=s.fragmentShader.includes('gl_FragColor=vec4(radiance,alpha);');
        const output=atlas?'radiance':'outgoingLight';
        const slot=atlas?'gl_FragColor=vec4(radiance,alpha);':'gl_FragColor = vec4( outgoingLight, alpha );';
        if(!s.fragmentShader.includes(slot))return;
        Object.assign(s.uniforms,uniforms);
        s.fragmentShader=glsl+s.fragmentShader.replace(slot,`
          // Piles and docks interrupt the sun path to the bed. Reflection
          // covers the shade at a low grazing angle.
          vec3 pierRay=normalize(cameraPosition-worldPosition.xyz);
          float bedShare=smoothstep(.045,.39,pierRay.y);
          vec3 pierLight=builtIrradiance(worldPosition.xyz,1.);
          ${output}*=mix(vec3(1.),pierLight,bedShare);
          ${slot}`);
        return;
      }
      const bridge='varying highp vec3 siteLightPoint;\n';
      Object.assign(s.uniforms,uniforms);
      const point=m===world.flightTerrain?.tuftMaterial?'foot.xyz':'(modelMatrix*vec4(position,1.)).xyz';
      s.vertexShader=bridge+(vertex?glsl:'')+finishMain(s.vertexShader,
        'siteLightPoint='+(vertex?'builtIrradiance('+point+',1.)':point)+';');
      s.fragmentShader=bridge+(vertex?'':glsl)+finishMain(s.fragmentShader,
        'gl_FragColor.rgb*=sqrt('+(vertex?'siteLightPoint':'builtIrradiance(siteLightPoint,1.)')+');');
    };
    m.needsUpdate=true;
  }
  // Only the builders that emit independent window quads opt into this.
  // Keep their existing atlas coordinates and glass reflection shaders.
  // Each bay has a local aperture, true aspect ratio, and one fixed seed.
  function windowBays(g){
    if(g.attributes.bayOpening)return;
    const p=g.attributes.position,bays=new Float32Array(4*p.count);
    const corners=[0,1,2,0,2,3];
    for(let i=0;i+5<p.count;i+=6){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const w=Math.hypot(p.getX(i+1)-x,p.getZ(i+1)-z),h=p.getY(i+5)-y;
      if(w<.15||h<.22||Math.abs(p.getY(i+1)-y)>.01)continue;
      const seed=Math.sin(x*3.91+z*5.71+y*7.33)*1812.29;
      for(let j=0;j<6;j++){
        const k=(i+j)*4,c=corners[j];
        bays[k]=c===1||c===2?1:0;bays[k+1]=c>=2?1:0;
        bays[k+2]=seed-Math.floor(seed);bays[k+3]=w/h;
      }
    }
    g.setAttribute('bayOpening',new T.BufferAttribute(bays,4));
  }
  function install(m,mesh){
    const opening=m.userData.aerieOpening;
    const panes=opening==='instanced';
    if(opening&&!panes)windowBays(mesh.geometry);
    if(receivers.has(m))return;
    const prev=m.onBeforeCompile,cache=m.customProgramCacheKey,key=cache.call(m);
    const customGlass=key.includes('-buildingGlass-')||key.includes('horseshoe-booth-sky');
    // Building glaze alone is far too weak once a room is drawn behind it.
    const glazed=key.includes('-buildingGlass-');
    const sash=key.includes('eastern-open-window-surround');
    const stone=/bedrock|ground|gravel|pavement|paving|quay(?!(?:Ribs|Zinc|Planks))|asphalt(?! shingles)|road|footpath|floor|forecourt|pathway|aggregate|siteStone/i.test(mesh.name);
    const pavement=/pavement|asphalt(?! shingles)|forecourt|footpath|pathway|paving/i.test(mesh.name);
    const outcrop=/bedrock and forest floor/i.test(mesh.name);
    const glazing=m.isMeshStandardMaterial&&m.roughness<.5&&!sash;
    const metal=glazing&&m.metalness>.23;
    const lit=m.isMeshStandardMaterial||m.isMeshLambertMaterial||m.isMeshPhongMaterial;
    // Dry-laid rock takes the structure shade but reflects no sky.
    const shine=lit&&!customGlass&&!sash&&!m.userData.dryStone&&world.skyTexture?.isTexture;
    const mineral=world.approachMaterial?.approachGround?.value;
    const skin=mesh.name+' '+(m.map?.image?.currentSrc||m.map?.image?.src||'');
    const boards=/clapboard|siding|timber|boards|weatherboard|quayPlanks/i.test(skin);
    const brick=/brick|masonry|facestone/i.test(skin);
    // Sakrisøy uses a shared material atlas for walls and roofs.
    // Its four roof variants retain their key through the weather pass.
    const island=world.region==='lofoten'&&mesh.name==='Western building detail'&&
      /^(?:metal|slate)(?:Photo|Local)\b/.test(key);
    const raised=(island&&key.startsWith('metal'))||/lakeside[- ]metal|Lake survey · metal|darkMetal|ribbed metal|roofMetal|campZinc|Hamnøy district · (quayRibs|quayZinc|metal)/i.test(skin);
    // Fitted standing ribs already cast their own shadows. Preserve
    // the photographed profile on these roofs without a second seam.
    const ribbed=raised&&/roofMetal|campZinc|Weirs historic pier|Horseshoe Bend trail buildings · darkMetal/.test(mesh.name);
    const deck=/membrane|Keene (streetPhoto|roofPhoto)|flat roof/i.test(skin);
    const roof=island||deck||raised||/roof|streetPhoto|shingle|shakes|asphalt|slate| · shake\b/i.test(skin);
    const detail=!shine||glazing||stone?'':raised?'sheet':roof?'slate':brick?'brick':boards?'boards':'';
    // Keene's brick picture already has true courses and joints. A second,
    // coarser grid and dark drain streaks turned those walls into one smear.
    const tidyBrick=world.region==='surry'&&detail==='brick'&&/keene/i.test(skin);
    // The ground scan does not describe roof coverings. Keep the
    // local image on paving and let the fitted surface carry its grain.
    const texture=!!mineral&&!m.userData.plainFinish&&!glazing&&!sash&&!customGlass&&!(detail&&roof);
    const slate=detail==='slate'&&roof&&(island||/slate|asphalt/i.test(skin));
    const dormer=world.region==='yellowstone'&&opening==='mapped'&&/inn-sash/.test(skin);
    const evening=world.region==='acadia';
    const spill=evening&&(m.userData.occupiedHotel||!!m.emissiveMap&&m.userData.aerieOpening==='mapped');
    const lowHorizon=shine&&!stone&&!glazing&&world.sunDirection.y<.36;
    const weathered=shine&&!stone&&!glazing&&!!detail;
    const lamp=world.sunDirection.y<.22&&world.region!=='acadia'&&opening!=='public'&&(m.userData.innPane||opening);
    const finish=(lowHorizon?(evening?'moon|':'dusk|'):'')+(island?'island|':'')+(ribbed?'ribbed|':'')+(deck?'membrane|':'')+(slate?'cool-slate|':'')+(dormer?'diamond|':'')+(spill?'interior|':'')+(lamp?'occupied':'')+(opening||'')+(tidyBrick?'tidy|':'')+detail+(outcrop?'outcrop':pavement?'pavement':stone?'site':metal?'metal':glazing?'glass':'envelope')+(shine?'|sky':'')+(texture?'|scan':'');
    receivers.set(m,{prev,cache});
    m.customProgramCacheKey=()=>key+'|local-architecture-'+finish;
    m.onBeforeCompile=function(s,...args){
      // Let the weather hook supply air and cloud cover. Light apertures
      // and reflected sky independently of the sunlight on the facade.
      s.architecturalSun=lit&&!evening&&s.fragmentShader.includes('#include <lights_fragment_end>');
      prev.call(this,s,...args);
      Object.assign(s.uniforms,uniforms);
      if(texture)s.uniforms.finishScan={value:mineral};
      // Use the terrain atlas already shared with the shaft calculation.
      // The local tile handles eaves. Look farther towards the sun for
      // mountain screening, so rooftops cannot occlude their own vertices.
      const valley=shine&&!evening&&world.ridgeAir;
      if(valley){
        if(!s.vertexShader.includes('float sunInAir('))s.vertexShader=valley.source+s.vertexShader;
        Object.assign(s.uniforms,valley.uniforms);
      }
      const varying=(valley?'varying float openSlope;\n':'')+'varying vec3 builtPoint;\n'+(detail?'flat varying vec3 builtPlane;\n':'');
      const bayVarying=opening||lamp?'varying vec4 aperture;\n':'';
      s.vertexShader=(valley?'uniform vec3 builtLight;\n':'')+(opening&&!panes?'attribute vec4 bayOpening;\n':'')+bayVarying+varying+finishMain(s.vertexShader,`
        ${panes?`
        // Shared plane geometry has four indexed corners. Identify a room by
        // the actual window centre and measure its aperture in metres.
        vec3 windowCentre=instanceMatrix[3].xyz;
        float roomId=fract(sin(dot(windowCentre,vec3(1.71,3.74,2.21)))*791.);
        aperture=vec4(uv,roomId,length(instanceMatrix[0].xyz)/max(.01,length(instanceMatrix[1].xyz)));`:
          opening?'aperture=bayOpening;':lamp?`
        vec3 centre=instanceMatrix[3].xyz;
        float roll=fract(sin(dot(centre,vec3(7.11,3.74,5.21)))*791.);
        aperture=vec4(uv,centre.y<7.&&abs(centre.x)<12.?roll*.26:roll,1.);`:''}
        vec3 eyeBuilt=vec3((gl_Position.xy+projectionMatrix[2].xy*gl_Position.w)/
          vec2(projectionMatrix[0][0],projectionMatrix[1][1]),-gl_Position.w);
        builtPoint=cameraPosition+eyeBuilt*mat3(viewMatrix);
        ${valley?'openSlope=sunInAir(builtPoint+64.*builtLight);':''}
        ${detail?`
        // Use a fixed plane orientation. Estimating a normal from two
        // neighbouring pixels loses precision at survey-scale coordinates.
        vec3 planeNormal=normal;
        #ifdef USE_INSTANCING
          mat3 axes=mat3(instanceMatrix);
          planeNormal=axes*(planeNormal/max(vec3(.00001),vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2]))));
        #endif
        builtPlane=normalize(mat3(modelMatrix)*planeNormal+vec3(.000001));`:''}`);
      const slot='#include <opaque_fragment>';
      // The local photograph often covers entire blocks. Restore mineral
      // grain below its sampling interval using the region's calibrated scan.
      const surface=texture?`
        uniform sampler2D finishScan;
        float siteFinish(vec3 p){
          vec2 q=vec2(.83*p.x+.56*p.z,-.56*p.x+.83*p.z)+vec2(.29,.87)*p.y;
          vec2 a=q*${pavement?'.76':'.19'},b=mat2(.65,.76,-.76,.65)*q*${pavement?'.26':'.064'};
          vec4 close=textureGrad(finishScan,.008+.484*fract(a),.484*dFdx(a),.484*dFdy(a));
          vec4 broad=textureGrad(finishScan,.008+.484*fract(b),.484*dFdx(b),.484*dFdy(b));
          float seam=clamp((close.g-.44)*1.95+(broad.g-.44)*1.48+
                           (close.a-.5)*.85+(broad.a-.5)*.82,-.65,.85);
          return 1.+seam*${pavement?'.33':outcrop?'.51':stone?'.77':'.39'}*(1.-smoothstep(140.,760.,distance(p,cameraPosition)));
        }
      `:'';
      const cloud=s.architecturalSun&&s.fragmentShader.includes('#define AERIE_CLOUD_SHADE');
      if(cloud){
        s.fragmentShader=s.fragmentShader.replace('#include <lights_fragment_end>',`
          #include <lights_fragment_end>
          float directShare=1.-.80*smoothstep(.0,.64,AERIE_CLOUD_SHADE);
          float openingLight=smoothstep(.0,.46,-AERIE_CLOUD_SHADE);
          vec3 sunBalance=mix(vec3(.50,.62,.75),vec3(1.),directShare)
                           +vec3(2.63,1.68,.79)*openingLight;
          reflectedLight.directDiffuse*=sunBalance;
          reflectedLight.directSpecular*=sunBalance;
        `);
      }
      const incident='builtIrradiance(builtPoint,'+(cloud?'directShare':'1.')+')';
      // The upward samples see the roof on both sides of a thin wall.
      // Restore lateral light only on the vertical part of the envelope.
      // An open ruin is lit from inside and out; keep only part of the shade.
      const light=m.userData.dryStone?'mix('+incident+',vec3(1.),.55)':(shine&&!stone&&!glazing?
        'mix('+incident+',vec3(1.),.163*(1.-smoothstep(.12,.64,abs((normal*mat3(viewMatrix)).y))))':incident)
        +(texture?'*siteFinish(builtPoint)':'');
      // Reflect the world's own horizon in the glazing. A low sun catches
      // metal edges and roof pitches while diffuse masonry remains matte.
      // Three supplies a view-space normal after its material bump mapping.
      // Measure courses along the actual wall or pitch. Let the filtered
      // photograph take over once a joint becomes subpixel during a bank.
      const courses=detail?`
        float jointProfile(float t) {
          float span=max(.006,fwidth(t));
          float d=abs(fract(t+.5)-.5);
          return (1.-smoothstep(.018,.065+.48*span,d))*
                 min(1.,.13/span)*(1.-smoothstep(.45,1.1,span));
        }
        float cladding(vec3 p,vec3 n){
          vec2 right=length(n.xz)>.055?normalize(vec2(n.z,-n.x)):vec2(1.,0.);
          float run=dot(p.xz,right);
          // Reference horizontal rows to a fixed level, independent of the
          // direction of the camera and the local micro-normal.
          float row=p.y/max(.29,length(n.xz));
          ${detail==='sheet'?`
          float seam=jointProfile(run/.54);
          float lip=jointProfile(run/.54+.095);
          float fluting=sin(run*11.6355)*(1.-smoothstep(.18,.57,fwidth(run/.54)));
          return 1.+.55*lip-.68*seam+.16*fluting;`:detail==='slate'?`
          float v=row/.26;
          float exposure=smoothstep(.01,.17,length(n.xz));
          float seam=jointProfile(v);
          float gap=jointProfile(run/.32+.5*mod(floor(v),2.));
          // Staggered shakes have different widths and weathering. Fade
          // grain as soon as a pixel spans more than one board.
          float footprint=max(fwidth(run/.32),fwidth(v));
          vec2 id=floor(vec2(run/.32+.5*mod(floor(v),2.),v));
          vec3 h=fract(id.xyx*vec3(.1031,.1030,.0973));
          h+=dot(h,h.yzx+33.33);
          float grain=fract((h.x+h.y)*h.z)-.5;
          float variation=grain*(1.-smoothstep(.12,.72,footprint));
          return 1.-exposure*(.57*seam+.29*gap-.36*variation);`:detail==='brick'?`
          float v=p.y/.098;
          float line=jointProfile(v);
          float bond=jointProfile(run/.246+.50*mod(floor(v),2.));
          return 1.+.31*max(line,bond);`:`
          float v=p.y/.185;
          float seam=jointProfile(v);
          return 1.+.23*jointProfile(v-.15)-.63*seam;`}
        }
      `:'';
      // A roof has a broad, slowly varying finish as well as individual
      // joints. Sample in real metres along the eave and down the pitch.
      // Runoff follows the fall line. Flat roofs use long welded rolls.
      const runoff=weathered?`
        float ageing(vec2 cell){
          vec3 h=fract(cell.xyx*vec3(.1031,.1030,.0973));
          h+=dot(h,h.yzx+33.33);
          return fract((h.x+h.y)*h.z);
        }
        float deposit(vec2 uv){
          vec2 p=floor(uv),f=fract(uv);
          f=f*f*(3.-2.*f);
          return mix(mix(ageing(p),ageing(p+vec2(1.,0.)),f.x),
                     mix(ageing(p+vec2(0.,1.)),ageing(p+1.),f.x),f.y);
        }
        vec3 finishAge(vec3 p,vec3 plane,vec3 shade){
          vec3 axis=plane.y<0.?-plane:plane;
          float slope=length(axis.xz);
          vec2 across=slope>.09?vec2(axis.z,-axis.x)/slope:vec2(.8,.6);
          vec2 uv=vec2(dot(p.xz,across),slope>.09?p.y/slope:dot(p.xz,vec2(-.6,.8)));
          // Flat membranes drain across the shorter axis of the roof. Use
          // low strips of standing water and the wider bands of repairs.
          ${deck?'uv=vec2(.999*p.x+.044*p.z,.999*p.z-.044*p.x);':''}
          float width=max(fwidth(uv.x),fwidth(uv.y));
          float broad=deposit(uv*vec2(.28,.165));
          float trails=deposit(uv*vec2(3.75,.32));
          float wet=smoothstep(.15,.88,.72*broad+.28*trails);
          float streak=(trails-.5)*(1.-smoothstep(.12,.44,width));
          vec3 aged=shade*mix(${tidyBrick?'vec3(1.03,1.015,1.),vec3(.82,.83,.85),.45*wet':'vec3(1.09,1.045,.97),vec3(.37,.42,.49),wet'});
          aged*=1.+${tidyBrick?'.08':'.39'}*streak;
          ${roof?`
          ${deck?`
          float runoff=deposit(uv*vec2(.075,.15)+.35*deposit(uv*.47));
          float tar=smoothstep(.48,.72,runoff);
          float seam=jointProfile(uv.x/3.7);
          aged*=mix(vec3(.96,.90,.81),vec3(.28,.34,.40),tar);
          aged*=1.-.22*seam;
          aged+=vec3(.044,.062,.092)*tar*(1.-abs(dot(plane,normalize(cameraPosition-p))));
          `:''}
          float roll=uv.x/${deck?'3.7':'1.25'};
          float weld=jointProfile(roll);
          float cap=jointProfile(roll+.086);
          float tint=ageing(vec2(floor(roll),18.));
          float sheet=.77+(.39*(tint-.5)-.61*weld+.44*cap)*(1.-smoothstep(.35,1.,width));
          aged*=mix(sheet,1.,smoothstep(.05,.17,slope));
          // Sample the overhead depth on both sides of the roof plane.
          // A drop to a lower roof or street leaves a dry lip. The uphill
          // side of a dormer, parapet or chimney retains dark runoff.
          vec3 plan=(builtSky*vec4(p,1.)).xyz*.5+.5;
          float near=1.-smoothstep(44.,65.,distance(p,builtStation));
          if(near>0.&&axis.y>.22){
            float barrier=coverAt(plan,vec2(.5,0.),3.7,.79);
            float lip=1.-coverAt(plan,vec2(.5,0.),2.6,-.77);
            aged*=1.+near*(.86*lip-.78*barrier);
            ${deck?`
            // Bitumen darkens by the equipment plinth. Match the shallow
            // step, not the full height of a roof parapet.
            float footing=coverAt(plan,vec2(.5,0.),3.1,.19);
            float skirt=coverAt(plan,vec2(.5,0.),7.7,.38);
            aged*=1.-near*min(.88,footing+.56*skirt);`:''}
          }
          // Damp surfaces reflect a wider patch of sky at grazing angles.
          float grazing=1.-abs(dot(plane,normalize(cameraPosition-p)));
          aged+=vec3(.033,.047,.062)*wet*grazing*grazing*builtStrength;`:''}
          return mix(shade,aged,(1.-smoothstep(110.,640.,distance(p,cameraPosition)))*${roof?'1.':'.86'});
        }`:'';
      const horizon=shine?`
        ${courses}
        ${runoff}
        uniform sampler2D builtHorizon;
        uniform vec3 builtLight;
        ${roof&&!stone&&!glazing&&detail&&!ribbed?`
        // Resolve the sloping lip at the foot of each shingle and the two
        // flanks of a standing seam before reflecting the sky and sun.
        vec3 pitchNormal(vec3 p,vec3 n,vec3 plane){
          vec3 axis=plane.y<0.?-plane:plane;
          float slope=length(axis.xz);
          vec3 along=slope>.001?vec3(axis.z,0.,-axis.x)/slope:vec3(1.,0.,0.);
          vec3 rise=cross(along,axis);
          float run=dot(p,along);
          float across=run/.54;
          float row=p.y/(.26*max(.29,slope));
          float roll=dot(p.xz,vec2(.8,.6))/1.25;
          float pitch=smoothstep(.06,.24,slope);
          float course=mix(roll,${raised?'across':'row'},pitch);
          float span=fwidth(course);
          float strength=1.-smoothstep(.11,.62,span);
          float seam=jointProfile(course+.08)-jointProfile(course-.08);
          vec3 edge=mix(vec3(.8,0.,.6),${raised?'along':'rise'},pitch);
          float ripple=deposit(vec2(run*.83,p.y*.29))-.5;
          vec3 relief=edge*(.64*seam+.14*ripple)*strength;
          // A folded panel catches a narrow strip of sky on one flank.
          // Use the continuous panel profile so the
          // highlight stays attached to the roof through a turn.
          float flank=sin(6.2831853*course)*(.18+.11*ripple);
          relief+=edge*flank*(1.-smoothstep(.29,.78,span));
          return normalize(n+relief*smoothstep(.05,.38,axis.y)*step(.0,n.y));
        }`:''}
        // Trace the broad reflection against the neighbourhood height
        // field. Test progressively wider cones so a post up close and
        // a roof across the street interrupt the view of the same sky.
        float streetHorizon(vec3 p,vec3 n,vec3 r){
          float reach=1.-smoothstep(35.,62.,distance(p,builtStation));
          if(reach<=0.||r.y>.93)return 0.;
          vec3 start=(builtSky*vec4(p+.22*n,1.)).xyz*.5+.5;
          vec3 stepRay=(builtSky*vec4(r,0.)).xyz*.5;
          float shade=0.;
          for(int i=0;i<4;i++){
            float t=1.8*exp2(float(i)*1.24);
            vec3 q=start+stepRay*t;
            float mask=coverAt(q,vec2(.5,0.),1.3+.32*t,.18+.09*t);
            shade=max(shade,mask*(1.-.013*t));
          }
          return reach*shade;
        }
        vec3 architecturalLight(vec3 p,vec3 n,vec3 base,vec3 diffuse,float sunlight){
          vec3 v=normalize(cameraPosition-p);
          ${roof&&!stone&&!glazing&&detail&&!ribbed?'n=pitchNormal(p,n,builtPlane);':''}
          vec3 r=reflect(-v,n);
          float facing=clamp(dot(n,v),0.,1.);
          float fresnel=pow(1.-facing,5.);
          float lit=max(0.,dot(n,builtLight))*sunlight;
          float shine=pow(max(0.,dot(r,builtLight)),${glazing?'127.':'22.'});
          float attenuation=1.-smoothstep(145.,460.,distance(cameraPosition,p));
          vec3 response=base;
          ${detail?`
          ${!ribbed&&!tidyBrick?'response*=cladding(p,builtPlane);':''}
          response=finishAge(p,builtPlane,response);`:''}
          vec3 aerieDressed=response;
          ${glazing?`
          vec2 uv=vec2(.5+atan(r.z,r.x)*.15915494,.5+asin(clamp(r.y,-1.,1.))*.31830989);
          vec3 sky=texture2D(builtHorizon,uv).rgb;
          sky=mix(${evening?'sky*vec3(.12,.17,.14)':'vec3(.17,.17,.135)'},sky,smoothstep(-.11,.12,r.y));
          float skyline=streetHorizon(p,n,r);
          vec3 opposite=mix(vec3(.018,.026,.035),vec3(.169,.104,.062),smoothstep(-.16,.89,dot(r,builtLight)));
          sky=mix(sky,opposite,.9*skyline);
          float reflection=mix(${metal?'.15':'.31'},.84,fresnel);
          response=mix(base,sky,reflection);`:`
          // Rough paint sees a broad part of the local sky. The shallow
          // reflection on a metal pitch stays narrower and brighter. Keep
          // the horizon dark below the eaves and stop specular light inside.
          float roof=smoothstep(.29,.91,n.y);
          float viewSky=smoothstep(-.22,.38,r.y);
          vec2 globe=vec2(.5+atan(r.z,r.x)*.15915494,.5+asin(clamp(r.y,-.999,.999))*.31830989);
          vec3 reflected=texture2D(builtHorizon,globe,2.8).rgb;
          vec3 skyTint=mix(vec3(.27,.38,.55),reflected,.62);
          float skylobe=(.049+.36*fresnel+.076*roof)*viewSky;
          ${roof&&!deck&&!stone?`
          // Condensation remains on sheltered roof slopes in the cool
          // light. Break its reflection along the drainage direction.
          float cool=1.-smoothstep(.12,.37,builtLight.y);
          float dew=cool*roof*viewSky*(1.-smoothstep(64.,205.,distance(p,cameraPosition)));
          vec2 fall=length(builtPlane.xz)>.05?normalize(builtPlane.xz):vec2(.8,.6);
          vec2 course=vec2(dot(p.xz,vec2(fall.y,-fall.x)),p.y);
          float film=smoothstep(.29,.69,deposit(course*vec2(.38,.17)));
          float gloss=dew*(.14+.86*film)*(.12+.71*pow(1.-facing,2.));
          response=mix(response,reflected,gloss*${evening?'.53':'.79'});
          `:''}
          float sheen=${stone?'.21':raised?'1.16':deck?'.21':roof?'.66':'.40'};
          float sunSide=dot(n,builtLight);
          float wrap=smoothstep(-.31,.74,sunSide);
          vec3 soft=mix(vec3(.60,.65,.72),vec3(1.13,1.04,.89),wrap);
          response*=mix(vec3(.92),soft,builtStrength);
          vec3 rim=vec3(1.08,.69,.31)*pow(max(0.,dot(r,builtLight)),12.);
          // Dry shingles scatter the light. Preserve their dark joints
          // instead of filling every crevice with a white sky reflection.
          float faceTone=dot(diffuse,vec3(.24,.68,.08));
          float polish=mix(.35,1.,smoothstep(.013,.19,faceTone));
          response+=builtStrength*polish*(skyTint*skylobe*sheen+rim*lit*sheen*.27);
          response+=diffuse*(vec3(.36,.27,.17)*lit+
            vec3(.061,.117,.189)*(.5+.5*n.y))*builtStrength;
          // Use local skylight and the solar bearing to separate the two
          // pitches, including where the source texture lacks a normal map.
          float skyAperture=smoothstep(-.09,.94,n.y);
          float sideSun=smoothstep(-.19,.71,sunSide)*clamp(sunlight,0.,1.);
          vec3 skyFill=mix(vec3(.93,.96,1.07),vec3(.90,.95,1.03),skyAperture);
          vec3 beamTint=mix(vec3(1.36,1.11,.84),vec3(1.20,1.12,1.02),
                            smoothstep(.05,.54,builtLight.y));
          vec3 facet=mix(skyFill,beamTint,sideSun);
          response*=mix(vec3(1.),facet,builtStrength*${stone?'.37':'.91'});
          ${roof&&!stone&&detail?`
          float rolled=clamp(dot(n,v),.0,1.);
          float band=smoothstep(.03,.41,r.y)*(1.-smoothstep(.66,.97,r.y));
          float litEdge=smoothstep(.14,.74,r.y)*pow(1.-rolled,2.);
          vec3 reflectedSky=mix(vec3(.065,.076,.098),skyTint*.29,band);
          // The underside of a neighbouring eave still catches diffuse
          // skylight. Exposed metal returns a much narrower sky image
          // along the standing seam than asphalt or split cedar.
          float visibleSky=1.-streetHorizon(p,n,r);
          float panelGlow=(.14+.77*litEdge+.24*band)*smoothstep(.16,.61,n.y)*visibleSky;
          float faceSun=smoothstep(.06,.69,sunSide)*clamp(sunlight,.0,1.);
          float grazing=pow(1.-rolled,2.);
          float reflectCove=smoothstep(.03,.32,r.y)*visibleSky;
          vec3 highSky=mix(vec3(.038,.057,.091),reflected,reflectCove);
          float sheenWidth=${raised?'.83':deck?'.13':'.26'};
          float weight=roof*sheenWidth*(.19+.54*grazing+.21*faceSun);
          float nearPitch=1.-smoothstep(68.,178.,distance(p,cameraPosition));
          vec3 coated=response*mix(vec3(.49,.54,.59),vec3(1.38,1.19,1.02),faceSun);
          coated+=highSky*weight*(.24+.76*polish);
          ${deck?`
          // A membrane darkens where rain collects between raised seams.
          // Long shallow patches return the cloud colour. Ribs, repairs
          // and the dry margins keep the original roof photograph.
          vec2 plan=vec2(.999*p.x+.044*p.z,.999*p.z-.044*p.x);
          float swell=deposit(plan*vec2(.15,.24));
          float wear=deposit(plan*vec2(.44,.63)+vec2(.41,1.4)*swell);
          float edge=abs(fract(plan.x/3.7+.5)-.5);
          float foot=max(fwidth(plan.x),fwidth(plan.y));
          float puddle=smoothstep(.42,.62,.63*swell+.37*wear)*
                       smoothstep(.016,.091+foot*.16,edge)*(1.-smoothstep(.28,1.28,foot));
          float skyWeight=visibleSky*(.22+.56*pow(1.-rolled,1.7));
          vec3 pool=coated*vec3(.41,.46,.55)+skyWeight*highSky;
          coated=mix(coated,pool,puddle);`:''}
          response=mix(response,coated,nearPitch*roof*builtStrength);
          response+=reflectedSky*panelGlow*builtStrength*${raised?'1.1':'.43'};
          // Use the installed roof plane, never a bump or the camera, to
          // align the covering. Projected widths are in metres per pixel.
          vec3 top=builtPlane.y<0.?-builtPlane:builtPlane;
          float slopeXZ=length(top.xz);
          vec2 eave=slopeXZ>.016?vec2(top.z,-top.x)/slopeXZ:vec2(.999,.044);
          vec3 sideAxis=vec3(eave.x,0.,eave.y);
          vec3 upAxis=cross(top,sideAxis);
          vec2 metres=vec2(dot(p,sideAxis),dot(p,upAxis));
          vec2 fieldWidth=max(fwidth(metres),vec2(.001));
          float skyward=smoothstep(.12,.38,top.y)*smoothstep(.08,.41,n.y);
          float roofReach=skyward*(1.-smoothstep(75.,191.,distance(cameraPosition,p)));
          vec3 covering=response;
          ${deck?`
          // Weathering gathers on the sheltered side of membrane laps. Use
          // the same roll spacing as the finish, with staggered end laps.
          vec2 membrane=plan;
          vec2 matUV=membrane/vec2(3.7,9.3);
          matUV.y+=.37*mod(floor(matUV.x),3.);
          float jointX=jointProfile(matUV.x);
          float jointY=jointProfile(matUV.y);
          float warmRoll=ageing(floor(matUV));
          float scuff=deposit(membrane*vec2(.28,.55));
          float waterline=deposit(membrane*.12+.35*scuff);
          float mineral=smoothstep(.33,.69,.42*scuff+.58*waterline);
          float asphalt=smoothstep(.30,.62,.32*warmRoll+.68*waterline);
          vec3 grit=mix(vec3(.43,.47,.49),vec3(1.28,1.17,1.04),mineral);
          vec3 bitumen=response*grit*(.78+.36*warmRoll);
          bitumen+=vec3(.039,.033,.024)*mineral*polish;
          float seam=max(.68*jointX,.53*jointY);
          float lap=max(jointProfile(matUV.x+.038),jointProfile(matUV.y+.019));
          covering=bitumen*(1.-.47*seam+.18*lap);
          covering+=highSky*asphalt*(.018+.105*grazing)*visibleSky;
          `:raised?`
          // Panel bowing stretches the reflected sky along the fall.
          float fine=1.-smoothstep(.18,.64,fieldWidth.x/.54);
          float flake=deposit(metres*vec2(.48,.24));
          float chalk=deposit(metres*vec2(2.47,.46)+.12*flake);
          ${ribbed?'float ripple=fine*(chalk-.5)*.48;':`
          float steel=metres.x/.54;
          float temper=ageing(vec2(floor(steel),13.));
          float ripple=fine*(.48-temper+.22*sin(6.2831853*steel));`}
          vec3 bent=normalize(top+sideAxis*(ripple*.39+.16*(chalk-.5)));
          vec3 angle=reflect(-v,bent);
          float strip=smoothstep(-.08,.42,angle.y);
          float bank=pow(max(.0,dot(angle,builtLight)),18.);
          vec3 zinc=mix(vec3(.31,.35,.38),vec3(1.12,1.14,1.09),smoothstep(.22,.78,.55*flake+.45*chalk));
          covering=response*zinc*(.54+.41*ripple);
          covering+=visibleSky*strip*(.032+.17*grazing)*mix(skyTint,highSky,.72);
          covering+=vec3(1.,.78,.58)*bank*faceSun*.51;
          // Retain the paint pigment below the sky reflection.
          covering+=diffuse*vec3(.61,.54,.37)*(.39+.72*flake);
          `:`
          // A split shake tapers uphill. Project its lower edge toward
          // the eye and cast the lip onto the next row in sunlight.
          float incline=smoothstep(.085,.23,slopeXZ);
          vec2 boardSize=vec2(.32,.26);
          float overlap=.034;
          vec2 gaze=vec2(dot(v,sideAxis),dot(v,upAxis))/max(.27,dot(v,top));
          vec2 plank=(vec2(metres.x,p.y/max(.29,slopeXZ))+gaze*overlap)/boardSize;
          float stagger=.5*mod(floor(plank.y),2.);
          plank.x+=stagger;
          float resolved=1.-smoothstep(.16,.89,max(fieldWidth.x,fieldWidth.y)/.26);
          float lengthVariation=ageing(floor(plank))-.5;
          float rise=fract(plank.y);
          float edgeWidth=fieldWidth.y/.26;
          float stepWidth=clamp((overlap/.26)*dot(upAxis,builtLight)/max(.26,dot(top,builtLight)),.03,.58);
          float lip=1.-smoothstep(.025,.12+.37*edgeWidth,rise);
          float shadowLip=faceSun*smoothstep(.995-stepWidth-.38*edgeWidth,1.-stepWidth+.38*edgeWidth,rise);
          float shakeEnd=1.-smoothstep(.012,.068+.38*fieldWidth.x/.32,abs(fract(plank.x+.5)-.5));
          float split=deposit(metres*vec2(1.78,.35));
          float grainBand=deposit(metres*vec2(.27,.24)+.31*split);
          float exposureRoof=clamp(.29+.82*faceSun+.19*visibleSky,.08,1.);
          float dry=smoothstep(.22,.78,.45*split+.55*grainBand+.09*(exposureRoof-.5));
          float fleck=deposit(metres*vec2(.83,1.22));
          vec3 wood=mix(vec3(.36,.40,.45),vec3(1.04,.93,.84),dry);
          wood=mix(wood,vec3(.54,.63,.69),smoothstep(.47,.88,.73*fleck+.27*dry)*.71);
          float tile=1.+resolved*(.46*lengthVariation+.32*lip-.44*shadowLip-.34*shakeEnd);
          vec3 shingles=response*wood*tile;
          shingles+=vec3(.028,.022,.013)*dry*exposureRoof;
          covering=mix(response,shingles,incline);
          `}
          ${island?`
          // The dark slate catches a band of sunset along its cleavage.
          // Filter away individual tile reflections on the opposite bank.
          float cleft=deposit(metres*vec2(.73,.36));
          float raking=pow(1.-clamp(dot(v,top),.0,1.),2.);
          float horizonBand=1.-smoothstep(.18,.93,abs(r.y));
          vec3 sunset=vec3(.81,.42,.24)*(.19+.81*smoothstep(-.2,.88,dot(r,builtLight)));
          vec3 islandSky=mix(vec3(.11,.17,.24),sunset,.31+.69*horizonBand);
          vec3 slate=diffuse*vec3(.81,.83,.87)*(.59+.41*cleft);
          float polishRock=visibleSky*(.24+.76*cleft)*(.35+.87*raking);
          covering=covering*vec3(.84,.67,.43)+slate+islandSky*polishRock;
          `:evening?`
          // The moonlit side of a wet roof sees a broad reflection of
          // the open sky. Keep its tint separate from the window lamps.
          float dewSky=visibleSky*(.35+.65*smoothstep(.1,.8,r.y));
          covering+=dewSky*vec3(.017,.041,.058)*(.27+.73*deposit(metres*vec2(.23,.39)));
          `:''}
          // The orientation of the roof sets the broad sky reflection.
          // Use the undisturbed plane to sample a filtered band of sky.
          // A grazing view sees farther along a sheet than across it.
          vec3 reflectedRay=reflect(-v,top);
          vec2 skyUV=vec2(.5+atan(reflectedRay.z,reflectedRay.x+.000001)*.15915494,
                          .5+asin(clamp(reflectedRay.y,-.999,.999))*.31830989);
          vec3 vault=textureLod(builtHorizon,skyUV,4.1).rgb;
          float viewDome=visibleSky*smoothstep(-.06,.33,reflectedRay.y);
          vec3 vaultTint=mix(vec3(.036,.053,.074),vault,viewDome);
          float exposureTop=smoothstep(-.07,.64,dot(top,builtLight))*clamp(sunlight,.0,1.);
          float skyAngle=clamp(dot(v,top),0.,1.);
          float fresnelTop=.052+.948*pow(1.-skyAngle,4.);
          ${raised?`
          // A rolled sheet bends between the two folds. Integrate the
          // bright shoulder along the rib. Lose individual edges first.
          ${ribbed?`
          // Profiled roofs already turn the normal along each real rib.
          float rollReturn=clamp(.46+dot(n-top,sideAxis)*.78+.28*(chalk-.5),.0,1.);
          float sheetTint=chalk-.5;
          `:`
          float segment=metres.x/.54;
          float wave=sin(6.2831853*segment)*fine;
          float sheetTint=(ageing(vec2(floor(segment),29.))-.5)*fine;
          float opening=dot(v,sideAxis);
          float rollReturn=clamp(.46+.47*wave*opening+.47*sheetTint,.0,1.);
          `}
          float flare=smoothstep(.25,.91,rollReturn);
          vec3 zincSky=vaultTint*vec3(.87,.94,1.)*(.16+.62*flare+.42*fresnelTop);
          float gleam=.13+.63*max(0.,dot(top,builtLight))*clamp(sunlight,0.,1.);
          vec3 sheet=covering*(.64+.28*rollReturn)+zincSky*gleam;
          sheet+=diffuse*(.27+.97*exposureTop)*(.75+.31*sheetTint);
          covering=mix(covering,sheet,.91);
          `:deck?`
          // Rough mineral felt still returns the cloud behind a break
          // in the water film. Keep the raised laps and equipment dark.
          float reflectFilm=.028+.22*puddle+.17*fresnelTop;
          covering=covering*(.74+.29*exposureTop)+vaultTint*reflectFilm*(1.-.77*seam);
          `:`
          // Each course has a brighter exposed butt and a darker covered
          // head. Integrate the edge when the footprint crosses a course.
          float grainWeight=1.-smoothstep(.045,.28,fieldWidth.x);
          float head=smoothstep(.36,1.,rise)*resolved;
          float sunBleach=smoothstep(.17,.78,.58*grainBand+.42*split);
          ${slate?`
          vec3 exposed=mix(vec3(.41,.47,.52),vec3(.75,.82,.85),sunBleach);
          `:`
          vec3 exposed=mix(vec3(.48,.47,.45),vec3(.97,.78,.54),sunBleach);
          `}
          float across=1.+grainWeight*.44*lengthVariation;
          vec3 panel=diffuse*exposed*across*(.30+1.02*exposureTop);
          vec3 horizon=vaultTint*(.056+.22*fresnelTop)*(.72+.36*dry);
          vec3 boards=(covering*.79+panel+horizon)*(.93-.38*head+.48*lip*resolved);
          covering=mix(covering,boards,incline);
          `}
          response=mix(response,covering,roofReach*${evening?'.67':'builtStrength'});
          `:''}
          // The sky comparison directly above a wall includes its own
          // roof. Look out beyond the eave to find the actual daylight
          // aperture. The narrow sample still locates balconies and bays.
          ${!stone?`
          float sideways=1.-smoothstep(.18,.77,abs(n.y));
          float nearWall=sideways*(1.-smoothstep(58.,84.,distance(p,builtStation)));
          if(nearWall>.001){
            vec3 across=normalize(vec3(n.x,.001,n.z));
            vec3 eave=(builtSky*vec4(p+.43*across,1.)).xyz*.5+.5;
            vec3 street=(builtSky*vec4(p+2.26*across,1.)).xyz*.5+.5;
            float ledge=coverAt(eave,vec2(.5,0.),1.42,.58);
            float closed=coverAt(street,vec2(.5,0.),6.3,1.93);
            float windowSky=1.-clamp(.51*ledge+.69*closed,0.,1.);
            vec3 returned=diffuse*mix(vec3(.11,.17,.31),vec3(.62,.49,.34),sideSun);
            response+=nearWall*(.15+.65*windowSky)*returned*builtStrength;
            response*=1.+nearWall*(.38*windowSky-.17*ledge);
            // Measure daylight at each jamb. A gap between houses admits
            // warm low light through one end, leaving a cool recess under
            // projecting trim. Sample in wall space so the break stays put.
            vec3 lateral=vec3(across.z,0.,-across.x);
            vec3 reach=(builtSky*vec4(lateral*2.8,0.)).xyz*.5;
            float west=coverAt(street+reach,vec2(.5,0.),4.2,1.57);
            float east=coverAt(street-reach,vec2(.5,0.),4.2,1.57);
            float openingSky=(1.-closed)*(.97-.37*(west+east));
            float slant=(east-west)*dot(lateral,builtLight);
            float groundReturn=(.18+.91*openingSky+.30*slant)*(1.-.78*ledge);
            vec3 warm=mix(vec3(.32,.43,.58),vec3(1.0,.84,.66),smoothstep(-.33,.51,sunSide+.39*slant));
            // Keep the reflectance of the original brick and timber.
            float albedo=max(.084,dot(diffuse,vec3(.24,.68,.08)));
            vec3 bounce=diffuse*warm*max(.0,groundReturn)*(.15+.22*inversesqrt(albedo));
            response+=nearWall*builtStrength*bounce;
            response*=1.+nearWall*(.29*openingSky-.25*ledge-.13*closed);
          }`:''}
          // Keep directional detail in pale siding in afternoon light.
          vec3 excess=max(vec3(0.),response-.55);
          response-=excess*excess/(excess+.68);`}
          ${glazing||evening?'':`
          // Sun and sky are already in the base light. Stacked in full,
          // these extras made walls glow and bleached the roofs.
          vec3 aerieShape=pow(max(response/max(aerieDressed,vec3(.004)),vec3(0.)),
                              vec3(mix(.3,.45,smoothstep(.29,.91,n.y))));
          // A face turned from the sun still sees half the sky and lit yard.
          aerieShape+=vec3(.24,.26,.29)*(1.-smoothstep(0.,.25,lit));
          response=aerieDressed*aerieShape*1.16;`}
          response+=vec3(1.,.75,.46)*shine*lit*${glazing?'1.47':'.23'}*builtStrength;
          ${valley?`
          // Cool skylight still reaches a street under a ridge.
          response*=mix(vec3(.57,.67,.81),vec3(1.),openSlope);`:''}
          return mix(base,response,attenuation);
        }
      `:'';
      // Project the viewing ray past the jamb, through curtains and onto
      // the floor or far wall. All coordinates move with the pane itself.
      const interior=opening?`
        ${glazed?'uniform sampler2D builtHorizon;uniform vec3 builtLight;':''}
        vec3 roomBehindGlass(vec3 outside,vec3 n,vec3 pigment) {
          vec2 st=aperture.xy;
          float seed=aperture.z;
          float width=max(.24,aperture.w);
          vec3 viewRay=normalize(cameraPosition-builtPoint);
          float facing=clamp(dot(viewRay,n),0.,1.);
          vec2 across=vec2(n.z,-n.x)*(gl_FrontFacing?1.:-1.);
          vec2 ray=-vec2(dot(viewRay.xz,across)/width,viewRay.y)/max(.15,facing);
          vec2 footprint=max(fwidth(st),vec2(.002));
          float px=max(footprint.x,footprint.y);
          float visible=(1.-smoothstep(.13,.37,px))*smoothstep(.09,.43,facing)*step(.01,aperture.w);
          vec2 gap=min(st,1.-st);
          float rim=min(gap.x*width,gap.y);
          float trim=smoothstep(.002,.055+px*.37,rim);
          vec2 drape=st+ray*.105;
          float left=.023+.30*seed,right=.97-.27*fract(seed*15.);
          float curtain=1.-smoothstep(-px*.6,.018+px*.6,min(drape.x-left,right-drape.x));
          float folds=.81+.19*cos(63.*drape.x)*(1.-smoothstep(.02,.12,footprint.x));
          float shadeTop=.99-.53*pow(fract(seed*7.9),2.);
          float blind=smoothstep(shadeTop-px*.5,shadeTop+.015+px*.5,drape.y);
          float slats=.88+.12*cos(138.*drape.y)*(1.-smoothstep(.01,.052,footprint.y));
          // Intersect a ray with a room wider than the opening. Side and
          // floor hits stay continuous even when the eagle crosses a bay.
          vec2 reach=(mix(vec2(-.52,-.58),vec2(1.52,1.46),step(vec2(0.),ray))-st)/
                     (mix(vec2(-1.),vec2(1.),step(vec2(0.),ray))*max(abs(ray),vec2(.0001)));
          float depth=min(1.8,min(reach.x,reach.y));
          vec2 hit=st+ray*depth;
          float floorHit=1.-smoothstep(-.58,-.48,hit.y);
          float day=(.42+.52*seed)*exp(-depth*.91)*(.50+.57*floorHit);
          vec3 fabric=mix(vec3(.15,.19,.19),vec3(.64,.47,.31),fract(seed*8.3));
          vec3 room=mix(vec3(.061,.050,.043)*day,fabric*folds*.34,curtain);
          room=mix(room,vec3(.24,.203,.157)*slats,blind);
          ${world.region==='acadia'?`
          // The original light mask alone decides which windows are occupied.
          float lamp=exp(-3.7*length(hit-vec2(.1+.91*seed,.35)));
          room=outside*(.57+.33*curtain*folds+.41*blind*slats+1.38*lamp);`:`
          room+=outside*(.19+.32*(1.-facing));
          room*=.65+.35*trim;`}
          ${opening==='public'?`
          // Leave the transaction booths and visitor gallery unobstructed.
          room=outside*(.72+.25*trim)+vec3(.043,.045,.051)*day;`:''}
          ${opening==='mapped'?`
          // Preserve photographed surrounds and crossing mullions.
          visible*=smoothstep(.075,.16,min(gap.x,gap.y))*
            (1.-smoothstep(.15,.44,dot(pigment,vec3(.21,.72,.07))));`:''}
          ${opening==='sash'?`
          float rail=1.-smoothstep(.007,.026+footprint.y*.45,abs(st.y-.49));
          room=mix(room,vec3(.40,.37,.30),rail*min(1.,.05/footprint.y));`:''}
          vec3 aerieFarGlass=outside;
          ${!(shine||glazed)||world.region==='acadia'?'':`
          // A second image sits on the front pane even with the curtains
          // drawn. Keep it outside the room projection and off the trim.
          vec3 rayOut=reflect(-viewRay,n);
          float mirrorU=.5+atan(rayOut.z,rayOut.x)*.15915494;
          float lane=${shine?'1.-streetHorizon(builtPoint,n,rayOut)':'1.'};
          // Old panes are never flat, so one of them takes in yard, tree
          // line and sky even when the eagle looks down on it.
          float lift=rayOut.y+(st.y-.5)*.55+(fract(seed*3.7)-.5)*.22;
          float skyline=-.15+.05*sin(mirrorU*91.+seed*6.)+.032*sin(mirrorU*233.+st.x*7.+seed*19.)
                        +.022*sin(mirrorU*523.+st.x*17.+seed*41.);
          vec3 mirror=mix(vec3(.11,.135,.09),vec3(.42,.39,.32),
                          smoothstep(.3,.8,fract(seed*5.7+mirrorU*23.+st.x*.4)))*(.72+.5*seed);
          mirror=mix(mirror,vec3(.055,.075,.062),smoothstep(skyline-.15,skyline-.11,lift));
          vec3 above=1.35*texture2D(builtHorizon,vec2(mirrorU,.5+asin(clamp(lift,.03,.6))*.31830989)).rgb;
          mirror=mix(mirror,above,smoothstep(skyline-.015,skyline+.025,lift)*lane);
          // The yard in front of a shaded wall is often still in the sun, but
          // the wall's own light factor is applied to the whole pane later.
          mirror*=1.+.9*(1.-smoothstep(0.,.35,dot(n,builtLight)));
          ${world.region==='dixville'?'mirror=dot(mirror,vec3(.24,.61,.15))*vec3(.74,.96,1.30);':''}
          float coat=min(.92,(.34+.5*pow(1.-facing,3.))*(.65+.7*seed));
          ${opening==='public'?'coat*=.35;':''}
          // Past the range where a room resolves, the pane stays a mirror.
          ${opening==='sash'||opening==='instanced'?'aerieFarGlass=mix(vec3(.04,.044,.05),mirror,coat);':''}
          room=mix(room,mirror,trim*coat);
          // The frame stands proud of the glass: its head and the jamb on
          // the sunny side throw a narrow shadow across the pane.
          float aerieSunN=dot(builtLight,n);
          vec2 aerieCast=vec2(dot(builtLight.xz,across),builtLight.y)/max(.25,aerieSunN);
          float aerieHead=smoothstep(.915-.055*clamp(aerieCast.y,0.,2.)-px,.93+px,st.y);
          float aerieSide=1.-smoothstep(.035+.04*min(2.,abs(aerieCast.x))-px,.05+.05*min(2.,abs(aerieCast.x))+px,
                                        aerieCast.x>0.?1.-st.x:st.x);
          room*=1.-(.34+.26*step(0.,aerieSunN))*max(aerieHead,aerieSide*step(0.,aerieSunN));`}
          return mix(aerieFarGlass,room,.9*visible);
        }
      `:'';
      // The room is lit from within. Add the warm contribution after
      // exterior shadows, but before fog, exposure and tone mapping.
      const rooms=lamp?`
        uniform float occupiedDusk;
        vec3 guestRoom(vec3 pigment){
          float seed=aperture.z;
          vec2 uv=aperture.xy;
          float edge=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
          float open=smoothstep(.012,.109,edge)*step(.05,aperture.w);
          float lit=1.-smoothstep(${panes?'.22,.31':dormer?'.52,.65':'.32,.46'},seed);
          float pool=exp(-3.2*distance(uv,vec2(.26+.5*fract(seed*21.),.4)));
          float curtain=.52+.48*smoothstep(.1,.32,min(uv.x,1.-uv.x));
          ${opening==='mapped'?'open*=1.-smoothstep(.09,.42,dot(pigment,vec3(.21,.72,.07)));':''}
          ${opening==='sash'?'open*=smoothstep(.011,.054,abs(uv.y-.49));':''}
          ${dormer?`
          // Keep the thin lead cames dark. Fade them into the average pane
          // as their projected width falls below one sample.
          float lattice=abs(abs(uv.x-.5)+abs(uv.y-.5)-.42);
          float margin=max(.014,fwidth(lattice)*.63);
          open*=1.-(1.-smoothstep(.011,.011+margin,lattice))*min(1.,.034/margin);
          open*=2.1;`:''}
          vec3 tint=mix(vec3(1.8,.47,.064),vec3(1.5,.63,.17),fract(seed*17.));
          // Maintain a soft shade behind the transom. Light belongs to
          // the room and the sash keeps its original, unlit frame.
          float frost=smoothstep(.56,.97,uv.y);
          float warmth=fract(seed*73.1);
          float strip=exp(-7.7*abs(uv.y-.67))*(1.-smoothstep(.04,.35,abs(uv.x-.53)));
          vec3 bulb=mix(vec3(1.,.18,.009),vec3(1.,.38,.054),warmth);
          vec3 room=mix(tint,bulb*2.22,.96);
          float strength=(.64+1.87*pool+.88*strip)*(.77+.46*frost);
          return room*open*lit*occupiedDusk*curtain*strength;
        }`:'';
      // In full daylight a lit room is far darker than the wall around it.
      if(lamp)s.uniforms.occupiedDusk={value:1-T.MathUtils.smoothstep(world.sunDirection.y,.08,.22)};
      const bounce=world.region==='acadia'?'vec3(.025,.037,.059)':'vec3(.13,.14,.16)';
      const skyFill=lowHorizon?`
        // Vertical surfaces in shade still see the horizon below an eave.
        // Keep this term outside the direct sun shadow, but preserve local
        // contrast in recessed window bays and under projecting sills.
        {
          vec3 up=normalize(normal*mat3(viewMatrix));
          float wall=1.-smoothstep(.29,.69,abs(up.y));
          float reach=1.-smoothstep(91.,212.,distance(cameraPosition,builtPoint));
          if(wall*reach>.001){
            vec3 outwards=normalize(vec3(up.x,.001,up.z));
            vec3 projection=(builtSky*vec4(builtPoint+outwards*1.72,1.)).xyz*.5+.5;
            float canopy=coverAt(projection,vec2(.5,.0),2.3,1.04);
            float toward=smoothstep(-.81,.73,dot(outwards,builtLight));
            ${evening?`
            vec3 indirect=vec3(.032,.067,.16);`:`
            float heading=.5+atan(outwards.z,outwards.x)*.15915494;
            vec3 lowSky=textureLod(builtHorizon,vec2(fract(heading-.056),.546),3.).rgb;
            vec3 highSky=textureLod(builtHorizon,vec2(fract(heading+.056),.61),3.).rgb;
            vec3 side=mix(vec3(.56,.53,.52),vec3(.72,.60,.46),toward);
            float lowSun=1.-smoothstep(.11,.36,builtLight.y);
            vec3 indirect=mix(side,.5*(lowSky+highSky),.39)*lowSun;`}
            vec3 weights=vec3(.24,.67,.09);
            float ambient=max(.0,dot(outgoingLight,weights));
            float reflectance=max(.031,dot(diffuseColor.rgb,weights));
            float response=ambient/(ambient+.13*reflectance);
            float shade=response/(1.+3.6*ambient);
            vec3 albedo=mix(diffuseColor.rgb,sqrt(max(diffuseColor.rgb,vec3(0.))),.31);
            outgoingLight+=albedo*indirect*wall*reach*shade*(1.-.76*canopy)*(1.68+.59*toward);
          }
        }
      `:'';
      const fill=lit?(cloud?`
        // Diffuse sky exposure persists on the dark side of the building.
        float vault=.5+.5*normalize(normal*mat3(viewMatrix)).y;
        outgoingLight+=diffuseColor.rgb*(vec3(.28,.35,.47)*(.43+.69*vault)*(.54+.56*(1.-directShare))
                                       +vec3(.58,.36,.18)*openingLight);
        `:'')+'outgoingLight+=diffuseColor.rgb*'+bounce+';\n'+
        (shine?'outgoingLight=architecturalLight(builtPoint,normalize(normal*mat3(viewMatrix)),outgoingLight,diffuseColor.rgb,'+(cloud?'directShare+openingLight':'1.')+');\n':''):'';
      if(s.fragmentShader.includes(slot)){
        s.fragmentShader=bayVarying+varying+glsl+surface+horizon+interior+rooms+"\n"+s.fragmentShader.replace(slot,
          fill+(opening?'outgoingLight=roomBehindGlass(outgoingLight,normalize(normal*mat3(viewMatrix)),diffuseColor.rgb);\n':'')+'outgoingLight*='+light+';\n'+skyFill+(spill?'outgoingLight+=totalEmissiveRadiance*1.48;\n':'')+(lamp?'outgoingLight+=guestRoom(diffuseColor.rgb);\n':'')+slot);
      }else{
        s.fragmentShader=varying+glsl+surface+"\n"+finishMain(s.fragmentShader,'gl_FragColor.rgb*=sqrt('+light+');');
      }
    };
    m.needsUpdate=true;
  }
  const eastern=world.buildings?.parts?.eastern?.group;
  const fittings=scene.userData.buildingFittings;
  if(fittings)fittings.managed=true;
  const streamed=new Map();
  function register(o,local=false){
    if(!o.isMesh||o.isSkinnedMesh)return;
    if(!local)o.userData.prepareBank=true;
    const mats=Array.isArray(o.material)?o.material:[o.material];
    for(const m of mats){
      if(m.isMeshStandardMaterial||m.isMeshLambertMaterial||m.isMeshPhongMaterial||m.isMeshBasicMaterial||m.uniforms?.siteOrtho)install(m,o);
    }
    if(!mats.some(m=>!m.transparent&&!m.isShaderMaterial&&m.depthWrite&&
      !m.customProgramCacheKey().includes('eastern-open-window-surround')))return;
    // Reuse instance transforms for beams, sills and trim. The depth pass
    // must not allocate, edit or dispose the source instance buffer.
    const proxy=o.isInstancedMesh?new T.InstancedMesh(o.geometry,material,0):new T.Mesh(o.geometry,material);
    if(o.isInstancedMesh){
      proxy.instanceMatrix=o.instanceMatrix;proxy.count=o.count;
      proxy.boundingSphere=o.boundingSphere;
    }
    // The visitor centre includes a separate surveyed ground mesh.
    // It casts a real shadow towards the sun but is not a roof or a
    // deck. Keep it out of both overhead structure height maps.
    if(/bedrock and forest floor/i.test(o.name))proxy.layers.set(1);
    proxy.matrixAutoUpdate=false;
    casters.add(proxy);
    if(local)streamed.set(o,proxy);else pairs.push([o,proxy]);
  }
  // These original structures precede installWorldBuildings, which tags
  // only new or replaced meshes. Keep the combined Hamnøy road batch
  // out of the shadow maps. The district has separate quay and roof meshes.
  function nativeStructure(o){
    return o.userData.stationFine!==undefined||
      o.parent?.name==='Yellowstone · mapped timber buildings'||
      /^(Lake survey · (boards|shingles|metal|fieldstone)$|Hamnøy (district · |timber siding$|ribbed metal roofs$)|Crater Lake · registered structures$|Surry gatehouse · coursed granite)/.test(o.name);
  }
  scene.traverse(o=>{
    if(!o.isMesh||eastern&&o.parent?.parent===eastern)return;
    if(o.isWater&&o.material?.userData?.standWater)groundReceiver(o.material,true);
    if(!o.userData.builtScenery&&o.userData.terrainCaster&&!o.isInstancedMesh&&o.material?.isShaderMaterial){
      groundReceiver(o.material);
    }
    if(o.userData.builtScenery||nativeStructure(o)||/^(Weirs historic pier|Weirs Beach · surveyed|Keene (roof|streetPhoto|smooth|brick|slate|trim|siding|paintedSiding|churchBoards|shingle|glass|upperSash|shopDisplay|cafeDisplay)|Rockwood public landing|Cabin |Lakeside |Dixville (Tillotson|Hampshire House|clapboard)|Hampshire House · |Eliassen cabin |Lucknow (fitted masonry|tiled ridges))/.test(o.name))register(o);
  });
  groundReceiver(world.flightTerrain?.groundMaterial);
  groundReceiver(world.flightTerrain?.tuftMaterial);
  // The town and fittings builders load at cell boundaries. Only retain
  // proxies for the currently loaded batches and never own their geometry.
  function syncCells(pos){
    if(!eastern&&!fittings)return;
    const current=new Set();
    function track(o){
      if(!o.isMesh)return;
      current.add(o);
      if(!streamed.has(o)){
        world.receiveWeather?.(o);
        register(o,true);
      }
    }
    eastern?.traverse(track);
    if(fittings){
      for(const load of fittings.loaders)load(pos);
      for(const group of fittings.active)group.traverse(track);
    }
    for(const [o,proxy] of streamed)if(!current.has(o)){
      casters.remove(proxy);streamed.delete(o);
    }
  }
  // Project the six photographed cross-sections facing the sun. Only the
  // direct-light tile needs these. The overhead tile must stay clear so that
  // the existing survey of woodland enclosure still supplies the skylight.
  const stand=world.landscape?.woodland;
  function makeBoughs(){
    if(!stand?.colourAtlas||!world.sunDirection||world.region==='acadia')return null;
    const count=4096,geometry=new T.InstancedBufferGeometry();
    const roots=new T.InstancedBufferAttribute(new Float32Array(count*4),4);
    const sizes=new T.InstancedBufferAttribute(new Float32Array(count*3),3);
    const planes=[],index=[];
    for(let i=0;i<6;i++){
      const j=i*4;
      for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]])planes.push(u,v,i);
      index.push(j,j+1,j+2,j,j+2,j+3);
    }
    geometry.setIndex(index);
    geometry.setAttribute('position',new T.Float32BufferAttribute(planes,3));
    geometry.setAttribute('root',roots);geometry.setAttribute('form',sizes);
    const cutout=new T.ShaderMaterial({
      side:T.DoubleSide,colorWrite:false,blending:T.NoBlending,
      uniforms:{specimens:{value:stand.colourAtlas},sun:{value:world.sunDirection}},
      vertexShader:window.aerieWoodland.growthGLSL+`
        attribute vec4 root;
        attribute vec3 form;
        uniform vec3 sun;
        varying vec2 st;
        void main(){
          float yaw=6.2831853*fract(root.w*17.319);
          mat2 spin=mat2(cos(yaw),-sin(yaw),sin(yaw),cos(yaw));
          vec2 local=sun.xz*spin;
          vec3 projected=abs(vec3(local.y,local.x,sun.y));
          float slice=position.z;
          float depth=(slice+.5)/3.-1.;
          vec3 p=vec3(position.xy,depth);
          float axis=0.;
          if(projected.y>projected.x){axis=1.;p=p.zyx;}
          if(projected.z>max(projected.x,projected.y)){axis=2.;p=vec3(position.x,depth,position.y);}
          vec2 tile=vec2(mod(form.z,2.)*6.+slice,floor(form.z/2.)*3.+axis);
          st=(tile+(96.+92.*vec2(position.x,-position.y))/192.)/12.;
          vec2 lean=fract(root.w*vec2(27.83,61.17))-.5;
          vec2 shape=grownBranch(p.xz,.5+.5*p.y,crownHabit(root.xz),step(3.5,form.z));
          vec2 foot=spin*(shape+lean*.15*(p.y+1.))*(.53*form.y);
          gl_Position=projectionMatrix*viewMatrix*vec4(root.xyz+vec3(foot.x,(.5+.5*p.y)*form.x,foot.y),1.);
        }`,
      fragmentShader:`uniform sampler2D specimens;varying vec2 st;
        void main(){
          if(texture2D(specimens,st).a<.24)discard;
          gl_FragColor=vec4(1.);
        }`
    });
    const mesh=new T.Mesh(geometry,cutout);
    mesh.frustumCulled=false;mesh.visible=false;casters.add(mesh);
    return {mesh,update(pos){
      const m=sunPV.elements;
      let n=0;
      stand.visit(pos.x-280,pos.z-280,pos.x+280,pos.z+280,(x,y,z,h,w,id)=>{
        if(n>=count||h<2)return;
        const cy=y+h*.5;
        if(Math.abs(m[0]*x+m[4]*cy+m[8]*z+m[12])>1.+w/radius||
           Math.abs(m[1]*x+m[5]*cy+m[9]*z+m[13])>1.+Math.max(h,w)/radius)return;
        const a=Math.sin(x*.0729+z*.0397)*1543.71;
        roots.setXYZW(n,x,y,z,a-Math.floor(a));sizes.setXYZ(n++,h,w,id);
      });
      geometry.instanceCount=n;mesh.visible=n>0;
      roots.needsUpdate=sizes.needsUpdate=true;
    },dispose(){geometry.dispose();cutout.dispose();}};
  }
  const boughs=makeBoughs();
  const up=new T.Vector3(0,1,0),last=new T.Vector3(Infinity,Infinity,Infinity),dir=new T.Vector3();
  function draw(pos,axis,slot,pv) {
    const extent=slot>1?330:radius,step=2*extent/size;
    camera.left=camera.bottom=-extent;camera.right=camera.top=extent;
    camera.updateProjectionMatrix();
    if(slot%2)camera.layers.disable(1);
    else camera.layers.enable(1);
    camera.up.set(0,slot%2?0:1,slot%2?-1:0);
    camera.position.copy(pos).addScaledVector(axis,span/2);camera.lookAt(pos);camera.updateMatrixWorld();
    const v=camera.matrixWorldInverse.elements,proj=camera.projectionMatrix.elements;
    proj[12]=(Math.round(v[12]/step)*step-v[12])/extent;
    proj[13]=(Math.round(v[13]/step)*step-v[13])/extent;
    pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(boughs){
      if(slot===0)boughs.update(pos);
      else boughs.mesh.visible=false;
    }
    atlas.viewport.set((slot%2)*size,slot>1?size:0,size,size);atlas.scissor.copy(atlas.viewport);
    renderer.setRenderTarget(atlas);renderer.clear();renderer.render(casters,camera);
  }
  function update(pos){
    station.copy(pos);
    if(pos.distanceToSquared(last)<20*20&&dir.dot(world.sunDirection)>.999999)return;
    const redraw=townPos.distanceToSquared(pos)>=60*60||dir.dot(world.sunDirection)<=.999999;
    last.copy(pos);dir.copy(world.sunDirection).normalize();
    const old=renderer.getRenderTarget();
    try{
      syncCells(pos);
      for(const [o,proxy] of (streamed.size?pairs.concat([...streamed]):pairs)){
        let visible=true;
        for(let node=o;node;node=node.parent)visible=visible&&node.visible;
        proxy.visible=visible;
        if(!visible)continue;
        if(o.isInstancedMesh)proxy.count=o.count;
        o.updateWorldMatrix(true,false);proxy.matrix.copy(o.matrixWorld);proxy.matrixWorldNeedsUpdate=true;
      }
      draw(pos,dir,0,sunPV);draw(pos,up,1,skyPV);
      if(redraw){
        draw(pos,dir,2,townSun);draw(pos,up,3,townSky);
        townPos.copy(pos);
      }
    }finally{renderer.setRenderTarget(old);}
  }
  const reset=()=>dir.set(0,0,0);
  renderer.domElement.addEventListener('webglcontextrestored',reset);
  return {update,dispose(){
    renderer.domElement.removeEventListener('webglcontextrestored',reset);
    for(const [m,{prev,cache}] of receivers){m.onBeforeCompile=prev;m.customProgramCacheKey=cache;m.needsUpdate=true;}
    if(world.streetDepth===street)delete world.streetDepth;
    if(fittings)fittings.managed=false;
    boughs?.dispose();atlas.dispose();material.dispose();casters.clear();streamed.clear();
  },get stats(){return {casters:casters.children.length-(boughs?1:0),crowns:boughs?.mesh.geometry.instanceCount||0,receivers:receivers.size};}};
}
