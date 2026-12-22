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
        #endif
        vec3 toneA,tiltA,toneB,tiltB;
        aerieReadScan(vec2(faceXZ.x+.08*p.y,-lift.x)/metres,0.,toneA,tiltA);
        aerieReadScan(vec2(faceXZ.y-.12*p.y,-lift.y)/metres.yx+.28,0.,toneB,tiltB);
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
      #endif
      vec2 warp=vec2(11.*sin(.021*axis.y+.016*p.y),6.*sin(.029*axis.x+.017*axis.y));
      vec2 u=(vec2(axis.x,-p.y+dip)+warp)/scale;
      vec2 v=(vec2(axis.y,-p.y+dip)-warp.yx)/scale+.43;
      vec2 floorUV=(axis+warp*.45)/vec2(143.,161.);
      // The scan combines reflectance, surface normals and the
      // fraction of open sky. Use a horizontal scan on gentler slopes.
      vec3 west,nw,eastRock,ne,soil,ns;
      aerieReadScan(u,0.,west,nw);
      aerieReadScan(v,0.,eastRock,ne);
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
    float aerieSheer(vec3 n){return 1.-smoothstep(.42,.74,n.y);}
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
    // One set of unevenly spaced joints. x: lit or shaded flank, y: open crack, z: block tone.
    // a is the coordinate across the set, measured in mean spacings.
    vec3 aerieCragJoints(float a,float along,float height,float spacing,float px){
      float see=1.-smoothstep(.12,.45,px/spacing);
      if(see<=0.)return vec3(0.);
      float i=floor(a);
      float h0=aerieCragHash(vec3(i,spacing,1.)),h1=aerieCragHash(vec3(i+1.,spacing,1.));
      float c0=i+.8*(h0-.5),c1=i+1.+.8*(h1-.5);
      bool upper=abs(a-c1)<abs(a-c0);
      float d=upper?a-c1:a-c0,k=upper?h1:h0,id=upper?i+1.:i;
      // Each crack opens and closes up its length.
      float t=height/(spacing*2.6)+k*7.,row=floor(t),f=t-row;
      float there=smoothstep(.34,.66,mix(aerieCragHash(vec3(id*13.7,row,5.)),
                    aerieCragHash(vec3(id*13.7,row+1.,5.)),f*f*(3.-2.*f)));
      float deep=(.3+.7*fract(k*7.31))*there;
      float width=max(.02+.035*fract(k*3.7),px/spacing);
      float crack=(1.-smoothstep(0.,width,abs(d)))*deep*min(1.,.06/width)*1.4;
      float flank=-sign(d)*(1.-smoothstep(0.,.5,abs(d)))*deep*along;
      float block=i-1.+step(c0,a)+step(c1,a);
      float tone=aerieCragHash(vec3(block,spacing,7.))-.5;
      return vec3(flank,crack,tone)*see;
    }
    // A quarried wall is a stack of flat faces, each turned its own way. The
    // elevation survey rounds them off. Find the block of rock this point
    // belongs to, tilt its face, and return how near the block's edge is.
    vec4 aerieCragBlock(vec3 p){
      vec3 home=floor(p-.5),best=vec3(0.),q;
      float d1=9.,d2=9.;
      for(int k=0;k<8;k++){
        vec3 cell=home+vec3(k&1,(k>>1)&1,(k>>2)&1);
        q=cell+.5+.72*(vec3(aerieCragHash(cell),aerieCragHash(cell+17.3),aerieCragHash(cell+41.9))-.5)-p;
        // Joints are planar: measure along the axes more than round them.
        float d=max(max(abs(q.x),abs(q.y)),abs(q.z))*.75+.25*length(q);
        if(d<d1){d2=d1;d1=d;best=cell;}else if(d<d2)d2=d;
      }
      return vec4(vec3(aerieCragHash(best+5.1),aerieCragHash(best+11.7),aerieCragHash(best+29.3))-.5,d2-d1);
    }
    // Steep rock breaks along beds and joints. Water leaves dark tracks on it.
    // All of it is fixed in the world, in metres, and fades before it can shimmer.
    vec3 aerieCrag(vec3 ground,vec3 p,vec3 n,vec3 sun,float woody,float protect){
      // Metres of rock under one pixel.
      vec3 across=dFdx(p),down=dFdy(p);
      float px=sqrt(max(dot(across,across),dot(down,down)));
      // Snow, ice and water keep their own surface.
      // The surveys call mossy walls woodland. No wood stands on a face this
      // steep, so plant cover counts for less as the ground tips up.
      float footing=smoothstep(.40,.78,n.y);
      woody*=footing;
      float weight=.85*aerieSheer(n)*(1.-.85*clamp(woody,0.,1.))*smoothstep(.2,.95,protect)*
                   smoothstep(.6,4.,p.y-landscapeLevel);
      if(weight<.01)return ground;
      weight*=1.-(.18+.52*footing)*smoothstep(.02,.22,(ground.g-max(ground.r,ground.b))/(ground.g+.004));
      float bedM=AERIE_CRAG.x,jointM=AERIE_CRAG.z;
      float broad=aerieCragNoise(p/53.),fine=aerieCragNoise(p/17.+7.1);
      // Beds of uneven thickness. A shadow under each lip and light on the tread above.
      float bed=(p.y+dot(p.xz,AERIE_CRAG_DIP)+(broad-.5)*bedM*1.5+(fine-.5)*bedM*.6)/bedM;
      float lip=floor(bed+.5),lipKey=aerieCragHash(vec3(lip,9.,2.));
      float s=bed-lip-.5*(lipKey-.5);
      float seen=1.-smoothstep(.12,.45,px/bedM);
      float live=smoothstep(.44,.60,aerieCragNoise(vec3(p.x/37.,lip*7.31,p.z/37.)))*(.4+.6*fract(lipKey*5.7));
      float edge=max(.012,px/bedM);
      float over=smoothstep(-edge,edge,s);
      float high=clamp(sun.y*2.5,0.,1.);
      float ledge=(.45*over*(1.-smoothstep(.02,.12,s))*high
                  -(1.-over)*(1.-smoothstep(.02,.24,-s))*(.55+.25*high))*live*seen*1.35;
      // Two crossing upright sets at two sizes, then slanting fractures.
      float wander=(broad-.5)*1.7+(fine-.5)*.8;
      vec2 facing=normalize(n.xz+vec2(.00001));
      vec2 one=vec2(.96,.28),two=vec2(-.28,.96);
      // A set nearly parallel to the face would smear across it.
      float cutOne=1.-smoothstep(.55,.92,abs(dot(facing,one)));
      float cutTwo=1.-smoothstep(.55,.92,abs(dot(facing,two)));
      vec3 joints=vec3(0.);
      if(cutOne>0.){
        float run=dot(p.xz,one),along=dot(one,sun.xz);
        joints+=cutOne*(aerieCragJoints((run+.11*p.y)/jointM+wander,along,p.y,jointM,px)
                       +aerieCragJoints((run-.06*p.y)/(jointM*3.3)+wander*.4,along,p.y,jointM*3.3,px));
      }
      if(cutTwo>0.){
        float run=dot(p.xz,two),along=dot(two,sun.xz);
        joints+=cutTwo*(aerieCragJoints((run+.11*p.y)/(jointM*1.37)-wander,along,p.y,jointM*1.37,px)
                       +aerieCragJoints((run-.06*p.y)/(jointM*4.1)-wander*.4,along,p.y,jointM*4.1,px));
      }
      joints+=.6*aerieCragJoints((dot(p.xz,vec2(.55,.45))+.85*p.y)/(jointM*2.3)+wander*.6,
                                 .5*sun.y,p.x+p.z,jointM*2.3,px);
      float grit=(aerieCragNoise(p/vec3(13.,8.,13.))-.5)*(1.-smoothstep(2.,6.,px))
                +.8*(aerieCragNoise(p/vec3(4.7,3.1,4.7)+1.3)-.5)*(1.-smoothstep(.7,2.2,px));
      float tone=(broad-.5)*.34+(fine-.5)*.22+grit*.42+(aerieCragHash(vec3(floor(bed),3.,11.))-.5)*.16*seen;
      // Buttresses, blocks and broken steps, each while it is still wider than a pixel.
      vec3 lean=vec3(p.x*.94+p.z*.34,p.y+dot(p.xz,AERIE_CRAG_DIP),p.z*.94-p.x*.34)+(vec3(broad,fine,broad)-.5)*vec3(9.,3.,9.);
      vec3 tilt=vec3(0.);float cleft=0.;
      for(int k=0;k<4;k++){
        float size=k==0?128.:k==1?47.:k==2?17.:6.2;
        float clear=1.-smoothstep(.22,.60,px/size);
        if(clear<=0.)continue;
        vec4 block=aerieCragBlock(lean/(size*vec3(1.,1.7,1.)));
        tilt+=block.xyz*clear*(k==0?.80:k==1?.85:k==2?.80:.62);
        cleft+=clear*(1.-smoothstep(0.,.05+1.2*px/size,block.w))*(k==0?.16:.30);
      }
      vec3 face=normalize(n+tilt);
      // A wall turned from the sun is lit by the sky, which is brightest on
      // the sun's side and overhead. Without that its blocks would vanish.
      vec3 glow=normalize(vec3(sun.x,.55,sun.z)+.55*vec3(-sun.z,0.,sun.x));
      float before=.36*(.50+.50*dot(n,glow))+.66*max(0.,dot(n,sun));
      float after=.36*(.50+.50*dot(face,glow))+.66*max(0.,dot(face,sun));
      float planes=clamp((after+.03)/(before+.03),.42,1.75)*(1.-.62*min(1.,cleft));
      float light=1.+AERIE_CRAG.y*ledge+AERIE_CRAG.w*(.34*joints.x-.55*joints.y+.13*joints.z)+tone;
      float drip=.55*aerieCragNoise(p/vec3(23.,190.,23.))+
                 .45*mix(.5,aerieCragNoise(p/vec3(6.3,96.,6.3)+3.7),1.-smoothstep(1.4,4.,px));
      float sharp=1.-smoothstep(5.,14.,px);
      float stain=smoothstep(.54,.66,drip+.22*(fine-.5))*AERIE_CRAG_STAIN*sharp;
      // Put back the light the shadows take on average, so a wall keeps its exposure.
      float level=1.+.05*seen+.10*AERIE_CRAG_STAIN*sharp;
      // Iron warms some panels and leaves others grey.
      float warm=clamp((broad-.5)*2.4,-1.,1.);
      vec3 rock=ground*clamp(light*planes,.22,1.85)*level*mix(vec3(1.),vec3(.48,.50,.56),stain)*(1.+warm*vec3(.07,0.,-.10));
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
      // The low forest includes long open seams of lichen and bog tea.
      // Follow the survey on both sides of the canopy transition. Exclude
      // the photographed camp apron and the gravel shore of the narrows.
      float understory=coverage*protection*smoothstep(2.5,15.,p.y-landscapeLevel)*
        smoothstep(.55,.92,n.y)*(1.-smoothstep(1450.,3300.,d));
      float crownReturn=smoothstep(1.,5.,heightMetres)*smoothstep(.01,.43,treeField.g);
      float inCamp=1.-smoothstep(100.,221.,length(p.xz-vec2(-28.,1752.)));
      understory*=max(max(crownReturn,woody),smoothstep(22.,52.,p.y-landscapeLevel))*(1.-inCamp);
      if(understory>.005&&groundScanRect.z>0.){
        vec2 meadow=mat2(.83,.56,-.56,.83)*p.xz;
        vec3 shrub,plantN,stone,stoneN;
        aerieReadScan(meadow/57.,2.,shrub,plantN);
        aerieReadScan((meadow+13.*plantN.xy)/19.,1.,stone,stoneN);
        float tuft=clamp(landscapeLuma(shrub)*.66+landscapeLuma(stone)*.34,.3,1.68);
        float heath=colony(meadow/32.+plantN.xy)+.40*(tuft-.95);
        float moisture=standGrowth(p);
        vec3 moss=mix(vec3(.042,.058,.027),vec3(.17,.139,.051),moisture);
        moss=mix(moss,vec3(.225,.232,.135),smoothstep(.37,.86,heath)*(1.-.75*closure));
        vec3 grade=normalize(n+vec3(plantN.x,.0,plantN.y));
        vec3 lit=landscapeSky*(.44+.34*grade.y)+landscapeBeam*exposed*max(.0,dot(sun,grade));
        vec3 bedding=standGroundLight(moss*lit*tuft,p);
        // Patches of pale lichen and low evergreen heath spread over
        // exposed humps. Keep the peat between them dark.
        float pocket=colony((meadow+stoneN.xy*3.)/13.);
        float raised=smoothstep(.31,.78,.48*heath+.30*pocket+.22*tuft);
        vec3 berries=mix(vec3(.059,.039,.022),vec3(.124,.162,.054),raised);
        vec3 lichen=mix(berries,vec3(.29,.27,.149),smoothstep(.62,.83,pocket));
        float crevice=smoothstep(.19,.89,stoneN.z);
        vec3 thicket=standGroundLight(lichen*lit*tuft*(.28+.91*crevice),p);
        ground=mix(ground,mix(bedding,thicket,.77),understory*.93);
      }
      #endif
      #ifdef ALPINE_BEDS
      // The orthophoto stretches over steep bedding. Reconstruct its light
      // at the scale of flutes and ledges rather than amplifying those streaks.
      vec3 ridgeNormal=aerieTerrainNormal(aerieTerrainField(p.xz).rg);
      vec3 face=normalize(.58*n+.42*ridgeNormal);
      float steep=smoothstep(.055,.46,1.-face.y);
      float faceMix=steep*coverage*(1.-.69*closure)*smoothstep(32.,180.,d)*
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
          mulch=mix(mulch,vec3(.22,.209,.113),heath*.80);
        #endif
        // Deep cool foliage between crowns, lighter gaps towards
        // exposed shoots. Preserve the local shadows of individual trees.
        vec3 foliage=mix(vec3(.018,.041,.024),vec3(.169,.189,.053),colonyAge);
        #ifdef AUTUMN_CANOPY
          foliage=mix(vec3(.085,.025,.009),vec3(.242,.106,.022),colonyAge);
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
      // Below the survey's resolution, add the plants and stones it cannot hold.
      ground=aerieCoveredGround(ground,p,n,sun,smoothstep(.1,.9,p.y-landscapeLevel)*smoothstep(.25,.85,protection));
      return jointLight(ground,p,n,sun,exposed,trees,coverage*protection,d);
    }
  `;

  // These markers are carried through the world builders' derived materials.
  // Their renderers use either display-referred inputs or linear radiance.
  // Bed height and strength, joint spacing and strength, water staining, dip per metre.
  const crags={
    yosemite:[34,.55,17,.85,.70,.03,.02],canyon:[9,.55,15,.50,.30,0,0],moosehead:[21,.80,9,1,.50,.07,-.05],
    lofoten:[27,.80,15,.90,.55,.17,.09],swiss:[13,1,18,.70,.65,.09,-.06],acadia:[6,.80,6,.90,.30,.05,.03]
  };
  function cragSource(region){
    const [bed,ledge,joint,crack,stain,dipX,dipZ]=crags[region]||[18,.70,12,.80,.45,.06,.04];
    const f=x=>x.toFixed(3);
    return '#define AERIE_CRAG vec4('+[bed,ledge,joint,crack].map(f)+')\n#define AERIE_CRAG_STAIN '+f(stain)+
      '\n#define AERIE_CRAG_DIP vec2('+f(dipX)+','+f(dipZ)+')\n';
  }

  const calls = {
    atlas: 'c=landscapeGround(c,wp,normal,sun,max(veg,dense),1.-.73*snow);',
    uplands: 'earth=aerieCrag(landscapeGround(earth,wp,n,sun,smoothstep(.014,.09,ortho.g-.93*ortho.r),1.),wp,n,sun,0.,1.);',
    alaska: 'base=pow(max(aerieCrag(landscapeGround(pow(max(base,vec3(0.)),vec3(2.2)),p,nn,sun,forest,1.-.87*sheet),p,nn,sun,forest,1.-.87*sheet),vec3(0.)),vec3(1./2.2));',
    swiss: 'rgb=pow(max(aerieCrag(landscapeGround(pow(max(rgb,vec3(0.)),vec3(2.2)),wp,n,sun,vegetation,(1.-.76*snow)*(1.-.78*wallCoverage)),wp,n,sun,vegetation,1.-.76*snow),vec3(0.)),vec3(1./2.2));',
    canyon: `color=pow(max(aerieCrag(landscapeGround(pow(max(color,vec3(0.)),vec3(2.2)),wp,normal,sun,0.,1.-wet),wp,normal,sun,0.,1.-wet),vec3(0.)),vec3(1./2.2));
      vec3 eveningStone=overlook.rgb*pow(max(indirect+sunward,vec3(.01)),vec3(.78));
      color=mix(color,eveningStone,mappedBed*.34);`,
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
    const leafyBranches=root==='anchor'&&mat.fragmentShader.includes('regionalCanopySun(wp+n');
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
      landscapeSky:{value:v([.64,.75,.88],[.57,.56,.69],[.17,.25,.34])},
      landscapeBeam:{value:v([.85,.64,.42],[1.06,.62,.39],[.18,.24,.36])},
      landscapeAir:{value:scene.fog?.color?.clone()||new T.Color(.28,.37,.46)},
      landscapeLevel:{value:Number.isFinite(world.waterLevel)?world.waterLevel:-10000}
    };
    const site=approach&&pack.inset.z>0?approaches[region]:null;
    params.landscapeStation={value:site?new T.Vector3(site[0],site[1],.5/site[2]):new T.Vector3()};
    params.landscapeInset={value:pack.inset};
    params.landscapeSun={value:world.sunDirection||new T.Vector3(-.45,.55,-.70)};
    const groundSlot=window.aerieApproachSurface.controls(T,world);
    Object.assign(params,groundSlot);
    for(const [mat,marker] of mats){
      let fragment=mat.fragmentShader;
      const packed=original&&mat.uniforms[slot]?.value?.image===original.image;
      if(packed)fragment=fragment.replaceAll('texture2D('+slot+',','previousSurveyLight(');
      Object.assign(mat.uniforms,params);
      const fieldShader=field?'#define LANDSCAPE_FIELD_PHOTO\n'+field+fieldSample:'';
      const cliffLight=region==='swiss'?'#define EXPOSED_HEADWALL\n#define ALPINE_BEDS\n':region==='lofoten'?'#define EXPOSED_HEADWALL\n':'';
      const floorLight=region==='labrador'?'#define BERTE_HEATH\n':'';
      const geology=cliffLight+floorLight+(region==='dixville'?'#define AUTUMN_CANOPY\n':'')+(region==='crater'?'#define CALDERA_WALL\n':'')+(region==='moosehead'?'#define LANDSCAPE_KINEO\n':'')+(region==='canyon'?'#define LANDSCAPE_SANDSTONE\n':'')+(site?'#define LANDSCAPE_APPROACH\n':'')+cragSource(region);
      if(marker[1]==='atlas'){
        const haze='float dep=1.-exp(';
        if(fragment.includes(haze))fragment=fragment.replace(haze,'c=aerieCrag(c,wp,normal,sun,max(veg,dense),1.-.73*snow);\n        '+haze);
        else console.warn('Cliff detail has no place in an atlas material in '+region+'.');
      }
      mat.fragmentShader=uniforms+(['acadia','dixville'].includes(region)?'#define DISTANT_ENCLOSED_VALLEY\n':'')+window.aerieWoodland.standGLSL+geology+window.aerieDistanceScenery.slopeSource+(packed?pack.lightReader:'')+fieldShader+window.aerieApproachSurface.common+window.aerieSceneryRelief.fieldSource+window.aerieSceneryRelief.terrain(region)+window.aerieGroundLight+(region==='moosehead'?kineoField:'')+surface+fragment.replace(marker[0],calls[marker[1]]);
      mat.needsUpdate=true;
    }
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
