// Gusts wrinkle short waves and break up the sky reflection as a front crosses the water.
window.addReadableWindWater=function(T,scene,world){
  const field=world.windField;
  if(!field)return;
  const flow=window.getCanopyWind(T,scene),clock={value:0};
  const uniforms={
    ...flow.uniforms, windFrontClock:clock, windFrontGain:{value:field.frontGain},
    windFrontOrigin:{value:new T.Vector2(field.origin.x,field.origin.z)},
    windFrontDirection:{value:new T.Vector2(field.direction.x,field.direction.z)},
    windFrontPhase:{value:field.phase},
    windFrontAdvection:{value:field.advection}
  };
  const optics=`
    uniform vec2 windFrontDirection,windFrontOrigin;
    uniform float windFrontClock,windFrontPhase,windFrontAdvection,windFrontGain;
    ${window.aerieGustGLSL}
    ${flow.flowGLSL}
    float windOnWater(vec2 p){
      float range=length(cameraPosition.xz-p),near=weatherWindow(p);
      vec2 pressure=localFront(p);
      float loading;
      if(near>.999)loading=pressure.x;
      else{
        float outer=windFrontGain*aerieGust(p-windFrontOrigin,windFrontClock,windFrontDirection,windFrontPhase,windFrontAdvection);
        loading=mix(min(1.,outer),pressure.x,near);
      }
      // Ripples steepen just behind the advancing air. The residual wake
      // persists after a gust releases the vegetation on the bank.
      float wake=mix(loading,pressure.y,near);
      return (1.-smoothstep(360.,1260.,range))*clamp(.80*loading+.20*wake+.42*(loading-wake),0.,1.);
    }
    float catsGrain(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      vec4 h=fract(vec4(dot(i,vec2(.1031,.1137)),dot(i+vec2(1.,0.),vec2(.1031,.1137)),
                        dot(i+vec2(0.,1.),vec2(.1031,.1137)),dot(i+1.,vec2(.1031,.1137))));
      h=fract(h*(h+33.33)*(h+19.19));
      return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
    }
    vec2 catspawSlope(vec2 p,float px,float front){
      if(front<.002||px>.68)return vec2(0.);
      vec2 down=windFrontDirection,across=vec2(-down.y,down.x);
      float x=dot(p,down),z=dot(p,across),t=windFrontClock;
      // The short crests run across the breeze. They have a different phase
      // speed from the moving air that raises them, and fade below pixel size.
      float warp=1.3*sin(z*.19+windFrontPhase)+.6*sin(z*.57+x*.09)
        +2.3*sin(z*.083+x*.047-t*.06)+1.2*sin(x*.31-z*.27+t*.11);
      // A cat's paw is a patch of short crooked crests, never a comb: bend each
      // within a length or two, cross two headings and break the rows off.
      vec2 crook=vec2(catsGrain(p*.83+vec2(t*.11,0.)),catsGrain(p*1.07+17.3-vec2(0.,t*.09)))-.5;
      float longWave=(cos(x*4.7+z*.32+warp+7.*crook.x-t*2.77)*.72
        +cos(x*3.3+z*4.1-warp*.6+9.*crook.y-t*3.0)*.62)*(1.-smoothstep(.16,.68,px));
      float shortWave=cos(x*13.4-z*5.1-warp+11.*crook.y-t*5.61)*(1.-smoothstep(.055,.23,px));
      // Narrow cat's paws blossom in wavelets along the leading edge.
      float groups=smoothstep(.18,.86,catsGrain(vec2(x*.71-t*.9,z*.47)+crook*1.4));
      return ${world.region==='acadia'?'front':'.5*front'}*(.73+.64*groups)*(down*(.115*longWave+.056*shortWave)+across*.031*shortWave);
    }`;
  // Wind lanes run the length of a basin. Use metres in the prevailing
  // wind frame so a bank or zoom never drags the surface along with it.
  // Reuse the existing filtered normal map at four scales. Its low mips
  // converge to neutral as the projected footprint grows towards the horizon.
  // Mountain lakes have short fetch. Keep broken, nearly isotropic
  // gusts rather than the long wind lanes visible on open coasts.
  const alpine=world.region==='swiss'||world.region==='alaska';
  // Open-water optics already carry these lakes' gusts as roughness. Tilting
  // metres-wide patches as well smears the clouds into brush strokes from height.
  const optical=world.region!=='acadia';
  const openWater=`
    // Short crossing wind seas with a world-space footprint.
    vec3 wavelets(sampler2D source,vec2 p,float px,float t){
      vec2 along=windFrontDirection,across=vec2(-along.y,along.x);
      vec2 q=vec2(dot(p,along),dot(p,across));
      vec2 a=texture2D(source,q*vec2(.013,.0065)-vec2(.011,.001)*t).rg-.498;
      vec2 b=texture2D(source,mat2(.86,.51,-.51,.86)*q*.042-vec2(.027,-.012)*t).rg-.498;
      float packet=smoothstep(-.09,.12,a.g+.40*b.r);
      vec2 facets=a*vec2(.64,.46)+b*vec2(.36,.28);
      return vec3((along*facets.x+across*facets.y)*(1.-smoothstep(.40,2.3,px)),packet);
    }
    vec3 basinWind(sampler2D normals,vec2 p,float t){
      vec2 along=normalize(windFrontDirection+vec2(.0001)),across=vec2(-along.y,along.x);
      vec2 q=vec2(dot(p,along)-t*1.3,dot(p,across));
      vec2 lee=texture2D(normals,q*${alpine?'vec2(.000149,.000127)':'vec2(.000055,.000131)'}).rg-.498;
      q+=lee*172.;
      vec2 runs=texture2D(normals,q*${alpine?'vec2(.00068,.00059)':'vec2(.000235,.000935)'}+vec2(.00023*t,0.)).gr-.498;
      vec2 facets=texture2D(normals,(q+runs*16.)*vec2(.0039,.0021)-vec2(.0021,.00041)*t).rg-.498;
      // Narrower rippled bands mix into the long wind lanes. Sample the
      // same map transversely to break up streaks in a banking view.
      vec2 chop=texture2D(normals,q*${alpine?'vec2(.0053,.0038)':'vec2(.00094,.0068)'}+vec2(-.0007,.00013)*t).rg-.498;
      float exposure=smoothstep(-.14,.17,lee.x+.85*runs.x+.32*facets.y+.96*chop.y);
      ${alpine?'exposure=mix(.47,exposure,.54);':''}
      facets+=chop.yx*.43;
      return vec3((along*facets.x+across*facets.y*.66)*(.09+.46*exposure),exposure);
    }
    // Weight sky and land independently. Fine ripples scatter the bright
    // arc of sky across exposed water while quiet pools hold a clear mirror.
    float brokenMirror(float fresnel,float cosine,float patchiness,float px){
      float grazing=1.-smoothstep(.045,.56,cosine);
      float cone=smoothstep(.24,7.,px);
      // At a low skim the horizon still reflects the distant shore.
      // Otherwise a saturated strip of deep water cuts through that mirror.
      float transmission=(.12+.56*cone)*patchiness*grazing*smoothstep(.007,.082,cosine);
      return clamp(fresnel*(1.-transmission)+(.027+.082*cone)*patchiness*(1.-grazing),.0,1.);
    }
  `;
  // Reuse the bank texture's unused alpha channel. The actual rocks can
  // shadow the water and break up the foam without another sampler.
  function rockContacts(u){
    const bank=u.localBank?.value;
    if(!bank?.image?.data||bank.image.width!==bank.image.height)return;
    const {data,width:n}=bank.image,scale=n/u.bankSpan.value;
    let x=Infinity,z=Infinity,last=-1;
    return ()=>{
      const origin=u.bankOrigin.value,terrain=world.flightTerrain;
      if(!terrain||origin.x===1e7)return;
      if(x===origin.x&&z===origin.y&&last===terrain.stats.revision)return;
      x=origin.x;z=origin.y;last=terrain.stats.revision;
      for(let i=3;i<data.length;i+=4)data[i]=255;
      for(const r of terrain.stones){
        if(!r.bank)continue;
        const u=(r.x-x)*scale-.5,v=(r.z-z)*scale-.5;
        const width=.48*(r.width+r.depth)*scale+.68;
        const j0=Math.max(0,Math.ceil(v-width)),j1=Math.min(n-1,Math.floor(v+width));
        const i0=Math.max(0,Math.ceil(u-width)),i1=Math.min(n-1,Math.floor(u+width));
        for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
          const k=4*(j*n+i)+3,d2=((j-v)**2+(i-u)**2)/(width*width);
          data[k]=Math.min(data[k],Math.round(255*d2));
        }
      }
      bank.needsUpdate=true;
    };
  }
  // The Merced and the Firehole change elevation along their
  // courses. Both already trace a local bank and the moving sky.
  const runLight=`
    vec3 riverReturn(vec3 color,vec3 light,vec3 n,vec3 view,vec3 sun,
                     float crest,float roughness,float px,float depth,vec2 runs){
      // Integrate the sun over a cone of unresolved facets. Keep
      // individual highlights only on waves that span several pixels.
      float detail=1.-smoothstep(.045,.29,px);
      float cosine=clamp(dot(view,n),.0,1.);
      float rise=clamp(2.*cosine*n.y-view.y,-1.,1.);
      float sharp=detail*(1.-.61*roughness);
      float angular=1.-clamp(mix(view.y,cosine,.36+.64*sharp),.0,1.);
      float skyShare=.024+.976*pow(angular,5.);
      float opening=smoothstep(-.10,.20,rise);
      vec3 edge=mix(vec3(.36,.46,.40),vec3(.75,.88,.97),opening);
      vec3 halfVector=normalize(view+sun);
      float spread=mix(.22,.052,sharp);
      float a=clamp(dot(n,halfVector),0.,1.);
      float sparkle=exp((a-1.)/(spread*spread));
      // Each channel already supplies the light that has travelled
      // through water, plus the unobstructed reflection at this bend.
      // Keep the riverbed visible on the forward face of a wave. Only
      // the rim facing away from us returns a long sliver of bright sky.
      float daylight=smoothstep(.02,.34,sun.y);
      float fold=smoothstep(.14,.86,.58*runs.x+.38*runs.y+.04*crest);
      float pool=smoothstep(.17,.73,.75*runs.x+.25*runs.y);
      float wet=smoothstep(.06,.54,depth);
      float cut=1.-smoothstep(.08,.6,px);
      float pocket=smoothstep(.21,.81,.6*runs.x+.28*runs.y+.12*roughness);
      float roll=clamp((cosine-view.y)*3.6+.41*(crest-.5),-.56,.56)*cut;
      float glint=smoothstep(.20,.54,-roll+.37*(fold-.5))*pocket;
      float shear=clamp(.52-roll*(.39+.73*pocket)+.58*(fold-.5),.0,1.);
      vec3 deep=mix(vec3(.002,.012,.011),vec3(.004,.063,.049),pool);
      vec3 through=mix(color*vec3(.56,.68,.61),deep,wet*(.43+.38*pool));
      vec3 mirror=light*edge*vec3(.65,.81,.87);
      float returned=clamp(skyShare+.019+.029*shear+.11*glint,.0,.97);
      vec3 water=mix(through,mirror,returned);
      water*=.72+.51*shear;
      water+=vec3(.73,.64,.49)*sparkle*daylight*(.052+.14*sharp);
      // Bubbles survive only while the crest is resolved and breaking.
      float lip=smoothstep(.50,.91,crest)*roughness*detail;
      return mix(water,vec3(.43,.50,.48),.24*lip);
    }`;
  const wetEdges=[];
  const seen=new Set();
  scene.traverse(mesh=>{
    const m=mesh.material;
    if(!m?.fragmentShader || seen.has(m))return;
    seen.add(m);
    let shader=m.fragmentShader;
    if(mesh.userData.fireholeSurface){
      shader=runLight+shader.replace('float air=1.-exp(-d*.000069);',`
        if(stream>.5){
          float span=max(foot.x,foot.y);
          float through=smoothstep(.11,.88,1.-shallow);
          float flowMask=(1.-smoothstep(.67,.94,edge))*(1.-smoothstep(68.,210.,d));
          // The bed stays fixed. Drift through the pockets behind it.
          vec2 parcel=q+vec2(bend-.5,noise(coord*vec2(.17,.31))-.5)*1.28;
          float pocket=noise(parcel*vec2(.21,.43));
          float spray=noise(mat2(.72,.69,-.69,.72)*parcel*vec2(.93,1.33)+pocket);
          vec3 run=riverReturn(surfaceRGB,sky,surface,view,sun,fold.z,
                               clamp(.23+.62*peak+.4*lace,0.,1.),span,through,vec2(pocket,spray));
          surfaceRGB=mix(surfaceRGB,run,.93*flowMask);
        }
        float air=1.-exp(-d*.000069);`).replace('vec3 surface=normalize',`
        float riverWind=windOnWater(p);
        // Let a deeper blue core show through the hot springs. The clear
        // rim picks up submerged bands of mineral deposits, broken by steam.
        float band=noise(p*.28+vec2(bend,.18*time));
        float clarity=smoothstep(.20,.95,edge+.09*(band-.5));
        curl*=.40+.60*stream+.32*peak;
        if(stream>.5){
          float pixel=max(length(dFdx(p)),length(dFdy(p)));
          curl+=catspawSlope(p,pixel,riverWind)*mix(.44,.19,shallow);
        }
        vec3 surface=normalize`)
        .replace('vec3 surfaceRGB=mix(base,sky,',`
          if(kind>.5&&kind<4.5){
            base*=mix(vec3(.24,.47,.86),vec3(.88,1.13,.89),clarity);
            base+=vec3(.31,.175,.061)*smoothstep(.81,.99,edge+.085*band)*(.57+.56*gravel);
          }
          if(stream>.5){
            // Keep the spring pigments separate from the flowing Firehole.
            base*=vec3(.55,.85,.82)*(.79+.49*band);
            float runDepth=smoothstep(.07,.91,1.-shallow);
            float blueCone=.12+.20*riverWind;
            vec3 deepRun=mix(vec3(.014,.064,.058),sky,blueCone);
            base=mix(base,deepRun,.58*runDepth*(1.-fresnel));
            glare*=.89+.64*runDepth*riverWind;
            // Pale tongues of turbulence run through the dark centre of
            // the Firehole. Advect them along the channel station, not XZ.
            vec2 thread=vec2(coord.x-time*(.56+.73*runDepth),coord.y);
            float twist=noise(thread*vec2(.09,.17));
            float braid=noise(vec2(thread.x*.18,thread.y*.73+twist*3.2));
            float core=smoothstep(.1,.87,runDepth);
            float riffle=smoothstep(.49,.85,braid)*smoothstep(.31,.78,twist);
            vec3 current=mix(vec3(.012,.067,.064),vec3(.068,.186,.141),twist);
            float glancing=pow(1.-clamp(view.y,0.,1.),2.);
            base=mix(base,mix(current,sky,.15+.54*glancing),.64*core);
            float reach=1.-smoothstep(.4,2.4,max(foot.x,foot.y));
            base+=vec3(.17,.206,.186)*riffle*core*reach;
            float small=1.-smoothstep(.06,.39,max(foot.x,foot.y));
            float vein=noise(thread*vec2(1.76,4.3)+twist*2.7);
            float laceFlow=noise(q*vec2(4.3,9.7)+windFrontPhase*.15);
            float swash=smoothstep(.55,.87,vein)*smoothstep(.38,.81,braid)*smoothstep(.37,.80,laceFlow);
            base=mix(base,current,.41*core*small);
            base+=vec3(.18,.24,.21)*swash*small*core;
            base*=1.+small*(.58*(vein-.5)+.42*(laceFlow-.5));
          }else if(kind>.5&&kind<4.5){
            // Through clear water the silica edge is more visible from
            // overhead. A broken rim catches skylight at oblique angles.
            float lipBand=smoothstep(.57,.82,edge)*(1.-smoothstep(.86,.99,edge));
            float crust=.43+.57*noise(p*.37+.26*bend);
            base=mix(base,base*vec3(.72,1.07,1.18),.85*(1.-shallow));
            base+=lipBand*crust*vec3(.042,.103,.078)*(.35+.65*visibility);
            glare*=.51+.49*crust;
          }
          vec3 surfaceRGB=mix(base,sky,`);
    }else if(mesh.isWater && m.uniforms.shoreField){
      const stamp=rockContacts(m.uniforms);if(stamp)wetEdges.push(stamp);
      // Atlas lakes, fjords, and open coasts. Keep nearby submerged gravel visible.
      shader=shader.replace('vec3 n=normalize(vec3(slope.x,1.,slope.y));',`
        // Swash, lace and backwash belong to surf coasts, not to sheltered lakes.
        float waSurfCoast=${optical?'smoothstep(.1,.36,coast)':'1.'};
        float front=windOnWater(p)*mix(.76,1.,fetch)*${world.region==='surry'?'.18':'1.'};
        vec3 lanes=basinWind(normalSampler,p,time);
        float openReach=lanes.z*(.28+.72*fetch)*smoothstep(.5,54.,bank)*min(1.,1.32*seaState);
        slope=slope*(mix(.50,1.,localExposure(p))+.73*front)*(.62+.65*lanes.z)
          +catspawSlope(p,footprint,front)+lanes.xy*(.24+.76*fetch)*seaState${optical?'*.10*(1.-smoothstep(.3,1.6,footprint))':''};
          vec3 capillaryWaves=wavelets(normalSampler,p,footprint,time);
          vec2 shoreUV=(p-bankOrigin)/bankSpan;
          float boulders=(1.-texture2D(localBank,shoreUV).a)*local.y;
          float edgeEnergy=(.24+.76*seaState)*(.37+.63*fetch);
          float runUp=1.-smoothstep(.55,4.+5.*coast,bank);
          float swash=sin(angle+2.1*capillaryWaves.x+1.3*boulders);
          float edgeDetail=(1.-smoothstep(.14,.98,footprint))*runUp;
          slope+=capillaryWaves.xy*(.32+.71*lanes.z+.65*front)*edgeEnergy${optical?'*.35':''};
          slope+=edgeDetail*away*(.034+.072*coast)*(swash+.6*boulders)*waSurfCoast;
        vec3 n=normalize(vec3(slope.x,1.,slope.y));`)
        .replace('wind=.53+.22*sin(q.x*.0037-q.y*.009+t*.035)+.15*sin(q.y*.030+q.x*.0013+t*.071);',
          'wind=.52+clamp((texture2D(normalSampler,p*.00017).r-.498)*2.4,-.31,.32);')
        .replace('vec3 body=mix(deep,shoal,shallow);',`
          // Suspended fines near shelves become visible well before the
          // individual stones resolve. Keep dark-water lakes and moonlight.
          float shelf=exp(-waterDepth*(.079+.12*lanes.z));
          vec3 bedScatter=${world.region==='crater'?'vec3(.025,.193,.236)':world.region==='acadia'?'vec3(.016,.036,.057)':world.region==='lofoten'?'vec3(.034,.103,.123)':'vec3(.077,.134,.088)'};
          deep=mix(deep*vec3(.66,.76,.92),bedScatter*(.43+.67*daylight),shelf*.86);
          vec3 body=mix(deep,shoal,shallow);`)
        .replace('float waterSky=clamp(fresnel+.027*chop*(1.-cosV),0.,1.);',`
          float waterSky=brokenMirror(fresnel,cosV,openReach,footprint);
          // The exposed side of each lane has a wider sun path.
          float glitter=exp(-dot(h.xz-n.xz,h.xz-n.xz)/(.003+.016*openReach));
          sunlight*=.66+(.67+1.7*glitter)*openReach;
          // Even in deep water, broad fields of capillary waves return a
          // slightly brighter blue cone of sky outside the sun path.
          body+=skyVeil*openReach*vec3(.038,.063,.095)*(1.-shallow)*(.40+.60*daylight);`)
        .replace(/float rough=(?:\.045\+\.045\*fetch\*seaState|\.034\+1\.35\*facetSpread)/, '$&+.033*front')
        .replace('float line=sin(bank',`
          radiance*=1.-front*(.18+.13*smoothstep(1.,24.,bank));
          // Backwash follows the existing wave packet as it breaks on rock.
          float scatter=dot(n.xz,windFrontDirection)*.48+.5;
          float illumination=(.32+.68*daylight)*(.47+.53*visibleSun);
          vec3 thin=vec3(.035,.151,.135)*illumination;
          float wrack=clamp(.34+1.65*capillaryWaves.x-1.04*capillaryWaves.y,0.,1.);
          float nearBed=runUp*(1.-smoothstep(.35,1.45,footprint));
          radiance=mix(radiance,thin,nearBed*(.20+.36*wrack)*(.28+.72*cosV)*waSurfCoast);
          radiance*=1.-.58*boulders*(.38+.62*wrack);
          float lace=smoothstep(.47,.93,swash+wrack*.42);
          float lineEdge=(.14+.86*group)*edgeDetail*edgeEnergy;
          float shoreLace=clamp(lineEdge*(.16+.74*coast)*(lace*(.18+.79*wrack)+
              boulders*wrack*(.42+.55*swash)),0.,.85)*waSurfCoast;
          vec3 washLight=vec3(.52,.68,.71)*(.26+.74*illumination);
          radiance=mix(radiance,washLight,shoreLace);
          radiance+=vec3(.031,.054,.070)*edgeEnergy*lanes.z*
                    (.12+.88*capillaryWaves.z)*(.42+scatter)*(.3+.7*daylight)*waSurfCoast;
          float line=sin(bank`);
    }else if(mesh.isWater){
      // The Swiss and Alaskan lakes have a separate refraction and reflection shader.
      shader=shader.replace('vec3 surfaceNormal=normalize',`
        float front=windOnWater(worldPosition.xz);
        slope=slope*(mix(.55,1.,localExposure(worldPosition.xz))+.70*front)*(.51+.76*lanes.z)
          +catspawSlope(worldPosition.xz,pixel,front)+lanes.xy*(1.-nearShore*.81)*.10*(1.-smoothstep(.3,1.6,pixel));
          vec3 shortWaves=wavelets(normalSampler,worldPosition.xz,pixel,time);
          slope+=shortWaves.xy*(.33+.46*lanes.z+.48*front)*.35;
        vec3 surfaceNormal=normalize`)
        .replace('float wind=.72+.37*noise.r+.26*sin(surface.y*.0027+surface.x*.006);',
          'vec3 lanes=basinWind(normalSampler,worldPosition.xz,time);float wind=.37+.66*lanes.z+.19*noise.r;')
        .replace('swell+=train*','swell+=(1.-smoothstep(3.,16.,pixel))*train*')
        .replace(/float rough=(?:\.057\+\.023\*wind|\.050\+\.018\*wind\+1\.1\*sqrt\(waveVariance\))/, '$&+.033*front')
        .replace('vec3 outgoingLight=mix(scattered,reflectionSample,reflectance)',
          `// The flour colour itself is set with the open-water optics.
          reflectance=brokenMirror(reflectance,theta,lanes.z,pixel);
          vec3 outgoingLight=(1.-.30*front)*mix(scattered,reflectionSample,reflectance)`);
    }else if(world.region==='canyon' && m.uniforms.bankRadiance && m.uniforms.photo){
      // Colorado River water shares survey tiles with the dry canyon walls.
      // The river draws its own silt, current and bank light. Gusts only
      // roughen it and darken it. A lost anchor must not pass unnoticed.
      const graft=(anchor,text)=>{
        if(!shader.includes(anchor))console.error('Canyon river wind has no anchor: '+anchor);
        shader=shader.replace(anchor,text);
      };
      graft('vec3 refl=reflect(-eye,wn);',`
        float front=windOnWater(here);
        vec2 roughWater=catspawSlope(here,max(length(dFdx(here)),length(dFdy(here))),front);
        wn=normalize(vec3(wn.xz*(1.+.45*front)+roughWater,wn.y).xzy);
        vec3 refl=reflect(-eye,wn);`);
      graft('color=mix(color,river,clamp(wet,0.,1.));',
        'color=mix(color,river*(1.-.18*front),clamp(wet,0.,1.));');
    }else if(mesh.name==='Ashuelot River below Surry Dam'){
      shader=shader.replace('vec3 N=normalize(vec3(slope.x,1.,slope.y));',`
        float front=windOnWater(wp.xz);
        slope+=catspawSlope(wp.xz,max(length(dFdx(wp.xz)),length(dFdy(wp.xz))),front*channelSpeed*.61);
        vec3 N=normalize(vec3(slope.x,1.,slope.y));`)
        .replace('vec3 through=mix(vec3(.038,.082,.054),substrate,trans);',`
          vec3 deepRun=mix(vec3(.029,.055,.039),vec3(.041,.104,.092),outlet);
          vec3 through=mix(deepRun,substrate,trans);
          through+=vec3(.047,.068,.054)*channelSpeed*packet*detail*outlet;`);
    }else if(mesh.name==='Mapped stream channels'){
      shader=runLight+shader.replace('c*=1.-.16*(1.-smoothstep(.0,.38,fromBank-wetLine));',`
        if(station>=0.){
          float flowMask=smoothstep(.45,1.8,margin)*(1.-smoothstep(75.,222.,length(wp-cameraPosition)));
          // Blend both travelling parcels before applying colour so
          // the field stays continuous at the wrap of either one.
          vec2 drift=vec2(bar-.5,coarse-.5)*1.37;
          mat2 skew=mat2(.86,.51,-.51,.86);
          vec2 a0=skew*(parcel+drift),a1=skew*(parcel2+drift);
          vec2 scale=vec2(.22,.48);
          float pocket=mix(streamNoise(a0*scale),streamNoise(a1*scale),blend);
          vec2 ripple=vec2(.72,1.28);
          float spray=mix(streamNoise(a0*ripple+pocket),streamNoise(a1*ripple+pocket),blend);
          vec3 runLightColor=riverReturn(c,skyLight,n,v,sun,fold.z,
                                         clamp(.24+.71*riffle+.38*foam,0.,1.),px,depth,vec2(pocket,spray));
          c=mix(c,runLightColor,.93*flowMask);
        }
        c*=1.-.16*(1.-smoothstep(.0,.38,fromBank-wetLine));`).replace('vec3 n=normalize(vec3(-slope.x',`
        float front=windOnWater(wp.xz);
        slope+=catspawSlope(wp.xz,px,.65*front);
        vec3 n=normalize(vec3(-slope.x`)
        .replace('float cosine=max(0.,dot(v,n));',`
          // Cool, clear pools alternate with aerated runs in the Merced.
          body=mix(body,body*vec3(.43,.89,.94)+vec3(.003,.016,.025),
                   mainFlow*smoothstep(.13,.96,depth));
          // Slow bends reflect the valley. Keep the transmitted stones
          // and the brighter tint of the shallows on either side.
          float basinPool=mainFlow*pool*smoothstep(.09,.85,depth);
          // Pockets between riffles hold the reflected cliff. Carry
          // aerated foam into a narrower tongue in the faster centre.
          float shoalEdge=smoothstep(.30,.84,coarse)*mainFlow;
          float turbulence=smoothstep(.26,.83,riffle+.42*shoalEdge);
          float froth=smoothstep(.48,.84,streak+.19*(wrinkle-.5));
          float broken=turbulence*froth*(1.-smoothstep(.24,1.8,px));
          float angle=1.-clamp(v.y,.0,1.);
          vec3 poolTint=mix(vec3(.021,.133,.109),vec3(.011,.063,.052),pool);
          body=mix(body,poolTint,.52*basinPool);
          body=mix(body,skyLight,(.29+.45*angle)*basinPool*(1.-.58*front));
          body=mix(body,vec3(.52,.63,.62),.46*broken);
          float cosine=max(0.,dot(v,n));`)
        .replace('vec4(mix(c,vec3(.65,.70,.65)', 'vec4(mix(c*(1.-.21*front),vec3(.65,.70,.65)');
    }else return;
    if(mesh.isWater){
      shader=openWater+shader;
    }
    m.fragmentShader=optics+'\n'+shader;
    Object.assign(m.uniforms,uniforms);
    m.needsUpdate=true;
  });
  // Each lake advances its wave clock at a regional rate. Air and its moving
  // surface footprint both use the absolute flight clock, including while perched.
  const update=world.update.bind(world);
  world.update=(dt,t,player)=>{clock.value=t;flow.update(field,player,t);world.waterfalls?.update(field,t,player);update(dt,t,player);for(const stamp of wetEdges)stamp();};
};
