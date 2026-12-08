// Survey coordinates and elevations are relative to the game's Mendenhall Lake datum.
window.installMendenhallGround=async function(T,group,world){
  const resolve=n=>window.aerieAssetURL?.('world-buildings/'+n)||'world-buildings/'+n;
  const [grid,ortho]=await Promise.all([fetch(resolve('mendenhall-survey.json')).then(r=>{if(!r.ok)throw Error('Missing visitor-center ground survey');return r.json();}),new T.TextureLoader().loadAsync(resolve('mendenhall-survey.webp'))]);
  const [l,t,r,b]=grid.rect,w=grid.width,h=grid.height;
  const smooth=v=>(v=Math.min(1,Math.max(0,v)),v*v*(3-2*v));
  function sample(data,width,height,u,v){
    u=Math.max(0,Math.min(width-1.00001,u));v=Math.max(0,Math.min(height-1.00001,v));
    const ix=Math.floor(u),iz=Math.floor(v),k=iz*width+ix,dx=u-ix,dz=v-iz;
    return ((data[k]*(1-dx)+data[k+1]*dx)*(1-dz)+(data[k+width]*(1-dx)+data[k+width+1]*dx)*dz)/100;
  }
  function surface(x,z){
    if(x<l||x>r||z<t||z>b)return -Infinity;
    const edge=smooth(Math.min(x-l,r-x,z-t,b-z)/14);
    const measured=sample(grid.dtm,w,h,(x-l)/2,(z-t)/2);
    return (1-edge)*(world.elevation(x,z)-.10)+edge*(measured+.04);
  }
  const pos=[],colors=[],uv=[],idx=[];
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=l+2*i,z=t+2*j;pos.push(x,surface(x,z),z);uv.push(i/(w-1),1-j/(h-1));
    if(i+1<w&&j+1<h){const n=j*w+i;idx.push(n,n+w,n+1,n+1,n+w,n+w+1);}
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
  ortho.colorSpace=T.SRGBColorSpace;ortho.anisotropy=8;
  const rock=new T.Mesh(geo,new T.MeshLambertMaterial({map:ortho}));rock.name='Visitor center bedrock and forest floor · USGS 3DEP';rock.receiveShadow=true;group.add(rock);
  const roof=(x,z)=>sample(grid.roof,51,47,x-10,z-1738);
  function surveyedRoof(ring){
    const pts=[],uvs=[];
    const emit=(a,b,c)=>{
      const length=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]),edges=[length(a,b),length(b,c),length(c,a)];
      const max=Math.max(...edges),edge=edges.indexOf(max);
      if(max>1.75){
        const [p,q,s]=edge===0?[a,b,c]:edge===1?[b,c,a]:[c,a,b],mid=[(p[0]+q[0])/2,(p[1]+q[1])/2];
        emit(p,mid,s);emit(mid,q,s);return;
      }
      for(const [x,z] of [a,b,c]){pts.push(x,roof(x,z)+.11,z);uvs.push((x-l)/(r-l),1-(z-t)/(b-t));}
    };
    for(const [a,b,c] of T.ShapeUtils.triangulateShape(ring.map(([x,z])=>new T.Vector2(x,z)),[]))emit(ring[a],ring[b],ring[c]);
    const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(pts,3));geom.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));geom.computeVertexNormals();
    const mesh=new T.Mesh(geom,new T.MeshStandardMaterial({map:ortho,side:T.DoubleSide,roughness:.83}));mesh.name='Visitor center roof · Juneau laser survey';group.add(mesh);
    return pts.length/9;
  }
  return {surface,roof,surveyedRoof};
};

// Follow the mapped flights of steps up the bedrock to the west entry.
window.addMendenhallStairs=function({lanes,ground,face,beam,cover}){
  const stairs=lanes.filter(l=>l.type==='steps'&&l.pts.some(([x,z])=>Math.hypot(x-13.54,z-1764.20)<.15));
  let count=0;
  const endHeight=ground(13.54,1764.20)+.13;
  for(const lane of stairs){
    const path=lane.pts,ys=path.map(([x,z])=>ground(x,z)+.12);
    ys[ys.length-1]=endHeight;
    const width=lane.pts.length>2?1.70:1.96;
    for(let i=1;i<path.length;i++){
      let a=path[i-1],b=path[i],base=ys[i-1],top=ys[i];
      if(base>top){[a,b]=[b,a];[base,top]=[top,base];}
      const length=Math.hypot(b[0]-a[0],b[1]-a[1]),ux=(b[0]-a[0])/length,uz=(b[1]-a[1])/length;
      const P=(u,v,y)=>[a[0]+ux*u-uz*v,y,a[1]+uz*u+ux*v];
      const steps=Math.max(1,Math.min(Math.ceil((top-base)/.171),Math.floor(length/.26)));
      for(let j=0;j<steps;j++){
        const from=j*length/steps,to=(j+1)*length/steps,y=base+(top-base)*(j+1)/steps;
        const tread=[P(from,-width/2,y),P(from,width/2,y),P(to,width/2,y),P(to,-width/2,y)];
        face('tread',tread);cover(tread,.01);
        face('stairStone',[P(from,-width/2,y-(top-base)/steps-.025),P(from,width/2,y-(top-base)/steps-.025),tread[1],tread[0]]);
      }
      count+=steps;
      for(const sign of [-1,1]){
        const v=sign*width/2,outer=v+sign*.19;
        const left=base+.28,right=top+.28;
        face('stairStone',[P(0,outer,base-.57),P(length,outer,top-.57),P(length,outer,right),P(0,outer,left)]);
        face('stairStone',[P(0,v,base-.25),P(0,v,left),P(length,v,right),P(length,v,top-.25)]);
        const coping=[P(0,outer,left),P(0,v,left),P(length,v,right),P(length,outer,right)];
        face('tread',coping);cover(coping,.02);
        const rv=v+sign*.09, railA=base+.94,railB=top+.94;
        beam('rail',P(0,rv,railA),P(length,rv,railB),.055,.055);
        cover([P(0,rv-.03,railA+.035),P(0,rv+.03,railA+.035),P(length,rv+.03,railB+.035),P(length,rv-.03,railB+.035)],.01);
        const posts=Math.max(1,Math.ceil(length/1.9));
        for(let k=0;k<=posts;k++){const f=k/posts,y=base+(top-base)*f;beam('rail',P(f*length,rv,y+.26),P(f*length,rv,y+.91),.047);}
      }
    }
  }
  return count;
};
