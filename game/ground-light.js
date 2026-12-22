// Shared by the terrain materials and the close veneer over them.
window.aerieGroundCover=`
  ${window.matchMedia('(pointer: coarse)').matches?'#define AERIE_COVER_LIGHT':''}
  // Detail below the resolution of the survey photographs: plants, stones and
  // crumbs placed from world metres by hashing, so nothing repeats. The result
  // multiplies linear light and averages one, so the surveyed colour survives.
  vec4 aerieCoverCell(vec2 cell){
    cell=mod(cell,4096.);
    vec4 h=fract(cell.xyxy*vec4(.1031,.1030,.0973,.1099));
    h+=dot(h,h.wzxy+33.33);
    return fract((h.xxyz+h.yzzw)*h.zywx);
  }
  float aerieCoverSeed(vec2 cell){
    cell=mod(cell,4096.);
    vec3 h=fract(cell.xyx*.1031);
    h+=dot(h,h.yzx+33.33);
    return fract((h.x+h.y)*h.z);
  }
  float aerieCoverNoise(vec2 p){
    vec2 i=floor(p),f=p-i;
    f=f*f*(3.-2.*f);
    return mix(mix(aerieCoverSeed(i),aerieCoverSeed(i+vec2(1.,0.)),f.x),
               mix(aerieCoverSeed(i+vec2(0.,1.)),aerieCoverSeed(i+vec2(1.,1.)),f.x),f.y);
  }
  // One jittered object per cell. x: cover, y: its shadow on the ground,
  // z: lit side against far side, w: individual tone.
  vec4 aerieCoverScatter(vec2 q,float size,float density,float soft,vec2 sunward,float reach,float ragged){
    vec2 base=floor(q/size-.5);
    vec4 result=vec4(0.);
    for(int j=0;j<2;j++){
      for(int i=0;i<2;i++){
        vec2 cell=base+vec2(float(i),float(j));
        vec4 r=aerieCoverCell(cell);
        if(r.w<density){
          vec2 rel=q-(cell+.22+.56*r.xy)*size;
          float radius=size*(.17+.20*r.z);
          float body=1.-smoothstep(radius-soft,radius+soft,length(rel)*ragged);
          float along=clamp(-dot(rel,sunward),0.,reach);
          float shade=1.-smoothstep(.8*radius-soft,.8*radius+soft,length(rel+sunward*along)*ragged);
          result.y=max(result.y,shade);
          if(body>result.x){
            result.x=body;
            result.z=clamp(dot(rel,sunward)/radius,-1.,1.);
            result.w=fract(r.x*13.7+r.y*5.3);
          }
        }
      }
    }
    result.y*=1.-result.x;
    return result;
  }
  vec3 aerieGroundCover(vec2 q,vec3 albedo,vec3 sun,float span,float strength){
    if(strength<.01||span>.45)return vec3(1.);
    float high=max(albedo.r,max(albedo.g,albedo.b)),low=min(albedo.r,min(albedo.g,albedo.b));
    float chroma=(high-low)/max(high,.001);
    // Snow grows and sheds nothing.
    strength*=1.-smoothstep(.48,.72,low)*(1.-smoothstep(.10,.28,chroma));
    float leaf=smoothstep(-.16,.08,(albedo.g-max(albedo.r,albedo.b))/max(albedo.g,.001));
    float straw=smoothstep(.20,.52,(albedo.g-albedo.b)/max(albedo.r,.001));
    float grassy=max(leaf,.85*straw)*smoothstep(.12,.30,chroma);
    float pale=smoothstep(.14,.45,dot(albedo,vec3(.23,.65,.12)));
    vec2 sunward=sun.xz/max(.001,length(sun.xz));
    float reach=clamp(.11*length(sun.xz)/max(.05,sun.y),.03,.24);
    // Patches a few metres across where growth is thick or thin.
    float patchy=aerieCoverNoise(q/2.7);
    float ragged=.60+.80*aerieCoverNoise(q*8.6);
    vec3 tone=vec3(1.);
    // Bends the lattice so that clumps never stand in rows.
    vec2 wander=vec2(aerieCoverNoise(q*1.9),aerieCoverNoise(q*1.9+31.7))-.5;
    // Uneven growth and drainage, still legible after single plants merge.
    float broad=1.-smoothstep(.22,.45,span);
    float knot=aerieCoverNoise(q.yx/.83+19.7)-.5;
    tone*=1.+broad*(knot*.30+(patchy-.5)*.16)*mix(vec3(1.),vec3(1.25,1.,.55),grassy);
    float tufts=1.-smoothstep(.09,.24,span);
    if(tufts>.002){
      float density=mix(.10,.92,grassy)*(.45+1.1*patchy);
      vec4 tuft=aerieCoverScatter(q+.34*wander,.58,density,max(.012,.6*span),sunward,reach,ragged);
      vec3 crown=mix(vec3(.66,.78,.66),vec3(1.40,1.34,1.00),tuft.w);
      // a few clumps stand dry among the green ones
      crown=mix(crown,vec3(1.75,1.34,.90),step(.84,tuft.w))*(1.+.32*tuft.z);
      vec3 stone=vec3(mix(.72,1.36,tuft.w)*(1.+.42*tuft.z));
      vec3 local=mix(vec3(1.),mix(stone,crown,grassy),tuft.x*.85);
      local*=1.-tuft.y*mix(.44,.28,pale);
      tone*=mix(vec3(1.),local/mix(.975,.955,grassy),tufts);
    }
#ifndef AERIE_COVER_LIGHT
    float grit=1.-smoothstep(.030,.085,span);
    if(grit>.002){
      vec4 chip=aerieCoverScatter(q+17.3,.21,mix(.72,.62,grassy),max(.005,.6*span),sunward,.3*reach,ragged);
      float value=mix(mix(.58,1.55,chip.w),mix(.78,1.34,chip.w),grassy)*(1.+.26*chip.z);
      float local=mix(1.,value,chip.x*mix(1.,.72,pale))*(1.-chip.y*mix(.42,.28,pale));
      tone*=mix(1.,local/mix(.99,.965,grassy),grit);
    }
    float crumb=1.-smoothstep(.016,.050,span);
    if(crumb>.002){
      // Leaves and dry stems lie along the wind. Soil and rock break evenly.
      vec2 lay=wander.x>0.?vec2(.83*q.x+.56*q.y,.83*q.y-.56*q.x):vec2(.34*q.x-.94*q.y,.34*q.y+.94*q.x);
      vec2 st=grassy>.5?(lay+.3*wander)*vec2(9.,27.):q*17.;
      float here=aerieCoverNoise(st),there=aerieCoverNoise(st+vec2(.42,.42));
      tone*=1.+crumb*mix(mix(1.,.8,grassy),.65,pale)*((here-there)*.55+(here-.5)*.45);
    }
#endif
    return mix(vec3(1.),vec3(clamp(tone.x,.34,1.85),clamp(tone.y,.34,1.85),clamp(tone.z,.34,1.85)),strength);
  }
  // Plants and pebbles sit on dry, gently sloped ground near the eye. Every
  // ground layer calls this with world metres, so their details coincide.
  vec3 aerieCoveredGround(vec3 albedo,vec3 p,vec3 n,vec3 sun,float eligibility){
    vec2 fx=dFdx(p.xz),fy=dFdy(p.xz);
    // Grazing views stretch a pixel along one axis. Keep some of the detail.
    float span=max(sqrt(abs(fx.x*fy.y-fx.y*fy.x)),.3*max(length(fx),length(fy)));
    float near=eligibility*(1.-smoothstep(90.,160.,distance(p,cameraPosition)))*smoothstep(.58,.84,n.y);
    return albedo*aerieGroundCover(p.xz,albedo,sun,span,near);
  }
`;
// Terrain normals, horizon visibility and the photographed material all use metres
// in the world's east/up/south coordinates. The lake mirror uses the same shader.
window.aerieGroundLight=window.aerieGroundCover+`
  uniform vec4 groundNearRect,groundFarRect,groundNearWindow,groundScanRect;
  uniform vec3 groundScanMetres;
  vec3 aerieTerrainNormal(vec2 encoded){
    vec2 a=encoded*2.-1.;
    return normalize(vec3(a.x,max(.001,1.-abs(a.x)-abs(a.y)),a.y));
  }
  vec4 aerieTerrainField(vec2 xz){
    vec2 uv=clamp(landscapeUV(xz),.0008,.9992);
    vec4 far=texture2D(landscapeSheet,groundFarRect.xy+uv*groundFarRect.zw);
    vec2 local=(xz-groundNearWindow.xy)*groundNearWindow.zw;
    vec2 edge=min(local,1.-local)/groundNearWindow.zw;
    float close=smoothstep(0.,85.,min(edge.x,edge.y));
    if(close>0.){
      vec4 fine=texture2D(landscapeSheet,groundNearRect.xy+clamp(local,.001,.999)*groundNearRect.zw);
      far=mix(far,fine,close);
    }
    return far;
  }
  vec2 aerieScanUV(vec2 p){
    return .005+.99*(1.-abs(2.*fract(p*.5)-1.));
  }
  void aerieReadScan(vec2 st,float slot,out vec3 tone,out vec3 shading){
    vec2 uv=aerieScanUV(st);
    // Differentiate the unwrapped plane. The gradient of the reflected
    // coordinate can collapse at a tile edge and flash as the camera banks.
    vec2 direction=vec2(1.)-2.*mod(floor(st),2.);
    vec2 scale=direction*.99*groundScanRect.zw;
    vec2 dx=dFdx(st)*scale,dy=dFdy(st)*scale;
    vec2 sampleAt=groundScanRect.xy+(vec2(slot,0.)+uv)*groundScanRect.zw;
    vec4 colour=textureGrad(landscapeSheet,sampleAt,dx,dy);
    vec3 normal=textureGrad(landscapeSheet,sampleAt+vec2(0.,groundScanRect.w),dx,dy).rgb;
    tone=colour.rgb*2.;
    shading=vec3((normal.rg*2.-1.)*direction,normal.b);
  }
  // The scan atlas packs displacement above the normal and ambient occlusion
  // row. Project the sun onto each scan plane before testing its horizon. Use
  // the unfolded footprint, even across a mirrored boundary or a deep gully.
  vec4 groundSample(vec2 q,float slot,vec2 dx,vec2 dy){
    vec2 atlas=groundScanRect.xy+(vec2(slot,0.)+aerieScanUV(q))*groundScanRect.zw;
    vec2 scale=(1.-2.*mod(floor(q),2.))*.99*groundScanRect.zw;
    return textureGrad(landscapeSheet,atlas,dx*scale,dy*scale);
  }
  vec3 groundShelf(vec2 q,float slot,vec2 light,float elevation){
    vec2 dx=dFdx(q),dy=dFdy(q);
    // Suppress both subpixel changes and bleed from the adjacent atlas rows.
    float footprint=max(length(dx),length(dy));
    float resolved=1.-smoothstep(.028,.115,footprint);
    if(resolved==0.)return vec3(1.);
    vec4 local=groundSample(q,slot,dx,dy);
    vec2 stepUV=light/max(.20,length(light))*.034;
    float front=groundSample(q+stepUV,slot,dx,dy).a;
    float behind=groundSample(q-stepUV,slot,dx,dy).a;
    float depth=(front-local.a)/.73;
    float normal=(behind-front)/.73;
    float occluded=smoothstep(.015,.26,depth-.21*max(.0,elevation));
    float sunlit=smoothstep(-.16,.31,elevation);
    float sky=clamp(1.+1.45*(local.a-.5*(front+behind)),.56,1.28);
    float shade=mix(.68,1.,sky)*mix(1.,clamp(1.+normal*1.85-.65*occluded,.34,1.63),sunlit);
    vec3 tone=clamp(2.*local.rgb,.32,1.72);
    return mix(vec3(1.),tone*shade,resolved);
  }
  vec3 aerieTalus(vec3 base,vec3 p,vec3 n,vec3 sun,float closure,float shore,float protect,float d){
    float visibility=(1.-smoothstep(2300.,7700.,d))*protect;
    if(groundScanRect.z<=0.||visibility<.002)return base;
    float steep=1.-smoothstep(.39,.91,n.y);
    float slope=max(steep,shore*.65);
    float cosine=dot(sun,n);
    vec2 warp=vec2(sin(.017*p.z+.023*p.x),cos(.011*p.x-.028*p.z));
    mat2 turn=mat2(.8,-.6,.6,.8);
    vec2 flatUV=turn*p.xz+warp*3.6;
    vec3 soil=groundShelf(flatUV/(64.+.57*groundScanMetres.z),2.,turn*sun.xz,cosine);
    vec3 gravel=groundShelf((p.xz+warp.yx*6.1)/(.75*groundScanMetres.y+139.),1.,sun.xz,cosine);
    vec3 grain=mix(soil,gravel,clamp(.25+.52*slope+.32*smoothstep(340.,1600.,d),0.,1.));
    if(steep>.001){
      // World-locked side projections. Keep vertical bedding on the wall as
      // the surface bends around the viewer, with no dominant-axis switch.
      vec2 width=vec2(126.,99.);
      #ifdef LANDSCAPE_SANDSTONE
        width=vec2(164.,64.);
      #endif
      vec3 east=groundShelf((vec2(p.z,-p.y)+warp*2.)/width,0.,vec2(sun.z,-sun.y),cosine);
      vec3 north=groundShelf((vec2(-p.x,-p.y)-warp.yx*2.)/width,0.,vec2(-sun.x,-sun.y),cosine);
      grain=mix(grain,mix(north,east,n.x*n.x/max(.001,1.-n.y*n.y)),steep);
    }
    // A broad aerial scan alone cannot resolve the broken ground between
    // the near mesh and the roots. Use a second, shorter pair of scans on
    // the same metre grid. Carry their shadows through the cross-fade.
    float closeRange=1.-smoothstep(78.,370.,d);
    if(closeRange>.001){
      mat2 crossBed=mat2(.387,.922,-.922,.387);
      vec2 fall=vec2(.38,-.21);
      vec2 seam=crossBed*(p.xz+p.y*fall);
      vec2 beam=crossBed*(sun.xz+sun.y*fall);
      vec2 line=seam*vec2(.049,.094)+warp*.26;
      vec3 deposits=groundShelf(line,1.,beam,cosine);
      vec3 humus=groundShelf((flatUV+fall*p.y)/8.6,2.,turn*(sun.xz+fall*sun.y),cosine);
      float spread=smoothstep(.61,1.27,dot(soil,vec3(.21,.64,.15)));
      float open=smoothstep(.0,.33,1.-n.y);
      float stony=clamp(max(shore,.12+.59*open+.37*spread)*(1.-.72*closure),0.,1.);
      vec3 floorScan=mix(humus,deposits,stony);
      // Dense roots trap dark litter while exposed knolls keep a
      // scattering of pale gravel. Preserve the survey's native hue.
      float colour=dot(floorScan,vec3(.26,.63,.11));
      float arid=clamp(.68*spread+.44*stony-.27*closure,0.,1.);
      vec3 tint=mix(vec3(.70,.86,.71),vec3(1.20,1.08,.90),arid);
      vec3 mixScan=mix(vec3(colour),floorScan,.36)*tint;
      grain=mix(grain,clamp(mixScan,vec3(.26),vec3(1.89)),
                closeRange*(.94-.72*steep));
    }
    float l=dot(grain,vec3(.23,.62,.15));
    vec3 lit=base*clamp(mix(vec3(l),grain,.44)*(.55+.45*l),.32,2.12);
    float weight=visibility*(1.-(.72-.28*closeRange)*closure);
    return mix(base,lit,weight);
  }
  vec3 aerieRelightGround(vec3 old,vec3 p,vec3 n,vec3 sun,vec3 previousLight,vec3 raw,float coverage,
                         float protectedWeight,float woody,float closure,float shore,float distanceToEye){
    if(coverage<.001||groundFarRect.z<=0.)return old;
    vec4 site=aerieTerrainField(p.xz);
    vec3 face=aerieTerrainNormal(site.rg);
    float skyView=clamp((site.a-.52)/.48,0.,1.);
    float meet=smoothstep(-.20,.75,dot(face,n));
    vec3 measured=normalize(mix(n,face,.53+.45*meet));
    float slope=1.-max(0.,measured.y);
    float forest=clamp(max(closure,.65*woody),0.,1.);
    float ridge=smoothstep(.13,.62,slope);
    float beach=shore*(1.-smoothstep(.15,.65,slope));
    vec3 colour=vec3(1.);float occlusion=1.;
    if(groundScanRect.z>0.&&distanceToEye<6200.){
      // Blend the samples in world space. Mixing the coordinates would
      // slide the rock across a curved face by an amount proportional
      // to its distance from the map origin.
      vec2 groundPlane=vec2(.91*p.x+.41*p.z,-.41*p.x+.91*p.z);
      vec2 warp=vec2(sin(.0081*p.x+.0032*p.z)+.46*sin(.0137*p.z),
                     sin(.0053*p.z-.0071*p.x)+.39*sin(.0183*p.x));
      vec3 lowTone,lowN;
      float deposited=clamp(max(beach,.53*ridge+.40*smoothstep(.04,.23,slope))*(1.-.55*forest),0.,1.);
      vec2 uvFlat=groundPlane+vec2(.095*p.y,.17*p.y);
      vec3 looseTone,looseN,soilTone,soilN;
      aerieReadScan(uvFlat/groundScanMetres.y+warp*.23+vec2(.37,.71),1.,looseTone,looseN);
      aerieReadScan(uvFlat/groundScanMetres.z-warp*.16+vec2(.28,.17),2.,soilTone,soilN);
      lowTone=mix(soilTone,looseTone,deposited);lowN=mix(soilN,looseN,deposited);
      float bed=clamp(ridge*(1.-.77*forest),0.,1.);
      vec3 micro=vec3(.91*lowN.x-.41*lowN.y,0.,.41*lowN.x+.91*lowN.y);
      colour=lowTone;
      float ao=lowN.z;
      if(bed>.001){
        vec3 wt=stoneWeights(measured);
        vec3 top,topN,east,eastN,north,northN;
        float width=groundScanMetres.x;
        aerieReadScan(groundPlane/width+warp*.19,0.,top,topN);
        aerieReadScan(vec2(p.z,-p.y)/width+warp*.15,0.,east,eastN);
        aerieReadScan(vec2(-p.x,-p.y)/width-warp.yx*.13,0.,north,northN);
        vec3 rockSlope=wt.x*vec3(0.,-eastN.y,eastN.x)
                      +wt.y*vec3(.91*topN.x-.41*topN.y,0.,.41*topN.x+.91*topN.y)
                      +wt.z*vec3(-northN.x,-northN.y,0.);
        micro=mix(micro,rockSlope,bed);
        ao=mix(ao,dot(wt,vec3(eastN.z,topN.z,northN.z)),bed);
        colour=mix(colour,wt.x*east+wt.y*top+wt.z*north,bed);
      }
      float detail=(1.-smoothstep(700.,6200.,distanceToEye))*(1.-.70*forest);
      colour=mix(vec3(1.),clamp(colour,vec3(.34),vec3(1.78)),detail);
      micro-=measured*dot(micro,measured);
      measured=normalize(measured+micro*(.54+.78*bed)*detail);
      occlusion=mix(1.,ao,.67*detail);
    }
    vec3 skyAxis=normalize(vec3(-sun.x*.65,1.,-sun.z*.65));
    float underSky=(.46+.54*max(0.,dot(measured,skyAxis)))*(.38+.62*skyView);
    float beam=max(0.,dot(measured,sun))*site.b;
    vec3 observed=landscapeSky*(.16+.98*underSky)*occlusion+landscapeBeam*(.035+1.58*beam);
    vec3 relative=clamp((observed+vec3(.12))/(previousLight+vec3(.12)),vec3(.58),vec3(1.53));
    float l=dot(colour,vec3(.24,.61,.15));
    vec3 mineral=vec3(l)*mix(vec3(1.),colour/max(.05,l),.30);
    vec3 albedo=pow(max(raw,vec3(.003)),vec3(2.2));
    vec3 photographic=albedo*observed;
    float sideWall=smoothstep(.21,.68,slope);
    float photoWeight=(.32+.14*forest)*(1.-.73*sideWall)*(1.-.75*smoothstep(450.,2400.,distanceToEye));
    vec3 substrate=mix(old*relative,photographic,photoWeight);
    vec3 physical=substrate*pow(max(vec3(.035),mineral),vec3(1.52));
    // Ground already carries registered aerial colour. A small diffuse component
    // preserves terrain form in shadow without tinting the lake or the sky.
    vec3 bounce=pow(max(raw,vec3(.001)),vec3(2.2))*landscapeSky*.07*(1.-site.b)*(.35+.65*skyView);
    float strength=coverage*protectedWeight*(.82-.40*forest)*mix(1.,.38,smoothstep(800.,3000.,distanceToEye));
    return mix(old,physical+bounce,strength);
  }
`;
