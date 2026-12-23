/* Registered western architecture for Aerie 0.39.0. See SOURCES.md. */
window.installWesternBuildings = async function installWesternBuildings(T,scene,world,renderer,base='world-buildings/western/') {
  const region=world.region, root=new T.Group();root.name='Western architectural study · '+region;
  const sites=[],auxToggles=[],owned=[], switches=[], batches=new Map(),textures=[], materials=new Set();
  const stats={region,buildings:0,windows:0,doors:0,canopies:0,photographedRoofs:0,roofEdges:0,triangles:0,clusters:0,byType:{}};
  const neutral={setEnabled(){},dispose(){},stats,sites};
  if(!['yellowstone','lofoten','swiss','acadia','crater'].includes(region))return neutral;
  const url=name=>window.aerieAssetURL?.(base+'assets/'+name)||base+'assets/'+name;
  async function json(name){const r=await fetch(url(name));if(!r.ok)throw Error(name+' '+r.status);return r.json();}
  async function image(path,repeat=false){
    const map=await new T.TextureLoader().loadAsync(path);map.colorSpace=T.SRGBColorSpace;map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    if(repeat)map.wrapS=map.wrapT=T.RepeatWrapping;textures.push(map);return map;
  }
  let yellow=null,reinePhotos=null,roofImage=null;
  const loads=[image('building-boards.webp',true),image('building-shingles.webp',true),image('building-fieldstone.webp',true)];
  if(region==='yellowstone'){loads.push(json('yellowstone.json'),image(url('yellowstone-real-roofs.webp')),json('yellowstone-lidar.json'));}
  if(region==='lofoten'){loads.push(json('reine-roofs.json'),image(url('reine-roofs.webp')));}
  const [woodMap,roofMap,stoneMap,records,registered,lidar]=await Promise.all(loads);
  if(region==='yellowstone'){yellow=records;roofImage=registered;}if(region==='lofoten'){reinePhotos=records;roofImage=registered;}
  const mat=(options={})=>{const m=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.78,...options});materials.add(m);return m;};
  const wood=mat({map:woodMap}),slate=mat({map:roofMap}),stone=mat({map:stoneMap}),metal=mat({roughness:.55,metalness:.19}),paint=mat(),glazing=mat({roughness:.19,metalness:.18});
  const roofPhoto=roofImage?mat({map:roofImage}):null;
  glazing.userData.aerieOpening='clear';
  if(scene.userData.buildingLight?.glaze)scene.userData.buildingLight.glaze(glazing,.78);
  const color=new T.Color(),vec=new T.Vector3(),up=new T.Vector3(0,1,0);
  const colors={pine:0x755743,aged:0x796b56,eave:0x7a6351,coal:0x3e4443,white:0xe6dfd0,cream:0xdbd3b9,glass:0x426071,wooden:0x9b7e60,stone:0x82796b,rust:0x945c42};
  let cluster='',regionalClearance=null,registerFlightFace=null;
  function record(name,kind,x,y,z,size){cluster=Math.floor(x/135)+','+Math.floor(z/135);sites.push({name,kind,x,y,z,size});stats.buildings++;stats.byType[kind]=(stats.byType[kind]||0)+1;}
  function batch(m){const k=cluster+'|'+m.uuid;if(!batches.has(k))batches.set(k,{m,p:[],c:[],uv:[]});return batches.get(k);}
  function face(m,points,tint,uv){
    if(registerFlightFace)registerFlightFace(points);
    const b=batch(m);color.set(tint);const order=points.length===3?[0,1,2]:[0,1,2,0,2,3];
    for(const i of order){const p=points[i];b.p.push(p[0],p[1],p[2]);b.c.push(color.r,color.g,color.b);b.uv.push(...(uv?.[i]||[0,0]));}
  }
  function plank(m,a,b,width,depth,tint){
    const A=new T.Vector3(...a),B=new T.Vector3(...b),dir=B.clone().sub(A),len=dir.length();if(len<.001)return;dir.multiplyScalar(1/len);
    const lateral=new T.Vector3().crossVectors(dir,Math.abs(dir.y)>.98?new T.Vector3(0,0,1):up).normalize().multiplyScalar(width*.5);
    const n=new T.Vector3().crossVectors(lateral,dir).normalize().multiplyScalar(depth*.5),corners=[];
    for(const end of [A,B])for(const [v,w] of [[-1,-1],[1,-1],[1,1],[-1,1]])corners.push(end.clone().addScaledVector(lateral,v).addScaledVector(n,w).toArray());
    const uv=[[0,0],[len*.62,0],[len*.62,.78],[0,.78]];
    for(const [a,b,c,d] of [[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0],[4,7,6,5]])face(m,[corners[a],corners[b],corners[c],corners[d]],tint,uv);
  }
  function wallFrame(a,b,cx,cz,winding=0){
    const L=Math.hypot(b[0]-a[0],b[1]-a[1]),ux=(b[0]-a[0])/L,uz=(b[1]-a[1])/L,mx=(a[0]+b[0])/2,mz=(a[1]+b[1])/2;
    let nx=uz,nz=-ux;if((winding||((mx-cx)*nx+(mz-cz)*nz))<0){nx=-nx;nz=-nz;}
    return {L,ux,uz,nx,nz,pt:(s,y,d=0)=>[a[0]+s*ux+d*nx,y,a[1]+s*uz+d*nz]};
  }
  function panel(m,F,s,y,w,h,d,tint){
    face(m,[F.pt(s-w/2,y,d),F.pt(s+w/2,y,d),F.pt(s+w/2,y+h,d),F.pt(s-w/2,y+h,d)],tint,[[0,0],[w*.55,0],[w*.55,h*.80],[0,h*.80]]);
  }
  function bar(m,F,s,y,w,h,d,t,shade){
    const P=(u,v,k)=>F.pt(s+u,y+v,d+k);
    const a=P(-w/2,0,0),b=P(w/2,0,0),c=P(w/2,h,0),e=P(-w/2,h,0),f=P(-w/2,0,t),g=P(w/2,0,t),i=P(w/2,h,t),j=P(-w/2,h,t);
    const uv=[[0,0],[w*.6,0],[w*.6,h*.7],[0,h*.7]];
    for(const q of [[f,g,i,j],[a,f,j,e],[g,b,c,i],[e,j,i,c]])face(m,q,shade,uv);
  }
  function fitting(F,s,y,w,h,trim,opt={}){
    if(w<.31||h<.35)return;
    const d=opt.offset??.08,ts=Math.max(.059,Math.min(.13,w*.074)),depth=opt.deep?.16:.092;
    // A recessed glass plane, projecting casing, divided lights and a sill have separate depth.
    panel(metal,F,s,y-.045,w+.14,h+.11,d,0x2c3536);panel(glazing,F,s,y,w,h,d+.027,opt.glass||colors.glass);
    for(const k of [-1,1])bar(paint,F,s+k*(w+ts)/2,y-ts,ts,h+2*ts,d+.027,depth,trim);
    bar(paint,F,s,y+h,w+2*ts,ts,d+.031,depth,trim);
    bar(wood,F,s,y-ts,w+.24,ts,d+.026,depth+.059,trim);
    if(w>.70)panel(paint,F,s,y,.045,h,d+.083,trim);if(h>1.13)panel(paint,F,s,y+h*.55,w,.042,d+.087,trim);
    stats.windows++;
  }
  function door(F,s,y,w,h,trim,load=false){
    const t=load?0x685a49:0x554c43;bar(wood,F,s,y,w,h,.065,.094,t);
    for(const sign of [-1,1])bar(paint,F,s+sign*(w+.13)/2,y-.012,.13,h+.15,.106,.13,trim);
    bar(paint,F,s,y+h,w+.27,.14,.11,.14,trim);
    if(load){for(const sign of [-1,1])plank(wood,F.pt(s+sign*w*.44,y+.15,.205),F.pt(s+sign*.04,y+h-.16,.205),.095,.07,trim);panel(metal,F,s,y,.042,h,.22,colors.coal);}
    else{fitting(F,s,y+h*.46,w*.57,h*.39,trim,{offset:.194});bar(metal,F,s+w*.31,y+h*.45,.052,.15,.208,.065,0x949082);}
    stats.doors++;
  }
  function porch(F,s,y,w,depth,clear,trim,o={}){
    const edge=y+clear,back=edge+.37+Math.min(.6,depth*.20);
    const a=F.pt(s-w/2,back,.04),b=F.pt(s+w/2,back,.04),c=F.pt(s+w/2,edge,depth),d=F.pt(s-w/2,edge,depth);
    face(slate,[a,b,c,d],o.roof||0x686253,[[0,0],[w*.4,0],[w*.4,depth*.45],[0,depth*.45]]);
    plank(wood,d,c,.20,.20,trim);
    for(const sign of [-1,1]){const at=s+sign*(w/2-.19);plank(wood,F.pt(at,y-.05,depth-.16),F.pt(at,edge,depth-.16),o.heavy?.24:.14,o.heavy?.24:.14,trim);plank(wood,F.pt(at,edge-.52,depth-.16),F.pt(at-sign*.42,edge-.04,depth-.16),.10,.09,trim);}
    if(o.floor){bar(wood,F,s,y-.18,w+.25,.16,.06,depth+.07,0x887663);bar(stone,F,s,y-.42,w*.71,.20,depth+.06,.46,0x897e71);}
    stats.canopies++;
  }
  const sum=(pts,i)=>pts.reduce((s,p)=>s+p[i],0)/pts.length;
  function roofEdges(B,F,a,b,ha,hb){
    const over=B.roofOver??.24,trim=B.trim??colors.cream;
    const an=F.pt(0,ha+.036,.0),bn=F.pt(F.L,hb+.036,0),bo=F.pt(F.L,hb+.008,over),ao=F.pt(0,ha+.008,over);
    face(slate,[an,bn,bo,ao],B.slate||0x756c61,[[0,0],[F.L*.47,0],[F.L*.47,.4],[0,.4]]);
    face(paint,[F.pt(0,ha-.15,over),F.pt(F.L,hb-.15,over),bo,ao],trim);stats.roofEdges++;
  }
  function support(B){
    const {ring,kind}=B,cx=sum(ring,0),cz=sum(ring,1),area=Math.abs(ring.reduce((s,p,i)=>s+p[0]*ring[(i+1)%ring.length][1]-p[1]*ring[(i+1)%ring.length][0],0))*.5;
    const fs=ring.map((a,i)=>wallFrame(a,ring[(i+1)%ring.length],cx,cz)),longest=Math.max(...fs.map(v=>v.L));
    record(B.name,kind,cx,B.base+B.h*.45,cz,Math.max(longest,Math.sqrt(area)));
    const sorted=fs.map((f,i)=>({i,L:f.L,score:f.L*(B.facing?(.67+.33*Math.max(-.8,f.nx*B.facing[0]+f.nz*B.facing[1])):1)})).sort((a,b)=>b.score-a.score);
    const main=sorted.find(o=>o.i!==B.photoFace)?.i??sorted[0].i;
    const trim=B.trim||colors.cream;
    for(let i=0;i<ring.length;i++){
      const f=fs[i];if(!isFinite(f.L)||f.L<.65)continue;
      const a=ring[i],b=ring[(i+1)%ring.length],ya=B.roofY(a[0],a[1]),yb=B.roofY(b[0],b[1]);
      if(!B.noEaves){const mid=f.pt(f.L/2,0),ym=B.roofY(mid[0],mid[2]);
        if(Math.abs(ym-(ya+yb)/2)>.12){const m=[mid[0],mid[2]];roofEdges(B,wallFrame(a,m,cx,cz),a,m,ya,ym);roofEdges(B,wallFrame(m,b,cx,cz),m,b,ym,yb);}else roofEdges(B,f,a,b,ya,yb);}
      if(B.roofOnly)continue;
      const hf=Math.min(B.h,Math.min(ya,yb)-B.base);
      if(hf<1.65||f.L<1.55)continue;
      const front=i===main,protect=i===B.photoFace;
      const utility=B.utility||false,load=B.freight||false, floors=B.floors||Math.max(1,Math.min(3,Math.floor((hf+.42)/2.75)));
      const post=Math.min(.20,Math.max(.11,longest*.009));
      bar(wood,f,.08,B.base+.055,post,Math.max(.7,Math.min(ya-B.base-.11,16)),.026,.085,trim);
      if(protect||B.skipWalls||B.observedFaces?.[i]?.[7]?.length)continue;
      const spacing=B.spacing||3.3,count=Math.min(16,Math.max(front?1:0,Math.floor(f.L/spacing)));
      const doorIx=Math.floor(count/2),doorU=(doorIx+.5)*f.L/Math.max(1,count);
      const placeDoor=front&&f.L>2.65;
      if(placeDoor){const w=load?Math.min(4.5,f.L*.52):Math.min(1.26,f.L*.31),h=load?Math.min(3.24,hf*.72):Math.min(2.21,hf*.83);
        door(f,doorU,B.base+.08,w,h,trim,load);if(!utility&&B.porch!==false&&f.L>4.5&&hf>2.72)porch(f,doorU,B.base+.10,Math.min(f.L*.63,B.portico?8.7:3.24),B.portico?2.85:1.13,Math.min(hf-.3,B.portico?3.9:2.51),B.beam||trim,{heavy:B.portico,floor:true});}
      if(!utility)for(let lev=0;lev<floors;lev++)for(let k=0;k<count;k++){
        if(placeDoor&&lev===0&&k===doorIx)continue;const s=(k+.5)*f.L/count;
        const wy=B.base+(B.offset??.84)+lev*(B.floorStep||2.65),height=Math.min(B.winH||1.18,Math.min(ya,yb)-wy-.18);if(height<.54)continue;
        fitting(f,s,wy,Math.min(B.winW||1.08,f.L/count*.63),height,trim,{deep:B.portico,offset:B.windowOffset||.095,glass:B.glass});}
    }
    return {fs,main,cx,cz,size:longest};
  }
  function tileUV(rec,x,z,extent){const [a,b,c,d,s,t,w,h]=rec;return [(s+(x-a)/(c-a)*w)/extent,1-(t+(z-b)/(d-b)*h)/extent];}
  function cloneMat(original,opts){const m=original.clone();Object.assign(m,opts);materials.add(m);return m;}
  if(region==='yellowstone'){
    const group=scene.getObjectByName('Yellowstone · mapped timber buildings');if(!group)throw Error('Yellowstone architecture not loaded');
    const wallByFirst=new Map(),hash=(x,z)=>Math.round(x*100)+','+Math.round(z*100);
    for(const wall of group.children){
      if(wall.name!=='Yellowstone · timber façade')continue;
      const pts=wall.geometry.attributes.position;wallByFirst.set(hash(pts.getX(0),pts.getZ(0)),wall);
    }
    const roofMat=new T.MeshStandardMaterial({map:roofImage,color:0xaaa9a6,flatShading:false,roughness:.89,side:T.DoubleSide});materials.add(roofMat);
    roofMat.onBeforeCompile=shader=>{
      shader.uniforms.westShakes={value:roofMap};shader.vertexShader='varying vec3 westSiteP;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nwestSiteP=position;');
      shader.fragmentShader='varying vec3 westSiteP;uniform sampler2D westShakes;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
        vec3 materialSample=texture2D(westShakes,(westSiteP.xz+westSiteP.y*.17)*.29).rgb;
        float roughBand=clamp(dot(materialSample,vec3(.26,.57,.17))-.30,-.24,.44);
        float chartLuma=dot(diffuseColor.rgb,vec3(.24,.60,.16)); diffuseColor.rgb=mix(vec3(chartLuma),diffuseColor.rgb,.40)*(.86+roughBand*.60);
      `);};
    // Weathered shingle, darker new shingle, and dark green or brown metal.
    const cabinRoofs=[[1,1,1],[.68,.62,.60],[1.08,1.10,1.12],[.50,.64,.56],[.78,.66,.56]].map(tone=>{
      const m=new T.MeshStandardMaterial({map:roofImage,color:new T.Color().setRGB(...tone),side:T.DoubleSide,roughness:.94});
      materials.add(m);return m;});
    const shadeCabin=s=>{
      s.uniforms.shakeTiles={value:roofMap};
      s.vertexShader='varying vec3 cabinLocal;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncabinLocal=position;');
      s.fragmentShader='varying vec3 cabinLocal;uniform sampler2D shakeTiles;\n'+s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
        vec3 n=normalize(cross(dFdx(cabinLocal),dFdy(cabinLocal)));
        vec2 slope=length(n.xz)>.04?normalize(n.xz):vec2(0.,1.);
        vec2 grain=vec2(dot(cabinLocal.xz,vec2(-slope.y,slope.x)),dot(cabinLocal.xz,slope)/max(.52,abs(n.y)))*.34;
        vec3 sampleWood=texture2D(shakeTiles,grain).rgb;
        float aerial=dot(diffuseColor.rgb,vec3(.23,.62,.15));
        float board=dot(sampleWood,vec3(.23,.62,.15));
        diffuseColor.rgb=diffuse*mix(vec3(.022,.025,.028),vec3(.100,.113,.122),clamp(.22+1.5*board+.32*aerial,0.,1.));`);
    };
    for(const m of cabinRoofs)m.onBeforeCompile=shadeCabin;
    const timberMats=new Map(),clerestories=[];
    for(let id=1;id<yellow.length;id++){
      const [name,ring,rec]=yellow[id],wall=wallByFirst.get(hash(...ring[0]));
      if(!wall)throw Error('Missing mapped Yellowstone building '+id);
      const roof=group.children[group.children.indexOf(wall)+1];if(roof.name!=='Yellowstone · shingled roof')throw Error('Unpaired Yellowstone roof '+id);
      const pos=wall.geometry.attributes.position,y=pos.getY(0),h=pos.getY(2)-y;
      const cx=sum(ring,0),cz=sum(ring,1),span=Math.max(...ring.map(p=>Math.hypot(p[0]-ring[0][0],p[1]-ring[0][1])));
      const dist=ring.map(p=>Math.hypot(p[0]-cx,p[1]-cz)),rs=dist.reduce((s,x)=>s+x,0)/dist.length;
      const tank=ring.length>=13&&Math.max(...dist)-Math.min(...dist)<rs*.17;
      let kind=tank?'round utility tank':/Station/.test(name)?(/Service/.test(name)?'service station':/Fire/.test(name)?'fire station':'ranger station'):/Visitor/.test(name)?'visitor center':/Store|Lodge|Dorm|Center|Office/.test(name)?'public building':span<7.7?'outbuilding':span<19?'cabin':'timber building';
      const seed=(id*114007)%31, palette=kind==='cabin'?[0x39424a,0x333c43,0x40474b,0x30383f]:kind==='outbuilding'?[0x3e464b,0x434a4f,0x394044]:[0x434c52,0x475056,0x4d555a];
      // Compact, mapped lodging rows in the northern of the two lodge loops.
      const guestCabin=!name&&cx>-134&&cx< -18&&cz>-106&&cz<31&&span>6.4&&span<18&&ring.length<=6;
      // The low sun and the building finish add much red, so the paint is a
      // cool charcoal that comes out as dull weathered brown on the screen.
      const cabinTints=[0x30393f,0x293138,0x394044,0x252c33,0x343a3c];
      const cabinRoof=cabinRoofs[((id*7+Math.floor(cx/9))%5+5)%5];
      const tint=guestCabin?cabinTints[(id*3)%cabinTints.length]:palette[seed%palette.length],matKey=tank?'tank':String(tint);
      if(!timberMats.has(matKey)){const m=cloneMat(wall.material,tank?{map:null,color:new T.Color(0xa4ac9a),roughness:.68,metalness:.15}:{map:woodMap,color:new T.Color(tint),roughness:.89});timberMats.set(matKey,m);}
      const measured=lidar[id],groundOffset=y+.25;let hDisplay=h,edgeLists=null;
      const wallSwitch={mesh:wall,old:wall.material,on:timberMats.get(matKey)};
      let g;if(measured){
        const pp=measured.p,positions=[],uvs=[],normals=[],xy=measured.o;edgeLists=measured.edges;
        for(let k=0;k<pp.length;k+=3){
          const x=xy[0]+pp[k]/100,z=xy[1]+pp[k+2]/100;
          positions.push(x,groundOffset+pp[k+1]/100,z);uvs.push(...tileUV(rec,x,z,2048));
        }
        g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));const forward=[];for(let n=0;n<measured.i.length;n+=3)forward.push(measured.i[n],measured.i[n+2],measured.i[n+1]);const mainCount=forward.length;if(measured.s?.length)forward.push(...measured.s);g.setIndex(forward);g.addGroup(0,mainCount,0);
        if(forward.length>mainCount)g.addGroup(mainCount,forward.length-mainCount,1);g.computeVertexNormals();
        const pts=[],tex=[];const topTriangles=[];
        for(let e=0;e<ring.length;e++){
          const a=ring[e],b=ring[(e+1)%ring.length],hh=edgeLists[e],L=Math.hypot(a[0]-b[0],a[1]-b[1]);
          for(let j=0;j<hh.length-1;j++){
            const u=j/(hh.length-1),v=(j+1)/(hh.length-1),ax=a[0]+(b[0]-a[0])*u,az=a[1]+(b[1]-a[1])*u,bx=a[0]+(b[0]-a[0])*v,bz=a[1]+(b[1]-a[1])*v,ay=groundOffset+hh[j],by=groundOffset+hh[j+1];
            pts.push(ax,y,az,bx,y,bz,bx,by,bz,ax,y,az,bx,by,bz,ax,ay,az);
            tex.push(u*L*.32,0,v*L*.32,0,v*L*.32,(by-y)*.28,u*L*.32,0,v*L*.32,(by-y)*.28,u*L*.32,(ay-y)*.28);
          }
        }
        const wGeom=new T.BufferGeometry();wGeom.setAttribute('position',new T.Float32BufferAttribute(pts,3));wGeom.setAttribute('uv',new T.Float32BufferAttribute(tex,2));wGeom.computeVertexNormals();
        wallSwitch.oldG=wall.geometry;wallSwitch.newG=wGeom;hDisplay=measured.eave+.25;stats.lidarRoofs=(stats.lidarRoofs||0)+1;
      }else{
        g=roof.geometry.clone();const v=g.attributes.position,uv=[];
        for(let k=0;k<v.count;k++)uv.push(...tileUV(rec,v.getX(k),v.getZ(k),2048));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      }
      switches.push(wallSwitch,{mesh:roof,old:roof.material,on:measured?[guestCabin?cabinRoof:roofMat,timberMats.get(matKey)]:(guestCabin?cabinRoof:roofMat),oldG:roof.geometry,newG:g});stats.photographedRoofs++;
      const ed=ring.map((p,i)=>{const q=ring[(i+1)%ring.length];return [Math.hypot(p[0]-q[0],p[1]-q[1]),p,q];}).sort((a,b)=>b[0]-a[0])[0],nx=(ed[2][1]-ed[1][1])/ed[0],nz=-(ed[2][0]-ed[1][0])/ed[0],half=Math.max(2,...ring.map(p=>Math.abs((p[0]-cx)*nx+(p[1]-cz)*nz))),rise=Math.min(4.5,Math.max(1.15,span*.07));
      const roofY=(x,z)=>{
        if(edgeLists){let nearest=Infinity,val=y+hDisplay;for(let e=0;e<ring.length;e++){
          const a=ring[e],b=ring[(e+1)%ring.length],dx=b[0]-a[0],dz=b[1]-a[1],tt=Math.min(1,Math.max(0,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1))),d=(x-a[0]-tt*dx)**2+(z-a[1]-tt*dz)**2;
          if(d<nearest){const row=edgeLists[e],ix=tt*(row.length-1),j=Math.min(row.length-2,Math.floor(ix));val=groundOffset+row[j]+(row[j+1]-row[j])*(ix-j);nearest=d;}}
          return val;}
        return y+h+rise*Math.max(0,1-Math.abs((x-cx)*nx+(z-cz)*nz)/half);
      };
      if(tank){record(name||'Mapped circular utility structure '+id,kind,cx,y+h,cz,rs*2);for(let k=0;k<ring.length;k++){
        const a=ring[k],b=ring[(k+1)%ring.length];for(const level of [.23,.58,.92])plank(metal,[a[0],y+h*level,a[1]],[b[0],y+h*level,b[1]],.09,.10,0x878e87);}
        continue;
      }
      const civic=['visitor center','public building','ranger station','fire station'].includes(kind),bay=kind==='service station'||kind==='fire station';
      const B={name:name||'Mapped Yellowstone structure '+id,kind,ring,base:y,h:hDisplay,roofY,noEaves:!!measured,trim:civic?0x596064:0x384047,beam:0x323a40,slate:0x7b7870,portico:civic,freight:bay,utility:kind==='outbuilding',porch:!bay,spacing:civic?3.8:3.15,winW:civic?1.44:1.01,winH:civic?1.43:1.08,glass:civic?0x495e66:0x3d5255,roofOver:civic?.51:.31};
      if(guestCabin){B.skipWalls=true;B.porch=false;}
      const {fs,main}=support(B),F=fs[main],u=F.L*.5;
      if(guestCabin){
        // The lodge's cabin rows have dark red-brown board-and-batten walls,
        // exposed diagonal braces, shallow concrete steps and cream door slabs.
        // The OSM wall loops and lidar roof silhouettes are retained.
        const shortFaces=fs.filter(f=>f.L>2.8).sort((a,b)=>a.L-b.L);
        const entryFaces=new Set(shortFaces.filter(f=>f.L<=shortFaces[0].L*1.22).slice(0,span>10.8?2:1));
        const siding=cabinTints[(id*3)%cabinTints.length],trim=0x262d33;
        for(let e=0;e<fs.length;e++){
          const f=fs[e],len=f.L;if(len<.8)continue;
          const wallTop=s=>{const p=f.pt(s,0);return roofY(p[0],p[2])-.15;},ht=Math.min(wallTop(.10),wallTop(len-.10))-y;
          if(ht<1.3)continue;
          const entrance=entryFaces.has(f),doorU=len*.58;
          const bays=entrance?1:Math.max(1,Math.min(4,Math.floor(len/2.3)));
          const windows=entrance?[len*.23]:Array.from({length:bays},(_,j)=>(j+.50)*len/bays);
          const blocked=s=>(entrance&&Math.abs(s-doorU)<.58)||windows.some(q=>Math.abs(q-s)<.43);
          panel(wood,f,len/2,y+.025,len,ht-.03,.034,siding);
          for(let s=.13;s<len-.09;s+=.43){
            if(blocked(s))continue;
            const top=wallTop(s)-.055;
            if(top>y+.21)bar(wood,f,s,y+.10,.063,top-y-.10,.066,.045,trim);
          }
          for(const u of windows){
            const top=Math.min(y+1.83,y+ht-.18),bottom=y+.79;if(top-bottom<.45)continue;
            fitting(f,u,bottom,.59,top-bottom,0x8c8172,{offset:.092,glass:0x2f3a37});
            panel(paint,f,u,bottom+(top-bottom)*.50,.57,.035,.196,0x9c9282);
          }
          if(entrance){const h=Math.min(2.08,ht-.13);
            bar(paint,f,doorU,y+.115,.87,h,.10,.061,0x70757a);
            for(let j=1;j<5;j++)panel(wood,f,doorU,y+.12+h*j/5,.73,.025,.17,0x4a5054);
            for(const sign of [-1,1])bar(wood,f,doorU+sign*.48,y+.09,.10,h+.13,.086,.12,trim);
            bar(wood,f,doorU,y+h+.12,1.06,.10,.10,.12,trim);
            bar(stone,f,doorU,y-.09,1.34,.19,.035,.67,0xc1b5a2);stats.doors++;
          }
          for(const [s,t] of [[.13,.92],[len-.13,len-.92]]){
            if(len<4.3||blocked(t)||blocked(s))continue;
            plank(wood,f.pt(s,y+.19,.125),f.pt(t,y+ht-.15,.125),.09,.071,0x262c31);
          }
          if(len>3)for(let s=.25;s<len-.14;s+=.74){
            const h=wallTop(s)-.05;
            plank(wood,f.pt(s,h-.11,.035),f.pt(s,h-.014,.26),.08,.09,0x2c3338);
          }
        }
        stats.lodgeCabins=(stats.lodgeCabins||0)+1;
      }

      if(edgeLists){
        for(let e=0;e<ring.length;e++){
          const row=edgeLists[e],f=fs[e];if(f.L<.6)continue;
          for(let j=0;j<row.length-1;j++){
            const a=groundOffset+row[j],b=groundOffset+row[j+1],s0=f.L*j/(row.length-1),s1=f.L*(j+1)/(row.length-1);
            face(paint,[f.pt(s0,a-.14,.19),f.pt(s1,b-.14,.19),f.pt(s1,b,.19),f.pt(s0,a,.19)],0x495055);
            face(slate,[f.pt(s0,a+.01,0),f.pt(s1,b+.01,0),f.pt(s1,b,.19),f.pt(s0,a,.19)],0x827c6e);stats.roofEdges++;}
        }
      }
      if(kind==='service station'){
        // The NPS historic structure survey documents canopied fueling wings on the Upper station.
        const depth=4.85,w=Math.min(13,F.L*.70),level=y+Math.min(4.5,h-.18);
        porch(F,u,y+.06,w,depth,level-y,0x7c624b,{heavy:true,roof:0x777772});
        for(const off of [-.24,.24]){bar(stone,F,u+w*off,y+.015,1.48,.13,depth-.47,.78,0x999485);bar(metal,F,u+w*off,y+.14,.55,1.27,depth-.41,.36,0x87796a);}
      }
      if(kind==='visitor center'&&measured){
        // Jim Peaco's NPS field photograph shows the geyser-facing, tall glazed hall and two
        // shed-roofed window bands. The registered footprint supplies the front orientation
        // and the local 3DEP edge supplies the window head and the rafter profile.
        const f=fs[34],edges=edgeLists[34],top=s=>{
          const t=Math.max(0,Math.min(edges.length-1,s/f.L*(edges.length-1))),i=Math.min(edges.length-2,Math.floor(t));
          return groundOffset+edges[i]+(t-i)*(edges[i+1]-edges[i]);};
        const c=f.L/2,lo=y+.48,ledge=y+1.06;
        for(let k=0;k<10;k++){
          const a=.30+(f.L-.60)*k/10,b=.30+(f.L-.60)*(k+1)/10,h=top(a)-.58,j=top(b)-.58;
          face(glazing,[f.pt(a,ledge,.36),f.pt(b,ledge,.36),f.pt(b,j,.36),f.pt(a,h,.36)],k%4===0?0x536660:0x475b59);
          plank(metal,f.pt(a,ledge,.42),f.pt(a,h,.42),.09,.12,0x998c7a);
          for(let hh=ledge+2.15;hh<Math.min(h,j)-.05;hh+=2.15)plank(metal,f.pt(a,hh,.44),f.pt(b,hh,.44),.09,.12,0xa49983);
          plank(wood,f.pt(a,h+.20,.68),f.pt(b,j+.20,.68),.33,.47,0x8c7861);
          face(slate,[f.pt(a,h+.45,-.12),f.pt(b,j+.45,-.12),f.pt(b,j+.43,1.0),f.pt(a,h+.43,1.0)],0x837c72,[[0,0],[1,0],[1,1],[0,1]]);
        }
        for(const q of [.3,f.L-.3])plank(wood,f.pt(q,lo,.58),f.pt(q,top(q)-.37,.58),.31,.35,0x8c7861);
        bar(stone,f,c,lo,f.L-.4,.56,.34,.22,0x958e7c);
        for(const d of [-2.02,-.66,.66,2.02])fitting(f,c+d,y+.12,1.2,2.18,0x887c68,{offset:.47,glass:0x384b48});
        function shed(width,reach,sill,height,depth){
          const mid=.62*f.L,A=f.pt(mid-width/2,sill+height,reach+.23),B=f.pt(mid+width/2,sill+height,reach+.23);
          const C=f.pt(mid+width/2+.18,sill+height+.95,reach-depth),D=f.pt(mid-width/2-.18,sill+height+.95,reach-depth);
          face(slate,[A,B,C,D],0x8c8880,[[0,0],[width*.25,0],[width*.25,depth*.4],[0,depth*.4]]);
          face(wood,[f.pt(mid-width/2,sill,reach),f.pt(mid-width/2,sill,reach-depth),D,A],0x776a56,[[0,0],[2,0],[2,1],[0,1]]);
          face(wood,[f.pt(mid+width/2,sill,reach),f.pt(mid+width/2,sill,reach-depth),C,B],0x776a56,[[0,0],[2,0],[2,1],[0,1]]);
          const count=Math.round(width/1.3);
          for(let n=0;n<count;n++)fitting(f,mid-width/2+(n+.5)*width/count,sill,width/count-.11,height-.14,0xb5a78e,{offset:reach+.08,glass:0x465552});
          plank(wood,A,B,.17,.25,0x9d907c);clerestories.push({frame:f,mid,width,reach:reach+.24,depth:depth+.24,low:sill+height,high:sill+height+.95});
        }
        shed(17.4,-16.3,y+13.95,1.48,4.15);
        shed(13.2,-7.3,y+8.90,1.20,3.5);
        stats.visitorCenterGlazedHall=true;
      }
      if(kind==='visitor center'&&!measured){
        const w=Math.min(14,F.L*.60),y0=y+hDisplay-.18,apex=y0+3.6;
        face(wood,[F.pt(u-w/2,y0,.12),F.pt(u+w/2,y0,.12),F.pt(u,apex,.12)],0xa69376,[[0,0],[w*.5,0],[w*.25,2]]);
        for(const sign of [-1,1]){const a=F.pt(u+sign*w*.50,y0,.61),b=F.pt(u,apex,.61);plank(wood,a,b,.33,.24,0x715a44);face(slate,[a,b,F.pt(u,apex,-3.25),F.pt(u+sign*w*.5,y0,-3.25)],0x77726a);}
        for(let k=-3;k<=3;k++){const side=k*w*.107,gh=(1-Math.abs(side)/(w*.5))*3.16;if(gh>.6)fitting(F,u+side,y0+.04,w*.088,gh,0x725c48,{offset:.18});}
      }
    }
    // The original stock pane batch also covers the separate Old Faithful Inn.
    // Its window instances are first in the generator's stable source order.
    const stockPanes=group.getObjectByName('Yellowstone · timber building windows');
    if(stockPanes){
      const origin=yellow[0][1],minX=Math.min(...origin.map(r=>r[0]))-.8,maxX=Math.max(...origin.map(r=>r[0]))+.8,minZ=Math.min(...origin.map(r=>r[1]))-.8,maxZ=Math.max(...origin.map(r=>r[1]))+.8;
      const m=new T.Matrix4();let n=0;for(;n<stockPanes.count;n++){
        stockPanes.getMatrixAt(n,m);const v=m.elements;if(v[12]<minX||v[12]>maxX||v[14]<minZ||v[14]>maxZ)break;
      }
      const old=stockPanes.count;auxToggles.push(on=>stockPanes.count=on?n:old);
    }
    const spatial=new Map(),key=(x,z)=>Math.floor(x/24)+','+Math.floor(z/24);
    const footprintIds=new Map(),fkey=(x,z)=>Math.floor(x/64)+','+Math.floor(z/64);
    function insert(map,sz,id,x0,z0,x1,z1){
      for(let ix=Math.floor(x0/sz);ix<=Math.floor(x1/sz);ix++)for(let iz=Math.floor(z0/sz);iz<=Math.floor(z1/sz);iz++){
        const k=ix+','+iz;if(!map.has(k))map.set(k,[]);map.get(k).push(id);}
    }
    const inside=(x,z,p)=>{let ok=false;for(let i=0,j=p.length-1;i<p.length;j=i++){
      const [a,b]=p[i],[c,d]=p[j];if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)ok=!ok;}return ok;};
    for(let i=1;i<yellow.length;i++){
      const ring=yellow[i][1];insert(footprintIds,64,ring,Math.min(...ring.map(p=>p[0])),Math.min(...ring.map(p=>p[1])),Math.max(...ring.map(p=>p[0])),Math.max(...ring.map(p=>p[1])));
      if(!lidar[i])continue;
      const wall=wallByFirst.get(hash(...ring[0])),base=wall.geometry.attributes.position.getY(0)+.25,record=lidar[i],p=record.p;
      const coords=j=>[record.o[0]+p[3*j]*.01,base+p[3*j+1]*.01,record.o[1]+p[3*j+2]*.01];
      for(let j=0;j<record.i.length;j+=3){
        const a=coords(record.i[j]),b=coords(record.i[j+1]),c=coords(record.i[j+2]),dx=b[0]-a[0],dz=b[2]-a[2],ex=c[0]-a[0],ez=c[2]-a[2],det=dx*ez-dz*ex;
        if(Math.abs(det)<.0002)continue;
        const item=[a[0],a[2],a[1],ez/det,-ex/det,-dz/det,dx/det,b[1]-a[1],c[1]-a[1]];insert(spatial,24,item,Math.min(a[0],b[0],c[0]),Math.min(a[2],b[2],c[2]),Math.max(a[0],b[0],c[0]),Math.max(a[2],b[2],c[2]));
      }
    }
    const originalClearance=world.clearance;
    const actualClearance=(x,z,...rest)=>{let attachedRoof=-Infinity;
      if(x>-460&&x<-370&&z>140&&z<210)for(const s of clerestories){
        const f=s.frame,origin=f.pt(s.mid,0,s.reach),dx=x-origin[0],dz=z-origin[2],across=dx*f.ux+dz*f.uz,back=-(dx*f.nx+dz*f.nz);
        if(Math.abs(across)<=s.width/2+.18&&back>=0&&back<=s.depth)attachedRoof=Math.max(attachedRoof,s.low+back/s.depth*(s.high-s.low));}
      for(const t of spatial.get(key(x,z))||[]){
      const rx=x-t[0],rz=z-t[1],u=rx*t[3]+rz*t[4],v=rx*t[5]+rz*t[6];
      if(u>=-.0001&&v>=-.0001&&u+v<=1.0001)return Math.max(world.height(x,z),attachedRoof,t[2]+u*t[7]+v*t[8]);}
      return originalClearance.call(world,x,z,...rest);};
    auxToggles.push(on=>{if(on)world.clearance=actualClearance;else if(world.clearance===actualClearance)world.clearance=originalClearance;});
    let removed=0;
    scene.traverse(o=>{
      if(o.name!=='Yellowstone · surveyed lodgepole and spruce stands')return;
      const g=o.geometry,at=g.attributes.root;if(!at)return;
      const keep=[];for(let i=0;i<at.count;i++){
        const x=at.getX(i),z=at.getZ(i);if(!(footprintIds.get(fkey(x,z))||[]).some(ring=>inside(x,z,ring)))keep.push(i);
      }
      if(keep.length===at.count)return;removed+=at.count-keep.length;
      const next=g.clone();
      for(const [name,attr] of Object.entries(g.attributes))if(attr.isInstancedBufferAttribute){
        const out=new attr.array.constructor(keep.length*attr.itemSize);
        for(const [i,j] of keep.entries())for(let n=0;n<attr.itemSize;n++)out[i*attr.itemSize+n]=attr.array[j*attr.itemSize+n];
        next.setAttribute(name,new T.InstancedBufferAttribute(out,attr.itemSize,attr.normalized,attr.meshPerAttribute));
      }
      next.instanceCount=keep.length;auxToggles.push(on=>o.geometry=on?next:g);owned.push(next);
    });stats.buildingTreeRootsRemoved=removed;
  }
  if(region==='lofoten'){
    const east=window.aerieReineHarbor?.buildings||[],west=window.aerieReineWest?.buildings||[];
    if(east.length+west.length!==239)throw Error('Incomplete Reine building sources');
    const all=east.concat(west);
    const [metalSample,wallRecords,wallMap,island,sakrisMap]=await Promise.all([
      image('lakeside-metal.webp',true),
      json('reine-walls.json'),image(url('reine-walls.webp')),json('sakris-buildings.json'),image(url('sakris-materials.webp'))
    ]);
    const paintedElevations=mat({map:wallMap,roughness:.92});
    paintedElevations.onBeforeCompile=shader=>{
      shader.uniforms.norwayTimber={value:woodMap};
      shader.vertexShader='varying vec3 norwayTimberP;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nnorwayTimberP=position;');
      shader.fragmentShader='varying vec3 norwayTimberP;uniform sampler2D norwayTimber;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
          vec3 board=texture2D(norwayTimber,vec2((norwayTimberP.x+norwayTimberP.z)*.22,norwayTimberP.y*.34)).rgb;
          diffuseColor.rgb*=clamp(.80+dot(board,vec3(.25,.55,.20))*.64,.82,1.15);
        `);
    };
    stats.reineObservedFacades=0;stats.reineTimberGables=0;
    // Preserve the broad paint/material changes from Cappo80's survey shot. Its individual
    // roof cutouts resolve only a few dozen pixels, so slate courses and standing seams use a
    // second metre-scaled material in the directions of each physical roof plane.
    function roofFinish(section,hasPhoto) {
      const working=section==='metal';
      const coating=mat({map:hasPhoto?roofImage:sakrisMap,roughness:working?.72:.87,metalness:working?.085:0});
      coating.onBeforeCompile=shader=>{
        shader.uniforms.reineRoofGrain={value:working?metalSample:sakrisMap};
        shader.vertexShader='varying vec3 reineRoofP;varying vec3 reineRoofN;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nreineRoofP=position;reineRoofN=normal;');
        shader.fragmentShader='varying vec3 reineRoofP;varying vec3 reineRoofN;uniform sampler2D reineRoofGrain;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
          vec2 axis=vec2(reineRoofN.z,-reineRoofN.x);
          axis=length(axis)>.035?normalize(axis):vec2(1.,0.);
          vec2 flank=vec2(-axis.y,axis.x);
          vec2 local=vec2(dot(reineRoofP.xz,axis),dot(reineRoofP.xz,flank)/max(abs(reineRoofN.y),.48));
          ${working?'vec3 grain=texture2D(reineRoofGrain,local/3.35).rgb;float textureTone=clamp(.63+dot(grain,vec3(.25,.55,.20))*1.38,.65,1.31);':
            `// Compute the footprint before wrapping within the slate atlas.
             vec2 course=local/vec2(2.65,1.29),span=vec2(.482,.966);
             vec3 grain=textureGrad(reineRoofGrain,vec2(.507,.016)+span*fract(course),span*dFdx(course),span*dFdy(course)).rgb;
             float textureTone=clamp(.56+dot(grain,vec3(.25,.55,.20))*1.75,.64,1.42);`}
          ${hasPhoto?'vec3 broad=texture2D(map,vMapUv).rgb;diffuseColor.rgb*=mix(vec3(1.),clamp(broad/max(vColor,vec3(.018)),vec3(.49),vec3(1.64)),.40);':''}
          diffuseColor.rgb*=textureTone;
        `);
      };
      coating.customProgramCacheKey=()=>section+(hasPhoto?'Photo':'Local');
      return coating;
    }
    const localRoof={slate:roofFinish('slate',false),metal:roofFinish('metal',false),
      photoSlate:roofFinish('slate',true),photoMetal:roofFinish('metal',true)};
    for(let i=0;i<all.length;i++){
      const b=all[i],ring=b.ring,[rx,rz,nx,nz,half]=b.ridge;
      const model=(x,z)=>b.base+b.eave+b.rise*Math.max(0,1-Math.abs((x-rx)*nx+(z-rz)*nz)/Math.max(half,.1));
      const tri=[];
      if(b.mesh){
        const [[x0,z0],vertices,index]=b.mesh,positions=[];
        for(let j=0;j<vertices.length;j+=3)positions.push([x0+vertices[j]*.1,b.base+vertices[j+1]*.1,z0+vertices[j+2]*.1]);
        for(let j=0;j<index.length;j+=3)tri.push([positions[index[j]],positions[index[j+1]],positions[index[j+2]]]);
      }
      function ceiling(x,z){
        for(const [a,c,d] of tri){
          const ax=c[0]-a[0],az=c[2]-a[2],bx=d[0]-a[0],bz=d[2]-a[2],det=ax*bz-az*bx;
          if(Math.abs(det)<1e-4)continue;const dx=x-a[0],dz=z-a[2],u=(dx*bz-dz*bx)/det,v=(ax*dz-az*dx)/det;
          if(u>-.012&&v>-.012&&u+v<1.012)return a[1]+u*(c[1]-a[1])+v*(d[1]-a[1]);}
        return model(x,z);
      }
      if(b.kind==='church'){
        const base=b.base,P=(u,v,h)=>[1968.43+.482*u+.876*v,base+h,4335.39+.876*u-.482*v];
        record('Reine Church','timber church',1971,base+6,4341,25);
        // Head casings and projecting buttress-like corner boards trace the extant photographed nave.
        for(const s of [-1,1]){
          const a=P(2.65,s*5.57,0),c=P(18.25,s*5.57,0),f=wallFrame([a[0],a[2]],[c[0],c[2]],1971,4341);
          plank(paint,P(2.55,s*5.75,5.52),P(18.31,s*5.75,5.52),.27,.23,colors.white);
          for(const u of [2.80,6.37,10.24,14.15,18.09])plank(paint,P(u,s*5.55,.75),P(u,s*5.55,5.50),.17,.17,colors.white);
          for(const off of [3.5,7.5,11.5])plank(paint,f.pt(off,base+4.86,.06),f.pt(off+.71,base+4.86,.06),.085,.08,colors.white);
        }
        for(const u of [-2.45,2.49])for(const v of [-2.48,2.48])plank(paint,P(u,v,.75),P(u,v,10.60),.19,.19,colors.white);
        continue;
      }
      const isGarage=/garage|shed|container|hut/.test(b.kind),load=/garage|warehouse|industrial|boat|barn|auxiliary/.test(b.kind),civic=/hotel|office|retail|civic|commercial|school|kindergarten|sports|apartments/.test(b.kind);
      const name=(i<east.length?'Reine':'Western Reine')+' · '+b.kind+' '+(i+1),trim=b.kind==='container'?0x6b7070:b.kind==='boathouse'?0xcfc5a9:0xe0d9c6;
      const B={name,kind:b.kind,ring,base:b.base+.48,h:b.eave-.48,roofY:ceiling,trim,slate:0x787b78,roofOnly:b.kind==='roof'||b.kind==='container',freight:load,utility:isGarage||load,portico:civic&&b.eave>6,porch:!isGarage&&!load,spacing:b.kind==='industrial'?5.7:3.1,offset:.77,floorStep:2.65,floors:Math.max(1,Math.floor((b.eave-.60)/2.65)),roofOver:.27,photoFace:b.tab!==undefined?b.front:undefined,observedFaces:wallRecords.facades[i]};
      const {fs,main}=support(B);
      {
        const rec=reinePhotos[i],workshop=load;
        const pigment=b.roof.map(channel=>Math.max(42,Math.min(224,Math.round(channel*1.08+8))));
        const sampleTint=(pigment[0]<<16)|(pigment[1]<<8)|pigment[2];
        function photoFace(t){
          const pts=t.map(p=>[p[0],p[1]+.075,p[2]]);
          if(rec){face(workshop?localRoof.photoMetal:localRoof.photoSlate,pts,sampleTint,t.map(p=>tileUV(rec,p[0],p[2],1536)));return;}
          const scale=workshop?3.45:2.35;
          const uv=t.map(([x,y,z])=>[((x-rx)*(-nz)+(z-rz)*nx)/scale,((x-rx)*nx+(z-rz)*nz)/scale]);
          face(workshop?localRoof.metal:localRoof.slate,pts,sampleTint,uv);
        }
        if(tri.length)for(const t of tri)photoFace(t);
        else{
          // Split the polygon exactly on the native ridge before triangulating each roof plane.
          for(const sign of [-1,1]){
            const halfPoly=[];for(let j=0;j<ring.length;j++){
              const a=ring[j],b=ring[(j+1)%ring.length],as=((a[0]-rx)*nx+(a[1]-rz)*nz)*sign,bs=((b[0]-rx)*nx+(b[1]-rz)*nz)*sign;
              if(as>=0)halfPoly.push(a);if((as<0)!==(bs<0)){const t=as/(as-bs);halfPoly.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);}}
            if(halfPoly.length<3)continue;
            for(const idx of T.ShapeUtils.triangulateShape(halfPoly.map(p=>new T.Vector2(...p)),[]))photoFace(idx.map(j=>[halfPoly[j][0],model(...halfPoly[j]),halfPoly[j][1]]));}
        }
        if(rec)stats.photographedRoofs++;
        else stats.locallyTexturedRoofs=(stats.locallyTexturedRoofs||0)+1;
      }
      if(!B.roofOnly)for(let edge=0;edge<fs.length;edge++){
        const f=fs[edge];if(f.L<1)continue;
        const count=Math.max(1,Math.ceil(f.L/1.05)),width=load?.56:.42;
        for(let j=0;j<count;j++){
          const u0=j*f.L/count,u1=(j+1)*f.L/count,p=f.pt(u0,0),q=f.pt(u1,0),h0=ceiling(p[0],p[2])+.064,h1=ceiling(q[0],q[2])+.064;
          const apron=[f.pt(u0,h0,-.04),f.pt(u1,h1,-.04),f.pt(u1,h1-.06,width),f.pt(u0,h0-.06,width)];
          face(metal,apron,0x9a9b93);
          face(wood,[f.pt(u0,h0-.26,width),f.pt(u1,h1-.26,width),apron[2],apron[3]],trim,[[0,0],[(u1-u0)/2,0],[(u1-u0)/2,.25],[0,.25]]);
          face(paint,[f.pt(u0,h0-.24,0),f.pt(u1,h1-.24,0),f.pt(u1,h1-.26,width),f.pt(u0,h0-.26,width)],0x685c4f);
        }
        // On these individual elevations the calibrated Reinebringen source resolves the
        // facade's grouping of openings and the siding paint. The unphotographed sides
        // inherit only that house's observed paint, keeping their modeled windows.
        const source=B.observedFaces?.[edge];
        if(source){
          const [left,top,w,h,r,g,b0,openings]=source,bot=B.base,high=bot+B.h,thickness=openings.length?.105:.034;
          const L=(left+.5)/wallRecords.width,R=(left+w-.5)/wallRecords.width,T0=1-(top+.5)/wallRecords.height,D0=1-(top+h-.5)/wallRecords.height;
          const pieces=Math.max(1,Math.ceil(f.L/1.25));
          for(let k=0;k<pieces;k++){
            const a=k/pieces,b=(k+1)/pieces,u=a*f.L,v=b*f.L,p=f.pt(u,0),q=f.pt(v,0),ha=ceiling(p[0],p[2])-.12,hb=ceiling(q[0],q[2])-.12;
            if(Math.min(ha,hb)<=bot)continue;
            const points=[f.pt(u,bot,thickness),f.pt(v,bot,thickness),f.pt(v,hb,thickness),f.pt(u,ha,thickness)];
            const U=L+(R-L)*a,V=L+(R-L)*b,UV=(y)=>D0+(T0-D0)*Math.min(1,(y-bot)/(high-bot));
            face(paintedElevations,points,0xffffff,[[U,D0],[V,D0],[V,UV(hb)],[U,UV(ha)]]);
          }
          for(const [u,dy,width,height] of openings)fitting(f,u,bot+dy,width,height,trim,{offset:.13});
          stats.reineObservedOpenings=(stats.reineObservedOpenings||0)+openings.length;
          stats.reineObservedFacades++;
        }else if(B.observedFaces&&edge!==B.photoFace){
          const [, , , ,r,g,b0]=Object.values(B.observedFaces)[0],shade=(r<<16)|(g<<8)|b0;
          const n=Math.max(1,Math.ceil(f.L/1.6));
          for(let j=0;j<n;j++){
            const u=f.L*j/n,v=f.L*(j+1)/n,a=f.pt(u,0),c=f.pt(v,0),ha=ceiling(a[0],a[2])-.06,hb=ceiling(c[0],c[2])-.06;
            face(wood,[f.pt(u,B.base,.032),f.pt(v,B.base,.032),f.pt(v,hb,.032),f.pt(u,ha,.032)],shade,[[0,0],[(v-u)*.49,0],[(v-u)*.49,(hb-B.base)*.42],[0,(ha-B.base)*.42]]);
          }
        }
        if(source||edge===B.photoFace||f.L<4)continue;
        // The working quay has broad loading doors and painted gable boarding.
        if(i>=east.length&&load&&B.h>1.65&&edge===main){
          const width=Math.min(3.4,f.L*.39),u=f.L*.5,H=Math.min(2.5,B.h-.10);
          bar(wood,f,u,B.base+.02,width,H,.18,.12,0xaa6950);
          for(const sign of [-1,1]){
            plank(paint,f.pt(u+sign*width*.48,B.base+.15,.34),f.pt(u+sign*.1,B.base+H-.10,.34),.12,.10,0xdbc8a1);
            bar(paint,f,u+sign*width*.49,B.base+.02,.10,H,.28,.07,trim);
          }
          bar(paint,f,u,B.base+.04,.075,H-.05,.27,.065,0x6d5443);
        }
      }
      // Bargeboards, gable vents and waterfront loading posts retain the surveyed roof outline.
      if(!B.roofOnly&&b.rise>1.05){
        const gables=fs.map((f,idx)=>({f,idx,align:Math.abs(f.ux*nx+f.uz*nz)})).filter(q=>q.f.L>2.4&&q.align>.80).sort((a,c)=>c.f.L-a.f.L).slice(0,2);
        for(const {f} of gables){const u=f.L/2,p=f.pt(u,0),top=ceiling(p[0],p[2]);
          if(top>B.base+B.h+.80 && /house|cabin|hotel|apartments/.test(b.kind)){
            // Norwegian gable boarding, the wider rake boards and the little divided loft
            // light read at eagle height. Place only in a measured elevated gable triangle.
            const left=f.pt(0,0),right=f.pt(f.L,0),lo=ceiling(left[0],left[2]),hi=ceiling(right[0],right[2]);
            if(Math.min(top-lo,top-hi)>.68){
              const base=B.base+B.h,m=f.pt(u,top-.18,.23);
              plank(paint,f.pt(-.17,lo-.27,.23),m,.16,.17,trim);plank(paint,m,f.pt(f.L+.17,hi-.27,.23),.16,.17,trim);
              const room=top-base-.29;
              if(room>1.18 && !B.observedFaces?.[fs.indexOf(f)]){
                fitting(f,u,base+.07,Math.min(.90,f.L*.16),Math.min(1.01,room*.64),trim,{offset:.14});
                stats.reineTimberGables++;continue;
              }
            }
          }
          if(top>B.base+B.h+.50){const wid=Math.min(.72,f.L*.15),low=top-.74;bar(wood,f,u,low,wid,.35,.08,.05,0x525b58);for(let j=0;j<3;j++)bar(paint,f,u,low+.06+j*.091,wid+.04,.034,.12,.05,trim);}
        }
      }
    }
    // Sakrisøya is a separate islet between Reine and Hamnøy. The sector was empty in 0.39.
    // Its footprint and dock database is independent from the 239 native Reine buildings.
    const islandTiles = mat({map:sakrisMap,roughness:.88});
    // Keep a continuous metre scale from sill to ridge, even on a stepped
    // gable. Mirror inside the ochre half of the atlas and derive the mip
    // footprint before folding to avoid bright seams on oblique approaches.
    islandTiles.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
        vec2 timber=vMapUv/vec2(2.30,3.12), span=vec2(.476,.958);
        vec2 boardUV=vec2(.012,.020)+span*(1.-abs(mod(timber,2.)-1.));
        vec3 pigment=textureGrad(map,boardUV,span*dFdx(timber),span*dFdy(timber)).rgb;
        float dry=smoothstep(.0,.62,vMapUv.y);
        diffuseColor.rgb*=pigment*mix(vec3(.48,.43,.39),vec3(1.),dry);
      `);
    };
    islandTiles.customProgramCacheKey=()=>'sakris-vertical-boards';
    // Adjacent cabins share some surveyed edges. Their exposed upper walls
    // remain visible, but there is no room for projecting trim between them.
    const joints=new Set(),shared=new Set(),edgeKey=(a,b)=>[a.join(','),b.join(',')].sort().join('/');
    for(const {ring} of island.buildings)ring.forEach((p,j)=>{
      const key=edgeKey(p,ring[(j+1)%ring.length]);
      if(joints.has(key))shared.add(key);
      joints.add(key);
    });
    const obstacleCells=new Map();let surfaceCount=0;
    function registerIslandSurface(a,b,c) {
      const ax=b[0]-a[0],az=b[2]-a[2],bx=c[0]-a[0],bz=c[2]-a[2],det=ax*bz-az*bx;
      if(Math.abs(det)<.001)return;
      const surface={a,ax,az,bx,bz,det,dy1:b[1]-a[1],dy2:c[1]-a[1]};
      const minX=Math.min(a[0],b[0],c[0]),maxX=Math.max(a[0],b[0],c[0]),minZ=Math.min(a[2],b[2],c[2]),maxZ=Math.max(a[2],b[2],c[2]);
      for(let u=Math.floor(minX/32);u<=Math.floor(maxX/32);u++)for(let v=Math.floor(minZ/32);v<=Math.floor(maxZ/32);v++){
        const key=u+','+v;if(!obstacleCells.has(key))obstacleCells.set(key,[]);obstacleCells.get(key).push(surface);
      }
      surfaceCount++;
    }
    registerFlightFace=points=>{
      registerIslandSurface(points[0],points[1],points[2]);if(points.length===4)registerIslandSurface(points[0],points[2],points[3]);
    };
    regionalClearance=(x,z)=>{
      let highest=-Infinity;
      for(const s of obstacleCells.get(Math.floor(x/32)+','+Math.floor(z/32))||[]){
        const dx=x-s.a[0],dz=z-s.a[2],u=(dx*s.bz-dz*s.bx)/s.det,v=(s.ax*dz-s.az*dx)/s.det;
        if(u>=-.00001&&v>=-.00001&&u+v<=1.00001)highest=Math.max(highest,s.a[1]+s.dy1*u+s.dy2*v);
      }
      return highest;
    };
    const cabinPaint=[0xe9dabf,0xf2e7ce,0xdcceba,0xece0ce];
    const groupCounters={houses:0,cabins:0,piers:0,racks:0,hangingPairs:0,measuredRoofMeshes:0};
    const woodBoards=mat({map:woodMap,roughness:.90}),chalk=0xe7e2d5;
    function softRoof(x,z,rec) {
      const [rx,rz,nx,nz,half]=rec.ridge;
      return rec.eave+rec.rise*Math.max(0,1-Math.abs((x-rx)*nx+(z-rz)*nz)/Math.max(.15,half));
    }
    function splitRing(ring,rx,rz,nx,nz,sign){
      const row=[];
      for(let j=0;j<ring.length;j++){
        const a=ring[j],b=ring[(j+1)%ring.length],s=((a[0]-rx)*nx+(a[1]-rz)*nz)*sign,t=((b[0]-rx)*nx+(b[1]-rz)*nz)*sign;
        if(s>=0)row.push(a);
        if((s<0)!==(t<0)){const k=s/(s-t);row.push([a[0]+k*(b[0]-a[0]),a[1]+k*(b[1]-a[1])]);}
      }
      return row;
    }
    function roofAtEdge(tri,x,z,fallback){
      for(const [a,b,c] of tri){
        const ax=b[0]-a[0],az=b[2]-a[2],bx=c[0]-a[0],bz=c[2]-a[2],d=ax*bz-az*bx;
        if(Math.abs(d)<.001)continue;
        const u=((x-a[0])*bz-(z-a[2])*bx)/d,v=(ax*(z-a[2])-az*(x-a[0]))/d;
        if(u>=-.006&&v>=-.006&&u+v<=1.006)return a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]);
      }
      return fallback(x,z);
    }
    function jettySection(pts,shade,uv){
      face(woodBoards,pts,shade,uv);
    }
    // Reconstructed timber access between the two waterside cabins and
    // mapped pier 650238334. The walls, landings and pier set the end levels.
    function landing(a,b,width,outward=null){
      const f=wallFrame([a[0],a[2]],[b[0],b[2]],0,0),L=f.L,w=width/2;
      const P=(u,d,h=0)=>f.pt(u,a[1]+(b[1]-a[1])*u/L+h,d);
      const boards=Math.ceil(L/.22),bays=Math.ceil(L/2.1);
      for(let k=0;k<boards;k++){
        const u=L*k/boards,v=L*(k+1)/boards;
        jettySection([P(u,-w),P(u,w),P(v,w),P(v,-w)],[0xa98f70,0x97826a,0xb29b7f,0xa18a73,0xad977d][k%5],
          [[0,k*.13],[width*.58,k*.13],[width*.58,(k+1)*.13],[0,(k+1)*.13]]);
      }
      for(const side of [-1,1]){
        const rail=!outward||side*(outward.nx*f.nx+outward.nz*f.nz)>0,d=side*(w-.08);
        plank(woodBoards,P(0,d,-.15),P(L,d,-.15),.15,.27,0x725843);
        for(let k=0;k<=bays;k++){
          const u=.09+(L-.18)*k/bays,p=P(u,d),ground=Math.min(p[1]-.35,world.elevation(p[0],p[2])-.22);
          plank(woodBoards,[p[0],ground,p[2]],P(u,d,rail?.98:-.17),.155,.155,0x82664d);
          if(k<bays&&ground<p[1]-1.0){
            plank(woodBoards,P(u,d,-1.02),P(u+(L-.18)/bays,d,-.26),.12,.14,0x896f52);
          }
        }
        if(rail)for(const h of [.43,.95])plank(woodBoards,P(0,d,h),P(L,d,h),.115,.09,0xba9e79);
      }
      for(const u of [.077,L-.077])plank(woodBoards,P(u,-w,-.15),P(u,w,-.15),.15,.255,0x82694d);
    }
    for(const [i,b] of island.buildings.entries()){
      const ring=b.ring,cx=sum(ring,0),cz=sum(ring,1),isCabin=b.kind==='cabin',floor=b.floor;
      const trim=isCabin?chalk:0xd9d6c8,camber=(x,z)=>softRoof(x,z,b);
      const triangles=[];
      const [rx,rz,nx,nz]=b.ridge;
      if(b.mesh){for(const ids of b.tri)triangles.push(ids.map(j=>b.mesh[j]));groupCounters.measuredRoofMeshes++;}
      else for(const side of [-1,1]){
        const p=splitRing(ring,rx,rz,nx,nz,side);if(p.length<3)continue;
        for(const ix of T.ShapeUtils.triangulateShape(p.map(v=>new T.Vector2(...v)),[]))triangles.push(ix.map(j=>[p[j][0],camber(...p[j]),p[j][1]]));
      }
      const ceiling=b.mesh?(x,z)=>roofAtEdge(triangles,x,z,camber):camber;
      // Concave cabin returns can face the footprint centre. Use ring
      // winding so the windows and boarding still face out on those walls.
      const winding=isCabin?Math.sign(ring.reduce((s,[x,z],j)=>{
        const [X,Z]=ring[(j+1)%ring.length];return s+x*Z-z*X;
      },0)):0;
      const fs=ring.map((a,j)=>wallFrame(a,ring[(j+1)%ring.length],cx,cz,winding));
      // The four short shore buildings have recorded footprints but no
      // individual cladding survey. Use traditional boathouse colours and
      // inset pile foundations rather than a stone wall down to the seabed.
      const shedPaint=({1111882934:0xac442d,1111882935:0x9f3723,1111882936:0xc57c2d,1558492872:0x673b2c})[b.id];
      const work=b.kind==='warehouse'||b.kind==='garage'||(b.kind==='yes'&&i===0);
      record('Sakrisøy · '+b.kind+' '+b.id,b.kind,cx,b.eave,cz,Math.max(...fs.map(f=>f.L)));
      if(isCabin)groupCounters.cabins++;else groupCounters.houses++;
      for(const tri of triangles){
        const roofTint=shedPaint?0x494e50:isCabin?[0x666c70,0x787672,0x8b8980,0x585f61][i%4]:work?0x7c8281:0x868985;
        face(work?localRoof.metal:localRoof.slate,tri,roofTint,tri.map(([x,y,z])=>[((x-rx)*(-nz)+(z-rz)*nx)/2.1,((x-rx)*nx+(z-rz)*nz)/1.9]));
      }
      if(isCabin&&!b.mesh){
        const cuts=[];
        for(let j=0;j<ring.length;j++){
          const [x,z]=ring[j],[X,Z]=ring[(j+1)%ring.length];
          const a=(x-rx)*nx+(z-rz)*nz,c=(X-rx)*nx+(Z-rz)*nz;
          if((a<0)===(c<0))continue;
          const t=a/(a-c);
          cuts.push([x+t*(X-x),b.eave+b.rise+.012,z+t*(Z-z)]);
        }
        cuts.sort((a,c)=>(a[2]-c[2])*nx-(a[0]-c[0])*nz);
        for(let k=1;k<cuts.length;k+=2)plank(metal,cuts[k-1],cuts[k],.23,.095,0x474d4d);
      }
      const front=fs.map((f,j)=>[j,isCabin?f.nx*(b.shore?.[0]||0)+f.nz*(b.shore?.[1]||0)+.02*Math.min(12,f.L):f.L]).filter(([j])=>fs[j].L>2.0).sort((a,c)=>c[1]-a[1])[0]?.[0]??0;
      for(let j=0;j<fs.length;j++){
        const f=fs[j];if(f.L<.12)continue;
        const n=Math.max(1,Math.ceil(f.L/1.3)),postShade=0x745943;
        const party=isCabin&&shared.has(edgeKey(ring[j],ring[(j+1)%ring.length]));
        const phase=((b.id+13*j)%37)*.213;
        const stations=Array.from({length:n+1},(_,k)=>f.L*k/n);
        if(isCabin&&!b.mesh){
          // Meet the fitted ridge exactly, including a peak between samples.
          const gradient=f.ux*nx+f.uz*nz;
          if(Math.abs(gradient)>.0001){
            const peak=((rx-ring[j][0])*nx+(rz-ring[j][1])*nz)/gradient;
            if(peak>0&&peak<f.L&&stations.every(t=>Math.abs(t-peak)>.005)){
              stations.splice(Math.ceil(peak*n/f.L),0,peak);
            }
          }
        }
        for(let k=0;k<stations.length-1;k++){
          const u=stations[k],v=stations[k+1],a=f.pt(u,0),c=f.pt(v,0),ha=ceiling(a[0],a[2]),hb=ceiling(c[0],c[2]);
          const points=[f.pt(u,floor),f.pt(v,floor),f.pt(v,hb),f.pt(u,ha)];
          if(isCabin){
            face(islandTiles,points,cabinPaint[i%4],[[u+phase,0],[v+phase,0],[v+phase,hb-floor],[u+phase,ha-floor]]);
          }else{
            const woodTint=shedPaint||(work?(i%2?0xa76145:0xa9a49a):[0xe1d9c4,0xcbc7b4,0xe5dfce][i%3]);
            face(woodBoards,points,woodTint,[[0,0],[(v-u)*.45,0],[(v-u)*.45,(hb-floor)*.42],[0,(ha-floor)*.42]]);
          }
          const a0=f.pt(u,ha-.04,.23),c0=f.pt(v,hb-.04,.23);
          face(isCabin?paint:metal,[f.pt(u,ha),f.pt(v,hb),c0,a0],isCabin?trim:0x82817a);
          face(paint,[f.pt(u,ha-.21,.23),f.pt(v,hb-.21,.23),c0,a0],trim);
          if(!shedPaint&&(!isCabin || b.wet>7)){
            const lo0=Math.min(floor,world.elevation(a[0],a[2])-.18),lo1=Math.min(floor,world.elevation(c[0],c[2])-.18);
            face(stone,[f.pt(u,lo0),f.pt(v,lo1),points[1],points[0]],0x81796f,[[0,0],[v-u,0],[v-u,1],[0,1]]);
          }
        }
        if(shedPaint||isCabin&&b.wet<=7){
          const piers=Math.max(1,Math.ceil(f.L/2.9));
          for(let k=0;k<piers;k++){
            const u=(k+.12)*f.L/piers,v=(k+.95)*f.L/piers,A=f.pt(u,0,-.12),B=f.pt(v,0,-.12),ground=Math.min(floor-.18,world.elevation(A[0],A[2])-.25);
            plank(woodBoards,f.pt(u,ground,-.12),f.pt(u,floor,-.12),.21,.23,postShade);
            if(floor-ground>.77)plank(woodBoards,f.pt(u,ground+.06,-.12),f.pt(v,floor-.13,-.12),.115,.13,0x856e54);
          }
          plank(woodBoards,f.pt(0,floor-.11),f.pt(f.L,floor-.11),.23,.26,0x856846);
        }
        if(party||f.L<(isCabin?1.65:2.65))continue;
        const count=Math.max(1,Math.floor(f.L/(work?5.0:2.95))),h=b.eave-floor,W=isCabin?Math.min(.98,f.L*.37):1.04,H=isCabin?1.09:1.15;
        if(shedPaint&&h>.45){
          const cap=0xebe4d2;
          for(const u of [.09,f.L-.09])bar(paint,f,u,floor,.18,h-.10,.014,.076,cap);
          plank(woodBoards,f.pt(0,floor+.075,.07),f.pt(f.L,floor+.075,.07),.16,.15,0x463225);
          const bays=Math.ceil(f.L/1.12);
          for(let a=1;a<bays;a++){
            const u=f.L*a/bays;
            bar(woodBoards,f,u,floor+.14,.066,h-.26,.012,.029,shedPaint);
          }
          if(f.L<8.1&&f.nz>0&&h>2.8){
            // A timber apron faces the channel. Its elevation follows the
            // recorded door sill. The same faces feed collision clearance.
            const depth=1.72,level=floor-.063;
            const start=f.pt(-.25,level,depth/2),end=f.pt(f.L+.25,level,depth/2);
            landing(start,end,depth,f);
            const width=Math.min(3.32,f.L*.61);
            door(f,f.L*.5,floor+.01,width,Math.min(3.4,h-.25),cap,true);
            for(const u of [.22,f.L-.22]){
              plank(woodBoards,f.pt(u,-.38,depth),f.pt(u,level+.53,depth),.22,.22,0x5e4435);
              plank(paint,f.pt(u,level+.4,depth),f.pt(u,level+.54,depth),.24,.24,cap);
            }
            if(h>4.9)fitting(f,f.L*.5,floor+3.8,1.23,.91,cap);
            continue;
          }
        }
        if(isCabin&&h>.45){
          // The lap strips sit behind the existing window rebates and below
          // the eaves. Their three upright faces have no horizontal flight
          // surface. Use the actual sloping top on both sides of each strip.
          const bays=Math.max(2,Math.round(f.L/.315));
          const upper=u=>{const p=f.pt(u,0);return ceiling(p[0],p[2])-.12;};
          for(let t=1;t<bays;t++){
            const u=t*f.L/bays,left=u-.034,right=u+.034,lo=floor+.055;
            const a=upper(left),c=upper(right);
            const strip=(s,y,d,U,Y,D,shade)=>face(islandTiles,
              [f.pt(s,lo,d),f.pt(U,lo,D),f.pt(U,Y,D),f.pt(s,y,d)],shade,
              [[s+phase,.055],[U+phase,.055],[U+phase,Y-floor],[s+phase,y-floor]]);
            strip(left,a,0,left,a,.036,0x9d866a);
            strip(left,a,.036,right,c,.036,[0xfaecd8,0xf0d8b6,0xffeed5][(t+i)%3]);
            strip(right,c,.036,right,c,0,0x9d866a);
          }
          for(const u of [.08,f.L-.08])bar(paint,f,u,floor,.16,h-.14,.012,.054,trim);
          bar(woodBoards,f,f.L/2,floor-.045,f.L,.14,.008,.052,0x614735);
          if(h>4.33)bar(paint,f,f.L/2,floor+2.44,f.L,.115,.034,.056,trim);
          const mid=f.pt(f.L/2,0),rise=ceiling(mid[0],mid[2])-b.eave;
          if(j!==front&&rise>1.15&&f.L>4.3)fitting(f,f.L/2,b.eave+.04,.62,Math.min(.78,rise-.37),trim,{deep:true});
          if(rise<.14&&f.L>4){
            plank(metal,f.pt(0,b.eave-.17,.255),f.pt(f.L,b.eave-.17,.255),.13,.105,0x444846);
            plank(metal,f.pt(.26,floor+.13,.092),f.pt(.26,b.eave-.36,.092),.082,.082,0x505554);
            plank(metal,f.pt(.26,b.eave-.36,.092),f.pt(.26,b.eave-.17,.255),.082,.082,0x505554);
          }
          if(b.id===171958113&&j===2){
            const start=f.pt(0,floor-.06,1),end=f.pt(f.L+1.27,floor-.06,1);
            // Outside rail faces the channel, leaving the return open to the veranda.
            landing(start,end,2,f);
            landing(start,f.pt(-7.98,2.69,1),1.5);
            for(const height of [.37,.89]){
              plank(woodBoards,f.pt(f.L+1.19,floor+height,.09),f.pt(f.L+1.19,floor+height,1.92),.105,.092,0xb69b78);
            }
            // The ring sits just outside a railing post, fastened to the upper rail.
            const ringPoint=(k,t)=>{
              const angle=k*Math.PI/12,profile=t*Math.PI/3,r=.304+.073*Math.cos(profile);
              return f.pt(.09+(f.L+1.09)*.75+r*Math.cos(angle),floor+.51+r*Math.sin(angle),2.08+.073*Math.sin(profile));
            };
            for(let k=0;k<24;k++)for(let t=0;t<6;t++){
              face(paint,[ringPoint(k,t),ringPoint(k+1,t),ringPoint(k+1,t+1),ringPoint(k,t+1)],(k+1)%6<2?chalk:0xe34c1b);
            }
          }
        }
        for(let k=0;k<count;k++){
          const u=(k+.5)*f.L/count;
          if(j===front&&k===Math.floor(count/2)){
            door(f,u,floor+.01,work?Math.min(3.3,.58*f.L):.91,Math.min(work?2.78:1.98,h-.1),trim,work);
            if(!isCabin)continue;
          }else if(h>1.7)fitting(f,u,floor+.67,W,Math.min(H,h-.83),trim);
          if(h>4.33)fitting(f,u,floor+2.96,W,Math.min(1.08,h-3.13),trim);
        }
        if(isCabin&&j===front){
          const u=f.L/2,P=f.pt(u,0),gh=ceiling(P[0],P[2])-b.eave;
          if(gh>1.0)fitting(f,u,b.eave+.04,.56,Math.min(.73,gh-.26),trim);
          if(b.wet<6.2){
            const span=b.id===171958113?f.L:Math.min(f.L,9),a=(f.L-span)/2,b0=(f.L+span)/2,depth=1.27;
            jettySection([f.pt(a,floor-.06,0),f.pt(b0,floor-.06,0),f.pt(b0,floor-.06,depth),f.pt(a,floor-.06,depth)],0xc3a17d,[[0,0],[span*.6,0],[span*.6,1],[0,1]]);
            for(let k=0;k<=Math.ceil(span/2.4);k++){const u=a+span*k/Math.ceil(span/2.4),p=f.pt(u,0,depth-.07);plank(woodBoards,f.pt(u,Math.min(floor-.10,world.elevation(p[0],p[2])-.19),depth-.07),f.pt(u,floor+.88,depth-.07),.125,.125,0xa68e72);}
            plank(woodBoards,f.pt(a,floor-.21,depth-.08),f.pt(b0,floor-.21,depth-.08),.15,.26,0x725843);
            const access=b.id===171958116;
            if(access)landing(f.pt(u,floor-.06,depth),f.pt(u,2.69,depth+4.94),1.35);
            const runs=access?[[a,a+span/3],[b0-span/3,b0]]:[[a,b0]];
            for(const [lo,hi] of runs)for(const h of [.38,.84])plank(woodBoards,f.pt(lo,floor+h,depth-.07),f.pt(hi,floor+h,depth-.07),.09,.10,0xc1a98a);
          }
        }
      }
    }
    // Small working boats at the outer end of the surveyed pier. The
    // berths and fittings are interpretive. Keep these in the same static
    // batches and clearance triangles as the wharf, including the mast.
    function moorBoats(line,ya,yb){
      const berth=wallFrame(line[0],line[1],0,0,1);
      const sea=world.waterLevel;
      const dock=(u,y,v)=>berth.pt(u,sea+y,v);
      const brown=0x725039, dark=0x293335, red=0xb33122;
      const beam=(a,b,d,c)=>plank(paint,a,b,d,d,c);
      function rope(a,b,sag){
        const mid=a.map((v,i)=>(v+b[i])*.5-(i===1?sag:0));
        beam(a,mid,.046,brown);beam(mid,b,.046,brown);
      }
      function boat(at,side,length,radius,h,launch){
        // Stations run from stern to stem. Each strake follows the
        // flaring section and the rising sheer rather than a flat deck.
        const point=(u,y,v)=>dock(at-u,y,side+v);
        const paintwork=launch?red:0x247b80,rail=launch?chalk:0xbd854d;
        const half=t=>radius*Math.sqrt(Math.max(0,1-t*t))*(1-.26*t);
        const sheer=t=>h*(1+.22*t+.38*t*t);
        const shell=(t,s,r,z)=>point(t*length*.5,z<0?h*z*(1-.85*t*t):sheer(t)*z,s*half(t)*r);
        const courses=[[.42,-.33,.78,.09,dark],[.78,.09,.91,.37,paintwork],
          [.91,.37,.96,.61,launch?0xc6402d:0x328489],[.96,.61,1,.83,paintwork],
          [1,.83,1.01,.95,rail],[1.01,.95,1,1,dark],[1,1,.91,1,brown],
          [.91,1,.8,.42,0x9c886b]];
        for(let i=0;i<16;i++){
          const a=-Math.cos(i*Math.PI/16),b=-Math.cos((i+1)*Math.PI/16);
          for(const s of [-1,1])for(const [r,z,R,Z,tint] of courses)
            face(paint,[shell(a,s,r,z),shell(b,s,r,z),shell(b,s,R,Z),shell(a,s,R,Z)],tint);
          face(woodBoards,[shell(a,-1,.8,.42),shell(a,1,.8,.42),shell(b,1,.8,.42),shell(b,-1,.8,.42)],
            0xb89166,[[0,i*.14],[1.6,i*.14],[1.6,(i+1)*.14],[0,(i+1)*.14]]);
        }
        const inner=-Math.sign(side);
        for(const t of [-.58,.50]){
          const bollard=t>0?.26:launch?2.23:3.13;
          beam(dock(bollard,-.5,-inner*.57),dock(bollard,1.56,-inner*.57),.19,brown);
          rope(shell(t,inner,1,1),dock(bollard,1.4,-inner*.57),.21);
        }
        if(!launch){
          for(const t of [-.54,0,.54])
            plank(woodBoards,shell(t,-1,.91,.84),shell(t,1,.91,.84),.31,.086,0xdeae73);
          for(const s of [-1,1])beam(point(-1.98,.54,.28*s),point(1.72,.52,.45*s),.063,0xc09761);
          return;
        }
        // White wheelhouse with sloped forward lights and a blue visor.
        const corners=[[-.64,-.93],[1.48,-.93],[1.48,.93],[-.64,.93]];
        for(let j=0;j<4;j++){
          const [u,v]=corners[j],[x,z]=corners[(j+1)%4];
          const wall=(t,y)=>point(u+(x-u)*t+.14*Math.max(0,y-1.42),y,v+(z-v)*t);
          for(const [lo,hi,c] of [[.41,1.36,chalk],[1.36,1.48,0x27576a],[1.48,2.26,0x203d49],[2.26,2.41,chalk]])
            face(c===0x203d49?glazing:paint,[wall(0,lo),wall(1,lo),wall(1,hi),wall(0,hi)],c);
          for(const t of [0,.49])beam(wall(t,1.45),wall(t,2.31),.087,chalk);
        }
        plank(paint,point(-.77,2.46,0),point(1.92,2.46,0),2.24,.16,0x366177);
        plank(paint,point(-.76,2.56,0),point(1.91,2.56,0),2.21,.05,chalk);
        beam(point(.16,2.57,0),point(.16,4.86,0),.114,0xc59c6f);
        beam(point(.16,4.13,-.76),point(.16,4.13,.76),.078,chalk);
        for(const s of [-1,1])rope(point(.16,4.55,0),point(-2.56,1.04,s*1.16),.04);
        for(const t of [-.74,-.56,-.38,-.2]){
          const w=half(t)*.84;
          for(const s of [-1,1])plank(paint,point(t*length/2,.68,s*w*.39),point(t*length/2,.68,s*w*.95),.65,.46,s>0?0xdf752a:0x316683);
        }
        for(const s of [-1,1]){
          let last;
          for(const t of [.31,.46,.61,.77,.9,.97,1]){
            const post=shell(t,s,.97,1),cap=[post[0],post[1]+.54,post[2]];
            beam(post,cap,.046,chalk);
            if(last)beam(last,cap,.057,chalk);
            last=cap;
          }
        }
      }
      // Leave both sides of the landing clear for the mooring lines.
      // Match the actual slope of this section, including the rail ends.
      const rail=(u,h,v)=>berth.pt(u,ya+(yb-ya)*u/berth.L+h,v);
      for(const s of [-1,1]){
        const v=.66*s;
        plank(woodBoards,rail(0,-.12,v),rail(berth.L,-.12,v),.14,.24,0x927854);
        const start=4.3;
        for(const h of [.53,.99])
          beam(rail(start,h,v),rail(berth.L,h,v),.09,h>.6?chalk:0xb19770);
        for(let j=0;j<=8;j++){
          const u=start+(berth.L-start)*j/8;
          beam(rail(u,-.16,v),rail(u,1.05,v),.118,0x93724e);
          beam(rail(u,1.04,v),rail(u,1.15,v),.135,chalk);
        }
        for(let u=.35;u+3.8<berth.L;u+=3.8){
          const foot=berth.pt(u,sea-.21,.45*s);
          beam(foot,rail(u,-.09,v),.17,brown);
          beam(foot,rail(u+3.8,-.19,v),.13,0x725d46);
        }
      }
      // Red and white life ring hung on the seaward rail.
      const loop=a=>rail(4.98+.37*Math.cos(a),.65+.37*Math.sin(a),.78);
      for(let j=0;j<20;j++)beam(loop(Math.PI*j/10),loop(Math.PI*(j+1)/10),.117,j%5?0xe34e22:chalk);
      boat(-2.86,2.77,9.8,1.69,1.05,true);
      boat(.74,-2.08,5.45,.96,.52,false);
      groupCounters.mooredBoats=2;
    }
    for(const [id,type,line] of island.facilities) {
      if(type==='footway'){
        // OSM way 172033667 ends on the mapped pier polygon. Its last approach crosses
        // the strand; the shore-end elevation ties the access into the live terrain.
        for(let j=1;j<line.length;j++){
          const a=line[j-1],b=line[j],f=wallFrame(a,b,0,0),za=Math.max(world.elevation(...a)+.11,2.66),zb=Math.max(world.elevation(...b)+.11,2.66),w=.57;
          jettySection([f.pt(0,za,-w),f.pt(f.L,zb,-w),f.pt(f.L,zb,w),f.pt(0,za,w)],0xb8a183,[[0,0],[f.L*.55,0],[f.L*.55,1],[0,1]]);
          for(const side of [-1,1])plank(woodBoards,f.pt(0,za-.10,side*w),f.pt(f.L,zb-.10,side*w),.12,.16,0x8e795e);
        }
      }else if(type==='pier'){
        const closed=line.length>3&&line[0][0]===line[line.length-1][0]&&line[0][1]===line[line.length-1][1];
        const poly=closed?line.slice(0,-1):null,y=closed?2.66:1.30;
        cluster=Math.floor(line[0][0]/135)+','+Math.floor(line[0][1]/135);
        if(poly){for(const ix of T.ShapeUtils.triangulateShape(poly.map(p=>new T.Vector2(...p)),[])){const tri=ix.map(j=>[poly[j][0],y,poly[j][1]]);jettySection(tri,0xb49b7a,tri.map(p=>[p[0]*.55,p[2]*.55]));}}
        for(let j=1;j<line.length;j++){const f=wallFrame(line[j-1],line[j],0,0);
          const level=k=>closed?y:Math.min(2.66,1.12+.145*Math.max(0,9.8-Math.hypot(line[k][0]-line.at(-1)[0],line[k][1]-line.at(-1)[1])));
          const ya=level(j-1),yb=level(j);
          if(!closed){const w=.71;jettySection([f.pt(0,ya,-w),f.pt(f.L,yb,-w),f.pt(f.L,yb,w),f.pt(0,ya,w)],0xc5af8d,[[0,0],[f.L*.52,0],[f.L*.52,1],[0,1]]);}
          plank(woodBoards,f.pt(0,ya-.13),f.pt(f.L,yb-.13),.2,.24,0xa18767);
          for(let u=.35;u<f.L;u+=3.8)plank(woodBoards,f.pt(u,-.45),f.pt(u,ya+(yb-ya)*u/f.L-.05),.2,.2,0x786555);
          if(id===172033656&&j===1)moorBoats(line,ya,yb);
        }groupCounters.piers++;
      }else if(type==='fish_flake'){
        // Each trestle carries longitudinal hanging poles on the slopes as well
        // as a ridge. Some bays show the paired, tail-tied stockfish documented
        // here from spring into summer. Their occupancy and spacing are estimates.
        for(let j=1;j<line.length;j++){
          const f=wallFrame(line[j-1],line[j],0,0),n=Math.ceil(f.L/3.2);
          cluster=Math.floor(line[j][0]/135)+','+Math.floor(line[j][1]/135);
          let last;
          for(let k=0;k<=n;k++){
            const u=f.L*k/n,left=f.pt(u,0,-.80),right=f.pt(u,0,.80);
            const a=world.elevation(left[0],left[2]),b=world.elevation(right[0],right[2]),h=Math.max(a,b)+2.65;
            const ridge=f.pt(u,h);
            plank(woodBoards,[left[0],a-.18,left[2]],ridge,.10,.11,0xa49176);
            plank(woodBoards,[right[0],b-.18,right[2]],ridge,.10,.11,0xa49176);
            const rails=[ridge,...[-1,1].flatMap(sign=>[.29,.61].map(t=>f.pt(u,h*(1-t)+(sign<0?a:b)*t,sign*.80*t)))];
            if(last){
              for(let k=0;k<rails.length;k++)plank(woodBoards,last[k],rails[k],k===0?.13:.075,k===0?.14:.082,k===0?0x8a765c:0xc3a987);
              if((id+k+j)%5===0){
                const v=f.L/n;
                for(let i=0;i<4;i++){
                  const t=(i+.5)/4,x=u-v+v*t,top=last[2][1]+(rails[2][1]-last[2][1])*t;
                  const length=.44+.11*Math.abs(Math.sin(id%467+i+k));
                  for(const sign of [-1,1]){
                    const off=-.488+sign*.051,midPoint=x+sign*.043;
                    const tip=f.pt(x,top+.029,off),cut=f.pt(x+sign*.080,top-length,off+sign*.036);
                    const thick=[f.pt(midPoint-.071,top-length*.77,off),f.pt(midPoint,top-length*.72,off+.042),f.pt(midPoint+.071,top-length*.77,off),f.pt(midPoint,top-length*.72,off-.042)];
                    for(let b=0;b<4;b++){
                      const tone=[0xa48a60,0xd2b991,0xc6ac7d,0x867655][b];
                      face(paint,[tip,thick[b],thick[(b+1)%4]],tone);
                      face(paint,[cut,thick[(b+1)%4],thick[b]],tone);
                    }
                  }
                  groupCounters.hangingPairs++;
                }
              }
            }
            last=rails;
          }
        }groupCounters.racks++;
      }
    }
    registerFlightFace=null;
    const sakrisLandmark={name:'Sakrisøy fishing village',x:3023,z:3526,discoveryRadius:100,approach:[3091,3578,2990,3504,18,-.5,13]};
    if(world.landmarks&&!world.landmarks.some(p=>p.name===sakrisLandmark.name))auxToggles.push(on=>{
      const index=world.landmarks.indexOf(sakrisLandmark);
      if(on&&index<0)world.landmarks.push(sakrisLandmark);
      if(!on&&index>=0)world.landmarks.splice(index,1);
    });
    stats.sakrisoy={...groupCounters,obstacleTriangles:surfaceCount};
  }
  function hull(points){
    const sorted=Array.from(new Map(points.map(p=>[p.join(','),p])).values()).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    const cross=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]),lo=[],hi=[];
    for(const p of sorted){while(lo.length>1&&cross(lo[lo.length-2],lo[lo.length-1],p)<=0)lo.pop();lo.push(p);}
    for(const p of sorted.reverse()){while(hi.length>1&&cross(hi[hi.length-2],hi[hi.length-1],p)<=0)hi.pop();hi.push(p);}lo.pop();hi.pop();return lo.concat(hi);
  }
  function rect(cx,cz,w,d,angle){const c=Math.cos(angle),s=Math.sin(angle);return [[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]].map(([x,z])=>[cx+x*c-z*s,cz+x*s+z*c]);}
  function absoluteFrame(a,b){const l=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/l,dz=(b[1]-a[1])/l;return {L:l,pt:(u,y,d=0)=>[a[0]+dx*u-dz*d,y,a[1]+dz*u+dx*d]};}
  if(region==='swiss'){
    const hotel=window.oeschinenLandingSurvey?.buildings||[],alpine=window.aerieFrundenSurvey?.hut||[];
    const plan=[];
    for(const b of hotel){if(b.name==='hotel')continue;const p=b.vertices.map(t=>t.map(v=>v*.01));plan.push({name:b.name,ring:b.plan[0],roof:b.roof.map(ix=>ix.map(i=>p[i])),wall:b.walls.map(ix=>ix.map(i=>p[i]))});}
    for(const [i,b] of alpine.entries())plan.push({name:i?'Fründenhütte shed':'Fründenhütte SAC',ring:hull(b.wall.flat().map(p=>[p[0],p[2]])),roof:b.roof,wall:b.wall});
    for(const b of plan){
      const simple=/Shed|shed/.test(b.name),ring=b.ring,cx=sum(ring,0),cz=sum(ring,1),groundY=world.elevation(cx,cz),low=Math.max(Math.min(...b.wall.flat().map(p=>p[1])),groundY-.19),verts=b.roof.flat(),minRoof=Math.min(...verts.map(p=>p[1]));
      const type=simple?'alpine outbuilding':'alpine chalet',w=Math.max(...ring.map(p=>Math.hypot(p[0]-cx,p[1]-cz)))*2;
      record(b.name,type,cx,minRoof,cz,w);
      const boundaries=new Map(),pkey=p=>p.map(v=>Math.round(v*100)).join('/');
      for(const t of b.roof)for(let i=0;i<3;i++){const a=t[i],c=t[(i+1)%3],k=[pkey(a),pkey(c)].sort().join(':');
        if(boundaries.has(k))boundaries.get(k).count++;else boundaries.set(k,{a,c,count:1});}
      for(const {a,c,count} of boundaries.values()){
        if(count!==1)continue;const len=Math.hypot(a[0]-c[0],a[2]-c[2]);if(len<1.12)continue;
        plank(wood,a,c,.18,.19,0x674c37);stats.roofEdges++;
        if(Math.abs(a[1]-c[1])/len>.18||len<2.1)continue;
        const F=wallFrame([a[0],a[2]],[c[0],c[2]],cx,cz);plank(metal,F.pt(0,a[1]-.10,.145),F.pt(len,c[1]-.11,.145),.13,.12,0x686c69);
        if(len>4.0){
          for(let k=.7;k<len-.26;k+=1.6){
            const y=a[1]+(c[1]-a[1])*k/len;
            plank(wood,F.pt(k,y-.38,-.48),F.pt(k,y-.12,.12),.115,.13,0x75523a);
          }
          for(const rise of [.38,.61])plank(metal,F.pt(.29,a[1]+rise,-.6),F.pt(len-.29,c[1]+rise,-.6),.072,.069,0x666964);
          for(let k=.77;k<len-.50;k+=2.25)plank(metal,F.pt(k,a[1]+.08,-.58),F.pt(k,a[1]+.63,-.61),.071,.062,0x656862);
        }
      }
      if(simple){
        const sides=ring.map((a,i)=>wallFrame(a,ring[(i+1)%ring.length],cx,cz)).sort((a,c)=>c.L-a.L),f=sides[0];
        if(f.L>2){door(f,f.L*.46,low+.05,Math.min(f.L*.47,2.10),Math.min(2.15,Math.max(1.43,minRoof-low-.13)),0x957b55,true);
          plank(wood,f.pt(.11,low,.1),f.pt(.11,minRoof-.12,.1),.14,.12,colors.wooden);}
      }
      const details=[];
      if(b.name==='arva'){details.push([[-809.78,368.26],[-803.65,355.79],[1.7,4.23,7.12,10.12,12.5],15.85,1.02,1.32], [[-823.47,356.67],[-809.78,368.26],[1.49,4.62,7.83,10.97,14.19],15.73,.97,1.28]);}
      if(b.name==='orangeAnnex')details.push([[-792.34,358.35],[-787.05,354.18],[1.34,4.71],15.72,1.04,1.18],[[-792.34,358.35],[-787.05,354.18],[3.13],17.65,.92,.98]);
      if(b.name==='Fründenhütte SAC')details.push([[1288.02,1911.42],[1292.93,1920.13],[2.1,8.65],986.10,.70,.99],[[1288.02,1911.42],[1292.93,1920.13],[5.39],988.35,.70,.99]);
      for(const [a,e,us,y,width,height] of details){const f=absoluteFrame(a,e);for(const u of us){
        fitting(f,u,y,width,height,0xe2cba4,{offset:.17,glass:0x506a75});
        for(const sign of [-1,1]){
          const s=u+sign*width*.77,sw=.4*width;bar(wood,f,s,y,sw,height,.14,.086,0x83684c);
          for(let n=1;n<6;n++)bar(wood,f,s,y+height*n/6,sw*.94,.035,.224,.026,0xb09b76);
          for(const v of [.19,.78])bar(metal,f,s,y+height*v,sw*.74,.035,.237,.02,0x4b4e47);
        }
        bar(wood,f,u,y-.22,width+.30,.18,.20,.24,0xa58c66);
      }}
    }
  }
  function ruralBox(name,kind,cx,cz,w,d,angle,base,eave,peak,options={}){
    const ring=rect(cx,cz,w,d,angle),c=Math.cos(angle),s=Math.sin(angle), roofY=(x,z)=>eave+(peak-eave)*Math.max(0,1-Math.abs((x-cx)*c+(z-cz)*s)/(w/2));
    return support({name,kind,ring,base,h:eave-base,roofY,trim:0xdfdccc,roofOver:.21,porch:false,...options});
  }
  if(region==='crater'){
    const x=2860.05,z=-3419.9,y=world.elevation(x,z);
    ruralBox('Cleetwood Cove service hut','service hut',x,z,3.1,4.44,.395,y,y+1.92,y+2.54,{utility:true,trim:0x918d79,roofOver:.20});
    const f=absoluteFrame([x-1.38,z-2.61],[x+1.48,z-1.42]);bar(metal,f,1.53,y+.05,.88,1.57,.10,.07,0x575b53);
    for(const offset of [-.36,.36])bar(wood,f,1.53+offset,y+.10,.11,1.47,.17,.04,0x837f67);bar(metal,f,1.56,y+1.39,.31,.105,.21,.026,0xbdc0b5);
  }
  if(region==='acadia'){
    // Stations share local east/up/south coordinates with the native NOAA/NPS survey.
    ruralBox('Egg Rock · detached brick outbuilding','station outbuilding',4040.8,-3763.85,6.04,8.24,.025,10.0,12.64,15.20,{utility:true,skipWalls:true,trim:0xd5cec0});
    ruralBox('Baker Island · keeper’s dwelling','keeper residence',-688.644,8785.24,8.32,7.63,.58,28.75,31.91,35.83,{skipWalls:true,trim:0xe5e1d3});
    ruralBox('Baker Island · 1895 oil house','oil house',-720.80,8774.66,3.2,3.19,.50,25.78,27.80,29.17,{utility:true,skipWalls:true,trim:0xb5b0a2});
    const fuel=ruralBox('Baker Island · 1905 fuel house','fuel house',-725.70,8810.40,4.04,6.10,-.818,22.06,25.48,27.61,{utility:true,skipWalls:true,trim:0xd0cfc3});
    const q=fuel.fs[0];for(const k of [-.85,.85]){const u=q.L*.5+k;plank(metal,q.pt(u-.22,23.02,.26),q.pt(u+.22,23.02,.26),.048,.04,0x55534c);}
    const cx=-693.13,cz=8792.34;record('Baker Island · 1855 lighthouse','masonry light tower',cx,34,cz,11);
    const P=(a,r,y)=>[cx+r*Math.cos(a),y,cz+r*Math.sin(a)];
    for(let i=0;i<28;i++){const a=i*Math.PI/14,b=(i+1)*Math.PI/14;
      for(const [r,y,tint] of [[1.90,37.98,0xbdbdb3],[1.95,38.16,0x676b68],[2.03,38.43,0x515758],[2.13,39.22,0x4e5351],[2.13,39.51,0x4c514f]])plank(metal,P(a,r,y),P(b,r,y),.05,.055,tint);
      if(i%2===0){plank(metal,P(a,2.13,38.5),P(a,2.13,39.53),.046,.047,0x525551);plank(metal,P(a,1.78,38.14),P(a,2.09,38.51),.068,.065,0x4d514e);}
    }
  }
  if(['acadia','swiss','crater'].includes(region)){
    const photo=await image(url('west-field-facades.webp'));
    const skin=mat({map:photo,roughness:.90,...(region==='acadia'?{emissive:0x78859c,emissiveMap:photo,emissiveIntensity:.16}:{} )});
    const uv=(id,x,y)=>[(id%4+(1+254*Math.max(0,Math.min(1,x)))/256)/4,1-(Math.floor(id/4)+(1+254*(1-Math.max(0,Math.min(1,y))))/256)/3];
    function plate(F,tile,lo,hi,offset=.19){
      const p=[F.pt(0,lo,offset),F.pt(F.L,lo,offset),F.pt(F.L,hi,offset),F.pt(0,hi,offset)];
      face(skin,p,0xf1ece4,[uv(tile,0,0),uv(tile,1,0),uv(tile,1,1),uv(tile,0,1)]);
    }
    function fixedRect(cx,cz,w,d,a){
      const ring=rect(cx,cz,w,d,a);return ring.map((p,i)=>wallFrame(p,ring[(i+1)%ring.length],cx,cz));
    }
    function structure(cx,cz){cluster=Math.floor(cx/135)+','+Math.floor(cz/135);}
    function cheek(F,lo,hi,tab,w=F.L,d=.11){plate(F,tab,lo,hi,d);for(const q of [.10,F.L-.10])plank(paint,F.pt(q,lo,.22),F.pt(q,hi,.22),.12,.12,0xd6d1bc);}
    if(region==='swiss'){
      const h=window.aerieFrundenSurvey.hut[0];structure(1283,1919);
      // Rectified whole wall photograph: map visible stone, the arched entry and the red/white
      // shutter pattern onto swissBUILDINGS3D wall triangles; the photograph does not alter the silhouette.
      const ox=1288.02,oz=1911.42,ux=.491,uz=.871,nx=.871,nz=-.491;
      let faces=0;
      for(const t of h.wall){
        if(t.some(p=>Math.abs((p[0]-ox)*nx+(p[2]-oz)*nz)>.43))continue;
        face(skin,t.map(p=>[p[0]+nx*.22,p[1],p[2]+nz*.22]),0xffffff,t.map(p=>uv(8,((p[0]-ox)*ux+(p[2]-oz)*uz)/10.76,(p[1]-984.45)/6.65)));faces++;
      }
      stats.hutPhotoTriangles=faces;
      // Face-aligned plank portal, projecting shutter surrounds and partial arch keep the monumental
      // stone gable legible down the ascent. Each bay occurs in the 2008 field photograph.
      const f={L:10.76,pt:(u,y,d)=>[ox+ux*u+nx*d,y,oz+uz*u+nz*d]};
      // The three photographed bays include the original patterned shutter leaves and arched portal.
      // A real projecting edge shades the surveyed gable without reproducing the window leaves twice.
      for(const [a,b] of [[[0,987.73],[5.50,991.25]],[[5.5,991.25],[10.85,987.75]]])plank(wood,f.pt(a[0],a[1],.25),f.pt(b[0],b[1],.25),.10,.13,0x625044);
    }
    if(region==='acadia'){
      structure(-686,8786);
      const c=.58,cx=-686.30,cz=8786.30,xyz=(u,z)=>[cx+u*Math.cos(c)-z*Math.sin(c),cz+u*Math.sin(c)+z*Math.cos(c)];
      const main=xyz(-2.54,.4),fs=fixedRect(main[0],main[1],8.32,7.63,c);cheek(fs[3],28.77,31.90,0);cheek(fs[0],28.77,31.90,1);cheek(fs[1],28.77,31.90,1);cheek(fs[2],28.77,31.90,0);
      const ell=xyz(4.23,-1.39);const kitchen=fixedRect(ell[0],ell[1],6.18,4.16,c);cheek(kitchen[0],27.99,31.49,2);cheek(kitchen[2],27.99,31.49,2);cheek(kitchen[1],28.0,31.48,1);
      const oil=fixedRect(-720.80,8774.66,3.20,3.19,.50);for(const j of [1,3])cheek(oil[j],25.79,27.80,3);cheek(oil[2],25.79,27.8,4);
      // Small vent house, weather cap and louvers visible on the standing shingle roof in NPS figure 71.
      structure(-720.80,8774.66);const vent=fixedRect(-720.80,8774.66,.51,.53,.50);
      for(const f of vent){bar(wood,f,.25,28.98,.50,.65,.0,.035,0xa3997d);for(let row=0;row<4;row++)bar(metal,f,.25,29.08+row*.095,.40,.048,.038,.038,0x555950);plank(wood,f.pt(-.10,29.65,.06),f.pt(.62,29.65,.06),.28,.10,0x786f5f);}
      const fuel=fixedRect(-725.70,8810.40,4.04,6.10,-.818);cheek(fuel[0],22.08,25.48,5);for(const j of [1,3])cheek(fuel[j],22.08,25.48,6);
      structure(4040.8,-3763.85);const fog=fixedRect(4040.8,-3763.85,6.04,8.24,.025);
      // The detached brick keeper/service building is visible in the federal Egg Rock survey.
      // Use undisturbed brick as a material, preserving the location of native openings.
      for(const j of [0,1,2,3]){const f=fog[j];const n=Math.max(1,Math.ceil(f.L/1.4));for(let q=0;q<n;q++){
        const lo=q*f.L/n,hi=(q+1)*f.L/n;
        if((j===0&&Math.abs((hi+lo)*.5-f.L*.5)<1.09)||(j===1&&q%3===1))continue;
        face(skin,[f.pt(lo,10.07,.025),f.pt(hi,10.07,.025),f.pt(hi,12.57,.025),f.pt(lo,12.57,.025)],0xdcceba,[uv(10,0,0),uv(10,1,0),uv(10,1,1),uv(10,0,1)]);}
        plank(paint,f.pt(0,12.64,.18),f.pt(f.L,12.64,.18),.20,.18,0xbab59b);}
      // Paint flaking and surface mineral staining come from the actual Baker tower in NPS figure 47.
      structure(-693.13,8792.34);const P=(a,r,y)=>[-693.13+r*Math.cos(a),y,8792.34+r*Math.sin(a)];
      for(let j=0;j<36;j++){const a=j*Math.PI/18,b=(j+1)*Math.PI/18;
        for(let row=0;row<4;row++){
          const y=28.49+row*2.48,yn=y+2.48,r=2.16-(y-28.45)*.039+ .021,rn=2.16-(yn-28.45)*.039+.021;
          // Keep the native openings and entrance relief clear of the reconstructed masonry facing.

          face(skin,[P(a,r,y),P(b,r,y),P(b,rn,yn),P(a,rn,yn)],0xe9e7de,[uv(7,Math.abs(j%12-6)/6,row%2),uv(7,Math.abs((j+1)%12-6)/6,row%2),uv(7,Math.abs((j+1)%12-6)/6,1-row%2),uv(7,Math.abs(j%12-6)/6,1-row%2)]);
        }}
    }
    if(region==='crater'){
      // The federal site plan identifies a functional, covered shoreside utility structure. Vertical
      // timber boards, braced service doors, corrugated roof, a ventilated gable and contact with the
      // measured sloping rock replace the plain box. Fittings are interpreted at this scale.
      const cx=2860.05,cz=-3419.9,y=world.elevation(cx,cz),a=.395;structure(cx,cz);const fs=fixedRect(cx,cz,3.1,4.44,a);
      for(let j=0;j<4;j++){const f=fs[j],n=Math.ceil(f.L/.22);
        for(let k=0;k<n;k++){
          const at=(k+.5)*f.L/n;if(j===0&&Math.abs(at-f.L*.5)<.63)continue;
          const tint=[0x847058,0x89775b,0x7e7059,0x91816b][(k*7+j)%4];
          bar(wood,f,at,y+.17,f.L/n-.01,1.64,.03,.055,tint);plank(wood,f.pt(at-f.L/n*.47,y+.18,.09),f.pt(at-f.L/n*.47,y+1.82,.09),.036,.045,0x6c6150);}
        bar(stone,f,f.L*.5,y-.18,f.L,.34,.026,.11,0x80796c);plank(paint,f.pt(0,y+1.85,.14),f.pt(f.L,y+1.85,.14),.13,.15,0x827666);
      }
      const g=fs[0];door(g,g.L*.5,y+.05,1.1,1.68,0x88775f,true);bar(metal,g,g.L*.5,y+2.01,.51,.27,.09,.047,0x5b5c4d);for(let k=0;k<3;k++)bar(paint,g,g.L*.5,y+2.03+.068*k,.52,.033,.138,.035,0x9e9481);
      const cs=Math.cos(a),sn=Math.sin(a),P=(u,h,v)=>[cx+cs*u-sn*v,y+h,cz+sn*u+cs*v];
      for(const side of [-1,1]){
        const top=[P(side*1.74,1.90,-2.45),P(side*1.74,1.90,2.45),P(0,2.57,2.45),P(0,2.57,-2.45)];
        face(metal,top,0x879087,[[0,0],[2,0],[2,1],[0,1]]);
        for(let k=-2.32;k<=2.35;k+=.29)plank(metal,P(0,2.58,k),P(side*1.74,1.91,k),.034,.035,0xa2a69c);
      }
      plank(metal,P(0,2.59,-2.53),P(0,2.59,2.53),.12,.10,0x858880);
    }
  }
  for(const {m,p,c,uv} of batches.values()){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('color',new T.Float32BufferAttribute(c,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();g.computeBoundingSphere();
    const mesh=new T.Mesh(g,m);mesh.name='Western building detail';root.add(mesh);stats.triangles+=p.length/9;
  }
  stats.clusters=root.children.length;scene.add(root);
  let enabled;
  function setEnabled(on){on=!!on;if(on===enabled)return;enabled=on;root.visible=on;for(const f of auxToggles)f(on);
    for(const s of switches){s.mesh.material=on?s.on:s.old;if(s.newG)s.mesh.geometry=on?s.newG:s.oldG;}}
  function dispose(){setEnabled(false);scene.remove(root);for(const g of owned)g.dispose();for(const o of root.children)o.geometry.dispose();for(const s of switches)s.newG?.dispose();for(const m of materials)m.dispose();for(const t of textures)t.dispose();}
  setEnabled(true);return {setEnabled,dispose,stats,sites,...(regionalClearance?{clearance:(x,z)=>enabled?regionalClearance(x,z):-Infinity}:{})};
};
