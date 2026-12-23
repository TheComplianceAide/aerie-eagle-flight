// A draw that cannot put a pixel on its target still costs the phone: Three
// sorts it, binds its program, textures and buffers, and the GPU transforms
// every triangle before throwing them away. Measured with occlusion queries,
// about half the draws of the direct view and up to three quarters of the
// draws of a lake mirror produced no pixel at all, in every world.
//
// Each rule below leaves out draws that are provably empty, so the picture is
// the same to the last bit. Nothing here changes when or where scenery appears.
//
//   - Far conifer stands. Their own vertex shader moves every tree outside
//     clip space once the eagle is beyond that tree's reach. When the eagle is
//     beyond the reach of every tree in a stand, the stand is not submitted.
//   - Instanced models that opted out of Three's culling because their
//     instances move (nearby trees, animals). A box is measured around the
//     instances themselves and tested against each camera, so a set that lies
//     wholly outside a view, most often the lake mirror's, is left out of it.
//   - Ground tiles. Three culls each by its bounding sphere, which a wide flat
//     tile barely fills. The tile's own box is tested as well, for every camera.
//   - The lake mirror clips everything under the water plane. Ground that lies
//     wholly under it (the lake bed) is left out of that mirror pass, and so is
//     the eagle when its reflection falls outside the mirror.
//   - The mirror itself is not redrawn while no part of its lake is in view.
//   - A river reflection is read from only part of its frame: the part under the water near the
//     eye. What lies wholly outside that part is left out of it.
// Three.js keeps one prepared state for each material. A lake mirror draws into
// a linear target and the view into the canvas, so every material the two share
// was set up afresh twice a frame: parameters, cache key and uniform list, about
// a megabyte of garbage and a tenth of the frame's script time. The programs
// themselves are kept either way. A material already prepared for the canvas now
// has a second state for targets, told apart by the same test Three uses.
window.keepTargetPrograms=function keepTargetPrograms(renderer){
  const properties=renderer.properties;
  if(!properties?.get||typeof renderer.getRenderTarget!=='function')return;
  const get=properties.get,targeted=new WeakMap();
  // Kept apart: a closure inside the lookup itself would cost an object on every call.
  const state=material=>{
    const own={},drop=()=>{material.removeEventListener('dispose',drop);targeted.delete(material);};
    targeted.set(material,own);material.addEventListener('dispose',drop);
    return own;
  };
  properties.get=function(object){
    const main=get.call(this,object);
    // Bake materials, never drawn to the canvas, keep their single state.
    if(!object?.isMaterial||renderer.getRenderTarget()===null||main.outputColorSpace!==renderer.outputColorSpace||window.aerieTargetPrograms===false)return main;
    return targeted.get(object)||state(object);
  };
};

window.skipUnseenDraws=function skipUnseenDraws(T,renderer,scene,world,eagle){
  if(window.aerieUnseenDraws===false)return null;
  window.keepTargetPrograms(renderer);
  const counts={stands:0,standsHidden:0,loose:0,looseHidden:0,looseHiddenInMirror:0,rocksLeftOut:0,rocksLeftOutInMirror:0,ground:0,groundHidden:0,groundHiddenInMirror:0,bed:0,bedHidden:0,mirrorsSkipped:0,mirrorShare:1,unreadHidden:0};
  // Everything this module is hiding at the moment, for checks and tools.
  const hidden=new Map();
  const identity=new T.Matrix4(),projection=new T.Matrix4(),frustum=new T.Frustum(),sphere=new T.Sphere();
  // The rule that hid each one is kept beside it, for the check in tools/check_unseen_draws.mjs.
  const hide=(mesh,rule)=>{mesh.visible=false;hidden.set(mesh,rule);},show=mesh=>{mesh.visible=true;hidden.delete(mesh);};
  const flat=source=>source.replace(/\s+/g,'');

  // Far conifer stands.
  const collapse='dot(delta,delta)>reachSquared){gl_Position=vec4(2.,2.,2.,1.);return;}';
  const stands=[];
  scene.traverse(o=>{
    const g=o.geometry,m=o.material;
    if(!o.isMesh||!g?.isInstancedBufferGeometry||Array.isArray(m)||!m?.isShaderMaterial)return;
    const reach=g.attributes.reachSquared,roots=g.attributes.rootPosition,observer=m.uniforms?.observer?.value;
    if(!reach||!roots||!observer?.isVector3||roots.count!==reach.count||!roots.count)return;
    // Only where the shader really does erase a tree past its reach, measured from this same point.
    const source=flat(m.vertexShader);
    if(!source.includes(collapse)||!source.includes('vec3delta=observer-rootPosition;'))return;
    // The stand is drawn in world space: its roots are compared with the observer as they are stored.
    o.updateWorldMatrix(true,false);
    if(!o.matrixWorld.equals(identity))return;
    const centre=new T.Vector3();
    for(let i=0;i<roots.count;i++){centre.x+=roots.getX(i);centre.y+=roots.getY(i);centre.z+=roots.getZ(i);}
    centre.multiplyScalar(1/roots.count);
    let radius=0,far=0;
    for(let i=0;i<roots.count;i++){
      radius=Math.max(radius,Math.hypot(roots.getX(i)-centre.x,roots.getY(i)-centre.y,roots.getZ(i)-centre.z));
      far=Math.max(far,reach.getX(i));
    }
    // A metre of slack covers single-precision arithmetic in the shader.
    stands.push({mesh:o,centre,limit:(radius+Math.sqrt(far)+1)**2,observer,hidden:false});
  });
  counts.stands=stands.length;
  function updateStands(){
    let n=0;
    for(const s of stands){
      const beyond=s.centre.distanceToSquared(s.observer)>s.limit;
      // Never show something another part of the game has hidden.
      if(beyond){if(s.mesh.visible){hide(s.mesh,'stand beyond its reach');s.hidden=true;}}
      else if(s.hidden){show(s.mesh);s.hidden=false;}
      if(s.hidden)n++;
    }
    counts.standsHidden=n;
  }

  // Instanced models whose instances move. Shadow casters stay in every pass.
  const loose=[],listed=new WeakSet();
  function findLoose(){
    scene.traverse(o=>{
      if(!o.isInstancedMesh||listed.has(o))return;
      listed.add(o);
      if(o.frustumCulled||o.castShadow||!o.instanceMatrix||Array.isArray(o.material)||!o.geometry?.attributes.position)return;
      if(o.material.isShaderMaterial&&!o.material.vertexShader.includes('instanceMatrix'))return;
      loose.push({mesh:o,box:new T.Box3(),radii:new Float32Array(0),known:false,version:-1,count:-1,array:null});
    });
    counts.loose=loose.length;
  }
  findLoose();
  function measure(item){
    const mesh=item.mesh,matrix=mesh.instanceMatrix,e=matrix.array,n=mesh.count,box=item.box;
    item.version=matrix.version;item.count=n;item.array=e;item.known=false;
    if(!n)return;
    const g=mesh.geometry;if(!g.boundingSphere)g.computeBoundingSphere();
    const own=g.boundingSphere,reach=own.center.length()+own.radius;
    if(item.radii.length<n)item.radii=new Float32Array(matrix.count);
    const radii=item.radii;
    let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
    for(let i=0;i<n;i++){
      const k=i*16,x=e[k+12],y=e[k+13],z=e[k+14];
      const scale=Math.sqrt(Math.max(e[k]*e[k]+e[k+1]*e[k+1]+e[k+2]*e[k+2],e[k+4]*e[k+4]+e[k+5]*e[k+5]+e[k+6]*e[k+6],e[k+8]*e[k+8]+e[k+9]*e[k+9]+e[k+10]*e[k+10]));
      // Branches sway and animals pose in the vertex shader: half a model more and six metres over.
      const r=radii[i]=reach*scale*1.5+6;
      if(x-r<x0)x0=x-r;if(x+r>x1)x1=x+r;if(y-r<y0)y0=y-r;if(y+r>y1)y1=y+r;if(z-r<z0)z0=z-r;if(z+r>z1)z1=z+r;
    }
    if(!isFinite(x0+y0+z0+x1+y1+z1))return;
    box.min.set(x0,y0,z0);box.max.set(x1,y1,z1);item.known=true;
  }
  // Does any instance reach into the current view? The box settles most cases; a ring of trees
  // around the eagle fills little of its box, so each tree is then asked in turn.
  function reaches(item){
    if(!frustum.intersectsBox(item.box))return false;
    const e=item.array,radii=item.radii,planes=frustum.planes;
    for(let i=0;i<item.count;i++){
      const k=i*16,x=e[k+12],y=e[k+13],z=e[k+14],r=-radii[i];
      let inside=true;
      for(let p=0;p<6;p++){const plane=planes[p],n=plane.normal;if(n.x*x+n.y*y+n.z*z+plane.constant<r){inside=false;break;}}
      if(inside)return true;
    }
    return false;
  }

  // The scanned rocks and tufts (terrain-forms.js) are one draw each for a whole ring around the
  // eagle, much of it behind or beside the camera. Each camera draws those whose bounds it can see,
  // in their own order, from buffers of its own.
  const scans=[];
  function findScans(){
    const group=scene.getObjectByName('Scanned rock and grass');
    for(const mesh of group?.children||[])if(mesh.isInstancedMesh&&!scans.some(scan=>scan.mesh===mesh))
      scans.push({mesh,version:-1,count:-1,bounds:null,views:[],full:null});
  }
  findScans();
  // World box of every instance. The vertex shader sinks a distant one to y=-.55 and sways a tuft
  // by under three hundredths of a model width; the model's box is widened for both.
  function bound(scan){
    const mesh=scan.mesh,matrix=mesh.instanceMatrix,e=matrix.array,g=mesh.geometry;
    if(!g.boundingBox)g.computeBoundingBox();
    const {min,max}=g.boundingBox,low=Math.min(min.y,-.55),high=Math.max(max.y,-.55);
    const c=[(min.x+max.x)/2,(low+high)/2,(min.z+max.z)/2],h=[(max.x-min.x)/2+.03,(high-low)/2,(max.z-min.z)/2+.03];
    const b=scan.bounds?.length===matrix.count*6?scan.bounds:scan.bounds=new Float32Array(matrix.count*6);
    for(let i=0;i<mesh.count;i++){
      const k=i*16;
      for(let a=0;a<3;a++){
        b[i*6+a]=e[k+12+a]+e[k+a]*c[0]+e[k+4+a]*c[1]+e[k+8+a]*c[2];
        b[i*6+3+a]=Math.abs(e[k+a])*h[0]+Math.abs(e[k+4+a])*h[1]+Math.abs(e[k+8+a])*h[2]+.05;
      }
    }
    scan.version=matrix.version;scan.count=mesh.count;
  }
  // Returns the buffers this camera should draw, or null to draw the whole ring as it stands.
  function select(scan,depth){
    const mesh=scan.mesh,full=mesh.instanceMatrix,paint=mesh.instanceColor,count=mesh.count;
    if(!count)return null;
    if(scan.version!==full.version||scan.count!==count)bound(scan);
    let view=scan.views[depth];
    if(!view||view.matrix.array.length!==full.array.length||!view.colour!==!paint){
      view=scan.views[depth]={matrix:new T.InstancedBufferAttribute(new Float32Array(full.array.length),16),
        colour:paint?new T.InstancedBufferAttribute(new Float32Array(paint.array.length),3):null,keep:new Int32Array(full.count),n:-1,version:-1,paintVersion:-1};
    }
    const b=scan.bounds,keep=view.keep,planes=frustum.planes;
    let n=0,same=view.version===scan.version&&view.paintVersion===(paint?paint.version:-1);
    each: for(let i=0;i<count;i++){
      const k=i*6;
      for(let p=0;p<6;p++){
        const plane=planes[p],d=plane.normal;
        if(d.x*b[k]+d.y*b[k+1]+d.z*b[k+2]+plane.constant<-(Math.abs(d.x)*b[k+3]+Math.abs(d.y)*b[k+4]+Math.abs(d.z)*b[k+5]))continue each;
      }
      if(keep[n]!==i){keep[n]=i;same=false;}
      n++;
    }
    // The list now says nothing about what the buffers hold.
    if(n===count){view.n=-1;return null;}
    if(!same||n!==view.n){
      const from=full.array,to=view.matrix.array;
      for(let j=0;j<n;j++){const a=keep[j]*16,z=j*16;for(let q=0;q<16;q++)to[z+q]=from[a+q];}
      view.matrix.needsUpdate=true;
      if(paint){
        const tint=paint.array,out=view.colour.array;
        for(let j=0;j<n;j++){const a=keep[j]*3,z=j*3;out[z]=tint[a];out[z+1]=tint[a+1];out[z+2]=tint[a+2];}
        view.colour.needsUpdate=true;
      }
      view.n=n;view.version=scan.version;view.paintVersion=paint?paint.version:-1;
    }
    return view;
  }
  const thin=([scan,view])=>{
    const mesh=scan.mesh;scan.full={matrix:mesh.instanceMatrix,colour:mesh.instanceColor,count:mesh.count};
    mesh.instanceMatrix=view.matrix;mesh.instanceColor=view.colour;mesh.count=view.n;
  };
  const whole=([scan])=>{
    const mesh=scan.mesh,full=scan.full;if(!full)return;
    mesh.instanceMatrix=full.matrix;mesh.instanceColor=full.colour;mesh.count=full.count;scan.full=null;
  };

  // Lakes with a planar mirror.
  const lakes=[];
  scene.traverse(o=>{
    const mirror=o.material?.uniforms?.mirrorSampler?.value;
    if(!o.isWater||!mirror?.isTexture||!o.geometry?.attributes.position)return;
    o.updateWorldMatrix(true,false);
    // A level surface only.
    const up=new T.Vector3(0,0,1).transformDirection(o.matrixWorld);
    if(up.y<.99999)return;
    lakes.push({mesh:o,mirror,level:new T.Vector3().setFromMatrixPosition(o.matrixWorld).y,bed:new Set(),cover:null,seen:true});
  });
  // Where each lake's surface lies, as a coarse grid of boxes, to ask whether any of it is in view.
  function coverage(lake){
    const g=lake.mesh.geometry,position=g.attributes.position,index=g.index,world=lake.mesh.matrixWorld;
    const count=index?index.count:position.count,p=new T.Vector3(),xs=new Float64Array(position.count),zs=new Float64Array(position.count);
    let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
    for(let i=0;i<position.count;i++){
      p.fromBufferAttribute(position,i).applyMatrix4(world);xs[i]=p.x;zs[i]=p.z;
      x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);z0=Math.min(z0,p.z);z1=Math.max(z1,p.z);
    }
    if(!(x1>x0)||!(z1>z0)||count<3)return null;
    const n=64,block=8,w=(x1-x0)/n,h=(z1-z0)/n,cells=new Uint8Array(n*n);
    let budget=6e6;
    for(let t=0;t<count;t+=3){
      const a=index?index.getX(t):t,b=index?index.getX(t+1):t+1,c=index?index.getX(t+2):t+2;
      const ax=xs[a],az=zs[a],bx=xs[b],bz=zs[b],cx=xs[c],cz=zs[c];
      const i0=Math.max(0,Math.floor((Math.min(ax,bx,cx)-x0)/w)),i1=Math.min(n-1,Math.floor((Math.max(ax,bx,cx)-x0)/w));
      const j0=Math.max(0,Math.floor((Math.min(az,bz,cz)-z0)/h)),j1=Math.min(n-1,Math.floor((Math.max(az,bz,cz)-z0)/h));
      const turn=Math.sign((bx-ax)*(cz-az)-(bz-az)*(cx-ax))||1;
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        if(cells[j*n+i])continue;
        // A cell wholly on the outer side of one edge of the triangle holds none of it. Past the
        // budget every cell under the triangle's bounds counts, which only errs toward redrawing.
        let outside=false;
        if(budget-->0){
          const u0=x0+i*w,v0=z0+j*h,u1=u0+w,v1=v0+h;
          for(const [px,pz,qx,qz] of [[ax,az,bx,bz],[bx,bz,cx,cz],[cx,cz,ax,az]]){
            const ex=qx-px,ez=qz-pz;
            if(Math.max(turn*(ex*(v0-pz)-ez*(u0-px)),turn*(ex*(v0-pz)-ez*(u1-px)),turn*(ex*(v1-pz)-ez*(u0-px)),turn*(ex*(v1-pz)-ez*(u1-px)))<0){outside=true;break;}
          }
        }
        if(!outside)cells[j*n+i]=1;
      }
    }
    const blocks=[];
    for(let bj=0;bj<n;bj+=block)for(let bi=0;bi<n;bi+=block){
      const boxes=[],all=new T.Box3();
      for(let j=bj;j<bj+block;j++)for(let i=bi;i<bi+block;i++)if(cells[j*n+i]){
        // Half a metre above and below the level, and a metre around.
        const box=new T.Box3(new T.Vector3(x0+i*w-1,lake.level-.5,z0+j*h-1),new T.Vector3(x0+(i+1)*w+1,lake.level+.5,z0+(j+1)*h+1));
        boxes.push(box);all.union(box);
      }
      if(boxes.length)blocks.push({all,boxes});
    }
    return blocks.length?{blocks,last:null}:null;
  }
  function inView(lake){
    const cover=lake.cover;
    if(cover.last&&frustum.intersectsBox(cover.last))return true;
    for(const b of cover.blocks){
      if(!frustum.intersectsBox(b.all))continue;
      for(const box of b.boxes)if(frustum.intersectsBox(box)){cover.last=box;return true;}
    }
    cover.last=null;return false;
  }
  for(const lake of lakes){
    try{lake.cover=coverage(lake);}catch(error){lake.cover=null;}
    // Three decides whether the surface is drawn from its own bounds; follow only surfaces it culls.
    if(!lake.mesh.frustumCulled)lake.cover=null;
  }
  if(lakes.some(lake=>lake.cover)){
    const prior=window.aerieSkipReflection;
    window.aerieSkipReflection=surface=>{
      const lake=lakes.find(candidate=>candidate.mesh===surface);
      if(lake?.cover&&!lake.seen){
        // The first frame that shows the lake again redraws its mirror at once.
        surface.userData.reflectedFrame=undefined;counts.mirrorsSkipped++;return true;
      }
      return prior?prior(surface):false;
    };
  }

  // The part of a reflection that its water can read. Box faces are clipped, in the reflection
  // camera's clip space, to what lies in front of it and near its frame, and the rectangle
  // that holds them grows to take them in. mx and my are how far a lookup can stray.
  const corners=new Float64Array(24),faces=[0,1,3,2,4,6,7,5,0,4,5,1,2,3,7,6,0,2,6,4,1,5,7,3];
  let ring=new Float64Array(36),next=new Float64Array(36);
  const reading={x0:0,y0:0,x1:0,y1:0},viewProjection=new T.Matrix4(),crop=new T.Matrix4();
  const begin=camera=>{reading.x0=reading.y0=Infinity;reading.x1=reading.y1=-Infinity;return viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).elements;};
  function include(box,e,mx,my){
    for(let k=0;k<8;k++){
      const x=k&1?box.max.x:box.min.x,y=k&2?box.max.y:box.min.y,z=k&4?box.max.z:box.min.z;
      corners[k*3]=e[0]*x+e[4]*y+e[8]*z+e[12];corners[k*3+1]=e[1]*x+e[5]*y+e[9]*z+e[13];corners[k*3+2]=e[3]*x+e[7]*y+e[11]*z+e[15];
    }
    for(let f=0;f<24;f+=4){
      let n=4;
      for(let i=0;i<4;i++){const k=faces[f+i]*3;ring[i*3]=corners[k];ring[i*3+1]=corners[k+1];ring[i*3+2]=corners[k+2];}
      // In front of the camera, then within the left, right, bottom and top of the widened frame.
      for(let side=0;side<5&&n;side++){
        const sx=side===1?1:side===2?-1:0,sy=side===3?1:side===4?-1:0,sw=side===0?1:side<3?1+mx:1+my,d=side===0?-.01:0;
        let m=0;
        for(let i=0;i<n;i++){
          const a=i*3,b=(i+1)%n*3;
          const da=sx*ring[a]+sy*ring[a+1]+sw*ring[a+2]+d,db=sx*ring[b]+sy*ring[b+1]+sw*ring[b+2]+d;
          if(da>=0){next[m++]=ring[a];next[m++]=ring[a+1];next[m++]=ring[a+2];}
          if(da>=0!==db>=0){const t=da/(da-db);for(let q=0;q<3;q++)next[m++]=ring[a+q]+(ring[b+q]-ring[a+q])*t;}
        }
        n=m/3;const swap=ring;ring=next;next=swap;
      }
      for(let i=0;i<n;i++){
        const u=ring[i*3]/ring[i*3+2],v=ring[i*3+1]/ring[i*3+2];
        if(u<reading.x0)reading.x0=u;if(u>reading.x1)reading.x1=u;if(v<reading.y0)reading.y0=v;if(v>reading.y1)reading.y1=v;
      }
    }
  }
  // Widen by the stray of a lookup and keep to the frame. Null: draw the whole view.
  function finish(mx,my){
    const x0=Math.max(-1,reading.x0-mx),x1=Math.min(1,reading.x1+mx),y0=Math.max(-1,reading.y0-my),y1=Math.min(1,reading.y1+my);
    return x1>x0&&y1>y0?{x0,y0,x1,y1}:null;
  }
  // The river shader reads its reflection only on water within `reach` of the centre, and bends
  // the lookup by less than `across` and `up` of the frame (water-surface.js sets all three).
  const channels=new WeakMap();
  function channelBoxes(surface){
    let boxes=channels.get(surface.geometry);
    if(boxes)return boxes;
    const g=surface.geometry,position=g.attributes.position,index=g.index,count=index?index.count:position.count;
    const cells=new Map(),p=new T.Vector3();
    surface.updateWorldMatrix(true,false);
    for(let t=0;t<count;t+=3){
      const a=index?index.getX(t):t,b=index?index.getX(t+1):t+1,c=index?index.getX(t+2):t+2;
      const key=Math.floor((position.getX(a)+position.getX(b)+position.getX(c))/48)+','+Math.floor((position.getZ(a)+position.getZ(b)+position.getZ(c))/48);
      let box=cells.get(key);if(!box)cells.set(key,box=new T.Box3());
      for(const i of [a,b,c])box.expandByPoint(p.fromBufferAttribute(position,i).applyMatrix4(surface.matrixWorld));
    }
    channels.set(surface.geometry,boxes=[...cells.values()]);
    return boxes;
  }
  window.aerieReflectionWindow=(surface,centre,camera)=>{
    const bounds=surface.userData.reflectionReach;
    if(!bounds||window.aerieMirrorWindow===false)return null;
    const e=begin(camera),reach=bounds.reach,mx=2*bounds.across,my=2*bounds.up;
    for(const box of channelBoxes(surface)){
      const x=Math.max(box.min.x-centre.x,0,centre.x-box.max.x),z=Math.max(box.min.z-centre.z,0,centre.z-box.max.z);
      if(x*x+z*z<reach*reach)include(box,e,mx,my);
    }
    // Two texels for the filter.
    return finish(mx+.008,my+.016);
  };
  // Narrow the culling frustum to that rectangle of the camera's view.
  function narrow(camera,part){
    crop.set(2/(part.x1-part.x0),0,0,-(part.x1+part.x0)/(part.x1-part.x0),0,2/(part.y1-part.y0),0,-(part.y1+part.y0)/(part.y1-part.y0),0,0,1,0,0,0,0,1);
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).premultiply(crop));
    counts.mirrorShare=(part.x1-part.x0)*(part.y1-part.y0)/4;counts.mirrorWindow=part;
  }
  // Three still draws whatever lies anywhere in the camera's whole view. It culls by these spheres.
  const around=new T.Sphere();
  function leaveOutUnread(pass){
    let n=0;
    scene.traverseVisible(o=>{
      if(!(o.isMesh||o.isLine||o.isPoints)||!o.frustumCulled||o.children.length)return;
      const own=o.isInstancedMesh||o.isBatchedMesh?o.boundingSphere:o.geometry?.boundingSphere;
      if(!own||!(own.radius>=0)||frustum.intersectsSphere(around.copy(own).applyMatrix4(o.matrixWorld)))return;
      hide(o,'outside what the water can show');pass.push([o,'outside what the water can show']);n++;
    });
    counts.unreadHidden=n;
  }

  // Ground: terrain tiles, shore shelves and surveyed sections drawn by the plain ground shader,
  // which puts every vertex exactly where the geometry stores it. Three culls each by a sphere,
  // and a kilometre-wide tile a few metres thick fills almost none of its sphere, so each piece
  // is also tested by its box.
  // A straight-down bake (the meadow's ground photograph, a window some 144 m wide) takes the same
  // box test, with or without a shore.
  const ground=[],plain=[];
  {
    const box=new T.Box3();
    scene.traverse(o=>{
      const g=o.geometry,m=o.material;
      if(!o.isMesh||o.isInstancedMesh||o.isSkinnedMesh||!o.frustumCulled||o.castShadow||!g||g.isInstancedBufferGeometry||Array.isArray(m)||!m?.vertexShader)return;
      if(g.morphAttributes&&Object.keys(g.morphAttributes).length)return;
      const position=g.attributes.position;
      if(!position||position.usage!==T.StaticDrawUsage||!flat(m.vertexShader).includes('gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);'))return;
      o.updateWorldMatrix(true,false);
      box.setFromBufferAttribute(position).applyMatrix4(o.matrixWorld);
      // A centimetre of slack for the single-precision arithmetic of the GPU.
      const piece={mesh:o,box:box.clone().expandByScalar(.01),top:box.max.y,position,version:position.version,world:o.matrixWorld.clone()};
      plain.push(piece);if(m.uniforms?.shoreLevel)ground.push(piece);
    });
    counts.ground=ground.length;
    // Five centimetres under: well clear of the mirror's clip plane on the surface.
    for(const lake of lakes)lake.bed=new Set(ground.filter(piece=>piece.top<lake.level-.05));
    counts.bed=lakes.reduce((sum,lake)=>sum+lake.bed.size,0);
  }

  // A piece that has been rebuilt or moved since it was measured is drawn as before.
  const asMeasured=piece=>piece.position===piece.mesh.geometry.attributes.position&&piece.position.version===piece.version&&piece.mesh.matrixWorld.equals(piece.world);

  // Each render of the scene: what this camera cannot see is hidden for that render alone.
  const passes=[],thinned=[];let renders=0,held=null;
  const release=()=>{if(held!==null){scene.matrixWorldAutoUpdate=held;held=null;}};
  const before=scene.onBeforeRender,after=scene.onAfterRender;
  scene.onBeforeRender=function(r,s,camera,target){
    before.apply(this,arguments);
    // A render started inside another (the mirror, from within the direct view) judges for itself:
    // what the outer camera could not see comes back for the duration.
    for(const outer of passes)for(const [mesh] of outer)show(mesh);
    for(const outer of thinned)outer.forEach(whole);
    const pass=[],cut=[];passes.push(pass);thinned.push(cut);
    // Three has just placed every object for this frame, and nothing moves one
    // while it is drawn. A render nested in this one, the mirror, need not place
    // them all again.
    if(passes.length===1&&held===null&&window.aerieNestedMatrices!==false){held=scene.matrixWorldAutoUpdate;scene.matrixWorldAutoUpdate=false;}
    if(!camera.isPerspectiveCamera&&(!camera.isOrthographicCamera||window.aerieBakeGround===false))return;
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    if(camera.isOrthographicCamera){
      for(const piece of plain){
        const mesh=piece.mesh;
        if(mesh.visible&&mesh.frustumCulled&&asMeasured(piece)&&!frustum.intersectsBox(piece.box)){hide(mesh,'ground box outside the bake');pass.push([mesh,'ground box outside the bake']);}
      }
      return;
    }
    const mirrored=!!camera.userData.lakeReflection;
    // Only a river reflection carries a window (water-surface.js). Lake mirrors draw whole.
    const part=mirrored?camera.userData.window:null;
    if(part)narrow(camera,part);
    world.approachCanopy?.selectView?.(camera,frustum,passes.length-1);
    if(!mirrored){
      for(const lake of lakes)if(lake.cover)lake.seen=inView(lake);
      // Animals and other models arrive after the flight has begun.
      if(++renders%240===0){findLoose();findScans();}
    }
    let n=0;
    for(const item of loose){
      const mesh=item.mesh;
      if(!mesh.visible||mesh.frustumCulled||mesh.castShadow)continue;
      if(item.version!==mesh.instanceMatrix.version||item.count!==mesh.count||item.array!==mesh.instanceMatrix.array)measure(item);
      if(!item.known)continue;
      if(!reaches(item)){hide(mesh,'instances outside the view');pass.push([mesh,'instances outside the view']);n++;}
    }
    if(mirrored)counts.looseHiddenInMirror=n;else counts.looseHidden=n;
    let left=0;
    if(window.aerieRockCull!==false)for(const scan of scans){
      const mesh=scan.mesh;
      if(!mesh.visible||mesh.frustumCulled||mesh.castShadow)continue;
      const view=select(scan,passes.length-1);
      if(view){left+=mesh.count-view.n;const swap=[scan,view];thin(swap);cut.push(swap);}
    }
    if(mirrored)counts.rocksLeftOutInMirror=left;else counts.rocksLeftOut=left;
    // The lake whose mirror this is, if any: its camera looks up from under the surface.
    const lake=mirrored&&target?lakes.find(candidate=>candidate.mirror===target.texture&&camera.position.y<candidate.level):null;
    n=0;let bed=0;
    for(const piece of ground){
      const mesh=piece.mesh;
      if(!mesh.visible||!mesh.frustumCulled||!asMeasured(piece))continue;
      if(lake?.bed.has(piece)){hide(mesh,'lake bed under the mirror plane');pass.push([mesh,'lake bed under the mirror plane']);bed++;}
      else if(!frustum.intersectsBox(piece.box)){hide(mesh,'ground box outside the view');pass.push([mesh,'ground box outside the view']);n++;}
    }
    if(mirrored){counts.groundHiddenInMirror=n;if(lake)counts.bedHidden=bed;}else counts.groundHidden=n;
    if(part)leaveOutUnread(pass);
    if(!lake)return;
    // Wings, tail and talons reach under three metres from the body. Shadows are not redrawn in a mirror.
    if(eagle?.visible&&!frustum.intersectsSphere(sphere.set(eagle.position,6))){hide(eagle,'eagle outside the mirror');pass.push([eagle,'eagle outside the mirror']);}
  };
  scene.onAfterRender=function(){
    const pass=passes.pop();
    thinned.pop()?.forEach(whole);
    for(const outer of thinned)outer.forEach(thin);
    if(!passes.length)release();
    world.approachCanopy?.restoreView?.(passes.length);
    if(pass)for(const [mesh] of pass)show(mesh);
    for(const outer of passes)for(const [mesh,rule] of outer)hide(mesh,rule);
    after.apply(this,arguments);
  };

  const previous=world.update.bind(world);
  world.update=(dt,t,player)=>{
    previous(dt,t,player);
    // No render is in progress between frames. If one was cut short by an error, give back
    // whatever it had hidden for itself.
    while(passes.length)for(const [mesh] of passes.pop())show(mesh);
    while(thinned.length)thinned.pop().forEach(whole);
    release();
    updateStands();
  };
  return world.unseenDraws={counts,hidden,lakesOutOfView:()=>lakes.filter(lake=>lake.cover&&!lake.seen).map(lake=>lake.mesh)};
};
