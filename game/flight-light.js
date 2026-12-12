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
  const strength={value:world.region==='acadia' ? .24 : .83};
  const quad=new T.BufferGeometry();
  quad.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const material=new T.ShaderMaterial({
    uniforms:{image,depth,lens,sunward,zenith,strength},toneMapped:false,depthWrite:false,depthTest:false,
    vertexShader:'void main(){gl_Position=vec4(position,1.);}',
    fragmentShader:`
      uniform sampler2D image;
      uniform highp sampler2D depth;
      uniform vec4 lens;
      uniform vec3 sunward,zenith;
      uniform float strength;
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
        gl_FragColor=pixel;
        float eye=rangeAt(p);
        if(eye>640.||eye<.45||any(lessThan(p,ivec2(1)))||any(greaterThanEqual(p,sz-1)))return;
        vec2 screen=gl_FragCoord.xy-.5*vec2(sz);
        vec3 ray=vec3(screen*lens.z,-1.);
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
        for(int i=0;i<8;i++){
          float a=float(i)*.7853981634;
          vec2 axis=vec2(cos(a),sin(a));
          float peak=0.;
          for(int j=0;j<4;j++){
            float stride=exp2(float(j)*1.38)*1.53*lens.w;
            ivec2 stepPx=ivec2(round(axis*stride));
            ivec2 at=clamp(p+stepPx,ivec2(0),sz-1);
            peak=max(peak,horizon(deltaAt(p,at-p,ray,eye),n,radius));
          }
          occlusion+=peak;
        }
        float cover=occlusion*.125;
        float light=dot(pixel.rgb,vec3(.22,.68,.10));
        float visible=(1.-smoothstep(8800000.,11200000.,float(sz.x*sz.y)))*stable*(1.-smoothstep(215.,640.,eye))*smoothstep(.8,4.,eye);
        float diffuse=visible*smoothstep(.03,.22,light)*(1.-smoothstep(.68,.99,light));
        // Sun-facing facets keep a warm edge, while surfaces facing away
        // from the sun receive the blue sky and reflected light below.
        float facing=dot(n,sunward);
        float top=dot(n,zenith);
        float openSky=smoothstep(-.53,.84,top);
        float beam=smoothstep(-.15,.91,facing)*(1.-min(1.,1.6*cover));
        vec3 direct=vec3(.295,.23,.145)*beam;
        vec3 bounced=mix(vec3(-.155,-.17,-.18),vec3(-.072,-.046,.007),openSky);
        vec3 transfer=1.+strength*(direct+bounced);
        transfer*=1.-min(.44,cover*1.04)*vec3(.92,.86,.76);
        gl_FragColor.rgb*=mix(vec3(1.),transfer,diffuse);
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
    sunward.value.copy(world.sunDirection).transformDirection(camera.matrixWorldInverse);
    zenith.value.set(0,1,0).transformDirection(camera.matrixWorldInverse);
    const reset=renderer.info.autoReset,clear=renderer.autoClear;
    renderer.info.autoReset=renderer.autoClear=false;
    try{renderer.render(screen,view);}finally{
      renderer.info.autoReset=reset;renderer.autoClear=clear;
    }
  }
  return {render,dispose(){release();quad.dispose();material.dispose();}};
};
