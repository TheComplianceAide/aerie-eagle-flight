// Supplement the native trees at their own roots. Regional ground cover follows
// mapped land and the rendered terrain, never an eagle-relative scatter plane.
window.makeApproachCanopy=function(T,renderer,scene,world,params,survey,image,touch,outcrops){
  const cell=64,reach=touch?232:318,rings=Math.ceil(reach/cell)+1,region=world.region;
  const profile=window.aerieCanopyProfile(world),wind=window.getCanopyWind(T,scene);
  const group=new T.Group();group.name='Approach canopy and forest floor';scene.add(group);
  const ledges=params.approachGround.value?window.makeApproachLedges(T,world,group,outcrops,params,touch):null;
  const texture=new T.Texture(image);texture.flipY=false;texture.premultiplyAlpha=true;
  texture.anisotropy=Math.min(6,renderer.capabilities.getMaxAnisotropy());texture.needsUpdate=true;
  const clock={value:0},baseUniforms={...params,...wind.uniforms,plantAtlas:{value:texture},plantClock:clock,plantReach:{value:reach}};
  if(region==='winnipesaukee')baseUniforms.altonLeafGeometry={value:1};
  // In the canyon, plants and fallen stone stand in the walls' shadow too.
  const walled=region==='canyon'&&!!world.shadedStone;
  if(walled)baseUniforms.rockHorizon={value:world.rockLight};
  const atlasLocal=region==='winnipesaukee'?'#define WNN_ALTON_BLADES 1':'';
  const mat=new T.ShaderMaterial({side:T.DoubleSide,userData:{crownLight:true},uniforms:baseUniforms,
    vertexShader:wind.flowGLSL+(walled?'uniform sampler2D rockHorizon;varying float cwOpen;':'')+`
      ${atlasLocal}
      #ifdef WNN_ALTON_BLADES
      uniform float altonLeafGeometry;
      #endif
      uniform float plantClock,plantReach;uniform vec3 landscapeSun;
      attribute vec3 organ,sprayRoll;
      #if defined(ALTON_INST_LEAF) || defined(ALTON_INST_WOOD)
      uniform vec4 treeAnchor,treeBody;
      uniform vec3 treeLight;
      uniform vec2 groundGrade;
      attribute vec3 organicCenter;
      attribute vec4 organicQuat, organicParms;
      vec3 turnAlton(vec3 a,vec4 q){return a+2.*cross(q.xyz,cross(q.xyz,a)+q.w*a);}
      #else
      attribute vec4 treeAnchor,treeBody;attribute vec3 treeLight;attribute vec2 groundGrade;
      #endif
      varying vec2 plantUV;varying vec3 plantWorld,leafNormal;varying vec4 plantInfo;varying vec2 pigment;varying vec2 shoot;varying vec3 bough;
      varying float fanRadius;
      void main(){
        fanRadius=treeBody.x;
        vec3 vtx=position,nr=normal,org=organ,roll=sprayRoll;
        #if defined(ALTON_INST_LEAF) || defined(ALTON_INST_WOOD)
        vec4 quat=normalize(organicQuat);
        roll=vec3(0.);
        #ifdef ALTON_INST_LEAF
        vec3 metric=vec3(4.876504421234131,14.,4.876504421234131);
        vtx=organicCenter+turnAlton(position*(2.*organicParms.x),quat)/metric;
        nr=turnAlton(normal,quat);
        nr.y*=metric.y/metric.x;nr=normalize(nr);
        org=vec3(16.,organicParms.y,.10*organicParms.z);
        #else
        float radius=mix(organicParms.y,organicParms.z,position.z)*.005;
        vtx=organicCenter+turnAlton(vec3(position.xy*radius,position.z*organicParms.x*.65),quat);
        nr=turnAlton(normal,quat);
        org=vec3(20.,organicParms.w,.005);
        #endif
        #endif
        float a=treeBody.z;mat2 rot=mat2(cos(a),sin(a),-sin(a),cos(a));
        vec3 p=vec3((rot*vtx.xz).x*treeBody.x,vtx.y*treeBody.y,(rot*vtx.xz).y*treeBody.x)+treeAnchor.xyz;
        // Scale transverse tilt and camber by radius, preserving the
        // centreline, even on a tall, narrow spruce above a steep bank.
        p.y+=roll.y*(treeBody.x-treeBody.y);
        p.y+=dot(p.xz-treeAnchor.xz,groundGrade);
        float dist=distance(cameraPosition,treeAnchor.xyz);
        float fade=1.-smoothstep(plantReach*.72,plantReach,dist);
        // Survey branches overlap the sectioned crown until the needles
        // have resolved. Fade every org around the same tree centre.
        if(treeLight.z>0.){
          float r=distance(cameraPosition,treeAnchor.xyz+vec3(0.,.57*treeBody.y,0.));
          fade=1.-smoothstep(.58,1.,r/treeLight.z);
        }
        bough=(p-treeAnchor.xyz)/max(.01,treeBody.x);bough.y=vtx.y-.58;
        vec2 flow=localFront(treeAnchor.xz);
        float t=plantClock-dot(treeAnchor.xz,canopyDownwind)*.029+treeAnchor.w;
        float sway=(.17+.46*flow.x)*sin(1.75*t+vtx.y*2.)+.48*flow.x;
        p.xz+=canopyDownwind*org.z*min(treeBody.y,14.)*sway*max(.07,vtx.y);
        float aspect=treeBody.x/max(.15,treeBody.y);
        vec2 n=rot*(nr.xz+(aspect-1.)*roll.xz);
        leafNormal=normalize(vec3(n.x,nr.y*min(1.7,aspect),n.y)+vec3(0.,.0001,0.));
        #ifdef WNN_ALTON_BLADES
        if(org.x>15.5){
          float nearLeaf=altonLeafGeometry*(1.-smoothstep(2.45,4.65,distance(cameraPosition,p)));
          fade*=(org.x<16.5||org.x>19.5)?nearLeaf:1.-nearLeaf;
          if(fade<.004){gl_Position=vec4(2.,2.,2.,1.);return;}
        }
        #endif
        plantInfo=vec4(org.x,org.y,fade,treeLight.x);plantUV=uv;pigment=vec2(treeBody.w,treeLight.y);`+(walled?`
        cwOpen=texture2D(rockHorizon,vec2(treeAnchor.x,-treeAnchor.z)/6400.+.5).b;plantInfo.w*=cwOpen;`:'')+`
        shoot=vec2(vtx.y,length(vtx.xz));
        plantWorld=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      ${atlasLocal}
      uniform sampler2D plantAtlas;uniform vec4 approachSeat;uniform vec2 approachAxis;uniform vec3 landscapeSky,landscapeBeam,landscapeSun;
      varying vec2 plantUV;varying vec3 plantWorld,leafNormal;varying vec4 plantInfo;varying vec2 pigment;varying vec2 shoot;varying vec3 bough;
      varying float fanRadius;
      vec4 twigSample(vec2 st,vec2 cell,vec2 dx,vec2 dy){
        vec2 uv=vec2(st.x,1.-st.y);
        // Transparent padding at the edge of the photographed spray.
        // A clamped border texel spreads across the whole fan once
        // the mip footprint extends past a cutout. Integrate its support.
        vec2 fw=max(abs(dx)+abs(dy),vec2(.01));
        vec2 margin=min(uv,1.-uv);
        vec2 coverage=smoothstep(-.18*fw,.44*fw,margin);
        vec2 p=(cell+.008+.984*clamp(uv,0.,1.))*.25;
        #if __VERSION__ >= 300
          return coverage.x*coverage.y*textureGrad(plantAtlas,p,vec2(.246,-.246)*dx,vec2(.246,-.246)*dy);
        #else
          return coverage.x*coverage.y*texture2D(plantAtlas,p);
        #endif
      }
      void main(){
        float id=floor(plantInfo.x+.5);
        #ifdef WNN_ALTON_BLADES
        bool individual=id>15.5&&id<16.5;
        if(id>19.5)id=12.;
        else if(id>16.5)id-=15.;
        if(individual)id=3.;
        #endif
        vec2 tile=vec2(mod(id,4.),floor(id/4.));
        vec2 st=(tile+vec2(.011+.978*plantUV.x,.011+.978*(1.-plantUV.y)))*.25;
        #ifdef WNN_ALTON_BLADES
        if(individual)st=(vec2(1.,1.)+vec2(.058,.012)+vec2(.306,.171)*vec2(plantUV.x,1.-plantUV.y))*.25;
        #endif
        vec4 texel=texture2D(plantAtlas,st);
        #ifdef WNN_ALTON_BLADES
        // Geometry already supplies the isolated curved blade perimeter.
        // Do not apply the whole scanned twig's cutout a second time.
        if(individual){
          vec4 middle=texture2D(plantAtlas,vec2(1.221,1.098)*.25);
          vec3 tissue=mix(middle.rgb/max(middle.a,.02),texel.rgb/max(texel.a,.02),smoothstep(.09,.55,texel.a));
          texel=vec4(tissue,1.);
        }
        #endif
        // A broadleaf fan is many small leaf clusters on fine twigs, not one
        // long frond. Two staggered sets of cells each hold the photographed
        // maple cluster at its own turn, and some stay open to the sky.
        if(plantInfo.x>1.5&&plantInfo.x<4.5){
          vec2 many=clamp(floor(vec2(.34,.30)*fanRadius/.40+.5),vec2(3.),vec2(6.));
          vec2 dx=dFdx(plantUV),dy=dFdy(plantUV);
          vec4 leaf=vec4(0.);float key=.5;
          for(int layer=0;layer<2;layer++){
            vec2 shift=float(layer)*vec2(.5,.47),p=plantUV*many+shift,at=floor(p);
            float h=fract(sin(dot(at+float(layer)*17.+floor(pigment.x*31.),vec2(127.1,311.7)))*43758.5453);
            vec2 centre=(at+.5-shift)/many;
            if(h<.20||length((centre-vec2(.5,.52))*vec2(2.05,1.95))>.84+.36*fract(h*9.1))continue;
            float a=h*41.;mat2 spin=mat2(cos(a),sin(a),-sin(a),cos(a));
            vec2 q=spin*(fract(p)-.5-(vec2(fract(h*7.3),fract(h*13.7))-.5)*.26)*(1.04+.30*fract(h*3.1))+.5;
            if(q.x<0.||q.y<0.||q.x>1.||q.y>1.)continue;
            mat2 turnGrad=spin*mat2(.24*1.2,0.,0.,.24*1.2);
            vec4 s=textureGrad(plantAtlas,(vec2(0.,1.)+.02+.96*q)*.25,turnGrad*(dx*many),turnGrad*(dy*many));
            if(s.a>.36&&s.a>leaf.a){leaf=s;key=fract(h*5.7);}
          }
          vec2 m=plantUV-vec2(.5,0.);
          float px=max(fwidth(plantUV.x),fwidth(plantUV.y)),bend=m.x-.045*sin(9.*m.y+6.*pigment.x);
          float rib=(1.-smoothstep(.006,.006+px,abs(bend)))*step(m.y,.86);
          float shootLine=(1.-smoothstep(.004,.004+px,abs(fract(3.*(m.y-.85*abs(m.x)))-.5)/3.))*step(abs(m.x),.27)*step(.12,m.y)*step(m.y,.78);
          float twig=max(rib,shootLine)*(1.-smoothstep(.015,.04,px));
          vec3 flatFace=cross(dFdx(plantWorld),dFdy(plantWorld));
          float seen=abs(dot(flatFace,normalize(plantWorld-cameraPosition)))/max(1.e-12,length(flatFace));
          float cover=max(step(.36,leaf.a),step(.5,twig))*plantInfo.z;
          if(approachSeat.w>.5){
            vec3 rel=plantWorld-approachSeat.xyz;
            float run=dot(rel.xz,approachAxis),lateral=abs(dot(rel.xz,vec2(approachAxis.y,-approachAxis.x)));
            cover*=1.-(1.-smoothstep(1.45,2.25,lateral))*smoothstep(-1.3,-.37,run)*(1.-smoothstep(6.,9.,run))*
              smoothstep(-.70,-.32,rel.y)*(1.-smoothstep(1.95,3.3,rel.y));
          }
          // A fan seen along its own plane would read as a streak.
          if(cover<.5||seen<.07+.15*key)discard;
          float outer=smoothstep(.12,.95,shoot.y+.25*shoot.x);
          float grain=clamp(dot(leaf.rgb/max(.02,leaf.a),vec3(.25,.61,.14))*1.9,.35,1.15);
          `+(region==='dixville'?`
          float ripe=clamp(.22+.30*outer+.55*(key-.5)+.18*pigment.x,0.,1.);
          vec3 hue=ripe<.34?mix(vec3(.25,.29,.14),vec3(.45,.37,.17),ripe*2.94):
            ripe<.67?mix(vec3(.45,.37,.17),vec3(.47,.28,.15),(ripe-.34)*3.03):mix(vec3(.47,.28,.15),vec3(.37,.18,.13),(ripe-.67)*3.03);`:`
          vec3 hue=mix(vec3(.21,.29,.12),vec3(.38,.46,.18),clamp(.30+.35*outer+.55*(key-.5)+.12*pigment.x,0.,1.));`)+`
          vec3 albedo=pow(leaf.a>.36?hue*(.52+.52*grain):vec3(.23,.18,.13),vec3(2.2));
          vec3 beam=landscapeBeam;
          #ifdef AERIE_CLOUD_SHADE
            beam*=(1.-.89*smoothstep(.0,.64,AERIE_CLOUD_SHADE))*
                   (1.+vec3(1.93,1.32,.68)*smoothstep(.0,.45,-AERIE_CLOUD_SHADE));
          #endif
          float sunward=dot(normalize(leafNormal),landscapeSun),shell=.20+.80*outer;
          float back=max(0.,dot(normalize(plantWorld-cameraPosition),landscapeSun));
          vec3 light=landscapeSky*(.50+.40*abs(leafNormal.y))*(.55+.45*shell)+
            beam*plantInfo.w*shell*(.18+.48*abs(sunward)+.34*max(0.,sunward)+.55*back*back*vec3(1.,.8,.4));
          gl_FragColor=vec4(albedo*light*plantInfo.y,1.);
        }else{
        float foliage=1.-step(11.5,id);
        // Pair short side sprays along the twig. Integrate the narrow
        // gaps before a pixel becomes wider than a spray.
        vec2 twigUV=plantUV-vec2(.5,0.);
        float pitch=8.*twigUV.y-3.6*abs(twigUV.x)+.36*twigUV.x+.15*sin(14.*twigUV.y);
        float span=fwidth(pitch);
        float comb=1.-abs(2.*fract(pitch)-1.);
        float aperture=1.;
        if(approachSeat.w>.5&&foliage>.5){
          vec3 rel=plantWorld-approachSeat.xyz;
          float run=dot(rel.xz,approachAxis),lateral=abs(dot(rel.xz,vec2(approachAxis.y,-approachAxis.x)));
          float clear=1.-smoothstep(1.45,2.25,lateral);
          clear*=smoothstep(-1.3,-.37,run)*(1.-smoothstep(6.,9.,run));
          clear*=smoothstep(-.70,-.32,rel.y)*(1.-smoothstep(1.95,3.3,rel.y));
          aperture-=clear;
        }
        float alpha=texel.a*plantInfo.z*aperture;
        // Keep the threshold on the filtered leaf, independent of MSAA sample order.
        float cut=.19;
        if(id>=2.&&id<4.5){
          // Narrow both ends and feather the tips using the filtered scan.
          vec2 tip=(plantUV-vec2(.5,.51))*vec2(1.94,1.70);
          cut+=.54*smoothstep(.66,1.21,dot(tip,tip))+.085;
        }
        float frond=(1.-smoothstep(.17,.72,span))*(1.-step(1.5,id));
        float fork=1.-smoothstep(.27,.86,comb);
        // There is a woody midrib down each fan, and each lateral shoot
        // tapers to an irregular tip. Filter the spaces before they reach
        // pixel size so the gaps stay attached to their own branch.
        float taper=1.-smoothstep(.55,1.,plantUV.y);
        float side=abs(twigUV.x)*2.;
        float extent=.17+.71*taper+.14*sin(pitch*2.51+pigment.x);
        float flanks=smoothstep(.02,.24,side);
        float pine=1.-step(1.5,id);
        float prong=.11+(.66+.28*taper)*(.49+.48*comb);
        float fade=1.-smoothstep(.26,1.,span);
        float tipEdge=min(prong,extent);
        cut+=pine*(.19*flanks+.93*fade*smoothstep(tipEdge-.18,tipEdge+.09,side));
        // A tip and two mirrored pairs of side shoots from the photographed
        // bank plants. Blend into the crown sample once the twig is subpixel.
        vec2 dx=dFdx(plantUV),dy=dFdy(plantUV);
        vec2 footprint=abs(dx)+abs(dy);
        float blade=(1.-smoothstep(.079,.263,max(footprint.x,footprint.y)))*
                    step(1.5,id)*(1.-step(4.5,id));
        #ifdef WNN_ALTON_BLADES
        if(individual){blade=0.;cut=.165;}
        #endif
        vec4 leaves=vec4(0.);
        if(blade>0.){
          // Transform the continuous gradients before folding the two
          // sides of a twig together. No derivatives across the midrib.
          float hand=twigUV.x<0.?-1.:1.;
          mat2 lower=mat2(1.93*(-.87*hand-.10),2.19*hand,1.93,0.);
          mat2 upper=mat2(2.07*(-.74*hand+.10),2.55*hand,2.07,0.);
          mat2 terminal=mat2(1.99,0.,.16*pigment.x,1.94);
          float stagger=.025*pigment.x;
          vec2 first=lower*twigUV+vec2(.59-1.93*(.17+stagger),0.);
          vec2 last=upper*twigUV+vec2(.53-2.07*(.45-stagger),0.);
          vec2 top=terminal*twigUV+vec2(.5-.0976*pigment.x,-.9506);
          vec2 oak=vec2(1.,2.),ash=vec2(1.,1.);
          vec4 a=twigSample(first,oak,lower*dx,lower*dy);
          vec4 b=twigSample(last,ash,upper*dx,upper*dy);
          vec4 c=twigSample(top,oak,terminal*dx,terminal*dy);
          leaves=c+(1.-c.a)*(b+(1.-b.a)*a);
          float spine=1.-smoothstep(.007,.019+.38*footprint.x,abs(twigUV.x));
          float leafAlpha=max(leaves.a,spine*(1.-smoothstep(.54,.86,twigUV.y)));
          alpha=mix(alpha,leafAlpha*plantInfo.z*aperture,blade);
          cut=mix(cut,.292,blade);
        }
        vec3 face=cross(dFdx(plantWorld),dFdy(plantWorld));
        if(alpha<cut)discard;
        vec3 albedo=texel.rgb/max(.015,texel.a);
        if(blade>0.){
          vec3 petiole=vec3(.21,.16,.10);
          vec3 leaf=leaves.rgb/max(.02,leaves.a);
          albedo=mix(albedo,mix(petiole,leaf,smoothstep(.02,.36,leaves.a)),blade);
        }
        float l=dot(albedo,vec3(.25,.61,.14));
        albedo=mix(albedo,mix(vec3(l),albedo,.73)*vec3(.92,.98,.87),foliage*.60);
        float y=dot(albedo,vec3(.25,.60,.15));
        vec3 chroma=clamp((albedo+.03)/(y+.03),vec3(.66),vec3(1.38));
        float leafY=.035+.35*pow(clamp(y/.66,0.,1.18),.86);
        leafY+=(1.-step(1.5,id))*(.056+.026*sqrt(max(y,0.)));
        albedo=mix(albedo,leafY*mix(vec3(1.),chroma,.64),foliage);
        albedo*=vec3(1.+.085*pigment.x,1.+.023*pigment.x,1.-.08*pigment.x)*pigment.y;
        // The needle atlas is a scan under warm light. Recover cooler
        // undergrowth and reserve warm tones for sun through the upper tips.
        float needles=1.-step(1.5,id);
        float shell=clamp(.74*shoot.x+.41*shoot.y,0.,1.);
        if(needles>.5){
          float value=dot(albedo,vec3(.22,.65,.13));
          vec3 cool=mix(vec3(.56,.76,.71),vec3(.87,.98,.62),shell);
          albedo=mix(albedo,value*cool,.83);
        }
        // Expose the planar breaks on the stones and match the
        // pale glacier rock separately from warm sandstone.
        vec3 normal=normalize(leafNormal);
        if(id>12.5){
          float weight=step(1.e-16,dot(face,face));
          face*=inversesqrt(max(1.e-16,dot(face,face)));
          normal=normalize(mix(normal,face*sign(dot(face,normal)),.78*weight));
          float bed=clamp(.76+.83*normal.y+.49*shoot.x,.28,1.67);
          vec3 granite=vec3(.90,.96,1.04)*(.09+.89*y);
          albedo=mix(albedo,granite,id<13.5?.86:.16)*(.70+.27*bed);
        }
        float rawDot=dot(normal,landscapeSun);
        float sun=mix(max(0.,rawDot),.20+.58*max(0.,rawDot)+.17*abs(rawDot),foliage);
        float facing=.5+.5*abs(leafNormal.y);
        vec3 beam=landscapeBeam;
        #ifdef AERIE_CLOUD_SHADE
          beam*=(1.-.89*smoothstep(.0,.64,AERIE_CLOUD_SHADE))*
                 (1.+vec3(1.93,1.32,.68)*smoothstep(.0,.45,-AERIE_CLOUD_SHADE));
        #endif
        vec3 light=landscapeSky*(.45+.48*facing)+beam*(.09+1.27*sun)*plantInfo.w;
        float shoots=1.-step(5.5,id);
        float tips=smoothstep(.19,.92,shell);
        vec3 indirect=landscapeSky*(.31+.46*tips+.23*facing);
        vec3 direct=beam*(.13+.95*sun)*plantInfo.w*(.28+.72*tips);
        float back=max(0.,dot(normalize(plantWorld-cameraPosition),landscapeSun));
        light=mix(light,indirect+direct*(1.+.34*back*back*tips),.83*shoots);
        // Light each fan around its curved centre. Use the leaf atlas and
        // twig UVs so bright tips travel with the branch through a turn.
        if(needles>.5){
          // Model the illuminated edge of a shoot relative to the twig.
          // The scan supplies the spaces between individual needles.
          float tip=smoothstep(.13,.88,plantUV.y);
          float edge=smoothstep(.09,.48,abs(plantUV.x-.5));
          float sunSide=smoothstep(-.22,.81,rawDot);
          float openTip=tips*(.42+.58*plantInfo.w);
          light*=mix(vec3(.42,.61,.71),vec3(1.63,1.54,1.10),.38*sunSide+.37*tip+.25*edge);
          light+=beam*vec3(.45,.43,.21)*openTip*tip*(.24+.76*sunSide+.48*back);
          float vein=clamp(.61+1.17*y-.57*fork*edge+.25*tip,.39,1.35);
          light*=mix(1.,vein,frond);
          float collar=smoothstep(.0,.55,side);
          float slope=.45+.55*smoothstep(-.18,.92,rawDot);
          light*=mix(.69,1.32,collar*slope);
          light+=vec3(.35,.29,.10)*collar*slope*tips*beam;
          // The crown sees skylight through the upper whorls and only
          // diffuse ground reflection on the lower, hanging shoots.
          float tierLight=.24+.43*tip+.33*openTip;
          vec3 needleBase=mix(vec3(.58,.82,.76),vec3(1.,1.13,.83),tierLight);
          albedo=mix(albedo,vec3(dot(albedo,vec3(.23,.62,.15)))*needleBase,.71);
          light+=landscapeSky*(.27+.62*tierLight);
        }else if(id==12.){
          // The underside of a wooden limb sees the ground. Preserve
          // the photographed ridges while shading bark inside the crown.
          float exterior=smoothstep(.19,.81,shoot.y);
          albedo=mix(albedo,vec3(1.05,.94,.84)*y,.69);
          light*=.24+.26*exterior+.26*max(.0,rawDot);
        }
        if(id>=2.&&id<4.5){
          float margin=smoothstep(.24,.95,2.*abs(plantUV.x-.5));
          float endLeaf=smoothstep(.15,.88,plantUV.y);
          float mantle=smoothstep(.34,.95,shell);
          float faceLight=.5+.5*rawDot;
          // Darken recessed axils. Transmitted light picks out thin tips
          // on the far side of the crown, without lifting the woody core.
          float outside=smoothstep(.31,.96,shell);
          float sunWash=smoothstep(-.2,.91,rawDot);
          float veins=.5+.5*smoothstep(.14,.68,y);
          light*=.48+.46*outside+.32*sunWash;
          light+=vec3(1.13,.91,.38)*beam*outside*veins*back*endLeaf;
          vec3 smallLeaf=leaves.rgb/max(.03,leaves.a);
          float inner=dot(smallLeaf,vec3(.24,.63,.13));
          float vein=mix(1.,clamp(.55+1.21*inner,.65,1.42),leaves.a);
          light*=mix(1.,vein,blade);
          float tissue=clamp(.25+.71*y+.20*endLeaf+.18*margin,0.,1.);
          float scatter=mantle*(.22+.78*plantInfo.w)*tissue;
          light*=.56+.39*faceLight+.29*endLeaf+.24*margin;
          light+=vec3(1.,.86,.36)*scatter*(.29+.76*back*back);
          `+ (region==='dixville'?`
          // A single maple carries green leaves near the shaded forks and
          // bronze or scarlet at the exposed tips. The leaf scan follows the
          // moving branch, so the transmitted light stays inside each blade.
          float age=clamp(.47+.52*pigment.x+.18*(id-3.5)+.27*(endLeaf-.5),0.,1.);
          float copper=smoothstep(.18,.69,age+.20*sunWash);
          float lemon=smoothstep(.66,.98,age);
          vec3 maple=mix(vec3(.47,.52,.205),vec3(.905,.62,.225),copper);
          float blush=smoothstep(.51,.98,.27*copper+.33*mantle+.24*margin+.29*age);
          maple=mix(maple,vec3(.805,.358,.142),blush);
          maple=mix(maple,vec3(.94,.723,.204),lemon);
          float value=dot(albedo,vec3(.25,.61,.14));
          float veinShade=clamp(.68+.93*inner,.71,1.34);
          albedo=mix(albedo,maple*(.094+1.15*value+.185*tissue),.81);
          light*=mix(1.,veinShade,blade*.72)*(.67+.48*outside);
          light+=vec3(.66,.48,.19)*mantle*tissue*(.49+.72*endLeaf)*(.48+.52*sunWash);
          `:'')+`
        }
        vec3 filteredLight=vec3(0.);
        if(id<4.5){
          // The whole spray shares the light falling on its branch.
          // Root-relative directions stay fixed through the wind cycle.
          float topLeaf=smoothstep(.32,.96,shoot.x+.19*shoot.y);
          vec3 clusterAxis=normalize(bough+vec3(.001,.17+topLeaf*.22,.0));
          float apertureLight=smoothstep(-.4,.78,dot(clusterAxis,landscapeSun));
          float outer=smoothstep(.10,.93,shoot.y);
          float wash=apertureLight*(.26+.74*plantInfo.w)*(.35+.65*outer);
          float value=dot(albedo,vec3(.27,.60,.13));
          vec3 softSky=vec3(.43,.61,.82)*(.51+.72*topLeaf);
          vec3 thin=beam*wash*(.52+1.23*shell);
          float temper=clamp(.26+.53*topLeaf+.24*apertureLight+.24*pigment.x,0.,1.);
          vec3 season=mix(vec3(.45,.73,.64),vec3(.93,1.05,.56),temper);
          `+(region==='dixville'?`
          if(needles<.5){
            season=mix(vec3(.62,.48,.18),vec3(1.44,.339,.10),smoothstep(.12,.58,temper));
            season=mix(season,vec3(1.31,.99,.33),smoothstep(.72,.99,temper));
          }`:'')+`
          vec3 dye=mix(albedo,value*season,.65);
          float edge=smoothstep(.21,.82,plantUV.y)*(.49+.51*shoot.y);
          float path=clamp(.41+.78*outer+.27*edge,.37,1.33);
          vec3 crownLight=softSky*landscapeSky+thin;
          crownLight+=beam*edge*back*back*plantInfo.w*vec3(.98,.61,.27);
          albedo=mix(albedo,dye,.80);
          light=mix(light,crownLight*path,.59);
          // A thin leaf returns more light from behind than the stem.
          // Follow the scanned blade instead of brightening the whole fan.
          float tissueLight=dot(leaves.rgb,vec3(.24,.61,.15))/max(.04,leaves.a);
          vec3 glow=beam*vec3(1.,.83,.51)*plantInfo.w;
          light+=glow*blade*tissueLight*(.25+.83*back)*(.42+.86*apertureLight);
          // Daylight filters through the exposed tips of each twig.
          float facingSky=smoothstep(.02,.87,abs(leafNormal.y));
          float vein=smoothstep(.09,.54,mix(y,tissueLight,blade));
          float openTip=shell*(.25+.75*outer)*(.28+.72*vein);
          vec3 diffuse=landscapeSky*vec3(.069,.106,.049)*(.53+.47*facingSky);
          vec3 warm=glow*vec3(.22,.31,.075)*(.19+.81*apertureLight);
          filteredLight=(diffuse+warm)*openTip*mix(.86,.47,needles);
          `+(region==='dixville'?`
          filteredLight*=mix(vec3(1.73,.59,.28),vec3(1.),needles);`:'')+`
        }
        if(id>4.5&&id<11.5){
          // Transmitted light on grasses and the lighter upper tier
          // of shrubs. Keep lower leaves cool and the root dark.
          float edge=smoothstep(.14,.94,shoot.x+.13*shoot.y);
          float dry=1.-smoothstep(.15,.73,abs(id-7.));
          float age=clamp(.48+.28*pigment.x+.36*edge,0.,1.);
          vec3 young=mix(vec3(.45,.78,.63),vec3(1.02,1.26,.57),age);
          young=mix(young,vec3(1.35,1.16,.73),dry);
          albedo=mix(albedo,young*(.083+.89*dot(albedo,vec3(.24,.61,.15))),.72);
          light*=.67+.58*edge;
          filteredLight+=landscapeSky*vec3(.026,.054,.032)*edge;
          filteredLight+=beam*young*vec3(.072,.074,.032)*edge*(.41+.76*back)*plantInfo.w;
        }
        `+(region==='canyon'?`
        if(id>4.5&&id<11.5){
          // Grey-brown blackbrush and grey-green rabbitbrush, the outer twigs paler.
          float leaf=clamp(dot(albedo,vec3(.24,.61,.15))*2.6,.72,1.28);
          // In shade the light is lavender sky, so the leaf is painted greener there.
          vec3 kind=mix(mix(vec3(.40,.39,.26),vec3(.48,.53,.34),step(.5,fract(pigment.x*7.3+pigment.y*3.1))),
            mix(vec3(.34,.34,.27),vec3(.42,.46,.36),step(.5,fract(pigment.x*7.3+pigment.y*3.1))),clamp(plantInfo.w,0.,1.));
          albedo=kind*leaf*(.76+.36*smoothstep(.05,.75,shoot.x));
          filteredLight*=.2;
        }`:'')+`
        `+(walled?`if(id>13.5)cwStone=vec4(pow(max(albedo,vec3(0.)),vec3(2.2))*plantInfo.y,1.);`:'')+`
        gl_FragColor=vec4((pow(max(albedo,vec3(.001)),vec3(2.2))*light+filteredLight)*plantInfo.y,1.);
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>`+(walled?`
        if(cwStone.a>.5)gl_FragColor.rgb=mix(cwShadedStone(cwStone.rgb,abs(normalize(leafNormal).y),distance(cameraPosition,plantWorld)),gl_FragColor.rgb,cwOpen);`:'')+`
        #ifdef SURRY_SHRUB_SHADE
        // The low sun shines straight through these and they read as neon.
        gl_FragColor.rgb*=vec3(.66,.64,.70);
        #endif
      }`});
  // Only the low plants: the other materials built from this shader keep their light.
  if(region==='surry')mat.defines.SURRY_SHRUB_SHADE=1;
  if(walled)mat.fragmentShader='varying float cwOpen;\n'+world.shadedStone+mat.fragmentShader.replace('void main(){\n        float id=','vec4 cwStone=vec4(0.);\n      void main(){\n        float id=');
  window.aerieLens?.material(mat);
  const nativeGrid=world.treeGrid,ownBins=new Map(),tiles=new Map(),forms=new Map();
  const firs=!nativeGrid&&world.firTrees?new WeakSet(world.firTrees):null;
  const key=(i,j)=>i+','+j;
  const hash=(x,z,n=0)=>{
    let s=Math.imul(Math.round(x*5)^1627,0x45d9f3b)^Math.imul(Math.round(z*5)^n,0x27d4eb2d);
    s=Math.imul(s^(s>>>15),0x85ebca6b);return ((s^(s>>>13))>>>0)/4294967296;
  };
  if(!nativeGrid?.cell)for(const t of world.trees||[]){
    if(!Number.isFinite(t.y))continue;
    const k=key(Math.floor(t.x/cell),Math.floor(t.z/cell));let a=ownBins.get(k);
    if(!a)ownBins.set(k,a=[]);a.push(t);
  }
  function original(i,j){
    if(!nativeGrid?.cell)return ownBins.get(key(i,j))||[];
    const result=[],x=i*cell,z=j*cell,size=nativeGrid.size;
    for(let a=Math.floor(x/size);a<Math.ceil((x+cell)/size);a++)for(let b=Math.floor(z/size);b<Math.ceil((z+cell)/size);b++){
      const trees=nativeGrid.cells.get(nativeGrid.cell((a+.5)*size,(b+.5)*size));
      for(const t of trees||[])if(t.x>=x&&t.x<x+cell&&t.z>=z&&t.z<z+cell)result.push(t);
    }
    return result;
  }
  const floor=world.elevation||world.height,water=world.habitat;
  const ecology={
    alaska:['fern','willow','sapling'],yosemite:['sedge','fern','sapling'],crater:['sapling','heath','grass'],
    moosehead:['fern','sedge','sapling'],winnipesaukee:['fern','willow','sedge'],surry:['sedge','fern','willow'],
    canyon:['grass','heath','grass'],lofoten:['heath','sedge','willow'],swiss:['sedge','sapling','heath'],
    dixville:['fern','willow','sapling'],yellowstone:['grass','sapling','sedge'],labrador:['heath','sapling','willow'],acadia:['heath','fern','sedge']
  }[region];
  function groundAt(x,z){
    const g=floor(x,z);if(!Number.isFinite(g)||water.wet(x,z,g)||world.openRoadAt?.(x,z,.55))return null;
    const y=water.surface(x,z);
    if(!Number.isFinite(y)||Math.abs(y-g)>2.6||(world.buildings?.clearance(x,z)??-Infinity)>y+.15)return null;
    return y;
  }
  function instance(form,x,y,z,r,h,seed,light,gain=1,az){
    return {form,variant:Math.floor(seed*3),x,y,z,r,h,seed,light,gain,az:az??seed*85.37};
  }
  function tree(t,anchor=false,label=''){
    const seed=hash(t.x,t.z,31),conifer=t.conifer??(firs?firs.has(t):!['surry','winnipesaukee','dixville','lofoten','canyon'].includes(region));
    const spec=profile.species(t,seed,conifer),name=(spec?.name||'').toLowerCase();
    let form=spec?.family==='shrub'?'shrub':spec?.family==='needle'?(/pine|larch/.test(name)?'pine':'fir'):'broad';
    if(!spec)form=conifer?'fir':'broad';
    if(anchor&&/spruce|conifer/.test(label.toLowerCase()))form='fir';
    if(anchor&&/pine/.test(label.toLowerCase()))form='pine';
    if(region==='canyon')form='shrub';
    const width=Math.max(1,t.width||t.height*.49),r=width*(anchor?.48:.53)*(.90+.24*seed);
    const specimen=instance(form,t.x,t.y-.06,t.z,r,t.height*(anchor?1.00:.97+.07*seed),seed,survey?.lightAt(t.x,t.z)??.8,.82+.30*seed);
    specimen.altonBlades=anchor&&form==='broad'&&region==='winnipesaukee'&&t.x===5238&&t.z===12012;
    specimen.contactNeedles=anchor&&(form==='pine'||form==='fir');
    return specimen;
  }
  function scatter(out,x,z,spread,number,patch,rock=false,inForest=false){
    for(let k=0;k<number;k++){
      const a=hash(x,z,45+k*123)*Math.PI*2, rr=spread*Math.sqrt(hash(x,z,553+k*5));
      const px=x+rr*Math.cos(a),pz=z+rr*Math.sin(a),y=groundAt(px,pz);
      if(y===null)continue;
      if(inForest&&(profile.landAt(px,pz)!==1||world.blockVegetationAt?.(px,pz,y)))continue;
      const seed=hash(px,pz,109),slope=Math.hypot(floor(px+1,pz)-floor(px-1,pz),floor(px,pz+1)-floor(px,pz-1))*.5;
      if(slope>1.15)continue;
      const q=profile.zone(px,pz);if(q.submerged||q.ice||q.developed||world.blocksLooseStone?.(px,pz)||world.yellowstone?.midwayCover?.(px,pz)<.5)continue;
      const light=survey?.lightAt(px,pz)??.8;
      if(rock&&seed<.46){
        const radius=(.17+.68*hash(px,pz,202))*patch;
        out.push(instance(region==='canyon'?'sandstone':'stone',px,y-.04,pz,radius,radius*(.19+.42*seed),seed,light, .84+.23*seed));continue;
      }
      if(q.rock&&(!rock||seed<.68))continue;
      const form=ecology[Math.min(2,Math.floor(seed*3))];
      let h=(form==='sapling'?1.25:form==='willow'?1.03:form==='sedge'?.58:form==='grass'?.49:.69)*(.50+1.12*hash(px,pz,77))*patch;
      if(q.rock||q.alpine>.70)h*=.62;
      out.push(instance(form,px,y-.025,pz,h*(form==='sapling'?.68:.82+.45*seed),h,seed,light,.94+.12*seed));
    }
  }
  // Swath-sized groups have separate rooted tussocks. Use two terrain tangents to
  // keep the outer plants on the slope as the camera moves sideways.
  function meadow(out,x,z){
    const dry=region==='canyon'||region==='yellowstone'||region==='yosemite';
    const count=touch?3:4,spacing=cell/count;
    for(let j=0;j<count;j++)for(let i=0;i<count;i++){
      const px=x+(i+.18+.64*hash(x+i,z+j,286))*spacing,pz=z+(j+.18+.64*hash(x+i,z+j,799))*spacing;
      if(world.yellowstone?.midwayCover?.(px,pz)<.5)continue;
      const land=profile.landAt(px,pz);
      const woodland=land===1;
      if(!woodland&&![2,3,9,11].includes(land))continue;
      // A small opening in the canopy can support low woody growth.
      // Require forest cover on the ground and light between the crowns.
      if(woodland&&(!survey||survey.closureAt(px,pz)>.74||
        world.blocksLooseStone?.(px,pz)||world.blockVegetationAt?.(px,pz,floor(px,pz))))continue;
      const q=profile.zone(px,pz);
      if(q.ice||q.submerged||q.developed||q.rock)continue;
      const band=.5+.29*Math.sin(.041*px+.013*pz)+.21*Math.sin(.024*pz-.021*px);
      const seed=hash(px,pz,326);if(seed>.36+.62*band)continue;
      const r=2.8+4.0*hash(px,pz,207),y=groundAt(px,pz);if(y===null)continue;
      const left=groundAt(px-r,pz),right=groundAt(px+r,pz),back=groundAt(px,pz-r),front=groundAt(px,pz+r);
      if([left,right,back,front].includes(null))continue;
      const gx=(right-left)/(2*r),gz=(front-back)/(2*r);
      if(Math.hypot(gx,gz)>.84||Math.abs(y-(right+left+back+front)*.25)>.37)continue;
      if(woodland){
        // Keep a broken edge around the margins. Test the surface at each
        // clump independently so the lower shoots sit on uneven ground.
        const exposure=1.-survey.closureAt(px,pz);
        const light=survey.lightAt(px,pz)*(.35+.65*exposure);
        const low=instance('heathbed',px,y-.07,pz,r,.48+.46*exposure,seed,light,.86+.24*band);
        low.gradeX=gx;low.gradeZ=gz;out.push(low);
        scatter(out,px,pz,.84*r,touch?2:4,1.28+.87*band,false,true);
        continue;
      }
      const type=land===9?'reeds':dry?'drymeadow':land===2||land===11?'heathbed':'meadow';
      const h=(type==='reeds'?1.30:type==='heathbed'?.73:1.02)*(.62+.53*seed);
      const plant=instance(type,px,y-.05,pz,r,h,seed,survey?.lightAt(px,pz)??.82,.97+.12*seed);
      plant.gradeX=gx;plant.gradeZ=gz;out.push(plant);
    }
  }
  // The site plan owns each bed. Distribute its roots once, then load them
  // with the terrain tile instead of moving a group with the camera.
  const gardens=new Map();
  function addPlant(plant){
    const id=key(Math.floor(plant.x/cell),Math.floor(plant.z/cell));
    if(!gardens.has(id))gardens.set(id,[]);
    gardens.get(id).push(plant);
  }
  const grounds=world.buildings?.parts?.grounds;
  for(const [style,x,z] of grounds?.beds||[]){
    const clipped=style==='hedge',dry=style==='desert',meadow=style==='meadow';
    const spread=clipped?.44:dry?3.5:meadow?1.35:2.8;
    for(let i=0;i<(touch?4:7);i++){
      const angle=i*2.39996+hash(x,z,90)*6.28,range=spread*Math.sqrt(i/6);
      const px=x+Math.sin(angle)*range,pz=z+Math.cos(angle)*range;
      const y=grounds.floor(px,pz);
      if(!Number.isFinite(y)||world.buildings.parts.visitor?.onTrail?.(px,pz)||water.wet(px,pz,y)||
        (region!=='yellowstone'&&world.openRoadAt?.(px,pz,.36))||world.buildings.clearance(px,pz)>y+.13)continue;
      const seed=hash(px,pz,534),sun=survey?.lightAt(px,pz)??.89;
      const form=dry?(i%3?'grass':'heath'):meadow?(i%2?'sedge':'meadow'):
        style==='heath'?(i%3?'heath':'willow'):i%3===0?'coppice':style==='fern'?'fern':'willow';
      const size=clipped?1.18:dry?1.53:meadow?.88:style==='heath'?1.04:1.95;
      const h=size*(.65+.47*seed)*(i===0?1.16:1);
      const plant=instance(form,px,y-(region==='alaska'?.18:.06),pz,h*(meadow?1.67:1.15),h,seed,sun,1.32+.22*seed);
      addPlant(plant);
    }
  }
  // Low, decorative planting on the land around the buildings. Ellipses
  // describe planting beds in metres, not surveyed trees or obstacles.
  // Keep openings through the beds at paths, water and building outlines.
  if(grounds){
    const beds={
      swiss:[['meadow',-854,421,10,4,61],['meadow',-863,414,5,7,-18],
        ['ledge',-840,405,13,5,53],['meadow',-821,409,9,4,21],['ledge',-883,398,10,4,36]],
      alaska:[['ledge',-8,1737,9,4,-28],['ledge',9,1734,9,4,11],
        ['meadow',22,1734,11,5,7],['ledge',4,1757,9,5,21],['meadow',-1,1769,6,4,-19],
        ['ledge',15,1722,6,5,28],['meadow',46,1737,14,5,16]],
      lofoten:[['ledge',3052,3537,16,4,47],['meadow',3055,3521,13,6,-34],
        ['ledge',3043,3553,12,4,-59],['meadow',3030,3568,12,5,-52],
        ['ledge',3035,3548,6,3,-70],['meadow',3029,3511,11,5,-14]],
      labrador:[['ledge',-41,1764,7,3,46],['ledge',-31,1779,10,4,54],
        ['meadow',-9,1753,7,5,17],['meadow',-15,1739,10,3,-18],['ledge',-23,1741,6,3,-26]],
      moosehead:[['ledge',-222,1695,7,3,35],['meadow',-216,1715,4,3,-46],
        ['garden',-229,1730,8,3,-32],['meadow',-238,1720,6,4,41],['ledge',-204,1738,9,4,-16]],
      surry:[['garden',1972,4565,10,1.8,0],['garden',1999,4565,7,1.7,0],
        ['garden',2006,4541,7,2,0],['garden',1950,4559,4,2,-8]],
      canyon:[['desert',731,155,11,5,34],['desert',716,133,13,4,-19],
        ['desert',745,161,9,5,31],['desert',730,205,11,4,37]],
      crater:[['meadow',-1385,4009,9,3,72],['ledge',-1373,4019,7,3,21],
        ['meadow',-1362,3990,14,5,27],['ledge',-1345,4005,11,6,39],['meadow',-1367,4050,14,4,-17]],
      yosemite:[['meadow',4480,-1334,9,4,25],['ledge',4485,-1315,10,3,-55],
        ['meadow',4513,-1366,10,4,-69],['meadow',4538,-1313,11,5,38],['ledge',4474,-1301,6,4,-48]],
      acadia:[['garden',-1400,-7408,6,1.4,-19],['garden',-1366,-7404,5,1.6,-23],
        ['garden',-1349,-7419,5,1.4,-22]],
      winnipesaukee:[['garden',-12505,-3512,8,2.6,-54],['meadow',-12509,-3537,6,3,-37]]
    }[region]||[];
    const inn=world.buildings.parts.inn;
    let origin,csInn,snInn;
    if(region==='yellowstone'&&inn){
      origin=inn.point(0,0,0);
      const east=inn.point(1,0,0);
      csInn=east.x-origin.x;snInn=east.z-origin.z;
      // Work in the same rotated frame as the turning circle. The
      // middle walk is 2.4 m wide. The inner kerb has radii 24.65 / 17.65.
      for(const side of [-1,1]){
        for(const [u,v,a,b] of [[9,-24,5.7,8.7],[16,-31,4.2,3.6],[17,-18,3.7,3.1],[6,-36,3.1,3.9]]){
          const p=inn.point(side*u,0,v);
          beds.push(['dry',p.x,p.z,a,b,-12]);
        }
      }
    }
    const visitor=world.buildings.parts.visitor,grade=grounds.floor;
    function clear(x,z,r,understory=false){
      const y=grade(x,z);
      // The reservoir surface is above Keene. Use the local wet mask
      // there. Dixville reserves the entire estate as managed ground.
      const downstream=understory&&region==='surry';
      const parkTree=understory&&region==='dixville';
      const obstruction=downstream||parkTree?(world.structureHeightAt||world.clearance):world.clearance;
      if(!downstream&&Number.isFinite(world.waterLevel)&&y<=world.waterLevel+.27)return null;
      if(!Number.isFinite(y)||water.wet(x,z,y)||visitor?.onTrail?.(x,z))return null;
      if(world.buildings.clearance(x,z)>y+.13||(obstruction?.(x,z)??-Infinity)>y+.35)return null;
      if(origin){
        const dx=x-origin.x,dz=z-origin.z,cs=csInn,sn=snInn;
        const u=dx*cs+dz*sn,v=dz*cs-dx*sn;
        if(Math.abs(u)<1.52+r||Math.hypot(u/(24-r),(v+26)/(17-r))>=1)return null;
      }else if(!parkTree&&world.openRoadAt?.(x,z,r))return null;
      return y;
    }
    for(const [kind,x,z,a,b,bearing] of beds){
      const turn=bearing*Math.PI/180,cs=Math.cos(turn),sn=Math.sin(turn);
      const garden=kind==='garden',dune=kind==='desert',ledge=kind==='ledge',dry=dune||kind==='dry';
      const count=Math.ceil(Math.PI*a*b*(garden?.64:touch?.31:.41));
      const phase=hash(x,z,100)*Math.PI*2;
      for(let i=0;i<count;i++){
        const theta=i*2.399963+phase;
        const seed=hash(x+i*.41,z,391);
        const extent=Math.sqrt((i+.1)/count)*(.83+.22*seed);
        const u=Math.sin(theta)*extent*a,v=Math.cos(theta)*extent*b;
        const px=x+cs*u-sn*v,pz=z+sn*u+cs*v;
        const shape=hash(px,pz,703),formSeed=hash(px,pz,496);
        const rock=!garden&&shape<(ledge?.26:dune?.20:.054);
        const shrub=!rock&&formSeed<(garden?.58:dry?.18:.31);
        const r=(.63+.73*seed)*(garden?.75:rock?(ledge?1.12:.72):1.24);
        const y=clear(px,pz,.76*r);if(y===null)continue;
        const step=.78*r;
        const w=clear(px-step,pz,.16),e=clear(px+step,pz,.16);
        const n=clear(px,pz-step,.16),s=clear(px,pz+step,.16);
        if(w===null||e===null||n===null||s===null)continue;
        const gx=(e-w)/step*.5,gz=(s-n)/step*.5;
        if(Math.hypot(gx,gz)>1.04||Math.max(Math.abs(w+e-2*y),Math.abs(n+s-2*y))>.38)continue;
        const h=rock?.68*r:shrub?(garden?1.02:1.17)*r:(.38+.57*formSeed)*r;
        const form=rock?(dune?'sandstone':'stone'):shrub?(dune?'heath':dry?'sapling':'coppice'):
          dry?'drymeadow':garden?'fern':seed<.55?'heathbed':'meadow';
        const light=survey?.lightAt(px,pz)??.82;
        const plant=instance(form,px,y-(region==='alaska'?.18:.06),pz,r,h,seed,light,1.07+.38*shape);
        plant.gradeX=gx;plant.gradeZ=gz;
        addPlant(plant);
      }
    }
    // Soft growth along the margins of clearings. Coordinates and widths
    // are in metres. The patches are illustrative, not additional trunks,
    // perches or obstacles. Leave the centre of each clearing open.
    const margins={
      moosehead:[[-238,1676,-207,1705,9],[-246,1690,-238,1720,7],[-214,1716,-202,1743,6],[-205,1690,-182,1710,8]],
      acadia:[[-1410,-7404,-1361,-7391,2.3],[-1377,-7409,-1337,-7426,2.4],[-1396,-7447,-1357,-7459,2.8]],
      winnipesaukee:[[-12527,-3546,-12489,-3518,4],[-12523,-3518,-12502,-3488,5],[-12506,-3540,-12479,-3567,5]],
      swiss:[[-894,421,-873,452,7],[-854,389,-811,379,4],[-850,420,-815,455,5],[-901,369,-860,370,7]],
      crater:[[-1421,4012,-1366,4054,11],[-1399,3992,-1346,4002,8],[-1372,4067,-1325,4045,8]],
      yosemite:[[4451,-1358,4488,-1312,10],[4474,-1290,4553,-1317,9],[4498,-1372,4563,-1367,11]],
      lofoten:[[3070,3503,3040,3523,7],[3058,3539,3035,3577,6],[3027,3551,3000,3577,5],[2992,3502,3036,3498,6]],
      alaska:[[-28,1720,15,1735,9],[-24,1755,16,1774,7],[23,1728,70,1752,7],[32,1770,62,1782,9]],
      canyon:[[753,158,721,132,11],[728,207,692,177,9],[676,150,711,118,9],[753,199,760,169,8]],
      labrador:[[-64,1740,-28,1772,7],[-45,1735,15,1714,8],[-24,1782,22,1766,8]]
    }[region]||[];
    // Keene and the Balsams already own their tree positions. Restrict
    // planting to those roots, including the managed park at Dixville.
    const estate=region==='dixville',city=region==='surry';
    if(estate||city){
      const sources=estate?[window.dixvilleResortPark?.crowns]:[window.KEENE_CITY?.trees,window.keeneCurbTrees];
      for(const roots of sources)for(const [x,z,h,w] of roots||[]){
        if(!(w>0&&h>=5)||Math.hypot(x-(estate?-155:1980),z-(estate?-309:4553))>108)continue;
        // A street tree stands clear on its pavement, with no brush at its foot.
        if(city&&window.keeneStreetTree?.(x,z))continue;
        margins.push([x,z,x,z,Math.min(city?1.43:4.7,w*.38)]);
      }
    }
    if(origin){
      for(const side of [-1,1]){
        const a=inn.point(6*side,0,-38),b=inn.point(14*side,0,-17);
        margins.push([a.x,a.z,b.x,b.z,6]);
      }
    }
    const dryBank=region==='canyon'||region==='yellowstone';
    const salt=region==='lofoten'||region==='labrador';
    const street=region==='acadia'||region==='surry'||region==='winnipesaukee';
    const northern=region==='dixville'||region==='moosehead'||street;
    const height=dryBank||salt?2.06:street?1.85:3.06;
    function atRoot(x,z,r){
      return clear(x,z,r,true);
    }
    for(const [x,z,endX,endZ,width] of margins){
      const dx=endX-x,dz=endZ-z,len=Math.hypot(dx,dz);
      const count=Math.max(1,Math.ceil(len/2.45));
      for(let i=0;i<count;i++){
        const along=(i+.2+.6*hash(x,z,812+i))/count;
        const across=width*(hash(x,z,612+i)-.5)*1.37;
        const cx=len?x+along*dx-across*dz/len:x,cz=len?z+along*dz+across*dx/len:z;
        const size=hash(cx,cz,92);
        if(size<.15)continue;
        // One central shrub, younger shoots around it, then a broken
        // fringe of low foliage. Mobile retains the same inner roots.
        // The Balsams lawns are mown to the trunks: only a few short tufts
        // of grass are missed there, not a ring of brush round every tree.
        const n=estate?(size<.55?0:3):touch?6:11;
        for(let j=0;j<n;j++){
          const angle=j*2.39996+size*6.28;
          const span=Math.min(width,4.8)*Math.sqrt(j/10)*(.67+.49*hash(cx,cz,308+j));
          const px=cx+Math.cos(angle)*span,pz=cz+Math.sin(angle)*span;
          const seed=hash(px,pz,227),formSeed=hash(px,pz,318);
          const core=j<3,young=!street&&!salt&&!dryBank&&j===0&&formSeed<.53;
          const shrub=northern?'coppice':dryBank||salt?'heath':formSeed<.6?'coppice':'willow';
          const form=estate?'meadow':young?'sapling':core?shrub:dryBank?'drymeadow':salt?'heathbed':formSeed<.48?'fern':'meadow';
          const h=estate?.22+.16*seed:Math.min(3.10,height*(.58+.51*size)*(.78+.4*seed)*(j===0?1:core?.74:.36));
          const r=estate?h*1.5:Math.min(city?1.04:2.85,h*(young?.61:core?1.01:1.8));
          const y=atRoot(px,pz,r);
          if(y===null)continue;
          const w=atRoot(px-r,pz,.1),e=atRoot(px+r,pz,.1);
          const a=atRoot(px,pz-r,.1),b=atRoot(px,pz+r,.1);
          if(w===null||e===null||a===null||b===null)continue;
          const gx=(e-w)/(2*r),gz=(b-a)/(2*r);
          if(Math.hypot(gx,gz)>.85||Math.max(Math.abs(w+e-2*y),Math.abs(a+b-2*y))>.37)continue;
          const light=survey?.lightAt(px,pz)??.82;
          const plant=instance(form,px,y-(region==='alaska'?.18:.08),pz,r,h,seed,light,.94+.47*size);
          plant.gradeX=gx;plant.gradeZ=gz;
          addPlant(plant);
        }
      }
    }
  }
  function tile(i,j){
    const out=[],x=i*cell,z=j*cell;
    const all=original(i,j).filter(t=>t.height>=1.1&&Number.isFinite(t.y));
    all.sort((a,b)=>hash(a.x,a.z,111)-hash(b.x,b.z,111));
    const limit=touch?4:8,selected=all.slice(0,limit);
    if(selected.length<limit&&survey&&!world.landscape?.woodland){
      const surveyTrees=[];
      survey.addInBlock(x,z,x+cell,z+cell,(px,pz,r)=>all.some(t=>(t.x-px)**2+(t.z-pz)**2<r*r),
        (px,py,pz,h,w,needle)=>{if(h>=3)surveyTrees.push({x:px,y:py,z:pz,height:h,width:w,conifer:needle});});
      surveyTrees.sort((a,b)=>hash(a.x,a.z,111)-hash(b.x,b.z,111));selected.push(...surveyTrees.slice(0,limit-selected.length));
    }
    let thickets=region==='yellowstone'?0:touch?1:3;
    for(const t of selected){
      if((world.buildings?.clearance(t.x,t.z)??-Infinity)>t.y+1)continue;
      // The regional specimens already draw every tree here: a second crown only
      // covers them, and round a broadleaf so does a ring of growth at its foot.
      const stem=tree(t),broad=stem.form==='broad';
      if(!(world.canopyStream&&(broad||stem.form==='fir'||stem.form==='pine')))out.push(stem);
      // Break up the bare margins with a core shrub and smaller companions.
      // Keep the same roots as the camera moves between neighbouring tiles.
      if(!broad&&thickets>0&&t.height>4&&hash(t.x,t.z,204)<.55){
        const a=hash(t.x,t.z,231)*Math.PI*2,r=stem.r+1.4;
        const cx=t.x+r*Math.sin(a),cz=t.z+r*Math.cos(a);
        for(let n=0;n<3;n++){
          const px=cx+1.45*n*Math.sin(a+2.4*n),pz=cz+1.45*n*Math.cos(a+2.4*n);
          const land=profile.landAt(px,pz);
          if(land!==1&&land!==2)continue;
          const y=groundAt(px,pz);
          if(y===null||world.blockVegetationAt?.(px,pz,y)||world.blocksLooseStone?.(px,pz))continue;
          const q=profile.zone(px,pz);
          if(q.rock||q.developed||q.ice||q.submerged||(survey?.closureAt(px,pz)??0)>.83)continue;
          const seed=hash(px,pz,278),light=survey?.lightAt(px,pz)??.83;
          const h=(1.35+seed)*(n===0?1:.63);
          const form=n===2||region==='canyon'?ecology[0]:'coppice';
          out.push(instance(form,px,y-.04,pz,h*.72,h,seed,light,.96+.26*seed));
        }
        thickets--;
      }
      if(region!=='yellowstone'&&!broad&&hash(t.x,t.z,988)>.49)scatter(out,t.x,t.z,Math.min(8,stem.r*1.9+2),touch?2:4,1.15);
    }
    // Yellowstone's ground plants come from its world, without groups on this grid.
    for(let k=0;k<(region==='yellowstone'?0:touch?3:6);k++){
      const px=x+cell*hash(x,z,119+k*3),pz=z+cell*hash(x,z,889+k*7);
      if(groundAt(px,pz)===null)continue;
      const q=profile.zone(px,pz);if(q.ice||q.submerged||q.developed)continue;
      if(region==='surry'&&!selected.length)continue;
      const open=['canyon','lofoten','acadia','swiss','yellowstone','crater'].includes(region);
      if(open||selected.length||q.cover>.24)scatter(out,px,pz,6+8*hash(px,pz,28),touch?3:6,1.32,open&&q.rock);
    }
    if(region!=='yellowstone')meadow(out,x,z);
    const plantings=gardens.get(key(i,j));
    if(plantings)out.push(...plantings);
    // Main Street is paved south of the common: no wild growth on it.
    return region==='surry'?out.filter(p=>!(p.z>4420&&window.keeneStreetTree?.(p.x,p.z))):out;
  }
  function landing(t){
    if(!t)return [];
    const out=[],branch=t.type==='branch',x=branch?t.tree.x:t.x,z=branch?t.tree.z:t.z;
    // A street tree is already drawn in full.
    if(branch&&!t.tree.street)out.push(tree(t.tree,true,t.label));
    if(!branch){
      // Broken stone at the base of an existing shelf. Keep the bearing face and
      // the incoming wingspan clear, and bury each piece into the sampled ground.
      for(let i=0;i<65;i++){
        const a=i*2.39996+.7*hash(x,z,i),d=1.9+10.5*hash(x,z,231+i)**1.35;
        const px=x+d*Math.cos(a),pz=z+d*Math.sin(a),y=groundAt(px,pz);
        if(y===null||world.openRoadAt?.(px,pz,.38))continue;
        const v=hash(px,pz,122),r=.12+.50*v*v,light=survey?.lightAt(px,pz)??.75;
        out.push(instance(region==='canyon'?'sandstone':'stone',px,y-.06,pz,r*1.45,r*.47,v,light,.75+.28*v));
        if(i%4===0&&Math.hypot(floor(px+1,pz)-floor(px,pz),floor(px,pz+1)-floor(px,pz))<.69){
          const f=region==='canyon'?'grass':region==='lofoten'||region==='acadia'?'heath':ecology[0];
          out.push(instance(f,px+.12,y-.035,pz+.16,.23+.39*v,.19+.31*v,v,light,.82));
        }
      }
    }
    const isTown=region==='surry';
    if(!isTown){
      for(let k=0;k<22;k++){
        const a=k*2.39996+.4*hash(x,z,k),r=3+24*Math.sqrt((k+.5)/22);
        const px=x+Math.cos(a)*r,pz=z+Math.sin(a)*r;
        if((px-t.x)*t.direction.x+(pz-t.z)*t.direction.z>0&&Math.abs((px-t.x)*t.direction.z-(pz-t.z)*t.direction.x)<2.5)continue;
        scatter(out,px,pz,2.6+2.8*hash(x,z,73*k),touch?4:8,1.15,!branch);
      }
    }
    return out;
  }
  let centerI=Infinity,centerJ=Infinity,selectedSite=null,landingItems=[],total=0,treeCount=0,lowCount=0;
  function rebuild(i,j,t){
    const keep=new Set(),byForm=new Map();
    function add(obj){
      const id=obj.form+obj.variant+(obj.contactNeedles||obj.altonBlades?'Perch':'');let rows=byForm.get(id);if(!rows)byForm.set(id,rows=[]);rows.push(obj);
    }
    for(let b=j-rings;b<=j+rings;b++)for(let a=i-rings;a<=i+rings;a++){
      if(Math.hypot(Math.max(0,Math.abs(a-i)-1)*cell,Math.max(0,Math.abs(b-j)-1)*cell)>reach)continue;
      const k=key(a,b);keep.add(k);let items=tiles.get(k);if(!items){items=tile(a,b);tiles.set(k,items);}
      for(const row of items)if(!(t?.tree&&Math.abs(row.x-t.tree.x)<.05&&Math.abs(row.z-t.tree.z)<.05))add(row);
    }
    for(const k of tiles.keys())if(!keep.has(k))tiles.delete(k);
    for(const row of landingItems)add(row);
    total=0;treeCount=0;lowCount=0;
    upload(byForm,forms,false);
  }
  const detailForms=new Map();
  let detailCount=0;
  function branches(roots,radius){
    const byForm=new Map();
    for(const [x,y,z,h,w,id,phase,lit] of roots){
      const seed=phase-Math.floor(phase);
      const form=id<4?'broad':id<6?'fir':'pine';
      const item=instance(form,x,y,z,w*(form==='broad'?.46:.50),h,seed,lit,.85+.25*seed,phase*17.319*Math.PI*2);
      item.detailReach=radius;
      const key=form+item.variant;
      let group=byForm.get(key);if(!group){group=[];byForm.set(key,group);}
      group.push(item);
    }
    upload(byForm,detailForms,true);
    detailCount=roots.length;
  }
  // Measure the actual specimen once. Bound rotation, grade, spray camber
  // and full wind travel (localFront is normalized, max sway = 1.11).
  function limits(geo){
    const {position:p,sprayRoll:r,organ:o}=geo.attributes;
    if(!p||!r||!o)return null;
    let width=0,height=0,roll=0,wind=0;
    for(let i=0;i<p.count;i++){
      width=Math.max(width,Math.hypot(p.getX(i),p.getZ(i)));
      height=Math.max(height,Math.abs(p.getY(i)-.5));
      roll=Math.max(roll,Math.abs(r.getY(i)));
      wind=Math.max(wind,Math.abs(o.getZ(i))*Math.max(.07,p.getY(i)));
    }
    return {width,height,roll,wind};
  }
  // Keep the survey intact for collision, lighting and perches. The nested
  // lake pass must never overwrite the main camera's pending draw buffers.
  function viewGeometry(batch){
    const g=new T.InstancedBufferGeometry();
    g.setIndex(batch.geo.index);
    for(const [name,a] of Object.entries(batch.geo.attributes)){
      g.setAttribute(name,a.isInstancedBufferAttribute?
        new T.InstancedBufferAttribute(new a.array.constructor(a.array.length),a.itemSize).setUsage(T.DynamicDrawUsage):a);
    }
    return g;
  }
  const volume=new T.Sphere(),eye=new T.Vector3(),sets=[forms,detailForms];
  // Private one-root study: compact shared leaf blades and twig columns.
  // Exact generic trunk, leaf atlas and stock far crown are still supplied by the pre-existing specimen.
  const altonDebug={allocBytes:0,rows:[],maxVisible:[0,0],maxRequested:[0,0],overflow:[0,0],maxByGroup:[[0,0,0,0],[0,0,0,0]]};
  const altonBatches=[],altonFrames=[null,null];
  let altonFans=[],altonActive=false,altonTree=null,altonCos=1,altonSin=0,altonMode=null;
  let warmAlton=[true,true,true,true];
  const leafCentre=new T.Vector3(),twigRadius=new T.Sphere();
  const nearLeaves=4.65;
  const twilightCaps=[2300,2300,2300,800];
  const rotationCentre=()=>new T.Vector4();
  function altonRoot(row){
    altonActive=true;altonTree=row;altonCos=Math.cos(row.az);altonSin=Math.sin(row.az);
    for(const b of altonBatches){
      b.mesh.material.uniforms.treeAnchor.value.set(row.x,row.y,row.z,row.seed*26);
      b.mesh.material.uniforms.treeBody.value.set(row.r,row.h,row.az,row.seed*2-1);
      b.mesh.material.uniforms.treeLight.value.set(row.light,row.gain,row.detailReach||0);
      b.mesh.material.uniforms.groundGrade.value.set(row.gradeX||0,row.gradeZ||0);
    }
  }
  function makeTwigBase(){
    const p=[],n=[],uv=[],indices=[],sides=3;
    for(let layer=0;layer<2;layer++)for(let i=0;i<=sides;i++){
      const a=i/sides*Math.PI*2,c=Math.cos(a),s=Math.sin(a);
      p.push(c,s,layer);n.push(c,s,0);uv.push(i/sides,layer);
    }
    for(let i=0;i<sides;i++)indices.push(i,i+sides+1,i+1,i+1,i+sides+1,i+sides+2);
    return {pos:p,norm:n,uv,tri:indices};
  }
  function makeAltonMeshes(data){
    if(altonBatches.length)return;
    altonFans=data.fans.map(f=>({...f,bound:[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity]}));
    const all=data.tips.concat([data.wood]);
    function byte(v){return Math.floor(Math.max(0,Math.min(1,v))*255+.5);}
    function half(v){return Math.floor(Math.max(-1,Math.min(1,v))*32767+.5);}
    for(let k=0;k<4;k++){
      const isTwig=k===3,source=all[k],stride=isTwig?11:10;
      const n=source.length/stride,p=new Float32Array(n*3),q=new Int16Array(n*4),values=new Uint8Array(n*4);
      for(let j=0;j<n;j++){
        const a=j*stride;p.set(source.slice(a,a+3),j*3);
        for(let i=0;i<4;i++)q[j*4+i]=half(source[a+3+i]);
        if(isTwig)values.set([byte(source[a+7]/.65),byte(source[a+8]/.005),byte(source[a+9]/.005),byte(source[a+10])],j*4);
        else values.set([byte(source[a+7]/2),byte(source[a+8]),byte(source[a+9]/.10),0],j*4);
      }
      for(const f of altonFans){
        const span=k===3?f.wood:f.ranges[k],b=f.bound;
        for(let j=span[0];j<span[1];j++)for(let i=0;i<3;i++){
          const v=p[j*3+i];b[i]=Math.min(v,b[i]);b[i+3]=Math.max(v,b[i+3]);
          if(isTwig){
            const qi=j*stride+3,[a,c,d,w]=source.slice(qi,qi+4),len=source[qi+4];
            const end=v+len*[2*(a*d+c*w),2*(c*d-a*w),1-2*(a*a+c*c)][i];
            b[i]=Math.min(end,b[i]);b[i+3]=Math.max(end,b[i+3]);
          }
        }
      }
      const f=isTwig?makeTwigBase():data.profiles[k],g=new T.InstancedBufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(isTwig?f.pos:f.pos.flat(),3));
      g.setAttribute('normal',new T.Float32BufferAttribute(isTwig?f.norm:f.norm.flat(),3));
      g.setAttribute('uv',new T.Float32BufferAttribute(isTwig?f.uv:f.uv.flat(),2));
      g.setAttribute('organ',new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count*3),3));
      g.setAttribute('sprayRoll',new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count*3),3));
      g.setIndex(f.tri);g.instanceCount=0;
      const material=new T.ShaderMaterial({
        side:T.DoubleSide,userData:{crownLight:true},vertexShader:mat.vertexShader,fragmentShader:mat.fragmentShader,
        defines:isTwig?{ALTON_INST_WOOD:1}:{ALTON_INST_LEAF:1},
        uniforms:{...baseUniforms,treeAnchor:{value:rotationCentre()},treeBody:{value:rotationCentre()},
          treeLight:{value:new T.Vector3()},groundGrade:{value:new T.Vector2()}}
      });
      altonMode=material.uniforms.altonLeafGeometry;
      window.aerieLens?.material(material);
      const mesh=new T.Mesh(g,material);mesh.name=isTwig?'Alton capped existing-fork twig instances':'Alton shared 3D blade '+k;
      mesh.frustumCulled=false;mesh.visible=false;group.add(mesh);world.receiveWeather?.(mesh);
      const views=[0,1].map(()=>{
        const view=new T.InstancedBufferGeometry();
        for(const [name,attr] of Object.entries(g.attributes))view.setAttribute(name,attr);
        view.setIndex(g.index);
        for(const [name,type,width,norm] of [['organicCenter',Float32Array,3,false],['organicQuat',Int16Array,4,true],['organicParms',Uint8Array,4,true]]){
          const attr=new T.InstancedBufferAttribute(new type(twilightCaps[k]*width),width,norm).setUsage(T.DynamicDrawUsage);
          altonDebug.allocBytes+=attr.array.byteLength;view.setAttribute(name,attr);
        }
        view.instanceCount=0;return view;
      });
      mesh.geometry=views[0];
      altonDebug.allocBytes+=p.byteLength+q.byteLength+values.byteLength;
      altonBatches.push({mesh,views,p,q,values});
    }
  }
  function altonPlaced(x,y,z,out){
    const t=altonTree,dx=(altonCos*x-altonSin*z)*t.r,dz=(altonSin*x+altonCos*z)*t.r;
    return out.set(t.x+dx,t.y+y*t.h+(t.gradeX||0)*dx+(t.gradeZ||0)*dz,t.z+dz);
  }
  function altonRestore(depth){
    if(depth>1||!altonBatches.length)return;
    const saved=altonFrames[depth];
    for(let k=0;k<4;k++){
      const b=altonBatches[k];
      if(saved){b.mesh.geometry=saved[k][0];b.mesh.visible=saved[k][1];}
      else b.mesh.visible=false;
    }
    altonFrames[depth]=null;
  }
  function altonView(camera,frustum,depth){
    if(depth>1||!altonBatches.length)return;
    if(!altonActive||(!altonMode||altonMode.value===0)){for(const b of altonBatches)b.mesh.visible=false;return;}
    altonFrames[depth]=altonBatches.map(b=>[b.mesh.geometry,b.mesh.visible]);
    const t=altonTree,eye=camera.position, counts=[0,0,0,0],wanted=[0,0,0,0];
    if(Math.hypot(eye.x-t.x,eye.z-t.z)<14){
      // Within this 14m root gate the existing canopy shader always uses
      // only the nearest weather grid, not the kilometer-scale blend.
      const wu=wind.uniforms,cs=wu.canopyCenter.value,front=wu.canopyFlow.value.image.data;
      const fx=Math.max(0,Math.min(64,Math.floor((t.x-cs.x)/8+32.5)));
      const fz=Math.max(0,Math.min(64,Math.floor((t.z-cs.y)/8+32.5)));
      const fi=(65*fz+fx)*4,pulse=wu.canopyFraction.value;
      const f=(front[fi]*(1-pulse)+front[fi+1]*pulse)/255,flow=wu.canopyDownwind.value;
      const phase=clock.value-(t.x*flow.x+t.z*flow.y)*.029+t.seed*26;
      const swing=.17+.46*f,lean=.48*f;
      for(const fan of altonFans){
        const b=fan.bound, center=altonPlaced((b[0]+b[3])*.5,(b[1]+b[4])*.5,(b[2]+b[5])*.5,leafCentre);
        const margin=.22+.055*Math.min(t.h,14)*(swing+lean)*Math.max(.1,b[4]+.02);
        const extent=margin+.5*Math.hypot((b[3]-b[0])*t.r,(b[4]-b[1])*t.h,(b[5]-b[2])*t.r);
        if(center.distanceToSquared(eye)>(nearLeaves+extent)**2||!frustum.intersectsSphere(twigRadius.set(center,extent)))continue;
        for(let k=0;k<4;k++){
          const batch=altonBatches[k],view=batch.views[depth],span=k===3?fan.wood:fan.ranges[k];
          for(let j=span[0];j<span[1];j++){
            let n=counts[k],a=j*3,x=batch.p[a],y=batch.p[a+1],z=batch.p[a+2],pad=.18;
            let flex=.10*batch.values[j*4+2]/255;
            if(k===3){
              const i=j*4,qx=batch.q[i]/32767,qy=batch.q[i+1]/32767,qz=batch.q[i+2]/32767,qw=batch.q[i+3]/32767;
              const half=.325*batch.values[i]/255;
              const dx=half*2*(qx*qz+qy*qw),dy=half*2*(qy*qz-qx*qw),dz=half*(1-2*(qx*qx+qy*qy));
              x+=dx;y+=dy;z+=dz;
              pad=.10+Math.hypot(dx*t.r,dy*t.h,dz*t.r);flex=.005;
            }
            const C=altonPlaced(x,y,z,leafCentre);
            const bend=flex*Math.min(t.h,14)*(swing*Math.sin(1.75*phase+y*2)+lean)*Math.max(.07,y);
            C.x+=flow.x*bend;C.z+=flow.y*bend;
            if(C.distanceToSquared(eye)>(nearLeaves+pad)**2||!frustum.intersectsSphere(twigRadius.set(C,pad)))continue;
            wanted[k]++;
            if(n>=twilightCaps[k])continue;
            const Q=view.attributes.organicQuat.array,P=view.attributes.organicCenter.array,Y=view.attributes.organicParms.array;
            for(let i=0;i<3;i++)P[n*3+i]=batch.p[a+i];
            a=j*4;
            for(let i=0;i<4;i++){Q[n*4+i]=batch.q[a+i];Y[n*4+i]=batch.values[a+i];}
            counts[k]++;
          }
        }
      }
    }
    for(let k=0;k<4;k++){
      const batch=altonBatches[k],view=batch.views[depth];
      // Test only: warm the four actual programs once through the normal renderer
      // outside the foliage radius with a fully vertex-rejected sentinel.
      const warm=depth===0&&warmAlton[k]&&!counts[k];
      if(warm){
        view.attributes.organicCenter.array.set([0,-100,0]);
        view.attributes.organicQuat.array.set([0,0,0,32767]);
      }
      view.instanceCount=counts[k]||(+warm);
      batch.mesh.geometry=view;batch.mesh.visible=!!view.instanceCount;
      if(depth===0)warmAlton[k]=false;
      for(const attribute of ['organicCenter','organicQuat','organicParms']){
        const a=view.attributes[attribute];if(!view.instanceCount)continue;
        a.clearUpdateRanges?.();a.addUpdateRange?.(0,view.instanceCount*a.itemSize);a.needsUpdate=true;
      }
    }
    const n=counts[0]+counts[1]+counts[2],raw=wanted[0]+wanted[1]+wanted[2];
    const tris=n*8+counts[3]*6,rawTris=raw*8+wanted[3]*6;
    altonDebug.maxVisible[depth]=Math.max(altonDebug.maxVisible[depth],tris);
    altonDebug.maxRequested[depth]=Math.max(altonDebug.maxRequested[depth],rawTris);
    altonDebug.maxByGroup[depth]=altonDebug.maxByGroup[depth].map((v,i)=>Math.max(v,wanted[i]));
    if(rawTris>tris)altonDebug.overflow[depth]++;
    if(altonDebug.rows.length<2000)altonDebug.rows.push([clock.value,depth,...counts,...wanted,eye.x,eye.y,eye.z]);
  }
  function disposeAlton(){
    for(const a of altonBatches){a.mesh.removeFromParent();a.mesh.material.dispose();for(const v of a.views)v.dispose();}
    altonBatches.length=0;altonFans.length=0;altonActive=false;
  }

  function selectView(camera,frustum,depth){
    if(!group.visible||depth>1)return;
    eye.setFromMatrixPosition(camera.matrixWorld);
    altonView(camera,frustum,depth);
    for(const set of sets)for(const batch of set.values()){
      if(!batch.limits||!batch.mesh.visible||batch.mesh.castShadow)continue;
      const g=batch.views[depth]??=viewGeometry(batch);
      const {treeAnchor:a,treeBody:b,treeLight:l,groundGrade:q}=batch.geo.attributes;
      const {treeAnchor:anchor,treeBody:body,treeLight:light,groundGrade:grade}=g.attributes;
      // This runs for every tree, for every camera, every frame. It reads and
      // writes the typed arrays here: through the shared attribute accessors and
      // vector methods, each number read became a new object for the collector.
      const A=a.array,B=b.array,L=l.array,Q=q.array,radii=batch.radii,planes=frustum.planes;
      const toA=anchor.array,toB=body.array,toL=light.array,toQ=grade.array,count=batch.geo.instanceCount;
      const ex=eye.x,ey=eye.y,ez=eye.z;
      let n=0;
      scan: for(let i=0;i<count;i++){
        const at=i*4,lit=i*3,x=A[at],y=A[at+1],z=A[at+2],h=B[at+1],d=L[lit+2];
        // Match the shader's two distinct fade centres, with rounding slack.
        const dx=x-ex,dy=y+(d>0?.57*h:0)-ey,dz=z-ez;
        const far=(d>0?d:reach)+1;
        if(dx*dx+dy*dy+dz*dz>far*far)continue;
        const middle=y+.5*h,outside=-radii[i];
        for(let p=0;p<6;p++){
          const plane=planes[p],normal=plane.normal;
          if(normal.x*x+normal.y*middle+normal.z*z+plane.constant<outside)continue scan;
        }
        const to=n*4,put=n*3,from=i*2;
        for(let k=0;k<4;k++){toA[to+k]=A[at+k];toB[to+k]=B[at+k];}
        toL[put]=L[lit];toL[put+1]=L[lit+1];toL[put+2]=L[lit+2];
        toQ[n*2]=Q[from];toQ[n*2+1]=Q[from+1];
        n++;
      }
      g.instanceCount=n;
      if(n)anchor.needsUpdate=body.needsUpdate=light.needsUpdate=grade.needsUpdate=true;
      batch.mesh.geometry=g;
    }
  }
  function restoreView(depth){
    if(depth>1)return;
    altonRestore(depth);
    for(const set of sets)for(const b of set.values())b.mesh.geometry=depth?b.views[0]||b.geo:b.geo;
  }
  function releaseBatch(b){
    for(const g of b.views)g?.dispose();
    b.views.length=0;b.geo.dispose();
  }
  // Surveyed limbs stand in for a crown only where no regional specimen does.
  let limbMat=null;
  function limbMaterial(){
    if(!limbMat){
      limbMat=new T.ShaderMaterial({side:T.DoubleSide,userData:{crownLight:true},uniforms:{...mat.uniforms},
        vertexShader:mat.vertexShader,fragmentShader:mat.fragmentShader});
      window.aerieLens?.material(limbMat,1.8,3.4);
      world.canopyStream?.maskMaterial(limbMat,'treeAnchor.xyz');
    }
    return limbMat;
  }
  function upload(byForm,forms,detail){
    for(const [k,batch] of forms)if(!byForm.has(k)){
      batch.mesh.visible=false;
      if(batch.alton)altonActive=false;
    }
    for(const [id,items] of byForm){
      const first=items[0];let batch=forms.get(id);
      // Meadow swards are crossed cards: on the canyon's bare floor they lie
      // there as dark crosses. The shrubs carry that ground by themselves.
      if(region==='canyon'&&/^(meadow|drymeadow|heathbed)$/.test(first.form))continue;
      if(!batch){
        // The canyon's low plants are desert shrubs, not leafed tufts.
        const shape=region==='canyon'&&(first.form==='grass'||first.form==='heath')?'mound':first.form;
        const geo=window.makeApproachSpecimen(T,shape,first.variant,region==='dixville',first.contactNeedles,first.altonBlades);
        const mesh=new T.Mesh(geo,detail?limbMaterial():mat);mesh.name=first.form+(detail?' · surveyed limbs':' · approach');mesh.frustumCulled=false;world.receiveWeather?.(mesh);group.add(mesh);batch={geo,mesh,cap:0,views:[],limits:limits(geo)};
        if(geo.userData.altonData){makeAltonMeshes(geo.userData.altonData);delete geo.userData.altonData;batch.alton=true;}forms.set(id,batch);
      }
      if(batch.cap<items.length){
        if(batch.cap)releaseBatch(batch);
        batch.cap=2**Math.ceil(Math.log2(Math.max(8,items.length)));
        batch.radii=new Float32Array(batch.cap);
        for(const [name,n] of [['treeAnchor',4],['treeBody',4],['treeLight',3],['groundGrade',2]]){
          const attr=new T.InstancedBufferAttribute(new Float32Array(batch.cap*n),n);attr.setUsage(T.DynamicDrawUsage);batch.geo.setAttribute(name,attr);
        }
      }
      const anchor=batch.geo.getAttribute('treeAnchor'),body=batch.geo.getAttribute('treeBody'),lighting=batch.geo.getAttribute('treeLight'),grade=batch.geo.getAttribute('groundGrade');
      items.forEach((o,k)=>{anchor.setXYZW(k,o.x,o.y,o.z,o.seed*26);body.setXYZW(k,o.r,o.h,o.az,o.seed*2-1);lighting.setXYZ(k,o.light,o.gain,o.detailReach||0);grade.setXY(k,o.gradeX||0,o.gradeZ||0);});
      const bounds=batch.limits;
      if(bounds)for(let i=0;i<items.length;i++){
        const h=body.getY(i),r=body.getX(i),w=bounds.width*r;
        const dy=h*bounds.height+bounds.roll*Math.abs(r-h)+w*Math.hypot(grade.getX(i),grade.getY(i));
        batch.radii[i]=1+Math.hypot(dy,w+1.12*bounds.wind*Math.min(h,14));
      }
      grade.needsUpdate=anchor.needsUpdate=body.needsUpdate=lighting.needsUpdate=true;batch.geo.instanceCount=items.length;batch.mesh.visible=true;
      if(batch.alton)altonRoot(items[0]);
      if(detail)continue;
      total+=items.length;
      if(['fir','pine','broad','shrub'].includes(first.form))treeCount+=items.length;else lowCount+=items.length;
    }
  }
  return {group,branches,selectView,restoreView,altonDebug,leafSheet:texture,setVisible(on){group.visible=on;ledges?.setVisible(on);params.approachStrength.value=on&&params.approachGround.value?1:0;},
    update(position,seconds=clock.value,target=selectedSite){
      ledges?.update();clock.value=seconds;const i=Math.floor(position.x/cell),j=Math.floor(position.z/cell),id=target?.id;
      if(id!==selectedSite?.id){
        landingItems=landing(target);centerI=Infinity;
        const root=params.approachRoot.value,seat=params.approachSeat.value;
        if(target?.type==='branch'){
          // Preserve the fine outer needles of the regional specimen. The
          // new woody limbs fill its interior at the same surveyed root.
          const needle=landingItems[0]?.form==='pine'||landingItems[0]?.form==='fir';
          root.set(target.tree.x,target.tree.y,target.tree.z,needle?0:1);seat.set(target.x,target.y,target.z,1);
          params.approachAxis.value.set(target.direction.x,target.direction.z);
        }else{root.w=0;seat.w=0;}
      }
      selectedSite=target;
      if(i!==centerI||j!==centerJ){centerI=i;centerJ=j;rebuild(i,j,target);}
    },
    get counts(){return {surveyBranches:detailCount,stems:treeCount,lowPlantsAndStone:lowCount,instances:total,nearLanding:landingItems.length,scannedLedges:ledges?.count||0};},
    dispose(){ledges?.dispose();scene.remove(group);for(const b of [...forms.values(),...detailForms.values()])releaseBatch(b);mat.dispose();limbMat?.dispose();texture.dispose();tiles.clear();forms.clear();}
  };
};
