// Recorded settlement footprints. Roof profiles and joinery supply typological detail
// where building heights and roof tags are absent from the OpenStreetMap record.
(() => {
  const surveys=new Map(),binSize=40;
  const resolve=name=>window.aerieAssetURL?.('world-buildings/districts/'+name)||'world-buildings/districts/'+name;
  const key=(x,z)=>Math.floor(x/binSize)+','+Math.floor(z/binSize);
  function inside(r,x,z){let ok=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[j],b=r[i];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])ok=!ok;}return ok;}
  // The baked vertices are centimetres relative to a per-building origin and the existing ground anchor.
  // Each retained building has complete triangles and heights along every wall edge.
  function surveyedRoof(data,floor){
    if(!data)return null;
    const [x0,z0,eave,coords,indices,edges]=data,verts=[],triangles=[];
    for(let j=0;j<coords.length;j+=3)verts.push([x0+coords[j]/100,floor+coords[j+1]/100,z0+coords[j+2]/100]);
    for(let j=0;j<indices.length;j+=3){
      const a=verts[indices[j]],b=verts[indices[j+1]],c=verts[indices[j+2]],bx=b[0]-a[0],bz=b[2]-a[2],cx=c[0]-a[0],cz=c[2]-a[2],det=bx*cz-bz*cx;
      if(Math.abs(det)<1e-6)continue;
      triangles.push({a,b,c,xmin:Math.min(a[0],b[0],c[0])-.015,xmax:Math.max(a[0],b[0],c[0])+.015,zmin:Math.min(a[2],b[2],c[2])-.015,zmax:Math.max(a[2],b[2],c[2])+.015,ux:cz/det,uz:-cx/det,vx:-bz/det,vz:bx/det});
    }
    function height(x,z){
      for(const tri of triangles){
        if(x<tri.xmin||x>tri.xmax||z<tri.zmin||z>tri.zmax)continue;
        const dx=x-tri.a[0],dz=z-tri.a[2],u=dx*tri.ux+dz*tri.uz,v=dx*tri.vx+dz*tri.vz;
        if(u>=-.004&&v>=-.004&&u+v<=1.004)return tri.a[1]+u*(tri.b[1]-tri.a[1])+v*(tri.c[1]-tri.a[1]);
      }
      // Input corners can differ from centimetre-quantized survey vertices by a few millimetres.
      let close=verts[0],best=Infinity;
      for(const p of verts){const dist=(p[0]-x)**2+(p[2]-z)**2;if(dist<best){best=dist;close=p;}}
      return close[1];
    }
    return {verts,triangles,edges,eave:floor+eave/100,height};
  }
  window.prepareParkSettlements=async reg=>{
    if(surveys.has(reg))return;
    const response=await fetch(resolve(reg+'.json'));if(!response.ok)throw Error('Missing '+reg+' settlement survey');
    const sites=await response.json(),cells=new Map();
    for(const site of sites)for(const rec of site.records){
      const xs=rec.r.map(p=>p[0]),zs=rec.r.map(p=>p[1]);
      rec.bounds=[Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)];
      const [l,t,r,b]=rec.bounds;
      for(let x=Math.floor(l/binSize);x<=Math.floor(r/binSize);x++)for(let z=Math.floor(t/binSize);z<=Math.floor(b/binSize);z++){
        const k=x+','+z;if(!cells.has(k))cells.set(k,[]);cells.get(k).push(rec);
      }
    }
    let profiles={};
    if(reg==='acadia'||reg==='swiss'){
      const response=await fetch(resolve(reg+'-measured.json'));
      if(!response.ok)throw Error('Missing '+reg+' district roof measurements');
      profiles=await response.json();
    }
    surveys.set(reg,{sites,cells,profiles});
  };
  function footprint(reg,x,z){const candidates=surveys.get(reg)?.cells.get(key(x,z));return candidates?.find(o=>x>=o.bounds[0]&&x<=o.bounds[2]&&z>=o.bounds[1]&&z<=o.bounds[3]&&inside(o.r,x,z));}
  window.parkSettlementElevation=(reg,x,z,stock)=>{
    const sites=surveys.get(reg)?.sites;
    if(!sites)return stock;
    for(const site of sites){
      const [l,t,r,b]=site.bounds,dtm=site.dtm;
      if(!dtm||x<l||x>r||z<t||z>b)continue;
      const u=Math.min(dtm.w-1.00001,(x-l)/(r-l)*(dtm.w-1)),v=Math.min(dtm.h-1.00001,(z-t)/(b-t)*(dtm.h-1));
      const ix=Math.floor(u),iz=Math.floor(v),fx=u-ix,fz=v-iz,k=iz*dtm.w+ix;
      const y=((dtm.v[k]*(1-fx)+dtm.v[k+1]*fx)*(1-fz)+(dtm.v[k+dtm.w]*(1-fx)+dtm.v[k+dtm.w+1]*fx)*fz)*.1;
      const blend=Math.min(1,Math.min(x-l,r-x,z-t,b-z)/22);
      return stock+(y-stock)*blend*blend*(3-2*blend);
    }
    return stock;
  };
  window.parkBuildingAt=(reg,x,z)=>Boolean(footprint(reg,x,z));
  const munsonCottages={222405656:24,222405654:25,581724520:28,222405653:30,222405652:31,222405660:32};
  function parkForm(reg,site,record,cx,cz){
    if(reg==='crater')return munsonCottages[record.i]?'stoneCottages':null;
    if(reg!=='yosemite')return null;
    if(record.n==='bark teepee')return 'cedarHouses';
    if(site!=='Curry Village'||record.r.length!==4)return null;
    if(record.u==='cabin'&&cx<4200&&cz< -655)return 'housekeepingUnits';
    return record.u==='tent'||(cx>4300&&record.u==='yes'&&!record.n&&record.a<33)?'canvasTents':null;
  }
  function buildParkForm(type,rec,floor,L,W,at,toLocal,face,cover){
    const l=L/2,w=W/2,seed=Number(rec.i)%97;
    const Q=(mat,c,pts,sx=1,sy=1)=>{
      const uv=[[0,0],[sx,0],[sx,sy],[0,sy]];
      face(mat,pts,c,(_x,_z,_y,i)=>uv[i]);
    };
    const plane=(pts)=>{Q('canvas',0xece0bf,pts);cover(pts);};
    const beam=(a,b,width,depth,color,mat='board')=>{
      const d=b.map((q,i)=>q-a[i]),len=Math.hypot(...d);if(len<.014)return;
      const n=d.map(v=>v/len),horizontal=Math.hypot(n[0],n[2]);
      const side=horizontal>.001?[n[2]/horizontal,0,-n[0]/horizontal]:[1,0,0];
      const up=[n[1]*side[2]-n[2]*side[1],n[2]*side[0]-n[0]*side[2],n[0]*side[1]-n[1]*side[0]];
      const edge=(p,i,j)=>p.map((v,k)=>v+side[k]*width*i/2+up[k]*depth*j/2);
      const corners=p=>[edge(p,-1,-1),edge(p,1,-1),edge(p,1,1),edge(p,-1,1)];
      const A=corners(a),B=corners(b);
      for(let i=0;i<4;i++){const j=(i+1)%4;Q(mat,color,[A[i],B[i],B[j],A[j]],len*.38,.22);}
    };
    const wall=(u0,u1,v0,v1,y0,y1,mat,col)=>Q(mat,col,[at(u0,y0,v0),at(u1,y0,v1),at(u1,y1,v1),at(u0,y1,v0)],Math.hypot(u1-u0,v1-v0)*.44,(y1-y0)*.58);
    const horizontal=(u0,u1,v0,v1,y,mat,col)=>Q(mat,col,[at(u0,y,v0),at(u0,y,v1),at(u1,y,v1),at(u1,y,v0)],(v1-v0)*.49,(u1-u0)*.49);
    const foot=at(0,0,0);
    if(type==='cedarHouses'){
      // The reconstructed bark house behind the museum has a pole skeleton,
      // overlapping incense-cedar bark slabs, a smoke vent and a low opening.
      const H=Math.max(2.65,Math.min(3.65,w*1.48)),r=(a,t)=>[l*(1-.84*t)*Math.cos(a),w*(1-.84*t)*Math.sin(a)];
      const piece=(a,t,offset=0)=>{const [x,z]=r(a,t);return at(x+offset*Math.cos(a),t*H-(1-t)*.12,z+offset*Math.sin(a));};
      const N=24,tones=[0x897158,0x745641,0xa28768,0x8d725b,0x695744];
      for(let i=0;i<N;i++){
        const a=(i+.04)*Math.PI*2/N,b=(i+1.15)*Math.PI*2/N,threshold=(i<=1||i===N-1)?.36:0,top=.91+.055*Math.sin(i*8.11+seed);
        Q('bark',tones[(i+seed)%5],[piece(a,threshold,.05),piece(b,threshold,.065),piece(b+.045,top,.025),piece(a+.05,top,.03)],.60,1.9);
        if(i%4===0)beam(piece(a,0,-.08),piece(a+.06,1.07),.067,.062,0x8d7154);
      }
      const doorX=l*.85;Q('paint',0x332a20,[at(doorX,0,-w*.39),at(doorX,0,w*.42),at(doorX,H*.4,w*.22),at(doorX,H*.4,-w*.22)]);
      return (x,z)=>{const [u,v]=toLocal(x,z);return floor+H*Math.min(1,Math.max(0,(1-Math.hypot(u/l,v/w))/.84));};
    }
    if(type==='canvasTents'){
      const top=1.94+Math.min(w*.72,1.49),low=1.94,over=.19;
      // The narrow bows occur between the braced end frames. Keep fabric and
      // valances distinct from the wood deck and the framed gable door.
      const roofY=(u,v)=>low+(top-low)*(1-Math.min(1,Math.abs(v)/(w+over)))-.105*Math.sin(Math.PI*(u+l+over)/(L+2*over))**2;
      horizontal(-l,l,-w,w,.13,'board',0x826851);
      for(const sign of [-1,1]){
        wall(-l,l,sign*w,sign*w,-.23,.34,'board',0x846e54);
        wall(-l,l,sign*w,sign*w,.32,low,'canvas',0xcabb98);
        wall(sign*l,sign*l,-w,w,-.24,.34,'board',0x80684e);
        wall(sign*l,sign*l,-w,w,.33,low,'canvas',0xdcd0ab);
        Q('canvas',0xcebe97,[at(sign*l,low,-w),at(sign*l,low,w),at(sign*l,top,0)],1,1);
        for(let j=0;j<5;j++){
          const u=-l-over+(L+over*2)*j/5,U=-l-over+(L+over*2)*(j+1)/5;
          const A=at(u,roofY(u,0),0),B=at(U,roofY(U,0),0),C=at(U,roofY(U,w+over),sign*(w+over)),D=at(u,roofY(u,w+over),sign*(w+over));
          Q('canvas',[0xece2c2,0xe2d5b0,0xf3e6c0][(seed+j)%3],[A,B,C,D],1.0,1.3);cover([A,B,C,D]);
          Q('canvas',0xb9ad8d,[D,C,at(U,roofY(U,w+over)-.115,sign*(w+over)),at(u,roofY(u,w+over)-.115,sign*(w+over))]);
        }
      }
      // One entrance per canvas tent, a mesh light in the solid timber door,
      // with a small timber stoop. Ridge, fly and eaves match the collar.
      const side=seed%2?1:-1,u=side*l;
      wall(u+side*.021,u+side*.021,-.48,.48,.12,1.99,'board',0x766e50);
      wall(u+side*.034,u+side*.034,-.32,.32,.97,1.76,'glass',0x505751);
      for(const j of [-1,1])beam(at(u+side*.055,.12,j*.49),at(u+side*.055,2.02,j*.49),.09,.095,0x9a8868);
      beam(at(u+side*.055,2.0,-.53),at(u+side*.055,2.0,.53),.09,.09,0x9a8868);
      horizontal(u,u+side*.42,-.62,.62,.07,'board',0x907859);
      return (x,z)=>{const [u,v]=toLocal(x,z);return floor+roofY(u,v);};
    }
    if(type==='housekeepingUnits'){
      // Lodging blocks beside the Merced use concrete partitions, an open
      // curtain front, a roofed patio and a slatted privacy windbreak.
      const paired=L>7.25,N=paired?2:1,roofH=2.36,crest=2.69;
      for(let bay=0;bay<N;bay++){
        const a=-l+bay*L/N,b=-l+(bay+1)*L/N,dir=seed%2?1:-1,back=-dir*w,front=dir*w,divider=dir*w*.08;
        horizontal(a,b,-w,w,.06,'stone',0xb0aaa0);
        wall(a,b,back,back,-.18,roofH,'paint',0xa09b86);
        for(const u of [a,b])wall(u,u,back,divider,-.18,roofH,'paint',0xa7a18b);
        const mid=(a+b)/2;
        for(let side of [-1,1]){
          const end=side<0?a:b,F=(u,v)=>at(u,crest-(crest-roofH)*Math.abs((u-mid)/(end-mid))-.045*Math.sin((v+w)*Math.PI/W),v);
          plane([F(mid,back),F(end,back),F(end,divider),F(mid,divider)]);
          const patio=[at(mid,crest,divider),at(end,roofH,divider),at(end,2.11,front),at(mid,2.42,front)];Q('canvas',0xd4ba7f,patio);cover(patio);
        }
        wall(a,mid-.29,divider,divider,.10,roofH-.10,'canvas',0xb4a483);
        wall(mid+.61,b,divider,divider,.10,roofH-.10,'canvas',0xc4b593);
        for(const u of [a+.11,b-.11])beam(at(u,.08,front),at(u,2.13,front),.09,.10,0x735f46);
        const fence=(u0,u1,v0,v1)=>{
          const span=Math.hypot(u1-u0,v1-v0),n=Math.max(2,Math.round(span/.29));
          for(let i=0;i<n;i++){const t=i/n,T=(i+.94)/n;wall(u0+(u1-u0)*t,u0+(u1-u0)*T,v0+(v1-v0)*t,v0+(v1-v0)*T,.17,1.62+.016*Math.sin(i*5+seed),'board',[0x8c7861,0x89755e,0x9a8770][(seed+i)%3]);}
        };
        fence(a,a,divider,front);fence(a,b-.86,front,front);
      }
      return ()=>-Infinity; // Every patio and sleeping-bay roof registers its own cover plane.
    }
    // Crater Lake Munson Valley units 24,25,28 and 30–32. The NPS inventories
    // give a 14:12 roof, masonry first story, wood gables, dormers and chimneys.
    const number=munsonCottages[rec.i],older=number>=30,eave=2.50,rise=w*14/12;
    const atSide=(side,u,y,depth)=>at(u,y,side*(w+depth));
    const vertices=[[-l,-w],[l,-w],[l,w],[-l,w]];
    for(let i=0;i<4;i++){const a=vertices[i],b=vertices[(i+1)%4];wall(a[0],b[0],a[1],b[1],-.5,eave,'stone',0xb2a698);}
    for(const side of [-1,1]){
      Q('board',0x71523c,[at(side*l,eave,-w),at(side*l,eave,w),at(side*l,eave+rise,0)],2,1);
      const P=[at(-l-.29,eave+rise,0),at(l+.29,eave+rise,0),at(l+.29,eave-.35,side*(w+.30)),at(-l-.29,eave-.35,side*(w+.30))];
      Q('shake',0x958571,P,L*.6,w*.8);cover(P);
    }
    const east=at(0,0,w)[0]>foot[0]?1:-1,south=at(0,0,w)[2]>foot[2]?1:-1;
    const dormSide=number===25?-east:number===28?south:east;
    for(const u of older?[-l*.48,l*.48]:[0]){
      const wd=older?.72:1.02,dep=w*.42,v=dormSide*(w-dep*.50),head=eave+dep*14/12+1.07;
      wall(u-wd,u+wd,v,v,eave+.25,head,'board',0x776149);
      const off=dormSide*.04;wall(u-wd*.70,u+wd*.70,v+off,v+off,head-.73,head-.12,'glass',0x64716d);
      if(number===25){
        const outer=v+dormSide*.12,inner=v-dormSide*(dep+.70),peak=head+wd*.85;
        Q('board',0x80664b,[at(u-wd,head,v),at(u+wd,head,v),at(u,peak,v)],1,.6);
        for(const flank of [-1,1]){
          const roof=[at(u,peak+.08,outer),at(u+flank*(wd+.12),head,outer),at(u+flank*(wd+.12),head,inner),at(u,peak+.08,inner)];
          Q('shake',0x91816a,roof,1,1);cover(roof);
        }
      }else{
        const roof=[at(u-wd-.12,head+.09,v+dormSide*.12),at(u+wd+.12,head+.09,v+dormSide*.12),at(u+wd+.12,head+.57,v-dormSide*(dep+.70)),at(u-wd-.12,head+.57,v-dormSide*(dep+.70))];
        Q('shake',0x91816a,roof,1,1);cover(roof);
      }
    }
    for(const side of [-1,1])for(const U of [-l*.52,l*.49]){
      const glass=(u,y,v)=>atSide(side,u,y,v);
      Q('glass',0x475650,[glass(U-.43,.82,.04),glass(U+.43,.82,.04),glass(U+.43,1.73,.04),glass(U-.43,1.73,.04)]);
      for(const j of [-1,1])beam(glass(U+j*.46,.78,.09),glass(U+j*.46,1.79,.09),.10,.09,0x66523f);
      beam(glass(U-.57,1.77,.13),glass(U+.57,1.77,.13),.17,.17,0x64523f);
    }
    // The employee residences have sheltered stone porches. Understated
    // flagstone steps and a heavy timber lintel remain distinct from the dormer.
    const entrySide=number===28?-east:east,entryU=older?l*.15:-l*.22;
    const E=(u,h,d)=>atSide(entrySide,entryU+u,h,d);
    Q('board',0x644e3b,[E(-.42,.15,.045),E(.42,.15,.045),E(.42,2.04,.045),E(-.42,2.04,.045)],.65,1.25);
    for(const side of [-1,1])beam(E(side*.48,.12,.09),E(side*.48,2.06,.09),.13,.13,0x624c36);
    beam(E(-.62,2.10,.12),E(.62,2.10,.12),.19,.19,0x68513d);
    for(let k=0;k<2;k++){
      const z0=.04+k*.33,z1=z0+.34,y=.16-k*.11,step=[E(-.78,y,z0),E(.78,y,z0),E(.78,y,z1),E(-.78,y,z1)];
      Q('stone',0xa39885,step);Q('stone',0x8b806f,[step[3],step[2],E(.78,y-.16,z1),E(-.78,y-.16,z1)]);cover(step);
    }
    const end=(number===28?at(l,0,0)[0]<foot[0]:at(l,0,0)[2]>foot[2])?1:-1;
    const cu=older?l*.40:end*l,cv=older?-.42:0,half=older?.25:.48,top=eave+rise+.54;
    for(const d of [-1,1]){
      wall(cu-half,cu+half,cv+d*half,cv+d*half,older?eave:0,top,'stone',0xada194);
      wall(cu+d*half,cu+d*half,cv-half,cv+half,older?eave:0,top,'stone',0xa39484);
    }
    const cap=[at(cu-half,top,cv-half),at(cu+half,top,cv-half),at(cu+half,top,cv+half),at(cu-half,top,cv+half)];Q('stone',0x75695d,cap);cover(cap);
    return (x,z)=>{const [,v]=toLocal(x,z);return floor+eave+rise*(1-Math.min(1,Math.abs(v)/w));};
  }
  window.installParkSettlements=async function(T,scene,world){
    const reg=world.region,{sites,profiles}=surveys.get(reg),report=[],stats={measuredRoofs:0,measuredRoofTriangles:0,buildings:0,windows:0,dormers:0,entryRoofs:0,canvasCabins:0,localities:report};
    const root=new T.Group();root.name='Mapped park settlements';scene.add(root);
    // Entrance covers extend past the surveyed wall ring. Index the two axes
    // and heights of each rendered rectangular roof plane in this scene only.
    const porchCells=new Map(), roofProfiles=new WeakMap();
    function indexCover(points){
      const [a,b,,d]=points;
      const ux=b[0]-a[0],uz=b[2]-a[2],vx=d[0]-a[0],vz=d[2]-a[2];
      const det=ux*vz-uz*vx;
      if(Math.abs(det)<1e-8)return;
      const plane={a,sx:vz/det,sz:-vx/det,tx:-uz/det,tz:ux/det,dyU:b[1]-a[1],dyV:d[1]-a[1]};
      const columns=points.map(p=>Math.floor(p[0]/binSize)),rows=points.map(p=>Math.floor(p[2]/binSize));
      for(let i=Math.min(...columns);i<=Math.max(...columns);i++)for(let j=Math.min(...rows);j<=Math.max(...rows);j++){
        const cell=i+','+j;
        if(!porchCells.has(cell))porchCells.set(cell,[]);
        porchCells.get(cell).push(plane);
      }
    }
    const color=new T.Color(),length=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
    const maps={};
    for(const [name,url] of Object.entries({board:'building-boards.webp',stone:'building-fieldstone.webp',clapboard:'building-clapboard.webp',brick:'keene-brick.webp'})){
      const tex=new T.TextureLoader().load(window.aerieAssetURL?.(url)||url);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;maps[name]=tex;
    }
    const solid={};for(const k of ['board','clapboard','brick','stone','paint','glass']){
      solid[k]=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:k==='glass'?.28:.88,map:maps[k]||null,metalness:k==='glass'?.14:0});
    }
    if(reg==='yosemite'||reg==='crater'){
      const textures=reg==='yosemite'?{canvas:resolve('park-canvas.webp'),bark:window.aerieAssetURL?.('shore-bark.webp')||'shore-bark.webp'}:{shake:window.aerieAssetURL?.('building-shingles.webp')||'building-shingles.webp'};
      for(const [name,url] of Object.entries(textures)){
        const m=await new T.TextureLoader().loadAsync(url);m.wrapS=m.wrapT=T.RepeatWrapping;m.colorSpace=T.SRGBColorSpace;m.anisotropy=4;
        solid[name]=new T.MeshStandardMaterial({map:m,vertexColors:true,side:T.DoubleSide,roughness:.95});
      }
    }
    const paneMap=await new T.TextureLoader().loadAsync(window.aerieAssetURL?.('world-buildings/eastern/assets/eastern-window-lights.webp')||'world-buildings/eastern/assets/eastern-window-lights.webp');
    paneMap.colorSpace=T.SRGBColorSpace;paneMap.anisotropy=4;
    solid.window=new T.MeshStandardMaterial({map:paneMap,vertexColors:true,roughness:.45,side:T.DoubleSide});
    solid.contact=new T.MeshBasicMaterial({color:0x382f25,transparent:true,opacity:.25,side:T.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-2});
    if(reg==='acadia'){
      // The emission atlas shares the daylight atlas’s sash and mullion outlines.
      // Only glass transmits light. Wood trim continues to receive the night lighting.
      const emission=await new T.TextureLoader().loadAsync(resolve('acadia-lit-panes.webp'));
      emission.colorSpace=T.SRGBColorSpace;emission.anisotropy=4;
      solid.warm=new T.MeshStandardMaterial({map:paneMap,emissive:0xffffff,emissiveMap:emission,
        emissiveIntensity:.94,roughness:.40,side:T.DoubleSide});
    }
    for(const site of sites){
      const ortho=await new T.TextureLoader().loadAsync(resolve(site.photo));ortho.colorSpace=T.SRGBColorSpace;ortho.anisotropy=8;
      const [l,t,r,b]=site.bounds,uv=(x,z)=>[(x-l)/(r-l),1-(z-t)/(b-t)],roofMat=new T.MeshStandardMaterial({map:ortho,vertexColors:true,side:T.DoubleSide,roughness:.84});
      // The terrain photograph carries streets, building aprons, paths and local
      // vegetation. Feather its edge into the existing world terrain.
      const groundPositions=[],groundUv=[],groundColors=[],groundIndex=[];
      const step=reg==='swiss'?10:8,cols=Math.ceil((r-l)/step)+1,rows=Math.ceil((b-t)/step)+1;
      for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
        const u=i/(cols-1),v=j/(rows-1),x=l+(r-l)*u,z=t+(b-t)*v;
        const fade=Math.max(0,Math.min(1,Math.min(x-l,r-x,z-t,b-z)/20));
        groundPositions.push(x,world.elevation(x,z)+.22,z);groundUv.push(u,1-v);groundColors.push(1,1,1,fade);
        if(j<rows-1&&i<cols-1){const n=j*cols+i;groundIndex.push(n,n+cols,n+1,n+1,n+cols,n+cols+1);}
      }
      const groundGeo=new T.BufferGeometry();groundGeo.setAttribute('position',new T.Float32BufferAttribute(groundPositions,3));
      groundGeo.setAttribute('uv',new T.Float32BufferAttribute(groundUv,2));groundGeo.setAttribute('color',new T.Float32BufferAttribute(groundColors,4));
      groundGeo.setIndex(groundIndex);groundGeo.computeVertexNormals();
      const ground=new T.Mesh(groundGeo,new T.MeshLambertMaterial({map:ortho,vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
      ground.name=site.name+' · mapped streets and building grounds';ground.renderOrder=-1;root.add(ground);
      const cells=new Map();
      function bucket(cx,cz,mat){const k=Math.floor(cx/130)+','+Math.floor(cz/130)+','+mat;if(!cells.has(k))cells.set(k,{mat,p:[],c:[],u:[]});return cells.get(k);}
      for(const rec of site.records){
        const ring=rec.r, edges=ring.map((p,i)=>[length(p,ring[(i+1)%ring.length]),p,ring[(i+1)%ring.length]]).sort((a,b)=>b[0]-a[0]);
        const [long,A,B]=edges[0];if(long<.25)continue;
        const [dx,dz]=[(B[0]-A[0])/long,(B[1]-A[1])/long],coords=ring.map(([x,z])=>[x*dx+z*dz,-x*dz+z*dx]);
        const us=coords.map(p=>p[0]),vs=coords.map(p=>p[1]),lo=Math.min(...us),hi=Math.max(...us),vs0=Math.min(...vs),vs1=Math.max(...vs),mid=(vs0+vs1)/2;
        const cx=(rec.bounds[0]+rec.bounds[2])/2,cz=(rec.bounds[1]+rec.bounds[3])/2,vOf=(x,z)=>-x*dz+z*dx;
        const frame=(u,y,v)=>[u*dx-v*dz,y,u*dz+v*dx];
        const grade=ring.map(([x,z])=>world.elevation(x,z)).sort((a,b)=>a-b),floor=grade[Math.floor(grade.length*.60)]+.16;
        if(reg==='yosemite'&&rec.i==='164025859'){
          const hotel={...rec};
          stats.ahwahnee=await window.installAhwahnee(T,root,world,hotel,floor);
          roofProfiles.set(rec,hotel.clear);
          stats.buildings++;continue;
        }
        const town=reg==='acadia'||reg==='moosehead',hangar=rec.u==='hangar',park=!town,tent=rec.u==='tent'||(site.name==='Curry Village'&&rec.a<33),shelter=rec.u==='roof',isLodge=/Crater Lake Lodge|Ahwahnee Hotel/.test(rec.n);
        const survey=surveyedRoof(profiles[rec.i],floor);
        if(survey){stats.measuredRoofs++;stats.measuredRoofTriangles+=survey.triangles.length;}
        const floors=rec.l|| (isLodge?4:hangar?1:tent||rec.a<75?1:town?(rec.a>680?4:rec.a>100?2:1):rec.a>500?2:1);
        const flat=rec.s==='flat'||(!park&&(rec.u==='retail'||rec.u==='commercial'||rec.a>1400));
        const rise=flat?.26:Math.min(isLodge?8:5.9,Math.max(1.0,(vs1-vs0)*(tent?.48:.30)));
        const generalEave=survey?.eave??floor+(hangar?Math.min(9.8,4.1+Math.sqrt(rec.a)*.087):rec.h?Math.max(2.2,rec.h-rise):tent?1.8:Math.min(20,floors*(park?2.9:3.16)));
        const profile=survey?.height||((x,z)=>generalEave+rise*(1-Math.min(1,Math.abs(vOf(x,z)-mid)/Math.max(.25,(vs1-vs0)/2))));
        roofProfiles.set(rec,survey?(x,z)=>profile(x,z)+.09:profile);
        const id=Number(rec.i),wallColor=hangar?0xa7a69a:tent?0xd2c9aa:town?[0x9a5c47,0xd2c9ad,0xc7c9b9,0xb09c7e,0xa6b7ae][id%5]:[0x8b7360,0x8d795f,0x75654f,0xa18e72][id%4];
        const trim=tent?0xb1a68b:park?0x6d5845:0xdbd8c2;
        function face(m,arr,c=0xffffff,custom){
          const dest=bucket(cx,cz,m);color.setHex(c);const order=arr.length===3?[0,1,2]:[0,1,2,0,2,3];
          const ab=arr[1].map((v,i)=>v-arr[0][i]),len=Math.max(.001,Math.hypot(ab[0],ab[2]));
          for(const i of order){const [x,y,z]=arr[i];dest.p.push(x,y,z);dest.c.push(color.r,color.g,color.b);dest.u.push(...(custom?custom(x,z,y,i):[(x*ab[0]+z*ab[2])/(len*3.3),y/3.3]));}
        }
        const special=parkForm(reg,site.name,rec,cx,cz);
        if(special){
          const center=(hi+lo)/2,at=(u,h,v)=>frame(center+u,floor+h,mid+v);
          const local=(x,z)=>[x*dx+z*dz-center,-x*dz+z*dx-mid];
          roofProfiles.set(rec,buildParkForm(special,rec,floor,hi-lo,vs1-vs0,at,local,face,indexCover));
          stats[special]=(stats[special]||0)+1;stats.buildings++;
          if(special==='canvasTents')stats.canvasCabins++;
          continue;
        }
        const useBrick=town&&['retail','commercial','apartments'].includes(rec.u)&&rec.a>170;
        const wallMaterial=isLodge?'stone':useBrick?'brick':town?'clapboard':'board';
        const bodyTint=useBrick?0xe7cfb9:wallColor;
        const tentFrame=tent&&ring.length===4;
        if(tentFrame)stats.canvasCabins++;
        const orientation=Math.sign(ring.reduce((v,a,i)=>{const b=ring[(i+1)%ring.length];return v+a[0]*b[1]-b[0]*a[1];},0));
        for(let i=0;i<ring.length;i++){
          const a=ring[i],e=ring[(i+1)%ring.length],span=length(a,e);if(span<.1)continue;
          const x=(e[0]-a[0])/span,z=(e[1]-a[1])/span,ex=orientation*z,ez=-orientation*x;
          const P=(u,y,depth=0)=>[a[0]+x*u+ex*depth,y,a[1]+z*u+ez*depth];
          const panel=(m,c,u0,y0,u1,y1,d)=>face(m,[P(u0,y0,d),P(u1,y0,d),P(u1,y1,d),P(u0,y1,d)],c);
          const edge=survey?survey.edges[i].map(k=>survey.verts[k]).concat([survey.verts[survey.edges[(i+1)%ring.length][0]]]):null;
          const eave=edge?Math.min(generalEave,...edge.map(p=>p[1])):generalEave;
          if(shelter){panel('board',trim,0,floor,.27,eave,0);continue;}
          panel(wallMaterial,bodyTint,0,Math.min(grade[0]-.52,floor-.6),span,eave,0);
          if(!tent&&!hangar)panel('stone',0xb7aea0,0,floor-.38,span,floor+.33,.035);
          const gradeA=world.elevation(...a)+.27,gradeB=world.elevation(...e)+.27;
          face('contact',[P(0,gradeA,.01),P(span,gradeB,.01),P(span,gradeB,.48),P(0,gradeA,.48)]);
          // Project the roof and its dark underside along every exterior return.
          const lip=tent?.24:flat?.17:park?.53:.38;
          const stops=[0,span],crossA=vOf(...a)-mid,crossB=vOf(...e)-mid;
          if(edge){for(let j=1;j+1<edge.length;j++)stops.splice(stops.length-1,0,(edge[j][0]-a[0])*x+(edge[j][2]-a[1])*z);}
          else if(crossA*crossB<0)stops.splice(1,0,span*crossA/(crossA-crossB));
          for(let j=1;j<stops.length;j++){
            const u=stops[j-1],v=stops[j],aa=P(u,0,0),bb=P(v,0,0);
            const ya=profile(aa[0],aa[2])+.07,yb=profile(bb[0],bb[2])+.07;
            const y0=ya-.10,y1=yb-.10;
            const ext=[P(u,ya,-.015),P(v,yb,-.015),P(v,y1,lip),P(u,y0,lip)];
            face('roof',ext,0xf0ece0,uv);
            face('paint',[P(u,y0,lip),P(v,y1,lip),P(v,y1-.15,lip),P(u,y0-.15,lip)],tent?0xb0a68c:trim);
            face('paint',[P(u,ya-.16,.01),P(v,yb-.16,.01),P(v,y1-.15,lip),P(u,y0-.15,lip)],0x594d40);
          }
          const ha=profile(...a),hb=profile(...e),va=vOf(...a)-mid,vb=vOf(...e)-mid;
          if(edge){
            for(let j=1;j<stops.length;j++){
              const u=stops[j-1],v=stops[j],ya=edge[j-1][1],yb=edge[j][1];
              if(Math.max(ya,yb)>eave+.015)face(wallMaterial,[P(u,eave),P(v,eave),P(v,yb),P(u,ya)],bodyTint);
            }
          }else if(va*vb<0){const u=span*va/(va-vb);face('board',[P(0,eave),P(u,eave),P(u,eave+rise),P(0,ha)],wallColor);face('board',[P(u,eave),P(span,eave),P(span,hb),P(u,eave+rise)],wallColor);}
          else face('board',[P(0,eave),P(span,eave),P(span,hb),P(0,ha)],wallColor);
          panel('paint',trim,0,eave-.19,span,eave+.03,.09);
          if(tent){
            if(span<2)continue;
            if(tentFrame){
              const short=span<=(vs1-vs0)*1.12;
              panel('board',0x9c8769,.02,floor-.09,span-.02,floor+.43,.047);
              if(short){
                const apex=profile(...[(a[0]+e[0])/2,(a[1]+e[1])/2]),center=span/2;
                panel('paint',0x50483a,center-.53,floor+.04,center+.53,eave-.02,.07);
                panel('paint',0xcbbd9f,center-.42,floor+.13,center+.42,eave-.11,.09);
                panel('paint',0x666257,center-.35,floor+.65,center+.35,eave-.22,.12);
                face('paint',[P(.11,eave,.12),P(center,apex-.1,.12),P(center-.58,eave-.20,.12)],0xd7ccb0);
                face('paint',[P(span-.11,eave,.12),P(center,apex-.1,.12),P(center+.58,eave-.20,.12)],0xb8aa8c);
              }else{
                const bays=Math.max(2,Math.round(span/2.8));
                for(let j=0;j<bays;j++){const u=(j+.5)*span/bays,half=span/bays*.31;
                  panel('paint',0x726f5f,u-half,floor+.70,u+half,eave-.26,.06);
                  face('paint',[P(u-half-.1,eave-.17,.04),P(u+half+.1,eave-.17,.04),P(u+half+.1,eave-.42,.32),P(u-half-.1,eave-.42,.32)],0xd6c9aa);
                }
              }
            }else if(i%2===0)panel('board',0x705c46,span*.39,floor,span*.61,eave-.12,.09);
            continue;
          }
          if(hangar){
            const outward=ex+ez;
            for(let u=.32;u<span;u+=.67)panel('paint',0xb7b6ad,u-.040,floor,u+.040,eave-.19,.055);
            if(span>7&&outward>-.1){
              const doorHalf=Math.min(span*.43,15),center=span*.5,lo=center-doorHalf,hi=center+doorHalf;
              panel('paint',0x535a59,lo-.14,floor,hi+.14,eave-.34,.10);
              panel('paint',id%3?0x9a9e99:0x9c887b,lo,floor+.07,hi,eave-.55,.14);
              for(let seam=lo+1.9;seam<hi;seam+=1.9)panel('paint',0x727a75,seam-.035,floor+.08,seam+.035,eave-.58,.16);
              panel('glass',0x506265,lo+.16,eave-2.1,hi-.16,eave-1.62,.18);
            }
            continue;
          }
          const bays=Math.min(28,Math.floor(span/(reg==='acadia'?3.4:4.4)));
          const wallLevels=survey?Math.min(floors,Math.max(1,Math.round((eave-floor)/2.55))):floors;
          for(let row=0;row<wallLevels;row++)for(let k=0;k<bays;k++){
            const u=span*(k+.5)/bays,band=(eave-floor)/wallLevels,bot=floor+row*band+Math.min(.78,band*.24),top=Math.min(eave-.26,bot+band*.55);
            const storefront=town&&row===0&&['commercial','retail','hotel'].includes(rec.u)&&span>8;
            if(storefront&&k%3===0){
              const half=Math.min(1.68,span/bays*.44),shade=(id%3===0?0x865443:id%3===1?0x65766d:0xac966e);
              const awning=[P(u-half,top+.35,.12),P(u+half,top+.35,.12),P(u+half,top-.08,1.0),P(u-half,top-.08,1.0)];
              face('paint',awning,shade);indexCover(awning);
            }
            const half=storefront?Math.min(1.4,span/bays*.41):Math.min(.78,span/bays*.23),door=row===0&&k===Math.floor(bays/2)&&span>5&&i%3===0;
            panel('paint',trim,u-half-.12,door?floor:bot-.08,u+half+.12,top+.10,.075);
            if(door){
              panel('board',park?0x695846:0x655e51,u-half,floor+.04,u+half,top,.105);
              panel('glass',0x52636a,u-half*.74,floor+(top-floor)*.39,u+half*.74,top-.19,.14);
              if(!flat&&span===long&&span>7&&eave-floor>2.6){
                const width=Math.min(2.25,span*.22),peak=top+.88,rim=top+.34,back=.08,front=1.85;
                for(const sign of [-1,1]){
                  const slope=[P(u,peak,back),P(u+sign*width,rim,back),P(u+sign*width,rim,front),P(u,peak,front)];
                  face('board',slope,0x685747);indexCover(slope);
                  panel('paint',trim,u+sign*(width-.22)-.085,floor,u+sign*(width-.22)+.085,rim,front-.18);
                  face('paint',[P(u+sign*(width-.22)+.08,floor,front-.18),P(u+sign*(width-.22)+.08,floor,front-.35),P(u+sign*(width-.22)+.08,rim,front-.35),P(u+sign*(width-.22)+.08,rim,front-.18)],0x8e8173);
                }
                face('board',[P(u-width,rim,front),P(u+width,rim,front),P(u,peak,front)],0xb29e80);
                face('stone',[P(u-width,floor+.12,0),P(u+width,floor+.12,0),P(u+width,floor+.12,front+.32),P(u-width,floor+.12,front+.32)],0xb8ad96);
                stats.entryRoofs++;
              }
            }else{
              const warm=reg==='acadia'&&(id+row*3+k*7)%11<3;
              const light=(id+k*3+row*5+i)%16,c=light%4,r=Math.floor(light/4);
              const pu=(u0,v0)=>[(c+.035+.93*u0)/4,1-(r+.035+.93*(1-v0))/4];
              const frame=[P(u-half,bot,.11),P(u+half,bot,.11),P(u+half,top,.11),P(u-half,top,.11)];
              const atlasUV=[pu(0,0),pu(1,0),pu(1,1),pu(0,1)];
              face(warm?'warm':'window',frame,0xf1efe5,(x,z,y,j)=>atlasUV[j]);
              face('paint',[P(u-half-.12,bot-.08,.07),P(u+half+.12,bot-.08,.07),P(u+half+.12,bot-.08,.28),P(u-half-.12,bot-.08,.28)],trim);
              panel('paint',trim,u-half-.12,bot-.16,u+half+.12,bot-.08,.28);
            }
            stats.windows++;
          }
        }
        // Split each roof polygon at its ridge, including concave footprints, so
        // the inclined planes meet at a continuous, geographically mapped ridge.
        const cut=(poly,sgn)=>{const out=[];for(let j=0;j<poly.length;j++){const a=poly[j],q=poly[(j+1)%poly.length],av=(vOf(...a)-mid)*sgn,bv=(vOf(...q)-mid)*sgn;if(av>=0)out.push(a);if((av<0)!==(bv<0)){const f=av/(av-bv);out.push([a[0]+(q[0]-a[0])*f,a[1]+(q[1]-a[1])*f]);}}return out;};
        if(survey){
          for(const {a,b,c} of survey.triangles)face('roof',[a,b,c].map(p=>[p[0],p[1]+.09,p[2]]),0xffffff,uv);
          stats.buildings++;continue;
        }
        const tr=T.ShapeUtils.triangulateShape(ring.map(p=>new T.Vector2(...p)),[]);
        for(const tri of tr)for(const s of [-1,1]){const pts=cut(tri.map(i=>ring[i]),s);for(let j=1;j<pts.length-1;j++){const p=[pts[0],pts[j],pts[j+1]];face('roof',p.map(([x,z])=>[x,profile(x,z)+.09,z]),0xffffff,uv);}}
        if(isLodge){
          for(const vSide of [-1,1])for(let i=1;i<Math.min(10,Math.floor((hi-lo)/5));i++){
            const u=lo+(hi-lo)*i/Math.min(10,Math.floor((hi-lo)/5)),v=mid+vSide*(vs1-vs0)*.36,foot=frame(u,0,v);
            if(!inside(ring,foot[0],foot[2]))continue;
            const y=profile(foot[0],foot[2]),P=(uu,yy,vv)=>frame(u+uu,yy,v+vv*vSide);
            face('board',[P(-1,y-.33,.6),P(1,y-.33,.6),P(1,y+1.54,.6),P(-1,y+1.54,.6)],wallColor);
            face('glass',[P(-.68,y+.12,.64),P(.68,y+.12,.64),P(.68,y+1.32,.64),P(-.68,y+1.32,.64)],0x53696a);
            for(const side of [-1,1])face('board',[P(side*1.15,y+1.57,.85),P(0,y+2.38,.85),P(0,y+2.38,-2.2),P(side*1.15,y+1.57,-2.2)],0x685a4d);stats.dormers++;
          }
        }
        stats.buildings++;
      }
      for(const batch of cells.values()){
        const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(batch.p,3));geo.setAttribute('color',new T.Float32BufferAttribute(batch.c,3));geo.setAttribute('uv',new T.Float32BufferAttribute(batch.u,2));geo.computeVertexNormals();geo.computeBoundingSphere();
        const m=new T.Mesh(geo,batch.mat==='roof'?roofMat:solid[batch.mat]);m.name=site.name+' · '+batch.mat;m.receiveShadow=true;root.add(m);
      }
      report.push({name:site.name,count:site.records.length});
    }
    function clearance(x,z){
      if(!root.visible||!root.parent)return -Infinity;
      const record=footprint(reg,x,z);
      let height=record?roofProfiles.get(record)?.(x,z)??-Infinity:-Infinity;
      for(const p of porchCells.get(key(x,z))||[]){
        const dx=x-p.a[0],dz=z-p.a[2],s=dx*p.sx+dz*p.sz,t=dx*p.tx+dz*p.tz;
        if(s>=-1e-8&&s<=1+1e-8&&t>=-1e-8&&t<=1+1e-8)height=Math.max(height,p.a[1]+s*p.dyU+t*p.dyV);
      }
      return height;
    }
    return {stats,clearance,setEnabled(on){root.visible=!!on;},dispose(){
      root.removeFromParent();porchCells.clear();
      const materials=new Set(),textures=new Set();
      root.traverse(node=>{if(node.isMesh){node.geometry.dispose();materials.add(node.material);}});
      for(const material of materials){
        for(const value of Object.values(material))if(value?.isTexture)textures.add(value);
        material.dispose();
      }
      for(const texture of textures)texture.dispose();
    }};
  };
})();
