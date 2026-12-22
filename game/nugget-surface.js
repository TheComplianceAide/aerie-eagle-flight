// Nugget Falls has its own colorized point returns, measured canopy and relief.
// No glacier, calving, tundra or visitor-center bank lies inside this survey.
window.nuggetSurfaceShader=function nuggetSurfaceShader(localUV){
  return `
    uniform sampler2D localPhoto,outerPhoto,ridgeRock,ridgeNormal,groundScan;
    uniform vec3 sun;
    uniform bool linearOutput;
    varying vec4 landformHorizon;
    varying vec3 p,n;
    ${window.aerieCloseMaterial?.fieldShader||''}
    float brightness(vec3 color){return dot(color,vec3(.25,.59,.16));}
    vec3 grains(vec2 uv,float tile){
      vec2 cell=vec2(mod(tile,4.),floor(tile*.25));
      return texture2D(groundScan,(cell+.015625+.96875*abs(mod(uv,2.)-1.))*.25).rgb;
    }
    float nHash(vec2 c){vec3 q=fract(vec3(c.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
    float nNoise(vec2 c){vec2 i=floor(c),f=fract(c);f=f*f*(3.-2.*f);
      return mix(mix(nHash(i),nHash(i+vec2(1.,0.)),f.x),mix(nHash(i+vec2(0.,1.)),nHash(i+1.),f.x),f.y);}
    // Jointed bedrock in wall coordinates: tone, facet tilt and the open joint
    // round each block. Hard edged, where the colorized returns are a smear.
    vec4 nBlocks(vec2 at,float px){
      vec2 base=floor(at);float near=9.,next=9.;vec2 best=base;
      for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
        vec2 cell=base+vec2(i,j),seed=cell+.5+(vec2(nHash(cell),nHash(cell+17.3))-.5)*.9;
        float away=abs(at.x-seed.x)+abs(at.y-seed.y)*1.15;
        if(away<near){next=near;near=away;best=cell;}else next=min(next,away);
      }
      float open=step(.46,nHash(best+3.1));
      float joint=(1.-smoothstep(.02,.06+px*1.2,next-near))*open*(1.-smoothstep(.25,.6,px));
      return vec4(nHash(best+41.7),vec2(nHash(best+7.7),nHash(best+29.))-.5,joint);
    }
    // Alder and willow crowns, one to a cell: cover, light and contact shadow.
    vec3 nScrub(vec2 at,vec2 toSun,float fill,float px){
      vec2 w=at+(vec2(nNoise(at*2.3),nNoise(at*2.3+7.3))-.5)*.55;
      w+=(vec2(nNoise(at*7.1),nNoise(at*7.1+3.9))-.5)*.20*(1.-smoothstep(.07,.28,px));
      vec2 cell0=floor(w-.5);
      float cover=0.,shade=0.,light=1.,top=-1.,soft=clamp(px*.45,.02,.35);
      for(int j=0;j<2;j++)for(int i=0;i<2;i++){
        vec2 cell=cell0+vec2(i,j),root=cell+.5+(vec2(nHash(cell),nHash(cell+17.3))-.5)*.86;
        float m=nHash(cell+41.7);
        if(nNoise(root/6.3)*.62+nNoise(root/2.3+19.)*.38+(m-.5)*.24>.16+.70*fill)continue;
        float tall=nHash(cell+5.9),r=.24+.62*tall*sqrt(tall);
        vec2 q=w-root;float dist=length(q)/r;
        shade=max(shade,1.-smoothstep(.78,1.18,length(q+toSun*r*.9)/r));
        float in_=1.-smoothstep(1.-soft/r,1.+soft/r,dist),height=(1.-dist*dist)*r;
        if(in_>0.&&height>top){top=height;light=.92+.44*clamp(dot(q/r,toSun),-1.,.9)+.18*(1.-dist)+.40*(m-.5);}
        cover=max(cover,in_);
      }
      light*=.40+1.20*(mix(.5,nNoise(w*4.4),1.-smoothstep(.16,.42,px))*.62+mix(.5,nNoise(w*10.+4.),1.-smoothstep(.06,.17,px))*.38);
      return vec3(cover,light,shade);
    }
    // Grey schist and greywacke with ledges, joints, wet streaks and torn alder.
    vec3 nWall(vec3 face,float cover,float sunSeen,float sky){
      float px=length(fwidth(p))+.001;
      vec3 q=p+5.*(vec3(nNoise(p.xz/19.),nNoise(p.xy/23.+5.),nNoise(p.zy/17.+9.))-.5);
      vec2 wall=vec2(q.x*.56+q.z*.83,q.y+.21*q.x-.12*q.z);
      vec4 big=nBlocks(wall/vec2(8.5,5.2),px/6.),small=nBlocks(wall/vec2(2.3,1.5)+31.,px/1.8);
      float near=1.-smoothstep(.35,1.1,px);
      vec3 photo=texture2D(ridgeRock,wall/vec2(21.,13.)+vec2(.13,.58)).rgb;
      float grain=brightness(photo);
      float mineral=clamp(.18+.42*big.x+.24*small.x*near+1.25*(grain-.40)+.55*(nNoise(wall/vec2(14.,3.))-.5),0.,1.);
      vec3 stone=mix(vec3(.205,.228,.246),vec3(.525,.540,.540),mineral);
      stone*=1.+.50*(nNoise(mat2(.8,.6,-.6,.8)*wall/.42)-.5)*(1.-smoothstep(.12,.4,px));
      vec3 turned=normalize(face+vec3(big.y,big.z*.7,big.y*-.6)*.95+vec3(small.y,small.z,small.y*.5)*.55*near);
      // Beds dip gently: a lit ledge top over its own shaded riser.
      float bed=(wall.y+.10*wall.x)/6.5+.9*(nNoise(wall/vec2(23.,9.))-.5),step_=fract(bed);
      float broken=smoothstep(.30,.55,nNoise(vec2(wall.x/7.,floor(bed)*3.7)));
      float tread=smoothstep(.83,.88,step_)*broken,riser=smoothstep(.56,.80,step_)*(1.-smoothstep(.80,.84,step_))*broken;
      stone*=1.-.52*riser;stone=mix(stone,vec3(.555,.562,.552),tread*.55);
      stone*=1.-.62*big.w-.38*small.w*near;
      float seep=smoothstep(.60,.70,nNoise(vec2(wall.x/2.9,p.y/47.)))*smoothstep(.35,.65,nNoise(vec2(wall.x/9.,p.y/13.)));
      stone*=1.-.42*seep;
      stone=mix(stone,vec3(.590,.625,.530),smoothstep(.66,.74,nNoise(wall/3.3+3.))*.42*(1.-seep));
      // Moss and sedge hold on the treads and in wet joints.
      float turf=clamp(tread*smoothstep(.34,.56,nNoise(wall/vec2(5.,2.)+8.))+big.w*smoothstep(.45,.65,nNoise(wall/4.))
                       +smoothstep(.62,.70,nNoise(wall/vec2(16.,11.)+2.)*.7+nNoise(wall/3.7)*.3+.20*(cover-.5)),0.,1.);
      vec3 herb=mix(vec3(.180,.250,.098),vec3(.385,.385,.185),smoothstep(.3,.7,nNoise(wall/2.7)*.6+nNoise(wall/.8+4.)*.4));
      herb*=1.+.60*(nNoise(mat2(.6,-.8,.8,.6)*wall/.55)-.5)*(1.-smoothstep(.16,.5,px));
      vec3 ground=mix(stone,herb,turf);
      vec2 toSun=normalize(sun.xz+vec2(.001));
      float fill=clamp(.04+.50*cover+.30*tread-.34*smoothstep(.30,.60,1.-n.y)+1.15*(nNoise(p.xz/47.+11.)-.5),0.,.80);
      vec2 at=(p.xz+p.y*vec2(.20,-.17))/3.4;
      float crownPx=px/3.4;
      vec3 bush=vec3(fill*.78,1.,fill*.30);
      if(crownPx<.85)bush=mix(nScrub(at,toSun,fill,crownPx),bush,smoothstep(.42,.85,crownPx));
      ground*=1.-.56*bush.z*(1.-bush.x);
      vec3 leaf=mix(vec3(.130,.200,.100),vec3(.245,.312,.122),nNoise(at/2.3))*bush.y;
      leaf*=1.+.55*(nNoise(p.xz/.6+p.y*.9)-.5)*(1.-smoothstep(.2,.55,px));
      ground=mix(ground,leaf,bush.x);
      vec3 shading=normalize(mix(turned,n,bush.x));
      float toLight=max(0.,dot(shading,sun));
      vec3 lit=vec3(.93,.95,.95)*(.46+.74*clamp(shading.y*.6+.4,0.,1.))*(.82+.18*sky)*(1.-.30*sunSeen*toLight)
              +vec3(.45,.39,.30)*sunSeen*(.20+.80*sqrt(toLight));
      return ground*lit;
    }
    void main(){
      vec4 observed=texture2D(localPhoto,${localUV});
      vec3 normal=normalize(n);
      float steep=smoothstep(.15,.68,1.-normal.y);
      float cover=clamp((observed.a-.25)/.75,0.,1.);
      float visibleCover=cover*(1.-.94*smoothstep(.31,.75,1.-normal.y));
      float fan=(1.-smoothstep(3.8,8.,p.y))*(1.-steep);
      float range=distance(p,cameraPosition);
      vec3 surface=observed.rgb;
      vec3 faceNormal=normal;
      if(visibleCover<.92&&range<2600.){
        // Glacial abrasion exposes the marble, orthogneiss and quartz-bearing
        // shear zone obliquely. Fine joints project across that face; overhead
        // color retains the true shelves, sandbar and deciduous/conifer margin.
        vec2 strike=mat2(.80,.60,-.60,.80)*vec2(.39*p.x+.92*p.z,p.y-.16*p.x+.11*p.z);
        vec2 floorXY=mat2(.88,-.475,.475,.88)*p.xz;
        vec2 fineUV=strike/vec2(21.,13.)+vec2(.13,.58);
        vec3 broad=texture2D(ridgeRock,strike/vec2(58.,36.)+vec2(.16,.41)).rgb;
        vec3 fine=texture2D(ridgeRock,fineUV).rgb;
        vec3 shelf=texture2D(ridgeRock,floorXY/vec2(29.,20.)+vec2(.31,.18)).rgb;
        vec3 split=mix(shelf,mix(broad,fine,.38),steep);
        vec3 textureNormal=texture2D(ridgeNormal,fineUV).rgb*2.-1.;
        vec3 along=normalize(vec3(normal.z+.00001,0.,-normal.x));
        vec3 up=cross(normal,along);
        float mineral=brightness(split);
        float fracture=clamp(.34+1.39*mineral+.18*textureNormal.y,.44,1.52);
        float dry=1.-smoothstep(.27,.88,visibleCover);
        vec3 bedrock=surface*pow(fracture,1.26);
        bedrock*=mix(vec3(1.),split/max(.09,mineral),.085);
        if(fan>.015&&range<650.){
          float pebble=brightness(grains(floorXY*.29,13.));
          bedrock=mix(bedrock,surface*(.60+.79*pebble),fan);
        }
        surface=mix(surface,bedrock,dry*(1.-smoothstep(1500.,2600.,range)));
        float relief=.36*steep*dry*(1.-smoothstep(120.,560.,range));
        faceNormal=normalize(normal+relief*(along*textureNormal.x+up*textureNormal.y));
      }
      if(visibleCover>.12&&range<140.){
        vec3 floorSample=grains(p.xz*.19,2.);
        float leaf=brightness(floorSample);
        surface*=1.+visibleCover*(leaf-.43)*.35*(1.-smoothstep(42.,140.,range));
      }
      ${window.aerieCloseMaterial?.fieldShader?`
      vec3 groundDx=dFdx(p),groundDy=dFdy(p);
      float groundDetail=closeFieldWeight(groundDx,groundDy,range)*smoothstep(5.,16.,p.y);
      if(groundDetail>.005){
        float leaf=smoothstep(.30,.65,visibleCover);
        float rockGrain=leaf<1.?fieldCloseRock(groundScan,p,groundDx,groundDy,normal,4.):0.;
        float leafGrain=leaf>0.?fieldCloseRock(groundScan,p,groundDx,groundDy,normal,2.):0.;
        float grain=mix(rockGrain,leafGrain,leaf);
        surface*=1.+groundDetail*.69*grain;
      }
      `:''}
      float visibility=smoothstep(-.042,.055,asin(clamp(sun.y,0.,1.))-landformHorizon.y*1.539);
      visibility*=1. /* direct terrain visibility */;
      float sky=landformHorizon.x,incidence=max(0.,dot(faceNormal,sun));
      vec3 light=vec3(.59,.69,.83)*(.77+.25*sky)+vec3(.085,.058,.040)*(1.-sky);
      light+=vec3(.75,.52,.30)*visibility*(.19+.81*sqrt(incidence));
      vec3 shade=surface*light;
      if(landformHorizon.w<.999){
        vec3 regional=texture2D(outerPhoto,vec2(p.x,-p.z)/36000.+.5).rgb;
        shade=mix(regional*light,shade,landformHorizon.w);
      }
      // Above the beach the colorized returns are pastel smears: draw the wall.
      // Wet strand below it is grey gravel, not the returns' pink.
      if(p.y>.3){
        vec3 strand=vec3(brightness(shade))*vec3(.97,1.,.98);
        shade=mix(shade,strand,smoothstep(.0,.07,shade.r-shade.g)*(1.-smoothstep(9.,14.,p.y)));
      }
      float paint=smoothstep(1.6,3.6,p.y)*(1.-fan)*(1.-smoothstep(2600.,4200.,range));
      paint=max(paint,smoothstep(5.,11.,p.y)*(1.-smoothstep(2600.,4200.,range)));
      if(paint>.004)shade=mix(shade,nWall(normal,cover,visibility,sky),paint*.95);
      vec3 viewer=normalize(cameraPosition-p);
      float sunward=pow(max(0.,dot(-viewer,sun)),3.);
      float nearAir=exp(-max(0.,cameraPosition.y+p.y)/1250.);
      float haze=1.-exp(-range*(.000025+.000054*nearAir)*(1.+.45*sunward));
      vec3 color=mix(shade,mix(vec3(.57,.67,.79),vec3(.90,.77,.68),sunward),haze);
      if(linearOutput){
        color=max(color,vec3(0.));
        color=mix(color/12.92,pow((color+.055)/1.055,vec3(2.4)),step(vec3(.04045),color));
      }
      gl_FragColor=vec4(color,1.);
    }`;
};

// The main lake keeps its glacial reflection. In the surveyed delta, filter
// that reflection through the shallow aerated water and its fine sediment.
window.nuggetShallows=function nuggetShallows(material,texture){
  material.uniforms.deltaShoal={value:texture};
  // Register with the habitat shoreline pass, which runs after reflection
  // and refraction and decides whether each fragment contains water or land.
  material.userData.nuggetLakeMargin=`
    vec3 marginAt(vec2 p){
      vec3 basin=nuggetRegionalMargin(p);
      vec2 uv=(p-vec2(348.,532.))/vec2(288.,480.);
      float edge=min(min(uv.x,1.-uv.x)*288.,min(uv.y,1.-uv.y)*480.);
      if(edge<=0.)return basin;
      vec3 survey=texture2D(deltaShoal,vec2(uv.x,1.-uv.y)).rgb;
      float sd=2.*survey.b-1.;
      float distanceM=56.*sd*abs(sd),depth=4.*survey.g;
      // An optical slope estimate for the unsounded, glacially turbid shelf.
      float grade=clamp(depth/max(1.,distanceM),.04,.50);
      return mix(basin,vec3(distanceM,depth,grade),smoothstep(0.,13.,edge));
    }`;
  const wetOptics=`
    if(surface.x>348.&&surface.x<636.&&surface.y>532.&&surface.y<1012.){
      vec2 delta=(surface-vec2(348.,532.))/vec2(288.,480.);
      vec3 shoal=texture2D(deltaShoal,vec2(delta.x,1.-delta.y)).rgb;
      float seam=min(min(delta.x,1.-delta.x),min(delta.y,1.-delta.y));
      float sd=2.*shoal.b-1.;
      float reach=smoothstep(0.,.085,seam)*(1.-smoothstep(7.,30.,56.*sd*abs(sd)));
      float opticalDepth=shoal.g*4.;
      float travel=opticalDepth/max(.39,theta);
      // At the lip, fine sand is visible through the water. Longer optical
      // paths become dominated by suspended glacial flour and sky reflection.
      vec3 wetSand=vec3(1.05,1.01,.91)*pow(.84*shoal.r+.07,2.2);
      vec3 transfer=exp(-vec3(1.36,1.02,.91)*travel);
      vec3 bottomLight=mix(vec3(.065,.111,.112),wetSand,transfer);
      scattered=mix(scattered,bottomLight,reach);
    }
  `;
  material.fragmentShader='uniform sampler2D deltaShoal;\n'+material.fragmentShader.replace('vec3 outgoingLight=mix(scattered,reflectionSample,reflectance)',wetOptics+'vec3 outgoingLight=mix(scattered,reflectionSample,reflectance)');
};
