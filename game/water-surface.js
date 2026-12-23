// Finite wind waves in metres. Each component loses contrast when its wavelength
// drops below the pixel footprint. Keep low-angle reflections stable during flight.
(() => {
  const waves=`
    #define WATER_TRAINS ${window.matchMedia('(pointer: coarse)').matches?7:10}
    vec3 gravityWave(vec2 p,vec2 dir,float len,float amp,float t,float px,float phase){
      float k=6.2831853/len;
      float a=amp*(1.-smoothstep(.18,.52,px/len));
      float u=k*dot(p,dir)-sqrt(9.81*k)*t+phase;
      return vec3(a*sin(u),dir*a*k*cos(u));
    }
    float waterHash(vec2 p){
      vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float waterField(vec2 p){
      vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);
      return mix(mix(waterHash(i),waterHash(i+vec2(1,0)),f.x),
                 mix(waterHash(i+vec2(0,1)),waterHash(i+vec2(1,1)),f.x),f.y);
    }
    // A wind sea is many short-crested trains crossing at different angles, not
    // a few ruled fronts. Ten components share one steepness; shorter waves
    // spread further from the wind. No two wavelengths or bearings repeat, and
    // each train is bent and gathered into groups by a slow drifting field.
    // xyz is height and slope. waveVariance keeps the slope variance that is
    // too small for this pixel, which the reflection sees as roughness.
    float waveVariance=0.;
    vec3 waterWaves(vec2 p,float t,float px,float energy){
      vec2 drift=p-vec2(.88,.475)*t*.55;
      float broad=waterField(drift*.021),patchy=waterField(drift.yx*.057+11.3);
      vec2 bent=p+vec2(broad,patchy)*9.5+vec2(waterField(p*.13+5.1),waterField(p.yx*.13+23.7))*2.1;
      // Lulls and cat's-paws: gusts roughen one patch and leave the next glassy.
      float gust=waterField(p*.0061-vec2(.88,.475)*t*.021)*.62+broad*.38;
      float state=energy*mix(.36,1.36,smoothstep(.24,.76,gust));
      vec3 total=vec3(0.);waveVariance=0.;
      float len=15.7,turn=.13,ratio;
      for(int i=0;i<WATER_TRAINS;i++){
        float n=float(i);
        ratio=n/9.;
        // Alternate either side of the wind by a growing, irregular angle.
        float side=(mod(n,2.)<.5?1.:-1.)*(.52+1.42*ratio)*(.70+.30*sin(n*4.7+.6))+turn;
        vec2 dir=vec2(cos(side+.495),sin(side+.495));
        float k=6.2831853/len,steep=.048+.022*ratio;
        // The same field gathers a train into groups and breaks its crests, so
        // none runs on as a ruled line when the bird crosses the wind.
        float gather=waterField(p*(.80/len)+vec2(n*7.3,-n*3.1)-dir*t*.05);
        float group=.30+1.40*gather;
        float seen=1.-smoothstep(.16,.50,px/len);
        // A short fetch never raises long swell; calm, sheltered water lost its
        // ruled rows of five to fifteen metres with it.
        float slope=steep*group*state*mix(1.,smoothstep(.25,1.05,energy),smoothstep(2.5,8.,len));
        waveVariance+=.5*slope*slope*(1.-seen*seen);
        float u=k*dot(bent,dir)-sqrt(9.81*k)*t+n*2.39+4.2*gather;
        // Crests are narrower than troughs.
        float s=sin(u),c=cos(u);
        total+=seen*slope*vec3((s-.5*slope*c*c)/k,dir*c*(1.+.32*s));
        len*=.683;
      }
      return total;
        }`;

  // The low sun has different cloud cover and the water has a different
  // wind fetch at each shore. Colors describe scattered light in deep water
  // and the solar disc; the mirror pass supplies the clouds, trees and cliffs.
  const lowSunWater={
    lofoten:{body:0x393844,sun:0xf7b983,state:1.06,wave:1.19,skyExposure:1.14,glint:.67}
  };

  function lowSunReflection(mat,shader,light){
    mat.uniforms.waterColor.value.setHex(light.body);
    mat.uniforms.sunColor.value.setHex(light.sun);
    mat.uniforms.seaState.value=light.state;
    return shader
      // The open-water optics may already have damped this term; keep their divisor.
      .replace(/float fresnel=\.0204\+\.9796\*pow\(1\.-cosV,5\.\)(\/\(1\.\+15\.\*pow\(facetSpread,1\.35\)\))?;/,(line,damp)=>`
        // Unpolarized Fresnel reflectance for air over fresh or salt water.
        float cosT=sqrt(1.-.5625*(1.-cosV*cosV));
        float rs=(cosV-1.333*cosT)/(cosV+1.333*cosT);
        float rp=(1.333*cosV-cosT)/(1.333*cosV+cosT);
        float fresnel=.5*(rs*rs+rp*rp);
        ${damp?'fresnel=.0204+(fresnel-.0204)'+damp+';':''}
      `)
      .replace('vec3 sunlight=vec3(1.,.77,.47)*spec', 'vec3 sunlight=sunColor*'+light.glint.toFixed(2)+'*spec')
      .replace('vec3 skyVeil=vec3(.41,.53,.64);',`
        // Restore the brighter incident sky compressed into the photographic
        // panorama. Keep the weaker return from wooded points and cliff faces.
        float brightness=dot(reflectLight,vec3(.2126,.7152,.0722));
        reflectLight*=1.+${light.skyExposure.toFixed(2)}*smoothstep(.035,.66,brightness);
        vec3 skyVeil=texture2D(mirrorSampler,clamp(mirrorUV,.002,.998),roughLod+2.4).rgb;
      `);
  }

  const contactEnabled=true;
  // One signed rolling crest/trough profile used by all the local contacts.
  // Inputs are metres from the front, age in seconds, and bounded lifetime.
  const contactProfile=`
    vec2 waterContactBand(float offset,float width,float age,float lifetime,float pixel){
      float spread=width+.13*age;
      float q=offset/max(.025,spread);
      float life=smoothstep(0.,.10,age)*(1.-smoothstep(lifetime*.42,lifetime,age));
      float resolved=1.-smoothstep(spread*.8,spread*3.2,pixel);
      float envelope=exp(-q*q*.68)*life*resolved;
      return vec2((1.-1.7*q*q)*envelope,exp(-max(0.,q+.34)*max(0.,q+.34)*2.)*envelope);
    }`;
  const floatingDuckContact=region=>region==='winnipesaukee'||region==='moosehead';
  window.aerieWaterContacts={enabled:contactEnabled,profile:contactProfile,floatingDuckContact};

  function duckContacts(T,world,material){
    const capacity=16,lifetime=1.65,events=[];
    const data=Array.from({length:capacity},()=>new T.Vector4());
    const drift=Array.from({length:capacity},()=>new T.Vector4());
    const bounds=new T.Vector4(),count={value:0};
    Object.assign(material.uniforms,{duckContactBounds:{value:bounds},duckContactCount:count,
      duckContactData:{value:data},duckContactDrift:{value:drift}});
    world.waterContacts={
      emit(x,z,heading,speed,length,t){
        if(events.length>=48)events.shift();
        events.push({x,z,c:Math.cos(heading),s:Math.sin(heading),speed,length,t});
      },
      update(t,player){
        while(events.length&&(t<events[0].t||t-events[0].t>=lifetime))events.shift();
        let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity,i=0;
        for(let j=events.length-1;j>=0&&i<capacity;j--){
          const e=events[j],age=t-e.t;
          if(Math.abs(e.x-player.x)>78||Math.abs(e.z-player.z)>78)continue;
          data[i].set(e.x,e.z,age,Math.min(1.15,.25+e.speed*1.4));
          drift[i].set(e.c,e.s,e.length,e.speed);
          minX=Math.min(minX,e.x-3);minZ=Math.min(minZ,e.z-3);
          maxX=Math.max(maxX,e.x+3);maxZ=Math.max(maxZ,e.z+3);
          i++;
        }
        count.value=i;bounds.set(minX,minZ,maxX,maxZ);
      }
    };
    const atlas=window.aerieWaterOpacity?.bind(T,['wildlife_paddle']);
    if(atlas)Object.assign(material.uniforms,atlas.uniforms);
    return `${atlas?.shader||''}
      uniform vec4 duckContactBounds,duckContactData[16],duckContactDrift[16];
      uniform int duckContactCount;
      vec3 duckWaterContact(vec2 p,float footprint,out vec2 waDuck){
        waDuck=vec2(0.);
        vec3 result=vec3(0.);
        if(duckContactCount==0||footprint>.42||any(lessThan(p,duckContactBounds.xy))
          ||any(greaterThan(p,duckContactBounds.zw)))return result;
        for(int i=0;i<16;i++){
          if(i>=duckContactCount)break;
          vec4 event=duckContactData[i],shape=duckContactDrift[i];
          vec2 delta=p-event.xy;
          if(dot(delta,delta)>7.)continue;
          vec2 forward=shape.xy,side=vec2(-forward.y,forward.x);
          float x=dot(delta,forward)-.09*event.z,xside=dot(delta,side);
          float extent=shape.z*.75+event.z*.41;
          float bowRadius=shape.z*.36+event.z*.56;
          // A moving bow starts compact and its shoulders peel outward.
          float r=length(vec2(x*.84,xside*1.36));
          vec2 direction=normalize(forward*(x*.71)+side*(xside*1.85)+vec2(.00001));
          float open=smoothstep(-.24,.31,x/max(.06,r));
          float curls=(.60+.40*sin(xside*12.+x*7.-event.z*1.7))
            *(1.-smoothstep(extent*.65,extent,abs(xside)));
          vec2 ripple=waterContactBand(r-bowRadius,.047,event.z,${lifetime},footprint)*open;
          float wake=abs(xside)-(.14+.26*max(0.,-x)+event.z*.43);
          vec2 paddle=waterContactBand(wake,.043,event.z,${lifetime},footprint)
            *curls*smoothstep(.10,.46,-x)*(1.-smoothstep(.72,1.64,-x));
          ${atlas?`
          float seed=waHash(floor(event.xy*1.7));
          float elongation=1.54+.487*event.z;
          vec2 breakup=waCell(vec2(.5+x/elongation,.50+xside/(1.16+event.z*.69)),
            ${atlas.choices.wildlife_paddle},seed);
          float wakeTexture=breakup.x*(ripple.y+paddle.y)*min(1.,event.w);
          if(wakeTexture>waDuck.x)waDuck=vec2(wakeTexture,breakup.y);
          ripple*=.74+.61*breakup.x;
          paddle*=.67+.82*breakup.x;
          `:''}
          result.xy+=event.w*(direction*ripple.x+side*sign(xside)*paddle.x)*.34;
          result.z+=event.w*(ripple.y*.65+paddle.y);
        }
        return vec3(clamp(result.xy,vec2(-.32),vec2(.32)),clamp(result.z,0.,1.));
      }`;
  }

  function lakeContact(T,world,material,shader){
    if(!contactEnabled||!material.uniforms.shoreField)return shader;
    const region=world.region;
    let source,formula;
    if(floatingDuckContact(region)){
      source=duckContacts(T,world,material);
      formula='vec2 waDuck;vec3 localContact=duckWaterContact(p,footprint,waDuck);';
    }else if(region==='crater'){
      source=`
        vec3 lavaShoreContact(vec2 p,vec2 away,float bank,float t,float footprint){
          if(bank>11.||footprint>1.6||dot(away,away)<.20)return vec3(0.);
          vec2 crossBank=vec2(-away.y,away.x);
          float along=dot(p,crossBank);
          float corner=.32*sin(dot(p,vec2(.18,.23)))+.25*cos(dot(p,vec2(-.31,.27)));
          float age=mod(t+corner+1.35*sin(along*.035),3.65);
          float front=.20+age*.87;
          vec2 leading=waterContactBand(bank-front,.28,age,3.25,footprint);
          vec2 follower=waterContactBand(bank-front+.67,.16,max(0.,age-.28),2.8,footprint);
          float breakup=.46+.54*smoothstep(-.7,.7,sin(along*.95+corner*3.));
          return vec3(away*(leading.x-.52*follower.x)*breakup*.38,
            (leading.y+.38*follower.y)*breakup*.67);
        }`;
      formula='vec3 localContact=lavaShoreContact(p,away,bank,time,footprint);';
    }else if(region==='acadia'){
      source=`
        vec3 graniteRebound(vec2 p,float t,float footprint){
          vec2 delta=p-vec2(50.2,-48.7),down=normalize(vec2(21.,24.));
          vec2 side=vec2(-down.y,down.x);
          float station=dot(delta,down),across=dot(delta,side);
          if(station<0.||station>39.||abs(across)>12.)return vec3(0.);
          float age=mod(t-5.+.72*7.6-.76,7.6);
          float edge=(1.-smoothstep(2.5+station*.17,4.+station*.24,abs(across)));
          vec2 push=waterContactBand(station-3.4*age+.11*across*across,.59,age,5.0,footprint);
          return vec3(down*push.x*edge*.27,push.y*edge*.72);
        }`;
      formula='vec3 localContact=graniteRebound(p,time,footprint);';
    }else return shader;
    return contactProfile+source+'\n'+shader
      .replace('vec3 n=normalize(vec3(slope.x,1.,slope.y));',
        formula+'\n        slope+=localContact.xy;\n        vec3 n=normalize(vec3(slope.x,1.,slope.y));')
      .replace('gl_FragColor=vec4(radiance,alpha);',`
        // Small sky-lit shoulders remain readable in dark reflections.
        if(localContact.z>.001){
          vec3 glimmer=max(.31*skyVeil,reflectLight)*(.65+.35*daylight);
          radiance=mix(radiance,radiance*.70+glimmer*.77,localContact.z*${floatingDuckContact(region)?'.68':region==='crater'?'.66':'.39'});
        }
        gl_FragColor=vec4(radiance,alpha);`);
  }

  function atlasShoreOpacity(T,world,material,shader){
    if(!material.uniforms.shoreField)return shader;
    const coast=world.region==='acadia'||world.region==='lofoten';
    const atlas=window.aerieWaterOpacity?.bind(T,coast?['ocean_wash','ocean_backwash']:['lake_gentle','lake_windy'],world.region==='crater');
    if(!atlas)return shader;
    const calm=atlas.choices.lake_gentle||atlas.choices.ocean_wash;
    const strong=atlas.choices.lake_windy||atlas.choices.ocean_backwash||calm;
    Object.assign(material.uniforms,atlas.uniforms);
    return atlas.shader+`
      vec2 waShorePatch(vec2 p,vec2 away,float bank,float t,float footprint,float energy){
        float extent=${coast?'26.':'12.'};
        if(bank>extent||dot(away,away)<.36||footprint>1.65)return vec2(0.);
        vec2 along=vec2(-away.y,away.x);
        vec2 domain=(p+vec2(sin(p.y*.042),sin(p.x*.037))*1.8)/${coast?'29.':'15.'};
        vec2 cell=floor(domain);
        float eventSeed=waHash(cell);
        vec2 centre=cell+.5+vec2(eventSeed-.5,waHash(cell+17.)-.5)*.26;
        float reach=dot(domain-centre,along);
        float period=mix(3.2,6.9,waHash(cell+2.));
        float age=mod(t+period*eventSeed+.39*sin(t*.42+eventSeed*9.),period)/period;
        float departure=smoothstep(.13,.47,age);
        reach+=.14*departure*(eventSeed-.5)+.036*sin(t*.76+eventSeed*8.);
        float contact=(bank-(.5+extent*.45*departure))/(extent*mix(.38,.83,age))+.48;
        float life=smoothstep(.025,.19,age)*(1.-smoothstep(.62,.99,age));
        float bankWet=smoothstep(.04,.4,bank)*(1.-smoothstep(extent*.53,extent,bank));
        vec4 selection=energy>.63?${strong}:${calm};
        ${atlas.siteChoices.lake_gentle?`if(length(p-vec2(2846.,-3381.))<220.)selection=${atlas.siteChoices.lake_gentle};`:''}
        vec2 shaped=waCell(vec2(.5+reach/(.59+.40*eventSeed),contact),selection,eventSeed);
        float regionEdge=smoothstep(.03,.19,min(min(fract(domain.x),1.-fract(domain.x)),min(fract(domain.y),1.-fract(domain.y))));
        shaped.x*=life*bankWet*regionEdge*(1.-smoothstep(.48,1.65,footprint));
        return shaped;
      }`+'\n'+shader.replace('vec3 n=normalize(vec3(slope.x,1.,slope.y));',`
        vec2 waBank=waShorePatch(p,away,bank,time,footprint,wind*fetch);
        slope+=away*waBank.x*${coast?'.17':'.13'};
        vec3 n=normalize(vec3(slope.x,1.,slope.y));`)
      .replace('gl_FragColor=vec4(radiance,alpha);',`
        if(waBank.x>.002){
          vec3 tint=max(reflectLight,skyVeil*.61);
          radiance=mix(radiance,radiance*.72+tint*.60,waBank.x*${coast?'.71':'.69'});
        }
        gl_FragColor=vec4(radiance,alpha);`);
  }

  function lakes(T,scene,world){
    const region=world.region;
    scene.traverse(mesh=>{
      if(!mesh.isWater)return;
      const mat=mesh.material,atlas=!!mat.uniforms.shoreField;
      const light=lowSunWater[region];
      // Terrain blocks direct light on the water and bed while the sky remains visible in the reflection.
      if(atlas)mat.userData.shadowDirectWater=true;
      const energy=light?.wave??({dixville:.52,milford:1.25,labrador:1.10,moosehead:1.05,alaska:.88,swiss:.58,crater:.85})[region]??.92;
      let shader=waves+'\n'+mat.fragmentShader;
      if(atlas&&region==='surry'){
        // The sheltered dam pool is glassy between small moving cat's paws.
        // Long gravity waves rolling across the entire basin would stripe its
        // reflected hills. Short capillary waves remain in patchy light wind.
        shader=shader.replace('vec2 slope=slopes(p,time,footprint,fetch,wind);',`
          vec2 drift=vec2(.030,-.018)*time;
          float capillaryPatch=texture2D(normalSampler,p*.00091+drift*.012).r;
          capillaryPatch+=.42*(texture2D(normalSampler,vec2(p.y*.0017,-p.x*.0012)-drift*.008).g-.5);
          float rippled=smoothstep(.48,.72,capillaryPatch);
          vec3 wave=waterWaves(p,time,footprint,.34+.56*rippled);
          vec2 slope=slopes(p,time,footprint,fetch,wind)*(.03+.10*rippled)-wave.yz;
        `).replace('incident*shoaling','incident*.22*shoaling')
          .replace('vec3 shoal=vec3(.040,.115,.097)*','vec3 shoal=vec3(.052,.042,.019)*');
      }else if(atlas){
        shader=shader.replace('vec2 slope=slopes(p,time,footprint,fetch,wind);',`
          float energy=${energy.toFixed(2)}*(.32+.68*fetch)*(.62+.38*smoothstep(0.,14.,bank));
          vec3 wave=waterWaves(p,time,footprint,energy);
          vec2 ripplePoint=p+v.xz*wave.x/max(.24,v.y);
          wave=waterWaves(ripplePoint,time,footprint,energy);
          vec2 slope=.36*slopes(ripplePoint,time,footprint,fetch,wind)-wave.yz;
        `);
        // Waves smaller than the pixel still tilt the surface. They stretch a
        // reflection toward the viewer, open the sun's image into a glitter
        // path, and stop the far water turning into a flat mirror.
        const optics=[
          // A slope toward the eye moves a reflection far up or down, a slope
          // across the view hardly moves it sideways at a low angle. Follow
          // the reflected ray, or crests along the view smear into rays. The
          // night coast and the storm lake were tuned with the older offset.
          ...(region==='acadia'||region==='crater'?[]:[['vec2 jitter=screenSlope*(.19+.13*(1.-cosV));',`
            vec3 facetBend=reflect(-v,n)-vec3(-v.x,v.y,-v.z);
            vec3 facetAim=mat3(viewMatrix)*vec3(facetBend.x,-facetBend.y,facetBend.z);
            vec2 jitter=vec2(-facetAim.x*.12,facetAim.y*.21);`]]),
          ['float fresnel=.0204+.9796*pow(1.-cosV,5.);',`
            float facetSpread=sqrt(waveVariance+.0006+.0011*wind);
            float fresnel=.0204+.9796*pow(1.-cosV,5.)/(1.+15.*pow(facetSpread,1.35));`],
          ['vec3 reflectLight=texture2D(mirrorSampler,clamp(mirrorUV+jitter*(1.-.25*glancing),.002,.998),roughLod+.90*glancing).rgb;',`
            vec2 facetUV=mirrorUV+jitter*(1.-.25*glancing);
            float facetReach=min(.085,facetSpread*(.36+.72*(1.-cosV)));
            vec3 reflectLight=texture2D(mirrorSampler,clamp(facetUV,.002,.998),roughLod+.90*glancing).rgb*.34;
            reflectLight+=texture2D(mirrorSampler,clamp(facetUV+vec2(0.,facetReach*.45),.002,.998),roughLod+.8).rgb*.24;
            reflectLight+=texture2D(mirrorSampler,clamp(facetUV-vec2(0.,facetReach*.40),.002,.998),roughLod+.8).rgb*.22;
            reflectLight+=texture2D(mirrorSampler,clamp(facetUV+vec2(0.,facetReach*1.15),.002,.998),roughLod+1.5).rgb*.20;`],
          ['float rough=.045+.045*fetch*seaState;',`
            // The sun's half vector, compared in slope space.
            vec2 facetSlope=h.xz/max(.08,h.y)-n.xz/n.y;
            float rough=.034+1.35*facetSpread;`],
          // Lac Berté's floatplane shades this term, so match only its shared part.
          ['exp(-dot(h.xz-n.xz,h.xz-n.xz)/(rough*rough));',`
            exp(-dot(facetSlope,facetSlope)/(rough*rough))*min(1.,.0042/(rough*rough)+.10);`]
        ];
        for(const [from,to] of optics){
          if(!shader.includes(from))console.warn('Water optics: an expected term is missing in '+region+'.');
          shader=shader.replace(from,to);
        }
      }else{
        // On the glacial lakes a ridge blocks glints and direct light
        // reaching the gravel. It leaves the reflected sky and the diffuse
        // component of the glacial flour visible, even in deep shade.
        shader=shader.replaceAll('getShadowMask()', 'lakeSun')
          .replace('float sunSpecular=',`
            float lakeBeam=1. /* direct terrain visibility */;
            float lakeSun=getShadowMask()*lakeBeam;
            float sunSpecular=`)
          .replace('vec3 outgoingLight=mix(scattered,reflectionSample,reflectance)',`
            scattered*=mix(vec3(.88,.93,.97),vec3(1.),lakeBeam);
            vec3 outgoingLight=mix(scattered,reflectionSample,reflectance)`)
          .replace('1.+focus*.68','1.+focus*.68*lakeBeam')
          .replace('vec4 noise=getNoise(surface*size);',`
          vec3 viewRay=normalize(eye-worldPosition.xyz);
          vec3 wave=waterWaves(surface,time,pixel,${energy.toFixed(2)});
          surface+=viewRay.xz*wave.x/max(.24,viewRay.y);
          wave=waterWaves(surface,time,pixel,${energy.toFixed(2)});
          vec4 noise=getNoise(surface*size);`).replace('vec3 surfaceNormal=normalize','slope=.42*slope-wave.yz*(1.-.68*nearShore);\n          vec3 surfaceNormal=normalize')
          .replace('float rough=.057+.023*wind;','float rough=.050+.018*wind+1.1*sqrt(waveVariance);')
          .replace('vec2 blur=vec2(.0009,.0017)*(1.+.45*wind);','vec2 blur=vec2(.0009,.0017)*(1.+.45*wind)+vec2(0.,.42*sqrt(waveVariance));')
          .replace('vec2 warp=surfaceNormal.xz*distortionScale*(.11+.64/max(5.,distance));', `
            vec2 screenSlope=(viewMatrix*vec4(surfaceNormal.x,0.,surfaceNormal.z,0.)).xy;
            vec2 warp=screenSlope*distortionScale*(.063+.49/max(5.,distance));`);
      }
      if(atlas&&region==='acadia'){
        // Ocean Path's survey alpha supplies the measured tide depth. The 3D
        // breaker skin handles whitewater where the NOAA soundings cover it.
        shader=window.addAcadiaCoast.inletField+'\n'+shader;
        shader=shader.replace('vec3 shore=texture2D(shoreField,basin).rgb;', `
          vec4 shore=texture2D(shoreField,basin);
          float gorge=inletShelter(p);
          float soundings=step(127.75,shore.a*255.)*interior;
          float tidalDepth=clamp((shore.a*255.-128.)/126.,0.,1.);`)
          .replace('float shallow=exp(-.47*waterDepth);', `
            // The coverage sentinel and the shallowest measured value differ
            // by one byte. Interpolating those as depth creates a false shoal
            // along the survey boundary. Blend wet soundings in metres.
            float sourceDepth=24.*tidalDepth*tidalDepth;
            float shoreFloor=min(6.,.105*max(0.,bank-3.));
            float validBed=soundings*smoothstep(.07,.86,sourceDepth);
            float shoalDepth=mix(waterDepth,max(shoreFloor,sourceDepth),validBed);
            float bedSum=4.*shoalDepth;
            for(int axis=0;axis<4;axis++){
              vec2 offset=axis==0?vec2(1.,0.):axis==1?vec2(-1.,0.):axis==2?vec2(0.,1.):vec2(0.,-1.);
              float code=texture2D(shoreField,basin+offset*shoreTexel*2.).a*255.;
              float normalized=clamp((code-128.)/126.,0.,1.);
              float nearby=24.*normalized*normalized;
              bedSum+=mix(waterDepth,max(shoreFloor,nearby),interior*smoothstep(.07,.86,nearby));
            }
            waterDepth=mix(waterDepth,bedSum*.125,1.-smoothstep(32.,68.,bank));
            // The NOAA offshore cell is wider than the fissure. Use a bounded
            // low-tide channel depth where both walls enclose the water.
            waterDepth=mix(waterDepth,max(waterDepth,1.15),gorge);
            float shallow=exp(-.47*waterDepth);`)
          .replace('vec3 h=normalize(v+sunDirection);',`
            // Skylight reaches the rock floor over a narrow opening. Preserve
            // wave reflection while attenuating the transmitted sand lighting.
            vec3 wetGranite=dot(body,vec3(.21,.72,.07))*vec3(.19,.31,.39)+vec3(.002,.006,.009);
            body=mix(body,wetGranite,gorge);
            vec3 h=normalize(v+sunDirection);`)
          .replace('float white=oceanSurf*','float white=oceanSurf*(1.-gorge)*(1.-.92*soundings)*')
          .replace('incident*shoaling','incident*mix(1.,.16,soundings)*shoaling');
      }
      if(atlas&&region==='lofoten'){
        // The register comes from the 2 m Hamnøy survey and the wider fjord.
        // Its alpha is 255 outside the harbor. Retain wind ripples in the lee.
        shader=shader.replace('vec3 shore=texture2D(shoreField,basin).rgb;', `
          vec4 shore=texture2D(shoreField,basin);
          float harborSwell=clamp((shore.a*255.-128.)/127.,0.,1.);`)
          // The copper skylight still illuminates the deep fjord behind a ridge.
          // Apply the sun mask fully to glints and the lit fraction of the shallow bed.
          .replace('body*mix(.70,1.,visibleSun)', 'body*(1.-(1.-visibleSun)*daylight*(.016+.284*shallow))')
          .replace('float coast=shoreExposure,', 'float coast=shoreExposure*mix(.11,1.,harborSwell),')
          .replace('float incident=mix(', 'float incident=mix(.035,1.,harborSwell*harborSwell)*mix(')
          .replace('float white=oceanSurf*', 'float white=oceanSurf*harborSwell*harborSwell*')
          .replace('vec3 wave=waterWaves(p,time,footprint,energy);', `
            energy*=mix(.065,1.,harborSwell);
            vec3 wave=waterWaves(p,time,footprint,energy);`);
      }
      shader=lakeContact(T,world,mat,shader);
      shader=atlasShoreOpacity(T,world,mat,shader);
      mat.fragmentShader=atlas&&light?lowSunReflection(mat,shader,light):shader;mat.needsUpdate=true;
    });
  }

  // Share a nearby planar reflection between streams, reservoirs and rain pools.
  window.attachLocalWaterReflection=(T,surface,surfacePlane,omit)=>{
    const u=surface.material.uniforms;
    const image=new T.WebGLRenderTarget(512,256,{stencilBuffer:false});
    surface.material.addEventListener('dispose',()=>image.dispose());
    const mirror=new T.PerspectiveCamera(),projection=new T.Matrix4(),direction=new T.Vector3(),target=new T.Vector3();
    const lastEye=new T.Vector3(Infinity,0,0),lastDirection=new T.Vector3(),normal=new T.Vector3(),centre=new T.Vector3();
    const plane=new T.Plane(),clip=new T.Vector4(),corner=new T.Vector4();
    mirror.userData.lakeReflection=true;
    Object.assign(u,{sceneReflection:{value:image.texture},reflectProjection:{value:projection},reflectionWeight:{value:0},reflectCentre:{value:centre}});
    let lastUpdate=-Infinity;
    surface.onBeforeRender=(renderer,viewScene,camera)=>{
      if(!camera.isPerspectiveCamera||camera.userData.lakeReflection)return;
      const eye=camera.position,time=u.t.value;camera.getWorldDirection(direction);
      // A slow device redraws this less often (photo-finish.js says how much less).
      const every=window.aerieRiverEvery||1;
      if(time>=lastUpdate&&time-lastUpdate<.16*every&&lastEye.distanceToSquared(eye)<25*every*every&&lastDirection.dot(direction)>(every>1?.994:.997))return;
      lastUpdate=time;lastEye.copy(eye);lastDirection.copy(direction);
      const weight=surfacePlane(eye,centre,normal);u.reflectionWeight.value=weight;
      if(!weight)return;
      plane.setFromNormalAndCoplanarPoint(normal,centre);
      const height=plane.distanceToPoint(eye);if(height<.01){u.reflectionWeight.value=0;return;}
      mirror.position.copy(eye).addScaledVector(normal,-2*height);target.copy(direction).reflect(normal).add(mirror.position);
      mirror.up.set(0,1,0).applyQuaternion(camera.quaternion).reflect(normal);mirror.lookAt(target);
      mirror.far=camera.far;mirror.updateMatrixWorld();mirror.projectionMatrix.copy(camera.projectionMatrix);
      projection.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);
      // Clip below the water on the reflected pass, including sloping riffles.
      plane.applyMatrix4(mirror.matrixWorldInverse);clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
      const e=mirror.projectionMatrix.elements;
      corner.set((Math.sign(clip.x)+e[8])/e[0],(Math.sign(clip.y)+e[9])/e[5],-1,(1+e[10])/e[14]);
      clip.multiplyScalar(2/clip.dot(corner));e[2]=clip.x;e[6]=clip.y;e[10]=clip.z+.997;e[14]=clip.w;
      // Only what the water can reach in this view need be drawn (unseen-draws.js).
      mirror.userData.window=window.aerieReflectionWindow?.(surface,centre,mirror)||null;
      const saved=renderer.getRenderTarget(),xr=renderer.xr.enabled,shadows=renderer.shadowMap.autoUpdate;
      const unseen=[];
      if(omit)viewScene.traverse(o=>{if(o.visible&&omit.test(o.name||o.parent?.name||'')){o.visible=false;unseen.push(o);}});
      surface.visible=false;renderer.xr.enabled=false;renderer.shadowMap.autoUpdate=false;
      try{
        renderer.setRenderTarget(image);renderer.state.buffers.depth.setMask(true);if(!renderer.autoClear)renderer.clear();
        renderer.render(viewScene,mirror);
      }finally{
        renderer.setRenderTarget(saved);renderer.xr.enabled=xr;renderer.shadowMap.autoUpdate=shadows;surface.visible=true;
        for(const o of unseen)o.visible=true;
        if(camera.viewport)renderer.state.viewport(camera.viewport);
      }
    };
  };

  // Submerged cobbles on the shallow runs split the current. Anchor the
  // breaks to the bed, then orient each wake with the local channel tangent.
  // Their placement is illustrative. The river meshes and depth surveys own
  // the wet footprint, water level and direction of flow.
  const shoals=window.aerieRiverShoals=`
    // Smooth flow variations in the moving parcel. No screen coordinates
    // enter the wave phase, including through a bank or a change of scale.
    float parcelNoise(vec2 p){
      vec2 cell=floor(p),f=fract(p);
      f=f*f*(3.-2.*f);
      vec4 x=cell.x+vec4(0.,1.,0.,1.);
      vec4 y=cell.y+vec4(0.,0.,1.,1.);
      vec4 v=fract(x*.11369+y*.1031);
      v*=v+33.33;
      vec4 h=fract(v*(v+v)+fract(x*.13787-y*.071));
      return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
    }
    // Resolve a group of short gravity waves on the two backtraced
    // parcels. Filter against the channel coordinates before the phase
    // wraps. Across a wrap only the other parcel has any weight.
    vec3 riverFolds(vec2 bed,vec2 a,vec2 b,float blend,float t,float seam,float bend){
      vec4 along=vec4(3.21,5.46,8.93,13.42);
      vec4 across=vec4(-1.14,2.93,-4.01,2.47);
      vec4 k=sqrt(along*along+across*across);
      vec4 trace=bed.x*along+bed.y*across;
      vec4 dx=dFdx(trace),dy=dFdy(trace);
      vec4 pass=1.-smoothstep(vec4(.48),vec4(2.23),sqrt(dx*dx+dy*dy));
      vec4 turn=vec4(.17,3.62,1.06,5.21)-t*.47*sqrt(9.81*k)
               +vec4(4.6,-5.3,7.4,5.8)*seam+vec4(3.7,6.2,-5.4,7.9)*bend;
      vec2 uv=vec2(.38,.58);
      float crossFlow=mix(parcelNoise(a*uv),parcelNoise(b*uv),blend);
      vec2 scale=vec2(.76,.39);
      float tail=mix(parcelNoise(a.yx*scale),parcelNoise(b.yx*scale),blend);
      turn+=vec4(-6.8,4.58,7.9,5.7)*crossFlow+vec4(3.71,5.8,-4.7,7.3)*tail;
      vec4 first=a.x*along+a.y*across+turn;
      vec4 next=b.x*along+b.y*across+turn;
      vec4 amplitude=mix(vec4(.94,.29,.73,1.),vec4(.16,1.1,.63,.48),smoothstep(.17,.81,.36*bend+.64*tail));
      vec4 height=mix(sin(first),sin(next),blend)*pass;
      vec4 gradient=mix(cos(first),cos(next),blend)*pass*amplitude/(k*(1.-.39*height));
      vec2 tilt=vec2(dot(gradient,along),dot(gradient,across))*(.49+.81*crossFlow);
      return vec3(tilt,clamp(.5+.21*dot(height,amplitude),0.,1.));
    }
    // Gravel in clusters separated by smooth pockets of sand. Draw four
    // neighbouring stones in one vector. Their centres move at most .24
    // cells and the largest radius is .62, so none crosses the far edge
    // of an unvisited cell. The bed never moves with the current.
    vec3 riverGravel(vec2 bed,float footprint,vec3 sun,vec3 sand,float warmth){
      vec2 uv=mat2(.8,.6,-.6,.8)*bed;
      vec2 channel=vec2(parcelNoise(uv*.16),parcelNoise(uv.yx*.29));
      uv+=1.47*channel;
      vec2 st=fract(uv),cell=floor(uv);
      vec4 x=vec4(0.,1.,0.,1.),y=vec4(0.,0.,1.,1.);
      vec4 key=fract((x+cell.x)*.13787+(y+cell.y)*.11369);
      key=fract(key*(key+33.33)*19.17);
      vec4 size=fract(129.31*key),stone=fract(43.72*key);
      vec4 a=st.x-x+.48*(fract(key*73.73)-.5);
      vec4 b=st.y-y+.48*(fract(key*51.21)-.5);
      vec4 skew=.51*(fract(key*89.53)-.5);
      vec4 u=a+skew*b,v=(b-skew*a)*(1.03+.65*stone);
      vec4 radius=.095+.52*size;
      vec4 r=(u*u+v*v+.57*abs(u*v))/(radius*radius);
      float before=min(min(r.x,r.y),min(r.z,r.w));
      vec4 pick=step(r,vec4(before));
      float tone=dot(pick,stone);
      vec2 slope=vec2(dot(pick,a/radius),dot(pick,b/radius))*mat2(.8,.6,-.6,.8);
      vec3 normal=normalize(vec3(slope.x,.27+max(0.,1.-before),slope.y));
      float beam=.38+.91*max(.0,dot(normal,sun))+.42*normal.y;
      vec3 hue=mix(vec3(.067,.077,.067),vec3(.42,.37,.28),tone);
      hue*=mix(vec3(.81,.92,1.),vec3(1.14,.83,.56),warmth);
      float edge=clamp(2.5*footprint,.08,.76);
      float rock=1.-smoothstep(.88-edge,.96+edge,before);
      vec3 recess=sand*(.28+.65*smoothstep(.90,1.98,before));
      vec3 fleck=mix(recess,hue*beam,rock);
      float group=smoothstep(.21,.64,.76*channel.x+.24*channel.y);
      return mix(sand,fleck,(.17+.83*group)*(1.-smoothstep(.11,.68,footprint)));
    }

    // Bubbles peel off the stationary head of a gravel tongue. Keep the
    // turbulent boundary pinned to the bed while the broken tail travels.
    float riverLace(vec2 channel,vec2 current,float spread,float roughness){
      vec2 bed=channel*vec2(.18,.43);
      float bank=parcelNoise(bed*.41);
      float ledge=parcelNoise(bed+vec2(bank,1.36*bank));
      float crest=smoothstep(.47,.79,.62*ledge+.31*roughness+.21*bank);
      vec2 drift=mat2(.94,-.34,.34,.94)*current*vec2(1.24,1.96);
      float front=parcelNoise(drift*.48);
      drift+=vec2(.57*ledge,1.37*front+.37*bank);
      float air=parcelNoise(mat2(.91,.41,-.41,.91)*drift);
      float lace=parcelNoise(drift*vec2(1.43,2.6)+vec2(front,air)*1.4);
      float bubble=parcelNoise(drift*4.17+2.3*lace);
      float fill=mix(.41,bubble,1.-smoothstep(.04,.18,spread));
      float body=smoothstep(.35,.74,.43*front+.38*air+.23*lace);
      float froth=smoothstep(.25,.85,.44*lace+.56*fill);
      return crest*body*(.18+.93*froth)*(1.-smoothstep(.11,.61,spread));
    }
    vec4 cobbleWake(vec2 p,vec2 dir,float t,float pixel,float roughness){
      vec2 cell=floor(p/12.);
      vec3 seed=fract(vec3(cell.xyx)*vec3(.1031,.11369,.13787));
      seed+=dot(seed,seed.yzx+31.32);
      vec3 h=fract((seed.xxy+seed.yzz)*seed.zyx);
      vec2 offset=p-(12.*cell+6.+3.8*(h.xy-.5));
      float radius=.44+.53*h.z;
      float envelope=1.-smoothstep(2.7,4.05,length(offset));
      float strength=envelope*smoothstep(.06,.49,h.z)*(1.-smoothstep(.24,1.45,pixel));
      if(strength<.001)return vec4(0.);
      vec2 side=vec2(-dir.y,dir.x);
      float x=dot(offset,dir),y=dot(offset,side);
      float travel=max(0.,x);
      // A standing bow upstream, twin arms shedding off the shoulders and
      // a sheltered pocket between them. Only the broken crests advect.
      float radiusAt=length(vec2(1.24*x,y))+.09*(roughness-.5);
      float rim=radiusAt-radius;
      float bow=(1.-smoothstep(.0,.31+pixel,abs(rim)))*(1.-smoothstep(-.14,.46,x));
      float phase=travel*3.73-3.5*t+6.28*h.x;
      float sway=.105*travel*sin(phase*.48);
      float lateral=y-sway;
      float spread=radius*.76+travel*(.18+.22*h.y);
      float seam=abs(lateral)-spread+.19*(roughness-.5);
      float width=.21+.078*travel+.6*pixel;
      float arms=(1.-smoothstep(.0,width,abs(seam)))*smoothstep(-.24,.21,x);
      float crest=.53+.47*sin(phase+2.65*roughness+1.25*y);
      float wake=arms*(.36+.64*crest);
      float flank=lateral/max(.18,abs(lateral));
      vec2 slope=dir*(.29*bow-.18*wake)+side*(.22*flank*wake-.16*bow*y/radius);
      // A bow holds its position but the foam that escapes along
      // either arm breaks into irregular patches downstream.
      float lace=smoothstep(.14,.88,.64*roughness+.36*crest);
      float froth=bow*(.13+.58*lace)+wake*lace*smoothstep(.15,.75,roughness+.20*crest);
      float bed=1.-smoothstep(-.45*radius,.16+pixel,rim);
      return vec4(slope,froth,bed)*strength;
    }
    vec4 shoalRun(vec2 p,vec2 dir,float t,float pixel,float size,float roughness,float activeFlow){
      if(activeFlow<.001||pixel>=size*1.45)return vec4(0.);
      vec4 a=cobbleWake(p/size,dir,t,pixel/size,roughness);
      // A second, smaller bed oblique to the first breaks up rows and
      // divides the current again downstream of the larger stones.
      mat2 turn=mat2(.8,.6,-.6,.8);
      vec4 b=cobbleWake(turn*p*(1.79/size)+19.4,turn*dir,t*1.24+7.,pixel*1.79/size,roughness);
      b.xy=b.xy*turn;
      return vec4(a.xy+b.xy,max(a.zw,b.zw))*activeFlow;
    }`;

  // Low decorative cobbles on the margins of the river ribbon. Interpolate
  // the existing sloped mesh at each root, including its triangle diagonal.
  // Nothing here changes the navigable channel, water height or flight floor.
  window.makeRiverStones=function(T,scene,sun,firehole=false){
    const tiles=new Map();
    function span(points,start,end,side,seed){
      const dx=points[end]-points[start],dz=points[end+2]-points[start+2];
      const length=Math.hypot(dx,dz);
      if(length<.05||length>56||Math.abs(points[end+1]-points[start+1])>.24*length)return;
      let state=Math.imul(seed+47,0x9e3779b1)>>>0;
      function sample(){
        state=(Math.imul(state,1664525)+1013904223)>>>0;
        return state/4294967296;
      }
      const inner=side*3;
      const width=Math.hypot(points[start+inner]-points[start],points[start+inner+2]-points[start+2]);
      if(width<1.1)return;
      const patches=Math.ceil(length/5);
      // The Firehole runs between turf and sinter ledges. Its cobbles gather on
      // occasional bars, so most reaches of bank stay clear.
      const bar=firehole&&Math.sin(points[start]*.061+points[start+2]*.047)+.7*Math.sin(points[start]*.023-points[start+2]*.038+side*2.1);
      if(firehole&&bar<.55)return;
      for(let j=0;j<patches;j++){
        if(sample()>(firehole?.34:.29)*length/patches)continue;
        const centre=(j+sample())/patches;
        const toe=.30+.83*sample();
        const size=(.38+.54*sample())*(firehole?.72:1),number=8+Math.floor(9*sample());
        for(let i=0;i<number;i++){
          const along=centre+(i?3.8*(sample()-.5)/length:0);
          if(along<0||along>1)continue;
          const radius=size*(i===0?1:.17+.55*sample());
          const inset=Math.max(.07,Math.min(.93*width,toe+(i?(sample()-.43)*1.72:0)))/width;
          const across=side>0?inset:1-inset;
          const a=side>0?start:start+inner,b=side>0?end:end+inner;
          // The two ribbons use opposite diagonals. The last weight is
          // zero on one Firehole triangle and the smaller coordinate on
          // the Merced. The other three weights follow from the edges.
          const offset=firehole?Math.max(0,along+across-1):Math.min(along,across);
          function point(axis){
            return points[a+axis]*(1-along-across+offset)+points[b+axis]*(along-offset)+
                   points[a+3+axis]*(across-offset)+points[b+3+axis]*offset;
          }
          const x=point(0),y=point(1),z=point(2),angle=Math.atan2(-dz,dx)+1.79*(sample()-.5);
          const block=firehole?320:96,key=Math.floor(x/block)+','+Math.floor(z/block);
          if(!tiles.has(key))tiles.set(key,[]);
          tiles.get(key).push([x,y,z,angle,radius,.52+.37*sample(),sample()]);
        }
      }
    }
    function build(){
      if(!tiles.size)return;
      // A Merced cobble is a few pixels wide: eight faces serve it.
      const rock=firehole?new T.IcosahedronGeometry(1,0):new T.OctahedronGeometry(1,0);
      const pos=rock.attributes.position;
      for(let i=0;i<pos.count;i++){
        const x=pos.getX(i),z=pos.getZ(i);
        // Firehole cobbles lie half sunk in the silt.
        pos.setY(i,Math.min(.72,pos.getY(i))+.14*x-.09*z-(firehole?.28:0));
      }
      rock.computeVertexNormals();
      const material=new T.ShaderMaterial({
        uniforms:{source:{value:sun}},
        vertexShader:`
          varying vec3 tint,face;
          varying float height;
          void main(){
            vec3 centre=instanceMatrix[3].xyz;
            float near=1.-smoothstep(${firehole?'135.,212.':'90.,150.'},distance(centre,cameraPosition));
            vec4 p=instanceMatrix*vec4(position*near,1.);
            mat3 axes=mat3(instanceMatrix);
            face=normalize(axes*(normal/vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2]))));
            tint=instanceColor;
            height=position.y;
            gl_Position=projectionMatrix*viewMatrix*p;
          }`,
        fragmentShader:`
          uniform vec3 source;
          varying vec3 tint,face;
          varying float height;
          void main(){
            vec3 n=normalize(face);
            float sky=clamp(.44+.56*n.y,.0,1.);
            float light=max(.0,dot(n,source));
            float wet=smoothstep(.04,.48,height);
            vec3 color=tint*(vec3(.34,.44,.53)*sky+vec3(1.,.83,.61)*light+.16);
            color*=mix(vec3(.21,.26,.29),vec3(1.),wet);
            gl_FragColor=vec4(color,1.);
            #include <colorspace_fragment>
          }`
      });
      const transform=new T.Object3D(),hue=new T.Color(),ochre=new T.Color(1.14,.98,.75);
      for(const group of tiles.values()){
        const mesh=new T.InstancedMesh(rock,material,group.length);
        mesh.name='River margin cobbles';mesh.layers.set(1);
        group.forEach(([x,y,z,angle,radius,breadth,t],i)=>{
          transform.position.set(x,y-.046*radius,z);
          transform.rotation.y=angle;
          if(firehole){transform.rotation.x=.7*(t-.5);transform.rotation.z=.7*((t*7.31)%1-.5);}
          transform.scale.set(radius,Math.min(.31,.51*radius),radius*breadth);
          transform.updateMatrix();mesh.setMatrixAt(i,transform.matrix);
          hue.setRGB(.088+.25*t,.078+.218*t,.064+.176*t);
          // Dark wet rhyolite with a little rusty stain.
          if(firehole)hue.setRGB(.035+.13*t*t,.031+.108*t*t,.027+.088*t*t);
          mesh.setColorAt(i,hue);
        });
        mesh.computeBoundingSphere();scene.add(mesh);
        if(!firehole){
          const all=group.length,ball=mesh.boundingSphere,eye=new T.Vector3();
          mesh.onBeforeRender=(renderer,world,camera)=>{
            mesh.count=eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(ball.center)-ball.radius<150?all:0;
          };
        }
      }
      tiles.clear();
    }
    return {span,build};
  };

  function streams(T,scene,w){
    const lines=window.aerieChannels;
    if(!lines?.length)return;
    const positions=[],uv=[],grade=[],sections=[],viewStations=[],indices=[],cells=new Map(),shore=[];
    const bars=window.makeRiverStones(T,scene,w.sunDirection);
    const valley=window.yosemiteRiverViews;
    const bankData=valley?.banks;
    const offsets=bankData?new Int8Array(Uint8Array.from(atob(bankData.offsets),c=>c.charCodeAt(0)).buffer):null;
    const cell=(x,z)=>Math.floor(x/64)+','+Math.floor(z/64);
    const floor=(x,z)=>w.habitat.surface(x,z);
    for(const [number,[width,source]] of lines.entries()){
      // Hydrography polylines may be stored in either order. Compare the
      // elevations at their ends before assigning the downstream coordinate.
      const ordered=floor(...source[0])<floor(...source[source.length-1])?[...source].reverse():source;
      // Round the surveyed vertices only within a few channel widths; the
      // centre of each reach stays tied to its mapped course.
      const path=[ordered[0]];
      for(let i=1;i<ordered.length-1;i++){
        const p=ordered[i],a=ordered[i-1],b=ordered[i+1];
        const da=Math.hypot(a[0]-p[0],a[1]-p[1]),db=Math.hypot(b[0]-p[0],b[1]-p[1]);
        if(da<.01||db<.01)continue;
        const trim=Math.min(width*2.4,da*.19,db*.19);
        const ax=p[0]+(a[0]-p[0])*trim/da,az=p[1]+(a[1]-p[1])*trim/da;
        const bx=p[0]+(b[0]-p[0])*trim/db,bz=p[1]+(b[1]-p[1])*trim/db;
        for(let j=0;j<=4;j++){
          const u=j*.25,v=1-u;path.push([v*v*ax+2*v*u*p[0]+u*u*bx,v*v*az+2*v*u*p[1]+u*u*bz]);
        }
      }
      path.push(ordered[ordered.length-1]);
      const samples=[];
      for(let i=1;i<path.length;i++){
        const a=path[i-1],b=path[i],dx=b[0]-a[0],dz=b[1]-a[1];
        const spacing=Math.min(3.8,width*.78);
        const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/spacing));
        for(let j=0;j<steps;j++)samples.push([a[0]+dx*j/steps,a[1]+dz*j/steps]);
      }
      samples.push(path[path.length-1]);
      const survey=valley?.reaches[number];
      let reachLength=0;
      if(survey)for(let j=1;j<samples.length;j++)
        reachLength+=Math.hypot(samples[j][0]-samples[j-1][0],samples[j][1]-samples[j-1][1]);
      const bankRange=bankData?.reaches[number];
      let run=0,previousLevel,previousCenter;
      for(let i=0;i<samples.length;i++){
        const [x,z]=samples[i],a=samples[Math.max(0,i-1)],b=samples[Math.min(i+1,samples.length-1)];
        const dx=b[0]-a[0],dz=b[1]-a[1],dist=Math.max(.01,Math.hypot(dx,dz));
        if(i)run+=Math.hypot(x-samples[i-1][0],z-samples[i-1][1]);
        const nx=-dz/dist,nz=dx/dist;
        const widthVariation=1+.074*Math.sin(run*.19+Math.sin(x*.043))+.041*Math.cos(run*.39+z*.061);
        let half=width*.5*widthVariation,centerX=x,centerZ=z;
        const slope=Math.abs(floor(...b)-floor(...a))/dist,base=positions.length/3;
        const before=samples[Math.max(0,i-3)],after=samples[Math.min(samples.length-1,i+3)];
        const ax=x-before[0],az=z-before[1],bx=after[0]-x,bz=after[1]-z;
        const bend=(ax*bz-az*bx)/Math.max(.01,Math.hypot(ax,az)*Math.hypot(bx,bz));
        const along=run/Math.max(1,reachLength);
        const mappedAlong=ordered===source?along:1-along;
        const station=survey?survey[0]+mappedAlong*(survey[1]-1): -1;
        if(bankRange){
          // The main stem widens into pools and moves to the outside of
          // exposed gravel bars. The two NIR-traced shorelines are independent
          // of the generalized centreline supplied by hydrography.
          const at=bankRange[0]+mappedAlong*(bankRange[1]-1);
          const j=Math.floor(at),k=Math.min(j+1,bankRange[0]+bankRange[1]-1);
          const f=at-j;
          const left=.5*((1-f)*offsets[j*4]+f*offsets[k*4]);
          const right=.5*((1-f)*offsets[j*4+1]+f*offsets[k*4+1]);
          const middle=(left+right)*(ordered===source ? .5 : -.5);
          centerX+=nx*middle;centerZ+=nz*middle;half=.5*(right-left);
        }
        // The three named granite cataracts have a separate surveyed stream
        // surface and a genuinely airborne column between each lip and pool.
        const customReach=w.ownsFallsWater?.(centerX,centerZ)===true;
        const level=floor(centerX,centerZ)+.13;
        for(let j=0;j<7;j++){
          const f=j/3-1,px=centerX+nx*half*f,pz=centerZ+nz*half*f;
          const interior=1-Math.min(1,Math.max(0,(Math.abs(f)-.58)/.40));
          const shoreClearance=bankRange ? .075+.06*interior : -.035+.15*interior;
          positions.push(px,Math.max(level,floor(px,pz)+shoreClearance),pz);
          uv.push(f,run);grade.push(slope);sections.push(dx/dist,dz/dist,half,bend);
          viewStations.push(station);
          if(i&&j&&!customReach){const k=base+j;indices.push(k-8,k-7,k,k-8,k,k-1);}
        }
        if(!customReach)shore.push({x:centerX,z:centerZ,nx,nz,half,level,bend,run,number});
        if(i&&!customReach){
          if(bankRange&&half>4){
            bars.span(positions,3*(base-7),3*base,1,base);
            bars.span(positions,3*(base-1),3*(base+6),-1,base+3);
          }
          const prev=previousCenter,segment=[prev[0],prev[1],centerX,centerZ,half,previousLevel,level];
          for(let cx=Math.floor((Math.min(centerX,prev[0])-half)/64);cx<=Math.floor((Math.max(centerX,prev[0])+half)/64);cx++)
            for(let cz=Math.floor((Math.min(centerZ,prev[1])-half)/64);cz<=Math.floor((Math.max(centerZ,prev[1])+half)/64);cz++){
              const k=cx+','+cz;if(!cells.has(k))cells.set(k,[]);cells.get(k).push(segment);
            }
        }
        previousLevel=level;previousCenter=[centerX,centerZ];
      }
    }
    bars.build();
    const dressing=riverDressing(T,scene,w,shore);
    const localCurrent=w.surveyedCreek?.waterAt;
    w.channelWater=(x,z)=>{
      const observed=localCurrent?.(x,z);if(Number.isFinite(observed))return observed;
      for(const [ax,az,bx,bz,r,ay,by] of cells.get(cell(x,z))||[]){
        const dx=bx-ax,dz=bz-az,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));
        if((x-ax-t*dx)**2+(z-az-t*dz)**2<r*r*.95)return Math.max(ay+(by-ay)*t,floor(x,z)+.075);
      }
      return -Infinity;
    };
    const oldClear=w.clearance||w.height;w.clearance=(x,z,altitude)=>Math.max(oldClear(x,z,altitude),w.channelWater(x,z));
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setAttribute('grade',new T.Float32BufferAttribute(grade,1));g.setAttribute('section',new T.Float32BufferAttribute(sections,4));g.setIndex(indices);
    g.setAttribute('bankStation',new T.Float32BufferAttribute(viewStations,1));
    const loader=new T.TextureLoader(),pebbles=loader.load('shore-pebbles.webp');
    const deposit=loader.load('shore-cobble.webp');
    for(const tex of [pebbles,deposit]){tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=8;}
    const clock={value:0};
    const viewMap=valley?loader.load('yosemite-merced-banks.webp'):null;
    if(viewMap){viewMap.minFilter=T.LinearFilter;viewMap.generateMipmaps=false;}
    const m=new T.ShaderMaterial({side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
      uniforms:{t:clock,bed:{value:pebbles},deposit:{value:deposit},bankViews:{value:viewMap},sunMask:{value:w.sunMask||null},sky:{value:w.skyTexture},sun:{value:w.sunDirection},desert:{value:0}},
      vertexShader:`attribute float grade,bankStation;attribute vec4 section;varying float fall,station;varying vec3 wp;varying vec2 flow;varying vec4 channel,mirrorUv;uniform mat4 reflectProjection;
        void main(){fall=grade;station=bankStation;wp=position;flow=uv;channel=section;mirrorUv=reflectProjection*vec4(wp,1.);gl_Position=projectionMatrix*modelViewMatrix*vec4(wp,1.);}`,
      fragmentShader:`varying float fall,station;varying vec3 wp;varying vec2 flow;varying vec4 channel,mirrorUv;uniform mat4 reflectProjection;uniform float t,desert,reflectionWeight;uniform vec3 sun,reflectCentre;uniform sampler2D sunMask,sky,bed,deposit,sceneReflection,bankViews;
        ${valley?`
        vec4 surveyedBank(float index,vec3 direction){
          vec2 base=vec2(mod(index,${valley.columns}.),floor(index/${valley.columns}.))*vec2(${valley.tile[0]}.,${valley.tile[1]}.);
          float bearing=fract(atan(direction.z,direction.x)*.15915494+1.);
          float elevation=clamp(asin(clamp(direction.y,0.,1.))/1.55509,0.,1.);
          vec2 texel=base+vec2(1.5+bearing*${valley.angles[0]}.,1.5+(1.-elevation)*${valley.angles[1]-1}.);
          vec2 uv=texel/vec2(${valley.size[0]}.,${valley.size[1]}.);
          vec4 s=texture2D(bankViews,vec2(uv.x,1.-uv.y));
          return vec4(pow(s.rgb,vec3(2.2)),s.a);
        }` : ''}
        ${shoals}
        float streamNoise(vec2 p){
          vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
          // Hash each integer corner independently. Adding a decimal phase
          // to a large station after multiplication gives different float
          // roundoff on either side of a cell boundary in a long channel.
          vec4 x=i.x+vec4(0.,1.,0.,1.),y=i.y+vec4(0.,0.,1.,1.);
          vec4 h=fract(x*.1031+y*.11369);
          h*=h+33.33;
          h=fract(h*(h+h)+fract(y*.13787-x*.071));
          return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
        }
        void main(){
          vec2 dir=normalize(channel.xy),lateral=vec2(-dir.y,dir.x);
          float halfWidth=channel.z,edge=abs(flow.x),fromBank=(1.-edge)*halfWidth;
          float px=max(length(dFdx(wp.xz)),length(dFdy(wp.xz)));
          float coarse=streamNoise(wp.xz*.11),bar=streamNoise(wp.xz*.39+vec2(4.,12.));
          float wetLine=(.026+.17*bar+.054*sin(flow.y*.83-t*1.57+3.1*coarse))*min(1.,halfWidth*.66);
          // Submerged gravel bars break up straight mapped banks. Pin the
          // stones to the bed and keep the advancing lip inside the survey.
          float macro=streamNoise(wp.xz*.19+11.);
          float pebble=streamNoise(wp.xz*2.45);
          float stoneBank=min(1.,halfWidth*.18);
          wetLine+=stoneBank*(.52*macro*macro+.19*pebble);
          if(fromBank<wetLine*(.15+.5*pebble))discard;
          float mainFlow=smoothstep(.12,min(4.3,halfWidth*.83),fromBank);
          float pool=.37+.63*streamNoise(vec2(flow.y*.058,flow.x*.68));
          // Backwaters sit in the lee of bank projections; only small pockets
          // reverse while the body of the river continues downstream.
          float lee=(1.-mainFlow)*smoothstep(.42,.77,coarse)*smoothstep(.14,.48,fromBank);
          float speed=(.14+mainFlow*(.68+2.1*min(.55,fall)))*(1.-.22*pool)-.47*lee;
          vec2 reach=vec2(flow.y,flow.x*halfWidth);
          float eddy=sin(flow.y*1.14+t*.87+bar*3.)*lee;
          vec2 velocity=vec2(speed,eddy*.23);
          float phase=fract(t*.185+coarse*.24),other=fract(phase+.5),blend=abs(2.*phase-1.);
          vec2 parcel=reach-velocity*(phase-.5)*5.4,parcel2=reach-velocity*(other-.5)*5.4;
          float streak=mix(streamNoise(parcel*vec2(.42,2.7)),streamNoise(parcel2*vec2(.42,2.7)),blend);
          float wrinkle=mix(streamNoise(parcel*vec2(1.18,5.2)+9.),streamNoise(parcel2*vec2(1.18,5.2)+9.),blend);
          float riffle=smoothstep(.03,.19,fall)+.46*smoothstep(.58,.85,bar)*mainFlow;
          float quiet=.23+.77*mainFlow;
          float wave=sin(flow.y*1.38-t*1.74+2.7*bar+1.2*flow.x);
          vec2 slope=dir*((streak-.5)*.21+wave*(.022+.064*riffle))*quiet*(1.-smoothstep(.48,2.2,px));
          slope+=lateral*((wrinkle-.5)*.15*quiet+.041*eddy)*(1.-smoothstep(.12,.79,px));
          // Overlapping moving parcels keep riffles attached to a bend.
          float clarity=1.-smoothstep(.25,1.65,px);
          float rills=mix(streamNoise(parcel*vec2(.73,1.36)),streamNoise(parcel2*vec2(.73,1.36)),blend);
          slope+=clarity*(dir*((rills-.5)*.19)+lateral*((streak-.5)*.12))*(.37+.63*mainFlow);
          float runStrength=smoothstep(.17,1.16,fromBank-wetLine)*smoothstep(.15,1.55,halfWidth);
          float shoal=clamp(.3+.46*riffle+.45*(1.-pool)+.26*edge,0.,1.);
          vec4 split=shoalRun(wp.xz,dir,t,px,1.16,streak,runStrength*shoal);
          slope-=split.xy;
          vec3 fold=riverFolds(reach,parcel,parcel2,blend,t,bar,coarse);
          if(station>=0.)slope+=(dir*fold.x+lateral*fold.y)*(.038+.064*quiet)*runStrength;
          vec3 n=normalize(vec3(-slope.x,1.,-slope.y)),v=normalize(cameraPosition-wp),ref=reflect(-v,n);
          vec3 skyLight=texture2D(sky,vec2(.5+atan(ref.z,ref.x)*.159155,.5+asin(clamp(ref.y,-1.,1.))*.31831)).rgb;
          ${valley?`if(station>=0.){
            // The actual granite and crown silhouettes vary on every bend.
            // Sample the incoming ray on either side of this stretch before
            // the live near-bank reflection resolves individual moving trees.
            float first=floor(station);
            vec4 a=surveyedBank(first,ref),b=surveyedBank(min(first+1.,${Object.values(valley.reaches).reduce((end,[start,count])=>Math.max(end,start+count-1),0)}.),ref);
            skyLight=mix(mix(skyLight,a.rgb,a.a),mix(skyLight,b.rgb,b.a),fract(station));
          }` : ''}
          vec2 reflectedUv=mirrorUv.xy/max(.01,mirrorUv.w);
          vec4 deflection=reflectProjection*vec4(ref-vec3(-v.x,v.y,-v.z),0.);
          // A small tilt can throw the image of a distant peak very far
          // across a pool. Trees rooted at its lip move much less. Filter
          // the projection separately from the light on the short ripples.
          float throwScale=mix(.012,.082,smoothstep(.25,9.,fromBank))*(.59+.46*mainFlow);
          vec2 shift=(deflection.xy-reflectedUv*deflection.w)*throwScale;
          reflectedUv+=shift/(1.+abs(shift)*vec2(19.,11.));
          float border=min(min(reflectedUv.x,1.-reflectedUv.x),min(reflectedUv.y,1.-reflectedUv.y));
          float nearby=1.-smoothstep(35.,95.,distance(wp.xz,reflectCentre.xz));
          float bankView=nearby*reflectionWeight*smoothstep(0.,.04,border)*step(.01,mirrorUv.w);
          skyLight=mix(skyLight,texture2D(sceneReflection,clamp(reflectedUv,.002,.998)).rgb,bankView);
          float thalweg=clamp(flow.x+channel.w*.32,-1.,1.);
          float depth=.045+mix(min(1.65,halfWidth*.16),min(.56,halfWidth*.19),desert)*(1.-thalweg*thalweg)*(.61+.75*pool);
          vec3 ray=refract(-v,n,.7502);
          vec2 bottom=wp.xz+depth*ray.xz/max(.24,-ray.y);
          vec3 stones=pow(texture2D(bed,bottom*.62).rgb,vec3(2.2));
          vec3 deposits=pow(texture2D(deposit,mat2(.8,-.6,.6,.8)*bottom*.43).rgb,vec3(2.2));
          vec3 substrate=mix(stones,deposits,smoothstep(.2,.81,bar+.19*edge+.13*channel.w*flow.x));
          substrate*=mix(vec3(.83,.95,.91),vec3(1.29,.87,.63),desert);
          float caustic=exp(-18.*abs(streak+.53*wrinkle-.765))*(1.-smoothstep(.1,.7,px))*exp(-depth*.7);
          vec3 waterTone=mix(vec3(.027,.105,.080),vec3(.14,.114,.061),desert);
          if(station>=0.)waterTone=mix(vec3(.012,.039,.032),vec3(.032,.075,.053),pool*.65+.25*bar);
          vec3 body=mix(waterTone,substrate*(.81+.47*caustic),exp(-depth*mix(1.25,2.25,desert)/max(.51,-ray.y)));
          // The boulder line stays visible under thin water. Fade the mirror
          // through the clear, flowing centre toward the still backwaters.
          float margin=fromBank-wetLine;
          float flats=(1.-smoothstep(.12,3.9,margin))*stoneBank;
          float glade=smoothstep(.0,1.8,margin);
          float vein=streamNoise(wp.xz*.046+vec2(bar*.18,coarse*.28));
          vec3 deep=mix(vec3(.009,.067,.052),vec3(.025,.158,.127),vein);
          vec3 bedLight=substrate*vec3(.96,1.06,.88)*(.77+.6*pebble+.38*caustic);
          body=mix(body,mix(deep,bedLight,exp(-1.4*depth)),.54*mainFlow);
          body=mix(body,bedLight,flats*.82);
          body*=.68+.32*glade;
          float cosine=max(0.,dot(v,n));
          float transmittedAngle=sqrt(.4366+.5634*cosine*cosine);
          float rs=(cosine-1.333*transmittedAngle)/(cosine+1.333*transmittedAngle);
          float rp=(1.333*cosine-transmittedAngle)/(1.333*cosine+transmittedAngle);
          float fr=.5*(rs*rs+rp*rp);
          float filaments=(1.-smoothstep(.025,.101,abs(wrinkle-.56)))*smoothstep(.32,.70,streak);
          float aeration=smoothstep(.43,.76,coarse)*(.28*riffle+.39*lee);
          float foam=filaments*aeration*(1.-smoothstep(.22,1.1,px));
          float spark=pow(max(0.,dot(n,normalize(v+sun))),210.);
          vec3 c=mix(body,skyLight,fr*(.69+.31*glade))+vec3(.56,.44,.26)*spark;
          float white=smoothstep(.68,.90,wrinkle+.21*(rills-.5));
          float tumbling=smoothstep(.43,.81,bar+.42*riffle);
          c+=vec3(.36,.44,.40)*clarity*white*tumbling*(.26+.74*mainFlow);
          if(station>=0.){
            // A dark channel under the pines with bright patches of
            // broken water. The two parcels share the river's bend and
            // phase, so the pale streaks travel through each reach.
            float longRun=mix(streamNoise(parcel*vec2(.044,.17)),
                              streamNoise(parcel2*vec2(.044,.17)),blend);
            float lip=mix(streamNoise(parcel*vec2(.18,.33)),
                          streamNoise(parcel2*vec2(.18,.33)),blend);
            float broken=smoothstep(.41,.84,.58*longRun+.42*lip+.23*riffle);
            broken=mix(broken,.42,smoothstep(2.4,10.,px));
            float transmission=exp(-1.74*depth/max(.62,-ray.y));
            vec3 jade=mix(vec3(.004,.022,.018),vec3(.012,.089,.071),longRun);
            vec3 gravel=mix(jade,bedLight*.56,transmission);
            // The valley walls cut the sky down to a narrow opening.
            // Where the near bank is sheltered, even a bright reflected
            // cloud sits in the broken shadow of overhanging pines.
            float shade=streamNoise(wp.xz*.059+vec2(.31,.73)*longRun);
            float canopy=smoothstep(.03,.67,abs(flow.x)+.68*(shade-.5));
            vec3 banks=skyLight*(.15+.43*broken)*(.88-.57*canopy);
            vec3 current=mix(gravel,banks,fr+(.18+.29*broken)*(1.-fr));
            current+=vec3(.11,.153,.147)*broken*broken*riffle;
            current*=mix(vec3(.39,.57,.61),vec3(1.12,1.13,1.03),shade);
            float valleyWater=smoothstep(.15,2.3,margin)*smoothstep(42.,148.,length(wp-cameraPosition));
            c=mix(c,current,.98*valleyWater);
          }
          // A pale gravel shoulder beside a darker swift tongue. The
          // refraction and moving white lines share the same bed breaks.
          float shoulder=smoothstep(.29,.79,vein+.28*edge+.29*channel.w*flow.x);
          float downRun=runStrength*(1.-smoothstep(.71,3.6,px))*(1.-fr);
          vec3 riverbed=mix(vec3(.006,.060,.056),vec3(.047,.197,.151),shoulder);
          float whiteWater=0.;
          riverbed=mix(riverbed,bedLight*.79,exp(-depth*1.7));
          c=mix(c,riverbed*(.74+.55*streak),downRun*.53);
          if(station>=0.){
            // A clear pool reveals the gravel on the inside of a bend.
            // The steep outer bank reflects the trees along that shore.
            // Sample both parcels at the existing current speed so their
            // ripples advect through the turn without a phase reset.
            float eddies=mix(streamNoise(parcel*vec2(.31,.69)),
                             streamNoise(parcel2*vec2(.31,.69)),blend);
            float riffles=mix(streamNoise(parcel*vec2(2.7,1.1)+.63*eddies),
                              streamNoise(parcel2*vec2(2.7,1.1)+.63*eddies),blend);
            float resolved=1.-smoothstep(.08,.37,px);
            float cut=smoothstep(.23,.82,.37*coarse+.37*bar+.26*pool);
            float brokenFace=clamp(.5+2.6*dot(n.xz,v.xz)+.75*resolved*(riffles-.5),0.,1.);
            float path=depth/max(.60,-ray.y);
            vec3 bedReturn=bedLight*exp(-vec3(2.68,1.8,2.1)*path);
            vec3 green=mix(vec3(.002,.020,.019),vec3(.014,.075,.059),cut);
            vec3 transmission=green*(1.-exp(-2.5*path))+bedReturn;
            float pines=smoothstep(.23,.89,abs(flow.x)+.33*(coarse-.5));
            vec3 reflectedBank=skyLight*vec3(.68,.80,.91)*(.83-.53*pines);
            float share=clamp(fr+(.022+.11*cut)*(.68+.72*brokenFace),0.,1.);
            vec3 poolLight=mix(transmission,reflectedBank,share);
            poolLight*=.48+.94*brokenFace+.51*(eddies-.5);
            poolLight+=vec3(.083,.106,.117)*resolved*smoothstep(.5,.90,riffles)*cut;
            float seam=smoothstep(.63,.90,.46*wrinkle+.54*riffles);
            poolLight+=vec3(.22,.25,.23)*resolved*seam*(.15+.85*riffle);
            // Deeper runs absorb the bright return of the valley floor.
            // The reflected bank breaks up across short waves carried by
            // the same two parcels as the foam, including at phase wraps.
            vec2 bend=vec2(1.23*bar+.81*eddies,.77*coarse+.39*rills);
            vec2 rate=vec2(2.83,1.24);
            float ruck=mix(streamNoise(parcel*rate+bend),streamNoise(parcel2*rate+bend),blend);
            float sharp=1.-smoothstep(.053,.24,px);
            float back=clamp((rills-.5)*.49+(ruck-.5)*sharp+.76*dot(n.xz,v.xz),-.46,.46);
            float shine=.021+.979*pow(1.-clamp(v.y+back,.04,1.),5.);
            vec3 through=mix(vec3(.003,.037,.034),bedLight,exp(-2.54*path));
            vec3 mirror=skyLight*mix(vec3(.57,.72,.79),vec3(.075,.14,.12),pines);
            float poolShade=.36+.64*smoothstep(.19,.86,coarse+.19*eddies);
            vec3 stream=mix(through,mirror,clamp(.018+.85*shine,.0,.93))*poolShade;
            stream*=clamp(.81-1.25*back+.49*(streak-.5),.38,1.57);
            // Flecks stretch out behind high gravel, leaving the deep
            // pockets clear enough for the reflection to reappear.
            float tongue=smoothstep(.45,.86,.54*bar+.32*coarse+.31*riffle);
            float wash=smoothstep(.43,.82,.49*streak+.27*wrinkle+.24*ruck);
            stream=mix(stream,vec3(.53,.64,.61),tongue*wash*sharp*.71);
            poolLight=mix(poolLight,stream,.94*(1.-smoothstep(.28,.97,px)));
            c=mix(c,poolLight,.91*smoothstep(.12,1.04,margin)*(1.-smoothstep(80.,184.,length(wp-cameraPosition))));
            // The dark side of a riffle sees the gravel bed. Its uphill
            // face returns the measured pine and granite silhouettes.
            float face=clamp(dot(v,n),.0,1.);
            float gleam=.021+.979*pow(1.-face,5.);
            float visible=smoothstep(-.02,.095,ref.y);
            vec3 reflected=skyLight*vec3(.38,.53,.59);
            vec3 below=mix(vec3(.004,.031,.022),bedLight*vec3(.71,.81,.65),exp(-2.21*path));
            below*=.43+.83*cut+.49*fold.z;
            float shareSky=clamp(.045+.84*gleam+.087*fold.z,.0,.93);
            vec3 resolvedPool=mix(below,reflected,shareSky*visible);
            resolvedPool*=.58+.74*fold.z;
            float tension=clamp(.16+.91*riffle+.47*split.z,.0,1.);
            float whiteLip=smoothstep(.44,.81,fold.z)*smoothstep(.41,.81,.6*streak+.4*ruck);
            resolvedPool+=vec3(.52,.63,.62)*tension*whiteLip*resolved;
            float inRun=smoothstep(.32,1.57,margin)*(1.-smoothstep(64.,169.,length(wp-cameraPosition)));
            float sheltered=smoothstep(.23,.84,.63*pool+.37*coarse);
            vec3 darkRun=vec3(.003,.023,.021)+below*.38;
            float deepLine=smoothstep(.16,.89,depth)*(.64+.33*coarse);
            resolvedPool=mix(resolvedPool,darkRun,.56*deepLine*(1.-gleam));
            float braid=mix(riverLace(reach,parcel,px,tension),
                            riverLace(reach,parcel2,px,tension),blend);
            whiteWater=braid*(1.-.49*sheltered);
            c=mix(c,resolvedPool,inRun*.82);
          }
          c=mix(c,deposits*vec3(.61,.76,.69)+.018,split.w*.84*(1.-fr));
          if(station>=0.){
            // A bar forms over fixed gravel. The refracted ray travels
            // less far here than it does through the clear central pool.
            float toe=margin-1.45*bar-.88*macro;
            float run=smoothstep(.18,5.9,toe+1.81*(vein-.5));
            float barDepth=depth*mix(.12,1.,run)*(1.-.61*smoothstep(.47,.86,.67*vein+.33*macro));
            vec2 stonePoint=wp.xz+ray.xz*barDepth/max(.54,-ray.y);
            float waterPath=barDepth/max(.54,-ray.y);
            float openBed=exp(-2.74*waterPath);
            float visible=1.-smoothstep(76.,185.,length(wp-cameraPosition));
            vec3 floorColor=bedLight;
            if(px<.68)floorColor=riverGravel(stonePoint*1.86,px*1.86,sun,substrate,.28);
            vec3 emerald=mix(vec3(.004,.028,.025),vec3(.007,.086,.069),vein);
            vec3 gravel=mix(emerald,floorColor*vec3(.72,.92,.82),openBed);
            float tilt=clamp(.48+dot(n.xz,v.xz)*2.87+.41*(fold.z-.5),0.,1.);
            // Preserve the dark silhouette of the bank against sunlit
            // cloud. A curled facet facing away from the eye is brighter.
            float face=clamp(dot(v.xz,n.xz)*4.5+.44*(fold.z-.5),-.49,.49);
            float skyWindow=smoothstep(.09,.63,v.y);
            float share=fr+(1.-fr)*(.31-.24*skyWindow)*(.72-.68*face);
            vec3 canopy=skyLight*vec3(.76,.90,.93)*(.49+.51*bankView);
            vec3 flowLight=mix(gravel,canopy,share*smoothstep(-.13,.11,ref.y));
            flowLight*=clamp(.87-.85*face+.34*(fold.z-.5),.42,1.41);
            float bankShade=smoothstep(.04,3.1,margin);
            float edgeLight=1.-smoothstep(.15,1.54,toe);
            vec3 dark=mix(vec3(.002,.022,.024),vec3(.004,.078,.063),pool);
            flowLight=mix(flowLight,dark,run*(.23+.19*vein)*(1.-.82*fr)*(1.-bankView));
            vec3 wetRock=floorColor*vec3(.76,.66,.57)*(.38+.73*macro);
            flowLight=mix(flowLight,wetRock,edgeLight*(1.-.37*fr));
            flowLight*=.41+.59*bankShade;
            c=mix(c,flowLight,visible*(.96-.41*split.z));
            c+=vec3(.37,.46,.47)*whiteWater*visible*(.62+.51*riffle);
          }
          foam=max(foam,split.z*(.38+.61*shoal));
          if(station>=0.){
            // Under the overhanging bank the wet gravel is darker than
            // the dry bars. Vary the extent in metres along each bend.
            float toe=margin+.72*(bar-.5)+.39*(macro-.5);
            float shade=(1.-smoothstep(.15,1.8+1.4*coarse,toe))*stoneBank;
            vec3 cobble=substrate*vec3(.39,.36,.30)*(.41+.66*pebble);
            vec3 rim=mix(cobble,vec3(.017,.043,.038),smoothstep(.09,1.1,depth));
            c=mix(c,rim,shade*(.79-.23*fr));
          }
          // Separate froth over stones from the long, clear runs. Let the
          // bubbles stretch with the current and dissolve as they recede.
          float bubbles=mix(parcelNoise(parcel*vec2(1.73,4.37)+rills),
                            parcelNoise(parcel2*vec2(1.73,4.37)+rills),blend);
          float frothMask=smoothstep(.28,.76,.5*bubbles+.32*wrinkle+.18*fold.z);
          foam*=mix(.29,.09+.76*frothMask,1.-smoothstep(.067,.27,px));
          foam*=.41+.59*shoal;
          // The Merced runs clear over granite sand and cobbles, and turns deep
          // green where it swings into the outer bank of a bend.
          float bend=clamp(channel.w*3.6,-1.,1.);
          float deepSide=smoothstep(0.,.75,-flow.x*bend),barSide=smoothstep(-.1,.7,flow.x*bend);
          // The valley walls close in the sky: what the water returns is the bluer,
          // higher part of it, and bright cloud loses its glare.
          if(station>=0.){
            skyLight*=vec3(.60,.76,.98);
            skyLight/=1.+2.2*max(0.,dot(skyLight,vec3(.21,.72,.07))-.16);
          }
          // A ragged grassy lip in place of an even edge.
          float fray=streamNoise(wp.xz*.83+3.);
          if(fromBank<1.35*stoneBank*fray*fray*(1.-.7*deepSide))discard;
          vec3 merced;float shallows;
          float daylight=mix(.46,1.,texture2D(sunMask,clamp(vec2(.5+wp.x/11000.,.5-wp.z/11000.),.001,.999)).r);
          {
            // Deep and dark along most of its course; the bed shows only near
            // the edges and over the shelf inside a bend.
            float shelf=smoothstep(.04,1.,margin/max(1.6,halfWidth*(.52+.45*barSide*abs(bend)-.40*deepSide)));
            float hollow=.5*pool+.5*streamNoise(wp.xz*.043+vec2(7.,3.));
            float water=.05+clamp(halfWidth*.19,.4,2.3)*shelf*(.55+1.05*smoothstep(.22,.74,hollow))
              +1.4*deepSide*shelf;
            vec3 under=refract(-v,n,.7502);
            vec2 at=wp.xz+under.xz*min(water,1.8)/max(.45,-under.y);
            float ripples=sin(dot(at,dir)*4.6+4.*streamNoise(at*.63))*(1.-smoothstep(.09,.50,px));
            vec3 sand=vec3(.27,.185,.085)*(.70+.54*streamNoise(at*.47)+.13*ripples);
            float drift=clamp(smoothstep(.40,.62,streamNoise(at*.17+vec2(2.,9.)))+.45*(1.-shelf),0.,1.);
            vec3 cobbles=pow(texture2D(deposit,mat2(.8,-.6,.6,.8)*at*.37).rgb,vec3(2.2))*vec3(1.30,1.12,.86);
            vec3 bedColor=mix(sand,cobbles,drift);
            float sunkRock=smoothstep(.66,.78,streamNoise(at*.71+vec2(13.,5.)))*(1.-smoothstep(.5,1.6,px));
            bedColor=mix(bedColor,vec3(.030,.036,.022),.82*sunkRock);
            float sunk=water*(1.+1./max(.45,-under.y));
            vec3 pass=exp(-sunk*vec3(.95,.42,.55));
            vec3 clearWater=(bedColor*pass+mix(vec3(.003,.030,.022),vec3(.001,.012,.012),smoothstep(.9,2.4,water))*(1.-pass))*daylight;
            float graze=1.-clamp(dot(n,v),0.,1.);
            float slick=mix(streamNoise(parcel*vec2(.13,.85)+4.),streamNoise(parcel2*vec2(.13,.85)+4.),blend);
            float gloss=clamp(.05+.80*graze*graze*graze+.34*(slick-.5)*(1.-smoothstep(1.2,3.5,px)),.03,.66);
            vec3 mirrored=skyLight*vec3(.66,.80,1.);
            // Forest lines both banks: its crowns hang upside down in the water,
            // ragged toward the middle where the sky and the cliffs show.
            float crowns=streamNoise(vec2(flow.y*.23,sign(flow.x)*13.+.5))-.5
              +.55*(streamNoise(vec2(flow.y*.81,sign(flow.x)*5.+.5))-.5)
              +.22*(streamNoise(wp.xz*.9+9.)-.5);
            float reach=margin/max(2.,halfWidth)+.95*crowns+.16*(slick-.5);
            float wooded=(1.-smoothstep(.44,.66,reach))*(1.-.75*barSide*smoothstep(.2,.6,abs(bend)));
            mirrored=mix(mirrored,vec3(.006,.017,.010)*(.6+.8*streamNoise(vec2(flow.y*1.7,margin*.22))),
              wooded*(.94-.55*bankView));
            merced=mix(clearWater,mirrored,max(gloss,.74*wooded))+vec3(.50,.40,.24)*spark*daylight*(1.-wooded);
            shallows=(1.-smoothstep(.10,.95,water))*(1.-.6*wooded);
          }
          c=merced;
          c*=1.-.16*(1.-smoothstep(.0,.38,fromBank-wetLine));
          // The current's own light has been laid over the water above. Give the
          // bed back in the shallows, where it shows through.
          c=mix(c,merced,.52+.40*shallows);
          {
            // Light riding on the current: short bright creases and dark
            // troughs, carried downstream with the two parcels.
            float closeUp=1.-smoothstep(.20,.95,px);
            float crease=mix(streamNoise(parcel*vec2(.62,2.1)+vec2(3.,.7*streak)),
                             streamNoise(parcel2*vec2(.62,2.1)+vec2(3.,.7*streak)),blend);
            c*=1.+closeUp*(.62*(crease-.5)+.34*(rills-.5));
            c+=skyLight*vec3(.20,.25,.30)*closeUp*smoothstep(.66,.84,crease+.30*(wrinkle-.5));
          }
          c+=vec3(.26,.33,.34)*whiteWater*(.20+.55*riffle)*(1.-smoothstep(.4,1.6,px))*daylight;
          {
            // Point bars build on the inside of each bend; elsewhere sand lies
            // only in patches. Cut banks drop dark soil along the outer side.
            // Bars build only where the river swings: nowhere else.
            float width=stoneBank*6.4*barSide*smoothstep(.16,.55,abs(bend))
              *smoothstep(.22,.66,streamNoise(vec2(flow.y*.021,sign(flow.x)*5.3+8.)));
            width*=.45+1.1*streamNoise(wp.xz*.23+vec2(1.,7.));
            float torn=(streamNoise(wp.xz*.78)-.5)*1.5+(streamNoise(wp.xz*2.3+4.)-.5)*.55;
            float bank=wetLine+width+torn*min(1.,.35+width);
            float onBank=(1.-smoothstep(-max(px,.12),max(px,.12),fromBank-bank))*smoothstep(.15,.9,width);
            float grain=streamNoise(wp.xz*2.3),patchy=streamNoise(wp.xz*.29+vec2(8.,2.));
            vec3 stonesDry=pow(texture2D(deposit,wp.xz*.29).rgb,vec3(2.2))*vec3(1.12,1.06,.94)*daylight;
            vec3 sandDry=vec3(.215,.180,.122)*(.66+.68*grain)*daylight;
            float height=clamp((bank-fromBank)/max(.6,width),0.,1.);
            vec3 dry=mix(sandDry,stonesDry,smoothstep(.35,.62,patchy+.30*height-.12));
            dry*=mix(1.,.46,1.-smoothstep(0.,.55,bank-fromBank));
            // Sedge takes hold along the back of the bar.
            vec3 sedge=mix(vec3(.022,.040,.014),vec3(.066,.078,.028),smoothstep(.42,.68,streamNoise(wp.xz*.13+3.)))
              *(.45+1.1*grain)*daylight;
            float back=1.-smoothstep(.25,1.1+1.6*patchy,fromBank-wetLine*.35+torn*.6);
            dry=mix(dry,sedge,back);
            c=mix(c,dry,onBank);
            float cut=deepSide*smoothstep(.25,.7,abs(bend)+.5*(streamNoise(wp.xz*.11+6.)-.35))*(1.-onBank);
            float soil=1.-smoothstep(.55,1.15+.5*patchy,fromBank+torn*.5-wetLine*.4);
            c*=1.-.55*cut*(1.-smoothstep(.2,2.6,fromBank-wetLine));
            c=mix(c,vec3(.030,.021,.012)*(.55+.9*grain)*daylight,cut*soil);
            // Turf overhangs the lip on both kinds of bank.
            float turf=1.-smoothstep(.45,1.35,fromBank+torn*1.15+(patchy-.5)*1.6-.25*wetLine*(1.-cut));
            c=mix(c,sedge*.85,turf);
            foam*=(1.-onBank)*(1.-turf)*.55;
          }
          gl_FragColor=vec4(mix(c,vec3(.65,.70,.65),foam*.75),1.);
          #include <colorspace_fragment>
        }`});
    const waStream=window.aerieWaterOpacity?.bind(T,['river_bank']);
    if(waStream){
      Object.assign(m.uniforms,waStream.uniforms);
      m.fragmentShader=waStream.shader+'\n'+m.fragmentShader
        .replace('vec3 n=normalize(vec3(-slope.x,1.,-slope.y)),v=',`
          float key=floor((flow.y+sin(flow.y*.12)*1.4)/12.);
          float seed=waHash(vec2(key,sign(flow.x)));
          float life=fract((t+key*.78)/(4.2+seed*4.));
          float along=(flow.y-key*12.)/12.;
          vec2 waStreamFoam=waCell(vec2(along-.19*life,
            .21+fromBank*.64),${waStream.choices.river_bank},seed);
          waStreamFoam.x*=smoothstep(.14,.42,fromBank)*(1.-smoothstep(1.1,2.4,fromBank))*
            (1.-smoothstep(.49,1.4,px))*(.42+.58*lee);
          slope+=lateral*sign(flow.x)*waStreamFoam.x*.17;
          vec3 n=normalize(vec3(-slope.x,1.,-slope.y)),v=`)
        .replace('gl_FragColor=vec4(mix(c,vec3(.65,.70,.65),foam*.75),1.);',`
          c+=max(skyLight,vec3(.12,.21,.24))*waStreamFoam.x*.29;
          gl_FragColor=vec4(mix(c,vec3(.65,.70,.65),foam*.75),1.);`);
    }
    const mesh=new T.Mesh(g,m);mesh.name='Mapped stream channels';scene.add(mesh);
    // Keep with the shader above: `nearby` ends at 95 m, and `shift/(1.+abs(shift)*vec2(19.,11.))`
    // stays under a nineteenth of the frame across and an eleventh up.
    mesh.userData.reflectionReach={reach:95,across:1/19,up:1/11};
    const unmirrored=/Low meadow|Woodland regeneration|Surveyed stand crowns|Turf depth|approach|tussock|erratic|ledge/;
    w.reflectLocalWater=(surface,plane)=>window.attachLocalWaterReflection(T,surface,plane,unmirrored);
    w.reflectLocalWater(mesh,(eye,centre,normal)=>{
      let best=105*105;
      for(let col=Math.floor((eye.x-95)/64);col<=Math.floor((eye.x+95)/64);col++)for(let row=Math.floor((eye.z-95)/64);row<=Math.floor((eye.z+95)/64);row++){
        for(const [ax,az,bx,bz,r,ay,by] of cells.get(col+','+row)||[]){
          const dx=bx-ax,dz=bz-az,ds=dx*dx+dz*dz||1;
          const along=Math.max(0,Math.min(1,((eye.x-ax)*dx+(eye.z-az)*dz)/ds));
          const x=ax+dx*along,z=az+dz*along,y=ay+(by-ay)*along;
          const distance=(x-eye.x)**2+(z-eye.z)**2+(y-eye.y)**2;if(distance>=best)continue;
          best=distance;centre.set(x,y,z);normal.set(-dx*(by-ay)/ds,1,-dz*(by-ay)/ds).normalize();
        }
      }
      return Math.max(0,Math.min(1,(105-Math.sqrt(best))/32));
    });
    const update=w.update.bind(w);w.update=(dt,t,p)=>{clock.value=t;if(p)dressing(p);update(dt,t,p);};
  }
  // Willow clumps and drift logs along the Merced, in blocks so that only the
  // reaches in view are drawn.
  function riverDressing(T,scene,w,shore){
    let seed=19;const rand=()=>(seed=seed*48271%2147483647)/2147483647;
    const build=(positions,normals,colors)=>{
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
      g.setAttribute('color',new T.Float32BufferAttribute(colors,3));return g;
    };
    // A willow is many narrow leaves in a few drooping heads over thin stems.
    function willow(){
      const P=[],N=[],C=[],put=(v,n,c)=>{P.push(...v);N.push(...n);C.push(...c);};
      for(let head=0;head<9;head++){
        const a=head*2.39996,out=head?.30+.55*rand():0,top=head?.45+.40*rand():.86;
        const cx=Math.cos(a)*out,cz=Math.sin(a)*out,cy=top*(1.-.25*out),size=.34+.14*rand();
        const tone=rand();
        for(let k=0;k<32;k++){
          const up=rand()*1.7-.7,round=Math.sqrt(Math.max(0,1-up*up)),b=rand()*6.2832;
          const dx=Math.cos(b)*round,dz=Math.sin(b)*round,reach=size*(.55+.5*rand());
          const at=[cx+dx*reach,Math.max(.04,cy+up*reach*.75),cz+dz*reach];
          // Leaves hang a little, turned at random about their own stalk.
          const long=.085+.060*rand(),wide=long*.32,turn=rand()*6.2832;
          const axis=[dx*.55+Math.cos(turn)*.45,-.35+up*.4,dz*.55+Math.sin(turn)*.45];
          const side=[-axis[2],.35*(rand()-.5),axis[0]],l=Math.hypot(...side)||1;
          const n=[dx*.7,up*.6+.55,dz*.7],m=Math.hypot(...n);
          const light=(.55+.6*Math.max(0,up+.35))*(.8+.4*rand());
          const c=[(.085+.075*tone)*light,(.135+.060*tone)*light,.030*light];
          const nn=[n[0]/m,n[1]/m,n[2]/m];
          put(at.map((v,i)=>v-side[i]/l*wide),nn,c);
          put(at.map((v,i)=>v+side[i]/l*wide),nn,c);
          put(at.map((v,i)=>v+axis[i]*long*1.9),nn,c);
        }
        const stem=[.085,.040,.022];
        put([cx*.12-.012,-.05,cz*.12],[cx,.4,cz+.01],stem);put([cx*.12+.012,-.05,cz*.12],[cx,.4,cz+.01],stem);
        put([cx,cy,cz],[cx,.4,cz+.01],stem);
      }
      return build(P,N,C);
    }
    // A drift log: bleached, tapering, with a stub or two and a broken end.
    function drift(){
      const P=[],N=[],C=[],sides=7,steps=5;
      const ring=(t)=>{
        const r=(.5-.18*t)*(t<.06?1.45:1),bow=.16*Math.sin(t*3.6);
        return Array.from({length:sides+1},(_,k)=>{
          const a=k/sides*6.2832,n=[0,Math.cos(a),Math.sin(a)];
          return {v:[t-.5,n[1]*r,bow+n[2]*r],n,a};
        });
      };
      const tone=(q,t)=>{
        const c=.80+.35*Math.abs(Math.sin(q.a*7.+t*13.));
        return [.215*c,.180*c,.135*c];
      };
      const put=(q,t,shade)=>{P.push(q.v[0]*14,q.v[1],q.v[2]);const l=Math.hypot(...q.n);N.push(q.n[0]/l,q.n[1]/l,q.n[2]/l);C.push(...tone(q,t).map(v=>v*(shade||1)));};
      for(let j=0;j<steps;j++){
        const a=ring(j/steps),b=ring((j+1)/steps);
        for(let k=0;k<sides;k++){
          for(const [q,t] of [[a[k],j],[a[k+1],j],[b[k+1],j+1],[a[k],j],[b[k+1],j+1],[b[k],j+1]])put(q,t/steps);
        }
      }
      for(const [end,t] of [[ring(0),0],[ring(1),1]]){
        const mid={v:[t-.5,0,.16*Math.sin(t*3.6)],n:[t?1:-1,0,0],a:0};
        for(let k=0;k<sides;k++)for(const q of [mid,end[k],end[k+1]])put({v:q.v,n:[t?1:-1,0,0],a:q.a},t,.7);
      }
      // Root plate and broken limbs.
      for(const [t,a,reach] of [[0,.2,1.5],[0,1.6,1.3],[0,3.1,1.2],[0,4.6,1.4],[.42,.6,1.7],[.68,5.4,1.2]]){
        const x=(t-.5)*14,dy=Math.cos(a),dz=Math.sin(a),lean=t?.9:-.5,w0=.17,bow=.16*Math.sin(t*3.6);
        const tip=[x+lean*reach*.6,dy*reach,bow+dz*reach];
        for(const [u,v] of [[[-w0,0,0],[0,-dz*w0,dy*w0]],[[0,-dz*w0,dy*w0],[w0,0,0]],[[w0,0,0],[0,dz*w0,-dy*w0]],[[0,dz*w0,-dy*w0],[-w0,0,0]]]){
          for(const p of [[x+u[0],u[1]+dy*.25,bow+u[2]+dz*.25],[x+v[0],v[1]+dy*.25,bow+v[2]+dz*.25],tip]){
            P.push(...p);N.push(0,dy*.8+.4,dz*.8);C.push(.17,.14,.105);
          }
        }
      }
      return build(P,N,C);
    }
    const sun=w.sunDirection.clone().normalize();
    const material=new T.ShaderMaterial({side:T.DoubleSide,vertexColors:true,uniforms:{sun:{value:sun}},
      vertexShader:`varying vec3 tone,face,wp;void main(){
        vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);wp=p.xyz;
        face=normalize(mat3(instanceMatrix)*normal);
        tone=color;
        #ifdef USE_INSTANCING_COLOR
        tone*=instanceColor;
        #endif
        gl_Position=projectionMatrix*viewMatrix*p;}`,
      fragmentShader:`uniform vec3 sun;varying vec3 tone,face,wp;void main(){
        vec3 n=normalize(face);
        vec3 fill=mix(vec3(.30,.32,.22),vec3(.56,.72,.98),.5+.5*n.y);
        float facing=clamp(dot(n,sun)*.7+.3,0.,1.);
        vec3 c=tone*(fill+vec3(1.45,1.28,.95)*facing);
        c=mix(c,vec3(.30,.38,.47),clamp(distance(wp,cameraPosition)*.00005,0.,.22));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`});
    const shapes={willow:willow(),drift:drift()},blocks=new Map(),size=320;
    const add=(kind,matrix,x,z,shade)=>{
      const key=kind+':'+Math.floor(x/size)+','+Math.floor(z/size);
      if(!blocks.has(key))blocks.set(key,{kind,list:[],x:(Math.floor(x/size)+.5)*size,z:(Math.floor(z/size)+.5)*size});
      blocks.get(key).list.push([matrix,shade]);
    };
    const dummy=new T.Object3D(),ground=(x,z)=>w.habitat.surface(x,z);
    for(const s of shore){
      if(s.half<6)continue; // the river itself, not the steep side creeks
      for(const side of [-1,1]){
        // Willows gather in thickets, thickest behind the point bars.
        const thicket=Math.sin(s.run*.031+side*2.1+s.number)+Math.sin(s.run*.083+side*5.+s.number*3.);
        const inside=side*s.bend>.06;
        if(rand()<(thicket>.55?.42:thicket>-.2?.07:.012)*(inside?1.35:1)){
          const off=(rand()-.30)*4.2,along=(rand()-.5)*3.5;
          const x=s.x+s.nx*(s.half+off)*side-s.nz*along,z=s.z+s.nz*(s.half+off)*side+s.nx*along;
          const tall=1.7+2.6*rand()*rand()+(thicket>1.?.8:0);
          dummy.position.set(x,Math.max(ground(x,z),s.level-.15),z);
          dummy.rotation.set(0,rand()*6.2832,0);dummy.scale.set(tall*(.55+.28*rand()),tall,tall*(.55+.28*rand()));
          dummy.updateMatrix();
          const warm=rand();
          add('willow',dummy.matrix.clone(),x,z,[.88+.45*warm,.92+.22*warm,.85+.2*rand()]);
        }
        // Logs strand on the bars and hang off the undercut banks.
        if(rand()<(Math.abs(s.bend)>.12?.040:.017)){
          const reach=5+6*rand(),angle=Math.atan2(s.nx,-s.nz)+(rand()<.5?0:Math.PI)+(rand()-.5)*1.5;
          const off=-rand()*3.2;
          const x=s.x+s.nx*(s.half+off)*side,z=s.z+s.nz*(s.half+off)*side,thick=.55+.5*rand();
          dummy.position.set(x,Math.max(s.level+thick*.16,ground(x,z)+thick*.3),z);
          dummy.rotation.set(rand()*.5,angle,(rand()-.5)*.07);dummy.scale.set(reach/14,thick,thick);
          dummy.updateMatrix();
          const grey=.75+.5*rand();
          add('drift',dummy.matrix.clone(),x,z,[grey,grey,grey*1.04]);
        }
      }
    }
    const meshes=[],colour=new T.Color();
    for(const {kind,list,x,z} of blocks.values()){
      const mesh=new T.InstancedMesh(shapes[kind],material,list.length);
      list.forEach(([matrix,shade],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,colour.setRGB(...shade));});
      mesh.name=kind==='willow'?'Merced willows':'Merced drift logs';
      mesh.userData.centre=[x,z];mesh.computeBoundingSphere();mesh.matrixAutoUpdate=false;
      scene.add(mesh);meshes.push(mesh);
    }
    return eye=>{for(const mesh of meshes){const [x,z]=mesh.userData.centre;mesh.visible=Math.hypot(eye.x-x,eye.z-z)<760;}};
  }
  window.addFlightWater=(T,scene,w)=>{
    lakes(T,scene,w);
    if(w.region==='yosemite')streams(T,scene,w);
  };
})();
