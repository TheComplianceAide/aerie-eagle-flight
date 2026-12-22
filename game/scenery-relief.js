// Local light is stored with the existing material sheet. Keep the same sample
// coordinates on the terrain, on a fitted ledge, and in every reflected view.
window.aerieSceneryRelief=(()=>{
  const fieldSource=`
    uniform vec4 standFieldBounds,standFieldUV;
    vec4 localStandField(vec2 p,out float weight){
      vec2 st=(p-standFieldBounds.xy)*standFieldBounds.z;
      vec2 edge=min(st,1.-st);
      weight=standFieldBounds.w*standFieldUV.w*smoothstep(.025,.155,min(edge.x,edge.y));
      if(weight<.001)return vec4(0.,0.,.5,0.);
      return texture2D(approachGround,standFieldUV.xy+clamp(st,0.,1.)*standFieldUV.z);
    }
    float standShadowStrength(){
      #ifdef AERIE_CLOUD_SHADE
        return 1.-.89*smoothstep(.0,.64,AERIE_CLOUD_SHADE);
      #else
        return 1.;
      #endif
    }
    vec3 standGroundLight(vec3 color,vec3 point){
      float w;vec4 f=localStandField(point.xz,w);
      // Cool skylight in the projected crown. Preserve warm gaps between trees.
      vec3 shadow=mix(vec3(1.),vec3(.21,.32,.48),standShadowStrength()*smoothstep(.08,.91,f.r));
      return color*mix(vec3(1.),shadow*(1.-.30*f.g-.42*f.g*f.g),w);
    }`;
  function terrain(region){
    const sandstone=region==='canyon',thermal=region==='yellowstone',coast=['lofoten','acadia','alaska','swiss','crater'].includes(region);
    return `
      vec3 ledgePlane(vec2 uv,vec2 dir,vec2 eye){
        vec2 q=uv*${sandstone?'.047':'.068'};
        vec4 macro=approachTex(q,0.);
        vec4 face=approachTex(q+eye*(macro.a-.48)*.11,0.);
        float difference=face.a-approachTex(q+dir*.025,0.).a;
        return vec3(macro.a,face.a,clamp(1.+2.15*difference,.55,1.49)*
                    clamp(.74+.66*dot(face.rgb,vec3(.26,.59,.15)),.68,1.27));
      }
      vec3 landformRelief(vec3 base,vec3 p,vec3 n,vec3 sun,float trees,float wall,float woody,float protect,float d){
        float weight;vec4 field=localStandField(p.xz,weight);
        float near=1.-smoothstep(680.,2000.,d);
        if(approachStrength<.01||near<.001||protect<.01)return base;
        float shore=(1.-smoothstep(2.,45.,abs(field.b-.5)*192.))*weight;
        float cliff=smoothstep(.15,.76,1.-n.y);
        float dry=(1.-smoothstep(.17,.63,woody))*(1.-trees);
        float rock=clamp(max(wall*.72,cliff)+dry*${sandstone?'.93':thermal?'.48':'.37'}+shore*${coast?'.43':'.16'},0.,1.);
        vec3 result=base;
        if(rock>.055){
          vec3 w=stoneWeights(n);
          vec3 eye=(cameraPosition-p)/max(1.,d);
          vec3 item=w.x*ledgePlane(vec2(p.z,-p.y),vec2(sun.z,-sun.y),vec2(eye.z,-eye.y))
                   +w.y*ledgePlane(p.xz,sun.xz,eye.xz)
                   +w.z*ledgePlane(-p.xy,-sun.xy,-eye.xy);
          float scale=item.z;
          ${sandstone?`
          float strata=p.y*.27+p.x*.007-p.z*.013+1.24*(item.x-.5);
          float ridge=sin(strata*6.28318)+.41*sin(strata*2.73+.6)+.25*sin(strata*12.56);
          float seam=1.-smoothstep(.055,.36+min(.28,fwidth(strata)),abs(ridge+.48));
          float lip=smoothstep(.16,.90,ridge);
          scale*=1.-.34*seam+.19*lip;
          result*=mix(vec3(1.),mix(vec3(.93,.80,.70),vec3(1.09,1.045,1.),lip),near*rock*.64);
          `:`
          float crack=1.-smoothstep(.07,.36,item.y);
          scale*=1.-.23*crack;
          `}
          result*=mix(1.,scale,near*rock*protect*.94);
        }
        float meadow=(1.-rock)*(1.-smoothstep(.22,.73,trees))*(1.-cliff);
        vec2 soil=mat2(.93,.368,-.368,.93)*p.xz;
        float sward=approachTex(soil*.055,2.).a;
        float tuft=approachTex((soil+vec2(sward*3.,0.))*vec2(.26,.089),1.).a;
        result*=mix(1.,.79+.36*sward+.17*(tuft-.5),meadow*near*protect*.81);
        float damp=shore*(1.-smoothstep(.6,5.,max(0.,p.y-landscapeLevel)));
        result*=mix(vec3(1.),vec3(.62,.73,.77),damp*protect*near*.8);
        // WorldCover developed cells are wider than a street. Confine the
        // aggregate response to neutral, open ground on the dry side.
        float built=weight*field.a*(1.-smoothstep(.464,.496,field.b));
        float paved=built*smoothstep(.83,.985,n.y)*(1.-smoothstep(.16,.68,max(trees,woody)));
        paved*=1.-smoothstep(115.,295.,d);
        if(paved>.012){
          vec4 chips=approachTex(soil*.77,0.);
          vec4 weather=approachTex(mat2(.61,-.79,.79,.61)*p.xz*.092,0.);
          float grain=clamp((chips.a-.48)*1.06+(chips.g-.43)*.82+
                            (weather.a-.50)*.68+(weather.g-.43)*.81,-.54,.60);
          float y=dot(base,vec3(.23,.65,.12));
          float green=(base.g-.5*(base.r+base.b))/(y+.035);
          float plain=1.-smoothstep(.14,.41,abs(green));
          vec3 binder=mix(base,vec3(.94,.966,1.)*y,.24);
          result=mix(result,binder*(.72+grain),paved*plain*.88);
        }
        ${region==='swiss'?`
        // Continue the hotel court between the awnings and the banks
        // of surveyed parasols. Four courses of worn granite flags per
        // 1.6 m share the regional stone scan and follow the ground mesh.
        vec2 court=p.xz-vec2(-855.,399.);
        vec2 deck=mat2(.915,-.404,.404,.915)*court;
        float yard=1.-smoothstep(.0,.95,max(abs(deck.x)-11.4,abs(deck.y)-7.9));
        yard*=smoothstep(.64,.91,n.y)*(1.-smoothstep(128.,230.,d));
        vec2 flags=deck/vec2(.82,.4);
        vec2 fw=max(fwidth(flags),vec2(.002));
        flags.x+=.5*mod(floor(flags.y),2.);
        vec2 grout=1.-smoothstep(vec2(.004),.033+fw*.46,abs(fract(flags+.5)-.5));
        float mortar=max(grout.x*min(1.,.07/fw.x),grout.y*min(1.,.09/fw.y));
        vec4 tile=approachTex(soil*.31,0.);
        float variation=.81+.16*sin(dot(floor(flags),vec2(8.4,4.8)))+.49*tile.a-.41*mortar;
        float lum=dot(result,vec3(.24,.62,.14));
        result=mix(result,vec3(.87,.76,.61)*(.114+.57*lum)*variation,yard*.94);
        `:region==='labrador'?`
        // Rain-soaked moss and needle litter. Mixed rock granularity
        // reaches the trees, leaving the compacted camp path visible.
        float inland=smoothstep(.17,1.8,p.y-landscapeLevel);
        float forest=smoothstep(.013,.47,field.g+trees*.53);
        float understory=inland*smoothstep(.32,.81,n.y)*(1.-smoothstep(46.,176.,d));
        vec4 needles=approachTex(soil*.36,2.);
        vec4 bark=approachTex((soil+tuft*.46)*.16,0.);
        float patches=smoothstep(.33,.64,.43*tuft+.37*sward+.20*needles.a);
        vec3 mulch=mix(vec3(.108,.063,.029),vec3(.097,.137,.039),patches);
        float rough=clamp(.45+.97*needles.a+.85*(bark.g-.46),.21,1.67);
        result=mix(result,(.44*result+mulch*rough)*(.57+.73*sward),understory*forest*.89);
        `:''}
        return standGroundLight(result,p);
      }`;
  }
  // The compact tree line across Lake Gloriette projects individual
  // golden crowns into a few mirror texels. Broaden that distant lobe
  // just under one mip level, leaving close water unchanged.
  // Open-water scattering tints in linear light. Shallow margins retain
  // their own bottom colour, foam and shoreline reflections.
  const openWaterTint={
    alaska:'vec3(.018,.067,.073)',
    swiss:'vec3(.006,.090,.092)',
    crater:'vec3(.003,.016,.052)',
    dixville:'vec3(.012,.025,.019)',
    // Peat-brown water returns very little light, and none of it teal.
    labrador:'vec3(.0066,.0072,.0052)',
    lofoten:'vec3(.004,.036,.051)',
    surry:'vec3(.012,.021,.016)',
    moosehead:'vec3(.008,.024,.023)',
    winnipesaukee:'vec3(.007,.027,.036)'
  };
  const hasGlacialSilt=id=>id==='alaska'||id==='swiss';
  const makeWindSource=id=>`
    float surfaceNoise(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      vec3 j=fract(vec3(i.xyx)*vec3(.1031,.1030,.0973));
      j+=dot(j,j.yzx+19.19);float a=fract((j.x+j.y)*j.z);
      vec2 k=i+vec2(1.,0.);vec3 h=fract(vec3(k.xyx)*vec3(.1031,.1030,.0973));h+=dot(h,h.yzx+19.19);float b=fract((h.x+h.y)*h.z);
      k=i+vec2(0.,1.);h=fract(vec3(k.xyx)*vec3(.1031,.1030,.0973));h+=dot(h,h.yzx+19.19);float c=fract((h.x+h.y)*h.z);
      k=i+1.;h=fract(vec3(k.xyx)*vec3(.1031,.1030,.0973));h+=dot(h,h.yzx+19.19);float e=fract((h.x+h.y)*h.z);
      return mix(mix(a,b,f.x),mix(c,e,f.x),f.y);
    }
    uniform vec2 reachWind;
    uniform mat4 textureMatrix;
    uniform float coxClock;
    uniform vec3 coxSunColor;
    // The wind reaches a lake in slicks and cat's paws, tens to hundreds of
    // metres long and drawn out downwind. From height this is most of what
    // gives water its shape, so it outlasts the individual waves.
    float coxGustField(vec2 p,float t,float px){
      vec2 down=normalize(reachWind+vec2(.0001));
      vec2 q=vec2(dot(p,down)-1.8*t,dot(p,vec2(-down.y,down.x)));
      float broad=surfaceNoise(q*vec2(.0021,.0057));
      float middle=surfaceNoise(q*vec2(.0083,.022)+broad*2.3+vec2(7.1,3.3));
      float fine=surfaceNoise(q*vec2(.037,.089)+middle*1.9);
      float sum=.50*mix(broad,.5,smoothstep(60.,230.,px))+.34*mix(middle,.5,smoothstep(14.,48.,px))
        +.16*mix(fine,.5,smoothstep(2.5,11.,px));
      return smoothstep(.26,.74,sum);
    }
    // Smith's share of facets that neighbouring waves do not hide, for a ray
    // whose height above the level surface is y.
    float coxHidden(float y,float rough){
      float a=y/(rough*sqrt(max(.0001,1.-y*y)));
      return a<1.6?(1.-1.259*a+.396*a*a)/(3.535*a+2.181*a*a):0.;
    }
    // One facet to a cell. A share of the cells flash, each to its own beat.
    float coxFlash(vec2 g,float fill){
      g.x+=fract(floor(g.y)*.618);
      vec2 id=mod(floor(g),4096.),f=fract(g)-.5;
      vec3 h=fract(vec3(id.xyx)*vec3(.1031,.1030,.0973));
      h+=dot(h,h.yxz+33.33);h=fract((h.xxy+h.yzz)*h.zyx);
      float edge=.5+.5*cos(3.14159*fill);
      float beat=.5+.5*sin(6.28318*h.z+coxClock*(6.+10.*h.x));
      // Short level dashes of unequal size, not a field of equal dots.
      float spot=1.-smoothstep(.12,.3+.24*h.y,length((f-(h.xy-.5)*.4)*vec2(1.3,.75)));
      return spot*smoothstep(edge-.06,edge+.06,beat);
    }
    // A sun path is never a sheet of light: it is separate flashes, crowded
    // into fine grain far off and lone twinkles close by. The cells hold to
    // the water and grow with the pixel; the mean follows the Cox and Munk share.
    vec3 coxGlitter(float mean,vec3 eye,float range,vec3 sun){
      // Metres across a pixel. The derivative comes before the early return.
      float pix=range*.75*length(fwidth(eye));
      if(mean<.004)return vec3(0.);
      vec2 toward=normalize(sun.xz+vec2(.00001,0.));
      vec2 at=cameraPosition.xz-eye.xz*range;
      vec2 q=vec2(dot(at,toward)-.3*coxClock,dot(at,vec2(-toward.y,toward.x)));
      float level=max(0.,log2(pix*2.6/.22)),fine=floor(level),blend=level-fine;
      // Longer along the sight line, so a low view still shows round dashes.
      float stretch=exp2(floor(log2(clamp(.6/max(eye.y,.03),1.,8.))+.5));
      vec2 cell=vec2(stretch,1.)*.22*exp2(fine);
      float far=smoothstep(30.,700.,range);
      float fill=mix(.24,.82,far)*(1.-exp(-mean*.9));
      float flash=mix(coxFlash(q/cell,fill),coxFlash(q/(cell*2.)+17.3,fill),blend);
      float power=min(3.4,mean/(.27*fill+.0001));
      // The hue is the sun light's own, held deeper for a low sun because the
      // tone curve pales anything this bright.
      vec3 hue=pow(coxSunColor/max(.001,max(coxSunColor.r,max(coxSunColor.g,coxSunColor.b))),
        vec3(mix(1.8,1.,smoothstep(.04,.3,sun.y))));
      // Stray flashes die away at the margin, so the path has no edge.
      return hue*(flash*power*smoothstep(0.,.025,fill)+(.025+.06*far)*min(mean,1.4));
    }
    // Open water as optics has it: the sky and land mirrored by a surface of
    // random slopes, the light returned from below, and the sun on the facets
    // that happen to face it. mss is the mean square slope of the waves that
    // are too small for this pixel; the larger ones are already in the normal.
    vec3 coxOpenWater(sampler2D image,vec2 uv,vec3 eye,vec3 normal,float mss,float shore,
                      float range,vec3 below,vec3 sun,float light,out vec3 mirrored,out float share){
      float sigma=sqrt(.5*mss);
      vec3 level=vec3(-eye.x,eye.y,-eye.z);
      // A ripple drawn a few pixels long at a low angle can fold the mirror
      // into thin loops of sky. There most of its tilt turns into blur.
      float along=range*.0018/max(eye.y,.03);
      float keep=clamp(.3/max(along,.001),.1,1.);
      float lost=dot(normal.xz,normal.xz)*(1.-keep)*(1.-keep);
      vec3 ray=mix(level,reflect(-eye,normal),keep);
      // At a low angle we mostly see the faces turned toward us, so a ruffled
      // patch mirrors sky from well above the horizon and looks darker.
      ray.y=max(ray.y,0.)+mss/max(max(eye.y,sigma),.02);
      // A tilted face sweeps the sky widely but barely moves a bank that rises
      // close behind the water. Mirror coverage tells the two apart.
      float land=textureLod(image,clamp(uv,.002,.998),3.).a;
      float depth=14.+2.*shore;
      float turn=mix(1.,depth/(depth+range),land);
      ray=normalize(mix(level,normalize(ray),turn));
      // A slope toward the eye moves the image twice as far up or down, while a
      // slope across the view hardly moves it sideways at a low angle. Spread
      // the image in elevation only, the way reflections stretch on a lake.
      float spread=2.*sqrt(sigma*sigma+.5*lost)*turn;
      vec4 low=textureMatrix*vec4(ray.x,max(.004,ray.y-1.3*spread),ray.z,0.);
      vec4 middle=textureMatrix*vec4(ray.x,max(.004,ray.y),ray.z,0.);
      vec4 high=textureMatrix*vec4(ray.x,ray.y+1.3*spread,ray.z,0.);
      vec2 a=low.xy/max(.05,low.w),b=middle.xy/max(.05,middle.w),c=high.xy/max(.05,high.w);
      float texels=length((c-a)*vec2(textureSize(image,0)))*.25;
      float lod=clamp(log2(max(1.,texels))-.35+.5*smoothstep(.2,4.,range*.001),0.,6.);
      mirrored=.34*textureLod(image,clamp(b,.002,.998),lod).rgb
        +.23*(textureLod(image,clamp(mix(a,b,.46),.002,.998),lod).rgb
             +textureLod(image,clamp(mix(b,c,.46),.002,.998),lod).rgb)
        +.10*(textureLod(image,clamp(a,.002,.998),lod).rgb+textureLod(image,clamp(c,.002,.998),lod).rgb);
      // Mean Fresnel reflectance over Gaussian slopes (Bruneton et al. 2010).
      float facing=clamp(max(dot(eye,normal),eye.y*.5),0.,1.);
      share=.0204+.9796*pow(1.-facing,5.*exp(-2.69*sigma))/(1.+22.7*pow(sigma,1.5));
      // Cox and Munk: the density of the one slope that throws the sun into the
      // eye. It draws a glitter path out toward the viewer under a low sun.
      vec3 bisector=normalize(eye+sun);
      vec2 miss=bisector.xz/max(.05,bisector.y)-normal.xz/max(.3,normal.y);
      // Ruffled water scatters the path wider. A floor keeps a slick from
      // cutting it into a slab with a hard rim.
      float width=2.2*mss+${id==='moosehead'?'.016':'.011'};
      // Steep facets are commoner than a bell curve has them. They scatter
      // the lone twinkles beyond the bright core of the path.
      float off=dot(miss,miss)/width;
      float density=(.82*exp(-off)+.06*exp(-.33*off))/(3.14159*width);
      float turned=.0204+.9796*pow(1.-clamp(dot(eye,bisector),0.,1.),5.);
      float rough=sqrt(width);
      float seen=1./(1.+coxHidden(max(eye.y,.01),rough)+coxHidden(max(sun.y,.01),rough));
      float up=max(.3,bisector.y);
      float shine=turned*density*seen/(4.*max(eye.y,.035)*up*up*up*up);
      float mean=mix(2.,5.,smoothstep(.04,.45,sun.y))*shine*light*smoothstep(0.,.03,sun.y)${id==='moosehead'?'*.28':''};
      return below*(1.-share)+mirrored*share+coxGlitter(mean,eye,range,sun);
    }
    // Close water. Let broad wind lanes carry short, irregular cats' paws.
    // Surface position, drift and wave speed are all measured in metres.
    // Sample the mirror once for the resulting face, including in still water.
    vec3 inletReturn(vec3 base,sampler2D image,sampler2D waves,vec2 uv,vec2 point,
                     float t,float pixel,float bank,vec3 v,vec3 sun,float direct,
                     float gust,vec3 swell,vec3 bed,float transparency){
      vec2 down=normalize(reachWind+vec2(.0001)),side=vec2(-down.y,down.x);
      vec2 p=vec2(dot(point,down),dot(point,side));
      vec2 dx=dFdx(p),dy=dFdy(p);
      float rangeMetres=length(cameraPosition.xz-point);
      float local=1.-smoothstep(.68,3.6,pixel);
      float closeWater=(1.-smoothstep(145.,420.,rangeMetres))*local;
      // At altitude the small waves disappear but the wind still
      // scuffs long patches across the water. Average over the width
      // of the streak, including when the eye looks along it.
      float high=smoothstep(35.,181.,rangeMetres*v.y)*smoothstep(2.,38.,bank)
                *(1.-smoothstep(14.,87.,pixel));
      if(high>.001){
        vec2 current=p-vec2(t*1.6,0.);
        float shear=surfaceNoise(current*vec2(.0026,.0061));
        vec2 trail=current+vec2(79.,54.)*shear;
        float tail=surfaceNoise(trail*vec2(.006,.020));
        float wake=surfaceNoise(trail*vec2(.012,.041)+vec2(.38*tail,.0));
        float span=length(vec2(dx.y,dy.y));
        float track=mix(tail,wake,.48*(1.-smoothstep(4.,16.,span)));
        float rough=smoothstep(.24,.79,.33*gust+.48*track+.19*shear);
        float sky=1.-clamp(v.y,.0,1.);
        vec3 lake=mix(base,bed*vec3(.32,.66,.81),.51*rough);
        vec3 cloud=textureLod(image,clamp(uv,.002,.998),1.64+2.36*rough).rgb;
        float shine=(.13+.71*sky*sky)*(.32+.68*(1.-rough));
        vec3 broad=mix(lake,cloud,shine);
        broad*=.67+.45*track+.29*shear;
        base=mix(base,broad,high*.84);
      }
      if(closeWater<=.001)return base;
      vec2 path=p-vec2(1.17*t,0.);
      float lane=surfaceNoise(path*vec2(.0083,.0187));
      float breeze=surfaceNoise(path*vec2(.021,.086)+vec2(lane*1.7,-lane));
      vec2 eddy=path+vec2(18.*breeze,7.*lane);
      float tongues=surfaceNoise(eddy*vec2(.066,.171));
      float exposed=smoothstep(1.,21.,bank);
      float pressure=smoothstep(.26,.72,.35*gust+.29*lane+.26*breeze+.10*tongues);
      // Resolve the long face before its short cross-waves. A gust
      // stretches wave groups but does not force selection of a blurrier
      // mip level on the windward side.
      vec2 pitch=vec2(.0023,.00093);
      vec2 warp=textureGrad(waves,(p-vec2(t*2.9,0.))*pitch,dx*pitch,dy*pitch).rg-.498;
      vec2 crest=p+vec2(4.9*lane+1.6*breeze,2.3*lane)+warp*3.1;
      mat2 skew=mat2(.94,-.342,.342,.94);
      vec2 shorter=vec2(.016,.0044);
      vec2 crease=textureGrad(waves,(skew*crest-vec2(.94*t,0.))*shorter,
                              skew*dx*shorter,skew*dy*shorter).rg-.498;
      vec2 small=vec2(.059,.023);
      vec2 fine=textureGrad(waves,(p+vec2(1.24*breeze,.8*tongues)+.65*crease-vec2(.56*t,0.))*small,
                            dx*small,dy*small).rg-.498;
      float strength=mix(.36,1.36,pressure)*(.43+.57*exposed);
      vec2 slopes=warp*vec2(.35,.20)+crease*vec2(.44,.24)+fine*vec2(.42,.18);
      // Only resolve waves which span more than two pixels along
      // their own direction. Different speeds separate short wind
      // ripples from longer swells as a patch crosses the inlet.
      vec3 kx=vec3(1.72,4.23,8.31),ky=vec3(.39,-1.42,.92);
      vec3 phase=kx*p.x+ky*p.y-sqrt(9.81*sqrt(kx*kx+ky*ky))*t;
      phase+=vec3(4.8,-5.6,7.4)*breeze+vec3(1.7,3.9,-6.1)*tongues;
      vec3 sx=kx*dx.x+ky*dx.y,sy=kx*dy.x+ky*dy.y;
      vec3 pass=1.-smoothstep(vec3(.53),vec3(2.25),sqrt(sx*sx+sy*sy));
      vec3 curl=cos(phase)*pass*vec3(.42+.58*lane,.31+.69*tongues,.45+.55*breeze);
      slopes+=vec2(dot(curl,vec3(.044,.058,.061)),dot(curl,vec3(.010,-.019,.007)));
      vec2 lean=(down*slopes.x+side*slopes.y+.32*swell.xy)*strength;
      // Short wind waves steepen on the upwind face of longer waves.
      // Keep the phase in metres. Use the footprint along each wave
      // vector so an oblique view still resolves the transverse crests.
      vec4 along=vec4(4.13,7.61,13.94,19.87),across=vec4(-2.61,1.64,-1.58,6.43);
      vec4 wave=along*p.x+across*p.y-sqrt(9.81*sqrt(along*along+across*across))*t;
      wave+=vec4(9.2,-7.8,11.7,14.1)*tongues+vec4(17.,14.,-16.,28.)*breeze;
      vec4 u=along*dx.x+across*dx.y,w=along*dy.x+across*dy.y;
      vec4 resolved=1.-smoothstep(vec4(.71),vec4(2.23),sqrt(u*u+w*w));
      vec4 facet=resolved*cos(wave)*vec4(.43+.57*lane,breeze,.39+.61*tongues,1.-.71*lane);
      vec2 capillary=vec2(dot(facet,vec4(.043,.058,.067,.071)),dot(facet,vec4(-.027,.013,-.008,.023)));
      lean+=strength*(down*capillary.x+side*capillary.y);
      vec3 normal=normalize(vec3(lean.x,1.,lean.y));
      vec3 level=vec3(-v.x,v.y,-v.z),ray=reflect(-v,normal);
      // At the foot of a wall the image and its reflection meet. A
      // distant horizon travels farther across the same tilted surface.
      // A sheltered patch reflects a continuous bank. Windward
      // stretches break that image into separate shoulders of light.
      float roughness=pressure*exposed;
      float throwRatio=mix(.009,.21,smoothstep(.25,34.,bank))*(.49+.97*roughness);
      vec4 projection=textureMatrix*vec4(mix(level,ray,throwRatio),0.);
      vec2 shift=(projection.xy-uv*projection.w)/max(.09,projection.w);
      vec2 bounds=clamp(min(uv,1.-uv)-.003,vec2(.0),vec2(.073,.12));
      vec2 sampleUV=uv+bounds*shift/(bounds+abs(shift)+.0001);
      float width=.12+.67*roughness+1.02*smoothstep(.16,2.,pixel);
      vec4 reflected=textureLod(image,clamp(sampleUV,.002,.998),width);
      float incidence=clamp(dot(v,normal),.0,1.);
      float waterF=.0204+.9796*pow(1.-incidence,5.);
      float horizon=smoothstep(-.09,.11,ray.y);
      float bankImage=clamp(reflected.a,.0,1.);
      float view=1.-smoothstep(.09,.87,v.y);
      // In the open reach, light from above gets absorbed twice on
      // its way to the bed and back. At the same time the reflection
      // loses contrast as successive wave faces turn away from the bank.
      float reflectance=mix(waterF,1.,view*(.036+.18*bankImage+.11*(1.-pressure)));
      vec3 transmission=bed*vec3(.19,.49,.58);
      vec3 column=mix(transmission,base,.06+.65*transparency);
      vec3 mirror=reflected.rgb*vec3(.72,.89,.96);
      float rake=clamp(dot(v.xz,lean)*5.42,-.59,.61);
      float glint=smoothstep(.23,.59,-rake);
      reflectance+=glint*.11*(1.-reflectance);
      // The dark water in the narrows absorbs most of the return
      // through the water column away from the thin gravel shelf.
      ${id==='labrador'?`
      float narrows=smoothstep(.13,.48,v.y)*smoothstep(2.,19.,bank);
      column=mix(column,vec3(.004,.021,.024)*(.61+.78*lane),.82*narrows);
      mirror*=mix(vec3(1.),vec3(.34,.51,.63),narrows*(1.-.41*glint));
      `:''}
      vec3 water=mix(column,mirror,reflectance*(.51+.49*horizon));
      water*=1.-rake+.07*pressure;
      vec2 target=(v.xz+sun.xz)/max(.16,v.y+sun.y)-lean;
      vec2 error=vec2(dot(target,down),dot(target,side));
      float variance=.00084+.0031*pressure+.006*smoothstep(.14,1.44,pixel);
      float sparkle=exp(-.5*dot(error,error*vec2(.88,1.46))/variance);
      vec3 gleam=mix(vec3(1.,.51,.21),vec3(1.,.90,.79),smoothstep(.05,.47,sun.y));
      water+=gleam*(direct*sparkle*(.21+1.42*pressure));
      // Protect glints, window trails and whitewater already in the material.
      float keep=smoothstep(1.11,2.14,max(base.r,max(base.g,base.b)));
      float cover=mix(.18,.97,smoothstep(.54,6.9,bank));
      return mix(base,water,closeWater*cover*(1.-.90*keep));
    }
    // From the reflected camera the unperturbed ray goes through the water
    // position. Project directions (w=0) to keep the ripple displacement in
    // that same frame during pitch and roll. A nearby bank has less parallax
    // than a distant ridge. Suppress excursion off the reflection target.
    vec4 surfaceMirror(sampler2D image,vec2 uv,vec3 eyeRay,vec2 slopes,
                       float margin,float pixel,float gust){
      vec3 flatRay=vec3(-eyeRay.x,eyeRay.y,-eyeRay.z);
      vec3 facet=normalize(vec3(slopes.x,1.,slopes.y));
      vec3 bend=reflect(-eyeRay,facet)-flatRay;
      // Only the long waves move a distant skyline. Shorter waves
      // broaden its image, with a narrower cone in sheltered water.
      float resolved=smoothstep(.065,.96,pixel);
      float path=mix(.028,.38,smoothstep(1.,118.,margin));
      path*=mix(1.,.13+.37*gust,resolved);
      vec4 projected=textureMatrix*vec4(flatRay+path*bend,0.);
      vec2 delta=(projected.xy-uv*projected.w)/max(.08,projected.w);
      vec2 room=max(vec2(.0),min(uv,1.-uv)-.003);
      vec2 radius=min(room,vec2(.036,.064));
      vec2 samplePoint=uv+delta*radius/(radius+abs(delta)+.0001);
      // Derivatives of the perturbed coordinate include sharp changes in
      // neighbouring wave normals. Filter the reflection by roughness and
      // footprint instead so an individual facet still shows the ridge.
      float lod=mix(.44,1.02,smoothstep(.035,.40,pixel))+1.36*gust+1.64*smoothstep(.80,15.,pixel);
      lod=mix(lod,.49+.88*gust+.88*smoothstep(1.,21.,pixel),resolved);
      return textureLod(image,clamp(samplePoint,.002,.998),lod${id==='dixville'?'+.92*smoothstep(.065,.76,pixel)':''});
    }
    vec3 reflectedRidge(vec3 water,vec4 image,vec3 ray,float gust,float bank,
                        float rangeMetres,float crest,float strength){
      // Retain the bed at the shoreline and when looking down. A
      // shallow line of sight favours reflected light. At a ridge,
      // terrain blocks the sky even when its sunlit rock is brighter.
      float view=clamp(ray.y,.0,1.);
      float skim=1.-smoothstep(.14,.76,view);
      float reach=smoothstep(.3,6.,bank)*smoothstep(47.,182.,rangeMetres);
      float surface=reach*strength*max(skim,.54*(1.-view*view))*(.98-.17*gust);
      float land=clamp(image.a,0.,1.);
      // Wind-driven wavelets face alternately into the sky and down
      // into the cooler water. Use the same band-limited rollers that
      // tilt the reflected ray, with no pattern locked to the screen.
      float reflected=mix(.46,.98,land);
      float roll=clamp(crest,-1.,1.);
      float light=1.+roll*(.38+.36*gust);
      vec3 sky=image.rgb*vec3(.38,.56,.69);
      sky=mix(sky,water*vec3(.23,.56,.81),.40*gust);
      sky*=light;
      vec3 submerged=water*vec3(.17,.33,.38);
      vec3 terrain=image.rgb*vec3(.70,.79,.86)*light+vec3(.002,.008,.010);
      vec3 cover=mix(terrain,submerged,.38*view);
      // In the shallows a piling, a low cabin or a bright window can
      // occlude sky well before the more distant ridge becomes visible.
      // Use the filtered coverage of the actual mirror, including at the
      // waterline. Looking straight down still reveals the lake bed.
      float nearby=(1.-smoothstep(55.,185.,rangeMetres))*(1.-smoothstep(.28,.82,view));
      float shore=nearby*smoothstep(.0,.7,land)*(.85-.24*gust);
      vec3 closeImage=image.rgb*vec3(.77,.86,.91)*(.88+.35*roll);
      vec3 nearWater=mix(water,closeImage+water*vec3(.04,.11,.15),shore);
      return mix(nearWater,mix(sky,cover,land),surface*reflected);
    }
    // Waves share the wind frame. Long rollers and short crossing waves
    // sample separate stretches of the normal sheet. Their mip chains
    // remove unresolved crests before they can stripe distant water.
    vec3 waveGroup(sampler2D normals,vec2 pos,float t,float px,float gust,vec2 bankDir,float shore){
      vec2 along=normalize(reachWind+vec2(.0001,0.));
      vec2 side=vec2(-along.y,along.x);
      vec2 flow=vec2(dot(along,pos),dot(side,pos));
      vec2 group=texture2D(normals,flow*vec2(.00051,.00029)-vec2(t*.0012,0.)).rg-.498;
      vec2 curl=flow+group*27.;
      vec2 roller=texture2D(normals,curl*vec2(.0035,.0011)-vec2(.010,.0002)*t).rg-.498;
      vec2 crossFlow=mat2(.8,-.6,.6,.8)*curl;
      vec2 streak=texture2D(normals,crossFlow*vec2(.0078,.0023)-vec2(.012,-.0013)*t).gr-.498;
      float swell=clamp(3.6*roller.x+1.87*streak.y,-1.,1.);
      float chop=smoothstep(.08,.92,.30+.48*gust+1.25*group.y);
      vec2 tilt=along*(.092*swell)+side*(.084*roller.y+.071*streak.x);
      float retreat=(1.-smoothstep(1.,12.,shore))*smoothstep(.28,.72,surfaceNoise(pos*.19+vec2(0.,t*.11)));
      tilt+=bankDir*retreat*.052*sin(shore*.81+t*2.8+5.2*roller.x)*(1.-smoothstep(.5,2.7,px));
      // Short crossing runs catch skylight at the edge of a gust.
      // They use the same metre scale and filtered wave field as the
      // normal, even when wind rows become smaller than a pixel.
      // Two crossing trains move at different speeds. Differentiate the
      // unbent water plane so a sharp gust boundary cannot choose the mip.
      mat2 slant=mat2(.88,-.475,.475,.88);
      mat2 crossing=mat2(.60,.80,-.80,.60);
      vec2 pitch=vec2(.0054,.0032),shortPitch=vec2(.0092,.0074);
      vec2 travel=flow-vec2(t*2.15,0.);
      vec2 windrow=slant*(travel+group*13.)*pitch;
      vec2 crossRow=crossing*(flow+group.yx*8.)*shortPitch-vec2(.008,.002)*t;
      vec2 dx=dFdx(flow),dy=dFdy(flow);
      vec2 up=textureGrad(normals,windrow,slant*dx*pitch,slant*dy*pitch).rg-.498;
      vec2 down=textureGrad(normals,crossRow,crossing*dx*shortPitch,crossing*dy*shortPitch).rg-.498;
      vec2 ripple=up*slant+down*crossing*.69;
      float resolved=1.-smoothstep(3.6,24.,px);
      float fleck=clamp(dot(ripple,vec2(3.45,1.67))+.91*roller.y,-1.,1.)*resolved;
      float face=mix(swell*chop,(.21*swell*resolved+fleck)*(.25+.72*chop),smoothstep(.18,1.7,px));
      // Long rollers still break up a distant mirror. They turn in
      // patches where the prevailing wind bends around a headland.
      face+=clamp(dot(group,vec2(.91,-.66)),-.34,.34)*smoothstep(.7,4.,px)*(1.-smoothstep(8.,41.,px));
      tilt+=(along*ripple.x+side*ripple.y)*.29*resolved*smoothstep(.24,1.8,px);
      return vec3(tilt*(.21+.79*chop),face);
    }
    // A broad gust roughens the surface in patches. It hides the mirror
    // of a bright cloud from above and exposes the cooler water beneath.
    // Grazing rays still carry the far horizon and the reflected ridgeline.
    vec3 lakeReach(vec3 light,vec4 mirror,vec3 dye,vec3 viewRay,vec2 position,
                   float t,float px,float bank,float gust,vec3 packet,float gain,vec3 sun,float direct){
      float crest=packet.z;
      vec2 d=normalize(reachWind+vec2(.0001));
      vec2 uv=vec2(dot(position,d)-t*1.68,dot(position,vec2(-d.y,d.x)));
      // The wind sorts smooth slicks and broken water into long,
      // curving lanes. Filter across each lane in water coordinates:
      // in a banked view one pixel can cross several crests.
      vec2 basin=uv*vec2(.0021,.0034);
      float drift=surfaceNoise(basin);
      float turn=surfaceNoise(basin.yx*1.86+vec2(5.2,1.1));
      float meander=surfaceNoise(uv*.0097+vec2(turn,drift)*1.21);
      vec2 stream=uv+vec2(turn*113.,drift*86.)+vec2(-27.,49.)*meander;
      float cove=surfaceNoise(stream*vec2(.0049,.0092));
      float windrow=surfaceNoise(stream*vec2(.019,.044)+vec2(cove,turn)*1.68);
      float fine=surfaceNoise(stream*vec2(.023,.136)+windrow*1.83);
      float width=max(abs(dFdx(uv.y)),abs(dFdy(uv.y)));
      float lanes=mix(cove,windrow,.47*(1.-smoothstep(4.,24.,width)));
      lanes+=.17*(fine-.5)*(1.-smoothstep(1.2,6.,width));
      float rough=smoothstep(.24,.76,.43*lanes+.35*gust+.22*turn);
      rough=mix(rough,.5,smoothstep(23.,98.,px));
      float nv=clamp(viewRay.y,.0,1.);
      float grazing=pow(1.-nv,4.2);
      float rim=clamp(mirror.a,.0,1.);
      // The resolved slope tilts the reflecting facet. Unresolved
      // wavelets broaden the reflected sky, especially out in the wind.
      float incline=dot(packet.xy,viewRay.xz);
      float cosine=clamp(nv+incline*1.5,.0,1.);
      float reflection=.021+.979*pow(1.-cosine,4.8);
      float slick=(1.-rough)*(1.-rough);
      float returnWeight=reflection+(1.-reflection)*(.016+${id==='lofoten'?'.32':'.50'}*slick)*(.86-.73*nv);
      // In cross light the bright side of a short crest contrasts
      // against its shaded trough even far from the solar path.
      float edgeLight=dot(sun.xz,packet.xy);
      float lift=clamp(1.+(.31+.67*rough)*crest-.55*incline+edgeLight,.33,1.84);
      vec3 sky=mirror.rgb*lift*mix(vec3(1.),vec3(.45,.63,.78),rough);
      vec3 body=dye*(.28+.73*drift+.25*lanes)*(.82+.42*crest);
      ${id==='lofoten'?`body*=vec3(.60,1.26,1.46);`:''}
      vec3 scatter=body+vec3(.013,.042,.067)*rough*rough*(.84+.56*crest);
      vec3 water=mix(scatter,sky,returnWeight);
      // The glint path widens in the rougher water. The sun-facing
      // waves interrupt it, breaking up the sky in the same wind frame.
      vec3 h=normalize(viewRay+sun);
      vec2 halfSlope=h.xz/max(.11,h.y);
      vec2 offset=vec2(dot(halfSlope,d),dot(halfSlope,vec2(-d.y,d.x)));
      float cone=.041+.105*rough+.041*smoothstep(.4,6.,px);
      vec2 ellipse=offset/(vec2(1.,.78)*cone);
      float flash=exp(-.5*dot(ellipse,ellipse))*direct;
      float glitter=pow(max(.0,.49+.68*crest),5.);
      vec3 pathColor=mix(vec3(1.,.51,.17),vec3(1.,.91,.72),smoothstep(.08,.48,sun.y));
      water+=pathColor*flash*(.48+4.2*glitter)*(.6+.93*rough);
      // Preserve bottom detail, wakes and the close reflection. Narrow
      // ripples merge into a band of scattered light at the horizon.
      float area=smoothstep(1.,32.,bank)*smoothstep(.04,.42,px)*(1.-smoothstep(20.,115.,px));
      return mix(light,water,gain*area*(1.-.94*rim)*(1.-.56*grazing));
    }
    // Near water has two different apparent speeds. The shorter
    // capillaries ride across longer sloping faces and lose contrast as
    // they become smaller than a pixel. Both use wind-relative metres.
    vec3 nearRippleTrain(sampler2D sheet,vec2 p,float t,float footprint,float gust){
      vec2 d=normalize(reachWind+vec2(.0001)),s=vec2(-d.y,d.x);
      vec2 metres=vec2(dot(p,d),dot(p,s));
      // The width of a pixel *along* the wave normal determines whether
      // successive crests can be seen. A long footprint parallel to the
      // crest need not erase the ripple. Warp two crossing groups with
      // the same low-frequency travelling sheet to keep their ends soft.
      vec2 longWave=texture2D(sheet,metres*vec2(.024,.010)-t*vec2(.027,.003)).rg-.498;
      vec2 turn=mat2(.84,-.543,.543,.84)*(metres+longWave*.62);
      vec2 fineWave=texture2D(sheet,turn*vec2(.128,.053)-t*vec2(.046,-.0043)).rg-.498;
      float fine=1.-smoothstep(.018,.105,footprint);
      float scale=(1.-smoothstep(.09,.55,footprint))*(.39+.61*gust);
      vec2 waves=(longWave*vec2(.42,.16)+fineWave*vec2(.51,.23)*fine)*scale;
      vec2 bend=texture2D(sheet,metres*vec2(.0026,.0038)-t*vec2(.003,.0004)).rg-.498;
      vec2 travel=metres-vec2(1.18*t,0.);
      vec2 group=vec2(surfaceNoise(travel*vec2(.48,.33)),surfaceNoise(turn*vec2(.75,.43)-vec2(t*.82,0.)));
      vec2 phase=mat2(4.12,6.95,1.26,-3.59)*metres+10.*bend+7.4*group-vec2(6.50,8.76)*t;
      vec2 pass=1.-smoothstep(vec2(.46),vec2(2.62),fwidth(phase));
      vec2 faces=sin(phase)*pass*(.48+.52*gust)*(.18+.86*smoothstep(.08,.72,group.yx));
      faces*=1.-smoothstep(.12,.73,footprint);
      waves+=vec2(.078,.024)*faces.x+vec2(.052,-.027)*faces.y;
      return vec3(d*waves.x+s*waves.y,clamp(waves.x*5.2,-1.,1.));
    }
    // Four wave vectors per band in radians/metre. The longer swells
    // overtake the short ones. Use the projected width along each wave
    // vector, including camera roll, to remove only unresolved crests.
    vec3 waveBand(vec2 p,float t,vec4 east,vec4 north,vec4 phase0){
      vec4 k=sqrt(east*east+north*north);
      vec4 phase=east*p.x+north*p.y+phase0-t*sqrt(9.81*k);
      vec4 dx=dFdx(phase),dy=dFdy(phase);
      vec4 width=sqrt(dx*dx+dy*dy);
      vec4 visible=1.-smoothstep(vec4(.46),vec4(2.55),width);
      vec4 slope=cos(phase)*visible/k;
      return vec3(dot(slope,east),dot(slope,north),dot(sin(phase)*visible,vec4(.5)));
    }
    vec3 windBreaks(sampler2D sheet,vec2 p,float t,float pixel,out float patchWeight){
      vec2 wind=normalize(reachWind+vec2(.0001)),crosswind=vec2(-wind.y,wind.x);
      vec2 along=vec2(dot(p,wind),dot(p,crosswind));
      float broad=surfaceNoise(along*vec2(.007,.014)-vec2(.007*t,0.));
      float shelter=surfaceNoise(along*vec2(.021,.039)-vec2(.013*t,0.));
      patchWeight=smoothstep(.22,.78,.63*broad+.37*shelter);
      patchWeight=mix(patchWeight,.46,smoothstep(16.,83.,pixel));
      vec2 bend=along+vec2(broad,shelter)*vec2(4.6,2.4);
      // The reflected wind sea crosses the travelling swells. Displace
      // short crests with the two independent, mip-filtered wave fields
      // so the face breaks up before it repeats across a whole inlet.
      vec2 wake=texture2D(sheet,along*vec2(.0053,.0098)-t*vec2(.006,.002)).rg-.498;
      vec2 back=texture2D(sheet,along.yx*vec2(.026,.011)+t*vec2(-.014,.008)).gr-.498;
      vec2 worn=bend+wake*1.74;
      vec2 waterline=along+.68*wake+.38*back;
      vec3 swell=waveBand(bend,t,vec4(.27,.48,.65,.87),
                         vec4(.08,-.075,.46,-.33),vec4(.3,2.4,5.7,1.4));
      vec3 roll=waveBand(worn,t,vec4(1.11,1.63,2.31,2.97),
                         vec4(-.54,1.09,-.39,1.74),vec4(2.1,3.1,.74,5.9));
      vec3 chop=waveBand(waterline,t,vec4(3.34,4.76,6.83,8.62),
                         vec4(-4.84,1.29,5.93,-2.37),vec4(4.7,5.5,1.32,2.35));
      vec3 small=waveBand(waterline,t,vec4(10.42,13.25,15.93,22.75),
                         vec4(6.91,-10.31,9.32,-3.54),vec4(1.5,2.7,4.81,.39));
      // Steeper waves are concentrated in short runs on the exposed
      // side of a longer wave. Retain a low swell in the sheltered gaps.
      float peak=smoothstep(-1.,1.4,swell.z+.53*roll.z);
      float fetch=.28+.72*patchWeight;
      vec3 sea=swell*${['acadia','lofoten'].includes(id)?'.049':'.024'}+roll*.047;
      sea+=chop*(.039+.028*peak)+small*(.022+.023*peak);
      vec2 reflected=vec2(along.y,-along.x)+wake.yx*1.3;
      vec3 returnSea=waveBand(reflected,t,vec4(.82,1.44,2.87,4.32),
                              vec4(.18,-.64,.93,-1.05),vec4(.31,3.13,.26,1.06));
      sea=.76*sea+.054*vec3(-returnSea.y,returnSea.x,returnSea.z);
      sea.xy+=vec2(back.x,back.y*1.38)*.64+wake*.41;
      sea.z+=.32*(back.x-.76*wake.y);
      sea*=fetch*${id==='surry'||id==='dixville'?'.72':'1.'};
      return vec3(wind*sea.x+crosswind*sea.y,sea.z);
    }
    // Light returned from the two sides of a wave differs most when
    // looking along the surface. A steep near face shows cooler water
    // beneath the sky reflection. Only the sunward facets catch the sun.
    vec3 facetLight(vec3 water,vec3 mirror,float coverage,vec3 eye,vec3 body,vec3 sun,float light,
                    vec3 wave,float gust,float shore,float pixel,vec2 position,float t,sampler2D sheet){
      float open=smoothstep(1.,12.,shore)*(1.-smoothstep(13.,61.,pixel));
      float slope=dot(wave.xy,eye.xz);
      float crest=clamp(wave.z*4.,-1.,1.);
      float cosine=clamp(eye.y+slope,0.,1.);
      float shine=.02+.98*pow(1.-cosine,5.);
      float glancing=1.-smoothstep(.10,.81,eye.y);
      float face=clamp(-slope*5.6+.22*crest,-1.,1.);
      vec3 reflected=mirror*vec3(.76,.89,.97);
      // Broad sheltered lanes hold a sharp reflected patch of cloud.
      // In rough water the upward-facing facets see more of the cool
      // water column between the moving patches of reflected sky.
      float lee=1.-smoothstep(.14,.76,gust);
      float sky=clamp(.31*lee+.49*shine+.22*face,.0,.83);
      vec3 transmitted=mix(water,body*vec3(.37,.66,.94),.24+.36*gust);
      vec3 facets=mix(transmitted,reflected,sky);
      facets*=1.+face*(.36+.24*glancing)+.15*crest;
      vec3 halfRay=normalize(eye+sun);
      vec2 residual=halfRay.xz/max(.14,halfRay.y)-wave.xy;
      float cone=.045+.072*gust+.043*smoothstep(.12,1.,pixel);
      float flash=exp(-.5*dot(residual,residual)/(cone*cone));
      vec3 hue=mix(vec3(1.,.53,.23),vec3(1.,.89,.70),smoothstep(.05,.48,sun.y));
      float path=exp(-.5*dot(halfRay.xz,halfRay.xz)/(cone*cone*max(.036,halfRay.y*halfRay.y)));
      facets+=hue*light*(flash*(.41+1.53*max(0.,crest))+.26*path);
      vec3 surface=mix(water,facets,open*${id==='acadia'?'.40':id==='crater'?'.66':'.93'});
      // The waterline keeps the detailed bed and foam. Away from it,
      // the reflected sky and the transmitted column share one energy
      // budget. Use the mirror alpha to retain the shadow of a headland.
      vec2 along=normalize(reachWind+vec2(.0001)),across=vec2(-along.y,along.x);
      vec2 metres=vec2(dot(position,along),dot(position,across));
      vec2 advect=metres-vec2(1.67*t,0.);
      float reach=surfaceNoise(advect*vec2(.0029,.0068));
      float yaw=surfaceNoise(advect*vec2(.0071,.014)+reach*1.3);
      vec2 flow=advect+vec2(58.*reach,24.*yaw);
      float gustLine=surfaceNoise(flow*vec2(.009,.046));
      float pressure=smoothstep(.18,.83,.48*reach+.29*gust+.23*gustLine);
      // Adjacent wave groups advance through different local winds. Vary
      // their phase and direction so a single crest cannot span the basin.
      float breakup=surfaceNoise(advect*vec2(.026,.043)+vec2(reach,yaw)*1.68);
      vec2 bend=metres+vec2(23.*yaw+9.*gustLine+12.*breakup,14.*reach-13.*breakup);
      vec3 rolling=waveBand(bend,t,vec4(.135,.207,.258,.372),
                       vec4(-.042,.015,.163,-.159),vec4(3.8,1.3,2.7,5.3));
      vec3 crossing=waveBand(bend.yx,t,vec4(.24,-.35,.51,-.92),
                       vec4(.41,.56,.36,1.08),vec4(1.7,3.7,.6,5.6));
      // Long, sheltered streaks interrupt shorter wind seas. Gradients across
      // the wind choose the resolution of the slicks as the camera banks.
      vec2 stretch=flow+vec2(yaw*34.,21.*reach+7.*gustLine);
      float width=length(vec2(dFdx(metres.y),dFdy(metres.y)));
      float comb=surfaceNoise(stretch*vec2(.017,.067)+breakup*.9);
      float streak=mix(yaw,comb,1.-smoothstep(3.,19.,width));
      float rough=smoothstep(.32,.67,.38*pressure+.36*streak+.26*gustLine);
      vec2 slopes=rolling.xy+.87*crossing.yx;
      float load=.21+.72*rough;
      vec2 tilt=(along*slopes.x+across*slopes.y)*load*${id==='lofoten'||id==='acadia'?'.048':'.033'}+.35*wave.xy;
      float steep=clamp(-dot(tilt,eye.xz),-.24,.24);
      float up=clamp(eye.y-steep,.0,1.);
      float fresnel=.021+.979*pow(1.-up,4.7);
      float land=clamp(coverage,.0,1.);
      float ridgeGleam=(1.-up)*(.12+.12*(1.-pressure));
      float share=clamp(fresnel+ridgeGleam*(1.-fresnel),.018,.99);
      vec3 column=${id==='lofoten'?'vec3(.004,.033,.049)':id==='crater'?'vec3(.003,.025,.077)':id==='alaska'?'vec3(.024,.098,.121)':id==='swiss'?'vec3(.005,.133,.135)':id==='acadia'?'vec3(.002,.012,.023)':'vec3(.009,.040,.043)'};
      column*=.57+.54*light+.36*reach;
      column=mix(column,body*vec3(.41,.61,.76),.15);
      vec3 scattered=column*(1.-.51*land)+vec3(.013,.026,.039)*pressure*(1.-.78*land);
      vec3 image=mirror*mix(vec3(.74,.84,.93),vec3(.64,.76,.86),land);
      vec3 reachLight=mix(scattered,image,share);
      float highlight=clamp((rolling.z+.48*crossing.z)*load*.49+crest*.23,-1.,1.);
      reachLight*=clamp(1.+3.4*steep+.28*highlight,.48,1.72);
      vec2 glintSlope=halfRay.xz/max(.10,halfRay.y)-tilt;
      float variance=.003+.017*pressure;
      float solar=exp(-.5*dot(glintSlope,glintSlope)/variance);
      reachLight+=hue*light*(1.-land)*solar*(.56+1.2*max(0.,highlight));
      float amount=smoothstep(.083,.68,pixel)*smoothstep(3.,25.,shore)*(1.-smoothstep(68.,241.,pixel));
      surface=mix(surface,reachLight,amount*${id==='acadia'?'.42':'.92'});
      // Average sky and water-column returns over the unresolved wave
      // slopes. Preserve the projected mountain silhouette in the mirror.
      float windward=clamp(steep*4.6+.37*highlight,-1.,1.);
      float exposed=clamp(rough-.20*windward,0.,1.);
      float ridge=1.-.67*land;
      vec3 trough=column*vec3(.39,.75,.95)+vec3(.004,.016,.027)*light;
      vec3 broken=mix(surface,trough,exposed*ridge*.72);
      broken*=clamp(1.+.32*windward,.50,1.55);
      broken+=vec3(.052,.075,.086)*smoothstep(.42,1.,highlight)*rough*(.20+.80*light);
      float breeze=amount*smoothstep(.035,.19,eye.y)*(1.-smoothstep(14.,69.,pixel));
      ${openWaterTint[id]?`// Wind-darkened runs cross the glint path. Light reflected at
      // grazing angles comes from the far bank even on overcast days.
      float reachMask=smoothstep(.10,.50,pixel)*smoothstep(2.,38.,shore);
      float leeWater=smoothstep(.016,.098,eye.y)*(1.-smoothstep(54.,181.,pixel));
      // The width of a wind ripple changes with projected scale. Fade
      // the finer texture before it can shimmer against the mirror.
      vec2 curls=advect*vec2(.59,.27)+vec2(breakup,yaw)*6.;
      vec2 gx=dFdx(curls),gy=dFdy(curls);
      float resolve=1.-smoothstep(.24,.94,sqrt(dot(gx,gx)+dot(gy,gy)));
      float chop=(surfaceNoise(curls)-.50)*resolve*(.31+.69*rough);
      float swellFace=clamp(up-.034*highlight-.10*chop,.01,1.);
      float skyShare=.0204+.9796*pow(1.-swellFace,5.);
      float rippleField=clamp(.60*rough+.24*streak+.16*breakup,.0,1.);
      // Resolved wind streaks become one band of light in the distance.
      vec2 threads=stretch*vec2(.044,.21)+vec2(1.7*breakup,comb);
      vec2 dx=dFdx(threads),dy=dFdy(threads);
      float filterWidth=sqrt(dot(dx,dx)+dot(dy,dy));
      float lanes=mix(streak,surfaceNoise(threads),1.-smoothstep(.25,.89,filterWidth));
      float gustFront=smoothstep(.24,.74,.64*rippleField+.36*lanes);
      float diffuseSky=mix(1.,.26,gustFront);
      vec3 tint=${openWaterTint[id]}*(.59+.70*reach+.29*light);
      ${hasGlacialSilt(id)?`
      // Suspended glacial flour scatters light back through the surface.
      // Anchor the larger plumes to the basin, independently of the wind.
      vec2 bed=position*vec2(.0023,.0034);
      float basin=surfaceNoise(bed);
      float eddy=surfaceNoise(bed*2.7+vec2(1.7,-1.1)*basin);
      float plume=smoothstep(.19,.81,basin*.65+eddy*.35);
      vec3 sediment=${id==='alaska'?'vec3(.159,.231,.210)':'vec3(.036,.253,.218)'};
      tint=mix(tint,sediment*(.42+.52*light+.19*reach),(.16+.81*plume)*(1.-.53*land));`:''}
      vec3 reflection=mirror*mix(vec3(.75,.79,.82),vec3(.77,.84,.87),land);
      float escape=mix(diffuseSky,.94,land);
      vec3 basinLight=mix(tint,reflection,skyShare*escape);
      // The steeper faces of a short wave see a different patch of
      // sky than a long crest. Resolve tilt in the wind frame, keeping
      // short waves on the water as the camera rolls.
      vec2 warp=vec2(8.32*breakup+14.3*yaw,6.27*pressure+7.1*reach);
      mat2 turnWind=mat2(.835,.55,-.55,.835);
      vec2 frontUV=(metres+warp-vec2(3.13*t,0.))*vec2(.009,.0071);
      vec2 crossUV=(turnWind*(metres+.42*warp)-vec2(1.67*t,0.))*vec2(.019,.014);
      vec2 broadWave=textureGrad(sheet,frontUV,dFdx(frontUV),dFdy(frontUV)).rg-.498;
      vec2 secondary=textureGrad(sheet,crossUV,dFdx(crossUV),dFdy(crossUV)).rg-.498;
      vec2 shortWaves=broadWave*vec2(1.12,.79)+(secondary*turnWind)*vec2(.83,.67);
      float exposedSide=clamp(.22+.59*gustFront+.19*lanes,.0,1.);
      float line=clamp(shortWaves.x*4.1+shortWaves.y*2.8+.19*highlight,-1.,1.);
      float ramp=smoothstep(-.49,.76,line);
      vec2 irregular=along*shortWaves.x+across*shortWaves.y;
      vec2 brokenSlope=tilt*.42+irregular*exposedSide+wave.xy*.18;
      vec3 flake=normalize(vec3(brokenSlope.x,1.,brokenSlope.y));
      float incident=clamp(dot(flake,eye),.022,.998);
      float turn=clamp((eye.y-incident)*6.1,-1.,1.);
      float fresnelFacet=.0204+.9796*pow(1.-incident,5.);
      float longReturn=clamp(fresnelFacet+.031*(1.-incident)+.078*(1.-gustFront)*(1.-incident),0.,1.);
      // Hide facets tilted past the horizon. A steep crest eclipses
      // its neighbour at grazing angles, but leaves the ridge intact.
      float smith=2.*incident/(incident+sqrt(.036*gustFront+incident*incident));
      float glancingSky=smoothstep(-.23,.18,2.*incident*flake.y-eye.y);
      vec3 cellSky=mix(reflection,reflection*vec3(.39,.56,.72),gustFront*.78);
      cellSky*=mix(.43,1.,glancingSky)*(.67+.33*smith);
      vec3 shade=mix(tint*vec3(.64,.72,.80),tint*vec3(1.14,1.17,1.16),ramp);
      vec3 facet=mix(shade,cellSky,longReturn);
      vec2 tiltError=halfRay.xz/max(.09,halfRay.y)-brokenSlope;
      // Unresolved waves broaden the sun's image. A sheltered lane
      // keeps a tighter, brighter glint than the wind-ruffled side.
      float lobe=.0011+.0052*gustFront+.0061*smoothstep(.18,1.6,pixel);
      float gleam=exp(-.5*dot(tiltError,tiltError)/lobe);
      float glint=gleam*.028/(.004+lobe)*(.21+1.27*ramp);
      // A passing front breaks the reflection into bright and dark
      // runs. Keep the shelter of the land visible across the front.
      float front=smoothstep(.29,.72,.46*pressure+.34*lanes+.20*breakup);
      float modulate=mix(1.13,.73,front)*(1.-.48*land)+.48*land;
      float dim=clamp(1.+.29*turn+.38*line+.72*(lanes-.5)+.95*chop,.39,1.74)*modulate;
      facet=facet*dim+hue*light*(1.-land)*glint;
      ${hasGlacialSilt(id)?`
      vec2 crossSea=mat2(.82,.57,-.57,.82)*advect*vec2(.11,.34)+vec2(breakup,yaw);
      float detail=length(vec2(length(dFdx(crossSea)),length(dFdy(crossSea))));
      float ruffle=(surfaceNoise(crossSea)-.5)*(1.-smoothstep(.32,.85,detail));
      facet=mix(facet,tint*(1.+.41*ruffle+.24*windward),.22*(1.-longReturn));`:''}
      basinLight*=clamp(1.+.33*windward+.12*crest+.60*(lanes-.50)+.96*chop,.44,1.74);
      basinLight+=hue*light*(1.-land)*solar*(.23+1.48*max(.0,highlight+.25*windward));
      // Low winds leave smooth patches. Fade individual facets into the
      // filtered reflection as the waves fall below the pixel footprint.
      float distinct=(.68+.27*gustFront)*(1.-smoothstep(5.,27.,pixel));
      basinLight=mix(basinLight,facet,distinct);
      vec3 margin=mix(surface,broken,breeze);
      // At low altitude we see the two faces of a ripple separately.
      // Use the same filtered wave slopes that move the reflection. The
      // immersed face returns lake colour and the back catches the sky.
      float nearField=(1.-smoothstep(.14,.59,pixel))*smoothstep(1.6,12.,shore);
      // Crossing wavelets are carried by the underlying swell. Their
      // phase comes from metres along the wind, never screen coordinates.
      vec2 runUV=metres-vec2(.79*t,0.);
      vec2 curl=vec2(surfaceNoise(runUV*vec2(.47,.36)),
                     surfaceNoise(runUV.yx*vec2(.85,.74)+2.2*breakup));
      vec2 drift=metres+vec2(.53*breakup+.28*gustLine,.31*yaw)
                +.42*broadWave+vec2(.81*curl.x+.39*curl.y,.76*curl.y-.34*curl.x);
      vec3 riffle=waveBand(drift,t,vec4(5.67,9.31,14.2,21.7),
                           vec4(-1.43,2.48,-7.21,3.25),vec4(.52,2.39,4.43,3.18));
      // In a sheltered notch the reflected wall can cover the entire
      // water surface. Short waves still cross the longer wind shadow.
      float run=${id==='dixville'||id==='lofoten'?'.53+.45':'.22+.78'}*smoothstep(.20,.79,.37*gustFront+.24*breakup+.24*curl.x+.15*ramp);
      // Break up long regular crests with shorter, wind-stretched
      // patches. Fade by their own projected width during the turn.
      vec2 lanesUV=(drift-vec2(.96*t,0.))*vec2(2.95,1.18);
      float projected=length(fwidth(lanesUV));
      float patchSlope=(surfaceNoise(lanesUV)-.5)*(1.-smoothstep(.22,.86,projected));
      vec2 crinkle=(along*(.046*riffle.x+.44*patchSlope)+across*.056*riffle.y)*run;
      vec2 localSlope=crinkle+wave.xy*.82+irregular*.33;
      vec3 localN=normalize(vec3(localSlope.x,1.,localSlope.y));
      float incidence=clamp(dot(eye,localN),.015,1.);
      float localF=.0204+.9796*pow(1.-incidence,5.);
      float horizon=smoothstep(-.08,.18,2.*incidence*localN.y-eye.y);
      vec3 localSky=mix(reflection*.28,reflection,horizon);
      float back=clamp(7.*(eye.y-incidence)+.18*crest+.16*riffle.z,-1.,1.);
      vec3 under=mix(column,tint,.61)*clamp(1.+.31*back+.33*crest,.48,1.58);
      vec3 closeLight=mix(under,localSky,clamp(localF+.21*(1.-gustFront),0.,1.));
      closeLight*=clamp(1.+.76*back+.21*line,.29,1.92);
      vec2 flashSlope=halfRay.xz/max(.09,halfRay.y)-localSlope;
      float blur=.0018+.003*gustFront+.005*smoothstep(.04,.3,pixel);
      float flashSun=exp(-.5*dot(flashSlope,flashSlope)/blur);
      closeLight+=hue*light*(1.-land)*flashSun*.014/blur;
      vec3 wrinkled=mix(margin,closeLight,.51);
      wrinkled*=clamp(1.+run*(.16*riffle.z+.81*patchSlope-2.9*dot(eye.xz,crinkle)),.46,1.63);
      margin=mix(margin,wrinkled,nearField);
      return mix(margin,basinLight,reachMask*leeWater*${hasGlacialSilt(id)?'.86':'.94'});`:`return mix(surface,broken,breeze);`}
    }
    // Trace the visible surface of an irregular wind sea. Work in metres
    // in the wind frame. The long waves transport the short ripples.
    vec3 windCrests(vec3 base,sampler2D image,vec2 p,float t,float pixel,
                    float shore,vec3 eye,vec3 swell,vec3 packet,vec3 small,float gust,vec3 sun,float light,
                    float altitude,vec4 horizon){
      vec2 wind=normalize(reachWind+vec2(.0001));
      vec2 side=vec2(-wind.y,wind.x);
      vec2 q=vec2(dot(p,wind),dot(p,side));
      vec2 group=q-vec2(1.43*t,0.);
      float wake=surfaceNoise(group*vec2(.085,.19));
      float fetch=surfaceNoise((q.yx-vec2(.28,1.06)*t)*vec2(.17,.095));
      float train=surfaceNoise(group*vec2(.20,.23)+vec2(fetch,wake));
      vec4 x=vec4(1.39,1.94,2.38,4.37),y=vec4(-.33,1.18,-2.56,.86);
      vec4 k=sqrt(x*x+y*y);
      vec4 phase=x*q.x+y*q.y-sqrt(9.81*k)*t;
      phase+=vec4(4.,-5.1,6.3,3.2)*wake+vec4(-2.3,3.4,2.5,-5.2)*fetch;
      phase+=vec4(-.45,1.2,-2.3,1.9)*train;
      vec4 dx=dFdx(phase),dy=dFdy(phase);
      vec4 width=sqrt(dx*dx+dy*dy);
      vec4 pass=1.-smoothstep(vec4(.36),vec4(2.19),width);
      // Short wave trains ride the long gravity waves obliquely.
      // Resolve them independently so the ripple glint widens at distance.
      vec4 sx=vec4(5.18,8.9,13.9,17.1),sy=vec4(-4.3,3.5,.83,-11.8);
      vec4 sk=sqrt(sx*sx+sy*sy);
      vec4 detail=sx*q.x+sy*q.y-sqrt(9.81*sk)*t;
      detail+=vec4(8.3,-6.5,7.1,-5.1)*train+vec4(4.6,3.8,-4.9,-2.4)*wake;
      vec4 du=dFdx(detail),dv=dFdy(detail);
      vec4 fine=1.-smoothstep(vec4(.34),vec4(2.1),sqrt(du*du+dv*dv));
      float reach=smoothstep(1.,13.,shore)*(1.-smoothstep(1.2,5.6,pixel));
      // At the horizon a pixel spans whole groups. Convolve the
      // solar aureole with unresolved slope variance and retain the
      // resulting strip as the individual glints disappear.
      vec2 target=(eye.xz+sun.xz)/max(.12,eye.y+sun.y);
      float distanceFade=smoothstep(.19,2.4,pixel);
      float sunset=1.-smoothstep(.08,.29,sun.y);
      float broad=.016+.014*gust+.011*distanceFade;
      // The longer wind lanes stay resolved after individual crests
      // disappear. They shift the centre of the reflected sun sideways.
      float lanes=1.-smoothstep(2.,14.,pixel);
      vec2 taper=target-lanes*(swell.xy*.46+packet.xy*.29);
      float column=exp(-.5*dot(taper,taper)/broad);
      float glitter=clamp(.69+lanes*(2.3*(train-.5)+.74*packet.z),.23,1.36);
      vec3 aureole=mix(vec3(1.,.83,.67),vec3(1.,.48,.13),sunset);
      float skyPath=column*light*sunset*(.035+.89*distanceFade)*glitter*smoothstep(2.,15.,shore);
      vec3 farLight=base+aureole*skyPath/(1.+.57*skyPath);
      ${id==='acadia'?'':`
      // Above the lake, a single pixel spans whole wave groups. In
      // sheltered lanes the reflected hillside remains distinct. In
      // the wind, more facets return light from above that skyline.
      float across=length(vec2(dFdx(q.y),dFdy(q.y)));
      float alongWind=length(vec2(dFdx(q.x),dFdy(q.x)));
      float flight=smoothstep(39.,216.,altitude)*smoothstep(2.,28.,shore);
      if(flight>.0){
        vec2 reachUV=(q-vec2(1.4*t,0.))*vec2(.0019,.0041);
        float fetchLight=surfaceNoise(reachUV);
        vec2 drift=q+vec2(126.,85.)*fetchLight;
        float ripple=surfaceNoise(drift*vec2(.0061,.018)-vec2(.012*t,0.));
        // The long axis can lie along the viewing ray. Filter only
        // across the wave bands that fit inside the pixel.
        float narrow=1.-smoothstep(.19,.67,length(vec2(.0061*alongWind,.018*across)));
        float visibleBands=1.-smoothstep(.16,.68,length(vec2(.016*alongWind,.076*across)));
        float breaks=surfaceNoise(drift*vec2(.016,.076)+vec2(-.037*t,ripple));
        float windSpread=smoothstep(.26,.73,.47*fetchLight+.33*mix(.5,ripple,narrow)+.20*gust);
        windSpread=mix(windSpread,.5,smoothstep(50.,240.,pixel));
        float glancing=1.-smoothstep(.11,.77,eye.y);
        float lowAngle=1.-smoothstep(.09,.36,eye.y);
        float ridge=clamp(horizon.a,.0,1.);
        vec3 blue=mix(vec3(.202,.389,.602),vec3(.084,.184,.323),sunset);
        float forward=pow(clamp(dot(vec3(-eye.x,eye.y,-eye.z),sun),0.,1.),9.);
        vec3 dome=mix(blue,vec3(.97,.61,.36),forward*.49);
        vec3 reflection=horizon.rgb*vec3(.62,.82,.96);
        vec3 skyLight=mix(reflection,dome,(.31+.45*windSpread+.11*lowAngle)*(1.-.46*ridge));
        float skyShare=(.06+.45*glancing+.30*lowAngle)*(.78+.34*windSpread);
        vec3 body=base*mix(vec3(1.),vec3(.32,.56,.77),glancing);
        vec3 water=mix(body,skyLight,skyShare);
        float streak=(breaks-.5)*visibleBands*(.18+.33*glancing);
        water*=1.+(.24+.45*glancing)*(windSpread-.50)+streak;
        // Narrow glints are already integrated into the incoming light.
        // Preserve them as the reflected skyline widens in the wind.
        float highlight=smoothstep(.19,.53,dot(base,vec3(.23,.65,.12)));
        float sunLane=smoothstep(.51,.93,forward);
        farLight+=flight*(water-base)*(1.-.87*highlight)*(1.-.41*sunLane*light);
      }
      `}
      if(reach<.001)return farLight;
      float pressure=clamp(.28*fetch+.44*gust+.28*train,.0,1.);
      float strength=(.14+1.18*pressure)*${id==='acadia'||id==='lofoten'?'1.12':id==='surry'||id==='dixville'?'.62':hasGlacialSilt(id)?'.68':'.94'};
      vec4 weight=mix(vec4(1.12,.51,.76,.43),vec4(.43,1.14,.49,.93),smoothstep(.17,.87,wake));
      vec4 amplitude=weight*pass*strength*vec4(.077,.048,.033,.018);
      // Walk from the eye side of the crest toward the trough. Constrain
      // grazing displacement to the waves which are still resolved.
      vec2 view=vec2(dot(eye.xz,wind),dot(eye.xz,side));
      vec4 rate=(x*view.x+y*view.y)/max(.19,eye.y);
      float bound=dot(amplitude,vec4(1.));
      float high=bound,low=-bound;
      float upper=high-dot(amplitude,sin(phase+rate*high));
      float lower=low-dot(amplitude,sin(phase+rate*low));
      float z=0.;
      // Keep a bracket: the residual has opposite signs at the
      // extrema regardless of wave direction. Two refinements leave
      // one final interpolation without another height lookup.
      for(int i=0;i<2;i++){
        z=mix(low,high,clamp(-lower/max(.00001,upper-lower),.0,1.));
        float gap=z-dot(amplitude,sin(phase+rate*z));
        if(gap>0.){upper=gap;high=z;}else{lower=gap;low=z;}
      }
      z=mix(low,high,clamp(-lower/max(.00001,upper-lower),.0,1.));
      phase+=rate*z;
      vec4 gradient=-amplitude*cos(phase);
      vec2 tip=wind*dot(x,gradient)+side*dot(y,gradient);
      float cap=smoothstep(-.09,.10,z+.043*packet.z);
      detail+=vec4(1.27,-.49,.54,1.16)*cap;
      vec4 riffle=cos(detail)*fine/sk;
      vec2 chop=wind*dot(sx,riffle)+side*dot(sy,riffle);
      float run=smoothstep(.21,.91,.71*train+.29*gust);
      vec2 tilt=tip*(.83+.46*cap)+(.67+.57*cap)*(.64*swell.xy+.47*packet.xy+small.xy);
      tilt+=chop*(.023+.091*run)*strength*(.52+.71*cap);
      vec3 facet=normalize(vec3(tilt.x,1.,tilt.y));
      vec3 ray=reflect(-eye,facet);
      vec3 flatRay=vec3(-eye.x,eye.y,-eye.z);
      vec4 clip=textureMatrix*vec4(mix(flatRay,ray,.85),0.);
      vec2 at=clip.xy/max(.03,clip.w);
      float room=min(min(at.x,1.-at.x),min(at.y,1.-at.y));
      float valid=smoothstep(.002,.052,room)*smoothstep(.03,.19,clip.w);
      float level=.41+1.09*gust+2.16*smoothstep(.12,1.41,pixel);
      vec4 scene=textureLod(image,clamp(at,.003,.997),level);
      float visible=smoothstep(-.08,.115,ray.y);
      float incident=clamp(dot(eye,facet),.0,1.);
      float reflected=.0204+.9796*pow(1.-incident,5.);
      // A neighbouring crest blocks low, direct light in the trough.
      vec2 source=vec2(dot(sun.xz,wind),dot(sun.xz,side));
      vec4 along=x*source.x+y*source.y;
      float wall=dot(amplitude,sin(phase+along*1.09))-z-1.09*sun.y;
      float lee=1.-smoothstep(-.07,.07,wall);
      float sunward=smoothstep(-.24,.45,dot(facet,sun))*lee*light;
      vec3 under=base*vec3(.29,.46,.55)*(.47+.34*cap+.53*sunward);
      vec3 sky=mix(base*vec3(.91,1.05,1.18),scene.rgb,valid);
      float field=clamp(.054+reflected*1.24+.28*cap+.11*sunward,0.,1.);
      vec3 crest=mix(under,sky,visible*field);
      float veiling=smoothstep(-.04,.11,incident);
      crest=mix(base*.46,crest,veiling);
      crest*=.75+.55*cap+.23*sunward;
      ${hasGlacialSilt(id)?'crest+=base*vec3(.078,.21,.23)*(.77+.41*cap);':''}
      // Integrate the solar disk over unresolved short slopes. A peak
      // receives direct light even when a wave behind it reflects land.
      vec2 needed=target-tilt;
      vec2 error=vec2(dot(needed,wind),dot(needed,side));
      float spread=.0016+.0028*pressure+.009*(1.-dot(fine,vec4(.25)));
      float flash=exp(-.5*dot(error,error*vec2(.82,1.61))/spread);
      float energy=flash*(.008+.034*cap)*(.34+1.38*sunset)/spread;
      vec3 sunlight=mix(vec3(1.,.49,.15),vec3(1.,.94,.83),smoothstep(.07,.47,sun.y));
      crest+=sunlight*light*lee*energy/(1.+.31*energy)*veiling;
      float resolved=dot(pass,vec4(.25));
      base=farLight;
      crest+=aureole*skyPath*(.42+.37*lee);
      return mix(base,crest,reach*(.24+.54*resolved));
    }`;
  function streetLight(scene,params){
    const seen=new Set(),previous=[];
    scene.traverse(mesh=>{
      const m=mesh.material;
      if(!mesh.userData.streetLightReceiver||!m?.isMeshStandardMaterial||seen.has(m))return;
      seen.add(m);
      const compile=m.onBeforeCompile,key=m.customProgramCacheKey,base=key.call(m);
      previous.push([m,compile,key]);m.customProgramCacheKey=()=>base+'|street-tree-light';
      m.onBeforeCompile=function(shader,...args){
        compile.call(this,shader,...args);
        for(const n of ['approachGround','standFieldBounds','standFieldUV'])shader.uniforms[n]=params[n];
        shader.vertexShader='attribute float streetHeight;varying vec3 streetPoint;varying float aboveStreet;\n'+
          shader.vertexShader.replace('#include <project_vertex>',
            `#include <project_vertex>
            vec4 streetAt=vec4(transformed,1.);
            #ifdef USE_INSTANCING
              streetAt=instanceMatrix*streetAt;
            #endif
            streetPoint=(modelMatrix*streetAt).xyz;aboveStreet=streetHeight;`);
        shader.fragmentShader='uniform sampler2D approachGround;varying vec3 streetPoint;varying float aboveStreet;\n'+fieldSource+shader.fragmentShader;
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>', `
          float localWeight;vec4 stand=localStandField(streetPoint.xz,localWeight);
          float low=1.-smoothstep(.8,10.,aboveStreet);
          // On the street the crown interrupts direct sunlight. Enclosure at
          // the foot of a facade diminishes continuously with height.
          vec3 directShade=mix(vec3(1.),vec3(.47,.56,.68),stand.r*low*localWeight);
          outgoingLight*=directShade*(1.-.27*stand.g*localWeight*(.25+.75*low));
          #include <opaque_fragment>`);
      };
      m.needsUpdate=true;
    });
    return ()=>{for(const [m,c,k] of previous){m.onBeforeCompile=c;m.customProgramCacheKey=k;m.needsUpdate=true;}};
  }
  // The lake camera writes sky as uncovered. Opaque slopes have full
  // coverage and antialiased treetops contribute their own alpha. The
  // atlas reflection mip chain then filters the silhouette with its radiance.
  // Leave the visible sky and any other cameras fully opaque.
  function markSky(scene){
    scene.traverse(sky=>{
      const m=sky.material;
      if(sky.renderOrder!==-1000||!m?.isShaderMaterial||m.transparent||
         !m.vertexShader.includes('varying vec3 ray')||m.uniforms.skyCoverage)return;
      const coverage=m.uniforms.skyCoverage={value:1};
      const before=sky.onBeforeRender;
      sky.onBeforeRender=function(renderer,view,camera){
        before.apply(this,arguments);
        coverage.value=camera.userData.lakeReflection?0:1;
      };
      const end=m.fragmentShader.lastIndexOf('}');
      m.fragmentShader='uniform float skyCoverage;\n'+m.fragmentShader.slice(0,end)+
        '\n gl_FragColor.a=skyCoverage;\n'+m.fragmentShader.slice(end);
      m.needsUpdate=true;
    });
  }
  function water(T,scene,world){
    const id=world.region,glacial=['swiss','alaska'].includes(id),ocean=['lofoten','acadia'].includes(id);
    const body=glacial?'vec3(.069,.174,.163)':id==='crater'?'vec3(.022,.075,.152)':ocean?'vec3(.041,.090,.107)':'vec3(.056,.102,.078)';
    const bed=glacial?'vec3(.155,.271,.227)':id==='crater'?'vec3(.083,.222,.199)':ocean?'vec3(.126,.173,.153)':'vec3(.179,.172,.093)';
    const windSource=makeWindSource(id);
    let receivers=0;
    scene.traverse(mesh=>{
      const m=mesh.material;if(!mesh.isWater||!m?.uniforms?.mirrorSampler||m.userData.standWater)return;
      const atlas=m.fragmentShader.includes('gl_FragColor=vec4(radiance,alpha);');
      const classic=m.fragmentShader.includes('gl_FragColor = vec4( outgoingLight, alpha );');
      if(!atlas&&!classic)return;
      m.userData.standWater=true;receivers++;
      // The two glacial lakes use a non-mipmapped render target by
      // default. Filter their ridge silhouettes like the atlas lakes.
      if(classic){
        const mirror=m.uniforms.mirrorSampler.value;
        mirror.generateMipmaps=true;
        mirror.minFilter=T.LinearMipmapLinearFilter;
      }
      m.uniforms.reachWind=window.getCanopyWind(T,scene).uniforms.canopyDownwind;
      // Glints twinkle on the water's clock and take the hue of the sun light.
      let sunLight=null;scene.traverse(o=>{if(!sunLight&&o.isDirectionalLight)sunLight=o;});
      if(!m.uniforms.time||!sunLight)console.warn('Sun glitter: no water clock or sun light in '+id+'.');
      m.uniforms.coxClock=m.uniforms.time||{value:0};
      m.uniforms.coxSunColor={value:sunLight?sunLight.color:new T.Color(1,.62,.36)};
      let s=m.fragmentShader;
      const rainCell=atlas&&m.uniforms.stormTime&&s.includes('float showers=dropsNow(rainPass(p))');
      // The night coast was tuned on top of the layers below, so it keeps them.
      const ownSea=id==='acadia';
      if(atlas&&ownSea)s=s.replace('vec3 n=normalize(vec3(slope.x,1.,slope.y));',`
        float depthWindPatch;vec3 waveFace=windBreaks(normalSampler,p,time,footprint,depthWindPatch);
        vec2 lakeBreaks=waveFace.xy;
        slope=slope*mix(.48,1.24,depthWindPatch)+lakeBreaks*${ocean?'1.15':'.87'};
        vec3 packet=waveGroup(normalSampler,p,time,footprint,depthWindPatch,away,bank);
        vec3 surfacelets=nearRippleTrain(normalSampler,p,time,footprint,depthWindPatch);
        slope+=surfacelets.xy*${id==='surry'?'.54':ocean?'1.18':'.91'};
        slope+=packet.xy*${ocean?'1.22':id==='surry'?'.28':'.74'};
        vec3 n=normalize(vec3(slope.x,1.,slope.y));`).replace('gl_FragColor=vec4(radiance,alpha);',`
        float bankClear=exp(-waterDepth*${glacial?'.19':ocean?'.28':'.22'})*(1.-smoothstep(55.,125.,bank));
        float flecks=surfaceNoise(p*.086+v.xz*min(5.,waterDepth));
        vec3 waterMineral=mix(${body},${bed}*(.65+.61*flecks),bankClear);
        float skyPower=clamp(dot(skyVeil,vec3(.23,.62,.15)),.045,.84);
        waterMineral*=${id==='acadia'?'(.17+.34*skyPower)*(.72+.28*daylight)':'.30+.72*daylight+.47*skyPower'};
        {
        // A brown bed can be seen near the edge. As the path through
        // water lengthens, scattered skylight replaces those warm tones.
        // Resolve the moving facets against the cloud and hillside mirror.
        float littoral=(1.-smoothstep(125.,335.,viewDistance))*(1.-smoothstep(.52,2.4,footprint));
        vec2 covePos=p*.007;
        vec2 coveNoise=texture2D(normalSampler,covePos+vec2(.62,.154)).rg-.498;
        float channel=smoothstep(.22,.69,bankClear+.20*coveNoise.x);
        vec3 bedHue=waterMineral*mix(vec3(.60,.84,.92),vec3(1.23,1.11,.87),channel);
        vec3 bandColor=bedHue*(.54+.40*flecks+.16*coveNoise.x);
        float polar=(1.-fresnel)*(.24+.48*bankClear)*(1.-.76*littoral);
        radiance=mix(radiance,mix(waterMineral,bandColor,littoral)+reflectLight*fresnel*.82,polar);
        radiance+=reflectLight*(depthWindPatch-.45)*.13*(1.-fresnel);
        vec2 gustNormal=texture2D(normalSampler,p*vec2(.018,.009)-time*vec2(.008,.003)).rg-.498;
        vec2 crossNormal=texture2D(normalSampler,p.yx*vec2(.041,.029)+time*vec2(.006,.019)).gr-.498;
        float waveShade=clamp(.50+1.6*gustNormal.y+.90*crossNormal.x,0.,1.);

        vec4 sceneReturn=surfaceMirror(mirrorSampler,mirrorUV,v,slope+.031*gustNormal,bank,footprint,depthWindPatch);
        vec3 coveMirror=sceneReturn.rgb;
        float mirrorWeight=clamp(.13+.28*(1.-cosV)+.25*waveShade+.13*depthWindPatch,.12,.71);
        float bankFade=(1.-smoothstep(16.,118.,bank))*littoral;
        float bedSight=bankFade*exp(-waterDepth*.18)*(1.-fresnel);
        vec3 waterTint=mix(vec3(.29,.72,.84),vec3(.73,1.,.85),channel);
        vec3 column=mix(radiance*waterTint,bandColor,.27*bankClear);
        column*=.75+.52*waveShade;
        radiance=mix(radiance,column,bedSight*.93);
        radiance=mix(radiance,coveMirror,mirrorWeight*littoral*(1.-fresnel)*.83);
        // From a ridge the surface spans many metres per pixel. Rough
        // fetch returns a broad sky lobe. Sheltered water shows the ridge
        // itself. Blend by wind exposure, with less scattering at grazing.
        ${id==='acadia'?`
        // The night panorama is already reflected by the mirror camera.
        // Keep green and blue bands in quiet water between the foam lines.
        float airglowReach=smoothstep(9.,62.,bank)*(1.-smoothstep(12.,65.,footprint));
        // Mirror the emitted green and violet light only where the
        // reflected ray actually sees it, leaving the cliffs in silhouette.
        float ionLight=max(coveMirror.g-.78*coveMirror.r,coveMirror.b-.84*coveMirror.g);
        float aurora=smoothstep(.012,.116,ionLight);
        vec3 nocturne=coveMirror*vec3(.61,1.05,1.08);
        float stillWater=.22+.58*(1.-depthWindPatch);
        float lunarGlance=pow(1.-clamp(v.y,0.,1.),3.);
        float skyReturn=stillWater*(.16+.72*mirrorWeight)+aurora*(.24+.45*lunarGlance);
        // The landward side of each swell gathers the aurora into
        // short reflected streaks. Leave the white breaker itself clear.
        float flare=clamp(.42+.89*packet.z+.31*(waveShade-.5),.0,1.);
        float oceanFace=airglowReach*(1.-sceneReturn.a)*smoothstep(.03,.28,footprint);
        float luminous=smoothstep(.025,.14,ionLight);
        vec3 northLight=nocturne*(.51+1.09*flare);
        radiance=mix(radiance,nocturne,airglowReach*min(.84,skyReturn));
        radiance=mix(radiance,northLight+vec3(.001,.007,.012),
                     oceanFace*(.43+.37*luminous));
        `:`
        float offBank=smoothstep(2.,54.,bank)*(1.-smoothstep(14.,94.,footprint));
        float exposureWeight=smoothstep(.18,.93,depthWindPatch);
        float eyeHeight=clamp(v.y,.0,1.);
        float mirrorShare=.062+.92*pow(1.-eyeHeight,3.9);
        vec3 basinDye=${id==='crater'?'vec3(.003,.023,.082)':ocean?'vec3(.006,.043,.059)':'vec3(.008,.037,.031)'};
        vec3 skyScatter=mix(vec3(.049,.101,.14),skyVeil*.39,daylight);
        vec3 lakeColor=basinDye*(.45+.73*daylight);
        vec3 returnLight=mix(coveMirror,skyScatter,.58*exposureWeight*(1.-mirrorShare));
        vec3 openLight=mix(lakeColor,returnLight,mirrorShare+.16*exposureWeight*(1.-mirrorShare));
        // The width of the glitter path follows the distribution of
        // slopes facing the half vector. Use the low-frequency wind field
        // to widen the path when individual ripples no longer resolve.
        vec3 bisector=normalize(v+sunDirection);
        vec2 residual=bisector.xz/max(.15,bisector.y)-.48*n.xz;
        float spread=.038+.095*exposureWeight+.064*smoothstep(1.,8.,footprint);
        float alignment=exp(-.5*dot(residual,residual)/(spread*spread));
        float fleckScale=1.-smoothstep(.43,3.7,footprint);
        float solarPath=alignment*(.32+1.18*mix(.52,waveShade,fleckScale));
        float sunlit=visibleSun*daylight*smoothstep(.025,.13,sunDirection.y);
        vec3 returnTint=mix(vec3(1.,.54,.24),vec3(1.,.87,.67),smoothstep(.08,.42,sunDirection.y));
        // Bound the strongest reflection without clipping its warm shoulder.
        vec3 glints=returnTint*(1.58*solarPath/(1.+.69*solarPath))*sunlit;
        float windTint=mix(.24,.62,exposureWeight);
        radiance=mix(radiance,openLight,offBank*windTint);
        radiance+=offBank*glints;
        ${id==='lofoten'?`
        // On the fjord the wind gathers in long streaks. Quiet water returns
        // a copper-coloured reflection. The rougher streaks show blue sky
        // and the green light scattered back up through the water column.
        vec2 axis=normalize(reachWind+vec2(.0001,0.));
        vec2 stream=vec2(dot(p,axis),dot(p,vec2(-axis.y,axis.x)));
        float drift=surfaceNoise(stream/vec2(296.,113.)-vec2(.004*time,0.));
        // Break the long fetch up as the gusts curl around the headlands.
        vec2 eddy=vec2(drift,surfaceNoise(p/161.+drift*.42));
        vec2 wake=stream+vec2(-1.48*time,17.*depthWindPatch)+eddy*91.;
        float broad=surfaceNoise(wake/vec2(77.,52.));
        float threads=surfaceNoise(wake/vec2(29.,19.));
        float band=mix(broad,threads,.34*(1.-smoothstep(1.8,7.,footprint)));
        float roughWater=smoothstep(.22,.81,.74*band+.26*eddy.y);
        float shortSet=surfaceNoise(p*.072-time*vec2(.11,.05));
        float crest=sin(.15*stream.x+.21*stream.y+6.*broad+8.*shortSet-1.68*time);
        float facet=crest*(1.-smoothstep(1.4,8.,footprint));
        float ripples=(waveShade-.5)*(.33+.67*roughWater);
        float breakers=(shortSet-.5)*(1.-smoothstep(2.,9.,footprint));
        vec2 offset=vec2(.016*(waveShade-.5),.009*facet+.018*(band-.5)+.031*breakers);
        vec3 dusk=mix(coveMirror,texture2D(mirrorSampler,clamp(mirrorUV+offset,.002,.998),.20).rgb,.32);
        vec3 deep=mix(vec3(.003,.024,.042),vec3(.017,.123,.147),roughWater);
        vec3 steel=vec3(.066,.123,.186)*(.59+.63*band+.11*facet);
        vec3 sheen=mix(dusk,steel,.53*roughWater*(1.-.69*mirrorShare));
        vec3 inlet=mix(deep,sheen,clamp(.18+.86*mirrorShare+.24*band,0.,1.));
        float windReach=offBank*smoothstep(80.,360.,viewDistance);
        float patchiness=smoothstep(.20,.83,.48*drift+.52*depthWindPatch);
        radiance=mix(radiance,inlet+glints,(.29+.25*patchiness)*windReach);
        radiance*=1.+windReach*(.084*facet+.21*breakers+.38*ripples);
        float tide=(1.-smoothstep(9.,65.,bank))*smoothstep(70.,270.,viewDistance);
        float shoal=tide*(1.-smoothstep(4.,35.,footprint))*smoothstep(.22,.72,drift+.31*band);
        radiance=mix(radiance,vec3(.012,.123,.131)*(.68+.53*band),shoal*.60);`:''}
        `}
        float reflectedReach=smoothstep(1.5,24.,bank)*(1.-smoothstep(16.,86.,footprint));
        float lee=1.-smoothstep(.16,.85,depthWindPatch);
        float grazing=1.-clamp(v.y,.0,1.);
        float shine=.081+.18*lee+.59*grazing*grazing;
        vec3 quietWater=mix(waterMineral*vec3(.28,.55,.68),coveMirror,shine);
        radiance=mix(radiance,quietWater,reflectedReach*${id==='acadia'?'.18':id==='crater'?'.29':'.59'}*(.58+.42*lee));
        radiance=reflectedRidge(radiance,sceneReturn,v,depthWindPatch,bank,viewDistance,packet.z,
          ${id==='acadia'?'.31':id==='crater'?'.39':'1.'});
        ${id==='acadia'?'':`
        radiance=lakeReach(radiance,sceneReturn,basinDye*(.47+.82*daylight),v,p,time,
                             footprint,bank,depthWindPatch,packet,${id==='crater'?'.42':'.93'},sunDirection,sunlit);
        `}
        // On an open reach the sky breaks into warmer reflections on
        // the wave faces. Restrict the brightest flecks to the sun path.
        float openFace=smoothstep(1.,25.,bank)*(1.-smoothstep(3.5,10.,footprint));
        float facingSky=clamp(.51+packet.z*.71+.26*(waveShade-.5),0.,1.);
        radiance*=1.+openFace*(facingSky-.51)*.46;
        ${id==='acadia'?'':`
        float sparkling=pow(facingSky,4.);
        radiance+=openFace*returnTint*(.26+1.62*sparkling)*alignment*sunlit;`}
        // Small backlit crinkles collect into patches in the reflected sky.
        float glitterCrest=smoothstep(.52,.99,waveShade)*(.5+.5*depthWindPatch);
        radiance+=vec3(.056,.075,.079)*glitterCrest*littoral*daylight*visibleSun;
        }
        ${ocean?`
        float runup=bank-3.5*sin(.61*time+.075*dot(p,vec2(.52,.85)))+2.4*(flecks-.5);
        float spilling=(1.-smoothstep(1.2,7.,abs(runup-4.2)))*smoothstep(.22,.72,depthWindPatch+.25*fetch);
        float train=(1.-smoothstep(.0,.15+min(.10,.075*footprint),abs(fract(.108*bank-.105*time+.23*surfaceNoise(p*.073))-.53)));
        float breakerCoverage=spilling*train*(.18+.48*surfaceNoise(p*.39))*shoreExposure*(1.-smoothstep(1.7,4.,footprint));
        radiance=mix(radiance,clamp(.22*skyVeil+.46*reflectLight,vec3(.038),vec3(.76)),breakerCoverage);
        `:''}
        // A tilted facet reflects the bank at a different angle from
        // its neighbour. Keep the bank submerged under the nearby ripples.
        float skin=(1.-smoothstep(.11,.60,footprint))*(1.-smoothstep(71.,204.,viewDistance));
        float facetView=1.-clamp(dot(n,v),.0,1.);
        float mirrorF=.024+.976*pow(facetView,5.);
        float flatF=.024+.976*pow(1.-clamp(v.y,0.,1.),5.);
        float cover=skin*smoothstep(.6,5.,bank);
        vec3 deepCasting=waterMineral*vec3(.24,.57,.72);
        radiance=mix(radiance,deepCasting,cover*.34*(1.-mirrorF)*(1.-bankClear));
        // A succession of darker transmitted faces and bright sky-facing
        // backs interrupts the mirror between docks and exposed rock.
        float localTurn=dot(surfacelets.xy,v.xz);
        radiance*=1.+cover*clamp(.16*surfacelets.z-2.5*localTurn+.42*(mirrorF-flatF),-.56,.62);
        vec4 tiltedReturn=surfaceMirror(mirrorSampler,mirrorUV,v,slope+surfacelets.xy*.37,bank,footprint,depthWindPatch);
        vec3 tilting=tiltedReturn.rgb;
        radiance=mix(radiance,tilting,cover*clamp(.094+.55*mirrorF-.68*localTurn,.02,.73));
        ${id==='labrador'?`
        // The sheltered narrows have dark water between a thin gravel
        // shelf and the sky reflection. Preserve glancing tree reflections.
        float inletSight=(1.-smoothstep(110.,305.,viewDistance))*(1.-smoothstep(.54,2.7,footprint))*(1.-mirrorF);
        float bankDepth=smoothstep(.12,2.9,waterDepth);
        float flowLight=clamp(.46+.31*surfacelets.z+.46*packet.z,.0,1.);
        vec3 strait=mix(shoal,deep,bankDepth)*(.58+.49*flowLight);
        vec3 skyFacet=mix(reflectLight,tilting,.42+.38*depthWindPatch);
        vec3 tea=mix(strait,skyFacet,.045+.16*flowLight+.42*mirrorF);
        radiance=mix(radiance,tea,.77*inletSight);
        radiance*=1.-.41*(1.-smoothstep(0.,1.8,bank))*inletSight;
        `:''}
        radiance=facetLight(radiance,tilting,tiltedReturn.a,v,deep,sunDirection,${id==='acadia'?'0.':'visibleSun*daylight'},
                            waveFace,depthWindPatch,bank,footprint,p,time,normalSampler);
        radiance=windCrests(radiance,mirrorSampler,p,time,footprint,bank,v,
                            waveFace,packet,surfacelets,depthWindPatch,sunDirection,${id==='acadia'?'0.':'visibleSun*daylight'},
                            cameraPosition.y-worldPosition.y,tiltedReturn);
        radiance=inletReturn(radiance,mirrorSampler,normalSampler,mirrorUV,p,time,footprint,bank,
                             v,sunDirection,${id==='acadia'?'0.':'visibleSun*daylight'},depthWindPatch,
                             waveFace,waterMineral,bankClear);
        ${rainCell?`
        // Wind carries a rough patch past the shore, then fine ripples
        // persist in its lee as each impact dies away. Use the local rain
        // history shared by the airborne drops and wet ground.
        float drenched=waterHeld(rainPass(p),28.);
        float squall=max(showers,drenched*.84)*(1.-smoothstep(54.,175.,viewDistance));
        vec2 crossing=vec2(-stormDir.y,stormDir.x);
        vec2 run=vec2(dot(p,stormDir)-1.24*stormTime,dot(p,crossing));
        vec2 eddies=texture2D(normalSampler,run*vec2(.003,.009)).rg-.5;
        float scud=texture2D(normalSampler,run*vec2(.012,.039)+eddies*.12).r;
        float breaking=smoothstep(.30,.66,scud+eddies.g*.29);
        float choppy=clamp(.48+.5*surfacelets.z+.82*dot(slope,stormDir),0.,1.);
        vec3 stormBed=vec3(.019,.055,.069)*(.51+.54*daylight);
        vec3 silver=clamp(skyVeil,vec3(.085),vec3(.58))*vec3(.77,.94,1.);
        vec3 runLight=mix(stormBed,silver,.66*breaking*choppy);
        vec3 roughened=mix(runLight,tilting,.11+.63*mirrorF);
        radiance=mix(radiance,roughened,squall*.82*(1.-.42*bankClear));
        // Let the sharp rings dissolve first in the roughest water.
        radiance+=rainDetail*(1.-.73*breaking)*clamp(ringSheen,-.19,.57)*vec3(.095,.124,.143);
        `:''}
        gl_FragColor=vec4(radiance,alpha);`);
      // Short waves ride in the gusts and die in the slicks. Sheltered water
      // sees less wind than the open fetch of a large lake.
      const breeze={surry:.5,crater:.8,dixville:.55,yosemite:.7,labrador:.85,lofoten:.85,moosehead:.9}[id]??1;
      const unresolved=s.includes('float waveVariance')?'waveVariance':'0.';
      // The new open water goes straight after the basic sum, so that the gust
      // front, the backwash, the rain and the weather still lie on top of it.
      const summed=/vec3 radiance=mix\(body\*[^;]*;/;
      if(atlas&&!ownSea&&!(summed.test(s)&&s.includes('vec3 n=normalize(vec3(slope.x,1.,slope.y));')))
        throw new Error('Open water shader anchor missing');
      // Inland water has no surf: the air is still under a bank and the bed
      // shows through the shallows. Sea coasts keep their swash and swell.
      const inland=!ocean&&id!=='milford';
      // Absorption per metre. Humic lakes swallow blue as well as red.
      const murk={winnipesaukee:'.44,.13,.15',crater:'.42,.07,.04',yosemite:'.45,.10,.09',
        moosehead:'.48,.22,.34',labrador:'.55,.32,.58',surry:'.60,.34,.60'}[id]??'.50,.26,.40';
      if(atlas&&!ownSea&&inland){
        const train=/float incident=mix\([^;]*;/;
        if(!train.test(s))throw new Error('Shore train anchor missing');
        // A swell parallel to the bank ruled a lake with evenly spaced lines.
        s=s.replace(train,line=>line+'\n        incident*=.10;');
      }
      if(atlas&&!ownSea)s=s.replace('vec3 n=normalize(vec3(slope.x,1.,slope.y));',`
        float coxGust=coxGustField(p,time,footprint);
        slope*=mix(1.,mix(.38,.92,coxGust),smoothstep(0.,11.,bank));${inland?`
        // Cat's paws stand out sharply from the glassy water between them.
        slope*=mix(1.,.80+.75*coxGust*coxGust,smoothstep(4.,30.,bank));
        // Where the wind leaves a bank the water starts glassy and the waves
        // grow downwind; on the windward side they arrive almost to the stones.
        float coxLee=smoothstep(-.35,.55,dot(away,normalize(reachWind+vec2(.0001))));
        float coxShelter=mix(3.,24.,coxLee)*(.35+1.3*surfaceNoise(p*.047+7.3));
        float coxCalm=mix(.14,1.,smoothstep(0.,coxShelter,bank));
        slope*=coxCalm;
        // Wind ripples a few tens of centimetres long: steep enough to show
        // from a low glide, thickest in the gusts, mip-filtered to flat far off.
        vec2 coxDrift=normalize(reachWind+vec2(.0001));
        float coxBend=surfaceNoise(p*.11);
        vec2 coxWarp=vec2(coxBend,coxBend*coxBend)*.55;
        vec2 coxNear=texture2D(normalSampler,p*.173+coxWarp-coxDrift*time*.085).rg-.498;
        vec2 coxFiner=texture2D(normalSampler,mat2(.62,.78,-.78,.62)*p*.461-coxWarp.yx+vec2(.071,-.094)*time).rg-.498;
        // Fade before the tiles of the picture line up into a weave far off.
        slope+=(coxNear*1.1+coxFiner*.9)*(.16+2.1*coxGust*coxGust)*coxCalm*${breeze.toFixed(2)}
          *(1.-smoothstep(.12,.55,footprint));`:`
        float coxCalm=1.;`}${id==='labrador'&&s.includes('float reach=berteEdge')?`
        // Ripples are small in the lee of the narrows: the moored aircraft
        // and the banks stay legible in broken reflection.
        slope*=mix(1.,.17,reach);`:''}
        vec3 n=normalize(vec3(slope.x,1.,slope.y));`).replace(summed,sum=>sum+`
        float coxMss=.0008+(${unresolved}*mix(.15,.8,coxGust)
          +${breeze.toFixed(2)}*(.35+.65*fetch)*(.0018+.020*coxGust))*coxCalm;${id==='labrador'&&s.includes('float reach=berteEdge')?`
        // The narrows lie in the lee of the spruce, so the banks stay mirrored;
        // falling drops add a fine roughness of their own.
        coxMss*=mix(1.,.07,reach);${rainCell?'coxMss+=.00045*showers;':''}`:''}${inland?`
        // A littoral shelf of uneven depth, seen down through the water and
        // lit from above: down and back up, each channel fading at its own rate.
        vec3 coxBelow=${openWaterTint[id]??'vec3(.010,.022,.022)'}*(.35+.60*daylight);
        if(bank<28.){
          float coxDeep=.03+bank*(.05+.11*surfaceNoise(p*.061+2.9))
            +max(0.,bank-7.)*.30*surfaceNoise(p*.027+11.)+max(0.,bank-16.)*.25;
          vec3 coxRay=refract(-v,n,.75019);
          float coxSlant=1./max(.4,-coxRay.y);
          vec3 coxClear=exp(-coxDeep*(coxSlant+1.25)*vec3(${murk}))*(1.-smoothstep(18.,28.,bank));
          vec2 coxFloor=p+coxRay.xz*min(coxDeep*coxSlant,4.);
          // Sand tongues, silted cobble and beds of weed, not one gravel carpet.
          // The stone photograph repeats every two metres, so from height only
          // its mean is kept and unrepeated mottling varies the shelf.
          float coxMottle=surfaceNoise(coxFloor*.55+8.3);
          float coxSand=smoothstep(.46,.70,surfaceNoise(coxFloor*.13+vec2(4.1,9.7)));
          float coxWeed=smoothstep(.46,.78,.62*surfaceNoise(coxFloor*.23)+.38*surfaceNoise(coxFloor*.71+5.7))
            *smoothstep(.4,1.1,coxDeep);
          vec3 coxStone=mix(viewDistance<330.?gravel:vec3(.17,.15,.11),vec3(.17,.15,.11),
            smoothstep(.02,.12,footprint))*vec3(.52,.47,.38)*(.68+.64*mix(coxMottle,.5,smoothstep(.4,1.6,footprint)));
          coxStone=mix(coxStone,vec3(.105,.080,.044),coxSand*.8);
          coxStone=mix(coxStone,vec3(.030,.036,.014),coxWeed*.65);
          vec3 coxLight=vec3(1.,.84,.64)*max(sunDirection.y,0.)*1.3*visibleSun+skyVeil*.95;
          coxBelow=mix(coxBelow,coxStone*coxLight*daylight,coxClear);
        }`:`
        vec3 coxBelow=body*.8*mix(.65,1.,visibleSun);`}
        vec3 coxSky;float coxShare;
        vec3 coxWater=coxOpenWater(mirrorSampler,mirrorUV,v,n,coxMss,bank,viewDistance,
          ${id==='lofoten'?'mix(vec3(.003,.027,.036),vec3(.010,.058,.058),exp(-waterDepth*.24)*(1.-smoothstep(8.,60.,bank)))*mix(.65,1.,visibleSun)':'coxBelow'},sunDirection,visibleSun*daylight,coxSky,coxShare);
        radiance=mix(radiance,coxWater,${inland?'1.':'smoothstep(1.5,11.,bank)'});${ocean?`
        // Swell still breaks white along the open shore.
        float coxRunup=bank-3.5*sin(.61*time+.075*dot(p,vec2(.52,.85)))+2.4*(surfaceNoise(p*.31)-.5);
        float coxSpill=(1.-smoothstep(1.2,7.,abs(coxRunup-4.2)))*smoothstep(.22,.72,coxGust+.25*fetch);
        float coxTrain=1.-smoothstep(0.,.15+min(.10,.075*footprint),
                                     abs(fract(.108*bank-.105*time+.23*surfaceNoise(p*.073))-.53));
        float coxSurf=coxSpill*coxTrain*(.18+.48*surfaceNoise(p*.39))*shoreExposure*(1.-smoothstep(1.7,4.,footprint));
        radiance=mix(radiance,clamp(.22*skyVeil+.46*reflectLight,vec3(.038),vec3(.76)),coxSurf);`:''}`);
      // Rain on a small lake roughens it (coxMss above); it lays no colour on
      // it. Rings show near the eye, and what stands in the water meets it.
      if(atlas&&id==='labrador')s=s.replace('gl_FragColor=vec4(radiance,alpha);',`${rainCell?`
        // Countless splash crowns scatter a little sky: pewter, not black.
        radiance+=rainDetail*clamp(ringSheen,-.19,.57)*vec3(.028,.034,.040)
          +showers*vec3(.006,.008,.012);`:''}
        radiance*=1.-.6*(1.-smoothstep(.12,1.7,bank));${s.includes('float otterContact=0.')?`
        // Overcast light: a close dark line at the floats, only a faint cast shade.
        radiance*=(1.-.7*smoothstep(.12,.85,otterContact/.23))*(1.-.5*otterShade);`:''}
        gl_FragColor=vec4(radiance,alpha);`);
      if(atlas&&rainCell&&id!=='labrador')s=s.replace('gl_FragColor=vec4(radiance,alpha);',`
        float bankClear=exp(-waterDepth*.22)*(1.-smoothstep(55.,125.,bank));
        vec3 surfacelets=nearRippleTrain(normalSampler,p,time,footprint,coxGust);
        vec3 tilting=coxSky;float mirrorF=coxShare;
        float drenched=waterHeld(rainPass(p),28.);
        float squall=max(showers,drenched*.84)*(1.-smoothstep(54.,175.,viewDistance));
        vec2 crossing=vec2(-stormDir.y,stormDir.x);
        vec2 run=vec2(dot(p,stormDir)-1.24*stormTime,dot(p,crossing));
        vec2 eddies=texture2D(normalSampler,run*vec2(.003,.009)).rg-.5;
        float scud=texture2D(normalSampler,run*vec2(.012,.039)+eddies*.12).r;
        float breaking=smoothstep(.30,.66,scud+eddies.g*.29);
        float choppy=clamp(.48+.5*surfacelets.z+.82*dot(slope,stormDir),0.,1.);
        vec3 stormBed=vec3(.019,.055,.069)*(.51+.54*daylight);
        vec3 silver=clamp(skyVeil,vec3(.085),vec3(.58))*vec3(.77,.94,1.);
        vec3 runLight=mix(stormBed,silver,.66*breaking*choppy);
        vec3 roughened=mix(runLight,tilting,.11+.63*mirrorF);
        radiance=mix(radiance,roughened,squall*.82*(1.-.42*bankClear));
        // Let the sharp rings dissolve first in the roughest water.
        radiance+=rainDetail*(1.-.73*breaking)*clamp(ringSheen,-.19,.57)*vec3(.095,.124,.143);
        gl_FragColor=vec4(radiance,alpha);`);
      // Swiss and Alaska: one body of glacial water under one mirror, with the
      // optics of the other open lakes. Colour layers stacked over it painted
      // blotches, so only the bank treatment follows.
      if(classic){
        const swiss=id==='swiss';
        // Upwelling light from suspended rock flour, linear: open water, and the
        // heavier pale load where meltwater arrives or the shelf is near.
        const deep=swiss?'vec3(.006,.082,.090)':'vec3(.066,.101,.090)';
        const pale=swiss?'vec3(.036,.178,.162)':'vec3(.120,.172,.150)';
        // The bed pass under this shares the flour colour (linear).
        m.uniforms.waterColor.value.setRGB(...(swiss?[.036,.170,.160]:[.110,.162,.142]));
        // Cirque walls shelter Oeschinensee; the glacier sends wind down Mendenhall.
        const breeze=swiss?'.55':'.5';
        // The Fründen stream and the two braids under the east wall bring the
        // melt in. The Alaskan water shader already maps its plume from the ice.
        const plume=swiss?`
        vec2 cxAt=worldPosition.xz;
        float cxReach=min(length(cxAt-vec2(498.,739.)),
                          min(length(cxAt-vec2(765.,476.)),length(cxAt-vec2(835.,421.))))
          +110.*(surfaceNoise(cxAt*.0093-vec2(.011,.004)*time)-.5);
        float cxPlume=exp(-cxReach*cxReach/36000.);`:'float cxPlume=flour;';
        s=s.replace('vec3 surfaceNormal=normalize',`
        float cxGust=coxGustField(worldPosition.xz,time,pixel);
        // Resolved waves ride in the cat's paws and lie down in the slicks.
        slope*=mix(1.,mix(.38,.92,cxGust),smoothstep(0.,11.,edgeDistance));
        // Metre ripples break the near mirror and the glitter into facets.
        vec3 packet=waveGroup(normalSampler,surface,time,pixel,cxGust,edgeNormal,edgeDistance);
        vec3 surfacelets=nearRippleTrain(normalSampler,surface,time,pixel,cxGust);
        slope+=surfacelets.xy*.6;
        vec3 surfaceNormal=normalize`).replace('gl_FragColor = vec4( outgoingLight, alpha );',`
        // The same 49 m strip can hold a shallow fan or a near-vertical wall.
        float fanDepth=max(.0,min(littoral.y,edgeDistance*(.095+.43*littoral.z)));
        ${plume}
        float cxCloud=surfaceNoise(worldPosition.xz*vec2(.0031,.0052)+surfaceNoise(worldPosition.xz*.0017)*2.2);
        ${swiss?`// A steep limestone bank drops away at once; a fan keeps a broad shelf.
        float cxShelf=(.45+.35*cxCloud)*(1.-smoothstep(2.,mix(64.,14.,clamp(littoral.z*1.6,0.,1.))
          *(.35+1.3*surfaceNoise(worldPosition.xz*.021)),edgeDistance));
        float cxLoad=max(cxPlume,cxShelf);`:'float cxLoad=cxPlume;'}
        vec3 cxBody=mix(${deep},${pale},clamp(cxLoad,0.,1.))*(.92+.16*cxCloud)*(.75+.25*lakeSun);
        ${swiss?'':`// The braided delta bars show through where a hand's depth covers them.
        cxBody=mix(cxBody,vec3(.165,.156,.128)*(.75+.25*lakeSun),.8*exp(-1.6*fanDepth));`}
        // The imagery tint and the moored hulls still act on the upwelling light.
        ${s.includes('vec3 mendPigment(')?'cxBody=mendPigment(cxBody,observedBase,.56*mendBoundary(surface)*observedField.a,.22);':''}
        ${s.includes('float skiffShadow')?'cxBody*=1.-skiffShadow;':''}
        float cxMss=.0006+.004*front+waveVariance*mix(.15,.8,cxGust)
          +${breeze}*(.35+.65*smoothstep(4.,140.,edgeDistance))*(.0018+.020*cxGust);
        vec3 mountain;float cxShare;
        vec3 cxWater=coxOpenWater(mirrorSampler,projection,eyeDirection,surfaceNormal,cxMss,edgeDistance,
          distance,cxBody,sunDirection,lakeSun,mountain,cxShare);
        // The shallows keep their refracted bed; a passing gust darkens the face.
        // Far off, where the refracted margin below fades out, wet gravel replaces
        // the bed pass, which otherwise draws a bright line round the lake.
        float cxFar=smoothstep(81.,196.,distance);
        vec3 cxGravel=${swiss?'vec3(.078,.088,.078)':'vec3(.118,.124,.112)'}
          *(.75+.25*lakeSun)*(.72+.56*surfaceNoise(worldPosition.xz*.11));
        outgoingLight=mix(mix(outgoingLight,cxGravel,cxFar),cxWater,
          mix(smoothstep(1.,11.,edgeDistance),smoothstep(-3.5,2.5,edgeDistance),cxFar));
        ${swiss?'':`// Air carried into the lake by Nugget Creek stays on top.
        outgoingLight=mix(outgoingLight,vec3(.53,.63,.62),entrained*.45);`}
        float iceF=pow(1.-clamp(dot(eyeDirection,surfaceNormal),0.,1.),5.);
        float faceLight=clamp(.49+packet.z*.87+.21*(shortWaves.z-.5),0.,1.);
        // Keep the wet margin legible inside the open water.
        // The fine sediment stays on the bed while a moving lens refracts it.
        {
          float shallows=(1.-smoothstep(6.,20.,edgeDistance))*(1.-smoothstep(81.,196.,distance));
          vec2 footprintX=dFdx(surface),footprintY=dFdy(surface);
          if(shallows>.001){
            vec2 grains=textureGrad(normalSampler,surface*.119,footprintX*.119,footprintY*.119).rg-.5;
            float bar=surfaceNoise(surface*.23);
            float strand=smoothstep(.23,.79,.63*bar+.37*surfaceNoise(surface*.69));
            float washLine=edgeDistance-.1-1.72*strand+wash+.55*grains.y;
            float submerged=smoothstep(-.24,.61,washLine);
            float path=max(.0,washLine)*clamp(.093+.31*littoral.z,.108,.28);
            float columnDepth=mix(path,fanDepth,smoothstep(4.,15.,washLine));
            vec3 bent=refract(-eyeDirection,surfaceNormal,.7502);
            vec2 bottom=surface+bent.xz*columnDepth/max(.54,-bent.y);
            mat2 turn=mat2(.79,.613,-.613,.79);
            vec2 field=turn*bottom*.194;
            vec3 stone=textureGrad(stoneShelf,field,turn*footprintX*.194,turn*footprintY*.194).rgb;
            vec3 grit=textureGrad(bedGrain,bottom*.35,footprintX*.35,footprintY*.35).rgb*2.-1.;
            float crownLight=dot(normalize(vec3(grit.x,.84,grit.y)),sunDirection);
            float pebble=clamp(.14+1.86*dot(stone,vec3(.25,.6,.15))+.42*crownLight,.25,1.91);
            vec3 sand=mix(vec3(.108,.084,.061),vec3(.374,.301,.186),bar);
            vec3 shelf=mix(sand,stone*stone,.58)*pebble;
            vec2 rays=bottom*.91+vec2(time*.24,-time*.18)+.71*grains;
            float focal=abs(sin(3.1*rays.x+sin(1.66*rays.y))+cos(3.4*rays.y+.8*sin(rays.x*2.16)));
            float focus=1.-smoothstep(.02,.21+pixel,focal);
            shelf*=.48+.56*lakeSun+.63*focus*submerged*lakeSun*(1.-smoothstep(.08,.31,pixel));
            // Glacier silt hides the Mendenhall bed within a hand's depth.
            vec3 transmission=exp(-columnDepth*vec3(${swiss?'2.33,1.14,.89':'5.1,3.8,3.4'})/max(.56,-bent.y));
            vec3 bodyLight=${pale};
            vec3 columnLight=mix(bodyLight*(.56+.56*lakeSun),shelf,transmission);
            float ridge=clamp(.037+.85*iceF+.12*max(.0,surfacelets.z),.0,.89);
            vec3 skim=mix(columnLight,mountain,ridge);
            skim*=clamp(1.+.68*surfacelets.z+.51*(faceLight-.5),.42,1.52);
            float curl=shoreBeat(surface,max(.0,washLine),time);
            float crest=max(.0,curl+.43*grains.x);
            // Fade by pixel coverage, or the lip stays one pixel wide at any range.
            float toe=(1.-smoothstep(.01,.22+pixel*.62,abs(washLine-.16)))*(.22/(.22+pixel*.62));
            float wake=exp(-.48*max(.0,washLine))*crest*crest;
            // A sheltered mountain lake shows a broken wet glint, not surf lines.
            skim+=vec3(.47,.54,.51)*(.05*wake+.30*toe*crest*strand)*(.48+.52*lakeSun);
            vec3 cobbles=textureGrad(pebbleBed,surface*.46,footprintX*.46,footprintY*.46).rgb;
            vec3 shingle=mix(shelf*.41,cobbles*cobbles*vec3(.42,.51,.56),.68);
            float gleam=1.-smoothstep(.0,1.58,-washLine);
            vec3 wetRim=shingle*(.52+.64*strand)+mountain*(.014+.092*gleam)*(.42+.58*bar);
            vec3 wet=mix(wetRim,skim,submerged);
            ${swiss?`// Wet limestone continues beyond the moving wash to the
            // edge of the lake polygon. Use the local pebble scan to soften this boundary.
            float rim=1.-smoothstep(.18,2.86,washLine+.81*strand-.28);
            vec3 gravelEdge=vec3(.043,.062,.054)*(.37+.98*bar+.32*crownLight)
                         *(.46+1.3*dot(cobbles,vec3(.26,.62,.12)));
            wet=mix(wet,gravelEdge,.97*rim);`:''}
            outgoingLight=mix(outgoingLight,wet,shallows*mix(.985,.55-.2*iceF,smoothstep(.0,5.1,washLine)));
          }
        }
        gl_FragColor = vec4( outgoingLight, alpha );`);
      }
      m.fragmentShader=windSource+'\n'+s;m.needsUpdate=true;
    });
    if(receivers)markSky(scene);
    return receivers;
  }
  return {fieldSource,terrain,water,streetLight};
})();
