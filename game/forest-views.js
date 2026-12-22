// The forest beyond the closest trees.
//
// Each region ships sixteen modelled shapes of its own species. They are too
// heavy to draw by the thousand, and flat sections through a tree look like
// shelves from an eagle's height. So eight of the region's models are
// photographed once, at load, from sixty-four directions over the upper
// hemisphere. Every distant tree is one card that shows its model from the
// direction it is really seen, lit by the current sun and sky.
window.aerieForestViews=(()=>{
  const across=8;
  // One convention for the direction of a view and its axes, shared by the
  // camera that takes the pictures and the shader that looks them up.
  const viewGLSL=`
    vec3 forestViewDir(vec2 cell){
      vec2 e=cell/${(across-1).toFixed(1)}*2.-1.;
      vec2 xz=vec2(e.x+e.y,e.x-e.y)*.5;
      return normalize(vec3(xz.x,1.-abs(xz.x)-abs(xz.y),xz.y));
    }
    vec2 forestViewCell(vec3 d){
      d.y=max(d.y,0.);
      d/=max(1e-5,abs(d.x)+abs(d.y)+abs(d.z));
      return (vec2(d.x+d.z,d.x-d.z)*.5+.5)*${(across-1).toFixed(1)};
    }
    void forestViewAxes(vec3 d,out vec3 side,out vec3 rise){
      side=normalize(cross(vec3(0.,1.,0.),d+vec3(.0003,0.,.0001)));
      rise=cross(d,side);
    }`;
  const margin=.955,LEAF_LIGHT=.060;

  // Which models stand in for the eight kinds the crown field asks for:
  // 0 to 3 broadleaf, 4 and 5 fir or spruce, 6 and 7 pine and its like.
  // The crown field sends maples to 0 and birches to 2.
  function choose(sources){
    const broad=sources.filter(s=>s.family==='broad'),needle=sources.filter(s=>!['broad','brush'].includes(s.family));
    if(!needle.length&&!broad.length)return null;
    needle.sort((a,b)=>/-tree$/.test(b.sheet)-/-tree$/.test(a.sheet));
    const spire=needle.filter(s=>['fir','spruce','hemlock'].includes(s.family));
    const open=needle.filter(s=>!['fir','spruce'].includes(s.family));
    const picks=[],used=new Set();
    // Broken tops and leaning stems are fine for one tree by the water. Repeated
    // over a hillside they give the pattern away, so take the plainest shapes.
    const take=(pool,spare,wanted,ideal)=>{
      const from=pool.length?pool:spare;
      const every=from.flatMap(source=>source.models.map(record=>({source,record,
        name:((record.label||'')+' '+(source.species||'')+' '+source.sheet).toLowerCase()})));
      wanted.forEach((pattern,i)=>{
        let free=every.filter(m=>pattern.test(m.name)&&!used.has(m.record));
        if(!free.length)free=every.filter(m=>m.source===from[i%from.length]&&!used.has(m.record));
        if(!free.length)free=every;
        const best=free.map(m=>({...m,size:measure(m.record)}))
          .map(m=>({...m,score:2.4*m.size.lean+Math.abs(m.size.taper-ideal)}))
          .sort((a,b)=>a.score-b.score||a.record.cell-b.record.cell)[0];
        used.add(best.record);picks.push(best);
      });
    };
    take(broad,needle,[/maple/,/yellow.?birch|beech|cottonwood/,/birch|aspen|poplar/,/oak|beech|maple|birch/],.85);
    take(spire,needle.length?needle:broad,[/spruce/,/\bfir\b|balsam|hemlock/],.30);
    take(open,needle.length?needle:broad,[/cedar|hemlock|larch|incense|\bfir\b/,/pine/],.45);
    return picks;
  }
  // Leaf colour by species, about the mean of its family. Without this every
  // broad crown in a hillside is the same green.
  const hues=[[/sugar.?maple/,[.80,.86,1.00]],[/maple/,[1.02,.90,.90]],[/yellow.?birch/,[1.10,1.05,.90]],[/birch/,[1.16,1.12,.98]],
    [/aspen|poplar/,[1.12,1.12,1.14]],[/cottonwood/,[1.02,1.06,.98]],[/beech/,[1.06,1.00,.92]],[/oak/,[.86,.89,.86]],
    [/pine/,[.96,1.02,1.10]],[/hemlock/,[.82,.90,1.04]],[/cedar/,[1.14,1.10,.90]],[/larch/,[1.18,1.20,.92]],
    [/black.?spruce|labrador-tree/,[.76,.80,.98]],[/spruce/,[.90,.90,.98]],[/\bfir\b/,[.82,.90,1.10]]];
  const hueOf=name=>(hues.find(([pattern])=>pattern.test(name))||[null,[1,1,1]])[1];

  // Young trees come up round the foot of a grown one. Photographed with it,
  // they close the gap to the next card without another instance.
  const young=[[.54,.7,1.05],[.44,2.9,1.00],[.36,5.0,1.15]]; // height, bearing, distance in crown radii
  // A scanned conifer's top is a few separate sprays. In a picture a texel or two
  // wide they break into beads, or vanish and leave the crown cut flat. Stand a
  // slim stem up the axis and clothe it, tapering, in the model's own sprays.
  function leader(source,index,needle){
    const unit=1/22000,out={position:[],normal:[],uv:[],surface:[]};
    if(!needle)return out;
    const P=source.position,at=i=>[P.getX(i)*unit,P.getY(i)*unit,P.getZ(i)*unit];
    let top=0,bark=-1;
    const leaves=[];
    for(let t=0;t<index.length;t+=3){
      const i=index[t],a=at(i),b=at(index[t+1]),c=at(index[t+2]);
      // The bare tip counts too: a crown that stops short leaves it floating.
      top=Math.max(top,a[1],b[1],c[1]);
      if(source.surface.getX(i)%2>=1){bark=i;continue;}
      const mid=[0,1,2].map(k=>(a[k]+b[k]+c[k])/3);
      leaves.push({t,mid});
    }
    const upper=leaves.filter(f=>f.mid[1]>top-.40&&f.mid[1]<top-.10);
    if(!upper.length)return out;
    const centre=y=>{
      let x=0,z=0,n=0;
      for(let half=.03;!n&&half<.5;half*=2)
        for(const f of leaves)if(Math.abs(f.mid[1]-y)<half){x+=f.mid[0];z+=f.mid[2];n++;}
      return n?[x/n,z/n]:[0,0];
    };
    // Straight from the crown to the tip, as a leader grows.
    const low=centre(top-.28),high=centre(top-.03);
    const axis=y=>{
      const t=Math.max(0,Math.min(1,(y-top+.28)/.25));
      return [low[0]+(high[0]-low[0])*t,low[1]+(high[1]-low[1])*t];
    };
    const emit=(i,x,y,z,nx,ny,nz)=>{
      out.position.push(x/unit,y/unit,z/unit);out.normal.push(nx,ny,nz);
      out.uv.push(source.uv.getX(i),source.uv.getY(i));out.surface.push(source.surface.getX(i));
    };
    const spray=8,levels=20,depth=.27;
    for(let level=0;level<levels;level++){
      const y=top-depth*(1-level/levels)-.006,r=.013+(top-y)*.30,[ax,az]=axis(y);
      for(let arm=0;arm<3;arm++){
        const turn=level*2.4+arm*2.0944,c=Math.cos(turn),n=Math.sin(turn);
        // A compact tuft: the leaves nearest one seed leaf.
        const seed=upper[(level*37+arm*11)%upper.length].mid;
        const faces=upper.map(f=>({f,d:Math.hypot(f.mid[0]-seed[0],f.mid[1]-seed[1],f.mid[2]-seed[2])}))
          .sort((a,b)=>a.d-b.d).slice(0,spray).map(v=>v.f);
        const mid=[0,1,2].map(k=>faces.reduce((v,f)=>v+f.mid[k],0)/faces.length);
        const verts=faces.flatMap(f=>[index[f.t],index[f.t+1],index[f.t+2]]);
        const span=Math.max(1e-4,...verts.map(i=>Math.hypot(...at(i).map((v,k)=>v-mid[k]))));
        const k=r/span;
        for(const i of verts){
          const q=at(i),x=(q[0]-mid[0])*k,z=(q[2]-mid[2])*k;
          const nx=source.normal.getX(i),nz=source.normal.getZ(i);
          emit(i,ax+c*r*.42+c*x-n*z,Math.min(top,y+(q[1]-mid[1])*k),az+n*r*.42+n*x+c*z,
            c*nx-n*nz,source.normal.getY(i),n*nx+c*nz);
        }
      }
    }
    if(bark>=0)for(let step=0;step<4;step++){
      const y0=top-.15+step*.036,y1=y0+.036,[x0,z0]=axis(y0),[x1,z1]=axis(y1);
      const r0=.0065-step*.0008,r1=r0-.0008;
      for(let side=0;side<3;side++){
        const a=side*2.0944,b=a+2.0944;
        const ring=(x,y,z,r,g)=>emit(bark,x+Math.cos(g)*r,y,z+Math.sin(g)*r,Math.cos(g),0,Math.sin(g));
        ring(x0,y0,z0,r0,a);ring(x0,y0,z0,r0,b);ring(x1,y1,z1,r1,b);
        ring(x0,y0,z0,r0,a);ring(x1,y1,z1,r1,b);ring(x1,y1,z1,r1,a);
      }
    }
    return out;
  }

  function grove(T,record,size,kind,needle){
    const source=record.geometry.attributes,index=record.geometry.index.array,count=source.position.count;
    const copies=young.length+1,crest=leader(source,index,needle),extra=crest.surface.length;
    const total=count*copies+extra;
    const position=new Float32Array(total*3),normal=new Float32Array(total*3),uv=new Float32Array(total*2),surface=new Float32Array(total);
    const faces=new Uint32Array(index.length*copies+extra);
    [[1,0,0],...young].forEach(([scale,bearing,out],copy)=>{
      const turn=copy?bearing*2.1+kind:0,c=Math.cos(turn),s=Math.sin(turn);
      // A young tree stays inside the picture of its parent.
      let away=copy?out*size.radius:0;
      if(copy)for(let i=0;i<count;i++){
        const x=source.position.getX(i)/22000*scale,y=source.position.getY(i)/22000*scale,z=source.position.getZ(i)/22000*scale;
        away=Math.min(away,Math.sqrt(Math.max(0,size.reach*size.reach-(y-.5)*(y-.5)))-Math.hypot(x,z));
      }
      const dx=Math.cos(bearing+kind*1.3)*Math.max(0,away)*22000,dz=Math.sin(bearing+kind*1.3)*Math.max(0,away)*22000;
      for(let i=0,j=copy*count;i<count;i++,j++){
        const x=source.position.getX(i),z=source.position.getZ(i),nx=source.normal.getX(i),nz=source.normal.getZ(i);
        position.set([(c*x-s*z)*scale+dx,source.position.getY(i)*scale,(s*x+c*z)*scale+dz],j*3);
        normal.set([c*nx-s*nz,source.normal.getY(i),s*nx+c*nz],j*3);
        uv.set([source.uv.getX(i),source.uv.getY(i)],j*2);
        surface[j]=source.surface.getX(i);
      }
      for(let i=0;i<index.length;i++)faces[copy*index.length+i]=index[i]+copy*count;
    });
    position.set(crest.position,count*copies*3);normal.set(crest.normal,count*copies*3);
    uv.set(crest.uv,count*copies*2);surface.set(crest.surface,count*copies);
    for(let i=0;i<extra;i++)faces[index.length*copies+i]=count*copies+i;
    const g=new T.BufferGeometry();
    for(const [name,data,n] of [['position',position,3],['normal',normal,3],['uv',uv,2],['surface',surface,1]])
      g.setAttribute(name,new T.BufferAttribute(data,n));
    g.setAttribute('boughLight',new T.BufferAttribute(daylight(position,surface,faces,size.reach),4));
    g.setIndex(new T.BufferAttribute(faces,1));
    return g;
  }

  // How much sky each leaf sees past the rest of the crown, and which way its
  // clump of boughs faces. A card has no depth to work this out from later.
  function daylight(position,surface,faces,reach){
    const n=30,side=2*reach/n,tall=Math.ceil(1.1/side),cells=n*n*tall;
    const leaves=new Float32Array(cells);
    const at=(x,y,z)=>{
      const i=Math.floor((x+reach)/side),j=Math.floor(y/side),k=Math.floor((z+reach)/side);
      return i<0||j<0||k<0||i>=n||j>=tall||k>=n?-1:(j*n+k)*n+i;
    };
    const unit=1/22000,p=[[0,0,0],[0,0,0],[0,0,0]];
    for(let t=0;t<faces.length;t+=3){
      if(surface[faces[t]]%2>=1)continue;
      for(let c=0;c<3;c++)for(let a=0;a<3;a++)p[c][a]=position[faces[t+c]*3+a]*unit;
      const u=[p[1][0]-p[0][0],p[1][1]-p[0][1],p[1][2]-p[0][2]],v=[p[2][0]-p[0][0],p[2][1]-p[0][1],p[2][2]-p[0][2]];
      const area=.5*Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]);
      // A spray is larger than a cell. Spread its area over four points.
      for(const w of [[1,1,1],[4,1,1],[1,4,1],[1,1,4]]){
        const sum=w[0]+w[1]+w[2];
        const k=at(...[0,1,2].map(a=>(p[0][a]*w[0]+p[1][a]*w[1]+p[2][a]*w[2])/sum));
        // Leaf area per volume, with half of a spray open air.
        if(k>=0)leaves[k]+=.25*area*.28/(side*side*side);
      }
    }
    const blur=field=>{
      const out=new Float32Array(cells);
      for(const step of [1,n*n,n]){
        const from=step===1?field:out.slice();
        for(let k=0;k<cells;k++)out[k]=.25*(from[k-step]||0)+.5*from[k]+.25*(from[k+step]||0);
      }
      return out;
    };
    const dense=blur(leaves),broad=blur(blur(dense));
    const rays=[[0,1,0,1]];
    for(let i=0;i<4;i++){
      const a=i*1.5708+.4,b=a+.7854;
      rays.push([Math.cos(a)*.64,.77,Math.sin(a)*.64,.8],[Math.cos(b)*.95,.31,Math.sin(b)*.95,.4]);
    }
    const known=new Map(),out=new Float32Array(surface.length*4),seen=[];
    const see=(x,y,z)=>{
      const key=at(x,y,z);
      let v=known.get(key);
      if(v)return v;
      let sum=0,weight=0;
      for(const [dx,dy,dz,w] of rays){
        let depth=0;
        for(let d=1.2*side;;d+=side){
          const k=at(x+dx*d,y+dy*d,z+dz*d);
          if(k<0)break;
          depth+=dense[k]*side;
        }
        sum+=w*Math.exp(-depth);weight+=w;
      }
      let gx=0,gy=0,gz=0;
      if(key>=0){
        gx=(broad[key-1]||0)-(broad[key+1]||0);
        gy=(broad[key-n*n]||0)-(broad[key+n*n]||0);
        gz=(broad[key-n]||0)-(broad[key+n]||0);
      }
      const g=Math.hypot(gx,gy,gz)+1e-4;
      v=[gx/g,gy/g,gz/g,sum/weight];known.set(key,v);
      return v;
    };
    for(let i=0;i<surface.length;i++){
      const v=see(position[i*3]*unit,position[i*3+1]*unit,position[i*3+2]*unit);
      out.set(v,i*4);
      if(surface[i]%2<1)seen.push(v[3]);
    }
    // The most open leaves of each model count as fully lit, the rest follow.
    seen.sort((a,b)=>a-b);
    const bright=Math.max(.05,seen[Math.floor(seen.length*.90)]||1);
    for(let i=0;i<surface.length;i++)out[i*4+3]=Math.min(1,Math.pow(out[i*4+3]/bright,1.15));
    return out;
  }

  function measure(record){
    const p=record.geometry.attributes.position.array,unit=1/22000;
    let radius=0,top=0,reach=0;
    const profile=new Float32Array(16),crown=[0,0,0];
    for(let i=0;i<p.length;i+=3){
      const x=p[i]*unit,y=p[i+1]*unit,z=p[i+2]*unit,r=Math.hypot(x,z);
      const at=Math.max(0,Math.min(15,Math.floor(y*16)));
      profile[at]=Math.max(profile[at],r);
      radius=Math.max(radius,r);top=Math.max(top,y);reach=Math.max(reach,Math.hypot(r,y-.5));
      if(y>.55){crown[0]+=x;crown[1]+=z;crown[2]++;}
    }
    const span=(a,b)=>{let sum=0;for(let i=a;i<b;i++)sum+=profile[i];return sum/(b-a);};
    const lean=Math.hypot(crown[0],crown[1])/Math.max(1,crown[2])/Math.max(.05,radius);
    return {radius,top,reach,profile,lean,taper:span(12,15)/Math.max(.02,span(4,8))};
  }

  // The scans were shot at different exposures: red spruce came out three times
  // darker than fir, and stood as black holes beside its own close model. Read
  // one row of each model's pictures and close half of that difference.
  function exposure(renderer,colour,surface,index,sheet,tile,needle){
    const x=index%4*sheet,y=Math.floor(index/4)*sheet+3*tile;
    const rgb=new Uint8Array(4*sheet*tile),open=new Uint8Array(4*sheet*tile);
    renderer.readRenderTargetPixels(colour,x,y,sheet,tile,rgb);
    renderer.readRenderTargetPixels(surface,x,y,sheet,tile,open);
    let sum=0,weight=0;
    for(let i=0;i<rgb.length;i+=4){
      const cover=rgb[i+3];
      // Bark is stored as closed to the sky, so it stays out of the measure.
      if(cover<64||open[i+3]<.07*cover)continue;
      const value=[.24,.61,.15].reduce((v,k,c)=>v+k*Math.pow(Math.min(1,rgb[i+c]/cover),2.2),0);
      const sky=Math.min(1,open[i+3]/cover);
      // Weighted as the card is lit: skylight and a sun at middle height.
      sum+=value*(.09+.53*sky+.43*sky*sky)*cover;weight+=cover;
    }
    if(!weight)return 1;
    const gain=LEAF_LIGHT*weight/Math.max(1e-6,sum);
    // Conifers take the whole correction: pale and black ones side by side read
    // as two different paints, not two trees.
    return needle?Math.max(.6,Math.min(1.8,gain)):Math.max(.85,Math.min(1.5,Math.sqrt(gain)));
  }

  // Twigs and needles (red light, green cover) and leaf clumps (blue light, alpha
  // cover) for cards seen so close that a picture texel spans several pixels.
  function shootTile(T){
    const n=128,plane=()=>new Float32Array(n*n);
    const light=[plane().fill(.24),plane().fill(.24)],cover=[plane(),plane()];
    let seed=19;
    const rand=()=>(seed=(seed*48271)%2147483647)/2147483647;
    const wrap=v=>((Math.floor(v)%n)+n)%n;
    const dot=(page,x,y,r,value,solid)=>{
      for(let j=Math.floor(y-r-1);j<=y+r+1;j++)for(let i=Math.floor(x-r-1);i<=x+r+1;i++){
        const a=Math.max(0,Math.min(1,r+.5-Math.hypot(i-x,j-y)));
        if(!a)continue;
        const k=wrap(j)*n+wrap(i);
        light[page][k]+=(value-light[page][k])*a;
        if(solid)cover[page][k]=Math.max(cover[page][k],a);
      }
    };
    const shade=(page,x,y,rx,ry)=>{
      for(let j=Math.floor(y-ry);j<=y+ry;j++)for(let i=Math.floor(x-rx);i<=x+rx;i++){
        const d=Math.hypot((i-x)/rx,(j-y)/ry);
        if(d<1)light[page][wrap(j)*n+wrap(i)]*=1-.6*(1-d*d);
      }
    };
    // Short drooping boughs, thrown apart from one another at no set spacing,
    // so they never line up into stripes.
    const placed=[];
    for(let tries=0;tries<2000&&placed.length<34;tries++){
      const cx=rand()*n,cy=rand()*n,near=([x,y])=>Math.hypot((cx-x+n*1.5)%n-n/2,((cy-y+n*1.5)%n-n/2)*1.5)<n*.19;
      if(placed.some(near))continue;
      placed.push([cx,cy]);
      const half=n*(.07+.09*rand()),droop=n*(.05+.08*rand()),skew=(rand()-.5)*.9;
      shade(0,cx+n*.02,cy-n*.075,half,n*.065);
      const lit=.22*(rand()-.5);
      for(let i=0;i<64;i++){
        const t=rand()*2-1,x=cx+t*half,y=cy-droop*t*t+skew*t*half;
        const up=rand()<.38,angle=(up?1.571:-1.571)+t*.9+(rand()-.5)*.9;
        const length=n*(up?.032:.056)*(.5+.9*rand())*(1-.4*Math.abs(t));
        const value=lit+(up?.82:.52)+.22*(rand()-.5);
        for(let d=0;d<length;d+=.7)dot(0,x+Math.cos(angle)*d,y+Math.sin(angle)*d,.8,value*(1-.2*d/length),true);
      }
    }
    for(let clump=0;clump<46;clump++){
      const cx=rand()*n,cy=rand()*n;
      shade(1,cx,cy-n*.07,n*.09,n*.06);
      for(let i=0;i<14;i++){
        const a=rand()*6.283,d=Math.sqrt(rand())*n*.075,y=cy+Math.sin(a)*d*.7;
        dot(1,cx+Math.cos(a)*d,y,1.6+1.8*rand(),.55+.4*(y-cy)/(n*.06)+.2*(rand()-.5),true);
      }
    }
    const data=new Uint8Array(n*n*4);
    for(let page=0;page<2;page++){
      // A mean of one half leaves the crown as bright as it was.
      let mean=0;for(let k=0;k<n*n;k++)mean+=light[page][k]/(n*n);
      for(let k=0;k<n*n;k++){
        data[k*4+2*page]=Math.round(255*Math.max(0,Math.min(1,light[page][k]-mean+.5)));
        data[k*4+2*page+1]=Math.round(255*cover[page][k]);
      }
    }
    const texture=new T.DataTexture(data,n,n,T.RGBAFormat);
    texture.wrapS=texture.wrapT=T.RepeatWrapping;
    texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;
    texture.generateMipmaps=true;texture.needsUpdate=true;
    return texture;
  }

  // Crater's scans photograph as blunt columns of large flat sprays. Its conifers
  // are grown instead from small tufts of the same needles: drooping whorls that
  // narrow to a thin leader.
  function conical(T,record,sheet){
    const source=record.geometry.attributes,index=record.geometry.index.array,unit=1/22000;
    const at=i=>[source.position.getX(i)*unit,source.position.getY(i)*unit,source.position.getZ(i)*unit];
    const leaves=[];let bark=-1;
    for(let t=0;t<index.length;t+=3){
      if(source.surface.getX(index[t])%2>=1){bark=index[t];continue;}
      const a=at(index[t]),b=at(index[t+1]),c=at(index[t+2]);
      leaves.push({t,mid:[0,1,2].map(k=>(a[k]+b[k]+c[k])/3)});
    }
    if(!leaves.length||bark<0)return null;
    const tufts=Array.from({length:12},(_,n)=>{
      const seed=leaves[Math.floor((n+.5)*leaves.length/12)].mid;
      const faces=leaves.map(f=>({f,d:Math.hypot(f.mid[0]-seed[0],f.mid[1]-seed[1],f.mid[2]-seed[2])}))
        .sort((a,b)=>a.d-b.d).slice(0,8).map(v=>v.f);
      const mid=[0,1,2].map(k=>faces.reduce((v,f)=>v+f.mid[k],0)/faces.length);
      const verts=faces.flatMap(f=>[index[f.t],index[f.t+1],index[f.t+2]]);
      const span=Math.max(1e-4,...verts.map(i=>Math.hypot(...at(i).map((v,k)=>v-mid[k]))));
      return {mid,verts,span};
    });
    const out={position:[],normal:[],uv:[],surface:[]};
    const emit=(i,x,y,z,nx,ny,nz)=>{
      out.position.push(x/unit,y/unit,z/unit);out.normal.push(nx,ny,nz);
      out.uv.push(source.uv.getX(i),source.uv.getY(i));out.surface.push(source.surface.getX(i));
    };
    let seed=7;
    const rand=()=>(seed=(seed*48271)%2147483647)/2147483647;
    const spray=(y,reach,turn)=>{
      const tuft=tufts[Math.floor(rand()*tufts.length)],c=Math.cos(turn),n=Math.sin(turn),k=reach*.74/tuft.span;
      for(const i of tuft.verts){
        const q=at(i),along=reach*.52+(q[0]-tuft.mid[0])*k*1.2,side=(q[2]-tuft.mid[2])*k;
        const nx=source.normal.getX(i),nz=source.normal.getZ(i);
        // Boughs hang: the further from the stem, the lower.
        emit(i,c*along-n*side,Math.min(.996,y+(q[1]-tuft.mid[1])*k*.45-.42*Math.max(0,along-reach*.25)),n*along+c*side,
          c*nx-n*nz,source.normal.getY(i),n*nx+c*nz);
      }
    };
    // Pines carry a fuller, rounder head than the hemlock and fir spires.
    const pine=/pine|whitebark/.test(sheet),girth=pine?.24:/fir/.test(sheet)?.17:.20,taper=pine?.55:.82;
    const whorls=25;
    for(let level=0;level<whorls;level++){
      const f=level/(whorls-1),y=.11+.85*f+(rand()-.5)*.016;
      const reach=girth*Math.pow(1-f,taper)+.040,arms=f>.84?4:5;
      for(let arm=0;arm<arms;arm++)
        spray(y,reach*(.70+.52*rand()),level*2.4+arm*6.2832/arms+(rand()-.5)*.7);
    }
    for(let tip=0;tip<6;tip++)spray(.955+.008*tip,.042-.0042*tip,tip*2.1);
    for(let step=0;step<8;step++){
      const y0=step*.123,y1=y0+.123,r0=.018*(1-y0)+.005,r1=.018*(1-y1)+.005;
      for(let side=0;side<4;side++){
        const a=side*1.5708,b=a+1.5708;
        const ring=(y,r,g)=>emit(bark,Math.cos(g)*r,y,Math.sin(g)*r,Math.cos(g),0,Math.sin(g));
        ring(y0,r0,a);ring(y0,r0,b);ring(y1,r1,b);
        ring(y0,r0,a);ring(y1,r1,b);ring(y1,r1,a);
      }
    }
    const geometry=new T.BufferGeometry();
    for(const [name,n] of [['position',3],['normal',3],['uv',2],['surface',1]])
      geometry.setAttribute(name,new T.BufferAttribute(new Float32Array(out[name]),n));
    geometry.setIndex(new T.BufferAttribute(Uint32Array.from({length:out.surface.length},(_,i)=>i),1));
    return {...record,geometry};
  }

  function bake(T,renderer,sources,touch){
    let picks=renderer.capabilities.isWebGL2&&choose(sources);
    if(!picks)return null;
    // Crater has no hardwoods, so its four conifer pictures fill one row of
    // larger tiles, for about an eighth more memory than two rows of the usual size.
    const crater=sources.every(s=>s.sheet.startsWith('crater-'));
    if(crater)picks=picks.slice(4).map(pick=>{
      const record=conical(T,pick.record,pick.source.sheet);
      return record?{...pick,record,size:measure(record),made:true}:pick;
    });
    // Four tiles of eight views must still fit the widest texture the device takes.
    const rows=picks.length/4,sheetLimit=renderer.capabilities.maxTextureSize>>5;
    const tile=crater?Math.min(touch?96:192,sheetLimit):(touch?64:128),sheet=tile*across,over=2;
    // A little room round each model for the young trees at its foot.
    for(const {size} of picks)size.reach*=1.08;
    const make=(w,h,mips)=>{
      const target=new T.WebGLRenderTarget(w,h,{depthBuffer:!mips,generateMipmaps:mips,
        minFilter:mips?T.LinearMipmapLinearFilter:T.NearestFilter,magFilter:mips?T.LinearFilter:T.NearestFilter});
      target.texture.anisotropy=mips?Math.min(4,renderer.capabilities.getMaxAnisotropy()):1;
      return target;
    };
    const colour=make(sheet*4,sheet*rows,true),surface=make(sheet*4,sheet*rows,true);
    // The shader always reads eight kinds; a single row answers for both fours.
    const eight=Array.from({length:8},(_,k)=>picks[k%picks.length]);
    const shape=eight.map(({source,size})=>new T.Vector4(size.reach,Math.max(.05,size.radius),size.top,source.family==='broad'?0:1));
    // Species colour, and in w the gain that evens out the scans' exposures.
    const hue=eight.map(({name})=>new T.Vector4(...hueOf(name),1));
    const forms=picks.map(({source,record})=>source.sheet+'/'+record.cell);
    function photograph(){
    const shot=make(sheet*over,sheet*over,false);
    const uniforms={photo:{value:null},cell:{value:new T.Vector2()},reach:{value:1},part:{value:0}};
    const film=new T.ShaderMaterial({uniforms,side:T.DoubleSide,toneMapped:false,
      vertexShader:viewGLSL+`
        attribute float surface;attribute vec4 boughLight;
        uniform vec2 cell;uniform float reach;
        varying vec2 leafUV;varying vec3 body,facing;varying float kind;varying vec4 bough;
        void main(){
          body=position/22000.;leafUV=uv/8192.;kind=surface;facing=normal;bough=boughLight;
          vec3 d=forestViewDir(cell),side,rise;
          forestViewAxes(d,side,rise);
          vec3 q=body-vec3(0.,.5,0.);
          vec2 at=vec2(dot(q,side),dot(q,rise))/reach*${margin};
          at=(at+1.+2.*cell)/${across.toFixed(1)}-1.;
          gl_Position=vec4(at,-.98*dot(q,d)/reach,1.);
        }`,
      fragmentShader:`
        uniform sampler2D photo;uniform float part;
        varying vec2 leafUV;varying vec3 body,facing;varying float kind;varying vec4 bough;
        void main(){
          vec2 st=leafUV;
          bool wood=mod(kind,2.)>.5;
          if(abs(kind-3.)<.1){
            // The bark crop repeats in metres. Twenty metres is a usual height here.
            vec2 crop=floor(leafUV*8.);
            vec2 grain=vec2(16.*leafUV.x,(body.y*.92+length(body.xz)*.78)*20.);
            st=(crop+.5+(fract(grain)-.5)*.84)/8.;
          }
          vec4 leaf=texture2D(photo,st);
          if(!wood&&leaf.a<.27)discard;
          vec3 outward=normalize(vec3(body.x,.10+.26*body.y,body.z)+vec3(0.,.02,0.));
          vec3 n=normalize(facing);
          n=normalize(outward+.62*n*sign(dot(n,outward)+.001));
          n=normalize(n+1.1*bough.xyz);
          n=normalize(vec3(n.x,max(.02,n.y),n.z));
          if(part<.5){gl_FragColor=vec4(leaf.rgb*(wood?.86:1.),1.);return;}
          gl_FragColor=vec4(n.x*.5+.5,n.z*.5+.5,clamp(body.y,0.,1.),
            wood?0.:.09+.91*bough.w);
        }`});
    // Average four samples a texel. Colour is weighted by coverage, so no
    // background leaks into the leaves in this step or in the smaller mips.
    const flatUniforms={image:{value:shot.texture},coverage:{value:null},part:{value:0}};
    const develop=new T.ShaderMaterial({uniforms:flatUniforms,depthTest:false,depthWrite:false,toneMapped:false,
      blending:T.NoBlending,vertexShader:'void main(){gl_Position=vec4(position,1.);}',
      fragmentShader:`uniform sampler2D image;uniform vec2 start;
        void main(){
          ivec2 p=ivec2(gl_FragCoord.xy-start)*${over};vec4 sum=vec4(0.);
          for(int y=0;y<${over};y++)for(int x=0;x<${over};x++)sum+=texelFetch(image,p+ivec2(x,y),0);
          gl_FragColor=sum/${(over*over).toFixed(1)};
        }`});
    flatUniforms.start={value:new T.Vector2()};
    const triangle=new T.BufferGeometry();
    triangle.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
    const screen=new T.Scene(),stage=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
    const page=new T.Mesh(triangle,develop);page.frustumCulled=false;screen.add(page);
    const model=new T.Mesh(triangle,film);model.frustumCulled=false;stage.add(model);
    const was={target:renderer.getRenderTarget(),auto:renderer.autoClear,alpha:renderer.getClearAlpha(),colour:renderer.getClearColor(new T.Color()),
      reset:renderer.info.autoReset,shadow:renderer.shadowMap.autoUpdate};
    try{
      renderer.autoClear=false;renderer.info.autoReset=false;renderer.shadowMap.autoUpdate=false;renderer.setClearColor(0,0);
      for(const target of [colour,surface]){renderer.setRenderTarget(target);renderer.clear(true,true,false);}
      picks.forEach(({source,record,size,made},index)=>{
        const needle=source.family!=='broad';
        // Only spires grow a single leader. Pines and cedars round off.
        const spire=!made&&needle&&(!['pine','cedar'].includes(source.family)||/lodgepole/.test(source.sheet));
        const stand=grove(T,record,size,index,spire);
        model.geometry=stand;
        uniforms.photo.value=record.map;uniforms.reach.value=size.reach;
        flatUniforms.start.value.set(index%4*sheet,Math.floor(index/4)*sheet);
        [colour,surface].forEach((target,part)=>{
          uniforms.part.value=part;
          renderer.setRenderTarget(shot);renderer.clear(true,true,false);
          for(let v=0;v<across;v++)for(let u=0;u<across;u++){
            uniforms.cell.value.set(u,v);film.uniformsNeedUpdate=true;
            renderer.render(stage,camera);
          }
          target.viewport.set(index%4*sheet,Math.floor(index/4)*sheet,sheet,sheet);
          renderer.setRenderTarget(target);renderer.render(screen,camera);
          target.viewport.set(0,0,target.width,target.height);
        });
        hue[index].w=exposure(renderer,colour,surface,index,sheet,tile,needle);
        if(rows===1)hue[index+4].w=hue[index].w;
        // A shader that failed would leave an empty sheet, and every distant
        // tree would silently disappear.
        if(!index){
          const sample=new Uint8Array(4*sheet*sheet);
          renderer.readRenderTargetPixels(colour,0,0,sheet,sheet,sample);
          if(!sample.some((v,i)=>i%4===3&&v))throw new Error('the tree pictures came out empty');
        }
        stand.dispose();
      });
    }finally{
      renderer.setRenderTarget(was.target);renderer.autoClear=was.auto;renderer.setClearColor(was.colour,was.alpha);
      renderer.info.autoReset=was.reset;renderer.shadowMap.autoUpdate=was.shadow;
      shot.dispose();film.dispose();develop.dispose();triangle.dispose();
    }
    }
    const shoots=shootTile(T);
    const discard=()=>{colour.dispose();surface.dispose();shoots.dispose();renderer.domElement.removeEventListener('webglcontextrestored',photograph);};
    try{photograph();}catch(error){discard();throw error;}
    // Render targets come back empty when a phone reclaims the graphics context.
    renderer.domElement.addEventListener('webglcontextrestored',photograph);
    return {colour:colour.texture,surface:surface.texture,shoots,shape,hue,forms,tile,rows,dispose:discard};
  }

  function geometry(T){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
    g.setIndex([0,1,2,0,2,3]);
    return g;
  }

  function material(T,world,params,surveyGLSL,views,reach){
    const autumn=world.region==='dixville',maine=world.region==='moosehead';
    const woods=window.aerieWoodland;
    return new T.ShaderMaterial({side:T.DoubleSide,userData:{crownLight:true},
      uniforms:{...params,branchRadius:{value:0},forestColour:{value:views.colour},forestSurface:{value:views.surface},
        forestShape:{value:views.shape},forestHue:{value:views.hue},forestShoots:{value:views.shoots},standSun:{value:world.sunMask||null}},
      vertexShader:surveyGLSL+woods.rangeGLSL+woods.standGLSL+viewGLSL+`
        uniform vec3 landscapeSun;uniform sampler2D standSun;uniform float branchRadius;uniform vec4 forestShape[8],forestHue[8];
        attribute vec4 treeRoot,crownSize,standExposure,skyline;attribute vec3 solarLine;
        varying vec2 forestA,forestB,forestC;
        varying vec3 forestMix,forestTint;varying float forestSeed;
        varying vec4 forestStand;varying vec3 forestAxisX,forestAxisZ;varying float forestVisible,forestRange;varying vec3 forestBough;
        varying vec3 forestShootAt,forestRight,forestFront;
        flat varying vec2 forestCellA,forestCellB,forestCellC,forestPage;
        vec2 onView(vec2 cell,vec3 d,vec3 q,float ring){
          vec3 f=forestViewDir(cell),side,rise;forestViewAxes(f,side,rise);
          vec3 p=q-d*(dot(q,f)/max(.35,dot(d,f)));
          return vec2(dot(p,side),dot(p,rise))/ring*${margin};
        }
        void main(){
          float tall=crownSize.x,phase=treeRoot.w;
          int kind=int(crownSize.z+.5);
          vec4 form=forestShape[kind];
          forestVisible=woodlandWeight(treeRoot.xyz,${reach.toFixed(1)},step(.999,crownSize.w)*(1.-step(1.999,crownSize.w)));
          if(branchRadius>0.&&crownSize.w>=1.999)
            forestVisible*=smoothstep(.55,1.,distance(cameraPosition,treeRoot.xyz+vec3(0.,.57*tall,0.))/branchRadius);
          if(forestVisible<.02){gl_Position=vec4(2.,2.,2.,1.);return;}
          // The crown field allows for a wide clear border around older
          // pictures of these trees. A model fills its own outline.
          float needle=form.w;
          float wide=clamp(crownSize.y*mix(.86,.74,needle)/(2.*form.y),tall*.20,tall*1.55);
          float yaw=6.2831853*fract(phase*17.319);
          mat2 spin=mat2(cos(yaw),-sin(yaw),sin(yaw),cos(yaw));
          // No two cards alike: mirrored or not, fuller or slimmer, and each
          // leaning its own way while the root stays put.
          float turned=fract(phase*53.73)<.5?-1.:1.;
          wide*=.90+.24*fract(phase*23.17);
          vec2 sway=(vec2(fract(phase*61.31),fract(phase*83.93))-.5)*.10*tall;
          vec3 eye=cameraPosition-treeRoot.xyz;forestRange=length(eye-vec3(0.,.5*tall,0.));
          vec3 body=vec3(turned*dot(eye.xz,spin[0])/wide,eye.y/tall,dot(eye.xz,spin[1])/wide);
          vec3 d=normalize(body-vec3(0.,.5,0.));
          vec3 side,rise;forestViewAxes(d,side,rise);
          vec3 q=(side*position.x+rise*position.y)*form.x;
          forestBough=q*26.+phase*vec3(19.,7.,31.);
          // Four tiles of shoots round the crown, turning with the eye as the bark
          // of a real trunk would, so they stay on their boughs.
          float aside=position.x*form.x/max(.08,form.y);
          // Height comes from the card, not the picture: following the picture's
          // texels would weave their grid into the needles.
          float up=.5+position.y*form.x/max(.6,sqrt(1.-d.y*d.y));
          forestShootAt=vec3((atan(d.x,d.z)+aside)*.6366+phase*7.,up*6.+phase*13.,aside);
          vec2 right=spin*vec2(turned*side.x,side.z);
          forestRight=normalize(vec3(right.x,0.,right.y)+vec3(1e-5,0.,0.));
          forestFront=normalize(vec3(eye.x,0.,eye.z)+vec3(0.,0.,1e-5));
          vec2 grid=clamp(forestViewCell(d),vec2(0.),vec2(${(across-1).toFixed(1)}-.001)),base=floor(grid),f=grid-base;
          forestCellA=base;forestCellB=base+(f.x>f.y?vec2(1.,0.):vec2(0.,1.));forestCellC=base+1.;
          forestMix=f.x>f.y?vec3(1.-f.x,f.x-f.y,f.y):vec3(1.-f.y,f.y-f.x,f.x);
          // Favour the closest picture, so a crown is not three faint ones.
          forestMix*=forestMix;forestMix/=forestMix.x+forestMix.y+forestMix.z;
          forestA=onView(forestCellA,d,q,form.x);forestB=onView(forestCellB,d,q,form.x);forestC=onView(forestCellC,d,q,form.x);
          forestPage=vec2(mod(float(kind),4.),${views.rows===1?'0.':'floor(float(kind)/4.)'});
          // Normals follow the crown as it is squeezed.
          forestAxisX=turned*vec3(spin[0].x,0.,spin[0].y)*tall/wide;forestAxisZ=vec3(spin[1].x,0.,spin[1].y)*tall/wide;
          vec3 p=q+vec3(0.,.5,0.);
          vec2 foot=spin*vec2(turned*p.x,p.z)*wide+sway*p.y*abs(p.y);
          float sunlit=${world.sunMask?'texture2D(standSun,clamp(.5+vec2(treeRoot.x,-treeRoot.z)/'+(world.forestLightSpan||8000).toFixed(1)+',.001,.999)).r':'1.'};
          vec4 field=landscapeSurvey(landscapeUV(treeRoot.xz));
          sunlit*=clamp((field.a-.35)/.5,.12,1.);
          forestStand=vec4(sunlit,clamp(solarLine.y,0.,1.3),dot(skyline,vec4(.25))*1.5,needle);
          forestSeed=phase;
          float grove=standGrowth(treeRoot.xyz),own=fract(phase*9.81),other=fract(phase*31.7);
          // Neighbours share soil and age. Every tree still differs a little.
          float luma=dot(field.rgb,vec3(.24,.61,.15));
          vec3 regional=clamp((field.rgb+.05)/(luma+.05),vec3(.80),vec3(1.22));
          // Conifers differ far less from tree to tree than hardwoods do.
          forestTint=regional*mix(vec3(1.),mix(vec3(.80,.90,1.02),vec3(1.12,1.07,.88),clamp(.7*grove+.45*(own-.35),0.,1.)),1.-.6*needle)*
            mix(.58+.72*other*other+.22*own,.86+.20*other*other+.08*own,needle);
          ${autumn?`
          if(needle<.5){
            // A species takes a slope together: maple clumps turn red, birch
            // and beech yellow, with a few trees of another kind among them.
            float kindred=.5+1.55*(colony(treeRoot.xz/88.+vec2(5.3,1.9))-.5)+.62*(own-.5);
            vec3 fall=kindred<.20?vec3(.82,.98,.40):kindred<.42?vec3(1.30,.40,.20):kindred<.60?vec3(1.56,.62,.20):
              kindred<.80?vec3(1.48,.92,.24):vec3(1.40,1.10,.30);
            forestTint=-mix(fall,vec3(1.18,.92,.42),.22*grove)*(.66+.50*other);
          }`:''}
          forestTint*=(forestTint.x>0.?forestHue[kind].rgb:vec3(1.))*forestHue[kind].w;
          gl_Position=projectionMatrix*viewMatrix*vec4(treeRoot.xyz+vec3(foot.x,p.y*tall-.12,foot.y),1.);
        }`,
      fragmentShader:`
        uniform sampler2D forestColour,forestSurface,forestShoots;
        varying vec3 forestShootAt,forestRight,forestFront;
        uniform vec3 landscapeSun,landscapeBeam,landscapeSky,landscapeAir;
        varying vec2 forestA,forestB,forestC;
        varying vec3 forestMix,forestTint;varying float forestSeed;
        varying vec4 forestStand;varying vec3 forestAxisX,forestAxisZ;varying float forestVisible,forestRange;varying vec3 forestBough;
        flat varying vec2 forestCellA,forestCellB,forestCellC,forestPage;
        vec2 forestSheet(vec2 cell,vec2 at){
          return (forestPage+(cell+.5+.5*clamp(at,vec2(-.985),vec2(.985)))/${across.toFixed(1)})/vec2(4.,${views.rows}.);
        }
        void main(){
          vec2 a=forestSheet(forestCellA,forestA),b=forestSheet(forestCellB,forestB),c=forestSheet(forestCellC,forestC);
          vec2 ddx=dFdx(forestA)*.5/${across.toFixed(1)}/vec2(4.,${views.rows}.),ddy=dFdy(forestA)*.5/${across.toFixed(1)}/vec2(4.,${views.rows}.);
          vec3 inside=vec3(step(max(abs(forestA.x),abs(forestA.y)),.985),step(max(abs(forestB.x),abs(forestB.y)),.985),
                           step(max(abs(forestC.x),abs(forestC.y)),.985))*forestMix;
          vec4 leaf=textureGrad(forestColour,a,ddx,ddy)*inside.x+textureGrad(forestColour,b,ddx,ddy)*inside.y+textureGrad(forestColour,c,ddx,ddy)*inside.z;
          // Small mips average leaf and gap. Lower the cut to keep the crown's mass.
          float footprint=max(length(dFdx(forestA)),length(dFdy(forestA)))*${(views.tile/2).toFixed(1)};
          float cut=mix(.42,.30,smoothstep(1.,6.,footprint));
          // Leaf clusters fixed in the card, so a fading tree never turns to netting.
          vec3 clump=mat3(.80,.48,-.36,-.60,.64,-.48,0.,.60,.80)*forestBough;
          float hide=fract(sin(dot(floor(clump+.35*sin(clump.yzx*3.1+clump.zxy*1.7)),vec3(12.9898,78.233,37.719)))*4375.85);
          if(leaf.a<.12||forestVisible<hide)discard;
          vec4 body=(textureGrad(forestSurface,a,ddx,ddy)*inside.x+textureGrad(forestSurface,b,ddx,ddy)*inside.y+
                     textureGrad(forestSurface,c,ddx,ddy)*inside.z)/leaf.a;
          vec3 shown=clamp(leaf.rgb/leaf.a,0.,1.);
          // Filtering can put the two atlases out of step at an edge.
          body=min(body,vec4(1.));
          vec2 level=body.xy*2.-1.;
          // A crown is a heap of boughs. The small pictures average them away, so
          // restore them as clumps fixed to this tree: gaps in the outline, and
          // lit shoulders over shaded hollows inside it.
          vec3 spot=vec3(level.x,body.z*2.2,level.y)*mix(vec3(4.6,4.2,4.6),vec3(3.6,9.5,3.6),forestStand.w)+forestSeed*vec3(41.,67.,23.);
          vec3 lump=sin(spot+1.7*sin(spot.zxy*1.31+.7));
          vec3 twig=spot*2.7+lump.yzx*1.4;
          vec3 sprig=sin(twig+1.5*sin(twig.yzx*1.17))*(1.-smoothstep(3.,8.,footprint));
          float heap=.40*(lump.x+lump.y+lump.z)+.26*(sprig.x+sprig.y+sprig.z);
          float rim=1.-smoothstep(.45,.97,leaf.a);
          // No gaps across a conifer's leader, or its tip floats free as crumbs.
          float aerieLeader=forestStand.w*${world.region==='crater'?'.7*smoothstep(.78,.94,body.z)':'smoothstep(.60,.84,body.z)'};
          // Close by, a texel spans several pixels. Draw the twigs it cannot hold,
          // in shade and light and along the edge of the crown.
          float fine=(1.-smoothstep(.65,1.5,footprint))*forestStand.w;
          // Boughs hang away from the stem, so the two flanks slope opposite ways.
          vec2 shootAt=vec2(forestShootAt.x,forestShootAt.y+.22*sqrt(forestShootAt.z*forestShootAt.z+.04));
          vec2 shootX=dFdx(shootAt),shootY=dFdy(shootAt),shoot=vec2(.5);
          if(fine>0.){
            vec4 tile=textureGrad(forestShoots,shootAt,shootX,shootY);
            shoot=forestStand.w>.5?tile.rg:tile.ba;
          }
          float fringe=1.-smoothstep(.55,.98,leaf.a);
          // Whorls of boughs droop away from the stem: lit along the top, deep
          // shade beneath, never evenly spaced.
          float tier=fract(forestShootAt.y*2.4+.9*sqrt(forestShootAt.z*forestShootAt.z+.03)+.55*lump.x+.40*sprig.z);
          float bough=smoothstep(.02,.55,tier)*(1.-smoothstep(.86,1.,tier));
          // Twigs may only eat into the outline. Texels beyond it hold no true
          // colour and would draw a bright rim round every crown.
          float edge=cut*(1.-.55*aerieLeader);
          if(leaf.a<max(edge,edge+rim*.46*clamp(.12-heap,0.,1.)*(1.-aerieLeader)
              +fine*fringe*(.45-shoot.y+.45*(.45-bough))*mix(.62,.30,aerieLeader)))discard;
          vec3 n=normalize(vec3(level.x,sqrt(max(.02,1.-dot(level,level))),level.y));
          n=normalize(forestAxisX*n.x+vec3(0.,n.y,0.)+forestAxisZ*n.z);
          n=normalize(n+.18*lump+.22*sprig);
          // A conifer is a cone: one flank to the sun, the other in its own shade.
          float flank=clamp(forestShootAt.z,-.8,.8);
          n=normalize(n+forestStand.w*.75*(forestRight*flank+forestFront*sqrt(1.-flank*flank)));
          float tallness=body.z,open=max(body.w,.10)*clamp(.92+.40*heap,.35,1.35),needle=forestStand.w;
          vec3 base=pow(shown,vec3(2.2));
          float value=dot(base,vec3(.24,.61,.15));
          float green=smoothstep(0.,.08,body.w);
          // The scans were lit by a warm sky. Living needles reflect about four
          // per cent of green light and broad leaves about seven.
          // Far off, air turns the conifers blue-green. Near, they match the close crowns.
          float aerieNearTone=1.-smoothstep(80.,400.,forestRange);
          vec3 living=mix(vec3(.84,1.12,.38),mix(vec3(.71,1.13,.68),vec3(${maine?'.93,1.12,.50':'1.06,1.10,.56'}),aerieNearTone),needle)*value*mix(.50,.50,needle);
          base=mix(base*.62,mix(base*.50,living,.76)*abs(forestTint),green);
          ${autumn?'if(forestTint.x<0.)base=mix(base,value*1.35*-forestTint,.25+.75*green);':''}
          // Young outer leaves are lighter and yellower than the shaded ones
          // inside the crown.
          base*=mix(vec3(1.),mix(vec3(.84,.93,1.10),vec3(1.13,1.10,1.03),smoothstep(.12,.90,body.w)),green);
          ${world.region==='yellowstone'?`// Lodgepole keeps dead, brown boughs low on the stem.
          base=mix(base,vec3(.34,.20,.105)*(value+.035),needle*(1.-smoothstep(.10,.44,tallness+.10*heap))*.72);`:''}
          base*=mix(1.,(.52+.96*shoot.x)*(.60+.66*bough),fine);
          // Thin edge shoots shade one another; unshaded they ring the crown.
          base*=1.-.7*fine*rim;
          // Near trees meet the close crowns, which are far lighter than a
          // photograph of a whole tree at the same distance.
          ${maine?'':'base*=1.+.40*needle*(1.-smoothstep(80.,320.,forestRange));'}
          // Shade from the neighbours falls below their line across the crown.
          float above=smoothstep(forestStand.y-.10,forestStand.y+.14,tallness);
          float sky=(.12+.88*open)*(.36+.64*(.5+.5*n.y))*mix(1.,smoothstep(-.1,.85,tallness),clamp(forestStand.z,0.,.85));
          float facing=dot(n,landscapeSun);
          float direct=forestStand.x*above*(.04+.96*open*open)*smoothstep(-.08,.96,facing);
          float cloud=1.,gap=0.;
          #ifdef AERIE_CLOUD_SHADE
          cloud=1.-.89*smoothstep(0.,.64,AERIE_CLOUD_SHADE);gap=smoothstep(0.,.45,-AERIE_CLOUD_SHADE);
          #endif
          vec3 beam=landscapeBeam*cloud*(1.+vec3(.95,.72,.45)*gap);
          vec3 lit=base*(landscapeSky*sky*1.15+beam*direct*1.30);
          lit+=base*landscapeSky*.05;
          ${world.region==='alaska'?`// Sitka spruce and hemlock in daylight are blue green with one flank lit
          // and hanging tiers, not black cut outs.
          {
            float flankLit=smoothstep(-.30,.70,dot(n,normalize(vec3(landscapeSun.x,.30,landscapeSun.z))));
            // Looking toward the sun, the flank on its side still catches it.
            float toRight=dot(forestRight,landscapeSun)<0.?-1.:1.;
            float sideLit=smoothstep(-.20,.45,clamp(forestShootAt.z,-.8,.8)*toRight+.16*lump.x+.10*sprig.z);
            float lightSide=max(flankLit,sideLit*.9);
            float spray=clamp(.5+.55*sprig.x+.25*lump.y,0.,1.)*(1.-smoothstep(5.,11.,footprint))+.5*smoothstep(5.,11.,footprint);
            float tierSeen=mix(bough,.55,smoothstep(3.,7.,footprint));
            float hang=(.22+1.30*tierSeen)*(.45+1.10*spray);
            float crownOpen=.60+.40*smoothstep(.15,.75,open);
            lit*=1.+needle*(hang-1.)*.6;
            // Far off, air and the crowded crowns take most of the contrast.
            lit+=needle*(1.-.40*smoothstep(350.,1300.,forestRange))*crownOpen*hang*(vec3(.016,.036,.034)+vec3(.105,.165,.055)*lightSide*(.60+.40*forestStand.x)
              *mix(.70,1.20,smoothstep(.2,.95,tallness)));
          }`:''}
          // Low sun comes through the thin outer shoots, seen only against it.
          lit+=base*beam*needle*aerieNearTone*forestStand.x*.45*open*smoothstep(.15,-.75,facing)*
            smoothstep(0.,.8,-dot(forestFront,landscapeSun));
          lit=mix(lit,landscapeAir,${world.region==='surry'?'0.':'.47*(1.-exp(-forestRange*.000071))'});
          gl_FragColor=vec4(lit,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`});
  }
  return {bake,geometry,material};
})();
