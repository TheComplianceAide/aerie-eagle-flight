// Footprints are mapped in each world's native projected grid. Architectural dimensions are estimates.
window.installVisitorBuildings = async function installVisitorBuildings(T, scene, world) {
  const data = window.aerieVisitorSites[world.region];
  if (!data) return null;
  const alaska = world.region === 'alaska';
  const group = new T.Group();
  group.name = alaska ? 'Mendenhall visitor buildings' : 'Horseshoe Bend trail buildings';
  const surfaces = new Map(), heights = [], receipts = [], shaderChanges = [], hiddenTrees=[];
  const survey=alaska?await window.installMendenhallGround(T,group,world):null;
  const level = alaska?(x,z)=>Math.max(world.elevation(x,z),survey.surface(x,z)):(x,z)=>world.rockSurface(x,z);
  let plazaStreet=null;
  // Small roof planes and landings outside wall rings also need flight clearance.
  const coverCells=new Map(),cellSize=16;let coverCount=0;
  function cover(points,allowance=.035){
    for(let i=1;i<points.length-1;i++){
      const a=points[0],b=points[i],c=points[i+1],ux=b[0]-a[0],uz=b[2]-a[2],vx=c[0]-a[0],vz=c[2]-a[2],det=ux*vz-uz*vx;
      if(Math.abs(det)<1e-9)continue;
      const tri={a,b,c,allowance,minX:Math.min(a[0],b[0],c[0])-.001,maxX:Math.max(a[0],b[0],c[0])+.001,
        minZ:Math.min(a[2],b[2],c[2])-.001,maxZ:Math.max(a[2],b[2],c[2])+.001,ux:vz/det,uz:-vx/det,vx:-uz/det,vz:ux/det};
      for(let ix=Math.floor(tri.minX/cellSize);ix<=Math.floor(tri.maxX/cellSize);ix++)for(let iz=Math.floor(tri.minZ/cellSize);iz<=Math.floor(tri.maxZ/cellSize);iz++){
        const key=ix+','+iz;if(!coverCells.has(key))coverCells.set(key,[]);coverCells.get(key).push(tri);
      }
      coverCount++;
    }
  }
  function coveredHeight(x,z){
    let y=-Infinity;
    const cell=coverCells.get(Math.floor(x/cellSize)+','+Math.floor(z/cellSize));
    if(!cell)return y;
    for(const t of cell){
      if(x<t.minX||x>t.maxX||z<t.minZ||z>t.maxZ)continue;
      const dx=x-t.a[0],dz=z-t.a[2],u=dx*t.ux+dz*t.uz,v=dx*t.vx+dz*t.vz;
      if(u>=-.0001&&v>=-.0001&&u+v<=1.0001)y=Math.max(y,t.a[1]+u*(t.b[1]-t.a[1])+v*(t.c[1]-t.a[1])+t.allowance);
    }
    return y;
  }
  const palette={concrete:0x9b9b90, aggregate:0x857c69,stone:0x70675a, coping:0xb6b5a9,
    glass:0x344d53, frame:0x65645c, interior:0x292a26, roof:0x585a56, metal:0x77786c,
    steel:0x684738, rust:0x93684e, bench:0xa98c67, sand:0xcd9d6d, plaster:0xb39274,
    redRoof:0x845c45, dark:0x45423b, wood:0x826344, logEnd:0xaf9876, vent:0x53564f};
  const vec=p=>new T.Vector3(...p);
  function face(key,pts,texCoords,tint){
    // Use the same floating-point vertices as the GPU for clearance. This also
    // includes the lips of metal beams, curbs, vents and gallery guard rails.
    // Vertical faces project to zero area and are skipped by cover().
    cover(pts.map(p=>p.map(Math.fround)));
    let list=surfaces.get(key);
    if(!list){list={p:[],u:[],c:tint?[]:null};surfaces.set(key,list);}
    const ab=vec(pts[1]).sub(vec(pts[0])),ac=vec(pts[2]).sub(vec(pts[0]));
    const norm=ab.clone().cross(ac).normalize(),up=Math.abs(norm.y)>.68;
    for(const i of pts.length===3?[0,1,2]:[0,1,2,0,2,3]){
      if(tint){
        const color=Array.isArray(tint)?tint[i]:tint;
        list.c.push(color.r,color.g,color.b);
      }
      const p=pts[i];list.p.push(...p);if(texCoords){list.u.push(...texCoords[i]);continue;}list.u.push(up?p[0]/3:(p[0]*ab.x+p[2]*ab.z)/(Math.max(.001,Math.hypot(ab.x,ab.z))*3),up?p[2]/3:p[1]/3);
    }
  }
  function beam(key,a,b,w,d=w){
    const A=vec(a),B=vec(b),v=B.clone().sub(A).normalize();
    const cross=new T.Vector3(0,1,0);if(Math.abs(v.y)>.95)cross.set(0,0,1);
    const side=v.clone().cross(cross).normalize().multiplyScalar(w/2),other=v.clone().cross(side).normalize().multiplyScalar(d/2);
    const corners=P=>[[1,1],[-1,1],[-1,-1],[1,-1]].map(([x,y])=>P.clone().addScaledVector(side,x).addScaledVector(other,y).toArray());
    const aa=corners(A),bb=corners(B);for(let k=0;k<4;k++){const j=(k+1)%4;face(key,[aa[k],aa[j],bb[j],bb[k]]);}face(key,aa);face(key,bb);
  }
  function inside(r,x,z){let hit=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;}
  function cap(key,ring,y){const tr=T.ShapeUtils.triangulateShape(ring.map(([x,z])=>new T.Vector2(x,z)),[]);for(const tri of tr)face(key,tri.map(i=>[ring[i][0],y,ring[i][1]]));}
  const materials={};
  const asset=n=>window.aerieAssetURL?.(n)||n;
  const load=name=>new T.TextureLoader().load(asset(name));
  for(const [key,hex] of Object.entries(palette)){
    const m=new T.MeshStandardMaterial({color:hex,roughness:key==='glass'?.24:.86,metalness:key==='glass'?.24:key==='metal'?.28:0,side:T.DoubleSide});
    materials[key]=m;
  }
  materials.glass.userData.aerieOpening='public';
  const roughStone=load('building-fieldstone.webp');roughStone.wrapS=roughStone.wrapT=T.RepeatWrapping;roughStone.colorSpace=T.SRGBColorSpace;
  materials.stone.map=roughStone;materials.stone.color.setHex(0xbcb2a1);
  const metal=load('lakeside-metal.webp');metal.wrapS=metal.wrapT=T.RepeatWrapping;metal.colorSpace=T.SRGBColorSpace;materials.redRoof.map=metal;materials.redRoof.color.setHex(0xc39878);
  const grain=load('building-boards.webp');grain.wrapS=grain.wrapT=T.RepeatWrapping;grain.colorSpace=T.SRGBColorSpace;
  for(const key of ['wood','bench'])materials[key].map=grain;
  if(!alaska){
    for(const [key,roughness,metalness] of [['carPaint',.54,.22],['autoGlass',.51,.16],['smooth',.79,.03]]){
      materials[key]=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness,metalness});
    }
    const tones={darkMetal:0x464744,darkGlass:0x465654,redBlock:0xbd816b,sandFabric:0xdbc9a1,canopyLiner:0x837a68,curb:0xbeb8a8,gravel:0xad9279,seam:0x81868a,laneGreen:0x64a378,laneRed:0xd25748};
    for(const [key,color] of Object.entries(tones))materials[key]=new T.MeshStandardMaterial({color,side:T.DoubleSide,roughness:key==='darkGlass'?.29:.81});
    materials.darkGlass.userData.aerieOpening='public';
    // The booths are surrounded by desert sky on four sides. The low metal stops
    // inside the mullions separate the cashier windows from their glazed transoms.
    const sky=world.skyTexture;
    if(sky){
      const glass=materials.darkGlass;
      glass.onBeforeCompile=shader=>{
        shader.uniforms.plazaSky={value:sky};
        shader.vertexShader='varying vec3 plazaGlassPoint;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nplazaGlassPoint=(modelMatrix*vec4(transformed,1.)).xyz;');
        shader.fragmentShader='uniform sampler2D plazaSky;varying vec3 plazaGlassPoint;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
          vec3 eye=normalize(cameraPosition-plazaGlassPoint), n=inverseTransformDirection(normal,viewMatrix);
          vec3 ray=reflect(-eye,n);
          vec2 uv=vec2(.5+atan(ray.z,ray.x)*.15915494,.5+asin(clamp(ray.y,-1.,1.))*.31830989);
          float horizon=smoothstep(-.10,.12,ray.y);
          vec3 reflected=mix(vec3(.27,.168,.095),texture2D(plazaSky,uv).rgb,horizon);
          outgoingLight=mix(outgoingLight,reflected,.29+.52*pow(1.-abs(dot(n,eye)),3.));
          #include <opaque_fragment>`);
      };
      glass.customProgramCacheKey=()=> 'horseshoe-booth-sky';
    }
    materials.laneRed.emissive.setHex(0x5c1610);materials.laneGreen.emissive.setHex(0x184825);
    const courses=load('world-buildings/canyon-sandstone-courses.webp');courses.wrapS=courses.wrapT=T.RepeatWrapping;courses.colorSpace=T.SRGBColorSpace;courses.anisotropy=4;materials.redBlock.map=courses;
  }
  if(alaska){
    const windows=load('world-buildings/mendenhall-window-band.webp');windows.colorSpace=T.SRGBColorSpace;windows.anisotropy=8;
    materials.photoGlass=new T.MeshBasicMaterial({map:windows,color:0xd1d6d9,side:T.DoubleSide});
    // The panoramic gallery's photo already contains the mullions and
    // interior. Reflect the lake and sky on the dark pane areas alone.
    if(world.skyTexture?.isTexture){
      const glass=materials.photoGlass;
      glass.customProgramCacheKey=()=>'mendenhall-gallery-reflection';
      glass.onBeforeCompile=shader=>{
        shader.uniforms.gallerySky={value:world.skyTexture};
        const vars='varying vec3 galleryPoint,galleryPlane;\n';
        shader.vertexShader=vars+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
          galleryPoint=(modelMatrix*vec4(transformed,1.)).xyz;
          galleryPlane=normalize(mat3(modelMatrix)*normal);`);
        shader.fragmentShader=vars+'uniform sampler2D gallerySky;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
          vec3 toEye=normalize(cameraPosition-galleryPoint);
          vec3 axis=normalize(galleryPlane);
          vec3 ray=reflect(-toEye,axis);
          vec2 skyUV=vec2(.5+atan(ray.z,ray.x)*.15915494,.5+asin(clamp(ray.y,-1.,1.))*.31830989);
          vec3 reflected=texture2D(gallerySky,skyUV).rgb;
          reflected=mix(vec3(.035,.097,.108),reflected,smoothstep(-.23,.16,ray.y));
          float clear=1.-smoothstep(.052,.30,dot(outgoingLight,vec3(.21,.72,.07)));
          float grazing=pow(1.-clamp(abs(dot(axis,toEye)),0.,1.),4.);
          outgoingLight=mix(outgoingLight,reflected,clear*(.31+.61*grazing));
          #include <opaque_fragment>`);
      };
    }
    const facade=load('world-buildings/mendenhall-gallery-cladding.webp');
    facade.wrapS=facade.wrapT=T.RepeatWrapping;facade.colorSpace=T.SRGBColorSpace;facade.anisotropy=4;
    const masonry=load('world-buildings/mendenhall-foundation.webp');
    masonry.wrapS=masonry.wrapT=T.RepeatWrapping;masonry.colorSpace=T.SRGBColorSpace;masonry.anisotropy=4;
    materials.stairStone=new T.MeshStandardMaterial({map:masonry,color:0xd5d9dc,roughness:.94,side:T.DoubleSide});
    materials.tread=new T.MeshStandardMaterial({color:0x909291,roughness:.89,side:T.DoubleSide});
    materials.rail=new T.MeshStandardMaterial({color:0x576164,roughness:.53,metalness:.26,side:T.DoubleSide});
    materials.soffit=new T.MeshStandardMaterial({color:0x455259,roughness:.79,side:T.DoubleSide});
    materials.siding=new T.MeshStandardMaterial({map:facade,color:0xd2d6d8,roughness:.82,side:T.DoubleSide});
    materials.stone.map=masonry;materials.stone.color.setHex(0xbcc1c3);
    materials.concrete.color.setRGB(.33,.35,.36);
    materials.coping.color.setRGB(.42,.44,.45);
  }
  function surveyBuilding(b){
    const r=b.pts,baseHeights=r.map(([x,z])=>level(x,z)).sort((a,b)=>a-b);
    const cx=r.reduce((v,p)=>v+p[0],0)/r.length,cz=r.reduce((v,p)=>v+p[1],0)/r.length;
    const contour = (a,b,ceil,fn) => {
      const length=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/length,dz=(b[1]-a[1])/length;
      const pos=(u,y,n=0)=>[a[0]+u*dx-dz*n,y,a[1]+u*dz+dx*n];
      fn(length,pos);
    };
    const foundation=baseHeights[Math.floor((baseHeights.length-1)*.68)];
    const before=Array.from(surfaces.values()).reduce((v,m)=>v+m.p.length/9,0);
    const principal=b.id===227450525, picnic=b.use==='shelter',rest=b.use==='toilets',booth=b.id===1106432807;
    let top=foundation+3.1;
    const parkingShade=b.id===1106432844||b.id===1106432845;
    if(booth){
      const plaza=window.addCanyonFeePlaza({T,ring:r,level,face,beam,cover,parent:group});
      plazaStreet=plaza.street;cap('roof',plaza.annex,plaza.annexTop);
      for(const tri of T.ShapeUtils.triangulateShape(plaza.annex.map(([x,z])=>new T.Vector2(x,z)),[]))
        cover(tri.map(j=>[plaza.annex[j][0],plaza.annexTop,plaza.annex[j][1]]));
      top=plaza.top;
    }else if(principal){
      const floor=16.55, eave=21.55;
      survey.surveyedRoof(r);cap('aggregate',r,floor);
      for(let k=0;k<r.length;k++){const a=r[k],bb=r[(k+1)%r.length];
        contour(a,bb,eave,(len,edgePoint)=>{
          const eave=Math.min(survey.roof(...a),survey.roof(...bb))-.28;
          const lower=Math.min(level(...a),level(...bb))-3.0;
          const bow=k>=7&&k<=12,under=bow?.89:0;
          // The meeting point of two offset facade edges lies on their miter.
          // Both slabs then share exactly the same vertex along the curve.
          function bisector(prev,at,next){
            const l0=Math.hypot(at[0]-prev[0],at[1]-prev[1]),l1=Math.hypot(next[0]-at[0],next[1]-at[1]);
            const nx=-(at[1]-prev[1])/l0,nz=(at[0]-prev[0])/l0,mx=-(next[1]-at[1])/l1,mz=(next[0]-at[0])/l1;
            const den=Math.max(.25,1+nx*mx+nz*mz);return [(nx+mx)/den,(nz+mz)/den];
          }
          const start=bow?bisector(r[(k+r.length-1)%r.length],a,bb):null,end=bow?bisector(a,bb,r[(k+2)%r.length]):null;
          function P(u,y,n=0){
            const at=edgePoint(u,y,bow?0:n);
            if(bow&&n){const f=u/len;at[0]+=n*(start[0]*(1-f)+end[0]*f);at[2]+=n*(start[1]*(1-f)+end[1]*f);}
            return at;
          }
          face('stone',[P(0,lower,under),P(len,lower,under),P(len,floor-.10,under),P(0,floor-.10,under)]);
          if(bow){
            // The cantilevered observation gallery has a dark underside and a tall outer apron.
            face('soffit',[P(0,floor-.10,under),P(len,floor-.10,under),P(len,floor-.10,-.57),P(0,floor-.10,-.57)]);
            face('siding',[P(0,floor-.10,-.57),P(len,floor-.10,-.57),P(len,floor+.59,-.57),P(0,floor+.59,-.57)]);
            const sill=[P(0,floor+.59,-.57),P(len,floor+.59,-.57),P(len,floor+.59,-.16),P(0,floor+.59,-.16)];
            face('coping',sill);cover(sill);
            const brow=[P(0,eave+.24,-.88),P(len,eave+.24,-.88),P(len,eave+.24,.02),P(0,eave+.24,.02)];
            face('coping',brow);cover(brow);
            face('siding',[P(0,eave-.12,-.88),P(len,eave-.12,-.88),brow[1],brow[0]]);
            face('soffit',[P(0,eave-.12,-.88),P(len,eave-.12,-.88),P(len,eave-.12,-.31),P(0,eave-.12,-.31)]);
          }
          const glazed=(k>=7&&k<=12)||(k>=15&&k<=19)||k===22||k===24;
          if(glazed){
            face('interior',[P(0,floor),P(len,floor),P(len,eave),P(0,eave)]);
            // The full-height panoramic glazing tilts out slightly under the projecting cap.
            const bays=Math.max(1,Math.round(len/2.05));
            for(let n=0;n<bays;n++){
              const u0=n*len/bays+.07,u1=(n+1)*len/bays-.07;
              const baseOffset=bow?-.18:-.085,headOffset=bow?-.53:-.23;
              const pane=[P(u0,floor+.57,baseOffset),P(u1,floor+.57,baseOffset),P(u1,eave-.16,headOffset),P(u0,eave-.16,headOffset)];
              if(k>=7&&k<=12){
                const left=(k-7+n/bays)/6,right=(k-7+(n+1)/bays)/6;
                face('photoGlass',pane,[[left,0],[right,0],[right,1],[left,1]]);
              }else face('glass',pane);
              beam(bow?'siding':'coping',P(u0-.06,floor+.53,baseOffset-.05),P(u0-.06,eave-.10,headOffset-.05),bow?.145:.11,.16);
            }
            if(!bow)beam('concrete',P(0,floor+.26,-.09),P(len,floor+.26,-.09),.44,.47);
          }else{
            face('siding',[P(0,floor),P(len,floor),P(len,eave),P(0,eave)]);
            beam('siding',P(.08,floor-.06,-.14),P(.08,eave+.01,-.14),.23,.30);
            if(len>4.5){
              const u=len/2;face('glass',[P(u-.92,floor+.22,-.05),P(u+.92,floor+.22,-.05),P(u+.92,floor+2.7,-.05),P(u-.92,floor+2.7,-.05)]);
              beam('frame',P(u,floor+.22,-.11),P(u,floor+2.7,-.11),.10);
            }
          }
          beam('coping',P(-.05,survey.roof(...a)-.06,-.15),P(len+.05,survey.roof(...bb)-.06,-.15),.41,.26);
          beam('metal',P(-.05,survey.roof(...a)+.08,-.17),P(len+.05,survey.roof(...bb)+.08,-.17),.43,.065);
        });
      }
      for(const [x,z,radius] of [[29,1758,.24],[42,1755,.18],[52,1751,.2],[24,1768,.32]]){beam('metal',[x,eave+.27,z],[x,eave+.88,z],radius*2);beam('coping',[x-.29,eave+.90,z],[x+.29,eave+.90,z],.54,.10);}
      top=eave+.45;
    }else{
      let best=0;for(let i=1;i<r.length;i++){const length=j=>Math.hypot(r[j][0]-r[(j+1)%r.length][0],r[j][1]-r[(j+1)%r.length][1]);if(length(i)>length(best))best=i;}
      const a=r[best],bb=r[(best+1)%r.length],v=vec([bb[0]-a[0],0,bb[1]-a[1]]).normalize();
      const uv=r.map(p=>[(p[0]-cx)*v.x+(p[1]-cz)*v.z,-(p[0]-cx)*v.z+(p[1]-cz)*v.x]);
      const lo=Math.min(...uv.map(p=>p[0])),hi=Math.max(...uv.map(p=>p[0])),near=Math.min(...uv.map(p=>p[1])),far=Math.max(...uv.map(p=>p[1]));
      const P=(u,h,y)=>[cx+v.x*u-v.z*h,y,cz+v.z*u+v.x*h], floor=foundation+.15;
      const mid=(near+far)/2,h=picnic?3.05:3.0,rise=alaska?1.25:picnic?.61:.68;
      if(parkingShade){
        window.addCanyonParkingShade({P,lo,hi,near,far,floor,face,beam,cover});
      }else if(picnic){
        // Open shade bays, structural corner posts, transverse frames and benches remain legible from overhead.
        const posts=Math.max(2,Math.ceil((hi-lo)/4)+1);
        for(let k=0;k<posts;k++){const u=lo+.25+(hi-lo-.5)*k/(posts-1);
          for(const side of [near+.25,far-.25]){const at=P(u,side,0);beam(alaska?'wood':'steel',P(u,side,level(at[0],at[2])-.1),P(u,side,floor+h),alaska?.23:.16);beam('steel',P(u,side,floor+h-.60),P(u+(k===posts-1?-.59:.59),side,floor+h-.04),.08);}
          beam('steel',P(u,near,floor+h),P(u,far,floor+h),.13,.17);
        }
        const b0=lo+.55,b1=hi-.55;
        for(const side of [near+.85,far-.85]){for(let s=0;s<3;s++)beam('bench',P(b0,side+s*.13,floor+.48),P(b1,side+s*.13,floor+.48),.115,.065);
          for(const u of [b0+.35,b1-.35])beam('steel',P(u,side+.13,floor),P(u,side+.13,floor+.45),.085);}
        cap('aggregate',r,floor);
      }else{
        for(let k=0;k<r.length;k++){const a=r[k],b0=r[(k+1)%r.length];contour(a,b0,top,(L,F)=>{
          face(alaska?'wood':'plaster',[F(0,floor-1.4),F(L,floor-1.4),F(L,floor+h),F(0,floor+h)]);
          if(L>1.5){const c=L*.5;
            if(!rest&&k===best){face('glass',[F(c-.5,floor+1.13,-.022),F(c+.5,floor+1.13,-.022),F(c+.5,floor+2.35,-.022),F(c-.5,floor+2.35,-.022)]);beam('metal',F(c-.56,floor+1.09,-.041),F(c+.56,floor+1.09,-.041),.069);}
          }
        });}
        if(!rest&&!alaska){
          const u=(lo+hi)/2,front=near-.07;
          face('stone',[P(lo,front,floor-.12),P(hi,front,floor-.12),P(hi,front,floor+.51),P(lo,front,floor+.51)]);
          face('dark',[P(u-.6,front-.03,floor+.05),P(u+.6,front-.03,floor+.05),P(u+.6,front-.03,floor+2.40),P(u-.6,front-.03,floor+2.40)]);
          face('wood',[P(u-.48,front-.047,floor+.14),P(u+.48,front-.047,floor+.14),P(u+.48,front-.047,floor+2.28),P(u-.48,front-.047,floor+2.28)]);
          face('redRoof',[P(u-1.34,front,floor+2.75),P(u+1.34,front,floor+2.75),P(u+1.34,front-.90,floor+2.44),P(u-1.34,front-.90,floor+2.44)]);
          for(const sign of [-1,1])beam('steel',P(u+sign*1.1,front,floor+2.15),P(u+sign*1.1,front-.76,floor+2.46),.09);
        }
        if(rest&&!alaska){
          // Five double-vault buildings. Each pair of entrances faces the access walk.
          const walk=data.lanes.filter(l=>l.type==='footway').flatMap(l=>l.pts);
          const closest=walk.reduce((best,p)=>Math.hypot(p[0]-cx,p[1]-cz)<Math.hypot(best[0]-cx,best[1]-cz)?p:best);
          const east=-(closest[0]-cx)*v.z+(closest[1]-cz)*v.x,front=east<mid?near:far,out=front===near?-1:1;
          for(const fraction of [.26,.74]){
            const u=lo+(hi-lo)*fraction,D=front+out*.06;
            face('darkMetal',[P(u-.47,D,floor+.03),P(u+.47,D,floor+.03),P(u+.47,D,floor+2.18),P(u-.47,D,floor+2.18)]);
            beam('metal',P(u+.25,D+out*.06,floor+1.06),P(u+.41,D+out*.06,floor+1.06),.045);
            const back=front===near?far-.37:near+.37,top=floor+h+1.05;
            beam('vent',P(u,back,floor+h),P(u,back,top),.21);
            const cap=[P(u-.15,back-.15,top),P(u+.15,back-.15,top),P(u+.15,back+.15,top),P(u-.15,back+.15,top)];
            face('darkMetal',cap);cover(cap);
          }
        }else if(rest){const u=(lo+hi)/2;face('dark',[P(u-.48,near-.035,floor),P(u+.48,near-.035,floor),P(u+.48,near-.035,floor+2.24),P(u-.48,near-.035,floor+2.24)]);
          beam('metal',P(u+.26,near-.060,floor+1.05),P(u+.40,near-.060,floor+1.05),.045);
          const uVent=hi-.52,vVent=far-.40,yVent=floor+h+1.36;
          beam('vent',P(uVent,vVent,floor+h+.24),P(uVent,vVent,yVent),.22);
          cover([P(uVent-.11,vVent-.11,yVent),P(uVent+.11,vVent-.11,yVent),P(uVent+.11,vVent+.11,yVent),P(uVent-.11,vVent+.11,yVent)]);}
      }
      if(!parkingShade){
        for(const e of [near-.35,far+.35]){const slope=[P(lo-.34,e,floor+h),P(hi+.34,e,floor+h),P(hi+.34,mid,floor+h+rise),P(lo-.34,mid,floor+h+rise)];face(alaska?'roof':'redRoof',slope);cover(slope,.09);
          beam(alaska?'wood':'steel',P(lo-.38,e,floor+h-.04),P(hi+.38,e,floor+h-.04),.13,.13);}
        for(const u of [lo-.29,hi+.29])for(const e of [near-.34,far+.34])beam(alaska?'wood':'steel',P(u,e,floor+h),P(u,mid,floor+h+rise),.12,.15);
        beam('metal',P(lo-.4,mid,floor+h+rise),P(hi+.4,mid,floor+h+rise),.12,.1);
      }
      top=parkingShade?floor+3.02:floor+h+rise;
    }
    const after=Array.from(surfaces.values()).reduce((v,m)=>v+m.p.length/9,0);
    receipts.push({source:'osm/'+(b.sourceType||'way')+'/'+b.id,name:b.name||b.use,triangles:after-before,center:[cx,cz],top});
    heights.push({ring:r,x:cx,z:cz,principal,radius:Math.max(...r.map(([x,z])=>Math.hypot(x-cx,z-cz)))+1,top});
  }
  for(const b of data.buildings)surveyBuilding(b);
  const stairTreads=alaska?window.addMendenhallStairs({lanes:data.lanes,ground:level,face,beam,cover}):0;
  for(const [key,entries] of surfaces){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(entries.p,3));g.setAttribute('uv',new T.Float32BufferAttribute(entries.u,2));g.computeVertexNormals();g.computeBoundingSphere();
    if(entries.c)g.setAttribute('color',new T.Float32BufferAttribute(entries.c,3));
    const mesh=new T.Mesh(g,materials[key]);mesh.receiveShadow=true;mesh.name=group.name+' · '+key;group.add(mesh);
  }
  scene.add(group);
  if(!alaska){
    const ortho=await new T.TextureLoader().loadAsync(asset('world-buildings/canyon-facilities.webp'));ortho.anisotropy=8;
    // Paint undercarriage and tire occlusion into the ground pass. The car
    // and its shadow share one placement, even on sloping terrain. Empty
    // stalls stay bright. Eight texels per metre resolves a pair of wheels.
    const pitch=8,size=64*pitch,contact=new Uint8Array(size*size);
    for(const {u,v,scale,side} of plazaStreet.parking){
      const cx=(u+44)*pitch,cy=(v+24)*pitch;
      for(let j=Math.max(0,Math.floor(cy-4*pitch));j<Math.min(size,cy+4*pitch);j++){
        for(let i=Math.max(0,Math.floor(cx-4*pitch));i<Math.min(size,cx+4*pitch);i++){
          const a=Math.abs(i+.5-cx)/pitch,b=Math.abs(j+.5-cy)/pitch;
          const x=side?b:a,z=(side?a:b)/scale;
          const d=Math.hypot(Math.max(x-.68,0),Math.max(z-1.83,0));
          const tire=Math.exp(-((x-.9)**2/.046+(z-1.37)**2/.085));
          const shade=.56*Math.exp(-d*d*3.4)+.19*Math.exp(-d*d*.65)+.32*tire;
          contact[j*size+i]=Math.max(contact[j*size+i],Math.round(239*Math.min(1,shade)));
        }
      }
    }
    const shadows=new T.DataTexture(contact,size,size,T.RedFormat);
    shadows.generateMipmaps=true;shadows.minFilter=T.LinearMipmapLinearFilter;
    shadows.magFilter=T.LinearFilter;shadows.needsUpdate=true;
    // The terrain's primary shader already consumes all 16 texture slots on
    // some GPUs. Drape the photograph in its own pass over the native triangles.
    const layers=[];
    scene.traverse(o=>{
      if(!o.isMesh||!o.material?.fragmentShader?.includes('color=mix(color,haze,1.-exp(-dist*dusty));'))return;
      const geometry=o.geometry;geometry.computeBoundingBox();
      const bounds=geometry.boundingBox;
      if(bounds.max.x<210||bounds.min.x>830||bounds.max.z< -180||bounds.min.z>472)return;
      const positions=geometry.attributes.position,indices=geometry.index,kept=[];
      const count=indices?.count??positions.count;
      for(let i=0;i<count;i+=3){
        const ia=indices?indices.getX(i):i,ib=indices?indices.getX(i+1):i+1,ic=indices?indices.getX(i+2):i+2;
        const ax=positions.getX(ia),bx=positions.getX(ib),cx=positions.getX(ic),az=positions.getZ(ia),bz=positions.getZ(ib),cz=positions.getZ(ic);
        if(Math.max(ax,bx,cx)>=210&&Math.min(ax,bx,cx)<=830&&Math.max(az,bz,cz)>=-180&&Math.min(az,bz,cz)<=472)kept.push(ia,ib,ic);
      }
      if(!kept.length)return;
      const sub=new T.BufferGeometry();sub.setAttribute('position',positions);sub.setAttribute('normal',geometry.attributes.normal);sub.setIndex(kept);
      const material=new T.ShaderMaterial({uniforms:{siteOrtho:{value:ortho},vehicleShade:{value:shadows},gateCenter:{value:new T.Vector2(...plazaStreet.center)},gateAxis:{value:new T.Vector2(...plazaStreet.axis)},gateHalf:{value:plazaStreet.half}},transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,
        vertexShader:'varying vec2 siteUv;varying float up;void main(){siteUv=(position.xz-vec2(210.,-180.))/vec2(620.,652.);up=normal.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:`uniform sampler2D siteOrtho,vehicleShade;uniform vec2 gateCenter,gateAxis;uniform float gateHalf;
        varying vec2 siteUv;varying float up;
        void main(){
          float f=smoothstep(0.,.065,min(min(siteUv.x,siteUv.y),min(1.-siteUv.x,1.-siteUv.y)));if(f<=0.)discard;
          vec3 color=texture2D(siteOrtho,vec2(siteUv.x,1.-siteUv.y)).rgb;
          vec2 xy=siteUv*vec2(620.,652.)+vec2(210.,-180.)-gateCenter;
          float u=dot(xy,gateAxis),v=dot(xy,vec2(-gateAxis.y,gateAxis.x));
          // Restore the pavement that the aerial image's canopy conceals. Feather
          // into the original entrance road and avoid the photographed shoulders.
          float roadway=gateHalf-1.45*smoothstep(16.,36.,v);
          float road=(1.-smoothstep(roadway-.05,roadway+1.45,abs(u)))*smoothstep(-14.,-6.,v)*(1.-smoothstep(30.,40.,v));
          // Wheel paths pass between splitter islands. Windblown sand
          // accumulates at curb toes and across the shoulders.
          float spacing=.69*gateHalf;
          float lateral=abs(mod(u,spacing)-.5*spacing);
          float rim=spacing*.5-lateral-mix(1.01,.08,smoothstep(3.87,18.,v));
          float tracks=exp(-pow(abs(lateral-.84)/.40,2.));
          float dust=max(smoothstep(gateHalf-1.6,gateHalf+.5,abs(u)),
                         (1.-smoothstep(.01,.81,rim))*(1.-smoothstep(14.,20.,v)));
          vec2 q=xy/vec2(620.,652.);
          vec3 gravel=texture2D(siteOrtho,vec2(.27,.34)+.40*q).rgb;
          float gritValue=dot(gravel,vec3(.24,.62,.14));
          // Filter a patch of ballast down to aggregate scale. Keep the
          // texture gradients continuous at the repeat boundary during a bank.
          vec2 gritUV=vec2(u,v)/5.6;
          float grain=textureGrad(siteOrtho,vec2(.27,.34)+.064*fract(gritUV),
                                  .064*dFdx(gritUV),.064*dFdy(gritUV)).g;
          vec2 sweep=vec2(u*.33,v*.108);
          float scuff=textureGrad(siteOrtho,vec2(.27,.34)+.064*fract(sweep),
                                  .064*dFdx(sweep),.064*dFdy(sweep)).g;
          float wear=clamp(.50+.46*gritValue+.64*grain+.65*(scuff-grain*.5-.2),.54,1.32);
          vec3 asphalt=vec3(.287,.291,.288)*wear;
          asphalt*=1.-.26*tracks-.17*(1.-smoothstep(.01,.31,rim));
          asphalt=mix(asphalt,vec3(.56,.438,.315),dust*(.45+.27*gritValue));
          float px=max(.016,.46*fwidth(u));
          float doubleLine=1.-smoothstep(.065-px,.065+px,abs(abs(u)-.147));
          float shoulder=1.-smoothstep(.08-px,.08+px,abs(abs(u)-roadway+.56));
          float paint=max(doubleLine*smoothstep(18.4,20.2,v),shoulder);
          asphalt=mix(asphalt,vec3(.86,.73,.41),paint*(.62+.25*gritValue)*(1.-smoothstep(.14,.39,px)));
          // Continue the concrete and painted stop bars on the native
          // triangles where a rise in the survey hides part of the mesh.
          float pv=max(.018,.50*fwidth(v));
          float nose=abs(u)<spacing*.5?19.7:16.9;
          float split=1.01-.60*clamp((v-3.87)/(nose-5.27),0.,1.)-.30*clamp((v-nose+1.4)/1.4,0.,1.);
          float curb=spacing*.5-lateral-split;
          float band=smoothstep(-4.1-pv,-4.1+pv,v)*(1.-smoothstep(nose-pv,nose+pv,v));
          asphalt*=1.-.40*band*(1.-smoothstep(.0,.29,abs(curb)));
          asphalt=mix(asphalt,vec3(.72,.64,.53)*wear,band*(1.-smoothstep(-px,px,curb)));
          // Paint only the two inbound lanes. The repeating curb
          // distance also has minima just beyond both shoulders.
          float laneOffset=abs(abs(u)-.346*gateHalf);
          float stopBar=max(laneOffset-1.63,abs(v-4.64)-.15);
          float arrow=max(abs(v-13.175)-1.925,laneOffset-(v<12.7?.83*clamp((v-11.25)/1.45,0.,1.):.14));
          float stripe=1.-smoothstep(-pv,pv,min(stopBar,arrow));
          asphalt=mix(asphalt,vec3(.86,.823,.73)*wear,stripe*(1.-smoothstep(.17,.45,pv)));
          color=mix(color,asphalt,road);
          // Replace the parked cars in the ortho under the modelled rows.
          // Stall boundaries and painted lines follow the actual entrance axis.
          float row=abs(u+30.);
          float stalls=(1.-smoothstep(5.7,6.25,row))*smoothstep(-16.8,-16.3,v)*(1.-smoothstep(27.9,28.7,v));
          float dividers=abs(mod(v+14.85,2.95)-1.475);
          float lines=1.-smoothstep(.058-pv,.058+pv,dividers);
          float spine=1.-smoothstep(.13-px,.13+px,row);
          float parking=(1.-smoothstep(12.2,14.,row))*smoothstep(-24.,-18.,v)*(1.-smoothstep(30.,36.,v));
          float office=(1.-smoothstep(2.85,3.65,abs(u+13.35)))*smoothstep(1.5,3.,v)*(1.-smoothstep(19.,22.,v));
          float drive=min(1.,parking+office);
          vec3 lot=mix(vec3(.39,.38,.35),vec3(.51,.46,.392),stalls)*wear;
          lot=mix(lot,vec3(.87,.849,.76),max(lines,spine)*stalls*(1.-smoothstep(.11,.33,pv)));
          float bay=abs(mod(v-5.26+2.94,5.88)-2.94);
          float officePaint=(1.-smoothstep(.069-pv,.069+pv,abs(bay-1.47)))*office;
          lot=mix(lot,vec3(.835,.798,.71)*wear,officePaint*(1.-smoothstep(.13,.33,pv)));
          color=mix(color,lot,drive);
          float occluded=texture2D(vehicleShade,(vec2(u,v)+vec2(44.,24.))/64.).r;
          color*=1.-occluded*vec3(.88,.855,.81);
          // A graded sand apron connects the narrow pedestrian shoulder
          // to the native sandstone outside the east edge of the facility.
          float margin=smoothstep(roadway+.5,roadway+5.7,u+2.2*(grain-.5));
          float edge=margin*smoothstep(-34.,-11.,v)*(1.-smoothstep(33.,52.,v));
          color=mix(color,vec3(.68,.47,.32)*wear,.58*edge);
          float alpha=mix(.9,.994,max(road,drive))*(1.-edge);
          gl_FragColor=vec4(color*clamp(.89+.18*up,.75,1.05),alpha*f);
        }`});
      const layer=new T.Mesh(sub,material);layer.name='Horseshoe Bend · trailhead and footpaths';layer.renderOrder=1;
      layers.push([o,layer]);shaderChanges.push(layer);
    });
    for(const [tile,layer] of layers)tile.add(layer);
  }
  const block=(x,z)=>heights.find(b=>Math.abs(x-b.x)<b.radius&&Math.abs(z-b.z)<b.radius&&inside(b.ring,x,z));
  if(alaska){
    const tmp=new T.Matrix4(),q=new T.Vector3(),backup=new T.Matrix4();
    scene.traverse(o=>{if(!o.isInstancedMesh||!o.geometry||o===group)return;
      const name=[o.name,o.parent?.name,o.material?.name].join(' ').toLowerCase();
      if(!/tree|spruce|canopy|pine|crown|trunk|fir|forest/.test(name))return;
      o.updateWorldMatrix(true,false);
      for(let i=0;i<o.count;i++){o.getMatrixAt(i,tmp);backup.copy(tmp);q.setFromMatrixPosition(tmp).applyMatrix4(o.matrixWorld);
       if(block(q.x,q.z)){tmp.elements[13]-=180;hiddenTrees.push({o,i,base:backup.clone(),hide:tmp.clone()});o.setMatrixAt(i,tmp);o.instanceMatrix.needsUpdate=true;}}
    });
  }
  // The wide approach path below the stairs lies directly on the scan.
  // It has no collision surface of its own. Keep foliage off the tread.
  function onTrail(x,z){
    if(!alaska)return false;
    for(const {pts,type} of data.lanes){
      const width=type==='service'?4:2.35;
      for(let i=1;i<pts.length;i++){
        const [u,v]=pts[i-1],dx=pts[i][0]-u,dz=pts[i][1]-v;
        const t=Math.max(0,Math.min(1,((x-u)*dx+(z-v)*dz)/(dx*dx+dz*dz||1)));
        if((x-u-t*dx)**2+(z-v-t*dz)**2<width*width)return true;
      }
    }
    return false;
  }
  return {groundLevel:level,onTrail,stats:{count:receipts.length,facilities:receipts,stairTreads,solidCoverTriangles:coverCount,terrainMaterials:shaderChanges.length,trees: hiddenTrees.length},
    setEnabled(on){group.visible=on;for(const layer of shaderChanges)layer.visible=on;for(const v of hiddenTrees){v.o.setMatrixAt(v.i,on?v.hide:v.base);v.o.instanceMatrix.needsUpdate=true;}},
    clearance(x,z){if(!group.visible)return -Infinity;const hit=block(x,z);const roof=hit?.principal?survey.roof(x,z)+.18:-Infinity;return Math.max(roof,coveredHeight(x,z),survey?.surface(x,z)??-Infinity);}};
};
