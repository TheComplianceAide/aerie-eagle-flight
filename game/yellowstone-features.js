(() => {
  'use strict';
  const asset = name => window.aerieAssetURL?.('yellowstone-data/' + name) || 'yellowstone-data/' + name;
  const TAU=2*Math.PI, clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
  const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};
  function randomAt(i) {
    let n = Math.imul(i ^ (i >>> 14), 0x45d9f3b);
    n = Math.imul(n ^ (n >>> 14), 0x45d9f3b);
    return ((n ^ n >>> 16) >>> 0) / 4294967296;
  }
  const ventOptions=[
    // Plume size, thermal buoyancy, cycle length, offset, water jet height.
    ['faithful','faithful',4.8,25,88*60,9,44],
    ['hill-runoff','Beehive Geyser',3.7,11,2200,360,28],
    ['anemone','Anemone Geyser',2,5,540,311,4],
    ['grand','Grand Geyser',4,11,7200,2700,51],
    ['castle','Castle Geyser',4,14,8400,5600,25],
    ['giant','Giant Geyser',2,9,0,0,0],
    ['sawmill','Sawmill Geyser',2.6,6,0,0,0],
    ['blacksand','black-sand',3.9,10,0,0,0],
    ['sapphire','sapphire',7.3,12,0,0,0],
    ['morning','morning',4.4,9,0,0,0],
    ['prismatic','prismatic',26,26,0,0,0],
    ['excelsior','excelsior',16,26,0,0,0],
    ['fountain','fountain',6,9,0,0,0],
    ['lone','Lone Star Geyser',3.9,12,3600,1400,12]
  ];
  const scans=[
    ['old-faithful','faithful'],['castle','Castle Geyser'],
    ['giant','Giant Geyser'],['lone-star','Lone Star Geyser']
  ];

  // A scan with a local origin has to be set down by hand. Pull its outer three
  // metres under the ground, so it has no edge, and let nothing sink into it.
  function settleRim(pos,n,ground){
    const CELL=.8;let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
    for(let i=0;i<n;i++){x0=Math.min(x0,pos[i*3]);x1=Math.max(x1,pos[i*3]);z0=Math.min(z0,pos[i*3+2]);z1=Math.max(z1,pos[i*3+2]);}
    x0-=2*CELL;z0-=2*CELL;
    const wide=Math.ceil((x1-x0)/CELL)+3,deep=Math.ceil((z1-z0)/CELL)+3,used=new Uint8Array(wide*deep);
    const cell=(x,z)=>Math.floor((z-z0)/CELL)*wide+Math.floor((x-x0)/CELL);
    for(let i=0;i<n;i++)used[cell(pos[i*3],pos[i*3+2])]=1;
    // Steps in from open ground. Holes in the middle of the scan stay whole.
    const far=new Float32Array(wide*deep).fill(1e3),queue=[0];far[0]=0;
    for(let at=0;at<queue.length;at++){
      const c=queue[at],i=c%wide,j=(c-i)/wide;
      for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]){
        const u=i+a,v=j+b;if(u<0||v<0||u>=wide||v>=deep)continue;
        const d=v*wide+u,step=used[d]?far[c]+(a&&b?1.414:1):0;
        if(step<far[d]){far[d]=step;queue.push(d);}
      }
    }
    for(let i=0;i<n;i++){
      const x=pos[i*3],z=pos[i*3+2],g=(x-x0)/CELL-.5,h=(z-z0)/CELL-.5,u=Math.floor(g),v=Math.floor(h),a=g-u,b=h-v,o=v*wide+u;
      const d=(far[o]*(1-a)+far[o+1]*a)*(1-b)+(far[o+wide]*(1-a)+far[o+wide+1]*a)*b;
      const w=smooth(.4,4.2,d*CELL),floor=ground(x,z);
      pos[i*3+1]=floor-.2+(Math.max(pos[i*3+1],floor+.07)-floor+.2)*w;
    }
  }

  async function surveyedSurface(T,scene,loader,ground,points,stem,key) {
    const response=await fetch(asset(stem+'.mesh'));
    if(!response.ok)throw new Error('Yellowstone 3D scan '+stem+': HTTP '+response.status);
    const bytes=await response.arrayBuffer();
    const header=new Uint32Array(bytes,0,4), n=header[1], indexCount=header[2], geo=header[3]===1;
    if(header[0]!==0x50443359||bytes.byteLength!==16+n*20+indexCount*4)throw new Error('Invalid Yellowstone 3D scan '+stem);
    const input=new Float32Array(bytes,16,n*5);
    const pos=new Float32Array(n*3),uv=new Float32Array(n*2);
    const geometry=new T.BufferGeometry();
    const [ax,az]=points[key];
    let minY=Infinity, maxY=-Infinity;
    for(let i=0;i<n;i++){minY=Math.min(input[i*5+1],minY);maxY=Math.max(input[i*5+1],maxY);}
    // Old Faithful's scan counts from one corner of itself. Its heights match
    // the lidar mound (0.19 m rms, no turn needed) when the scanned summit sits
    // on the lidar summit, 13 m east of the published point.
    const mound=stem==='old-faithful';
    let ox=geo?0:ax,oz=geo?0:az,yShift=geo?.055:ground(ax,az)-minY-(maxY-minY)*.11;
    if(mound){
      ox=ax+13+19.34;oz=az+16.50;
      let sum=0,count=0;
      for(let i=0;i<n;i+=23){const a=i*5;sum+=ground(input[a]+ox,input[a+2]+oz)-input[a+1];count++;}
      yShift=sum/count+.08;
    }
    for(let i=0;i<n;i++){
      const a=i*5;
      pos[i*3]=input[a]+ox;
      pos[i*3+1]=input[a+1]+yShift;
      pos[i*3+2]=input[a+2]+oz;
      uv[i*2]=input[a+3]+.0005;uv[i*2+1]=input[a+4];
    }
    if(mound)settleRim(pos,n,ground);
    geometry.setAttribute('position',new T.BufferAttribute(pos,3));
    geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
    const indices=new Uint32Array(bytes,16+n*20,indexCount);
    geometry.setIndex(new T.BufferAttribute(n<65535?Uint16Array.from(indices):indices,1));
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    const bare=stem==='lone-star';
    const map=loader.load(bare?'atlas-jointed-rock.webp':asset(stem+'-scan.webp'));
    map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
    if(bare)map.wrapS=map.wrapT=T.RepeatWrapping;
    const mat=new T.MeshStandardMaterial({map,roughness:.88,metalness:0,color:bare?0xd3bc95:0xf0eee3,side:T.DoubleSide,
      emissive:bare?0x5c5348:0xa8adb8,emissiveMap:map});
    const mesh=new T.Mesh(geometry,mat);
    mesh.name='Yellowstone · NPS photogrammetry · '+stem;
    mesh.userData.terrainCaster=true;
    mesh.userData.prepareFlightMaterial=true;
    scene.add(mesh);
    return {key,geo,mesh,map,mound,range:geometry.boundingBox};
  }

  // Keep the streamed Inn in its own local coordinates, sharing the
  // barycentric test with the regional roofs and walkways.
  window.makeYellowstoneSurfaceIndex=function(surfaceCell){
    const surfaces=new Map();
    // Use the same top triangles for drawing and flight clearance. Keeping a
    // local index avoids testing every roof on every physics tick.
    function registerSurface(vertices, indices=null, owner=null) {
      const count=indices?indices.length:vertices.length/3;
      for(let i=0;i<count;i+=3){
        const a=indices?indices[i]*3:i*3,b=indices?indices[i+1]*3:a+3,c=indices?indices[i+2]*3:a+6;
        const x=vertices[a],z=vertices[a+2],y=vertices[a+1];
        const ux=vertices[b]-x,uz=vertices[b+2]-z,uy=vertices[b+1]-y;
        const vx=vertices[c]-x,vz=vertices[c+2]-z,vy=vertices[c+1]-y;
        const area=ux*vz-uz*vx;
        if(Math.abs(area)<1e-6)continue;
        const face={owner,x,z,y,ux,uz,uy,vx,vz,vy,inv:1/area};
        for(let column=Math.floor((x+Math.min(0,ux,vx))/surfaceCell);column<=Math.floor((x+Math.max(0,ux,vx))/surfaceCell);column++){
          for(let row=Math.floor((z+Math.min(0,uz,vz))/surfaceCell);row<=Math.floor((z+Math.max(0,uz,vz))/surfaceCell);row++){
            const key=column+':'+row;
            if(!surfaces.has(key))surfaces.set(key,[]);
            surfaces.get(key).push(face);
          }
        }
      }
    }
    function clearance(x,z) {
      const faces=surfaces.get(Math.floor(x/surfaceCell)+':'+Math.floor(z/surfaceCell));
      if(!faces)return -Infinity;
      let top=-Infinity;
      for(const face of faces){
        if(face.owner&&!face.owner.visible)continue;
        const dx=x-face.x,dz=z-face.z;
        const u=(dx*face.vz-dz*face.vx)*face.inv,v=(face.ux*dz-face.uz*dx)*face.inv;
        if(u>=-1e-6&&v>=-1e-6&&u+v<=1+1e-6)top=Math.max(top,face.y+u*face.uy+v*face.vy);
      }
      return top;
    }
    return {registerSurface,clearance};
  };

  function architecture(T,scene,meta,ground,loader) {
    const managedBins = new Map(), SIZE=40, index=(x,z)=> Math.floor(x/SIZE)+':'+Math.floor(z/SIZE);
    const {registerSurface,clearance}=window.makeYellowstoneSurfaceIndex(8);
    function managedAt(x,z,reach) {
      for (let i=Math.floor((x-reach)/SIZE);i<=Math.floor((x+reach)/SIZE);i++) {
        for (let j=Math.floor((z-reach)/SIZE);j<=Math.floor((z+reach)/SIZE);j++) {
          const k=i+':'+j;
          if(!managedBins.has(k)) managedBins.set(k,[]);
          managedBins.get(k).push([x,z,reach]);
        }
      }
    }
    const wood=loader.load('acadia-keeper-clapboards.webp');
    wood.colorSpace=T.SRGBColorSpace;wood.wrapS=wood.wrapT=T.RepeatWrapping;wood.anisotropy=8;
    const roof=loader.load('acadia-egg-dormer.webp');
    roof.colorSpace=T.SRGBColorSpace;roof.wrapS=roof.wrapT=T.RepeatWrapping;roof.anisotropy=4;
    const cedar=loader.load(asset('inn-cedar-shingles.webp'));
    cedar.colorSpace=T.SRGBColorSpace;cedar.wrapS=cedar.wrapT=T.RepeatWrapping;cedar.anisotropy=8;
    const walls=new T.MeshStandardMaterial({map:wood,color:0x695147,roughness:.94,side:T.DoubleSide});
    const shingles=new T.MeshStandardMaterial({map:roof,color:0x74604c,roughness:.91,side:T.DoubleSide});
    const innShingles=new T.MeshStandardMaterial({map:cedar,color:0xbab2a1,roughness:.94,side:T.DoubleSide});
    const dark=new T.MeshStandardMaterial({color:0x252d2c,roughness:.42,metalness:.13,side:T.DoubleSide});
    const windows=[];
    let group=new T.Group();scene.add(group);
    group.name='Yellowstone · mapped timber buildings';
    function roofAndWalls(poly,y,h,rise,inn,windowsOn=false,dormer=false) {
      let vertices=[], tex=[], triangles=[];
      const push=(x,y,z,u,v)=>{vertices.push(x,y,z);tex.push(u,v);};
      const cx=poly.reduce((s,v)=>s+v[0],0)/poly.length,cz=poly.reduce((s,v)=>s+v[1],0)/poly.length;
      const {length:n}=poly;
      let axis=[1,0], longest=0;
      for(let i=0;i<n;i++){
        const [x,z]=poly[i],[u,w]=poly[(i+1)%n],a=u-x,b=w-z,d=Math.hypot(a,b);
        if(d>longest){longest=d;axis=[a/d,b/d];}
      }
      const axisN=[axis[1],-axis[0]];
      const offset=([x,z])=>(x-cx)*axisN[0]+(z-cz)*axisN[1];
      const width=Math.max(2,...poly.map(p=>Math.abs(offset(p))));
      const eave = y+h;
      // Native and surveyed rings do not all have the same winding.
      const out=Math.sign(poly.reduce((sum,[x,z],i)=>{
        const next=poly[(i+1)%n];return sum+x*next[1]-z*next[0];
      },0))||1;
      for(let i=0;i<n;i++){
        const [a,b]=poly[i],[c,d]=poly[(i+1)%n], length=Math.hypot(a-c,b-d);
        const j=i*4;
        push(a,y,b,0,0);push(c,y,d,length*.32,0);push(c,eave,d,length*.32,h*.28);push(a,eave,b,0,h*.28);
        triangles.push(j,j+1,j+2,j,j+2,j+3);
        if(windowsOn&&length>(dormer?1.5:5.8)){
          const frames=dormer?1:Math.max(1,Math.floor(length/3.12));
          const dx=(c-a)/length,dz=(d-b)/length,yaw=Math.atan2(-dz,dx);
          for(let j=0;j<frames;j++)for(const floor of dormer?[1.14]:h>7.5?[2.1,5.5]:[2.1]){
            const start=(j+.5)*length/frames;
            windows.push([a+dx*start+out*.06*dz,y+floor,b+dz*start-out*.06*dx,yaw,dormer?.95:1.37,dormer?.8:1.22]);
          }
        }
      }
      function mesh(material,name,solid=false){
        const g=new T.BufferGeometry();
        g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
        g.setAttribute('uv',new T.Float32BufferAttribute(tex,2));g.setIndex(triangles);g.computeVertexNormals();
        const m=new T.Mesh(g, material);m.name=name;m.userData.terrainCaster=true;group.add(m);
        // Only the Inn and its old dormers switch out when the fitted model loads.
        if(solid)registerSurface(g.attributes.position.array,triangles,inn||dormer?m:null);
        vertices=[];tex=[];triangles=[];
      }
      mesh(walls,'Yellowstone · timber façade');
      // Roof pitch follows the building's longest axis. A dense triangulation
      // along the actual ridge avoids filling concavities in the footprint.
      const outline=poly.map(([x,z])=>new T.Vector2(x,z));
      const faces=T.ShapeUtils.triangulateShape(outline,[]);
      function roofY(x,z){
        const sill=eave+rise*(1-clamp(Math.abs(offset([x,z]))/width,0,1));
        if(!inn)return sill;
        // Each connected wing rises away from its own eaves. A single
        // ridge running across the entire U-shaped plan leaves gaps at
        // the wall tops. Sample the footprint once per unique mesh vertex.
        const key=x+':'+z;
        if(heights.has(key))return heights.get(key);
        let d2=81;
        for(let i=0;i<n;i++){
          const [a,b]=poly[i],[c,d]=poly[(i+1)%n],dx=c-a,dz=d-b;
          const t=clamp(((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1),0,1);
          d2=Math.min(d2,(x-a-t*dx)**2+(z-b-t*dz)**2);
        }
        const yRoof=eave+Math.min(6.2,.77*Math.sqrt(d2));
        heights.set(key,yRoof);return yRoof;
      }
      const heights=inn?new Map():null;
      function roofTri(a,b,c,depth){
        if(depth){
          const mid=(u,v)=>[(u[0]+v[0])/2,(u[1]+v[1])/2];
          const ab=mid(a,b),bc=mid(b,c),ca=mid(c,a);
          roofTri(a,ab,ca,depth-1);roofTri(ab,b,bc,depth-1);
          roofTri(ca,bc,c,depth-1);roofTri(ab,bc,ca,depth-1);
          return;
        }
        for(const [x,z] of [a,b,c]){
          triangles.push(vertices.length/3);
          push(x,roofY(x,z),z,x*.21,z*.21);
        }
      }
      for(const [a,b,c] of faces)roofTri(poly[a],poly[b],poly[c],inn?4:2);
      mesh(inn||dormer?innShingles:shingles,inn?'Old Faithful Inn · steep timber roof':'Yellowstone · shingled roof',true);
      if(inn){
        for(const along of [-11,-3.7,3.7,11])for(const across of [-17,-9.9,9.9,17]){
          const x=-582+axis[0]*along+axisN[0]*across,z=52+axis[1]*along+axisN[1]*across;
          const outline=[[-1.18,-1.42],[1.18,-1.42],[1.18,1.42],[-1.18,1.42]]
            .map(([u,v])=>[x+axis[0]*u+axisN[0]*v,z+axis[1]*u+axisN[1]*v]);
          roofAndWalls(outline,roofY(x,z)-1.02,2.35,1.30,false,true,true);
        }
        const stack=new T.Mesh(new T.BoxGeometry(2.5,9.5,2.1),new T.MeshStandardMaterial({color:0x696054,map:roof,roughness:1}));
        const chimneyX=-582+axis[0]*15.7,chimneyZ=52+axis[1]*15.7;
        stack.position.set(chimneyX,roofY(chimneyX,chimneyZ)+1.7,chimneyZ);
        stack.userData.terrainCaster=true;group.add(stack);
        const {x,y,z}=stack.position,top=y+4.75;
        registerSurface([x-1.25,top,z-1.05,x+1.25,top,z-1.05,x-1.25,top,z+1.05,x+1.25,top,z+1.05],[0,1,2,1,3,2],stack);
      }
      managedAt(cx,cz,Math.max(5,width+.32*longest));
    }
    for(const [name,poly] of meta.buildings){
      if(poly.length<3)continue;
      const [x,z]=poly[0];
      const span=Math.max(...poly.map(([a,b])=>Math.hypot(a-x,b-z)));
      if(span<2.4||span>900)continue;
      const inn=/Old Faithful Inn/i.test(name);
      const y = inn?ground(-576.06,13.805)-.18:Math.min(...poly.map(([x,z])=>ground(x,z)))-.25;
      roofAndWalls(poly,y,inn?8.9:clamp(span*.14+1.8,2.7,11),inn?6.8:clamp(span*.07,1.15,4.5),inn,!!name);
    }
    if(windows.length){
      const panes=new T.InstancedMesh(new T.PlaneGeometry(1,1),dark,windows.length);
      const transform=new T.Object3D();
      for(const [i,[x,y,z,yaw,w,h]] of windows.entries()){
        transform.position.set(x,y,z);transform.rotation.y=yaw;transform.scale.set(w,h,1);
        transform.updateMatrix();panes.setMatrixAt(i,transform.matrix);
      }
      panes.name='Yellowstone · timber building windows';group.add(panes);
    }
    // Park decking weathers to a silver grey.
    // Planks 23 cm wide, each weathered a little differently.
    const boards=new Uint8Array(128*16*4);
    for(let j=0;j<16;j++)for(let i=0;i<128;i++){
      const plank=Math.floor(i/16),tone=(i%16===0?.56:.86+.24*((plank*.618)%1))*(.94+.12*(((i*7+j*(plank+3))*.137)%1));
      boards.set([150*tone,145*tone,134*tone,255],(j*128+i)*4);
    }
    const plankMap=new T.DataTexture(boards,128,16,T.RGBAFormat);
    plankMap.wrapS=plankMap.wrapT=T.RepeatWrapping;plankMap.colorSpace=T.SRGBColorSpace;
    plankMap.magFilter=T.LinearFilter;plankMap.minFilter=T.LinearMipmapLinearFilter;plankMap.generateMipmaps=true;
    plankMap.anisotropy=8;plankMap.needsUpdate=true;
    const deckMat=new T.MeshStandardMaterial({map:plankMap,color:0xffffff,roughness:.99,side:T.DoubleSide});
    // Posts, rails and paths are batched by 400 m cell, so most can be culled.
    const timbers=new Map(),gravels=new Map();
    function batch(map,x,z){
      const key=Math.floor(x/400)+':'+Math.floor(z/400);
      if(!map.has(key))map.set(key,{points:[],tones:[],ix:[]});
      return map.get(key);
    }
    const postStep=window.matchMedia('(pointer: coarse)').matches?3:2;
    // A square timber between two points, without its hidden underside.
    function beam(a,b,wide,tall){
      const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],flat=Math.hypot(dx,dz);
      const sx=flat<.01?wide:-dz/flat*wide,sz=flat<.01?0:dx/flat*wide;
      const ux=flat<.01?0:0,uy=flat<.01?0:tall,uz=flat<.01?wide:0;
      const corner=(p,i)=>{const u=i<2?1:-1,v=i===0||i===3?-1:1;return [p[0]+sx*v+ux*u,p[1]+uy*u,p[2]+sz*v+uz*u];};
      const {points,ix}=batch(timbers,a[0],a[2]),at=points.length/3;
      for(const p of [a,b])for(let i=0;i<4;i++)points.push(...corner(p,i));
      for(let i=0;i<4;i++){const j=(i+1)%4;ix.push(at+i,at+4+i,at+j,at+j,at+4+i,at+4+j);}
    }
    const walk=[], uv=[],tris=[],tone=[],shade=[],fade=[];
    // Mapped ways carry survey jogs. Drop points that add nothing, round the
    // corners within a few metres, and sample the result evenly.
    function easeWalk(points){
      const keep=new Set([0,points.length-1]);
      (function split(a,b){
        const [x,z]=points[a],[u,w]=points[b],length=Math.hypot(u-x,w-z);
        let far=0,at=-1;
        for(let i=a+1;i<b;i++){
          const [p,q]=points[i],d=length<.5?Math.hypot(p-x,q-z):Math.abs((u-x)*(z-q)-(x-p)*(w-z))/length;
          if(d>far){far=d;at=i;}
        }
        if(far>1.8){keep.add(at);split(a,at);split(at,b);}
      })(0,points.length-1);
      let line=points.filter((_,i)=>keep.has(i));
      for(let pass=0;pass<3;pass++){
        const out=[line[0]];
        for(let i=0;i<line.length-1;i++){
          const [x,z]=line[i],[u,w]=line[i+1],cut=Math.min(.25,9/Math.max(.1,Math.hypot(u-x,w-z)));
          out.push([x+(u-x)*cut,z+(w-z)*cut],[u-(u-x)*cut,w-(w-z)*cut]);
        }
        out.push(line[line.length-1]);line=out;
      }
      const even=[line[0]];
      for(let i=0;i<line.length-1;i++){
        const [x,z]=line[i],[u,w]=line[i+1],n=Math.max(1,Math.round(Math.hypot(u-x,w-z)/1.6));
        for(let k=1;k<=n;k++){
          const p=[x+(u-x)*k/n,z+(w-z)*k/n],last=even[even.length-1];
          if(Math.hypot(p[0]-last[0],p[1]-last[1])>.7||i===line.length-2&&k===n)even.push(p);
        }
      }
      return even;
    }
    // A second mapped track beside one already laid is left out.
    const laid=new Map(),cellOf=(x,z)=>Math.floor(x/4)+':'+Math.floor(z/4);
    function beside(x,z,dx,dz){
      for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)
        for(const [a,b,c,d] of laid.get(cellOf(x+4*i,z+4*j))||[])
          if((a-x)**2+(b-z)**2<72&&Math.abs(c*dx+d*dz)>.8)return true;
      return false;
    }
    // Cross section as offsets from the centre and heights above the deck.
    const profile=[[-1,-.12,.48],[-1,.05,.66],[-.9,.05,.66],[-.9,0,1],[.9,0,1],[.9,.05,.66],[1,.05,.66],[1,-.12,.48]];
    function lay(run,ramps){
      if(run.length<2)return;
      const frame=run.map(([x,z],i)=>{
        const [a,b]=run[Math.max(0,i-1)],[c,d]=run[Math.min(run.length-1,i+1)],l=Math.hypot(c-a,d-b)||1;
        return {x,z,nx:(d-b)/l,nz:-(c-a)/l,y:ground(x,z)};
      });
      const level=frame.map((f,i)=>{
        let sum=0,n=0;
        for(let k=-3;k<=3;k++){const q=frame[i+k];if(q){sum+=q.y;n++;}}
        const deck=Math.max(sum/n+.34,f.y+.2,ground(f.x+f.nx,f.z+f.nz)+.1,ground(f.x-f.nx,f.z-f.nz)+.1);
        // A walk that ends on the ground steps down to it.
        const step=Math.min(ramps[0]?i/5:1,ramps[1]?(run.length-1-i)/5:1);
        return f.y+.07+(deck-f.y-.07)*Math.min(1,step);
      });
      for(let i=0;i<run.length;i++){
        const f=frame[i];
        for(const side of [-.96,.96]){
          const x=f.x+f.nx*side,z=f.z+f.nz*side;
          const post=i%postStep===0||i===run.length-1;
          if(!post)continue;
          beam([x,ground(x,z)-.1,z],[x,level[i]+.52,z],.055,.055);
          if(i<run.length-1){
            const j=Math.min(run.length-1,i+postStep),g=frame[j];
            beam([x,level[i]+.47,z],[g.x+g.nx*side,level[j]+.47,g.z+g.nz*side],.05,.045);
          }
        }
      }
      let along=0;
      for(let i=0;i<run.length-1;i++){
        const a=frame[i],b=frame[i+1],step=Math.hypot(b.x-a.x,b.z-a.z);
        for(let k=0;k<profile.length-1;k++){
          const at=walk.length/3,tint=profile[k][2]===profile[k+1][2]?profile[k][2]:Math.min(profile[k][2],profile[k+1][2]);
          for(const [f,h,u] of [[a,level[i],along],[b,level[i+1],along+step]])
            for(const [across,up] of [profile[k],profile[k+1]]){
              walk.push(f.x+f.nx*across,h+up,f.z+f.nz*across);uv.push(u*.55,across*.74);tone.push(tint,tint,tint);
            }
          tris.push(at,at+2,at+1,at+1,at+2,at+3);
        }
        // Soft shade on the ground, falling away from the low sun.
        const at=shade.length/3;
        for(const f of [a,b])for(const [across,alpha] of [[-1.55,0],[-.85,.26],[.85,.26],[1.55,0]]){
          const x=f.x+f.nx*across+.42,z=f.z+f.nz*across+.14;
          shade.push(x,ground(x,z)+.07,z);fade.push(0,0,0,alpha);
        }
        for(let k=0;k<3;k++)shadeTris.push(at+k,at+k+4,at+k+1,at+k+1,at+k+4,at+k+5);
        managedAt(a.x,a.z,2.6);
        along+=step;
      }
    }
    const shadeTris=[];
    // Open ways first. A closed outline drawn around the same deck comes last.
    const ways=meta.paths.filter(([kind,points])=>kind==='boardwalk'&&points.length>1).map(([,points])=>{
      const line=easeWalk(points),first=points[0],end=points[points.length-1];
      const length=line.reduce((sum,[x,z],i)=>i?sum+Math.hypot(x-line[i-1][0],z-line[i-1][1]):0,0);
      return {line,length,closed:Math.hypot(end[0]-first[0],end[1]-first[1])<3};
    }).sort((a,b)=>a.closed-b.closed||b.length-a.length);
    for(const {line} of ways){
      const marks=line.map(([x,z],i)=>{
        const [a,b]=line[Math.max(0,i-1)],[c,d]=line[Math.min(line.length-1,i+1)],l=Math.hypot(c-a,d-b)||1;
        return [x,z,(c-a)/l,(d-b)/l];
      });
      if(marks.filter(mark=>beside(...mark)).length>.55*marks.length)continue;
      lay(line,[line[0],line[line.length-1]].map(([x,z])=>
        !ways.some(other=>other.line!==line&&other.line.some(([a,b])=>(a-x)**2+(b-z)**2<36))));
      for(const mark of marks){
        const key=cellOf(mark[0],mark[1]);
        if(!laid.has(key))laid.set(key,[]);
        laid.get(key).push(mark);
      }
    }
    // Gravel and paved paths carry the walks on to where people come from.
    const [ox,oz]=meta.landmarks.faithful;
    function onDeck(x,z){
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)
        for(const [a,b] of laid.get(cellOf(x+4*i,z+4*j))||[])if((a-x)**2+(b-z)**2<5)return true;
      return false;
    }
    for(const [kind,points] of meta.paths){
      if(kind!=='path'||points.length<2||!points.some(([x,z])=>Math.hypot(x-ox,z-oz)<900))continue;
      const line=easeWalk(points);
      for(let i=0;i<line.length-1;i+=2){
        const next=Math.min(line.length-1,i+2),[x,z]=line[i],[u,w]=line[next];
        if(onDeck(x,z)&&onDeck(u,w))continue;
        const {points,tones,ix}=batch(gravels,x,z),at=points.length/3;
        for(const j of [i,next]){
          const [a,b]=line[Math.max(0,j-1)],[c,d]=line[Math.min(line.length-1,j+1)],l=Math.hypot(c-a,d-b)||1;
          const [p,q]=line[j],nx=(d-b)/l,nz=-(c-a)/l,tone=.90+.18*randomAt(Math.round(p*3+q*7));
          for(const [across,alpha] of [[-1.45,0],[-.85,.92],[.85,.92],[1.45,0]]){
            const px=p+nx*across,pz=q+nz*across;
            points.push(px,ground(px,pz)+.13,pz);tones.push(tone,tone,tone,alpha);
          }
        }
        for(let k=0;k<3;k++)ix.push(at+k,at+k+4,at+k+1,at+k+1,at+k+4,at+k+5);
        managedAt(x,z,1.5);managedAt((x+u)/2,(z+w)/2,1.5);
      }
    }
    const gravel=new T.MeshStandardMaterial({color:0xa49c8d,roughness:1,vertexColors:true,side:T.DoubleSide,
      transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3});
    for(const {points,tones,ix} of gravels.values()){
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(points,3));
      g.setAttribute('color',new T.Float32BufferAttribute(tones,4));g.setIndex(ix);g.computeVertexNormals();
      const mesh=new T.Mesh(g,gravel);mesh.name='Yellowstone · mapped paths';scene.add(mesh);
    }
    const timber=new T.MeshStandardMaterial({color:0x777166,roughness:1,flatShading:true,side:T.DoubleSide});
    for(const {points,ix} of timbers.values()){
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setIndex(ix);
      const mesh=new T.Mesh(g,timber);mesh.name='Yellowstone · boardwalk posts and rails';scene.add(mesh);
    }
    if(walk.length){
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(walk,3));
      g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      g.setAttribute('color',new T.Float32BufferAttribute(tone,3));g.setIndex(tris);g.computeVertexNormals();
      deckMat.vertexColors=true;
      const mesh=new T.Mesh(g,deckMat);mesh.name='Yellowstone · mapped boardwalk timber';
      mesh.userData.terrainCaster=true;scene.add(mesh);
      registerSurface(g.attributes.position.array,tris);
      const under=new T.BufferGeometry();
      under.setAttribute('position',new T.Float32BufferAttribute(shade,3));
      under.setAttribute('color',new T.Float32BufferAttribute(fade,4));under.setIndex(shadeTris);
      const soft=new T.Mesh(under,new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
        side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
      soft.name='Yellowstone · shade under the boardwalk';scene.add(soft);
    }
    function managed(x,z){
      for(const [a,b,r] of managedBins.get(index(x,z))||[])if((x-a)**2+(z-b)**2<r*r)return true;
      return false;
    }
    return {managed,clearance};
  }

  function condensate(T,scene,ground,info,sun,fog,river,loader) {
    const mobile=window.matchMedia('(pointer: coarse)').matches;
    const clock={value:0};
    const glory={value:1};
    // Tiling cloud noise already fetched for the falls. One read gives a puff
    // both its ragged outline and the lumps that catch the sun.
    // The headless geometry check builds steam without a loader.
    const billow=loader?loader.load(window.aerieAssetURL?.('falls-entrainment.webp')||'falls-entrainment.webp'):new T.Texture();
    billow.wrapS=billow.wrapT=T.RepeatWrapping;
    const entries=[];
    function add(name,point,sourceRadius,buoyancy,period,offset,jet) {
      const [x,z]=point;
      const outlet=name==='excelsior runoff';
      const y=(!jet?river.poolAt(x,z)?.level:undefined)??ground(x,z)+.32;
      const puffs=mobile?26:(jet?60:64);
      // An erupting column is mostly water: thrown parcels that stall, shred
      // and fall back. Condensate alone reads as smoke.
      const parcels=jet?Math.round((mobile?260:640)*Math.min(1,.35+jet/60)):0;
      // Two cards stand inside the spray as the column's dense core and skirt.
      const cores=jet?2:0,water=cores+parcels;
      const total=puffs+water;
      const geometry=new T.InstancedBufferGeometry();
      const plane=new T.PlaneGeometry(2,2);
      geometry.setIndex(plane.index);geometry.setAttribute('position',plane.attributes.position);geometry.setAttribute('uv',plane.attributes.uv);
      const seeds=new Float32Array(total*4);
      for(let i=0;i<total;i++)for(let j=0;j<4;j++)seeds[i*4+j]=randomAt(i+1049*j+Math.round(Math.abs(x*1.15)));
      // Even birth times, so the plume never thins to gaps between chance clumps.
      for(let i=0;i<puffs;i++)seeds[i*4]=(i+.6*seeds[i*4])/puffs;
      for(let i=0;i<cores;i++)seeds[(puffs+i)*4+1]=i;
      for(let i=0;i<parcels;i++)seeds[(puffs+cores+i)*4]=(i+seeds[(puffs+cores+i)*4])/parcels;
      const particle=new T.InstancedBufferAttribute(seeds.slice(),4);
      const role=new T.InstancedBufferAttribute(new Float32Array(total).fill(1,puffs).fill(2,puffs,puffs+cores),1);
      particle.setUsage(T.DynamicDrawUsage);role.setUsage(T.DynamicDrawUsage);
      geometry.setAttribute('particle',particle);geometry.setAttribute('role',role);
      geometry.instanceCount=total;
      geometry.boundingSphere=new T.Sphere(new T.Vector3(x,y+17,z),sourceRadius+buoyancy*2+jet+120);
      const uniforms={
        clock, glory, billow:{value:billow}, sun:{value:sun}, fog:{value:fog}, wind:{value:new T.Vector2(1.6,.6)},
        vent:{value:new T.Vector3(x,y,z)}, form:{value:new T.Vector4(sourceRadius,buoyancy,0,jet)},
        density:{value:(outlet?.15:jet?.74:sourceRadius>9?.30:.23)*(mobile&&!jet?1.45:1)},
        runoff:{value:outlet?1:0}
      };
      const sm=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,
        vertexShader:`
          attribute vec4 particle;attribute float role;
          uniform float clock,runoff;uniform vec3 vent,sun;uniform vec2 wind;uniform vec4 form;
          varying vec2 card;varying vec3 steamPoint,sunCard;varying vec4 db;varying vec2 lit;
          float ystSurge(float b){
            return clamp(.84+.10*sin(2.3*b+vent.x)+.08*sin(5.9*b+1.7)+.08*sin(.83*b+vent.z),.55,1.08);
          }
          void main(){
            float a=particle.y*6.2831853;
            vec3 world;
            if(role>1.5){
              float high=form.w*.92*ystSurge(clock)*form.z,halfW=(3.2+form.w*.125)*(1.+particle.y*.80);
              vec3 toEye=cameraPosition-vent,right=normalize(vec3(toEye.z+.0001,0.,-toEye.x));
              float h=position.y*.5+.5;
              vec2 lean=wind*high*.055*h;
              world=vent+right*position.x*halfW+vec3(lean.x,h*(high+1.2)-1.2,lean.y);
              card=position.xy;steamPoint=world;
              db=vec4(particle.y,particle.w,3.,length(cameraPosition-world));
              lit=vec2(dot(right,sun),0.);
              sunCard=vec3(halfW,high,dot(sun,normalize(cameraPosition-world)));
              gl_Position=form.z<.02?vec4(0.,0.,3.,1.):projectionMatrix*viewMatrix*vec4(world,1.);
              return;
            }
            if(role>.5){
              float span=2.05*sqrt(form.w/4.905);
              float age=fract(clock/span+particle.x)*span;
              float surge=ystSurge(clock-age);
              // Most parcels climb near the full height; the weak ones pack the base.
              float launch=sqrt(19.62*form.w*mix(.07,1.,pow(particle.y,.62))*surge*form.z)*1.07;
              float ang=particle.w*6.2831853,slow=exp(-.14*age);
              float y=(launch+70.07)*(1.-slow)/.14-70.07*age;
              vec2 out2=vec2(cos(ang),sin(ang))*launch*(.006+.060*particle.z*particle.z);
              vec2 across=out2*(1.-slow)/.14+wind*(age-(1.-exp(-.45*age))/.45)*.34;
              across+=vec2(sin(ang*3.+age*2.1),cos(ang*5.+age*1.7))*age*age*.085;
              across+=vec2(cos(ang),sin(ang))*(.25+.5*particle.z);
              vec3 speed=vec3(out2.x*slow+wind.x*.2,(launch+70.07)*slow-70.07,out2.y*slow+wind.y*.2);
              world=vent+vec3(across.x,y,across.y);
              float p=age/span;
              float width=(.42+2.3*p*p+.5*p)*(.55+.9*particle.z)*(.55+.45*min(1.,form.w/30.));
              // Water on the way down has broken into thinner, fainter rain.
              float falling=smoothstep(2.,-16.,speed.y);
              width*=mix(1.,.66,falling);
              vec2 heading=(viewMatrix*vec4(speed,0.)).xy;
              float pace=length(heading);
              heading=pace>.3?heading/pace:vec2(0.,1.);
              // What falls back is soft mist, not drawn streaks.
              width*=mix(.80,1.35,falling);
              float stretch=width+min(3.2,pace*.10)*(1.-.45*falling);
              vec4 eye=viewMatrix*vec4(world,1.);
              eye.xy+=heading*position.y*stretch+vec2(heading.y,-heading.x)*position.x*width;
              gl_Position=(y<0.||form.z<.02)?vec4(0.,0.,3.,1.):projectionMatrix*eye;
              card=position.xy;steamPoint=world;
              db=vec4(p,particle.w,1.+falling,length(cameraPosition-world));
              vec2 side=across/max(1.2,length(across));
              lit=vec2(dot(side,sun.xz),smoothstep(0.,form.w*.3,y));
              sunCard=vec3(max(falling,smoothstep(1.2,6.5,length(across))),0.,dot(sun,normalize(cameraPosition-world)));
              return;
            }
            float erupting=step(.1,form.w)*form.z;
            float pool=1.-step(.01,form.w);
            float big=step(9.,form.x);
            float life=mix(10.,19.,particle.z)*mix(1.,.72,pool*(1.-big));
            float age=fract(clock/life+particle.x)*life;
            float born=clock-age;
            float t=age/life;
            float r=sqrt(particle.z)*form.x;
            vec2 p=vec2(cos(a),sin(a))*r*mix(mix(.45,.85,pool),1.,big);
            p+=runoff*vec2(.75,1.17)*(particle.z-.5)*18.;
            // Steam from an eruption leaves the column all the way up.
            float from=form.w*ystSurge(born)*erupting*mix(.42,1.,pow(particle.w,.75));
            float buoy=form.y*(.45+1.3*particle.w)*(1.-exp(-age/mix(6.,3.5,pool)));
            buoy*=mix(.55,1.5,erupting);
            buoy=mix(buoy,form.y*(.08+1.15*particle.w*particle.w)*pow(t,.9),pool);
            float lift=from+buoy+age*(.10+.45*erupting);
            float lag=mix(2.6,4.5,pool);
            vec2 drift=wind*(age-lag*(1.-exp(-age/lag)))*mix(.95,.72,pool);
            vec2 curl=vec2(sin(a*2.+born*.7+age*.45),cos(a*3.+born*.9+age*.38));
            vec2 off=p+curl*(.6+age*mix(.22,.42,pool)+form.x*age*.012);
            vec3 centre=vent+vec3(off.x+drift.x,lift,off.y+drift.y);
            vec3 v=normalize(cameraPosition-centre);
            vec3 right=normalize(vec3(v.z+.00001,0.,-v.x)),up=cross(v,right);
            float jetSize=(1.6+1.6*erupting+(.34+.36*erupting)*age);
            float poolSize=.7+form.x*.11+(.20+form.x*.028)*age;
            float size=mix(jetSize+form.x*.16,poolSize,pool)*(.66+.68*particle.z);
            if(form.w>.1)centre.y+=size*.2*(1.-erupting);
            float flatten=mix(1.,mix(.55,.92,smoothstep(0.,.4,t)),pool);
            world=centre+(right*position.x*mix(1.,1.25,pool)+up*position.y*flatten)*size;
            card=position.xy;steamPoint=world;
            db=vec4(t,fract(particle.y*7.31+particle.w),0.,length(cameraPosition-world));
            sunCard=vec3(dot(sun,right),dot(sun,up),dot(sun,v));
            // Puffs on the far side of the plume from the sun sit in its shade.
            vec3 nest=vec3(curl.x+cos(a)*.6,(particle.w-.5)*1.6,curl.y+sin(a)*.6);
            lit=vec2(dot(normalize(nest),sun),erupting*(particle.w-.55));
            gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
          }`,
        fragmentShader:`
          uniform float clock,density,glory;uniform vec3 sun,fog,vent;uniform vec4 form;uniform sampler2D billow;
          varying vec2 card;varying vec3 steamPoint,sunCard;varying vec4 db;varying vec2 lit;
          float ring(float angle,float radius,float width){
            float offset=(angle-radius)/width;
            return exp(-offset*offset);
          }
          void main(){
            float edge=dot(card,card);
            if(edge>1.&&db.z<2.5)discard;
            float seed=db.y,p=db.x;
            float toSun=max(0.,-sunCard.z);
            vec3 color;float opacity;
            if(db.z>2.5){
              // Water and steam climbing together: thick at the heart, torn at
              // the rim, with loose drops outside it.
              float h=card.y*.5+.5;
              vec2 at=vec2(card.x*sunCard.x/11.+seed*3.7,(h*sunCard.y-clock*13.)/15.);
              float broad=texture2D(billow,at).r,fine=texture2D(billow,at*vec2(2.7,2.1)+vec2(.37,-clock*.11)).g;
              float tuft=texture2D(billow,at*vec2(6.8,4.3)+vec2(.11,-clock*.23)).b;
              float profile=.66-.28*smoothstep(0.,.28,h)+.44*smoothstep(.34,.92,h);
              float x=abs(card.x+(broad-.5)*.95+(fine-.5)*.55+(tuft-.5)*.22);
              float mass=(1.-smoothstep(profile*.52,profile*1.08,x))*(1.-smoothstep(.66,1.,h+(broad-.5)*.70+(tuft-.5)*.18));
              // The foot is a churning skirt of water and spray.
              float skirt=(1.-smoothstep(.04,.22,h+(fine-.5)*.20+(tuft-.5)*.10))*(1.-smoothstep(.50,1.02,abs(card.x)+(broad-.5)*.6+(tuft-.5)*.4));
              mass=max(mass,skirt);
              // loose drops stay small and round as they fall outside the core
              float speck=texture2D(billow,vec2(card.x*sunCard.x/5.3+seed,(h*sunCard.y-clock*15.)/6.4)).b;
              float drops=smoothstep(.50,.80,speck*.62+broad*.38)*(1.-smoothstep(.40,1.,x))*(1.-smoothstep(.40,.80,h));
              // Heavy water drops out of the flanks and falls as ragged curtains.
              float sheet=texture2D(billow,vec2(card.x*sunCard.x/3.6+seed*2.3,(h*sunCard.y+clock*10.)/23.)).r;
              float fall=smoothstep(.50,.74,sheet*.7+tuft*.3)*smoothstep(profile*.55,profile,x)*(1.-smoothstep(profile+.10,profile+.62,abs(card.x)+(broad-.5)*.4))*(1.-smoothstep(.50,.86,h+(broad-.5)*.4));
              float bead=smoothstep(.56,.72,texture2D(billow,vec2(card.x*sunCard.x/1.7,(h*sunCard.y+clock*13.)/2.9)).g);
              float core=clamp(mass*(.62+.62*fine+.34*(tuft-.5)),0.,.97);
              opacity=mix(max(core,fall*(.30+.50*bead)),max(drops*.34,bead*fall*.55),p);
              opacity*=1.-smoothstep(.86,1.,abs(card.x));
              float light=clamp(.64+.46*lit.x*card.x/profile+1.25*(broad-.5)+.7*(fine-.5)+.5*(tuft-.5)-.18*(1.-smoothstep(.0,.3,h)),0.,1.);
              color=mix(vec3(.40,.50,.65),vec3(1.,.97,.92),light);
              color+=vec3(.26,.20,.13)*toSun*toSun*smoothstep(.3,1.1,x/profile);
            }else if(db.z>.5){
              // A thrown parcel: a bright rounded head drawing a thinning tail.
              float along=card.y*.5+.5;
              float loose=sunCard.x,body=1.-smoothstep(.15,1.,length(vec2(card.x/mix(mix(.35,1.,along),1.,loose),card.y)));
              vec3 grain=texture2D(billow,card*vec2(.21,.045)+vec2(seed*7.3,seed*3.1-clock*.05)).rgb;
              opacity=body*smoothstep(.28,.72,grain.r*.7+grain.g*.3+body*.45-p*.22)
                *(.92-.45*p)*(1.-.4*(db.z-1.))*smoothstep(0.,.03,p)*(1.-smoothstep(.82,1.,p));
              // Falling water has broken into separate fine drops.
              float fineDrops=texture2D(billow,card*vec2(.33,.47)+vec2(seed*13.,seed*5.-clock*.21)).g;
              float speck=texture2D(billow,card*vec2(1.3,1.7)+vec2(seed*5.3,seed*11.-clock*.33)).b;
              opacity*=mix(1.,smoothstep(.40,.68,fineDrops)*1.1,.30+.65*clamp(db.z-1.,0.,1.));
              opacity*=mix(1.,smoothstep(.34,.72,speck)*.55,loose);
              // Falling parcels resolve into separate beads of water.
              float beads=texture2D(billow,card*vec2(2.7,3.9)+vec2(seed*9.7,seed*2.9+clock*.61)).g;
              float near_=1.-smoothstep(90.,420.,db.w);
              opacity*=mix(1.,smoothstep(.50,.66,beads)*1.9,clamp(db.z-1.,0.,1.)*near_*.85);
              float light=.60+.34*lit.x+.55*(grain.b-.5)-.14*(1.-lit.y)+.12*card.y;
              color=mix(vec3(.34,.43,.55),vec3(.98,.93,.83),clamp(light,0.,1.));
              color+=vec3(.30,.24,.16)*toSun*toSun*(1.-body*.6);
            }else{
              float turn=seed*6.2831853+p*(seed-.5)*1.7;
              mat2 spin=mat2(cos(turn),sin(turn),-sin(turn),cos(turn));
              vec2 uv=spin*card*.115+vec2(seed*3.7,seed*9.1);
              vec3 coarse=texture2D(billow,uv+vec2(0.,clock*.004)).rgb;
              vec3 fine=texture2D(billow,uv*2.6-vec2(clock*.009,seed)).rgb;
              float grain=coarse.r*.62+coarse.g*.22+fine.b*.16;
              // Old puffs erode into separate tatters before they vanish.
              // Steam off still water is all wisps and holes; a jet's cloud is solid.
              float wisp=1.-step(.01,form.w)*form.z;
              // Bend the rim by the same eddies, so no puff shows as a disc.
              float jetting=step(.1,form.w)*form.z;
              vec2 torn=card+(vec2(fine.r,coarse.b)-.5)*(.66+.34*jetting);
              float body=(1.-dot(torn,torn))+(grain-.5)*(1.9+1.6*wisp+.7*jetting)-.22*wisp-p*p*.75+(fine.g-.5)*.7*jetting;
              float outline=smoothstep(.02,.34+.5*p,body)*(1.-smoothstep(.55,1.,edge));
              float age=smoothstep(0.,mix(.10,.24,step(.01,form.w)*form.z),p)*(1.-smoothstep(.45,1.,p));
              opacity=outline*age*density*(1.-.66*step(.01,form.w)*(1.-form.z))*(1.-smoothstep(720.,1620.,db.w));
              vec3 bend=texture2D(billow,uv+spin*sunCard.xy*.034+vec2(0.,clock*.004)).rgb;
              float slope=(coarse.r*.72+coarse.g*.28)-(bend.r*.72+bend.g*.28);
              vec3 normal=vec3(card,sqrt(max(0.,1.-edge)));
              // Fresh spray at the column is thin droplets: it passes light
              // and must not read as a shaded ball against the water.
              float spray=step(.01,form.w)*form.z*(1.-smoothstep(.10,.45,p));
              opacity*=1.-.40*spray;
              float light=.47+.40*dot(normal,sunCard)*(1.-.75*spray)+1.25*slope*(1.-.6*toSun)+.40*lit.x+.34*lit.y+.12*(fine.r-.5)+.34*spray*toSun;
              light=clamp(light,0.,1.);
              color=mix(vec3(.33,.42,.54),vec3(1.00,.93,.80),light*light*(3.-2.*light));
              // Against the sun the thin margins blaze and the thick core greys.
              float rim=toSun*toSun*(1.-smoothstep(.15,.95,body))*smoothstep(.15,.85,edge);
              color=mix(color,color*.86,toSun*smoothstep(.4,1.,body)*(1.-spray));
              color+=vec3(.75,.58,.36)*rim*rim*.8;
              if(form.x>9.){
                vec3 above=steamPoint-vent;
                float height=max(0.,above.y);
                float reach=1.-smoothstep(.44,1.94,length(above.xz)/form.x);
                vec3 vapour=mix(vec3(.42,.65,.80),vec3(.22,.85,.86),grain);
                color*=mix(vec3(1.),vapour,reach*exp(-height*.065));
              }
              // Backscatter is visible only in droplets along the antisolar
              // sightline. It moves with the observer rather than the plume card.
              float back=dot(normalize(cameraPosition-steamPoint),sun);
              if(back>.959&&glory>.0){
                float angle=degrees(acos(min(1.,back)));
                vec3 ringLight=vec3(.12,.20,.39)*ring(angle,4.45,1.02)
                  +vec3(.11,.34,.16)*ring(angle,5.55,.81)
                  +vec3(.49,.18,.08)*ring(angle,6.82,1.15)
                  +vec3(.22,.16,.16)*ring(angle,10.4,1.16);
                color+=ringLight*glory*(1.-smoothstep(150.,460.,db.w))*(.35+.65*grain);
              }
            }
            // Nothing is cut square where a card meets the ground.
            opacity*=smoothstep(-.3,1.1+form.x*.04,steamPoint.y-vent.y);
            // A lens inside the cloud loses the card that would fill it.
            opacity*=smoothstep(1.,6.,db.w);
            color=mix(color,fog,1.-exp(-db.w*.000068));
            if(opacity<.004)discard;
            gl_FragColor=vec4(color,opacity);
            #include <colorspace_fragment>
          }`});
      const stampsMesh=new T.Mesh(geometry,sm);
      stampsMesh.name = 'Yellowstone · windborne steam · '+name;
      stampsMesh.renderOrder=7;
      scene.add(stampsMesh);
      // Old Faithful's wet ground and run-off are part of the sinter itself.
      if(jet&&name!=='faithful')soak(name,x,z,10+jet*.34,uniforms);
      entries.push({x,y,z,name,period,offset,jet,stampsMesh,uniforms,seeds,particle,role,puffs,parcels,
        order:new Uint16Array(puffs+1),drawn:new Uint16Array(puffs+1),range:new Float64Array(puffs+1),water});
    }
    // Spray keeps the crust round a geyser dark, stained and shining.
    function soak(name,x,z,radius,steamUniforms){
      const rings=8,around=44,points=[],far=[],ix=[];
      for(let r=0;r<=rings;r++)for(let k=0;k<=around;k++){
        const a=k/around*6.2831853,d=radius*r/rings,px=x+d*Math.cos(a),pz=z+d*Math.sin(a);
        points.push(px,ground(px,pz)+.14,pz);far.push(d*Math.cos(a)/radius,d*Math.sin(a)/radius);
      }
      for(let r=0;r<rings;r++)for(let k=0;k<around;k++){
        const i=r*(around+1)+k,j=i+around+1;ix.push(i,i+1,j,j,i+1,j+1);
      }
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(points,3));
      g.setAttribute('spread',new T.Float32BufferAttribute(far,2));g.setIndex(ix);g.computeBoundingSphere();
      const wet=new T.ShaderMaterial({uniforms:{billow:steamUniforms.billow,fog:steamUniforms.fog},
        transparent:true,depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4,
        vertexShader:`attribute vec2 spread;varying vec2 reach;varying vec3 at;
          void main(){reach=spread;at=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
        fragmentShader:`uniform sampler2D billow;uniform vec3 fog;varying vec2 reach;varying vec3 at;
          void main(){
            float broad=texture2D(billow,at.xz/31.).r,fine=texture2D(billow,at.xz/7.3+.31).g;
            float angle=atan(reach.y,reach.x+.00001),run=texture2D(billow,vec2(angle*.9549,length(reach)*.23)).b;
            float soaked=1.-smoothstep(.20,1.,length(reach)+(broad-.5)*.85+(run-.5)*1.05+(fine-.5)*.45);
            if(soaked<.01)discard;
            float grit=texture2D(billow,at.xz/1.9+.57).b;
            vec3 color=mix(vec3(.085,.080,.072),vec3(.21,.17,.12),smoothstep(.38,.68,fine*.65+grit*.35));
            float low=1.-abs(normalize(cameraPosition-at).y);
            // Standing films take the sky; knobs of crust break them up.
            float film=smoothstep(.40,.62,broad*.6+grit*.4);
            color=mix(color,vec3(.33,.41,.55),film*clamp(.10+.75*low*low*low,0.,.70));
            color=mix(color,fog,1.-exp(-distance(cameraPosition,at)*.000068));
            gl_FragColor=vec4(color,soaked*.66);
            #include <colorspace_fragment>
          }`});
      const mesh=new T.Mesh(g,wet);mesh.name='Yellowstone · soaked ground at '+name;mesh.renderOrder=1;scene.add(mesh);
    }
    // Puffs are blended back to front, with the water column as one item among
    // them, so near steam veils the jet and far steam stays behind it.
    function sortBackToFront(v,eye,t){
      const {puffs,parcels,water,seeds,order,range}=v,wind=v.uniforms.wind.value,form=v.uniforms.form.value;
      const pool=v.jet?0:1,big=form.x>9;
      for(let i=0;i<puffs;i++){
        const px=seeds[i*4],py=seeds[i*4+1],pz=seeds[i*4+2],pw=seeds[i*4+3];
        const life=(10+9*pz)*(pool&&!big?.72:1),age=((t/life+px)%1)*life,lag=pool?4.5:2.6;
        const drift=(age-lag*(1-Math.exp(-age/lag)))*(pool?.72:.95),r=Math.sqrt(pz)*form.x*(big?1:pool?.85:.45);
        const dx=v.x+Math.cos(py*6.2831853)*r+wind.x*drift-eye.x;
        const dz=v.z+Math.sin(py*6.2831853)*r+wind.y*drift-eye.z;
        const dy=v.y+(v.jet?v.jet*form.z*(.16+.81*Math.pow(pw,.7)):form.y*(.18+1.5*pw*pw)*age/life)-(eye.y??v.y);
        range[i]=dx*dx+dy*dy+dz*dz;order[i]=i;
      }
      range[puffs]=parcels?(v.x-eye.x)**2+(v.y+v.jet*.45-(eye.y??v.y))**2+(v.z-eye.z)**2:-1;order[puffs]=puffs;
      order.sort((a,b)=>range[b]-range[a]);
      if(order.every((i,k)=>i===v.drawn[k]))return;
      v.drawn.set(order);
      let at=0;
      for(const i of order){
        const count=i===puffs?water:1,from=i===puffs?puffs:i;
        v.particle.array.set(seeds.subarray(from*4,(from+count)*4),at*4);
        v.role.array.fill(i===puffs?1:0,at,at+count);
        if(i===puffs)v.role.array.fill(2,at,at+water-parcels);
        at+=count;
      }
      v.particle.needsUpdate=v.role.needsUpdate=true;
    }
    for(const [id,key,radius,rise,period,offset,jet] of ventOptions){
      if(info[key])add(id,info[key],radius,rise,period,offset,jet);
    }
    // The source is traced across the warm outwash, with the denser plume to
    // the north of the spring and a clear view onto the colored southern mat.
    const mid=info.prismatic;
    add('prismatic north mat',[mid[0]+24,mid[1]-17],14,12,0,0,0);
    add('excelsior runoff',info.runoff,6,8,0,0,0);
    const sample={};
    return {
      setGlory(enabled){glory.value=enabled?1:0;},
      cycle(name,t){
        const e=entries.find(v=>v.name===name);
        if(!e?.period)return {power:0,phase:0};
        const phase=((e.offset+t)%e.period+e.period)%e.period;
        return {phase,power:smooth(0,8,phase)*(1.-smooth(78,111,phase))};
      },
      update(t,player,field) {
        clock.value=t;
        for(const v of entries){
          v.stampsMesh.visible=Math.hypot(player.x-v.x,player.z-v.z)<1560;
          if(!v.stampsMesh.visible)continue;
          const f=field?.sample(v.x,v.y+3,v.z,t,sample);
          v.uniforms.wind.value.set(clamp((f?.windX??1.9)*.58,-5.0,5.0),clamp((f?.windZ??.8)*.58,-5.0,5.0));
          v.uniforms.form.value.z=this.cycle(v.name,t).power;
          sortBackToFront(v,player,t);
        }
      }
    };
  }

  window.makeYellowstoneFeatures = async function makeYellowstoneFeatures(T,scene,meta,elevation,river,sun,fog,loader){
    const pts=meta.landmarks;
    for(const [name,loc] of [
      ['Castle Geyser',[-1010,-382]],['Beehive Geyser',[-424,-307]],['Anemone Geyser',[-392,-319]],
      ['Grand Geyser',[-727,-573]],['Giant Geyser',[-970,-1097]],['Sawmill Geyser',[-752,-511]],
      ['Lone Star Geyser',[2467,3827]]
    ])pts[name]??=loc;
    const meshes=await Promise.all(scans.map(async ([stem,key])=>{
      if(stem==='castle'&&window.prepareCastleSurface){
        try{
          const surface=await window.prepareCastleSurface(T,scene,loader,river.terrainAt);
          return {key,geo:true,mesh:surface.mesh,range:surface.range,surface};
        }catch(error){console.warn('Castle Geyser uses its original scan.',error);}
      }
      return surveyedSurface(T,scene,loader,elevation,pts,stem,key);
    }));
    const castle=meshes.find(q=>q.key==='Castle Geyser');
    if(castle.geo){
      const {min,max}=castle.range;
      pts['Castle Geyser']=[(min.x+max.x)*.5,(min.z+max.z)*.5];
    }
    const buildings=architecture(T,scene,meta,elevation,loader);
    const steam=condensate(T,scene,elevation,meta.vent?{...pts,faithful:meta.vent}:pts,sun,fog,river,loader);
    const mound=meshes.find(q=>q.mound);
    return {...buildings,mound,castleSurface:castle.surface??null,cycle:steam.cycle,setGlory:steam.setGlory,update(_dt,t,player,wind){steam.update(t,player,wind);}};
  };
})();
