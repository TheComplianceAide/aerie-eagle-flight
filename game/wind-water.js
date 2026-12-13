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
    vec2 catspawSlope(vec2 p,float px,float front){
      vec2 down=windFrontDirection,across=vec2(-down.y,down.x);
      float x=dot(p,down),z=dot(p,across),t=windFrontClock;
      // The short crests run across the breeze. They have a different phase
      // speed from the moving air that raises them, and fade below pixel size.
      float warp=1.3*sin(z*.19+windFrontPhase)+.6*sin(z*.57+x*.09);
      float longWave=cos(x*4.7+z*.32+warp-t*2.77)*(1.-smoothstep(.16,.68,px));
      float shortWave=cos(x*13.4-z*1.31-warp-t*5.61)*(1.-smoothstep(.055,.23,px));
      // Narrow cat's paws blossom in wavelets along the leading edge.
      // Vary the group envelope without moving the larger wave pattern.
      float groups=.52+.48*sin(x*.34+z*.59-t*1.03+warp)*sin(z*.17-x*.116+t*.51);
      return front*(.73+.64*groups)*(down*(.115*longWave+.056*shortWave)+across*.031*shortWave);
    }`;
  // Wind lanes run the length of a basin. Use metres in the prevailing
  // wind frame so a bank or zoom never drags the surface along with it.
  // Reuse the existing filtered normal map at four scales. Its low mips
  // converge to neutral as the projected footprint grows towards the horizon.
  // Mountain lakes have short fetch. Keep broken, nearly isotropic
  // gusts rather than the long wind lanes visible on open coasts.
  const alpine=world.region==='swiss'||world.region==='alaska';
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
      float head=clamp(.18+1.47*(rise-view.y)+.31*crest,0.,1.);
      vec3 mirror=light*edge*(.47+.54*head);
      float wet=smoothstep(.06,.54,depth);
      vec3 gravel=color*mix(vec3(.94,.91,.89),vec3(.39,.68,.71),wet);
      float coverage=clamp(skyShare+.14*wet+.19*head*detail,.0,.89);
      vec3 water=mix(gravel,mirror,coverage);
      water+=vec3(.73,.64,.49)*sparkle*smoothstep(.02,.31,sun.y)*(.052+.14*sharp);
      // The short, upstream faces trap a line of bubbles along the lip.
      float lip=smoothstep(.36,.87,crest)*roughness*detail;
      // Follow the moving water parcels through a bend. Darker runs
      // between the standing riffles show the bed, then reflect the sky
      // where the face turns away. Retain foam already on the crest.
      // A choppy bed perturbs the flow at a shallower angle than
      // a breaking crest. Long bands should not extend across a bend.
      float side=clamp(.5+1.48*dot(n.xz,view.xz),0.,1.);
      float activeBand=1.-smoothstep(.19,1.21,px);
      float fold=smoothstep(.14,.86,.58*runs.x+.38*runs.y+.04*crest);
      float lee=smoothstep(.13,.78,fold+.43*(side-.5));
      vec3 through=gravel*mix(vec3(.91,.77,.48),vec3(.28,.61,.69),lee);
      vec3 flowSky=light*vec3(.65,.86,.98)*(.36+.68*fold);
      float glancing=pow(1.-clamp(view.y,.0,1.),2.);
      float sheen=clamp(.019+.44*glancing+.16*fold+.08*(1.-side),.0,.83);
      vec3 slip=mix(through,flowSky,sheen);
      float daylight=smoothstep(.02,.34,sun.y);
      float boil=smoothstep(.48,.87,fold+.32*(roughness-.58)+.16*(1.-side));
      slip+=vec3(.059,.092,.087)*boil*(.16+.84*daylight);
      slip+=vec3(.62,.55,.41)*daylight*sparkle*fold*detail;
      // Shelter the darker pocket downstream of the gravel lip.
      float pool=smoothstep(.17,.73,.75*runs.x+.25*runs.y);
      slip*=mix(vec3(.65,.76,.82),vec3(1.06,1.14,1.12),pool);
      water=mix(water,slip,activeBand*(.49+.24*wet));
      return mix(water,vec3(.43,.50,.48),.16*lip);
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
          surfaceRGB=mix(surfaceRGB,run,.84*flowMask);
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
        float front=windOnWater(p)*mix(.76,1.,fetch)*${world.region==='surry'?'.18':'1.'};
        vec3 lanes=basinWind(normalSampler,p,time);
        float openReach=lanes.z*(.28+.72*fetch)*smoothstep(.5,54.,bank)*min(1.,1.32*seaState);
        slope=slope*(mix(.50,1.,localExposure(p))+.73*front)*(.62+.65*lanes.z)
          +catspawSlope(p,footprint,front)+lanes.xy*(.24+.76*fetch)*seaState;
          vec3 capillaryWaves=wavelets(normalSampler,p,footprint,time);
          vec2 shoreUV=(p-bankOrigin)/bankSpan;
          float boulders=(1.-texture2D(localBank,shoreUV).a)*local.y;
          float edgeEnergy=(.24+.76*seaState)*(.37+.63*fetch);
          float runUp=1.-smoothstep(.55,4.+5.*coast,bank);
          float swash=sin(angle+2.1*capillaryWaves.x+1.3*boulders);
          float edgeDetail=(1.-smoothstep(.14,.98,footprint))*runUp;
          slope+=capillaryWaves.xy*(.32+.71*lanes.z+.65*front)*edgeEnergy;
          slope+=edgeDetail*away*(.034+.072*coast)*(swash+.6*boulders);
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
        .replace('float rough=.045+.045*fetch*seaState;', 'float rough=.045+.045*fetch*seaState+.033*front;')
        .replace('float line=sin(bank',`
          radiance*=1.-front*(.18+.13*smoothstep(1.,24.,bank));
          // Backwash follows the existing wave packet as it breaks on rock.
          float scatter=dot(n.xz,windFrontDirection)*.48+.5;
          float illumination=(.32+.68*daylight)*(.47+.53*visibleSun);
          vec3 thin=vec3(.035,.151,.135)*illumination;
          float wrack=clamp(.34+1.65*capillaryWaves.x-1.04*capillaryWaves.y,0.,1.);
          float nearBed=runUp*(1.-smoothstep(.35,1.45,footprint));
          radiance=mix(radiance,thin,nearBed*(.20+.36*wrack)*(.28+.72*cosV));
          radiance*=1.-.58*boulders*(.38+.62*wrack);
          float lace=smoothstep(.47,.93,swash+wrack*.42);
          float lineEdge=(.14+.86*group)*edgeDetail*edgeEnergy;
          float shoreLace=clamp(lineEdge*(.16+.74*coast)*(lace*(.18+.79*wrack)+
              boulders*wrack*(.42+.55*swash)),0.,.85);
          vec3 washLight=vec3(.52,.68,.71)*(.26+.74*illumination);
          radiance=mix(radiance,washLight,shoreLace);
          radiance+=vec3(.031,.054,.070)*edgeEnergy*lanes.z*
                    (.12+.88*capillaryWaves.z)*(.42+scatter)*(.3+.7*daylight);
          float line=sin(bank`);
    }else if(mesh.isWater){
      // The Swiss and Alaskan lakes have a separate refraction and reflection shader.
      shader=shader.replace('vec3 surfaceNormal=normalize',`
        float front=windOnWater(worldPosition.xz);
        slope=slope*(mix(.55,1.,localExposure(worldPosition.xz))+.70*front)*(.51+.76*lanes.z)
          +catspawSlope(worldPosition.xz,pixel,front)+lanes.xy*(1.-nearShore*.81);
          vec3 shortWaves=wavelets(normalSampler,worldPosition.xz,pixel,time);
          slope+=shortWaves.xy*(.33+.46*lanes.z+.48*front);
        vec3 surfaceNormal=normalize`)
        .replace('float wind=.72+.37*noise.r+.26*sin(surface.y*.0027+surface.x*.006);',
          'vec3 lanes=basinWind(normalSampler,worldPosition.xz,time);float wind=.37+.66*lanes.z+.19*noise.r;')
        .replace('swell+=train*','swell+=(1.-smoothstep(3.,16.,pixel))*train*')
        .replace('float rough=.057+.023*wind;', 'float rough=.057+.023*wind+.033*front;')
        .replace('vec3 outgoingLight=mix(scattered,reflectionSample,reflectance)',
          `// Glacial flour scatters turquoise light in the sunlit layer.
          // Mineral clouds move on a different scale to the wave slopes.
          // Warping this sample by a normal smears sky-coloured streaks
          // along the entire depth of the lake from the high launch.
          vec2 driftFlour=mat2(.8,.6,-.6,.8)*worldPosition.xz;
          float sediment=texture2D(normalSampler,driftFlour*.00019).g;
          vec3 scatterTint=${world.region==='swiss'?'vec3(.29,1.11,1.10)':'vec3(.74,1.04,1.06)'};
          scattered*=mix(scatterTint,vec3(1.),nearShore)*(.54+.80*sediment);
          scattered*=.83+.36*shortWaves.z;
          reflectance=brokenMirror(reflectance,theta,lanes.z,pixel);
          vec3 outgoingLight=(1.-.30*front)*mix(scattered,reflectionSample,reflectance)`);
    }else if(world.region==='canyon' && m.uniforms.bankRadiance && m.uniforms.photo){
      // Colorado River water shares survey tiles with the dry canyon walls.
      shader=shader.replace('vec3 refl=reflect(-eye,wn);',`
        float front=windOnWater(here);
        vec2 roughWater=catspawSlope(here,max(length(dFdx(here)),length(dFdy(here))),front);
        wn=normalize(vec3(wn.xz*(1.+.45*front)+roughWater,wn.y).xzy);
        vec3 refl=reflect(-eye,wn);`)
        // Rotating the full world position by a changing flow direction
        // stretched the Colorado into stripes on the outside of the bend.
        // Carry the texture with two overlapping local parcels instead.
        .replace('float currentStrip=channelNoise(vec2(dot(here,dir)*.018-clock*.011,dot(here,across)*.139));',`
          vec2 stretch=vec2(.029,.081);
          vec2 shearUV=vec2(reach*.31,.15*flowUv.y);
          float currentStrip=mix(channelNoise(p0*stretch+shearUV),channelNoise(p1*stretch+shearUV),weight);
          currentStrip=mix(currentStrip,.48,smoothstep(3.,9.,waterFootprint));`)
        .replace('color=mix(color,river,wet);',`
          // Light scattered back up through the measured Colorado channel
          // remains visible in the shadow of the walls.
          float plume=channelNoise(here*.038+vec2(reach,channel));
          float suspendedLoad=channel*smoothstep(.18,3.4,mix(bankMeters,surveyDepth,surveyWeight));
          river+=vec3(.006,.080,.088)*(.45+.55*openSky)*suspendedLoad*(.57+.72*plume)*(1.-fres);
          // A high bank reflects in the channel even when the water
          // itself is shaded. Keep the red gravel visible at both edges.
          float bankMirror=(.08+.34*pow(1.-clamp(eye.y,0.,1.),2.))*
                 (.61+.39*openSky)*(1.-.46*front);
          vec3 greenRun=mix(vec3(.023,.117,.120),vec3(.107,.232,.165),sunVisibility);
          vec3 depthView=mix(greenRun*(.76+.47*plume),reflected,bankMirror);
          river=mix(river,depthView,.52*suspendedLoad*(1.-fres));
          // The Colorado carries fine sediment along the fast inside seam.
          // Sample both moving parcels in world space. Shear stretches the
          // plume locally along the flow, even where the channel doubles back.
          vec2 leeDrift=dir*13.0;
          float farSilt=channelNoise(here*.006+vec2(1.2*surge,.61*drift));
          float ahead=mix(channelNoise((p0+leeDrift)*.050),channelNoise((p1+leeDrift)*.050),weight);
          float behind=mix(channelNoise((p0-leeDrift)*.050),channelNoise((p1-leeDrift)*.050),weight);
          float silk=.50*drift+.25*(ahead+behind);
          float brown=smoothstep(.32,.76,.50*farSilt+.50*silk+.12*sheltered);
          float protection=smoothstep(2.,15.,bankMeters)*smoothstep(65.,260.,dist);
          float deepChannel=mix(smoothstep(1.,39.,bankMeters),smoothstep(.8,5.7,surveyDepth),surveyWeight);
          vec3 emerald=mix(vec3(.13,.535,.395),vec3(.013,.328,.317),deepChannel);
          vec3 loadColor=mix(emerald,vec3(.46,.47,.249),.48*brown)*(.69+.31*sunVisibility+.39*openSky);
          vec3 wallReturn=reflected*vec3(1.11,.97,.81);
          float cliffShare=clamp(.14+.42*bankMirror+.54*fres+.18*(1.-sweep),.12,.81);
          vec3 eddyLight=mix(loadColor,wallReturn,cliffShare);
          // In the shade the upper layer still sees the blue sky.
          // Show its return between dark, deeper runs of water.
          // Filter along the flow in local metres, so the crest
          // stretches around a bend while its short axis stays crisp.
          vec2 stripe=dir*4.1;
          vec2 eddyUV=here*.119+vec2(.56*surge,.39*silk);
          float centre=channelNoise(eddyUV);
          float roll=channelNoise(eddyUV+stripe*.119)+channelNoise(eddyUV-stripe*.119);
          float train=.42*centre+.29*roll;
          train=mix(train,.5,smoothstep(1.4,6.2,waterFootprint));
          float turbulence=smoothstep(.26,.71,.27*drift+.25*silk+.48*train);
          eddyLight+=vec3(.017,.081,.092)*turbulence*(.36+.64*openSky);
          river=mix(river,eddyLight,.72*protection);
          river*=1.+.51*protection*(train-.5)*(1.-smoothstep(3.,15.,waterFootprint));
          float nearRun=(1.-smoothstep(38.,169.,dist))*smoothstep(.85,6.,bankMeters);
          // Advected samples avoid a jump in phase when the bend changes heading.
          float fleckRun=mix(channelNoise(p0*vec2(1.35,1.92)),channelNoise(p1*vec2(1.35,1.92)),weight);
          float ripple=clamp(.5+1.5*a.r+.92*b.g+.31*(fleckRun-.5),0.,1.);
          float lowSun=clamp(.35+.65*sunVisibility,0.,1.);
          float rippling=nearRun*(1.-smoothstep(.16,.81,waterFootprint));
          river=mix(river,loadColor*(.42+.33*silk),.35*rippling*(1.-fres));
          river*=1.+rippling*(.59*(ripple-.5)+.6*(silk-.5));
          river+=vec3(.104,.123,.115)*lowSun*smoothstep(.72,.97,ripple)*rippling;
          color=mix(color,river*(1.-.24*front),wet);`)
        .replace('color=mix(color,reachLight,highBend);',`
          // Sediment shears across a bend. The same two parcels supply
          // the colour and the small cross-current, including at a wrap.
          vec2 delta=dir*11.;
          float left=channelNoise((p0-delta)*.031)+channelNoise((p0+delta)*.031);
          float right=channelNoise((p1-delta)*.031)+channelNoise((p1+delta)*.031);
          float bar=smoothstep(.20,.79,.37*parcel+.19*surge+.22*mix(left,right,weight));
          float edge=smoothstep(.27,.80,.68*bar+.32*sweep);
          float grain=1.-smoothstep(3.,13.,waterFootprint);
          vec3 siltLight=mix(vec3(.018,.149,.154),vec3(.258,.433,.234),edge);
          vec3 runningGlint=wallBack*vec3(1.24,1.03,.82);
          vec3 thread=mix(siltLight*(.53+.47*openSky+.39*sunVisibility),runningGlint,.22+.43*softFresnel);
          thread*=.86+.24*bar+.42*(turnLight-.44)*grain;
          reachLight=mix(reachLight,thread,.85*runDepth*(1.-split.w));
          color=mix(color,reachLight,highBend);`);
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
          c=mix(c,runLightColor,.83*flowMask);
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
      // Let trains pass through one another in finite groups. Long, evenly
      // spaced crests otherwise turn the lake into a ruled surface when banked.
      shader=shader.replace('float bend=.48*sin(dot(p,vec2(.009,.015))-.07*t);',`
        vec2 station=p;
        p+=vec2(2.4*sin(station.y*.044+station.x*.012-t*.11)+1.4*sin(station.x*.022-station.y*.071+t*.09),
                2.1*sin(station.x*.052-station.y*.016+t*.13));
        float group=.5+.5*sin(station.y*.059-station.x*.027+t*.12)*sin(dot(station,vec2(.018,.035))-.08*t);
        energy*=.39+.54*group;
        float bend=1.03*sin(dot(p,vec2(.009,.015))-.07*t);`);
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
