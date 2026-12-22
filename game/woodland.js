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
      return mix(1.,smoothstep(60.,80.,d),paired)*(1.-smoothstep(reach*(.57+.07*phase),reach*(.86+.11*phase),d));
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
      // A crown grows farther into the light on one side. Stagger
      // the two levels without moving the stem or changing survey height.
      vec2 axis=habit.yz-.5;
      float reach=clamp(dot(branch,axis),-.5,.5);
      float shelf=smoothstep(.06,.27,t)*(1.-smoothstep(.74,.96,t));
      float growth=mix(.14,.38,conifer)*(.6+.8*habit.y);
      radius*=1.+shelf*(growth+reach*(.65-1.12*shoulder));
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
  // Match the radiance of the same tree before either representation
  // starts to shrink. Sample the orthophoto at the root, not the moving
  // branch. Retain local shade and the changing face of the crown.
  const groveGLSL=`
    vec3 groveRadiance(vec3 observed,vec3 sky,vec3 sun,float exposure,float age){
      float value=dot(observed,vec3(.24,.61,.15));
      vec3 hue=clamp((observed+.047)/(.047+value),vec3(.57),vec3(1.38));
      vec3 pigment=mix(vec3(.49,.76,.75),vec3(1.,1.06,.57),age);
      vec3 leaf=mix(hue*hue,pigment,.51);
      vec3 light=sky*vec3(.51,.63,.73)+sun*(.18+.96*exposure);
      float shade=mix(.021,.112,smoothstep(.07,.54,value));
      // Use the same stand age for the photographed sections and for the
      // distant crown that takes over. Avoid a moving green ring at the handoff.
      vec3 standHue=mix(vec3(.67,.88,.98),vec3(1.04,1.04,.89),smoothstep(.09,.89,age));
      return leaf*light*shade*standHue;
    }
    vec3 groveLight(vec3 leaf,vec3 field,float metres,float surface,float autumn){
      float rangeWeight=smoothstep(74.,650.,metres);
      float value=dot(leaf,vec3(.24,.61,.15));
      #ifdef AERIE_CLOUD_SHADE
      // The same break in the clouds lights both sides of the handoff.
      // Keep the blue skylight beneath the shadow of a bank.
      float gap=max(0.,-AERIE_CLOUD_SHADE);
      float shade=max(0.,AERIE_CLOUD_SHADE);
      field*=1.+gap*vec3(2.37,1.67,.79)-shade*vec3(1.13,.84,.42);
      #endif
      float reference=dot(field,vec3(.24,.61,.15));
      float detail=clamp((.007+value)/(.007+reference),.23,2.8);
      vec3 hue=clamp((leaf+.004)/(value+.004),vec3(.22),vec3(2.2));
      vec3 base=mix(field,hue*reference,.15+.64*autumn);
      vec3 branch=base*(.56+.43*detail)*(.59+.72*surface);
      // Light leaking through adjacent sprays softens deep gaps, but
      // an isolated sunlit tip cannot light the whole stand.
      float sunTip=smoothstep(.058,.24,value);
      vec3 filtered=leaf/(1.+3.7*max(0.,value-.045));
      float merge=.45+.34*rangeWeight+.08*sunTip;
      return mix(leaf,mix(filtered,branch,merge),smoothstep(49.,268.,metres));
    }
    // As branch fans become smaller than a pixel, more of the visible
    // light comes from the surrounding stand. The root survey supplies
    // the same irradiance to the scan and its distant replacement.
    vec3 filteredStandLight(vec3 leaf,vec3 field,float metres,float age,float autumn){
      const vec3 weights=vec3(.24,.61,.15);
      float light=max(0.,dot(leaf,weights));
      float reference=max(0.,dot(field,weights));
      float distanceMix=smoothstep(45.,485.,metres);
      float envelope=.014+1.43*reference;
      float sun=smoothstep(.46,1.85,light/envelope);
      // Blue skylight reaches the lower branches. The yellow-green
      // outer growth sees the sun and transmits light from above.
      vec3 sky=mix(vec3(.73,.91,.89),vec3(.92,1.01,.78),age);
      vec3 glow=mix(vec3(.94,1.02,.71),vec3(1.14,1.06,.69),age);
      vec3 hue=mix(sky,glow,sun);
      vec3 observed=clamp((field+.008)/(.008+reference),vec3(.41),vec3(1.68));
      vec3 pigment=mix(leaf,light*observed*hue,(.60+.18*distanceMix)*(1.-.93*autumn));
      // Roll off small bright tips against their own stand, keeping a
      // broad patch of sunlit forest brighter than a sheltered patch.
      float limit=envelope*(1.44-.61*distanceMix);
      float excess=max(0.,light-limit);
      float reflected=light-excess*excess/(excess+.64*limit);
      vec3 foliage=pigment*(reflected/max(.0001,dot(pigment,weights)));
      foliage+=field*sky*(.08+.11*distanceMix)*(1.-sun);
      // Stand age varies over adjacent hillsides, independently of
      // camera movement. Open young stands return more diffuse light.
      float clearing=smoothstep(.16,.85,age);
      foliage*=mix(.65,1.23,clearing);
      return mix(leaf,foliage,smoothstep(14.,74.,metres)*.91);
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
      if(axis===2){
        // Each horizontal slice meets at the stem. Its four sectors droop independently.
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
    return new T.ShaderMaterial({side:T.DoubleSide,userData:{crownLight:true,groveLight:true},
      uniforms:{...params,branchRadius:{value:0},woodlandColour:{value:textures[0]},woodlandNormals:{value:textures[1]},
        standSun:{value:world.sunMask||null}},
      vertexShader:surveyGLSL+rangeGLSL+standGLSL+growthGLSL+groveGLSL+`
        uniform vec3 landscapeSun;uniform sampler2D standSun;uniform float branchRadius;
        attribute vec4 treeRoot,crownSize;attribute vec4 standExposure,skyline;attribute vec3 solarLine;attribute vec2 section;
        varying vec3 specimenPoint,sunInCrown,groveField;varying vec4 stand;varying float specimenId,groveAge;
        varying vec2 stemAxis,sampleUV,rotation;varying vec3 incident,pigment;varying float reflectance;
        varying float visibility,axisWeight,range,needle,shadowLine,shelter;varying float aerieSectionDepth;
        void main(){
          float h=crownSize.x,r=crownSize.y*.53,phase=treeRoot.w;
          float variant=crownSize.z;needle=step(3.5,variant);
          aerieSectionDepth=section.x<1.5?abs((section.y+.5)/3.-1.):0.;
          // Mountain conifers stand as narrow spires.
          r*=mix(1.,.78,needle);
          sampleUV=(vec2(mod(variant,2.)*6.+section.y,floor(variant/2.)*3.+section.x)+
                    (4.+184.*uv)/192.)/12.;
          float yaw=6.2831853*fract(phase*17.319);
          rotation=vec2(cos(yaw),sin(yaw));
          mat2 spin=mat2(rotation.x,-rotation.y,rotation.y,rotation.x);
          specimenPoint=position;specimenId=variant;
          // Every section on an axis shares its angle and root fade.
          // Reject only when even fully opaque leaves cannot reach the
          // minimum cut of .097. Later branch fades only reduce coverage.
          visibility=woodlandWeight(treeRoot.xyz,${reach.toFixed(1)},step(.999,crownSize.w)*(1.-step(1.999,crownSize.w)));
          if(visibility<.096){gl_Position=vec4(2.,2.,2.,1.);return;}
          vec3 look=cameraPosition-(treeRoot.xyz+vec3(0.,h*.57,0.));
          range=length(look);look/=max(.001,range);
          vec2 local=vec2(dot(look.xz,spin[0]),dot(look.xz,spin[1]));
          vec3 weights=abs(vec3(local.y,local.x,look.y));
          axisWeight=weights[int(section.x)]/max(.01,max(weights.x,max(weights.y,weights.z)));
          // Seen aslant or close by, a level section reads as a comb of sideways
          // sprays or a flat card. Conifers keep it for steep views from afar.
          if(section.x>1.5)axisWeight*=1.-needle*(1.-smoothstep(.42,.82,look.y)*smoothstep(30.,80.,range));
          if(visibility*smoothstep(.08,.83,axisWeight)<.096){gl_Position=vec4(2.,2.,2.,1.);return;}
          vec2 localSun=vec2(dot(landscapeSun.xz,spin[0]),dot(landscapeSun.xz,spin[1]));
          sunInCrown=normalize(vec3(localSun.x/max(r,.1),landscapeSun.y/max(.5*h,.1),localSun.y/max(r,.1)));
          // Uneven branch spread and a small lean, anchored at the same root.
          vec2 lean=vec2(fract(phase*27.83),fract(phase*61.17))-.5;
          vec3 habit=crownHabit(treeRoot.xz);
          vec2 shape=grownBranch(position.xz,.5+.5*position.y,habit,needle);
          // Open-grown spruce retain their low, long fans. In closed
          // stands lower branches die back in the shade of neighbours.
          // The stem and measured leader height remain fixed.
          float room=1.-smoothstep(.17,.86,standExposure.y);
          float depthBand=smoothstep(-.90,-.38,position.y)*(1.-smoothstep(.17,.85,position.y));
          float ring=sin(5.21*position.y+phase*13.1+2.30*dot(position.xz,habit.zy-.5));
          float flare=.14+.28*habit.z+.23*room+.17*ring;
          // Keep the inner portion of the scan close to the branch
          // geometry, before the transition to fully sectioned trees.
          flare*=smoothstep(23.,85.,range);
          shape*=1.+depthBand*mix(.33*flare,flare,needle);
          // The four skyline quadrants are ordered sunward first,
          // then away from the sun, positive across before negative.
          // Shift growth into gaps and shorten the sheltered shoulder.
          vec2 sunAxis=landscapeSun.xz/max(.08,length(landscapeSun.xz));
          vec2 gap=sunAxis*dot(skyline,vec4(-1.,-1.,1.,1.))+
                   vec2(-sunAxis.y,sunAxis.x)*dot(skyline,vec4(-1.,1.,-1.,1.));
          gap/=max(.76,length(gap));
          float mass=1.-position.y*position.y;
          float age=smoothstep(.19,.82,habit.z+.18*lean.y);
          float grown=smoothstep(23.,85.,range);
          float openSide=clamp(dot(spin*position.xz,gap),-1.,1.);
          float size=.88+.28*age+.13*room;
          vec2 branchForm=vec2(1.+.49*lean.x,1.-.42*lean.x);
          float spreadSide=mass*openSide*mix(.32,.21,needle);
          shape*=mix(vec2(1.),branchForm*(size+spreadSide),grown);
          vec2 foot=spin*(shape+lean*.15*(position.y+1.))*r;
          foot+=grown*mass*r*mix(.54,.32,needle)*(gap+spin*lean.yx);
          float spread=dot(position.xz,habit.xy-.5);
          float fan=(1.-position.y*position.y)*smoothstep(-.82,.27,position.y);
          float gust=dot(position.xz,vec2(.54,-.84));
          float liftSide=sin(3.1*gust+4.3*position.y+phase*6.28);
          foot+=r*fan*mix(.18,.10,needle)*liftSide*(habit.xz-.5);

          float shoulder=1.-position.y*position.y;
          // Stagger the outer boughs on the two sides of a shoulder. The
          // centre, uppermost tip and foot retain their survey elevations.
          float twist=position.x*position.z*(habit.z-.5);
          float lift=.12*grown*openSide+.37*spread+.41*twist+.13*fan*liftSide;
          float asymmetry=lift*shoulder*mix(1.,.57,needle);
          // The taper follows each specimen, so leaning crowns retain the
          // same silhouette when the camera crosses their horizontal layers.
          if(section.x>1.5){
            float radius=.5*dot(position.xz,position.xz);
            float shoulderHeight=smoothstep(.0,.54,1.-abs(position.y));
            float fork=dot(habit.xy-.5,position.xz)*sin(2.4*section.y+phase);
            float fall=mix(.15,.34,habit.z)*mix(.75,1.,needle);
            // Fold each skirt down around the stem and vary the lengths
            // from one tier to the next. Bound the lowest boughs at grade.
            float drop=fall*(.56+.44*shoulderHeight+.32*fork);
            asymmetry+=.091*(1.-radius)-min(.95*(1.+position.y),drop)*radius;
          }
          asymmetry=clamp(asymmetry,-1.-position.y,1.-position.y);
          // The bottom of a scanned section has very few opaque texels.
          // Narrow its depth towards the root, but preserve enough width
          // across the plane to resolve bark all the way down to grade.
          bool stemPlane=section.x<1.5&&abs(section.y-2.5)<1.;
          float root=stemPlane?1.-smoothstep(-1.,-.58,position.y):0.;
          stemAxis=vec2(0.,0.);
          if(stemPlane){
            vec2 across=section.x<.5?spin[0]:spin[1];
            float signX=section.x<.5?position.x:position.z;
            float y=.5+.5*position.y;
            vec2 core=spin*(grownBranch(vec2(0.),y,habit,needle)+lean*.3*y)*r;
            float radius=clamp(.016*h,.043*r,.139*r);
            // Both sides of the scan use the same trunk axis and width
            // even when the upper crown leans into an opening.
            float shoulder=smoothstep(.0,.40,y);
            float width=mix(.32*r,r,shoulder);
            vec2 sectionAxis=spin*(section.x<.5?vec2(0.,position.z):vec2(position.x,0.));
            vec2 stem=core+signX*width*across+sectionAxis*r*shoulder;
            foot=mix(stem,foot,shoulder);
            asymmetry*=shoulder;
            stemAxis=vec2(dot(foot-core,across)/radius,1.);
          }
          vec3 p=treeRoot.xyz+vec3(foot.x,(.5+.5*(position.y+asymmetry))*h-.26*root,foot.y);
          ${boughs?`
          if(needle<.5&&(crownSize.w<.999||crownSize.w>=1.999)){
            float r=distance(cameraPosition,treeRoot.xyz+vec3(0.,.50*h,0.));
            visibility*=mix(1.,smoothstep(19.,46.,r),smoothstep(-.48,-.16,position.y));
          }`:''}
          if(branchRadius>0.&&crownSize.w>=1.999){
            // Leave the interior foliage under the curved branches until
            // the solid limbs are in view. Avoid a screen-space discard.
            float sectionFade=smoothstep(.32,.88,range/branchRadius);
            visibility*=mix(.14,1.,sectionFade);
          }
          // The leaf's horizontal offset toward the sun also changes
          // the height of its shadow intercept. Use actual deformed limbs.
          float across=dot(foot,vec2(-sunAxis.y,sunAxis.x))/max(.1,min(7.,crownSize.y*.24));
          float horizon=mix(solarLine.y,across<0.?solarLine.x:solarLine.z,min(1.,abs(across)));
          shadowLine=horizon+dot(foot,sunAxis)*landscapeSun.y/(max(.08,length(landscapeSun.xz))*h);
          // The outside shoulder sees open sky at a gap. The opposite
          // shoulder can be sheltered by a tree rooted across the tile.
          float along=dot(foot,sunAxis)/max(.1,r);
          vec2 quadrant=smoothstep(vec2(-.83),vec2(.83),vec2(across,along));
          vec2 sides=mix(skyline.yw,skyline.xz,quadrant.x);
          shelter=1.50*mix(dot(skyline,vec4(.25)),mix(sides.y,sides.x,quadrant.y),.72);
          stand=vec4(standExposure.xyz,max(0.,-dot(look,landscapeSun)));
          vec4 field=landscapeSurvey(landscapeUV(treeRoot.xz));
          ${params.landscapeStation.value.z>0?'vec2 st=approachUV(treeRoot.xz);field.rgb=mix(field.rgb,approachPhoto(st).rgb,approachWeight(st));':''}
          field.rgb=photographedCrown(treeRoot.xz,field.rgb);
          float l=dot(field.rgb,vec3(.24,.61,.15));
          vec3 regional=clamp((field.rgb+.03)/(l+.03),vec3(.57),vec3(1.51));
          vec3 family=mix(vec3(1.03,1.04,.86),vec3(.89,1.,.98),needle);
          // Age and moisture vary by stand. Preserve photographed colour,
          // including autumn broadleaf stands, in the more distant view.
          float grove=standGrowth(treeRoot.xyz);
          groveAge=grove;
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
          // Neighbouring crowns share soil and age. Carry that variation
          // through diffuse light so it survives inside a shaded stand.
          float colonyAge=smoothstep(.22,.74,.47*grove+.35*standAge+.18*hollow);
          vec3 young=mix(vec3(.90,1.02,.76),vec3(1.10,1.04,.88),colonyAge);
          vec3 old=mix(vec3(.67,.79,1.04),vec3(.97,1.,.88),colonyAge);
          pigment*=mix(young,old,needle);
          reflectance*=mix(.79,1.19,colonyAge);
          float terrainSun=${world.sunMask?'texture2D(standSun,clamp(.5+vec2(treeRoot.x,-treeRoot.z)/'+(world.forestLightSpan||8000).toFixed(1)+',.001,.999)).r':'clamp((field.a-.4)/.59,0.,1.)'};
          groveField=groveRadiance(field.rgb,landscapeSky,landscapeBeam,clamp((field.a-.40)/.59,0.,1.),grove);
          incident=vec3(terrainSun*fract(crownSize.w),phase,clamp((field.a-.4)/.59,0.,1.));
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader:groveGLSL+`
        uniform sampler2D woodlandColour,woodlandNormals;
        uniform vec3 landscapeSun,landscapeBeam,landscapeSky,landscapeAir;
        varying vec3 specimenPoint,sunInCrown,groveField;varying vec4 stand;varying float specimenId,groveAge;
        varying vec2 stemAxis,sampleUV,rotation;varying vec3 incident,pigment;varying float reflectance;
        varying float visibility,axisWeight,range,needle,shadowLine,shelter;varying float aerieSectionDepth;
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
          // Perspective-correct derivatives of each flat scan section.
          // Multiplying through by reciprocal depth restores a linear plane.
          float invZ=gl_FragCoord.w;
          vec3 sectionX=(dFdx(specimenPoint*invZ)-specimenPoint*dFdx(invZ))/invZ;
          vec3 sectionY=(dFdy(specimenPoint*invZ)-specimenPoint*dFdy(invZ))/invZ;
          float stretch=max(dot(sectionX,sectionX),dot(sectionY,sectionY));
          // The 184 texel scan spans [-1,1] at the full atlas resolution.
          // Clamp before adjacent cells blend into the crown silhouette.
          const float radiusTexels=92.*${atlasSize}./2304.;
          float mip=.5*log2(max(1.,stretch*radiusTexels*radiusTexels));
          float level=min(${maxShadowMip.toFixed(1)},mip);
          vec4 sampleTree=textureLod(woodlandColour,sampleUV,level);
          vec4 observedNormal=textureLod(woodlandNormals,sampleUV,level);
          float edge=smoothstep(.08,.83,axisWeight);
          float alpha=min(1.,sampleTree.a*(1.+.35*needle))*edge*visibility;
          // Near the top the outer sections hold only the rim of the crown,
          // which shows as strokes and crumbs above the tree.
          alpha*=1.-needle*max(smoothstep(.90,.99,specimenPoint.y),
            smoothstep(-.02,.20,aerieSectionDepth-(1.-specimenPoint.y)*.85));
          // Thin filtered texels break into floating bits against the sky.
          alpha*=mix(1.,smoothstep(.30,.75,sampleTree.a),needle*step(.01,aerieSectionDepth)*smoothstep(.45,.75,specimenPoint.y));
          // Keep the leaf edge attached to its photographed section. Filtered alpha
          // retains smaller branches in the more distant mip levels.
          float leafCut=mix(.215,.097,smoothstep(180.,950.,range));
          // A narrow stem often falls below the alpha threshold of a mip.
          // Restore its opaque core on the two upright cuts, using distance
          // in bark radii. Reuse the existing depth and tree visibility.
          if(stemAxis.y>.5&&specimenPoint.y<-.10){
            float y=.5+.5*specimenPoint.y;
            float taper=1.05-.99*y+.34*(1.-smoothstep(.0,.105,y));
            float wood=1.-smoothstep(taper*.65,taper+.09,abs(stemAxis.x));
            wood*=1.-smoothstep(.26,.45,y);
            // A conifer's own boughs hide its stem where they reach across it.
            if(wood*edge*visibility>.25&&(needle<.5||alpha<leafCut)){
              float skyGap=smoothstep(-.28,.60,y-shelter);
              float side=.5+.5*stemAxis.x;
              float sunGap=smoothstep(-.04,.24,y-shadowLine)*incident.x;
              vec3 bark=mix(vec3(.107,.072,.044),vec3(.062,.054,.044),needle)*(.77+.38*incident.y);
              vec3 light=landscapeSky*(.41+.49*skyGap)+landscapeBeam*sunGap*(.22+.38*side);
              vec3 trunk=bark*light;
              ${world.region==='surry'?'':'trunk=mix(trunk,landscapeAir,.47*(1.-exp(-range*.000071)));'}
              gl_FragColor=vec4(trunk,1.);
              #include <tonemapping_fragment>
              #include <colorspace_fragment>
              return;
            }
          }
          if(alpha<leafCut)discard;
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
          // At close range split the measured silhouette along the same
          // local growth tiers as the outer whorls. Keep broad leaves intact.
          float farDetail=mix(smoothstep(32.,104.,range),1.,needle);
          // Use the section plane to estimate the width of each tier.
          // Direct differences sample opposite sides of a fold on alternate pixels.
          vec2 radial=specimenPoint.xz/max(.025,reach);
          vec2 outward=1.22*radial+.54*v.xz;
          vec3 tierSlope=vec3(outward.x,3.6+1.9*incident.y,outward.y);
          float width=abs(dot(tierSlope,sectionX))+abs(dot(tierSlope,sectionY));
          float sprays=(1.-smoothstep(.13,.62,width))*needle*farDetail;
          float gapsAtTips=smoothstep(.18,.79,reach+.21*specimenPoint.y);
          float under=smoothstep(.37,.94,band)*sprays*gapsAtTips;
          // Crossed, irregular leaf sprays sampled in the local tree volume.
          // Filter the finer twigs away before the outer branch masses.
          vec3 growth=mix(vec3(1.,1.28,1.),vec3(.83,1.74,.83),needle);
          vec3 p=specimenPoint*growth;
          p.y+=.38*needle*reach;
          vec3 branch=p*(12.+6.*incident.y)+incident.y*31.;
          vec3 twig=mat3(.36,.8,-.48,-.48,.6,.64,.8,0.,.6)*branch*2.21;
          vec3 sprayX=sectionX*growth,sprayY=sectionY*growth;
          sprayX.y+=.38*needle*dot(radial,sectionX.xz);
          sprayY.y+=.38*needle*dot(radial,sectionY.xz);
          float footprint=max(length(sprayX),length(sprayY))*(12.+6.*incident.y);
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
          // Groups of shoots turn up at different heights on each leader.
          // The axes are in the same local coordinates as the scan sections,
          // so the clefts stay attached when seen from above or from the side.
          vec3 seed=fract(incident.y*vec3(13.7,27.1,51.3));
          float widthLeaf=max(length(sectionX),length(sectionY));
          float bough=(1.-smoothstep(.18,.62,widthLeaf))*(1.-needle)*smoothstep(12.,74.,range);
          vec3 side=vec3(0.);
          float loose=0.;
          if(bough>0.){
            vec3 offset=specimenPoint+(.049*resolved)*tuftPos;
            vec3 delta=offset-vec3(.08+.41*seed.x,.26+.33*seed.y,seed.z*.47-.23);
            vec3 fork=offset-vec3(-.58+.31*seed.y,-.01+.55*seed.z,.11+.39*seed.x);
            vec3 limb=offset-vec3(.25-.59*seed.z,.12+.47*seed.x,-.64+.31*seed.y);
            float df=dot(delta,delta),ff=dot(fork,fork),lf=dot(limb,limb);
            side=mix(delta,fork,smoothstep(-.085,.085,df-ff));
            side=mix(side,limb,smoothstep(-.085,.085,min(df,ff)-lf));
            loose=1.-smoothstep(.28,.79,sqrt(min(min(df,ff),lf)));
            float split=(1.-loose)*bough*smoothstep(.10,.57,reach);
            if(alpha<threshold+.32*split)discard;
          }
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
          // Keep light and pigment separate. Scanned needles contribute
          // a leaf normal up close. At distance the normal of the whole
          // spray takes over as smaller variations fall into one pixel.
          float cap=smoothstep(.39,.96,height);
          float clustered=smoothstep(1.6,4.5,mip);
          vec3 bulk=normalize(vec3(specimenPoint.x,.84*specimenPoint.y+.27,specimenPoint.z)+.001);
          vec3 tuftNormal=normalize(tuftPos+vec3(.0,.21,.0)+.001);
          vec3 sprayNormal=normalize(bulk+.45*v*detail+.58*tuftNormal*resolved);
          float flank=dot(sprayNormal,sunInCrown);
          float tilt=mix(n.y,.6*sprayNormal.y+.32,clustered);
          float angle=mix(diffuse,max(.0,flank),.44+.49*clustered);
          // Neighbour shadows affect the solar beam. Stems retain a
          // diffuse bounce from the ground and sky between light gaps.
          float boundary=height+.089*resolved*tuftNormal.y+.07*(sampleTree.g-.5);
          float daylightGap=smoothstep(shadowLine-.115,shadowLine+.13,boundary);
          float slit=mix(1.,daylightGap,smoothstep(22.,100.,range));
          float viewSky=clamp(.14+.56*height+.28*outer+.19*tilt,.06,1.);
          float exposure=mix(1.,.31+.69*opening,stand.y);
          float space=viewSky*exposure;
          float sunward=smoothstep(-.49,.78,flank);
          float backlight=stand.w*stand.w*(1.-.56*needle);
          float edgeGlow=(1.-sampleTree.a)*(.14+.86*backlight);
          float tipSun=(.24+angle+.39*sunward+.36*cap+.45*edgeGlow)*(.35+.65*transmission);
          float openSun=incident.x*slit*(.17+.83*opening);
          // Openings in a cloud illuminate the outer sprays. An enclosed
          // branch still gets its colour from scattered sky and ground.
          float shade=0.,sunbreak=0.;
          #ifdef AERIE_CLOUD_SHADE
          shade=smoothstep(0.,.64,AERIE_CLOUD_SHADE);
          sunbreak=smoothstep(.0,.45,-AERIE_CLOUD_SHADE);
          #endif
          vec3 beam=landscapeBeam*(1.-.89*shade)*(1.+vec3(1.93,1.32,.68)*sunbreak);
          vec3 direct=beam*openSun*tipSun;
          vec3 overcast=landscapeSky*(.23+1.06*space)*vec3(.85,.99,.91);
          float groove=mix(1.,.78+.35*(1.-band),sprays);
          float leafDetail=mix(.60,1.33,clamp(.5+.44*tuftNormal.y+.27*flank,0.,1.));
          float textureLight=groove*mix(1.,leafDetail,resolved)*(1.-.47*under-.18*recess);
          // Light catches the outer tips and is absorbed in the interior
          // of a whorl. Preserve that silhouette even under a cloud.
          vec3 sap=mix(vec3(.49,.76,.59),vec3(1.13,1.12,.64),incident.y);
          float skyFace=space*(.32+.68*sunward)*(.61+.39*cap);
          float albedo=clamp(.37+.56*relative,.21,1.22);
          vec3 floorLight=(vec3(.011,.016,.009)+.070*skyFace*sap)*landscapeSky;
          vec3 sheen=landscapeSky*vec3(.030,.058,.066)*viewSky*viewSky*opening;
          vec3 scatter=beam*vec3(.121,.104,.042)*openSun*sunward*
            (cap*.78+.43*edgeGlow)*(.37+.63*transmission);
          float gapSky=smoothstep(shelter-.24,shelter+.49,height);
          float outside=.13+.87*gapSky;
          float litFace=cap*(.19+.81*sunward);
          float glow=litFace*openSun*(.43+.57*transmission);
          vec3 daylight=beam*glow*vec3(.115,.102,.044);
          float bodyLight=(.28+.72*viewSky)*(.37+.63*sunward);
          vec3 shadow=vec3(.47,.64,.73);
          vec3 tips=mix(shadow,vec3(1.23,1.13,.81),bodyLight);
          // Let light into gaps along the upper contour while adjacent
          // branches share a cool shadow lower in the stand.
          vec3 color=base*(overcast*outside*tips+direct*outside);
          color+=albedo*((floorLight+.51*sheen)*(.26+.74*outside)*tips+
                         (scatter+daylight)*outside);
          float sunGap=opening*slit;
          float retained=smoothstep(.09,.80,albedo);
          color*=mix(.51,1.13,retained)*(.63+.37*sunGap);
          color*=mix(vec3(.82,.94,.88),vec3(1.07,.96,.89),cap);
          color+=landscapeSky*vec3(.007,.010,.009)*(.18+.82*height)*viewSky;
          color*=textureLight;
          // Wax on exposed tips catches overhead sky even on the shaded
          // side. Let whorls carry colour well below the bright leader.
          float waxLight=mix(smoothstep(14.,88.,range),1.,needle);
          float cohort=smoothstep(.14,.91,reflectance*2.8);
          float pineneedle=needle*waxLight;
          float sideLight=.35+.65*clamp(n.y*.7+sunward*.66,0.,1.);
          vec3 wax=mix(vec3(.025,.040,.035),vec3(.117,.129,.038),.68*cohort+.32*incident.y);
          float shoot=smoothstep(.24,.91,albedo*.64+.52*height);
          shoot*=mix(.37,1.16,transmission)*(.55+.61*albedo);
          // A pixel spanning several shoots receives light from the whole
          // whorl. Integrate the scattered light over the crown there, while
          // keeping the resolved needles and the tree's silhouette intact.
          float broad=smoothstep(.42,2.44,footprint);
          float shell=clamp(.26+.48*height+.32*sunward,.09,1.);
          float diffuseTip=shell*(.17+.83*outside)*(.43+.57*sunGap);
          // Preserve the stand's warm and cool patches as individual sprays
          // recede, so the outer boughs still follow breaks in the cloud.
          vec3 bounce=mix(vec3(.54,.74,.81),vec3(1.47,1.31,.82),cohort);
          bounce*=.67+.32*opening+.36*sunbreak-.18*shade;
          float glint=sideLight*shoot*(.22+.78*viewSky)*
                      (.29+.71*outside)*textureLight*(.24+.52*transmission+.47*sunGap);
          color+=wax*landscapeSky*pineneedle*mix(vec3(glint),bounce*diffuseTip*1.47,broad);
          // Leaf clusters share the direction of the branch normal. Keep
          // the space between the forks cool as direct light passes through.
          float deciduous=(1.-needle)*waxLight;
          float clusterLight=clamp(.44*sunward+.47*tilt+.36*transmission,0.,1.);
          float forkShadow=1.-smoothstep(.12,.92,clusterLight);
          vec3 tissue=mix(vec3(.70,.91,.95),vec3(1.14,1.05,.78),cohort);
          color*=mix(vec3(1.),tissue*(1.13-.52*forkShadow),deciduous*.83);
          color+=beam*vec3(.094,.086,.030)*deciduous*shoot*openSun*
                 clusterLight*outside*textureLight*transmission;
          // The cool underside of a cloud lights the tree line through
          // gaps in the stand, but not through the neighbouring crowns.
          vec3 skyFill=landscapeSky*vec3(.023,.032,.026)*viewSky*outside;
          skyFill*=mix(vec3(.52,.65,.74),vec3(1.28,1.22,1.03),smoothstep(.12,.37,reflectance));
          float depthLight=mix(.54,1.26,smoothstep(.105,.38,reflectance));
          color*=mix(1.,depthLight,.62*(1.-.45*openSun));
          color+=skyFill*(.44+.56*albedo)*(.42+.58*shade);
          ${world.region==='dixville'?`
          // Warm the diffuse light reflected by the turning maples. Leave
          // late green crowns and the evergreen understory cool.
          float maple=(1.-needle)*(1.-smoothstep(.76,1.,pigment.g/max(.01,pigment.r)*.73));
          vec3 copper=mix(vec3(1.42,.46,.33),vec3(1.63,.80,.39),cap*sunward);
          color*=mix(vec3(.87,.83,.87),copper,maple);
          // Light passes through thin autumn sprays along the crown rim.
          // Use the same world-fixed twigs as the cutout for the leaf groups.
          float closeStand=1.-smoothstep(58.,265.,range);
          float openLeaf=closeStand*(1.-needle);
          float facing=clamp(.43+.44*tuftNormal.y+.21*flank+.16*bulk.y,0.,1.);
          float cluster=smoothstep(-.54,.59,tuftPos.y-.43*tuftPos.x+.31*gap);
          float shafts=outside*viewSky*(.16+.84*transmission)*(.38+.62*sunward);
          vec3 fallTint=mix(vec3(.82,.215,.038),vec3(.93,.573,.074),incident.y);
          color*=mix(1.,.52+.95*facing+.38*cluster,openLeaf*fine);
          color+=fallTint*openLeaf*shafts*(.19+.65*facing+.31*cluster*fine)*
                 (.18+.82*albedo)*(.43+.57*cap)*(.26+.74*opening);`:''}
          ${world.region==='acadia'?`
          float fringe=cap*(.23+.77*sunward)*outside;
          color+=landscapeSky*vec3(.041,.092,.109)*fringe*(.55+.45*relative);`:''}
          // A thin leaf projects less than its full area at the silhouette.
          // In very small gaps use diffuse stand light behind the outer tips.
          float border=1.-smoothstep(0.,.36,alpha-threshold-.51*recess*gapsAtTips);
          vec3 deep=landscapeSky*(.030+.134*height*height)*pigment*
                    vec3(.83,1.09,.85)*(.72+.56*sunward)*bounce;
          color=mix(color,deep,border*broad*.58*needle);
          color/=1.+.75*max(0.,dot(color,vec3(.24,.61,.15))-.20);
          // Beyond a few hundred metres, the sunlit sprays and the shaded
          // crown interior project into one pixel. Let the stand exposure
          // absorb the brightest leaf tips before the last sections recede.
          float distanceMix=smoothstep(235.,1280.,range);
          vec3 canopyLight=landscapeSky*(.32+.61*viewSky)+beam*(.21+.89*sunward)*openSun;
          vec3 crownMean=pigment*(.14+.23*reflectance)*canopyLight;
          color=mix(color,crownMean,.46*distanceMix);
          float spire=needle*(1.-smoothstep(.085,.41,widthLeaf));
          if(bough>0.){
            // Catch light on the raised side of a fork, leaving a cool
            // opening between it and the next leader. Preserve the autumn hue.
            vec3 padN=normalize(side+vec3(.0,.134,.0)+.084*resolved*tuftNormal+.001);
            float solar=clamp(dot(padN,sunInCrown),0.,1.);
            float topLight=smoothstep(-.43,.85,padN.y);
            vec3 skylight=vec3(.62,.73,.82)*(.66+.75*topLight);
            vec3 rimLight=vec3(1.39,1.12,.59)*solar*(.24+.76*transmission)*openSun;
            vec3 crownTone=(skylight+rimLight)*(.62+.70*loose);
            color*=mix(vec3(1.),crownTone,.82*bough);
            color+=beam*vec3(.087,.091,.032)*solar*loose*bough*openSun*tipSun;
          }else if(spire>0.){
            // Sloping sprays grow on alternating sides of the central stem.
            // Turn the rows away from one another, retaining the blue-green
            // interior between the sprays and a sunlit rim on the high side.
            vec3 growthAxis=normalize(vec3(seed.x-.5,.23,seed.y-.5));
            float forkHeight=dot(specimenPoint,growthAxis);
            float bud=specimenPoint.y*(8.+seed.z*5.)+2.6*reach+4.9*forkHeight;
            float forkLight=.5+.5*sin(bud+2.13*v.y+seed.y*5.6);
            float tip=clamp(.49*forkLight+.31*sunward+.24*outside+.15*v.x,.0,1.);
            float recessLight=smoothstep(.16,.85,tip);
            vec3 spraysLit=mix(vec3(.34,.44,.58),vec3(1.37,1.28,1.07),recessLight);
            color*=mix(vec3(1.),spraysLit,spire);
            color+=beam*vec3(.054,.062,.023)*spire*openSun*forkLight*sunward*outside;
          }
          // Light close whorls by their own sloping shoots, so a broad
          // sheet does not reflect a single bright patch of sky at the eye.
          float closeFir=needle*(1.-smoothstep(32.,109.,range));
          if(closeFir>0.){
            float upper=smoothstep(-.72,.85,tuftNormal.y+.35*v.x);
            float facet=smoothstep(-.36,.85,dot(tuftNormal,sunInCrown));
            float facing=.45*upper+.55*facet;
            float scale=dot(color,vec3(.25,.61,.14));
            vec3 cool=color/(1.+2.6*scale)*vec3(.65,.91,.86);
            cool*=.37+1.39*facing;
            cool+=landscapeSky*vec3(.021,.037,.031)*(.23+.77*upper)*viewSky;
            color=mix(color,cool,closeFir*(.43+.57*resolved));
          }
          // As fine shoots merge at flight height, integrate over the
          // sunward shoulder and shaded interior of the whole crown. A
          // pale top sees the sky, but its leeward edge sits in shade.
          float aerial=smoothstep(23.,98.,range);
          // Integrate neighbouring pads over the scan footprint. The
          // local normal carries the light across intersecting sections.
          vec3 pad=mix(bulk,normalize(bulk+.48*tuftNormal+.16*v+.001),resolved);
          float upperLobe=clamp(.55*height+.45*pad.y,.0,1.);
          float slopeSun=clamp(dot(pad,sunInCrown),-1.,1.);
          float sunCap=smoothstep(-.24,.63,slopeSun+.17*v.y)*outside*slit;
          float lineLight=clamp(sunCap*openSun+upperLobe*(.29+.32*viewSky),0.,1.);
          float treeLuma=dot(color,vec3(.24,.61,.15));
          // Broad, pale sprays have a larger sky aperture than
          // needles, but saturate sooner in the direct beam.
          float aperture=.33+.67*transmission;
          vec3 soft=color/(1.+treeLuma*mix(2.15,1.38,needle));
          float shootAge=clamp((reflectance-.145)*4.32,0.,1.);
          vec3 standTint=mix(vec3(.57,.78,1.09),vec3(1.25,1.14,.87),shootAge);
          soft*=mix(vec3(1.),standTint,${world.region==='dixville'?'.24':'.73'});
          vec3 litLeaf=mix(vec3(.38,.55,.72),vec3(1.14,1.12,.99),lineLight);
          vec3 branchLight=soft*litLeaf*(.64+.69*lineLight)*(.67+.56*aperture);
          vec3 coolAir=landscapeSky*vec3(.008,.015,.022)*(.45+.55*outside);
          branchLight+=coolAir*(1.-lineLight);
          branchLight+=beam*vec3(.028,.033,.014)*sunCap*transmission*albedo*openSun;
          // The edge of a shaded clump returns cool scattered sky.
          branchLight+=landscapeSky*vec3(.010,.017,.025)*needle*aperture*viewSky*outside;
          // A broad crown scatters light into its neighbours. Keep bright
          // shoulders and cool gaps distinct when several sprays share a
          // pixel. Preserve the warm colour of senescent leaves in the notch.
          float leafBeamFraction=clamp(sunCap*openSun*(.29+.71*transmission),0.,1.);
          float sumLeaf=dot(branchLight,vec3(.24,.61,.15));
          vec3 canopyShade=mix(vec3(.46,.63,.79),vec3(1.18,1.03,.84),leafBeamFraction);
          vec3 scattered=branchLight*canopyShade/(1.+1.38*sumLeaf);
          scattered+=landscapeSky*vec3(.005,.013,.016)*upperLobe*(1.-leafBeamFraction);
          branchLight=mix(branchLight,scattered,${world.region==='dixville'?'.43':'.83'});
          // The three primary forks face different patches of sky. Carry
          // their orientation into the distant canopy instead of shading
          // the entire crown like one sphere. Reuse the filtered fork mask.
          if(bough>0.){
            vec3 forkN=normalize(side+.11*resolved*tuftNormal+vec3(.001,.09,.001));
            float openFork=smoothstep(-.38,.86,dot(forkN,sunInCrown));
            float shoulder=smoothstep(-.35,.94,forkN.y);
            float daylight=clamp(openFork*openSun*(.40+.60*aperture),0.,1.);
            vec3 tier=mix(vec3(.36,.52,.65),vec3(1.43,1.26,.94),daylight);
            tier*=.52+.48*shoulder+.36*loose;
            branchLight*=mix(vec3(1.),tier,.73*bough);
            branchLight+=beam*albedo*.069*daylight*loose*shoulder*bough;
          }
          color=mix(color,branchLight,aerial*.90);
          color=groveLight(color,groveField,range,.64*height+.36*lineLight,${world.region==='dixville'?'1.':'0.'});
          // A stand shares one photographic exposure but its leaders
          // intercept the sky and sun separately. Recover these differences
          // after the distant colour match. Use each section's footprint
          // to resolve branch fans without cutting holes at a pixel boundary.
          {
            float forestView=smoothstep(39.,154.,range)*(1.-smoothstep(670.,1510.,range));
            vec3 spreadAxis=vec3(seed.x-.5,.37+.35*seed.y,seed.z-.5);
            vec3 forkAxis=normalize(cross(spreadAxis,vec3(.82,.03,.54)));
            float along=dot(specimenPoint,forkAxis);
            float rise=specimenPoint.y+.31*reach*needle;
            float lamina=rise*mix(8.,18.,needle)+along*4.4+incident.y*27.;
            float shoulder=cos(lamina+1.25*sin(along*5.+seed.x*6.));
            float bent=sin(7.2*dot(specimenPoint,spreadAxis)+1.74*shoulder+seed.z*9.);
            float fineBranch=1.-smoothstep(.07,.30,widthLeaf);
            vec3 axis=normalize(bulk+forkAxis*(.62*shoulder*fineBranch)+.37*side+.001);
            float sunwardFace=dot(axis,sunInCrown);
            float pocket=smoothstep(-.64,.73,shoulder+.57*bent);
            float skyAccess=smoothstep(-.31,.47,height-shelter);
            float sunAccess=smoothstep(-.17,.29,height-shadowLine+.09*shoulder*fineBranch);
            float caught=smoothstep(-.44,.79,sunwardFace+.14*height)*sunAccess;
            float sprayShade=mix(.58+.33*height,.26+1.08*pocket,fineBranch);
            float volume=.27+.44*skyAccess+.66*caught;
            float mature=smoothstep(.13,.40,reflectance);
            vec3 leafAge=mix(vec3(.44,.68,.84),vec3(1.06,1.05,.73),mature);
            vec3 firAge=mix(vec3(.54,.81,.88),vec3(1.17,1.16,.82),mature);
            vec3 foliage=mix(leafAge,firAge,needle);
            vec3 integrated=color*foliage*(volume*sprayShade+.12);
            vec3 bounce=landscapeSky*vec3(.011,.023,.026)*(.37+.63*skyAccess);
            vec3 glint=vec3(.046,.061,.027)*beam*caught*transmission*
                       (.24+.76*openSun)*(.60+.40*pocket*fineBranch);
            integrated+=bounce+glint;
            // Retain the colour of the grove as neighbouring branch fans
            // merge. A spruce returns a cooler light than the opening beside it.
            float group=smoothstep(.15,.84,groveAge);
            vec3 species=mix(vec3(.79,.90,.95),vec3(1.11,1.07,.81),group);
            vec3 pine=mix(vec3(.65,.72,.87),vec3(.92,1.08,.87),group);
            vec3 matter=mix(species,pine,needle);
            float luminance=dot(integrated,vec3(.24,.61,.15));
            // Compress the brightest lobes before applying cloud sunlight.
            vec3 tempered=integrated/(1.+1.78*max(.0,luminance-.092));
            vec3 lit=mix(tempered,color,.41)*matter;
            ${world.region==='surry'?`
            // Leaf-on maples across the Ashuelot Valley.
            lit*=mix(vec3(.73,.83,.76),vec3(.95,.97,.89),group);
            lit+=landscapeSky*vec3(.006,.012,.007)*skyAccess;`:''}
            ${world.region==='labrador'?`
            // Keep the sunlit lichen and the sides of spruce in open sky
            // distinct, including beneath the passing rain bank.
            lit+=landscapeSky*vec3(.016,.022,.022)*(.17+.83*skyAccess)*
                 (.41+.59*pocket*fineBranch)*(.53+.47*height);
            lit*=mix(vec3(.83,.97,1.04),vec3(1.28,1.22,1.04),group);`:''}
            // Carry the outline of a sunlit side through the scan handoff.
            // Use radial position inside the tree instead of screen gradients.
            vec3 radial=normalize(vec3(specimenPoint.x,.15+.24*height,specimenPoint.z));
            float sunnySide=smoothstep(-.48,.86,dot(radial,sunInCrown));
            float gapLight=sunnySide*sunAccess*openSun*(.44+.56*pocket);
            vec3 shadeSide=mix(vec3(.39,.48,.60),vec3(.71,.91,.98),skyAccess);
            vec3 sideLight=shadeSide+beam*gapLight*vec3(1.81,1.63,1.16);
            vec3 returnLight=landscapeSky*vec3(.014,.028,.029)*skyAccess;
            vec3 halo=beam*vec3(.095,.12,.049)*gapLight*(.24+.76*transmission);
            vec3 rounded=lit*sideLight+returnLight*(.35+.65*pocket)+halo;
            lit=mix(lit,rounded,.86);
            color=mix(color,lit,forestView);
            ${world.region==='dixville'?`
            // Keep variation within a crown as well as between specimens.
            // The taller, thinner sprays turn first, while the shaded part
            // beneath still returns cool skylight. Never change leaf alpha.
            float broadLeaf=(1.-needle)*(1.-smoothstep(390.,880.,range));
            float ripeness=clamp(.59*seed.y+.24*incident.y+.27*height+.18*(pocket-.67),0.,1.);
            float gold=smoothstep(.19,.48,ripeness);
            float red=smoothstep(.58,.83,ripeness);
            vec3 dye=mix(vec3(.72,1.03,.26),vec3(1.38,.73,.154),gold);
            dye=mix(dye,vec3(1.67,.35,.127),red);
            float leafDepth=clamp(.39+.55*skyAccess+.37*sunnySide+.22*pocket,.24,1.34);
            float luma=dot(color,vec3(.25,.59,.16));
            float litArea=clamp(luma,.012,.46)*leafDepth;
            vec3 autumnLeaf=dye*litArea;
            float windowLight=(.25+.75*openSun)*transmission*(.31+.69*gapLight);
            autumnLeaf+=dye*beam*.14*windowLight*(.44+.56*height);
            autumnLeaf+=landscapeSky*vec3(.014,.020,.030)*skyAccess;
            color=mix(color,autumnLeaf,.68*broadLeaf);`:''}
            // Preserve the dark interior of a stand even in direct sun.
            // A sunlit spray transmits light through its fine margins, while
            // the deep foliage below intercepts the beam. Use the measured
            // skyline and the same local shading axes as the close branches.
            float deep=smoothstep(.07,.72,reach);
            float planeLight=mix(.5,pocket,fineBranch);
            float surfaceAge=smoothstep(.14,.87,.64*group+.36*seed.y);
            float projection=dot(specimenPoint.xz,sunInCrown.xz);
            float stepLight=smoothstep(-.38,.34,projection+.23*height+.17*(pocket-.5));
            float ridge=smoothstep(.13,.91,.63*height+.31*deep+.22*planeLight);
            float catchSun=skyAccess*sunAccess*openSun*stepLight;
            float crownTop=smoothstep(.06,.84,.56*height+.28*skyAccess+.24*deep);
            vec3 fir=mix(vec3(.28,.56,.48),vec3(.85,1.03,.47),surfaceAge);
            vec3 hardwood=mix(vec3(.49,.78,.34),vec3(1.13,1.09,.42),surfaceAge);
            ${world.region==='dixville'?`
            vec3 maple=mix(vec3(.86,.19,.046),vec3(1.27,.81,.16),smoothstep(.23,.81,seed.z+.23*ridge));
            hardwood=mix(maple,vec3(.62,.75,.27),smoothstep(.81,.97,seed.y));`:''}
            vec3 foliageHue=mix(hardwood,fir,needle);
            float value=dot(color,vec3(.24,.61,.15));
            float detail=clamp((.016+value)/(.042+dot(groveField,vec3(.24,.61,.15))),.35,1.95);
            // Distance to the top of the crown at this branch, in units
            // of half its height. A fir narrows more quickly than a maple.
            // The skyline above neighbouring trees closes the remaining sky.
            float lateral=clamp(length(specimenPoint.xz),0.,1.);
            float roof=mix(sqrt(max(0.,1.-lateral*lateral)),1.-1.29*lateral,needle);
            float overhead=max(0.,roof-specimenPoint.y);
            float skyFraction=exp2(-1.56*overhead)*(.35+.65*skyAccess);
            float vault=mix(.18,1.,skyFraction)*(.40+.60*crownTop);
            float shootFactor=mix(1.,.42+1.09*planeLight,fineBranch);
            // The scan already measures transmission towards the sun. Keep
            // that path independent from light entering the top of a tree.
            float directPath=catchSun*(.13+.87*transmission);
            float reflectivity=clamp(.33+.84*reflectance,.33,.86);
            vec3 ageHue=mix(vec3(.87,.99,.88),vec3(1.,1.,.91),surfaceAge);
            // Evergreen shoots remain green in angled sunlight. Both
            // species lose saturation where the sky dominates the beam.
            vec3 tissue=foliageHue*ageHue;
            float lumaLeaf=dot(tissue,vec3(.24,.61,.15));
            tissue=mix(tissue,vec3(lumaLeaf),.26*(1.-directPath));
            vec3 sky=landscapeSky*vec3(.051,.058,.068)*vault;
            vec3 solar=beam*directPath*(.035+.117*ridge)*mix(vec3(1.),vec3(.81,.96,1.08),needle);
            vec3 leaf=tissue*(sky+solar)*shootFactor*(.58+.56*detail)*(.75+.55*reflectivity);
            // Light reflected from the forest floor reaches the underside
            // of the foliage, including the interior below the leader.
            leaf+=groveField*vec3(.14,.18,.16)*(.87-.59*skyFraction);
            leaf+=landscapeSky*vec3(.0047,.0065,.0079)*(.30+.70*skyAccess);
            // A tuft has a warm sunlit end and a skirt lit mainly by
            // the sky. Reuse the measured light path of its specimen and
            // the sloping branches on this side of the crown.
            float topNeedle=smoothstep(.13,.95,height+.26*(pocket-.50)*fineBranch);
            float sunWindow=smoothstep(-.29,.36,projection+.21*(planeLight-.5)+.25*height);
            float litSide=sunWindow*openSun*sunAccess;
            float leafAngle=smoothstep(-.45,.95,dot(pad,sunInCrown));
            float throughLeaf=transmission*(.28+.72*leafAngle)*litSide;
            float liveTip=smoothstep(.29,.80,.38*seed.y+.31*surfaceAge+.31*topNeedle);
            vec3 young=mix(vec3(.68,.79,.72),vec3(1.24,1.14,.70),liveTip);
            vec3 cap=landscapeSky*vec3(.048,.052,.057)*vault*(.36+.64*topNeedle);
            vec3 sunward=beam*throughLeaf*(.09+.18*topNeedle);
            vec3 shoots=tissue*young*(cap+sunward)*(.35+1.12*planeLight);
            shoots+=groveField*vec3(.074,.131,.126)*(.26+.74*skyFraction);
            float backlight=smoothstep(.18,.91,skyAccess*skyFraction);
            shoots+=beam*tissue*vec3(.094,.098,.037)*litSide*backlight*topNeedle;
            // A spray open to the sky receives reflected light even
            // when the neighbouring tree blocks its direct sunlight.
            float fanSky=skyFraction*(.37+.63*planeLight);
            vec3 diffuseFan=tissue*landscapeSky*vec3(.084,.092,.071)*fanSky;
            leaf=mix(leaf,shoots+diffuseFan,.70);
            float captured=dot(leaf,vec3(.24,.61,.15));
            leaf/=1.+2.3*max(0.,captured-.13);
            float canopyMix=smoothstep(18.,74.,range)*(1.-smoothstep(850.,1860.,range));
            color=mix(color,leaf,.91*canopyMix);
          }
          // Small leaf clusters occupy different depths in the scan.
          // Follow the drooping axis of conifer limbs, and break up the
          // exposed upper edges with finer shoots as the eagle closes in.
          float sprayDetail=1.-smoothstep(.042,.168,widthLeaf);
          if(sprayDetail>.0){
            vec3 buds=p*vec3(5.6,6.7,5.6)+seed*9.;
            buds.y+=.19*tuftPos.y*resolved;
            vec3 arc=sin(buds*3.40+sin(buds.zxy*1.93));
            vec3 feather=sin(twig*1.73+phase.yzx);
            float tips=dot(feather,vec3(.29,.38,.33))*(1.-smoothstep(.24,.82,footprint));
            float shape=dot(arc,vec3(.27,.46,.27))+.22*resolved*tuftPos.x+.39*tips;
            float sharp=1.-smoothstep(.026,.094,widthLeaf);
            float split=mix(.23+.51*lineLight,smoothstep(-.18,.54,shape),sharp);
            float rim=smoothstep(.02,.78,reach+.33*specimenPoint.y);
            float holes=smoothstep(-.24,.48,-shape)*(.23+.68*rim);
            if(alpha<threshold+sharp*holes)discard;
            // Low sky light penetrates the crown from above and the sides.
            // A clear tip also sees the sun if it clears the next tree.
            float openSky=smoothstep(-.19,.74,height-.57*shelter+.19*reach);
            float sunlit=smoothstep(-.12,.24,height-shadowLine)*incident.x;
            float sideLight=smoothstep(-.32,.63,dot(specimenPoint,sunInCrown));
            float gapLight=transmission*(.33+.67*sideLight)*sunlit;
            vec3 returning=landscapeSky*vec3(.043,.065,.034)*openSky;
            vec3 passing=beam*vec3(.14,.192,.058)*gapLight;
            vec3 young=mix(vec3(1.08,1.,.86),vec3(.86,.95,.73),needle);
            ${world.region==='dixville'?`
            young=mix(vec3(1.83,.56,.26),young,needle);`:''}
            vec3 fresh=(returning+passing)*young*(.09+.91*split)*(.31+.69*rim);
            color=mix(color,color*(.49+.84*split)+fresh,sprayDetail);
          }
          // Estimate the length of the path through a crown in the
          // direction of the sun. The branch envelope is much narrower
          // at the leader of a conifer than on an open-grown hardwood.
          float standView=smoothstep(14.,84.,range)*(1.-smoothstep(880.,1820.,range));
          if(standView>.0){
            float leader=max(.0,specimenPoint.y);
            float taper=1.+needle*leader*1.14;
            vec3 q=specimenPoint*vec3(taper,1.,taper);
            float shell=max(.0,1.-dot(q,q));
            float along=dot(q,sunInCrown);
            float lengthToSun=sqrt(shell+along*along)-along;
            float lengthToSky=sqrt(shell+q.y*q.y)-q.y;
            float path=1.34+.96*needle+.8*stand.y;
            float openTop=smoothstep(-.25,.59,height-shelter);
            float skyPath=exp2(-1.52*lengthToSky)*(.24+.76*openTop);
            float lightPath=exp2(-path*lengthToSun);
            // Fade the small gaps toward the average light of neighbouring
            // shoots. Their colour follows the measured leaf, not the sky.
            float unresolved=smoothstep(.055,.26,widthLeaf);
            float cover=mix(smoothstep(.11,.72,sampleTree.a),.69,unresolved);
            float through=mix(transmission,.67,unresolved*.72);
            float directPath=lightPath*through*openSun;
            float backScatter=stand.w*stand.w*openTop*lightPath*openSun;
            vec3 sky=landscapeSky*(.022+.17*skyPath)*(.49+.51*opening);
            vec3 solar=beam*(.25*directPath+.075*backScatter);
            float stage=smoothstep(.12,.87,.64*groveAge+.36*seed.y);
            vec3 fir=mix(vec3(.26,.47,.41),vec3(.71,.86,.47),stage);
            vec3 broad=mix(vec3(.42,.68,.43),vec3(.84,.94,.54),stage);
            ${world.region==='dixville'? `
            broad=mix(vec3(2.28,.23,.042),vec3(1.87,.79,.12),stage);`:''}
            vec3 tint=mix(broad,fir,needle)*mix(vec3(1.),chroma,.37);
            vec3 light=tint*(sky+solar)*mix(.45,1.16,cover)*(.53+.47*relative);
            light+=groveField*vec3(.28,.39,.38)*(.55+.45*height);
            float young=smoothstep(.09,.71,.58*height+.42*reach);
            vec3 reflected=color*(.31+.42*young+.47*directPath);
            vec3 surface=mix(reflected,light,.73);
            ${world.region==='dixville'?`
            // Keep the photographed autumn colour in the skylight.
            vec3 autumn=mix(vec3(1.27,.81,.59),vec3(.88,.97,.90),needle);
            surface=mix(surface*autumn,reflected,.41);`:''}
            float value=dot(surface,vec3(.24,.61,.15));
            surface/=1.+1.32*max(.0,value-.15);
            color=mix(color,surface,standView);
          }
          color=filteredStandLight(color,groveField,range,groveAge,${world.region==='dixville'?'1.':'0.'});
          if(needle>.5){
            // Low sun leaves needles a warm olive that fades into the crown,
            // with shade between the boughs: red never passes green.
            float aerieBough=smoothstep(.10,.80,1.-abs(2.*fract(specimenPoint.y*4.3+1.3*reach+incident.y*9.)-1.));
            color*=(.80+.36*aerieBough)*(.74+.30*smoothstep(.08,.72,reach));
            color.r=min(color.r,color.g*.94);
            color*=1.24/(1.+1.8*dot(color,vec3(.24,.61,.15)));
            ${world.region==='alaska'?`
            // Sitka spruce and hemlock are dark blue green, not black: the sky
            // fills the shaded boughs and the low sun picks out one side.
            float spireSide=smoothstep(-.35,.80,dot(normalize(vec3(specimenPoint.x,.10,specimenPoint.z)),sunInCrown));
            color=color*.72+vec3(.016,.050,.048)*(.55+.75*aerieBough)
                  +vec3(.064,.094,.034)*spireSide*(.30+.70*aerieBough);`:''}
          }
          // Ashuelot banks already integrate the whole path in Surry.
          ${world.region==='surry'?'':'color=mix(color,landscapeAir,.47*(1.-exp(-range*.000071)));'}
          gl_FragColor=vec4(color,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
  }
  return {geometry,material,standGLSL,groveGLSL,rangeGLSL,growthGLSL};
})();
