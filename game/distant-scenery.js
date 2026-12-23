// Fixed geographic textures and terrain for the view across the valley.
// Image rows run south, as does world Z. No camera orientation enters the sampling coordinates.
(()=>{
  const eastern=new Set(['winnipesaukee','moosehead','surry']);
  const reaches={alaska:18000,canyon:12800,swiss:16000};
  const crownSource=`
    uniform vec4 distantCrownRect;
    vec3 canopyTexture(vec2 uv){
      vec2 scale=distantCrownRect.zw;
      // The periodic margin and unwrapped gradients preserve the mip across seams.
      return textureGrad(landscapeSheet,distantCrownRect.xy+fract(uv)*scale,
        dFdx(uv)*scale,dFdy(uv)*scale).rgb;
    }
    vec3 standSurface(vec3 ground,vec3 p,vec3 n,vec3 sun,float exposed){
      float grove=standGrowth(p);
      float opening=colony(p.xz/81.+.51);
      vec2 coord=(p.xz+vec2(grove,opening)*16.)/354.;
      // Work in the same crown field on the terrain and the raised
      // canopy. Heights cover about fourteen metres. Compare obstructions
      // at five and eleven metres along the sun azimuth, including the
      // slope of the hillside beneath the trees.
      vec3 shape=canopyTexture(coord);
      vec2 solar=sun.xz/max(.18,length(sun.xz));
      float rise=dot(n,sun)/max(.24,n.y*length(sun.xz));
      float nearTop=canopyTexture(coord+solar*(5./354.)).z;
      float farTop=canopyTexture(coord+solar*(11./354.)).z;
      float shade=max(nearTop-rise*(5./14.),farTop-rise*(11./14.));
      float access=smoothstep(-.09,.20,shape.z-shade);
      // Tall neighbours either side of the crown screen diffuse
      // skylight, even when the long shadow falls elsewhere.
      vec2 side=vec2(-solar.y,solar.x)*(6./354.);
      float vault=.5*(canopyTexture(coord+side).z+canopyTexture(coord-side).z);
      float aperture=smoothstep(-.32,.27,shape.z-vault);
      vec2 tilt=(shape.xy-.5)*3.6;
      vec3 normal=normalize(n+vec3(tilt.x,.14,tilt.y));
      float sunlit=max(0.,dot(normal,sun))*access;
      float sky=smoothstep(.23,.82,shape.z)*(.49+.70*aperture);
      float spire=smoothstep(.17,.85,.63*grove+.37*opening);
      vec3 leaves=mix(vec3(.029,.065,.062),vec3(.112,.148,.054),spire);
      #ifdef AUTUMN_CANOPY
        leaves=mix(vec3(.087,.030,.012),vec3(.27,.147,.042),spire);
      #endif
      vec3 diffuse=landscapeSky*(.23+.87*sky);
      vec3 direct=landscapeBeam*(.08+2.89*sunlit)*(.27+.73*exposed);
      vec3 color=(diffuse+direct)*leaves;
      return .77*color+ground*(.14+.29*sky+.44*sunlit*exposed);
    }
    vec3 woodedSlope(vec3 land,vec3 p,vec3 n,vec3 sun,float cover,float d){
      float w=cover*smoothstep(450.,1180.,d)*(1.-smoothstep(6700.,12700.,d));
      if(distantCrownRect.z<=0.)return land;
      // Follow the shoulders of each stand instead of laying the same
      // 320 m crown patch along a grid. Both layers stay anchored on land.
      float grove=standGrowth(p);
      float wet=colony(p.xz/73.+grove*.52);
      vec2 uv=(p.xz+vec2(grove,wet)*24.)/258.;
      // Offset a second, coarser stand in a different orientation, so the
      // sunlit sides of both sets of crowns point up the same valley.
      mat2 spin=mat2(.6,.8,-.8,.6);
      vec3 a=canopyTexture(uv);
      vec3 b=canopyTexture(spin*uv*.537+.41);
      vec2 slope=(a.xy-.5)*1.64+(b.xy-.5)*spin*1.06;
      vec3 normal=normalize(n+vec3(slope.x,.28,slope.y));
      float high=.66*a.z+.34*b.z;
      float sunSide=max(0.,dot(normal,sun));
      float open=smoothstep(.25,.90,high);
      float warm=clamp((sunSide-max(0.,dot(n,sun)))*1.19+.63*(open-.52),-.88,1.1);
      vec3 relief=land*mix(vec3(.41,.52,.66),vec3(1.56,1.59,1.41),smoothstep(-.70,.74,warm));
      // The crowns facing the sun intercept light before it reaches the
      // lower leaf clusters. Sample a second point in the same height map
      // along the sun azimuth to distinguish that shadow from a dark leaf.
      vec2 toward=sun.xz/max(.12,length(sun.xz));
      vec2 reach=toward*(.014+.015*(1.-sun.y));
      float crest=.66*canopyTexture(uv+reach).z+.34*canopyTexture(spin*(uv+reach)*.537+.41).z;
      float beam=smoothstep(-.10,.26,high-crest+.25*sun.y);
      vec3 shade=mix(vec3(.54,.66,.78),vec3(1.34,1.21,.99),beam);
      float screenSize=1.-smoothstep(.012,.050,length(fwidth(uv)));
      relief*=mix(vec3(1.),shade,screenSize*.83);
      // Sky exposure and sunlit tips continue across the transition from
      // individual trees to the broad canopy. The source controls treeline.
      float exposure=smoothstep(-.04,.22,sun.y)*smoothstep(.15,.54,landscapeSky.g);
      vec3 ambient=vec3(.018,.031,.034)*open;
      vec3 tips=vec3(.049,.054,.023)*beam*open*sunSide;
      relief=relief*(.53+.72*open)+(ambient+tips)*exposure;
      vec3 standTint=canopyPigment(standGrowth(p));
      relief*=mix(vec3(1.),standTint,.8*(1.-smoothstep(2400.,5800.,d)));
      float moist=smoothstep(.25,.77,wet*.70+.30*(1.-grove));
      relief*=mix(vec3(1.18,1.1,.93),vec3(.38,.56,.81),moist);
      // Retain the dark gaps under the tallest groups. Heights come from
      // the same filtered relief as the normals so they soften together.
      float hollow=1.-smoothstep(.32,.72,high);
      relief*=mix(vec3(1.),vec3(.37,.49,.63),hollow*screenSize);
      return mix(land,relief,w);
    }
  `;
  const slopeSource=crownSource+`
    uniform vec4 distantMapRect,distantCoreRect;
    uniform float distantHalf;
    uniform vec4 distantApproachRect,distantApproachBounds;
    vec3 distancePanel(vec4 rect,vec2 uv,float row){
      vec2 inner=clamp(uv,.0015,.9985);
      return texture2D(landscapeSheet,rect.xy+(inner+vec2(0.,row))*rect.zw).rgb;
    }
    vec3 aerieDistantNormal(vec3 encoded){
      vec2 xz=encoded.rg*2.-1.;
      return normalize(vec3(xz.x,sqrt(max(.002,1.-dot(xz,xz))),xz.y));
    }
    vec3 surveyedDistance(vec3 previous,vec3 p,vec3 normal,vec3 sun,float protection){
      if(distantHalf<1.)return previous;
      float d=distance(p,cameraPosition);
      float amount=smoothstep(310.,960.,d)*protection;
      #ifdef DISTANT_ENCLOSED_VALLEY
        amount=smoothstep(150.,610.,d)*protection;
      #endif
      if(amount<=.001)return previous;
      vec2 farUv=.5+p.xz/(2.*distantHalf);
      vec2 outerEdge=min(farUv,1.-farUv);
      amount*=smoothstep(.002,.026,min(outerEdge.x,outerEdge.y));
      vec2 coreUv=landscapeUV(p.xz);
      vec2 coreEdge=min(coreUv,1.-coreUv)/landscapeBounds.zw;
      float core=smoothstep(0.,600.,min(coreEdge.x,coreEdge.y));
      vec3 regional=distancePanel(distantMapRect,farUv,0.);
      vec3 nr=distancePanel(distantMapRect,farUv,1.);
      vec3 capture=distancePanel(distantCoreRect,coreUv,0.);
      vec3 profile=distancePanel(distantCoreRect,coreUv,1.);
      float stone=1.-smoothstep(.31,.85,normal.y);
      // The best registered photograph wins near a cliff. The material already carries
      // fitted oblique field photographs where their source camera saw the face.
      vec3 n=normalize(mix(aerieDistantNormal(nr),aerieDistantNormal(profile),core)+normal*.29);
      float cavity=mix(nr.b,profile.b,core)*2.-1.;
      float incidence=dot(n,sun);
      float skylight=(.65+.28*n.y)*(1.-.36*max(0.,cavity));
      vec3 indirect=landscapeSky*skylight;
      vec3 direct=landscapeBeam*(.16+1.08*max(0.,incidence))*(1.-.40*max(0.,cavity));
      vec3 observed=mix(regional,capture,core);
      vec3 land=pow(max(observed,.004),vec3(2.2))*(indirect+direct);
      // Expose folds on vertical faces without draping a horizontal photograph
      // across them. Preserve snowfields, night light and the geological material below.
      vec3 wall=previous*clamp(1.+.69*(dot(n,sun)-dot(normal,sun))-.51*cavity,.49,1.66);
      float night=smoothstep(.15,.65,landscapeSky.g);
      float skyY=dot(landscapeSky,vec3(.23,.61,.16));
      float previousY=dot(previous,vec3(.23,.61,.16));
      vec3 mapped=mix(land,wall,stone*.76);
      float brightness=dot(mapped,vec3(.23,.61,.16));
      float limit=max(.006,previousY*(.90+1.9*night)+.022*skyY);
      mapped*=min(1.,limit/max(brightness,.001));
      // Keep the native oblique rock photographs and fine survey detail. Only the
      // broad albedo and terrain lighting crossfade to the regional observation.
      vec2 broadStep=52.*landscapeBounds.zw;
      vec3 meanCapture=.25*(distancePanel(distantCoreRect,coreUv+broadStep,0.)+
        distancePanel(distantCoreRect,coreUv-broadStep,0.)+
        distancePanel(distantCoreRect,coreUv+vec2(broadStep.x,-broadStep.y),0.)+
        distancePanel(distantCoreRect,coreUv+vec2(-broadStep.x,broadStep.y),0.));
      float localRatio=(dot(capture,vec3(.24,.61,.15))+.055)/(dot(meanCapture,vec3(.24,.61,.15))+.055);
      float measuredLight=clamp(exp2(.72*(dot(n,sun)-dot(normal,sun))-.83*cavity),.61,1.55);
      vec3 retained=previous*measuredLight*mix(1.,clamp(localRatio,.78,1.35),core*(.48-.27*stone));
      vec3 result=mix(retained,mapped,.31+.14*(1.-core)-.18*stone);
      vec2 auv=(p.xz-distantApproachBounds.xy)*distantApproachBounds.zw;
      float edge=min(min(auv.x,auv.y),min(1.-auv.x,1.-auv.y));
      float local=smoothstep(0.,.075,edge);
      if(local>.001){
        vec3 ortho=distancePanel(distantApproachRect,auv,0.);
        vec3 bands=2.*distancePanel(distantApproachRect,auv,1.)-1.;
        // Match the tone at this surface and then restore the actual photographed
        // crowns, scree and rock bench edges. The projected footprint is mipmapped
        // on grazing slopes so subpixel detail cannot blink on a moving horizon.
        float y=max(.003,dot(result,vec3(.24,.61,.15)));
        vec3 geographic=pow(max(ortho,.003),vec3(2.2))*(indirect+direct);
        float gy=max(.003,dot(geographic,vec3(.24,.61,.15)));
        vec3 matched=geographic*(y/gy)*clamp(sqrt(gy/y),.74,1.32);
        float pigment=clamp(exp2(.87*bands.r+.73*bands.g+.53*bands.b),.62,1.63);
        // Ortho bands run into vertical streaks on a sheer face.
        float sheerFace=1.-smoothstep(.42,.74,normal.y);
        result=mix(result,mix(result,matched,.54-.32*stone)*pigment,local*(.95-.34*stone)*(1.-.8*sheerFace));
      }
      // Look both ways along the solar azimuth across the surveyed slope.
      // Opposing normals indicate a recess or an exposed rib. Integrating
      // the near and broad baselines breaks up a long uniformly lit wall.
      vec2 axis=sun.xz/max(.08,length(sun.xz));
      vec2 delta=axis*landscapeBounds.zw*mix(41.,116.,smoothstep(1100.,5100.,d));
      vec3 front=aerieDistantNormal(distancePanel(distantCoreRect,coreUv+delta,1.));
      vec3 behind=aerieDistantNormal(distancePanel(distantCoreRect,coreUv-delta,1.));
      vec3 facing=normalize(front+behind+2.1*n+vec3(0.,.001,0.));
      vec3 high=aerieDistantNormal(distancePanel(distantCoreRect,coreUv+delta*3.35,1.));
      float rim=clamp(dot(front.xz-behind.xz,axis),-.82,.82);
      float down=dot(facing,sun);
      float litSlope=smoothstep(-.29,.68,.72*down+.28*dot(high,sun));
      float pocket=clamp(.76*cavity-.67*rim-.48*(incidence-down),-.76,.81);
      float sunlit=clamp(litSlope-.54*pocket,.0,1.);
      float daylight=smoothstep(.06,.60,landscapeSky.g);
      vec3 twilight=mix(vec3(.43,.57,.79),vec3(1.48,1.19,.90),sunlit);
      vec3 day=mix(vec3(.48,.62,.83),vec3(1.32,1.19,1.04),sunlit);
      vec3 fall=mix(twilight,day,smoothstep(.06,.36,sun.y));
      fall*=exp2(-.81*pocket+.37*(incidence-down));
      float preserve=1.-smoothstep(.24,.67,max(result.r,max(result.g,result.b)));
      fall=min(fall,vec3(1.))+max(fall-1.,vec3(0.))*preserve;
      result*=mix(vec3(1.),clamp(fall,vec3(.32),vec3(1.83)),core*(.43+.55*daylight));
      return mix(previous,result,amount);
    }
  `;
  async function load(world,openImage){
    const region=world.region,file='distant-scenery/'+region;
    const [wide,core,approach,bounds,h]=await Promise.all([openImage(file+'.webp'),openImage(file+'-slopes.webp'),openImage(file+'-approach.webp'),
      fetch(window.aerieAssetURL?.('distant-scenery/approaches.json')||'distant-scenery/approaches.json').then(r=>{
        if(!r.ok)throw Error('Missing regional photograph extents');return r.json();
      }),(async()=>{
      const response=await fetch(window.aerieAssetURL?.(file+'.bin')||file+'.bin');
      if(!response.ok)throw Error('Missing outer elevation for '+region);
      const bytes=typeof DecompressionStream==='function'?
        await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():
        window.pako.inflate(new Uint8Array(await response.arrayBuffer())).buffer;
      const samples=new Int16Array(bytes);
      if(samples.length!==513*513)throw Error('Unexpected regional elevation dimensions');
      return samples;
    })()]);
    if(wide.height!==2*wide.width||core.height!==2*core.width)throw Error('Invalid regional photograph');
    return {region,wide,core,approach,bounds:bounds[region],h,half:eastern.has(region)?56000:36500};
  }
  function extend(T,scene,world,data,params){
    const group=new T.Group();group.name='Distant surveyed landforms';scene.add(group);
    let facets=0;
    // Moosehead's existing measured uplands already reach 82 km. They receive
    // the same regional relief/photography through their original material.
    if(world.region==='moosehead')return {group,facets};
    const region=world.region,half=data.half,heights=data.h;
    const old=reaches[region]||window.ATLAS_SURVEYS?.[region]?.farHalf;
    const crop=region==='yellowstone'?[-6000,-12000,6000,6000]:[-old,-old,old,old];
    if(crop.some(n=>!Number.isFinite(n)))throw Error('Missing terrain extent for '+region);
    const datum=world.altitudeOffset||0;
    const altitude=(x,z)=>{
      const i=Math.min(511.99999,Math.max(0,(x/half+1)*256)),j=Math.min(511.99999,Math.max(0,(z/half+1)*256));
      const ix=Math.floor(i),iz=Math.floor(j),k=ix+iz*513,a=i-ix,b=j-iz;
      return .25*((1-b)*(heights[k]*(1-a)+heights[k+1]*a)+b*(heights[k+513]*(1-a)+heights[k+514]*a))-datum;
    };
    const material=new T.ShaderMaterial({
      uniforms:params,
      vertexShader:`varying vec3 place;void main(){place=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`
        uniform sampler2D landscapeSheet;uniform vec4 distantMapRect;uniform float distantHalf;
        uniform vec3 landscapeSun,landscapeSky,landscapeBeam,landscapeAir;uniform float distantSkyGain;
        varying vec3 place;
        void main(){
          vec2 uv=clamp(.5+place.xz/(2.*distantHalf),.001,.999);
          vec3 photo=texture2D(landscapeSheet,distantMapRect.xy+uv*distantMapRect.zw).rgb;
          vec3 packedRelief=texture2D(landscapeSheet,distantMapRect.xy+(uv+vec2(0.,1.))*distantMapRect.zw).rgb;
          vec2 xz=packedRelief.rg*2.-1.;vec3 n=normalize(vec3(xz.x,sqrt(max(.003,1.-dot(xz,xz))),xz.y));
          vec3 light=landscapeSky*(.53+.35*n.y)+landscapeBeam*(.12+1.08*max(0.,dot(n,landscapeSun)));
          vec3 ground=pow(max(photo,.003),vec3(2.2))*light*(1.-.70*(packedRelief.b-.5));
          float dist=distance(place,cameraPosition);
          float haze=1.-exp(-dist*.000030);
          gl_FragColor=vec4(mix(ground,landscapeAir*distantSkyGain,min(.79,haze)),1.);
          #include <colorspace_fragment>
        }`
    });
    // The new ring shares the existing boundary elevation. A short, fixed geographic
    // transition absorbs minor differences in vertical datums between the surveys.
    const [west,north,east,south]=crop;
    const native=world.elevation||world.height;
    const coastal=region==='acadia'||region==='lofoten'||region==='alaska';
    function vertexY(x,z){
      const bx=Math.max(west,Math.min(east,x)),bz=Math.max(north,Math.min(south,z));
      const d=Math.hypot(x-bx,z-bz),y=altitude(x,z);
      if(d>=1200)return y;
      const correction=native(bx,bz)-altitude(bx,bz);
      return y+(Number.isFinite(correction)?correction:0)*(1-T.MathUtils.smoothstep(d,0,1200));
    }
    function tile(left,top,right,bottom){
      const xs=Math.ceil((right-left)/230),zs=Math.ceil((bottom-top)/230),pos=[],idx=[];
      for(let j=0;j<=zs;j++)for(let i=0;i<=xs;i++){
        const x=left+(right-left)*i/xs,z=top+(bottom-top)*j/zs;
        pos.push(x,vertexY(x,z),z);
      }
      for(let j=0;j<zs;j++)for(let i=0;i<xs;i++){
        const a=j*(xs+1)+i,b=a+1,c=a+xs+1,d=c+1;
        if(coastal&&Math.max(pos[a*3+1],pos[b*3+1],pos[c*3+1],pos[d*3+1])<.70-datum)continue;
        idx.push(a,c,b,b,c,d);
      }
      if(!idx.length)return;
      const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(pos,3));geom.setIndex(idx);geom.computeBoundingSphere();
      const mesh=new T.Mesh(geom,material);mesh.layers.enable(0);group.add(mesh);facets+=idx.length/3;
    }
    const xs=[-half,west,east,half],zs=[-half,north,south,half];
    for(let j=0;j<3;j++)for(let i=0;i<3;i++)if(i!==1||j!==1)tile(xs[i],zs[j],xs[i+1],zs[j+1]);
    return {group,facets,material};
  }
  function addStands(T,group,world,box,survey,params,touch){
    if(!survey||world.region==='canyon')return {triangles:0};
    const spires=({dixville:.18,winnipesaukee:.44,surry:.38,moosehead:.64,lofoten:.13,acadia:.80})[world.region]??.91;
    const autumn=world.region==='dixville';
    const begin=touch?495:790,end=touch?940:1460,far=touch?3400:5680;
    // Let a high crown reach full size before the scanned canopy thins.
    // The darker, continuous understorey reaches the same slope later.
    const firstTree=touch?448:780,fullTree=touch?797:1320;
    const material=new T.ShaderMaterial({
      uniforms:params,side:T.FrontSide,userData:{crownLight:true},defines:autumn?{AUTUMN_CANOPY:1}:{},
      vertexShader:`
        attribute float crownHeight;varying vec3 place;varying float amount;
        void main(){
          place=position;
          float range=distance(position,cameraPosition);
          amount=smoothstep(${begin}.0,${end}.0,range);
          place.y+=mix(-5.,.76*crownHeight,amount);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(place,1.);
        }`,
      fragmentShader:`
        uniform sampler2D landscapeSheet;uniform vec4 distantCoreRect,landscapeBounds;
        uniform vec3 landscapeSun,landscapeSky,landscapeBeam,landscapeAir;
        uniform vec4 distantApproachRect,distantApproachBounds;uniform float distantStandExposure;
        ${window.aerieWoodland.standGLSL}
        ${crownSource}
        #ifdef STAND_TIPS
          varying vec3 tipNormal;varying vec2 tipLight;
        #endif
        varying vec3 place;varying float amount;
        void main(){
          if(amount<.019)discard;
          vec2 uv=clamp((place.xz-landscapeBounds.xy)*landscapeBounds.zw,.001,.999);
          vec3 capture=texture2D(landscapeSheet,distantCoreRect.xy+uv*distantCoreRect.zw).rgb;
          vec2 auv=(place.xz-distantApproachBounds.xy)*distantApproachBounds.zw;
          float inside=smoothstep(0.,.06,min(min(auv.x,auv.y),min(1.-auv.x,1.-auv.y)));
          vec3 trees=texture2D(landscapeSheet,distantApproachRect.xy+clamp(auv,.001,.999)*distantApproachRect.zw).rgb;
          // The second row holds the registered detail of the departure
          // photograph. Keep both it and the colour in the same projection.
          vec2 second=clamp(auv,.001,.999)+vec2(0.,1.);
          vec3 bands=texture2D(landscapeSheet,distantApproachRect.xy+second*distantApproachRect.zw).rgb*2.-1.;
          float fine=clamp(dot(bands,vec3(1.22,.91,.54)),-.82,.71);
          capture=mix(capture,trees,inside*.86);
          float grove=standGrowth(place);
          float lightness=dot(capture,vec3(.24,.61,.15));
          vec3 green=mix(vec3(.39,.70,.77),vec3(.87,.99,.69),grove);
          ${autumn?`
          green=mix(vec3(1.41,.66,.44),vec3(1.29,1.05,.58),grove);
          green=mix(green,vec3(.76,.90,.66),smoothstep(.72,1.,grove));`:''}
          vec3 pigment=mix(capture,lightness*green,${autumn?'.73':'.49'});
          capture=pigment*exp2(.42*fine*inside);
          vec3 slope=texture2D(landscapeSheet,distantCoreRect.xy+(uv+vec2(0.,1.))*distantCoreRect.zw).rgb;
          vec2 xz=slope.rg*2.-1.;vec3 terrainNormal=normalize(vec3(xz.x,sqrt(max(.01,1.-dot(xz,xz))),xz.y));
          vec3 face=normalize(cross(dFdx(place),dFdy(place)));
          vec3 n=normalize(terrainNormal+face*.46);
          float shelter=max(0.,(slope.b-.5)*2.);
          float exposure=max(0.,dot(n,landscapeSun))*(1.-shelter*.55);
          vec3 light=landscapeSky*(.44+.35*n.y)+landscapeBeam*(.08+.95*exposure);
          vec3 land=pow(max(capture,.003),vec3(2.2))*light*distantStandExposure;
          float d=distance(place,cameraPosition);
          land=woodedSlope(land,place,n,landscapeSun,1.,d);
          #ifndef STAND_TIPS
            float forestLight=smoothstep(.03,.46,exposure);
            vec3 groups=standSurface(land,place,n,landscapeSun,forestLight);
            land=mix(land,groups,.95*(1.-smoothstep(4200.,8500.,d)));
          #endif
          #ifdef STAND_TIPS
            // A sunward shoulder and cool underside, attached to the
            // growing shape. Face normals alone would expose the facets.
            // Relief in the canopy atlas represents wakes between
            // individual branches. Project it along the slope of the crown.
            vec2 branchUV=(place.xz+vec2(.43,-.72)*place.y)/102.;
            vec3 lobes=canopyTexture(branchUV);
            vec3 normal=normalize(tipNormal+vec3(lobes.x-.5,lobes.z-.55,lobes.y-.5)*1.5);
            float edge=smoothstep(-.44,.85,dot(normal,landscapeSun));
            float cap=smoothstep(.46,.93,tipLight.x+.3*(lobes.z-.5));
            float high=.56*cap+.44*edge;
            vec3 greenLeaf=mix(vec3(.046,.072,.036),vec3(.11,.129,.058),grove);
            ${autumn?'greenLeaf=mix(vec3(.164,.038,.011),vec3(.31,.181,.041),grove);':''}
            // The sun reaches tall leaders. Lower layers remain blue
            // under light from the sky, with deep gaps between the trees.
            vec3 fill=landscapeSky*vec3(.78,.91,1.08);
            vec3 direct=landscapeBeam*(.25+.75*exposure)*(.24+1.08*edge);
            vec3 bud=greenLeaf*(fill+direct);
            vec3 canopy=mix(land,bud,.58);
            vec3 exposed=mix(vec3(.31,.45,.63),vec3(1.58,1.46,1.13),high);
            float openings=smoothstep(.24,.79,lobes.z);
            land=canopy*exposed*(.51+.76*tipLight.y)*(.53+.59*cap)*(.51+.93*openings);
            land+=landscapeSky*vec3(.13,.132,.066)*cap*edge*openings;
          #else
            land*=mix(1.,.76,smoothstep(.22,.80,amount)*(1.-smoothstep(3100.,5500.,d)));
          #endif
          // Across the last rows of trees separate light from the open sky
          // and the sun. Only the latter vanishes beneath a passing cloud.
          float gapLight=0.,obscured=0.;
          #ifdef AERIE_CLOUD_SHADE
            obscured=smoothstep(.0,.64,AERIE_CLOUD_SHADE);
            gapLight=smoothstep(.0,.45,-AERIE_CLOUD_SHADE);
          #endif
          vec3 branchLight=landscapeBeam*(1.-.89*obscured)*(1.+vec3(1.93,1.32,.68)*gapLight);
          float aperture=clamp(.47+.43*n.y-.39*shelter,.14,1.);
          float highLeaf=clamp(dot(land,vec3(1.,2.,.5)),0.,1.);
          vec3 pigmentTip=mix(vec3(.044,.072,.047),vec3(.129,.145,.061),grove);
          ${autumn?'pigmentTip=mix(vec3(.159,.039,.012),vec3(.32,.18,.048),grove);':''}
          vec3 diffuseLeaf=landscapeSky*aperture*(.38+.84*highLeaf);
          vec3 sunlightLeaf=branchLight*exposure*(.22+1.81*highLeaf);
          vec3 foliage=pigmentTip*(diffuseLeaf+sunlightLeaf);
          vec3 crown=land*(vec3(1.)-vec3(.63,.57,.47)*obscured+vec3(2.1,1.42,.73)*gapLight);
          land=mix(crown,foliage,.47*(1.-smoothstep(2200.,6700.,d)));
          float lateral=smoothstep(.18,.81,exposure)*(.23+.77*aperture);
          vec3 shade=mix(vec3(.52,.66,.78),vec3(1.20,1.07,.88),lateral);
          land*=mix(vec3(1.),shade,.79*(1.-.76*obscured));
          gl_FragColor=vec4(mix(land,landscapeAir,1.-exp(-d*.000026)),1.);
          #include <colorspace_fragment>
        }`
    });
    // Between the sliced trees and the distant sheet, break the skyline
    // with irregular groups of tree tops. The instances only exist above
    // surveyed, closed triangles, and never take part in flight collisions.
    const tips=new T.ShaderMaterial({uniforms:params,userData:{crownLight:true},defines:{STAND_TIPS:1},
      fragmentShader:material.fragmentShader,
      vertexShader:`
        attribute vec4 standRoot;attribute float secondary;
        varying vec3 place,tipNormal;varying vec2 tipLight;varying float amount;
        void main(){
          vec3 root=standRoot.xyz;
          float d=distance(root,cameraPosition);
          vec3 seed=fract(vec3(root.xxz)*vec3(.137,.017,.121));
          float first=${firstTree}.0+seed.x*107.;
          amount=smoothstep(first,${fullTree}.0+seed.x*72.,d)*
                 (1.-smoothstep(${Math.round(far*.62)}.0,${far}.0,d));
          if(amount<.001){gl_Position=vec4(2.,2.,2.,1.);return;}
          float fir=1.-step(${spires.toFixed(2)},seed.z);
          float h=standRoot.w;
          float radius=min(8.2,h*(.37+.18*seed.y))*(1.-.39*fir);
          float angle=6.2831853*seed.y;
          vec2 axis=vec2(cos(angle),sin(angle));
          mat2 turn=mat2(axis,vec2(-axis.y,axis.x));
          float limb=secondary;
          float level=position.y;
          vec2 radial=turn*position.xz;
          float shoulder=smoothstep(.16,.81,level);
          float width=(1.-shoulder*(.07+.52*fir))*(1.-.28*limb);
          vec2 lean=shoulder*(seed.zx-.5)*.41;
          vec2 offset=radial*width+lean+limb*axis*(.85+.66*fir+.38*seed.x);
          float top=h*(1.00+.19*seed.x)*(1.-limb*(.06+.31*seed.z));
          float y=mix(-2.,top,level)+h*.16*dot(radial,seed.zx-.5);
          // Sink a clump under the photographed crowns. Reducing height
          // before spread keeps a low, open wood from fading into pinpoints.
          place=root+vec3(offset.x*radius*sqrt(amount),mix(-4.,y,amount),offset.y*radius*sqrt(amount));
          tipNormal=vec3(radial.x,(level-.48)*(1.8-1.00*fir),radial.y);
          tipLight=vec2(level,seed.x*.57+seed.y*.43);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(place,1.);
        }`
    });
    const tiles=[];
    function crownTile(){
      const roots=[];
      // Stratify each triangular patch, then jitter inside each subtriangle.
      // Geographic seeds keep the same trees on a return pass or in a mirror.
      function scatter(a,b,c,seed){
        const u=(seed&1023)/1024,v=((seed>>>10)&1023)/1024;
        const i=.06+.36*u,j=.06+(.44-i)*v,k=1-i-j;
        const x=i*positions[a]+j*positions[b]+k*positions[c];
        const z=i*positions[a+2]+j*positions[b+2]+k*positions[c+2];
        const height=survey.heightAt(x,z);
        if(height<6||survey.closureAt(x,z)<.48)return;
        const cover=habitat?.landAt(x,z)||0;
        if(cover&&cover!==1&&cover!==10)return;
        const y=elev(x,z);
        if(!Number.isFinite(y)||y<=water+1||(sea&&y<1)||world.blockVegetationAt?.(x,z,y)||
           (world.buildings?.clearance(x,z)??-Infinity)>y+.4||world.glacierDistance?.(x,z)>0||
           world.habitat?.wet?.(x,z,y)||Number.isFinite(world.channelWater?.(x,z)))return;
        const roof=i*heights[a/3]+j*heights[b/3]+k*heights[c/3];
        if(roof>3)roots.push(x,y,z,Math.min(roof*1.38,height,40));
      }
      for(let i=0;i<indices.length;i+=3){
        const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2];
        let seed=Math.imul(Math.round(positions[a]),73856093)^Math.imul(Math.round(positions[b+2]),19349663);
        seed=Math.imul(seed^(seed>>>16),0x45d9f3b);
        scatter(a,b,c,seed);scatter(c,a,b,Math.imul(seed,1812433253));
        if(!touch&&(seed&4))scatter(b,c,a,Math.imul(seed,1013904223));
      }
      if(!roots.length)return;
      const verts=[],faces=[],branches=[];
      // Two overlapping lobes per group on desktop. The off-axis
      // leader gives adjacent slopes a broken skyline in both reflections
      // and chase view, with a single, shared root and no extra draw call.
      function leader(count,limb){
        const base=verts.length/3,tip=base+count*2;
        for(let row=0;row<2;row++)for(let i=0;i<count;i++){
          const a=i*2*Math.PI/count+.32*row,r=row?.84:1;
          verts.push(r*Math.sin(a),row?.75:0,r*Math.cos(a));branches.push(limb);
          const k=base+i,next=base+(i+1)%count;
          if(!row)faces.push(k,next,k+count,next,next+count,k+count);
          else faces.push(k+count,next+count,tip);
        }
        verts.push(0,1,0);branches.push(limb);
      }
      leader(5,0);
      if(!touch&&world.region!=='yosemite')leader(4,1);
      // Broad terrain tiles extend well past the stand visibility
      // range. Batch their tips in smaller cells, preserving every root.
      // Both cameras can now reject whole groups outside their view.
      const cells=new Map(),cell=touch?1050:720;
      for(let i=0;i<roots.length;i+=4){
        const key=Math.floor(roots[i]/cell)+','+Math.floor(roots[i+2]/cell);
        let list=cells.get(key);if(!list){list=[];cells.set(key,list);}
        list.push(roots[i],roots[i+1],roots[i+2],roots[i+3]);
      }
      const pos=new T.Float32BufferAttribute(verts,3),secondary=new T.Float32BufferAttribute(branches,1);
      const index=new T.Uint16BufferAttribute(faces,1);
      for(const list of cells.values()){
        const geo=new T.InstancedBufferGeometry();
        geo.setAttribute('position',pos);geo.setAttribute('secondary',secondary);
        const attr=new T.InstancedBufferAttribute(new Float32Array(list),4);
        geo.setAttribute('standRoot',attr);geo.instanceCount=attr.count;geo.setIndex(index);
        geo.boundingSphere=new T.Box3().setFromBufferAttribute(attr).getBoundingSphere(new T.Sphere());
        // Account for the full inclined leader and the offset side lobe.
        geo.boundingSphere.radius+=64;
        const mesh=new T.Mesh(geo,tips);mesh.name='Surveyed stand crowns';tiles.push(mesh);group.add(mesh);
        if(world.region==='yosemite'){
          const eye=new T.Vector3(),all=attr.count,ball=geo.boundingSphere;
          mesh.onBeforeRender=(renderer,scene,camera)=>{
            const d=eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(ball.center);
            geo.instanceCount=d+ball.radius<firstTree||d-ball.radius>far?0:all;
          };
        }
      }
    }
    const elev=world.elevation||world.height, habitat=window.aerieCanopyProfile?.(world);
    const water=Number.isFinite(world.waterLevel)?world.waterLevel:-Infinity;
    const [l,t,r,b]=box;
    const step=touch?62:43;
    const nx=Math.ceil((r-l)/step),nz=Math.ceil((b-t)/step);
    // Cache the surface at shared tile corners. Open water, rock and clearings
    // leave real holes. Every side reuses the same edge vertices when banking.
    const points=new Map(),positions=[],heights=[],indices=[];
    const sea=world.region==='acadia'||world.region==='lofoten'||world.region==='alaska';
    let total=0;
    function node(i,j){
      const id=j*(nx+1)+i;
      if(points.has(id))return points.get(id);
      const x=l+(r-l)*i/nx,z=t+(b-t)*j/nz;
      const h=survey.heightAt(x,z),closure=survey.closureAt(x,z);
      if(h<5||closure<.37){points.set(id,null);return null;}
      const cover=habitat?.landAt(x,z)||0;
      if(cover&&cover!==1&&cover!==10){points.set(id,null);return null;}
      const y=elev(x,z);
      if(!Number.isFinite(y)||y<water+.9||(sea&&y < 1)||world.blockVegetationAt?.(x,z,y)){
        points.set(id,null);return null;
      }
      const p=[x,y,z,T.MathUtils.clamp(h,3,43)*T.MathUtils.smoothstep(closure,.27,.85)*.84];
      points.set(id,p);return p;
    }
    // Lower the perimeter of the coarse canopy at holes. The same grid
    // node on two different draw batches must receive exactly one height.
    function edgeHeight(i,j,p){
      if(p.length>4)return p[4];
      let openings=0;
      for(const [a,c] of [[i+1,j],[i-1,j],[i,j+1],[i,j-1],[i+1,j-1],[i-1,j+1]])
        if(a<0||c<0||a>nx||c>nz||!node(a,c))openings++;
      return p[4]=openings>=2?0:openings===1?.46*p[3]:p[3];
    }
    function flush(){
      if(!indices.length)return;
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setAttribute('crownHeight',new T.Float32BufferAttribute(heights,1));
      geo.setIndex(indices);geo.computeBoundingSphere();geo.boundingSphere.radius+=55;
      const mesh=new T.Mesh(geo,material);mesh.name='Surveyed woodland skyline';group.add(mesh);
      crownTile();
      total+=indices.length/3;positions.length=0;heights.length=0;indices.length=0;
    }
    for(let v=0;v<nz;v+=48)for(let u=0;u<nx;u+=48){
      const local=new Map();
      function index(i,j,p){
        const key=j*(nx+1)+i;
        if(!local.has(key)){local.set(key,heights.length);heights.push(edgeHeight(i,j,p));positions.push(p[0],p[1],p[2]);}
        return local.get(key);
      }
      for(let j=v;j<Math.min(v+48,nz);j++)for(let i=u;i<Math.min(u+48,nx);i++){
        const a=node(i,j),bb=node(i+1,j),c=node(i,j+1),d=node(i+1,j+1);
        if(a&&bb&&c)indices.push(index(i,j,a),index(i,j+1,c),index(i+1,j,bb));
        if(bb&&c&&d)indices.push(index(i+1,j,bb),index(i,j+1,c),index(i+1,j+1,d));
      }
      flush();
    }
    return {triangles:total,material,tips,
      update(camera){
        for(const m of tiles){
          const sphere=m.geometry.boundingSphere;
          m.visible=camera.position.distanceTo(sphere.center)<sphere.radius+far;
        }
      }};
  }

  window.aerieDistanceScenery={load,extend,addStands,slopeSource};
})();
