/* The two town landings and three historic roof profiles. Distances are metres. */
window.shorelineSites=(()=>{
  const regions=[['station',-12487,-3418,28],['depot',4980,11980,19],['bandstand',5107,11923,12]];
  const title='world-buildings/eastern/shoreline-roofs.webp';
  function roofBatch(T,mat,center,faces,sections,materials){
    if(mat!=='roof'&&mat!=='bandCover')return false;
    const p=center(...faces[0][0]);
    const i=regions.findIndex(([k,x,z,h])=>Math.abs(p[0]-x)<h&&Math.abs(p[2]-z)<h);
    if(i<0)return false;
    const key='registeredLakeRoof';
    if(!materials[key]){
      const tex=new T.TextureLoader().load(window.aerieAssetURL?.(title)||title);
      tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=6;
      materials[key]=new T.MeshStandardMaterial({map:tex,roughness:.89,side:T.DoubleSide});
    }
    if(!sections.has(key))sections.set(key,{p:[],uv:[]});
    const bin=sections.get(key),[,x,z,h]=regions[i];
    for(const points of faces)for(const j of points.length===4?[0,1,2,0,2,3]:[0,1,2]){
      const pt=center(...points[j]);bin.p.push(...pt);
      // Normalize optical reflectance in the bake. Small regional crops keep roofs from picking up road or dock colors.
      const u=Math.max(.004,Math.min(.996,(pt[0]-x+h)/(h*2))),v=Math.max(.004,Math.min(.996,(pt[2]-z+h)/(h*2)));
      bin.uv.push((i+u)/3,1-v);
    }return true;
  }
  function model(T,parent,name,x,z,floor){
    const root=new T.Group();root.name=name;root.position.set(x,floor,z);parent.add(root);
    let tr=0;const bins={},color=new T.Color(),assets={timber:'building-boards.webp',shingle:'building-shingles.webp',stone:'building-fieldstone.webp',brick:'keene-brick.webp',siding:'building-clapboard.webp'},uvSet=[[0,0],[1,0],[1,1],[0,1]];
    function face(mat,tint,p,uv){const bin=bins[mat]??=( {p:[],c:[],uv:[]} );color.setHex(tint);for(const j of p.length===4?[0,1,2,0,2,3]:[0,1,2]){bin.p.push(...p[j]);bin.c.push(color.r,color.g,color.b);bin.uv.push(...(uv||uvSet)[j]);}tr+=p.length-2;}
    function beam(a,b,w,h,mat,col){
      const p=new T.Vector3(...a),q=new T.Vector3(...b),v=q.clone().sub(p).normalize(),side=new T.Vector3(0,1,0).cross(v);
      if(side.lengthSq()<.001)side.set(1,0,0);side.normalize().multiplyScalar(w/2);const up=v.clone().cross(side).normalize().multiplyScalar(h/2);
      const ends=[p,q].map(n=>[[1,1],[-1,1],[-1,-1],[1,-1]].map(([s,t])=>n.clone().addScaledVector(side,s).addScaledVector(up,t).toArray()));
      for(let i=0;i<4;i++){const j=(i+1)%4;face(mat,col,[ends[0][i],ends[1][i],ends[1][j],ends[0][j]]);}
    }
    const prism=(x0,x1,z0,z1,lo,hi,mat,col)=>{const q=[[x0,z0],[x1,z0],[x1,z1],[x0,z1]],b=q.map(([u,v])=>[u,lo,v]),t=q.map(([u,v])=>[u,hi,v]);face(mat,col,[t[0],t[3],t[2],t[1]]);for(let i=0;i<4;i++){const j=(i+1)%4;face(mat,col,[b[i],b[j],t[j],t[i]]);}};
    function stage(r,lo,hi,col,mat){for(const tri of T.ShapeUtils.triangulateShape(r.map(q=>new T.Vector2(...q)),[])){const pt=tri.map(i=>[r[i][0],hi,r[i][1]]);face(mat,col,pt,pt.map(q=>[q[0]/2,q[2]/2]));}for(let i=0;i<r.length;i++){const a=r[i],b=r[(i+1)%r.length];face(mat,col,[[...a.slice(0,1),lo,a[1]],[b[0],lo,b[1]],[b[0],hi,b[1]],[a[0],hi,a[1]]]);}}
    function finish(){for(const [k,v] of Object.entries(bins)){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v.p,3));g.setAttribute('color',new T.Float32BufferAttribute(v.c,3));g.setAttribute('uv',new T.Float32BufferAttribute(v.uv,2));g.computeVertexNormals();g.computeBoundingSphere();
      const file=assets[k];let map=null;if(file){map=new T.TextureLoader().load(window.aerieAssetURL?.(file)||file);map.wrapS=map.wrapT=T.RepeatWrapping;map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;}
      const mesh=new T.Mesh(g,new T.MeshStandardMaterial({map,side:T.DoubleSide,roughness:k==='metal'?.56:.86,metalness:k==='metal'?.23:0,vertexColors:true}));mesh.receiveShadow=true;root.add(mesh);}
      root.userData.architecture={triangles:tr,draws:Object.keys(bins).length};return root;}
    return {root,face,beam,stage,prism,finish};
  }
  function town(T,scene,place,x,z,r,elevation,caps){
    if(place==='hesky'){
      // Six-inch NH orthophoto and 102 local lidar returns locate the open shoreline overlook.
      const y=elevation(x,z)+.19,m=model(T,scene,'Hesky Park · surveyed shoreline overlook',x,z,y);
      const ring=[[-3.02,-1.93],[-.42,-3.03],[1.96,-1.88],[2.65,.57],[1.09,2.79],[-1.36,3.30]];
      m.stage(ring,-.6,-.04,0xa6a297,'stone');m.stage(ring,-.04,.04,0xbdc0b6,'trim');
      for(let i=0;i<ring.length-1;i++){const a=ring[i],b=ring[i+1],L=Math.hypot(b[0]-a[0],b[1]-a[1]),p=(u,h)=>[a[0]+(b[0]-a[0])*u,h,a[1]+(b[1]-a[1])*u];
        m.beam(p(0,.97),p(1,.97),.08,.095,'metal',0x646b67);m.beam(p(0,.18),p(1,.18),.055,.06,'metal',0x737873);
        for(let k=0;k<Math.ceil(L/.74);k++){const f=k/Math.ceil(L/.74);m.beam(p(f,.05),p(f,.99),.072,.072,'metal',0x596361);}
      }
      const guide=m.finish().userData.architecture;caps.push({x,z,r:3.1,floor:y,peak:y+.99,eave:y+.93,support(X,Z){
        const u=X-x,v=Z-z;let hit=false;
        for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>v)!==(b[1]>v)&&u<(b[0]-a[0])*(v-a[1])/(b[1]-a[1])+a[0])hit=!hit;}
        if(!hit)return -Infinity;
        for(let i=0;i<ring.length-1;i++){const a=ring[i],b=ring[i+1],dx=b[0]-a[0],dz=b[1]-a[1],f=Math.max(0,Math.min(1,((u-a[0])*dx+(v-a[1])*dz)/(dx*dx+dz*dz)));if(Math.hypot(u-a[0]-f*dx,v-a[1]-f*dz)<.11)return y+.99;}
        return y+.04;
      }});return guide;
    }
    // Friends of the Bandstand photograph shows a square-column octagon on a stepped plinth.
    const y=elevation(x,z)+.34,m=model(T,scene,'Cate Park · Wolfeboro Community Bandstand',x,z,y);
    const roof=[],base=[];const rot=.075;for(let i=0;i<8;i++){const a=(i+.5)*Math.PI/4+rot;base.push([Math.sin(a)*r,Math.cos(a)*r]);roof.push([Math.sin(a)*(r+.28),Math.cos(a)*(r+.28)]);}
    m.stage(base.map(q=>q.map(v=>v*1.09)),-1.05,-.13,0x7a7d72,'stone');m.stage(base.map(q=>q.map(v=>v*1.05)),-.12,-.003,0xb1ad9a,'trim');m.stage(base,0,.13,0xa39178,'timber');
    const eave=3.20,peak=4.93;for(let i=0;i<8;i++){const a=base[i],b=base[(i+1)%8],A=roof[i],B=roof[(i+1)%8],L=Math.hypot(b[0]-a[0],b[1]-a[1]),p=(f,h)=>[a[0]+(b[0]-a[0])*f,h,a[1]+(b[1]-a[1])*f];
      const P=(f,h)=>[A[0]+(B[0]-A[0])*f,h,A[1]+(B[1]-A[1])*f];
      for(const [lo,hi,w] of [[.125,.24,.30],[.24,2.66,.225],[2.63,2.79,.28],[2.78,3.02,.32]])m.prism(a[0]-w/2,a[0]+w/2,a[1]-w/2,a[1]+w/2,lo,hi,'trim',0xeae5d7);
      const open=i===2||i===3||i===4;
      if(!open){m.beam(p(.02,.30),p(.98,.30),.09,.095,'trim',0xd9dbcf);m.beam(p(.02,1.02),p(.98,1.02),.105,.10,'trim',0xe5e4d7);
        for(let d=.19;d<L-.1;d+=.145)m.beam(p(d/L,.31),p(d/L,1.0),.035,.038,'trim',0xdddfd0);}
      m.beam(p(0,2.69),p(1,2.69),.10,.09,'trim',0xd1d5c7);m.beam(p(0,3.01),p(1,3.01),.17,.14,'trim',0xe2e1cc);
      for(let d=.18;d<L-.07;d+=.105)m.beam(p(d/L,2.73),p(d/L,3.01),.036,.037,'trim',0xe1e4d0);
      for(const f of [0,1]){const s=f===0?1:-1;m.beam(p(f,2.35),p(f+s*.14,2.72),.09,.095,'trim',0xd5d8c7);}
      m.beam(P(0,3.14),P(1,3.14),.21,.21,'trim',0xe6e3d1);m.beam(P(0,3.24),P(1,3.24),.25,.06,'trim',0xefead5);
      m.face('shingle',0x989a8b,[[A[0],3.26,A[1]],[B[0],3.26,B[1]],[0,peak,0]],[[0,0],[L*.7,0],[L*.35,r*.8]]);
      m.beam([A[0],3.27,A[1]],[0,peak+.01,0],.087,.055,'trim',0x7a7e70);
      m.face('timber',0x9e8164,[[A[0],3.095,A[1]],[B[0],3.095,B[1]],[0,3.70,0]]);
      if(i===3){const cv=document.createElement('canvas');cv.width=512;cv.height=64;const ctx=cv.getContext('2d');ctx.fillStyle='#3e4340';ctx.fillRect(0,0,512,64);ctx.strokeStyle='#b8ab86';ctx.strokeRect(5,5,502,54);ctx.font='27px Georgia';ctx.fillStyle='#e9e0cc';ctx.textAlign='center';ctx.fillText('Wolfeboro Community Bandstand',256,40);
        const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;const gg=new T.BufferGeometry(),p0=p(.17,2.74),p1=p(.83,2.74),p2=p(.83,2.99),p3=p(.17,2.99);const out=new T.Vector3(a[0]+b[0],0,a[1]+b[1]).normalize();
        const pos=[p0,p1,p2,p0,p2,p3].flatMap(q=>[q[0]+out.x*.112,q[1],q[2]+out.z*.112]);gg.setAttribute('position',new T.Float32BufferAttribute(pos,3));gg.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,1,1,0,0,1,1,0,1],2));gg.computeVertexNormals();m.root.add(new T.Mesh(gg,new T.MeshStandardMaterial({map:tex,side:T.DoubleSide,roughness:.83})));
      }
    }
    m.beam([0,peak,0],[0,peak+.32,0],.055,.055,'metal',0x777569);const survey=m.finish().userData.architecture;survey.triangles+=2;survey.draws++;caps.push({x,z,r:r+.28,floor:y,peak:y+peak+.32,eave:y+eave});return survey;
  }
  function rotary(T,scene,r){
    if(Math.abs(r.center[0]+15575.4)>.15||Math.abs(r.center[1]+9094.5)>.15)return false;
    const x=-15574.75,z=-9095.25,y=r.base,m=model(T,scene,'Hesky Park · Rotary timber pavilion',x,z,y),ax=.9182,az=.3962;
    const P=(u,h,v)=>[ax*u-az*v,h,az*u+ax*v],post=0xc18a58,wood=0xd4a16b,base=0xd0bb99;
    const beam=(a,b,w,h,c=wood,kind='trim')=>m.beam(P(...a),P(...b),w,h,kind,c);
    const face=(v,c,kind='shingle')=>m.face(kind,c,v.map(a=>P(...a)),v.map(v=>[v[0]*.52+v[2]*.12,v[1]*.49+v[2]*.39]));
    const outline=[[-6.52,-2.41],[6.52,-2.41],[6.52,2.41],[2.18,2.41],[2.18,5.00],[-2.18,5.00],[-2.18,2.41],[-6.52,2.41]];m.stage(outline.map(v=>{const pt=P(v[0],0,v[1]);return [pt[0],pt[2]];}),-.25,.15,base,'stone');
    const top=2.95,ridge=4.05,frontRidge=4.66;
    const end=(u,side)=>{beam([u,.13,side*2],[u,2.94,side*2],.235,.235,post);beam([u,2.22,side*2],[u+(u<0?.60:-.60),2.89,side*2],.16,.17,wood);};
    for(const u of [-6.05,-2.08,2.08,6.05])for(const side of [-1,1])end(u,side);
    for(const v of [-2.05,2.02,4.58]){beam([-2.05,.14,v],[-2.05,3.0,v],.25,.26,post);beam([2.05,.14,v],[2.05,3.0,v],.25,.26,post);beam([-2.05,2.92,v],[2.05,2.92,v],.21,.23);
      for(const s of [-1,1]){beam([s*2.18,2.96,v],[0,4.42,v],.16,.20);beam([s*1.69,3.09,v],[0,4.06,v],.12,.13);};beam([0,2.97,v],[0,4.43,v],.17,.16);}
    for(const s of [-1,1]){beam([-6.42,top-.09,s*2.1],[6.42,top-.09,s*2.1],.22,.21,post);
      face([[-6.52,top,s*2.48],[6.52,top,s*2.48],[6.52,ridge,0],[-6.52,ridge,0]],0x96998f);beam([-6.52,top-.04,s*2.48],[6.52,top-.04,s*2.48],.14,.18,wood);
      face([[s*2.43,top,5.0],[s*2.43,top,-2.53],[0,frontRidge,-2.53],[0,frontRidge,5.0]],0x98988b);beam([s*2.43,top,5.0],[0,frontRidge,5.0],.16,.19,wood);}
    for(const u of [-4,0,4]){beam([u-.92,.94,0],[u+.92,.94,0],.80,.12,0xb59c77);for(const v of [-.65,.65]){beam([u-.91,.55,v],[u+.91,.55,v],.29,.11,0xa38461);for(const h of [-.62,.62])beam([u+h,.17,v],[u+h,.89,v*.38],.10,.12,wood);}}
    r.eave=top;r.rise=1.71;r.shoreNative=true;
    r.measuredHeight=(X,Z)=>{const dx=X-x,dz=Z-z,u=dx*ax+dz*az,v=-dx*az+dz*ax;let height=top+(ridge-top)*Math.max(0,1-Math.abs(v)/2.48);if(Math.abs(u)<=2.43&&v>=-2.53&&v<=5.0)height=Math.max(height,top+(frontRidge-top)*(1-Math.abs(u)/2.43));return y+height;};
    r.shoreArchitecture=m.finish().userData.architecture;return true;
  }
  function waterfront(T,scene,features,grade,water,stationRoof){
    // Structural additions use the same local axes and elevations as the retained measured models.
    const site=features.weirs.station,x=site.reduce((s,v)=>s+v[0],0)/4,z=site.reduce((s,v)=>s+v[1],0)/4;
    const dx=(site[1][0]-site[0][0]),dz=(site[1][1]-site[0][1]),l=Math.hypot(dx,dz),ux=dx/l,uz=dz/l;
    const G=Math.max(...site.map(q=>grade(...q)))+.45,m=model(T,scene,'Weirs station · eave and platform joinery',x,z,G),P=(u,h,v)=>[u*ux-v*uz,h,u*uz+v*ux],cream=0xd9dbcc;
    const w=Math.hypot(site[3][0]-site[0][0],site[3][1]-site[0][1])/2+.17;
    for(const s of [-1,1]){for(let u=-l/2+.62;u<l/2-.35;u+=.78)m.beam(P(u,3.38,s*(w+.015)),P(u,3.66,s*(w-.72)),.095,.13,'trim',cream);
      m.beam(P(-l/2,3.49,s*(w+.088)),P(l/2,3.49,s*(w+.088)),.105,.105,'metal',0xbfc3b8);
      for(const u of [-l/2+.7,l/2-.65])m.beam(P(u,.27,s*(w-.33)),P(u,3.47,s*(w-.33)),.074,.079,'metal',0xa8b0a7);}
    const vent=P(-8.8,0,-2.4),h=stationRoof(x+vent[0],z+vent[2])-G;
    if(Number.isFinite(h)){m.prism(vent[0]-.34,vent[0]+.34,vent[2]-.30,vent[2]+.30,h-.04,h+.27,'metal',0xa6aba4);m.prism(vent[0]-.43,vent[0]+.43,vent[2]-.39,vent[2]+.39,h+.25,h+.36,'metal',0xd7d9c9);}
    m.finish();
    const dep=model(T,scene,'Alton depot · porch framing and shingle trim',4979.52,11979.83,156.10),Q=(u,h,v)=>[.543*u+.83975*v,h,.83975*u-.543*v],W=3.9624,L=7.62;
    for(const [outer,inner,height] of [[-6.96,-5.88,2.47],[7.89,6.4,1.82]])for(let u=outer<0?-L-.27:-L-3.2;u<=L+.28;u+=.59)dep.beam(Q(u,height-.15,outer),Q(u,height+.18,inner),.09,.13,'trim',0xb7bdb1);
    for(const s of [-1,1]){const u=s*L;
      for(const h of [2.85,3.0])dep.beam(Q(u+.09*s,h,-W),Q(u+.09*s,h,W),.08,.075,'trim',0xefebd8);
      for(const t of [-1,1]){dep.beam(Q(u+.2*s,2.95,t*W),Q(u+.2*s,7.04,0),.115,.13,'trim',0xe3dec8);dep.beam(Q(u+.08*s,.19,t*(W-.13)),Q(u+.08*s,2.88,t*(W-.13)),.14,.13,'trim',0xe5e3d5);}}
    dep.finish();const b=features.alton.bandstand,xb=b.reduce((a,q)=>a+q[0],0)/4,zb=b.reduce((a,q)=>a+q[1],0)/4;
    const band=model(T,scene,'Alton water bandstand · weatherboard and landing structure',xb,zb,water+.40),dv=[b[1][0]-b[0][0],b[1][1]-b[0][1]],len=Math.hypot(...dv),wid=Math.hypot(b[3][0]-b[0][0],b[3][1]-b[0][1]),B=(u,h,v)=>[dv[0]/len*u-dv[1]/len*v,h,dv[1]/len*u+dv[0]/len*v];
    for(const axis of [0,1])for(const s of [-1,1]){const aa=(axis?wid:len)*.451,bb=(axis?len:wid)*.447;const v=(t,h,off=0)=>axis?B(s*(bb+off),h,t):B(t,h,s*(bb+off));
      for(const [p,q] of axis===0&&s<0?[[-aa,-.74],[.74,aa]]:[[-aa,aa]]){for(const k of [.11,.245,.375,.51])band.beam(v(p,k,.07),v(q,k,.07),.049,.055,'trim',0xd5dac7);band.beam(v(p,.662,.08),v(q,.662,.08),.12,.08,'trim',0xe4e7d7);}
      for(let t=-aa+.23;t<aa;t+=.51)band.beam(v(t,2.38,.32),v(t,2.70,-.42),.085,.10,'trim',0xc6cbb8);
    }
    for(const u of [-1.2,1.2])band.beam(B(u,.09,-3.17),B(u,.78,-3.17),.075,.08,'metal',0xb1b5ad);
    band.finish();
  }
  return {model,roofBatch,town,rotary,waterfront};
})();
