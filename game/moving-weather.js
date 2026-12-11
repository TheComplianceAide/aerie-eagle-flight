// Distances are survey metres. Each cloud that crosses the sun has a matching
// footprint on the landscape, water and eagle, including in the lake mirror.
window.makeMovingWeather = async function makeMovingWeather(THREE, scene, world) {
  const precipitation = '/* before local precipitation */';
  const loader = new THREE.TextureLoader();
  const cirrusImage = loader.loadAsync('high-cirrus.webp').catch(error => {
    console.warn('Aerie is using the original sky because the cirrus photograph could not load.', error);
    return null;
  });
  const night = world.region === 'acadia';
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
  const [ice, texture, penumbraImage] = await Promise.all([
    cirrusImage, lakePanorama ? world.skyTexture : loader.loadAsync(world.cloudDensityMap || 'cloud-field.png'),
    world.region === 'yosemite' ? loader.loadAsync('yosemite-cloud-penumbra.webp') : null
  ]);
  const moveCirrus = installCirrus(ice);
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
  `;
  // Wind shears the tops of the same clouds that shade the ground. March a
  // shallow column with a rounded top and nearly level condensation surface.
  // The two finer scales travel with the front; no camera-space dithering.
  const coverSky = linearOutput => `
    vec3 cloudRay = normalize(ray);
    float headroom = cloudHeight - cameraPosition.y;
    if (headroom > 0. && cloudRay.y > .025) {
      vec2 across = vec2(-cloudDirection.y,cloudDirection.x);
      mat2 windBasis = mat2(cloudDirection.x,across.x*cloudWidth,cloudDirection.y,across.y*cloudWidth)/cloudSpan;
      float path = headroom/cloudRay.y;
      vec2 entry = cameraPosition.xz + path*cloudRay.xz;
      vec2 startUV = windBasis*entry - vec2(cloudTravel/cloudSpan,0.) + cloudSeed;
      vec2 slant = windBasis*(cloudRay.xz*(95./max(.26,cloudRay.y)) + cloudDirection*46.);
      vec2 lightUV = windBasis*cloudSun.xz;
      float intoSun = max(0.,dot(cloudRay,cloudSun));
      float forward = pow(intoSun,6.);
      float late = 1.-smoothstep(.08,.37,cloudSun.y);
      float golden = late*(.46+.54*forward);
      vec3 shadeColor = mix(vec3(.19,.252,.352),vec3(.135,.135,.21),golden);
      vec3 rimColor = mix(vec3(.98,1.,1.03),vec3(1.25,.605,.24),golden);
      // A wider weather cell interrupts the repeating field. Average its
      // slow variation once near the middle of the column.
      float cell = texture2D(cloudField,mat2(.347,.221,-.221,.347)*(startUV+slant*.5)).r-.5;
      vec3 radiance = vec3(0.);
      float transmittance = 1.;
      for (int layer=0;layer<7;layer++) {
        float h = (float(layer)+.5)/7.;
        vec2 uv = startUV + h*slant;
        float bank = texture2D(cloudField,uv,.8).r+.45*cell;
        vec2 eddy = mat2(4.2,-3.3,3.3,4.2)*uv + h*vec2(.04,.015);
        float curls = texture2D(cloudField,eddy).r - .5;
        float rip = texture2D(cloudField,startUV*23.3 + h*vec2(.15,-.14)).r - .5;
        float profile = .253*h*h + .11*exp(-19.*h);
        float depth = bank - cloudThreshold + .43*curls + .177*rip - profile;
        float density = smoothstep(-.038,.147,depth);
        // Sunlit margins stay translucent. A column of water between a
        // sample and the sun cools and darkens the cloud base.
        float sunBank = texture2D(cloudField,uv + lightUV*124.,.8).r+.45*cell;
        float shadow = max(0.,sunBank - cloudThreshold - profile + .052 + curls*.21);
        float direct = exp(-shadow*6.8 - density*.82);
        float edge = clamp(.54 + 3.3*(bank-sunBank)+.62*curls,0.,1.);
        vec3 scatter = mix(shadeColor*(.81+.32*h),rimColor,
                         clamp(direct*(.73+.5*edge+.28*forward)+.115*edge,0.,1.));
        float transmit = exp(-density*(.47-.21*cloudRay.y));
        radiance += (1.-transmit)*transmittance*scatter;
        transmittance *= transmit;
      }
      float distanceFade = smoothstep(.025,.158,cloudRay.y)*exp(-path/21400.)*smoothstep(0.,190.,headroom);
      float amount = distanceFade*(1.-.85*smoothstep(.977,.999,intoSun))*
        ${({dixville:'.54',surry:'.74',winnipesaukee:'.72',crater:'.66',labrador:'.65',canyon:'.83'})[world.region]||'.94'};
      vec3 plate = ${linearOutput ? 'gl_FragColor.rgb' : 'pow(max(vec3(0.),gl_FragColor.rgb),vec3(2.2))'};
      vec3 weatherLight = plate*(1.-amount*(1.-transmittance)) + amount*radiance;
      gl_FragColor.rgb = ${linearOutput ? 'weatherLight' : 'pow(max(vec3(0.),weatherLight),vec3(1./2.2))'};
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
  function installCirrus(image) {
    if (!image) return () => {};
    image.wrapS = image.wrapT = THREE.RepeatWrapping;
    const sky = scene.children.find(object => object.renderOrder === -1000).material;
    const wind = world.windField;
    const span = 43000; // metres along wind per repeat of the photographed field
    const offset = new THREE.Vector2(.37 * wind.phase, .61 * wind.phase);
    const sun = scene.children.find(object => object.isDirectionalLight);
    Object.assign(sky.uniforms, {
      cirrusMap: {value:image}, cirrusOffset: {value:offset},
      cirrusWind: {value:new THREE.Vector2(wind.direction.x, wind.direction.z)},
      cirrusHeight: {value:9000 - (world.altitudeOffset || 0)},
      cirrusSun: {value:world.sunDirection}, cirrusLight: {value:sun.color},
      cirrusDensity: {value:night ? .52 : .69}
    });
    const source = sky.fragmentShader;
    const output = '#include <colorspace_fragment>';
    const linear = source.includes(output);
    const apply = 'gl_FragColor.rgb = scatterCirrus(gl_FragColor.rgb, normalize(ray));';
    // Local weather inserts the rainbow, fog and storm shelf at this marker.
    // Composite the high layer behind them and before the sky's output transform.
    const marker = source.includes(precipitation) ? precipitation : output;
    const composed = source.includes(marker) ? source.replace(marker, apply + '\n' + marker) : appendMain(source, apply);
    sky.fragmentShader = `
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
        float ice = texture2D(cirrusMap, uv).r;
        float horizon = smoothstep(.025, .16, sight.y);
        // Integer harmonic keeps the ice continuous when wind travel wraps.
        float filaments = texture2D(cirrusMap,uv*3.+vec2(.41,.23)).r;
        float crystal = smoothstep(.09,.92,ice*(.75+.5*filaments));
        float column = mix(ice,crystal,.74) * horizon * cirrusDensity / (.58 + .42 * sight.y);
        float forwardLight = pow(max(0., dot(sight, cirrusSun)), 4.);
        vec3 skyLight = ${linear ? 'background' : 'pow(max(background, vec3(0.)), vec3(2.2))'};
        ${night ? `
        // Sparse moonlit ice veils bright stars and scatters the most light near the moon.
        skyLight *= 1. + horizon * (.75*smoothstep(.002,.024,skyLight.b)*(1.-smoothstep(.16,.82,skyLight.b)));
        float moonScattering = pow(max(0.,dot(sight,cirrusSun)),84.);
        vec3 scattered = vec3(.015, .021, .032) * (.63 + 1.8 * forwardLight + 4.5*moonScattering);
        column *= 1.-.90*smoothstep(.9993,.99995,dot(sight,cirrusSun));
        ` : `
        // Recover separation between the light rims, cooler shaded parts of
        // the photographed deck and the blue air above the sunlit horizon.
        float lightness = dot(skyLight,vec3(.2126,.7152,.0722));
        float lowSun = 1.-smoothstep(.11,.36,cirrusSun.y);
        float sunset = lowSun*forwardLight*(1.-smoothstep(.14,.52,sight.y));
        vec3 chroma = mix(vec3(lightness),skyLight,1.18);
        vec3 body = max(vec3(.002),chroma)*(.68+.48*smoothstep(.17,.84,lightness));
        body *= mix(vec3(.88,.963,1.04),vec3(1.14,.91,.77),sunset);
        skyLight = mix(skyLight,body,horizon);
        // Pale, already-clouded parts of the source panorama obscure the high layer.
        float blue = (skyLight.b - min(skyLight.r, skyLight.g)) / max(.035, skyLight.b);
        column *= .28 + .72 * smoothstep(-.04, .43, blue);
        vec3 scattered = mix(vec3(.72, .80, .96), cirrusLight, .48 + .48 * forwardLight);
        scattered *= .85 + .35 * forwardLight;
        `}
        vec3 lit = mix(scattered, skyLight, exp(-column));
        return ${linear ? 'lit' : 'pow(max(lit, vec3(0.)), vec3(1./2.2))'};
      }
    ` + composed;
    sky.needsUpdate = true;
    return elapsed => { offset.x = .37 * wind.phase - (elapsed * wind.advection * 2.8 / span) % 1; };
  }
  // Near-field rain and its rainbow scatter light in front of the cloud deck.
  function lightSurface(fragment, lighting){
    return fragment.includes(precipitation) ? fragment.replace(precipitation,lighting) : appendMain(fragment,lighting);
  }
  const seen = new Set();
  scene.traverse(object => {
    if(!object.isMesh)return;
    const sky=object.renderOrder===-1000;
    for(const material of Array.isArray(object.material)?object.material:[object.material]){
      if(!material || seen.has(material) || material.isShadowMaterial)continue;
      // Air volumes, decals and additive foam inherit the underlying surface.
      if(!sky && material.transparent && !material.depthWrite && !object.isWater)continue;
      if(sky && !/varying vec3 ray/.test(material.vertexShader))continue;
      seen.add(material);
      const prior=material.onBeforeCompile, key=material.customProgramCacheKey();
      const water=!!object.isWater;
      material.onBeforeCompile=function(shader,renderer){
        prior.call(this,shader,renderer);
        Object.assign(shader.uniforms,uniforms);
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
          } else {
            shader.fragmentShader=cloudSampling+lightSurface(shader.fragmentShader,coverSky(shader.fragmentShader.includes(precipitation)));
          }
        }else{
          // Survey grids and skinned/instanced meshes already have densely
          // spaced vertices. Sampling there preserves scarce fragment samplers
          // for the photographic terrain and multilayer feather materials.
          const surveyedCliff=(world.region==='milford'||penumbra)&&material.uniforms?.halfMap&&material.uniforms.terrainLight;
          const direct=surveyedCliff?'(.10+.90*sunlit*max(.0,dot(normal,sun)))':'1.';
          const shadeRGB='gl_FragColor.rgb*=vec3(1.)-vec3(1.,.85,.65)*cloudShade*'+direct+';';
          if(water){
            // Large lake quads need per-fragment projection across their span.
            const varying='varying vec3 cloudWorld;\n';
            shader.vertexShader=varying+appendMain(shader.vertexShader,worldPosition.replace('vec3 cloudWorld=','cloudWorld='));
            shader.fragmentShader=varying+cloudSampling+appendMain(shader.fragmentShader,
              'float cloudShade;'+projectedCover+'cloudShade*=.46;'+shadeRGB);
          }else{
            const varying='varying float cloudShade;\n';
            shader.vertexShader=varying+cloudSampling+appendMain(shader.vertexShader,worldPosition+projectedCover);
            shader.fragmentShader=varying+lightSurface(shader.fragmentShader,shadeRGB);
          }
        }
      };
      material.customProgramCacheKey=()=>key+(sky?':cloud-sky':water?':cloud-water':':cloud-ground');
      material.needsUpdate=true;
    }
  });
  const spray=world.spraySources && window.makeNuggetSpray?.(THREE,scene,world,texture);
  return function updateWeather(elapsed){
    moveCirrus(elapsed);
    uniforms.cloudTravel.value=elapsed*field.advection*upperWind;
    if(spray)spray.value=elapsed;
  };
};
