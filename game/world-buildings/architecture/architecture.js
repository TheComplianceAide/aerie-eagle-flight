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
 const materials={photo:{map:'landmark-elevations.webp',roughness:.90},lunar:{roughness:.85},paint:{roughness:.84},wood:{map:'building-boards.webp',roughness:.91},metal:{roughness:.42,metalness:.38},stone:{map:'building-fieldstone.webp',roughness:.96},membrane:{map:'keene-surveyed-roofs.webp',roughness:.91},swisswood:{map:'berghotel-wood.webp',roughness:.88},flower:{roughness:.83},slate:{roughness:.91},station:{map:'egg-west-keeper.webp',roughness:.88},cabin:{map:'building-boards.webp',roughness:.85},log:{roughness:.95}};
 if(models[region])models[region]({T,scene,world,renderer,elevation,face,photo,beam,box,tag,facilities,originals,group,tex});
 let triangles=0;
 for(const [k,b] of buckets){const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(b.pos,3));geo.setAttribute('color',new T.Float32BufferAttribute(b.col,3));geo.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2));geo.computeVertexNormals();geo.computeBoundingSphere();
  const o={...materials[k],vertexColors:true,side:T.DoubleSide};if(o.map)o.map=tex(o.map);const mat=new T.MeshStandardMaterial(o);if(region==='acadia')eggSky(mat);const mesh=new T.Mesh(geo,mat);mesh.name=group.name+' · '+k;mesh.receiveShadow=true;group.add(mesh);triangles+=b.pos.length/9;
 }
 scene.add(group);architectureShadows(T,scene,world,group,facilities);let on=false;
 function setEnabled(v){on=!!v;group.visible=on;for(const x of originals)x.apply(on);}
 const stats={region,features:facilities,triangles,batches:group.children.length,preview:previews[region]||null};setEnabled(true);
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

models.swiss=({face,photo,beam,box,tag})=>{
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

models.dixville=({T,scene,face,photo,beam,box,tag})=>{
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

models.labrador=({T,scene,face,photo,beam,box,tag,originals,tex})=>{
 const house=scene.getObjectByName('Lakeside camp cabin');if(!house)return;
 house.updateWorldMatrix(true,false);const p=(x,y,z)=>new T.Vector3(x,y,z).applyMatrix4(house.matrixWorld).toArray();
 // The measured sheet roof on the archival cabin has longitudinal folds and
 // silver galvanized ends. Keep its photographed off-white overcast color.
 const rb=-2.98,rf=2.99,half=2.33,h=2.38,r=.73;
 for(const side of [-1,1])for(let i=0;i<13;i++){const z0=rb+i*.46,z1=Math.min(rf,z0+.46);if(z0>=rf)continue;
  const edges=[0,.060,.104,.355,.411,.46].map(x=>Math.min(z0+x,z1)),ds=[.010,.019,.008,.010,.019,.01];
  for(let j=1;j<edges.length;j++){const plane=(x,e,d)=>p(side*x,h+r*(1-x/half)+d,e);
   const A=plane(.04,edges[j-1],ds[j-1]),B=plane(half,edges[j-1],ds[j-1]),C=plane(half,edges[j],ds[j]),D=plane(.04,edges[j],ds[j]);
   face('metal',[0xc2c3b8,0xbec0b6,0xd3d1c4,0xc4c3b5,0xbbbdb3][j-1],[A,B,C,D]);
  }
  tag('three-dimensional galvanized roofing sheets');
 }
 for(const side of [-1,1]){for(let u=rb+.20;u<rf;u+=.57){beam(p(side*2.014,2.305,u),p(side*2.32,2.28,u),.082,.11,0x9a8d77,'wood');}beam(p(side*2.37,2.32,rb),p(side*2.37,2.32,rf),.084,.105,0xb7ae93);}
 // The print shows open grade below weather-stained vertical cladding, with
 // timber piers in shadow. Boards follow the side sheets in native coordinates.
 for(const side of [-1,1])for(let i=0;i<17;i++){const z=-2.72+i*.235;if(z>1.25)continue;const low=.002,hi=.65+.20*random(i,side);
  const x=side*2.045;face('paint',[0xc5c0a7,0xcdc9b3,0xc9c7b0,0xcecbb9][i%4],[p(x,low,z),p(x,low,z+.229),p(x,hi,z+.229),p(x,hi,z)]);
 }
 for(const x of [-1.85,0,1.86])for(const z of [-2.4,-.5,1.7]){box(p,x,z,-.43,-.16,.25,.24,0x6b5742,'wood');tag('footing timbers');}
 // Rebuild the peeled stair logs' weathered cut surfaces with end rings and
 // radial checks. Close widths align to the source model and are never doubled.
 for(let i=0;i<3;i++){const z=2.72+.22+i*.235,Y=-.134-i*.165,x=1.99-i*.09,R=.119+i*.007;
  for(const side of [-1,1]){const xx=side*(x+.008);for(let n=0;n<24;n++){const a=n/24*Math.PI*2,b=(n+1)/24*Math.PI*2,sp=(r,t)=>p(xx,Y+r*Math.sin(t),z+r*Math.cos(t));for(let j=1;j<=4;j++){const inner=(j-1)*R/4,outer=j*R/4;
   face('log',[0xaf9573,0xc6b294,0xb59b77,0x846f55][j-1],[sp(inner,a),sp(inner,b),sp(outer,b),sp(outer,a)]);}}tag('exposed peeled-timber ends');}}
 // A true contact shadow beneath the overhang shades the cabin's covered length.
 // The same stock deck still provides collision and reaches the landing.
 // The archival photograph records matte pale sheet cladding with a wrinkled
 // weathered lower seam. Apply sampled empty cladding to the native front
 // around the existing door and window, preserving both openings.
 for(const side of [-1,1]){
  for(let i=0;i<8;i++){const a=-2.74+i*4.02/8,b=-2.74+(i+1)*4.02/8,s=side*2.062;
   photo(4,[p(s,.34,a),p(s,.34,b),p(s,2.275,b),p(s,2.275,a)],i%2?0xe5ddcf:0xeae2d6,[.04,.18,.94,.99]);
   photo(5,[p(s,.008,a),p(s,.008,b),p(s,.34,b),p(s,.34,a)],0xd4c9af,[.1,.0,.91,.65]);
  }
  tag('photographed full-side cladding');
 }
 const z=1.296,parts=[[-2.035,-.25,.03,2.25],[-.25,.70,2.12,2.26],[.70,2.035,.02,.78],[.70,2.035,1.83,2.26]];
 // On the rear wall the porch casts a shadow over the whole building front,
 // while the open-out porch posts, rafters and fascias catch the overcast sky.
 // Fit individual panels strictly outside the original window and door holes.
 const frontMesh=house.getObjectByName('Cabin siding'),front=frontMesh?.geometry?.getAttribute('position'),uv=frontMesh?.geometry?.getAttribute('uv');
 if(front){for(let i=0;i<front.count;i+=3){const a=[i,i+1,i+2].map(n=>[front.getX(n),front.getY(n),front.getZ(n)]);if(a.some(v=>Math.abs(v[2]-1.27)>.022))continue;
   const q=a.map(v=>p(v[0],v[1],1.296));if(Math.abs(cross(sub(q[1],q[0]),sub(q[2],q[0]))[1])>1)continue;
   const coords=a.map(v=>[(0+(8+495*Math.max(0,Math.min(1,(v[0]+2.07)/4.14))))/2048,1-(256+8+239*(1-Math.min(1,Math.max(0,v[1]/2.30))))/768]);face('photo',0x9d998e,q,coords);
  }tag('archival porch-wall surfaces');}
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
 for(const side of [-1,1]){const v=side*1.957;photo(4,[p(v,.025,-4.255),p(v,.025,-2.74),p(v,2.08,-2.74),p(v,1.81,-4.255)],0xd5d0c0);
  for(const z of [-4.25,-3.70,-3.17,-2.76])beam(p(side*1.975,.03,z),p(side*1.975,pitch(z)-.15,z),.023,.029,0xc9c9b9);}
 photo(4,[p(-1.94,0,-4.275),p(1.94,0,-4.275),p(1.94,1.80,-4.275),p(-1.94,1.80,-4.275)],0xd3cfc2);
 tag('fitted lean-to roofs');
 // The three split lengths on the family print are worn bare spruce. Sample
 // only the logs and the sandy clearing; no people or portraits are used.
 const atlas=tex('landmark-elevations.webp');
 function sampleMaterial(mesh,kind){if(!mesh)return;const old=mesh.material,mat=old.clone();
  mat.onBeforeCompile=s=>{
    s.uniforms.campPrint={value:atlas};
    s.vertexShader='varying vec3 campLocal;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncampLocal=position;');
    const cf=s.fragmentShader;
    const header='uniform sampler2D campPrint;varying vec3 campLocal;\n';
    const light=kind==='ground'?`
     float fade=1.-smoothstep(4.,12.,length(vec2(campLocal.x,campLocal.z-3.1)));
     float direct=.40+.60*smoothstep(-.10,3.1,campLocal.z+.07*campLocal.x);
     float under=(1.-smoothstep(1.70,2.43,abs(campLocal.x)))*(1.-smoothstep(2.64,3.12,campLocal.z));
     float stepAO=.20*(1.-smoothstep(.12,.82,length(vec2(max(0.,abs(campLocal.x)-1.66),campLocal.z-3.38))));
     vec2 uv=vec2(.5+campLocal.x/9.5,(campLocal.z+3.80)/11.2);
     uv=1.-abs(mod(uv,2.)-1.);
     vec3 soil=texture2D(campPrint,vec2((1544.+495.*uv.x)/2048.,1.-(520.+239.*(1.-uv.y))/768.)).rgb;
     diffuseColor.rgb=mix(diffuseColor.rgb,soil*(.76+.18*direct)*(1.-.60*under-stepAO),.70*fade);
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
  };mat.customProgramCacheKey=()=> 'labrador-print-v4-'+kind;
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
  geo.computeVertexNormals();geo.computeBoundingSphere();originals.push({apply:on=>m.geometry=on?geo:old,dispose:()=>geo.dispose()});
 }
 tag('photographed peeled-log stair courses',3);tag('photo-registered camp clearing');tag('raised deck underframe');
};

models.moosehead=({scene,world,elevation,face,beam,box,tag})=>{
 const footprints=[[[ -219.0,1727.7],[-215.6,1717.0],[-229.0,1712.7],[-232.4,1723.4]],[[-277.1,1763.1],[-287.4,1760.2],[-290.7,1771.8],[-280.4,1774.7]]];
 const datum=world.waterLevel??312.23;
 for(const b of footprints){
  const center=[0,1].map(j=>b.reduce((s,p)=>s+p[j]/4,0));const [x,z]=center;
  const len=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);const j=len(b[0],b[1])>=len(b[0],b[3])?1:3,l=len(b[0],b[j]),w=len(b[0],b[4-j]);
  const dx=(b[j][0]-b[0][0])/l,dz=(b[j][1]-b[0][1])/l, p=(u,y,v)=>[x+dx*u-dz*v,y,z+dz*u+dx*v];
  const rand=Math.abs(Math.sin(x*19.3+z*53.1)*4798)%1,base=Math.max(datum+.18,...b.map(([xx,zz])=>elevation(xx,zz)));
  let eave=base+3.1+rand*1.5-.1,peak=eave+.16+Math.min(4.2,w*(.17+.12*rand)),L=l/2+.385,W=w/2+.335;
  // Collect the stock visible roof binding in case the native systematic
  // fitting differs from the footprint's original box height.
  for(const name of ['Lakeside roof','Lakeside metal','Lake survey · shingles']){const m=scene.getObjectByName(name);if(!m)continue;const a=m.geometry.getAttribute('position'),ys=[];
   for(let k=0;k<a.count;k++){const px=a.getX(k)-x,pz=a.getZ(k)-z,u=px*dx+pz*dz,v=-px*dz+pz*dx;if(Math.abs(u)<L+.20&&Math.abs(v)<W+.20&&a.getY(k)>base+1.3)ys.push(a.getY(k));}
   if(ys.length>=6){eave=Math.min(...ys);peak=Math.max(...ys);break;}
  }
  for(let s of [-1,1]){const panels=Math.ceil(2*L/.425);
   for(let k=0;k<panels;k++){const a=-L+2*L*k/panels,b=-L+2*L*(k+1)/panels,shade=[0x415f59,0x476861,0x395d54,0x43665e,0x48655d][k%5];
    face('metal',shade,[p(a,eave+.032,s*W),p(b,eave+.032,s*W),p(b,peak+.032,0),p(a,peak+.032,0)]);
    const outer=p(a,eave+.053,s*W),inner=p(a,peak+.074,0);beam(outer,inner,.045,.064,0x4e7069,'metal');tag('standing-seam roof pans');
   }beam(p(-L,eave+.01,s*W),p(L,eave+.01,s*W),.16,.16,0x45605c,'metal');
  }
  beam(p(-L-.045,peak+.078,0),p(L+.045,peak+.078,0),.21,.15,0x4d7166,'metal');tag('registered harbor roofs');
 }
 // The 2022 photo shows the continuous waterside landing from the paved
 // turnaround. Small parts beneath the existing deck read as an actual float.
 const f=facade([-256.65,1674.8],[-248.55,1655.55]),deck=datum+.58;
 for(let i=0;i<7;i++){const u=(i+.6)*f.L/7;
  for(const s of [-1,1]){box(f.p,u,s*.83,deck-.62,deck-.225,2.13,.57,0x383e3b);beam(f.p(u-1.10,deck-.26,s*.80),f.p(u+1.10,deck-.26,s*.80),.105,.12,0x777b71,'metal');}
  tag('paired float pontoons');
 }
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
   color=shade[0]*65536+shade[1]*256+shade[2];box(f,0,0,lo-.03,lo+.10,l*2+.12,w*2+.12,0x646660,'metal');box(f,0,0,lo+.10,top,2*l,2*w,color,'metal');
   if(l>.575&&w>.50){const count=Math.max(2,Math.min(7,Math.floor((top-lo)/.11)));
    for(let b=0;b<count;b++){const y=lo+.11+b*(top-lo-.13)/count;beam(f(-l*.70,y,w+.014),f(l*.70,y,w+.014),.038,.036,0x555f60,'metal');}
    const center=f(l*.20,top+.01,0),radius=Math.min(w*.62,l*.40);
    for(let j=0;j<12;j++){const a=j*Math.PI/6,b=(j+1)*Math.PI/6;face('metal',0x545e61,[center,f(l*.20+Math.cos(a)*radius,top+.018,Math.sin(a)*radius),f(l*.20+Math.cos(b)*radius,top+.018,Math.sin(b)*radius)]);}
   }tag('survey-fitted rooftop components');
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
