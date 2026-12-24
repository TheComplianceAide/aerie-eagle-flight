// Local secondary terrain. The survey fixes the macro slope; scanned material
// profiles supply the smaller shapes between its samples. Use the same mesh for
// rendering and flight clearance. All coordinates are east/up/south metres.
// The Yosemite valley meadow, shared by the near ground and the far terrain so
// that tone patches, clumps and trails carry across the join. rgb is the grass in
// display colour, a the worn earth of a trail.
window.aerieSierraMeadow=`
  float aerieMN(vec2 q){
    vec2 i=mod(floor(q),289.),f=fract(q);f=f*f*(3.-2.*f);
    vec4 h=fract(sin(vec4(dot(i,vec2(12.99,78.23)),dot(i+vec2(1.,0.),vec2(12.99,78.23)),
      dot(i+vec2(0.,1.),vec2(12.99,78.23)),dot(i+1.,vec2(12.99,78.23))))*43758.5453);
    return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
  }
  vec4 aerieSierraMeadow(vec2 p,vec2 toSun,float px,float wetness){
    float broad=aerieMN(p/83.+3.),mid=aerieMN(mat2(.8,-.6,.6,.8)*p/26.),fine=aerieMN(p/7.3+11.);
    float damp=smoothstep(.22,.56,.62*broad+.38*mid+.25*(wetness-.5));
    vec3 grass=mix(vec3(.365,.440,.315),vec3(.235,.390,.210),damp);
    // Rush beds, bleached seed heads and patches of bare earth.
    grass=mix(grass,vec3(.205,.290,.160),smoothstep(.58,.74,fine)*(.30+.45*damp));
    grass=mix(grass,vec3(.430,.520,.435),.55*smoothstep(.58,.80,aerieMN(p/17.+29.))*(1.-.8*damp));
    grass=mix(grass,vec3(.265,.300,.250),.45*smoothstep(.74,.86,aerieMN(p/4.7+41.)));
    // Grass lies in long drifts along the old flood channels.
    vec2 lay=mat2(.6,-.8,.8,.6)*p+vec2(9.*aerieMN(p/31.),0.);
    grass*=1.+(aerieMN(lay*vec2(1./52.,1./6.5))-.5)*.30*(1.-smoothstep(2.,6.,px));
    // Standing clumps: lit toward the sun, shaded behind, dark at the root.
    float closeBy=1.-smoothstep(.30,1.30,px),midway=1.-smoothstep(1.0,3.6,px);
    vec2 at=p/.95+vec2(.8*aerieMN(p/2.3),.8*aerieMN(p/2.3+5.));
    float a=aerieMN(at),b=aerieMN(at+toSun*.60);
    float c=aerieMN(p/3.3+17.),d=aerieMN(p/3.3+17.+toSun*.55);
    float relief=((a-b)*.80+(a-.5)*.38)*closeBy+((c-d)*.42+(c-.5)*.20)*midway+(fine-.5)*.14;
    grass*=clamp(1.+relief,.64,1.34);
    float way=aerieMN(p/57.+vec2(7.,13.))+.11*(aerieMN(p/9.)-.5);
    float trail=(1.-smoothstep(.011,.022+.012*px,abs(way-.5)))*smoothstep(.26,.46,aerieMN(p/150.+2.));
    return vec4(grass,trail);
  }`;
(() => {
  const profiles = {
    // bare rock, meadow, loose deposit, forest floor; followed by local rock
    // colour, meadow colour and vertical relief of the most exposed stone.
    alaska:        [[0,4,3,7],[.39,.43,.43],[.27,.36,.22],3.0],
    canyon:        [[10,11,5,11],[.56,.41,.32],[.47,.37,.24],2.2],
    swiss:         [[0,2,3,7],[.54,.55,.53],[.34,.41,.22],2.8],
    acadia:        [[0,4,9,7],[.56,.48,.45],[.37,.40,.22],1.6],
    winnipesaukee: [[0,4,9,7],[.51,.51,.49],[.37,.41,.22],1.8],
    yosemite:      [[0,6,3,7],[.57,.56,.52],[.47,.44,.25],2.8],
    crater:        [[1,4,5,7],[.43,.40,.37],[.36,.38,.25],.4],
    lofoten:       [[0,2,3,7],[.46,.45,.43],[.38,.43,.25],3.2],
    labrador:      [[0,4,9,7],[.43,.45,.43],[.29,.36,.23],2.2],
    yellowstone:   [[1,6,3,7],[.49,.46,.42],[.45,.44,.28],1.6],
    dixville:      [[0,4,9,7],[.43,.44,.43],[.41,.38,.23],2.5],
    moosehead:     [[0,4,9,7],[.41,.44,.44],[.33,.39,.24],2.1],
    surry:         [[0,6,9,7],[.43,.44,.45],[.38,.42,.24],1.7]
  };
  const clamp = x => Math.max(0, Math.min(1,x));
  function ramp(a,b,x) {const v=clamp((x-a)/(b-a));return v*v*(3-2*v);}
  // One common source for JS displacement and its matching GLSL projection.
  const widths = [52,65,68,18,18,23,3.4,3.2,20,2.2,10,5];
  const means = [.33,.23,.28,.36,.32,.34,.35,.27,.38,.42,.60,.40];
  const span=48, intervals=24, spacing=span/intervals, count=intervals+1;
  const mirror = t => 1-Math.abs(2*(t*.5-Math.floor(t*.5))-1);
  const url = name => window.aerieAssetURL?.('flight-geology/'+name)||'flight-geology/'+name;

  window.installFlightTerrain = async function installFlightTerrain(T,scene,world) {
    const profile=profiles[world.region];
    if(!profile)return;
    const [tiles,rockColor,plantColor,amplitude]=profile;
    const used=[...new Set([...tiles,2,9])];
    const [maps,heights]=await Promise.all([
      Promise.all(used.map(async id=>{
        const t=await new T.TextureLoader().loadAsync(url('ground-'+String(id).padStart(2,'0')+'.webp'));
        t.flipY=false;t.wrapS=t.wrapT=T.MirroredRepeatWrapping;t.anisotropy=8;t.needsUpdate=true;return t;
      })),
      fetch(url('height.bin')).then(r=>{if(!r.ok)throw Error('Terrain heights '+r.status);return r.arrayBuffer();}).then(b=>new Uint8Array(b))
    ]);
    if(heights.length!==12*64*64){maps.forEach(t=>t.dispose());throw Error('Incomplete terrain profiles');}
    const texture=id=>maps[used.indexOf(id)];
    const surveyed=world.elevation||world.height;
    let fittedHeight=null,fitX=Infinity,fitZ=Infinity;
    const rockWall=world.region==='lofoten'?window.aerieRegionalLandforms.get('reinebringen'):null;
    function fitVisibleWall(point){
      if(!rockWall||Math.max(Math.abs(point.x-fitX),Math.abs(point.z-fitZ))<125)return;
      fitX=point.x;fitZ=point.z;
      const [l,t,r,b]=rockWall.rect;
      fittedHeight=point.x>l-200&&point.x<r+200&&point.z>t-200&&point.z<b+200?
        rockWall.surfacePatch(point.x,point.z,410,surveyed):null;
    }
    function ground(x,z){
      return fittedHeight&&rockWall.edge(x,z)>.97?(fittedHeight(x,z)??surveyed(x,z)):surveyed(x,z);
    }
    const landAt=window.aerieCanopyProfile(world).landAt;
    // The exposed summit has an independently refitted half-metre lidar
    // surface. A two-metre scenic relief patch can bridge the real cleft.
    // Suppress only that supplemental bed, for both draw and collision,
    // inside the inspected exposed spur. Preserve the surveyed floor itself.
    const tableBacking=world.region==='dixville'?(x,z)=>{
      const u=x+5,v=z-354;
      const run=.8660254*u-.5*v,cross=.5*u+.8660254*v;
      return 1-ramp(12.7,14,run)*(1-ramp(23,24.2,run))*ramp(-2.3,-1.1,cross)*(1-ramp(3.1,4.25,cross));
    }:null;
    const [stone,grass,deposit,litter]=tiles;
    const level=world.waterLevel, region=world.region, sun=world.sunDirection||new T.Vector3(.35,.7,.55);
    const orientation=(Object.keys(profiles).indexOf(region)+1)*.754877666;
    const co=Math.cos(orientation),si=Math.sin(orientation);
    const group=new T.Group();group.name='Photographic ground relief';scene.add(group);
    const player=new T.Vector2(1e6,1e6);
    const shade=window.makeFlightGroundShade(T,world);
    const nightRock=region==='acadia'&&world.skyTexture?.isTexture;
    const uniforms={aerieCoverBias:window.aerieCoverBias||={value:1},seatStone:{value:[0,1,2,3].map(()=>new T.Vector4())},seatFace:{value:[0,1,2,3].map(()=>new T.Vector2(0,1))},waterline:{value:Number.isFinite(level)?level:-10000},shadowField:{value:shade.map},fieldCenter:{value:shade.center},rockMap:{value:texture(stone)},openMap:{value:texture(grass)},shoreMap:{value:texture(deposit)},litterMap:{value:texture(litter)},broadMap:{value:texture(2)},shingleMap:{value:texture(9)},who:{value:player},sun:{value:sun},rockTone:{value:new T.Vector3(...rockColor)},
      grassTone:{value:new T.Vector3(...plantColor)},moon:{value:region==='acadia'?1:0},angle:{value:new T.Vector2(co,si)}};
    if(nightRock)uniforms.tideSky={value:world.skyTexture};
    // The same scan atlas as the terrain beneath, so plants and stones register.
    const fieldScans=world.aerieFieldScans;
    if(fieldScans)uniforms.aerieSoilScans={value:fieldScans};
    const soilTap=fieldScans?`uniform sampler2D aerieSoilScans;
      vec4 aerieSoilTap(vec2 uv,vec2 dx,vec2 dy){vec4 t=textureGrad(aerieSoilScans,uv,dx,dy);return ${fieldScans.colorSpace===T.SRGBColorSpace?'t':'vec4(pow(t.rgb,vec3(2.2)),t.a)'};}`:
      'vec4 aerieSoilTap(vec2 uv,vec2 dx,vec2 dy){return vec4(-1.);}';
    // Share the textures owned by the regional terrain. A missing
    // optional survey leaves the normal ground material intact.
    let localStone=world.kineoTerrainMaterial?.uniforms?.localRhyolite;
    if(nightRock)scene.traverse(o=>{localStone??=o.material?.uniforms?.danceStone;});
    if(localStone)uniforms.localStone=localStone;
    const [rockM,grassM,bankM,leafM]=tiles.map(i=>widths[i]);
    function texCoords(x,z) {return [co*x-si*z,si*x+co*z];}
    function sample(tile,u,v) {
      const i=tile*4096,a=mirror(u)*63,b=mirror(v)*63;
      const x=Math.min(62,Math.floor(a)),y=Math.min(62,Math.floor(b)),ix=a-x,iy=b-y,p=i+64*y+x;
      return ((heights[p]*(1-ix)+heights[p+1]*ix)*(1-iy)+(heights[p+64]*(1-ix)+heights[p+65]*ix)*iy)/255;
    }
    function relief(wx,wz,stoneW,shoreW,wood,h) {
      const x=wx/rockM+.31,z=wz/rockM+.57;
      const coarse=sample(stone,x,z), crossing=sample(stone,(.68*wx+.73*wz)/(rockM*1.43)+.71,(-.73*wx+.68*wz)/(rockM*1.43)+.16);
      const bed=(.72*coarse+.28*crossing);
      const gravel=sample(deposit,wx/bankM+.21,wz/bankM+.63);
      const meadow=sample(grass,wx/grassM+.39,wz/grassM+.12);
      const floor=sample(litter,wx/leafM+.61,wz/leafM+.27);
      const base=(1-wood)*(.11+.26*meadow)+wood*(.07+.14*floor);
      const deposits=.10+gravel*.47+bed*.14;
      return (base*(1-shoreW)+deposits*shoreW)*(1-stoneW)+stoneW*(.12+amplitude*bed**1.6)*h;
    }
    // Broken ledges seen on the approach and on the fitted visitor shelf
    // use the same world coordinates. Probe both sides of a joint along
    // the solar bearing. Preserve the face colour in shadow and follow
    // the slab over a fold without stretching the plan view up a cliff.
    const ledges=`
      vec3 slabReturn(sampler2D stone,vec2 uv,vec2 toward,float scale){
        vec2 dx=dFdx(uv),dy=dFdy(uv);
        float resolve=1.-smoothstep(.018,.094,max(length(dx),length(dy)));
        if(resolve==0.)return vec3(1.);
        vec4 face=textureGrad(stone,uv,dx,dy);
        vec2 probe=toward*.016;
        float up=textureGrad(stone,uv+probe,dx,dy).a;
        float down=textureGrad(stone,uv-probe,dx,dy).a;
        float toe=textureGrad(stone,uv+2.8*probe,dx,dy).a;
        float relief=clamp((down-up)*2.1,-.47,.54);
        float lee=smoothstep(.028,.204,max(up,.68*toe+.32*up)-face.a);
        float dry=smoothstep(.18,.70,face.a);
        float luma=dot(face.rgb,vec3(.26,.61,.13));
        float stoneTone=clamp(.28+.72*luma/${means[stone]},.36,1.82);
        float value=stoneTone*(.69+.52*dry)*(1.+relief*scale)*(1.-.63*lee*scale);
        vec3 tint=mix(vec3(.82,.89,.99),vec3(1.12,1.04,.92),dry);
        return mix(vec3(1.),tint*clamp(value,.24,1.97),resolve);
      }
      vec3 brokenSlab(sampler2D stone,vec3 p,vec3 axis,vec3 light,float direct){
        // Fix the strike of both families to the survey, not the viewer.
        vec3 s=vec3(.811,0.,-.585),t=vec3(.585,0.,.811);
        vec2 bed=vec2(dot(p,s),dot(p,t));
        vec2 ray=vec2(dot(light,s),dot(light,t));
        vec2 normal=vec2(dot(axis,s),dot(axis,t));
        vec2 uv=bed/vec2(36.,23.);
        vec4 strataMap=texture2D(stone,uv*.37+vec2(.14,.73));
        float warp=(strataMap.a-.47)*.083;
        float turn=smoothstep(.10,.82,1.-abs(axis.y));
        vec3 broad=slabReturn(stone,uv+warp,ray,direct);
        vec2 split=vec2(bed.x+bed.y*.18,-p.y+.16*bed.y);
        vec2 cut=vec2(bed.y-.12*bed.x,-p.y-.23*bed.x);
        vec3 edge=slabReturn(stone,split/vec2(17.,12.)+warp,vec2(ray.x,-light.y),direct);
        vec3 crossFace=slabReturn(stone,cut/vec2(14.,19.)-warp,vec2(ray.y,-light.y),direct);
        vec3 wall=mix(edge,crossFace,smoothstep(-.40,.40,abs(normal.x)-abs(normal.y)));
        return mix(broad,wall,turn);
      }`;
    const material=new T.ShaderMaterial({
      // This is a blended veneer. Keep the opaque survey and solid rocks in the depth buffer.
      uniforms,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
      vertexShader:`attribute vec2 bedHorizon;varying vec2 bedSky;attribute vec4 landMask;attribute vec3 exposure;varying vec3 wp,smoothN;varying vec4 mask;varying vec3 lightInfo;
        void main(){bedSky=bedHorizon;wp=position;smoothN=normal;mask=landMask;lightInfo=exposure;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader:`${region==='yosemite'?window.aerieSierraMeadow:''}${region==='swiss'?'uniform vec4 seatStone[4];uniform vec2 seatFace[4];':''}uniform sampler2D shadowField,rockMap,openMap,shoreMap,litterMap,broadMap,shingleMap;uniform vec2 fieldCenter;uniform vec3 sun,rockTone,grassTone;uniform vec2 who,angle;uniform float moon,waterline;
      ${nightRock?'uniform sampler2D tideSky;':''}
      ${localStone?'uniform sampler2D localStone;':''}
      varying vec2 bedSky;varying vec3 wp,smoothN;varying vec4 mask;varying vec3 lightInfo;
      ${region==='labrador'?'#define AERIE_COVER_HEATH':region==='surry'?'#define AERIE_COVER_BUILT':region==='lofoten'?'#define AERIE_COVER_COAST':''}
      ${region==='alaska'||region==='canyon'?'#define AERIE_MID':''}
      ${region==='canyon'?'#define AERIE_MID_BOLD':''}
      ${window.aerieGroundCover??''}
      ${region==='labrador'?window.berteMatSource??'':''}
      ${window.aerieGroundCover?soilTap:''}
      // Project the view onto the tangent of the surveyed hillside.
      // A view normal to the face leaves the height scan in registration.
      // Clamp grazing incidence to keep the trace inside the sample patch.
      vec2 rockRay(vec3 v,vec3 n,vec3 u,vec3 w){
        float side=dot(v,n);
        vec3 tangent=(v-side*n)*inversesqrt(side*side+.115);
        return vec2(dot(u,tangent),dot(w,tangent));
      }
      vec3 rockProfile(sampler2D scan,float meanTone,vec3 p,vec3 n,vec3 u,vec3 w,vec3 sight,float rise,float daylight,vec3 dpdx,vec3 dpdy){
        vec2 uv=vec2(dot(p,u),dot(p,w));
        vec2 dx=vec2(dot(dpdx,u),dot(dpdx,w)),dy=vec2(dot(dpdy,u),dot(dpdy,w));
        float width=max(length(dx),length(dy));
        float resolve=1.-smoothstep(.011,.064,width);
        vec2 march=rise*resolve*rockRay(sight,n,u,w);
        // Combine the projected pixel and the spacing between ray
        // samples in one footprint. Narrow cracks at grazing incidence
        // otherwise come in and out of the trace on successive frames.
        vec2 stepRay=march/7.;
        vec2 cx=vec2(dx.x,dy.x),cy=vec2(dx.y,dy.y);
        float xx=dot(cx,cx)+stepRay.x*stepRay.x;
        float xy=dot(cx,cy)+stepRay.x*stepRay.y;
        float yy=dot(cy,cy)+stepRay.y*stepRay.y;
        // Square root of the footprint covariance. Unlike an axis
        // switch this rotates continuously through a banked turn.
        float det=sqrt(max(.0,xx*yy-xy*xy));
        float unit=1.21*inversesqrt(max(1.e-10,xx+yy+2.*det));
        dx=vec2(xx+det,xy)*unit;
        dy=vec2(xy,yy+det)*unit;
        // Trace down to the first crossing, interpolating over the
        // final two heights instead of snapping to the closer sample.
        // At zero travel all eight height probes address the same texel.
        // Keep the centre sample, its facet neighbours and sun blockers.
        vec2 hit=uv;
        if(resolve>0.){
          float upper=1.,lower=0.;
          float gap=1.-textureGrad(scan,uv+.5*march,dx,dy).a;
          float overlap=0.;
          for(int i=1;i<=7;i++){
            lower=1.-float(i)/7.;
            overlap=textureGrad(scan,uv+march*(lower-.5),dx,dy).a-lower;
            if(overlap>=0.)break;
            gap=-overlap;
            upper=lower;
          }
          float h=mix(upper,lower,gap/max(.0001,gap+overlap));
          hit=uv+march*(h-.5);
        }
        vec4 sampleBed=textureGrad(scan,hit,dx,dy);
        // Centre the facet normal on the hit. Offsets grow with the
        // footprint to remove subpixel glints during a steep bank.
        float stepUV=max(.005,.88*width);
        vec2 span=vec2(stepUV,0.);
        float e=textureGrad(scan,hit+span,dx,dy).a;
        float west=textureGrad(scan,hit-span,dx,dy).a;
        float a=textureGrad(scan,hit+span.yx,dx,dy).a;
        float b=textureGrad(scan,hit-span.yx,dx,dy).a;
        vec3 incline=(u*(e-west)+w*(a-b))*(rise/(2.*stepUV));
        vec3 face=normalize(n-(incline-n*dot(n,incline))*resolve);
        float light=clamp(.45+.64*face.y+.73*(face.y-n.y),.06,1.);
        float beam=dot(sun,n);
        vec2 probe=rise*rockRay(sun,n,u,w);
        float blocker=0.;
        for(int i=1;i<=3;i++){
          float distance=.059*float(i*i);
          float obstacle=textureGrad(scan,hit+distance*probe,dx,dy).a;
          blocker=max(blocker,(obstacle-sampleBed.a-.012)/distance);
        }
        float openSun=(1.-smoothstep(.55,1.46,blocker))*smoothstep(-.21,.22,beam);
        float cavity=clamp(.25*(e+west+a+b)-sampleBed.a,-.14,.18);
        float window=clamp(.89+1.3*(sampleBed.a-.46)-2.3*cavity,.34,1.18);
        vec3 sky=mix(vec3(.72,.78,.87),vec3(.27,.66,1.12),moon)*(.31+.89*light);
        vec3 key=mix(vec3(1.27,1.,.73),vec3(.31,.65,.94),moon)*daylight;
        vec3 irradiance=sky*window+key*openSun*max(0.,dot(face,sun));
        float grain=clamp(dot(sampleBed.rgb,vec3(.24,.64,.12))/meanTone,.28,1.84);
        vec3 pigment=rockTone*grain;
        return pigment*sqrt(irradiance)*exp2(clamp(1.74*(sampleBed.a-.45)-3.1*cavity,-1.79,.82));
      }

      float jointReturn(vec2 uv,vec2 toward){
        vec2 dx=1.31*dFdx(uv),dy=1.31*dFdy(uv);
        float stepUV=max(.006,max(length(dx),length(dy)));
        float attenuate=1.-smoothstep(.013,.069,stepUV);
        if(attenuate==0.)return 0.;
        vec2 slit=toward*stepUV;
        vec4 middle=textureGrad(rockMap,uv,dx,dy);
        vec4 high=textureGrad(rockMap,uv+slit,dx,dy);
        vec4 low=textureGrad(rockMap,uv-slit,dx,dy);
        // Include the colour of the fissure itself. A vertical fall
        // often has little corresponding signal in the height field.
        float value=dot(middle.rgb,vec3(.24,.64,.12))/${means[stone]};
        float lip=low.a-high.a;
        float split=middle.a-.5*(high.a+low.a);
        float cut=clamp(1.37*(value-1.)+1.2*(middle.a-.45)+3.41*lip+1.69*split,-1.42,1.04);
        return cut*attenuate;
      }
      float lum(vec3 v){return dot(v,vec3(.27,.57,.16));}
      vec3 dyed(vec4 photo,vec3 tint,float mean,float nativeColor){
        float y=lum(photo.rgb);vec3 pigment=photo.rgb/max(.065,y);
        return tint*clamp(y/mean,.27,1.92)*mix(vec3(1.),clamp(pigment,.64,1.40),nativeColor);
      }
      // Intersect a shallow layer of photographed pebbles. Read all
      // taps with the original footprint to keep moving edges mip-filtered.
      vec4 shingle(vec2 uv,vec2 view,vec2 light,float depth){
        vec2 dx=dFdx(uv),dy=dFdy(uv);
        vec2 stepUV=view*(depth/6.);
        vec2 hit=uv+stepUV*3.;
        float previous=1.,gap=1.;
        for(int i=0;i<=6;i++){
          float h=textureGrad(shingleMap,hit,dx,dy).a;
          gap=1.-float(i)/6.-h;
          if(gap<=0.){
            hit+=stepUV*(-gap/max(.001,previous-gap));
            break;
          }
          previous=gap;
          hit-=stepUV;
        }
        vec4 stone=textureGrad(shingleMap,hit,dx,dy);
        float ahead=textureGrad(shingleMap,hit+light*.018,dx,dy).a;
        float behind=textureGrad(shingleMap,hit-light*.018,dx,dy).a;
        float shadowAmount=smoothstep(.038,.32,ahead-stone.a-.10*sun.y);
        float dark=smoothstep(.12,.58,stone.a);
        float sunward=clamp(1.+(behind-ahead)*2.27,.37,1.74);
        float glint=mix(.50,1.03,dark)*mix(1.,sunward*(1.-.66*shadowAmount),.67*lightInfo.x);
        return vec4(stone.rgb*glint,stone.a);
      }
      void main(){
        float distanceToEagle=distance(wp.xz,who);float alpha=mask.w*(1.-smoothstep(105.,153.,distanceToEagle));
        ${tableBacking?`
        vec2 spur=wp.xz-vec2(-5.,354.);
        float run=dot(spur,vec2(.8660254,-.5)),spurAcross=dot(spur,vec2(.5,.8660254));
        alpha*=1.-smoothstep(12.7,14.,run)*(1.-smoothstep(23.,24.2,run))*smoothstep(-2.3,-1.1,spurAcross)*(1.-smoothstep(3.1,4.25,spurAcross));`:''}
        // Keep appearance separate from the height and contact mask.
        ${world.landscape?'alpha=min(1.,alpha*(1.+.397*mask.x));':''}
        ${region==='yellowstone'?'// The geyser floor draws its own cover; keep this skin for steep faces.\n        alpha*=mix(.12,1.,smoothstep(.06,.30,1.-normalize(smoothN).y));':''}
        ${region==='dixville'?`
        // The hotel fields are one mown surface. Keep this stony skin for the
        // banks there; the ground beneath draws the turf, and plants still root.
        alpha*=1.-.82*(1.-smoothstep(.85,1.05,length((wp.xz-vec2(-420.,-400.))/vec2(560.,420.))))*(1.-smoothstep(.22,.42,1.-normalize(smoothN).y));
        // The notch cliffs are bare schist drawn by the terrain itself. A soft
        // ground skin over them hid its joints and ledges at close range.
        alpha*=1.-smoothstep(.09,.26,1.-normalize(smoothN).y)*(1.-smoothstep(.80,1.05,length((wp.xz-vec2(90.,330.))/vec2(560.,330.))));`:''}
        if(alpha<.012)discard;
        vec2 field=vec2(dot(wp.xz,vec2(angle.x,-angle.y)),dot(wp.xz,vec2(angle.y,angle.x)));
        vec2 stoneUV=field/${rockM.toFixed(2)}+vec2(.31,.57);
        vec4 primary=texture2D(rockMap,stoneUV);
        vec2 second=vec2(dot(field,vec2(.68,.73)),dot(field,vec2(-.73,.68)))/${(rockM*1.43).toFixed(2)}+vec2(.71,.16);
        vec4 rock=mix(primary,texture2D(rockMap,second),.28);
        vec4 pasture=texture2D(broadMap,field/57.0+vec2(.092,.739));
        vec4 meadow=texture2D(openMap,(field+vec2(1.6*sin(field.y*.11),.9*sin(field.x*.14)))/${grassM.toFixed(2)}+vec2(.39,.12));
        vec2 fineField=field+vec2(1.7*sin(field.y*.10)+.8*sin(field.x*.18),1.4*sin(field.x*.13+.71));
        vec4 gravel=texture2D(shoreMap,fineField/${bankM.toFixed(2)}+vec2(.21,.63));
        vec4 forest=texture2D(litterMap,fineField/${leafM.toFixed(2)}+vec2(.61,.27));
        // A fine layer of leaves and dried grasses crosses the larger field
        // photograph. Its scale stays constant between ground tiles.
        vec4 closeCover=texture2D(openMap,mat2(.72,.694,-.694,.72)*fineField/5.7);
        float sunBleach=smoothstep(.13,.44,lum(pasture.rgb));
        vec3 grasses=mix(vec3(.64,.80,.65),${region==='swiss'?'vec3(1.04,1.10,.80)':'vec3(1.40,1.19,.86)'},sunBleach);
        meadow.rgb*=grasses*clamp(.28+.74*lum(closeCover.rgb)/${means[grass]},.52,1.57);
        alpha=min(1.,alpha*(1.+.56*(1.-mask.x)*(1.-mask.y)));
        vec3 sandTone=mix(rockTone,${region==='swiss'?'vec3(.43,.43,.40)':'vec3(.44,.39,.32)'},${region==='surry'?'0.04':'.32'});
        vec3 base=mix(dyed(meadow,grassTone,${means[grass]},.52),dyed(forest,mix(grassTone,vec3(.30,.255,.20),.70),${means[litter]},.47),mask.z);
        base=mix(base,dyed(gravel,sandTone,${means[deposit]},.35),mask.y);
        base=mix(base,dyed(rock,rockTone,${means[stone]},.38),mask.x);
        // A centred slope across a fixed patch of the scanned surface.
        // Sampling in metres keeps the light off the pixel grid in a bank.
        vec2 du=vec2(.006,0.);
        vec2 slope=vec2(texture2D(rockMap,stoneUV+du).a-texture2D(rockMap,stoneUV-du).a,
                        texture2D(rockMap,stoneUV+du.yx).a-texture2D(rockMap,stoneUV-du.yx).a);
        vec2 slopeXZ=vec2(dot(slope,angle),dot(slope,vec2(-angle.y,angle.x)));
        float fade=1.-smoothstep(.18,1.1,length(fwidth(field)));
        vec3 n=normalize(smoothN-vec3(slopeXZ.x,0.,slopeXZ.y)*mask.x*fade*1.18);
        float direct=max(0.,dot(n,sun)),sky=.52+.40*max(0.,n.y);

        vec3 shade=vec3(.54,.64,.77)*sky+${region==='swiss'?'vec3(1.27,1.13,.92)':'vec3(1.40,1.11,.79)'}*direct*1.10*lightInfo.x;
        float pocket=smoothstep(.10,.68,rock.a);
        vec4 fleck=texture2D(rockMap,second*5.7+vec2(.51,.23));
        float strata=clamp(.23+.77*lum(fleck.rgb)/${means[stone]},.56,1.58);
        shade*=mix(1.,(.66+.40*pocket)*strata,mask.x)*(1.-.23*mask.z);
        ${region==='lofoten'?'shade*=vec3(.65,.69,.78);':''}
        // Cast the small ridges across the rock and bank scans. Read the
        // relief along the projected sun, independent of viewing direction.
        vec2 beam=vec2(dot(sun.xz,vec2(angle.x,-angle.y)),dot(sun.xz,angle.yx));
        vec2 ray=beam/max(.25,length(beam));
        float fore=texture2D(rockMap,stoneUV+ray*.018).a;
        float crest=texture2D(rockMap,stoneUV+ray*.049).a;
        float ridge=max(fore-primary.a,.54*(crest-primary.a));
        float ledge=smoothstep(.012,.18,ridge-.075*sun.y);
        vec2 grit=second*5.7+vec2(.51,.23);
        vec2 along=mat2(.68,-.73,.73,.68)*ray;
        float lip=texture2D(rockMap,grit+.027*along).a;
        float cut=clamp(1.+2.65*(fleck.a-lip),.44,1.44);
        float stoneLight=(1.-.58*ledge)*cut;
        float extent=1.-smoothstep(.06,.34,length(fwidth(grit)));
        float openLight=(.34+.66*direct)*lightInfo.x;
        float sunPatch=clamp((meadow.a-.47)*.82+(closeCover.a-.48)*.94,-.47,.47);
        float litter=clamp(1.+1.23*(forest.a-.34),.54,1.45);
        float plants=mix(1.+sunPatch,litter,mask.z);
        float soil=mix(plants,clamp(.32+1.37*gravel.a,.48,1.53),mask.y);
        float relief=mix(soil,stoneLight,mask.x);
        shade*=mix(1.,relief,extent*(.47+.53*openLight));
        // Resolve individual stones down to a few centimetres on dry
        // shingle banks. The coarse deposit still controls colour and extent.
        float shingleWeight=mask.y*(1.-mask.x)*(1.-smoothstep(.40,.92,mask.z));
        if(shingleWeight>.006){
          mat2 turn=mat2(.83,.558,-.558,.83);
          vec2 shoreUV=turn*field/1.71+vec2(.046*sin(.71*field.y),.061*sin(.53*field.x));
          vec3 eye=normalize(cameraPosition-wp);
          vec2 look=vec2(dot(eye.xz,vec2(angle.x,-angle.y)),dot(eye.xz,angle.yx));
          float resolved=1.-smoothstep(.015,.077,max(length(dFdx(shoreUV)),length(dFdy(shoreUV))));
          // Sort gravel into tongues of fine washed silt and coarser bars.
          // The broad band follows changes in the height of the shore.
          vec2 run=turn*field;
          float beach=wp.y*.31+.11*run.x+.12*sin(run.y*.63)+.21*pasture.a;
          vec4 scatter=texture2D(shoreMap,(run+.54*gravel.a)/5.7);
          float band=smoothstep(.19,.79,.44*scatter.a+.32*gravel.a+.22*cos(beach*3.3)+.26*forest.a);
          float granular=clamp(lum(scatter.rgb)/${means[deposit]},.42,1.57);
          vec3 detritus=mix(vec3(.55,.66,.74),vec3(1.25,1.11,.93),band);
          shade*=mix(vec3(1.),detritus*granular,shingleWeight*.86*fade);
          if(resolved>.005){
            vec4 pebbles=shingle(shoreUV,turn*look/max(.32,eye.y),turn*ray,.017*resolved);
            // Finer material settles into hollows between the larger stones.
            vec4 gravelBed=texture2D(shingleMap,mat2(.36,.933,-.933,.36)*field/.67);
            float drift=smoothstep(.31,.64,.61*gravel.a+.39*meadow.a);
            float above=smoothstep(.18,.60,pebbles.a+.54*(drift-.56)+.35*(band-.5));
            vec3 sand=gravelBed.rgb*(.42+.74*gravelBed.a);
            vec3 deposit=mix(sand,pebbles.rgb,.26+.74*above);
            deposit*=mix(vec3(.72,.76,.78),vec3(.97,.87,.76),drift);
            base=mix(base,deposit,shingleWeight*resolved*(.39+.40*band));
          }
        }
        // Follow the bedding across exposed summit shelves. The broken
        // edges cast a narrow shadow where a slab rises towards the sun.
        if(mask.x>.01){
          vec2 fracture=field/vec2(11.4,6.1)+vec2(.074*primary.a,.035*rock.a);
          vec4 joint=texture2D(rockMap,fracture);
          float before=texture2D(rockMap,fracture+ray*.044).a;
          float after=texture2D(rockMap,fracture-ray*.044).a;
          float valley=1.-smoothstep(.14,.58,joint.a);
          float crag=clamp(1.+1.99*(after-before),.38,1.53);
          float stratum=clamp(lum(joint.rgb)/${means[stone]},.35,1.69);
          float stone=clamp((.48+.52*stratum)*crag*(1.-.65*valley),.25,1.82);
          shade*=mix(1.,stone,.71*mask.x*(1.-smoothstep(.04,.19,length(fwidth(fracture)))));
        }
        // A steep mesh compresses the horizontal photograph into streaks.
        // Expose the two sides of the rock in metres on near-vertical faces.
        float wall=mask.x*(1.-smoothstep(.39,.78,smoothN.y));
        if(wall>.004){
          vec2 orient=smoothN.xz*smoothN.xz;
          float side=orient.x/max(.001,orient.x+orient.y);
          vec2 bed=vec2(.12*wp.y,-wp.y+.11*wp.x-.14*wp.z);
          vec2 size=vec2(12.,19.);
          vec4 east=texture2D(rockMap,(bed+vec2(wp.z,0.))/size);
          vec4 north=texture2D(rockMap,(bed-vec2(wp.x,0.))/size);
          vec4 split=mix(north,east,side);
          vec3 edge=dyed(split,rockTone,${means[stone]},.32);
          base=mix(base,edge*(.54+.86*split.a),.85*wall);
        }
        // Under a stand the large map registers shelter, but a single
        // pixel there covers several clumps of shrubs and fallen needles.
        float bank=mask.z*(1.-mask.x)*(1.-mask.y);
        if(bank>.03){
          vec2 turf=mat2(.83,-.56,.56,.83)*field;
          vec4 moss=texture2D(openMap,turf/9.7+.15*forest.a);
          vec4 litterLayer=texture2D(litterMap,turf/vec2(5.8,3.3)+.19*meadow.a);
          float spread=smoothstep(.23,.58,.33*moss.a+.47*meadow.a+.20*pasture.a);
          float fissure=clamp((lum(litterLayer.rgb)-.26)*1.56+(moss.a-.5)*.92,-.48,.68);
          vec3 soil=mix(vec3(.22,.14,.077),vec3(.29,.35,.13),spread);
          soil=mix(soil,vec3(.57,.51,.33),smoothstep(.59,.88,moss.a)*spread);
          float detail=1.-smoothstep(.14,.63,length(fwidth(turf)));
          base=mix(base,soil*(.95+fissure),.74*bank*detail);
          shade*=mix(1.,.62+.64*forest.a+.49*fissure,bank*detail);
        }
        // Moss-filled hollows and drier seed heads on the light-facing
        // slope. Keep the coarse and fine surveys registered as the camera
        // banks. Keep the open waterline and rock untouched.
        float turfWeight=(1.-mask.x)*(1.-mask.y)*(1.-mask.z*.67)*fade;
        float hummock=smoothstep(.24,.74,.51*meadow.a+.49*pasture.a+.38*(closeCover.a-.5));
        float straw=clamp(.57+.54*lum(closeCover.rgb)/${means[grass]},.63,1.51);
        vec3 shoots=mix(vec3(.51,.68,.62),${region==='swiss'?'vec3(1.03,1.10,.78)':'vec3(1.48,1.21,.83)'},hummock);
        ${region==='canyon'?'shoots=mix(vec3(.69,.56,.47),vec3(1.38,1.12,.89),hummock);':''}
        base*=mix(vec3(1.),shoots*straw,.77*turfWeight);
        float localLight=texture2D(shadowField,(wp.xz-fieldCenter)/512.+.5).r;
        if(moon>.5)shade=(vec3(.17,.23,.30)*sky+vec3(.24,.32,.40)*direct*lightInfo.x)*(1.-.23*mask.z)*mix(1.,relief,extent*.65);
        // Keep sky fill beneath overlapping crowns. Resolve shafts through
        // the same photographed ground cover on either side of a tile.
        float shelter=1.-localLight;
        float holes=clamp((pasture.a-.48)*.8+(forest.a-.5)*.64+(meadow.g-.32)*.31,-.5,.5);
        float occlusion=clamp(shelter*(1.-.74*holes*fade),0.,1.);
        vec3 blueSky=mix(vec3(.16,.25,.36),vec3(.37,.48,.62),moon);
        shade*=mix(vec3(1.),blueSky,occlusion);
        shade*=1.-.19*mask.x*(1.-smoothstep(.03,.34,sun.y));
        // The bank and cliff remain visible through the broad feather
        // into the fixed survey. This never alters the flight contact mesh.
        alpha+=alpha*(1.-alpha)*(.43+.53*mask.x)*extent;
        ${region==='winnipesaukee'?`
        // The summit has its own one-metre relief and registered granite.
        // Let the measured shelf receive the raking light between outcrops.
        float summit=1.-smoothstep(108.,158.,length(wp.xz-vec2(991.,7483.)));
        // Follow light across the scanned grain. A wide vein continues
        // across neighbouring tiles while the smaller grains fade by footprint.
        vec2 plane=mat2(.887,.461,-.461,.887)*wp.xz;
        vec2 jointUV=plane/vec2(34.,13.)+.035*rock.a;
        vec4 sheet=texture2D(rockMap,jointUV);
        float fissure=1.-smoothstep(.20,.47,.42*sheet.a+.58*rock.a);
        float vein=smoothstep(.38,.73,lum(sheet.rgb));
        float warmth=smoothstep(.015,.24,direct)*lightInfo.x;
        vec3 tint=mix(vec3(.79,.87,1.),vec3(1.19,1.02,.79),warmth);
        float strataLight=clamp(.77+.74*vein-.42*fissure+.72*sheet.a,.49,1.64);
        base*=mix(vec3(1.),tint*strataLight,summit*mask.x);
        // Preserve the survey between fissures while giving the lichen
        // and exposed rock enough relief to read in a moving low pass.
        alpha*=1.-(.26+.31*fissure)*summit*mask.x;`:''}
        ${region==='labrador'?`
        // Low hummocks and dry lichen share the underlying heath, including
        // the shadow of each surrounding spruce. Retain the gravel at water.
        float boreal=mask.z*(1.-mask.y)*(1.-mask.x);
        float matCover=smoothstep(.18,.53,.67*lum(pasture.rgb)+.33*lum(forest.rgb));
        vec3 moss=mix(vec3(.21,.26,.095),vec3(.59,.57,.35),matCover);
        base=mix(base,moss*clamp(.36+1.16*meadow.a+.36*(forest.a-.5),.51,1.48),boreal);
        alpha*=1.-.29*boreal;`:''}
        // Separate the colour of the substrate from the accumulated
        // highlights in the relief layers. Sample broad bedding along the
        // regional strike and finer chips across it, both in world metres.
        vec2 course=field+vec2(.18,-.45)*wp.y+1.6*(pasture.ag-.5);
        vec4 bedPhoto=texture2D(rockMap,course/vec2(25.,10.));
        vec4 chip=texture2D(rockMap,mat2(.8,.6,-.6,.8)*fineField/4.2);
        float crack=1.-smoothstep(.21,.49,.63*bedPhoto.a+.37*primary.a);
        float embedded=clamp(mask.x+.26*(1.-n.y),0.,1.);
        vec3 slabColor=dyed(mix(bedPhoto,chip,.38),rockTone,${means[stone]},.61);
        slabColor*=mix(vec3(1.07,1.02,.91),vec3(.48,.50,.53),crack);
        vec3 sward=dyed(closeCover,grassTone,${means[grass]},.61);
        // Long runs of grass bent across a slope. Vary the proportion of
        // green growth and standing straw over multiple metres.
        vec2 sweep=mat2(.89,.456,-.456,.89)*field+vec2(1.6*pasture.a,.47*meadow.a);
        // Filter along the bed, before the photograph offsets the stalks.
        vec2 lay=mat2(.89,.456,-.456,.89)*field/vec2(16.,4.3);
        vec4 swath=textureGrad(openMap,sweep/vec2(16.,4.3),dFdx(lay),dFdy(lay));
        float dry=smoothstep(.33,.68,.59*swath.a+.32*pasture.a+.24*hummock-.08);
        float stalk=clamp((.29+lum(swath.rgb))/(.29+${means[grass]}),.49,1.57);
        sward*=mix(${region==='swiss'?'vec3(.50,.66,.34),vec3(1.50,1.20,.78)':'vec3(.49,.68,.56),vec3(1.44,1.23,.91)'},dry)*stalk;
        ${region==='lofoten'?'sward*=vec3(.74,.84,.94);':''}
        sward=mix(sward,dyed(forest,grassTone,${means[litter]},.51)*.73,mask.z);
        vec3 bedSoil=mix(sward,slabColor,embedded);
        vec3 fill=vec3(.59,.70,.87)*sky;
        vec3 bedBeam=${region==='swiss'?'vec3(1.29,1.14,.93)':'vec3(1.51,1.15,.80)'}*direct*lightInfo.x;
        vec3 daylight=(fill+bedBeam)*(1.-.23*mask.z)*mix(vec3(1.),blueSky,occlusion);
        vec3 surface=base*shade;
        float weight=(.70+.10*embedded)*extent*(1.-moon)*(1.-mask.y);
        alpha+=alpha*(1.-alpha)*turfWeight*extent*.81*(1.-moon);
        float peak=max(0.,lum(surface)-.40);
        surface=mix(surface,surface/(1.+1.78*peak),weight);
        surface=mix(surface,bedSoil*daylight,weight);
        // Keep pockets of needle litter and lichen visible through gaps
        // in the fern layer. The photographs stay registered to the slope.
        float floorWeight=bank*fade*extent*(1.-moon);
        float bedMoss=smoothstep(.29,.65,.40*forest.a+.38*meadow.a+.22*closeCover.a);
        vec3 matColor=mix(vec3(.34,.21,.11),vec3(.42,.53,.23),bedMoss);
        matColor*=clamp(.32+1.67*lum(forest.rgb)+.48*(closeCover.a-.5),.42,1.61);
        vec3 coolSky=vec3(.62,.71,.84)*sky*(.63+.37*localLight);
        surface=mix(surface,matColor*(coolSky+bedBeam*localLight),floorWeight*.85);
        alpha+=alpha*(1.-alpha)*floorWeight;
        // Resolve raking light in the surface photographs. Work in local
        // metres so that cracks stay put through a bank and across tiles.
        // A sloping projection keeps the bands legible on steep faces.
        vec2 strataUV=(field+vec2(.29,-.81)*wp.y+vec2(.71,-.38)*pasture.a)/vec2(8.1,3.9);
        vec2 leafUV=mat2(.89,.456,-.456,.89)*fineField/vec2(3.8,1.8);
        vec4 joint=texture2D(rockMap,strataUV);
        vec4 blade=texture2D(openMap,leafUV);
        vec2 strut=normalize(beam+vec2(.29,-.81)*sun.y+vec2(.001))/vec2(8.1,3.9);
        vec2 windrow=mat2(.89,.456,-.456,.89)*ray/vec2(3.8,1.8);
        float rim=texture2D(rockMap,strataUV+.092*strut).a;
        float back=texture2D(rockMap,strataUV-.092*strut).a;
        float crestShade=texture2D(rockMap,strataUV+.29*strut).a;
        float furrow=texture2D(openMap,leafUV+.058*windrow).a;
        float highSun=max(.0,sun.y);
        float shadowRock=smoothstep(.03,.21,max(rim-joint.a-.13*highSun,
                              crestShade-joint.a-.34*highSun));
        float shadowLeaf=smoothstep(.02,.20,furrow-blade.a-.17*highSun);
        float sunlit=smoothstep(.02,.48,direct)*lightInfo.x*localLight;
        float ridgeLight=clamp(1.+(back-rim)*2.4,.51,1.76)*(1.-.59*shadowRock);
        float grassLight=clamp(1.+(blade.a-furrow)*2.9,.60,1.65)*(1.-.48*shadowLeaf);
        float fissures=smoothstep(.20,.61,.71*joint.a+.29*bedPhoto.a);
        float leafHeight=smoothstep(.21,.65,.65*blade.a+.35*swath.a);
        float rockDetail=clamp(.34+.64*lum(joint.rgb)/${means[stone]}+.73*(fissures-.5),.42,1.69);
        float leafDetail=clamp(.32+.68*lum(blade.rgb)/${means[grass]}+.68*(leafHeight-.5),.47,1.55);
        vec3 mineral=mix(vec3(.64,.67,.72),vec3(1.33,1.25,1.12),fissures);
        vec3 blades=mix(vec3(.53,.72,.64),${region==='swiss'?'vec3(1.12,1.14,.90)':'vec3(1.36,1.14,.94)'},leafHeight);
        vec3 reliefColor=mix(blades*leafDetail*mix(1.,grassLight,sunlit),
                              mineral*rockDetail*mix(1.,ridgeLight,sunlit),embedded);
        float resolved=1.-smoothstep(.08,.58,length(fwidth(fineField)));
        float influence=resolved*(1.-mask.y)*(.68-.24*mask.z);
        surface*=mix(vec3(1.),reliefColor,influence);
        // On the open banks small stones collect in the depressions of
        // the terrace. Under canopy those pockets fill with roots and duff.
        // Follow the local height scan, including the upper shore, in metres.
        vec2 barUV=mat2(.92,.392,-.392,.92)*field;
        vec4 chips=texture2D(shingleMap,barUV/3.72+vec2(.3,.4));
        vec4 mulch=texture2D(litterMap,leafUV*.64+vec2(.24,.68));
        float fines=smoothstep(.24,.68,.49*gravel.a+.41*chips.a+.18*(.5-pasture.a));
        float grains=clamp(.33+.67*lum(chips.rgb)/.42+.62*(chips.a-.47),.42,1.57);
        float crumbs=clamp(.20+.83*lum(mulch.rgb)/${means[litter]}+.64*(mulch.a-.49),.37,1.65);
        float cushion=smoothstep(.25,.68,.53*pasture.a+.39*meadow.a+.38*(mulch.a-.44));
        vec3 fern=mix(${region==='swiss'?'vec3(.23,.232,.135)':'vec3(.31,.209,.114)'},grassTone*vec3(1.13,1.16,.84),cushion);
        vec3 dirt=fern*crumbs*mix(.61,1.28,leafHeight);
        vec3 drift=sandTone*mix(vec3(.53,.64,.73),vec3(1.08,1.01,.87),fines)*grains;
        // Silt darkens toward the wet edge. A grazing view picks up a
        // small sky reflection off the highest damp stones.
        float wetEdge=1.-smoothstep(.5,3.2,wp.y-waterline+.24*(gravel.a-.46));
        float reflected=pow(1.-clamp(dot(n,normalize(cameraPosition-wp)),0.,1.),3.);
        drift=mix(drift,drift*.64+vec3(.19,.27,.34)*reflected*chips.a,wetEdge);
        float forestBed=mask.z*(1.-mask.y)*(1.-embedded);
        float terrace=mask.y*(1.-.78*embedded);
        vec3 mantle=mix(dirt,drift,terrace);
        float diffuseSky=(.66+.29*n.y)*(.72+.28*localLight);
        vec3 bounced=vec3(.74,.84,.97)*diffuseSky;
        vec3 sunbeam=${region==='swiss'?'vec3(1.13,1.02,.83)':'vec3(1.23,.98,.66)'}*direct*lightInfo.x*localLight;
        vec3 irradiance=mix(bounced+sunbeam,vec3(.18,.32,.47)*diffuseSky+sunbeam*.23,moon);
        vec3 flood=mantle*irradiance;
        float broad=1.-smoothstep(.30,1.67,length(fwidth(field)));
        float bed=clamp(forestBed+.83*terrace,0.,1.)*broad;
        surface=mix(surface,flood,.83*bed);
        ${nightRock?`
        // Pools on the spray-wet granite reflect the same
        // panorama as the water. Sample blurred mip levels so individual
        // stars and the horizon seam cannot flash across a moving facet.
        vec3 eyeDir=normalize(cameraPosition-wp);
        vec3 stoneN=normalize(mix(normalize(smoothN),n,.66));
        vec3 skyRay=reflect(-eyeDir,stoneN);
        vec2 skyUV=vec2(.5+atan(skyRay.z,skyRay.x)*.15915494,
                        .5+asin(clamp(skyRay.y,0.,1.))*.31830989);
        float hollow=1.-smoothstep(.19,.67,.37*bedPhoto.a+.46*rock.a+.17*joint.a);
        float brine=1.-smoothstep(1.4,10.4,wp.y-waterline-1.8*hollow);
        float pool=smoothstep(.32,.71,.64*hollow+.36*(1.-chip.a)+.23*(.54-chips.a));
        float film=brine*(.07+.93*pool)*(1.-forestBed)*broad;
        vec3 reflectedSky=pow(textureLod(tideSky,skyUV,6.4-1.7*film).rgb,vec3(.4545));
        float skim=1.-max(0.,dot(stoneN,eyeDir));
        float silver=pow(clamp(dot(skyRay,sun),0.,1.),51.)*lightInfo.x;
        vec3 glimmer=reflectedSky*(.58+.51*skim*skim)+vec3(.31,.39,.49)*silver;
        vec3 blueRock=rockTone*vec3(.29,.40,.55)*rockDetail*(.34+.83*fissures);
        float flecks=clamp(.17+1.09*lum(chip.rgb)/${means[stone]}+.79*(chip.a-.57),.39,1.66);
        surface=mix(surface,blueRock,.42*embedded*broad)*mix(1.,flecks,.58*broad);
        surface=mix(surface,surface*.63+glimmer,film*localLight*smoothstep(-.02,.20,skyRay.y));` : ''}
        // Bare hillsides lose their shape when the short-wavelength
        // photographs are multiplied together. Separate exposed bedding,
        // debris in the seams and the strips of dry turf that grow between.
        vec2 bench=mat2(.946,.324,-.324,.946)*field;
        float benchHeight=.91*wp.y+.23*bench.x-.13*bench.y+.83*pasture.a;
        float seamWidth=max(.02,fwidth(benchHeight));
        float seam=abs(fract(benchHeight*.52)-.5)*1.92;
        float shelf=(1.-smoothstep(.04,.22+seamWidth,seam))*
                    (1.-smoothstep(.16,.57,seamWidth));
        float talus=smoothstep(.17,.75,.49*gravel.a+.42*(1.-bedPhoto.a)+.31*shelf);
        vec3 faceTone=rockTone*mix(vec3(.61,.65,.75),vec3(1.18,1.09,.98),fissures);
        vec3 finesTone=sandTone*mix(.56,1.31,fines)*grains;
        vec3 cliff=mix(faceTone*rockDetail,finesTone,.79*talus);
        cliff*=1.-.53*shelf*(1.-.62*talus);
        float strawPatch=smoothstep(.25,.72,.62*pasture.a+.29*swath.a+
                                   .42*(meadow.a-.42)+.29*(leafHeight-.44));
        vec3 turf=grassTone*mix(vec3(.46,.68,.48),${region==='swiss'?'vec3(.98,1.07,.72)':'vec3(1.48,1.23,.79)'},strawPatch);
        turf*=leafDetail*mix(.79,1.14,hummock);
        float outcrop=smoothstep(.17,.77,embedded+.54*(primary.a-.48)+.30*(joint.a-.54));
        ${region==='canyon'?`
        // Ochre cross beds and sand collect on different parts of the bench.
        outcrop=max(outcrop,smoothstep(.25,.61,.64*rock.a+.52*bedPhoto.a));
        turf=mix(vec3(.27,.134,.079),vec3(.69,.42,.25),strawPatch)*grains;
        cliff*=mix(vec3(.75,.53,.43),vec3(1.16,1.07,.86),fines);`:''}
        vec3 facets=mix(turf,cliff,outcrop);
        vec3 fieldSky=vec3(.68,.80,.99)*sky*(.65+.35*localLight);
        vec3 fieldSun=bedBeam*localLight*mix(grassLight,ridgeLight,outcrop);
        vec3 broken=facets*(fieldSky+fieldSun);
        // A nearby sunlit sandstone wall sends red light back into the
        // shaded bench. Keep the fraction of visible sky in the ledges.
        ${region==='canyon'?`
        vec3 reflectedBed=vec3(.35,.214,.133)*sky*(.68+.32*localLight);
        broken+=facets*reflectedBed*mix(.63,1.,n.y);
        broken*=vec3(1.18,.97,.83);`:''}
        ${region==='lofoten'?`
        // North-facing turf is cool. Hold colour on the edge turned
        // toward the low sun without brightening the whole hillside.
        broken*=mix(vec3(.76,.78,.88),vec3(.74,.71,.64),sunlit);
        broken/=1.+.89*max(.0,lum(broken)-.34);`:''}
        float openWeight=broad*(1.-mask.y)*(1.-mask.z)*(1.-moon);
        surface=mix(surface,broken,openWeight*.81);
        // The ground continues to show the ochre tips and dark root beds
        // between leaf clusters after individual leaves become subpixel.
        float growth=smoothstep(.19,.79,lightInfo.z+.23*(pasture.a-.5)+.31*(forest.a-.5));
        float tuftBed=(1.-smoothstep(.43,.95,embedded))*(1.-smoothstep(.31,.94,mask.y));
        float rootZone=smoothstep(.23,.46,mask.w)*tuftBed*(1.-.65*moon);
        vec3 leanSoil=mix(${region==='swiss'?'vec3(1.02,1.04,.86)':'vec3(1.19,1.065,.85)'},vec3(.62,.82,.76),growth);
        vec3 bedLight=leanSoil*mix(.76,1.27,leafHeight);
        surface*=mix(vec3(1.),bedLight,.85*rootZone);
        alpha+=alpha*(1.-alpha)*rootZone*.57;
        // Dry straw on the high runs breaks into cool grass along the
        // hollows. Keep a broad layer beyond the last individual stems.
        float hay=broad*lightInfo.y*(1.-smoothstep(.08,.65,mask.y));
        hay*=(1.-smoothstep(.15,.74,embedded))*smoothstep(.24,.41,mask.w)*(1.-moon);
        float meadowWet=smoothstep(.28,.89,lightInfo.z+.26*(pasture.a-.5)+.21*(swath.a-.43));
        vec3 stems=mix(grassTone*${region==='swiss'?'vec3(1.04,1.12,.80)':'vec3(1.51,1.20,.85)'},grassTone*vec3(.65,.89,.58),meadowWet);
        float thatch=clamp(.69+.42*stalk+.43*(leafHeight-.5)+.31*(hummock-.5),.58,1.34);
        vec3 sunwardGrass=stems*thatch*(fieldSky+fieldSun*.72);
        sunwardGrass*=mix(.81,1.05,lightInfo.z);
        surface=mix(surface,sunwardGrass,.67*hay);
        ${region==='canyon'?`
        // Sandstone beds dip across one another. Trace them through the
        // bank in world metres so that the lines stay on the same ledge.
        float dip=.167*bench.x-.11*bench.y+1.32*sin(.089*bench.x+.04*bench.y);
        float heightBand=wp.y+.041*bench.y+.49*(pasture.a-.48);
        float roll=sin(1.13*heightBand+.39*dip);
        float beds=heightBand+.46*roll+dip+.11*(joint.a-.53);
        float bedWidth=max(.001,fwidth(beds));
        float band=cos(6.13*beds+.68*sin(2.71*beds));
        float lamina=cos(17.91*beds+band*.7)*(1.-smoothstep(.048,.155,bedWidth));
        float rib=band*(1.-smoothstep(.16,.55,bedWidth));
        float exposedBand=smoothstep(.14,.89,roll+.32*(bedPhoto.a-.5)+.23*rib);
        float calcite=smoothstep(.63,.92,rib+.26*(chips.a-.5));
        float undercut=smoothstep(.24,.86,roll)*smoothstep(.14,.91,-rib);
        float rust=smoothstep(.21,.74,.47*rock.a+.42*pasture.a-.27*roll);
        vec3 oxide=mix(vec3(.44,.174,.092),vec3(.79,.412,.197),rust);
        vec3 buff=mix(vec3(.81,.50,.267),vec3(.95,.692,.37),fines);
        vec3 stoneAlbedo=mix(oxide,buff,.85*exposedBand+.14*calcite);
        float ridges=(1.+.195*rib+.09*lamina)*(1.-.39*undercut);
        float pits=mix(.62,1.19,fissures)*mix(.53,1.07,1.-crack);
        float abrasion=clamp(-.06+.36*rockDetail+.29*grains+.23*strata+.42*chip.a,.48,1.35);
        vec3 reflectedLight=vec3(.50,.206,.094)*sky*(.67+.33*localLight);
        vec3 irradiated=stoneAlbedo*(fieldSky+fieldSun+reflectedLight);
        irradiated/=1.+1.26*max(0.,irradiated.r-.59);
        vec3 ledgeLight=irradiated*ridges*pits*abrasion;
        surface=mix(surface,ledgeLight,broad*(1.-mask.y)*(1.-.74*mask.z)*.83);
        `:''}
        // At the water's edge gravel dries on the high bars first.
        // Follow elevation, with broken runnels in the scanned depressions.
        float rimHeight=wp.y-waterline;
        vec2 gravelRun=barUV+vec2(.23,-.17)*pasture.a;
        vec2 barDx=dFdx(gravelRun)/5.2,barDy=dFdy(gravelRun)/5.2;
        // The reach of the wash fades out before the branch. Use explicit
        // gradients so the last lit fragments retain the same mip level.
        if(rimHeight<14. && broad>0. && mask.z<1.){
          vec4 stones=textureGrad(shingleMap,gravelRun/5.2,barDx,barDy);
          float hollows=.51*(1.-bedPhoto.a)+.24*(1.-pasture.a)+.25*(1.-gravel.a);
          float edgeLine=rimHeight+3.7*(.51-hollows)+.49*(stones.a-.5);
          float drainage=smoothstep(.34,.65,hollows+.14*(.5-rock.a));
          float closeBank=(1.-smoothstep(3.7,14.,rimHeight))*broad*(1.-mask.z);
          float damp=1.-smoothstep(.93,4.76,edgeLine);
          float dryBank=smoothstep(.28,.61,stones.a);
          float bankLight=clamp(.42+lum(stones.rgb)*1.18+.48*(dryBank-.5),.26,1.6);
          float sortedStone=smoothstep(.28,.71,.42*pasture.a+.43*gravel.a+.31*(1.-rock.a));
          vec3 pebble=mix(rockTone*vec3(.65,.68,.72),sandTone*vec3(1.27,1.18,1.02),sortedStone);
          vec3 washed=pebble*bankLight*mix(.67,1.17,fines)*irradiance;
          float bankExtent=closeBank*(1.-.76*embedded);
          surface=mix(surface,washed,bankExtent*(.26+.54*sortedStone)*(1.-moon)*mask.y);
          vec3 toEye=normalize(cameraPosition-wp);
          vec3 polish=normalize(mix(n,vec3(0.,1.,0.),.72*drainage));
          vec3 bouncedRay=reflect(-toEye,polish);
          float bankSheen=.16+.84*pow(1.-clamp(dot(polish,toEye),0.,1.),3.);
          float gleam=pow(clamp(dot(bouncedRay,sun),0.,1.),32.)*lightInfo.x;
          vec3 bankSky=mix(vec3(.49,.67,.86),vec3(.98,.89,.75),1.-smoothstep(.0,.46,bouncedRay.y));
          ${nightRock?`bankSky=reflectedSky*vec3(.93,1.36,1.58);`:''}
          float moisture=clamp(.18+.94*drainage+.38*damp-.22*dryBank,0.,1.);
          float bankWet=closeBank*moisture*smoothstep(.28,.79,polish.y);
          vec3 mirrorGlaze=(bankSky*bankSheen+vec3(.61,.54,.43)*gleam*(1.-.85*moon))*smoothstep(-.07,.17,bouncedRay.y);
          vec3 wetStone=surface*vec3(.44,.49,.57)+mirrorGlaze*(.30+.52*drainage)*localLight;
          surface=mix(surface,wetStone,bankWet*(.35+.61*damp));
          alpha+=alpha*(1.-alpha)*closeBank*.62;
          ${nightRock?`
          // Only level depressions return the brightest colour of the night sky.
          vec3 flatRay=reflect(-toEye,normalize(mix(n,vec3(0.,1.,0.),.86)));
          vec2 poolUV=vec2(.5+atan(flatRay.z,flatRay.x)*.15915494,.5+asin(clamp(flatRay.y,0.,1.))*.31830989);
          vec3 skyPool=pow(textureLod(tideSky,poolUV,4.5).rgb,vec3(.4545));
          float mirrorPool=smoothstep(.39,.59,hollows+.19*(.5-chip.a))*smoothstep(.64,.94,smoothN.y);
          vec3 mineralFace=surface*mix(.51,1.36,fissures)*mix(.64,1.15,bankLight);
          vec3 wetFace=mineralFace*.38+skyPool*vec3(.78,1.14,1.33)*(.52+.59*skim)*(.55+.45*localLight);
          surface=mix(surface,mix(mineralFace,wetFace,mirrorPool),closeBank*.91);`:''}
        }
        // Preserve a single scan's joints through the close flight. Use
        // the slope to decide which section of the stone is visible. A
        // ground projection alone stretches at a cliff edge.
        float coverFace=smoothstep(.14,.69,embedded)*(1.-.64*mask.y)*(1.-.61*mask.z)*broad;
        ${region==='canyon'?'coverFace=max(coverFace,broad*(1.-mask.y)*.84);':''}
        coverFace*=1.-.77*moon;
        coverFace*=1.-.47*lightInfo.y*(1.-smoothstep(.20,.62,mask.x));
        vec2 fold=vec2(.89*sin(.083*field.y)+.48*sin(.21*field.x),
                        .65*cos(.106*field.x)+.39*sin(.194*field.y));
        vec2 crestUV=(field+fold)/${(stone===10?29:stone===1?32:42).toFixed(1)};
        vec2 cutU=(vec2(field.y,-wp.y)+fold*.65)/vec2(29.,18.);
        vec2 cutV=(vec2(-field.x,-wp.y)+fold*.78)/vec2(31.,21.);
        vec2 lamp=vec2(dot(sun.xz,vec2(angle.x,-angle.y)),dot(sun.xz,vec2(angle.y,angle.x)));
        vec2 crestDx=dFdx(crestUV),crestDy=dFdy(crestUV);
        vec2 cutUDx=dFdx(cutU),cutUDy=dFdy(cutU);
        vec2 cutVDx=dFdx(cutV),cutVDy=dFdy(cutV);
        float fissureDepth=.5;
        vec3 plateReturn=surface;
        float exposedBed=0.;
        if(coverFace>.001){
          vec3 grade=normalize(smoothN);
          vec2 normalUV=vec2(dot(grade.xz,vec2(angle.x,-angle.y)),dot(grade.xz,vec2(angle.y,angle.x)));
          vec3 sideWeight=abs(vec3(normalUV.x,grade.y,normalUV.y));
          sideWeight*=sideWeight;sideWeight*=sideWeight;
          vec4 scanTop=textureGrad(rockMap,crestUV,crestDx,crestDy);
          vec4 scanU=textureGrad(rockMap,cutU,cutUDx,cutUDy);
          vec4 scanV=textureGrad(rockMap,cutV,cutVDx,cutVDy);
          // Let the raised side of a crack finish before the adjoining
          // plane takes over, keeping the transition continuous in motion.
          vec3 depthBias=vec3(scanU.a,scanTop.a,scanV.a);
          sideWeight*=.24+1.97*depthBias*depthBias;
          sideWeight/=max(.01,dot(sideWeight,vec3(1.)));
          vec4 bluff=scanTop*sideWeight.y+scanU*sideWeight.x+scanV*sideWeight.z;
          // Follow a ray over the same height samples as the colour. Each
          // axis gets a different projection of the sun in metres. The
          // second test catches lips beyond the immediate fracture.
          vec2 alongTop=lamp/${(stone===10?29:stone===1?32:42).toFixed(1)};
          vec2 alongU=vec2(lamp.y,-sun.y)/vec2(29.,18.);
          vec2 alongV=vec2(-lamp.x,-sun.y)/vec2(31.,21.);
          float lead=sideWeight.y*textureGrad(rockMap,crestUV+.21*alongTop,crestDx,crestDy).a+
                     sideWeight.x*textureGrad(rockMap,cutU+.21*alongU,cutUDx,cutUDy).a+
                     sideWeight.z*textureGrad(rockMap,cutV+.21*alongV,cutVDx,cutVDy).a;
          float farLip=sideWeight.y*textureGrad(rockMap,crestUV+.68*alongTop,crestDx,crestDy).a+
                       sideWeight.x*textureGrad(rockMap,cutU+.68*alongU,cutUDx,cutUDy).a+
                       sideWeight.z*textureGrad(rockMap,cutV+.68*alongV,cutVDx,cutVDy).a;
          fissureDepth=smoothstep(.14,.82,bluff.a);
          float valueRatio=clamp(lum(bluff.rgb)/${means[stone]},.25,1.89);
          float sunFace=dot(grade,sun);
          float rake=smoothstep(-.09,.44,sunFace);
          float fall=max(lead-.28*max(.0,sunFace),farLip-.86*max(.0,sunFace))-bluff.a;
          float litSlab=1.-.81*smoothstep(.022,.24,fall);
          float faceSlope=clamp(sunFace+1.46*(bluff.a-lead),0.,1.);
          vec3 paleLight=vec3(.49,.61,.80)*(.53+.49*max(0.,grade.y));
          paleLight*=mix(.61,1.19,fissureDepth);
          vec3 warm=vec3(1.33,1.08,.80)*rake*lightInfo.x*(.17+1.09*faceSlope)*litSlab;
          paleLight=(paleLight+warm)*mix(vec3(.34,.46,.58),vec3(1.),localLight);
          paleLight=mix(paleLight,vec3(.17,.28,.39)*(.43+.5*grade.y),moon);
          vec3 strataColor=mix(rockTone*valueRatio,bluff.rgb,.37);
          ${region==='canyon'?`
          // Sunlight from the opposite wall reaches the sandstone in shade.
          vec3 redBed=mix(vec3(.54,.23,.129),vec3(.93,.527,.283),fissureDepth);
          strataColor=mix(redBed,stoneAlbedo,.58)*valueRatio*(.88+.17*rib+.081*lamina);
          paleLight+=vec3(.67,.339,.161)*sky*(.59+.64*fissureDepth);`:''}
          vec3 crust=strataColor*paleLight*mix(.68,1.12,fissureDepth);
          float blot=clamp(.65+.42*grains+.44*(chips.a-.49),.52,1.27);
          crust*=mix(1.,blot,resolved);
          // A cool, diffuse granite face reflects the sky, even when the
          // sun is low on the fjord. Avoid a white patch on a bright slab.
          ${region==='lofoten'?`
          crust*=vec3(.65,.73,.78);
          crust/=1.+1.36*max(0.,lum(crust)-.25);`:''}
          float shoulderLight=clamp(lum(crust),.0,1.);
          crust/=1.+max(.0,shoulderLight-.48)*.88;
          ${region==='canyon'||region==='lofoten'||nightRock?`
          // A sharp lip blocks light from one side but still sees the
          // sky overhead. Compare two lengths of the same sunward ray.
          // Preserve the projected scale up steep faces and over level tops.
          float macroRim=clamp((bluff.a-farLip)*2.23,-.68,.57);
          float microRim=clamp((bluff.a-lead)*3.51,-.64,.49);
          float highlight=clamp(.48+.43*macroRim+microRim,.04,.95);
          float vent=smoothstep(.17,.85,.69*bluff.a+.28*pasture.a+.14*gravel.a);
          float edge=clamp(.53+.61*macroRim+.72*microRim,0.,1.);
          float glaze=clamp(.49+.51*valueRatio+.23*(depthBias.y-.5),.39,1.43);
          vec3 slabDay=vec3(.45,.57,.75)*(.47+.53*grade.y)*(.51+.49*localLight);
          slabDay+=vec3(1.18,.94,.78)*rake*lightInfo.x*litSlab*localLight*(.28+1.29*highlight);
          vec3 rockBody=mix(vec3(.22,.245,.26),vec3(.54,.54,.49),vent);
          ${region==='canyon'?`
          // Pale windblown sand gathers below an iron-rich ledge. Break
          // the bed into patches with the photographed grains in the scan.
          float dune=smoothstep(.28,.73,.27*pasture.a+.54*joint.a+.32*gravel.a);
          float quartz=smoothstep(.19,.92,.27*exposedBand+.32*fines+.58*dune);
          vec3 ferricBed=mix(vec3(.48,.165,.081),vec3(.95,.62,.37),quartz);
          rockBody=ferricBed*(.79+.36*vent+.27*rib+.13*lamina);
          rockBody*=mix(.62,1.29,smoothstep(.04,.93,grains));
          slabDay+=vec3(.54,.24,.13)*sky*(.69+.38*vent);
          slabDay*=vec3(1.37,1.19,.94);
          rockBody*=clamp(1.+.98*(glaze-.81)+.42*(gravel.a-.47),.46,1.43);`:''}
          ${nightRock?`
          vec3 glint=reflectedSky*vec3(.53,.86,1.05)*(.41+.62*skim);
          slabDay=vec3(.28,.46,.69)*(.52+.92*highlight)+glint*(.31+.69*edge);
          rockBody=mix(vec3(.27,.30,.34),vec3(.57,.62,.71),vent);`:''}
          plateReturn=slabDay*rockBody*glaze*(.49+edge);
          plateReturn/=1.+1.55*max(.0,lum(plateReturn)-.42);
          exposedBed=smoothstep(.16,.72,mask.x)*(1.-smoothstep(.16,.73,mask.z));
          exposedBed*=broad*(1.-.68*smoothstep(.66,1.,mask.y));
          exposedBed*=smoothstep(.001,.035,coverFace);`:''}
          surface=mix(surface,crust,.94*coverFace);
          alpha+=alpha*(1.-alpha)*coverFace*.92;
        }
        // Resolve the height scan on upward-facing rock. The flank of a
        // ledge keeps the vertical projection from the cliff pass.
        {
          float outcrop=${region==='canyon'?'1.-.77*mask.y':nightRock?'.68+.32*embedded':'smoothstep(.21,.75,embedded)*(1.-.80*mask.y)'};
          vec2 bedding=field+vec2(.079,-.11)*wp.y+.38*fold;
          vec2 stoneUVLocal=bedding/vec2(${region==='canyon'?'14.,10.5':nightRock?'20.,13.':'31.,22.'});
          vec2 tx=dFdx(stoneUVLocal),ty=dFdy(stoneUVLocal);
          float width=max(length(tx),length(ty));
          float slabWeight=outcrop*smoothstep(.58,.93,smoothN.y)*(1.-.85*mask.z)*(1.-smoothstep(.016,.072,width));
          if(slabWeight>.004){
            vec2 axis=normalize(lamp+vec2(.001));
            vec2 reach=axis*max(.008,width*.69);
            vec4 sampleRock=textureGrad(rockMap,stoneUVLocal,tx,ty);
            vec4 upper=textureGrad(rockMap,stoneUVLocal+reach,tx,ty);
            vec4 lower=textureGrad(rockMap,stoneUVLocal-reach,tx,ty);
            vec4 head=textureGrad(rockMap,stoneUVLocal+3.4*reach,tx,ty);
            float exposure=clamp(.48+2.6*(lower.a-upper.a),.03,.97);
            float gap=max(upper.a-.024,head.a-.096)-sampleRock.a;
            float flank=clamp(.47+2.5*(sampleRock.a-.5*(lower.a+upper.a)),.0,1.);
            float bounce=smoothstep(.03,.67,sampleRock.a);
            float directSky=1.-smoothstep(.015,.22,gap);
            float ratio=clamp(lum(sampleRock.rgb)/${means[stone]},.21,1.75);
            vec3 pigment=rockTone*ratio;
            vec3 soft=vec3(.48,.61,.73)*(.54+.55*sky)*(.49+.54*bounce);
            vec3 hot=vec3(1.18,.94,.72)*max(.0,dot(smoothN,sun))*lightInfo.x*directSky;
            vec3 mineralLight=(soft+hot*(.21+1.41*exposure))*mix(.56,1.,localLight);
            ${region==='canyon'?`
            pigment=mix(vec3(.52,.189,.096),vec3(.95,.584,.36),bounce)*ratio;
            mineralLight+=vec3(.49,.26,.105)*sky*(.34+.66*directSky);
            mineralLight*=vec3(1.38,.98,.72)*(.71+.66*rust+.24*rib+.095*lamina);`:''}
            ${nightRock?`
            pigment=mix(vec3(.29,.33,.42),vec3(.62,.61,.58),bounce)*ratio;
            mineralLight=vec3(.21,.33,.47)*(.47+1.08*exposure)*(.35+.96*directSky);
            mineralLight+=reflectedSky*vec3(.48,.71,.90)*(.12+1.18*flank);`:''}
            vec3 stoneFace=pigment*mineralLight*(.56+.82*flank);
            ${region==='canyon'?`
            // Bands of loose sand gather beside the windward lips. Let
            // the cracks in the colour photograph darken the recesses.
            float patina=clamp(2.09*ratio-1.08,.13,1.);
            float sand=clamp(.22+.62*bounce+.21*grains,.0,1.);
            vec3 iron=mix(vec3(.65,.29,.17),vec3(.96,.69,.44),sand);
            stoneFace*=mix(vec3(.48,.57,.71),vec3(1.33,1.19,1.13),patina);
            stoneFace+=iron*directSky*sky*(.08+.21*flank)*patina;
            float ridgeTint=smoothstep(.18,.62,rock.a);
            stoneFace*=mix(vec3(.69,.74,.81),vec3(1.29,1.21,1.04),ridgeTint);
            stoneFace*=clamp(.63+.39*grains+.37*(primary.a-.47),.61,1.29);`:''}
            ${nightRock?`
            // Cool grazing light on the edge of a damp slab.
            float rim=smoothstep(.53,.82,flank)*directSky;
            vec3 silica=reflectedSky*vec3(.37,.83,.94)*(.13+.87*skim);
            vec3 seal=surface*mix(vec3(.54,.62,.69),vec3(1.29,1.21,1.16),bounce);
            stoneFace=mix(seal,stoneFace,.30)+rim*silica;
            stoneFace*=clamp(.40+.54*ratio+.27*flank,.44,1.37);`:''}
            stoneFace/=1.+max(.0,lum(stoneFace)-.51)*1.21;
            surface=mix(surface,stoneFace,slabWeight*${nightRock?'.81':region==='canyon'?'.68':'.64'});
          }
        }
        // The wet margin runs down into small connected hollows. Exposed
        // bars are lighter, while the coarser stones sit on pockets of sand.
        vec2 shingleUV=barUV/vec2(5.70,4.65)+fold*.20;
        vec2 shingleX=dFdx(shingleUV),shingleY=dFdy(shingleUV);
        float washShare=mask.y*(1.-.82*mask.z)*(1.-.72*embedded)*broad;
        if(washShare>.01){
          vec4 bars=textureGrad(shingleMap,shingleUV,shingleX,shingleY);
          float nose=textureGrad(shingleMap,shingleUV+.029*lamp,shingleX,shingleY).a;
          float ditch=.28*(pasture.a-.48)+.39*(gravel.a-.50)+.36*(forest.a-.5);
          float waterMargin=rimHeight+4.45*ditch+.54*(bars.a-.55);
          float brine=1.-smoothstep(.15,1.52,waterMargin);
          float coarse=smoothstep(-.18,.095,ditch+.31*(chips.a-.47));
          float bank=clamp(1.+(bars.a-nose)*2.08,.45,1.46);
          vec3 pebble=bars.rgb*mix(vec3(.70,.82,.96),vec3(1.21,1.12,.97),coarse);
          vec3 till=rockTone*vec3(.93,.87,.78)*(.71+.51*gravel.a);
          vec3 beach=mix(till,pebble*bank,.44+.53*coarse);
          vec3 gravelLight=beach*irradiance*(.71+.29*localLight);
          vec3 waterSky=vec3(.116,.171,.217)*(.5+.5*reflected)*localLight;
          gravelLight=mix(gravelLight,gravelLight*vec3(.29,.41,.48)+waterSky,brine);
          surface=mix(surface,gravelLight,.65*washShare*(1.-moon));
        }
        ${region==='swiss'||region==='alaska'?`
        // Glacial till grades from pale rock flour in the hollows to
        // coarse, dry cobbles on the old beach ridges. Trace the bars
        // along contours, following the original survey down to the lake.
        {
          float fan=mask.y*(1.-mask.z)*smoothstep(.51,.93,smoothN.y)*broad;
          vec2 fanUV=(barUV+.26*fold)/vec2(5.9,5.7);
          vec2 dx=dFdx(fanUV),dy=dFdy(fanUV);
          float span=max(length(dx),length(dy));
          float run=rimHeight+.41*(gravel.a-.50)+.65*(pasture.a-.4);
          float thickness=length(vec2(dFdx(run),dFdy(run)));
          if(fan>.005){
            vec4 cobble=textureGrad(shingleMap,fanUV,dx,dy);
            vec2 lampRay=normalize(lamp+vec2(.001))*max(.013,.87*span);
            float lift=textureGrad(shingleMap,fanUV+lampRay,dx,dy).a;
            float toe=textureGrad(shingleMap,fanUV-lampRay,dx,dy).a;
            float dissolved=1.-smoothstep(.09,.53,thickness);
            float terrace=.5+.5*dissolved*sin(run*3.1+.93*sin(.62*run));
            float channel=smoothstep(.21,.64,.38*terrace+.52*pasture.a+.56*(gravel.a-.46));
            float grit=clamp(.36+.68*lum(chips.rgb)/.44+.64*(chips.a-.53),.53,1.49);
            vec3 dust=mix(${region==='swiss'?'vec3(.30,.29,.27)':'vec3(.34,.27,.17)'},${region==='swiss'?'vec3(.68,.67,.62)':'vec3(.88,.76,.49)'},gravel.a)*grit;
            float face=clamp(.55+1.41*(toe-lift),.09,.94);
            float lee=1.-smoothstep(.023,.51,lift-cobble.a);
            vec3 block=cobble.rgb*(.28+.96*face+.21*lee)*(.52+.93*cobble.a);
            float dry=smoothstep(.4,2.8,run+.36*(cobble.a-.45));
            vec3 gravelBed=mix(dust,block,(.05+.94*channel)*(1.-smoothstep(.026,.088,span)));
            vec3 sunPatch=vec3(1.03,.89,.67)*lightInfo.x*direct*(.18+.82*lee);
            vec3 overcast=vec3(.51,.67,.81)*sky*(.68+.32*smoothN.y);
            vec3 sorted=gravelBed*(overcast+sunPatch)*(.57+.43*localLight);
            sorted=mix(sorted*vec3(.42,.56,.64)+vec3(.056,.13,.16)*reflected,sorted,dry);
            surface=mix(surface,sorted,fan*(.28+.57*channel));
          }
        }`:''}
        ${region!=='canyon'?`
        // The first plants to hold on an open slope gather in the lee
        // of rock. Sample a continuous patch of meadow across each hollow.
        float clump=smoothstep(.16,.81,.63*pasture.a+.29*meadow.a+.26*growth-.19*mix(.5,fissureDepth,smoothstep(.001,.16,coverFace)));
        float gaps=(1.-smoothstep(.35,.78,embedded))*(1.-.78*mask.y)*(1.-mask.z)*broad;
        vec3 lateGrass=mix(${region==='swiss'?'vec3(.96,.98,.66)':'vec3(1.18,.93,.63)'},vec3(.68,.85,.58),clump);
        vec3 strawBed=grassTone*lateGrass*clamp(.4+lum(swath.rgb)*1.74+.43*leafHeight,.46,1.4);
        vec3 bladesSun=strawBed*(fieldSky+fieldSun*.76);
        surface=mix(surface,bladesSun,gaps*.36*(1.-moon));
        `:''}
        ${nightRock?`
        // Low ledges collect shallow salt pools between fractures. The
        // free surface is level even when the surrounding stone tilts.
        float terraceWet=(1.-smoothstep(.94,4.85,rimHeight))*broad*mask.y*(1.-mask.z);
        float pondBase=.54*joint.a+.24*primary.a+.22*chip.a;
        float pond=smoothstep(.51,.60,1.-pondBase+.11*(.5-chips.a))*smoothstep(.88,.991,smoothN.y);
        float sill=4.*pond*(1.-pond);
        vec3 waterRay=reflect(-eyeDir,vec3(0.,1.,0.));
        vec2 waterUV=vec2(.5+atan(waterRay.z,waterRay.x)*.15915494,.5+asin(clamp(waterRay.y,0.,1.))*.31830989);
        vec3 northern=pow(textureLod(tideSky,waterUV,3.4).rgb,vec3(.4545));
        vec3 wetRock=mix(surface*vec3(.49,.53,.67),surface*vec3(1.37,1.14,1.09),smoothstep(.35,.67,pondBase));
        float grazing=pow(1.-clamp(eyeDir.y,0.,1.),3.);
        vec3 tidePool=wetRock*.39+northern*vec3(.93,1.51,1.44)*(.68+1.64*grazing);
        // A thin wet rim catches the low light around the puddle.
        vec3 filmEdge=northern*vec3(.38,.57,.61)*sill*(.18+.82*grazing);
        surface=mix(surface,mix(wetRock,tidePool,pond)+filmEdge,terraceWet);
        `:''}
        ${region!=='canyon'&&region!=='acadia'?`
        // The matted needle bed follows breaks in the canopy. Damp,
        // sheltered hollows carry moss while dry rises expose last year's litter.
        float leafZone=forestBed*broad;
        float hollowBed=.46*forest.a+.21*meadow.a+.33*pasture.a;
        float shaded=1.-localLight;
        float mossLine=smoothstep(.341,.53,hollowBed+.06*shaded+.09*(growth-.51));
        float tufts=clamp(.64+1.26*(closeCover.a-.4)+.56*(blade.a-.46),.24,1.32);
        vec3 lichens=mix(vec3(.23,.25,.123),vec3(.59,.65,.246),tufts*.72);
        vec3 mat=mix(vec3(.28,.17,.087),vec3(.75,.54,.24),smoothstep(.17,.56,forest.a));
        vec3 coverBed=mix(mat,lichens,mossLine);
        coverBed*=clamp(.58+.36*leafHeight+.98*(lum(forest.rgb)-.23)+.42*tufts,.34,1.41);
        vec3 skyFill=vec3(.54,.66,.75)*sky*mix(.66,1.,localLight);
        vec3 woodSun=vec3(1.39,1.03,.61)*lightInfo.x*direct*localLight*grassLight;
        surface=mix(surface,coverBed*(skyFill+woodSun),.68*leafZone);
        `:''}

        ${region==='canyon'||region==='lofoten'||nightRock?`
        plateReturn*=mix(.86,1.19,fissureDepth);
        ${region==='canyon'?`
        // Windblown fines soften dark joints on the upper shelf.
        float sandFill=smoothstep(.18,.66,.64*gravel.a+.41*grains);
        vec3 sandLight=mix(vec3(.44,.203,.089),vec3(.83,.52,.31),sandFill);
        float ripple=clamp(lum(fleck.rgb)/${means[stone]},.44,1.54);
        vec3 slipFace=sandLight*(.36+.35*sky)*ripple*(.81+.22*rib+.17*lamina);
        plateReturn=mix(plateReturn,slipFace,.54*sky);
        // Iron oxide clings to the rough sheltered side of a
        // cross-bed. The exposed tops bleach to a warm buff.
        float trace=wp.y+.126*field.x-.045*field.y+.33*rock.a+.18*joint.a;
        float brush=sin(4.09*trace+.96*sin(1.87*trace));
        float thick=1.-smoothstep(.15,.64,fwidth(trace));
        float sandTop=clamp(.09+.47*bedSky.y+.38*sandFill+.29*brush*thick,0.,1.);
        vec3 veneer=mix(vec3(.39,.154,.082),vec3(.94,.61,.36),sandTop);
        float rough=clamp(.52*(lum(rock.rgb)/.60)+.38*grains+.39*(gravel.a-.37),.44,1.63);
        veneer*=rough*(.63+.32*sky)*(.63+.47*fissureDepth);
        plateReturn=mix(plateReturn,veneer,.56);
        exposedBed=max(exposedBed,broad*(1.-mask.y)*.90);`:''}
        surface=mix(surface,plateReturn,exposedBed*${region==='canyon'?'.68':nightRock?'.14':'.38'});
        alpha+=alpha*(1.-alpha)*exposedBed*.52;`:''}
        // Light from an open sky spills over the crest into a groove.
        // Blend out before the outermost ring of terrain can enter view.
        float cavity=1.-bedSky.x;
        float ridgeExposure=bedSky.y-.5;
        float catchLight=(1.-smoothstep(107.,142.,distanceToEagle))*smoothstep(.09,.39,mask.w);
        vec3 narrowing=mix(vec3(1.),vec3(.58,.64,.73),cavity);
        vec3 flare=mix(vec3(.78,.92,1.14),${region==='swiss'?'vec3(1.07,1.04,.94)':'vec3(1.19,1.06,.83)'},bedSky.y);
        // Soften very deep seams where the underlying scan has
        // already recorded a shadow. Keep the fine grain on sunlit rock.
        float chiselled=clamp(.55*(grains-1.)+.33*(fissureDepth-.5),-.36,.36);
        float incident=clamp(1.07*ridgeExposure-.14*cavity+chiselled*abs(ridgeExposure),-.57,.39);
        vec3 weathered=surface*exp2(1.59*incident)*narrowing*flare;
        weathered+=rockTone*vec3(.087,.068,.052)*cavity*(1.-moon);
        weathered/=1.+max(.0,lum(weathered)-.52)*.7;
        surface=mix(surface,weathered,catchLight*(.64+.29*mask.x));
        // On dry ground, sand settles in hollows and angular chips
        // stand out along exposed edges. The two scales come from the
        // existing filtered colour and height scans. Keep water and dense
        // vegetation clear and let the footprint remove unresolved grain.
        float dryGround=catchLight*(1.-mask.z)*(1.-.69*mask.y)*(.17+.83*embedded);
        dryGround*=1.-.81*lightInfo.y;
        float faceGrain=clamp(lum(chip.rgb)/${means[stone]},.31,1.72);
        float split=clamp(1.19*(grains-.96)+.71*(faceGrain-.94)+.92*(chip.a-.5),-.91,.81);
        float fineStone=1.-smoothstep(.043,.26,length(fwidth(fineField/4.2)));
        float polish=mix(1.07,.61,cavity);
        vec3 lightGrain=mix(vec3(.77,.84,.97),vec3(1.17,1.09,.87),smoothstep(-.7,.79,split));
        vec3 gravelTone=surface*exp2(split*polish)*lightGrain;
        float rolloff=1.-.77*smoothstep(.28,.67,lum(surface));
        surface=mix(surface,gravelTone,dryGround*fineStone*rolloff*.79);
        // Couple the light on the fine gravel and the leaning grass to
        // the relief of the whole bank. The light side of a projecting
        // slab picks up sky. Lower bedding lies in its lee.
        float overlap=smoothstep(.04,.49,primary.a-bedPhoto.a);
        float overhang=smoothstep(.04,.44,bedPhoto.a-primary.a);
        float crevice=clamp(.76*ledge+.43*crack+.56*overlap,.0,1.);
        float topFace=clamp(.55*ridgeExposure+.35*overhang+.40*fissureDepth+.21*faceGrain,.0,1.);
        float bankLight=(.34+.66*localLight)*(.41+.59*openLight);
        float reliefStops=topFace*(.35+.94*bankLight)-1.27*crevice-.27;
        float grassStops=clamp((.58*litter+.42*stalk-.91)*1.58+.84*sunPatch,-.94,.74);
        float materialLight=mix(grassStops,reliefStops,embedded);
        vec3 occlusionHue=mix(${region==='swiss'?'vec3(1.07,1.02,.90)':'vec3(1.19,1.,.68)'},vec3(1.08,1.,.77),embedded);
        float reachLight=catchLight*(1.-.91*mask.y)*(1.-.75*moon);
        surface*=exp2(occlusionHue*materialLight*reachLight*(.63+.37*rolloff));
        ${localStone&&nightRock?`
        // Baker Island. Sample the same granite swatches as the survey
        // below. Keep the wet joints in the granite and the reflection
        // on the almost level water that collects between the slabs.
        vec2 margin=min(wp.xz-vec2(-563.,9166.),vec2(-382.,9254.)-wp.xz);
        float dance=smoothstep(1.,8.,min(margin.x,margin.y))*catchLight;
        if(dance>.001){
          mat2 strike=mat2(.885,.466,-.466,.885);
          vec2 shelf=strike*(wp.xz-vec2(-460.,9210.));
          vec2 joints=shelf+vec2(.10,.08)*sin(shelf.yx*1.32)+.13*(primary.ag-.5);
          vec2 coarse=joints/vec2(12.3,8.4)+.17;
          vec2 micro=mat2(.71,.704,-.704,.71)*joints/vec2(3.13,5.61);
          vec3 blocks=textureGrad(localStone,vec2(.006,.009)+fract(coarse)*vec2(.488,.982),
            dFdx(shelf)*vec2(.040,.117),dFdy(shelf)*vec2(.040,.117)).rgb;
          vec3 salt=textureGrad(localStone,vec2(.754,.009)+fract(micro)*vec2(.242,.982),
            dFdx(micro)*vec2(.242,.982),dFdy(micro)*vec2(.242,.982)).rgb;
          float reflectance=clamp(.94+2.54*(lum(blocks)-.44)+1.26*(lum(salt)-.48),.38,1.51);
          float pooled=.49*primary.a+.36*bedPhoto.a+.15*joint.a;
          float cracks=1.-smoothstep(.18,.38,lum(blocks));
          float trough=clamp((.46-pooled)*2.97+cracks,.0,1.);
          float shelfLevel=smoothstep(.62,.98,smoothN.y);
          float wet=smoothstep(.25,.74,trough+.13*plateReturn.b)*shelfLevel;
          float edge=4.*wet*(1.-wet);
          vec3 granite=mix(vec3(.094,.144,.192),vec3(.35,.452,.553),.19+.64*shelfLevel);
          granite*=reflectance*(.59+.62*fissureDepth)*(.76+.26*bedSky.y);
          granite*=1.-.53*trough;
          vec3 mirrorLight=northern*vec3(1.07,1.62,1.48)*(.84+1.43*grazing);
          vec3 pools=mix(granite,granite*.21+mirrorLight,wet);
          pools+=vec3(.032,.079,.077)*edge;
          // Do not put the blue return on high, dry stone.
          float saltLine=1.-smoothstep(2.2,9.4,wp.y-waterline+1.3*pooled);
          float coolFilm=saltLine*shelfLevel;
          float glareCut=smoothstep(.78,.92,reflectance);
          granite*=.78+.34*glareCut;
          vec3 grainLight=(granite*.86+surface*.14)*(.69+.41*faceGrain);
          float crystals=clamp(.94*(faceGrain-.91)+.89*(lum(fleck.rgb)/${means[stone]}-.95),-.69,.80);
          vec3 exposed=mix(grainLight,pools,coolFilm);
          exposed*=exp2(crystals*(.86-.66*wet*coolFilm));
          surface=mix(surface,exposed,dance*.78);
        }
        `:''}
        ${region==='moosehead'?`
        alpha*=1.-smoothstep(.12,.30,1.-smoothN.y)*step(-1090.,wp.x)*step(wp.x,750.)*step(-2300.,wp.z)*step(wp.z,-40.);
        `:''}
        {
          // Two oblique joint sets split the exposed bed into plates.
          // Project the strike through the face in metres. On a steep
          // bank the height term keeps the joints from stretching uphill.
          vec2 planes=mat2(.884,.468,-.468,.884)*field+wp.y*vec2(.29,-.87);
          vec2 sunPlane=mat2(.884,.468,-.468,.884)*beam+sun.y*vec2(.29,-.87);
          vec2 metric=vec2(.76*planes.x+.26*planes.y,planes.y-.13*planes.x);
          vec2 fretting=vec2(primary.a-.43,bedPhoto.a-.47);
          vec2 crackLine=metric/vec2(4.96,2.83)+fretting*.074;
          // Long, straight runs with small offsets where the strike changes.
          vec2 offsets=abs(fract(.055*metric+.033*metric.yx)-.5);
          vec2 chips=abs(fract(.21*metric.yx-.027*metric)-.5);
          crackLine+=.73*offsets+.128*chips;
          vec2 lips=fract(crackLine+.5)-.5;
          // Fold only after taking the footprint of the supporting plane.
          vec2 spread=clamp(fwidth(metric),.006,.84);
          vec2 opening=vec2(.037,.027)+.053*abs(fretting);
          vec2 distJoint=lips*vec2(4.96,2.83);
          vec2 fissure=1.-smoothstep(opening*.16,opening+spread*.57,abs(distJoint));
          vec2 broken=smoothstep(vec2(.17),vec2(.65),vec2(primary.a,bedPhoto.a)+.18*sin(metric.yx*.61));
          vec2 caught=fissure*vec2(.16,.13)/(vec2(.16,.13)+spread)*(.19+.81*broken);
          vec2 facets=1.-smoothstep(vec2(.01),vec2(.16)+.52*spread,abs(distJoint));
          vec2 slopeLip=facets*distJoint/(vec2(.073)+spread)*broken;
          float skySide=dot(slopeLip,sunPlane*vec2(.77,.83)+vec2(.08,-.34));
          float stops=clamp(2.05*skySide-2.12*max(caught.x,caught.y),-1.91,1.05);
          float intact=catchLight*${region==='canyon'?"(1.-mask.z)*(.61+.39*embedded)":"smoothstep(.16,.81,embedded)"}*(1.-.64*mask.y);
          float edgeLight=.46+.54*openLight;
          float weathering=clamp(.34*(faceGrain-1.)+.79*(bedPhoto.a-.47),-.29,.39);
          surface*=exp2((stops*edgeLight+weathering)*intact*vec3(1.04,1.,.88));
        }
        {
          // Fine straw lies flat at the margins of wetter, taller
          // patches. Keep the same bed of stalks under the moving tips.
          float verge=lightInfo.y*catchLight*(1.-mask.z)*(1.-smoothstep(.16,.87,mask.y));
          verge*=1.-smoothstep(.28,.77,embedded);
          float growthBand=smoothstep(.19,.78,lightInfo.z+.31*(pasture.a-.48));
          float upright=smoothstep(.22,.78,.62*growthBand+.58*blade.a+.39*(swath.a-.46));
          float shafts=clamp(.18+.52*leafDetail+.43*stalk,.49,1.52);
          vec3 hayColour=mix(${region==='swiss'?'vec3(.34,.39,.17)':'vec3(.631,.474,.224)'},vec3(.184,.295,.091),growthBand);
          vec3 shadeStem=hayColour*vec3(.49,.61,.69)*(.57+.49*upright);
          vec3 tops=mix(hayColour,${region==='swiss'?'vec3(.50,.55,.30)':'vec3(.81,.703,.45)'},.26+.37*(1.-growthBand));
          vec3 seedColour=mix(shadeStem,tops,smoothstep(.16,.73,blade.a+.31*(swath.a-.46)));
          vec3 grassSky=vec3(.53,.70,.82)*(.52+.48*localLight)*sky;
          vec3 grassSun=vec3(1.18,1.06,.91)*grassLight*sunlit;
          vec3 clumps=seedColour*shafts*(grassSky+grassSun);
          // Roll off direct sun on pale, dry straw.
          clumps/=1.+.72*max(.0,lum(clumps)-.54);
          clumps*=mix(vec3(1.),vec3(.22,.34,.45),moon);
          surface=mix(surface,clumps,.81*verge);
          alpha+=alpha*(1.-alpha)*verge*.69;
        }
        ${region==='swiss'||region==='alaska'?`
        {
          // In the alpine fans, coarse bars are separated by channels of
          // finer wet gravel. Align the stones along the deposit in metres.
          float fanBed=catchLight*mask.y*(1.-mask.z)*smoothstep(.54,.90,smoothN.y);
          vec2 gravelUV=barUV/vec2(.61,.41)+.69*vec2(pasture.a,gravel.a)+.51*sin(barUV.yx*.79);
          float spanPx=length(fwidth(barUV));
          float closeBar=1.-smoothstep(.11,.44,spanPx);
          if(fanBed*closeBar>.003){
            vec2 centre=floor(gravelUV);
            vec2 tip=vec2(.0);
            float range=5.,dryHue=.0,sideTone=.0;
            // Test four nearby, irregularly spaced centres. Stops are
            // inside their own cells so the rounded edges can fade to sand.
            for(int j=0;j<4;j++){
              vec2 axis=vec2(float(j%2),float(j/2));
              vec2 key=centre+axis;
              vec3 h=fract(vec3(key.xyx)*vec3(.1031,.1030,.0973));
              h+=dot(h,h.yzx+33.33);
              h=fract((h.xxy+h.yzz)*h.zyx);
              vec2 delta=gravelUV-key+.58*(h.xy-.5);
              vec2 uv=vec2(delta.x+.62*(h.x-.5)*delta.y,delta.y-.49*(h.z-.5)*delta.x);
              uv/=vec2(.19+.37*h.z,.19+.30*h.x);
              float r=dot(uv,uv);
              if(r<range){range=r;tip=uv;dryHue=h.y;sideTone=h.x;}
            }
            float buried=clamp(.87+1.82*(gravel.a-.48)+2.31*(pasture.a-.47)+.49*(chips.a-.47),.0,1.);
            float shell=clamp(1.-range+.23*(chips.a-.45),0.,1.);
            float top=sqrt(shell);
            vec2 beamStone=mat2(.92,.392,-.392,.92)*beam;
            float rimSun=clamp(dot(beamStone,tip)*.74+sun.y*top,0.,1.);
            float pale=smoothstep(.13,.95,dryHue+.31*(bedPhoto.a-.5));
            vec3 quartz=mix(vec3(.201,.188,.169),vec3(.53,.51,.44),pale);
            quartz*=mix(vec3(.67,.84,1.),vec3(1.08,.89,.67),smoothstep(.29,.85,primary.a));
            vec3 skyBounce=vec3(.50,.66,.83)*(.5+.5*top)*(.48+.52*localLight);
            vec3 grazingSun=vec3(1.08,.91,.68)*rimSun*localLight*lightInfo.x;
            vec3 cobbles=quartz*(skyBounce+grazingSun)*(.52+.46*grains);
            float skirts=smoothstep(.0,.24+.69*spanPx,shell);
            float worn=smoothstep(.16,.78,sideTone+.4*(gravel.a-.41));
            cobbles=mix(surface*(.54+.51*top),cobbles,.45+.55*worn);
            float contact=1.-smoothstep(.52,1.83,range);
            vec3 dirtBed=surface*(.78-.40*contact)*mix(vec3(.61,.74,.89),vec3(1.38,1.20,.96),smoothstep(.21,.57,gravel.a));
            vec3 minerals=mix(dirtBed,cobbles,skirts);
            minerals*=mix(vec3(1.),vec3(.53,.72,.83),.78*wetEdge);
            surface=mix(surface,minerals,fanBed*closeBar*buried);
          }
        }`:''}
        {
          // Read the height field in the most face-on world projections.
          // Blend over a narrow overlap as the measured slope turns.
          vec3 axisU=vec3(angle.x,0.,-angle.y),axisV=vec3(angle.y,0.,angle.x);
          vec3 normalBed=normalize(smoothN);
          vec3 weights=abs(vec3(dot(normalBed,axisV),dot(normalBed,axisU),normalBed.y));
          weights*=weights;weights*=weights;weights*=weights;
          weights=max(vec3(0.),weights-.003);
          weights/=dot(weights,vec3(1.));
          vec3 eyeRay=normalize(cameraPosition-wp);
          vec3 dx=dFdx(wp),dy=dFdy(wp);
          // A single fissure may cross several facets. Read the broader
          // face of the scan at a fixed dip through the slope. Retain
          // the terrain projection on flatter ground and filter each
          // projection before blending, including at the edge of a tile.

          vec3 vertical=vec3(0.,1.,0.);
          vec3 fault=vec3(dot(wp,axisU),dot(wp,axisV),wp.y);
          vec2 bedding=fault.xy/vec2(31.,24.);
          vec2 south=vec2(fault.x+.34*fault.y,fault.z+.18*fault.x)/vec2(37.,15.);
          vec2 west=vec2(fault.y+.21*fault.x,fault.z-.15*fault.y)/vec2(27.,18.);
          float plates=weights.x*jointReturn(south,vec2(dot(axisU,sun),.81+sun.y))
                     +weights.y*jointReturn(west,vec2(dot(axisV,sun),.81+sun.y))
                     +weights.z*jointReturn(bedding,vec2(dot(axisU,sun),dot(axisV,sun)));
          float pixelSize=max(length(dx),length(dy));
          float tilt=smoothstep(.12,.58,1.-normalBed.y);
          float bare=max(tilt,smoothstep(.12,.7,embedded));
          float solid=max(tilt,smoothstep(.26,.64,mask.x));
          float dry=1.-smoothstep(.07,.81,mask.y)*(1.-solid);
          float support=catchLight*dry*bare*(1.-mask.z*.84*(1.-tilt));
          support*=1.-smoothstep(.53,1.84,pixelSize);
          if(support>.003){
            float daylight=lightInfo.x*(.18+.82*localLight);
            float rise=${amplitude.toFixed(2)}*(.33+.42*tilt);
            vec3 relief=vec3(0.);
            if(weights.x>0.)relief+=weights.x*rockProfile(rockMap,${means[stone]},wp,normalBed,axisU/27.,(vertical+.17*axisU)/13.,eyeRay,rise,daylight,dx,dy);
            if(weights.y>0.)relief+=weights.y*rockProfile(rockMap,${means[stone]},wp,normalBed,axisV/19.,(vertical-.23*axisV)/16.,eyeRay,rise,daylight,dx,dy);
            if(weights.z>0.)relief+=weights.z*rockProfile(rockMap,${means[stone]},wp,normalBed,axisU/22.,axisV/17.,eyeRay,rise,daylight,dx,dy);
            float localShade=clamp(lum(surface)/(.04+lum(rockTone)),.21,1.42);
            // Keep the surveyed hue. On the vertical face of a shadowed
            // headland use the mineral pigment for the reflected light.
            vec3 baseHue=surface/max(.042,lum(surface));
            vec3 mine=rockTone/lum(rockTone);
            vec3 tint=mix(baseHue,mine,${region==='moosehead'?'.74':region==='canyon'?'.13':'.27'});
            float illumination=mix(lum(surface),lum(rockTone),${region==='moosehead'?'.17*tilt+.06':'.16'});
            // Keep direct and reflected light from bleaching the
            // photograph at exposed edges or in the moonlit shallows.
            float factor=lum(relief)/lum(rockTone);
            float hot=max(0.,factor-.78);
            factor-=hot*hot/(hot+.95);
            vec3 outcrop=factor*illumination*tint;
            outcrop+=.012*rockTone*tilt*(1.-localShade*.64);
            ${region==='moosehead'?`
            // Cool skylight dominates the sheltered wall. Warm secondary
            // light from the inlet reaches the upward-facing ledges.
            vec3 lakeBounce=vec3(.087,.062,.037)*factor*tilt;
            outcrop+=lakeBounce*(1.-smoothstep(.06,.38,lum(surface)));
            `:''}
            alpha+=alpha*(1.-alpha)*support*.93;
            surface=mix(surface,outcrop,support*(.66+.12*tilt));
            float lamina=plates*(.40+.44*tilt);
            float warm=smoothstep(-.71,.80,lamina);
            vec3 stain=mix(vec3(.83,.92,1.04),vec3(1.18,1.09,.88),warm);
            surface*=mix(vec3(1.),stain*exp2(lamina),support);
          }
          // The same height trace follows loose material in beach fans.
          float fans=catchLight*mask.y*(1.-solid)*(1.-mask.z)*smoothstep(.43,.94,normalBed.y);
          fans*=1.-smoothstep(.08,.42,pixelSize);
          if(fans>.006){
            vec3 bar=rockProfile(shoreMap,${means[deposit]},wp,normalBed,axisU/5.7,axisV/4.9,eyeRay,.24,lightInfo.x*localLight,dx,dy);
            float shape=clamp(lum(bar)/lum(rockTone),.41,1.57);
            surface*=mix(vec3(1.),mix(vec3(.67,.82,1.),vec3(1.17,1.12,1.),smoothstep(.32,1.43,shape))*shape,fans*.81);
          }
          // On soil the rise is much shallower. Keep the response
          // subdued on the litter between trees.
          float turf=catchLight*(1.-bare)*(1.-mask.y)*(1.-.69*mask.z);
          turf*=1.-smoothstep(.08,.43,pixelSize);
          if(turf>.006){
            vec3 soil=rockProfile(openMap,${means[grass]},wp,normalBed,axisU/9.3,axisV/7.1,eyeRay,.36,lightInfo.x*localLight,dx,dy);
            float felt=clamp(lum(soil)/lum(rockTone),.29,1.57);
            // A cool shade end turned alpine turf to mint.
            vec3 tips=mix(${region==='swiss'?'vec3(.62,.68,.48)':'vec3(.56,.66,.76)'},vec3(1.15,1.14,.96),smoothstep(.26,1.34,felt));
            surface*=mix(vec3(1.),tips*(.35+.73*felt)*exp2(1.48*(pasture.a-.47)),turf*.93);
          }
        }

        ${region==='swiss'?`
        // Extend the wet fan to the first dry gravel. The mapped shore
        // height remains the collision surface on both sides of the wash.
        float waterEdge=wp.y-waterline+.72*(gravel.a+bedPhoto.a-.96);
        float washWeight=(1.-smoothstep(.3,3.7,waterEdge))*smoothstep(.1,.65,mask.y);
        vec3 edgeHue=vec3(.274,.307,.308)*clamp(lum(gravel.rgb)/${means[deposit]},.45,1.41);
        surface=mix(surface,edgeHue,washWeight*.84);
        `:''}
        // Compress highlights before weather and sky reflections tint the slope.
        float glare=max(0.,max(surface.r,max(surface.g,surface.b))-.50);
        surface/=1.+influence*glare*1.65;
        ${region==='lofoten'?`
        // Coastal heath turns olive and straw; a blue cast read as mint.
        vec3 heath=mix(vec3(.86,.80,.62),vec3(.90,.93,.96),embedded);
        surface=mix(surface,surface*heath,resolved*(1.-mask.y));
        // Grey gneiss rather than violet slate. Leaves keep their colour.
        float lofoValue=dot(surface,vec3(.26,.58,.16));
        float lofoLeaf=smoothstep(1.05,1.35,surface.g/max(.01,surface.b));
        surface=mix(surface,vec3(lofoValue)*vec3(1.04,1.,.93),(1.-lofoLeaf)*.80);`:''}
        ${region==='labrador'?`
        // The same lichen, moss and boulders as the terrain beneath.
        {
          float bankRise=wp.y-waterline;
          float keep=(1.-.85*mask.x)*(1.-moon)*smoothstep(100.,221.,length(wp.xz-vec2(-28.,1752.)));
          if(keep>.005&&bankRise>0.){
            float away=distance(cameraPosition,wp);
            vec3 lit=vec3(.64,.75,.88)*(.44+.34*n.y)*(.72+.28*localLight)+vec3(.85,.64,.42)*direct*lightInfo.x*localLight;
            vec3 bed=berteMatColour(wp.xz,away,.5*mask.z,bankRise)*lit;
            bed*=clamp(1.+.55*(lum(meadow.rgb)-.35)+.45*(forest.a-.5),.6,1.45);
            surface=mix(surface,pow(bed,vec3(1./2.2)),.92*keep*smoothstep(.45,1.5,bankRise));
            vec4 stones=berteBoulders(wp.xz,bankRise,away);
            surface=mix(surface,pow(stones.rgb*lit,vec3(1./2.2)),stones.a*keep);
          }
        }`:''}
        // The same plants and stones as the terrain beneath, so both layers
        // register. This layer is already display colour.
        surface=pow(max(aerieCoveredGround(pow(max(surface,vec3(0.)),vec3(2.2)),wp,normalize(smoothN),sun,
          smoothstep(.1,.9,wp.y-waterline),mask.z,smoothstep(.2,.8,mask.y),lightInfo.x),vec3(0.)),vec3(1./2.2));
        ${region==='swiss'?`
        // Grey limestone scree and mats of dwarf shrub break up the turf of the banks.
        {
          vec3 up_=normalize(smoothN);
          float bank=smoothstep(.025,.20,1.-up_.y)*(1.-mask.y)*(1.-.6*mask.z);
          vec2 sp=mat2(.86,-.51,.51,.86)*field;
          float patchA=texture2D(broadMap,sp/vec2(43.,27.)+vec2(.37,.11)).a;
          float patchB=texture2D(broadMap,field/10.3+vec2(.13,.57)).a;
          vec2 stoneP=(field+vec2(.57,.33)*wp.y)/3.1;
          vec4 rubble=texture2D(shingleMap,stoneP);
          float loose=smoothstep(.565,.625,patchA*.6+patchB*.4+.07*(rubble.a-.5)+.055*bank)*bank*(1.-moon);
          float scrub=smoothstep(.60,.68,texture2D(openMap,sp/7.9+vec2(.71,.23)).a*.55+patchB*.45)
            *(1.-mask.y)*(1.-loose)*(1.-moon);
          // Past sixty metres these read as blotches, so they thin out with range.
          float close_=1.-smoothstep(55.,110.,distanceToEagle);
          loose*=.35+.65*close_;scrub*=.25+.75*close_;
          // Coarse tufts and the shade between them, so turf is never a smooth wash.
          float nap=(closeCover.a-.55)*.95+(swath.a-.55)*.45;
          surface*=1.+clamp(nap,-.36,.30)*(1.-mask.y)*(1.-loose)*(1.-moon)*close_;
          surface*=mix(vec3(1.),vec3(.52,.60,.52)*(.55+.9*blade.a),.85*scrub);
          float lee=texture2D(shingleMap,stoneP+ray*.014).a;
          vec3 stone_=mix(vec3(dot(rubble.rgb,vec3(.30,.59,.11))),rubble.rgb,.2)*vec3(1.16,1.18,1.19);
          vec3 lit=vec3(.66,.70,.76)*(.55+.40*up_.y)+vec3(1.10,.98,.80)*max(0.,dot(up_,sun))*lightInfo.x*localLight;
          stone_*=lit*clamp(1.+1.7*(rubble.a-lee),.48,1.32)*(.70+.6*rubble.a);
          stone_/=1.+max(0.,lum(stone_)-.52)*1.1;
          surface=mix(surface,stone_,loose);
          alpha+=alpha*(1.-alpha)*loose*.6;
        }
        // The braided wash is dry limestone gravel and trodden earth.
        {
          float way=smoothstep(.79,.98,mask.y+.42*(pasture.a-.5)+.34*(meadow.a-.5)+.22*(chips.a-.5))*smoothstep(3.6,5.,wp.y-waterline)
            *smoothstep(.72,.90,smoothN.y);
          if(way>.01){
            float value=dot(surface,vec3(.30,.59,.11));
            vec3 tread=mix(vec3(1.05,1.,.91),vec3(.98,.99,.97),smoothstep(.40,.62,gravel.a*.6+bedPhoto.a*.4));
            vec3 gravelTone=tread*clamp(value*1.15+.12+.22*(gravel.a-.5),.20,.55);
            surface=mix(surface,gravelTone,.86*way);
          }
          // Turf stands in shade where it meets a boulder.
          float contact=0.;
          for(int k=0;k<4;k++){
            if(seatStone[k].z<=0.)continue;
            vec2 off=wp.xz-seatStone[k].xy,face=seatFace[k];
            vec2 seatUV=vec2(off.x*face.y-off.y*face.x,dot(off,face))/(seatStone[k].z*vec2(1.30,.87));
            float q=length(seatUV)+.26*(gravel.a-.5)+.20*(pasture.a-.5);
            contact=max(contact,1.-smoothstep(.90,1.38,q));
          }
          surface*=mix(vec3(1.),vec3(.40,.47,.30),contact);
          // Sunlit limestone ribs stay below white.
          float top=max(surface.r,max(surface.g,surface.b));
          if(top>.46)surface*=mix(1.,(.46+(top-.46)*.28)/top,smoothstep(.1,.6,mask.x));
        }`:''}
        ${region==='yellowstone'?'// Turf and litter terms raise alpha again: end it on level ground.\n        alpha*=smoothstep(.06,.30,1.-normalize(smoothN).y);':''}
        ${region==='alaska'?`// Steep banks are the grey bedrock drawn beneath. This skin stretched over
        // them in smooth straw yellow sheets.
        {
          float level_=smoothstep(.55,.85,normalize(smoothN).y);
          alpha*=mix(.45,1.,level_);
          float straw=smoothstep(.04,.16,.5*(surface.r+surface.g)-surface.b)*(1.-level_);
          surface=mix(surface,vec3(dot(surface,vec3(.30,.59,.11)))*vec3(.95,.99,.97),straw*.85);
        }`:''}
        ${region==='yosemite'?`
        // Early autumn on the valley floor: tawny grass, green where the ground
        // stays damp, brown needle duff under trees, all with broad soft edges.
        {
          float soil=(1.-smoothstep(.20,.75,mask.x))*(1.-smoothstep(.40,.90,mask.y))*smoothstep(.70,.90,smoothN.y)*(1.-moon);
          vec2 toSun=normalize(sun.xz+vec2(1.e-4,0.));
          vec4 field=aerieSierraMeadow(wp.xz,toSun,max(length(dFdx(wp.xz)),length(dFdy(wp.xz))),lightInfo.z);
          vec3 sward=field.rgb;
          sward=mix(sward,vec3(.340,.300,.220),.60*smoothstep(.20,.90,mask.z));
          float grain=clamp(dot(texture2D(openMap,wp.xz/3.3).rgb,vec3(.30,.59,.11))/${means[grass]},.55,1.45);
          float tuft=clamp(lum(closeCover.rgb)/${means[grass]},.60,1.40);
          vec3 daylit=vec3(.42,.50,.62)*sky+vec3(1.22,1.06,.82)*.63*lightInfo.x*(.55+.45*direct/max(.2,sun.y+.3));
          sward=mix(sward,vec3(.455,.510,.430)*(.82+.36*grain),field.a*.95);
          surface=mix(surface,sward*daylit*mix(1.,.55*grain+.45*tuft,.85*(1.-.7*field.a)),.90*soil);
          float held=.93*min(1.,mask.w*2.5)*(1.-smoothstep(105.,153.,distanceToEagle));
          alpha=mix(alpha,max(alpha,held),soil);
        }`:''}
        ${region==='lofoten'?`
        // A hillside is the gneiss wall drawn beneath. This skin lay over it in brown smears.
        alpha*=smoothstep(.86,.96,normalize(smoothN).y);`:''}
        gl_FragColor=vec4(clamp(surface,0.,1.),alpha);
      }`
    });
    // The sandstone rim is bare rock, drawn whole by the canyon shader. The
    // tiles still carry the stones and plants.
    if(region==='canyon')material.visible=false;
    // Caldera wall: the surveyed surface beneath already carries colour, sun,
    // cast shadow and haze. Here the veneer only modulates it with jointed
    // andesite, flow beds, pale pumice chutes and thin grass, so it cannot
    // repaint the slope. Result = beneath * (rgb + alpha), a factor of 0 to 2.
    if(region==='crater'){
      material.fragmentShader=`
        uniform sampler2D shadowField,rockMap,openMap,shoreMap,litterMap,broadMap,shingleMap;
        uniform vec2 who,fieldCenter;uniform vec3 sun;
        varying vec3 wp,smoothN;varying vec4 mask;varying vec3 lightInfo;
        // Height above the mean, and above the neighbour toward the sun.
        vec3 lit(vec4 s,vec4 o){
          return vec3(s.a-.40,s.a-o.a,dot(s.rgb,vec3(.27,.57,.16))/.23-1.);
        }
        float patchy(vec2 uv){return texture2D(openMap,uv).a;}
        // Angular broken stone: height, and the step up toward the sun.
        vec3 rubble(vec2 uv,vec2 toward){
          vec4 s=texture2D(shingleMap,uv),o=texture2D(shingleMap,uv+toward);
          return vec3(s.a-.49,s.a-o.a,dot(s.rgb,vec3(.27,.57,.16))/.42-1.);
        }
        void main(){
          float reach=min(1.,mask.w*1.8)*(1.-smoothstep(92.,150.,distance(wp.xz,who)));
          if(reach<.01)discard;
          vec3 n=normalize(smoothN),w=n*n;w*=w;w*=w;w/=w.x+w.y+w.z;
          // A coarse mip: finer noise in the warp smeared the stones into swirls.
          float broad=textureLod(broadMap,wp.xz/347.+vec2(.31,.57),3.).a-.56;
          vec3 p=wp+vec3(6.,3.,7.)*broad;
          // Flow blocks and ledges, then joints that stand upright on a face.
          vec2 crestUV=p.xz/37.+.43,cutU=p.zy/vec2(31.,43.),cutV=p.xy/vec2(35.,47.)+.17;
          vec2 crestX=dFdx(crestUV),crestY=dFdy(crestUV),ux=dFdx(cutU),uy=dFdy(cutU),vx=dFdx(cutV),vy=dFdy(cutV);
          vec3 big=lit(textureGrad(rockMap,cutU,ux,uy),textureGrad(rockMap,cutU+sun.zy*.04,ux,uy))*w.x
            +lit(textureGrad(rockMap,crestUV,crestX,crestY),textureGrad(rockMap,crestUV+sun.xz*.04,crestX,crestY))*w.y
            +lit(textureGrad(rockMap,cutV,vx,vy),textureGrad(rockMap,cutV+sun.xy*.04,vx,vy))*w.z;
          vec3 mid=rubble(p.zy/vec2(8.3,15.)+.29,sun.zy*.022)*w.x
            +rubble(p.xz/10.7+.71,sun.xz*.022)*w.y
            +rubble(p.xy/vec2(9.1,17.)+.53,sun.xy*.022)*w.z;
          vec3 fine=rubble(p.zy/vec2(2.7,4.1),sun.zy*.03)*w.x+rubble(p.xz/3.4+.37,sun.xz*.03)*w.y
            +rubble(p.xy/vec2(2.9,4.3)+.71,sun.xy*.03)*w.z;
          // Loose material runs down the fall line between the ribs.
          float chute=patchy(vec2(p.z/37.,p.y/190.))*w.x+patchy(p.xz/67.+.2)*w.y
            +patchy(vec2(p.x/43.,p.y/210.)+.6)*w.z;
          float scree=smoothstep(.50,.66,chute+.06*mid.x)*smoothstep(.40,.62,n.y)*(1.-smoothstep(.87,.95,n.y));
          float rock=(1.-smoothstep(.62,.86,n.y+.3*big.x))*(1.-scree);
          float sward=smoothstep(.66,.84,n.y+.12*broad)*smoothstep(.46,.62,patchy(p.xz/39.+.7)+.12*big.x)*(1.-.8*scree);
          float sunny=.45+.55*lightInfo.x*texture2D(shadowField,(wp.xz-fieldCenter)/512.+.5).r;
          float relief=sunny*(1.3*big.y+.75*mid.y)+.40*big.x+.22*mid.x+.10*big.z+.10*mid.z;
          // Thin ledges cast a narrow line along each lava flow.
          float bed=fract((p.y+4.*big.x+.07*p.x-.05*p.z)/8.3);
          float ledge=smoothstep(.72,.90,bed)*(1.-smoothstep(.93,1.,bed));
          float tone=1.+.09*sin(p.y*.41+5.*broad)+.08*sin(p.y*.137+1.7);
          vec3 f=vec3(1.+relief*mix(.45,1.,rock)*(1.-.75*scree));
          f*=mix(vec3(1.),vec3(.955,.965,.97)*tone*(1.-.30*ledge),rock);
          // Oxidised flows stay muted: a little ochre, a little brick.
          float ochre=smoothstep(.62,.97,sin(p.y*.093+4.*broad))*smoothstep(.40,.64,patchy(p.xz/97.+.4));
          float brick=smoothstep(.72,.98,sin(p.y*.061+2.1-3.*broad));
          f*=mix(vec3(1.),vec3(1.09,.98,.83),ochre*rock);
          f*=mix(vec3(1.),vec3(1.02,.91,.85),brick*rock);
          // Pale pumice, sorted into clasts, in the chutes and on the aprons.
          f=mix(f,f*vec3(1.24,1.20,1.12),scree);
          f*=1.+mix(.10,.25,scree)*mid.x+sunny*.32*fine.y+mix(.16,.34,scree)*fine.x+.14*fine.z;
          float tuft=smoothstep(.40,.72,patchy(p.xz/6.3+.13)+.3*fine.x);
          f=mix(f,mix(vec3(.93,.92,.72),vec3(.72,.84,.50),tuft)*(1.+relief*.3+.5*fine.x),sward*.8);
          // Needle litter under the stands, washed gravel along the lake.
          f*=1.+mask.z*(1.-rock)*.9*(texture2D(litterMap,p.xz/4.3).a-.34);
          f*=1.+mask.y*2.5*(dot(texture2D(shoreMap,p.xz/5.1).rgb,vec3(.27,.57,.16))-.34);
          f=mix(vec3(1.),clamp(f,.40,1.75),reach);
          float base=min(1.,min(f.r,min(f.g,f.b)));
          gl_FragColor=vec4(f-base,base);
        }`;
      // Folded tiles and crossing patches must not modulate a pixel twice.
      material.stencilWrite=true;material.stencilRef=2;material.stencilFuncMask=material.stencilWriteMask=2;
      material.stencilFunc=T.NotEqualStencilFunc;material.stencilZPass=T.ReplaceStencilOp;
      material.blending=T.CustomBlending;material.blendSrc=T.DstColorFactor;material.blendDst=T.SrcAlphaFactor;
      material.blendSrcAlpha=T.ZeroFactor;material.blendDstAlpha=T.OneFactor;
    }
    const grid=new Map();
    let forms;
    function site(x,z) {
      const y=ground(x,z),land=landAt(x,z);
      // Downstream fields lie below the reservoir. For mapped grass,
      // ask the local lake, river and structure mask before allowing
      // a dry bed below that plane. Keep channel and wetland checks.
      const downstream=(region==='surry'||region==='dixville')&&land===3&&y<level+.40&&
        world.blockVegetationAt?.(x,z,y)===false;
      const shore=Number.isFinite(level)&&!downstream?y-level:1e5;
      const dx=(ground(x+4,z)-ground(x-4,z))*.125,dz=(ground(x,z+4)-ground(x,z-4))*.125,slope=Math.hypot(dx,dz);
      let armor=false,riprapFace=false;
      if(region==='surry'){
        const east=x+1070,south=z+2635,along=.9969*east+.07865*south,across=-.07865*east+.9969*south;
        armor=along>22&&along<515&&Math.abs(across)>10&&Math.abs(across)<41;
        riprapFace=along>22&&along<515&&across>-56&&across<68;
        if(along>0&&along<546&&Math.abs(across)<8)return [0,0,0,0,1,0];
      }
      if(region==='swiss'&&z>=403&&z<=452&&Math.abs(x+855-.68*(z-406)-2.4*Math.sin(.21*(z-406)))<4.6)
        return [0,0,0,0,1,0];
      const protectedGround=land===7&&region!=='swiss'||land===4||land===5||world.openRoadAt?.(x,z,1)||world.blocksLooseStone?.(x,z);
      const building=world.buildings?.clearance?.(x,z);
      const outcrop=world.landscape?.outcrops?.clearance(x,z)??-Infinity;
      const water=world.channelWater?.(x,z);
      const surveyY=rockWall?surveyed(x,z):y;
      if(!Number.isFinite(y)||(!armor&&protectedGround)||Number.isFinite(building)&&building>y+.5||
         Number.isFinite(water)&&water>y-.24||shore<.40||world.habitat?.wet(x,z,surveyY))return [0,0,0,0,1,0];
      // Oeschinensee: a narrow cobble strand with a torn edge, meadow above it.
      const strand=region==='swiss'&&x<-300;
      const fray=strand?.7*Math.sin(x*.21+1.7*Math.sin(z*.13))*Math.sin(z*.27+x*.07):0;
      const shoreW=(strand?1-ramp(1.2+fray,2.5+fray,shore):1-ramp(3.5,20,shore))*(1-ramp(.5,1.,slope));
      const sward=strand&&shore<20?ramp(1.4+fray,2.6+fray,shore)*(1-ramp(.35,.7,slope)):0;
      const bareSummit=region==='winnipesaukee'&&Math.hypot(x-991,z-7483)<130 ||region==='dixville'&&Math.hypot(x-22,z-340)<75;
      const turfed=region==='swiss'&&(land===3||land===11);
      const exposed=armor?.07:Math.max(land===6||bareSummit?.78:0,turfed?ramp(.55,1.25,slope):ramp(.18,.86,slope));
      const rock=armor?0:clamp(exposed+(land===6?.16:0)+(region==='acadia'?.58*shoreW:0));
      const wood=land===1?1:land===2?.39:.04;
      // The dam's riprap belongs to the terrain at every range, so the local
      // ground stays off it rather than ending in a ring of brown gravel.
      let visible=(riprapFace?0:(.50+.35*rock+.31*shoreW))*(1-ramp(1.7,2.9,slope));
      if(region==='yellowstone'&&world.yellowstone?.survey){
        const v=world.yellowstone.survey.landmarks;
        // The low thermal plain is silica, even where the regional land
        // cover map classifies it as bare rock. Share the mask with bedAt.
        visible*=world.yellowstone.midwayCover?.(x,z)??1;
        if(['sapphire','morning','faithful','castle','hill'].some(k=>v[k]&&Math.hypot(x-v[k][0],z-v[k][1])<50))visible=0;
        // Level ground classed as barren here is sinter. A rock skin belongs only on faces.
        if(land===6)visible*=ramp(.30,.62,slope);
      }
      if(land===9&&!armor)visible*=.62;
      if(region==='winnipesaukee'&&world.mountMajorFocus?.veneer)visible*=world.mountMajorFocus.veneer(x,z);
      // The fixed surveyed surface supplies the regional color below this local relief.
      if(world.landscape)visible*=.78;
      // Under the meadow flat lies the survey's picture of the high-water lake.
      visible=Math.max(visible,.94*sward);
      if(outcrop>y+.18)visible=0;
      const len=Math.max(.05,Math.hypot(sun.x,sun.z)),sx=sun.x/len,sz=sun.z/len;
      let horizon=0;for(const d of [28,100,240])horizon=Math.max(horizon,(ground(x+sx*d,z+sz*d)-y)/d);
      const direct=ramp(-.13,.14,sun.y/len-horizon);
      // The woodland fraction already lives in landMask.z. Reserve
      // exposure.y for mapped grass or marsh, never rockfill.
      // Fallen rock under Kineo lies on its own floor of soil and moss.
      if(world.kineoTalus?.floored?.(x,z))visible=0;
      return [rock,armor?1:shoreW,wood,visible,direct,!armor&&(land===3||land===9)?1:0];
    }
    const indices=new Uint16Array(intervals*intervals*6);
    for(let z=0,n=0;z<intervals;z++)for(let x=0;x<intervals;x++){
      const a=z*count+x;indices.set([a,a+count,a+1,a+1,a+count,a+count+1],n);n+=6;
    }
    const key=(a,b)=>a+','+b;
    // Use the same moisture field under the plants and across their
    // draw-distance transition. Evaluate once per terrain vertex.
    function plantBed(x,z){
      const u=.59*Math.sin(x*.081-z*.056)+.41*Math.cos(z*.13+x*.05);
      return clamp(.51+.24*Math.sin(x*.37+z*.17+u*3.8)+.16*Math.cos(z*.47-x*.24)+.22*u+.12*Math.sin(z*.86+x*.68));
    }
    // Long sloping beds break into shorter plates across the strike.
    // Warp the split with the same scan as the surface. An asymmetric
    // profile leaves a steep lip above a more gently weathered ramp.
    const sediment=region==='canyon',jointed=region==='lofoten'||region==='acadia';
    function stepRock(u,w,y,v,x,z){
      const bare=ramp(.29,.81,v[0])*(1-ramp(.14,.69,v[2]));
      const support=ramp(.28,.51,v[3])*(1-ramp(.56,1,v[1])*.72);
      if(!bare||!support)return 0;
      // A narrow path or roof may lie between the eight-metre mask
      // samples. Check again at the two-metre bed vertex before lifting it.
      if(world.openRoadAt?.(x,z,1)||world.blocksLooseStone?.(x,z)||
         (world.buildings?.clearance?.(x,z)??-Infinity)>y+.5||
         (world.landscape?.outcrops?.clearance(x,z)??-Infinity)>y+.18||
         (world.channelWater?.(x,z)??-Infinity)>y-.24||world.habitat?.wet(x,z,y))return 0;
      const p=sample(stone,u/41+.31,w/34+.57);
      const q=sample(stone,(w+.34*u)/23,(u-.34*w)/17);
      const across=sediment ? .048*u+.165*w : .24*u-.12*w;
      const base=sediment ? .38*y : .19*y;
      const warp=.43*Math.sin(.061*w+.031*u)+.87*(p-.49)+.30*(q-.45);
      const course=(base+across+warp)/(sediment?2.48:3.17);
      const t=course-Math.floor(course);
      const plate=ramp(.12,.43,t)*(1-ramp(.64,1,t))+.25*ramp(.08,.92,q);
      // Ice has rounded the gneiss at Reine. It does not stand up in stacked plates.
      const exposure=sediment ? .58 : region==='acadia' ? .33 : region==='lofoten' ? .20 : .62;
      return bare*support*exposure*plate;
    }
    const settle=new T.ShaderMaterial({transparent:true,colorWrite:false,
      stencilWrite:true,stencilRef:1,stencilFunc:T.EqualStencilFunc,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
      vertexShader:`attribute vec4 landMask;varying float turfCover;void main(){turfCover=landMask.w;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying float turfCover;void main(){if(turfCover<.2)discard;gl_FragColor=vec4(0.);}`});
    function makeTile(tx,tz) {
      const ox=tx*span,oz=tz*span, masks=[];
      for(let j=0;j<=6;j++)for(let i=0;i<=6;i++)masks.push(site(ox+i*8,oz+j*8));
      if(!masks.some(v=>v[3]>.03))return {mesh:null};
      const verts=count*count,pos=new Float32Array(verts*3),mask=new Float32Array(verts*4),illum=new Float32Array(verts*3);
      for(let j=0;j<count;j++)for(let i=0;i<count;i++){
        const idx=j*count+i,x=ox+i*spacing,z=oz+j*spacing,ix=Math.min(5,i>>2),iz=Math.min(5,j>>2),fx=i*.25-ix,fz=j*.25-iz;
        const a=iz*7+ix,m=masks[a],n=masks[a+1],o=masks[a+7],p=masks[a+8],v=[];
        for(let k=0;k<6;k++)v[k]=(m[k]*(1-fx)+n[k]*fx)*(1-fz)+(o[k]*(1-fx)+p[k]*fx)*fz;
        // The coarse 8 m habitat samples can interpolate the ground veneer
        // over narrow asphalt even where site() protects the road. Apply the
        // surveyed shoulder mask again at the actual 2 m relief vertices.
        if(world.roadReliefWeight)v[3]*=world.roadReliefWeight(x,z,spacing);
        // The Oeschinen track is gravel on the meadow, not a hole in it.
        // The mapped cells are metres wide; counting neighbours rounds their steps.
        if(region==='swiss'){
          let tread=landAt(x,z)===7?1:0;
          for(const [dx,dz] of [[4,0],[-4,0],[0,4],[0,-4]])if(landAt(x+dx,z+dz)===7)tread++;
          if(tread){v[1]=Math.max(v[1],clamp((tread-.6)/3));v[3]=Math.max(v[3],.95*clamp(tread/3));}
        }
        const [u,w]=texCoords(x,z), detail=relief(u,w,v[0],v[1],v[2],1);
        const baseline=ground(x,z);
        const bench=(sediment||jointed)?stepRock(u,w,baseline,v,x,z):0;
        pos.set([x,baseline+.022+bench+detail*ramp(.04,.48,v[3]),z],idx*3);
        mask.set(v.slice(0,4),idx*4);illum.set([v[4],v[5],plantBed(x,z)],idx*3);
      }
      const g=new T.BufferGeometry();g.setIndex(new T.BufferAttribute(indices,1));
      g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('landMask',new T.BufferAttribute(mask,4));g.setAttribute('exposure',new T.BufferAttribute(illum,3));
      g.computeVertexNormals();g.computeBoundingSphere();const mesh=new T.Mesh(g,material);mesh.name='Ground relief '+tx+' '+tz;mesh.renderOrder=1;
      world.receiveWeather?.(mesh);
      // Over buried stone, lay the turf's depth down after everything else, so
      // the finish passes read the turf that is seen and not the skirt beneath.
      const under=new T.Mesh(g,settle);under.name='Turf depth';under.renderOrder=20;under.raycast=()=>{};if(region!=='crater')mesh.add(under);
      const tile={mesh,pos,mask};coverCrossings(tile,ox,oz);
      const field=new Uint8Array(2*mesh.geometry.attributes.position.count);
      mesh.geometry.setAttribute('bedHorizon',new T.BufferAttribute(field,2,true));
      group.add(mesh);return tile;
    }
    // Short ground cover follows the same triangles used by bedAt. Unloaded
    // tiles and protected land cannot sprout plants under the camera.
    const plants=world.approachCanopy?.leafSheet;
    const dry=region==='canyon'||region==='yellowstone'||region==='yosemite';
    const onPhone=matchMedia('(pointer: coarse)').matches;
    const tuftClock={value:0},tuftViewport=new T.Vector4(0,0,1,1);
    const tuft=plants?new T.ShaderMaterial({side:T.DoubleSide,
      uniforms:{...uniforms,tuftClock,tuftViewport:{value:tuftViewport},plants:{value:plants}},
      vertexShader:`
        uniform float tuftClock;
        uniform vec4 tuftViewport;
        uniform vec2 fieldCenter;
        uniform vec3 sun;
        uniform sampler2D shadowField;
        attribute vec4 foot;
        attribute vec3 rootLight;
        attribute vec4 grade;
        varying vec2 leafUV;
        varying float bladeScale;
        varying vec4 tint;
        varying float russet;
        void main(){
          float d=distance(foot.xyz,cameraPosition);
          float shrub=step(grade.w,0.);
          // Each rosette has its own transition, inside the two-tile buffer.
          float pad=grade.z*1.6;
          float grow=1.-smoothstep(${onPhone?'42.+pad,72.+pad':'53.+pad,80.+pad'},d);
          if(grow<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
          vec2 spin=vec2(cos(grade.z),sin(grade.z));
          float h=max(0.,uv.y);
          float size=foot.w*grow;
          vec2 q=mat2(spin.x,spin.y,-spin.y,spin.x)*position.xz;
          // Grass and ferns have separate blade profiles.
          bool young=rootLight.z<0.;
          float meadow=max(rootLight.z,0.);
          // Late summer: heath reddens in a few patches, about one tuft in twelve.
          float heathPatch=sin(foot.x*.31+2.*sin(foot.z*.17))+sin(foot.z*.27+2.3*sin(foot.x*.13));
          russet=meadow*step(1.1,heathPatch)*step(fract(grade.z*7.31),.5);
          // A small bent fan can cover only part of a pixel quad.
          // Use the projected height at its root for a stable footprint
          // through the cutout, shared by every vertex in the instance.
          float depthAtRoot=max(.01,-(viewMatrix*vec4(foot.xyz,1.)).z);
          bladeScale=max(1.,size*.5*tuftViewport.w*projectionMatrix[1][1]/depthAtRoot);
          bool seed=uv.x>1.5&&meadow>.5;
          float rise=position.y;
          if(seed){
            // Reuse the last fan, giving its seed head a broad middle
            // and a pointed tip without adding geometry to the patch.
            float side=uv.x-2.5;
            float width=mix(.014,.034,smoothstep(.1,.5,h))*(1.-.90*smoothstep(.6,1.,h));
            q=mat2(spin.x,spin.y,-spin.y,spin.x)*vec2(.12+.29*h,side*width);
            rise=(h-.033)*(.89+.17*sin(grade.z));
          }
          q*=size*(.85+.57*abs(grade.w));
          if(meadow>.5){
            // Vary the spread at the root separately from the lean
            // of the stalk. The shared slope keeps the stems embedded.
            // Narrower than it is tall, so a tussock does not read as a star.
            q*=mix(.42,.78,smoothstep(.07,.74,h));
          }
          // The crown is anchored. Wind lifts and rolls the free tips
          // across the slope in coherent gusts instead of moving the roots.
          float breeze=sin(dot(foot.xz,vec2(.19,.13))-tuftClock*1.94);
          float gust=sin(dot(foot.xz,vec2(-.047,.081))-tuftClock*.97);
          float flutter=sin(grade.z+position.x*2.1+tuftClock*3.8);
          float lean=.34+.18*breeze+.17*gust+.04*flutter;
          if(young)h=clamp(position.y,0.,1.);
          q+=size*h*h*vec2(.86,.43)*lean*(1.-.6*shrub);
          vec3 p=foot.xyz+vec3(q.x,rise*size*(1.+.55*meadow)+dot(grade.xy,q)*(young?1.-smoothstep(.0,.34,h):1.)-.027,q.y);
          float sky=texture2D(shadowField,(foot.xz-fieldCenter)/512.+.5).r;
          vec3 normal=normalize(vec3(-grade.x,1.,-grade.y));
          vec3 face=normalize(vec3(q.x,foot.w*.38,q.y));
          float upright=max(.0,dot(normal,sun));
          float raking=max(.0,dot(face,sun));
          // Thin blades transmit low sun when viewed from the shaded side.
          vec3 toEye=normalize(cameraPosition-p);
          float glow=max(.0,dot(-toEye,sun));
          float transmitted=glow*glow*max(0.,-dot(face,sun));
          float sunlit=rootLight.x*smoothstep(-.05,.27,dot(normal,sun));
          float light=(.41+.59*sky)*(.56+sunlit*(.42*upright+.28*raking+.38*transmitted*h));
          light*=mix(.80,1.04,rootLight.y);
          light=mix(light,.53+.46*light,shrub);
          // Translucent seed heads catch the low sun over darker roots.
          float seedHead=smoothstep(.33,.96,h);
          light*=1.+meadow*(seedHead*(.16+sunlit*(.17+.42*glow*glow))-.21);
          // The pigment channel separates forest (<0), low heath (0–1)
          // and grass (2–3) without another fragment interpolator.
          tint=vec4(light,grade.w+2.*meadow,h,grow);
          // Negative atlas codes below the fern range distinguish the
          // solid leader from sunlit birch leaves or spruce needles.
          if(young){
            float cell=uv.y<0.?12.:rootLight.z<-1.5?3.:step(.55,-grade.w);
            tint.y=-2.-cell;
            tint.x*=.39+.93*h+.61*sunlit*raking;
          }
          leafUV=vec2(uv.x>1.5&&!seed?uv.x-2.:uv.x,uv.y);
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`
        varying vec2 leafUV;
        varying float bladeScale;
        varying vec4 tint;
        varying float russet;
        uniform sampler2D plants;
        uniform vec3 grassTone;
        uniform float moon;
        void main(){
          // The narrow seed stalks already have a silhouette.
          if(tint.y>1.&&leafUV.x>1.5){
            float head=smoothstep(.44,.78,leafUV.y);
            vec3 chaff=mix(mix(vec3(.31,.32,.107),vec3(.76,.68,.44),head),vec3(.38,.28,.17),russet);
            gl_FragColor=vec4(chaff*tint.x*mix(vec3(1.),vec3(.25,.33,.48),moon),1.);
            return;
          }
          float id=tint.y<0.?(tint.y<-.67?11.:tint.y<-.36?8.:5.):${dry?'7.':'(tint.y>.71?7.:10.)'};
          // Both cells hold photographed clumps. Green sedges have
          // long folded blades, dry tufts spread around a stiffer core.
          // The upright sedge of the two scans: no loose seed heads to float as flecks.
          if(tint.y>1.)id=10.;
          if(tint.y<-1.)id=-2.-tint.y;
          // Meadow tufts leave out the solid mat of litter at the foot of the scan.
          float up=tint.y>1.?.22+.78*max(.0,leafUV.y):max(.0,leafUV.y);
          vec2 st=(vec2(mod(id,4.),floor(id/4.))+vec2(.015+.97*leafUV.x,.015+.97*(1.-up)))*.25;
          vec4 spray;
          if(tint.y>1.){
            float cellPixels=.25*float(textureSize(plants,0).x);
            float lod=clamp(log2(cellPixels/bladeScale),0.,log2(cellPixels)-2.);
            spray=textureLod(plants,st,lod);
          }else spray=texture2D(plants,st);
          if(tint.y>1.){
            // Keep the filtered outline and the fine light and dark lines
            // of the blade scan. Let wind act on the anchored fan above.
            if(spray.a*tint.w<.3)discard;
            vec3 blade=spray.rgb/max(spray.a,.03);
            float glint=dot(blade,vec3(.25,.61,.14));
            float harvest=smoothstep(.42,.9,tint.y-2.);
            vec3 grass=mix(vec3(.31,.41,.18),vec3(.53,.49,.27),harvest);
            vec3 straw=mix(vec3(.62,.67,.33),vec3(.90,.82,.55),harvest);
            grass=mix(grass,vec3(.34,.25,.16),russet);
            straw=mix(straw,vec3(.55,.43,.28),russet);
            float tip=smoothstep(.13,.96,leafUV.y);
            vec3 stalk=mix(grass,straw,tip*.74);
            stalk*=tint.x*(.64+.73*tip)*clamp(.35+1.27*glint,.45,1.27);
            stalk/=1.+max(.0,max(stalk.r,stalk.g)-.57);
            gl_FragColor=vec4(stalk*mix(vec3(1.),vec3(.25,.33,.48),moon),1.);
            return;
          }
          if(tint.y<-1.){
            if(id<11.&&spray.a*tint.w<.27)discard;
            vec3 photo=spray.rgb/max(.08,spray.a);
            float value=dot(photo,vec3(.23,.65,.12));
            vec3 hue=id>1.5?vec3(.46,.54,.21):mix(vec3(.12,.235,.175),vec3(.43,.49,.22),smoothstep(.44,.94,tint.z));
            vec3 shoot=mix(hue,photo,.21)*clamp(.46+1.32*value,.46,1.39);
            shoot*=mix(vec3(.35,.48,.55),vec3(1.51,1.36,.92),smoothstep(.07,1.,leafUV.y));
            if(id>11.)shoot=vec3(.21,.135,.083);
            gl_FragColor=vec4(shoot*tint.x*mix(vec3(1.),vec3(.25,.33,.48),moon),1.);
            return;
          }
          if(spray.a*tint.w<.26)discard;
          vec3 c=spray.rgb/max(spray.a,.01);
          float l=dot(c,vec3(.24,.61,.15));
          float bud=smoothstep(.03,.86,tint.z);
          float dryBlade=smoothstep(.27,.84,abs(tint.y));
          vec3 fresh=grassTone*vec3(.61,.87,.66);
          vec3 straw=grassTone*vec3(1.19,1.03,.89);
          vec3 tone=mix(fresh,straw,dryBlade);
          if(tint.y<0.){
            tone=mix(vec3(.12,.204,.113),vec3(.403,.362,.17),dryBlade);
          }
          tone=mix(tone,c,.14)*clamp(.54+.92*l,.54,1.21);
          tone*=mix(vec3(.41,.48,.46),vec3(1.21,1.18,1.06),bud)*tint.x;
          if(moon>.5)tone*=vec3(.25,.33,.48);
          gl_FragColor=vec4(tone,1.);
        }`}) : null;
    // One receiver per material, including tiles streamed after launch.
    for(const m of [material,tuft]){
      if(!m)continue;
      // The caldera veneer only modulates lit ground; weather is in it already.
      m.userData.groundWeather=region!=='crater'||m!==material;
    }
    // Regeneration shares the mapped, supported fern roots. Space young
    // crowns in irregular groups with clearings between them, without
    // consuming the placement random sequence or changing flight clearance.
    function regrowth(patch,feet,grade,exposure){
      if(region==='canyon')return;
      const young=[],bearing=[],light=[];
      const heath=region==='lofoten';
      const deciduous=heath||['dixville','surry','winnipesaukee'].includes(region);
      for(let i=0,j=0;i<feet.length;i+=4,j+=3){
        if(grade[i+3]>=0)continue;
        const x=feet[i],z=feet[i+2],band=exposure[j+1];
        const pocket=.50+.27*Math.sin(.32*x+.19*z)+.23*Math.sin(.11*x-.47*z);
        const seed=grade[i+2]/6.283;
        if(seed>.35*ramp(.38,.79,pocket)*(.54+.79*band))continue;
        // Keep the tallest shoots within the height of the existing
        // flexible approach saplings. The tree grid owns solid trunks.
        const h=Math.min(2.02,.18+feet[i+3]*.61+1.03*pocket+.36*Math.sin(17*seed))*(heath?.54:1);
        if(world.openRoadAt?.(x,z,.68*h))continue;
        young.push(x,feet[i+1],z,h);
        bearing.push(grade[i],grade[i+1],(grade[i+2]*9.71)%6.283,grade[i+3]);
        light.push(exposure[j],band,deciduous?-2:-1);
      }
      if(!young.length)return;
      const shape=new T.InstancedBufferGeometry(),v=[],uv=[],faces=[];
      // A tapered leader and overlapping whorls. The inner branch has
      // a shallow droop, the outer shoot turns up into the light.
      for(let i=0;i<4;i++){
        const a=i*Math.PI*2/3,x=Math.sin(a),z=Math.cos(a);
        v.push(x*.021,-.06,z*.021,x*.005,.98,z*.005);
        uv.push(0,-1,1,-1);
        const k=2*i;
        if(i<3)faces.push(k,k+1,k+2,k+1,k+3,k+2);
      }
      const tiers=onPhone?4:5;
      for(let i=0;i<tiers;i++){
        const t=i/(tiers-1),base=.17+.67*t;
        const arms=i===tiers-1?3:5;
        for(let j=0;j<arms;j++){
          const a=2.4*i+j*6.283/arms,x=Math.cos(a),z=Math.sin(a);
          const spread=(deciduous?.42+.14*Math.sin(3.3*t):.52-.37*t)*(.92+.13*Math.sin(a*3.43));
          const first=v.length/3;
          for(const u of [0,.47,1]){
            const y=base+u*(.05+.14*t)+.21*u*(u-.94)+.045*u*Math.cos(4.72*a);
            const w=(.064+.197*Math.sin(u*2.7))*(1.-.53*t);
            for(const sign of [-1,1]){
              v.push(spread*u*x-sign*w*z,y,spread*u*z+sign*w*x);
              uv.push((1+sign)*.5,u);
            }
          }
          for(const k of [first,first+2])faces.push(k,k+1,k+2,k+2,k+1,k+3);
        }
      }
      shape.setIndex(faces);
      shape.setAttribute('position',new T.Float32BufferAttribute(v,3));
      shape.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      shape.setAttribute('foot',new T.InstancedBufferAttribute(new Float32Array(young),4));
      shape.setAttribute('grade',new T.InstancedBufferAttribute(new Float32Array(bearing),4));
      shape.setAttribute('rootLight',new T.InstancedBufferAttribute(new Float32Array(light),3));
      shape.instanceCount=young.length/4;
      shape.boundingSphere=patch.geometry.boundingSphere.clone();
      const mesh=new T.Mesh(shape,tuft);
      mesh.name='Woodland regeneration';
      mesh.onBeforeRender=(_renderer,_scene,camera)=>{
        shape.drawRange.count=shape.boundingSphere.distanceToPoint(camera.position)>90?0:Infinity;
      };
      patch.add(mesh);
    }
    function understory(tile,ox,oz) {
      const {pos,mask}=tile;
      let seed=Math.imul(ox+93,219829)^Math.imul(oz-347,803189);
      const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
      const feet=[],grade=[],exposure=[];
      const field=tile.mesh.geometry.attributes.exposure.array;
      // Low black-spruce understory, broken up by the existing
      // moisture bands. Keep the worn camp landing and shore clear.
      const boreal=region==='labrador';
      const num=rockWall?(onPhone?54:72):boreal?(onPhone?47:68):(onPhone?39:56);
      for(let row=0;row<num;row++)for(let col=0;col<num;col++){
        const x=(col+rand())*span/num,z=(row+rand())*span/num;
        const u=x/spacing,v=z/spacing,i=Math.floor(u),j=Math.floor(v),fx=u-i,fz=v-j;
        const reverse=fx+fz>1,sign=reverse?-1:1;
        const k=j*count+i+(reverse?count+1:0),a=k+sign,b=k+sign*count;
        const X=reverse?1-fx:fx,Z=reverse?1-fz:fz;
        // Every corner must clear the same visibility threshold as bedAt.
        const support=Math.min(mask[4*k+3],mask[4*a+3],mask[4*b+3]);
        if(support<=.25||(!boreal&&support<.31)||mask[4*k]>.92||mask[4*k+1]>(boreal?.79:.41))continue;
        const wx=ox+x,wz=oz+z;
        const land=landAt(wx,wz),wooded=land===1;
        const band=field[3*k+2]*(1-X-Z)+field[3*a+2]*X+field[3*b+2]*Z;
        if(boreal&&Math.hypot(wx+28,wz-1752)<8.5)continue;
        if(rand()>(boreal?.95:wooded?.71:region==='canyon'?.19:1)*(.19+.91*band))continue;
        const y=pos[k*3+1],dx=pos[a*3+1]-y,dz=pos[b*3+1]-y;
        const slope2=(dx*dx+dz*dz)/(spacing*spacing);
        if(slope2>.82)continue;
        // The measured Reinebringen face reaches beyond the WorldCover
        // grid. Use its exposed turf only on supported moderate slopes.
        const fell=land===0&&rockWall&&rockWall.edge(wx,wz)>.97;
        if((!fell&&![1,2,3,9,11].includes(land))||world.openRoadAt?.(wx,wz,.4))continue;
        const base=y+dx*X+dz*Z;
        // The coarser site mask interpolates across narrow inlets. Check
        // the actual root as well, including creeks below the tree line.
        const water=world.channelWater?.(wx,wz);
        if((world.landscape?.outcrops?.clearance(wx,wz)??-Infinity)>base+.09||
           (Number.isFinite(water)&&water>base-.24)||world.habitat?.wet(wx,wz,base)||
           world.glacierDistance?.(wx,wz)>0||world.blockVegetationAt?.(wx,wz,base)||
           (world.buildings?.clearance(wx,wz)??-Infinity)>base+.09)continue;
        const rockiness=mask[4*k]*(1-X-Z)+mask[4*a]*X+mask[4*b]*Z;
        // Leave ledges bare. Shorter plants can root in sloping, mapped
        // woodland and in gaps between scree, away from bare faces.
        const hold=1-ramp(.40,.90,rockiness);
        if(hold<.08)continue;
        const height=(.22+.78*hold)*(boreal?.26+.68*rand():.14+.43*rand())*(.65+.78*band)*(wooded?1.13:1.);
        // Decimetre ferns under denser crowns give way to spreading
        // groups of young willow at forest edges. Keep the existing road,
        // building and water exclusions for every new root.
        const clump=wooded?Math.min(1.32,height*(1.22+1.09*band)):
          Math.min(.85,height*(dry?1.14:fell?1.52:1.35));
        // Spear grass and sedges form taller tufts on the wet,
        // sheltered side of open meadow. Preserve rooted fern sizes.
        const meadow=land===3||land===9;
        // Shorter stalks out on the exposed floodplain, with taller
        // clusters following the same pockets of moisture as the bed.
        const shortGrass=meadow&&(region==='surry'||region==='dixville');
        const shortMeadow=region==='yosemite'&&meadow
          ? ramp(0,48,Math.min(wx+1125,-573-wx,wz-850,1175-wz)) : 0;
        // Keep the open Yosemite meadow's existing shoots sub-shrub scale.
        // Woodland regeneration, root placement and the display shader stay unchanged.
        const stalkScale=shortGrass?.49+.34*band:1-shortMeadow*(.72-.36*band);
        feet.push(wx,base,wz,meadow?stalkScale*Math.min(1.09,clump*(1.25+.47*band)):clump);
        // Carry the terrain triangle's horizon and metre-scale moisture
        // into the plant. Both ends of a tile sample the same terrain.
        const direct=field[3*k]*(1-X-Z)+field[3*a]*X+field[3*b]*Z;
        exposure.push(direct,band,meadow?1:0);
        grade.push(sign*dx/spacing,sign*dz/spacing,rand()*6.283,(wooded?-1:1)*(.12+.29*rand()+.53*(1.-band)));
      }
      if(!feet.length)return null;
      const g=new T.InstancedBufferGeometry(),p=[],uv=[],faces=[];
      // Each bent spray has its own bearing, height and radial reach.
      // Narrow basal leaves let the underlying ground show between plants.
      const sprays=onPhone?4:6;
      for(let i=0;i<sprays;i++){
        const angle=i*2.39996323,x=Math.cos(angle),z=Math.sin(angle),first=p.length/3;
        const rise=.64+.30*Math.cos(i*1.72),reach=1.27-.79*rise;
        for(const t of [0,.49,1]){
          const r=.045+reach*t*t,w=.22+.40*Math.sin(2.31*t);
          for(const sign of [-1,1]){
            p.push(x*r-z*sign*w,rise*(t-.06),z*r+x*sign*w);
            // Use the last strip as a seed stalk only on meadow roots.
            uv.push((sign+1)/2+(i===sprays-1?2:0),t);
          }
        }
        for(const k of [first,first+2])faces.push(k,k+1,k+2,k+2,k+1,k+3);
      }
      g.setIndex(faces);g.setAttribute('position',new T.Float32BufferAttribute(p,3));
      g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      g.setAttribute('foot',new T.InstancedBufferAttribute(new Float32Array(feet),4));
      g.setAttribute('grade',new T.InstancedBufferAttribute(new Float32Array(grade),4));
      g.setAttribute('rootLight',new T.InstancedBufferAttribute(new Float32Array(exposure),3));
      g.instanceCount=feet.length/4;
      g.boundingSphere=tile.mesh.geometry.boundingSphere.clone();g.boundingSphere.radius+=3;
      const patch=new T.Mesh(g,tuft);patch.name='Low meadow and fern cover';
      // A descending bank and its reflection have different viewpoints.
      // Skip whole patches outside the last staggered fade for either camera.
      patch.onBeforeRender=(renderer,_scene,camera)=>{
        renderer?.getCurrentViewport(tuftViewport);
        g.drawRange.count=g.boundingSphere.distanceToPoint(camera.position)>(onPhone?83:91)?0:Infinity;
      };
      regrowth(patch,feet,grade,exposure);
      world.receiveWeather?.(patch);
      group.add(patch);return patch;
    }
    // Loose fragments on the local relief. A cluster sits on the same
    // triangle as the understory. The largest grains rise less than 8 cm.
    const scree=new T.ShaderMaterial({
      uniforms,side:T.DoubleSide,
      vertexShader:`
        attribute vec4 bed,shape;
        varying vec3 worldStone;
        varying vec2 grit;
        uniform vec2 who;
        void main(){
          float gap=max(distance(who,bed.xz),.64*distance(cameraPosition,bed.xyz));
          if(gap>=47.){gl_Position=vec4(2.,2.,2.,1.);return;}
          float coverage=1.-smoothstep(24.,47.,gap);
          float size=bed.w*coverage;
          float c=cos(shape.z),s=sin(shape.z);
          vec2 q=position.xz*vec2(.76+shape.w*.47,.61);
          vec2 offset=mat2(c,s,-s,c)*q*size;
          float relief=min(${region==='swiss'?'.34':'.078'},size*(.31+.28*shape.w))*position.y;
          worldStone=bed.xyz+vec3(offset.x,dot(offset,shape.xy)+relief,offset.y);
          grit=vec2(position.y,shape.w);
          gl_Position=projectionMatrix*viewMatrix*vec4(worldStone,1.);
        }`,
      fragmentShader:`
        uniform sampler2D rockMap,shadowField;
        uniform vec2 fieldCenter;
        uniform vec3 rockTone,sun;
        uniform float moon;
        varying vec3 worldStone;
        varying vec2 grit;
        void main(){
          vec3 n=normalize(cross(dFdx(worldStone),dFdy(worldStone)));
          vec4 scan=texture2D(rockMap,worldStone.xz*.83+grit.y);
          float daylight=texture2D(shadowField,(worldStone.xz-fieldCenter)/512.+.5).r;
          float facet=max(.0,dot(sun,n));
          float edge=smoothstep(.0,.84,grit.x);
          ${region==='swiss'?'scan.rgb=vec3(dot(scan.rgb,vec3(.30,.59,.11))*1.4)*vec3(.99,1.,1.01);':''}
          vec3 grain=mix(rockTone,scan.rgb,.64)*(.30+.52*grit.y);
          vec3 bounce=vec3(.41,.49,.59)*(.37+.58*max(0.,n.y));
          vec3 beam=vec3(1.24,1.04,.84)*facet*daylight;
          vec3 light=(bounce+beam)*(.16+.78*edge)*(.37+.63*daylight)*mix(1.,.31,moon);
          gl_FragColor=vec4(grain*light,1.);
          #include <colorspace_fragment>
        }`
    });
    function fragments({pos,mask},ox,oz){
      const beds=[],shapes=[];
      let seed=Math.imul(ox+311,271003)^Math.imul(oz-25,389311);
      const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
      const bands=onPhone?59:116;
      for(let i=0;i<bands;i++){
        const cx=rand()*span,cz=rand()*span,angle=6.283*rand();
        const east=Math.cos(angle),south=Math.sin(angle);
        const k=4*(Math.floor(cz/spacing)*count+Math.floor(cx/spacing));
        const bank=mask[k+1],v0=k/4;let exposed=Math.max(bank,mask[k]);
        // Fallen limestone also lies about in the turf of Oeschinensee's banks.
        if(region==='swiss'&&Math.hypot(pos[3*v0+4]-pos[3*v0+1],pos[3*(v0+count)+1]-pos[3*v0+1])>.24*spacing)exposed=Math.max(exposed,.24);
        if(mask[k+3]<.28||exposed<.23||rand()>exposed)continue;
        for(let j=0;j<(onPhone?13:26);j++){
          const run=6.*(rand()-.5),cross=(rand()-.5)*(1.2+.52*Math.abs(run));
          const x=cx+run*east-cross*south,z=cz+run*south+cross*east;
          if(x<0||z<0||x>=span||z>=span)continue;
          const u=x/spacing,v=z/spacing,a=Math.floor(u),b=Math.floor(v);
          const fx=u-a,fz=v-b,reverse=fx+fz>1,step=reverse?-1:1;
          const p=b*count+a+(reverse?count+1:0),q=p+step,r=p+step*count;
          if(Math.min(mask[4*p+3],mask[4*q+3],mask[4*r+3])<.28)continue;
          const y=pos[3*p+1],dx=pos[3*q+1]-y,dz=pos[3*r+1]-y;
          if(dx*dx+dz*dz>.69*spacing*spacing)continue;
          const h=y+(reverse?dx*(1-fx)+dz*(1-fz):dx*fx+dz*fz);
          const wx=ox+x,wz=oz+z;
          if((Number.isFinite(level)&&h<=level+.35)||world.openRoadAt?.(wx,wz,.28)||world.blocksLooseStone?.(wx,wz)||
             world.glacierDistance?.(wx,wz)>0||world.habitat?.wet(wx,wz,h)||
             (world.landscape?.outcrops?.clearance(wx,wz)??-Infinity)>h+.09||
             (world.buildings?.clearance(wx,wz)??-Infinity)>h+.09)continue;
          let size=(.045+.26*rand()**2)*(1.-.16*Math.abs(run));
          if(region==='swiss'&&j===0&&rand()<.4)size=.35+.55*rand()**2;
          beds.push(wx,h,wz,size);
          shapes.push(dx*step/spacing,dz*step/spacing,angle+2.7*rand(),rand());
        }
      }
      if(!beds.length)return null;
      const geo=new T.InstancedBufferGeometry(),verts=[],faces=[];
      for(let j=0;j<6;j++){
        const t=j*Math.PI/3,x=Math.cos(t),z=Math.sin(t),a=2*j,b=(a+2)%12;
        verts.push(x,-.27,z,.62*x+.09,.48+.19*Math.sin(3.7*j),.58*z-.11);
        faces.push(a,a+1,b,b,a+1,b+1,a+1,12,b+1);
      }
      verts.push(-.14,1.,.08);
      geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));geo.setIndex(faces);
      geo.setAttribute('bed',new T.InstancedBufferAttribute(new Float32Array(beds),4));
      geo.setAttribute('shape',new T.InstancedBufferAttribute(new Float32Array(shapes),4));
      geo.instanceCount=beds.length/4;
      geo.boundingSphere=new T.Box3().setFromBufferAttribute(new T.BufferAttribute(pos,3)).getBoundingSphere(new T.Sphere());
      geo.boundingSphere.radius+=.5;
      const mesh=new T.Mesh(geo,scree);mesh.name='Loose shingle and scree';
      // At altitude even the nearest point on this tile can be
      // outside the 47 m fade. The lake mirror has its own camera.
      mesh.onBeforeRender=(_renderer,_scene,camera)=>{
        geo.drawRange.count=geo.boundingSphere.distanceToPoint(camera.position)>75?0:Infinity;
      };
      group.add(mesh);return mesh;
    }
    // The relief lattice and the measured rock are different triangulations.
    // At a crossing the opaque survey can poke through the coloured veneer.
    // Carry the veneer onto just the exposed portion of each survey triangle.
    // Positions, clearance, plant roots and the opaque depth pass stay intact.
    // The coarse world grids are also surveyed surfaces. Snapshot their
    // detailed indices before distant simplification can replace them.
    // Only ordinary elevation grids opt in. Shadow casters can also be
    // bridges, trees, glass roofs and buildings above protected sites.
    const surveys=[];
    scene.traverse?.(o=>{
      if(o.userData?.reliefBase&&o.geometry?.index){
        const g=o.geometry;
        if(!g.boundingBox)g.computeBoundingBox();
        surveys.push({g,box:g.boundingBox,index:g.index,base:true});
        return;
      }
      if(!o.userData?.aerieLandform&&o!==world.landformMesh)return;
      for(const mesh of o.children){
        if(!mesh.isMesh||mesh.userData.distantIsland||!mesh.geometry.index)continue;
        const g=mesh.geometry;
        if(!g.boundingBox)g.computeBoundingBox();
        surveys.push({g,box:g.boundingBox,index:g.index});
      }
    });
    // Only index sections reached in flight. Reuse the face lists while
    // streaming rows of tiles, including on a return to the same ledge.
    function indexSection(g,index){
      const buckets=new Map(),p=g.attributes.position.array,ix=index.array;
      for(let i=0;i<ix.length;i+=3){
        const a=ix[i]*3,b=ix[i+1]*3,c=ix[i+2]*3;
        const x0=Math.floor(Math.min(p[a],p[b],p[c])/span),x1=Math.ceil(Math.max(p[a],p[b],p[c])/span);
        const z0=Math.floor(Math.min(p[a+2],p[b+2],p[c+2])/span),z1=Math.ceil(Math.max(p[a+2],p[b+2],p[c+2])/span);
        for(let z=z0;z<z1;z++)for(let x=x0;x<x1;x++){
          const id=key(x,z);
          if(!buckets.has(id))buckets.set(id,[]);
          buckets.get(id).push(i);
        }
      }
      return buckets;
    }
    function coverCrossings(tile,ox,oz){
      if(!surveys.length)return;
      const {pos,mask,mesh}=tile;
      const attr=mesh.geometry.attributes;
      const output=[],smooth=[],weights=[],exposure=[],faces=[];
      // Coordinates are relative to one two-metre relief triangle.
      // u and v run from the right-angle corner along its two short edges.
      function clip(poly,dx,dz,offset){
        const result=[];
        let p=poly[poly.length-1],a=p.u*dx+p.v*dz+offset;
        for(const q of poly){
          const b=q.u*dx+q.v*dz+offset;
          if((a<0&&b>0)||(a>0&&b<0)){
            const t=a/(a-b);
            result.push({u:p.u+t*(q.u-p.u),v:p.v+t*(q.v-p.v)});
          }
          if(b>=0)result.push(q);
          p=q;a=b;
        }
        return result;
      }
      function overlay(k,sign,ax,ay,az,bx,bz,cx,cz,gx,gz){
        const a=k+sign,b=k+sign*count;
        if(Math.max(mask[4*k+3],mask[4*a+3],mask[4*b+3])<.012)return;
        const x=pos[3*k],z=pos[3*k+2],step=spacing*sign;
        const y=ay+gx*(x-ax)+gz*(z-az);
        const gap=y-pos[3*k+1],du=step*gx,dv=step*gz;
        const gapU=y+du-pos[3*a+1],gapV=y+dv-pos[3*b+1];
        if(Math.max(gap,gapU,gapV)<=0)return;
        let poly=[{u:(ax-x)/step,v:(az-z)/step},{u:(bx-x)/step,v:(bz-z)/step},{u:(cx-x)/step,v:(cz-z)/step}];
        poly=clip(poly,1,0,0);if(poly.length<3)return;
        poly=clip(poly,0,1,0);if(poly.length<3)return;
        poly=clip(poly,-1,-1,1);if(poly.length<3)return;
        poly=clip(poly,gapU-gap,gapV-gap,gap);if(poly.length<3)return;
        const start=output.length/3;
        for(const {u,v} of poly){
          const w=1-u-v;
          output.push(x+step*u,y+du*u+dv*v,z+step*v);
          function copy(array,size,to){
            for(let n=0;n<size;n++)to.push(w*array[size*k+n]+u*array[size*a+n]+v*array[size*b+n]);
          }
          copy(attr.normal.array,3,smooth);copy(mask,4,weights);copy(attr.exposure.array,3,exposure);
        }
        for(let i=2;i<poly.length;i++)faces.push(start,start+i-1,start+i);
      }
      for(const section of surveys){
        const {g,box,index}=section;
        if(box.max.x<=ox||box.min.x>=ox+span||box.max.z<=oz||box.min.z>=oz+span)continue;
        if(section.base&&surveys.some(other=>!other.base&&other.box.min.x<ox+span&&other.box.max.x>ox&&
           other.box.min.z<oz+span&&other.box.max.z>oz))continue;
        const p=g.attributes.position.array,ix=index.array;
        if(!section.tiles)section.tiles=indexSection(g,index);
        for(const i of section.tiles.get(key(ox/span,oz/span))||[]){
          const a=ix[i]*3,b=ix[i+1]*3,c=ix[i+2]*3;
          const ax=p[a],bx=p[b],cx=p[c],az=p[a+2],bz=p[b+2],cz=p[c+2];
          const left=Math.max(0,Math.floor((Math.min(ax,bx,cx)-ox)/spacing));
          const right=Math.min(intervals,Math.ceil((Math.max(ax,bx,cx)-ox)/spacing));
          if(left>=right)continue;
          const top=Math.max(0,Math.floor((Math.min(az,bz,cz)-oz)/spacing));
          const bottom=Math.min(intervals,Math.ceil((Math.max(az,bz,cz)-oz)/spacing));
          if(top>=bottom)continue;
          const det=(bx-ax)*(cz-az)-(bz-az)*(cx-ax);
          if(det>=-1e-6)continue;
          const ay=p[a+1],dy=p[b+1]-ay,dh=p[c+1]-ay;
          const gx=(dy*(cz-az)-dh*(bz-az))/det,gz=((bx-ax)*dh-(cx-ax)*dy)/det;
          for(let j=top;j<bottom;j++)for(let t=left;t<right;t++){
            const k=j*count+t;
            overlay(k,1,ax,ay,az,bx,bz,cx,cz,gx,gz);
            overlay(k+count+1,-1,ax,ay,az,bx,bz,cx,cz,gx,gz);
          }
        }
      }
      if(!faces.length)return;
      // One draw per tile. The original bed arrays remain the only source
      // for bedAt, vegetation placement and collision queries.
      const g=mesh.geometry,first=pos.length/3;
      for(const [name,extra] of Object.entries({position:output,normal:smooth,landMask:weights,exposure})){
        const {array,itemSize}=attr[name],combined=new Float32Array(array.length+extra.length);
        combined.set(array);combined.set(extra,array.length);
        g.setAttribute(name,new T.BufferAttribute(combined,itemSize));
      }
      const Index=first+output.length/3>65535?Uint32Array:Uint16Array;
      const joined=new Index(indices.length+faces.length);
      joined.set(indices);
      for(let i=0;i<faces.length;i++)joined[indices.length+i]=first+faces[i];
      g.setIndex(new T.BufferAttribute(joined,1));g.computeBoundingSphere();
    }
    // The nearest seven tiles across have a full ring of neighbours.
    // Measure the horizon only once, after that ring is in memory.
    function skyWindow(tile){
      const g=tile.mesh.geometry,light=g.attributes.bedHorizon;
      const values=light.array,pos=tile.pos;
      const around=[];
      for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)
        around.push(grid.get(key(tile.x+i,tile.z+j))?.pos);
      function at(x,z,h){
        const dx=x<0?-1:x>intervals?1:0,dz=z<0?-1:z>intervals?1:0;
        const m=around[4+dx+dz*3];
        return m?m[3*((z-dz*intervals)*count+x-dx*intervals)+1]:h;
      }
      const norm=Math.max(.01,Math.hypot(sun.x,sun.z));
      for(let j=0,k=0;j<count;j++)for(let i=0;i<count;i++,k++){
        const h=pos[k*3+1];
        let air=0,rim=0,beam=0;
        for(let z=-1;z<=1;z++)for(let x=-1;x<=1;x++){
          if(!x&&!z)continue;
          const inverse=x&&z ? Math.SQRT1_2 : 1;
          const near=(at(i+x,j+z,h)-h)*inverse/spacing;
          const far=(at(i+3*x,j+3*z,h)-h)*inverse/(3*spacing);
          const horizon=Math.max(near,far);
          const sector=Math.max(0,(x*sun.x+z*sun.z)*inverse/norm);
          air+=Math.max(0,horizon)/Math.sqrt(1+horizon*horizon);
          rim+=Math.min(1,Math.max(-1,.73*near+.27*far));
          const square=sector*sector,quad=square*square;
          beam=Math.max(beam,quad*quad*ramp(-.09,.29,horizon-sun.y/norm));
        }
        values[k*2]=Math.round(255*clamp(1-air*.13-rim*.052));
        values[k*2+1]=Math.round(255*clamp(.5-.29*rim-.24*beam));
      }
      // The survey can split a triangle into several visible fragments.
      // Give them the same interpolated horizon at the join.
      for(let k=count*count;k<light.count;k++){
        const x=clamp((g.attributes.position.getX(k)-span*tile.x)/span)*intervals;
        const z=clamp((g.attributes.position.getZ(k)-span*tile.z)/span)*intervals;
        const i=Math.min(intervals-1,Math.floor(x)),j=Math.min(intervals-1,Math.floor(z));
        const u=x-i,v=z-j;
        for(let c=0;c<2;c++){
          const id=2*(j*count+i)+c;
          const a=values[id],b=values[id+2],d=values[id+2*count],e=values[id+2*count+2];
          values[2*k+c]=Math.round(u+v<=1?a+(b-a)*u+(d-a)*v:e+(b-e)*(1-v)+(d-e)*(1-u));
        }
      }
      light.needsUpdate=true;
      tile.skyReady=true;
    }
    function clearTile(v){
      for(const child of v.herbs?.children||[])child.geometry.dispose();
      for(const mesh of [v.mesh,v.herbs,v.fragments])if(mesh){group.remove(mesh);mesh.geometry.dispose();}
    }
    // The fragment shader reaches zero at 153 m. Keep a metre of slack,
    // and leave the collision surface, plants and loose stones independent.
    function showRelief(){
      for(const tile of grid.values()){
        if(!tile.mesh)continue;
        const dx=Math.max(0,Math.abs(player.x-(tile.x+.5)*span)-span*.5);
        const dz=Math.max(0,Math.abs(player.y-(tile.z+.5)*span)-span*.5);
        tile.mesh.visible=dx*dx+dz*dz<=154*154;
      }
    }
    let lx=Infinity,lz=Infinity;
    // The four nearest perch boulders shade the turf around their feet.
    function seatBoulders(point){
      const near=(world.habitat?.exposureSlots?.()||[]).filter(slot=>{
        const p=slot.userData.site;return slot.visible&&p?.type==='rock'&&!p.existingSurface&&p.radius;
      }).map(slot=>slot.userData.site).sort((a,b)=>Math.hypot(a.x-point.x,a.z-point.z)-Math.hypot(b.x-point.x,b.z-point.z));
      uniforms.seatStone.value.forEach((seat,k)=>{
        const p=near[k];seat.set(p?.x||0,p?.z||0,p?.radius||0,0);
        if(p)uniforms.seatFace.value[k].set(p.direction.x,p.direction.z);
      });
    }
    function update(point,time=0) {
      forms?.time(time);tuftClock.value=time;
      player.set(point.x,point.z);fitVisibleWall(point);
      if(region==='swiss')seatBoulders(point);
      const cx=Math.floor(point.x/span),cz=Math.floor(point.z/span);
      if(cx===lx&&cz===lz)return showRelief();
      lx=cx;lz=cz;
      // Release the triangle bins for sections that have left the
      // streaming window. A return flight rebuilds them on demand.
      for(const section of surveys){
        if(!section.tiles)continue;
        const {min,max}=section.box;
        if(max.x<=(cx-4)*span||min.x>=(cx+5)*span||max.z<=(cz-4)*span||min.z>=(cz+5)*span)section.tiles=null;
      }
      for(const [k,v] of grid){if(Math.abs(v.x-cx)>4||Math.abs(v.z-cz)>4){clearTile(v);grid.delete(k);}}
      for(let b=cz-4;b<=cz+4;b++)for(let a=cx-4;a<=cx+4;a++){
        const k=key(a,b);if(!grid.has(k))grid.set(k,Object.assign(makeTile(a,b),{x:a,z:b}));
      }
      for(const v of grid.values()){
        const radius=Math.max(Math.abs(v.x-cx),Math.abs(v.z-cz));
        if(radius<=3&&v.mesh&&!v.skyReady)skyWindow(v);
        const adjacent=radius<=1;
        if(adjacent&&v.mesh&&v.fragments===undefined)v.fragments=fragments(v,v.x*span,v.z*span);
        if(v.fragments)v.fragments.visible=adjacent;
      }
      if(tuft)for(const v of grid.values()){
        const near=Math.max(Math.abs(v.x-cx),Math.abs(v.z-cz))<=2;
        if(v.mesh&&near&&v.herbs===undefined)v.herbs=understory(v,v.x*span,v.z*span);
        if(v.herbs)v.herbs.visible=near;
      }
      showRelief();
      if(forms){forms.rebuild(cx,cz);shade.update(cx,cz,forms.stones);}
    }
    function bedAt(x,z) {
      const a=Math.floor(x/span),b=Math.floor(z/span),tile=grid.get(key(a,b));
      if(!tile?.mesh)return -Infinity;
      const u=(x-a*span)/spacing,v=(z-b*span)/spacing,i=Math.min(intervals-1,Math.floor(u)),j=Math.min(intervals-1,Math.floor(v));
      const fx=u-i,fz=v-j,k=j*count+i;
      const tri=fx+fz<=1?[k,k+1,k+count,1-fx-fz,fx,fz]:[k+count+1,k+count,k+1,fx+fz-1,1-fx,1-fz];
      const val=(array,step,offset)=>array[tri[0]*step+offset]*tri[3]+array[tri[1]*step+offset]*tri[4]+array[tri[2]*step+offset]*tri[5];
      const coat=val(tile.mask,4,3)*(tableBacking?.(x,z)??1);
      return coat>.25?val(tile.pos,3,1):-Infinity;
    }
    forms=await window.makeFlightLandforms(T,world,group,site,bedAt,player,rockColor,plantColor,shade);
    function clearance(x,z){return Math.max(bedAt(x,z),forms.clearance(x,z));}
    return {update,clearance,group,ledges,groundMaterial:material,tuftMaterial:tuft,stats:forms.stats,stones:forms.stones,dispose(){forms.dispose();shade.dispose();scree.dispose();tuft?.dispose();for(const tile of grid.values())clearTile(tile);grid.clear();scene.remove(group);material.dispose();maps.forEach(t=>t.dispose());}};
  };
})();
