/* The Ahwahnee, Yosemite. Sources and reconstruction limits are in SOURCES.md. */
window.installAhwahnee = async function installAhwahnee(T,root,world,record,ground){
  const url=n=>window.aerieAssetURL?.(n)||n,dir='world-buildings/ahwahnee/';
  const load=n=>new T.TextureLoader().loadAsync(url(n));
  const [survey,granite,wood,shingles,windows,sunroom,gallery]=await Promise.all([
    fetch(url(dir+'roof.json')).then(r=>{if(!r.ok)throw Error('Ahwahnee roof '+r.status);return r.json();}),
    load(dir+'granite.webp'),load('building-boards.webp'),load('building-shingles.webp'),
    load('world-buildings/eastern/assets/eastern-window-lights.webp'),load(dir+'sunroom.webp'),load(dir+'gallery.webp')
  ]);
  for(const tex of [granite,wood,shingles,windows,sunroom,gallery]){tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;}
  for(const tex of [granite,wood,shingles])tex.wrapS=tex.wrapT=T.RepeatWrapping;
  const [cx,cz]=survey.origin,group=new T.Group();group.name='The Ahwahnee · measured wings and granite piers';group.position.set(cx,ground,cz);root.add(group);
  const bins=new Map(),tint=new T.Color(),cells=new Map(),gridSize=7;
  const color={stone:0xdfddd1,wood:0x98704e,roof:0x877867,trim:0x513c2a,glass:0xf0e8d7,cap:0x937e63};
  function face(material,points,uv,col=color[material]){
    if(!bins.has(material))bins.set(material,{p:[],u:[],c:[]});const bin=bins.get(material);tint.setHex(col);
    for(const i of points.length===3?[0,1,2]:[0,1,2,0,2,3]){
      const p=points[i];bin.p.push(...p);bin.u.push(...uv[i]);bin.c.push(tint.r,tint.g,tint.b);
    }
  }
  const boxUV=(w,h,scale=2.6)=>[[0,0],[w/scale,0],[w/scale,h/scale],[0,h/scale]];
  const cell=(x,z)=>Math.floor(x/gridSize)+','+Math.floor(z/gridSize);
  for(const tri of survey.triangles){
    // Keep courses level and preserve shingle spacing up the surveyed
    // pitch. Use one local origin so adjacent coplanar triangles agree.
    const [a,b,c]=tri.map(v=>new T.Vector3(...v));
    const normal=b.sub(a).cross(c.sub(a)).normalize();
    if(normal.y<0)normal.negate();
    const along=new T.Vector3(normal.z,0,-normal.x);
    if(along.lengthSq()<.0025)along.set(1,0,0);
    else along.normalize();
    const up=new T.Vector3().crossVectors(normal,along).normalize();
    face('roof',tri,tri.map(v=>{
      const p=new T.Vector3(...v);
      return [p.dot(along)/3.15,p.dot(up)/3.15];
    }));
    const x=tri.map(p=>p[0]),z=tri.map(p=>p[2]);
    for(let i=Math.floor(Math.min(...x)/gridSize);i<=Math.floor(Math.max(...x)/gridSize);i++)
      for(let j=Math.floor(Math.min(...z)/gridSize);j<=Math.floor(Math.max(...z)/gridSize);j++){
        const key=i+','+j;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(tri);
      }
  }
  function roof(x,z){
    let h=-Infinity;
    for(const [a,b,c] of cells.get(cell(x,z))||[]){
      const u=b[0]-a[0],v=b[2]-a[2],s=c[0]-a[0],t=c[2]-a[2],det=u*t-v*s;
      if(Math.abs(det)<.00001)continue;
      const m=((x-a[0])*t-(z-a[2])*s)/det,n=(u*(z-a[2])-v*(x-a[0]))/det;
      if(m>=-.001&&n>=-.001&&m+n<=1.001)h=Math.max(h,a[1]+m*(b[1]-a[1])+n*(c[1]-a[1]));
    }
    return h;
  }
  function frame(a,b,nx,nz){
    const len=Math.hypot(b[0]-a[0],b[2]-a[2]),dx=(b[0]-a[0])/len,dz=(b[2]-a[2])/len;
    return (u,y,depth)=>[a[0]+u*dx+depth*nx,y,a[2]+u*dz+depth*nz];
  }
  function panel(p,mat,lo,hi,y0,y1,depth=0,col=color[mat]){
    face(mat,[p(lo,y0,depth),p(hi,y0,depth),p(hi,y1,depth),p(lo,y1,depth)],boxUV(hi-lo,y1-y0),col);
  }
  function cornice(p,len,y0,y1,lo,hi,wide,depth,mat){
    const c=mat==='wood'?0x9a6f49:0xb7ae98;
    face(mat,[p(0,y0+lo,depth),p(len,y1+lo,depth),p(len,y1+hi,depth),p(0,y0+hi,depth)],boxUV(len,hi-lo,2),c);
    face(mat,[p(0,y0+hi,depth),p(len,y1+hi,depth),p(len,y1+hi,wide),p(0,y0+hi,wide)],boxUV(len,Math.abs(wide-depth),2),c);
  }
  let windowCount=0,piers=0;
  function pier(p,u,bottom,top,halfw){
    if(top-bottom<1.4)return;
    const foot=halfw*1.12,head=halfw*.82;
    for(const [sign,d0,d1] of [[0,.45,.36],[-1,.45,.36],[1,.45,.36]]){
      const pts=sign===0?[p(u-foot,bottom,d0),p(u+foot,bottom,d0),p(u+head,top,d1),p(u-head,top,d1)]:
        [p(u+sign*foot,bottom,-.01),p(u+sign*foot,bottom,d0),p(u+sign*head,top,d1),p(u+sign*head,top,-.01)];
      face('stone',pts,boxUV(sign===0?2*foot:d0,top-bottom,2.25));
    }
    piers++;
  }
  function windowBay(p,u,half,bot,top,tall,id){
    const jamb=top-bot>3.9?.15:.095;
    panel(p,'trim',u-half-jamb,u+half+jamb,bot-jamb,top+jamb,.085);
    const cellID=(id%16+16)%16,c=cellID%4,r=Math.floor(cellID/4);
    const uv=(x,y)=>[(c+.03+.94*x)/4,1-(r+.03+.94*(1-y))/4];
    face('glass',[p(u-half,bot,.106),p(u+half,bot,.106),p(u+half,top,.106),p(u-half,top,.106)],[uv(0,0),uv(1,0),uv(1,1),uv(0,1)]);
    if(tall){
      for(const mul of [-.50,0,.50])panel(p,'trim',u+half*mul-.05,u+half*mul+.05,bot,top,.155,0x876441);
      for(let y=bot+1.05;y<top-.2;y+=1.12)panel(p,'trim',u-half,u+half,y-.05,y+.05,.16,0x876441);
    }
    cornice((x,y,d)=>p(u-half-.13+x,y,d),2*half+.26,bot,bot,-.14,-.025,.07,.36,'wood');windowCount++;
  }
  for(const [a,b,la,lb,nx,nz,outer] of survey.walls){
    const len=Math.hypot(b[0]-a[0],b[2]-a[2]),p=frame(a,b,nx,nz);
    const woodBase=Math.max(0,Math.min(a[1],b[1],la+3.1,lb+3.1));
    face('wood',[p(0,la,0),p(len,lb,0),p(len,b[1],0),p(0,a[1],0)],boxUV(len,Math.max(a[1]-la,b[1]-lb)));
    if(outer&&woodBase>.75)face('stone',[p(0,la,.016),p(len,lb,.016),p(len,woodBase,.016),p(0,woodBase,.016)],boxUV(len,woodBase+.5,2.25));
    if(len>.6){
      cornice(p,len,a[1],b[1],-.4,-.13,-.04,.62,'wood');
      cornice(p,len,a[1],b[1],-.15,.04,-.08,.70,'trim');
      // Deep rafter ends and dark underside under the measured eaves.
      face('trim',[p(0,a[1]-.4,0),p(len,b[1]-.4,0),p(len,b[1]-.4,.62),p(0,a[1]-.4,.62)],boxUV(len,.62));
      if(outer)for(let u=.45;u<len-.1;u+=1.05){
        const h=a[1]+u/len*(b[1]-a[1]);
        panel(p,'wood',u-.095,u+.095,h-.52,h-.21,.73,0x84542c);
        for(const x of [u-.095,u+.095])
          face('trim',[p(x,h-.87,0),p(x,h-.52,.73),p(x,h-.21,.73),p(x,h-.21,0)],boxUV(.73,.4));
      }
    }
    if(!outer&&len>3.1){
      const count=Math.max(1,Math.floor(len/3.3)),low=Math.max(la,lb),high=Math.min(a[1],b[1]);
      for(let y=Math.ceil((low+.3)/3.3)*3.3+.62;y+1.65<high-.18;y+=3.3)for(let i=0;i<count;i++)windowBay(p,(i+.5)*len/count,Math.min(.92,len/count*.29),y,y+1.62,false,i+Math.round(y));
    }
  }
  const ring=record.r.map(([x,z])=>[x-cx,0,z-cz]);const winding=Math.sign(ring.reduce((sum,a,i)=>{const b=ring[(i+1)%ring.length];return sum+a[0]*b[2]-a[2]*b[0];},0));
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],len=Math.hypot(b[0]-a[0],b[2]-a[2]);
    if(len<2.40)continue;
    const nx=(b[2]-a[2])/len*winding,nz=-(b[0]-a[0])/len*winding,p=frame(a,b,nx,nz),count=Math.max(1,Math.round(len/4.4));
    for(let j=0;j<count;j++){
      const u=(j+.5)*len/count,point=p(u,0,-.42),top=roof(point[0],point[2]);
      if(!Number.isFinite(top)||top<2.1)continue;
      const grand=top>5.8&&len>6&&((point[2]<-24&&point[0]<-6)||point[2]>22),bay=len/count,half=Math.min(grand?1.67:1.15,bay*.35);
      const firstTop=grand?Math.min(top-.50,5.70):Math.min(2.80,top-.40);
      windowBay(p,u,half,grand?.42:.88,firstTop,grand,i+j);
      for(let y=grand?6.45:4.0;y+1.65<top-.15;y+=3.24)windowBay(p,u,Math.min(.98,half),y,y+1.64,false,i+j*3+Math.round(y));
      // Continue the projecting stone ribs up the tower. Timber
      // lintels emphasize the setbacks between successive guest floors.
      if(top>9){
        for(let y=grand?6.18:3.66;y<top-.5;y+=3.24)
          cornice((x,h,d)=>p(u-bay*.5+x,h,d),bay,y,y,-.23,.02,.04,.32,'trim');
      }
      const eps=.34,edge=j*bay+eps,edgePoint=p(edge,0,-.48),edgeTop=roof(edgePoint[0],edgePoint[2]);
      if(Number.isFinite(edgeTop)){pier(p,edge,-.34,Math.min(edgeTop-.27,j%3===0?edgeTop-.27:grand?5.9:j%2?3.6:8.0),Math.min(.52,bay*.13));}
    }
  }
  // The five-sided solarium overlooks the southern meadow. Its six flared
  // piers frame tall glass bays, a terrace and the projecting suite above.
  const south=record.r.slice(26,32).map(([x,z])=>[x-cx,0,z-cz]);
  const photoUV=[[0,0],[1,0],[1,1],[0,1]];
  function faced(p,u0,u1,y0,y1,depth,mat){
    face(mat,[p(u0,y0,depth),p(u1,y0,depth),p(u1,y1,depth),p(u0,y1,depth)],photoUV,0xfff9ec);
  }
  function terrace(p,width,level,depth){
    const hh=width/2;
    face('wood',[p(-hh,level,.08),p(hh,level,.08),p(hh,level,depth),p(-hh,level,depth)],boxUV(width,depth),0xb79968);
    panel(p,'trim',-hh,hh,level-.27,level+.05,depth);
    panel(p,'wood',-hh,hh,level+.91,level+1.12,depth,0xb78a57);
    for(let u=-hh+.12;u<hh;u+=.48)panel(p,'wood',u-.043,u+.043,level+.06,level+.97,depth,0x966a3e);
    for(const sign of [-1,1]){const u=sign*hh;
      face('wood',[p(u,level+.92,.04),p(u,level+.92,depth),p(u,level+1.10,depth),p(u,level+1.10,.04)],boxUV(depth,.18));
    }
  }
  for(let i=0;i<south.length-1;i++){
    const a=south[i],b=south[i+1],length=Math.hypot(b[0]-a[0],b[2]-a[2]);if(length<.8)continue;
    const nx=(b[2]-a[2])/length*winding,nz=-(b[0]-a[0])/length*winding,p=frame(a,b,nx,nz);
    faced(p,.16,length-.16,.12,6.70,.39,'sunroom');
    cornice(p,length,6.8,6.8,-.17,.20,.06,.64,'wood');
    pier(p,.06,-.55,7.05,.73);
    if(i===south.length-2)pier(p,length-.06,-.55,7.05,.73);
  }
  // Surveyed south faces at two successive setbacks carry the parlor windows,
  // balcony rails and projecting floor slabs recorded in the HABS photographs.
  function southParlor(x0,x1,z0,z1,y0,y1,depth){
    const p=frame([x0-cx,0,z0-cz],[x1-cx,0,z1-cz],-.03,1),length=x1-x0,mid=length/2;
    const center=(u,y,d)=>p(mid+u,y,d);
    const bays=Math.max(3,Math.round(length/3.3));
    for(let i=0;i<bays;i++){
      const left=.15+i*(length-.3)/bays,right=.15+(i+1)*(length-.3)/bays;
      faced(p,left,right,y0,y1,.31,'gallery');
      panel(p,'wood',left-.10,left+.10,y0,y1,.39);
    }
    for(const u of [.15,length/2,length-.15])panel(p,'wood',u-.11,u+.11,y0,y1,.40);
    cornice(p,length,y1,y1,-.13,.12,.2,.62,'wood');
    terrace(center,length+.66,y0+.05,depth);
    for(const sign of [-1,1]){const u=mid+sign*(mid-.65);
      face('wood',[p(u-.3,y0-1.2,.10),p(u+.3,y0-1.2,.10),p(u+.3,y0-.21,depth-.24),p(u-.3,y0-.21,depth-.24)],boxUV(.6,depth),0x916842);
    }
  }
  southParlor(4502.1,4512.0,-1295.61,-1295.30,9.15,14.48,1.15);
  southParlor(4497.4,4516.9,-1302.31,-1301.52,14.36,17.93,1.27);
  for(const [x,z,direction] of [[4492.3,-1310.7,-1],[4522.9,-1309.7,1],[4492.9,-1328.2,-1],[4523.5,-1328.2,1]]){
    const p=frame([x-cx,0,z-cz],[x-.09-cx,0,z+4-cz],direction,.025);
    pier(p,1.15,-.34,7.12,.88);
  }
  const maps={stone:granite,wood,roof:shingles,glass:windows,sunroom,gallery};
  for(const [name,bin] of bins){
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(bin.p,3));geo.setAttribute('uv',new T.Float32BufferAttribute(bin.u,2));geo.setAttribute('color',new T.Float32BufferAttribute(bin.c,3));
    geo.computeVertexNormals();geo.computeBoundingSphere();
    const material=new T.MeshStandardMaterial({map:maps[name]||null,vertexColors:true,side:T.DoubleSide,roughness:name==='glass'?.38:.87});
    if(name==='glass')material.userData.aerieOpening='mapped';
    const mesh=new T.Mesh(geo,material);mesh.name='Ahwahnee · '+name;mesh.receiveShadow=true;group.add(mesh);
  }
  record.clear=(x,z)=>ground+roof(x-cx,z-cz)+.12;
  return {roofReturns:survey.returns,planes:survey.planes,windowBays:windowCount,granitePiers:piers,roofTriangles:survey.triangles.length};
};
