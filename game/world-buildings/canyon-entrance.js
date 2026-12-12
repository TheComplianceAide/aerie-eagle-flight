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
    if(Math.abs(u)<=half+radius+.8&&v>=-9-radius&&v<=36+radius)return true;
    if(u>=-36-radius&&u<=-10+radius&&v>=-18-radius&&v<=31+radius)return true;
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
  // Fascia, paired knee braces and the reflective guards on the splitter islands.
  for(const v of [-depth,depth]){
    beam('rust',P(-half,v,roof(0,v)-.24),P(half,v,roof(0,v)-.24),.21,.22);
    beam('coping',P(-half,v,roof(0,v)-.035),P(half,v,roof(0,v)-.035),.24,.085);
  }
  for(const u of [-span*.345,0,span*.345]){
    for(const v of [-1.73,1.73])for(const s of [-1,1]){
      beam('steel',P(u,v,roof(u,v)-1.48),P(u+s*1.42,v,roof(u,v)-.38),.13,.18);
    }
    for(const v of [3.42,10.2]){
      for(const s of [-1,1]){
        const x=u+s*(v>4?.31:.69),y=surface(x,v);
        box('darkMetal',x-.11,x+.11,v-.11,v+.11,y+.08,y+.28);
        box('sand',x-.082,x+.082,v-.082,v+.082,y+.28,y+1.16);
        for(const h of [.77,.98])box('coping',x-.09,x+.09,v-.09,v+.09,y+h,y+h+.083);
      }
    }
  }
  // Stationary visitor vehicles. Fit the body to the grade between the axles.
  const parking=[];
  function vehicle(u,v,paint,height,side=0){
    // Vehicles on the two sides of the shared headstop turn in from
    // opposite service aisles. Sample grade along both chassis axes.
    const along=side?0:1;
    const sedan=height<1.56,compact=height<1.48;
    const scale=compact?.872:sedan?.975:height>1.73?1.061:1;
    parking.push({u,v,side,scale});
    const rear=sedan?1.11:1.69;
    const point=(x,z,y)=>P(u+x*along-z*scale*side,v+x*side+z*scale*along,y);
    const ground=(x,z)=>surface(u+x*along-z*scale*side,v+x*side+z*scale*along);
    const front=ground(0,-1.37),back=ground(0,1.37);
    const grade=(ground(.9,0)-ground(-.9,0))/1.8;
    const pt=(x,z,y)=>point(x,z,front+(back-front)*(z+1.37)/2.74+grade*x+y);
    const belt=(w,a,b,y)=>[pt(-w,a,y),pt(w,a,y),pt(w,b,y),pt(-w,b,y)];
    function panels(key,a,b){
      for(let i=0;i<4;i++){
        const j=(i+1)%4;
        face(key,[a[i],a[j],b[j],b[i]]);
      }
    }
    const base=belt(.87,-2.17,2.14,.23),bumper=belt(.93,-2.23,2.21,.42);
    const sill=belt(.91,-2.11,2.1,.97),glass=belt(.87,-1.29,2.02,1.03);
    const top=belt(.74,-.53,rear,height),cap=belt(.69,-.49,rear-.04,height+.068);
    panels('interior',base,bumper);panels(paint,bumper,sill);panels(paint,sill,glass);
    panels('darkGlass',glass,top);panels(paint,top,cap);face(paint,cap);
    for(let i=0;i<4;i++)beam(paint,glass[i],top[i],.085);
    for(const s of [-1,1]){
      for(const z of (sedan?[.24]:[.24,1.23]))beam('interior',pt(s*.88,z,1.02),pt(s*.75,z,height),.092);
      if(!sedan)beam('interior',pt(s*.58,-.38,height+.1),pt(s*.58,1.51,height+.1),.048,.083);
      beam('dark',pt(s*.85,-.96,1.1),pt(s*1.08,-.92,1.16),.15,.11);
      beam('laneRed',pt(s*.54,2.15,.79),pt(s*.91,2.15,.79),.13,.18);
      beam('coping',pt(s*.51,-2.17,.78),pt(s*.90,-2.17,.78),.12,.13);
      for(const z of [-1.37,1.37]){
        const axle=ground(s*.9,z)+.345,steps=side?8:12;
        const wheel=(w,r,a)=>point(s*w,z+r*Math.cos(a),axle+r*Math.sin(a));
        for(let j=0;j<steps;j++){
          const a=j*2*Math.PI/steps,b=(j+1)*2*Math.PI/steps;
          face('interior',[wheel(.79,.36,a),wheel(.98,.36,a),wheel(.98,.36,b),wheel(.79,.36,b)]);
          face('interior',[wheel(.98,.36,a),wheel(.98,.22,a),wheel(.98,.22,b),wheel(.98,.36,b)]);
          face('metal',[wheel(.98,.22,a),wheel(1.01,0,0),wheel(.98,.22,b)]);
        }
      }
    }
    beam('interior',pt(-.49,-2.22,.61),pt(.49,-2.22,.61),.1,.25);
    beam('coping',pt(-.18,2.19,.61),pt(.18,2.19,.61),.085,.16);
  }
  vehicle(-span*.173,.72,'rust',1.51);
  vehicle(-span*.173,7.65,'coping',1.71);
  vehicle(span*.173,2.2,'metal',1.63);
  // The ortho shows paired rows between the two mapped access aisles,
  // plus three cars beside the office. Leave some stalls unoccupied.
  const paints=['dark','coping','metal','concrete','plaster','laneRed','darkMetal'];
  for(const side of [-1,1]){
    const row=side===1?'1612.2601.25102':'2121.0036.21011';
    for(let i=0;i<row.length;i++){
      if(row[i]==='.')continue;
      const u=-30+side*(2.91+.17*Math.sin(i*37));
      vehicle(u,-14.85+2.95*i+.095*Math.sin(i*11),paints[Number(row[i])],1.39+.14*((i*7+side+2)%4),side);
    }
  }
  vehicle(-13.35,5.26,'dark',1.83,1);
  vehicle(-13.35,10.87,'coping',1.55,-1);
  vehicle(-13.35,16.82,'metal',1.68,1);
  for(const u of [-span*.173,span*.173]){
    const paint=(x,z)=>P(x,z,surface(x,z)+.048);
    plate('coping',u-1.63,u+1.63,4.49,4.79,(x,z)=>surface(x,z)+.048);
    plate('coping',u-.14,u+.14,12.7,15.1,(x,z)=>surface(x,z)+.048);
    face('coping',[paint(u,11.25),paint(u-.83,12.7),paint(u+.83,12.7)]);
  }
  const annex=ring.slice(0,ring.length-4),annexTop=floor+2.82;
  for(let i=0;i<annex.length;i++){
    const p=annex[i],q=annex[(i+1)%annex.length],w=Math.hypot(q[0]-p[0],q[1]-p[1]);
    beam('coping',[p[0],annexTop-.03,p[1]],[q[0],annexTop-.03,q[1]],.20,.14);
    face('redBlock',[[p[0],level(...p)-.25,p[1]],[q[0],level(...q)-.25,q[1]],[q[0],annexTop,q[1]],[p[0],annexTop,p[1]]],[[0,0],[w/2.6,0],[w/2.6,1.8],[0,1.8]]);
  }
  // Shaded cashier-office door and counter on the long east elevation.
  box('darkMetal',-13.24,-12.18,1.61,1.77,floor-.21,floor+2.26);
  box('darkGlass',-13.12,-12.30,1.77,1.81,floor+.91,floor+2.12);
  box('coping',-12.36,-12.31,1.77,1.86,floor+.86,floor+1.17);
  box('darkGlass',-11.85,-9.47,1.6,1.76,floor+.98,floor+2.18);
  for(const x of [-11.85,-10.66,-9.47])beam('darkMetal',P(x,1.79,floor+.98),P(x,1.79,floor+2.20),.07);
  box('coping',-11.93,-9.4,1.61,1.99,floor+.94,floor+1.02);
  box('steel',-13.51,-9.23,1.61,2.51,floor+2.3,floor+2.42);
  for(const x of [-13.38,-9.36])beam('darkMetal',P(x,1.69,floor+1.78),P(x,2.40,floor+2.33),.07);
  return {annex,annexTop,top:roof(0,depth),street:{center,axis:[ux,uz],half,parking}};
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
