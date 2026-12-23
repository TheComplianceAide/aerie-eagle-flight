// Vehicle shells in metre coordinates, shared by streets, docks and visitor sites.
// A body is a loft of rounded cross sections along the car. Sites that pass a
// parent group get instanced cars with near and far detail and a contact shade;
// others receive the faces and batch them on their own grade.
(()=>{
const COLOURS=[0x1d2b47,0xd5d7d5,0x17191d,0x9ba1a6,0xc6c8c5,0x5a1a1f,0x565b61,0xaab0b4,0x202227,0x27364f,0x6b6f74];
// Fractions of length are measured from the middle, positive towards the nose.
// top: [x, height, half width]
const STYLES={
  sedan:{length:4.55,width:.885,height:1.46,wheel:.315,sill:.21,belt:.93,axles:[.31,-.29],
    top:[[-.5,.80,.80],[-.485,.98,.90],[-.44,1.05,.97],[-.31,1.08,1],[-.17,1.40,1],[-.09,1.46,1],[-.01,1.46,1],[.06,1.37,1],[.225,.97,1],[.33,.88,.99],[.43,.81,.95],[.48,.73,.88],[.495,.69,.83],[.5,.60,.72]],
    cowl:.225,front:.045,rear:-.17,deck:-.31,glass:[-.245,.205],pillars:[-.035],seams:[.175,-.035,-.235]},
  suv:{length:4.54,width:.94,height:1.68,wheel:.36,sill:.29,belt:1.08,axles:[.305,-.295],
    top:[[-.5,1.03,.92],[-.49,1.14,.95],[-.43,1.58,.98],[-.36,1.66,1],[-.14,1.68,1],[-.02,1.68,1],[.07,1.63,1],[.22,1.12,1],[.34,1.04,.99],[.44,.97,.95],[.485,.90,.90],[.496,.83,.84],[.5,.73,.75]],
    cowl:.22,front:.07,rear:-.39,deck:-.495,glass:[-.415,.20],pillars:[-.04,-.27],seams:[.175,-.04,-.265]},
  van:{length:4.9,width:.94,height:1.88,wheel:.345,sill:.27,belt:1.10,axles:[.325,-.29],
    top:[[-.5,1.05,.92],[-.492,1.30,.95],[-.45,1.79,.98],[-.36,1.86,1],[-.10,1.88,1],[.02,1.88,1],[.11,1.80,1],[.30,1.13,1],[.39,1.02,.98],[.46,.90,.92],[.49,.82,.84],[.5,.68,.73]],
    cowl:.30,front:.11,rear:-.445,deck:-.495,glass:[-.43,.27],pillars:[-.02,-.25],seams:[.20,-.02,-.29]},
  pickup:{length:5,width:.94,height:1.68,wheel:.37,sill:.36,belt:1.10,axles:[.315,-.30],bed:-.115,
    top:[[-.5,1.10,.95],[-.116,1.10,.99],[-.108,1.62,.99],[-.07,1.68,1],[.02,1.68,1],[.085,1.62,1],[.20,1.14,1],[.34,1.08,1],[.45,1.02,.96],[.49,.96,.91],[.497,.89,.86],[.5,.76,.80]],
    cowl:.20,front:.08,rear:-.09,deck:-.108,glass:[-.085,.18],pillars:[-.04],seams:[.165,-.075]}
};
const PAINT=0,GLASS=1,TRIM=2,METAL=3,LAMP=4;
const HEX={tyre:0x0d0e10,trim:0x1b1d21,chrome:0xaeb4b9,rim:0x7d8389,lamp:0x93a0a8,tail:0x6e0d0c,amber:0xb8661a,plate:0xb4b7ae,glass:0x0b1015,gap:0x55575c};
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;

// detail: 0 far, 1 batched into a street mesh, 2 near instanced.
function shell(name,detail,size,crisp){
  const s=STYLES[name],L=size.len,w=size.w,H=size.roofH,k=H/(s.height+.024),R=s.wheel;
  const belt=s.belt*k,out=[];
  // Keene's shells take a curve through the section points and share normals
  // across the loft, so roof, bonnet and shoulders read as rolled panels.
  const fine_=crisp?2:1;
  const tri=(part,colour,a,b,c,normals)=>{
    const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
    const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
    if(x*x+y*y+z*z>3e-11)out.push({part,colour,points:[a,b,c],normals});
  };
  const quad=(part,colour,a,b,c,d,n)=>{tri(part,colour,a,b,c,n&&[n[0],n[1],n[2]]);tri(part,colour,a,c,d,n&&[n[0],n[2],n[3]]);};
  const lin=(u,i)=>{
    const t=s.top;
    if(crisp&&u>t[0][0]&&u<t[t.length-1][0]){
      let j=1;while(t[j][0]<u)j++;
      const slope=k=>(t[k][i]-t[k-1][i])/(t[k][0]-t[k-1][0]);
      const lean=k=>{
        if(k<=0||k>=t.length-1)return slope(k<=0?1:t.length-1);
        const a=slope(k),b=slope(k+1);return a*b<=0?0:2*a*b/(a+b);
      };
      const h=t[j][0]-t[j-1][0],q=(u-t[j-1][0])/h,q2=q*q,q3=q2*q;
      return (2*q3-3*q2+1)*t[j-1][i]+(q3-2*q2+q)*h*lean(j-1)+(-2*q3+3*q2)*t[j][i]+(q3-q2)*h*lean(j);
    }
    if(u<=t[0][0])return t[0][i];
    for(let j=1;j<t.length;j++)if(u<=t[j][0])return mix(t[j-1][i],t[j][i],(u-t[j-1][0])/(t[j][0]-t[j-1][0]));
    return t[t.length-1][i];
  };
  const peak=s.top.reduce((a,b)=>b[1]>a[1]?b:a)[0]+.004;
  function topAt(u){
    if(Math.abs(u-peak)<1e-6)return H;
    const d=detail&&Math.abs(u)<.47&&!(s.bed&&u<s.bed+.05)?.014:0;
    return Math.min(H,(lin(u-d,1)+2*lin(u,1)+lin(u+d,1))*.25*k*(H/k)/s.height);
  }
  const arch=x=>{
    let y=0;
    for(const a of s.axles){const d=x-a*L,r=R+.065;if(Math.abs(d)<r)y=Math.max(y,R+Math.sqrt(r*r-d*d));}
    return y;
  };
  function section(u,closed=false){
    const x=u*L,T=topAt(u),W=w*lin(u,2),B=Math.min(belt,T-.008);
    const S=s.sill+.09*clamp((Math.abs(x)-(L*.5-.32))/.32);
    const c=clamp((T-belt-.02)/.27),Wr=W*(.90-.16*clamp((T-.085-belt)/Math.max(.2,H-.085-belt)));
    const waist=Math.max(S+.30,B-.17),y4=crisp?Math.min(waist,B-.03):waist,y5=crisp?Math.max(y4+.012,B-.04):B-.04;
    const lower=[[0,S],[W*.80,S],[W*.955,S+.07],[W,S+.27],[W*.99,y4],[W*.952,y5]];
    const hood=crisp?[[W*.87,B],[W*.77,mix(B,T,.52)],[W*.62,Math.max(mix(B,T,.62),T-.036)],[W*.31,Math.max(mix(B,T,.82),T-.009)],[0,T]]:
      [[W*.86,B],[W*.74,mix(B,T,.55)],[W*.62,T-.006],[W*.30,T-.001],[0,T]];
    const cabin=crisp?[[W*.895,B+.012],[Wr,T-.10],[Wr*.86,T-.040],[Wr*.46,T-.010],[0,T]]:
      [[W*.895,B+.012],[Wr,T-.085],[Wr*.87,T-.022],[Wr*.46,T-.003],[0,T]];
    let upper=hood.map((h,i)=>[mix(h[0],cabin[i][0],c),mix(h[1],cabin[i][1],c)]);
    // The load box is open; its ends close into the tailgate and cab.
    if(s.bed&&u<s.bed&&!closed)upper=[[W*.93,B],[W*.84,B],[W*.81,B-.36],[W*.4,B-.36],[0,B-.36]];
    const wells=arch(x);
    let points=lower.concat(upper);
    if(crisp){
      const boxy=s.bed&&u<s.bed&&!closed,fine=[];
      for(let i=0;i<points.length;i++){
        fine.push(points[i]);
        if(i===points.length-1)break;
        const b=points[i],c=points[i+1];
        const a=i?points[i-1]:[-points[1][0],points[1][1]];
        const d=i+2<points.length?points[i+2]:[-points[i][0],points[i][1]];
        fine.push(boxy?[(b[0]+c[0])/2,(b[1]+c[1])/2]:
          [(9*(b[0]+c[0])-a[0]-d[0])/16,(9*(b[1]+c[1])-a[1]-d[1])/16]);
      }
      points=fine;
    }
    return points.map(([z,y],i)=>{
      if(i>0&&i<6*fine_&&wells)y=Math.min(Math.max(y,wells),B-.035);
      return [x,clamp(y,0,H),z];
    });
  }
  const marks=[-.5,.5,peak,s.cowl,s.front,s.rear,s.deck,...s.glass];
  if(detail)for(const p of s.pillars)marks.push(p-.013,p+.013);
  if(s.bed)marks.push(s.bed-.002,s.bed+.002,-.485);
  const extra=[];
  if(detail){
    const n=detail>1?(crisp?30:40):16;
    for(let i=1;i<n;i++)extra.push(i/n-.5);
    for(const [u,h] of s.top)extra.push(u);
  }else for(let i=1;i<s.top.length;i+=2)extra.push(s.top[i][0]);
  for(const a of s.axles)for(const t of detail>1?[-1,-.93,-.76,-.5,-.25,0,.25,.5,.76,.93,1]:detail?[-1,-.7,0,.7,1]:[0])
    extra.push(a+t*(R+.064)/L);
  const stations=[...new Set(marks)];
  for(const u of extra)if(u>-.5&&u<.5&&stations.every(v=>Math.abs(u-v)>(detail>1?.008:.014)))stations.push(u);
  stations.sort((a,b)=>a-b);
  const rings=stations.map((u,i)=>section(u,i===0||i===stations.length-1));
  const mirror=p=>[p[0],p[1],-p[2]];
  // Only the near car takes every point of the curve.
  const coarse=detail?[0,1,2,3,4,5,6,7,8,9,10]:[0,1,3,6,7,8,10];
  const steps=crisp&&detail>1?Array.from({length:21},(_,i)=>i):coarse.map(i=>i*fine_);
  const unit=v=>{const l=Math.hypot(...v)||1;return [v[0]/l,v[1]/l,v[2]/l];};
  // Normals from the neighbouring stations and section points.
  const shade=crisp&&rings.map((ring,i)=>ring.map((p,j)=>{
    const a=rings[Math.max(0,i-1)][j],b=rings[Math.min(rings.length-1,i+1)][j];
    const step=detail>1?1:fine_,last=ring.length-1;
    const c=j>=step?ring[j-step]:mirror(ring[step-j]),d=j+step<=last?ring[j+step]:mirror(ring[2*last-j-step]);
    const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=d[0]-c[0],vy=d[1]-c[1],vz=d[2]-c[2];
    const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx,l=Math.hypot(x,y,z);
    const n=l>1e-6?[x/l,y/l,z/l]:[0,0,1];
    return i===0?unit([n[0]-1,n[1],n[2]]):i===rings.length-1?unit([n[0]+1,n[1],n[2]]):n;
  }));
  for(let i=1;i<rings.length;i++){
    const u=(stations[i-1]+stations[i])*.5,a=rings[i-1],b=rings[i];
    const side=u>s.glass[0]&&u<s.glass[1],pillar=s.pillars.some(p=>Math.abs(u-p)<.013);
    const screen=u>s.front&&u<s.cowl||u>s.deck&&u<s.rear&&!s.bed;
    const rugged=name==='suv'||name==='pickup';
    for(let n=1;n<steps.length;n++){
      const lo=steps[n-1],hi=steps[n];
      let part=PAINT,colour=null;
      const from=Math.floor(lo/fine_);
      if(from===0||rugged&&hi<=2*fine_){part=TRIM;colour=HEX.trim;}
      else if(from===6&&side&&topAt(u)>belt+.09){
        if(pillar){part=TRIM;colour=crisp?HEX.trim:HEX.tyre;}else{part=GLASS;colour=HEX.glass;}
      }else if(from===5&&side&&detail&&!crisp&&topAt(u)>belt+.12){part=TRIM;colour=HEX.tyre;}
      else if(from>=8&&screen&&topAt(u)>belt+.03){part=GLASS;colour=HEX.glass;}
      else if(s.bed&&u<s.bed&&from>=7){part=TRIM;colour=HEX.trim;}
      const rolled=shade&&part===PAINT&&!(s.bed&&u<s.bed);
      const na=rolled&&shade[i-1],nb=rolled&&shade[i];
      quad(part,colour,a[lo],b[lo],b[hi],a[hi],rolled?[na[lo],nb[lo],nb[hi],na[hi]]:null);
      quad(part,colour,mirror(a[lo]),mirror(a[hi]),mirror(b[hi]),mirror(b[lo]),
        rolled?[mirror(na[lo]),mirror(na[hi]),mirror(nb[hi]),mirror(nb[lo])]:null);
    }
  }
  // Nose and tail.
  for(const [ring,end] of [[rings[0],-1],[rings[rings.length-1],1]]){
    const top=ring[10*fine_][1],mid=[ring[0][0],(ring[0][1]+top)*.5,0];
    const shells=crisp&&detail?[.45,.74,.9,1]:[1];
    const toward=(p,r)=>r===1?p:[p[0],mid[1]+(p[1]-mid[1])*r,p[2]*r];
    const rim=shade&&shade[end<0?0:shade.length-1],ahead=[end,0,0];
    const lean=(j,r)=>{const t=r===1?1:r===.9?.35:0;return unit(rim[j].map((v,k)=>ahead[k]+(v-ahead[k])*t));};
    for(let n=1;n<steps.length;n++){
      const i=steps[n-1],j=steps[n],a=ring[i],b=ring[j];
      let pa=mid,pb=mid,ma=ahead,mb=ahead;
      for(const r of shells){
        const qa=toward(a,r),qb=toward(b,r),na=rim&&lean(i,r),nb=rim&&lean(j,r);
        const of=(...v)=>rim?v:undefined,flip=(...v)=>rim?v.map(mirror):undefined;
        tri(PAINT,null,pa,qa,qb,of(ma,na,nb));
        tri(PAINT,null,mid===pa?pa:mirror(pa),mirror(qb),mirror(qa),flip(ma,nb,na));
        if(pa!==mid){tri(PAINT,null,pa,qb,pb,of(ma,nb,mb));tri(PAINT,null,mirror(pa),mirror(pb),mirror(qb),flip(ma,mb,nb));}
        pa=qa;pb=qb;ma=na||ahead;mb=nb||ahead;
      }
    }
    const W=ring[3*fine_][2],S=ring[0][1];
    const panel=(part,colour,z0,z1,y0,y1,lift)=>{
      // Short pieces, so trim and lamps follow the rounded corner.
      const x=end*(L*.5-.002)+end*(crisp?lift+.006:lift),parts=crisp&&detail?Math.max(1,Math.ceil(Math.abs(z1-z0)/.085)):1;
      for(let k=0;k<parts;k++){
        const a=mix(z0,z1,k/parts),b=mix(z0,z1,(k+1)/parts);
        quad(part,colour,[x,y0,a],[x,y0,b],[x,y1,b],[x,y1,a]);
      }
    };
    // Lenses and plate sit just proud of the closing panel.
    if(!detail){
      for(const z of [-1,1])panel(LAMP,end>0?HEX.lamp:HEX.tail,z*W*.45,z*W*.86,top-.2,top-.07,.008);
      continue;
    }
    panel(TRIM,HEX.trim,-W*.93,W*.93,S+.005,S+.15,.012);
    panel(TRIM,HEX.trim,-.17,.17,end>0?S+.155:top-.345,end>0?S+.315:top-.175,.013);
    panel(LAMP,HEX.plate,-.15,.15,end>0?S+.17:top-.33,end>0?S+.30:top-.19,.014);
    for(const z of [-1,1]){
      if(end>0){
        panel(LAMP,HEX.lamp,z*W*.54,z*W*.83,top-.14,top-.065,.01);
        panel(LAMP,HEX.amber,z*W*.83,z*W*.92,top-.14,top-.07,.011);
      }else{
        panel(LAMP,HEX.tail,z*W*.63,z*W*.93,top-.30,top-.05,.01);
        panel(LAMP,HEX.lamp,z*W*.65,z*W*.90,top-.22,top-.17,.012);
      }
    }
    if(end>0){
      panel(TRIM,HEX.tyre,-W*.42,W*.42,top-.19,top-.065,.009);
      if(detail>1)for(const y of [top-.165,top-.125,top-.09])panel(METAL,HEX.chrome,-W*.39,W*.39,y,y+.011,.012);
    }
  }
  if(s.bed){
    // Rear window of the cab.
    const x=(s.bed-.002)*L-.008,y=belt+.1,z=w*.66;
    quad(GLASS,HEX.glass,[x,y,-z],[x,y,z],[x+.01,H-.19,z*.92],[x+.01,H-.19,-z*.92]);
  }
  const flank=(u,i,side,lift)=>{const p=section(u)[i];return [p[0],p[1],side*(p[2]+lift)];};
  if(detail)for(const side of [-1,1]){
    for(const u of s.seams){
      const d=crisp?.0055/L:.0065/L*1.4;
      for(let i=2*fine_;i<5*fine_;i++)quad(crisp?PAINT:TRIM,crisp?HEX.gap:HEX.tyre,flank(u-d,i,side,.006),flank(u+d,i,side,.006),flank(u+d,i+1,side,.006),flank(u-d,i+1,side,.006));
    }
    for(const u of s.seams.slice(1)){
      const x=u*L+.09,y=belt-.14,z=side*(w*lin(u,2)+.006);
      quad(METAL,HEX.chrome,[x,y,z],[x+.15,y,z],[x+.15,y+.034,z],[x,y+.034,z]);
    }
    // Door mirror on a short stalk.
    const u=s.glass[1]-.012,x=u*L,y=belt+.03,z0=side*w*.92,z1=side*(w-.01),z2=side*(w+.165);
    const box=[[x-.02,y,z1],[x+.10,y+.01,z1],[x+.08,y+.135,z1],[x-.02,y+.14,z1]],far=box.map(([a,b])=>[a+(a>x?-.025:0),b,z2]);
    quad(TRIM,HEX.trim,[x,y-.01,z0],[x+.09,y-.01,z0],[x+.08,y+.07,z1],[x,y+.07,z1]);
    if(crisp){
      // A rounded housing, cut flat behind for the glass.
      const c=[x+.035,y+.072,side*(w+.085)],r=[.066,.072,.11],ring=detail>1?12:8,stacks=detail>1?6:4;
      const at=(i,j)=>{
        const a=i/ring*2*Math.PI,b=(j/stacks-.5)*Math.PI;
        const d=[Math.cos(b)*Math.cos(a),Math.sin(b),Math.cos(b)*Math.sin(a)],flat=r[0]*d[0]<-.022;
        const n=flat?[-1,0,0]:d.map((v,k)=>v/r[k]),l=Math.hypot(...n)||1;
        return {p:[c[0]+Math.max(-.022,r[0]*d[0]),c[1]+r[1]*d[1],c[2]+r[2]*d[2]],n:n.map(v=>v/l),flat};
      };
      for(let i=0;i<ring;i++)for(let j=0;j<stacks;j++){
        const q=[at(i,j),at(i,j+1),at(i+1,j+1),at(i+1,j)],glass=q.every(v=>v.flat);
        quad(glass?METAL:PAINT,glass?HEX.rim:null,...q.map(v=>v.p),q.map(v=>v.n));
      }
    }else{
      quad(METAL,HEX.rim,box[0],far[0],far[3],box[3]);
      quad(PAINT,null,box[1],far[1],far[2],box[2]);
      quad(PAINT,null,box[3],box[2],far[2],far[3]);
      quad(PAINT,null,box[0],box[1],far[1],far[0]);
      quad(PAINT,null,far[0],far[1],far[2],far[3]);
    }
    if(detail>1&&!crisp)for(const a of s.axles){
      // Arch lip.
      for(let i=0;i<14;i++){
        const at=(t,r)=>{
          const xx=a*L+Math.cos(t)*r,uu=clamp(xx/L,-.5,.5);
          return [xx,Math.min(R+Math.sin(t)*r,belt-.02),side*(w*lin(uu,2)+.006)];
        };
        const t0=Math.PI*i/14,t1=Math.PI*(i+1)/14;
        quad(TRIM,HEX.trim,at(t0,R+.058),at(t1,R+.058),at(t1,R+.10),at(t0,R+.10));
      }
    }
  }
  if(crisp&&detail)for(const side of [-1,1])for(const a of s.axles){
    const fender=name==='suv'||name==='pickup',part=fender?TRIM:PAINT,colour=fender?HEX.trim:null;
    const turns=detail>1?18:8,ribs=[[.058,-.012],[.064,.022],[.092,.024],[.128,.001]];
    const at=(t,k)=>{
      const r=R+ribs[k][0],x=a*L+Math.cos(t)*r;
      return [x,Math.min(R+Math.sin(t)*r,belt-.015),side*(w*lin(clamp(x/L,-.5,.5),2)+ribs[k][1])];
    };
    const wide=w*lin(a,2),well=(t,z)=>[a*L+Math.cos(t)*(R+.062),R+Math.sin(t)*(R+.062),side*z];
    for(let i=0;i<turns;i++){
      const t0=-.22+(Math.PI+.44)*i/turns,t1=-.22+(Math.PI+.44)*(i+1)/turns;
      for(let k=1;k<ribs.length;k++){
        if(side>0)quad(part,colour,at(t0,k-1),at(t0,k),at(t1,k),at(t1,k-1));
        else quad(part,colour,at(t0,k-1),at(t1,k-1),at(t1,k),at(t0,k));
      }
      quad(TRIM,HEX.tyre,well(t0,wide-.40),well(t1,wide-.40),well(t1,wide-.012),well(t0,wide-.012));
      tri(TRIM,HEX.tyre,[a*L,R,side*(wide-.40)],well(t0,wide-.40),well(t1,wide-.40));
    }
  }
  if(crisp&&detail>1){
    const lift=(p,dy,dz,side)=>[p[0],p[1]+dy,side*(p[2]+dz)];
    const run=(a,b,n,each)=>{for(let i=0;i<n;i++)each(mix(a,b,i/n),mix(a,b,(i+1)/n));};
    for(const side of [-1,1]){
      // A narrow rubber seal keeps glass apart from paint.
      run(s.glass[0],s.glass[1],18,(u,v)=>{
        if(Math.min(topAt(u),topAt(v))<=belt+.09)return;
        const a=section(u),b=section(v);
        quad(TRIM,HEX.trim,lift(a[12],-.007,.012,side),lift(b[12],-.007,.012,side),lift(b[12],.017,.012,side),lift(a[12],.017,.012,side));
        quad(TRIM,HEX.trim,lift(a[14],-.018,.010,side),lift(b[14],-.018,.010,side),lift(b[14],.006,.010,side),lift(a[14],.006,.010,side));
      });
      run(-.455,.455,30,(u,v)=>{
        if(s.axles.some(a=>Math.abs((u+v)*.5-a)*L<R+.1))return;
        const a=section(u)[8],b=section(v)[8];
        quad(METAL,HEX.trim,lift(a,-.036,.008,side),lift(b,-.036,.008,side),lift(b,-.022,.008,side),lift(a,-.022,.008,side));
      });
      // Lamps turn the corner, so they read from beside the car too.
      for(const [u0,u1,colour] of [[.438,.492,HEX.lamp],[-.492,-.448,HEX.tail]])run(u0,u1,3,(u,v)=>{
        const a=section(u),b=section(v);
        for(const [p,q,m,n] of [[a[8],b[8],b[10],a[10]]])
          quad(LAMP,colour,lift(p,.03,.012,side),lift(q,.03,.012,side),lift(m,-.005,.014,side),lift(n,-.005,.014,side));
      });
    }
    // Shut lines of bonnet and boot lid, and the seals of both screens.
    const across=(u,half,part,colour,y,from,to)=>{
      const a=section(u-half),b=section(u+half);
      for(const side of [-1,1])for(let i=from*2;i<to*2;i++)
        quad(part,colour,lift(a[i],y,0,side),lift(b[i],y,0,side),lift(b[i+1],y,0,side),lift(a[i+1],y,0,side));
    };
    const fine=(crisp?.008:.014)/L;
    for(const u of [s.front,s.cowl,...(s.bed?[]:[s.deck,s.rear])])across(u,fine,TRIM,HEX.trim,.009,7,10);
    across(.462,fine*.4,PAINT,HEX.gap,.008,7,10);
    if(!s.bed&&s.deck>-.47)across(-.462,fine*.4,PAINT,HEX.gap,.008,7,10);
    for(const side of [-1,1])for(const [u0,u1] of [[s.front,s.cowl],...(s.bed?[]:[[s.deck,s.rear]]),[s.cowl+.012,.462]]){
      const screen=u0!==s.cowl+.012;
      run(u0,u1,10,(u,v)=>{
        const a=section(u)[16],b=section(v)[16],wide=screen?(crisp?.022:.026):(crisp?.004:.007);
        if(screen&&crisp){
          // The pillar is painted; only the glass edge is dark.
          quad(PAINT,null,lift(a,.009,-.004,side),lift(b,.009,-.004,side),lift(b,.009,wide*.5,side),lift(a,.009,wide*.5,side));
          quad(TRIM,HEX.trim,lift(a,.009,-.023,side),lift(b,.009,-.023,side),lift(b,.009,-.004,side),lift(a,.009,-.004,side));
        }else quad(TRIM,HEX.tyre,lift(a,.009,-wide,side),lift(b,.009,-wide,side),lift(b,.009,wide*.4,side),lift(a,.009,wide*.4,side));
      });
    }
  }
  // Wheels: tyre shoulder, rim lip, dished spokes and hub. The bottom of
  // each tyre is exactly on the road.
  const turns=detail>1?24:detail?12:8;
  const profile=detail?
    [[.0,-.09,TRIM,HEX.tyre],[.62,-.10,TRIM,HEX.tyre],[.92,-.11,TRIM,HEX.tyre],[1,-.075,TRIM,HEX.tyre],[1,.075,TRIM,HEX.tyre],
     [.93,.11,TRIM,HEX.tyre],[.69,.112,TRIM,HEX.tyre],[.61,.10,METAL,HEX.chrome],[.55,.062,TRIM,HEX.trim],[.19,.088,METAL,HEX.rim],[0,.098,METAL,HEX.chrome]]:
    [[.0,-.1,TRIM,HEX.tyre],[1,-.09,TRIM,HEX.tyre],[1,.1,TRIM,HEX.tyre],[.62,.11,METAL,HEX.rim],[0,.11,METAL,HEX.rim]];
  for(const side of [-1,1])for(const a of s.axles){
    const zc=side*(w-.122);
    const ring=([r,dz])=>Array.from({length:turns},(_,i)=>{
      const t=i*2*Math.PI/turns;
      return [a*L+r*R*Math.cos(t),R+r*R*Math.sin(t),zc+side*dz];
    });
    for(let p=1;p<profile.length;p++){
      const lo=ring(profile[p-1]),hi=ring(profile[p]),[,,part,colour]=profile[p];
      for(let i=0;i<turns;i++){
        const j=(i+1)%turns,spoke=detail&&p===9;
        const gap=spoke&&(detail>1?i%4>1:i%2===1);
        quad(gap?TRIM:part,gap?HEX.tyre:colour,lo[i],lo[j],hi[j],hi[i]);
      }
    }
  }
  if(crisp){
    const bend=p=>{
      const ax=Math.abs(p[0]),q=clamp((ax-(L*.5-.56))/.56),near=q*q*(3-2*q);
      if(!near)return p;
      const side=Math.min(1,Math.abs(p[2])/w),high=clamp((p[1]-.56)/.44);
      return [p[0]-Math.sign(p[0])*near*(.24*side**4+.08*high*high),p[1],p[2]];
    };
    // The shared normals follow the same bend.
    const turn=(p,n)=>{
      const at=bend(p)[0],d=k=>(bend(p.map((v,i)=>i===k?v+.002:v))[0]-at)/.002;
      const nx=n[0]/d(0),v=[nx,n[1]-d(1)*nx,n[2]-d(2)*nx],l=Math.hypot(...v)||1;
      return [v[0]/l,v[1]/l,v[2]/l];
    };
    for(const f of out){
      if(f.normals)f.normals=f.normals.map((n,k)=>turn(f.points[k],n));
      f.points=f.points.map(bend);
    }
  }
  return out;
}

function dimensionsOf(variant,scale,dimensions={}){
  const name=STYLES[variant]?variant:'sedan',s=STYLES[name];
  return {name,len:dimensions.length??s.length*scale,w:s.width,roofH:dimensions.height??s.height+.024};
}

// Clear coat and glass mirror a graded sky over a dark street, with a
// Fresnel edge. part is a GLSL expression: 0 paint, 1 glass.
function sheen(part,crisp){
  return `
    {
      vec3 carView=normalize(cameraPosition-carWorld);
      vec3 carNormal=inverseTransformDirection(normal,viewMatrix);
      vec3 carRay=reflect(-carView,carNormal);
      #ifdef USE_FOG
        vec3 carHorizon=fogColor*1.08;
      #else
        vec3 carHorizon=vec3(.46,.51,.57);
      #endif
      vec3 carSky=mix(carHorizon,carHorizon*vec3(.36,.52,.86),sqrt(clamp(carRay.y,0.,1.)));
      vec3 carStreet=mix(carHorizon*.30,vec3(.030,.029,.027),smoothstep(0.,.25,-carRay.y));
      vec3 carEnv=mix(carStreet,carSky,smoothstep(-.035,.05,carRay.y));
      float carFresnel=.04+.96*pow(1.-clamp(abs(dot(carNormal,carView)),0.,1.),5.);
      float carKind=${part};
      ${crisp?`
      // Gloss shows the street: dark fronts below a ragged roof line, bright
      // sky above it, the road underneath.
      float carTurn=atan(carRay.z,carRay.x+.00001);
      float carRoof=.30+.07*sin(carTurn*5.+1.)+.04*step(.3,sin(carTurn*11.));
      float carOpen=smoothstep(carRoof-.012,carRoof+.012,carRay.y);
      float carBay=step(.55,fract(carTurn*9.))*step(.45,fract(carRay.y*11.));
      vec3 carFront=mix(vec3(.050,.034,.027),vec3(.012,.015,.019),carBay);
      vec3 carClear=mix(vec3(.62,.66,.70),vec3(.20,.29,.44),smoothstep(carRoof,.95,carRay.y));
      carEnv=mix(carStreet,mix(carFront,carClear,carOpen),smoothstep(-.035,.05,carRay.y));
      if(carKind>3.5)outgoingLight+=carEnv*.22;`:''}
      if(carKind<.5)outgoingLight=outgoingLight*(1.-.55*carFresnel)+carEnv*(${crisp?'.125':'.045'}+.8*carFresnel);
      else if(carKind<1.5){
        vec3 carMirror=mix(carEnv,vec3(dot(carEnv,vec3(.2126,.7152,.0722))),.45);
        outgoingLight=vec3(.004,.006,.008)+carMirror*(${crisp?'.13':'.075'}+.85*carFresnel);
      }
      else if(carKind>2.5&&carKind<3.5)outgoingLight+=carEnv*.16;
    }
    ${crisp?cabin:''}
    #include <opaque_fragment>`;
}
// Seats, dash and wheel stand inside the shell and move as the eagle passes.
// The far window shows the street through the car.
const cabin=`{
      float carKind=floor(carSurface+.5);
      vec3 carView=normalize(cameraPosition-carWorld);
      vec3 carNormal=inverseTransformDirection(normal,viewMatrix);
      if(dot(carNormal,carView)<0.)carNormal=-carNormal;
      // Door glass bows: it mirrors the road low down and the sky at the head.
      float carBow=step(.5,carKind)*step(carKind,1.5)*step(.6,abs(carNormalL.z));
      carNormal=normalize(carNormal+carBow*vec3(0.,(carLocal.y-carCabin.z-.18)*1.35,0.));
      vec3 carRay=reflect(-carView,carNormal);
      float carFresnel=.04+.96*pow(1.-clamp(dot(carNormal,carView),0.,1.),5.);
      float carTurn=atan(carRay.z,carRay.x+.00001);
      float carRoof=.24+.07*sin(carTurn*5.+1.)+.04*step(.3,sin(carTurn*11.));
      // By ray components: an angle round the zenith drew a pinwheel.
      float carCloud=smoothstep(.46,.96,.5+.34*sin(carRay.x*4.+carRay.z*3.+carRay.y*9.)+.22*sin(carRay.z*9.-carRay.x*6.-carRay.y*17.+2.)+.10*sin(carRay.x*17.+carRay.z*21.+carRay.y*31.));
      vec3 carAir=mix(vec3(.24,.36,.56),vec3(.74,.76,.79),carCloud);
      carAir=mix(vec3(.60,.65,.71),carAir,smoothstep(carRoof,.55,carRay.y));
      vec3 carLow=mix(vec3(.052,.046,.040),vec3(.19,.17,.15),step(.35,sin(carTurn*13.+2.)));
      vec3 carSeen=mix(carLow,carAir,smoothstep(carRoof-.015,carRoof+.015,carRay.y));
      carSeen=mix(vec3(.060,.058,.055),carSeen,smoothstep(-.06,.03,carRay.y));
      vec3 p=carLocal,d=normalize(carSight);
      float px=max(.002,length(fwidth(carLocal)));
      if(carKind>.5&&carKind<1.5){
        float belt=carCabin.z,rear=carCabin.x,fore=carCabin.y,half_=carCabin.w;
        vec3 inside=vec3(.011,.012,.013);float nearest=1e3;
        // Far side: a window above the waist, trim below it.
        if(abs(d.z)>.02){
          float t=(-sign(d.z)*half_*.86-p.z)/d.z;vec3 q=p+d*t;
          if(t>.05){
            nearest=t;
            bool open_=q.y>belt+.04&&q.y<belt+.46&&q.x>rear+.12&&q.x<fore-.22&&abs(q.x-mix(rear,fore,.52))>.07;
            inside=open_?vec3(.11,.12,.12):vec3(.016,.016,.018);
          }
        }
        if(d.y<-.02){
          float t=(belt-.05-p.y)/d.y;vec3 q=p+d*t;
          if(t>0.&&t<nearest&&abs(q.z)<half_*.84){
            if(q.x>fore-.50&&q.x<fore+.35){nearest=t;inside=vec3(.020,.021,.023)*(1.+1.4*step(.42,q.x-fore+.50));}
            else if(q.x<rear+.34){nearest=t;inside=vec3(.045,.043,.040);}
          }
        }
        for(int row=0;row<2;row++){
          float at=mix(rear,fore,row==0?.55:.17);
          if(abs(d.x)<.02)continue;
          float t=(at-p.x)/d.x;if(t<=0.||t>=nearest)continue;
          vec3 q=p+d*t;float side=abs(abs(q.z)-half_*.41);
          bool back=side<.23&&q.y<belt+.13-max(0.,side-.13)*1.2&&q.y>belt-.55;
          bool head=length(vec2(side,(q.y-belt-.26)*1.15))<.115;
          if(back||head){nearest=t;inside=vec3(.058,.052,.046)*(.65+.9*smoothstep(belt-.3,belt+.2,q.y))*(1.-.45*step(.17,side));}
        }
        if(abs(d.x)>.02){
          float t=(mix(rear,fore,.80)-p.x)/d.x;vec3 q=p+d*t;
          float wheel_=abs(length(vec2(q.z+half_*.41,(q.y-belt+.02)*1.15))-.17);
          if(t>0.&&t<nearest&&wheel_<.026)inside=vec3(.006);
        }
        float mirror=clamp(.19+.11*carBow+.9*carFresnel,0.,1.);
        vec3 glass=inside*(1.-mirror)+carSeen*mirror;
        // The tinted band across the head of the screens.
        glass*=1.-.45*smoothstep(belt+.40,belt+.52,p.y)*step(.6,abs(carNormal.y));
        outgoingLight=glass;
      }else if(carKind<.5){
        outgoingLight+=carSeen*(.035+.30*carFresnel)*smoothstep(-.02,.20,carRay.y);
        float flank=smoothstep(.55,.80,abs(carNormalL.z));
        outgoingLight*=1.-.46*flank*(1.-smoothstep(.34,carCabin.z-.06,p.y));
        #if NUM_DIR_LIGHTS>0
        {
          vec3 carHalf=normalize(directionalLights[0].direction+normalize(vViewPosition));
          // Where the panel turns within a pixel, spread the glint or it dashes.
          float carSpread=min(1.,length(fwidth(normal))*6.);
          outgoingLight+=directionalLights[0].color*(.75*(1.-.85*carSpread)*pow(max(0.,dot(normal,carHalf)),mix(240.,24.,carSpread))+.06*pow(max(0.,dot(normal,carHalf)),18.));
        }
        #endif
        // The pressed shoulder line catches the sky and shades the door below.
        float crease=p.y-(carCabin.z-.11+.018*p.x);
        outgoingLight+=vec3(.20,.22,.25)*flank*clamp((.011-abs(crease))/px+.5,0.,1.)*min(1.,.03/px);
        outgoingLight*=1.-.22*flank*smoothstep(0.,.02,-crease)*(1.-smoothstep(.07,.20,-crease));
        if(abs(p.z)>carCabin.w*.70){
          float hub=min(length(p.xy-vec2(carWheels.x,carWheels.z)),length(p.xy-vec2(carWheels.y,carWheels.z)))-carWheels.z;
          float well=clamp((.062-hub)/px+.5,0.,1.),lip=clamp((.125-hub)/px+.5,0.,1.)-well;
          outgoingLight=mix(outgoingLight,vec3(.004,.004,.005),well);
          outgoingLight=mix(outgoingLight,vec3(.014,.015,.016)+carSeen*.045,max(0.,lip));
        }
      }else if(carKind>3.5){
        // Ribbed reflectors behind a clear lens.
        float rib=.5+.5*cos(p.z*190.),eye_=1.-smoothstep(.022,.036,length(vec2(fract(p.z*5.6)-.5,(fract(p.y*9.)-.5)*.6)*.18));
        outgoingLight=outgoingLight*(.85+.35*rib)+carSeen*.22;
        outgoingLight=mix(outgoingLight,outgoingLight*.35+carSeen*.30,eye_*.7);
      }
    }`;
function worldVertex(shader){
  shader.vertexShader='varying vec3 carWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
    vec4 carAt=vec4(transformed,1.);
    #ifdef USE_INSTANCING
      carAt=instanceMatrix*carAt;
    #endif
    carWorld=(modelMatrix*carAt).xyz;`);
}
// Creases sharper than about forty degrees stay; the rest of the shell is round.
function smooth(geometry,crease=.74,groups){
  geometry.computeVertexNormals();
  const p=geometry.attributes.position.array,n=geometry.attributes.normal.array;
  const at=new Map(),keys=[],soft=new Float32Array(n.length);
  for(let i=0;i<p.length;i+=3){
    // Glass averaged with the panels round it bends its own reflection.
    const key=Math.round(p[i]*400)+','+Math.round(p[i+1]*400)+','+Math.round(p[i+2]*400)+(groups?','+groups[i/3]:'');
    if(!at.has(key))at.set(key,[]);
    at.get(key).push(i);keys.push(key);
  }
  for(let v=0;v<keys.length;v++){
    const i=v*3;let x=0,y=0,z=0;
    for(const j of at.get(keys[v])){
      const d=n[i]*n[j]+n[i+1]*n[j+1]+n[i+2]*n[j+2];
      if(Math.abs(d)<crease)continue;
      const sign=d<0?-1:1;x+=sign*n[j];y+=sign*n[j+1];z+=sign*n[j+2];
    }
    const l=Math.hypot(x,y,z)||1;
    soft[i]=x/l;soft[i+1]=y/l;soft[i+2]=z/l;
  }
  n.set(soft);
  geometry.computeBoundingSphere();
  return geometry;
}
function carGeometry(T,size,detail,crisp){
  const faces=shell(size.name,detail,size,crisp),position=[],colour=[],part=[],height=[],c=new T.Color();
  for(const f of faces){
    c.setHex(f.colour??0xffffff);
    for(const p of f.points){position.push(...p);colour.push(c.r,c.g,c.b);part.push(f.part);height.push(p[1]);}
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(position,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colour,3));
  g.setAttribute('carPart',new T.Float32BufferAttribute(part,1));
  g.setAttribute('streetHeight',new T.Float32BufferAttribute(height,1));
  if(crisp){
    const s=STYLES[size.name],L=size.len,belt=s.belt*size.roofH/(s.height+.024);
    const cab=[s.glass[0]*L,s.glass[1]*L,belt,size.w],wheel=[s.axles[0]*L,s.axles[1]*L,s.wheel];
    g.setAttribute('carCab',new T.Float32BufferAttribute(height.flatMap(()=>cab),4));
    g.setAttribute('carWheel',new T.Float32BufferAttribute(height.flatMap(()=>wheel),3));
  }
  smooth(g,crisp&&detail>1?.82:.74,crisp&&part);
  if(crisp){
    const n=g.attributes.normal.array;
    // Kept on the winding's side, since back faces turn their normals over.
    // Slivers that disagree keep their own normal.
    faces.forEach((f,i)=>f.normals?.forEach((v,k)=>{
      const at=i*9+k*3,d=v[0]*n[at]+v[1]*n[at+1]+v[2]*n[at+2];
      if(d<.4&&d>-.75)return;
      const turn=d<0?-1:1;
      n[at]=turn*v[0];n[at+1]=turn*v[1];n[at+2]=turn*v[2];
    }));
  }
  return g;
}
function bodyMaterial(T,crisp){
  const m=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.4});
  m.onBeforeCompile=shader=>{
    worldVertex(shader);
    shader.vertexShader='attribute float carPart;varying float carSurface;\n'+shader.vertexShader.replace('#include <color_vertex>',`#include <color_vertex>
      carSurface=carPart;
      if(carPart>.5)vColor.rgb=color.rgb;`);
    if(crisp){
      // The sight line in the car's own metres, for the cabin and panel work.
      shader.vertexShader=`attribute vec4 carCab;attribute vec3 carWheel;
        varying vec4 carCabin;varying vec3 carWheels,carLocal,carSight,carNormalL;
        `+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
        {
          mat4 carFrame=modelMatrix;
          #ifdef USE_INSTANCING
            carFrame=modelMatrix*instanceMatrix;
          #endif
          vec3 from_=(carFrame*vec4(transformed,1.)).xyz-cameraPosition;
          carSight=vec3(dot(carFrame[0].xyz,from_)/dot(carFrame[0].xyz,carFrame[0].xyz),
            dot(carFrame[1].xyz,from_)/dot(carFrame[1].xyz,carFrame[1].xyz),
            dot(carFrame[2].xyz,from_)/dot(carFrame[2].xyz,carFrame[2].xyz));
          carLocal=transformed;carNormalL=objectNormal;carCabin=carCab;carWheels=carWheel;
        }`);
    }
    shader.fragmentShader=(crisp?'varying vec4 carCabin;varying vec3 carWheels,carLocal,carSight,carNormalL;\n':'')+'varying vec3 carWorld;varying float carSurface;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=carSurface<.5?${crisp?'.27':'.34'}:carSurface<1.5?.12:carSurface<2.5?.8:.3;`)
      .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
        metalnessFactor=carSurface<.5?.12:carSurface>2.5&&carSurface<3.5?.65:0.;`)
      .replace('#include <opaque_fragment>',sheen('floor(carSurface+.5)',crisp));
  };
  m.customProgramCacheKey=()=>'parked-car-body-buildingGlass-car'+(crisp?'-crisp-cabin':'');
  return m;
}
// Soft shade on the road: darkest between the tyres, gone within 30 cm of the body.
function shadeMaterial(T,crisp){
  return new T.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-4,
    vertexShader:`attribute vec4 carBox;varying vec4 box;varying vec2 spot;varying float range;
      void main(){box=carBox;spot=position.xz;
        vec4 eye=modelViewMatrix*instanceMatrix*vec4(position,1.);range=length(eye.xyz);
        gl_Position=projectionMatrix*eye;}`,
    fragmentShader:`varying vec4 box;varying vec2 spot;varying float range;
      void main(){
        vec2 q=abs(spot)-box.xy+vec2(.34);
        float edge=length(max(q,0.))+min(max(q.x,q.y),0.)-.34;
        float body=1.-smoothstep(${crisp?'-.30,.50':'-.22,.30'},edge);
        float core=(1.-smoothstep(box.y-.62,box.y-.12,abs(spot.y)))*(1.-smoothstep(box.x-.95,box.x-.2,abs(spot.x)));
        vec2 tyre=vec2(min(abs(spot.x-box.z),abs(spot.x-box.w)),abs(abs(spot.y)-box.y+.13));
        float touch=1.-smoothstep(.04,.30,length(tyre*vec2(1.,1.5)));
        float a=clamp(${crisp?'.64*body*body+.42*core+.48*touch,0.,.93':'.44*body*body+.30*core+.38*touch,0.,.82'})*(1.-smoothstep(180.,420.,range));
        if(a<.004)discard;
        gl_FragColor=vec4(.004,.005,.008,a);
      }`});
}
function shadeGeometry(T,size,crisp){
  const s=STYLES[size.name],pad=crisp?.56:.34,x=size.len*.5+pad,z=size.w+pad,position=[],box=[];
  for(const [a,b] of [[-x,-z],[-x,z],[x,z],[-x,-z],[x,z],[x,-z]]){
    position.push(a,.028,b);box.push(size.len*.5,size.w,s.axles[0]*size.len,s.axles[1]*size.len);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(position,3));
  g.setAttribute('carBox',new T.Float32BufferAttribute(box,4));
  g.computeBoundingSphere();
  return g;
}
const NEAR=48,MID=130,HOLD=6;
function makeFleet(T,crisp){
  const groups=new Map(),pieces={body:bodyMaterial(T,crisp),shade:shadeMaterial(T,crisp)};
  return {
    add(size,matrix,colour){
      // One shell per body style; each car's own length and height scale it.
      if(!groups.has(size.name))groups.set(size.name,{size:dimensionsOf(size.name,1),cars:[]});
      const group=groups.get(size.name),base=group.size;
      matrix.scale(new T.Vector3(size.len/base.len,size.roofH/base.roofH,1));
      group.cars.push({matrix,colour,at:new T.Vector3().setFromMatrixPosition(matrix),near:false});
    },
    finish(parent,name='Parked vehicles'){
      // An empty level-of-detail node, only for its per-frame call.
      const driver=new T.LOD();
      const sets=[],eye=new T.Vector3(),last=new T.Vector3(Infinity,0,0),world=new T.Vector3();
      for(const {size,cars} of groups.values()){
        const make=(geometry,material,label)=>{
          const mesh=new T.InstancedMesh(geometry,material,cars.length);
          mesh.name=name+' · '+size.name+' '+label;mesh.frustumCulled=false;parent.add(mesh);return mesh;
        };
        const shade=make(shadeGeometry(T,size,crisp),pieces.shade,'contact');shade.renderOrder=2;
        // It runs while the first shade is projected, ahead of the car buffers.
        if(!sets.length)shade.add(driver);
        const near=make(carGeometry(T,size,2,crisp),pieces.body,'near'),far=make(carGeometry(T,size,0,crisp),pieces.body,'far');
        cars.forEach((car,i)=>{shade.setMatrixAt(i,car.matrix);far.setMatrixAt(i,car.matrix);far.setColorAt(i,car.colour);near.setColorAt(i,car.colour);});
        near.count=0;
        // A middle shell keeps glass, pillars and mirrors along the street.
        const mid=crisp?make(carGeometry(T,size,1,crisp),pieces.body,'mid'):null;
        if(mid){cars.forEach((car,i)=>{mid.setMatrixAt(i,car.matrix);mid.setColorAt(i,car.colour);});mid.count=0;}
        far.userData.shadowStalls=cars.map(car=>car.matrix);
        for(const mesh of mid?[near,mid,far]:[near,far])mesh.userData.streetLightReceiver=true;
        sets.push({near,mid,far,cars});
      }
      driver.update=camera=>{
        eye.setFromMatrixPosition(camera.matrixWorld);
        if(eye.distanceToSquared(last)<4)return;
        last.copy(eye);
        for(const {near,mid,far,cars} of sets){
          const meshes=[near,mid,far],count=[0,0,0];
          for(const car of cars){
            const range=eye.distanceTo(world.copy(car.at).applyMatrix4(parent.matrixWorld));
            car.near=range<NEAR+(car.near?HOLD:0);
            car.mid=!!mid&&range<MID+(car.mid?HOLD:0);
            const tier=car.near?0:car.mid?1:2,i=count[tier]++;
            meshes[tier].setMatrixAt(i,car.matrix);meshes[tier].setColorAt(i,car.colour);
          }
          meshes.forEach((mesh,tier)=>{
            if(!mesh)return;
            mesh.count=count[tier];mesh.visible=count[tier]>0;
            mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;
          });
        }
      };
      groups.clear();
      return driver;
    }
  };
}

window.makeSurveyCarEmitter=function(T,face,options){
  const fleet=options?.instanced?makeFleet(T,options.crisp):null,cache=new Map(),tint=new T.Color(),paint=new T.Color();
  const emit=function(vertex,variant,id,scale,dimensions={}){
    const size=dimensionsOf(variant,scale,dimensions),{len,w,roofH}=size;
    const shoulder=[[-1,-.75],[-.86,-1],[.86,-1],[1,-.72],[1,.72],[.86,1],[-.86,1],[-1,.75]].map(([a,b])=>vertex(a*len*.5,b*w,.86));
    paint.setHex(COLOURS[((id%COLOURS.length)+COLOURS.length)%COLOURS.length]);
    if(fleet){
      // An affine frame from the site's own placement, kept right handed.
      const o=new T.Vector3(...vertex(0,0,0)),axis=(a,b,c)=>new T.Vector3(...vertex(a,b,c)).sub(o);
      const x=axis(1,0,0),y=axis(0,0,1),z=axis(0,1,0);
      if(x.clone().cross(y).dot(z)<0)z.negate();
      fleet.add(size,new T.Matrix4().makeBasis(x,y,z).setPosition(o),paint.clone());
    }else{
      const key=variant+'|'+len.toFixed(3)+'|'+roofH;
      if(!cache.has(key))cache.set(key,shell(size.name,1,size));
      const coat=paint.clone(),colours=new Map();
      for(const f of cache.get(key)){
        let c=coat;
        if(f.part!==PAINT){
          if(!colours.has(f.colour))colours.set(f.colour,tint.setHex(f.colour).clone());
          c=colours.get(f.colour);
        }
        face(f.part===PAINT?'carPaint':f.part===GLASS?'autoGlass':'smooth',c,f.points.map(([x,y,z])=>vertex(x,z,y)));
      }
    }
    // Instanced cars draw no faces here, so hand back planes for flight clearance.
    const plane=(a,b,z,h)=>[vertex(a,-z,h),vertex(b,-z,h),vertex(b,z,h),vertex(a,z,h)];
    const cover=fleet?[plane(-len*.5,len*.5,w,.95),plane(-len*.2,len*.02,w*.75,roofH)]:[];
    return {shoulder,roofH,len,w,cover};
  };
  emit.finish=(parent,name)=>fleet?.finish(parent,name);
  return emit;
};
})();
