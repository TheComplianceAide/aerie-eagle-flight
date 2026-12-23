// Six views baked from each of 112 branching regional tree models.
// Columns carry distinct mature, asymmetric, open-grown and suppressed crowns.
(() => {
  const species=['Balsam fir','Red spruce','Northern white cedar','Paper birch','American beech',
    'Sugar maple','Yellow birch','Red maple','Eastern hemlock','Eastern white pine'];
  const localShapes=[[13,5,2,3,7,11,0,15],[6,7,14,0,11,9,13,12],[5,6,14,0,4,15,12,10],[7,14,5,3,13,11,8,12]];
  const localSheets=['moosehead-tree','moosehead-red-spruce','moosehead-cedar','moosehead-birch'];
  // A second, source-authored mature forest class. Juveniles and large gaps remain in the original cohorts.
  const matureCells=[[4,5,6,7],[0,1,2,3],[],[13],[],[15],[12],[14],[8,9],[10,11]];
  const matureFamilies=['spruce','spruce','spruce','spruce','fir','fir','fir','fir','hemlock','hemlock','pine','pine','broad','broad','broad','broad'];
  const matureNames=['single-leader red spruce','split-spire red spruce','slim canopy spruce','leaning spruce',
    'dense spire fir','lower-branch fir','multi-tier fir','bank fir','shaded hemlock','gap hemlock',
    'emergent white pine','lakeshore white pine','yellow birch','paper birch','red maple','sugar maple'];
  const fallbackForms=[22,23,19,16,13,5,2,7,97,98,104,105,80,55,88,72];
  function matureCell(name,variation,height){
    const family=species.indexOf(name),choices=matureCells[family];
    if(!choices?.length||height<9.8)return -1;
    // Yellow birch has no other sound close form, so every tall one wears it.
    const limit=family===6?256:height<14?153:201;
    return (variation&255)<limit?choices[(variation>>>16)%choices.length]:-1;
  }
  window.mooseheadMatureCanopy={id:'moosehead-mature',region:'moosehead',species:'Mature Maine forest',
    cells:matureNames,families:matureFamilies,cellFor:matureCell};
  const scenes=new WeakMap();
  function localCell(name,variation,height){
    const family=species.indexOf(name);
    if(family<0||family>3)return variation>>>28;
    // Edge and juvenile forms remain represented. Most canopy-height stems
    // belong to the mature size class, including in the near 3D model.
    if(height<13||(variation&255)<116)return variation>>>28;
    return localShapes[family][(variation>>>20)%6];
  }
  window.mooseheadSourceCell=localCell;
  window.mooseheadCrowns=(T,scene,time)=>{
    if(scenes.has(scene))return scenes.get(scene);
    let terrain;
    scene.traverse(o=>{const u=o.material?.uniforms;if(!terrain&&u?.aerial&&u?.ranges&&u?.terrainLight)terrain=u;});
    if(!terrain)return null;
    const profile=window.aerieCanopyProfile({region:'moosehead',waterLevel:window.ATLAS_PROFILES.moosehead.water+.16});
    const maps=new T.TextureLoader(),name=matchMedia('(pointer: coarse)').matches?'moosehead-survey-crowns-mobile.webp':'moosehead-survey-crowns.webp';
    const file=window.aerieAssetURL?.(name)||name;
    const plate=maps.load(file);plate.anisotropy=4;
    const matureFile=matchMedia('(pointer: coarse)').matches?'moosehead-mature-crowns-mobile.webp':'moosehead-mature-crowns.webp';
    const maturePlate=maps.load(window.aerieAssetURL?.(matureFile)||matureFile,()=>{uniforms.matureReady.value=1;});
    maturePlate.anisotropy=4;
    const wind=window.getCanopyWind(T,scene);
    const uniforms={...wind.uniforms,plate:{value:plate},maturePlate:{value:maturePlate},matureReady:{value:0},clock:time,photo:terrain.aerial,ranges:terrain.ranges,
      light:terrain.terrainLight,nearHalf:terrain.halfMap,farSpan:terrain.farSpan,haze:terrain.haze,sun:terrain.sun};
    function traits(tree,isFir){
      const raw=(Math.imul(Math.round(tree.x*4),73856093)^Math.imul(Math.round(tree.z*4),19349663))>>>0;
      const mix=Math.imul(raw^(raw>>>16),0x45d9f3b)>>>0;
      // Young growth wears the small balsam and paper birch pictures.
      if(tree.young){
        const form=tree.conifer?[0,2,7,10,14,15][mix%6]:48+[0,4,9,14,15][mix%5];
        return [form,tree.height,tree.width,raw%104729/104729*6.2831853];
      }
      const plant=profile.species(tree,raw/4294967296,isFir);
      let family=species.indexOf(plant?.name);if(family<0)family=isFir?0:6;
      const q=(mix&0xffff)/65536;
      // The mature trees have deeper, fuller crowns. Young and exposed stems
      // retain a larger chance of a narrow or interrupted silhouette.
      const slot=q<.78?Math.floor(5*q/.78):5+Math.min(2,Math.floor((q-.78)*3/.22));
      const h=tree.height*(plant?.stature||1);
      const width=(tree.width||tree.height*.65)*(plant?.aspect||1);
      const model=family<4?family*16+localCell(species[family],mix,tree.height):64+(family-4)*8+slot;

      // Encode an additional mature form without losing the original index. If the
      // optional atlas is unavailable the same stem keeps its original rendering.
      const mature=matureCell(species[family],mix,tree.height);
      return [model+128*(mature+1),h,width,raw%104729/104729*6.2831853];
    }
    function material(fir,regional=false,hardwood=false){
      const mat=new T.ShaderMaterial({side:T.DoubleSide,uniforms,vertexShader:`
        ${wind.glsl}
        ${window.aerieCrownTransition}
        attribute vec4 crownForm;attribute vec3 rootPosition;
        ${regional?'attribute vec2 lodFade;varying vec2 coverBounds;':''}
        ${fir?'attribute vec2 promoted;attribute float reachSquared;':''}
        ${hardwood?'attribute float nearResident;attribute vec4 form;':''}
        uniform float clock,nearHalf,farSpan,matureReady;uniform vec3 sun;
        uniform sampler2D photo,ranges,light;
        varying vec2 tileUV;varying vec4 viewIds,lightTint;varying vec3 weights,land;
        varying vec3 canopyLocal;varying float distanceToTree,cover,skyGlow,matureId,sunSide,standVariation;varying vec4 matureViews;varying vec2 matureMix;
        varying float vigor;
        void main(){
          ${regional?'coverBounds=lodFade;':''}
          vec3 root=rootPosition,center=root+vec3(0.,crownForm.y*.5,0.);
          vec3 delta=cameraPosition-center;distanceToTree=length(delta);
          cover=0.;
          ${fir?`if(promoted.x>0.)cover=crownDetail(distance(cameraPosition,root+vec3(0.,promoted.y*.5,0.)),promoted.x*.78,promoted.x);
            float limit=sqrt(reachSquared*1.06);cover=max(cover,smoothstep(.76*limit,limit,distanceToTree));`:''}
          ${hardwood?'cover=nearResident*crownDetail(distance(cameraPosition,root+vec3(0.,form.y*.5-.12,0.)),66.,84.);':''}
          if(cover>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
          vec3 direction=delta/max(.1,distanceToTree);
          vec3 right=normalize(vec3(direction.z+.00001,0.,-direction.x)),up=cross(direction,right);
          sunSide=dot(right.xz,normalize(sun.xz));standVariation=.92+.17*fract(crownForm.w*3.724);
          float yaw=fract((atan(direction.x,direction.z)-crownForm.w)*.15915494)*4.;
          float elev=asin(clamp(direction.y,0.,1.)),az=smoothstep(.21,.79,fract(yaw));
          float lifted=smoothstep(.35,1.06,elev),top=smoothstep(.95,1.44,elev);
          float baseForm=mod(crownForm.x,128.);
          matureId=matureReady>.5?floor(crownForm.x/128.)-1.:-1.;
          if(matureId>=0.){
            float yaw8=yaw*2.,angleA=floor(yaw8),angleB=mod(angleA+1.,8.);
            float band=elev<.49?elev/.49:elev<1.?1.+(elev-.49)/.51:2.+(elev-1.)/.570796;
            float bottom=min(2.,floor(band)),upper=bottom+1.;
            matureViews=vec4(8.*bottom+angleA,8.*bottom+angleB,min(24.,8.*upper+angleA),min(24.,8.*upper+angleB))+25.*matureId;
            matureMix=smoothstep(vec2(.04),vec2(.96),vec2(fract(yaw8),clamp(band-bottom,0.,1.)));
          }
          viewIds=vec4(floor(yaw),mod(floor(yaw)+1.,4.),4.+step(.50,top),baseForm*6.);
          weights=vec3((1.-lifted)*(1.-az),(1.-lifted)*az,lifted);
          float w=1.8*crownForm.z/.60;
          float h=1.8*sqrt(mix(crownForm.y*crownForm.y,pow(crownForm.z/(matureId>=0.?1.:.60),2.),direction.y*direction.y));
          vec3 wp=center+right*(position.x*w)+up*(position.y*h);
          // Age and health differ from stem to stem, and few stand quite plumb.
          vigor=fract(crownForm.w*7.717);
          wp.xz+=(vec2(fract(vigor*17.13),fract(vigor*31.71))-.5)*.11*max(0.,wp.y-root.y);
          if(distanceToTree<385.){
            vec2 front=plantFront(root.xz);
            wp.xz+=plantMotion(root.xz,front,clock,.17)*crownForm.y*.12*uv.y*uv.y;
          }
          canopyLocal=(wp-root)/crownForm.y;
          vec2 geo=vec2(root.x,-root.z);
          vec2 uvMap=.5+geo/(2.*nearHalf);
          float extent=max(abs(geo.x),abs(geo.y));
          if(extent<nearHalf-160.)land=texture2D(photo,uvMap).rgb;
          else if(extent>=nearHalf)land=texture2D(ranges,.5+geo/farSpan).rgb;
          else land=mix(texture2D(photo,uvMap).rgb,texture2D(ranges,.5+geo/farSpan).rgb,smoothstep(nearHalf-160.,nearHalf,extent));
          float direct=texture2D(light,uvMap).r,phase=dot(direction.xz,sun.xz);
          skyGlow=pow(max(0.,dot(-direction,normalize(sun))),2.5);
          lightTint=vec4(mix(vec3(.56,.64,.68),vec3(.91,.95,.87),direct),.95+.07*phase);
          tileUV=uv;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
        }`,fragmentShader:`
          uniform sampler2D plate,maturePlate;uniform float matureReady;uniform vec3 haze,sun;
          ${regional?'varying vec2 coverBounds;':''}
          varying vec2 tileUV;varying vec4 viewIds,lightTint;varying vec3 weights,land;
          varying vec3 canopyLocal;varying float distanceToTree,cover,skyGlow,matureId,sunSide,standVariation;varying vec4 matureViews;varying vec2 matureMix;
          varying float vigor;
          ${window.aerieCanopyBranchCoverage}
          ${window.aerieCrownTransition}
          vec4 tap(float view){
            float cell=viewIds.w+view;
            vec2 origin=vec2(mod(cell,26.),25.-floor(cell/26.));
            return texture2D(plate,(origin+clamp(tileUV,vec2(.025),vec2(.975)))/26.);
          }
          float sprig(vec2 q,vec2 cell){
            vec2 sampleUV=.5+.28*(.5-abs(fract(q)-.5)*2.);
            vec2 scale=(1.-2.*step(vec2(.5),fract(q)))*(.56/20.);
            vec4 twig=textureGrad(maturePlate,(cell+sampleUV)/20.,
                dFdx(q)*scale,dFdy(q)*scale);
            return twig.a;
          }
          vec4 matureSample(float index){
            vec2 cell=vec2(mod(index,20.),19.-floor(index/20.));
            vec4 value=texture2D(maturePlate,(cell+clamp(tileUV,vec2(.025),vec2(.975)))/20.);
            return vec4(value.rgb*value.a,value.a);
          }
          void main(){
            ${regional?'if(coverBounds.x>.001||coverBounds.y<.999){float cut=branchCoverage(canopyLocal);if(cut>=coverBounds.y||cut<coverBounds.x)discard;}':''}
            if(cover>crownCluster(canopyLocal*26.+standVariation*31.))discard;
            float density;
            vec3 foliage;
            if(matureId>=0.){
              vec4 lower=mix(matureSample(matureViews.x),matureSample(matureViews.y),matureMix.x);
              vec4 upper=mix(matureSample(matureViews.z),matureSample(matureViews.w),matureMix.x);
              vec4 rgba=mix(lower,upper,matureMix.y);
              density=rgba.a;foliage=rgba.rgb/max(.001,density);
            }else{
              vec4 a=tap(viewIds.x),b=tap(viewIds.y),c=tap(viewIds.z);
              vec3 mass=vec3(a.a,b.a,c.a)*weights;
              density=dot(mass,vec3(1.));foliage=(a.rgb*mass.x+b.rgb*mass.y+c.rgb*mass.z)/max(.001,density);
            }
            // A close bank can expose the regional image before the
            // full tree is ready. Resolve side shoots from the existing
            // spruce scan at a smaller scale in the tree's own frame.
            vec2 limb=tileUV-.5;
            float span=length(fwidth(tileUV));
            float nearView=matureReady*(1.-smoothstep(.007,.023,span))*
                           (1.-smoothstep(220.,610.,distanceToTree));
            // Mirror small patches of side shoots from two different
            // trees. Curving along the whorl avoids straight rows. Take
            // gradients before folding so the edge never changes mip.
            vec2 growth=limb*vec2(6.,8.);
            vec2 fork=vec2(.24*sin(growth.y*5.4+standVariation*13.),
                           .31*sin(growth.x*3.2+growth.y*1.7));
            vec2 a=growth+fork+standVariation*8.;
            vec2 b=mat2(.6,-.8,.8,.6)*growth*1.47-fork;
            float needleA=sprig(a,vec2(5.,18.));
            float needleB=sprig(b,vec2(10.,17.));
            float needles=smoothstep(.20,.85,.58*needleA+.42*needleB);
            float fringe=smoothstep(.07,.25,abs(limb.x)+.35*abs(limb.y));
            float trim=(.19+.53*fringe)*(1.-needles)*nearView;
            if(density<mix(.24,.125,smoothstep(250.,1900.,distanceToTree))+trim)discard;
            vec3 tone=foliage*lightTint.rgb*lightTint.a;
            float luminance=dot(foliage,vec3(.25,.62,.13));
            vec3 geographic=land*(.79+.38*clamp(luminance/.28,.22,1.65))*lightTint.rgb;
            float daylight=dot(land,vec3(.25,.62,.13));
            float registration=matureId>=0.?mix(.10,.50,smoothstep(155.,2400.,distanceToTree)):mix(.24,.67,smoothstep(135.,1900.,distanceToTree));
            tone*=mix(vec3(.66,.73,.80),vec3(1.),smoothstep(.105,.50,daylight));
            tone/=1.+.40*smoothstep(.40,.86,luminance);
            vec3 color=mix(tone,geographic,registration)+vec3(.047,.040,.029)*skyGlow;
            // Backlit fir tips transmit green light, while the inside of each
            // needle whorl and the bark on the shaded slope remain dark.
            // Birch bark keeps the reflectance of its photograph.
            float specimen=floor(viewIds.w/6.+.1);
            bool evergreen=matureId>=0.?matureId<12.:(specimen<48.||specimen>=96.);
            float leaf=smoothstep(.012,.115,foliage.g-foliage.b)*smoothstep(-.014,.055,foliage.g-foliage.r*.91);
            float shelter=1.-smoothstep(.28,.58,daylight);
            if(matureId<0.&&evergreen){
              vec3 absorption=mix(vec3(.63,.64,.61),vec3(.47,.70,.54),leaf);
              color*=mix(vec3(1.),absorption,.65+.34*shelter);
            }else if(matureId<0.){
              color*=mix(vec3(1.),vec3(.66,.83,.67),leaf*(.38+.54*shelter));
            }
            if(matureId>=0.){
              float flank=clamp((tileUV.x-.50)*5.,-1.,1.);
              float upper=clamp((tileUV.y-.23)*1.85,0.,1.);
              float relief=.71+.22*upper+.20*sunSide*flank+.095*abs(flank);
              // Diffuse source lighting is already encoded in these leaf and
              // needle samples. Preserve the fresh outer highlights against
              // shadowed interior branch pockets in the shaded lakeside stand.
              color=color*relief*standVariation*vec3(1.14,1.06,1.12)+vec3(.008,.012,.011);

            }
            // Kinds keep their own greens: fir and hemlock dark and cool, spruce
            // olive black, cedar yellow, birch and maple pale.
            float kind=matureId>=0.?(matureId<4.?1.:matureId<8.?0.:matureId<10.?8.:matureId<12.?9.:
                matureId<13.?6.:matureId<14.?3.:matureId<15.?7.:5.):
              (specimen<64.?floor(specimen/16.):specimen<96.?4.+floor((specimen-64.)/8.):specimen<104.?8.:9.);
            vec3 hue=kind<.5?vec3(.84,.91,.92):kind<1.5?vec3(.90,.88,.80):kind<2.5?vec3(1.10,1.05,.80):
              kind<3.5?vec3(1.30,1.28,.90):kind<4.5?vec3(1.12,1.13,.90):kind<5.5?vec3(1.08,1.13,.90):
              kind<6.5?vec3(1.22,1.17,.82):kind<7.5?vec3(1.14,1.04,.84):kind<8.5?vec3(.84,.93,.84):vec3(.94,1.04,1.03);
            color*=hue*mix(.80,1.20,vigor);
            // A few stems are browning: budworm, drought or a broken root.
            if(vigor>.962)color=mix(color,vec3(dot(color,vec3(.30,.60,.10)))*vec3(1.45,1.04,.66),.75);
            // At the lip of the bluff, light passes between thin shoots on
            // the upper limbs. The dense crown retains its interior shading.
            float margin=(1.-smoothstep(.25,.84,density))*smoothstep(.37,.77,tileUV.y);
            float skyScatter=margin*smoothstep(190.,760.,distanceToTree)*(.40+.60*skyGlow);
            color+=vec3(.080,.074,.053)*skyScatter;
            float tier=clamp(.45+limb.y*1.95+limb.x*sunSide*2.6,.0,1.);
            float tip=clamp((.42+.58*tier)*(.10+.90*needles),0.,1.);
            vec3 young=mix(vec3(.22,.37,.24),vec3(.61,.64,.33),tier);
            vec3 sprays=color*(.69+.94*tip)+young*tip*(.44+.53*skyGlow);
            color=mix(color,sprays,nearView*.94);
            vec3 linear=pow(max(color,vec3(0.)),vec3(2.2));
            float aerial=1.-exp(-distanceToTree*.000031);
            gl_FragColor=vec4(mix(linear,haze*.92,aerial),1.);
            #include <colorspace_fragment>
          }`});
      if(!regional)mat.userData.canopyRoot='rootPosition';
      window.aerieLens?.material(mat);
      return mat;
    }
    function farBatch(parent,sheet,capacity){
      const family=localSheets.indexOf(sheet),mature=sheet==='moosehead-mature',queue=[];
      const mat=material(false,true),shadowMat=mat.clone();shadowMat.uniforms=mat.uniforms;
      shadowMat.colorWrite=false;
      const quad=new T.PlaneGeometry(1,1),g=new T.InstancedBufferGeometry();
      g.setIndex(quad.index);g.setAttribute('position',quad.attributes.position);g.setAttribute('uv',quad.attributes.uv);
      const roots=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3);
      const forms=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4);
      const fade=new T.InstancedBufferAttribute(new Float32Array(capacity*2),2);
      const cells=new T.InstancedBufferAttribute(new Uint8Array(capacity),1);
      for(const [name,attr] of Object.entries({rootPosition:roots,crownForm:forms,lodFade:fade,aerieCell:cells})){
        g.setAttribute(name,attr.setUsage(T.DynamicDrawUsage));
      }
      const mesh=new T.Mesh(g,mat);mesh.name=sheet+' far crowns';mesh.visible=mesh.frustumCulled=false;
      mesh.userData.aerieRegional={sheet,lod:'far',cellAttribute:'aerieCell',cellComponent:0};parent.add(mesh);
      function finish(){
        const count=Math.min(capacity,queue.length);
        for(let i=0;i<count;i++){
          const {tree:t,form,low,high}=queue[i];roots.setXYZ(i,t.x,t.y,t.z);
          const id=mature?fallbackForms[form.cell]+128*(form.cell+1):family*16+form.cell;
          forms.setXYZW(i,id,t.h,t.radius*2,t.seed%104729/104729*6.2831853);
          fade.setXY(i,low,high);cells.setX(i,form.cell);
        }
        mesh.visible=count>0;g.instanceCount=count;
        if(count)for(const attr of [roots,forms,fade,cells]){
          attr.clearUpdateRanges();attr.addUpdateRange(0,count*attr.itemSize);attr.needsUpdate=true;
        }
        queue.length=0;
      }
      function shadow(scene,on){if(mesh.visible){mesh.material=on?shadowMat:mat;(on?scene:parent).add(mesh);}}
      function dispose(){mesh.removeFromParent();g.dispose();mat.dispose();shadowMat.dispose();}
      return {queue,finish,shadow,dispose};
    }
    const api={traits,material,farBatch,localSheets:[...localSheets,'moosehead-mature']};scenes.set(scene,api);return api;
  };
})();

// The lidar survey holds the tall crowns. A real Maine shore also carries young
// fir and birch in clumps between them, grey standing dead and drift logs along
// the water. Those are estimates placed around surveyed stems, never instead of
// one, and they do not enter flight clearance.
(() => {
  const hash=(i,j,k)=>{let v=Math.imul(i^k,0x45d9f3b)^Math.imul(j+k,0x27d4eb2d);
    v=Math.imul(v^(v>>>16),0x21f0aaad);v=Math.imul(v^(v>>>15),0x735a2d97);return ((v^(v>>>15))>>>0)/4294967296;};
  const ease=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
  function noise(x,z,span,k){
    const sx=x/span,sz=z/span,i=Math.floor(sx),j=Math.floor(sz),u=ease(0,1,sx-i),v=ease(0,1,sz-j);
    return (1-u)*((1-v)*hash(i,j,k)+v*hash(i,j+1,k))+u*((1-v)*hash(i+1,j,k)+v*hash(i+1,j+1,k));
  }
  window.mooseheadWoods=function({trees,bounds,elevation,blocked,water,shore,thin=1}){
    const [x0,z0,x1,z1]=bounds,size=17,bins=new Map(),key=(i,j)=>(i+4096)*8192+j+4096;
    for(const t of trees){
      if(t.x<x0-size||t.x>x1+size||t.z<z0-size||t.z>z1+size)continue;
      const k=key(Math.floor(t.x/size),Math.floor(t.z/size));
      let group=bins.get(k);if(!group)bins.set(k,group=[]);group.push(t);
    }
    // Stems within a crown or two, and the distance to the nearest trunk.
    function stand(x,z){
      const i=Math.floor(x/size),j=Math.floor(z/size);let count=0,nearest=Infinity;
      for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const t of bins.get(key(i+a,j+b))||[]){
        const d=(t.x-x)*(t.x-x)+(t.z-z)*(t.z-z);
        if(d<size*size)count++;
        if(d<nearest)nearest=d;
      }
      return {count,nearest:Math.sqrt(nearest)};
    }
    function ground(x,z){
      const y=elevation(x,z);
      if(!(y>water+.55)||blocked(x,z,y))return null;
      if(Math.hypot(elevation(x+3,z)-elevation(x-3,z),elevation(x,z+3)-elevation(x,z-3))/6>.95)return null;
      return y;
    }
    const young=[],snags=[],logs=[];  // no drift logs yet
    const step=5;
    for(let j=Math.floor(z0/step);j*step<z1;j++)for(let i=Math.floor(x0/step);i*step<x1;i++){
      const x=(i+.08+.84*hash(i,j,31))*step,z=(j+.08+.84*hash(i,j,47))*step;
      const clump=.62*noise(x,z,23,5)+.38*noise(x,z,8.5,9),p=.93*ease(.40,.66,clump);
      if(hash(i,j,53)>p*thin)continue;
      const around=stand(x,z);
      if(around.count<2||around.nearest<2.1)continue;
      const y=ground(x,z);if(y===null)continue;
      const r=hash(i,j,59),tall=(2.6+6.2*r*r+1.3*hash(i,j,61))*(.82+.42*ease(.52,.76,clump));
      const grove=noise(x,z,64,911)>.62,birch=hash(i,j,67)<(grove?.62:y<water+9?.24:.10);
      const height=birch?tall*1.12:tall,width=height*(birch?.40+.20*hash(i,j,71):.34+.20*hash(i,j,71));
      young.push({x,y,z,height,width,seed:hash(i,j,73),young:true,conifer:!birch,species:birch?1:undefined});
    }
    const wide=15;
    for(let j=Math.floor(z0/wide);j*wide<z1;j++)for(let i=Math.floor(x0/wide);i*wide<x1;i++){
      const x=(i+.1+.8*hash(i,j,131))*wide,z=(j+.1+.8*hash(i,j,137))*wide;
      const y0=elevation(x,z),low=y0<water+4;
      // Dead stems gather where beavers, ice and wet ground have killed a stand.
      const patch=noise(x,z,90,139);
      if(hash(i,j,149)>(low?.20:.045)+.22*ease(.68,.86,patch))continue;
      const around=stand(x,z);
      if(around.count<2||around.nearest<2.4)continue;
      const y=ground(x,z);if(y===null)continue;
      const r=hash(i,j,151);
      snags.push({x,y,z,height:6+9.5*r,girth:.75+.6*hash(i,j,157),a:hash(i,j,163)*Math.PI*2,
        lean:(hash(i,j,167)<.16?.34:.06)*hash(i,j,173),tone:hash(i,j,179),form:Math.floor(hash(i,j,181)*6)});
    }
    return {young,snags,logs};
  };

  // Weathered stems are real geometry, merged by tile. A trunk of unit height
  // with a torn top, the stubs of its branches and their silvered ends.
  window.addMooseheadDeadwood=function(T,scene,{snags,logs,sun,haze,clock}){
    function proto(form){
      const tri=[];let seed=900+form*77;
      const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
      const sides=6,levels=[0,.04,.30,.58,.82,1],spine=levels.map((h,i)=>
        [i>1?(random()-.5)*.045*h:0,h,i>1?(random()-.5)*.045*h:0]);
      const broken=form%3!==2;
      const radius=h=>(h<.03?.034:.024)*(1-h*(broken?.45:.88));
      const ring=(i)=>Array.from({length:sides},(_,k)=>{
        const a=k*Math.PI*2/sides,r=radius(levels[i])*(1+(random()-.5)*.28);
        const torn=i===levels.length-1&&broken?(random()-.5)*.09:0;
        return [spine[i][0]+Math.cos(a)*r,spine[i][1]+torn,spine[i][2]+Math.sin(a)*r,Math.cos(a),0,Math.sin(a)];
      });
      let prior=ring(0);
      for(let i=1;i<levels.length;i++){
        const cur=ring(i);
        for(let k=0;k<sides;k++){const j=(k+1)%sides;tri.push(prior[k],cur[k],prior[j],prior[j],cur[k],cur[j]);}
        prior=cur;
      }
      const stubs=form%2?8:15;
      for(let n=0;n<stubs;n++){
        const h=.30+.66*random(),a=n*2.39996+random(),reach=(.035+.14*random()*random())*(1.25-h*.7),rise=reach*(random()*1.1-.25);
        const i=Math.max(1,levels.findIndex(v=>v>=h)),f=(h-levels[i-1])/(levels[i]-levels[i-1]);
        const bx=spine[i-1][0]+(spine[i][0]-spine[i-1][0])*f,bz=spine[i-1][2]+(spine[i][2]-spine[i-1][2])*f;
        const tip=[bx+Math.cos(a)*reach,h+rise,bz+Math.sin(a)*reach];
        const w=radius(h)*.42,side=[-Math.sin(a)*w,0,Math.cos(a)*w];
        const base=[[bx+side[0],h,bz+side[2]],[bx,h+w*1.7,bz],[bx-side[0],h,bz-side[2]]];
        const out=[[side[0],0,side[2]],[0,1,0],[-side[0],0,-side[2]]];
        for(let k=0;k<3;k++){
          const j=(k+1)%3,nk=out[k],nj=out[j],m=v=>{const l=Math.hypot(...v)||1;return v.map(c=>c/l);};
          tri.push([...base[k],...m(nk)],[...tip,...m([(nk[0]+nj[0]),.4,(nk[2]+nj[2])])],[...base[j],...m(nj)]);
        }
      }
      return tri;
    }
    const protos=Array.from({length:6},(_,i)=>proto(i));
    const tiles=new Map(),span=192;
    const tile=(x,z)=>{const k=Math.floor(x/span)+':'+Math.floor(z/span);let t=tiles.get(k);
      if(!t)tiles.set(k,t={snags:[],logs:[],mesh:null,x:(Math.floor(x/span)+.5)*span,z:(Math.floor(z/span)+.5)*span});return t;};
    for(const s of snags)tile(s.x,s.z).snags.push(s);
    for(const l of logs)tile(l.a[0],l.a[2]).logs.push(l);
    const material=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{sun:{value:sun},haze:{value:haze}},vertexShader:`
      attribute float tone;attribute vec2 grain;varying vec3 wn;varying vec2 bark;varying float shade,d;
      void main(){wn=normal;shade=tone;bark=grain;d=distance(position,cameraPosition);
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,fragmentShader:`
      uniform vec3 sun,haze;varying vec3 wn;varying vec2 bark;varying float shade,d;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){
        float seen=1.-smoothstep(25.,110.,d);
        float streak=n(vec2(bark.x*23.,bark.y*1.3))-.5,check=n(vec2(bark.x*61.,bark.y*7.))-.5;
        // Silver where the bark has gone, brown where it still clings.
        vec3 wood=mix(vec3(.17,.155,.135),vec3(.40,.385,.35),shade);
        wood=mix(wood,vec3(.095,.062,.040),smoothstep(.56,.68,n(vec2(bark.x*5.,bark.y*.45)+shade*9.))*(1.-shade*.6));
        wood*=1.+(streak*.8+check*.6)*seen;
        vec3 N=normalize(wn);
        vec3 light=vec3(.42,.50,.62)*(.72+.28*N.y)+vec3(1.45,1.16,.82)*max(0.,dot(N,sun)*.85+.15);
        vec3 c=mix(wood*light,haze*.92,1.-exp(-d*.000031));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`});
    window.aerieLens?.material(material);
    function build(t){
      const pos=[],nor=[],tone=[],grain=[];
      function push(v,n,shade,u,w){pos.push(...v);nor.push(...n);tone.push(shade);grain.push(u,w);}
      for(const s of t.snags){
        const c=Math.cos(s.a),b=Math.sin(s.a),H=s.height,G=s.height*s.girth,lx=Math.cos(s.a*3.1)*s.lean,lz=Math.sin(s.a*3.1)*s.lean;
        for(const [x,y,z,nx,ny,nz] of protos[s.form]){
          const dx=(c*x-b*z)*G,dz=(b*x+c*z)*G;
          push([s.x+dx+lx*y*H,s.y-.15+y*H,s.z+dz+lz*y*H],[c*nx-b*nz,ny,b*nx+c*nz],s.tone,Math.atan2(nz,nx),y*H);
        }
      }
      const A=new T.Vector3(),B=new T.Vector3(),axis=new T.Vector3(),q=new T.Quaternion(),up=new T.Vector3(0,1,0),v=new T.Vector3(),m=new T.Vector3();
      for(const l of t.logs){
        A.fromArray(l.a);B.fromArray(l.b);axis.subVectors(B,A);const length=axis.length();if(length<1)continue;
        q.setFromUnitVectors(up,axis.divideScalar(length));
        const girth=l.radius/.024;
        for(const [x,y,z,nx,ny,nz] of protos[l.form]){
          // Stubs keep their own size while the bole stretches to the log.
          v.set(x*girth*(1+y*.3),y*length,z*girth*(1+y*.3)).applyQuaternion(q).add(A);
          m.set(nx,ny,nz).applyQuaternion(q);
          push([v.x,v.y,v.z],[m.x,m.y,m.z],l.tone*.85,Math.atan2(nz,nx),y*length);
        }
      }
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));
      g.setAttribute('tone',new T.Float32BufferAttribute(tone,1));g.setAttribute('grain',new T.Float32BufferAttribute(grain,2));
      g.computeBoundingSphere();
      const mesh=new T.Mesh(g,material);mesh.name='Moosehead dead stems and drift logs';scene.add(mesh);t.mesh=mesh;
    }
    const last=new T.Vector3(Infinity,Infinity,Infinity),queue=[];
    return function update(eye){
      if(eye&&last.distanceToSquared(eye)>400){
        last.copy(eye);queue.length=0;
        for(const t of tiles.values()){
          const d=Math.hypot(t.x-eye.x,t.z-eye.z),show=d<620;
          if(t.mesh)t.mesh.visible=show;else if(show)queue.push([d,t]);
        }
        queue.sort((a,b)=>b[0]-a[0]);
      }
      // One tile a frame after the first call.
      if(queue.length)build(queue.pop()[1]);
    };
  };
})();
