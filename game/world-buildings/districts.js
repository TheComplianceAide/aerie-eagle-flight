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
  function localChurchFacade(floor,face,survey,regCover){
    // East runs along the measured nave. South faces Mount Desert Street.
    const X=.97356,Z=-.22843;
    const P=(u,y,v)=>[-1485+X*u-Z*v,floor+y,-7420+Z*u+X*v];
    const F=(material,points,color)=>face(material,points.map(a=>P(...a)),color,(x,z,y)=>[(x+z)*.46,y*.40]);
    const snap=(material,points,color)=>{const w=points.map(a=>P(...a));face(material,w,color,(x,z)=>[x*.43,z*.43]);regCover(w);};
    for(const {a,b,c} of survey.triangles)face('siteShakes',[a,b,c],0xb5b5b8,(x,z)=>[x*.58,z*.58]);
    for(const e of survey.edges){
      for(let j=1;j<e.length;j++){
        const a=survey.verts[e[j-1]],b=survey.verts[e[j]],h=Math.min(a[1],b[1],floor+3.3);
        face('siteStone',[[a[0],floor-1,a[2]],[b[0],floor-1,b[2]],[b[0],h,b[2]],[a[0],h,a[2]]],0xaf9d88);
        face('siteShakes',[[a[0],h,a[2]],[b[0],h,b[2]],b,a],0x9b7964);
      }
    }
    const tx=.493,tz=.173,rx=4.66,rz=5.58,cap=19.637,eave=12.10;
    const corners=[[-rx,-rz],[rx,-rz],[rx,rz],[-rx,rz]].map(([u,v])=>[u+tx,v+tz]);
    for(let i=0;i<4;i++){
      const a=corners[i],b=corners[(i+1)%4];
      F('siteShakes',[[a[0],4.5,a[1]],[b[0],4.5,b[1]],[b[0],eave,b[1]],[a[0],eave,a[1]]],0xae9281);
      F('board',[[a[0],eave-.31,a[1]],[b[0],eave-.31,b[1]],[b[0],eave+.055,b[1]],[a[0],eave+.055,a[1]]],0x766553);
      snap('siteShakes',[[tx+(a[0]-tx)*1.042,eave,a[1]+(a[1]-tz)*.042],[tx+(b[0]-tx)*1.042,eave,b[1]+(b[1]-tz)*.042],[tx,cap,tz]],0x8c877d);
    }
    // Rose and lancet glass use original colored tracery built from polygons.
    // The color is restrained as seen from outdoors at night.
    const roseU=21.96,roseV=.11,roseY=6.79;
    const palette=[0x935c49,0x93754f,0x617d90,0x748c94,0x786f8c,0x82685d];
    const G=(v,y,off=0)=>[roseU+off,y,v];
    // The green-paneled east end is visible from the cemetery. A round
    // opening fits inside its curved surround under the shingled gable.
    const panel=[[-3.79,4.48],[3.79,4.48],[3.79,5.49],[3.17,7.0],[2.52,8.55],[.12,10.83],[-2.52,8.55],[-3.14,7.02],[-3.79,5.49]];
    for(let i=1;i<panel.length-1;i++)F('paint',[G(...panel[0]),G(...panel[i]),G(...panel[i+1])],0x42624f);
    const radius=2.16,dx=.33;
    // A clipped array of uneven leaded panes conveys the color of the window
    // at dusk. Individual historic imagery is not reproduced.
    for(let i=0;i<48;i++){
      const a=i*Math.PI/24,b=(i+1)*Math.PI/24;
      const radial=(r,t,off)=>G(roseV+r*Math.cos(t),roseY+r*Math.sin(t),off);
      F('paint',[radial(radius+.16,a,.028),radial(radius+.16,b,.028),radial(radius-.03,b,.028),radial(radius-.03,a,.028)],0x789286);
      F('glass',[G(roseV,roseY,.042),radial(radius-.04,a,.042),radial(radius-.04,b,.042)],0x33404a);
    }
    const colors=[0x5d6d92,0x707d9d,0x7b829c,0x536f8e,0x8b899f,0x9a987e,0x6e89a1,0x60768c];
    for(let row=0;row<16;row++){
      const y0=-2.07+row*.26,y1=y0+.233;
      const half=y=>Math.sqrt(Math.max(0,(radius-.065)**2-y*y));
      for(let col=0;col<15;col++){
        const left=-2.40+col*dx+(row%2)*.10,right=left+dx-.018;
        const b0=Math.max(left,-half(y0)),b1=Math.min(right,half(y0)),t0=Math.max(left,-half(y1)),t1=Math.min(right,half(y1));
        if(b1<=b0||t1<=t0)continue;
        const c=colors[(col*13+row*7+Math.round(Math.sin(col*3.1+row)*5)+80)%colors.length];
        F('siteGlass',[G(roseV+b0,roseY+y0,.063),G(roseV+b1,roseY+y0,.063),G(roseV+t1,roseY+y1,.063),G(roseV+t0,roseY+y1,.063)],c);
      }
    }
    for(const v of [-5.54,-1.67,1.72,5.50]){
      F('siteStone',[G(v-.32,.04,-.08),G(v+.32,.04,-.08),G(v+.32,3.48,-.08),G(v-.32,3.48,-.08)],0xc1ae93);
    }
    F('paint',[G(-6.05,3.36,.02),G(5.9,3.36,.02),G(5.9,3.56,.02),G(-6.05,3.56,.02)],0x476150);
    for(let i=0;i<18;i++){const v=-5.66+i*.64;F('board',[G(v,3.35,.06),G(v+.14,3.35,.06),G(v+.1,3.16,.01),G(v,3.16,.01)],0x776c5b);}
    const lancet=(side,c,y,w,h,loc,material='siteGlass')=>{
      const G=(du,dy)=>side==='south'?[c+du,y+dy,loc]:side==='north'?[c+du,y+dy,loc]:[loc,y+dy,c+du];
      const inner=(W,H,bottom,mat,color)=>{
        const arr=[G(-W,bottom),G(W,bottom),G(W,H*.71),G(0,H),G(-W,H*.71)];
        F(mat,[arr[0],arr[1],arr[2],arr[4]],color);F(mat,[arr[4],arr[2],arr[3]],color);
      };
      // Separate the surround and inset glass to prevent competing depth.
      inner(w+.105,h+.13,-.08,'stone',0xa49a86);
      loc+=(side==='north'||side==='west'?-.038:.038);
      inner(w,h,0,material,material==='glass'?0x363631:palette[Math.abs(Math.round(c*19))%6]);
      if(material!=='glass'){
        loc+=(side==='north'||side==='west'?-.018:.018);
        F('paint',[G(-.027,0),G(.027,0),G(.027,h*.92),G(-.027,h*.92)],0x524a42);
        F('paint',[G(-w,h*.38),G(w,h*.38),G(w,h*.38+.046),G(-w,h*.38+.046)],0x514941);
      }
    };
    for(const s of ['north','south','east','west']){
      const q=s==='south'?tz+rz+.04:s==='north'?tz-rz-.04:s==='east'?tx+rx+.04:tx-rx-.04;
      for(let i=-1;i<=1;i++)lancet(s,(s==='east'||s==='west'?tz:tx)+i*.86,9.2,.22,1.94,q,'glass');
    }
    for(const v of [-1,1])for(let k=0;k<8;k++){
      const c=8.66+k*1.57;for(const du of [-.25,.25])lancet(v>0?'south':'north',c+du,1.36,.16,1.55,v>0?5.88:-7.36);
    }
    for(const u of [-.65,1.74])lancet('south',u,1.54,.35,3.58,11.05);
    for(const v of [-4.35,-2.7,2.7,4.35])lancet('east',v,.94,.44,2.06,21.86);
    for(const v of [-3.2,-1.63,0,1.63,3.2])lancet('west',v,2.40,.37,3.99-.49*Math.abs(v),-15.28);
    // The east portal sits between three other stone bays, below the rose.
    for(const v of [-1,1])F('board',[[21.87,.04,v*.04],[21.87,.04,v*1.06],[21.87,2.53,v*1.06],[21.87,2.53,v*.04]],0x6b5846);
    // The footprint already contains the south porch and chapel roofs.
    return survey.height;
  }
  function underbargli(floor,record,survey,world,face,cover,mappedGround){
    const main=record.i==='228155958',X=.99728,Z=.07377;
    const ox=main?610.94:612.98,oz=main?-569.50:-558.53;
    const P=(u,y,v)=>[ox+X*u-Z*v,floor+y,oz+Z*u+X*v];
    const ax=(w)=>[(w[0]-ox)*X+(w[2]-oz)*Z,w[1]-floor,-(w[0]-ox)*Z+(w[2]-oz)*X];
    function emit(mat,col,pts,isStationaryRoof=false){
      const g=pts.map(a=>P(...a)),A=pts[0],B=pts[1],dir=B.map((n,j)=>n-A[j]),len=Math.hypot(...dir)||1;
      const uv=(x,z,y,i)=>{const v=pts[i];return [v.reduce((n,k,j)=>n+k*dir[j]/len,0)*.64,(Math.abs(dir[1])/len>.68?v[0]+v[2]:v[1])*.68];};
      face(mat,g,col,uv);if(isStationaryRoof)cover(g);
    }
    const box=(u0,u1,y0,y1,v0,v1,mat,col)=>{
      const a=[u0,y1,v0],b=[u1,y1,v0],c=[u1,y1,v1],d=[u0,y1,v1];emit(mat,col,[a,b,c,d]);
      for(const [first,next] of [[a,b],[b,c],[c,d],[d,a]])emit(mat,col,[first,next,[next[0],y0,next[2]],[first[0],y0,first[2]]]);
    };
    // Both known roof surfaces come from the same registered Swiss survey.
    for(const {a,b,c} of survey.triangles){
      face('hutRoof',[a,b,c],0xffffff,(x,z)=>[(x-584)/51,1-(z+591)/52]);
    }
    const ring=record.r;
    for(const [i,e] of survey.edges.entries()){
      const all=e.concat(survey.edges[(i+1)%ring.length][0]);
      for(let j=1;j<all.length;j++){
        const c=survey.verts[all[j-1]],d=survey.verts[all[j]],a=ax(c),b=ax(d);
        const low=main?.36:.21;
        const baseA=Math.min(-.30,world.elevation(c[0],c[2])-floor-.32),baseB=Math.min(-.30,world.elevation(d[0],d[2])-floor-.32);
        emit('stone',0xb2a593,[[a[0],baseA,a[2]],[b[0],baseB,b[2]],[b[0],low,b[2]],[a[0],low,a[2]]]);
        emit('board',main?0x8b7157:0x88725e,[[a[0],low,a[2]],[b[0],low,b[2]],b,a]);
      }
    }
    if(!main)return;
    const window=(u,v,y,w,h)=>{
      box(u-.07,u,y-.065,y+h+.065,v-w-.065,v+w+.065,'board',0x694e3d);
      box(u-.095,u-.071,y,y+h,v-w,v+w,'glass',0x4e5554);
      box(u-.12,u-.095,y+h*.48,y+h*.51,v-w,v+w,'board',0xb59979);
      box(u-.12,u-.095,y,y+h,v-.026,v+.026,'board',0xb59979);
    };
    // Timber gable with three small lights and the service openings below.
    for(const v of [-1.52,-.03,1.46])window(-5.56,v,2.03,.32,.43);
    for(const v of [-.78,1.43,3.10])window(-5.56,v,.74,.51,.68);
    for(const v of [-2.92,-2.29])box(-5.70,-5.59,.06,1.91,v-.31,v+.31,'board',0x70553f);
    // Tie the seating shelf to its measured site instead of leaving a tall
    // straight wall at the coarse native DEM's drop. Its gravel and grass
    // come from this 51 × 52 metre SWISSIMAGE cutout.
    const geoUV=(x,z)=>[(x-584)/51,1-(z+591)/52];
    const surface=(x,z)=>{
      const u=(x-ox)*X+(z-oz)*Z,v=-(x-ox)*Z+(z-oz)*X;
      const base=Math.max(world.elevation(x,z)+.24,mappedGround(x,z)+.06);
      const d=Math.hypot(Math.max(-12.75-u,u+5.7,0),Math.max(-4.35-v,v-5.1,0));
      const t=Math.max(0,Math.min(1,1-d/8.15)),blend=t*t*(3-2*t);
      const shelf=floor-.31+.110*(Math.max(-12.75,Math.min(-5.75,u))+5.75);
      return [x,base+Math.max(0,shelf-base)*blend,z];
    };
    for(let j=0;j<24;j++)for(let i=0;i<24;i++){
      const x=584+i*51/24,z=-591+j*52/24,dx=51/24,dz=52/24;
      const a=surface(x,z),b=surface(x+dx,z),c=surface(x+dx,z+dz),d=surface(x,z+dz);
      for(const tri of [[a,b,c],[a,c,d]]){
        face('hutGround',tri,0xffffff,geoUV);
        if(tri.some(v=>v[1]>world.elevation(v[0],v[2])+.32))cover(tri);
      }
    }
    // The doors and gable receive the deep timber trim visible from the terrace.
    for(const v of [-4.38,-2.06,2.07,4.32])box(-5.63,-5.55,.38,2.03,v-.042,v+.042,'board',0x705940);
    for(const y of [.47,1.91])box(-5.68,-5.55,y,y+.095,-4.74,4.63,'board',0x735b44);
    const deckY=u=>.035+.110*(u+5.75);
    const top=.035,pad=[[-12.5,-4.05],[-6.03,-4.05],[-6.03,4.09],[-12.5,4.09]];
    // The hardstand lies west of the hut on SWISSIMAGE. Cap the low outer wall
    // against this run's native terrain to avoid hovering on a simplified DEM.
    for(let i=0;i<4;i++){
      const a=pad[i],b=pad[(i+1)%4],pa=P(a[0],0,a[1]),pb=P(b[0],0,b[1]);
      const ga=Math.min(top-.12,world.elevation(pa[0],pa[2])-floor-.08),gb=Math.min(top-.12,world.elevation(pb[0],pb[2])-floor-.08);
      emit('stone',0xaca195,[[a[0],ga,a[1]],[b[0],gb,b[1]],[b[0],deckY(b[0]),b[1]],[a[0],deckY(a[0]),a[1]]]);
    }
    const deck=pad.map(a=>P(a[0],deckY(a[0]),a[1]));
    face('hutGravel',deck,0xb8ad95,(x,z)=>[x*.80,z*.80]);cover(deck);
    for(const v of [-3.58,-1.6,.25,2.06,3.98])box(-12.55,-12.39,deckY(-12.47),deckY(-12.47)+1.02,v-.065,v+.065,'board',0x937e64);
    for(const y of [.42,.77])box(-12.52,-12.44,deckY(-12.47)+y,deckY(-12.47)+y+.14,-3.65,4.0,'board',0xa6967c);
    function table(u,v,radius){
      const g=deckY(u);
      box(u-.83,u+.83,g+.71,g+.81,v-.42,v+.42,'board',0xb09a7e);
      for(const d of [-1,1]){
        box(u-.86,u+.86,g+.37,g+.45,v+d*.65-.16,v+d*.65+.16,'board',0x896c52);
        box(u+d*.56-.055,u+d*.56+.055,g-.08,g+.73,v-.60,v+.6,'board',0x77634d);
      }
      box(u-.028,u+.028,g+.79,g+2.61,v-.028,v+.028,'paint',0xb0aaa1);
      const segments=12;
      const Q=(angle,y,r)=>[u+r*Math.cos(angle),g+y,v+r*Math.sin(angle)];
      for(let k=0;k<segments;k++){
        const a=k*2*Math.PI/segments,b=(k+1)*2*Math.PI/segments;
        const rimA=Q(a,2.13,radius),rimB=Q(b,2.13,radius),col=(k%2===0)?0xc0483d:0xe4dcc8;
        emit('paint',col,[[u,g+2.65,v],rimA,rimB],true);
        emit('paint',col,[rimA,rimB,Q(b,2.06,radius),Q(a,2.06,radius)]);
      }
    }
    for(const [u,v,rad] of [[-7.62,-2.47,1.20],[-7.78,.22,1.18],[-7.66,2.78,1.17],[-10.73,-1.57,1.23],[-10.63,1.67,1.23]])table(u,v,rad);
  }

  const drives=[
    [11,[[535,194],[600,223],[645,255],[733,323],[746,328],[787,334],[826,336],[842,342],[856,358],[869,387],[865,405],[855,427]]],
    [8,[[718,320],[742,343],[767,371],[794,389],[815,399],[841,403],[867,394],[888,379],[914,369],[943,377]]],
    [6,[[645,255],[616,289],[579,332],[541,365]]],
    [6,[[735,342],[744,382],[766,422]]]
  ];
  // Use the same surveyed image frame for vegetation and paving. Only
  // reject roots on the road or within the painted parking rows.
  window.rimVillagePaving=(x,z,r=0)=>{
    if(x< -1554-r||x> -1284+r||z<3930-r||z>4086+r)return false;
    const dx=x+1461,dz=z-3980;
    const u=(.793*dx+.609*dz)/.99973,v=(.793*dz-.609*dx)/.99973;
    if(u>=-12-r&&u<=60+r&&v>=-3-r&&v<=12+r)return true;
    const site=surveys.get('crater')?.sites.find(site=>site.name==='Rim Village');
    if(!site)return false;
    const [west,north,east,south]=site.bounds;
    const i=(x-west)*937/(east-west),j=(z-north)*424/(south-north);
    for(const [width,pts] of drives){
      const rad=width*.5+r*937/(east-west);
      for(let k=1;k<pts.length;k++){
        const [ax,ay]=pts[k-1],[bx,by]=pts[k];
        const a=bx-ax,b=by-ay,t=Math.max(0,Math.min(1,((i-ax)*a+(j-ay)*b)/(a*a+b*b)));
        if((i-ax-a*t)**2+(j-ay-b*t)**2<=rad*rad)return true;
      }
    }
    return false;
  };

  // Trace the drive and footpaths in the existing Rim Village orthophoto.
  // The control points refer to its native 937 by 424 pixels. Widths are
  // reconstructed. The feathered mask is shared by every terrain triangle.
  function rimApproach(T,ground,world,bounds,surface){
    const canvas=document.createElement('canvas');
    canvas.width=1874;canvas.height=848;
    const ctx=canvas.getContext('2d');
    ctx.scale(2,2);
    ctx.lineJoin='round';ctx.lineCap='round';
    ctx.fillStyle='black';ctx.fillRect(0,0,937,424);
    const walks=[
      [2.4,[[729,320],[757,315],[781,324],[821,326],[839,331],[861,354],[871,371]]],
      [2.4,[[772,322],[763,304],[765,286],[798,269],[825,269],[848,283],[891,324],[921,358],[941,371]]],
      [1.8,[[765,284],[736,277],[702,279],[681,289]]],
      [1.8,[[769,281],[748,246],[723,205]]]
    ];
    function draw([width,pts],extra,col){
      ctx.beginPath();
      for(const [x,y] of pts)ctx.lineTo(x,y);
      ctx.lineWidth=width+extra;ctx.strokeStyle=col;ctx.stroke();
    }
    // Pack the surveyed road, gravel shoulder and wear into the existing
    // mask. Draw all shoulders first so a junction stays open. Red holds
    // coverage, green holds the pair of wheel tracks along each lane and
    // blue separates the worn edge of the seal from the packed cinders.
    for(const path of walks)draw(path,0,'#540000');
    for(const [spread,tint] of [[3.3,'#390000'],[1.6,'#8d0000'],[.6,'#b40055'],[0,'#ff003e'],[-.8,'#ff0000']])
      for(const path of drives)draw(path,spread,tint);
    for(const [width,pts] of drives){
      for(const radius of [.73,.30]){
        draw([width*radius,pts],.76,'#ffcc00');
        draw([width*radius,pts],-.62,'#ff0000');
      }
    }
    const material=ground.material;
    // Retain soil around the roots next to the paths.
    const [west,north,east,south]=bounds;
    world.landscape?.woodland?.visit(west,north,east,south,(x,y,z,h,w)=>{
      if(h<1.5)return;
      const i=(x-west)*937/(east-west),j=(z-north)*424/(south-north);
      const r=Math.min(4.1,1.7+.45*w);
      ctx.beginPath();ctx.arc(i,j,r,0,Math.PI*2);
      ctx.fillStyle='black';ctx.fill();
    });
    const mask=new T.CanvasTexture(canvas);
    mask.anisotropy=4;
    material.userData.plainFinish=true;
    material.emissiveMap=mask;
    material.customProgramCacheKey=()=> 'rim-lodge-drives-v2';
    material.onBeforeCompile=shader=>{
      shader.uniforms.pavingGrain={value:surface};
      shader.fragmentShader='uniform sampler2D pavingGrain;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
        vec3 mask=texture2D(emissiveMap,vEmissiveMapUv).rgb;
        vec2 st=vEmissiveMapUv*vec2(106.,48.);
        float grain=clamp(dot(diffuseColor.rgb,vec3(.26,.63,.11)),.04,.5);
        vec3 aggregate=texture2D(pavingGrain,st).rgb;
        vec3 frost=texture2D(pavingGrain,mat2(.76,.65,-.65,.76)*st*.28).rgb;
        float edge=max(.058,.43*fwidth(mask.r));
        float road=smoothstep(.64-edge,.79+edge,mask.r);
        float wear=clamp(.28+.71*grain+4.2*aggregate.g+2.7*frost.r,.52,1.46);
        vec3 ash=vec3(.31,.229,.153)*wear*(.7+2.9*aggregate.b);
        vec3 seal=vec3(.103,.092,.082)*wear*(1.-.20*mask.g+.45*mask.b);
        float shoulder=1.-smoothstep(.035,.19+edge,abs(mask.r-.58));
        diffuseColor.rgb=mix(ash,seal,road)*(1.-.48*shoulder);
        diffuseColor.a*=smoothstep(.026,.34,mask.r);
      `);
    };
    ground.renderOrder=2;
  }

  // Project the occupied ground-floor windows onto the same photograph as
  // the pavement. The light travels away from its own wall, with a narrow
  // sill shadow, a soft jamb shadow and a small pool of reflected light.
  // The second channel carries signed distance to the nearest curb. The
  // pavement and light pools consequently stay on the same terrain triangles.
  // Project the same pools onto outward-facing siding. Height is relative
  // to the triangulated street, including on the steep roads above the harbor.
  function streetBounce(T,mat,texture,[l,t,r,b]){
    const prev=mat.onBeforeCompile,key=mat.customProgramCacheKey();
    mat.customProgramCacheKey=()=>key+'|storefront';
    mat.onBeforeCompile=function(s,...args){
      prev.call(this,s,...args);
      s.uniforms.streetEnergy={value:texture};
      s.uniforms.streetBounds={value:new T.Vector4(l,b,1/(r-l),1/(t-b))};
      s.vertexShader='attribute float curbHeight;\nvarying vec3 sidewalk;\n'+s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nsidewalk=vec3(position.xz,curbHeight);');
      s.fragmentShader='uniform sampler2D streetEnergy;\nuniform vec4 streetBounds;\nvarying vec3 sidewalk;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 faceOut=normalize(normal*mat3(viewMatrix));
        vec2 curbUv=(sidewalk.xy+1.6*faceOut.xz-streetBounds.xy)*streetBounds.zw;
        float reflected=texture2D(streetEnergy,curbUv).r;
        float heightFalloff=1.-smoothstep(1.6,10.5,sidewalk.z);
        outgoingLight+=diffuseColor.rgb*vec3(.88,.375,.11)*reflected*reflected*
          heightFalloff*(1.-max(0.,faceOut.y));
        #include <opaque_fragment>`);
    };
  }
  function shopLights(T,ground,[west,north,east,south],lamp){
    const w=Math.min(2048,Math.ceil((east-west)*1.6));
    const h=Math.ceil((south-north)*w/(east-west));
    const cells=new Uint8Array(w*h*2),sx=w/(east-west),sz=h/(south-north);
    const spill=new T.DataTexture(cells,w,h,T.RGFormat);
    spill.generateMipmaps=true;spill.minFilter=T.LinearMipmapLinearFilter;
    spill.magFilter=T.LinearFilter;spill.needsUpdate=true;
    const m=ground.material;
    // Expose the map to the normal material disposal path.
    m.emissiveMap=spill;
    m.customProgramCacheKey=()=> 'bar-harbor-pavement';
    m.onBeforeCompile=shader=>{
      shader.uniforms.harborFrame={value:new T.Vector4(west+1391.34,south+7408.06,east-west,north-south)};
      shader.fragmentShader='uniform vec4 harborFrame;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`
        vec2 street=texture2D(emissiveMap,vEmissiveMapUv).rg;
        float pane=street.r;
        float curb=3.-9.*street.g;
        // The raised hotel road tapers into this sheet. Continue the
        // actual 9 m carriageway beneath both ends rather than ending
        // the street with a circular cap against a square sidewalk.
        vec2 offset=harborFrame.xy+vEmissiveMapUv*harborFrame.zw;
        vec2 avenue=mat2(.9659,.2589,-.2589,.9659)*offset+vec2(0.,16.5);
        float tie=smoothstep(-30.,-23.,avenue.x)*(1.-smoothstep(41.,47.,avenue.x));
        float across=abs(avenue.y);
        float throat=across-4.5;
        float joinRoad=tie*(1.-smoothstep(2.45,3.2,throat));
        // Keep the cross street open at the east junction.
        curb=mix(curb,min(throat,curb),joinRoad);
        float edge=max(.10,.52*fwidth(curb));
        float walk=smoothstep(-edge,edge,curb);
        float lip=1.-smoothstep(.05,.18+edge,abs(curb));
        float grit=dot(diffuseColor.rgb,vec3(.28,.63,.09));
        vec3 paving=mix(vec3(.073,.071,.074),vec3(.265,.235,.197),walk)+lip*.14;
        float drain=1.-smoothstep(.025,.32+edge,abs(curb+.20));
        float contact=1.-smoothstep(.12,.87+edge,abs(curb+.31));
        paving*=1.-.38*drain-.22*contact;
        float wheelPath=abs(abs(across-2.25)-.82);
        paving*=1.-.24*joinRoad*(1.-smoothstep(.04,.37+edge,wheelPath));
        float spanPx=max(.012,.5*fwidth(avenue.x));
        float joint=abs(mod(avenue.x+1.,2.)-1.);
        float cut=1.-smoothstep(.018-spanPx,.018+spanPx,joint);
        paving*=1.-.63*walk*cut*joinRoad*(1.-smoothstep(.09,.38,spanPx));
        float stripe=1.-smoothstep(.07-edge,.07+edge,abs(avenue.y-.02));
        float segment=1.-smoothstep(.93-spanPx,.93+spanPx,abs(mod(avenue.x+2.075,6.)-3.));
        float ends=smoothstep(22.,26.,abs(avenue.x-9.));
        paving=mix(paving,vec3(.58,.38,.17),stripe*segment*ends*joinRoad*(1.-smoothstep(.15,.35,edge)));
        float strength=(1.-smoothstep(1.75,2.78,curb))*(1.-smoothstep(100.,235.,vViewPosition.z));
        diffuseColor.rgb=mix(diffuseColor.rgb,paving*(.83+clamp(grit,.0,.35)),strength);
        vec3 stone=clamp(diffuseColor.rgb,vec3(.025),vec3(.45));
        totalEmissiveRadiance+=vec3(.83,.385,.116)*pane*pane*(.21+2.25*stone);
        totalEmissiveRadiance+=strength*paving*vec3(.028,.034,.061);
        // Carry light from the two outer hotel lanterns past the grade
        // change onto the neighbourhood mesh.
        vec2 delta=avenue-(avenue.x<9.?vec2(-16.,-5.):vec2(32.,5.05));
        float d2=14.44+dot(delta,delta);
        float flux=max(0.,1.-d2/324.);
        float pool=flux*flux*(.14+3.268*inversesqrt(d2))/(3.5+d2);
        totalEmissiveRadiance+=strength*stone*vec3(1.,.485,.155)*40.*pool;
      `);
    };
    // Centre lines traced on the district orthophoto. The widths, sidewalk
    // finish and alternating lantern locations are reconstructions. Leave
    // the hotel's own approach and its five fixtures to the hotel model.
    const routes=[
      [4.6,[-1510,-7385],[-1427,-7413],[-1416.9,-7418.3]],
      [4.6,[-1357,-7434.4],[-1310,-7453],[-1278,-7462]],
      [4.1,[-1287,-7513],[-1278,-7462],[-1267,-7410],[-1259,-7371],[-1245,-7304],[-1237,-7260]],
      [3.4,[-1295,-7407],[-1267,-7410],[-1221,-7419]],
      [3.2,[-1324,-7352],[-1259,-7371]],
      [2.3,[-1370,-7301],[-1325,-7311],[-1245,-7304]],
      [2.1,[-1438,-7439],[-1427,-7413],[-1410,-7352],[-1396,-7304]],
      [1.9,[-1357,-7434.4],[-1350,-7407],[-1340,-7395],[-1336,-7372]]
    ];
    const locations=[];
    for(const [width,...points] of routes){
      let next=10,side=1;
      for(let k=1;k<points.length;k++){
        const [a,b]=points[k-1],[c,d]=points[k],L=Math.hypot(c-a,d-b),dx=(c-a)/L,dz=(d-b)/L;
        const pad=width+3;
        const x1=Math.min(w-1,(Math.max(a,c)+pad-west)*sx),z1=Math.min(h-1,(south-Math.min(b,d)+pad)*sz);
        for(let j=Math.max(0,Math.floor((south-Math.max(b,d)-pad)*sz));j<=z1;j++){
          for(let i=Math.max(0,Math.floor((Math.min(a,c)-pad-west)*sx));i<=x1;i++){
            const x=west+(i+.5)/sx,z=south-(j+.5)/sz;
            const u=Math.max(0,Math.min(L,(x-a)*dx+(z-b)*dz));
            const rim=Math.hypot(x-a-u*dx,z-b-u*dz)-width;
            if(rim>=3||footprint('acadia',x,z))continue;
            const index=2*(j*w+i)+1;
            cells[index]=Math.max(cells[index],Math.round(255*(3-rim)/9));
          }
        }
        for(;next<L;next+=width>3?20:25,side=-side){
          const x=a+dx*next-dz*side*(width+.74),z=b+dz*next+dx*side*(width+.74);
          locations.push([x,z]);
        }
        next-=L;
      }
    }
    const placed=[];
    for(const [x,z] of locations){
      const u=(x-west)*sx-.5,v=(south-z)*sz-.5;
      // Suppress posts in crossings, within porch setbacks and beside a
      // fixture already placed from the other leg of a junction.
      if(cells[2*(Math.round(v)*w+Math.round(u))+1]>87||placed.some(p=>Math.hypot(x-p[0],z-p[1])<12))continue;
      if([0,-1.6,1.6].some(a=>[0,-1.6,1.6].some(b=>footprint('acadia',x+a,z+b))))continue;
      placed.push([x,z]);lamp(x,z);
      for(let j=Math.ceil(v-15*sz);j<=v+15*sz;j++)for(let i=Math.ceil(u-15*sx);i<=u+15*sx;i++){
        const r2=((i-u)/sx)**2+((j-v)/sz)**2;
        if(r2>=225)continue;
        const index=2*(j*w+i),pool=(1-r2/225)**2/(1+r2/35);
        cells[index]=Math.min(255,Math.hypot(cells[index],257*Math.sqrt(pool)));
      }
    }
    return ([cx,,cz],nx,nz,half,shop)=>{
      const reach=shop?13:8,rx=reach*sx,rz=reach*sz;
      const u=(cx-west)*sx-.5,v=(south-cz)*sz-.5;
      const endX=Math.min(w-1,u+rx),endZ=Math.min(h-1,v+rz);
      for(let j=Math.max(0,Math.ceil(v-rz));j<=endZ;j++){
        for(let i=Math.max(0,Math.ceil(u-rx));i<=endX;i++){
          const x=(i-u)/sx,z=(v-j)/sz,depth=x*nx+z*nz;
          if(depth<0||depth>=reach)continue;
          const lateral=Math.abs(x*nz-z*nx),side=half+.28*depth;
          if(lateral>side*1.8)continue;
          const jamb=1-T.MathUtils.smoothstep(lateral,side*.6,side*1.8);
          const beam=(.19+.81*T.MathUtils.smoothstep(depth,.22,.97))*(1-depth/reach)**2;
          const index=2*(j*w+i);
          cells[index]=Math.min(255,Math.hypot(cells[index],(shop?280:191)*Math.sqrt(beam*jamb)));
        }
      }
    };
  }
  window.installParkSettlements=async function(T,scene,world){
    const reg=world.region,{sites,profiles}=surveys.get(reg),report=[],stats={measuredRoofs:0,measuredRoofTriangles:0,buildings:0,windows:0,dormers:0,stacks:0,entryRoofs:0,canvasCabins:0,localities:report};
    const root=new T.Group();root.name='Mapped park settlements';scene.add(root);
    // Entrance covers extend past the surveyed wall ring. Index the two axes
    // and heights of each rendered rectangular roof plane in this scene only.
    const porchCells=new Map(), roofProfiles=new WeakMap();
    function indexCover(points){
      const a=points[0],b=points[1],d=points[points.length-1];
      const ux=b[0]-a[0],uz=b[2]-a[2],vx=d[0]-a[0],vz=d[2]-a[2];
      const det=ux*vz-uz*vx;
      if(Math.abs(det)<1e-8)return;
      const plane={a,triangle:points.length===3,sx:vz/det,sz:-vx/det,tx:-uz/det,tz:ux/det,dyU:b[1]-a[1],dyV:d[1]-a[1]};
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
    let churchRoof=null;
    if(reg==='acadia'){
        const img=await new T.TextureLoader().loadAsync(window.aerieAssetURL?.('building-shingles.webp')||'building-shingles.webp');
        img.wrapS=img.wrapT=T.RepeatWrapping;img.colorSpace=T.SRGBColorSpace;img.anisotropy=4;
        solid.siteShakes=new T.MeshStandardMaterial({map:img,vertexColors:true,side:T.DoubleSide,roughness:.93});
        solid.siteShakes.emissiveMap=img;solid.siteShakes.emissive.setHex(0x444851);solid.siteShakes.emissiveIntensity=.62;
        solid.siteStone=new T.MeshStandardMaterial({map:maps.stone,emissiveMap:maps.stone,emissive:0x423e39,emissiveIntensity:.42,vertexColors:true,side:T.DoubleSide,roughness:.94});
        solid.siteGlass=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
        const response=await fetch(resolve('st-saviours-roof.json'));
        if(!response.ok)throw Error('Missing registered St. Saviour roof');churchRoof=await response.json();
    }else if(reg==='swiss'){
        const pic=await new T.TextureLoader().loadAsync(resolve('underbargli-ground.webp'));
        pic.colorSpace=T.SRGBColorSpace;pic.anisotropy=8;
        const shakes=await new T.TextureLoader().loadAsync(window.aerieAssetURL?.('building-shingles.webp')||'building-shingles.webp');
        shakes.wrapS=shakes.wrapT=T.RepeatWrapping;shakes.colorSpace=T.SRGBColorSpace;shakes.anisotropy=4;
        // Two actual textures share one sampler transform per source. The
        // surveyed aerial pattern supplies the sheet color and the smaller
        // repeat gives the roof its scale at close flight distances.
        solid.hutRoof=new T.MeshStandardMaterial({map:pic,roughness:.93,side:T.DoubleSide,roughnessMap:shakes});
        solid.hutRoof.onBeforeCompile=shader=>{
          shader.uniforms.hutShake={value:shakes};
          shader.vertexShader='varying vec3 hutPlane;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nhutPlane=position;');
          shader.fragmentShader='varying vec3 hutPlane;uniform sampler2D hutShake;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
            vec3 n=normalize(cross(dFdx(hutPlane),dFdy(hutPlane)));
            vec2 slope=length(n.xz)>.04?normalize(n.xz):vec2(0.,1.);
            vec2 along=vec2(-slope.y,slope.x);
            vec2 grain=vec2(dot(hutPlane.xz,along),dot(hutPlane.xz,slope)/max(.5,abs(n.y)))*.32;
            float textureShade=dot(texture2D(hutShake,grain).rgb,vec3(.24,.62,.14));
            float aerial=dot(diffuseColor.rgb,vec3(.24,.62,.14));
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.27,.25,.23),.44)*(.68+.54*textureShade+.21*aerial);`);
        };
        solid.hutGround=new T.MeshLambertMaterial({map:pic,vertexColors:true,side:T.DoubleSide,transparent:true,depthWrite:true,alphaTest:.015,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3});
        const gravel=await new T.TextureLoader().loadAsync(resolve('underbargli-gravel.webp'));
        gravel.wrapS=gravel.wrapT=T.RepeatWrapping;gravel.colorSpace=T.SRGBColorSpace;
        solid.hutGravel=new T.MeshStandardMaterial({map:gravel,vertexColors:true,side:T.DoubleSide,roughness:.96});
    }
    const paneMap=await new T.TextureLoader().loadAsync(window.aerieAssetURL?.('world-buildings/eastern/assets/eastern-window-lights.webp')||'world-buildings/eastern/assets/eastern-window-lights.webp');
    paneMap.colorSpace=T.SRGBColorSpace;paneMap.anisotropy=4;
    solid.window=new T.MeshStandardMaterial({map:paneMap,vertexColors:true,roughness:.45,side:T.DoubleSide});
    solid.contact=new T.MeshBasicMaterial({color:0x382f25,transparent:true,opacity:.25,side:T.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-2});
    if(reg==='crater'){
      for(const [kind,roughness,metalness] of [['autoGlass',.19,.14],['carPaint',.52,.16],['smooth',.78,.04],['asphalt',.91,0]]){
        solid[kind]=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness,metalness});
        solid[kind].userData.plainFinish=true;
      }
      const surface=await new T.TextureLoader().loadAsync(window.aerieAssetURL?.('keene-asphalt.webp')||'keene-asphalt.webp');
      surface.colorSpace=T.SRGBColorSpace;surface.wrapS=surface.wrapT=T.RepeatWrapping;
      surface.anisotropy=4;solid.asphalt.map=surface;
      solid.warm=solid.window.clone();
      solid.warm.emissiveMap=paneMap;
      solid.warm.emissive.setHex(0xffad54);
      solid.warm.emissiveIntensity=1.23;
    }
    if(reg==='acadia'){
      // The emission atlas shares the daylight atlas’s sash and mullion outlines.
      // Only glass transmits light. Wood trim continues to receive the night lighting.
      const emission=await new T.TextureLoader().loadAsync(resolve('acadia-lit-panes.webp'));
      solid.lantern=new T.MeshBasicMaterial({color:0xffdfaa,side:T.DoubleSide});
      emission.colorSpace=T.SRGBColorSpace;emission.anisotropy=4;
      solid.warm=new T.MeshStandardMaterial({map:paneMap,emissive:0xffffff,emissiveMap:emission,
        emissiveIntensity:.94,roughness:.40,side:T.DoubleSide});
    }
    solid.window.userData.aerieOpening='mapped';
    if(solid.warm)solid.warm.userData.aerieOpening='mapped';
    for(const site of sites){
      const ortho=await new T.TextureLoader().loadAsync(resolve(site.photo));ortho.colorSpace=T.SRGBColorSpace;ortho.anisotropy=8;
      const [l,t,r,b]=site.bounds,uv=(x,z)=>[(x-l)/(r-l),1-(z-t)/(b-t)],roofMat=new T.MeshStandardMaterial({map:ortho,vertexColors:true,side:T.DoubleSide,roughness:.84});
      // At about a metre a texel the photograph smears shadows and sky glare
      // over a roof. Keep its colour, muted as weathered roofing is.
      roofMat.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
          #ifdef USE_MAP
            vec3 roofScan=mix(texture2D(map,vMapUv,3.).rgb,texture2D(map,vMapUv).rgb,.3);
            float roofTone=max(.001,dot(roofScan,vec3(.21,.72,.07)));
            roofScan=mix(vec3(roofTone),roofScan,.55)*(clamp(roofTone,.045,.23)/roofTone);
            roofScan.b=min(roofScan.b,roofScan.r*1.07+.004);
            diffuseColor.rgb*=roofScan;
          #endif`);
      };
      roofMat.customProgramCacheKey=()=>'district-weathered-roof';
      // The terrain photograph carries streets, building aprons, paths and local
      // vegetation. Feather its edge into the existing world terrain.
      const groundPositions=[],groundUv=[],groundColors=[],groundIndex=[];
      const step=site.name==='Rim Village'?2:reg==='swiss'?10:8,cols=Math.ceil((r-l)/step)+1,rows=Math.ceil((b-t)/step)+1;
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
      ground.name=site.name+' · mapped streets and building grounds';// The near-ground grass layer draws at order 1. Keep the recorded
      // streets above it, while retaining the survey depth test.
      ground.renderOrder=reg==='acadia'?2:-1;
      if(site.name==='Rim Village')rimApproach(T,ground,world,site.bounds,solid.asphalt.map);
      root.add(ground);
      const cells=new Map();
      function bucket(cx,cz,mat){const k=Math.floor(cx/130)+','+Math.floor(cz/130)+','+mat;if(!cells.has(k))cells.set(k,{mat,p:[],c:[],u:[]});return cells.get(k);}
      // Interpolate on the same diagonal as the photographed ground above.
      const mappedGround=(x,z)=>{
        const u=(x-l)*(cols-1)/(r-l),v=(z-t)*(rows-1)/(b-t),i=Math.max(0,Math.min(cols-2,Math.floor(u))),j=Math.max(0,Math.min(rows-2,Math.floor(v))),s=u-i,h=v-j;
        const Y=(ii,jj)=>groundPositions[3*(jj*cols+ii)+1];
        return s+h<=1?Y(i,j)*(1-s-h)+Y(i+1,j)*s+Y(i,j+1)*h:Y(i+1,j+1)*(s+h-1)+Y(i,j+1)*(1-s)+Y(i+1,j)*(1-h);
      };
      function lantern(x,z){
        const base=mappedGround(x,z),ring=(h,r)=>[[-r,-r],[-r,r],[r,r],[r,-r]].map(([a,b])=>[x+a,base+h,z+b]);
        const post=bucket(x,z,'paint'),bulb=bucket(x,z,'lantern');
        function quad(target,p){
          for(const k of [0,1,2,0,2,3]){
            target.p.push(...p[k]);target.c.push(.041,.037,.032);target.u.push(0,0);
          }
        }
        // Low cast-iron base, shaft, tapered glass, cap and finial.
        let bottom=ring(-.26,.20);
        for(const [y,r] of [[.38,.20],[.62,.081],[3.32,.061],[3.43,.23],[3.96,.285],[4.02,.36],[4.23,.069]]){
          const top=ring(y,r);
          for(let i=0;i<4;i++){
            const j=(i+1)%4;
            quad(y===3.96?bulb:post,[bottom[i],bottom[j],top[j],top[i]]);
          }
          bottom=top;
        }
        quad(post,bottom);
        indexCover(ring(4.23,.36));stats.curbLamps=(stats.curbLamps||0)+1;
      }
      const spill=reg==='acadia'?shopLights(T,ground,site.bounds,lantern):null;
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
        // Metres per texture tile and seam phase, so lap boards show 185 mm
        // and brick courses 98 mm, in step with the drawn joints.
        const course={clapboard:[1.85,.0676],brick:[2.35,.0215]};
        function face(m,arr,c=0xffffff,custom){
          const [tile,phase]=course[m]||[3.3,0],each=Array.isArray(c);
          const dest=bucket(cx,cz,m);if(!each)color.setHex(c);const order=arr.length===3?[0,1,2]:[0,1,2,0,2,3];
          const ab=arr[1].map((v,i)=>v-arr[0][i]),len=Math.max(.001,Math.hypot(ab[0],ab[2]));
          for(const i of order){const [x,y,z]=arr[i];if(each)color.setHex(c[i]);dest.p.push(x,y,z);dest.c.push(color.r,color.g,color.b);dest.u.push(...(custom?custom(x,z,y,i):[(x*ab[0]+z*ab[2])/(len*tile),y/tile+phase]));}
        }
        if(isLodge&&site.name==='Rim Village'){
          // Trace the two visible rows on the existing aerial photograph.
          // Vehicle dimensions, paint and occupancy are illustrative.
          // Both asphalt and wheel contact follow the two triangles of
          // each graded parking bay. Keep empty spaces and the centre aisle.
          const lot=(a,b,h=0)=>{
            const x=-1461+.793*a-.609*b,z=3980+.609*a+.793*b;
            return [x,world.elevation(x,z)+.55+h,z];
          };
          const vehicleFace=(kind,tint,points)=>{
            const dest=bucket(cx,cz,kind);
            for(let i=1;i+1<points.length;i++){
              for(const j of [0,i,i+1]){
                const c=Array.isArray(tint)?tint[j]:tint;
                dest.p.push(...points[j]);dest.c.push(c.r,c.g,c.b);dest.u.push(0,0);
              }
              // Use the projected triangles of the actual body, including
              // the sloped windscreens. Vertical faces have no projected area.
              indexCover([points[0],points[i],points[i+1]]);
            }
          };
          const emit=window.makeSurveyCarEmitter(T,vehicleFace,{instanced:true});
          for(let i=-4;i<20;i++){
            const a=i*3;
            for(const [l,r] of [[-3,2],[2,7],[7,12]]){
              const aisle=l===2,occupied=!aisle&&i>=0&&i<(l<0?19:15)&&(i+(l<0?0:3))%7!==0;
              const mid=(l+r)*.5,side=l<0?-1:1;
              const slab=[lot(a,l),lot(a+3,l),lot(a+3,r),lot(a,r)];
              const [A,B,C,D]=slab.map(p=>p[1]);
              const pt=(u,v,h=0)=>{
                const s=u/3,t=(v-l)/(r-l);
                const y=s>=t?A+(B-A)*s+(C-B)*t:A+(C-D)*s+(D-A)*t;
                return [-1461+.793*(a+u)-.609*v,y+h,3980+.609*(a+u)+.793*v];
              };
              // Four interpolated contact bands shade the asphalt around
              // each parked vehicle without a coplanar overlay.
              // The cars carry their own contact shade.
              const shade=aisle?0xc1c0bb:0xd0cdc4;
              const band=(u,v)=>[pt(1.5-u,mid-v),pt(1.5+u,mid-v),pt(1.5+u,mid+v),pt(1.5-u,mid+v)];
              const inner=band(.83,1.93);
              face('asphalt',inner,shade,(x,z)=>[x/5.7,z/5.7]);
              for(let k=0;k<4;k++){
                const next=(k+1)%4;
                const dest=bucket(cx,cz,'asphalt');
                const points=[inner[k],slab[k],slab[next],inner[next]];
                for(const j of [0,1,2,0,2,3]){
                  color.setHex(j===0||j===3?shade:0xdcd8d1);
                  dest.p.push(...points[j]);dest.c.push(color.r,color.g,color.b);dest.u.push(points[j][0]/5.7,points[j][2]/5.7);
                }
              }
              indexCover([slab[0],slab[1],slab[2]]);
              indexCover([slab[0],slab[2],slab[3]]);
              if(aisle)continue;
              // Each outer lip includes a vertical edge down to the terrain.
              const rim=side<0?l:r;
              const edge=[pt(0,rim,-.84),pt(3,rim,-.84),pt(3,rim,.05),pt(0,rim,.05)];
              face('smooth',edge,0x626263);
              const curb=[pt(0,rim,.05),pt(3,rim,.05),pt(3,rim-side*.23,.05),pt(0,rim-side*.23,.05)];
              face('smooth',curb,i%4?0xa8a394:0xa09a90);
              indexCover([curb[0],curb[1],curb[2]]);
              indexCover([curb[0],curb[2],curb[3]]);
              face('paint',[pt(0,l,.024),pt(.11,l,.024),pt(.11,r,.024),pt(0,r,.024)],0xdfd9be);
              if(!occupied)continue;
              const id=i*5+(l<0?4:10),direction=id%4?side:-side;
              const model=['suv','sedan','pickup','sedan','suv','van','suv'][id%7];
              const offset=1.5+.105*Math.sin(37*id);
              emit((u,v,h)=>pt(offset-direction*v,mid+direction*u,h),model,id,.963+.034*Math.cos(id)).cover.forEach(indexCover);
              stats.parkedCars=(stats.parkedCars||0)+1;
            }
          }
          emit.finish?.(root,'Rim Village parked cars');
        }
        // Map horizontal landings and pitched porch panels across both
        // physical edges. A wall's height coordinate collapses these to a line.
        function slab(m,points,tint){
          const edge=i=>Math.hypot(...points[i].map((v,j)=>v-points[0][j]))/3.3;
          const u=edge(1),v=edge(3),coords=[[0,0],[u,0],[u,v],[0,v]];
          face(m,points,tint,(_x,_z,_y,i)=>coords[i]);
        }
        if(reg==='crater'&&rec.i==='146403389'&&ring.length===17){
          // The two projecting wings put the bounding-box centre out in
          // the courtyard. Join their ridges to the axis of the guest rooms
          // instead. The surveyed perimeter is unchanged. The ridge heights,
          // window bays and roof furniture are architectural interpretations.
          const eave=floor+9.85,peak=eave+6.12;
          const half=(i,j)=>[(ring[i][0]+ring[j][0])/2,peak,(ring[i][1]+ring[j][1])/2];
          const W=half(4,5),E=half(13,14),S=half(16,0);
          const A=[-1357.48,peak,4011.16],B=[-1318.61,peak,4046.85];
          const along=t=>[A[0]+(B[0]-A[0])*t,peak,A[2]+(B[2]-A[2])*t];
          const H=along(-.133);
          const ridge=[S,B,along(.47),A,W,W,A,H,H,H,along(.68),along(.82),B,E,E,B,S];
          const cap=(kind,points,tint)=>{
            slab(kind,points,tint);
            indexCover(points);
          };
          const bottom=Math.min(floor-.6,grade[0]-.55);
          for(let i=0;i<ring.length;i++){
            const j=(i+1)%ring.length,a=ring[i],b=ring[j],L=length(a,b);
            const x=(b[0]-a[0])/L,z=(b[1]-a[1])/L;
            const P=(s,h,d=0)=>[a[0]+s*x+d*z,h,a[1]+s*z-d*x];
            const pane=(kind,c,u,v,y,h,d)=>face(kind,[P(u,y,d),P(v,y,d),P(v,h,d),P(u,h,d)],c);
            const bay=(s,y,w,h,warm,k,d=0)=>{
              const l=s-w,r=s+w,head=y+h;
              pane('paint',0x362820,l-.17,r+.17,y-.15,head+.17,d+.035);
              pane('paint',0xd2b98c,l-.087,r+.087,y-.085,head+.08,d+.072);
              const pts=[P(l,y,d+.11),P(r,y,d+.11),P(r,head,d+.11),P(l,head,d+.11)];
              face(warm?'warm':'window',pts,0xfff1db,(_x,_z,_y,n)=>
                [(k%4+((n===1||n===2)?.96:.04))*.25,((k>>2)%4+(n>=2?.96:.04))*.25]);
              pane('paint',0x947960,s-.04,s+.04,y,head,d+.14);
              pane('paint',0xc0a477,l,r,y+.61*h,y+.61*h+.074,d+.15);
              pane('paint',0xb39367,l-.18,r+.18,y-.16,y-.04,d+.21);
              stats.windows++;
            };
            pane('stone',0xccbaa7,0,L,bottom,floor+3.59,0);
            pane('shake',0xa07c5c,0,L,floor+3.59,eave,0);
            pane('paint',0x5e4535,0,L,floor+3.46,floor+3.69,.11);
            pane('paint',0xa98c6d,0,L,floor+3.68,floor+3.78,.14);
            pane('paint',0x4f3b2f,0,L,floor+6.67,floor+6.82,.065);
            const count=Math.floor(L/3.22);
            for(let k=0;k<count;k++){
              const s=L*(k+.5)/count;
              for(let row=0;row<3;row++){
                const y=floor+[.71,4.27,7.38][row];
                bay(s,y,row===0?1.04:.78,row===0?2.04:1.78,(i*11+k*7+row*3)%13<5,i+k+5*row);
              }
            }
            if(i===4||i===13||i===16){
              face('shake',[P(0,eave),P(L,eave),P(L/2,peak)],0xab835f);
              for(const sign of [-1,1]){
                bay(L/2+sign*1.16,eave+.55,.79,1.65,sign===1,i+(sign+1));
                const end=L/2+sign*(L/2+.45),y=eave-.45*12.24/L;
                cap('shake',[P(end,y,-.03),P(L/2,peak,-.03),P(L/2,peak,.58),P(end,y,.58)],0x8c8273);
                face('paint',[P(end,y,.58),P(L/2,peak,.58),P(L/2,peak-.24,.58),P(end,y-.24,.58)],0xa48560);
              }
              pane('paint',0x3b2f25,L*.5-.48,L*.5+.48,eave+3.15,eave+4.23,.06);
              for(let k=0;k<5;k++)pane('paint',0x977a55,L*.5-.52,L*.5+.52,eave+3.15+k*.21,eave+3.23+k*.21,.11);
              continue;
            }
            const tile=tri=>{
              face('shake',tri,0x968b7d,(u,v)=>[(u*x+v*z)/3.1,(u*z-v*x)/2.25]);
              indexCover(tri);
            };
            const l=P(0,eave),r=P(L,eave);
            // The short return at the east wing is concave at its far
            // corner. Use the interior diagonal through that corner.
            if(i===11){
              tile([l,r,ridge[i]]);
              tile([r,ridge[j],ridge[i]]);
            }else{
              tile([l,r,ridge[j]]);
              if(ridge[i]!==ridge[j])tile([l,ridge[j],ridge[i]]);
            }
            cap('shake',[l,r,P(L,eave-.43,.48),P(0,eave-.43,.48)],0x847868);
            pane('paint',0x795d46,0,L,eave-.67,eave-.43,.48);
            // Set each dormer into the pitch. A shallow roof reaches back
            // into the main slope, with its actual cap used for clearance.
            if(![1,2,3,5,9,10,12].includes(i))continue;
            const n=Math.floor(L/5.2);
            for(let k=0;k<n;k++){
              const s=L*(k+.5)/n;
              if(i===9&&s<6||i===3&&s<5||i===5&&s>L-4)continue;
              const base=eave+.69,top=base+2.10;
              pane('board',0x947358,s-1.26,s+1.26,eave+.29,top,-.64);
              bay(s,base,1.01,1.44,(i+k)%3!==0,i+k,-.64);
              for(const sign of [-1,1]){
                const u=s+sign*1.26;
                face('board',[P(u,eave+.29,-.64),P(u,top,-.64),P(u,top+.55,-4.08),P(u,eave+.29,-4.08)],0x795740);
              }
              cap('shake',[P(s-1.48,top,-.31),P(s+1.48,top,-.31),P(s+1.48,top+.59,-4.08),P(s-1.48,top+.59,-4.08)],0x847971);
              pane('paint',0xb69874,s-1.48,s+1.48,top-.15,top,-.31);
              stats.dormers++;
            }
          }
          // Masonry stacks straddle the central ridge.
          for(const t of [.26,.72]){
            const [x,,z]=along(t);
            const course=(r,y)=>[[-r,-r],[r,-r],[r,r],[-r,r]].map(([u,v])=>[x+dx*u-dz*v,y,z+dz*u+dx*v]);
            for(const [r,y,h,c] of [[.94,peak-2,peak+1.67,0xab9d86],[1.06,peak+1.67,peak+1.96,0xc2b09e]]){
              const low=course(r,y),high=course(r,h);
              for(let k=0;k<4;k++)face('stone',[low[k],low[(k+1)%4],high[(k+1)%4],high[k]],c);
              cap('stone',high,c);
            }
            stats.stacks++;
          }
          // Every roof triangle, eave and cover is in the local height index.
          roofProfiles.set(rec,()=>-Infinity);
          stats.buildings++;
          continue;
        }
        if(reg==='acadia'&&rec.i==='483506398'){
          const parishSurvey=surveyedRoof(churchRoof,floor);
          roofProfiles.set(rec,localChurchFacade(floor,face,parishSurvey,indexCover));
          stats.parishChurches=1;stats.buildings++;continue;
        }
        if(reg==='swiss'&&survey&&(rec.i==='228155958'||rec.i==='228155965')){
          underbargli(floor,rec,survey,world,face,indexCover,mappedGround);roofProfiles.set(rec,survey.height);
          stats.underbargli=(stats.underbargli||0)+1;stats.buildings++;continue;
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
          // Walls see less sky under an eave and less light at the ground.
          {const dim=k=>color.setHex(bodyTint).multiplyScalar(k).getHex(),foot=Math.min(grade[0]-.52,floor-.6);
          const rows=[[foot,.66],[floor,.66],[floor+.55,1],[eave-.55,1],[eave,.55]];
          if(eave-floor>1.4)for(let k=1;k<rows.length;k++){
            const [y0,f0]=rows[k-1],[y1,f1]=rows[k],a=dim(f0),b=dim(f1);
            panel(wallMaterial,[a,a,b,b],0,y0,span,y1,0);
          }else panel(wallMaterial,bodyTint,0,foot,span,eave,0);}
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
          if(isLodge&&reg==='crater'&&!edge&&span>8){
            // Fit attic sashes to the height at BOTH jambs on each
            // returning wing, including the short face above the drive.
            for(let j=1;j<=Math.floor(span/3.3);j++){
              const u=j*span/(1+Math.floor(span/3.3)),a=P(u-.78,0),b=P(u+.78,0);
              const clear=Math.min(profile(a[0],a[2]),profile(b[0],b[2]))-eave;
              if(clear<2.3)continue;
              panel('paint',0x503c2a,u-.74,eave+.32,u+.74,eave+2.02,.067);
              const x=(j+i)%4,y=(j+2*i)%4;
              const points=[P(u-.60,eave+.46,.091),P(u+.60,eave+.46,.091),P(u+.60,eave+1.88,.091),P(u-.60,eave+1.88,.091)];
              face(j%3?'window':'warm',points,0xf3e1ce,(_x,_z,_y,n)=>[(x+((n===1||n===2) ? .96 : .04))*.25,(y+(n>=2 ? .96 : .04))*.25]);
              panel('paint',0x473322,u-.042,eave+.40,u+.042,eave+1.94,.118);
              panel('paint',0xae8960,u-.80,eave+.28,u+.80,eave+.41,.14);
              stats.windows++;
            }
          }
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
                  slab('board',slope,0x685747);indexCover(slope);
                  panel('paint',trim,u+sign*(width-.22)-.085,floor,u+sign*(width-.22)+.085,rim,front-.18);
                  face('paint',[P(u+sign*(width-.22)+.08,floor,front-.18),P(u+sign*(width-.22)+.08,floor,front-.35),P(u+sign*(width-.22)+.08,rim,front-.35),P(u+sign*(width-.22)+.08,rim,front-.18)],0x8e8173);
                }
                face('board',[P(u-width,rim,front),P(u+width,rim,front),P(u,peak,front)],0xb29e80);
                slab('stone',[P(u-width,floor+.12,0),P(u+width,floor+.12,0),P(u+width,floor+.12,front+.32),P(u-width,floor+.12,front+.32)],0xb8ad96);
                stats.entryRoofs++;
              }
            }else{
              const warm=(reg==='acadia'&&(id+row*3+k*7+i)%11<(storefront?8:4))||
                      (isLodge&&reg==='crater'&&(id+row*3+k*7+i)%11<4);
              if(warm&&spill&&row===0)spill(P(u,bot,.11),ex,ez,half,storefront);
              const light=(id+k*3+row*5+i)%16,c=light%4,r=Math.floor(light/4);
              const pu=(u0,v0)=>[(c+.035+.93*u0)/4,1-(r+.035+.93*(1-v0))/4];
              const frame=[P(u-half,bot,.11),P(u+half,bot,.11),P(u+half,top,.11),P(u-half,top,.11)];
              const atlasUV=[pu(0,0),pu(1,0),pu(1,1),pu(0,1)];
              face(warm?'warm':'window',frame,0xf1efe5,(x,z,y,j)=>atlasUV[j]);
              face('paint',[P(u-half-.12,bot-.08,.07),P(u+half+.12,bot-.08,.07),P(u+half+.12,bot-.08,.17),P(u-half-.12,bot-.08,.17)],trim);
              panel('paint',trim,u-half-.12,bot-.16,u+half+.12,bot-.08,.17);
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
        // Only dress regular pitched footprints without a measured
        // roof. Use the same cap planes for rendering and bird clearance.
        const run=hi-lo,span=vs1-vs0;
        if(!flat&&!tent&&!shelter&&!hangar&&!isLodge&&ring.length===4&&rec.a>=65&&rec.a<=780&&
           rec.a>.93*run*span&&span>6.5&&run>9&&Number.isSafeInteger(id)){
          const cap=(points,tint)=>{slab('board',points,tint);indexCover(points);};
          const fits=points=>points.every(([x,,z])=>inside(ring,x,z));
          const slope=rise*2/span;
          const peak=generalEave+rise+.09;
          if(id%5<3&&rise>1.94){
            const count=run>15&&id%3!==1?2:1;
            const half=count===1?1.69:1.18;
            for(let k=1;k<=count;k++){
              const u=lo+run*k/(count+1),sign=id%2?1:-1;
              const P=(a,h,d)=>frame(u+a,h,mid+sign*(.41*span-d));
              const floor=peak-.82*rise,rim=floor+1.53,top=rim+.58*half;
              const end=Math.min(.41*span,(top-floor)/slope);
              if(!fits([-1,1].flatMap(j=>[-.2,end].map(d=>P(j*(half+.15),0,d)))))continue;
              const body=town?'clapboard':'board';
              face(body,[P(-half,floor-.05,0),P(half,floor-.05,0),P(half,rim,0),P(-half,rim,0)],wallColor);
              face(body,[P(-half,rim,0),P(half,rim,0),P(0,top,0)],wallColor);
              for(const j of [-1,1]){
                const a=j*half;
                face(body,[P(a,floor-.05,0),P(a,rim,0),P(a,rim,(rim-floor+.05)/slope)],wallColor);
                const side=j*(half+.15);
                cap([P(side,rim-.03,-.20),P(0,top+.06,-.20),P(0,top+.06,end),P(side,rim-.03,end)],0x554e48);
                face('paint',[P(side,rim-.03,-.2),P(0,top+.06,-.2),P(0,top-.09,-.2),P(side,rim-.18,-.2)],trim);
              }
              if(top>peak)face(body,[P(-half,rim,end),P(half,rim,end),P(0,top,end)],wallColor);
              const w=half*.64;
              const panel=(kind,x,X,y,Y,d,tint)=>face(kind,[P(x,floor+y,d),P(X,floor+y,d),P(X,floor+Y,d),P(x,floor+Y,d)],tint);
              panel('paint',-w-.11,w+.11,.18,1.43,-.035,trim);
              panel('glass',-w,w,.29,1.32,-.065,0x344751);
              panel('paint',-.043,.043,.26,1.36,-.09,trim);
              panel('paint',-w,w,.8,.88,-.09,trim);
              stats.dormers++;
            }
          }
          if(id%3===1){
            const u=lo+run*.21,v=mid+(id%2?-1:1)*.62;
            const square=(w,h)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>frame(u+w*a,h,v+w*b));
            const top=peak+1.08,lip=square(.49,top);
            if(fits(lip)){
              for(const [w,y,Y,m,tint] of [[.38,peak-slope*1.1,top-.21,'brick',0xb4846f],[.49,top-.21,top,'paint',0x85786a]]){
                const a=square(w,y),b=square(w,Y);
                for(let i=0;i<4;i++){const j=(i+1)%4;face(m,[a[i],a[j],b[j],b[i]],tint);}
              }
              cap(lip,0x494037);stats.stacks++;
            }
          }
        }
        if(isLodge){
          for(const vSide of [-1,1])for(let i=1;i<Math.min(10,Math.floor((hi-lo)/5));i++){
            const u=lo+(hi-lo)*i/Math.min(10,Math.floor((hi-lo)/5)),v=mid+vSide*(vs1-vs0)*.36,foot=frame(u,0,v);
            if(!inside(ring,foot[0],foot[2]))continue;
            const y=profile(foot[0],foot[2]),P=(uu,yy,vv)=>frame(u+uu,yy,v+vv*vSide);
            face('board',[P(-1,y-.33,.6),P(1,y-.33,.6),P(1,y+1.54,.6),P(-1,y+1.54,.6)],wallColor);
            const pane=(material,w,h,H,d,c,uv)=>face(material,[P(-w,y+h,d),P(w,y+h,d),P(w,y+H,d),P(-w,y+H,d)],c,uv);
            pane('paint',.78,.02,1.44,.63,0xc8b699);
            const cell=i+(vSide<0?3:0);
            pane(solid.warm&&i%3?'warm':'window',.675,.115,1.34,.655,0xf1ece1,(_x,_z,_y,j)=>
              [(cell%4+((j===1||j===2) ? .96 : .04))*.25,(Math.floor(cell/4)+(j>=2 ? .96 : .04))*.25]);
            pane('paint',.032,.11,1.34,.67,0x483931);
            pane('paint',.79,.005,.095,.75,0x604e41);
            for(const side of [-1,1]){
              const panel=[P(side*1.15,y+1.57,.85),P(0,y+2.38,.85),P(0,y+2.38,-2.2),P(side*1.15,y+1.57,-2.2)];
              slab('board',panel,0x685a4d);indexCover(panel);
            }
            stats.dormers++;
          }
        }
        stats.buildings++;
      }
      const walls=new Set(['paint','board','stone','brick','clapboard']);
      const streetMaterials=new Set();
      for(const batch of cells.values()){
        if(spill&&walls.has(batch.mat)&&!streetMaterials.has(batch.mat)){
          streetBounce(T,solid[batch.mat],ground.material.emissiveMap,site.bounds);
          streetMaterials.add(batch.mat);
        }
        const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(batch.p,3));geo.setAttribute('color',new T.Float32BufferAttribute(batch.c,3));geo.setAttribute('uv',new T.Float32BufferAttribute(batch.u,2));geo.computeVertexNormals();geo.computeBoundingSphere();
        if(spill&&walls.has(batch.mat)){
          const height=new Float32Array(batch.p.length/3);
          for(let i=0;i<height.length;i++)height[i]=batch.p[3*i+1]-mappedGround(batch.p[3*i],batch.p[3*i+2]);
          geo.setAttribute('curbHeight',new T.BufferAttribute(height,1));
        }
        const m=new T.Mesh(geo,batch.mat==='roof'?roofMat:solid[batch.mat]);m.name=site.name+' · '+batch.mat;if(batch.mat==='hutGround')m.renderOrder=1;m.receiveShadow=true;root.add(m);
      }
      report.push({name:site.name,count:site.records.length});
    }
    function clearance(x,z){
      if(!root.visible||!root.parent)return -Infinity;
      const record=footprint(reg,x,z);
      let height=record?roofProfiles.get(record)?.(x,z)??-Infinity:-Infinity;
      for(const p of porchCells.get(key(x,z))||[]){
        const dx=x-p.a[0],dz=z-p.a[2],s=dx*p.sx+dz*p.sz,t=dx*p.tx+dz*p.tz;
        if(s>=-1e-8&&s<=1+1e-8&&t>=-1e-8&&t<=1+1e-8&&(!p.triangle||s+t<=1+1e-8))height=Math.max(height,p.a[1]+s*p.dyU+t*p.dyV);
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
