// The focused image and terrain grid share this UTM-registered footprint.
(() => {
  'use strict';
  const x=1079,z=7424,half=352,side=705;
  const asset=file=>window.aerieAssetURL?.('mount-major-focus/'+file)||'mount-major-focus/'+file;
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const mix=(a,b,t)=>a+(b-a)*t;
  function smooth(v,a,b){
    const t=clamp((v-a)/(b-a),0,1);
    return t*t*(3-2*t);
  }
  function triangle(a,b,c,d,s,t){
    return s+t<=1?a+(b-a)*s+(c-a)*t:d+(c-d)*(1-s)+(b-d)*(1-t);
  }
  function sample(field,size,u,v){
    const x=clamp(u*(size-1),0,size-1),z=clamp(v*(size-1),0,size-1);
    const i=Math.min(size-2,Math.floor(x)),j=Math.min(size-2,Math.floor(z)),k=j*size+i;
    return mix(mix(field[k],field[k+1],x-i),mix(field[k+size],field[k+size+1],x-i),z-j)/255;
  }
  async function read(file,bytes){
    const response=await fetch(asset(file));
    if(!response.ok)throw Error('Unable to open '+file);
    let buffer=await response.arrayBuffer();
    const header=new Uint8Array(buffer,0,Math.min(2,buffer.byteLength));
    if(header[0]===0x1f&&header[1]===0x8b){
      if(window.pako){
        const decoded=window.pako.inflate(new Uint8Array(buffer));
        buffer=decoded.buffer.slice(decoded.byteOffset,decoded.byteOffset+decoded.byteLength);
      }else{
        buffer=await new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      }
    }
    if(buffer.byteLength!==bytes)throw Error('Unexpected dimensions for '+file);
    return buffer;
  }
  function decode(buffer){
    const data=new DataView(buffer),heights=new Float32Array(side*side);
    for(let j=0;j<side;j++){
      let prior=0;
      for(let i=0;i<side;i++){
        const k=j*side+i,code=data.getUint16(k*2,true);
        prior=i===0?code:prior+((code>>>1)^-(code&1));
        if(prior<0||prior>65535)throw Error('Invalid Mount Major height delta');
        heights[k]=350+prior/256;
      }
    }
    return heights;
  }
  function loadTexture(loader,file){
    return new Promise((resolve,reject)=>{
      loader.load(asset(file),async texture=>{
        try{
          await texture.image.decode?.();
          if(texture.image.width!==2048||texture.image.height!==2048)throw Error('Unexpected Mount Major image dimensions');
          texture.anisotropy=12;
          resolve(texture);
        }catch(error){texture.dispose();reject(error);}
      },undefined,reject);
    });
  }
  window.prepareMountMajorFocus=async(THREE,capabilities)=>{
    if(!capabilities.isWebGL2||capabilities.maxTextureSize<2048||!window.Martini)return null;
    // Optional pack failure must not fail the game's ordinary scenery loader.
    const loader=new THREE.TextureLoader(new THREE.LoadingManager());
    const [orthoResult,specimensResult,terrainResult]=await Promise.allSettled([
      loadTexture(loader,'ortho.webp'),
      loadTexture(loader,'specimens.webp'),
      Promise.all([read('height-delta.bin',2*side*side).then(decode),read('mask.bin',352*352),read('height.bin',128*128)])
    ]);
    if([orthoResult,specimensResult,terrainResult].some(result=>result.status==='rejected')){
      for(const result of [orthoResult,specimensResult])if(result.status==='fulfilled')result.value.dispose();
      return null;
    }
    const ortho=orthoResult.value,specimens=specimensResult.value;
    const [heights,maskBytes,rockBytes]=terrainResult.value;
    const mask=new Uint8Array(maskBytes),rock=new Uint8Array(rockBytes);
    const mean=rock.reduce((sum,v)=>sum+v,0)/rock.length/255;
    const owned={geometry:null,material:null};
    let disposed=false;
    function dispose(){
      if(disposed)return;
      disposed=true;
      owned.geometry?.dispose();owned.material?.dispose();ortho.dispose();specimens.dispose();
    }
    function refine(grid,left,top,width,depth,nx,nz){
      if(x<left||x>=left+width||z<top||z>=top+depth)return null;
      const dx=width/nx,dz=depth/nz;
      // Keep whole native cells outside the fit and its boundary on native triangles.
      const c0=Math.max(0,Math.ceil((x-half-left)/dx)),c1=Math.min(nx,Math.floor((x+half-left)/dx));
      const r0=Math.max(0,Math.ceil((z-half-top)/dz)),r1=Math.min(nz,Math.floor((z+half-top)/dz));
      if(c1-c0<2||r1-r0<2)return null;
      const l=left+c0*dx,r=left+c1*dx,t=top+r0*dz,b=top+r1*dz;
      function nativeHeight(px,pz){
        const u=clamp((px-left)/dx,0,nx),v=clamp((pz-top)/dz,0,nz);
        const i=Math.min(nx-1,Math.floor(u)),j=Math.min(nz-1,Math.floor(v));
        const pos=grid.attributes.position,k=j*(nx+1)+i;
        return triangle(pos.getY(k),pos.getY(k+1),pos.getY(k+nx+1),pos.getY(k+nx+2),u-i,v-j);
      }
      function lidarHeight(px,pz){
        const u=clamp(px-x+half,0,side-1),v=clamp(pz-z+half,0,side-1);
        const i=Math.min(side-2,Math.floor(u)),j=Math.min(side-2,Math.floor(v)),k=j*side+i;
        return triangle(heights[k],heights[k+1],heights[k+side],heights[k+side+1],u-i,v-j);
      }
      function bedrock(px,pz){
        const amount=sample(mask,352,(px-x)/(half*2)+.5,(pz-z)/(half*2)+.5);
        if(amount<.03)return 0;
        const qx=(.887*px-.461*pz)*.148-.31,qz=(.461*px+.887*pz)*.148-.31;
        const mirror=k=>Math.abs(k-2*Math.floor(k*.5)-1);
        return (sample(rock,128,mirror(qx),1-mirror(qz))-mean)*1.10*smooth(amount,.04,.77);
      }
      const edgeAt=(px,pz)=>Math.min(px-l,r-px,pz-t,b-pz);
      function surface(px,pz){
        const edge=edgeAt(px,pz),native=nativeHeight(px,pz);
        if(edge<-.0001)return native;
        return mix(native,lidarHeight(px,pz)+bedrock(px,pz),smooth(edge,0,Math.max(dx,dz)*1.55));
      }
      function normal(px,pz){
        const step=mix(Math.max(dx,dz)*.65,1,smooth(edgeAt(px,pz),0,Math.max(dx,dz)));
        const nx=surface(px-step,pz)-surface(px+step,pz),nz=surface(px,pz-step)-surface(px,pz+step);
        const inverse=1/Math.hypot(nx,2*step,nz);
        return [nx*inverse,2*step*inverse,nz*inverse];
      }
      const coarse=window.matchMedia('(pointer: coarse)').matches;
      const segments=coarse?16:32,tileSize=segments+1,limit=coarse?.21:.12;
      const kernel=new window.Martini(tileSize),raster=new Float32Array(tileSize*tileSize);
      const positions=[],normals=[],indices=[];
      for(let rz=r0;rz<r1;rz++)for(let cx=c0;cx<c1;cx++){
        const ox=left+cx*dx,oz=top+rz*dz;
        for(let j=0;j<tileSize;j++)for(let i=0;i<tileSize;i++){
          raster[j*tileSize+i]=surface(ox+dx*i/segments,oz+dz*j/segments);
        }
        const tile=kernel.createTile(raster);
        for(let i=0;i<tileSize;i++){
          tile.errors[i]=tile.errors[tileSize*(tileSize-1)+i]=Infinity;
          tile.errors[i*tileSize]=tile.errors[i*tileSize+segments]=Infinity;
        }
        tile.update();
        const fit=tile.getMesh(limit),base=positions.length/3;
        for(let k=0;k<fit.vertices.length;k+=2){
          const i=fit.vertices[k],j=fit.vertices[k+1],px=ox+dx*i/segments,pz=oz+dz*j/segments;
          positions.push(px,raster[j*tileSize+i],pz);normals.push(...normal(px,pz));
        }
        for(const i of fit.triangles)indices.push(base+i);
      }
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
      geometry.setIndex(indices);geometry.computeBoundingSphere();
      owned.geometry=geometry;
      const outer=[],original=grid.index.array;
      for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
        if(i>=c0&&i<c1&&j>=r0&&j<r1)continue;
        const offset=(j*nx+i)*6;
        for(let n=0;n<6;n++)outer.push(original[offset+n]);
      }
      grid.setIndex(outer);
      return {geometry,height:(px,pz)=>px>=l&&px<=r&&pz>=t&&pz<=b?surface(px,pz):undefined,
        measurement:{bounds:[l,t,r,b],footprintTriangles:indices.length/3,method:'measured-error fitted',
          vertices:positions.length/3,removedTriangles:(c1-c0)*(r1-r0)*2}};
    }
    // Cast the low sun across the measured ridge. The interpolated exposure
    // follows the fitted triangles, including the edge of each granite shelf.
    // Two normalized bytes per vertex keep the existing texture budget.
    function summitLight(geometry,sun){
      const pos=geometry.attributes.position,field=new Uint8Array(pos.count*2);
      const stride=[2,4,7,11,17,25,36,51,72,99,135];
      const run=Math.max(.001,Math.hypot(sun.x,sun.z));
      for(let k=0;k<pos.count;k++){
        const u=pos.getX(k)-x+half,v=pos.getZ(k)-z+half;
        const open=sample(mask,352,u/(2*half),v/(2*half));
        let beam=1;
        if(open>.015||Math.hypot(pos.getX(k)-991,pos.getZ(k)-7483)<104)for(const step of stride){
          const i=u+step*sun.x/run,j=v+step*sun.z/run;
          if(i<0||j<0||i>=side-1||j>=side-1)break;
          const a=Math.floor(i),b=Math.floor(j),n=b*side+a;
          const h=triangle(heights[n],heights[n+1],heights[n+side],heights[n+side+1],i-a,j-b);
          const gap=pos.getY(k)+step*sun.y/run-h;
          beam=Math.min(beam,smooth(gap,-.16-.015*step,.18+.009*step));
          if(!beam)break;
        }
        field[2*k]=Math.round(255*open);field[2*k+1]=Math.round(255*beam);
      }
      geometry.setAttribute('summitField',new THREE.BufferAttribute(field,2,true));
    }
    function finish(terrain,tile){
      const material=terrain.clone();owned.material=material;
      material.uniforms={...terrain.uniforms,aerial:{value:ortho},sod:{value:specimens}};
      summitLight(tile.geometry,terrain.uniforms.sun.value);
      material.vertexShader='attribute vec2 summitField;varying vec2 summit;\n'+
        terrain.vertexShader.replace('void main(){','void main(){summit=summitField;');
      material.fragmentShader='varying vec2 summit;\n'+mountShader(terrain.fragmentShader);
      const mesh=new THREE.Mesh(tile.geometry,material);
      mesh.name='Mount Major · measured ground tile';
      Object.assign(mesh.userData,{terrainCaster:true,prepareFlightMaterial:true,measurement:tile.measurement});
      return mesh;
    }
    return {refine,finish,dispose};
  };

  function mountShader(source){
    return source.replace(/vec3 photo=mix\(texture2D\(aerial,photoUv\).*?;/, `vec2 mountUv=(xz-vec2(${x}.,${z}.))/${half*2}.+.5;
        mountUv.y=1.-mountUv.y;
        float localWeight=1.-smoothstep(.39,.48,max(abs(mountUv.x-.5),abs(mountUv.y-.5)));
        vec3 mountRange=texture2D(ranges,vec2(xz.x,-xz.y)/farSpan+.5).rgb;
        vec3 photo=mix(mountRange,texture2D(aerial,mountUv).rgb,localWeight);`)
      .replace('    vec3 regionalSoil', `
    // Use the distance to the sample for the pixel footprint. A quad
    // derivative across a mirrored seam can pick a different mip each
    // time the camera moves by a pixel. Inset the coarsest taps too.
    vec4 summitRock(sampler2D sheet,vec2 uv,float metres,float rate){
      float mip=clamp(log2(max(1.,496.*rate*metres*.0024)),0.,5.);
      vec2 phase=abs(mod(uv,2.)-1.);
      float edge=max(.015625,exp2(mip)/768.);
      vec2 tile=clamp(.015625+phase*.96875,vec2(edge),vec2(1.-edge));
      return textureLod(sheet,(vec2(1.)+tile)*.25,mip);
    }
    float regionMean(float bucket,bool rock){
      const float rockMeans[6]=float[6](0.3339,0.3735,0.4036,0.4301,0.4692,0.5315);
      const float woodland[6]=float[6](0.2467,0.2543,0.2608,0.266,0.2718,0.2839);
      int i=int(clamp(bucket,0.,5.));
      return rock?rockMeans[i]:woodland[i];
    }
    vec4 terrainExemplar(sampler2D sheet,vec2 uv,bool rock){
      vec4 detail=soilCapture(sheet,uv,rock?5.:15.);
      vec2 p=abs(mod(uv,2.)-1.);
      vec2 maskUV=(vec2(3.,2.)+.015625+p*.96875)*.25;
      ivec2 at=ivec2(clamp(floor(maskUV*2048.),vec2(0.),vec2(2047.)));
      // Read the packed categorical lane at mip zero without interpolation.
      float packedClass=floor((texelFetch(sheet,at,0).a*255.-17.)/6.+.5);
      float part=rock?floor(packedClass/6.):mod(packedClass,6.);
      float change=floor(6.*fieldGrain(floor(uv)+vec2(part*.381,part*.773)));
      float original=regionMean(part,rock),destination=regionMean(change,rock);
      float gain=clamp((destination+.1)/(original+.1),.77,1.22);
      detail.rgb*=mix(gain,1.,smoothstep(.012,.063,length(fwidth(uv))));
      return detail;
    }

    vec3 regionalSoil`).replace('        float green=smoothstep', `
        vec3 dxMount=dFdx(wp),dyMount=dFdy(wp);
        float locality=localWeight*(1.-smoothstep(24.,112.,d));
        float pixelSize=max(length(dxMount),length(dyMount));
        locality*=1.-smoothstep(.08,.34,pixelSize);
        if(locality>.009){
          float opening=smoothstep(.29,.50,lum(photo))*(1.-.68*smoothstep(.10,.23,photo.r-photo.b));
          float granite=clamp(opening*.98+.24*face+.03,0.,1.);
          vec2 uv=mat2(.887,.461,-.461,.887)*xz;
          vec4 litter=terrainExemplar(sod,uv*.94+.71,false);
          vec4 slabs=terrainExemplar(sod,uv*.148-.31,true);
          vec4 grain=terrainExemplar(sod,uv*.94+.29,true);
          slabs.rgb*=clamp(.66+1.25*lum(grain.rgb),.76,1.22);
          slabs.a=mix(slabs.a,grain.a,.28);
          float mixRock=smoothstep(.20,.63,granite+.035*(slabs.a-litter.a));
          vec4 detail=mix(litter,slabs,mixRock);
          float shadeGain=clamp((.16+.75*lum(photo))/(.15+.67*lum(detail.rgb)),.71,1.43);
          vec3 tint=mix(vec3(.95,.97,.91),vec3(1.04,1.013,1.004),mixRock);
          vec3 localColor=detail.rgb*tint*(mix(1.11,1.055,mixRock)*shadeGain);
          vec3 aMount=cross(dyMount,normal),bMount=cross(normal,dxMount);
          float detMount=dot(dxMount,aMount);
          vec3 gradient=(dFdx(detail.a)*aMount+dFdy(detail.a)*bMount)*sign(detMount)/max(abs(detMount),.00001);
          vec3 tilted=normalize(normal-gradient*mix(.046,.118,mixRock)*(1.-smoothstep(.035,.18,pixelSize)));
          localColor*=clamp(1.+1.18*(dot(tilted,sun)-dot(normal,sun)),.60,1.37);
          c=mix(c,localColor,locality*.93);
        }
        float green=smoothstep`).replace('/* landscape atlas */', `/* landscape atlas */
        // Retain the summit orthophoto after the coarser forest blend. Fit
        // the Rock063 displacement to the same axis as the geometry above.
        float shelf=1.-smoothstep(59.,104.,length(xz-vec2(991.,7483.)));
        float pale=smoothstep(.23,.48,lum(photo))*(1.-smoothstep(.035,.11,photo.g-photo.r));
        vec2 majorShoulder=(xz-vec2(1057.,7415.))/vec2(96.,49.);
        float exposedShelf=pale*(1.-smoothstep(.56,1.04,length(majorShoulder)));
        float ledgeWeight=localWeight*(1.-smoothstep(110.,325.,d))*
          (1.-smoothstep(.36,1.36,pixelSize))*smoothstep(.016,.29,max(summit.x,max(shelf*.34*pale,.58*exposedShelf)));
        if(ledgeWeight>.003){
          mat2 strike=mat2(.887,.461,-.461,.887);
          vec2 bed=strike*xz;
          vec2 slabUV=bed*.148-.31;
          vec4 slab=summitRock(sod,slabUV,d,.148);
          // Break repeated seams with a second, oblique set of broad joints.
          vec2 seamUV=vec2(.88*bed.x+.47*bed.y,-.47*bed.x+.88*bed.y)*vec2(.045,.093);
          vec4 joints=summitRock(sod,seamUV,d,.073);
          vec4 grit=summitRock(sod,bed*.84+.225,d,.84);
          float fine=1.-smoothstep(.05,.26,pixelSize);
          float lip=.60*slab.a+.40*joints.a;
          float facing=summitRock(sod,slabUV+.046*strike*sun.xz,d,.148).a;
          float exposed=smoothstep(-.12,.13,slab.a-facing+.08*dot(normal,sun));
          float crack=1.-smoothstep(.47,.74,lip);
          float fleck=.58*lum(slab.rgb)+.42*lum(joints.rgb);
          float dry=smoothstep(.24,.66,lum(photo));
          float high=clamp(.59+1.04*(fleck-.40)+.42*(lip-.72)+
            .55*fine*(lum(grit.rgb)-.41),.24,.86);
          vec3 mineral=mix(vec3(.79,.85,.88),vec3(1.06,1.02,.94),dry);
          vec3 stone=pow(mineral*high,vec3(2.2));
          float raking=clamp(.14+.89*dot(normal,sun)+.89*(slab.a-facing),0.,1.);
          vec3 glow=vec3(1.55,.84,.36)*summit.y*(.24+.76*exposed)*raking;
          vec3 fill=vec3(.40,.50,.65)*(.48+.52*skyView);
          vec3 granite=stone*(fill+glow)*mix(.85,1.26,dry)*(1.-.58*crack);
          // Broad joints and bleached mineral planes follow the photographed
          // outcrop. Keep the reflected sky in depressions and take only the
          // directional light from the surveyed summit horizon.
          vec4 plane=summitRock(sod,bed*vec2(.025,.047)+.17,d,.037);
          float split=1.-smoothstep(.36,.71,.58*joints.a+.42*plane.a);
          float patina=smoothstep(.23,.72,.49*lum(plane.rgb)+.51*lum(photo));
          vec3 feldspar=mix(vec3(.71,.76,.79),vec3(1.32,1.18,1.02),patina);
          vec3 bounce=vec3(.72,.61,.52)*(.46+.54*skyView);
          float ridge=clamp(.51+1.32*(plane.a-.61)+.83*(lip-.64),.12,1.);
          granite=granite*feldspar+stone*bounce*ridge;
          granite*=mix(vec3(1.12,1.03,.94),vec3(.24,.29,.36),max(split,.82*crack));
          // A low bank of cloud reflects the warm horizon onto open stone.
          // Modulate the broad light with the same elongated displacement
          // used for the joints so that the lips separate at flight speed.
          float fold=clamp(1.85*(plane.a-.52)+1.43*(joints.a-.59),-.46,.87);
          float lowBeam=1.-smoothstep(.12,.45,sun.y);
          float windowLight=smoothstep(-.39,.44,fold+.75*dot(normal,sun));
          vec3 warmSky=vec3(1.57,.78,.26)*lowBeam*(.39+.61*summit.y);
          granite+=stone*warmSky*windowLight*(.63+.74*dry)*(1.-.82*crack);
          granite*=mix(vec3(.68,.72,.80),vec3(1.39,1.23,1.09),windowLight);
          c=mix(c,granite,.93*ledgeWeight);
        }`);
  }
})();
