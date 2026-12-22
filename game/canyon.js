window.makeCanyon = function makeCanyon(THREE, scene) {
  const {clamp, smoothstep, lerp} = THREE.MathUtils;
  function survey(key, size, left, north, step) {
    const bytes = Uint8Array.from(atob(window.CANYON_SURVEY[key]), ch=>ch.charCodeAt(0));
    const heights = new Int16Array(bytes.buffer);
    return function sample(x,z) {
      const a=clamp((x-left)/step,0,size-1), b=clamp((z-north)/step,0,size-1);
      const i=Math.min(size-2,Math.floor(a)), j=Math.min(size-2,Math.floor(b));
      const f=a-i,g=b-j,k=j*size+i;
      return lerp(lerp(heights[k],heights[k+1],f),lerp(heights[k+size],heights[k+size+1],f),g)/8;
    };
  }
  const outer=survey('outer',513,-12800,-12800,50), basin=survey('basin',801,-3200,-3200,8);
  const fine=survey('fine',513,-1600,-800,3.125);
  function surveyedElevation(x,z) {
    const radius=Math.max(Math.abs(x),Math.abs(z));
    const horizon=()=>outer(x,z)+window.rangeRelief("canyon",x,z);
    if(radius>=3200)return horizon();
    let h=basin(x,z);
    if(radius>3060)return lerp(h,horizon(),smoothstep(radius,3060,3200));
    const inset=Math.min(x+1600,-x,800-Math.abs(z));
    return inset>0 ? lerp(h,fine(x,z),smoothstep(inset,0,32)) : h;
  }
  const landmarkTerrain=window.aerieRegionalLandforms?.get('canyon');
  const landmarkGroundMaterials=new Set();
  const shelfSurvey=window.aerieRegionalLandforms?.get('canyonshelves');
  function surroundingGround(x,z){
    const previous=nativeElevation(x,z);
    const base=scene.userData.flightGround?.height(x,z,previous)??previous;
    return landmarkTerrain?landmarkTerrain.height(x,z,base):base;
  }
  function elevation(x,z){
    const base=surroundingGround(x,z);
    return shelfSurvey?shelfSurvey.height(x,z,base):base;
  }
  function surveyedShelf(x,z){
    if(!shelfSurvey)return false;
    const amount=shelfSurvey.edge(x,z);
    if(amount<=0)return false;
    // Transverse joints and detached-looking projections are already present
    // in the local 1 m surface. Fade loose specimen scatter at its perimeter.
    const cell=Math.imul(Math.floor(x*8),73856093)^Math.imul(Math.floor(z*8),19349663);
    return amount>(cell>>>0)/4294967296;
  }
  function nativeElevation(x,z){
    const ground=surveyedElevation(x,z);
    const along=z+288;
    if(Math.abs(along)>34 || x< -585 || x> -476)return ground;
    // Erosion recesses the original terrain below the resistant sandstone cap.
    const u=along/25;
    const edge=-527+along*.82+2.2*Math.sin(u*4.5+1.)+.73*Math.sin(u*13.7);
    const across=x-edge;
    const opening=(1-smoothstep(Math.abs(along),19,34))*smoothstep(across,-21,-7)*(1-smoothstep(across,9,18));
    const floor=surveyedElevation(edge+8,z)-1.;
    return lerp(ground,Math.min(ground,floor),opening);
  }
  const loader=new THREE.TextureLoader();
  const texture=(name,repeat=false)=>{
    const t=loader.load(name);
    t.anisotropy=4;
    if(repeat)t.wrapS=t.wrapT=THREE.RepeatWrapping;
    return t;
  };
  const sun=new THREE.Vector3(-.735,.225,.63).normalize();
  const skyTexture=texture('sky.jpg');skyTexture.generateMipmaps=false;
  skyTexture.minFilter=THREE.LinearFilter;skyTexture.wrapS=THREE.RepeatWrapping;
  const light=new THREE.DirectionalLight(0xffc390,2.1);
  light.position.copy(sun).multiplyScalar(3000);
  scene.add(light,new THREE.HemisphereLight(0xffe6d4,0xd18561,1.53));
  scene.fog=new THREE.FogExp2(0xc2a6a2,.000074);
  const skyColor=`
    vec3 skyColor(vec3 d) {
      float u=(atan(d.z,d.x)-atan(sun.z,sun.x))*.159154943+.650;
      float v=asin(clamp(d.y,-1.,1.))*.318309886+.457;
      vec3 c=texture2D(panorama,vec2(u,clamp(v,.015,.998))).rgb;
      float a=distance(d,sun);
      return c*vec3(1.06,.97,.94)+vec3(.20,.083,.029)*exp(-5.6*a)+vec3(.65,.5,.26)*(1.-smoothstep(.004,.009,a));
    }`;
  const sky=new THREE.Mesh(new THREE.SphereGeometry(1,48,24),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,uniforms:{panorama:{value:skyTexture},sun:{value:sun}},
    vertexShader:'varying vec3 ray;void main(){ray=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}',
    fragmentShader:'varying vec3 ray;uniform sampler2D panorama;uniform vec3 sun;'+skyColor+'void main(){gl_FragColor=vec4(skyColor(normalize(ray)),1.);}'
  }));
  sky.frustumCulled=false;sky.renderOrder=-1000;scene.add(sky);
  const time={value:0}, shared={
    terrainField:{value:texture('canyon-terrain-field.png')},bankRadiance:{value:texture('canyon-river-banks.webp')},
    crossbeds:{value:texture('canyon-overlook-strata.webp')},
    strata:{value:texture('cliff-strata.jpg',true)},grain:{value:texture('rock.jpg',true)},
    flow:{value:texture('canyon-flow.webp')},ripple:{value:texture('waternormals.jpg',true)},
    sand:{value:texture('shore-sand.webp',true)},pebbles:{value:texture('shore-pebbles.webp',true)},
    pebbleNormal:{value:texture('shore-pebbles-normal.webp',true)},bankMap:{value:texture('canyon-surveyed-banks.png')},
    panorama:{value:skyTexture},sun:{value:sun},clock:time
  };
  // A mip of the packed elevation can bridge a river bank. Keep each traced
  // sample on the native four-metre field, using interpolation within that cell.
  shared.terrainField.value.minFilter=THREE.LinearFilter;
  shared.terrainField.value.generateMipmaps=false;
  // The bottom rectangle retains the scanned, metre-scale cross beds. The
  // upper rectangle holds only visible rock from the NPS overlook photograph.
  const localBeds=`
    vec3 bandScan(vec2 p){
      vec2 edge=1.-abs(mod(p,2.)-1.);
      // Differentiate before folding the scan. Across the fold two
      // neighbouring pixels can have identical UVs even at long range.
      vec2 span=vec2(.496,.303);
      vec2 uv=vec2(.0015,.012)+span*edge;
      return textureGrad(crossbeds,uv,span*dFdx(p),span*dFdy(p)).rgb;
    }`;
  const vertex=`varying vec3 wp,n;varying vec2 tc;
    void main(){wp=position;n=normal;tc=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
  shared.scrubFloor={value:texture('field-ground-scans.webp')};
  const atlas=window.aerieWaterOpacity?.bind(THREE,['river_bank'],true);
  if(atlas){atlas.bankTexture.anisotropy=shared.bankMap.value.anisotropy;shared.bankMap.value=atlas.bankTexture;}
  const waterContact=window.aerieWaterContacts?.enabled;
  const closeRock=window.aerieCloseMaterial;
  const scannedRock=closeRock?.canyonReady();
  const fragment=`
    ${atlas?.shader||''}
    ${waterContact?window.aerieWaterContacts.profile:''}
    ${window.aerieRiverShoals}
    ${scannedRock?closeRock.arrayShader:'uniform sampler2D wallRelief;'}
    uniform sampler2D scrubFloor;
    ${window.aerieFieldShader('canyon')}
    vec3 sandstoneMidGround(sampler2D gallery,vec3 at,vec3 normal,vec3 color,vec3 sun,
                        float range,float substrate){
      // Mix broad material faces from the existing regional atlas, while
      // retaining the registered color and extent of each actual landform.
      float band=smoothstep(115.,285.,range)*(1.-smoothstep(1850.,3800.,range));
      float amount=band*clamp(substrate,0.,1.);
      if(amount<.004)return color;
      vec2 xz=at.xz;
      float steep=smoothstep(.10,.73,1.-normal.y);
      float stand=fieldGrain(xz*.018+vec2(3.1,-8.2));
      mat2 orient=mat2(.788,.616,-.616,.788);
      float bend=fieldGrain(xz*.008-vec2(9.7,2.1))-.5;
      vec2 slopeUv=vec2(dot(xz,vec2(.77,.63)),at.y*.84+dot(xz,vec2(-.26,.32)))*.026;
      slopeUv+=vec2(.23*(stand-.5),bend*.48);
      vec2 apronUv=orient*xz*.021+vec2(.38+.33*bend,.19+.22*(stand-.5));
      vec4 apron=soilCapture(gallery,apronUv,9.);
      vec4 outcrop=soilCapture(gallery,slopeUv+vec2(.11,.43),13.);
      float plane=mix(apron.a,outcrop.a,steep);
      float veins=mix(dot(apron.rgb,vec3(.27,.57,.16)),dot(outcrop.rgb,vec3(.27,.57,.16)),steep);
      float mineralVariation=clamp((plane-.50)*1.10+(veins-.34)*.87,-.68,.68);
      // Sun direction supplies the material's slope response, without
      // altering cast shadows, the scene light, or atmospheric terms.
      float facing=dot(normal,sun);
      float exposed=mix(.69,1.24,steep);
      vec3 dx=dFdx(at),dy=dFdy(at);
      vec3 u=cross(dy,normal),v=cross(normal,dx);
      float area=dot(dx,u);
      vec3 gradient=(dFdx(plane)*u+dFdy(plane)*v)*sign(area)/max(abs(area),.00001);
      vec3 faceNormal=normalize(normal-gradient*mix(.75,2.4,steep));
      float margin=clamp(dot(faceNormal,sun)-facing,-.35,.35);
      float structure=mineralVariation*(.61+.26*facing)+.34*margin+.16*(stand-.48)*(1.-steep);
      float substrateGain=clamp(1.+structure*exposed*1.18,.59,1.45);
      return color*mix(1.,substrateGain,amount);
    }
    uniform sampler2D terrainField,bankRadiance,crossbeds;
    uniform sampler2D photo,strata,grain,flow,ripple,panorama,sand,pebbles,pebbleNormal${atlas?'':',bankMap'};
    uniform vec3 sun;uniform float clock;varying vec2 tc;varying vec3 wp,n;
    `+skyColor+localBeds+`
    float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
    vec4 overlookStone(vec3 p,vec3 N){
      vec3 ray=p-vec3(-71.077,349.703,96.735);
      float depth=dot(ray,vec3(-.851342,-.343441,-.396567));
      if(depth<360.||depth>3400.)return vec4(0.);
      vec2 sensor=vec2(dot(ray,vec3(.432410,-.031360,-.901132)),
                       dot(ray,vec3(-.297049,.938651,-.175205)))/depth;
      // Invert the photo's fitted first-order radial lens distortion.
      float rs=dot(sensor,sensor);
      float scale=1./(1.+.072476*rs);
      scale=1./(1.+.072476*rs*scale*scale);
      vec2 uv=.5+sensor*scale*vec2(.505310,.759229);
      if(min(uv.x,uv.y)<0.||max(uv.x,uv.y)>1.)return vec4(0.);
      vec4 stone=texture2D(crossbeds,vec2(uv.x,.333984+.666016*uv.y));
      // Reject back faces and any surface lying behind or in front of the
      // surveyed first intersection. Original sky, trees, water and nearby
      // foreground were masked while orthorectifying the field photograph.
      float visibleDepth=80.*exp(3.80666*(255.*stone.a-1.)/254.);
      float visible=1.-smoothstep(.018,.061,abs(visibleDepth-depth)/depth);
      visible*=smoothstep(.024,.23,dot(N,-normalize(ray)));
      float oxide=(stone.g-.5)/1.25;
      vec3 color=stone.r+oxide*vec3(.49,-.104,-.51);
      #ifdef LANDSCAPE_SANDSTONE
      if(groundWallRect.z>0.){
        vec4 field=texture2D(landscapeSheet,groundWallRect.xy+vec2(uv.x,1.-uv.y)*groundWallRect.zw);
        float broad=lum(field.rgb);
        float exposure=clamp((lum(color)+.04)/(broad+.04),.70,1.48);
        vec3 mineral=mix(vec3(broad),field.rgb,.76)*pow(exposure,.65);
        color=mix(color,mineral,field.a*.91);
      }
      #endif
      return vec4(color,visible*stone.b*step(.006,stone.a));
    }
    float riverGrain(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      vec4 h=fract(sin(dot(i,vec2(61.7,37.3))+vec4(0.,61.7,37.3,99.))*4375.19);
      return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
    }
    // Local photographs are measured in metres. Rotate alternate samples to
    // break up the repetition across broad bars, retaining the pebble scale.
    // Integer cell keys agree on both sides of a tile seam, even kilometres
    // from the world origin. Interpolating hashes of independently rounded
    // dot-products produced visible rectangles in transmitted river light.
    float channelNoise(vec2 p){
      vec2 i=floor(p),f=fract(p);
      f=f*f*(3.-2.*f);
      vec4 ix=vec4(i.x,i.x+1.,i.x,i.x+1.);
      vec4 iz=vec4(i.y,i.y,i.y+1.,i.y+1.);
      vec4 key=mod(ix*17.+iz*157.,4093.);
      vec4 h=fract(sin(key)*4375.19);
      return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
    }
    vec3 gravel(vec2 p){
      return mix(texture2D(pebbles,p).rgb,texture2D(pebbles,mat2(.8,-.6,.6,.8)*p+vec2(.37,.63)).rgb,
                 smoothstep(-.30,.30,sin(p.x*.17)+.6*cos(p.y*.23)));
    }
    float groundHeight(vec2 p){
      vec2 heightCode=texture2D(terrainField,vec2(p.x,-p.y)/6400.+.5).rg;
      return dot(heightCode,vec2(1020.,3.984375))-250.;
    }
    // The walls can fill almost the entire reflection at river level. Trace a
    // reflected ray through the registered survey, then refine the first crossing.
    vec3 canyonReflection(vec3 origin,vec3 ray,float footprint){
      vec3 sky=skyColor(ray);
      // At altitude a pixel receives rays from both sides of the
      // reflected rim. Track the greatest angular coverage along the ray
      // rather than switching the entire pixel at the first occlusion.
      // The small waves occupy a cone of reflected directions. Filter
      // the rim over that cone instead of toggling from rock to sky.
      float spread=mix(.086,.124,smoothstep(.45,8.,footprint));
      float walk=3.5, previous=0., coverage=0., nearest=0., crossing=0.;
      for(int i=0;i<24;i++){
        vec3 q=origin+ray*walk;
        float extent=max(abs(q.x),abs(q.z));
        if(extent>3195. || q.y>610.)break;
        float gap=groundHeight(q.xz)-q.y;
        float width=max(.045,walk*spread);
        float fraction=smoothstep(-width,width,gap);
        // The finite survey ends mid-wall on the western reach. Fade
        // distant hits there to avoid reflecting a square survey edge.
        fraction*=1.-smoothstep(2840.,3195.,extent);
        if(fraction>coverage){coverage=fraction;nearest=walk;}
        if(gap>0. && crossing==0.){
          float lo=previous,hi=walk;
          for(int j=0;j<5;j++){
            float mid=(lo+hi)*.5;
            vec3 v=origin+ray*mid;
            if(groundHeight(v.xz)>v.y)hi=mid;else lo=mid;
          }
          crossing=hi;
        }
        if(coverage>.999)break;
        previous=walk;walk=walk*1.29+3.5;
      }
      if(coverage<=0.)return sky;
      float reach=crossing>0.?crossing:nearest;
      vec2 hit=origin.xz+ray.xz*reach;
      vec2 hitUv=vec2(hit.x,-hit.y)/6400.+.5;
      float mip=clamp(log2(1.+footprint*(1.+reach*.009))-.45,0.,4.);
      vec3 wall=textureLod(bankRadiance,hitUv,mip).rgb;
      // A water pixel spans a fan of elevations. Average the return
      // from higher rock only where the terrain rises beyond the hit.
      // The shaded foot and the sunlit ledge have different radiance.
      vec2 uphill=ray.xz*min(49.,reach*.21);
      float rise=groundHeight(hit+uphill)-groundHeight(hit);
      float upper=smoothstep(3.,42.,rise)*(1.-smoothstep(.15,.62,ray.y));
      vec2 uv=hitUv+vec2(uphill.x,-uphill.y)/6400.;
      vec3 ledge=textureLod(bankRadiance,clamp(uv,.001,.999),max(mip,2.2)).rgb;
      wall=mix(wall,ledge,upper*.48);
      // The bank photograph contains its own shadows. Recover the
      // sandstone on a steep hit and light it at the reflected point.
      // The river itself may be in shade while the upper rim is lit.
      float steep=smoothstep(2.,19.,rise);
      float visible=textureLod(terrainField,hitUv,0.).b;
      float height=origin.y+reach*ray.y;
      float falling=1.-smoothstep(.13,.62,ray.y);
      float ledgeLight=textureLod(terrainField,clamp(uv,.001,.999),0.).b;
      float direct=mix(visible,ledgeLight,.44*upper);
      float high=smoothstep(19.,132.,height);
      float distanceToBank=length(hit-origin.xz);
      float strataLod=clamp(1.4+log2(1.+footprint*distanceToBank*.27),1.4,7.);
      vec2 section=vec2(dot(hit,vec2(.016,.021)),height*.046);
      float bedding=textureLod(strata,section,strataLod).r;
      float tone=clamp(.61+.56*lum(wall)+.54*bedding,.53,1.25);
      vec3 stone=vec3(.53,.231,.115)*(.53+.47*high);
      stone+=vec3(.63,.35,.15)*direct;
      float face=max(steep,.84*smoothstep(7.,61.,height));
      wall=mix(wall,stone*tone,face*(.45+.24*falling));
      return mix(sky,wall,coverage*exp(-reach*.00012));
    }
    void main(){
      vec3 normal=normalize(n),eye=normalize(cameraPosition-wp);
      ${scannedRock?'vec3 rockDx=dFdx(wp),rockDy=dFdy(wp);':''}
      vec3 aerial=texture2D(photo,tc).rgb;
      // Recover mineral albedo inside shadows in the midday source photograph.
      // Cast the current shadow from the sunset horizon map below.
      float oldShadow=(1.-smoothstep(.055,.21,lum(aerial)))*smoothstep(.12,.65,1.-normal.y);
      float neutral=smoothstep(-.025,.10,aerial.r-aerial.b);
      aerial=mix(aerial,mix(vec3(.28,.182,.133),vec3(.42,.28,.194),lum(aerial)*4.),oldShadow*(.51+.39*neutral));
      vec2 flowUv=vec2(.5+wp.x/6400.,.5-wp.z/6400.);
      vec3 hyd=texture2D(flow,clamp(flowUv,0.,1.)).rgb;
      float wet=hyd.r*(1.-smoothstep(3130.,3200.,max(abs(wp.x),abs(wp.z))));
      #ifdef AERIE_HORSESHOE_DRY_BANK
        // The broad channel mask reaches above the surveyed inner sandbar.
        // Use the local stage only within the source window, feathering its edge.
        vec2 bankBorder=min(wp.xz-vec2(-1110.,70.),vec2(-775.,215.)-wp.xz);
        float bankStage=2.60+.0006*(wp.x+920.);
        float stageCoverage=smoothstep(0.,12.,min(bankBorder.x,bankBorder.y));
        float visibleWater=1.-stageCoverage*smoothstep(.18,.58,wp.y-bankStage);
        wet*=visibleWater;
      #endif
      // Some orthophoto seams carry a cyan cast even on the dry plateau. The
      // surveyed channel determines where water coloration belongs.
      float cyan=smoothstep(.055,.19,aerial.g-aerial.r)*smoothstep(.013,.095,aerial.b-aerial.r)*(1.-wet);
      vec3 plateau=texture2D(bankRadiance,clamp(flowUv,0.,1.)).rgb;
      float mineral=.43+.50*lum(aerial)+.17*lum(plateau);
      aerial=mix(aerial,vec3(.78,.59,.43)*mineral,cyan);
      float face=1.-smoothstep(.26,.80,normal.y);
      float shift=.92*sin(wp.z*.008+wp.x*.006)+.47*sin(wp.x*.017);
      vec2 xuv=vec2(wp.z*.058,(wp.y+shift)*.13);
      vec2 zuv=vec2(wp.x*.058,(wp.y+shift)*.13);
      float sideMix=abs(normal.z)/(abs(normal.x)+abs(normal.z)+.001);
      float beds=mix(lum(texture2D(strata,xuv).rgb),lum(texture2D(strata,zuv).rgb),sideMix);
      float grains=lum(texture2D(grain,wp.xz*.116).rgb);
      float exposure=max(dot(normal,sun),0.);
      float longWave=3.6*sin(wp.z*.022+wp.x*.008)+2.1*cos(wp.x*.041);
      float layer=.43*sin((wp.y+shift+longWave)*.27)+.27*sin((wp.y+shift)*1.7);
      vec3 cliffColor=vec3(.56,.34,.235)*(.73+.52*beds+.055*layer);
      cliffColor*=.82+.35*smoothstep(.05,.55,lum(aerial));
      vec3 dry=mix(aerial,cliffColor,face*.80);
      float dist=distance(cameraPosition,wp);
      dry*=1.+(.23*(grains-.43)*(1.-face)+.36*(beds-.46)*face)*exp(-dist*.0014);
      dry*=vec3(.94,.94,.98)+vec3(.33,.205,.095)*exposure;
      dry+=vec3(.014,.012,.016);
      float signedBank=(texture2D(bankMap,clamp(flowUv,0.,1.)).r-.5)*96.;
      float closeGround=1.-smoothstep(20.,180.,dist);
      // Keep wash on the measured shoreline, including the small shelf that
      // emerges between surges. The ortho mask remains authoritative at range.
      float shorePhase=dot(wp.xz,vec2(.15,-.083))+riverGrain(wp.xz*.13)*2.8;
      float wash=.28*sin(shorePhase-clock*1.32)+.13*sin(shorePhase*1.93-clock*.87);
      float waterline=1.-smoothstep(wash-.46,wash+.48,signedBank);
      #ifdef AERIE_HORSESHOE_DRY_BANK
        waterline*=visibleWater;
      #endif
      wet=mix(wet,waterline,closeGround*(1.-smoothstep(1.,3.,abs(signedBank))));
      #ifdef AERIE_HORSESHOE_DRY_BANK
        // The wet margin approaches the dry contour given by the same level
        // and terrain slope. Its old distance otherwise darkens exposed ground.
        float aboveBank=wp.y-bankStage;
        float bankGrade=length(normal.xz)/max(.28,normal.y);
        float dryDistance=clamp((aboveBank-.08)/max(.055,bankGrade),0.,32.);
        signedBank=mix(signedBank,max(signedBank,dryDistance),
                       stageCoverage*smoothstep(.12,.52,aboveBank));
      #endif
      if(closeGround>.001){
        vec2 p=wp.xz;float sandy=smoothstep(.58,.88,normal.y);
        float gravelBar=(1.-smoothstep(4.,43.,signedBank))*sandy;
        float granular=lum(texture2D(sand,p*.37).rgb);
        vec3 sandstone=mix(vec3(.34,.225,.155),vec3(.87,.645,.415),smoothstep(.16,.85,granular));
        float grainScale=.94+.10*lum(texture2D(grain,p*.94).rgb);
        vec3 stones=gravel(p*.70);
        vec3 bump=texture2D(pebbleNormal,p*.70).rgb*2.-1.;
        vec3 stoneNormal=normalize(vec3(bump.r*.52,1.,-bump.g*.52));
        stones=mix(stones,vec3(lum(stones)),.25)*vec3(1.16,1.02,.84)*(.86+.25*max(dot(stoneNormal,sun),0.));
        vec3 substrate=mix(sandstone*grainScale,stones,gravelBar*.86);
        float green=smoothstep(.00,.07,aerial.g-aerial.r);
        dry=mix(dry,substrate*(.55+.65*smoothstep(.04,.58,lum(aerial))),closeGround*sandy*(1.-green*.83)*.86);
      }
      float region=1.-smoothstep(2960.,3195.,max(abs(wp.x),abs(wp.z)));
      vec4 valleyLight=texture2D(terrainField,clamp(flowUv,0.,1.));
      float sunVisibility=mix(1.,valleyLight.b,region)*(1. /* direct terrain visibility */);
      float openSky=mix(1.,texture2D(bankRadiance,clamp(flowUv,0.,1.)).a,region);
      if(face>.025){
        // Curved sets of dune beds run through the scan. Project along each
        // exposed face so steep and vertical surfaces retain their metre scale.
        float dip=wp.y+.072*wp.x-.065*wp.z+shift*1.7+longWave*.75;
        vec2 a=vec2(wp.z,dip)*vec2(.030,.048),b=vec2(-wp.x,dip)*vec2(.030,.048);
        vec3 series=mix(bandScan(a),bandScan(b),sideMix);
        vec3 large=mix(bandScan(a*.238+.32),bandScan(b*.238+.32),sideMix);
        float band=clamp(.5+1.15*(series.r-.5)+.61*(large.g-.5)+.48*(series.g-.5),0.,1.);
        float varnish=smoothstep(.23,.66,large.b)*smoothstep(.34,.67,series.b);
        vec3 pigment=mix(vec3(.47,.257,.163),vec3(.88,.61,.393),band);
        pigment*=mix(vec3(1.),vec3(.54,.62,.70),varnish*.83);
        if(dist<850.){
          vec2 lateral=vec2(-wp.x*sign(normal.z),wp.z*sign(normal.x));
          float warp=1.1*sin(wp.x*.031+wp.z*.025)+.27*sin(wp.x*.137-wp.z*.14);
          float bench=wp.y+warp+.064*wp.x-.05*wp.z;
          vec2 uvX=vec2(lateral.y*.125+sin(bench*.24)*.031,bench*.20);
          vec2 uvZ=vec2(lateral.x*.125+sin(bench*.24)*.031,bench*.20);
          // The photographed displacement, normal and occlusion come from
          // the same surface. At grazing angles ledge lips hide the layer behind.
          vec3 tx=vec3(0.,0.,sign(normal.x)),tz=vec3(-sign(normal.z),0.,0.);
          float travel=.033*(1.-smoothstep(28.,125.,dist))/max(.30,abs(dot(normal,eye)));
          vec2 incX=vec2(dot(tx,eye),eye.y)*travel,incZ=vec2(dot(tz,eye),eye.y)*travel;
          uvX+=(texture2D(strata,uvX).a-.60)*incX;
          uvZ+=(texture2D(strata,uvZ).a-.60)*incZ;
          // Sharpen the choice of wall plane to preserve laminae on diagonal faces.
          float axis=smoothstep(.24,.76,sideMix);
          vec4 rock=mix(texture2D(strata,uvX),texture2D(strata,uvZ),axis);
          ${scannedRock?`
          vec3 nx=texture(wallRelief,vec3(uvX,0.)).rgb,nz=texture(wallRelief,vec3(uvZ,0.)).rgb;
          `:`
          vec3 nx=texture2D(wallRelief,uvX).rgb,nz=texture2D(wallRelief,uvZ).rgb;
          `}
          vec2 increment=mix(nx.rg,nz.rg,axis)*2.-1.;
          vec3 tangent=normalize(mix(tx,tz,axis)+vec3(.00001));
          vec3 tangentUp=normalize(vec3(0.,1.,0.)-normal*normal.y);
          vec3 local=normalize(normal+1.16*(tangent*increment.x+tangentUp*increment.y));
          float cavity=mix(nx.b,nz.b,axis);
          float light=.65+.38*max(0.,local.y)+.30*max(0.,dot(local,normalize(vec3(-.48,.68,.57))));
          light+=.41*sunVisibility*max(0.,dot(local,sun));
          float crevice=mix(.48,1.03,cavity)*mix(.78,1.07,smoothstep(.34,.86,rock.a));
          float foot=1.-smoothstep(100.,850.,dist);
          vec3 slab=rock.rgb*vec3(1.14,1.055,1.)*mix(.74,1.30,band);
          slab*=mix(vec3(1.),vec3(.59,.64,.72),varnish*.69);
          pigment=mix(pigment,slab*light*crevice,foot*.94);
        }
        dry=mix(dry,pigment,face*(.98-.46*smoothstep(1300.,6100.,dist)));
      }
      vec4 overlook=overlookStone(wp,normal);
      // The field mask includes flat benches of bare Navajo Sandstone.
      // Steep faces receive the greatest photographic contribution.
      float bedrock=(.46+.54*smoothstep(.045,.43,1.-normal.y))*(1.-wet);
      float mappedBed=overlook.a*bedrock;
      vec3 sandstone=overlook.rgb*(.90+.20*beds);
      float incidence=max(0.,dot(normal,sun));
      // Sky scatter and light bouncing off the opposite warm wall both reach
      // the canyon floor during sunset, even when the rim blocks the sun.
      vec3 indirect=vec3(.61,.69,.82)*(.75+.25*openSky)+vec3(.14,.071,.032)*(1.-openSky);
      vec3 sunward=vec3(.57,.35,.17)*(.27+.73*sqrt(incidence))*sunVisibility;
      float terrace=(1.-face)*(1.-wet)*smoothstep(2.,25.,signedBank);
      float bankMoisture=1.-smoothstep(4.,36.,signedBank);
      dry=regionalSoil(scrubFloor,wp,normal,dry,sun,dist,smoothstep(.00,.07,aerial.g-aerial.r)*.30,bankMoisture,terrace);
      dry=mix(dry,sandstone,mappedBed*(.94-.32*(1.-smoothstep(35.,190.,dist))));
      float rimRock=(1.-smoothstep(155.,690.,length(wp.xz-vec2(0.,80.))))*
                    smoothstep(270.,330.,wp.y)*smoothstep(.47,.86,normal.y);
      if(rimRock>.004){
        vec2 plate=wp.xz*.105+vec2(.14*sin(wp.z*.032),.085*cos(wp.x*.028));
        vec2 gritUv=1.-abs(mod(plate,2.)-1.);
        vec2 large=1.-abs(mod(mat2(.80,-.60,.60,.80)*plate*.29+.54,2.)-1.);
        vec3 chips=texture2D(crossbeds,vec2(.5025+.496*gritUv.x,.012+.303*gritUv.y)).rgb;
        ${scannedRock?`
        if(dist<24.&&wet<.01){
          // Keep the red and grey photographed plates, but let the new scan
          // supply the fine structure in place of the original repeated crop.
          vec2 chipUV=vec2(.5025,.012)+vec2(.496,.303)*clamp(gritUv,.035,.965);
          float closeWeight=closeRockVisibility(rockDx,rockDy,dist);
          vec3 plateColor=textureGrad(crossbeds,chipUV,vec2(.023,0.),vec2(0.,.018)).rgb;
          chips=mix(chips,plateColor,.83*closeWeight);
        }
        `:''}
        vec3 broad=texture2D(crossbeds,vec2(.5025+.496*large.x,.012+.303*large.y)).rgb;
        vec3 lip=chips*vec3(1.13,.977,.878)*(.81+.39*lum(broad));
        float scrub=smoothstep(.006,.075,aerial.g-aerial.r);
        dry=mix(dry,lip,rimRock*(1.-scrub)*(.73-.36*smoothstep(240.,620.,dist)));
      }
      dry=sandstoneMidGround(scrubFloor,wp,normal,dry,sun,dist,
        (1.-wet)*smoothstep(2.,24.,signedBank));
      ${scannedRock?`
      if(dist<24.&&wet<.01){
        float surfaceWeight=max(face,.81*max(rimRock,mappedBed));
        surfaceWeight=max(surfaceWeight,.64*smoothstep(3.5,28.,signedBank));
        surfaceWeight*=(1.-smoothstep(.015,.09,aerial.g-aerial.r))*smoothstep(1.5,5.,signedBank);
        if(surfaceWeight>.006){
          RockDetail detail=closeRockDetail(wp,rockDx,rockDy,normal,dist,1.);
          float weight=surfaceWeight*detail.visibility;
          dry*=1.+.92*detail.pigment*weight;
          vec3 finalNormal=closeRockNormal(normal,detail,weight);
          float response=sqrt(max(0.,dot(finalNormal,sun)))-sqrt(incidence);
          float sheen=closeRockSheen(finalNormal,sun,eye,detail.rough)*weight;
          sunward+=vec3(.57,.35,.17)*sunVisibility*(.73*response+sheen);
        }
      }
      `:''}
      dry*=indirect+sunward;
      float groundPass=closeGround*(1.-face)*(1.-wet)*smoothstep(3.,26.,signedBank);
      vec3 pebbly=soilCapture(scrubFloor,wp.xz*.32,10.).rgb;
      // Grit and fallen fragments collect where the survey rises sharply
      // within a few metres. Leave the smooth river bars free of scree.
      if(groundPass>.005){
        float rim=max(max(groundHeight(wp.xz+vec2(20.,0.)),groundHeight(wp.xz-vec2(20.,0.))),
                      max(groundHeight(wp.xz+vec2(0.,20.)),groundHeight(wp.xz-vec2(0.,20.))));
        float fan=smoothstep(4.,27.,rim-wp.y+6.*riverGrain(wp.xz*.08));
        vec3 chips=gravel(wp.xz*.42);
        float sunFacing=texture2D(pebbleNormal,wp.xz*.42).g;
        vec3 chipsColor=mix(pebbly*vec3(1.12,.91,.76),lum(chips)*vec3(1.52,1.13,.85),.59);
        dry=mix(dry,chipsColor*(.80+.23*sunFacing)*(indirect+sunward),fan*groundPass*.79);
      }
      float damp=closeGround*(1.-smoothstep(.25,1.95,signedBank))*(1.-wet);
      dry*=mix(vec3(1.),vec3(.61,.65,.67),damp);
      vec3 color=dry;
      if(wet>.002){
        vec2 dir=normalize((hyd.gb-.5)*2.+vec2(.0001));
        vec2 here=wp.xz,across=vec2(-dir.y,dir.x);
        float bankMeters=max(0.,-signedBank),channel=smoothstep(.45,9.,bankMeters);
        float sheltered=(1.-smoothstep(.8,9.,bankMeters))*smoothstep(.33,.73,channelNoise(here*.071));
        vec2 riverUv=(here-vec2(-2300.,-2900.))/vec2(2550.,3850.);
        float measuredDepth=0.,surveyWeight=0.;
        if(all(greaterThan(riverUv,vec2(0.))) && all(lessThan(riverUv,vec2(1.)))){
          measuredDepth=texture2D(bankMap,vec2(riverUv.x,1.-riverUv.y)).g;
          surveyWeight=texture2D(bankMap,vec2(riverUv.x*.5,1.-riverUv.y*.5)).b;
        }
        float surveyDepth=24.*measuredDepth*measuredDepth;
        float reach=channelNoise(here*.021+vec2(7.,-2.));
        vec2 velocity=dir*(.14+channel*(.86+.62*reach)-.48*sheltered);
        // Reach-wide median depth-averaged speeds from the USGS 10,000 cfs
        // scenario. Shallow runs flow faster than deep pools. Current direction
        // follows the game's registered channel; individual wavelets are visual.
        float rated=.114+.150*smoothstep(.177,.522,surveyDepth)
          +.200*smoothstep(.522,1.10,surveyDepth)+.295*smoothstep(1.10,2.263,surveyDepth)
          -.078*smoothstep(2.263,3.837,surveyDepth)-.175*smoothstep(3.837,6.169,surveyDepth)
          -.057*smoothstep(6.169,9.448,surveyDepth)-.030*smoothstep(9.448,13.845,surveyDepth);
        velocity=mix(velocity,dir*rated,surveyWeight);
        velocity+=across*sheltered*.22*sin(dot(here,vec2(.13,.087))-.53*clock);
        // Blend backtraced parcels while either phase rewinds. This follows
        // the surveyed bend without stretching the normal map over time.
        float phase=fract(clock*.15+channelNoise(here*.058)*.21),other=fract(phase+.5);
        float weight=abs(2.*phase-1.);
        vec2 p0=here-velocity*(phase-.5)*6.67,p1=here-velocity*(other-.5)*6.67;
        vec3 a=mix(texture2D(ripple,p0*.065).rgb,texture2D(ripple,p1*.065).rgb,weight)-.5;
        vec3 b=mix(texture2D(ripple,p0*.171+vec2(.32,.18)).rgb,texture2D(ripple,p1*.171+vec2(.32,.18)).rgb,weight)-.5;
        float smallWave=1.-smoothstep(.85,4.5,max(fwidth(here.x),fwidth(here.y)));
        float calmBench=mix(1.,.70+.34*smoothstep(1.,6.,surveyDepth),surveyWeight);
        float activity=(.38+.62*channel)*calmBench;
        vec3 wn=normalize(vec3((a.r+b.r*.52*smallWave)*.38*activity,1.,(a.g+b.g*.52*smallWave)*.38*activity));
        float riffles=smoothstep(.40,.79,reach)*channel;
        // Deep pools and protected shelves have fewer intersecting surface trains.
        riffles*=mix(1.,.12+.68*smoothstep(.35,.79,rated),surveyWeight);
        float seam=sin(dot(here,dir)*.79-clock*1.62+2.7*channelNoise(here*.20));
        float eddy=sin(dot(here,across)*1.24+dot(here,dir)*.25-clock*1.2);
        vec2 riffle=(dir*seam*(.019+.068*riffles)+across*eddy*(.019+.058*sheltered))*smallWave;
        wn=normalize(wn+vec3(riffle.x,0.,riffle.y));
        ${waterContact?`
        // The surveyed sandstone reach is sheltered. Small wakes peel off
        // the bank along the mapped local current and die out in the pool.
        float shelfContact=1.-smoothstep(120.,238.,length(here-vec2(-493.,-173.)));
        float workingBank=(1.-smoothstep(7.,21.,bankMeters))*shelfContact;
        float along=dot(here,dir);
        float source=channelNoise((here-velocity*1.4)*.048);
        float releaseAge=mod(clock+along*.15+1.3*source,
          ${atlas?'3.85+1.27*source+.35*smoothstep(2.,14.,bankMeters)':'4.15'});
        vec2 peel=waterContactBand(bankMeters-.35-releaseAge*1.19,.38,releaseAge,3.9,
          max(length(dFdx(here)),length(dFdy(here))));
        float seamGate=smoothstep(.18,.61,source);
        float av=dot(here,across);
        float seamDist=(bankMeters-4.2-.9*sin(along*.06-clock*.47))*.37;
        float slip=exp(-seamDist*seamDist);
        float shear=slip*smoothstep(.14,.81,.5+.5*sin(along*.55-clock*1.27+4.*source));
        vec2 bankSlope=across*(sin(av*.48+along*.34-clock*.88)*(.035+.065*shear)+peel.x*.29)
          +dir*peel.x*.096;
        wn=normalize(wn+vec3(bankSlope.x,0.,bankSlope.y)*workingBank*seamGate);
        `:''}
        ${atlas?`
        float watDistance=length(here-vec2(-493.,-173.));
        float waReach=(1.-smoothstep(115.,230.,watDistance))*(1.-smoothstep(5.,18.,bankMeters));
        float alongLane=dot(here,dir),lane=floor((alongLane+2.1*sin(alongLane*.072))/17.);
        float waSeed=waHash(vec2(lane,floor(here.x/22.)));
        float tracking=fract((clock+waSeed*5.)/(5.2+waSeed*3.8));
        float parcelAlong=alongLane/17.-lane;
        vec2 moving=waCell(vec2(parcelAlong-.27*tracking,
          .20+.046*bankMeters),${atlas.siteChoices.river_bank||atlas.choices.river_bank},waSeed);
        float softWater=1.-smoothstep(.38,1.55,max(length(dFdx(here)),length(dFdy(here))));
        float separated=moving.x*waReach*softWater*
          smoothstep(.03,.20,tracking)*(1.-smoothstep(.63,.99,tracking));
        wn=normalize(wn+vec3(across.x,0.,across.y)*separated*.29);
        `:''}
        float waterFootprint=max(length(dFdx(here)),length(dFdy(here)));
        // Hold resolved ripples near the bird and filter capillary slopes at distance.
        float unresolvedSlope=smoothstep(1.5,7.5,waterFootprint);
        vec3 resolvedNormal=normalize(vec3(a.r*.24,1.,a.g*.24));
        wn=normalize(mix(wn,resolvedNormal,unresolvedSlope));
        // Keep the regulated channel smooth over deep water. At the
        // sandbars the measured shallows expose long submerged shoals.
        float shallowRun=1.-smoothstep(.61,2.65,mix(.19*bankMeters,surveyDepth,surveyWeight));
        float bedRun=shallowRun*smoothstep(.52,2.1,bankMeters)*(.53+.47*reach);
        vec4 split=shoalRun(here,dir,clock,waterFootprint,2.14,
                            clamp(.5+1.27*a.r+.58*b.g,.0,1.),bedRun);
        wn=normalize(wn+vec3(split.x,0.,split.y)*.78);
        vec3 fold=riverFolds(here,p0,p1,weight,clock,channelNoise(here*.27),channelNoise(here.yx*.42));
        wn=normalize(wn-vec3(fold.x,0.,fold.y)*(.052+.041*bedRun));
        vec3 refl=reflect(-eye,wn);refl.y=max(.015,refl.y);
        float fres=.026+.974*pow(1.-max(0.,dot(wn,eye)),4.3);
        // A short wave can swing the reflected ray across the whole rim
        // within one pixel. Use the longer folds for the distant wall and
        // reserve the shorter slopes for local shading and glints.
        vec3 wave=vec3(.31*here.x+.59*here.y,.83*here.x-.47*here.y,.42*here.x+1.19*here.y);
        vec3 slow=sin(wave-clock*vec3(2.51,3.06,3.52));
        vec2 rising=vec2(dot(slow,vec3(.008,.011,.007)),dot(slow,vec3(.017,-.007,.013)));
        vec2 broad=(rising+.015*fold.xy)*activity*(1.-smoothstep(.17,1.27,waterFootprint));
        vec3 ridgeRay=reflect(-eye,normalize(vec3(broad.x,1.,broad.y)));
        ridgeRay.y=max(.015,ridgeRay.y);
        vec3 reflected=canyonReflection(wp+vec3(0.,1.85,0.),ridgeRay,waterFootprint);
        vec3 riverBody=mix(vec3(.105,.213,.185),vec3(.21,.31,.232),sunVisibility);
        riverBody*=.7+.58*lum(aerial);
        vec3 river=mix(riverBody,reflected,fres);
        ${waterContact?`
        vec3 shearGlint=max(reflected,riverBody*.99);
        river=mix(river,river*.71+.63*shearGlint,workingBank*seamGate*(peel.y*.73+shear*.23));
        `:''}
        // A current refracts the stationary bed. The camera sees farther into
        // clear shallows looking down than it does across the grazing surface.
        float shallows=(1.-smoothstep(2.,24.,-signedBank))*closeGround*(1.-surveyWeight);
        if(shallows>.001){
          float depth=clamp(.16-.093*signedBank,.12,2.1);
          vec3 transmitted=refract(-eye,wn,.7502);
          vec2 bottom=here+transmitted.xz*depth/max(.23,-transmitted.y),bedUv=bottom*.70;
          float bar=smoothstep(.28,.72,channelNoise(bottom*.105)+.12*(1.-channel));
          vec3 sandBed=texture2D(sand,bottom*.45).rgb*vec3(.90,.85,.70);
          vec3 bed=mix(gravel(bedUv)*vec3(.89,.94,.81),sandBed,.69*bar);
          vec3 bedTone=mix(vec3(.07,.105,.084),vec3(.50,.44,.31),smoothstep(.17,.74,lum(bed)));
          bed=mix(bed,bedTone,.45);
          vec3 micro=texture2D(pebbleNormal,bedUv).rgb*2.-1.;
          bed*=.72+.42*max(dot(normalize(vec3(micro.r,1.65,-micro.g)),sun),0.);
          float caustic=pow(clamp(1.-6.*abs(a.r-b.g),0.,1.),4.)*smallWave*sunVisibility;
          bed+=vec3(.18,.15,.081)*caustic*exp(-depth*.65);
          float clearView=pow(clamp(dot(eye,wn),0.,1.),.63)*exp(-depth*.43);
          vec3 clarity=mix(river,river*vec3(.66,1.03,.93)+vec3(.001,.033,.021),.7);
          vec3 clear=mix(clarity,bed,clamp(.17+1.16*clearView,0.,.95));
          river=mix(river,clear,shallows);
          float fringe=exp(-abs(signedBank-wash)*2.8)*smoothstep(.3,.75,channelNoise(here*.98)+.13*sin(shorePhase-clock));
          river+=fringe*vec3(.083,.076,.061);
        }
        if(surveyWeight>.002){
          // The 2014–16 USGS survey resolves asymmetric inner bars, scour pools
          // and patches of submerged vegetation below the regulated river.
          float waterDepth=surveyDepth;
          vec3 downRay=refract(-eye,wn,.7502);
          float inWater=waterDepth/max(.66,-downRay.y);
          vec2 refractedBed=here+downRay.xz*inWater;
          vec2 bedUv=(refractedBed-vec2(-2300.,-2900.))/vec2(2550.,3850.);
          vec2 quadrant=vec2(.5*bedUv.x,-.5*bedUv.y);
          float plant=texture2D(bankMap,quadrant+vec2(.5,1.)).b;
          float sandBank=texture2D(bankMap,quadrant+vec2(0.,.5)).b;
          float cobble=texture2D(bankMap,quadrant+vec2(.5,.5)).b;
          // Classes describe a bed patch, not the identity of each clast.
          // A sparse sand/gravel return retains some gravel and submerged growth.
          vec3 bedColor=mix(vec3(.48,.467,.377),vec3(.72,.654,.459),sandBank*.91);
          bedColor=mix(bedColor,vec3(.39,.391,.315),cobble*.88);
          float fineBed=1.-smoothstep(90.,225.,dist);
          // World-fixed coordinates keep adjacent flow cells on the same
          // sediment bed. Rotate ripple advection, never the absolute UV.
          vec2 bedAxes=refractedBed-vec2(-1000.,-1200.);
          float sway=.13*sin(bedAxes.x*1.7+clock*1.6+bedAxes.y*.4);
          float alongX=smoothstep(.15,.85,abs(dir.x));
          float carpet=mix(channelNoise(bedAxes.yx*vec2(.255,.78)),
                           channelNoise(bedAxes*vec2(.255,.78)),alongX);
          float patches=smoothstep(.23,.68,carpet);
          float cover=clamp(plant*(.39+.56*patches)+sandBank*.12*patches,0.,1.);
          bedColor=mix(bedColor,vec3(.219,.306,.135),cover);
          if(fineBed>.001 && inWater<7.5){
            vec2 grains=bedAxes*vec2(.27,.43);
            float sandTexture=lum(texture2D(sand,grains).rgb);
            vec2 gravelUv=refractedBed*(.43+.23*sandBank);
            vec3 clastPhoto=gravel(gravelUv);
            float stones=lum(clastPhoto);
            float fronds=mix(channelNoise(vec2(bedAxes.y*.98,(bedAxes.x+sway)*5.8)),
                             channelNoise(vec2(bedAxes.x*.98,(bedAxes.y+sway)*5.8)),alongX);
            float detail=mix(stones,sandTexture,.14+.68*sandBank);
            vec3 facet=texture2D(pebbleNormal,gravelUv).rgb*2.-1.;
            float pebbleRelief=.87+.29*max(dot(normalize(vec3(facet.r,.98,-facet.g)),sun),0.);
            float clasts=(1.-.72*sandBank)*(1.-.81*cover);
            float grainTone=clamp(.65+.80*detail+.64*cover*(fronds-.50),.50,1.38);
            // Preserve the photographed clast-to-clast color and size variation
            // in gravel shoals. Scale with refracted distance and mapped cover.
            vec3 stoneVariation=clamp(clastPhoto/max(stones,.1),vec3(.74),vec3(1.32));
            vec3 grainsColor=stoneVariation*mix(1.,clamp(stones*2.25,.38,1.65),.64*clasts);
            bedColor*=mix(vec3(1.),grainTone*mix(vec3(1.),grainsColor*pebbleRelief,clasts),fineBed);
          }
          float openSun=clamp(sunVisibility,0.,1.);
          vec3 skyFill=vec3(.45,.53,.56)*(.92+.42*openSky);
          vec3 wallBounce=plateau*vec3(.15,.105,.065)*(1.-openSky);
          vec3 bedLight=skyFill+wallBounce+openSun*vec3(.55,.466,.32);
          float lens=pow(clamp(1.-6.*abs(a.r-b.g),0.,1.),4.)*smallWave;
          bedColor=bedColor*bedLight*(1.+openSun*.18*lens*exp(-inWater*.62));
          // Beer-Lambert attenuation in wavelength bands. Red fades before
          // green on the sloping bench. At grazing angles the directionally
          // reflected real canyon remains dominant.
          vec3 transmission=exp(-inWater*vec3(.43,.203,.292));
          vec3 deepWater=mix(vec3(.058,.171,.165),vec3(.106,.271,.204),openSun);
          vec3 submerged=mix(deepWater,bedColor,transmission);
          vec3 surveyedRiver=mix(submerged,reflected,fres);
          ${waterContact?`surveyedRiver=mix(surveyedRiver,
            surveyedRiver*.72+.62*shearGlint,workingBank*seamGate*(peel.y*.66+shear*.22));`:''}
          river=mix(river,surveyedRiver,surveyWeight);
        }
        float glint=pow(max(dot(wn,normalize(sun+eye)),0.),155.);
        river+=vec3(.67,.48,.25)*glint*sunVisibility;
        ${waterContact?`
        float splitFilm=workingBank*seamGate*(shear*.64+peel.y*.49);
        vec3 skyEdge=max(reflected,vec3(.12,.24,.26));
        river+=skyEdge*splitFilm*.16;
        `:''}
        float lace=mix(channelNoise(p0*.90),channelNoise(p1*.90),weight);
        float broken=1.-smoothstep(.022,.123,abs(lace-.54));
        float foam=broken*(sheltered*.63+riffles*.11)*smoothstep(.44,.69,channelNoise(here*.23))*smallWave;
        // The flat regulated reach rarely carries persistent white foam.
        // Retain sparse surface streaks against rough, shallow banks.
        float marginBreak=(1.-smoothstep(.5,4.2,bankMeters))*(1.-smoothstep(.45,1.8,surveyDepth));
        foam*=mix(1.,.038+.70*marginBreak,surveyWeight);
        river=mix(river,vec3(.73,.74,.65),foam);
        ${atlas?`
        river+=max(reflected,vec3(.12,.25,.24))*separated*.26;
        `:''}
        // Submerged gravel fans alternate with deeper runs along the surveyed
        // bank. Their fixed bed remains visible through an advecting surface.
        float gravelFan=(1.-smoothstep(1.,23.,bankMeters))*(1.-smoothstep(.6,5.2,surveyDepth));
        float gravel=riverGrain(here*.13+wn.xz*.76);
        vec3 sandLight=vec3(.36,.32,.195)*(.61+.49*gravel)*(.50+.55*sunVisibility);
        river=mix(river,mix(sandLight,reflected,fres),gravelFan*(1.-fres)*.65);
        float currentStrip=channelNoise(vec2(dot(here,dir)*.018-clock*.011,dot(here,across)*.139));
        river+=((currentStrip-.48)*.17)*reflected*channel*(1.-fres);
        // Viewed from the rim, light scattered in the channel survives even
        // where the river is in the shadow of the cliff. Preserve the mapped
        // gravel near the bank and advect fine streaks with the existing flow.
        float wideRun=smoothstep(82.,265.,dist)*smoothstep(.1,11.,bankMeters);
        // Sample the overlapping parcels in world space. Projecting
        // absolute coordinates onto a varying tangent shears the texture
        // at the apex of the bend as the clock advances.
        float surge=mix(channelNoise(p0*.014),channelNoise(p1*.014),weight);
        vec2 offset=vec2(1.5*surge,-.87*surge);
        float drift=mix(channelNoise(p0*.073+offset),channelNoise(p1*.073+offset),weight);
        float sweep=smoothstep(.23,.74,mix(surge,drift,.39));
        float crossPool=mix(4.+bankMeters*.064,surveyDepth,surveyWeight);
        float depthPath=crossPool/sqrt(.4375+.5625*eye.y*eye.y);
        vec3 shelf=vec3(.38,.52,.32)*(.68+.53*sweep);
        vec3 jade=mix(vec3(.033,.205,.206),vec3(.081,.381,.304),sweep);
        jade=mix(jade,shelf,exp(-depthPath*vec3(.68,.22,.17)));
        float skyAccess=.53+.61*openSky+.42*sunVisibility;
        jade*=skyAccess;
        // Smooth, deep runs return the red wall. Where flow crosses
        // a submerged ledge, rippling facets scatter the cooler skylight.
        float rapids=smoothstep(.32,.86,drift+.24*riffles);
        vec3 skyTrace=mix(reflected,vec3(.31,.44,.52)*skyAccess,.08+.48*rapids);
        vec3 poolColor=mix(jade,skyTrace,clamp(.08+.75*fres+.27*rapids,.06,.94));
        river=mix(river,poolColor,wideRun*.91);
        // A low view into the channel looks through suspended minerals
        // and catches the warm wall reflected on the far faces of ripples.
        // The high rim view and shallow gravel fans retain their own optics.
        float lowReach=(1.-smoothstep(39.,165.,dist))*smoothstep(2.,13.,bankMeters);
        float deepView=lowReach*mix(channel,smoothstep(.28,3.2,surveyDepth),surveyWeight);
        float smallFacet=clamp(.5+1.64*b.g+1.09*a.r,0.,1.);
        float furrow=mix(channelNoise(p0*.73),channelNoise(p1*.73),weight);
        vec3 greenDepth=vec3(.018,.116,.104)*(.55+.35*openSky+.46*sunVisibility);
        vec3 warmWall=reflected*vec3(1.38,1.07,.86)+plateau*.075;
        vec3 lowWater=mix(greenDepth,warmWall,clamp(.12+.72*fres+.33*(smallFacet-.5),.02,.97));
        lowWater*=.63+.52*smallFacet+.23*furrow;
        river=mix(river,lowWater,deepView*.72);
        // Cross-river wind wrinkles the reflected sandstone. Backtrace
        // both wave trains with the same current as the near-bank foam.
        float leePool=smoothstep(.25,5.5,bankMeters)*(1.-smoothstep(86.,285.,dist));
        vec4 kx=vec4(.84,2.25,-3.58,5.67),kz=vec4(1.57,-.95,5.29,2.97);
        vec4 omega=sqrt(9.81*sqrt(kx*kx+kz*kz));
        vec4 chopPhase=-omega*clock+vec4(1.37,4.72,3.12,.67)+drift*3.1;
        // Rapid and slow bands bend by different amounts through an eddy.
        chopPhase+=vec4(6.5*a.x+2.2*furrow,5.4*a.y-3.4*surge,
                        3.2*b.z+6.2*a.y,4.9*b.y-5.3*a.x);
        // A submerged gravel tongue splits incoming wave fronts.
        // Spread the highlights across broken arcs instead of lighting
        // every intersection of two regular wave trains.
        float tongue=channelNoise(here*.32+vec2(.13*clock,-.081*clock));
        float branch=channelNoise(here.yx*.46+vec2(.075*clock,.18*clock));
        chopPhase+=vec4(tongue,branch,tongue-branch,tongue+branch)*vec4(3.2,4.7,3.8,5.1);
        vec4 faces=mix(sin(kx*p0.x+kz*p0.y+chopPhase),
                       sin(kx*p1.x+kz*p1.y+chopPhase),weight);
        faces*=1.-smoothstep(vec4(.68),vec4(2.4),waterFootprint*sqrt(kx*kx+kz*kz));
        float lightTurn=clamp(.5+dot(faces,vec4(.14,.103,.126,.095))+.79*dot(wn.xz,eye.xz),0.,1.);
        float scatter=smallWave*(.48*furrow+.27*branch+.25*tongue-.5);
        lightTurn=clamp(lightTurn+.52*scatter,.0,1.);
        float glints=smoothstep(.66,.96,lightTurn)*(.21+.63*furrow);
        vec3 wallTint=mix(vec3(.038,.126,.128),max(warmWall,plateau*.43),fres);
        vec3 skyBand=mix(vec3(.073,.192,.215),vec3(.39,.48,.56),glints);
        vec3 waveLight=mix(wallTint,skyBand,lightTurn*.75)*(.31+lightTurn+.37*openSky);
        vec3 barLight=mix(sandLight*vec3(.51,.68,.74),reflected,fres);
        river=mix(river,barLight,split.w*.83);
        // These small standing waves mostly catch reflected light from
        // the cliffs. The Colorado has little persistent surface foam.
        vec3 bowLight=mix(vec3(.24,.37,.35),vec3(.71,.69,.54),sunVisibility);
        river=mix(river,bowLight,split.z*(.37+.17*sunVisibility));
        color=mix(color,river,wet);
        // Let short sky reflections sit above the suspended silt, after
        // the channel lighting has resolved. Preserve the mouths of eddies.
        float returnWeight=wet*leePool*(.48+.32*deepView)*(1.-.71*split.z);
        waveLight+=vec3(.067,.094,.096)*lightTurn+vec3(.17,.15,.11)*glints;
        color=mix(color,waveLight,returnWeight);
        // A cool channel runs beneath the reflected sandstone. The
        // loaded water hides cobbles first at the outside of the bend.
        float depthTint=mix(bankMeters*.31,surveyDepth,surveyWeight);
        float deepPool=smoothstep(.12,2.3,depthTint);
        float nearReach=1.-smoothstep(235.,710.,dist);
        float tilt=clamp(.5+.93*(lightTurn-.5)+1.4*dot(eye.xz,wn.xz),.0,1.);
        vec3 shadedRun=mix(sandLight*vec3(.62,.74,.66),vec3(.033,.213,.187),deepPool);
        shadedRun*=.52+.48*openSky+.46*sunVisibility;
        vec3 returnCliff=warmWall*vec3(1.42,1.10,.98)+vec3(.064,.033,.016)*deepPool;
        float angle=pow(1.-clamp(eye.y,0.,1.),3.);
        vec3 bankLight=mix(shadedRun,returnCliff,clamp(.14+.27*tilt+.34*angle,0.,1.));
        float facets=smallWave*(furrow-.5)+.39*(surge-.5);
        bankLight*=clamp(.52+1.04*tilt+.44*facets,.44,1.68);
        bankLight+=vec3(.14,.15,.14)*glints*(.44+openSky);
        // The high red wall occludes much of the sky. Short facets
        // alternate between its warm return and cooler transmitted light.
        // Filter the two advected parcels before blending around the bend.
        vec2 push=vec2(1.32*furrow+.76*branch,.93*tongue-.43*drift);
        vec2 scale=vec2(1.89,3.47);
        float flake=mix(channelNoise(p0*scale+push),channelNoise(p1*scale+push),weight);
        float current=mix(channelNoise(p0*vec2(1.27,.53)+.41*push),
                          channelNoise(p1*vec2(1.27,.53)+.41*push),weight);
        float resolved=1.-smoothstep(.09,.39,waterFootprint);
        float slopeTurn=.43*(lightTurn-.5)+resolved*(.69*(flake-.5)+.21*(furrow-.5));
        float grazing=pow(1.-clamp(eye.y+slopeTurn,.035,1.),4.7);
        vec3 clearRun=mix(sandLight*vec3(.57,.65,.60),vec3(.020,.140,.133),deepPool);
        vec3 wall=returnCliff*vec3(1.12,.98,.91)+vec3(.051,.026,.017);
        vec3 rockReturn=mix(clearRun,wall,.13+.82*grazing);
        rockReturn*=clamp(.95-1.56*slopeTurn+.62*(drift-.5),.38,1.64);
        rockReturn+=vec3(.15,.21,.23)*resolved*smoothstep(.52,.85,.73*flake+.27*current+.33*(tilt-.5));
        bankLight=mix(bankLight,rockReturn,.73*(1.-smoothstep(.19,1.3,waterFootprint)));
        color=mix(color,bankLight,wet*nearReach*smoothstep(.32,2.6,bankMeters)*.91*(1.-split.w)*(1.-.78*split.z));
        // Reflected mesas appear in the broad dark runs. The steeper
        // facets catch the bright shelves above the waterline.
        float incidence=clamp(dot(eye,wn),.0,1.);
        float specular=.021+.979*pow(1.-incidence,5.);
        vec3 depthColor=mix(sandLight*vec3(.43,.54,.51),vec3(.048,.175,.173),deepPool);
        float litShelf=smoothstep(.03,.31,refl.y);
        vec3 sandstone=reflected*mix(vec3(.94,1.02,1.07),vec3(1.09,1.06,.98),litShelf);
        vec3 smoothRun=mix(depthColor,sandstone,clamp(.18+.79*specular+.16*fold.z,.0,.96));
        // The unbroken sky sits higher than the lit wall in the
        // reflected field. Keep its cool band below the sandstone.
        float ochre=smoothstep(.0,.45,reflected.r-reflected.b);
        float glimmer=smoothstep(.46,.87,.48*fold.z+.26*current+.26*furrow);
        float rippleFace=clamp(.49+2.43*dot(wn.xz,eye.xz)+.69*(fold.z-.5),0.,1.);
        smoothRun*=.52+.93*rippleFace+.23*ochre;
        smoothRun+=glimmer*vec3(.16,.13,.10)*(.24+.76*ochre);
        float openChannel=wet*nearReach*smoothstep(.6,5.2,bankMeters)*(1.-split.w)*(1.-.76*split.z);
        color=mix(color,smoothRun,.64*openChannel);
        // Lateral gravel fans remain under the surface at the bend.
        // Across the deep channel the cliff return is interrupted by
        // the dark backs and sun-facing shoulders of the larger folds.
        vec3 lens=refract(-eye,wn,.7502);
        float pathLength=depthTint/max(.52,-lens.y);
        vec3 gravelColor=sandLight;
        if(pathLength<2.7&&waterFootprint<.55){
          vec2 lensPoint=here+lens.xz*pathLength;
          gravelColor=riverGravel(lensPoint,waterFootprint,sun,sandLight,.74);
        }
        vec3 baseWater=mix(vec3(.008,.056,.055),vec3(.022,.216,.176),sweep);
        vec3 currentLight=mix(baseWater,gravelColor,exp(-1.87*pathLength));
        // A train entering a shear line refracts across the eddy.
        // Follow the two moving parcels rather than rotating the map
        // around a different absolute position on each bend.
        vec2 turn=vec2(parcelNoise(here*.067),parcelNoise(here.yx*.13));
        vec2 shearScale=vec2(.42,1.07);
        mat2 rippleAxis=mat2(.71,.704,-.704,.71);
        float frontLight=mix(parcelNoise((rippleAxis*p0)*shearScale+turn*2.4),
                             parcelNoise((rippleAxis*p1)*shearScale+turn*2.4),weight);
        float line=mix(parcelNoise(p0*.66+.74*frontLight),parcelNoise(p1*.66+.74*frontLight),weight);
        float driftEdge=(.62*frontLight+.38*line-.5)*smallWave;
        float shoulder=clamp(.52+.40*(fold.z-.5)+.38*dot(eye.xz,wn.xz)+.87*driftEdge,.0,1.);
        float softFresnel=.022+.978*pow(1.-clamp(eye.y+.18*driftEdge+.023*dot(eye.xz,fold.xy),0.,1.),5.);
        float exposed=clamp(.089+.57*softFresnel+.41*shoulder+.12*driftEdge,0.,.88);
        vec3 wallBack=reflected*vec3(1.04,.94,.83)*(.76+.46*shoulder);
        vec3 run=mix(currentLight,wallBack,exposed);
        run*=.57+.53*shoulder+.31*fold.z+.24*driftEdge;
        run+=vec3(.046,.071,.079)*glimmer*openSky;
        float access=wet*smoothstep(.02,1.47,bankMeters)*(1.-smoothstep(107.,286.,dist));
        // Deep water returns cooler diffuse light in the lee of the
        // cliff. Keep bands of sand in shallow, slowly flowing pockets.
        float runDepth=smoothstep(.46,4.2,depthTint);
        vec3 teal=mix(vec3(.024,.127,.119),vec3(.006,.058,.076),runDepth);
        float slipLight=clamp(.45+1.26*driftEdge+.35*(sweep-.5),0.,1.);
        // A thin sheet of suspended sediment cools the deep reach.
        // Keep the warm cliff in the faces angled towards the rim.
        float faceRoll=clamp(.5-3.1*dot(eye.xz,wn.xz)+.39*(fold.z-.5),.0,1.);
        float turnF=pow(1.-clamp(eye.y+.22*driftEdge+.022*dot(eye.xz,fold.xy),0.,1.),5.);
        float warm=smoothstep(.012,.205,reflected.r-reflected.b);
        float wallF=turnF+(1.-turnF)*(.023+.23*slipLight+.16*faceRoll+.14*warm);
        vec3 suspended=mix(vec3(.012,.157,.163),vec3(.031,.292,.241),sweep);
        vec3 tint=mix(suspended,wallBack*vec3(1.37,1.17,1.08),wallF);
        tint*=.68+.75*faceRoll;
        float shadeLine=smoothstep(.36,.86,.45*drift+.55*surge);
        run=mix(run,tint,deepPool*(.80+.14*shadeLine));
        run=mix(run,gravelColor*(.46+.58*slipLight),.65*gravelFan*(1.-softFresnel));
        // Return the broken edge of the cliff to the short wavelets.
        // Attenuate the fine band on either side of the parcel wrap.
        float shortWave=clamp(.54*(fold.z-.5)+.67*(flake-.5)+.46*(furrow-.5),-.51,.51);
        float edgeTurn=clamp(.49+shortWave+.07*dot(eye.xz,fold.xy),0.,1.);
        vec3 detailLight=mix(teal,wallBack,.08+.65*edgeTurn);
        detailLight*=.63+.85*edgeTurn;
        run=mix(run,detailLight,resolved*deepPool*.22);
        color=mix(color,run,.84*access);
        // At the overlook a pixel spans multiple current lines. Retain
        // the filtered wall reflection over the cool, deep channel.
        // Follow the advected parcels with a broader band of suspended
        // sediment. Keep the gravel and the low river view unchanged.
        float highBend=wet*smoothstep(80.,229.,cameraPosition.y-wp.y)*smoothstep(.7,12.,bankMeters);
        vec2 runAlong=dir*7.;
        float loadA=channelNoise(p0*.028)+channelNoise((p0+runAlong)*.028);
        float loadB=channelNoise(p1*.028)+channelNoise((p1+runAlong)*.028);
        float parcel=.50*mix(loadA,loadB,weight);
        float silt=smoothstep(.24,.81,.66*parcel+.34*surge);
        vec3 channelColor=mix(vec3(.044,.284,.261),vec3(.192,.422,.293),silt);
        channelColor*=.60+.36*openSky+.33*sunVisibility;
        float turnLight=clamp(.43+.51*(drift-.5)+.42*(surge-.5)+.15*fold.z,.0,1.);
        float sedimentShare=runDepth*(.39+.21*turnLight)*(1.-.80*softFresnel);
        vec3 reachLight=mix(color,channelColor,sedimentShare);
        reachLight*=.86+.31*turnLight;
        color=mix(color,reachLight,highBend);
      }
      /* landscape canyon */
      // Resolve the colour of dry rock before adding the atmosphere. The
      // overlook, aerial and bank lighting are all display-referred here.
      float dryReach=(1.-wet)*smoothstep(38.,145.,dist)*(1.-smoothstep(4800.,11200.,dist));
      if(dryReach>.001){
        // Measure the grade of the broad shelves independently of the fine
        // triangles. At sunset even a shallow wash can turn away from the sun.
        // Heights come from the same four-metre survey as the river reflections.
        float bench=region*smoothstep(.69,.96,normal.y)*smoothstep(18.,74.,wp.y);
        if(bench>.001){
          vec2 stepX=vec2(36.,0.),stepZ=stepX.yx;
          float west=groundHeight(wp.xz-stepX),east=groundHeight(wp.xz+stepX);
          float north=groundHeight(wp.xz-stepZ),south=groundHeight(wp.xz+stepZ);
          float centre=dot(valleyLight.rg,vec2(1020.,3.984375))-250.;
          vec3 grade=normalize(vec3(west-east,72.,north-south));
          float bend=centre-.25*(west+east+north+south);
          // A single sample over a cliff edge is not a mesa slope.
          float support=1.-smoothstep(12.,42.,max(abs(west-east),abs(north-south)));
          float tilt=dot(mix(grade,normal,.37),sun)-sun.y;
          float hollow=smoothstep(.12,2.55,-bend);
          float spur=smoothstep(.21,3.2,bend);
          float sideLight=clamp(tilt*2.45,-.46,.31)*sunVisibility;
          vec3 raking=vec3(1.)+vec3(1.11,.93,.67)*sideLight
                     +vec3(.11,.083,.06)*spur-vec3(.28,.22,.14)*hollow;
          color*=mix(vec3(1.),raking,bench*support*dryReach);
        }
        // A shaded cliff still receives light from the sky and the sunlit
        // opposite bank. Use the registered wall photograph where the fitted
        // depth agrees, falling back to the scanned beds behind the bend.
        float wall=smoothstep(.045,.61,1.-normal.y);
        float shelter=1.-sunVisibility*smoothstep(.0,.36,incidence);
        vec3 mineralFace=mix(cliffColor,sandstone,clamp(overlook.a,0.,1.));
        vec3 skylight=vec3(.46,.54,.69)*(.52+.48*openSky);
        vec3 bounce=vec3(.31,.155,.073)*(1.-.68*openSky)*(.59+.41*max(normal.y,0.));
        float fill=wall*shelter*(1.-smoothstep(.12,.45,lum(color)));
        vec3 lit=color+max(mineralFace*(skylight+bounce)-color,vec3(0.))*.69*fill;
        // Tone the brightest faces together so the red channel retains the
        // cross beds instead of saturating first on the sun-facing rim.
        float peak=max(lit.r,max(lit.g,lit.b));
        float shoulder=max(0.,peak-.53);
        float compressed=peak-shoulder*shoulder/(shoulder+.47);
        // As the sunlit red channel nears saturation the lighter sandstone
        // loses chroma. Preserve differences between adjacent bright beds.
        float bleach=smoothstep(.82,2.28,peak);
        lit=mix(lit*(compressed/max(.001,peak)),vec3(compressed)*vec3(1.,.89,.72),.63*bleach);
        lit*=1.+wall*clamp(.40*(beds-.5)+.047*layer,-.15,.09);
        // Across the bend the cliff exposes thick dune sets above ledges of
        // harder sandstone. Give each set a different dip and oxidation,
        // following the same absolute elevations on both sides of a buttress.
        float ledgeZ=wp.y+.021*wp.x-.013*wp.z+.47*longWave;
        vec2 strike=vec2(.75*wp.x+.66*wp.z,ledgeZ);
        vec3 setA=bandScan(strike/vec2(289.,97.));
        vec3 setB=bandScan(vec2(wp.z*.011,ledgeZ*.024+.33*setA.g));
        float hard=smoothstep(.45,.68,.66*setA.r+.34*setB.g);
        float varnished=smoothstep(.09,.60,.45*setA.b+.55*setB.b);
        float bedding=channelNoise(strike/vec2(284.,16.)+.32*setA.rg);
        float pale=smoothstep(.24,.68,bedding+.35*(hard-.5));
        vec3 oxide=mix(vec3(.73,.49,.36),vec3(1.08,1.17,1.26),pale);
        oxide*=1.-.44*varnished;
        // The shaded wall picks up the warm light of the opposite cliff.
        vec3 fillLight=vec3(.22,.122,.073)*(.56+.44*openSky);
        vec3 stained=lit*oxide*(.84+.27*hard)+fillLight*shelter*(.48+.36*pale);
        lit=mix(lit,stained,wall*(.88-.22*mappedBed));
        // Cast out from the receiver towards the opposite bank. A ledge
        // opposite a sunlit wall picks up warm reflected light. The same
        // strata around the next bend may only see blue sky.
        float stoneTilt=0.,hollow=0.;
        if(wall>.01){
          vec2 outward=normal.xz/max(.01,length(normal.xz));
          float bounceHeight=0.,bankAngle=0.;
          vec3 bankLight=vec3(.0);
          for(int i=0;i<5;i++){
            float range=92.+83.*float(i)+36.*float(i*i);
            vec2 point=wp.xz+range*outward;
            vec2 ridge=textureLod(terrainField,vec2(point.x,-point.y)/6400.+.5,0.).rg;
            float high=dot(ridge,vec2(1020.,3.984375))-250.-wp.y;
            float angle=smoothstep(-.04,.44,high/range);
            float arc=angle*(1.-bounceHeight);
            vec2 opposite=vec2(point.x,-point.y)/6400.+.5;
            float rim=min(min(opposite.x,opposite.y),min(1.-opposite.x,1.-opposite.y));
            float view=arc*smoothstep(.0,.04,rim);
            bankLight+=view*textureLod(bankRadiance,opposite,3.7).rgb;
            bankAngle+=view;
            bounceHeight+=arc;
          }
          float facing=smoothstep(-.35,.86,-dot(outward,sun.xz));
          float warm=shelter*bounceHeight*facing;
          vec2 fall=vec2(.81*wp.x-.59*wp.z,wp.y);
          float bend=channelNoise(fall/vec2(68.,149.));
          float streak=channelNoise(fall/vec2(17.,59.)+bend*.81);
          float cut=channelNoise(strike/vec2(126.,9.)+bend*.31);
          float lip=smoothstep(.22,.86,.18*bend+.82*cut);
          float runs=smoothstep(.42,.83,streak)*(.55+.45*bend);
          vec3 bounceFace=lit*mix(vec3(.75,.68,.62),vec3(1.24,1.14,1.03),lip);
          bounceFace+=vec3(.32,.129,.047)*warm*(.65+.35*lip);
          bounceFace+=vec3(.079,.047,.026)*shelter*(1.-bounceHeight)*openSky;
          bounceFace*=mix(vec3(1.),vec3(.72,.77,.84),runs);
          // Follow the bedding in elevation across the bend. Keep the
          // scanned wall relief at ridge distance by sampling a broader
          // set of ledges, in the same orientation as the close face.
          float shelfY=ledgeZ+.85*(setA.g-.5)+1.7*(setB.r-.5);
          vec2 sectionX=vec2(wp.z*sign(normal.x)/85.,shelfY/41.);
          vec2 sectionZ=vec2(-wp.x*sign(normal.z)/85.,shelfY/41.);
          ${scannedRock?`
          vec3 faceX=texture(wallRelief,vec3(sectionX,0.)).rgb;
          vec3 faceZ=texture(wallRelief,vec3(sectionZ,0.)).rgb;
          `:`
          vec3 faceX=texture2D(wallRelief,sectionX).rgb;
          vec3 faceZ=texture2D(wallRelief,sectionZ).rgb;
          `}
          float axis=smoothstep(.24,.76,sideMix);
          vec3 relief=mix(faceX,faceZ,axis);
          vec3 tangent=vec3(-outward.y,0.,outward.x);
          vec3 rise=normalize(vec3(0.,1.,0.)-normal*normal.y);
          vec3 slabN=normalize(normal+5.1*(tangent*(relief.x-.5)+rise*(relief.y-.5)));
          float skyFace=dot(slabN-normal,vec3(0.,1.,0.));
          float litFace=dot(slabN-normal,sun)*sunVisibility;
          float occluded=1.-smoothstep(.47,.94,relief.b);
          float tilt=clamp(1.37*skyFace+1.14*litFace-1.25*occluded,-1.59,.87);
          stoneTilt=.51*skyFace+.68*litFace;
          hollow=occluded;
          vec3 crossLight=bounceFace*exp2(tilt);
          crossLight+=vec3(.162,.085,.046)*max(0.,skyFace)*shelter*openSky;
          bounceFace=mix(bounceFace,crossLight,1.-smoothstep(1500.,4200.,dist));
          // Weight the opposite bank by its visible angle. Use the same
          // reflected colour as the river, filtered over a broad patch of
          // sandstone. Shelves see more of the sky, the recesses below
          // them receive the red return from the sunlit bank.
          vec3 returnLight=bankLight/max(.001,bankAngle);
          float horizon=smoothstep(.04,.59,bankAngle);
          float exposure=smoothstep(.06,.63,lum(returnLight))*horizon;
          float cutFace=clamp(.18+.49*lip+.24*hard+.21*skyFace,.02,1.);
          float reliefShadow=clamp(.41+.79*cutFace-.29*occluded,.19,1.16);
          vec3 reflected=returnLight*vec3(.84,.58,.34)*(.23+.77*exposure);
          vec3 openFace=vec3(.124,.091,.071)*(.63+.37*openSky);
          vec3 skylightFace=vec3(.14,.16,.19)*max(0.,skyFace+.2)*(1.-.57*horizon);
          vec3 incidentLight=(reflected+openFace+skylightFace)*reliefShadow;
          float absorb=(1.-.67*runs)*(.63+.49*pale);
          float hidden=shelter*(1.-smoothstep(.20,.55,lum(bounceFace)));
          bounceFace+=incidentLight*absorb*hidden;
          // Close the gaps left by a thin ledge that falls between the
          // ridge samples. Keep indirect light in the blue shade too.
          vec3 dust=vec3(.245,.122,.061)*(.37+.63*openSky);
          vec3 ferric=mix(vec3(.36,.19,.106),vec3(.66,.405,.242),cutFace);
          float dryGroove=clamp(.41+.76*pale+.35*lip-.47*runs,.23,1.26);
          vec3 bedTint=ferric*dryGroove+skylightFace*.63;
          float skyDoor=smoothstep(.04,.74,slabN.y+.25);
          vec3 canyonLight=bedTint*(.54+.55*skyDoor+.37*exposure)+.52*reflected+dust;
          float retained=1.-smoothstep(.24,.72,lum(bounceFace));
          bounceFace=mix(bounceFace,max(bounceFace,canyonLight),shelter*retained*.76);
          bounceFace*=mix(vec3(1.),vec3(.86,.95,1.06),smoothstep(.37,.94,bounceFace.r));
          lit=mix(lit,bounceFace,wall);
        }
        // Dry, rolling uplands retain pale windblown deposits on the higher
        // rims. Preserve level roads and the survey in the immediate foreground.
        float plateauWeight=bench*smoothstep(120.,390.,dist)*smoothstep(143.,255.,wp.y);
        vec3 oxideStain=bandScan(wp.xz/vec2(810.,586.)+vec2(.18,.30));
        float weather=channelNoise(wp.xz*.0031+.9*oxideStain.rg);
        float stain=smoothstep(.23,.79,weather+1.6*(oxideStain.r-.53));
        vec3 mesaTint=mix(vec3(.52,.47,.49),vec3(1.12,1.22,1.36),stain);
        lit*=mix(vec3(1.),mesaTint,plateauWeight*.87);
        // Where the exposed shelf wraps onto the plateau, dip and
        // erosion interrupt the pale cap at the edge of the cliff.
        vec2 shelf=mat2(.89,.456,-.456,.89)*wp.xz;
        vec2 wash=shelf/vec2(94.,49.)+.21*oxideStain.rg;
        vec4 ledge=texture2D(strata,wash);
        float slope=ledge.a-texture2D(strata,wash+.048*sun.xz).a;
        float paleSand=clamp((lum(ledge.rgb)-.41)*1.73+.31*(stain-.5),-.57,.59);
        float lowLight=clamp(2.94*slope*sunVisibility+paleSand,-.91,.62);
        float capRock=smoothstep(.42,.93,normal.y)*(1.-smoothstep(1300.,3200.,dist));
        lit*=exp2(lowLight*capRock);
        // Trace wind-worn shelves across the rim. Project into the
        // bedding plane, then light each step from the neighbouring scan
        // sample on its sunward side. Leave mapped scrub and the river alone.
        float shelfMask=capRock*smoothstep(141.,248.,wp.y)*
            (1.-smoothstep(.015,.092,aerial.g-aerial.r));
        if(shelfMask>.005){
          vec2 grainDir=mat2(.89,.456,-.456,.89)*sun.xz;
          vec2 foot=shelf+vec2(3.4,-.98)*wp.y;
          vec2 layerUV=foot/vec2(134.,37.)+.24*(oxideStain.gb-.5);
          vec4 crossSection=texture2D(strata,layerUV);
          vec4 lipSample=texture2D(strata,layerUV+.92*grainDir/vec2(134.,37.));
          float band=.44*lum(crossSection.rgb)+.56*crossSection.a;
          float upper=.44*lum(lipSample.rgb)+.56*lipSample.a;
          float flake=smoothstep(.24,.72,band);
          float worn=smoothstep(.14,.73,lum(oxideStain)+.55*(band-.43));
          vec3 ferric=vec3(.57,.49,.51);
          vec3 paleBed=vec3(1.01,1.11,1.28);
          vec3 tone=mix(ferric,paleBed,worn);
          float rake=clamp((band-upper)*3.1,-.91,.68)*sunVisibility;
          vec3 plate=lit*tone*exp2(rake+.71*(flake-.68));
          float film=smoothstep(.42,.95,plate.r);
          plate=mix(plate,vec3(lum(plate))*vec3(1.19,1.03,.89),.41*film);
          lit=mix(lit,plate,.87*shelfMask);
        }
        // Use the fitted overlook photograph to set the colour of
        // exposed sandstone. Fall back to the scanned wall where the
        // camera cannot see the corresponding point in the photograph.
        float shelterBand=smoothstep(3.,41.,wp.y);
        vec3 bed=mix(cliffColor,overlook.rgb,clamp(mappedBed*1.6,0.,1.));
        float broad=lum(bed);
        float sunFace=sunVisibility*smoothstep(-.055,.39,dot(normal,sun));
        float edgeLight=smoothstep(.24,.92,openSky);
        vec3 reflectedSky=mix(vec3(.31,.25,.24),vec3(.49,.47,.50),edgeLight);
        vec3 redReturn=vec3(.18,.071,.038)*(1.-.64*edgeLight);
        vec3 beam=vec3(.59,.45,.32)*sunFace;
        vec3 brick=mix(vec3(.31,.154,.092),vec3(.79,.61,.48),pale);
        vec3 pigment=mix(brick,bed,.61)*mix(.69,1.09,hard);
        vec3 slabLight=pigment*(reflectedSky+redReturn+beam);
        slabLight*=.74+.53*smoothstep(.22,.74,broad);
        float faceWeight=(.54+.46*wall)*shelterBand;
        // Keep the relief of the cross beds as the exposed ridges
        // approach white. Preserve the warmer return below the lip.
        float top=max(.0,slabLight.r-.49);
        slabLight*=1.-top*top/((top+.29)*max(.49,slabLight.r));
        vec3 washed=mix(slabLight,lit,.34);
        float ridge=clamp((lum(lit)-lum(slabLight))/(.18+lum(slabLight)),-.75,.72);
        // In direct sun the photo sets the hue. Retain hollows under
        // overhanging beds instead of filling them with reflected light.
        float ledgeLight=mix(.33,.52,wall*smoothstep(.02,.44,sunFace));
        washed*=1.+ledgeLight*ridge;
        lit=mix(lit,washed,faceWeight);
        // The cross-bed scan resolves the ribs shadowed by the lip
        // above. Carry that indirect light through the colour fit as
        // the sunlit upper wall approaches saturation.
        float shelfShade=clamp(.71*(hard-.46)+1.10*(bedding-.50)-.45*varnished,-.94,.65);
        float sunReach=wall*shelterBand*(.26+.74*sunFace);
        vec3 layerTint=mix(vec3(.82,.69,.62),vec3(1.02,1.11,1.22),pale);
        vec3 section=lit*layerTint*exp2(.65*shelfShade);
        section+=vec3(.034,.038,.049)*max(0.,-shelfShade);
        float cap=max(.0,section.r-.71);
        section*=1.-cap*cap/((cap+.21)*max(section.r,.71));
        lit=mix(lit,section,sunReach);
        // A projecting shelf can shade the bed below it even when
        // the far rim is in full sun. Sample a short
        // elevation profile along the solar bearing in the bank survey.
        float extent=wall*shelterBand*(1.-smoothstep(1900.,4200.,dist));
        if(extent>.001){
          vec2 bearing=sun.xz/max(.08,length(sun.xz));
          float tangentY=sun.y/max(.08,length(sun.xz));
          float shade=0.;
          for(int n=0;n<5;n++){
            float k=float(n);
            float stepM=6.+4.6*k+3.4*k*k;
            vec2 hit=wp.xz+bearing*stepM;
            vec2 packedY=textureLod(terrainField,vec2(hit.x,-hit.y)/6400.+.5,0.).rg;
            float obstacle=dot(packedY,vec2(1020.,3.984375))-250.;
            float clearance=wp.y+stepM*tangentY-obstacle;
            shade=max(shade,1.-smoothstep(-6.-.13*stepM,2.+.04*stepM,clearance));
          }
          // Reapply the scanned relief after the photographic colour
          // fit. Rust in a recess should keep its iron colour in shade.
          float door=sunFace*(1.-shade);
          float inset=clamp(.43*varnished+.72*hollow-.38*stoneTilt,.0,1.);
          float key=clamp(.41*stoneTilt+.32*(bedding-.5)+.11*hard-.34*inset,-.93,.46);
          vec3 pigmentLight=lit*exp2(key);
          vec3 cool=vec3(.68,.63,.65)+.21*openSky;
          vec3 oxideLight=mix(cool,vec3(.77,.80,.89),door);
          vec3 iron=vec3(.072,.041,.029)*(.27+.73*openSky);
          vec3 ambient=iron+vec3(.021,.030,.046)*max(.0,1.-inset);
          vec3 cliff=pigmentLight*oxideLight*(1.-.34*shade)+ambient*(1.-door);
          float excess=max(0.,lum(cliff)-.32);
          cliff/=1.+1.29*excess;
          float powder=smoothstep(.23,.61,lum(cliff));
          cliff=mix(cliff,vec3(lum(cliff))*vec3(1.21,1.04,.83),.32*powder);
          lit=mix(lit,cliff,.96*extent);
        }
        color=mix(color,lit,dryReach);
      }
      // The local ground overlay stops short of the active waterline.
      // Carry dry sandstone down to the wash on the underlying survey,
      // keeping the wet fraction and the height of the bank unchanged.
      float beach=closeGround*(1.-wet)*(1.-smoothstep(2.,15.,signedBank))
                  *smoothstep(.20,.59,normal.y)*(1.-smoothstep(8.,18.,wp.y));
      if(beach>.001){
        float sandPatch=channelNoise(wp.xz*.36+1.1*grains);
        float silt=channelNoise(wp.xz*2.42);
        float variation=.68+.42*sandPatch+.19*silt+.31*(grains-.5);
        vec3 sandReturn=vec3(.76,.345,.152)*variation*(1.+.12*sunVisibility);
        sandReturn*=mix(vec3(.94,.91,.89),vec3(1.),smoothstep(.0,2.1,signedBank+.53*(silt-.5)));
        float lip=1.-smoothstep(.17,1.64,abs(signedBank-wash+.23*(silt-.5)));
        vec3 washed=mix(sandReturn,vec3(.23,.162,.109)*variation,.72);
        color=mix(color,sandReturn,beach*.94);
        color=mix(color,washed,lip*closeGround*.46);
      }
      vec3 haze=mix(vec3(.67,.625,.64),vec3(.85,.70,.60),pow(max(dot(-eye,sun),0.),3.));
      float dusty=.000030+.000041*exp(-max(0.,wp.y+cameraPosition.y-50.)/380.);
      color=mix(color,haze,1.-exp(-dist*dusty));gl_FragColor=vec4(color,1.);
    }`;
  const scarp=texture('canyon-scarp.webp',true);
  const wallRelief=scannedRock?closeRock.canyonTexture(THREE):texture('canyon-scarp-relief.webp',true);
  function material(file){
    return new THREE.ShaderMaterial({extensions:{derivatives:true},uniforms:{...shared,strata:{value:scarp},wallRelief:{value:wallRelief},photo:{value:texture(file)}},vertexShader:vertex,fragmentShader:fragment});
  }
  const seams=new Map();
  function joinEdge(mat,pos,norm,uv,first,stride,steps,depth){
    let data=seams.get(mat);
    if(!data){data={p:[],n:[],uv:[],ix:[]};seams.set(mat,data);}
    const firstVertex=data.p.length/3;
    for(let j=0;j<=steps;j++){
      const i=first+j*stride,x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
      data.p.push(x,y,z,x,y-depth,z);
      for(let k=0;k<2;k++){data.n.push(norm.getX(i),norm.getY(i),norm.getZ(i));data.uv.push(uv.getX(i),uv.getY(i));}
      if(j>0){
        const b=firstVertex+j*2;
        data.ix.push(b-2,b-1,b,b,b-1,b+1,b,b-1,b-2,b+1,b-1,b);
      }
    }
  }
  function patch(left,north,width,steps,mat,photoX,photoZ,photoSize){
    const nearbySurvey=landmarkTerrain||shelfSurvey;
    if(nearbySurvey){
      const [l,t,r,b]=nearbySurvey.rect;
      if(left<r&&left+width>l&&north<b&&north+width>t)landmarkGroundMaterials.add(mat);
    }

    const geo=new THREE.PlaneGeometry(width,width,steps,steps);
    geo.rotateX(-Math.PI/2);const pos=geo.attributes.position,uv=geo.attributes.uv,normal=geo.attributes.normal;
    const d=width/steps*.5;
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i)+left+width/2,z=pos.getZ(i)+north+width/2;
      pos.setXYZ(i,x,elevation(x,z),z);
      uv.setXY(i,(x-photoX)/photoSize,1-(z-photoZ)/photoSize);
      const nx=elevation(x-d,z)-elevation(x+d,z),nz=elevation(x,z-d)-elevation(x,z+d);
      const len=Math.hypot(nx,2*d,nz);normal.setXYZ(i,nx/len,2*d/len,nz/len);
    }
    // At a change of mesh spacing the two edge polylines can differ on a
    // steep cliff. Carry the exposed edge down behind its neighbour so the
    // sky never leaks through a survey tile.
    function depthAt(coordinate,begin,end,axis){
      if(Math.abs(coordinate)===3200&&begin>=-3200&&end<=3200)return 160;
      if(axis==='x'&&(coordinate===-1600||coordinate===0)&&begin>=-800&&end<=800)return 90;
      if(axis==='z'&&Math.abs(coordinate)===800&&begin>=-1600&&end<=0)return 90;
      return 0;
    }
    const edges=[
      [depthAt(left,north,north+width,'x'),0,steps+1],
      [depthAt(left+width,north,north+width,'x'),steps,steps+1],
      [depthAt(north,left,left+width,'z'),0,1],
      [depthAt(north+width,left,left+width,'z'),steps*(steps+1),1]
    ];
    for(const [depth,first,stride] of edges)if(depth)joinEdge(mat,pos,normal,uv,first,stride,steps,depth);
    scene.userData.flightGround?.refine(THREE,geo,elevation,steps,steps);
    geo.computeBoundingSphere();const tile=new THREE.Mesh(geo,mat);
    tile.userData.reliefBase=true;
    tile.userData.terrainCaster=true;
    scene.add(tile);
  }
  const horizon=material('canyon-horizon.webp');
  for(let j=0;j<8;j++)for(let i=0;i<8;i++){
    if((i===3||i===4)&&(j===3||j===4))continue;
    patch(-12800+i*3200,-12800+j*3200,3200,136,horizon,-12800,-12800,25600);
  }
  for(let j=0;j<4;j++)for(let i=0;i<4;i++){
    const mat=material('canyon-a'+(j*4+i)+'.webp');
    const px=-3200+i*1600,pz=-3200+j*1600;
    for(let b=0;b<2;b++)for(let a=0;a<2;a++){
      const x=px+a*800,z=pz+b*800;
      const finePatch=x>=-1600&&x<0&&z>=-800&&z<800;
      patch(x,z,800,finePatch?160:64,mat,px,pz,1600);
    }
  }
  const joins=new THREE.Group();joins.name='Survey tile joins';
  for(const [mat,data] of seams){
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(data.p,3));
    geo.setAttribute('normal',new THREE.Float32BufferAttribute(data.n,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(data.uv,2));geo.setIndex(data.ix);
    const seam=new THREE.Mesh(geo,mat);
    seam.userData.terrainCaster=true;
    joins.add(seam);
  }
  scene.add(joins);
  // The immediate basin is drawn as two triangles per height-field cell.
  // Place loose rocks on the visible triangles even where the cliff toe
  // falls between DEM samples.
  function rockSurface(x,z){
    const step=x>=-1600&&x<0&&z>=-800&&z<800?5:12.5;
    const x0=Math.floor(x/step)*step,z0=Math.floor(z/step)*step;
    const u=(x-x0)/step,v=(z-z0)/step;
    const b=elevation(x0+step,z0),c=elevation(x0,z0+step);
    if(u+v<=1)return (1-u-v)*elevation(x0,z0)+u*b+v*c;
    return (u+v-1)*elevation(x0+step,z0+step)+(1-v)*b+(1-u)*c;
  }
  // Eroded beds emerge from the mapped sandstone footwall. The same triangles
  // paint a local height grid for clearance near the overhanging rims.
  const outcrops=[];
  const outcropMaterial=new THREE.ShaderMaterial({uniforms:shared,
    vertexShader:'varying vec3 p,n;varying float recess;attribute float cavity;void main(){p=position;n=normal;recess=cavity;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 p,n;varying float recess;uniform sampler2D crossbeds,terrainField,strata,grain;uniform vec3 sun;`+localBeds+`
      void main(){
        vec3 N=normalize(n);vec3 weights=pow(abs(N),vec3(4.));weights/=max(.001,weights.x+weights.y+weights.z);
        float bedding=p.y+.31*sin(p.z*.17)+.53*sin(p.z*.042+p.x*.12);
        vec3 sides=texture2D(strata,vec2(p.z*.105,bedding*.23)).rgb*weights.x+
                   texture2D(strata,vec2(p.x*.105,bedding*.23)).rgb*weights.z;
        vec3 cap=texture2D(grain,p.xz*.18).rgb;
        float luma=dot(sides+cap*weights.y,vec3(.299,.587,.114));
        float vein=.5+.5*sin(bedding*4.4+.7*sin(p.z*.36)+2.*luma);
        vec3 stone=mix(vec3(.41,.255,.160),vec3(.80,.539,.339),smoothstep(.17,.86,luma));
        vec3 lamina=bandScan(vec2((p.x*.76+p.z*.65)*.085,bedding*.12));
        stone*=clamp(.65+.55*lamina.r+.26*lamina.g,.61,1.24);
        vec4 illum=texture2D(terrainField,vec2(p.x,-p.z)/6400.+.5);
        stone*=mix(vec3(.63,.70,.83),vec3(1.15,1.02,.91),illum.b);
        float direct=max(dot(sun,N),0.);stone*=.89+.28*direct+.08*N.y-.55*recess;
        stone+=vec3(.050,.033,.02)*pow(vein,7.)*max(0.,1.-N.y);
        float haze=1.-exp(-distance(p,cameraPosition)*.000055);gl_FragColor=vec4(mix(stone,vec3(.69,.60,.58),haze),1.);
      }`});
  function outcrop(x,z,halfLength,width,height,alcove,seed){
    const sections=48,spans=64,row=spans+1,vertices=[],cavities=[],indices=[];
    const reach=width*2+4+(alcove?halfLength*.82:0);
    const minX=Math.floor(x-reach),maxX=Math.ceil(x+reach);
    const minZ=Math.floor(z-halfLength-1),maxZ=Math.ceil(z+halfLength+1);
    const cols=maxX-minX+1,grid=new Float32Array(cols*(maxZ-minZ+1));grid.fill(-Infinity);
    for(let j=0;j<=sections;j++)for(let i=0;i<=spans;i++){
      const u=i/spans*2-1,v=j/sections;
      const along=z+halfLength*u;
      const envelope=Math.pow(Math.max(0,1-u*u),.61);
      const edge=x+2.2*Math.sin(u*4.5+seed)+.73*Math.sin(u*13.7)+u*(alcove?halfLength*.82:1.8);
      const base=surveyedElevation(edge+width*.37,along)-1.7;
      const arch=Math.exp(-Math.pow((u-.08)/.43,4));
      const joint=Math.pow(.5+.5*Math.sin(u*38.+seed+.6*Math.cos(u*20.)),11.);
      let across,above,recess;
      if(v<.78){
        const f=v/.78;
        const pocket=alcove?arch*Math.sin(Math.PI*Math.pow(f,.91))**.49:0;
        const bed=.5+.5*Math.tanh(3.2*Math.sin(f*3.6*Math.PI+u*.77+.18*Math.sin(u*7.8))-.55);
        across=width*(.56+.13*bed+(.16+.025*Math.sin(f*22.+seed))*Math.sin(u*5.+seed)-.65*pocket-.12*joint-.018*Math.cos(u*73.+f));
        above=f;recess=clamp(pocket+.27*(1-bed),0,1);
      }else{
        const t=(v-.78)/.22;
        across=width*(.62-1.98*t+.13*Math.sin(u*5.+seed)-.08*joint);
        above=1.+t*.13+.13*Math.sin(t*Math.PI);recess=0;
      }
      const px=edge+across*envelope;
      const anchor=Math.min(0,elevation(px,along)-1.4-base);
      vertices.push(px,base+anchor*(1-smoothstep(v,0,.32))+envelope*height*above,along);
      cavities.push(recess);
      if(i<spans&&j<sections){const k=j*row+i;indices.push(k,k+row,k+1,k+row,k+row+1,k+1);}
    }
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geo.setAttribute('cavity',new THREE.Float32BufferAttribute(cavities,1));geo.setIndex(indices);geo.computeVertexNormals();
    const mesh=new THREE.Mesh(geo,outcropMaterial);
    mesh.userData.terrainCaster=true;
    scene.add(mesh);
    for(let t=0;t<indices.length;t+=3){
      const a=indices[t]*3,b=indices[t+1]*3,c=indices[t+2]*3;
      const ax=vertices[a],az=vertices[a+2],bx=vertices[b],bz=vertices[b+2],cx=vertices[c],cz=vertices[c+2];
      const determinant=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);
      if(Math.abs(determinant)<1e-6)continue;
      for(let iz=Math.ceil(Math.min(az,bz,cz));iz<=Math.floor(Math.max(az,bz,cz));iz++){
        for(let ix=Math.ceil(Math.min(ax,bx,cx));ix<=Math.floor(Math.max(ax,bx,cx));ix++){
          const first=((bz-cz)*(ix-cx)+(cx-bx)*(iz-cz))/determinant;
          const second=((cz-az)*(ix-cx)+(ax-cx)*(iz-cz))/determinant;
          if(first<0||second<0||first+second>1)continue;
          const index=(iz-minZ)*cols+ix-minX;
          grid[index]=Math.max(grid[index],first*vertices[a+1]+second*vertices[b+1]+(1-first-second)*vertices[c+1]);
        }
      }
    }
    outcrops.push({minX,maxX,minZ,maxZ,cols,grid});
  }
  if(!shelfSurvey){
    outcrop(-478,-140,34,7.5,5,false,1.3);
    outcrop(-489,-188,25,9,5.7,false,2.1);
  }
  outcrop(-527,-288,25,11,13,true,1.0);
  function clearance(x,z){
    let surface=elevation(x,z);
    for(const b of outcrops){
      if(x<b.minX||x>b.maxX||z<b.minZ||z>b.maxZ)continue;
      surface=Math.max(surface,b.grid[(Math.round(z)-b.minZ)*b.cols+Math.round(x)-b.minX]);
    }
    return surface;
  }
  // The overlook stands on the eastern rim. Fly just above its rock lip,
  // looking down into both arms of the Colorado as they wrap the promontory.
  const spawn={x:45,z:76,y:elevation(45,76)+72,yaw:1.38};
  const ridge={x:-425,z:-2450,y:elevation(-425,-2450)+90,yaw:1.54};
  const shore={x:-441,z:-76,y:elevation(-441,-76)+7.2,yaw:.24};
  function maskRiverSurvey(survey,material){
    // The fine survey ends at a triangle edge (per sample), but discard
    // removes *all* samples of the underlying pixel. At altitude that left
    // pinholes of sky along both survey rectangles and the alcove cutout.
    // Keep the normal shadow cut and allow the coarser river to cover the
    // boundary pixel. Do not widen the overlap up the adjacent rock walls.
    const before=material.fragmentShader;
    survey.maskOriginal(material,.10);
    if(before===material.fragmentShader)return;
    const box=rect=>'vec4('+rect.map(n=>n.toFixed(3)).join(',')+')';
    const covers=(rect,offset)=>`all(greaterThanEqual(wp.xz,${box(rect)}.xy+${offset}))&&
        all(lessThanEqual(wp.xz,${box(rect)}.zw-${offset}))`;
    const cut=covers(survey.rect,'riverEdge')+(survey.spec.holes||[]).map(rect=>
      '&&!('+covers(rect,'(-riverEdge-vec2(.10))')+')').join('');
    material.fragmentShader=material.fragmentShader.replace(/(void main\(\)\s*\{)if\([^;]+\)discard;/,
      `$1
      vec2 riverEdge=min(vec2(10.),.88*fwidth(wp.xz))*(1.-smoothstep(6.,20.,wp.y));
      if(${cut})discard;`);
  }
  let landformMesh=null;
  if(landmarkTerrain&&landmarkGroundMaterials.size){
    const reference=landmarkGroundMaterials.values().next().value;
    const [left,top,right,bottom]=landmarkTerrain.spec.holes[0];
    // The alcove stays under its native five-metre triangles. At the open
    // edge, match those exact triangles at every surveyed perimeter station.
    function adjacentGround(x,z){
      const vertical=(x===left||x===right)&&z>=top&&z<=bottom;
      const horizontal=(z===top||z===bottom)&&x>=left&&x<=right;
      return vertical||horizontal?rockSurface(x,z):nativeElevation(x,z);
    }
    landformMesh=landmarkTerrain.add(THREE,scene,reference,adjacentGround,texture);
    // Only the registered local landform owns the corrected dry bank.
    landformMesh.traverse(mesh=>{
      const material=mesh.isMesh&&mesh.material;
      if(!material?.isShaderMaterial||!material.fragmentShader.includes('AERIE_HORSESHOE_DRY_BANK'))return;
      material.defines={...material.defines,AERIE_HORSESHOE_DRY_BANK:1};
    });
    for(const source of landmarkGroundMaterials)maskRiverSurvey(landmarkTerrain,source);
  }
  if(shelfSurvey){
    const surface=landmarkTerrain?.surfacePatch(-506,-112,131,nativeElevation);
    const oldSkin=(x,z)=>surface?.(x,z)??surroundingGround(x,z);
    shelfSurvey.add(THREE,scene,horizon,oldSkin,texture);
    landformMesh?.traverse(o=>{if(o.isMesh)maskRiverSurvey(shelfSurvey,o.material);});
    if(!landmarkTerrain)for(const source of landmarkGroundMaterials)maskRiverSurvey(shelfSurvey,source);
  }
  // Merged regional specimens use absolute local positions. Sample the same
  // four-metre surveyed horizon and reflected bank light as their intact bed.
  function lightLooseSandstone(shader){
    shader.uniforms.rockHorizon=shared.terrainField;
    shader.uniforms.rockBank=shared.bankRadiance;
    shader.vertexShader='uniform sampler2D rockHorizon,rockBank; varying vec4 rockSite; varying float rockSun;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        vec2 stoneSite=vec2(position.x,-position.z)/6400.+.5;
        float insideSite=1.-smoothstep(2960.,3195.,max(abs(position.x),abs(position.z)));
        rockSun=mix(1.,texture2D(rockHorizon,stoneSite).b,insideSite);
        rockSite=texture2D(rockBank,stoneSite);`);
    shader.fragmentShader='varying vec4 rockSite; varying float rockSun;\n'+
      shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
        reflectedLight.directDiffuse*=rockSun;
        reflectedLight.directSpecular*=rockSun;
        vec3 openSky=vec3(.48,.57,.70)*(.71+.29*rockSite.a);
        vec3 bankBounce=vec3(.13,.053,.024)*(1.-rockSite.a);
        vec3 indirect=mix(openSky+bankBounce,vec3(1.),rockSun);
        reflectedLight.indirectDiffuse*=indirect;
        reflectedLight.indirectSpecular*=indirect;`);
  }
  const openRoadAt=window.canyonFacilityRoads?.(window.aerieVisitorSites.canyon);
  return {landformMesh,height:elevation,elevation,rockSurface,openRoadAt,surveyedShelf,lightLooseSandstone,rockLight:shared.terrainField,clearance,spawn,launches:{lake:spawn,ridge,shore,wall:{x:-920,y:67.814,z:-72,yaw:1.7984}},trees:[],
    skyTexture,skyTurn:.65-.5-Math.atan2(sun.z,sun.x)/(2*Math.PI),sunDirection:sun,altitudeOffset:950,bounds:{minX:-2950,maxX:2950,minZ:-2950,maxZ:2950},
    landmarks:[{name:'Horseshoe Bend',x:-925,z:-235},{name:'Horseshoe Bend Overlook',x:0,z:80},
      {name:'Colorado River',x:-950,z:-2450},
      {name:'Horseshoe Bend sandbar',x:-920,z:218,discoveryRadius:82,
        approach:[-825,218,-1001,175,16,0,29]},
      {name:'Glen Canyon Rim',x:-1830,z:500},
      {name:'Sandstone shelves',x:-478,z:-140,discoveryRadius:40},{name:'Riverbank alcove',x:-527,z:-288,discoveryRadius:35}],
    update(dt,elapsed){time.value=elapsed;}
  };
};
