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
  // The leaf-off flight shows what summer foliage hides. Dark spots are evergreen
  // crowns, pale neutral ground is bare granite and the brown between is heath.
  const ridgeA=[780,7580],ridgeB=[1140,7360],span=side-1;
  function fromRidge(px,pz){
    const ex=ridgeB[0]-ridgeA[0],ez=ridgeB[1]-ridgeA[1];
    const a=clamp(((px-ridgeA[0])*ex+(pz-ridgeA[1])*ez)/(ex*ex+ez*ez),0,1);
    return Math.hypot(px-ridgeA[0]-a*ex,pz-ridgeA[1]-a*ez);
  }
  function readCover(image){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=span;
    const context=canvas.getContext('2d',{willReadFrequently:true});
    context.drawImage(image,0,0,span,span);
    const data=context.getImageData(0,0,span,span).data,kind=new Uint8Array(span*span);
    for(let k=0;k<kind.length;k++){
      const r=data[4*k]/255,g=data[4*k+1]/255,b=data[4*k+2]/255,light=.26*r+.58*g+.16*b;
      kind[k]=light<.21&&r-b<.09?2:light>.43&&r-b<.13&&g>r-.04?1:0;
    }
    const at=(px,pz)=>[Math.floor(px-x+half),Math.floor(pz-z+half)];
    const inside=(px,pz)=>Math.abs(px-x)<half-6&&Math.abs(pz-z)<half-6;
    function share(code,px,pz,reach){
      const [i,j]=at(px,pz);let found=0,all=0;
      for(let v=Math.max(0,j-reach);v<=Math.min(span-1,j+reach);v++)
        for(let u=Math.max(0,i-reach);u<=Math.min(span-1,i+reach);u++){all++;if(kind[v*span+u]===code)found++;}
      return all?found/all:0;
    }
    return {inside,share};
  }
  function summitCover(image,coarse){
    const {inside,share}=readCover(image);
    let seed=5441;
    const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
    // Trees stand where the flight saw evergreen. They are short and clipped
    // by the wind on the open ridge and reach full size on the sheltered sides.
    // The crown renderer draws only its nearest few hundred, so it gets the
    // taller ones at forest spacing and the low thicket is drawn with the heath.
    const trees=[],low=[];
    function stand(spacing,take){
      for(let pz=z-half;pz<z+half;pz+=spacing)for(let px=x-half;px<x+half;px+=spacing){
        const tx=px+random()*spacing,tz=pz+random()*spacing,hand=random(),size=random(),shape=random();
        const far=fromRidge(tx,tz);
        if(!inside(tx,tz)||far>230||hand<smooth(far,190,230)||share(2,tx,tz,1)<=.5)continue;
        take(tx,tz,smooth(share(2,tx,tz,6),.3,.85),mix(.48,1,smooth(far,30,190)),size,shape);
      }
    }
    stand(10,(tx,tz,dense,stature,size,shape)=>{
      const height=(4.2+6.4*dense)*(.72+.56*size)*mix(.72,1,stature);
      trees.push([tx,tz,height,height*(.42+.16*shape),true]);
    });
    stand(coarse?4.8:3.3,(tx,tz,dense,stature,size,shape)=>{
      const height=(.9+3.6*dense*stature)*(.55+.9*size);
      low.push([tx,tz,height,Math.max(.9,height*(.46+.22*shape))]);
    });
    return {
      trees,low,share,inside,
      // The ordinary 17 m forest must not stand on the bald summit.
      crowded(px,pz,draw){
        if(!inside(px,pz))return false;
        if(share(1,px,pz,1)>.4)return true;
        const far=fromRidge(px,pz);
        return far<230&&(draw*7.13)%1>=smooth(far,190,230);
      },
      bare:(px,pz)=>inside(px,pz)&&fromRidge(px,pz)<260&&share(1,px,pz,1)>.5,
      // The measured tile draws its own ground here, without the streamed veneer.
      veneer:(px,pz)=>smooth(fromRidge(px,pz),150,215)
    };
  }

  function sprigs(THREE){
    // Three drawings in one sheet: a shrub from the side, the same from above
    // and a sedge tuft. Small leaves give the outline that a flat colour lacks.
    const cell=256,canvas=document.createElement('canvas');canvas.width=cell*4;canvas.height=cell;
    const g=canvas.getContext('2d');
    let seed=911;
    const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
    function leaf(px,py,light){
      const v=Math.round(clamp(light,0,1)*255);
      g.fillStyle='rgb('+Math.round(v*(.88+.24*random()))+','+v+','+Math.round(v*(.8+.2*random()))+')';
      g.beginPath();g.ellipse(px,py,4+4*random(),2.2+2.4*random(),random()*Math.PI,0,Math.PI*2);g.fill();
    }
    g.strokeStyle='rgb(120,96,70)';g.lineWidth=2.4;
    for(let i=0;i<46;i++){
      const a=-Math.PI*(.08+.84*random()),r=cell*(.20+.24*random());
      g.beginPath();g.moveTo(cell*(.5+.12*(random()-.5)),cell*.99);
      g.lineTo(cell*.5+r*Math.cos(a),cell*.96+1.7*r*Math.sin(a));g.stroke();
    }
    for(let i=0;i<950;i++){
      const a=-Math.PI*random(),r=Math.sqrt(random()),lump=.82+.18*Math.sin(a*9);
      const px=cell*.5+cell*.47*r*lump*Math.cos(a),py=cell*.97+cell*.86*r*lump*Math.sin(a);
      leaf(px,py,.40+.50*(1-py/cell)+.34*(random()-.5));
    }
    for(let i=0;i<1150;i++){
      const a=Math.PI*2*random(),r=Math.sqrt(random()),lump=.80+.14*Math.sin(a*7)+.06*Math.sin(a*13);
      leaf(cell*1.5+cell*.48*r*lump*Math.cos(a),cell*.5+cell*.48*r*lump*Math.sin(a),
        .55+.30*(1-r)+.42*(random()-.5));
    }
    for(let i=0;i<150;i++){
      const root=cell*2.5+cell*.16*(random()-.5),tip=cell*2.5+cell*.92*(random()-.5);
      const top=cell*(.08+.55*random()),v=Math.round(150+105*random());
      g.strokeStyle='rgb('+v+','+v+','+Math.round(v*.85)+')';g.lineWidth=1.5+2*random();
      g.beginPath();g.moveTo(root,cell*.99);g.quadraticCurveTo(mix(root,tip,.3),top,tip,top+cell*.22*random());g.stroke();
    }
    // A clipped spruce: stacked boughs that widen toward the ground.
    for(let i=0;i<1100;i++){
      const down=Math.sqrt(random()),tier=.5+.5*Math.abs(Math.sin(down*26));
      const reach=(.03+.42*down)*(.55+.45*tier),side=random()*2-1;
      const px=cell*3.5+cell*reach*side,py=cell*(.02+.95*down+.035*Math.abs(side)*random());
      leaf(px,py,.34+.36*(1-down)+.34*Math.abs(side)*random()+.20*(random()-.5));
    }
    const map=new THREE.CanvasTexture(canvas);
    map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
    return map;
  }

  function shrubGeometry(THREE){
    // Two upright cards for the silhouette and a low dome for the view from above.
    const p=[],uv=[],part=[],index=[];
    function quad(corners,cellAt,top){
      const first=p.length/3;
      for(const [px,py,pz,u,v] of corners){p.push(px,py,pz);uv.push((cellAt+.01+.98*u)*.25,v);part.push(top);}
      index.push(first,first+1,first+2,first,first+2,first+3);
    }
    quad([[-.5,0,0,0,0],[.5,0,0,1,0],[.5,1,0,1,1],[-.5,1,0,0,1]],0,0);
    quad([[0,0,-.5,0,0],[0,0,.5,1,0],[0,1,.5,1,1],[0,1,-.5,0,1]],0,0);
    const rim=[[-.56,-.56,0,0],[.56,-.56,1,0],[.56,.56,1,1],[-.56,.56,0,1]];
    const first=p.length/3;
    for(const [px,pz,u,v] of rim){p.push(px,.42,pz);uv.push((1.01+.98*u)*.25,v);part.push(1);}
    p.push(0,.90,0);uv.push(1.5*.25,.5);part.push(1);
    for(let i=0;i<4;i++)index.push(first+i,first+4,first+(i+1)%4);
    const geometry=new THREE.InstancedBufferGeometry();
    geometry.setIndex(index);
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geometry.setAttribute('part',new THREE.Float32BufferAttribute(part,1));
    return geometry;
  }

  function makeHeath(THREE,cover,height,exposure,uniforms,coarse){
    let seed=73019;
    const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
    const wave=(a,b)=>.5+.28*Math.sin(a*.19+2.1*Math.sin(b*.071))+.22*Math.sin(b*.23+a*.053);
    const chunks=new Map(),step=coarse?2.5:1.62;
    let count=0;
    function add(prefix,px,y,pz,width,tall,turn,kind,tint){
      const key=prefix+Math.floor(px/110)+','+Math.floor(pz/110);
      let chunk=chunks.get(key);
      if(!chunk)chunks.set(key,chunk={reach:prefix==='s'?640:400,foot:[],shape:[],tint:[]});
      chunk.foot.push(px,y-.05,pz,width);
      chunk.shape.push(tall,turn,exposure(px,y+tall,pz),kind);
      chunk.tint.push(...tint);
      count++;
    }
    for(const [px,pz,tall,width] of cover.low){
      const y=height(px,pz);
      if(y===undefined)continue;
      const gain=.72+.56*random();
      add('s',px,y,pz,width,tall,random()*Math.PI*2,3,[.036*gain,.060*gain,.034*gain]);
    }
    for(let pz=z-half;pz<z+half;pz+=step)for(let px=x-half;px<x+half;px+=step){
      const sx=px+random()*step,sz=pz+random()*step,draw=random(),size=random(),turn=random(),hue=random();
      const far=fromRidge(sx,sz);
      if(far>185||!cover.inside(sx,sz))continue;
      const keep=1-smooth(far,140,185),patch=wave(sx,sz);
      const rock=cover.share(1,sx,sz,0)>.5,green=cover.share(2,sx,sz,0)>.5;
      let width,tall,tone;
      if(!rock&&!green){
        if(draw>keep*(.34+.60*patch))continue;
        const sedge=wave(sz*2.3+40,sx*2.3)>.68&&hue<.8;
        if(sedge){width=.45+.5*size;tall=width*(.55+.3*hue);tone=[.165,.150,.080,2];}
        else{
          width=.75+1.45*size*size;tall=width*(.40+.28*turn);
          const red=wave(sx*1.7-9,sz*1.7+31);
          tone=red>.72?[.086,.070,.030,0]:red<.36?[.042,.072,.032,0]:[.068,.102,.036,0];
        }
      }else if(rock){
        // Grass and low berry hold in the seams where grit has gathered.
        const edge=cover.share(0,sx,sz,2);
        if(draw>keep*(edge>.25?.12:.014))continue;
        width=.3+.5*size;tall=width*(.5+.25*turn);
        tone=hue<.6?[.140,.128,.074,2]:[.066,.094,.034,0];
      }else continue;
      const y=height(sx,sz);
      if(y===undefined)continue;
      const gain=.82+.36*hue;
      add('h',sx,y,sz,width,tall,turn*Math.PI*2,tone[3],[tone[0]*gain,tone[1]*gain,tone[2]*gain]);
    }
    const map=sprigs(THREE),base=shrubGeometry(THREE);
    const material=new THREE.ShaderMaterial({side:THREE.DoubleSide,
      uniforms:{sprigMap:{value:map},heathSun:{value:uniforms.sun.value},heathHaze:{value:uniforms.haze.value}},
      vertexShader:`
        attribute vec4 foot,shape;attribute vec3 tint;attribute float part;
        uniform vec3 heathSun;
        varying vec2 sprigUV;varying vec3 sprigColor;varying float sprigFar;
        void main(){
          float range=distance(foot.xyz,cameraPosition),grow=1.-smoothstep(300.,400.,range);
          bool tuft=shape.w>1.5&&shape.w<2.5,spruce=shape.w>2.5;
          if(spruce)grow=1.-smoothstep(520.,640.,range);
          float c=cos(shape.y),s=sin(shape.y);
          vec3 p=position;
          // The flat crown of a shrub becomes the pointed top of a spruce.
          if(spruce&&part>.5){bool apex=p.y>.6;p=vec3(p.x*.70,apex?.97:.14,p.z*.70);}
          vec3 q=vec3(c*p.x-s*p.z,p.y,s*p.x+c*p.z);
          q.xz*=foot.w;q.y*=shape.x;
          vec3 at=foot.xyz+q*grow;
          sprigUV=uv;
          if(part<.5)sprigUV.x+=tuft?.5:spruce?.75:0.;
          vec3 n=normalize(vec3(q.x*1.7/foot.w,.45+position.y,q.z*1.7/foot.w));
          vec3 level=normalize(vec3(heathSun.x,0.,heathSun.z));
          vec3 sky=vec3(.50,.58,.74)*(.60+.40*n.y);
          vec3 glow=vec3(.34,.22,.13)*(.5+.5*dot(n,level));
          vec3 beam=vec3(2.3,1.38,.66)*(.12+max(0.,dot(n,heathSun)))*shape.z;
          // Light reaches the upper leaves far better than the foot of a shrub.
          float inner=mix(.34,1.12,smoothstep(0.,.85,position.y));
          sprigColor=tint*(sky+glow+beam)*inner*1.75;
          sprigFar=1.-exp(-range*.000025);
          gl_Position=projectionMatrix*viewMatrix*vec4(at,1.);
          if((tuft&&part>.5)||grow<=0.)gl_Position=vec4(2.,2.,2.,1.);
        }`,
      fragmentShader:`
        uniform sampler2D sprigMap;uniform vec3 heathHaze;
        varying vec2 sprigUV;varying vec3 sprigColor;varying float sprigFar;
        void main(){
          vec4 leaf=texture2D(sprigMap,sprigUV);
          // Keep the covered share of a leaf mass as its mip levels average it.
          float texel=max(length(dFdx(sprigUV*vec2(1024.,256.))),length(dFdy(sprigUV*vec2(1024.,256.))));
          if(leaf.a*(1.+.28*clamp(log2(max(1.,texel)),0.,5.))<.42)discard;
          gl_FragColor=vec4(mix(sprigColor*(leaf.rgb/max(.25,leaf.a)),heathHaze,sprigFar),1.);
          #include <colorspace_fragment>
        }`});
    window.aerieLens?.material(material,.8,1.6);
    const group=new THREE.Group();group.name='Mount Major · summit heath';
    for(const chunk of chunks.values()){
      const geometry=shrubGeometry(THREE),total=chunk.foot.length/4;
      geometry.setAttribute('foot',new THREE.InstancedBufferAttribute(new Float32Array(chunk.foot),4));
      geometry.setAttribute('shape',new THREE.InstancedBufferAttribute(new Float32Array(chunk.shape),4));
      geometry.setAttribute('tint',new THREE.InstancedBufferAttribute(new Float32Array(chunk.tint),3));
      geometry.instanceCount=total;
      const box=new THREE.Box3(),v=new THREE.Vector3();
      for(let i=0;i<total;i++)box.expandByPoint(v.fromArray(chunk.foot,4*i));
      geometry.boundingSphere=box.getBoundingSphere(new THREE.Sphere());geometry.boundingSphere.radius+=2.5;
      const mesh=new THREE.Mesh(geometry,material);
      mesh.name='Mount Major · summit heath';
      mesh.onBeforeRender=(_renderer,_scene,camera)=>{
        geometry.instanceCount=geometry.boundingSphere.distanceToPoint(camera.position)>chunk.reach?0:total;
      };
      group.add(mesh);
    }
    base.dispose();
    group.userData={shrubs:count,dispose(){for(const mesh of group.children)mesh.geometry.dispose();material.dispose();map.dispose();}};
    return group;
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
    const coarse=window.matchMedia('(pointer: coarse)').matches;
    const summit=summitCover(ortho.image,coarse);
    const owned={geometry:null,material:null,heath:null};
    let disposed=false;
    function dispose(){
      if(disposed)return;
      disposed=true;
      owned.geometry?.dispose();owned.material?.dispose();ortho.dispose();specimens.dispose();
      owned.heath?.userData.dispose();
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
        // Ice has planed this granite. Keep ledges without the lumps of a fresh cliff.
        return (sample(rock,128,mirror(qx),1-mirror(qz))-mean)*.72*smooth(amount,.04,.77);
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
    // Cast the low sun across the measured ridge.
    const stride=[2,4,7,11,17,25,36,51,72,99,135];
    function sunAt(px,py,pz,sun){
      const u=px-x+half,v=pz-z+half,run=Math.max(.001,Math.hypot(sun.x,sun.z));
      let beam=1;
      for(const step of stride){
        const i=u+step*sun.x/run,j=v+step*sun.z/run;
        if(i<0||j<0||i>=side-1||j>=side-1)break;
        const a=Math.floor(i),b=Math.floor(j),n=b*side+a;
        const h=triangle(heights[n],heights[n+1],heights[n+side],heights[n+side+1],i-a,j-b);
        const gap=py+step*sun.y/run-h;
        beam=Math.min(beam,smooth(gap,-.16-.015*step,.18+.009*step));
        if(!beam)break;
      }
      return beam;
    }
    // The interpolated exposure follows the fitted triangles, including the
    // edge of each granite shelf. Two normalized bytes per vertex.
    function summitLight(geometry,sun){
      const pos=geometry.attributes.position,field=new Uint8Array(pos.count*2);
      for(let k=0;k<pos.count;k++){
        const px=pos.getX(k),pz=pos.getZ(k);
        const open=sample(mask,352,(px-x+half)/(2*half),(pz-z+half)/(2*half));
        const beam=fromRidge(px,pz)<230?sunAt(px,pos.getY(k),pz,sun):1;
        field[2*k]=Math.round(255*open);field[2*k+1]=Math.round(255*beam);
      }
      geometry.setAttribute('summitField',new THREE.BufferAttribute(field,2,true));
    }
    function finish(terrain,tile){
      const material=terrain.clone();owned.material=material;
      // Another layout, with classes in alpha: ground cover must not read it.
      specimens.userData.notGroundScans=true;
      material.uniforms={...terrain.uniforms,aerial:{value:ortho},sod:{value:specimens}};
      summitLight(tile.geometry,terrain.uniforms.sun.value);
      material.vertexShader='attribute vec2 summitField;varying vec2 summit;\n'+
        terrain.vertexShader.replace('void main(){','void main(){summit=summitField;');
      material.fragmentShader='varying vec2 summit;\n'+mountShader(terrain.fragmentShader);
      const mesh=new THREE.Mesh(tile.geometry,material);
      mesh.name='Mount Major · measured ground tile';
      Object.assign(mesh.userData,{terrainCaster:true,prepareFlightMaterial:true,measurement:tile.measurement});
      const sun=terrain.uniforms.sun.value;
      owned.heath=makeHeath(THREE,summit,tile.height,(px,py,pz)=>sunAt(px,py,pz,sun),terrain.uniforms,coarse);
      mesh.userData.heath=owned.heath.userData.shrubs;
      mesh.add(owned.heath);
      return mesh;
    }
    return {refine,finish,dispose,summit};
  };

  function mountShader(source){
    const anchors=['vec3 photo=mix(texture2D(aerial,photoUv).rgb','    vec3 regionalSoil','/* landscape atlas */'];
    for(const anchor of anchors)if(!source.includes(anchor))throw Error('Mount Major ground cannot find '+anchor);
    return source.replace(/vec3 photo=mix\(texture2D\(aerial,photoUv\).*?;/, `vec2 mountUv=(xz-vec2(${x}.,${z}.))/${half*2}.+.5;
        mountUv.y=1.-mountUv.y;
        float localWeight=1.-smoothstep(.39,.48,max(abs(mountUv.x-.5),abs(mountUv.y-.5)));
        vec3 mountRange=texture2D(ranges,vec2(xz.x,-xz.y)/farSpan+.5).rgb;
        vec3 photo=mix(mountRange,texture2D(aerial,mountUv).rgb,localWeight);`)
      .replace('    vec3 regionalSoil', `
    float majorHash(vec2 p){
      vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);
    }
    vec2 majorPair(vec2 p){
      vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);
    }
    float majorNoise(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(majorHash(i),majorHash(i+vec2(1.,0.)),f.x),mix(majorHash(i+vec2(0.,1.)),majorHash(i+1.),f.x),f.y);
    }
    vec3 regionalSoil`).replace('/* landscape atlas */', `/* landscape atlas */
        // The measured summit: bare ice-planed granite with joints, and low
        // heath where grit holds. The 2022 photograph places each of them.
        if(localWeight>.003){
          float foot=max(length(dFdx(wp)),length(dFdy(wp)));
          // A kinder footprint for speckle that should survive a grazing view.
          float flat_=sqrt(length(dFdx(wp))*length(dFdy(wp)));
          float shade=lum(photo);
          float warp=majorNoise(xz*.31),warp2=majorNoise(xz*.27+19.);
          float ragged=majorNoise(xz*1.3)+.5*majorNoise(xz*4.6)-.75;
          float neutral=1.-smoothstep(.108,.152,photo.r-photo.b);
          // Away from the ridge the leaf-off brown is bare hardwood, which is
          // green in the flying season. Only clearly pale ledge stays open there.
          vec2 along=vec2(360.,-220.),rel=xz-vec2(780.,7580.);
          float woods=smoothstep(125.,215.,length(rel-along*clamp(dot(rel,along)/dot(along,along),0.,1.))+44.*(warp-.5));
          float open=max(smoothstep(.39,.56,shade-.11*woods)*neutral,smoothstep(.18,.62,summit.x)*smoothstep(.29,.42,shade-.11*woods));
          float bare=smoothstep(.36,.60,open+ragged*.42*(1.-smoothstep(.5,2.,foot)));
          vec3 nm=normal;

          // Sheeting joints run along the ridge. Each sheet is broken across at
          // its own stations, so the slabs stagger and no two match.
          mat2 strike=mat2(.887,.461,-.461,.887);
          vec2 bed=strike*xz;
          float sheetAt=(bed.y+(warp-.5)*2.4+(majorNoise(bed*.11+5.)-.5)*3.8)/3.6;
          float sheetLine=floor(sheetAt+.5),sheet=floor(sheetAt);
          float gapA=abs(sheetAt-sheetLine)*3.6;
          float crossAt=(bed.x+(warp2-.5)*1.8+(majorNoise(bed*.37+17.)-.5)*1.4)/6.4+majorHash(vec2(sheet,3.))*7.;
          float crossLine=floor(crossAt+.5);
          float gapB=abs(crossAt-crossLine)*6.4;
          vec2 slabId=vec2(floor(crossAt),sheet);
          // Joints open in short, ragged runs; the rest of each line stays closed.
          float run=smoothstep(.40,.66,majorNoise(xz*.43+13.)+.22*(majorNoise(xz*1.7)-.5));
          float openA=smoothstep(.34,.58,majorNoise(vec2(bed.x*.13,sheetLine*7.31)))*run;
          float openB=step(.45,majorHash(vec2(crossLine,sheet)+7.))*run;
          gapA=abs(gapA+(majorNoise(xz*2.3)-.5)*.20);gapB=abs(gapB+(majorNoise(xz*2.6+8.)-.5)*.20);
          float width=.012+.10*majorNoise(xz*.9+3.)*majorNoise(xz*.23+41.);
          float resolve=1.-smoothstep(.6,1.7,foot);
          // The flight photograph holds the real joints, blocks and grit pans at
          // 0.34 m a texel. Its contrast against the neighbourhood restores them.
          float detail=clamp(lum(texture2D(aerial,mountUv).rgb)/max(.08,lum(texture2D(aerial,mountUv,3.).rgb)),.55,1.35);
          float soft=max(.03,foot);
          float seam=max((1.-smoothstep(width,width+soft,gapA))*openA,(1.-smoothstep(width*.6,width*.6+soft,gapB))*openB)*
                     min(1.,2.*width/max(.001,foot))*resolve*.7;
          float vein=majorNoise(mat2(.62,-.78,.78,.62)*xz*.62+vec2(warp2,warp)*1.3);
          float hair=(1.-smoothstep(.006,.006+max(.008,foot*.6),abs(vein-.5)))*min(1.,.03/max(.001,foot));
          hair*=smoothstep(.50,.74,majorNoise(xz*.71+23.))*(1.-smoothstep(.1,.35,foot));
          // Slabs sit at slightly different angles and roll off into the joints.
          vec2 lean=(majorPair(slabId+11.)-.5)*.11;
          float lipA=(1.-smoothstep(0.,.5,gapA))*openA,lipB=(1.-smoothstep(0.,.35,gapB))*openB;
          vec2 toward=transpose(strike)*vec2(-sign(crossAt-crossLine)*lipB,-sign(sheetAt-sheetLine)*lipA);
          vec2 swell=vec2(majorNoise(xz*.83+2.),majorNoise(xz*.83+31.))-.5;
          vec2 pits=(vec2(majorNoise(xz*3.7),majorNoise(xz*3.7+13.))-.5)*(1.-smoothstep(.05,.2,foot));
          vec3 rockN=normalize(nm+vec3(lean.x+toward.x*.42+swell.x*.24+pits.x*.16,0.,lean.y+toward.y*.42+swell.y*.24+pits.y*.16)*resolve);

          float broad=majorNoise(xz*.085+vec2(warp,warp2)*.7);
          float grain=majorNoise(xz*6.3);
          // The evening sky tints every surface here blue; the stone itself is warm.
          vec3 granite=vec3(.390,.346,.282)*clamp(shade/.60,.62,1.22)*mix(1.,detail*detail,.75);
          granite*=mix(vec3(.93,.96,1.02),vec3(1.10,1.0,.89),majorNoise(xz*.19+77.));
          // Weathering crust in patches of a few metres, never one even sheet.
          float weather=.62*majorNoise(xz*.47+vec2(warp2,warp)*1.7)+.38*mix(majorNoise(xz*1.6+5.),.5,smoothstep(.2,.6,foot));
          granite*=.52+.96*weather;
          granite*=1.+(majorHash(slabId+19.)-.5)*.13*resolve;
          // Black rock tripe in blotches, pale map lichen and rain streaks.
          float tripe=smoothstep(.53,.70,.50*majorNoise(xz*.74+11.)+.32*majorNoise(mat2(.8,.6,-.6,.8)*xz*2.9)+.18*grain)*
                      smoothstep(.34,.66,broad);
          granite=mix(granite,vec3(.070,.066,.058),tripe*.72);
          float crust=smoothstep(.55,.72,.55*majorNoise(xz*1.45+37.)+.45*majorNoise(xz*4.9));
          granite=mix(granite,vec3(.300,.315,.225),crust*.60*(1.-tripe));
          float rusty=smoothstep(.60,.80,majorNoise(xz*.21+88.)+.3*(majorNoise(xz*1.1)-.5));
          granite=mix(granite,granite*vec3(1.12,.88,.62),rusty*.75);
          // Weathered crystals and pits stay legible along the slope of a ledge.
          float peck=majorNoise(xz*3.1+27.)+majorNoise(mat2(.8,.6,-.6,.8)*xz*7.3)-1.;
          granite*=1.+peck*.62*(1.-smoothstep(.07,.26,flat_));
          float pit=smoothstep(.66,.74,majorNoise(xz*4.3+51.)),chip=smoothstep(.68,.76,majorNoise(xz*5.7+3.));
          granite*=1.+(.30*chip-.46*pit)*(1.-smoothstep(.06,.20,flat_));
          float streak=smoothstep(.55,.85,majorNoise(vec2(bed.x*.16,bed.y*1.9)+9.));
          granite*=1.-.24*streak*smoothstep(.35,.7,majorNoise(xz*.13+4.));
          granite*=1.+(grain-.5)*.36*(1.-smoothstep(.05,.24,foot));
          granite*=1.+(majorNoise(xz*27.)-.5)*.62*(1.-smoothstep(.012,.06,foot));
          granite*=1.-.20*max(lipA,lipB)*resolve;
          // Granite grus and twigs settle in shallow pans and along every margin.
          float pan=max(smoothstep(.60,.74,majorNoise(xz*.43+53.)+.24*(majorNoise(xz*2.1)-.5)),
                        1.-smoothstep(.0,.75,abs(2.*bare-1.)));
          vec3 grus=mix(vec3(.105,.082,.052),vec3(.205,.168,.118),majorNoise(xz*2.7+9.))*
                    (1.+(majorNoise(xz*13.)-.5)*.9*(1.-smoothstep(.03,.14,foot)));
          granite=mix(granite,grus,pan*.72);
          vec3 gritBed=mix(vec3(.040,.032,.022),vec3(.062,.080,.022),smoothstep(.42,.72,majorNoise(xz*1.9+5.)));
          granite=mix(granite,gritBed,max(seam,hair*.6));

          // Lowbush blueberry, huckleberry and sedge over dark grit.
          vec2 mat_=xz*1.55+vec2(warp,warp2);
          float clump=majorNoise(mat_);
          float leaves=majorNoise(xz*8.7);
          float rust=smoothstep(.50,.76,majorNoise(xz*.21+3.));
          vec3 heath=mix(vec3(.048,.073,.026),vec3(.082,.058,.026),rust*.6)*(.60+.80*clump);
          float straw=smoothstep(.60,.80,majorNoise(xz*.47+71.)+.3*(majorNoise(xz*2.9)-.5));
          heath=mix(heath,vec3(.118,.112,.064)*(.78+.44*majorNoise(xz*7.)),straw*.8);
          heath*=1.+(leaves-.5)*.70*(1.-smoothstep(.05,.22,foot));
          heath*=1.+(majorNoise(xz*31.)-.5)*.5*(1.-smoothstep(.012,.05,foot));
          // Single berry leaves and dead twigs, sharp where the lens can hold them.
          float sprig=majorNoise(mat2(.8,.6,-.6,.8)*xz*11.5);
          heath*=1.+(1.5*smoothstep(.62,.80,sprig)-.55*smoothstep(.34,.16,sprig))*(1.-smoothstep(.05,.19,flat_));
          float needles=1.-smoothstep(.16,.26,shade);
          heath=mix(heath,vec3(.040,.040,.022)*(.55+.9*leaves),needles);
          // Loose blocks and ledge tops break through the mat.
          float stones=smoothstep(.72,.82,majorNoise(xz*.9+29.)+.25*(majorNoise(xz*4.)-.5))*(1.-needles)*(1.-woods);
          heath=mix(heath,granite*.70,stones*(1.-smoothstep(.5,1.6,foot)));
          // A real slope of the lumps, so each cushion is lit on its sunward side.
          vec2 tuft=vec2(majorNoise(mat_+vec2(.35,0.)),majorNoise(mat_+vec2(0.,.35)))-clump;
          vec3 heathN=normalize(nm-vec3(tuft.x,0.,tuft.y)*1.5*(1.-smoothstep(.2,.8,foot)));
          // Young hardwood closes over the ground below the open ridge: rounded
          // crowns a few metres wide, lit on the sunward side, dark between.
          if(woods>0.){
            vec2 cp=mat2(.8,.6,-.6,.8)*xz*.27,base=floor(cp-.5),sunward=mat2(.8,.6,-.6,.8)*normalize(sun.xz),off=vec2(0.);
            float best=9.,tone=.5;
            for(int i=0;i<4;i++){
              vec2 cell=base+vec2(float(i&1),float(i>>1)),from=cp-cell-.2-.6*majorPair(cell);
              float r=length(from)/(.50+.34*majorHash(cell+5.));
              if(r<best){best=r;off=from;tone=majorHash(cell+9.);}
            }
            best+=(majorNoise(xz*1.3+61.)-.5)*.55;
            float lit=clamp(.5+1.5*dot(off,sunward),0.,1.);
            vec3 leaf=mix(vec3(.022,.038,.017),vec3(.062,.082,.024),tone)*(.45+1.15*lit)*(1.+(leaves-.5)*.8*(1.-smoothstep(.07,.3,flat_)));
            vec3 thicket=mix(vec3(.007,.012,.008),leaf,1.-smoothstep(.72,1.10,best));
            // Crowns drawn flat would turn to scales at a grazing view, so the
            // long footprint fades them into broad patches of darker and lighter wood.
            thicket=mix(vec3(.020,.030,.016),thicket,1.-smoothstep(.30,1.1,foot));
            thicket*=.55+.45*(majorNoise(xz*.085+5.)+majorNoise(xz*.23+9.));
            heath=mix(heath,thicket,woods);
            heathN=normalize(mix(heathN,nm,woods));
          }

          vec3 face=normalize(mix(heathN,rockN,bare));
          vec3 level=normalize(vec3(sun.x,0.,sun.z));
          // Cloud and horizon glow fill this evening shade as much as blue sky.
          vec3 skyFill=vec3(.53,.54,.60)*(.52+.48*max(0.,face.y))*(.55+.45*skyView);
          vec3 horizon=vec3(.39,.26,.15)*clamp(.5+.9*dot(face,level),0.,1.4);
          // Past the ridge the low sun mostly catches leaves overhead, not ground.
          vec3 beam=vec3(2.35,1.42,.70)*max(0.,dot(face,sun))*summit.y*(1.-.8*woods*(1.-bare));
          vec3 ground=mix(heath,granite,bare)*(skyFill+horizon+beam);
          c=mix(c,ground,localWeight);
        }`);
  }
})();
