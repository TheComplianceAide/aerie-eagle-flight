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
//  - opens broad shade by its neighbourhood, and the whole frame a little where
//    no land is bright, as a drone camera's shade lift and exposure do, and
//  - sets the exposure on a film curve with a soft shoulder and an open toe.
// Every world uses the same pass. Only the clarity of its air and its exposure differ.
window.makePhotoFinish=function makePhotoFinish(T,renderer,world){
  // Meteorological range in kilometres, height scale of the haze in metres,
  // exposure, contrast and colour strength.
  const looks={
    acadia:[46,420,1.10,.20,.94],alaska:[52,900,1.16,.24,.92],canyon:[70,1300,1.20,.22,.88],
    crater:[74,1100,1.05,.28,.95],dixville:[40,620,1.26,.24,.86],labrador:[44,560,1.04,.28,1.0],
    lofoten:[52,680,1.05,.26,.94],moosehead:[42,560,1.07,.27,.96],surry:[23,420,1.02,.32,1.0],
    swiss:[56,1000,1.03,.26,.90],winnipesaukee:[72,560,1.05,.26,.94],yellowstone:[56,700,1.01,.32,1.0],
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
  // Upload the neutral strip now, in case the sky can never be read.
  horizon.needsUpdate=true;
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
  // Geyser ground draws its own crust, so it takes only a light grain here.
  const grit=world.region==='yellowstone'?.30:.46;
  // Downtown street level on a six metre grid, to tell paving from roofs.
  let street=null;
  if(world.region==='surry'){
    const height=world.elevation||world.height,wide=129,deep=135,levels=new Float32Array(wide*deep);
    for(let j=0;j<deep;j++)for(let i=0;i<wide;i++)levels[j*wide+i]=height(1532+i*6,4148+j*6);
    street=new T.DataTexture(levels,wide,deep,T.RedFormat,T.FloatType);street.needsUpdate=true;
  }
  const uniforms={
    ...(street?{townStreet:{value:street}}:{}),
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
    ${street?`uniform highp sampler2D townStreet;
    float townHeight(vec2 p){
      vec2 q=clamp((p-vec2(1532.,4148.))/6.,vec2(0.),vec2(127.99,133.99)),f=fract(q);
      ivec2 i=ivec2(q);
      return mix(mix(texelFetch(townStreet,i,0).r,texelFetch(townStreet,i+ivec2(1,0),0).r,f.x),
        mix(texelFetch(townStreet,i+ivec2(0,1),0).r,texelFetch(townStreet,i+ivec2(1,1),0).r,f.x),f.y);
    }`:''}
    ${night?`// 1 where the surface a few pixels away lies well behind this one. Sky is left
    // out, so trees against the aurora stay clean silhouettes.
    float behind(ivec2 at,vec2 offset,float eye){
      float z=texelFetch(depth,clamp(at+ivec2(floor(offset+.5)),ivec2(0),textureSize(depth,0)-1),0).r;
      return z<.9999995?smoothstep(.012,.09,lens.x/(1.-z*(1.-lens.y))/eye-1.):0.;
    }
    `:''}float key(vec3 p){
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
      // 1 where the relight found ground, rock or a wall (marked in alpha).
      float own=${night?'0.':'clamp(2.-2.*texelFetch(graded,pixel,0).a,0.,1.)'};
      // A lens records broad light and shade at full strength and fine detail
      // gently. The relit frame has the opposite balance, the look of a tone
      // mapped picture. Restore it against the mean light of the same layer,
      // so a bright sky can never leak a halo over a dark ridge.
      float held=1.;
      float leafy=0.;${river?`
      // Takes this pixel's light to the light of its surroundings. A roll off
      // reckoned there dims a place as a whole and leaves its form alone.
      float calm=1.;`:''}
      if(!land||scenery){
        vec4 field=texture2D(around,at);
        vec2 layer=land?field.xy:field.zw;
        float value=pow(max(.0004,dot(light,vec3(.2126,.7152,.0722))),1./2.2);
        float mean=mix(value,layer.x/max(.0001,layer.y),smoothstep(.0,.12,layer.y));
        float broad=land?.40*pow((mean+.035)/.435,1.17):.62*pow(mean/.62,1.10);
        ${night?'':`// Shaded country is raised by its neighbourhood, so it keeps its own contrast.
        if(land)broad*=1.+.18*(1.-smoothstep(.10,.38,mean));`}
        leafy=land?smoothstep(.0,.05,light.g-light.r)*smoothstep(-.06,.03,light.g-light.b):0.;
        float fine=pow(value/max(.02,mean),land?${night?'mix(mix(.72-.16*leafy,.96,own),.94,step(.99,texelFetch(graded,pixel,0).a))':'mix(.72-.16*leafy,.96,own)'}:.74);
        light*=pow(clamp(broad*fine/value,.45,1.9),2.2);${river?`
        // The surroundings never differ from the pixel by more than .12 of the
        // display range, so no band can run along a skyline or the foot of a wall.
        if(land)calm=pow(max(.02,value-.12*tanh((value-mean)/.12))/value,2.2*mix(.72-.16*leafy,.96,own));`:''}
        ${night?'':`// A wide face in full sun is exposed for its own surface. Half of
        // the reading is broad, which keeps its texture without a rim at its edge.
        if(land)held=1.-.34*smoothstep(.45,.82,mix(.5*(mean+value),mean,own))${snowy?`
          // Snow and ice are meant to print white and keep most of theirs.
          *(1.-.7*smoothstep(.75,.98,light.b/max(.004,light.r)))`:''};`}
      }
      float mendPale=0.,mendRock=0.,mendFront=0.;
      if(scenery){
        vec3 point=origin+ray*eye;
        ${surface===null||night||world.region==='crater'?'':`// Suspended silt tints a lake. It does not glow through a reflection.
        float lake=1.-smoothstep(.25,1.1,abs(point.y-(${surface}))-eye*eye/(lens.x*16777216.)-${reach.toFixed(2)});
        light=mix(light,vec3(dot(light,vec3(.2126,.7152,.0722))),${world.region==='swiss'?'.03':world.region==='canyon'?'.06':'.30'}*lake);`}
        float quant=eye*eye/(lens.x*16777216.);
        float near=smoothstep(4.6,9.,eye)*(1.-smoothstep(230.,620.,path))*(1.-smoothstep(.10,.5,quant));
        ${surface===null?'':`near*=smoothstep(.22,1.1,abs(point.y-(${surface}))-quant-${reach.toFixed(2)});`}
        ${night?'near*=step(.99,texelFetch(graded,pixel,0).a);':''}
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
          float body=near*(1.-.72*smoothstep(.42,.80,lum));${world.region==='dixville'?`
          // Painted walls at the hotel are upright, pale and muted. Grain blotches them.
          float high=max(light.r,max(light.g,light.b)),low=min(light.r,min(light.g,light.b));
          body*=1.-.95*(1.-smoothstep(.06,.20,abs(face.y)))*smoothstep(.10,.20,lum)
            *(1.-smoothstep(.64,.78,(high-low)/max(.006,high)))*(1.-step(60.,point.z));`:''}
          ${world.region==='surry'?`// Downtown walls, paving and paint carry their own texture.
          body*=smoothstep(0.,40.,max(abs(point.x-1916.)-347.,abs(point.z-4550.)-360.));`:''}
          // Level ground this close carries photographed grain and stones of its own.
          body*=1.-.75*smoothstep(.72,.93,abs(face.y))*(1.-smoothstep(120.,260.,path));
          light*=exp2(clamp(body*${grit.toFixed(2)}*(tone-.31*rake)*(1.-.45*leafy)${night?'*(1.+1.1*(1.-smoothstep(0.,.35,leafy)))':''},-1.1,.75));
          // Dry and damp patches differ in hue as well as in brightness.
          light*=1.+body*tone*${(.7*grit).toFixed(2)}*vec3(.075,0.,-.10);
        }
        float ice=0.;
        ${world.region==='alaska'?`// Glacier ice scatters nearly all visible light. In shade it is a pale
        // blue-white, far brighter than the rock around it.
        float overTongue=step(abs(point.x-800.),2000.)*step(abs(point.z+2300.),2500.);
        ice=smoothstep(.66,.79,(light.b-light.r)/max(.004,light.b))*smoothstep(.10,.24,(light.b-light.g)/max(.004,light.b));
        ice*=smoothstep(.3,1.5,point.y-(${surface})-quant)*smoothstep(.006,.03,light.b)*(1.-overTongue);
        float shine=dot(light,vec3(.2126,.7152,.0722));
        light=mix(light,min(vec3(.72),pow(shine,.80)*2.1*vec3(.78,.98,1.20)),ice);
        // The tongue's ice draws its own blue. Only lit blue there skips the
        // guard below; near-black shade stays bounded.
        ice=max(ice,overTongue*smoothstep(.34,.52,(light.b-light.r)/max(.004,light.b))*smoothstep(.09,.13,light.b)
          *smoothstep(.3,1.5,point.y-(${surface})-quant));
        // The sky fill and the air both push shaded ice to violet blue. On the
        // glacier's own course it is printed pale grey blue at the end.
        float course=1.e9;
        vec2 mendBend[6]=vec2[6](vec2(1458.,-4165.),vec2(1503.,-3715.),vec2(962.,-3084.),vec2(354.,-2590.),vec2(602.,-1914.),vec2(60.,-960.));
        for(int i=0;i<5;i++){
          vec2 a=mendBend[i],e=mendBend[i+1]-a;
          course=min(course,length(point.xz-a-e*clamp(dot(point.xz-a,e)/dot(e,e),0.,1.)));
        }
        mendRock=(1.-smoothstep(1800.,3600.,eye))*smoothstep(.6,2.,point.y-(${surface})-quant);
        mendPale=(1.-smoothstep(480.,620.,course))*smoothstep(.6,2.,point.y-(${surface})-quant)*(1.-smoothstep(600.,700.,point.y));
        // The calving front and its blocks, which stand mostly in shade.
        mendFront=mendPale*step(abs(point.x-70.),300.)*step(abs(point.z+1100.),380.)*(1.-smoothstep(70.,110.,point.y));`:''}
        // Open shade is cool, not violet. Bound the skylight on dark ground.
        float bounded=${night?'0.':'1.-smoothstep(.22,.55,light.b)'};
        ${surface===null?'':`bounded*=smoothstep(.3,1.5,point.y-(${surface})-quant-${reach.toFixed(2)});`}
        float warmest=max(light.r,light.g);
        bounded*=1.-ice;
        light.b=mix(light.b,min(light.b,.86*warmest+.18*light.b),bounded);
        light.r=mix(light.r,max(light.r,.80*light.g),bounded);${world.region==='swiss'?`
        mendRock=smoothstep(150.,320.,eye)*smoothstep(.6,2.,point.y-(${surface})-quant);`:''}${world.region==='surry'?`
        // Downtown lies below the pool level, so the bound above skips it.
        // Paving, road and verges in shade take only a slight cool cast. Slope
        // and height above the street leave walls, roofs, trees and the bird.
        float inTown=1.-smoothstep(0.,40.,max(abs(point.x-1916.)-347.,abs(point.z-4550.)-360.));
        if(inTown>0.){
          vec3 slab=cross(px,py);
          float paved=inTown*smoothstep(.72,.90,abs(slab.y)*inversesqrt(max(1.e-20,dot(slab,slab))))
            *(1.-smoothstep(1.4,2.0,point.y-townHeight(point.xz)))*(1.-smoothstep(.22,.55,light.b));
          // Brick pavers lit by the same sky turn violet; keep them brick.
          float brickish=smoothstep(.02,.10,(light.r-light.g)/max(.004,light.r));
          light.b=mix(light.b,min(light.b,1.02*light.g),paved*brickish);
          float chroma=(light.b-min(light.r,light.g))/max(.004,light.b);
          paved*=(1.-brickish)*(1.-smoothstep(.84,.94,chroma))*smoothstep(1.04,1.16,light.b/max(.004,light.r))
            *(1.-smoothstep(0.,.08,(light.g-light.b)/max(.004,light.g)));
          float grey=dot(light.rgb,vec3(.2126,.7152,.0722));
          light.rgb=mix(light.rgb,grey*vec3(.97,1.,1.07),.88*paved);
        }`:''}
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
        // Bright sandstone is held down by where it lies, not pixel by pixel:
        // reckoned per pixel the curve ran flat, and lit walls lost their beds.
        light=mix(light,light*(1.-.38*smoothstep(.40,.80,light.r*calm)),stone);
        crop=0.;`:''}
        crop*=1.-ice;
        ${night||river||world.region==='dixville'||world.region==='crater'?'':`// Sunlit turf is not a crown. Sorting it by hue split one meadow into dark
        // green and untouched lemon, with a hard edge where red passed green.
        // Level ground takes one muted olive grade that varies smoothly.
        vec3 plane=cross(px,py);
        float daylight=dot(light,vec3(.2126,.7152,.0722));
        float turf=smoothstep(.45,.75,abs(plane.y)*inversesqrt(max(1.e-24,dot(plane,plane))))
          *smoothstep(.10,.22,daylight)*smoothstep(.30,.55,(light.g-light.b)/max(.006,light.g))
          *smoothstep(-.32,-.12,(light.g-light.r)/max(.006,light.g))*(1.-ice);
        ${surface===null?'':`turf*=smoothstep(.3,1.5,point.y-(${surface})-quant-${reach.toFixed(2)});`}
        light=mix(light,daylight*vec3(.81,.84,.53),.74*turf);
        ${world.region==='swiss'?`
        // Pasture, not paint: deep green where water stands, olive sward,
        // cured straw on the humps, bare soil, stock paths and flowers.
        float grazed=turf*(1.-smoothstep(260.,800.,path));
        // No stock reaches the ledges of the eastern wall: no cured straw there.
        grazed*=1.-smoothstep(885.,915.,point.x)*(1.-smoothstep(1180.,1230.,point.x))*smoothstep(480.,520.,point.z)
          *(1.-smoothstep(840.,880.,point.z))*smoothstep(55.,75.,point.y);
        if(grazed>.01){
        vec3 sodAt=vec3(point.x,.35*point.y,point.z);
        float tread=max(path*lens.z,quant);
        float fineSeen=1.-smoothstep(.12,.45,tread);
        float damp=grain3(sodAt/27.+5.).x*.62+grain3(sodAt/6.3+11.).x*.38;
        float hay=grain3(sodAt/10.+31.).x*.5+grain3(sodAt/2.9+7.).x*.35+mix(.5,grain3(sodAt/.8).x,fineSeen)*.15;
        vec4 mound=grain3(sodAt/1.7+53.);
        vec4 tussock=grain3(sodAt/.55+19.);
        vec2 toward=sun.xz/max(.001,length(sun.xz));
        // A rise toward the sun is the shaded side of a hummock.
        float relief=-.34*clamp(dot(mound.yw,toward),-1.,1.)-.22*clamp(dot(tussock.yw,toward),-1.,1.)*fineSeen;
        vec3 sod=mix(vec3(.95,.98,.40),vec3(1.34,1.06,.46),smoothstep(.49,.66,hay));
        sod=mix(sod,vec3(.55,.95,.34),smoothstep(.45,.62,damp));
        float soil=smoothstep(.64,.73,grain3(sodAt/3.1+23.).x*.7+grain3(sodAt/.9+3.).x*.3);
        // Stock keep to narrow winding lines across the slope.
        float walk=abs(grain3(vec3(point.x,0.,point.z)/17.+71.).x+.12*grain3(sodAt/3.+43.).x-.56);
        soil=max(soil,.85*(1.-smoothstep(.010,.030+tread*.03,walk)));
        sod=mix(sod,vec3(1.20,.88,.60),soil);
        float deep=.68+.44*(grain3(sodAt/4.3+61.).x-.5)+relief*(1.-soil);
        light=mix(light,dot(light,vec3(.2126,.7152,.0722))*clamp(deep,.45,1.25)*sod,.90*grazed);
        float drift=smoothstep(.56,.72,grain3(sodAt/5.+17.).x);
        float bloom=smoothstep(.77,.84,grain3(sodAt/.16+91.).x)*drift*(1.-soil)*(1.-smoothstep(.07,.2,tread));
        vec3 petal=grain3(sodAt/7.+97.).x>.5?vec3(2.5,1.9,.35):vec3(2.0,1.95,1.7);
        light=mix(light,dot(light,vec3(.2126,.7152,.0722))*petal*1.3,bloom*grazed);
        }`:''}
        ${world.region==='lofoten'?`
        // Coastal heath, not lawn: straw and olive grass, dark crowberry
        // mats and pale moss. Far off it settles to plain olive.
        float heather=turf*(1.-smoothstep(220.,600.,path));
        if(heather>.01){
        vec3 bog=vec3(point.x,.35*point.y,point.z);
        float tread=max(path*lens.z,quant);
        float hay=grain3(bog/13.).x*.62+grain3(bog/3.7+7.).x*.38;
        float mat_=grain3(bog/6.1+31.).x*.55+grain3(bog/1.9+17.).x*.25+mix(.5,grain3(bog/.55).x,1.-smoothstep(.12,.4,tread))*.2;
        float cushion=grain3(bog/1.3+53.).x;
        vec3 sod=mix(vec3(.94,.89,.54),vec3(1.45,1.17,.68),smoothstep(.38,.64,hay));
        sod=mix(sod,vec3(1.02,1.10,.50),(1.-smoothstep(.2,.7,tread))*smoothstep(.62,.74,cushion));
        sod=mix(sod,vec3(.66,.63,.46),smoothstep(.46,.64,mat_));
        // Level moor only: the steep sward carries its own tussocks, and these
        // patches laid over it read as camouflage.
        float level_=abs(plane.y)*inversesqrt(max(1.e-24,dot(plane,plane)));
        light=mix(light,dot(light,vec3(.2126,.7152,.0722))*sod,.86*heather*mix(.18,1.,smoothstep(.80,.95,level_)));
        }`:''}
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
        // Alpha below one is the water's own mark: crests are sea too.
        float sea=max(1.-smoothstep(.25,1.1,abs(point.y-(${surface}))-quant),1.-step(.99,texelFetch(graded,pixel,0).a));
        float moonlit=dot(light,vec3(.2126,.7152,.0722));
        vec3 water=mix(light,moonlit*vec3(.91,1.,1.13),.55)*.38;
        // Land keeps its own range: a toe closes the gaps between the trees,
        // crowns and lichen stand apart, and pale granite rolls off.
        // Lamps and lit windows keep the weight they had.
        float gain=mix(.72*moonlit/(moonlit+.006)/(1.+4.5*moonlit),.30,smoothstep(.18,.45,moonlit));
        vec3 moonCast=mix(vec3(.74,.98,1.30),vec3(.99,1.,1.04),smoothstep(.003,.06,moonlit));
        // Pale rock keeps less hue than leaves, or the survey photograph's
        // blotches show as paint.
        vec3 shore=mix(light,moonlit*moonCast,mix(.72,.45,smoothstep(0.,.35,leafy)))*gain;
        // The aurora spills green onto what faces the sky.
        vec3 lay=cross(px,py);
        float skyward=smoothstep(.45,.95,abs(lay.y)*inversesqrt(max(1.e-24,dot(lay,lay))));
        shore*=mix(vec3(1.),vec3(.94,1.05,1.08),skyward*(1.-leafy));
        // Farther ground just above a point, or just toward the moon, marks the
        // outer edge of a crown or ledge. That edge catches the sky.
        vec3 moonward=transpose(viewToWorld)*sun;
        vec2 flank=moonward.xy/max(.25,length(moonward.xy));
        float unit=float(textureSize(depth,0).y)/900.;
        float crest=min(behind(pixel,vec2(0.,3.)*unit,eye),behind(pixel,vec2(0.,8.)*unit,eye));
        float side=min(behind(pixel,flank*3.*unit,eye),behind(pixel,flank*7.*unit,eye));
        // Only foliage takes it: on rock the same test draws a line round each ledge.
        float outline=max(crest,.7*side)*(1.-smoothstep(500.,1600.,path))*smoothstep(.08,.5,leafy);
        shore=shore*(1.+1.1*outline)+outline*vec3(.0009,.0028,.0025);
        light=mix(shore,water,sea);`:''}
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
        ${world.region==='crater'?`// The dome photograph is brighter than the squall drawn over it. Take
        // the air from the sky which is seen: slate to the east, pale westward.
        airlight=mix(airlight*vec3(.84,.88,.95),vec3(.066,.094,.150),smoothstep(-.30,.70,dot(look.xz,vec2(.948683,.316228))));`:''}
        light=light*through+airlight*(1.-through);
      }
      ${night?`// The bird's upper and moonward margins catch the aurora and the low moon,
      // which parts its dark wings from the forest below.
      if(land&&!scenery){
        vec3 moonward=transpose(viewToWorld)*sun;
        vec2 flank=moonward.xy/max(.25,length(moonward.xy));
        float unit=float(textureSize(depth,0).y)/900.;
        float crest=min(behind(pixel,vec2(0.,4.5)*unit,eye),behind(pixel,vec2(0.,10.)*unit,eye));
        float side=min(behind(pixel,flank*4.5*unit,eye),behind(pixel,flank*9.*unit,eye));
        float outline=max(crest,.7*side);
        light=light*(1.+.9*outline)+outline*vec3(.0024,.0035,.0037);
      }
      `:''}// Highlights spread through the glass before they reach the film.
      light+=texture2D(bloom,at).rgb*${night?'.18':'.20'};
      vec2 off=(at-.5)*vec2(1.06,1.);
      float iris=1.-texelFetch(adapted,ivec2(0),0).r;
      // The eagle flies in the open. It takes little of the extra light for shade.
      if(land&&!scenery)iris=min(iris,.65+.35*iris);
      // Drone lenses are corrected to within about a quarter of a stop.
      light*=${exposure.toFixed(3)}*held*iris*(1.-.26*dot(off,off));
      float y=dot(light,vec3(.2126,.7152,.0722));
      // Chlorophyll photographs duller than a display green.
      float leaf=clamp((light.g-max(light.r,light.b))/max(.02,light.g),0.,1.);
      light=mix(light,vec3(y)*vec3(.95,1.03,.84),.50*leaf);
      // Lifted shade keeps its colour; without this it prints as grey mud.
      light=max(vec3(0.),mix(vec3(y),light,${colour.toFixed(3)}+.10*(1.-smoothstep(0.,.09,y))));
      // A trace of veiling glare in the glass, so nothing prints as a hole.
      vec3 film=pow(light+.0005,vec3(1./2.2));
      // A gentle S through the middle tones. Its toe is left out: it buried shaded
      // hillsides. Above white it runs straight, so brighter never prints darker.
      vec3 inside=min(film,vec3(1.)),rest=1.-inside;
      film=inside+(inside*inside*(3.-2.*inside)-inside)*smoothstep(0.,.32,inside)*${contrast.toFixed(3)}
        +.04*inside*rest*rest*rest*rest+(film-inside)*${(1-contrast).toFixed(3)};
      // A long shoulder leaves sunlit stone and snow some texture.
      vec3 over=max(vec3(0.),film-.76);
      film-=over*over/(over+.36);
      film=max(vec3(0.),film-.030*smoothstep(0.,.25,film))/(1.-.030);
      float dust=key(vec3(gl_FragCoord.xy,seed))+key(vec3(gl_FragCoord.yx+31.7,seed+3.))-1.;
      film+=dust*(.0030+.010*(1.-smoothstep(.05,.75,dot(film,vec3(.33)))));
      ${world.region==='swiss'?`if(mendRock>0.){
        // Limestone and old snow in open shade are neutral grey with a slight
        // cool cast, never cornflower. Water lies below this test.
        float tone=dot(film,vec3(.30,.57,.13));
        float over=mendRock*smoothstep(1.15,1.28,film.b/max(.02,film.r))*smoothstep(.95,1.03,film.g/max(.02,film.r))
                   *smoothstep(.27,.38,tone);
        film=mix(film,tone*vec3(.962,.999,1.07),.92*over);
      }`:''}
      ${world.region==='alaska'?`if(mendRock>0.){
        // Wet rock in open shade is slate grey, never cobalt. Violet flowers have
        // less green than red and are left alone.
        float slate=mendRock*(1.-mendPale)*smoothstep(1.16,1.36,film.b/max(.02,film.r))*smoothstep(.98,1.08,film.g/max(.02,film.r));
        film=mix(film,dot(film,vec3(.30,.57,.13))*vec3(.955,1.,1.075),slate*.75);
        // Spruce and hemlock in open shade are dark green, not black, and the
        // boughs toward the sky are lighter than the ones under them.
        float deep=dot(film,vec3(.30,.57,.13));
        float fir=mendRock*(1.-mendPale)*(1.-smoothstep(.24,.42,deep))
                  *smoothstep(.04,.13,(film.g-film.r)/max(.03,film.g))*(1.-smoothstep(1.03,1.13,film.b/max(.02,film.g)));
        film=mix(film,film*mix(vec3(1.06,1.15,1.00),vec3(1.19,1.29,1.02),smoothstep(.13,.27,deep)),fir);
      }
      if(mendPale>0.){
        // Deep slots keep their blue, and dark rubble stays dark.
        float tone=dot(film,vec3(.30,.57,.13)),cast_=film.b/max(.02,film.r);
        float pale=mendPale*smoothstep(1.04,1.22,cast_)*(1.-smoothstep(1.95,2.6,cast_))*smoothstep(.17,.32,tone);
        film=mix(film,vec3(.920,1.,1.105)*min(.84,mix(tone*1.16+.12,tone*1.45+.24,mendFront)),pale*.9);
      }`:''}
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
  // One number for the frame. The eye stops down, by a third of a stop at most,
  // when much of the land stands in full sun, and opens by a fifth where all of
  // it is dim. It moves over a second or two, so a turning view cannot pump.
  const meter=new T.ShaderMaterial({...flat,uniforms:{source:{value:null},previous:{value:null},rate:{value:1}},fragmentShader:`
    uniform sampler2D source;uniform highp sampler2D previous;uniform float rate;
    void main(){
      float sunlit=0.,lit=0.,ground=0.;
      for(int j=0;j<9;j++)for(int i=0;i<16;i++){
        vec2 cell=texture2D(source,(vec2(i,j)+.5)/vec2(16.,9.)).xy;
        sunlit+=cell.y*smoothstep(.42,.74,cell.x/max(.0001,cell.y));
        lit+=cell.x;
        ground+=cell.y;
      }
      // A view that is nearly all sky keeps its exposure.
      float stop=${night?'0.':snowy?'.10':'.20'}*smoothstep(.10,.55,sunlit/max(14.4,ground));
      // Only a view that is mostly land, such as under a canopy or in a shaded street.
      float open=${night?'0.':'.15'}*(1.-smoothstep(.18,.34,lit/max(.0001,ground)))*smoothstep(.35,.70,ground/144.);
      gl_FragColor=vec4(mix(texture2D(previous,vec2(.5)).r,stop-open,rate),0.,0.,1.);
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
  // A device that cannot hold its frame rate gives up, a step at a time: every other redraw
  // of a lake mirror, the finest ground grain, more and more redraws of the river
  // reflections, and last its own resolution (game.js). The grain fades at one octave a
  // second and the grade never changes. A step down takes nine slow seconds, a step back
  // half a minute of fast ones, and a rate between the two changes nothing.
  const steps=small?[[4,false],[2,false]]:[[6,false],[4,true],[2,true]];
  const slowBelow=small?40:28;
  // One step past the table keeps its detail and lets the resolution fall too.
  const lowest=steps.length,detail=()=>Math.min(step,steps.length-1);
  let step=0,firstDrawn=0,lastDrawn=0,timed=0,drawn=0,slow=0,quick=0,raised=false,settled=false;
  window.aerieHalfMirror=false;window.aerieRiverEvery=1;window.aerieLowScale=false;
  // meadow-cover.js, ground-light.js and the cliff shader follow the same steps.
  const rock=window.aerieRockBias||={value:1},litter=window.aerieCoverBias||={value:1};
  window.aerieGrassShare=1;rock.value=litter.value=1;
  uniforms.grainOctaves={value:steps[0][0]};
  if(small)console.warn('Aerie detail: touch device, drawing 4 of 6 octaves of ground grain and a narrower glow.');
  function setStep(next,fps){
    step=next;
    const [octaves,half]=steps[detail()],river=[1,2,4][Math.min(step,2)];
    window.aerieHalfMirror=half;
    window.aerieRiverEvery=river;
    window.aerieLowScale=step===lowest;
    window.aerieGrassShare=[1,.7,.5][detail()];
    console.warn('Aerie detail: '+Math.round(fps)+' frames a second in '+world.region+', now at step '+step+' of '+lowest+
      ' ('+octaves+' octaves of ground grain'+(half?', lake mirrors redrawn on alternate frames':'')+(river>1?', river reflections redrawn '+river+' times less often':'')+
      (step?', thinner grass, cliff and ground detail nearer':'')+(step===lowest?', resolution may fall to 0.85 of the screen':'')+').');
  }
  function pace(){
    const now=performance.now(),gap=(now-lastDrawn)/1000,shown=uniforms.grainOctaves,most=Math.min(gap,.1);
    lastDrawn=now;firstDrawn||=now;
    shown.value+=Math.max(-most,Math.min(most,steps[detail()][0]-shown.value));
    rock.value+=Math.max(-most,Math.min(most,[1,1.4,2][detail()]-rock.value));
    litter.value+=Math.max(-most,Math.min(most,[1,2,4][detail()]-litter.value));
    // Start-up, pauses, hidden tabs and single hitches say nothing about the device.
    if(now-firstDrawn<12000||gap>1||document.hidden){timed=drawn=0;return;}
    timed+=gap;drawn++;
    if(timed<3)return;
    const fps=drawn/timed;timed=drawn=0;
    slow=fps<slowBelow?slow+1:0;quick=fps>55?quick+1:0;
    // Nine seconds, long enough for game.js to have lowered the resolution first.
    if(slow>=3&&step<lowest){slow=0;settled||=raised;setStep(step+1,fps);}
    // Half a minute of headroom earns one more try at the finer step.
    else if(quick>=10&&step>0&&!settled){quick=0;raised=true;setStep(step-1,fps);}
  }
  function render(shared,depth){
    pace();
    readHorizon();
    const [a,b]=glow,w=a.width,h=a.height,u=spread.uniforms;
    u.source.value=target.texture;u.threshold.value=night?.55:.62;u.stride.value.set(1/w,0);draw(spread,a);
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
  return {open,render,release,dispose(){release();triangle.dispose();finish.dispose();survey.dispose();meter.dispose();spread.dispose();horizon.dispose();street?.dispose();}};
};
