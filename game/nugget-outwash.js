// Registered Nugget Falls gravel and sediment material.
(() => {
async function installNuggetOutwash(T,renderer,scene,world){
  const root='nugget-outwash/';
  const footprint = [410,681,520,783];

  const shader = `
    uniform highp sampler2DArray outwashScan;
    uniform sampler2D outwashShoal;
    uniform bool outwashInReach;
    uniform vec4 outwashGravelMeans,outwashSandMeans;
    uniform vec2 outwashOverallMeans;
    struct Deposit { float contrast; vec2 normal; float wet; float response; };
    float depositHash(vec2 p){return fract(sin(dot(p,vec2(131.62,236.91)))*18743.63);}
    float depositMean(vec4 q,float r){
      float k=r*3.;
      if(k<1.)return mix(q.x,q.y,k);
      if(k<2.)return mix(q.y,q.z,k-1.);
      return mix(q.z,q.w,k-2.);
    }
    Deposit localOutwash(vec3 p,vec3 n,vec3 view,float range,float cover){
      vec2 dx=dFdx(p.xz),dy=dFdy(p.xz);
      float pixel=max(length(dx),length(dy));
      float local=smoothstep(410.,425.,p.x)*(1.-smoothstep(507.,520.,p.x))
                  *smoothstep(681.,694.,p.z)*(1.-smoothstep(768.,783.,p.z));
      float visible=local*(1.-smoothstep(22.,55.,range))*(1.-smoothstep(.046,.24,pixel));
      visible*=smoothstep(.18,.30,p.y)*(1.-smoothstep(2.7,4.9,p.y))*smoothstep(.62,.92,n.y);
      visible*=1.-.92*smoothstep(.18,.61,cover);
      Deposit result=Deposit(0.,vec2(0.),0.,visible);
      if(visible<.001)return result;
      vec2 uv=(p.xz-vec2(348.,532.))/vec2(288.,480.);
      vec3 shoal=texture(outwashShoal,vec2(uv.x,1.-uv.y)).rgb;
      float signedRoot=shoal.b*2.-1.;
      float dryness=-56.*signedRoot*abs(signedRoot);
      // The local signed-distance field is an independent mask from the dry
      // triangles. Both measures must agree before touching the visual bank.
      result.response*=smoothstep(-.20,1.38,dryness);
      if(result.response<.001)return result;
      float lowLip=1.-smoothstep(.20,.53,p.y);
      float wet=max(lowLip*.83,(1.-smoothstep(.5,6.,dryness))*(1.-smoothstep(.30,1.12,p.y)));
      float streamRibbon=sin(.23*p.x-.13*p.z+.91*sin(p.z*.24))+.46*sin(.32*p.z+.53*p.x);
      // Loose clasts follow patchy centimetre-size gravel bands in a finer matrix.
      float stones=clamp(.41+.36*smoothstep(-.84,1.04,streamRibbon)-.31*wet,.18,.85);
      const mat2 gravelAxes=mat2(.927,.374,-.374,.927);
      const mat2 sandAxes=mat2(.659,-.752,.752,.659);
      vec2 g=gravelAxes*p.xz*.5;
      vec2 s=sandAxes*p.xz*.4;
      vec2 gdx=gravelAxes*dx*.5,gdy=gravelAxes*dy*.5;
      vec2 sdx=sandAxes*dx*.4,sdy=sandAxes*dy*.4;
      vec4 nearPebble=textureGrad(outwashScan,vec3(g,0.),gdx,gdy);
      vec4 nearSand=textureGrad(outwashScan,vec3(s,2.),sdx,sdy);
      float height=mix(nearSand.a,nearPebble.a,stones)-.5;
      vec2 parallax=clamp(view.xz*height*.017/max(.32,dot(abs(view),abs(n))),vec2(-.019),vec2(.019));
      g+=gravelAxes*parallax;s+=sandAxes*parallax;
      vec4 gs=textureGrad(outwashScan,vec3(g,0.),gdx,gdy),ss=textureGrad(outwashScan,vec3(s,2.),sdx,sdy);
      vec4 gm=textureGrad(outwashScan,vec3(g,1.),gdx,gdy),sm=textureGrad(outwashScan,vec3(s,3.),sdx,sdy);
      // Mipped width controls exchange of source component means independently
      // from the photographed shapes, with a small quarter-tone donor gain.
      float donorWeight=1.-smoothstep(.008,.052,pixel);
      float qg=depositMean(outwashGravelMeans,depositHash(floor(g)*7.3+floor(gm.gb*91.)));
      float qs=depositMean(outwashSandMeans,depositHash(floor(s)*9.1+floor(sm.gb*87.)));
      float coarse=(gs.r-.5)*1.29+.66*(mix(gm.r,qg,.51*donorWeight)-outwashOverallMeans.x);
      float fines=(ss.r-.5)*1.46+.65*(mix(sm.r,qs,.39*donorWeight)-outwashOverallMeans.y);
      float rough=mix(sm.a,gm.a,stones);
      result.contrast=mix(fines,coarse,stones)+.13*height-.045*(1.-rough);
      result.normal=mix(transpose(sandAxes)*(ss.gb*2.-1.),transpose(gravelAxes)*(gs.gb*2.-1.),stones);
      result.wet=wet;
      return result;
    }
  `;

  async function fetchAssets(mobile) {
    const size = mobile?256:512;
    const resolve=name=>window.aerieAssetURL?.(name)||name;
    const [manifest,packed] = await Promise.all([
      fetch(resolve(root+'material.json')),
      fetch(resolve(root+size+'.bin'))
    ]);
    if(!manifest.ok||!packed.ok)throw Error('Outwash assets unavailable');
    const metadata=await manifest.json(),info=metadata.layouts[size];
    const raw=typeof DecompressionStream==='function'&&packed.body
      ?new Uint8Array(await new Response(packed.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
      :window.pako?.inflate(new Uint8Array(await packed.arrayBuffer()));
    if(raw?.byteLength!==size*size*16)throw Error('Outwash texture dimensions did not match the manifest');
    return {size,mobile,info,raw,shapes:metadata.layouts[512].stone_shapes};
  }

  function addMaterial(T,renderer,world,shoal,assets){
    const pack=new T.DataArrayTexture(assets.raw,assets.size,assets.size,4);
    pack.wrapS=pack.wrapT=T.RepeatWrapping;pack.generateMipmaps=true;
    pack.minFilter=T.LinearMipmapLinearFilter;pack.magFilter=T.LinearFilter;
    pack.colorSpace=T.NoColorSpace;pack.anisotropy=Math.min(assets.mobile?4:6,renderer.capabilities.getMaxAnisotropy());
    pack.needsUpdate=true;
    const g=assets.info.regional_statistics.dry_river_pebbles,s=assets.info.regional_statistics.gravelly_sand;
    const materials=new Set();
    world.landformMesh.traverse(node=>{if(node.isMesh)materials.add(node.material);});
    for(const material of materials){
      const anchor='      float visibility=smoothstep(-.042,.055,asin(clamp(sun.y,0.,1.))-landformHorizon.y*1.539);';
      if(!material.fragmentShader.includes(anchor))throw Error('Original measured Nugget shader was not found');
      material.fragmentShader=shader+material.fragmentShader.replace(anchor,`
        // The body of the survey is wide. Skip all new per-fragment work
        // outside the near bank even when the full landform is on screen.
        if(outwashInReach&&range<58.&&p.x>408.&&p.x<522.&&p.z>679.&&p.z<785.&&p.y<5.2){
          Deposit outwash=localOutwash(p,normal,normalize(cameraPosition-p),range,visibleCover);
          if(outwash.response>.001){
            float l=brightness(surface);
            float scaled=clamp(.78+l*.58,.82,1.13);
            vec3 mineral=vec3(outwash.contrast*.58)-(vec3(.040,.033,.023)*outwash.wet);
            surface=clamp(surface+mineral*scaled*outwash.response,0.,1.);
            vec3 relief=vec3(outwash.normal.x,0.,outwash.normal.y);
            relief-=faceNormal*dot(faceNormal,relief);
            faceNormal=normalize(faceNormal+relief*outwash.response*.68);
          }
        }
      `+anchor);
      Object.assign(material.uniforms,{
        outwashScan:{value:pack},outwashShoal:{value:shoal},outwashInReach:{value:false},
        outwashGravelMeans:{value:new T.Vector4(...g.q)},outwashSandMeans:{value:new T.Vector4(...s.q)},
        outwashOverallMeans:{value:new T.Vector2(g.source_mean,s.source_mean)},
      });
      material.userData.nuggetOutwashLab=true;material.needsUpdate=true;
    }
    return {materials,pack};
  }

  function stoneShape(T, shape) {
    const xyz=[],tri=[], n=shape.outline.length;
    const rings=[[.96,-.065],[1.,shape.heightRatio*.29],[.65,shape.heightRatio*.79],[.28,shape.heightRatio*.94]];
    for(const [width,y] of rings)for(const [x,z] of shape.outline)xyz.push(width*x,y,width*z);
    xyz.push(0,shape.heightRatio,0);
    for(let r=0;r<rings.length-1;r++)for(let j=0;j<n;j++){
      const a=r*n+j,b=r*n+(j+1)%n;
      tri.push(a,a+n,b,b,a+n,b+n);
    }
    for(let j=0;j<n;j++)tri.push(rings.length*n,(rings.length-1)*n+(j+1)%n,(rings.length-1)*n+j);
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setIndex(tri);g.computeVertexNormals();
    return g;
  }

  function triangleReader(T,group){
    const bins=new Map(),step=2;
    const id=(x,z)=>x*1024+z;
    const [l,t,r,b]=footprint;
    group.updateMatrixWorld(true);
    group.traverse(mesh=>{
      if(!mesh.isMesh||!mesh.userData.terrainCaster)return;
      const {index,attributes:{position}}=mesh.geometry;
      const a=new T.Vector3(),b_=a.clone(),c=a.clone();
      for(let i=0;i<index.count;i+=3){
        a.fromBufferAttribute(position,index.getX(i)).applyMatrix4(mesh.matrixWorld);
        b_.fromBufferAttribute(position,index.getX(i+1)).applyMatrix4(mesh.matrixWorld);
        c.fromBufferAttribute(position,index.getX(i+2)).applyMatrix4(mesh.matrixWorld);
        const x0=Math.max(l,Math.min(a.x,b_.x,c.x)),x1=Math.min(r,Math.max(a.x,b_.x,c.x));
        const z0=Math.max(t,Math.min(a.z,b_.z,c.z)),z1=Math.min(b,Math.max(a.z,b_.z,c.z));
        if(x1<x0||z1<z0)continue;
        const bx=b_.x-a.x,bz=b_.z-a.z,cx=c.x-a.x,cz=c.z-a.z,det=bx*cz-bz*cx;
        if(Math.abs(det)<.000001)continue;
        const normal=b_.clone().sub(a).cross(c.clone().sub(a)).normalize();
        if(normal.y<0)normal.multiplyScalar(-1);
        const row=[a.x,a.z,a.y,cz/det,-cx/det,-bz/det,bx/det,b_.y-a.y,c.y-a.y,normal];
        for(let x=Math.floor(x0/step);x<=Math.floor(x1/step);x++)for(let z=Math.floor(z0/step);z<=Math.floor(z1/step);z++){
          const key=id(x,z);if(!bins.has(key))bins.set(key,[]);bins.get(key).push(row);
        }
      }
    });
    return (x,z)=>{
      let hit=null;
      for(const row of bins.get(id(Math.floor(x/step),Math.floor(z/step)))||[]){
        const [ax,az,ay,du,dv,eu,ev,by,cy,normal]=row,dx=x-ax,dz=z-az,u=du*dx+dv*dz,v=eu*dx+ev*dz;
        if(u<0||v<0||u+v>1)continue;
        const y=ay+u*by+v*cy;
        if(!hit||y>hit.y)hit={y,normal};
      }
      return hit;
    };
  }

  function scatter(T,scene,world,assets) {
    const sample=triangleReader(T,world.landformMesh);
    let state=179333019;
    const rng=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
    const rows=assets.shapes.map(()=>[]);
    const target=assets.mobile?420:820;
    for(let i=0,attempts=0;i<target&&attempts<target*20;attempts++){
      const x=438+49*rng(),z=712+35*rng(),point=sample(x,z);
      if(!point||point.y<.28||point.y>2.9||point.normal.y<.84||world.waterfalls.inChute(x,z,2))continue;
      const stripe=.59+.22*Math.sin(.66*z-.24*x)+.14*Math.sin(.33*z+.52*x);
      if(rng()>stripe)continue;
      const n=Math.floor(rng()*rows.length),shape=assets.shapes[n];
      let diameter=shape.diameter*(.54+.46*rng());
      if(rng()<.028)diameter*=1.45+.80*rng();
      const damp=point.y<.72?.88:1.,tone=damp*(.81+shape.tone*.67+rng()*.32);
      rows[n].push({x,z,point,diameter,tone,yaw:rng()*Math.PI*2,depth:.56+.43*rng()});i++;
    }
    const group=new T.Group();
    group.name='Nugget Outwash Lab · scanned clast silhouettes';scene.add(group);
    const basis=new T.Object3D(),up=new T.Vector3(0,1,0),q=new T.Quaternion();
    const material=new T.MeshStandardMaterial({color:new T.Color(.174,.174,.160),roughness:.86,metalness:0});
    let count=0,triangles=0;
    for(const [n, batch] of rows.entries()){
      if(!batch.length)continue;
      const geometry=stoneShape(T,assets.shapes[n]);
      const mesh=new T.InstancedMesh(geometry,material,batch.length);
      for(const [i,item] of batch.entries()){
        basis.position.set(item.x,item.point.y-.003,item.z);
        basis.quaternion.setFromUnitVectors(up,item.point.normal).multiply(q.setFromAxisAngle(up,item.yaw));
        basis.scale.set(item.diameter,item.diameter*item.depth,item.diameter);
        basis.updateMatrix();mesh.setMatrixAt(i,basis.matrix);
        mesh.setColorAt(i,new T.Color(item.tone,item.tone,item.tone*.95));
      }
      count+=batch.length;triangles+=batch.length*geometry.index.count/3;
      mesh.computeBoundingSphere();group.add(mesh);
    }
    group.visible=false;
    return {group,stats:{count,triangles,draws:group.children.length},dispose(){
      group.removeFromParent();
      for(const child of group.children){child.geometry.dispose();child.dispose();}
      material.dispose();
    }};
  }


  const gl=renderer.getContext(),units=gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS);
  const shoal=scene.getObjectByName('Lake surface')?.material.uniforms.deltaShoal?.value;
  if(!renderer.capabilities.isWebGL2||!world.landformMesh||!shoal||units<12||
     (typeof DecompressionStream!=='function'&&!window.pako))return null;
  const assets=await fetchAssets(matchMedia('(pointer:coarse)').matches);
  const {materials,pack}=addMaterial(T,renderer,world,shoal,assets);
  const stones=scatter(T,scene,world,assets);
  const update=world.update;
  const outside=(p,left,top,right,bottom)=>Math.hypot(Math.max(left-p.x,0,p.x-right),Math.max(top-p.z,0,p.z-bottom));
  const nearby={material:false,stones:false};
  world.update=function(dt,time,player){
    const result=update.call(world,dt,time,player);
    if(!player)return result;
    const shading=outside(player,...footprint)<69&&player.y<74;
    if(shading!==nearby.material){
      nearby.material=shading;
      for(const material of materials)material.uniforms.outwashInReach.value=shading;
    }
    const relief=!!stones&&outside(player,438,712,487,747)<(nearby.stones?60:52)&&player.y<68;
    if(relief!==nearby.stones){nearby.stones=relief;stones.group.visible=relief;}
    return result;
  };
  return {inspect(){
    const types=new Set([gl.SAMPLER_2D,gl.SAMPLER_2D_ARRAY,gl.SAMPLER_CUBE,gl.SAMPLER_3D,gl.SAMPLER_2D_SHADOW]);
    const active=[];
    for(const material of materials){
      const program=renderer.properties.get(material).currentProgram?.program;
      if(!program)continue;
      const names=[];
      for(let i=0;i<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i++){
        const uniform=gl.getActiveUniform(program,i);
        if(types.has(uniform.type))for(let j=0;j<uniform.size;j++)names.push(uniform.name);
      }
      active.push({names,count:names.length,linked:gl.getProgramParameter(program,gl.LINK_STATUS)});
    }
    return {units,sourceBytes:assets.info.bytes,size:assets.size,decodedBytes:assets.raw.byteLength,
      relief:stones?.stats??null,active,nearby};
  },dispose(){world.update=update;stones?.dispose();pack.dispose();}};
}

window.installNuggetOutwash=installNuggetOutwash;
})();
