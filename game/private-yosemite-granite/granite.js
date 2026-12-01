/* Surveyed Lower Yosemite Fall surfaces. Licensing and field methods are in CREDITS.md. */
export function installYosemiteGranite(T,renderer,scene,world){
  const records=[],materials=[],maps=[];
  // In the standalone player the module and its sibling assets each have their own blob URL.
  const asset=name=>import.meta.url.startsWith('blob:')
    ? window.aerieAssetURL('private-yosemite-granite/'+name)
    : new URL(name,import.meta.url).href;
  let detailCount=0;
  let enabled=true,requested=false,ready=false,active=false,dead=false,last=null,error=null;
  const distance=(x,z)=>Math.hypot(Math.max(2460-x,x-2700,0),Math.max(-2020-z,z+1750,0));
  const originalClearance=world.clearance,rockCells=new Map();
  const cell=(x,z)=>Math.floor(x/4)*65536+Math.floor(z/4);
  function addDryContact(pos,ix,offset){
    for(let i=offset;i<ix.length;i+=3){
      const a=ix[i]*3,b=ix[i+1]*3,c=ix[i+2]*3,ax=pos[a],az=pos[a+2];
      const ux=pos[b]-ax,uz=pos[b+2]-az,vx=pos[c]-ax,vz=pos[c+2]-az,det=ux*vz-vx*uz;
      if(det>=-.0001)continue;
      const face=[ax,az,pos[a+1],vz/det,-vx/det,-uz/det,ux/det,pos[b+1]-pos[a+1],pos[c+1]-pos[a+1]];
      for(let x=Math.floor((ax+Math.min(0,ux,vx))/4);x<=Math.floor((ax+Math.max(0,ux,vx))/4);x++)
        for(let z=Math.floor((az+Math.min(0,uz,vz))/4);z<=Math.floor((az+Math.max(0,uz,vz))/4);z++){
          const key=x*65536+z;if(!rockCells.has(key))rockCells.set(key,[]);rockCells.get(key).push(face);
        }
    }
  }
  function rockTop(x,z){
    let top=-Infinity;for(const [ax,az,ay,ux,uz,vx,vz,by,cy]of rockCells.get(cell(x,z))||[]){
      const dx=x-ax,dz=z-az,u=dx*ux+dz*uz,v=dx*vx+dz*vz;
      if(u>=0&&v>=0&&u+v<=1)top=Math.max(top,ay+u*by+v*cy);
    }return top;
  }
  function groundContact(x,z,y){
    const surface=originalClearance(x,z,y);
    // Heading, wind and gaze probe terrain far from the eagle. Only the bird's local
    // rock contact needs to consult the exact new upward triangles.
    if(!active||!last||!Number.isFinite(y)||Math.abs(y-surface)>2.7||Math.abs(last.y-surface)>2.7||Math.abs(x-last.x)>2||Math.abs(z-last.z)>2)return surface;
    return Math.max(surface,rockTop(x,z));
  }
  world.clearance=groundContact;
  async function bytes(name){
    const r=await fetch(asset(name));if(!r.ok)throw Error('Yosemite field '+r.status);
    return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  async function photograph(){
    let map;
    if(renderer.extensions.has('WEBGL_compressed_texture_astc')){
      const buf=await bytes('granite.astc.gz'),dv=new DataView(buf),data=new Uint8Array(buf);
      if(dv.getUint32(0)!==0x504c5431)throw Error('Invalid Yosemite photograph');
      const w=dv.getUint16(4,true),h=dv.getUint16(6,true),levelCount=dv.getUint8(9),levels=[];let offset=10+4*levelCount;
      for(let i=0;i<levelCount;i++){const len=dv.getUint32(10+4*i,true);levels.push({width:Math.max(1,w>>i),height:Math.max(1,h>>i),data:data.subarray(offset,offset+len)});offset+=len;}
      if(offset!==buf.byteLength)throw Error('Incomplete Yosemite levels');
      map=new T.CompressedTexture(levels,w,h,T.RGBA_ASTC_6x6_Format,T.UnsignedByteType);map.flipY=false;map.generateMipmaps=false;
      map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true;
    }else map=await new T.TextureLoader().loadAsync(asset('granite.webp'));
    map.colorSpace=T.NoColorSpace;map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());if(dead)map.dispose();else maps.push(map);return map;
  }
  const localHelper=`
    vec3 yosemiteChip(sampler2D localField,vec2 p,float slot){
      vec2 tile=vec2(mod(slot,2.),floor(slot/2.));
      vec2 sampleUV=.016+.968*(1.-abs(mod(p,2.)-1.));
      return texture2D(localField,vec2(.75+(tile.x+sampleUV.x)*.125,1.-(tile.y+sampleUV.y)*.125)).rgb;
    }
  `;
  function clone(stock,kind){
    const m=stock.clone();Object.assign(m.uniforms,stock.uniforms);m.onBeforeCompile=stock.onBeforeCompile;
    m.customProgramCacheKey=()=>stock.customProgramCacheKey()+'|lower-yosemite-'+kind+'-v1';materials.push(m);return m;
  }
  function cliff(stock,photo){
    const m=clone(stock,'terrain'),uniforms='uniform sampler2D cathedralGranite,westFace,valleyCover,meadowPlantField;';
    if(!m.fragmentShader.includes(uniforms)||!m.fragmentShader.includes('float crown=texture2D')||!m.fragmentShader.includes('exposedBed*.985);'))throw Error('Unrecognized Yosemite terrain lighting');
    // The original meadowField contributes only inside the distant El Capitan Meadow rectangle.
    // The two local waterfall sections cannot intersect it and can reuse its texture slot.
    m.uniforms.meadowPlantField={value:photo};
    const jointField=`
      vec3 projectedCrack(sampler2D tex,vec2 id,vec2 p){
        vec3 h=fract(vec3(id.xyx)*vec3(.1031,.1030,.0973));h+=dot(h,h.yzx+33.33);
        vec3 k=fract((h.xxy+h.yzz)*h.zyx);float angle=(k.z-.5)*.46;
        vec2 q=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*(p-id);
        vec2 uv=clamp(.5+(k.xy-.5)*.27+q*.34,.018,.982);float low=k.x>.5?.407:.669;
        return texture2D(tex,vec2(.752+.246*uv.x,1.-(low+.246*(1.-uv.y)))).rgb;
      }
      vec3 jointNeighborhood(sampler2D tex,vec2 p){
        vec2 i=floor(p),f=p-i;bool lower=f.x+f.y<1.;
        vec2 a=lower?i:i+vec2(1.),b=i+vec2(1.,0.),c=i+vec2(0.,1.);
        vec3 w=lower?vec3(1.-f.x-f.y,f.x,f.y):vec3(f.x+f.y-1.,1.-f.y,1.-f.x);
        w=max(w,vec3(0.));w=w*w;w/=max(.001,w.x+w.y+w.z);
        return w.x*projectedCrack(tex,a,p)+w.y*projectedCrack(tex,b,p)+w.z*projectedCrack(tex,c,p);
      }
`;
    const site=`
      vec3 fieldPigment=vec3(0.);float fieldWeight=0.;
      vec2 bankUV=(xz-vec2(2460.,-1975.))/vec2(240.,225.);
      vec3 actualBank=vec3(0.);float bankWeight=0.;
      if(d<250.&&all(greaterThan(bankUV,vec2(0.)))&&all(lessThan(bankUV,vec2(1.)))){
        vec4 localBank=texture2D(meadowPlantField,vec2(bankUV.x*.5859375,1.-(.43212890625+bankUV.y*.54931640625)));
        bankWeight=localBank.a*(1.-smoothstep(165.,250.,d));
        if(bankWeight>.006){
          vec3 macro=yosemiteChip(meadowPlantField,xz/vec2(3.81,3.25)+.14*sin(xz.yx*.21),3.);
          vec3 grain=yosemiteChip(meadowPlantField,xz/vec2(.87,1.08),1.);
          float val=dot(macro,vec3(.24,.59,.17)),spark=dot(grain,vec3(.24,.59,.17));
          vec3 pigment=localBank.rgb*(.98+(val-.555)*1.54+(spark-.55)*.62);
          actualBank=pow(max(pigment,vec3(.045)),vec3(2.18));
          fieldPigment=actualBank*bankWeight;fieldWeight=bankWeight;
        }
      }
      if(wp.z< -1785.&&wp.z> -2150.&&wp.x>2330.&&wp.x<2660.&&wp.y>1216.&&d<375.){
        vec3 ray=wp-vec3(2631.20344,1227.22,-1805.72654);
        vec2 bedBounds=clamp((vec2(134.,173.)-abs(xz-vec2(2495.,-1960.)))/vec2(20.,28.),0.,1.);
        float dryFace=(1.-smoothstep(.42,.86,normal.y))*(1.-smoothstep(.20,.49,veg))*bedBounds.x*bedBounds.y*smoothstep(1219.,1235.,wp.y);
        if(dryFace>.006){
          // Two bounded, one-way projections preserve the direction of the local joints.
          // No mirror or periodic sampling is used on these metre-scale cliff features.
          vec2 px=vec2(.5+(wp.z+1889.)/153.,(wp.y-1214.)/137.);
          vec2 pz=vec2(.5+(wp.x-2510.)/153.,(wp.y-1217.)/147.);
          float westWeight=smoothstep(0.,.13,min(min(px.x,1.-px.x),min(px.y,1.-px.y)));
          float eastWeight=smoothstep(0.,.13,min(min(pz.x,1.-pz.x),min(pz.y,1.-pz.y)));
          vec3 first=texture2D(meadowPlantField,vec2(.752+.246*clamp(px.x,0.,1.),1.-(.407+.246*(1.-clamp(px.y,0.,1.))))).rgb;
          vec3 second=texture2D(meadowPlantField,vec2(.752+.246*clamp(pz.x,0.,1.),1.-(.669+.246*(1.-clamp(pz.y,0.,1.))))).rgb;
          float proj=smoothstep(.18,.80,abs(normal.x)/(abs(normal.x)+abs(normal.z)+.0001));
          float balance=mix(eastWeight,westWeight,proj);
          vec3 donor=(second*eastWeight*(1.-proj)+first*westWeight*proj)/max(.001,balance)*vec3(1.025,1.006,.970);
          float strength=dryFace*.94*balance*(1.-smoothstep(275.,375.,d));
          // Resolve metre-scale cracks with directionally oriented photographic neighborhoods.
          vec2 tangent=abs(normal.x)>abs(normal.z)?wp.zy:wp.xy;
          vec3 fractures=jointNeighborhood(meadowPlantField,(tangent-vec2(tangent.x<0.?-1900.:2510.,1240.))/vec2(12.5,13.7));
          float edge=clamp((abs(abs(normal.x)-abs(normal.z))-.03)*4.,0.,1.);
          donor=mix(donor,fractures,.66*edge);
          fieldPigment=mix(fieldPigment,pow(donor,vec3(2.18)),strength);fieldWeight=mix(fieldWeight,1.,strength);
        }
        float zd=dot(ray,vec3(-.545516,.335358,-.768080));
        vec2 p=vec2(.5+.751228*dot(ray,vec3(.813182,-.010020,-.581924))/max(1.,zd),
                   .5-1.33553*dot(ray,vec3(.202849,.942037,.267241))/max(1.,zd));
        if(all(greaterThan(p,vec2(.003)))&&all(lessThan(p,vec2(.997)))){
          vec4 field=texture2D(meadowPlantField,vec2(p.x*.75,1.-p.y*.421875));
          float depthMatch=(1.-smoothstep(8.,28.,abs(90.+245.*field.a-zd)))*smoothstep(.022,.095,field.a);
          float wt=depthMatch*smoothstep(.045,.33,dot(normal,normalize(-ray)))*(1.-smoothstep(275.,375.,d));
          wt*=1.-smoothstep(.70,.91,normal.y);
          fieldPigment=mix(fieldPigment,pow(max(field.rgb,vec3(.035)),vec3(2.18)),wt*.985);fieldWeight=mix(fieldWeight,1.,wt*.985);
        }
      }

      vec3 c=vec3(0.);
      fieldPigment/=max(.001,fieldWeight);
      fieldWeight=smoothstep(.002,.91,fieldWeight);
    `;
    // Fully owned rock and bank pixels can bypass the distant granite/soil lookups.
    // Both paths use native hillshade, measured sky visibility, crown shadow and aerial haze.
    let f=m.fragmentShader.replace(uniforms,uniforms+localHelper+jointField);
    const lo=f.indexOf('float radial=max(abs(photoUv.x-.5)'),hi=f.indexOf('vec3 microX=',lo),h0=f.indexOf('float localHorizon=landformHorizon.y'),h1=f.indexOf('c*=mix(1.,.63+',h0);
    if(lo<0||hi<lo||h0<hi||h1<h0)throw Error('Yosemite hillshade layout changed');
    const daylight=f.slice(lo,hi)+'float sunlit=occ.r;'+f.slice(h0,h1);
    f=f.slice(0,h0)+f.slice(h1);f=f.slice(0,lo)+f.slice(hi);
    f=f.replace('float materialWeight=',daylight+`
      float skyView=occ.g;
      vec3 ambient=vec3(.51,.61,.76)*(.66+.34*max(normal.y,0.))*(.69+.31*skyView);
      vec3 direct=vec3(1.25,.98,.69)*(.14+1.02*max(0.,dot(normal,sun)))*sunlit;
    `+site+'if(fieldWeight<.9999){float materialWeight=')
      .replace('vec3 c=mix(photo,mix(stoneColor','c=mix(photo,mix(stoneColor')
      .replace('float incidence=max(0.,dot(relieved,sun)),sunlit=occ.r;','float incidence=max(0.,dot(relieved,sun));')
      .replace('float skyView=occ.g,relief=','float relief=')
      .replace('vec3 ambient=vec3(.51,.61,.76)*(.66+.34*max(normal.y,0.))*(.69+.31*skyView);\n        vec3 direct=', 'ambient=vec3(.51,.61,.76)*(.66+.34*max(normal.y,0.))*(.69+.31*skyView);\n        direct=')
      .replace('float crown=texture2D','} if(fieldWeight>.001)c=mix(c,fieldPigment*(ambient+direct),fieldWeight);float crown=texture2D')
      .replace('if(exposedBed>.003){','if(exposedBed>.003&&bankWeight<.999){').replace('exposedBed*.985);','exposedBed*.985*(1.-bankWeight));');
    m.fragmentShader=f;
    return m;
  }
  function stones(stock,photo){
    const m=clone(stock,'boulders');m.uniforms.mineral={value:photo};
    m.vertexShader='attribute vec4 sitePlane;varying vec4 joint;\n'+m.vertexShader.replace('point=position;','joint=sitePlane;point=position;');
    m.fragmentShader=m.fragmentShader.replace('vec3 mineralAt',localHelper+'\nvarying vec4 joint;\nvec3 mineralAt');
    const a=m.fragmentShader.indexOf('vec3 facet='),z=m.fragmentShader.indexOf('vec3 view=');
    if(a<0||z<a)throw Error('Unrecognized stone lighting');
    m.fragmentShader=m.fragmentShader.slice(0,a)+`
      vec3 facet=normalize(cross(dFdx(point),dFdy(point)));
      vec3 n=normalize(mix(facet,joint.xyz*2.-1.,joint.a*.73));vec3 w=abs(n);
      vec2 plane=w.y>w.x&&w.y>w.z?point.xz:(w.x>w.z?point.zy:point.xy);
      vec3 slab=yosemiteChip(mineral,plane/vec2(2.21,2.65),w.y>.58?0.:1.);
      vec3 chip=yosemiteChip(mineral,plane/vec2(.48,.66)+.14*slab.r,1.);
      vec3 fleck=yosemiteChip(mineral,plane/vec2(.065,.082),4.);
      float mineralLight=dot(fleck,vec3(.24,.59,.17)),tone=clamp(.505+.64*(base.r-.48),.37,.70);
      vec3 alb=clamp(tone+.91*(slab-.55)+.44*(chip-.55)+.30*(mineralLight-.55),.15,.83)*vec3(1.044,1.008,.944);
      float wet=max(faceWater.x*.88,smoothstep(.47,1.,faceWater.y)*.60);
      alb*=mix(1.,.54,wet);
      float slope=max(0.,dot(n,normalize(vec3(-.58,.73,.36))));
      vec3 light=vec3(.48,.55,.67)*(.52+.68*slope)+vec3(.89,.74,.56)*max(0.,dot(n,sun))*(1. /* direct terrain visibility */);
    `+m.fragmentShader.slice(z);
    return m;
  }
  function set(value){if(active===value)return;active=value;for(const r of records){r.mesh.material=value?r.replacement:r.native;if(r.geometry)r.mesh.geometry=value?r.geometry:r.original;}}
  async function load(){
    requested=true;
    try{
      const [photo,data,talus]=await Promise.all([photograph(),bytes('planes.bin.gz'),bytes('talus.bin.gz')]);if(dead)return;
      const terrain=[],blocks=[];scene.traverse(m=>{
        if(m.name==='Yosemite Creek · registered granite blocks')blocks.push(m);
        if(m.name!=='Yosemite Falls · creek, lip and basin · terrain section')return;
        m.geometry.computeBoundingBox();const b=m.geometry.boundingBox;if(b.max.z> -2080&&b.min.z< -1760&&b.max.x>2400&&b.min.x<2690)terrain.push(m);
      });
      if(terrain.length!==2||blocks.length!==1)throw Error('Unexpected local terrain owners');
      const byMaterial=new Map();for(const mesh of terrain){const native=mesh.material;if(!byMaterial.has(native))byMaterial.set(native,cliff(native,photo));records.push({mesh,native,replacement:byMaterial.get(native)});}
      const mesh=blocks[0],g=mesh.geometry,p=g.attributes.position;if(data.byteLength!==p.count*4)throw Error('Wrong granite registration');
      // Append visible dry fragments to the same draw. Keep every surveyed creek block and waterline vertex immutable.
      const packet=new DataView(talus),nv=packet.getUint32(0,true),ni=packet.getUint32(4,true),first=g.attributes.position.count;
      if(talus.byteLength!==8+nv*7+ni*2||first+nv>65535)throw Error('Misaligned creek surface');
      const coords=new Int16Array(talus,8,nv*3),tones=new Uint8Array(talus,8+nv*6,nv);
      const pos=new Float32Array((first+nv)*3),color=new Float32Array(pos.length),optical=new Uint8Array((first+nv)*2),joint=new Uint8Array((first+nv)*4),ix=new Uint16Array(g.index.count+ni);
      pos.set(p.array);color.set(g.attributes.color.array);optical.set(g.attributes.stoneSurface.array);joint.set(new Uint8Array(data));ix.set(g.index.array);
      for(let i=0;i<nv;i++){
        const k=3*i,j=3*(first+i);pos[j]=2480+coords[k]*.01;pos[j+1]=1180+coords[k+1]*.01;pos[j+2]=-1960+coords[k+2]*.01;
        color[j]=color[j+1]=color[j+2]=tones[i]/255;joint.set([128,255,128,0],4*(first+i));
      }
      for(let i=0;i<ni;i++)ix[g.index.count+i]=first+packet.getUint16(8+7*nv+2*i,true);
      const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(pos,3));geometry.setIndex(new T.BufferAttribute(ix,1));
      geometry.setAttribute('color',new T.BufferAttribute(color,3));geometry.setAttribute('stoneSurface',new T.BufferAttribute(optical,2,true));
      geometry.setAttribute('sitePlane',new T.BufferAttribute(joint,4,true));geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();addDryContact(pos,ix,g.index.count);detailCount=ni/3;
      records.push({mesh,native:mesh.material,replacement:stones(mesh.material,photo),original:g,geometry});
      ready=true;if(last)update(last);
    }catch(e){error=String(e);dispose();console.warn('Private Lower Yosemite Fall field unavailable',e);}
  }
  function update(player){if(dead)return;last=player;const near=distance(player.x,player.z)<180&&player.y<1450;
    if(enabled&&near&&!requested)load();if(ready)set(enabled&&near);}
  async function prime(spawn){if(spawn&&distance(spawn.x,spawn.z)<180&&spawn.y<1450){last=spawn;if(!requested)await load();}}
  function dispose(){if(dead)return;dead=true;set(false);ready=false;if(world.clearance===groundContact)world.clearance=originalClearance;rockCells.clear();for(const m of materials)m.dispose();for(const m of maps)m.dispose();for(const r of records)r.geometry?.dispose();}
  return {update,prime,dispose,setEnabled(on){enabled=!!on;if(last)update(last);},state(){return {enabled,active,ready,requested,error,sections:records.length,nativeStoneVertices:18064,dryTalusTriangles:detailCount};}};
}
