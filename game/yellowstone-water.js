(() => {
  'use strict';
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const lerp=(a,b,t)=>a+(b-a)*t;
  const smooth=(lo,hi,v)=>{const x=clamp((v-lo)/(hi-lo),0,1);return x*x*(3-2*x);};
  const poolDefinitions=[
    ['prismatic',56,39,1,.12], ['excelsior',40,23,2,-.42],
    ['morning',7.3,6.8,3,.2],['sapphire',13.5,7,4,-.16],
    ['black-sand',10,7,3,.12],['fountain',8,5,5,0]
  ];
  window.makeYellowstoneWater = function makeYellowstoneWater(T,scene,meta,ground,sun,fog,panorama,soil) {
    const reach=[];
    const points=meta.river.filter(([x,z])=>x>=-5950&&x<=5950&&z>=-11990&&z<=5950);
    function median(samples) {
      const finite=samples.filter(Number.isFinite).sort((a,b)=>a-b);
      return finite[Math.floor(finite.length*.5)];
    }
    for(let i=0,distance=0;i<points.length;i++){
      const [x,z,measuredLeft,measuredRight,measuredY]=points[i];
      const a=points[Math.max(0,i-2)], b=points[Math.min(i+2,points.length-1)];
      const len=Math.hypot(b[0]-a[0],b[1]-a[1])||1;
      const dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
      const measured=ground(x,z);
      const bed=median([-3,0,3].map(d=>ground(x+d*dz,z-d*dx)));
      const y=measuredY ?? Math.min(measured+.22,bed+.40);
      const half=clamp(12.8-3.6*Math.sin(z*.00071)+2.45*Math.sin(z*.0047+x*.0061),7,20);
      function bank(sign){
        for (let d=4;d<=half+5;d+=1.6) {
          if(ground(x+sign*d*dz,z-sign*d*dx)>y+.41)return Math.max(4,d-.5);
        }
        return half;
      }
      if(i)distance+=Math.hypot(x-points[i-1][0],z-points[i-1][1]);
      reach.push({x,z,dx,dz,y,left:measuredLeft??bank(-1),right:measuredRight??bank(1),distance});
    }
    for(let i=0;i<reach.length;i++){
      const row=reach.slice(Math.max(0,i-1),i+2);
      reach[i].visualY=median(row.map(q=>q.y))+.115;
      reach[i].left=Math.max(4, median(row.map(q=>q.left)));
      reach[i].right=Math.max(4, median(row.map(q=>q.right)));
    }
    const bins=new Map(),bedBins=new Map(),GRID=64,key=(a,b)=>a+':'+b;
    function addSegment(index,a,b,margin,grid){
      for(let gx=Math.floor((Math.min(a.x,b.x)-margin)/GRID);gx<=Math.floor((Math.max(a.x,b.x)+margin)/GRID);gx++){
        for(let gz=Math.floor((Math.min(a.z,b.z)-margin)/GRID);gz<=Math.floor((Math.max(a.z,b.z)+margin)/GRID);gz++){
          const k=key(gx,gz);
          if(!grid.has(k))grid.set(k,[]);
          grid.get(k).push(index);
        }
      }
    }
    for(let i=0;i<reach.length-1;i++){
      const a=reach[i],b=reach[i+1];
      if(Math.hypot(a.x-b.x,a.z-b.z)>55)continue;
      addSegment(i,a,b,180,bins);
      addSegment(i,a,b,Math.max(a.left,a.right,b.left,b.right)*1.12,bedBins);
    }
    function nearest(x,z,grid=bins) {
      let best,bestD=Infinity;
      for(const i of grid.get(key(Math.floor(x/GRID),Math.floor(z/GRID)))||[]){
        const a=reach[i],b=reach[i+1],dx=b.x-a.x,dz=b.z-a.z,len=dx*dx+dz*dz;
        if(len<.01)continue;
        const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/len,0,1);
        const px=a.x+t*dx,pz=a.z+t*dz,offX=x-px,offZ=z-pz,q=offX*offX+offZ*offZ;
        if(q>=bestD)continue;
        const side=offX*a.dz-offZ*a.dx, width=side>0?lerp(a.right,b.right,t):lerp(a.left,b.left,t);
        bestD=q;best={x:px,z:pz,y:lerp(a.visualY,b.visualY,t),width,distance:Math.sqrt(q),along:lerp(a.distance,b.distance,t),index:i};
      }
      return best;
    }
    const bankMasks=window.aerieWaterOpacity?.bind(T,['river_bank']);
    const mirror=!window.matchMedia('(pointer: coarse)').matches&&window.attachLocalWaterReflection;
    const clock={value:0};
    const uniforms={t:clock,time:clock,sun:{value:sun},haze:{value:fog},panorama:{value:panorama},...bankMasks?.uniforms};
    if(soil)uniforms.streamBed={value:soil};
    const material=new T.ShaderMaterial({
      uniforms,side:T.DoubleSide,transparent:true,depthWrite:false,
      vertexShader:`
        attribute vec4 hydraulic;varying vec4 vWater;
        varying vec3 wp;
        void main(){
          vWater=hydraulic;
          wp=(modelMatrix*vec4(position,1.)).xyz;
          gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
        }`,
      fragmentShader:`
        ${bankMasks?.shader||''}
        ${window.aerieRiverShoals}
        ${mirror?'uniform sampler2D sceneReflection;uniform mat4 reflectProjection;uniform float reflectionWeight;uniform vec3 reflectCentre;':''}
        ${soil?'uniform sampler2D streamBed;':''}
        uniform float time;uniform sampler2D panorama;uniform vec3 sun,haze;varying vec4 vWater;varying vec3 wp;
        float hash(vec2 x){return fract(sin(dot(x,vec2(127.1,311.7)))*43758.5453);}
        float noise(vec2 x){
          vec2 i=floor(x), f=fract(x);f=f*f*(3.-2.*f);
          return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
        }
        void main(){
          float kind=vWater.w;
          vec3 view=normalize(cameraPosition-wp);
          float d=distance(cameraPosition,wp);
          float edge=clamp(vWater.z,0.,1.);
          vec2 coord=vWater.xy,foot=abs(dFdx(coord))+abs(dFdy(coord));
          float peak=1.-smoothstep(.13,.67,max(foot.x,foot.y));
          float stream=1.-step(.5,kind);
          vec2 p=wp.xz, q=vec2(0.);
          float shallow=smoothstep(.45,.97,edge);
          if(stream>.5){
            vec2 turbulence=p*.037-vec2(.021,.065)*time;
            vec2 eddy=vec2(noise(turbulence),noise(turbulence+vec2(8.1,3.7)))-.5;
            q=vec2(coord.x-1.04*time,coord.y)+eddy*(1.8+2.5*shallow);
          }else q=p*.82-vec2(.09,.16)*time;
          float wave1=sin(dot(q,vec2(1.70,-2.61))+.43*time+.9*noise(q*.26));
          float wave2=sin(dot(q,vec2(5.85,4.73))+.67*time+1.4*noise(q*.16+vec2(5.1,6.4)));
          float wave3=sin(dot(q,vec2(15.21,-6.32))-.82*time+1.7*noise(p*.69));
          float bend=noise(q*.51);
          vec2 curl=vec2(wave1*.04+wave2*.026, wave1*.02-wave2*.034)
                   +peak*vec2(wave3*.029,-wave3*.024);
          if(stream>.5){
            vec2 fast=vec2(q.x*.64,q.y*1.95);
            vec2 crossFlow=vec2(q.x*1.72-.29*q.y, q.y*.86+.18*q.x);
            vec2 breaks=vec2(noise(fast),noise(crossFlow+vec2(15.7,3.8)))-.5;
            vec2 small=vec2(noise(fast*3.3+13.2),noise(crossFlow*3.8-8.71))-.5;
            curl=.071*breaks+.045*small*peak+.007*vec2(wave1,wave2);
          }
          ${bankMasks?`
          float bankFilm=0.;
          if(stream>.5&&edge>.66&&edge<.995&&peak>.03){
            // Hydraulic station is the actual Firehole polyline, not an XY
            // ocean wave. Pools have stream=0 and retain the original optics.
            float parcel=floor(coord.x/18.);
            float seed=waHash(vec2(parcel,sign(coord.y)));
            float age=fract(time/(4.8+1.7*seed)+seed);
            vec2 film=waCell(vec2(fract(coord.x/18.)-.24*age,(edge-.64)/.36),${bankMasks.choices.river_bank},seed);
            bankFilm=film.x*smoothstep(.05,.20,age)*(1.-smoothstep(.62,1.,age))*peak;
            curl+=vec2(.018,-.025)*bankFilm;
          }
          `:''}
          vec4 riffle=vec4(0.);
          vec3 fold=vec3(.0,.0,.5);
          // How ruffled this stretch is. Patches of every size drift down with
          // the current between smooth slicks, so no one ripple repeats.
          float ruffle=1.;
          if(stream>.5){
            vec2 parcel=coord-vec2(1.04*time,0.);
            vec2 carried=coord-vec2(.55*time,0.);
            ruffle=smoothstep(.30,.72,noise(carried*vec2(.028,.075)+3.)*.50
              +noise(carried*vec2(.11,.23)+9.)*.32+noise(parcel*vec2(.36,.55)+1.)*.18);
            // Bend the straight wave trains out of line.
            vec2 bendBy=vec2(noise(parcel*.27),noise(parcel*.27+vec2(7.7,3.1)))*2.6
              +vec2(noise(parcel*.83+2.),noise(parcel*.83+19.))*.8-1.7;
            fold=riverFolds(coord+bendBy,parcel+bendBy,parcel+bendBy,0.,time,noise(coord*.31),noise(coord.yx*.52));
            fold.xy*=.12+1.45*ruffle;fold.z=.5+(fold.z-.5)*(.10+1.15*ruffle);
            // Convert station and cross-channel slope to the river's
            // actual bearing. The orientation follows the bend on screen.
            vec2 sx=dFdx(coord),sy=dFdy(coord);
            vec2 px=dFdx(p),py=dFdy(p);
            vec2 forward=px*sy.y-py*sx.y;
            forward*=sign(sx.x*sy.y-sy.x*sx.y)*inversesqrt(max(1.e-14,dot(forward,forward)));
            curl-=(forward*fold.x+vec2(forward.y,-forward.x)*fold.y)*(.083+.068*shallow);
          }
          if(stream>.5){
            // Work in metres along the channel. Static bed, moving crests.
            riffle=shoalRun(coord,vec2(1.,0.),time,max(foot.x,foot.y),1.24,bend,
              (.46+.46*shallow)*(1.-smoothstep(.86,1.,edge)));
            curl+=riffle.xy;
          }
          // Most of the Firehole slides smooth and dark between its riffles.
          float glide=0.;
          if(stream>.5){
            glide=1.-smoothstep(.46,.62,noise(coord*vec2(.031,.085)+17.)*.68+noise(coord*vec2(.093,.21))*.32);
            curl*=1.-.80*glide;
            curl*=.45+.85*ruffle;
          }
          vec3 surface=normalize(vec3(curl.x*(.45+.55*stream),1.,curl.y*(.45+.55*stream)));
          vec3 bounce=reflect(-view,surface);
          float fresnel=.024+.976*pow(1.-max(0.,dot(view,surface)),5.);
          float blue=smoothstep(-.05,.82,bounce.y);
          vec2 skyUV=vec2(fract(.5+atan(bounce.z,bounce.x)*.15915494+.565),clamp(.474+asin(bounce.y)*.31830989,.012,.995));
          vec3 sky=mix(vec3(.34,.37,.31),texture2D(panorama,skyUV).rgb,.28+.72*blue);
          sky=mix(sky,vec3(.12,.19,.12),stream*.63*(1.-smoothstep(.035,.42,bounce.y)));
          ${mirror?`
          if(stream>.5&&reflectionWeight>.001&&d<300.){
            vec4 reflected=reflectProjection*vec4(wp,1.);
            vec2 st=reflected.xy/max(.001,reflected.w)+curl*.033;
            vec2 edgeRange=min(st,1.-st);
            float frame=smoothstep(.005,.06,min(edgeRange.x,edgeRange.y));
            float local=(1.-smoothstep(65.,265.,d))*(1.-smoothstep(.35,1.15,abs(wp.y-reflectCentre.y)));
            if(reflected.w>0.&&frame*local>.002)sky=mix(sky,texture2D(sceneReflection,st).rgb,reflectionWeight*local*frame*.83);
          }`:''}
          float visibility=1. /* direct terrain visibility */;
          float optic=pow(max(0.,dot(bounce,sun)),92.);
          float broad=pow(max(0.,dot(bounce,sun)),13.);
          vec3 glare=visibility*vec3(1.,.79,.49)*(optic*.42+broad*.036)*(1.-stream*.31);
          vec3 base=mix(vec3(.021,.075,.078),vec3(.184,.164,.095),shallow);
          if(kind>.5&&kind<1.5){
            // Larger bacterial shelves remain fixed while the ripples refract
            // them. Break up the concentric bands at both outflow scales.
            vec2 bed=p+curl*.68;
            float lobes=.18*(noise(bed*.091)-.5)+.082*(noise(bed*.34)-.5);
            float lip=edge+lobes*smoothstep(.2,.74,edge);
            // Angle-dependent optical path above a shallower shelf. The
            // irregular rim is traced by the survey mesh, including its lobes.
            float column=(1.-clamp(lip,0.,1.))/sqrt(.44+.56*view.y*view.y);
            vec3 transmittance=exp(-column*vec3(14.,6.1,3.4));
            // Light penetrates deepest at the vent. A scalloped shelf
            // of silica and warm microbial mats is visible through the
            // shorter path at the margins. Keep the deposits still as
            // the small refracted image of the bed moves over them.
            float shelfGrain=noise(bed*.19+2.4*lobes);
            float mineral=noise(bed*.54+shelfGrain*2.);
            float finger=clamp(lip+.12*(shelfGrain-.5)+.066*(mineral-.5),.0,1.);
            vec3 vent=mix(vec3(.001,.013,.115),vec3(.0,.152,.487),smoothstep(.04,.69,finger));
            vec3 shelf=mix(vec3(.016,.41,.40),vec3(.74,.39,.018),smoothstep(.77,.94,finger));
            shelf*=.69+.51*mineral+.26*shelfGrain;
            base=mix(vent,shelf,transmittance);
            base+=vec3(.0,.22,.075)*smoothstep(.42,.78,finger)*(1.-smoothstep(.76,.94,finger));
            base=mix(base,vec3(.78,.156,.004)*(.48+.74*shelfGrain),smoothstep(.88,1.,finger));
          }else if(kind>1.5&&kind<4.5){
            // Depth takes the red and then the green, so the vent is darkest.
            // Pale silica ledges turn the water yellow green at the rim.
            float ledge=edge+.20*(noise(p*.55)-.5)+.10*(noise(p*1.9)-.5);
            base=mix(vec3(.003,.045,.135),vec3(.016,.27,.31),smoothstep(.16,.74,ledge));
            base=mix(base,vec3(.19,.31,.15),smoothstep(.73,.97,ledge));
            if(kind>3.5)base=mix(base,vec3(.010,.20,.47),.42*(1.-shallow));
          }else if(kind>4.5){
            base=mix(vec3(.240,.166,.111),vec3(.486,.390,.285),shallow);
          }
          // Refraction plus two sediment scales in the shallows. Specular
          // ripples fall away smoothly below a screen pixel.
          vec2 displaced=p+curl*.92;
          ${soil?'vec2 bedDx=dFdx(p),bedDy=dFdy(p);':''}
          float gravel=noise(displaced*4.35)*.57+noise(displaced*1.22)*.43;
          float caustic=pow(1.-abs(sin((noise(displaced*2.1+vec2(time*.12,-time*.09))+.51*wave1)*7.)),6.);
          base=base*(.88+.27*bend)+shallow*peak*(.24*(gravel-.51)+caustic*.019)*vec3(.76,.62,.43);
          float lace=smoothstep(.63,.86,noise(vec2(q.x*1.6,q.y*2.9)))*smoothstep(.71,.96,edge)*(1.-smoothstep(.985,1.,edge));
          vec3 surfaceRGB=mix(base,sky,fresnel*(.83-.20*stream-.18*shallow))+glare;
          if(stream>.5){
            float bar=edge+.28*(noise(p*.157)-.5)+.12*(noise(p*.55)-.5);
            vec3 gravelBed=mix(vec3(.065,.055,.031),vec3(.46,.33,.17),gravel);
            // The Firehole cuts around the gravel fans. Anchor the
            // standing crests to the bed and carry short waves through
            // them with the stream. Leave the geothermal pools alone.
            float shelf=noise(coord*vec2(.17,.31));
            float knee=smoothstep(.42,.84,.47*shelf+.32*bend+.21*edge);
            float ripple=noise(q*vec2(1.77,.94)+.63*shelf);
            float resolving=1.-smoothstep(.10,.43,max(foot.x,foot.y));
            float waveFace=clamp(.50+1.51*dot(view.xz,surface.xz)+.74*(ripple-.5)*resolving*(1.-.9*glide),0.,1.);
            // Deeper tongues part around the standing riffle. Keep
            // the gravel bars stationary and the foam moving.
            vec2 riverbed=coord*vec2(.081,.18);
            float branch=noise(riverbed+vec2(1.36*shelf,.72*bend));
            float trough=smoothstep(.21,.72,branch+.29*(shelf-.5));
            float path=(.21+1.63*trough)*(1.-.92*edge*edge);
            float clarity=exp(-2.36*path/max(.66,view.y));
            float floorLight=.35+.58*gravel+.37*caustic*resolving;
            vec3 stones=gravelBed*vec3(1.06,.89,.61)*floorLight;
            vec3 pool=mix(vec3(.003,.044,.040),stones,clarity);
            pool*=.59+.64*waveFace+.18*visibility;
            float turn=clamp(.41+2.67*dot(surface.xz,view.xz)+.45*(ripple-.5)*(1.-.9*glide),0.,1.);
            vec3 reflected=mix(pool,sky,.016+.097*turn+.58*fresnel);
            float seams=noise(mat2(1.47,.92,-.86,1.88)*q+vec2(ripple*.87,branch*1.23));
            float spray=smoothstep(.47,.86,.41*shelf+.35*knee+.24*(1.-trough));
            float foam=smoothstep(.54,.79,.59*seams+.41*ripple)*(.19+.81*spray)*(1.-glide);
            float crest=noise(q*vec2(4.6,3.7)+vec2(wave1,wave2)*.33);
            float fine=1.-smoothstep(.046,.19,max(foot.x,foot.y));
            vec3 broken=vec3(.35,.39,.36)*foam*resolving*(.61+fine*(crest-.33));
            vec3 moving=reflected+glare+broken+.052*turn*resolving*smoothstep(.46,.86,seams);
            surfaceRGB=mix(surfaceRGB,moving,.78*(1.-smoothstep(150.,430.,d)));
            // Resolve shallow current sliding over fixed shelves in river
            // coordinates. Keep the narrow patches of broken water rooted
            // to the shallows while their bubbles travel downstream.
            vec2 tongues=vec2(.39*branch+.63*shelf,.43*bend-.32*trough);
            vec2 twist=q+vec2(.92*seams,.61*ripple)+tongues;
            float folds=noise(mat2(.84,.54,-.54,.84)*twist*vec2(2.46,1.29));
            float thread=noise(mat2(.94,-.34,.34,.94)*twist*vec2(.76,3.83));
            float rippleSlope=(.29*(ripple-.5)+(.55*(folds-.5)+.26*(seams-.5))*resolving)*(1.-.9*glide);
            float share=.023+.85*pow(1.-clamp(view.y+rippleSlope,.02,1.),5.);
            vec3 transmitted=mix(vec3(.007,.051,.043),stones,clarity);
            vec3 skyPatch=sky*vec3(.60,.75,.82)*(.51+.49*visibility);
            vec3 run=mix(transmitted,skyPatch,share+.047);
            run*=clamp(.84+.64*(thread-.5)-1.47*rippleSlope,.36,1.59);
            float lip=smoothstep(.44,.87,.61*knee+.45*(1.-trough)+.16*branch);
            float sheet=smoothstep(.46,.82,.45*thread+.27*seams+.28*folds);
            vec3 froth=vec3(.58,.61,.55)*(.71+.48*crest*fine);
            run=mix(run,froth,lip*sheet*(.12+.55*spray));
            surfaceRGB=mix(surfaceRGB,run,.84*peak*(1.-smoothstep(.56,.96,edge)));
            surfaceRGB=mix(surfaceRGB,gravelBed,.62*smoothstep(.50,.94,bar)*(1.-fresnel));
            surfaceRGB=mix(surfaceRGB,gravelBed*.58+.016,.74*riffle.w*(1.-fresnel));
            surfaceRGB=mix(surfaceRGB,vec3(.81,.90,.86),min(.58,.67*riffle.z*(.13+.87*sheet)));
            ${soil?`
            // The colour and relief in the dry riverbed photograph are
            // fixed to the channel. Refract the bed through passing ripples.
            if(d<219. && peak>.0){
              float shell=clamp(bar+.23*(shelf-.5),0.,1.);
              float tongue=trough*.81+.19*branch;
              float waterPath=(.16+1.9*tongue)*(1.-smoothstep(.47,.96,shell));
              vec3 look=refract(-view,surface,.75);
              // Let the changing slope move the refracted image without
              // stretching the bed across the shelf break.
              vec3 quiet=refract(-view,vec3(0.,1.,0.),.75);
              vec2 riverPoint=p+(look.xz-quiet.xz)*min(1.,waterPath)/max(.61,-look.y);
              mat2 currentAxis=mat2(.75,.661,-.661,.75);
              vec2 gravelUV=currentAxis*riverPoint/vec2(6.6,5.8);
              // The inset and mirrored tile keep the adjacent cells out.
              // Field atlas tile 13, Dry Riverbed Rock.
              vec2 cell=vec2(1.,3.);
              vec2 part=abs(mod(gravelUV,2.)-1.);
              vec2 at=(cell+.015625+part*.96875)*.25;
              vec2 sx=currentAxis*bedDx/vec2(6.6,5.8)*.242;
              vec2 sy=currentAxis*bedDy/vec2(6.6,5.8)*.242;
              vec4 cobble=textureGrad(streamBed,at,sx,sy);
              float lightSide=textureGrad(streamBed,at+.004*sun.xz,sx,sy).a;
              float chips=clamp(.85+3.8*(cobble.a-lightSide)+.91*(cobble.a-.42),.21,1.98);
              vec3 gravelTint=mix(vec3(.51,.32,.14),vec3(.17,.115,.057),smoothstep(.12,.71,shelf));
              vec3 talus=(gravelTint*.27+cobble.rgb*vec3(1.09,.94,.67))*chips;
              vec3 trans=exp(-vec3(2.81,1.63,1.11)*waterPath);
              vec3 green=mix(vec3(.001,.016,.021),vec3(.009,.125,.105),visibility*(.34+.66*waveFace));
              vec3 column=mix(green,talus*(.62+.64*visibility),trans);
              float facet=clamp(.012+.83*fresnel+.073*abs(rippleSlope),0.,.93);
              column*=clamp(.92+.57*(thread-.5)-.93*rippleSlope,.36,1.58);
              vec3 streamLight=mix(column,skyPatch,facet)+glare;
              float spill=smoothstep(.21,.74,1.-tongue)*smoothstep(.12,.52,shelf);
              float curlTop=smoothstep(.26,.68,.39*lip+.37*sheet+.49*seams);
              float braid=noise(twist*vec2(1.8,8.1)+2.*folds);
              float bubbles=smoothstep(.36,.72,braid+.13*wave1);
              float frothLine=curlTop*bubbles*(.15+.74*spill)*resolving;
              streamLight=mix(streamLight,vec3(.74,.79,.72),min(.91,.38*frothLine+.23*riffle.z*(.27+.73*sheet)));
              surfaceRGB=mix(surfaceRGB,streamLight,(.79+.09*clarity)*peak*(1.-smoothstep(91.,219.,d)));
            }
            `:''}
            // Return the sky from tilted faces while retaining the
            // refracted stones and bank film at the gravel shelves.
            float channelView=smoothstep(.035,.44,bounce.y);
            float sight=smoothstep(-.03,.12,bounce.y);
            float face=clamp(dot(view,surface),.0,1.);
            float returning=.021+.979*pow(1.-face,5.);
            vec3 reflection=sky*mix(vec3(.28,.38,.34),vec3(.86,.92,.96),channelView);
            vec3 water=mix(vec3(.002,.026,.017),surfaceRGB,.33+.61*clarity);
            vec3 bent=mix(water,reflection,clamp(.038+.83*returning+.135*fold.z,0.,.96)*sight);
            bent*=.64+.81*fold.z;
            bent+=glare*(.47+.62*fold.z);
            float breaking=smoothstep(.58,.88,fold.z)*smoothstep(.29,.84,.75*lip+.41*sheet);
            vec3 crestLight=vec3(.61,.71,.67)*breaking*resolving*(.34+.67*thread);
            float midChannel=(1.-smoothstep(.52,.94,edge))*(1.-smoothstep(66.,181.,d));
            float quick=riverLace(coord,q,max(foot.x,foot.y),lip*.64+.56*spray);
            // Darker tea-coloured runs over the deep pools, with an
            // unbroken return from the sky at shallow viewing angles.
            float reach=smoothstep(.25,.80,trough+.21*bend);
            vec3 under=mix(vec3(.026,.074,.042),vec3(.002,.023,.020),reach);
            bent=mix(bent,under,.52*(1.-clarity)*(1.-returning));
            bent+=vec3(.56,.69,.68)*quick;
            surfaceRGB=mix(surfaceRGB,bent+crestLight,midChannel*.82);
            // Use the same optical depth for the riverbed displacement
            // and the absorption of light on its return through the water.
            float px=max(foot.x,foot.y);
            vec3 lens=refract(-view,surface,.7502);
            float distanceInWater=path/max(.54,-lens.y);
            vec2 stonePoint=p+lens.xz*distanceInWater;
            vec3 amber=stones;
            if(px<.57)amber=riverGravel(stonePoint*1.42,px*1.42,sun,stones,.89);
            vec3 lake=mix(vec3(.006,.078,.066),vec3(.004,.023,.017),trough);
            vec3 waterBed=mix(lake,amber*vec3(.88,.94,.79),exp(-2.08*distanceInWater));
            // At grazing incidence the far bank returns a continuous
            // image. Across a gravel fan the moving lens reveals stone.
            float slopeLight=clamp(3.7*dot(view.xz,surface.xz)+.51*(fold.z-.5),-.57,.57);
            float shareSky=returning+(1.-returning)*(.087-.081*slopeLight);
            vec3 canopy=sky*vec3(.58,.71,.73);
            vec3 channelLight=mix(waterBed,canopy,shareSky*sight);
            channelLight*=clamp(.81-.86*slopeLight+.49*(thread-.5),.32,1.41);
            channelLight+=glare*.64;
            float resolve=1.-smoothstep(68.,157.,d);
            surfaceRGB=mix(surfaceRGB,channelLight,resolve*(.94-.24*riffle.z));
            float rim=smoothstep(.67,.87,bar+.057*(shelf-.5));
            vec3 wetRock=amber*vec3(.71,.59,.46)*(.47+.64*gravel);
            surfaceRGB=mix(surfaceRGB,wetRock,rim*resolve*(.92-.38*returning));
            float poolMask=(1.-rim)*trough*(1.-.67*returning);
            surfaceRGB=mix(surfaceRGB,vec3(.002,.026,.024),poolMask*resolve*.24);
            surfaceRGB+=vec3(.37,.46,.44)*quick*resolve;
          }
          surfaceRGB+=vec3(.45,.48,.46)*lace*(.14+.36*peak)*stream*(1.-.8*glide);
          if(stream>.5){
            // Slicks and seams lie along the current, seen against the sky.
            float wander=coord.y+2.2*noise(coord*vec2(.035,.09)+31.)+.6*noise(coord*vec2(.16,.3));
            float seam_=noise(vec2((coord.x-.8*time)*.045,wander*1.15))*.65
              +noise(vec2((coord.x-.8*time)*.13,wander*3.1+5.))*.35;
            float resolved=1.-smoothstep(.25,1.1,max(foot.x,foot.y));
            float calm=(1.-ruffle)*(1.-smoothstep(.55,.95,edge));
            surfaceRGB=mix(surfaceRGB,sky*vec3(.55,.66,.72),calm*.20*smoothstep(.02,.30,fresnel+.12));
            surfaceRGB*=1.+(seam_-.5)*.55*resolved;
          }
          if(stream>.5){
            float toe=edge+(noise(p*.34)-.5)*.20+(noise(p*1.3)-.5)*.11;
            float silt=smoothstep(.76,.90,toe);
            vec3 mud=mix(vec3(.014,.014,.010),vec3(.060,.044,.022),smoothstep(.35,.70,noise(p*.8+9.)));
            surfaceRGB=mix(surfaceRGB,mud+sky*.05*fresnel,silt*.82);
          }
          ${bankMasks?'surfaceRGB+=sky*.095*bankFilm;':''}
          float air=1.-exp(-d*.000069);
          // Keep the photographed rim of the thermal pools. The stream
          // has a shorter fade across the visible wet gravel.
          float margin=mix(.931,.87+.05*(noise(p*.81)-.5),stream);
          float film=1.-smoothstep(margin,1.,edge);
          gl_FragColor=vec4(mix(surfaceRGB,haze,air),film);
          #include <colorspace_fragment>
        }`
    });
    function addMesh(label,vertices,attribute,indices) {
      const geom=new T.BufferGeometry();
      geom.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
      geom.setAttribute('hydraulic',new T.Float32BufferAttribute(attribute,4));
      geom.setIndex(indices);geom.computeBoundingSphere();
      const mesh=new T.Mesh(geom,material);mesh.name=label;
      mesh.userData.terrainReceiver=true;mesh.userData.prepareFlightMaterial=true;
      mesh.userData.fireholeSurface=true;
      mesh.layers.set(1);
      mesh.renderOrder=2;
      scene.add(mesh);
      return mesh;
    }
    // Round the two rendered banks through the midpoint of each surveyed
    // span. Keep the original stations for flight height and collision.
    // Never interpolate across missing survey coverage.
    const ribbon=[];
    for(let i=0;i<reach.length;i++){
      const a=reach[i-1],p=reach[i],b=reach[i+1];
      if(!a||!b||p.distance-a.distance>=55||b.distance-p.distance>=55){
        ribbon.push(p);
        continue;
      }
      const turn=1-((p.x-a.x)*(b.x-p.x)+(p.z-a.z)*(b.z-p.z))/
        Math.max(.001,(p.distance-a.distance)*(b.distance-p.distance));
      for(const t of turn>.035 ? [0,.25,.5,.75,1] : [.5]){
        // Adjacent rounded bends share an endpoint.
        const u=.5*(1-t)**2,v=.5*t*t;
        const sample=k=>a[k]*u+p[k]*(1-u-v)+b[k]*v;
        const distance=sample('distance');
        if(distance<=ribbon[ribbon.length-1].distance+.001)continue;
        ribbon.push({x:sample('x'),z:sample('z'),dx:sample('dx'),dz:sample('dz'),
          visualY:sample('visualY'),left:sample('left'),right:sample('right'),distance});
      }
    }
    const bars=window.makeRiverStones(T,scene,sun,true);
    const riverMeshes=[];
    for(let tile=0;tile<ribbon.length-1;tile+=30){
      const vertices=[],attrib=[],indices=[],ends=Math.min(tile+31,ribbon.length),sides=10;
      for(let i=tile;i<ends;i++){
        const p=ribbon[i],r=i-tile;
        for(let j=0;j<=sides;j++){
          const across=2*j/sides-1, distance=across*(across<0?p.left:p.right);
          const x=p.x+p.dz*distance,z=p.z-p.dx*distance;
          const y=p.visualY-.052*Math.pow(Math.abs(across),3);
          vertices.push(x,y,z);attrib.push(p.distance,distance,Math.abs(across),0);
          if(i+1<ends&&j<sides&&Math.hypot(p.x-ribbon[i+1].x,p.z-ribbon[i+1].z)<55){
            const a=r*(sides+1)+j,b=a+sides+1;
            indices.push(a,b,a+1,b,b+1,a+1);
          }
        }
      }
      const stride=3*(sides+1);
      for(let row=1;row<ends-tile;row++){
        const start=(row-1)*stride,end=row*stride;
        const i=tile+row;
        if(Math.hypot(ribbon[i].x-ribbon[i-1].x,ribbon[i].z-ribbon[i-1].z)>=55)continue;
        bars.span(vertices,start,end,1,2*i);
        bars.span(vertices,start+3*sides,end+3*sides,-1,2*i+1);
      }
      if(indices.length)riverMeshes.push(addMesh('Firehole River · surveyed channel',vertices,attrib,indices));
    }
    bars.build();
    if(mirror&&riverMeshes.length){
      const driver=riverMeshes[0];
      mirror(T,driver,(eye,centre,normal)=>{
        const station=nearest(eye.x,eye.z);
        if(!station)return 0;
        const altitude=eye.y-station.y;
        if(altitude<=0||altitude>52)return 0;
        centre.set(station.x,station.y,station.z);
        normal.set(0,1,0);
        return (1-smooth(28,52,altitude))*(1-smooth(32,135,station.distance));
      });
      for(const mesh of riverMeshes)mesh.onBeforeRender=driver.onBeforeRender;
    }
    const pools=[];
    function ellipse(x,z,a,b,ang,collar,name){
      return Array.from({length:96},(_,i)=>{
        const t=i*Math.PI/48,r=1+(name==='prismatic'?.055:.093)*Math.sin(3*t+.35)+.045*Math.sin(7*t+collar);
        const u=r*a*Math.cos(t),v=r*b*Math.sin(t);
        return [x+u*Math.cos(ang)-v*Math.sin(ang),z+u*Math.sin(ang)+v*Math.cos(ang)];
      });
    }
    meta.poolOutlines??={};
    for(const [name,a,b,kind,ang] of poolDefinitions){
      const [x,z]=meta.landmarks[name];
      const ring=meta.poolOutlines[name]||ellipse(x,z,a,b,ang,kind,name);
      const levels=ring.map(([px,pz])=>ground(lerp(x,px,.4),lerp(z,pz,.4)));
      const level=median(levels)+.23;
      const vertices=[x,level,z], attrib=[x,z,0,kind],indices=[];
      for(let s=1;s<=8;s++){
        const f=s/8;
        for(let i=0;i<ring.length;i++){
          const corner=ring[i], px=lerp(x,corner[0],f),pz=lerp(z,corner[1],f);
          const py=level+smooth(.58,1,f)*clamp(ground(px,pz)-level,-.30,.32)*.65;
          vertices.push(px,py,pz);attrib.push(px,pz,f,kind);
          const a=1+(s-1)*ring.length+i, b=1+(s-1)*ring.length+(i+1)%ring.length;
          if(s===1)indices.push(0,b,a);else indices.push(a,b,a-ring.length,a-ring.length,b,b-ring.length);
        }
      }
      addMesh(name==='prismatic'?'Grand Prismatic · thermal optics':name+' · thermal water',vertices,attrib,indices);
      const limit=Math.max(...ring.map(([px,pz])=>Math.hypot(px-x,pz-z)))*1.1;
      const angles=ring.map(([px,pz])=>({x:px-x,z:pz-z,angle:Math.atan2(pz-z,px-x)})).sort((a,b)=>a.angle-b.angle);
      pools.push({name,x,z,level,ring,angles,limit});
    }
    // Aerial survey supplies the rim, while the modeled submerged bed removes
    // dry-ground survey returns that would otherwise pierce the water surface.
    function radial(p,x,z){
      const dx=x-p.x,dz=z-p.z;
      if(Math.abs(dx)>p.limit||Math.abs(dz)>p.limit)return Infinity;
      const angle=Math.atan2(dz,dx),points=p.angles;
      let lo=0,hi=points.length;
      while(lo<hi){const m=(lo+hi)>>1;if(points[m].angle<angle)lo=m+1;else hi=m;}
      const a=points[(lo+points.length-1)%points.length],b=points[lo%points.length];
      return ((b.z-a.z)*dx-(b.x-a.x)*dz)/(a.x*b.z-a.z*b.x);
    }
    function at(x,z) {
      const r=nearest(x,z);
      if(r&&r.distance<r.width&&terrainAt(x,z,r)<r.y+.36)return r.y;
      return poolAt(x,z)?.level??null;
    }
    function poolAt(x,z){
      for(const p of pools){
        if(radial(p,x,z)<1)return p;
      }
      return null;
    }
    function terrainAt(x,z,channel){
      const source=ground(x,z);
      let bed=source;
      for(const p of pools){
        const edge=radial(p,x,z);
        if(edge>=1.08)continue;
        const floor=p.level-.31-1.15*(1-smooth(.45,1,edge));
        bed=Math.min(bed,lerp(source,Math.min(source,floor),1-smooth(.985,1.08,edge)));
      }
      const r=channel||nearest(x,z,bedBins);
      if(r){
        const edge=r.distance/r.width;
        if(edge<1.08){
          const floor=r.y-.25-1.2*(1-smooth(.38,1,edge));
          bed=Math.min(bed,lerp(source,Math.min(source,floor),1-smooth(.96,1.08,edge)));
        }
      }
      return bed;
    }
    return {at,poolAt,terrainAt,nearest,reach,pools,update(time){uniforms.time.value=time;}};
  };
})();
