// Survey data is ready before terrain, water banks, vegetation and flight contact
// are constructed. Regional detail is fixed in world space for the entire flight.
(() => {
  const asset=file=>window.aerieAssetURL?.(file)||file;
  const surfaces={canyon:[3,4,5],swiss:[0,1,2],alaska:[1,4,7],lofoten:[0,7,2],crater:[7,1,4],
    yosemite:[0,1,2],yellowstone:[1,4,5],acadia:[0,6,2],moosehead:[0,6,2],dixville:[0,1,2],
    surry:[0,4,2],winnipesaukee:[0,6,2],labrador:[7,6,2]};
  const spanMetres=[50,80,15,90,20,15,15,80];
  let windows;
  async function image(file){
    const img=new Image();img.crossOrigin='anonymous';img.src=asset(file);await img.decode();return img;
  }
  async function layout(){
    if(!windows){
      const bounds=async name=>{
        const response=await fetch(asset('ground/'+name+'.json'));
        if(!response.ok)throw Error('Ground survey '+name+' returned '+response.status);
        return response.json();
      };
      windows=Promise.all([bounds('windows'),bounds('departure-windows').catch(error=>{
        console.warn('Using the wider regional photography.',error);return {};
      })]).catch(error=>{windows=null;throw error;});
    }
    return windows;
  }
  function unpack(img){
    const n=img.width,m=img.height-n;
    if(n!==2*m-1||![513,1025].includes(n))throw Error('Invalid ground survey dimensions');
    const canvas=document.createElement('canvas');canvas.width=n;canvas.height=n+m;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
    const pixels=ctx.getImageData(0,0,n,n+m).data;
    function field(size,top){
      const h=new Int16Array(size*size);
      for(let j=0;j<size;j++){
        let value=0,at=4*(top+j)*n;
        for(let i=0;i<size;i++,at+=4){
          value=(value+(pixels[at]<<8)+pixels[at+1])&65535;h[j*size+i]=value;
        }
      }
      return h;
    }
    const near=field(n,0),far=field(m,n);canvas.width=canvas.height=1;
    return {near,far,n,m};
  }
  function sampler(heights,n,box){
    const scaleX=(n-1)/(box[2]-box[0]),scaleZ=(n-1)/(box[3]-box[1]);
    return (x,z)=>{
      if(x<=box[0]||z<=box[1]||x>=box[2]||z>=box[3])return 0;
      const u=(x-box[0])*scaleX,v=(z-box[1])*scaleZ;
      const i=Math.min(n-2,Math.floor(u)),j=Math.min(n-2,Math.floor(v)),k=i+j*n,a=u-i,b=v-j;
      return .01*((1-b)*(heights[k]+a*(heights[k+1]-heights[k]))+b*(heights[k+n]+a*(heights[k+n+1]-heights[k+n])));
    };
  }
  window.prepareFlightGround=async(region,small)=>{
    const [sites,departures]=await layout(),[x,z,span]=sites[region],half=span*.5;
    const near=[x-half,z-half,x+half,z+half],far=window.aerieLandscapeBounds[region];
    const prefix='ground/'+(small?'touch/':'')+region;
    const station=departures[region];
    const [grid,light,materials,photograph,wall]=await Promise.all([
      image(prefix+'-height.png').then(unpack).catch(error=>{console.warn('Using native ground heights in '+region+'.',error);return null;}),
      image(prefix+'-light.webp').catch(error=>{console.warn('Using native slope lighting in '+region+'.',error);return null;}),
      image('ground/'+(small?'touch/':'')+'ground-materials.webp').catch(error=>{console.warn('Using native ground materials in '+region+'.',error);return null;}),
      station?image(prefix+'-departure.webp').catch(error=>{console.warn('Using the wider departure photography in '+region+'.',error);return null;}):null,
      region==='canyon'||region==='moosehead'?image(region==='canyon'?'ground/canyon-overlook.webp':'ground/'+(small?'touch/':'')+'kineo-wall.webp')
        .catch(error=>{console.warn('Using the original cliff registration in '+region+'.',error);return null;}):null
    ]);
    if(!grid&&!light)throw Error('Missing physical and optical ground surveys for '+region);
    const close=grid&&sampler(grid.near,grid.n,near),outer=grid&&sampler(grid.far,grid.m,far);
    function height(px,pz,base){
      if(!grid)return base;
      const border=Math.min(px-near[0],near[2]-px,pz-near[1],near[3]-pz);
      if(border>=80)return base+close(px,pz);
      const distant=outer(px,pz);
      if(border<=0)return base+distant;
      const a=border/80,w=a*a*(3-2*a);
      return base+distant*(1-w)+close(px,pz)*w;
    }
    const stats={tiles:0,addedVertices:0,addedFaces:0,largestSubtriangleRelief:0};
    const selected=surfaces[region];
    const ground={near,far,light,materials,photograph,station,wall,lightWidth:light?.width,materialWidth:materials?.width,photoWidth:photograph?.width,
      surfaces:selected,spans:selected.map(i=>spanMetres[i]),height,geometryAvailable:!!grid,stats};
    ground.refine=(T,g,surface,nx,nz)=>{
      if(!grid||nx<2||nz<2)return false;
      const position=g.attributes.position,normals=g.attributes.normal,uv=g.attributes.uv;
      if(!g.index||!normals||position.count!==(nx+1)*(nz+1)||Object.keys(g.attributes).some(k=>!['position','normal','uv'].includes(k)))return false;
      const p=position.array,stride=nx+1,end=p.length-3;
      const left=p[0],top=p[2],right=p[end],bottom=p[end+2];
      if(left>=near[2]||right<=near[0]||top>=near[3]||bottom<=near[1])return false;
      const spacing=Math.max((right-left)/nx,(bottom-top)/nz);
      if(spacing<(small?12:6)||spacing>180||right<=left||bottom<=top)return false;
      const tolerance=small?1.05:.48,step=Math.max(1.3,Math.min(4,spacing*.17));
      const original=g.index.array,indices=[],xyz=[],normal=[],tex=[],edges=new Map();
      const count=position.count;
      function add(px,py,pz,u,v){
        const i=count+xyz.length/3;xyz.push(px,py,pz);
        const dx=surface(px-step,pz)-surface(px+step,pz),dz=surface(px,pz-step)-surface(px,pz+step);
        const inv=1/Math.hypot(dx,2*step,dz);normal.push(dx*inv,2*step*inv,dz*inv);
        if(uv)tex.push(u,v);
        return i;
      }
      function inside(px,pz){return px>near[0]&&px<near[2]&&pz>near[1]&&pz<near[3];}
      function middle(a,b){
        const key=Math.min(a,b)*count+Math.max(a,b);
        if(edges.has(key))return edges.get(key);
        let split=-1;
        const i=a*3,j=b*3,px=(p[i]+p[j])*.5,pz=(p[i+2]+p[j+2])*.5;
        // Keep the original edges between neighbouring terrain tiles intact.
        if(px>left+.01&&px<right-.01&&pz>top+.01&&pz<bottom-.01&&inside(px,pz)){
          const py=surface(px,pz),error=Math.abs(py-(p[i+1]+p[j+1])*.5);
          if(error>tolerance){
            split=add(px,py,pz,uv?(uv.getX(a)+uv.getX(b))*.5:0,uv?(uv.getY(a)+uv.getY(b))*.5:0);
            stats.largestSubtriangleRelief=Math.max(stats.largestSubtriangleRelief,error);
          }
        }
        edges.set(key,split);return split;
      }
      for(let i=0;i<original.length;i+=3){
        const a=original[i],b=original[i+1],c=original[i+2],j=3*a,k=3*b,l=3*c;
        const px=(p[j]+p[k]+p[l])/3,pz=(p[j+2]+p[k+2]+p[l+2])/3;
        if(Math.max(p[j],p[k],p[l])<=near[0]||Math.min(p[j],p[k],p[l])>=near[2]||
           Math.max(p[j+2],p[k+2],p[l+2])<=near[1]||Math.min(p[j+2],p[k+2],p[l+2])>=near[3]){indices.push(a,b,c);continue;}
        const ab=middle(a,b),bc=middle(b,c),ca=middle(c,a);
        if(ab>=0&&bc>=0&&ca>=0){indices.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca);continue;}
        const y=surface(px,pz),error=Math.abs(y-(p[j+1]+p[k+1]+p[l+1])/3);
        if(ab<0&&bc<0&&ca<0&&error<tolerance*1.5){indices.push(a,b,c);continue;}
        const center=add(px,y,pz,uv?(uv.getX(a)+uv.getX(b)+uv.getX(c))/3:0,uv?(uv.getY(a)+uv.getY(b)+uv.getY(c))/3:0);
        stats.largestSubtriangleRelief=Math.max(stats.largestSubtriangleRelief,error);
        if(ab<0)indices.push(a,b,center);else indices.push(a,ab,center,ab,b,center);
        if(bc<0)indices.push(b,c,center);else indices.push(b,bc,center,bc,c,center);
        if(ca<0)indices.push(c,a,center);else indices.push(c,ca,center,ca,a,center);
      }
      if(!xyz.length)return false;
      function extend(name,attribute,extra){
        const joined=new Float32Array(attribute.array.length+extra.length);joined.set(attribute.array);joined.set(extra,attribute.array.length);
        g.setAttribute(name,new T.BufferAttribute(joined,attribute.itemSize));
      }
      extend('position',position,xyz);extend('normal',normals,normal);if(uv)extend('uv',uv,tex);
      const Index=count+xyz.length/3>65535?Uint32Array:Uint16Array;
      g.setIndex(new T.BufferAttribute(new Index(indices),1));g.computeBoundingBox();g.computeBoundingSphere();
      g.userData.surveyedGround={vertices:xyz.length/3,faces:(indices.length-original.length)/3};
      stats.tiles++;stats.addedVertices+=xyz.length/3;stats.addedFaces+=g.userData.surveyedGround.faces;
      return true;
    };
    return ground;
  };
})();
