/* The 1936 CCC Skaters Cabin and neighboring vault at Mendenhall Lake. Survey and sources in SOURCES.md. */
window.installSkatersCabin=async function installSkatersCabin(T,scene,world,renderer,base='world-buildings/skaters/'){
  if(world.region!=='alaska')return null;
  const source=n=>window.aerieAssetURL?.(base+n)||base+n;
  const loader=new T.TextureLoader();
  const [data,groundTexture,stoneTexture,shakeTexture,gravelTexture]=await Promise.all([
    fetch(source('skaters-survey.json')).then(r=>{if(!r.ok)throw Error('Skaters Cabin survey '+r.status);return r.json();}),
    ...['shore-ground.webp','skaters-stone.webp','skaters-shakes.webp','skaters-gravel.webp'].map(n=>loader.loadAsync(source(n)))
  ]);
  for(const t of [groundTexture,stoneTexture,shakeTexture,gravelTexture]){t.colorSpace=T.SRGBColorSpace;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());}
  stoneTexture.wrapS=stoneTexture.wrapT=shakeTexture.wrapS=shakeTexture.wrapT=gravelTexture.wrapS=gravelTexture.wrapT=T.RepeatWrapping;
  const root=new T.Group();root.name='Mendenhall · Skaters Cabin and accessible shore';const [left,north,right,south]=data.bounds;
  const lake=scene.getObjectByName('Lake surface')?.position.y??world.waterLevel??0,step=data.step,grid=data.ground,n=data.width;
  const materials=[],owned=[groundTexture,stoneTexture,shakeTexture,gravelTexture],surfaces=new Map(),heightFaces=[];
  const material=(o={})=>{const m=new T.MeshStandardMaterial({roughness:.93,side:T.DoubleSide,vertexColors:true,...o});materials.push(m);return m;};
  const stone=material({map:stoneTexture,bumpMap:stoneTexture,bumpScale:.052}),roof=material({map:shakeTexture,bumpMap:shakeTexture,bumpScale:.031}),wood=material(),metal=material({metalness:.21,roughness:.56}),glass=material({roughness:.26,metalness:.13}),tar=material();
  function elevation(x,z){
    if(x<left||x>right||z<north||z>south)return -Infinity;
    const i=Math.min(n-2,Math.floor((x-left)/step)),j=Math.min(data.height-2,Math.floor((z-north)/step)),tx=(x-left)/step-i,tz=(z-north)/step-j,off=j*n+i;
    const measured=lake+(.01*((grid[off]*(1-tx)+grid[off+1]*tx)*(1-tz)+(grid[off+n]*(1-tx)+grid[off+n+1]*tx)*tz));
    const margin=Math.min(x-left,right-x,z-north,south-z),q=Math.max(0,Math.min(1,margin/13)),f=q*q*(3-2*q);
    const native=world.elevation(x,z);
    return native-.10+(measured-native+.10)*f;
  }
  // Retain the stock lake pass. The submerged part of the sampled shoreline merges beneath that surface.
  const pos=[],uv=[],idx=[];const w=Math.round(right-left)+1,h=Math.round(south-north)+1;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=left+i,z=north+j;pos.push(x,elevation(x,z),z);uv.push(i/(w-1),1-j/(h-1));
    if(i+1<w&&j+1<h){const a=j*w+i;idx.push(a,a+w,a+1,a+1,a+w,a+w+1);}
  }
  const bankGeom=new T.BufferGeometry();bankGeom.setAttribute('position',new T.Float32BufferAttribute(pos,3));bankGeom.setAttribute('uv',new T.Float32BufferAttribute(uv,2));bankGeom.setIndex(idx);bankGeom.computeVertexNormals();
  const bankMat=material({map:groundTexture,vertexColors:false,roughness:1,color:0xd1d0bc});bankMat.onBeforeCompile=shader=>{
    shader.uniforms.skatersGrit={value:gravelTexture};shader.vertexShader='varying vec2 skatersXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nskatersXZ=position.xz;');
    shader.fragmentShader='varying vec2 skatersXZ; uniform sampler2D skatersGrit;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      vec3 grit=texture2D(skatersGrit,skatersXZ*.33).rgb;float lum=dot(grit,vec3(.25,.56,.19));
      diffuseColor.rgb*=.82+1.30*lum;
    `);};
  const bank=new T.Mesh(bankGeom,bankMat);bank.name='Skaters Cabin · colorized lidar shoreline';root.add(bank);
  const color=new T.Color(),random=k=>{const s=Math.sin(k*122.17+13.48)*42837.19;return s-Math.floor(s);};
  function face(m,points,tint,mapping,solid=false){
    let b=surfaces.get(m);if(!b){b={p:[],u:[],c:[]};surfaces.set(m,b);}color.setHex(tint);
    const order=points.length===3?[0,1,2]:[0,1,2,0,2,3];for(const k of order){const p=points[k];b.p.push(...p);b.c.push(color.r,color.g,color.b);b.u.push(...(mapping?.[k]||[0,0]));}
    if(solid)for(let k=0;k<order.length;k+=3)heightFaces.push(order.slice(k,k+3).map(i=>points[i]));
  }
  function beam(a,b,width,depth,tint,m=wood){
    const A=new T.Vector3(...a),B=new T.Vector3(...b),d=B.clone().sub(A),len=d.length();if(len<.001)return;d.normalize();
    const u=d.clone().cross(Math.abs(d.y)>.98?new T.Vector3(1,0,0):new T.Vector3(0,1,0)).normalize().multiplyScalar(width/2),v=d.clone().cross(u).normalize().multiplyScalar(depth/2);
    const ends=P=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([j,k])=>P.clone().addScaledVector(u,j).addScaledVector(v,k).toArray()),p=[...ends(A),...ends(B)];
    for(const q of [[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7],[4,5,6,7]])face(m,q.map(i=>p[i]),tint,[[0,0],[1,0],[1,len*.5],[0,len*.5]]);
  }
  function makeBuilding(spec){
    const [cx,cz]=spec.center,[ux,uz]=spec.axis,vx=-uz,vz=ux,[s0,s1]=spec.span,cr=spec.cross,rh=spec.profile.map(v=>v+lake),floor=lake+spec.base+.075;
    const P=(s,v,y)=>[cx+s*ux+v*vx,y,cz+s*uz+v*vz];
    function surface(m,coords,tint,map,solid=false){face(m,coords.map(([s,v,y])=>P(s,v,y)),tint,map,solid);}
    function wall(sA,vA,sB,vB,lo,hi,tint,m=stone){
      if(hi-lo<.004)return;const len=Math.hypot(sB-sA,vB-vA);surface(m,[[sA,vA,lo],[sB,vB,lo],[sB,vB,hi],[sA,vA,hi]],tint,[[0,0],[len/3.65,0],[len/3.65,(hi-lo)/3.5],[0,(hi-lo)/3.5]]);
    }
    function prism(sa,va,sb,vb,y0,y1,m,tint){
      wall(sa,va,sb,va,y0,y1,tint,m);wall(sb,va,sb,vb,y0,y1,tint,m);wall(sb,vb,sa,vb,y0,y1,tint,m);wall(sa,vb,sa,va,y0,y1,tint,m);
      surface(m,[[sa,va,y1],[sb,va,y1],[sb,vb,y1],[sa,vb,y1]],tint,[[0,0],[(sb-sa)/3,0],[(sb-sa)/3,(vb-va)/3],[0,(vb-va)/3]],true);
    }
    function member(a,b,w,d,tint,m=wood){beam(P(...a),P(...b),w,d,tint,m);}
    function roofY(v){let k=0;while(k<cr.length-2&&v>cr[k+1])k++;
      const f=Math.min(1,Math.max(0,(v-cr[k])/(cr[k+1]-cr[k])));return rh[k]+f*(rh[k+1]-rh[k]);}
    const cabin=spec.name==='cabin',rmat=cabin?roof:metal;
    for(let k=0;k<cr.length-1;k++){
      const a=cr[k],b=cr[k+1],coords=[[s0,a,rh[k]],[s1,a,rh[k]],[s1,b,rh[k+1]],[s0,b,rh[k+1]]];
      surface(rmat,coords,cabin?0xdfd7c8:0x586674,[[0,a*.38],[(s1-s0)*.27,a*.38],[(s1-s0)*.27,b*.38],[0,b*.38]],true);
      for(const s of [s0+.05,s1-.05])member([s,a,rh[k]-.09],[s,b,rh[k+1]-.09],.14,.18,cabin?0x827669:0x6b7b88);
      if(!cabin)for(let s=s0+.10;s<s1;s+=.29)member([s,a,rh[k]+.015],[s,b,rh[k+1]+.015],.035,.04,0x84929a,metal);
    }
    for(const v of [cr[0],cr[cr.length-1]])member([s0-.02,v,roofY(v)-.09],[s1+.02,v,roofY(v)-.09],.16,.21,cabin?0x786b59:0x687785);
    if(cabin){
      const back=-3.95,front=1.45,east=3.98,left=s0+.33,right=s1-.43,roofWall=roofY(front)-.15,bottom=floor-.6;
      // Natural rubble masonry on three sides, including the chimney-bearing southern gable.
      wall(left,back,right,back,bottom,roofY(back)-.14,0xc2c3af);for(const s of [left,right]){
        const v=[back,-.93,front];for(let i=0;i<v.length-1;i++){
          const a=v[i],b=v[i+1],ha=roofY(a)-.11,hb=roofY(b)-.11;
          surface(stone,[[s,a,bottom],[s,b,bottom],[s,b,hb],[s,a,ha]],0xc4c2ae,[[a/3,0],[b/3,0],[b/3,(hb-bottom)/3.5],[a/3,(ha-bottom)/3.5]]);}
      }
      // Two recessed horizontal windows and an open central doorway face the water.
      const openings=[[-3.24,-1.79,1.08,1.85],[-.66,.46,0,2.09],[1.72,3.10,1.11,1.88]];let prev=left;
      for(const [a,b,lo,hi] of openings){wall(prev,front,a,front,bottom,roofWall,0xbab8a6);if(lo>0)wall(a,front,b,front,bottom,floor+lo,0xbab8a6);wall(a,front,b,front,floor+hi,roofWall,0xbab8a6);
        for(const s of [a,b])wall(s,front,s,front-.30,floor+lo,floor+hi,0xaaa895);member([a,front+.01,floor+hi],[b,front+.01,floor+hi],.09,.09,0x494a3e);
        if(lo>0){surface(glass,[[a,front-.28,floor+lo],[b,front-.28,floor+lo],[b,front-.28,floor+hi],[a,front-.28,floor+hi]],0x424d47);member([a,front+.035,floor+lo],[b,front+.035,floor+lo],.13,.09,0x887f6a);}
        prev=b;
      }wall(prev,front,right,front,bottom,roofWall,0xbab8a6);
      prism(left,back,right,east,floor-.27,floor,tar,0x74756b);
      // Projecting low stone walls, spaced blue-gray timber posts, exposed tails and a central porch opening.
      for(const [a,b] of [[left,-.68],[1.40,right]])prism(a,east-.33,b,east+.04,floor-.59,floor+.61,stone,0xc2bda9);
      for(const s of [left+.17,-.93,1.70,right-.08])member([s,east-.05,floor+.49],[s,east-.05,roofY(east)-.17],.22,.24,0x889ba1);
      member([s0+.04,east-.05,roofY(east)-.20],[s1-.03,east-.05,roofY(east)-.20],.24,.23,0x77878c);
      for(let s=s0+.24;s<s1-.06;s+=.71)member([s,front-.1,roofY(front-.1)-.22],[s,east+.31,roofY(east+.31)-.19],.135,.145,0x968f7c);
      // Southerly masonry chimney tapers through the roof; the cap has two open draft channels.
      const chimney=(half,vhalf,s,lo,hi)=>{const c=-.95;prism(s-half,c-vhalf,s+half,c+vhalf,lo,hi,stone,0xb5b39f);};
      chimney(.65,.86,left-.16,floor-.75,roofY(-.93)-.87);chimney(.48,.60,left-.16,roofY(-.93)-.88,roofY(-.93)+.60);
      const cv=-.95;for(const v of [cv-.45,cv+.45])prism(left-.58,v-.075,left+.26,v+.075,roofY(-.93)+.60,roofY(-.93)+.93,metal,0x4c4c43);
      prism(left-.80,cv-.76,left+.46,cv+.76,roofY(-.93)+.92,roofY(-.93)+1.02,metal,0x645f51);
      // Two indoor picnic tables and the outdoor table closest to the group fire ring.
      function table(s,v,len,y){
        for(const dv of [-.55,0,.55]){const raised=dv===0?.76:.46;prism(s-len/2,v+dv-.105,s+len/2,v+dv+.105,y+raised-.07,y+raised,wood,0x927451);}
        for(const a of [s-len*.33,s+len*.33])for(const sign of [-1,1])member([a,v+sign*.54,y+.02],[a,v+sign*.25,y+.71],.065,.065,0x858880,metal);
      }
      table(-1.90,-1.23,1.88,floor);table(.95,-1.35,2.0,floor);
      const coords=P(-3.9,6.05,0);table(-3.9,6.05,1.80,elevation(coords[0],coords[2])+.035);
      const fireS=-.88,fireV=6.50,fp=P(fireS,fireV,0),fy=elevation(fp[0],fp[2])+.023;
      for(let k=0;k<18;k++){const a=Math.PI*2*k/18,b=Math.PI*2*(k+1)/18,op=(rr,ang,y)=>[fireS+rr*Math.cos(ang),fireV+rr*Math.sin(ang),y];surface(stone,[op(.64,a,fy),op(.64,b,fy),op(.64,b,fy+.14),op(.64,a,fy+.14)],0xa29a89,[[0,0],[.2,0],[.2,.12],[0,.12]]);surface(stone,[op(.64,a,fy+.14),op(.64,b,fy+.14),op(.46,b,fy+.14),op(.46,a,fy+.14)],0xada596);surface(tar,[op(0,a,fy+.012),op(.46,a,fy+.012),op(.46,b,fy+.012)],0x615849);}
      const line=[[340,181],[365,189],[390,203],[410,220],[429,245],[446,275],[457,312],[464,349],[467,387],[470,426],[475,466]];
      const mapped=([i,j])=>[-2695+i/490*45,2044+j/490*45];
      const wallLine=line.map(mapped);let index=0;
      for(let i=0;i<wallLine.length-1;i++){
        const a=wallLine[i],b=wallLine[i+1],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),nx=dz/len,nz=-dx/len;
        const cap=(x,z)=>Math.max(elevation(x-.62*nx,z-.62*nz),elevation(x,z),elevation(x+.24*nx,z+.24*nz))+.20;
        const ha=cap(...a),hb=cap(...b);
        const innerA=[a[0]-.19*nx,ha,a[1]-.19*nz],innerB=[b[0]-.19*nx,hb,b[1]-.19*nz],outerA=[a[0]+.24*nx,ha-.015,a[1]+.24*nz],outerB=[b[0]+.24*nx,hb-.015,b[1]+.24*nz];
        face(stone,[innerA,innerB,outerB,outerA],0xd1cbb6,[[0,0],[len*.42,0],[len*.42,.2],[0,.2]],true);
        const footA=[a[0]+.46*nx,Math.min(ha-.49,elevation(a[0]+nx,a[1]+nz)-.15),a[1]+.46*nz],footB=[b[0]+.46*nx,Math.min(hb-.49,elevation(b[0]+nx,b[1]+nz)-.15),b[1]+.46*nz];
        face(stone,[footA,footB,outerB,outerA],0xc2bdad,[[0,0],[len*.49,0],[len*.49,.32],[0,.32]]);
        const count=Math.ceil(len/.71);for(let k=0;k<count;k++){
          const s=(k+.25+.4*random(++index))/count,xx=a[0]+dx*s,zz=a[1]+dz*s;
          beam([xx-.18*nx,ha+(hb-ha)*s+.008,zz-.18*nz],[xx+.25*nx,ha+(hb-ha)*s+.008,zz+.25*nz],.018,.014,0x827d6e,tar);}
      }
      // Individual angular boulders only along the narrow measured lake edge around this retained terrace.
      for(let k=0;k<420;k++){
        const xx=-2660+random(k*9+53)*22,zz=2048+random(k*9+54)*47,hh=elevation(xx,zz);
        if(hh<lake-.12||hh>lake+.94)continue;const rad=.11+random(k*7+61)*.25,ph=random(k*7+62)*6.28;
        const top=[xx+rad*.10,hh+rad*.42,zz-rad*.14],points=[];
        for(let n=0;n<6;n++){const ang=ph+n*1.0472,rr=rad*(.74+random(k*9+n+33)*.48);points.push([xx+rr*Math.cos(ang),hh-rad*.08+rr*.20*random(k*12+n+17),zz+rr*.69*Math.sin(ang)]);}
        const shades=[0x8d897e,0x96978d,0xa7a395,0x868b80,0xb1ac9e];for(let n=0;n<6;n++)face(stone,[points[n],points[(n+1)%6],top],shades[(k+n%2)%shades.length],[[0,0],[.24,0],[.12,.12]]);
      }
    }else{
      const a=s0+.28,b=s1-.23,f=s0+1.36,l=cr[0]+.24,r=cr[2]-.24,peak=roofY(0),low=Math.min(roofY(l),roofY(r))-.08;
      prism(a,l,b,r,floor-.48,floor+.035,stone,0xb1ae9b);prism(f,l,b,r,floor+.04,low,wood,0x6d7980);
      for(const v of [l,r]){
        for(let s=f+.08;s<b;s+=.18)member([s,v,floor+.05],[s,v,low],.035,.048,0x94a1a3);
        member([a,v,floor+.04],[a,v,low],.17,.18,0x73838c);
        member([a,v,low-.06],[b,v,low-.06],.14,.16,0x667886);
      }
      for(const v of [l+.72,r-.72]){
        const half=.43;surface(wood,[[f-.035,v-half,floor+.04],[f-.035,v+half,floor+.04],[f-.035,v+half,floor+1.99],[f-.035,v-half,floor+1.99]],0x465866);
        member([f-.09,v-half,floor+.07],[f-.09,v-half,floor+2.02],.055,.065,0x9da7a7);member([f-.09,v+half,floor+.07],[f-.09,v+half,floor+2.02],.055,.065,0x9da7a7);
        prism(f-.10,v+.25,f-.05,v+.30,floor+.98,floor+1.08,metal,0xc1beb1);
      }
      for(const s of [a,b]){member([s,l,low],[s,0,peak-.11],.13,.14,0x8a989d);member([s,0,peak-.11],[s,r,low],.13,.14,0x8a989d);member([s,0,peak-.14],[s,0,low-.10],.085,.09,0x718187);}
      for(const v of [l+.47,r-.47]){const h=roofY(v);member([b-.72,v,h-.12],[b-.72,v,h+.98],.12,.13,0x454c49,metal);}
    }
  }
  for(const s of data.structures)makeBuilding(s);
  for(const [m,b] of surfaces){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));g.setAttribute('color',new T.Float32BufferAttribute(b.c,3));g.setAttribute('uv',new T.Float32BufferAttribute(b.u,2));g.computeVertexNormals();const mesh=new T.Mesh(g,m);mesh.name='Skaters Cabin · architecture';root.add(mesh);}
  scene.add(root);
  let enabled=true;
  function clearance(x,z){
    if(!enabled||x<left||x>right||z<north||z>south)return -Infinity;let high=elevation(x,z);
    if(x<-2685||x>-2657||z<2036||z>2084)return high;
    for(const [a,b,c] of heightFaces){const ux=b[0]-a[0],uz=b[2]-a[2],vx=c[0]-a[0],vz=c[2]-a[2],det=ux*vz-uz*vx;if(Math.abs(det)<.00001)continue;
      const dx=x-a[0],dz=z-a[2],u=(dx*vz-dz*vx)/det,v=(ux*dz-uz*dx)/det;if(u>=0&&v>=0&&u+v<=1)high=Math.max(high,a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]));}return high;
  }
  const stats={buildings:2,lidarBuildingReturns:data.structures.map(s=>s.returns),groundSamples:data.width*data.height,localGroundReturns:21941,waterDatum:data.lakeDatum,modelDetails:surfaces.size,sourceFootprints:['233423140','233423142']};
  return {stats,clearance,setEnabled(on){enabled=!!on;root.visible=enabled;},dispose(){enabled=false;root.removeFromParent();root.traverse(o=>o.geometry?.dispose());for(const m of materials)m.dispose();for(const t of owned)t.dispose();}};
};
