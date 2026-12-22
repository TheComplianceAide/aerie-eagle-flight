// Sparse regions need visible crowns between the close model range and the
// photographed landscape. Every capture below uses the close model at its own
// actual fill root. Original forest cells keep their established distant layer.
(() => {
  'use strict';
  const CELL=128;
  function captureRow(tree){
    const species=tree.aerieSpecies;
    if(species.family==='shrub')return species.shape[0]>.96?7:6;
    if(species.family==='needle'){
      const seed=(Math.imul(Math.round(tree.x*4),73856093)^Math.imul(Math.round(tree.z*4),19349663))>>>0;
      return 3+((seed>>>8)%3);
    }
    return species.shape[0]>.55?1:species.shape[3]<.77?2:0;
  }
  window.makeRegionalForest=function makeRegionalForest(T,scene,world,loader){
    const mobile=matchMedia('(pointer: coarse)').matches;
    const reach=mobile?920:1740,cap=mobile?3600:13200;
    // Mixed survey cells already have their distant canopy. Seed only a short
    // approach band for the extra roots that grow in its gaps.
    const gapInner=mobile?106:155,gapOuter=mobile?166:232;
    const gapPrepare=gapOuter+CELL*.71+56,gapSlots=mobile?1050:2400;
    const cover=window.aerieCanopyProfile(world),image=loader.load('regional-crowns.webp');
    image.anisotropy=4;image.colorSpace=T.NoColorSpace;
    const plane=new T.PlaneGeometry(1,1),geo=new T.InstancedBufferGeometry();geo.setIndex(plane.index);
    geo.setAttribute('position',plane.attributes.position);geo.setAttribute('uv',plane.attributes.uv);
    let root,traits,tint,transition;
    function reserve(count){
      if(root&&root.count>=count)return;
      // Departing trees keep their slots until their fade completes. Growth
      // follows actual residency, including a concentration of trees after a turn.
      const capacity=Math.max(cap+gapSlots,count,root?Math.ceil(root.count*1.25):0);
      const make=size=>new T.InstancedBufferAttribute(new Float32Array(capacity*size),size).setUsage(T.DynamicDrawUsage);
      if(root)geo.dispose();
      root=make(3);traits=make(4);tint=make(3);transition=make(3);
      geo.setAttribute('rootPosition',root);geo.setAttribute('dimensions',traits);
      geo.setAttribute('crownTone',tint);geo.setAttribute('streamFade',transition);
    }
    reserve(cap+gapSlots);geo.instanceCount=0;
    let landscape=null;
    scene.traverse(node=>{
      if(landscape)return;
      const u=node.material?.uniforms;
      if(u?.aerial&&u.ranges&&u.halfMap&&u.farSpan){
        landscape={near:u.aerial,far:u.ranges,nearHalf:u.halfMap.value,farSize:u.farSpan.value};
      }else if(world.region==='alaska'&&u?.outerPhoto){
        landscape={near:u.outerPhoto,far:u.outerPhoto,nearHalf:18000,farSize:36000};
      }
    });
    const material=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{captures:{value:image},streamTime:{value:0},
      nearLandscape:landscape?.near||{value:null},farLandscape:landscape?.far||{value:null},
      sunMap:{value:world.sunMask||null},span:{value:world.forestLightSpan||8000},
      haze:{value:scene.fog?.color.clone()||new T.Color(.64,.68,.69)},season:{value:world.region==='dixville'?1:world.region==='surry'?2:0}},
      vertexShader:`attribute vec3 rootPosition,crownTone,streamFade;uniform float streamTime;varying float residency;attribute vec4 dimensions;uniform float span,season;uniform sampler2D sunMap,nearLandscape,farLandscape;
        varying vec2 card;varying vec4 blend;varying vec3 tint,landTone;varying float range,kind,gap;
        void main(){
          float h=dimensions.x,w=dimensions.y;gap=step(8.,dimensions.w);kind=dimensions.w-8.*gap;
          vec3 center=rootPosition+vec3(0.,h*.49,0.);
          vec3 view=normalize(cameraPosition-center);
          vec3 right=normalize(vec3(view.z+.000001,0.,-view.x)),up=cross(view,right);
          float angle=atan(view.x,view.z)-dimensions.z,y=max(0.,view.y);
          float elevation=smoothstep(.15,.58,y),over=smoothstep(.64,.94,y),flank=.5-.5*cos(angle);
          blend=vec4((1.-elevation)*(1.-flank),(1.-elevation)*flank,elevation*(1.-over),over);
          float vertical=sqrt(max(.0001,h*h*(1.-y*y)+w*w*y*y));
          vec3 p=center+1.20*(right*position.x*w+up*position.y*vertical);
          card=uv;range=distance(cameraPosition,center);
          residency=mix(streamFade.x,streamFade.y,smoothstep(0.,1.,(streamTime-streamFade.z)/.95));
          landTone=vec3(.0);
          ${landscape?`vec2 geo=vec2(rootPosition.x,-rootPosition.z);float maximum=max(abs(geo.x),abs(geo.y));
            vec3 local=texture2D(nearLandscape,.5+geo/${(2*landscape.nearHalf).toFixed(1)}).rgb;
            vec3 distant=texture2D(farLandscape,.5+geo/${landscape.farSize.toFixed(1)}).rgb;
            landTone=mix(local,distant,smoothstep(${(landscape.nearHalf-155).toFixed(1)},${landscape.nearHalf.toFixed(1)},maximum));`:''}
          float groundLight=1.;
          ${world.sunMask?`vec2 suv=.5+vec2(rootPosition.x,-rootPosition.z)/span;
            if(all(greaterThan(suv,vec2(0.)))&&all(lessThan(suv,vec2(1.))))groundLight=texture2D(sunMap,suv).r;`:''}
          tint=crownTone*mix(vec3(.68,.73,.78),vec3(1.),groundLight);
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`varying float residency;uniform sampler2D captures;uniform vec3 haze;uniform float season;
        varying vec2 card;varying vec4 blend;varying vec3 tint,landTone;varying float range,kind,gap;
        vec4 capture(float side){return texture2D(captures,vec2((side+.006+.988*card.x)*.25,(7.-kind+.006+.988*card.y)*.125));}
        void main(){
          vec4 a=capture(0.),b=capture(1.),c=capture(2.),d=capture(3.);
          // Reduce the halo of overlapping side and overhead views.
          // Keep a thin silhouette on the tips of the resolved branches.
          float width=max(length(dFdx(card)),length(dFdy(card)));
          float fine=1.-smoothstep(.018,.109,width);
          float under=smoothstep(.18,.62,abs(card.x-.5)+.18*card.y);
          // Preserve the dominant photographed view in a shallow bank.
          vec4 lobes=blend*blend;
          vec4 weight=(lobes/dot(lobes,vec4(1.)))*vec4(a.a,b.a,c.a,d.a);float cover=dot(weight,vec4(1.));
          float edge=1.-smoothstep(${Math.round(reach*.71)}.,${reach}.,range);
          if(gap>.5)edge=1.-smoothstep(${gapInner}.,${gapOuter}.,range);
          // Thin the least opaque leaf clusters at the edge of the stream.
          // A turn keeps the silhouette on the same photographed branches.
          float cutoff=mix(.19,.085,smoothstep(320.,1000.,range));
          float fringe=smoothstep(.08,.41,abs(card.x-.5)+.21*card.y);
          float cleft=sin(43.*card.y+11.*abs(card.x-.5)+kind*9.);
          float pocket=sin(28.*card.x+5.*card.y+cleft*1.3);
          float ridge=smoothstep(.18,1.5,cleft+pocket);
          cutoff+=fine*(.097+.24*under+.54*fringe*ridge);
          float core=clamp(1.-length((card-.5)*1.6),0.,1.);
          if(cover<cutoff||edge*residency<=(1.-cutoff)*.49*(1.-core)+.50*(1.-cover))discard;
          vec3 foliage=(a.rgb*weight.x+b.rgb*weight.y+c.rgb*weight.z+d.rgb*weight.w)/max(cover,.001);
          if(kind<2.5&&season>.5){
            float l=dot(foliage,vec3(.25,.61,.14));float green=smoothstep(.009,.065,foliage.g-min(foliage.r,foliage.b));
            foliage=mix(foliage,l*(season>1.5?vec3(.84,1.01,.71):vec3(1.55,1.11,.53)),.79*green);
          }
          vec3 color=foliage*tint;
          ${landscape?`float photoY=dot(landTone,vec3(.25,.61,.14)),leafY=dot(color,vec3(.25,.61,.14));
            float airborne=smoothstep(120.,950.,range);
            vec3 register=landTone*(.72+.40*clamp(leafY/.22,.4,1.6));
            color=mix(color,register,airborne*(.53+.30*smoothstep(650.,${reach}.,range))*smoothstep(.025,.13,photoY));`:''}
          ${world.region==='acadia'?'color=mix(color,vec3(dot(color,vec3(.22,.67,.11))),.48)*vec3(.36,.44,.55);':''}
          float veil=min(.25,range*.000074);
          gl_FragColor=vec4(mix(color,haze,veil),1.);
        }`});
    material.userData.canopyRoot='rootPosition';
    window.aerieLens?.material(material);
    const mesh=new T.Mesh(geo,material);mesh.name='Regional forest beyond original crowns';mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh);
    const cells=new Map(),mixed=new Set(),deferred=new Set();
    let queue=[],visible=[],lastBuild=-Infinity,nextScan=-Infinity,installed=false,dirty=false;
    let lastX=Infinity,lastZ=Infinity,lastY=Infinity,instances=0,occupied=0,sampled=0;
    let gapInstances=0;
    const stats=()=>({instances,cached:cells.size,pending:queue.length,sampled,occupied,reach,capacity:cap,gapInstances,gapSlots});
    world.regionalForestStats=stats;
    const inBounds=(x,z)=>{const b=world.bounds;return !b||x+CELL>b.minX&&z+CELL>b.minZ&&x<b.maxX&&z<b.maxZ;};
    function arrange(eye,now){
      const ci=Math.floor(eye.x/CELL),cj=Math.floor(eye.z/CELL),n=Math.ceil(reach/CELL);
      const locations=[];const within=new Set();
      for(let j=cj-n;j<=cj+n;j++)for(let i=ci-n;i<=ci+n;i++){
        const x=i*CELL,z=j*CELL;
        if(!inBounds(x,z))continue;
        const d=(x+CELL*.5-eye.x)**2+(z+CELL*.5-eye.z)**2;
        if(d>(reach+CELL*.45)**2)continue;
        const k=i+','+j;locations.push({i,j,k,d});within.add(k);
      }
      locations.sort((a,b)=>a.d-b.d);visible=locations;
      queue=locations.filter(it=>!cells.has(it.k)||(deferred.has(it.k)&&it.d<gapPrepare*gapPrepare));
      for(const k of cells.keys())if(!within.has(k)){cells.delete(k);mixed.delete(k);deferred.delete(k);}
      lastX=eye.x;lastZ=eye.z;lastY=eye.y;nextScan=now+150;dirty=true;
    }
    function derive(it,canopy){
      if(canopy.hasOriginalCell(it.i,it.j)){
        if(!mixed.has(it.k))occupied++;
        mixed.add(it.k);
        if(canopy.isSurveyCell(it.i,it.j))return null;
        if(it.d>=gapPrepare*gapPrepare){deferred.add(it.k);return null;}
        deferred.delete(it.k);
      }
      const neighbors=canopy.getCanopyNeighbors(it.i,it.j);
      const trees=cover.fillCell(it.i,it.j,CELL,neighbors);if(!trees.length)return null;
      const a=new Float32Array(trees.length*10);let n=0;
      for(const t of trees){
        const s=t.aerieSpecies,h=t.height*s.stature;if(h<.38)continue;
        // Use the close engine's root height, horizontal footprint and yaw.
        const raw=(Math.imul(Math.round(t.x*4),73856093)^Math.imul(Math.round(t.z*4),19349663))>>>0;
        const width=Math.max(.36,t.width*s.aspect),gain=.90+(raw%997)/997*.19;
        const tint=s.tint.map((value,i)=>value*gain*(t.photoTint?.[i]??1));
        a.set([t.x,t.y-Math.min(.16,h*.025),t.z,h,width/.68,(raw%104729)/104729*Math.PI*2,captureRow(t),tint[0],tint[1],tint[2]],10*n++);
      }
      sampled++;return n?a.subarray(0,n*10):null;
    }
    let residents=new Map(),retireAt=Infinity;
    function visibleFraction(tree,seconds){
      const t=Math.max(0,Math.min(1,(seconds-tree.start)/.95));
      return tree.from+(tree.to-tree.from)*t*t*(3-2*t);
    }
    function upload(eye,seconds){
      let written=0,available=0;const next=new Map();
      function put(rows,i,isGap){
        const key=rows[i]+','+rows[i+2];let tree=residents.get(key);
        if(!tree)tree={rows,i,isGap,from:0,to:1,start:seconds};
        else if(tree.to===0){tree.from=visibleFraction(tree,seconds);tree.to=1;tree.start=seconds;}
        next.set(key,tree);written++;
      }
      for(const it of visible)if(!mixed.has(it.k))available+=(cells.get(it.k)?.length||0)/10;
      const density=Math.min(1,cap/(available*.29||1));
      for(const it of visible){
        if(mixed.has(it.k))continue;
        const rows=cells.get(it.k);if(!rows)continue;
        for(let i=0;i<rows.length;i+=10){
          // Small shrubs below the visual footprint of a display pixel yield their
          // budget to resolvable trees. The closest trees always remain present.
          const dy=rows[i+1]+rows[i+3]*.49-eye.y,dist=Math.sqrt(it.d+dy*dy),h=rows[i+3];
          if(dist>reach||dist>170&&h/(dist+1)<(mobile?.0048:.0034))continue;
          // A fixed per-tree key thins the distant levels over the entire visible
          // circle before applying the hard cap. It keeps a crowded hillside
          // from consuming every slot and revealing a circular forest edge.
          const fade=Math.max(0,(dist-165)/(reach-165));
          const keep=Math.exp(-3.45*fade**1.22)*(1-fade*(1-density));
          if(rows[i+5]/(Math.PI*2)>keep)continue;
          if(written>=cap)break;
          put(rows,i,false);
        }
        if(written>=cap)break;
      }
      const baseCount=written;
      // Separate capacity preserves the composition of the distant hillside.
      for(const it of visible){
        if(it.d>gapPrepare*gapPrepare||written-baseCount>=gapSlots)break;
        if(!mixed.has(it.k))continue;
        const rows=cells.get(it.k);if(!rows)continue;
        for(let i=0;i<rows.length&&written-baseCount<gapSlots;i+=10){
          const dx=rows[i]-eye.x,dy=rows[i+1]+rows[i+3]*.49-eye.y,dz=rows[i+2]-eye.z;
          if(dx*dx+dy*dy+dz*dz<(gapOuter+56)**2)put(rows,i,true);
        }
      }
      gapInstances=written-baseCount;
      retireAt=Infinity;
      for(const [key,tree] of residents){
        if(next.has(key))continue;
        const opacity=visibleFraction(tree,seconds);
        if(opacity<=.001)continue;
        if(tree.to===1){tree.from=opacity;tree.to=0;tree.start=seconds;}
        retireAt=Math.min(retireAt,tree.start+.95);next.set(key,tree);
      }
      reserve(next.size);written=0;
      for(const tree of next.values()){
        const {rows,i,isGap}=tree,j=written++;
        root.setXYZ(j,rows[i],rows[i+1],rows[i+2]);
        traits.setXYZW(j,rows[i+3],rows[i+4],rows[i+5],rows[i+6]+(isGap?8:0));
        tint.setXYZ(j,rows[i+7],rows[i+8],rows[i+9]);
        transition.setXYZ(j,tree.from,tree.to,tree.start);
      }
      for(const attr of [root,traits,tint,transition]){attr.clearUpdateRanges();attr.addUpdateRange(0,written*attr.itemSize);attr.needsUpdate=true;}
      geo.instanceCount=instances=written;mesh.visible=!!written;dirty=false;residents=next;
    }
    return eye=>{
      // The pictured forest covers these slopes. This layer would plant paler
      // cards among them.
      if(world.forestCards){mesh.visible=false;return;}
      const stream=world.canopyStream,now=performance.now(),seconds=now*.001;
      material.uniforms.streamTime.value=seconds;
      if(seconds>=retireAt)dirty=true;
      if(!stream?.hasOriginalCell||!stream.getCanopyNeighbors)return;
      if(!installed){
        if(stream.stats().indexedTrees!==(world.trees?.length||0))return;
        stream.maskMaterial(material,'rootPosition');installed=true;
      }
      if(now>=nextScan&&((eye.x-lastX)**2+(eye.z-lastZ)**2>42**2||Math.abs(eye.y-lastY)>38))arrange(eye,now);
      const start=performance.now(),limit=mobile?6:18;
      for(let i=0;i<limit&&queue.length;i++){
        const it=queue.shift();cells.set(it.k,derive(it,stream));dirty=true;
        if(performance.now()-start>(mobile?1.85:3.5))break;
      }
      if(dirty&&(now-lastBuild>(mobile?230:145)||!queue.length)){upload(eye,seconds);lastBuild=now;}
    };
  };
})();
