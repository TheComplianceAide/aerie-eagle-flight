// Signed distance inside the moving squall, shared by rain and thunder.
function calderaStormDepth(x,z,t){
  const side=-.316228*x+.948683*z;
  const bend=175*Math.sin(side*.00073)+112*Math.sin(side*.00181+.7)+43*Math.sin(side*.0031);
  const raw=.948683*x+.316228*z+2590+t*17-bend+7000;
  return raw-18000*Math.floor(raw/18000)-7000;
}
window.aerieCalderaStormDepth=calderaStormDepth;
// Rain below the actual broken squall, including the gaps between its shafts.
window.aerieCalderaRain=function(x,y,z,t){
  const ease=(x,a,b)=>{const u=Math.max(0,Math.min(1,(x-a)/(b-a)));return u*u*(3-2*u);};
  const nearSide=-.316228*x+.948683*z;
  const local=calderaStormDepth(x,z,t);
  const broken=.70+.22*Math.cos(nearSide*.0019+.4)+.08*Math.sin(nearSide*.0043);
  const ribbon=ease(local,-94,58)*(1-ease(local,368,690));
  const core=ease(local,930,1430)*(1-ease(local,4600,5900));
  const cells=ease(.74*Math.sin(nearSide*.00117+.9)+.48*Math.sin(nearSide*.00273+.4)+.22*Math.sin(nearSide*.00645),-.46,.68);
  return Math.max(ribbon*broken,core*cells)*(1-ease(y,2730,3060));
};
// A squall crossing the caldera. A clear slot toward the low western sun
// remains visible below the bank. The pass, its shadow and the rain shafts
// occupy survey space and are seen from the same geometry in the lake mirror.
window.addCraterWeather=function addCraterWeather(T,scene,{sun,clock,sky,terrain,water}){
  const cloud=new T.TextureLoader().load('labrador-cloud-cover.webp');
  cloud.wrapS=cloud.wrapT=T.MirroredRepeatWrapping;
  const lobes=new T.TextureLoader().load('cloud-field.png');
  lobes.wrapS=lobes.wrapT=T.RepeatWrapping;
  const photo=new T.TextureLoader().load('crater-squall-clouds.webp');
  photo.colorSpace=T.SRGBColorSpace;photo.wrapS=T.RepeatWrapping;
  const arcus=new T.TextureLoader().load('crater-arcus-front.webp');
  arcus.colorSpace=T.SRGBColorSpace;
  const uniforms={calderaTime:clock,calderaSun:{value:sun},calderaCloud:{value:cloud},calderaCells:{value:lobes},calderaPhoto:{value:photo},calderaArcus:{value:arcus}};
  const surfaceFlow=window.getCanopyWind(T,scene);
  const front=`
    uniform float calderaTime;
    uniform vec3 calderaSun;
    const vec2 frontAxis=vec2(.948683,.316228),frontSide=vec2(-.316228,.948683);
    float frontHead(){return -2590.-calderaTime*17.;}
    float edgeCurve(float side){
      return 175.*sin(side*.00073)+112.*sin(side*.00181+.7)+43.*sin(side*.0031);
    }
    // Positive distance is inside the bank. Successive showers are
    // separated by 18 km, with several kilometres of clear air between.
    float stormDepth(vec2 pos){
      float raw=dot(pos,frontAxis)-frontHead()-edgeCurve(dot(pos,frontSide));
      return mod(raw+7000.,18000.)-7000.;
    }
    float rainLoad(float side){
      return smoothstep(-.46,.68,.74*sin(side*.00117+.9)+.48*sin(side*.00273+.4)+.22*sin(side*.00645));
    }
    // Project each sample toward the sun onto the broken cloud base. A
    // tilted, ragged-edged opening throws the same shafts through the moist
    // air and across the relief, lake and suspended eagle.
    const vec2 gapAxis=vec2(.789352,.613941),gapSide=vec2(-.613941,.789352);
    vec2 clearSlot(vec3 p){
      vec2 projected=p.xz+calderaSun.xz*max(0.,2940.-p.y)/calderaSun.y;
      float side=dot(projected,gapSide);
      float center=-3330.-calderaTime*18.+192.*sin(side*.00063)+87.*sin(side*.00183+.71);
      float width=245.+75.*sin(side*.00077+.3)+33.*cos(side*.0029);
      return vec2(dot(projected,gapAxis)-center,width);
    }
    float apertures(vec2 gap){
      float main=1.-smoothstep(gap.y*.28,gap.y*1.14,abs(gap.x));
      float split=1.-smoothstep(26.,104.,abs(gap.x-680.));
      return clamp(main+split*.69,0.,1.);
    }
    float craterShade(vec3 ground){
      vec2 projected=ground.xz+calderaSun.xz*max(0.,2940.-ground.y)/calderaSun.y;
      float k=stormDepth(projected),wide=dot(projected,frontSide);
      return smoothstep(-310.,330.,k)*(1.-smoothstep(4700.,7400.,k))*(.92+.08*rainLoad(wide))*(1.-apertures(clearSlot(ground)));
    }
    float slitIntegral(float x,float width){
      // Smooth penumbra, with the same integrated light as the slit.
      return .50*width*x*inversesqrt(x*x+.25*width*width);
    }
    float shaftSample(float a,float b,float width){
      if(abs(a-b)<.5){
        float r=(a+b)/width;
        return pow(1.+r*r,-1.5);
      }
      return abs((slitIntegral(b,width)-slitIntegral(a,width))/(b-a));
    }
    vec3 craterRays(vec3 color,vec3 ray,float farMetres){
      // Integrating each cross-section of the shaft prevents depth slices
      // and keeps the golden haze in front of the correct ridges.
      float nearAir=0.,farAir=min(farMetres,12500.);
      if(ray.y>.002)farAir=min(farAir,(2920.-cameraPosition.y)/ray.y);
      if(cameraPosition.y>2920.){
        if(ray.y>=-.002)return color;
        nearAir=(2920.-cameraPosition.y)/ray.y;
      }
      if(farAir<=nearAir)return color;
      float lengthRay=farAir-nearAir,through=0.,last=nearAir;
      vec2 prev=clearSlot(cameraPosition+ray*nearAir);
      for(int n=1;n<=3;n++){
        float f=float(n)/3.,d=nearAir+lengthRay*f*f;
        vec2 g=clearSlot(cameraPosition+ray*d);
        float w=.5*(g.y+prev.y);
        // Cloud edges broaden with distance below the deck.
        float blur=clamp(2920.-cameraPosition.y-ray.y*(last+d)*.5,0.,1100.)*.27;
        float lit=shaftSample(prev.x,g.x,w+blur)*w/(w+blur)+
                  .48*shaftSample(prev.x-680.,g.x-680.,98.+blur)*98./(98.+blur);
        through+=lit*(d-last)*exp(-.000094*(last+d)*.5);
        prev=g;last=d;
      }
      float forward=.11+.89*pow(max(0.,dot(ray,calderaSun)),4.);
      float light=1.-exp(-through*.00030*forward);
      return mix(color,vec3(.86,.66,.45),.20*light);
    }
    float rainAtDepth(vec3 p,float d,float side){
      float broken=.70+.22*cos(side*.0019+.4)+.08*sin(side*.0043);
      float ribbon=smoothstep(-94.,58.,d)*(1.-smoothstep(368.,690.,d));
      float main=smoothstep(930.,1430.,d)*(1.-smoothstep(4600.,5900.,d));
      return max(ribbon*broken,main*rainLoad(side))*(1.-smoothstep(2730.,3060.,p.y));
    }
    float dropCover(vec3 p){return rainAtDepth(p,stormDepth(p.xz),dot(p.xz,frontSide));}
    // Coordinates follow the front. Drops originate higher and farther
    // upwind. The same tilted sections reach the water at lake elevation.
    vec3 squallSection(vec3 p){
      float h=p.y-1881.;
      return vec3(dot(p.xz,frontAxis)-frontHead()+.22*h,
                  dot(p.xz,frontSide)+.16*h,h);
    }
    // A section of the bank is a finite ellipsoid in falling-rain space.
    // Integrate its chord to the first visible surface instead of stopping
    // a ray at a billboard. A tilted fall line stays anchored in reflections.
    float cellThreadAverage(float rate,float chord){
      // An unresolved periodic term averages across the view ray's chord;
      // it is not one bright or dark stripe at the sampled midpoint.
      float h=.5*rate*chord;
      return abs(h)<.03?1.-h*h/6.:sin(h)/h;
    }
    vec3 rainCell(vec3 origin,vec3 slope,vec2 center,vec2 size,float farAir){
      vec3 scale=vec3(1./size,.00094);
      vec3 rel=(origin-vec3(center,840.))*scale;
      vec3 axis=slope*scale;
      float rate=max(1.e-10,dot(axis,axis));
      float mid=-dot(rel,axis)/rate;
      vec3 closest=rel+mid*axis;
      float radius=1.-dot(closest,closest);
      if(radius<=0.)return vec3(0.);
      float halfChord=sqrt(radius/rate);
      float a=max(0.,mid-halfChord),b=min(farAir,mid+halfChord);
      if(b<=a)return vec3(0.);
      float t=(a+b)*.5;
      vec3 q=origin+t*slope;
      float h=q.z/1200.;
      float along=q.y-center.y;
      float drift=along+25.*sin(.007*along+3.4*h)+8.*sin(.023*along-4.1*h)+calderaTime*2.8;
      float tuft=sin(.015*drift+.52*sin(.023*drift+1.44*h));
      float chord=b-a,verticalRate=slope.z/1200.;
      float silk=sin(.044*drift+.83*tuft+.42*h)*cellThreadAverage(.044*slope.y+.42*verticalRate,chord)+
                 .61*sin(.089*drift+1.7*tuft)*cellThreadAverage(.089*slope.y,chord);
      float strands=.65+.185*tuft*cellThreadAverage(.015*slope.y,chord)+.113*silk+
                    .15*sin(.0063*drift+.48*h)*cellThreadAverage(.0063*slope.y+.48*verticalRate,chord);
      float billow=sin(along*.0047+1.2)+.39*sin(along*.016-.0029*q.x);
      float bottom=180.+183.*billow-152.*strands;
      float mist=smoothstep(bottom-265.,bottom+235.,q.z)*
                 (1.-smoothstep(876.+94.*billow,1380.+106.*billow,q.z));
      float fade=smoothstep(0.,.74,radius)*(1.-smoothstep(5100.,7850.,t));
      float load=(b-a)*mist*fade*max(.06,strands)*exp(-.00010*t);
      // West edges see scattered sunset. Deep rain faces reflect blue
      // skylight, with a cooler foot where spray collects over the water.
      float rim=smoothstep(.06,.97,-along/size.y+.17*tuft);
      return vec3(load,load*rim,load*smoothstep(.04,.58,h));
    }
    vec3 passingShowers(vec3 color,vec3 ray,float farAir){
      vec3 origin=squallSection(cameraPosition);
      origin.x=mod(origin.x+6000.,18000.)-6000.;
      vec3 slope=vec3(dot(ray.xz,frontAxis)+.22*ray.y,
                      dot(ray.xz,frontSide)+.16*ray.y,ray.y);
      vec3 rain=rainCell(origin,slope,vec2(2260.,370.),vec2(503.,1270.),farAir)
               +rainCell(origin,slope,vec2(3800.,-1420.),vec2(334.,677.),farAir)
               +rainCell(origin,slope,vec2(3230.,2350.),vec2(481.,959.),farAir);
      float alpha=1.-exp(-rain.x*.00135);
      float sunlight=pow(max(dot(ray,calderaSun),0.),3.);
      float warm=sunlight*(.21+.44*rain.y/max(.01,rain.x));
      vec3 silver=mix(vec3(.239,.326,.453),vec3(.049,.092,.168),rain.z/max(.01,rain.x));
      silver+=vec3(1.18,.49,.169)*warm;
      return mix(color,silver,min(.8,alpha));
    }
    vec3 craterCurtain(vec3 color,vec3 ray,float farMetres){
      // Integrate a finite, sheared precipitation volume. A ray which grazes
      // a shower now sees successively shorter wisps, rather than abruptly
      // entering an upright plane at the cloud edge.
      float nearAir=0.,farAir=min(farMetres,17600.);
      if(ray.y>.0001){
        nearAir=max(nearAir,(1770.-cameraPosition.y)/ray.y);
        farAir=min(farAir,(3460.-cameraPosition.y)/ray.y);
      }else if(ray.y<-.0001){
        nearAir=max(nearAir,(3460.-cameraPosition.y)/ray.y);
        farAir=min(farAir,(1770.-cameraPosition.y)/ray.y);
      }else if(cameraPosition.y<1770.||cameraPosition.y>3460.)return color;
      if(farAir<=nearAir)return color;
      float amount=0.,silver=0.,last=nearAir;
      for(int layer=1;layer<=10;layer++){
        float f=float(layer)*.1;
        float next=nearAir+(farAir-nearAir)*f*(.56+.44*f);
        vec3 p=cameraPosition+ray*(.5*(last+next));
        float above=clamp((p.y-1881.)/1320.,-.12,1.24);
        float fall=1.-above;
        vec2 rainOrigin=p.xz-frontAxis*(160.*fall+80.*fall*fall)-frontSide*225.*fall;
        float depth=stormDepth(rainOrigin);
        float side=dot(rainOrigin,frontSide);
        float broad=.54+.22*sin(side*.00110+1.25*fall)+.15*cos(side*.00192-.64*fall);
        float curls=.11*sin(.00337*side+.0011*depth+2.1*fall+.90*sin(side*.00153))+
                    .06*sin(side*.00655+3.0*fall);
        float load=smoothstep(.28,.78,broad+curls);
        float head=.05+.95*smoothstep(-700.,1090.,depth)*(1.-smoothstep(4100.,6960.,depth));
        float localBase=2875.+155.*sin(.00091*side)+72.*sin(.00223*side+.00033*depth);
        float evaporation=mix(1780.,2420.,1.-load)+126.*sin(.00171*side+.00045*depth);
        float column=smoothstep(evaporation-170.,evaporation+290.,p.y)*
                     (1.-smoothstep(localBase-275.,localBase+335.,p.y));
        // Rain falls in slanting sheets, with thin, brighter curtains
        // around the edges where light enters from underneath the cloud.
        float edge=smoothstep(-210.,90.,depth)*(1.-smoothstep(460.,1280.,depth));
        float threads=.52+.27*sin(.0123*side+1.6*fall+.70*curls*10.)
                        +.21*sin(.0197*side-3.1*fall+.52*broad*10.);
        float curtain=max(head*load,.82*edge*(.18+.82*threads));
        float ds=column*(next-last)*exp(-.000084*(last+next)*.5);
        amount+=curtain*ds;
        silver+=edge*(.32+.68*threads)*ds;
        last=next;
      }
      float sunward=pow(max(dot(ray,calderaSun),0.),5.);
      vec3 air=mix(vec3(.052,.068,.096),vec3(.37,.262,.180),sunward);
      // A thin illuminated edge scatters according to its optical
      // depth. A high silver fraction alone can also mean almost dry air.
      float shine=1.-exp(-.00065*silver);
      air+=vec3(.32,.19,.105)*shine*(.17+.83*sunward);
      // Backlighting picks out individual showers. Preserve the shelf
      // through the drier western air, including its reflection.
      float opacity=mix(.000185,.000062,sunward);
      return passingShowers(mix(color,air,1.-exp(-opacity*amount)),ray,farAir);
    }`;
  function extend(material,fields,where,replacement){
    Object.assign(material.uniforms,uniforms);
    material.fragmentShader=fields+'\n'+material.fragmentShader.replace(where,replacement);
    material.needsUpdate=true;
  }
  scene.userData.calderaCanopy={glsl:front.slice(0,front.indexOf('float slitIntegral')),
    uniforms:{calderaTime:clock,calderaSun:{value:sun}}};
  const skyLight=`
    uniform sampler2D calderaCloud,calderaCells,calderaPhoto,calderaArcus;
    vec3 craterSky(vec3 base,vec3 ray){
      float cosSun=max(0.,dot(ray,calderaSun));
      float glow=pow(cosSun,8.)*exp(-3.4*abs(ray.y-.093));
      // Recover the amber direct light and red scattering along the
      // horizon without erasing the photographic blue between the clouds.
      float horizon=exp(-2.9*abs(ray.y-.085));
      vec3 warm=base*vec3(1.09,.93,.76)+vec3(.045,.018,.006);
      base=mix(base,warm,horizon*(.26+.68*pow(cosSun,3.)));
      base+=vec3(.13,.064,.016)*glow;
      // A ray intersects the continuous, elongated section of each bank.
      // Its optical distance goes to zero at the silhouette. There are no
      // fixed raymarch layers to appear as vertical stripes near the sun.
      float crossing=dot(ray.xz,frontAxis);
      float depthAtEye=stormDepth(cameraPosition.xz);
      float clear=1.;vec3 light=vec3(0.);
      for(int i=-1;i<=1;i++){
        float start=depthAtEye+float(i)*18000.;
        vec2 scale=vec2(4530.,1190.);
        vec2 dir=vec2(crossing,ray.y)/scale;
        float speed=max(dot(dir,dir),1e-12);
        vec2 origin=vec2(start-3020.,cameraPosition.y-4030.)/scale;
        float closest=clamp(-dot(origin,dir)/speed,0.,26500.);
        vec3 probe=cameraPosition+closest*ray;
        float side=dot(probe.xz,frontSide);
        float centreHeight=4030.+210.*sin(side*.00068)+127.*sin(side*.00173+.3);
        float bend=edgeCurve(side)-edgeCurve(dot(cameraPosition.xz,frontSide));
        origin=vec2(start-3020.-bend,cameraPosition.y-centreHeight)/scale;
        float centre=-dot(origin,dir)/speed;
        vec2 offset=origin+centre*dir;
        float inside=1.-dot(offset,offset);
        float reach=sqrt(max(0.,inside)/speed);
        float enter=max(0.,centre-reach),leave=min(26500.,centre+reach);
        float distanceIn=max(0.,leave-enter);
        vec3 mid=cameraPosition+ray*.5*(enter+leave);
        vec2 field=vec2(dot(mid.xz,frontSide),dot(mid.xz,frontAxis))*.00031;
        float cumulus=texture2D(calderaCells,field).r;
        float wisps=texture2D(calderaCloud,field*2.36+vec2(.13,.21)).r;
        float load=(.42+.50*cumulus+.23*wisps)*(1.-smoothstep(14000.,26500.,max(0.,enter)));
        float amount=(1.-exp(-distanceIn*.00052*load))*smoothstep(0.,.48,inside);
        vec3 under=mix(vec3(.068,.074,.108),vec3(.31,.236,.210),.35*cumulus+.37*pow(cosSun,3.));
        light+=clear*amount*under;
        clear*=1.-amount;
      }
      // Resolve the turbulent cloud faces with a photographed storm sky.
      // The depth integral both reveals and extinguishes the photographic
      // lobes. Finite distance makes their perspective drift past the rim.
      float sweep=sin(calderaTime*17./18000.*6.28318)*.21;
      vec2 shift=clamp((cameraPosition.xz-vec2(-3410.,1770.))/16500.,-.44,.44)+frontAxis*sweep;
      vec3 heading=normalize(vec3(ray.x+shift.x,ray.y,ray.z+shift.y));
      float u=.414-atan(heading.z,heading.x)*.15915494;
      float v=clamp((asin(clamp(heading.y,-1.,1.))+.095)/1.666,0.,1.);
      vec3 photographed=texture2D(calderaPhoto,vec2(u,v)).rgb;
      float lit=.17+.83*pow(cosSun,2.7);
      photographed*=mix(vec3(.66,.69,.77),vec3(1.10,.95,.80),lit);
      photographed+=vec3(.034,.014,.006)*lit;
      float cloudDepth=1.-clear;
      float sector=smoothstep(.08,.82,crossing+.24*clamp(stormDepth(cameraPosition.xz)/3500.,-.9,1.));
      float high=smoothstep(-.025,.160,ray.y);
      float reach=mix(.43,.96,high)*sector;
      // The photographed front supplies the sky-visible boundary. Thin wisps
      // toward the sunny side must fade over angle as well as optical depth.
      float amount=max(cloudDepth*mix(.22,.84,sector),reach);
      vec3 resolved=mix(photographed,light/max(.001,cloudDepth),cloudDepth*.11);
      base=mix(base,resolved,amount);
      // The approaching arcus has a finite angular span. Project its
      // turbulent face relative to the same sun used for the open slot.
      // Away from this bank the rest of the photographic sky remains live.
      float az=atan(heading.z,heading.x)-atan(calderaSun.z,calderaSun.x);
      az=atan(sin(az),cos(az));
      // The trailing shelf wraps around the rim. Let its base lift away
      // from the western light, exposing the rain below the overhang.
      float flank=smoothstep(.18,2.16,az);
      float elevation=asin(clamp(heading.y,-1.,1.));
      vec2 plate=vec2(.097+az/3.32,.164+.125*smoothstep(.11,.72,az)+.19*flank+elevation*.97);
      // A cloud bank has no straight side or level top. Let cloud noise move
      // its outline, or the photograph's frame reads as a dark box in the sky.
      vec2 torn=vec2(az*.31,elevation*.83)+vec2(.41,.13);
      float tear=texture2D(calderaCloud,torn).r-.64+.8*(texture2D(calderaCells,torn*2.3).r-.50);
      vec2 outline=plate+vec2(.19,.34)*tear;
      float coverage=smoothstep(-.02,.27,outline.x)*(1.-smoothstep(.80,1.03,outline.x))*
        (1.-smoothstep(.66,1.14,outline.y))*smoothstep(-.075,.032,ray.y);
      vec3 shelf=texture2D(calderaArcus,clamp(plate,0.,1.)).rgb;
      float coal=smoothstep(2.25,4.3,shelf.r/max(.012,shelf.g))*(1.-smoothstep(.13,.37,plate.y));
      shelf=mix(shelf,vec3(.21,.142,.095)+.17*shelf,.91*coal);
      shelf*=mix(vec3(.96,1.01,1.06),vec3(1.09,.982,.89),glow);
      // Skylight reaches the outer flank through thinner, ice-rich cloud.
      float edge=flank*smoothstep(.25,.78,plate.y);
      shelf*=1.+edge*1.18;
      base=mix(base,shelf,coverage*(.95+.035*cloudDepth));


      // Sunlight just grazes the front. Resolve billows against the
      // neighbouring part of the same photographed bank toward the light.
      vec2 face=clamp(plate,0.,1.);
      vec3 upstream=texture2D(calderaArcus,clamp(face+vec2(-.019,-.008),0.,1.)).rgb*(1.+edge*1.18);
      float rim=max(0.,dot(shelf-upstream,vec3(.24,.63,.13)));
      float faceLight=pow(cosSun,3.)*coverage;
      vec3 storm=mix(vec3(.80,.86,.95),vec3(1.10,.97,.88),smoothstep(.05,.52,shelf.r));
      base*=mix(vec3(1.),storm,coverage*.94);
      base+=vec3(.82,.52,.27)*faceLight*(rim*.90+.07*smoothstep(.24,.88,shelf.r));
      // Light penetrates below the cloud deck and falls off away from
      // the sunset. Cool the open sky beyond the visible edge of the arcus.
      float slot=exp(-abs(ray.y-.049)*14.)*pow(cosSun,4.);
      base*=mix(vec3(.74,.82,.95),vec3(1.08,.97,.84),smoothstep(.10,.85,cosSun));
      base+=vec3(.24,.115,.042)*slot;
      // A cool underside below the arcus, with warm light catching the
      // sunward edge of each photographed billow. Also seen in the mirror.
      float recess=clamp(.33+.80*cloudDepth+.37*coverage,0.,1.);
      float amber=smoothstep(.38,.97,cosSun)*smoothstep(.048,.40,shelf.r);
      vec3 cloudLight=mix(vec3(.64,.73,.90),vec3(1.09,.99,.90),amber);
      base*=mix(vec3(1.),cloudLight,recess*.61);
      base+=vec3(.46,.30,.17)*faceLight*rim;
      // Retain the shadow between overlapping billows on the backlit face.
      base*=1.-coverage*.32*smoothstep(.01,.15,upstream.r-shelf.r);
      // Overlapping grades drift toward neon. Keep the hue a camera would hold.
      base=mix(vec3(dot(base,vec3(.2126,.7152,.0722))),base,.74);
      return craterRays(craterCurtain(base,ray,95000.),ray,95000.);
    }`;
  const skyLine='gl_FragColor=vec4(texture2D(map,uv).rgb,1.);';
  extend(sky.material,front+skyLight,skyLine,skyLine+`
    /* before local precipitation */
    gl_FragColor.rgb=craterSky(gl_FragColor.rgb,d);`);
  const lightLine='/* canopy transmission */';
  Object.assign(terrain.uniforms,surfaceFlow.uniforms);
  terrain.uniforms.calderaRelief={value:new T.TextureLoader().load('crater-caldera-field.webp')};
  terrain.uniforms.calderaAlbedo={value:new T.TextureLoader().load('crater-caldera-stone.webp')};
  terrain.fragmentShader='uniform sampler2D calderaRelief,calderaAlbedo;\n'+terrain.fragmentShader.replace(
    'vec3 normal=normalize(norm);',`
      vec3 normal=normalize(norm);
      vec2 fieldUV=(wp.xz-vec2(-5850.,-3300.))/7200.;
      float fieldEdge=min(min(fieldUV.x,fieldUV.y),min(1.-fieldUV.x,1.-fieldUV.y));
      float surveyed=smoothstep(.001,.025,fieldEdge)*smoothstep(1880.8,1883.3,wp.y);
      vec4 field=texture2D(calderaRelief,vec2(fieldUV.x,1.-fieldUV.y));
      vec2 tilt=field.rg*2.-1.;
      vec3 measuredNormal=normalize(vec3(tilt.x,sqrt(max(.002,1.-dot(tilt,tilt))),tilt.y));
      normal=normalize(mix(normal,measuredNormal,surveyed*.88));`);
  const wall=`
    float cwKey(vec2 i){
      vec3 q=fract(i.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    // Value noise which settles to its mean before a cycle is under a pixel.
    float cwBand(vec2 p,float metres,float px){
      vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);
      float n=mix(mix(cwKey(i),cwKey(i+vec2(1.,0.)),f.x),mix(cwKey(i+vec2(0.,1.)),cwKey(i+vec2(1.)),f.x),f.y);
      return mix(n,.5,smoothstep(.22,.70,px/metres));
    }
    // One conifer to a seven-metre cell, a narrow tiered spire drawn up the
    // slope, where the survey shows forest and no modelled tree stands.
    float cwFirs(vec2 at,vec2 up,float density,float px,vec2 light,out float lit){
      vec2 across=vec2(-up.y,up.x),cell=floor(at/7.);
      float cover=0.;lit=.5;
      for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
        vec2 id=cell+vec2(float(i),float(j));
        if(cwKey(id+31.7)>density)continue;
        float a1=cwKey(id),a2=cwKey(id+17.3);
        vec2 q=at-(id+.1+.8*vec2(a1,a2))*7.;
        float t=dot(q,up)/(5.+6.*a2*a2);
        if(t<-.08||t>1.)continue;
        float wide=(1.3+1.4*a1)*(1.-t)*(.72+.45*fract(t*4.+a1)),off=dot(q,across);
        float inside=1.-smoothstep(wide-.45*px,wide+.45*px,abs(off));
        if(inside>cover){cover=inside;lit=smoothstep(-wide,wide,off*dot(across,light));}
      }
      return cover;
    }
  `;
  extend(terrain,surfaceFlow.flowGLSL+'\n'+front+wall,lightLine,`
    // The caldera wall is read as geology: stacked andesite and dacite flows
    // where the measured slope is too steep to hold debris, talus fans at the
    // angle of repose below them, and hemlock and whitebark pine on the rest.
    float crowns=mix(clamp(max(veg,surveyedCover),0.,1.),clamp((field.a-.35)/.65,0.,1.),surveyed);
    float steep=1.-normal.y;
    float px=max(length(dFdx(wp)),length(dFdy(wp)));
    float aboveShore=wp.y-shoreLevel;
    float crag=smoothstep(.19,.36,steep+.09*(cwBand(wp.xz/63.,63.,px)-.5))*(1.-.55*crowns);
    float talus=smoothstep(.055,.13,steep)*(1.-crag)*(1.-smoothstep(.10,.50,crowns));
    float side=smoothstep(.2,.8,axis);
    float bedY=wp.y+.043*wp.x-.027*wp.z+17.*cwBand(wp.xz/173.,173.,px)+6.*cwBand(wp.xz/47.,47.,px);
    float flows=cwBand(vec2(bedY/27.,wp.x/760.+wp.z/1130.),27.,px);
    float ledge=cwBand(vec2(bedY/7.3,wp.z/240.-wp.x/310.),7.3,px);
    float joint=mix(cwBand(vec2(wp.x/5.8,bedY/31.),5.8,px),cwBand(vec2(wp.z/5.8,bedY/31.),5.8,px),side);
    // Debris wanders as it falls. Unbent noise drawn down the fall line made
    // long parallel stripes across every slope.
    float cwWarp=36.*(cwBand(vec2(bedY/54.,(wp.x-wp.z)/130.),54.,px)-.5)+11.*(cwBand(vec2(bedY/17.,(wp.x+wp.z)/70.),17.,px)-.5);
    vec2 cwRun=wp.xz+cwWarp;
    float rib=mix(cwBand(vec2(cwRun.x/44.,bedY/150.),44.,px),cwBand(vec2(cwRun.y/44.,bedY/150.),44.,px),side);
    float chute=mix(cwBand(vec2(cwRun.x/17.,bedY/110.),17.,px),cwBand(vec2(cwRun.y/17.,bedY/110.),17.,px),side);
    float rill=mix(cwBand(vec2(cwRun.x/4.6,bedY/34.),4.6,px),cwBand(vec2(cwRun.y/4.6,bedY/34.),4.6,px),side);
    float rubble=cwBand(wp.xz/2.3+wp.y*.19,2.3,px);
    vec3 ortho=mix(photo,texture2D(calderaAlbedo,vec2(fieldUV.x,1.-fieldUV.y)).rgb,surveyed);
    // The survey photograph was taken in high sun. Weathered volcanic rock
    // rarely returns more than a third of the light which reaches it.
    vec3 albedo=pow(max(ortho,vec3(.02)),vec3(2.2))*.62;
    albedo/=1.+1.25*albedo;
    vec3 lava=mix(vec3(.072,.069,.070),vec3(.180,.146,.118),smoothstep(.30,.72,flows));
    float oxide=smoothstep(.60,.80,cwBand(vec2(bedY/43.+7.,wp.x/520.),43.,px))*smoothstep(.38,.70,rib);
    lava=mix(lava,vec3(.215,.112,.064),oxide);
    albedo=mix(albedo,mix(lava,albedo,.34),crag*.85);
    albedo*=mix(1.,clamp(1.+.62*(flows-.5)+.70*(ledge-.5)+.95*(joint-.5)+.78*(rib-.5),.34,1.75),crag);
    albedo*=mix(vec3(1.),vec3(1.05,.97,.87)*clamp(1.+.70*(chute-.5)+.50*(rill-.5)+.46*(rubble-.5),.55,1.45),talus);
    // Ribs of older lava stand out of the fans.
    float outcrop=smoothstep(.55,.72,.62*rib+.38*flows)*talus;
    albedo=mix(albedo,lava*(.55+.9*joint),outcrop*.62);
    // Gullies and spurs of the measured surface, finer than its mesh.
    albedo*=clamp(1.+1.35*(field.b-.5)*surveyed,.55,1.5);
    // Close by, the scanned stone adds the grain the survey cannot hold.
    float close=(1.-smoothstep(90.,520.,d))*max(crag,talus);
    albedo*=max(.45,1.+close*(1.15*(cliff-.31)+.70*(fissure-.32)));
    // The air photograph's soft tan and green patches read as camouflage.
    // Loose slopes take the colour of what they are made of, pumice tongues and
    // grey scree down the fall line, and keep only the photograph's light.
    float cwTone=clamp(dot(ortho,vec3(.25,.65,.10))*2.1,.66,1.34);
    float cwSlope=smoothstep(.045,.12,steep);
    float cwFan=mix(cwBand(vec2(cwRun.x/52.,bedY/165.),52.,px),cwBand(vec2(cwRun.y/52.,bedY/165.),52.,px),side);
    vec3 cwLoose=mix(vec3(.096,.101,.108),vec3(.184,.176,.164),smoothstep(.42,.58,.66*cwFan+.34*chute));
    cwLoose=mix(cwLoose,vec3(.150,.112,.090),.55*smoothstep(.60,.70,cwBand(wp.xz/240.+9.,240.,px)));
    albedo=mix(albedo,cwLoose*cwTone*(.74+.52*rubble)*(.90+.20*rill),cwSlope*(1.-crag)*(1.-smoothstep(.08,.45,crowns))*.86);
    // Harder lava beds stand out as broken ledges, a pale lip over its shadow.
    float cwBed=bedY/21.+1.6*cwBand(vec2(bedY/67.,wp.x/310.+wp.z/420.),67.,px);
    float cwLevel=fract(cwBed),cwHard=cwKey(vec2(floor(cwBed),5.3)),cwSoft=clamp(px/21.,.025,.3);
    float cwLip=smoothstep(.56-cwSoft,.56+cwSoft,cwLevel)*(1.-smoothstep(.90-cwSoft,.90+cwSoft,cwLevel));
    float cwUnder=smoothstep(.28-cwSoft,.28+cwSoft,cwLevel)*(1.-smoothstep(.56-cwSoft,.56+cwSoft,cwLevel));
    float cwLedges=smoothstep(.09,.26,steep+.11*(rib-.5))*(1.-smoothstep(.20,.70,crowns))
      *smoothstep(.34,.50,cwHard)*(1.-smoothstep(5.,12.,px))
      *smoothstep(.34,.52,cwBand(vec2((wp.x+wp.z)/130.,floor(cwBed)*7.3),130.,px));
    albedo=mix(albedo,mix(lava*1.5,vec3(.246,.222,.192),smoothstep(.6,.9,cwHard))*(.70+.60*joint),cwLip*cwLedges*.9);
    albedo*=1.-.60*cwUnder*cwLedges;
    // Wizard Island: red-brown cinders on the cone, black blocky andesite apron.
    float cone=1.-smoothstep(470.,800.,length(wp.xz-vec2(-1959.,764.)));
    float ash=cone*smoothstep(1945.,2025.,wp.y)*(1.-smoothstep(.12,.55,crowns));
    albedo=mix(albedo,vec3(.150,.106,.084)*(.72+.56*chute+.20*(rubble-.5)),ash*.66);
    float apron=(1.-smoothstep(800.,1050.,length(wp.xz-vec2(-2180.,760.))))*
                (1.-smoothstep(1924.,1955.,wp.y))*(1.-smoothstep(.12,.50,crowns))*step(1881.4,wp.y);
    albedo*=1.-.42*apron*(.6+.8*cwBand(wp.xz/11.,11.,px));
    // Under the forest lies litter and shade, and on it single hemlocks and
    // firs. Far off they merge to their average.
    float cwGrove=smoothstep(.04,.60,crowns);
    albedo=mix(albedo,vec3(.074,.060,.042)*cwTone,cwGrove*.62);
    float cwLit=.5,cwFir=.55*cwGrove;
    if(cwGrove>.02&&px<5.){
      vec2 cwUp=normalize(-normal.xz-normalize(sun.xz)*.05);
      float cwDrawn=cwFirs(wp.xz,cwUp,cwGrove*.95,px,sun.xz,cwLit);
      cwFir=mix(cwDrawn,cwFir,smoothstep(2.6,5.,px));
    }
    albedo=mix(albedo,vec3(.012,.026,.017)*(.65+1.3*cwLit)*(.75+.50*cwBand(wp.xz/41.,41.,px)),cwFir*.94);
    // Jointed faces and protruding ledges turn toward or away from the sun.
    vec2 faceX=texture2D(fracture,vec2(wp.z,bedY)/vec2(41.,33.)).rg*2.-1.;
    vec2 faceZ=texture2D(fracture,vec2(wp.x,bedY)/vec2(41.,33.)).rg*2.-1.;
    vec2 buttX=texture2D(fracture,vec2(wp.z,bedY)/vec2(157.,213.)).rg*2.-1.;
    vec2 buttZ=texture2D(fracture,vec2(wp.x,bedY)/vec2(157.,213.)).rg*2.-1.;
    vec3 tipped=mix(vec3(faceZ.x+buttZ.x,faceZ.y+buttZ.y,0.),vec3(0.,faceX.y+buttX.y,faceX.x+buttX.x),side);
    vec3 rockNormal=normalize(normal+tipped*(.95*crag+.22*talus)+vec3(0.,1.3*(ledge-.5)*crag,0.));
    float facing=max(0.,dot(rockNormal,sun));
    // In shade the bright western sky still models the wall from one side.
    float westward=dot(rockNormal.xz,normalize(sun.xz));
    vec3 skyFill=ambient*(.70+.34*max(rockNormal.y,0.))*(1.+.42*westward)*vec3(1.09,1.0,.89)*(1.-.30*crag*(1.-smoothstep(.25,.62,joint)));
    vec3 beam=vec3(1.38,1.00,.68)*(.12+1.10*facing)*sunlit;
    vec3 stone=albedo*(skyFill+beam);
    float claim=mix(max(crag,talus),mix(.72,1.,max(max(max(crag,talus),cone),cwGrove*cwSlope)),surveyed);
    c=mix(c,stone,claim*(1.-.85*snow)*(.45+.55*smoothstep(.2,5.,aboveShore)));
    float squallShade=craterShade(wp);
    float ribbon=apertures(clearSlot(wp));
    c*=mix(vec3(1.14,1.02,.88),vec3(.46,.53,.66),squallShade);
    c+=c*vec3(.42,.27,.11)*ribbon*(.47+.53*incidence);
    // Broken sun catches only the exposed facets of the crater wall.
    float sunFace=smoothstep(-.13,.44,dot(rockNormal,calderaSun))*(1.-.66*squallShade);
    c*=mix(vec3(.90,.95,1.04),vec3(1.24,1.07,.88),sunFace);
    // A dark splash line, then pale rinsed boulders where the level falls.
    float shoreRock=(1.-smoothstep(.10,.5,crowns))*(1.-smoothstep(900.,2600.,d));
    c*=1.+shoreRock*((1.-smoothstep(1.6,4.2,aboveShore))*.34*smoothstep(.55,1.4,aboveShore)
        -(1.-smoothstep(.25,.90,aboveShore))*.38)*(.7+.6*rubble);
    if(d<380.){
      float depth=stormDepth(wp.xz),across=dot(wp.xz,frontSide);
      float dry=.34+.66*localExposure(wp.xz);
      float wet=max(rainAtDepth(wp,depth,across),max(
          .76*rainAtDepth(wp,mod(depth-30.*17.+7000.,18000.)-7000.,across)*exp(-30.*dry/105.),
          .56*rainAtDepth(wp,mod(depth-90.*17.+7000.,18000.)-7000.,across)*exp(-90.*dry/105.)));
      wet*=(1.-smoothstep(210.,380.,d))*(1.-.48*veg);
      float grazing=1.-clamp(dot(normalize(cameraPosition-wp),normal),0.,1.);
      c=c*(1.-.20*wet)+wet*pow(grazing,4.)*vec3(.059,.062,.069);
    }

    `+lightLine);
  const terrainLine='gl_FragColor=vec4(mix(c,aerialHaze,dep*(.72+.28*skyView)),1.);';
  terrain.fragmentShader=terrain.fragmentShader.replace(terrainLine,terrainLine+`
    /* before local precipitation */
    // Haze takes the colour of the sky behind it: slate under the advancing
    // bank, pale and warmer toward the open west.
    vec3 craterView=normalize(wp-cameraPosition);
    float underBank=smoothstep(-.30,.70,dot(normalize(craterView.xz+vec2(1.e-5)),frontAxis));
    vec3 craterAir=mix(vec3(.300,.335,.400),vec3(.066,.094,.150),underBank);
    float veil=(1.-exp(-max(0.,d-250.)*.000030))*(.72+.28*skyView);
    gl_FragColor.rgb=mix(c,craterAir,veil);
    gl_FragColor.rgb=craterRays(craterCurtain(gl_FragColor.rgb,craterView,d),craterView,d);`);
  if(water){
    // A nearby rim can shade the direct glint and the sunlit lake bed. The
    // reflected squall ceiling remains visible on both sides of that shadow.
    water.material.userData.shadowDirectWater=true;
    // The lake itself is drawn by the shared open-water optics. Only the light
    // which reaches it changes here: the squall cuts the sun and dims the
    // column, and the line of rain stands in front of the far water.
    const summed='vec3 radiance=mix(body*';
    extend(water.material,front,summed,`
      float squallOnLake=craterShade(worldPosition.xyz);
      visibleSun*=1.-squallOnLake;
      body*=mix(vec3(1.),vec3(.62,.70,.82),squallOnLake);
      // Crater Lake is a cobalt blue, with little violet in it.
      body*=vec3(1.,1.24,.84);
      `+summed);
    const waterLine='gl_FragColor=vec4(radiance,alpha);';
    // Written after the assignment, so that it stays behind the lake layers
    // which later passes add in front of that line.
    water.material.fragmentShader=water.material.fragmentShader.replace(waterLine,waterLine+`
      gl_FragColor.rgb=craterRays(craterCurtain(gl_FragColor.rgb,-v,viewDistance),-v,viewDistance);`);
  }
  // Raindrops occupy a moving volume in surveyed local air. Each droplet's
  // seed controls its fall speed and exposure length. Camera translation
  // merely selects the nearby population, preserving parallax at flight speed.
  const count=matchMedia('(pointer: coarse)').matches?650:1450;
  const pos=new Float32Array(count*6),tips=new Float32Array(count*2),sizes=new Float32Array(count*2);
  let seed=390512;
  const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  for(let i=0;i<count;i++){
    const x=random()*34,y=random()*21,z=random()*34,r=random();
    for(let end=0;end<2;end++){
      const j=2*i+end;pos[j*3]=x;pos[j*3+1]=y;pos[j*3+2]=z;tips[j]=end;sizes[j]=r;
    }
  }
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.BufferAttribute(pos,3));
  geom.setAttribute('end',new T.BufferAttribute(tips,1));geom.setAttribute('dropSize',new T.BufferAttribute(sizes,1));
  const origin={value:new T.Vector3()},drift={value:new T.Vector2()},wind={value:new T.Vector2()},wetAir={value:0};
  const rain=new T.ShaderMaterial({uniforms:{calderaTime:clock,calderaSun:{value:sun},origin,drift,wind,wetAir},
    transparent:true,depthWrite:false,vertexShader:`
      attribute float end,dropSize;uniform float calderaTime;uniform vec3 origin,calderaSun;
      uniform vec2 drift,wind;varying float visible,glint;
      void main(){
        vec3 span=vec3(34.,21.,34.);float fall=5.4+3.5*dropSize;
        vec3 rel=mod(position+vec3(drift.x,-fall*calderaTime,drift.y)-origin+span*.5,span)-span*.5;
        float d=length(rel);visible=(1.-smoothstep(11.,17.,d))*smoothstep(.62,2.9,d)*(.18+.82*end);
        glint=pow(max(dot(normalize(rel),calderaSun),0.),5.);
        vec3 velocity=vec3(wind.x,-fall,wind.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(origin+rel+end*velocity*(.014+.014*dropSize),1.);
      }`,fragmentShader:`uniform float wetAir;varying float visible,glint;
      void main(){gl_FragColor=vec4(mix(vec3(.41,.53,.65),vec3(1.,.78,.48),glint),wetAir*visible*(.37+.39*glint));
      #include <colorspace_fragment>
      }`});
  const drops=new T.LineSegments(geom,rain);drops.frustumCulled=false;drops.visible=false;drops.name='Caldera squall rain';scene.add(drops);
  let previous=-1;const air={};
  const direct=scene.children.find(o=>o.isDirectionalLight);
  const lit=new T.Color(0xffc483),shadow=new T.Color(0xbec9df),sunPower=direct.intensity;
  const ease=T.MathUtils.smoothstep;
  return (t,player,field)=>{
    const path=Math.max(0,2940-player.y)/sun.y;
    const x=player.x+sun.x*path,z=player.z+sun.z*path,side=-.316228*x+.948683*z;
    const curve=175*Math.sin(side*.00073)+112*Math.sin(side*.00181+.7)+43*Math.sin(side*.0031);
    const depth=T.MathUtils.euclideanModulo(.948683*x+.316228*z-(-2590-t*17)-curve+7000,18000)-7000;
    const sw=-.613941*x+.789352*z;
    const mid=-3330-t*18+192*Math.sin(sw*.00063)+87*Math.sin(sw*.00183+.71);
    const width=245+75*Math.sin(sw*.00077+.3)+33*Math.cos(sw*.0029);
    const gap=.789352*x+.613941*z-mid;
    const slit=Math.min(1,1-ease(Math.abs(gap),width*.28,width*1.14)+.69*(1-ease(Math.abs(gap-680),26,104)));
    const shade=ease(depth,-310,330)*(1-ease(depth,4700,7400))*(1-slit);
    wetAir.value=window.aerieCalderaRain(player.x,player.y,player.z,t);
    drops.visible=wetAir.value>.009;
    if(previous<0||t<previous)drift.value.set(0,0);
    if(drops.visible&&field){
      field.sample(player.x,player.y,player.z,t,air);
      wind.value.set(air.windX,air.windZ);drift.value.addScaledVector(wind.value,Math.max(0,t-previous));
      origin.value.set(player.x,player.y,player.z);
    }
    previous=t;
    direct.color.copy(lit).lerp(shadow,shade*.68);
    direct.intensity=sunPower*(1.11-.70*shade);
  };
};
