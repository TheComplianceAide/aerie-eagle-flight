// The regional crown field owns one stable, world-fixed specimen per tree.
window.makeLandscapeCanopy=function(T,scene,world,params,surveyGLSL,touch,textures,survey) {
  const grid=world.treeGrid;
  if(!textures||(!grid?.cell&&!survey))return null;
  const firs=world.firTrees?new WeakSet(world.firTrees):null;
  const reach=touch?1020:1680,span=320,extent=Math.ceil(reach/span)+1;
  let base=window.aerieWoodland.geometry(T);
  const boughs=scene.userData.hardwoodBoughs;
  let material=window.aerieWoodland.material(T,world,params,surveyGLSL,textures,reach,!!boughs);
  // The close botanically modelled tree controls its own replacement mask.
  // Its original tree remains present until the close tree is actually drawn.
  world.canopyStream?.maskMaterial(material,'treeRoot.xyz');
  window.aerieLens?.material(material);
  const pairedRoots=new WeakSet(),cardFirs=new WeakSet(),blocks=new Map();let lastX=Infinity,lastZ=Infinity;
  function eligible(t){return Number.isFinite(t.y)&&t.height>=5&&t.width>=2;}
  // Match each original card to its surveyed tree so both use one fade range.
  if(grid?.cell)scene.traverse(mesh=>{
    const fallback=mesh.material?.userData?.surveyedFallback;
    if(!fallback&&mesh.name!=='Hardwood canopy'&&mesh.name!=='Surveyed spruce stand')return;
    const geo=mesh.geometry,root=geo?.attributes.root||geo?.attributes.rootPosition;
    const mat=mesh.material;
    if(!root||!mat?.isShaderMaterial||!mat.userData.canopyRoot)return;
    const paired=new Uint8Array(root.count);
    // forest.js stands its scanned fir on every stem over 3 m. Its small and
    // narrow ones need a picture here too, or the old fir must stay for them.
    const scanned=mesh.name==='Surveyed spruce stand'&&world.region!=='moosehead';
    const drawn=scanned?t=>Number.isFinite(t.y)&&t.height>3:eligible;
    for(let i=0;i<root.count;i++){
      const x=root.getX(i),z=root.getZ(i);
      const originals=grid.cells.get(grid.cell(x,z));
      const original=originals?.find(t=>drawn(t)&&Math.abs(t.x-x)<.03&&Math.abs(t.z-z)<.03);
      // A fallback carries no close geometry. Let the photographed
      // sections keep the whole inner range for these stems.
      if(original){
        paired[i]=1;
        if(!fallback){pairedRoots.add(original);if(scanned)cardFirs.add(original);}
      }
    }
    geo.setAttribute('pairedCrown',new T.InstancedBufferAttribute(paired,1));
    if(geo.attributes.promoted)geo.attributes.promoted.woodlandPairs=paired;
    mat.userData.pairedCrownReach=reach;
  });

  function specimen(needle,height,phase,species){
    const name=(typeof species==='string'?species:species?.name||'').toLowerCase();
    if(needle){
      // Yellowstone's unlabelled stems are mostly lodgepole, as its mapped ones are.
      if(name.includes('pine')||!name&&world.region==='yellowstone'&&phase<.87)return phase<.36?7:6;
      // Mostly black spruce (kinds 4 and 6) with some balsam fir.
      if(world.region==='labrador')return phase<.52?4:phase<.87?6:phase<.95?5:7;
      if(height<9)return phase<.48?5:phase<.83?4:6;
      if(name.includes('spruce'))return phase<.61?4:phase<.9?5:6;
      if(name.includes('fir')||name.includes('hemlock'))return phase<.58?4:6;
      return phase<.54?4:phase<.71?5:phase<.91?6:7;
    }
    if(name.includes('maple'))return 0;
    if(name.includes('birch'))return 2;
    if(name.includes('aspen')||name.includes('poplar'))return 3;
    return Math.min(3,Math.floor(phase*4));
  }
  // The survey identifies the tree line and the height of the stand, but
  // individual species in the gaps are inferred. Vary them in rooted groups,
  // following contours and soil patches, not independent coin flips.
  const evergreen={surry:.46,winnipesaukee:.50,moosehead:.69,acadia:.76,dixville:.27,
    lofoten:.15,labrador:.91,swiss:.87,alaska:.90,yosemite:.94,crater:.97,yellowstone:.96}[world.region];
  function patch(x,z){
    const i=Math.floor(x),j=Math.floor(z),a=x-i,b=z-j;
    const u=a*a*(3-2*a),v=b*b*(3-2*b);
    function node(i,j){
      let n=Math.imul(i,0x46d98bd)^Math.imul(j,0x6c8e9cf5);
      n=Math.imul(n^(n>>>16),0x45d9f3b);
      return ((n^(n>>>16))>>>0)/4294967296;
    }
    return (1-v)*((1-u)*node(i,j)+u*node(i+1,j))+v*((1-u)*node(i,j+1)+u*node(i+1,j+1));
  }
  // Relative exposures of the eight scans, measured on non-empty atlas samples.
  // Do not let the camera exposure of one pine look like a permanently lit tree.
  const gray=[.194,.230,.246,.251,.143,.154,.294,.260];
  const sun=params.landscapeSun.value;
  const run=Math.max(.08,Math.hypot(sun.x,sun.z)),dx=sun.x/run,dz=sun.z/run,slope=Math.max(.05,sun.y/run);
  // Compare treetop elevations along the solar ray, not just tree
  // heights. Reuse a 10 m ground lattice across a whole 320 m block.
  const ground=world.elevation||world.height;
  function block(bx,bz){
    const left=bx*span,top=bz*span,right=left+span,bottom=top+span;
    const levels=new Float32Array(45*45).fill(NaN);
    function terrain(i,j){
      const k=(j+6)*45+i+6;
      if(!Number.isFinite(levels[k]))levels[k]=ground(left+i*10,top+j*10);
      return levels[k];
    }
    function altitude(x,z){
      const u=(x-left)*.1,v=(z-top)*.1,i=Math.floor(u),j=Math.floor(v);
      const a=terrain(i,j),b=terrain(i+1,j),c=terrain(i,j+1),d=terrain(i+1,j+1);
      return (a+(b-a)*(u-i))*(1-v+j)+(c+(d-c)*(u-i))*(v-j);
    }
    const roots=[],forms=[],exposure=[],firPairs=[];let low=Infinity,high=-Infinity,surveyCount=0,measuredCount=0;
    function append(x,y,z,height,width,needle,fromSurvey,paired=false,species=null,measured=false){
      if(fromSurvey&&(world.buildings?.clearance(x,z)??-Infinity)>y+.4)return;
      // Nothing taller than turf holds on Lofoten's walls: a crown there
      // stands out from the rock as a black scrawl.
      if(world.region==='lofoten'&&Math.hypot(altitude(x+8,z)-altitude(x-8,z),altitude(x,z+8)-altitude(x,z-8))>13)return;
      const phase=Math.sin(x*.0729+z*.0397)*1543.71;
      if(fromSurvey&&evergreen!==undefined){
        const belt=patch((.82*x+.57*z+.34*y)/117,(.82*z-.57*x-.56*y)/117);
        const group=patch(x/38+belt,z/38-.62*belt);
        const stand=.63*belt+.37*group;
        const local=evergreen+(stand-.5)*3.3*Math.min(1.,(1.-evergreen)*4.,evergreen*4.);
        const spruce=phase-Math.floor(phase)<Math.min(.99,Math.max(.04,local));
        // Keep the width and height of measured peaks. For inferred crowns
        // convert the spread to the new species and leave gaps at the margins.
        if(!measured){
          if(needle!==spruce)width*=spruce?.66:1.35;
          const age=patch((x+.3*z)/23,(z-.3*x)/23);
          const growth=.74+.40*age+.13*(group-.5);
          width*=growth*(spruce?1.17:.90);
          height*=growth;
        }
        needle=spruce;
      }
      roots.push(x,y,z,phase-Math.floor(phase));
      const closure=survey?.closureAt(x,z)||0;
      const closed=T.MathUtils.smoothstep(closure,.17,.78);
      // Select the scan independently of the angle used to rotate it.
      const choice=Math.sin(x*.8723-z*.3967)*739.357;
      // A kind seeds round its parents, so most trees in a clump share one.
      const own=choice-Math.floor(choice);
      const clan=Math.sin(Math.floor((x+11*Math.sin(z/19))/29)*12.99+Math.floor((z+11*Math.sin(x/23))/29)*78.23)*43758.55;
      const id=specimen(needle,height,own<.6?clan-Math.floor(clan):(own-.6)/.4,species);
      // Scanned spruces have an open skirt with a wide transparent border.
      // Only fill that border on inferred trees within closed stands. Retain
      // measured outlines and keep the paired native card close in size.
      const inferred=fromSurvey&&!measured;
      const skirt=needle?(id===6?.39:.67):.48;
      const spread=1.+closed*(inferred?skirt:(needle?.23:.41));
      // Estimate the height below which neighbouring crowns obstruct sunlight.
      // Survey queries cross block boundaries and are independent of load order.
      let horizon=0;
      if(survey&&closure>.12)for(let step=1;step<=3;step++){
        const r=(Math.min(14,width*.5)+4)*step;
        const sx=x+dx*r,sz=z+dz*r;
        const topY=altitude(sx,sz)+survey.heightAt(sx,sz);
        if(Number.isFinite(topY))horizon=Math.max(horizon,(topY-y-r*slope)/height);
      }
      // Measure the fall line towards the sun on a wider baseline than
      // the individual branches. The shared 10 m lattice extends 60 m
      // across the tile edge, including both sides of this transect.
      const drop=altitude(x-dx*46,z-dz*46)-altitude(x+dx*46,z+dz*46);
      const aspect=Number.isFinite(drop)?Math.max(-1,Math.min(1,drop/44)):0;
      exposure.push(gray[id],closure,Math.min(1.2,horizon),aspect);
      // Infill saplings already include a skirt in their width. Limiting the
      // final diameter after both growth and scan compensation keeps young
      // spruces slender. Retain the existing measured and native footprints.
      let diameter=width*spread;
      // Hardwood pictures wider than the tree is tall read as umbrellas.
      if(!needle&&height>=5)diameter=Math.min(diameter,height*(.80+.12*(phase-Math.floor(phase))));
      if(inferred&&needle){
        const vigour=phase-Math.floor(phase);
        const boreal=world.region==='labrador';
        const juvenile=1.-T.MathUtils.smoothstep(height,6,18);
        const ratio=(boreal?.37:.56)+.19*vigour+.09*juvenile+(id>=6?.09:0);
        diameter=Math.min(diameter,height*ratio);
      }
      // A surveyed fir hands its near range to the scan only until its picture exists.
      if(paired===2)firPairs.push(forms.length/4);
      const held=paired===2&&world.forestCards?0:paired?1:0;
      forms.push(height,diameter,id,(fromSurvey?2:held)+.995*(survey?.lightAt(x,z)??.8));
      low=Math.min(low,y);high=Math.max(high,y+height);if(fromSurvey)surveyCount++;if(measured)measuredCount++;
    }
    function cells(x0,z0,x1,z1,visit){
      if(!grid?.cell)return false;
      for(let j=Math.floor(z0/grid.size);j<=Math.floor(z1/grid.size);j++)for(let i=Math.floor(x0/grid.size);i<=Math.floor(x1/grid.size);i++){
        const cell=grid.cells.get(grid.cell((i+.5)*grid.size,(j+.5)*grid.size));
        if(cell)for(const tree of cell)if(visit(tree))return true;
      }
      return false;
    }
    function containsNative(x,z,r){
      return cells(x-r,z-r,x+r,z+r,t=>t.height>=4&&Math.abs(t.x-x)<=r&&Math.abs(t.z-z)<=r&&
        (t.x-x)*(t.x-x)+(t.z-z)*(t.z-z)<r*r);
    }
    // A street tree's own model fills its whole crown, wider than its root.
    const underStreet=(x,z)=>world.region==='surry'&&cells(x-7,z-7,x+7,z+7,t=>t.street&&
      (t.x-x)*(t.x-x)+(t.z-z)*(t.z-z)<t.width*t.width*.25);
    cells(left,top,right,bottom,t=>{
      const scan=cardFirs.has(t);
      // Town trees with their own model take no pictured crown on top.
      if(!t.street&&t.x>=left&&t.x<right&&t.z>=top&&t.z<bottom&&(scan||eligible(t))){
        const fir=scan||(t.conifer??(firs?firs.has(t):world.region==='swiss'||world.region==='alaska'));
        append(t.x,t.y,t.z,t.height,t.width||t.height*.36,fir,false,pairedRoots.has(t)&&(scan?2:1),t.aerieSpecies);
      }
      return false;
    });
    survey?.addInBlock(left,top,right,bottom,(x,z,r)=>underStreet(x,z)||containsNative(x,z,r),append);
    window.addStandInterior(world,survey,left,top,span,touch,roots,(x,y,z,...form)=>underStreet(x,z)||append(x,y,z,...form));
    if(!roots.length)return null;
    const geo=new T.InstancedBufferGeometry();
    for(const name of Object.keys(base.attributes))geo.setAttribute(name,base.attributes[name]);
    geo.setIndex(base.index);
    geo.setAttribute('treeRoot',new T.InstancedBufferAttribute(new Float32Array(roots),4));
    geo.setAttribute('crownSize',new T.InstancedBufferAttribute(new Float32Array(forms),4));
    geo.setAttribute('standExposure',new T.InstancedBufferAttribute(new Float32Array(exposure),4));
    geo.instanceCount=forms.length/4;
    const mid=(high+low)*.5;
    geo.boundingSphere=new T.Sphere(new T.Vector3(left+.5*span,mid,top+.5*span),Math.hypot(.735*span,high-mid)+30);
    const mesh=new T.Mesh(geo,material);mesh.name='Photographed forest crowns';mesh.userData.firPairs=firPairs;mesh.userData.surveyCrowns=surveyCount;mesh.userData.measuredCrowns=measuredCount;world.receiveWeather?.(mesh);
    // A whole block can be beyond the last opaque leaf even while
    // its neighbours still need the roots for shadows and collisions.
    // Check the eye of each pass separately, including the lake mirror.
    const rootBox=new T.Box3().setFromBufferAttribute(geo.attributes.treeRoot);
    mesh.onBeforeRender=(_renderer,_scene,camera)=>{
      geo.drawRange.count=rootBox.distanceToPoint(camera.position)>.92*reach+2?0:Infinity;
    };
    if(world.region==='surry')scene.userData.keeneAir?.(mesh);
    scene.add(mesh);
    return mesh;
  }
  // Survey-only roots have no native branch model. Give those nearest the
  // camera the same physical leaf sprays as their mapped neighbours.
  const last=new T.Vector3(Infinity,Infinity,Infinity),frame=new T.Object3D();
  let sprays,kinds;
  if(boughs){
    const g=new T.BufferGeometry(),capacity=320;
    for(const name of ['position','normal','uv'])g.setAttribute(name,boughs.twigGeometry.attributes[name]);
    g.setIndex(boughs.twigGeometry.index);
    kinds=new T.InstancedBufferAttribute(new Float32Array(capacity),1).setUsage(T.DynamicDrawUsage);
    g.setAttribute('kind',kinds);
    sprays=new T.InstancedMesh(g,boughs.closeMat,capacity);
    sprays.instanceMatrix.setUsage(T.DynamicDrawUsage);
    sprays.count=0;sprays.frustumCulled=false;sprays.name='Surveyed hardwood leaf sprays';
    scene.add(sprays);
  }
  // Use the same measured positions, dimensions and variant as the
  // sectioned trees. Group only survey roots, never the native tree models.
  const branchEye=new T.Vector3(Infinity,Infinity,Infinity);
  const radius=touch?36:56;
  function refreshBranches(eye){
    // The crown stream grows these stems in full boughs from their own roots,
    // so no bare-limbed stand-in is built and no picture is cleared for one.
    if(world.canopyStream?.drawsStands)return;
    const live=world.approachCanopy;
    const ready=live?.branches&&live.group.visible;
    const range=material.uniforms.branchRadius;
    if(!ready){range.value=0;return;}
    if(range.value&&branchEye.distanceToSquared(eye)<16)return;
    const fresh=[],limit=radius+5;
    for(let j=Math.floor((eye.z-limit)/span);j<=Math.floor((eye.z+limit)/span);j++)
    for(let i=Math.floor((eye.x-limit)/span);i<=Math.floor((eye.x+limit)/span);i++){
      const mesh=blocks.get(i+','+j);if(!mesh)continue;
      const a=mesh.geometry.attributes.treeRoot.array,b=mesh.geometry.attributes.crownSize.array;
      for(let k=0;k<a.length;k+=4){
        if(b[k+3]<1.999)continue;
        const x=a[k],y=a[k+1],z=a[k+2],h=b[k];
        if((x-eye.x)**2+(z-eye.z)**2+(y+.57*h-eye.y)**2>limit*limit)continue;
        fresh.push([x,y,z,h,b[k+1],b[k+2],a[k+3],b[k+3]-2]);
      }
    }
    live.branches(fresh,radius);
    range.value=radius;branchEye.copy(eye);
  }
  function refreshSprays(eye){
    refreshBranches(eye);
    if(!sprays||last.distanceToSquared(eye)<9)return;
    last.copy(eye);let n=0;
    for(let j=Math.floor((eye.z-56)/span);j<=Math.floor((eye.z+56)/span);j++)
    for(let i=Math.floor((eye.x-56)/span);i<=Math.floor((eye.x+56)/span);i++){
      const mesh=blocks.get(i+','+j);if(!mesh)continue;
      const a=mesh.geometry.attributes.treeRoot.array,b=mesh.geometry.attributes.crownSize.array;
      for(let k=0;k<a.length&&n<kinds.count;k+=4){
        if(b[k+2]>=4||b[k+3]>=.999&&b[k+3]<1.999||world.canopyStream?.drawsStands&&b[k+3]>=1.999)continue;
        const x=a[k],y=a[k+1],z=a[k+2],phase=a[k+3],h=b[k],w=b[k+1];
        if((x-eye.x)**2+(z-eye.z)**2+(y+.5*h-eye.y)**2>56*56)continue;
        frame.position.set(x,y,z);frame.scale.set(w*.89,h,w*.89);frame.rotation.y=phase*17.319*Math.PI*2;
        frame.updateMatrix();sprays.setMatrixAt(n,frame.matrix);kinds.setX(n,4+(phase>.80?0:phase>.42?1:3));n++;
      }
    }
    sprays.count=n;sprays.instanceMatrix.needsUpdate=kinds.needsUpdate=true;
  }
  // At each receiver, trace three parallel solar rays under the leaders
  // growing uphill and down. Cache the height of the shadow line across
  // the crown, in units of that tree's own height. Index by the direction
  // across the sunlight, so the search never traverses an entire stand.
  const fixedLight=new WeakSet();
  function castBetweenTrees(mesh,bx,bz){
    if(!mesh||fixedLight.has(mesh))return;
    const a=mesh.geometry.attributes,roots=a.treeRoot.array,forms=a.crownSize.array;
    const shade=a.solarLine?.array||new Float32Array(3*mesh.geometry.instanceCount);
    // Elevation of the surrounding canopy in four quadrants relative
    // to the local stem. Reuse the solar bins across adjacent patches.
    const enclosure=a.skyline?.array||new Uint8Array(4*mesh.geometry.instanceCount);
    const x0=bx*span,z0=bz*span,bins=[];
    let surrounded=true;
    for(let j=bz-1;j<=bz+1;j++)for(let i=bx-1;i<=bx+1;i++){
      const key=i+','+j;
      if(!blocks.has(key)){surrounded=false;continue;}
      const neighbour=blocks.get(key);
      if(!neighbour)continue;
      const trees=neighbour.geometry.attributes;
      const xyz=trees.treeRoot.array,shape=trees.crownSize.array;
      for(let k=0;k<xyz.length;k+=4){
        const x=xyz[k]-x0,z=xyz[k+2]-z0;
        if(x< -86||z< -86||x>span+86||z>span+86)continue;
        const across=z*dx-x*dz,row=Math.floor(across/16)+48;
        const radius=Math.min(11,shape[k+1]*(shape[k+2]>=4?.30:.39));
        if(radius<.4)continue;
        const bin=bins[row]||(bins[row]=[]);
        bin.push(x*dx+z*dz,across,xyz[k+1]+shape[k],1/radius,shape[k]*(shape[k+2]>=4?.49:.22));
      }
    }
    for(let k=0;k<roots.length;k+=4){
      const x=roots[k]-x0,z=roots[k+2]-z0;
      const toward=x*dx+z*dz,across=z*dx-x*dz;
      const offset=Math.min(7,forms[k+1]*.24),row=Math.floor(across/16)+48;
      let low=0,mid=0,high=0;
      const h=Math.max(1,forms[k]),radius=Math.min(29,8+.83*h);
      enclosure.fill(0,k,k+4);
      for(let i=row-2;i<=row+2;i++){
        const bin=bins[i];if(!bin)continue;
        for(let b=0;b<bin.length;b+=5){
          const distance=bin[b]-toward;
          const side=bin[b+1]-across;
          const d2=distance*distance+side*side;
          if(d2>.25&&d2<radius*radius){
            const range=Math.sqrt(d2),gap=Math.max(0,range-1/bin[b+3]);
            // A narrow crown a long way away obscures less of the sky.
            const cover=(bin[b+2]-roots[k+1]-.59*gap)/h;
            const angle=Math.min(1,3.1/(range*bin[b+3]));
            const quadrant=(distance<0?2:0)+(side<0?1:0);
            const mask=170*Math.min(1.5,cover*angle)*(1-d2/(radius*radius));
            if(mask>enclosure[k+quadrant])enclosure[k+quadrant]=Math.round(mask);
          }
          if(distance<1||distance>72)continue;
          const height=bin[b+2]-roots[k+1]-distance*slope;
          if(height<=0)continue;
          const shift=side,r=bin[b+3],cap=bin[b+4];
          const l=(shift+offset)*r,m=shift*r,rightEdge=(shift-offset)*r;
          if(Math.abs(l)<1)low=Math.max(low,height-cap*l*l);
          if(Math.abs(m)<1)mid=Math.max(mid,height-cap*m*m);
          if(Math.abs(rightEdge)<1)high=Math.max(high,height-cap*rightEdge*rightEdge);
        }
      }
      const idx=k/4*3;
      shade[idx]=Math.min(1.35,low/h);shade[idx+1]=Math.min(1.35,mid/h);shade[idx+2]=Math.min(1.35,high/h);
    }
    if(!a.solarLine)mesh.geometry.setAttribute('solarLine',new T.InstancedBufferAttribute(shade,3));
    else a.solarLine.needsUpdate=true;
    if(!a.skyline)mesh.geometry.setAttribute('skyline',new T.InstancedBufferAttribute(enclosure,4,true));
    else a.skyline.needsUpdate=true;
    if(surrounded)fixedLight.add(mesh);
  }
  // The region's own tree models arrive after the first blocks are planted.
  // From then on every root shows a picture of a real model from the
  // direction it is seen. A region without models keeps the scanned sections.
  let pictured=false;
  function showViews(){
    const views=world.forestViews;
    if(pictured||!views)return;
    pictured=world.forestCards=true;
    const oldBase=base,oldMaterial=material;
    base=window.aerieForestViews.geometry(T);
    material=window.aerieForestViews.material(T,world,params,surveyGLSL,views,reach);
    world.canopyStream?.maskMaterial(material,'treeRoot.xyz');
  window.aerieLens?.material(material);
    for(const mesh of blocks.values()){
      if(!mesh)continue;
      const geo=mesh.geometry;
      for(const name of Object.keys(oldBase.attributes))geo.deleteAttribute(name);
      for(const name of Object.keys(base.attributes))geo.setAttribute(name,base.attributes[name]);
      geo.setIndex(base.index);mesh.material=material;world.receiveWeather?.(mesh);
      // forest.js drops its scanned fir now: show these stems from the lens outwards.
      const sizes=geo.attributes.crownSize;
      for(const i of mesh.userData.firPairs)sizes.array[4*i+3]-=1;
      sizes.needsUpdate=true;
      if(world.region==='surry')scene.userData.keeneAir?.(mesh);
    }
    branchEye.set(Infinity,Infinity,Infinity);
    oldBase.dispose();oldMaterial.dispose();
    // Said last: the scanned fir goes only once every block shows its picture.
    world.firCards=true;
  }
  function free(mesh){if(mesh){scene.remove(mesh);mesh.geometry.dispose();}}
  return {
    update(camera){
      showViews();
      const x=Math.floor(camera.position.x/span),z=Math.floor(camera.position.z/span);
      if(x===lastX&&z===lastZ)return refreshSprays(camera.position);
      lastX=x;lastZ=z;const keep=new Set();
      for(let j=z-extent;j<=z+extent;j++)for(let i=x-extent;i<=x+extent;i++){
        if(Math.hypot(Math.max(0,Math.abs(i-x)-1)*span,Math.max(0,Math.abs(j-z)-1)*span)>reach)continue;
        const key=i+','+j;keep.add(key);
        if(!blocks.has(key))blocks.set(key,block(i,j));
      }
      for(const key of keep){
        const mesh=blocks.get(key);if(!mesh||fixedLight.has(mesh))continue;
        const [i,j]=key.split(',').map(Number);
        castBetweenTrees(mesh,i,j);
      }
      refreshSprays(camera.position);
      for(const [key,mesh] of blocks)if(!keep.has(key)){free(mesh);blocks.delete(key);}
    },
    // Mapped-forest stems in a rectangle, for the crown stream to draw close up.
    // False while a block there is still to be built.
    stems(x0,z0,x1,z1,fn){
      let complete=true;
      for(let j=Math.floor(z0/span);j<=Math.floor(z1/span);j++)for(let i=Math.floor(x0/span);i<=Math.floor(x1/span);i++){
        const mesh=blocks.get(i+','+j);
        if(mesh===undefined)complete=false;
        if(!mesh)continue;
        const a=mesh.geometry.attributes.treeRoot.array,b=mesh.geometry.attributes.crownSize.array;
        for(let k=0;k<a.length;k+=4){
          if(b[k+3]>=1.999&&a[k]>=x0&&a[k]<x1&&a[k+2]>=z0&&a[k+2]<z1)fn(a[k],a[k+1],a[k+2],b[k],b[k+1],b[k+2],a[k+3]);
        }
      }
      return complete;
    },
    visit(x0,z0,x1,z1,fn,surveyOnly=false){
      for(let j=Math.floor(z0/span);j<=Math.floor(z1/span);j++)for(let i=Math.floor(x0/span);i<=Math.floor(x1/span);i++){
        const mesh=blocks.get(i+','+j);if(!mesh)continue;
        const a=mesh.geometry.attributes.treeRoot.array,b=mesh.geometry.attributes.crownSize.array;
        for(let k=0;k<a.length;k+=4){
          if(surveyOnly&&b[k+3]<1.999)continue;
          if(a[k]>=x0&&a[k]<x1&&a[k+2]>=z0&&a[k+2]<z1)fn(a[k],a[k+1],a[k+2],b[k],b[k+1],b[k+2]);
        }
      }
    },
    colourAtlas:textures[0],reach,
    dispose(){if(sprays){scene.remove(sprays);sprays.geometry.dispose();sprays.dispose();}for(const mesh of blocks.values())free(mesh);blocks.clear();base.dispose();material.dispose();world.forestViews?.dispose();world.forestViews=null;}
  };
};
