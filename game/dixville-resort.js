// The 1918 Hampshire House faces Lake Gloriette. Coordinates along the long wing
// increase southeast; surveyed heights below are absolute metres in the 3DEP datum.
window.makeDixvilleHampshireHouse=function(T,{material,image,tri,face,block,scene}){
  const heading=55*Math.PI/180,co=Math.cos(heading),si=Math.sin(heading);
  function point(u,y,v){return [-178+co*u-si*v,y,-336+si*u+co*v];}
  // Window openings in the flat half of the sheet, in its 1024 by 1000 pixels:
  // [left, right, head, sill] for each of the eight cells.
  const openings=[0,1,2,3,4,5,6,7].map(cell=>{
    const row=Math.floor(cell/2),shift=(cell%2)*256;
    const spans=row<2?[[598,681]]:row===2?[[606,674]]:[[560,621],[658,719]];
    const [head,sill]=[[55,209],[305,459],[555,709],[805,945]][row];
    return spans.map(([l,r])=>[l+shift,r+shift,head,sill]);
  });
  // The scanned plaster is one even tone and the windows lie flat on it. Add
  // the shaded reveals, sill lines, rain streaks and grain of a real wall.
  function weather(map){
    const source=map.image,sheet=document.createElement('canvas');
    sheet.width=source.width;sheet.height=source.height;
    const g=sheet.getContext('2d');g.drawImage(source,0,0);
    let seed=9157;const random=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
    const fade=(x,y,w,h,color,strength)=>{
      const ramp=g.createLinearGradient(0,y,0,y+h);
      ramp.addColorStop(0,'rgba('+color+','+strength+')');ramp.addColorStop(1,'rgba('+color+',0)');
      g.fillStyle=ramp;g.fillRect(x,y,w,h);
    };
    for(const cell of openings)for(const [l,r,head,sill] of cell){
      const left=l+12,right=r-19,bottom=sill-36;
      fade(left,head+1,right-left,36,'6,8,10',.78);
      g.fillStyle='rgba(6,8,10,.50)';g.fillRect(left,head+1,6,bottom-head);
      g.fillStyle='rgba(238,234,222,.62)';g.fillRect(l-3,sill-8,r-l+6,6);
      fade(l-3,sill-2,r-l+6,13,'38,34,28',.58);
      g.fillStyle='rgba(24,40,58,.55)';g.fillRect(left,head+1,right-left,bottom-head);
      for(let x=l-2;x<r;x+=4+random()*7)fade(x,sill+3,2+random()*4,14+random()*24,'78,68,52',.03+.05*random());
    }
    const width=sheet.width/2,pixels=g.getImageData(width,0,width,sheet.height),data=pixels.data;
    const coarse=Array.from({length:33*65},()=>random()-.5);
    for(let y=0;y<sheet.height;y++)for(let x=0;x<width;x++){
      const u=x/width*32,v=y/sheet.height*64,i=Math.min(31,u|0),j=Math.min(63,v|0),s=u-i,t=v-j,k=j*33+i;
      const patch=(coarse[k]*(1-s)+coarse[k+1]*s)*(1-t)+(coarse[k+33]*(1-s)+coarse[k+34]*s)*t;
      const change=patch*4+(random()-.5)*5,at=4*(y*width+x);
      data[at]+=change;data[at+1]+=change;data[at+2]+=change*.9;
    }
    g.putImageData(pixels,width,0);
    map.image=sheet;map.needsUpdate=true;
  }
  const frontage=material(0xf8f5ed,image('hampshire-frontage.webp',weather));
  frontage.name='Hampshire House · lake-facing plaster and windows';
  frontage.map.wrapS=frontage.map.wrapT=T.ClampToEdgeWrapping;
  const tile=material(0xffffff,image('hampshire-tile.webp'));
  tile.name='Hampshire House · copper-red clay roofs';
  tile.normalMap=image('hampshire-tile-normal.webp');tile.normalMap.colorSpace=T.NoColorSpace;
  tile.normalScale.set(.52,.52);tile.roughness=.82;
  const stucco=material(0xbdb7aa),ledge=material(0xa49c90),copper=material(0x505551);
  const iron=material(0x383f3c),membrane=material(0x525455),wallShadow=material(0x5a544c);
  for(const [m,part] of [[stucco,'stucco'],[ledge,'ledges'],[copper,'copper flashing'],
      [iron,'ironwork'],[membrane,'membrane roof'],[wallShadow,'window reveals']]){
    m.name='Hampshire House · '+part;
  }
  const glass=material(0x6d7a86);
  glass.transparent=true;glass.opacity=.17;glass.depthWrite=false;glass.roughness=.25;
  scene.userData.buildingLight.glaze(glass,.73);
  glass.name='Hampshire House · reflected sky in lake-end sash';
  const roofing=new Map(),roofCell=6;
  const uv=(x,y)=>[(x-315)/670,1-(y-180)/713];
  function mapped(m,a,b,c,d,st){
    tri(m,a,b,c,[...st[0],...st[1],...st[2]]);tri(m,a,c,d,[...st[0],...st[2],...st[3]]);
  }
  function roofTriangle(m,a,b,c,st){
    tri(m,a,b,c,st);
    const minX=Math.floor(Math.min(a[0],b[0],c[0])/roofCell),maxX=Math.floor(Math.max(a[0],b[0],c[0])/roofCell);
    const minZ=Math.floor(Math.min(a[2],b[2],c[2])/roofCell),maxZ=Math.floor(Math.max(a[2],b[2],c[2])/roofCell);
    const det=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);if(Math.abs(det)<.0001)return;
    const t={a,b,c,det};
    for(let j=minZ;j<=maxZ;j++)for(let i=minX;i<=maxX;i++){
      const key=i+j*65536;if(!roofing.has(key))roofing.set(key,[]);roofing.get(key).push(t);
    }
  }
  function roofQuad(m,a,b,c,d){
    const length=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);if(length<.002)return;
    const along=b.map((n,i)=>(n-a[i])/length),offset=d.map((n,i)=>n-a[i]);
    const dot=(x,y)=>x[0]*y[0]+x[1]*y[1]+x[2]*y[2];
    const skew=dot(along,offset),rise=offset.map((n,i)=>n-skew*along[i]);
    const width=Math.hypot(...rise);if(width<.001)return;
    const up=rise.map(n=>n/width),st=p=>{const v=p.map((n,i)=>n-a[i]);return [dot(v,along)/2,dot(v,up)/2];};
    roofTriangle(m,a,b,c,[...st(a),...st(b),...st(c)]);roofTriangle(m,a,c,d,[...st(a),...st(c),...st(d)]);
  }
  function ridge(a,b){
    const dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);if(length<.06)return;
    const nx=-dz*.075/length,nz=dx*.075/length;
    const edge=(p,s)=>[p[0]+s*nx,p[1]+.027+(.072*(1-Math.abs(s))),p[2]+s*nz];
    face(tile,edge(a,-1),edge(b,-1),edge(b,0),edge(a,0),length/2,.12);
    face(tile,edge(a,0),edge(b,0),edge(b,1),edge(a,1),length/2,.12);
  }
  function box(f,u,v,w,length,depth,height,m){
    const g=(i,y,j)=>f(u+i,y,w+j);block(g,length,depth,v,v+height,m,m);
  }
  function localFrame(u,v,angle=0){
    const ax=Math.cos(angle),az=Math.sin(angle);
    return (i,y,j)=>point(u+ax*i-az*j,y,v+az*i+ax*j);
  }
  function ring(f,length,width,y){
    return [[-length/2,-width/2],[length/2,-width/2],[length/2,width/2],[-length/2,width/2]].map(([u,v])=>f(u,y,v));
  }
  function eaves(f,l,d,y,offset=.23){
    const a=ring(f,l-.24,d-.24,y-.23),b=ring(f,l,d,y-.03),c=ring(f,l,d,y+offset);
    for(let i=0;i<4;i++){const j=(i+1)%4;face(wallShadow,a[i],a[j],b[j],b[i]);face(copper,b[i],b[j],c[j],c[i]);}
  }
  function hip(f,l,d,y,rise,plateau=.05){
    const a=ring(f,l,d,y),small=ring(f,Math.max(.03,l*plateau),Math.max(.03,d*plateau),y+rise);
    for(let i=0;i<4;i++){const j=(i+1)%4;roofQuad(tile,a[i],a[j],small[j],small[i]);ridge(a[i],small[i]);}
    roofQuad(plateau>.25?membrane:tile,...small);
    eaves(f,l,d,y-.04,.06);
  }
  const floors=[562,564.72,568.07,571.45,574.85,578.23,581.64,585.02,588.35,591.64,594.13];
  function wallSide(a,b,bottom,top,bayWidth,seed=0,turn=1){
    const dx=b[0]-a[0],dz=b[2]-a[2],count=Math.max(1,Math.round(Math.hypot(dx,dz)/bayWidth));
    for(let k=0;k<floors.length-1;k++){
      const low=Math.max(floors[k],bottom),high=Math.min(floors[k+1],top);if(high<=low)continue;
      for(let i=0;i<count;i++){
        const start=i/count,end=(i+1)/count,span=floors[k+1]-floors[k];
        const here=(f,y)=>[a[0]+f*dx,y,a[2]+f*dz];
        const cell=(seed+i+k*3)%8,st=(u,y)=>[.5+.25*((cell%2)+.006+.988*u),1-.25*(Math.floor(cell/2)+.995-.99*(y-floors[k])/span)];
        mapped(frontage,here(start,low),here(end,low),here(end,high),here(start,high),[st(0,low),st(1,low),st(1,high),st(0,high)]);
        // Glass that catches the sky, and solid sills and heads that shade it.
        const run=Math.hypot(dx,dz),nx=turn*dz/run,nz=-turn*dx/run,row=Math.floor(cell/2);
        for(const [l,r,head,sill] of openings[cell]){
          const along=x=>start+(end-start)*((x-512)/256-(cell%2)-.006)/.988;
          const height=y=>floors[k]+span*(row+.995-y/250)/.99;
          const at=(x,y,off)=>{const f=along(x);return [a[0]+f*dx+nx*off,y,a[2]+f*dz+nz*off];};
          const ledgeAt=(y0,y1,depth)=>{
            if(y0<low||y1>high)return;
            const x0=l-4,x1=r+4;
            face(ledge,at(x0,y0,depth),at(x1,y0,depth),at(x1,y1,depth),at(x0,y1,depth));
            face(ledge,at(x0,y1,0),at(x1,y1,0),at(x1,y1,depth),at(x0,y1,depth));
            face(wallShadow,at(x0,y0,0),at(x1,y0,0),at(x1,y0,depth),at(x0,y0,depth));
          };
          ledgeAt(height(sill)-.05,height(sill)+.06,.17);
          ledgeAt(height(head)+.01,height(head)+.15,.12);
          const g0=height(sill-36),g1=height(head+2);
          if(g0>=low&&g1<=high)face(glass,at(l+12,g0,.05),at(r-19,g0,.05),at(r-19,g1,.05),at(l+12,g1,.05));
        }
      }
    }
  }
  function chamber(f,l,d,top,skip=-1,bottom=562,bays=3.8){
    const r=ring(f,l,d,top);
    for(let i=0;i<4;i++)if(i!==skip)wallSide(r[i],r[(i+1)%4],bottom,top,bays,i);
  }
  const body=localFrame(17.55,-3.12);
  chamber(body,59.9,13.12,585.14,1);
  // The roof between the court towers has two terracotta slopes and a narrow
  // flat membrane running the length of the building. Lower gabled dormers
  // spring directly out of the slopes on the park and carriage sides.
  const main=localFrame(11.1,-3);
  const low=ring(main,49.5,15.35,585.22),cap=ring(main,49.5,4.2,589.15);
  roofQuad(tile,low[0],low[1],cap[1],cap[0]);roofQuad(tile,low[2],low[3],cap[3],cap[2]);roofQuad(membrane,...cap);
  for(const sign of [-1,1])for(const u of [-7.7,7.8,14.4,28.9]){
    const f=localFrame(u,-3+sign*5.77);chamber(f,3.45,3.2,588.18,-1,585.1,4.6);
    hip(f,3.87,3.7,588.2,1.15,.075);
  }
  const rear=localFrame(-12.7,3.9,.508);
  chamber(rear,18.3,17.1,585.78);hip(rear,18.95,17.7,585.84,3.15,.22);
  const end=localFrame(40.98,-3.02);
  chamber(end,13.25,14.28,585.26,1);hip(end,14.2,15.0,585.28,6.64,.43);
  for(const side of [-1,1])for(const along of [-4.5,.08,4.65]){
    const f=localFrame(41+along,-3.0+side*5.65);chamber(f,3.35,3.0,588.86,-1,584.9,4.6);
    hip(f,3.77,3.55,588.93,1.85,.06);
  }
  // Centers, bearings and hip slopes of all eight towers were independently
  // fitted to first returns from the 2015 laser survey. Sizes include the
  // lowest part of the eave just below the fitted top-plane samples.
  const towers=[
    [-13.444,-3.148,.495,8.88,8.34,593.47,596.645],[-18.676,6.495,.516,8.26,7.83,591.26,594.279],
    [-9.799,11.407,.506,8.23,7.75,591.26,594.276],[1.436,-9.029,.004,7.87,7.81,591.29,594.109],
    [1.435,3.172,-.001,7.90,7.96,591.27,594.085],[22.590,-7.328,.005,8.23,8.17,591.29,593.988],
    [22.552,1.388,.008,7.92,7.94,591.28,594.077],[32.598,-3.891,-.018,6.94,5.43,594.06,595.881]
  ];
  for(const [u,v,angle,l,d,y,peak] of towers){
    const f=localFrame(u,v,angle),high=y-.2;
    chamber(f,l-1.2,d-1.2,high,-1,562,4.6);
    hip(f,l,d,y,peak-y,.015);
    // Paired brackets under the broad hipped eave are legible against stucco.
    for(const side of [-1,1])for(const k of [-.31,-.22,.22,.31]){
      box(f,l*k,high-.62,side*(d-.96)/2,.14,.34,.64,copper);
      box(f,side*(l-.96)/2,high-.62,d*k,.34,.14,.64,copper);
    }
    box(f,0,high-1.97,0,l-1.04,d-1.06,.115,copper);
  }

  // The photographer stood across Gloriette looking almost directly at the
  // front. Its surveyed balconies and paired projecting three-window bays
  // receive the rectified frontage rather than a camera-facing photograph.
  const frontY=pixel=>564.78+(888-pixel)*.03855;
  const frontV=pixel=>4.12-(pixel-315)*14.93/335;
  function facade(xPixel,yPixel,depth){return point(depth,frontY(yPixel),frontV(xPixel));}
  function facePanel(x0,x1,y0,y1,d0,d1){
    mapped(frontage,facade(x0,y1,d0),facade(x1,y1,d1),facade(x1,y0,d1),facade(x0,y0,d0),
      [uv(x0,y1),uv(x1,y1),uv(x1,y0),uv(x0,y0)]);
  }
  // On the long flanks the wall is set behind the eaves. Full-height angled
  // window bays project toward the lawn and brook beneath the roof dormers.
  for(const side of [-1,1])for(const centerU of [8.4,15.3,29.0,38.7,44.0]){
    const baseV=-3.12+side*6.56,outer=baseV+side*.59;
    const verts=[[centerU-2.07,baseV],[centerU-1.43,outer],[centerU+1.43,outer],[centerU+2.07,baseV]];
    for(let i=0;i<3;i++){
      const a=point(verts[i][0],562,verts[i][1]),b=point(verts[i+1][0],562,verts[i+1][1]);
      if(i===1)wallSide(a,b,562,584.86,3.0,6,-side);
      else face(stucco,a,b,[b[0],584.86,b[2]],[a[0],584.86,a[2]]);
    }
    for(const y of [568.02,571.41,574.8,578.18,581.59,584.81]){
      const f=localFrame(centerU,outer);
      box(f,0,y,side*.027,3.03,.16,.075,ledge);
    }
    const left=point(centerU-2.05,585.03,baseV),right=point(centerU+2.05,585.03,baseV);
    roofQuad(tile,left,right,point(centerU+1.49,584.91,outer+side*.065),point(centerU-1.49,584.91,outer+side*.065));
  }
  const frontProfile=[[315,47.08],[333,47.23],[348,47.79],[422,47.79],[439,47.21],[447,47.03],[515,47.03],[526,47.22],[539,47.79],[610,47.79],[627,47.21],[650,47.08]];
  for(let i=1;i<frontProfile.length;i++){
    const [x0,d0]=frontProfile[i-1],[x1,d1]=frontProfile[i];
    facePanel(x0,x1,280,892,d0,d1);
  }
  const facadeDepth=x=>{
    const i=frontProfile.findIndex(p=>p[0]>=x),a=frontProfile[Math.max(0,i-1)],b=frontProfile[i];
    return a[1]+(b[1]-a[1])*(x-a[0])/Math.max(.01,b[0]-a[0]);
  };
  // The historical color transparency supplies the sash. A separate thin
  // glazing face catches the actual moving Dixville sky as the eagle banks.
  for(const [y0,y1] of [[384,423],[466,501],[542,580],[626,666],[711,752],[801,855]]){
    for(const [xc,width] of [[360,11.2],[391,21.2],[425,10.6],[537,10.8],[569,21.6],[606,11.1]]){
      const l=xc-width/2,r=xc+width/2,dl=facadeDepth(l)+.016,dr=facadeDepth(r)+.016;
      face(glass,facade(l,y1,dl),facade(r,y1,dr),facade(r,y0,dr),facade(l,y0,dl));
      const sill=localFrame(facadeDepth(xc)+.04,frontV(xc));
      box(sill,.02,frontY(y1)-.044,0,.14,(width+4)*14.93/335,.064,ledge);
    }
  }
  function gable(center){
    const offset=center-382;
    const outline=[[337,345],[337,286],[342,282],[342,254],[350,244],[353,240],[353,231],[361,229],[362,224],[367,221],[369,214],[375,209],[378,196],[383,193],[391,197],[395,211],[402,217],[402,223],[408,229],[412,230],[412,236],[420,242],[426,247],[430,253],[430,282],[437,284],[437,345]];
    for(let i=1;i<outline.length;i++){
      const [ax,ay]=outline[i-1],[bx,by]=outline[i],x=ax+offset,x2=bx+offset;if(x===x2)continue;
      const heel=345,front=47.82,back=47.50;
      mapped(frontage,facade(x,heel,front),facade(x2,heel,front),facade(x2,by,front),facade(x,ay,front),[uv(x,heel),uv(x2,heel),uv(x2,by),uv(x,ay)]);
      face(copper,facade(x,ay,front),facade(x2,by,front),facade(x2,by,back),facade(x,ay,back));
    }
  }
  gable(382);gable(565);
  const centralDormer=localFrame(46.53,frontV(477));
  box(centralDormer,0,frontY(252),0,1.55,3.14,frontY(216)-frontY(252),stucco);
  hip(centralDormer,2.24,3.70,frontY(216),frontY(194)-frontY(216),.025);
  // The dormer's horizontal louver and vertical reveal come directly from
  // the same archival view as the paired gables. The roof is fully modeled.
  facePanel(442,512,216,252,47.317,47.317);
  const center=localFrame(47.05,frontV(482));
  for(const py of [445,523,603,691,770]){
    const y=frontY(py),length=3.05;
    box(center,.36,y-.13,0,.81,length,.13,ledge);
    box(center,.73,y+.78,0,.048,length,.047,iron);
    box(center,.73,y+.35,0,.034,length,.032,iron);
    for(let r=-1.46;r<=1.47;r+=.21)box(center,.73,y,r,.031,.029,.80,iron);
    for(const s of [-1,1])box(center,.38,y+.78,s*1.5,.76,.044,.047,iron);
  }
  const portico=localFrame(47.54,frontV(483));hip(portico,1.7,2.8,frontY(811),.64,.03);
  for(const side of [-1,1])box(portico,.55,564.7,side*1.08,.10,.13,frontY(811)-564.7,copper);
  const mast=point(32.598,601.06,-3.891);
  box(localFrame(32.598,-3.891),0,595.81,0,.082,.082,5.25,stucco);
  return function roofAt(x,z){
    if(x< -217||x> -122||z< -369||z> -275)return -Infinity;
    if(Math.hypot(x-mast[0],z-mast[2])<.13)return mast[1];
    const bin=roofing.get(Math.floor(x/roofCell)+65536*Math.floor(z/roofCell));let y=-Infinity;
    for(const {a,b,c,det} of bin||[]){
      const i=((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/det;
      const j=((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/det;
      if(i>=-.001&&j>=-.001&&i+j<=1.001)y=Math.max(y,i*a[1]+j*b[1]+(1-i-j)*c[1]);
    }
    return y;
  };
};

// The general Dixville atlas includes the shadows of buildings and trees where
// the ground should show gravel or turf. Replace only the georeferenced park
// colors. The existing regional light, sun and live canopy shadow still apply.
window.finishBalsamsGround=function(material,texture){
  material.uniforms.balsamsParkland={value:texture('hampshire-parkland.webp')};
  const before='float skyView=occ.g,relief=';
  // How much of a fragment is kept lawn, drive or hay. The wider landscape
  // layer reads it, so its coarse aerial picture does not paint over them.
  material.fragmentShader='\n#define BALSAMS_PARK\nfloat balsamsKeep=0.;\nuniform sampler2D balsamsParkland;\n'+material.fragmentShader.replace(before,`
    // Autumn turf and cut hay on the apron north of the registered
    // parkland. Keep the terrace photograph in its own survey footprint.
    float apron=1.-smoothstep(.64,1.,length((xz-vec2(-243.,-481.))/vec2(216.,154.)));
    if(apron>0.&&d<405.){
      vec2 slope=mat2(.883,.469,-.469,.883)*xz;
      vec4 hay=soilCapture(sod,slope*.176,6.);
      vec4 felt=soilCapture(sod,slope*.036+vec2(.27,.38),6.);
      float patchiness=smoothstep(.12,.58,lum(felt.rgb)+.30*(felt.a-.48));
      // Mowing passes, faded out before a stripe is a pixel wide.
      float phase=slope.x*1.72+.21*sin(.11*slope.y);
      float mown=cos(phase)*(1.-smoothstep(.55,1.7,fwidth(phase)));
      vec3 turf=mix(vec3(.170,.180,.070),vec3(.285,.235,.100),patchiness);
      float lightness=lum(c);
      float cover=smoothstep(.023,.11,lightness)*(1.-smoothstep(.42,.57,lightness));
      float light=.80+.34*lum(hay.rgb)+.10*hay.a+.045*clamp(mown*2.,-1.,1.);
      c=mix(c,turf*light*(.66+1.7*lightness),.88*apron*cover*(1.-smoothstep(300.,405.,d)));
      balsamsKeep=max(balsamsKeep,.8*apron*cover);
    }
    bool atHotel=xz.x> -380.&&xz.x< -68.&&xz.y> -432.&&xz.y< -172.;
    bool atHale=xz.x>=-68.&&xz.x<112.&&xz.y> -304.&&xz.y< -179.;
    if(atHotel||atHale){
      vec2 pixel=atHotel?(xz-vec2(-380.,-432.))*3.:(xz-vec2(-68.,-304.))*3.+vec2(0.,784.);
      vec4 park=texture2D(balsamsParkland,vec2(pixel.x/936.,1.-pixel.y/1160.));
      if(park.a>0.){
        // The survey photograph keeps paths, courts and the shape of each
        // lawn. Its blotches are mostly stripped tree crowns, so read the
        // grass from a smaller copy and give it mown turf instead.
        vec3 broad=texture2D(balsamsParkland,vec2(pixel.x/936.,1.-pixel.y/1160.),2.4).rgb;
        float grass=smoothstep(.046,.105,broad.g-broad.b)*smoothstep(.046,.105,park.g-park.b);
        vec3 lawn=mix(broad,vec3(.385,.430,.215),.52);
        vec2 mowing=xz-vec2(-230.,-300.);
        float phase=dot(mowing,vec2(.906,.423))*1.43+.35*sin(dot(mowing,vec2(-.423,.906))*.09);
        float stripe=clamp(cos(phase)*3.,-1.,1.)*(1.-smoothstep(.55,1.7,fwidth(phase)));
        vec3 paved=mix(park.rgb,broad,.55);
        vec2 yardUV=mat2(.91,.416,-.416,.91)*xz*.39;
        vec4 sward=soilCapture(sod,yardUV,6.);
        vec4 grit=soilCapture(sod,yardUV*1.53+vec2(.37,.16),10.);
        float local=1.-smoothstep(40.,190.,d);
        lawn*=1.+.050*stripe+local*(.26*(lum(sward.rgb)-.32)+.08*(sward.a-.50));
        paved*=1.+local*.20*(lum(grit.rgb)-.32);
        // Between the pool and the pond the photograph holds a glazed roof and
        // rows smeared out over the water, which read as a stain. Mow it instead.
        vec2 poolAt=xz-vec2(-191.1,-243.);
        poolAt=vec2(dot(poolAt,vec2(.61,.792)),dot(poolAt,vec2(-.792,.61)));
        float below=smoothstep(18.4,20.,poolAt.x)*(1.-smoothstep(.72,1.,length((poolAt-vec2(30.,6.))/vec2(36.,52.))));
        below=max(below,(1.-smoothstep(3.6,5.6,wp.y-shoreLevel))*(1.-smoothstep(.8,1.,length((xz-vec2(-196.,-214.))/vec2(96.,62.)))));
        vec3 plain=vec3(.360,.400,.208)*(.82+.36*fieldGrain(xz*.13+5.))
          *(1.+.050*stripe+local*(.26*(lum(sward.rgb)-.32)+.08*(sward.a-.50)));
        lawn=mix(lawn,plain,below);grass=max(grass,below);
        c=mix(c,mix(paved,lawn,grass),park.a);
        // The photograph's pool rim and shaded water read as a pale halo
        // round turf. Draw its surveyed deck and basin with plain edges.
        vec2 pool=xz-vec2(-191.1,-243.);
        pool=vec2(dot(pool,vec2(.61,.792)),dot(pool,vec2(-.792,.61)));
        vec2 deck=abs(pool)-vec2(18.9,13.),basin=abs(pool)-vec2(12.1,5.7);
        float soft=clamp(length(fwidth(xz))*.6,.05,1.2);
        // Flagged concrete with dark joints, then a basin that holds the sky
        // at a low angle and shows its dark floor from above.
        vec2 flag=abs(fract(pool*.62)-.5);
        float joint=smoothstep(.5-soft*.62-.02,.5,max(flag.x,flag.y))*(1.-smoothstep(.18,.5,soft));
        vec3 concrete=vec3(.335,.312,.272)*(.86+.28*fieldGrain(xz*.9))*(1.-.34*joint);
        float onDeck=1.-smoothstep(-soft,soft,max(deck.x,deck.y));
        c=mix(c,concrete,onDeck);
        vec3 look=normalize(cameraPosition-wp);
        float sheen=pow(1.-clamp(look.y,0.,1.),3.);
        float wall=1.-smoothstep(0.,1.3,-basin.y);
        vec3 water=mix(vec3(.040,.082,.092),vec3(.20,.245,.31),sheen)*(1.-.34*wall)
          *(1.+.10*(fieldGrain(xz*1.7+3.)-.5));
        c=mix(c,water,1.-smoothstep(-soft,soft,max(basin.x,basin.y)));
        balsamsKeep=max(balsamsKeep,park.a);
      }
    }
    // Gloriette laps against silt, dark stones and overhanging grass by
    // turns. No band keeps one width or one height for long.
    float balsamsRise=wp.y-shoreLevel;
    float balsamsRim=(1.-smoothstep(1.3,2.0,balsamsRise))*smoothstep(-.9,-.45,balsamsRise)
      *(1.-smoothstep(.85,1.,length((xz-vec2(-100.,-60.))/vec2(380.,300.))))*(1.-smoothstep(650.,1100.,d));
    if(balsamsRim>0.){
      float fine=1.-smoothstep(25.,140.,d);
      float ragged=.34*(fieldGrain(xz*.21+5.)-.5)+.24*(fieldGrain(xz*.83)-.5)+.12*(fieldGrain(xz*3.1)-.5)*fine;
      float high=balsamsRise+ragged,kind=fieldGrain(xz*.061+11.),clump=fieldGrain(xz*.62+2.);
      vec3 turf=mix(vec3(.130,.158,.070),vec3(.262,.225,.096),smoothstep(.42,.74,clump))
        *(.64+.72*mix(.5,fieldGrain(xz*3.4),fine));
      // Grown banks reach the water; open ones show stones and dark mud.
      float grown=smoothstep(.50,.62,kind);
      vec3 mud=vec3(.118,.100,.072)*(.72+.56*fieldGrain(xz*1.7+4.));
      vec4 lump=notchLump(xz*2.3);
      float seen=1.-smoothstep(.08,.28,length(fwidth(xz)));
      float body=1.-smoothstep(.30,.52,lump.z+.25*(fieldGrain(xz*5.1)-.5));
      float round_=clamp(.62-1.1*dot(lump.xy,normalize(sun.xz+vec2(1e-4))),0.,1.);
      vec3 pebble=mix(vec3(.145,.140,.124),vec3(.285,.262,.215),fract(lump.w*7.7))*(.62+.75*round_);
      vec3 open_=mix(vec3(.16,.146,.118),mix(mud,pebble,body*smoothstep(.34,.62,fieldGrain(xz*.33+8.))),seen);
      vec3 bank=mix(open_,turf,smoothstep(.20,.42,high-.34*grown+.30*(clump-.5)));
      // Stone and soil below the waterline and just above it stay wet.
      bank*=mix(.46,1.,smoothstep(.015,.15,high));
      bank*=1.-.45*grown*(1.-smoothstep(.02,.09,abs(high-.10)))*fine;
      float lawnBack=smoothstep(.55,1.15,high+.5*(fieldGrain(xz*.14+17.)-.5));
      float cover=balsamsRim*(1.-lawnBack);
      c=mix(c,bank,cover);
      balsamsKeep=max(balsamsKeep,cover);
    }
    float skyView=occ.g,relief=`);
};

// Lake Gloriette's real margin. The surveyed outline is kept; reeds, sedge
// and dark stones are set along the water's edge in uneven stretches, so the
// lake does not end in one smooth ruled line.
window.addDixvilleShore=function(T,scene,{survey,ground,level,blocked}){
  // Phones keep the same margin, set about half as thickly.
  const spacing=window.matchMedia?.('(pointer: coarse)').matches?1.8:.9;
  let seed=90211;
  const random=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  const hash=i=>{const s=Math.sin(i*127.1+11.3)*43758.5453;return s-Math.floor(s);};
  // Smooth noise along the shore, in metres of walked outline.
  const wander=(s,scale,salt)=>{const u=s/scale+salt,i=Math.floor(u),f=u-i;
    return hash(i)+(hash(i+1)-hash(i))*f*f*(3-2*f);};
  // One mesh for every 250 m square, so the camera drops what it cannot see.
  const cells=new Map();
  function cellAt(x,z){
    const key=Math.floor(x/250)+','+Math.floor(z/250);let c=cells.get(key);
    if(!c)cells.set(key,c={blade:{p:[],n:[],c:[]},stone:{p:[],n:[],c:[]}});
    return c;
  }
  const tone=hex=>new T.Color(hex);
  const straw=[0x8d7a45,0xa08a4e,0x6f6a34,0x55602e,0x7a5230,0x62662f].map(tone);
  const rocks=[0x4c4a44,0x5d5950,0x3c3b37,0x6b6558,0x45423a].map(tone);
  function blade(out,x,y,z,height,width,leanX,leanZ,colour){
    const turn=random()*Math.PI,wx=Math.cos(turn)*width*.5,wz=Math.sin(turn)*width*.5;
    const mid=[x+leanX*height*.35,y+height*.62,z+leanZ*height*.35],top=[x+leanX*height,y+height*(.86+.14*random()),z+leanZ*height];
    const a=[x-wx,y,z-wz],b=[x+wx,y,z+wz],c=[mid[0]+wx*.62,mid[1],mid[2]+wz*.62],d=[mid[0]-wx*.62,mid[1],mid[2]-wz*.62];
    const put=(p,k)=>{out.p.push(...p);out.n.push(leanX*.4,.9,leanZ*.4);out.c.push(colour.r*k,colour.g*k,colour.b*k);};
    put(a,.45);put(b,.45);put(c,.95);put(a,.45);put(c,.95);put(d,.95);put(d,.95);put(c,.95);put(top,1.25);
  }
  function tuft(x,z,y,count,height,spread,colour){
    const out=cellAt(x,z).blade;
    for(let i=0;i<count;i++){
      const a=random()*6.283,r=Math.sqrt(random())*spread,bx=x+Math.cos(a)*r,bz=z+Math.sin(a)*r;
      const lean=.12+.5*random()*(r/spread);
      blade(out,bx,y-.05,bz,height*(.45+.55*random()),.035+.03*random(),
        Math.cos(a)*lean+.10,Math.sin(a)*lean+.06,i%5===0?straw[Math.floor(random()*straw.length)]:colour);
    }
  }
  const t=1.618034,corners=[[-1,t,0],[1,t,0],[-1,-t,0],[1,-t,0],[0,-1,t],[0,1,t],[0,-1,-t],[0,1,-t],[t,0,-1],[t,0,1],[-t,0,-1],[-t,0,1]]
    .map(v=>v.map(n=>n/Math.hypot(1,t)));
  const faces=[0,11,5,0,5,1,0,1,7,0,7,10,0,10,11,1,5,9,5,11,4,11,10,2,10,7,6,7,1,8,3,9,4,3,4,2,3,2,6,3,6,8,3,8,9,4,9,5,2,4,11,6,2,10,8,6,7,9,8,1];
  function stone(x,y,z,size){
    const out=cellAt(x,z).stone,turn=random()*6.283,co=Math.cos(turn),si=Math.sin(turn);
    const long=size*(.8+.7*random()),tall=size*(.34+.4*random()),deep=size*(.6+.6*random());
    const colour=rocks[Math.floor(random()*rocks.length)];
    const points=corners.map(v=>{const k=.62+.62*random(),u=v[0]*long*k,w=v[2]*deep*k;return [x+co*u-si*w,y+v[1]*tall*k,z+si*u+co*w];});
    for(let i=0;i<faces.length;i+=3){
      const a=points[faces[i]],b=points[faces[i+1]],c=points[faces[i+2]];
      const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
      let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const len=Math.hypot(nx,ny,nz)||1;nx/=len;ny/=len;nz/=len;
      for(const p of [a,b,c]){
        // Stone is near black where the water wets it, drier and paler above.
        const wet=Math.max(0,Math.min(1,(p[1]-level-.02)/.16)),k=.34+.66*wet;
        out.p.push(...p);out.n.push(nx,ny,nz);out.c.push(colour.r*k,colour.g*k,colour.b*k);
      }
    }
  }
  const rings=[survey.shore,...(survey.shoreHoles||[])];
  let walked=0;
  for(const [n,ring] of rings.entries()){
    let area=0;for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length];area+=a[0]*b[1]-b[0]*a[1];}
    const side=(area>0?1:-1)*(n===0?1:-1);
    for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
      if(len<.05)continue;
      const nx=side*dz/len,nz=-side*dx/len;
      for(let s=random()*spacing;s<len;s+=spacing){
        const along=walked+s,px=a[0]+dx*s/len,pz=a[1]+dz*s/len;
        // Where the ground actually meets the water here, inland being positive.
        let edge=0,before=ground(px-3*nx,pz-3*nz);
        for(let d=-2.25;d<=3.01;d+=.75){
          const now=ground(px+d*nx,pz+d*nz);
          if(before<level&&now>=level){edge=d-.75*(now-level)/Math.max(.01,now-before);break;}
          before=now;
        }
        const at=d=>[px+(edge+d)*nx+(random()-.5)*.5*dx/len,pz+(edge+d)*nz+(random()-.5)*.5*dz/len];
        const reeds=wander(along,17,3.7)*.7+wander(along,5.3,8.1)*.3,stony=wander(along,12,19.3);
        if(blocked?.(px+(edge+.8)*nx,pz+(edge+.8)*nz))continue;
        // Reed beds stand in the shallows, thick in some bays and absent between.
        if(reeds>.55){
          const thick=Math.min(1,(reeds-.55)*6);
          for(let k=0;k<(thick>.6?2:1);k++){
            const [x,z]=at(-1.7*random()*thick+.25);
            tuft(x,z,Math.max(level-.02,ground(x,z)),8,(.45+.75*thick)*(.7+.6*random()),.34,straw[Math.floor(hash(Math.floor(along/7))*straw.length)]);
          }
        }
        // Sedge and rough grass overhang most of the rest of the edge.
        if(random()<.62){
          const [x,z]=at(.05+.9*random()*random());
          tuft(x,z,Math.max(level-.01,ground(x,z)),6,.18+.34*random(),.30,straw[2+Math.floor(random()*2)]);
        }
        // Stones lie in the wet margin and a few stand out in the shallows.
        const many=stony>.60?2:stony>.36?1:0;
        for(let k=0;k<many;k++){
          const [x,z]=at(-.55+1.15*random()-(random()<.08?1.6*random():0));
          const size=.11+.34*random()*random()+(random()<.035?.45:0);
          stone(x,Math.max(level-.05,ground(x,z))+size*.08,z,size);
        }
      }
      walked+=len;
    }
  }
  const blades=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),
    stones=new T.MeshStandardMaterial({vertexColors:true,roughness:.82});
  blades.name='Gloriette reeds and sedge';stones.name='Gloriette shore stones';
  const group=new T.Group();group.name='Lake Gloriette · wet margin';
  for(const cell of cells.values())for(const [kind,material] of [['blade',blades],['stone',stones]]){
    const data=cell[kind];if(!data.p.length)continue;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(data.p,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(data.n,3));
    g.setAttribute('color',new T.Float32BufferAttribute(data.c,3));
    g.computeBoundingSphere();
    const mesh=new T.Mesh(g,material);mesh.name=material.name;group.add(mesh);
  }
  scene.add(group);
  return group;
};
