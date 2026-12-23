/* Old Faithful Inn exterior study. Local axes derive from the mapped north porch edge. */
window.prepareOldFaithfulInn=(()=>{
  let oldFaithfulMaterials;
  return function prepareMaterials(){
    if(!oldFaithfulMaterials){
      const loader=new THREE.TextureLoader();
      const load=name=>loader.loadAsync(window.aerieAssetURL?.('world-buildings/'+name)||'world-buildings/'+name);
      oldFaithfulMaterials=Promise.all([load('inn-shakes.webp'),load('inn-sash.webp')])
        .catch(error=>{oldFaithfulMaterials=null;throw error;});
    }
    return oldFaithfulMaterials;
  };
})();
window.installOldFaithfulInn = function installOldFaithfulInn(T,scene,world,photographs) {
  const original=scene.getObjectByName('Old Faithful Inn · steep timber roof');
  if(!original)throw new Error('Missing the 0.39.0 mapped Old Faithful Inn roof');
  const site=original.parent, idx=site.children.indexOf(original),wall=site.children[idx-1];
  const originalSet=site.children.slice(idx-1,idx+34);
  if(originalSet.length!==35||originalSet.filter(o=>o.name==='Yellowstone · shingled roof').length!==16)throw Error('Unknown original roof group');
  const centreX=-576.06,centreZ=13.805,rotation=Math.atan2(.204,.979),cs=Math.cos(rotation),sn=Math.sin(rotation);
  const local=(x,z)=>[(x-centreX)*cs-(z-centreZ)*sn,(x-centreX)*sn+(z-centreZ)*cs];
  wall.geometry.computeBoundingBox();const formerBase=wall.geometry.boundingBox.min.y, base=world.elevation(centreX,centreZ)-.18;
  const group=new T.Group();group.name='Old Faithful Inn · north porch and Old House';group.position.set(centreX,base,centreZ);group.rotation.y=rotation;site.add(group);
  const material=(color,roughness=.9)=>new T.MeshStandardMaterial({color,roughness,side:T.DoubleSide});
  const cedar=original.material.map;
  // The existing NPS cedar crop supplies fine grain. Irregular staggered courses
  // make the individual shakes readable at steep incidence.
  function shakeMap(){
    let seed=9375208;const noise=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const c=document.createElement('canvas');c.width=768;c.height=768;const dc=c.getContext('2d');
    dc.fillStyle='#756651';dc.fillRect(0,0,768,768);
    for(let row=-1;row<24;row++){
      let x=-53*noise();const y=32*row;
      while(x<768){
        const w=14+24*noise(),j=-(3*noise()),v=(noise()-.5)*24,root=175+v;
        dc.fillStyle='rgb('+[root+8,root+4,root-3].map(Math.round)+')';dc.fillRect(x,y+j,w+.2,34.5);
        dc.fillStyle='rgba(64,48,36,.31)';dc.fillRect(x,y+29+j,w,2.3);
        dc.fillStyle='rgba(47,49,43,.26)';dc.fillRect(x+w-1.5,y+j,1.5,31);
        for(let k=0;k<4;k++){dc.fillStyle='rgba(91,73,54,'+(.05+noise()*.09)+')';dc.fillRect(x+noise()*w,y+noise()*10,1,9+noise()*20);}
        x+=w;
      }
    }
    if(cedar?.image){
      dc.globalCompositeOperation='multiply';dc.globalAlpha=.22;
      dc.drawImage(cedar.image,0,0,768,768);dc.globalAlpha=1;dc.globalCompositeOperation='source-over';
    }
    const tex=new T.CanvasTexture(c);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;return tex;
  }
  const shakes=shakeMap(),roof=material(0xd9d6cc);roof.map=shakes;roof.bumpMap=shakes;roof.bumpScale=.13;
  // The low sun and the building finish push red browns to orange, so the
  // paints stay close to neutral: dark weathered brown, dull ochre wings.
  const siding=material(0x574c42);siding.map=shakes;siding.bumpMap=shakes;siding.bumpScale=.045;
  const wingSiding=material(0x716250);wingSiding.map=shakes;wingSiding.bumpMap=shakes;wingSiding.bumpScale=.02;
  const photographedRoof=material(0x877a6c),sash=material(0xf1e8d7,.55);
  const [roofImage,windowImage]=photographs||[shakes,null];
  roofImage.colorSpace=T.SRGBColorSpace;roofImage.wrapS=roofImage.wrapT=T.RepeatWrapping;roofImage.anisotropy=8;
  if(windowImage){windowImage.colorSpace=T.SRGBColorSpace;windowImage.anisotropy=8;}
  photographedRoof.map=roofImage;photographedRoof.bumpMap=roofImage;photographedRoof.bumpScale=.048;
  sash.map=windowImage;
  function roofPlane(a,b,c,d){
    const w=a.distanceTo(b)/5.0,h=b.distanceTo(c)/3.0;
    tri(a,b,c,photographedRoof,[0,0,w,0,w,h]);tri(a,c,d,photographedRoof,[0,0,w,h,0,h]);
  }
  function diamond(x,y,z,w,h){
    const a=p(x-w/2,y-h/2,z),b=p(x+w/2,y-h/2,z),c=p(x+w/2,y+h/2,z),d=p(x-w/2,y+h/2,z);
    tri(a,b,c,sash,[0,0,1,0,1,1]);tri(a,c,d,sash,[0,0,1,1,0,1]);
  }
  const log=material(0x605348),logLight=material(0x786a59),logDark=material(0x3f3832),stone=material(0x7e7669);
  const trim=material(0x473f38),glass=material(0x465c5c,.38),deep=material(0x2c2924),planks=material(0x897760),metal=material(0x514b43);
  // Each guest room has one lamp state across both faces of its glazing.
  glass.userData.innPane=true;
  sash.userData.aerieOpening='mapped';
  const box=new T.BoxGeometry(),cylinder=new T.CylinderGeometry(1,1,1,8),up=new T.Vector3(0,1,0),rows=new Map(),skins=new Map();
  const p=(u,h,v)=>new T.Vector3(u,h,v);
  const rng=(()=>{let n=81723;return()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);})();
  function instance(geo,mat,pos,q,size,tint){
    const key=geo.uuid+mat.uuid;let r=rows.get(key);if(!r){r={geo,mat,items:[]};rows.set(key,r);}
    r.items.push([new T.Matrix4().compose(pos,q,size),tint]);
  }
  const id=new T.Quaternion();
  function block(x,y,z,w,h,d,m,yaw=0,tint=1){
    const q=yaw?new T.Quaternion().setFromAxisAngle(up,yaw):id;
    instance(box,m,p(x,y,z),q,p(w,h,d),tint);
  }
  function beam(a,b,r,m,tint=1){
    const d=b.clone().sub(a);if(d.lengthSq()<.00001)return;
    instance(cylinder,m,a.clone().lerp(b,.5),new T.Quaternion().setFromUnitVectors(up,d.clone().normalize()),p(r,d.length(),r),tint);
  }
  function tri(a,b,c,m,uv){
    let r=skins.get(m);if(!r){r={xyz:[],uv:[]};skins.set(m,r);}
    for(const v of [a,b,c])r.xyz.push(v.x,v.y,v.z);r.uv.push(...uv);
  }
  function sheet(a,b,c,d,m,scale=.39){
    const w=a.distanceTo(b)*scale,h=b.distanceTo(c)*scale;
    tri(a,b,c,m,[0,0,w,0,w,h]);tri(a,c,d,m,[0,0,w,h,0,h]);
  }
  function pane(x,h,z,w,ht,bay=false){
    block(x,h,z,w+.21,ht+.20,.16,trim);block(x,h,z-.095,w,ht,.040,glass);
    for(const f of (bay?[-.33,0,.33]:[0]))block(x+w*f,h,z-.13,.055,ht,.06,logLight);
    block(x,h-.05,z-.13,w,.054,.055,logLight);
    block(x,h-ht*.5-.09,z-.12,w+.24,.13,.29,logLight);
  }
  // Retain the connected mapped wings. Their original triangulation is present
  // on both sides, while the Old House shed, dormers and entry are rebuilt here.
  const feet=wall.geometry.attributes.position;
  const mapped=[];
  for(let i=0;i<feet.count;i+=4)mapped.push([feet.getX(i),feet.getZ(i)]);
  const outward=Math.sign(mapped.reduce((sum,[x,z],i)=>{
    const [a,b]=mapped[(i+1)%mapped.length];return sum+x*b-z*a;
  },0))||1;
  function insideInn(x,z,edge=0){
    if(x< -705-edge||x> -458+edge||z< -3-edge||z>130+edge)return false;
    let inside=false;
    for(let i=0,j=mapped.length-1;i<mapped.length;j=i++){
      const [a,b]=mapped[i],[c,d]=mapped[j],dx=c-a,dz=d-b;
      if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)inside=!inside;
      if(edge){
        const f=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)));
        if((x-a-f*dx)**2+(z-b-f*dz)**2<edge*edge)return true;
      }
    }
    return inside;
  }
  for(let i=0;i<feet.count;i+=4){
    const [u,v]=local(feet.getX(i),feet.getZ(i)),[s,t]=local(feet.getX(i+1),feet.getZ(i+1));
    if(Math.abs((u+s)/2)<16.8&&(v+t)/2<18.2)continue;
    const e=feet.getY(i+2)-formerBase;
    const wy=(x,z)=>world.elevation(x,z)-base-.45;
    sheet(p(u,wy(feet.getX(i),feet.getZ(i)),v),p(s,wy(feet.getX(i+1),feet.getZ(i+1)),t),p(s,e,t),p(u,e,v),wingSiding,.13);
    const len=Math.hypot(s-u,t-v);
    if(len<.1)continue;
    const ux=(s-u)/len,uz=(t-v)/len,nx=uz*outward,nz=-ux*outward;
    const yaw=Math.atan2(-uz,ux);
    // Project the casings onto the exterior side of the surveyed ring.
    // The under-eave boards overlap corners so the fascia stays continuous.
    function timber(r,h,depth,w,ht,d,mat,tint){
      block(u+(s-u)*r+nx*depth,h,v+(t-v)*r+nz*depth,w,ht,d,mat,yaw,tint);
    }
    timber(.5,e-.14,.21,len+.16,.32,.58,logDark);
    timber(.5,e+.018,.28,len+.11,.095,.63,trim);
    timber(.5,4.16,.04,len,.17,.16,logDark);
    timber(.5,.39,.04,len,.73,.21,stone);
    if(len<2.55)continue;
    const n=Math.max(1,Math.round(len/3.45));
    for(let j=0;j<n;j++){
      const r=(j+.5)/n;
      for(const h of [2.24,5.98]){
        timber(r,h,.045,1.78,1.95,.14,trim);
        timber(r,h,.138,1.50,1.65,.048,glass);
        timber(r,h,.177,.094,1.72,.072,logLight);
        timber(r,h+.16,.18,1.56,.071,.06,logLight);
        timber(r,h-.925,.154,1.88,.145,.37,logLight);
        timber(r,h+1.,.133,1.97,.15,.32,logDark);
      }
      timber(j/n,4.48,.06,.16,7.93,.18,logDark);
      timber(r,e-.36,.225,.125,.18,.60,log);
    }
  }
  const old=original.geometry;const a=old.attributes.position,uv0=old.attributes.uv,indices=old.index.array;
  for(let i=0;i<indices.length;i+=3){
    const verts=[],uv=[];
    for(let j=0;j<3;j++){const k=indices[i+j],[u,v]=local(a.getX(k),a.getZ(k));verts.push(p(u,Math.min(15.15,a.getY(k)-formerBase),v));uv.push(uv0.getX(k)*.43,uv0.getY(k)*.43);}
    const middle=verts[0].clone().add(verts[1]).add(verts[2]).multiplyScalar(1/3);
    if(Math.abs(middle.x)<15.95&&middle.z<37.7)continue;
    tri(...verts,roof,uv);
  }
  // The north roof faces the geyser basin. Its dormer arrangement is recorded
  // in the NPS Historic Structure Report; dimensions below are sight-matched.
  const span=15.55,front=4.65,ridge=21.15,back=38.8,eave=8.8,peak=28.65;
  const roofY=v=>eave+(peak-eave)*(v<=ridge?(v-front)/(ridge-front):(back-v)/(back-ridge));
  roofPlane(p(-span,eave,front),p(span,eave,front),p(span,peak,ridge),p(-span,peak,ridge));
  roofPlane(p(span,eave,back),p(-span,eave,back),p(-span,peak,ridge),p(span,peak,ridge));
  for(const x of [-15,15]){
    sheet(p(x,0,front+2),p(x,0,back-.5),p(x,eave,back-.5),p(x,eave,front+2),siding);
    tri(p(x,eave,front),p(x,eave,back),p(x,peak,ridge),siding,[0,0,13,0,6.2,7.2]);
    for(const [v1,h1,v2,h2] of [[front,eave,ridge,peak],[ridge,peak,back,eave]]){
      beam(p(x,h1,v1),p(x,h2,v2),.20,logDark);
    }
    // The gable ends are in permanent shade on the approach. Fit the
    // courses between the two roof slopes, leaving the window bands clear.
    const outside=x+Math.sign(x)*.086;
    for(let j=0;j<46;j++){
      const h=eave+.28+j*.414,f=(h+.20-eave)/(peak-eave);
      if([12.9,16.6,20.8].some(level=>Math.abs(level-h)<.91))continue;
      const left=front+(ridge-front)*f,right=back+(ridge-back)*f;
      if(right-left>.46)beam(p(outside,h,left),p(outside,h,right),.137,logLight,.87+.11*Math.cos(j*17));
    }
    for(const h of [12.9,16.6,20.8]){
      const half=9-(h-7)*.47;
      for(const y of [h-.86,h+.84])beam(p(outside,y,ridge-half-.74),p(outside,y,ridge+half+.74),.135,trim);
    }
    for(const h of [4.8,8.7,12.9,16.6,20.8]){const range=Math.max(1,9-(h-7)*.47);
      for(let v=ridge-range;v<=ridge+range+.1;v+=2.6){block(x+(x<0?-.04:.04),h,v,.12,1.5,1.20,trim);block(x+(x<0?-.12:.12),h,v,.055,1.25,.97,glass);}}
  }
  beam(p(-span,eave,front),p(span,eave,front),.24,logDark);
  const rimH=peak+.35;block(0,rimH,ridge,27.0,.52,2.25,trim);
  for(const z of [ridge-1,ridge+1]){
    beam(p(-13.45,rimH+1.09,z),p(13.45,rimH+1.09,z),.082,logDark);
    for(let x=-13.4;x<13.7;x+=1.50)beam(p(x,rimH,z),p(x,rimH+1.12,z),.055,trim);
  }
  function dormer(x,v,w,h,shed=false){
    const y=roofY(v)-.30,depth=(h+1.3)/1.17,z2=v+depth;
    sheet(p(x-w/2,y-.55,v),p(x+w/2,y-.55,v),p(x+w/2,y+h,v),p(x-w/2,y+h,v),siding,.51);
    for(const sign of [-1,1]){
      const sx=x+sign*w*.5;tri(p(sx,y,v),p(sx,y+h,v),p(sx,roofY(z2),z2),siding,[0,0,0,1,1,1]);
    }
    if(shed){
      sheet(p(x-w*.54,y+h+.16,v-.32),p(x+w*.54,y+h+.16,v-.32),p(x+w*.54,roofY(z2)+.12,z2),p(x-w*.54,roofY(z2)+.12,z2),roof);
      for(let i=-2;i<=2;i++){pane(x+i*w*.17,y+h*.55,v-.04,w*.12,h*.66);
        diamond(x+i*w*.17,y+h*.55,v-.185,w*.108,h*.62);}
    }else{
      const top=y+h+w*.43;
      tri(p(x-w/2,y+h,v),p(x+w/2,y+h,v),p(x,top,v),siding,[0,0,1,0,.5,.5]);
      for(const sign of [-1,1]){
        const edge=x+sign*(w*.5+.20);
        roofPlane(p(edge,y+h,v-.65),p(edge,roofY(z2),z2),p(x,top+.22,z2),p(x,top+.22,v-.65));
        beam(p(edge,y+h-.04,v-.88),p(edge,roofY(z2)-.03,z2),.11,logDark);
        beam(p(edge,y+h-.56,v+.02),p(edge,y+h-.01,v-.64),.09,logLight);
        beam(p(edge,y+h,v-.43),p(x,top+.20,v-.43),.10,trim);
      }
      beam(p(x,top+.26,v-1.04),p(x,top+.26,z2+.23),.14,logLight);
      pane(x,y+h*.56,v-.05,w*.62,h*.77);
      for(const offset of [-.162,.162])diamond(x+offset*w,y+h*.56,v-.201,w*.266,h*.70);
    }
  }
  for(const x of [-10,-5,0,5,10])dormer(x,5.3,3.6,2.1);
  for(const x of [4.4,9.2])dormer(x,9.95,2.7,1.65);
  for(const x of [-11.3,-8.1,8.1,11.3])dormer(x,14.40,2.56,1.45);
  dormer(0,14.55,10.2,1.28,true);
  // The covered drive and open observation deck extend across the mapped frontage.
  block(0,4.25,4.1,28.1,.55,8.3,planks);
  for(const z of [-.05,7.0])for(const x of [-12.7,-4.5,4.5,12.7]){
    for(let course=0;course<5;course++){
      const width=1.42-course*.07;const ht=.35;
      for(const sign of [-1,1]){
        const edge=sign*(width-.26)*.5;
        if(course%2)beam(p(x-width/2,.28+course*ht,z+edge),p(x+width/2,.28+course*ht,z+edge),.20,logDark);
        else beam(p(x+edge,.28+course*ht,z-width/2),p(x+edge,.28+course*ht,z+width/2),.20,logDark);
      }
    }
    block(x,1.18,z,.97,2.34,.95,stone,0,.83+.28*rng());beam(p(x,1.75,z),p(x,4.17,z),.39,logLight);
    for(const sign of [-1,1])beam(p(x,2.52,z),p(x+sign*1.24,4.12,z),.20,log);
  }
  for(const z of [0,4.65])beam(p(-14.04,4.19,z),p(14.04,4.19,z),.22,logDark);
  function rail(ax,az,bx,bz){
    const len=Math.hypot(bx-ax,bz-az),n=Math.ceil(len/2.2);
    for(const h of [4.66,5.61])beam(p(ax,h,az),p(bx,h,bz),.112,logLight);
    for(let i=0;i<=n*3;i++){
      const t=i/(n*3),x=ax+(bx-ax)*t,z=az+(bz-az)*t;
      beam(p(x,4.44,z),p(x+(i%3?.16*(rng()-.5):0),5.62,z+.11*(rng()-.5)),i%3?.061:.13,i%3?log:logLight,.77+.35*rng());
    }
  }
  rail(-13.8,0,13.8,0);rail(-13.8,0,-13.8,7);rail(13.8,0,13.8,7);
  for(const x of [-12.7,-6.4,0,6.4,12.7]){
    beam(p(x,4.52,5.1),p(x,8.64,5.1),.25,logLight);
    for(const k of [-1,1])beam(p(x,6.6,5.1),p(x+k*1.64,8.55,5.1),.145,log);
  }
  block(0,4.2,8.45,27.5,8.4,.55,siding);
  for(let i=0;i<28;i++){
    const h=.26+i*.30;beam(p(-13.68,h,8.10),p(13.68,h,8.10),.17,log,.75+.27*rng());
  }
  for(const x of [-10.2,-6.3,-2.4,2.4,6.3,10.2])pane(x,6.18,7.92,2.55,2.25,true);
  for(const x of [-8,0,8]){block(x,1.40,7.88,2.15,2.8,.21,trim);block(x,1.53,7.71,1.63,1.96,.11,glass);}
  // Shade the same timber and paving that form the porch. Measure
  // distances in the building's local frame, including the instanced logs.
  const lantern=material(0xffdea6);
  lantern.emissive.setRGB(3.2,1.05,.19);
  for(const x of [-8.6,0,8.6]){
    beam(p(x,3.44,1.45),p(x,4.04,1.45),.046,metal);
    block(x,3.28,1.45,.43,.53,.43,lantern);
    for(const h of [2.99,3.57])block(x,h,1.45,.56,.08,.56,metal);
  }
  // Reconstruct shaded brackets tucked against the upper porch posts.
  // Keep the fittings inside the existing roof and rail envelope.
  for(const x of [-12.7,-6.4,0,6.4,12.7]){
    beam(p(x,7.38,5.1),p(x,7.38,4.40),.051,metal);
    beam(p(x,7.38,4.40),p(x,7.10,4.40),.041,metal);
    block(x,6.93,4.40,.29,.38,.29,lantern);
    for(const h of [6.73,7.13])block(x,h,4.40,.40,.065,.40,metal);
  }
  // Keep both lights of each dormer together. The photographed leadwork
  // interrupts the warm fabric behind the pane as the viewing angle changes.
  sash.customProgramCacheKey=()=> 'faithful-upper-sashes';
  sash.onBeforeCompile=shader=>{
    const bridge='varying vec3 innBay;\n';
    shader.vertexShader=bridge+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ninnBay=position;');
    shader.fragmentShader=bridge+shader.fragmentShader.replace('#include <opaque_fragment>',`
      #include <opaque_fragment>
      vec2 bay=${windowImage?'vMapUv':'vec2(.5)'};
      float light=step(-.12,cos(3.14*floor(innBay.x/4.8+.5)+floor(innBay.z)));
      float rim=min(min(bay.x,1.-bay.x),min(bay.y,1.-bay.y));
      float bars=1.-smoothstep(.085,.19,diffuseColor.g);
      float fabric=.65+.35*smoothstep(.06,.37,rim);
      gl_FragColor.rgb+=vec3(1.83,.54,.086)*fabric*bars*light*smoothstep(0.,.055,rim);`);
  };
  // A paved drive passes between the piers. Its diffuse tone darkens below
  // the deck so that the porte-cochère reads as a sheltered entrance.
  const pavement=material(0x918776),covered=material(0x5d584d);
  for(const [lo,hi,mat] of [[-.5,1,pavement],[1,8.21,covered]]){
    const tile=(u,v)=>p(u,Math.max(-.30,world.elevation(centreX+cs*u+sn*v,centreZ-sn*u+cs*v)-base)+.075,v);
    sheet(tile(-14,lo),tile(14,lo),tile(14,hi),tile(-14,hi),mat);
  }
  // Lower north guest wings have projecting front gables and grouped windows.
  for(const [x,w,v] of [[-32,10.3,14.1],[-21.5,6.4,17.75],[25.6,6.2,17.6],[43.8,10.1,13.7]]){
    const e=9.1,top=e+w*.82,z2=v+10.3;
    block(x,4.5,v+.31,w,9,.72,siding);
    tri(p(x-w*.5,e,v),p(x+w*.5,e,v),p(x,top,v),siding,[0,0,w*.35,0,w*.175,(top-e)*.35]);
    for(const sign of [-1,1]){
      const ex=x+sign*(w*.5+.37);
      sheet(p(ex,e,v-.62),p(ex,e,z2),p(x,top,z2),p(x,top,v-.62),roof);
      beam(p(ex,e,v-.64),p(x,top,v-.64),.14,trim);
    }
    for(const h of [3.0,6.5,10.4])for(const j of (h<9?[-.25,0,.25]:[-.13,.13]))pane(x+j*w,h,v-.14,w*.16,h<9?1.60:1.13);
  }
  const chimneyX=12.1,chimneyZ=22.30;
  block(chimneyX,26.8,chimneyZ,2.64,9.5,2.12,stone);
  for(let row=0;row<18;row++){
    for(let j=0;j<3;j++){const w=.89;block(chimneyX+(j-1)*w,20.02+row*.60,chimneyZ-1.09,w-.045,.55,.13,stone,0,.62+.48*rng());}
    for(let j=0;j<2;j++)block(chimneyX+1.36,20.02+row*.60,chimneyZ+(j-.5),.12,.55,.96,stone,0,.65+.44*rng());
  }
  block(chimneyX,31.0,chimneyZ,2.95,.29,2.43,trim);
  // Eight poles visible in the NPS front elevation rise from the ridge deck.
  const poles=[-13,-10.25,-5.65,-2.9,2.55,5.3,10.25,13];
  const poleTop=rimH+9.45;
  for(const x of poles){
    beam(p(x,rimH+.12,ridge),p(x,poleTop,ridge),.07,metal);
    block(x,poleTop+.12,ridge,.236,.25,.236,metal);
  }
  const red=material(0x903d3d),ivory=material(0xe2d9c5),blue=material(0x3d5169);
  function flagStrips(x,y,z,pattern){
    for(let s=0;s<13;s++)for(let part=0;part<5;part++){
      const a=part/5,b=(part+1)/5;
      const strength=.61+.22*Math.cos(x*3.61);
      const wave=t=>t*(.33*Math.sin(t*5.2+x*1.9)+.12);
      const reach=t=>1.85*t*strength;
      const drop=t=>t*(.16+.28*Math.sin(t*2.5+x));
      const yy=y-1.18*s/13;
      sheet(p(x+reach(a),yy-drop(a),z+wave(a)),p(x+reach(b),yy-drop(b),z+wave(b)),p(x+reach(b),yy-drop(b)-.091,z+wave(b)),p(x+reach(a),yy-drop(a)-.091,z+wave(a)),pattern===0?(part<2&&s<7?blue:s%2?ivory:red):pattern===1?red:blue,1);
    }
  }
  poles.forEach((x,i)=>flagStrips(x,poleTop-.17,ridge,[0,2,1,2,2,1,2,2][i]));
  // Reconstruct the turnaround from the porte-cochère, following local
  // grade. Keep the loop clear in front of the timber columns.
  const asphalt=material(0x504d49),curb=material(0xab9e8c),stripe=material(0xdfd4b0);
  // Each sheet spans a single lane. Its cross coordinate follows the
  // curved grade, keeping the polished wheel paths continuous around bends.
  asphalt.customProgramCacheKey=()=>'faithful-turnaround';
  asphalt.onBeforeCompile=shader=>{
    const link='varying float laneOffset;\n';
    shader.vertexShader=link+shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      laneOffset=uv.y/0.39;`);
    shader.fragmentShader=link+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float tire=abs(abs(laneOffset-1.75)-.81);
      float width=max(.035,.48*fwidth(laneOffset));
      float polish=1.-smoothstep(.11-width,.29+width,tire);
      float margin=smoothstep(1.29,1.75,abs(laneOffset-1.75));
      diffuseColor.rgb*=1.41-.54*polish-.42*margin;
    `);
  };
  const pointOnGrade=(x,z,h)=>{
    const pos=point(x,0,z);
    return p(x,world.elevation(pos.x,pos.z)-base+h,z);
  };
  const path=(a,r,h)=>pointOnGrade(29*Math.cos(a)+r*Math.cos(a),-26+(22+r)*Math.sin(a),h);
  for(let j=0;j<112;j++){
    const a=2*Math.PI*j/112,b=2*Math.PI*(j+1)/112;
    for(const [m,l,r,y] of [[asphalt,-3.5,0,.34],[asphalt,0,3.5,.34],[curb,-4.35,-3.5,.43],[curb,3.5,5.6,.43]]){
      sheet(path(a,l,y),path(b,l,y),path(b,r,y),path(a,r,y),m);
    }
    for(const side of [-1,1]){
      const d=side*3.5;
      sheet(path(a,d,.30),path(b,d,.30),path(b,d,.44),path(a,d,.44),curb);
      beam(path(a,d,.44),path(b,d,.44),.105,stone);
    }
    if(j%3===0)sheet(path(a,-.07,.374),path(b,-.07,.374),path(b,.07,.374),path(a,.07,.374),stripe);
  }
  // Follow the public walkway through the centre of the turning circle.
  for(let i=0;i<18;i++){
    const z=-43.5+i*1.94;
    sheet(pointOnGrade(-1.2,z,.42),pointOnGrade(1.2,z,.42),pointOnGrade(1.2,z+1.93,.42),pointOnGrade(-1.2,z+1.93,.42),curb);
  }
  for(const mat of [photographedRoof,siding,wingSiding,planks,logLight,logDark,log,stone,trim,metal,covered,pavement,lantern]){
    mat.customProgramCacheKey=()=>mat===lantern?'faithful-lantern':'faithful-covered-drive';
    mat.onBeforeCompile=shader=>{
      const bridge='varying highp vec3 porchPoint;\n';
      shader.vertexShader=bridge+shader.vertexShader.replace('#include <project_vertex>',`
        #include <project_vertex>
        #ifdef USE_INSTANCING
          porchPoint=(instanceMatrix*vec4(transformed,1.)).xyz;
        #else
          porchPoint=transformed;
        #endif`);
      shader.fragmentShader=bridge+shader.fragmentShader.replace('#include <opaque_fragment>',`
        #include <opaque_fragment>
        vec3 lightOffset=porchPoint-vec3(8.6*clamp(floor(porchPoint.x/8.6+.5),-1.,1.),3.28,1.45);
        float pool=max(.0,1.-smoothstep(3.65,6.35,length(lightOffset)));
        float falloff=pool/(.76+dot(lightOffset,lightOffset));
        float ceiling=1.-smoothstep(3.98,4.38,porchPoint.y);
        gl_FragColor.rgb+=diffuseColor.rgb*vec3(13.,4.52,1.04)*falloff*ceiling;
        float bracket=6.35*clamp(floor(porchPoint.x/6.35+.5),-2.,2.);
        vec3 upper=porchPoint-vec3(bracket,6.93,4.40);
        float beam=(1.-smoothstep(2.1,5.6,length(upper)))/(.65+dot(upper,upper));
        gl_FragColor.rgb+=diffuseColor.rgb*vec3(10.8,3.83,.69)*beam;
        // Soft light reflected up from the courtyard reveals the shadowed
        // gable. Its contribution follows the wall instead of the viewer.
        float gable=(1.-smoothstep(.24,.88,abs(abs(porchPoint.x)-15.)))*
          smoothstep(7.3,10.,porchPoint.y)*smoothstep(4.5,7.,porchPoint.z);
        gl_FragColor.rgb+=vec3(.39,.43,.53)*diffuseColor.rgb*gable;
        ${mat===lantern?'gl_FragColor.rgb+=vec3(2.,.59,.067);':''}`);
    };
  }
  // The measured wings, gables, dormers, and the open drive replace the
  // old roof triangles together. Index the rendered surfaces once so the
  // eagle can cross the deck below the old eave without hitting a ghost roof.
  const fitted=window.makeYellowstoneSurfaceIndex(3);
  for(const [mat,data] of skins){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(data.xyz,3));g.setAttribute('uv',new T.Float32BufferAttribute(data.uv,2));g.computeVertexNormals();
    const m=new T.Mesh(g,mat);
    if(mat===asphalt||mat===curb||mat===stripe)m.name='Old Faithful · paved forecourt';
    if(mat===photographedRoof||mat===roof)m.name='Old Faithful · cedar shingle roof';
    fitted.registerSurface(g.attributes.position.array);
    group.add(m);
  }
  const topFace=[0,1,2,1,3,2];
  for(const r of rows.values()){
    const m=new T.InstancedMesh(r.geo,r.mat,r.items.length);
    r.items.forEach(([matrix,tint],i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,new T.Color(tint,tint,tint));});
    // Sills and glazing sit beneath the eaves. Include exposed horizontal
    // beams, the deck, chimney crown, poles and raised roof trim.
    const pos=r.geo.attributes.position;
    const transformed=new Float32Array(pos.count*3),temp=new T.Vector3();
    for(const [matrix] of r.items){
      const e=matrix.elements;
      if(e[13]+.5*Math.abs(e[5])<8 && r.mat!==planks && r.mat!==logLight)continue;
      if(r.geo===box){
        // Every block is upright, including the yawed guest wing fascia.
        for(let i=0;i<4;i++){
          temp.set((i&1) ? .5 : -.5,.5,(i&2) ? .5 : -.5).applyMatrix4(matrix).toArray(transformed,i*3);
        }
        fitted.registerSurface(transformed,topFace);
      }else{
        for(let i=0;i<pos.count;i++)temp.fromBufferAttribute(pos,i).applyMatrix4(matrix).toArray(transformed,i*3);
        fitted.registerSurface(transformed,r.geo.index.array);
      }
    }
    m.computeBoundingSphere();group.add(m);
  }
  // The original pane batch is shared by all of Yellowstone. Only the panes
  // belonging to the removed block across the covered driveway are omitted.
  const oldPanes=site.getObjectByName('Yellowstone · timber building windows');
  if(oldPanes){
    const keep=[],matrix=new T.Matrix4(),tmp=new T.Vector3();
    for(let i=0;i<oldPanes.count;i++){oldPanes.getMatrixAt(i,matrix);tmp.setFromMatrixPosition(matrix);const [u,v]=local(tmp.x,tmp.z);
      if(insideInn(tmp.x,tmp.z,.6))continue;
      if(originalSet.slice(2).some(o=>{const g=o.geometry;g.computeBoundingBox();const b=g.boundingBox;return !o.position.lengthSq()&&tmp.x>=b.min.x-.22&&tmp.x<=b.max.x+.22&&tmp.z>=b.min.z-.22&&tmp.z<=b.max.z+.22&&tmp.y>=b.min.y-.22&&tmp.y<=b.max.y+.22;}))continue;
      keep.push(matrix.clone());}
    const visiblePanes=new T.InstancedMesh(oldPanes.geometry,oldPanes.material,keep.length);keep.forEach((m,i)=>visiblePanes.setMatrixAt(i,m));
    visiblePanes.computeBoundingSphere();site.add(visiblePanes);originalSet.push(oldPanes);group.userData.panes=visiblePanes;
  }
  function setEnabled(on){
    group.visible=on;
    for(const mesh of originalSet)mesh.visible=!on;
    if(group.userData.panes)group.userData.panes.visible=on;
  }
  setEnabled(false);
  function point(u,h,v){return p(centreX+cs*u+sn*v,base+h,centreZ-sn*u+cs*v);}
  function clearance(x,z){
    if(!group.visible||x< -710||x> -450||z< -50||z>135)return -Infinity;
    const [u,v]=local(x,z);
    return base+fitted.clearance(u,v);
  }
  const roofTrees=(world.yellowstone?.structureRoots||[]).filter(([x,z])=>insideInn(x,z)).length;
  return {setEnabled,group,point,base,roofTrees,clearance,meshes:group.children.length,instances:[...rows.values()].reduce((n,r)=>n+r.items.length,0)};
};
