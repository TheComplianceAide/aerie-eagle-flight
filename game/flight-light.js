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
    reflectedLight.indirectDiffuse+=material.diffuseColor*(diffuseTerrain+.22*sideLight);
    // Keratin catches a broad, grazing highlight on a bank. The feather
    // pigment still controls the diffuse response and white tail luminance.
    float quillLight=clamp(dot(material.diffuseColor,vec3(.24,.64,.12)),0.,1.);
    float brownVane=1.-smoothstep(.065,.38,quillLight);
    float sheen=pow(1.-clamp(dot(normal,geometryViewDir),0.,1.),3.);
    vec3 skyFill=mix(vec3(.15,.18,.23),vec3(.44,.34,.23),birdSunVisibility);
    ${world.region==='acadia'?'skyFill=vec3(.039,.065,.115);':''}
    reflectedLight.indirectDiffuse+=material.diffuseColor*skyFill*(.4+.83*brownVane);
    reflectedLight.indirectSpecular+=skyFill*(.065*sheen+.009)*brownVane*(1.-.65*cover);`;
  // A broad reflection of the sky moves across the vane as the eagle
  // rolls, even in the shade of a mountain. Keep the light off the bill,
  // cornea and feet. White feathers retain the photographed exposure.
  const vaneLighting=`
    float vanePigment=1.-smoothstep(.15,.42,quillLight);
    float celestial=clamp(.46+.54*facing.y,.04,1.)*(1.-.74*cover);
    float graze=1.-clamp(dot(normal,geometryViewDir),.0,1.);
    vec3 reflectedRay=reflect(-inverseTransformDirection(geometryViewDir,viewMatrix),facing);
    float upperSky=smoothstep(-.33,.67,reflectedRay.y);
    float featherLobe=(.27+.73*upperSky)*(.16+.84*graze*graze);
    vec3 coldSky=${world.region==='acadia'?'vec3(.053,.098,.118)':'vec3(.214,.203,.197)'};
    vec3 bounceTint=mix(coldSky,sideLight,clamp(cover,.0,.46));
    vec3 plumage=material.diffuseColor;
    float relief=smoothstep(.006,.115,quillLight);
    reflectedLight.indirectDiffuse+=plumage*bounceTint*(1.03+.41*relief)*celestial*vanePigment;
    reflectedLight.indirectSpecular+=coldSky*featherLobe*(.12+.41*relief)*vanePigment;
    // A cool reflection of the northern sky along the outer vanes. Keep
    // the dark shafts distinct, even as a wing sweeps through the lobe.
    ${world.region==='acadia'?`
    float arc=smoothstep(-.42,.84,reflectedRay.y+.55*reflectedRay.x);
    vec3 moon=mix(vec3(.12,.20,.30),vec3(.20,.37,.40),arc);
    float mantle=clamp(.4+.6*facing.y,.0,1.)*(1.-.72*cover);
    reflectedLight.indirectDiffuse+=plumage*moon*(1.55+1.74*arc)*mantle;
    reflectedLight.indirectSpecular+=moon*(.006+.14*relief)*(.27+graze)*mantle*vanePigment;`:''}
    // Optical scattering in the unpigmented head and tail tracts.
    vec3 ivorySky=${world.region==='acadia'?'vec3(.012,.025,.032)':'vec3(.105,.119,.131)'};
    reflectedLight.indirectDiffuse+=plumage*ivorySky*(1.-vanePigment)*(.5+.68*celestial);
    reflectedLight.directDiffuse*=mix(.83,1.,vanePigment);
    reflectedLight.indirectDiffuse*=mix(.89,1.,vanePigment);`;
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
        shader.uniforms.terrainBounce={value:probe.value};shader.uniforms.terrainCover={value:probe.blocked};
        shader.fragmentShader='uniform float birdSunVisibility;uniform vec3 terrainBounce[6];uniform float terrainCover[6];\n'+shader.fragmentShader
          .replace('#include <lights_fragment_begin>',lightChunk)
          .replace('#include <lights_fragment_end>','#include <lights_fragment_end>\n'+terrainLighting+(plumage?vaneLighting:''));
      };
      m.customProgramCacheKey=()=>cacheKey+(plumage?':vane-light':':sun-occlusion');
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
  const box=world.bounds,ground=world.elevation||world.height;
  if(!ground||!box)return null;
  const {minX,minZ,maxX,maxZ}=box;
  const width=maxX-minX,length=maxZ-minZ;
  if(!(width>0&&length>0&&Number.isFinite(width+length)))return null;
  const size=small?160:288;
  const dx=width/size,dz=length/size,n=size*size;
  const water=Number.isFinite(world.waterLevel)?world.waterLevel:-Infinity;
  const y=new Float32Array(n),rgba=new Uint8Array(4*n);
  for(let j=0,k=0;j<size;j++)for(let i=0;i<size;i++,k++){
    const h=ground(minX+dx*(i+.5),minZ+dz*(j+.5));
    if(!Number.isFinite(h))return null;
    y[k]=Math.max(water,h);
  }
  const dirs=[];
  for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)if(a||b)
    dirs.push([a,b,1/Math.hypot(a*dx,b*dz)]);
  const limit=v=>Math.min(size-1,Math.max(0,v));
  const byte=v=>Math.round(Math.min(1,Math.max(0,v))*255);
  for(let j=0,k=0;j<size;j++)for(let i=0;i<size;i++,k++){
    let blocked=0,prominence=0;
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
      blocked+=rise/Math.sqrt(1+rise*rise);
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
  }
  const tex=new T.DataTexture(rgba,size,size,T.RGBAFormat);
  tex.magFilter=T.LinearFilter;
  tex.minFilter=T.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;tex.needsUpdate=true;
  return {tex,uniforms:{ridgeSurvey:{value:tex},ridgeArea:{value:new T.Vector4(minX,minZ,1/width,1/length)}}};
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
  const sunward={value:new T.Vector3()},zenith={value:new T.Vector3()};
  const air=world.flightAir;
  const ridges=air&&window.makeRidgeLight(T,world,air.mobile);
  // Elevation, half-depth and horizontal scale in metres, then optical
  // density. The inversion stays in the basin when the eagle climbs out.
  const inversion=({
    acadia:[14,13,119,.46],alaska:[164,146,660,.79],
    canyon:[68,66,340,.55],crater:[1973,75,600,.57],
    dixville:[618,51,329,.65],labrador:[405,42,354,.78],
    lofoten:[104,72,630,.54],moosehead:[363,46,318,.62],
    surry:[230,67,402,.65],swiss:[209,158,660,.82],
    winnipesaukee:[315,110,845,.54],yellowstone:[139,38,210,.4],
    yosemite:[1324,117,470,.54]
  })[world.region];
  const driftLayer=air&&inversion?`
      // Integrate only the visible part of this low altitude band. World
      // space noise travels with the wind, with faster air along the top.
      vec3 driftLayer(vec3 color,vec3 ray,float path,float forward,float evening){
        const vec4 layer=vec4(${inversion.map(n=>n.toFixed(3)).join(',')});
        float y0=origin.y-layer.x;
        float slope=abs(ray.y)<.00001 ? .00001 : ray.y;
        vec2 crossings=(vec2(-layer.y,layer.y)-y0)/slope;
        float start=max(24.,min(crossings.x,crossings.y));
        float reach=layer.z*4.3;
        float end=min(min(path,reach),max(crossings.x,crossings.y));
        if(end<=start)return color;
        // Fixed radial shells. The old end-dependent spacing swept every
        // sample across the valley as soon as the ray touched the cloud top.
        // Only the weights of boundary shells depend on terrain depth.
        const int count=${air.mobile?'9':'15'};
        float sum=0.,lit=0.;
        vec2 crosswind=vec2(-valleyWind.y,valleyWind.x);
        vec3 rate=vec3(.29*dot(ray.xz,valleyWind)/layer.z,
                       .54*dot(ray.xz,crosswind)/layer.z,.186*ray.y/layer.y);
        float footprint=max(.0001,64.*length(rate));
        float left=24.;
        for(int i=0;i<count;i++){
          float f=float(i+1)/float(count);
          float right=24.+(reach-24.)*f*(.32+.68*f);
          float dist=.5*(left+right);
          float stride=right-left;
          float covered=min(end,right)-max(start,left);
          left=right;
          if(covered<=0.)continue;
          // The volume is 64 texels per period. Filter each octave at its
          // own wavelength and retain the coarse humidity field at range.
          float lod=log2(max(1.,footprint*stride*.285));
          vec3 p=origin+ray*dist;
          float h=(p.y-layer.x)/layer.y;
          vec2 flow=vec2(dot(p.xz,valleyWind)-valleyDrift*(.18+.027*h),dot(p.xz,crosswind))/layer.z;
          vec3 coord=vec3(flow*vec2(.29,.54),.32+.186*h);
          vec2 cell=textureLod(valleyVapour,coord,lod).rg-.5;
          vec3 eddy=coord*2.71+vec3(cell.g*.21,cell.r*.24,.13*cell.r);
          vec2 billow=textureLod(valleyVapour,eddy,lod+1.44).rg-.5;
          float fold=textureLod(valleyVapour,eddy*2.17+.21*billow.g,lod+2.56).r-.5;
          float humid=cell.r+.42*cell.g+.57*billow.r+.33*billow.g+.45*fold;
          // Eddies raise and lower the condensation boundary locally.
          // The outer envelope still vanishes at both clipping planes.
          float core=h+.49*cell.g-.32*billow.r;
          float shape=smoothstep(.133,.428,humid-.52*core*core);
          float ragged=smoothstep(-.19,.19,billow.r+fold*.81+.34*cell.g);
          float edge=(1.-smoothstep(.50,1.,abs(h)))*(1.-smoothstep(.6,1.,dist/reach));
          float mass=covered*shape*edge*(.40+.94*ragged)*smoothstep(24.,118.,dist);
          sum+=mass;
          lit+=mass*clamp(.55+.51*h+.71*billow.g+.47*fold-.30*cell.r,.05,1.);
        }
        float top=lit/max(.001,sum);
        vec3 shade=${air.night?'vec3(.018,.039,.062)':'vec3(.18,.26,.39)'};
        vec3 sun=${air.night?'vec3(.105,.25,.27)':'mix(vec3(.92,.91,.90),vec3(1.,.52,.26),evening)'};
        vec3 light=mix(shade,sun*(.83+.52*forward),top);
        float opacity=1.-exp(-.61*layer.w*sum/layer.y);
        return mix(color,light,opacity*.54);
      }
  `:'';

  const viewToWorld={value:new T.Matrix3()},origin={value:new T.Vector3()},centre={value:new T.Vector2()};
  const quad=new T.BufferGeometry();
  quad.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const material=new T.ShaderMaterial({
    uniforms:{image,depth,lens,sunward,zenith,viewToWorld,origin,centre,...air?.lowLayer,...ridges?.uniforms},toneMapped:false,depthWrite:false,depthTest:false,
    vertexShader:'void main(){gl_Position=vec4(position,1.);}',
    fragmentShader:`
      uniform sampler2D image;
      uniform highp sampler2D depth;
      uniform vec4 lens;
      uniform vec3 sunward,zenith;
      uniform vec2 centre;
      ${air?air.densitySource+`
      uniform mat3 viewToWorld;
      uniform vec3 origin;
      ${driftLayer}
      ${ridges?`      uniform sampler2D ridgeSurvey;
      uniform vec4 ridgeArea;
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
        vec3 north=vec3(.74,1.04,1.18)+skyColor*(crest*.34+.29*side-.24*basin+.11*opening);
        result=color*mix(vec3(.98),north,cool);
        `:`
        // Broken light through the thinner outside edge of the cloud
        // deck. Match the wind, scale and penumbra of the close shadow.
        vec2 coord=mat2(.78,.626,-.626,.78)*eddy;
        float penumbra=log2(max(1.,(precisionWidth*5.+path*lens.z)*64./437.5));
        float margin=textureLod(valleyVapour,vec3(4.*coord,.386),.66+penumbra).r;
        float opening=smoothstep(.28,.71,.22+.55*sunlit+.76*(.5-margin));
        float gentle=1.-smoothstep(.02,.43,length(tilt));
        float warmth=.36+.64*late;
        vec3 sun=mix(vec3(1.,.94,.79),vec3(1.,.71,.33),warmth);
        vec3 shade=vec3(.97,.81,.54);
        vec3 shelter=(.19*basin+.17*back)*shade;
        vec3 direct=sun*(.195+.40*opening)*front;
        vec3 light=mix(vec3(-.24,-.13,.015),.33*sun,opening);
        vec3 energy=direct-shelter+light*(.38+.62*gentle)+.10*crest*skyColor;
        // Retain detail on chalk, sandy canyon rims and sunlit talus.
        float peak=max(color.r,max(color.g,color.b));
        energy-=max(energy,vec3(0.))*.85*smoothstep(.41,.94,peak);
        // Keep cool recesses open even when cloud and terrain shade coincide.
        energy=max(energy,vec3(-.34,-.26,-.16));
        result=color+color*energy;
        `}
        vec3 extra=max(vec3(0.),result-.73);
        return mix(color,result-extra*extra/(extra+.34),influence*mid);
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
        float slope=span*ray.y;
        float angle=clamp(dot(ray,valleySun),0.,1.);
        float lowSun=1.-smoothstep(.08,.43,valleySun.y);
        float evening=lowSun*lowSun;
        float forward=angle*angle*angle*angle;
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
        float luma=dot(rgb,vec3(.24,.62,.14));
        float support=smoothstep(.01,.22,luma)*(1.-smoothstep(.63,.98,luma));
        vec3 sunbeam=mix(vec3(1.13,1.095,1.02),vec3(1.24,1.105,.925),lowSun);
        vec3 cloud=mix(vec3(.76,.84,.97),sunbeam,sunlit);
        vec3 surface=rgb*mix(vec3(1.),cloud,zone*below*support*${air.night?'.18':'1.'});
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
          vec3 northern=mix(vec3(.91,.95,1.),vec3(1.056,1.27,1.31),gap);
          illumination=mix(northern,vec3(1.075,1.025,.973),lamplit);
          `:''}
          float energy=smoothstep(.018,.177,luma)*(1.-smoothstep(.51,.91,luma));
          // Keep detail on pale roofs. Roll off the added sunlight using
          // the brightest channel without lifting an already clipped patch.
          float hot=max(surface.r,max(surface.g,surface.b));
          vec3 lightGain=illumination-1.;
          lightGain-=max(lightGain,vec3(0.))*smoothstep(.59,.96,hot);
          surface*=1.+lightGain*(energy*window);
        }
        // Shade and light across successive forested slopes separate by
        // path length. Keep the distant photograph's own atmosphere.
        float weight=smoothstep(75.,530.,path)*(1.-smoothstep(5100.,20300.,path));
        float column=weight*medium*(1.-exp(-span*.000185));
        vec3 diffuse=vec3(.133,.226,.374);
        vec3 beam=mix(vec3(.76,.82,.89),vec3(1.,.59,.27),evening);
        vec3 source=mix(diffuse,beam*(.47+.88*forward),aperture);
        ${ridges?'surface=ridgeExposure(surface,ray,path,sunlit,lowSun,eddy);':''}
        vec3 color=surface*surface;
        float strengthAir=column*${air.night?'.036':'.27'};
        color=color*(1.-strengthAir)+source*source*strengthAir;
        ${inversion?'color=driftLayer(color,ray,path,forward,evening);':''}
        return sqrt(max(vec3(0.),color));
      }
`:''}
      // Reconstruct metres along the camera axis. Use the closer depth
      // difference on each axis so a twig does not become a long slope.
      float rangeAt(ivec2 p){
        float z=texelFetch(depth,p,0).r;
        return lens.x/((1.-z)+z*lens.y);
      }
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
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy),sz=textureSize(depth,0);
        vec4 pixel=texelFetch(image,p,0);
        float eye=rangeAt(p);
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
          vec2 x=vec2(dot(pixel.rgb-a,lum),dot(pixel.rgb-b,lum));
          vec2 y=vec2(dot(pixel.rgb-c,lum),dot(pixel.rgb-d,lum));
          vec2 error=vec2(min(abs(x.x),abs(x.y)),min(abs(y.x),abs(y.y)));
          error*=step(vec2(0.),vec2(x.x*x.y,y.x*y.y));
          vec2 weight=smoothstep(vec2(.021),vec2(.112),error);
          float isolated=max(weight.x,weight.y);
          vec3 across=(weight.x*(a+b)+weight.y*(c+d))*.5/max(.001,weight.x+weight.y);
          float amount=smoothstep(55.,164.,eye)*(1.-smoothstep(5100.,7800.,eye));
          pixel.rgb=mix(pixel.rgb,across,(.24+.29*min(weight.x,weight.y))*amount*isolated);
        }
        gl_FragColor=pixel;
        ${air?`
        if(eye>12.&&eye<30000.){
          vec3 columnRay=vec3((gl_FragCoord.xy-.5*vec2(sz))*lens.z+centre,-1.);
          gl_FragColor.rgb=valleyWindow(pixel.rgb,columnRay,eye);
        }`:''}
        if(eye>640.||eye<.45||any(lessThan(p,ivec2(1)))||any(greaterThanEqual(p,sz-1)))return;
        vec2 screen=gl_FragCoord.xy-.5*vec2(sz);
        vec3 ray=vec3(screen*lens.z+centre,-1.);
        vec3 left=deltaAt(p,ivec2(-1,0),ray,eye);
        vec3 right=deltaAt(p,ivec2(1,0),ray,eye);
        vec3 up=deltaAt(p,ivec2(0,1),ray,eye);
        vec3 down=deltaAt(p,ivec2(0,-1),ray,eye);
        vec3 dx=tangent(right,left),dy=tangent(up,down);
        float width=eye*lens.z;
        float stable=1.-smoothstep(2.5,9.,max(abs(dx.z),abs(dy.z))/width);
        if(stable<.001)return;
        // A single resolved MSAA depth can belong to a narrow needle or
        // rail. Reduce its contribution at an abrupt silhouette.
        float edge=max(abs(right.z+left.z),abs(up.z+down.z))/width;
        stable*=1.-.69*smoothstep(.55,5.,edge);
        vec3 n=normalize(cross(dx,dy));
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
        for(int i=0;i<8;i++){
          float a=float(i)*.7853981634;
          vec2 axis=vec2(cos(a),sin(a));
          float peak=0.;
          ivec2 hit=p;
          vec3 blocker=vec3(0.);
          for(int j=0;j<4;j++){
            float stride=exp2(float(j)*1.38)*1.53*lens.w;
            ivec2 stepPx=ivec2(round(axis*stride));
            ivec2 at=clamp(p+stepPx,ivec2(0),sz-1);
            vec3 local=deltaAt(p,at-p,ray,eye);
            float angle=horizon(local,n,radius);
            if(angle>peak){peak=angle;hit=at;blocker=local;}
          }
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
          footing+=peak*(1.-sky)*.125;
          bounce+=reflected*reflected*peak*(1.-sky)*.125;
        }
        float cover=occlusion*.125;
        float light=dot(pixel.rgb,vec3(.22,.68,.10));
        float visible=(1.-smoothstep(8800000.,11200000.,float(sz.x*sz.y)))*stable*(1.-smoothstep(215.,640.,eye))*smoothstep(.8,4.,eye);
        // Sun-facing facets keep a warm edge, while surfaces facing away
        // from the sun receive the blue sky and reflected light below.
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
        float exposure=smoothstep(.02,.24,light)*(1.-smoothstep(.54,.93,light));
        vec3 shade=mix(vec3(.58,.61,.68),vec3(.79,.87,.97),openSky)*(.68+.32*access);
        vec3 sunlight=mix(vec3(1.136,1.112,1.087),vec3(1.189,1.114,1.04),late);
        vec3 transfer=mix(shade,sunlight,daylight);
        transfer+=returned*vec3(1.22,1.08,.92);
        ${world.region==='acadia'?`
        // Northern skylight reaches open roofs between the lamps.
        float amber=smoothstep(.014,.112,pixel.r-pixel.b);
        vec3 diffuseSky=mix(vec3(.76,.81,.89),vec3(1.035,1.17,1.24),openSky*access);
        transfer=mix(diffuseSky,vec3(.86+.17*access),amber);
        transfer+=returned*vec3(1.12,.85,.69);`:''}
        float nearScene=smoothstep(3.,9.,eye)*(1.-smoothstep(86.,207.,eye));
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
        localLight*=mix(vec3(1.),vec3(.52,.62,.81),shadeSun);
        transfer=mix(transfer,localLight,nearScene);
        exposure=mix(exposure,smoothstep(.018,.146,light)*(1.-smoothstep(.74,.97,light)),nearScene);
        vec3 target=rgb*transfer;
        vec3 over=max(vec3(0.),target-.72);
        target-=over*over/(over+.38);
        gl_FragColor.rgb=mix(rgb,target,visible*exposure);
      }`
  });
  const screen=new T.Scene(),view=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const pass=new T.Mesh(quad,material);pass.frustumCulled=false;screen.add(pass);
  let frame=null,unsupported=false;
  function release(){
    frame?.dispose();frame=null;image.value=depth.value=null;
  }
  function render(scene,camera){
    renderer.render(scene,camera);
    if(unsupported||!camera.isPerspectiveCamera||renderer.getRenderTarget())return;
    renderer.getDrawingBufferSize(size);
    const w=size.x,h=size.y;
    // Reuse the native multisampled colour and depth. Only the single
    // resolved copy is extra (8 bytes per pixel, about 63 MiB at 4K).
    if(w*h>11200000||w<4||h<4){
      if(frame)release();
      return;
    }
    const allocate=!frame||frame.width!==w||frame.height!==h;
    if(!frame){
      const z=new T.DepthTexture(w,h,T.UnsignedInt248Type);
      z.format=T.DepthStencilFormat;
      frame=new T.WebGLRenderTarget(w,h,{depthTexture:z,stencilBuffer:true,
        minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false});
      image.value=frame.texture;depth.value=frame.depthTexture;
    }
    frame.setSize(w,h);
    lens.value.set(camera.near,camera.near/camera.far,2/(h*camera.projectionMatrix.elements[5]),T.MathUtils.clamp(h/576,.78,3));
    try{
      renderer.setRenderTarget(frame);
      if(allocate&&gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){
        renderer.setRenderTarget(null);release();unsupported=true;
        return;
      }
      // setRenderTarget binds both read and draw. Split them only during
      // this copy. The source already carries the canvas display transfer.
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,null);
      gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST);
    }finally{renderer.setRenderTarget(null);}
    if(air){
      viewToWorld.value.setFromMatrix4(camera.matrixWorld);
      origin.value.setFromMatrixPosition(camera.matrixWorld);
    }
    const projection=camera.projectionMatrix.elements;
    centre.value.set(projection[8]/projection[0],projection[9]/projection[5]);
    sunward.value.copy(world.sunDirection).transformDirection(camera.matrixWorldInverse);
    zenith.value.set(0,1,0).transformDirection(camera.matrixWorldInverse);
    const reset=renderer.info.autoReset,clear=renderer.autoClear;
    renderer.info.autoReset=renderer.autoClear=false;
    try{renderer.render(screen,view);}finally{
      renderer.info.autoReset=reset;renderer.autoClear=clear;
    }
  }
  return {render,dispose(){ridges?.tex.dispose();release();quad.dispose();material.dispose();}};
};
