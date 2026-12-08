// The curb islands and steel canopy share the axis of the surveyed parking entrance.
function canyonEntranceFrame(ring){
  const a=ring[ring.length-4], b=ring[ring.length-3], c=ring[ring.length-2], d=ring[ring.length-1];
  // The four corners are the long, straight portion of the mapped roof. The
  // smaller southern projection covers an annex at a different height.
  const south=[(a[0]+d[0])/2,(a[1]+d[1])/2],north=[(b[0]+c[0])/2,(b[1]+c[1])/2];
  const span=Math.hypot(north[0]-south[0],north[1]-south[1]),ux=(north[0]-south[0])/span,uz=(north[1]-south[1])/span;
  const center=[(south[0]+north[0])/2,(south[1]+north[1])/2],half=span/2,depth=Math.hypot(a[0]-d[0],a[1]-d[1])/2;
  return {center,span,half,depth,ux,uz};
}

// The mapped service roads, footways and roofed traffic lanes stay clear of regional scrub.
// Native geology, understory and perch placement all consult this predicate.
window.canyonFacilityRoads=function(data){
  const plaza=data.buildings.find(b=>b.id===1106432807);
  const {center,half,ux,uz}=canyonEntranceFrame(plaza.pts);
  const bins=new Map(),cell=36;
  for(const lane of data.lanes){
    const w=lane.type==='service'?2.6:lane.type==='footway'?.95:.65;
    for(let n=1;n<lane.pts.length;n++){
      const [x,z]=lane.pts[n-1],[xx,zz]=lane.pts[n],dx=xx-x,dz=zz-z,len=dx*dx+dz*dz;
      if(!len)continue;
      const seg={x,z,dx,dz,len,w};
      for(let i=Math.floor((Math.min(x,xx)-w)/cell);i<=Math.floor((Math.max(x,xx)+w)/cell);i++){
        for(let j=Math.floor((Math.min(z,zz)-w)/cell);j<=Math.floor((Math.max(z,zz)+w)/cell);j++){
          const key=i+','+j;if(!bins.has(key))bins.set(key,[]);bins.get(key).push(seg);
        }
      }
    }
  }
  return (x,z,radius=0)=>{
    const a=x-center[0],b=z-center[1],u=a*ux+b*uz,v=-a*uz+b*ux;
    if(Math.abs(u)<=half+radius+.8&&v>=-9-radius&&v<=28+radius)return true;
    for(let i=Math.floor((x-radius)/cell);i<=Math.floor((x+radius)/cell);i++){
      for(let j=Math.floor((z-radius)/cell);j<=Math.floor((z+radius)/cell);j++){
        for(const s of bins.get(i+','+j)||[]){
          const t=Math.max(0,Math.min(1,((x-s.x)*s.dx+(z-s.z)*s.dz)/s.len));
          if((x-s.x-t*s.dx)**2+(z-s.z-t*s.dz)**2<=(s.w+radius)**2)return true;
        }
      }
    }
    return false;
  };
};

window.addCanyonFeePlaza=function({ring,level,face,beam,cover}){
  const {center,span,half,depth,ux,uz}=canyonEntranceFrame(ring);
  const P=(u,v,h)=>[center[0]+ux*u-uz*v,h,center[1]+uz*u+ux*v];
  const surface=(u,v)=>{const p=P(u,v,0);return level(p[0],p[2]);};
  function plate(material,u0,u1,v0,v1,height,collision=false){
    const pts=[[u0,v0],[u0,v1],[u1,v1],[u1,v0]].map(([u,v])=>P(u,v,height(u,v)));
    face(material,pts,[[0,0],[0,(v1-v0)/2],[(u1-u0)/2,(v1-v0)/2],[(u1-u0)/2,0]]);
    if(collision)cover(pts);
  }
  function box(material,u0,u1,v0,v1,y0,y1){
    const corners=[[u0,v0],[u1,v0],[u1,v1],[u0,v1]];
    for(let k=0;k<4;k++){
      const p=corners[k],q=corners[(k+1)%4],w=Math.hypot(q[0]-p[0],q[1]-p[1]);
      face(material,[P(...p,y0),P(...q,y0),P(...q,y1),P(...p,y1)],[[0,0],[w/2.6,0],[w/2.6,(y1-y0)/1.6],[0,(y1-y0)/1.6]]);
    }
    plate(material,u0,u1,v0,v1,()=>y1);
  }
  const floor=surface(0,0),roof=(u,v)=>floor+5.24+.035*v;
  plate('canopyLiner',-half,half,-depth,depth,(u,v)=>roof(u,v)-.14);
  plate('darkMetal',-half,half,-depth,depth,roof,true);
  for(const v of [-depth,depth])beam('darkMetal',P(-half,v,roof(-half,v)-.09),P(half,v,roof(half,v)-.09),.18,.19);
  for(const u of [-half,half])beam('darkMetal',P(u,-depth,roof(u,-depth)-.09),P(u,depth,roof(u,depth)-.09),.17,.20);
  // Long silver seams and shorter cross joints follow the lines in the aerial image.
  for(let v=-depth+.56;v<depth;v+=.90)beam('seam',P(-half+.05,v,roof(-half,v)+.015),P(half-.05,v,roof(half,v)+.015),.045,.042);
  for(let u=-half+.5;u<half;u+=1.8)beam('steel',P(u,-depth+.12,roof(u,-depth)-.20),P(u,depth-.12,roof(u,depth)-.20),.12,.17);
  for(const v of [-1.72,1.72])beam('steel',P(-half,v,roof(-half,v)-.37),P(half,v,roof(half,v)-.37),.19,.29);
  for(const u of [-span*.345,0,span*.345]){
    const y=surface(u,0);
    // Narrow tapering islands follow the splitter noses visible east of the canopy.
    const nose=u===0?19.7:16.9;
    const curb=[[u-.68,-4.1],[u+.68,-4.1],[u+1.01,-3.69],[u+1.01,3.87],[u+.41,nose-1.4],[u+.08,nose],[u-.14,nose],[u-.42,nose-1.4],[u-1.01,3.87],[u-1.01,-3.69]];
    const zAt=(q,delta)=>P(q[0],q[1],surface(q[0],q[1])+delta);
    const inner=curb.map(q=>[u+(q[0]-u)*.87,q[1]*.982]);
    for(let i=0;i<curb.length;i++){
      const j=(i+1)%curb.length;
      face('curb',[zAt(curb[i],-.18),zAt(curb[j],-.18),zAt(curb[j],.13),zAt(curb[i],.13)]);
      face('curb',[zAt(curb[i],.13),zAt(curb[j],.13),zAt(inner[j],.13),zAt(inner[i],.13)]);
      const bed=[zAt([u,2],.12),zAt(inner[i],.12),zAt(inner[j],.12)];
      face('gravel',bed);cover(bed);
    }
    box('redBlock',u-.82,u+.82,-1.43,1.44,y-.12,y+1.06);
    box('darkGlass',u-.78,u+.78,-1.39,1.39,y+1.06,y+2.74);
    for(const s of [-.81,.81])for(const t of [-1.4,0,1.4])beam('darkMetal',P(u+s,t,y+1.01),P(u+s,t,y+2.78),.075,.075);
    for(const side of [-1,1]){
      const x=u+side*.80;
      beam('seam',P(x,-1.40,y+2.26),P(x,1.40,y+2.26),.052,.047);
      for(const t of [-1.1,.63])beam('darkMetal',P(x,t,y+1.08),P(x,t,y+2.27),.042,.047);
      box('seam',x-.070,x+.070,-1.40,1.4,y+1.035,y+1.085);
    }
    for(const end of [-1.40,1.40])beam('seam',P(u-.78,end,y+2.26),P(u+.78,end,y+2.26),.052,.047);
    box('darkMetal',u-.9,u+.9,-1.51,1.54,y+2.74,y+2.94);
    // The lane-facing upper cap carries the small operating signal seen in the city's photograph.
    const sign=P(u,1.56,y+2.82);
    const indicator=u>0?'laneRed':'laneGreen';
    if(u>0){for(const k of [-1,1])beam(indicator,P(u-.064,1.57,sign[1]+k*.07),P(u+.064,1.57,sign[1]-k*.07),.027);}
    else{
      beam(indicator,P(u,1.57,sign[1]+.065),P(u,1.57,sign[1]-.055),.027);
      for(const k of [-1,1])beam(indicator,P(u,1.57,sign[1]-.055),P(u+k*.055,1.57,sign[1]),.027);
    }
    // Flush transaction window, outer mullion and sill on the lane side.
    box('seam',u-.864,u-.80,-.71,.69,y+.99,y+1.07);
    beam('seam',P(u-.806,-.57,y+1.09),P(u-.806,-.57,y+2.54),.055);
    for(const t of [-1.73,1.73])beam('steel',P(u,t,y+.16),P(u,t,roof(u,t)-.30),.16,.18);
  }
  const annex=ring.slice(0,ring.length-4),annexTop=floor+2.82;
  for(let i=0;i<annex.length;i++){
    const p=annex[i],q=annex[(i+1)%annex.length],w=Math.hypot(q[0]-p[0],q[1]-p[1]);
    face('redBlock',[[p[0],level(...p)-.25,p[1]],[q[0],level(...q)-.25,q[1]],[q[0],annexTop,q[1]],[p[0],annexTop,p[1]]],[[0,0],[w/2.6,0],[w/2.6,1.8],[0,1.8]]);
  }
  return {annex,annexTop,top:roof(0,depth),street:{center,axis:[ux,uz],half}};
};

window.addCanyonParkingShade=function({P,lo,hi,near,far,floor,face,beam,cover}){
  const mid=(lo+hi)/2,cross=(near+far)/2;
  const top=P(mid,cross,floor+3.02),upright=lo+.18;
  beam('steel',P(upright,cross,floor-.23),P(upright,cross,floor+2.50),.11,.12);
  beam('steel',P(upright,cross,floor+2.41),P(mid,cross,floor+2.82),.10,.11);
  const corners=[[lo,near],[lo,far],[hi,far],[hi,near]];
  for(let k=0;k<4;k++){
    const a=corners[k],b=corners[(k+1)%4],ac=P(...a,floor+2.51),bc=P(...b,floor+2.51);
    const span=Math.hypot(b[0]-a[0],b[1]-a[1]),mx=(a[0]+b[0])*.5,mz=(a[1]+b[1])*.5;
    // Slightly scalloped fabric edge between tensioned corners.
    const hem=P(mx+(mid-mx)*.07,mz+(cross-mz)*.07,floor+2.57);
    for(const tri of [[ac,hem,top],[hem,bc,top]]){face('sandFabric',tri,[[0,0],[span/2,0],[span/4,1]]);cover(tri);}
    beam('canopyLiner',P(mid,cross,floor+2.96),ac,.029,.025);
  }
};
