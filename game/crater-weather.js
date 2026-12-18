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
      return mix(color,vec3(1.09,.670,.293),.27*light);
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
      vec3 air=mix(vec3(.042,.067,.113),vec3(.50,.272,.149),sunward);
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
      vec3 warm=base*vec3(1.21,.817,.535)+vec3(.105,.027,.006);
      base=mix(base,warm,horizon*(.26+.68*pow(cosSun,3.)));
      base+=vec3(.22,.083,.009)*glow;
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
      photographed*=mix(vec3(.69,.67,.79),vec3(1.29,.88,.60),lit);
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
      float coverage=smoothstep(.0,.143,plate.x)*(1.-smoothstep(.88,1.,plate.x))*
        (1.-smoothstep(.88,1.08,plate.y))*smoothstep(-.075,.032,ray.y);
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
      vec3 storm=mix(vec3(.55,.73,.98),vec3(1.28,.92,.71),smoothstep(.05,.52,shelf.r));
      base*=mix(vec3(1.),storm,coverage*.94);
      base+=vec3(1.,.46,.13)*faceLight*(rim*1.7+.16*smoothstep(.24,.88,shelf.r));
      // Light penetrates below the cloud deck and falls off away from
      // the sunset. Cool the open sky beyond the visible edge of the arcus.
      float slot=exp(-abs(ray.y-.049)*14.)*pow(cosSun,4.);
      base*=mix(vec3(.59,.78,1.04),vec3(1.21,.91,.69),smoothstep(.10,.85,cosSun));
      base+=vec3(.42,.138,.038)*slot;
      // A cool underside below the arcus, with warm light catching the
      // sunward edge of each photographed billow. Also seen in the mirror.
      float recess=clamp(.33+.80*cloudDepth+.37*coverage,0.,1.);
      float amber=smoothstep(.38,.97,cosSun)*smoothstep(.048,.40,shelf.r);
      vec3 cloudLight=mix(vec3(.32,.53,.90),vec3(1.21,.98,.84),amber);
      base*=mix(vec3(1.),cloudLight,recess*.61);
      base+=vec3(.82,.431,.19)*faceLight*rim;
      // Retain the shadow between overlapping billows on the backlit face.
      base*=1.-coverage*.32*smoothstep(.01,.15,upstream.r-shelf.r);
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
  extend(terrain,surfaceFlow.flowGLSL+'\n'+front,lightLine,`
    // Separately light the NIR-detected needle-bearing slopes, the cinder
    // cone and the broken andesite of the lava apron. Three-dimensional
    // crowns meet the canopy field at their actual photographed positions.
    if(surveyed>.002){
      float crowns=clamp((field.a-.35)/.65,0.,1.);
      float bare=1.-smoothstep(.10,.52,crowns);
      float cut=clamp(2.*field.b-1.,-.83,.88);
      float cone=1.-smoothstep(470.,800.,length(wp.xz-vec2(-1959.,764.)));
      float grain=smoothstep(.15,.78,grit);
      float pores=clamp(.72+.36*field.b+.29*(cliff-.45)+.19*(grain-.45),.41,1.43);
      float ash=cone*smoothstep(1939.,2015.,wp.y);
      vec3 cinder=vec3(.379,.345,.319)*(pores+.20*cut);
      vec3 flowRock=vec3(.336,.342,.333)*(.69+.53*field.b+.27*grain+.25*cut);
      vec3 slopePhoto=texture2D(calderaAlbedo,vec2(fieldUV.x,1.-fieldUV.y)).rgb;
      float stoneValue=lum(slopePhoto);
      vec3 wallTalus=mix(slopePhoto,vec3(1.05,.998,.954)*stoneValue,.30);
      wallTalus*=clamp(.93+.19*field.b+.44*cut+.18*(fissure-.5),.47,1.38);
      vec3 bedrock=mix(wallTalus,mix(flowRock,cinder,ash),cone);
      // Light from the sky keeps the broken rim readable as a shower passes.
      // Shade and rock structure come from the real slope, rather than
      // shrinking tall tree models into a regular pattern of dark dots.
      vec3 light=ambient+direct;
      c=mix(c,pow(max(vec3(.012),bedrock),vec3(2.15))*light,bare*surveyed*.82);
      vec3 needles=mix(vec3(.105,.150,.119),slopePhoto*.85,.54+.28*smoothstep(.17,.65,lum(slopePhoto)));
      needles*=.88+.34*field.b+.12*max(0.,dot(normal,sun));
      c=mix(c,pow(max(vec3(.009),needles),vec3(2.2))*light,surveyed*smoothstep(.09,.60,crowns)*.69);
    }
    float squallShade=craterShade(wp);
    float ribbon=apertures(clearSlot(wp));
    c*=mix(vec3(1.34,1.05,.744),vec3(.292,.396,.565),squallShade);
    c+=c*vec3(.50,.285,.076)*ribbon*(.47+.53*incidence);
    // Broken sun catches only the exposed facets of the crater wall.
    float sunFace=smoothstep(-.13,.44,dot(normal,calderaSun));
    float rimBreak=clamp(.72+.86*(fissure-.5)+.73*(cliff-.48),.25,1.);
    c*=mix(vec3(.42,.58,.80),vec3(1.94,1.28,.74),sunFace*rimBreak*(1.-.66*squallShade));
    // Restore the surveyed talus relief under the oblique storm light.
    // The high-resolution field ends at z=3900, north of the Lodge. Outside
    // its boundary a clamped edge texel would light an entire line of hills.
    float flank=clamp(dot(mix(normal,measuredNormal,surveyed),calderaSun),-.65,.86);
    float pockets=clamp(mix(relief,field.b-.5,surveyed)*2.,-.72,.85);
    float outcrop=clamp(.88+.93*flank+.75*pockets,.32,1.58);
    float lee=smoothstep(-.27,.44,flank+.3*pockets);
    vec3 rockLight=mix(vec3(.43,.58,.79),vec3(1.18,1.02,.76),lee);
    c*=mix(vec3(1.),rockLight*outcrop,surveyed*smoothstep(50.,325.,d)*.88);
    if(d<380.){
      float depth=stormDepth(wp.xz),side=dot(wp.xz,frontSide);
      float dry=.34+.66*localExposure(wp.xz);
      float wet=max(rainAtDepth(wp,depth,side),max(
          .76*rainAtDepth(wp,mod(depth-30.*17.+7000.,18000.)-7000.,side)*exp(-30.*dry/105.),
          .56*rainAtDepth(wp,mod(depth-90.*17.+7000.,18000.)-7000.,side)*exp(-90.*dry/105.)));
      wet*=(1.-smoothstep(210.,380.,d))*(1.-.48*veg);
      float grazing=1.-clamp(dot(normalize(cameraPosition-wp),normal),0.,1.);
      c=c*(1.-.20*wet)+wet*pow(grazing,4.)*vec3(.059,.062,.069);
    }

    `+lightLine);
  const terrainLine='gl_FragColor=vec4(mix(c,aerialHaze,dep*(.72+.28*skyView)),1.);';
  terrain.fragmentShader=terrain.fragmentShader.replace(terrainLine,terrainLine+`
    /* before local precipitation */
    // Between the rain curtain and the terrain, diffused sky light picks out
    // lava ribs even when the wall is completely shaded by the moving front.
    float rimDistance=smoothstep(70.,360.,d)*(1.-smoothstep(5700.,11600.,d));
    float rimWeight=rimDistance*surveyed*(1.-.72*veg);
    vec3 calderaWallPhoto=texture2D(calderaAlbedo,vec2(fieldUV.x,1.-fieldUV.y)).rgb;
    float scree=clamp(.80+1.25*pockets+.72*flank,.13,1.75);
    vec3 diffuseWall=pow(max(calderaWallPhoto,vec3(.02)),vec3(2.2))*scree;
    diffuseWall*=mix(vec3(.38,.49,.65),vec3(1.16,.87,.63),lee*(1.-.67*squallShade));
    gl_FragColor.rgb=mix(gl_FragColor.rgb,diffuseWall,.53*rimWeight);
    // The andesite joints run down the face of the rim. Fine rock relief
    // fades into the hillshade from the orthophoto at the distant shore.
    vec2 slopeAxis=vec2(dot(wp.xz,vec2(.81,.586)),strataY);
    vec3 seam=texture2D(rockScan,(slopeAxis+warp*6.)/vec2(211.,418.)).rgb;
    vec3 fractures=texture2D(rockScan,wp.xz/vec2(97.,122.)+.38*seam.rg).rgb;
    float cavity=smoothstep(.205,.376,.52*lum(seam)+.48*lum(fractures));
    // Preserve small facets in raking light. The texture is a scanned
    // normal field, sampled across the slope and down its fall line.
    vec2 brokenRock=texture2D(fracture,(slopeAxis+warp*2.7)/vec2(147.,197.)).rg*2.-1.;
    float crackShade=clamp(.90*brokenRock.x+.61*brokenRock.y,-.44,.42);
    float ashCone=1.-smoothstep(440.,920.,length(wp.xz-vec2(-1959.,764.)));
    float slopeWeight=smoothstep(.013,.31,1.-normal.y);
    float stoneReach=surveyed*rimDistance*(1.-.57*veg);
    float lavaValue=clamp(.46+.94*field.b+.8*pockets+.31*flank,.22,1.62);
    vec3 pumiceLight=mix(vec3(.049,.057,.073),vec3(.54,.38,.217),
                         lee*(.44+.56*sunlit)*(1.-.65*squallShade));
    vec3 basalt=mix(vec3(.72,.62,.57),vec3(1.22,1.18,1.14),cavity)*pumiceLight*lavaValue;
    basalt*=mix(vec3(1.),vec3(.76,.42,.29),ashCone);
    float solidStone=stoneReach*max(slopeWeight,.77*ashCone)*(1.-.55*woody);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,basalt,solidStone*.61);
    gl_FragColor.rgb*=1.+stoneReach*(.51*(cavity-.5)+.44*pockets+.68*crackShade);
    // The dense trees on the rim admit much less sky between their
    // trunks than exposed talus. Keep the edge tied to measured needles.
    float needles=mix(woody,smoothstep(.39,.81,field.a),surveyed);
    vec3 understory=mix(vec3(.014,.026,.022),vec3(.094,.112,.055),cavity);
    understory*=clamp(.79+.68*flank+.87*pockets+crackShade,.19,1.65);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,understory,needles*rimDistance*surveyed*.71);
    // Reduce isolated clipped highlights where the high slope faces the
    // setting sun. Warm exposed rock stays brighter than the wet forest.
    vec3 peakLight=max(gl_FragColor.rgb-vec3(.21),vec3(0.));
    gl_FragColor.rgb-=surveyed*rimDistance*peakLight*peakLight/(.20+peakLight);
    // Separate the low sun at the west rim from the wet, blue lee.
    vec3 leeTint=mix(vec3(.61,.75,1.08),vec3(1.33,1.02,.68),lee*(1.-squallShade));
    gl_FragColor.rgb*=mix(vec3(1.),leeTint,stoneReach);
    // The high wall has scree down to the wave line. Preserve relief
    // even where the near-vertical bank stretches the overhead photo.
    float toe=1.-smoothstep(20.,178.,wp.y-shoreLevel);
    float bankSlope=smoothstep(.02,.25,1.-normal.y);
    float wallBelt=toe*rimDistance*(1.-.88*veg)*smoothstep(0.,6.,wp.y-shoreLevel);
    vec2 bankPlane=vec2(dot(wp.xz,vec2(.56,.828)),wp.y+.19*wp.z);
    vec3 gritFace=texture2D(rockScan,bankPlane/vec2(95.,72.)+.09*warp).rgb;
    vec3 gritTop=texture2D(rockScan,wp.xz/vec2(67.,78.)-.068*warp.yx).rgb;
    float roughStone=smoothstep(.17,.46,lum(mix(gritTop,gritFace,bankSlope)));
    vec3 lavaToe=mix(vec3(.022,.026,.035),vec3(.32,.223,.141),roughStone);
    lavaToe*=.47+.52*lee+.28*sunFace+.23*flank;
    gl_FragColor.rgb=mix(gl_FragColor.rgb,lavaToe,wallBelt*(.29+.28*bankSlope));
    gl_FragColor.rgb*=1.+wallBelt*(.85*(roughStone-.48)+.24*crackShade);
    // Broken lava covers the shallow apron too. Follow the flank in
    // metres and read the broad steps and loose blocks in separate bands.
    vec2 fan=mat2(.96,.28,-.28,.96)*wp.xz;
    vec2 run=vec2(fan.x+.41*wp.y,fan.y+.17*wp.y);
    vec2 faults=texture2D(fracture,run/vec2(174.,278.)+.079*warp).rg*2.-1.;
    vec2 stones=texture2D(fracture,fan/vec2(51.,65.)-.057*warp).rg*2.-1.;
    vec3 slopeN=normalize(normal+vec3(faults.x+.82*stones.x,0.,faults.y+.82*stones.y)*1.8);
    float facets=dot(slopeN-normal,calderaSun);
    float gritLight=clamp(.86*(roughStone-.45)+1.2*(cavity-.51)+facets*1.72,-1.65,1.3);
    float outerSlope=smoothstep(.025,.235,1.-normal.y);
    float screeMask=rimDistance*(1.-.75*needles)*(1.-.82*veg)*smoothstep(-.1,3.,wp.y-shoreLevel);
    screeMask*=mix(outerSlope*(1.-snow),1.,surveyed);
    vec3 baseStone=mix(vec3(.036,.047,.064),vec3(.25,.165,.09),lee*(1.-.64*squallShade));
    vec3 broken=mix(gl_FragColor.rgb,baseStone,.47)*exp2(gritLight);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,broken,screeMask*.89);
    // The outer rim has a coarse terrain survey but no caldera field. Resolve
    // the jointed rock across the face and down the fall line. Keep the two
    // projections fixed as the slope turns so a bank cannot drag the seams.
    float outerRock=(1.-surveyed)*outerSlope*(1.-snow)*smoothstep(4.,22.,wp.y-shoreLevel)
         *(1.-smoothstep(.13,.64,max(veg,woody)))*(1.-smoothstep(760.,3400.,d));
    vec2 ledgeWarp=warp*1.52+vec2(.13*wp.y,.071*wp.x-.034*wp.z);
    vec2 ledgeX=(vec2(wp.z,wp.y)+ledgeWarp)/vec2(24.,17.);
    vec2 ledgeZ=(vec2(wp.x,wp.y)-ledgeWarp.yx)/vec2(31.,21.);
    vec2 dxX=dFdx(ledgeX),dyX=dFdy(ledgeX),dxZ=dFdx(ledgeZ),dyZ=dFdy(ledgeZ);
    if(outerRock>.002){
      vec2 planes=normal.xz*normal.xz;
      float east=planes.x/max(.0001,planes.x+planes.y);
      vec2 jointsX=textureGrad(fracture,ledgeX,dxX,dyX).rg*2.-1.;
      vec2 jointsZ=textureGrad(fracture,ledgeZ,dxZ,dyZ).rg*2.-1.;
      vec3 tiltFace=mix(vec3(jointsZ,0.),vec3(0.,jointsX.yx),east);
      vec3 strataN=normalize(normal+1.82*(tiltFace-normal*dot(normal,tiltFace)));
      vec3 stoneX=textureGrad(rockScan,ledgeX,dxX,dyX).rgb;
      vec3 stoneZ=textureGrad(rockScan,ledgeZ,dxZ,dyZ).rgb;
      float stoneTone=clamp((lum(mix(stoneZ,stoneX,east))-.284)*5.4,-.91,.91);
      // Raking light reaches the west-facing chips through a gap in the
      // storm. In the lee the same chips only see the cold sky overhead.
      float directRock=sunlit*(1.-.86*squallShade);
      float ridges=dot(strataN-normal,calderaSun)*directRock;
      float lifted=strataN.y-normal.y;
      float rockBias=clamp(stoneTone+1.82*ridges+1.37*lifted,-1.48,1.24);
      vec3 shade=mix(vec3(.039,.053,.076),vec3(.29,.198,.118),lee*directRock);
      vec3 stone=mix(gl_FragColor.rgb,shade*(.81+.31*roughStone),.38);
      gl_FragColor.rgb=mix(gl_FragColor.rgb,stone*exp2(rockBias),outerRock*.92);
    }
    // Where the detailed western survey ends, catch the storm light on
    // larger ribs. The upright projection crosses the slopes of the rim.
    // The flatter summit beds use the same material in plan view.
    vec2 dip=wp.xz+warp*5.;
    vec2 down=vec2(dot(wp.xz,vec2(.33,.944)),wp.y+.069*wp.x);
    vec2 plane=down/vec2(377.,711.);
    vec2 topBed=mat2(.62,.785,-.785,.62)*dip/vec2(244.,293.);
    float bareRim=smoothstep(3.,28.,wp.y-shoreLevel)*(1.-snow)*(1.-.84*needles);
    float mask=(1.-surveyed)*bareRim*(1.-.81*veg)*smoothstep(59.,165.,d)*(1.-smoothstep(3900.,8250.,d));
    vec2 dxFace=dFdx(plane),dyFace=dFdy(plane),dxBed=dFdx(topBed),dyBed=dFdy(topBed);
    if(mask>.001){
      vec3 edgeTone=textureGrad(rockScan,plane,dxFace,dyFace).rgb;
      vec3 bedTone=textureGrad(rockScan,topBed,dxBed,dyBed).rgb;
      vec2 slopeFace=textureGrad(fracture,plane,dxFace,dyFace).rg*2.-1.;
      vec2 slopeBed=textureGrad(fracture,topBed,dxBed,dyBed).rg*2.-1.;
      vec3 gradient=mix(vec3(slopeBed.x,0.,slopeBed.y),
                        vec3(.33*slopeFace.x,slopeFace.y,.944*slopeFace.x),slopeWeight);
      vec3 joint=normalize(normal+2.47*(gradient-normal*dot(gradient,normal)));
      float hatch=clamp((lum(mix(bedTone,edgeTone,slopeWeight))-.286)*5.4,-1.3,1.);
      float slopeLight=dot(joint-normal,calderaSun);
      float ash=clamp(.46+.22*hatch+.27*(joint.y-normal.y)+.24*slopeLight,.0,1.);
      float beam=smoothstep(-.06,.55,dot(joint,calderaSun))*(1.-.78*squallShade)*sunlit;
      vec3 ashSky=mix(vec3(.014,.026,.049),vec3(.152,.192,.243),ash);
      vec3 rimLight=ashSky+vec3(.60,.222,.067)*beam*(.43+.94*ash);
      float weather=clamp(hatch+1.84*slopeLight+1.57*(joint.y-normal.y)+.83*pockets,-1.73,1.21);
      vec3 outcropLight=mix(gl_FragColor.rgb,rimLight,.74)*exp2(weather);
      float excess=max(0.,outcropLight.r-.28);
      outcropLight*=1.-excess*excess/(max(.28,outcropLight.r)*(.19+excess));
      gl_FragColor.rgb=mix(gl_FragColor.rgb,outcropLight,mask*(.59+.37*slopeWeight));
    }
    vec3 craterView=normalize(wp-cameraPosition);
    gl_FragColor.rgb=craterRays(craterCurtain(gl_FragColor.rgb,craterView,d),craterView,d);`);
  if(water){
    // A nearby rim can shade the direct glint and the sunlit lake bed. The
    // reflected squall ceiling remains visible on both sides of that shadow.
    water.material.userData.shadowDirectWater=true;
    const waterLine='gl_FragColor=vec4(radiance,alpha);';
    extend(water.material,front,waterLine,`
      float weatherCover=craterShade(worldPosition.xyz);
      float gap=apertures(clearSlot(worldPosition.xyz));
      float wet=dropCover(worldPosition.xyz);
      // Compute one return from the reflected caldera. The slope offsets
      // the reflection, while its footprint comes from the flat lake.
      // This keeps individual trees from blurring across the entire bank.
      vec2 bandPos=vec2(dot(p,frontAxis),dot(p,frontSide))+calderaTime*vec2(4.9,2.2);
      vec2 bend=texture2D(normalSampler,bandPos*vec2(.00011,.000078)).rg-.498;
      vec2 streak=texture2D(normalSampler,(bandPos+255.*bend)*vec2(.00034,.00068)).gr-.498;
      vec2 gustUV=bandPos*vec2(.0012,.0048)+.22*streak+.27*bend;
      vec2 windrow=textureGrad(normalSampler,gustUV,dFdx(bandPos)*vec2(.0017,.0056),
                               dFdy(bandPos)*vec2(.0017,.0056)).rg-.498;
      vec2 impact=squallSection(worldPosition.xyz).xy;
      impact.x=mod(impact.x+6000.,18000.)-6000.;
      float footprintA=length((impact-vec2(2260.,370.))/vec2(503.,1270.));
      float footprintB=length((impact-vec2(3800.,-1420.))/vec2(334.,677.));
      float footprintC=length((impact-vec2(3230.,2350.))/vec2(481.,959.));
      float downburst=1.-smoothstep(.40,1.34,min(footprintA,min(footprintB,footprintC))
                                    +.44*windrow.x+.36*streak.y);
      float squall=smoothstep(-.18,.21,bend.y+.69*streak.x+.52*windrow.y);
      float frontChop=clamp(.28+.47*squall+.30*wet+.35*downburst,.0,1.)*smoothstep(4.,155.,bank);
      vec2 roll=frontAxis*windrow.x+frontSide*(.46*windrow.y+.23*streak.y);
      vec2 rollView=(mat3(viewMatrix)*vec3(roll.x,0.,roll.y)).xy;
      rollView.y+=dot(roll,v.xz)*.64;
      vec2 lens=(.19+.39*frontChop)*jitter+.093*frontChop*rollView;
      vec2 room=max(vec2(.001),min(mirrorUV,1.-mirrorUV)-.003);
      vec2 coord=mirrorUV+lens*room/(room+abs(lens));
      float cone=1.04+2.3*frontChop+1.1*smoothstep(1.,13.,footprint);
      vec3 skyImage=textureGrad(mirrorSampler,clamp(coord,.002,.998),
                                cone*dFdx(mirrorUV),cone*dFdy(mirrorUV)).rgb;
      float skim=pow(1.-clamp(.67*v.y+.33*cosV,0.,1.),3.5);
      vec3 cobalt=mix(vec3(.001,.011,.048),vec3(.004,.061,.146),.32*squall+.57*(1.-weatherCover));
      vec3 silver=mix(vec3(.061,.136,.211),vec3(.14,.19,.235),wet);
      float roughSky=frontChop*(.16+.19*downburst);
      vec3 stormLake=mix(cobalt,mix(skyImage,silver,roughSky),.113+.80*skim);
      // A narrow path under the low sun. Occlusion shuts off direct
      // highlights without suppressing reflection of the orange cloud.
      vec2 beamOffset=h.xz/max(.1,h.y)-.64*n.xz-.18*roll;
      float sigma=.052+.10*frontChop+.03*smoothstep(1.,9.,footprint);
      float glint=exp(-.5*dot(beamOffset,beamOffset)/(sigma*sigma));
      float clearSun=visibleSun*daylight*(1.-weatherCover);
      stormLake+=vec3(1.51,.69,.25)*clearSun*glint*(.37+frontChop+.56*windrow.g);
      stormLake+=vec3(.086,.041,.019)*gap*(.22+.78*skim)*(.48+.52*squall);
      stormLake*=1.+frontChop*(.88*windrow.r+.56*streak.y);
      float brokenCrest=smoothstep(.11,.24,windrow.x+.46*streak.y);
      stormLake+=vec3(.13,.17,.22)*brokenCrest*(.12+.80*downburst)*frontChop*
                 (1.-smoothstep(2.,9.,footprint));
      // Short trains travel into the lee of the squall. Only keep
      // resolvable wave fronts, projected in lake metres.
      vec2 packetUV=bandPos*vec2(.0062,.0016)+.20*windrow+.21*streak;
      vec2 crestPair=textureGrad(normalSampler,packetUV,dFdx(bandPos)*vec2(.008,.0021),
                            dFdy(bandPos)*vec2(.008,.0021)).gr-.498;
      float stripe=dot(bandPos,vec2(.47,.076))+17.*streak.y+8.*windrow.y+6.*crestPair.r;
      float train=sin(stripe)*(1.-smoothstep(.57,2.54,fwidth(stripe)));
      float cap=smoothstep(.06,.24,crestPair.y+.36*windrow.x+.046*train);
      float roughness=(.56+.44*frontChop)*(1.-smoothstep(3.,15.,footprint));
      stormLake*=1.+roughness*(.29*train+1.16*crestPair.x);
      stormLake+=roughness*cap*vec3(.152,.207,.244)*(.31+.69*squall);
      float volcanicShoal=exp(-waterDepth*.11)*smoothstep(1.,17.,bank);
      stormLake=mix(stormLake,vec3(.008,.135,.16)*(.51+.51*clearSun),volcanicShoal);
      float reach=smoothstep(5.,85.,bank)*smoothstep(45.,295.,viewDistance);
      radiance=mix(radiance,stormLake,reach*.94);
      // Refraction picks out the submerged bench of dark volcanic stone.
      float shallows=exp(-.046*bank)*smoothstep(.2,6.,bank);
      radiance=mix(radiance,vec3(.007,.128,.124)*(.49+.68*clearSun+.76*windrow.y),
                   shallows*.76*smoothstep(43.,135.,viewDistance));
      radiance=craterRays(craterCurtain(radiance,-v,viewDistance),-v,viewDistance);
      `+waterLine);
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
