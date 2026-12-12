// Keep geographic photographs, relief and the original light map on the same
// texture unit on hardware with sixteen fragment samplers.
window.makeLandscapeSheet=(()=>{
  const pad=6;
  // The height survey can describe a stand without resolving its leaves.
  // Construct a periodic field of crowns for the sub-grid relief, in metres.
  // This is a shading normal and a sky aperture, never a new tree location.
  function crownRelief(ctx,rect,region){
    const spruce=({surry:.38,dixville:.18,moosehead:.64,winnipesaukee:.44,lofoten:.13,acadia:.80})[region]??.91;
    const n=320,pad=32,stride=n+2*pad;
    const height=new Float32Array(n*n);
    let seed=17087;
    function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
    function lobe(x,z,r,h,depth,spire=false){
      for(let j=Math.ceil(z-r);j<=z+r;j++)for(let i=Math.ceil(x-r);i<=x+r;i++){
        const t=((i-x)**2+(j-z)**2)/(r*r);
        if(t>=1)continue;
        const k=((j+n)%n)*n+(i+n)%n;
        height[k]=Math.max(height[k],h-depth*(spire?Math.sqrt(t):1-Math.sqrt(1-t)));
      }
    }
    for(let i=0;i<2100;i++){
      const x=random()*n,z=random()*n,r=3+random()*4,h=10+random()*9;
      const needle=random()<spruce;
      lobe(x,z,r,h,needle?1.78*r:1.4*r,needle);
      for(let j=0;j<5;j++){
        const a=j*1.2566+random(),s=r*(.29+.41*random());
        lobe(x+s*Math.sin(a),z+s*Math.cos(a),r*(needle?.33:.46),h-(needle?1.36:.62)*s+1.6*random(),r*.7,needle);
      }
    }
    const tile=ctx.createImageData(stride,stride);
    const at=(i,j)=>height[((j+n)%n)*n+(i+n)%n];
    for(let z=-pad;z<n+pad;z++)for(let x=-pad;x<n+pad;x++){
      const dx=at(x-1,z)-at(x+1,z),dz=at(x,z-1)-at(x,z+1);
      const k=4*((z+pad)*stride+x+pad),len=Math.hypot(2.4,dx,dz);
      tile.data[k]=127.5+127.5*dx/len;
      tile.data[k+1]=127.5+127.5*dz/len;
      tile.data[k+2]=(at(x,z)-6)*18;
      tile.data[k+3]=255;
    }
    ctx.putImageData(tile,rect.x,rect.y);
  }
  function layout(parts,maxWidth,maxHeight){
    const sized=parts.filter(p=>p.w&&p.h);
    const sorted=[sized[0],...sized.slice(1).sort((a,b)=>Math.max(b.h,b.w)-Math.max(a.h,a.w)||b.w*b.h-a.w*a.h)];
    let free=[{x:0,y:0,w:maxWidth+pad,h:maxHeight+pad}],width=0,height=0;
    const places={};
    for(const item of sorted){
      const w=item.w+pad,h=item.h+pad;
      let best=null,score=Infinity;
      for(const f of free){
        if(w>f.w||h>f.h)continue;
        const cost=(f.y+h)*65536+Math.min(f.w-w,f.h-h)*16+f.x;
        if(cost<score){best=f;score=cost;}
      }
      if(!best)return null;
      const {x,y}=best,r=x+w,b=y+h;places[item.id]={x,y,w:item.w,h:item.h};
      width=Math.max(width,r-pad);height=Math.max(height,b-pad);
      const next=[];
      for(const f of free){
        const right=f.x+f.w,bottom=f.y+f.h;
        if(x>=right||r<=f.x||y>=bottom||b<=f.y){next.push(f);continue;}
        if(x>f.x)next.push({x:f.x,y:f.y,w:x-f.x,h:f.h});
        if(r<right)next.push({x:r,y:f.y,w:right-r,h:f.h});
        if(y>f.y)next.push({x:f.x,y:f.y,w:f.w,h:y-f.y});
        if(b<bottom)next.push({x:f.x,y:b,w:f.w,h:bottom-b});
      }
      free=next.filter((f,i)=>!next.some((q,j)=>i!==j&&q.x<=f.x&&q.y<=f.y&&q.x+q.w>=f.x+f.w&&q.y+q.h>=f.y+f.h&&
        (i>j||q.x<f.x||q.y<f.y||q.w>f.w||q.h>f.h)));
    }
    return {places,width,height};
  }
  function choose(parts,max){
    const min=Math.max(...parts.map(p=>p.w)),sum=parts.reduce((n,p)=>n+p.w+pad,0);
    let best=null;
    const trials=new Set([min,max,Math.min(max,sum)]);
    for(let width=Math.ceil(min/256)*256;width<Math.min(max,sum);width+=256)trials.add(width);
    for(const width of trials){
      const plan=layout(parts,width,max);
      if(plan&&(!best||plan.width*plan.height<best.width*best.height))best=plan;
    }
    return best;
  }
  return function(T,renderer,image,light,approach,forest,mineral,ground,distance){
    const source=light?.image,max=renderer.capabilities.maxTextureSize;
    const sunlight=ground?.light,scans=ground?.materials;
    const panels=forest?forest.height/forest.width:0;
    const originalScale=source?Math.min(1,max*.5/source.width,max*.58/source.height):1;
    let plan;
    for(const scale of [1,.875,.75,.625,.5,.375,.25]){
      const dim=n=>Math.round(n*scale);
      const width=dim(Math.min(image.width,max*image.width/image.height));
      const canopy=forest?dim(Math.min(forest.width,image.width*.38)):0,rock=mineral?dim(Math.min(mineral.width,768)):0;
      const face=scans?dim(scans.width/4):0;
      const ns=sunlight?dim(sunlight.width):0,fs=sunlight?dim(sunlight.height-sunlight.width):0;
      const sizes=img=>distance?Math.min(dim(img.width),width):0;
      const wide=sizes(distance?.wide),core=sizes(distance?.core),flight=sizes(distance?.approach);
      const parts=[{id:'image',w:width,h:Math.round(image.height*width/image.width)},
        {id:'flightPhoto',w:flight,h:2*flight},{id:'distance',w:wide,h:2*wide},{id:'slope',w:core,h:2*core},
        {id:'light',w:dim((source?.width||0)*originalScale),h:dim((source?.height||0)*originalScale)},
        {id:'inset',w:dim(approach?.width||0),h:dim(approach?.width||0)},
        {id:'forest',w:panels*canopy,h:canopy},{id:'mineral',w:rock,h:rock},
        {id:'photo',w:dim(ground?.photograph?.width||0),h:dim(ground?.photograph?.height||0)},
        {id:'wall',w:dim(ground?.wall?.width||0),h:dim(ground?.wall?.height||0)},
        {id:'near',w:ns,h:ns},{id:'far',w:fs,h:fs},{id:'scans',w:face*3,h:face*2}];
      // Use room in the existing sheet only. Never trade away survey resolution.
      plan=choose(parts,max);
      if(plan){
        if(forest&&distance){
          const expanded=choose([...parts,{id:'crowns',w:384,h:384}],max);
          if(expanded&&expanded.width*expanded.height-plan.width*plan.height<1400000)plan=expanded;
        }
        break;
      }
    }
    if(!plan)throw Error('The regional terrain textures exceed the available GPU atlas');
    const {width,height,places}=plan,canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d');
    const paint=(id,img)=>{const r=places[id];if(r)ctx.drawImage(img,r.x,r.y,r.w,r.h);};
    paint('image',image);paint('distance',distance?.wide);paint('slope',distance?.core);paint('flightPhoto',distance?.approach);paint('light',source);paint('inset',approach);paint('mineral',mineral);paint('photo',ground?.photograph);paint('wall',ground?.wall);
    const wood=places.forest;
    if(wood)for(let i=0;i<panels;i++)ctx.drawImage(forest,0,i*forest.width,forest.width,forest.width,wood.x+i*wood.h,wood.y,wood.h,wood.h);
    if(sunlight){
      const a=places.near,b=places.far,n=sunlight.width,m=sunlight.height-n;
      ctx.drawImage(sunlight,0,0,n,n,a.x,a.y,a.w,a.h);
      ctx.drawImage(sunlight,0,n,m,m,b.x,b.y,b.w,b.h);
    }
    if(scans){
      const r=places.scans,n=scans.width/4,tile=r.w/3;
      for(const [i,id] of ground.surfaces.entries()){
        const x=id%4*n,y=Math.floor(id/4)*n;
        for(let j=0;j<2;j++)ctx.drawImage(scans,x,y+j*2*n,n,n,r.x+i*tile,r.y+j*tile,tile,tile);
      }
    }
    const tex=new T.CanvasTexture(canvas);tex.name='Regional terrain photography and measured light';
    tex.flipY=false;tex.colorSpace=T.NoColorSpace;tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    tex.minFilter=T.LinearMipmapLinearFilter;
    const scale=new T.Vector2(places.image.w/width,places.image.w/height);
    function rect(id,unit){
      const r=places[id];if(!r)return new T.Vector4();
      return new T.Vector4(r.x/width,r.y/height,(unit||r.w)/width,(unit||r.h)/height);
    }
    let lightReader='';
    if(places.light){
      const r=places.light;
      lightReader='vec4 previousSurveyLight(vec2 uv){vec2 pixel=clamp(vec2(uv.x,1.-uv.y)*vec2('+r.w+'.0,'+r.h+'.0),vec2(.5),vec2('+(r.w-.5)+','+(r.h-.5)+'));return texture2D(landscapeSheet,(pixel+vec2('+r.x+'.0,'+r.y+'.0))/vec2('+width+'.0,'+height+'.0));}\n';
    }
    const crowns=rect('crowns');
    if(places.crowns){
      crownRelief(ctx,places.crowns,distance.region);
      crowns.set(crowns.x+32/width,crowns.y+32/height,320/width,320/height);
    }
    return {tex,scale,crowns,lightReader,distance:rect('distance',places.distance?.w),slope:rect('slope',places.slope?.w),flightPhoto:rect('flightPhoto',places.flightPhoto?.w),inset:rect('inset'),forestRect:rect('forest',wood?.h),mineralRect:rect('mineral'),
      photo:rect('photo'),wall:rect('wall'),near:rect('near'),far:rect('far'),scans:rect('scans',places.scans?.h/2)};
  };
})();
