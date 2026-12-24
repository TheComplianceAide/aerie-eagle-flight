// Distances are survey metres. Each cloud that crosses the sun has a matching
// footprint on the landscape, water and eagle, including in the lake mirror.
window.makeMovingWeather = async function makeMovingWeather(THREE, scene, world, advanced=false) {
  const precipitation = '/* before local precipitation */';
  const loader = new THREE.TextureLoader();
  const cirrusImage = loader.loadAsync('high-cirrus.webp').catch(error => {
    console.warn('Aerie is using the original sky because the cirrus photograph could not load.', error);
    return null;
  });
  const night = world.region === 'acadia';
  // A repeatable humidity volume shared by the sky, the lake reflection and
  // the sunlight crossing the canopy. Keep weather independent of flight RNG.
  function cloudVolume(){
    const size=64,mask=size-1,total=size**3;
    const out=new Uint8Array(total*2),humidity=new Float32Array(total);
    let seed=7613;
    for(let pitch=16;pitch>=1;pitch/=2){
      const field=new Float32Array(total);
      for(let z=0;z<size;z+=pitch)for(let y=0;y<size;y+=pitch)for(let x=0;x<size;x+=pitch){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        field[x+size*(y+size*z)]=(seed/4294967296-.5)*Math.pow(pitch/16,.67);
      }
      // Separable periodic cubic interpolation along each lattice axis.
      for(const step of [1,size,size*size]){
        for(let i=0;i<total;i++){
          const lane=(Math.floor(i/step)&mask),fraction=lane%pitch;
          if(!fraction)continue;
          const lo=i-fraction*step;
          const hi=lo+step*(lane>=size-pitch?pitch-size:pitch);
          const u=fraction/pitch,t=u*u*(3-2*u);
          field[i]=field[lo]*(1-t)+field[hi]*t;
        }
      }
      for(let i=0;i<total;i++)humidity[i]+=field[i];
    }
    // Keep the existing humidity in R. G stores the distance to the nearest
    // rising cell, with periodic neighbours across each face of the volume.
    // The same mip chain now resolves rounded lobes without another sampler.
    const centres=new Float32Array(8**3*3);
    for(let i=0;i<centres.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      centres[i]=.11+.78*seed/4294967296;
    }
    for(let z=0,i=0;z<size;z++)for(let y=0;y<size;y++)for(let x=0;x<size;x++,i++){
      const a=(x+.5)/8,b=(y+.5)/8,c=(z+.5)/8;
      const u=x>>3,v=y>>3,w=z>>3;
      let nearest=1.;
      for(let k=w-1;k<=w+1;k++)for(let j=v-1;j<=v+1;j++)for(let l=u-1;l<=u+1;l++){
        const id=3*((l&7)+8*(j&7)+64*(k&7));
        const dx=a-l-centres[id],dy=b-j-centres[id+1],dz=c-k-centres[id+2];
        nearest=Math.min(nearest,dx*dx+dy*dy+dz*dz);
      }
      out[2*i]=Math.max(0,Math.min(255,128+humidity[i]*186));
      out[2*i+1]=Math.round(255*(1-Math.sqrt(nearest)));
    }
    const tex=new THREE.Data3DTexture(out,size,size,size);
    tex.format=THREE.RGFormat;
    tex.wrapS=tex.wrapT=tex.wrapR=THREE.RepeatWrapping;
    tex.minFilter=THREE.LinearMipmapLinearFilter;tex.magFilter=THREE.LinearFilter;
    tex.generateMipmaps=true;tex.needsUpdate=true;
    return tex;
  }
  const volume=advanced&&THREE.Data3DTexture?cloudVolume():null;
  const mobile=matchMedia('(pointer: coarse)').matches;
  const cloudBase=({acadia:1250,crater:3170,alaska:2690,swiss:2990,yosemite:3540,
    canyon:1920,lofoten:1110,surry:1490,moosehead:1180,winnipesaukee:1450,
    dixville:1570,yellowstone:1860,labrador:1040})[world.region]||2150;
  const windXZ=world.windField.direction;
  const lowLayer={
    valleyVapour:{value:volume},valleyBase:{value:cloudBase},valleySun:{value:world.sunDirection},
    valleyWind:{value:new THREE.Vector2(windXZ.x,windXZ.z)},valleyDrift:{value:0}
  };
  // Each world has its own photographed sky, so the moving layers must leave
  // it visible. clear is humidity withheld from the towers: 0 is a broken
  // overcast (about 70% hidden), 0.4 a few separate fair-weather cumulus.
  // deck is the strength of the thin layer above them. ice adds a high cirrus
  // photograph, only over panoramas that lack cloud of their own: stretched
  // across the others it was a soft grey smear. Shadows on the land keep the
  // unreduced humidity, a soft dapple under scattered cloud. Surry's deck is
  // faint: a heavier one laid a mottled slate wash over its clear sky.
  const weather=({
    yosemite:{clear:.33,deck:.12,ice:.16},swiss:{clear:.36,deck:.10},canyon:{clear:.30,deck:.12},
    winnipesaukee:{clear:.43,deck:.08},dixville:{clear:.38,deck:.12},surry:{clear:.14,deck:.05,ice:.14},
    yellowstone:{clear:.40,deck:.07},moosehead:{clear:.40,deck:.20,tone:.83},alaska:{clear:.28,deck:.20},
    labrador:{clear:.20,deck:.22},lofoten:{clear:.20,deck:.20},crater:{clear:.28,deck:.40},
    acadia:{clear:.34,deck:0}
  })[world.region]||{clear:.20,deck:.30,ice:.24};
  // Horizontal radius of a tower and mean humidity bias. The stable air
  // over the desert leaves windows between large updrafts. Marine banks
  // are lower and broader. Keep the footprint shared by the light pass.
  const [radius,humidityBias]=({
    canyon:[2.32,-.092],swiss:[1.87,-.045],yosemite:[1.94,-.043],
    dixville:[1.54,-.034],yellowstone:[2.25,-.018],surry:[1.82,-.024],
    lofoten:[2.07,-.021],winnipesaukee:[1.82,.012],labrador:[1.73,.027],
    moosehead:[1.64,.018],alaska:[1.51,.036],crater:[1.48,.025],acadia:[1.96,-.052]
  })[world.region]||[1,0];
  const densitySource=volume?`
    uniform highp sampler3D valleyVapour;
    uniform float valleyBase,valleyDrift;
    uniform vec2 valleyWind;
    uniform vec3 valleySun;
    const float bankScale=${radius.toFixed(3)};
    const float humidityBias=${humidityBias.toFixed(3)};
    vec3 bankUV(vec2 p,float h){
      vec2 q=(p-valleyWind*(valleyDrift+h*145.))/(7100.*bankScale);
      // Low-frequency wind shear breaks up repeated banks at long range.
      q+=.063*sin(q.yx*vec2(3.08,2.39)+q*vec2(.58,1.27));
      return vec3(q.x,.24+h*.12,q.y);
    }
    float valleyCover(vec2 point){
      return textureLod(valleyVapour,bankUV(point,.36),.7).r+humidityBias;
    }`:'';
  // Rising lake air builds deeper towers over a relatively low deck.
  // Keep their base locked to the humidity field used by terrain shadows.
  const grazingSun=world.region==='yosemite'||world.region==='lofoten';
  const lakeTowers=world.region==='winnipesaukee';
  // A thinner shelf in cold air and deeper convection over warm land.
  // The same humidity field anchors the cloud and its footprint below.
  const build=({swiss:830,canyon:1230,acadia:420,alaska:760,lofoten:650,
    winnipesaukee:1050,moosehead:880,surry:1190,dixville:830,labrador:810,
    crater:570,yosemite:1070,yellowstone:980})[world.region]||680;
  const billows=volume?densitySource+`
    // Integrate from the flat condensation base to the ragged top. Filter
    // small eddies by the length of the step, especially near the horizon.
    vec3 brokenCumulus(vec3 sky,vec3 ray){
      float rise=valleyBase-cameraPosition.y;
      if(ray.y<.012||rise<=0.)return sky;
      float path=rise/ray.y;
      if(path>29000.)return sky;
      float reach=(1.-smoothstep(13500.,29000.,path))*smoothstep(0.,350.,rise);
      float costheta=max(0.,dot(ray,valleySun));
      float phase=pow(costheta,6.);
      // Sunlight reddens as its path through the air lengthens. Clouds sit
      // above much of that air, so they stay paler than the ground beneath.
      float sunLow=1.-smoothstep(.04,.34,valleySun.y);
      vec3 day=mix(vec3(1.02,1.,.97),vec3(1.15,.83,.60),sunLow);
      float trans=1.;
      vec3 scatter=vec3(0.);
      const int steps=${mobile?11:22};
      const float layerDepth=${build}.;
      float depth=layerDepth/ray.y;
      // Resolve each octave over the actual distance between samples.
      // The high frequencies need wider filtering near the horizon where
      // the view is almost parallel to the cloud base.
      float stride=depth/float(steps);
      float lod=log2(max(.01,stride*64./7100.));
      float mip=clamp(lod+.07,0.,2.85);
      float lobeMip=clamp(lod+1.88,.0,4.35);
      float edgeMip=clamp(lod+3.72,.0,5.4);
      vec2 bottom=cameraPosition.xz+path*ray.xz;
      vec3 axis=vec3(valleySun.x/bankScale,.12*valleySun.y*7100./layerDepth,valleySun.z/bankScale);
      float climb=axis.y/.12;
      // March through the volume in metres. A shallow view should see the
      // front and lit top of a tower, not a stretched copy of its footprint.
      vec3 start=vec3(bottom.x,0.,bottom.y)-vec3(valleyWind.x,0.,valleyWind.y)*valleyDrift;
      vec3 sweep=vec3(depth*ray.x,layerDepth,depth*ray.z);
      sweep.xz-=valleyWind*145.;
      // Across a shell the footprint is angular. Filter the small lobes
      // over this footprint and let their contribution fall with distance.
      // Use a shorter period for cells than for the 7.1 km humidity field.
      // A finer outline repeats 2.78 times per cell in both light passes.
      // Horizontal integration follows the length of a march step.
      // Approximate a pixel cone for the coarse and fine view presets.
      // Limit loss of definition across the face of a distant cloud.
      const float pixelCone=${mobile?'.0032':'.0018'};
      const float cellSpan=3280.;
      float cellMip=clamp(log2(stride*64./(cellSpan*bankScale))-1.24,0.,2.45);
      // Sampling horizontal planes projects repeated stripes near the
      // horizon. Use spherical shells around the eye instead. A geometric
      // progression gives each ray the same count inside the layer.
      float logStep=log(1.+layerDepth/rise)/float(steps);
      // Centre the spacing around the middle distance so climbing through
      // a pass barely shifts samples at the visible cloud face.
      float first=ceil(log(path/3600.)/logStep)*logStep;
      for(int i=0;i<steps;i++){
        float along=3600.*exp(first+float(i)*logStep);
        float h=(along-path)/depth;
        float border=smoothstep(.0,.085,h)*(1.-smoothstep(.82,1.,h));
        vec3 uv=bankUV(bottom+ray.xz*(depth*h),h);
        float field=textureLod(valleyVapour,uv,mip).r;
        // Cumulus grows upward over the moist core. Erode its cap with
        // smaller, wind-sheared eddies, keeping the cool base almost level.
        float envelope=.216*h*h+.11*exp(-23.*h);
        // Broad lifting along the wet side of each cloud cell. Key the
        // updraft to the same field that modulates surface irradiance.
        float front=textureLod(valleyVapour,uv*vec3(1.7,.91,1.7)+vec3(.32,.05,.11),mip+.73).r;
        float push=smoothstep(.21,.68,.62*field+.38*front);
        float coarse=field+.42*(push-.43)+.62*humidityBias-.462-${weather.clear.toFixed(3)}-envelope;
        // Feather the dry boundary so the last fine curls recede
        // continuously even when a sample passes the early exit.
        if(coarse<-.39)continue;
        border*=smoothstep(-.39,-.26,coarse);
        vec3 swirl=uv.zxy*3.64+uv.yzx*.75;
        float detail=textureLod(valleyVapour,swirl,lobeMip).r-.5;
        vec3 displaced=uv.yzx*12.8+swirl+.15*detail;
        float curl=textureLod(valleyVapour,displaced,edgeMip).r-.5;
        // Two radii of rising cells. Bend each outline with the same
        // moving humidity as the rest of the bank. Filter over the step.
        // A gentle warp only. Offsets larger than a lobe drew it into hair.
        vec3 cell=(start+h*sweep)/(cellSpan*vec3(bankScale,1.23,bankScale))+.022*vec3(detail,field,curl);
        float dome=textureLod(valleyVapour,cell,cellMip).g;
        vec3 fringe=cell.yzx*2.78+vec3(.045*curl,.02*field,.03*detail);
        float bead=textureLod(valleyVapour,fringe,cellMip+.84).g;
        // The finest lobes. Turn their lattice off the shells the march samples,
        // or its straight rows read as a weave across the cloud.
        vec3 lace=mat3(.80,.36,-.48,-.60,.48,-.64,0.,.80,.60)*(cell.zxy*8.74+fringe*.54);
        float level=min(4.3,max(cellMip+.72,log2(along*pixelCone*.134)));
        vec2 fold=textureLod(valleyVapour,lace,level).rg-.5;
        float scallop=dot(fold,vec2(.093,.151));
        float draftShape=.47*(dome-.462)+.26*(bead-.462)+scallop;
        float full=coarse+.15*detail+.075*curl+1.24*draftShape-.027;
        float towerHeight=.29+.64*push+.174*detail;
        full-=.36*smoothstep(towerHeight-.15,towerHeight+.045,h);
        // Water cloud ends sharply where the air turns dry.
        float density=border*smoothstep(-.028,.148,full);
        if(density<.001)continue;
        // Three distances on the way to the sun. A bulging foreground
        // lobe can receive direct light while a hollow behind it is dark.
        // Follow the rising light ray beyond the cloud cap. The cloud
        // above a lobe can be thinner than the layer facing the camera.
        vec3 probe=h+climb*vec3(.019,.071,.166);
        vec3 profile=.246*probe*probe+.11*exp(-23.*probe);
        float lip=textureLod(valleyVapour,uv+axis*.019,mip).r;
        float fine=textureLod(valleyVapour,swirl+axis.zxy*.069+axis.yzx*.014,lobeMip).r;
        float mid=textureLod(valleyVapour,uv+axis*.071,mip+.26).r;
        float farCloud=textureLod(valleyVapour,uv+axis*.166,mip+.6).r;
        vec3 sunStep=(98./cellSpan)*valleySun/vec3(bankScale,1.23,bankScale);
        vec3 probeCell=cell+sunStep;
        float domeSun=textureLod(valleyVapour,probeCell,cellMip).g;
        float beadSun=textureLod(valleyVapour,fringe+2.78*sunStep.yzx,cellMip+.84).g;
        // Fine lobes are shaded one by one only up the towers. Along the flat
        // base the same shading turned into speckle.
        vec2 litFold=textureLod(valleyVapour,lace+sunStep.zxy*3.96,level).rg-.5;
        // Overhead, where a texel spans several pixels, they are shaded as well.
        float magnified=smoothstep(2.5,5.5,cellSpan*bankScale/640.*exp2(level)/(along*pixelCone));
        float relit=mix(scallop,dot(litFold,vec2(.093,.151)),max(.8*smoothstep(.12,.6,h),magnified));
        float rimShape=.47*(domeSun-.462)+.26*(beadSun-.462)+relit;
        // Thinned towers shade themselves less, or only their dark cores remain.
        float towerHumidity=humidityBias-${(.45*weather.clear).toFixed(3)};
        float shade=max(0.,lip+towerHumidity+.21*(fine-.5)-.51-profile.x+rimShape);
        shade+=.96*max(0.,mid+towerHumidity-.50-profile.y)+.64*max(0.,farCloud+towerHumidity-.52-profile.z);
        // A narrow probe sees light through the sunward edge of a tower.
        // The longer probes still shadow concave pockets below its cap.
        float sunlight=max(0.,full-lip-towerHumidity-.21*(fine-.5)+.51+profile.x-rimShape);
        float crest=smoothstep(.005,.165,sunlight)*smoothstep(-.055,.104,full);
        float cavity=smoothstep(.012,.24,mid+.14*domeSun-field);
        float direct=exp(-shade*6.4-.52*density-.80*cavity);
        float rim=smoothstep(.014,.16,full-shade*.38)*(1.-smoothstep(.06,.32,shade));
        float silver=pow(costheta,28.)*(.37+1.58*rim);
        // A shaded base still sees blue sky around it and lit ground below.
        // In photographs it is a soft blue grey, a quarter to a half as bright
        // as the sunlit flank, never near black.
        vec3 ambient=mix(vec3(.19,.22,.29),vec3(.35,.42,.55),h);
        ambient=mix(ambient,ambient*vec3(1.10,.93,.92),sunLow*.7);
        // Where the sun reaches, its own colour must show over the skylight.
        vec3 source=ambient*(1.06-.46*direct)+day*(.46+.34*phase+.50*rim+.7*silver)*direct;
        float exposure=smoothstep(.048,.58,h+.21*detail);
        float skylight=.48+.52*exposure;
        source*=mix(vec3(.86,.89,.95),vec3(1.02,1.01,1.),skylight*direct);
        source+=day*(.14+.55*phase)*crest*exp(-3.1*shade);
        ${night?`
        // Moonlit fringes against the aurora, cool shadow on the underside.
        source*=vec3(.019,.036,.073)*(.36+1.93*phase);
        source+=vec3(.001,.004,.004)*exposure;`:''}
        // Multiple scattering around the sunward edges of each cell.
        float relief=smoothstep(-.068,.128,draftShape-rimShape);
        float cap=smoothstep(.16,.64,h);
        vec3 bounce=mix(vec3(.30,.36,.47),day,.24+.55*relief);
        source+=bounce*((.030+.140*relief+.120*cap)*exp(-3.75*shade))*${night?'.014':'1.'};
        // Scattering evens out light inside a water cloud. Keep the contrast
        // between neighbouring lobes small or the bank looks dabbed on.
        source*=clamp(.87+.24*relief+.22*draftShape,.82,1.16);
        // Preserve colour where direct and multiply scattered light meet.
        float peak=max(source.r,max(source.g,source.b));
        float excess=max(0.,peak-.76-.17*phase);
        source*=1.-excess*excess/((.54+excess)*max(.1,peak));
        // Thick enough to hide its own depth, or the towers show as rays.
        float integral=1.-exp(-density*12.*along*logStep/depth*(1.42-.61*ray.y));
        scatter+=source*(integral*trans);
        trans*=1.-integral;
        if(trans<.018)break;
      }
      float optical=smoothstep(.033,.158,ray.y)*reach;
      optical*=1.-.85*smoothstep(.988,1.,costheta);
      // Keep fine structure and the local ambient hue of the sky behind
      // the translucent fringes. Opaque cores contribute their own light.
      float key=dot(sky,vec3(.23,.62,.15));
      vec3 reflected=mix(vec3(1.),sky/max(.078,key),.32);
      // tone dims the lit cloud under a panorama whose own sky is dim.
      scatter*=mix(vec3(1.),clamp(reflected,vec3(.67),vec3(1.24)),.45)*${(weather.tone||1).toFixed(2)};
      return mix(sky,sky*trans+scatter,optical*${night?'.67':world.region==='crater'?'.47':'.92'});
    }
  `:'';
  // The night sky exits early but shares the air volume with the display pass.
  if(volume)world.flightAir={densitySource,lowLayer,mobile,night};
  if (night) return installCirrus(await cirrusImage);
  // Layer height in survey coordinates, pattern span, cloud threshold, shadow
  // strength, upper-wind multiplier, and elongation across the prevailing wind.
  const profiles = {
    yellowstone:   [2230, 4740, .55, .27, 2.35, .92],
    dixville:      [1710, 4070, .63, .36, 2.1, .86],
    labrador:      [1390, 4350, .49, .44, 2.45, .78],
    alaska:        [4800, 4700, .43, .34, 2.6, .87],
    swiss:         [3400, 4800, .50, .44, 2.7, .93],
    canyon:        [2650, 5700, .62, .46, 2.9, .78],
    yosemite:      [4050, 5100, .54, .44, 2.6, .96],
    crater:        [3670, 5400, .50, .48, 2.6, .86],
    lofoten:       [1390, 4000, .46, .51, 3.4, .61],
    milford:       [2670, 11800, .51, .37, 2.9, .86],
    winnipesaukee: [1670, 4250, .49, .40, 2.1, .91],
    moosehead:     [1640, 3850, .45, .43, 2.0, .86],
    surry:         [1830, 6300, .58, .15, 1.8, .89]
  };
  const [height, span, threshold, strength, upperWind, width] = profiles[world.region] ||
    [(world.waterLevel ?? world.spawn.y) + 1600, 4400, .49, .43, 2.5, .85];
  const field = world.windField;
  const lakePanorama = world.region === 'moosehead';
  const photographedDeck = lakePanorama || !!world.cloudDensityMap;
  // The low Yosemite sun crosses a long column through the cloud deck.
  // Its surface shadow samples the integrated density from that same field.
  // Surry's panorama is a featureless haze. Borrow photographed cumulus for
  // it alone. Over any other world the same bank would make two skies alike.
  async function upperClouds(){
    if(!volume||world.region!=='surry'||typeof document==='undefined')return null;
    let tex;
    try{
      tex=await loader.loadAsync('atlas-moosehead-sky.webp');
      const canvas=document.createElement('canvas'),src=tex.image;
      canvas.width=mobile?1792:3328;canvas.height=canvas.width/4;
      const g=canvas.getContext('2d');
      g.imageSmoothingQuality='high';
      g.drawImage(src,0,0,src.width,src.height*.5,0,0,canvas.width,canvas.height);
      tex.image=canvas;tex.colorSpace=THREE.SRGBColorSpace;tex.wrapS=THREE.RepeatWrapping;
      tex.needsUpdate=true;
      return tex;
    }catch(error){
      tex?.dispose();
      console.warn('Aerie kept the regional sky without the upper bank.',error);
      return null;
    }
  }
  const [ice, texture, penumbraImage,altocumulus] = await Promise.all([
    cirrusImage, lakePanorama ? world.skyTexture : loader.loadAsync(world.cloudDensityMap || 'cloud-field.png'),
    world.region === 'yosemite' ? loader.loadAsync('yosemite-cloud-penumbra.webp') : null,
    upperClouds()
  ]);
  if(!ice)altocumulus?.dispose();
  const moveCirrus = installCirrus(ice,altocumulus);
  const penumbra = penumbraImage ? {value:penumbraImage} : null;
  if(penumbra)penumbra.value.wrapS=penumbra.value.wrapT=THREE.RepeatWrapping;
  if (!lakePanorama) texture.wrapS = THREE.RepeatWrapping;
  if (!photographedDeck) texture.wrapT = THREE.RepeatWrapping;
  const uniforms = {
    cloudField: {value:texture}, cloudHeight: {value:height}, cloudSpan: {value:span},
    cloudThreshold: {value:threshold}, cloudStrength: {value:strength}, cloudWidth: {value:width},
    cloudSun: {value:world.sunDirection}, cloudDirection: {value:new THREE.Vector2(field.direction.x,field.direction.z)},
    cloudTravel: {value:0}, cloudSeed: {value:new THREE.Vector2(.19*field.phase,.37*field.phase)}
  };
  // Project the moving sky onto land and water. A separately graded sky can supply its own cloud-density map.
  const deckCoordinates = photographedDeck ? `
    uniform vec3 cloudAnchor;
    vec3 deckDirection(vec2 p) {
      // A finite panorama cannot cover tens of kilometres of flat sky. Keep
      // short-range parallax at launch and progressively follow the observer
      // across remote bays. Terrain, the water mirror and sky use one origin.
      vec2 travel=cameraPosition.xz-cloudAnchor.xz;
      float extent=length(travel);
      float offset=mix(min(extent,1800.),480.,smoothstep(1800.,7200.,extent));
      vec2 origin=cameraPosition.xz-travel*(offset/max(.001,extent));
      return normalize(vec3(p.x-origin.x,cloudHeight-cloudAnchor.y,p.y-origin.y));
    }
    vec2 deckUV(vec3 ray) {
      return vec2(.5+atan(ray.z,ray.x)*.15915494,.5+asin(clamp(ray.y,-1.,1.))*.31830989);
    }
    vec3 deckSample(sampler2D panorama,vec2 p) {
      // Exchange wind-advected cloud fields over many minutes. Both samples
      // coincide continuously at each wrap, including on hours-long flights.
      const float span=13800.;
      float phase=mod(cloudTravel/span,1.);
      vec2 a=p-cloudDirection*(phase*span);
      vec2 b=a+cloudDirection*span;
      return mix(texture2D(panorama,deckUV(deckDirection(a))).rgb,
                 texture2D(panorama,deckUV(deckDirection(b))).rgb,smoothstep(.20,.90,phase));
    }
  ` : '';
  if (photographedDeck) {
    uniforms.cloudAnchor = {value:new THREE.Vector3(world.spawn.x,world.spawn.y,world.spawn.z)};
  }
  const cloudSampling = `
    uniform sampler2D cloudField;
    uniform vec3 cloudSun;
    uniform vec2 cloudDirection, cloudSeed;
    uniform float cloudHeight, cloudWidth, cloudSpan, cloudThreshold, cloudStrength, cloudTravel;
    ${deckCoordinates}
    ${!photographedDeck?`vec4 deckLookup(vec2 uv,float mip){
      return ${advanced?'textureLod(cloudField,uv,mip)':'texture2D(cloudField,uv)'};
    }`:''}
    float cloudDensity(vec2 p){
      ${photographedDeck ? `
      ${lakePanorama?`vec3 sky=deckSample(cloudField,p);
      return smoothstep(.36,.91,(sky.r+.75*sky.g)/(1.75*max(.015,sky.b)));`:'return deckSample(cloudField,p).r;'}
      ` : `
      vec2 crosswind=vec2(-cloudDirection.y,cloudDirection.x);
      vec2 coord=vec2(dot(p,cloudDirection)-cloudTravel,dot(p,crosswind)*cloudWidth)/cloudSpan;
      coord+=cloudSeed;
      return texture2D(cloudField,coord).r+.45*(texture2D(cloudField,mat2(.347,.221,-.221,.347)*coord).r-.5);`}
    }
    float cloudCover(float density){return smoothstep(cloudThreshold-.115,cloudThreshold+.145,density);}
  `;
  // Deriving position from clip X/Y/W preserves skinned feathers, instanced
  // foliage, camera-facing cards and meshes animated in custom vertex shaders.
  const worldPosition = `
    vec2 viewXY=(gl_Position.xy+projectionMatrix[2].xy*gl_Position.w)/vec2(projectionMatrix[0].x,projectionMatrix[1].y);
    vec3 cloudWorld=cameraPosition+vec3(viewXY,-gl_Position.w)*mat3(viewMatrix);
  `;
  const brokenLight=['yosemite','lofoten','yellowstone'].includes(world.region);
  // At low sun, light traverses a long path through the lifted deck.
  // Retain the low inversion model in the three enclosed valleys.
  const slantLight=!!volume&&!brokenLight&&!night&&world.region!=='milford';
  // Light through a gap takes the colour of the sun that the sky shows: amber
  // when it is low, only slightly warm when it is high.
  const lowShare=1-Math.min(1,Math.max(0,(world.sunDirection.y-.07)/.27));
  const gapLight=(low,high)=>'vec3('+low.map((v,i)=>(high[i]+(v-high[i])*lowShare).toFixed(3)).join(',')+')';
  // Clear dusk over Reine. An amber break at full strength turns olive shrubs rust.
  const clearDusk=world.region==='lofoten';
  const linearGap=clearDusk?'vec3(2.100,1.750,1.300)':gapLight([4.52,2.87,1.36],[2.9,2.5,1.85]);
  const srgbGap=clearDusk?'vec3(.900,.750,.550)':gapLight([2.05,1.42,.66],[1.32,1.20,.95]);
  const projectedCover = `
    float belowCloud=cloudHeight-cloudWorld.y;
    vec2 onDeck=cloudWorld.xz+cloudSun.xz*(max(0.,belowCloud)/max(.15,cloudSun.y));
    float shade=cloudCover(cloudDensity(onDeck))*smoothstep(0.,140.,belowCloud);
    ${world.region==='milford'?`// A deep maritime cloud casts a broad penumbra at the low sun angle.
    // Integrate through its thickness instead of projecting its fine underside
    // onto kilometres of steep terrain as a repeating row of dark stripes.
    vec2 fjordCloudShear=cloudSun.xz*1110.,fjordCrossLight=vec2(-cloudSun.z,cloudSun.x)*340.;
    float broad=(2.*cloudDensity(onDeck)+cloudDensity(onDeck+fjordCloudShear)+cloudDensity(onDeck-fjordCloudShear)
                  +cloudDensity(onDeck+fjordCrossLight)+cloudDensity(onDeck-fjordCrossLight))/6.;
    shade=smoothstep(.25,.78,broad)*smoothstep(0.,240.,belowCloud);`:''}
    float distanceFade=1.-.72*smoothstep(4200.,21000.,length(cloudWorld-cameraPosition));
    cloudShade=shade*cloudStrength*distanceFade;
    ${volume?`
    float deckDistance=max(0.,valleyBase+150.-cloudWorld.y);
    vec2 valleyFoot=cloudWorld.xz+valleySun.xz*(deckDistance/max(.11,valleySun.y));
    float beneath=smoothstep(0.,320.,deckDistance)*distanceFade;
    ${brokenLight?`{
    // Trace both sides of the lower deck along the sun direction.
    // A warm opening through the cloud illuminates the entire scene.
    vec2 skew=valleySun.xz*(90./max(.13,valleySun.y));
    float facing=textureLod(valleyVapour,bankUV(valleyFoot-skew,.16),.9).r+humidityBias;
    float cap=textureLod(valleyVapour,bankUV(valleyFoot+skew,.62),.85).r+humidityBias;
    float bankShadow=smoothstep(.392,.642,.52*valleyCover(valleyFoot)+.26*facing+.22*cap);
    ${grazingSun?`
    // The edge of a break sees across the bank along the solar azimuth.
    // Light the slope, its trees and its reflection from the same opening.
    float outer=textureLod(valleyVapour,bankUV(valleyFoot+2.1*skew,.83),1.2).r+humidityBias;
    float slot=smoothstep(.43,.68,.54*cap+.27*outer+.19*facing);
    float shadeBand=.57*bankShadow+.43*slot;
    cloudShade=clamp(.56*cloudShade+(1.26*shadeBand-.61)*beneath,-.48,.71);`:`
    cloudShade=clamp(.77*cloudShade+(.94*bankShadow-.41)*beneath,-.39,.66);`}
    }`:`
    ${slantLight?`{
    vec2 shear=valleySun.xz*(${lakeTowers?'215.':'122.'}/max(.14,valleySun.y));
    float rising=textureLod(valleyVapour,bankUV(valleyFoot-shear,.11),1.).r+humidityBias;
    float falling=textureLod(valleyVapour,bankUV(valleyFoot+shear,.70),1.).r+humidityBias;
    float cover=.40*valleyCover(valleyFoot)+.30*(rising+falling);
    float opacity=smoothstep(.36,.645,cover);
    cloudShade=clamp(.72*cloudShade+(.84*opacity-.38)*beneath,-.36,.61);
    }`:`
    float sunbreak=smoothstep(.36,.76,valleyCover(valleyFoot));
    cloudShade=.82*cloudShade+(.49*sunbreak-.19)*beneath;`}`}
    // Smaller lobes on the underside cut a ragged penumbra into broad
    // openings. Keep the additional contrast away from the horizon.
    vec3 lipUV=bankUV(valleyFoot,.22);
    vec3 edgeUV=vec3(mat2(2.14,1.48,-1.48,2.14)*lipUV.xz,.31);
    float cloudRim=textureLod(valleyVapour,edgeUV.xzy,.88).r;
    float penumbra=1.-smoothstep(.15,.48,abs(cloudShade));
    // The same wind and footprint used for the towers overhead give a
    // connected bright flank and shadowed flank to smaller hillside folds.
    vec2 towerFoot=(valleyFoot-valleyWind*valleyDrift)/1750.;
    float tower=textureLod(valleyVapour,vec3(mat2(.78,.626,-.626,.78)*towerFoot,.386),.82).r;
    // Partial direct light between the cells reaches the ground through
    // a penumbra. The filtered footprint stays wider than a terrain quad.
    float cloudWindow=smoothstep(.30,.72,tower);
    float shoulders=(cloudRim-.50)*.94+(cloudWindow-.5)*.69;
    cloudShade=clamp(cloudShade+shoulders*penumbra*beneath,-.49,.66);`:''}
  `;
  // Shallow, broken inversion in the valley bottom. Clip the segment first:
  // clear ridgelines and the near field never receive a full-screen veil.
  // Use the same advected humidity for the lake mirror and the real view.
  const inversion=({yosemite:[1190,1430],lofoten:[30,240],yellowstone:[108,152]})[world.region];
  const valleyMist=inversion?`
    {
      const float floorY=${inversion[0]}.;
      const float capY=${inversion[1]}.;
      float dy=abs(ray.y)<.0001?(ray.y<0.?-.0001:.0001):ray.y;
      float t0=(floorY-cameraPosition.y)/dy,t1=(capY-cameraPosition.y)/dy;
      float entry=max(70.,min(t0,t1)),exitT=min(min(span,5300.),max(t0,t1));
      if(exitT>entry){
        const int slices=${mobile?4:7};
        float stride=(exitT-entry)/float(slices);
        float accum=0.,light=0.;
        for(int j=0;j<slices;j++){
          float along=entry+(float(j)+.5)*stride;
          vec3 p=cameraPosition+along*ray;
          float h=(p.y-floorY)/(capY-floorY);
          vec2 lee=p.xz-valleyWind*(valleyDrift*.29+h*94.);
          vec3 uv=vec3(lee.x,322.+p.y*.84,lee.y)/2950.;
          float mip=clamp(log2(stride/122.),0.,2.4);
          float broad=textureLod(valleyVapour,uv,mip).r;
          float curl=textureLod(valleyVapour,uv.yzx*3.04+uv*.6,mip+.38).r;
          float moisture=broad+.51*(curl-.5)-.19*h*h;
          float bank=smoothstep(.376,.637,moisture);
          float drop=smoothstep(0.,.16,h)*(1.-smoothstep(${world.region==='yosemite'?'.14,.46':'.53,1.'},h));
          float amount=bank*drop*smoothstep(138.,475.,along);
          accum+=amount;
          light+=amount*(.48+.39*h+.28*curl);
        }
        // The fjord stays clear enough to show its walls and its own colour.
        float opacity=${world.region==='lofoten'?'.24':world.region==='yosemite'?'.40':'.56'}*(1.-exp(-accum*stride*${world.region==='yellowstone'?'.0033':'.0027'}));
        vec3 tint=mix(vec3(.31,.43,.55),vec3(.97,.75,.57),.15+.73*max(0.,dot(ray,valleySun)));
        airLight.rgb=mix(airLight.rgb,tint*(light/max(.001,accum)),opacity);
        airLight.a=mix(airLight.a,1.,opacity);
      }
    }`:'';
  // Integrate the projected cloud cover between viewer and surface.
  const pathLight=volume?`
    {
      vec3 viewPath=cloudWorld-cameraPosition;
      float span=length(viewPath);
      vec3 ray=viewPath/max(.001,span);
      float nearFade=smoothstep(155.,980.,span);
      airLight=vec4(0.);
      if(nearFade>0.&&deckDistance>0.){
        float path=min(4800.,span);
        vec2 axis=valleySun.xz/max(.11,valleySun.y);
        vec2 foot=cameraPosition.xz+axis*(valleyBase+150.-cameraPosition.y);
        vec2 dv=path*(ray.xz-ray.y*axis);
        float fraction=0.,openSky=0.;
        const int steps=${mobile?'3':'5'};
        for(int i=0;i<steps;i++){
          float t=(float(i)+.5)/float(steps);
          vec2 uv=foot+dv*t;
          float gap=1.-smoothstep(.36,.69,valleyCover(uv));
          float clearPath=sunInAir(cameraPosition+ray*(path*t));
          fraction+=clearPath*gap;
          openSky+=clearPath;
        }
        fraction/=float(steps);
        openSky/=float(steps);
        float cosine=max(.0,dot(ray,valleySun));
        float forward=pow(cosine,5.);
        float low=1.-smoothstep(.06,.42,valleySun.y);
        vec3 beam=mix(vec3(.96,.93,.85),vec3(1.,.64,.30),low);
        float column=(1.-exp(-path*.000039))*nearFade*smoothstep(.0,320.,deckDistance);
        // In a mountain's shadow even a break in the cloud returns only
        // cool skylight. A low sun warms the air along unobstructed paths.
        vec3 diffuse=mix(vec3(.157,.265,.476),vec3(.28,.376,.518),openSky);
        vec3 scatter=mix(diffuse,beam*(.68+1.16*forward),fraction);
        float shaft=fraction*forward*low;
        airLight=vec4((scatter+beam*(.24*shaft))*column,column);
        // Broad indirect daylight from the open hemisphere separates
        // shaded rock, foliage and shoreline without lifting the horizon.
        float indirect=clamp(.62*(1.-openSky)+.56*(1.-fraction),0.,1.);
        float bounce=nearFade*(1.-smoothstep(4300.,10500.,span));
        // Scattered light follows the length of the lit column. Keep the
        // far side of a ridge cool and the sun-facing path warm.
        float horizon=1.-smoothstep(.03,.42,abs(ray.y));
        float clear=clamp(.22+.78*fraction,0.,1.);
        vec3 tint=mix(vec3(.57,.73,1.04),vec3(1.06,.97,.85),clear);
        airLight.rgb*=mix(tint,vec3(1.),.48*forward);
        airLight.rgb+=vec3(.109,.195,.332)*column*indirect*bounce;
        airLight.rgb+=beam*column*forward*clear*horizon*(.43+.71*low);
        // Retain the sunlit faces in a dark valley. On the shaded side
        // preserve indirect light instead of multiplying two deep shadows.
        cloudShade=mix(cloudShade,cloudShade*.55,nearFade*(1.-openSky));
        // The regional photographs already contain distant air. At the
        // horizon only the surface fraction can receive a passing shadow.
        cloudShade*=1.-.46*smoothstep(2900.,14100.,span);
        float groundPath=smoothstep(360.,2780.,span)*(1.-smoothstep(3800.,14500.,span));
        float crossSun=1.-forward;
        vec3 away=vec3(.090,.183,.349);
        vec3 litAir=mix(away,beam*(.63+.76*forward),fraction);
        airLight.rgb=mix(airLight.rgb,column*litAir,groundPath*(.66+.28*crossSun));
      }
      ${valleyMist}
    }
  `:'';
  // Wind shears the tops of the same clouds that shade the ground. March a
  // shallow column with a rounded top and nearly level condensation surface.
  // The two finer scales travel with the front; no camera-space dithering.
  const coverSky = (linearOutput,inside=false) => `
    vec3 cloudRay = ${inside?'sight':'normalize(ray)'};
    float headroom = cloudHeight - cameraPosition.y;
    if (headroom > 0. && cloudRay.y > .025) {
      vec2 across = vec2(-cloudDirection.y,cloudDirection.x);
      mat2 windBasis = mat2(cloudDirection.x,across.x*cloudWidth,cloudDirection.y,across.y*cloudWidth)/cloudSpan;
      float path = headroom/cloudRay.y;
      vec2 entry = cameraPosition.xz + path*cloudRay.xz;
      vec2 startUV = windBasis*entry - vec2(cloudTravel/cloudSpan,0.) + cloudSeed;
      vec2 slant = windBasis*(cloudRay.xz*(177./max(.23,cloudRay.y)) + cloudDirection*46.);
      vec2 lightUV = windBasis*cloudSun.xz;
      float intoSun = max(0.,dot(cloudRay,cloudSun));
      float forward = pow(intoSun,6.);
      float late = 1.-smoothstep(.08,.37,cloudSun.y);
      float golden = late*(.46+.54*forward);
      vec3 shadeColor = mix(vec3(.22,.27,.36),vec3(.28,.26,.31),golden);
      vec3 rimColor = mix(vec3(1.02,1.0,.97),vec3(1.15,.85,.63),golden);
      // A wider weather cell interrupts the repeating field. Average its
      // slow variation once near the middle of the column.
      float cell = texture2D(cloudField,mat2(.347,.221,-.221,.347)*(startUV+slant*.5)).r-.5;
      // Small eroded edges ride the existing broken deck. Use the
      // advected entry coordinates for both sides of each sun probe.
      // Sampling a view-dependent mean depth would stretch filaments
      // across the gap between two separate clouds.
      mat2 lobeBasis=mat2(4.2,-3.3,3.3,4.2);
      vec2 grainUV=mat2(28.,17.,-17.,28.)*startUV;
      // Filter the thin deck along the ray as well as across a pixel.
      // At a shallow elevation the gap between layers is wider than a
      // texel. Filter across that gap to avoid visible parallel contours.
      const float deckSteps=${mobile?'7.':'11.'};
      const float mapSize=${Number(texture.image?.width||1024).toFixed(1)};
      float stride=length(slant)/deckSteps;
      float px=${advanced?'max(length(dFdx(startUV)),length(dFdy(startUV)))':'stride'};
      float deckMip=log2(max(1.,mapSize*max(px,.78*stride)));
      float puffMip=log2(max(1.,mapSize*max(5.34*px,3.9*stride)));
      float grain=texture2D(cloudField,grainUV).r-.5;
      float litGrain=texture2D(cloudField,grainUV+mat2(28.,17.,-17.,28.)*(lightUV*13.)).r-.5;
      vec3 radiance = vec3(0.);
      float transmittance = 1.;
      for (int layer=0;layer<${mobile?7:11};layer++) {
        float h = (float(layer)+.5)/deckSteps;
        vec2 uv = startUV + h*slant;
        float bank = deckLookup(uv,deckMip).r+.45*cell;
        vec2 eddy = lobeBasis*uv + h*vec2(.04,.015);
        float curls = deckLookup(eddy,puffMip).r - .5;
        float rip = texture2D(cloudField,startUV*23.3 + h*vec2(.15,-.14)).r - .5;
        float profile = .253*h*h + .11*exp(-19.*h);
        float bulge = smoothstep(.045,.32,curls+.34*rip);
        profile -= .092*bulge*h;
        float depth = bank - cloudThreshold + .43*curls + .177*rip - profile;
        depth+=.105*grain;
        float density = smoothstep(-.026,.158,depth);
        // Sunlit margins stay translucent. A column of water between a
        // sample and the sun cools and darkens the cloud base.
        float sunBank = deckLookup(uv + lightUV*124.,deckMip).r+.45*cell;
        float sunCurl=deckLookup(eddy+lobeBasis*(lightUV*52.),puffMip).r-.5;
        float shadow = max(0.,sunBank - cloudThreshold - profile + .052 + sunCurl*.26);
        float face=smoothstep(.018,.21,curls-sunCurl+.36*(grain-litGrain));
        float margin=(1.-smoothstep(.18,.44,depth))*face;
        float direct = exp(-shadow*6.8 - density*.82);
        float edge = clamp(.54 + 3.3*(bank-sunBank)+.62*curls,0.,1.);
        vec3 scatter = mix(shadeColor*(.81+.32*h),rimColor,
                         clamp(direct*(.68+.56*edge+.28*forward)+.095*edge+.26*margin,0.,1.));
        float transmit = exp(-density*(.47-.21*cloudRay.y)*7./deckSteps);
        radiance += (1.-transmit)*transmittance*scatter;
        transmittance *= transmit;
      }
      float distanceFade = smoothstep(.025,.158,cloudRay.y)*exp(-path/21400.)*smoothstep(0.,190.,headroom);
      float amount = mix(.22,1.,smoothstep(.09,.45,cloudRay.y))*distanceFade*(1.-.85*smoothstep(.977,.999,intoSun))*
        ${weather.deck.toFixed(2)};
      vec3 plate = ${inside?'lit':linearOutput ? 'gl_FragColor.rgb' : 'pow(max(vec3(0.),gl_FragColor.rgb),vec3(2.2))'};
      vec3 weatherLight = plate*(1.-amount*(1.-transmittance)) + amount*radiance;
      ${inside?'lit':'gl_FragColor.rgb'} = ${linearOutput ? 'weatherLight' : 'pow(max(vec3(0.),weatherLight),vec3(1./2.2))'};
    }
  `;
  // Three's built-ins and the survey materials all finish with main(). Keep
  // earlier return/discard paths, material light hooks and their cache keys.
  function appendMain(source, addition) {
    const start=source.search(/void\s+main\s*\(/);
    const opening=source.indexOf('{',start);
    let depth=1, i=opening+1;
    for(;i<source.length && depth;i++){
      if(source[i]==='{')depth++;
      else if(source[i]==='}')depth--;
    }
    return source.slice(0,i-1)+'\n'+addition+'\n'+source.slice(i-1);
  }
  // Project photographed ice filaments onto a high layer in survey coordinates.
  // Shore reflections use their own camera position and see the same cloud bank.
  function installCirrus(image,bank=null) {
    if (!image) return elapsed => {lowLayer.valleyDrift.value=elapsed*world.windField.advection*1.82;};
    image.wrapS = image.wrapT = THREE.RepeatWrapping;
    const sky = scene.children.find(object => object.renderOrder === -1000).material;
    // The Winnipesaukee panorama keeps the ghost of a removed foreground
    // object, seven degrees wide, standing on its horizon. Cover it by joining
    // the sky on its two sides: a copy from one side left a straight edge.
    if(world.region==='winnipesaukee'){
      const photo='gl_FragColor=vec4(texture2D(map,uv).rgb,1.);';
      if(!sky.fragmentShader.includes(photo))console.warn('Aerie could not cover the mark on the Winnipesaukee horizon.');
      sky.fragmentShader=sky.fragmentShader.replace(photo,photo+`
        float ghost=(1.-smoothstep(.012,.022,abs(uv.x-.133)))*(1.-smoothstep(.523,.548,uv.y));
        vec3 beside=mix(texture2D(map,vec2(.110,uv.y)).rgb,texture2D(map,vec2(.156,uv.y)).rgb,smoothstep(.112,.154,uv.x));
        gl_FragColor.rgb=mix(gl_FragColor.rgb,beside,ghost);`);
    }
    const wind = world.windField;
    const span = 43000; // metres along wind per repeat of the photographed field
    const offset = new THREE.Vector2(.37 * wind.phase, .61 * wind.phase);
    const sun = scene.children.find(object => object.isDirectionalLight);
    Object.assign(sky.uniforms, lowLayer, {
      cirrusMap: {value:image}, cirrusOffset: {value:offset},
      cirrusWind: {value:new THREE.Vector2(wind.direction.x, wind.direction.z)},
      cirrusHeight: {value:9000 - (world.altitudeOffset || 0)},
      cirrusSun: {value:world.sunDirection}, cirrusLight: {value:sun.color},
      cirrusDensity: {value:night ? .34 : weather.ice||0}
    });
    if(bank)sky.uniforms.cloudStructure={value:bank};
    const source = sky.fragmentShader;
    const output = '#include <colorspace_fragment>';
    const linear = source.includes(output);
    const apply = 'gl_FragColor.rgb = scatterCirrus(gl_FragColor.rgb, normalize(ray));';
    // Local weather inserts the rainbow, fog and storm shelf at this marker.
    // Composite the high layer behind them and before the sky's output transform.
    const marker = source.includes(precipitation) ? precipitation : linear ? output : 'if(linearOutput){';
    const composed = source.includes(marker) ? source.replace(marker, apply + '\n' + marker) : appendMain(source, apply);
    sky.fragmentShader = `
      ${billows}
      ${bank?'uniform sampler2D cloudStructure;':''}
      uniform sampler2D cirrusMap;
      uniform vec2 cirrusWind, cirrusOffset;
      uniform vec3 cirrusSun, cirrusLight;
      uniform float cirrusHeight, cirrusDensity;
      vec3 scatterCirrus(vec3 background, vec3 sight) {
        float height = cirrusHeight - cameraPosition.y;
        if (sight.y <= .025 || height <= 0.) return background;
        // Intersection with a thin spherical layer above a locally flat map.
        // The curvature term keeps the projected distance finite at the horizon.
        float path = 2. * height / (sight.y + sqrt(sight.y * sight.y + 2. * height / 6371000.));
        vec2 point = cameraPosition.xz + sight.xz * path;
        vec2 crosswind = vec2(-cirrusWind.y, cirrusWind.x);
        vec2 uv = vec2(dot(point, cirrusWind) / ${span}.0, dot(point, crosswind) / 31500.) + cirrusOffset;
        // Turbulence folds the ice as it falls. Without it the photographed
        // field stretches into straight, parallel streaks near the horizon.
        vec2 eddies = vec2(texture2D(cirrusMap, uv * 2.0 + vec2(.17, .59)).r,
          texture2D(cirrusMap, uv.yx * 5.0 + vec2(.73, .11)).r) - .5;
        uv += eddies.x * vec2(.030, -.052) + eddies.y * vec2(-.021, .044);
        float ice = texture2D(cirrusMap, uv).r;
        float horizon = smoothstep(.025, .16, sight.y);
        // Integer harmonic keeps the ice continuous when wind travel wraps.
        float filaments = .62*texture2D(cirrusMap,uv*3.+vec2(.41,.23)).r+.38*texture2D(cirrusMap,uv.yx*9.+vec2(.07,.67)).r;
        float crystal = smoothstep(.09,.92,ice*(.75+.5*filaments));
        float column = mix(ice,crystal,.74) * horizon * cirrusDensity / (.58 + .42 * sight.y);
        float forwardLight = pow(max(0., dot(sight, cirrusSun)), 4.);
        vec3 skyLight = ${linear ? 'background' : 'pow(max(background, vec3(0.)), vec3(2.2))'};
        ${night ? `
        // Folded arcs in the upper atmosphere, behind both cloud layers.
        // Work in sky directions so the folds stay fixed during a bank.
        vec2 az = sight.xz/max(length(sight.xz),.001);
        float drift = cirrusOffset.x*6.28318531;
        float bend = dot(az,vec2(.83,.56)) + .16*sin(7.*az.y + drift);
        vec3 bareSky = skyLight;
        float fold = bend + .063*sin(14.*bend + drift) + .022*sin(31.*bend);
        float base = .126 + .036*sin(fold*6.) + .018*cos(fold*16.);
        float altitude = sight.y - base;
        float rayBand = fold + altitude*.16;
        float strands = texture2D(cirrusMap,vec2(rayBand*.63, .16)).r;
        float fine = texture2D(cirrusMap,vec2(rayBand*2.5, .73)).r;
        float lower = smoothstep(-.033,.018,altitude)*exp(-max(0.,altitude)*14.);
        float upper = smoothstep(-.02,.086,altitude)*exp(-max(0.,altitude)*9.);
        float intensity = (.26+.95*strands+.34*fine)*(.7+.3*sin(9.*bend+drift));
        skyLight += horizon*intensity*(vec3(.006,.116,.067)*lower+vec3(.076,.016,.088)*upper);
        // Thin auroral rays follow the field above each undulation.
        // Sample by direction so the arc and its reflection turn together.
        float wisp=fold+.30*altitude+.016*sin(13.*az.x+drift);
        float fineRay=texture2D(cirrusMap,vec2(wisp*4.6,.44)).r;
        float sheet=texture2D(cirrusMap,vec2(wisp*1.12,.61)).r;
        float arch=sight.y-.213-.045*sin(8.*bend+drift)-.024*sin(17.*bend);
        float curtain=smoothstep(-.025,.014,arch)*exp(-max(0.,arch)*8.);
        float columnLight=(.09+.47*sheet+.83*fineRay)*smoothstep(.06,.72,strands+.20*sheet);
        vec3 emission=mix(vec3(.013,.165,.094),vec3(.097,.025,.09),smoothstep(.048,.23,arch));
        // The upper violet band is broader than the green lower edge.
        // Ray spacing stays angular as the bird turns across the bay.
        float arc=arch-.062+.035*sin(6.*bend+drift);
        float upperRay=smoothstep(-.031,.047,arc)*exp(-4.9*max(0.,arc));
        skyLight+=horizon*(1.9*emission*curtain*columnLight+
          vec3(.083,.014,.135)*upperRay*sheet*(.4+.72*fineRay));
        // A second, tilted curtain sweeps up from the lower arc. Its
        // changing folds remain in sky coordinates for the ocean mirror.
        float sweep=${volume?'valleyDrift*.009':'drift'};
        float foldLine=dot(az,vec2(-.42,.91));
        foldLine+=.068*sin(9.*bend+sweep)+.017*cos(27.*bend-.58*sweep);
        float altitudeBand=sight.y-.19-.075*sin(5.*foldLine+.6*sweep)-.044*sin(16.*foldLine+sweep);
        float fieldLine=foldLine+.24*altitudeBand;
        float filament=texture2D(cirrusMap,vec2(2.17*fieldLine-.015*sweep,.28)).r;
        float clump=texture2D(cirrusMap,vec2(.63*fieldLine+.007*sweep,.87)).r;
        float ion=smoothstep(-.021,.023,altitudeBand)*exp(-10.*max(0.,altitudeBand));
        float glowBand=smoothstep(.003,.159,altitudeBand)*exp(-5.*max(0.,altitudeBand));
        float stream=smoothstep(.24,.72,clump*.56+filament*.44);
        skyLight+=horizon*stream*(ion*vec3(.004,.268,.146)+glowBand*vec3(.136,.025,.188));
        // Folded light curtain north of Sand Beach. Estimate altitude
        // continuously along a curved sheet. Discrete horizontal slices
        // leave bands between the green edge and the diffuse upper rays.
        float north=-az.y;
        float longitude=az.x/max(.39,north);
        float bearing=longitude+.043*sin(6.7*longitude+.31*sweep);
        float rangeKm=460.+52.*sin(6.*bearing+.24*sweep)+27.*sin(12.3*bearing-.16*sweep);
        float arcKm=rangeKm/max(.39,north);
        float km=arcKm*sight.y/max(.06,length(sight.xz))+arcKm*arcKm/12742.;
        float heightKm=km-94.;
        float fieldX=rangeKm*longitude+.16*heightKm+cameraPosition.x*.001;
        float rayUV=fieldX*.0028+.018*sweep;
        float rays=texture2D(cirrusMap,vec2(rayUV,.83)).r;
        float threads=texture2D(cirrusMap,vec2(3.47*rayUV,.37)).r;
        float narrow=(.21+.88*rays+.51*threads)*(.63+.37*sin(8.*bearing+.44*sweep));
        float edgeKm=smoothstep(-8.,3.,heightKm)*exp(-max(0.,heightKm)*.024);
        float topKm=smoothstep(-4.,53.,heightKm)*exp(-max(0.,heightKm)*.014);
        vec3 arcLight=vec3(.005,.57,.213)*edgeKm+vec3(.194,.057,.324)*topKm;
        skyLight+=arcLight*narrow*smoothstep(.47,.88,north)*(.66+.34*stream);
        skyLight = mix(bareSky,skyLight,.16);
        // Sparse moonlit ice veils bright stars and scatters the most light near the moon.
        skyLight *= 1. + horizon * (.75*smoothstep(.002,.024,skyLight.b)*(1.-smoothstep(.16,.82,skyLight.b)));
        float moonScattering = pow(max(0.,dot(sight,cirrusSun)),84.);
        vec3 scattered = vec3(.015, .021, .032) * (.63 + 1.8 * forwardLight + 4.5*moonScattering);
        column *= 1.-.90*smoothstep(.9993,.99995,dot(sight,cirrusSun));
        ` : `
        // The panorama is a photograph. Added contrast or colour here reads
        // as an HDR filter and parts it from the haze sampled off the same
        // file. Only warm the low sky toward a low sun.
        float lowSun = 1.-smoothstep(.11,.36,cirrusSun.y);
        float sunset = lowSun*forwardLight*(1.-smoothstep(.14,.52,sight.y));
        skyLight *= mix(vec3(1.),vec3(1.06,.97,.90),sunset*horizon);
        // Pale, already-clouded parts of the source panorama obscure the high layer.
        float blue = (skyLight.b - min(skyLight.r, skyLight.g)) / max(.035, skyLight.b);
        column *= .28 + .72 * smoothstep(-.04, .43, blue);
        vec3 scattered = mix(vec3(.72, .80, .96), cirrusLight, .48 + .48 * forwardLight);
        scattered *= .85 + .35 * forwardLight;
        `}
        vec3 lit = mix(scattered, skyLight, exp(-column));
        ${bank?`
        // A photographed, high cumulus layer in the clear area between
        // the upper ice trails and the nearest patches of drifting rain.
        // Rotate the bank's solar azimuth onto the local sun. Bounded
        // shifts from the wind and the observer keep that bearing over a
        // long flight. The reflected eye has its own vertical displacement.
        vec2 shear=valleyWind*sin(valleyDrift*.00044)*.104;
        vec3 offset=vec3(cameraPosition.x, cameraPosition.y-valleyBase,cameraPosition.z);
        vec3 direction=normalize(sight+offset*.000009+vec3(shear.x,0.,shear.y));
        float az=atan(direction.z,direction.x)-atan(cirrusSun.z,cirrusSun.x);
        float altitude=asin(clamp(direction.y,0.,1.));
        vec2 coords=vec2(.26665+.15915494*az,.63661977*altitude);
        // Longitude wraps at pi. Wrapped gradients prevent a black mip
        // stripe along the meridian when banking through that direction.
        vec2 dx=dFdx(coords),dy=dFdy(coords);
        dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);
        vec3 photo=textureGrad(cloudStructure,coords,dx,dy).rgb;
        float level=dot(photo,vec3(.21,.71,.08));
        float lightBank=smoothstep(.084,.69,level);
        vec3 bankLight=photo*(.86+.36*lightBank);
        // Retain the warmth of the sky near the horizon. The translucent
        // layer follows the existing illumination of the regional panorama.
        vec3 key=lit/max(.035,dot(lit,vec3(.21,.71,.08)));
        bankLight*=mix(vec3(1.),clamp(key,vec3(.55),vec3(1.65)),.40);
        float extent=smoothstep(.039,.192,altitude)*(1.-smoothstep(.63,1.22,altitude));
        extent*=1.-smoothstep(.90,.988,dot(direction,cirrusSun));
        lit=mix(lit,bankLight,extent*.66);`:''}
        // The distant photo and drifting deck are behind the rising towers.
        // Keep precipitation, solar arcs and the output transform in front.
        ${volume?`
        /* upper weather deck */
        lit=brokenCumulus(lit,sight);`:''}
        return ${linear ? 'lit' : 'pow(max(lit, vec3(0.)), vec3(1./2.2))'};
      }
    ` + composed;
    sky.needsUpdate = true;
    return elapsed => {
      lowLayer.valleyDrift.value=(elapsed*wind.advection*1.82);
      offset.x = .37 * wind.phase - (elapsed * wind.advection * 2.8 / span) % 1;
    };
  }
  // Near-field rain and its rainbow scatter light in front of the cloud deck.
  function lightSurface(fragment, lighting){
    // Shade radiance before the display transfer. The reflected camera
    // renders to a linear target and must see the same light as the eye.
    if(fragment.includes(precipitation))return fragment.replace(precipitation,()=>lighting);
    for(const marker of ['#include <tonemapping_fragment>','#include <colorspace_fragment>','if(linearOutput){']){
      if(fragment.includes(marker))return fragment.replace(marker,()=>lighting+'\n'+marker);
    }
    return appendMain(fragment,lighting);
  }
  const seen = new Set();
  function receiveWeather(object){
    if(!object.isMesh)return;
    const sky=object.renderOrder===-1000;
    for(const material of Array.isArray(object.material)?object.material:[object.material]){
      if(!material || seen.has(material) || material.isShadowMaterial)continue;
      // Air volumes, decals and additive foam inherit the underlying surface.
      const closeGround=material.userData?.groundWeather===true;
      if(!sky && !closeGround && material.transparent && !material.depthWrite && !object.isWater)continue;
      if(sky && !/varying vec3 ray/.test(material.vertexShader))continue;
      seen.add(material);
      const prior=material.onBeforeCompile, key=material.customProgramCacheKey();
      const water=!!object.isWater;
      const crownLight=material.userData?.crownLight===true;
      const eagleLight=material.userData?.eagleLight===true;
      material.onBeforeCompile=function(shader,renderer){
        prior.call(this,shader,renderer);
        // Pale lichen ground under cloud stays grey; the general tint turned it blue.
        const neutral=!water&&world.region==='labrador';
        Object.assign(shader.uniforms,uniforms,lowLayer);
        if(penumbra&&!sky)shader.uniforms.cloudField=penumbra;
        if(sky){
          if (photographedDeck) {
            // Preserve the sun's bearing and the photographic horizon as the
            // eagle moves under the cloud base. The water mirror uses this ray too.
            shader.fragmentShader=cloudSampling+shader.fragmentShader.replace(
              'gl_FragColor=vec4(texture2D(map,uv).rgb,1.);', `
              vec3 upper=texture2D(map,uv).rgb;
              float below=cloudHeight-cameraPosition.y;
              if(d.y>.004 && below>0.){
                vec2 intersection=cameraPosition.xz+d.xz*below/max(.004,d.y);
                float horizon=smoothstep(.004,.056,d.y);
                float glare=1.-smoothstep(.984,.998,dot(d,cloudSun));
                upper=mix(upper,deckSample(map,intersection),horizon*glare);
              }
              gl_FragColor=vec4(upper,1.);`);
          } else if(volume&&shader.fragmentShader.includes('/* upper weather deck */')){
            shader.fragmentShader=cloudSampling+shader.fragmentShader.replace('/* upper weather deck */',()=>coverSky(true,true));
          } else {
            shader.fragmentShader=cloudSampling+lightSurface(shader.fragmentShader,coverSky(shader.fragmentShader.includes('#include <colorspace_fragment>')));
          }
        }else{
          // Survey grids and skinned/instanced meshes already have densely
          // spaced vertices. Sampling there preserves scarce fragment samplers
          // for the photographic terrain and multilayer feather materials.
          const surveyedCliff=(world.region==='milford'||penumbra)&&material.uniforms?.halfMap&&material.uniforms.terrainLight;
          const direct=surveyedCliff?'(.10+.90*sunlit*max(.0,dot(normal,sun)))':'1.';
          const linear=shader.fragmentShader.includes('#include <colorspace_fragment>');
          // Existing regional haze leaves different shares of the air path
          // for the cloud volume. Trees and linear terrain share this weight.
          const landPath=({swiss:'.20',canyon:'.15',lofoten:'.28',crater:'.19',
            surry:'.22',alaska:'.30',winnipesaukee:'.24',labrador:'.37'})[world.region]||'.32';
          // Limestone and snow under cloud are cool grey, only faintly blue.
          // The general ground tint turned the Oeschinen scree bright blue.
          const greyShade=world.region==='swiss';
          const shadeRGB=(brokenLight||slantLight)&&volume?`{
            vec3 softened=gl_FragColor.rgb;
            float reserve=1.-smoothstep(${linear?'.052,.66':'.21,.83'},max(softened.r,max(softened.g,softened.b)));
            float gap=max(0.,-cloudShade);
            float occlusion=max(0.,cloudShade);
            vec3 spectral=vec3(1.)+${linear?linearGap:srgbGap}*gap*reserve
              -${linear?(neutral?'vec3(1.12,1.06,.92)':'vec3(1.19,1.04,.72)'):greyShade||neutral?'vec3(.95,.89,.765)':'vec3(1.07,.87,.52)'}*occlusion;
            // Preserve indirect light in crevices. The bright side reflects
            // the warmer solar disc, the dark side the local blue sky.
            float value=dot(softened,vec3(.2126,.7152,.0722));
            vec3 reflected=${linear?(neutral?'vec3(.0155,.0167,.0195)':'vec3(.012,.016,.026)')+'*smoothstep(.002,.036,value)':(greyShade||neutral?'vec3(.058,.063,.071)':'vec3(.045,.063,.082)')+'*smoothstep(.015,.16,value)'};
            reflected*=(1.-smoothstep(.23,.51,value))*
              (.17+.63*smoothstep(.03,.51,occlusion));
            softened+=reflected*(.39+.92*occlusion);
            ${greyShade?`// Without the blue the survey's rust stain showed through the shade.
            softened=mix(softened,vec3(dot(softened,vec3(.2126,.7152,.0722))),
              .65*smoothstep(-.015,.035,softened.r-softened.g)*smoothstep(0.,.5,occlusion));`:''}
            gl_FragColor.rgb=softened*spectral;
            // The low fjord path already includes haze in the reflection.
            float pathWeight=${water?'.23':linear?landPath:slantLight?'.72':'.82'};
            gl_FragColor.rgb=gl_FragColor.rgb*(1.-pathWeight*airLight.a)+airLight.rgb*pathWeight;
          }`:'gl_FragColor.rgb*=vec3(1.)-vec3(1.,.85,.65)*cloudShade*'+direct+';'+(volume?`
            // Preserve the shadow detail already in the photograph. The
            // camera sees the illuminated column in front of the surface.
            gl_FragColor.rgb=gl_FragColor.rgb*(1.-.47*airLight.a)+airLight.rgb*.47;
          `:'');
          // The shadow atlas is installed after the weather hooks and
          // before shader compilation. A disabled atlas means open sky.
          // Lake materials use up to sixteen fragment samplers. Trace
          // the reflected sky and cloud deck per pixel, retaining the
          // existing direct-light terrain comparison in its chosen stage.
          const ridge=volume&&!water&&world.ridgeAir;
          const pathSource=volume?(ridge?.source||'float sunInAir(vec3 p){return 1.;}\n'):'';
          if(ridge)Object.assign(shader.uniforms,ridge.uniforms);
          if(eagleLight&&shader.fragmentShader.includes('#include <lights_fragment_end>')){
            // At chase distance there is no visible column of air between
            // camera and wing. Shade the solar lobe under passing cloud.
            // Sky, reflected terrain and feather sheen still light the bird.
            const varying='varying float cloudShade;\n';
            shader.vertexShader=varying+densitySource+cloudSampling+appendMain(shader.vertexShader,worldPosition+projectedCover);
            shader.fragmentShader=varying+shader.fragmentShader.replace('#include <lights_fragment_end>',`
              #include <lights_fragment_end>
              float solarCover=clamp(1.-1.31*cloudShade,.05,1.37);
              reflectedLight.directDiffuse*=solarCover;
              reflectedLight.directSpecular*=solarCover;
              reflectedLight.indirectDiffuse*=1.-.22*max(.0,cloudShade);
            `);
          }else if(closeGround){
            // Both the ground and its plants disappear before the first
            // atmospheric sample. Project cloud cover, without marching air.
            const varying='varying float cloudShade;\n';
            shader.vertexShader=varying+densitySource+cloudSampling+appendMain(shader.vertexShader,worldPosition+projectedCover);
            shader.fragmentShader=varying+appendMain(shader.fragmentShader,`
              vec3 underCloud=vec3(1.)-${neutral?'vec3(1.12,1.06,.92)':'vec3(1.19,1.04,.72)'}*max(0.,cloudShade);
              vec3 sunSpot=${linearGap}*max(0.,-cloudShade);
              gl_FragColor.rgb*=sqrt(max(vec3(.10),underCloud+sunSpot));
            `);
          }else if(water){
            // Large lake quads need per-fragment projection across their span.
            const varying='varying vec3 cloudWorld;\n';
            shader.vertexShader=varying+appendMain(shader.vertexShader,worldPosition.replace('vec3 cloudWorld=','cloudWorld='));
            shader.fragmentShader=varying+pathSource+densitySource+cloudSampling+lightSurface(shader.fragmentShader,
              'float cloudShade;'+(volume?'vec4 airLight;':'')+projectedCover+pathLight+'cloudShade*=.46;'+shadeRGB);
          }else{
            const varying='varying float cloudShade;\n'+(volume?'varying vec4 airLight;\n':'');
            const treeSky=ridge&&material.userData?.groveLight;
            // Both tree representations sample the same ridge shadow
            // at their deformed position before the stand light is applied.
            const cast=treeSky?`
              float canopySun=sunInAir(cloudWorld);
              groveField*=mix(vec3(.35,.48,.64),vec3(1.),canopySun);
            `:'';
            shader.vertexShader=varying+pathSource+densitySource+cloudSampling+appendMain(shader.vertexShader,worldPosition+projectedCover+pathLight+cast);
            // Crowns and architecture resolve direct sun and sky
            // separately, before tone mapping and window emission.
            // Only the intervening air is composited here.
            const air=volume?`
              float pathWeight=${linear?landPath:slantLight?'.72':'.47'};
              gl_FragColor.rgb=gl_FragColor.rgb*(1.-pathWeight*airLight.a)+airLight.rgb*pathWeight;`:'';
            const source=varying+'#define AERIE_CLOUD_SHADE cloudShade\n';
            // The original tree material is paired with a scanned crown
            // after this hook is installed. Both now include cloud light
            // in their common stand model. Do not tint the far tree twice.
            const paired=material.userData?.groveLight;
            shader.fragmentShader=source+lightSurface(shader.fragmentShader,crownLight||paired||shader.architecturalSun?air:shadeRGB);
          }
        }
      };
      material.customProgramCacheKey=()=>key+(crownLight?':cloud-crown':eagleLight?':cloud-eagle':closeGround?':cloud-near':sky?':cloud-sky':water?':cloud-water':':cloud-ground');
      material.needsUpdate=true;
    }
  }
  scene.traverse(receiveWeather);
  world.receiveWeather=receiveWeather;
  // Trees created after the initial traversal share the surrounding bank.
  if((brokenLight||slantLight)&&volume)world.receiveValleyWeather=receiveWeather;
  const spray=world.spraySources && window.makeNuggetSpray?.(THREE,scene,world,texture);
  return function updateWeather(elapsed){
    moveCirrus(elapsed);
    uniforms.cloudTravel.value=elapsed*field.advection*upperWind;
    if(spray)spray.value=elapsed;
  };
};
