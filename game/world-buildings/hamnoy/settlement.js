// Hamnøy roof surfaces and walls derived from mapped rings and Norway's 1 m
// surface and bare-ground models. Fixed meshes are batched by material.
window.makeHamnoyDistrict = function makeHamnoyDistrict(T, scene, ground, water) {
  const group=new T.Group();group.name='Hamnøy · measured waterfront and village';scene.add(group);
  const surfaces={};
  const hash=(a,b=0)=>{const x=Math.sin(a*78.233+b*33.41)*43758.5453;return x-Math.floor(x);};
  const color=new T.Color();
  const stats={buildings:0,measuredPlanes:0,measuredRoofMeshes:0,photoFronts:0,quayEdges:0,
    piersDuplicated:0,windows:0,litWindows:0,emptyFishDryingPlatforms:0,roofTriangles:0,ordinaryFootprintFallbacks:0};
  const ids=new Set(),lights=[],contactBins=new Map(),contacts=[];
  const bounds=[Infinity,Infinity,-Infinity,-Infinity];
  function batch(key){return surfaces[key]||(surfaces[key]={p:[],u:[],c:[],n:[]});}
  function polygon(key,pts,uv,tint,shades){
    const b=batch(key),n=pts.length===3?[0,1,2]:[0,1,2,0,2,3];
    color.setHex(tint);
    for(const k of n){
      b.p.push(...pts[k]);b.u.push(...(uv?.[k]||[0,0]));
      const a=shades?.[k]??1;b.c.push(color.r*a,color.g*a,color.b*a);
    }
  }
  function beam(a,b,w,d,shade){
    const vec=new T.Vector3(...b).sub(new T.Vector3(...a)).normalize(),tx=new T.Vector3().crossVectors(vec,
      Math.abs(vec.y)>.93?new T.Vector3(1,0,0):new T.Vector3(0,1,0)).normalize().multiplyScalar(w/2);
    const ty=new T.Vector3().crossVectors(tx,vec).normalize().multiplyScalar(d/2);
    const ring=o=>[[1,1],[-1,1],[-1,-1],[1,-1]].map(([u,v])=>[o[0]+tx.x*u+ty.x*v,o[1]+tx.y*u+ty.y*v,o[2]+tx.z*u+ty.z*v]);
    const low=ring(a),high=ring(b);
    for(let i=0;i<4;i++)polygon('details',[low[i],low[(i+1)%4],high[(i+1)%4],high[i]],null,shade,[.85,.85,1,1]);
  }
  const key=(x,z)=>Math.floor(x/10)*2048+Math.floor(z/10);
  function register(a,b,c){
    const tri=[a,b,c],x=tri.map(p=>p[0]),z=tri.map(p=>p[2]),index=contacts.push(tri)-1;
    for(let i=Math.floor(Math.min(...x)/10);i<=Math.floor(Math.max(...x)/10);i++)
      for(let j=Math.floor(Math.min(...z)/10);j<=Math.floor(Math.max(...z)/10);j++){
        const k=i*2048+j;let bin=contactBins.get(k);if(!bin)contactBins.set(k,bin=[]);bin.push(index);
      }
  }
  function ceiling(x,z){
    let h=-Infinity;for(const i of contactBins.get(key(x,z))||[]){
      const [a,b,c]=contacts[i],ux=b[0]-a[0],uz=b[2]-a[2],vx=c[0]-a[0],vz=c[2]-a[2];
      const det=ux*vz-uz*vx;if(Math.abs(det)<1e-7)continue;
      const dx=x-a[0],dz=z-a[2],s=(dx*vz-dz*vx)/det,t=(dz*ux-dx*uz)/det;
      if(s>=-.000001&&t>=-.000001&&s+t<=1.000001)h=Math.max(h,a[1]+s*(b[1]-a[1])+t*(c[1]-a[1]));
    }return h;
  }
  // Cross-sections traced in the two waterfront gables. Heights stay on
  // the Kartverket roof envelope; the projected 2022 elevation locates the
  // small lean-to, main eaves and ridge along each OSM waterfront wall.
  const quaySections={
    34:{edge:5,cut:[[0,2.05],[.315,3.72],[.325,5.72],[.668,10.85],[1,5.68]]},
    24:{edge:5,cut:[[0,3.43],[.306,5.12],[.321,6.38],[.768,10.75],[1,6.02]]}
  };
  function cutRoof(poly,value,at,positive){
    const out=[];let a=poly[poly.length-1],va=at(a)-value;
    for(const b of poly){
      const vb=at(b)-value;
      if((va>0)!==(vb>0)){
        const t=va/(va-vb);out.push(a.map((n,i)=>n+(b[i]-n)*t));
      }
      if(positive?vb>=0:vb<=0)out.push(b);
      a=b;va=vb;
    }
    return out;
  }
  const trim=0xe1ded0, quayStructures=new Set([3,6,9,16,24,31,34,40,49,50,51,55,71,72,76,83,102]);
  const photoDirection=[4070.47,2973.92];
  const photoWalls={'6/1':0,'6/3':1,'34/5':2,'16/3':3,'16/5':4,'24/5':5,'83/2':6,'3/1':7,'40/1':8};
  const photoBuildings=new Set([3,6,16,24,34,40,83]);
  const paintRed=[0x933d32,0xa54538,0x9c4233,0xaa4e40],paintWhite=[0xdbd7c9,0xe1dece,0xdcd9d0,0xc9c9c3];
  const smooth=(a,b,x)=>Math.min(1,Math.max(0,(x-a)/(b-a)));
  const lerp=(a,b,t)=>a+(b-a)*t;
  for(const rec of window.hamnoySurveyGeometry){
    stats.buildings++;ids.add(rec.i);
    if(rec.method==='plane')stats.measuredPlanes++;else if(rec.method==='survey-mesh')stats.measuredRoofMeshes++;else stats.ordinaryFootprintFallbacks++;
    const id=rec.i,axis=rec.axis,marine=quayStructures.has(id);
    const kind=rec.kind;
    const roofColor=(id===17?0xffffff:marine&&id!==9&&id!==31?[0x7b7c79,0x777773,0x92928b][id%3]:
                     [0x565b59,0x646761,0x696d69,0x898780,0x5e6263,0x8e8e87][id%6]);
    const baseTint=id===102?0x826f60:
      id===40?paintRed[id%4]:photoBuildings.has(id)?0xe2dfd5:
      id===17||id===9||id===31||kind==='cabin'?paintRed[id%4]:
      kind==='garage'||kind==='shed'?0x9d7962:kind==='house'?paintWhite[id%4]:hash(id,1)>.60?paintRed[id%4]:paintWhite[id%4];
    const ring=rec.r.map(([x,z])=>[rec.x+x*.05,rec.z+z*.05]);
    const terrain=ring.map(([x,z])=>ground(x,z)),sorted=[...terrain].sort((a,b)=>a-b);
    const native=sorted[Math.floor(sorted.length*.5)],survey=rec.y;
    const adjust=Math.sign(native-survey)*Math.max(0,Math.abs(native-survey)-.40);
    const originY=survey+adjust;
    const rv=rec.v.map(([x,y,z])=>[rec.x+x*.05,originY+y*.05,rec.z+z*.05]);
    const section=quaySections[id],elevated=section||id===6||id===16;
    const darkCabin=kind==='cabin'&&rec.x<3910&&rec.z>2690&&rec.z<2848;
    const roofMat=id===6?'quayRibs':section||id===16?'quayZinc':darkCabin?'cabinRoof':id===17?'slate':'metal';
    const finish=elevated||darkCabin?0xffffff:roofColor;
    if(elevated)stats.portRoofs=(stats.portRoofs||0)+1;
    if(section)stats.reconstructedGables=(stats.reconstructedGables||0)+1;
    if(darkCabin)stats.observedCabinRoofs=(stats.observedCabinRoofs||0)+1;
    let cutPosition,profileHeight;
    if(section){
      const start=ring[section.edge],end=ring[(section.edge+1)%ring.length];
      const dx=end[0]-start[0],dz=end[1]-start[1],lengthSq=dx*dx+dz*dz;
      cutPosition=p=>((p[0]-start[0])*dx+(p[2]-start[1])*dz)/lengthSq;
      profileHeight=p=>{
        const t=cutPosition(p),cuts=section.cut;
        let i=1;while(i<cuts.length-1&&t>cuts[i][0])i++;
        const [a,h]=cuts[i-1],[b,k]=cuts[i];
        return originY+h+(k-h)*Math.max(0,Math.min(1,(t-a)/(b-a)));
      };
      for(const p of rv)p[1]=profileHeight(p);
    }
    const roofUV=p=>[((p[0]-rec.x)*axis[0]+(p[2]-rec.z)*axis[1])/4.8,((p[2]-rec.z)*axis[0]-(p[0]-rec.x)*axis[1])/3.1];
    const west=rv.reduce((a,p)=>Math.min(a,p[0]),Infinity),east=rv.reduce((a,p)=>Math.max(a,p[0]),-Infinity),north=rv.reduce((a,p)=>Math.min(a,p[2]),Infinity),south=rv.reduce((a,p)=>Math.max(a,p[2]),-Infinity);
    bounds[0]=Math.min(bounds[0],west);bounds[1]=Math.min(bounds[1],north);bounds[2]=Math.max(bounds[2],east);bounds[3]=Math.max(bounds[3],south);
    const ribs=id===6?[]:null;
    const along=p=>(p[0]-rec.x)*axis[0]+(p[2]-rec.z)*axis[1];
    const emit=pts=>{
      // The signed warehouse joins an older weathered roof to a darker and
      // more uniform eastern sheet covering at the step in its mapped wall.
      const newer=id===6&&pts.reduce((s,p)=>s+along(p),0)/3>-.79;
      const mat=newer?'quayZinc':roofMat;
      if(ribs)ribs.push(pts);
      polygon(mat,pts,pts.map(roofUV),finish);register(...pts);stats.roofTriangles++;
    };
    for(let k=0;k<rec.t.length;k+=3){
      const pts=rec.t.slice(k,k+3).map(j=>rv[j]);
      if(!section){emit(pts);continue;}
      // Clip each original footprint triangle at the measured eaves and
      // ridge. Both the visible mesh and collision use these same vertices.
      const cuts=section.cut.slice(1,-1).map(q=>q[0]);
      let rest=pts;
      for(const cut of [...cuts,Infinity]){
        if(!rest.length)break;
        const poly=Number.isFinite(cut)?cutRoof(rest,cut,cutPosition,false):rest;
        for(const p of poly)p[1]=profileHeight(p);
        for(let j=1;j+1<poly.length;j++){
          const a=poly[0],b=poly[j],c=poly[j+1];
          if(Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]))>.0001)emit([a,b,c]);
        }
        if(Number.isFinite(cut))rest=cutRoof(rest,cut,cutPosition,true);
      }
    }
    if(ribs){
      // Each standing seam follows both surveyed roof planes. Compute the
      // exact intersection so it terminates at the footprint and ridge.
      for(const tri of ribs){
        const u=tri.map(along),spacing=.64;
        for(let k=Math.ceil(Math.min(...u)/spacing);k*spacing<Math.max(...u);k++){
          const cross=k*spacing,pts=[];
          for(let j=0;j<3;j++){
            const n=(j+1)%3;
            if((u[j]<=cross)===(u[n]<=cross))continue;
            const t=(cross-u[j])/(u[n]-u[j]);pts.push(tri[j].map((x,i)=>x+t*(tri[n][i]-x)));
          }
          if(pts.length!==2)continue;
          const rib=(p,off,h)=>[p[0]+axis[0]*off,p[1]+h,p[2]+axis[1]*off];
          const [a,b]=pts;
          for(const side of [-1,1])polygon('details',[rib(a,side*.055,.005),rib(b,side*.055,.005),rib(b,0,.074),rib(a,0,.074)],null,side<0?0x666b6b:0x898b82);
        }
      }
    }
    const edges=rec.edge.map(k=>rv[k]);const signed=ring.reduce((a,p,i)=>{const q=ring[(i+1)%ring.length];return a+p[0]*q[1]-q[0]*p[1];},0);
    // Group the subdivided edge heights back into the original straight OSM walls.
    let j=0;const walls=[];
    for(let ri=0;ri<ring.length;ri++){
      const p=ring[ri],q=ring[(ri+1)%ring.length],dx=q[0]-p[0],dz=q[1]-p[1],L=Math.hypot(dx,dz);
      if(L<.11)continue;
      const count=Math.max(1,Math.ceil((L-.055)/2.1));
      // Quantized geometry retains the exact index where each original corner was inserted.
      let js=j,span=0;
      do {j=(j+1)%edges.length;span++;} while(j!==0&&Math.hypot(edges[j][0]-q[0],edges[j][2]-q[1])>.09&&span<edges.length-1);
      const e=[];for(let n=0;n<=span;n++)e.push(edges[(js+n)%edges.length]);
      const nx=(signed>0?dz:-dz)/L,nz=(signed>0?-dx:dx)/L,mx=(p[0]+q[0])*.5,mz=(p[1]+q[1])*.5;
      const camDX=photoDirection[0]-mx,camDZ=photoDirection[1]-mz;
      walls.push({ri,p,q,L,dx:dx/L,dz:dz/L,nx,nz,mx,mz,e,front:(nx*camDX+nz*camDZ)/Math.hypot(camDX,camDZ)});
    }
    const principal=walls.filter(w=>w.L>3&&w.front>.32).sort((a,b)=>b.L*b.front**1.6-a.L*a.front**1.6)[0];
    const floor=marine?Math.max(water+1.48,Math.min(native+.20,Math.min(...rv.map(k=>k[1]))-1.20)):Math.max(water+1.3,native+.15);
    for(const g of walls){
      const {L,nx,nz,dx,dz,p,e,ri}=g;
      const at=(u,y,off=0)=>[p[0]+dx*u+nx*off,y,p[1]+dz*u+nz*off];
      const gableH=u=>{const f=Math.max(0,Math.min(e.length-1.000001,u/L*(e.length-1))),i=Math.floor(f);return lerp(e[i][1],e[i+1][1],f-i);};
      const tile=photoWalls[id+'/'+ri],photo=tile!==undefined,seaFace=photo||(marine&&g.front>.23);
      for(let t=0;t<e.length-1;t++){
        const A=e[t],B=e[t+1],u0=t*L/(e.length-1),u1=(t+1)*L/(e.length-1);
        const y0=ground(A[0],A[2])-.16,y1=ground(B[0],B[2])-.16;
        if(!seaFace||Math.max(floor-y0,floor-y1)<1.0){
          polygon('plinth',[[A[0],y0,A[2]],[B[0],y1,B[2]],[B[0],floor,B[2]],[A[0],floor,A[2]]],[[u0/3,0],[u1/3,0],[u1/3,(floor-y1)/2],[u0/3,(floor-y0)/2]],0x9b978e,[.48,.48,.86,.86]);
        }
        const wall=[[A[0],floor,A[2]],[B[0],floor,B[2]],B,A];
        if(photo){
          if(id===16){
            polygon('siding',wall,[[u0/3.1,floor/2.9],[u1/3.1,floor/2.9],[u1/3.1,B[1]/2.9],[u0/3.1,A[1]/2.9]],0xe9e8df);
          }else{
          const col=tile%3,row=Math.floor(tile/3),v0=1-(row*256+247)/768,v1=1-(row*256+8)/768;
          const tx=u=>(col*512+8+495*u/L)/1536;
          polygon('facades',wall,[[tx(u0),v0],[tx(u1),v0],[tx(u1),v1],[tx(u0),v1]],0xf2efe4,[.89,.89,.92,.92]);
          }
        }else polygon('siding',wall,[[u0/3.1,floor/2.9],[u1/3.1,floor/2.9],[u1/3.1,B[1]/2.9],[u0/3.1,A[1]/2.9]],baseTint,[.83,.83,.88,.88]);
        const edgeTint=roofMat==='slate'?0xcbc4b2:marine?0xbfbcb1:0xc4beb0;
        const a=at(u0,A[1]-.035,.10),b=at(u1,B[1]-.035,.10);
        beam(a,b,.14,.135,edgeTint);
        const shadow=.16;polygon('details',[at(u0,A[1]-.20,.06),at(u1,B[1]-.20,.06),b,a],null,0x70695c);
      }
      if(elevated||darkCabin){
        // Paint the closed gable verge and its projecting cap as two distinct
        // surfaces. The photographed rorbuer carry cream bargeboards and a
        // dark eave. The quay has a broad zinc lip above its boarded wall.
        const end=Math.abs(dx*axis[0]+dz*axis[1])<.52;
        for(let t=0;t<e.length-1;t++){
          const a=e[t],b=e[t+1],u=t*L/(e.length-1),v=(t+1)*L/(e.length-1);
          const wide=end?.30:.25;
          const lip=[at(u,a[1]+.025,-.03),at(v,b[1]+.025,-.03),at(v,b[1]+.035,wide),at(u,a[1]+.035,wide)];
          polygon('details',lip,null,end?0xc8c3b7:0x767c7d);register(lip[0],lip[1],lip[2]);register(lip[0],lip[2],lip[3]);
          polygon('details',[at(u,a[1]+.035,wide),at(v,b[1]+.035,wide),at(v,b[1]-(end?.21:.16),wide),at(u,a[1]-(end?.21:.16),wide)],null,end?0xe3ddcd:0x808885);
        }
      }
      if(L<1.8)continue;
      const hMin=Math.min(...e.map(pt=>pt[1]))-.27;
      if(photo){
        stats.photoFronts++;
        if(id===6){
          // Window positions traced in normalized coordinates of the two
          // photographed signed warehouse walls. Sills and jambs stand proud.
          const centers=ri===1?[.058,.129,.301,.369,.657,.722,.862,.923]:[.079,.161,.559,.632,.752,.827];
          for(const f of centers){
            const u=f*L,wallH=gableH(u)-floor,w=L*(ri===1?.034:.041),A=u-w/2,B=u+w/2;
            const lo=floor+wallH*(ri===1?.28:.31), hi=floor+wallH*(ri===1?.573:.59);
            const trim=0xd9d7ca;
            polygon('details',[at(A,lo,.034),at(B,lo,.034),at(B,hi,.034),at(A,hi,.034)],null,0x45484a);
            for(const [a,h,b,H] of [[A,lo,A,hi],[A,hi,B,hi],[B,hi,B,lo]])beam(at(a,h,.066),at(b,H,.066),.065,.090,trim);
            beam(at(A-.035,lo,.115),at(B+.035,lo,.115),.12,.105,0xa8a89e);
          }
          for(const f of (ri===1?[.418]:[.983])){
            const u=f*L;beam(at(u,gableH(u)-.11,.12),at(u,floor+.17,.12),.072,.080,0x757774);
          }
        }
        if(id===6&&ri===3){
          // Four fan housings are visible immediately beyond the sign on
          // the eastern half of the 2022 frontage.
          for(const k of [0,1,2,3]){
            const u=L*(k%2?.144:.053),H=floor+(k<2?3.36:4.43),w=.51,h=.40;
            polygon('details',[at(u-w,H-h,.035),at(u+w,H-h,.035),at(u+w,H+h,.035),at(u-w,H+h,.035)],null,0x8e9088);
            polygon('details',[at(u-w,H+h,.035),at(u+w,H+h,.035),at(u+w,H+h,.37),at(u-w,H+h,.37)],null,0xdee0d7);
            polygon('details',[at(u-w,H-h,.37),at(u+w,H-h,.37),at(u+w,H+h,.37),at(u-w,H+h,.37)],null,0xc8c9bf);
            const center=at(u,H,.378);
            for(let t=0;t<12;t++){const a=t*Math.PI/6,b=(t+1)*Math.PI/6;
              polygon('details',[center,at(u+.29*Math.cos(a),H+.29*Math.sin(a),.378),at(u+.29*Math.cos(b),H+.29*Math.sin(b),.378)],null,0x646b68);}
          }
        }
        if(id===16&&ri===3){
          // A SINGLE arched loading door spans a jog in the OSM wall. A
          // continuous physical front prevents the door clipping in half.
          const left=ring[3],right=ring[6],dx=right[0]-left[0],dz=right[1]-left[1],width=Math.hypot(dx,dz);
          const ex=dx/width,ez=dz/width,normal=[ez,-ex];
          if(normal[0]*nx+normal[1]*nz<0){normal[0]*=-1;normal[1]*=-1;}
          const P=(u,y,d)=>[left[0]+ex*u+normal[0]*d,y,left[1]+ez*u+normal[1]*d];
          const center=width*.53,peak=Math.max(...rv.map(p=>p[1])),sill=peak-5.77,arch=peak-2.62,rad=.91;
          const edgeY=[8.68,7.67].map(y=>originY+y-rec.y);
          const outlineU=[0,center,width],outlineY=[edgeY[0],peak-.16,edgeY[1]];
          for(let j=0;j<2;j++){const a=outlineU[j],b=outlineU[j+1],h=outlineY[j],k=outlineY[j+1];
            polygon('siding',[P(a,floor,.18),P(b,floor,.18),P(b,k,.18),P(a,h,.18)],[[a/3.1,0],[b/3.1,0],[b/3.1,(k-floor)/2.9],[a/3.1,(h-floor)/2.9]],0xecebe2);
            beam(P(a,h,.26),P(b,k,.26),.14,.16,0xf0ecdf);}
          const red=0x94403c;
          polygon('details',[P(center-rad,sill,.26),P(center+rad,sill,.26),P(center+rad,arch,.26),P(center-rad,arch,.26)],null,red);
          for(let k=0;k<18;k++){const a=k*Math.PI/18,b=(k+1)*Math.PI/18;
            const A=P(center+rad*Math.cos(a),arch+rad*Math.sin(a),.26),B=P(center+rad*Math.cos(b),arch+rad*Math.sin(b),.26);
            polygon('details',[P(center,arch,.26),A,B],null,red);beam(A,B,.075,.085,0xa69f92);}
          for(let j=0;j<11;j++){const x=(-.9+j*.18)*rad,H=arch+Math.sqrt(rad*rad-x*x);
            beam(P(center+x,sill,.275),P(center+x,H,.275),.025,.021,j%2?0x833a34:0x9b5146);}
          beam(P(center,sill,.285),P(center,arch+rad,.285),.055,.04,0x79362e);
          beam(P(center-rad-.05,sill,.30),P(center+rad+.05,sill,.30),.13,.14,0x99978c);
          const run=1.58,H=floor+3.16,lip=floor+2.74,ext=width+.8;
          polygon('siding',[P(0,floor,run),P(ext,floor,run),P(ext,lip,run),P(0,lip,run)],[[0,0],[ext/3,0],[ext/3,1],[0,1]],0xe4e3da);
          for(const u of [0,ext])polygon('siding',[P(u,floor,.02),P(u,floor,run),P(u,lip,run),P(u,H,.02)],[[0,0],[.5,0],[.5,1],[0,1]],0xd7d5ca);
          const a=P(0,H,.06),b=P(ext,H,.06),c=P(ext,lip,run+.11),d=P(0,lip,run+.11);
          polygon('quayZinc',[a,b,c,d],[[0,0],[ext/4,0],[ext/4,.6],[0,.6]],0xe5e4dc);register(a,b,c);register(a,c,d);beam(d,c,.13,.12,0x99978d);
        }
      }else{
        const utility=['shed','warehouse','industrial','garage','garages','service'].includes(kind);
        const steps=Math.max(1,Math.floor(L/(utility?5.1:3.2)));
        for(let k=0;k<steps;k++){
          const u=(k+.5)*L/steps;const height=gableH(u)-floor;
          if(height<1.70)continue;
          const levels=height>5.5&&L>5.5?2:1;
          for(let lev=0;lev<levels;lev++){
            const door=utility&&g===principal&&k===Math.floor(steps/2)&&lev===0;
            const w=door?Math.min(2.75,L*.52):Math.min(utility?1.50:1.22,L/steps*.52);
            const lo=door?floor+.04:floor+.70+lev*2.45,hi=door?Math.min(gableH(u)-.38,lo+2.60):Math.min(gableH(u)-.33,lo+1.21);
            if(hi-lo<.65)continue;
            const A=u-w/2,B=u+w/2,project=.095;
            const pts=[at(A,lo,project),at(B,lo,project),at(B,hi,project),at(A,hi,project)];
            polygon('details',pts,null,0x47423c);
            const selected=!utility&&k%3!==2&&hash(id+ri*.3,k+lev*17)>.69;
            if(door){
              polygon('siding',[at(A+.07,lo,project+.008),at(B-.07,lo,project+.008),at(B-.07,hi-.07,project+.008),at(A+.07,hi-.07,project+.008)],[[0,0],[w/2,0],[w/2,1.6],[0,1.6]],0x88756d);
            }else{
              const glass=selected?'warm':'glass';
              polygon(glass,[at(A+.06,lo+.055,project+.008),at(B-.06,lo+.055,project+.008),at(B-.06,hi-.055,project+.008),at(A+.06,hi-.055,project+.008)],[[0,0],[1,0],[1,1],[0,1]],selected?0xe8bf91:0xc2cbd0);
              if(selected){stats.litWindows++;lights.push({p:at(u,(lo+hi)/2,project+.01),n:[nx,0,nz],width:w,height:hi-lo});}
              stats.windows++;
            }
            const frame=0xe4dfcd;
            for(const [u0,y0,u1,y1] of [[A,lo,B,lo],[B,lo,B,hi],[A,hi,B,hi],[A,hi,A,lo]])
              beam(at(u0,y0,project+.038),at(u1,y1,project+.038),.073,.071,frame);
            if(!door){
              beam(at(u,lo+.04,project+.045),at(u,hi-.04,project+.045),.045,.042,trim);
              beam(at(A+.035,lo+(hi-lo)*.60,project+.043),at(B-.035,lo+(hi-lo)*.60,project+.043),.035,.043,trim);
            }
          }
        }
      }
      if(L>3.0){
        const corner=e[0];beam(at(.055,floor,.052),at(.055,corner[1]-.09,.052),.115,.115,trim);
      }
      if(L>3&&(photo||(seaFace&&g.front>.55&&floor-ground(g.mx+nx*.8,g.mz+nz*.8)>.72))){
        // The harbor photograph shows continuous timber aprons and fender piles
        // on the eastern frontage. Model them at the water-facing edges only.
        const documented=photo&&[3,6,16,24,34,40,83].includes(id);
        const depth=documented?(id===6||id===34?3.10:2.12):photo?1.70:.88,level=floor-.09;
        const a=at(0,level,.02),b=at(L,level,.02),c=at(L,level,depth),d=at(0,level,depth);
        polygon(documented?'quayPlanks':'deck',[a,b,c,d],[[0,0],[L/2.6,0],[L/2.6,depth/2],[0,depth/2]],documented?0xe7dccc:0xbfb296);register(a,b,c);register(a,c,d);
        if(documented){
          stats.rebuiltWharfEdges=(stats.rebuiltWharfEdges||0)+1;
          // The 2022 photograph clearly resolves the heavy wales, doubled
          // piles and wharf knees below both commercial frontages.
          const count=Math.max(2,Math.round(L/1.85)),run=L/count;
          beam(at(0,level-.41,depth-.05),at(L,level-.41,depth-.05),.27,.30,0x726554);
          beam(at(0,level-1.37,depth-.20),at(L,level-1.37,depth-.20),.16,.19,0x73644d);
          for(let q=0;q<count;q++){
            const u=(q+.33)*run,v=Math.min(L,u+run),toe=water-.29;
            for(const n of [u,u+.30]){
              beam(at(n,toe,depth-.12),at(n,level-.11,depth-.12),.22,.23,0x9b886c);
              beam(at(n,toe,depth-.12),at(n,Math.min(level-.20,water+.43),depth-.12),.227,.237,0x544e41);
            }
            beam(at(u,level-.33,depth-.15),at(u,level-.33,.15),.21,.26,0x8d7c65);
            if(q%2===0)beam(at(u,level-.39,depth-.23),at(v,Math.max(water+.14,level-1.69),depth-.23),.13,.15,0x8d8069);
          }
        }
        beam(at(0,level-.16,depth),at(L,level-.16,depth),.21,.26,0x776858);
        const spans=Math.max(2,Math.ceil(L/2.2));
        for(let k=0;k<spans;k++){const u=(k+.3)*L/spans,pp=at(u,level,depth-.13);const bottom=Math.min(ground(pp[0],pp[2])-.25,level-.4);
          beam(at(u,bottom,depth-.13),at(u,level+(k%3?.08:.23),depth-.13),.18,.20,k%3?0x796754:0x665746);
          if(k%3===0)beam(at(u,bottom+.12,depth-.13),at(Math.min(L,u+L/spans),level-.18,depth-.13),.10,.14,0x75634e);
        }
        stats.quayEdges++;
      }
    }
  }
  // In summer the mapped Hjell rows stand empty. The local field photograph
  // and surface survey support the elevated crossbars, broad decks and braces.
  for(const [,height,line] of window.hamnoyRackLines){
    stats.emptyFishDryingPlatforms++;
    for(let j=1;j<line.length;j++){
      const [a,c]=[line[j-1],line[j]],dx=c[0]-a[0],dz=c[1]-a[1],L=Math.hypot(dx,dz);if(L<.2)continue;
      const nx=-dz/L,nz=dx/L,W=L>28?3.6:L<14?2.9:1.3;
      const P=(t,v,y)=>[a[0]+dx*t+nx*v,y,a[1]+dz*t+nz*v];
      const Y=t=>ground(a[0]+dx*t,a[1]+dz*t)+height;
      const spans=Math.max(1,Math.ceil(L/3.4)),bars=Math.ceil(L/.95);
      for(let k=0;k<=spans;k++){
        const t=k/spans,h=Y(t);
        for(const v of [-W,W]){
          const p=P(t,v,h),g=ground(p[0],p[2]);beam(P(t,v,g-.12),P(t,v,h+.1),.18,.18,0x9d8e72);
          if(k){const pre=(k-1)/spans;beam(P(pre,v,Y(pre)),P(t,v,h),.19,.19,0xab997b);if(k%2)beam(P(pre,v,ground(...[P(pre,v,0)[0],P(pre,v,0)[2]])+.1),P(t,v,h-.1),.13,.13,0x857764);}
        }
      }
      for(let k=0;k<=bars;k++){const t=k/bars,h=Y(t)+.12;beam(P(t,-W-.2,h),P(t,W+.2,h),.115,.105,0xb3a388);}
      for(let k=1;k<=spans;k++){const s=(k-1)/spans,t=k/spans,a=P(s,-W,Y(s)+.17),b=P(t,-W,Y(t)+.17),c=P(t,W,Y(t)+.17),d=P(s,W,Y(s)+.17);register(a,b,c);register(a,c,d);}
    }
  }
  const loader=new T.TextureLoader();
  const texture=(name,tile)=>{const map=loader.load(window.aerieAssetURL?.(name)||name);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;if(tile)map.wrapS=map.wrapT=T.RepeatWrapping;return map;};
  const diffuse=new Map();function shared(name,tile){if(!diffuse.has(name))diffuse.set(name,texture(name,tile));return diffuse.get(name);}
  const options={
    quayRibs:{map:shared('world-buildings/hamnoy/hamnoy-ribbed.webp',true),roughness:.79,metalness:.05},
    quayZinc:{map:shared('world-buildings/hamnoy/hamnoy-zinc.webp',true),roughness:.77,metalness:.06},
    quayPlanks:{map:shared('world-buildings/hamnoy/hamnoy-quay.webp',true),roughness:.95},
    cabinRoof:{map:shared('world-buildings/hamnoy/hamnoy-cabin.webp',true),roughness:.84,metalness:.025},
    siding:{map:shared('world-buildings/hamnoy/hamnoy-weathered-boards.webp',true),roughness:.88},
    metal:{map:shared('world-buildings/hamnoy/eliassen-roof.webp',true),roughness:.60,metalness:.23},
    slate:{map:shared('world-buildings/hamnoy/hamnoy-eliassen-slate.webp',true),roughness:.93},
    glass:{map:shared('world-buildings/hamnoy/eliassen-window.webp',false),metalness:.20,roughness:.31},
    warm:{emissive:0xffae69,emissiveIntensity:.46,metalness:.03,roughness:.4},
    facades:{map:shared('world-buildings/hamnoy/hamnoy-port-walls.webp',false),roughness:.86},
    deck:{map:shared('building-boards.webp',true),roughness:.91},
    plinth:{map:shared('building-fieldstone.webp',true),roughness:.98},
    details:{roughness:.85}
  };
  const meshes=[];
  for(const [k,g] of Object.entries(surfaces)){
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(g.p,3));geo.setAttribute('color',new T.Float32BufferAttribute(g.c,3));geo.setAttribute('uv',new T.Float32BufferAttribute(g.u,2));geo.computeVertexNormals();geo.computeBoundingSphere();
    const mat=new T.MeshStandardMaterial({...options[k],side:T.DoubleSide,vertexColors:true});
    if(k==='glass')scene.userData.buildingLight?.glaze(mat,.84);
    if(k==='metal'||k==='siding'){mat.bumpMap=mat.map;mat.bumpScale=k==='metal'?.021:.011;}
    const mesh=new T.Mesh(geo,mat);mesh.name='Hamnøy district · '+k;mesh.receiveShadow=true;group.add(mesh);meshes.push(mesh);
  }
  return {ids,ceiling,lights,stats:()=>({...stats,bounds,meshes:meshes.length,triangles:meshes.reduce((s,m)=>s+m.geometry.attributes.position.count/3,0)})};
};
