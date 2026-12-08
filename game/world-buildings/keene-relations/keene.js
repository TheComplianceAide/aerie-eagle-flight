/* Registered motel wings, church and school on Keene's existing Surry game terrain. */
window.installKeeneRelations=async function installKeeneRelations(T,scene,world,renderer,base='world-buildings/keene-relations/'){
  if(world.region!=='surry')return null;
  const asset=n=>window.aerieAssetURL?.(base+n)||base+n,loader=new T.TextureLoader();
  const [data,images]=await Promise.all([fetch(asset('keene.json')).then(r=>{if(!r.ok)throw Error('Keene relations '+r.status);return r.json();}),Promise.all(['inn','school','church'].map(s=>loader.loadAsync(asset(s+'.webp'))))]);
  const root=new T.Group(),triangles=[],materialList=[],textures=[...images],image={inn:images[0],school:images[1],church:images[2]},queues=new Map(),color=new T.Color();
  root.name='Keene · West Street and Maple Avenue buildings';
  for(const m of images){m.colorSpace=T.SRGBColorSpace;m.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());}
  function solid(o={}){const m=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.85,...o});materialList.push(m);return m;}
  const trim=solid(),pane=solid({roughness:.28,metalness:.12}),mortar=solid(),screen=solid({roughness:.52,metalness:.14});
  function cladding(type){
    const cv=document.createElement('canvas');cv.width=cv.height=128;const c=cv.getContext('2d');
    c.fillStyle=type==='brick'?'#9a8171':'#a5aba6';c.fillRect(0,0,128,128);
    for(let r=0;r<(type==='brick'?12:8);r++){
      const h=128/(type==='brick'?12:8);if(type==='brick'){for(let x=-1;x<5;x++){const v=((x+3)*13+r*7)%17;c.fillStyle='rgb('+(143+v)+','+(78+v)+','+(61+v)+')';c.fillRect(32*x+(r%2)*16,r*h,30.9,h-1.3);}}
      else{c.fillStyle=r%3?'#d1d2c8':'#c7c9bf';c.fillRect(0,r*h,128,h-2);c.fillStyle='#a8aaa2';c.fillRect(0,r*h+h-2,128,1);}
    }const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=4;textures.push(tex);return solid({map:tex});
  }
  const brick=cladding('brick'),clap=cladding('boards');let openings=0,drawSurfaces=0;
  function add(m,points,uv,tint){
    let b=queues.get(m);if(!b){b={p:[],uv:[],c:[]};queues.set(m,b);}color.setHex(tint);
    const ids=points.length===3?[0,1,2]:[0,1,2,0,2,3];for(const id of ids){b.p.push(...points[id]);b.uv.push(...(uv?.[id]||[0,0]));b.c.push(color.r,color.g,color.b);}
  }
  function pointIn(r,x,z){let hit=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;}
  function flush(){for(const [mat,b] of queues){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));g.setAttribute('color',new T.Float32BufferAttribute(b.c,3));g.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2));g.computeVertexNormals();g.computeBoundingSphere();const obj=new T.Mesh(g,mat);obj.name=root.name;root.add(obj);drawSurfaces++;}queues.clear();}
  for(const [key,site] of Object.entries(data)){
    const [a,b,c,d]=site.bounds,uv=(x,z)=>[(x-a)/(c-a),1-(z-b)/(d-b)],roof=solid({map:image[key]});
    const grade=(x,z)=>world.elevation(x,z);
    // Place the original orthophotography against the native terrain to register the actual grass and drives around the walls.
    const step=key==='school'?4:2.5,nx=Math.ceil((c-a)/step),nz=Math.ceil((d-b)/step),pos=[],tex=[],col=[],idx=[];
    for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
      const x=a+(c-a)*i/nx,z=b+(d-b)*j/nz,f=Math.max(0,Math.min(1,Math.min(x-a,c-x,z-b,d-z)/9));pos.push(x,grade(x,z)+.17,z);tex.push(...uv(x,z));col.push(.90,.90,.88,f);
      if(j<nz&&i<nx){const n=j*(nx+1)+i;idx.push(n,n+nx+1,n+1,n+1,n+nx+1,n+nx+2);}
    }
    const gg=new T.BufferGeometry();gg.setAttribute('position',new T.Float32BufferAttribute(pos,3));gg.setAttribute('color',new T.Float32BufferAttribute(col,4));gg.setAttribute('uv',new T.Float32BufferAttribute(tex,2));gg.setIndex(idx);gg.computeVertexNormals();const soil=solid({map:image[key],transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
    const land=new T.Mesh(gg,soil);land.name='Keene · local orthophoto at '+key;root.add(land);
    for(const rec of site.parts){
      const support=rec.rings[0].map(([x,z])=>grade(x,z)).sort((x,y)=>x-y);const floor=support[Math.floor(support.length*.5)]+.08,rows=[],pts=rec.roof,tri=rec.index;
      for(let i=0;i<pts.length;i+=3)rows.push([rec.o[0]+pts[i]/100,floor+pts[i+1]/100,rec.o[1]+pts[i+2]/100]);
      const rtris=[],bins=new Map(),cell=6;for(let i=0;i<tri.length;i+=3){const f=[rows[tri[i]],rows[tri[i+1]],rows[tri[i+2]]];rtris.push(f);const ex=f.map(p=>p[0]),ez=f.map(p=>p[2]);
        for(let x=Math.floor(Math.min(...ex)/cell);x<=Math.floor(Math.max(...ex)/cell);x++)for(let z=Math.floor(Math.min(...ez)/cell);z<=Math.floor(Math.max(...ez)/cell);z++){const k=x+','+z;if(!bins.has(k))bins.set(k,[]);bins.get(k).push(f);}add(roof,f,f.map(q=>uv(q[0],q[2])),0xe0ded8);}
      const xs=rec.rings[0].map(q=>q[0]),zs=rec.rings[0].map(q=>q[1]);triangles.push({b:[Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)],r:rtris,bins,cell,rings:rec.rings});
      for(const [ri,ring] of rec.rings.entries()){
        const walls=rec.walls[ri],area=ring.reduce((n,e,i)=>{const g=ring[(i+1)%ring.length];return n+e[0]*g[1]-g[0]*e[1];},0),sign=(area>0?1:-1)*(ri?-1:1);
        for(let j=0;j<walls.length;j++){
          const A=walls[j],B=walls[(j+1)%walls.length],dx=B[0]-A[0],dz=B[1]-A[1],len=Math.hypot(dx,dz);if(len<.01)continue;
          const ux=dx/len,uz=dz/len,nx=uz*sign,nz=-ux*sign,pt=(s,h,n=0)=>[A[0]+ux*s+nx*n,floor+h,A[1]+uz*s+nz*n],g0=Math.min(-.19,grade(A[0],A[1])-floor-.20),g1=Math.min(-.19,grade(B[0],B[1])-floor-.20),v0=(A[0]*ux+A[1]*uz)/2;
          add(key==='school'?brick:clap,[pt(0,g0),pt(len,g1),pt(len,B[2]-.055),pt(0,A[2]-.055)],[[v0,g0/1.1],[v0+len/2,g1/1.1],[v0+len/2,B[2]/1.1],[v0,A[2]/1.1]],key==='school'?0xf1dfd1:key==='church'?0xe9e8dc:0xdbd4b8);
          add(trim,[pt(0,A[2]-.22,.05),pt(len,B[2]-.22,.05),pt(len,B[2]+.015,.08),pt(0,A[2]+.015,.08)],null,key==='school'?0xb0a698:0xe2dbca);
          add(mortar,[pt(0,g0,.04),pt(len,g1,.04),pt(len,.30,.04),pt(0,.30,.04)],null,0x968d7e);
        }
        for(let e=0;e<ring.length;e++){
          const A=ring[e],B=ring[(e+1)%ring.length],dx=B[0]-A[0],dz=B[1]-A[1],len=Math.hypot(dx,dz);if(len<(key==='school'?4.8:4.1))continue;
          let ux=dx/len,uz=dz/len,nx=uz*sign,nz=-ux*sign;const P=(t,h,n)=>[A[0]+t*ux+n*nx,floor+h,A[1]+t*uz+n*nz];
          const panel=(m,u,v,lo,hi,n,tint)=>add(m,[P(u,lo,n),P(v,lo,n),P(v,hi,n),P(u,hi,n)],null,tint);
          // Retain the larger blank auditorium and service walls where the survey's eave is too low for a second school storey.
          const hAt=t=>{const at=P(t,0,0);let best=Infinity,h=rec.minmax[0];for(const q of walls){const d=(q[0]-at[0])**2+(q[1]-at[2])**2;if(d<best){best=d;h=q[2];}}return h;},count=Math.floor(len/(key==='school'?4.0:3.45));if(!count)continue;
          for(let i=0;i<count;i++){
            const t=(i+.5)*len/count,h=hAt(t),w=key==='school'?2.54:key==='church'?1.25:1.42;
            for(let level=0;level<(h>(key==='inn'?5.35:6.9)?2:1);level++){
              const door=key==='inn'&&level===0&&i%2===0,lo=door?.16:(key==='school'?1.02:.90)+level*(key==='inn'?2.65:3.6),hi=Math.min(h-.55,lo+(door?2.08:key==='church'?1.67:key==='school'?1.80:1.39));if(hi-lo<.9)continue;
              const l=t-w/2,r=t+w/2;panel(trim,l-.07,r+.07,lo-.11,hi+.12,.055,key==='school'?0xbeb5a1:0xebdfc6);panel(pane,l,r,lo,hi,.07,((i+e+level)%4===1)?0x68777a:0x384b51);panel(trim,l-.10,r+.10,lo-.10,lo+.018,.13,0xb0a998);
              const gl=key==='school'?3:2;for(let m=1;m<gl;m++){const c=l+(r-l)*m/gl;panel(screen,c-.028,c+.028,lo,hi,.084,0xabaeaa);}panel(screen,l,r,lo+(hi-lo)*.63,lo+(hi-lo)*.63+.052,.087,0xb3b4ab);openings++;
            }
          }
        }
      }
      // Keep the ground registrations and roofs separately culled for these three distant sites.
    }flush();
  }
  scene.add(root);let enabled=true;
  function clearance(x,z){if(!enabled)return -Infinity;let best=-Infinity;
    for(const s of triangles){const [a,b,c,d]=s.b;if(x<a||x>c||z<b||z>d||!pointIn(s.rings[0],x,z)||s.rings.slice(1).some(h=>pointIn(h,x,z)))continue;
      for(const [A,B,C] of s.bins.get(Math.floor(x/s.cell)+','+Math.floor(z/s.cell))||[]){const ax=B[0]-A[0],az=B[2]-A[2],bx=C[0]-A[0],bz=C[2]-A[2],D=ax*bz-az*bx;if(Math.abs(D)<.0001)continue;const u=((x-A[0])*bz-(z-A[2])*bx)/D,v=(ax*(z-A[2])-az*(x-A[0]))/D;if(u>=0&&v>=0&&u+v<=1)best=Math.max(best,A[1]+u*(B[1]-A[1])+v*(C[1]-A[1]));}
    }return best;}
  return{stats:{sites:3,addedComponents:triangles.length,roofTriangles:triangles.reduce((n,s)=>n+s.r.length,0),openings,drawSurfaces},clearance,setEnabled(on){enabled=!!on;root.visible=enabled;},dispose(){enabled=false;root.removeFromParent();root.traverse(o=>o.geometry?.dispose());for(const m of materialList)m.dispose();for(const m of textures)m.dispose();}};
};
