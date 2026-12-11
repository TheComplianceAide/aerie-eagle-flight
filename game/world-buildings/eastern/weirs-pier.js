/* Winnipesaukee Pier, the 1925 ballroom and the covered slips. All dimensions are metres. */
window.makeWeirsPier=function makeWeirsPier(T,waterfront,records,waterLevel){
  if(!records?.length||records.length!==2)return null;
  const report={features:['1530143020','1530150290'],name:'Winnipesaukee Pier and the covered boat slips',triangles:0,draws:0};
  const root=new T.Group();root.name='Winnipesaukee Pier · 1925 ballroom and marina';root.userData.survey=report;
  const ox=-12485,oz=-3545;root.position.set(ox,waterLevel,oz);waterfront.add(root);
  const bins={},tint=new T.Color(),load=new T.TextureLoader();
  function material(file,roughness,metalness=0){
    const map=file?load.load(window.aerieAssetURL?.(file)||file):null;
    if(map){map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;}
    return new T.MeshStandardMaterial({map,roughness,metalness,side:T.DoubleSide,vertexColors:true});
  }
  const materials={paint:material(null,.81),boards:material('building-clapboard.webp',.9),deck:material('building-boards.webp',.92),glass:material(null,.31,.14),steel:material(null,.61,.18)};
  materials.glass.userData.aerieOpening='clear';
  // The lakeside settlement already owns the corrugated metal photograph.
  // Share its repeat sampler without changing the trim or rooftop equipment.
  const roofSheet=waterfront.parent?.getObjectByName('Lakeside metal')?.material?.map;
  if(roofSheet)materials.roof=new T.MeshStandardMaterial({map:roofSheet,bumpMap:roofSheet,bumpScale:.026,
    roughness:.60,metalness:.15,side:T.DoubleSide,vertexColors:true});
  const cream=0xe6e3d7,trim=0xf3efe1,smoke=0x646a65,under=0x55534b,timber=0xa8977a,blue=0x1466a7,shadowBlue=0x11477b;
  function face(mat,col,points,uv){
    const b=bins[mat]||=( {p:[],u:[],c:[]} );const first=points[0],run=Math.hypot(points[1][0]-first[0],points[1][2]-first[2]);
    const fallback=[[0,0],[run/2.1,0],[run/2.1,Math.max(.22,Math.abs(points[2][1]-first[1]))/2.1],[0,Math.max(.22,Math.abs(points[2][1]-first[1]))/2.1]];tint.setHex(col);
    for(const k of points.length===3?[0,1,2]:[0,1,2,0,2,3]){b.p.push(...points[k]);b.u.push(...(uv||fallback)[k]);b.c.push(tint.r,tint.g,tint.b);}report.triangles+=points.length-2;
  }
  const At=(x,y,z)=>[x,y,z];
  function box(mat,col,x,z,sx,sz,lo,hi,transform=At){
    const a=x-sx/2,b=x+sx/2,c=z-sz/2,d=z+sz/2;const f=[transform(a,lo,c),transform(b,lo,c),transform(b,lo,d),transform(a,lo,d)],r=[transform(a,hi,c),transform(b,hi,c),transform(b,hi,d),transform(a,hi,d)];
    face(mat,col,[r[0],r[3],r[2],r[1]],[[0,0],[0,sz/2.1],[sx/2.1,sz/2.1],[sx/2.1,0]]);for(let i=0;i<4;i++){const j=(i+1)%4;face(mat,col,[f[i],f[j],r[j],r[i]]);}
  }
  function beam(a,b,w,d,col,mat='steel'){
    const p=new T.Vector3(...a),q=new T.Vector3(...b),along=q.clone().sub(p).normalize(),side=new T.Vector3(0,1,0).cross(along);if(side.lengthSq()<.01)side.set(1,0,0);side.normalize().multiplyScalar(w/2);const up=along.clone().cross(side).normalize().multiplyScalar(d/2);
    const ends=[p,q].map(v=>[[1,1],[-1,1],[-1,-1],[1,-1]].map(([x,y])=>v.clone().addScaledVector(side,x).addScaledVector(up,y).toArray()));
    for(let i=0;i<4;i++){const j=(i+1)%4;face(mat,col,[ends[0][i],ends[1][i],ends[1][j],ends[0][j]]);}
  }
  const obstacles=[];const obstacle=(x0,x1,z0,z1,h)=>obstacles.push({x0,x1,z0,z1,h});
  const houseRing=[[0,2.8],[9.4,2.7],[9.4,-.18],[20.2,-.35],[21.4,2.1],[31.9,2.0],[32.3,26.0],[.2,26.5]];
  // The main floor is elevated on a timber frame. The quay and restaurant occupy
  // a lower deck on the lake side. The over-water boat bays stay open below it.
  function slab(r,lower,upper,col){
    const tris=T.ShapeUtils.triangulateShape(r.map(v=>new T.Vector2(...v)),[]);for(const tri of tris){const pt=tri.map(i=>[r[i][0],upper,r[i][1]]);face('deck',col,pt,pt.map(v=>[v[0]/2.1,v[2]/2.1]));}
    for(let i=0;i<r.length;i++){const a=r[i],b=r[(i+1)%r.length];face('deck',timber,[[a[0],lower,a[1]],[b[0],lower,b[1]],[b[0],upper,b[1]],[a[0],upper,a[1]]]);}
  }
  const terrace=[[-5.5,7],[1,5],[12,.1],[58,.2],[58.5,28.7],[27,29.2],[27,33.9],[.5,33.9],[.5,28.8],[-5,28.5]];
  slab(terrace,2.35,2.75,0xb4a38a);
  for(let u=-2;u<59;u+=5.1)for(const v of [3.1,15.5,28.3]){
    box('deck',0x766957,u,v,.35,.36,-.38,2.42);
    if(v>25&&u>14){beam([u,.15,v],[u+3.5,2.32,v],.11,.14,0x81735b,'deck');}
  }
  const siding=12.02;
  function perimeter(loop,lo,top,col){
    for(let i=0;i<loop.length;i++){const a=loop[i],b=loop[(i+1)%loop.length];face('boards',col,[[a[0],lo,a[1]],[b[0],lo,b[1]],[b[0],top,b[1]],[a[0],top,a[1]]]);}
  }
  // At the long south wall, lidar resolves the low-slope stepped roof behind
  // a row of rooftop curbs. The opposite half rises to the uninterrupted ridge.
  perimeter(houseRing,2.75,8.9,cream);box('boards',cream,15.95,15.15,32.05,21.7,8.7,10.63);
  const x0=-.52,x1=32.65,n=2.1,ridge=11.6,step=17.7,south=26.8;
  function roofBand(a,b,h1,h2,col){
    const width=(x1-x0)/3.2,run=Math.hypot(b-a,h2-h1)/2.4;
    face(roofSheet?'roof':'steel',col,[[x0,h1,a],[x0,h2,b],[x1,h2,b],[x1,h1,a]],
      [[0,0],[0,run],[width,run],[width,0]]);
    for(const u of [x0,x1])face('paint',trim,[[u,h1-.19,a],[u,h2-.19,b],[u,h2,b],[u,h1,a]]);
  }
  roofBand(n,ridge,10.24,13.46,0xbbc2c2);roofBand(ridge,step,13.46,11.23,0xaeafb0);roofBand(step,south,11.83,11.26,0x535857);
  face('paint',0x71766e,[[x0,11.23,step],[x1,11.23,step],[x1,11.83,step],[x0,11.83,step]]);
  for(const u of [0,32]){face('boards',cream,[[u,9.85,n],[u,9.85,step],[u,11.23,step],[u,13.43,ridge]]);face('boards',cream,[[u,9.85,n],[u,13.43,ridge],[u,10.24,n]]);face('boards',cream,[[u,10.45,step],[u,10.45,south],[u,11.26,south],[u,11.83,step]]);}
  for(const [v,y] of [[n,10.24],[south,11.26]]){box('steel',0xa0a6a1,16.05,v,33.38,.19,y-.19,y+.02);}
  // Painted wood cornice under the south roof and actual rooftop plant.
  box('boards',cream,15.98,south-.37,32.1,.43,10.48,11.16);
  for(const x of [3.2,9.1,15.65,22.2,28.8]){
    const z=21.5,y=11.59;box('steel',0x848b87,x,z,1.37,1.43,y,y+.15);box('steel',0xe5e4d9,x,z,1.16,1.17,y+.15,y+.90);
    box('steel',0xb4b9b3,x,z,1.30,1.33,y+.90,y+1.03);for(let k=0;k<4;k++)box('paint',0x626e6c,x-.38+k*.25,z+.60,.10,.033,y+.30,y+.67);
  }
  obstacle(-.5,32.65,2,26.9,(x,z)=>z<=ridge?10.24+(13.46-10.24)*Math.min(1,Math.max(0,(z-n)/(ridge-n))):z<step?13.46-(13.46-11.23)*(z-ridge)/(step-ridge):11.83-(11.83-11.26)*(z-step)/(south-step));
  for(const x of [3.2,9.1,15.65,22.2,28.8])obstacle(x-.69,x+.69,20.8,22.2,12.63);
  // Multi-pane window rows on the city-recorded elevation. The narrow
  // panes are dark glass bounded by pale steel casements, not brown decals.
  function windowRun(axis,wall,center,y,w,h,steps,door=false){
    const P=(u,hh,out)=>axis==='z'?[u,hh,wall+out]:[wall+out,hh,u];
    const side=wall>14?1:-1,base=.12*side;
    const panel=(m,t,u,v,lo,hi,dep)=>face(m,t,[P(u,lo,dep),P(v,lo,dep),P(v,hi,dep),P(u,hi,dep)]);
    panel('paint',0xcacdc5,center-w/2-.10,center+w/2+.10,y-.09,y+h+.08,base);
    panel('glass',door?0x344949:0x485454,center-w/2,center+w/2,y,y+h,base+side*.025);
    panel('glass',door?0x566f76:0x697d81,center-w/2+.035,center+w/2-.035,y+h*.64,y+h-.028,base+side*.031);
    for(let i=1;i<steps;i++)panel('paint',0xbcc2b8,center-w*.5+w*i/steps-.033,center-w*.5+w*i/steps+.033,y,y+h,base+side*.05);
    panel('paint',0xbec2b7,center-w*.5,center+w*.5,y+h*.60,y+h*.60+.043,base+side*.05);
  }
  for(const x of [1.7,5.2,8.9,12.6,16.4,20.3,24.3,28.1,30.9])windowRun('z',26.50,x,9.49,2.00,.89,4);
  for(const x of [4.1,8.7,13.2,17.1,22.1,26.2,30.3])windowRun('z',2.58,x,8.74,1.76,1.11,3);
  for(const v of [6.2,10.7,16.2])windowRun('x',32.1,v,7.49,1.64,1.12,3);
  for(const x of [4.4,8.2,23.1,28.5])windowRun('z',26.61,x,4.3,1.65,1.64,3);
  // Lower offices sit on the south-west side, below the old dance hall.
  box('boards',0xe1dbce,5.6,30.25,11.9,6.65,2.76,5.52);box('steel',0x717977,5.6,30.25,12.45,7.04,5.52,5.72);
  for(const x of [.75,3.2,5.65,8.3,10.35])windowRun('z',33.58,x,3.42,1.40,1.28,2);
  obstacle(-.67,11.8,26.7,33.8,5.73);
  // Lake-facing service wing and the open restaurant terrace follow the 2023
  // roof breaks. Three little tents/parasols protect only their own tables.
  box('boards',0xd4cfc0,42.4,17.8,20.1,15.7,2.76,6.13);
  box('boards',0xd7d3c5,39.7,5.8,14.8,6.40,2.75,5.12);
  for(const x of [35.0,38.6,42.1,45.2,49.3])windowRun('z',25.72,x,3.50,2.17,1.77,3);
  for(const z of [10.9,14.1,17.4,20.7,24.4])windowRun('x',52.51,z,3.48,2.19,1.77,3);
  for(let x=33.7;x<45.8;x+=2.7)windowRun('z',2.55,x,3.42,1.85,1.12,2);
  // Lower, irregular business roofs: a southward-shedding silver roof adjoins
  // a flat service roof. The equipment fence and roof vents are in the aerial.
  // Folded standing seams follow the falls of the two actual roof planes.
  function sheetRoof(end,z0,z1,h0,h1){
    const N=Math.ceil((end-32)/.71),run=Math.hypot(z1-z0,h1-h0)/2.4;
    for(let j=0;j<N;j++){
      const a=32+(end-32)*j/N,b=32+(end-32)*(j+1)/N;
      const col=[0x9a9f9d,0x929997,0x9ca19d,0x929896,0x939a98][(j*7+Math.floor(j/4))%5];
      face(roofSheet?'roof':'steel',col,[[a,h0,z0],[a,h1,z1],[b,h1,z1],[b,h0,z0]],
        [[a/3.2,0],[a/3.2,run],[b/3.2,run],[b/3.2,0]]);
      beam([a,h0+.026,z0],[a,h1+.026,z1],.046,.068,0x727d80);
    }
    beam([end,h0,z0],[end,h1,z1],.11,.13,0x798385);
  }
  sheetRoof(52.75,11.72,26.05,7.6,6.39);
  sheetRoof(47.75,2.01,11.72,5.44,7.6);
  box('steel',0xaab1ae,42.375,11.72,20.75,.27,7.55,7.71);
  beam([32.17,7.67,11.72],[32.17,6.46,26.05],.20,.14,0x5a6566);
  obstacle(32,52.85,11.57,11.86,7.72);
  obstacle(32,32.29,11.72,26.05,(x,z)=>7.74-1.21*(z-11.72)/14.33);
  for(const x of [32.13,52.5])face('boards',0xdcd9ca,[[x,5.97,10.4],[x,5.97,25.75],[x,6.4,25.75],[x,7.57,11.72]]);
  box('steel',0xbac1ba,42.43,25.95,20.80,.15,6.20,6.40);
  box('steel',0xa6aaa2,41.7,7.9,11.35,4.4,5.89,6.12);
  for(const x of [36.1,47.3])box('steel',0x797e76,x,7.94,.085,4.42,6.11,6.83);
  for(const z of [5.78,10.11])box('steel',0x797e76,41.7,z,11.36,.082,6.11,6.83);
  for(const x of [38.2,41.7,45.1]){box('steel',0xa2a69c,x,7.9,1.04,1.02,6.07,6.75);box('steel',0xd1d1c2,x,7.9,1.25,1.17,6.75,6.86);}
  for(const [x,z,hi] of [[35.7,18.2,7.56],[43,19,7.43],[48.9,15.7,7.84]]){box('steel',0xaaa9a0,x,z,.36,.36,hi-.68,hi);box('steel',0xd2cdba,x,z,.53,.51,hi,hi+.095);obstacle(x-.27,x+.27,z-.26,z+.26,hi+.10);}
  obstacle(36.04,47.35,5.70,10.16,6.87);
  obstacle(32,52.84,11.72,26.05,(x,z)=>7.67-(7.60-6.39)*Math.max(0,z-11.72)/(26.05-11.72));
  obstacle(32,47.75,2.0,11.72,(x,z)=>5.51+(7.60-5.44)*(z-2.01)/(11.72-2.01));
  // The waterfront restaurant has outdoor seating around the three blue roofs.
  // Tables are grouped against their service wall, with a walkway at the rail.
  function chair(x,z,dir){
    box('deck',0x88795e,x,z,.45,.43,3.13,3.20);
    box('deck',0xa49a84,x,z+dir*.19,.44,.061,3.17,3.58);
    for(const l of [-1,1])box('steel',0x6b6c60,x+l*.16,z,.046,.30,2.76,3.14);
  }
  function table(x,z){
    box('deck',0xbeb28e,x,z,.99,.70,3.44,3.50);
    box('steel',0x686c61,x,z,.10,.10,2.76,3.44);chair(x,z+.59,1);chair(x,z-.59,-1);
  }
  for(const [x,z] of [[54.3,3.9],[55.9,7.8],[54.1,11.4],[55.9,15.4],[54.3,19.4],[55.8,22.7],[53.5,25.3],[45.6,27.4],[41.7,27.4],[36.7,27.4],[24,31.0],[19.9,31.0]])table(x,z);
  // The lake-side party deck stands above moored craft. Its black balustrade
  // can be seen through, preserving the waterline and the open support posts.
  function rail(a,b,step=2.25){
    const dx=b[0]-a[0],dz=b[1]-a[1],N=Math.max(1,Math.ceil(Math.hypot(dx,dz)/step));
    for(let j=0;j<=N;j++){const x=a[0]+dx*j/N,z=a[1]+dz*j/N;box('steel',0x566163,x,z,.065,.065,2.74,3.82);}
    for(const y of [3.08,3.43,3.82])beam([a[0],y,a[1]],[b[0],y,b[1]],.054,.055,0x556062);
  }
  rail([.5,33.90],[26.9,33.9]);rail([27,33.9],[27,29.2]);rail([27,29.2],[58.1,28.7]);rail([58.2,28.7],[57.9,.48]);rail([57.9,.48],[31.9,.30]);
  function tent(x,z,sx,sz,col){
    const y=5.00,peak=5.91,dx=sx/2,dz=sz/2;const per=[[x-dx,z-dz],[x+dx,z-dz],[x+dx,z+dz],[x-dx,z+dz]];
    for(let i=0;i<4;i++){const a=per[i],b=per[(i+1)%4];box('steel',0xbcbbae,a[0],a[1],.055,.055,2.82,y-.2);
      face('paint',i%2?col:blue,[[a[0],y,a[1]],[b[0],y,b[1]],[x,peak,z]]);
      face('paint',shadowBlue,[[a[0],y-.19,a[1]],[b[0],y-.19,b[1]],[b[0],y,b[1]],[a[0],y,a[1]]]);}
    obstacle(x-dx,x+dx,z-dz,z+dz,peak);
  }
  for(const [x,z,l,w] of [[55.4,3.7,4.4,4.4],[54.8,15.4,5.3,7.4],[55.15,25.65,4.65,4.35]])tent(x,z,l,w,0x2678ab);
  const sign=document.createElement('canvas');sign.width=768;sign.height=192;const dc=sign.getContext('2d');dc.fillStyle='#e0d8c3';dc.fillRect(0,0,768,192);dc.fillStyle='#7c465f';dc.fillRect(13,11,742,170);
  dc.strokeStyle='#d9cfc1';dc.lineWidth=3;dc.strokeRect(24,21,720,150);dc.textAlign='center';dc.fillStyle='#f2e8d5';dc.font='bold 52px Georgia, serif';dc.fillText('WINNIPESAUKEE',384,80);dc.font='bold 47px Georgia, serif';dc.fillText('PIER',384,135);dc.font='15px Georgia, serif';dc.fillText('WEIRS BEACH  ·  EST. 1925',384,158);
  const logo=new T.CanvasTexture(sign);logo.colorSpace=T.SRGBColorSpace;materials.sign=new T.MeshStandardMaterial({map:logo,side:T.DoubleSide,roughness:.84,vertexColors:true});
  face('sign',0xffffff,[[17.8,6.90,26.85],[27.55,6.90,26.85],[27.55,8.75,26.85],[17.8,8.75,26.85]],[[0,0],[1,0],[1,1],[0,1]]);
  // The second OSM object is explicitly building=roof, layer=1. Three barrel
  // awnings and widely spaced columns leave both long sides and the ends open.
  const slip=records[1],cx=slip.reduce((a,p)=>a+p[0]/4,0)-ox,cz=slip.reduce((a,p)=>a+p[1]/4,0)-oz;
  const ux=-.1735,uz=.98484,xf=(u,v,y)=>[cx+ux*u-uz*v,y,cz+uz*u+ux*v],map=(u,y,v)=>xf(u,v,y);
  box('deck',0xb1a996,0,4.41,29.82,.83,.29,.56,map);
  for(const u of [-14.5,-5.0,4.96,14.5])box('deck',0xb5b09d,u,0,.59,8.45,.23,.52,map);
  for(const [mid,len] of [[-9.95,9.53],[0,9.44],[9.92,9.46]]){
    const W=4.36,eave=2.81,height=1.05,N=10,Z=[];
    for(let j=0;j<=N;j++){const t=-1+j*2/N;Z.push([t*W,eave+height*(1-t*t)]);}
    for(let j=0;j<N;j++){const [a,ya]=Z[j],[b,yb]=Z[j+1];face('paint',j<4?0x1767ad:0x2f79b2,[xf(mid-len/2,a,ya),xf(mid+len/2,a,ya),xf(mid+len/2,b,yb),xf(mid-len/2,b,yb)]);
      for(const tip of [-1,1])beam(xf(mid+tip*len/2,a,ya-.045),xf(mid+tip*len/2,b,yb-.045),.044,.057,0xa7b2b1);
    }
    for(const v of [-W,W]){
      beam(xf(mid-len/2,v,eave-.037),xf(mid+len/2,v,eave-.037),.066,.07,0x5d6563);
      for(const u of [-.45,.45])box('steel',0x909a96,mid+u*len,v,.10,.10,.34,eave,map);
    }
  }
  const boat=(u,v,rotate)=>{
    const P=(a,b,h)=>xf(u+a*rotate,v+b*rotate,h),H=[[2.94,0],[2.2,.86],[-1.84,1.02],[-2.70,.78],[-2.70,-.78],[-1.84,-1.02],[2.2,-.86]];
    for(let i=0;i<H.length;i++){const a=H[i],b=H[(i+1)%H.length];face('paint',0xcdd0c3,[P(a[0],a[1],.48),P(b[0],b[1],.48),P(b[0]*.84,b[1]*.57,.02),P(a[0]*.84,a[1]*.57,.02)]);}
    const poly=T.ShapeUtils.triangulateShape(H.map(v=>new T.Vector2(...v)),[]);for(const ids of poly)face('paint',0xb1b4a4,ids.map(k=>P(H[k][0],H[k][1],.48)));
    face('glass',0x526c79,[P(.85,-.72,.56),P(.85,.72,.56),P(.42,.61,1.05),P(.42,-.61,1.05)]);
    for(const y of [-.49,.49]){const p=P(-.45,y,.58);box('paint',0xcccdc3,p[0],p[2],.67,.36,.48,.72);}
  };
  boat(-8.9,-1.25,1);boat(1.15,-.72,-1);boat(10.2,-1,1);
  // A visiting lake cruiser, illustrative rather than a permanent survey feature.
  // Station widths narrow at the chine and the sheer rises towards the bow.
  const bx=61.58,bz=16.3,navy=0x17394e,bright=0xece8d9,chrome=0x9dacab;
  const stations=[[-6.8,1.72,1.09],[-6.3,2,1.14],[-4,2.13,1.18],[0,2.16,1.25],[2.9,1.95,1.37],[5,1.46,1.57],[6.65,.55,1.81],[7.18,.025,1.91]];
  const P=(s,d,h)=>[bx+d,h,bz+s];
  const edge=(i,side,k)=>{
    const [s,w,h]=stations[i],t=[-.33,.12,h-.22,h-.16,h-.08,h][k];
    return P(s*(k===0?.91:k===1?.96:1),side*w*[.67,.85,.986,1,1,.98][k],t);
  };
  for(let i=1;i<stations.length;i++){
    const Q=(a,b)=>edge(i-1,a,b),R=(a,b)=>edge(i,a,b);
    for(const side of [-1,1]){
      for(let k=0;k<5;k++)face('paint',[0x292e2f,navy,0xc79a58,navy,bright][k],[Q(side,k),R(side,k),R(side,k+1),Q(side,k+1)]);
      const A=Q(side,5),B=R(side,5),lift=p=>[p[0],p[1]+.61,p[2]];
      beam(A,B,.108,.095,bright);
      beam(A,lift(A),.044,.044,chrome);beam(lift(A),lift(B),.044,.044,chrome);
    }
    face('deck',0xa8845e,[Q(-1,5),Q(1,5),R(1,5),R(-1,5)],[[0,0],[1.8,0],[1.8,1],[0,1]]);
  }
  for(const i of [0,stations.length-1])for(let k=0;k<5;k++)face('paint',navy,[edge(i,-1,k),edge(i,1,k),edge(i,1,k+1),edge(i,-1,k+1)]);
  const cabin=(mat,c,s,d,w,l,lo,hi)=>box(mat,c,bx+d,bz+s,w,l,lo,hi);
  cabin('paint',bright,-.5,0,3.54,7.68,1.09,2.04);
  cabin('glass',0x254553,-.72,0,3.29,6.95,2.04,3.23);
  cabin('paint',bright,-.8,0,3.77,7.67,3.23,3.42);
  cabin('steel',chrome,-.75,0,3.33,6.98,2.22,2.29);
  for(const side of [-1,1]){
    for(const s of [-4.14,-2.65,-1.13,.43,1.64,2.7])cabin('paint',bright,s,side*1.637,.135,.13,2.03,3.24);
    for(const s of [-3,-1.5,0,1.5])cabin('glass',0x253841,s,side*1.776,.026,.87,1.55,1.83);
    cabin('deck',0x815735,-5.45,side*1.37,.65,1.89,1.14,1.52);
    cabin('paint',cream,-5.45,side*1.37,.68,1.91,1.52,1.66);
  }
  face('glass',0x375c70,[P(3.27,-1.64,2.04),P(3.27,1.64,2.04),P(2.79,1.61,3.23),P(2.79,-1.61,3.23)]);
  for(const side of [-1,1]){
    face('glass',0x294451,[P(2.74,1.64*side,2.04),P(3.27,1.64*side,2.04),P(2.79,1.61*side,3.23)]);
    for(const d of [.54,1.64])beam(P(3.29,d*side,2.04),P(2.81,d*side,3.23),.068,.065,bright);
  }
  cabin('paint',cream,4.53,0,.99,1.08,1.43,1.65);
  cabin('glass',0x28424f,4.53,0,.80,.92,1.65,1.69);
  cabin('steel',smoke,-.9,0,.25,.21,3.42,4.46);
  cabin('paint',bright,-.9,0,1.7,.21,4.46,4.64);
  for(const s of [-2.85,1.11])cabin('paint',0xc6c9bf,s,0,1.02,.91,3.42,3.68);
  for(const s of [-4.7,3.2]){
    const z=bz+s;
    box('deck',0x78624e,58.79,z,.27,.29,-.32,2.81);
    beam([58.79,2.38,z],P(s+Math.sign(s),s<0?-2:-1.67,s<0?1.13:1.53),.059,.059,0xc2b191,'deck');
    obstacle(58.55,58.99,z-.15,z+.15,2.82);
    obstacle(58.79,60,z-1,z+1,2.4);
  }
  // Follow the actual narrowing bow and rail height through low passes.
  for(let i=1;i<stations.length;i++){
    const [s,w,h]=stations[i-1],[t,W,H]=stations[i];
    obstacle(bx-2.22,bx+2.22,bz+s,bz+t,(x,z)=>{
      const u=(z-bz-s)/(t-s),width=w+(W-w)*u;
      if(Math.abs(x-bx)>width+.05)return -Infinity;
      return h+(H-h)*u+(Math.abs(x-bx)>width-.12?.65:.07);
    });
  }
  obstacle(bx-.5,bx+.5,bz+3.99,bz+5.07,1.7);
  for(const side of [-1,1])obstacle(bx+side*1.37-.35,bx+side*1.37+.35,bz-6.41,bz-4.49,1.67);
  obstacle(bx-1.77,bx+1.77,bz+3.06,bz+3.35,(x,z)=>Math.max(2.04,3.23-(z-bz-2.81)*2.48));
  obstacle(bx-1.9,bx+1.9,bz-4.64,bz+3.06,3.69);
  obstacle(bx-.86,bx+.86,bz-1.02,bz-.78,4.65);
  for(const [mat,b] of Object.entries(bins)){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));g.setAttribute('uv',new T.Float32BufferAttribute(b.u,2));g.setAttribute('color',new T.Float32BufferAttribute(b.c,3));g.computeVertexNormals();g.computeBoundingSphere();const mesh=new T.Mesh(g,materials[mat]);mesh.name='Weirs historic pier · '+mat;mesh.receiveShadow=true;root.add(mesh);report.draws++;}
  return function pierHeight(x,z){
    const u=x-ox,v=z-oz;let y=-Infinity;
    if(u>=-5.6&&u<=58.7&&v>=-.48&&v<=34){
      let hit=false;for(let i=0,j=terrace.length-1;i<terrace.length;j=i++){
        const a=terrace[i],b=terrace[j];if((a[1]>v)!==(b[1]>v)&&u<(b[0]-a[0])*(v-a[1])/(b[1]-a[1])+a[0])hit=!hit;
      }if(hit)y=2.75;
    }
    if(u>=-5.6&&u<=64&&v>=-.48&&v<=34)for(const o of obstacles)if(u>=o.x0&&u<=o.x1&&v>=o.z0&&v<=o.z1)y=Math.max(y,typeof o.h==='function'?o.h(u,v):o.h);
    const dx=u-cx,dz=v-cz,along=dx*ux+dz*uz,across=-dx*uz+dz*ux;
    if(Math.abs(along)<=14.95&&Math.abs(across)<=4.4){const nearest=Math.abs(along+9.95)<4.77||Math.abs(along)<4.72||Math.abs(along-9.92)<4.74;if(nearest)y=Math.max(y,2.81+1.05*(1-(across/4.36)**2));else if(across>3.97)y=Math.max(y,.56);}
    return Number.isFinite(y)?waterLevel+y+.04:-Infinity;
  };
};
