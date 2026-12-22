// The last look at each frame, as a camera would record it.
//
// makeFlightView in flight-light.js relights the resolved scene. This pass then
//  - scatters light along the sightline, so far ridges fade into the sky that
//    is really behind them, blue first, and valleys hold more air than summits;
//  - gives soil, rock and foliage the grain that the regional surveys blur out
//    at close range. It is anchored in the world and lit by the same sun;
//  - spreads the brightest light through the lens,
//  - stops down for broad sunlit ground, on the face itself and, gently, over
//    the whole frame, so a view tuned across water also holds beside pale rock, and
//  - sets the exposure on a film curve with a soft shoulder and a real black.
// Every world uses the same pass. Only the clarity of its air and its exposure differ.
window.makePhotoFinish=function makePhotoFinish(T,renderer,world){
  // Meteorological range in kilometres, height scale of the haze in metres,
  // exposure, contrast and colour strength.
  const looks={
    acadia:[46,420,1.10,.20,.94],alaska:[52,900,1.16,.24,.92],canyon:[70,1300,1.20,.22,.88],
    crater:[74,1100,1.05,.28,.95],dixville:[40,620,1.26,.24,.86],labrador:[44,560,1.04,.28,1.0],
    lofoten:[52,680,1.05,.26,.94],moosehead:[42,560,1.07,.27,.96],surry:[23,420,1.02,.32,1.0],
    swiss:[56,1000,1.03,.26,.90],winnipesaukee:[42,560,1.05,.26,.90],yellowstone:[56,700,1.01,.32,1.0],
    yosemite:[50,800,1.20,.24,.94]
  };
  const [range,scale,exposure,contrast,colour]=looks[world.region]||[48,700,1.03,.28,.95];
  const night=world.region==='acadia';
  const small=matchMedia('(pointer: coarse)').matches;
  const snowy=world.region==='alaska'||world.region==='swiss';
  // The band of sky just above the horizon, averaged by bearing. Haze over a
  // long path converges on this colour, not on one fog tint for the whole map.
  const strip=new Uint8Array(64*4);strip.fill(160);
  let measured=false;
  const horizon=new T.DataTexture(strip,64,1,T.RGBAFormat);
  horizon.wrapS=T.RepeatWrapping;horizon.minFilter=horizon.magFilter=T.LinearFilter;
  function readHorizon(){
    const picture=world.skyTexture?.image;
    if(measured||!picture||!(picture.width>0))return;
    measured=true;
    try{
      const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;
      const context=canvas.getContext('2d',{willReadFrequently:true});
      context.drawImage(picture,0,0,64,64);
      const pixels=context.getImageData(0,27,64,4).data;
      // Some domes turn their panorama to the sun. Haze must turn with it.
      const turn=Math.round(((((world.skyTurn||0)%1)+1)%1)*64);
      for(let x=0;x<64;x++){
        const total=[0,0,0];let weight=0;
        for(let k=-4;k<=4;k++)for(let y=0;y<4;y++){
          const at=(y*64+(x+turn+k+64)%64)*4,w=1-Math.abs(k)/5;
          for(let c=0;c<3;c++)total[c]+=w*(pixels[at+c]/255)**2.2;
          weight+=w;
        }
        for(let c=0;c<3;c++)strip[x*4+c]=Math.round(255*(total[c]/weight)**(1/2.2));
        strip[x*4+3]=255;
      }
      horizon.needsUpdate=true;
    }catch(error){console.warn('Distance haze is using a neutral sky colour in '+world.region+'.',error);}
  }
  const level=Number.isFinite(world.waterLevel)?world.waterLevel:null;
  // The Colorado falls along its bend. Every other lake is level.
  const river=world.region==='canyon';
  const surface=river?'2.60+.0006*(point.x+920.)':level===null?null:level.toFixed(4);
  const reach=river?2.15:0;
  // Bare geyser ground takes the most. Elsewhere roads and walls share the view.
  const grit=world.region==='yellowstone'?1.35:.46;
  const uniforms={
    graded:{value:null},depth:{value:null},bloom:{value:null},around:{value:null},horizon:{value:horizon},
    adapted:{value:null},lens:{value:new T.Vector4()},centre:{value:new T.Vector2()},viewToWorld:{value:new T.Matrix3()},origin:{value:new T.Vector3()},
    sun:{value:world.sunDirection},seed:{value:0}
  };
  const triangle=new T.BufferGeometry();
  triangle.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const flat={depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:'varying vec2 at;void main(){at=position.xy*.5+.5;gl_Position=vec4(position,1.);}'};
  const finish=new T.ShaderMaterial({...flat,uniforms,fragmentShader:`
    varying vec2 at;
    uniform sampler2D graded,bloom,around,horizon;
    uniform highp sampler2D depth,adapted;
    uniform vec4 lens;
    uniform vec2 centre;
    uniform mat3 viewToWorld;
    uniform vec3 origin,sun;
    uniform float seed,grainOctaves;
    float key(vec3 p){
      p=fract(p*vec3(.1031,.11369,.13787));
      p+=dot(p,p.yzx+19.19);
      return fract((p.x+p.y)*p.z);
    }
    // Value noise with its analytic gradient.
    vec4 grain3(vec3 p){
      vec3 i=floor(p),f=p-i,u=f*f*(3.-2.*f),du=6.*f*(1.-f);
      float a=key(i),b=key(i+vec3(1,0,0)),c=key(i+vec3(0,1,0)),d=key(i+vec3(1,1,0));
      float e=key(i+vec3(0,0,1)),g=key(i+vec3(1,0,1)),h=key(i+vec3(0,1,1)),j=key(i+vec3(1,1,1));
      vec4 low=vec4(a,b-a,c-a,a-b-c+d),high=vec4(e,g-e,h-e,e-g-h+j),k=mix(low,high,u.z),s=high-low;
      return vec4(k.x+k.y*u.x+k.z*u.y+k.w*u.x*u.y,
        du*vec3(k.y+k.w*u.y,k.z+k.w*u.x,s.x+s.y*u.x+s.z*u.y+s.w*u.x*u.y));
    }
    void main(){
      ivec2 pixel=ivec2(gl_FragCoord.xy);
      vec3 shown=texelFetch(graded,pixel,0).rgb;
      vec3 light=pow(shown,vec3(2.2));
      float z=texelFetch(depth,pixel,0).r;
      float eye=lens.x/(1.-z*(1.-lens.y));
      vec3 ray=viewToWorld*vec3((gl_FragCoord.xy-.5*vec2(textureSize(graded,0)))*lens.z+centre,-1.);
      float stretch=length(ray),path=eye*stretch;
      vec3 look=ray/stretch;
      bool land=z<.9999995;
      bool scenery=land&&eye>4.6;
      // A lens records broad light and shade at full strength and fine detail
      // gently. The relit frame has the opposite balance, the look of a tone
      // mapped picture. Restore it against the mean light of the same layer,
      // so a bright sky can never leak a halo over a dark ridge.
      float held=1.;
      float leafy=0.;
      if(!land||scenery){
        vec4 field=texture2D(around,at);
        vec2 layer=land?field.xy:field.zw;
        float value=pow(max(.0004,dot(light,vec3(.2126,.7152,.0722))),1./2.2);
        float mean=mix(value,layer.x/max(.0001,layer.y),smoothstep(.0,.12,layer.y));
        float broad=land?.40*pow((mean+.035)/.435,1.17):.62*pow(mean/.62,1.10);
        leafy=land?smoothstep(.0,.05,light.g-light.r)*smoothstep(-.06,.03,light.g-light.b):0.;
        float fine=pow(value/max(.02,mean),land?.72-.16*leafy:.74);
        light*=pow(clamp(broad*fine/value,.45,1.9),2.2);
        ${night?'':`// A wide face in full sun is exposed for its own surface. Half of
        // the reading is broad, which keeps its texture without a rim at its edge.
        if(land)held=1.-.34*smoothstep(.45,.82,.5*(mean+value))${snowy?`
          // Snow and ice are meant to print white and keep most of theirs.
          *(1.-.7*smoothstep(.75,.98,light.b/max(.004,light.r)))`:''};`}
      }
      if(scenery){
        vec3 point=origin+ray*eye;
        ${surface===null||night?'':`// Suspended silt tints a lake. It does not glow through a reflection.
        float lake=1.-smoothstep(.25,1.1,abs(point.y-(${surface}))-eye*eye/(lens.x*16777216.)-${reach.toFixed(2)});
        light=mix(light,vec3(dot(light,vec3(.2126,.7152,.0722))),.30*lake);`}
        float quant=eye*eye/(lens.x*16777216.);
        float near=smoothstep(4.6,9.,eye)*(1.-smoothstep(230.,620.,path))*(1.-smoothstep(.10,.5,quant));
        ${surface===null?'':`near*=smoothstep(.22,1.1,abs(point.y-(${surface}))-quant-${reach.toFixed(2)});`}
        // Fit the visible face. At a silhouette the two sides disagree and the
        // relief fades out, so no needle or railing gains an outline.
        vec3 px=dFdx(point),py=dFdy(point);
        if(near>.004){
          vec3 face=cross(px,py);
          face*=inversesqrt(max(1.e-12,dot(face,face)));
          if(dot(face,look)>0.)face=-face;
          float edge=max(length(px),length(py))/max(.0001,path*lens.z);
          float width=max(path*lens.z,quant);
          float tone=0.;vec3 slope=vec3(0.);
          float metres=9.1,gain=.40;
          for(int i=0;i<${small?4:6};i++){
            // A slow device fades out the finest octaves; kept is 1 otherwise.
            float kept=min(1.,grainOctaves-float(i));
            float resolved=(1.-smoothstep(.30,.85,width/metres))*kept;
            if(resolved<=0.)break;
            vec4 n=grain3(point/metres+float(i)*17.3);
            tone+=resolved*gain*(n.x-.5);
            slope+=resolved*gain*n.yzw;
            metres*=.40;gain*=1.24;
          }
          slope-=face*dot(slope,face);
          float rake=dot(slope,sun)*(1.-smoothstep(9.,30.,edge));
          float lum=dot(light,vec3(.2126,.7152,.0722));
          // Snow, foam and painted walls keep a cleaner surface than soil and leaves.
          float body=near*(1.-.72*smoothstep(.42,.80,lum));
          light*=exp2(clamp(body*${grit.toFixed(2)}*(tone-.31*rake)*(1.-.45*leafy),-1.1,.75));
          // Dry and damp patches differ in hue as well as in brightness.
          light*=1.+body*tone*${(.7*grit).toFixed(2)}*vec3(.075,0.,-.10);
        }
        float ice=0.;
        ${world.region==='alaska'?`// Glacier ice scatters nearly all visible light. In shade it is a pale
        // blue-white, far brighter than the rock around it.
        ice=smoothstep(.66,.79,(light.b-light.r)/max(.004,light.b))*smoothstep(.10,.24,(light.b-light.g)/max(.004,light.b));
        ice*=smoothstep(.3,1.5,point.y-(${surface})-quant)*smoothstep(.006,.03,light.b);
        float shine=dot(light,vec3(.2126,.7152,.0722));
        light=mix(light,min(vec3(.72),pow(shine,.80)*2.1*vec3(.78,.98,1.20)),ice);`:''}
        // Open shade is cool, not violet. Bound the skylight on dark ground.
        float bounded=${night?'0.':'1.-smoothstep(.22,.55,light.b)'};
        ${surface===null?'':`bounded*=smoothstep(.3,1.5,point.y-(${surface})-quant-${reach.toFixed(2)});`}
        float warmest=max(light.r,light.g);
        bounded*=1.-ice;
        light.b=mix(light.b,min(light.b,.86*warmest+.18*light.b),bounded);
        light.r=mix(light.r,max(light.r,.80*light.g),bounded);
        // No two crowns share a pigment, and neighbouring stands differ in age
        // and species. Read from the ground position, the variation is the
        // same on every representation of a tree, so no handoff can show.
        float crop=smoothstep(${world.region==='yellowstone'?'-.12,.03':'.02,.15'},(light.g-light.r)/max(.006,light.g))*smoothstep(${world.region==='yellowstone'?'.45,.80':'-.22,.06'},(light.g-light.b)/max(.006,light.g));
        ${world.region==='yellowstone'||world.region==='dixville'?'':`// A sunlit crown can measure as much red as green. Its very low blue
        // still tells it from rock and straw. Autumn leaves stay outside.
        crop=max(crop,smoothstep(-.08,.04,(light.g-light.r)/max(.006,light.g))*smoothstep(.30,.55,(light.g-light.b)/max(.006,light.g)));`}
        crop*=1.-smoothstep(.46,.76,light.g);
        ${surface===null?'':`crop*=smoothstep(.3,1.5,point.y-(${surface})-quant-${reach.toFixed(2)});`}
        ${night?'crop=0.;':''}
        ${river?`// Navajo sandstone runs from cream to rust. It is never lime.
        float stone=smoothstep(.3,1.5,point.y-(${surface})-quant-${reach.toFixed(2)});
        light.g=mix(light.g,min(light.g,.64*light.r+.12*light.b),stone);
        light=mix(light,light*(1.-.35*smoothstep(.45,.9,light.r)),stone);
        crop=0.;`:''}
        crop*=1.-ice;
        ${night||river||world.region==='dixville'?'':`// Sunlit turf is not a crown. Sorting it by hue split one meadow into dark
        // green and untouched lemon, with a hard edge where red passed green.
        // Level ground takes one muted olive grade that varies smoothly.
        vec3 plane=cross(px,py);
        float daylight=dot(light,vec3(.2126,.7152,.0722));
        float turf=smoothstep(.45,.75,abs(plane.y)*inversesqrt(max(1.e-24,dot(plane,plane))))
          *smoothstep(.10,.22,daylight)*smoothstep(.30,.55,(light.g-light.b)/max(.006,light.g))
          *smoothstep(-.32,-.12,(light.g-light.r)/max(.006,light.g))*(1.-ice);
        ${surface===null?'':`turf*=smoothstep(.3,1.5,point.y-(${surface})-quant-${reach.toFixed(2)});`}
        light=mix(light,daylight*vec3(.76,.85,.45),.55*turf);
        crop*=1.-turf;`}
        if(crop>.02&&path<5200.){
          vec3 rooted=vec3(point.x,.35*point.y,point.z);
          float crownScale=1.-smoothstep(.20,.60,max(path*lens.z,quant)/7.4);
          float each=crownScale>0.?crownScale*(grain3(rooted/7.4).x-.5):0.;
          float stand=grain3(rooted/71.).x-.5;
          float mixWeight=crop*smoothstep(14.,60.,path)*(1.-smoothstep(3400.,5200.,path));
          // Leaves reflect little blue. Skylight cools the shade between them
          // without turning a whole forest teal.
          float leafLight=dot(light,vec3(.2126,.7152,.0722));
          // Seen from the air, sunlit needles are a muted olive and the
          // shaded ones lean blue green. Neither comes near yellow.
          vec3 sunLeaf=vec3(.80,1.07,.50),shadeLeaf=vec3(.74,1.06,.74);
          vec3 pigment=mix(shadeLeaf,sunLeaf,smoothstep(.012,.16,leafLight));
          // A forest is one of the darkest things in daylight.
          leafLight*=1.-.34*smoothstep(.03,.22,leafLight);
          // Grey green rock keeps more of its own colour than a leaf does.
          float brightest=max(light.r,max(light.g,light.b));
          float vivid=smoothstep(.08,.32,(brightest-min(light.r,min(light.g,light.b)))/max(.006,brightest));
          light=mix(light,leafLight*pigment/dot(pigment,vec3(.2126,.7152,.0722)),.80*mixWeight*vivid);
          light*=exp2(mixWeight*(.90*each+.58*stand));
          // Crowns differ from olive to blue green. Red stays below green.
          light*=1.+mixWeight*(.62*each+.55*stand)*vec3(.22,0.,-.14);
          // The brightest sprays roll off before they reach a pale yellow.
          light/=1.+mixWeight*2.2*max(0.,dot(light,vec3(.2126,.7152,.0722))-.11);
        }
        ${night?`// Moonlight is dim, faintly cool sunlight. Rock and forest keep little
        // colour under it; the aurora keeps its own in the sky and the sea.
        float sea=1.-smoothstep(.25,1.1,abs(point.y-(${surface}))-quant);
        float moonlit=dot(light,vec3(.2126,.7152,.0722));
        light=mix(light,moonlit*vec3(.80,1.,1.24),mix(.80,.50,sea))*mix(.36,.50,sea);`:''}
        // Rayleigh and aerosol extinction between the lens and the surface,
        // integrated through an exponential atmosphere.
        float rise=ray.y*eye/${scale.toFixed(1)};
        float base=max(0.,(origin.y-(${(level??0).toFixed(2)}))/${scale.toFixed(1)});
        float column=exp(-min(base,6.))*(abs(rise)<.001?1.:(1.-exp(-clamp(rise,-8.,30.)))/rise);
        float km=max(0.,path-60.)*.001*clamp(column,.0,1.35);
        vec3 tau=km*(vec3(.62,.86,1.34)*${(3.912/range).toFixed(5)});
        vec3 through=exp(-tau);
        vec3 airlight=pow(texture2D(horizon,vec2(.5+atan(look.z,look.x)*.15915494,.5)).rgb,vec3(2.2));
        // A long path mixes many bearings, so haze is paler than the sky behind it.
        airlight=mix(airlight,vec3(dot(airlight,vec3(.2126,.7152,.0722)))*vec3(1.04,1.,.99),.42);
        float toSun=max(0.,dot(look,sun));
        airlight*=${night?'.30':'.80+.38*pow(toSun,7.)'};
        light=light*through+airlight*(1.-through);
      }
      // Highlights spread through the glass before they reach the film.
      light+=texture2D(bloom,at).rgb*${night?'.34':'.20'};
      vec2 off=(at-.5)*vec2(1.06,1.);
      light*=${exposure.toFixed(3)}*held*(1.-texelFetch(adapted,ivec2(0),0).r)*(1.-.42*dot(off,off));
      float y=dot(light,vec3(.2126,.7152,.0722));
      // Chlorophyll photographs duller than a display green.
      float leaf=clamp((light.g-max(light.r,light.b))/max(.02,light.g),0.,1.);
      light=mix(light,vec3(y)*vec3(.95,1.03,.84),.50*leaf);
      light=max(vec3(0.),mix(vec3(y),light,${colour.toFixed(3)}));
      vec3 film=pow(light,vec3(1./2.2));
      // A gentle S: open middle tones and dense shadows. Above white it runs
      // straight, so a brighter surface can never print darker.
      vec3 inside=min(film,vec3(1.));
      film=mix(inside,inside*inside*(3.-2.*inside),${contrast.toFixed(3)})+(film-inside)*${(1-contrast).toFixed(3)};
      // A long shoulder leaves sunlit stone and snow some texture.
      vec3 over=max(vec3(0.),film-.76);
      film-=over*over/(over+.36);
      film=max(vec3(0.),film-.032)/(1.-.032);
      float dust=key(vec3(gl_FragCoord.xy,seed))+key(vec3(gl_FragCoord.yx+31.7,seed+3.))-1.;
      film+=dust*(.0035+.014*(1.-smoothstep(.05,.75,dot(film,vec3(.33)))));
      gl_FragColor=vec4(clamp(film,0.,1.),1.);
    }`});
  const spread=new T.ShaderMaterial({...flat,uniforms:{source:{value:null},stride:{value:new T.Vector2()},threshold:{value:0}},fragmentShader:`
    varying vec2 at;uniform sampler2D source;uniform vec2 stride;uniform float threshold;
    vec4 tap(vec2 q){
      vec4 c=texture2D(source,q);
      if(threshold<=0.)return c;
      c.rgb=pow(c.rgb,vec3(2.2));
      float peak=max(c.r,max(c.g,c.b));
      return c*smoothstep(threshold,threshold+.42,peak);
    }
    void main(){
      vec4 total=tap(at)*.227;
      total+=(tap(at+stride*1.385)+tap(at-stride*1.385))*.316;
      total+=(tap(at+stride*3.231)+tap(at-stride*3.231))*.0705;
      gl_FragColor=total;
    }`});
  // Mean light of the land and of the sky, kept apart. The eagle belongs to neither.
  const survey=new T.ShaderMaterial({...flat,uniforms:{source:{value:null},depth:uniforms.depth,lens:uniforms.lens},fragmentShader:`
    varying vec2 at;uniform sampler2D source;uniform highp sampler2D depth;uniform vec4 lens;
    void main(){
      ivec2 size=textureSize(source,0),corner=ivec2(gl_FragCoord.xy)*8;
      vec4 total=vec4(0.);
      for(int j=0;j<3;j++)for(int i=0;i<3;i++){
        ivec2 q=min(corner+ivec2(1+i*3,1+j*3),size-1);
        float z=texelFetch(depth,q,0).r;
        float v=pow(dot(pow(texelFetch(source,q,0).rgb,vec3(2.2)),vec3(.2126,.7152,.0722)),1./2.2);
        if(z>=.9999995)total.zw+=vec2(v,1.);
        else if(lens.x/(1.-z*(1.-lens.y))>4.6)total.xy+=vec2(v,1.);
      }
      gl_FragColor=total/9.;
    }`});
  // One number for the frame: how much of the land stands in full sun. The eye
  // stops down for it over a second or two. It only ever darkens, by a third
  // of a stop at most, so a turning view cannot pump or flicker.
  const meter=new T.ShaderMaterial({...flat,uniforms:{source:{value:null},previous:{value:null},rate:{value:1}},fragmentShader:`
    uniform sampler2D source;uniform highp sampler2D previous;uniform float rate;
    void main(){
      float sunlit=0.,ground=0.;
      for(int j=0;j<9;j++)for(int i=0;i<16;i++){
        vec2 cell=texture2D(source,(vec2(i,j)+.5)/vec2(16.,9.)).xy;
        sunlit+=cell.y*smoothstep(.42,.74,cell.x/max(.0001,cell.y));
        ground+=cell.y;
      }
      // A view that is nearly all sky keeps its exposure.
      float stop=${night?'0.':snowy?'.10':'.20'}*smoothstep(.10,.55,sunlit/max(14.4,ground));
      gl_FragColor=vec4(mix(texture2D(previous,vec2(.5)).r,stop,rate),0.,0.,1.);
    }`});
  const scene=new T.Scene(),view=new T.OrthographicCamera(-1,1,1,-1,0,1),mesh=new T.Mesh(triangle,finish);
  mesh.frustumCulled=false;scene.add(mesh);
  let target=null,glow=null,mean=null,pupil=null,frames=0,metered=0;
  const stood=new T.Vector3();
  function release(){
    target?.dispose();glow?.forEach(g=>g.dispose());mean?.forEach(g=>g.dispose());pupil?.forEach(g=>g.dispose());
    target=glow=mean=pupil=null;metered=0;
    uniforms.graded.value=uniforms.depth.value=uniforms.bloom.value=uniforms.around.value=uniforms.adapted.value=null;
  }
  // The relit frame is drawn here instead of onto the canvas.
  function open(w,h){
    if(target&&(target.width!==w||target.height!==h))release();
    if(!target){
      target=new T.WebGLRenderTarget(w,h,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false,generateMipmaps:false});
      const pair=()=>[0,1].map(()=>new T.WebGLRenderTarget(Math.max(2,Math.ceil(w/8)),Math.max(2,Math.ceil(h/8)),
        {type:T.HalfFloatType,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false,generateMipmaps:false}));
      glow=pair();mean=pair();
      pupil=[0,1].map(()=>new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:false,generateMipmaps:false}));
    }
    return target;
  }
  function draw(material,output){
    mesh.material=material;renderer.setRenderTarget(output);renderer.render(scene,view);
  }
  // A device that cannot hold its frame rate gives up every other redraw of a
  // lake mirror, then the finest ground grain. The grain fades at one octave a
  // second and the grade never changes, so neither step shows as a jump.
  const steps=small?[[4,false],[2,false]]:[[6,false],[4,true],[2,true]];
  const slowBelow=small?40:28;
  let step=0,firstDrawn=0,lastDrawn=0,timed=0,drawn=0,slow=0,quick=0,raised=false,settled=false;
  window.aerieHalfMirror=false;
  uniforms.grainOctaves={value:steps[0][0]};
  if(small)console.warn('Aerie detail: touch device, drawing 4 of 6 octaves of ground grain and a narrower glow.');
  function setStep(next,fps){
    step=next;
    const [octaves,half]=steps[step];
    window.aerieHalfMirror=half;
    console.warn('Aerie detail: '+Math.round(fps)+' frames a second in '+world.region+', now at step '+step+' of '+(steps.length-1)+
      ' ('+octaves+' octaves of ground grain'+(half?', lake mirrors redrawn on alternate frames':'')+').');
  }
  function pace(){
    const now=performance.now(),gap=(now-lastDrawn)/1000,shown=uniforms.grainOctaves,most=Math.min(gap,.1);
    lastDrawn=now;firstDrawn||=now;
    shown.value+=Math.max(-most,Math.min(most,steps[step][0]-shown.value));
    // Start-up, pauses, hidden tabs and single hitches say nothing about the device.
    if(now-firstDrawn<12000||gap>1||document.hidden){timed=drawn=0;return;}
    timed+=gap;drawn++;
    if(timed<3)return;
    const fps=drawn/timed;timed=drawn=0;
    slow=fps<slowBelow?slow+1:0;quick=fps>55?quick+1:0;
    // Nine seconds, long enough for game.js to have lowered the resolution first.
    if(slow>=3&&step<steps.length-1){slow=0;settled||=raised;setStep(step+1,fps);}
    // Half a minute of headroom earns one more try at the finer step.
    else if(quick>=10&&step>0&&!settled){quick=0;raised=true;setStep(step-1,fps);}
  }
  function render(shared,depth){
    pace();
    readHorizon();
    const [a,b]=glow,w=a.width,h=a.height,u=spread.uniforms;
    u.source.value=target.texture;u.threshold.value=night?.18:.62;u.stride.value.set(1/w,0);draw(spread,a);
    u.threshold.value=0;
    for(const reach of small?[1]:[1,2.3]){
      u.source.value=a.texture;u.stride.value.set(0,reach/h);draw(spread,b);
      u.source.value=b.texture;u.stride.value.set(reach*1.6/w,0);draw(spread,a);
    }
    uniforms.depth.value=depth;uniforms.lens.value.copy(shared.lens.value);
    survey.uniforms.source.value=target.texture;draw(survey,mean[0]);survey.uniforms.source.value=null;
    for(const reach of small?[1]:[1,1.8]){
      u.source.value=mean[0].texture;u.stride.value.set(reach/w,0);draw(spread,mean[1]);
      u.source.value=mean[1].texture;u.stride.value.set(0,reach/h);draw(spread,mean[0]);
    }
    u.source.value=null;
    // Adapt smoothly in flight. A new world, a restart or a long pause starts
    // already adapted, as a camera set up for that view would.
    const now=performance.now(),seconds=(now-metered)/1000;
    const cut=!metered||seconds>.5||stood.distanceToSquared(shared.origin.value)>3600;
    metered=now;stood.copy(shared.origin.value);
    meter.uniforms.source.value=mean[0].texture;meter.uniforms.previous.value=pupil[1].texture;
    meter.uniforms.rate.value=cut?1:1-Math.exp(-seconds/1.6);
    draw(meter,pupil[0]);
    meter.uniforms.source.value=meter.uniforms.previous.value=null;
    uniforms.adapted.value=pupil[0].texture;pupil.reverse();
    uniforms.graded.value=target.texture;uniforms.bloom.value=a.texture;uniforms.around.value=mean[0].texture;
    uniforms.centre.value.copy(shared.centre.value);
    uniforms.viewToWorld.value.copy(shared.viewToWorld.value);uniforms.origin.value.copy(shared.origin.value);
    uniforms.seed.value=(frames=(frames+1)%61)*1.37;
    draw(finish,null);
  }
  return {open,render,release,dispose(){release();triangle.dispose();finish.dispose();survey.dispose();meter.dispose();spread.dispose();horizon.dispose();}};
};
