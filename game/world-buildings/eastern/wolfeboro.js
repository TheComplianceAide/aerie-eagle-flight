/* Wolfeboro Historic Area Form, photographs 112 and 168. Keep the original registered LiDAR/orthophoto roof meshes and Marker 21 lakeside frontage. */
window.wolfeboroArchitecture=function(T,scene,r,groundFloor){
  const [cx,cz]=r.center,isPost=Math.abs(cx-7361.6)<.15&&Math.abs(cz+335.6)<.15;
  if(!isPost&&(Math.abs(cx-7322.3)>.15||Math.abs(cz+280.1)>.15))return false;
  if(!r.measuredHeight)return false;
  const name=isPost?'Wolfeboro U.S. Post Office':'Peavey (Avery) Block',m=window.shorelineSites.model(T,scene,name,cx,cz,r.base);
  const p=r.p,original=r.measuredHeight,areas=[],floor=groundFloor-r.base,cream=0xe9e7d6,stone=0xc5beb0,glass=0x506875,iron=0x41494a;
  function frame(i){
    const a=p[i],b=p[(i+1)%p.length],L=Math.hypot(b[0]-a[0],b[1]-a[1]),ux=(b[0]-a[0])/L,uz=(b[1]-a[1])/L;
    function at(u,h,v=0){return [a[0]-cx+u*ux-v*uz,h,a[1]-cz+u*uz+v*ux];}
    function wall(u0,u1,lo,hi,d,mat,c){
      m.face(mat,c,[at(u0,lo,d),at(u1,lo,d),at(u1,hi,d),at(u0,hi,d)],[[u0/2.55,lo/2.55],[u1/2.55,lo/2.55],[u1/2.55,hi/2.55],[u0/2.55,hi/2.55]]);
    }
    function box(u0,u1,lo,hi,d0,d1,mat,c){
      const plan=[[u0,d0],[u1,d0],[u1,d1],[u0,d1]],lower=plan.map(q=>at(q[0],lo,q[1])),upper=plan.map(q=>at(q[0],hi,q[1]));
      m.face(mat,c,[upper[0],upper[3],upper[2],upper[1]]);
      for(let j=0;j<4;j++){const n=(j+1)%4;m.face(mat,c,[lower[j],lower[n],upper[n],upper[j]]);}
    }
    const beam=(u,h,v,U,H,V,w,t,mat,c)=>m.beam(at(u,h,v),at(U,H,V),w,t,mat,c);
    const height=(u,v=0)=>{const pt=at(u,0,v);return original(pt[0]+cx,pt[2]+cz)-r.base;};
    const roof=(u,v,dh=0)=>at(u,height(u,v)+dh,v);
    function sash(u,lo,w,h,subdivide=true){
      const l=u-w/2,b=u+w/2,t=lo+h;
      wall(l-.12,b+.12,lo-.10,t+.10,.04,'trim',cream);wall(l,b,lo,t,.068,'glass',glass);
      box(l-.15,b+.15,lo-.13,lo+.008,.045,.18,'trim',isPost?stone:cream);
      wall(l,b,lo+h*.47,lo+h*.50,.083,'trim',cream);
      if(subdivide){for(const f of [1/3,2/3])wall(l+w*f-.017,l+w*f+.017,lo,t,.086,'trim',cream);
        for(const f of [.23,.72])wall(l,b,lo+h*f-.021,lo+h*f+.021,.086,'trim',cream);}
    }
    return {at,wall,box,beam,height,roof,sash,L,ux,uz};
  }
  function insetSolid(f,us,vs,lo,hi,col){
    f.box(us[0],us[1],lo,hi,vs[0],vs[1],'metal',col);
    const a=f.at(us[0],0,vs[0]);areas.push({x:a[0]+cx,z:a[2]+cz,ux:f.ux,uz:f.uz,w:us[1]-us[0],d:vs[1]-vs[0],h:hi+r.base});
  }
  const street=isPost?frame(6):null;
  function hip(u,d){const end=Math.max(0,Math.min(1,d/3.0,(6.1-d)/3.1,(u+.2)/3.1,(street.L+.2-u)/3.1));return 5.84+.28*d/6.1+2.13*end;}
  function parapet(f,u){
    if(isPost){const at=f.at(u,0),a=street.at(0,0),dx=at[0]-a[0],dz=at[2]-a[2],s=dx*street.ux+dz*street.uz,d=dx*street.uz-dz*street.ux;
      if(d>=-.12&&d<=6.10)return hip(s,Math.max(d,0));}
    return f.height(u,-.20);
  }
  for(let i=0;i<p.length;i++){
    const f=frame(i),L=f.L,color=isPost?0xe5b8a6:0xe1c388;
    // Native lidar roofs step down at the Post Office sorting/loading annex. The wall follows those returns.
    for(let j=0,n=Math.ceil(L/.85);j<n;j++){
      const a=j*L/n,b=(j+1)*L/n,l=parapet(f,a),h=parapet(f,b);
      m.face(isPost?'brick':'siding',color,[f.at(a,.15),f.at(b,.15),f.at(b,h-.03),f.at(a,l-.03)],[[a/2.6,.05],[b/2.6,.05],[b/2.6,h/2.6],[a/2.6,l/2.6]]);
      if(isPost&&i!==6){m.beam(f.at(a,l-.06,.01),f.at(b,h-.06,.01),.20,.15,'trim',0xad9d8c);}
    }
    f.wall(0,L,floor,.16,0,'stone',stone);
    if(!isPost&&i!==1){
      f.box(-.08,L+.08,10.83,11.02,-.18,.22,'trim',cream);f.box(-.13,L+.13,11.06,11.33,-.09,.33,'trim',0xd0c8b5);f.box(-.22,L+.22,11.28,11.49,-.08,.43,'trim',cream);
      for(let u=.19;u<L-.09;u+=.43)f.box(u,u+.18,10.98,11.12,.13,.235,'trim',cream);
    }
  }
  if(isPost){
    const f=frame(6),L=f.L,M=L/2;
    // The five-bay public front has limestone trim, banded projecting brick quoins, twelve-light sash and four granite treads.
    for(const i of [5,6,7]){const s=frame(i);
      for(const end of [0,s.L])for(let y=.82,j=0;y<5.55;y+=.38,j++){const w=j%2?.71:1.06;s.box(end?end-w:end,end?end:end+w,y,y+.17,0,.09,'trim',j%2?0xa76e58:0xba816a);}
      if(i!==6){const present=i===5?[.22,.42,.62,.83]:[.18,.40,.64,.84];for(const q of present)s.sash(s.L*q,1.28,1.05,2.42);}
    }
    for(const u of [L*.105,L*.286,L*.716,L*.897]){
      f.sash(u,1.24,1.14,2.59);f.box(u-.73,u+.73,3.85,4.07,0,.14,'trim',stone);
    }
    for(let i=0;i<4;i++)f.box(M-1.75,M+1.75,-.65,.19*i+.16,-.1,1.74-.36*i,'trim',0xbdb7a8);
    f.wall(M-1.02,M+1.02,.71,3.43,.08,'trim',0x7b7d71);f.wall(M-.81,M+.81,.76,3.20,.12,'glass',glass);
    f.box(M-.052,M+.052,.74,3.30,.10,.18,'trim',stone);f.box(M-.83,M+.83,2.70,2.82,.10,.19,'trim',cream);
    for(const s of [-1,1]){const u=M+s*1.16;f.box(u-.17,u+.17,.70,3.94,-.03,.22,'trim',stone);f.box(u-.23,u+.23,3.55,3.71,.12,.34,'trim',cream);
      f.beam(M+s*1.58,1.71,.41,M+s*1.58,1.11,1.69,.045,.06,'metal',iron);
      for(const [d,h] of [[.42,.70],[1.62,.17]])f.beam(M+s*1.58,h,d,M+s*1.58,h+.94,d,.04,.045,'metal',iron);}
    for(const [lo,hi,w,d] of [[3.72,4.04,2.91,.29],[4.02,4.17,3.15,.35],[4.14,4.25,3.29,.40]])f.box(M-w/2,M+w/2,lo,hi,0,d,'trim',stone);
    f.box(-.09,L+.09,5.38,5.67,-.1,.25,'trim',0xc2a797);f.box(-.18,L+.18,5.65,5.78,-.11,.30,'trim',0x75675d);
    // The orthophoto shows one shallow front hip in front of the white membrane, and dark rectangular plant over the rear delivery wing.
    const roofProfile=hip;
    for(let i=0;i<Math.ceil(L);i++)for(let j=0;j<7;j++){
      const a=i*L/Math.ceil(L),b=(i+1)*L/Math.ceil(L),d=j*6.1/7,e=(j+1)*6.1/7,uv=[[a,d],[b,d],[b,e],[a,e]];
      m.face('shingle',0xc0bfb6,uv.map(([u,v])=>f.at(u,roofProfile(u,v),-v)),uv.map(([u,v])=>[u*.42,v*.42]));
    }
    for(const [u,v,U,V] of [[0,0,3.1,3],[L,0,L-3.1,3],[0,6.1,3.1,3],[L,6.1,L-3.1,3],[3.1,3,L-3.1,3]])m.beam(f.at(u,roofProfile(u,v)+.05,-v),f.at(U,roofProfile(U,V)+.05,-V),.12,.08,'trim',0x8a8983);
    for(const d of [7.1,10.1,13.1,16.1])for(let i=0;i<8;i++){const a=.55+i*(L-1.1)/8,b=.55+(i+1)*(L-1.1)/8;m.beam(f.roof(a,-d,.055),f.roof(b,-d,.055),.056,.025,'trim',0xc6c7c2);}
    const ann=frame(3);for(const [u,v,s,d] of [[3,-4.1,.76,.63],[5.4,-2.2,1.0,.84]]){const h=ann.height(u,v);insetSolid(ann,[u-s/2,u+s/2],[v-d/2,v+d/2],h,h+.33,0x9c9e94);}
    r.measuredHeight=(X,Z)=>{const q=f.at(0,0,0),dx=X-cx-q[0],dz=Z-cz-q[2],u=dx*f.ux+dz*f.uz,d=dx*f.uz-dz*f.ux;return u>=0&&u<=L&&d>=0&&d<=6.1?r.base+roofProfile(u,d):original(X,Z);};
  }else{
    const f=frame(3),L=f.L,M=L/2,yellow=0xe9cc8c;
    // Peavey's upper level is an actual open, recessed arched porch. Set a deep shadow plane, arched casing and railing within the opening.
    for(const u of [.068,.162,.295,.381,.622,.712,.84,.936].map(x=>x*L))f.sash(u,4.06,1.02,2.18,false);
    for(const u of [.068,.162,.295,.381,.622,.712,.84,.936].map(x=>x*L))f.sash(u,7.52,.98,2.05,false);
    const radius=1.98,spring=8.21;
    f.wall(M-radius,M+radius,7.25,spring,.048,'trim',0x413d36);
    const steps=16;for(let j=0;j<steps;j++){const a=j*Math.PI/steps,b=(j+1)*Math.PI/steps;
      const ax=M+radius*Math.cos(a),ay=spring+radius*Math.sin(a),bx=M+radius*Math.cos(b),by=spring+radius*Math.sin(b);
      m.face('trim',0x45433a,[f.at(M,spring,.05),f.at(ax,ay,.05),f.at(bx,by,.05)]);f.beam(ax,ay,.18,bx,by,.18,.15,.15,'trim',cream);}
    for(const u of [M-radius,M+radius])f.box(u-.07,u+.07,7.06,spring,.05,.24,'trim',cream);
    f.box(M-radius-.11,M+radius+.11,7.03,7.24,-.07,.27,'trim',cream);
    for(let u=M-radius+.12;u<M+radius;u+=.16)f.beam(u,7.17,.13,u,7.70,.13,.035,.035,'trim',cream);
    f.box(M-radius,M+radius,7.69,7.76,.06,.20,'trim',cream);
    for(const u of [M-1.40,M-.52,M+.52,M+1.40])f.sash(u,4.13,.59,1.95,false);
    const columns=[.012,.233,.44,.56,.766,.987].map(v=>v*L);
    for(const u of columns){f.box(u-.12,u+.12,.05,10.85,0,.13,'trim',cream);f.box(u-.21,u+.21,3.20,3.56,.04,.27,'trim',cream);f.box(u-.18,u+.18,10.51,10.76,.055,.24,'trim',cream);}
    for(let j=0;j<columns.length-1;j++){
      const a=columns[j]+.20,b=columns[j+1]-.20,mid=(a+b)/2;
      f.wall(a,b,.36,2.68,.055,'glass',0x50636b);f.box(a,b,2.54,2.64,.052,.15,'trim',cream);
      const door=(j===1||j===3);
      if(door){f.wall(mid-.48,mid+.48,.24,2.48,.09,'trim',0x8b938e);f.wall(mid-.36,mid+.36,.36,2.23,.116,'glass',0x40545c);f.box(mid+.23,mid+.30,1.02,1.27,.12,.18,'metal',0xa8afa8);}
      else{f.box(mid-.049,mid+.049,.34,2.78,.07,.15,'trim',cream);f.wall(a+.11,mid-.12,.53,1.21,.073,'glass',0x5d7077);}
      const low=a+.14,high=b-.14;f.wall(low,high,2.67,2.80,.08,'glass',0x72818a);for(let x=low+.55;x<high;x+=.64)f.wall(x,x+.045,2.66,2.80,.094,'trim',cream);
      f.wall(a,b,.16,.43,.10,'trim',0xb7ae9a);f.wall(a,b,2.75,3.04,.07,'trim',0xb2aa97);
    }
    f.box(-.07,L+.07,3.02,3.25,-.02,.27,'trim',cream);f.box(-.12,L+.12,3.24,3.40,-.05,.37,'trim',0xd3caba);
    for(const i of [0,2]){const a=frame(i);
      for(const u of [.10,.29,.47,.66,.86].map(v=>v*a.L)){a.sash(u,1.12,.92,1.39,false);a.sash(u,4.06,1.03,2.15,false);a.sash(u,7.54,1.02,2.05,false);}
      a.box(0,a.L,3.06,3.25,-.05,.23,'trim',cream);
      for(const u of [.10,.50,.90].map(v=>v*a.L))a.box(u-.10,u+.10,3.29,10.85,0,.12,'trim',yellow);
      if(i===2){
        // Open steel exterior escape on the side shown in NH DHR photograph 112. The two landings and inclined flight have air between each tread.
        const lo=3.55,hi=7.30,a0=a.L*.34,a1=a.L*.68;
        for(const [h,x0,x1] of [[lo,a0-1.20,a0+.70],[hi,a1-.70,a1+1.11]]){
          a.box(x0,x1,h-.12,h,.23,1.93,'metal',iron);
          for(const u of [x0,(x0+x1)/2,x1])a.beam(u,h,1.89,u,h+1.01,1.89,.055,.055,'metal',iron);
          a.beam(x0,h+1.02,1.89,x1,h+1.02,1.89,.06,.06,'metal',iron);a.beam(x0,h-.92,.15,x0,h-.12,1.75,.08,.08,'metal',iron);
          for(const u of [x0,x1])a.beam(u,h+1.02,.30,u,h+1.02,1.89,.065,.065,'metal',iron);
        }
        for(let n=0;n<19;n++){const t=n/18,u=a0+t*(a1-a0),h=lo+t*(hi-lo);a.box(u-.10,u+.10,h-.055,h,.65,1.66,'metal',iron);if(n%3===0)a.beam(u,h,1.66,u,h+.95,1.66,.045,.045,'metal',iron);}
        for(const d of [.63,1.68]){a.beam(a0,lo-.10,d,a1,hi-.10,d,.085,.15,'metal',iron);a.beam(a0,lo+.96,d,a1,hi+.96,d,.047,.052,'metal',iron);}
      }
    }
    const flank=frame(2),u=flank.L*.31,d=-5.96,h=flank.height(u,d);insetSolid(flank,[u-.55,u+.55],[d-.57,d+.57],h,h+.28,0x9fa193);
    for(const j of [-.34,0,.34])flank.beam(u-.36,h+.31,d+j,u+.35,h+.31,d+j,.10,.038,'metal',0x505854);
  }
  const previous=r.measuredHeight;r.measuredHeight=(X,Z)=>{
    let y=previous(X,Z);for(const a of areas){const dx=X-a.x,dz=Z-a.z,u=dx*a.ux+dz*a.uz,v=-dx*a.uz+dz*a.ux;if(u>=0&&u<=a.w&&v>=0&&v<=a.d)y=Math.max(y,a.h);}return y;};
  r.wolfeboroName=name;r.shoreArchitecture=m.finish().userData.architecture;return true;
};

// Remove just the old public-front roof triangles covered by the measured shingled hip.
window.wolfeboroArchitecture.clipPostHip=function(r,points,tex,face){
  if(Math.abs(r.center[0]-7361.6)>.15||Math.abs(r.center[1]+335.6)>.15)return false;
  const a=r.p[6],b=r.p[7],len=Math.hypot(b[0]-a[0],b[1]-a[1]),ux=(b[0]-a[0])/len,uz=(b[1]-a[1])/len;
  const vertices=points.map((p,i)=>({p,uv:tex[i],d:(p[0]-a[0])*uz-(p[2]-a[1])*ux-6.10}));
  if(vertices.every(v=>v.d>=0))return false;
  const out=[];
  for(let i=0;i<3;i++){const v=vertices[i],w=vertices[(i+1)%3];if(v.d>=0)out.push(v);
    if((v.d<0)!==(w.d<0)){const t=v.d/(v.d-w.d),mix=(a,b)=>a.map((x,k)=>x+t*(b[k]-x));out.push({p:mix(v.p,w.p),uv:mix(v.uv,w.uv)});}
  }
  for(let i=1;i+1<out.length;i++){const tri=[out[0],out[i],out[i+1]];face('roofPhoto',tri.map(v=>v.p),tri.map(v=>v.uv),0xffffff);}
  return true;
};
