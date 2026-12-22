// Two contoured skins enclose each body. Wings and tail deform in body space,
// before the instance's bank, pitch, heading and world translation are applied.
window.makeWildlifeModels=function(T,scene,region){
  const textures={};
  for(const kind of ['birds','fish']){
    const tex=new T.TextureLoader().load('fauna-'+kind+'.webp');
    tex.anisotropy=8;textures[kind]=tex;
  }
  // Open-wing plates, upper and under surface for each plumage pattern, in the
  // order written by tools/fauna/build_wing_plates.py.
  const PLATES=('goose mallard mallard-hen black-duck wood-duck merganser eider eider-hen shelduck loon guillemot '+
    'cormorant common-gull california-gull kittiwake black-backed-gull tern shearwater raven heron condor griffon '+
    'bearded-vulture osprey hawk peregrine owl grouse ptarmigan turkey plover oystercatcher brown grey nutcracker '+
    'jay bluebird kingfisher woodpecker tanager olive swallow kea').split(' ');
  const plates=new T.TextureLoader().load('fauna-wings.webp');plates.anisotropy=4;
  // Planform: wing aspect ratio, sweep of the hand, upturned tip feathers,
  // half width of the spread tail (body lengths) and how far the neck folds.
  const FORMS={fowl:[8.5,.20,0,.09],gull:[9.5,.25,0,.11],tern:[11.5,.28,0,.11],shear:[12.5,.20,0,.07],
    broad:[6.3,.06,.08,.17],heron:[6,.08,.02,.06,.16],raven:[6.2,.10,.03,.13],falcon:[7.5,.24,0,.12],
    game:[4.8,.07,0,.17],shore:[8,.24,0,.09],small:[5.4,.14,0,.10],swallow:[7.2,.30,0,.10],owl:[5.5,.05,0,.13]};
  const PLUMAGE={},TINT={cardinal:[1.5,.40,.32],apapane:[1.45,.34,.30],shama:[.40,.38,.42],tui:[.40,.46,.52]};
  for(const [form,list] of Object.entries({
    // species, or species:plate where the plate is shared
    fowl:'goose young-goose:goose nene:goose mallard mallard-hen black-duck wood-duck merganser eider eider-hen '+
      'shelduck shelduck-hen:shelduck loon black-guillemot:guillemot double-crested-cormorant:cormorant european-shag:cormorant',
    gull:'common-gull california-gull kittiwake great-black-backed-gull:black-backed-gull',
    tern:'tern',shear:'shearwater',heron:'heron',falcon:'peregrine',owl:'barred-owl:owl poorwill:owl',
    broad:'california-condor:condor griffon-vulture:griffon bearded-vulture osprey broad-winged-hawk:hawk',
    raven:'raven chough:raven kea',game:'ruffed-grouse:grouse spruce-grouse:grouse rock-ptarmigan:ptarmigan wild-turkey:turkey',
    shore:'plover killdeer:plover oystercatcher',swallow:'cliff-swallow:swallow',
    small:'thrush:brown robin:brown canyon-wren:brown rock-wren:brown dunnock:brown accentor:brown pipit:brown '+
      'fantail:brown cardinal:brown apapane:brown dipper:grey mountain-chickadee:grey chickadee:grey nuthatch:grey '+
      'junco:grey tomtit:grey wagtail:grey shama:grey tui:grey nutcracker jay bluebird kingfisher tanager '+
      'kinglet:olive vireo:olive bellbird:olive hairy-woodpecker:woodpecker black-backed-woodpecker:woodpecker '+
      'acorn-woodpecker:woodpecker'
  }))for(const item of list.split(' ')){const [key,plate]=item.split(':');PLUMAGE[key]=[plate||key,form];}
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const batches=new Map(),group=new T.Group(),transform=new T.Object3D();
  group.name='Regional wildlife';scene.add(group);
  // The unlit plates and side pictures follow the scene's sun and sky.
  const sunDir={value:new T.Vector3(.45,.65,.6).normalize()};
  const sunTint={value:new T.Color(1,.93,.84)},skyTint={value:new T.Color(.95,.97,1)};
  const tone=new T.Color(),white=new T.Color(1,1,1);
  function readLight(){
    const sun=scene.children.find(o=>o.isDirectionalLight),sky=scene.children.find(o=>o.isHemisphereLight);
    if(sun){
      sunDir.value.copy(sun.position).sub(sun.target.position).normalize();
      tone.copy(sun.color).convertLinearToSRGB();
      sunTint.value.copy(white).lerp(tone,.5).multiplyScalar(clamp(sun.intensity/2.1,.35,1.1));
    }
    if(sky){
      tone.copy(sky.color).multiplyScalar(1/Math.max(sky.color.r,sky.color.g,sky.color.b,1e-3)).convertLinearToSRGB();
      skyTint.value.copy(white).lerp(tone,.4);
    }
  }
  // A pair of spreading capillary ridges follows each paddling bird.
  const wakeGeo=new T.PlaneGeometry(1,1);
  wakeGeo.rotateX(-Math.PI/2);
  const wakeFlow=new T.InstancedBufferAttribute(new Float32Array(180*2),2).setUsage(T.DynamicDrawUsage);
  wakeGeo.setAttribute('duckWakeFlow',wakeFlow);
  const wakePackets=[]; let wakeTime=0;
  const wakes=new T.InstancedMesh(wakeGeo,new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{clock:{value:0}},
    vertexShader:`attribute vec2 duckWakeFlow;varying vec2 local,pulse;void main(){local=uv;pulse=duckWakeFlow;
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 local,pulse;uniform float clock;void main(){
      float d=1.-local.x,side=abs(local.y-.5);
      if(pulse.x<0.){
        float oldRidge=side-.035-d*(.24+.016*sin(18.*d-clock*3.));
        float oldLight=1.-smoothstep(.002,.026,abs(oldRidge));
        float oldShadow=1.-smoothstep(.002,.020,abs(oldRidge+.031));
        float oldAlpha=(oldLight*.25+oldShadow*.12)*smoothstep(.0,.17,d)*(1.-smoothstep(.5,1.,d));
        gl_FragColor=vec4(mix(vec3(.13,.24,.25),vec3(.78,.83,.79),oldLight),oldAlpha);
        return;
      }
      float ridge=side-.035-d*(.19+.015*sin(18.*d-pulse.x*3.));
      float light=1.-smoothstep(.002,.026,abs(ridge));
      float shadow=1.-smoothstep(.002,.020,abs(ridge+.031));
      float life=smoothstep(.00,.12,pulse.x)*(1.-smoothstep(.20,1.,pulse.x));
      float broken=.64+.36*smoothstep(-.46,.79,sin(18.*d+4.*pulse.x+7.*local.y));
      float a=(light*.20+shadow*.15)*smoothstep(.0,.19,d)*(1.-smoothstep(.50,1.,d))*life*pulse.y*broken;
      gl_FragColor=vec4(mix(vec3(.13,.24,.25),vec3(.43,.53,.54),light),a);}`
  }),180);
  wakes.name='Paddling wakes';wakes.count=0;wakes.renderOrder=6;wakes.frustumCulled=false;group.add(wakes);
  const vertex=`
    attribute vec3 anatomy;attribute vec4 pose;
    uniform float isFish,soar,legScale,neckFold;uniform vec2 hip;uniform vec4 posture,neck;
    varying vec2 st;varying vec3 photo,plate,worldNormal,eyeRay;varying float shade,submerged,incidence,scaleFlash,waterline;
    mat2 turn(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
    void main(){
      vec3 p=position,n=normal;float phase=pose.x,effort=pose.y,mode=pose.z;
      float u=anatomy.x,v=anatomy.y,wing=anatomy.z;
      plate=vec3(0.);shade=1.;
      if(isFish>.5){
        float tail=smoothstep(.27,1.,u);
        p.z+=sin(phase-5.4*u)*(.034+.105*effort)*tail*tail;
        p.z+=.008*sin(phase-2.8*u)*tail;p.y+=.009*tail*cos(phase-5.4*u);
        shade=.85+.15*max(0.,normal.y)+.055*normal.z;
      }else if(wing>1.5){
        // Tail fan: built level, shown only on the wing.
        if(mode<.5)p=vec3(posture.xy,0.);else p.y+=.006*sin(phase*.5);
        n=vec3(0.,1.,0.);plate.z=.4;
      }else if(abs(wing)>.0005&&wing>-1.5){
        float span=abs(wing),side=sign(wing);
        float beat=sin(phase-span*.78),fold=max(0.,cos(phase-span*.7));
        float flap=beat*(.26+.70*effort)-.09+span*.12;
        p.y+=abs(p.z)*sin(flap)+soar*span*span*span*span;p.z*=cos(flap)*(1.-.22*fold*effort*span);
        p.x-=.14*span*span*fold*effort;
        n=vec3(0.,cos(flap),-side*sin(flap));plate=vec3(span,uv.y,1.);
        if(mode<.5)p=vec3(posture.xy,side*.02);
      }else{
        float head=1.-smoothstep(.13,.43,u),feet=smoothstep(.68,.96,v);
        if(mode>.5){
          // Standing and perched side pictures level out on the wing: the
          // neck reaches ahead (a heron folds it), the legs trail or tuck.
          vec2 q=p.xy-neck.xy,axis=vec2(cos(neck.z),sin(neck.z));
          // A negative reach marks a head on top of an upright body (the
          // owl): all of it turns, not only what lies ahead of the neck.
          float reach=abs(neck.w),ahead=neck.w<0.?1.:smoothstep(-.09,.03,q.x);
          float bend=smoothstep(.05,.75,dot(q,axis)/reach)*ahead*(1.-smoothstep(posture.w-.04,posture.w,v));
          // The head goes forward and down, and is counter-turned so that the
          // bill is still level once the body has been.
          vec2 carried=turn(min(0.,.14+posture.z-neck.z)*.85)*axis*reach*(1.-neckFold);
          p.xy+=(carried-axis*reach)*bend;
          vec2 skull=neck.xy+carried;
          float nod=smoothstep(.5,.9,dot(q,axis)/reach)*step(.001,bend)*posture.z;
          p.xy=skull+turn(nod)*(p.xy-skull);n.xy=turn(nod)*n.xy;
          p.xy=posture.xy+turn(-posture.z)*(p.xy-posture.xy);n.xy=turn(-posture.z)*n.xy;
          if(wing<-1.5){
            vec2 socket=posture.xy+turn(-posture.z)*(hip-posture.xy);
            float drop=max(0.,hip.y-position.y);
            // the leg's width becomes its depth once it lies along the tail
            p.xy=socket+vec2(-drop*legScale,.04-drop*.08+(position.x-hip.x)*.3);
          }
        }else{
          p.y+=head*(.011*sin(phase*.49)+.016*max(0.,-mode));
          p.z+=head*.018*sin(phase*.31);
          if(mode>-.5)p.x+=feet*.039*sin(phase+6.*u);
        }
      }
      vec4 wp=modelMatrix*instanceMatrix*vec4(p,1.);
      vec4 clip=projectionMatrix*viewMatrix*wp;
      vec3 ray=normalize(cameraPosition-wp.xyz);
      worldNormal=normalize(mat3(modelMatrix*instanceMatrix)*n);eyeRay=ray;
      incidence=clamp(ray.y,0.,1.);submerged=0.;scaleFlash=0.;
      // Swimmers are cut at their own water level, so no legs show above it.
      waterline=isFish<.5&&mode<-.75&&mode>-1.25?wp.y-pose.w:1.;
      if(isFish>.5){
        submerged=max(.01,pose.w-wp.y);
        vec3 bodyNormal=normalize(mat3(modelMatrix*instanceMatrix)*normal);
        vec3 halfLight=normalize(ray+normalize(vec3(-.4,.83,.34)));
        scaleFlash=pow(max(dot(bodyNormal,halfLight),0.),7.);

        // Project apparent depth through the interface. The ray preserves
        // shoreline and eagle occlusion even on lakes with opaque reflections.
        if(ray.y>.015&&cameraPosition.y>pose.w){
          vec3 hit=wp.xyz+ray*((submerged+.055)/ray.y);
          vec4 surfaceClip=projectionMatrix*viewMatrix*vec4(hit,1.);
          if(surfaceClip.w>.1)clip.z=surfaceClip.z/surfaceClip.w*clip.w;
        }
      }
      st=uv;gl_Position=clip;
      photo=vec3(u,v,mode>.5&&(abs(wing)<.0005||wing<-1.5)?1.:0.);
    }`;
  const fragment=`
    uniform sampler2D atlas,plates;uniform float isFish;uniform vec2 feet;uniform vec4 cell;uniform vec3 tint,sunDir,sunTint,skyTint;
    varying vec2 st;varying vec3 photo,plate,worldNormal,eyeRay;varying float shade,submerged,incidence,scaleFlash,waterline;
    void main(){
      vec3 eye=normalize(eyeRay),n=normalize(worldNormal);
      bool wing=plate.z>.7;
      // The plate pair holds the upper surface and, beside it, the underside.
      float under=wing&&dot(n,eye)<0.?1.:0.;
      vec2 feather=vec2(cell.x+cell.z*(under+clamp(plate.x,.006,.994)),1.-cell.y-cell.w*clamp(plate.y,.015,.985));
      vec4 skin=texture2D(atlas,st),vane=texture2D(plates,feather);
      if(wing){if(vane.a<.5)discard;skin=vec4(vane.rgb*tint,1.);}
      else if(skin.a<.36||waterline<-.002||(photo.z>.99&&photo.y>feet.y&&abs(photo.x-feet.x)<.26))discard;
      vec3 color=skin.rgb*shade;float alpha=1.;
      if(isFish>.5){float path=submerged/max(.22,incidence);
        float transmission=exp(-.35*path);
        color=mix(vec3(.13,.30,.29),color+vec3(.29,.32,.33)*scaleFlash,transmission);
        float fresnel=.025+.975*pow(1.-incidence,5.);
        alpha=(1.-fresnel)*(.76+.22*transmission)*smoothstep(.018,.16,incidence);
      }else{
        if(plate.z>.2&&dot(n,eye)<0.)n=-n;
        float behind=pow(max(-dot(eye,sunDir),0.),3.),edge=1.-abs(dot(n,eye));
        vec3 light=skyTint*mix(.54,.74,.5+.5*n.y)+sunTint*(.52*clamp((dot(n,sunDir)+.2)/1.2,0.,1.));
        // Sun from behind glows through flight feathers and rims the body.
        light+=sunTint*behind*(wing?.20:.38*edge*edge);
        color*=light*mix(.78,1.,smoothstep(-.004,.018,waterline));
      }
      gl_FragColor=vec4(color*${region==='acadia'?'vec3(.32,.42,.57)':'vec3(1.)'},alpha);}`;
  // Body axis, belly line, feet, head and tail, read from the baked relief.
  function survey(depth,aspect){
    const cells=[];let max=0;
    const half=(i,j)=>i<0||j<0||i>24||j>15?0:depth.charCodeAt(j*98+i*2);
    for(let j=0;j<16;j++)for(let i=0;i<25;i++){
      const d=half(i,j);if(!d)continue;
      max=Math.max(max,d);cells.push({x:.5-i/24,y:(.5-j/15)*aspect,u:i/24,v:j/15,d});
    }
    const core=cells.filter(c=>c.d>.45*max);
    let sum=0,x=0,y=0;for(const c of core){sum+=c.d;x+=c.x*c.d;y+=c.y*c.d;}x/=sum;y/=sum;
    let xx=0,yy=0,xy=0,front=-1;
    for(const c of core){const dx=c.x-x,dy=c.y-y;xx+=c.d*dx*dx;yy+=c.d*dy*dy;xy+=c.d*dx*dy;front=Math.max(front,c.x);}
    // A side picture far taller than wide shows a bird standing bolt upright.
    const upright=aspect>1.2;
    let axis=.5*Math.atan2(2*xy,xx-yy);if(axis<-1)axis+=Math.PI;axis=upright?1.45:clamp(axis,0,1.25);
    // A perched songbird's tail hangs flatter than its back; levelling the
    // back all the way would cock the tail up in flight.
    if(!upright&&axis>.6)axis=.6+(axis-.6)*.35;
    let thick=0;for(const c of core)thick=Math.max(thick,(c.y-y)*Math.cos(axis)-(c.x-x)*Math.sin(axis));
    // Feet are the lowest thing between breast and tail; the legs begin where
    // the solid body ends above them.
    const feet=cells.filter(c=>c.v>.86&&c.u>.2&&c.u<.72);
    const hip=feet.length?feet.reduce((s,c)=>s+c.u,0)/feet.length:.5;
    const solid=.3*max,mid=Math.round(clamp(.5-y/aspect,0,1)*15),ends=[];
    for(let i=Math.round(hip*24)-2;i<=Math.round(hip*24)+2;i++){
      if(half(i,mid)<solid)continue;
      let j=mid;while(j<15&&half(i,j+1)>=solid)j++;
      ends.push((j+.5)/15);
    }
    ends.sort((a,b)=>a-b);
    const belly=ends.length?ends[ends.length>>1]:1;
    const xmax=cells.reduce((s,c)=>Math.max(s,c.x),-9),xmin=cells.reduce((s,c)=>Math.min(s,c.x),9);
    const mean=(list,key,fallback)=>list.length?list.reduce((s,c)=>s+c[key],0)/list.length:fallback;
    const snout=cells.filter(c=>c.x>xmax-.14&&c.y>y-.05);
    const base=[front-.07,y+.45*thick],head=[mean(snout,'x',front),mean(snout,'y',y)];
    const ymin=cells.reduce((s,c)=>Math.min(s,c.y),9);
    const tip=cells.filter(c=>upright?c.y<ymin+.14:c.x<xmin+.07),root=cells.filter(c=>Math.abs(c.x-(xmin+.1))<.03);
    const c=Math.cos(axis),s=Math.sin(axis),tx=mean(tip,'x',xmin)-x,ty=mean(tip,'y',y)-y;
    let ridge=y;
    for(const p of cells){
      const dx=p.x-x,dy=p.y-y;
      if(Math.abs(c*dx+s*dy)<.09)ridge=Math.max(ridge,y-s*dx+c*dy);
    }
    return {x,y,axis,belly,solid,upright,hip:[.5-hip,(.5-belly)*aspect],
      neck:upright?[x,y+.02*aspect,Math.PI/2,-.4]:
        [base[0],base[1],Math.atan2(head[1]-base[1],head[0]-base[0]),Math.max(.08,Math.hypot(head[0]-base[0],head[1]-base[1]))],
      // tail end after levelling, and the picture's tail feathers
      tail:[x+c*tx+s*ty,y-s*tx+c*ty],
      tailU:upright?mean(tip,'u',.5)+.1:mean(tip,'u',1),tailV:upright?mean(tip,'v',.9)-.08:mean(root,'v',mean(tip,'v',.5)),
      back:y+Math.min(.11,.6*(ridge-y))};
  }
  function batchFor(key){
    if(batches.has(key))return batches.get(key);
    const [kind,aspect,rect,encoded,skinFile]=window.faunaShapes[key],fish=kind==='fish';
    const skin=skinFile?new T.TextureLoader().load(skinFile):textures[kind];
    if(skinFile)skin.anisotropy=8;
    const depth=atob(encoded),pos=[],uv=[],anatomy=[],indices=[];
    const [left,top,width,height]=rect;
    function vertexAt(x,y,z,u,v,wing=0){
      pos.push(x,y,z);uv.push(left+u*width,1-top-v*height);anatomy.push(u,v,wing);return pos.length/3-1;
    }
    const size=window.aerieFauna.sizes[key.replace(/-hen$/,'')]||window.aerieFauna.sizes[key==='young-goose'?'goose':''];
    const bird=!fish&&!!size,body=bird?survey(depth,aspect):null;
    // 0 on the body, -2 on a leg: below the breast, thin, and above the foot.
    function legAt(u,v,d){
      if(!bird||body.upright||v<body.belly+.015||d*255>=body.solid)return 0;
      const x=.5-u,y=(.5-v)*aspect;
      return Math.abs(x-body.hip[0])<.1+.65*Math.max(0,body.hip[1]-y)?-2:0;
    }
    // An upright bird's picture is its narrow way, so it is nearly as deep as wide.
    const nx=24,ny=15,thickness=fish?Math.min(.106,aspect*.32):body?.upright?.3:Math.min(.17,aspect*.30);
    // Vertices outside the outline slide along a mesh edge onto it, where
    // both skins have no thickness: the body closes from above and ahead.
    const byte=(x,y)=>depth.charCodeAt(y*49+x);
    function fit(i,j){
      const d=byte(i*2,j*2);
      if(d)return [i/nx,j/ny,d/255];
      let move=null,near=2;
      for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1],[1,-1],[-1,1]]){
        const k=i+a,l=j+b;
        if(k<0||l<0||k>nx||l>ny||!byte(k*2,l*2))continue;
        const mark=byte(i*2+a,j*2+b);if(!mark)continue;
        // the mark counts from the edge's left (or upper) vertex
        const t=(mark-1)/254,away=(a||b)>0?t:1-t;
        if(away<near){near=away;move=[a,b];}
      }
      return move?[(i+move[0]*near)/nx,(j+move[1]*near)/ny,0]:[i/nx,j/ny,0];
    }
    for(const side of [1,-1]){
      const base=pos.length/3;
      for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
        const [u,v,d]=fit(i,j);
        vertexAt(.5-u,(.5-v)*aspect,side*thickness*d,u,v,legAt(u,v,d));
        if(i&&j){const a=base+j*(nx+1)+i,b=a-nx-1;
          if(side>0)indices.push(a,a-1,b,b,a-1,b-1);else indices.push(b,a-1,a,b-1,a-1,b);}
      }
    }
    const bodyVertices=pos.length/3;
    const [plateName,formName]=PLUMAGE[key]||['brown','small'];
    const form=FORMS[formName];
    if(bird){
      const [ratio,sweep,,fan]=form,span=size[1]/size[0]*.5,chord=2*span/ratio*1.17;
      const rootX=body.x+.03+chord*.45;
      for(const side of [1,-1]){
        const base=pos.length/3;
        for(let i=0;i<=12;i++){
          const f=i/12,out=Math.max(0,f-.42)/.58;
          const leading=rootX+chord*.20*Math.min(1,f/.42)-sweep*span*Math.pow(out,1.5);
          const deep=chord*(1.12-.20*f+.16*Math.pow(1-f,4));
          for(const [edge,x,y] of [[0,leading,.022],[1,leading-deep,-.006]]){
            pos.push(x,body.back+y*(1-f),side*(.03+span*f));uv.push(f,edge);
            anatomy.push(.5-x,.5,side*(.001+.999*f));
          }
          if(i){const a=base+2*i;indices.push(a-2,a-1,a,a,a-1,a+1);}
        }
      }
      // A spread tail behind the levelled body, textured from its own tail.
      const [tx,ty]=body.tail,forked=formName==='tern'||formName==='swallow';
      const tailAt=(x,z,u,v)=>{const i=vertexAt(x,ty,z,u,v);anatomy[i*3+2]=2;return i;};
      const apex=tailAt(tx+.19,0,body.tailU-.13,body.tailV),first=apex+1;
      for(let k=-2;k<=2;k++){
        const off=Math.abs(k)/2;
        tailAt(tx+(forked?.04-.14*off:-.06+.04*off*off),fan*k/2,body.tailU-.035,body.tailV+.012*k);
        if(k>-2)indices.push(apex,first+k+1,first+k+2);
      }
    }
    const geometry=new T.BufferGeometry();
    for(const [name,values,n] of [['position',pos,3],['uv',uv,2],['anatomy',anatomy,3]])geometry.setAttribute(name,new T.Float32BufferAttribute(values,n));
    geometry.setIndex(indices);geometry.computeVertexNormals();
    // Collapsed cells outside the outline leave some vertices without a face.
    const normals=geometry.attributes.normal;
    for(let i=0;i<bodyVertices;i++){
      if(Math.hypot(normals.getX(i),normals.getY(i),normals.getZ(i))<.5)normals.setXYZ(i,0,0,i<bodyVertices/2?1:-1);
    }
    const index=Math.max(0,PLATES.indexOf(plateName)),across=1280,down=616;
    const [,,soar=0,,neckFold=0]=form;
    const material=new T.ShaderMaterial({
      uniforms:{atlas:{value:skin},plates:{value:plates},isFish:{value:fish?1:0},sunDir,sunTint,skyTint,
        tint:{value:new T.Vector3(...(TINT[key]||[1,1,1]))},
        cell:{value:new T.Vector4((index%4)*320/across,Math.floor(index/4)*56/down,160/across,56/down)},
        posture:{value:new T.Vector4(...(bird?[body.x,body.y,body.axis,body.belly]:[0,0,0,1]))},
        hip:{value:new T.Vector2(...(bird?body.hip:[0,0]))},
        neck:{value:new T.Vector4(...(bird?body.neck:[0,0,0,1]))},
        soar:{value:soar},neckFold:{value:neckFold},legScale:{value:formName==='heron'?1.7:.55},
        // Flying birds other than herons draw their feet up into the belly feathers.
        feet:{value:new T.Vector2(...(bird&&formName!=='heron'?[.5-body.hip[0],body.belly+.07]:[0,9]))}},
      vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide,transparent:fish,depthWrite:!fish});
    const capacity=320,mesh=new T.InstancedMesh(geometry,material,capacity);
    mesh.name=key;mesh.frustumCulled=false;mesh.count=0;mesh.renderOrder=fish?5:0;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const pose=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('pose',pose);group.add(mesh);
    const batch={mesh,pose};batches.set(key,batch);return batch;
  }
  function draw(a){
    if(a.mode===-1&&a.behavior==='paddling'&&!a.floatContact&&wakes.count<180){
      const length=2.9*a.length;
      transform.position.set(a.x-Math.cos(a.heading)*length*.55,a.level+.024,a.z-Math.sin(a.heading)*length*.55);
      transform.rotation.set(0,-a.heading,0);transform.scale.set(length,1,length*.70);transform.updateMatrix();
      wakeFlow.setXY(wakes.count,-1,1);wakes.setMatrixAt(wakes.count++,transform.matrix);
    }
    if(a.emitDuckWake&&a.floatContact&&wakePackets.length<180){
      const c=Math.cos(a.heading),q=Math.sin(a.heading),l=a.length;
      const x=a.x-c*l*.80,z=a.z-q*l*.80,water=a.duckWakeWet;
      if([[-.61,-.23],[-.61,.23],[.61,-.23],[.61,.23],[0,0]].every(([d,w])=>
        Number.isFinite(water(x+l*(c*d-q*w),z+l*(q*d+c*w),wakeTime)))){
        wakePackets.push({x,z,l,heading:a.heading,water,t:wakeTime,gain:Math.min(.90,a.floatContact.speed/.47)});
      }
      a.emitDuckWake=false;
    }
    const {mesh,pose}=batchFor(a.skin),i=mesh.count;
    if(i>=pose.count)return false;
    transform.position.set(a.x,a.y,a.z);transform.rotation.set(a.bank||0,-a.heading,a.pitch||0,'YXZ');
    transform.scale.setScalar(a.length);transform.updateMatrix();mesh.setMatrixAt(i,transform.matrix);
    pose.setXYZW(i,a.phase,a.effort,a.mode,a.level||0);mesh.count++;return true;
  }
  return {begin(t){readLight();wakeTime=t;wakes.count=0;wakes.material.uniforms.clock.value=t;for(const {mesh} of batches.values())mesh.count=0;},draw,
    end(){for(let i=wakePackets.length-1;i>=0;i--){
      const p=wakePackets[i],age=(wakeTime-p.t)/1.25;
      if(age<0||age>=1){wakePackets.splice(i,1);continue;}
      const level=p.water(p.x,p.z,wakeTime);if(wakes.count>=180||!Number.isFinite(level))continue;
      transform.position.set(p.x,level+.012,p.z);
      transform.rotation.set(0,-p.heading,0);transform.scale.set(p.l*(1.22+.37*age),1,p.l*(.46+.34*age));
      transform.updateMatrix();wakeFlow.setXY(wakes.count,age,p.gain);
      wakes.setMatrixAt(wakes.count++,transform.matrix);
    }wakeFlow.needsUpdate=true;wakes.instanceMatrix.needsUpdate=true;for(const {mesh,pose} of batches.values()){mesh.visible=mesh.count>0;mesh.instanceMatrix.needsUpdate=true;pose.needsUpdate=true;}}};
};

// A shallow tail stroke releases a wave packet at a fixed point on the water.
// The steep face reflects sky while the trough shows the darker water beneath.
window.makeFishRipples=function(T,scene,world,waterAt){
  const capacity=96,packets=new Array(capacity);
  let next=0,previousTime=-1;
  const geometry=new T.PlaneGeometry(2,2);
  geometry.rotateX(-Math.PI/2);
  const flow=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('flow',flow);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.FrontSide,
    uniforms:{sky:{value:world.skyTexture},sun:{value:world.sunDirection||new T.Vector3(-.4,.6,.5)}},
    vertexShader:`attribute vec4 flow;varying vec4 pulse;varying vec2 point;varying vec3 positionW;
      void main(){pulse=flow;point=uv*2.-1.;vec4 wp=modelMatrix*instanceMatrix*vec4(position,1.);
        positionW=wp.xyz;gl_Position=projectionMatrix*viewMatrix*wp;}`,
    fragmentShader:`uniform sampler2D sky;uniform vec3 sun;varying vec4 pulse;varying vec2 point;varying vec3 positionW;
      void main(){
        float age=pulse.x,seed=pulse.y,amplitude=pulse.z,angle=pulse.w;
        float radius=length(point);if(radius>=1.)discard;
        float theta=atan(point.y,point.x);
        // Two asymmetric lobes curl away from the tail and flatten into rings.
        float phase=theta+seed+2.3*radius-2.5*age;
        float r=radius*(1.+.10*sin(phase*2.)+.048*sin(3.*phase));
        float front=.095+.81*age;
        float spread=.15+.12*age;
        float delta=r-front;
        float packet=exp(-delta*delta/(spread*spread));
        float k=53.-7.*age;
        float band=k*delta+1.35*sin(phase)*exp(-3.*age)+.36*sin(5.*phase+7.*radius);
        float tilt=sin(band)*packet;
        float fade=smoothstep(0.,.065,age)*(1.-smoothstep(.47,1.,age))*(1.-smoothstep(.86,1.,radius));
        vec2 outward=normalize(point+vec2(.0001));
        outward+=vec2(-outward.y,outward.x)*.23*cos(phase);
        vec2 slope=vec2(cos(angle)*outward.x+sin(angle)*outward.y,sin(angle)*outward.x-cos(angle)*outward.y);
        vec3 v=normalize(cameraPosition-positionW),n=normalize(vec3(-slope.x*tilt*.33,1.,-slope.y*tilt*.33));
        vec3 reflected=reflect(-v,n);
        vec3 skyColor=texture2D(sky,vec2(.5+atan(reflected.z,reflected.x)/6.283185,
          .5+asin(clamp(reflected.y,-1.,1.))/3.141593)).rgb;
        float facing=dot(slope,normalize(v.xz+vec2(.0001)));
        float crest=clamp(.5+.5*tilt*facing,0.,1.);
        float arc=.40+.60*smoothstep(-.58,.72,cos(phase)+.31*sin(3.*theta+seed));
        vec3 water=mix(vec3(.055,.15,.155),skyColor*.8+vec3(.15,.17,.17),crest);
        water+=vec3(1.,.84,.59)*.48*pow(max(dot(n,normalize(v+sun)),0.),32.);
        float aa=1.-smoothstep(.06,.23,fwidth(radius));
        float alpha=amplitude*fade*packet*abs(tilt)*aa*arc*(.40+.22*crest);
        if(alpha<.009)discard;
        gl_FragColor=vec4(water,alpha);
      }`
  });
  const masks=window.aerieWaterOpacity?.bind(T,['wildlife_fish']);
  if(masks){
    Object.assign(material.uniforms,masks.uniforms);
    material.fragmentShader=masks.shader+'\n'+material.fragmentShader.replace('if(alpha<.009)discard;',`
      vec2 local=point*.47+.5;
      local.x-=.12*age;
      vec2 thinFilm=waCell(local,${masks.choices.wildlife_fish},fract(seed*.53));
      alpha*=.65+.67*thinFilm.x;
      if(alpha<.009)discard;`);
  }
  const mesh=new T.InstancedMesh(geometry,material,capacity);
  mesh.name='Fish surface swirls';mesh.frustumCulled=false;mesh.count=0;mesh.renderOrder=6;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(mesh);
  const tangent=new T.Vector3(),normal=new T.Vector3(),across=new T.Vector3();
  const scale=new T.Vector3();
  function fitWater(basis,x,z,angle,radius,t,level){
    const c=Math.cos(angle),s=Math.sin(angle);
    const forward=waterAt(x+radius*c,z+radius*s,t),side=waterAt(x-radius*s,z+radius*c,t);
    if(!Number.isFinite(level)||!Number.isFinite(forward)||!Number.isFinite(side))return false;
    const fx=(forward-level)/radius,fz=(side-level)/radius;
    if(Math.abs(fx)+Math.abs(fz)>.65)return false;
    tangent.set(c,fx,s).normalize();across.set(-s,fz,c).normalize();
    normal.crossVectors(across,tangent).normalize();across.crossVectors(tangent,normal).normalize();
    basis.makeBasis(tangent,normal,across).scale(scale.set(radius,1,radius*.85)).setPosition(x,level+.025,z);
    return true;
  }
  function emit(fish,t,strength){
    const c=Math.cos(fish.heading),s=Math.sin(fish.heading);
    const x=fish.x-c*fish.length*.34,z=fish.z-s*fish.length*.34,level=waterAt(x,z,t);
    if(!Number.isFinite(level))return;
    let radius=Math.min(1.8,fish.length*(2+strength*.76));
    // Fit the entire footprint to wet terrain, including narrow streams.
    for(let pass=0;pass<3;pass++){
      let fits=true;
      for(let i=0;i<8;i++){
        const a=i*Math.PI/4;
        if(!Number.isFinite(waterAt(x+radius*Math.cos(a),z+radius*Math.sin(a)))){fits=false;break;}
      }
      if(fits)break;
      radius*=.53;
      if(pass===2)return;
    }
    const basis=new T.Matrix4();
    if(!fitWater(basis,x,z,fish.heading,radius,t,level))return;
    packets[next]={basis,t,life:1.55+radius*.72,seed:fish.seed,strength,heading:fish.heading,
      moving:!!world.acadiaLights?.seaSurface,radius};
    next=(next+1)%capacity;
  }
  function update(player,t){
    if(t<previousTime)packets.fill(null);
    previousTime=t;mesh.count=0;
    for(let i=0;i<capacity;i++){
      const p=packets[i];if(!p)continue;
      const age=(t-p.t)/p.life;
      if(age>=1||age<0){packets[i]=null;continue;}
      const pos=p.basis.elements;
      if(Math.hypot(pos[12]-player.x,pos[13]-player.y,pos[14]-player.z)>115)continue;
      if(p.moving&&!fitWater(p.basis,pos[12],pos[14],p.heading,p.radius,t,waterAt(pos[12],pos[14],t)))continue;
      const j=mesh.count++;mesh.setMatrixAt(j,p.basis);
      flow.setXYZW(j,age,p.seed,p.strength,p.heading);
    }
    mesh.visible=mesh.count>0;mesh.instanceMatrix.needsUpdate=true;flow.needsUpdate=true;
  }
  return {emit,update};
};
