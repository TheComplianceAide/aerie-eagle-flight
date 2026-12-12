// Each woodland tree is the same set of world-fixed sections throughout a flight.
// The source is a textured, multi-million-triangle specimen. Six depth layers in
// each direction preserve the separation between its trunk and groups of leaves.
window.aerieWoodland=(()=>{
  // Camera distance is measured from the root by both the forest and its original
  // native cards. The outermost visibility is inside the preloaded block border.
  const rangeGLSL=`
    float woodlandWeight(vec3 root,float reach,float paired){
      float phase=fract(dot(root.xz,vec2(.0713,.0449)));
      float d=distance(cameraPosition,root);
      return mix(1.,smoothstep(36.,126.,d),paired)*(1.-smoothstep(reach*(.57+.07*phase),reach*(.86+.11*phase),d));
    }`;
  // Both the full branch mesh and the sliced scans use this same profile.
  // The root picks a persistent growth habit. Neighbouring trees share a
  // little of the same exposure, without repeating an entire silhouette.
  const growthGLSL=`
    vec3 crownHabit(vec2 root){
      vec3 seed=fract(vec3(root.xyx)*vec3(.1031,.1030,.0973));
      seed+=dot(seed,seed.yzx+31.32);
      return fract((seed.xxy+seed.yzz)*seed.zyx);
    }
    vec2 grownBranch(vec2 branch,float t,vec3 habit,float conifer){
      // t is the fraction of the original survey height. A leaning leader
      // never lifts the root, and the vertical span is unchanged.
      float skirt=1.-smoothstep(.17,.64,t);
      float shoulder=1.-smoothstep(.0,.38,abs(t-.64));
      float tip=smoothstep(.55,1.,t);
      float lower=mix(.69,1.50,habit.x);
      float upper=mix(.73,1.40,habit.y);
      float radius=mix(1.,lower,skirt)+shoulder*(upper-1.);
      // Keep lower boughs long on open specimens while exposing the leader.
      // This profile is shared by the shadow caster and the native firs.
      float spire=smoothstep(.34,1.,t);
      radius*=mix(1.,mix(.48,.88,habit.z),spire*conifer);
      vec2 ecc=vec2(habit.z,habit.x)-.5;
      vec2 bend=(ecc*(.42*t+.26*tip)+(.5-habit.yz)*.19*shoulder)*mix(.74,1.,conifer);
      return branch*radius*(1.+.36*ecc)+bend;
    }
  `;
  // Adjacent trees share soil, exposure and leaf age. Two non-aligned grids
  // in metres follow a slope through the native, scanned and far stand passes.
  // Use the root here, so the whole crown keeps its colour while it sways.
  const standGLSL=`
    float colony(vec2 uv){
      vec2 i=floor(uv),f=fract(uv);
      f=f*f*(3.-2.*f);
      vec4 x=i.x+vec4(0.,1.,0.,1.),y=i.y+vec4(0.,0.,1.,1.);
      vec4 h=fract(x*.1031+y*.11369);
      h*=h+33.33;
      vec4 v=fract(h*(h+13.7));
      return mix(mix(v.x,v.y,f.x),mix(v.z,v.w,f.x),f.y);
    }
    float standGrowth(vec3 p){
      vec2 slope=mat2(.80,.60,-.60,.80)*p.xz+vec2(.83,-.41)*p.y;
      float stand=colony(slope/137.);
      float group=colony((p.xz+54.*stand)/46.);
      return smoothstep(.16,.83,.63*stand+.37*group);
    }
    vec3 canopyPigment(float growth){
      // From blue-green shaded stands to the sunlit yellow-green margin.
      return mix(vec3(.34,.51,.73),vec3(1.22,1.06,.76),growth);
    }
  `;
  function geometry(T){
    const positions=[],uvs=[],sections=[],faces=[];
    for(let axis=0;axis<3;axis++)for(let slice=0;slice<6;slice++){
      const depth=(slice+.5)/3-1,first=positions.length/3;
      // The two upright sections that contain the trunk straddle its axis.
      // Give them a short lower segment so only their stems converge at grade.
      const stem=axis!==2&&(slice===2||slice===3);
      // The shoulder and skirt rows let all vertical sections follow the
      // same taper as the horizontal layers. Keep the central stem joint.
      const rows=axis===2?[-1,1]:stem?[-1,-.58,-.25,.34,1]:[-1,-.25,.34,1];
      for(const y of rows)for(const x of [-1,1]){
        if(axis===0)positions.push(x,y,depth);
        else if(axis===1)positions.push(depth,y,x);
        else positions.push(x,depth,y);
        uvs.push(.5+.5*x,.5-.5*y);sections.push(axis,slice);
      }
      if(axis===2&&slice>=3){
        // A leader and four descending branches replace the flat upper layer.
        // The centre has the same UV as the original section at the stem.
        positions.push(0,depth,0);uvs.push(.5,.5);sections.push(axis,slice);
        for(const [a,b] of [[0,1],[1,3],[3,2],[2,0]])faces.push(first+a,first+b,first+4);
        continue;
      }
      for(let j=0;j<rows.length-1;j++){
        const a=first+j*2;
        faces.push(a,a+1,a+3,a,a+3,a+2);
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
    g.setAttribute('section',new T.Float32BufferAttribute(sections,2));
    g.setIndex(faces);return g;
  }
  function material(T,world,params,surveyGLSL,textures,reach,boughs){
    // Touch ships one fewer mip level in its half-resolution atlas.
    const atlasSize=textures[0]?.image?.width??2304;
    const maxShadowMip=4.5+Math.log2(atlasSize/2304);
    return new T.ShaderMaterial({side:T.DoubleSide,
      uniforms:{...params,branchRadius:{value:0},woodlandColour:{value:textures[0]},woodlandNormals:{value:textures[1]},
        standSun:{value:world.sunMask||null}},
      vertexShader:surveyGLSL+rangeGLSL+standGLSL+growthGLSL+`
        uniform vec3 landscapeSun;uniform sampler2D standSun;uniform float branchRadius;
        attribute vec4 treeRoot,crownSize;attribute vec4 standExposure;attribute vec3 solarLine;attribute vec2 section;
        varying vec3 specimenPoint,sunInCrown;varying vec4 stand;varying float specimenId;
        varying vec2 sampleUV,rotation;varying vec3 incident,pigment;varying float reflectance;
        varying float visibility,axisWeight,range,needle,shadowLine;
        void main(){
          float h=crownSize.x,r=crownSize.y*.53,phase=treeRoot.w;
          float variant=crownSize.z;needle=step(3.5,variant);
          sampleUV=(vec2(mod(variant,2.)*6.+section.y,floor(variant/2.)*3.+section.x)+
                    (4.+184.*uv)/192.)/12.;
          float yaw=6.2831853*fract(phase*17.319);
          rotation=vec2(cos(yaw),sin(yaw));
          mat2 spin=mat2(rotation.x,-rotation.y,rotation.y,rotation.x);
          specimenPoint=position;specimenId=variant;
          vec2 localSun=vec2(dot(landscapeSun.xz,spin[0]),dot(landscapeSun.xz,spin[1]));
          sunInCrown=normalize(vec3(localSun.x/max(r,.1),landscapeSun.y/max(.5*h,.1),localSun.y/max(r,.1)));
          // Uneven branch spread and a small lean, anchored at the same root.
          vec2 lean=vec2(fract(phase*27.83),fract(phase*61.17))-.5;
          vec3 habit=crownHabit(treeRoot.xz);
          vec2 shape=grownBranch(position.xz,.5+.5*position.y,habit,needle);
          vec2 foot=spin*(shape+lean*.15*(position.y+1.))*r;
          // Shorten one side of the upper crown around its own stem.
          // Apply the same transform to all eighteen sections. Keep the tip
          // and base at their surveyed elevations.
          float spread=dot(position.xz,habit.xy-.5);
          float shoulder=1.-position.y*position.y;
          float asymmetry=.23*spread*shoulder*(1.-needle);
          // The taper follows each specimen, so leaning crowns retain the
          // same silhouette when the camera crosses their horizontal layers.
          if(section.x>1.5&&section.y>=3.){
            float radius=.5*dot(position.xz,position.xz);
            float fall=mix(.16,.36,habit.z)*mix(1.,.54,needle);
            asymmetry+=.096*(1.-radius)-fall*radius;
          }
          float root=(section.x<1.5&&abs(section.y-2.5)<1.)?1.-smoothstep(-1.,-.58,position.y):0.;
          foot*=1.-.95*root;
          vec3 p=treeRoot.xyz+vec3(foot.x,(.5+.5*(position.y+asymmetry))*h-.26*root,foot.y);
          visibility=woodlandWeight(treeRoot.xyz,${reach.toFixed(1)},step(.999,crownSize.w)*(1.-step(1.999,crownSize.w)));
          if(visibility<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
          vec3 look=cameraPosition-(treeRoot.xyz+vec3(0.,h*.57,0.));
          ${boughs?`
          if(needle<.5&&(crownSize.w<.999||crownSize.w>=1.999)){
            float r=distance(cameraPosition,treeRoot.xyz+vec3(0.,.50*h,0.));
            visibility*=mix(1.,smoothstep(19.,46.,r),smoothstep(-.48,-.16,position.y));
          }`:''}
          range=length(look);look/=max(.001,range);
          if(branchRadius>0.&&crownSize.w>=1.999){
            // Leave the interior foliage under the curved branches until
            // the solid limbs are in view. Avoid a screen-space discard.
            float sectionFade=smoothstep(.32,.88,range/branchRadius);
            visibility*=mix(.14,1.,sectionFade);
          }
          // The leaf's horizontal offset toward the sun also changes
          // the height of its shadow intercept. Use actual deformed limbs.
          vec2 sunAxis=landscapeSun.xz/max(.08,length(landscapeSun.xz));
          float across=dot(foot,vec2(-sunAxis.y,sunAxis.x))/max(.1,min(7.,crownSize.y*.24));
          float horizon=mix(solarLine.y,across<0.?solarLine.x:solarLine.z,min(1.,abs(across)));
          shadowLine=horizon+dot(foot,sunAxis)*landscapeSun.y/(max(.08,length(landscapeSun.xz))*h);
          stand=vec4(standExposure.xyz,max(0.,-dot(look,landscapeSun)));
          vec2 local=vec2(dot(look.xz,spin[0]),dot(look.xz,spin[1]));
          vec3 weights=abs(vec3(local.y,local.x,look.y));
          axisWeight=weights[int(section.x)]/max(.01,max(weights.x,max(weights.y,weights.z)));
          if(axisWeight<.075){gl_Position=vec4(2.,2.,2.,1.);return;}
          vec4 field=landscapeSurvey(landscapeUV(treeRoot.xz));
          ${params.landscapeStation.value.z>0?'vec2 st=approachUV(treeRoot.xz);field.rgb=mix(field.rgb,approachPhoto(st).rgb,approachWeight(st));':''}
          field.rgb=photographedCrown(treeRoot.xz,field.rgb);
          float l=dot(field.rgb,vec3(.24,.61,.15));
          vec3 regional=clamp((field.rgb+.03)/(l+.03),vec3(.57),vec3(1.51));
          vec3 family=mix(vec3(1.03,1.04,.86),vec3(.89,1.,.98),needle);
          // Age and moisture vary by stand. Preserve photographed colour,
          // including autumn broadleaf stands, in the more distant view.
          float grove=standGrowth(treeRoot.xyz);
          float standAge=.5+.23*sin(dot(treeRoot.xz,vec2(.013,.021)))+
                              .17*sin(dot(treeRoot.xz,vec2(.047,-.018)))+.10*(habit.y-.5);
          vec3 needles=mix(vec3(.78,.95,1.08),vec3(1.16,1.13,.78),standAge);
          pigment=mix(family,regional,.47)*mix(vec3(1.),needles,needle);
          float leafAge=clamp(grove+.24*(habit.x-.5)+.16*(l-.32),0.,1.);
          ${world.region==='dixville'?`
          // Mix autumn reds and golds across stands, with pockets of late green.
          vec3 leafTint=mix(vec3(1.03,.49,.42),vec3(1.16,1.05,.84),leafAge);
          leafTint=mix(leafTint,vec3(.75,1.01,.83),smoothstep(.77,1.,leafAge));
          pigment*=mix(leafTint,vec3(1.),needle);`:''}
          pigment*=sqrt(mix(canopyPigment(leafAge),vec3(.91,1.02,1.12),.26*needle));
          // Denser groups absorb light in their lower branches. Estimate
          // the local moisture from two spatial scales, using root coordinates.
          float hollow=colony(treeRoot.xz/73.+grove*.52);
          float humid=smoothstep(.25,.77,hollow*.70+.30*(1.-grove));
          vec3 shadowTint=mix(vec3(1.02,.98,.91),vec3(.65,.80,.93),humid);
          pigment*=mix(vec3(1.),shadowTint,.83*stand.y);
          // A grove on a sheltered slope sees a cooler, smaller portion
          // of the sky. The broad slope does not replace the leaf normal.
          float aspect=standExposure.w;
          float soil=smoothstep(.24,.78,.41*grove+.34*standAge+.25*(1.-hollow));
          vec3 north=mix(vec3(.58,.77,.84),vec3(.83,.98,.76),soil);
          vec3 south=mix(vec3(.80,.92,.95),vec3(1.12,1.09,.85),soil);
          vec3 crop=mix(north,south,smoothstep(-.52,.59,aspect));
          pigment*=mix(vec3(1.),crop,smoothstep(25.,230.,range)*(.58+.42*stand.y));
          reflectance=clamp(.111+.47*l,.166,.345)*(.88+.21*fract(phase*9.81))*(1.-.13*needle);
          float terrainSun=${world.sunMask?'texture2D(standSun,clamp(.5+vec2(treeRoot.x,-treeRoot.z)/'+(world.forestLightSpan||8000).toFixed(1)+',.001,.999)).r':'clamp((field.a-.4)/.59,0.,1.)'};
          incident=vec3(terrainSun*fract(crownSize.w),phase,clamp((field.a-.4)/.59,0.,1.));
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`
        uniform sampler2D woodlandColour,woodlandNormals;
        uniform vec3 landscapeSun,landscapeBeam,landscapeSky,landscapeAir;
        varying vec3 specimenPoint,sunInCrown;varying vec4 stand;varying float specimenId;
        varying vec2 sampleUV,rotation;varying vec3 incident,pigment;varying float reflectance;
        varying float visibility,axisWeight,range,needle,shadowLine;
        float crownSunlight(vec3 p,vec3 direction,float mip){
          vec3 a=abs(direction);
          float axis=a.z>=a.x&&a.z>=a.y?0.:a.x>=a.y?1.:2.;
          float q=axis<.5?p.z:axis<1.5?p.x:p.y;
          float d=axis<.5?direction.z:axis<1.5?direction.x:direction.y;
          float layer=clamp(floor((q+1.)*3.),0.,5.);
          float light=1.;
          for(int k=1;k<=4;k++){
            float next=layer+sign(d)*float(k);if(next<0.||next>5.)break;
            vec3 hit=p+direction*(((next+.5)/3.-1.-q)/d);
            vec2 xy=axis<.5?hit.xy:axis<1.5?hit.zy:hit.xz;
            if(max(abs(xy.x),abs(xy.y))>=1.)break;
            vec2 cell=vec2(mod(specimenId,2.)*6.+next,floor(specimenId/2.)*3.+axis);
            vec2 st=(cell+(4.+184.*vec2(.5+.5*xy.x,.5-.5*xy.y))/192.)/12.;
            light*=1.-.60*textureLod(woodlandColour,st,min(${maxShadowMip.toFixed(1)},mip+.26*float(k))).a;
          }
          return light;
        }
        void main(){
          vec4 sampleTree=texture2D(woodlandColour,sampleUV);
          // A sun ray steps between atlas cells. Its implicit derivatives jump
          // at each section boundary. Use the visible leaf footprint instead,
          // broadening the penumbra as the ray travels through the tree.
          vec2 pixels=sampleUV*${atlasSize}.;
          vec2 dx=dFdx(pixels),dy=dFdy(pixels);
          float mip=.5*log2(max(1.,max(dot(dx,dx),dot(dy,dy))));
          vec4 observedNormal=texture2D(woodlandNormals,sampleUV);
          float edge=smoothstep(.08,.83,axisWeight);
          float alpha=sampleTree.a*edge*visibility;
          // Keep the leaf edge attached to its photographed section. Filtered alpha
          // retains smaller branches in the more distant mip levels.
          float leafCut=mix(.215,.097,smoothstep(180.,950.,range));
          // Thin the outside of the upper sprays in specimen space.
          // The edge follows the branches through a bank. A wide footprint
          // gradually returns to the coverage encoded by the mip chain.
          vec3 branchPattern=specimenPoint*vec3(3.3,4.6,3.3)+incident.y*13.;
          vec3 v=abs(2.*fract(.5*branchPattern+.19*specimenId)-1.)-.5;
          float detail=1.-smoothstep(2.1,4.8,mip);
          float crownEdge=smoothstep(.36,.91,length(specimenPoint.xz));
          float hollow=smoothstep(-.24,.44,v.x+.76*v.z+.40*v.y);
          float gaps=crownEdge*detail*hollow*smoothstep(-.23,.59,specimenPoint.y);
          // Sloping tiers of shoots around the stem. Filter each tier across
          // its projected footprint before clipping the open branch ends.
          float reach=length(specimenPoint.xz);
          float tierY=specimenPoint.y*(3.6+1.9*incident.y)+1.22*reach+
                      dot(specimenPoint.xz,v.xz)*.54+incident.y*9.;
          float band=abs(2.*fract(tierY)-1.);
          float farDetail=smoothstep(32.,104.,range);
          float sprays=(1.-smoothstep(.13,.62,fwidth(tierY)))*needle*farDetail;
          float gapsAtTips=smoothstep(.18,.79,reach+.21*specimenPoint.y);
          float under=smoothstep(.37,.94,band)*sprays*gapsAtTips;
          // Crossed, irregular leaf sprays sampled in the local tree volume.
          // Filter the finer twigs away before the outer branch masses.
          vec3 p=specimenPoint*mix(vec3(1.,1.28,1.),vec3(.83,1.74,.83),needle);
          p.y+=.38*needle*reach;
          vec3 branch=p*(12.+6.*incident.y)+incident.y*31.;
          vec3 twig=mat3(.36,.8,-.48,-.48,.6,.64,.8,0.,.6)*branch*2.21;
          float footprint=max(length(dFdx(branch)),length(dFdy(branch)));
          float resolved=(1.-smoothstep(.87,3.5,footprint))*mix(.14,1.,farDetail);
          float fine=1.-smoothstep(.36,1.8,footprint);
          // Derivatives are defined above for the whole fragment quad.
          // Reject empty texels before evaluating the finer structure.
          float threshold=leafCut+.41*gaps+.39*under;
          if(alpha<threshold)discard;
          vec3 phase=branch+2.1*v.yzx+sin(branch.zxy*.69);
          vec3 tuftPos=sin(phase+.64*sin(phase.yzx))+.79*fine*sin(twig+phase.zxy*.44);
          float gap=dot(cos(phase)+fine*.67*cos(twig),vec3(.33));
          float recess=smoothstep(.11,.75,gap)*resolved;
          if(alpha<threshold+.51*recess*gapsAtTips)discard;
          vec3 n=observedNormal.rgb/max(.002,observedNormal.a)*2.-1.;
          vec2 horizontal=mat2(rotation.x,-rotation.y,rotation.y,rotation.x)*n.xz;
          n=normalize(vec3(horizontal.x,n.y,horizontal.y)+vec3(0.,.0001,0.));
          vec3 raw=clamp(sampleTree.rgb/max(.002,sampleTree.a),0.,1.);
          float l=dot(raw,vec3(.25,.60,.15));
          vec3 chroma=clamp((raw+.028)/(l+.028),vec3(.60),vec3(1.37));
          // Match the reflectance of the stand recorded at this root. Preserve
          // material contrast inside each real specimen under the world's light.
          float relative=clamp(pow(max(.001,l)/stand.x,.77),.20,1.54);
          vec3 leaf=reflectance*relative*mix(vec3(1.),chroma,.41);
          ${world.region==='dixville'?`
            float live=smoothstep(-.01,.07,leaf.g-leaf.b)*(1.-needle);
            vec3 autumn=mix(vec3(1.50,1.04,.57),vec3(1.22,.71,.32),incident.y);
            leaf=mix(leaf,dot(leaf,vec3(.26,.60,.14))*autumn,.88*live);`:''}
          vec3 base=pow(max(leaf*pigment,vec3(.001)),vec3(2.2));
          float diffuse=max(.0,dot(n,landscapeSun));
          float transmission=crownSunlight(specimenPoint,normalize(sunInCrown),mip);
          float outer=clamp(.25+.52*length(specimenPoint.xz)+.26*specimenPoint.y,.13,1.);
          float height=.5+.5*specimenPoint.y;
          float exposed=smoothstep(stand.z-.25,stand.z+.16,height);
          float opening=mix(1.,exposed,stand.y);
          float sky=(.21+.25*(.5+.5*n.y)+.48*outer+.18*incident.z)*(.50+.50*opening);
          // Broad crown lobes orient the light even on the smallest mip level.
          vec3 lobe=normalize(vec3(specimenPoint.x,specimenPoint.y+.18,specimenPoint.z)+vec3(0.,.01,0.));
          float flank=smoothstep(-.55,.84,dot(lobe,sunInCrown));
          // Once a pixel includes many needles, their mean normal has
          // little direction. Shade the larger branch mass on that flank.
          float clustered=smoothstep(1.2,4.4,mip);
          diffuse=mix(diffuse,.13+.82*flank,.65*clustered);
          float back=(.23+.93*stand.w*stand.w)*max(0.,-dot(n,landscapeSun))*(1.-.56*needle);
          vec3 beam=landscapeBeam*incident.x*transmission*(.13+.87*opening);
          // A continuous crown normal gives a common light direction to
          // disconnected sprays. Keep scanned leaf normals for surface detail.
          float tier=clamp(.61*height+.57*outer,.0,1.);
          float pore=smoothstep(.14,.77,1.-sampleTree.a);
          float rimLight=stand.w*stand.w*opening*(.25+.75*pore);
          float cap=smoothstep(.41,.89,height);
          float shield=mix(.48,1.,tier)*mix(1.,.64+.36*opening,stand.y);
          vec3 fill=landscapeSky*sky*shield*vec3(.91,.99,1.06);
          vec3 warm=mix(vec3(1.),vec3(1.17,1.04,.82),1.-smoothstep(.02,.43,landscapeSun.y));
          vec3 sunlit=warm*beam*(.12+diffuse+.85*flank+.63*cap+back*vec3(1.25,1.,.54));
          vec3 scatter=landscapeBeam*incident.x*vec3(1.62,1.31,.61)*
              (.31*cap+.94*rimLight)*(.23+.77*flank)*(.49+.51*transmission);
          vec3 color=base*(fill+sunlit+scatter);
          // Broadly correlated colour within a stand, with lighter new
          // growth along the top of a spruce. Avoid changing bark at its base.
          color*=mix(vec3(.83,.95,.96),vec3(1.27,1.22,.93),needle*cap*opening);
          color*=1.+.16*needle;
          // Even on a shaded hillside a needle cluster sees scattered sky.
          // A branch near the top sees blue sky even if its trunk is
          // behind a ridge. Lower needles receive a warmer ground bounce.
          vec3 skylight=mix(vec3(.45,.62,.54),vec3(.88,1.08,1.12),height);
          float topLight=cap*(.23+.77*flank)*(.38+.62*opening);
          float availableLight=mix(.17,1.,smoothstep(.15,.54,landscapeSky.g));
          color+=base*availableLight*(skylight*(.14+.34*tier)+vec3(.74,.61,.32)*topLight);
          float indirect=needle*max(.0,.022-dot(color,vec3(.23,.62,.15)));
          color+=landscapeSky*vec3(.67,1.,.92)*indirect*(.31+.67*tier);
          // New growth follows the sunlit shoots. Dim the sheltered interior
          // of an evergreen and keep skylight cool on its opposite shoulder.
          float shoot=flank*opening*(.35+.65*cap)*(.36+.64*transmission);
          vec3 sideLight=mix(vec3(.62,.73,.83),vec3(1.54,1.34,.94),shoot);
          color*=mix(vec3(1.),sideLight,availableLight*(.62+.38*needle));
          // The lower layers of a closed stand receive mostly skylight.
          // Resolve clumps of needles on the shaded side without whitening
          // the treetops in direct light.
          float interior=stand.y*(1.-smoothstep(.25,.88,height+.18*opening));
          float overcast=1.-smoothstep(.025,.24,dot(color,vec3(.24,.61,.15)));
          color*=mix(vec3(1.),vec3(.34,.44,.57),interior);
          color+=landscapeSky*vec3(.020,.036,.041)*overcast*needle*
                 (.14+.86*cap)*(.21+.79*flank)*(.3+.7*opening);
          color/=1.+.82*max(0.,dot(color,vec3(.24,.61,.15))-.12);
          ${world.region==='labrador'?`
          // Top shoots of a rain-wet spruce reflect the overcast sky even
          // when the trunk is in shade. Use the branch mass at coarse mips.
          float tip=cap*(.37+.63*opening)*(.30+.70*flank);
          float drip=mix(max(0.,n.y),flank,clustered);
          float wet=tip*(.31+.69*drip*drip);
          vec3 bounce=vec3(.040,.057,.041)*(.27+.73*tier)*(.36+.64*opening);
          vec3 rim=vec3(.26,.23,.098)*wet*(.38+.62*incident.x);
          // Pool overcast light on exposed branch whorls and keep wet lower boughs dark.
          float whorl=clamp(.15+.85*tier,0.,1.)*(.20+.80*cap);
          color*=mix(vec3(.48,.60,.68),vec3(1.18,1.19,1.03),whorl);
          vec3 silver=vec3(.10,.18,.18)*whorl*(.22+.78*opening);
          color+=needle*landscapeSky*(bounce+rim+silver)*(.52+.48*relative);
          color*=mix(vec3(.78,.84,.85),vec3(1.19,1.13,.92),smoothstep(.19,.77,incident.y));`:''}
          ${world.region==='acadia'?`
          // Moon-facing tips catch cold skylight through the maritime canopy.
          float fringe=(.16+.84*cap)*(.25+.75*flank)*(.37+.63*opening);
          color+=landscapeSky*vec3(.056,.123,.145)*fringe*(.56+.44*relative);`:''}
          // A branch cluster, unlike a single leaf, has a distinct sunward
          // face. Use the atlas coordinates of this slice to locate the
          // same clusters from every view, and filter with their footprint.
          vec3 mass=normalize(lobe+1.14*v*detail+vec3(.0,.14,.0));
          float slope=dot(mass,sunInCrown);
          float light=smoothstep(-.32,.85,slope+.19*cap)*(.22+.78*opening);
          float shell=.65*cap+.35*outer;
          vec3 crownLight=mix(vec3(.35,.47,.69),vec3(1.24,1.08,.87),light);
          float pale=smoothstep(.054,.32,dot(color,vec3(.21,.69,.10)));
          color*=mix(vec3(1.),crownLight,availableLight*(.36+.56*pale));
          color*=mix(1.,.61+.39*shell,availableLight*stand.y);
          float glint=pow(light,3.)*transmission*incident.x*shell;
          color+=vec3(.056,.064,.026)*glint*availableLight;
          // Low-angle sunlight illuminates the leading tips first. Leaf
          // undersides transmit warmer light than evergreen sprays.
          float litShoot=smoothstep(.24,.97,light)*smoothstep(.31,.93,height);
          vec3 pine=mix(vec3(.43,.61,.69),vec3(.95,1.03,.81),litShoot);
          vec3 leafTone=mix(vec3(.65,.74,.84),vec3(1.07,1.04,.96),litShoot);
          color*=mix(vec3(1.),mix(leafTone,pine,needle),availableLight);
          // Steeper leaf angles absorb more light. Limit the yellow-green
          // highlight where overlapping sun and sky wash out the pigment.
          float energy=dot(color,vec3(.23,.62,.15));
          float daylight=availableLight*${world.region==='dixville'?'.25':'1.'};
          float highSun=smoothstep(.055,.44,energy);
          vec3 shade=mix(vec3(.78,.92,1.06),vec3(.99,.94,.83),light);
          vec3 natural=mix(color,vec3(energy)*shade,.32+.29*highSun);
          natural*=1./(1.+.89*max(.0,energy-.09));
          natural+=vec3(.009,.014,.017)*(.46+.54*cap)*(1.-highSun);
          color=mix(color,natural,daylight);
          // Each whorl catches open sky on its upper sprays, while the
          // underside is shaded by the branch above it. Keep the reflected
          // light tied to local sky colour even under a cloud or at dusk.
          float facing=mix(flank,light,.52);
          float shootSky=(.19+.81*height)*(.32+.68*opening);
          float tuft=mix(.52,1.-band,sprays);
          float sprayLight=shootSky*(.35+.65*facing)*(.26+.74*tuft);
          vec3 tipTint=mix(vec3(.42,.77,.68),vec3(1.17,1.14,.52),incident.y);
          vec3 reflected=landscapeSky*tipTint*(.015+.17*sprayLight)*(.30+.70*relative);
          color*=1.-.47*under;
          color+=needle*reflected*(.15+.85*overcast)*(.29+.71*height);
          vec3 tuftNormal=normalize(tuftPos+vec3(.0,.21,.0)+.001);
          float tipSun=max(0.,dot(tuftNormal,sunInCrown));
          float tuftSky=.5+.5*tuftNormal.y;
          float exposure=mix(.6,1.,opening)*(.48+.52*tier);
          float sunlitTip=tipSun*(.25+.75*facing)*transmission;
          float coverLight=.40*tuftSky+.92*sunlitTip;
          vec3 tips=mix(vec3(1.28,1.08,.57),tipTint,needle);
          color*=mix(1.,clamp(.57+1.19*coverLight-.28*recess,.36,1.53),resolved*.79);
          color+=tips*resolved*exposure*mix(.24,1.,daylight)*(.083*landscapeSky*tuftSky*tuftSky+
                 .23*landscapeBeam*incident.x*sunlitTip)*(.23+.77*overcast);
          // Let the upper sprays catch the sun before the lower layers,
          // especially in a closed stand seen from a high launch.
          float mid=smoothstep(40.,210.,range);
          float crest=smoothstep(.48,.96,height)*(.22+.78*opening);
          float gleam=smoothstep(-.26,.89,dot(lobe,sunInCrown))*incident.x;
          float lit=crest*(.46+.54*gleam);
          vec3 leaves=mix(vec3(.44,.56,.73),vec3(1.40,1.28,1.02),lit);
          color*=mix(vec3(1.),leaves,mid*(.46+.51*stand.y));
          color+=mid*gleam*crest*vec3(.069,.054,.021)*landscapeBeam*(.46+.54*relative);
          // Tall neighbours interrupt the warm beam but leave indirect
          // skylight. Irregular edges stay attached to photographed foliage.
          float directSun=smoothstep(.04,.26,landscapeSun.y);
          float boundary=height+.094*(tuftSky-.5)+.07*(sampleTree.g-.5);
          float daylightGap=smoothstep(shadowLine-.105,shadowLine+.096,boundary);
          vec3 filtered=mix(vec3(.22,.34,.51),vec3(1.07,1.07,.99),daylightGap);
          color*=mix(vec3(1.),filtered,directSun*smoothstep(26.,114.,range));
          // Ashuelot banks already integrate the whole path in Surry.
          ${world.region==='surry'?'':'color=mix(color,landscapeAir,.47*(1.-exp(-range*.000071)));'}
          gl_FragColor=vec4(color,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
  }
  return {geometry,material,standGLSL,rangeGLSL,growthGLSL};
})();
