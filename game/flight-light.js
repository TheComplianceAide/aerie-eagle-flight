// A local sun shadow retains feather detail during wingbeats and lands on nearby
// surfaces during low passes. The terrain survey supplies long-range occlusion.
window.makeFlightLight = function makeFlightLight(THREE, renderer, scene, world, eagle) {
  const light=scene.children.find(node=>node.isDirectionalLight);
  if(!light)return ()=>{};
  const sun=world.sunDirection;
  const shadow=light.shadow;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  light.castShadow=true;
  Object.assign(shadow.camera,{left:-2,right:2,top:2,bottom:-2,near:.4,far:165});
  shadow.camera.updateProjectionMatrix();
  shadow.mapSize.set(1024,1024);
  shadow.normalBias=.0014;
  shadow.bias=-.00005;
  scene.add(light.target);
  const directVisibility={value:1};
  const probe=window.makeTerrainBounce(THREE,scene,world);
  const moonlit=world.region==='acadia';
  const terrainLighting=`
    vec3 facing=inverseTransformDirection(geometryNormal,viewMatrix);
    vec3 weight=facing*facing;
    int ix=facing.x>=0.?0:1,iz=facing.z>=0.?2:3,iy=facing.y>=0.?4:5;
    vec3 diffuseTerrain=weight.x*terrainBounce[ix]+weight.y*terrainBounce[iy]+weight.z*terrainBounce[iz];
    float cover=weight.x*terrainCover[ix]+weight.y*terrainCover[iy]+weight.z*terrainCover[iz];
    reflectedLight.indirectDiffuse*=1.-.40*clamp(cover,0.,1.);
    // Thin overlapping vanes scatter a small fraction of incident side light
    // through their edges. The dominant lobe remains on the illuminated side.
    vec3 sideLight=.25*(terrainBounce[0]+terrainBounce[1]+terrainBounce[2]+terrainBounce[3]);
    ${moonlit?`
    // The bounce probe is scaled for sunlight and carries the sea's teal.
    // Under the moon it is faint and nearly colourless.
    diffuseTerrain=vec3(dot(diffuseTerrain,vec3(.2126,.7152,.0722)))*.10;
    sideLight=vec3(dot(sideLight,vec3(.2126,.7152,.0722)))*.10;`:''}
    reflectedLight.indirectDiffuse+=material.diffuseColor*(diffuseTerrain+.22*sideLight);
    // Keratin catches a broad, grazing highlight on a bank. The feather
    // pigment still controls the diffuse response and white tail luminance.
    float quillLight=clamp(dot(material.diffuseColor,vec3(.24,.64,.12)),0.,1.);
    float brownVane=1.-smoothstep(.065,.38,quillLight);
    float sheen=pow(1.-clamp(dot(normal,geometryViewDir),0.,1.),3.);
    vec3 skyFill=mix(vec3(.15,.18,.23),vec3(.32,.29,.26),birdSunVisibility);
    ${world.region==='acadia'?'skyFill=vec3(.085,.097,.122);':''}
    reflectedLight.indirectDiffuse+=material.diffuseColor*skyFill*(.4+.35*brownVane);
    reflectedLight.indirectSpecular+=skyFill*(.040*sheen+.004)*brownVane*(1.-.65*cover);`;
  // Melanin absorbs nearly all the light that enters a dark vane. Its colour is
  // its albedo under sun and sky; keratin adds only a thin sheen that strengthens
  // at grazing angles. White tracts scatter, so they need less help than brown.
  const vaneLighting=`
    float vanePigment=1.-smoothstep(.15,.42,quillLight);
    float celestial=clamp(.46+.54*facing.y,.04,1.)*(1.-.74*cover);
    float graze=1.-clamp(dot(normal,geometryViewDir),.0,1.);
    vec3 reflectedRay=reflect(-inverseTransformDirection(geometryViewDir,viewMatrix),facing);
    vec3 plumage=material.diffuseColor;
    vec3 coldSky=${world.region==='acadia'?'vec3(.062,.072,.094)':'vec3(.214,.203,.197)'};
    vec3 bounceTint=mix(coldSky,sideLight,clamp(cover,.0,.46));
    reflectedLight.indirectDiffuse+=plumage*bounceTint*1.1*celestial*vanePigment;
    float skyFace=smoothstep(-.35,.8,reflectedRay.y);
    vec3 sheenSky=${world.region==='acadia'?'mix(vec3(.022,.028,.038),vec3(.075,.094,.124),skyFace)':'mix(vec3(.13,.13,.13),vec3(.47,.50,.55),skyFace)'};
    reflectedLight.indirectSpecular+=sheenSky*(.008+.085*graze*graze*graze)*celestial*vanePigment;
    #ifdef AERIE_FLIGHT_WEB
      // Long flat vanes return a little more of the sky than the ruffled coverts,
      // each by its own amount: an even sheen turns the row into one board.
      reflectedLight.indirectSpecular+=sheenSky*.009*(.25+1.5*fract(vaneKin*9.7))*celestial*vanePigment;
    #endif
    ${world.region==='acadia'?`
    // Starlight from above keeps the feather rows readable against a night
    // sea. Brown stays neutral; only the grazing rim leans teal.
    float arc=smoothstep(-.42,.84,reflectedRay.y+.55*reflectedRay.x);
    float mantle=clamp(.4+.6*facing.y,.0,1.)*(1.-.72*cover);
    reflectedLight.indirectDiffuse+=plumage*vec3(.062,.072,.094)*(1.3+1.4*arc)*(.45+.55*mantle)*vanePigment;
    vec3 rimSky=mix(vec3(.040,.050,.066),vec3(.030,.062,.068),graze);
    reflectedLight.indirectSpecular+=rimSky*(.020+.20*graze*graze*graze)*(.45+.55*mantle)*vanePigment;
    // Aurora and starlight from overhead on the upper wing: a little green,
    // mostly silver at a grazing angle. Brown feathers stay brown.
    float auroraFace=smoothstep(.0,.95,facing.y)*(1.-.72*cover);
    reflectedLight.indirectDiffuse+=plumage*vec3(.088,.104,.100)*auroraFace*auroraFace*vanePigment;
    reflectedLight.indirectSpecular+=vec3(.016,.025,.026)*(.05+graze*graze)*auroraFace*vanePigment;`:''}
    // Optical scattering in the unpigmented head and tail tracts.
    vec3 ivorySky=${world.region==='acadia'?'vec3(.100,.114,.146)':'vec3(.040,.047,.055)'};
    reflectedLight.indirectDiffuse+=plumage*ivorySky*(1.-vanePigment)*(.5+.68*celestial);
    reflectedLight.directDiffuse*=mix(.92,1.,vanePigment);
    // Under open shade a camera balances white feathers to a cool grey, not blue.
    vec3 openShade=reflectedLight.indirectDiffuse;
    reflectedLight.indirectDiffuse=mix(openShade,vec3(dot(openShade,vec3(.2126,.7152,.0722))),.5*(1.-vanePigment));
    // White barbs scatter light, but in shade they still fall well below sunlit white.
    reflectedLight.indirectDiffuse*=mix(${world.region==='acadia'?'1.':'1.02'},1.,vanePigment);
    ${world.skyTexture?.isTexture?`
    // A soft highlight where the vanes mirror the sun, and warm light through
    // the thin trailing ends when the bird is between the lens and the sun.
    vec3 toEye=inverseTransformDirection(geometryViewDir,viewMatrix);
    float sunUp=smoothstep(.02,.29,plumageSun.y)*birdSunVisibility;
    // At night the light source is the moon: no sunset warmth, little power.
    vec3 solar=${moonlit?'vec3(.16,.19,.25)':'mix(vec3(1.,.52,.19),vec3(1.,.92,.77),smoothstep(.08,.43,plumageSun.y))'};
    float mirror=clamp(dot(reflectedRay,plumageSun),0.,1.);
    reflectedLight.indirectSpecular+=solar*(.050*pow(mirror,9.))*sunUp*vanePigment;
    float thin=0.;
    #ifdef AERIE_CONTOUR_ATLAS
      thin=smoothstep(.55,.98,1.-vMapUv.y);
    #endif
    #ifdef AERIE_FLIGHT_WEB
      thin=smoothstep(.55,.98,vaneCoord.y);
    #endif
    float against=pow(max(0.,dot(-toEye,plumageSun)),3.);
    reflectedLight.indirectDiffuse+=plumage*solar*${moonlit?'vec3(.35)':'vec3(2.4,1.3,.55)'}*against*thin*sunUp*vanePigment;`:''}
    ${world.region==='canyon'?`
    // The white head and tail stay white: the low sun warms the side it lights
    // and the shade beside it is cool, as a camera balanced for daylight sees.
    vec3 ivorySun=mix(vec3(1.14,1.06,.95),vec3(1.),vanePigment),ivoryShade=mix(vec3(.95,.98,1.045),vec3(1.),vanePigment);
    reflectedLight.directDiffuse*=ivorySun;reflectedLight.indirectDiffuse*=ivoryShade;
    reflectedLight.indirectSpecular*=ivoryShade;`:''}`;
  const changed=new Set();
  const lightChunk=THREE.ShaderChunk.lights_fragment_begin.replace(
    'getDirectionalLightInfo( directionalLight, directLight );',
    'getDirectionalLightInfo( directionalLight, directLight ); directLight.color*=birdSunVisibility;');
  eagle.object.traverse(obj=>{
    if(!obj.isMesh)return;
    obj.receiveShadow=true;
    for(const m of Array.isArray(obj.material)?obj.material:[obj.material]){
      if(!m.isMeshStandardMaterial||changed.has(m))continue;
      changed.add(m);
      // Modify the sunlight term after the feather shader has installed its
      // own maps and animation. Diffuse sky light still reaches a shaded bird.
      const before=m.onBeforeCompile,cacheKey=m.customProgramCacheKey();
      const plumage=!!m.userData.flightPlumage;
      m.userData.eagleLight=true;
      m.onBeforeCompile=function(shader,renderer){
        before.call(this,shader,renderer);
        shader.uniforms.birdSunVisibility=directVisibility;
        if(plumage&&world.skyTexture?.isTexture){
          shader.uniforms.plumageSky={value:world.skyTexture};
          shader.uniforms.plumageSun={value:sun};
          shader.vertexShader='varying vec3 featherRest;\n'+shader.vertexShader.replace(
            '#include <begin_vertex>','#include <begin_vertex>\nfeatherRest=position;');
          shader.fragmentShader='varying vec3 featherRest; uniform sampler2D plumageSky; uniform vec3 plumageSun;\n'+shader.fragmentShader;
        }
        shader.uniforms.terrainBounce={value:probe.value};shader.uniforms.terrainCover={value:probe.blocked};
        shader.fragmentShader=(moonlit?'#define AERIE_NIGHT\n':'')+'uniform float birdSunVisibility;uniform vec3 terrainBounce[6];uniform float terrainCover[6];\n'+shader.fragmentShader
          .replace('#include <lights_fragment_begin>',lightChunk)
          .replace('#include <lights_fragment_end>','#include <lights_fragment_end>\n'+terrainLighting+(plumage?vaneLighting:''));
      };
      m.customProgramCacheKey=()=>cacheKey+(moonlit?':night':'')+(plumage?(world.skyTexture?.isTexture?':vane-sky':':vane-light'):':sun-occlusion');
    }
  });
  for(const obj of scene.children){
    if(obj.material?.uniforms?.mirrorSampler)obj.receiveShadow=true;
    if(obj.isInstancedMesh)obj.receiveShadow=true;
  }
  // A filtered sky panorama gives glossy feather ridges and wet granite a
  // different response from rough bark even as the eagle turns away from the sun.
  if(world.skyTexture?.image){
    const small=document.createElement('canvas');
    small.width=512;small.height=256;
    small.getContext('2d').drawImage(world.skyTexture.image,0,0,512,256);
    // The eagle, branches and cabin walls share the actual panorama's diffuse
    // skylight. In sunset valleys the upper sky stays cooler than direct sun.
    const ctx=small.getContext('2d');
    const pixels=ctx.getImageData(0,0,512,110).data;
    const skylight=new THREE.Color(0,0,0),pixel=new THREE.Color();
    let weight=0;
    for(let y=10;y<110;y+=5)for(let x=0;x<512;x+=6){
      const i=(y*512+x)*4;
      pixel.setRGB(pixels[i]/255,pixels[i+1]/255,pixels[i+2]/255,THREE.SRGBColorSpace);
      const w=Math.sin((y+.5)*Math.PI/256)*Math.cos((y+.5)*Math.PI/256);
      skylight.r+=pixel.r*w;skylight.g+=pixel.g*w;skylight.b+=pixel.b*w;weight+=w;
    }
    skylight.multiplyScalar(1/weight);
    const hemi=scene.children.find(o=>o.isHemisphereLight);
    if(hemi){
      const luminance=skylight.getLuminance?skylight.getLuminance():.2126*skylight.r+.7152*skylight.g+.0722*skylight.b;
      hemi.color.copy(skylight).multiplyScalar(.83/Math.max(.18,luminance)).lerp(new THREE.Color(.89,.92,.96),.40);
      hemi.intensity*=.86;
    }
    let reflection;
    function prepareReflection(){
      const sky=new THREE.CanvasTexture(small);
      sky.colorSpace=THREE.SRGBColorSpace;
      sky.mapping=THREE.EquirectangularReflectionMapping;
      const generator=new THREE.PMREMGenerator(renderer);
      try {
        reflection=generator.fromEquirectangular(sky);
        scene.environment=reflection.texture;
      } finally {generator.dispose();sky.dispose();}
    }
    prepareReflection();
    // This target contains generated pixels and must be rendered again after GPU loss.
    update.releaseReflection=()=>{
      reflection?.dispose();reflection=null;scene.environment=null;
    };
    update.restoreReflection=prepareReflection;
    scene.traverse(obj=>{
      if(!obj.material)return;
      const materials=Array.isArray(obj.material)?obj.material:[obj.material];
      for(const m of materials)if(m.isMeshStandardMaterial)m.envMapIntensity=changed.has(m)?.44:.33;
    });
  }
  // Custom survey surfaces have their own terrain illumination. A local
  // receiver conforms to that same elevation mesh and uses the live skinned
  // shadow map, so the eagle's moving wing silhouette crosses the bank.
  const receiverMaterial=new THREE.ShadowMaterial({opacity:.28,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,side:THREE.DoubleSide});
  const receiverGeometry=new THREE.PlaneGeometry(1,1,5,5);
  receiverGeometry.rotateX(-Math.PI/2);
  const receiver=new THREE.Mesh(receiverGeometry,receiverMaterial);
  receiver.name='Flying eagle ground shadow';receiver.frustumCulled=false;receiver.receiveShadow=true;
  receiver.visible=false;scene.add(receiver);
  const receiverCoords=receiverGeometry.attributes.position.array.slice();
  let nextReceiver=0;
  function updateReceiver(player,elapsed){
    if(elapsed<nextReceiver&&elapsed>=previousTime)return;
    nextReceiver=elapsed+.035;
    const ground=world.elevation(player.x,player.z);
    receiver.visible=false;
    if(player.y-ground>105||sun.y<.09)return;
    let distance=0,margin=player.y-ground,low=0;
    // Find the first terrain intersection along the sun ray, including banks
    // rising beside the bird. Away from terrain the patch stays off the GPU.
    while(margin>0&&distance<154){
      low=distance;distance+=Math.min(11,Math.max(1.2,margin*.38));
      margin=player.y-sun.y*distance-world.elevation(player.x-sun.x*distance,player.z-sun.z*distance);
    }
    if(margin>0||distance>=154)return;
    for(let i=0;i<6;i++){
      const mid=(low+distance)*.5;
      if(player.y-sun.y*mid>world.elevation(player.x-sun.x*mid,player.z-sun.z*mid))low=mid;
      else distance=mid;
    }
    const x=player.x-sun.x*distance,z=player.z-sun.z*distance;
    const hit=world.elevation(x,z),water=world.waterLevel;
    if(Number.isFinite(water)&&hit<water-.4)return;
    const width=Math.min(26,7/Math.max(.15,sun.y));
    const pos=receiverGeometry.attributes.position;
    for(let i=0;i<pos.count;i++){
      const px=x+receiverCoords[i*3]*width,pz=z+receiverCoords[i*3+2]*width;
      pos.setXYZ(i,px,world.elevation(px,pz)+.045,pz);
    }
    pos.needsUpdate=true;receiverGeometry.computeVertexNormals();
    receiverMaterial.opacity=exposure*(.38-.23*THREE.MathUtils.smoothstep(distance,10,140));
    receiver.visible=true;
  }
  let nextSample=-1,previousTime=-1,exposure=1,target=1;
  const sampleLengths=[8,18,40,85,160,300,550,950,1600,2700,4500,7200,11000];
  function update(player,elapsed){
    probe.update(player,elapsed);
    light.position.copy(player).addScaledVector(sun,7);
    light.target.position.copy(player);
    if(elapsed<previousTime)nextSample=-1;
    if(elapsed>=nextSample){
      target=1;nextSample=elapsed+.22;
      for(const r of sampleLengths){
        const x=player.x+r*sun.x,z=player.z+r*sun.z;
        const margin=player.y+r*sun.y-world.elevation(x,z);
        target=Math.min(target,THREE.MathUtils.smoothstep(margin,-6,10));
      }
    }
    updateReceiver(player,elapsed);
    const dt=elapsed<previousTime?.2:Math.max(0,elapsed-previousTime);
    exposure+=(target-exposure)*(1-Math.exp(-3*dt));previousTime=elapsed;
    directVisibility.value=exposure;
  }
  return update;
};

// Sample the same heights used in flight once per world. Carry the
// shelter of a valley across trees, exposed rock, buildings and water.
window.makeRidgeLight=function makeRidgeLight(T,world,small){
  const box=world.bounds;
  // The downstream valley and notch can be lower than the reservoir.
  // Their height functions already apply the surveyed shoreline mask.
  const boundedLake=(world.region==='surry'||world.region==='dixville')&&world.height;
  const ground=boundedLake||world.elevation||world.height;
  if(!ground||!box)return null;
  const {minX,minZ,maxX,maxZ}=box;
  const width=maxX-minX,length=maxZ-minZ;
  if(!(width>0&&length>0&&Number.isFinite(width+length)))return null;
  const size=small?160:288;
  const dx=width/size,dz=length/size,n=size*size;
  const water=!boundedLake&&Number.isFinite(world.waterLevel)?world.waterLevel:-Infinity;
  const y=new Float32Array(n),rgba=new Uint8Array(4*n);
  for(let j=0,k=0;j<size;j++)for(let i=0;i<size;i++,k++){
    const h=ground(minX+dx*(i+.5),minZ+dz*(j+.5));
    if(!Number.isFinite(h))return null;
    y[k]=Math.max(water,h);
  }
  // Trace toward the actual sun, between the eight sky sectors. The map
  // is rectangular, so advance by a cell along the dominant grid axis
  // and interpolate the other one. A low pass behind a col can still see
  // the sun even when both neighbouring ridges are in shade.
  const sun=world.sunDirection;
  const horizontal=sun?Math.hypot(sun.x,sun.z):0;
  const lightX=horizontal>1e-6?sun.x/horizontal:0;
  const lightZ=horizontal>1e-6?sun.z/horizontal:0;
  const stride=horizontal>1e-6?1/Math.max(Math.abs(lightX/dx),Math.abs(lightZ/dz)):0;
  const ax=lightX*stride/dx,az=lightZ*stride/dz;
  const elevation=horizontal>1e-6?sun.y/horizontal:1;
  const range=new Uint8Array(4*n);
  function sunlight(i,j,k){
    if(!stride)return 1;
    let skyline=-1;
    for(let r=1;r<size;r+=r<9?1:r<29?2:r<56?4:8){
      const u=i+r*ax,v=j+r*az;
      if(u<0||v<0||u>size-1||v>size-1)break;
      const x=u|0,z=v|0,fx=u-x,fz=v-z;
      const a=z*size+x,b=a+(x<size-1?1:0),c=a+(z<size-1?size:0);
      const low=y[a]+fx*(y[b]-y[a]);
      const high=y[c]+fx*(y[c+b-a]-y[c]);
      const pitch=(low+fz*(high-low)-y[k])/(r*stride);
      skyline=Math.max(skyline,pitch);
      if(skyline>elevation+.13)return 0;
    }
    // Broaden the transition across one survey cell. The precise edge
    // of the direct shadow still comes from the terrain depth atlas.
    const amount=Math.min(1,Math.max(0,.5+(elevation-skyline)/.24));
    return amount*amount*(3-2*amount);
  }
  const dirs=[];
  for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)if(a||b)
    dirs.push([a,b,1/Math.hypot(a*dx,b*dz)]);
  const limit=v=>Math.min(size-1,Math.max(0,v));
  const byte=v=>Math.round(Math.min(1,Math.max(0,v))*255);
  for(let j=0,k=0;j<size;j++)for(let i=0;i<size;i++,k++){
    let blocked=0,prominence=0,returning=0;
    for(let m=0;m<8;m++){
      const [a,b,scale]=dirs[m];
      let rise=0,mean=0;
      // The sine of the largest angle in each sector gives the fraction
      // of the upper hemisphere below that sector's skyline.
      for(let r=1;r<=32;r*=2){
        const u=limit(i+a*r),v=limit(j+b*r);
        const slope=(y[u+v*size]-y[k])*scale/r;
        rise=Math.max(rise,slope);
        mean+=slope/(1+Math.abs(slope));
      }
      const sector=rise/Math.sqrt(1+rise*rise);
      blocked+=sector;
      // Cliffs on the far side of the valley face the light. Weight
      // their solid angle by the bearing to the sun for diffuse return.
      const bearing=(a*dx*lightX+b*dz*lightZ)*scale;
      returning+=sector*Math.max(0,-bearing);
      prominence-=mean;
    }
    const row=j*size;
    const x=(y[row+limit(i-1)]-y[row+limit(i+1)])/(2*dx);
    const z=(y[i+size*limit(j-1)]-y[i+size*limit(j+1)])/(2*dz);
    const inv=.5/Math.sqrt(.44+x*x+z*z);
    rgba[4*k]=byte(.5+x*inv);
    rgba[4*k+1]=byte(.5+z*inv);
    rgba[4*k+2]=byte(blocked/8);
    rgba[4*k+3]=byte(.5+prominence/16);
    range[4*k+2]=byte(sunlight(i,j,k));
    // A dry contour can cross the water level downstream of a dam.
    // Reserve the low half of alpha for the lake where the world height
    // follows the atlas water mesh (settings.water + .16 metres).
    const pool=boundedLake&&Math.abs(y[k]-(world.waterLevel+.16))<.001;
    const wall=Math.min(1,returning/2.5);
    range[4*k+3]=byte(boundedLake?(pool?0:.5+.5*wall):wall);
  }
  const tex=new T.DataTexture(rgba,size,size,T.RGBAFormat);
  tex.magFilter=T.LinearFilter;
  tex.minFilter=T.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;tex.needsUpdate=true;
  // Reuse the samples just taken for slope and horizon. Store elevation
  // as a pair of normalized bytes so linear filtering works on WebGL 2
  // without float texture extensions, including across byte boundaries.
  let lo=Infinity,hi=-Infinity;
  for(const h of y){lo=Math.min(lo,h);hi=Math.max(hi,h);}
  const span=Math.max(1,hi-lo);
  for(let k=0;k<n;k++){
    const code=Math.round(65535*(y[k]-lo)/span);
    range[4*k]=code>>8;range[4*k+1]=code&255;
  }
  // RG at level zero retains the full 16-bit ground height. Filter
  // only the BA lighting pair with distance using this same texture.
  const floor=new T.DataTexture(range,size,size,T.RGBAFormat);
  floor.magFilter=T.LinearFilter;floor.minFilter=T.LinearMipmapLinearFilter;
  floor.generateMipmaps=true;floor.needsUpdate=true;
  const uniforms={basinHeight:{value:floor},basinRange:{value:new T.Vector2(lo,span)},
    ridgeSurvey:{value:tex},ridgeArea:{value:new T.Vector4(minX,minZ,1/width,1/length)}};
  return {tex,uniforms,dispose(){tex.dispose();floor.dispose();}};
};

// Shade recesses that lie below the resolution of the mountain shadow map.
// Only the player's view needs this pass. The lake and shadow cameras render
// into their original targets and never sample their own depth attachments.
window.makeFlightView=function makeFlightView(T,renderer,world){
  const direct={render:(scene,camera)=>renderer.render(scene,camera),dispose(){}};
  if(!renderer.capabilities.isWebGL2)return direct;
  const gl=renderer.getContext(),size=new T.Vector2();
  // The bundled renderer requests an RGBA8 display and 24/8 depth.
  // WebGL cannot resolve a multisampled buffer to different formats.
  const attrs=gl.getContextAttributes();
  if(!attrs?.alpha||!attrs.stencil||gl.getParameter(gl.DEPTH_BITS)!==24||
     gl.getParameter(gl.STENCIL_BITS)!==8||[gl.RED_BITS,gl.GREEN_BITS,gl.BLUE_BITS,gl.ALPHA_BITS]
      .some(channel=>gl.getParameter(channel)!==8))return direct;

  const lens={value:new T.Vector4()},depth={value:null},image={value:null};
  const lastImage={value:null},lastDepth={value:null},hasPrevious={value:false};
  const priorClip={value:new T.Matrix4()},previousView=new T.Matrix4();
  const sunward={value:new T.Vector3()},zenith={value:new T.Vector3()};
  const air=world.flightAir;
  const ridges=air&&window.makeRidgeLight(T,world,air.mobile);
  // Elevation, half-depth and horizontal scale in metres, then optical
  // density. The inversion stays in the basin when the eagle climbs out.
  const inversion=({
    acadia:[14,13,119,.10],alaska:[164,146,660,.79],
    canyon:[68,66,340,.55],crater:[1973,75,600,.57],
    dixville:[618,51,329,.65],labrador:[405,42,354,.78],
    lofoten:[104,72,630,.54],moosehead:[363,46,318,.62],
    surry:[230,67,402,.14],swiss:[209,158,660,.82],
    winnipesaukee:[315,110,845,.10],yellowstone:[139,38,210,.4],
    yosemite:[1324,117,470,.54]
  })[world.region];
  const shadow=world.ridgeAir;
  const river=world.region==='canyon';
  const lake=Number.isFinite(world.waterLevel);
  // Surry's valley lies below its pool. A height test alone took dry ground at
  // pool level for water and mirrored a lake onto it, which drew rows of grey
  // huts under the trees below the dam. Keep those tests to the surveyed pool.
  const ring=world.region==='surry'&&world.shorelines?.[0];
  const box=ring&&ring.reduce((b,p)=>[Math.min(b[0],p.x),Math.min(b[1],p.z),Math.max(b[2],p.x),Math.max(b[3],p.z)],
    [Infinity,Infinity,-Infinity,-Infinity]);
  const poolGLSL=box?`bool onPool(vec2 p){return all(greaterThan(p,vec2(${(box[0]-12).toFixed(1)},${(box[1]-12).toFixed(1)})))&&all(lessThan(p,vec2(${(box[2]+12).toFixed(1)},${(box[3]+12).toFixed(1)})));}`:'';
  const reflection=air&&(river||lake);
  const street=air&&world.streetDepth;
  const skyReturn=air&&world.skyTexture?.isTexture;
  // Reuse the ground scans already resident in the region's terrain atlas.
  const apron=street&&world.landscape?.groundScans?.z>0&&world.landscape.texture?.isTexture?
    {yardAtlas:{value:world.landscape.texture},yardRect:{value:world.landscape.groundScans}}:null;
  // Fixed centres and grade bands (metres) for the open areas of
  // each site. Outside the band, only the perimeter of a building
  // contributes. High slopes and the canopy stay out of the soil layer.
  const yard=apron&&{
    acadia:[-1370,18,-7410],alaska:[20,13,1750],canyon:[710,366,170],
    crater:[-1340,2166,4030],dixville:[-150,566,-310],labrador:[-30,361,1750],
    lofoten:[3020,4,3530],moosehead:[-230,315,1720],surry:[1980,145,4550],
    swiss:[-850,18,400],winnipesaukee:[-12490,145,-3520],
    yellowstone:[-570,144,20],yosemite:[4510,1213,-1340]
  }[world.region];
  // The stand field and the regional ground photographs share one
  // material sheet. Keep the live uniform references as the tiles move.
  const groundSheet=world.approachMaterial;
  const grove=yard&&groundSheet?.approachGround?.value?.isTexture&&groundSheet.standFieldBounds&&groundSheet.standFieldUV?
    {courtSheet:groundSheet.approachGround,courtBounds:groundSheet.standFieldBounds,courtUV:groundSheet.standFieldUV}:null;
  const streetSource=street?`
      ${skyReturn?'uniform sampler2D streetSky;':''}
      uniform highp sampler2DShadow builtDepth;
      uniform mat4 builtSun,builtSky,districtSun,districtSky;
      uniform vec3 builtStation;
      uniform float builtTexel;
      // The two overhead tiles include roofs, stairs, piers and ground
      // slabs. Estimate sky access in four directions, raising the ray so
      // a low kerb and a multi-storey building do not cast equal shade.
      float streetCover(vec3 q,vec2 tile,vec2 offset,float rise){
        return 1.-texture(builtDepth,vec3(tile+.5*q.xy+offset,q.z-rise/1023.));
      }
      // Resolve each part of the street in the fixed overhead view.
      // Red is the fraction of sky screened by the surroundings, green
      // the direct shadow, blue the exposed structure and alpha the
      // illuminated area of walls opposite the sun.
      vec4 streetShelter(vec3 point,vec3 plane,mat4 top,mat4 solar,float span,vec2 tile,out float topSurface,out vec3 verge,out float canopy){
        canopy=0.;
        verge=vec3(0.);
        topSurface=0.;
        vec3 sky=(top*vec4(point,1.)).xyz*.5+.5;
        vec3 sun=(solar*vec4(point,1.)).xyz*.5+.5;
        vec2 margin=.5-abs(sky.xy-.5);
        float inset=smoothstep(.078,.131,min(margin.x,margin.y));
        if(inset<=0.)return vec4(0.);
        float footprint=streetCover(sky,tile,vec2(0.),-.58);
        float porch=footprint>0.?streetCover(sky,tile,vec2(0.),.54):0.;
        // The high opening of an arcade admits more sky than the
        // underside of a low step. A sunlit roof top stays open.
        float gallery=porch>0.?streetCover(sky,tile,vec2(0.),2.45):0.;
        float arcade=gallery>0.?streetCover(sky,tile,vec2(0.),5.85):0.;
        vec3 worldSun=viewToWorld*sunward;
        vec2 source=worldSun.xz*vec2(1.,-1.);
        float shade=0.,wall=0.;
        // The wall itself screens half the sky. Look outwards to
        // measure only the part of the roof projecting past the face.
        // A dormer or an arcade can block more of that opening than
        // a shallow drip edge. Stay outside the wall texel on both tiles.
        if(porch>0.&&abs(plane.y)<.68){
          vec2 outwards=plane.xz*vec2(1.,-1.);
          vec2 lateral=vec2(-outwards.y,outwards.x);
          vec2 stepUV=outwards*(.5/span);
          vec2 start=outwards*builtTexel*.81;
          float blocked=0.;
          for(int i=0;i<5;++i){
            float u=(float(i)+.5)*.2;
            float height=.42+4.2*u*u;
            vec2 advance=start+stepUV*(.10+.69*height);
            vec2 side=lateral*(.12+.17*height)/span;
            blocked+=streetCover(sky,tile,advance+side,height);
            blocked+=streetCover(sky,tile,advance-side,height);
          }
          canopy=blocked*.1*porch*inset;
        }
        // Stagger the rings in world space. The near ring measures steep
        // angles from a footpath or sill. The others measure the skyline
        // beyond the opposite pavement. Count a nested obstruction once.
        vec2 axis=vec2(.953717,.300706);
        const mat2 sixth=mat2(.5,.8660254,-.8660254,.5);
        const mat2 turn=mat2(.9396926,.3420201,-.3420201,.9396926);
        for(int i=0;i<6;++i){
          vec2 stepUV=axis*(.5/span);
          vec2 across=turn*stepUV;
          float base=streetCover(sky,tile,stepUV*.83,.85);
          float yard=streetCover(sky,tile,across*2.93,1.97);
          float roof=streetCover(sky,tile,turn*across*8.94,3.70);
          float front=max(yard,.65*roof);
          // A low step holds dust close to the threshold. A tall bank
          // or neighbouring house shelters a wider strip from the rain.
          verge+=vec3(base,yard,roof)*inset/6.;
          shade+=.51*base+.30*max(base,front)+.19*max(front,roof);
          // A wall on the far side of the street faces the sun. A wall
          // between the observer and the sun contributes only sky light.
          wall+=front*max(0.,-dot(turn*axis,source))*(1.-.72*base);
          axis=sixth*axis;
        }
        // A covered terrace and the roof above have the same
        // footprint. Only the upper surface can reflect the sky.
        topSurface=max(0.,footprint-porch)*inset;
        float shelter=clamp(shade/6.+.26*porch-.12*gallery-.08*arcade,0.,1.);
        vec2 shadowEdge=.5-abs(sun.xy-.5);
        float direct=smoothstep(.013,.068,min(shadowEdge.x,shadowEdge.y));
        vec2 base=tile-vec2(.5,0.);
        vec2 u=vec2(.92,.37)*builtTexel*.39;
        vec2 v=vec2(-u.y,u.x);
        float bias=.29+.66*span*builtTexel;
        float beam=streetCover(sun,base,u,bias)+streetCover(sun,base,-u,bias)
                  +streetCover(sun,base,v,bias)+streetCover(sun,base,-v,bias);
        return vec4(shelter,direct*beam*.25,footprint,min(1.,.49*wall))*inset;
      }
      ${apron?`
      ${grove?`
      uniform sampler2D courtSheet;
      uniform vec4 courtBounds,courtUV;
      // The fourth quadrant contains solar cover, enclosure and signed
      // distance to water. Never filter those values into the photographs.
      vec3 underTrees(vec3 color,vec2 point,vec2 dx,vec2 dy,float direct){
        vec2 st=(point-courtBounds.xy)*courtBounds.z;
        vec2 edge=min(st,1.-st);
        float local=courtBounds.w*courtUV.w*smoothstep(.025,.155,min(edge.x,edge.y));
        if(local<.001)return color;
        vec4 f=textureLod(courtSheet,courtUV.xy+st*courtUV.z,0.);
        float dry=1.-smoothstep(.46,.50,f.b);
        // Needles collect in the sheltered ground near roots. Open
        // gaps show the region's gravel, turf or sand. Keep paving clear.
        float roots=smoothstep(.09,.54,f.g);
        float ground=dry*(1.-f.a);
        mat2 turn=mat2(.6,-.8,.8,.6);
        vec2 uv=turn*point;
        vec2 q=.0078125+.484375*fract(uv/9.7);
        vec2 u=turn*dx*(.484375/9.7),v=turn*dy*(.484375/9.7);
        vec4 bed=textureGrad(courtSheet,q+vec2(.5,0.),u,v);
        vec4 open=textureGrad(courtSheet,q+vec2(0.,.5),u,v);
        float litter=smoothstep(.0,.85,roots+.78*(bed.a-open.a));
        vec4 layer=mix(open,bed,litter);
        float brightness=dot(layer.rgb,vec3(.23,.68,.09));
        vec3 pigment=clamp((layer.rgb+.06)/(brightness+.06),vec3(.61),vec3(1.39));
        float relief=clamp(.6+1.1*brightness+.99*(layer.a-.5),.46,1.61);
        vec3 soil=mix(color,(.36*color+.64*pigment*dot(color,vec3(.23,.68,.09)))*relief,ground);
        // The direct atlas resolves individual branches nearby. Use the
        // broad footprint only for gaps in that shadow. Sky access at
        // the roots is independent of the solar angle.
        // Preserve diffuse fill where the material is already dark.
        float light=dot(color,vec3(.23,.68,.09));
        float response=smoothstep(.04,.33,light);
        float beam=smoothstep(.06,.83,f.r)*direct;
        vec3 shade=mix(vec3(1.18,1.11,.99),vec3(.43,.55,.71),beam);
        shade*=mix(vec3(1.),vec3(.54,.66,.71),roots);
        vec3 indirect=mix(vec3(.024,.035,.051),vec3(0.),response)*max(roots,beam);
        shade=mix(vec3(1.),shade,.47+.53*response);
        return mix(color,soil*shade+indirect,local*dry);
      }
      `:''}
      uniform sampler2D yardAtlas;
      uniform vec4 yardRect;
      // Project soil and worn stone in metres. The world-space tangent
      // skips the opposite side of a depth edge, e.g. a kerb against a lane.
      vec4 yardSample(vec2 q,float slot,vec2 dx,vec2 dy,out vec3 facet){
        vec2 uv=.005+.99*(1.-abs(2.*fract(q*.5)-1.));
        vec2 direction=1.-2.*mod(floor(q),2.);
        vec2 size=direction*.99*yardRect.zw;
        vec2 at=yardRect.xy+(vec2(slot,0.)+uv)*yardRect.zw;
        vec4 tone=textureGrad(yardAtlas,at,dx*size,dy*size);
        vec3 normal=textureGrad(yardAtlas,at+vec2(0.,yardRect.w),dx*size,dy*size).rgb;
        facet=vec3((normal.rg*2.-1.)*direction,normal.b);
        return tone;
      }
      vec3 weatherGround(vec3 color,vec3 p,vec2 dx,vec2 dy,vec3 plane,
                         float sunlit,vec3 border,float damp){
        mat2 turn=mat2(.8,.6,-.6,.8);
        vec3 gravel,earth;
        vec4 base=yardSample(turn*p.xz/15.,1.,turn*dx/15.,turn*dy/15.,gravel);
        vec4 bank=yardSample(p.xz/6.3,2.,dx/6.3,dy/6.3,earth);
        float sheltered=dot(border,vec3(.74,.46,.23));
        float foot=smoothstep(.02,.63,sheltered+.29*(base.a-.56));
        float blend=clamp(.45+.34*foot+.48*(base.a-.55),.04,.96);
        vec3 n=mix(vec3(gravel.xy*turn,gravel.z),earth,blend);
        vec3 normal=normalize(plane+vec3(n.x,0.,n.y)*1.56);
        vec3 sun=viewToWorld*sunward;
        float raking=dot(normal-plane,sun);
        vec4 stone=mix(base,bank,blend);
        float value=dot(stone.rgb,vec3(.46,1.36,.18));
        float crack=1.-smoothstep(.39,.95,n.z);
        float worn=clamp(2.94*(value-.96)+1.4*sunlit*raking+.86*(stone.a-.49)-1.17*crack,-1.86,1.02);
        vec3 dry=mix(vec3(.77,.80,.86),vec3(1.16,1.073,.92),smoothstep(-.71,.76,worn));
        vec3 shade=mix(vec3(.57,.59,.53),vec3(.39,.52,.60),damp);
        vec3 patina=mix(dry,shade,foot*(.47+.49*crack));
        return color*patina*exp2(worn-.23*foot);
      }
      `:''}
      vec3 streetReturn(vec3 color,vec3 p,float eye,vec3 plane,float reliability,vec2 dx,vec2 dy,out vec4 exterior){
        exterior=vec4(0.);
        float range=distance(p,builtStation);
        if(eye<5.||range>223.)return color;
        vec4 field=vec4(0.);
        float topSurface=0.;
        vec3 edgeBand=vec3(0.);
        float outer=smoothstep(42.,62.,range),canopy=0.;
        if(outer<1.)field=streetShelter(p,plane,builtSky,builtSun,186.,vec2(.5,0.),topSurface,edgeBand,canopy);
        if(outer>0.){
          float wideTop,wideCanopy;vec3 districtBand;
          vec4 district=streetShelter(p,plane,districtSky,districtSun,660.,vec2(.5),wideTop,districtBand,wideCanopy);
          canopy=mix(canopy,wideCanopy,outer);
          edgeBand=mix(edgeBand,districtBand,outer);
          field=mix(field,district,outer);
          topSurface=mix(topSurface,wideTop,outer);
        }
        float court=0.;
        ${yard?`
        vec3 ground=p-vec3(${yard.map(v=>v.toFixed(1)).join(',')});
        court=(1.-smoothstep(49.,123.,length(ground.xz)))*(1.-smoothstep(3.,11.,abs(ground.y)));
        `:''}
        if(court<=0.&&dot(field,vec4(1.))<=0.)return color;
        float reach=smoothstep(5.,13.,eye)*(1.-smoothstep(142.,223.,range));
        float energy=dot(color,vec3(.23,.68,.09));
        float response=smoothstep(.017,.129,energy)*(1.-smoothstep(.68,.96,energy));
        float high=max(color.r,max(color.g,color.b));
        float surface=1.;
        ${Number.isFinite(world.waterLevel)?`
        float above=abs(p.y-(${world.waterLevel.toFixed(4)}))${world.region==='acadia'?'*(1.-seaMark)':''};
        float viewY=abs(origin.y-p.y)/max(1.,length(origin-p));
        float bank=smoothstep(.28,1.34,above);
        surface=mix(.15+.43*smoothstep(.18,.78,viewY),1.,bank);
        `:''}
        // A shaded wall sees both the sky and light returned by the
        // street. Keep the two separate from the direct solar beam.
        float shadow=field.y,solid=field.z;
        float openSky=1.-smoothstep(.0,.88,field.x);
        float dark=1.-smoothstep(.13,.45,energy);
        float warmth=1.-smoothstep(.1,.47,dot(sunward,zenith));
        vec3 sun=mix(vec3(1.24,1.22,1.14),vec3(1.39,1.28,1.13),warmth);
        vec3 vault=mix(${world.region==='acadia'?'vec3(.29,.34,.42),vec3(.48,.62,.80)':'vec3(.46,.48,.52),vec3(.70,.74,.80)'},openSky);
        vec3 direct=sun*(1.-shadow)*(.61+.39*openSky);
        vec3 outdoor=mix(vec3(1.),vault,shadow);
        outdoor*=mix(${world.region==='acadia'?'vec3(.32,.41,.54)':'vec3(.62,.64,.68)'},vec3(1.),openSky);
        vec3 facade=direct+vault*(.24+.77*shadow+.47*dark);
        vec3 light=mix(outdoor,facade,solid);
        // In the shade, reflected light also reaches dark surfaces.
        // Add a diffuse return where the road meets the wall so deep
        // timber still separates from the shadow cast on the paving.
        vec3 facing=field.w*vec3(.56,.39,.22)*(.48+.52*shadow);
        light+=facing;
        vec3 reflected=facing*vec3(.064,.058,.048)*(.47+.53*dark);
        reflected+=solid*shadow*vec3(.035,.054,.079)*(.31+.69*openSky);
        light+=dark*shadow*vec3(.15,.19,.19);
        ${Number.isFinite(world.waterLevel)?`
        float shore=1.-smoothstep(.7,8.,above);
        light+=solid*shore*(.38+.62*shadow)*vec3(.23,.31,.36);
        `:''}
        // A terrace or roof can fill the whole sky tile locally. Its top
        // still receives skylight even when no drop is visible at the edge.
        // Compare the actual surface with the overhead height. Reject
        // overhangs, open water and views through the trees.
        float deck=topSurface*surface*reliability*smoothstep(.24,.75,plane.y);
        // Keep the local sky and facade information for the final
        // irradiance estimate. A shaded wall should not lose the same
        // beam again when the visible depth finds its cornice.
        float masonry=max(solid,smoothstep(.0,.41,field.x));
        float site=max(masonry,.87*court);
        float sheltered=clamp(.72*canopy+.29*(1.-openSky),.0,1.);
        exterior=vec4(site*surface*reach,solid,sheltered,shadow);
        vec3 solar=viewToWorld*sunward;
        float beam=max(0.,dot(plane,solar))*(1.-shadow);
        vec3 reflectedSky=${world.region==='acadia'?'vec3(.28,.39,.56)':'vec3(.36,.39,.44)'};
        if(deck>.001){
          ${apron?`
          // Slate, timber and asphalt dry first on exposed surfaces.
          // Vary the finish across patches of roof and individual
          // weathered spots. Sample in metres so a turn cannot move them.
          vec3 coarse,fine;
          vec4 stain=yardSample(p.xz/23.,1.,dx/23.,dy/23.,coarse);
          vec4 grain=yardSample(p.xz/5.,2.,dx/5.,dy/5.,fine);
          float grainValue=dot(grain.rgb,vec3(.46,1.36,.18));
          float pooling=clamp((stain.a-.52)*2.8+(grainValue-1.)*.81,.0,1.);
          // Keep ground roughness on level decks. Steep pitches
          // already resolve the courses in the building material.
          float paving=smoothstep(.85,.996,plane.y);
          float damp=clamp(.11+${world.region==='acadia'?'.49':'.12'}*shadow+.69*(1.-openSky)+pooling,0.,1.)*paving;
          // Patches of different roughness break up the sky return.
          // Use the same filtered slopes for the diffuse and glossy lobes.
          vec2 relief=(.28*coarse.xy+.17*fine.xy)*paving;
          ${world.region==='surry'?'// Smooth asphalt and concrete: faint stains, no scratches.\n          relief*=.2;':''}
          vec3 micro=normalize(plane+vec3(relief.x,0.,relief.y));
          float rake=dot(micro-plane,solar);
          float spot=clamp(.91*(grain.a-.54)+1.19*(grainValue-.98)+.84*rake*beam,-.83,.63);
          ${world.region==='surry'?'spot*=.35;':''}
          float exposure=clamp(.94+spot-.59*damp+.16*beam,.29,1.32);
          vec3 tint=mix(vec3(1.07,1.02,.94),${world.region==='acadia'?'vec3(.78,.87,.94)':'vec3(.87,.89,.92)'},damp);
          color*=mix(vec3(1.),tint*exposure,deck*reach*response*paving*.81);
          `:''}
          vec3 look=normalize(p-origin);
          vec3 bounce=reflect(look,${apron?'micro':'plane'});
          float slope=1.-smoothstep(.48,.975,plane.y);
          float grazing=1.-clamp(-dot(look,plane),0.,1.);
          float open=smoothstep(-.14,.41,bounce.y)*openSky;
          ${skyReturn?`
          vec2 dome=vec2(.5+atan(bounce.z,bounce.x+.00001)*.15915494,
                         .5+asin(clamp(bounce.y,-.999,.999))*.31830989);
          reflectedSky=textureLod(streetSky,dome,4.).rgb;`:''}
          ${world.region==='acadia'?'':`// Rough paving returns the clouds as much as the blue between them.
          reflectedSky=mix(vec3(dot(reflectedSky,vec3(.23,.68,.09))),reflectedSky,.4);`}
          // Broad diffuse return on paving and a more directional
          // response on a pitch. The ridge catches the last warm light
          // while the slope facing away resolves the cooler sky.
          vec3 vaultLight=mix(vec3(.64,.74,.88),vec3(.82,.91,1.04),openSky);
          vec3 directLight=mix(vec3(1.,.94,.82),vec3(1.,.74,.46),warmth);
          vec3 diffuse=vaultLight*(.38+.43*openSky)+directLight*beam*(.97+.30*slope);
          // Pigment and surface wear break up the reflection. Let a
          // low sun travel along a shallow pitch without painting the
          // same bright band across seams and dark roofing felt.
          float finish=smoothstep(.07,.58,energy);
          float facingSun=clamp(dot(bounce,solar),0.,1.);
          float halo=pow(facingSun,5.)*warmth*(1.-shadow)*open;
          float glint=pow(facingSun,18.)*beam;
          float sheen=(.059+.34*grazing*grazing+.064*slope)*open*(.45+.86*finish);
          ${apron?`
          sheen*=.24+2.36*damp;
          // Light already falls on these faces in the building material.
          // Keep the sun-facing and lee pitches distinct without adding
          // a second full solar beam on top of the first one.
          diffuse=mix(vec3(.56,.64,.75),vec3(1.18,1.09,.99),sqrt(clamp(beam,0.,1.)))*(.84+.16*openSky);
          `:''}
          light=mix(light,diffuse+directLight*(.44*halo),deck);
          reflected+=deck*(reflectedSky*sheen+directLight*(.14*glint+.105*halo)*finish);
        }
        ${world.region==='acadia'?`
        float lamp=smoothstep(.018,.13,color.r-color.b);
        light=mix(vec3(1.),light,.75*(1.-lamp));
        reflected*=vec3(.31,.49,.62)*(1.-lamp);
        light+=solid*(1.-lamp)*vec3(.08,.14,.13)*openSky;
        `:''}
        ${apron?`
        // A wall facing away from direct light picks up cool sky above
        // and warms toward the ground. Keep dark rooms and lamps intact.
        float vertical=1.-smoothstep(.16,.68,abs(plane.y));
        float wall=max(0.,solid-topSurface)*vertical*reliability;
        float returnedSun=beam*(1.-canopy);
        vec3 wallLight=mix(vec3(.61,.72,.87),vec3(1.19,1.08,.91),sqrt(clamp(returnedSun,0.,1.)));
        light=mix(light,wallLight,wall*.85);
        float lip=canopy*vertical*reliability;
        light*=mix(vec3(1.),vec3(.32,.42,.56),lip);
        reflected*=1.-.74*lip;
        reflected+=wall*dark*(1.-lip)*vec3(.045,.063,.086);
        float frontage=smoothstep(.01,.31,dot(edgeBand,vec3(1.4,1.1,.82)));
        // The overhead depth and eye depth agree on the top of a
        // structure. Exclude that surface and retain the open ground.
        float wear=reach*response*max(.89*court,frontage)*reliability*smoothstep(.68,.95,plane.y)*(1.-topSurface);
        ${Number.isFinite(world.waterLevel)?'wear*=bank;':''}
        if(wear>.006){
          vec3 soil=weatherGround(color,p,dx,dy,plane,1.-shadow,edgeBand,shadow);
          // Deep shade beside a footing gradually gives way to open
          // ground. Keep the soil visible where the direct beam is lost.
          float contact=dot(edgeBand,vec3(1.47,.68,.29));
          float access=1.-smoothstep(.04,.96,contact);
          vec3 fill=mix(vec3(.48,.55,.69),vec3(1.12,1.075,.99),access*(1.-.68*shadow));
          ${grove?`
          if(court>.001){
            vec3 floorLight=underTrees(soil,p.xz,dx,dy,1.-shadow);
            soil=mix(soil,floorLight,court*(1.-solid));
          }`:''}
          // Resolve mineral and organic fragments smaller than the
          // ortho pixels. Use the regional relief twice, at different
          // bearings and scales, to avoid a mirrored pattern on lawns.
          mat2 turn=mat2(.96,-.28,.28,.96);
          vec3 pebble,ridge;
          vec4 fine=yardSample(turn*p.xz/7.9,0.,turn*dx/7.9,turn*dy/7.9,pebble);
          vec4 bed=yardSample(p.xz/31.,2.,dx/31.,dy/31.,ridge);
          vec2 tilt=(pebble.xy*turn)*1.44+ridge.xy*.74;
          vec3 facet=normalize(plane+vec3(tilt.x,0.,tilt.y));
          float incidence=dot(facet-plane,solar);
          float rise=dot(fine.rgb,vec3(.46,1.36,.18))-1.;
          float occlusion=pebble.z*.64+ridge.z*.36;
          float stops=clamp(2.6*rise+1.67*incidence*(1.-shadow)+1.37*(fine.a-.6)+1.1*(occlusion-.84),-1.52,.93);
          // Protect neutral paving in town. Let the original photograph
          // choose between dry straw and cooler shaded cover.
          float green=smoothstep(.0,.28,(color.g-dot(color.rb,vec2(.56,.44)))/max(.075,energy));
          float natural=clamp(1.-solid-dot(edgeBand,vec3(1.7,.53,.35)),.0,1.);
          float mixture=smoothstep(.46,.84,bed.a+.92*(fine.a-.61)+.18*green);
          vec3 tint=mix(vec3(1.24,1.15,.78),vec3(.68,.87,.50),mixture);
          ${['canyon','yellowstone'].includes(world.region)?'tint=mix(vec3(1.28,1.14,.87),vec3(.80,.82,.53),mixture);':''}
          float strength=natural*court*${['surry','acadia','winnipesaukee','moosehead'].includes(world.region)?'(.08+.69*green)':'(.43+.28*green)'};
          float value=dot(soil,vec3(.23,.68,.09));
          vec3 fresh=mix(soil,tint*(1.04*value+.028),strength);
          soil=fresh*exp2(stops*(.53+.53*strength));
          color=mix(color,soil*fill,wear);
          light=mix(light,vec3(.89,.94,1.03),wear*shadow*.68);
        }
        `:''}
        vec3 extra=max(light-1.,vec3(0.));
        light-=extra*smoothstep(.27,.74,high);
        vec3 shaded=color*light+reflected*(1.-smoothstep(.22,.62,high));
        // Limit the brightest return as a unit. Shingles in direct
        // sun retain both pigment and the shadow along each course.
        vec3 gain=max(vec3(0.),shaded-color);
        float headroom=max(.02,.89-high);
        float peak=max(gain.r,max(gain.g,gain.b));
        shaded-=gain*(peak/(peak+1.6*headroom));
        // A lawn beyond the street receives surface detail only.
        float streetWeight=smoothstep(.0,.018,dot(field,vec4(1.)));
        return mix(color,shaded,reach*response*surface*streetWeight);
      }
  `:'';

  const driftLayer=air&&ridges&&inversion?`
      // The inversion top is approximately horizontal over water. Cool
      // air drains into low ground and thins on a shoulder above the basin.
      // Integrate only between the camera and the visible surface.
      uniform sampler2D basinHeight;
      uniform vec2 basinRange;
      vec3 driftLayer(vec3 color,vec3 ray,float path,float forward,float evening){
        const vec4 layer=vec4(${inversion.map(n=>n.toFixed(3)).join(',')});
        float reach=clamp(6.*layer.z,1450.,4400.);
        float end=min(path,reach);
        float left=112.;
        if(end<=left)return color;
        float height=clamp(.63*layer.y,13.,90.);
        float ceiling=layer.x+1.16*layer.y;
        if(min(origin.y,origin.y+ray.y*end)>ceiling+height)return color;
        const int count=${air.mobile?'9':'16'};
        vec2 wind=valleyWind,crosswind=vec2(-wind.y,wind.x);
        vec2 shear=valleySun.xz/max(.11,valleySun.y);
        float density=0.,exposed=0.;
        // Fixed shells preserve the same sample locations on either side
        // of a needle or roof edge. Fade long slant paths into the horizon.
        for(int i=0;i<count;i++){
          float f=float(i+1)/float(count);
          float right=112.+(reach-112.)*f*(.29+.71*f);
          float dist=.5*(left+right),stride=right-left;
          float covered=min(right,end)-left;
          left=right;
          if(covered<=0.)break;
          vec3 p=origin+dist*ray;
          if(p.y>ceiling+height)continue;
          vec2 uv=(p.xz-ridgeArea.xy)*ridgeArea.zw;
          vec2 border=min(uv,1.-uv);
          float region=smoothstep(.0,.028,min(border.x,border.y));
          if(region<=0.)continue;
          vec2 packedHeight=textureLod(basinHeight,uv,0.).rg;
          float floorY=basinRange.x+basinRange.y*dot(packedHeight,vec2(256.,1.)/257.);
          float clearance=p.y-floorY;
          float relief=clamp((ceiling-floorY)/height,0.,4.);
          float depth=min(height*1.6,.49*max(0.,ceiling-floorY));
          if(clearance>depth+height||clearance< -height||relief<=0.)continue;
          // Pooling follows the surveyed floor. At the top, wind pulls
          // the bank into streamers along the valley, clear of the lens.
          float level=clearance/height;
          vec2 flow=vec2(dot(p.xz,wind)-valleyDrift*(.29+.042*level),dot(p.xz,crosswind));
          vec3 q=vec3(flow*vec2(.080,.195)/layer.z,.21+.039*level);
          float mip=clamp(log2(max(1.,stride*2.6/layer.z)),0.,3.);
          vec2 eddy=textureLod(valleyVapour,q,mip).rg-.5;
          vec2 curl=textureLod(valleyVapour,q*2.92+vec3(eddy.yx*.082,.06*eddy.x),mip+1.06).rg-.5;
          float moisture=eddy.x+.45*eddy.y+.68*curl.x+.32*curl.y;
          float boundary=depth+height*(1.6*moisture-.26);
          float pool=1.-smoothstep(-.38,.35,(clearance-boundary)/height);
          float clumps=smoothstep(-.09,.29,moisture);
          float envelope=smoothstep(-.27,.12,level)*(1.-smoothstep(.70,1.,dist/reach));
          float mass=covered*region*envelope*smoothstep(172.,448.,dist)*smoothstep(.05,1.,relief)
                     *pool*(.10+.90*clumps);
          if(mass<=0.)continue;
          // Use the same fixed regional depth tile as the rock faces.
          // Looking up the shaft at its actual elevation lets a ridge
          // eclipse its foot while the windblown upper edge stays lit.
          // Average over the height of a wind-sheared parcel to avoid
          // drawing a sharp stripe at the boundary of a shadow.
          vec3 rise=vec3(0.,.31*height,0.);
          float openSun=.5*sunInAir(p)+.25*(sunInAir(p-rise)+sunInAir(p+rise));
          vec2 projected=p.xz+shear*(valleyBase+150.-p.y);
          float cloud=textureLod(valleyVapour,bankUV(projected,.36),.95).r+humidityBias;
          float beam=openSun*(1.-smoothstep(.36,.67,cloud));
          density+=mass;
          exposed+=mass*beam*(.43+.57*smoothstep(-.39,.56,(clearance-boundary)/height));
        }
        float sun=exposed/max(.001,density);
        vec3 shade=${air.night?'vec3(.003,.006,.010)':world.region==='surry'?'vec3(.25,.28,.31)':'vec3(.085,.105,.135)'};
        vec3 scatter=${air.night?'vec3(.014,.022,.030)':'mix(vec3(.66,.69,.72),vec3(.63,.45,.33),evening)'};
        vec3 light=mix(shade,scatter*(.71+.91*forward),min(1.,sun*1.22));
        float opacity=1.-exp(-layer.w*density/(164.+2.3*height));
        return mix(color,light,.42*opacity);
      }
  `:'';

  const viewToWorld={value:new T.Matrix3()},origin={value:new T.Vector3()},centre={value:new T.Vector2()};
  const quad=new T.BufferGeometry();
  quad.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  // Integrate the upper panorama on the three vertices of the view pass.
  // Store differences across the dome. The scene already has the mean sky
  // light, so a uniform sky adds nothing, regardless of its colour.
  const skyGradient=skyReturn&&renderer.capabilities.maxVertexTextures>0;
  const skyTerms=skyGradient?'varying vec3 skyEast,skyNorth,skyAbove;':'';
  const material=new T.ShaderMaterial({
    uniforms:{image,depth,lastImage,lastDepth,hasPrevious,priorClip,lens,sunward,zenith,viewToWorld,origin,centre,...air?.lowLayer,...ridges?.uniforms,...shadow?.uniforms,...street,...apron,...grove,...(skyReturn?{streetSky:{value:world.skyTexture}}:{})},toneMapped:false,depthWrite:false,depthTest:false,
    vertexShader:skyGradient?`
      ${skyTerms}
      uniform sampler2D streetSky;
      void main(){
        gl_Position=vec4(position,1.);
        skyEast=skyNorth=skyAbove=vec3(0.);
        for(int i=0;i<8;i++){
          float u=(float(i)+.5)*.125;
          vec2 axis=vec2(cos((u-.5)*6.2831853),sin((u-.5)*6.2831853));
          vec3 low=textureLod(streetSky,vec2(u,.607),5.).rgb;
          vec3 high=textureLod(streetSky,vec2(u,.807),5.).rgb;
          vec3 band=mix(low,high,.26);
          skyEast+=axis.x*band*.25;
          skyNorth+=axis.y*band*.25;
          skyAbove+=(high-low)*.125;
        }
      }`:'void main(){gl_Position=vec4(position,1.);}',
    fragmentShader:`
      ${skyTerms}
      ${poolGLSL}
      uniform sampler2D image;
      uniform highp sampler2D depth,lastDepth;
      uniform sampler2D lastImage;
      uniform bool hasPrevious;
      uniform mat4 priorClip;
      uniform vec4 lens;
      uniform vec3 sunward,zenith;
      uniform vec2 centre;
      // Ground, rock and walls arrive lit, coloured and textured by their own
      // materials. This pass may shade them, but not repaint them.
      float ownLit=0.;
      ${air?air.densitySource+`
      uniform mat3 viewToWorld;
      uniform vec3 origin;
      ${streetSource}
      ${ridges?`      uniform sampler2D ridgeSurvey;
      uniform vec4 ridgeArea;
      ${shadow?.source||'float sunInAir(vec3 p){return 1.;}'}
      ${driftLayer}
      ${river?`
      // Canyon terrain already computes horizon shadows, sky fill and
      // reflected sandstone before the view pass. Keep airborne cloud
      // and mist terms; do not relight the dry, steep lee twice.
      float canyonCliffAuthority(vec3 point,vec2 slope,float path){
        float stage=2.60+.0006*(point.x+920.);
        float dry=smoothstep(7.,24.,point.y-stage);
        float steep=smoothstep(.24,.61,length(slope));
        float away=1.-smoothstep(-.09,.18,dot(slope,valleySun.xz));
        float range=smoothstep(122.,235.,path)*(1.-smoothstep(1250.,3100.,path));
        return dry*steep*away*range;
      }
      `:''}
      vec3 ridgeExposure(vec3 color,vec3 ray,float path,float sunlit,float late,vec2 eddy){
        vec2 uv=(origin.xz-ridgeArea.xy+path*ray.xz)*ridgeArea.zw;
        vec2 border=min(uv,1.-uv);
        float region=smoothstep(.001,.043,min(border.x,border.y));
        float sampleWidth=float(textureSize(ridgeSurvey,0).x)*max(ridgeArea.z,ridgeArea.w);
        // A step of the resolved 24-bit depth can span a hillside in
        // shoulder view. Filter across several steps before they show.
        float precisionWidth=path*path*(1.+abs(ray.y))/(lens.x*16777216.);
        float lod=log2(max(1.,sampleWidth*(5.*precisionWidth+1.5*path*lens.z)));
        float influence=region*smoothstep(18.,110.,path)*(1.-smoothstep(1.7,4.2,lod));
        if(influence<=0.)return color;
        vec4 land=textureLod(ridgeSurvey,uv,lod);
        vec2 tilt=(land.xy-128./255.)*2.;
        float basin=smoothstep(.025,.40,land.z);
        float crest=clamp(2.*(land.w-128./255.),-1.,1.);
        float facing=dot(tilt,valleySun.xz);
        // Grazing light separates the two flanks of a spur. Soften
        // its effect on cliffs which already have strong local shadows.
        float side=clamp(2.2*facing+.62*crest,-1.,1.);
        float back=smoothstep(.02,.77,-side);
        float front=smoothstep(.0,.85,side);
        float level=dot(color,vec3(.24,.64,.12));
        float mid=smoothstep(.033,.17,level)*(1.-smoothstep(.67,.95,level));
        vec3 skyColor=vec3(.79,.94,1.14);
        vec3 result;
        ${air.night?`
        // Preserve the warm lamps and take the diffuse green-blue light
        // of the aurora on the exposed upper surfaces.
        float cool=1.-smoothstep(.025,.115,color.r-color.b);
        float opening=smoothstep(.18,.82,sunlit);
        // Headlands block the low moon while the sky remains visible.
        float moon=sunInAir(origin+ray*path+vec3(0.,clamp(path*.015,6.,36.),0.));
        vec3 north=vec3(.65,.84,1.02)+skyColor*(crest*.36+.29*side-.24*basin+.12*opening);
        north+=vec3(.08,.11,.14)*moon*(.56+.55*front);
        result=color*mix(vec3(.98),north,cool);
        `:`
        // Broken light through the thinner outside edge of the cloud
        // deck. Match the wind, scale and penumbra of the close shadow.
        vec2 coord=mat2(.78,.626,-.626,.78)*eddy;
        float penumbra=log2(max(1.,(precisionWidth*5.+path*lens.z)*64./437.5));
        // Across a steep face with a low sun, the footprint is stretched
        // by the ratio of terrain gradient to solar elevation. Integrate
        // across that footprint before the smaller openings reach rock.
        float tiltWidth=length(tilt)/max(.11,valleySun.y);
        float oblique=smoothstep(.35,2.5,tiltWidth);
        float blur=log2(1.+tiltWidth);
        float margin=textureLod(valleyVapour,vec3(4.*coord,.386),.66+penumbra+blur).r;
        float opening=smoothstep(.28,.71,.22+.55*sunlit+.76*(.5-margin));
        opening=mix(opening,.48,.80*oblique);
        float gentle=1.-smoothstep(.02,.43,length(tilt));
        // Direct and diffuse terms share one solar aperture. A shaft
        // cannot illuminate a slope which lies behind another ridge.
        vec3 point=origin+ray*path;
        float extent=clamp(.013*path,8.,54.);
        float skyAccess=.5*sunInAir(point+vec3(0.,extent,0.))
                       +.5*sunInAir(point+vec3(0.,2.7*extent,0.));
        // Use the same cloud projection along the last leg down to
        // the terrain. Smaller breaks illuminate a patch of hillside,
        // with a penumbra set by the distance to the cloud and depth
        // resolution. Let the water keep its reflected light.
        float y=origin.y+path*ray.y;
        vec2 hiLo=textureLod(basinHeight,uv,0.).rg;
        float floorY=basinRange.x+basinRange.y*dot(hiLo,vec2(256.,1.)/257.);
        float bank=clamp((y-floorY)/72.,-.4,1.);
        float pool=textureLod(valleyVapour,vec3(1.8*coord,.376),.48+penumbra+.91*blur).r;
        float gap=smoothstep(.29,.68,1.-(.27*margin+.43*pool+.30*(1.-sunlit)));
        float distanceFade=smoothstep(82.,294.,path)*(1.-smoothstep(3100.,7600.,path));
        float groundTone=smoothstep(-.014,.082,color.g-color.b+.084*color.r);
        float cover=clamp(.37+groundTone*.5+.39*max(0.,bank)+length(tilt),.0,1.);
        float visible=.83*distanceFade*cover*(1.-.96*oblique)*(1.-smoothstep(.15,1.33,penumbra));
        // Mix broad and fine cloud samples before applying them. The
        // rock face and its foreground trees now agree on shadow colour.
        float clearSky=mix(opening,gap,visible);
        float incidence=clamp(.59+.51*front-.73*back+.12*crest,.0,1.);
        float beam=clearSky*skyAccess*incidence;
        float horizon=clamp(1.-.44*basin+.08*crest,.44,1.);
        vec3 vault=mix(vec3(.56,.66,.79),vec3(.68,.76,.84),gentle)*horizon;
        vec3 sun=mix(vec3(1.60,1.46,1.18),vec3(2.14,1.54,.89),late);
        // Warm reflected light from the opposite wall softens a shaded
        // valley. Avoid colouring the open water or the sky.
        float wall=smoothstep(.06,.47,length(tilt));
        vec3 indirect=vec3(.23,.165,.092)*wall*(1.-beam)*(.54+.46*late);
        vec3 flux=vault+indirect+sun*(1.54*beam);
        // Both the near survey and the wider ridge estimate sunlight.
        // Combine their irradiance before applying a display response.
        vec3 gain=sqrt(max(flux,vec3(.22)));
        result=color*gain;
        `}
        // Beyond a stand of trees the lit edge runs along a whole spur.
        // Separate loss of the solar disk from loss of the sky hemisphere.
        // Blue measures exposure in the solar azimuth and alpha measures
        // the opposite slopes that can return warm light.
        float rangeLight=smoothstep(52.,216.,path)*(1.-smoothstep(4200.,11900.,path));
        if(rangeLight>0.){
          vec2 daylight=textureLod(basinHeight,uv,lod).ba;
          float exposure=daylight.x;
          float opposite=daylight.y;
          float rise=origin.y+path*ray.y;
          ${Number.isFinite(world.waterLevel)?`
          // Leave reflected light on the lake. Allow for depth precision
          // and the wave crest as the ray crosses the far shore.
          float landMask=smoothstep(.48+precisionWidth,2.2+3.*precisionWidth,abs(rise-(${world.waterLevel.toFixed(4)}))${world.region==='acadia'?'*(1.-seaMark)':''});
          ${(world.region==='surry'||world.region==='dixville')&&world.height?`
          landMask=max(landMask,smoothstep(.03,.49,daylight.y));
          opposite=max(0.,daylight.y*2.-1.);
          `:''}
          rangeLight*=landMask;
          `:''}
          float sunSlope=clamp(.38+1.28*facing+.39*crest,0.,1.);
          float alcove=smoothstep(.018,.39,land.z);
          float brim=smoothstep(.01,.57,crest);
          float shelter=smoothstep(.04,.84,-crest);
          float coolSky=clamp(.95-.30*alcove-.17*shelter+.12*brim,.45,1.);
          ${air.night?`
          float openMoon=exposure*sunSlope;
          // Despite the low exposure the upper crowns still see the
          // aurora. Keep the green return tied to breaks in the deck,
          // and reserve blue moonlight for the open side of the hill.
          float veil=smoothstep(.22,.78,sunlit);
          float darkWood=1.-smoothstep(.085,.27,level);
          vec3 aurora=vec3(.09,.42,.29)*(.47+.53*veil);
          vec3 moonlight=vec3(.55,.67,.88)*openMoon;
          vec3 northLight=(vec3(.72,.82,.87)+aurora*darkWood)*coolSky+moonlight;
          mid=max(mid,smoothstep(.006,.058,level)*darkWood*rangeLight*cool);
          // Preserve fine gradients in the darker parts of the canopy.
          result+=vec3(.004,.019,.022)*coolSky*darkWood*rangeLight*cool;
          // Moonlit breaks expose the north-facing crowns. Keep the
          // green sky return where a ridge screens the lunar disc.
          float moonWindow=moon*veil*(.48+.52*openMoon);
          vec3 band=mix(vec3(.61,.68,.78),vec3(1.13,1.42,1.54),moonWindow);
          result*=mix(vec3(1.),northLight*band,rangeLight*cool*.88);
          `:`
          // Retain the high-frequency penumbra of the terrain shadow map.
          // When both slopes are shaded, only a diffuse return reaches
          // the valley floor. Open shoulders catch the full broken beam.
          float shaft=exposure*(.23+.77*skyAccess);
          // A broad meadow receives the cast shadow of the bank above
          // it. The same wind and cloud projection affect the tree line.
          float openingLight=smoothstep(.36,.66,.57*clearSky+.43*(1.-pool));
          float plain=1.-smoothstep(.046,.30,length(tilt)+.34*abs(crest));
          float patchLight=mix(.22,1.,mix(clearSky,openingLight,.79*plain));
          float lit=shaft*patchLight*sunSlope;
          vec3 reflected=vec3(1.,.66,.34)*(.62+.38*late)*opposite;
          vec3 diffuse=vec3(.61,.77,.96)*coolSky;
          diffuse+=reflected*(.49-.28*shaft);
          vec3 key=mix(vec3(1.58,1.48,1.23),vec3(2.14,1.43,.72),late);
          vec3 radiation=diffuse+key*(1.59*lit);
          radiation+=vec3(.32,.31,.29)*brim*(.4+.60*exposure);
          vec3 scale=sqrt(max(vec3(.16),radiation));
          scale*=mix(vec3(1.),vec3(.76,.81,.87),plain*(1.-openingLight));
          // The two maps describe the same sun. A double application
          // and two independent highlight limits can invert the value
          // of pale soil relative to the forest on the same slope.
          vec3 combined=mix(gain,scale,.64*rangeLight);
          // Low light crosses the field in broad patches. The light
          // through a break can reach the upper face of a spur while
          // the valley behind it only sees the sky and opposite slope.
          float litFraction=clamp(shaft*(.30+1.05*sunSlope),0.,1.);
          float aperture=smoothstep(.17,.83,.54*clearSky+.46*openingLight);
          float keyLight=smoothstep(.0,.73,aperture*litFraction);
          // Soften the narrow cast shadow across open grass. Scattered
          // light from the deck still reaches a field under a cloud.
          keyLight=mix(keyLight,.31+.48*keyLight,.54*plain);
          float directEV=mix(-.86,1.09,keyLight);
          vec3 falloff=mix(vec3(1.12,1.,.76),vec3(1.21,1.,.68),late);
          float sunPower=rangeLight*(1.-.86*oblique)*(1.-smoothstep(.27,1.71,penumbra));
          ${world.region==='canyon'?`
          // The Colorado surface follows its own bank stage in canyon.js.
          // Do not darken the reflected rim as if it were ground in shade.
          float stage=2.60+.0006*(point.x+920.);
          sunPower*=smoothstep(1.+precisionWidth,9.+2.*precisionWidth,rise-stage);
          `:''}
          float fillEV=.26*opposite+.095*brim;
          combined*=exp2((falloff*directEV+fillEV)*sunPower);
          result=color*combined;
          ${(world.region==='moosehead'||world.region==='crater')&&Number.isFinite(world.waterLevel)?`
          // Dark rhyolite above Moosehead and the inner wall of the
          // caldera receive a second, low return from the lake. A high
          // rim can face the sun while the ledges below only see sky.
          float aboveLake=max(0.,rise-(${world.waterLevel.toFixed(4)}));
          float rim=smoothstep(.04,.56,length(tilt)+.27*abs(crest));
          float acrossLake=exp(-aboveLake/${world.region==='crater'?'624.':'318.'});
          float shore=smoothstep(2.+precisionWidth,9.+3.*precisionWidth,aboveLake);
          float distanceWeight=smoothstep(22.,98.,path)*(1.-smoothstep(1300.,4100.,path));
          float shelterLight=(.53+.47*rim)*(.68+.32*coolSky)*(.4+.6*acrossLake);
          // Keep the shadow response monotonic so the texture of a
          // shaded rock is still legible against brighter talus.
          float fill=shore*distanceWeight*(1.-smoothstep(.11,.59,level));
          vec3 silver=mix(vec3(.96,1.12,1.16),vec3(1.24,1.08,.93),late);
          vec3 eveningLight=vec3(1.08,.69,.31)*(.16+.46*brim)*late;
          vec3 bounce=(silver+eveningLight)*shelterLight;
          float reach=${world.region==='crater'?'.26':'.43'};
          result+=sqrt(max(vec3(0.),color))*(reach*fill)*bounce;
          mid=max(mid,fill*smoothstep(.002,.036,level));
          `:''}
          `}
        }
        ${air.night?'':`
        // A single shoulder with positive slope for every input level.
        // For a fixed hue and gain the response is x*g/(1+k*x).
        // Dark tree gaps stay legible even under a full break in cloud.
        vec3 extraLight=max(vec3(0.),result-color);
        float excess=dot(extraLight,vec3(.24,.64,.12));
        // Retain indirect illumination through the aperture. Its linear
        // contribution keeps light foliage distinct even in full sun.
        float skylight=.32*smoothstep(.0,1.05,excess/max(.01,level));
        result=mix(result/(1.+excess*(1.-.7*ownLit)),color,skylight);`}
        ${skyGradient?`
        // At long range the mapped slope is more reliable than the
        // normal of a single pixel on a branch. Use the same sky basis
        // as the foreground, fading up as the contact pass fades out.
        float aspect=smoothstep(215.,640.,path)*smoothstep(.025,.46,length(tilt));
        vec3 horizonLight=skyEast*tilt.x+skyNorth*tilt.y;
        float lee=1.-smoothstep(.03,.61,side);
        vec3 returnLight=mix(vec3(dot(horizonLight,vec3(.23,.67,.10))),horizonLight,.68);
        result*=exp2(clamp(returnLight*3.4,vec3(-.53),vec3(.57))*aspect*(.36+.64*lee));`:''}
        vec3 extra=max(vec3(0.),result-.73-.13*ownLit);
        vec3 shaded=mix(color,result-extra*extra/(extra+.34),influence*mid);
        ${river?`
        float cliff=canyonCliffAuthority(origin+ray*path,tilt,path);
        shaded=mix(shaded,max(shaded,color),cliff);
        `:''}
        return shaded;
      }
`:''}
      // Estimate the sunlit fraction of the air column inside the scene.
      // All samples use the same deck, shear and drift as the visible clouds.
      // Resolve broad penumbrae when far depth has only a few useful bits.
      vec3 valleyWindow(vec3 rgb,vec3 view,float eye){
        vec3 line=viewToWorld*view;
        float path=length(line)*eye;
        if(path<16.||path>30000.)return rgb;
        vec3 ray=normalize(line);
        vec2 axis=valleySun.xz/max(.11,valleySun.y);
        vec2 foot=origin.xz+axis*(valleyBase+150.-origin.y);
        vec2 along=ray.xz-axis*ray.y;
        float span=min(path,5400.);
        ${driftLayer?'':'float slope=span*ray.y;'}
        float angle=clamp(dot(ray,valleySun),0.,1.);
        float lowSun=1.-smoothstep(.08,.43,valleySun.y);
        float evening=lowSun*lowSun;
        float forward=angle*angle*angle*angle;
${driftLayer?`
        // Integrate terrain shadow and cloud shadow together. The same
        // opening carries its light through the air down to the slope.
        // Use concentric shells about the observer, sharing sample
        // positions across branches and the ledge behind them.
        const int count=${air.mobile?'7':'11'};
        const float reach=5400.;
        float clear=0.,mass=0.,heightWeight=0.;
        float first=62.;
        for(int i=0;i<count;i++){
          float fraction=float(i+1)/float(count);
          float last=62.+(reach-62.)*fraction*(.175+.825*fraction);
          float extent=last-first;
          float travel=min(last,path)-first;
          if(travel<=0.)break;
          float at=first+.5*travel;
          first=last;
          vec3 samplePoint=origin+ray*at;
          float depth=valleyBase-samplePoint.y;
          if(depth<=0.)continue;
          vec2 uv=(samplePoint.xz-ridgeArea.xy)*ridgeArea.zw;
          vec2 border=min(uv,1.-uv);
          float hasSurvey=smoothstep(.003,.033,min(border.x,border.y));
          vec4 floorSample=textureLod(basinHeight,uv,0.);
          float floorY=basinRange.x+basinRange.y*dot(floorSample.rg,vec2(256.,1.)/257.);
          float clearance=max(0.,samplePoint.y-floorY);
          float aerosol=mix(.27,exp(-clearance*.0028),hasSurvey);
          float cloudMip=clamp(log2(max(1.,length(along)*extent/(164.*bankScale))),.14,2.63);
          vec2 projected=foot+along*at;
          float cover=textureLod(valleyVapour,bankUV(projected,.36),cloudMip).r+humidityBias;
          float opening=1.-smoothstep(.35,.65,cover);
          // Average the two sides of a shadow crossing. A mountain can
          // cut off the foot of a shaft without screening its upper end.
          vec3 radius=ray*(.238*travel);
          float lit=.5*(sunInAir(samplePoint-radius)+sunInAir(samplePoint+radius));
          float thickness=travel*smoothstep(0.,340.,depth)*(.22+.78*aerosol);
          mass+=thickness;
          clear+=thickness*opening*lit;
          heightWeight+=thickness*lit;
        }
        float aperture=clear/max(1.,mass);
        float airSun=heightWeight/max(1.,mass);
`:`
        float low=0.,clear=0.;
        const int steps=${air.mobile?'3':'6'};
        float width=length(along)*span/float(steps);
        float mip=clamp(log2(max(1.,width/(136.*bankScale)))-.72,.15,2.15);
        for(int i=0;i<steps;++i){
          float t=(float(i)+.5)/float(steps);
          vec2 here=foot+along*(span*t);
          float cover=textureLod(valleyVapour,bankUV(here,.36),mip).r+humidityBias;
          float depth=max(0.,valleyBase-origin.y-t*slope);
          float density=smoothstep(0.,440.,depth)*(.36+.64*smoothstep(250.,1510.,depth));
          low+=density;
          clear+=density*(1.-smoothstep(.38,.61,cover));
        }
        float aperture=clear/max(.01,low);
        float medium=low/float(steps);

        `}
        // Terrain beneath the same cloud opening receives directional
        // light. Filter the penumbra before depth precision limits show.
        float zone=smoothstep(34.,210.,path)*(1.-smoothstep(3600.,8800.,path));
        float below=smoothstep(0.,330.,valleyBase-origin.y-path*ray.y);
        vec2 ground=foot+along*path;
        float spread=clamp(path*path*length(along)/(lens.x*16777216.*90.),.0,1.);
        float shadow=textureLod(valleyVapour,bankUV(ground,.36),.4+1.7*spread).r+humidityBias;
        vec2 eddy=(ground-valleyWind*valleyDrift)/1750.;
        float turret=textureLod(valleyVapour,vec3(mat2(.78,.626,-.626,.78)*eddy,.386),.82+2.4*spread).r;
        float sunlit=1.-smoothstep(.34,.68,.62*shadow+.38*turret);
        // The slant path through a deep deck crosses several cells at
        // sunset. Average the broad shadow over the near and far edges.
        if(valleySun.y<.25){
          vec2 reach=axis*142.;
          float nearBank=textureLod(valleyVapour,bankUV(ground-reach,.17),1.4+spread).r;
          float farBank=textureLod(valleyVapour,bankUV(ground+reach,.65),1.4+spread).r;
          float sunGap=1.-smoothstep(.31,.68,(nearBank+farBank)*.5+humidityBias);
          sunlit=mix(sunlit,sunGap,.78*(1.-smoothstep(.09,.25,valleySun.y)));
        }
        float luma=dot(rgb,vec3(.24,.62,.14));
        float support=smoothstep(.01,.22,luma)*(1.-smoothstep(.63,.98,luma));
        vec3 sunbeam=mix(vec3(1.13,1.095,1.02),vec3(1.24,1.105,.925),lowSun);
        vec3 cloud=mix(vec3(.76,.84,.97),sunbeam,sunlit);
        vec3 surface=rgb*mix(vec3(1.),cloud,zone*below*support*${air.night?'.18':ridges?'.22':'1.'});
        // A torn lower edge leaves smaller openings between the towers.
        // Follow the same wind and solar projection as the broad shadow.
        // The footprint of the solar disc softens the boundary on the ground.
        if(path<640.){
          float radius=max(4.,.00465*max(0.,valleyBase-origin.y-path*ray.y));
          vec2 coord=mat2(.78,.626,-.626,.78)*eddy;
          float mipEdge=clamp(log2(64.*radius/437.5),.15,2.2);
          vec2 front=textureLod(valleyVapour,vec3(4.*coord,.386),mipEdge).rg;
          float edge=textureLod(valleyVapour,vec3(7.5*coord+.27*front,.412),mipEdge+.93).r;
          float depth=.29*shadow+.21*turret+.32*front.x+.18*edge;
          float gap=1.-smoothstep(.407,.583,depth);
          float window=smoothstep(16.,34.,path)*(1.-smoothstep(280.,640.,path))*below;
          vec3 indirect=vec3(.694,.771,.866);
          vec3 sunny=mix(vec3(1.228,1.209,1.177),vec3(1.278,1.185,1.083),lowSun);
          vec3 illumination=mix(indirect,sunny,gap);
          ${air.night?`
          // Light from the aurora reaches roofs in gaps in the low cloud.
          // The pool beneath a lamp is already illuminated. Use the
          // warm part of the reflected light to separate it from blue
          // slate, without a hard boundary around the light.
          float lamplit=smoothstep(.014,.112,rgb.r-rgb.b);
          vec3 northern=mix(vec3(.93,.95,.98),vec3(1.0,1.03,1.06),gap);
          illumination=mix(northern,vec3(1.075,1.025,.973),lamplit);
          `:''}
          float energy=smoothstep(.018,.177,luma)*(1.-smoothstep(.51,.91,luma));
          // Keep detail on pale roofs. Roll off the added sunlight using
          // the brightest channel without lifting an already clipped patch.
          float hot=max(surface.r,max(surface.g,surface.b));
          vec3 lightGain=illumination-1.;
          lightGain-=max(lightGain,vec3(0.))*smoothstep(.59,.96,hot);
          surface*=1.+lightGain*(energy*window)*${ridges&&!air.night?'.41':'1.'};
        }
${driftLayer?`
        surface=ridgeExposure(surface,ray,path,sunlit,lowSun,eddy);
        // The regional tile carries the silhouette of the real skyline.
        // A broad plane can cross several surveyed elevation cells. Use
        // the current height for the near shadow, with two wider samples
        // only to soften the outer edge on the far side of a ridge.
        vec3 endPoint=origin+path*ray;
        float distanceGain=smoothstep(82.,246.,path)*(1.-smoothstep(3380.,8400.,path));
        vec2 edge=(endPoint.xz-ridgeArea.xy)*ridgeArea.zw;
        vec2 border=min(edge,1.-edge);
        float groundWeight=distanceGain*smoothstep(.0,.033,min(border.x,border.y));
        float resolution=1./(float(textureSize(ridgeSurvey,0).x)*max(ridgeArea.z,ridgeArea.w));
        float stepWidth=path*path/(lens.x*16777216.);
        float softness=clamp(.19*resolution+.40*stepWidth,7.,54.);
        float light=sunInAir(endPoint+vec3(0.,softness,0.));
        float upper=sunInAir(endPoint+vec3(0.,softness*3.6,0.));
        float localSun=.72*light+.28*upper;${world.region==='yosemite'?`
        // As the ground shadow itself: soft and ragged across the valley floor.
        float onFloor=1.-smoothstep(1330.,1520.,endPoint.y);
        if(onFloor>0.){
          float stray=(textureLod(valleyVapour,vec3(endPoint.x,57.,endPoint.z)/420.,0.).r-.5)*220.;
          float spread=0.;
          for(int k=0;k<5;k++){
            float slide=stray+(float(k)-2.)*30.;
            spread+=sunInAir(endPoint+vec3(slide*.3,softness+3.,slide));
          }
          localSun=mix(localSun,spread*.2,onFloor);
        }`:''}
        vec4 local=textureLod(ridgeSurvey,edge,0.);
        vec2 fall=(local.xy-128./255.)*2.;
        float slopeSun=clamp(.55+1.06*dot(fall,valleySun.xz),.0,1.);
        float nook=smoothstep(.06,.41,local.z);
        float altitude=smoothstep(-.21,.45,local.w*2.-1.);
        // Project the two radii of rising cells used by the sky onto
        // this slope. Follow the wind shear at the 150 m projection
        // plane. Account for both sun diameter and depth precision.
        float footprint=max(1.,.00465*max(0.,valleyBase-endPoint.y)+stepWidth*length(along));
        float blur=clamp(log2(footprint/(51.*bankScale)),.12,2.5);
        vec2 drifted=ground-valleyWind*(valleyDrift+.36*145.);
        vec3 cell=vec3(drifted.x,150.,drifted.y)/(3280.*vec3(bankScale,1.23,bankScale));
        vec2 fold=textureLod(valleyVapour,vec3(eddy,.386),blur+.75).rg-.5;
        cell+=.085*vec3(fold.x,shadow,fold.y);
        float dome=textureLod(valleyVapour,cell,blur).g;
        float bead=textureLod(valleyVapour,cell.yzx*2.78+vec3(.14*fold.y,.03*shadow,.09*fold.x),blur+.84).g;
        float thickness=.52*(dome-.462)+.28*(bead-.462)+.14*(.5-sunlit)+.09*fold.x;
        float gap=1.-smoothstep(-.059,.067,thickness);
        gap=mix(sunlit,gap,below*(1.-.28*lowSun));
        float key=localSun*gap*(.72+.44*slopeSun);
        ${Number.isFinite(world.waterLevel)?`
        ${poolGLSL?'if(onPool(endPoint.xz))':''}groundWeight*=smoothstep(.86+stepWidth,4.+3.*stepWidth,abs(endPoint.y-(${world.waterLevel.toFixed(4)}))${world.region==='acadia'?'*(1.-seaMark)':''});
        `:river?`groundWeight*=smoothstep(2.+stepWidth,8.+3.*stepWidth,abs(endPoint.y-2.60-.0006*(endPoint.x+920.)));`:''}
        // The colour of a shadow is set by its view of the sky. Keep
        // pigments visible in a hollow and compress bright rock gently.
        float bounce=textureLod(basinHeight,edge,0.).a;
        ${(world.region==='surry'||world.region==='dixville')&&world.height?'bounce=max(0.,bounce*2.-1.);':''}
        vec3 ambient=mix(vec3(.45,.55,.68),vec3(.35,.42,.52),nook);
        vec3 reflected=vec3(.42,.34,.24)*bounce*(1.-localSun*gap);
        vec3 warmth=mix(vec3(1.,1.,.97),vec3(1.09,.93,.72),lowSun);
        vec3 flux=ambient*(.79+.21*altitude)+reflected+warmth*(.12+1.47*key);
        ${air.night?`
        float lamp=smoothstep(.01,.12,rgb.r-rgb.b);
        groundWeight*=1.-lamp;
        flux=vec3(.56,.69,.84)*(.91-.33*nook)+vec3(.41,.61,.78)*(.24+.96*key);
        `:''}
        // The ridge pass already shades the far wall. Apply a
        // shoulder at each end without flattening the dark midtones.
        // The slope stays positive even on a fully shaded cliff.
        float peak=max(surface.r,max(surface.g,surface.b));
        float level=dot(surface,vec3(.24,.62,.14));
        vec3 excess=max(vec3(0.),flux-1.);
        vec3 loss=max(vec3(0.),1.-flux);
        float toe=level/(.18+level);
        vec3 gain=excess*(1.-peak)/(1.+excess*peak)-loss*toe;
        ${river?`
        float cliff=canyonCliffAuthority(endPoint,fall,path);
        gain=mix(gain,max(vec3(0.),gain),cliff);
        `:''}
        surface*=1.+groundWeight*gain;
        vec3 color=surface*surface;
        // Scattering weakens with altitude. The warm return belongs
        // to directly illuminated paths only. Cool air in the lee of
        // the mountain contributes a much smaller diffuse component.
        float weight=smoothstep(70.,360.,path)*(1.-smoothstep(6200.,19500.,path));
        float opacity=(1.-exp(-mass*.000124))*weight;
        vec3 skyFill=vec3(.15,.191,.231)*(.41+.59*airSun);
        vec3 direct=mix(vec3(.70,.77,.84),vec3(1.,.57,.27),evening);
        vec3 source=mix(skyFill,direct*(.44+.89*forward),aperture);
        color=mix(color,source*source,opacity*${air.night?'.012':'.51'});
`:`
        // Shade and light across successive forested slopes separate by
        // path length. Keep the distant photograph's own atmosphere.
        float weight=smoothstep(75.,530.,path)*(1.-smoothstep(5100.,20300.,path));
        float column=weight*medium*(1.-exp(-span*.000185));
        vec3 diffuse=vec3(.133,.226,.374);
        vec3 beam=mix(vec3(.76,.82,.89),vec3(1.,.59,.27),evening);
        vec3 source=mix(diffuse,beam*(.47+.88*forward),aperture);
        ${ridges?'surface=ridgeExposure(surface,ray,path,sunlit,lowSun,eddy);':''}
        vec3 color=surface*surface;
        float strengthAir=column*${air.night?'.008':'.27'};
        color=color*(1.-strengthAir)+source*source*strengthAir;

        `}
        ${driftLayer?'color=driftLayer(color,ray,path,forward,evening);':''}
        return sqrt(max(vec3(0.),color));
      }
`:''}
      // Reconstruct metres along the camera axis. Use the closer depth
      // difference on each axis so a twig does not become a long slope.
      float rangeAt(ivec2 p){
        float z=texelFetch(depth,p,0).r;
        return lens.x/((1.-z)+z*lens.y);
      }
      ${reflection?`
      // Intersect the mirrored sight line with the visible bank. The
      // scene behind the camera and the open sky retain their own return.
      vec4 bankTrace(vec3 water,vec3 direction,ivec2 sz,float eye){
        float before=0.,after=0.;
        vec2 uv=vec2(0.);
        float gap=0.,horizon=0.;
        for(int i=1;i<=13;i++){
          float k=float(i);
          float reach=eye*(.006*k+.008*k*k+.00055*k*k*k);
          vec3 hit=water+direction*reach;
          if(hit.z>=-1.)break;
          vec2 at=(hit.xy/(-hit.z)-centre)/lens.z+.5*vec2(sz);
          if(any(lessThan(at,vec2(1.)))||any(greaterThanEqual(at,vec2(sz-1))))break;
          float surface=rangeAt(ivec2(at));
          // The edge of a reflection spans a range of wave slopes.
          // A ridge that only grazes this ray covers less of the
          // footprint than a wall rising well above it.
          if(surface>.55*eye){
            float ridge=(-hit.z-surface)/max(-hit.z,1.);
            horizon=max(horizon,ridge*min(1.,reach/(.24*eye)));
            if(after==0.&&ridge>0.)after=reach;
          }
          if(after==0.)before=reach;
        }
        if(after==0.)return vec4(0.);
        for(int j=0;j<5;j++){
          float reach=.5*(before+after);
          vec3 hit=water+direction*reach;
          uv=(hit.xy/(-hit.z)-centre)/lens.z+.5*vec2(sz);
          float surface=rangeAt(ivec2(uv));
          gap=-hit.z-surface;
          if(gap>0.&&surface>.55*eye)after=reach;else before=reach;
        }
        vec2 border=min(uv,vec2(sz)-uv);
        float trust=smoothstep(2.,17.,min(border.x,border.y));
        trust*=1.-smoothstep(.044,.19,abs(gap)/eye);
        trust*=smoothstep(.010,.078,after/eye)*smoothstep(.0,.23,horizon);
        trust*=1.-smoothstep(980.,3380.,eye);
        vec3 sum=vec3(0.);
        float weight=0.;
        for(int i=0;i<4;i++){
          ivec2 delta=ivec2(i%2,i/2);
          ivec2 q=ivec2(floor(uv-.5))+delta;
          vec2 f=fract(uv-.5);
          vec2 area=mix(1.-f,f,vec2(delta));
          float d=rangeAt(q);
          float w=area.x*area.y*(1.-smoothstep(.04,.22,abs(d-eye+direction.z*after)/eye));
          sum+=texelFetch(image,q,0).rgb*w;weight+=w;
        }
        return vec4(sum/max(.01,weight),trust*smoothstep(.1,.8,weight));
      }
      vec3 waterReturn(vec3 color,vec3 lit,vec3 ray,float eye,ivec2 sz){
        vec3 facing=viewToWorld*ray;
        if(facing.y>-.038||eye>6200.)return lit;
        vec3 point=origin+facing*eye;${poolGLSL?`
        if(!onPool(point.xz))return lit;`:''}
        float datum=${river?'2.60+.0006*(point.x+920.)':world.waterLevel.toFixed(4)};
        float pixelWidth=eye*lens.z;
        float quant=-facing.y*eye*eye/(lens.x*16777216.);
        float residual=abs(point.y-datum)${world.region==='acadia'?'*(1.-seaMark)':''};
        float tolerance=${river?'2.15':world.region==='alaska'||world.region==='swiss'?'.38+.47*pixelWidth':'.45'};
        // quant is one step of the depth buffer, metres at these ranges. A
        // rasterizer may carry the water plane several steps off, in screen
        // blocks, and a tight match then drew the lake as a checkerboard.
        float wet=1.-smoothstep(tolerance+${river?'2':'8'}.*quant,2.1*tolerance+${river?'4':'14'}.*quant,residual);
        wet*=smoothstep(73.,206.,eye)*(1.-smoothstep(3000.,6200.,eye))*smoothstep(.038,.115,-facing.y);
        if(wet<=0.)return lit;
        // Sample the broad wave on the level surface. Quantized depths
        // would otherwise slide a ripple across the water during a turn.
        vec2 here=origin.xz+facing.xz*((datum-origin.y)/facing.y);
        // Stretch short wind ripples along a moving, irregular front.
        vec2 lane=vec2(dot(here,valleyWind),dot(here,vec2(-valleyWind.y,valleyWind.x)));
        vec2 field=lane*vec2(.00074,.0025)-vec2(.00092*valleyDrift,0.);
        vec2 weather=textureLod(valleyVapour,vec3(field,.216),.78).rg;
        float spread=max(.0,log2(.41*pixelWidth));
        vec2 drift=lane-vec2(.30*valleyDrift,0.);
        vec2 chop=textureLod(valleyVapour,vec3(drift*vec2(.0021,.0063)+weather*.15,.75),.74+spread).rg-.5;
        vec2 facet=textureLod(valleyVapour,vec3(drift*vec2(.015,.004)+chop*.21,.39),.44+spread).rg-.5;
        vec2 wavefront=vec2(lane.x+.24*lane.y,lane.y-.27*lane.x)+52.*weather+7.*chop;
        vec3 phase=vec3(.071*wavefront.x,.137*wavefront.x+.094*wavefront.y,.069*lane.x+.208*lane.y);
        vec3 swell=sin(phase-valleyDrift*vec3(.082,.147,.18));
        float sea=smoothstep(.23,.79,.61*weather.x+.39*weather.y);
        float ripple=1.-smoothstep(1.9,9.,pixelWidth);
        float rough=.17+.72*sea+.11*swell.z*ripple;
        vec2 tilt=vec2(.011*swell.x+.007*swell.y,.008*swell.z-.005*swell.y)*(.43+.57*ripple);
        tilt+=mix(.017,.047,sea)*(facet+.54*chop)*ripple;
        vec2 slope=valleyWind*tilt.x+vec2(-valleyWind.y,valleyWind.x)*tilt.y;
        vec3 wave=transpose(viewToWorld)*normalize(vec3(slope.x,1.,slope.y));
        vec3 reflected=reflect(normalize(ray),wave);
        vec4 wall=vec4(0.);
        if(eye<3380.)wall=bankTrace(ray*eye,reflected,sz,eye);
        float rim=1.-clamp(-facing.y/length(ray),0.,1.);
        vec3 bed=color*vec3(.66,.81,.89);
        float clear=smoothstep(.12,.67,rim);
        vec3 vault=vec3(.19,.32,.44);
        ${skyReturn&&street?`
        vec3 skyRay=viewToWorld*reflected;
        vec2 dome=vec2(.5+atan(skyRay.z,skyRay.x+.00001)*.15915494,
                       .5+asin(clamp(skyRay.y,-.999,.999))*.31830989);
        vec3 cloud=textureLod(streetSky,dome,4.7).rgb;
        vault=mix(vault,sqrt(max(vec3(.001),cloud)),.69);`:''}
        float beam=clamp(dot(sunward,reflected),0.,1.);
        vec3 sky=vault*(.43+.44*clear+.13*sea)+vec3(1.,.76,.43)*pow(beam,39.)*.23;
        vec3 mirror=wall.rgb*vec3(.91,.96,.99);
        ${river?`
        // Sandstone returns warm light even into the deep channel.
        mirror*=vec3(1.51,1.22,1.07);
        sky=vec3(.077,.18,.207)*(.61+.41*sea);
        bed=color*vec3(.54,.88,.91);`:''}
        vec3 bounce=mix(sky,mirror,wall.a*(.96-.19*rough));
        // The rough patches see a wider band of sky. Preserve direct
        // glints from the underlying water and the shadow of the shore.
        float fresnel=.087+.59*rim*rim;
        float front=clamp(.40*chop.x+.28*chop.y+.51*facet.x,-.37,.37);
        fresnel*=1.+ripple*front;
        vec3 returned=sqrt(mix(bed*bed,bounce*bounce,fresnel));
        returned*=1.+.085*ripple*(.45*swell.x+.36*swell.y+.31*swell.z)+.24*(sea-.5)+ripple*(.26*chop.y+.18*facet.y);
        float retain=.30+.27*smoothstep(2000.,5300.,eye);
        float glint=smoothstep(.49,.84,max(color.r,max(color.g,color.b)));
        vec3 daylight=mix(returned,lit,mix(retain,.89,glint));
        return mix(lit,daylight,wet);
      }
`:''}
      // Reproject the surface in metres into the previous camera. Use
      // only the four original samples under the footprint. The resolved
      // lighting and the filter output never feed back into this pass.
      vec3 alignFoliage(vec3 current,ivec2 p,ivec2 sz,float eye,vec3 lo,vec3 hi,float amount){
        vec2 ray=(gl_FragCoord.xy-.5*vec2(sz))*lens.z+centre;
        vec4 previous=priorClip*vec4(vec3(ray,-1.)*eye,1.);
        if(previous.w<55.)return current;
        vec2 xy=(previous.xy/previous.w*.5+.5)*vec2(sz)-.5;
        if(any(lessThan(xy,vec2(0.)))||any(greaterThanEqual(xy,vec2(sz-1))))return current;
        vec2 f=fract(xy);
        float phase=max(f.x*(1.-f.x),f.y*(1.-f.y));
        if(phase<.001)return current;
        float motion=length(xy-vec2(p));
        float trust=smoothstep(.001,.128,phase)*(1.-smoothstep(.16,.34,motion/float(sz.y)));
        if(trust<=0.)return current;
        vec4 total=vec4(0.);
        for(int i=0;i<4;i++){
          ivec2 stepPx=ivec2(i%2,i/2);
          ivec2 q=ivec2(floor(xy))+stepPx;
          float z=texelFetch(lastDepth,q,0).r;
          float scale=previous.w*((1.-z)+z*lens.y)/lens.x;
          float match=1.-smoothstep(.013,.047,abs(1.-scale));
          vec2 w=mix(1.-f,f,vec2(stepPx));
          total+=vec4(texelFetch(lastImage,q,0).rgb,1.)*(match*w.x*w.y);
        }
        vec3 old=total.rgb/max(.001,total.a);
        vec3 sampleColor=clamp(old,lo,hi);
        float error=length(old-sampleColor);
        float confidence=trust*(1.-smoothstep(.04,.18,error))*smoothstep(.22,.94,total.a);
        return mix(current,sampleColor,.52*amount*confidence);
      }
${world.region!=='acadia'?`
      // A continuous face: reciprocal depth is affine across a plane, so a
      // crown or a grass blade fails. Upright green is foliage and water
      // keeps its own path.
      float ownFace(ivec2 p,ivec2 sz,float eye,vec3 c){
        if(eye<6.||eye>4000.)return 0.;
        float l=rangeAt(clamp(p-ivec2(2,0),ivec2(0),sz-1)),r=rangeAt(clamp(p+ivec2(2,0),ivec2(0),sz-1));
        float d=rangeAt(clamp(p-ivec2(0,2),ivec2(0),sz-1)),u=rangeAt(clamp(p+ivec2(0,2),ivec2(0),sz-1));
        // Far off, a crease of the terrain mesh bends as much as a leaf does nearby.
        float slack=1.+max(0.,eye-150.)/150.;
        // Beside a depth jump, judge the surface from the side it continues on.
        // Otherwise every stone and tree wears a thin line of different light.
        float l2=rangeAt(clamp(p-ivec2(4,0),ivec2(0),sz-1)),r2=rangeAt(clamp(p+ivec2(4,0),ivec2(0),sz-1));
        float d2=rangeAt(clamp(p-ivec2(0,4),ivec2(0),sz-1)),u2=rangeAt(clamp(p+ivec2(0,4),ivec2(0),sz-1));
        float bendX=min(abs(eye/l+eye/r-2.),min(abs(1.-2.*eye/l+eye/l2),abs(1.-2.*eye/r+eye/r2)));
        float bendY=min(abs(eye/d+eye/u-2.),min(abs(1.-2.*eye/d+eye/d2),abs(1.-2.*eye/u+eye/u2)));
        float flatness=1.-smoothstep(.006*slack,.03*slack,max(bendX,bendY));
        if(flatness<=0.)return 0.;
        vec3 ray=vec3((gl_FragCoord.xy-.5*vec2(sz))*lens.z+centre,-1.);
        vec3 across=ray*(r-l)+vec3(2.*lens.z*(r+l),0.,0.),along=ray*(u-d)+vec3(0.,2.*lens.z*(u+d),0.);
        float up=abs(dot(normalize(cross(across,along)),zenith));
        float green=smoothstep(0.,.14,(c.g-c.r)/max(.03,c.g))*step(c.b,1.08*c.g);
        float own=flatness*(1.-green*(1.-smoothstep(.45,.7,up))*(1.-smoothstep(300.,900.,eye)))*smoothstep(6.,14.,eye)*(1.-smoothstep(1500.,4000.,eye));
        ${air&&Number.isFinite(world.waterLevel)?`
        vec3 point=origin+viewToWorld*ray*eye;
        ${poolGLSL?'if(onPool(point.xz))':''}own*=smoothstep(.4,1.6,abs(point.y-(${world.region==='canyon'?'2.60+.0006*(point.x+920.)':world.waterLevel.toFixed(4)})));`:''}
        return own;
      }`:''}
      vec3 deltaAt(ivec2 p,ivec2 stepPx,vec3 ray,float eye){
        float d=rangeAt(p+stepPx);
        return ray*(d-eye)+vec3(vec2(stepPx)*d*lens.z,0.);
      }
      vec3 tangent(vec3 a,vec3 b){
        return abs(a.z)<abs(b.z)?a:-b;
      }
      float horizon(vec3 offset,vec3 n,float radius){
        float r2=dot(offset,offset);
        float angle=dot(n,offset)*inversesqrt(max(1e-9,r2));
        return max(0.,angle-.082)*max(0.,1.-r2/(radius*radius));
      }
      // Trace the solar direction in the already resolved eye depth. Distant
      // relief has its own map. This covers the few metres below its texel
      // scale, including roof overhangs, the lips of rocks and small trees.
      float beamCover(ivec2 p,ivec2 sz,vec3 ray,float eye,float facing){
        vec2 solar=sunward.xy+sunward.z*ray.xy;
        float scale=length(solar);
        if(scale<.10||facing<.035)return 0.;
        float reach=min(10.,eye*.115);
        float footprint=eye*lens.z;
        float span=min(30.*lens.w,reach*scale/footprint);
        if(span<2.)return 0.;
        vec2 direction=solar/scale;
        float opacity=0.;
        for(int i=1;i<=6;i++){
          float t=float(i)/6.;
          vec2 offset=direction*span*(.5*t+.5*t*t);
          ivec2 q=p+ivec2(round(offset));
          if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,sz)))break;
          // Perspective foreshortening is signed. Near-facing sunlight
          // approaches the eye as it advances along the ray.
          float along=dot(vec2(q-p),direction)*lens.z/scale;
          float range=eye/(1.+sunward.z*along);
          float gap=range-rangeAt(q);
          // A foreground wing, with the ground many metres behind it,
          // must not paint a second, screen-aligned shadow over the ground.
          float width=footprint*(.74+t*.82)+.008;
          float thickness=reach*(.46+.96*t);
          float hit=smoothstep(width,width*2.2,gap)*(1.-smoothstep(thickness,2.*thickness,gap));
          opacity+=hit*(1.-.65*t*t);
        }
        return (1.-exp(-1.18*opacity))*smoothstep(.1,.32,scale)*smoothstep(.035,.24,facing)
          *smoothstep(2.,9.,span);
      }
      // Reciprocal depth is affine across a plane. Opposite samples
      // separate slope from curvature, even on a pitched or banked view.
      vec4 reliefRing(ivec2 p,ivec2 sz,float eye,float radius,out float scatter){
        vec2 mismatch=vec2(0.);
        scatter=0.;
        vec4 fit=vec4(0.);
        vec2 axis=vec2(1.,0.);
        for(int i=0;i<4;++i){
          ivec2 offsetPx=ivec2(round(axis*radius*lens.w));
          axis=vec2(axis.x-axis.y,axis.x+axis.y)*.70710678;
          // Use the available half of a pair at the edge of the view.
          // The reciprocal-depth slope of a plane is the same in both
          // directions. Transfer that slope, never an off-screen colour.
          ivec2 front=p+offsetPx,back=p-offsetPx;
          ivec2 a=min(front,sz-1-front),b=min(back,sz-1-back);
          vec2 clearance=vec2(min(a.x,a.y),min(b.x,b.y));
          float span=length(vec2(offsetPx));
          vec2 seen=smoothstep(vec2(-.5),vec2(max(1.,span*.84)),clearance);
          // A tangent sample can remain on the same row right up to the
          // edge. Only the offsets that leave the frame need a fade.
          if(offsetPx.y==0)seen=smoothstep(vec2(-.5),vec2(span),vec2(a.x,b.x));
          if(offsetPx.x==0)seen=smoothstep(vec2(-.5),vec2(span),vec2(a.y,b.y));
          vec2 depths=vec2(rangeAt(clamp(front,ivec2(0),sz-1)),rangeAt(clamp(back,ivec2(0),sz-1)));
          vec2 error=abs(depths-eye)/eye;
          float w=(1.-smoothstep(.07,.24,max(error.x*seen.x,error.y*seen.y)))*max(seen.x,seen.y);
          vec2 slope=(1.-eye/depths)/(lens.z*span);
          slope=mix(-slope.yx,slope,seen);
          vec2 arc=slope*inversesqrt(1.+slope*slope);
          // A sloping plane has equal and opposite changes in
          // reciprocal depth. Across a gap between crowns just one
          // sample can be many metres behind the visible surface.
          float bend=.5*(arc.x+arc.y);
          scatter+=w*abs(bend);
          float grade=slope.x-slope.y;
          grade*=inversesqrt(1.+grade*grade*.027);
          // Each of the two perpendicular pairs estimates the
          // gradient independently. Subtract the diagonal estimate
          // from the axial one to find slopes that do not agree.
          vec2 derivative=vec2(offsetPx)/span*grade;
          mismatch+=(i%2==0?w:-w)*derivative;
          fit+=w*vec4(derivative,bend,1.);
        }
        scatter=(scatter+.60*length(mismatch))/max(1.,fit.w);
        return vec4(fit.xyz/max(1.,fit.w),smoothstep(1.,3.75,fit.w));
      }
      float landLight(ivec2 p,ivec2 sz,float eye,float level){
        if(eye<=16.||eye>=9800.)return 0.;
        // As the depth step approaches the sample spacing, favour
        // the wider baseline. Keep radii fixed through camera motion.
        float innerSpread,outerSpread;
        vec4 innerFit=reliefRing(p,sz,eye,5.,innerSpread);
        vec4 outerFit=reliefRing(p,sz,eye,14.,outerSpread);
        vec3 ray=vec3((gl_FragCoord.xy-.5*vec2(sz))*lens.z+centre,-1.);
        vec3 a=normalize(vec3(innerFit.xy,1.+dot(innerFit.xy,ray.xy)));
        vec3 b=normalize(vec3(outerFit.xy,1.+dot(outerFit.xy,ray.xy)));
        float faces=dot(mix(a,b,.64),sunward)-dot(zenith,sunward);
        // A canopy or an isolated branch can have opposite normals
        // at different scales. Avoid painting a strong rim on each leaf.
        float precisionRatio=eye/(lens.x*16777216.*lens.z*lens.w);
        float agreement=smoothstep(.23,.99,dot(a,b));
        float reliability=1.-.68*smoothstep(.12,1.06,precisionRatio);
        // Give the larger plane priority when the small samples
        // straddle several layers of foliage. Keep the measured
        // colour and much less of the uncertain directional light.
        // A coherent crest bends in the same direction at both
        // scales. Preserve its relief even if the bend is large.
        // Quantized depth can alternate around a flat plane. As the
        // depth steps grow, suppress curvature within one sample of it.
        float floorAngle=min(.038,.18*precisionRatio);
        innerFit.z*=smoothstep(0.,floorAngle,abs(innerFit.z));
        outerFit.z*=smoothstep(0.,.38*floorAngle,abs(outerFit.z));
        float bow=abs(.57*innerFit.z+.43*outerFit.z);
        float broken=smoothstep(.04,.54,innerSpread*.57+outerSpread*.43-.68*bow);
        float stable=agreement*innerFit.w*outerFit.w*(1.-.93*broken);
        float curve=mix(outerFit.z*outerFit.w,innerFit.z*innerFit.w,.45*reliability);
        float rangeMix=smoothstep(16.,49.,eye)*(1.-smoothstep(4000.,9800.,eye));
        float rough=smoothstep(.14,.67,abs(curve));
        float shape=1.28*curve*(1.-.63*rough)*(.54+.46*agreement)*(1.-.72*broken);
        float light=1.04*faces*stable*(1.-.76*rough)+shape;
        // When two directions agree on a recess but do not form a
        // single plane, use diffuse occlusion rather than a facet normal.
        float vault=min(innerFit.z,outerFit.z);
        float cavity=max(0.,-max(innerFit.z,outerFit.z));
        float block=smoothstep(.015,.46,cavity)*smoothstep(.01,.62,-vault);
        float contact=block*min(innerFit.w,outerFit.w);
        light-=contact*.41;
        // Close faces already receive direct light and contact shadow.
        // Let the larger plane catch diffuse sky between those shadows.
        float wall=1.-max(0.,dot(b,zenith));
        float fill=wall*(.49+.21*dot(a,zenith))*stable;
        // Avoid washing out the difference between direct sunlight
        // and cloud cover on bright walls.
        float shade=1.-smoothstep(.16,.32,level);
        float nearLight=shade*(.62*max(faces,0.)*stable+fill)+1.15*shape;
        return rangeMix*reliability*clamp(mix(nearLight,light,smoothstep(56.,168.,eye)),-1.17,.64);
      }
      // Combine the wide light field with a much narrower meter at the
      // surface. Do not amplify a lone bright leaf or dark gap between
      // roof tiles. Reject sky and foreground at changes in depth.
      vec3 surfaceResponse(vec3 color,ivec2 p,ivec2 sz,float eye,vec3 raw){
        float strength=smoothstep(6.,18.,eye)*(1.-smoothstep(3500.,10500.,eye));
        if(strength<=0.)return color;
        const vec3 filmY=vec3(.23,.67,.10);
        float centreLight=dot(raw,filmY);
        float sum=centreLight*2.,weight=2.,nearby=centreLight*2.,nearWeight=2.;
        vec2 axis=vec2(.94,.342);
        for(int i=0;i<4;++i){
          ivec2 at=clamp(p+ivec2(round(axis*lens.w*8.)),ivec2(0),sz-1);
          ivec2 closeAt=clamp(p+ivec2(round(axis*lens.w*1.8)),ivec2(0),sz-1);
          axis=vec2(-axis.y,axis.x);
          float share=1.-smoothstep(.09,.42,abs(eye-rangeAt(at))/eye);
          float value=dot(texelFetch(image,at,0).rgb,filmY);
          sum+=value*share;weight+=share;
          float sampleLight=dot(texelFetch(image,closeAt,0).rgb,filmY);
          float similar=1.-smoothstep(.055,.27,abs(sampleLight-centreLight));
          nearby+=sampleLight*similar;nearWeight+=similar;
        }
        float mean=sum/weight;
        float closeMean=nearby/nearWeight;
        float level=dot(color,filmY);
        float residual=centreLight-closeMean;
        float base=clamp((closeMean-mean)/(.16+mean),-.36,.36);
        float peak=max(color.r,max(color.g,color.b));
        // Meter in lit colour space. Metering an unlit mean after the
        // cloud break has compressed the highlights can invert bright
        // colours on the same face. Preserve the narrow-band contrast.
        float meter=max(.0,mean+(level-centreLight));
        float shade=1.-smoothstep(.14,.57,meter);
        float sunHeight=dot(sunward,zenith);
        float late=1.-smoothstep(.12,.56,sunHeight);
        float dark=smoothstep(.036,.14,level);
        // Keep the original light of lamps and their reflection on water.
        ${world.region==='acadia'?`
        strength*=.79*(1.-smoothstep(.018,.108,raw.r-raw.b));
        vec3 ambient=vec3(1.09,1.055,1.01);
        float stops=.04+.18*shade+.12*base;
        `:`
        vec3 ambient=mix(vec3(.993,1.,1.023),vec3(1.03,1.,1.014),late);
        float stops=.23*shade+.12-.16*smoothstep(.34,.89,meter)+.31*base;
        `}
        float detail=(1.-smoothstep(360.,1400.,eye));
        vec3 result=max(vec3(0.),color-vec3(.058*residual*detail));
        float terrainEV=ownLit>.999?0.:(1.-ownLit)*landLight(p,sz,eye,level);
        ${air&&!air.night&&Number.isFinite(world.waterLevel)?`
        // A shaded surface on a high bank sees the open sky across the
        // water. Return some of that light to the dark rock and trunks.
        // Estimate reflectance over a group of leaves rather than boosting
        // the individual bright tips. Leave the lake reflection intact.
        float bankRange=smoothstep(28.,70.,eye)*(1.-smoothstep(250.,635.,eye));
        float bankShade=smoothstep(.007,.109,mean)/ (1.+9.*mean*mean);
        vec3 lineOfSight=vec3((gl_FragCoord.xy-.5*vec2(sz))*lens.z+centre,-1.);
        float height=origin.y+(viewToWorld*lineOfSight).y*eye-(${world.waterLevel.toFixed(4)});
        bankRange*=smoothstep(3.,24.,height);
        float ambientReturn=bankRange*bankShade;
        vec3 rockTint=mix(vec3(1.08,1.,.94),vec3(1.26,1.12,.96),late);
        vec3 indirect=mix(color,vec3(level),.32)*rockTint;
        result+=indirect*ambientReturn*(.59+.25*smoothstep(-.5,.37,terrainEV));
        `:''}
        // Recover local colour contrast at the scale of groups of
        // leaves without sharpening isolated points.
        float distanceMix=smoothstep(48.,180.,eye)*(1.-smoothstep(2600.,6700.,eye));
        // Move a little of the pixel-by-pixel contrast into the
        // envelope of the leaf cluster. Preserve the smooth sky gradients.
        float envelope=smoothstep(.055,.47,meter);
        float highLimit=1.-smoothstep(.55,.85,meter);
        stops+=distanceMix*(.26*base+.18*(envelope-.71)*highLimit);
        // Lift the skylight fraction in shade and retain a hint of
        // warm direct light on faces turned towards a low sun.
        vec3 tint=mix(vec3(1.04,1.,.83),vec3(1.07,1.,.92),step(0.,terrainEV));
        result*=mix(vec3(1.),ambient,shade)*exp2((vec3(stops)+terrainEV*tint)*dark);
        float spread=peak-min(color.r,min(color.g,color.b));
        result=mix(result,vec3(dot(result,filmY)),.18*smoothstep(.11,.49,spread));
        ${world.region==='acadia'?`
        // Blue moonlight already occupies a narrow luminance range.
        vec3 hot=max(vec3(0.),result-.79);
        result-=hot*hot/(hot+.38);
        `:`
        // Separate a glint on a wave or pane from broad reflected light
        // on a cliff. Compress the luminance once for all three channels
        // so a warm sunlit slope keeps its colour and surface markings.
        float glint=smoothstep(.70,.99,level)*smoothstep(.04,.26,centreLight-mean);
        float light=dot(result,filmY);
        float excess=max(0.,light-.48-.26*ownLit);
        float shoulder=excess*excess/(excess+.56);
        result*=1.-(1.-glint)*shoulder/max(.48,light);
        vec3 hot=max(vec3(0.),result-.83);
        result-=hot*hot/(hot+.24);
        `}
        return mix(color,result,strength);
      }
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy),sz=textureSize(depth,0);
        vec4 pixel=texelFetch(image,p,0);
        float eye=rangeAt(p);
        ${world.region!=='acadia'?'ownLit=ownFace(p,sz,eye,pixel.rgb);':''}
        // A distant needle or bright gap can occupy a single sample in a
        // resolved crown. Only soften isolated extrema along the axis on
        // which both neighbours agree. Leave continuous edges and the
        // near silhouette of the eagle alone.
        if(eye>55.&&eye<7800.&&all(greaterThan(p,ivec2(0)))&&all(lessThan(p,sz-1))){
          vec3 a=texelFetch(image,p+ivec2(-1,0),0).rgb;
          vec3 b=texelFetch(image,p+ivec2(1,0),0).rgb;
          vec3 c=texelFetch(image,p+ivec2(0,-1),0).rgb;
          vec3 d=texelFetch(image,p+ivec2(0,1),0).rgb;
          vec3 lum=vec3(.23,.68,.09);
          vec3 centreSample=pixel.rgb;
          vec2 x=vec2(dot(pixel.rgb-a,lum),dot(pixel.rgb-b,lum));
          vec2 y=vec2(dot(pixel.rgb-c,lum),dot(pixel.rgb-d,lum));
          vec2 error=vec2(min(abs(x.x),abs(x.y)),min(abs(y.x),abs(y.y)));
          error*=step(vec2(0.),vec2(x.x*x.y,y.x*y.y));
          vec2 weight=smoothstep(vec2(.021),vec2(.112),error);
          float isolated=max(weight.x,weight.y);
          vec3 across=(weight.x*(a+b)+weight.y*(c+d))*.5/max(.001,weight.x+weight.y);
          float amount=smoothstep(55.,164.,eye)*(1.-smoothstep(5100.,7800.,eye))*(1.-ownLit);
          // At a crossing of small edges, a single sample can
          // alternate between the sunlit leaf and the shaded floor.
          // Use both axes only when both vary across the pixel.
          float crossing=min(weight.x,weight.y);
          float acrossEdges=min(abs(x.x-x.y),abs(y.x-y.y));
          float fine=smoothstep(.028,.17,acrossEdges);
          vec3 footprint=(a+b+c+d)*.25;
          pixel.rgb=mix(pixel.rgb,footprint,.31*fine*amount*(1.-crossing));
          pixel.rgb=mix(pixel.rgb,across,(.39+.27*crossing)*amount*isolated);
          if(hasPrevious&&ownLit<.5){
            vec3 low=min(min(a,b),min(c,d));
            vec3 high=max(max(a,b),max(c,d));
            pixel.rgb=alignFoliage(pixel.rgb,p,sz,eye,min(low,centreSample),max(high,centreSample),amount);
          }
        }
        gl_FragColor=pixel;
        ${air?`
        if(eye>12.&&eye<30000.){
          vec3 columnRay=vec3((gl_FragCoord.xy-.5*vec2(sz))*lens.z+centre,-1.);
          gl_FragColor.rgb=valleyWindow(pixel.rgb,columnRay,eye);
          ${// The glacial lakes mirror the scene themselves; a second screen pass mottles them.
          reflection&&!['swiss','alaska'].includes(world.region)?'gl_FragColor.rgb=waterReturn(pixel.rgb,gl_FragColor.rgb,columnRay,eye,sz);':''}
        }`:''}
        gl_FragColor.rgb=surfaceResponse(gl_FragColor.rgb,p,sz,eye,pixel.rgb);
        if(eye>640.||eye<.45)return;
        vec2 screen=gl_FragCoord.xy-.5*vec2(sz);
        vec3 ray=vec3(screen*lens.z+centre,-1.);
        // Continue the tangent across the last pixel using the
        // inward depth difference. A border without contact lighting
        // is visible as a bright frame over a shaded cliff.
        vec3 left=deltaAt(p,ivec2(p.x==0?1:-1,0),ray,eye);
        vec3 right=deltaAt(p,ivec2(p.x==sz.x-1?-1:1,0),ray,eye);
        vec3 up=deltaAt(p,ivec2(0,p.y==sz.y-1?-1:1),ray,eye);
        vec3 down=deltaAt(p,ivec2(0,p.y==0?1:-1),ray,eye);
        if(p.x==0)left=-left;
        if(p.x==sz.x-1)right=-right;
        if(p.y==0)down=-down;
        if(p.y==sz.y-1)up=-up;
        vec3 dx=tangent(right,left),dy=tangent(up,down);
        float width=eye*lens.z;
        float stable=1.-smoothstep(2.5,9.,max(abs(dx.z),abs(dy.z))/width);
        vec3 n=normalize(cross(dx,dy));
        ${street?`
        vec4 exterior=vec4(0.);
        if(eye<290.){
          vec3 streetPoint=origin+viewToWorld*ray*eye;
          vec3 plane=viewToWorld*n;
          float discontinuity=max(abs(right.z+left.z),abs(up.z+down.z))/width;
          float reliability=stable*(1.-smoothstep(.39,3.7,discontinuity));
          gl_FragColor.rgb=streetReturn(gl_FragColor.rgb,streetPoint,eye,plane,reliability,(viewToWorld*dx).xz,(viewToWorld*dy).xz,exterior);
          ownLit*=1.-exterior.x;
        }`:''}
        // A single resolved MSAA depth can belong to a narrow needle or
        // rail. At a silhouette, or where no single face gives a normal, hold
        // back a gain only: a weaker shade than the neighbour's drew a bright
        // rim round every crown. The bird and night Acadia keep the old weight.
        // Only at a jump in depth. Water or level ground seen edge on has none
        // (reciprocal depth runs straight across a plane), though its normal reads
        // as unsure: without this a ruled line crossed every lake.
        vec2 rimBend=abs(vec2(eye/(eye-left.z)+eye/(eye-right.z),eye/(eye-down.z)+eye/(eye-up.z))-2.);
        float rimSlack=1.+max(0.,eye-150.)/150.;
        float rimBeyond=${world.region==='acadia'?'0.':'smoothstep(8.,14.,eye)'}*smoothstep(.006*rimSlack,.024*rimSlack,max(rimBend.x,rimBend.y));
        if(stable<.001&&rimBeyond<=0.)return;
        float edge=max(abs(right.z+left.z),abs(up.z+down.z))/width;
        float rimGain=stable*(1.-.69*smoothstep(.55,5.,edge));
        // Within a few degrees of the sun a bright edge is true backlight.
        float rimSun=smoothstep(.95,.99,dot(ray,sunward)*inversesqrt(dot(ray,ray)));
        float rimLoss=mix(rimGain,1.,rimBeyond*(1.-rimSun));
        n=normalize(mix(n,vec3(0.,0.,1.),(1.-stable)*rimBeyond));

        // The local horizon contributes only through this product. Preserve
        // the independent wall return, even in a fully exposed highlight.
        float light=dot(pixel.rgb,vec3(.22,.68,.10));
        float visible=(1.-smoothstep(8800000.,11200000.,float(sz.x*sz.y)))*(1.-smoothstep(215.,640.,eye))*smoothstep(.8,4.,eye);
        float exposure=smoothstep(.02,.24,light)*(1.-smoothstep(.54,.93,light));
        float nearScene=smoothstep(3.,9.,eye)*(1.-smoothstep(86.,207.,eye));
        exposure=mix(exposure,smoothstep(.018,.146,light)*(1.-smoothstep(.74,.97,light)),nearScene);
        if((visible==0.||exposure==0.)${street?'&&exterior.x<=.001':''})return;

        // Fixed concentric directions avoid per-frame jitter and a
        // screen-space noise pattern on feathers and foliage.
        float radius=clamp(eye*.23,.48,13.);
        float occlusion=0.;
        // The visible horizon closes in different directions under a
        // lintel and above a roof. Accumulate daylight and reflected
        // light separately, using the same depth reads as the contact pass.
        float vault=0.;
        float footing=0.;
        float sunCover=0.;
        vec3 bounce=vec3(0.);
        vec3 returned=vec3(0.);
        ${skyGradient?'vec3 blockedSky=vec3(0.);':''}
        for(int i=0;i<8;i++){
          float a=float(i)*.7853981634;
          vec2 axis=vec2(cos(a),sin(a));
          float peak=0.;
          ivec2 hit=p;
          vec3 blocker=vec3(0.);
          for(int j=0;j<4;j++){
            // Without a normal the far samples add nothing worth their cost.
            if(j>1&&stable<.001)break;
            float stride=exp2(float(j)*1.38)*1.53*lens.w;
            ivec2 stepPx=ivec2(round(axis*stride));
            ivec2 at=clamp(p+stepPx,ivec2(0),sz-1);
            vec3 local=deltaAt(p,at-p,ray,eye);
            float angle=horizon(local,n,radius);
            if(angle>peak){peak=angle;hit=at;blocker=local;}
          }
          if(peak==0.)continue;
          occlusion+=peak;
          // Gather the neighbour subtending the largest angle in each
          // sector. Approximate linear intensity before exchanging diffuse light.
          vec3 reflected=texelFetch(image,hit,0).rgb;
          returned+=peak*reflected*reflected*.125;
          vec3 direction=blocker*inversesqrt(max(.00001,dot(blocker,blocker)));
          float slope=dot(direction,zenith);
          sunCover+=peak*smoothstep(.42,.98,dot(direction,sunward))*.25;
          float sky=smoothstep(-.32,.77,slope);
          vault+=peak*sky*.125;
          ${skyGradient?'blockedSky+=direction*peak*sky*.125;':''}
          footing+=peak*(1.-sky)*.125;
          bounce+=reflected*reflected*peak*(1.-sky)*.125;
        }
        float cover=occlusion*.125;
        // Sun-facing facets keep a warm edge, while surfaces facing away
        // from the sun receive the blue sky and reflected light below.
        ${world.region!=='acadia'?`
        // Depth gives one normal per terrain triangle, and the low sun turns
        // that into flat panels on open ground. Near ground is lit as level;
        // its own material shapes it. Cliffs and walls keep their facets. The
        // limit lies below the steepest open bank (up 0.64): a bank which
        // straddles it shows as a straight-edged panel.
        n=normalize(mix(n,zenith,smoothstep(.42,.60,dot(n,zenith))*smoothstep(7.,12.,eye)*(1.-smoothstep(420.,640.,eye))));`:''}
        float facing=dot(n,sunward);
        float top=dot(n,zenith);
        float openSky=smoothstep(-.53,.84,top);
        // An open, sunlit wall sees the full warm beam. In a recess
        // the upper hemisphere supplies diffuse light and the lower one
        // is coloured by the nearby ground, roofs and neighbouring walls.
        float elevation=clamp(dot(sunward,zenith),0.,1.);
        float late=1.-smoothstep(.11,.53,elevation);
        float access=clamp(1.-1.75*cover,0.,1.);
        float daylight=smoothstep(-.08,.81,facing)*access;
        vec3 shade=mix(vec3(.58,.61,.68),vec3(.79,.87,.97),openSky)*(.68+.32*access);
        vec3 sunlight=mix(vec3(1.136,1.112,1.087),vec3(1.189,1.114,1.04),late);
        vec3 transfer=mix(shade,sunlight,daylight);
        transfer+=returned*vec3(1.22,1.08,.92);
        ${world.region==='acadia'?`
        // Northern skylight reaches open roofs between the lamps.
        float amber=smoothstep(.014,.112,pixel.r-pixel.b);
        vec3 diffuseSky=mix(vec3(.76,.81,.89),vec3(1.035,1.17,1.24),openSky*access);
        // The eagle close to the lens takes no teal from this lift.
        diffuseSky=mix(vec3(dot(diffuseSky,vec3(.23,.67,.10)))*vec3(.98,1.,1.04),diffuseSky,smoothstep(4.,6.,eye));
        transfer=mix(diffuseSky,vec3(.86+.17*access),amber);
        transfer+=returned*vec3(1.12,.85,.69);`:''}
        vec3 rgb=gl_FragColor.rgb;
        // Vertical planes see the sky over the street and light from
        // paving below. Preserve the colour of the wall in open shade.
        float upright=1.-smoothstep(.22,.84,abs(top));
        float skyLight=1.-smoothstep(.02,.43,vault);
        float daylightAtWall=upright*skyLight*(1.-smoothstep(.20,.75,light));
        float ambient=clamp(1.-2.46*vault-1.68*footing,.0,1.);
        vec3 localLight=transfer*mix(vec3(.53,.59,.68),vec3(1.),ambient);
        localLight+=daylightAtWall*vec3(.29,.32,.35)+bounce*vec3(2.3,1.84,1.37);
        // A blocker above the face towards the sun screens more of the
        // direct beam than one at its foot. Keep the fill on the dark side.
        float shadeSun=smoothstep(.041,.31,sunCover)*smoothstep(.06,.56,facing)*smoothstep(.01,.12,elevation);
        localLight*=mix(vec3(1.),${world.region==='acadia'?'vec3(.52,.62,.81)':'vec3(.61,.64,.69)'},shadeSun*(1.-ownLit));
        transfer=mix(transfer,localLight,nearScene);
        ${world.region!=='acadia'?`
        float beam=eye>9.&&ownLit<.999&&stable>.001?(1.-ownLit)*beamCover(p,sz,ray,eye,facing):0.;
        float incident=smoothstep(.02,.40,facing)*smoothstep(.015,.12,elevation);
        // Resolve direct light separately from the upper and lower sky.
        // The underside of a cornice sees reflected ground light. A roof
        // can see the full dome even while a neighbour blocks the sun.
        float halfSky=.5+.5*top;
        vec3 skylight=mix(vec3(.56,.595,.65),vec3(.82,.90,1.03),halfSky);
        vec3 beamColour=mix(vec3(1.,.94,.79),vec3(1.,.72,.38),late);
        vec3 daylightGain=skylight+beamColour*((.52+.21*max(0.,facing))*incident*(1.-beam));
        daylightGain*=mix(vec3(1.),vec3(.62,.68,.76),smoothstep(.01,.28,vault));
        daylightGain+=returned*vec3(1.4,1.19,.99)+bounce*.82;
        float fine=smoothstep(9.,22.,eye)*(1.-smoothstep(240.,640.,eye));
        vec3 relit=mix(transfer,daylightGain,fine*.72*ambient);
        relit*=1.-fine*beam*vec3(.23,.14,.05);
        transfer=mix(vec3(1.),relit,.74);`:`
        // Moonward granite faces catch blue skylight. Use resolved
        // silhouettes for cast shadows and leave the warm lamps alone.
        float facingMoon=smoothstep(-.04,.66,facing);
        float blocked=beamCover(p,sz,ray,eye,facing);
        float coolRock=(1.-amber)*(1.-smoothstep(.047,.135,pixel.b-pixel.g));
        float exposureMoon=facingMoon*(1.-blocked)*access;
        vec3 moonBounce=vec3(.56,.68,.81)*(.68+.49*openSky);
        moonBounce+=vec3(.86,1.04,1.16)*exposureMoon+returned*vec3(1.2,1.53,1.64);
        transfer=mix(transfer,moonBounce,coolRock*smoothstep(4.,14.,eye)*.34);` }
        ${skyGradient?`
        // Integrate the sky over the opening left by the measured
        // horizons. A wall screening the east side redirects the diffuse
        // response of the paving toward the western half of the sky.
        vec3 normalWorld=viewToWorld*n;
        vec3 freeSky=normalWorld+vec3(0.,.43,0.)-viewToWorld*blockedSky*2.7;
        vec3 bent=freeSky*inversesqrt(max(.25,dot(freeSky,freeSky)));
        vec3 skySlope=bent.x*skyEast+bent.z*skyNorth+.49*bent.y*skyAbove;
        float skyShare=skyLight*(.43+.57*openSky)*(1.-.64*daylight);
        // A broad opening receives diffuse light even when the solar
        // disk is hidden. At a root or a sill only ground return remains.
        float aperture=smoothstep(.01,.36,vault+.55*footing);
        float inShade=1.-daylight*(1.-shadeSun);
        float reach=smoothstep(5.,16.,eye);
        vec3 soft=mix(vec3(dot(skySlope,vec3(.23,.67,.10))),skySlope,.58);
        vec3 skyGain=exp2(clamp(soft*3.25,vec3(-.53),vec3(.63))*skyShare);
        vec3 scattered=mix(vec3(.65,.70,.74),vec3(1.11,1.12,1.13),openSky);
        scattered=mix(scattered,vec3(.56,.61,.66),aperture);
        vec3 incidentSky=skyGain*scattered+vec3(1.49,1.26,1.06)*returned;
        vec3 groundLight=vec3(.94,.77,.56)*bounce*1.32;
        vec3 fill=incidentSky*(.78+.22*access)+groundLight;
        float shadeMix=clamp(.22+.72*inShade+.26*aperture,0.,1.);
        transfer*=mix(vec3(1.),fill,shadeMix*reach);
        ${world.region==='acadia'?`
        transfer=mix(transfer,vec3(1.),.65*amber*reach);
        `:''}`:''}
        ${world.region==='yosemite'?`
        // Open shade in the valley keeps the sky's light; do not darken it twice.
        transfer=mix(transfer,max(transfer,vec3(1.)),.75);`:''}
        vec3 target=rgb*transfer;
        vec3 over=max(vec3(0.),target-.72-.14*ownLit);
        target-=over*over/(over+.38);
        float rimShare=dot(target-rgb,vec3(.22,.68,.10))>0.?rimGain:rimLoss;
        gl_FragColor.rgb=mix(rgb,target,visible*exposure*rimShare);
        ${street?`
        if(exterior.x>.001){
          // Track light in the same resolved pixels that provided the
          // occluders. Keep material colour and intensity separate.
          vec3 weights=vec3(.23,.68,.09);
          vec3 original=pixel.rgb;
          float raw=dot(original,weights);
          float shelter=exterior.z;
          float key=(1.-exterior.w)*smoothstep(-.21,.65,facing);
          float height=smoothstep(.11,.56,elevation);
          float wall=1.-smoothstep(.08,.66,abs(top));
          float overhang=clamp(shelter+1.5*vault+.53*footing,.0,1.);
          vec3 lit=gl_FragColor.rgb;
          float resolved=dot(lit,weights);
          float ratio=clamp(resolved/max(.035,raw),.0,1.);
          // Integrate light from the hemisphere still visible past the
          // roof. The crest sees open sky while a porch sees the ground.
          vec3 sky=mix(${world.region==='acadia'?'vec3(.57,.72,.93),vec3(.77,.88,1.02)':'vec3(.68,.72,.79),vec3(.84,.88,.95)'},height);
          vec3 sun=mix(vec3(1.23,.89,.53),vec3(1.06,.99,.90),height);
          vec3 irradiance=sky*(.74+.24*openSky)*(1.-.56*overhang)
                         +sun*key*(.48+.19*late);
          vec3 floorGlow=returned*vec3(.83,.76,.69)+bounce*.74;
          vec3 albedo=mix(original,vec3(raw),.22);
          vec3 exchange=sqrt(max(vec3(0.),albedo*albedo*irradiance*irradiance+
                             albedo*(.66+.61*wall)*floorGlow));
          // Scale the return by the original pigment. Never key the
          // blend on how pale the paint is. That inverts the brightness
          // order of light panels under a deep eave.
          float envelope=exterior.y*(.72+.28*wall);
          float share=.26+.39*envelope;
          float residual=1.-ratio;
          // Compress the ratio, not the pigment. On a shaded
          // white wall the bounce must not recreate direct sunlight.
          float excess=max(0.,dot(exchange,weights)-resolved);
          float limit=.106+.22*resolved;
          vec3 body=mix(lit,exchange,share*limit/(limit+excess));
          vec3 cool=mix(${world.region==='acadia'?'vec3(.68,.81,.99)':'vec3(.80,.83,.89)'},vec3(.94,.95,.97),height);
          float fill=(.38+.62*wall)*(1.-.81*overhang);
          float foot=(.22+.39*residual)*fill/(1.+1.83*raw);
          body+=albedo*foot*mix(vec3(.77),cool,1.-key);
          body+=albedo*vec3(.069,.087,.109)*overhang;
          // Compress highlights together to keep the paint hue.
          float highlight=max(body.r,max(body.g,body.b));
          float peak=max(0.,highlight-.72);
          body*=1.-peak*peak/((.29+peak)*max(highlight,.72));
          ${world.region==='acadia'?`
          body=mix(body*vec3(.79,.86,1.02),lit,amber);
          `:''}
          gl_FragColor.rgb=mix(lit,body,exterior.x);
        }`:''}
      }`
  });
  const screen=new T.Scene(),view=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const pass=new T.Mesh(quad,material);pass.frustumCulled=false;screen.add(pass);
  const photo=window.makePhotoFinish?.(T,renderer,world);
  // On faces which their materials have lit, keep half of the relight (cloud
  // shade and contact still read) and about a quarter of its colour. The mark
  // in alpha tells the finish to record their detail at full strength.
  if(world.region!=='acadia')material.fragmentShader=material.fragmentShader.replace('void main(){','void relight(){')+`
    void main(){
      relight();
      ${photo?'gl_FragColor.a=1.-.5*ownLit;':''}
      if(ownLit<=0.)return;
      vec3 own=texelFetch(image,ivec2(gl_FragCoord.xy),0).rgb,lit=gl_FragColor.rgb,film=vec3(.23,.67,.10);
      // A face in shade is already dark from its own material and cast shadow:
      // never darken it again, but let a camera lift it. In sun, keep half.
      float was=dot(own,film),dim=1.-smoothstep(.18,.45,was);
      float share=mix(.5*(1.-dim),.5+.4*dim,smoothstep(0.,.04,dot(lit,film)-was));
      vec3 soft=mix(own,lit,share);
      vec3 hued=own*(dot(soft,film)/max(.004,was));
      gl_FragColor.rgb=mix(lit,min(vec3(1.),mix(hued,soft,.5)),ownLit);
    }`;
  // Acadia at night: the sea takes the relight, dry ground does not. Granite, turf and
  // sand already carry their moon and sky, and a second lift turned the shore to snow.
  // The water marks itself in alpha, so a swell crest counts as sea at any height.
  if(world.region==='acadia')material.fragmentShader=(air?'':'uniform mat3 viewToWorld;\nuniform vec3 origin;\n')+'float seaMark=0.;\n'+material.fragmentShader.replace('void main(){','void acadiaRelit(){')+`
    void main(){
      ivec2 p=ivec2(gl_FragCoord.xy),sz=textureSize(depth,0);
      seaMark=1.-step(2.5/255.,abs(texelFetch(image,p,0).a-250./255.));
      acadiaRelit();
      // The finish reads the same mark; the canvas itself must stay opaque.
      gl_FragColor.a=${photo?'1.-(5./255.)*seaMark':'1.'};
      float eye=rangeAt(p);
      // the bird is closer than this; the sky is farther
      if(eye<10.||eye>30000.)return;
      vec3 line=viewToWorld*vec3((gl_FragCoord.xy-.5*vec2(sz))*lens.z+centre,-1.);
      vec3 own=texelFetch(image,p,0).rgb;
      float land=smoothstep(.25,1.3,origin.y+line.y*eye-(${(Number(world.waterLevel)||0).toFixed(4)}))
                *smoothstep(10.,13.,eye)*(1.-smoothstep(.10,.22,own.r-own.b))*(1.-seaMark);
      vec3 kept=own*2.45/(1.+1.85*own)*vec3(1.05,.97,.90);
      // Bare domes high behind the cove came out paler than the shore below them.
      kept*=1.-.24*smoothstep(45.,95.,origin.y+line.y*eye)*smoothstep(.08,.24,dot(own,vec3(.23,.68,.09)));
      gl_FragColor.rgb=mix(gl_FragColor.rgb,kept,land*.95);
      // The swell moves the waterline, so find it on screen: sea with ground just above.
      if(seaMark<.5||eye>900.)return;
      int reach=int(clamp(.9/(eye*lens.z),2.,6.));
      for(int k=1;k<=reach;k++){
        ivec2 q=min(p+ivec2(0,k),sz-1);
        if(texelFetch(image,q,0).a<.99)continue;
        if(abs(rangeAt(q)-eye)>.08*eye)break;
        // An anti-aliased feather edge is one mixed pixel which keeps the sea's
        // depth and loses its mark. A shore goes on above it, and nothing there
        // is nearer than the water; else it is an outline and takes no surf.
        ivec2 shoreUp=min(q+ivec2(0,1),sz-1);
        if(texelFetch(image,shoreUp,0).a<.99||min(rangeAt(shoreUp),min(rangeAt(min(q+ivec2(0,3),sz-1)),
           rangeAt(min(q+ivec2(0,7),sz-1))))<.9*eye)break;
        vec3 at=origin+line*eye;
        // Broken into patches: an unbroken rim reads as a drawn outline.
        float torn=smoothstep(-.45,.85,sin(at.x*1.9+2.3*sin(at.z*.83))*sin(at.z*1.6-at.x*.47+1.4*sin(at.x*.31))
                                     +.62*sin(at.x*.19+at.z*.14+1.7*sin(at.z*.057)));
        float edge=(1.-.6*float(k-1)/float(reach))*torn*(1.-smoothstep(380.,900.,eye));
        gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.52,.58,.66),edge*.85);
        break;
      }
    }`;
  let frame=null,previous=null,unsupported=false;
  let oldCamera=null,oldScene=null,oldFocal=0,oldNear=0,oldFar=0;
  function release(){
    frame?.dispose();previous?.dispose();photo?.release();
    previous=frame=oldCamera=oldScene=null;
    image.value=depth.value=lastImage.value=lastDepth.value=null;
    hasPrevious.value=false;
  }
  // A depthless plume must not be relit using the distance and normal of the
  // ridge behind it. Delay this localized transparent layer until after the
  // opaque image is resolved, but let water mirrors see their usual plume.
  const plumeScene=world.region==='yellowstone'?new T.Scene():null;
  let plume=null,plumeSource=null;
  const restored=()=>{release();unsupported=false;};
  renderer.domElement?.addEventListener?.('webglcontextrestored',restored);
  function render(scene,camera){
    const overlay=!!plumeScene&&!unsupported&&camera.isPerspectiveCamera&&!renderer.getRenderTarget();
    renderer.getDrawingBufferSize(size);
    const w=size.x,h=size.y;
    if(overlay&&w*h<=11200000&&w>=4&&h>=4){
      plumeSource??=scene.getObjectByName('Yellowstone · windborne steam · faithful');
      if(plumeSource&&!plume){
        plume=plumeSource.clone(false);
        plume.matrixAutoUpdate=false;
        plumeScene.add(plume);
      }
    }
    const late=overlay&&w*h<=11200000&&w>=4&&h>=4&&plumeSource?.visible&&plume;
    function drawPlume(){
      plume.matrix.copy(plumeSource.matrixWorld);
      plume.matrixWorldNeedsUpdate=true;
      const reset=renderer.info.autoReset,clear=renderer.autoClear;
      renderer.info.autoReset=renderer.autoClear=false;
      try{renderer.render(plumeScene,camera);}finally{renderer.info.autoReset=reset;renderer.autoClear=clear;}
    }
    if(late){
      const original=renderer.renderBufferDirect;
      renderer.renderBufferDirect=function(cam,sc,g,m,o,...tail){
        if(o!==plumeSource||cam!==camera)return original.call(this,cam,sc,g,m,o,...tail);
      };
      try{renderer.render(scene,camera);}finally{renderer.renderBufferDirect=original;}
    }else renderer.render(scene,camera);
    if(unsupported||!camera.isPerspectiveCamera||renderer.getRenderTarget())return;
    // Keep one unfiltered resolve for subpixel coverage up to 1080p.
    // Above 16 MiB for that extra image and depth, use the spatial path.
    if(w*h>11200000||w<4||h<4){
      release();
      return;
    }
    if(frame&&(frame.width!==w||frame.height!==h))release();
    const retain=w*h<=2097152;
    if(retain){
      const spare=previous;previous=frame;frame=spare;
    }
    const allocate=!frame;
    if(allocate){
      const z=new T.DepthTexture(w,h,T.UnsignedInt248Type);
      z.format=T.DepthStencilFormat;
      frame=new T.WebGLRenderTarget(w,h,{depthTexture:z,stencilBuffer:true,
        minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false});
    }
    image.value=frame.texture;depth.value=frame.depthTexture;
    lastImage.value=previous?.texture||frame.texture;
    lastDepth.value=previous?.depthTexture||frame.depthTexture;
    const focal=camera.projectionMatrix.elements[5];
    hasPrevious.value=!!previous&&scene===oldScene&&camera===oldCamera&&
      focal===oldFocal&&oldNear===camera.near&&oldFar===camera.far;
    if(hasPrevious.value)priorClip.value.multiplyMatrices(previousView,camera.matrixWorld);
    if(retain){
      oldScene=scene;oldFocal=focal;oldCamera=camera;oldNear=camera.near;oldFar=camera.far;
      previousView.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    }
    lens.value.set(camera.near,camera.near/camera.far,2/(h*camera.projectionMatrix.elements[5]),T.MathUtils.clamp(h/576,.78,3));
    try{
      renderer.setRenderTarget(frame);
      if(allocate&&gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){
        // A lost context also answers "unsupported". That passes; a card that
        // cannot hold the frame does not.
        renderer.setRenderTarget(null);release();unsupported=!gl.isContextLost();
        if(late)drawPlume();
        return;
      }
      // setRenderTarget binds both read and draw. Split them only during
      // this copy. The source already carries the canvas display transfer.
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,null);
      gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST);
    }finally{renderer.setRenderTarget(null);}
    if(air||photo){
      viewToWorld.value.setFromMatrix4(camera.matrixWorld);
      origin.value.setFromMatrixPosition(camera.matrixWorld);
    }
    const projection=camera.projectionMatrix.elements;
    centre.value.set(projection[8]/projection[0],projection[9]/projection[5]);
    sunward.value.copy(world.sunDirection).transformDirection(camera.matrixWorldInverse);
    zenith.value.set(0,1,0).transformDirection(camera.matrixWorldInverse);
    const reset=renderer.info.autoReset,clear=renderer.autoClear;
    renderer.info.autoReset=renderer.autoClear=false;
    try{
      if(photo)renderer.setRenderTarget(photo.open(w,h));
      renderer.render(screen,view);
      photo?.render({lens,centre,viewToWorld,origin},frame.depthTexture);
    }finally{
      renderer.setRenderTarget(null);
      renderer.info.autoReset=reset;renderer.autoClear=clear;
    }
    if(late)drawPlume();
  }
  return {render,dispose(){renderer.domElement?.removeEventListener?.('webglcontextrestored',restored);ridges?.dispose();release();photo?.dispose();quad.dispose();material.dispose();}};
};
