// Summer 2022 Gouvernement du Québec MRNF aerophotography. Coordinates are
// local metres east/south in UTM 19N. The family cabin retains its historical
// envelope at the documented Camp Sud site. See game/labrador-credits.txt.
window.registerBerteNarrows=(survey,settings)=>{
  if(survey.measuredSouthCamp)return;
  survey.measuredSouthCamp=true;
  const bank=(first,last,measurements)=>{
    const points=[];
    for(let i=0;i<measurements.length;i+=2)points.push([measurements[i]/10,measurements[i+1]/10]);
    survey.shore.splice(first+1,last-first-1,...points);
  };
  bank(1397,1419,window.berteSouthSurvey.east);
  bank(620,635,window.berteSouthSurvey.west);

  const envelope=window.berteSouthSurvey.envelope;
  const encoded=atob(window.berteSouthSurvey.crowns),coordinates=new Int16Array(encoded.length/2);
  for(let i=0;i<coordinates.length;i++){
    const a=encoded.charCodeAt(2*i),b=encoded.charCodeAt(2*i+1);
    coordinates[i]=a+(b<<8);
  }
  survey.berteCrowns=[];
  for(let i=0;i<coordinates.length;i+=4){
    survey.berteCrowns.push({x:coordinates[i]*.5,z:coordinates[i+1]*.5,
      height:coordinates[i+2]/8,width:coordinates[i+3]/8,
      seed:((i*.61803398875)%1),species:4,measuredBerte:true});
  }
  survey.inBerteCanopy=(x,z)=>{
    if(x< -283||x>103||z<1610||z>1840)return false;
    let inside=false;
    for(let i=0,j=envelope.length-1;i<envelope.length;j=i++){
      const a=envelope[i],b=envelope[j];
      if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
    }
    return inside;
  };
  const camp=survey.cabin;
  const site=survey.landmarks.find(mark=>mark.name==='South Camp cabin');
  camp.x=site.x=-27.98;camp.z=site.z=1752.18;
  camp.yaw=-1.946;camp.waterDistance=25.6;
  // Small craft occupy this gravel margin in the two summer orthophotos.
  // Moor the game’s skiff on the wet side of the southern point.
  camp.mooring={x:-44.5,z:1765.5,angle:-2.32,knotX:-40.7,knotZ:1763.8};
  // Pass along the measured open narrows west of the point. The cabin is
  // visible off the shoulder; an untouched glide no longer enters either
  // measured spruce stand behind the porch.
  settings.extraLaunches.cabin=[-78,1688,-73,1880,13.4,46,6];
  const narrows=survey.landmarks.find(mark=>mark.name==='South narrows');
  narrows.x=-106;narrows.z=1733;
  narrows.approach=[-219,1684,-24,1758,27,-4,13];
};

// Floor of the Côte-Nord spruce and lichen woodland, in linear reflectance.
// Reindeer lichen makes pale cushions on the drier openings; feathermoss and
// Labrador tea darken the rest, and grey boulders line the lake. Both ground
// layers read the same world metres, so neither shows a handoff.
window.berteMatSource=`
  float berteMatSeed(vec2 c){
    c=mod(c,4096.);vec3 h=fract(c.xyx*.1031);h+=dot(h,h.yzx+33.33);
    return fract((h.x+h.y)*h.z);
  }
  float berteMatNoise(vec2 p){
    vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);
    return mix(mix(berteMatSeed(i),berteMatSeed(i+vec2(1.,0.)),f.x),
               mix(berteMatSeed(i+vec2(0.,1.)),berteMatSeed(i+vec2(1.,1.)),f.x),f.y);
  }
  vec3 berteMatColour(vec2 xz,float range,float closure,float rise){
    float wide=berteMatNoise(xz/143.+3.1);
    float mid=berteMatNoise(mat2(.8,.6,-.6,.8)*xz/34.+wide*2.4);
    float cushion=mix(.5,berteMatNoise(xz/7.3+mid*2.1),1.-smoothstep(260.,900.,range));
    float grain=mix(.5,berteMatNoise(xz/1.7+cushion),1.-smoothstep(70.,260.,range));
    float fine=mix(.5,berteMatNoise(xz/.43),1.-smoothstep(16.,66.,range));
    float lichen=smoothstep(.50,.66,.46*wide+.30*mid+.24*cushion+.14*(grain-.5)+.11*(fine-.5))
                 *(1.-.65*closure)*mix(1.,.62,smoothstep(500.,2200.,range));
    vec3 moss=mix(vec3(.028,.042,.015),vec3(.080,.084,.026),smoothstep(.25,.75,.5*mid+.5*cushion));
    moss=mix(moss,vec3(.088,.058,.026),smoothstep(.60,.80,berteMatNoise(xz/12.+27.)));
    vec3 reindeer=mix(vec3(.135,.135,.078),vec3(.285,.270,.165),clamp(1.5*cushion*grain,0.,1.));
    vec3 colour=mix(moss,reindeer,lichen);
    // Wet ground behind the shore carries sedge, straw and green by turns.
    float sedge=(1.-smoothstep(1.3,3.8,rise+3.*(mid-.5)))*smoothstep(.34,.58,berteMatNoise(xz/9.+41.));
    colour=mix(colour,mix(vec3(.072,.092,.028),vec3(.190,.155,.062),grain)*(.7+.6*fine),sedge);
    // Labrador tea and dwarf birch: low round clumps, lit from the sun's side.
    float near=1.-smoothstep(90.,330.,range);
    vec2 q=xz/1.25+vec2(3.*mid,5.*cushion);
    float bush=berteMatNoise(q);
    float relief=(bush-berteMatNoise(q+vec2(.04,-.38)))*near;
    // Ragged at leaf scale: smooth edges read as painted camouflage.
    float ragged=bush+.30*(fine-.5)+.20*(berteMatNoise(xz/.71+5.)-.5)*near;
    float clump=smoothstep(.50,.72,ragged)*near*(1.-.75*sedge);
    vec3 leaf=mix(vec3(.022,.040,.016),vec3(.072,.052,.022),berteMatNoise(xz/4.1+9.));
    colour=mix(colour,leaf*(.45+1.1*fine),.82*clump);
    return colour*clamp(1.+1.3*relief+.80*(grain-.5)+.70*(fine-.5),.42,1.6);
  }
  // Rounded stones along the water's reach. rgb reflectance, a coverage.
  vec4 berteBoulders(vec2 xz,float height,float range){
    float band=1.-smoothstep(.30,1.20,height+1.1*(berteMatNoise(xz/8.)-.5));
    if(band<=0.)return vec4(0.);
    float resolve=1.-smoothstep(120.,420.,range);
    // Scattered boulders among smaller stones, never a paved edge.
    vec2 q=xz/1.6+1.3*vec2(berteMatNoise(xz/3.),berteMatNoise(xz/3.+19.));
    vec2 cell=floor(q),f=fract(q)-.5;
    f-=.46*(vec2(berteMatSeed(cell),berteMatSeed(cell+31.))-.5);
    f.x*=.7+.6*berteMatSeed(cell+3.);
    float kept=step(.38,berteMatSeed(cell+23.));
    float size=.20+.40*berteMatSeed(cell+7.)*berteMatSeed(cell+61.);
    float rim=length(f)+.16*(berteMatNoise(xz*2.3)-.5);
    float stone=mix(.28,kept*(1.-smoothstep(size-.07,size+.04,rim)),resolve);
    float tone=mix(.4,berteMatSeed(cell+13.),resolve);
    vec3 gneiss=mix(vec3(.080,.073,.062),vec3(.300,.280,.245),tone)*(1.+1.2*dot(f,vec2(.10,-.8))*resolve);
    gneiss*=.7+.6*mix(.5,berteMatNoise(xz*5.3),resolve);
    vec3 gravel=vec3(.070,.050,.028)*(.5+1.0*mix(.5,berteMatNoise(xz*3.1),resolve));
    vec3 colour=mix(gravel,gneiss,stone);
    // Stones at the waterline are wet and stained dark by the peat.
    colour*=mix(.34,1.,smoothstep(.08,.42,height));
    return vec4(colour,band);
  }
`;

window.lightBerteNarrows=(T,scene,crownAir)=>{
  const field=new T.TextureLoader().load('labrador-narrows-field.webp');
  field.anisotropy=6;
  const shared=`
    uniform sampler2D berteShore;
    vec2 berteUv(vec2 p){return vec2((p.x+435.)/600.,1.-(p.y-1502.)/432.);}
    float berteEdge(vec2 p){return 1.-smoothstep(.48,.96,length((p-vec2(-123.,1718.))/vec2(307.,223.)));}
    float berteMetres(float a){
      float q=(.5-a)/.43;return sign(q)*q*q*66.;
    }`;
  const skyUniforms=scene.children.find(o=>o.material?.uniforms?.berteSun)?.material.uniforms;
  const seen=new Set();
  scene.traverse(o=>{
    const mat=o.material;
    if(!mat||seen.has(mat))return;
    // The early atlas pass already built the sparse deciduous stands.
    if(crownAir&&mat.userData?.canopyRoot){
      const anchor=mat.vertexShader?.includes('vec4(p,1.)')?'p':'world';
      if(mat.isShaderMaterial)crownAir(mat,anchor);
      else if(mat.isMeshStandardMaterial){
        const prepare=mat.onBeforeCompile;
        mat.onBeforeCompile=(shader,renderer)=>{prepare.call(mat,shader,renderer);crownAir(shader,'standard');};
      }
      seen.add(mat);
      return;
    }
    if(!mat.isShaderMaterial)return;
    if(o.isWater){
      seen.add(mat);
      mat.uniforms.berteShore={value:field};
      mat.fragmentShader=shared+mat.fragmentShader
        .replace('float coast=shoreExposure,group=',`
          float reach=berteEdge(p);
          vec4 campWater=vec4(0.);
          if(reach>0.){
            vec2 uv=berteUv(p);
            campWater=texture2D(berteShore,uv);
            float corrected=max(0.,berteMetres(campWater.a));
            bank=mix(bank,corrected,reach);
            if(corrected<44.){
              vec2 da=vec2(texture2D(berteShore,uv+vec2(1./1000.,0.)).a-texture2D(berteShore,uv-vec2(1./1000.,0.)).a,
                  texture2D(berteShore,uv-vec2(0.,1./720.)).a-texture2D(berteShore,uv+vec2(0.,1./720.)).a);
              float normD=length(da);
              if(normD>.0001)away=mix(away,-da/normD,reach*smoothstep(.0001,.0016,normD));
            }
          }
          float coast=shoreExposure,group=`)
        .replace('vec3 n=normalize(vec3(slope.x,1.,slope.y));',`
          // The outfitter documents a current in front of South Camp. Both
          // mapped gravel spits shelter their lee margins. Oblique, advected
          // capillary ripples mark the narrowing flow and slip along each bank.
          float throat=exp(-pow((p.y-1733.)/73.,2.)-pow((p.x+109.)/67.,2.));
          float stream=throat*reach*smoothstep(2.,21.,bank);
          float speed=.52+.33*stream;
          float phaseA=dot(p,vec2(1.23,.67))-time*speed+1.3*sin(p.x*.073+p.y*.055-time*.17);
          float phaseB=dot(p,vec2(-.88,1.32))-time*speed*.80+sin(p.x*.065-time*.19);
          float facet=stream*(1.-smoothstep(.15,.64,footprint));
          slope+=facet*(vec2(.016,.011)*sin(phaseA)+vec2(-.010,.012)*cos(phaseB));
          vec3 n=normalize(vec3(slope.x,1.,slope.y));`)
        .replace('float shallow=exp(-.47*waterDepth);',`
          float opticalDepth=clamp(-log(max(.004,campWater.r))/.84,.08,7.2);
          waterDepth=mix(waterDepth,min(opticalDepth,max(.08,bank*.52+.08)),reach);
          float shallow=exp(-.47*waterDepth);`)
        .replace('vec3 gravel=shoal,resolvedBed=shoal;',`
          // Neutral mineral gravel reflects amber through the tannic shallows.
          // The 2015 RGB water column supplies a relative optical depth only.
          vec3 littoral=mix(vec3(.075,.075,.046),vec3(.38,.27,.12),campWater.g)*
            (.66+.66*campWater.b)*(.63+.37*daylight);
          // Peat stains these lakes like strong tea. Dissolved organic matter
          // takes blue first and green next, so the open water returns almost
          // nothing and its colour is the mirrored sky over brown-black.
          deep=vec3(.0080,.0058,.0031)*(.48+.52*daylight);
          shoal=mix(vec3(.052,.033,.010)*(.62+.38*daylight),littoral,reach);
          vec3 gravel=shoal,resolvedBed=shoal;`)
        .replace('vec3 transmission=exp(-path*vec3(.62,.34,.26));',`
          float gravelLight=dot(gravel,vec3(.24,.62,.14));
          floorColor=mix(floorColor,littoral*(.33+2.6*gravelLight),reach*.80);
          vec3 extinction=vec3(.36,.50,.90);
          vec3 transmission=exp(-path*extinction);`);
      // A nearby rain sheet desaturates water, trees and rock together. The
      // mirror already shades the landscape on the far side; here integrate
      // only the air from the physical water surface to the observing eagle.
      if(skyUniforms){
        for(const key of ['berteSun','berteLake','berteCloud'])mat.uniforms[key]=skyUniforms[key];
        mat.fragmentShader=mat.fragmentShader.replace(/void main\s*\(\s*\)\s*\{/,entry=>
          'uniform vec3 berteSun;uniform float berteLake;uniform sampler2D berteCloud;\n'+window.berteRainColumn+'\n'+entry)
          .replace('gl_FragColor=vec4(radiance,alpha);',`
            float campLocal=campDistance(cameraPosition.xz);
            float shoalBand=reach*(1.-smoothstep(5.,17.,bank));
            float wetContact=1.-smoothstep(.06,1.4,bank);
            // Shallow water below the spruce line sees a smaller sky hemisphere.
            radiance*=1.-shoalBand*(.17+.54*wetContact);
            if(campLocal>.001&&viewDistance>12.&&stormTime<160.){
              vec4 medium=campRainMedium(-v,viewDistance,campLocal);
              // The lake is only as far off as its banks: light rain veils it faintly.
              radiance=mix(radiance,medium.rgb,medium.a*.2);
            }
            gl_FragColor=vec4(radiance,alpha);`);
      }
      mat.needsUpdate=true;
    }else if(mat.uniforms?.ranges&&mat.uniforms?.stoneTint&&mat.uniforms?.sod){
      seen.add(mat);
      mat.uniforms.berteShore={value:field};
      mat.fragmentShader=shared+mat.fragmentShader.replace('photo=mix(photo,vec3(lum(photo)),arctic*.27);',`
        float southCampEdge=berteEdge(xz);
        vec4 campLand=vec4(0.);
        float recorded=0.,minerals=0.,meadow=0.;
        if(southCampEdge>0.){
          campLand=texture2D(berteShore,berteUv(xz));
          recorded=southCampEdge*smoothstep(.495,.54,campLand.a);
          float lightness=lum(campLand.rgb);
          float shoreHue=campLand.r-.76*campLand.g-.24*campLand.b;
          minerals=recorded*smoothstep(.13,.43,lightness)*smoothstep(-.002,.046,shoreHue);
          photo=mix(photo,campLand.rgb,recorded*.86);
          vec2 lawn=(xz-vec2(-36.,1754.))/vec2(23.,25.);
          float openGrass=1.-smoothstep(.79,1.15,length(lawn));
          meadow=recorded*openGrass*smoothstep(.006,.051,campLand.g-.83*campLand.r-.17*campLand.b);
        }
        photo=mix(photo,vec3(lum(photo)),arctic*.27);`)
      .replace('float green=smoothstep(.025,.15,c.g-(c.r+c.b)*.45);',`
        if(meadow>.01){
          float mossGrit=lum(texture2D(sod,xz*vec2(.51,.62)).rgb);
          vec3 turf=campLand.rgb*(.90+.25*mossGrit);
          c=mix(c,turf,.85*meadow);
        }
        if(minerals>.012){
          float small=lum(texture2D(rockScan,xz*vec2(.60,.66)).rgb);
          vec3 sandy=campLand.rgb*(.86+.30*small);
          c=mix(c,sandy,minerals*.95);
        }
        if(southCampEdge>0.){
          float inland=-berteMetres(campLand.a);
          vec3 facets=texture2D(rockScan,mat2(.81,.59,-.59,.81)*xz*.31).rgb;
          float grain=lum(facets);
          float edge=inland+1.9*(grain-.35)+.34*sin(xz.x*1.9+xz.y*.6);
          float strip=(1.-smoothstep(1.56,5.4,edge))*smoothstep(-1.,-.08,inland);
          float dry=smoothstep(.12,1.28,edge);
          vec3 gravel=mix(vec3(.05,.041,.032),vec3(.47,.421,.345),dry);
          c=mix(c,gravel*(.41+1.85*grain)+.25*(facets-grain),.89*strip*southCampEdge);
        }
        float green=smoothstep(.025,.15,c.g-(c.r+c.b)*.45);`);
      mat.needsUpdate=true;
    }
  });
};

// Use the same five path samples as the terrain’s southern rain cell. A single
// interpolated scattering value per crown vertex lets the intervening rain
// soften those silhouettes in the mainland, the local terrain and the mirror.
window.berteRainColumn=`
      float campDistance(vec2 xz){return 1.-smoothstep(300.,720.,length(xz-stormAnchor));}
      float campShadow(vec2 xz){
        vec2 q=xz-stormAnchor;
        float crosswise=dot(q,vec2(-stormDir.y,stormDir.x));
        float age=stormTime+16.-dot(q,stormDir)/stormSpeed-3.*sin(crosswise*.012);
        return (1.-smoothstep(4.,18.,age))*(1.-smoothstep(180.,430.,abs(crosswise)));
      }
      vec4 campRainMedium(vec3 ray,float depth,float local){
        if(stormTime>160.)return vec4(0.);
        float mass=0.;
        for(int i=0;i<5;i++){
          float d=12.+float(i)*42.;
          if(d>=depth)break;
          vec3 pos=cameraPosition+ray*d;
          vec2 q=pos.xz-stormAnchor;
          float across=dot(q,vec2(-stormDir.y,stormDir.x));
          float h=pos.y-berteLake;
          vec2 detailUv=vec2(across*.0067+h*.0013,stormTime*.004+h*.0009);
          float tail=texture2D(berteCloud,detailUv+vec2(.4,.23)).r;
          float sheet=campShadow(pos.xz)*campDistance(pos.xz);
          mass+=(.10+.36*tail)*sheet*(1.-smoothstep(35.,160.,h))*clamp((depth-d)/30.,0.,1.);
        }
        float scatter=(1.-exp(-mass*.49))*local;
        float sunward=max(0.,dot(ray,berteSun));
        vec3 curtain=mix(vec3(.166,.209,.248),vec3(.475,.378,.239),sunward*sunward);
        return vec4(curtain,scatter);
      }`;
window.berteCanopyAir=source=>{
  const uniforms={};
  for(const key of ['stormAnchor','stormDir','stormTime','stormSpeed','berteLake','berteCloud','berteSun'])uniforms[key]=source[key];
  const fields=`
    uniform vec2 stormAnchor,stormDir;
    uniform float stormTime,stormSpeed,berteLake;
    uniform vec3 berteSun;uniform sampler2D berteCloud;
    varying vec4 crownAir;
    ${window.berteRainColumn}
    vec4 rainBetweenSpruce(vec3 wp){
      float local=campDistance(cameraPosition.xz);
      vec3 delta=wp-cameraPosition;float depth=length(delta);
      if(local<.001||depth<12.)return vec4(0.);
      return campRainMedium(delta/depth,depth,local);
    }`;
  return (mat,kind)=>{
    Object.assign(mat.uniforms,uniforms);
    const standard=kind==='standard';
    const point=standard?'(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz':kind;
    const anchor=standard?'#include <project_vertex>':kind==='wp'?'vec4 mvPosition=viewMatrix*vec4(wp,1.);':'gl_Position=projectionMatrix*viewMatrix*vec4('+kind+',1.);';
    mat.vertexShader=fields+mat.vertexShader.replace(anchor,'crownAir=rainBetweenSpruce('+point+');\n'+anchor);
    const color=mat.fragmentShader.includes('#include <tonemapping_fragment>')?'#include <tonemapping_fragment>':'#include <colorspace_fragment>';
    mat.fragmentShader='varying vec4 crownAir;\n'+mat.fragmentShader.replace(color,
      'gl_FragColor.rgb=mix(gl_FragColor.rgb,crownAir.rgb,crownAir.a);\n'+color);
  };
};

// The lake outline is a trace of a 40 m class raster: straight runs, square
// steps and bevelled corners, up to 40 m outside the lidar waterline, with a
// flat gravel shelf filling the gap. Away from the surveyed camp and the
// Cabert outlet, move it onto the lidar waterline, round it, and break it into
// the small points and coves of a boulder shore. The same outline then drives
// the water sheet, the gravel shelf, the ground under it, the distance texture
// of the water and the boulders, so what is flown over is what is drawn.
window.refineBerteShore=function refineBerteShore(survey,{dem,level,indexLake}){
  if(survey.berteShore)return survey.berteShore;
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const ramp=(x,a,b)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
  const lerp=(a,b,t)=>a+(b-a)*t;
  // Banks already measured by hand keep their line: the camp narrows, the
  // Cabert corridor and the mouth of its outlet. The lidar inset around the
  // camp has its own ground, so there the trace is only rounded, never moved
  // on to the coarse height survey.
  const measured=[[-430,1515,155,1935],[-4016,1096,-3264,1624],[-3420,1450,-3290,1570]];
  const inset=[-544,1312,384,2224];
  const outside=(x,z,[l,t,r,b])=>ramp(Math.hypot(Math.max(l-x,0,x-r),Math.max(t-z,0,z-b)),0,90);
  function round(x,z){
    let w=1-ramp(Math.max(Math.abs(x),Math.abs(z)),4480,4790);
    for(const rect of measured){if(w<=0)return 0;w*=outside(x,z,rect);}
    return w;
  }
  const free=(x,z)=>{const w=round(x,z);return w>0?w*outside(x,z,inset):0;};
  const hash=(i,j)=>{let n=Math.imul(i,374761393)+Math.imul(j,668265263)|0;n=Math.imul(n^n>>>13,1274126177);return ((n^n>>>16)>>>0)/4294967296};
  function noise(x,z){
    const i=Math.floor(x),j=Math.floor(z),u=x-i,v=z-j,a=u*u*(3-2*u),b=v*v*(3-2*v);
    return lerp(lerp(hash(i,j),hash(i+1,j),a),lerp(hash(i,j+1),hash(i+1,j+1),a),b)*2-1;
  }
  const ragged=(x,z)=>9.5*noise(x/61+3.1,z/61+9.7)+4.6*noise(x/23+17.3,z/23+1.9)+1.7*noise(x/9.1+5.9,z/9.1+23.1);

  // Where the lidar ground crosses the lake surface along a line from the
  // mapped bank, land behind and water ahead. The nearest such place wins.
  function waterline(x,z,nx,nz){
    let best=null,prior=null,land=0;
    for(let t=-44;t<=20;t+=2){
      const h=dem(x+nx*t,z+nz*t)-(level+.05);
      if(h>0)land++;
      if(prior!==null&&prior>0&&h<=0){
        const at=t-2+2*prior/(prior-h);
        if(best===null||Math.abs(at)<Math.abs(best))best=at;
      }
      prior=h;
    }
    return {best,land,drowned:best===null&&land===0};
  }

  function prepare(ring,index){
    const path=ring.filter((p,i)=>{const q=ring[(i+1)%ring.length];return Math.hypot(p[0]-q[0],p[1]-q[1])>.03});
    if(path.length<3)return {path:ring,points:null};
    let area=0,perimeter=0;
    for(let i=0;i<path.length;i++){const a=path[i],b=path[(i+1)%path.length];area+=a[0]*b[1]-b[0]*a[1];perimeter+=Math.hypot(b[0]-a[0],b[1]-a[1]);}
    // Toward water: out of an island, into the lake from its outer bank.
    const side=(area>0?1:-1)*(index===0?1:-1);
    const points=[];
    for(let i=0;i<path.length;i++){
      const a=path[i],b=path[(i+1)%path.length],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
      const touched=round(a[0],a[1])+round(b[0],b[1])+round(a[0]+dx*.5,a[1]+dz*.5)>0;
      const steps=touched?Math.max(1,Math.ceil(len/5)):1;
      for(let j=0;j<steps;j++){const x=a[0]+dx*j/steps,z=a[1]+dz*j/steps;points.push({x,z,w:round(x,z),m:free(x,z),level:0});}
    }
    const n=points.length;
    if(n<5||!points.some(p=>p.w>0))return {path,points:null};
    const at=i=>points[((i%n)+n)%n];
    const along=new Float64Array(n);
    for(let i=1;i<n;i++)along[i]=along[i-1]+Math.hypot(points[i].x-points[i-1].x,points[i].z-points[i-1].z);
    // A Gaussian along the bank, in metres, so islets are not rounded away.
    function blur(value,sigma){
      return points.map((p,i)=>{
        let sum=value[i],weight=1;
        for(const dir of [-1,1]){
          let d=0,k=i;
          for(let step=1;step<n*.5;step++){
            const a=at(k),b=at(k+dir);d+=Math.hypot(b.x-a.x,b.z-a.z);k+=dir;
            if(d>sigma*2.5)break;
            const g=Math.exp(-.5*(d/sigma)**2);sum+=value[((k%n)+n)%n]*g;weight+=g;
          }
        }
        return sum/weight;
      });
    }
    const sigma=clamp(perimeter/26,4,17);
    const bx=blur(points.map(p=>p.x),sigma),bz=blur(points.map(p=>p.z),sigma);
    const offset=new Array(n).fill(0);
    for(let i=0;i<n;i++){
      const p=points[i];
      let k=1,dx=0,dz=0;
      while(k<6){
        dx=bx[(i+k)%n]-bx[(i-k+n)%n];dz=bz[(i+k)%n]-bz[(i-k+n)%n];
        if(Math.hypot(dx,dz)>12)break;k++;
      }
      const len=Math.hypot(dx,dz)||1;
      p.bx=bx[i];p.bz=bz[i];p.nx=-side*dz/len;p.nz=side*dx/len;
      if(p.m>0){
        const found=waterline(p.bx,p.bz,p.nx,p.nz);
        offset[i]=p.m*(found.best!==null?clamp(found.best+2.2,-40,9):found.drowned?-1.5:0);
      }
    }
    const median=offset.map((_,i)=>{const v=[-2,-1,0,1,2].map(k=>offset[((i+k)%n+n)%n]).sort((a,b)=>a-b);return v[2]});
    const smooth=blur(median,clamp(perimeter/40,3,9));
    const small=clamp(perimeter/260,.25,1);
    points.forEach((p,i)=>{p.s=smooth[i];p.r=ragged(p.bx,p.bz)*small;});
    return {path,points};
  }
  const outline=[survey.shore,...(survey.shoreHoles||[])].map(prepare);
  function ringOf(item){
    if(!item.points)return item.path;
    return item.points.map(p=>{
      if(p.w<=0||p.level>1)return [p.x,p.z];
      const s=p.s+(p.level?0:p.r);
      return [lerp(p.x,p.bx+p.nx*s,p.w),lerp(p.z,p.bz+p.nz*s,p.w)];
    });
  }
  // Coves and points must not cross one another. Where they would, give up
  // the raggedness first, then the move itself.
  function crossings(rings){
    const bins=new Map(),hits=[];
    const turn=(ax,az,bx,bz,cx,cz)=>(bx-ax)*(cz-az)-(bz-az)*(cx-ax);
    rings.forEach((ring,r)=>{
      for(let i=0;i<ring.length;i++){
        const a=ring[i],b=ring[(i+1)%ring.length];
        for(let x=Math.floor(Math.min(a[0],b[0])/32);x<=Math.floor(Math.max(a[0],b[0])/32);x++)
          for(let z=Math.floor(Math.min(a[1],b[1])/32);z<=Math.floor(Math.max(a[1],b[1])/32);z++){
            const key=x*4096+z;let list=bins.get(key);if(!list)bins.set(key,list=[]);
            for(const [s,j,c,d] of list){
              if(s===r&&(Math.abs(i-j)<=1||Math.abs(i-j)>=ring.length-1))continue;
              if(turn(a[0],a[1],b[0],b[1],c[0],c[1])*turn(a[0],a[1],b[0],b[1],d[0],d[1])<0&&
                 turn(c[0],c[1],d[0],d[1],a[0],a[1])*turn(c[0],c[1],d[0],d[1],b[0],b[1])<0)hits.push([r,i,s,j]);
            }
            list.push([r,i,a,b]);
          }
      }
    });
    return hits;
  }
  let rings=outline.map(ringOf),left=crossings(rings);
  const first=left.length;
  for(let pass=0;pass<8&&left.length;pass++){
    for(const [r,i,s,j] of left)for(const [ring,at] of [[r,i],[s,j]]){
      const points=outline[ring].points;if(!points)continue;
      const reach=2+pass*2,n=points.length,worst=points[at%n].level;
      for(let k=-reach;k<=reach+1;k++){const p=points[((at+k)%n+n)%n];p.level=Math.min(2,Math.max(p.level,worst+1));}
    }
    rings=outline.map(ringOf);left=crossings(rings);
  }
  if(left.length)console.warn('Aerie shore: '+left.length+' crossing edges remain in the Lac Berté outline (first pass had '+first+').');
  survey.mappedShore=survey.shore;survey.mappedShoreHoles=survey.shoreHoles;
  survey.shore=rings[0];survey.shoreHoles=rings.slice(1);

  // Nearest refined bank within 32 m, from a 32 m grid of its short edges.
  const bins=new Map();
  for(const ring of rings)for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],dx=b[0]-a[0],dz=b[1]-a[1],den=dx*dx+dz*dz;
    if(den<.0001)continue;
    if(Math.max(Math.abs(a[0]),Math.abs(a[1]))>4900)continue;
    const edge=[a[0],a[1],dx,dz,1/den];
    for(let x=Math.floor((Math.min(a[0],b[0])-32)/32);x<=Math.floor((Math.max(a[0],b[0])+32)/32);x++)
      for(let z=Math.floor((Math.min(a[1],b[1])-32)/32);z<=Math.floor((Math.max(a[1],b[1])+32)/32);z++){
        const key=x*4096+z;let list=bins.get(key);if(!list)bins.set(key,list=[]);list.push(edge);
      }
  }
  function bankDistance(x,z){
    let best=1024;
    for(const [ax,az,dx,dz,inv] of bins.get(Math.floor(x/32)*4096+Math.floor(z/32))||[]){
      const rx=x-ax,rz=z-az,t=clamp((rx*dx+rz*dz)*inv,0,1),ex=rx-dx*t,ez=rz-dz*t;
      best=Math.min(best,ex*ex+ez*ez);
    }
    return best<1024?Math.sqrt(best):Infinity;
  }
  const inLake=indexLake(survey.shore,survey.shoreHoles);

  // Ground under the new outline: below the surface on the water side, a low
  // bank on the land side. The gravel shelf draws the metres between.
  function bed(x,z,y){
    if(y<level-2.5||y>level+40||Math.max(Math.abs(x),Math.abs(z))>4790)return y;
    const d=bankDistance(x,z);
    if(d===Infinity)return y;
    const w=free(x,z);
    if(w<=0)return y;
    let ruled;
    if(inLake(x,z))ruled=Math.min(y,level-.30-Math.min(2,d*.09));
    else{
      const cap=level-.20+Math.max(0,d-3)*.27+Math.max(0,d-14)**2*.05;
      ruled=Math.max(Math.min(y,cap),Math.min(cap,level-.20+Math.min(.75,d*.07)));
    }
    return lerp(y,ruled,w);
  }

  // The regional distance picture of the water was baked from the old trace.
  // Restate its first channel, the metres to the bank, for the new one.
  function field(T,loader,url,span){
    const texture=loader.load(url,loaded=>{
      if(loaded.image instanceof HTMLCanvasElement)return;
      const image=loaded.image,canvas=document.createElement('canvas');
      canvas.width=image.width;canvas.height=image.height;
      const g=canvas.getContext('2d',{willReadFrequently:true});g.drawImage(image,0,0);
      const picture=g.getImageData(0,0,canvas.width,canvas.height),data=picture.data;
      const near=Math.round(255*Math.sqrt(32/450));
      for(let j=0;j<canvas.height;j++){
        const z=((j+.5)/canvas.height-.5)*span;
        for(let i=0;i<canvas.width;i++){
          const x=((i+.5)/canvas.width-.5)*span,w=round(x,z),k=4*(j*canvas.width+i);
          if(w<=0)continue;
          const d=bankDistance(x,z),old=data[k];
          if(!inLake(x,z))data[k]=0;
          else if(d!==Infinity)data[k]=Math.round(255*Math.sqrt(d/450));
          else if(old<near)data[k]=near;
        }
      }
      g.putImageData(picture,0,0);
      loaded.image=canvas;loaded.needsUpdate=true;
    });
    texture.anisotropy=12;
    return texture;
  }

  // A wet dark foot and above it a broken band of rounded blocks, each with
  // its own lichen tone and a dark joint, with sedge reaching down in places:
  // the mark of a Cote-Nord lake from the air. No new texture.
  function shade(terrain){
    const anchor='/* canopy transmission */';
    if(!terrain.fragmentShader.includes(anchor))throw new Error('Lac Berté shore shader anchor missing');
    terrain.fragmentShader=`
      vec3 berteShoreHash(vec2 p){
        vec3 q=fract(mod(p,289.).xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yzz)*q.zyx);
      }
      float berteShoreNoise(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(berteShoreHash(i).x,berteShoreHash(i+vec2(1.,0.)).x,f.x),
          mix(berteShoreHash(i+vec2(0.,1.)).x,berteShoreHash(i+1.).x,f.x),f.y);
      }
    `+terrain.fragmentShader.replace(anchor,`
      if(wp.y<shoreLevel+1.5&&!(xz.x>-430.&&xz.x<155.&&xz.y>1515.&&xz.y<1935.)){
        float above=wp.y-shoreLevel;
        float shorePx=max(length(dFdx(xz)),length(dFdy(xz)));
        float shoreReach=berteShoreNoise(xz*.043+7.1),shoreClump=berteShoreNoise(xz*.17+2.3);
        float shoreFine=mix(berteShoreNoise(xz*2.9+19.),.5,smoothstep(.2,.6,shorePx));
        float shoreKind=berteShoreNoise(xz*.061+13.);
        vec2 stoneAt=xz*(shoreKind>.58?.62:shoreKind>.40?1.25:2.1)
          +.75*vec2(berteShoreNoise(xz*.8),berteShoreNoise(xz*.8+31.));
        vec2 stoneCell=floor(stoneAt),stonePart=fract(stoneAt);
        float stoneNear=8.,stoneTone=.5;vec2 stoneFace=vec2(0.);
        if(shorePx<.75)for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
          vec2 o=vec2(float(i),float(j));vec3 h=berteShoreHash(stoneCell+o);
          vec2 q=stonePart-o-h.xy;float m=dot(q,q)*(.7+.6*h.z);
          if(m<stoneNear){stoneNear=m;stoneTone=h.z;stoneFace=q;}
        }
        float stoneSeen=1.-smoothstep(.22,.72,shorePx);
        float stoneJoint=smoothstep(.16,.44,stoneNear+.35*(shoreFine-.5)+.30*max(0.,.55-stoneTone));
        // Each block is domed: its sunward and skyward side is the paler one.
        float stoneDome=clamp(.82-.55*dot(stoneFace,normalize(sun.xz+vec2(.0001)))*-1.,.45,1.25);
        vec3 shoreStone=mix(vec3(.050,.047,.040),vec3(.250,.232,.190),smoothstep(.15,.9,stoneTone));
        shoreStone=mix(vec3(.105,.098,.080),mix(shoreStone*stoneDome,vec3(.018,.018,.013),stoneJoint),stoneSeen);
        shoreStone*=.72+.56*mix(shoreFine,shoreClump,smoothstep(.6,2.5,shorePx));
        float shoreBank=smoothstep(.50,.64,berteShoreNoise(xz*.083+5.)+.25*(shoreClump-.5));
        float shoreSedge=max(smoothstep(.52,.68,.65*shoreClump+.35*shoreFine)*smoothstep(.10,.40,above),
          shoreBank*smoothstep(.02,.16,above+.10*(shoreFine-.5)));
        shoreStone=mix(shoreStone,mix(vec3(.026,.036,.012),vec3(.105,.098,.035),shoreFine),shoreSedge);
        vec3 shoreLight=vec3(.66,.66,.66)*(.55+.45*skyView)+vec3(1.05,.95,.80)*max(0.,dot(normal,sun))*sunlit;
        float shoreCrown=.22+.80*smoothstep(.25,.80,shoreReach)+.30*(shoreClump-.5);
        float shoreRim=1.-smoothstep(shoreCrown*.6,shoreCrown,above);
        c=mix(c,shoreStone*shoreLight,.93*shoreRim);
        float shoreWet=1.-smoothstep(.06,.16+.16*(shoreFine-.5)+.08*shoreReach,above);
        c=mix(c,c*vec3(.33,.31,.27),shoreWet);
      }
      `+anchor);
  }

  // Blocks along the waterline, in clumps, part drowned. Their tops join the
  // shelf as ground.
  const tops=new Map();
  function rocks(T,scene,{ground,texture}){
    let seed=90481;
    const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
    const cells=new Map(),size=512;
    for(const [index,ring] of rings.entries()){
      let area=0;for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length];area+=a[0]*b[1]-b[0]*a[1];}
      const side=(area>0?1:-1)*(index===0?1:-1);
      let carry=rand()*4;
      for(let i=0;i<ring.length;i++){
        const a=ring[i],b=ring[(i+1)%ring.length],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
        for(;carry<len;carry+=1.6+rand()*2.8){
          const x=a[0]+dx*carry/len,z=a[1]+dz*carry/len;
          if(round(x,z)<1)continue;
          const clump=noise(x/31+40,z/31+8);
          if(clump<-.58||rand()>.80+clump*.45)continue;
          const count=1+Math.floor(rand()*rand()*(clump>.2?6:3));
          for(let j=0;j<count;j++){
            const across=(rand()*rand()*(rand()<.62?-3.4:4.2))+(rand()-.5),slide=(rand()-.5)*3.2;
            const nx=-side*dz/len,nz=side*dx/len;
            const px=x+nx*across+dx/len*slide,pz=z+nz*across+dz/len*slide;
            const r=(.30+1.05*rand()**2.3)*(j?.72:1)*(clump>.35&&rand()<.07?1.7:1);
            const wet=inLake(px,pz),floor=wet?level-.05-.10*r:Math.max(level-.05,ground(px,pz));
            const stone={x:px,y:floor+r*.10,z:pz,r,sx:r*(.90+.45*rand()),sy:r*(.45+.28*rand()),sz:r*(.70+.40*rand()),
              turn:rand()*6.283,lean:(rand()-.5)*.45,tone:rand(),shape:Math.floor(rand()*3)};
            const key=Math.floor(px/size)+','+Math.floor(pz/size);
            let list=cells.get(key);if(!list)cells.set(key,list=[]);list.push(stone);
            const top=Math.floor(px/8)*4096+Math.floor(pz/8);
            let at=tops.get(top);if(!at)tops.set(top,at=[]);at.push(stone);
          }
        }
        carry-=len;
      }
    }
    const material=new T.MeshStandardMaterial({map:texture('shore-stone.webp',true),roughness:.86,metalness:0});
    material.onBeforeCompile=shader=>{
      shader.vertexShader='varying float berteRise;\n'+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
        berteRise=(modelMatrix*instanceMatrix*vec4(transformed,1.)).y-${level.toFixed(3)};`);
      shader.fragmentShader='varying float berteRise;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        diffuseColor.rgb*=mix(.30,1.,smoothstep(.04,.20,berteRise));`);
    };
    material.customProgramCacheKey=()=>'berte-shore-blocks';
    const shapes=[0,1,2].map(k=>{
      const core=new T.IcosahedronGeometry(1,1),p=core.attributes.position;
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
        const f=1+.20*Math.sin(3.1*x+4.2*z+k*2.3)+.13*Math.cos(5.8*y-2.5*x+k*1.27);
        p.setXYZ(i,x*f,Math.max(-.6,y*f),z*f);
      }
      core.computeVertexNormals();return core;
    });
    const transform=new T.Object3D(),tone=new T.Color(),meshes=[];
    for(const list of cells.values())for(let shape=0;shape<3;shape++){
      const part=list.filter(s=>s.shape===shape);if(!part.length)continue;
      const mesh=new T.InstancedMesh(shapes[shape],material,part.length);
      part.forEach((s,i)=>{
        transform.position.set(s.x,s.y,s.z);transform.scale.set(s.sx,s.sy,s.sz);
        transform.rotation.set(s.lean,s.turn,-s.lean*.6);transform.updateMatrix();mesh.setMatrixAt(i,transform.matrix);
        const k=.30+.38*s.tone*s.tone;tone.setRGB(k*1.04,k,k*.84);mesh.setColorAt(i,tone);
      });
      mesh.name='Lac Berté shore blocks';mesh.computeBoundingSphere();mesh.visible=false;
      mesh.receiveShadow=true;scene.add(mesh);meshes.push(mesh);
    }
    // Past 900 m a metre block is under a pixel.
    let lastX=Infinity,lastZ=Infinity;
    return {
      meshes,count:[...cells.values()].reduce((n,l)=>n+l.length,0),
      update(player){
        if(Math.abs(player.x-lastX)+Math.abs(player.z-lastZ)<24)return;
        lastX=player.x;lastZ=player.z;
        for(const mesh of meshes){
          const s=mesh.boundingSphere;
          mesh.visible=Math.hypot(player.x-s.center.x,player.z-s.center.z)-s.radius<900&&player.y-level<650;
        }
      },
      top(x,z){
        let y=-Infinity;
        for(const s of tops.get(Math.floor(x/8)*4096+Math.floor(z/8))||[]){
          const q=((x-s.x)**2+(z-s.z)**2)/(s.r*s.r*.8);
          if(q<1)y=Math.max(y,s.y+s.sy*Math.sqrt(1-q));
        }
        return y;
      }
    };
  }
  return survey.berteShore={bed,field,shade,rocks,bankDistance,free,rings};
};
