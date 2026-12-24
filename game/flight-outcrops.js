// Scanned analogues of loose rock and exposed faces, fitted into the native
// terrain. Each mineral surface uses its own captured texture coordinates.
// Ice-scoured grey gneiss: the scan supplies the grain only. Pale and black
// lichen sit in ragged rosettes, and moss creeps over the level parts.
window.aerieGneiss=`
  float aerieGneissNoise(vec3 p){
    vec3 i=floor(p),f=p-i;f=f*f*(3.-2.*f);
    #define AERIE_GNEISS_H(o) fract(sin(dot(mod(i+o,289.),vec3(12.9898,78.233,37.719)))*43758.5453)
    return mix(mix(mix(AERIE_GNEISS_H(vec3(0.,0.,0.)),AERIE_GNEISS_H(vec3(1.,0.,0.)),f.x),mix(AERIE_GNEISS_H(vec3(0.,1.,0.)),AERIE_GNEISS_H(vec3(1.,1.,0.)),f.x),f.y),
               mix(mix(AERIE_GNEISS_H(vec3(0.,0.,1.)),AERIE_GNEISS_H(vec3(1.,0.,1.)),f.x),mix(AERIE_GNEISS_H(vec3(0.,1.,1.)),AERIE_GNEISS_H(vec3(1.,1.,1.)),f.x),f.y),f.z);
  }
  vec3 aerieGneissSkin(vec3 scan,vec3 p,float up,float water){
    float grain=dot(scan,vec3(.2126,.7152,.0722));
    float px=length(fwidth(p));
    float broad=aerieGneissNoise(p*.45),mid=aerieGneissNoise(p*1.7+9.);
    float fine=mix(.5,aerieGneissNoise(p*6.3+31.),1.-smoothstep(.06,.2,px));
    vec3 rock=vec3(grain)*vec3(.91,1.0,1.04)*(1.+.45*mid);
    rock=mix(rock,vec3(grain*.8+.055)*vec3(1.32,1.55,1.38),.85*smoothstep(.54,.64,broad*.5+mid*.32+fine*.18));
    rock*=1.-.5*smoothstep(.63,.71,aerieGneissNoise(p*.9+57.)*.72+fine*.28);
    float moss=smoothstep(.56,.66,aerieGneissNoise(p*.62+113.)*.66+mid*.18+fine*.16)
      *smoothstep(.55,.88,up)*smoothstep(water+1.2,water+2.2,p.y);
    vec3 turf=vec3(grain)*mix(vec3(.45,.72,.36),vec3(.82,1.02,.55),fine)*(.75+.5*mid);
    return mix(rock,turf,moss);
  }
  // One exposure for every stone: grey, warm only where the low sun reaches it.
  vec3 aerieGneissLit(vec3 lit,float facing){
    float y=dot(lit,vec3(.2126,.7152,.0722));
    return mix(lit,y*mix(vec3(.93,1.,1.10),vec3(1.17,.99,.80),smoothstep(.05,.75,facing)),.70);
  }
`;
// The same for stones lit by the scene's own orange sun and violet sky.
window.aerieGneissOut=`
  #if NUM_DIR_LIGHTS > 0
  outgoingLight+=diffuseColor.rgb*vec3(.17,.18,.22);
  outgoingLight=aerieGneissLit(outgoingLight,dot(normal,directionalLights[0].direction));
  #endif
  #include <opaque_fragment>`;
window.makeFlightOutcrops=async function(T,scene,world,params,touch){
  const warm=['canyon','crater','yellowstone','yosemite'].includes(world.region);
  const ids=warm?['namaqualand_cliff_02','namaqualand_boulder_02']:['coastal_cliff_02','boulder_01'];
  const palette={canyon:[1.21,.72,.51],crater:[.81,.84,.88],yellowstone:[.94,.87,.78],yosemite:[.97,.97,.98],
    lofoten:[.80,.79,.76],swiss:[.90,.93,.94],alaska:[.82,.88,.91]};
  // The rock scans and their supporting sandstone share the same solar horizon.
  const canyonLight=world.region==='canyon'&&world.shadedStone&&world.rockLight;
  const tint=palette[world.region]||[.86,.89,.88];
  const regionDark=world.region==='acadia'?.38:world.region==='lofoten'?.83:1;
  const group=new T.Group();group.name='Scanned rock exposures';
  const forms=[],textures=[],materials=[],halfSpans=[],assetURL=name=>window.aerieAssetURL?.(name)||name;
  const batches=new Map(),tiles=new Map(),bin=60,block=bin*3;
  const profile=window.aerieCanopyProfile(world),height=world.elevation||world.height;
  const reach=touch?760:1220,bounds=world.bounds;
  const levels=[[],[]];let lastEye=new T.Vector3(Infinity,Infinity,Infinity),lastFocal=0;
  function dispose(){
    group.removeFromParent();for(const b of batches.values())b.dispose();
    for(const list of forms)for(const g of list||[])g.dispose();
    for(const m of materials)m?.dispose();for(const tex of textures)tex.dispose();
    tiles.clear();batches.clear();
  }
  // Keep triangles in a two-dimensional index so contact follows the original
  // undercuts and ledges in the close mesh at every visual level of detail.
  function collision(g){
    const pos=g.attributes.position.array,index=g.index.array,div=16,table=Array.from({length:div*div},()=>[]);
    const cell=x=>Math.max(0,Math.min(div-1,Math.floor((x+.5)*div)));
    for(let i=0;i<index.length;i+=3){
      const a=index[i]*3,b=index[i+1]*3,c=index[i+2]*3;
      const dx=pos[b]-pos[a],dz=pos[b+2]-pos[a+2],ex=pos[c]-pos[a],ez=pos[c+2]-pos[a+2];
      const det=dx*ez-dz*ex;if(det>=-.0000001)continue;
      const v=[pos[a],pos[a+2],pos[a+1],dx,dz,ex,ez,1/det,pos[b+1]-pos[a+1],pos[c+1]-pos[a+1]];
      const left=cell(Math.min(pos[a],pos[b],pos[c])),right=cell(Math.max(pos[a],pos[b],pos[c]));
      const top=cell(Math.min(pos[a+2],pos[b+2],pos[c+2])),bottom=cell(Math.max(pos[a+2],pos[b+2],pos[c+2]));
      for(let z=top;z<=bottom;z++)for(let x=left;x<=right;x++)table[z*div+x].push(v);
    }
    const topAt=(x,z)=>{
      let y=-Infinity;
      for(const v of table[cell(z)*div+cell(x)]){
        const px=x-v[0],pz=z-v[1],u=(px*v[6]-pz*v[5])*v[7],w=(v[3]*pz-v[4]*px)*v[7];
        if(u>=0&&w>=0&&u+w<=1)y=Math.max(y,v[2]+u*v[8]+w*v[9]);
      }
      return y;
    };
    const box=g.boundingBox,halfX=Math.max(-box.min.x,box.max.x),halfZ=Math.max(-box.min.z,box.max.z);
    const side=64,edge=new Float32Array(side*side);
    for(let j=1;j<side-1;j++)for(let i=1;i<side-1;i++){
      const x=(2*i/(side-1)-1)*halfX,z=(2*j/(side-1)-1)*halfZ;
      if(Number.isFinite(topAt(x,z)))edge[j*side+i]=1000;
    }
    const sx=2*halfX/(side-1),sz=2*halfZ/(side-1),dia=Math.hypot(sx,sz);
    for(let k=0;k<2;k++)for(let y=1;y<side-1;y++)for(let x=1;x<side-1;x++){
      const i=k?side-1-x:x,j=k?side-1-y:y,at=j*side+i,sign=k?1:-1;
      edge[at]=Math.min(edge[at],edge[at+sign]+sx,edge[at+sign*side]+sz,
        edge[at+sign*(side+1)]+dia,edge[at+sign*(side-1)]+dia);
    }
    function rim(x,z){
      const u=Math.max(0,Math.min(side-1.001,(x/halfX+1)*.5*(side-1)));
      const v=Math.max(0,Math.min(side-1.001,(z/halfZ+1)*.5*(side-1)));
      const i=Math.floor(u),j=Math.floor(v),k=i+j*side,a=u-i,b=v-j;
      return (1-b)*((1-a)*edge[k]+a*edge[k+1])+b*((1-a)*edge[k+side]+a*edge[k+side+1]);
    }
    return {topAt,rim,halfX,halfZ};
  }
  const contacts=[];
  async function loadModel(id,k){
    const loader=new T.TextureLoader(new T.LoadingManager());
    // Record ownership on resolution so a partial or failed load is disposable.
    const jobs=await Promise.allSettled([window.aerieFlightForms.read(T,id).then(g=>forms[k]=g),
      ...['','-normal'].map(suffix=>loader.loadAsync(assetURL('flight-objects/'+id+suffix+'.webp')).then(t=>{textures.push(t);return t;}))]);
    const failed=jobs.find(r=>r.status==='rejected');if(failed)throw failed.reason;
    const geo=forms[k],map=jobs[1].value,norm=jobs[2].value,contact=contacts[k]=collision(geo[0]);
    halfSpans[k]=new T.Vector2(contact.halfX,contact.halfZ);
    for(const g of geo){
      const p=g.attributes.position,edges=new Uint8Array(p.count);
      for(let j=0;j<p.count;j++)edges[j]=Math.round(255*T.MathUtils.smoothstep(contact.rim(p.getX(j),p.getZ(j)),0,k?.047:.044));
      g.setAttribute('scanRim',new T.BufferAttribute(edges,1,true));
    }
    for(const t of [map,norm]){t.flipY=false;t.anisotropy=touch?2:4;t.needsUpdate=true;}
    const shader=new T.ShaderMaterial({alphaToCoverage:true,stencilWrite:true,stencilRef:1,stencilZPass:T.ReplaceStencilOp,uniforms:{...params,scan:{value:map},scanNormal:{value:norm},
      footprint:{value:halfSpans[k]},mineralTint:{value:new T.Vector3(...tint).multiplyScalar(regionDark)}},
      vertexShader:`
        varying vec2 st;varying vec3 wp,wn;varying float seam;
        uniform vec2 footprint;attribute float scanRim;attribute vec3 groundNorth,groundMiddle,groundSouth;
        ${canyonLight?'uniform sampler2D rockHorizon;':''}
        float along(vec3 row,float f){return mix(mix(row.x,row.y,min(f,1.)),row.z,max(0.,f-1.));}
        void main(){st=uv;seam=scanRim;wp=(instanceMatrix*vec4(position,1.)).xyz;
          vec2 q=clamp(position.xz/footprint+1.,0.,2.);
          float bed=along(vec3(along(groundNorth,q.x),along(groundMiddle,q.x),along(groundSouth,q.x)),q.y);
          wp.y=bed+(position.y*instanceMatrix[1].y)*mix(.16,1.,scanRim)-instanceMatrix[1].y*${k?'.093':'.112'};

          ${canyonLight?`
          // Past arm's reach a block in the wall's shade reads as a lamp on it, so it
          // sinks to nothing there: drawn far off only where the sun reaches.
          vec3 cwSeat=instanceMatrix[3].xyz;
          float cwFar=smoothstep(105.,150.,distance(cameraPosition,cwSeat));
          float cwSunny=smoothstep(.50,.80,texture2D(rockHorizon,vec2(cwSeat.x,-cwSeat.z)/6400.+.5).b);
          wp=mix(wp,cwSeat,cwFar*(1.-cwSunny));`:''}
          mat3 basis=mat3(instanceMatrix);
          wn=normalize(basis*(normal/vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]))));
          gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
        }`,
      fragmentShader:`
        ${world.region==='lofoten'?window.aerieGneiss:''}
        ${canyonLight?'uniform sampler2D rockHorizon;'+world.shadedStone:''}
        uniform sampler2D scan,scanNormal;uniform vec3 mineralTint,landscapeSun,landscapeSky,landscapeBeam,landscapeAir;
        varying vec2 st;varying vec3 wp,wn;varying float seam;
        void main(){
          vec3 dx=dFdx(wp),dy=dFdy(wp),actual=normalize(cross(dx,dy));
          vec3 n=normalize(mix(actual,normalize(wn),.60*seam));
          float coverage=smoothstep(.045,.32,seam);
          if(coverage<.04)discard;
          vec2 u=dFdx(st),v=dFdy(st);
          vec3 a=cross(dy,n),b=cross(n,dx),s=a*u.x+b*v.x,t=a*u.y+b*v.y;
          float inv=inversesqrt(max(1.e-12,max(dot(s,s),dot(t,t))));
          vec3 detail=texture2D(scanNormal,st).xyz*2.-1.;
          n=normalize(n*detail.z+inv*(s*detail.x+t*detail.y)*.73);
          vec3 pigment=texture2D(scan,st).rgb;
          vec3 stone=pow(max(pigment,vec3(.001)),vec3(2.2))*mineralTint;
          ${world.region==='lofoten'&&!k?'// The cliff scan is dark and runs with drips; keep its shape, wear the wall\'s grey.\n          stone=mix(stone,vec3(.14),.75);':''}
          ${world.region==='lofoten'?`stone=aerieGneissSkin(stone,wp,n.y,${(world.waterLevel||0).toFixed(2)});`:''}
          ${world.region==='alaska'?'stone=mix(stone,vec3(dot(stone,vec3(.30,.56,.14)))*vec3(.97,1.,1.05),.85);':''}
          ${world.region==='yosemite'?'// The scans are orange desert stone; Sierra talus is pale grey granite.\n          stone=mix(stone,vec3(dot(stone,vec3(.30,.56,.14)))*vec3(.98,1.,1.03),.93)*.92;':''}
          ${world.region==='swiss'&&k?'// The boulder scan is orange-brown; Oeschinen rockfall is pale grey limestone.\n          stone=mix(stone,vec3(dot(stone,vec3(.30,.56,.14))*1.3)*vec3(.98,1.,1.025),.92);':''}
          float occ=.58+.36*max(0.,n.y),sun=max(0.,dot(n,landscapeSun));
          vec3 c=stone*(landscapeSky*(.56+.37*occ)+landscapeBeam*(.09+.85*sun));
          ${world.region==='lofoten'?'c=aerieGneissLit(c,dot(n,landscapeSun));':''}
          ${canyonLight?`
          vec2 chart=vec2(wp.x,-wp.z)/6400.+.5;
          float reach=1.-smoothstep(2960.,3195.,max(abs(wp.x),abs(wp.z)));
          float light=mix(1.,texture2D(rockHorizon,clamp(chart,0.,1.)).b,reach);`:''}
          float d=length(cameraPosition-wp);
          gl_FragColor=vec4(mix(c,landscapeAir,.35*(1.-exp(-d*.00017))),coverage);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          ${canyonLight?`gl_FragColor.rgb=mix(cwShadedStone(stone,max(0.,n.y),d),gl_FragColor.rgb,light);
          // The walls here are grey-red Navajo sandstone, not the scan's orange.
          gl_FragColor.rgb=mix(gl_FragColor.rgb,dot(gl_FragColor.rgb,vec3(.3,.59,.11))*vec3(1.17,.95,.92),.62)*(1.+.15*light);`:''}
        }`});
    if(canyonLight)shader.uniforms.rockHorizon=canyonLight;
    materials[k]=shader;
  }
  const loaded=await Promise.allSettled(ids.map(loadModel)),failure=loaded.find(r=>r.status==='rejected');
  if(failure){dispose();throw failure.reason;}
  scene.add(group);
  function jitter(a,b,salt){
    let n=Math.imul(a,0x1f123bb5)^Math.imul(b,0x6c8e9cf5)^Math.imul(salt,0x165667b1);
    n=Math.imul(n^(n>>>16),0x45d9f3b);return ((n^(n>>>16))>>>0)/4294967296;
  }
  // A loose block cannot rest on a wall: draped down one it became a straight orange stripe.
  const perched=(patch,w)=>world.region==='swiss'&&Math.max(...patch)-Math.min(...patch)>1.2*w;
  function managed(x,z,y,width){
    const c=profile.landAt(x,z);
    return [4,5,7,8,9,10].includes(c)||world.openRoadAt?.(x,z,width*.5)||
      world.blocksLooseStone?.(x,z)||(world.buildings?.clearance(x,z)??-Infinity)>y+.35||world.habitat?.wet?.(x,z,y)||world.glacierDistance?.(x,z)>0||
      Number.isFinite(world.channelWater?.(x,z))||y<(world.waterLevel??-Infinity)+.35||
      ((world.clearance||world.height)(x,z)-y>1.5);
  }
  function populate(i,j){
    const key=i+','+j;if(tiles.has(key))return tiles.get(key);
    const rocks=[];tiles.set(key,rocks);
    for(let v=0;v<3;v++)for(let u=0;u<3;u++){
      const cx=i*3+u,cz=j*3+v;
      const r=s=>jitter(cx,cz,s);
      const x=(cx+.12+.76*r(1))*bin,z=(cz+.12+.76*r(2))*bin;
      if(bounds&&(x<bounds.minX||x>bounds.maxX||z<bounds.minZ||z>bounds.maxZ))continue;
      const y=height(x,z),land=profile.landAt(x,z);
      if(!Number.isFinite(y)||[4,5,7,8,9,10].includes(land))continue;
      const dx=(height(x+6,z)-height(x-6,z))/12,dz=(height(x,z+6)-height(x,z-6))/12;
      const slope=Math.hypot(dx,dz);
      // Flat forest floors and sand terraces stay open. Bare banks, breaking
      // slopes and exposed shelves have distinct directions and block sizes.
      const cliff=slope>(land===6?.48:.80)&&slope<3.5&&r(3)<.70;
      const talus=land===6?slope>.075&&r(4)<.79:slope>.28&&r(4)<(land===1?.26:.48);
      if((!cliff&&!talus)||(cliff&&world.region==='alaska')||managed(x,z,y,1))continue;
      const kind=cliff?0:1,width=cliff?(17+35*r(6)):(2.3+6.5*r(6)**1.7);
      const yaw=cliff?Math.atan2(-dx,-dz)+(r(7)-.5)*.50:r(7)*Math.PI*2;
      const c=Math.cos(yaw),s=Math.sin(yaw),vertical=width*(cliff?.76+.34*r(8):.67+.40*r(8));
      const depth=width*(.90+.21*r(9));
      // The top and foot of the scan intersect the surveyed slope. Reject
      // unnaturally unsupported ends and footprints crossing developed land.
      const left=height(x-c*width*.31,z+s*width*.31),right=height(x+c*width*.31,z-s*width*.31);
      const low=Math.min(left,right);
      if(low<y-width*(cliff?.28:.35)||managed(x-c*width*.31,z+s*width*.31,left,width*.16)||
        managed(x+c*width*.31,z-s*width*.31,right,width*.16))continue;
      const support=[],ext=halfSpans[kind];
      for(let iz=-1;iz<=1;iz++)for(let ix=-1;ix<=1;ix++){
        const u=ix*ext.x*width,v=iz*ext.y*depth;
        support.push(height(x+c*u+s*v,z-s*u+c*v));
      }
      // Reject cliff breaks that a 3 x 3 ground patch cannot follow. This
      // keeps deeply incised channels and vertical survey discontinuities open.
      let gap=0;
      for(let iz=0;iz<2;iz++)for(let ix=0;ix<2;ix++){
        const u=(ix-.5)*ext.x*width,v=(iz-.5)*ext.y*depth,k=iz*3+ix;
        const fit=(support[k]+support[k+1]+support[k+3]+support[k+4])*.25;
        gap=Math.max(gap,Math.abs(fit-height(x+c*u+s*v,z-s*u+c*v)));
      }
      if(gap>width*(cliff?.070:.10))continue;
      const base=y-vertical*(cliff?.112:.093);
      const matrix=new T.Matrix4().makeRotationY(yaw).scale(new T.Vector3(width,vertical,depth)).setPosition(x,base,z);
      if(!(kind&&perched(support,width)))rocks.push({x,y:base,z,width,vertical,depth,c,s,kind,matrix,support,lod:-1});
      // Rockfall accumulates below the mapped break in slope. A group shares a
      // source face and fall line; each boulder has independent fit and collision.
      if(cliff||land===6&&slope>.13&&r(47)>.36){
        const count=cliff?5:3,downX=-dx/Math.max(.02,slope),downZ=-dz/Math.max(.02,slope);
        for(let n=0;n<count;n++){
          const dist=(cliff?width*.32:3)+2+11*r(51+4*n),spread=(r(52+4*n)-.5)*(cliff?width*.95:15);
          const tx=x+downX*dist-downZ*spread,tz=z+downZ*dist+downX*spread;
          if(Math.floor(tx/block)!==i||Math.floor(tz/block)!==j)continue;
          const ty=height(tx,tz),w=(cliff?2.0:1.3)+(cliff?6.5:3.9)*r(53+4*n)**1.6;
          if(!Number.isFinite(ty)||managed(tx,tz,ty,w))continue;
          const a=r(54+4*n)*6.28318,cs=Math.cos(a),sn=Math.sin(a),h=w*(.54+.31*r(91+n)),d=w*(.75+.31*r(98+n)),patch=[];
          for(let iz=-1;iz<=1;iz++)for(let ix=-1;ix<=1;ix++){
            const u=ix*halfSpans[1].x*w,v=iz*halfSpans[1].y*d;
            patch.push(height(tx+cs*u+sn*v,tz-sn*u+cs*v));
          }
          if(Math.abs((patch[0]+patch[2]+patch[6]+patch[8])*.25-ty)>.22*w||perched(patch,w))continue;
          const bed=ty-h*.093,transform=new T.Matrix4().makeRotationY(a).scale(new T.Vector3(w,h,d)).setPosition(tx,bed,tz);
          rocks.push({x:tx,y:bed,z:tz,width:w,vertical:h,depth:d,c:cs,s:sn,kind:1,matrix:transform,support:patch,lod:-1});
        }
      }
    }
    return rocks;
  }
  function update(eye,focal){
    if(lastEye.distanceToSquared(eye)<144&&Math.abs(focal-lastFocal)<Math.max(1,.035*focal))return;
    lastEye.copy(eye);lastFocal=focal;
    const cx=Math.floor(eye.x/block),cz=Math.floor(eye.z/block),outer=Math.ceil(reach/block);
    const keep=new Set();for(const l of levels){l.length=3;for(let i=0;i<3;i++)l[i]=[];}
    for(let j=cz-outer;j<=cz+outer;j++)for(let i=cx-outer;i<=cx+outer;i++){
      const dx=Math.max(i*block-eye.x,eye.x-(i+1)*block,0),dz=Math.max(j*block-eye.z,eye.z-(j+1)*block,0);
      if(dx*dx+dz*dz>reach*reach)continue;
      keep.add(i+','+j);
      for(const obj of populate(i,j)){
        const distance=Math.hypot(obj.x-eye.x,obj.y-eye.y,obj.z-eye.z);
        if(distance>reach){obj.lod=-1;continue;}
        const px=focal*obj.width/Math.max(1,distance);
        let lod=px>(obj.lod===0?79:92)?0:px>(obj.lod===1?21:25)?1:px>(obj.lod===2?3.1:4)?2:-1;
        // Lofoten: the coarse face only breaks the surface in small jagged
        // slivers, which read as dark scribbles on the fjord walls. On the
        // caldera's scree they read as flat brown stamps.
        if((world.region==='lofoten'||world.region==='crater')&&obj.kind===0&&lod===2)lod=-1;
        obj.lod=lod;if(lod>=0)levels[obj.kind][lod].push(obj);
      }
    }
    for(const key of tiles.keys())if(!keep.has(key))tiles.delete(key);
    levels.forEach((arr,k)=>arr.forEach((list,lod)=>{
      const key=3*k+lod;let mesh=batches.get(key);
      if(!list.length){if(mesh)mesh.visible=false;return;}
      if(!mesh||mesh.instanceMatrix.count<list.length){
        if(mesh){group.remove(mesh);mesh.dispose();}
        const capacity=2**Math.ceil(Math.log2(Math.max(4,list.length))),g=forms[k][lod];
        for(const name of ['groundNorth','groundMiddle','groundSouth'])g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(3*capacity),3).setUsage(T.DynamicDrawUsage));
        mesh=new T.InstancedMesh(g,materials[k],capacity);mesh.renderOrder=1;
        mesh.name='Scanned '+(k?'boulders':'cliff faces')+' · '+['near','middle','far'][lod];
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;group.add(mesh);batches.set(key,mesh);
        // These stones arrive after the weather has walked the scene: ask for the
        // same cloud shade as the wall, or they glow through it.
        if(canyonLight)world.receiveWeather?.(mesh);
      }
      const ground=['groundNorth','groundMiddle','groundSouth'].map(name=>mesh.geometry.attributes[name]);
      list.forEach((r,i)=>{mesh.setMatrixAt(i,r.matrix);for(let j=0;j<3;j++)ground[j].setXYZ(i,...r.support.slice(3*j,3*j+3));});
      for(const a of ground)a.needsUpdate=true;mesh.count=list.length;mesh.visible=true;mesh.instanceMatrix.needsUpdate=true;
    }));
  }
  function clearance(x,z){
    let high=-Infinity;
    for(let j=Math.floor((z-31)/block);j<=Math.floor((z+31)/block);j++)for(let i=Math.floor((x-31)/block);i<=Math.floor((x+31)/block);i++){
      for(const r of populate(i,j)){
        const dx=x-r.x,dz=z-r.z,px=(r.c*dx-r.s*dz)/r.width,pz=(r.s*dx+r.c*dz)/r.depth;
        if(Math.abs(px)>.501||Math.abs(pz)>.501)continue;
        const capture=contacts[r.kind],relative=capture.topAt(px,pz);
        if(!Number.isFinite(relative))continue;
        const edge=T.MathUtils.smoothstep(capture.rim(px,pz),0,r.kind?.047:.044);
        const u=T.MathUtils.clamp(px/capture.halfX+1,0,2),v=T.MathUtils.clamp(pz/capture.halfZ+1,0,2);
        const ix=Math.min(1,Math.floor(u)),iz=Math.min(1,Math.floor(v)),k=ix+iz*3,fx=u-ix,fz=v-iz,a=r.support;
        const bed=(1-fz)*((1-fx)*a[k]+fx*a[k+1])+fz*((1-fx)*a[k+3]+fx*a[k+4]);
        if(edge>.045)high=Math.max(high,bed+r.vertical*(relative*(.16+.84*edge)-(r.kind?.093:.112)));
      }
    }
    return high;
  }
  return {update,clearance,dispose,
    perchSpecimen(){const u=materials[1]?.uniforms;return u&&contacts[1]?{surface:contacts[1],tint:u.mineralTint.value}:null;}
  };
};
