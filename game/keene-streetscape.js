// Measured along the axis of Main Street from Central Square toward the rail crossing.
// Coordinates in the vehicle rows and islands are positions on New Hampshire's six-inch orthophoto.
window.addKeeneStreetscape = function addKeeneStreetscape({T,data,height,face,clearRoof,scene}) {
  const direction=new T.Vector2(.152,.98838).normalize();
  const {x:dx,y:dz}=direction;
  const streetside=(t,s)=>[1903.5+dz*t+dx*s,4421.5-dx*t+dz*s];
  const paint=value=>new T.Color(value);
  const pale=paint(0xd9d2c3), granite=paint(0x9d9b8f), iron=paint(0x2b302b);
  const level=(t,s,h)=>{const [x,z]=streetside(t,s);return [x,height(x,z)+.30+h,z];};
  const pointsAt=(centerT,centerS,theta,base)=>{
    const [cx,cz]=streetside(centerT,centerS);
    const gx=(height(cx+1,cz)-height(cx-1,cz))*.5,gz=(height(cx,cz+1)-height(cx,cz-1))*.5;
    const cs=Math.cos(theta),sn=Math.sin(theta);
    return (along,side,up)=>{
      const [x,z]=streetside(centerT+cs*along-sn*side,centerS+sn*along+cs*side);
      return [x,base+gx*(x-cx)+gz*(z-cz)+up,z];
    };
  };
  const footprint=points=>points.map(([x,y,z])=>[x,z]);
  const hash=(n,k)=>{const f=Math.sin(n*37.17+k*91.43)*10789.32;return f-Math.floor(f);};

  // Weathered asphalt returns about an eighth of the light, a little warm.
  const roadColor=new T.Color(1.22,1.18,1.12),concreteTint=paint(0xb8b5a7);
  const laneWhite=paint(0xd9d7ca), curbstone=paint(0xc3bfb1);
  const asphaltUV=([x,y,z])=>[x/5.7,z/5.7];
  function surface(l,r,lo,hi,kind,tint,rise,tile=3.15){
    if(r<=l||hi<=lo)return;
    const m=Math.max(1,Math.ceil((r-l)/1.65)),n=Math.max(1,Math.ceil((hi-lo)/2.5));
    for(let i=0;i<n;i++)for(let j=0;j<m;j++){
      const a=l+(r-l)*j/m,b=l+(r-l)*(j+1)/m;
      const s=lo+(hi-lo)*i/n,e=lo+(hi-lo)*(i+1)/n;
      const corners=[level(a,s,rise),level(a,e,rise),level(b,e,rise),level(b,s,rise)];
      face(kind,tint,corners,corners.map(kind==='asphalt'?asphaltUV:([x,y,z])=>[x/tile,z/tile]));
    }
  }
  function marking(t0,s0,t1,s1,width,tint=laneWhite,rise=.205){
    const a=t1-t0,b=s1-s0,len=Math.hypot(a,b);
    const t=-b/len*width*.5,s=a/len*width*.5,parts=Math.max(1,Math.ceil(len/2));
    for(let i=0;i<parts;i++){
      const p=i/parts,q=(i+1)/parts;
      face(tint===laneWhite?'linePaint':'smooth',tint,[level(t0+p*a+t,s0+p*b+s,rise),level(t0+q*a+t,s0+q*b+s,rise),
        level(t0+q*a-t,s0+q*b-s,rise),level(t0+p*a-t,s0+p*b-s,rise)]);
    }
  }
  // Widths trace the granite curb lines. The terrace extends to storefront thresholds.
  const roadway=[[-5,128,-20.3,21.9],[128,157.2,-17.8,19.2],[157.2,199,-14.0,17.4],
    [199,210,-13.6,16.8],[210,286,-13.6,16.8],[286,302,-13.1,17.3],[302,369,-12.9,16.2],
    [369,445,-12.0,15.8],[445,501,-11.3,15.3]];
  const breaks=[[-10,7,'both',65],[126,134,'west',28],[138.22,146.52,'east',3.93],
    [198.2,207.2,'both',35],[246.6,252.7,'west',28],[286.8,303.2,'both',51],
    [358,367,'both',42],[391,401.3,'west',36],[430,438.4,'east',32],[483.0,492.3,'east',20]];
  function sidewalk(side,outer,s0,s1){
    const axis=side==='west'?-1:1;
    const sections=breaks.filter(([a,b,k])=>(k===side||k==='both')&&a<s1&&b>s0);
    const stops=[s0,s1,...sections.flatMap(([a,b])=>[Math.max(s0,a),Math.min(s1,b)])].sort((a,b)=>a-b);
    for(let i=1;i<stops.length;i++){
      const a=stops[i-1],b=stops[i];if(b-a<.01)continue;
      const crossing=sections.find(([l,h])=>(a+b)/2>=l&&(a+b)/2<=h);
      if(crossing){
        surface(Math.min(outer,outer+axis*crossing[3]),Math.max(outer,outer+axis*crossing[3]),a,b,'asphalt',roadColor,.163);
      }else{
        const end=outer+axis*(a<157?8.4:a<282?7.4:5.4);
        const lo=Math.min(outer,end),hi=Math.max(outer,end);
        surface(lo,hi,a,b,'walk',concreteTint,.311,2.9);
        marking(outer,a,outer,b,.31,curbstone,.319);
        for(let z=a;z<b;z+=1.8){
          const zp=Math.min(z+1.8,b);
          const pts=[level(outer,z,.151),level(outer,zp,.151),level(outer,zp,.318),level(outer,z,.318)];
          face('smooth',granite,pts);
        }
      }
    }
  }
  for(const [s0,s1,left,right] of roadway){
    surface(left,right,s0,s1,'asphalt',roadColor,.168);
    sidewalk('west',left,s0,s1);sidewalk('east',right,s0,s1);
  }
  // East of Main, follow the actual crosswalk, pull-in bays and curb
  // lines visible in keene-downtown-ortho. Distances are in local metres.
  // Keep the same drape and materials as the adjoining Main Street mesh.
  {
    const origin=streetside(23.13,142.37),ux=dz,uz=-dx;
    const point=(s,t,h)=>{
      const x=origin[0]+ux*s-uz*t,z=origin[1]+uz*s+ux*t;
      return [x,height(x,z)+h,z];
    };
    function ribbon(a,b,left,right,h,kind,tint,skew=0){
      const rows=Math.ceil((b-a)/1.8),cols=Math.ceil((right-left)/1.8);
      for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
        const corners=[[i,j],[i,j+1],[i+1,j+1],[i+1,j]].map(([u,v])=>
          point(a+(b-a)*u/rows+skew*v/cols,left+(right-left)*v/cols,h));
        face(kind,tint,corners,corners.map(kind==='asphalt'?asphaltUV:([x,y,z])=>[x/2.9,z/2.9]));
      }
    }
    // End the road where it narrows to a walk by the lawn.
    ribbon(0,168,-4.15,4.15,.463,'asphalt',roadColor);
    ribbon(168,176,-2.0,2.0,.467,'walk',concreteTint);
    ribbon(53,103,4.15,8.88,.463,'asphalt',roadColor);
    for(const [a,b,t,d] of [[1,42,-4.15,-1],[45,96,-4.15,-1],[108,146,-4.15,-1],[154,167,-4.15,-1],
                           [12,50,4.15,1],[53,103,8.88,1],[108,167,4.15,1]]){
      ribbon(a,b,Math.min(t,t+1.7*d),Math.max(t,t+1.7*d),.595,'walk',concreteTint);
      ribbon(a,b,t-.11,t+.11,.61,'smooth',curbstone);
      for(let i=a;i<b;i+=2){
        const k=Math.min(b,i+2);
        face('smooth',granite,[point(i,t,.452),point(k,t,.452),point(k,t,.60),point(i,t,.60)]);
      }
    }
    for(let i=56;i<103;i+=3.45)ribbon(i,i+.115,4.32,8.73,.49,'linePaint',laneWhite,-2.25);
    for(let j=0;j<8;j++)ribbon(106,108.6,-3.83+j,-3.35+j,.49,'linePaint',laneWhite);
  }
  // Dashes and bay dividers follow the existing two lane carriageways and angle-parking pockets.
  const crossings=[157.2,209.4,251.6,285.9,366,447];
  for(const [a,b,l,r] of roadway){
    for(const t of [a<157?-9.0:-5.0,a<157?11.2:7.05])for(let z=Math.ceil((a+1)/10.8)*10.8;z<b-3;z+=10.8){
      if(crossings.some(c=>Math.abs(c-z)<8)||breaks.some(([p,q,k])=>k==='both'&&p<z+3&&q>z))continue;
      marking(t,z,t,z+2.65,.113);
    }
    for(const side of [-1,1]){
      const outer=side<0?l:r;
      const drawLongBay=a<370&&(a<157||side>0||a<286);
      if(!drawLongBay)continue;
      for(let z=Math.ceil((a+2)/3.47)*3.47;z<b-4;z+=3.47){
        if(crossings.some(c=>Math.abs(c-z)<7)||breaks.some(([p,q,k])=>(k==='both'||k===(side<0?'west':'east'))&&p<z+3&&q>z-3))continue;
        marking(outer-side*.31,z,outer-side*4.40,z+side*3.42,.104,paint(0xb4b4aa),.205);
      }
    }
  }
  for(const [a,b] of [[18,22],[35,43],[57,78],[98,103],[116,126]]){
    for(let z=a;z<=b;z+=3.53)marking(-3.4,z,3.46,z+3.03,.112,paint(0xc6c5b9),.205);
  }

  function curveIsland(t,s0,s1,width){
    const center=(s0+s1)/2,r=Math.min(width/2,(s1-s0)/2);
    const halfLength=(s1-s0)/2-r;
    const outline=[];
    for(const sign of [1,-1])for(let i=0;i<=8;i++){
      const angle=Math.PI*i/8+(sign<0?Math.PI:0);
      outline.push([t+r*Math.cos(angle),center+halfLength*sign+r*Math.sin(angle)]);
    }
    const upper=outline.map(([a,b])=>level(a,b,.34)),base=outline.map(([a,b])=>level(a,b,.14));
    const inset=outline.map(([a,b])=>level(t+(a-t)*Math.max(.65,1-.29/r),center+(b-center)*(1-.36/(s1-s0)),.35));
    for(let i=0;i<outline.length;i++){
      const j=(i+1)%outline.length;
      face('smooth',granite,[base[i],base[j],upper[j],upper[i]]);
      face('smooth',pale,[upper[i],upper[j],inset[j],inset[i]]);
      const cap=[level(t,center,.34),inset[i],inset[j]];
      face('grassMedian',paint(0x9aad8a),cap,cap.map(([x,y,z])=>[x/3.7,z/3.7]));
    }
  }
  // Rounded granite ends retain the parked-car pockets at the north end.
  for(const island of [
    [0,9,16,6.2],[.2,23,33.9,4.7],[-.1,44,55,4.7],[.4,86,96.5,4.3],
    [.45,105,114,4.3],[.8,127,143.5,4.4],[1.65,162,197.7,1.6],
    [1.8,212,247.4,1.75],[1.5,255,280.7,1.65],[1.48,306.5,353,1.8],
    [2.1,375,391,2.1],[1.9,400,443,1.7]
  ])curveIsland(...island);

  const emitCar=window.makeSurveyCarEmitter(T,face,scene&&{instanced:true,crisp:true});
  function car(t,s,bearing,variant,id){
    const pos=streetside(t,s),ground=height(...pos)+.47;
    const vertex=pointsAt(t,s,bearing*Math.PI/180,ground);
    const suv=variant==='suv'||variant==='van',pickup=variant==='pickup';
    const len=(variant==='van'?4.9:pickup?5.0:suv?4.54:4.36)*(.968+hash(id,3)*.07),w=suv||pickup?.94:.885;
    const {shoulder,roofH}=emitCar(vertex,variant,id,.968+hash(id,3)*.07);
    clearRoof(footprint(shoulder),ground+roofH);
  }

  // Positions are the occupied angled bays visible in the spring survey.
  // Body styles and paint vary across the row; the traveled lanes stay open.
  const rows=[
    [-15,-31,[[20,1],[31,2],[47,5],[50.6,10],[54,4],[57,6],[60.9,5],[79.9,10],[83.4,4],[86.8,4],[102,5],[106,1],[109.5,0],[113,4],[116,2]]],
    [19.8,147,[[36.7,7],[43.9,2],[50,7],[65.9,9],[97,4],[105,2],[112,2],[118,7],[122,4],[126.4,0]]],
    [-1.3,28,[[40.6,7],[43.8,0],[46.8,2],[64.9,5],[72.4,0],[98.4,2],[104.2,7],[123.8,5],[127,2]]],
    [3.1,-152,[[35.1,2],[62.7,10],[80.5,4],[86.4,1]]],
    [14.3,137,[[164.2,1],[168.1,2],[172.6,4],[176.3,1],[217,2],[220.5,7],[224.2,2],[230.7,0],[233.9,5],[239.2,4],[253.9,0],[257.5,6],[261.4,2],[265.3,4],[270.3,7],[273.4,1],[321.3,2],[332.2,7],[344,0],[347.8,0],[351.4,2]]],
    [-11.6,-42,[[170.7,6],[179.7,10],[186.4,1],[228.4,1],[267,2],[274.2,4]]]
  ];
  let n=0;
  for(const [across,angle,vehicles] of rows)for(const [s,palette] of vehicles){
    const type=['sedan','suv','sedan','suv','van','sedan','pickup'][n++%7];
    const t=across+(s>90&&across>17?-2.4:0);
    car(t,s,angle+(hash(s,4)-.5)*5,type,palette);
  }

  // Occupied bays east of Main use the same vehicle and roof-clearance
  // routines as Main Street. Leave the last spaces by the crossing free.
  for(const [bay,id] of [[0,7],[2,4],[3,1],[4,7],[5,2],[7,5],[8,4],[9,0],[10,1],[11,2]]){
    const along=56.60+3.45*bay,across=6.52;
    car(23.13+along,142.37+across,117,bay%3?'sedan':'suv',id);
  }

  // Street furniture uses the same collision table as the building façades.
  function lathe(t,s,profile,sides,tints){
    const [x,z]=streetside(t,s),y=height(x,z)+.6;
    const ring=(r,h)=>Array.from({length:sides},(_,i)=>[x+r*Math.cos(i*2*Math.PI/sides),y+h,z+r*Math.sin(i*2*Math.PI/sides)]);
    for(let i=1;i<profile.length;i++){
      const lo=ring(...profile[i-1]),hi=ring(...profile[i]);
      for(let j=0;j<sides;j++){
        const next=(j+1)%sides;
        face('smooth',tints[Math.min(i-1,tints.length-1)],[lo[j],lo[next],hi[next],hi[j]]);
      }
    }
    return {x,z,y};
  }
  const globe=paint(0xe1e1ce),brass=paint(0x696555);
  for(const [t,s] of [[-20,12],[21.8,20],[-20.1,68],[20,80],[-17.1,126],[18.5,134],
                        [1,28],[.7,95],[1,143],[-13.6,181],[18.1,186],[-13.6,238],[17.3,247],
                        [-13.7,281],[16.4,285],[2,329],[1.9,397],[-10,449],[15,450],
                        [-39,-36],[16,-40],[-47,-12]]){
    const {x,z,y}=lathe(t,s,[[.27,0],[.27,.14],[.19,.22],[.16,.5],[.11,.62],[.08,4.36],
      [.16,4.45],[.18,4.58],[.21,4.64],[.28,4.74],[.32,4.92],[.30,5.09],[.22,5.23],
      [.11,5.29],[.07,5.32],[.01,5.39]],10,
      [iron,iron,iron,iron,iron,iron,brass,iron,globe,globe,globe,globe,globe,iron,iron]);
    clearRoof([[x-.26,z-.26],[x+.26,z-.26],[x+.26,z+.26],[x-.26,z+.26]],y+5.39);
  }
  for(const [t,s] of [[-20.1,36],[-20,55],[-19.5,78],[-18.8,101],[-18.6,114],[21.6,42],[21.6,59],[21.6,86],
                       [19.6,109],[19.5,121],[-14.7,178],[18.1,177],[-14.6,227],[17.3,227],[17.2,238],[-14.6,266],[17.4,267]]){
    const head=paint(0x626965),{x,z,y}=lathe(t,s,[[.09,0],[.08,.05],[.052,.12],[.052,1.04],[.14,1.09],[.13,1.43],[.085,1.5]],8,[iron,iron,iron,head,head,head]);
    clearRoof([[x-.14,z-.14],[x+.14,z-.14],[x+.14,z+.14],[x-.14,z+.14]],y+1.5);
  }

  function crosswalk(s,t0,t1){
    // Slightly cambered, warm brick crossing band, bound by two white bars.
    const colors=[0x965e53,0x98665b,0x987068,0x9a6b5e,0x96675c,0xa26e62].map(paint);
    const strip=(lo,hi,fill)=>{
      for(let t=t0;t<t1;t+=1.5){
        const r=Math.min(t+1.5,t1);
        face('linePaint',fill,[level(t,lo,.226),level(t,hi,.226),level(r,hi,.226),level(r,lo,.226)]);
      }
    };
    const white=paint(0xe0ded0);strip(s-1.47,s-1.28,white);strip(s+1.28,s+1.47,white);
    for(let row=0;row<8;row++){
      const start=s-1.275+row*.319;
      for(let t=t0-(row%2)*.31;t<t1;t+=.62){
        const l=Math.max(t,t0),r=Math.min(t+.614,t1);
        if(r<=l)continue;
        const ink=colors[Math.floor(hash(Math.floor((t+60)*40),row)*colors.length)];
        face('smooth',ink,[level(l,start,.212),level(l,start+.313,.212),level(r,start+.313,.212),level(r,start,.212)]);
      }
    }
    // White yield triangles precede pedestrian crossings on the right-hand approach.
    for(const side of [-1,1]){
      const ts=side===1?Math.max(3,t0):Math.min(-3,t1);
      const away=side*4.5;
      for(let j=0;j<4;j++){
        const t=ts+side*(.3+j*1.12);
        face('linePaint',white,[level(t-.32,s+away,.21),level(t+.32,s+away,.21),level(t,s+away+side*.89,.21)]);
      }
    }
  }
  crosswalk(157.2,-11.7,14.7);crosswalk(209.4,-11.6,14);crosswalk(251.6,-12,13.8);crosswalk(285.9,-12.3,14.1);


  // Boundaries, parking rows and park paths were traced on the state's six-inch survey.
  // The square's irregular contours use the same asphalt scan and scale as the Main Street strip.
  const squarePoint=([x,z],rise)=>[x,height(x,z)+rise,z];
  function groundPolygon(ring,material,tint,rise,tile=3.1){
    const verts=ring.map(p=>new T.Vector2(...p));
    const pending=T.ShapeUtils.triangulateShape(verts,[]).map(indices=>indices.map(i=>ring[i]));
    const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
    while(pending.length){
      const tri=pending.pop();
      const lengths=tri.map((p,i)=>distance(p,tri[(i+1)%3]));
      const i=lengths.indexOf(Math.max(...lengths));
      if(lengths[i]>4.6){
        const a=tri[i],b=tri[(i+1)%3],c=tri[(i+2)%3],mid=[(a[0]+b[0])/2,(a[1]+b[1])/2];
        pending.push([a,mid,c],[mid,b,c]);
      }else{
        const corners=tri.map(p=>squarePoint(p,rise));
        face(material,tint,corners,corners.map(material==='asphalt'?asphaltUV:([x,y,z])=>[x/tile,z/tile]));
      }
    }
  }
  function ribbon(path,width,material,tint,rise,tile=2.9){
    const normals=path.slice(1).map(([x,z],i)=>{
      const a=x-path[i][0],b=z-path[i][1],d=Math.hypot(a,b);
      return [-b/d,a/d];
    });
    const edges=path.map(([x,z],i)=>{
      const a=normals[Math.max(0,i-1)],b=normals[Math.min(normals.length-1,i)];
      const size=width*.5/(1+a[0]*b[0]+a[1]*b[1]),vx=(a[0]+b[0])*size,vz=(a[1]+b[1])*size;
      return [[x-vx,z-vz],[x+vx,z+vz]];
    });
    for(let i=1;i<edges.length;i++)groundPolygon([...edges[i-1],edges[i][1],edges[i][0]],material,tint,rise,tile);
  }
  const squareRoad=[[1790,4270],[1801.4,4270],[1845,4343.2],[1848.6,4349],[1852.4,4349.6],[1882.6,4343.2],[1888.4,4341.8],[1891.4,4344.6],[1895.8,4343.8],[1899.4,4340.2],[1919.8,4336.4],[1924.4,4340.4],[1928.4,4339],[1931.8,4332.4],[1942.8,4270],[1961.2,4270],[1950.4,4337],[1940.6,4353.6],[1938.8,4371.8],[1934.4,4389],[1927.8,4401.6],[1928.8,4406.8],[1933.8,4409.6],[1989.8,4397.4],[1989.8,4405.6],[1934,4419.2],[1933.6,4423.4],[1889.6,4434],[1876.4,4427.4],[1780,4439.6],[1780,4433],[1857.8,4411.2],[1859.2,4406.8],[1852.4,4395],[1846.8,4381.8],[1841.2,4370.2],[1839.8,4365],[1838,4360.4],[1828.6,4350.4]];
  groundPolygon(squareRoad,'asphalt',roadColor,.467);
  const squareWalks=[
    [[1780,4433.2],[1858.2,4411.6],[1859.2,4407.2],[1853.2,4393],[1845,4375],[1840.8,4365.8],[1839.4,4361.2],[1837.2,4357.8],[1834.6,4361.6],[1837.2,4368.8],[1843.2,4387],[1848.2,4400.6],[1852,4412.6],[1780,4429.4]],
    [[1790.2,4270],[1828.8,4349],[1830.8,4352.8],[1836.2,4361],[1839.2,4364.4],[1835.4,4353],[1832.8,4347.4],[1795.4,4270]],
    [[1800.8,4270],[1844.8,4343.2],[1849,4349.2],[1851.8,4350],[1855.8,4349.8],[1882.8,4343.6],[1888,4342.6],[1891,4345],[1895.4,4344],[1899,4340.6],[1919.6,4336.8],[1924.2,4340.6],[1928,4339.2],[1931.4,4332.2],[1943.2,4270],[1939,4270],[1928.2,4330.4],[1924,4333.2],[1919.4,4334],[1899,4336.8],[1890.2,4338.8],[1882,4339.6],[1868.2,4342.6],[1850.4,4345.8],[1845.8,4338.4],[1805.2,4270]],
    [[1961,4270],[1950.8,4337.2],[1942.4,4348],[1939.8,4353.8],[1938.4,4372.4],[1934.6,4388.8],[1928,4401.6],[1929,4406.6],[1933.4,4410],[1989.8,4397.8],[1989.8,4393.8],[1939.2,4405.4],[1935.6,4403.8],[1936,4395.4],[1940.8,4370.6],[1945,4349.6],[1953.4,4337.8],[1964.6,4270]]
  ];
  for(const ring of squareWalks)groundPolygon(ring,'walk',concreteTint,.619);
  const westCurb=[[1841.2,4369.6],[1845.4,4380],[1849,4388],[1852.8,4397.6],[1858,4408]];
  ribbon(westCurb,.23,'smooth',curbstone,.627);
  const northCurb=[[1850,4350.2],[1855.6,4350.8],[1882.6,4344.4],[1888,4343],[1891.4,4345.2],[1895,4345],[1899,4341.4],[1918.2,4337.4]];
  ribbon(northCurb,.22,'smooth',curbstone,.628);
  const eastCurb=[[1940.6,4353.4],[1938.4,4371.6],[1934.8,4387.8],[1928.4,4401.2],[1928.8,4406]];
  ribbon(eastCurb,.24,'smooth',curbstone,.626);

  const parkOutline=[[1864.4,4365.8],[1866.2,4361.6],[1869.4,4358.6],[1873.2,4356],[1878.4,4353.8],[1891,4351],[1900.4,4349.8],[1905,4351.2],[1909.2,4355.6],[1911,4360.6],[1913,4368],[1913.8,4374],[1914,4382.4],[1913.4,4389.6],[1911.4,4395],[1909.4,4399.8],[1908.2,4404.8],[1905.2,4408.4],[1901.8,4410.2],[1896.8,4411.2],[1891.8,4410.6],[1887,4408.4],[1883.2,4405.6],[1878,4400.4],[1874,4394.6],[1870.6,4386.6],[1867.8,4379.4],[1865.8,4373]];
  groundPolygon(parkOutline,'grassMedian',paint(0xf2efc6),.627,4.8);
  ribbon([...parkOutline,parkOutline[0]],.29,'smooth',curbstone,.642);
  const pathTint=paint(0xcfcbb9);
  const parkPath=(pts,width)=>ribbon(pts,width,'walk',pathTint,.666,2.8);
  parkPath([[1894.4,4350.8],[1896,4359.6],[1896.2,4364.4],[1895.2,4370.8],[1893,4376.4],[1893.6,4380],[1894,4381]],2.5);
  parkPath([[1882.2,4371.8],[1886.2,4375.2],[1889.6,4377.2],[1893.2,4378.2],[1894.2,4381.4]],2.2);
  parkPath([[1894,4381.4],[1896.2,4386.8],[1898.4,4391],[1901.8,4393],[1910.6,4395.8]],2.55);
  parkPath([[1894.4,4383],[1892.6,4387.2],[1890.8,4391.6],[1888.2,4395.6],[1886.6,4400],[1884.6,4403.4]],2.1);
  const disc=(x,z,rx,rz)=>Array.from({length:28},(_,i)=>[x+rx*Math.cos(i*Math.PI/14),z+rz*Math.sin(i*Math.PI/14)]);
  groundPolygon(disc(1894.1,4381.3,4.65,4.55),'walk',pathTint,.684);
  groundPolygon(disc(1881.5,4371.5,4.28,4.05),'walk',pathTint,.68);
  groundPolygon(disc(1897.6,4399.5,6.8,6.45),'walk',pathTint,.682);
  groundPolygon(disc(1897.6,4399.5,5.35,4.98),'grassMedian',paint(0xc5b78d),.689);
  for(const island of [
    [[1852.6,4360],[1855.8,4360.4],[1862.2,4360.2],[1860.6,4364],[1858.8,4368.2],[1857.8,4367.8]],
    [[1921.8,4348],[1926,4350],[1928.2,4349.6],[1927,4353.2],[1924.8,4357.2],[1923.6,4355.8]],
    [[1870,4407.4],[1871.6,4410.2],[1874,4414],[1877.4,4417.6],[1875.8,4418.2],[1870.4,4419.2],[1869.6,4416]],
    [[1894.6,4411.8],[1898.4,4412.6],[1902,4411.8],[1905.4,4410.6],[1904.2,4412],[1900.8,4413.4],[1896.6,4414],[1895.2,4413.6]]
  ]){
    groundPolygon(island,'grassMedian',paint(0xe3e0bb),.625);
    ribbon([...island,island[0]],.26,'smooth',curbstone,.632);
  }
  function squareStripe(a,b,w=.12){ribbon([a,b],w,'linePaint',laneWhite,.505);}
  // Crossings at the park entrances bridge the two arcs of the rotary.
  for(const path of [
    [[1910.2,4395.6],[1927,4402.6]],[[1886.2,4403.2],[1876.2,4414.6]],[[1894.4,4350.6],[1892.8,4345]],[[1928.4,4339.2],[1937.6,4343.4]],[[1844,4357.8],[1849.8,4349.8]],
    [[1874.6,4420],[1880.2,4430.4]],[[1891.4,4431.6],[1923.6,4424.2]],[[1932.4,4410.2],[1932.2,4419.6]]
  ]){
    ribbon(path,2.55,'smooth',paint(0xd9d5c7),.509);
    ribbon(path,2.15,'masonry',paint(0xb27d68),.518,1.1);
  }
  const sideBays=[
    [[[1846,4370.6],[1857.8,4399.6]],12,-7.9,8.4],
    [[[1857.6,4349.8],[1882.2,4344]],8,7.4,6.5],
    [[[1901.6,4340.8],[1917.8,4337.4]],5,7.3,6.7],
    [[[1939,4361.2],[1931.8,4392.4]],10,-6.9,4.0]
  ];
  for(const [path,count,bt,bs] of sideBays){
    const [[ax,az],[bx,bz]]=path;
    for(let i=0;i<count;i++){
      const u=i/(count-1),x=ax+(bx-ax)*u,z=az+(bz-az)*u;
      squareStripe([x,z],[x+bt*.53,z+bs*.53],.095);
    }
  }
  function squareCar([x,z],angle,type,id){
    const a=x-1903.5,b=z-4421.5;
    car(a*dz-b*dx,a*dx+b*dz,angle+Math.atan2(dx,dz)*180/Math.PI,type,id);
  }
  const plazaCars=[
    [[[1846.2,4371.2],[1848.4,4377.6],[1850.8,4383],[1853,4387.8],[1855.2,4392.4],[1857.2,4397.2]],133],
    [[[1860,4350.4],[1863.2,4349.4],[1867.2,4348.4],[1870.2,4348],[1874.2,4346.6],[1878.8,4346]],-124],
    [[[1901,4342.8],[1904.4,4342.2],[1909.2,4341],[1914.2,4341]],-126],
    [[[1936.2,4365.8],[1935,4372.8],[1933.6,4379.2],[1932.6,4387.2],[1931.2,4392]],-11],
    [[[1826.4,4336],[1828.8,4341.2],[1842.2,4353.2]],-119]
  ];
  for(const [locations,angle] of plazaCars)for(const location of locations){
    const index=n++;
    squareCar(location,angle,['sedan','suv','sedan','van','suv'][index%5],[2,0,1,6,9,4,3,7,10,1][index%10]);
  }
  emitCar.finish?.(scene,'Keene parked cars');
  function bench(x,z,angle,rise=.675){
    const cs=Math.cos(angle),sn=Math.sin(angle),py=height(x,z)+rise;
    const point=(a,b,h)=>[x+cs*a-sn*b,py+h,z+sn*a+cs*b];
    function timber(l,r,f,b,lo,hi,tint){
      const bot=[[l,f],[r,f],[r,b],[l,b]].map(([i,j])=>point(i,j,lo));
      const top=[[l,f],[r,f],[r,b],[l,b]].map(([i,j])=>point(i,j,hi));
      face('smooth',tint,top);
      for(let i=0;i<4;i++){const j=(i+1)%4;face('smooth',tint,[bot[i],bot[j],top[j],top[i]]);}
    }
    for(let i=0;i<4;i++)timber(-.89,.89,-.23+i*.117,-.12+i*.117,.41,.46,paint(i%2?0x896c47:0x785b3e));
    for(let i=0;i<3;i++)timber(-.89,.89,.19,.236,.53+i*.134,.63+i*.134,paint(i%2?0x8d6b46:0x765a40));
    for(const pos of [-.64,.64]){
      timber(pos-.03,pos+.03,-.19,-.12,.01,.41,iron);
      timber(pos-.03,pos+.03,.16,.22,.01,.86,iron);
    }
    clearRoof(footprint([point(-.89,-.23,0),point(.89,-.23,0),point(.89,.23,0),point(-.89,.23,0)]),py+.9);
  }
  for(const [x,z,angle] of [[1893.0,4376.5,-.45],[1898.8,4382.1,1.3],[1895.4,4388.8,-.5],[1903,4402.1,-.64],[1894.6,4405.4,.4],[1885.6,4372.0,-.75]])bench(x,z,angle);

  // Planters, benches, litter bins and parking signs line Main Street's wide
  // walks. Crossings, curb trees and lamp posts keep their own space.
  function box(t,s,w,d,lo,hi,tint){
    const at=(h)=>[[-w,-d],[w,-d],[w,d],[-w,d]].map(([a,b])=>level(t+a,s+b,.30+h));
    const a=at(lo),b=at(hi);
    face('smooth',tint,b);
    for(let i=0;i<4;i++){const j=(i+1)%4;face('smooth',tint,[a[i],a[j],b[j],b[i]]);}
  }
  function post(t,s,rad,lo,hi,tint){
    const ring=h=>Array.from({length:10},(_,i)=>level(t+rad*Math.cos(i*Math.PI/5),s+rad*Math.sin(i*Math.PI/5),.30+h));
    const a=ring(lo),b=ring(hi);
    for(let i=0;i<10;i++){
      const j=(i+1)%10;face('smooth',tint,[a[i],a[j],b[j],b[i]]);
      face('smooth',tint,[b[i],b[j],level(t,s,.30+hi)]);
    }
  }
  function planter(t,s,seed){
    post(t,s,.36,.30,.62,granite);post(t,s,.45,.62,.86,paint(0xaaa69a));post(t,s,.38,.86,.865,paint(0x3b2f24));
    const greens=[0x35492a,0x4a6033,0x2d3f24,0x5b6e38].map(paint);
    const bloom=paint([0x9a2f36,0xc4a23a,0x6d4a80,0xd7d2c4][Math.floor(hash(seed,3)*4)]);
    for(let i=0;i<150;i++){
      const a=hash(seed,i)*6.283,r=Math.sqrt(hash(seed+9,i))*.42,h=.88+(1-r*r*4.4)*.34*hash(seed+4,i);
      const corner=k=>level(t+r*Math.cos(a)+(hash(i,k+seed)-.5)*.17,s+r*Math.sin(a)+(hash(i+7,k+seed)-.5)*.17,
        .30+h+(hash(i+13,k)-.5)*.09);
      face('smooth',hash(seed,i+400)>.84?bloom:greens[i%4],[corner(0),corner(1),corner(2)]);
    }
  }
  const curbAt=(s,side)=>{
    const row=roadway.find(([a,b])=>s>=a&&s<b)||roadway[roadway.length-1];
    return row[side<0?2:3];
  };
  const along=Math.atan2(dz,dx),treeRows=[7,13,36,49,72,78,95,107,122,132,142,152,162,166,188,193,213,216,240,242,263,273,281,285];
  for(const side of [-1,1])for(const [i,s] of [24,43,63,88,116,146,176,201,228,256,292,321,361,404,448].entries()){
    if(breaks.some(([a,b,k])=>(k==='both'||k===(side<0?'west':'east'))&&s>a-3&&s<b+9))continue;
    if(treeRows.some(v=>Math.abs(v-s)<2))continue;
    const curb=curbAt(s,side),seed=i*2+(side<0?0:41);
    const clear=(t,z,r)=>clearRoof(footprint([level(t-r,z-r,0),level(t+r,z-r,0),level(t+r,z+r,0),level(t-r,z+r,0)]),level(t,z,1.4)[1]);
    planter(curb+side*1.05,s,seed);clear(curb+side*1.05,s,.45);
    const [bx,bz]=streetside(curb+side*1.55,s+2.6);
    bench(bx,bz,side<0?along:along+Math.PI,.615);
    if(i%2===0){
      const t=curb+side*1.0;
      post(t,s+4.4,.27,.31,1.18,paint(0x26332b));post(t,s+4.4,.30,1.18,1.27,iron);clear(t,s+4.4,.3);
    }else{
      // A parking sign on its post, faced along the street.
      const t=curb+side*.45;
      post(t,s+5.6,.035,.31,2.45,paint(0x7e8383));
      box(t,s+5.6,.23,.018,1.93,2.53,paint(0xd9d9d0));box(t,s+5.6,.19,.022,2.29,2.47,paint(i%4===1?0x2f6b48:0x9b2f2a));
      box(t,s+5.6,.15,.022,2.05,2.11,paint(0x394048));clear(t,s+5.6,.25);
    }
  }

  // Crown centers with coarse aerial detections already present are skipped.
  const existing=data.trees;
  const rowsOfTrees=[
    [-20.5,[7,36,72,95,122,142]], [20.5,[13,49,78,107,132,152]],
    [-14.6,[166,193,216,240,263,281]], [15.7,[162,188,213,242,273,285]],
    [-12.5,[310,330,344,375,392,412,435]], [16.2,[309,336,351,376,393,417,436]]
  ];
  const additions=[];
  for(const [t,positions] of rowsOfTrees)for(const s of positions){
    const [x,z]=streetside(t,s);
    if(existing.some(([a,b,h,w])=>Math.hypot(a-x,b-z)<Math.max(4.1,w*.48)))continue;
    const seed=hash(s,Math.round(t)),width=4.2+2.9*seed;
    additions.push([x,z,7.0+seed*3.4,width,seed]);
  }
  window.keeneCurbTrees=additions;
};

// Main Street's shade trees are built limb by limb. The pictured crowns and close
// specimens used elsewhere read as solid dark shapes from the air over town.
(()=>{
const length=Math.hypot(.152,.98838),dx=.152/length,dz=.98838/length;
window.keeneStreetTree=(x,z)=>{
  const a=x-1903.5,b=z-4421.5,along=dx*a+dz*b,across=dz*a-dx*b;
  return Math.abs(across)<32&&along>-60&&along<470;
};
// Habits, each built 13 m tall and about 9 m across: crown base and widest
// place as fractions, radius and clump count, and the leaf card's tile.
const HABITS=[
  {base:.27,mid:.40,radius:4.5,clumps:44,tile:0},
  {base:.30,mid:.52,radius:4.8,clumps:48,tile:1},
  {base:.24,mid:.46,radius:3.5,clumps:36,tile:1},
  {base:.33,mid:.74,radius:4.8,clumps:36,tile:3},
  {base:.34,mid:.50,radius:4.0,clumps:30,tile:0}
];
// The cards' picture: a shoot set with some 200 separate maple, beech or birch
// leaves, so that each is about 10 cm long on a card about a metre across.
// Mip levels keep the share of covered texels, so that a far crown stays a fine
// broken texture instead of closing into solid leaf-shaped plates.
function leafSprays(T){
  const S=256,W=S*2,CUT=.4;
  // Mean stored colour of the woods' own pictured sprays, tile for tile.
  const KINDS=[
    {rgb:[71,98,15],r:.051,lobed:true},
    {rgb:[84,116,27],r:.047,lobed:false,width:.72},
    {rgb:[128,85,22],r:.051,lobed:true},
    {rgb:[124,138,22],r:.043,lobed:false,width:.80}];
  const ink=new Float32Array(W*W*4),cover=[];
  KINDS.forEach((kind,tile)=>{
    let state=977+tile*7919;
    const random=()=>{state=state+0x6D2B79F5|0;let t=Math.imul(state^state>>>15,1|state);
      t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
    const x0=(tile%2)*S,y0=(1-Math.floor(tile/2))*S;
    const span=(lo,hi)=>[Math.max(0,Math.floor(lo)),Math.min(S-1,Math.ceil(hi))];
    const paint=(x,y,a,r,g,b)=>{
      const n=((y0+y)*W+x0+x)*4,keep=1-a;
      ink[n]=r*a+ink[n]*keep;ink[n+1]=g*a+ink[n+1]*keep;ink[n+2]=b*a+ink[n+2]*keep;ink[n+3]=a+ink[n+3]*keep;
    };
    const twig=(a,b,width)=>{
      const ax=a[0]*S,ay=a[1]*S,ux=b[0]*S-ax,uy=b[1]*S-ay,long=ux*ux+uy*uy||1;
      const [l,r]=span(Math.min(ax,ax+ux)-width,Math.max(ax,ax+ux)+width);
      const [d,u]=span(Math.min(ay,ay+uy)-width,Math.max(ay,ay+uy)+width);
      for(let y=d;y<=u;y++)for(let x=l;x<=r;x++){
        const t=Math.max(0,Math.min(1,((x+.5-ax)*ux+(y+.5-ay)*uy)/long));
        const alpha=Math.min(1,width*(1-.5*t)*.5+.5-Math.sqrt((x+.5-ax-ux*t)**2+(y+.5-ay-uy*t)**2));
        if(alpha>0)paint(x,y,alpha,62,50,34);
      }
    };
    // A leading shoot and side shoots, each set with leaves on both sides.
    const foot=[.5,.02],head=[.5+(random()-.5)*.1,.60],leaves=[];
    twig(foot,head,4.5);
    for(let k=0;k<11;k++){
      const up=k===10?1:.04+.84*k/10,side=k%2?1:-1;
      const from=[foot[0]+(head[0]-foot[0])*up,foot[1]+(head[1]-foot[1])*up];
      const aim=k===10?(random()-.5)*.6:side*(.75+.75*random())*(1-.3*up);
      const long=k===10?.34:(.31+.21*random())*(1-.2*Math.abs(up-.5));
      const to=[Math.max(.09,Math.min(.91,from[0]+Math.sin(aim)*long)),Math.max(.09,Math.min(.91,from[1]+Math.cos(aim)*long))];
      twig(from,to,2.8);
      const run=Math.atan2(to[0]-from[0],to[1]-from[1]);
      for(let t=.14;t<=1.06;t+=.093)for(const hand of [-1,1]){
        const out=hand*(.030+.040*random());
        leaves.push({
          x:from[0]+(to[0]-from[0])*t+Math.cos(run)*out+(random()-.5)*.03,
          y:from[1]+(to[1]-from[1])*t-Math.sin(run)*out+(random()-.5)*.03,
          turn:run+hand*(.4+.9*random()),r:kind.r*(.74+.46*random()),
          // Leaves lie tipped to the card, so most are seen somewhat narrowed.
          flat:.55+.45*random(),lit:random(),order:random()});
      }
    }
    leaves.sort((a,b)=>a.order-b.order);
    leaves.forEach((leaf,n)=>{
      const R=leaf.r*S,cx=Math.max(.04,Math.min(.96,leaf.x))*S,cy=Math.max(.04,Math.min(.96,leaf.y))*S;
      const ca=Math.cos(leaf.turn),sa=Math.sin(leaf.turn);
      // Few leaves face the sun squarely; the deeper ones sit in shade.
      const light=(.52+1.15*leaf.lit*leaf.lit)*(.80+.34*n/leaves.length);
      const warm=1+.20*Math.max(-.6,light-1);
      const [l,r]=span(cx-R-1,cx+R+1),[d,u]=span(cy-R-1,cy+R+1);
      for(let y=d;y<=u;y++)for(let x=l;x<=r;x++){
        const dx=x+.5-cx,dy=y+.5-cy;
        const along=(dx*sa+dy*ca)/R,across=(dx*ca-dy*sa)/(R*leaf.flat);
        if(along*along+across*across>1.6)continue;
        let inside;
        if(kind.lobed){
          // |cos(2.5a)| through the fifth Chebyshev polynomial: five lobes.
          const d=Math.sqrt(along*along+across*across),u=d>0?along/d:1,u2=u*u;
          const lobe=Math.sqrt(Math.max(0,.5+.5*u*(5+u2*(16*u2-20))));
          inside=.44+.56*lobe*Math.sqrt(lobe)-d;
        }else{const wide=across/(kind.width*(1-.34*Math.max(0,along)));inside=1-Math.sqrt(along*along+wide*wide);}
        const alpha=Math.min(1,inside*R*leaf.flat+.5);
        if(alpha<=0)continue;
        // A pale midrib, and one half folded a little away from the light.
        const tone=light*(Math.abs(across)<.08?1.16:across>0?.88:1.05);
        paint(x,y,alpha,kind.rgb[0]*tone*warm,kind.rgb[1]*tone,kind.rgb[2]*tone);
      }
    });
    let filled=0;
    for(let y=0;y<S;y++)for(let x=0;x<S;x++)if(ink[((y0+y)*W+x0+x)*4+3]>=CUT)filled++;
    cover.push(filled/(S*S));
  });
  const levels=[];
  for(let from=ink,size=W;;size>>=1){
    const data=new Uint8Array(size*size*4);
    const tiles=size>1?4:1,side=size>1?size/2:1;
    for(let tile=0;tile<tiles;tile++){
      const x0=size>1?(tile%2)*side:0,y0=size>1?(1-Math.floor(tile/2))*side:0;
      let gain=1;
      if(size>1&&size<W){
        const alphas=new Float32Array(side*side);
        for(let y=0;y<side;y++)for(let x=0;x<side;x++)alphas[y*side+x]=from[((y0+y)*size+x0+x)*4+3];
        alphas.sort();
        const at=alphas[Math.max(0,Math.min(alphas.length-1,Math.round((1-cover[tile])*alphas.length)))];
        gain=Math.max(1,Math.min(5,CUT/Math.max(.001,at)));
      }
      const mean=KINDS[tile].rgb;
      for(let y=0;y<side;y++)for(let x=0;x<side;x++){
        const n=((y0+y)*size+x0+x)*4,a=from[n+3];
        // Clear texels keep a leaf colour, so filtered edges do not darken.
        for(let c=0;c<3;c++)data[n+c]=Math.min(255,a>.001?from[n+c]/a:mean[c]);
        data[n+3]=Math.min(255,a*gain*255);
      }
    }
    // The last level serves crowns too small to resolve; they must not vanish.
    if(size===1)data[3]=110;
    levels.push({data,width:size,height:size});
    if(size===1)break;
    const half=size/2,next=new Float32Array(half*half*4);
    for(let y=0;y<half;y++)for(let x=0;x<half;x++)for(let c=0;c<4;c++){
      const a=(2*y*size+2*x)*4+c,b=a+size*4;
      next[(y*half+x)*4+c]=(from[a]+from[a+4]+from[b]+from[b+4])/4;
    }
    from=next;
  }
  const texture=new T.DataTexture(levels[0].data,W,W);
  texture.mipmaps=levels;texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;
  texture.anisotropy=8;texture.needsUpdate=true;
  return texture;
}
function build(T,habit,seed){
  let state=seed>>>0;
  const random=()=>{state=state+0x6D2B79F5|0;let t=Math.imul(state^state>>>15,1|state);
    t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
  const V=(x,y,z)=>new T.Vector3(x,y,z),H=13,base=habit.base*H;
  const reach=y=>{
    const u=Math.max(0,Math.min(1,(y-base)/(H-base))),m=habit.mid;
    const v=u<m?(m-u)/m:(u-m)/(1-m);
    return habit.radius*Math.sqrt(Math.max(0,1-v*v*(u<m?.78:.97)));
  };
  // Leaf clumps keep their distance, so sky shows between them.
  const clumps=[],wobble=random()*6.28;
  for(let i=0;i<1500&&clumps.length<habit.clumps;i++){
    const y=base+.2+Math.pow(random(),.92)*(H-base-.6),angle=random()*6.2832;
    const lobe=1+.17*Math.sin(angle*3.+wobble+y*.9);
    const r=reach(y)*lobe*(random()<.80?.70+.30*random():.20+.45*random());
    const p=V(Math.cos(angle)*r,y,Math.sin(angle)*r);
    if(clumps.every(c=>c.p.distanceTo(p)>1.30))clumps.push({p,angle,size:.72+.52*random()});
  }
  const wood={position:[],normal:[],index:[]};
  const tube=(points,r0,r1,sides)=>{
    const first=wood.position.length/3;
    for(let i=0;i<points.length;i++){
      const p=points[i],run=points[Math.min(i+1,points.length-1)].clone().sub(points[Math.max(0,i-1)]).normalize();
      const side=V(0,0,0).crossVectors(run,Math.abs(run.y)<.9?V(0,1,0):V(1,0,0)).normalize();
      const up=V(0,0,0).crossVectors(side,run),r=r0+(r1-r0)*i/(points.length-1);
      for(let k=0;k<=sides;k++){
        const a=k/sides*6.2832,n=side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up,Math.sin(a));
        wood.position.push(p.x+n.x*r,p.y+n.y*r,p.z+n.z*r);wood.normal.push(n.x,n.y,n.z);
      }
    }
    for(let i=0;i<points.length-1;i++)for(let k=0;k<sides;k++){
      const a=first+i*(sides+1)+k,b=a+sides+1;
      wood.index.push(a,b,a+1,a+1,b,b+1);
    }
  };
  const curve=(a,c,b,n)=>Array.from({length:n+1},(_,i)=>{
    const t=i/n,s=1-t;return a.clone().multiplyScalar(s*s).addScaledVector(c,2*s*t).addScaledVector(b,t*t);
  });
  // A clear bole, a root flare, a leader and six limbs that fork to the clumps.
  const lean=V((random()-.5)*.5,0,(random()-.5)*.5),fork=base*(.80+.12*random());
  const crotch=V(lean.x*.6,fork,lean.z*.6);
  tube([V(0,-.15,0),V(lean.x*.2,fork*.5,lean.z*.2),crotch],.25,.19,9);
  tube([V(0,-.15,0),V(0,.85,0)],.42,.19,9);
  const tip=V(lean.x*1.6,base+(H-base)*.80,lean.z*1.6);
  const leader=curve(crotch,V(lean.x*.4,(fork+tip.y)*.55,lean.z*1.8),tip,6);
  tube(leader,.17,.035,6);
  const sectors=Array.from({length:6},()=>[]),crown=[];
  for(const c of clumps){
    if(c.p.y>base+(H-base)*.70||Math.hypot(c.p.x,c.p.z)<1.1)crown.push(c);
    else sectors[Math.floor((c.angle/6.2832)*6)%6].push(c);
  }
  const twig=(limb,c,from)=>{
    let best=limb[from],score=1e9;
    for(let i=from;i<limb.length;i++){
      const d=limb[i].distanceTo(c.p)+Math.max(0,limb[i].y-c.p.y+.4)*1.5;
      if(d<score){score=d;best=limb[i];}
    }
    const knee=best.clone().lerp(c.p,.45);knee.y+=.3;
    tube(curve(best,knee,c.p,3),.055,.014,4);
  };
  for(const group of sectors){
    if(!group.length)continue;
    const mid=group.reduce((s,c)=>s.add(c.p),V(0,0,0)).divideScalar(group.length);
    const start=crotch.clone();start.y=fork-.35+random()*1.1;
    const end=V(mid.x*.90,mid.y+.15,mid.z*.90);
    const limb=curve(start,V(mid.x*.30,start.y+(end.y-start.y)*.85+.5,mid.z*.30),end,6);
    tube(limb,.135,.035,6);
    for(const c of group)twig(limb,c,2);
  }
  for(const c of crown)twig(leader,c,2);
  // Leaf sprays: bent cards with the stalk towards the clump's heart.
  const leaf={position:[],normal:[],uv:[],color:[],index:[]};
  const heart=V(0,base+(H-base)*habit.mid,0),u0=(habit.tile%2)*.5,v0=(1-Math.floor(habit.tile/2))*.5;
  for(const c of clumps){
    const cards=Math.round(8*c.size),shade=.86+.28*random(),warm=random()-.5;
    for(let n=0;n<cards;n++){
      const away=V(random()-.5,(random()-.5)*.75,random()-.5).normalize();
      const at=c.p.clone().addScaledVector(away,c.size*(.18+.62*random()));
      const axis=away.clone().add(V(random()-.5,random()-.75,random()-.5).multiplyScalar(.9)).normalize();
      const side=V(random()-.5,random()-.5,random()-.5).cross(axis).normalize();
      const face=V(0,0,0).crossVectors(side,axis).normalize();
      if(face.y<0)face.negate();
      const size=.82+.42*random();
      // Lit as a rounded mass: from the crown's middle, then the clump's.
      const out=at.clone().sub(heart);out.y*=.75;
      const normal=out.normalize().multiplyScalar(.75).add(at.clone().sub(c.p).multiplyScalar(.65)).add(V(0,.35,0)).normalize();
      const depth=Math.hypot(at.x/habit.radius,(at.y-heart.y)/((H-base)*.55),at.z/habit.radius);
      const open=(.58+.46*T.MathUtils.smoothstep(depth,.25,1.))*(.82+.22*T.MathUtils.clamp((at.y-base)/(H-base),0,1))*shade;
      const first=leaf.position.length/3;
      for(let j=0;j<3;j++)for(let i=0;i<2;i++){
        const p=at.clone().addScaledVector(axis,(j/2-.45)*size).addScaledVector(side,(i-.5)*size)
          .addScaledVector(face,j===1?.11*size:0);
        leaf.position.push(p.x,p.y,p.z);leaf.normal.push(normal.x,normal.y,normal.z);
        leaf.uv.push(u0+.005+.49*i,v0+.005+.49*j/2);
        leaf.color.push(open*(1+.14*warm),open,open*(1-.12*warm));
      }
      for(let j=0;j<2;j++){const a=first+j*2;leaf.index.push(a,a+1,a+3,a,a+3,a+2);}
    }
  }
  // Where the crown tops out over each half-metre square, for flying and
  // perching. Small sky gaps are closed; the outline is not widened.
  const side=28,raw=new Float32Array(side*side).fill(-1);
  for(const {position} of [wood,leaf])for(let i=0;i<position.length;i+=3){
    const u=Math.floor(position[i]*2+side/2),v=Math.floor(position[i+2]*2+side/2);
    if(u>=0&&v>=0&&u<side&&v<side)raw[v*side+u]=Math.max(raw[v*side+u],position[i+1]);
  }
  const spread3=(from,pick,edge)=>Float32Array.from(from,(_,n)=>{
    const u=n%side,v=(n-u)/side;let out=from[n];
    for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++)
      out=pick(out,u+a>=0&&v+b>=0&&u+a<side&&v+b<side?from[(v+b)*side+u+a]:edge);
    return out;
  });
  const cover=spread3(spread3(raw,Math.max,-1),Math.min,-1).map((y,n)=>Math.max(y,raw[n]));
  const make=data=>{
    const g=new T.BufferGeometry();
    for(const [name,size] of [['position',3],['normal',3],['uv',2],['color',3]])
      if(data[name])g.setAttribute(name,new T.Float32BufferAttribute(data[name],size));
    g.setIndex(data.index);g.computeBoundingSphere();return g;
  };
  const axis=[V(0,0,0),V(lean.x*.2,fork*.5,lean.z*.2),...leader];
  return {wood:make(wood),leaf:make(leaf),cover,side,axis};
}
// The drawn tree in world terms: its crown top, its width and its leader.
function crownShape(form,tree,frame){
  const turn=frame.rotation.y,c=Math.cos(turn),s=Math.sin(turn),at=frame.position.clone(),size=frame.scale.clone();
  const {cover,side,axis}=form;
  const top=(x,z)=>{
    const a=x-at.x,b=z-at.z,u=Math.floor((a*c-b*s)/size.x*2+side/2),v=Math.floor((a*s+b*c)/size.z*2+side/2);
    if(u<0||v<0||u>=side||v>=side)return -Infinity;
    const y=cover[v*side+u];return y<0?-Infinity:at.y+y*size.y;
  };
  return {top,
    level:seed=>at.y-tree.y+13*size.y*(.58+.10*seed),
    // How far the crown still stands above a given height, going one way.
    reach(x,z,dx,dz,above){
      let far=0;
      for(let d=.25;d<10;d+=.25)if(top(x+dx*d,z+dz*d)>above)far=d;
      return far;
    },
    stem(height){
      const y=(height-at.y)/size.y;let i=1;
      while(i<axis.length-1&&axis[i].y<y)i++;
      const a=axis[i-1],b=axis[i],t=Math.max(0,Math.min(1,(y-a.y)/Math.max(.001,b.y-a.y)));
      const lx=(a.x+(b.x-a.x)*t)*size.x,lz=(a.z+(b.z-a.z)*t)*size.z;
      return [at.x+lx*c+lz*s,at.z-lx*s+lz*c];
    }};
}

window.addKeeneStreetTrees=function addKeeneStreetTrees(T,scene,trees,{sun,clock}){
  const wind=window.getCanopyWind(T,scene),uniforms={...wind.uniforms,treeClock:clock,treeSun:{value:sun}};
  // Read as stored bytes, like the pictured sprays whose colours they take.
  const sprays=leafSprays(T);
  const sway=(shader,leafy)=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader=wind.glsl+'\nuniform float treeClock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      {
        vec3 treeRoot=instanceMatrix[3].xyz;
        float treeTip=clamp(position.y/13.,0.,1.);
        vec2 treeFront=plantFront(treeRoot.xz),treeMotion=plantMotion(treeRoot.xz,treeFront,treeClock,.24);
        transformed.xz+=treeMotion*treeTip*treeTip*1.1;
        ${leafy?'transformed+=.03*sin(treeClock*4.6+position.x*7.+position.z*5.+treeRoot.x)*vec3(.5,1.,.5)*treeTip;':''}
      }`);
  };
  const bark=new T.MeshStandardMaterial({color:0x6a5e51,roughness:.96});
  bark.onBeforeCompile=shader=>{
    sway(shader,false);
    shader.vertexShader='varying vec3 barkAt;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nbarkAt=position;');
    shader.fragmentShader='varying vec3 barkAt;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      {
        float ridge=sin(atan(barkAt.z,barkAt.x)*23.+2.*sin(barkAt.y*3.1))*sin(barkAt.y*7.+sin(barkAt.x*31.));
        diffuseColor.rgb*=.86+.24*ridge+.10*sin(barkAt.y*1.7+barkAt.x*9.);
      }`);
  };
  bark.customProgramCacheKey=()=>'keene-street-bark-1';
  const foliage=new T.MeshLambertMaterial({map:sprays,vertexColors:true,side:T.DoubleSide,alphaTest:.4});
  foliage.onBeforeCompile=shader=>{
    sway(shader,true);
    shader.fragmentShader='uniform vec3 treeSun;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        {
          vec4 spray=texture2D(map,vMapUv);
          diffuseColor.rgb*=pow(spray.rgb,vec3(2.2));
          // Matched to the muted green of the distant woods in the same light.
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.2126,.7152,.0722))),.32)*vec3(.72,.85,.88);
          diffuseColor.a=spray.a;
          // A card seen on edge is a hard streak.
          vec3 sheet=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
          diffuseColor.a*=smoothstep(.06,.46,abs(dot(sheet,normalize(vViewPosition))))*.85+.15;
        }`)
      .replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
        // Both faces of a leaf belong to the same side of the crown.
        normal=normalize(vNormal);`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        {
          float through=pow(max(0.,dot(-normalize(vViewPosition),normalize(mat3(viewMatrix)*treeSun))),3.);
          totalEmissiveRadiance+=diffuseColor.rgb*vec3(.90,1.08,.78)*(.07+.42*through);
        }`);
  };
  foliage.customProgramCacheKey=()=>'keene-street-leaves-3';
  window.aerieLens?.material(bark);window.aerieLens?.material(foliage);
  // Dappled shade on the pavement, leaning away from the sun.
  const shade=new T.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-3,
    vertexShader:`varying vec2 spot,patch_;void main(){spot=position.xz;patch_=position.xz+instanceMatrix[3].xz*.173;
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 spot,patch_;
      float leafHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float leafNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(leafHash(i),leafHash(i+vec2(1.,0.)),f.x),mix(leafHash(i+vec2(0.,1.)),leafHash(i+1.),f.x),f.y);}
      void main(){
        float leaves=.62*leafNoise(patch_*6.)+.38*leafNoise(patch_*15.);
        // Sky cut off beneath the crown; the sun's own shadow is baked with the street's.
        float a=.30*(1.-smoothstep(.45,1.,length(spot)+.5*(leaves-.5)))*(.35+.65*smoothstep(.28,.66,leaves));
        if(a<.01)discard;
        gl_FragColor=vec4(.005,.007,.011,a);}`});
  const disc=new T.PlaneGeometry(2,2).rotateX(-Math.PI/2);
  const picks=trees.map(t=>{
    const n=Math.sin(t.x*12.9898+t.z*78.233)*43758.5453,r=n-Math.floor(n);
    // Short curb plantings are young or upright; grown trees take any habit.
    return {t,r,habit:t.height<11?(r<.5?4:2):Math.floor(r*4)};
  });
  const frame=new T.Object3D(),tint=new T.Color(),flat=new T.Vector3(sun.x,0,sun.z).normalize();
  const shadows=new T.InstancedMesh(disc,shade,picks.length);shadows.name='Main Street tree shade';
  picks.forEach(({t,r},i)=>{
    // Just above the raised walks, which sit 0.6 m over the ground model.
    frame.position.set(t.x-flat.x*t.width*.30,t.y+.63,t.z-flat.z*t.width*.30);
    frame.rotation.set(0,Math.atan2(-flat.z,flat.x),0);
    frame.scale.set(t.width*.86,1,t.width*.55);frame.updateMatrix();shadows.setMatrixAt(i,frame.matrix);
  });
  shadows.renderOrder=2;shadows.computeBoundingSphere();scene.add(shadows);
  HABITS.forEach((habit,k)=>{
    const mine=picks.filter(p=>p.habit===k);
    if(!mine.length)return;
    const form=build(T,habit,1907+k*131);
    const trunks=new T.InstancedMesh(form.wood,bark,mine.length),crowns=new T.InstancedMesh(form.leaf,foliage,mine.length);
    mine.forEach(({t,r},i)=>{
      const spread=t.width/(habit.radius*2)*(.92+.20*((r*7.13)%1));
      frame.position.set(t.x,t.y+.45,t.z);frame.rotation.set(0,r*37.,0);
      frame.scale.set(spread,t.height/13*(.93+.13*((r*3.71)%1)),spread*(.9+.2*((r*11.3)%1)));
      frame.updateMatrix();trunks.setMatrixAt(i,frame.matrix);crowns.setMatrixAt(i,frame.matrix);
      t.streetCrown=crownShape(form,t,frame);
      const h=(r*5.77)%1;
      crowns.setColorAt(i,tint.setRGB(.91+.18*h,.97+.09*((r*9.1)%1),.90+.18*((r*13.7)%1)));
    });
    for(const [mesh,label] of [[trunks,'wood'],[crowns,'leaves']]){
      // Culled as a group when the street is out of view; the margin covers wind.
      mesh.computeBoundingSphere();mesh.boundingSphere.radius+=2;
      mesh.name='Main Street trees · '+label;scene.add(mesh);
    }
  });
};
})();
