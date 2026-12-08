window.installChapel=function(THREE,world,scene){
 const x=2967.228, z=-806.797, yaw=-2.36422;
 const group=new THREE.Group();group.name='Yosemite Valley Chapel study';
 const mats=new Map(), slabs=new Map();
 const mat=(key)=>{if(!mats.has(key))mats.set(key,new THREE.MeshStandardMaterial({color:key,roughness:.92,side:THREE.DoubleSide}));return mats.get(key);};
 let seed=54560;
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const tex=(paint)=>{
   const can=document.createElement('canvas');can.width=512;can.height=512;
   const c=can.getContext('2d');paint(c);
   const t=new THREE.CanvasTexture(can);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;
   if(THREE.SRGBColorSpace)t.colorSpace=THREE.SRGBColorSpace;
   return t;
 };
 const shingles=tex(c=>{
   c.fillStyle='#6d6966';c.fillRect(0,0,512,512);
   for(let j=0;j<24;j++){let xx=-(j%2)*12;while(xx<512){const ww=18+Math.floor(random()*11),v=146+Math.floor(random()*50);
     c.fillStyle='rgb('+v+','+(v-3)+','+(v-6)+')';c.fillRect(xx+1,j*21.333,ww-1,20.5);
     for(let i=0;i<ww;i+=2){const q=v-Math.floor(random()*30);c.fillStyle='rgba('+q+','+q+','+q+',.58)';c.fillRect(xx+i,j*21.333,1,19);}
     xx+=ww;
   }}
 });
 const stones=tex(c=>{c.fillStyle='#8c8275';c.fillRect(0,0,512,512);
   for(let row=0;row<12;row++){let xx=-Math.floor(random()*45);while(xx<512){const w=40+random()*74,v=125+Math.floor(random()*63), yy=row*42.67;
     c.fillStyle='rgb('+v+','+(v-6)+','+(v-14)+')';c.beginPath();c.moveTo(xx+3,yy+7);c.lineTo(xx+w*.65,yy+2);c.lineTo(xx+w-3,yy+6);c.lineTo(xx+w-1,yy+32);c.lineTo(xx+w*.78,yy+39);c.lineTo(xx+4,yy+37);c.closePath();c.fill();xx+=w;
   }}
 });
 const vec=(...a)=>new THREE.Vector3(...a);
 const box=(p,s,color,q)=>{
   const m=new THREE.Matrix4().compose(vec(...p),q||new THREE.Quaternion(),vec(...s));
   if(!slabs.has(color))slabs.set(color,[]);slabs.get(color).push(m);
 };
 const beam=(a,b,w,d,c)=>{a=vec(...a);b=vec(...b);const v=b.clone().sub(a);box(a.clone().lerp(b,.5).toArray(),[w,v.length(),d],c,new THREE.Quaternion().setFromUnitVectors(vec(0,1,0),v.normalize()));};
 const surface=(pts,c)=>{
   const geo=new THREE.BufferGeometry();
   const pos=[...pts[0],...pts[1],...pts[2],...(pts.length===4?[...pts[0],...pts[2],...pts[3]]:[])];
   geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
   if(c===roof){const uv=[];const wide=Math.abs(pts[0][2]-pts[2][2])>1&&pts[0][0]!==pts[1][0];
     for(let i=0;i<pos.length;i+=3)uv.push((wide?pos[i+2]:pos[i]+pos[i+2])*.28,pos[i+1]*.38);
     geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));}
   geo.computeVertexNormals();
   const mesh=new THREE.Mesh(geo,mat(c));group.add(mesh);
 };
 const wine=0x95483a, trim=0xb97851, deep=0x6f392f, roof=0x53565c, ridge=0x66656a, glass=0x303937;
 mat(roof).color.setHex(0x878988);mat(roof).map=shingles;
 const gable=(w,a,b,e,peak)=>{
   box([0,(e+.86)/2,(a+b)/2],[w,e-.86,b-a],wine);
   for(const s of [-1,1]){
     const end=s===1?b:a;surface([[-w/2,e,end],[w/2,e,end],[0,peak,end]],wine);
     for(let i=-w/2+.2;i<w/2;i+=.245){const top=peak-(peak-e)*Math.abs(i)/(w/2)-.10;if(top>.91)box([i,(top+.9)/2,end+s*.025],[.033,top-.9,.048],0x814032);}
     for(const side of [-1,1])beam([0,peak+.13,end+s*.2],[side*(w/2+.23),e-.07,end+s*.2],.17,.15,trim);
   }
   for(const side of [-1,1]){
     const outer=w/2+.28;
     surface([[0,peak+.12,a-.26],[side*outer,e-.12,a-.26],[side*outer,e-.12,b+.26],[0,peak+.12,b+.26]],roof);
     for(let zz=a+.12;zz<b;zz+=.245)box([side*(w/2+.021),(e+.88)/2,zz],[.05,e-.88,.036],0x824337);

     for(const zz of [a+.08,b-.08])box([side*(w/2+.034),(e+.87)/2,zz],[.10,e-.87,.17],trim);
   }
   box([0,peak+.14,(a+b)/2],[.14,.15,b-a+.57],ridge);
 };
 const sideWindow=(s,zz)=>{
   const xx=s*4.009;
   box([xx,2.96,zz],[.14,1.93,.99],trim);box([xx+s*.079,2.97,zz],[.035,1.65,.77],glass);
   box([xx+s*.11,2.97,zz],[.038,1.68,.048],0x82523d);
   for(const yy of [2.68,3.23])box([xx+s*.11,yy,zz],[.035,.041,.79],trim);
   box([xx+s*.08,1.96,zz],[.19,.115,1.14],trim);
 };
 const masonry=0x938f87;mat(masonry).map=stones;
 box([0,.28,0],[8.22,1.21,19.1],masonry);
 for(const side of [-1,1]){for(let k=0;k<4;k++)box([side*2.75,.42,k*4.2-6.5],[2.5,.89,4.22],masonry);}
 gable(7.92,-5.5,9.73,4.9,9.35);
 gable(6.15,-9.5,-5.54,4.20,6.95);
 for(const side of [-1,1])for(const zz of [-3.65,-.55,2.55,5.65,8.05])sideWindow(side,zz);
 const front=9.73;
 for(const xx of [-2.56,2.56]){
   box([xx,3.06,front+.06],[.97,2.04,.13],trim);box([xx,3.07,front+.14],[.73,1.79,.06],glass);
   for(const yy of [2.73,3.39])box([xx,yy,front+.19],[.74,.052,.045],trim);
   box([xx,3.07,front+.19],[.043,1.8,.045],trim);
 }
 gable(3.16,front+.035,11.32,3.30,5.46);
 box([0,2.01,11.40],[1.82,2.32,.12],trim);box([0,2.02,11.48],[1.53,2.12,.06],0xad6947);
 box([0,2.02,11.52],[.036,2.12,.034],deep);
 for(let i=0;i<6;i++){const h=.15*(6-i);box([0,h/2,11.54+i*.31],[2.48,h,.32],i%2?0xab8269:0xbe9473);}
 for(const xx of [-1.26,1.26]){
   for(let i=0;i<3;i++){const zz=11.55+i*.75;const h=1.76-i*.37;box([xx,h/2,zz],[.135,h,.15],trim);}
   beam([xx,1.78,11.45],[xx,.99,13.15],.14,.14,trim);
 }
 // Square shingled belfry emerges through the nave roof, behind the entrance gable.
 const tz=6.42;
 const taper=(y0,y1,r0,r1,c)=>{for(let i=0;i<4;i++){const pts=[[-1,-1],[1,-1],[1,1],[-1,1]],a=pts[i],b=pts[(i+1)%4];surface([[r0*a[0],y0,tz+r0*a[1]],[r0*b[0],y0,tz+r0*b[1]],[r1*b[0],y1,tz+r1*b[1]],[r1*a[0],y1,tz+r1*a[1]]],c);}};
 taper(7.78,10.52,1.15,.68,roof);
 box([0,11.08,tz],[1.38,1.18,1.38],wine);
 for(const s of [-1,1]){
  box([0,11.13,tz+s*.706],[.94,.73,.046],deep);box([s*.706,11.13,tz],[.046,.73,.94],deep);
  for(let k=0;k<5;k++){box([0,10.84+.137*k,tz+s*.736],[.94,.055,.065],trim);box([s*.736,10.84+.137*k,tz],[.065,.055,.94],trim);}
 }
 for(const yy of [10.52,10.65,11.65,11.76])box([0,yy,tz],[1.53,.08,1.53],trim);
 taper(11.8,12.20,.84,.64,roof);taper(12.2,15.55,.64,.035,roof);box([0,15.68,tz],[.059,.29,.059],0x88684a);
 const solid=new THREE.BoxGeometry(1,1,1);
 for(const [color,items] of slabs){const mesh=new THREE.InstancedMesh(solid,mat(color),items.length);items.forEach((m,i)=>mesh.setMatrixAt(i,m));group.add(mesh);}
 const ground=world.height(x,z), yy=(a,b)=>world.height(x+Math.cos(yaw)*a+Math.sin(yaw)*b,z-Math.sin(yaw)*a+Math.cos(yaw)*b)-ground;
 // Ground-following soft contact under the walls and front stair. Alpha falls to zero at the perimeter.
 const contact=tex(c=>{const d=c.createImageData(512,512);
   for(let j=0;j<512;j++)for(let i=0;i<512;i++){const dx=Math.max(0,Math.abs((i/511-.5)*14)-3.85),dz=Math.max(0,Math.abs((j/511-.5)*27)-9.21);
     const alpha=.34*Math.exp(-.72*(dx*dx+dz*dz)); const k=(j*512+i)*4;d.data[k]=37;d.data[k+1]=27;d.data[k+2]=20;d.data[k+3]=Math.round(255*alpha);}
   c.putImageData(d,0,0);});
 const cover=new THREE.PlaneGeometry(14,27,14,27);cover.rotateX(-Math.PI/2);const pos=cover.attributes.position;
 for(let i=0;i<pos.count;i++)pos.setY(i,yy(pos.getX(i),pos.getZ(i))+.08);
 const shadow=new THREE.Mesh(cover,new THREE.MeshBasicMaterial({map:contact,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));group.add(shadow);
 const paving=tex(c=>{const data=c.createImageData(512,512);for(let k=0;k<data.data.length;k+=4){const g=185+random()*42;data.data[k]=g;data.data[k+1]=g-5;data.data[k+2]=g-12;data.data[k+3]=255;}c.putImageData(data,0,0);});
 const pp=[],uvv=[];const corner=(side,k)=>{const dx=side*1.05+.011*k*k,b=12.9+k;return [dx,yy(dx,b)+.10,b];};
 for(let k=0;k<13;k++)for(const [side,step] of [[-1,k],[1,k],[1,k+1],[-1,k],[1,k+1],[-1,k+1]]){pp.push(...corner(side,step));uvv.push(side*.72,step*.42);}
 const pathGeo=new THREE.BufferGeometry();pathGeo.setAttribute('position',new THREE.Float32BufferAttribute(pp,3));pathGeo.setAttribute('uv',new THREE.Float32BufferAttribute(uvv,2));pathGeo.computeVertexNormals();
 const walkway=new THREE.Mesh(pathGeo,new THREE.MeshStandardMaterial({map:paving,color:0x9f917e,roughness:1,side:THREE.DoubleSide}));group.add(walkway);
 group.rotation.y=yaw;group.position.set(x,ground,z);scene.add(group);
 function clearance(wx,wz){
   if(Math.abs(wx-x)>18||Math.abs(wz-z)>18)return -Infinity;
   const X=(wx-x)*Math.cos(yaw)-(wz-z)*Math.sin(yaw),Z=(wx-x)*Math.sin(yaw)+(wz-z)*Math.cos(yaw);
   let h=-Infinity;
   for(const [w,a,b,e,peak] of [[7.92,-5.5,9.73,4.9,9.35],[6.15,-9.5,-5.54,4.2,6.95],[3.16,9.75,11.32,3.30,5.46]]){
     if(Z>=a-.26&&Z<=b+.26&&Math.abs(X)<=w/2+.28)h=Math.max(h,peak+.12-(peak-e+.24)*Math.abs(X)/(w/2+.28));
   }
   const r=Math.max(Math.abs(X),Math.abs(Z-tz));
   if(r<=1.16)h=Math.max(h,r<.65?15.82-3.62*r/.65:10.7);
   return ground+h;
 }
 return {group,center:[x,group.position.y,z],yaw,clearance};
};
