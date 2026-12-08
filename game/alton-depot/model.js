/* Alton's former railroad station. Local east/south metres from the survey. */
window.aerieAltonDepot=(()=>{
  const center=[4979.52,11979.83],axis=[.543,.83975],half=[7.62,3.9624];
  const [L,W]=half, grade=156.10, ridge=163.24, eave=158.98;
  const [ex,ez]=axis;
  const world=(u,y,v)=>[center[0]+u*ex+v*ez,y,center[1]+u*ez-v*ex];
  const local=(x,z)=>[(x-center[0])*ex+(z-center[1])*ez,(x-center[0])*ez-(z-center[1])*ex];
  const exactBox=points=>{
    const x=points.reduce((sum,point)=>sum+point[0],0)/points.length;
    const z=points.reduce((sum,point)=>sum+point[1],0)/points.length;
    return Math.hypot(x-center[0],z-center[1])<1;
  };
  const landmark={name:'Alton Bay Railroad Station',x:center[0],z:center[1],discoveryRadius:76,
    approach:[5038,12009,4961,11883,13,26,13]};

  function shoreline(stock){
    const measured=window.aerieAltonMeasuredShore;
    if(!measured)return null;
    const first=stock.findIndex(([x,z])=>x===4963&&z===11941);
    if(first<0||stock[first+1]?.[0]!==5004||stock[first+1]?.[1]!==11977||
      stock[first+2]?.[0]!==5042||stock[first+2]?.[1]!==12029)return null;
    return [...stock.slice(0,first),...measured,...stock.slice(first+3)];
  }

  function build(T,{materials,finish,box,beam,section,waterLevel,elevation}){
    materials.depotShingle=finish(new T.MeshStandardMaterial({color:window.shorelineSites?0xc6cbc3:0x859193,roughness:.9,side:T.DoubleSide}),'boards',1.35);
    materials.depotBrick=new T.MeshStandardMaterial({color:0x775544,roughness:.88});
    const angle=Math.atan2(-ez,ex);
    const block=(mat,u,y,v,length,height,width)=>box(mat,...world(u,y,v),length,height,width,angle);
    const member=(mat,a,b,width,round=false)=>beam(mat,world(...a),world(...b),width,round);
    const panel=(mat,...faces)=>section(mat,world,faces);
    const wallH=eave-grade;

    block('foundation',0,grade-.52,0,2*L,1.36,2*W);
    block('depotShingle',0,grade+wallH*.5,0,2*L,wallH,2*W);
    for(const sign of [-1,1]){
      panel('depotShingle',[[sign*L,eave,-W],[sign*L,ridge,0],[sign*L,eave,W]]);
      member('trim',[sign*L,eave-.03,-W],[sign*L,eave-.03,W],.115);
    }

    // The roof over the former trackside platform flares outward to a low edge.
    // Across the lake side, the separate shed cover sits beneath the main eaves.
    const segments=[[-7.01,158.62],[-4.35,159.10],[-3.62,159.51],[0,ridge],[4.26,158.92]];
    const a=-L-.34,b=L+.34;
    for(let i=1;i<segments.length;i++){
      const [v,y]=segments[i-1],[w,h]=segments[i];
      panel('roof',[[a,y,v],[b,y,v],[b,h,w],[a,h,w]]);
      for(const u of [a,b])member('rail',[u,y-.026,v],[u,h-.026,w],.085);
    }
    member('rail',[a,158.60,-7.01],[b,158.60,-7.01],.095);
    member('roof',[a,ridge,0],[b,ridge,0],.11);
    const wrapA=-L-3.37,wrapB=L+.4,porchInner=4.06,porchOuter=7.95;
    panel('roof',[[wrapA,159,porchInner],[wrapB,159,porchInner],
      [wrapB,157.95,porchOuter],[wrapA,157.95,porchOuter]],
    [[wrapA,159,porchInner],[-L,159,porchInner],[-L,158.3,-W],[wrapA,157.95,-W]]);
    block('timber',(wrapA+wrapB)*.5,grade-.06,6.06,wrapB-wrapA,.20,4.18);
    block('timber',(-L+wrapA)*.5,grade-.06,.7,-L-wrapA,.20,10.55);
    member('rail',[wrapA,157.94,porchOuter],[wrapB,157.94,porchOuter],.10);
    member('rail',[wrapA,157.93,-W],[wrapA,157.93,porchOuter],.10);

    function porch(u0,u1,edge,y,rail){
      for(let u=u0;u<u1+.14;u+=(u1-u0)/5){
        member('rail',[u,grade,edge],[u,y,edge],.19);
        for(const s of [-1,1])if(u+s*.42>=u0-.05&&u+s*.42<=u1+.05)
          member('rail',[u,y-.52,edge],[u+s*.42,y-.09,edge],.098);
        if(rail)member('post',[u,waterLevel-.08,edge-.13],[u,grade-.13,edge-.13],.22);
      }
      if(rail){
        for(const h of [grade+.19,grade+.91])member('rail',[u0,h,edge],[u1,h,edge],.075);
        for(let u=u0+.24;u<u1;u+=.25)member('rail',[u,grade+.22,edge],[u,grade+.90,edge],.042);
      }
    }
    porch(a,b,-6.82,158.61,false);
    porch(wrapA,wrapB,7.76,157.93,true);
    for(let v=-2.8;v<7.77;v+=2.61)member('rail',[wrapA+.12,grade,v],[wrapA+.12,157.92,v],.185);
    for(const y of [grade+.18,grade+.90])member('rail',[wrapA+.12,y,-3.9],[wrapA+.12,y,7.76],.068);

    // The station office is a shallow, three-sided bay under the street porch.
    const west=[[-1.18,-W],[-.72,-W-.88],[.72,-W-.88],[1.18,-W]];
    for(let i=1;i<west.length;i++){
      const [u,v]=west[i-1],[w,s]=west[i];
      panel('depotShingle',[[u,grade,v],[w,grade,s],[w,eave-.28,s],[u,eave-.28,v]]);
    }
    function sash(u,base,side,w,h){
      const sign=Math.sign(side);
      block('rail',u,base+h*.5,side+sign*.031,w+.14,h+.18,.089);
      block('window',u,base+h*.5,side+sign*.085,w,h,.030);
      block('rail',u,base+h*.52,side+sign*.109,w,.038,.031);
      block('rail',u,base-.045,side+sign*.106,w+.18,.07,.10);
    }
    for(const u of [-5.77,-4.94,-4.11,3.42,4.28])sash(u,grade+1.07,W,.69,u<0?1.31:.78);
    for(const u of [-6.15,-3.8,3.62,6.13])sash(u,grade+1.05,-W,.75,1.34);
    sash(0,grade+1.10,-W-.88,1.13,1.30);
    for(const u of [-4.98,4.94]){
      block('rail',u,grade+1.048,-W-.045,1.0,2.01,.10);
      block('depotShingle',u,grade+1.048,-W-.103,.85,1.87,.032);
      sash(u,grade+1.16,-W-.12,.6,.79);
    }
    for(const face of [-1,1]){
      const u=face*(L+.032),u2=face*(L+.093);
      for(const v of [-.72,0,.72]){
        block('rail',u,grade+1.70,v,.085,1.33,.65);
        block('window',u2,grade+1.70,v,.031,1.17,.51);
        block('rail',u2,grade+1.70,v,.05,.040,.52);
      }
      for(const v of [-.52,.52]){
        const top=eave+1.96;
        block('rail',u,top,v,.080,1.01,.59);
        block('window',u2,top,v,.031,.85,.45);
        const y=top-.3;
        for(const s of [-1,1]){
          member('rail',[u2,y,v+s*.18],[u2,top+.30,v-s*.18],.024);
        }
      }
    }

    const dormer=-.64,da=dormer-1.36,db=dormer+1.36,front=-4.87,end=-1.0,base=160.03,tip=162.18;
    panel('depotShingle',[[da,base,front],[db,base,front],[db,161.12,front],[da,161.12,front]],
         [[da,161.12,front],[db,161.12,front],[dormer,tip,front]]);
    panel('roof',[[da-.16,161.10,front-.19],[dormer,tip,front-.19],[dormer,tip,end],[da-.16,161.29,end]],
          [[db+.16,161.10,front-.19],[dormer,tip,front-.19],[dormer,tip,end],[db+.16,161.29,end]]);
    for(const u of [dormer-.42,dormer+.42])sash(u,160.25,front,.50,.76);
    member('trim',[da-.13,161.10,front-.18],[dormer,tip,front-.18],.081);
    member('trim',[dormer,tip,front-.18],[db+.13,161.10,front-.18],.081);
    block('depotBrick',1.55,162.56,1.14,.69,1.65,.59);
    for(let y=162.0;y<163.32;y+=.103)block('stone',1.55,y,1.14,.696,.013,.596);
    block('depotBrick',1.55,163.40,1.14,.86,.16,.75);
    block('iron',1.55,163.51,1.14,.7,.08,.58);

    // A mortared, stepped retaining edge follows the survey south of the depot.
    const dockEdge=[[4999,11988],[5001.8,11991],[5005,11995],[5007,11998],
      [5009,12001],[5012,12004],[5015,12008],[5018,12011],[5020.5,12014]];
    const position=(x,y,z)=>[x,y,z], wallTops=[];
    for(let i=1;i<dockEdge.length;i++){
      const [x,z]=dockEdge[i-1],[nx,nz]=dockEdge[i];
      const cap=Math.min(155.42,Math.max(154.14,(elevation(x-1.7,z)+elevation(nx-1.7,nz))*.5+.49));
      const bottom=waterLevel-.11;
      panelSlope(x,z,nx,nz,cap,bottom);
      wallTops.push([x-.42,z,nx-x,nz-z,cap+.10]);
    }
    function panelSlope(x,z,nx,nz,y,bottom){
      section('foundation',position,[[[x,bottom,z],[x-.45,y,z],[nx-.45,y,nz],[nx,bottom,nz]],
        [[x-.45,y,z],[x-1.10,y,z],[nx-1.10,y,nz],[nx-.45,y,nz]]]);
      beam('foundation',[x-.42,y,z],[nx-.42,y,nz],.13);
    }

    return (x,z)=>{
      const [u,v]=local(x,z);
      if(x>=4997&&x<=5022&&z>=11987&&z<=12015){
        for(const [startX,startZ,dx,dz,cap] of wallTops){
          const along=((x-startX)*dx+(z-startZ)*dz)/(dx*dx+dz*dz);
          if(along>=0&&along<=1&&Math.hypot(x-startX-along*dx,z-startZ-along*dz)<.62)return cap;
        }
      }
      if(Math.abs(u-1.55)<.43&&Math.abs(v-1.14)<.375)return 163.55;
      if(u>=da-.16&&u<=db+.16&&v>=front-.19&&v<=end){
        return tip-1.08*Math.abs(u-dormer)/1.52;
      }
      if(Math.abs(u)<=L+.34&&v>=-7.01&&v<=4.26){
        for(let i=1;i<segments.length;i++){
          const [start,h]=segments[i-1],[end,k]=segments[i];
          if(v<=end)return h+(k-h)*(v-start)/(end-start);
        }
      }
      if(u>=wrapA&&u<=wrapB&&v>=4.06&&v<=7.95)return 159-(v-4.06)*.270;
      if(u>=wrapA&&u<-L&&v>=-W&&v<4.06)return 158.25;
      return -Infinity;
    };
  }
  return {exactBox,landmark,build,shoreline};
})();
