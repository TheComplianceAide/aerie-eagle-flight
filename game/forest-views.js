// The forest beyond the closest trees.
//
// Each region ships sixteen modelled shapes of its own species. They are too
// heavy to draw by the thousand, and flat sections through a tree look like
// shelves from an eagle's height. So eight of the region's models are
// photographed once, at load, from sixty-four directions over the upper
// hemisphere. Every distant tree is one card that shows its model from the
// direction it is really seen, lit by the current sun and sky.
window.aerieForestViews=(()=>{
  const across=8;
  // One convention for the direction of a view and its axes, shared by the
  // camera that takes the pictures and the shader that looks them up.
  const viewGLSL=`
    vec3 forestViewDir(vec2 cell){
      vec2 e=cell/${(across-1).toFixed(1)}*2.-1.;
      vec2 xz=vec2(e.x+e.y,e.x-e.y)*.5;
      return normalize(vec3(xz.x,1.-abs(xz.x)-abs(xz.y),xz.y));
    }
    vec2 forestViewCell(vec3 d){
      d.y=max(d.y,0.);
      d/=max(1e-5,abs(d.x)+abs(d.y)+abs(d.z));
      return (vec2(d.x+d.z,d.x-d.z)*.5+.5)*${(across-1).toFixed(1)};
    }
    void forestViewAxes(vec3 d,out vec3 side,out vec3 rise){
      side=normalize(cross(vec3(0.,1.,0.),d+vec3(.0003,0.,.0001)));
      rise=cross(d,side);
    }`;
  const margin=.955;

  // Which models stand in for the eight kinds the crown field asks for:
  // 0 to 3 broadleaf, 4 and 5 fir or spruce, 6 and 7 pine and its like.
  function choose(sources){
    const broad=sources.filter(s=>s.family==='broad'),needle=sources.filter(s=>!['broad','brush'].includes(s.family));
    if(!needle.length&&!broad.length)return null;
    needle.sort((a,b)=>/-tree$/.test(b.sheet)-/-tree$/.test(a.sheet));
    const spire=needle.filter(s=>['fir','spruce','hemlock'].includes(s.family));
    const open=needle.filter(s=>!['fir','spruce'].includes(s.family));
    const picks=[],used=new Set();
    // Broken tops and leaning stems are fine for one tree by the water. Repeated
    // over a hillside they give the pattern away, so take the plainest shapes.
    const take=(pool,spare,n,ideal)=>{
      const from=pool.length?pool:spare;
      for(let i=0;i<n;i++){
        const source=from[i%from.length];
        const ranked=source.models.map(record=>({record,size:measure(record)}))
          .map(m=>({...m,score:2.4*m.size.lean+Math.abs(m.size.taper-ideal)}))
          .sort((a,b)=>a.score-b.score||a.record.cell-b.record.cell);
        const best=ranked.find(m=>!used.has(m.record))||ranked[0];
        used.add(best.record);picks.push({source,...best});
      }
    };
    take(broad,needle,4,.85);
    take(spire,needle.length?needle:broad,2,.30);
    take(open,needle.length?needle:broad,2,.45);
    return picks;
  }

  function measure(record){
    const p=record.geometry.attributes.position.array,unit=1/22000;
    let radius=0,top=0,reach=0;
    const profile=new Float32Array(16),crown=[0,0,0];
    for(let i=0;i<p.length;i+=3){
      const x=p[i]*unit,y=p[i+1]*unit,z=p[i+2]*unit,r=Math.hypot(x,z);
      const at=Math.max(0,Math.min(15,Math.floor(y*16)));
      profile[at]=Math.max(profile[at],r);
      radius=Math.max(radius,r);top=Math.max(top,y);reach=Math.max(reach,Math.hypot(r,y-.5));
      if(y>.55){crown[0]+=x;crown[1]+=z;crown[2]++;}
    }
    const span=(a,b)=>{let sum=0;for(let i=a;i<b;i++)sum+=profile[i];return sum/(b-a);};
    const lean=Math.hypot(crown[0],crown[1])/Math.max(1,crown[2])/Math.max(.05,radius);
    return {radius,top,reach,profile,lean,taper:span(12,15)/Math.max(.02,span(4,8))};
  }

  function bake(T,renderer,sources,touch){
    const picks=renderer.capabilities.isWebGL2&&choose(sources);
    if(!picks)return null;
    const tile=touch?64:128,sheet=tile*across,over=2;
    const make=(w,h,mips)=>{
      const target=new T.WebGLRenderTarget(w,h,{depthBuffer:!mips,generateMipmaps:mips,
        minFilter:mips?T.LinearMipmapLinearFilter:T.NearestFilter,magFilter:mips?T.LinearFilter:T.NearestFilter});
      target.texture.anisotropy=mips?Math.min(4,renderer.capabilities.getMaxAnisotropy()):1;
      return target;
    };
    const colour=make(sheet*4,sheet*2,true),surface=make(sheet*4,sheet*2,true);
    const shape=picks.map(({source,size})=>new T.Vector4(size.reach,Math.max(.05,size.radius),size.top,source.family==='broad'?0:1));
    const forms=picks.map(({source,record})=>source.sheet+'/'+record.cell);
    function photograph(){
    const shot=make(sheet*over,sheet*over,false);
    const uniforms={photo:{value:null},cell:{value:new T.Vector2()},reach:{value:1},profile:{value:new Float32Array(16)},part:{value:0}};
    const film=new T.ShaderMaterial({uniforms,side:T.DoubleSide,toneMapped:false,
      vertexShader:viewGLSL+`
        attribute float surface;
        uniform vec2 cell;uniform float reach;
        varying vec2 leafUV;varying vec3 body,facing;varying float kind;
        void main(){
          body=position/22000.;leafUV=uv/8192.;kind=surface;facing=normal;
          vec3 d=forestViewDir(cell),side,rise;
          forestViewAxes(d,side,rise);
          vec3 q=body-vec3(0.,.5,0.);
          vec2 at=vec2(dot(q,side),dot(q,rise))/reach*${margin};
          at=(at+1.+2.*cell)/${across.toFixed(1)}-1.;
          gl_Position=vec4(at,-.98*dot(q,d)/reach,1.);
        }`,
      fragmentShader:`
        uniform sampler2D photo;uniform float profile[16],part;
        varying vec2 leafUV;varying vec3 body,facing;varying float kind;
        void main(){
          vec2 st=leafUV;
          bool wood=mod(kind,2.)>.5;
          if(abs(kind-3.)<.1){
            // The bark crop repeats in metres. Twenty metres is a usual height here.
            vec2 crop=floor(leafUV*8.);
            vec2 grain=vec2(16.*leafUV.x,(body.y*.92+length(body.xz)*.78)*20.);
            st=(crop+.5+(fract(grain)-.5)*.84)/8.;
          }
          vec4 leaf=texture2D(photo,st);
          if(!wood&&leaf.a<.27)discard;
          float r=length(body.xz);
          float edge=0.;
          for(int i=0;i<16;i++)if(i==int(clamp(body.y*16.,0.,15.)))edge=r/max(.03,profile[i]);
          vec3 outward=normalize(vec3(body.x,.10+.26*body.y,body.z)+vec3(0.,.02,0.));
          vec3 n=normalize(facing);
          n=normalize(outward+.62*n*sign(dot(n,outward)+.001));
          n=normalize(vec3(n.x,max(.02,n.y),n.z));
          if(part<.5){gl_FragColor=vec4(leaf.rgb*(wood?.86:1.),1.);return;}
          gl_FragColor=vec4(n.x*.5+.5,n.z*.5+.5,clamp(body.y,0.,1.),
            wood?0.:clamp(.10+.62*edge*edge+.34*smoothstep(.25,1.,body.y),0.,1.));
        }`});
    // Average four samples a texel. Colour is weighted by coverage, so no
    // background leaks into the leaves in this step or in the smaller mips.
    const flatUniforms={image:{value:shot.texture},coverage:{value:null},part:{value:0}};
    const develop=new T.ShaderMaterial({uniforms:flatUniforms,depthTest:false,depthWrite:false,toneMapped:false,
      blending:T.NoBlending,vertexShader:'void main(){gl_Position=vec4(position,1.);}',
      fragmentShader:`uniform sampler2D image;uniform vec2 start;
        void main(){
          ivec2 p=ivec2(gl_FragCoord.xy-start)*${over};vec4 sum=vec4(0.);
          for(int y=0;y<${over};y++)for(int x=0;x<${over};x++)sum+=texelFetch(image,p+ivec2(x,y),0);
          gl_FragColor=sum/${(over*over).toFixed(1)};
        }`});
    flatUniforms.start={value:new T.Vector2()};
    const triangle=new T.BufferGeometry();
    triangle.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
    const screen=new T.Scene(),stage=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
    const page=new T.Mesh(triangle,develop);page.frustumCulled=false;screen.add(page);
    const model=new T.Mesh(triangle,film);model.frustumCulled=false;stage.add(model);
    const was={target:renderer.getRenderTarget(),auto:renderer.autoClear,alpha:renderer.getClearAlpha(),colour:renderer.getClearColor(new T.Color()),
      reset:renderer.info.autoReset,shadow:renderer.shadowMap.autoUpdate};
    try{
      renderer.autoClear=false;renderer.info.autoReset=false;renderer.shadowMap.autoUpdate=false;renderer.setClearColor(0,0);
      for(const target of [colour,surface]){renderer.setRenderTarget(target);renderer.clear(true,true,false);}
      picks.forEach(({source,record,size},index)=>{
        // Draw the plain model, without the instancing attributes of the stream.
        const plain=new T.BufferGeometry();
        for(const name of ['position','normal','uv','surface'])plain.setAttribute(name,record.geometry.attributes[name]);
        plain.setIndex(record.geometry.index);
        model.geometry=plain;
        uniforms.photo.value=record.map;uniforms.reach.value=size.reach;uniforms.profile.value=size.profile;
        flatUniforms.start.value.set(index%4*sheet,Math.floor(index/4)*sheet);
        [colour,surface].forEach((target,part)=>{
          uniforms.part.value=part;
          renderer.setRenderTarget(shot);renderer.clear(true,true,false);
          for(let v=0;v<across;v++)for(let u=0;u<across;u++){
            uniforms.cell.value.set(u,v);film.uniformsNeedUpdate=true;
            renderer.render(stage,camera);
          }
          target.viewport.set(index%4*sheet,Math.floor(index/4)*sheet,sheet,sheet);
          renderer.setRenderTarget(target);renderer.render(screen,camera);
          target.viewport.set(0,0,target.width,target.height);
        });
        // A shader that failed would leave an empty sheet, and every distant
        // tree would silently disappear.
        if(!index){
          const sample=new Uint8Array(4*sheet*sheet);
          renderer.readRenderTargetPixels(colour,0,0,sheet,sheet,sample);
          if(!sample.some((v,i)=>i%4===3&&v))throw new Error('the tree pictures came out empty');
        }
        plain.setIndex(null);for(const name of Object.keys(plain.attributes))plain.deleteAttribute(name);
      });
    }finally{
      renderer.setRenderTarget(was.target);renderer.autoClear=was.auto;renderer.setClearColor(was.colour,was.alpha);
      renderer.info.autoReset=was.reset;renderer.shadowMap.autoUpdate=was.shadow;
      shot.dispose();film.dispose();develop.dispose();triangle.dispose();
    }
    }
    const discard=()=>{colour.dispose();surface.dispose();renderer.domElement.removeEventListener('webglcontextrestored',photograph);};
    try{photograph();}catch(error){discard();throw error;}
    // Render targets come back empty when a phone reclaims the graphics context.
    renderer.domElement.addEventListener('webglcontextrestored',photograph);
    return {colour:colour.texture,surface:surface.texture,shape,forms,tile,dispose:discard};
  }

  function geometry(T){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
    g.setIndex([0,1,2,0,2,3]);
    return g;
  }

  function material(T,world,params,surveyGLSL,views,reach){
    const autumn=world.region==='dixville';
    const woods=window.aerieWoodland;
    return new T.ShaderMaterial({side:T.DoubleSide,userData:{crownLight:true},
      uniforms:{...params,branchRadius:{value:0},forestColour:{value:views.colour},forestSurface:{value:views.surface},
        forestShape:{value:views.shape},standSun:{value:world.sunMask||null}},
      vertexShader:surveyGLSL+woods.rangeGLSL+woods.standGLSL+viewGLSL+`
        uniform vec3 landscapeSun;uniform sampler2D standSun;uniform float branchRadius;uniform vec4 forestShape[8];
        attribute vec4 treeRoot,crownSize,standExposure,skyline;attribute vec3 solarLine;
        varying vec2 forestA,forestB,forestC;
        varying vec3 forestMix,forestTint;varying float forestSeed;
        varying vec4 forestStand;varying vec3 forestAxisX,forestAxisZ;varying float forestVisible,forestRange;
        flat varying vec2 forestCellA,forestCellB,forestCellC,forestPage;
        vec2 onView(vec2 cell,vec3 d,vec3 q,float ring){
          vec3 f=forestViewDir(cell),side,rise;forestViewAxes(f,side,rise);
          vec3 p=q-d*(dot(q,f)/max(.35,dot(d,f)));
          return vec2(dot(p,side),dot(p,rise))/ring*${margin};
        }
        void main(){
          float tall=crownSize.x,phase=treeRoot.w;
          int kind=int(crownSize.z+.5);
          vec4 form=forestShape[kind];
          forestVisible=woodlandWeight(treeRoot.xyz,${reach.toFixed(1)},step(.999,crownSize.w)*(1.-step(1.999,crownSize.w)));
          if(branchRadius>0.&&crownSize.w>=1.999)
            forestVisible*=smoothstep(.55,1.,distance(cameraPosition,treeRoot.xyz+vec3(0.,.57*tall,0.))/branchRadius);
          if(forestVisible<.02){gl_Position=vec4(2.,2.,2.,1.);return;}
          // The crown field allows for a wide clear border around older
          // pictures of these trees. A model fills its own outline.
          float needle=form.w;
          float wide=clamp(crownSize.y*mix(.86,.74,needle)/(2.*form.y),tall*.20,tall*1.55);
          float yaw=6.2831853*fract(phase*17.319);
          mat2 spin=mat2(cos(yaw),-sin(yaw),sin(yaw),cos(yaw));
          vec3 eye=cameraPosition-treeRoot.xyz;forestRange=length(eye-vec3(0.,.5*tall,0.));
          vec3 body=vec3(dot(eye.xz,spin[0])/wide,eye.y/tall,dot(eye.xz,spin[1])/wide);
          vec3 d=normalize(body-vec3(0.,.5,0.));
          vec3 side,rise;forestViewAxes(d,side,rise);
          vec3 q=(side*position.x+rise*position.y)*form.x;
          vec2 grid=clamp(forestViewCell(d),vec2(0.),vec2(${(across-1).toFixed(1)}-.001)),base=floor(grid),f=grid-base;
          forestCellA=base;forestCellB=base+(f.x>f.y?vec2(1.,0.):vec2(0.,1.));forestCellC=base+1.;
          forestMix=f.x>f.y?vec3(1.-f.x,f.x-f.y,f.y):vec3(1.-f.y,f.y-f.x,f.x);
          // Favour the closest picture, so a crown is not three faint ones.
          forestMix*=forestMix;forestMix/=forestMix.x+forestMix.y+forestMix.z;
          forestA=onView(forestCellA,d,q,form.x);forestB=onView(forestCellB,d,q,form.x);forestC=onView(forestCellC,d,q,form.x);
          forestPage=vec2(mod(float(kind),4.),floor(float(kind)/4.));
          // Normals follow the crown as it is squeezed.
          forestAxisX=vec3(spin[0].x,0.,spin[0].y)*tall/wide;forestAxisZ=vec3(spin[1].x,0.,spin[1].y)*tall/wide;
          vec3 p=q+vec3(0.,.5,0.);
          vec2 foot=spin*p.xz*wide;
          float sunlit=${world.sunMask?'texture2D(standSun,clamp(.5+vec2(treeRoot.x,-treeRoot.z)/'+(world.forestLightSpan||8000).toFixed(1)+',.001,.999)).r':'1.'};
          vec4 field=landscapeSurvey(landscapeUV(treeRoot.xz));
          sunlit*=clamp((field.a-.35)/.5,.12,1.);
          forestStand=vec4(sunlit,clamp(solarLine.y,0.,1.3),dot(skyline,vec4(.25))*1.5,needle);
          forestSeed=phase;
          float grove=standGrowth(treeRoot.xyz),own=fract(phase*9.81),other=fract(phase*31.7);
          // Neighbours share soil and age. Every tree still differs a little.
          float luma=dot(field.rgb,vec3(.24,.61,.15));
          vec3 regional=clamp((field.rgb+.05)/(luma+.05),vec3(.80),vec3(1.22));
          forestTint=regional*mix(vec3(.80,.90,1.02),vec3(1.12,1.07,.88),clamp(.7*grove+.45*(own-.35),0.,1.))*(.58+.72*other*other+.22*own);
          ${autumn?`
          if(needle<.5){
            vec3 fall=own<.30?vec3(1.62,.62,.20):own<.62?vec3(1.60,1.02,.26):own<.82?vec3(1.36,.42,.20):vec3(.92,1.02,.40);
            forestTint=-mix(fall,vec3(1.18,.92,.42),.30*grove)*(.76+.5*other);
          }`:''}
          gl_Position=projectionMatrix*viewMatrix*vec4(treeRoot.xyz+vec3(foot.x,p.y*tall-.12,foot.y),1.);
        }`,
      fragmentShader:`
        uniform sampler2D forestColour,forestSurface;
        uniform vec3 landscapeSun,landscapeBeam,landscapeSky,landscapeAir;
        varying vec2 forestA,forestB,forestC;
        varying vec3 forestMix,forestTint;varying float forestSeed;
        varying vec4 forestStand;varying vec3 forestAxisX,forestAxisZ;varying float forestVisible,forestRange;
        flat varying vec2 forestCellA,forestCellB,forestCellC,forestPage;
        vec2 forestSheet(vec2 cell,vec2 at){
          return (forestPage+(cell+.5+.5*clamp(at,vec2(-.985),vec2(.985)))/${across.toFixed(1)})/vec2(4.,2.);
        }
        void main(){
          vec2 a=forestSheet(forestCellA,forestA),b=forestSheet(forestCellB,forestB),c=forestSheet(forestCellC,forestC);
          vec2 ddx=dFdx(forestA)*.5/${across.toFixed(1)}/vec2(4.,2.),ddy=dFdy(forestA)*.5/${across.toFixed(1)}/vec2(4.,2.);
          vec3 inside=vec3(step(max(abs(forestA.x),abs(forestA.y)),.985),step(max(abs(forestB.x),abs(forestB.y)),.985),
                           step(max(abs(forestC.x),abs(forestC.y)),.985))*forestMix;
          vec4 leaf=textureGrad(forestColour,a,ddx,ddy)*inside.x+textureGrad(forestColour,b,ddx,ddy)*inside.y+textureGrad(forestColour,c,ddx,ddy)*inside.z;
          // Small mips average leaf and gap. Lower the cut to keep the crown's mass.
          float footprint=max(length(dFdx(forestA)),length(dFdy(forestA)))*${(views.tile/2).toFixed(1)};
          float cut=mix(.42,.30,smoothstep(1.,6.,footprint));
          float hide=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
          if(leaf.a<.12||forestVisible<hide)discard;
          vec4 body=(textureGrad(forestSurface,a,ddx,ddy)*inside.x+textureGrad(forestSurface,b,ddx,ddy)*inside.y+
                     textureGrad(forestSurface,c,ddx,ddy)*inside.z)/leaf.a;
          vec3 shown=clamp(leaf.rgb/leaf.a,0.,1.);
          vec2 level=body.xy*2.-1.;
          // A crown is a heap of boughs. The small pictures average them away, so
          // restore them as clumps fixed to this tree: gaps in the outline, and
          // lit shoulders over shaded hollows inside it.
          vec3 spot=vec3(level.x,body.z*2.2,level.y)*mix(vec3(4.6,4.2,4.6),vec3(3.6,9.5,3.6),forestStand.w)+forestSeed*vec3(41.,67.,23.);
          vec3 lump=sin(spot+1.7*sin(spot.zxy*1.31+.7));
          vec3 twig=spot*2.7+lump.yzx*1.4;
          vec3 sprig=sin(twig+1.5*sin(twig.yzx*1.17))*(1.-smoothstep(3.,8.,footprint));
          float heap=.40*(lump.x+lump.y+lump.z)+.26*(sprig.x+sprig.y+sprig.z);
          float rim=1.-smoothstep(.45,.97,leaf.a);
          if(leaf.a<cut+rim*.46*clamp(.12-heap,0.,1.))discard;
          vec3 n=normalize(vec3(level.x,sqrt(max(.02,1.-dot(level,level))),level.y));
          n=normalize(forestAxisX*n.x+vec3(0.,n.y,0.)+forestAxisZ*n.z);
          n=normalize(n+.34*lump+.26*sprig);
          float tallness=body.z,open=max(body.w,.10)*clamp(.80+.62*heap,.16,1.45),needle=forestStand.w;
          vec3 base=pow(shown,vec3(2.2));
          float value=dot(base,vec3(.24,.61,.15));
          float green=smoothstep(0.,.08,body.w);
          // The scans were lit by a warm sky. Living needles reflect about four
          // per cent of green light and broad leaves about seven.
          vec3 living=mix(vec3(.62,1.17,.38),vec3(.71,1.13,.68),needle)*value*mix(.50,.50,needle);
          base=mix(base*.62,mix(base*.50,living,.76)*abs(forestTint),green);
          ${autumn?'if(forestTint.x<0.)base=mix(base,value*1.35*-forestTint,.25+.75*green);':''}
          // Shade from the neighbours falls below their line across the crown.
          float above=smoothstep(forestStand.y-.10,forestStand.y+.14,tallness);
          float sky=(.12+.88*open)*(.36+.64*(.5+.5*n.y))*mix(1.,smoothstep(-.1,.85,tallness),clamp(forestStand.z,0.,.85));
          float facing=dot(n,landscapeSun);
          float direct=forestStand.x*above*(.04+.96*open*open)*smoothstep(-.08,.96,facing);
          float cloud=1.,gap=0.;
          #ifdef AERIE_CLOUD_SHADE
          cloud=1.-.89*smoothstep(0.,.64,AERIE_CLOUD_SHADE);gap=smoothstep(0.,.45,-AERIE_CLOUD_SHADE);
          #endif
          vec3 beam=landscapeBeam*cloud*(1.+vec3(.95,.72,.45)*gap);
          vec3 lit=base*(landscapeSky*sky*1.15+beam*direct*1.30);
          lit+=base*landscapeSky*.05;
          lit=mix(lit,landscapeAir,${world.region==='surry'?'0.':'.47*(1.-exp(-forestRange*.000071))'});
          gl_FragColor=vec4(lit,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`});
  }
  return {bake,geometry,material};
})();
