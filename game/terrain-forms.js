// Photogrammetric outcrops and grass tufts share a single regional draw per
// specimen. Their source coordinates are in metres. The underside of each
// mineral form is embedded in the surveyed slope.
window.makeFlightLandforms=async function makeFlightLandforms(T,world,parent,site,bed,eye,rockTone,grassTone,shade) {
  const path=f=>window.aerieAssetURL?.('flight-geology/'+f)||'flight-geology/'+f;
  const get=async f=>{const r=await fetch(path(f));if(!r.ok)throw Error('Missing '+f);return r;};
  const [desc,binary,photo]=await Promise.all([get('forms.json').then(r=>r.json()),get('forms.bin').then(r=>r.arrayBuffer()),new T.TextureLoader().loadAsync(path('forms.webp'))]);
  photo.flipY=false;photo.colorSpace=T.SRGBColorSpace;photo.anisotropy=4;photo.needsUpdate=true;
  const group=new T.Group();group.name='Scanned rock and grass';parent.add(group);
  const region=world.region,ground=world.elevation||world.height,sun=world.sunDirection;
  const color=new T.Color(),matrix=new T.Matrix4(),clock={value:0};
  const stones=[],stats={rock:0,grass:0},cell=48,neighbors=new Map(),entries=new Map();
  const random=(x,z,k)=>{let a=Math.imul(x|0,374761393)^Math.imul(z|0,668265263)^Math.imul(k|0,1597334677);a=Math.imul(a^(a>>>13),1274126177);return ((a^(a>>>16))>>>0)/4294967296;};
  const materials=[false,true].map(grass=>{
    const m=new T.MeshStandardMaterial({map:photo,roughness:.94,metalness:0,side:grass?T.DoubleSide:T.FrontSide,alphaTest:grass?.42:0,
      stencilWrite:!grass,stencilRef:1,stencilZPass:T.ReplaceStencilOp});
    if(region==='acadia')m.color.setRGB(.65,.75,.89);
    m.onBeforeCompile=shader=>{
      shader.uniforms.terrainBird={value:eye};shader.uniforms.terrainTime=clock;
      // Preserve the local horizon at the stone's foot and let the same
      // crown shadows move over the soil and the scanned surfaces above it.
      if(!grass){
        // The moonlit coast has almost no direct beam. Keep its cool
        // diffuse skylight on upper facets, including wet shoreline stone.
        if(region==='acadia'){
          shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
            reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.047,.086,.129)*(.38+.62*crown);
          `);
        }
        shader.uniforms.stoneShade={value:shade.map};
        shader.uniforms.shadeOrigin={value:shade.center};
        shader.vertexShader='varying vec3 stoneSite;\n'+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
          stoneSite=vec3((instanceMatrix*vec4(transformed,1.)).xz,position.y);
        `);
        shader.fragmentShader='uniform sampler2D stoneShade;uniform vec2 shadeOrigin;varying vec3 stoneSite;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
          float opening=texture2D(stoneShade,(stoneSite.xy-shadeOrigin)/512.+.5).r;
          float crown=smoothstep(.02,.84,stoneSite.z);
          // Pale rockfill lights its own joints; a blue, deep shade turned it black.
          vec3 skyFill=mix(${region==='surry'?'vec3(.66,.68,.71)':region==='crater'?'vec3(.56,.54,.53)':'vec3(.28,.36,.49)'},vec3(1.),opening);
          diffuseColor.rgb*=skyFill*mix(${region==='surry'?'.70':'.39'},1.,crown);
        `);
        if(region==='lofoten'){
          shader.vertexShader='varying vec4 gneissAt;\n'+shader.vertexShader.replace('stoneSite=vec3(',
            'gneissAt=vec4((instanceMatrix*vec4(transformed,1.)).xyz,normalize(mat3(instanceMatrix)*objectNormal).y);\nstoneSite=vec3(');
          shader.fragmentShader=window.aerieGneiss+'varying vec4 gneissAt;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
            diffuseColor.rgb=aerieGneissSkin(diffuseColor.rgb,gneissAt.xyz,gneissAt.w,${(world.waterLevel||0).toFixed(2)});`)
            .replace('#include <opaque_fragment>',window.aerieGneissOut);
        }
      }
      if(!grass&&region==='canyon'&&world.shadedStone){
        // Fallen stone in the wall's shadow is lit and hazed as the wall is.
        shader.uniforms.rockHorizon=world.rockLight;
        shader.fragmentShader='uniform sampler2D rockHorizon;\n'+world.shadedStone+shader.fragmentShader.replace('#include <dithering_fragment>',`#include <dithering_fragment>
          gl_FragColor.rgb=mix(cwShadedStone(diffuseColor.rgb,clamp(dot(normal,mat3(viewMatrix)*vec3(0.,1.,0.)),0.,1.),length(vViewPosition)),gl_FragColor.rgb,
            texture2D(rockHorizon,vec2(stoneSite.x,-stoneSite.y)/6400.+.5).b);`);
      }
      if(grass&&region==='lofoten'){
        // The low orange sun printed the tufts red-brown: dull russet over green stems.
        shader.vertexShader='varying float tuftUp;\n'+shader.vertexShader.replace('#include <begin_vertex>','tuftUp=position.y;\n#include <begin_vertex>');
        shader.fragmentShader='varying float tuftUp;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
          float tuftLight=dot(outgoingLight,vec3(.2126,.7152,.0722));
          outgoingLight=mix(outgoingLight,tuftLight*mix(vec3(.90,1.09,.62),vec3(1.17,.98,.74),smoothstep(.06,.24,tuftUp)),.80);
          #include <opaque_fragment>`);
      }
      shader.vertexShader='uniform vec2 terrainBird;uniform float terrainTime;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        vec2 root=instanceMatrix[3].xz;
        float retreat=smoothstep(${grass?'84.,126.':'133.,177.'},distance(root,terrainBird));
        transformed.y=mix(transformed.y, -.55,retreat);
        ${grass?'float tip=smoothstep(.025,.25,position.y);transformed.x+=.020*tip*(sin(root.x*.19+root.y*.11+terrainTime*1.7)+.35*sin(terrainTime*2.8+root.x*.13));':''}
      `);
    };
    m.customProgramCacheKey=()=>grass?(region==='lofoten'?'flight-grass-coast':'flight-grass-2'):region==='acadia'?'flight-moonstone-3':region==='lofoten'?'flight-gneiss-1':region==='surry'?'flight-granite-1':'flight-stone-3';
    return m;
  });
  function floorIndex(pos,index,size) {
    const cells=16,bins=Array.from({length:cells*cells},()=>[]);
    function locate(value,width){return Math.max(0,Math.min(cells-1,Math.floor((value/width+.5)*cells)));}
    const [w,,d]=size;
    for(let i=0;i<index.length;i+=3){
      const a=index[i]*5,b=index[i+1]*5,c=index[i+2]*5,ax=pos[a],az=pos[a+2],bx=pos[b],bz=pos[b+2],cx=pos[c],cz=pos[c+2];
      const det=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);if(Math.abs(det)<1e-8)continue;
      const tri=[ax,az,bx,bz,cx,cz,pos[a+1],pos[b+1],pos[c+1],1/det];
      for(let z=locate(Math.min(az,bz,cz),d);z<=locate(Math.max(az,bz,cz),d);z++)for(let x=locate(Math.min(ax,bx,cx),w);x<=locate(Math.max(ax,bx,cx),w);x++)bins[z*cells+x].push(tri);
    }
    return (x,z)=>{
      if(Math.abs(x)>w*.501||Math.abs(z)>d*.501)return -Infinity;
      let height=-Infinity;
      for(const [ax,az,bx,bz,cx,cz,ay,by,cy,inv] of bins[locate(z,d)*cells+locate(x,w)]){
        const a=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))*inv,b=((cz-az)*(x-cx)+(ax-cx)*(z-cz))*inv;
        if(a>=0&&b>=0&&a+b<=1)height=Math.max(height,a*ay+b*by+(1-a-b)*cy);
      }
      return height;
    };
  }
  const models=desc.map(d=>{
    const grass=d.slot===3,pos=new Float32Array(binary,d.position,d.vertices*5),idx=new Uint16Array(binary,d.index,d.indices);
    const vertices=new T.InterleavedBuffer(pos,5),g=new T.BufferGeometry();
    g.setAttribute('position',new T.InterleavedBufferAttribute(vertices,3,0));
    g.setAttribute('uv',new T.InterleavedBufferAttribute(vertices,2,3));
    g.setIndex(new T.BufferAttribute(idx,1));g.computeVertexNormals();g.computeBoundingSphere();
    const max=grass?3000:730,mesh=new T.InstancedMesh(g,materials[grass?1:0],max);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.count=0;mesh.name=d.name;mesh.frustumCulled=false;mesh.renderOrder=grass?0:1; // after the ground, for the stencil
    group.add(mesh);return {mesh,grass,max,size:d.size,top:grass?null:floorIndex(pos,idx,d.size)};
  });
  function tile(tx,tz){
    const objects=[],ox=tx*cell,oz=tz*cell;
    const rng=k=>random(tx,tz,k);
    function local(x,z){const a=site(x,z),y=ground(x,z),r=bed(x,z);return {a,y,h:Number.isFinite(r)?Math.max(y,r):y};}
    function add(i,x,z,p,scale,height,yaw,stain,embed,stretch=1){
      const m=models[i],sx=scale,sz=scale*stretch,sy=height,c=Math.cos(yaw),s=Math.sin(yaw);
      const dx=Math.max(-.9,Math.min(.9,(ground(x+2,z)-ground(x-2,z))*.25));
      const dz=Math.max(-.9,Math.min(.9,(ground(x,z+2)-ground(x,z-2))*.25));
      const y=p.h-embed;
      // A wide scan pinned at its centre can leave its rectangular
      // underside hanging out of a cliff. Test the four outer contacts
      // in the same sheared frame used by rendering and clearance.
      if(i===3||i===4){
        const halfX=.41*m.size[0]*sx,halfZ=.41*m.size[2]*sz;
        for(let a=-1;a<=1;a+=2)for(let b=-1;b<=1;b+=2){
          const u=c*a*halfX-s*b*halfZ,v=s*a*halfX+c*b*halfZ;
          if(y+dx*u+dz*v>ground(x+u,z+v)+.12)return;
        }
      }
      objects.push({i,x,z,y,sx,sz,sy,s,c,dx,dz,stain,exposure:p.a?.[4]??1});
    }
    const localLevel=world.waterLevel;
    // Stones are cleared from the hotel's mown fields.
    const mown=(x,z)=>region==='dixville'&&ground(x,z)-localLevel<30&&Math.hypot((x+420)/560,(z+400)/420)<1;
    // The wide shelf and face scans read as dark fallen logs on the caldera
    // wall; its own survey carries the ledges, so only boulders fall there.
    const slabs=region!=='crater';
    for(let j=0;j<14;j++){
      const k=j*19+17,x=ox+(j%4+rng(k))*(cell/4),z=oz+(Math.floor(j/4)+rng(k+1))*(cell/4),p=local(x,z);
      if(p.a[3]<.27)continue;
      const nearBank=Number.isFinite(localLevel)&&p.y-localLevel<18,rock=p.a[0],shore=p.a[1],trees=p.a[2];
      const armor=region==='surry'&&shore>.88;
      let chance=.06+.66*rock+.45*shore+(nearBank?.16:0);
      if(trees>.8&&rock<.4&&!nearBank)chance=.08;
      // Bare slickrock keeps few loose stones.
      if(region==='canyon')chance=rock>.62?.34:.07;
      if(region==='yellowstone'&&rock<.30)chance*=.35;
      // Limestone blocks come to rest on the turfed banks above Oeschinensee.
      if(region==='swiss'&&Math.hypot(ground(x+4,z)-ground(x-4,z),ground(x,z+4)-ground(x,z-4))>2.4)chance=Math.max(chance,.46);
      if(rng(k+2)>chance||mown(x,z))continue;
      // A boulder cannot rest on the steep caldera wall; sheared onto it,
      // the scan stretched into a dark log.
      if(!slabs&&Math.hypot(ground(x+4,z)-ground(x-4,z),ground(x,z+4)-ground(x,z-4))>5)continue;
      const coast=region==='acadia'||region==='lofoten';
      // A bare shelf belongs to a crag or a waterline. Level moor a few
      // metres above the water read as broken paving.
      // Rock-class ground that is level carries turf; a slab there is paving.
      const craggy=region==='canyon'||Math.hypot(ground(x+4,z)-ground(x-4,z),ground(x,z+4)-ground(x,z-4))>2;
      const isShelf=slabs&&!armor&&j%3===0&&(rock>.48&&craggy||nearBank&&(shore>.2&&(craggy||p.y-localLevel<6)||p.y-localLevel<4))&&rng(k+10)<(coast?.88:.15);
      const isFace=slabs&&!armor&&(rock>.62||region==='canyon')&&j%4===1;
      const i=isFace?4:isShelf?3:Math.floor(rng(k+3)*3),m=models[i];
      const scale=armor?.40+.32*rng(k+4):isFace?.45+.36*rng(k+4):isShelf?.36+.36*rng(k+4):(.56+1.05*rng(k+4))*(.85+.38*rock);
      const height=scale*(isShelf?.85:isFace?.65:armor?.7:.8);
      // A hard road or house at an outer contact invalidates the larger scan.
      const radius=Math.max(m.size[0],m.size[2])*scale*.36;
      if(radius>3&&[[1,0],[-1,0],[0,1],[0,-1]].some(([a,b])=>site(x+a*radius,z+b*radius)[3]<.20))continue;
      add(i,x,z,p,scale,height,isShelf||isFace?Math.atan2(ground(x+4,z)-ground(x-4,z),ground(x,z+4)-ground(x,z-4))+.65*(rng(k+5)-.5):rng(k+5)*6.28,.98+.27*rng(k+6),m.size[1]*height*(isFace?.44:isShelf?.36:.29));
    }
    if(region==='surry'){
      // A narrow graded shoulder consists of contiguous angular aggregate.
      // Retain the main crest road and the native armour outside that grade.
      for(let row=0;row<25;row++)for(let col=0;col<25;col++){
        const k=2400+(row*25+col)*3,x=ox+(col+rng(k))*(cell/25),z=oz+(row+rng(k+1))*(cell/25);
        const east=x+1070,south=z+2635,along=.9969*east+.07865*south,across=Math.abs(-.07865*east+.9969*south);
        if(along<28||along>506||across<10||across>38)continue;
        const p=local(x,z);if(p.a[1]<.72)continue;
        const i=Math.floor(rng(k+2)*3),scale=.43+.37*rng(k+1);
        add(i,x,z,p,scale,scale*.67,rng(k+2)*6.28,.90+.28*rng(k),models[i].size[1]*scale*.19,1.04);
        objects[objects.length-1].riprap=true;
      }
    }
    // Resolve the wet edge from the elevation field itself. The land-cover
    // map can be tens of metres from the actual shore on a small island.
    // Work only in cells crossed by the waterline. Clusters run along the
    // contour, with a wet, low toe and drier blocks higher on the bank.
    if(Number.isFinite(localLevel)&&region!=='yellowstone'&&region!=='canyon'){
      const sea=region==='acadia'||region==='lofoten';
      const samples=new Float32Array(49);
      for(let v=0;v<=6;v++)for(let u=0;u<=6;u++)
        samples[v*7+u]=ground(ox+u*8,oz+v*8)-localLevel;
      for(let v=0;v<6;v++)for(let u=0;u<6;u++){
        const a=v*7+u,b=a+1,d=a+7,e=d+1;
        const lo=Math.min(samples[a],samples[b],samples[d],samples[e]);
        const hi=Math.max(samples[a],samples[b],samples[d],samples[e]);
        if(!(lo<.26&&hi>.16&&hi-lo>.18))continue;
        const k=5000+a*130;
        const gx=(samples[b]+samples[e]-samples[a]-samples[d])/16;
        const gz=(samples[d]+samples[e]-samples[a]-samples[b])/16;
        const slope=Math.hypot(gx,gz);
        if(slope<.018||slope>1.15)continue;
        const px=ox+8*u+4,pz=oz+8*v+4;
        const band=.46+.26*Math.sin(px*.16+pz*.11)+.21*Math.sin(pz*.35-px*.17);
        if(rng(k)>(sea?.7:.24)+band*.59)continue;
        const nx=gx/slope,nz=gz/slope;
        const rise=(.12-(ground(px,pz)-localLevel))/slope;
        const core=Math.min(3.9,Math.max(-3.9,rise));
        const n=Math.floor((sea?3:2)+band*(sea?5:4));
        for(let t=0;t<n;t++){
          const j=k+1+t*7,along=(rng(j)-.5)*8;
          const across=core+(rng(j+1)-.38)*(t<2?1.7:3.6);
          const x=px+nx*across-nz*along,z=pz+nz*across+nx*along;
          const base=ground(x,z),h=base-localLevel;
          if(!(h>-.34&&h<1.36))continue;
          const width=(t<2?.58+.78*rng(j+2):.12+.50*rng(j+2))*(sea?1:.81);
          if(h<-.35*width||world.openRoadAt?.(x,z,width)||world.estateDriveAt?.(x,z,width)||world.blocksLooseStone?.(x,z)||
             (world.buildings?.clearance(x,z)??-Infinity)>base+.1||
             (world.landscape?.outcrops?.clearance(x,z)??-Infinity)>base+.12)continue;
          const i=Math.floor(3*rng(j+3)),heading=Math.atan2(nz,nx);
          const wet=Math.max(0,Math.min(1,1-h*1.65));
          const shade=(.68+.37*rng(j+4))*(1-.55*wet);
          add(i,x,z,{h:base},width,width*(.49+.25*rng(j+5)),heading+rng(j+6)-.5,shade,
            models[i].size[1]*width*.23,.75+.33*rng(j+1));
          objects[objects.length-1].bank=true;
        }
      }
    }
    if(region==='canyon')return objects;
    for(let cl=0;cl<8;cl++){
      const k=400+cl*92,x=ox+rng(k)*cell,z=oz+rng(k+1)*cell,p=local(x,z);
      if(p.a[3]<.38||p.a[0]>.74||p.a[1]>.72)continue;
      const forest=p.a[2]>.70,density=forest?.29:.91;
      if(rng(k+2)>density||mown(x,z))continue;
      const count=forest?7:21,rad=forest?3.8:5.6;
      for(let b=0;b<count;b++){
        const j=k+5+b*4,dir=rng(j)*6.28,r=rad*Math.sqrt(rng(j+1)),u=x+r*Math.cos(dir),v=z+r*Math.sin(dir);
        const y=ground(u,v),surface=bed(u,v);
        if(!Number.isFinite(surface)||surface-y>1.5)continue;
        const i=5+Math.floor(4*rng(j+2));
        let scale=(forest?2.25:3.25)*(.75+.80*rng(j+3));
        add(i,u,v,{h:Math.max(y,surface)},scale,scale*(forest?.77:.88),dir,.72+.31*rng(j+2),.06,1.3);
      }
    }
    return objects;
  }
  function rebuild(cx,cz) {
    for(const [key,val] of entries)if(Math.abs(val.tx-cx)>4||Math.abs(val.tz-cz)>4)entries.delete(key);
    neighbors.clear();stones.length=0;stats.rock=0;stats.grass=0;stats.bank=0;stats.revision=(stats.revision||0)+1;for(const m of models)m.mesh.count=0;
    const candidates=[];
    for(let j=cz-4;j<=cz+4;j++)for(let i=cx-4;i<=cx+4;i++){
      const key=i+','+j;if(!entries.has(key))entries.set(key,{tx:i,tz:j,objects:tile(i,j)});
      candidates.push(...entries.get(key).objects);
    }
    candidates.sort((a,b)=>(a.x-eye.x)**2+(a.z-eye.y)**2-((b.x-eye.x)**2+(b.z-eye.y)**2));
    for(const o of candidates){
      const {i,x,z,y,sx,sz,sy,s,c,dx,dz,stain}=o,m=models[i],index=m.mesh.count;
      if(index>=m.max||Math.hypot(x-eye.x,z-eye.y)>(m.grass?181:231))continue;
      matrix.set(c*sx,0,-s*sz,x,(dx*c+dz*s)*sx,sy,(-dx*s+dz*c)*sz,y,s*sx,0,c*sz,z,0,0,0,1);
      m.mesh.setMatrixAt(index,matrix);
      const tint=m.grass?grassTone:rockTone;
      color.setRGB(stain*(.52+1.03*tint[0]),stain*(.52+1.03*tint[1]),stain*(.52+1.03*tint[2]));
      if(!m.grass&&region==='lofoten'){
        // The scan already carries rock reflectance. Use relative local
        // mineral hue and one modest measured exposure term, not a second
        // multiplication by the ground's absolute color. Actual dusk
        // light and relief shadows still apply in the material. Tidal
        // stain retains the existing darker wet toe below the dry slope.
        const mean=Math.max(.04,.2126*tint[0]+.7152*tint[1]+.0722*tint[2]);
        const value=.87*stain*(.82+.18*o.exposure);
        color.setRGB(value*(.76+.24*tint[0]/mean),value*(.76+.24*tint[1]/mean),value*(.76+.24*tint[2]/mean));
      }else if(!m.grass&&region!=='acadia'){
        // The atlas already contains sunlit stone. Reintroduce local
        // reflectance before Three applies the world lighting.
        const beam=o.exposure;
        color.r*=tint[0]*(.27+.71*beam);
        color.g*=tint[1]*(.36+.66*beam);
        color.b*=tint[2]*(.54+.55*beam);
      }
      // Dam stone is one pale grey granite; only its value varies.
      if(o.riprap)color.setRGB(stain*1.12,stain*1.12,stain*1.13);
      if(o.bank){color.r*=.64;color.g*=.84;color.b*=.94;}
      if(m.grass&&region==='yosemite')color.multiply(new T.Color(0xffdfa0));
      m.mesh.setColorAt(index,color);m.mesh.count++;
      if(m.grass){stats.grass++;continue;}
      if(o.bank)stats.bank++;
      stats.rock++;stones.push({x,z,bank:o.bank,width:m.size[0]*sx,depth:m.size[2]*sz,height:m.size[1]*sy*.69});
      const r=Math.hypot(m.size[0]*sx,m.size[2]*sz)*.5;
      for(let iz=Math.floor((z-r)/12);iz<=Math.floor((z+r)/12);iz++)for(let ix=Math.floor((x-r)/12);ix<=Math.floor((x+r)/12);ix++){
        const key=ix+','+iz;if(!neighbors.has(key))neighbors.set(key,[]);neighbors.get(key).push(o);
      }
    }
    for(const m of models){m.mesh.instanceMatrix.needsUpdate=true;if(m.mesh.instanceColor)m.mesh.instanceColor.needsUpdate=true;}
  }
  function clearance(x,z){
    let top=-Infinity;
    for(const o of neighbors.get(Math.floor(x/12)+','+Math.floor(z/12))||[]){
      const dx=x-o.x,dz=z-o.z;
      const h=models[o.i].top((dx*o.c+dz*o.s)/o.sx,(-dx*o.s+dz*o.c)/o.sz);
      if(Number.isFinite(h))top=Math.max(top,o.y+dx*o.dx+dz*o.dz+h*o.sy);
    }
    return top;
  }
  return {rebuild,clearance,stats,stones,time(t){clock.value=t;},dispose(){
    parent.remove(group);for(const m of models){m.mesh.geometry.dispose();m.mesh.dispose();}
    materials.forEach(m=>m.dispose());photo.dispose();neighbors.clear();entries.clear();
  }};
};
