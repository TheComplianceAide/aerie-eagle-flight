// Aerie 0.39.0 landmark joinery and surveyed architecture. All lengths in metres.
(function(){
const models={};
const previews={
 swiss:{mark:'Berghotel Oeschinensee',look:[-855,23,398],eye:[-838,25,411]},
 acadia:{mark:'Egg Rock Light',look:[4037,15,-3787],eye:[4007,23,-3801]},
 crater:{mark:'Watchman Peak',look:[-3942.8,2447.7,379.3],eye:[-3960,2454,388]},
 dixville:{mark:'The Balsams Grand Resort Hotel',look:[-156,583,-309],eye:[-109,590,-283]},
 labrador:{mark:'South Camp cabin',look:[-28,363,1752],eye:[-33.72,364.4,1742.65]},
 moosehead:{mark:'Rockwood public landing',look:[-224,318.0,1720],eye:[-240,322.5,1698]},
 surry:{mark:'Main Street, Keene',look:[1980,157,4553],eye:[1930,173,4597]}
};
const nrm=a=>{const l=Math.hypot(...a)||1;return a.map(q=>q/l);};
const sub=(a,b)=>a.map((q,i)=>q-b[i]),add=(a,b)=>a.map((q,i)=>q+b[i]),mul=(a,f)=>a.map(q=>q*f);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const lerp=(a,b,t)=>a.map((n,i)=>n+(b[i]-n)*t);
const random=(i,k=0)=>{const v=Math.sin(i*81.972+k*13.31)*43758.54;return v-Math.floor(v);};
function facade(a,b){const [x,z]=a,[X,Z]=b,L=Math.hypot(X-x,Z-z),dx=(X-x)/L,dz=(Z-z)/L;return {L,p:(u,y,d=0)=>[x+dx*u-dz*d,y,z+dz*u+dx*d]};}
window.installWorldArchitecture=function(T,scene,world,renderer){
 const region=world.region,group=new T.Group(), buckets=new Map(),facilities={},sources=[],originals=[],textures=new Map();
 group.name='Regional architectural detail · '+region;
 const elevation=(x,z)=>(world.elevation||world.height)(x,z),color=new T.Color();
 function face(type,tint,pts,uv){
  if(pts.some(p=>p.some(q=>!Number.isFinite(q))))throw Error('Invalid '+type+' coordinate for '+region);
  if(!buckets.has(type))buckets.set(type,{pos:[],col:[],uv:[]});const b=buckets.get(type);
  color.setHex(tint);for(const k of pts.length===3?[0,1,2]:[0,1,2,0,2,3]){
   b.pos.push(...pts[k]);b.col.push(color.r,color.g,color.b);b.uv.push(...(uv?.[k]||[0,0]));
  }
 }
 function beam(a,b,width,depth,col,type='paint'){
   const v=nrm(sub(b,a)),u=mul(nrm(cross(v,Math.abs(v[1])>.93?[1,0,0]:[0,1,0])),width/2),w=mul(nrm(cross(u,v)),depth/2);
   const ring=p=>[[1,1],[-1,1],[-1,-1],[1,-1]].map(([i,j])=>add(p,add(mul(u,i),mul(w,j))));
   const A=ring(a),B=ring(b),len=Math.hypot(...sub(b,a));
   face(type,col,A);face(type,col,B);for(let i=0;i<4;i++)face(type,col,[A[i],B[i],B[(i+1)%4],A[(i+1)%4]],[[0,0],[len,0],[len,width],[0,width]]);
 }
 function box(at,u,v,lo,hi,L,W,col,type='paint'){
  const ring=y=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>at(u+a*L/2,y,v+b*W/2));
  const A=ring(lo),B=ring(hi);face(type,col,B,[[0,0],[L,0],[L,W],[0,W]]);
  for(let i=0;i<4;i++)face(type,col,[A[i],A[(i+1)%4],B[(i+1)%4],B[i]],[[0,0],[i%2?W:L,0],[i%2?W:L,hi-lo],[0,hi-lo]]);
 }
 function photo(tile,vertices,tint=0xf4f0e6,portion=[0,0,1,1]){
  const [u,v,U,V]=portion,col=tile%4,row=Math.floor(tile/4),uv=(i,j)=>[(col*512+8+495*i)/2048,1-(row*256+8+239*(1-j))/768];
  face('photo',tint,vertices,[uv(u,v),uv(U,v),uv(U,V),uv(u,V)]);
 }
 function tag(s,count=1){facilities[s]=(facilities[s]||0)+count;}
 function tex(name){if(textures.has(name))return textures.get(name);const siteMap=['berghotel-wood.webp','egg-west-keeper.webp','keene-surveyed-roofs.webp','landmark-elevations.webp'].includes(name),loc=siteMap?'world-buildings/architecture/'+name:name;const m=new T.TextureLoader().load(window.aerieAssetURL?.(loc)||loc);m.colorSpace=T.SRGBColorSpace;m.wrapS=m.wrapT=T.RepeatWrapping;m.anisotropy=Math.min(8,renderer?.capabilities.getMaxAnisotropy()||1);textures.set(name,m);return m;}
 const materials={shake:{map:'building-shingles.webp',roughness:.93},roofMetal:{roughness:.56,metalness:.33},campZinc:{map:'world-buildings/architecture/camp-sud-roof.webp',roughness:.67,metalness:.24},photo:{map:'landmark-elevations.webp',roughness:.90},lunar:{roughness:.85},paint:{roughness:.84},wood:{map:'building-boards.webp',roughness:.91},metal:{roughness:.42,metalness:.38},stone:{map:'building-fieldstone.webp',roughness:.96},membrane:{map:'keene-surveyed-roofs.webp',roughness:.91},swisswood:{map:'berghotel-wood.webp',roughness:.88},flower:{roughness:.83},slate:{roughness:.91},station:{map:'egg-west-keeper.webp',roughness:.88},cabin:{map:'building-boards.webp',roughness:.85},log:{roughness:.95}};
 if(models[region])models[region]({T,scene,world,renderer,elevation,face,photo,beam,box,tag,facilities,originals,group,tex});
 let triangles=0;
 for(const [k,b] of buckets){const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(b.pos,3));geo.setAttribute('color',new T.Float32BufferAttribute(b.col,3));geo.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2));geo.computeVertexNormals();geo.computeBoundingSphere();
  const o={...materials[k],vertexColors:true,side:T.DoubleSide};if(o.map)o.map=tex(o.map);const mat=new T.MeshStandardMaterial(o);if(region==='acadia')eggSky(mat);const mesh=new T.Mesh(geo,mat);mesh.name=group.name+' · '+k;mesh.receiveShadow=true;group.add(mesh);triangles+=b.pos.length/9;
 }
 scene.add(group);architectureShadows(T,scene,world,group,facilities);let on=false;
 function setEnabled(v){on=!!v;group.visible=on;for(const x of originals)x.apply(on);}
 const stats={region,features:facilities,triangles,batches:group.children.length,preview:previews[region]||null};setEnabled(true);
 if(region==='labrador')window.installSouthCampLight(T,scene,world,group,originals);
 return {group,stats,getStats:()=>stats,setEnabled,get enabled(){return on;},dispose(){setEnabled(false);scene.remove(group);group.children.forEach(m=>{m.geometry.dispose();m.material.dispose();m.userData.archTexture?.dispose();});originals.forEach(x=>x.dispose?.());textures.forEach(t=>t.dispose());}};
};
window.aerieArchitecturePreviewSites=previews;

// The ground under an overhang receives the silhouette of the actual installed
// structures. Projection uses the existing sun and terrain, including sloping
// quay and mountain foundations. Only the small local receiver is rasterized.
function architectureShadows(T,scene,world,root,target){
 const specs={
  swiss:[-863,397,53,/Oeschinensee · measured hotel roofs|Regional architectural detail/],
  acadia:[4039,-3780,62,/Egg Rock · 1875|Regional architectural detail/],
  dixville:[-160,-316,86,/Hampshire House|Regional architectural detail/],
  labrador:[-28,1752,13,/^Cabin (siding|roof|wood|seam)|Regional architectural detail/],
  moosehead:[-247,1716,75,/^Lakeside (roof|metal|siding)|Rockwood public landing · timber|Regional architectural detail/],
  surry:[1982,4557,65,/^Keene (roofing|roofPhoto)|Regional architectural detail/]};
 const spec=specs[world.region];if(!spec)return;
 const [cx,cz,R,match]=spec,elv=world.elevation||world.height,base=elv(cx,cz),side=R*2,N=384;
 let sun=null;scene.traverse(o=>{if(!sun&&o.isDirectionalLight)sun=o.position.clone().sub(o.target.position).normalize();});
 if(!sun)sun=new T.Vector3(-.40,.57,.58).normalize();const dy=Math.max(.36,Math.abs(sun.y)),dx=Math.max(-1.4,Math.min(1.4,sun.x/dy)),dz=Math.max(-1.4,Math.min(1.4,sun.z/dy));
 const canvas=document.createElement('canvas');canvas.width=canvas.height=N;const c=canvas.getContext('2d');c.fillStyle='#ffffff';
 function project(x,y,z){let h=y-elv(x,z);h=Math.max(.0,Math.min(55,h));let X=x-dx*h,Z=z-dz*h;h=Math.max(0,Math.min(55,y-elv(X,Z)));return [(x-dx*h-cx+R)*N/side,(z-dz*h-cz+R)*N/side];}
 const sources=[];scene.updateMatrixWorld(true);scene.traverse(m=>{
  if(!m.isMesh||m.isInstancedMesh||m.material?.transparent||!m.geometry)return;
  const family=m.name+' '+(m.parent?.name||'')+' '+(m.material.name||'');
  if(!match.test(family))return;
  if(!m.geometry.boundingSphere)m.geometry.computeBoundingSphere();const sph=m.geometry.boundingSphere.clone().applyMatrix4(m.matrixWorld);
  if(Math.abs(sph.center.x-cx)>R+30+sph.radius||Math.abs(sph.center.z-cz)>R+30+sph.radius)return;
  sources.push(m);
 });
 let faces=0;const V=new T.Vector3();
 for(const m of sources){const g=m.geometry,a=g.getAttribute('position'),idx=g.index,cnt=idx?idx.count:a.count;
  const xyz=i=>{V.fromBufferAttribute(a,idx?idx.getX(i):i).applyMatrix4(m.matrixWorld);return V.toArray();};
  for(let k=0;k<cnt;k+=3){const A=xyz(k);if(Math.abs(A[0]-cx)>R+12||Math.abs(A[2]-cz)>R+12||A[1]<base-42)continue;
   const B=xyz(k+1),C=xyz(k+2),normal=cross(sub(B,A),sub(C,A)),size=Math.hypot(...normal);if(Math.abs(normal[1])<.30*size||size<.30)continue;
   const X=(A[0]+B[0]+C[0])/3,Z=(A[2]+B[2]+C[2])/3;if((A[1]+B[1]+C[1])/3<elv(X,Z)+.58)continue;
   const [s,t,u]=[A,B,C].map(v=>project(...v));c.beginPath();c.moveTo(...s);c.lineTo(...t);c.lineTo(...u);c.closePath();c.fill();faces++;
  }
 }
 if(!faces)return;
 const soft=document.createElement('canvas');soft.width=soft.height=N;const d=soft.getContext('2d');d.filter='blur(1.4px)';d.drawImage(canvas,0,0);
 const tex=new T.CanvasTexture(soft);tex.colorSpace=T.SRGBColorSpace;tex.minFilter=T.LinearFilter;tex.generateMipmaps=false;
 const res=Math.ceil(side/(R>60?1.6:1.0)),pos=[],uv=[],tri=[];
 const water=world.waterLevel==null?-Infinity:world.waterLevel;
 for(let j=0;j<=res;j++)for(let i=0;i<=res;i++){const x=cx-R+side*i/res,z=cz-R+side*j/res,y=elv(x,z);pos.push(x,y+.065,z);uv.push(i/res,1-j/res);
  if(i<res&&j<res&&y>water+.11){const n=j*(res+1)+i;tri.push(n,n+res+1,n+1,n+1,n+res+1,n+res+2);}}
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(tri);
 const mat=new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,color:world.region==='acadia'?0x080f19:0x1a211e,opacity:world.region==='acadia'?.20:.38,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 const mesh=new T.Mesh(geo,mat);mesh.name='Local shadow of measured architecture';mesh.userData.archTexture=tex;mesh.renderOrder=1;root.add(mesh);target['occluder triangles']=faces;
}

models.swiss=({face,photo,beam,box,tag,elevation})=>{
 const east=facade([-857.23,402.11],[-855.71,391.33]),south=facade([-889.76,397.22],[-857.23,402.11]);
 function courses(f,lo,hi,xs){const p=f.p;
  for(let j=0;lo+j*.205<hi;j++){
   const bottom=lo+j*.205,top=Math.min(hi,bottom+.20);
   for(let i=0;i<Math.ceil(f.L/4.5);i++){let a=i*f.L/Math.ceil(f.L/4.5),b=(i+1)*f.L/Math.ceil(f.L/4.5);const o=.022+.008*random(i,j);
    face('swisswood',0xdbd5c6,[p(a,bottom,o),p(b,bottom,o),p(b,top,o+.011),p(a,top,o+.011)],[[a/4,bottom/1.0],[b/4,bottom/1.0],[b/4,top],[a/4,top]]);
   }
  }
  for(const u of xs){const y=lo+.20;
   box(p,u,.28,y-.25,y-.08,1.58,.32,0x776147,'wood');beam(p(u-.86,y-.075,.47),p(u+.86,y-.075,.47),.078,.068,0x9e855c,'wood');
   for(let i=0;i<17;i++){const q=u-.76+i*.095,dy=random(i,u)*.19;
    const stem=p(q,y+dy,.35+.095*random(u,i)),root=p(q,y-.08,.31);beam(root,stem,.021,.021,0x44622e,'flower');
    for(const k of [-1,1]){const A=p(q-.05,y+dy-.04,.34),B=p(q+.065*k,y+dy+.025,.38),C=p(q+.10*k,y+dy-.085,.43);face('flower',i%2?0x43602f:0x547343,[A,B,C]);}
    if(i%3!==0){const [x,Y,z]=stem,r=.045+random(i,4)*.023;const c=i%5===0?0xeaddc8:i%4===1?0xc64344:0xb62528;face('flower',c,[[x-r,Y,z],[x,Y+r,z-.012],[x+r,Y,z],[x,Y-r,z+.012]]);}
   }
   tag('geranium troughs');
   for(const sign of [-1,1]){const X=u+sign*1.00;for(let j=0;j<8;j++)beam(p(X-.23,lo+.24+j*.137,.142),p(X+.23,lo+.24+j*.137,.142),.044,.029,0xb58243,'wood');}tag('shutter pairs');
  }
 }
 courses(east,22.05,24.07,[1.40,4.28,7.10,9.62]);courses(south,21.95,24.00,[2.05,5.39,8.61,11.91,15.22,18.48,21.83,25.04,28.29,31.03]);
 // Individual lower canopy scallops reproduce the photographed canvas shelter.
 for(const [f,start,end,y,reach] of [[east,.03,10.69,21.98,2.60],[facade([-872.51,402.38],[-857.57,404.49]),.05,14.76,21.30,1.67]]){
  const n=Math.round((end-start)/.19);for(let i=0;i<n;i++){const a=start+(end-start)*i/n,b=start+(end-start)*(i+1)/n,c=(a+b)/2,yy=y-.54,clr=i%4<2?0xe5c780:0xf3e5bf;
   face('paint',clr,[f.p(a,yy+.02,reach),f.p(b,yy+.02,reach),f.p(b,yy-.09,reach+.02),f.p(a,yy-.09,reach+.02)]);
   face('paint',clr,[f.p(a,yy-.09,reach+.02),f.p(c,yy-.137,reach+.025),f.p(b,yy-.09,reach+.02)]);
  }tag('dimensional awning valances');
 }

 const panel=(f,u0,u1,y0,y1,d,tile,brightness=0xf2e1c3)=>photo(tile,[f.p(u0,y0,d),f.p(u1,y0,d),f.p(u1,y1,d),f.p(u0,y1,d)],brightness);
 const wood=(f,u,z,y0,y1)=>face('swisswood',0xcfbca0,[f.p(u,y0,.052),f.p(z,y0,.052),f.p(z,y1,.052),f.p(u,y1,.052)],[[u/4,y0],[z/4,y0],[z/4,y1],[u/4,y1]]);
 for(const f of [east,south]){wood(f,0,f.L,23.88,25.19);}
 const gablePeak=6.45,gy=27.62;face('swisswood',0xcab494,[east.p(0,25.20,.052),east.p(east.L,25.21,.052),east.p(gablePeak,gy,.052)],[[0,0],[2.75,0],[1.61,2.40]]);
 // The original 1892 chalet's two glazed bays, amber shutters, scarred timber,
 // projecting flowers and painted outer joinery are legible across the terrace.
 const bays=(f,spots,low,high,wide)=>{for(const u of spots){panel(f,u-wide/2,u+wide/2,low,high,.158,0);tag('rectified double-sash bays');}};
 bays(east,[1.45,4.17,6.95,9.51],22.15,23.86,2.51);
 bays(south,[2.05,5.39,8.61,11.91,15.22,18.48,21.83,25.04,28.29,31.03],22.03,23.68,2.58);
 for(const u of [3.72,6.87])panel(east,u-.88,u+.88,24.46,25.75,.159,1);
 // Photograph-resolved ground floor timber surrounds and plate glass.
 for(const u of [1.17,3.39,5.64,7.91,9.88])panel(east,u-.68,u+.68,19.03,21.27,.17,2,0xd3c4a7);
 for(const [f,start,end,y,reach] of [[east,.05,10.68,21.98,2.60],[facade([-872.51,402.38],[-857.57,404.49]),.05,14.76,21.30,1.67]]){
  for(let i=0;i<Math.ceil((end-start)/.17);i++){const a=start+(end-start)*i/Math.ceil((end-start)/.17),b=start+(end-start)*(i+1)/Math.ceil((end-start)/.17),tone=i%4<2?0xf3e2b2:0xc98939;
   face('paint',tone,[f.p(a,y+.049,.11),f.p(b,y+.049,.11),f.p(b,y-.49,reach),f.p(a,y-.49,reach)]);}
  tag('striped terrace canopies');
 }
 // Timber purlin ends, rake boards and recessed knee braces at the chalet.
 const P=east.p;
 for(const end of [0,east.L]){
  const peak=P(gablePeak,gy-.14,.34),heel=P(end,25.06,.34);
  beam(heel,peak,.22,.27,0x765338,'swisswood');
  beam(add(heel,[0,.13,0]),add(peak,[0,.13,0]),.25,.053,0xb5aa90,'metal');
  for(let i=1;i<=4;i++){
   const t=i/5,u=end+(gablePeak-end)*t,y=25.06+(gy-25.20)*t;
   beam(P(u,y-.16,.01),P(u,y-.16,.58),.19,.23,0x835739,'swisswood');
   if(i%2===1)beam(P(u,y-.69,.08),P(u,y-.24,.40),.13,.15,0x885f41,'swisswood');
  }
 }
 for(let i=0;i<34;i++){
  const u=(i+.5)*south.L/34;
  beam(south.p(u,25.08,.02),south.p(u,24.90,.47),.15,.21,0x765339,'swisswood');
 }
 beam(south.p(0,24.97,.47),south.p(south.L,24.97,.47),.17,.21,0x684831,'swisswood');
 tag('chalet eave and gable timbers');
 // Staggered stone courses draped onto the hotel terrace in two connected runs.
 const paving=(f,u0,u1,d0,d1)=>{
  const n=Math.ceil((d1-d0)/.62);
  for(let j=0;j<n;j++){
   const d=d0+j*(d1-d0)/n,D=d+(d1-d0)/n-.014;
   for(let i=0;i<(u1-u0)+.5;i++){
    const u=Math.max(u0,u0+i-(j%2)*.5),U=Math.min(u1,u0+i+1-(j%2)*.5)-.014;
    if(U<=u)continue;
    const at=(a,b)=>{const [x,,z]=f.p(a,0,b);return [x,elevation(x,z)+.266,z];};
    const t=random(i,j),shade=[0xbfb8a9,0xaba699,0xb6afa2,0xc8c1b5][Math.floor(t*4)];
    face('stone',shade,[at(u,d),at(U,d),at(U,D),at(u,D)],[[t,0],[t+.3,0],[t+.3,.2],[t,.2]]);
   }
  }
 };
 paving(east,-6.4,10.9,.04,11.5);
 paving(south,14.8,south.L,.05,6.25);
 tag('terrace flagstone courses');
 // The approach to the terrace is a worn gravel path through the meadow.
 // The bend and edging are reconstructed between the shore and patio.
 const walk=(s,w,h)=>{
  const z=406+s,x=-855+.68*s+2.4*Math.sin(s*.21)+w;
  const fade=Math.max(0,Math.min(1,(46-s)/8));
  return [x,elevation(x,z)+h*fade,z];
 };
 for(let k=0;k<46;k++){
  const left=-1.46-.19*random(k),right=1.46+.19*random(k+1);
  for(const [a,b,c,d] of [[left,0,-1.46-.19*random(k+1),0],[0,right,0,1.46+.19*random(k+2)]]){
   face('stone',0xd3c7af,[walk(k,a,.28),walk(k,b,.28),walk(k+1,d,.28),walk(k+1,c,.28)],
     [[a*.32,k*.32],[b*.32,k*.32],[d*.32,(k+1)*.32],[c*.32,(k+1)*.32]]);
  }
  if(k>2&&k<31){
   beam(walk(k,-1.7,.26),walk(k+1,-1.7,.26),.21,.22,0x8f8171,'stone');
   if(k%3===0)beam(walk(k,-1.7,-.15),walk(k,-1.7,1.12),.15,.15,0x735237,'wood');
   if(k>=3&&k<30)for(const h of [.59,1])beam(walk(k,-1.7,h),walk(k+1,-1.7,h),.095,.11,0x956e47,'wood');
  }
 }

 for(const [x,z,r,kind] of window.oeschinenLandingSurvey?.umbrellas||[]){
  const y=elevation(x,z)+2.13,tone=kind==='yellow'?0xd6a339:kind==='red'?0x96352d:0x435880;
  const rim=a=>[x+r*Math.cos(a),y,z+r*Math.sin(a)];
  for(let i=0;i<8;i++){
   const a=x*.351+z*.851+i*Math.PI/4,A=rim(a),B=rim(a+Math.PI/4);
   const low=(t,h)=>add(lerp(A,B,t),[0,-h,0]);
   for(const t of [0,.5]){
    face('paint',tone,[lerp(A,B,t),lerp(A,B,t+.5),low(t+.5,.1),low(t,.1)]);
    face('paint',tone,[low(t,.1),low(t+.5,.1),low(t+.25,.17)]);
   }
   beam(A,B,.023,.023,0xf6e4be);
  }
  tag('tailored parasol skirts');
 }

};

models.acadia=({T,scene,face,beam,box,tag,elevation,originals})=>{
 const base=facade([4032.10,-3793.71],[4032.44,-3780.67]);const p=base.p;
 // The FWS west photograph is rectified across the three-bay facade. The center
 // door and large boarded openings meet the photographed clapboard courses.
 const h=(u,y,v)=>[4038.70+.99969*u-.025*v,y,-3787.12+.025*u+.99969*v];
 const sheet=[h(-6.467,11.44,-6.506),h(-6.467,11.44,6.506),h(-6.467,14.87,6.506),h(-6.467,14.87,-6.506)];
 face('station',0xf4f4e8,sheet,[[0,0],[1,0],[1,1],[0,1]]);
 // White-painted clapboards face the unobstructed north Atlantic sky. Their
 // diffuse response uses the dim blue sky as a light source for this night
 // scene, retaining the stock red navigation flash and its exact cadence.
 const station=scene.getObjectByName('Egg Rock · 1875 light station');
 if(station){station.traverse(m=>{if(!m.isMesh||!m.material||m.material.transparent)return;const original=m.material,copy=original.clone();
  eggSky(copy,original);originals.push({apply:on=>{m.material=on?copy:original;},dispose:()=>copy.dispose()});
 });}
 for(let i=0;i<3;i++){const z=-4.15+4.1*i,A=11.49+(i!==1?.66:0),B=i===1?14.14:13.83;
  for(const j of [-1,1]){const X=z+j*(i===1?.64:.62);beam(h(-6.60,A,X),h(-6.6,B,X),.084,.11,0xf2f0e3);};
  beam(h(-6.66,B+.052,z-.73),h(-6.66,B+.052,z+.73),.13,.15,0xe9e8dc);
  if(i!==1){box(h,-6.65,z,A-.085,A+.005,.21,1.48,0xb9bdb8);for(const zz of [-.57,.57])for(const Y of [A+.25,B-.20])box(h,-6.68,z+zz,Y,Y+.056,.05,.082,0x6c6d63);}
 }
 for(let j=0;j<15;j++){const y=14.99+j*.097;for(const k of [-1,1]){const d=6.82-j*.163;if(d<4.4)continue;beam(h(-d,y,-6.73+j*.167),h(d,y,-6.73+j*.167),.04,.044,0x762f2d,'paint');}}
 // Trace of the light station's surviving walkway, 0.4 m NAIP source, heading
 // northwest from the keeper access and then north to the former boat-house site.
 const path=[[4030.8,-3787.2],[4024.7,-3787.0],[4021.1,-3794.1],[4022.5,-3813],[4027.2,-3838.0],[4036.9,-3845.8],[4055.3,-3851.7],[4067.2,-3854.6]];
 for(let i=1;i<path.length;i++){const f=facade(path[i-1],path[i]),n=Math.ceil(f.L/.24),w=.98;
  const y=(u,d=0)=>{const v=f.p(u,0,d);return elevation(v[0],v[2])+.13;};
  for(let j=0;j<n;j++){const a=j*f.L/n,b=(j+1)*f.L/n-.014;const c=[0x97998d,0xb1ad97,0xaaa994,0x8e9588][(j+i)%4];face('wood',c,[f.p(a,y(a,-w/2),-w/2),f.p(b,y(b,-w/2),-w/2),f.p(b,y(b,w/2),w/2),f.p(a,y(a,w/2),w/2)],[[0,0],[.17,0],[.17,.94],[0,.94]]);}
  for(const d of [-.34,.34])for(let j=0;j<Math.ceil(f.L/1.8);j++){const a=j*f.L/Math.ceil(f.L/1.8),b=(j+1)*f.L/Math.ceil(f.L/1.8);beam(f.p(a,y(a,d)-.07,d),f.p(b,y(b,d)-.07,d),.09,.12,0x777a6b,'wood');}tag('documented boardwalk sections');
 }
};

function eggSky(copy,original=copy){
 const origCompile=original.onBeforeCompile,pre=original.customProgramCacheKey();
 copy.onBeforeCompile=function(s,r){origCompile.call(this,s,r);
  s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`vec3 eggMoonN=inverseTransformDirection(normal,viewMatrix);
    float eggOpen=0.52+0.48*max(0.,dot(eggMoonN,normalize(vec3(-.54,.69,-.39))));
    outgoingLight+=diffuseColor.rgb*vec3(.135,.182,.232)*eggOpen;
    #include <opaque_fragment>`);
 };copy.customProgramCacheKey=()=>pre+'-EggRock-moon-v5';
}

models.crater=({T,scene,face,photo,beam,box,tag,elevation,originals,tex})=>{
 // Rim Village. Use actual clipped district triangles, so the shingle
 // courses turn with the lodge roof without changing the surveyed envelope.
 const axis=nrm([33.89,0,32.35]),across=[-axis[2],0,axis[0]];
 scene.traverse(m=>{
  if(m.name!=='Rim Village · roof'&&m.name!=='Rim Village · board')return;
  const pos=m.geometry.getAttribute('position'),roof=m.name.endsWith('roof');
  const read=i=>[pos.getX(i),pos.getY(i),pos.getZ(i)];
  for(let i=0;i+2<pos.count;i+=3){
   const A=read(i),B=read(i+1),C=read(i+2);
   if(A[0]<-1387||A[0]>-1306||A[2]<3996||A[2]>4065)continue;
   if(roof){
    const tri=[A,B,C].map(q=>add(q,[0,.044,0]));
    // Use a deeper shingle tone on the steep pitches.
    // Keep the plane and the UVs fixed to the registered roof.
    const normal=nrm(cross(sub(B,A),sub(C,A)));
    const steep=Math.abs(normal[1])<.97;
    face('shake',steep?0x82766b:0x9c9286,tri,tri.map(([x,,z])=>[(x*axis[0]+z*axis[2])/2.8,(x*across[0]+z*across[2])/2.35]));
    tag('lodge shingle facets');
   }else{
    // Each existing dormer roof half starts with its low front corner,
    // high front corner and high rear corner. Close its open cheeks.
    if(Math.abs(B[1]-A[1]-.81)>.005||Math.abs(C[1]-B[1])>.005||Math.abs(Math.hypot(...sub(C,B))-3.05)>.005)continue;
    const along=nrm(sub(C,B)),out=nrm([A[0]-B[0],0,A[2]-B[2]]);
    const Q=(x,y,d)=>add(B,add(mul(out,x),add(mul(along,d),[0,y,0])));
    face('wood',0xb49770,[Q(0,0,.25),Q(1,-.8,.25),Q(0,-.8,.25)],[[0,1],[1,0],[0,0]]);
    face('wood',0x9b8163,[Q(1,-.8,.25),Q(1,-.8,3),Q(1,-1.2,3),Q(1,-2.94,.25)],[[0,1],[1,1],[1,.8],[0,0]]);
    beam(A,B,.18,.15,0xb8986f,'wood');
    beam(A,Q(1.15,-.81,3.05),.15,.17,0x6f5943,'wood');
    beam(Q(.71,-.96,.16),Q(.71,-2.31,.16),.105,.105,0xe1c9a2);
    for(const h of [-1,-1.67,-2.29])beam(Q(0,h,.16),Q(.82,h,.16),.096,.094,0xe4ccaa);
    if(out[0]>0){
     beam(Q(0,-1,.16),Q(0,-2.29,.16),.08,.08,0xdcc39c);
     beam(Q(0,0,0),Q(0,0,3.05),.18,.11,0x625950,'metal');
    }
    face('shake',0xc7b8a7,[Q(0,.038,0),Q(1.15,-.772,0),Q(1.15,-.772,3.05),Q(0,.038,3.05)],
      [[0,0],[0,.59],[1.24,.59],[1.24,0]]);
    tag('lodge dormer cheeks');
   }
  }
 });
 const p=(u,y,v)=>[-3942.83+.8311*u+.5561*v,y,379.27-.5561*u+.8311*v];
 const sides=(k,x,z,y)=>{const a=[[x,-z],[z,x],[-x,z],[-z,-x]][k];return p(a[0],y,a[1]);};
 // The hip runs from the survey's four eaves to its single measured apex.
 // A clipped course follows that plane with a physical butt and staggered joints.
 for(let k=0;k<4;k++)for(let row=0;row<12;row++){
  const v0=3.18-row*.265,v1=Math.max(0,v0-.265),m=3.18-v0,low=2449.36+m*1.21/3.18;
  for(let j=-13;j<=13;j++){
   const x=j*.285+(row%2)*.1425,A=Math.max(-v0,x),B=Math.min(v0,x+.28);if(B<=A+.025)continue;
   const C=Math.min(v1,Math.max(-v1,B)),D=Math.min(v1,Math.max(-v1,A));
   const t=0.019+.016*random(j+50,row+k),col=[0x626251,0x686654,0x636152,0x706c58,0x5a594d][Math.floor(random(j+5,74*row+k)*5)];
   const pts=[sides(k,A,v0,low+t),sides(k,B,v0,low+t),sides(k,C,v1,low+.265*1.21/3.18+.012),sides(k,D,v1,low+.265*1.21/3.18+.012)];
   face('slate',col,pts);face('slate',0x50554d,[sides(k,A,v0,low+.002),sides(k,B,v0,low+.002),pts[1],pts[0]]);tag('staggered roof shakes');
  }
 }
 const wing=(s,y,d)=>p(5.36+d,y,2.54+s),wingBack=(s,y,d)=>p(5.35-s,y,6.83+d);
 function masonry(f,L,start,stop,leaveWindow){
  for(let j=0;start+j*.39<stop;j++){const y=start+j*.39;
   for(let a=(j%2?-.38:0),i=0;a<L;a+=.76,i++){const s=Math.max(0,a),e=Math.min(L,a+.74);if(e-s<.16)continue;
    if(leaveWindow&&s>1.2&&e<4.3&&y>2444.4)continue;
    const top=Math.min(stop,y+.365),out=.093+.075*random(i,j),h0=.034+.055*random(j,i+4),h1=.012+.03*random(i,j+2);
    const ring=[[s+.075,y+h0],[s+.006,y+.16],[s+.055,top-.04],[e-.08,top+h1],[e-.012,top-.12],[e-.075,y+.025]],center=f((s+e)/2,(top+y)/2,out+.07);
    for(let m=0;m<6;m++){const n=(m+1)%6,A=f(...ring[m],out),B=f(...ring[n],out),C=f(...ring[m],.004),D=f(...ring[n],.004);
     const col=[0x8f877a,0x958e80,0x827b70,0x9c9485,0x756e66][Math.floor(random(i*3+j,m+.1)*5)];
     face('stone',col,[A,B,center],[[0,0],[.65,0],[.34,.32]]);face('stone',0x787367,[A,B,D,C],[[0,0],[.7,0],[.7,.12],[0,.12]]);
    }tag('modeled museum-wing stones');
   }
  }
 }
 masonry(wing,4.26,2441.25,2446.00,false);masonry(wingBack,6.1,2441.25,2443.89,false);
 // Log-fitted eaves, end grain and joist tails visible below the catwalk.
 for(let k=0;k<4;k++)for(let j=-3;j<=3;j++){const u=j*.86;beam(sides(k,u,2.57,2446.32),sides(k,u,3.88,2446.32),.12,.16,0x746754,'wood');tag('catwalk joist ends');}

 // The NPS photograph preserves the unpainted logs and dark upper frieze;
 // the physical branch spacing here follows the six actual casements.
 for(let k=0;k<4;k++){const q=(u,y,d)=>sides(k,u,d,y);
  photo(9,[q(-2.55,2448.55,2.583),q(2.55,2448.55,2.583),q(2.55,2449.20,2.583),q(-2.55,2449.20,2.583)],0xf6ece0);
  tag('photographic observation-room elevations');
 }
 // Project a single photograph of the station’s actual lava blocks across its
 // existing faceted stonework. Native relief, casements, door, and transparent
 // glass carry their own respective geometry/materials.
 const atlas=tex('landmark-elevations.webp');
 scene.traverse(m=>{const img=m.material?.map?.image?.currentSrc||m.material?.map?.image?.src||'';
  if(m.name!=='Crater Lake · registered structures')return;
  const first=m.geometry.getAttribute('position');
  // The stock builder starts the dressed-rock batch on the tower's 2439.9 m
  // course. During world startup TextureLoader can still be fetching its map.
  const dressedFoot=first.getY(0)>2439.75&&first.getY(0)<2440.75&&Math.hypot(first.getX(0)+3942.83,first.getZ(0)-379.27)<5;
  if(img?!img.includes('crater-rim-andesite'):!dressedFoot)return;
  const original=m.material,copy=original.clone();
  copy.onBeforeCompile=s=>{
   s.uniforms.registeredLava={value:atlas};
   s.vertexShader='varying vec3 watchLocal;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
   vec2 wp=position.xz-vec2(-3942.83,379.27);watchLocal=vec3(dot(wp,vec2(.8311,-.5561)),position.y,dot(wp,vec2(.5561,.8311)));`);
   s.fragmentShader='uniform sampler2D registeredLava;varying vec3 watchLocal;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    if(max(abs(watchLocal.x),abs(watchLocal.z))<2.90 && watchLocal.y<2446.78){
     float x=abs(watchLocal.x)>abs(watchLocal.z)?watchLocal.z*sign(watchLocal.x):-watchLocal.x*sign(watchLocal.z);
     vec2 uv=vec2(clamp((x+2.74)/5.48,0.,1.),1.-abs(mod((watchLocal.y-2440.25)/3.35,2.)-1.));
     diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(registeredLava,vec2((8.+495.*uv.x)/2048.,1.-(512.+8.+239.*(1.-uv.y))/768.)).rgb,.73);
    }`);};
  copy.customProgramCacheKey=()=> 'Crater-mapped-lava-v1';originals.push({apply:on=>m.material=on?copy:original,dispose:()=>copy.dispose()});tag('photographic masonry material');
 });
};

// Surveyed extensions to the former Beaver Lodge and its neighboring
// wood-shingled garage. Positions use the native 2015 laser roof frames.
function finishHaleBuildings({T,scene,world,face,beam,box,tag,originals,tex}){
 const house=(u,y,v)=>[6+Math.cos(.445)*u-Math.sin(.445)*v,y,-224.4+Math.sin(.445)*u+Math.cos(.445)*v];
 const garage=(u,y,v)=>[44.35+Math.cos(.767)*u-Math.sin(.767)*v,y,-194.45+Math.sin(.767)*u+Math.cos(.767)*v];
 const light=0xd2cbb6,white=0xe1dccd,dark=0x796c57;
 const roof=scene.getObjectByName('Hale House · gray asphalt shingles');
 if(roof){
  const original=roof.material,material=original.clone(),registered=tex('world-buildings/architecture/hale-roof.webp');
  registered.wrapS=registered.wrapT=T.ClampToEdgeWrapping;
  material.color.setHex(0xffffff);material.roughness=.88;material.emissive.setHex(0x2b2926);
  material.onBeforeCompile=shader=>{
   shader.uniforms.haleRegisteredRoof={value:registered};
   shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 haleRoofP;')
    .replace('#include <begin_vertex>','#include <begin_vertex>\nhaleRoofP=position;');
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 haleRoofP;\nuniform sampler2D haleRegisteredRoof;')
    .replace('#include <map_fragment>',`#include <map_fragment>
      float grain=clamp(dot(diffuseColor.rgb,vec3(.27,.55,.18)),.05,1.);
      if(haleRoofP.x<27.){
        vec2 uv=vec2((haleRoofP.x+14.)/38.,(-208.-haleRoofP.z)/32.);
        vec3 measured=texture2D(haleRegisteredRoof,clamp(uv,0.,1.)).rgb;
        diffuseColor.rgb=(vec3(.170,.169,.161)+.31*measured)*(.69+1.32*grain);
      }else{
        diffuseColor.rgb=vec3(.206,.209,.194)*(.68+1.42*grain);
      }
      vec2 xu=haleRoofP.xz-(haleRoofP.x<27.?vec2(6.,-224.4):vec2(44.35,-194.45));
      vec2 ax=haleRoofP.x<27.?vec2(.90261,.43045):vec2(.71999,.69401);
      float along=dot(xu,ax),across=dot(xu,vec2(-ax.y,ax.x));
      float row=across/.171,column=along/.36+mod(floor(row),2.)*.5;
      float fine=1.-smoothstep(.16,.70,max(fwidth(row),fwidth(column)));
      float lap=1.-smoothstep(.0,.085,fract(row)),slot=1.-smoothstep(.012,.049,abs(fract(column)-.5));
      diffuseColor.rgb*=1.-fine*(.22*lap+.13*slot*(1.-smoothstep(.24,.96,fract(row))));`);
  };
  material.customProgramCacheKey=()=> 'measured-hale-asphalt-v1';
  originals.push({apply:on=>{roof.material=on?material:original;},dispose(){material.dispose();}});
  tag('registered Hale roof and dormer surfaces');
 }
 // The same documented wood shingles cover the lodge, dormers and garage.
 const walls=scene.getObjectByName('Hale House · weathered wood shingles');
 if(walls){
  const old=walls.material,shakes=old.clone(),map=tex('world-buildings/architecture/hale-cedar.webp');
  shakes.map=shakes.emissiveMap=shakes.bumpMap=map;shakes.color.setHex(0xffffff);
  shakes.emissive.setHex(0x302c25);shakes.bumpScale=.036;shakes.roughness=.91;shakes.needsUpdate=true;
  originals.push({apply:on=>{walls.material=on?shakes:old;},dispose(){shakes.dispose();}});
  tag('individually weathered cedar shake elevations',2);
 }
 function rail(f,a,b,v,lo,hi){
  for(const h of [lo+.11,hi])beam(f(a,h,v),f(b,h,v),.085,.085,white);
  const n=Math.max(1,Math.round((b-a)/.95));
  for(let i=0;i<n;i++){
   const x=a+(b-a)*i/n,X=a+(b-a)*(i+1)/n;
   beam(f(x,lo+.16,v),f(X,hi-.05,v),.052,.045,light);
   beam(f(x,hi-.05,v),f(X,lo+.16,v),.052,.045,light);
  }
 }
 // The north porch in the Register photograph has an actual crossed railing
 // between structural posts. The 2000 porch replaced an earlier porte-cochere.
 const posts=[-12.05,-8.95,-5.8,-2.65,.45];
 for(const u of posts){
  box(house,u,-7.54,569.53,569.81,.35,.36,0xb8b4a5);
  box(house,u,-7.54,569.80,570.45,.285,.28,white);
  box(house,u,-7.54,570.45,572.52,.205,.205,white);
  box(house,u,-7.54,572.49,572.66,.39,.34,light);
 }
 for(const [i,j] of [[0,1],[1,2],[3,4]])rail(house,posts[i]+.12,posts[j]-.12,-7.56,569.62,570.58);
 beam(house(-12.46,572.61,-7.78),house(.8,572.61,-7.78),.24,.24,white);
 beam(house(-12.46,569.62,-7.84),house(.8,569.62,-7.84),.22,.17,0xc7c3b6);
 for(let a=-12.3;a<.8;a+=.23)face('paint',Math.round((a+12.3)/.23)%3===1?0xa18c72:0x9b856c,[house(a,569.617,-7.77),house(a+.217,569.617,-7.77),house(a+.217,569.617,-5.42),house(a,569.617,-5.42)],[[a/3,0],[(a+.217)/3,0],[(a+.217)/3,1],[a/3,1]]);
 tag('north entrance gallery with photographed crossed rails');
 // Enclosed lake porch. Continuous sill, insulated panels and actual caps
 // surround the documented wall of windows. Native pane centers are retained.
 const coords=[];for(let u=-9.32;u<7.5;u+=1.04)if(Math.abs(u+1.18)>=1.02)coords.push(u);
 const v=7.96,darkGlass=[0x5d7077,0x6b797b,0x52646a,0x697c80];
 box(house,-1.26,v,570.07,570.24,17.73,.14,0xb0aa94);
 box(house,-1.26,v,570.92,571.08,17.73,.20,white);
 box(house,-1.26,v,573.17,573.34,17.73,.22,white);
 for(const [i,u] of coords.entries()){
  const l=u-.465,r=u+.465,lo=571.115,mid=572.11,hi=573.115;
  // Glass sits a full reveal behind the external casing. Varied cool and
  // warm panes reflect the low north-country sky across the long elevation.
  face('metal',darkGlass[i%4],[house(l,lo,v+.085),house(r,lo,v+.085),house(r,mid,v+.085),house(l,mid,v+.085)]);
  face('metal',i%4===2?0x7c827c:0x849291,[house(l,mid,v+.087),house(r,mid,v+.087),house(r,hi,v+.087),house(l,hi,v+.087)]);
  for(const x of [l-.038,r+.038])beam(house(x,lo-.045,v+.12),house(x,hi+.04,v+.12),.068,.105,white);
  for(const h of [lo,mid,hi])beam(house(l-.035,h,v+.13),house(r+.035,h,v+.13),.066,.092,white);
  for(let q=1;q<=2;q++)beam(house(l+(r-l)*q/3,mid+.025,v+.112),house(l+(r-l)*q/3,hi-.028,v+.112),.019,.025,light);
  beam(house(l,mid+.49,v+.113),house(r,mid+.49,v+.113),.019,.025,light);
  box(house,u,v,570.28,570.88,.98,.095,0x9e8a70,'wood');
  for(const x of [l,r])beam(house(x,570.29,v+.052),house(x,570.88,v+.052),.048,.045,0xbbaa8a);
 }
 const door=-1.18;
 box(house,door,8.03,570.12,572.69,1.55,.15,0xafa58b);
 for(const s of [-1,1]){
  box(house,door+s*.344,8.125,570.13,572.63,.64,.075,white);
  box(house,door+s*.344,8.178,571.04,572.55,.49,.037,0x657b7c,'metal');
  box(house,door+s*.344,8.178,570.30,570.89,.50,.037,0xbeb39d);
  beam(house(door+s*.596,571.81,8.21),house(door+s*.10,571.81,8.21),.035,.046,light);
 }
 for(let u=-10.31;u<7.8;u+=.62){
  beam(house(u,574.67,7.70),house(u,574.98,8.25),.115,.16,0x938571,'wood');
 }
 for(const [a,b] of [[-10.56,8.03],[7.07,14.0]]){
  const vv=a>0?4.45:8.15,hh=a>0?572.96:575.10;
  beam(house(a,hh-.09,vv),house(b,hh-.09,vv),.19,.145,white);
 }
 tag('full-width enclosed lake porch',1);
 // The connected north shed dormer had been roofed yet lacked its frontal
 // opening. The central glazing fills the wall under the measured roof.
 for(const u of [-2.68,-1.10,.48,2.06]){
  box(house,u,-5.79,573.86,575.47,1.38,.12,light);
  box(house,u,-5.88,573.96,575.37,1.22,.06,0x687676,'metal');
  beam(house(u,573.96,-5.925),house(u,575.38,-5.925),.048,.043,white);
  beam(house(u-.60,574.70,-5.925),house(u+.60,574.70,-5.925),.044,.043,white);
 }
 for(const [u,v,h] of [[-5.06,-.92,579.24],[8.73,1.73,577.28]]){
  box(house,u,v,h-.06,h+.035,.91,1.12,0x8d8878);
  for(const offset of [-.19,.19])box(house,u+offset,v,h+.035,h+.16,.255,.40,0xa4765f);
 }
 // Brick coursing wraps both exposed chimneys. Alternating joints stay
 // continuous around corners, with the surveyed cap at its original level.
 for(const [u,v,w,d,h] of [[-5.06,-.92,.66,.98,579.24],[8.73,1.73,.65,.84,577.28]]){
  const color=[0xa97258,0x966451,0xa16e57,0xb17f66,0x976852];
  for(let side=0;side<4;side++){
   const len=side%2?d:w,pp=(x,y)=>{
    const t=side===0?[u+x,v+d/2+.018]:side===1?[u+w/2+.018,v-x]:side===2?[u-x,v-d/2-.018]:[u-w/2-.018,v+x];
    return house(t[0],y,t[1]);};
   for(let row=0;row<20;row++){
    const y=h-.13-row*.083;
    for(let x=-len/2-(row%2)*.116;x<len/2;x+=.236){
     const a=Math.max(x+.009,-len/2),b=Math.min(len/2,x+.23);if(b-a<.015)continue;
     const k=Math.abs(row*7+Math.round(x*9)+side)%5;
     face('paint',color[k],[pp(a,y-.071),pp(b,y-.071),pp(b,y),pp(a,y)]);
    }
   }
  }
 }
 const vent=[4.67,-3.68];
 for(const s of [-1,1])for(let n=0;n<5;n++)beam(house(vent[0]-.46,576.95+n*.13,vent[1]+s*.54),house(vent[0]+.46,576.95+n*.13,vent[1]+s*.54),.063,.07,0xa8aaa2,'metal');
 box(house,vent[0],vent[1],577.83,577.97,1.21,1.33,0xb7bab4,'metal');
 tag('connected dormer glazing and kitchen exhaust');
 // Mid-century, two-vehicle garage. The gable and bay dimensions follow
 // the measured native shell. The panel pattern is a period interpretation.
 const gf=(u,h,v)=>garage(-v,h,u);
 const front=3.52;
 for(const u of [-1.55,1.55]){
  const low=570.15,high=572.69,wide=2.67;
  box(gf,u,front,low-.04,high+.09,wide+.23,.145,0xbeb9a8);
  box(gf,u,front+.085,low+.024,high-.06,wide-.11,.08,0xc8c5b5);
  for(let row=0;row<4;row++){
   const lo=low+.10+row*.60;
   for(let col=0;col<4;col++){
    const X=u+(col-1.5)*.625,span=.52;
    box(gf,X,front+.145,lo+.045,lo+.485,span+.045,.037,0xc0bcab);
    box(gf,X,front+.168,lo+.09,lo+.44,span-.022,.015,row===3?0x596b68:0xe5e0c9);
   }
   beam(gf(u-wide/2+.08,lo-.01,front+.146),gf(u+wide/2-.08,lo-.01,front+.146),.032,.032,0xa9a596);
  }
  beam(gf(u-.16,570.97,front+.20),gf(u+.16,570.97,front+.20),.047,.065,0x5b5d54,'metal');
 }
 for(const u of [-3.17,0,3.17])box(gf,u,front+.01,569.98,572.89,.17,.20,0xe1dacc);
 beam(gf(-3.21,572.82,front+.075),gf(3.21,572.82,front+.075),.18,.20,white);
 for(const side of [-1,1])for(let k=0;k<2;k++){
  const v=side*3.80,lo=573.24;
  beam(garage(k?3.68:-3.68,lo,v),garage(k?3.68:-3.68,575.39,0),.145,.17,white);
 }
 for(const s of [-1,1]){
  const v=s*3.52;
  beam(garage(-3.56,573.16,v+s*.22),garage(3.56,573.16,v+s*.22),.20,.15,white);
 }
 // Fan-shaped unpaved approach: connect the measured twin-bay threshold to
 // the pale lane extending SE from the house on the 2023 public ortho.
 const terrain=new Set();
 scene.traverse(o=>{for(const m of Array.isArray(o.material)?o.material:[o.material])if(m?.isShaderMaterial&&m.uniforms?.balsamsParkland&&m.fragmentShader.includes('float skyView=occ.g,relief='))terrain.add(m);});
 for(const m of terrain){
  const before=m.fragmentShader,key='float skyView=occ.g,relief=';
  const enabled={value:1};m.uniforms.haleApproach=enabled;
  m.fragmentShader='uniform float haleApproach;\n'+before.replace(key,`
   vec2 haleDelta=xz-vec2(44.35,-194.45);
   float hu=dot(haleDelta,vec2(.71999,.69401)),hv=dot(haleDelta,vec2(-.69401,.71999));
   float huDist=-hu-3.23,hle=10.68;
   float width=3.22+.112*huDist;
   float entrance=smoothstep(-.45,.48,huDist)*(1.-smoothstep(hle-2.3,hle+.8,huDist))
    *(1.-smoothstep(width-.50,width+.38,abs(hv)))*haleApproach;
   if(entrance>0.){
    vec4 grit=soilCapture(sod,xz*.86+vec2(.28,.64),10.);
    float wheel=.5+.5*smoothstep(.15,.8,1.-abs(abs(hv)-1.07));
    vec3 sand=vec3(.53,.501,.448)*( .85+.37*lum(grit.rgb))*(1.-.08*wheel);
    c=mix(c,sand,.80*entrance);
   }
   float skyView=occ.g,relief=`);m.needsUpdate=true;
  originals.push({apply:on=>{enabled.value=on?1:0;},dispose(){m.fragmentShader=before;delete m.uniforms.haleApproach;m.needsUpdate=true;}});
 }
 tag('two-bay wood-shingled garage and approach');
}

models.dixville=ctx=>{
 const {T,scene,face,photo,beam,box,tag}=ctx;
 finishHaleBuildings(ctx);
 const subroof=scene.getObjectByName('Hampshire House · copper-red clay roofs');if(!subroof)return;
 const g=subroof.geometry,attr=g.attributes.position,idx=g.index,kmax=idx?idx.count:attr.count;
 const pt=i=>{const a=idx?idx.getX(i):i;return [attr.getX(a),attr.getY(a),attr.getZ(a)];};
 // Lay convex terracotta barrels on the large photographed sloping roof planes.
 // Clip each row to the original roof triangle; stock cap pieces retain their own shape.
 for(let k=0;k<kmax;k+=3){const pts=[pt(k),pt(k+1),pt(k+2)],raw=cross(sub(pts[1],pts[0]),sub(pts[2],pts[0])),N=nrm(raw);if(N[1]<0)for(let j=0;j<3;j++)N[j]*=-1;
  const area=Math.hypot(...raw)/2;if(area<1.4||N[1]>.995||N[1]<.37)continue;
  const U=nrm([N[2],0,-N[0]]),V=nrm(cross(U,N));if(V[1]<0)for(let i=0;i<3;i++)V[i]*=-1;
  const dot=(a,b)=>a.reduce((v,m,i)=>v+m*b[i],0),uv=pts.map(p=>[dot(p,U),dot(p,V)]),origin=mul(N,dot(pts[0],N));
  const P=(u,v,h)=>add(add(origin,mul(U,u)),add(mul(V,v),mul(N,h)));
  const min=Math.floor(Math.min(...uv.map(p=>p[0]))/.245),max=Math.ceil(Math.max(...uv.map(p=>p[0]))/.245);
  for(let n=min;n<=max;n++){const u=n*.245,inter=[];
   for(let j=0;j<3;j++){const a=uv[j],b=uv[(j+1)%3];if((a[0]<=u&&u<b[0])||(b[0]<=u&&u<a[0]))inter.push(a[1]+(b[1]-a[1])*(u-a[0])/(b[0]-a[0]));}
   if(inter.length!==2)continue;let [v,w]=inter.sort((a,b)=>a-b);if(w-v<.12)continue;
   const col=[0xb56c4e,0xaf684c,0xad6651,0xbd765b][Math.floor(random(n,2)*4)],shade=0x874d3e;
   for(let s=v;s<w-.04;){const end=Math.min(w,(Math.floor(s/.395)+1)*.395);if(end-s<.0001){s+=.0001;continue;}
    const a=P(u-.071,s,.008),b=P(u,s,.078),c=P(u+.071,s,.008),A=P(u-.069,end,.005),B=P(u,end,.059),C=P(u+.069,end,.005);
    face('slate',col,[a,A,B,b]);face('slate',col,[b,B,C,c]);face('slate',shade,[a,b,c]);s=end;tag('fitted clay barrel tiles');
   }
  }
 }
 // Deeply framed pairs and singles trace the original archival sash raster.
 const F=[562,564.72,568.07,571.45,574.85,578.23,581.64,585.02,588.35,591.64,594.13],cs=Math.cos(55*Math.PI/180),sn=Math.sin(55*Math.PI/180);
 const profile=[[315,47.08],[333,47.23],[348,47.79],[422,47.79],[439,47.21],[447,47.03],[515,47.03],[526,47.22],[539,47.79],[610,47.79],[627,47.21],[650,47.08]];
 const pos=(x,y,off)=>{let j=1;while(j<profile.length-1&&x>profile[j][0])j++;const a=profile[j-1],b=profile[j],d=a[1]+(x-a[0])*(b[1]-a[1])/(b[0]-a[0])+off,v=4.12-(x-315)*14.93/335;return [-178+cs*d-sn*v,564.78+(888-y)*.03855,-336+sn*d+cs*v];};
 for(const [lo,hi] of [[384,423],[466,501],[542,580],[626,666],[711,752],[801,855]])for(const [xc,w] of [[360,11.2],[391,21.2],[425,10.6],[537,10.8],[569,21.6],[606,11.1]]){
  for(const z of [xc-w/2,xc+w/2])beam(pos(z,lo,.085),pos(z,hi,.085),.075,.094,0xb3a79a);
  beam(pos(xc-w/2-1.3,lo,.108),pos(xc+w/2+1.3,lo,.108),.12,.15,0xc2b4a5);
  beam(pos(xc-w/2,lo+(hi-lo)*.50,.116),pos(xc+w/2,lo+(hi-lo)*.50,.116),.033,.043,0x9b927d);
  if(w>15)beam(pos(xc,lo,.119),pos(xc,hi,.119),.041,.05,0x958e7c);
  tag('archival dimensional sash');
 }

 // The projecting bay windows on Hampshire House rise uninterrupted to the
 // dormers. The archive supplies the glazing, weathered plaster and spandrels.
 const q=(u,y,v)=>[-178+cs*u-sn*v,y,-336+sn*u+cs*v];
 for(const side of [-1,1])for(const u of [8.4,15.3,29.0,38.7,44.0]){
  const outside=-3.12+side*7.15,at=(x,y,d=0)=>q(u+x,y,outside+side*d);
  for(let i=0;i<7;i++){const lo=F[i],hi=Math.min(F[i+1],584.84);if(hi-lo<.4)continue;
   photo(i%3===1?10:6,[at(-1.43,lo,.036),at(1.43,lo,.036),at(1.43,hi,.036),at(-1.43,hi,.036)],0xe1ddd8);
   for(const x of [-1.39,1.39])beam(at(x,lo+.055,.05),at(x,hi-.04,.05),.075,.07,0xa9a294);
   const sill=lo+(hi-lo)*.26;
   beam(at(-1.22,sill,.071),at(1.22,sill,.071),.096,.14,0xb7b3a7);
   // The underside of the continuous ledge casts a narrow structural line.
   beam(at(-1.47,hi-.09,.125),at(1.47,hi-.09,.125),.10,.17,0xa09a8a);
  }
  tag('archival projecting bay stacks');
 }
 const towers=[
   [-13.444,-3.148,.495,8.88,8.34,593.47],[-18.676,6.495,.516,8.26,7.83,591.26],
   [-9.799,11.407,.506,8.23,7.75,591.26],[1.436,-9.029,.004,7.87,7.81,591.29],
   [1.435,3.172,-.001,7.90,7.96,591.27],[22.590,-7.328,.005,8.23,8.17,591.29],
   [22.552,1.388,.008,7.92,7.94,591.28],[32.598,-3.891,-.018,6.94,5.43,594.06]];
 for(const [u,v,r,l,d,y] of towers){const c=Math.cos(r),s=Math.sin(r);
  const point=(x,h,z)=>q(u+c*x-s*z,h,v+s*x+c*z);
  for(let k=0;k<4;k++){const width=(k%2?d:l)-1.19,reach=((k%2?l:d)-1.20)/2;
   const at=(x,h,o=0)=>{const zz=reach+o;const [a,b]=[[x,zz],[zz,-x],[-x,-zz],[-zz,x]][k];return point(a,h,b);};
   const lo=y-2.15,hi=y-.19;
   photo(3,[at(-width/2,lo,.015),at(width/2,lo,.015),at(width/2,hi,.015),at(-width/2,hi,.015)],0xd9d7cd);
   // Uplift braces and eave beams cast into the upper, open-sided belfry stage.
   beam(at(-width/2,y-.24,.18),at(width/2,y-.24,.18),.159,.19,0x594e41,'wood');
   for(const f of [-.45,-.17,.16,.44]){
    beam(at(f*width,y-1.15,.22),at(f*width,y-.32,.54),.105,.135,0x625846,'wood');
    beam(at(f*width,y-.96,.17),at(f*width,y-.93,.45),.085,.105,0x5c5449,'wood');
   }
  }tag('surveyed photographic tower stages');
 }
};

models.labrador=({T,scene,face,photo,beam,box,tag,originals,tex,group})=>{
 const house=scene.getObjectByName('Lakeside camp cabin');if(!house)return;
 house.updateWorldMatrix(true,false);const p=(x,y,z)=>new T.Vector3(x,y,z).applyMatrix4(house.matrixWorld).toArray();
 // Replace the duplicate main roof and seams with a single surface. Keeping both
 // sets made a dark, double-width stripe on every sheet at flight distance.
 const rb=-2.98,rf=2.99,half=2.33,h=2.38,r=.73;
 const roofMesh=house.getObjectByName('Cabin roof'),seams=house.getObjectByName('Cabin seam');
 if(roofMesh){
  const old=roofMesh.geometry,positions=old.attributes.position,keep=[];
  for(let i=0;i<positions.count;i+=3){
   const isMain=[i,i+1,i+2].every(j=>positions.getY(j)>2.27&&positions.getZ(j)>rb-.02);
   if(!isMain)keep.push(i,i+1,i+2);
  }
  const replacement=old.clone();replacement.setIndex(keep);
  originals.push({apply:on=>{roofMesh.geometry=on?replacement:old;},dispose:()=>replacement.dispose()});
 }
 if(seams){const was=seams.visible;originals.push({apply:on=>{seams.visible=on?false:was;}});}
 for(const side of [-1,1]){
  const plane=(x,z,d=0)=>p(side*x,h+r*(1-x/half)+.012+d,z);
  const sheetCount=13,spacing=(rf-rb)/sheetCount;
  for(let i=0;i<sheetCount;i++){
   const z=rb+i*spacing,end=z+spacing;
   const sections=[[z,0],[z+.016,.019],[z+.026,.021],[z+.037,0],[end,0]];
   for(let j=1;j<sections.length;j++){
    const [a,b]=[sections[j-1],sections[j]];
    const A=plane(.027,a[0],a[1]),B=plane(half,a[0],a[1]),C=plane(half,b[0],b[1]),D=plane(.027,b[0],b[1]);
    const ua=(a[0]-rb)/(rf-rb),ub=(b[0]-rb)/(rf-rb);
    const sheet=[0xd4cdb8,0xacaea9,0xaab1b1,0xc2beb2,0x969b9e,0xd0cfc8,0xb2b6b1];
    face('campZinc',j===3?0x625f55:sheet[(i+(side>0?2:0))%sheet.length],[A,B,C,D],[[ua,1],[ua,0],[ub,0],[ub,1]]);
   }
   // Roofers fold adjacent sheets over one another and close the rake at the ends.
   const z1=Math.min(end,rf);
   face('metal',0xacae9f,[plane(half,z),plane(half,z1),plane(half,z1,-.041),plane(half,z,-.041)]);
   tag('three-dimensional galvanized roofing sheets');
  }
  for(let z=rb;z<rf-.005;z+=1.48){
   const end=Math.min(z+1.51,rf);
   face('campZinc',0xf1efdf,[plane(0,z,.038),plane(.128,z,.019),plane(.128,end,.019),plane(0,end,.038)],[[.63,1],[.63,.94],[.85,.94],[.85,1]]);
  }
 }
 for(const side of [-1,1]){for(let u=rb+.20;u<rf;u+=.57){beam(p(side*2.014,2.305,u),p(side*2.32,2.28,u),.082,.11,0x9a8d77,'wood');}beam(p(side*2.37,2.32,rb),p(side*2.37,2.32,rf),.084,.105,0xb7ae93);}
 // Two hauled-out cedar canoes rest upside down on low cross timbers.
 // Reconstruct the curve of each gunwale and keel rather than stretching
 // a single photograph over both bows.
 for(const [x,z,angle,hull] of [[-4.4,3.8,-.34,0xa63624],[4.2,1.9,.23,0x29605a]]){
  const at=(u,y,v)=>p(x+u*Math.cos(angle)+v*Math.sin(angle),y,z+v*Math.cos(angle)-u*Math.sin(angle));
  for(const end of [-1,1])box(at,0,end*1.41,-1.15,-.28,1.31,.18,0x765035,'wood');
  const section=(t,i)=>{
   const w=.49*(1-Math.pow(Math.abs(t),2.55));
   const phi=i*Math.PI/10;
   return at(Math.cos(phi)*w,-.205-.19*t**4+.42*Math.sin(phi)*Math.sqrt(w/.49),t*2.65);
  };
  for(let j=-12;j<12;j++){
   const a=j/12,b=(j+1)/12;
   for(let i=0;i<10;i++)face('paint',hull,[section(a,i),section(b,i),section(b,i+1),section(a,i+1)]);
   for(const i of [0,5,10])beam(section(a,i),section(b,i),.048,.046,i===5?0x603e2d:0xc59759,'wood');
  }
  tag('canoes on shore');
 }
 // The print shows open grade below weather-stained vertical cladding, with
 // timber piers in shadow. Boards follow the side sheets in native coordinates.
 for(const side of [-1,1])for(let i=0;i<17;i++){const z=-2.72+i*.235;if(z>1.25)continue;const low=.002,hi=.65+.20*random(i,side);
  const x=side*2.045;face('paint',[0xc5c0a7,0xcdc9b3,0xc9c7b0,0xcecbb9][i%4],[p(x,low,z),p(x,low,z+.229),p(x,hi,z+.229),p(x,hi,z)]);
 }
 for(const x of [-1.85,0,1.86])for(const z of [-2.4,-.5,1.7]){box(p,x,z,-.43,-.16,.25,.24,0x6b5742,'wood');tag('footing timbers');}
 // Three split spruce courses rest at different depths. The flattened exposed
 // crowns, radial saw checks, knots and irregular ends are new geometry.
 const sliceUV=(tile,u,v)=>[(tile%4*512+8+495*u)/2048,1-(Math.floor(tile/4)*256+8+239*(1-v))/768];
 const seeded=(u,v)=>{const f=Math.sin(u*131.73+v*29.83)*43758.545;return f-Math.floor(f);};
 const courses=[
   {z:2.915,y:-.125,r:.147,pieces:[[-2.065,-1.04],[-1.012,1.49]]},
   {z:3.175,y:-.294,r:.156,pieces:[[-1.975,-1.58],[-1.556,-.57],[-.54,1.58]]},
   {z:3.455,y:-.453,r:.149,pieces:[[-2.09,-.99],[-.965,1.63]]}
 ];
 const ringN=22;
 for(const [i,course] of courses.entries())for(const [j,[start,end]] of course.pieces.entries()){
  const {z,y,r}=course,seed=i*37+j*13+2,len=end-start,segments=Math.ceil(len/.18);
  const material=[0xe5e0d2,0xd8d2c7,0xe6e0d0,0xcac5b8][(i+j)%4];
  const shell=(t,a)=>{
   const sw=Math.sin(a),cw=Math.cos(a),slide=t*len;
   const axisZ=z+.023*Math.sin(t*3.2+seed*1.32)+.017*(t-.5), axisY=y+.014*Math.sin(t*4.6+seed)+.013*(t-.5);
   const radius=r*(.94+.12*t+.045*Math.sin(slide*7.4+seed)+.045*Math.cos(a*3.0+seed+slide*.74)+.017*Math.sin(7*a+slide*1.8));
   let hh=radius*sw,cut=r*(.58+.055*Math.sin(t*5+seed))+(cw*r)*(.12+.08*Math.sin(seed));
   hh=Math.min(hh,cut);
   const cutEnd=t<.001||t>.999?(.013*Math.sin(3*a+seed)+.007*Math.cos(7*a+seed*.5)):0;
   return [start+t*len+cutEnd,axisY+hh,axisZ+radius*cw];
  };
  for(let k=0;k<segments;k++){const l=k/segments,h=(k+1)/segments;for(let n=0;n<ringN;n++){
   const a=n/ringN*Math.PI*2,b=(n+1)/ringN*Math.PI*2,pts=[shell(l,a),shell(h,a),shell(h,b),shell(l,b)],w=n/ringN;
   const top=Math.sin((a+b)/2)>.52,shade=top?0xf6f1df:material;
   face('photo',shade,pts.map(v=>p(...v)),[[l,w],[h,w],[h,(n+1)/ringN],[l,(n+1)/ringN]].map(([u,v])=>sliceUV(7,.04+.92*u,.03+.92*v)));
  }}
  for(const t of [0,1]){
   const mid=shell(t,0);const X=mid[0]+(t?1:-1)*.006,Z=(shell(t,0)[2]+shell(t,Math.PI)[2])/2,Y=(shell(t,Math.PI/2)[1]+shell(t,1.5*Math.PI)[1])/2;
   const radial=(k,a)=>{const e=shell(t,a),fade=k*(1+.016*Math.sin(3*a+1.1));return p(X+(e[0]-mid[0])*k,Y+(e[1]-Y)*fade,Z+(e[2]-Z)*fade);};
   for(let n=0;n<ringN;n++){const a=n/ringN*Math.PI*2,b=(n+1)/ringN*Math.PI*2;
    for(let q=1;q<=9;q++){const b0=(q-1)/9,b1=q/9-.014;
     face('log',q%3===1?0xb69b77:0xc6ae88,[radial(b0,a),radial(b0,b),radial(b1,b),radial(b1,a)]);
     face('log',q%2?0x9d8668:0xb59d7c,[radial(b1,a),radial(b1,b),radial(q/9,b),radial(q/9,a)]);
    }}
   for(let k=0;k<3;k++){const a=seed+.3+k*2.02;face('log',0x685949,[radial(.15+.14*k,a),radial(.95,a-.026),radial(.98,a+.018)]);}
  }

  // Small ragged strips of old outer bark remain on the forward faces, broken apart by cuts and wear.
  for(let k=0;k<3;k++){const from=.05+.21*k+.07*seeded(seed,k+17),to=Math.min(.98,from+.12+.16*seeded(seed,k+22)),A=.04+(.13*k)+.11*seeded(seed,k+3);
   const P=(t,a)=>{const q=shell(t,a);q[2]+=.004*Math.cos(a);q[1]+=.004*Math.sin(a);return p(...q);};
   const steps=6;for(let n=0;n<steps;n++){const l=from+(to-from)*n/steps,r=from+(to-from)*(n+1)/steps,breadth=(t)=>.15*Math.sin((t-from)/(to-from)*Math.PI)+.025*Math.sin(t*36+seed);
    face('log',k===1?0x857760:0x94856a,[P(l,A),P(r,A+.012),P(r,A+breadth(r)),P(l,A+breadth(l))]);}
  }
  // Narrow longitudinal splits follow the direction of the fibres and taper out.
  for(let k=0;k<3;k++){const a=.04+k*.60+seeded(seed,k)*.32,lo=.05+seeded(k,seed)*.34,hi=Math.min(.98,lo+.25+.30*seeded(seed+4,k));
   const P=(t,aa)=>{const q=shell(t,aa);q[2]+=.0035*Math.cos(aa);q[1]+=.004;return p(...q);};
   face('log',0x5c5142,[P(lo,a),P((lo+hi)*.5,a-.027),P(hi,a+.012),P((lo+hi)*.5,a+.035)]);
  }
 }
 tag('split spruce stair courses',3);tag('separately modeled stair lengths',7);
 // Short bearing timbers are fitted below the lowest visible edges. The contact
 // shadow conforms to the native gravel landing's actual triangular surface.
 const landing=house.getObjectByName('Compacted mineral landing under the porch steps');
 if(landing){
  const g=landing.geometry,attr=g.attributes.position,idx=g.index,landFaces=[];
  for(let i=0;i<idx.count;i+=3){const pts=[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(attr,idx.getX(i+k)));if(pts.some(q=>Math.abs(q.x)<2.9&&q.z>2.15&&q.z<4.25))landFaces.push(pts);}
  function groundAt(x,z){for(const [A,B,C] of landFaces){const dx=B.x-A.x,dz=B.z-A.z,ex=C.x-A.x,ez=C.z-A.z,det=dx*ez-dz*ex;if(Math.abs(det)<1e-10)continue;
   const u=((x-A.x)*ez-(z-A.z)*ex)/det,v=(dx*(z-A.z)-dz*(x-A.x))/det;if(u>=-.0001&&v>=-.0001&&u+v<=1.0001)return A.y+u*(B.y-A.y)+v*(C.y-A.y);
  }return -.54;}
  // The siding ends above a raised sill. Short piers carry that sill into
  // the local terrain on the descending side of the cabin.
  const pad=house.getObjectByName('Compacted mineral landing under the porch steps').geometry;
  const padPos=pad.attributes.position,padIdx=pad.index;
  function padAt(x,z){
   for(let i=0;i<padIdx.count;i+=3){
    const [a,b,c]=[0,1,2].map(j=>padIdx.getX(i+j)),ax=padPos.getX(a),az=padPos.getZ(a);
    const bx=padPos.getX(b)-ax,bz=padPos.getZ(b)-az,cx=padPos.getX(c)-ax,cz=padPos.getZ(c)-az,det=bx*cz-bz*cx;
    if(Math.abs(det)<1e-8)continue;
    const u=((x-ax)*cz-(z-az)*cx)/det,v=(bx*(z-az)-bz*(x-ax))/det;
    if(u>=-.0001&&v>=-.0001&&u+v<=1.0001)return padPos.getY(a)+u*(padPos.getY(b)-padPos.getY(a))+v*(padPos.getY(c)-padPos.getY(a));
   }
   return null;
  }
  for(const x of [-1.91,1.91])for(const z of [-3.94,-2.31,-.66,.96,2.58]){
   const bed=padAt(x,z);if(bed===null||bed>=-.20)continue;
   const cap=Math.min(-.21,bed+.13);
   box(p,x,z,bed-.12,cap,.40,.43,0xa49c83,'stone');
   box(p,x,z,cap,-.14,.22,.25,0x99866b,'wood');
   tag('grade-fitted bearing piers');
  }
  for(const [x,z] of [[-1.66,3.17],[1.21,3.15]]){const y=groundAt(x,z);beam(p(x,y+.053,3.52),p(x+.018,-.19,2.75),.19,.115,0x766047,'wood');}
  const ps=[],cs=[],ix=[],nx=34,nz=12;
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){const x=-2.32+i*4.24/nx,z=2.52+j*1.34/nz;ps.push(...p(x,groundAt(x,z)+.040,z));let opacity=0;
   for(const course of courses)for(const [l,r] of course.pieces){const transverse=Math.abs(z-course.z-.033),end=Math.max(l-x,0,x-r),w=Math.exp(-((transverse/.248)**2+(end/.150)**2));opacity=Math.max(opacity,w*.40);}
   cs.push(1,1,1,opacity);
   if(i<nx&&j<nz){const q=j*(nx+1)+i;ix.push(q,q+nx+1,q+1,q+1,q+nx+1,q+nx+2);}
  }
  const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(ps,3));geom.setAttribute('color',new T.Float32BufferAttribute(cs,4));geom.setIndex(ix);geom.computeBoundingSphere();
  const shade=new T.Mesh(geom,new T.MeshBasicMaterial({vertexColors:true,color:0x29251b,transparent:true,depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-3}));shade.name='South Camp · stair contact on surveyed gravel';shade.renderOrder=3;group.add(shade);
 }

 // Overlapping, imperfect painted sheets carry raised folds and sprung lower
 // edges. The known door and sash openings are cut through the geometry.
 const surfaces=[
  {type:'front',lo:-2.035,hi:2.035,F:(s,h,n)=>p(s,h,1.301+n),holes:[[-1.38,-.46,-.01,2.06],[.06,1.24,.91,2.03]]},
  ...[-1,1].map(s=>({type:'side',lo:-2.73,hi:1.27,F:(v,h,n)=>p(s*(2.068+n),h,v),holes:[]})),
  ...[-1,1].map(s=>({type:'lean',lo:-4.25,hi:-2.76,F:(v,h,n)=>p(s*(1.977+n),h,v),holes:[]}))
 ];
 for(const [w,wall] of surfaces.entries()){
  const {type,lo,hi,F,holes}=wall,count=Math.round((hi-lo)/.66),span=(hi-lo)/count,top=s=>type==='lean'?1.79+(s+4.25)*.187:2.275;
  // The porch floor and roof shield the back wall from open sky. Preserve
  // daylight on the side elevations and deepen the covered entrance gradually.
  const frontShade=(s,h)=>{
   if(type!=='front')return 0xece8d9;
   const edge=Math.min(1,Math.abs(s)/2.0),underEave=Math.max(0,(h-1.32)/.97);
   const light=.77+.14*edge-.16*underEave;
   return (Math.round(221*light)<<16)|(Math.round(215*light)<<8)|Math.round(198*light);
  };
  for(let j=0;j<count;j++){
   const u0=lo+span*j,u1=u0+span,seed=13*w+3*j+9,g=(s,h)=>{const t=(s-u0)/span;
    const lap=.012*Math.exp(-((t-.047)**2)/.00052)-.006*Math.exp(-((t-.12)**2)/.001);
    const wave=.0048*Math.sin(t*9+seed+h*.9)+.0036*Math.sin(h*4+t*7+seed);
    const hem=(1-Math.min(1,h/.58))**2*(.019+.020*Math.sin(t*10+seed)+.007*Math.sin(t*22+seed));
    return .018+lap+wave+hem;};
   const X=[0,.047,.12,.28,.54,.78,1].map(t=>u0+t*span);const Y=[.018,.15,.31,.48,.90,1.38,1.83,2.16,2.275];
   for(const [a,b,l,h] of holes){if(a>u0&&a<u1)X.push(a);if(b>u0&&b<u1)X.push(b);if(l>.018)Y.push(l);if(h<2.275)Y.push(h);}
   X.sort((a,b)=>a-b);Y.sort((a,b)=>a-b);
   for(let i=1;i<X.length;i++)for(let k=1;k<Y.length;k++){
    const a=X[i-1],b=X[i],v=Y[k-1],h=Y[k],mid=(a+b)/2,y=(v+h)/2;
    if(b-a<.001||h-v<.001||v>=Math.max(top(a),top(b))||holes.some(q=>mid>q[0]&&mid<q[1]&&y>q[2]&&y<q[3]))continue;
    const low=(s,n)=>n<.02?.028+.015*Math.sin(s*17+seed)+.013*Math.sin(s*7.7):Math.min(n,top(s));
    const sh=(s,l)=>F(s,low(s,l),g(s,l));const tile=h<=.48?5:4,U=s=>.012+.975*(s-u0)/span,V=H=>tile===5?1-H/.48:(H-.48)/(2.275-.48);
    face('photo',frontShade(mid,y),[sh(a,v),sh(b,v),sh(b,h),sh(a,h)],[[U(a),V(v)],[U(b),V(v)],[U(b),V(h)],[U(a),V(h)]].map(([u,v])=>sliceUV(tile,u,v)));
   }
   if(j>0){for(const h of [.29,1.08,1.97]){if(h>top(u0)-.09||holes.some(q=>u0>q[0]&&u0<q[1]&&h>q[2]&&h<q[3]))continue;const z=g(u0+.029,h)+.006;face('metal',0x767267,[F(u0+.019,h,z),F(u0+.029,h-.008,z),F(u0+.042,h,z),F(u0+.029,h+.011,z)]);}}
  }
 }tag('folded and weathered painted sheet faces',surfaces.length);
 // A visible reveal puts the screen behind the street-side finish and the dark
 // interior a further 15 cm behind the mesh. The existing outer jamb remains.
 const door=house.getObjectByName('Cabin screen');if(door){const was=door.visible;originals.push({apply:on=>door.visible=on?false:was});}
 const L=-1.337,R=-.499,Y0=.055,Y1=2.015,Z=1.176;
 for(const side of [L,R])face('paint',0x756f60,[p(side,Y0,1.308),p(side,Y0,Z),p(side,Y1,Z),p(side,Y1,1.308)]);
 face('paint',0x504c40,[p(L,Y1,1.31),p(R,Y1,1.31),p(R,Y1,Z),p(L,Y1,Z)]);
 face('paint',0x282d28,[p(L,Y0,Z-.149),p(R,Y0,Z-.149),p(R,Y1,Z-.149),p(L,Y1,Z-.149)]);
 const meshCanvas=document.createElement('canvas');meshCanvas.width=meshCanvas.height=128;const cc=meshCanvas.getContext('2d');cc.clearRect(0,0,128,128);
 cc.fillStyle='rgba(114,116,102,.83)';for(let s=0;s<128;s+=8){cc.fillRect(s,0,1,128);cc.fillRect(0,s,128,1);}
 const mt=new T.CanvasTexture(meshCanvas);mt.colorSpace=T.SRGBColorSpace;mt.wrapS=mt.wrapT=T.RepeatWrapping;mt.repeat.set(12,26);
 const net=new T.Mesh(new T.PlaneGeometry(R-L,Y1-Y0),new T.MeshStandardMaterial({map:mt,color:0xbcb9a9,transparent:true,depthWrite:false,side:T.DoubleSide,roughness:.86}));
 const mid=new T.Vector3((L+R)/2,(Y0+Y1)/2,Z);net.position.copy(mid.applyMatrix4(house.matrixWorld));house.getWorldQuaternion(net.quaternion);net.name='South Camp · recessed woven door screen';group.add(net);originals.push({apply:()=>{},dispose:()=>mt.dispose()});
 for(const x of [L+.012,R-.012])beam(p(x,Y0,Z+.014),p(x,Y1,Z+.014),.027,.027,0x938d79);
 for(const y of [.40,1.18,Y1-.028])beam(p(L,y,Z+.018),p(R,y,Z+.018),.037,.028,0x888573);
 tag('recessed woven screen door');

 // A lamp behind the split sash. Both pieces of original glass use
 // the same local position so the reflection and the lower pane survive.
 for(const name of ['Cabin glass','Cabin glassLight']){
  const pane=house.getObjectByName(name);if(!pane)continue;
  const old=pane.material,lit=old.clone(),key=old.customProgramCacheKey();
  lit.onBeforeCompile=function(shader,renderer){
   old.onBeforeCompile.call(this,shader,renderer);
   shader.vertexShader='varying vec2 campPane;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
     #include <begin_vertex>
     campPane=position.xy-vec2(.06,.91);`);
   shader.fragmentShader='varying vec2 campPane;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
     #include <emissivemap_fragment>
     float border=min(campPane.x,1.18-campPane.x);
     float fold=.68+.18*cos(39.*campPane.x)*(1.-smoothstep(.025,.13,fwidth(campPane.x)));
     float fabric=mix(fold,1.,smoothstep(.07,.27,border));
     float glow=exp(-3.8*length((campPane-vec2(.79,.44))*vec2(1.,1.35)));
     totalEmissiveRadiance+=vec3(.89,.405,.124)*fabric*(.26+1.33*glow);`);
  };
  lit.customProgramCacheKey=()=>key+'-south-camp-sash';
  originals.push({apply:on=>pane.material=on?lit:old,dispose:()=>lit.dispose()});
 }
 // Painted storm shutters lie flat against the wall, clear of the jambs.
 for(const x of [-.194,1.59]){
  for(let i=-1;i<=1;i++)box(p,x+i*.104,1.388,.89,2.045,.099,.052,0x37574d);
  for(const y of [1.035,1.866])box(p,x,1.428,y,y+.077,.35,.044,0x283e36);
 }
 box(p,.65,1.293,.948,1.997,.041,.065,0xb9b297);
 // Two fan-back camp chairs face the water. Keep the screen door and
 // the approach from the log steps open. Legs rest on the board tops.
 for(const [x,yaw,coat] of [[.24,.15,0x994536],[1.39,-.19,0x98402f]]){
  const c=Math.cos(yaw),s=Math.sin(yaw),at=(u,y,v)=>p(x+u*c+v*s,y,2.025+v*c-u*s);
  for(const sign of [-1,1]){
   const u=sign*.277;
   box(at,u,.248,.013,.577,.077,.083,coat);
   beam(at(u,.016,-.288),at(u,.358,.315),.072,.079,0x754133);
   beam(at(u,.181,-.041),at(u,.558,-.271),.07,.077,coat);
   beam(at(sign*.236,.204,-.218),at(sign*.236,.315,.307),.081,.068,0x774334);
   box(at,u,-.016,.555,.61,.125,.681,coat);
  }
  for(let i=0;i<5;i++)box(at,0,-.145+i*.101,.245+i*.024,.292+i*.024,.518,.091,coat);
  for(const [v,y] of [[-.22,.366],[-.41,.872]])beam(at(-.30,y,v),at(.30,y,v),.074,.067,0x6b372d);
  for(let i=-2;i<=2;i++){
   const top=1.109-.032*i*i;
   const plank=(d,k)=>at((i+d)*(.091+.029*k),.295+(top-.295)*k,-.154-(top-.295)*k*.385);
   face('paint',i%2?0xb14b36:coat,[plank(-.46,0),plank(.46,0),plank(.46,1),plank(-.46,1)]);
  }
 }
 tag('slatted camp chairs',2);
 // Store the canoe paddles horizontally above the native fishing rods.
 for(const [row,sign] of [[0,1],[1,-1]]){
  const y=1.607+row*.322,at=(u,v=0)=>p(-2.163,y+v,-.80+u*sign);
  beam(at(-1.13),at(.58),.045,.043,0xc99764,'wood');
  beam(at(-1.13,-.085),at(-1.13,.085),.058,.053,0xb28453);
  const outline=[[.40,0],[.65,-.087],[1.091,-.122],[1.23,-.084],[1.265,0],[1.23,.084],[1.091,.122],[.65,.087]];
  for(let j=0;j<outline.length;j++)
   face('paint',j>=2&&j<=5?0x9e402b:0xdcb071,[at(.83),at(...outline[j]),at(...outline[(j+1)%outline.length])]);
  for(const u of [-.73,.26])beam(at(u),p(-2.064,y,-.80+u*sign),.039,.05,0x6f6150);
 }
 tag('canoe paddles',2);

 // Native narrow fascia, jambs and casings are painted wood. Replace the striped native trim swatch with pale painted grain on those existing meshes.
 const casings=house.getObjectByName('Cabin siding');
 if(casings){const prior=casings.material,finish=prior.clone();finish.bumpMap=null;finish.onBeforeCompile=shader=>{
   shader.vertexShader='varying vec3 campTrimPos;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncampTrimPos=position;');
   shader.fragmentShader='varying vec3 campTrimPos;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
     float weather=sin(campTrimPos.y*19.+campTrimPos.x*4.+campTrimPos.z*1.4)*.010+sin(campTrimPos.y*2.8+campTrimPos.x*2.1)*.012;
     diffuseColor.rgb*=vec3(.88+weather,.87+weather,.81+weather);
   `);};finish.customProgramCacheKey=()=> 'south-camp-painted-trim-1';originals.push({apply:on=>casings.material=on?finish:prior,dispose:()=>finish.dispose()});}

 for(let k=0;k<17;k++){
  const a=-2.15+k/17*4.30,b=-2.15+(k+1)/17*4.30;
  photo(7,[p(a,-.12,2.79),p(b,-.12,2.79),p(b,-.01,2.79),p(a,-.01,2.79)],0xcec3a7);
 }
 // The front half of the gable, under the overhang, is visible against the sky.
 for(const side of [-1,1])for(let j=0;j<18;j++){const zz=-2.92+j*.32,front=Math.min(2.98,zz+.31);
  const e=p(side*2.31,2.322,zz),f=p(side*2.31,2.322,front),A=p(side*2.02,2.426,zz),B=p(side*2.02,2.426,front);photo(7,[e,f,B,A],0x9a8b75);
 }

 // Reconstruct the shallow extension as a second metal roof plane, with
 // 15 folded pans, dry/wet edge lapping, and full off-white side walls.
 const lean=[-4.43,-2.71],pitch=z=>1.82+(z+4.43)*(.28/1.72);
 for(let i=0;i<15;i++){const a=-2.05+i*4.10/15,b=a+4.10/15,yy=z=>pitch(z)+.019;
  for(const [v,off] of [[a,.01],[a+.042,.038],[a+.080,.01]]){if(v>=b)continue;const high=Math.min(b,v+.034);
   face('metal',0xb9bbaf,[p(v,yy(lean[0])+off,lean[0]),p(high,yy(lean[0])+.009,lean[0]),p(high,yy(lean[1])+.009,lean[1]),p(v,yy(lean[1])+off,lean[1])]);}
  face('metal',i%3?0xc6c5b9:0xbebeb2,[p(a+.076,yy(lean[0]),lean[0]),p(b,yy(lean[0]),lean[0]),p(b,yy(lean[1]),lean[1]),p(a+.076,yy(lean[1]),lean[1])]);
 }
 photo(4,[p(-1.94,0,-4.275),p(1.94,0,-4.275),p(1.94,1.80,-4.275),p(-1.94,1.80,-4.275)],0xd3cfc2);
 tag('fitted lean-to roofs');
 // Original generated spruce and mineral swatches supply local fine detail.
 const atlas=tex('landmark-elevations.webp');
 function sampleMaterial(mesh,kind){if(!mesh)return;const old=mesh.material,mat=old.clone();
  mat.onBeforeCompile=s=>{
    s.uniforms.campPrint={value:atlas};
    s.vertexShader='varying vec3 campLocal;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncampLocal=position;');
    const cf=s.fragmentShader;
    const header='uniform sampler2D campPrint;varying vec3 campLocal;\n';
    const light=kind==='ground'?`
     float fade=1.-smoothstep(4.8,13.3,length(vec2(campLocal.x,(campLocal.z-3.4)*.82)));
     float lateral=campLocal.x-(.10+.28*sin((campLocal.z-3.40)*.42));
     float pathWidth=.78+.14*sin(campLocal.z*.81)+.25*smoothstep(3.2,5.3,campLocal.z);
     float pair=1.-smoothstep(pathWidth,pathWidth+.80,abs(lateral));
     vec2 uv=fract(vec2(campLocal.x/3.4,campLocal.z/2.1)+vec2(.18,.43));
     vec2 vm=fract(vec2(campLocal.x/8.3,campLocal.z/7.5)-vec2(.02,.15));
     vec3 grain=texture2D(campPrint,vec2((1544.+495.*uv.x)/2048.,1.-(520.+239.*(1.-uv.y))/768.)).rgb;
     vec3 macro=texture2D(campPrint,vec2((1544.+495.*vm.x)/2048.,1.-(520.+239.*(1.-vm.y))/768.)).rgb;
     float moss=smoothstep(.08,.35,diffuseColor.g-diffuseColor.r*.74);
     float pathLengthMask=smoothstep(2.5,3.7,campLocal.z)*(1.-smoothstep(8.4,12.,campLocal.z));
     float track=pathLengthMask*pair;
     vec3 mineral=.77*grain+.23*macro;
     vec3 soil=mix(mineral*vec3(.88,.87,.80),mineral*vec3(1.30,1.28,1.17),track);
     float under=(1.-smoothstep(1.83,2.28,abs(campLocal.x)))*(1.-smoothstep(2.66,3.07,campLocal.z));
     float nosing=(1.-smoothstep(.10,.63,abs(campLocal.z-3.33+.025*sin(campLocal.x*3.6))))*(1.-smoothstep(1.66,2.09,abs(campLocal.x+.20)));
     soil*=1.-.61*under-.47*nosing;
     diffuseColor.rgb=mix(diffuseColor.rgb,soil,fade*(.72+.20*track)*(1.-moss*.12));
    `:kind==='log'?`
     if(campLocal.z>2.6&&campLocal.z<3.68&&abs(campLocal.x)<2.10){
      float len=clamp((campLocal.x+2.00)/4.00,0.,1.);
      float course=clamp(floor((campLocal.z-2.55)/.235),0.,2.);
      float cir=.5+.43*clamp((campLocal.y+.134+.165*course)/.14,-1.,1.);
      vec3 peel=texture2D(campPrint,vec2((1544.+495.*len)/2048.,1.-(264.+239.*(1.-cir))/768.)).rgb;
      diffuseColor.rgb=mix(diffuseColor.rgb,peel*.85,.72);
     }`:`
     if(campLocal.z>1.23&&campLocal.z<2.85&&campLocal.y<.035&&abs(campLocal.x)<2.15){
      float width=4.27/28.;float board=(campLocal.x+2.135)/width;
      float groove=smoothstep(.0,.065,min(fract(board),1.-fract(board)));
      vec3 end=texture2D(campPrint,vec2((1544.+495.*clamp((campLocal.z-1.20)/1.68,0.,1.))/2048.,1.-(264.+239.*(.1+.75*fract(board)))/768.)).rgb;
      diffuseColor.rgb=mix(diffuseColor.rgb,mix(end,vec3(.265,.222,.165),.45)*(.52+.31*smoothstep(1.24,2.75,campLocal.z)),.44);
     }`;
    s.fragmentShader=header+cf.replace('#include <color_fragment>','#include <color_fragment>\n'+light);
  };mat.customProgramCacheKey=()=> 'labrador-surface-v5-'+kind;
  originals.push({apply:on=>mesh.material=on?mat:old,dispose:()=>mat.dispose()});}
 for(const n of ['Compacted mineral landing under the porch steps','Sandy cabin clearing'])sampleMaterial(house.getObjectByName(n),'ground');
 sampleMaterial(house.getObjectByName('Cabin log'),'log');sampleMaterial(house.getObjectByName('Cabin wood'),'deck');
 // Visible between the outer stair ends: carrying beam, half-round joist
 // noses and two exposed blocking timbers under the existing raised deck.
 beam(p(-2.11,-.147,2.761),p(2.11,-.147,2.761),.14,.15,0x685841,'wood');
 for(const x of [-1.93,-.91,.12,1.08,1.96]){beam(p(x,-.164,1.33),p(x,-.163,2.785),.13,.14,0x79634b,'wood');}
 for(const s of [-1,1]){box(p,s*1.98,2.61,-.48,-.20,.21,.24,0x6d5a45,'wood');}
 // The far edge of the covered floor forms a dark sill above the concrete
 // supports. The separate posts remain open underneath.
 for(const side of [-1,1]){
  box(p,side*2.005,-.70,-.245,-.035,.16,4.02,0x594a3a,'wood');
  box(p,side*2.008,-3.50,-.216,-.035,.13,1.50,0x665442,'wood');}
 // The remaining rooted stump is close to the print's camera. Height and
 // spread are inferred from the steps. Deform its actual native shell and
 // connected roots together so the trunk never detaches from the ground.
 for(const name of ['Cabin rootWood','Cabin log']){
  const m=house.getObjectByName(name);if(!m)continue;const old=m.geometry,geo=old.clone(),v=geo.attributes.position;
  let foot=Infinity;for(let i=0;i<v.count;i++)if(v.getX(i)>2.55&&v.getX(i)<3.35&&Math.abs(v.getZ(i)-5.18)<.37)foot=Math.min(foot,v.getY(i));
  if(!Number.isFinite(foot)){geo.dispose();continue;}
  if(name==='Cabin log')foot-=.38;
  for(let i=0;i<v.count;i++){const x=v.getX(i),z=v.getZ(i);if(name==='Cabin log'&&(x<2.4||z<4.61))continue;
   const r=Math.hypot(x-2.95,z-5.18),w=Math.max(0,1-r/1.25);v.setXYZ(i,2.95+(x-2.95)*(1+.22*w),v.getY(i)+(v.getY(i)-foot)*.86*w,5.18+(z-5.18)*(1+.22*w));}
  if(name==='Cabin log'){
   const keep=[];for(let i=0;i<v.count;i+=3){const j=i+1,k=i+2;
    const isTread=[i,j,k].every(n=>Math.abs(v.getX(n))<2.18&&v.getZ(n)>2.60&&v.getZ(n)<3.83&&v.getY(n)<.06);
    if(!isTread)keep.push(i,j,k);
   }geo.setIndex(keep);
  }
  geo.computeVertexNormals();geo.computeBoundingSphere();originals.push({apply:on=>m.geometry=on?geo:old,dispose:()=>geo.dispose()});
 }
 tag('worn mineral path');tag('raised deck underframe');
};

// Rockwood waterfront elevations, independently reconstructed from measured
// roof returns, orthophotos, and two opposing oblique site views.
function rockwoodParcel(row) {
 const p=row[0][0];
 return (p[0]===-219&&p[1]===1727.7)||(p[0]===-277.1&&p[1]===1763.1);
}
window.splitRockwoodBuildings=function(T,scene,data,elevation,waterLevel,build){
 const sites=data.buildings.filter(rockwoodParcel),other=data.buildings.filter(row=>!rockwoodParcel(row));
 // Preserve the caller's survey rows for world replay and other observers.
 const rest=build(T,scene,{...data,buildings:other,rockwoodPart:true},elevation,waterLevel);
 const legacy=new T.Scene();legacy.name='Rockwood previous footprints';legacy.userData.buildingLight=scene.userData.buildingLight;
 const oldRoof=build(T,legacy,{buildings:sites,piers:[],rockwoodPart:true},elevation,waterLevel);
 scene.add(legacy);
 const previous=scene.onBeforeRender;
 scene.onBeforeRender=function(renderer,renderScene,camera,...args){
   previous.call(this,renderer,renderScene,camera,...args);
   if(legacy.visible)legacy.onBeforeRender(renderer,renderScene,camera,...args);
 };
 // Tree planting and shrub placement query native clearance before the
 // visible architecture group exists. Expose the actual footprints here.
 function footprint(x,z){
  const a=x+224,b=z-1720.2,u=-.95217632*a-.30554912*b,v=.30554912*a-.95217632*b;
  if(u>=-2.65&&u<=9&&v>=-8.75&&v<=5.94)return 320.3;
  if(u>=-6.98&&u<=-2.23&&v>=-5.16&&v<=2.36)return 318.46;
  const dx=x+287.4,dz=z-1767.9,U=.9738*dx+.2274*dz,V=-.2274*dx+.9738*dz;
  return Math.abs(U)<=6.36&&Math.abs(V)<=4.58?elevation(x,z)+4.6:-Infinity;
 }
 legacy.visible=false;
 // The surveyed approaches occupy the exposed remainder of the two old
 // rectangles. Keep the existing treeless driveway during initial planting.
 const state={legacy,height:(x,z)=>Math.max(footprint(x,z),oldRoof(x,z))};scene.userData.rockwoodBuildingState=state;
 return (x,z)=>Math.max(rest(x,z),legacy.visible?oldRoof(x,z):state.height(x,z));
};
window.splitRockwoodBuildings.accepts=data=>data.buildings.some(rockwoodParcel);
models.moosehead=({scene,world,elevation,face,beam,box,tag,originals})=>{
 // Work directly from the two native roof slopes of each Rockwood camp.
 // This excludes replaced parcels and keeps the metalwork fixed at every LOD.
 scene.traverse(m=>{
  if(!/^Lakeside (metal|roof)$/.test(m.name))return;
  const pos=m.geometry.getAttribute('position'),pt=i=>[pos.getX(i),pos.getY(i),pos.getZ(i)];
  for(let i=0;i+5<pos.count;i+=6){
   const A=pt(i),B=pt(i+1),C=pt(i+2),D=pt(i+5),mid=lerp(C,D,.5);
   if(Math.hypot(mid[0]+500,mid[2]-1724)>110||D[1]-A[1]<.5)continue;
   const span=Math.hypot(...sub(B,A)),run=Math.hypot(...sub(D,A));
   const at=(u,v,h=0)=>add(lerp(lerp(A,B,u/span),lerp(D,C,u/span),v/run),[0,h,0]);
   const metal=m.name.endsWith('metal'),trim=metal?0xb0b7b5:0xc9bea8;
   // Deep boxed verges, rafter tails and a continuous rain channel.
   for(const u of [.06,span-.06]){
    beam(at(u,0,-.09),at(u,run,-.09),.14,.24,trim);
    beam(at(u,0,.045),at(u,run,.045),.16,.06,0x747978,'metal');
   }
   beam(at(0,0,-.13),at(span,0,-.13),.13,.19,0x7b7971);
   beam(at(0,-.08,-.048),at(span,-.08,-.048),.115,.095,0x94968e,'metal');
   const n=Math.ceil(span/.81);
   for(let j=0;j<n;j++){
    const u=(j+.5)*span/n;
    beam(at(u,.02,-.24),at(u,.52,-.24),.105,.15,0x7d624d,'wood');
   }
   if(metal){
    const count=Math.round(span/.53);
    // Bent returns leave a dark reveal on one side of each upstand.
    for(let j=0;j<count;j++){
     const u=span*j/count,U=u+span/count;
     const tone=[0x889695,0x919e9e,0x96a1a0,0x899696][Math.floor(4*random(i,j))];
     face('metal',tone,[at(u,0,.083),at(U,0,.083),at(U,run-.18,.083),at(u,run-.18,.083)]);
    }
    for(let j=1;j<count;j++){
     const u=span*j/count;
     beam(at(u,.01,.096),at(u,run-.18,.096),.043,.063,0x7c898d,'metal');
    }
    tag('Rockwood folded metal panels',count);
   }else{
    // Staggered cedar starter course just below the original shingle plane.
    const count=Math.ceil(span/.23);
    for(let j=0;j<count;j++){
     const a=span*j/count,b=span*(j+1)/count-.009,v=-.07-.05*random(i,j);
     face('paint',j%3===0?0x67605b:0x766f64,[at(a,v,.052),at(b,v,.052),at(b,.04,.025),at(a,.04,.025)]);
    }
   }
   tag('Rockwood boxed eaves');
  }
 });
 const state=scene.userData.rockwoodBuildingState;
 // The native generator runs before architecture installation during launch.
 // Retain the complete native scene when called on a pre-existing world.
 if(!state)return;
 state.legacy.visible=false;
 originals.push({apply:on=>{state.legacy.visible=!on;}});
 const collision=[],water=world.waterLevel??312.23;
 const at=(x,z,ex,ez)=>(u,y,v)=>[x+ex*u-ez*v,y,z+ez*u+ex*v];
 const house=at(-224,1720.2,-.95217632,-.30554912);
 const garage=at(-287.4,1767.9,.9738,.2274);
 const roofTints=[0x3d6356,0x476f5e,0x416755,0x3f6457,0x496d5d,0x426957];
 const woodTints=[0xb48259,0xb17b53,0xab7853,0xad7953,0xb58057,0xac7851];
 function record(points){
  if(points.length===4)collision.push([points[0],points[2],points[3]]);
  collision.push(points.slice(0,3));
 }
 function skin(low,high,start,end){
  const v=nrm(sub(end,start)),normal=[v[2],0,-v[0]],len=Math.hypot(...sub(end,start));
  // Real stagger and a short projecting drip lip give each individual course
  // its own sun- and shade-facing surface, even without texture derivatives.
  let i=0;for(let y=low;y<high-.001;y+=.205,i++){
   const top=Math.min(high,y+.205);
   const pos=(u,h,d)=>[start[0]+v[0]*u+normal[0]*d,h,start[2]+v[2]*u+normal[2]*d];
   const tint=woodTints[i%woodTints.length],offset=(i*1.67)%4.8,sy=(i%14)/14;
   face('wood',tint,[pos(0,y,.044),pos(len,y,.044),pos(len,top,.012),pos(0,top,.012)],
    [[offset,sy+.006],[offset+len/4.8,sy+.006],[offset+len/4.8,sy+.063],[offset,sy+.063]]);
   face('paint',0x68503b,[pos(0,y,.006),pos(len,y,.006),pos(len,y,.044),pos(0,y,.044)]);
  }
 }
 function wall(p,u0,u1,v0,v1,floor,eave){
  const corners=[[u0,v0],[u1,v0],[u1,v1],[u0,v1]],base=floor-.34;
  box(p,(u0+u1)/2,(v0+v1)/2,base-1.65,base,u1-u0,v1-v0,0x939086,'stone');
  for(let i=0;i<4;i++){
   const a=corners[i],b=corners[(i+1)%4];
   skin(base,eave,p(a[0],0,a[1]),p(b[0],0,b[1]));
   beam(p(a[0],base-.02,a[1]),p(a[0],eave+.02,a[1]),.125,.135,0x6e503b,'paint');
  }
 }
 function gable(p,u0,u1,e0,e1,v0,v1,ridge,h){
  for(const u of [u0,u1]){
   const s=u===u0?-.018:.018;
   face('wood',0xb48158,[p(u+s,e0,v0),p(u+s,h,ridge),p(u+s,e1,v1)],[[0,e0/2.85],[(ridge-v0)/4.8,h/2.85],[(v1-v0)/4.8,e1/2.85]]);
   for(let y=Math.min(e0,e1)+.14;y<h-.08;y+=.20){
    const a=v0+(ridge-v0)*Math.max(0,(y-e0)/(h-e0));
    const b=v1+(ridge-v1)*Math.max(0,(y-e1)/(h-e1));
    beam(p(u+s,y,a),p(u+s,y,b),.022,.025,0x795237,'paint');
   }
  }
 }
 function roof(p,u0,u1,v0,y0,v1,y1,style=0){
  const n=Math.ceil((u1-u0)/.515);
  const ends=[p(u0,y0,v0),p(u1,y0,v0),p(u1,y1,v1),p(u0,y1,v1)];
  record(ends);face('paint',0x524e40,ends.map(v=>[v[0],v[1]-.105,v[2]]));
  for(let i=0;i<n;i++){
   const a=u0+(u1-u0)*i/n,b=u0+(u1-u0)*(i+1)/n;
   face('roofMetal',roofTints[(i+style)%roofTints.length],[p(a,y0,v0),p(b,y0,v0),p(b,y1,v1),p(a,y1,v1)]);
   beam(p(a,y0+.027,v0),p(a,y1+.027,v1),.046,.047,0x527765,'metal');
  }
  for(const u of [u0,u1])beam(p(u,y0-.045,v0),p(u,y1-.045,v1),.145,.135,0x587063,'paint');
  beam(p(u0,y0-.06,v0),p(u1,y0-.06,v0),.16,.165,0x476658,'paint');
  tag('surveyed solid roof pitches');
 }
 function windows(p,u,v,sgn,lo,w,h,variant){
  const s=sgn,y=lo+h;
  box(p,u,v+s*.064,lo-.045,y+.06,w+.17,.115,0x67513d,'paint');
  box(p,u,v+s*.13,lo,y,w,.058,0xc4b69a,'paint');
  const pane=(a,b,j)=>{
   const z=v+s*.168,low=lo+.09,high=y-.09;
   const dark=[0x354849,0x354340,0x435750,0x424b42][(variant+j)%4];
   face('metal',dark,[p(a,low,z),p(b,low,z),p(b,high,z),p(a,high,z)]);
   const split=low+(high-low)*(.33+.16*((variant+j)%3));
   face('metal',0x58716e,[p(a,split,z+s*.004),p(b,split+.085,z+s*.004),p(b,high-.015,z+s*.004),p(a,high-.015,z+s*.004)]);
  };
  pane(u-w/2+.075,u-.035,0);pane(u+.035,u+w/2-.075,1);
  box(p,u,v+s*.184,lo+.64*h,lo+.64*h+.044,w-.11,.048,0xaba991,'paint');
  box(p,u,v+s*.12,lo-.085,lo-.008,w+.25,.235,0xc5bca6,'paint');tag('individually framed glazed openings');
 }
 function landing(p,u0,u1,v0,v1,y){
  box(p,(u0+u1)/2,(v0+v1)/2,y-.17,y-.045,u1-u0,v1-v0,0x615343,'paint');
  const boards=Math.ceil((u1-u0)/.18);
  for(let i=0;i<boards;i++){
   const a=u0+(u1-u0)*(i+.5)/boards,sh=[0x947b5d,0x9e8364,0x92765c,0x947d61][i%4];
   box(p,a,(v0+v1)/2,y-.048,y,(u1-u0)/boards-.008,v1-v0,sh,'paint');
  }record([p(u0,y,v0),p(u1,y,v0),p(u1,y,v1),p(u0,y,v1)]);
 }
 function post(p,u,v,lo,hi,w=.15){beam(p(u,lo,v),p(u,hi,v),w,w,0x806449,'paint');}
 const floor=315.82;
 // Plane heights and breaks from the older NOAA roof returns, retained on
 // the same roof in the 2022 orthophoto. The shaded southeast extension
 // is a separate open-sided canopy in the 2025 site view.
 wall(house,-2.2,8.55,-5.75,4.98,floor,317.85);
 gable(house,-2.2,8.55,317.95,318.0,-6.02,5.24,-1.48,320.30);
 roof(house,-2.65,9.00,-6.05,318.21,-1.48,320.30);
 roof(house,-2.65,9.00,1.95,318.81,-1.48,320.30,2);
 roof(house,-2.65,9.00,5.94,317.92,1.95,318.81,3);
 beam(house(-2.71,320.34,-1.48),house(9.08,320.34,-1.48),.16,.14,0x5e7b6b,'metal');
 // Street-side glazed veranda, lower roof and timber landing.
 landing(house,-1.94,8.50,-8.78,-5.78,floor+.10);
 roof(house,-2.06,9.00,-8.75,317.98,-5.74,318.52,1);
 for(const u of [-1.75,.79,3.27,5.8,8.25]){
  post(house,u,-8.38,floor+.11,317.99,.16);
  post(house,u,-7.84,314.80,floor+.02,.16);
 }
 beam(house(-1.96,317.85,-8.38),house(8.53,317.85,-8.38),.19,.15,0x855e42,'paint');
 for(const [u,w] of [[1.12,1.8],[3.27,1.85],[5.43,1.79],[7.55,1.43]])windows(house,u,-5.75,-1,floor+.59,w,1.52,Math.abs(Math.round(u*3)));
 box(house,-.88,-5.85,floor+.1,floor+2.18,1.05,.16,0xc5b497);
 box(house,-.88,-5.96,floor+.12,floor+2.09,.88,.07,0x6a7257);
 box(house,-.88,-6.01,floor+.96,floor+1.94,.65,.04,0x4b6462,'metal');
 box(house,-1.20,-6.046,floor+.91,floor+1.01,.037,.046,0xa69b79,'metal');
 for(let i=0;i<3;i++)landing(house,1.54,4.18,-9.94+i*.37,-9.57+i*.37,floor-.30+i*.135);
 for(const [a,b] of [[-1.75,1.48],[4.25,8.25]]){
  for(let u=a;u<=b+.01;u+=.80)post(house,u,-8.47,floor+.12,floor+.925,.075);
  beam(house(a,floor+.925,-8.47),house(b,floor+.925,-8.47),.095,.09,0x9e7752,'paint');
 }
 for(const u of [-.73,2.75,6.62])windows(house,u,4.98,1,floor+.70,1.77,1.31,Math.round(Math.abs(u)*3));
 const sideP=(u,y,v)=>house(v,y,-u);
 windows(sideP,-.36,8.56,1,floor+.66,2.02,1.30,2);
 // Open roof on the parking side, visible edge-on in the low oblique.
 roof(house,-6.98,-2.23,-5.16,317.80,2.36,318.46,4);
 for(const v of [-4.87,-1.41,2.03]){
  const [x,,z]=house(-6.57,0,v);post(house,-6.57,v,elevation(x,z)-.20,317.93+(v+4.87)*.09,.20);
 }
 beam(house(-6.58,317.71,-4.97),house(-6.58,318.32,2.13),.19,.19,0x6d624a,'paint');
 box(house,4.37,-1.83,320.15,320.86,.33,.37,0x50524a,'metal');
 box(house,4.37,-1.83,320.85,320.97,.47,.49,0x3c423d,'metal');
 record([house(4.13,320.97,-2.08),house(4.61,320.97,-2.08),house(4.61,320.97,-1.58),house(4.13,320.97,-1.58)]);
 tag('lakefront veranda and open parking canopy');
 // Upland building. Its service door is visible in the opposite oblique.
 // This east-west ridge is at right angles to the old generic rectangle.
 const gf=Math.max(elevation(-287.4,1767.9),315.0)+.10,edge=gf+2.86,peak=edge+1.77;
 wall(garage,-5.92,5.92,-4.28,4.28,gf,edge);
 gable(garage,-5.92,5.92,edge,edge,-4.28,4.28,.30,peak);
 roof(garage,-6.36,6.36,-4.58,edge-.035,.30,peak,3);
 roof(garage,-6.36,6.36,4.58,edge-.035,.30,peak,1);
 beam(garage(-6.43,peak+.04,.30),garage(6.43,peak+.04,.30),.165,.145,0x5a7c69,'metal');
 const end=(u,y,v)=>garage(v,y,-u);
 function overhead(p,center,z,w){
  box(p,center,z+.07,gf-.02,gf+2.61,w+.28,.13,0x755c43);
  box(p,center,z+.15,gf,gf+2.47,w,.09,0xd6d2bb);
  for(let i=0;i<5;i++){
   const lo=gf+.04+i*.476;
   box(p,center,z+.21,lo+.04,lo+.411,w-.16,.024,i===4?0xbebdae:0xc7c7b4);
   for(const dx of [-.375,-.125,.125,.375])box(p,center+dx*w,z+.232,lo+.11,lo+.35,w*.199,.014,i===4?0x6a7772:0xd9d6c0);
  }
  box(p,center,z+.18,gf+2.47,gf+2.61,w+.27,.22,0xc2ae8e);
 }
 overhead(end,-.12,5.94,4.24);
 windows(garage,-3.64,4.28,1,gf+.93,1.24,1.10,1);
 box(garage,3.62,4.34,gf-.01,gf+2.15,1.01,.10,0x795e43);
 box(garage,3.62,4.40,gf+.025,gf+2.02,.86,.06,0x8d7354);
 tag('independent service building with sectional door');
 // Seasonal narrow finger, separately visible in both summer surveys.
 // Its direction and reach are read from the USGS orthophoto. The large
 // pale object moored on the 2018 west side is deliberately not modeled.
 const dock=facade([-218.1,1711.95],[-211.3,1699.85]);
 const p=dock.p,shore=water+.71,float=water+.42;
 const n=74;
 for(let i=0;i<n;i++){
  const a=dock.L*i/n,b=dock.L*(i+1)/n-.014,ya=shore+(float-shore)*Math.min(a/4.5,1),yb=shore+(float-shore)*Math.min(b/4.5,1);
  const poly=[p(a,ya,-.50),p(b,yb,-.50),p(b,yb,.50),p(a,ya,.50)];
  face('paint',[0xb1a58b,0xaa9e85,0xa99c82,0xb5aa91][i%4],poly);record(poly);
 }
 for(const s of [-1,1]){
  beam(p(0,shore-.12,s*.45),p(4.5,float-.12,s*.45),.125,.22,0x807663);
  beam(p(4.5,float-.12,s*.45),p(dock.L,float-.12,s*.45),.13,.22,0x8e826a);
 }
 for(const u of [5.9,8.4,10.9,13.0])box(p,u,0,float-.52,float-.18,1.7,.82,0x454944);
 tag('registered seasonal finger and gangway');
 // Previously modeled public float retained on its independent mapped line.
 const pub=facade([-256.65,1674.8],[-248.55,1655.55]),deck=water+.58;
 for(let i=0;i<7;i++){const u=(i+.6)*pub.L/7;for(const s of [-1,1]){
  box(pub.p,u,s*.83,deck-.62,deck-.225,2.13,.57,0x383e3b);
  beam(pub.p(u-1.1,deck-.26,s*.8),pub.p(u+1.1,deck-.26,s*.8),.105,.12,0x777b71,'metal');
 }tag('paired public float pontoons');}
 state.height=(x,z)=>{
  if(x<-301||x>-207||z<1697||z>1778)return -Infinity;
  let max=-Infinity;
  for(const [a,b,c] of collision){
   const dx=x-a[0],dz=z-a[2],ux=b[0]-a[0],uz=b[2]-a[2],vx=c[0]-a[0],vz=c[2]-a[2],det=ux*vz-uz*vx;
   if(!det)continue;const s=(dx*vz-dz*vx)/det,t=(ux*dz-uz*dx)/det;
   if(s>=-.001&&t>=-.001&&s+t<=1.001)max=Math.max(max,a[1]+s*(b[1]-a[1])+t*(c[1]-a[1]));
  }return max;
 };
 previews.moosehead={mark:'Rockwood public landing',look:[-226.8,317.7,1722.3],eye:[-239.4,323.3,1745.7]};
};

models.surry=({T,world,scene,face,beam,box,tag,originals,elevation,group})=>{
 const data=window.KEENE_CITY;if(!data)return;const all=[{"marker":[2039.2,4585.7],"pieces":[{"edge":[[1980.5,4.881,4604.7],[1980.6,4.879,4609.2],[2004.513,4.986,4607.952],[2003.583,4.994,4581.936],[2002.3,4.989,4581.8],[1953.7,4.771,4584.4],[1954.3,4.769,4593.6],[1952.8,4.763,4593.6],[1953.22,4.761,4600.999],[1979.3,4.878,4599.4],[1979.963,4.878,4604.7]],"tri":[[[1980.5,4.881,4604.7],[1980.6,4.879,4609.2],[2004.513,4.986,4607.952]],[[2004.513,4.986,4607.952],[2003.583,4.994,4581.936],[2002.3,4.989,4581.8]],[[1979.3,4.878,4599.4],[1953.7,4.771,4584.4],[1954.3,4.769,4593.6]],[[1954.3,4.769,4593.6],[1952.8,4.763,4593.6],[1953.22,4.761,4600.999]],[[1979.3,4.878,4599.4],[1979.963,4.878,4604.7],[1980.5,4.881,4604.7]],[[1979.3,4.878,4599.4],[2004.513,4.986,4607.952],[2002.3,4.989,4581.8]],[[1979.3,4.878,4599.4],[1954.3,4.769,4593.6],[1953.22,4.761,4600.999]],[[2004.513,4.986,4607.952],[1979.3,4.878,4599.4],[1980.5,4.881,4604.7]],[[1953.7,4.771,4584.4],[1979.3,4.878,4599.4],[2002.3,4.989,4581.8]]],"plane":[0.004457,-0.000469,4.859699]},{"edge":[[1953.3,4.285,4602.4],[1954.8,4.255,4602.3],[1956.3,4.115,4613.2],[1976.2,3.739,4610.3],[1974.9,3.857,4601.2],[1978.0,3.794,4601.2],[1978.1,3.757,4604.7],[1979.963,3.719,4604.7],[1979.3,3.785,4599.4],[1953.22,4.3,4600.999]],"tri":[[[1974.9,3.857,4601.2],[1956.3,4.115,4613.2],[1976.2,3.739,4610.3]],[[1978.0,3.794,4601.2],[1978.1,3.757,4604.7],[1979.963,3.719,4604.7]],[[1954.8,4.255,4602.3],[1953.22,4.3,4600.999],[1953.3,4.285,4602.4]],[[1956.3,4.115,4613.2],[1974.9,3.857,4601.2],[1954.8,4.255,4602.3]],[[1978.0,3.794,4601.2],[1979.963,3.719,4604.7],[1979.3,3.785,4599.4]],[[1974.9,3.857,4601.2],[1953.22,4.3,4600.999],[1954.8,4.255,4602.3]],[[1974.9,3.857,4601.2],[1978.0,3.794,4601.2],[1979.3,3.785,4599.4]],[[1953.22,4.3,4600.999],[1974.9,3.857,4601.2],[1979.3,3.785,4599.4]]],"plane":[-0.020362,-0.010038,4.470573]},{"edge":[[2015.1,3.901,4607.4],[2014.9,3.731,4594.1],[2039.7,3.851,4593.7],[2039.2,3.747,4585.7],[2003.583,3.52,4581.936],[2004.513,3.855,4607.952]],"tri":[[[2014.9,3.731,4594.1],[2039.7,3.851,4593.7],[2039.2,3.747,4585.7]],[[2014.9,3.731,4594.1],[2004.513,3.855,4607.952],[2015.1,3.901,4607.4]],[[2014.9,3.731,4594.1],[2039.2,3.747,4585.7],[2003.583,3.52,4581.936]],[[2004.513,3.855,4607.952],[2014.9,3.731,4594.1],[2003.583,3.52,4581.936]]],"plane":[0.00505,0.0127,2.944398]}],"units":[[2000.444,4583.21,0.923,-0.384,0.429,0.359,0.345,4.98,[183,183,183]],[1988.444,4585.556,0.043,-0.999,0.521,0.371,0.351,4.925,[160,181,183]],[1995.895,4585.641,0.221,-0.975,0.66,0.497,0.409,4.958,[183,183,183]],[1975.019,4586.468,0.062,-0.998,0.673,0.458,0.391,4.865,[182,183,183]],[1971.798,4586.946,0.994,0.112,0.836,0.612,0.462,4.85,[165,183,183]],[1977.482,4588.18,0.096,-0.995,0.624,0.535,0.426,4.875,[146,168,179]],[2000.179,4588.447,0.836,-0.549,1.271,1.02,0.649,4.976,[183,183,183]],[1975.063,4588.497,0.196,-0.981,0.771,0.403,0.366,4.864,[183,183,183]],[1986.268,4589.104,0.995,-0.098,0.617,0.475,0.398,4.914,[183,183,183]],[1993.73,4589.448,0.902,-0.432,0.969,0.733,0.517,4.947,[183,183,183]],[1959.523,4590.349,0.361,-0.933,0.954,0.868,0.579,4.794,[183,183,183]],[1988.155,4590.449,0.864,-0.504,0.567,0.475,0.399,4.922,[160,183,183]],[1999.407,4591.113,0.837,-0.548,1.27,1.06,0.668,4.971,[183,183,183]],[2001.715,4594.979,0.976,0.22,0.879,0.846,0.837,4.98,[183,183,183]],[1975.352,4595.897,0.502,0.865,0.643,0.578,0.446,4.862,[183,183,183]],[1967.583,4596.441,0.107,-0.994,0.603,0.396,0.362,4.827,[183,183,183]],[1961.391,4597.282,0.338,-0.941,0.802,0.63,0.47,4.799,[173,183,183]],[1992.089,4597.485,0.17,-0.986,0.794,0.633,0.471,4.936,[163,183,183]],[1996.606,4597.434,0.134,-0.991,0.69,0.477,0.399,4.956,[166,183,183]],[2003.907,4597.717,0.036,-0.999,0.82,0.381,0.384,4.988,[183,183,183]],[1996.628,4598.692,1.0,0.008,0.741,0.444,0.384,4.956,[183,183,183]],[1959.305,4599.255,0.664,0.748,0.495,0.24,0.29,4.789,[132,149,156]],[1988.963,4600.173,0.975,0.222,0.497,0.497,0.409,4.921,[163,182,183]],[1993.256,4600.386,0.48,-0.877,0.706,0.472,0.397,4.94,[183,183,183]],[2000.939,4602.459,0.343,0.939,0.636,0.45,0.387,4.973,[183,183,183]],[1983.712,4604.244,0.052,-0.999,0.593,0.447,0.386,4.895,[183,183,183]],[1979.591,4601.917,0.004,-1.0,1.417,0.815,0.555,3.754,[183,183,183]],[1964.552,4602.256,0.707,0.707,0.489,0.436,0.466,4.057,[183,183,183]],[1964.364,4605.071,0.71,0.704,0.755,0.543,0.43,4.033,[142,160,167]],[1969.249,4606.421,0.094,-0.996,0.527,0.385,0.357,3.919,[181,183,183]],[1968.382,4607.399,0.114,0.993,0.613,0.463,0.393,3.927,[183,183,183]],[1962.596,4609.563,0.981,0.194,1.226,0.975,0.629,4.023,[183,183,183]],[1959.58,4610.01,0.981,0.196,1.213,0.977,0.63,4.08,[183,183,183]],[2023.263,4589.922,1.0,-0.027,0.517,0.219,0.299,3.72,[146,153,159]],[2009.784,4598.533,0.357,0.934,0.91,0.84,0.566,3.762,[155,170,176]],[2008.186,4602.58,0.184,-0.983,0.461,0.448,0.386,3.805,[164,183,183]],[2011.34,4603.483,0.743,-0.669,1.231,1.013,0.646,3.832,[183,183,183]]]},{"marker":[2005.6,4521.6],"pieces":[{"edge":[[2001.8,9.736,4496.7],[1942.6,9.47,4505.6],[1946.29,9.386,4530.074],[2005.541,9.652,4521.214]],"tri":[[[2001.8,9.736,4496.7],[1942.6,9.47,4505.6],[1946.29,9.386,4530.074]],[[1946.29,9.386,4530.074],[2005.541,9.652,4521.214],[2001.8,9.736,4496.7]]],"plane":[0.003896,-0.004025,9.397752]},{"edge":[[1946.4,10.903,4530.8],[1951.2,10.96,4530.1],[1951.6,11.006,4533.2],[1945.6,10.935,4534.1],[1949.2,11.295,4557.7],[1980.2,11.662,4553.0],[1976.1,11.252,4526.1],[2005.6,11.601,4521.6],[2005.541,11.595,4521.214],[1946.29,10.891,4530.074]],"tri":[[[1951.6,11.006,4533.2],[1945.6,10.935,4534.1],[1949.2,11.295,4557.7]],[[1951.6,11.006,4533.2],[1980.2,11.662,4553.0],[1976.1,11.252,4526.1]],[[1976.1,11.252,4526.1],[2005.6,11.601,4521.6],[2005.541,11.595,4521.214]],[[1951.2,10.96,4530.1],[1946.29,10.891,4530.074],[1946.4,10.903,4530.8]],[[1980.2,11.662,4553.0],[1951.6,11.006,4533.2],[1949.2,11.295,4557.7]],[[1946.29,10.891,4530.074],[1976.1,11.252,4526.1],[2005.541,11.595,4521.214]],[[1951.2,10.96,4530.1],[1951.6,11.006,4533.2],[1976.1,11.252,4526.1]],[[1946.29,10.891,4530.074],[1951.2,10.96,4530.1],[1976.1,11.252,4526.1]]],"plane":[0.013839,0.013139,11.481393]}],"units":[[1983.144,4505.498,0.089,-0.996,1.193,1.01,0.644,9.628,[183,183,183]],[1947.118,4508.143,0.127,0.992,0.958,0.298,0.317,9.477,[131,146,151]],[1995.713,4508.689,0.951,-0.308,0.611,0.422,0.374,9.664,[183,183,183]],[1994.58,4510.69,0.953,-0.303,0.562,0.445,0.385,9.652,[166,183,183]],[1992.248,4511.214,0.858,-0.513,0.4,0.361,0.346,9.641,[153,168,175]],[1994.678,4511.736,0.982,0.188,0.462,0.402,0.365,9.648,[173,183,183]],[1977.201,4513.494,0.983,-0.181,0.871,0.576,0.445,9.573,[183,183,183]],[1984.41,4515.638,0.037,-0.999,1.581,0.998,0.639,9.592,[183,183,183]],[1991.145,4516.839,0.012,1.0,1.413,0.814,0.555,9.614,[165,175,174]],[1976.156,4519.437,0.437,-0.9,2.24,1.835,1.024,9.545,[181,183,183]],[1953.927,4520.159,0.769,-0.639,0.699,0.497,0.409,9.455,[183,183,183]],[1957.124,4520.252,0.707,-0.707,0.436,0.383,0.356,9.467,[183,183,183]],[1960.996,4521.765,0.429,-0.903,2.239,1.797,1.007,9.476,[179,183,183]],[1985.224,4521.207,0.25,-0.968,1.305,0.977,0.629,9.573,[183,183,183]],[1958.512,4520.942,0.291,0.957,0.611,0.352,0.776,9.47,[159,177,179]],[1964.754,4520.759,0.99,-0.143,0.521,0.341,0.337,9.495,[171,183,183]],[1954.01,4521.49,0.937,-0.349,0.521,0.477,0.399,9.45,[174,183,183]],[1954.285,4523.046,0.593,-0.805,0.71,0.59,0.451,9.445,[170,183,183]],[1956.265,4522.932,0.974,-0.227,0.662,0.533,0.425,9.453,[183,183,183]],[1964.561,4523.757,0.978,-0.21,1.658,0.474,0.398,9.482,[183,183,183]],[1967.516,4527.867,1.0,-0.0,0.29,0.29,0.5,11.156,[174,182,183]],[1967.549,4530.689,0.965,-0.262,0.486,0.466,0.395,11.194,[183,183,183]],[1959.791,4537.053,0.996,-0.087,0.67,0.445,0.385,11.17,[183,183,183]],[1958.954,4541.027,0.983,-0.186,0.623,0.521,0.42,11.211,[183,183,183]],[1976.16,4541.506,0.997,-0.073,1.262,0.808,0.552,11.455,[183,183,183]],[1963.997,4541.606,0.996,-0.093,1.174,0.751,0.526,11.288,[162,177,182]],[1969.094,4544.634,0.155,-0.988,1.208,0.869,0.58,11.398,[183,183,183]],[1977.48,4544.241,0.075,0.997,0.744,0.375,0.353,11.509,[183,183,183]],[1977.796,4546.024,0.1,0.995,0.588,0.341,0.337,11.537,[177,168,168]]]}];
 const within=(x,z,ring)=>{let on=false;for(let j=0,k=ring.length-1;j<ring.length;k=j++){
  const [a,b]=ring[j],[c,d]=ring[k],dx=c-a,dz=d-b,L=dx*dx+dz*dz,t=L?Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/L)):0;
  if(Math.hypot(x-a-t*dx,z-b-t*dz)<.08)return true;if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)on=!on;
 }return on;};
 const records=[];
 for(const record of all){const row=data.buildings.find(item=>item[0][0].join(',')===record.marker.join(','));if(!row)continue;
  const ring=row[0],cx=ring.reduce((s,p)=>s+p[0]/ring.length,0),cz=ring.reduce((s,p)=>s+p[1]/ring.length,0);
  const base=elevation(cx,cz);const feel=Math.abs(Math.sin(cx*19.3+cz*53.1)*4798)%1;records.push({ring,base,measured:row[1],record,old:[row[1],row[1]+.58,row[1]+.63+feel*.51,row[1]+2.04+feel*.52].map(x=>base+x)});const at=p=>[p[0],p[1]+base,p[2]],uv=p=>[(p[0]-1930)/116,1-(p[2]-4480)/140];
  for(const piece of record.pieces){for(const tri of piece.tri){const q=tri.map(at);face('membrane',0xf7f6ed,q,q.map(uv));}const r=piece.edge.map(at);
   for(let i=0;i<r.length;i++){const a=r[i],b=r[(i+1)%r.length],c=[b[0],b[1]+.14,b[2]],d=[a[0],a[1]+.14,a[2]];face('paint',0xa7a191,[[a[0],a[1]-1.60,a[2]],[b[0],b[1]-1.6,b[2]],c,d]);beam(d,c,.17,.075,0x96978f,'metal');}
   tag('surveyed planar decks');
  }
  for(const [x,z,dx,dz,l,w,rise,h,shade] of record.units){const f=(u,y,v)=>[x+u*dx-v*dz,y,z+u*dz+v*dx],lo=base+h,top=lo+.84*rise,
   color=shade[0]*65536+shade[1]*256+shade[2];
   // Recess the fan and the curb into the existing surveyed height.
   // On larger housings use two separate throats and folded flashings.
   const lip=Math.min(.085,(top-lo)*.16),skin=top-lip;
   box(f,0,0,lo-.03,lo+.08,l*2+.12,w*2+.12,0x34322f,'paint');
   box(f,0,0,lo+.08,skin,2*l,2*w,color,'paint');
   if(l>.575&&w>.50){
    const count=Math.max(2,Math.min(8,Math.floor((skin-lo)/.13)));
    for(const side of [-1,1]){
     for(let b=0;b<count;b++){
      const y=lo+.09+(b+.5)*(skin-lo-.09)/count;
      beam(f(-l*.80,y,side*(w+.014)),f(l*.80,y,side*(w+.014)),.043,.057,0x393c39,'paint');
     }
     box(f,0,side*(w-.03),skin,top,l*2,.065,0xb0aaa0,'metal');
    }
    const twin=l>w*1.55;
    for(const u of twin?[-l*.48,l*.48]:[l*.08]){
     const radius=Math.min(w*.84,l*(twin?.40:.76));
     const pt=(a,r,y)=>f(u+Math.cos(a)*radius*r,y,Math.sin(a)*radius*r);
     for(let j=0;j<16;j++){
      const a=j*Math.PI/8,b=(j+1)*Math.PI/8;
      face('paint',0x242828,[f(u,skin+.009,0),pt(a,1,skin+.009),pt(b,1,skin+.009)]);
      face('paint',0x54595a,[pt(a,1,skin),pt(b,1,skin),pt(b,.91,top),pt(a,.91,top)]);
      face('metal',0xb0aea7,[pt(a,.91,top),pt(b,.91,top),pt(b,.79,top),pt(a,.79,top)]);
     }
     for(let j=0;j<5;j++){
      const a=j*Math.PI*.4;
      face('paint',0x5a615d,[pt(a,.1,skin+.016),pt(a+.15,.80,skin+.021),
        pt(a+.79,.78,skin+.024),pt(a+.50,.16,skin+.021)]);
     }
     for(const a of [0,Math.PI*.5])beam(pt(a,.87,top),pt(a+Math.PI,.87,top),.031,.031,0x565458,'paint');
    }
   }else box(f,0,0,skin,top,l*2+.04,w*2+.04,0x838c8e,'metal');
   tag('survey-fitted rooftop components');
  }
 }
 // Remove only faces of the two native roof caps and their generic rooftop
 // fittings. Keep their native facades. Switching the review restores the
 // precise original geometry. The addition is static and each root is visited once.
 scene.traverse(m=>{if(!/^Keene (masonry|roofing|roofPhoto|streetPhoto|smooth|brick)$/.test(m.name)||!m.isMesh)return;
  const input=m.geometry,a=input.getAttribute('position'),idx=input.index,cnt=idx?idx.count:a.count,keep=[],I=i=>idx?idx.getX(i):i;let removed=0;
  for(let i=0;i<cnt;i+=3){const v=[I(i),I(i+1),I(i+2)],x=v.reduce((s,k)=>s+a.getX(k)/3,0),z=v.reduce((s,k)=>s+a.getZ(k)/3,0),min=Math.min(...v.map(k=>a.getY(k)));
   const r=x>=1930&&x<=2046&&z>=4480&&z<=4620?records.find(r=>within(x,z,r.ring)):null;
   if(r&&min>=r.base+(r.measured||4)-.25){removed++;continue;}keep.push(...v);
  }
  if(removed){const after=input.clone();after.setIndex(keep);originals.push({apply:on=>m.geometry=on?after:input,dispose:()=>after.dispose()});tag('replaced native roof triangles',removed);}
 });

 // A native building had a constant collision roof and generated equipment.
 // The replacement works on the same two footprint rings only. Leave trees
 // and other native obstacles in the shared clearance function in control.
 const previous=world.clearance;
 function clearance(x,z,altitude){
  const native=previous.call(world,x,z,altitude);
  if(!group.visible||x<1930||x>2046||z<4480||z>4620)return native;
  const owner=records.find(r=>within(x,z,r.ring));if(!owner)return native;
  let y=-Infinity;
  for(const part of owner.record.pieces){for(const [a,b,c] of part.tri){
   const ax=a[0]-c[0],az=a[2]-c[2],bx=b[0]-c[0],bz=b[2]-c[2],d=ax*bz-az*bx;
   if(Math.abs(d)<.00001)continue;
   const u=((x-c[0])*bz-(z-c[2])*bx)/d,v=(ax*(z-c[2])-az*(x-c[0]))/d;
   if(u>=-.0001&&v>=-.0001&&u+v<=1.0001)y=Math.max(y,owner.base+c[1]+u*(a[1]-c[1])+v*(b[1]-c[1]));
  }}
  if(!Number.isFinite(y))return native;
  for(const [X,Z,dx,dz,l,w,rise,h] of owner.record.units){
   const du=(x-X)*dx+(z-Z)*dz,dv=-(x-X)*dz+(z-Z)*dx;
   if(Math.abs(du)<=l+.06&&Math.abs(dv)<=w+.06)y=Math.max(y,owner.base+h+.84*rise+.025);
  }
  return owner.old.some(cap=>Math.abs(cap-native)<.03)?Math.max(elevation(x,z),y):Math.max(native,y);
 }
 world.clearance=clearance;
 originals.push({apply:()=>{},dispose:()=>{if(world.clearance===clearance)world.clearance=previous;}});
};

})();
