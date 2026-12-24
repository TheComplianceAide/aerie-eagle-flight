// A regional photograph and its measured grazing light cover the landscape.
(() => {
  const bounds = {
    acadia: [-4800,-4800,4800,4800], alaska: [-7200,-7200,7200,7200],
    canyon: [-3500,-3500,3500,3500], crater: [-7400,-7100,7500,7150],
    dixville: [-4400,-4400,4400,4400], labrador: [-4800,-4800,4800,4800],
    lofoten: [-6500,-6500,6500,6500], moosehead: [-9300,-8800,18200,12400],
    surry: [-9200,-6600,6600,9400], swiss: [-5000,-5000,5000,5000],
    winnipesaukee: [-17700,-10400,12200,8400], yellowstone: [-6200,-12200,6200,6300],
    yosemite: [-6100,-5900,6100,5900]
  };
  window.aerieLandscapeBounds=bounds;
  const approaches={
    acadia:[120,380,1350],canyon:[-360,-20,1425],crater:[-2910,1140,1675],
    dixville:[-230,125,1300],moosehead:[760,-260,1400],surry:[-400,-2240,1350],
    swiss:[360,120,1280],winnipesaukee:[1110,7060,1420],
    yellowstone:[-350,-260,1350],yosemite:[-3500,1280,1720]
  };

  window.prepareLandscapeRidges=async function(region) {
    if(!['lofoten','yosemite','crater'].includes(region))return null;
    const file='landscape/'+region+'-ridges.bin';
    const response=await fetch(window.aerieAssetURL?.(file)||file);
    if(!response.ok)throw Error('Ridge survey returned '+response.status+' for '+region);
    let buffer;
    if(typeof DecompressionStream==='function')buffer=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    else if(window.pako)buffer=window.pako.inflate(new Uint8Array(await response.arrayBuffer())).buffer;
    else throw Error('This browser cannot inflate the additional ridge survey.');
    const grid=new Int16Array(buffer);
    const size=1025,last=size-1;
    if(grid.length!==size*size)throw Error('Invalid ridge survey dimensions for '+region);
    for(let start=0;start<grid.length;start+=size){
      for(let i=start+1;i<start+size;i++)grid[i]+=grid[i-1];
    }
    // Samples share the near survey's exact endpoints and quarter-metre datum.
    // Charted shore and inset surveys keep their own more detailed elevation.
    return (x,z,half,native,water)=>{
      const fade=Math.min(1,Math.max(0,(half-Math.max(Math.abs(x),Math.abs(z)))/140),
        Number.isFinite(water)?Math.min(1,Math.max(0,(native-water-3)/15)):1);
      if(fade===0)return native;
      const col=(.5+x/(2*half))*last,row=(.5+z/(2*half))*last;
      const i=Math.min(last-1,Math.floor(col)),j=Math.min(last-1,Math.floor(row)),k=j*size+i;
      const a=col-i,b=row-j;
      const metres=.25*((1-b)*(grid[k]+a*(grid[k+1]-grid[k]))+
        b*(grid[k+size]+a*(grid[k+size+1]-grid[k+size])));
      return native+(metres-native)*fade*fade*(3-2*fade);
    };
  };

  const uniforms = `
    uniform sampler2D landscapeSheet;
    uniform vec4 landscapeBounds;
    uniform vec2 landscapeScale;
    uniform vec3 landscapeSky,landscapeBeam,landscapeAir;
    uniform vec3 landscapeStation;
    uniform vec4 landscapeInset,landscapeForest,landscapeMineral,departurePhotoRect,groundWallRect;
    uniform vec3 departureWindow;
    vec2 departureUV(vec2 xz){return .5+(xz-departureWindow.xy)*departureWindow.z;}
    float departureWeight(vec2 uv){
      vec2 edges=min(uv,1.-uv);return smoothstep(.002,.060,min(edges.x,edges.y));
    }
    vec4 departurePhoto(vec2 uv){
      return texture2D(landscapeSheet,departurePhotoRect.xy+clamp(uv,.001,.999)*departurePhotoRect.zw);
    }
    vec3 photographedCrown(vec2 xz,vec3 original){
      if(departurePhotoRect.z==0.)return original;
      vec2 uv=departureUV(xz);float weight=departureWeight(uv);
      if(weight<=0.)return original;

      // Root spacing is inferred in parts of the forest. Average a whole tree top
      // so that a single shaded twig or soil pixel cannot recolour a full tree.
      vec3 stand=textureLod(landscapeSheet,departurePhotoRect.xy+clamp(uv,.001,.999)*departurePhotoRect.zw,2.).rgb;

      float vegetation=smoothstep(-.04,.06,stand.g-stand.r)*smoothstep(-.02,.07,stand.g-stand.b);
      vec3 leafy=mix(original,stand,vegetation*.86);
      return mix(original,leafy,weight);
    }
    uniform float landscapeLevel;
    vec2 landscapeUV(vec2 xz) {return (xz-landscapeBounds.xy)*landscapeBounds.zw;}
    vec4 landscapeSurvey(vec2 uv) {
      return texture2D(landscapeSheet,clamp(uv,.0005,.9995)*landscapeScale);
    }
    vec2 approachUV(vec2 xz){return .5+(xz-landscapeStation.xy)*landscapeStation.z;}
    float approachWeight(vec2 uv){vec2 edge=min(uv,1.-uv);return smoothstep(.0,.062,min(edge.x,edge.y));}
    vec4 approachPhoto(vec2 uv){return texture2D(landscapeSheet,landscapeInset.xy+clamp(uv,.001,.999)*landscapeInset.zw);}
    vec4 canopyObservation(vec2 xz){
      if(landscapeForest.z<=0.)return vec4(0.,0.,0.,1.);
      vec2 uv=clamp(landscapeUV(xz),.001,.999);
      vec4 h=texture2D(landscapeSheet,landscapeForest.xy+uv*landscapeForest.zw);
      if(landscapeStation.z>0.){
        vec2 local=approachUV(xz);float amount=approachWeight(local);
        if(amount>0.)h=mix(h,texture2D(landscapeSheet,landscapeForest.xy+
          (vec2(1.,0.)+clamp(local,.001,.999))*landscapeForest.zw),amount);
      }
      return h;
    }
  `;

  // Both projections return coordinates within the field photograph and the
  // source-camera depth in metres. Coordinates use the offline camera fits.
  const fieldCameras={
    lofoten:`vec3 fieldPosition(vec3 p){
      vec3 q=p-vec3(1347.75521,443.533,4966.44678);
      float depth=max(1.,length(q.xz)),a=atan(q.x,-q.z);
      float u=625.+366.15111*(mod(a-radians(17.647453)+3.14159265,6.28318531)-3.14159265);
      float v=115.977273-366.15111*q.y/depth-4.97965*sin(a)-1.64980*cos(a);
      return vec3((u-274.)/420.,(v-76.)/157.5,depth);
    }`,
    yosemite:`vec3 fieldPosition(vec3 p){
      vec3 q=p-vec3(-4628.,1338.978,1787.);
      float depth=dot(q,vec3(.987007,.144950,-.069329));
      vec2 xy=vec2(dot(q,vec3(.0761854,-.0422918,.996196)),dot(q,vec3(-.141467,.988535,.0527855)))/max(1.,depth);
      xy*=725.25389*(1.+.01541452*dot(xy,xy));
      return vec3((450.+xy.x)/900.,(253.125-xy.y-65.)/337.5,depth);
    }`
  };
  const fieldSample=`
    vec3 fieldStone(vec3 ground,vec3 p,vec3 daylight,float strength){
      vec3 position=fieldPosition(p);
      vec2 edge=min(position.xy,1.-position.xy);
      if(min(edge.x,edge.y)<=0.||position.z<=0.)return ground;
      vec2 uv=vec2(position.x,1.25+.375*position.y)*landscapeScale;
      vec4 capture=texture2D(landscapeSheet,uv);
      float d=(capture.a-.24)/.70;float metres=16000.*d*d;
      float tolerance=23.+.018*position.z;
      float visible=(1.-smoothstep(tolerance,2.8*tolerance,abs(metres-position.z)))*
        (1.-smoothstep(.94,.975,capture.a))*smoothstep(.001,.084,min(edge.x,edge.y));
      // Match the registered surface's exposure to its surroundings, retaining
      // the photographed colour of walls, gullies and ledges under local light.
      vec3 broad=textureLod(landscapeSheet,uv,5.).rgb;
      vec3 coarse=pow(max(broad,vec3(.001)),vec3(2.2))*daylight;
      vec3 luma=vec3(.24,.61,.15);
      float gain=clamp((dot(ground,luma)+.024)/(dot(coarse,luma)+.024),.35,2.6);
      vec3 film=pow(max(capture.rgb,vec3(.002)),vec3(2.2))*daylight*pow(gain,.76);
      vec3 fine=clamp((capture.rgb+.05)/(broad+.05),vec3(.42),vec3(1.83));
      return mix(ground,film*pow(fine,vec3(.22)),visible*strength);
    }`;

  const kineoField=`
    vec3 kineoPhoto(vec3 ground,vec3 p,vec3 n,vec3 sun){
      if(groundWallRect.z<=0.||p.x< -1090.||p.x>750.||p.z< -2300.||p.z> -40.)return ground;
      vec3 q=p-vec3(-124.37132,315.23,911.90602);
      vec2 heading=vec2(sin(-.153239734155),-cos(-.153239734155));
      float depth=dot(q.xz,heading);
      if(depth<330.||depth>3450.)return ground;
      float u=320.+715.490878124*dot(q.xz,vec2(-heading.y,heading.x))/depth;
      float incline=q.y/depth,t=tan(.154812004852);
      float v=240.-715.490878124*(incline-t)/(1.+incline*t)+(u-320.)*.0198198318765;
      vec2 uv=vec2(u/640.,(v-214.)/144.);
      vec2 edge=min(uv,1.-uv);if(min(edge.x,edge.y)<=0.)return ground;
      vec4 source=texture2D(landscapeSheet,groundWallRect.xy+uv*groundWallRect.zw*vec2(1.,.5));
      float support=texture2D(landscapeSheet,groundWallRect.xy+vec2(uv.x,.5+.5*uv.y)*groundWallRect.zw).r;
      float d=(source.a-.24)/.70,front=3600.*d*d;
      float face=smoothstep(.085,.55,1.-n.y)*smoothstep(.30,.72,dot(n,-normalize(q)));
      float confidence=support*face*(1.-smoothstep(14.,52.,abs(front-depth)))*smoothstep(.002,.065,min(edge.x,edge.y));
      if(confidence<=.002)return ground;
      vec4 survey=aerieTerrainField(p.xz);
      float sky=.48+.44*clamp((survey.a-.52)/.48,0.,1.);
      vec3 illumination=landscapeSky*sky+landscapeBeam*survey.b*max(0.,dot(n,sun));
      vec3 rhyolite=pow(max(source.rgb,vec3(.002)),vec3(2.2))*illumination;
      return mix(ground,rhyolite*vec3(1.66,1.43,1.10),smoothstep(.02,.66,confidence)*.88);
    }
    vec3 kineoWall(vec3 ground,vec3 p,vec3 n,vec3 sun){
      vec3 stone=kineoPhoto(ground,p,n,sun);
      if(groundScanRect.z<=0.)return stone;
      // At a close pass the field photograph covers many pixels per
      // sample. Trace beneath its shelves in the vertical plane of the
      // cliff. Altitude and strike remain fixed even on the overhang.
      vec2 strike=vec2(.62,.785);
      float run=dot(strike,p.xz);
      float lift=.17*run+.78*sin(run*.18+p.y*.056);
      vec2 face=vec2(run-.105*p.y,-p.y+lift);
      vec3 tone,normal,fine,grain;
      aerieReadScan(face/vec2(39.,94.),0.,tone,normal);
      aerieReadScan(mat2(.8,.6,-.6,.8)*face/vec2(16.,23.),0.,fine,grain);
      float textureY=dot(tone*.67+fine*.33,vec3(.24,.61,.15));
      float aperture=smoothstep(.40,.98,normal.z*.64+.36*grain.z);
      float skyLip=clamp(.56+.37*n.y-.91*normal.y-.46*grain.y,0.,1.);
      float light=clamp(3.14*(textureY-.90)+1.24*(skyLip-.45)-1.67*(1.-aperture),-2.4,1.67);
      vec3 tint=mix(vec3(.53,.77,.95),vec3(1.96,1.49,1.04),skyLip);
      vec3 slab=stone*tint+vec3(.137,.128,.119)*landscapeSky*aperture*(.49+.84*skyLip);
      return mix(stone,slab*exp2(light),.95*(1.-smoothstep(280.,760.,distance(cameraPosition,p))));
    }`;
  const surface = `
    float landscapeLuma(vec3 rgb) {return dot(rgb,vec3(.24,.61,.15));}
    vec3 landscapeCapture(vec2 p,float material) {
      // Mirror real photo intervals rather than restarting a stripe at the tile border.
      vec2 uv=.007+.986*(1.-abs(2.*fract(p*.5)-1.));
      return texture2D(landscapeSheet,landscapeScale*vec2((material+uv.x)*.25,1.+uv.y*.25)).rgb*2.-1.;
    }
    vec4 aerieMineralSample(vec2 uv) {
      vec2 tile=1.-abs(2.*fract(uv*.5)-1.);
      vec2 scale=(1.-2.*mod(floor(uv),2.))*.992*landscapeMineral.zw;
      return textureGrad(landscapeSheet,landscapeMineral.xy+(.004+.992*tile)*landscapeMineral.zw,
                         dFdx(uv)*scale,dFdy(uv)*scale);
    }
    vec3 aerieSurfaceFractures(vec3 ground,vec3 p,vec3 n,vec3 sun,vec3 ray,float exposed,float d) {
      float side=smoothstep(.20,.80,abs(n.x)/(abs(n.x)+abs(n.z)+.001));
      vec2 v0=vec2(-p.x,p.y+.09*p.x),v1=vec2(p.z,p.y-.075*p.z);
      // The joints run up each face in world metres. A broad fracture pattern
      // meets a finer mineral surface as the eagle approaches the wall.
      vec2 view0=vec2(-ray.x,ray.y),view1=vec2(ray.z,ray.y);
      float drift=.105*(1.-smoothstep(110.,390.,d));
      vec2 a=v0/19.6+vec2(.39,.15),b=v1/22.4+vec2(.18,.57);
      vec4 major=mix(aerieMineralSample(a),aerieMineralSample(b),side);
      float h=2.*major.a-1.;
      vec4 cut=mix(aerieMineralSample(a+view0*(h-.5)*drift),aerieMineralSample(b+view1*(h-.5)*drift),side);
      vec2 shear=vec2(.11*p.y,-.04*(p.x+p.z));
      vec4 grain=mix(aerieMineralSample((v0+shear)/3.43),aerieMineralSample((v1+shear)/4.07),side);
      float fine=1.-smoothstep(140.,920.,d);
      vec2 normalXY=(cut.gb*2.-1.)*.76+(grain.gb*2.-1.)*.35*fine;
      vec3 tangent=normalize(mix(vec3(-1.,0.,0.),vec3(0.,0.,1.),side));
      vec3 resolved=normalize(n+tangent*normalXY.x+vec3(0.,normalXY.y,0.));
      float relight=.83*(max(0.,dot(resolved,sun))-max(0.,dot(n,sun)))*(.32+.68*exposed);
      float recess=mix(.74,1.05,smoothstep(.16,.74,2.*cut.a-1.));
      float mineral=.52+1.07*cut.r+(grain.r-.5)*.55*fine;
      return max(ground,vec3(.009))*(mineral+relight)*recess;
    }
    // Project the regional scans onto the ground and both wall axes in metres.
    // Break up mirror symmetry at the scale of ravines, retain the smaller joints
    // on the sun-facing side. Sample the same field from the reflected camera.
    vec3 brokenLight(vec3 base,vec3 p,vec3 n,vec3 sun,float d,float forest,float protect) {
      float weight=protect*(1.-smoothstep(7200.,16000.,d));
      if(weight<.01||groundScanRect.z<=0.)return base;
      vec3 axes=n*n;axes*=axes;axes/=max(.001,axes.x+axes.y+axes.z);
      vec2 uv=mat2(.94,.341,-.341,.94)*p.xz;
      vec2 warp=vec2(sin(.013*p.z+.005*p.x)+.42*sin(.026*p.x),
                     cos(.014*p.x-.003*p.z)+.37*sin(.021*p.z));
      vec2 valley=uv/327.+.072*warp;
      vec3 top,relief;
      aerieReadScan(valley,0.,top,relief);
      float steep=1.-axes.y;
      float bare=1.-.85*forest;
      vec3 sunSlope=vec3(.94*sun.x+.341*sun.z,-.341*sun.x+.94*sun.z,sun.y);
      float ledge=dot(relief.xy,sunSlope.xy);
      if(steep>.015){
        vec2 joints=vec2(218.,295.);
        #ifdef LANDSCAPE_SANDSTONE
          joints=vec2(265.,94.);
        #endif
        vec2 shear=vec2(.15*p.y,.04*p.z-.07*p.x)+warp*12.;
        vec3 east,west,en,wn;
        aerieReadScan((vec2(p.z,-p.y)+shear)/joints,0.,east,en);
        aerieReadScan((vec2(-p.x,-p.y)-shear)/joints,0.,west,wn);
        top=axes.y*top+axes.x*east+axes.z*west;
        ledge=axes.y*ledge+axes.x*dot(en.xy,vec2(sun.z,-sun.y))+axes.z*dot(wn.xy,vec2(-sun.x,-sun.y));
        relief.z=dot(axes,vec3(en.z,relief.z,wn.z));
      }
      float stone=smoothstep(.12,.57,steep);
      float scale=mix(.48,1.,stone)*bare;
      float cut=clamp(landscapeLuma(top),.34,1.77);
      float direct=smoothstep(-.3,.65,dot(n,sun));
      float shadow=clamp(.8+relief.z*.24+ledge*(.45+1.65*direct),.39,1.62);
      float form=clamp(pow(cut,1.66)*shadow,.28,2.35);
      // Patchy incident light on the relief. Bands of light follow the solar
      // vector across the valley, so the crest and the basin are offset.
      vec2 overhead=(p.xz-p.y*sun.xz/max(.33,sun.y));
      vec2 q=mat2(.89,.456,-.456,.89)*overhead;
      vec3 skycut=landscapeCapture(q/vec2(4400.,2700.)+.21,1.);
      float gap=smoothstep(-.20,.17,skycut.r*.65+skycut.b*.42+.31*sin(q.y*.004+sin(.002*q.x)));
      float openSky=smoothstep(.20,.54,landscapeSky.g);
      vec3 daylight=mix(vec3(.59,.69,.81),vec3(1.45,1.27,1.06),gap);
      vec3 result=base*mix(1.,form,scale);
      result*=mix(vec3(1.),daylight,(.48+.52*direct)*openSky);
      // Incised drainage and fracture detail between the distant ridges
      // and the close scans. The strata follow elevation across each facet.
      float spine=smoothstep(.045,.48,steep)*bare*smoothstep(28.,250.,d);
      if(spine>.01&&landscapeMineral.z>0.){
        vec2 bed=vec2(.79*p.x+.61*p.z,-p.y+.12*p.x-.16*p.z);
        vec4 blocks=aerieMineralSample(bed/vec2(193.,147.)+.085*warp);
        vec4 grain=aerieMineralSample((bed+13.*warp.yx)/vec2(74.,56.));
        float recess=1.-smoothstep(.53,.82,blocks.a);
        float coarse=clamp((blocks.r-.46)*1.81+(grain.r-.46)*1.06+
                       (blocks.g-.5)*sun.x+.84*(grain.b-.5)*sun.y,-.71,.93);
        result*=mix(1.,(1.+coarse)*(1.09-.46*recess),spine*.82);
      }
      // On distant slopes separate overlapping ridgelines by their air paths.
      float path=smoothstep(640.,7600.,d)*openSky;
      result+=vec3(.009,.017,.030)*path*(1.-smoothstep(.09,.34,landscapeLuma(result)));
      return mix(base,result,weight);
    }
    // Read bends in the surveyed hillside on a metre scale. Opposing
    // normals diverge across a spur and face inward across a gully.
    vec3 hillsideLight(vec3 p,vec3 surface,vec3 sun,vec3 ground,float trees,float protect,float d){
      if(groundFarRect.z<=0.||protect<.01||d>14300.)return ground;
      vec2 centre=landscapeUV(p.xz);
      vec2 border=min(centre,1.-centre)/landscapeBounds.zw;
      float inside=smoothstep(0.,140.,min(border.x,border.y));
      if(inside<=0.)return ground;
      vec2 stepUV=landscapeBounds.zw*mix(33.,110.,smoothstep(500.,5000.,d));
      vec2 dx=vec2(stepUV.x,0.),dz=vec2(0.,stepUV.y);
      vec2 uv=groundFarRect.xy+centre*groundFarRect.zw;
      vec3 east=aerieTerrainNormal(texture2D(landscapeSheet,uv+dx*groundFarRect.zw).rg);
      vec3 west=aerieTerrainNormal(texture2D(landscapeSheet,uv-dx*groundFarRect.zw).rg);
      vec3 north=aerieTerrainNormal(texture2D(landscapeSheet,uv-dz*groundFarRect.zw).rg);
      vec3 south=aerieTerrainNormal(texture2D(landscapeSheet,uv+dz*groundFarRect.zw).rg);
      vec3 avg=normalize(east+west+north+south+vec3(0.,.001,0.));
      float curve=(east.x-west.x)+(south.z-north.z);
      float ridge=smoothstep(.07,.64,curve);
      float hollow=smoothstep(.035,.68,-curve);
      float steep=smoothstep(.025,.46,1.-min(surface.y,avg.y));
      float day=smoothstep(.11,.53,landscapeSky.g);
      vec3 face=normalize(.75*surface+.25*avg);
      float beam=smoothstep(-.28,.62,dot(sun,face));
      float variation=clamp(dot(surface-avg,sun),-.35,.35);
      vec3 cool=vec3(.66,.77,.89);
      vec3 warm=mix(vec3(1.60,1.27,.92),vec3(1.32,1.23,1.09),smoothstep(.14,.66,sun.y));
      vec3 exposure=mix(cool,warm,beam)*exp2(1.4*variation+.68*ridge-1.16*hollow);
      // Small runoff grooves and debris, stretched down the fall line.
      // Fade toward the measured face when the sampling footprint is broad.
      float bare=1.-smoothstep(.10,.72,trees);
      if(d<5200.&&steep*bare>.01&&landscapeMineral.z>0.){
        vec2 bed=vec2(.81*p.x+.59*p.z,-p.y+.18*p.z-.13*p.x);
        vec4 rock=aerieMineralSample(bed/vec2(75.,134.));
        vec4 fines=aerieMineralSample((bed+vec2(.06*p.y,.13*p.x))/vec2(29.,56.));
        float grain=clamp((rock.r-.49)*1.35+(fines.r-.49)*.94+.64*(rock.g-.50)*sun.x,-.6,.65);
        float incision=1.-smoothstep(.54,.73,rock.a);
        exposure*=exp2((grain*1.13-.52*incision)*bare*steep*(1.-smoothstep(1400.,5200.,d)));
      }
      float strength=inside*protect*(.36+.64*steep)*(.25+.75*day)*(1.-smoothstep(5200.,14300.,d));
      // Sandstone and sunlit snow already carry bright photographed
      // highlights. Roll off extra direct light before it erases the grain.
      float headroom=1.-smoothstep(.16,.66,max(max(ground.r,ground.g),ground.b));
      exposure=min(exposure,vec3(1.))+max(vec3(0.),exposure-1.)*headroom;
      return ground*mix(vec3(1.),clamp(exposure,vec3(.36),vec3(1.82)),strength);
    }
    // Resolve the oblique survey on a pair of tilted planes. The bedding
    // crosses the ridge instead of restarting where the normal turns.
    #ifdef LOFOTEN_GNEISS
      // Lofoten's first scan is a wall of upright columns. Laid on a slope it
      // ran down it in streaks; the second, broken rock, has no grain.
      #define AERIE_WALL_SCAN 1.
    #else
      #define AERIE_WALL_SCAN 0.
    #endif
    vec3 jointLight(vec3 ground,vec3 p,vec3 n,vec3 sun,float exposed,float trees,float protect,float d){
      float altitude=p.y-landscapeLevel;
      // Keep wet stone close to the water. Blend into dry ledges
      // above, leaving the water and its animated wash untouched.
      float coast=1.-smoothstep(1.,19.,altitude);
      float cliff=smoothstep(.035,.41,1.-n.y);
      float weight=protect*(1.-.97*trees)*smoothstep(.15,3.,altitude)*
        smoothstep(18.,72.,d)*(1.-smoothstep(4300.,11000.,d));
      #if defined(LANDSCAPE_SANDSTONE) || defined(EXPOSED_HEADWALL) || defined(CALDERA_WALL)
        weight*=.45+.55*cliff;
      #else
        weight*=max(coast,.26+.74*cliff);
      #endif
      // Where the wall is too steep to support the ground mesh, resolve
      // the close rock survey on the vertical face. Keep the normal map
      // in the same frame as each photograph. Use both projections on
      // rounded shoulders so turning a corner never swaps a rock face.
      float nearWall=protect*smoothstep(.21,.70,1.-n.y)*(1.-smoothstep(115.,412.,d));
      nearWall*=smoothstep(.31,3.7,altitude)*(1.-trees);
      if(groundScanRect.z>0.&&nearWall>.002){
        vec2 strike=vec2(.857,.515),across=vec2(-.515,.857);
        vec2 faceXZ=vec2(dot(p.xz,strike),dot(p.xz,across));
        float side=dot(n.xz,strike);
        float ratio=side*side/max(.01,dot(n.xz,n.xz));
        vec2 lift=p.y+vec2(-.19,.28)*faceXZ;
        vec2 metres=vec2(29.,46.);
        #ifdef LANDSCAPE_SANDSTONE
          metres=vec2(64.,16.);
        #elif defined(LOFOTEN_GNEISS)
          metres=vec2(33.,33.);
        #endif
        vec3 toneA,tiltA,toneB,tiltB;
        aerieReadScan(vec2(faceXZ.x+.08*p.y,-lift.x)/metres,AERIE_WALL_SCAN,toneA,tiltA);
        aerieReadScan(vec2(faceXZ.y-.12*p.y,-lift.y)/metres.yx+.28,AERIE_WALL_SCAN,toneB,tiltB);
        vec2 tangent=mix(strike*tiltA.x,across*tiltB.x,ratio);
        vec3 slope=vec3(tangent.x,-mix(tiltA.y,tiltB.y,ratio),tangent.y);
        vec3 facet=normalize(n+2.1*(slope-n*dot(slope,n)));
        float window=mix(tiltA.z,tiltB.z,ratio);
        float albedo=landscapeLuma(mix(toneA,toneB,ratio));
        float shaft=exposed*(max(0.,dot(sun,facet))-max(0.,dot(sun,n)));
        float edge=facet.y-n.y;
        float ledge=clamp(3.97*(albedo-.94)+2.63*shaft+2.19*edge-2.34*max(0.,.84-window),-2.1,1.41);
        vec3 fill=mix(vec3(.71,.84,1.06),vec3(1.14,1.06,.89),smoothstep(-.39,.55,edge));
        ground*=mix(vec3(1.),fill*exp2(ledge),nearWall);
      }
      if(groundScanRect.z<=0.||weight<.005)return ground;
      vec2 a=vec2(.857,.515),b=vec2(-.515,.857);
      vec2 axis=vec2(dot(p.xz,a),dot(p.xz,b));
      vec2 side=vec2(dot(n.xz,a),dot(n.xz,b));
      float east=side.x*side.x/max(.001,dot(side,side));
      float dip=.09*axis.x-.14*axis.y;
      vec2 scale=vec2(218.,438.);
      #ifdef LANDSCAPE_SANDSTONE
        dip=.017*axis.x-.026*axis.y;
        scale=vec2(471.,131.);
      #elif defined(EXPOSED_HEADWALL) && !defined(ALPINE_BEDS)
        // Stretched over hundreds of metres, one block of the scan reads as a
        // pale pillar on Lofoten's walls. Keep it to the size of real slabs.
        scale=vec2(118.,151.);
        #ifdef LOFOTEN_GNEISS
          scale=vec2(123.,123.);
        #endif
        weight*=.6;
      #endif
      vec2 warp=vec2(11.*sin(.021*axis.y+.016*p.y),6.*sin(.029*axis.x+.017*axis.y));
      vec2 u=(vec2(axis.x,-p.y+dip)+warp)/scale;
      vec2 v=(vec2(axis.y,-p.y+dip)-warp.yx)/scale+.43;
      vec2 floorUV=(axis+warp*.45)/vec2(143.,161.);
      // The scan combines reflectance, surface normals and the
      // fraction of open sky. Use a horizontal scan on gentler slopes.
      vec3 west,nw,eastRock,ne,soil,ns;
      aerieReadScan(u,AERIE_WALL_SCAN,west,nw);
      aerieReadScan(v,AERIE_WALL_SCAN,eastRock,ne);
      aerieReadScan(floorUV,1.,soil,ns);
      vec2 slope=a*nw.x*(1.-east)+b*ne.x*east;
      vec3 cut=vec3(slope.x,-mix(nw.y,ne.y,east),slope.y);
      vec2 grit=a*ns.x+b*ns.y;
      vec3 bump=mix(vec3(grit.x,0.,grit.y),cut,cliff);
      vec3 face=normalize(n+1.64*(bump-n*dot(n,bump)));
      float light=dot(face-n,sun)*exposed;
      float tilt=face.y-n.y;
      float sky=mix(ns.z,mix(nw.z,ne.z,east),cliff);
      float value=landscapeLuma(mix(soil,mix(west,eastRock,east),cliff));
      float rift=clamp((.88-sky)*3.1,0.,1.);
      float strength=mix(.39,.95,cliff);
      float relief=strength*clamp(3.36*(value-.98)+light*3.3+tilt*2.1-1.41*rift,-2.33,1.15);
      float lit=smoothstep(-.4,.92,relief);
      vec3 stone=ground+landscapeSky*vec3(.042,.054,.064)*(.47+.53*cliff);
      vec3 tint=mix(vec3(.64,.76,.91),vec3(1.19,1.11,.91),lit);
      #ifdef LANDSCAPE_SANDSTONE
        stone=ground+vec3(.057,.021,.009);
        tint=mix(vec3(.65,.57,.50),vec3(1.06,1.13,1.04),lit);
      #endif
      #if defined(EXPOSED_HEADWALL) && !defined(ALPINE_BEDS)
        // The coastal turf survives on shelves above the tidal band.
        vec3 turf=mix(vec3(.054,.086,.041),vec3(.18,.194,.092),smoothstep(.82,1.24,value));
        turf*=landscapeSky*.92+landscapeBeam*exposed*max(0.,dot(face,sun));
        float turfWeight=(1.-cliff)*(1.-coast);
        stone=mix(stone,turf,.62*turfWeight);
        tint=mix(tint,vec3(1.),turfWeight*.81);
      #endif
      stone*=tint*exp2(relief);
      float wet=1.-smoothstep(.4,4.7+2.*rift,altitude);
      stone*=1.-.21*coast-.33*wet;
      return mix(ground,stone,weight);
    }
    // Above 1 on a device that cannot keep up: joints and grain fade nearer.
    uniform float aerieRockBias;
    float aerieSheer(vec3 n){return 1.-smoothstep(.42,.74,n.y);}
    // Share of direct sun already in the colour (below zero: judge by the slope),
    // and how far the colour has been relit by the sky, for the ridge shadow.
    float aerieSunLit=-1.,aerieSkyShade=0.;
    float aerieCragHash(vec3 i){
      vec3 q=fract(i*vec3(.1031,.1130,.0973));q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float aerieCragNoise(vec3 p){
      vec3 i=floor(p),f=p-i;f=f*f*(3.-2.*f);
      vec4 a=vec4(aerieCragHash(i),aerieCragHash(i+vec3(1,0,0)),aerieCragHash(i+vec3(0,1,0)),aerieCragHash(i+vec3(1,1,0)));
      vec4 b=vec4(aerieCragHash(i+vec3(0,0,1)),aerieCragHash(i+vec3(1,0,1)),aerieCragHash(i+vec3(0,1,1)),aerieCragHash(i+vec3(1,1,1)));
      vec4 k=mix(a,b,f.z);
      return mix(mix(k.x,k.y,f.x),mix(k.z,k.w,f.x),f.y);
    }
    // Noise about zero, gone once its cells are no wider than a pixel.
    float aerieCragGrain(vec3 p,vec3 cell,float px){
      float size=min(min(cell.x,cell.y),cell.z),clear=1.-smoothstep(.5*size,size,px);
      return clear>0.?(aerieCragNoise(p/cell)-.5)*clear:0.;
    }
    // The unit of an uneven stack that holds a: its number, then the way to each face.
    vec3 aerieCragSpan(float a,float seed){
      float i=floor(a);
      float low=i+.7*(aerieCragHash(vec3(i,seed,1.))-.5),high=i+1.+.7*(aerieCragHash(vec3(i+1.,seed,1.))-.5);
      if(a<low){high=low;i-=1.;low=i+.7*(aerieCragHash(vec3(i,seed,1.))-.5);}
      else if(a>high){low=high;i+=1.;high=i+1.+.7*(aerieCragHash(vec3(i+1.,seed,1.))-.5);}
      return vec3(i,a-low,high-a);
    }
    // Each kind's habit: how far bed faces show as joints, how round opened edges
    // weather, how rough the grain is; then the shape in metres of that grain, and
    // how many beds a joint runs through before it steps aside.
    #if AERIE_ROCK==1
      #define AERIE_HABIT vec3(0.,.5,.9)
      #define AERIE_GRAIN vec3(2.2,5.,2.2)
      #define AERIE_THROUGH .25
    #elif AERIE_ROCK==2
      #define AERIE_HABIT vec3(1.,.4,.9)
      #define AERIE_GRAIN vec3(5.,1.3,5.)
      #define AERIE_THROUGH 1.
    #elif AERIE_ROCK==3
      #define AERIE_HABIT vec3(.25,.12,1.2)
      #define AERIE_GRAIN vec3(1.8,3.8,1.8)
      #define AERIE_THROUGH .34
    #elif AERIE_ROCK==4
      #define AERIE_HABIT vec3(.5,.25,.8)
      #define AERIE_GRAIN vec3(3.,2.4,3.)
      #define AERIE_THROUGH .5
    #elif AERIE_ROCK==5
      #define AERIE_HABIT vec3(.9,.3,.9)
      #define AERIE_GRAIN vec3(4.6,1.5,4.6)
      #define AERIE_THROUGH 1.
    #elif AERIE_ROCK==6
      #define AERIE_HABIT vec3(.7,.35,.8)
      #define AERIE_GRAIN vec3(3.6,1.8,3.6)
      #define AERIE_THROUGH .45
    #elif AERIE_ROCK==7
      #define AERIE_HABIT vec3(.4,.12,1.1)
      #define AERIE_GRAIN vec3(1.4,5.,1.4)
      #define AERIE_THROUGH .34
    #else
      #define AERIE_HABIT vec3(.5,.3,1.1)
      #define AERIE_GRAIN vec3(2.2,2.6,2.2)
      #define AERIE_THROUGH 1.
    #endif
    #if AERIE_ROCK==3
      #define AERIE_WANDER .3
    #elif AERIE_ROCK==4
      #define AERIE_WANDER .35
    #elif AERIE_ROCK==6
      #define AERIE_WANDER .5
    #else
      #define AERIE_WANDER 1.
    #endif
    // Flat broken faces: random heights on a tetrahedral lattice, joined straight, so
    // every face is a plane and every edge is sharp. Returns slope per cell and height.
    vec4 aerieCragFacet(vec3 p){
      vec3 i=floor(p),f=p-i;
      vec3 g=step(f.yzx,f.xyz),l=1.-g,one=min(g,l.zxy),two=max(g,l.zxy);
      float a=aerieCragHash(i),b=aerieCragHash(i+one),c=aerieCragHash(i+two),d=aerieCragHash(i+1.);
      vec3 slope=(b-a)*one+(c-b)*(two-one)+(d-c)*(1.-two);
      return vec4(slope,a+dot(slope,f));
    }
    // Shape of the broken pieces and how far they stand out. Jointed rock breaks
    // upright, beds break into flat slabs with shelves and overhangs.
    #if AERIE_ROCK==1
      #define AERIE_PIECE vec3(1.,1.7,1.)
      #define AERIE_RELIEF .90
    #elif AERIE_ROCK==2
      #define AERIE_PIECE vec3(1.5,.55,1.5)
      #define AERIE_RELIEF .75
    #elif AERIE_ROCK==3
      #define AERIE_PIECE vec3(.65,1.8,.65)
      #define AERIE_RELIEF .95
    #elif AERIE_ROCK==4
      #define AERIE_PIECE vec3(1.4,.75,1.1)
      #define AERIE_RELIEF .80
    #elif AERIE_ROCK==5
      #define AERIE_PIECE vec3(1.5,.6,1.5)
      #define AERIE_RELIEF .80
    #elif AERIE_ROCK==6
      #define AERIE_PIECE vec3(1.4,.75,1.4)
      #define AERIE_RELIEF .80
    #elif AERIE_ROCK==7
      #define AERIE_PIECE vec3(.6,2.,.6)
      #define AERIE_RELIEF .95
    #else
      #define AERIE_PIECE vec3(1.1,.8,1.1)
      #define AERIE_RELIEF .90
    #endif
    float aerieCragStand(float h){return smoothstep(.56,.74,h)-smoothstep(.44,.26,h);}
    // Share of this pixel within reach metres of a face, measured d metres in from it.
    float aerieCragReach(float d,float reach,float px){
      return clamp((reach-d)/px+.5,0.,1.)*clamp(d/px+.5,0.,1.)*clamp(reach/px,0.,1.);
    }
    // An arched scar, at most one to a cell. x: metres under the arch, y: its height,
    // z: how strongly it shows here, w: how freshly it fell.
    vec4 aerieCragArch(vec2 q,vec2 cell,float seed,float px){
      q.x+=cell.x*fract(floor(q.y/cell.y)*.618);
      vec2 id=floor(q/cell),at=(fract(q/cell)-.5)*cell;
      float h=aerieCragHash(vec3(id,seed)),seen=1.-smoothstep(.12,.3,px/cell.y);
      float reach=cell.x*(.24+.22*fract(h*7.3)),x=(at.x-(fract(h*13.1)-.5)*cell.x*.08)/reach;
      if(h<(cell.x<100.?.87:.45)||abs(x)>=1.||seen<=0.)return vec4(1e4,1.,0.,0.);
      at.y-=(fract(h*57.1)-.5)*cell.y*.3;
      float lean_=x+(fract(h*91.7)-.5)*.9*(1.-x*x);
      float rise=cell.y*(.10+.36*fract(h*29.7)),lip=rise*(sqrt(max(0.,1.-lean_*lean_))-.55);
      return vec4(lip-at.y,rise,seen*(1.-smoothstep(.55,1.,abs(x))),fract(h*47.3));
    }
    struct AerieCragFace{
      vec3 lean;          // turn of the block face
      float shade,under;  // cast shadow, and sky hidden under an overhang
      float gap,tread;    // open joint, and the shelf on a proud unit
      float tone;         // each block weathers its own way
      float see;          // how well single beds still show; their colours must fade with it
      vec3 round_;        // edges weathered round beside open joints
      vec3 unit;          // the bed holding this point: its key, metres down and up to its faces
    };
    // One rank of broken rock. Beds, sheets or foliation stack along S. Two joint sets
    // cut each unit, and do not carry on into the next. Each unit and block stands
    // proud or sits back by metres, so it shades and lights its neighbours.
    AerieCragFace aerieCragRank(vec3 p,vec3 n,vec3 sun,vec3 S,vec3 cutA,vec3 cutB,
                                float bed,float span,float bend,float wander,float opening,float px,float seed){
      AerieCragFace f=AerieCragFace(vec3(0.),0.,0.,0.,0.,0.,0.,vec3(0.),vec3(0.,1e5,1e5));
      float seeBed=1.-smoothstep(.17,.42,px/bed),seeSpan=1.-smoothstep(.16,.40,px/span);
      vec3 u=aerieCragSpan((dot(p,S)+bend)/bed,seed);
      float id=u.x,below=u.y*bed,above=u.z*bed,key=aerieCragHash(vec3(id,seed,3.));
      f.unit=vec3(key,below,above);f.see=seeBed;
      if(seeBed<=0.&&seeSpan<=0.)return f;
      float out_=max(dot(n,sun),.22),rise=dot(sun,S),ledge=AERIE_CRAG.x*bed,block=AERIE_CRAG.y*span;
      float here=smoothstep(.2,.8,key),over=smoothstep(.2,.8,aerieCragHash(vec3(id+1.,seed,3.)));
      float toward=rise>=0.?over:smoothstep(.2,.8,aerieCragHash(vec3(id-1.,seed,3.)));
      // Each set counts for less where the face runs along it, or it would smear into contours.
      float faceA=1.-smoothstep(.62,.93,abs(dot(n,cutA))),faceB=1.-smoothstep(.62,.93,abs(dot(n,cutB)));
      float seeA=seeSpan*faceA,seeB=seeSpan*faceB,share=1./max(1.,faceA+faceB);
      float course=floor(id*AERIE_THROUGH);
      vec3 a=aerieCragSpan(dot(p,cutA)/span+19.*aerieCragHash(vec3(course,seed,5.))+wander,seed+11.);
      vec3 b=aerieCragSpan(dot(p,cutB)/span+23.*aerieCragHash(vec3(course,seed,6.))-wander*.7,seed+12.);
      float ha=aerieCragHash(vec3(course,a.x,seed+7.)),hb=aerieCragHash(vec3(course,b.x,seed+8.));
      float standA=aerieCragStand(ha),standB=aerieCragStand(hb),stand=(standA*faceA+standB*faceB)*share;
      float shadeBed=aerieCragReach(rise>=0.?above:below,(ledge*(toward-here)-block*stand)*abs(rise)/out_,px)*seeBed;
      float sa=dot(sun,cutA),sb=dot(sun,cutB);
      float na=aerieCragStand(aerieCragHash(vec3(course,a.x+(sa>=0.?1.:-1.),seed+7.)));
      float nb=aerieCragStand(aerieCragHash(vec3(course,b.x+(sb>=0.?1.:-1.),seed+8.)));
      float shadeA=aerieCragReach((sa>=0.?a.z:a.y)*span,block*(na-standA)*share*abs(sa)/out_,px)*seeA;
      float shadeB=aerieCragReach((sb>=0.?b.z:b.y)*span,block*(nb-standB)*share*abs(sb)/out_,px)*seeB;
      f.shade=max(shadeBed,max(shadeA,shadeB));
      float upright=smoothstep(.35,.8,S.y);
      f.under=max(aerieCragReach(above,(ledge*(over-here)-.5*block*stand)*1.1,px)*seeBed*upright,
                  .55*max(0.,-stand)*seeSpan);
      f.tread=aerieCragReach(above,ledge*(here-over)*.55,px)*seeBed*upright;
      // Only some joints have opened.
      float wide=.05+.006*span,line=min(1.,wide*2./px)*opening;
      bool hiA=a.z<a.y,hiB=b.z<b.y,hiBed=above<below;
      float openA=smoothstep(.45,.7,aerieCragHash(vec3(a.x+(hiA?1.:0.),id,seed+21.)));
      float openB=smoothstep(.55,.8,aerieCragHash(vec3(b.x+(hiB?1.:0.),id,seed+22.)));
      #if AERIE_ROCK==6
      float openBed=smoothstep(.62,.80,aerieCragHash(vec3(id+(hiBed?1.:0.),seed,23.)));
      #else
      float openBed=smoothstep(.35,.7,aerieCragHash(vec3(id+(hiBed?1.:0.),seed,23.)));
      #endif
      f.gap=max(max(aerieCragReach(min(a.y,a.z)*span,wide,px)*openA*seeA,
                    aerieCragReach(min(b.y,b.z)*span,wide,px)*openB*seeB),
                aerieCragReach(min(above,below),wide*1.4,px)*openBed*seeBed*AERIE_HABIT.x)*line;
      float dA=min(a.y,a.z)*span,dB=min(b.y,b.z)*span,dS=min(above,below);
      f.round_=cutA*((hiA?1.:-1.)*(1.-smoothstep(0.,.17*span,dA))*openA*seeA)
              +cutB*((hiB?1.:-1.)*(1.-smoothstep(0.,.17*span,dB))*openB*seeB)
              +S*((hiBed?1.:-1.)*(1.-smoothstep(0.,.24*bed,dS))*openBed*seeBed*AERIE_HABIT.x);
      f.lean=((vec3(fract(ha*17.3),fract(ha*59.7),fract(ha*131.9))-.5)*faceA+
              (vec3(fract(hb*17.3),fract(hb*59.7),fract(hb*131.9))-.5)*faceB)*share*seeSpan;
      f.tone=((fract(ha*7.13)-.5)*faceA+(fract(hb*7.13)-.5)*faceB)*share*seeSpan+(fract(key*9.7)-.5)*seeBed;
      return f;
    }
    #ifdef LOFOTEN_GNEISS
    // Reine's walls: grey gneiss in ice-smoothed slabs, parted by slanting joints and
    // steep cracks, turf on its shelves and in the gullies, fallen blocks below. All of
    // it is solid in world metres, so nothing is drawn out down a face.
    // One set of joint planes. x: open joint, y: the lit edge beside it, z: slab key.
    vec3 lofoJoint(vec3 p,vec3 n,vec3 sun,vec3 m,float spacing,float warp,float px,float seed){
      float a=dot(p,m)/spacing+warp,id=floor(a+.5);
      float slant=dot(n,m),s=(a-id)*spacing/sqrt(max(.10,1.-slant*slant));
      float h=aerieCragHash(vec3(id,seed,1.));
      // A joint opens for a stretch and closes again.
      float open=smoothstep(.22,.42,h)*smoothstep(.36,.56,aerieCragNoise(p/(1.4*spacing)+vec3(id*7.3,seed,0.)))
                *(1.-smoothstep(.80,.95,abs(slant)));
      float wide=.12+.55*fract(h*13.7)*fract(h*31.3);
      float line=clamp((wide-abs(s))/px+.5,0.,1.)*min(1.,2.4*wide/px);
      float edge=clamp((wide*1.3-abs(s+sign(dot(sun,m))*2.2*wide))/px+.5,0.,1.)*min(1.,2.4*wide/px);
      return vec3(line*open,edge*open,aerieCragHash(vec3(floor(a),seed,2.)));
    }
    // A fallen block, at most one to a cell. x: its light against the ground's,
    // y: its cover of the pixel, z: the shade it throws.
    vec3 lofoBlock(vec3 p,vec3 n,vec3 sun,float size,float odds,float px){
      vec3 q=p/size,id=floor(q);
      float h=aerieCragHash(id+19.);
      if(h>odds)return vec3(0.);
      float k=fract(h/max(odds,.001)*7.31),r=(.16+.18*k)*size;
      vec3 d=(fract(q)-.5-(vec3(fract(k*97.1),fract(k*53.3),fract(k*17.9))-.5)*.3)*size;
      d*=1.+.55*(aerieCragNoise(p*2.6/size)-.5);
      float seen=min(1.,1.7*r/px),body=clamp((r-length(d))/px+.5,0.,1.)*seen;
      vec3 flat_=sun-n*dot(sun,n);
      float thrown=clamp((r-length(d+flat_*r*1.1))/px+.5,0.,1.)*seen;
      vec3 face=normalize(n*.55+(d-n*dot(d,n))/r*1.4+(vec3(k,fract(k*3.7),fract(k*9.1))-.5)*.5);
      return vec3(.55+.75*max(0.,dot(face,sun))+.20*face.y,body,thrown*(1.-body));
    }
    vec3 lofotenGneiss(vec3 ground,vec3 p,vec3 n,vec3 sun,float protect){
      float d=distance(p,cameraPosition),alt=p.y-landscapeLevel;
      float w=smoothstep(.2,.95,protect)*smoothstep(.15,1.2,alt)*smoothstep(.025,.13,1.-n.y)
             *(1.-smoothstep(1700.,3600.,d));
      if(w<.003)return ground;
      vec3 across=dFdx(p),down=dFdy(p);
      float lx=length(across),ly=length(down);
      float px=max(.03,mix(sqrt(lx*ly),max(lx,ly),.35))*max(aerieRockBias,1.);
      // Gullies and ribs, from how the surveyed normals close or open.
      vec2 at=groundFarRect.xy+clamp(landscapeUV(p.xz),.002,.998)*groundFarRect.zw;
      vec2 reach=landscapeBounds.zw*24.*groundFarRect.zw;
      float curve=aerieTerrainNormal(texture2D(landscapeSheet,at+vec2(reach.x,0.)).rg).x
                 -aerieTerrainNormal(texture2D(landscapeSheet,at-vec2(reach.x,0.)).rg).x
                 +aerieTerrainNormal(texture2D(landscapeSheet,at+vec2(0.,reach.y)).rg).z
                 -aerieTerrainNormal(texture2D(landscapeSheet,at-vec2(0.,reach.y)).rg).z;
      float gully=smoothstep(.03,.30,-curve),rib=smoothstep(.05,.40,curve);
      float broad=aerieCragNoise(p/61.),mid=aerieCragNoise(p/17.+5.);
      float fine=mix(.5,aerieCragNoise(p/4.6+9.),1.-smoothstep(2.3,4.6,px));
      float grit=mix(.5,aerieCragNoise(p/1.2+2.),1.-smoothstep(.6,1.2,px));
      // The scanned crag, laid on from three sides.
      vec3 side=n*n;side*=side;side/=side.x+side.y+side.z;
      vec3 tx,nx,ty,ny,tz,nz;
      aerieReadScan(vec2(p.z,-p.y)/27.,1.,tx,nx);
      aerieReadScan(p.xz/27.+.37,1.,ty,ny);
      aerieReadScan(vec2(-p.x,-p.y)/27.+.71,1.,tz,nz);
      vec3 scan=side.x*tx+side.y*ty+side.z*tz;
      vec3 bump=side.x*vec3(0.,-nx.y,nx.x)+side.y*vec3(ny.x,0.,ny.y)+side.z*vec3(-nz.x,-nz.y,0.);
      float grain=clamp(dot(scan,vec3(.24,.61,.15)),.35,1.75);
      // Long slanting joints, steep chimneys, and a third set which crosses them.
      float warp=(broad-.5)*.50+(mid-.5)*.17+(fine-.5)*.04;
      vec3 A=lofoJoint(p,n,sun,vec3(.474,.834,.283),27.,warp,px,1.);
      vec3 B=lofoJoint(p,n,sun,vec3(.921,-.120,-.371),21.,warp*1.4,px,2.);
      vec3 C=lofoJoint(p,n,sun,vec3(-.359,.180,.916),39.,warp,px,3.);
      float seam=max(A.x,max(B.x*.85,C.x*.85)),edge=max(A.y,max(B.y,C.y));
      float slabSeen=1.-smoothstep(5.,12.,px);
      float tone=((A.z-.5)*.30+(B.z-.5)*.16+(C.z-.5)*.14)*slabSeen;
      // Each slab has its own lie; broken ribs stand in smaller planes.
      vec3 lean=((vec3(fract(A.z*7.1),fract(A.z*13.3),fract(A.z*23.7))-.5)*.50
                +(vec3(fract(B.z*11.7),fract(B.z*5.9),fract(B.z*19.3))-.5)*.34)*slabSeen;
      mat3 askew=mat3(.83,.17,-.53, -.08,.98,.19, .55,-.12,.83);
      float broken=smoothstep(.38,.62,aerieCragNoise(p/33.+17.)+.3*rib);
      float blocks=1.-smoothstep(1.1,2.4,px);
      if(blocks>0.&&broken>0.){
        vec3 piece=vec3(8.,5.,7.);
        vec4 g=aerieCragFacet(askew*p/piece+vec3(broad,mid,broad)*1.3);
        vec3 slope=(g.xyz/piece)*askew*sign(g.w-.5);
        lean-=(slope-n*dot(slope,n))*1.5*broken*blocks;
      }
      // Turf: on the shelves, in the gullies and wherever the slope eases. The
      // survey photograph says which parts of the wall are green at all.
      vec3 survey=textureLod(landscapeSheet,clamp(landscapeUV(p.xz),.0005,.9995)*landscapeScale,3.).rgb;
      float surveyGreen=smoothstep(-.03,.07,survey.g-survey.r*.97);
      float bedAt=dot(p,vec3(-.215,.952,.217))/13.+warp*2.2+(aerieCragNoise(p/43.+11.)-.5)*1.7,bedId=floor(bedAt);
      float bedKey=aerieCragHash(vec3(bedId,4.,4.)),up=fract(bedAt)*13.;
      float deep=(.6+4.2*fract(bedKey*17.3))*step(.34,bedKey)
                *smoothstep(.38,.60,aerieCragNoise(p/23.+bedId*3.7));
      float shelf=clamp((deep-up)/px+.5,0.,1.)*clamp(up/px+.5,0.,1.)*min(1.,deep/px);
      float score=.56*smoothstep(.56,.92,n.y)+.20*surveyGreen+.40*gully-.16*rib
                 -.20*smoothstep(130.,520.,alt)+.90*(broad-.5)+.62*(mid-.5)+.34*(fine-.5)
                 +.20*(grit-.5)+.14*smoothstep(0.,.14,scan.g-scan.b);
      float soft=.02+min(.10,px*.012);
      float veg=max(smoothstep(.43-soft,.43+soft,score),
                    shelf*smoothstep(.30,.55,n.y)*(1.-.5*smoothstep(200.,600.,alt)));
      veg*=smoothstep(.6,3.5,alt+3.*(mid-.5));
      // Rock: dark grey gneiss, banded, patched with pale lichen and black runs of damp.
      float band=aerieCragNoise(vec3(dot(p,vec3(.30,.94,.15))/2.7+(mid-.5)*3.,.5,.5));
      band=mix(.5,band,1.-smoothstep(1.3,2.7,px));
      float lichen=smoothstep(.60,.74,aerieCragNoise(p/8.3+31.)+.30*(fine-.5)+.20*(grit-.5));
      float damp=smoothstep(.56,.70,aerieCragNoise(p/27.+71.)+.2*(mid-.5))*(.35+.65*gully);
      vec3 rock=vec3(.137,.134,.125)*(1.+tone+.13*(band-.5)+.34*(broad-.5)+.22*(mid-.5)
                +.18*(fine-.5)+.20*(grit-.5))*mix(1.,grain,.50);
      rock=mix(rock,vec3(.245,.240,.215)*mix(1.,grain,.3),.55*lichen);
      rock=mix(rock,rock*vec3(.56,.58,.62),damp);
      rock*=1.-.72*seam*(1.-.5*veg);
      rock*=1.+.34*edge*(1.-seam);
      // Sward in tussocks, cured straw on the humps, crowberry and willow dark between.
      float tuft=mix(.5,aerieCragNoise(p/1.7+13.),1.-smoothstep(.85,1.7,px));
      float clump=mix(.5,aerieCragNoise(p/5.9+40.),1.-smoothstep(3.,6.,px));
      vec3 turf=mix(vec3(.040,.076,.028),vec3(.108,.114,.042),
                    smoothstep(.36,.78,aerieCragNoise(p/37.+3.)+.30*(tuft-.5)+.25*rib+.20*(clump-.5)));
      turf*=(1.+.90*(tuft-.5))*(1.+.55*(grit-.5))*(1.+.35*(clump-.5));
      turf=mix(turf,vec3(.028,.046,.024),.55*smoothstep(.56,.72,clump+.4*(tuft-.5)));
      // Scree fans at the foot of the walls, pale and fresh.
      float foot=smoothstep(.69,.76,n.y)*(1.-smoothstep(.85,.90,n.y))*(1.-smoothstep(45.,150.,alt))
                *smoothstep(.8,3.,alt);
      float scree=foot*smoothstep(.47,.58,aerieCragNoise(vec3(p.x+.2*p.y,p.y*.3,p.z-.1*p.y)/31.+80.)
                                 +.22*(mid-.5)+.12*(fine-.5));
      if(scree>.003){
        float stones=mix(.5,aerieCragNoise(p/2.3+29.),1.-smoothstep(1.2,2.3,px));
        rock=mix(rock,vec3(.175,.172,.165)*(.45+1.1*stones)*(.75+.5*grit),scree);
        veg*=1.-scree*smoothstep(.3,.6,stones);
        lean*=1.-.8*scree;bump*=1.+scree;
      }
      // Within a stone's throw: blades and tussocks, and the grain of the rock.
      float close_=1.-smoothstep(.16,.55,px);
      if(close_>0.){
        float sprig=aerieCragNoise(p/.62+17.),lump=aerieCragNoise(p/2.9+23.);
        turf*=1.+close_*(1.1*(sprig-.5)+.5*(lump-.5));
        vec3 ex,em,ey,en,ez,eo;
        aerieReadScan(vec2(p.z,-p.y)/5.6+.2,1.,ex,em);
        aerieReadScan(p.xz/5.6+.6,1.,ey,en);
        aerieReadScan(vec2(-p.x,-p.y)/5.6+.4,1.,ez,eo);
        float fineGrain=clamp(dot(side.x*ex+side.y*ey+side.z*ez,vec3(.24,.61,.15)),.4,1.6);
        rock*=mix(1.,fineGrain,.55*close_);
        turf*=mix(1.,fineGrain,.30*close_);
        bump+=close_*(side.x*vec3(0.,-em.y,em.x)+side.y*vec3(en.x,0.,en.y)+side.z*vec3(-eo.x,-eo.y,0.))*.8;
      }
      float lit=aerieSunLit<0.?smoothstep(-.02,.25,dot(n,sun)):clamp(aerieSunLit,0.,1.);
      vec3 face=normalize(n+lean*(1.-.8*veg)+(bump-n*dot(n,bump))*.75);
      vec3 sod=normalize(n+vec3(0.,.45,0.)+vec3(tuft-.5,0.,clump-.5)*1.3+(bump-n*dot(n,bump))*.35);
      vec3 normal=normalize(mix(face,sod,veg));
      // Sky from above and from the bright side of the fjord, then the low sun.
      vec3 glow=normalize(vec3(sun.x,.8,sun.z));
      // Grey gneiss stays grey under the evening sky; the violet is mostly greyed out.
      vec3 skyTone=mix(landscapeSky,vec3(.565,.600,.630),.78);
      vec3 skyLight=skyTone*(.30+.34*max(0.,normal.y)+.34*max(0.,dot(normal,glow)));
      vec3 sunLight=landscapeBeam*max(0.,dot(normal,sun))*lit*1.55;
      vec3 colour=mix(rock,turf*1.08,veg)*(skyLight+sunLight)*(1.-.24*gully)*(1.+.10*rib);
      // Turf hangs over the edge of a shelf and shades the rock below it.
      float under=clamp((2.2-(13.-up))/px+.5,0.,1.)*min(1.,2.2/px)*step(.34,aerieCragHash(vec3(bedId+1.,4.,4.)));
      colour*=1.-.30*under*(1.-veg)*smoothstep(.40,.62,mid+.5*(fine-.5));
      // Blocks which have fallen: thick along the shore and on the fans, few on the turf.
      float shore=1.-smoothstep(3.,15.,alt+5.*(mid-.5));
      float strewn=max(.45*shore,max(.26*scree,.10*smoothstep(.60,.80,n.y)*(1.-smoothstep(150.,400.,alt))));
      for(int k=0;k<2;k++){
        float size=k==0?7.5:2.9;
        if(px>.34*size||strewn<.01)continue;
        vec3 b=lofoBlock(p+float(k)*3.1,n,sun,size,strewn,px);
        float fade=1.-smoothstep(.17*size,.34*size,px);
        colour*=1.-.55*b.z*fade*lit;
        vec3 stone=vec3(.175,.175,.168)*(.8+.4*aerieCragNoise(p*1.9/size))*mix(1.,grain,.45)
                  *(skyLight*.75+landscapeBeam*lit*.55+.08)*b.x*1.15;
        colour=mix(colour,stone,b.y*fade);
      }
      // The sea keeps its foot dark and wet.
      colour*=1.-.45*(1.-smoothstep(.5,2.6,alt+.8*(fine-.5)));
      aerieSkyShade=mix(aerieSkyShade,1.-lit,w);
      return mix(ground,colour,w);
    }
    #endif
    // Steep rock as each place wears it. AERIE_ROCK picks the habit: 1 massive granite,
    // 2 flat sandstone, 3 blocky lava, 4 gneiss slabs, 5 folded limestone, 6 sheeted
    // granite, 7 upright schist, 8 stacked flows and scree. All of it is fixed in the
    // world, in metres, and fades before it can shimmer.
    vec3 aerieCrag(vec3 ground,vec3 p,vec3 n,vec3 sun,float woody,float protect){
      #ifdef LOFOTEN_GNEISS
      return lofotenGneiss(ground,p,n,sun,protect);
      #endif
      // Metres of rock under one pixel.
      vec3 across=dFdx(p),down=dFdy(p);
      float px=sqrt(max(dot(across,across),dot(down,down)))*max(aerieRockBias,1.);
      // Snow, ice and water keep their own surface.
      // The surveys call mossy walls woodland. No wood stands on a face this
      // steep, so plant cover counts for less as the ground tips up.
      float footing=smoothstep(.40,.78,n.y);
      woody*=footing;
      float weight=.85*aerieSheer(n)*(1.-.85*clamp(woody,0.,1.))*smoothstep(.2,.95,protect)*
      #ifdef LANDSCAPE_TIDAL
                   smoothstep(.2,1.1,p.y-landscapeLevel);
      #else
                   smoothstep(.6,4.,p.y-landscapeLevel);
      #endif
      float mossiness=smoothstep(.02,.22,(ground.g-max(ground.r,ground.b))/(ground.g+.004));
      float aerieBare=0.;
      #ifdef AERIE_SKYSTONE
      {
        #ifndef AERIE_BARE
        #define AERIE_BARE vec2(.56,.74)
        #endif
        // The survey photograph already holds the wall's own shade and the light
        // shades it again, to near black. Bare rock out of the sun is lit by the
        // open sky, with a little green light back off the valley floor.
        float sunny=aerieSunLit<0.?smoothstep(-.02,.25,dot(n,sun)):aerieSunLit;
        float open=smoothstep(.2,.95,protect)*smoothstep(2.,12.,p.y-landscapeLevel);
        float bare=open*(1.-smoothstep(AERIE_BARE.x,AERIE_BARE.y,n.y))*(1.-.7*clamp(woody,0.,1.));
        float low=1.-smoothstep(5.,130.,p.y-landscapeLevel);
        vec3 day=vec3(.80,.91,1.10)*AERIE_SKYGAIN+vec3(.10,.11,.04)*low;
        float patch_=.70+.60*aerieCragNoise(p/53.);
        vec3 stone=AERIE_SKYSTONE*day*patch_;
        // No face in the sun is darker than the same rock under the sky alone.
        float dim=1.-smoothstep(.35,.8,dot(ground,vec3(.24,.61,.15))/dot(stone,vec3(.24,.61,.15)));
        float skylit=bare*max(1.-sunny,.6*dim);
        #ifdef AERIE_SKYKEEP
        // Where the painted colour is the rock itself, lift its own dark parts
        // and keep every bed and streak, instead of laying flat stone over it.
        float have=max(.002,dot(ground,vec3(.24,.61,.15)));
        vec3 lifted=ground*clamp(sqrt(dot(stone,vec3(.24,.61,.15))/have),1.,2.6);
        stone=mix(stone,lifted,AERIE_SKYKEEP);
        ground=mix(ground,stone*mix(vec3(1.),vec3(.55,.72,.34),mossiness*(1.-AERIE_SKYKEEP)),.92*skylit);
        #else
        ground=mix(ground,stone*mix(vec3(1.),vec3(.55,.72,.34),mossiness),.92*skylit);
        #endif
        float shelf=open*(1.-bare)*(1.-sunny)*smoothstep(35.,80.,p.y-landscapeLevel);
        ground=mix(ground,max(ground,stone*vec3(.22,.28,.15)),shelf);
        aerieSkyShade=skylit*(1.-sunny);
        aerieBare=bare;
        #ifdef AERIE_SCREE
        // Rockfall lies in pale fans at the foot of the walls.
        float foot=smoothstep(3.,14.,p.y-landscapeLevel)*(1.-smoothstep(80.,170.,p.y-landscapeLevel))
                  *smoothstep(.2,.95,protect)*(1.-.55*clamp(woody,0.,1.));
        float slope=smoothstep(.66,.74,n.y)*(1.-smoothstep(.83,.90,n.y));
        if(foot*slope>.01){
          // Long tongues down the fall line, broken into single stones at their edges.
          float fan=smoothstep(.46,.72,aerieCragNoise(vec3(p.x+.16*p.y,p.y*.11,p.z-.11*p.y)/31.+80.));
          float fine_=1.-smoothstep(1.2,3.5,px);
          float heap=mix(.5,aerieCragNoise(p/6.5+11.),1.-smoothstep(3.,8.,px));
          float stones=mix(.5,aerieCragNoise(p/2.1+29.),fine_);
          float cover=smoothstep(.62,.86,.45*fan+.40*heap+.40*stones);
          ground=mix(ground,AERIE_SCREE*day*(.45+1.1*stones),.8*foot*slope*cover);
        }
        #endif
      }
      #endif
      if(weight<.01)return ground;
      weight*=1.-(.18+.52*footing)*mossiness;
      float broad=aerieCragNoise(p/53.),sharp=1.-smoothstep(5.,14.,px);
      // The 17 m mottle settles to its mean before its cells are down to a pixel.
      float fine=mix(.5,aerieCragNoise(p/17.+7.1),1.-smoothstep(8.,17.,px));
      vec3 S=normalize(vec3(AERIE_CRAG_DIP.x,1.,AERIE_CRAG_DIP.y));
      vec3 cutA=vec3(.956,.07,.285),cutB=vec3(-.283,-.1,.954);
      #if AERIE_ROCK==3
        // Lava cools into slanting, angular prisms.
        cutA=normalize(vec3(.94,.16,.30));cutB=normalize(vec3(-.32,-.24,.92));
      #elif AERIE_ROCK==4
        cutB=normalize(vec3(-.28,.75,.6));
      #elif AERIE_ROCK==6
        // Leaning cross joints, so sheets do not stack into square courses.
        cutA=normalize(vec3(.90,.30,.31));cutB=normalize(vec3(-.36,-.24,.90));
      #elif AERIE_ROCK==7
        // Upright leaves break across, on shelves.
        cutA=normalize(vec3(-.12,.96,.25));cutB=normalize(vec3(-.4,.35,.85));
      #endif
      float opening=smoothstep(.34,.62,fine);
      float bendBig=(broad-.5)*.55,bend=(fine-.5)*.45+(broad-.5)*.3;
      #if AERIE_ROCK==5
        // Limestone folded into long arches and tight kinks.
        float fold=40.*sin(p.x*.0083+1.6*sin(p.z*.0052))+15.*sin(dot(p.xz,vec2(-.019,.027)))
                  +46.*(aerieCragNoise(p/vec3(190.,900.,190.))-.5);
      #elif AERIE_ROCK==6
        // Sheet joints follow the old dome of the pluton, so they rise and fall.
        float fold=5.*sin(p.x*.021+1.4*sin(p.z*.013))+2.5*sin(dot(p.xz,vec2(-.031,.043)));
      #else
        float fold=0.;
      #endif
      // Broken faces at 38, 12 and 4 metres, fixed in the rock. Each has its own slope
      // to the sun, sits proud or recessed, and throws a shadow on its neighbour.
      // Turned a little off every axis and warped, so no lattice shows. Folding the field
      // about its mean cuts crooked gullies with plane walls between them.
      mat3 askew=mat3(.83,.17,-.53, -.08,.98,.19, .55,-.12,.83);
      // In folded beds the broken faces ride the folds, so shelves follow the strata.
      vec3 lattice=askew*(p+vec3(0.,fold,0.))+vec3(fine-.5,broad-.5,.5-fine)*vec3(3.5,3.,3.5);
      float front=dot(n,sun);
      vec3 along=sun-n*front;
      float level_=length(along),climb=max(front,.12)/max(level_,.25);
      along/=max(level_,.001);
      vec3 tilt=vec3(0.);
      float thrown=0.,recess=0.,cleave=0.,crease=.5;
      // A wall seen slantwise a few hundred metres off has metres under each pixel
      // and still needs its faces. Farther off they would only mottle it.
      #ifdef AERIE_SKYSTONE
      float near_=1.-smoothstep(1.6,3.6,px);
      #else
      float near_=1.-smoothstep(.9,2.2,px);
      #endif
      for(int octave=0;octave<3;octave++){
        float size=octave==0?38.:octave==1?13.:4.5;
        float clear=near_*(1.-smoothstep(size/11.,size/5.5,px));
        if(clear<=0.)continue;
        vec3 piece=size*AERIE_PIECE,q=lattice/piece+17.3*float(octave);
        vec4 g=aerieCragFacet(q);
        if(octave==1)crease=mix(.5,g.w,clear);
        float side=g.w<.5?-1.:1.,high=abs(g.w-.5);
        vec3 rise=(g.xyz*side/piece)*askew;
        float depth=size*(octave==0?.30:octave==1?.24:.13)*AERIE_RELIEF;
        vec3 lay=rise-n*dot(n,rise);
        tilt-=lay*depth*clear;
        // The upright gully floors split into dark, sharp clefts.
        float slope_=max(length(lay),.0001),wide=.007*size+.05;
        cleave=max(cleave,clamp((wide-high/slope_)/px+.5,0.,1.)*clamp(wide*2./px,0.,1.)*(1.-smoothstep(.40,.75,abs(lay.y)/slope_))*clear*(octave==2?.6:1.));
        recess+=(smoothstep(.14,.0,high)*.9-(high-.12)*1.4)*(octave==0?.50:octave==1?.40:.22)*clear;
        if(front>0.&&octave<2){
          float reach=.30*size;
          float over=abs(aerieCragFacet(q+askew*(along*reach)/piece).w-.5);
          thrown=max(thrown,clamp((depth*(over-high)-reach*climb)/px+.5,0.,1.)*clear);
        }
      }
      // Flat-laid beds and lava flows keep level lips; broken massive rock does not.
      #if AERIE_ROCK==2||AERIE_ROCK==8
      float kink=.2*(crease-.5);
      #else
      float kink=crease-.5;
      #endif
      float jag=kink*3.;
      bend+=kink*.9;bendBig+=kink*.12;
      AerieCragFace big=aerieCragRank(p,n,sun,S,cutA,cutB,AERIE_SIZE.x,AERIE_SIZE.y,
                                      fold+bendBig*AERIE_SIZE.x,AERIE_WANDER*((fine-.5)*5.+jag)/AERIE_SIZE.y,opening,px,1.);
      #if AERIE_ROCK==7
        vec3 fineA=cutA,fineB=cutB;
      #else
        // The minor joints run askew of the major ones.
        vec3 fineA=cutB.zyx*vec3(-1.,1.,1.),fineB=cutA.zyx*vec3(-1.,1.,1.);
      #endif
      AerieCragFace small=aerieCragRank(p,n,sun,S,fineA,fineB,AERIE_SIZE.z,AERIE_SIZE.w,
                                        fold+bend*AERIE_SIZE.z+bendBig*AERIE_SIZE.x*.25+jag*.35,AERIE_WANDER*((fine-.5)*4.+jag)/AERIE_SIZE.w,opening,px,2.);
      float shade=max(thrown,max(big.shade,small.shade)),under=max(big.under,small.under*.8);
      under=max(under,.75*smoothstep(.12,.45,-tilt.y));
      float gap=max(max(big.gap,small.gap*.85),cleave*(.35+.65*opening));
      // Shelves break along their length, or they would read as drawn lines.
      float tread=max(big.tread,small.tread)*smoothstep(.30,.62,fine+.6*(crease-.5));
      vec3 lean=AERIE_LOOK.x*(big.lean*.75+small.lean);
      lean+=AERIE_HABIT.y*(big.round_*.7+small.round_*.8)+tilt;
      float tone=(broad-.5)*.26+(fine-.5)*.16+AERIE_LOOK.y*(.30*big.tone+.24*small.tone)+.14*(crease-.5);
      // Turned off the axes, so no lattice shows in what follows.
      vec3 skew=vec3(dot(p,vec3(.80,.36,.48)),dot(p,vec3(-.60,.48,.64)),dot(p,vec3(0.,-.80,.60)));
      // Breaks below the joints for close passes, hard edged like the large ones.
      vec3 rough=vec3(0.);
      float hand=1.-smoothstep(.09,.25,px);
      if(hand>0.){
        vec3 piece=1.4*AERIE_PIECE;
        vec4 g=aerieCragFacet(lattice/piece+53.);
        rough-=(g.xyz*(g.w<.5?-1.:1.)/piece)*askew*(.20*hand);tone+=.20*(g.w-.5)*hand;
      }
      rough-=n*dot(rough,n);
      vec3 tint=AERIE_TINT,moss=vec3(1.);float mossy=0.,smooth_=0.;
      // Water seeps out along the major joints, so streaks start under a ledge and die out below.
      float run=smoothstep(.40,.60,broad);
      float seep=1.-smoothstep(.10*AERIE_SIZE.x,AERIE_SIZE.x*(.35+.65*run),big.unit.z);
      float stain=0.,drip=0.;
      #if AERIE_ROCK==2 || defined(AERIE_STREAK)
      if(sharp>0.){
      #else
      if(run*seep*sharp>0.){
      #endif
        drip=.55*aerieCragNoise(p/vec3(19.,260.,19.))+.45*(.5+aerieCragGrain(p+3.7,vec3(4.6,120.,4.6),px));
        stain=smoothstep(.52,.63,drip+.16*(fine-.5))*run*seep*sharp;
      }

      #if AERIE_ROCK==1
        // Exfoliation: shells of granite spall away and leave arches. Each lip
        // shades the fresh, pale stone below it.
        float turn=smoothstep(.3,.7,abs(n.x)/(abs(n.x)+abs(n.z)+.001));
        float drop=clamp(sun.y/max(dot(n,sun),.25),0.,2.5),scar=0.;
        for(int side=0;side<2;side++){
          float share=side==0?1.-turn:turn;
          if(share<.01)continue;
          vec2 q=vec2((side==0?p.x:p.z)+46.*(broad-.5),p.y+17.*(broad-.5)+4.*(fine-.5)+jag*.6);
          for(int rank=0;rank<2;rank++){
            vec4 arch=aerieCragArch(q,rank==0?vec2(176.,139.):vec2(67.,53.),float(rank+3+4*side),px);
            float depth=rank==0?6.:2.8;
            shade=max(shade,aerieCragReach(arch.x,depth*drop,px)*arch.z*share);
            under=max(under,aerieCragReach(arch.x,depth*1.5,px)*arch.z*share);
            tread=max(tread,aerieCragReach(-arch.x,depth*.35,px)*step(arch.x,0.)*arch.z*share*.7);
            scar=max(scar,(1.-smoothstep(depth,arch.y,arch.x))*clamp(arch.x/px+.5,0.,1.)*arch.z*arch.w*share);
          }
        }
        tint*=mix(vec3(1.),vec3(1.20,1.16,1.08),scar);stain*=1.-.8*scar;
        // Black lichen mottles the old surfaces; iron warms others.
        float mottle=px<3.?aerieCragNoise(skew/vec3(3.1,4.7,3.1)+15.)+.7*aerieCragGrain(skew+2.,vec3(.8,1.,.8),px):0.;
        tint*=1.-.34*smoothstep(.64,.80,mottle)*(1.-smoothstep(1.3,3.,px))*(1.-scar);
        float rust=smoothstep(.56,.80,aerieCragNoise(p/vec3(31.,57.,31.)+21.));
        tint*=mix(vec3(1.),vec3(1.13,.97,.79),rust*.8);
      #elif AERIE_ROCK==2
        // Red, buff and brown formations. Soft beds slump into slopes of rubble.
        float key=big.unit.x;
        vec3 bedTint=key<.3?vec3(1.20,.88,.68):key<.55?vec3(.82,.66,.62):key<.8?vec3(1.04,.95,.86):vec3(1.30,1.18,.98);
        tint*=mix(vec3(1.),bedTint,big.see);
        float thin=small.unit.x;
        tint*=1.+vec3(.22,.20,.18)*(thin-.5)*small.see;
        smooth_=(1.-smoothstep(.24,.36,key))*big.see;
        // Desert varnish hangs from the lip of each massive bed.
        float hang=1.-smoothstep(0.,AERIE_SIZE.x*(.35+.6*run),big.unit.z);
        stain=max(stain*.6,smoothstep(.42,.64,drip)*hang*sharp)*(1.-smooth_);
        float lamina=sin((p.y+.33*dot(p.xz,cutA.xz))*5.2+5.*fine)*(1.-smoothstep(.2,.55,px));
        float cross_=sin(dot(p,vec3(.23,.97,.11))*11.+2.5*fine+step(.5,small.unit.x)*dot(p.xz,cutA.xz)*5.)*(1.-smoothstep(.09,.24,px));
        tone+=.10*lamina*step(.35,thin)+.07*cross_*(1.-smooth_);
      #elif AERIE_ROCK==3
        // Orange and pale green lichen over dark fine-grained lava.
        float lichen=aerieCragNoise(p/vec3(19.,13.,19.)+4.)+.5*aerieCragGrain(p+8.,vec3(3.1,2.3,3.1),px);
        tint*=mix(vec3(1.),vec3(1.30,1.04,.70),smoothstep(.62,.80,lichen)*sharp);
        tint*=mix(vec3(1.),vec3(1.10,1.13,1.02),smoothstep(.38,.22,lichen)*sharp);
      #elif AERIE_ROCK==4
        // Banded gneiss: dark mica and pale feldspar layers along the foliation.
        float layer=dot(p,S)+(broad-.5)*22.+(fine-.5)*7.;
        float band=.9*aerieCragGrain(vec3(layer,1.5,2.5),vec3(9.,9.,9.),px)+.8*aerieCragGrain(vec3(layer,7.5,4.5),vec3(2.4,2.4,2.4),px)
                  +.6*aerieCragGrain(vec3(layer,3.5,9.5),vec3(.7,.7,.7),px);
        tone+=.62*band;
        tint*=1.+vec3(.09,.01,-.07)*clamp(band*3.,-1.,1.);
        mossy=smoothstep(.47,.66,fine+.35*(broad-.5))*max(tread,max(small.gap,big.gap));
        mossy=max(mossy,smoothstep(.64,.78,aerieCragNoise(p/vec3(23.,9.,23.)+31.))*.8*(1.-smoothstep(3.5,8.,px)));
        mossy*=clamp(1.+2.8*aerieCragGrain(skew+57.,vec3(2.4,1.8,2.4),px),0.,1.3);
        moss=vec3(.74,.98,.46);
      #elif AERIE_ROCK==5
        // Hard pale limestone stands in cliffs; dark marl wears back into grassy ledges.
        float soft=(1.-smoothstep(.30,.42,big.unit.x))*big.see,marl=(1.-smoothstep(.28,.44,small.unit.x))*small.see;
        tint*=mix(vec3(1.),vec3(.78,.75,.69),soft)*mix(vec3(1.),vec3(.84,.82,.77),marl);
        tint*=1.+(big.unit.x-.55)*vec3(.30,.27,.18)*big.see;
        // Marl still breaks: only part of its joints and faces are lost.
        smooth_=soft*.3;
        mossy=max(tread,soft*.6)*smoothstep(.40,.62,fine+.6*aerieCragGrain(p+44.,vec3(6.,4.,6.),px))
             *smoothstep(.38,.64,aerieCragNoise(p/vec3(47.,23.,47.)+27.));
        moss=vec3(.72,.95,.48);
      #elif AERIE_ROCK==6
        // Pink feldspar, pale lichen crusts and the black band the tide reaches.
        float crust=aerieCragNoise(p/vec3(7.,5.,7.)+2.)+.6*aerieCragGrain(p+6.,vec3(1.3,1.,1.3),px);
        tint=mix(tint,vec3(1.08,1.12,1.10),smoothstep(.64,.76,crust)*.8*(1.-smoothstep(2.,4.5,px)));
        tint*=1.+vec3(.12,.02,-.04)*(broad-.5)*2.;
        #ifdef LANDSCAPE_TIDAL
        float tide=p.y-landscapeLevel+2.4*(fine-.5);
        tint*=mix(vec3(1.),vec3(.24,.25,.23),(1.-smoothstep(3.2,4.4,tide)));
        #endif
      #elif AERIE_ROCK==7
        // Rust bleeds from the schist. Shrubs hold the shelves.
        float rust=smoothstep(.54,.80,aerieCragNoise(p/vec3(17.,43.,17.)+12.));
        tint*=mix(vec3(1.),vec3(1.24,.96,.74),rust*sharp);
        float leaf=aerieCragNoise(p/vec3(3.6,2.6,3.6)+61.);
        mossy=smoothstep(.55,.70,aerieCragNoise(p/vec3(29.,13.,29.)+52.))*smoothstep(.35,.6,leaf*(1.-smoothstep(1.3,2.6,px))+.5*smoothstep(1.3,2.6,px))*(1.-smoothstep(3.,8.,px));
        mossy=max(mossy,tread*smoothstep(.4,.6,fine));
        mossy*=clamp(.9+2.6*aerieCragGrain(skew+57.,vec3(1.8,1.4,1.8),px),0.,1.2);
        moss=vec3(.55,.80,.32);
      #elif AERIE_ROCK==8
        // Each flow: a columned body under a rubbly, oxidised top. Pale ash between some.
        float depth=big.unit.y/(big.unit.y+big.unit.z+.001);
        float rubble=smoothstep(.60,.72,depth+.3*(fine-.5));
        float ash=step(.62,big.unit.x);
        rubble*=big.see;
        tint*=mix(vec3(.90,.93,.98),mix(vec3(1.30,.92,.70),vec3(1.55,1.40,1.12),ash),rubble);
        shade*=1.-.7*rubble;gap*=1.-.8*rubble;lean*=1.-.6*rubble;
        tone+=rubble*(.45*aerieCragGrain(p+71.,vec3(3.4,2.6,3.4),px)-.0);
        float dike=abs(fract(dot(p.xz,vec2(.0021,.0013))+.21*broad+.06*fine)-.5)*380.;
        tint*=1.-.42*aerieCragReach(dike,3.+4.*fine,px)*min(1.,9./px);
        // Scree runs down the gullies and buries the ledges.
        float fan=aerieCragNoise(vec3(p.x+.16*p.y,p.y*.11,p.z-.11*p.y)/71.+80.)+.25*(fine-.5);
        smooth_=smoothstep(.585-.025-px*.006,.585+.025+px*.006,fan);
        tint=mix(tint,vec3(1.22,1.16,1.06),smooth_);stain*=1.-smooth_;
        tone+=smooth_*.5*aerieCragGrain(p+90.,vec3(2.2,1.6,2.2),px);
      #endif

      // Rubble and scree lie smooth: no joints or ledges show through them.
      shade*=1.-.85*smooth_;under*=1.-.85*smooth_;gap*=1.-.85*smooth_;lean*=1.-.7*smooth_;
      lean.y+=.45*tread;
      recess*=(1.-.8*smooth_)*(front>0.?1.:1.4);
      vec3 face=normalize(n+lean-rough*AERIE_HABIT.z*(1.-.5*smooth_));
      // A wall turned from the sun is lit by the sky, which is brightest on
      // the sun's side and overhead. Without that its blocks would vanish.
      vec3 glow=normalize(vec3(sun.x,.8,sun.z)+.7*vec3(-sun.z,0.,sun.x));
      float before=.34*max(.12,.48+.38*dot(n,glow)+.55*n.y)+.72*max(0.,dot(n,sun));
      float sky=.34*max(.08,.48+.38*dot(face,glow)+.55*face.y)*(1.-.70*under)*clamp(1.-.70*recess,.40,1.35);
      float beam=.72*max(0.,dot(face,sun))*(1.-.90*shade);
      // Light reaches little of an open joint, even with the sun behind the wall.
      float cleft=AERIE_CRAG.z*gap;
      float planes=clamp((sky+beam+.02)/(before+.02),.26,2.1)*(1.-.68*min(1.,cleft));
      stain*=AERIE_CRAG_STAIN;
      #ifdef AERIE_SKYSTONE
      // Shelves and faces that tip up carry pale dust; hollows, undersides and
      // open joints stay damp and dark.
      float form=clamp(1.+1.9*(face.y-n.y),.4,1.9)*clamp(1.-.75*recess,.35,1.35)
                *(1.-.55*under)*(1.-.7*min(1.,cleft))*(1.+.5*tread);
      float dull=1.-smoothstep(.04,.20,dot(ground,vec3(.24,.61,.15)));
      #ifndef AERIE_FORM
      #define AERIE_FORM 1.
      #endif
      planes*=mix(1.,form,AERIE_FORM*max(.45+.55*dull,aerieSkyShade));
      #endif
      vec3 rock=ground*tint*clamp(1.+tone,.5,1.6)*planes;
      rock*=mix(vec3(1.),vec3(.40,.41,.45),stain);
      #if AERIE_ROCK==1
        // Glacial granite is grey, whatever the evening does to it.
        rock=mix(rock,vec3(dot(rock,vec3(.24,.61,.15)))*vec3(1.03,1.,.96),.34);
      #endif
      rock=mix(rock,rock*moss+vec3(.002,.006,0.),mossy*.85);
      #ifdef AERIE_STREAK
      // Water runs straight down a clean face and darkens it for a long way.
      rock*=mix(vec3(1.),AERIE_STREAK,smoothstep(.54,.70,drip)*smoothstep(.36,.62,broad)*sharp*aerieBare);
      #endif
      return mix(ground,rock,weight);
    }
    vec3 landscapeGround(vec3 native,vec3 p,vec3 n,vec3 sun,float forest,float protection) {
      float d=distance(p,cameraPosition);
      vec2 uv=landscapeUV(p.xz);
      vec2 edge=min(uv,1.-uv)/landscapeBounds.zw;
      float coverage=smoothstep(0.,165.,min(edge.x,edge.y));
      vec4 observation=landscapeSurvey(uv);
      float exposed=clamp((observation.a-.40)/.59,0.,1.);
      float nativeY=landscapeLuma(native);
      vec3 ray=normalize(p-cameraPosition);
      float woody=clamp(forest,0.,1.);
      float cliff=(1.-smoothstep(.43,.84,n.y))*(1.-.82*woody);
      float shore=1.-smoothstep(1.2,11.,abs(p.y-landscapeLevel));
      float eyeFade=1.-smoothstep(4900.,18700.,d);
      vec4 treeField=canopyObservation(p.xz);
      float heightMetres=treeField.r*255.;
      float closure=smoothstep(.18,.72,treeField.g)*smoothstep(2.5,11.,heightMetres)*smoothstep(.36,.64,n.y);
      float approach=0.;
      #ifdef LANDSCAPE_APPROACH
      vec2 station=approachUV(p.xz);
      approach=approachWeight(station);
      if(approach>0.){
        // Keep ground photographs fixed. Rooted crowns supply their own parallax.
        vec4 local=approachPhoto(station);
        float water=smoothstep(.035,.19,local.b-local.r)*smoothstep(.008,.11,local.b-local.g);
        observation.rgb=mix(observation.rgb,local.rgb,approach*(1.-shore*water));
      }
      #endif

      vec2 flightUV=departureUV(p.xz);
      float nearPhoto=departurePhotoRect.z>0.?departureWeight(flightUV):0.;
      if(nearPhoto>0.){
        vec4 local=departurePhoto(flightUV);
        float bankWater=smoothstep(.035,.19,local.b-local.r)*smoothstep(.008,.11,local.b-local.g);
        observation.rgb=mix(observation.rgb,local.rgb,nearPhoto*(1.-bankWater*shore));
      }

      // Project fractures up the rock face in metres. Mapped canopy and gravel
      // stay on the ground plane. The different source widths match the scale
      // of joints, groups of tree crowns and gravel bars seen in a flight.
      // Two fixed side projections keep features attached across curved ridges.
      vec2 px=vec2(p.z+.14*p.x,-p.y+.11*p.x),pz=vec2(-p.x+.16*p.z,-p.y+.08*p.z);
      float side=smoothstep(.20,.80,abs(n.x)/(abs(n.x)+abs(n.z)+.001));
      vec3 rock=mix(landscapeCapture(pz/vec2(212.,167.),0.),landscapeCapture(px/vec2(212.,167.),0.),side);
      vec2 wide=mat2(.921,.390,-.390,.921)*p.xz;
      vec3 leaves=landscapeCapture(wide/139.+vec2(.26,.17),1.);
      vec3 floorDetail=mix(landscapeCapture(wide/94.,2.),landscapeCapture((p.xz+.18*p.y)/51.,3.),shore);
      vec3 grain=mix(mix(floorDetail,leaves,woody),rock,cliff);
      float textureContrast=clamp(.83*grain.r+.47*grain.b+.20*grain.g,-.68,.77);
      vec3 raw=observation.rgb;
      // One texel of an overhead picture runs tens of metres down a wall. Keep its broad colour only.
      float sheer=aerieSheer(n)*(1.-woody);
      if(sheer>.01)raw=mix(raw,textureLod(landscapeSheet,clamp(uv,.0005,.9995)*landscapeScale,3.5).rgb,sheer);
      float photoY=landscapeLuma(raw);
      float incidence=max(0.,dot(n,sun));
      vec3 light=landscapeSky*(.47+.50*exposed+.19*max(0.,n.y))+
        landscapeBeam*incidence*(.23+1.32*smoothstep(.25,.70,exposed));
      vec3 photo=pow(max(raw,vec3(.0001)),vec3(2.2))*light;
      // The orthophoto has an increasingly narrow footprint on steep slopes.
      // Retain the material of the native wall, with measured light and the
      // oblique rock capture supplying the features an overhead camera loses.
      float rockValue=max(nativeY,.016+.086*photoY)*(.72+.53*exposed);
      vec3 nativeHue=(native+.016)/(nativeY+.016);
      vec3 rockBase=rockValue*mix(vec3(.99,.99,1.02),clamp(nativeHue,.57,1.45),.70);
      photo=mix(photo,rockBase,cliff*.36);
      #ifdef LANDSCAPE_SANDSTONE
      vec3 beds=clamp((native+.006)/(nativeY+.006),vec3(.22),vec3(2.9));
      photo=mix(photo,landscapeLuma(photo)*beds,.72);
      #endif
      float regional=coverage*mix(.14+.71*smoothstep(26.,380.,d),.54+.36*smoothstep(45.,390.,d),approach);
      regional=mix(regional,.89,nearPhoto*(1.-.55*cliff));
      // The original terrain carries higher resolution ridge and shore samples.
      // Use the broader photograph for its color as the view opens.
      float distanceBlend=smoothstep(650.,2700.,d);
      regional=mix(regional,min(regional,.34),distanceBlend);
      // The wall's own side-projected rock holds its detail.
      regional*=1.-.55*sheer;
      vec3 ground=mix(native,photo,regional*protection);
      // Features below the map's sampling interval retain their original
      // materials. Cavity, crowns and lithology remain visible at ridge distance.
      float detailWeight=(.12+.58*smoothstep(18.,110.,d))*eyeFade;
      ground*=1.+textureContrast*detailWeight*(.70+.42*cliff)*protection;
      // Surveyed canopy blocks skylight at the forest floor. Exposed rock,
      // roads, water and openings retain their own light.
      float stand=coverage*protection*closure*(1.-.68*shore);
      vec3 leafLight=landscapeSky*(.38+.52*treeField.b)+landscapeBeam*incidence*(.12+.36*exposed);
      vec3 forestFloor=pow(max(raw,vec3(.001)),vec3(2.2))*leafLight;
      forestFloor*=.78+.32*clamp(.8*leaves.r+.42*leaves.b,-.65,.8);
      ground=mix(ground,forestFloor,stand*mix(.46+.39*smoothstep(34.,250.,d),.28,distanceBlend));
      float crownShadow=1.-clamp((treeField.a*255.-150.)/105.,0.,1.);
      float beamShare=standShadowStrength()*(.18+.55*incidence)*(.28+.72*exposed);
      ground*=mix(vec3(1.),vec3(.31,.37,.48),coverage*protection*crownShadow*beamShare);
      float bankHeight=p.y-landscapeLevel;
      float damp=(1.-smoothstep(.12,1.6+.95*grain.g,bankHeight))*smoothstep(-.38,.0,bankHeight);
      float grazing=pow(1.-max(.0,dot(n,-ray)),4.);
      ground=ground*(1.-.32*damp*protection)+landscapeSky*(.007+.015*grazing)*damp*protection;
      #ifdef LANDSCAPE_SANDSTONE
      ground=mix(native,ground,.28+.57*smoothstep(.31,.90,n.y));
      #endif
      float stoneMask=coverage*protection*(1.-smoothstep(.55,.85,n.y))*(1.-.80*woody)*(1.-.78*closure)*
        smoothstep(-.20,1.6,p.y-landscapeLevel)*(1.-smoothstep(1600.,4500.,d));
      if(landscapeMineral.z>0.&&stoneMask>.025)
        ground=mix(ground,aerieSurfaceFractures(ground,p,n,sun,ray,exposed,d),min(.96,stoneMask));
      ground=aerieRelightGround(ground,p,n,sun,light,raw,coverage,protection,woody,closure,shore,d);
      float shelter=1.-exposed;
      ground+=coverage*protection*landscapeSky*vec3(.010,.013,.017)*shelter*(.32+.68*cliff);
      #ifdef LANDSCAPE_FIELD_PHOTO
      ground=fieldStone(ground,p,light,coverage*protection*(.83+.15*cliff));
      #endif
      // Shade distant surfaces in world space before the region applies aerial perspective.
      ground=localSurface(ground,p,n,closure,cliff,woody,protection,d);
      ground=landformRelief(ground,p,n,sun,closure,cliff,woody,protection,d);
      ground=surveyedDistance(ground,p,n,sun,protection);
      ground=aerieTalus(ground,p,n,sun,closure,shore,coverage*protection,d);
      ground=brokenLight(ground,p,n,sun,d,max(closure,woody),protection);
      ground=hillsideLight(p,n,sun,ground,max(woody,closure),protection,d);
      #ifdef BERTE_HEATH
      // Lichen woodland floor from the shore to the ridge tops. Exclude the
      // photographed camp apron at the narrows.
      float inCamp=1.-smoothstep(100.,221.,length(p.xz-vec2(-28.,1752.)));
      float understory=coverage*protection*smoothstep(.55,.92,n.y)*(1.-smoothstep(2400.,4800.,d))*(1.-inCamp);
      float bankRise=p.y-landscapeLevel;
      if(understory>.005&&bankRise>0.){
        float tuft=1.;
        vec3 grade=n;
        if(groundScanRect.z>0.){
          vec3 shrub,plantN;
          aerieReadScan(mat2(.83,.56,-.56,.83)*p.xz/23.,2.,shrub,plantN);
          tuft=mix(1.,clamp(landscapeLuma(shrub),.45,1.55),1.-smoothstep(90.,380.,d));
          grade=normalize(n+vec3(plantN.x,.0,plantN.y)*(1.-smoothstep(90.,380.,d)));
        }
        vec3 lit=landscapeSky*(.44+.34*grade.y)+landscapeBeam*exposed*max(.0,dot(sun,grade));
        vec3 bedding=standGroundLight(berteMatColour(p.xz,d,closure,bankRise)*lit*tuft,p);
        ground=mix(ground,bedding,understory*smoothstep(.45,1.5,bankRise)*.95);
        vec4 stones=berteBoulders(p.xz,bankRise,d);
        ground=mix(ground,stones.rgb*lit,stones.a*understory*(1.-smoothstep(1100.,2300.,d)));
      }
      #endif
      #ifdef ALPINE_BEDS
      // The orthophoto stretches over steep bedding. Reconstruct its light
      // at the scale of flutes and ledges rather than amplifying those streaks.
      vec3 ridgeNormal=aerieTerrainNormal(aerieTerrainField(p.xz).rg);
      vec3 face=normalize(.58*n+.42*ridgeNormal);
      float steep=smoothstep(.055,.46,1.-face.y);
      float faceMix=steep*coverage*(1.-.69*closure)*smoothstep(32.,180.,d)*(1.-.75*aerieSheer(n)*(1.-smoothstep(400.,1100.,d)))*
        (1.-smoothstep(4300.,9500.,d))*smoothstep(4.,25.,p.y-landscapeLevel);
      if(faceMix>.005&&groundScanRect.z>0.){
        // Fixed east and north projections retain metre scale as the valley
        // turns. Follow the same bedding plane on opposite walls.
        vec2 side=face.xz*face.xz;
        float east=side.x/max(.001,side.x+side.y);
        vec2 slip=vec2(17.*sin(.012*p.y+.003*p.x-.008*p.z),
                        .085*p.x-.108*p.z+6.*sin(.018*p.x+.013*p.z));
        vec2 se=vec2(p.z,-p.y)+slip,sw=vec2(-p.x,-p.y)+slip;
        vec2 plane=vec2(378.,136.);
        vec3 mineral=vec3(.33,.326,.304);
        vec3 toneE,nE,toneW,nW;
        aerieReadScan(se/plane,0.,toneE,nE);
        aerieReadScan(sw/plane,0.,toneW,nW);
        vec3 detail=vec3(-nW.x*(1.-east),-mix(nW.y,nE.y,east),nE.x*east);
        float sunlit=max(.0,dot(sun,normalize(face+detail*1.74)));
        float grooves=clamp(landscapeLuma(mix(toneW,toneE,east)),.27,1.84);
        vec4 gash=mix(aerieMineralSample((sw+.48*slip)/vec2(113.,207.)),
                      aerieMineralSample((se+.48*slip)/vec2(113.,207.)),east);
        float crack=smoothstep(.39,.72,gash.a);
        float chute=clamp((.52+.59*grooves)*(.52+.94*gash.r)*(.54+.56*crack),.25,1.69);
        float aperture=clamp((observation.a-.52)/.48,.13,1.);
        vec3 diffuse=landscapeSky*(.30+.43*aperture)*vec3(.81,.90,1.09);
        vec3 beam=landscapeBeam*sunlit*(.26+1.87*exposed);
        vec3 wall=mineral*(diffuse+beam)*chute;
        float grass=smoothstep(.0,.11,raw.g-.52*raw.r-.48*raw.b)*(1.-steep*.69);
        float lightness=landscapeLuma(ground);
        float fit=clamp((.018+lightness)/(.032+landscapeLuma(wall)),.44,2.05);
        wall*=pow(fit,.45);
        vec3 faceLight=mix(ground,wall,(1.-.83*grass)*.74);
        faceLight*=mix(.48,1.46,smoothstep(.42,1.43,chute));
        // Cliff faces retain narrow seams between buttresses even when
        // the footprint spans several metres. Light each groove across
        // the slope, keeping the colour of bare and vegetated ledges apart.
        vec2 lateral=normalize(vec2(-face.z,face.x)+vec2(.0001));
        vec2 block=vec2(.83*p.x-.56*p.z,-p.y+.18*p.z);
        vec2 axisA=block/vec2(123.,376.);
        vec2 axisB=vec2(.67*p.z+.74*p.x,-p.y-.25*p.x)/vec2(74.,188.);
        vec4 vein=aerieMineralSample(axisA+.11*slip/plane);
        vec4 flake=aerieMineralSample(axisB+.16*vein.gb);
        float groove=smoothstep(.18,.69,.61*vein.a+.39*flake.a);
        float tilt=dot(lateral,sun.xz)*(.68*(vein.g-.5)+.43*(flake.g-.5));
        float crestLight=clamp(.24+.86*dot(sun,face)+tilt,0.,1.);
        vec3 fold=mix(vec3(.46,.56,.75),vec3(1.47,1.31,1.07),crestLight);
        float trace=clamp(.94*(vein.r-.5)+.62*(flake.r-.5)+.77*(groove-.63),-.86,.68);
        faceLight*=fold*exp2(trace);
        ground=mix(ground,faceLight,faceMix*mix(.65,1.,protection));
      }
      #endif
      ground=woodedSlope(ground,p,n,sun,coverage*closure*protection,d);
      // Across the valley the ground photograph already contains baked
      // light. Separate it from the light cast by today's low sun. Resolve
      // the sky aperture and the shelter of the ridge in survey coordinates.
      float rangeWeight=coverage*protection*(1.-smoothstep(7300.,15700.,d));
      if(groundFarRect.z>0.&&rangeWeight>.002){
        vec4 site=aerieTerrainField(p.xz);
        vec3 measured=aerieTerrainNormal(site.rg);
        vec3 plane=normalize(n*.61+measured*.39);
        float sky=smoothstep(.49,.98,site.a);
        float wall=smoothstep(.046,.61,1.-plane.y);
        float stands=max(woody,closure);
        float grazing=1.-smoothstep(.08,.48,sun.y);
        float exposedRim=smoothstep(-.15,.41,dot(plane,sun))*smoothstep(.08,.82,site.b);
        float available=clamp(.18+.82*sky,0.,1.);
        float noon=smoothstep(.23,.54,landscapeSky.g);
        vec3 bounce=mix(vec3(.42,.52,.67),vec3(.76,.85,.97),available);
        vec3 rim=mix(vec3(1.57,1.38,1.06),vec3(1.92,1.31,.78),grazing);
        vec3 gain=mix(bounce,rim,exposedRim);
        gain=mix(vec3(.62,.82,1.11)*(.55+available*.98),gain,noon);
        vec3 hill=ground*gain;
        // A vertical projection preserves flutes on steep faces. Blend the
        // east and north scans across spurs instead of stretching the ortho.
        float exposedStone=smoothstep(.04,.27,1.-plane.y);
        float screened=max(closure,woody*(1.-.64*exposedStone));
        float cliffWeight=smoothstep(.018,.18,1.-plane.y)*(1.-.83*screened)*smoothstep(12.,95.,d);
        if(groundScanRect.z>0.&&cliffWeight>.012){
          vec2 slopeWeight=plane.xz*plane.xz;
          float east=slopeWeight.x/max(.001,slopeWeight.x+slopeWeight.y);
          vec2 warp=vec2(6.8*sin(.031*p.y+.024*p.z-.014*p.x),.16*p.x-.11*p.z+4.6*sin(p.z*.036));
          vec2 metric=vec2(98.,237.);
          #ifdef LANDSCAPE_SANDSTONE
            metric=vec2(210.,90.);
            warp=vec2(warp.x,.025*p.z+.021*p.x);
          #endif
          // Two families of intersecting joints, with short shelves
          // across the flutes. Keep metres and relief in the same basis.
          vec2 a=(vec2(p.z,-p.y)+warp)/metric;
          vec2 b=(vec2(-p.x,-p.y)+warp)/metric;
          vec3 xe,xn,ze,zn;
          aerieReadScan(a,0.,xe,xn);
          aerieReadScan(b,0.,ze,zn);
          vec3 facet=vec3(-zn.x*(1.-east),-mix(zn.y,xn.y,east),xn.x*east);
          float grain=clamp(landscapeLuma(mix(ze,xe,east)),.32,1.65);
          float recess=clamp(mix(zn.z,xn.z,east),.25,1.);
          float joint=0.,cut=0.,lip=0.;
          if(landscapeMineral.z>0.){
            vec2 spans=vec2(485.,341.);
            #ifdef LANDSCAPE_SANDSTONE
              spans=vec2(280.,74.);
            #endif
            vec2 bed=(warp.yx*vec2(.52,.37)+vec2(.17*p.y,-p.y))/spans;
            vec2 u=bed+vec2(p.z,.096*p.z)/spans;
            vec2 v=bed+vec2(-p.x,-.097*p.x)/spans;
            vec4 one=aerieMineralSample(u),two=aerieMineralSample(v);
            vec4 ledge=mix(two,one,east);
            vec2 x=(one.gb*2.-1.)*(1.-2.*mod(floor(u),2.));
            vec2 z=(two.gb*2.-1.)*(1.-2.*mod(floor(v),2.));
            facet+=vec3(-z.x*(1.-east),-mix(z.y,x.y,east),x.x*east)*1.59;
            float local=1.-smoothstep(.037,.21,max(length(fwidth(u)),length(fwidth(v))));
            joint=local*clamp(2.3*(ledge.r-.475)+1.26*(ledge.a-.78),-.95,.76);
            cut=local*(1.-smoothstep(.59,.79,ledge.a));
            lip=local*smoothstep(.81,.95,ledge.a);
          }
          vec3 normal=normalize(plane+1.7*(facet-plane*dot(plane,facet)));
          float skySlope=dot(normal-plane,normalize(vec3(-sun.x,.89,-sun.z)));
          float sunSlope=dot(normal-plane,sun);
          float directional=clamp(skySlope*1.06+sunSlope*site.b*2.13,-1.32,1.14);
          float detail=clamp(1.64*(grain-.98)+1.09*(recess-.87),-1.,.78);
          float reflectance=exp2(clamp(detail+directional+joint*1.35-1.52*cut+.52*lip,-3.04,1.72));
          float luma=landscapeLuma(hill);
          // Retain detail in the shade. Compress the added beam on snow.
          // The sky reaches outward-facing ledges even in the shadow of
          // a whole mountain. A deep joint sees a narrow strip of sky.
          vec3 ambient=landscapeSky*vec3(.070,.077,.086)*(.24+.76*sky);
          #ifdef LANDSCAPE_SANDSTONE
            ambient*=vec3(.61,.22,.09);
          #endif
          vec3 stone=(hill+ambient*(1.-cut))*reflectance;
          stone*=mix(vec3(.76,.83,1.),vec3(1.12,1.03,.86),smoothstep(-.45,.59,directional));
          stone/=1.+max(.0,reflectance-1.)*smoothstep(.18,.57,luma);
          #ifdef EXPOSED_HEADWALL
            stone=mix(stone,landscapeLuma(stone)*vec3(.98,.985,1.04),.27);
          #endif
          hill=mix(hill,stone,cliffWeight);
        }
        ground=mix(ground,hill,rangeWeight*(.63+.32*wall));
      }
      // Resolve the gaps below the three-dimensional trees from two
      // scales of the crown scan. The ground mask is the local survey.
      // Warp with broad, fixed patches to break the repetition on slopes.
      float shrubs=smoothstep(.14,.68,treeField.g)*smoothstep(1.6,6.,heightMetres);
      // The canopy survey misses low shrubs. Local vegetation can
      // identify those without promoting them to tall trees.
      float scrub=max(shrubs,smoothstep(.16,.73,woody));
      #if defined(EXPOSED_HEADWALL) && !defined(ALPINE_BEDS)
        // Lofoten's green walls are chiefly turf on sunlit granite.
        // Reserve woody relief for low slopes with measured crowns.
        scrub=shrubs*smoothstep(.71,.96,n.y)*.32;
      #endif
      float localWeight;
      vec4 localTrees=localStandField(p.xz,localWeight);
      scrub*=1.-localWeight*localTrees.a;
      #ifdef BERTE_HEATH
        scrub*=smoothstep(78.,150.,length(p.xz-vec2(-28.,1752.)));
      #endif
      // Short scrub stays on the floor. Above it, resolve the
      // shoulders of taller trees farther up the opposite slope.
      float upperStand=smoothstep(2.,12.,heightMetres)*smoothstep(.07,.60,treeField.g);
      float bedWeight=coverage*protection*scrub*smoothstep(.46,.79,n.y)*
                      (1.-shore)*(1.-smoothstep(420.+1200.*upperStand,1310.+2700.*upperStand,d));
      if(distantCrownRect.z>0.&&bedWeight>.003){
        float plot=colony(p.xz/22.);
        float dampPatch=colony(p.xz/61.+.74);
        vec2 patchUV=(p.xz+vec2(plot,dampPatch)*9.)/92.;
        mat2 tilt=mat2(.8,-.6,.6,.8);
        // Offset the upper layer along the viewing ray. Limit
        // parallax at grazing angles and keep the lower layer fixed.
        float rise=clamp(heightMetres,0.,26.)*upperStand*smoothstep(56.,250.,d);
        vec2 leaderUV=patchUV-ray.xz*(.0049*rise/max(.60,-ray.y));
        vec3 tall=canopyTexture(leaderUV);
        vec3 bush=canopyTexture(tilt*patchUV*1.79+.38);
        vec2 incline=(tall.xy-.5)*2.35+(bush.xy-.5)*tilt*1.54;
        vec3 normalLeaf=normalize(n+vec3(incline.x,.14,incline.y));
        float elevation=.65*tall.z+.35*bush.z;
        float skyGap=smoothstep(.32,.70,elevation);
        float shadowHeight=canopyTexture(leaderUV+.023*sun.xz).z;
        float litEdge=smoothstep(-.04,.27,elevation-shadowHeight+.19*sun.y);
        float sunlight=max(dot(normalLeaf,sun),0.)*exposed*litEdge;
        float colonyAge=smoothstep(.25,.82,plot*.71+.29*dampPatch);
        vec3 mulch=mix(vec3(.038,.084,.043),vec3(.208,.186,.084),colonyAge);
        #ifdef BERTE_HEATH
          // Cream lichen and tea shrubs beneath the black spruce.
          float heath=smoothstep(.28,.64,dampPatch+.36*(bush.z-.52));
          mulch=mix(vec3(.030,.048,.022),vec3(.20,.22,.16),heath*.75);
        #endif
        // Deep cool foliage between crowns, lighter gaps towards
        // exposed shoots. Preserve the local shadows of individual trees.
        vec3 foliage=mix(vec3(.018,.041,.024),vec3(.169,.189,.053),colonyAge);
        #ifdef AUTUMN_CANOPY
          foliage=mix(vec3(.085,.025,.009),vec3(.242,.106,.022),colonyAge);
        #endif
        #ifdef BERTE_HEATH
          // Black spruce is among the darkest of canopies.
          foliage=mix(vec3(.012,.027,.018),vec3(.046,.066,.030),colonyAge);
        #endif
        mulch=mix(mulch,foliage,upperStand*.86);
        vec3 lightLeaf=landscapeSky*(.44+1.27*skyGap)+landscapeBeam*sunlight;
        // The fine grain follows the same material scan as clearings.
        // Fade the small relief before it can flash across a pixel.
        float groundGrain=1.;
        if(groundScanRect.z>0.){
          vec3 tone,facet;
          aerieReadScan(tilt*p.xz/39.+.43,2.,tone,facet);
          float relief=dot(facet.xy,sun.xz);
          groundGrain+=clamp(1.65*(landscapeLuma(tone)-1.)+relief,-.65,.85)*
                       (1.-smoothstep(148.,429.,d));
        }
        vec3 lower=mix(mulch*lightLeaf,standGroundLight(mulch*lightLeaf,p),.72);
        float contour=clamp(.32+1.23*skyGap+.52*litEdge+.61*dot(normalLeaf-n,sun),.16,2.39);
        float opening=smoothstep(.29,.72,tall.z+.12*(bush.z-.5));
        float sunEdge=litEdge*exposed*max(0.,dot(normalLeaf,sun));
        vec3 gapShade=mix(vec3(.32,.46,.56),vec3(1.31,1.18,.87),opening);
        vec3 foliageLight=gapShade*(1.+sunEdge*.87);
        vec3 boughs=(ground*.37+lower*.77*groundGrain)*contour;
        ground=mix(ground,boughs*mix(vec3(1.),foliageLight,upperStand),bedWeight*.96);
      }
      // Low-angle shelves and scree fans need a plan projection. Projecting
      // the wall texture onto a gentle slope stretches joints into bands.
      // Keep it below closed crowns, off beaches and out of snow and water.
      float openShelf=coverage*protection*smoothstep(.54,.87,n.y)*
          (1.-smoothstep(.03,.63,max(closure,woody)))*(1.-shore)*
          (1.-smoothstep(2600.,5400.,d));
      #ifdef LANDSCAPE_SANDSTONE
        openShelf*=.62;
      #endif
      if(openShelf>.006&&landscapeMineral.z>0.){
        mat2 strike=mat2(.887,.461,-.461,.887);
        vec2 bed=strike*p.xz;
        vec2 bend=vec2(sin(.049*bed.y+.036*p.y),sin(.041*bed.x-.083*p.y));
        vec2 ledges=(bed+.94*bend+.17*p.y)/vec2(46.,29.);
        vec2 runs=(bed+4.1*bend.yx+.42*p.y)/vec2(193.,136.);
        vec4 block=aerieMineralSample(ledges);
        vec4 stratum=aerieMineralSample(runs);
        vec2 across=(block.gb*2.-1.)*(1.-2.*mod(floor(ledges),2.));
        vec2 broad=(stratum.gb*2.-1.)*(1.-2.*mod(floor(runs),2.));
        vec2 tilt=transpose(strike)*(1.7*across+1.12*broad);
        vec3 raised=normalize(n+vec3(tilt.x,0.,tilt.y));
        float sunWall=max(0.,dot(raised,sun))-max(0.,dot(n,sun));
        float seam=1.-smoothstep(.53,.81,min(block.a,stratum.a));
        float albedo=clamp((block.r-.475)*2.5+(stratum.r-.475)*1.65,-.92,.81);
        float light=clamp(sunWall*2.6*exposed+albedo-1.62*seam,-2.6,1.22);
        vec3 mineral=ground*exp2(light);
        mineral*=mix(vec3(.62,.76,.96),vec3(1.18,1.06,.89),smoothstep(-.57,.61,light));
        ground=mix(ground,mineral,openShelf*.90);
      }
      // At low altitude, give shaded ground a diffuse floor derived
      // from the survey. Long joints follow the face instead of the view.
      float nearBed=coverage*protection*(1.-smoothstep(180.,1450.,d))*(1.-shore);
      if(groundScanRect.z>0.&&nearBed>.001){
        vec2 plane=mat2(.8,.6,-.6,.8)*p.xz;
        vec2 drift=vec2(sin(.061*plane.y+.034*p.y),sin(.079*plane.x));
        vec2 course=plane+vec2(.17,-.46)*p.y+1.8*drift;
        vec3 slab,groove,scree,chips;
        aerieReadScan(course/vec2(39.,16.),0.,slab,groove);
        aerieReadScan((plane.yx+.21*p.y+.37*drift)/7.6,1.,scree,chips);
        vec2 tilt=mat2(.8,-.6,.6,.8)*(groove.xy+.58*chips.yx);
        vec3 facet=normalize(n+vec3(tilt.x,0.,tilt.y));
        vec3 shade=landscapeSky*(.52+.34*exposed+.19*facet.y)
                  +landscapeBeam*max(0.,dot(facet,sun))*exposed;
        vec3 pigment=mix((raw+.04)/(photoY+.04),nativeHue,.42);
        #ifdef LANDSCAPE_SANDSTONE
          pigment=mix(pigment,vec3(1.52,.82,.49),.65);
        #endif
        vec3 grainColor=mix(slab,scree,.36)*(.38+.62*groove.z*chips.z);
        float floorY=.048+.12*photoY+.028*cliff;
        vec3 diffuse=clamp(pigment,.28,1.92)*floorY*grainColor*shade;
        float weight=nearBed*(.36+.37*cliff)*(1.-.64*max(closure,woody));
        ground=mix(ground/(1.+weight*max(0.,landscapeLuma(ground)-.20)*4.),diffuse,weight);
      }
      #ifdef EXPOSED_HEADWALL
        // Separate the photographed vertical ribs from the grass and snow
        // above them. Use a more oblique strike than the main erosion field.
        float faceWeight=coverage*protection*(1.-shore)*smoothstep(.068,.31,1.-n.y)*
          (1.-.75*woody)*(1.-smoothstep(1150.,3400.,d));
        if(faceWeight>.01&&groundScanRect.z>0.){
          vec2 a=vec2(p.z,-p.y+.11*p.x),b=vec2(-p.x,-p.y-.08*p.z);
          float side=smoothstep(.29,.72,abs(n.x)/(abs(n.x)+abs(n.z)+.001));
          vec3 slab,relief,teeth,groove;
          aerieReadScan(a/vec2(87.,136.),0.,slab,relief);
          aerieReadScan(b/vec2(93.,147.),0.,teeth,groove);
          float grain=clamp(landscapeLuma(mix(teeth,slab,side)),.33,1.72);
          vec3 tangent=mix(vec3(-groove.x,-groove.y,-.08*groove.y),vec3(.11*relief.y,-relief.y,relief.x),side);
          vec3 cleft=normalize(n+1.64*(tangent-n*dot(n,tangent)));
          float face=clamp(dot(sun,cleft-n)*exposed*2.6+(cleft.y-n.y)*1.39,-1.5,.94);
          float slot=1.-smoothstep(.48,.93,mix(groove.z,relief.z,side));
          float fold=clamp(.86*face-1.48*slot+2.07*(grain-.93),-2.4,1.09);
          vec3 plate=ground*exp2(fold)*mix(vec3(.57,.68,.85),vec3(.95,.95,.94),smoothstep(-1.2,.91,fold));
          // Pale sky on the granite, with warm light on the outer ribs.
          float facing=smoothstep(-.28,.51,dot(cleft,sun))*exposed;
          vec3 stoneLight=mix(vec3(.61,.73,.87),vec3(1.05,.96,.83),facing);
          plate=mix(plate,landscapeLuma(plate)*stoneLight,.61);
          plate*=mix(.67,1.22,facing);
          plate/=1.+max(.0,landscapeLuma(plate)-.42);
          ground=mix(ground,plate,faceWeight*.92);
        }
      #endif
      #ifdef CALDERA_WALL
        // Eroded ash on the rim and darker spurs above the water.
        // Keep the colour photograph in the forest and beneath the snow.
        float rimWeight=coverage*protection*(1.-shore)*(1.-.91*closure)
          *smoothstep(18.,121.,d)*(1.-smoothstep(2800.,7200.,d));
        if(rimWeight>.004&&groundScanRect.z>0.){
          vec3 face=normalize(n);
          float axis=smoothstep(.17,.82,abs(n.x)/(.001+abs(n.x)+abs(n.z)));
          float wall=smoothstep(.025,.32,1.-face.y);
          // Broad folds deflect the vertical gullies at the foot of the wall.
          float dip=.086*p.z-.139*p.x;
          vec2 slip=vec2(.14*p.y,-p.y+dip);
          slip+=vec2(6.,13.)*sin(.014*p.x+.009*p.z+.004*p.y);
          vec3 sw,a,se,b,gravel,rockN;
          aerieReadScan((slip+vec2(p.z,0.))/vec2(238.,481.),0.,sw,a);
          aerieReadScan((slip-vec2(p.x,0.))/vec2(225.,503.),0.,se,b);
          aerieReadScan(mat2(.6,.8,-.8,.6)*p.xz/vec2(171.,211.),1.,gravel,rockN);
          vec3 flute=mix(vec3(-b.x,-b.y,0.),vec3(0.,-a.y,a.x),axis);
          vec3 tilt=mix(vec3(rockN.x,0.,rockN.y),flute,wall);
          vec3 facet=normalize(face+2.47*(tilt-face*dot(tilt,face)));
          float light=dot(facet,sun);
          float relief=clamp(landscapeLuma(mix(gravel,mix(se,sw,axis),wall)),.29,1.68);
          float visibility=mix(rockN.z,mix(b.z,a.z,axis),wall);
          float pocket=1.-smoothstep(.38,.92,visibility);
          float incidence=smoothstep(-.12,.54,light)*exposed;
          float basalt=smoothstep(.035,.54,1.-face.y+.12*(relief-1.));
          vec3 ash=mix(vec3(.39,.26,.153),vec3(.126,.128,.136),basalt);
          vec3 vault=landscapeSky*vec3(.39,.51,.67)*(.44+.58*max(0.,facet.y));
          vec3 beam=vec3(1.68,.94,.49)*incidence*(.52+.56*light);
          vec3 bed=mix(ground,ash*(vault+beam),.42+.36*wall);
          float rake=dot(facet-face,vec3(-sun.x,.68,-sun.z));
          bed*=exp2(clamp(2.86*(relief-.89)+2.10*rake-1.96*pocket,-2.58,1.66));
          ground=mix(ground,bed,rimWeight*(.97-.84*woody));
        }
      #endif
      // Resolve groups of trees as individual photographed crowns
      // disappear. The survey marks taller stands. The local forest
      // mask also covers the lower woods between survey strips.
      float woods=max(closure,woody*.91)*(1.-localWeight*localTrees.a);
      #if defined(EXPOSED_HEADWALL) && !defined(ALPINE_BEDS)
        woods=closure;
      #endif
      #if defined(LANDSCAPE_SANDSTONE) || defined(BERTE_HEATH)
        woods=0.;
      #endif
      float trees=woods*smoothstep(.49,.82,n.y);
      float openLand=coverage*protection*(1.-shore)*smoothstep(90.,380.,d)*
                     (1.-smoothstep(4600.,10500.,d));
      if(distantCrownRect.z>0.&&openLand*trees>.003){
        vec3 underwood=standSurface(ground,p,n,sun,exposed);
        ground=mix(ground,underwood,openLand*trees*.95);
      }
      // forest understory: start
      // Between the crowns a stand shows young trees, shrubs and their shade,
      // never open turf or haze. Break it up at a few metres while single
      // crowns can still be told apart. Farther off the canopy surface takes over.
      float brushCover=trees*coverage*protection*(1.-shore)*smoothstep(30.,80.,d)*(1.-smoothstep(900.,1600.,d));
      float brushGrain=length(fwidth(p.xz));
      if(brushCover>.004){
        vec2 brushAt=p.xz+2.2*sin(p.zx/vec2(5.3,6.7)+1.7*sin(p.xz/11.3));
        vec2 brushSun=sun.xz/max(.15,length(sun.xz));
        float brushWide=1.-smoothstep(1.8,4.5,brushGrain),brushFine=1.-smoothstep(.5,1.6,brushGrain);
        float brushBig=mix(.5,colony(brushAt/3.7),brushWide);
        float brushHeap=brushBig+(colony(brushAt/1.3+31.)-.5)*.75*brushFine;
        float brushLit=clamp(.5+1.6*(brushBig-mix(.5,colony((brushAt+1.2*brushSun)/3.7),brushWide)),0.,1.);
        float brushMass=smoothstep(.20,.75,brushHeap);
        float brushAge=colony(p.xz/57.);
        vec3 brushLeaf=mix(vec3(.024,.038,.022),vec3(.052,.066,.026),brushAge);
        #ifdef AUTUMN_CANOPY
        brushLeaf=mix(brushLeaf,mix(vec3(.078,.032,.013),vec3(.118,.078,.020),brushAge),.7);
        #endif
        vec3 brushLight=landscapeSky*(.30+.24*brushMass)+landscapeBeam*max(0.,dot(n,sun))*exposed*(.20+.60*brushLit*brushMass);
        ground=mix(ground,mix(vec3(.022,.022,.016),brushLeaf*(.75+.5*brushHeap),.30+.70*brushMass)*brushLight,brushCover*.90);
      }
      // forest understory: end
      // Below the survey's resolution, add the plants and stones it cannot hold.
      ground=aerieCoveredGround(ground,p,n,sun,smoothstep(.1,.9,p.y-landscapeLevel)*smoothstep(.25,.85,protection),
        closure,1.-smoothstep(.5,2.2,p.y-landscapeLevel),exposed*(1.-.75*closure));
      return jointLight(ground,p,n,sun,exposed,trees,coverage*protection,d);
    }
  `;

  // These markers are carried through the world builders' derived materials.
  // Their renderers use either display-referred inputs or linear radiance.
  // How each place breaks. Kind: 1 massive granite, 2 flat sandstone, 3 blocky lava,
  // 4 gneiss slabs, 5 folded limestone, 6 sheeted granite, 7 upright schist, 8 flows and scree.
  // Then, in metres, major bed and joint spacing and minor bed and joint spacing; how
  // far a bed and a block stand proud, as shares of their size; facet lean, open joints,
  // water streaks, block-to-block tone; the slope of the beds; and the rock's own cast.
  const crags={
    yosemite:[1, 90,64,31,13, .012,.045,.10,.55,.20,.55, .02,.01, 1,1,1],
    canyon:[2, 27,36,4.6,13, .20,.09,.10,.65,.92,.75, 0,0, 1,1,1],
    moosehead:[3, 58,21,23,7, .05,.24,.75,.85,.65,.55, .14,-.10, 1,1,1],
    lofoten:[4, 40,64,9,31, .055,.006,.18,.65,.60,.60, .89,.50, 1,1,1],
    swiss:[5, 33,46,6,13, .18,.07,.20,.65,.70,.55, .03,-.02, 1.13,1.12,1.08],
    acadia:[6, 23,40,6.4,15, .11,.055,.13,.60,.25,.17, .10,.05, 1.32,1.05,.94],
    dixville:[7, 17,48,3,22, .34,.06,.40,.85,.40,.50, 5.5,2.4, 1.10,1.07,1.03],
    crater:[8, 31,40,15,3.8, .16,.08,.25,.80,.35,.70, .04,.02, 1,1,1],
    winnipesaukee:[6, 22,40,6,14, .10,.065,.14,.60,.45,.25, .06,.04, 1,1,.98],
    labrador:[4, 18,30,3.6,9, .10,.08,.25,.70,.45,.80, .35,.62, 1,1,1],
    alaska:[4, 46,58,9,17, .09,.07,.25,.80,.50,.80, .55,-.30, 1,1,1],
    yellowstone:[3, 34,21,8,5, .09,.18,.45,.90,.40,.80, .06,.04, 1.08,1,.90],
    surry:[7, 10,20,2,8, .22,.10,.30,.80,.35,.80, 3.1,1.2, 1,1,1]
  };
  // Walls lit by the open sky: the stone's albedo and what else each range shows.
  const skyStone={
    swiss:{SKYSTONE:'vec3(.25,.245,.22)',SKYGAIN:'1.3'},
    lofoten:{SKYSTONE:'vec3(.105,.110,.115)',SKYGAIN:'.62',SKYKEEP:'1.',FORM:'.45',STREAK:'vec3(.55,.60,.70)',SCREE:'vec3(.27,.26,.235)'},
    yosemite:{SKYSTONE:'vec3(.31,.30,.275)',SKYGAIN:'.40',SKYKEEP:'.75',FORM:'.55',STREAK:'vec3(.40,.40,.43)'}
  };
  function cragSource(region){
    const row=crags[region]||crags.winnipesaukee;
    if(row.length!==16)throw Error('Incomplete rock description for '+region);
    const [kind,bigBed,bigSpan,bed,span,ledge,block,lean,crack,stain,tone,dipX,dipZ,r,g,b]=row;
    const f=x=>x.toFixed(3),vec=(...v)=>'vec'+v.length+'('+v.map(f)+')';
    return '#define AERIE_ROCK '+kind+'\n#define AERIE_SIZE '+vec(bigBed,bigSpan,bed,span)+
      '\n#define AERIE_CRAG '+vec(ledge,block,crack)+'\n#define AERIE_LOOK '+vec(lean,tone)+
      '\n#define AERIE_CRAG_STAIN '+f(stain)+'\n#define AERIE_CRAG_DIP '+vec(dipX,dipZ)+
      '\n#define AERIE_TINT '+vec(r,g,b)+'\n'+(region==='acadia'?'#define LANDSCAPE_TIDAL\n':'')+
      Object.entries(skyStone[region]||{}).map(([k,v])=>'#define AERIE_'+k+' '+v+'\n').join('');
  }

  // Places whose ground went soft between the near scans and the survey pixels
  // take the mid-sized photographed ground. The others keep their picture.
  const midGround=['alaska','canyon'];
  const calls = {
    atlas: `c=landscapeGround(c,wp,normal,sun,max(veg,dense),(1.-.73*snow)
#ifdef BALSAMS_PARK
      *(1.-.9*balsamsKeep)
#endif
#ifdef NOTCH_ROCK
      *(1.-.82*notchKeep)
#endif
      );`,
    uplands: 'earth=aerieCrag(landscapeGround(earth,wp,n,sun,smoothstep(.014,.09,ortho.g-.93*ortho.r),1.),wp,n,sun,0.,1.);',
    // The dry ground is painted over this call and takes the cover after it,
    // once. Both places use the same height and distance, so no edge shows.
    alaska: '\naerieCoverShare=1.-smoothstep(.4,.8,p.y)*(1.-smoothstep(540.,580.,p.y))*(1.-smoothstep(4000.,4400.,distance(cameraPosition,p)));\n'+
      'base=pow(max(aerieCrag(landscapeGround(pow(max(base,vec3(0.)),vec3(2.2)),p,nn,sun,forest,1.-.87*sheet),p,nn,sun,forest,1.-.87*sheet),vec3(0.)),vec3(1./2.2));aerieCoverShare=1.;',
    swiss: 'aerieSunLit=smoothstep(.03,.22,irradiance);rgb=pow(max(aerieCrag(landscapeGround(pow(max(rgb,vec3(0.)),vec3(2.2)),wp,n,sun,vegetation,(1.-.76*snow)*(1.-.78*wallCoverage)),wp,n,sun,vegetation,1.-.76*snow),vec3(0.)),vec3(1./2.2));',
    // The sandstone shader draws its own beds and light. Steep faces add joints and ledge shadow.
    canyon: 'color=pow(max(aerieCrag(aerieMidGround(pow(max(color,vec3(0.)),vec3(2.2)),wp,normal,sun,1.-wet,0.,1.),wp,normal,sun,0.,1.-wet),vec3(0.)),vec3(1./2.2));',
    yellowstone: 'rgb=aerieCrag(landscapeGround(rgb,wp,normal,sun,plant,1.-.63*chalk),wp,normal,sun,plant,1.-.63*chalk);'
  };
  const lightSlot = {alaska:'lightMap',swiss:'karstLight',canyon:'terrainField',yellowstone:null};

  function lightCrown(mat,params,root,card,linear,autumn) {
    if(!mat?.isShaderMaterial||mat.userData.landscapeLit)return false;
    const projection=mat.vertexShader.lastIndexOf('gl_Position');
    const output=mat.fragmentShader.lastIndexOf('gl_FragColor=');
    if(projection<0||output<0)return false;
    const end=mat.fragmentShader.indexOf(';',output)+1;
    const reach=mat.userData.pairedCrownReach;
    // Yosemite's built conifers shade their own boughs, so they take the photographed
    // tone without this second darkening of the crown's interior.
    const leafyBranches=root==='anchor'&&!mat.defines?.SIERRA_CONIFER&&mat.fragmentShader.includes('regionalCanopySun(wp+n');
    const matchStand=!!reach;
    if(matchStand)mat.userData.groveLight=true;
    const vary=(card?'varying vec4 standRay;\n':'')+(matchStand?window.aerieWoodland.groveGLSL+'varying vec3 groveField;\n':'')+(reach?'varying float woodlandReplacement;\n':'')+'varying vec4 crownObservation,crownFrame;varying vec3 crownPhase;\n';
    const vertex=`
      {vec3 treeBase=${root};vec3 view=cameraPosition-treeBase;
      ${reach?`woodlandReplacement=pairedCrown*woodlandWeight(treeBase,${reach.toFixed(1)},${mat.userData.surveyedFallback?'0.':'1.'});
      if(woodlandReplacement>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}`:''}
      vec2 geo=landscapeUV(treeBase.xz);
      vec4 survey=landscapeSurvey(geo);
      ${params.landscapeStation.value.z>0?'vec2 station=approachUV(treeBase.xz);survey.rgb=mix(survey.rgb,approachPhoto(station).rgb,approachWeight(station));':''}
      survey.rgb=photographedCrown(treeBase.xz,survey.rgb);
      float beam=clamp((survey.a-.40)/.59,0.,1.);
      ${matchStand?'groveField=groveRadiance(survey.rgb,landscapeSky,landscapeBeam,beam,standGrowth(treeBase));':''}
      vec3 daylight=landscapeSky*(.58+.63*beam)+landscapeBeam*max(0.,(.98*beam-.21)*1.58);
      crownObservation=vec4(pow(max(survey.rgb,vec3(.001)),vec3(2.2))*daylight,
        smoothstep(.0,.012,min(min(geo.x,geo.y),min(1.-geo.x,1.-geo.y))));
      vec2 right=normalize(vec2(view.z+.001,-view.x));
      crownPhase=vec3(fract(treeBase.xz*vec2(.0171,.0239)),standGrowth(treeBase));
      ${card?`vec3 sight=normalize(view+vec3(.0,.0001,.0));
      vec3 leader=cross(sight,vec3(right.x,0.,right.y));
      standRay=vec4(dot(leader,landscapeSun),dot(sight,landscapeSun),
        (.21+.79*beam)*clamp(landscapeBeam.g,0.,1.38),clamp(landscapeSky.g,0.,1.));`:''}
      crownFrame=vec4(${card?'uv*2.-1.':'vec2(0.)'},length(view),dot(right,landscapeSun.xz));}
    `;
    mat.vertexShader=window.aerieWoodland.standGLSL+uniforms+'uniform vec3 landscapeSun;\n'+(reach?window.aerieWoodland.rangeGLSL+'attribute float pairedCrown;\n':'')+vary+
      mat.vertexShader.slice(0,projection)+vertex+mat.vertexShader.slice(projection);
    const fragment=`
      {${reach?`if(woodlandReplacement>0.){
        // Contract the old silhouette as the replacement tree takes over.
        // This mask follows the crown during a pan or a bank.
        float crownInterior=1.-max(abs(crownFrame.x),abs(crownFrame.y));
        if(crownInterior<woodlandReplacement)discard;
      }`:''}
      vec3 native=${linear?'gl_FragColor.rgb':'pow(max(gl_FragColor.rgb,vec3(0.)),vec3(2.2))'};
      vec3 obs=crownObservation.rgb;
      float y=dot(native,vec3(.24,.61,.15)),oy=dot(obs,vec3(.24,.61,.15));
      vec3 hue=clamp((obs+.010)/(oy+.010),vec3(.48),vec3(1.55));
      float canopy=smoothstep(.001,.036,obs.g-.70*obs.b)*(1.-smoothstep(.26,.59,oy));
      float dist=smoothstep(65.,1200.,crownFrame.z),weight=crownObservation.a*canopy;
      vec3 foliage=mix(native,y*hue,${autumn?'.10':'.37'}*weight);
      float fieldY=mix(y,clamp(oy,.012,.29)*(.52+.61*clamp(y/(oy+.018),.3,1.7)),(.13+.38*dist)*weight);
      foliage*=fieldY/max(.003,y);
      ${leafyBranches?`float shell=clamp(.40*lighting.x+.60*lighting.y,0.,1.);
      float sunward=max(0.,dot(n,landscapeSun))*lit;
      float through=pow(max(0.,dot(normalize(wp-cameraPosition),landscapeSun)),4.)*lit;
      float opening=clamp(.62*shell+.48*sunward+.17*through,0.,1.);
      vec3 leaf=mix(vec3(dot(foliage,vec3(.24,.61,.15))),foliage,${autumn?'.92':'.76'});
      leaf*=mix(vec3(.49,.56,.65),vec3(1.07,1.01,.94),opening);
      foliage=mix(foliage,leaf,clamp(barkUV.w,0.,1.));`:''}
      ${card?`float rim=sqrt(max(.0,1.-dot(crownFrame.xy*vec2(.96,.80),crownFrame.xy*vec2(.96,.80))));
      float shape=.76+.22*rim+.17*crownFrame.x*crownFrame.w+.13*crownFrame.y;
      vec2 sourceUV=.01+.98*(1.-abs(2.*fract(.5*(crownPhase.xy*1.17+crownFrame.xy*.19))-1.));
      vec3 clusters=texture2D(landscapeSheet,landscapeScale*vec2((1.+sourceUV.x)*.25,1.+sourceUV.y*.25)).rgb*2.-1.;
      foliage*=mix(1.,shape,.80-.28*dist)*(1.+clamp(.79*clusters.r+.41*clusters.b,-.51,.72)*(1.-.48*dist));`:''}
      foliage*=mix(vec3(1.),canopyPigment(crownPhase.z),.74);
      ${matchStand?`float shoulder=clamp(.54+.32*crownFrame.y+.21*crownFrame.x*crownFrame.w,0.,1.);
      foliage=groveLight(foliage,groveField,crownFrame.z,shoulder,${autumn?'1.':'0.'});`:''}
      ${card?`
      // Resolve the crown as a sunlit shoulder over a sheltered interior.
      // In a bank the sun stays in the tree's own view plane. Blend away
      // the smaller branch volumes as each tree shrinks into the hillside.
      vec2 q=crownFrame.xy;
      float scale=smoothstep(65.,290.,crownFrame.z);
      vec2 lobes=sin(q*vec2(9.,14.)+crownPhase.xy*13.+sin(q.yx*8.+crownPhase.z*9.));
      vec2 branch=q+(.16*lobes+.17*clusters.xy)*(1.-scale);
      float depth=sqrt(max(.02,1.-dot(branch,branch)));
      vec3 normalLeaf=normalize(vec3(branch.x,branch.y+.22,depth*.70));
      float incidence=dot(normalLeaf,vec3(crownFrame.w,standRay.xy));
      float tip=smoothstep(-.47,.82,branch.y+.25*branch.x*crownFrame.w);
      float shoulderLight=smoothstep(-.11,.78,incidence)*(.28+.72*tip);
      float edgeGlow=smoothstep(.31,.83,-standRay.y)*smoothstep(.48,.90,length(branch));
      float open=standRay.z*(shoulderLight+.57*tip*edgeGlow);
      float skyGap=(.12+.88*tip)*(.82+.32*crownPhase.z);
      vec3 leafLight=vec3(.027,.047,.036)*skyGap*standRay.w;
      leafLight+=vec3(.15,.196,.086)*open;
      ${autumn?'leafLight*=vec3(2.2,.61,.36);':''}
      // Do not introduce a point of light over a shaded hillside.
      // The measured crown radiance limits its intercepted light.
      float valueLeaf=dot(foliage,vec3(.24,.61,.15));
      leafLight*=valueLeaf/(valueLeaf+.043);
      vec3 contour=foliage*(.37+.62*tip+.39*open)+leafLight;
      float body=smoothstep(.005,.046,y);
      float peak=dot(contour,vec3(.24,.61,.15));
      contour/=1.+2.9*max(.0,peak-.092);
      foliage=mix(foliage,contour,(.41+.55*body)*(1.-smoothstep(390.,910.,crownFrame.z)));
      `:''}
      ${matchStand?`foliage=filteredStandLight(foliage,groveField,crownFrame.z,crownPhase.z,${autumn?'1.':'0.'});`:''}
      gl_FragColor.rgb=${linear?'foliage':'pow(max(foliage,vec3(0.)),vec3(1./2.2))'};}
    `;
    mat.fragmentShader=window.aerieWoodland.standGLSL+vary+'uniform vec3 landscapeSun;uniform vec2 landscapeScale;uniform sampler2D landscapeSheet;\n'+mat.fragmentShader.slice(0,end)+fragment+mat.fragmentShader.slice(end);
    Object.assign(mat.uniforms,params);mat.userData.landscapeLit=true;mat.needsUpdate=true;
    return true;
  }

  window.installFlightLandscape=async function(T,renderer,scene,world) {
    const region=world.region,box=bounds[region];
    if(!box)return null;
    const mats=new Map();
    scene.traverse(o=>{
      for(const mat of Array.isArray(o.material)?o.material:[o.material]){
        if(!mat?.isShaderMaterial||mats.has(mat))continue;
        const marker=mat.fragmentShader.match(/\/\* landscape (atlas|uplands|alaska|swiss|canyon|yellowstone) \*\//);
        if(marker)mats.set(mat,marker);
      }
    });
    if(!mats.size)throw Error('The region has no registered photographic terrain material: '+region);
    const touch=matchMedia('(pointer: coarse)').matches||renderer.capabilities.maxTextureSize<4096;
    const file='landscape/'+(touch?'touch/':'')+region+'.webp';
    const assetVersion=document.querySelector('meta[name="application-version"]')?.content||'0';
    async function openImage(name){
      const image=new Image(),resolved=window.aerieAssetURL?.(name)||name;
      if(resolved.includes('://'))image.crossOrigin='anonymous';
      image.src=resolved===name?name+'?v='+encodeURIComponent(assetVersion):resolved;
      await image.decode();return image;
    }
    const [image,approach,forest,mineral,distanceData]=await Promise.all([openImage(file),approaches[region]?
      openImage(file.replace('.webp','-approach.webp')).catch(error=>{console.warn('Using regional imagery at this approach.',error);return null;}):null,
      openImage(file.replace('.webp','-forest.webp')).catch(error=>{console.warn('Using individual trees without the regional canopy height field.',error);return null;}),
      openImage('flight-objects/'+(touch?'touch/':'')+(region==='canyon'?'sandstone_cracks':'rock_boulder_cracked')+'.webp')
        .catch(error=>{console.warn('Using the previous exposed rock surface.',error);return null;}),
      window.aerieDistanceScenery.load(world,openImage).catch(error=>{console.warn('Regional horizon unavailable.',error);return null;})]);
    const field=fieldCameras[region];
    if(image.height!==image.width*(field?1.625:1.25))throw Error('Invalid landscape photograph for '+region);
    const slot=Object.hasOwn(lightSlot,region)?lightSlot[region]:'terrainLight';
    const original=slot&&Array.from(mats.keys()).find(m=>m.uniforms[slot]?.value?.image)?.uniforms[slot].value;
    const ground=scene.userData.flightGround;
    const pack=window.makeLandscapeSheet(T,renderer,image,original,approach,forest,mineral,ground,distanceData);
    const station=ground?.station;
    if(ground){ground.light=null;ground.materials=null;ground.photograph=null;ground.wall=null;}
    const night=region==='acadia',fjord=region==='lofoten';
    const v=(day,dusk,dark)=>new T.Vector3(...(night?dark:fjord?dusk:day));
    const rect=distanceData?.bounds||[0,0,1,1];
    const params={
      distantApproachRect:{value:pack.flightPhoto},distantApproachBounds:{value:new T.Vector4(rect[0],rect[1],1/(rect[2]-rect[0]),1/(rect[3]-rect[1]))},
      distantSkyGain:{value:({alaska:.66,canyon:.57,acadia:.28,swiss:.81,lofoten:.66})[region]??.80},
      distantStandExposure:{value:({alaska:.48,acadia:.42,dixville:.81})[region]??.81},
      distantCrownRect:{value:pack.crowns},distantMapRect:{value:pack.distance},distantCoreRect:{value:pack.slope},distantHalf:{value:distanceData?.half||0},
      groundWallRect:{value:pack.wall},departurePhotoRect:{value:pack.photo},departureWindow:{value:station?new T.Vector3(station[0],station[1],1/station[2]):new T.Vector3()},
      groundNearRect:{value:pack.near},groundFarRect:{value:pack.far},groundScanRect:{value:pack.scans},
      groundScanMetres:{value:new T.Vector3(...(ground?.spans||[1,1,1]))},
      groundNearWindow:{value:ground?new T.Vector4(ground.near[0],ground.near[1],1/(ground.near[2]-ground.near[0]),1/(ground.near[3]-ground.near[1])):new T.Vector4()},
      landscapeSheet:{value:pack.tex},landscapeScale:{value:pack.scale},landscapeForest:{value:pack.forestRect},landscapeMineral:{value:pack.mineralRect},
      landscapeBounds:{value:new T.Vector4(box[0],box[1],1/(box[2]-box[0]),1/(box[3]-box[1]))},
      landscapeSky:{value:v([.64,.75,.88],[.57,.56,.69],[.095,.118,.150])},
      landscapeBeam:{value:v([.85,.64,.42],[1.06,.62,.39],[.150,.170,.210])},
      landscapeAir:{value:scene.fog?.color?.clone()||new T.Color(.28,.37,.46)},
      landscapeLevel:{value:Number.isFinite(world.waterLevel)?world.waterLevel:-10000},
      aerieRockBias:window.aerieRockBias||={value:1},aerieCoverBias:window.aerieCoverBias||={value:1}
    };
    const site=approach&&pack.inset.z>0?approaches[region]:null;
    params.landscapeStation={value:site?new T.Vector3(site[0],site[1],.5/site[2]):new T.Vector3()};
    params.landscapeInset={value:pack.inset};
    params.landscapeSun={value:world.sunDirection||new T.Vector3(-.45,.55,-.70)};
    const groundSlot=window.aerieApproachSurface.controls(T,world);
    Object.assign(params,groundSlot);
    // Ground detail reads the scan atlas each terrain material already binds,
    // under whatever name that world gave it, so it costs no texture unit.
    const soilReader=mat=>{
      for(const name of ['sod','groundScan','scrubFloor','soil']){
        const tex=mat.uniforms[name]?.value;
        if(!tex?.isTexture||tex.userData.notGroundScans||!new RegExp('uniform\\s+sampler2D\\b[^;]*\\b'+name+'\\b').test(mat.fragmentShader))continue;
        world.aerieFieldScans=tex;
        const linear=tex.colorSpace===T.SRGBColorSpace;
        return 'vec4 aerieSoilTap(vec2 uv,vec2 dx,vec2 dy){vec4 t=textureGrad('+name+',uv,dx,dy);return '+
          (linear?'t':'vec4(pow(t.rgb,vec3(2.2)),t.a)')+';}\n';
      }
      // Distant uplands and the summit specimen tile carry other sheets.
      return 'vec4 aerieSoilTap(vec2 uv,vec2 dx,vec2 dy){return vec4(-1.);}\n';
    };
    for(const [mat,marker] of mats){
      let fragment=mat.fragmentShader;
      const packed=original&&mat.uniforms[slot]?.value?.image===original.image;
      if(packed)fragment=fragment.replaceAll('texture2D('+slot+',','previousSurveyLight(');
      Object.assign(mat.uniforms,params);
      const fieldShader=field?'#define LANDSCAPE_FIELD_PHOTO\n'+field+fieldSample:'';
      const cliffLight=region==='swiss'?'#define EXPOSED_HEADWALL\n#define ALPINE_BEDS\n':region==='lofoten'?'#define EXPOSED_HEADWALL\n':'';
      const floorLight=region==='labrador'?'#define BERTE_HEATH\n#define AERIE_COVER_HEATH\n'+(window.berteMatSource??''):region==='surry'?'#define AERIE_COVER_BUILT\n':region==='lofoten'?'#define AERIE_COVER_COAST\n#define LOFOTEN_GNEISS\n':'';
      const geology=cliffLight+floorLight+(region==='dixville'?'#define AUTUMN_CANOPY\n':'')+(region==='crater'?'#define CALDERA_WALL\n':'')+(region==='moosehead'?'#define LANDSCAPE_KINEO\n':'')+(region==='canyon'?'#define LANDSCAPE_SANDSTONE\n':'')+(midGround.includes(region)?'#define AERIE_MID\n':'')+(region==='canyon'?'#define AERIE_MID_BOLD\n':'')+(site?'#define LANDSCAPE_APPROACH\n':'')+cragSource(region);
      // A wall the region has already built from its own rock keeps it.
      const held=fragment.includes('float ottRock=')?'*(1.-.96*ottRock)':'';
      if(marker[1]==='atlas'){
        const haze='float dep=1.-exp(';
        const sunned=skyStone[region]?'aerieSunLit=sunlit*smoothstep(-.02,.25,dot(normal,sun))'+
          (region==='lofoten'?'*(1. /* direct terrain visibility */)':'')+';':'';
        if(fragment.includes(haze))fragment=fragment.replace(haze,sunned+'c=aerieCrag(c,wp,normal,sun,max(veg,dense),(1.-.73*snow)'+held+');\n        '+haze);
        else console.warn('Cliff detail has no place in an atlas material in '+region+'.');
      }
      const soilTap=soilReader(mat);
      mat.fragmentShader=uniforms+(['acadia','dixville'].includes(region)?'#define DISTANT_ENCLOSED_VALLEY\n':'')+window.aerieWoodland.standGLSL+geology+window.aerieDistanceScenery.slopeSource+(packed?pack.lightReader:'')+fieldShader+window.aerieApproachSurface.common+window.aerieSceneryRelief.fieldSource+window.aerieSceneryRelief.terrain(region)+window.aerieGroundLight+(region==='moosehead'?kineoField:'')+surface+fragment.replace(marker[0],calls[marker[1]]).replace(/void\s+main\s*\(/,entry=>soilTap+entry);
      mat.needsUpdate=true;
    }
    if(mats.size&&!world.aerieFieldScans)console.warn('No ground scans in '+region+'; its ground keeps stones and tufts only.');
    const optional=(label,job)=>job.catch(error=>{console.warn('Using the previous '+label+' in '+region+'.',error);return null;});
    const woodland=async()=>{
      const path='flight-objects/'+(touch?'touch/':'');
      const images=await Promise.all([openImage(path+'woodland-colour.webp'),openImage(path+'woodland-normals.webp')]);
      if(images.some(img=>img.width!==img.height||img.width!==(touch?1152:2304)))throw Error('Invalid woodland specimen atlas');
      return images.map(img=>{
        const tex=new T.Texture(img);tex.flipY=false;tex.premultiplyAlpha=true;
        tex.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());tex.needsUpdate=true;return tex;
      });
    };
    const [textures,outcrops,measured,botany,groundPhoto]=await Promise.all([optional('native forest',woodland()),
      optional('rock geometry',window.makeFlightOutcrops(T,scene,world,params,touch)),
      optional('departure crown survey',window.readFlightCrownSurvey(world,touch,station)),
      optional('approach canopy',openImage(touch?'approach-botany-touch.webp':'approach-botany.webp')),
      optional('approach substrate',openImage('approach-ground/'+window.aerieApproachSurface.preset(region)+(touch?'-touch':'')+'.webp'))]);
    if(groundPhoto){
      const tex=new T.Texture(groundPhoto);tex.flipY=false;tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());tex.needsUpdate=true;
      groundSlot.approachGround.value=tex;groundSlot.approachStrength.value=1;
    }
    const survey=window.makeForestSurvey(world,forest,box,approaches[region],measured);
    const stands=window.makeLandscapeCanopy(T,scene,world,params,uniforms,touch,textures,survey);
    const approachCanopy=botany?window.makeApproachCanopy(T,renderer,scene,world,params,survey,botany,touch,outcrops):null;
    world.approachCanopy=approachCanopy;
    const standLight=window.makeStandLightField(T,renderer,world,params,survey,stands,touch);
    const waterReceivers=window.aerieSceneryRelief.water(T,scene,world);
    const restoreStreetLight=window.aerieSceneryRelief.streetLight(scene,params);
    world.standLight=standLight;
    const raster=new T.Vector2();
    const outer=distanceData?window.aerieDistanceScenery.extend(T,scene,world,distanceData,params):null;
    const farStands=outer?window.aerieDistanceScenery.addStands(T,outer.group,world,box,survey,params,touch):null;
    if(outer&&world.receiveWeather)outer.group.traverse(world.receiveWeather);
    const result={materials:mats.size,crowns:0,texture:pack.tex,groundScans:pack.scans,
      distant:outer?{regionalMaterials:mats.size,outerTriangles:outer.facets,standTriangles:farStands?.triangles||0,approach:rect,halfWidth:distanceData.half}:null,
      outcrops,woodland:stands,measured,waterReceivers,
      update(player,camera,seconds,target){
        approachCanopy?.update(player,seconds,target);
        const height=renderer.getDrawingBufferSize(raster).y;
        const focal=.5*height/Math.tan(camera.fov*Math.PI/360);
        farStands?.update?.(camera);stands?.update(camera);standLight.update(player);outcrops?.update(camera.position,focal);
      },
      dispose(){restoreStreetLight();standLight.dispose();world.standLight=null;groundSlot.approachStrength.value=0;groundSlot.approachGround.value?.dispose();groundSlot.approachGround.value=null;approachCanopy?.dispose();world.approachCanopy=null;if(outer){scene.remove(outer.group);outer.group.traverse(o=>o.geometry?.dispose());outer.material?.dispose();farStands?.material?.dispose();farStands?.tips?.dispose();}outcrops?.dispose();stands?.dispose();textures?.forEach(tex=>tex.dispose());pack.tex.dispose();},
      crown(mat,root,card=false){
        const linear=mat.fragmentShader?.includes('#include <colorspace_fragment>');
        if(lightCrown(mat,params,root,card,linear,region==='dixville'))result.crowns++;
      }};
    scene.traverse(o=>{
      for(const mat of Array.isArray(o.material)?o.material:[o.material]){
        const root=mat?.userData.landscapeCrownRoot||mat?.userData.canopyRoot;
        if(mat?.isShaderMaterial&&root)result.crown(mat,root,['root','rootPosition','root.xyz'].includes(root));
      }
    });
    return result;
  };
})();
