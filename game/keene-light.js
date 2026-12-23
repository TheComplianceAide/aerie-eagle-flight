// Bake the downtown geometry from the sun once. Building faces and pavement
// share the same depth test as the bird moves between adjoining storefronts.
window.lightKeeneStreet = function (T, renderer, scene, world, eagle) {
  const size = 2048;
  const target = new T.WebGLRenderTarget(size, size, {minFilter:T.NearestFilter, magFilter:T.NearestFilter});
  target.depthTexture = new T.DepthTexture(size, size, T.UnsignedIntType);
  const center = new T.Vector3(1916, 155, 4550);
  const camera = new T.OrthographicCamera(-365, 365, 188, -188, 20, 1450);
  camera.position.copy(center).addScaledVector(world.sunDirection, 750);
  camera.lookAt(center);
  camera.updateMatrixWorld();

  const block = new T.Scene();
  const depth = new T.MeshDepthMaterial({colorWrite:false, side:T.DoubleSide});
  const receivers = new Set();
  // Paving, road and car paint, which the clear sky fill turns navy.
  const paved = new Set();
  const cutouts = new Map();
  const stalled = [];
  scene.updateMatrixWorld(true);
  scene.traverse(obj => {
    if(!obj.isMesh)return;
    const material=obj.material;
    // Main Street's trees cast their own limbs and sprays, gaps and all.
    if(obj.isInstancedMesh&&obj.name.startsWith('Main Street trees')){
      if(material.alphaTest&&material.map&&!cutouts.has(material))
        cutouts.set(material,new T.MeshDepthMaterial({map:material.map,alphaTest:material.alphaTest,
          colorWrite:false,side:T.DoubleSide}));
      const planted=new T.InstancedMesh(obj.geometry,cutouts.get(material)||depth,obj.count),at=new T.Matrix4();
      for(let i=0;i<obj.count;i++){obj.getMatrixAt(i,at);planted.setMatrixAt(i,at);}
      planted.frustumCulled=false;planted.matrixAutoUpdate=false;planted.matrix.copy(obj.matrixWorld);
      block.add(planted);stalled.push(planted);
      return;
    }
    if(!obj.name.startsWith('Keene '))return;
    if(/^Keene (asphalt|walk|linePaint|flatDeck)$|^Keene parked cars · .* (near|far)$/.test(obj.name))paved.add(material);
    if(obj.isInstancedMesh){
      receivers.add(material);
      // Parked cars swap between meshes by distance; one of them lists every stall.
      const stalls=obj.userData.shadowStalls;
      if(!stalls)return;
      const cars=new T.InstancedMesh(obj.geometry,depth,stalls.length);
      stalls.forEach((matrix,i)=>cars.setMatrixAt(i,matrix));
      cars.frustumCulled=false;cars.matrixAutoUpdate=false;cars.matrix.copy(obj.matrixWorld);
      block.add(cars);stalled.push(cars);
      return;
    }
    if(material.alphaTest && material.map && !cutouts.has(material)){
      cutouts.set(material,new T.MeshDepthMaterial({map:material.map,alphaTest:material.alphaTest,
        colorWrite:false,side:T.DoubleSide}));
    }
    const proxy = new T.Mesh(obj.geometry, cutouts.get(material)||depth);
    proxy.matrixAutoUpdate = false;
    proxy.matrix.copy(obj.matrixWorld);
    block.add(proxy);
    for(const m of Array.isArray(obj.material)?obj.material:[obj.material])receivers.add(m);
  });

  const trees = world.trees.filter(t=>!t.street && Math.abs(t.x-center.x)<395 && Math.abs(t.z-center.z)<430);
  const leafGeometry = new T.IcosahedronGeometry(1,1);
  const leafDepth = depth.clone();
  // A porous crown casts broken patches of light on glazing and masonry.
  leafDepth.onBeforeCompile = s => {
    s.vertexShader='varying vec3 canopyPoint;\n'+s.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n canopyPoint=(instanceMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader='varying vec3 canopyPoint;\n'+s.fragmentShader.replace('#include <alphatest_fragment>',
      '#include <alphatest_fragment>\n vec3 cell=floor(canopyPoint*1.6);if(fract(sin(dot(cell,vec3(13.29,21.79,35.53)))*4375.24)<.21)discard;');
  };
  const crowns = new T.InstancedMesh(leafGeometry,leafDepth,trees.length);
  const dummy = new T.Object3D();
  trees.forEach((tree,i)=>{
    dummy.position.set(tree.x,tree.y+tree.height*.68,tree.z);
    dummy.rotation.set(.12,tree.seed*6.28,-.07);
    dummy.scale.set(tree.width*.42,tree.height*.28,tree.width*.44);
    dummy.updateMatrix();crowns.setMatrixAt(i,dummy.matrix);
  });
  crowns.computeBoundingSphere();block.add(crowns);
  const previousTarget=renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(target);renderer.clear();renderer.render(block,camera);
  } finally {
    renderer.setRenderTarget(previousTarget);
    leafGeometry.dispose();leafDepth.dispose();depth.dispose();crowns.dispose();
    for(const cars of stalled)cars.dispose();
    for(const material of cutouts.values())material.dispose();
  }
  const projection = new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const uniforms = {keeneDepth:{value:target.depthTexture},keeneSunMatrix:{value:projection},keeneSunWay:{value:world.sunDirection}};
  // The low sun grazes paving and many walls, where one depth texel spans
  // more than the flat offset and a surface streaks itself. Lean the offset
  // with the slope to the light.
  const sampling = `uniform sampler2D keeneDepth; uniform mat4 keeneSunMatrix; uniform vec3 keeneSunWay;
    float keeneDepthTest(vec3 p,float bias){
      if(abs(p.x-1916.)>347. || abs(p.z-4550.)>360.)return 1.;
      vec3 sc=(keeneSunMatrix*vec4(p,1.)).xyz*.5+.5;
      float border=min(min(sc.x,1.-sc.x),min(sc.y,1.-sc.y));
      if(border<=0. || sc.z<=0. || sc.z>=1.)return 1.;
      // Four compares blended between texel centres give a crisp edge one
      // texel wide, as a roof line throws across a road.
      vec2 texel=sc.xy*2048.-.5,part=fract(texel),low=(floor(texel)+.5)/2048.;
      float depth_=sc.z-bias;
      float visible=mix(
        mix(step(depth_,texture2D(keeneDepth,low).x),step(depth_,texture2D(keeneDepth,low+vec2(.00048828,0.)).x),part.x),
        mix(step(depth_,texture2D(keeneDepth,low+vec2(0.,.00048828)).x),step(depth_,texture2D(keeneDepth,low+vec2(.00048828)).x),part.x),part.y);
      float edge=min(347.-abs(p.x-1916.),360.-abs(p.z-4550.));
      return mix(1.,visible,smoothstep(0.,18.,edge)*smoothstep(0.,.01,border));
    }
    float keeneVisibility(vec3 p){return keeneDepthTest(p,.00028);}
    float keeneSurface(vec3 p,vec3 n){
      float c=abs(dot(n,keeneSunWay));
      return keeneDepthTest(p,.00028*(1.+min(5.,sqrt(max(0.,1.-c*c))/max(c,.05))));
    }`;
  const plumage=new Set();
  eagle.traverse(obj=>{
    if(obj.isMesh)for(const material of Array.isArray(obj.material)?obj.material:[obj.material]){
      receivers.add(material);plumage.add(material);
    }
  });
  for(const m of receivers){
    if(!m.isMeshStandardMaterial)continue;
    const previous=m.onBeforeCompile,cache=m.customProgramCacheKey();
    m.onBeforeCompile=function(s,r){
      previous.call(this,s,r);
      Object.assign(s.uniforms,uniforms);
      s.vertexShader='varying vec3 keenePosition;\n'+s.vertexShader.replace('#include <project_vertex>',
        `#include <project_vertex>
        vec4 keeneAt=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          keeneAt=instanceMatrix*keeneAt;
        #endif
        keenePosition=(modelMatrix*keeneAt).xyz;`);
      const lighting=T.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );',
        'getDirectionalLightInfo( directionalLight, directLight ); directLight.color*=mix(.17,1.,streetSun);');
      if(s.fragmentShader.includes('directLight.color*=birdSunVisibility;')){
        s.fragmentShader=s.fragmentShader.replace('directLight.color*=birdSunVisibility;',
          'directLight.color*=birdSunVisibility*mix(.17,1.,keeneVisibility(keenePosition));');
      } else {
        s.fragmentShader=s.fragmentShader.replace('#include <lights_fragment_begin>',
          'float streetSun=keeneSurface(keenePosition,inverseTransformDirection(nonPerturbedNormal,viewMatrix));\n'+lighting);
      }
      s.fragmentShader='varying vec3 keenePosition;\n'+sampling+'\n'+s.fragmentShader;
      // The street's stronger sky fill, meant for masonry, washed the dark
      // feathers to a reddish brown. White head and tail keep the full fill.
      // The sky fill comes from the panorama's clear upper blue and turned
      // shaded paving navy. A whole cloudy sky and the brick returns are
      // close to neutral, with only a slight cool cast.
      if(paved.has(m))s.fragmentShader=s.fragmentShader.replace('#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        float keeneFill=dot(reflectedLight.indirectDiffuse,vec3(.2126,.7152,.0722));
        reflectedLight.indirectDiffuse=mix(reflectedLight.indirectDiffuse,
          diffuseColor.rgb*keeneFill/max(.0005,dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)))*vec3(.985,1.,1.035),.8);
        // What hides the sun here hides part of the bright sky too, so that
        // the shade of roofs and crowns reads across the road.
        reflectedLight.indirectDiffuse*=mix(vec3(.77,.79,.83),vec3(1.),streetSun);`);
      if(plumage.has(m))s.fragmentShader=s.fragmentShader.replace('#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse*=mix(vec3(.55,.57,.62),vec3(1.),smoothstep(.22,.50,dot(diffuseColor.rgb,vec3(.3333))));`);
    };
    m.customProgramCacheKey=()=>cache+'-keene-block-light'+(plumage.has(m)?'-plumage':'')+(paved.has(m)?'-paved':'');
    m.needsUpdate=true;
  }
  const ground=world.cityTerrainMaterial;
  Object.assign(ground.uniforms,uniforms);
  ground.fragmentShader=sampling+'\n'+ground.fragmentShader.replace('float dep=1.-exp(-d*',
    'c*=mix(vec3(.71,.71,.72),vec3(1.),keeneVisibility(wp));\n float dep=1.-exp(-d*');
  ground.needsUpdate=true;
};
