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
      // The finishing curve lifts highlights again. Hold the bright quarter under
      // white, or the sky around a low sun burns out into a wide pale sheet.
      float top=max(c.r,max(c.g,c.b));
      if(top>.66)c*=(.66+(top-.66)*.46)/top;
      return c*vec3(1.06,.97,.94)+vec3(.12,.05,.017)*exp(-7.*a)+vec3(.65,.5,.26)*(1.-smoothstep(.004,.009,a));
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
    // Noise drawn out along the current by averaging along it. A lattice laid on
    // the turning flow axes is stretched into stripes round the bend.
    float cwDrift(vec2 p,vec2 dir,float cell,float run){
      float sum=channelNoise(p/cell)+channelNoise((p+dir*run)/cell)+channelNoise((p-dir*run)/cell);
      return .5+1.4*(sum/3.-.5);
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
    float cwHash(vec3 i){
      i=fract(i*vec3(.1031,.1030,.0973));i+=dot(i,i.yxz+33.33);
      return fract((i.x+i.y)*i.z);
    }
    float cwNoise(vec3 p){
      vec3 i=floor(p),f=p-i;f=f*f*(3.-2.*f);
      vec4 a=vec4(cwHash(i),cwHash(i+vec3(1,0,0)),cwHash(i+vec3(0,1,0)),cwHash(i+vec3(1,1,0)));
      vec4 b=vec4(cwHash(i+vec3(0,0,1)),cwHash(i+vec3(1,0,1)),cwHash(i+vec3(0,1,1)),cwHash(i+vec3(1,1,1)));
      vec4 k=mix(a,b,f.z);
      return mix(mix(k.x,k.y,f.x),mix(k.z,k.w,f.x),f.y);
    }
    // Share of a feature of this size still resolved by a pixel of width px.
    float cwSeen(float size,float px){return 1.-smoothstep(.25,.75,px/size);}
    // Buttresses, open joints and flutes of a massive sandstone face, in metres.
    // Returns height and how far inside a groove the point lies.
    vec2 cwRelief(vec3 p,float px){
      float broad=cwNoise(p*vec3(1./41.,1./95.,1./41.));
      // Noise for features finer than the pixel is skipped; it would add nothing.
      float rib=px<6.75?abs(2.*cwNoise(p*vec3(1./15.,1./34.,1./15.)+19.)-1.):0.;
      float flute=px<2.1?abs(2.*cwNoise(p*vec3(1./4.6,1./13.,1./4.6)+47.)-1.):0.;
      float h=6.5*broad+2.4*rib*cwSeen(9.,px)+.45*flute*cwSeen(2.8,px);
      float hollow=(1.-smoothstep(.0,.34,rib))*cwSeen(9.,px)*.75+(1.-smoothstep(.0,.30,flute))*cwSeen(2.8,px)*.25;
      return vec2(h,hollow);
    }
    // Low rounded swells of weathered slickrock, in metres.
    float cwDome(vec2 p,float px){
      return 2.3*cwNoise(vec3(p/19.,.5))+.8*cwNoise(vec3(p/6.3,3.5))*cwSeen(6.,px);
    }
    // Flat lying beds: x counts beds upward, w is beds per pixel. Each has its
    // own tone and a crisp contact, and far away they average out.
    float cwBed(float x,float w,float seed){
      float i=floor(x),f=x-i;w=max(w,.015);
      float t=mix(cwHash(vec3(i,seed,3.)),cwHash(vec3(i+1.,seed,3.)),smoothstep(1.-min(w,1.),1.,f));
      return mix(t,.5,smoothstep(.45,1.1,w));
    }
    // Share of a pixel covered by a line hw beds to either side of d=0.
    float cwLine(float d,float hw,float w){
      w=max(w,.0001);
      return clamp((hw+.5*w-abs(d))/w,0.,1.)*min(1.,2.*hw/w);
    }
    // Navajo Sandstone over the ledgy Kayenta beds at river level. h is height
    // along the beds and hw its change across one pixel. Returns linear
    // reflectance; open is how much of the sky and sun a recess keeps.
    vec3 cwStone(vec3 p,vec3 n,float h,float hw,float height,float px,out float open){
      float upper=smoothstep(120.,285.,height+30.*(cwNoise(p/190.)-.5));
      float low=1.-smoothstep(12.,42.,height+22.*(cwNoise(p/77.+4.)-.5));
      // Three orders of bedding. Thickness wanders, the contacts stay flat.
      float x1=h/23.+.75*(cwNoise(vec3(p.x/150.,h/46.,p.z/150.))-.5);
      float x2=h/6.1+1.15*(cwNoise(vec3(p.x/57.,h/13.,p.z/57.)+7.)-.5);
      // A bed finer than the pixel reads as its mean, whatever its wander.
      float x3=hw<1.93?h/1.75+.70*(cwNoise(vec3(p.x/40.,h/3.5,p.z/40.)+13.)-.5):0.;
      float w1=hw/23.,w2=hw/6.1,w3=hw/1.75;
      float unit=floor(x1),f1=x1-unit;
      float major=cwBed(x1,w1,1.),mid=cwBed(x2,w2,2.),thin=cwBed(x3,w3,4.);
      float hue=cwNoise(vec3(p.x/75.,h/31.,p.z/75.)+9.);
      vec3 stone=mix(vec3(.285,.106,.072),vec3(.420,.200,.132),smoothstep(.05,.95,.55*major+.45*hue+.30*(upper-.35)));
      // The pale beds pinch and swell and stain away along the wall.
      stone=mix(stone,vec3(.520,.330,.240),smoothstep(.66,.92,cwBed(x1,w1,5.)+.24*upper-.08
        +.95*(cwNoise(vec3(p.x/41.,h/8.,p.z/41.)+41.)-.5))*(.55+.45*cwNoise(vec3(p.x/23.,h/5.,p.z/23.)+43.)));
      vec3 ledgy=mix(vec3(.130,.064,.054),vec3(.300,.140,.098),cwBed(h/3.1,hw/3.1,6.));
      stone=mix(stone,ledgy,.85*low);
      float hair=hw<.69?cwBed(h/.62+.6*(cwNoise(vec3(p.x/19.,h/1.3,p.z/19.))-.5),hw/.62,14.):.5;
      stone*=1.+.28*(mid-.5)+.56*(thin-.5)+.34*(hair-.5);
      // Sweeping foresets of the old dunes, tangent to the floor of their set
      // and cut off flat by the next one.
      float crossed=smoothstep(.30,.55,cwHash(vec3(unit,11.,5.)));
      float way=cwHash(vec3(unit,13.,5.))<.3?-1.:1.;
      float lean=way*dot(p.xz,vec2(.80,.60));
      float cw=(hw+.3*px)/2.3;
      if(cw<1.1&&crossed>0.)
        stone*=1.+crossed*.56*(cwBed((h+.34*lean+11.*(1.-f1)*(1.-f1)+3.*cwNoise(vec3(p.x/31.,h/19.,p.z/31.)))/2.3,cw,8.)-.5);
      // Ledges: a lit lip on the harder bed and a shaded recess under it.
      float kept1=smoothstep(.24,.56,cwNoise(vec3(p.x/52.,unit*7.3,p.z/52.)));
      float g1=fract(x1+.5)-.5;
      float under1=cwLine(g1+1.1/23.,1.1/23.,w1)*kept1;
      float lip1=cwLine(g1-.55/23.,.55/23.,w1)*kept1;
      float drip=smoothstep(.70,1.,f1)*kept1*.5;
      float kept2=smoothstep(.45,.70,cwNoise(vec3(p.x/23.,floor(x2+.5)*3.1,p.z/23.)));
      float g2=fract(x2+.5)-.5;
      float under2=cwLine(g2+.42/6.1,.42/6.1,w2)*kept2;
      float lip2=cwLine(g2-.28/6.1,.28/6.1,w2)*kept2;
      float seam=max(under1,.75*under2);
      stone*=(1.+.34*lip1+.26*lip2)*(1.-.42*seam)*(1.-.26*drip);
      // Near the eye a photographed jointed face supplies the fine breaks.
      float across=abs(n.x)/(abs(n.x)+abs(n.z)+.001);
      vec2 slide=vec2(9.*cwNoise(p/61.),0.);
      vec2 ua=vec2(p.z,p.y)+slide,ub=vec2(p.x,p.y)+slide;
      float wide=mix(lum(texture2D(grain,ub/31.).rgb),lum(texture2D(grain,ua/31.).rgb),across);
      float fine=mix(lum(texture2D(grain,ub/9.3+.41).rgb),lum(texture2D(grain,ua/9.3+.41).rgb),across);
      stone*=clamp(1.+.40*(wide-.66)+.45*(fine-.66),.70,1.24);
      // Desert varnish: dark curtains, strongest below the ledges that feed them.
      float patches=cwNoise(vec3(p.x/80.,p.y/130.,p.z/80.)+17.)+.16*(cwNoise(p/21.+5.)-.5);
      float run=.60*cwNoise(vec3(p.x/11.,p.y/96.,p.z/11.)+3.)
               +.40*(px<2.33?mix(.5,cwNoise(vec3(p.x/3.1,p.y/29.,p.z/3.1)+9.),cwSeen(3.1,px)):.5)
               +.35*(fine-.66)+(px<2.48?.16*(cwNoise(p/3.3)-.5)*cwSeen(3.3,px):0.);
      float hang=mix(.28,1.,smoothstep(.0,1.,f1+.35*(cwNoise(p/13.)-.5)));
      float varnish=smoothstep(.49,.66,run)*smoothstep(.40,.60,patches)*hang;
      varnish=max(varnish,.8*smoothstep(.66,.82,patches)*smoothstep(.40,.60,run))*(1.-.6*low);
      stone=mix(stone,vec3(.058,.034,.033),.82*varnish);
      float salt=px<4.2?smoothstep(.70,.86,cwNoise(vec3(p.x/5.6,p.y/60.,p.z/5.6)+31.))*cwSeen(5.6,px)*smoothstep(.45,.70,cwNoise(p/27.+2.)):0.;
      stone=mix(stone,vec3(.56,.40,.31),.24*salt*(1.-varnish));
      // Each bed is broken along the face into blocks of its own tone, and every
      // joint casts a narrow shade to the side away from the low sun. Master
      // joints run down through many beds. A front lit wall reads by these.
      float fractured=0.,roofed=0.;
      vec3 sunT=vec3(sun.x,0.,sun.z)-n*dot(vec3(sun.x,0.,sun.z),n);
      sunT/=max(.20,length(sunT));
      if(px<3.2){
        float row=floor(x2);
        vec3 bent=vec3(p.x/7.5+row*13.7,row*3.1+p.y/90.,p.z/7.5+row*7.9);
        float jb=cwNoise(bent),jbs=cwNoise(bent+sunT*.16);
        float seen=cwSeen(3.2,px);
        float held=smoothstep(.30,.55,cwNoise(vec3(p.x/21.,row*5.3,p.z/21.)+27.));
        float line=cwLine(jb-.5,.026,px*.2)*seen*held;
        float behind=(jb-.5)*(jbs-.5)<0.?seen*held:0.;
        stone*=1.+.30*(cwHash(vec3(floor(jb*4.),row,17.))-.5)*seen;
        fractured=max(.80*line,.55*behind);
        // Scars where slabs have dropped are paler, with a dark roof.
        vec3 sq=vec3(p.x/13.,row*1.7+p.y/11.,p.z/13.)+83.;
        float scar=smoothstep(.73,.76,cwNoise(sq)+.07*(cwNoise(p/3.1+5.)-.5));
        stone=mix(stone,vec3(.56,.29,.16),.55*scar*seen);
        roofed=.7*scar*(1.-smoothstep(.71,.77,cwNoise(sq+vec3(0.,.24,0.))+.09*(cwNoise(p/1.9)-.5)))*seen;
      }
      if(px<7.){
        vec3 tall=vec3(p.x/27.,p.y/340.,p.z/27.)+91.;
        float jj=cwNoise(tall),jjs=cwNoise(tall+sunT*.11);
        float opened1=smoothstep(.40,.58,cwNoise(p/95.+7.))*cwSeen(7.,px);
        float line=cwLine(jj-.5,.022,px*.055)*opened1;
        float behind=(jj-.5)*(jjs-.5)<0.?opened1:0.;
        fractured=max(fractured,max(.85*line,.66*behind));
        // Arched alcoves where the foot of a massive bed has spalled away.
        vec3 aq=vec3(p.x/31.,p.y/23.,p.z/31.)+131.;
        float alcove=smoothstep(.745,.775,cwNoise(aq)+.09*(cwNoise(p/6.)-.5));
        float roof=alcove*(1.-smoothstep(.730,.790,cwNoise(aq+vec3(0.,.22,0.))+.12*(cwNoise(p/3.6)-.5)));
        float breadth=(1.-low)*cwSeen(12.,px);
        stone=mix(stone,vec3(.55,.285,.150),.40*alcove*breadth);
        roofed=max(roofed,roof*breadth);
      }
      stone*=(1.-.56*fractured)*(1.-.56*roofed);
      // Desert tapestry: broad dark runs from the rim, plain at any distance.
      float runs=cwNoise(vec3(p.x/6.5,p.y/150.,p.z/6.5)+113.)+.30*(cwNoise(vec3(p.x/2.1,p.y/37.,p.z/2.1)+7.)-.5)*cwSeen(2.1,px);
      float tapestry=smoothstep(.56,.70,runs)*smoothstep(.40,.62,cwNoise(vec3(p.x/67.,p.y/95.,p.z/67.)+119.))*(1.-.7*low)*cwSeen(8.,px);
      stone=mix(stone,vec3(.085,.040,.036),.62*tapestry);
      // The long sweeping partings of the dune sets cross the flat beds.
      float sweepW=(hw+.55*px)/4.2;
      if(sweepW<.7){
        float sweep=(h+.55*dot(p.xz,vec2(-.55,.835))+17.*cwNoise(vec3(p.x/47.,h/29.,p.z/47.)+101.))/4.2;
        float kept3=smoothstep(.42,.66,cwNoise(vec3(p.x/29.,h/12.,p.z/29.)+107.));
        float below=cwLine(fract(sweep)-.5,.055,sweepW)*kept3;
        float above_=cwLine(fract(sweep)-.66,.050,sweepW)*kept3;
        stone*=(1.-.27*below)*(1.+.20*above_);
      }
      // Mottled faces between the joints, stretched along the beds.
      stone*=1.+.30*(cwNoise(vec3(p.x/11.,p.y/3.6,p.z/11.)+51.)-.5)*cwSeen(3.6,px)
                +.22*(cwNoise(vec3(p.x/3.9,p.y/1.35,p.z/3.9)+57.)-.5)*cwSeen(1.35,px);
      // Narrow varnish curtains hang from the ledges.
      float curtain=smoothstep(.585,.665,cwNoise(vec3(p.x/3.6,p.y/80.,p.z/3.6)+71.))*
                    smoothstep(.40,.62,cwNoise(vec3(p.x/41.,p.y/23.,p.z/41.)+3.))*
                    mix(.30,1.,smoothstep(.0,.9,f1))*cwSeen(3.6,px);
      stone=mix(stone,vec3(.064,.037,.034),.70*curtain*(1.-.7*low));
      // Near vertical joints open here and there.
      float crack=0.;
      if(px<2.25){
        float joint=cwNoise(vec3(p.x/17.,p.y/260.,p.z/17.)+61.)+.06*(cwNoise(p/7.+1.)-.5);
        float opened=smoothstep(.52,.70,cwNoise(vec3(p.x/31.,p.y/61.,p.z/31.)+44.));
        crack=(1.-smoothstep(.003,.015+px/17.,abs(joint-.5)))*opened*cwSeen(3.,px);
      }
      stone*=1.-.30*crack;
      open=(1.-.40*crack)*(1.-.45*seam)*(1.-.22*drip)*(1.-.35*fractured)*(1.-.45*roofed);
      // The flight light flattens bright rock, so the tones are set further apart.
      vec3 middle=vec3(.340,.160,.095);
      return middle*pow(max(stone,vec3(0.))/middle,vec3(1.20));
    }
    // Sparse blackbrush, sage and Mormon tea, with the long shadow of a low sun.
    // x: crown cover of this pixel, y: shadowed ground.
    vec2 cwScrub(vec2 p,float spacing,float share,float px){
      vec2 cell=floor(p/spacing);
      float k=cwHash(vec3(cell,1.)),a=cwHash(vec3(cell,2.)),b=cwHash(vec3(cell,3.));
      float r=spacing*(.07+.09*a);
      vec2 q=p-(cell+.5+.40*(vec2(b,fract(a*7.13))-.5))*spacing;
      vec2 away=-sun.xz/max(.05,length(sun.xz));
      float along=dot(q,away),side=dot(q,vec2(-away.y,away.x));
      float ragged=length(q)*(1.+.55*(cwNoise(vec3(p*3.3,k*9.))-.5));
      float body=1.-smoothstep(r-px,r+px,ragged);
      float shade=(1.-smoothstep(.65*r-px,.65*r+px,abs(side)))*smoothstep(0.,r,along)*(1.-smoothstep(2.3*r,3.4*r+px,along));
      float seen=cwSeen(1.7*r,px),there=step(k,share);
      return mix(share*vec2(.035,.040),there*vec2(body,shade*(1.-body)),seen);
    }
    // Broken stone, one piece per cell of a jittered grid. x: distance to the
    // joint, y: the stone's own number, zw: the tilt of its face.
    vec4 cwRubble(vec2 p){
      vec2 i=floor(p-.5),f=p-i;
      float best=9.,next=9.;vec3 own=vec3(0.);
      for(int k=0;k<4;k++){
        vec2 o=vec2(mod(float(k),2.),floor(float(k)*.5));
        vec3 h=fract((i+o).xyx*vec3(.1031,.1030,.0973));
        h+=dot(h,h.yxz+33.33);h=fract((h.xxy+h.yzz)*h.zyx);
        vec2 q=f-o-.5-(h.xy-.5)*.8;
        float d=dot(q,q);
        if(d<best){next=best;best=d;own=h;}else next=min(next,d);
      }
      return vec4(next-best,own.z,fract(own.xy*7.31)-.5);
    }
    // Weathered Navajo slickrock on the rim and benches, in metres. p is the
    // world point, dx and dy its change across one pixel. Returns linear
    // reflectance; slope is the added height gradient for the light, cast the
    // share of the low sun taken by stones and plants, sand the drifted share.
    float cwStep(float x,float w,float seed){
      // Signed rise at the nearest lamina contact, by its coverage of the pixel.
      float i=floor(x+.5);
      float rise=cwHash(vec3(i,seed,3.))-cwHash(vec3(i-1.,seed,3.));
      return rise*cwLine(x-i,.045+.085*abs(rise),w);
    }
    // Rounded knobs and low ledges of the bench, in metres.
    float cwHill(vec2 q){
      return 2.1*channelNoise(q/23.+3.)+.62*channelNoise(q/7.4+9.)+1.25*smoothstep(.565,.600,channelNoise(q/31.+23.));
    }
    vec3 cwBench(vec3 p,vec3 dx,vec3 dy,out vec2 slope,out float cast_,out float open,out float sand){
      float px=min(length(dx),length(dy)),py=max(length(dx),length(dy));
      // Round features keep their edges better at a grazing view with the mean.
      float pm=sqrt(px*py);
      vec2 q=p.xz+3.4*vec2(channelNoise(p.xz/11.)-.5,channelNoise(p.xz/11.+37.)-.5);
      vec2 toSun=normalize(sun.xz),away=-toSun;
      slope=vec2(0.);cast_=0.;open=1.;
      // Salmon sandstone with bleached caps and iron stained patches.
      float hueA=channelNoise(q/29.),hueB=channelNoise(q/7.3+11.);
      vec3 rock=mix(vec3(.335,.135,.062),vec3(.485,.255,.130),smoothstep(.28,.72,hueA));
      vec2 strike=vec2(dot(q,vec2(.83,.557)),dot(q,vec2(-.557,.83)));
      rock=mix(rock,vec3(.545,.365,.225),.75*smoothstep(.60,.82,channelNoise(strike/vec2(58.,17.)+5.)+.18*(channelNoise(q/5.1)-.5)));
      rock=mix(rock,vec3(.230,.088,.048),.65*smoothstep(.60,.80,hueB));
      // Cut off sets of old dune foresets: each set has its own dip and spacing.
      float setC=(p.y+.12*dot(q,vec2(.8,.6))+3.1*channelNoise(q/19.+3.))/1.9;
      float id=floor(setC),way=.45+1.5*cwHash(vec3(id,3.,7.));
      vec2 d=vec2(cos(way),sin(way));
      float gap=.30+.34*cwHash(vec3(id,9.,2.));
      float s=(dot(q,d)+1.45*p.y+2.3*channelNoise(q/8.+id*7.3)+.5*channelNoise(q/2.1+id*3.1)
        +.22*channelNoise(q/.47+id*5.7)+.09*channelNoise(q/.16))/gap;
      vec3 g=vec3(d.x,1.45,d.y)/gap;
      float w=abs(dot(g,dx))+abs(dot(g,dy));
      float lam=cwBed(s,w,31.),fine=cwBed(s*3.3,w*3.3,37.);
      // Laminae fade in and out along their length.
      float worn=.12+.88*smoothstep(.38,.66,channelNoise(q/4.7+id*11.))*(.45+.55*smoothstep(.30,.60,channelNoise(q/1.3+29.)));
      rock*=1.+worn*(.82*(lam-.5)+.36*(fine-.5));
      float course=cwBed(s*.29,w*.29,53.);
      float broken=worn*smoothstep(.38,.66,channelNoise(q/2.2+61.));
      rock=mix(rock,vec3(.590,.395,.250),.16*broken*smoothstep(.62,.84,course));
      rock=mix(rock,vec3(.200,.074,.042),.18*broken*smoothstep(.40,.18,course));
      float riser=cwStep(s,w,31.)*worn;
      float facing=-dot(d,toSun);
      float lit=riser*facing;
      rock*=1.+max(lit,0.)*.60+min(lit,0.)*1.05;
      rock*=1.-.16*abs(riser);
      slope+=d*riser*.35;
      // The dark parting where one set cuts off the next.
      float gs=max(.02,abs(dot(vec3(.096,1.,.072),dx))+abs(dot(vec3(.096,1.,.072),dy)))/1.9;
      float parting=cwLine(setC-floor(setC+.5),.016,gs)*(1.-smoothstep(.06,.2,gs));
      rock*=1.-.30*parting;
      // Lumps of the weathered surface.
      float hs=channelNoise(q/2.3+19.);
      vec2 bump=vec2(channelNoise((q+vec2(.35,0.))/2.3+19.),channelNoise((q+vec2(0.,.35))/2.3+19.))-hs;
      slope+=bump*(.42/.35)*cwSeen(2.3,pm);
      rock*=.90+.20*hs;
      // Grain and pitting of the surface.
      float grit=channelNoise(q/.23+7.);
      rock*=1.+.34*(grit-.5)*cwSeen(.23,pm)+.22*(channelNoise(q/.71)-.5)*cwSeen(.71,pm);
      float pit=smoothstep(.70,.82,channelNoise(q/.45+53.))*smoothstep(.55,.70,channelNoise(q/6.+2.))*cwSeen(.45,pm);
      rock*=1.-.35*pit;
      // Polygonal weathering cracks, and straight joints that run on for tens of metres.
      vec4 cell=cwRubble(q/1.55);
      float gate=smoothstep(.42,.60,channelNoise(q/13.+9.));
      float crack=cwLine(cell.x*.78,.016,pm)*gate*(1.-smoothstep(.10,.30,pm));
      float j1=dot(q,vec2(.94,.34))/8.7+.30*channelNoise(q/5.3)+.050*channelNoise(q/.8);
      float j2=dot(q,vec2(-.50,.866))/14.5+.24*channelNoise(q/7.1+21.)+.030*channelNoise(q/.9+4.);
      vec3 g1=vec3(.94,0.,.34)/8.7,g2=vec3(-.50,0.,.866)/14.5;
      float w1=abs(dot(g1,dx))+abs(dot(g1,dy)),w2=abs(dot(g2,dx))+abs(dot(g2,dy));
      float joint=max(cwLine((fract(j1)-.5),.006+.004*hueB,w1)*smoothstep(.40,.60,channelNoise(q/23.+1.)),
                      cwLine((fract(j2)-.5),.004,w2)*smoothstep(.48,.66,channelNoise(q/19.+31.)));
      float lips=max(cwLine(fract(j1)-.5-.016,.009,w1)*smoothstep(.40,.60,channelNoise(q/23.+1.)),
                     cwLine(fract(j2)-.5-.010,.006,w2)*smoothstep(.48,.66,channelNoise(q/19.+31.)));
      rock*=1.+.16*gate*(cell.y-.5)*cwSeen(1.55,pm);
      slope+=cell.zw*.20*gate*cwSeen(1.55,pm);
      joint*=smoothstep(.30,.58,channelNoise(q/2.6+77.));
      rock*=(1.-.34*crack)*(1.-.46*joint)*(1.+.28*lips*(1.-joint));
      open=(1.-.20*crack)*(1.-.30*joint);
      // The low sun picks out every knob and ledge and throws its shadow long.
      float h0=cwHill(q),rise=0.;
      vec2 tilt=vec2(cwHill(q+vec2(.9,0.))-h0,cwHill(q+vec2(0.,.9))-h0)/.9;
      rise=max(rise,cwHill(q+toSun*2.6)-h0-.60);
      rise=max(rise,cwHill(q+toSun*6.5)-h0-1.50);
      rise=max(rise,cwHill(q+toSun*13.)-h0-3.00);
      float hidden=smoothstep(.0,.16+.10*min(pm,4.),rise)*(1.-smoothstep(4.,11.,pm));
      float reach=1.-smoothstep(1.5,6.,pm);
      slope+=tilt*reach;
      // Ledge lips are bright, their faces rusty.
      float ledge=channelNoise(q/31.+23.)+.020*(channelNoise(q/1.9)-.5);
      float face_=(1.-smoothstep(.0,.014+.002*pm,abs(ledge-.583)));
      rock*=1.-.24*face_*reach*smoothstep(.04,.25,pm);
      // Master joints run far across the bench, with sand and brush in them.
      float j3=dot(q,vec2(.72,-.69))/43.+.22*channelNoise(q/19.+7.);
      float w3=(abs(dot(vec2(.72,-.69),dx.xz))+abs(dot(vec2(.72,-.69),dy.xz)))/43.;
      float long_=cwLine(fract(j3)-.5,.008+.006*hueA,w3)*smoothstep(.34,.56,channelNoise(q/61.+13.));
      rock*=1.-.55*long_;
      // Ragged crusts of dark desert pavement, and low scarps where a harder
      // bed ends. Their faces catch the sun or fall in shade by the way they look.
      float crust=smoothstep(.56,.70,channelNoise(strike/vec2(130.,71.)+43.)+.34*(channelNoise(q/17.+1.)-.5)+.16*(channelNoise(q/4.3)-.5));
      rock=mix(rock,vec3(.180,.088,.060)*(.80+.40*channelNoise(q/1.9)),.80*crust);
      vec2 sq=q/57.+61.;
      float sn=channelNoise(sq)+.16*channelNoise(q/13.+8.)+.030*(channelNoise(q/2.3)-.5)+.010*(channelNoise(q/.7)-.5);
      vec2 down=-normalize(vec2(channelNoise(sq+vec2(.02,0.)),channelNoise(sq+vec2(0.,.02)))
                           +.16*vec2(channelNoise(q/13.+8.+vec2(.09,0.)),channelNoise(q/13.+8.+vec2(0.,.09)))
                           -vec2(channelNoise(sq),channelNoise(sq))-.16*vec2(channelNoise(q/13.+8.))+1.e-5);
      float rung=fract(sn*6.)-.5;
      float wide=.012+.16*min(pm,7.)*.9;
      float sunny=dot(down,toSun);
      // A feature of the middle and far ground; near by, the laminae carry it.
      float shown=(1.-smoothstep(5.,13.,pm))*smoothstep(.06,.34,pm)*smoothstep(.30,.55,channelNoise(q/37.+17.));
      float scarp=cwLine(rung,.075,wide)*shown;
      float crest_=cwLine(rung+.13,.045,wide)*shown;
      rock*=1.+scarp*(sunny>0.?.30*sunny:.62*sunny);
      rock*=1.+.24*crest_;
      // Wind drifted sand fills the hollows, rippled, with a ragged crisp edge.
      float pocket=channelNoise(strike/vec2(29.,9.5)+71.)+.42*channelNoise(q/3.7+5.)+.10*(channelNoise(q/.9)-.5)+.22*joint
        +.55*(channelNoise(q/57.+91.)-.5)+.30*long_;
      float edge=.025+.25*min(pm,.4);
      sand=smoothstep(.92-edge,.92+edge,pocket);
      vec3 drift=mix(vec3(.385,.150,.060),vec3(.475,.225,.098),channelNoise(q/5.1+13.));
      drift*=1.+.30*(channelNoise(q/.12)-.5)*cwSeen(.12,pm)+.14*(channelNoise(q/1.3)-.5);
      vec2 wind=vec2(.83,.557);
      float wr=(abs(dot(wind,dx.xz))+abs(dot(wind,dy.xz)))/.19;
      float ripple=6.2832*(dot(q,wind)/.19+1.5*channelNoise(q/1.1));
      float keep=(1.-smoothstep(.22,.55,wr))*smoothstep(.35,.65,channelNoise(q/4.+41.));
      // Sand lies smooth over the broken surface, and the rock shades its lee rim.
      vec2 sunward_=q+toSun*.35,strikeSun=vec2(dot(sunward_,vec2(.83,.557)),dot(sunward_,vec2(-.557,.83)));
      float lee=sand*(1.-smoothstep(.92,.92+.09,channelNoise(strikeSun/vec2(29.,9.5)+71.)+.42*channelNoise(sunward_/3.7+5.)
        +.55*(channelNoise(q/57.+91.)-.5)));
      rock=mix(rock,drift,sand);
      slope=mix(slope,wind*cos(ripple)*.30*keep+tilt*reach*.45,sand);
      open=mix(open,1.,sand);
      cast_=max(.55*lee,hidden);
      // Fallen slabs and chips, thick in some places and absent over much of the bare rock.
      float strew=smoothstep(.45,.78,channelNoise(q/9.+43.));
      vec2 base=floor(q/1.15-.5);
      float body=0.,shade=0.;vec3 face=vec3(0.);vec2 tip=vec2(0.);
      for(int k=0;k<4;k++){
        vec2 at=base+vec2(mod(float(k),2.),floor(float(k)*.5));
        float h0=cwHash(vec3(at,21.));
        if(h0>.07+.30*strew)continue;
        float h1=cwHash(vec3(at,22.)),h2=cwHash(vec3(at,23.)),h3=cwHash(vec3(at,24.));
        vec2 from=q-(at+.5+(vec2(h1,h2)-.5)*.7)*1.15;
        float a=.055+.34*h3*h3*h3+.05*strew,b=a*(.52+.40*fract(h1*9.7));
        vec2 ax=vec2(cos(h2*6.283),sin(h2*6.283));
        vec2 l=vec2(dot(from,ax),dot(from,vec2(-ax.y,ax.x)));
        // A five or six sided outline, broken by the fracture that made it.
        float sd=max(max(abs(l.x)/a,abs(l.y)/b),(abs(l.x+.3*l.y)/a+abs(l.y)/b)*(.66+.10*h1));
        sd+=.22*(channelNoise(from/(.6*a)+at)-.5);
        float aa=clamp(pm/b,.04,1.);
        float seen=cwSeen(2.2*b,pm);
        float inside=(1.-smoothstep(1.-aa,1.+aa,sd))*seen;
        float along=dot(from,away),side=dot(from,vec2(-away.y,away.x)),len=b*3.4;
        float shadow=(1.-smoothstep(b*.75-pm,b*.95+pm,abs(side)))*smoothstep(-b*.2,b*.6,along)*
                     (1.-smoothstep(len,len+b+pm,along));
        shade=max(shade,shadow*seen);
        if(inside>body){
          body=inside;
          face=mix(vec3(.190,.078,.045),vec3(.520,.300,.170),fract(h0*37.1))*(.86+.28*grit);
          // The rim of each stone falls away, so one side catches the sun.
          tip=-(vec2(h1,h3)-.5)*.55+normalize(from+1.e-4)*smoothstep(.45,1.,sd)*1.25;
        }
      }
      rock=mix(rock,face,body);
      slope=mix(slope,tip,body);
      cast_=max(cast_,shade*(1.-body));
      open*=1.-.30*shade*(1.-body);
      sand*=1.-body;
      return rock;
    }
    // Blackbrush and Mormon tea rooted in the sand and the joints.
    // Returns cover and shadow in x and y, z the share of bright green stems.
    vec3 cwPlants(vec2 p,float sand,float px){
      vec2 dark=cwScrub(p+3.7,2.9,.10+.30*sand,px);
      vec2 tea=cwScrub(mat2(.8,.6,-.6,.8)*p+19.3,5.6,.14+.16*sand,px);
      // Old crowns, large enough to be counted from high over the bench.
      vec2 old_=cwScrub(mat2(.6,-.8,.8,.6)*p+41.7,9.3,.20+.20*sand,px*.8)*1.;
      // Thickets of several crowns follow the joints and washes.
      float gather=smoothstep(.45,.68,cwNoise(vec3(p/61.,7.5)));
      vec2 clump=cwScrub(mat2(.28,.96,-.96,.28)*p+77.,19.,.14+.52*gather,px*.45);
      float share=tea.x/max(.001,dark.x+tea.x+old_.x+clump.x);
      return vec3(max(max(dark.x,old_.x),max(clump.x,tea.x*.9)),max(max(dark.y,old_.y),max(clump.y,tea.y*.8)),share);
    }
    void main(){
      vec3 normal=normalize(n),eye=normalize(cameraPosition-wp);
      vec3 cwDx=dFdx(wp),cwDy=dFdy(wp);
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
      aerial=mix(aerial,vec3(.78,.59,.43)*(.43+.50*lum(aerial)+.17*lum(plateau)),cyan);
      float dist=distance(cameraPosition,wp);
      float signedBank=(texture2D(bankMap,clamp(flowUv,0.,1.)).r-.5)*96.;
      float closeGround=1.-smoothstep(20.,180.,dist);
      // Keep wash on the measured shoreline, including the small shelf that
      // emerges between surges. The ortho mask remains authoritative at range.
      float shorePhase=dot(wp.xz,vec2(.15,-.083))+riverGrain(wp.xz*.13)*2.8;
      float wash=(.28*sin(shorePhase-clock*1.32)+.13*sin(shorePhase*1.93-clock*.87))*closeGround;
      // Cut the shore from the measured distance field, a pixel wide far off.
      float shoreEdge=max(.47,.7*fwidth(signedBank));
      float waterline=1.-smoothstep(wash-shoreEdge,wash+shoreEdge,signedBank);
      #ifdef AERIE_HORSESHOE_DRY_BANK
        waterline*=visibleWater;
      #endif
      float stageAbove=wp.y-(2.60+.0006*(wp.x+920.));
      wet=mix(wet,waterline,1.-smoothstep(5.,14.,abs(signedBank)));
      // Walls that drop into the river share its plan position, not its level.
      // Far inside the channel a level shelf is the coarse mesh, not ground. The
      // finish treats anything over 2.45 m as rock, so water must end below it.
      float shelf=smoothstep(6.,16.,-signedBank)*smoothstep(.975,.994,normal.y);
      wet*=1.-smoothstep(.7+1.15*shelf,2.0+.65*shelf,stageAbove);
      #ifdef AERIE_HORSESHOE_DRY_BANK
        // The wet margin approaches the dry contour given by the same level
        // and terrain slope. Its old distance otherwise darkens exposed ground.
        float aboveBank=wp.y-bankStage;
        float bankGrade=length(normal.xz)/max(.28,normal.y);
        float dryDistance=clamp((aboveBank-.08)/max(.055,bankGrade),0.,32.);
        signedBank=mix(signedBank,max(signedBank,dryDistance),
                       stageCoverage*smoothstep(.12,.52,aboveBank));
      #endif
      float region=1.-smoothstep(2960.,3195.,max(abs(wp.x),abs(wp.z)));
      vec4 valleyLight=texture2D(terrainField,clamp(flowUv,0.,1.));
      float sunVisibility=mix(1.,valleyLight.b,region)*(1. /* direct terrain visibility */);
      float openSky=mix(1.,texture2D(bankRadiance,clamp(flowUv,0.,1.)).a,region);
      float px=min(14.,max(length(dFdx(wp)),length(dFdy(wp))));
      float height=wp.y-(2.60+.0006*(wp.x+920.));
      // Height along the beds, which dip gently north east, and its change
      // across this pixel. Taken before any branch so the derivative is sound.
      float bedH=wp.y+.019*wp.x-.013*wp.z+9.*(cwNoise(vec3(wp.x/260.,0.,wp.z/260.))-.5);
      float bedW=fwidth(bedH);
      // Sheer faces, then the rubble aprons under them, then benches and rim.
      float wall=1.-smoothstep(.55,.83,normal.y);
      float talus=smoothstep(.46,.62,normal.y)*(1.-smoothstep(.84,.95,normal.y))*(1.-smoothstep(55.,130.,height));
      wall*=1.-.85*talus;
      float level=smoothstep(.72,.93,normal.y);

      // Reflectance of the open ground, from the registered photograph.
      float leafy=smoothstep(.0,.06,aerial.g-aerial.r);
      vec3 ground=pow(max(aerial,vec3(.03)),vec3(2.2))*.76;
      // A midday photograph holds the black shadow of the walls at their feet.
      float black=(1.-smoothstep(.13,.27,lum(aerial)))*(1.-leafy);
      ground=mix(ground,vec3(.245,.125,.068)*(.8+.4*cwNoise(wp*.11)),black*.85);
      // Bare slickrock shows the cut edges of the dune foresets running round
      // its domes. Sand lies in the hollows between them.
      float slick=0.;
      float lamina=wp.y*1.7+dot(wp.xz,vec2(.42,.33))+11.*cwNoise(vec3(wp.x/37.,0.,wp.z/37.)+21.)
                   +1.7*cwNoise(vec3(wp.x/9.,0.,wp.z/9.));
      float laminaW=fwidth(lamina);
      if(level>.004){
        float pocket=cwNoise(vec3(wp.x/23.,0.,wp.z/23.)+71.)+.30*(cwNoise(wp/7.)-.5);
        float sandPatch=smoothstep(.57,.66,pocket)*(1.-leafy);
        slick=level*(1.-sandPatch)*(1.-leafy);
        vec3 crown=mix(vec3(.385,.195,.130),vec3(.545,.335,.232),
                       cwNoise(vec3(wp.x/47.,wp.y/8.,wp.z/47.)+5.));
        ground=mix(ground,crown,slick*.62);
        float broad=cwBed(lamina/5.6,laminaW/5.6,23.);
        ground*=1.+slick*(.44*(cwBed(lamina/1.15,laminaW/1.15,21.)-.5)+.22*(broad-.5));
        float groove=cwLine(fract(lamina/2.45)-.5,.055,laminaW/2.45);
        ground*=1.-slick*.36*groove*smoothstep(.34,.58,cwNoise(wp/13.+2.));
        float split=(1.-smoothstep(.006,.022+.5*px/8.,abs(cwNoise(wp/vec3(8.3,9.,8.3)+3.)-.5)))*cwSeen(.7,px);
        ground*=1.-.36*split*slick;
        vec3 sandTone=vec3(.470,.262,.155)*(.90+.20*cwNoise(wp/2.7));
        ground=mix(ground,sandTone,level*sandPatch*.72);
        ground*=1.+level*(.22*(cwNoise(wp/2.3)-.5)*cwSeen(2.3,px)+.18*(cwNoise(wp/11.)-.5)*cwSeen(11.,px));
      }
      vec2 scrub=vec2(0.);
      float scrubShare=level*(1.-slick)*(1.-wet)*smoothstep(10.,30.,signedBank)*(1.-smoothstep(900.,1900.,dist));
      if(scrubShare>.01){
        scrub=cwScrub(wp.xz,4.3,.26,px)*scrubShare;
        scrub=max(scrub,cwScrub(mat2(.8,.6,-.6,.8)*wp.xz+11.3,9.7,.22,px)*scrubShare);
      }

      // Talus: angular fallen blocks bedded in coarse gravel.
      vec2 talusTilt=vec2(0.);
      if(talus>.004){
        vec3 rubble=mix(vec3(.225,.103,.056),vec3(.315,.168,.090),cwNoise(wp/14.));
        float grit=cwSeen(.8,px),blocks=cwSeen(2.6,px);
        // The warps keep the grid under the stones from showing.
        vec2 at=wp.xz+vec2(.37,.61)*wp.y+1.3*vec2(cwNoise(wp/5.3),cwNoise(wp/5.3+31.));
        at+=.21*sin(at.yx*vec2(2.9,2.3)+at.xy*vec2(1.3,-1.7));
        if(grit>0.){
          vec4 g=cwRubble(mat2(.8,.6,-.6,.8)*at/.55);
          // Most chips keep the slope's colour; a few catch the light or lie dark.
          float odd=g.y-.5;
          rubble*=1.+grit*(3.2*odd*abs(odd)-.30*(1.-smoothstep(.02,.13,g.x))*step(.55,fract(g.y*5.3)));
          talusTilt=g.zw*1.2*grit;
        }
        if(blocks>0.){
          vec4 b=cwRubble(at/1.9);
          // Only some cells hold a block large enough to stand out of the rest.
          float stands=smoothstep(.64,.68,b.y)*blocks,inside=smoothstep(.07,.17,b.x);
          rubble=mix(rubble,mix(vec3(.180,.080,.045),vec3(.430,.262,.158),fract(b.y*13.7)),stands*inside*.85);
          // Its shadow gathers on one side, not all the way round.
          rubble*=1.-.50*stands*(1.-inside)*smoothstep(-.15,.25,b.z);
          talusTilt=mix(talusTilt,b.zw*1.6,stands*inside);
        }
        rubble*=.80+.40*cwNoise(vec3(wp.x/9.,wp.y/70.,wp.z/9.));
        ground=mix(ground,rubble,talus*.88);
      }

      // Bare rock of the rim and benches, drawn stone by stone within sight of
      // its grain. The survey photograph keeps the broad light and dark.
      float bench=smoothstep(.64,.86,normal.y)*(1.-wet)*smoothstep(9.,22.,signedBank)*
                  smoothstep(9.,24.,height)*(1.-smoothstep(1500.,2900.,dist))*(1.-.75*talus);
      vec2 benchSlope=vec2(0.);vec3 plants=vec3(0.);
      float benchCast=0.,benchOpen=1.,benchSand=0.;
      if(bench>.004){
        vec3 bare=cwBench(wp,cwDx,cwDy,benchSlope,benchCast,benchOpen,benchSand);
        // The survey keeps its washes, outcrops and dark pavements.
        bare*=clamp(pow(max(lum(aerial),.02)/.40,.9),.82,1.28);
        vec3 middle=vec3(.400,.190,.100);
        bare=middle*pow(max(bare,vec3(0.))/middle,vec3(1.18))*mix(1.14,1.,sunVisibility);
        ground=mix(ground,bare,bench*(1.-.8*leafy));
        plants=cwPlants(wp.xz,benchSand,min(8.,sqrt(length(cwDx)*length(cwDy))));
        plants.xy*=bench*(1.-smoothstep(900.,1800.,dist));
        scrub*=1.-bench;
      }

      // Cliff faces.
      vec3 rockNormal=normalize(normal+vec3(talusTilt.x,0.,talusTilt.y)*talus);
      float open=1.;vec3 albedo=ground;
      if(wall>.004){
        vec3 stone=cwStone(wp,normal,bedH,bedW,height,px,open);
        albedo=mix(albedo,stone,wall);
        // Relief too fine for the survey mesh, for the light alone.
        vec3 sideways=normalize(vec3(-normal.z,1.e-4,normal.x));
        vec3 upward=normalize(cross(normal,sideways));
        if(upward.y<0.)upward=-upward;
        float step1=max(.9,px);
        vec2 here0=cwRelief(wp,px);
        float dS=(cwRelief(wp+sideways*step1,px).x-here0.x)/step1;
        float dU=(cwRelief(wp+upward*step1,px).x-here0.x)/step1;
        open*=1.-.40*here0.y;
        rockNormal=normalize(normal-clamp(dS,-1.3,1.3)*sideways*.80-clamp(dU,-1.,1.)*upward*.45);
        rockNormal=normalize(mix(normal,rockNormal,wall));
        open=mix(1.,open,wall);
      }
      float domed=level*(1.-wet)*(1.-smoothstep(700.,1700.,dist))*(1.-bench);
      if(domed>.004){
        float east=cwDome(wp.xz+vec2(1.3,0.),px)-cwDome(wp.xz-vec2(1.3,0.),px);
        float south=cwDome(wp.xz+vec2(0.,1.3),px)-cwDome(wp.xz-vec2(0.,1.3),px);
        rockNormal=normalize(rockNormal-vec3(east,0.,south)/2.6*domed);
      }
      if(bench>.004){
        rockNormal=normalize(rockNormal-vec3(benchSlope.x,0.,benchSlope.y)*bench);
        open*=mix(1.,benchOpen*(1.-.25*plants.y),bench);
      }
      // The registered overlook photograph adds its real streaks and ledges to
      // the faces it saw. Only the pattern is used, the light is computed here.
      vec4 overlook=overlookStone(wp,normal);
      float mappedBed=overlook.a*(.46+.54*smoothstep(.045,.43,1.-normal.y))*(1.-wet);
      albedo*=mix(1.,clamp(.35+1.55*lum(overlook.rgb),.66,1.38),mappedBed*.6);
      // Tamarisk and willow line the water. Bars of sand and cobble lie below.
      float bank=level*(1.-smoothstep(7.,17.,height))*(1.-wet);
      float nearWater=bank*(1.-smoothstep(16.,34.,signedBank));
      if(nearWater>.004){
        float gravelBar=nearWater*(1.-smoothstep(4.,13.,signedBank));
        vec3 sandBar=mix(vec3(.30,.175,.092),vec3(.43,.285,.165),cwNoise(wp/6.5+4.));
        float cobbles=cwNoise(wp/1.7+9.);
        sandBar*=1.+cwSeen(1.7,px)*(.60*smoothstep(.62,.76,cobbles)-.50*smoothstep(.40,.27,cobbles));
        albedo=mix(albedo,sandBar,gravelBar*.80);
        float clump=.62*cwNoise(vec3(wp.x/9.5,0.,wp.z/9.5)+13.)+.38*mix(.5,cwNoise(vec3(wp.x/2.9,0.,wp.z/2.9)),cwSeen(2.9,px));
        float thicket=nearWater*smoothstep(1.2,4.,signedBank)*smoothstep(.45,.57,clump);
        vec3 leafColor=mix(vec3(.040,.062,.024),vec3(.105,.135,.052),cwNoise(wp/3.7+2.));
        leafColor*=1.+.9*(cwNoise(wp/.8)-.5)*cwSeen(.8,px);
        albedo=mix(albedo,leafColor,thicket*.93);
        scrub*=1.-thicket;
      }
      vec3 scrubColor=mix(vec3(.052,.050,.030),vec3(.125,.120,.072),cwNoise(wp/5.2+8.));
      albedo=mix(albedo,scrubColor,scrub.x);
      if(plants.x>.001){
        // Dense dark blackbrush, and the paler upright stems of Mormon tea.
        vec3 leaf=mix(vec3(.046,.043,.030),vec3(.135,.150,.058),smoothstep(.35,.65,plants.z));
        leaf*=.55+.90*mix(.5,channelNoise(wp.xz/.09+3.),cwSeen(.09,px));
        albedo=mix(albedo,leaf,plants.x);
      }

      // Display-referred reflectance, as the shelf survey and the close
      // materials expect.
      vec3 dry=pow(max(albedo,vec3(.001)),vec3(1./2.2));
      if(closeGround>.001){
        vec2 p=wp.xz;float sandy=smoothstep(.62,.90,normal.y);
        float gravelBar=(1.-smoothstep(4.,43.,signedBank))*sandy;
        float granular=lum(texture2D(sand,p*.37).rgb);
        vec3 stones=gravel(p*.70);
        float fineGrain=.72+.56*granular;
        vec3 substrate=mix(dry*fineGrain,stones*vec3(1.12,.93,.76),gravelBar*.66);
        dry=mix(dry,substrate,closeGround*sandy*(1.-leafy)*(.35+.45*closeGround));
      }
      float terrace=level*(1.-wet)*smoothstep(2.,25.,signedBank);
      float bankMoisture=1.-smoothstep(4.,36.,signedBank);
      dry=regionalSoil(scrubFloor,wp,normal,dry,sun,dist,leafy*.30,bankMoisture,terrace*.7*(1.-bench));

      // A low western sun, the blue of the sky, and the red light thrown back
      // by whichever walls still stand in the sun. All in linear radiance.
      float incidence=max(0.,dot(rockNormal,sun));
      // Faces square to a low sun are held below the film's shoulder.
      vec3 beam=vec3(1.,.62,.41)*.56*incidence/(1.+.20*incidence)*sunVisibility*mix(.45,1.,open)*(1.-.82*max(scrub.y,max(plants.y,benchCast*bench)));
      vec2 toSun=sun.xz/max(.05,length(sun.xz));
      float facingBack=.5-.5*dot(rockNormal.xz,toSun);
      vec3 vault=vec3(.43,.43,.57)*(.40+.60*openSky)*(.60+.40*rockNormal.y);
      vec3 thrown=vec3(.40,.215,.130)*(.28+.72*facingBack)*clamp(.22+.80*(1.-rockNormal.y)+.55*(1.-openSky),0.,1.1);
      vec3 ambient=(vault+thrown)*open;
      vec3 indirect=pow(max(ambient,vec3(.001)),vec3(1./2.2));
      vec3 sunward=pow(max(ambient+beam,vec3(.001)),vec3(1./2.2))-indirect;
      ${scannedRock?`
      if(dist<24.&&wet<.01){
        float surfaceWeight=max(wall,.81*mappedBed);
        surfaceWeight=max(surfaceWeight,.64*smoothstep(3.5,28.,signedBank));
        surfaceWeight*=(1.-smoothstep(.015,.09,aerial.g-aerial.r))*smoothstep(1.5,5.,signedBank);
        if(surfaceWeight>.006){
          RockDetail detail=closeRockDetail(wp,rockDx,rockDy,normal,dist,1.);
          float weight=surfaceWeight*detail.visibility;
          dry*=1.+.92*detail.pigment*weight;
          vec3 finalNormal=closeRockNormal(normal,detail,weight);
          float response=sqrt(max(0.,dot(finalNormal,sun)))-sqrt(max(0.,dot(normal,sun)));
          float sheen=closeRockSheen(finalNormal,sun,eye,detail.rough)*weight;
          sunward+=vec3(.57,.35,.17)*sunVisibility*(.73*response+sheen);
        }
      }
      `:''}
      dry*=indirect+sunward;
      // The flight light lifts sunlit rock a second time. Leave it room below
      // the shoulder, or the face turns into flat bands of orange.
      dry*=1.-.13*max(wall,bench)*sunVisibility*smoothstep(.04,.42,incidence)*(1.-wet);
      float groundPass=closeGround*level*(1.-wet)*smoothstep(3.,26.,signedBank);
      // Grit and fallen fragments collect where the survey rises sharply
      // within a few metres. Leave the smooth river bars free of scree.
      if(groundPass>.005){
        float rim=max(max(groundHeight(wp.xz+vec2(20.,0.)),groundHeight(wp.xz-vec2(20.,0.))),
                      max(groundHeight(wp.xz+vec2(0.,20.)),groundHeight(wp.xz-vec2(0.,20.))));
        float fan=smoothstep(4.,27.,rim-wp.y+6.*riverGrain(wp.xz*.08));
        vec3 chips=gravel(wp.xz*.42);
        float sunFacing=texture2D(pebbleNormal,wp.xz*.42).g;
        vec3 chipsColor=lum(chips)*vec3(1.30,.92,.66);
        dry=mix(dry,chipsColor*(.80+.23*sunFacing)*(indirect+sunward),fan*groundPass*.70*(1.-.75*bench));
      }
      float damp=closeGround*(1.-smoothstep(.25,1.95,signedBank))*(1.-wet);
      dry*=mix(vec3(1.),vec3(.61,.65,.67),damp);
      vec3 color=dry;
      if(wet>.002){
        vec2 dir=normalize((hyd.gb-.5)*2.+vec2(.0001));
        vec2 here=wp.xz,across=vec2(-dir.y,dir.x);
        float bankMeters=max(0.,-signedBank),channel=smoothstep(.45,9.,bankMeters);
        vec2 riverUv=(here-vec2(-2300.,-2900.))/vec2(2550.,3850.);
        float measuredDepth=0.,surveyWeight=0.;
        if(all(greaterThan(riverUv,vec2(0.))) && all(lessThan(riverUv,vec2(1.)))){
          measuredDepth=textureLod(bankMap,vec2(riverUv.x,1.-riverUv.y),1.).g;
          // The coverage flag is all or nothing. Feather it over some 25 m, or
          // the depth steps along an arc where the survey ends.
          surveyWeight=textureLod(bankMap,vec2(riverUv.x*.5,1.-riverUv.y*.5),3.).b;
        }
        float surveyDepth=24.*measuredDepth*measuredDepth;
        float depth=mix(min(6.,.20+.14*bankMeters),surveyDepth,surveyWeight);
        // Reach-wide median depth-averaged speeds from the USGS 10,000 cfs
        // scenario. Shallow runs flow faster than deep pools.
        float rated=.114+.150*smoothstep(.177,.522,surveyDepth)
          +.200*smoothstep(.522,1.10,surveyDepth)+.295*smoothstep(1.10,2.263,surveyDepth)
          -.078*smoothstep(2.263,3.837,surveyDepth)-.175*smoothstep(3.837,6.169,surveyDepth)
          -.057*smoothstep(6.169,9.448,surveyDepth)-.030*smoothstep(9.448,13.845,surveyDepth);
        float reach=channelNoise(here*.021+vec2(7.,-2.));
        vec2 velocity=dir*mix(.25+channel*(.6+.5*reach),rated,surveyWeight);
        // Blend backtraced parcels while either phase rewinds. This follows
        // the surveyed bend without stretching the normal map over time.
        float phase=fract(clock*.15+channelNoise(here*.058)*.21),other=fract(phase+.5);
        float weight=abs(2.*phase-1.);
        vec2 p0=here-velocity*(phase-.5)*6.67,p1=here-velocity*(other-.5)*6.67;
        vec3 a=mix(texture2D(ripple,p0*.065).rgb,texture2D(ripple,p1*.065).rgb,weight)-.5;
        vec3 b=mix(texture2D(ripple,p0*.171+vec2(.32,.18)).rgb,texture2D(ripple,p1*.171+vec2(.32,.18)).rgb,weight)-.5;
        float waterFootprint=max(length(dFdx(here)),length(dFdy(here)));
        // Glassy slicks and ruffled lanes drawn out along the current.
        vec2 gust=here-vec2(.42,.27)*clock;
        float ruffle=smoothstep(.38,.68,.66*cwDrift(gust,dir,34.,30.)+.34*cwDrift(gust+91.,dir,11.,10.));
        // Shallow runs over the bars break into short riffles.
        float riffle=(1.-smoothstep(.55,1.7,depth))*smoothstep(.45,.75,reach)*smoothstep(1.,4.,bankMeters);
        float amp=(.045+.12*ruffle+.24*riffle)*(1.-.6*smoothstep(1.,8.,waterFootprint));
        vec3 wn=normalize(vec3((a.r+.55*b.r)*amp*2.,1.,(a.g+.55*b.g)*amp*2.));
        // Capillary ripples that only a low pass resolves.
        vec2 fine=mix(texture2D(ripple,p0*.47).rg,texture2D(ripple,p1*.47).rg,weight)-.5;
        wn=normalize(wn+vec3(fine.x,0.,fine.y)*(.035+.09*ruffle)*(1.-smoothstep(20.,120.,dist)));
        vec3 fold=riverFolds(here,p0,p1,weight,clock,channelNoise(here*.27),channelNoise(here.yx*.42));
        wn=normalize(wn-vec3(fold.x,0.,fold.y)*(.012+.045*riffle));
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
        vec2 bankSlope=across*(sin(av*.48+along*.34-clock*.88)*.05+peel.x*.29)+dir*peel.x*.096;
        wn=normalize(wn+vec3(bankSlope.x,0.,bankSlope.y)*workingBank*seamGate);
        `:''}
        ${atlas?`
        float watDistance=length(here-vec2(-493.,-173.));
        float waReach=(1.-smoothstep(115.,230.,watDistance))*(1.-smoothstep(5.,18.,bankMeters));
        float alongLane=dot(here,dir),laneCell=floor((alongLane+2.1*sin(alongLane*.072))/17.);
        float waSeed=waHash(vec2(laneCell,floor(here.x/22.)));
        float tracking=fract((clock+waSeed*5.)/(5.2+waSeed*3.8));
        float parcelAlong=alongLane/17.-laneCell;
        vec2 moving=waCell(vec2(parcelAlong-.27*tracking,
          .20+.046*bankMeters),${atlas.siteChoices.river_bank||atlas.choices.river_bank},waSeed);
        float softWater=1.-smoothstep(.38,1.55,max(length(dFdx(here)),length(dFdy(here))));
        float separated=moving.x*waReach*softWater*
          smoothstep(.03,.20,tracking)*(1.-smoothstep(.63,.99,tracking));
        wn=normalize(wn+vec3(across.x,0.,across.y)*separated*.22);
        `:''}
        vec3 refl=reflect(-eye,wn);
        refl.y=max(.015,refl.y);
        float fres=.022+.978*pow(1.-clamp(dot(wn,eye),0.,1.),5.);
        // Waves smaller than a pixel widen the reflected cone.
        vec3 reflected=canyonReflection(wp+vec3(0.,1.85,0.),refl,waterFootprint+5.*ruffle);
        // Cold, clear water released from the depths of Lake Powell is deep
        // emerald. Sand and cobbles show through it in the shallows.
        vec3 down=vec3(1.,.70,.46)*.85*sunVisibility+vec3(.36,.47,.66)*(.40+.60*openSky);
        float stones=1.;
        float seeStones=(1.-smoothstep(.15,1.2,waterFootprint))*(1.-smoothstep(1.5,4.,depth));
        if(seeStones>.01){
          vec2 lensPoint=here+refract(-eye,wn,.7502).xz*depth*1.3;
          stones=mix(1.,.35+1.5*lum(gravel(lensPoint*.45)),seeStones);
        }
        vec3 shoal=mix(vec3(.265,.225,.105),vec3(.390,.320,.165),channelNoise(here*.045))*stones;
        vec3 through=exp(-depth*vec3(.95,.36,.52));
        // Fine sediment shears across the bend: long wisps that follow the
        // current, thicker over the shallow inside bar. Two parcels carry them.
        float load=mix(cwDrift(p0,dir,43.,38.),cwDrift(p1,dir,43.,38.),weight);
        float wisp=mix(cwDrift(p0+31.,dir,13.,12.),cwDrift(p1+31.,dir,13.,12.),weight);
        float silt=smoothstep(.34,.70,.66*load+.34*wisp+.12*(1.-smoothstep(3.,45.,bankMeters))-.04);
        vec3 deepTone=mix(vec3(.012,.086,.049),vec3(.078,.176,.066),silt);
        vec3 body=mix(deepTone,shoal,through)*(down+vec3(.10,.17,.15));
        float openChannel=wet*smoothstep(.6,5.2,bankMeters);
        vec3 river=mix(body,pow(max(reflected,vec3(0.)),vec3(2.2)),clamp(fres+.025+.05*openChannel*ruffle,0.,1.));
        // Broken water trails in streaks below the riffles.
        float lace=0.;
        if((riffle>0.||bankMeters<1.6)&&waterFootprint<1.8)
          lace=mix(cwDrift(p0,dir,.95,1.5),cwDrift(p1,dir,.95,1.5),weight);
        float foam=riffle*smoothstep(.60,.80,lace)*(1.-smoothstep(.45,1.8,waterFootprint));
        foam=max(foam,(1.-smoothstep(.2,1.6,bankMeters))*smoothstep(.55,.78,lace)*.5*(1.-smoothstep(.3,1.3,waterFootprint)));
        ${waterContact?`foam=max(foam,peel.y*workingBank*seamGate*.35);`:''}
        river=mix(river,vec3(.55,.60,.56)*down*.62,foam*.8);
        river=pow(max(river,vec3(0.)),vec3(1./2.2));
        float glint=pow(max(dot(wn,normalize(sun+eye)),0.),240.)*(1.-smoothstep(.6,5.,waterFootprint));
        river+=vec3(.85,.58,.30)*glint*sunVisibility;
        color=mix(color,river,clamp(wet,0.,1.));
      }
      /* landscape canyon */
      vec3 haze=mix(vec3(.67,.625,.64),vec3(.85,.70,.60),pow(max(dot(-eye,sun),0.),3.));
      float dusty=.000030+.000041*exp(-max(0.,wp.y+cameraPosition.y-50.)/380.);
      color=mix(color,haze,1.-exp(-dist*dusty));gl_FragColor=vec4(color,1.);
    }`;
  const scarp=texture('canyon-scarp.webp',true);
  const wallRelief=scannedRock?closeRock.canyonTexture(THREE):texture('canyon-scarp-relief.webp',true);
  function material(file){
    return new THREE.ShaderMaterial({extensions:{derivatives:true},uniforms:{...shared,grain:{value:shared.strata.value},strata:{value:scarp},wallRelief:{value:wallRelief},photo:{value:texture(file)}},vertexShader:vertex,fragmentShader:fragment});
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
    // boundary pixel. Up the rock walls carry the coarse ground a metre and a
    // half under the survey's edge, where the two nearly coincide: without it
    // a dotted line of sky and dark traced both survey rectangles.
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
      vec2 riverEdge=max(min(vec2(10.),.88*fwidth(wp.xz))*(1.-smoothstep(6.,20.,wp.y)),vec2(1.5));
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
      // The outer edge must also meet the triangles actually drawn beside it.
      const [west,north,east,south]=landmarkTerrain.rect,rim=Math.abs(Math.min(x-west,east-x,z-north,south-z))<.5;
      return vertical||horizontal||rim?rockSurface(x,z):nativeElevation(x,z);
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
  // Loose stone, scanned or instanced, takes this in the wall's shadow: the wall's
  // own cool sky and rock return on the rubble's colour, and the same haze. The
  // result replaces the finished colour, so it is already display referred.
  const shadedStone=`
    vec3 cwShadedStone(vec3 albedo,float up,float dist){
      float y=max(.001,dot(albedo,vec3(.21,.72,.07)));
      albedo=mix(albedo,y*vec3(1.36,.92,.76),.7)*min(1.,.15/y);
      vec3 tone=pow(max(albedo,vec3(0.))*vec3(.45,.40,.49)*(.66+.34*up),vec3(1./2.2));
      return mix(tone,vec3(.69,.63,.63),1.-exp(-dist*.000068));
    }
  `;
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
    shader.fragmentShader='varying vec4 rockSite; varying float rockSun;\n'+shadedStone+
      shader.fragmentShader.replace('#include <dithering_fragment>',`#include <dithering_fragment>
        gl_FragColor.rgb=mix(cwShadedStone(diffuseColor.rgb,.6,length(vViewPosition)),gl_FragColor.rgb,rockSun);`)
      .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
        reflectedLight.directDiffuse*=rockSun;
        reflectedLight.directSpecular*=rockSun;
        vec3 openSky=vec3(.48,.57,.70)*(.71+.29*rockSite.a);
        vec3 bankBounce=vec3(.13,.053,.024)*(1.-rockSite.a);
        vec3 indirect=mix(openSky+bankBounce,vec3(1.),rockSun);
        reflectedLight.indirectDiffuse*=indirect;
        reflectedLight.indirectSpecular*=indirect;`);
  }
  const openRoadAt=window.canyonFacilityRoads?.(window.aerieVisitorSites.canyon);
  return {landformMesh,height:elevation,elevation,rockSurface,openRoadAt,surveyedShelf,lightLooseSandstone,rockLight:shared.terrainField,shadedStone,clearance,spawn,launches:{lake:spawn,ridge,shore,wall:{x:-920,y:67.814,z:-72,yaw:1.7984}},trees:[],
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
