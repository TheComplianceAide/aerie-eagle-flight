// Shared by the terrain materials and the close veneer over them.
window.aerieGroundCover=`
  ${window.matchMedia('(pointer: coarse)').matches?'#define AERIE_COVER_LIGHT':''}
  // The ground below the resolution of the survey photographs: photographed
  // soil, turf, litter and gravel laid in world metres, with stones, tufts and
  // fallen wood seated in them. The survey keeps the colour and lightness; the
  // scans give structure, and each ingredient fades with the pixel footprint.
  // Every material layer supplies the scan atlas: linear colour and height,
  // with a negative red where the world has none.
  vec4 aerieSoilTap(vec2 uv,vec2 dx,vec2 dy);
  // Above 1 on a device that cannot keep up: stones and plants fade nearer.
  uniform float aerieCoverBias;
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
  // Noise that settles to its mean as its cells shrink under a few pixels.
  float aerieFine(vec2 p,float freq,float span){
    float keep=1.-smoothstep(.3,.8,span*freq);
    return keep>0.?mix(.5,aerieCoverNoise(p*freq),keep):.5;
  }
  float aerieSoilLum(vec3 c){return dot(c,vec3(.23,.65,.12));}
  // Linear mean of each scan, so that its detail averages one.
  vec3 aerieSoilMean(float tile){
    if(tile<1.)return vec3(.156,.103,.025);   // moss and roots
    if(tile<7.)return vec3(.244,.144,.067);   // cracked earth with pebbles
    if(tile<10.)return vec3(.244,.221,.182);  // gravel
    if(tile<12.)return vec3(.237,.234,.122);  // low herbs
    if(tile<13.)return vec3(.282,.208,.092);  // dry turf
    if(tile<15.)return vec3(.173,.104,.040);  // leaf litter
    return vec3(.092,.072,.045);              // dark stony soil
  }
  // One tile of the four by four atlas, mirrored inside its gutter.
  vec4 aerieSoilAt(float tile,vec2 uv,vec2 dx,vec2 dy){
    vec2 q=mod(uv,2.)-1.;
    vec2 flip=vec2(q.x<0.?-.2421875:.2421875,q.y<0.?-.2421875:.2421875);
    // Tiles are numbered from the top left of the file; textures load flipped.
    vec2 cell=vec2(mod(tile,4.),3.-floor(tile*.25));
    return aerieSoilTap((cell+.015625+abs(q)*.96875)*.25,dx*flip,dy*flip);
  }
  // A scan laid in metres. Two shifted copies trade places across irregular
  // patches, so no tile repeats. A second tap toward the sun gives the slope of
  // the measured height and the shadow it casts.
  void aerieSoil(float tile,float metres,float relief,vec2 xz,vec2 fx,vec2 fy,
                 float span,vec2 sunward,float rise,out vec4 ground,out float light){
    ground=vec4(1.,1.,1.,.5);light=0.;
    float a=tile*2.39996;
    mat2 turn=mat2(cos(a),sin(a),-sin(a),cos(a));
    vec2 uv=turn*xz/metres,dx=turn*fx*1.2/metres,dy=turn*fy*1.2/metres;
    // copies overlap only in a thin seam, so most pixels read one
    float k=aerieCoverNoise(uv*.9+tile*7.7)*7.,i=floor(k),blend=smoothstep(.41,.59,k-i);
    #ifdef AERIE_COVER_LIGHT
      blend=step(.5,k-i);
    #endif
    vec2 shift=aerieCoverCell(vec2(i,tile+11.)).xy*2.;
    vec4 s;
    if(blend>.999){shift=aerieCoverCell(vec2(i+1.,tile+11.)).xy*2.;s=aerieSoilAt(tile,uv+shift,dx,dy);}
    else{
      s=aerieSoilAt(tile,uv+shift,dx,dy);
      if(blend>.001){
        vec2 other=aerieCoverCell(vec2(i+1.,tile+11.)).xy*2.;
        vec4 t=aerieSoilAt(tile,uv+other,dx,dy);
        // the higher of the two keeps its stones whole
        float w=clamp((blend-.5)*2.5+.5+(t.a-s.a)*2.5*blend*(1.-blend),0.,1.);
        s=mix(s,t,w);
        if(w>.5)shift=other;
      }
    }
    if(s.r<0.){ground.a=-1.;return;}  // no scans in this material
    ground=vec4(s.rgb/aerieSoilMean(tile),s.a);
    #ifndef AERIE_COVER_LIGHT
    float reach=max(clamp(.6*relief/max(rise,.2),.012,.09),1.5*span);
    // height alone toward the sun: a round footprint costs a single read
    float round_=.6*(length(dx)+length(dy));
    float toward=aerieSoilAt(tile,uv+shift+turn*sunward*reach/metres,vec2(round_,0.),vec2(0.,round_)).a;
    float fall=(s.a-toward)*relief;
    float shade=smoothstep(0.,.22*relief,-fall-reach*rise);
    light=clamp(fall/reach*.85,-.55,.55)*(1.-shade)-.75*shade;
    #else
      light=(s.a-.5)*.6;
    #endif
  }
  // A half buried dome met by a ray that leaves the ground at u (in radii),
  // stepping v radii and climbing c dome heights for each metre. miss is below
  // zero where the ray meets it; reach is the metres to the face the ray sees.
  float aerieDome(vec2 u,vec2 v,float c,out float reach){
    float a=dot(v,v)+c*c,b=dot(u,v),k=dot(u,u)-1.;
    float near_=max(0.,-b/a);
    reach=max(0.,(-b+sqrt(max(0.,b*b-a*k)))/a);
    return k+near_*(2.*b+a*near_);
  }
  // Where a ray passes nearest the dome's middle. Outlines read off this point
  // stay with the object instead of smearing along the ground beneath it.
  vec2 aeriePast(vec2 u,vec2 v,float c){ return u+v*max(0.,-dot(u,v)/(dot(v,v)+c*c)); }
  // broken rock has flats and corners, not a round outline
  // A radius that depends on bearing alone keeps every outline a single lump.
  float aerieLump(vec2 p,vec4 r){
    vec2 d=p/max(.0001,length(p)),edge=abs(d+(r.zw-.5)*.3);
    float squared=clamp(max(edge.x+.42*edge.y,edge.y+.3*edge.x),.85,1.25);
    return (.78+.34*aerieCoverNoise(d*1.7+r.xy*31.)+.14*aerieCoverNoise(d*4.+r.zw*13.))/squared*1.06;
  }
  // Stones on a jittered lattice. x: cover, y: shadow and seat on the ground
  // around them, z: direct light on the face seen, w: the stone's own tone.
  // eye: horizontal direction to the camera and its climb per metre.
  vec4 aerieStones(vec2 q,float size,float density,float salt,vec3 sun,vec2 sunward,float rise,float soft,
                   float bed,vec3 eye,out float sky_){
    vec4 found=vec4(0.,0.,1.,0.);
    sky_=1.;
    if(density<=0.)return found;
    vec2 base=floor(q/size-.5);
    float nearest=-1.;
    for(int j=0;j<2;j++)for(int i=0;i<2;i++){
      vec2 cell=base+vec2(float(i),float(j));
      vec4 r=aerieCoverCell(cell+salt);
      if(r.w>=density)continue;
      vec2 rel=q-(cell+.34+.32*r.xy)*size;
      float key=fract(r.x*13.7+r.y*7.9+r.z*3.1);
      float radius=size*(.055+.13*r.z*r.z);
      if(dot(rel,rel)>radius*radius*12.)continue;
      float co=cos(6.2832*key),si=sin(6.2832*key),long_=1.1+(size>2.?.3:.6)*fract(key*9.1);
      mat2 turn=mat2(co,-si,si,co);
      vec2 local=turn*rel;local.y*=long_;
      float tall=radius*(.4+.45*fract(key*5.3)+(size>2.?.2:0.));
      vec2 toEye=turn*eye.xz,toSun=turn*sunward;toEye.y*=long_;toSun.y*=long_;
      float reach,unused;
      float e=clamp(1.6*soft/radius,.05,1.2);
      // a grazing view or a low sun may not stretch a stone past its cells
      float climb=max(eye.y,.8*tall/radius),fall=max(rise,.55*tall/radius);
      vec2 u=local/radius;
      float shape=radius*aerieLump(aeriePast(u,toEye/radius,climb/tall),r);
      float body=1.-smoothstep(-e,e,aerieDome(local/shape,toEye/shape,climb/tall,reach));
      float shade_=radius*aerieLump(aeriePast(u,toSun/radius,fall/tall),r);
      float cast_=1.-smoothstep(-e,e,aerieDome(local/shade_,toSun/shade_,fall/tall,unused));
      float d2=dot(local,local)/(radius*radius);
      float seat=1.-smoothstep(.9,2.+e,d2);
      found.y=max(found.y,max(cast_,.45*seat));
      // grit and soil lap over the low flank, so the stone sits in the ground
      float high_=reach*climb/tall;
      body*=mix(smoothstep(-.1,.1,high_+.55*(1.-min(1.,d2))-(bed-.42)*(size>2.?.5:1.1)),1.,smoothstep(.15,.5,soft/radius));
      // of two stones on one ray the taller face is the nearer
      float depth=reach+body;
      if(body>.001&&depth>nearest){
        nearest=depth;
        found.x=max(found.x,body);
        vec2 hit=rel+eye.xz*reach;
        float up=min(1.,reach*climb/tall);
        vec2 slab=(turn*hit)/radius*1.7+r.xy*7.+up;
        slab+=vec2(aerieCoverNoise(slab*1.7),aerieCoverNoise(slab*1.7+9.))*.6;
        vec2 facet=aerieCoverCell(floor(slab)+floor(r.zw*97.)).xy-.5;
        vec2 lean=hit/(radius*radius)*tall+facet*(size>2.?.6:.9)*(1.-smoothstep(.1,.4,soft/radius));
        vec3 n=normalize(vec3(lean.x,up+.12,lean.y));
        found.z=min(2.,max(0.,dot(n,sun))/max(.25,sun.y));
        // the flanks see less sky than the crown
        sky_=.75+.6*sqrt(up);
        found.w=key;
      }
    }
    found.y*=1.-found.x;
    return found;
  }
  // Grass tussocks, cushion plants and low shrubs: open domes of leaves that
  // stand up from the soil. x: cover, y: shadow, z: light, w: tone.
  vec4 aerieTufts(vec2 q,float size,float density,float salt,vec3 sun,vec2 sunward,float rise,float soft,
                  float blades,vec3 eye){
    vec4 found=vec4(0.,0.,1.,0.);
    if(density<=0.)return found;
    vec2 base=floor(q/size-.5);
    float nearest=-1.;
    for(int j=0;j<2;j++)for(int i=0;i<2;i++){
      vec2 cell=base+vec2(float(i),float(j));
      vec4 r=aerieCoverCell(cell+salt);
      if(r.w>=density)continue;
      vec2 rel=q-(cell+.34+.32*r.xy)*size;
      float radius=size*(.07+.15*r.z*r.z);
      if(dot(rel,rel)>radius*radius*12.)continue;
      float tall=radius*mix(.6,1.15,blades)*(.6+.8*fract(r.x*7.7+r.y));
      float reach,unused;
      float e=clamp(1.6*soft/radius+.35*blades,.05,1.2);
      float climb=max(eye.y,.7*tall/radius),fall=max(rise,.55*tall/radius);
      vec2 past=aeriePast(rel/radius,eye.xz/radius,climb/tall);
      float spikes=aerieCoverNoise(past/max(length(past),.0001)*(3.+5.*blades)+r.zw*19.);
      spikes=mix(.5,spikes,1.-smoothstep(.1,.45,soft/radius));
      float lumpy=radius*(.6+.8*spikes)*(.85+.3*aerieCoverNoise(past*2.3+r.xy*7.));
      float body=1.-smoothstep(-e,e*.6,aerieDome(rel/lumpy,eye.xz/lumpy,climb/tall,reach));
      float cast_=1.-smoothstep(-e,e,aerieDome(rel/lumpy,sunward/lumpy,fall/tall,unused));
      float len=length(rel)/lumpy;
      found.y=max(found.y,max(cast_*(1.-.3*blades),.4*(1.-smoothstep(.7,1.7,len))));
      if(body<=.001)continue;
      vec2 hit=rel+eye.xz*reach;
      float up=min(1.,reach*climb/tall);
      vec2 way=hit/max(length(hit),.0001);
      float spoke=aerieCoverNoise(way*(6.+14.*blades)+r.xy*41.+vec2(up*2.,length(hit)/radius*1.6));
      float fine=1.-smoothstep(.04,.15,soft/radius);
      spoke=mix(.5,spoke,fine);
      // gaps between the leaves, widest at the rim
      float leaves=aerieCoverNoise(vec2(dot(hit,vec2(1.,.7)),up*tall*2.+dot(hit,vec2(-.7,1.)))/radius*6.5+r.zw*7.);
      leaves=mix(.5,leaves,fine);
      body*=mix(1.,smoothstep(.3,.66,.55*spoke+.45*leaves+.28*(1.-min(1.,len))),(.55+.45*blades)*fine);
      float depth=reach+body;
      if(body>found.x*.6&&depth>nearest){
        nearest=depth;
        vec3 n=normalize(vec3(hit.x/radius,up*radius/tall+.35,hit.y/radius));
        found.z=min(2.,max(0.,dot(n,sun))/max(.25,sun.y))*(1.+(spoke-.5)*1.3*blades+(leaves-.5)*.9)*mix(.55,1.2,up);
        found.w=fract(r.x*5.7+r.y*11.3)+(spoke-.5)*.3;
      }
      found.x=max(found.x,body);
    }
    found.y*=1.-found.x;
    return found;
  }
  // Fallen twigs and branches. x: cover, y: shadow, z: light, w: tone.
  vec4 aerieTwigs(vec2 q,float size,float density,float thick,vec3 sun,vec2 sunward,float rise,float soft){
    vec4 found=vec4(0.,0.,1.,0.);
    if(density<=0.)return found;
    vec2 base=floor(q/size-.5);
    for(int j=0;j<2;j++)for(int i=0;i<2;i++){
      vec2 cell=base+vec2(float(i),float(j));
      vec4 r=aerieCoverCell(cell+271.);
      if(r.w>=density)continue;
      vec2 rel=q-(cell+.36+.28*r.xy)*size;
      float a=6.2832*r.z,half_=size*(.1+.22*fract(r.x*17.));
      vec2 axis=vec2(cos(a),sin(a)),side=vec2(-axis.y,axis.x);
      float t=dot(rel,axis),wide=thick*(.35+.65*fract(r.y*23.));
      if(abs(t)>half_+.2)continue;
      // a crooked stem, thinner toward its tip
      float bend=(aerieCoverNoise(vec2(t/size*5.+r.x*31.,r.y*7.))-.5)*thick*2.2+(fract(r.x*7.3)-.5)*.5*abs(t);
      float over=dot(rel,side)-bend,end=max(0.,abs(t)-half_);
      // knots and broken bark along the stem
      wide*=(.75+.25*clamp(-t/half_,-1.,1.))*(.7+.6*aerieCoverNoise(vec2(t/thick*.7,r.x*19.)));
      float dist=length(vec2(over,end));
      float body=1.-smoothstep(wide-soft,wide+soft,dist);
      float lift=dot(sunward,side)*min(1.4*wide/rise,3.*wide);
      float cast_=1.-smoothstep(wide-soft,wide+1.5*soft,length(vec2(over+lift,end)));
      found.y=max(found.y,cast_);
      if(body>found.x){
        found.x=body;
        float across=clamp(over/wide,-1.,1.);
        vec3 n=normalize(vec3(side.x*across,sqrt(1.-across*across)+.15,side.y*across));
        found.z=min(2.,max(0.,dot(n,sun))/max(.25,sun.y));
        found.w=fract(r.x*3.3+r.y*9.1);
      }
    }
    found.y*=1.-found.x;
    return found;
  }
  // albedo: lit linear colour from the survey. canopy: share under trees.
  // shore: beach and bar material. beam: share of the direct sun arriving.
  vec3 aerieGroundCover(vec2 xz,vec2 fx,vec2 fy,vec3 albedo,vec3 sun,float canopy,float shore,
                        float beam,float span,float strength,vec3 eye){
    if(strength<.01||span>.9)return albedo;
    float high=max(albedo.r,max(albedo.g,albedo.b)),low=min(albedo.r,min(albedo.g,albedo.b));
    // Snow grows and sheds nothing.
    strength*=1.-smoothstep(.48,.72,low)*(1.-smoothstep(.10,.28,(high-low)/max(high,.001)));
    float value=max(.004,aerieSoilLum(albedo));
    vec3 seen=pow(max(albedo,vec3(0.)),vec3(1./2.2));
    float top=max(seen.r,max(seen.g,seen.b)),chroma=(top-min(seen.r,min(seen.g,seen.b)))/max(top,.001);
    float green=smoothstep(-.16,.03,(seen.g-seen.r)/max(seen.g,.001))*smoothstep(.10,.24,chroma);
    float grey=1.-smoothstep(.12,.27,chroma);
    vec2 sunward=sun.xz/max(.001,length(sun.xz));
    float busy=span*max(aerieCoverBias,1.);
    float rise=max(.12,sun.y/max(.001,length(sun.xz)));
    float direct=.62*clamp(beam,0.,1.)*smoothstep(.0,.14,sun.y);
    // Uneven growth and drainage set the kind of ground, patch by patch.
    float m1=aerieCoverNoise(xz*.41),m2=aerieCoverNoise(xz.yx*.53+19.3),m3=aerieCoverNoise(xz*1.7+41.);
    vec2 wander=vec2(aerieCoverNoise(xz*1.9),aerieCoverNoise(xz*1.9+31.7))-.5;
    float ragged=aerieFine(xz+.47,6.3,span)*.6+aerieFine(xz,19.,span)*.4-.5;
    float woods=smoothstep(.45,.55,canopy+(m2-.5)*.5+(m3-.5)*.25+ragged*.35);
    float loose=smoothstep(.44,.56,max(grey,shore)+(m1-.5)*.75+(m3-.5)*.3+ragged*.5);
    float sward=smoothstep(.44,.56,green+(m2-.5)*.7+(m3-.5)*.3+ragged*.45);
    #ifdef AERIE_COVER_HEATH
      float heath=(1.-woods)*(1.-loose);
    #elif defined(AERIE_COVER_COAST)
      // Crowberry and moss in ragged patches, grass and stone between.
      float heath=(1.-woods)*(1.-loose)*smoothstep(.46,.54,aerieCoverNoise(xz*.17+23.)+(m3-.5)*.35+ragged*.3);
    #else
      float heath=0.;
    #endif
    loose*=1.-woods;
    float turf=(1.-woods)*(1.-loose)*sward*(1.-heath);
    float steppe=max(0.,1.-woods-loose-turf-heath);

    // Base soil, the growth over it, and how much of it the growth covers.
    float kind=aerieCoverNoise(xz*2.9+7.1);
    float soilA=15.,metresA=2.1,reliefA=.04,ownA=.6;
    float soilB=11.,metresB=1.9,reliefB=.08,ownB=.22,cover=.84;
    if(woods>.5){soilA=14.;metresA=2.4;reliefA=.045;ownA=.32;soilB=0.;metresB=3.4;reliefB=.06;ownB=.22;cover=.3;}
    else if(loose>.5){soilA=9.;metresA=1.7;reliefA=.05;ownA=.45;soilB=15.;metresB=2.6;reliefB=.03;ownB=.3;cover=.3+.25*(m1-.5)-.2*shore;}
    else if(heath>.5){soilA=15.;metresA=2.;reliefA=.04;ownA=.45;soilB=11.;metresB=1.6;reliefB=.1;ownB=.3;cover=.72;}
    else if(steppe>turf){soilA=6.;metresA=2.3;reliefA=.035;ownA=.22;soilB=12.;metresB=1.8;reliefB=.08;ownB=.18;cover=.5;}

    vec3 colour=albedo;
    float bed=.45;
    // Broader clods, outcrops and hollows that still read from forty metres up.
    float far_=1.-smoothstep(.3,.85,span);
    #ifdef AERIE_COVER_LIGHT
      far_=0.;
    #endif
    if(far_>.01){
      float a=.7;
      mat2 turn=mat2(cos(a),sin(a),-sin(a),cos(a));
      float tile=woods>.5?14.:loose>.5?9.:6.;
      // half a mip soft: this layer is seen small and must hold still
      vec4 broad=aerieSoilAt(tile,turn*(xz+wander*3.)/11.3,turn*fx/8.,turn*fy/8.);
      if(broad.r>=0.){
        float l=clamp(aerieSoilLum(broad.rgb)/aerieSoilLum(aerieSoilMean(tile)),.4,1.9);
        colour*=mix(1.,pow(l,.6)*(1.+(broad.a-.5)*.3),.5*far_);
      }
    }
    float near_=1.-smoothstep(.09,.2,span);
    if(near_>.01){
      // Growth thins and thickens over a few metres; soil shows in the gaps.
      float thick=aerieCoverNoise(xz*.83+5.)*.5+aerieCoverNoise(xz*2.3+13.)*.33+aerieFine(xz,6.1,span)*.17;
      float margin=cover+(green-.5)*.12*turf-thick+(.5-cover)*.2;
      vec4 base=vec4(1.,1.,1.,.5),grown=vec4(1.,1.,1.,.5);
      float lightA=0.,lightB=0.,seam=.09;
      #ifdef AERIE_COVER_LIGHT
        seam=.015;
      #endif
      if(margin<seam)aerieSoil(soilA,metresA,reliefA,xz,fx,fy,span,sunward,rise,base,lightA);
      if(margin>-seam)aerieSoil(soilB,metresB,reliefB,xz,fx,fy,span,sunward,rise,grown,lightB);
      // edges soften as they shrink, or a height full of them reads as splatter
      float edge_=max(.001,min(seam,.03+.9*span));
      float over=smoothstep(-edge_,edge_,margin+(grown.a-base.a)*.12*step(abs(margin),seam));
      vec4 soil=mix(base,grown,over);
      // without scans the survey colour stands as it is
      float scanned=step(0.,soil.a);
      bed=mix(.45,soil.a,near_*scanned);
      float own=mix(ownA,ownB,over),tile=over>.5?soilB:soilA;
      vec3 mean=aerieSoilMean(tile);
      // Survey colour carries the hue; a share of the scan's own colour shows
      // brown earth, grey pebbles and fresh growth as different materials.
      // herb and dead leaf scans are harsher than the shaded ground they show
      float l=pow(clamp(aerieSoilLum(soil.rgb*mean)/aerieSoilLum(mean),.12,2.6),(tile>10.&&tile<12.)||tile>13.5&&tile<14.5?.78:1.);
      vec3 detail=value*mix(albedo/value*l,soil.rgb*mean/aerieSoilLum(mean),own);
      detail*=1.+direct*mix(lightA,lightB,over);
      detail*=.86+.28*soil.a;
      // Bare soil lies a little lower and darker than what grows on it.
      detail*=mix(1.,mix(.83,1.05,over),(1.-loose)*(1.-woods));
      colour*=mix(vec3(1.),detail/albedo.rgb,near_*scanned*step(.001,low));
    }

    float soft=max(.75*span,.002);
    vec2 q=xz+wander*.22;
    vec3 warm=albedo/value;
    // Lichen rosettes and pale moss on dry heath and bare ground.
    float crust=(.9*heath+.25*loose+.2*turf)*(1.-smoothstep(.08,.3,span));
    #ifdef AERIE_COVER_COAST
      crust*=.3;
    #endif
    if(crust>.01){
      float spot=aerieCoverNoise(q*2.6)*.5+aerieFine(q+.33,9.,span)*.3+aerieFine(q,31.,span)*.2;
      float lichen=smoothstep(.61,.72,spot+(m1-.5)*.12);
      vec3 pale=vec3(aerieSoilLum(colour)*.65+value*.35)*vec3(1.6,1.68,1.4)*(.7+.6*aerieFine(q,47.,span));
      colour=mix(colour,pale,lichen*crust*.8);
    }
    // Dry stems, needles and bits of leaf finer than the scans.
    float crumb=1.-smoothstep(.006,.018,span);
    #ifndef AERIE_COVER_LIGHT
    if(crumb>.01){
      vec2 lay=wander.x>0.?vec2(.83*q.x+.56*q.y,.83*q.y-.56*q.x):vec2(.34*q.x-.94*q.y,.34*q.y+.94*q.x);
      vec2 st=(lay+.12*vec2(m3,kind))*vec2(14.,58.);
      float blade=aerieCoverNoise(st),grain=aerieCoverNoise(q*47.);
      colour*=1.+crumb*((blade-.5)*.34*(1.-loose)+(grain-.5)*.3);
    }
    #endif
    #if defined(AERIE_COVER_COAST)&&!defined(AERIE_COVER_LIGHT)
    // Short sward on the open turf: tufts a hand high, thinning raggedly into soil.
    float pile=(turf+.7*heath)*(1.-smoothstep(.018,.055,span));
    if(pile>.01){
      vec2 nap=wander.y>0.?vec2(.96*q.x+.28*q.y,.96*q.y-.28*q.x):vec2(.55*q.x-.83*q.y,.55*q.y+.83*q.x);
      float leaf=aerieCoverNoise(nap*vec2(36.,19.)),tuft=aerieCoverNoise(q*8.3+3.);
      float thin=smoothstep(.30,.62,aerieCoverNoise(q*1.7+27.)+(tuft-.5)*.7);
      colour*=1.+pile*thin*((leaf-.5)*.80+(tuft-.5)*.55);
      colour*=mix(vec3(1.),vec3(1.04,1.07,.84),pile*thin*smoothstep(.45,.75,leaf));
      // soil shows between the tufts
      colour*=1.-.22*pile*(1.-thin);
    }
    #endif

    // Tussocks and cushions stand proud of the soil, with low shrubs among them.
    // Sage and dwarf birch still read from forty metres up.
    float tussock=(.62*steppe+.34*turf+.55*heath+.12*woods)*(.45+1.1*m1);
    float shrubs=(.34*steppe+.07*turf+.4*heath+.14*woods)*smoothstep(.3,.75,aerieCoverNoise(xz*.11+71.));
    for(int k=0;k<2;k++){
      float grow=1.-(k==0?smoothstep(.035,.11,busy):smoothstep(.13,.42,busy));
      float thick_=k==0?tussock:shrubs;
      if(grow<=.01||thick_<=.02)continue;
      float cushion=heath>.5&&k==0?1.:0.;
      vec4 tuft=aerieTufts(q,k==0?.55:3.1,thick_,k==0?113.:409.,sun,sunward,rise,soft,
                           k==0?1.-.8*cushion:.35,eye);
      vec3 leaf=steppe>turf?mix(vec3(.68,.68,.56),vec3(1.3,1.24,1.02),tuft.w):
                mix(vec3(.55,.74,.45),vec3(1.2,1.18,.75),tuft.w*tuft.w);
      float grey_=steppe>turf?.3:0.;
      if(cushion>.5)leaf=mix(vec3(.5,.66,.45),vec3(1.12,.86,.6),smoothstep(.55,.95,tuft.w));
      #ifdef AERIE_COVER_COAST
        // near-black crowberry up to straw-green moss hummocks
        if(cushion>.5)leaf=mix(vec3(.48,.55,.32),vec3(1.35,1.15,.52),smoothstep(.4,.85,tuft.w));
      #endif
      if(k==1){
        // shrubs are darker than the ground between them; sage is grey green
        leaf=steppe>turf?mix(vec3(.55,.66,.55),vec3(.9,.96,.82),tuft.w):mix(vec3(.36,.52,.3),vec3(.82,.72,.42),tuft.w*tuft.w);
        grey_=.55;
      }
      if(woods>.5)leaf=vec3(.6,1.,.4);
      // leaves keep the grain of the ground they are photographed over
      float under_=clamp(aerieSoilLum(colour)/value,.4,1.9);
      vec3 crown=value*mix(warm,vec3(1.),grey_)*leaf*(1.-direct+direct*tuft.z)*mix(1.,under_,.35+.3*cushion)*
                 (.75+.5*aerieFine(q,k==0?19.:8.,span))*(crumb>.01?.75+.5*aerieCoverNoise(q*57.):1.);
      colour*=1.-tuft.y*(.2+.45*direct)*grow;
      colour=mix(colour,crown,tuft.x*.94*grow);
    }

    // Stones: rare boulders, cobbles and pebbles, each seated in the soil.
    float boulders=(.24*loose+.1*turf+.16*heath+.09*steppe+.05*woods)*(.2+1.6*m2);
    float cobbles=.62*loose+.14*turf+.2*heath+.24*steppe+.05*woods;
    float pebbles=.8*loose+.14*turf+.18*heath+.5*steppe+.08*woods;
    float drift=aerieCoverNoise(xz*.23+51.);
    cobbles*=.08+1.85*smoothstep(.25,.75,m1*.5+drift*.5);
    pebbles*=.1+1.8*smoothstep(.3,.7,m3*.5+drift*.5);
    #ifdef AERIE_COVER_BUILT
      // Paved ground is a flat neutral grey.
      float paved=smoothstep(.06,.15,chroma);boulders*=paved;cobbles*=paved;pebbles*=paved;
    #endif
    for(int k=0;k<3;k++){
      float size=k==0?3.9:k==1?1.15:.31;
      float fade=1.-(k==0?smoothstep(.16,.5,busy):k==1?smoothstep(.045,.13,busy):smoothstep(.013,.034,busy));
      #ifdef AERIE_COVER_LIGHT
      if(k==2)continue;
      #endif
      if(fade<=.01)continue;
      float skylit;
      // boulders keep their own shape: no domain warp, which folds anything this large
      vec4 stone=aerieStones(k==0?xz:q,size,k==0?boulders:k==1?cobbles:pebbles,float(k)*71.,sun,sunward,rise,soft,bed,eye,skylit);
      colour*=1.-stone.y*(.2+.55*direct)*fade;
      if(stone.x<=.001)continue;
      // Rock has its own mineral colour, warm or cool, paler than the soil.
      float tone=fract(stone.w*3.7);
      vec3 mineral=mix(vec3(1.13,.99,.84),vec3(.93,1.,1.1),fract(stone.w*11.));
      mineral=mix(mineral,warm,.42);
      float across=k==0?2.6:.8,grain=1.;
      #ifndef AERIE_COVER_LIGHT
        vec4 face=aerieSoilAt(1.,q/across+stone.w*5.,fx/across,fy/across);
        if(face.r>=0.)grain=clamp(aerieSoilLum(face.rgb)/.095,.35,2.1)*(.82+.36*face.a);
      #endif
      float mottle=aerieFine(q+stone.w*.7,k==0?5.:17.,span)*.65+aerieFine(q,k==0?19.:53.,span)*.35;
      vec3 rock=value*mineral*mix(.72,1.6,tone*tone)*(.72+.56*mottle)*mix(1.,grain,.65);
      // grey green lichen on the older faces
      float old=step(.68,fract(stone.w*17.))*smoothstep(.5,.78,aerieCoverNoise(q*(k==0?3.3:11.)+stone.w*31.)*.7+mottle*.3);
      rock=mix(rock,value*vec3(1.4,1.48,1.12),old*.5*(1.-woods));
      if(woods>.5)rock=mix(rock,value*vec3(.75,1.,.35)*(.4+1.2*aerieFine(q,29.,span)),
                           smoothstep(.5,.72,aerieCoverNoise(q*4.3+stone.w*7.)+(aerieFine(q,13.,span)-.5)*.5)*.8);
      rock*=(1.-direct)*1.1*skylit+direct*stone.z;
      colour=mix(colour,rock,stone.x*fade);
    }

    // Fallen wood on the forest floor, with the odd branch in scrub.
    float deadwood=1.-smoothstep(.02,.07,busy);
    if(deadwood>.01&&woods+heath>.01){
      vec4 twig=aerieTwigs(q,1.05,.75*woods+.12*heath,.017,sun,sunward,rise,soft);
      colour*=1.-twig.y*(.25+.45*direct)*deadwood;
      colour=mix(colour,value*mix(vec3(1.2,.74,.42),vec3(2.7,2.,1.3),twig.w*twig.w)*(1.-direct+direct*twig.z)*(.45+1.1*aerieFine(q,43.,span)),twig.x*deadwood);
    }
    float logs=1.-smoothstep(.09,.24,busy);
    if(logs>.01&&woods>.01){
      vec4 bole=aerieTwigs(xz+wander*.12,6.5,.42*woods,.13,sun,sunward,rise,soft);
      colour*=1.-bole.y*(.3+.45*direct)*logs;
      float bark=.65+.7*aerieFine(q,13.,span)*logs;
      vec3 wood=mix(value*mix(vec3(.75,.6,.48),vec3(1.7,1.62,1.5),bole.w),value*vec3(.55,.9,.28),
                    smoothstep(.5,.68,aerieCoverNoise(q*3.1))*.75);
      colour=mix(colour,wood*bark*(1.-direct+direct*bole.z),bole.x*logs);
    }
    // Gaps and cast shadows take light the survey had already averaged in.
    colour*=1.+near_*(.11+.07*steppe);
    return mix(albedo,clamp(colour,albedo*.12,max(albedo,vec3(value))*3.2),strength);
  }
  #ifdef AERIE_MID
  // A layer that repaints its pixels afterwards holds the cover back until then.
  float aerieCoverShare=1.;
  // Between the small scans near the eye and the metre pixels of the survey
  // lies most of what a low eagle sees: clumps, stones and bare patches from a
  // hand to some metres across. Photographed ground laid at those sizes carries
  // it, and the mip levels settle it to its mean with distance.
  // rgb: colour over the tile's mean. a: height above the ground toward the sun.
  // Linear means measured from the atlas as these tile numbers read it.
  vec3 aerieMidMean(float tile){
    if(tile<1.)return vec3(.157,.102,.021);   // moss and soil
    if(tile<3.)return vec3(.055,.108,.006);   // tufted grass
    if(tile<5.)return vec3(.139,.099,.018);   // mossy blotches
    if(tile<6.)return vec3(.176,.117,.083);   // brown rubble
    if(tile<9.)return vec3(.249,.145,.064);   // earth with pebbles
    if(tile<13.)return vec3(.248,.224,.185);  // grey pebbles
    return vec3(.091,.069,.042);              // dark stony soil
  }
  vec4 aerieMidTile(float tile,vec2 uv,vec2 dx,vec2 dy,float salt,vec2 toSun){
    float k=aerieCoverNoise(uv*1.15+salt)*6.,i=floor(k),f=smoothstep(.34,.66,k-i);
    vec2 shift=aerieCoverCell(vec2(i,salt+3.)).xy*2.;
    vec4 s=aerieSoilAt(tile,uv+shift,dx,dy);
    if(s.r<0.)return vec4(1.,1.,1.,0.);
    if(f>.001){
      vec2 other=aerieCoverCell(vec2(i+1.,salt+3.)).xy*2.;
      vec4 t=aerieSoilAt(tile,uv+other,dx,dy);
      float w=clamp((f-.5)*2.+.5+(t.a-s.a)*2.*f*(1.-f),0.,1.);
      s=mix(s,t,w);
      if(w>.5)shift=other;
    }
    float toward=aerieSoilAt(tile,uv+shift+toSun,dx,dy).a;
    return vec4(s.rgb/aerieMidMean(tile),s.a-toward);
  }
  // albedo: linear colour. eligibility: dry open ground. canopy: share under
  // trees. beam: share of the direct sun arriving.
  vec3 aerieMidGround(vec3 albedo,vec3 p,vec3 n,vec3 sun,float eligibility,float canopy,float beam){
    vec3 dpx=dFdx(p),dpy=dFdy(p);
    float high=max(albedo.r,max(albedo.g,albedo.b)),low=min(albedo.r,min(albedo.g,albedo.b));
    float strength=eligibility*smoothstep(.45,.64,n.y)*
      (1.-smoothstep(.45,.68,low)*(1.-smoothstep(.10,.28,(high-low)/max(high,.001))));
    if(strength<.01)return albedo;
    // A steep bank takes the picture from its side, so nothing drags downhill.
    vec2 at=p.xz,fx=dpx.xz,fy=dpy.xz;
    if(n.y<.68+.16*(aerieCoverNoise(p.xz*.31)-.5)){
      if(abs(n.x)>abs(n.z)){at=p.zy;fx=dpx.zy;fy=dpy.zy;}else{at=p.xy;fx=dpx.xy;fy=dpy.xy;}
    }
    float span=max(sqrt(abs(fx.x*fy.y-fx.y*fy.x)),.25*max(length(fx),length(fy)));
    float nearW=1.-smoothstep(.2,.65,span),farW=1.-smoothstep(.8,2.6,span);
    if(farW<.002)return albedo;
    vec3 seen=pow(max(albedo,vec3(0.)),vec3(1./2.2));
    float top=max(seen.r,max(seen.g,seen.b)),chroma=(top-min(seen.r,min(seen.g,seen.b)))/max(top,.001);
    float m=aerieCoverNoise(at*.13+4.),m2=aerieCoverNoise(at*.31+9.);
    float green=smoothstep(-.16,.03,(seen.g-seen.r)/max(seen.g,.001))*smoothstep(.10,.24,chroma)+(m-.5)*.6;
    float grey=1.-smoothstep(.12,.27,chroma)+(m2-.5)*.6;
    float tileA=6.,tileB=5.;
    if(canopy+(m2-.5)*.4>.55){tileA=15.;tileB=2.;}
    else if(green>.5){tileA=0.;tileB=4.;}
    else if(grey>.5){tileA=9.;tileB=5.;}
    vec2 sunward=sun.xz/max(.001,length(sun.xz));
    float lit=.25+.75*clamp(beam,0.,1.)*smoothstep(.0,.14,sun.y);
    vec3 gain=vec3(1.);
    for(int k=0;k<2;k++){
      float w=(k==0?nearW:farW*.85)*strength;
      if(w<.002)continue;
      float metres=k==0?7.3:31.,angle=k==0?.7:2.3;
      mat2 turn=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
      vec4 s=aerieMidTile(k==0?tileA:tileB,turn*at/metres,turn*fx/metres,turn*fy/metres,k==0?13.:71.,turn*sunward*.022);
      float l=clamp(aerieSoilLum(s.rgb),.25,2.4);
      // Smooth bare rock has little grain of its own and takes it harder.
      #ifdef AERIE_MID_BOLD
        vec3 one=mix(vec3(1.),clamp(s.rgb/l,.6,1.5),.45)*pow(l,1.3)*clamp(1.+2.3*s.a*lit,.55,1.5);
      #else
        vec3 one=mix(vec3(1.),clamp(s.rgb/l,.6,1.5),.45)*pow(l,k==0?.85:1.)*clamp(1.+1.7*s.a*lit,.62,1.4);
      #endif
      gain*=mix(vec3(1.),one,w);
    }
    return albedo*clamp(gain,.32,1.9);
  }
  #endif
  // Plants and pebbles sit on dry, gently sloped ground near the eye. Every
  // ground layer calls this with world metres, so their details coincide.
  vec3 aerieCoveredGround(vec3 albedo,vec3 p,vec3 n,vec3 sun,float eligibility,float canopy,float shore,float beam){
    #ifdef AERIE_MID
      eligibility*=aerieCoverShare;
      albedo=aerieMidGround(albedo,p,n,sun,eligibility,canopy,beam);
    #endif
    vec2 fx=dFdx(p.xz),fy=dFdy(p.xz);
    // Grazing views stretch a pixel along one axis. Keep some of the detail.
    float span=max(sqrt(abs(fx.x*fy.y-fx.y*fy.x)),.3*max(length(fx),length(fy)));
    float near=eligibility*(1.-smoothstep(170.,300.,distance(p,cameraPosition)))*smoothstep(.58,.84,n.y);
    // how steeply the camera looks down on this slope
    vec3 view=normalize(cameraPosition-p);
    float above=dot(view,n),climb=clamp(above/sqrt(max(.001,1.-above*above)),.1,20.);
    vec3 eye=vec3(view.x,0.,view.z)/max(.001,length(view.xz));
    eye.y=climb;
    return aerieGroundCover(p.xz,fx,fy,albedo,sun,canopy,shore,beam,span,near,eye);
  }
  vec3 aerieCoveredGround(vec3 albedo,vec3 p,vec3 n,vec3 sun,float eligibility){
    return aerieCoveredGround(albedo,p,n,sun,eligibility,0.,0.,1.);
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
