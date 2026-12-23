// Physical terminal branches for the closest regional trees. All coordinates are
// in the source mesh's packed frame (22,000 units per tree height).
(() => {
  const tileSize = 1024, tileInset = 68, usableTile = 888;
  const bareBrush = new Set(['Mormon tea', 'Blackbrush', 'Sand sagebrush', 'Coastal dwarf heath']);
  const up = [0, 1, 0];
  const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
  const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const unit = a => scale(a, 1/Math.max(.0001, Math.hypot(...a)));

  // The source compiler stores three points across each spray at each bend.
  // Preserve its measured attachment, orientation, length and specimen-specific UVs.
  function findShoots(geom) {
    const pos = geom.attributes.position.array, uv = geom.attributes.uv.array, slot = geom.attributes.surface.array;
    const shoots = [];
    for (let a = 0; a + 5 < slot.length; a++) {
      if (slot[a] !== 2 || uv[a*2] % tileSize !== tileInset ||
          uv[a*2] !== uv[(a+2)*2] || uv[a*2+1] <= uv[(a+2)*2+1]) continue;
      let tip = a+3;
      while (tip+5 < slot.length && slot[tip+3] === 2 && uv[(tip+3)*2] > uv[tip*2] &&
             (uv[tip*2] >> 10) === (uv[(tip+3)*2] >> 10)) tip += 3;
      if (uv[tip*2] % tileSize !== tileInset + usableTile) continue;
      const rootIndex = a+1, tipIndex = tip+1;
      const length = Math.hypot(pos[tipIndex*3]-pos[rootIndex*3], pos[tipIndex*3+1]-pos[rootIndex*3+1], pos[tipIndex*3+2]-pos[rootIndex*3+2]);
      if (length >= 250 && pos[rootIndex*3+1] > 1100) shoots.push({rootIndex, tipIndex, length, first:a, last:tip+2});
      a = tip+2;
    }
    return shoots;
  }

  // These specimens have a higher-resolution photograph of the matching
  // species already resident for the Maine shore. Other species retain their
  // own authored regional bough and terminal atlas.
  function maineShootTiles(meta, cell, family) {
    if(meta.region !== 'moosehead') return null;
    if(family === 'fir') return [8,10];
    if(family === 'spruce') return [9,11];
    if(family === 'cedar') return [0,1,2,3];
    if(meta.species === 'Paper birch' || meta.id === 'moosehead-mature' && cell === 13) return [12];
    return null;
  }

  // Several conifer forms were built with the bole stopping metres above the
  // ground on a ring of thin stilts. Carry one of those tubes straight down as
  // the foot of the bole, flared a little, and fold the others away.
  function groundBole(geom){
    const pos=geom.attributes.position.array,surface=geom.attributes.surface.array,index=geom.index.array;
    const parent=Int32Array.from({length:surface.length},(_,i)=>i);
    const find=a=>{while(parent[a]!==a)a=parent[a]=parent[parent[a]];return a;};
    for(let i=0;i<index.length;i+=3){
      parent[find(index[i+1])]=find(index[i]);parent[find(index[i+2])]=find(index[i]);
    }
    const parts=new Map();
    for(let i=0;i<surface.length;i++){
      if(surface[i]!==3)continue;
      const root=find(i);let part=parts.get(root);
      if(!part)parts.set(root,part={ids:[],low:Infinity,high:-Infinity});
      part.ids.push(i);part.low=Math.min(part.low,pos[3*i+1]);part.high=Math.max(part.high,pos[3*i+1]);
    }
    const list=[...parts.values()];
    if(list.some(p=>p.low<500&&p.high>9000))return false;
    const bole=list.filter(p=>p.high>16000&&p.low<7000).sort((a,b)=>a.low-b.low)[0];
    const stilts=list.filter(p=>p.low<500&&p.high<7500&&bole&&p.high>bole.low-900);
    if(!bole||!stilts.length)return false;
    // Centre and radius of the vertices of a tube near one of its ends.
    const ring=(part,y)=>{
      const ids=part.ids.filter(i=>Math.abs(pos[3*i+1]-y)<330);
      const x=ids.reduce((t,i)=>t+pos[3*i],0)/ids.length,z=ids.reduce((t,i)=>t+pos[3*i+2],0)/ids.length;
      return {x,z,r:Math.max(1,...ids.map(i=>Math.hypot(pos[3*i]-x,pos[3*i+2]-z)))};
    };
    const stem=ring(bole,bole.low),leg=stilts[0],foot=ring(leg,leg.low),head=ring(leg,leg.high);
    const rise=Math.max(1,leg.high-leg.low);
    const moved=leg.ids.map(i=>{
      const t=(pos[3*i+1]-leg.low)/rise;
      const dx=pos[3*i]-(foot.x+(head.x-foot.x)*t),dz=pos[3*i+2]-(foot.z+(head.z-foot.z)*t),d=Math.hypot(dx,dz);
      const radius=d<1?0:stem.r*(1.45-.42*Math.min(1,t*1.6));
      return [i,stem.x+dx/Math.max(1,d)*radius,pos[3*i+1],stem.z+dz/Math.max(1,d)*radius];
    });
    for(const [i,x,y,z] of moved){
      pos[3*i]=Math.round(x);pos[3*i+2]=Math.round(z);
      // The head of the new foot overlaps the bole, with no gap at the joint.
      pos[3*i+1]=y>leg.high-200?Math.max(y,bole.low+200):y;
    }
    for(const other of stilts.slice(1))for(const i of other.ids){
      pos[3*i]=Math.round(stem.x);pos[3*i+1]=Math.round(bole.low);pos[3*i+2]=Math.round(stem.z);
    }
    return true;
  }

  // The leader is the run of bark rings at the head of every mesh: eight, six
  // or four sides and a seam, climbing until the bark tile runs out.
  function trunkRings(geom){
    const pos=geom.attributes.position.array,uv=geom.attributes.uv.array,surface=geom.attributes.surface.array;
    const rings=[],last=tileInset+usableTile;
    let size=1;
    while(size<surface.length&&uv[2*(size-1)]%tileSize!==last)size++;
    for(let i=0;i+size<=surface.length;i+=size){
      if(surface[i]!==3||uv[2*i]%tileSize!==tileInset||uv[2*(i+size-1)]%tileSize!==last)break;
      const c=[0,0,0];
      for(let k=0;k<size-1;k++)for(let j=0;j<3;j++)c[j]+=pos[(i+k)*3+j]/(size-1);
      rings.push({from:i,size,c});
      if(uv[2*i+1]%tileSize===last)break;
    }
    return rings;
  }

  function alongStem(rows,y){
    let i=1;
    while(i<rows.length-1&&rows[i][0]<y)i++;
    const a=rows[i-1],b=rows[i],t=Math.max(0,Math.min(1,(y-a[0])/Math.max(1e-6,b[0]-a[0])));
    return [a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
  }
  const packed=v=>Math.max(-32767,Math.min(32767,Math.round(v)));

  // Several leaders wander by a fifth of the tree's height, and some rise well
  // clear of the root. Slide each level back under a gently leaning axis over
  // the root, boughs and all, and give thin boles girth.
  function straighten(geom,girth=1){
    const rings=trunkRings(geom);
    if(rings.length<4)return false;
    const pos=geom.attributes.position.array,base=rings[0].c,top=rings[rings.length-1].c;
    const rise=Math.max(1,top[1]-base[1]),lean=Math.hypot(top[0]-base[0],top[2]-base[2]);
    const kept=Math.min(1,600/Math.max(1,lean));
    const near=Math.min(1,300/Math.max(1,Math.hypot(base[0],base[2]))),footX=base[0]*near,footZ=base[2]*near;
    const shift=rings.map(({c})=>{const t=(c[1]-base[1])/rise;
      return [c[1],footX+(top[0]-base[0])*kept*t-c[0],footZ+(top[2]-base[2])*kept*t-c[2]];});
    // A bole that starts high keeps its foot on the root and leans into line.
    const path=base[1]>600?[[0,0,0],...shift]:shift;
    for(let i=0;i<pos.length;i+=3){
      const [dx,dz]=alongStem(path,pos[i+1]);
      pos[i]=packed(pos[i]+dx);pos[i+2]=packed(pos[i+2]+dz);
    }
    rings.forEach(({from,size,c},n)=>{
      const x=c[0]+shift[n][1],z=c[2]+shift[n][2];
      let r=0;for(let k=from;k<from+size-1;k++)r+=Math.hypot(pos[3*k]-x,pos[3*k+2]-z)/(size-1);
      // Only the bole is filled out; a thickened leader reads as a bare black pole.
      const t=Math.max(0,Math.min(1,(c[1]-base[1])/rise));
      const least=360*girth*(1-.85*t)*Math.max(0,Math.min(1,(.75-t)*4));
      if(r<1||r>=least)return;
      for(let k=from;k<from+size;k++){
        pos[3*k]=packed(x+(pos[3*k]-x)*least/r);pos[3*k+2]=packed(z+(pos[3*k+2]-z)*least/r);
      }
    });
    return true;
  }

  // The shared hardwood grew on an S-bent, burled trunk of stacked tubes.
  // Follow them to mid crown and lay that wood straight up over the root, at
  // every detail. Exactly on the axis, because the woods widen each height by a
  // different amount and would turn any offset back into a kink.
  function unbend(records){
    const near=records.find(r=>r.l===0);
    if(!near)return false;
    const pos=near.geometry.attributes.position.array,surface=near.geometry.attributes.surface.array;
    const index=near.geometry.index.array,parent=Int32Array.from({length:surface.length},(_,i)=>i);
    const find=a=>{while(parent[a]!==a)a=parent[a]=parent[parent[a]];return a;};
    for(let i=0;i<index.length;i+=3){
      parent[find(index[i+1])]=find(index[i]);parent[find(index[i+2])]=find(index[i]);
    }
    const parts=new Map();
    for(let i=0;i<surface.length;i++){
      if(surface[i]%2!==1)continue;
      const root=find(i),y=pos[3*i+1];
      let part=parts.get(root);
      if(!part)parts.set(root,part={ids:[],lo:y,hi:y});
      part.ids.push(i);part.lo=Math.min(part.lo,y);part.hi=Math.max(part.hi,y);
    }
    const middle=(ids,y,reach)=>{
      let x=0,z=0,n=0;
      for(const i of ids)if(Math.abs(pos[3*i+1]-y)<=reach){x+=pos[3*i];z+=pos[3*i+2];n++;}
      return n?[x/n,z/n]:null;
    };
    const long=[...parts.values()].filter(part=>part.hi-part.lo>.18);
    let last=long.filter(part=>part.lo<.03).sort((a,b)=>(b.hi-b.lo)-(a.hi-a.lo))[0];
    const stem=[];
    while(last){
      stem.push(...last.ids);
      const head=middle(last.ids,last.hi,.02),end=last.hi;
      let best=null,gap=.05;
      for(const part of long){
        if(Math.abs(part.lo-end)>.06||part.hi<=end+.05)continue;
        const foot=middle(part.ids,part.lo,.02),d=Math.hypot(foot[0]-head[0],foot[1]-head[1]);
        if(d<gap){gap=d;best=part;}
      }
      last=end<.5?best:null;
    }
    if(stem.length<20)return false;
    // Centre of the stem at even heights, taken midway across it (ring vertices
    // repeat unevenly, so their mean drifts), then smoothed past the tube joints.
    let low=Infinity,high=-Infinity;
    for(const i of stem){low=Math.min(low,pos[3*i+1]);high=Math.max(high,pos[3*i+1]);}
    let rows=[];
    for(let y=low+.01;y<high;y+=.015){
      let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
      for(const i of stem){
        if(Math.abs(pos[3*i+1]-y)>.022)continue;
        x0=Math.min(x0,pos[3*i]);x1=Math.max(x1,pos[3*i]);z0=Math.min(z0,pos[3*i+2]);z1=Math.max(z1,pos[3*i+2]);
      }
      if(x0<=x1)rows.push([y,(x0+x1)/2,(z0+z1)/2]);
    }
    if(rows.length<8)return false;
    for(let pass=0;pass<3;pass++)rows=rows.map((row,i)=>{
      const under=rows[i-1]||row,over=rows[i+1]||row;
      return [row[0],(under[1]+2*row[1]+over[1])/4,(under[2]+2*row[2]+over[2])/4];
    });
    // Radius of the bole at each height, eased into a plain taper.
    let girths=rows.map(([y,x,z])=>{
      const around=[];
      for(const i of stem)if(Math.abs(pos[3*i+1]-y)<=.022)around.push(Math.hypot(pos[3*i]-x,pos[3*i+2]-z));
      around.sort((a,b)=>a-b);
      return around.length?around[around.length>>1]:.01;
    });
    for(let pass=0;pass<12;pass++)girths=girths.map((r,i)=>((girths[i-1]??r)+2*r+(girths[i+1]??r))/4);
    for(let i=1;i<girths.length;i++)girths[i]=Math.min(girths[i],girths[i-1]);
    const taper=rows.map((row,i)=>[row[0],girths[i],0]);
    for(const {geometry} of records){
      const p=geometry.attributes.position.array,wood=geometry.attributes.surface.array;
      for(let i=0;i<wood.length;i++){
        if(wood[i]%2!==1)continue;
        const y=p[3*i+1],[x,z]=alongStem(rows,y),[r]=alongStem(taper,y);
        const dx=p[3*i]-x,dz=p[3*i+2]-z,d=Math.hypot(dx,dz);
        // Wood on the old stem moves with it; limb tips stay among their leaves.
        const hold=Math.max(0,Math.min(1,1-(d-.04)/.14));
        const trim=d>0&&d<3*r&&y<=high?Math.min(1,r*1.06/d):1;
        p[3*i]=x+dx*trim-x*hold;p[3*i+2]=z+dz*trim-z*hold;
      }
    }
    return true;
  }

  // Alder is a clump of leaning stems under a broken top, not a block of leaf:
  // draw every card in, throw some out and some down, and open the ground layer.
  function ragged(geom){
    const pos=geom.attributes.position.array,surface=geom.attributes.surface.array,index=geom.index.array;
    const parent=Int32Array.from({length:surface.length},(_,i)=>i);
    const find=a=>{while(parent[a]!==a)a=parent[a]=parent[parent[a]];return a;};
    for(let i=0;i<index.length;i+=3){
      parent[find(index[i+1])]=find(index[i]);parent[find(index[i+2])]=find(index[i]);
    }
    const cards=new Map(),gone=new Set();
    for(let i=0;i<surface.length;i++){
      if(surface[i]===3)continue;
      const k=find(i);let ids=cards.get(k);if(!ids)cards.set(k,ids=[]);
      ids.push(i);
    }
    for(const [k,ids] of cards){
      const c=[0,0,0];
      for(const i of ids)for(let j=0;j<3;j++)c[j]+=pos[3*i+j]/ids.length;
      // Hashed on place, so the three detail levels break in much the same way.
      const roll=n=>{const v=Math.sin((Math.round(c[0]/2400)*12.99+Math.round(c[1]/2400)*78.23+
        Math.round(c[2]/2400)*37.72)*n)*43758.5;return v-Math.floor(v);};
      if(c[1]<4400&&roll(1.7)<.6){gone.add(k);continue;}
      const out=.7+.6*roll(2.3),lift=.8+.34*roll(3.1),size=.66+.22*roll(4.9);
      const to=[c[0]*out,c[1]*lift,c[2]*out];
      for(const i of ids)for(let j=0;j<3;j++)pos[3*i+j]=packed(to[j]+(pos[3*i+j]-c[j])*size);
    }
    const kept=[];
    for(let i=0;i<index.length;i+=3)if(!gone.has(find(index[i])))kept.push(index[i],index[i+1],index[i+2]);
    geom.setIndex(new geom.index.constructor(new index.constructor(kept),1));
  }

  // The first run of wood is the bole. The limbs after it end far outside the
  // needles, so their triangles go, with any spray that only they held up.
  function stripLimbs(records){
    for(const {geometry} of records){
      const surface=geometry.attributes.surface.array,pos=geometry.attributes.position.array;
      const index=geometry.index.array,parent=Int32Array.from({length:surface.length},(_,i)=>i),kept=[];
      const find=a=>{while(parent[a]!==a)a=parent[a]=parent[parent[a]];return a;};
      for(let i=0;i<index.length;i+=3){
        parent[find(index[i+1])]=find(index[i]);parent[find(index[i+2])]=find(index[i]);
      }
      const low=new Map(),inner=new Map(),bole=find(0);
      // The bole leans, so reach is measured from it and not from the root's axis.
      const levels=Array.from({length:32},()=>[0,0,0,0]);
      for(let i=0;i<surface.length;i++){
        if(find(i)!==bole)continue;
        const sum=levels[Math.max(0,Math.min(31,Math.floor(pos[3*i+1]*32)))];
        sum[0]+=pos[3*i+1];sum[1]+=pos[3*i];sum[2]+=pos[3*i+2];sum[3]++;
      }
      const stem=levels.filter(sum=>sum[3]).map(([y,x,z,n])=>[y/n,x/n,z/n]);
      for(let i=0;i<surface.length;i++){
        const k=find(i),y=pos[3*i+1],[x,z]=alongStem(stem,y);
        low.set(k,Math.min(low.get(k)??Infinity,y));
        inner.set(k,Math.min(inner.get(k)??Infinity,Math.hypot(pos[3*i]-x,pos[3*i+2]-z)));
      }
      for(let i=0;i<index.length;i+=3){
        const a=index[i],k=find(a);
        if(k!==bole&&(surface[a]===3?low.get(k)>.03:inner.get(k)>.23))continue;
        kept.push(a,index[i+1],index[i+2]);
      }
      geometry.setIndex(new geometry.index.constructor(new index.constructor(kept),1));
    }
  }

  // Width of the foliage about the leader at sixteen heights, outliers ignored.
  function crownEnvelope(geom,rings){
    const pos=geom.attributes.position.array,surface=geom.attributes.surface.array;
    const stem=rings.map(({c})=>[c[1],c[0],c[2]]),counts=new Uint32Array(16*128),totals=new Uint32Array(16);
    for(let i=0;i<surface.length;i++){
      if(surface[i]===3)continue;
      const y=pos[3*i+1],[x,z]=alongStem(stem,y),band=Math.max(0,Math.min(15,Math.floor(y/1375)));
      const dx=pos[3*i]-x,dz=pos[3*i+2]-z;
      counts[band*128+Math.min(127,Math.sqrt(dx*dx+dz*dz)/160|0)]++;totals[band]++;
    }
    const wide=Array.from(totals,(total,band)=>{
      if(!total)return 0;
      let bin=0;for(let seen=counts[band*128];bin<127&&seen<total*.8;seen+=counts[band*128+ ++bin]);
      return (bin+.5)*160;
    });
    const even=wide.map((w,i)=>Math.max(660,(w*2+(wide[i-1]??w)+(wide[i+1]??w))/4));
    return {stem,at(y){
      const f=Math.max(0,Math.min(15,y/1375-.5)),i=Math.floor(f);
      return even[i]+(even[Math.min(15,i+1)]-even[i])*(f-i);
    }};
  }

  // A conifer's old limbs are heavy bare rods that reach past the needles and
  // read as antlers. Keep the leader and its foot, drop the rest, and draw in
  // the sprays that stray far outside the crown. A hardwood keeps its limbs,
  // drawn to less than half their girth.
  function shedLimbs(geom,broad){
    const rings=trunkRings(geom);
    if(rings.length<4)return false;
    const pos=geom.attributes.position.array,surface=geom.attributes.surface.array,index=geom.index.array;
    const lead=rings[rings.length-1].from+rings[0].size;
    const parent=Int32Array.from({length:surface.length},(_,i)=>i);
    const find=a=>{while(parent[a]!==a)a=parent[a]=parent[parent[a]];return a;};
    for(let i=0;i<index.length;i+=3){
      parent[find(index[i+1])]=find(index[i]);parent[find(index[i+2])]=find(index[i]);
    }
    const low=new Int16Array(surface.length).fill(32767);
    for(let i=0;i<surface.length;i++){const root=find(i);if(pos[3*i+1]<low[root])low[root]=pos[3*i+1];}
    const limb=i=>surface[i]===3&&i>=lead&&low[find(i)]>=500;
    if(broad){
      const uv=geom.attributes.uv.array;
      // Each ring of a bark tube crosses the bark tile once, edge to edge.
      for(let i=lead,from=lead;i<surface.length;i++){
        const u=uv[2*i]%tileSize;
        if(u===tileInset)from=i;
        if(u!==tileInset+usableTile||i-from<3||!limb(from)||!limb(i))continue;
        const c=[0,0,0];
        for(let k=from;k<i;k++)for(let j=0;j<3;j++)c[j]+=pos[3*k+j]/(i-from);
        for(let k=from;k<=i;k++)for(let j=0;j<3;j++)pos[3*k+j]=packed(c[j]+(pos[3*k+j]-c[j])*.42);
        from=i+1;
      }
      return true;
    }
    const kept=[];
    for(let i=0;i<index.length;i+=3){
      const a=index[i],b=index[i+1],c=index[i+2];
      if(!(limb(a)&&limb(b)&&limb(c)))kept.push(a,b,c);
    }
    geom.setIndex(new geom.index.constructor(new index.constructor(kept),1));
    const crown=crownEnvelope(geom,rings);
    for(let i=0;i<surface.length;i++){
      if(surface[i]===3)continue;
      const y=pos[3*i+1],[x,z]=alongStem(crown.stem,y),dx=pos[3*i]-x,dz=pos[3*i+2]-z,r=Math.sqrt(dx*dx+dz*dz);
      const edge=crown.at(y)*1.3;
      if(r<=edge)continue;
      const pull=(edge+(r-edge)*.4)/r;
      pos[3*i]=packed(x+dx*pull);pos[3*i+2]=packed(z+dz*pull);
    }
    return true;
  }

  // A fifth of the old cards carry the atlas's single leaf or single terminal
  // shoot, stretched over one to two metres. Point them at the bough photograph
  // beside it: the same triangles then show leaves several times smaller.
  function boughCards(geom){
    const uv=geom.attributes.uv.array,surface=geom.attributes.surface.array;
    if(!(uv instanceof Uint16Array)){console.warn('Close tree cards: atlas coordinates are not packed');return;}
    for(let i=0;i<surface.length;i++)
      if(surface[i]===2&&(uv[2*i]>>10)%2===1&&(uv[2*i+1]>>10)%2===1)uv[2*i+1]-=tileSize;
  }

  function enrich(record, meta, cell) {
    const geom = record.geometry, src = geom.attributes;
    const candidates = findShoots(geom);
    if (!candidates.length) return;
    const family = meta.families?.[cell] || meta.family;
    const broad = family === 'broad' || family === 'brush' && !bareBrush.has(meta.species);
    const cedar = family === 'cedar', pine = family === 'pine', droop = family === 'hemlock' || family === 'podocarp';
    const count = Math.min(candidates.length, family === 'brush' ? 54 : 88);
    const formName=meta.cells?.[cell]||'';
    const damaged=/dead|snag|fallen|downed|bare top|broken|shattered|skeleton|sparse|suppressed|stripped|windthrow|stump/i.test(formName);
    const scaffold=family!=='brush' && !damaged;
    const needleFamily = !damaged && ['fir','hemlock','spruce','pine','larch'].includes(family) ? family : null;
    const species=meta.id==='moosehead-mature'?formName:meta.species;
    const leafFamily=!damaged&&family==='broad' ? (/sugar maple/i.test(species)?'sugar-maple':/maple/i.test(species)?'maple':/birch/i.test(species)?'birch':null) : null;
    const fineSites=[];
    function terminalSite(origin,axis){
      fineSites.push(...origin.map(Math.round),...axis.map(x=>Math.round(x*8192)));
    }
    const liveBalsam=scaffold && family==='fir' && meta.region==='moosehead';
    const oldCount = src.position.count, idxCount = geom.index.count;
    const attributes = {}, maxPerShoot = broad ? 51 : 61;
    for (const key of ['position','normal','uv','surface']) {
      const attr = src[key], data = new attr.array.constructor((oldCount+maxPerShoot*count+(scaffold?(broad?8500:15500):0))*attr.itemSize);
      data.set(attr.array);
      attributes[key] = data;
    }
    const indexType = oldCount + maxPerShoot*count + (scaffold?(broad?8500:15500):0) > 65535 ? Uint32Array : Uint16Array;
    let indices = new indexType(idxCount + (broad ? 126 : 150)*count+(scaffold?(broad?25000:44500):0));
    indices.set(geom.index.array);
    const col = cell % 4 * 2, row = Math.floor(cell/4)*2;
    let v = oldCount, ix = idxCount, blades = 0, limbs = 0, photoBoughs = 0, scaffoldBranches=0, scaffoldSprays=0;
    const shootTiles=maineShootTiles(meta,cell,family);
    if(shootTiles){
      for(let i=0;i<candidates.length;i++){
        const bough=candidates[i], hash=Math.imul(i+1,2654435761)>>>0;
        // Keep part of the fuller interior sprays. Open, terminated boughs in
        // the outer tiers visibly separate overlapping radial branches.
        const highBalsam=liveBalsam && attributes.position[bough.rootIndex*3+1]>14700;
        if(hash%11 >= (highBalsam?10:6) || bough.length<440 || (src.uv.array[bough.rootIndex*2+1]>>10)%2===1) continue;
        const tile=shootTiles[(hash>>>11)%shootTiles.length];
        attributes.surface.fill(4+2*tile,bough.first,bough.last+1);
        photoBoughs++;
      }
    }
    let pos = attributes.position;
    // Thin over-wide old sheets around their centerline, especially at the
    // tip. The new branch hierarchy supplies coverage in different planes.
    if(scaffold){
      for(const bough of candidates){
        if(bough.length<810)continue;
        for(let a=bough.first;a<=bough.last;a+=3){
          const t=(a-bough.first)/Math.max(3,bough.last-bough.first-2);
          const largeMaple=broad && bough.length>1650 && pos[(a+1)*3+1]>12500;
          const retain=(largeMaple?.70:broad?.79:.91)-t*(broad?.24:.15);
          const mid=(a+1)*3,left=a*3,right=(a+2)*3;
          const span=Math.hypot(pos[right]-pos[left],pos[right+1]-pos[left+1],pos[right+2]-pos[left+2]);
          // Moosehead's close left bank fly-through exposed stand-in leaf
          // sheets covering much of the screen. Only collapse broad portions
          // that exceed physical spray width; rooted silhouettes, the fine
          // shoots and the packed far crown remain unchanged.
          // Needle boughs keep their width: squeezed, they hang as threads.
          const broadSheet=meta.region==='moosehead'&&broad&&span>820&&bough.length>1000;
          const cap=800;
          const tapered=cap*(1-.44*t);
          const keep=broadSheet?Math.min(retain,tapered/span):retain;
          const fold=broadSheet?Math.min(320,span*.18)*Math.sin(Math.PI*t)*(.56+.44*Math.sin(bough.rootIndex*.37)):0;
          for(const edge of [a,a+2])for(let j=0;j<3;j++){
            const center=pos[mid+j];
            pos[edge*3+j]=Math.round(center+(pos[edge*3+j]-center)*keep+(j===1?fold:0));
          }
        }
      }
    }
    const point = i => [pos[i*3],pos[i*3+1],pos[i*3+2]];
    function vertex(p,n,u,w,wood) {
      if(v*3>=pos.length){
        const capacity=Math.max(v+16,Math.ceil(v*1.35));
        for(const key of Object.keys(attributes)){
          const buffer=attributes[key],grown=new buffer.constructor(capacity*src[key].itemSize);
          grown.set(buffer);attributes[key]=grown;
        }
        pos=attributes.position;
      }
      const i = v++;
      for(let k=0;k<3;k++) {
        pos[3*i+k] = Math.max(-32767, Math.min(32767, Math.round(p[k])));
        attributes.normal[3*i+k] = Math.round(n[k]*127);
      }
      // The lower left tile contains this tree's bark, lower right an isolated
      // leaf or terminal needle shoot. Both come from its original source atlas.
      attributes.uv[2*i] = (col+(wood?0:1))*tileSize + tileInset + Math.round(u*usableTile);
      attributes.uv[2*i+1] = (row+1)*tileSize + tileInset + Math.round(w*usableTile);
      attributes.surface[i] = wood ? 3 : 2;
      return i;
    }
    function triangle(a,b,c) {
      // Short twig tips can collapse to one point when quantized. Check the
      // packed result so a grazing flyby cannot light a zero-area sliver.
      const ax=pos[b*3]-pos[a*3], ay=pos[b*3+1]-pos[a*3+1], az=pos[b*3+2]-pos[a*3+2];
      const bx=pos[c*3]-pos[a*3], by=pos[c*3+1]-pos[a*3+1], bz=pos[c*3+2]-pos[a*3+2];
      const x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx;
      if(x===0&&y===0&&z===0)return;
      const n=attributes.normal;
      if(x*n[3*a]+y*n[3*a+1]+z*n[3*a+2]<0){const swap=b;b=c;c=swap;}
      if(ix+3>indices.length || (v>65535 && indices.BYTES_PER_ELEMENT===2)){
        const Index=v>65535?Uint32Array:indices.constructor;
        const size=ix+3>indices.length?Math.ceil((ix+3)*1.35):indices.length;
        const grown=new Index(size);grown.set(indices);indices=grown;
      }
      indices[ix++]=a; indices[ix++]=b; indices[ix++]=c;
    }
    function twig(start, end, radius, endRadius=radius*.28, sides=3) {
      const dir = unit(add(end,start,-1)), side = unit(cross(dir,Math.abs(dir[1])>.92?[1,0,0]:up)), face = cross(side,dir);
      const base = v;
      for (let j=0;j<sides;j++) {
        const t=j*2*Math.PI/sides, normal=add(scale(side,Math.cos(t)),face,Math.sin(t));
        vertex(add(start,normal,radius),normal,j/sides,.15,true);
        vertex(add(end,normal,endRadius),normal,j/sides,.72,true);
      }
      for(let j=0;j<sides;j++) {
        const a=base+j*2,b=base+(j+1)%sides*2;
        triangle(a,a+1,b); triangle(a+1,b+1,b);
      }
      limbs++;
    }
    function blade(start, direction, normal, length, width, curl) {
      // A raised midrib, a twisted shoulder and a recurved tip produce real
      // silhouette and parallax along and beneath a branch. Folded normals
      // follow the two sides; the photo defines the species-specific fringe.
      const d=unit(direction), span=unit(cross(d,normal)), n=unit(cross(span,d));
      const root=vertex(start,n,0,.5,false);
      const center=add(add(start,d,length*.47),n,length*curl);
      const left=vertex(add(add(center,span,-width),n,-width*.25),unit(add(n,span,-.38)),.47,0,false);
      const ridge=vertex(center,n,.47,.5,false);
      const right=vertex(add(add(center,span,width),n,-width*.48),unit(add(n,span,.55)),.47,1,false);
      const tip=vertex(add(add(start,d,length),n,-length*curl*.45),n,1,.5,false);
      triangle(root,ridge,left); triangle(root,right,ridge);
      triangle(left,ridge,tip); triangle(ridge,right,tip);
      blades++;
    }
    // Each curved spray has its own exposed base, lifted center rib, sloped
    // sides, and twisted free end. Adjacent laterals never share a plane.
    function spray(start, direction, sky, length, breadth, sourceTile, roll) {
      const d=unit(direction), lateral=unit(cross(d,sky)), n=unit(cross(lateral,d));
      const first=v;
      if(needleFamily && length>125 && (liveBalsam ? sourceTile>=16 : scaffoldSprays%2===0)){
        // Attach a young terminal slightly before the end of the same parent
        // shoot. Store only six signed shorts per site, shared by every tree
        // using this specimen. Geometry for the fine needles is instanced.
        const tip=add(start,d,length*(.71+.08*Math.sin(scaffoldSprays*.73)));
        terminalSite(tip,d);
      }
      for(let rowIndex=0;rowIndex<3;rowIndex++){
        const t=rowIndex*.5, arch=Math.sin(t*Math.PI);
        const center=add(add(start,d,t*length),n,length*.065*arch);
        const twist=roll*(.25+t), w=breadth*(.78+.22*arch);
        for(let j=-1;j<=1;j++){
          const p=add(add(center,lateral,w*j),n,w*(twist*j-.32*Math.abs(j)));
          const normal=unit(add(n,lateral,.40*j-twist));
          const i=vertex(p,normal,t,(j+1)*.5,false);
          // Use each regional form's own branch crop, or a matched Maine photo.
          attributes.uv[i*2]=((col+(sourceTile<0?(first%2):0))*tileSize)+tileInset+Math.round(usableTile*t);
          attributes.uv[i*2+1]=row*tileSize+tileInset+Math.round(usableTile*(j+1)*.5);
          attributes.surface[i]=sourceTile<0?2:4+2*sourceTile;
        }
      }
      for(let a=0;a<2;a++)for(let j=0;j<2;j++){
        const i=first+a*3+j;
        triangle(i,i+3,i+1);triangle(i+1,i+3,i+4);
      }
      scaffoldSprays++;
    }
    // Follow the actual woody bole from the decoded mesh, including its lean;
    // its duplicated UV seam identifies the end of each eight-sided ring.
    function trunkPath(){
      const rings=[];
      const uv=src.uv.array;
      for(let i=0;i+8<src.surface.count;i+=9){
        if(src.surface.array[i]!==3 || uv[2*i]%tileSize!==tileInset ||
           uv[2*(i+8)]%tileSize!==tileInset+usableTile)break;
        const center=[0,0,0];
        for(let k=0;k<8;k++)for(let j=0;j<3;j++)center[j]+=pos[(i+k)*3+j]/8;
        rings.push(center);
        if(uv[2*i+1]%tileSize===tileInset+usableTile)break;
      }
      return rings.sort((a,b)=>a[1]-b[1]);
    }
    function stemAt(rings,y){
      let high=1;
      while(high<rings.length-1 && rings[high][1]<y)high++;
      const a=rings[high-1],b=rings[high];
      return add(a,add(b,a,-1),Math.max(0,Math.min(1,(y-a[1])/Math.max(1,b[1]-a[1]))));
    }

    let seed = (Math.imul(cell+1,0x9e3779b1) ^ candidates.length)>>>0;
    const random = () => ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    for(let k=0;k<count;k++) {
      // Stratified sampling keeps the detail on separate tiers of the crown.
      const shoot=candidates[Math.floor((k+.18+.64*random())*candidates.length/count)];
      const root=point(shoot.rootIndex),tip=point(shoot.tipIndex);
      const axis=unit(add(tip,root,-1)), span=unit(add(point(shoot.rootIndex+1),point(shoot.rootIndex-1),-1));
      let normal=unit(cross(span,axis)); if(normal[1]<0) normal=scale(normal,-1);
      const len=shoot.length;
      const attach=add(add(root,axis,len*(.43+.13*random())),normal,len*.014);
      // Lift terminal forks clear of the parent spray. Their shadows and side
      // profiles remain visible when the parent surface is seen edge-on.
      const hand=random()<.5?-1:1;
      const outgoing=unit(add(add(axis,span,hand*(.38+random()*.35)),normal,(droop?-.28:.22)+random()*.28));
      const stemLen = Math.min(len*(broad?.48:.53), broad?880:1250);
      const stemEnd=add(attach,outgoing,stemLen);
      twig(attach,stemEnd,Math.min(17,Math.max(2.2,stemLen*.016)));
      const bladeLen=Math.min(stemLen*(broad?.48:.62),broad?235:pine?480:350);
      const countBlades=broad?8:10;
      for(let j=0;j<countBlades;j++){
        const t=(j+random()*.37)/countBlades, sign=(j%2?1:-1)*hand;
        const length=bladeLen*(1.13-.48*t)*(.82+.32*random());
        const p=add(attach,outgoing,stemLen*(.08+.88*t));
        const lift=cedar?.10:pine?.56:family==='spruce'?.49:droop?-.29:.22;
        const sideDir=unit(add(add(outgoing,span,sign*(broad?1.49:1.08)),normal,lift+random()*(cedar?.30:1.01)-.37));
        const leafNormal=unit(add(normal,span,sign*(.16+random()*(cedar?.42:1.22))));
        blade(p,sideDir,leafNormal,length,length*(broad?.40:cedar?.34:.24),broad?.095:cedar?.075:.14);
      }
      const tipLength=bladeLen*.63;
      blade(stemEnd,outgoing,normal,tipLength,tipLength*(broad?.34:.24),.1);
    }
    if(scaffold){
      const rings=trunkPath();
      if(rings.length>1){
        const top=rings[rings.length-1][1], foot=Math.min(broad?.56:.3,Math.max(.19,record.r[0]))*22000;
        const crown=broad?null:crownEnvelope(geom,trunkRings(geom));
        const chooseTile=()=>shootTiles?shootTiles[Math.floor(random()*shootTiles.length)]:-1;
        const phase=random()*Math.PI*2;
        if(!broad){
          // A conifer keeps its dead lower limbs for years: thin, weathered,
          // drooping, with a few side stubs, between the ground and live crown.
          const live=pine?.39:droop?.24:.27;
          for(let k=0;k<22;k++){
            const h=.055+(live+.05-.055)*(k+.7*random())/22, angle=phase+k*2.39996+.5*random();
            const forward=[Math.cos(angle),0,Math.sin(angle)],side=[-forward[2],0,forward[0]];
            const stem=stemAt(rings,h*top), origin=[stem[0],h*top,stem[2]], extent=foot*(.10+.22*random()*random()+.10*h);
            const sag=-.22-.36*random(), bend=(random()-.5)*.5;
            const mid=add(add(add(origin,forward,extent*.55),side,extent*bend*.3),up,extent*sag*.42);
            const end=add(add(add(origin,forward,extent),side,extent*bend),up,extent*(sag*.5+.10*random()));
            twig(origin,mid,Math.min(30,Math.max(7,extent*.012)),Math.min(16,Math.max(4,extent*.007)),3);
            twig(mid,end,Math.min(16,Math.max(4,extent*.007)),1.2,3);
            for(let j=0;j<3;j++){
              const hand=j%2?1:-1, from=add(mid,add(end,mid,-1),.15+.3*j);
              const stub=unit(add(add(forward,side,hand*(.6+random())),up,-.45+.7*random()));
              twig(from,add(from,stub,extent*(.13+.20*random())),2.6,1.2,3);
            }
          }
          // Firs and spruces carry annual whorls, from long shaded horizontal
          // limbs through shorter ascending shoots immediately below the leader.
          // Avoid the empty top metre seen when source tracing skips a tier.
          const tiers=pine?12:cedar?14:17, crownBase=pine?.39:droop?.24:.27;
          for(let q=0;q<tiers;q++){
            const h=crownBase+(.991-crownBase)*(q+.22*random())/tiers;
            const members=(pine?3:4)+(q+cell)%2;
            const ringAngle=phase+q*2.39996+.42*(random()-.5);
            for(let j=0;j<members;j++){
              const angle=ringAngle+2*Math.PI*(j+.20*(random()-.5))/members;
              const forward=[Math.cos(angle),0,Math.sin(angle)], side=[-forward[2],0,forward[0]];
              const origin=stemAt(rings,Math.min(top,top*(h+.012*(random()-.5))));
              const extent=Math.min(foot*(.90+.26*random())*Math.pow(Math.max(.025,(1-h)/(1-crownBase)),.67),
                crown.at(origin[1])*(1.+.3*random()));
              const swing=(random()-.5)*.29, tipRise=(h>.81?.23:.058)+(random()-.5)*.22;
              const low=droop?.17:(liveBalsam&&h>.60?.09:.06);
              const at=t=>add(add(add(origin,forward,extent*t),side,extent*swing*t*t),up,extent*(tipRise*t-low*Math.sin(t*Math.PI)));
              const elbow=at(.49),end=at(.97);
              // A few centimetres at the collar, then nothing: the needles
              // hide the wood well before the tip.
              const collar=Math.min(pine?80:60,Math.max(4.,extent*.012)),joint=Math.min(24,Math.max(2.,extent*.005));
              twig(origin,elbow,collar,joint,5);twig(elbow,end,joint,1.,4);scaffoldBranches++;
              const pairs=h>.93?3:5;
              for(let k=0;k<pairs;k++){
                const t=.21+.72*(k+.16*random())/pairs;
                for(const hand of [-1,1]){
                  const base=at(t), fork=unit(add(add(forward,side,hand*(1.0+.32*random())),up,tipRise+(droop?-.24:.04)+.23*(random()-.5)));
                  const length=extent*(.43+.10*random())*(1-.58*t);
                  const leaf=add(base,fork,length*.42);
                  twig(base,leaf,Math.min(14,Math.max(1.7,extent*.004*(1-.5*t))),.8);
                  spray(add(base,fork,length*.14),fork,up,length*.95,length*(cedar?.38:.34),chooseTile(),hand*(.12+.58*random()));
                  if(liveBalsam && h>.54 && h<.99){
                    // Short, overlapping last years' growth turns a bare ray
                    // into a feathered balsam lateral. Sun shoots rise near
                    // the leader; shaded lower shoots spread to intercept sky.
                    const shotCount=h>.73?4:3;
                    let edge=hand;
                    for(let n=0;n<shotCount;n++){
                      edge=-edge;
                      const f=(n+.55+.30*random())/shotCount;
                      const joint=add(base,fork,length*(.15+.72*f));
                      const newDir=unit(add(add(fork,side,edge*(.65+.41*random())),up,
                                      (h-.65)*1.42 + (random()-.35)*.78));
                      const shootLength=Math.min(630,length*(.65-.20*f))*(.86+.27*random());
                      spray(joint,newDir,unit(add(up,side,edge*(.10+.83*random()))),
                            shootLength,shootLength*(.16+.035*random()),16+(n%2),edge*.26);
                    }
                    // Carry terminal needles along the end of the parent
                    // twig as well, so patches remain connected side-on.
                    const leaf=add(base,fork,length*.62);
                    spray(leaf,fork,up,Math.min(660,length*.60),Math.min(110,length*.10),16+(k%2),hand*.27);
                  }
                }
              }
              spray(at(.78),unit(add(forward,up,tipRise+.23)),up,extent*.29,extent*.084,chooseTile(),swing);
            }
          }
        }else{
          // A mature hardwood crown forks repeatedly: load-bearing scaffolds
          // sweep upward before dividing into opposite/alternating finer twigs.
          // Widely spaced wood remains visible between individual leaf shoots.
          const maple=/maple/i.test(meta.species+' '+formName), mainCount=11;
          for(let k=0;k<mainCount;k++){
            const h=.36+.55*(k+.28*random())/mainCount, angle=phase+2.39996*k+.21*(random()-.5);
            const f=[Math.cos(angle),0,Math.sin(angle)],side=[-f[2],0,f[0]],root=stemAt(rings,h*top);
            const extent=foot*(.56+.26*random())*Math.pow((1.12-h)/.73,.44);
            const rise=Math.min((1.015-h)*top,extent*(.48+.40*random()));
            const elbow=add(add(root,f,extent*.40),up,rise*.23);
            const knuckle=add(add(add(root,f,extent*.71),up,rise*.60),side,extent*(random()-.5)*.37);
            const tip=add(add(knuckle,f,extent*.16),up,rise*.41);
            twig(root,elbow,Math.max(14,extent*.045),extent*.029,7);
            twig(elbow,knuckle,extent*.029,extent*.014,6);twig(knuckle,tip,extent*.014,extent*.0034,5);
            scaffoldBranches++;
            for(let j=0;j<4;j++){
              const t=.18+.75*(j+random()*.27)/4,hand=(j%2?1:-1),seg=t<.5?elbow:knuckle;
              const base=add(seg,add(t<.5?knuckle:tip,seg,-1),(t*2)%1);
              const fork=unit(add(add(f,side,hand*(.81+.74*random())),up,.51+random()*.77));
              const length=extent*(.46-.23*t)*(.84+.33*random()),end=add(base,fork,length);
              twig(base,end,Math.max(3.2,length*.028));
              for(let n=0;n<3;n++){
                const at=add(base,fork,length*(.32+.60*n/3));
                for(const hand of [-1,1]){
                  const sub=unit(add(add(fork,side,hand*(.83+.29*random())),up,.18+random()*.34));
                  const leafLen=length*(.42-.045*n);
                  const tip=add(at,sub,leafLen);
                  twig(at,tip,Math.max(2,leafLen*.025));
                  if(leafFamily)terminalSite(add(at,sub,leafLen*.78),sub);
                  for(let q=0;q<4;q++){
                    const sign=q%2?1:-1,offset=maple?.18+.34*Math.floor(q/2):.12+.17*q;
                    const stem=add(at,sub,leafLen*offset);
                    const d=unit(add(add(sub,side,sign*.83),up,.13+(random()-.5)*.62));
                    const normal=unit(add(up,side,(random()-.5)*1.42));
                    const leafSize=Math.min(159+92*random(),leafLen*(.46+.12*random()));
                    blade(stem,d,normal,leafSize,leafSize*(maple?.44:.31),.095);
                  }
                }
              }
            }
          }
        }
      }
    }
    for(const [key,data] of Object.entries(attributes)){
      const old=src[key];
      geom.setAttribute(key,new old.constructor(data.subarray(0,v*old.itemSize),old.itemSize,old.normalized));
    }
    geom.setIndex(new geom.index.constructor(indices.subarray(0,ix),1));
    record.v=v;record.i=ix;
    if(fineSites.length){
      const variant=needleFamily==='pine' && /white|stone/i.test(species) ? 'pine5' : (needleFamily||leafFamily);
      geom.userData.fineShootSites={family:variant,sites:Int16Array.from(fineSites)};
    }
    geom.userData.closeTreeDetail={forks:limbs,foliageTips:blades,photoBoughs,scaffoldBranches,scaffoldSprays,addedTriangles:(ix-idxCount)/3};
  }

  // Needles seen on a bough, drawn once: rows of shoots with their needles raked
  // forward, so that a card metres long still reads as needles in clumps. The
  // tile is 0.8 m square. u runs along the parent shoot and v away from it.
  // Red is needle tone (0 marks wood), green identifies a shoot, blue is depth.
  function needleTile(size=512){
    const n=size*size,tone=new Float32Array(n),ident=new Float32Array(n),depth=new Float32Array(n),cover=new Float32Array(n);
    let seed=0x5eed1a7;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    function stroke(x0,y0,x1,y1,w0,w1,t,id,z){
      const dx=x1-x0,dy=y1-y0,len=dx*dx+dy*dy||1,pad=Math.max(w0,w1)+1;
      for(let y=Math.floor(Math.min(y0,y1)-pad);y<=Math.max(y0,y1)+pad;y++){
        for(let x=Math.floor(Math.min(x0,x1)-pad);x<=Math.max(x0,x1)+pad;x++){
          const f=Math.max(0,Math.min(1,((x+.5-x0)*dx+(y+.5-y0)*dy)/len));
          const a=Math.min(1,(w0+(w1-w0)*f)*.5+.5-Math.hypot(x+.5-x0-f*dx,y+.5-y0-f*dy));
          if(a<=0)continue;
          const i=(y&size-1)*size+(x&size-1),keep=cover[i]*(1-a),sum=a+keep;
          tone[i]=(t*a+tone[i]*keep)/sum;ident[i]=(id*a+ident[i]*keep)/sum;
          depth[i]=(z*a+depth[i]*keep)/sum;cover[i]=sum;
        }
      }
    }
    function shoot(x,y,angle,length,id,z,base){
      const bend=(random()-.5)*.5,steps=Math.max(3,Math.round(length/9));
      let px=x,py=y;
      for(let k=0;k<steps;k++){
        const f=k/steps,a=angle+bend*f,nx=px+Math.cos(a)*length/steps,ny=py+Math.sin(a)*length/steps;
        stroke(px,py,nx,ny,2.6*(1-f)+1.2,2.6*(1-f-1/steps)+1.2,0,id,z);
        for(const hand of [-1,1]){
          const q=random(),bx=px+(nx-px)*q,by=py+(ny-py)*q;
          const out=a+hand*(.72+.55*random())*(1-.45*f*f),reach=(19+13*random())*(1-.35*f*f);
          // The last years' needles at a shoot's end are paler than old growth.
          const t=Math.max(.14,Math.min(1,base+.26*(random()-.5)+(f>.68?.24:0)));
          stroke(bx,by,bx+Math.cos(out)*reach,by+Math.sin(out)*reach,4.6,1.4,t,id,z+.06*random());
        }
        px=nx;py=ny;
      }
      stroke(px,py,px+Math.cos(angle+bend)*15,py+Math.sin(angle+bend)*15,5,1.4,Math.min(1,base+.3),id,z);
    }
    // Three tiers, the deepest first. A jittered grid keeps gaps open and even.
    for(let tier=0;tier<3;tier++){
      const count=[5,4,4][tier],z=[.12,.46,.80][tier];
      for(let j=0;j<count;j++)for(let i=0;i<count;i++){
        const cell=size/count,x=(i+random()*.9+tier*.37)*cell,y=(j+random()*.9+tier*.61)*cell;
        const angle=.35+.7*random(),length=82+70*random(),id=random(),base=.30+.14*tier+.20*random();
        shoot(x,y,angle,length,id,z+.14*random(),base);
        for(let k=1;k<3;k++){
          const f=.22*k+.14*random(),hand=k%2?1:-1;
          shoot(x+Math.cos(angle)*length*f,y+Math.sin(angle)*length*f,angle+hand*(.62+.3*random()),
                length*(.50-.10*k),id,z+.14*random(),base);
        }
      }
    }
    const level=new Uint8Array(4*n);
    for(let i=0;i<n;i++){
      level[4*i]=Math.round(255*tone[i]);level[4*i+1]=Math.round(255*ident[i]);
      level[4*i+2]=Math.round(255*depth[i]);level[4*i+3]=Math.round(255*cover[i]);
    }
    // Averaging alone thins fine needles below the cutoff with distance. Scale
    // each mip level so that it covers as much as the drawing does.
    const cut=.34*255,share=d=>{let c=0;for(let i=3;i<d.length;i+=4)if(d[i]>=cut)c++;return c*4/d.length;};
    const full=share(level),mipmaps=[{data:level,width:size,height:size}];
    let from=level;
    for(let w=size/2;w>=1;w/=2){
      const raw=new Uint8Array(4*w*w);
      for(let y=0;y<w;y++)for(let x=0;x<w;x++){
        let a=0;const sum=[0,0,0];
        for(let j=0;j<2;j++)for(let i=0;i<2;i++){
          const at=4*((2*y+j)*2*w+2*x+i),alpha=from[at+3];
          a+=alpha;for(let c=0;c<3;c++)sum[c]+=from[at+c]*alpha;
        }
        const to=4*(y*w+x);
        for(let c=0;c<3;c++)raw[to+c]=a?Math.round(sum[c]/a):from[4*(2*y*2*w+2*x)+c];
        raw[to+3]=Math.round(a/4);
      }
      from=raw;
      const data=raw.slice();
      if(w>=8){
        let low=.5,high=3;
        for(let step=0;step<10;step++){
          const mid=(low+high)/2;let c=0;
          for(let i=3;i<raw.length;i+=4)if(raw[i]*mid>=cut)c++;
          if(c*4/raw.length>full)high=mid;else low=mid;
        }
        for(let i=3;i<data.length;i+=4)data[i]=Math.min(255,Math.round(raw[i]*(low+high)/2));
      }
      mipmaps.push({data,width:w,height:w});
    }
    return {size,cover:full,mipmaps};
  }
  function needleMap(T,anisotropy){
    const tile=needleTile();
    const map=new T.DataTexture(tile.mipmaps[0].data,tile.size,tile.size,T.RGBAFormat);
    map.mipmaps=tile.mipmaps;map.generateMipmaps=false;
    map.wrapS=map.wrapT=T.RepeatWrapping;map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
    map.anisotropy=anisotropy;map.needsUpdate=true;
    return map;
  }
  // Conifer bark: upright plates parted by dark furrows, pale lichen, and moss
  // near the ground on the weather side. Sized in metres on the still tree.
  const barkShader=`
    #if defined(REGIONAL_SPECIMEN) && defined(REGIONAL_NEEDLES)
    if(barkUV.w<.5&&abs(barkUV.z-3.)<.1){
      // Wrap the plates round the limb by its own mesh coordinates, so that
      // there is no seam and no stretch whichever way a face points.
      vec2 wrap=barkUV.xy*8.,wx=dFdx(wrap),wy=dFdy(wrap);
      vec3 lx=dFdx(localMetres),ly=dFdy(localMetres);
      float det0=wx.x*wy.y-wy.x*wx.y;
      float girth=abs(det0)>1.e-14?.867*length(lx*wy.y-ly*wx.y)/abs(det0):.4;
      girth=exp2(floor(log2(clamp(girth,.04,3.))*2.+.5)*.5);
      float columns=max(1.,floor(girth/.065+.5));
      vec2 at=vec2(clamp((fract(wrap.x)-.0664)/.8672,0.,1.)*columns,localMetres.y/.21);
      at.x+=.16*sin(at.y*4.3)+.09*sin(at.y*11.7+1.9);
      vec2 base=floor(at),part=fract(at);
      float first=8.,second=8.,plate=0.;
      for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
        vec2 o=vec2(float(i),float(j)),h=base+o;
        h.x=mod(h.x,columns);
        vec2 seat=o+vec2(aerieGrainHash(h),aerieGrainHash(h+19.7))-part;
        float d=dot(seat,seat);
        if(d<first){second=first;first=d;plate=aerieGrainHash(h+5.1);}
        else second=min(second,d);
      }
      // Plates belong to boles and heavy limbs; a twig is too thin to carry them.
      float fine=(1.-smoothstep(.022,.09,length(lx)+length(ly)))*smoothstep(.10,.30,girth);
      float ridge=smoothstep(.03,.36,sqrt(second)-sqrt(first));
      float speck=aerieGrainHash(floor(vec2(at.x*11.,localMetres.y*90.)));
      float height=fine*(ridge*(.75+.25*plate)+.18*speck);
      vec3 bark=mix(vec3(dot(c,vec3(.3,.6,.1))),c,.55)*vec3(.82,.77,.71);
      bark*=mix(1.,mix(.46,.96+.26*plate,ridge)*(.84+.32*speck),fine);
      bark=mix(bark,bark*vec3(1.08,.95,.85),fine*step(.7,plate)*ridge);
      float around=at.x/columns*6.2832,up2=localMetres.y;
      float patchy=sin(around*3.+sin(up2*4.3))*sin(up2*5.7+around*2.)+.55*sin(around*7.+up2*23.);
      float lichen=smoothstep(.62,1.05,patchy)*ridge*step(.45,speck);
      bark=mix(bark,vec3(.47,.50,.42),lichen*.7*fine);
      vec3 round=normalize(wn);
      float moss=smoothstep(.15,.95,-patchy*.5+.55*speck+.45-up2*.26-.35*round.z);
      bark=mix(bark,vec3(.19,.23,.075)*(.65+.8*speck),moss*.8*smoothstep(.05,.2,girth));
      c=bark;
      vec3 px=dFdx(wp),py=dFdy(wp),across=cross(py,n),along=cross(n,px);
      float det=dot(px,across);
      vec3 slope=(across*dFdx(height)+along*dFdy(height))*sign(det)/max(abs(det),1.e-9);
      n=normalize(n-.011*slope/max(1.,.011*length(slope)));
    }
    #endif`;
  const normalShader = `
    #ifdef CLOSE_TREE_DETAIL
    // Luminance gradients follow the very same regional bark tile as its
    // color. Reconstruct surface slope in world space using its screen-space
    // tangent frame. Disable the relief progressively as a texel falls subpixel.
    if(barkUV.w<.5 && barkUV.z<40.){
      vec2 uvBark=atlas(.005859375);
      vec2 ux=dFdx(uvBark),uy=dFdy(uvBark);
      vec3 px=dFdx(wp),py=dFdy(wp);
      vec3 across=cross(py,n),along=cross(n,px);
      float gram=dot(px,across);
      const vec3 luma=vec3(.24,.60,.16);
      const float stepUV=1./1024.;
      vec2 heightGradient=vec2(dot(texture2D(photo,uvBark+vec2(stepUV,0.)).rgb-texture2D(photo,uvBark-vec2(stepUV,0.)).rgb,luma),
                               dot(texture2D(photo,uvBark+vec2(0.,stepUV)).rgb-texture2D(photo,uvBark-vec2(0.,stepUV)).rgb,luma))*(.5/stepUV);
      float r=1.-smoothstep(1.0,5.0,1024.*max(length(ux),length(uy)));
      vec3 slope=(across*dot(heightGradient,ux)+along*dot(heightGradient,uy))*sign(gram)/max(abs(gram),1.e-8);
      n=normalize(n-.018*r*slope/max(1.,.05*length(slope)));
    }
    #endif
  `;
  function useShootPhoto(world, defines, uniforms) {
    const texture=world.shoreThickets?.shootAtlas;
    if(!texture) return;
    defines.MAINE_SHOOT_DETAIL=1;
    uniforms.closeMaineShoots={value:texture};
    uniforms.closeMaineReady={get value(){return texture.image?.width>1?1:0;}};
  }
  const colorShader=`
    #ifdef CLOSE_NEEDLE_SHOOT
    uniform vec2 fineLeafTile;
    #endif
    #ifdef MAINE_SHOOT_DETAIL
    uniform sampler2D closeMaineShoots;
    uniform float closeMaineReady;
    #endif
    #ifdef REGIONAL_SPECIMEN
    float aerieGrainHash(vec2 p){
      vec3 q=fract(vec3(p.xyx)*.1031);
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    // A leaf card is a photograph only about a hundred texels across, and a hard
    // cutoff on its mipmaps turns each card into one solid stroke. Vary the
    // threshold over grains fixed to the card: the same average cover then reads
    // as separate needles and leaves, some lit and some shaded.
    vec4 aerieLeafGrain(vec4 leaf){
      vec2 card=barkUV.xy*8.,pixel=fwidth(card);
      vec2 tile=floor(card),st=fract(card);
      if(barkUV.w<.5)return leaf;
      #ifdef REGIONAL_NEEDLES
      // Needles rake forward from the twig, so their grains lie that way.
      vec2 grain=vec2(st.x-1.1*abs(st.y-.5),st.y);
      const vec2 shape=vec2(1.,3.);
      #else
      // The lower tile of a broadleaf form is one whole leaf. Keep it whole.
      if(mod(tile.y,2.)>.5)return leaf;
      vec2 grain=st;
      const vec2 shape=vec2(1.);
      #endif
      // Power-of-two steps keep grains from swimming as the distance changes.
      float span=max(pixel.x,pixel.y);
      float size=exp2(floor(log2(clamp(1.8*span,1./64.,1./6.))));
      float h=aerieGrainHash(floor(grain/(size*shape))+tile*71.);
      // Centred so that each tile keeps the cover of the plain cutoff.
      leaf.a+=min(.42,(canopyAlphaCut-.05)*1.8)*(.52-h);
      // Foliage is bimodal: many lit leaves, and a few deep shadows between.
      // The mean stays near one. Within arm's length the photograph resolves
      // its own leaves, and a grain held to two texels would show as a block.
      float shade=fract(h*17.31+.37);
      shade=shade<.24?.62:.95+.37*(shade-.24);
      leaf.rgb*=mix(1.,shade,.3+.7*smoothstep(1./200.,1./80.,span));
      return leaf;
    }
    #else
    #define aerieLeafGrain(leaf) (leaf)
    #endif
    #if defined(REGIONAL_SPECIMEN) && (defined(REGIONAL_NEEDLES) || defined(REGIONAL_BROADLEAF))
    // One shoot (or leaf) per grid cell, turned away from the twig, cut from the
    // sharp photograph in the lower right of this form's atlas cell.
    vec4 aerieSprigLayer(vec2 st,vec2 tile,vec2 shift,vec2 count,vec2 dx,vec2 dy){
      #ifdef REGIONAL_NEEDLES
      const float crop=.72;
      #else
      const float crop=1.04;
      #endif
      vec2 g=st*count+shift;
      g.x+=floor(g.y)*.37-abs(st.y-.5)*count.x*.45;
      vec2 f=fract(g)-.5;
      float h=aerieGrainHash(floor(g)+tile*71.+shift*34.);
      float turn=(h-.5)*1.1+(st.y>.5?.55:-.55);
      #ifdef REGIONAL_BROADLEAF
      turn+=(fract(h*13.7)-.5)*2.6;
      f+=vec2(fract(h*5.31),fract(h*9.77))*.42-.21;
      #endif
      float co=cos(turn),si=sin(turn);
      f=vec2(co*f.x+si*f.y,co*f.y-si*f.x)*crop*(.86+.3*fract(h*7.13));
      vec2 sharp=vec2(floor(tile.x*.5)*2.+1.,tile.y+1.);
      vec2 grad=count*crop*.1084;
      return textureGrad(photo,(sharp+.06640625+.8671875*clamp(f+.5,0.,1.))*.125,dx*grad,dy*grad);
    }
    // Many sprays are metres long, yet their photograph is of one small bough, so
    // close to they read as broad brush strokes and giant leaves. Keep only the
    // spray's outline, and fill it with small shoots in two depths along a twig.
    vec4 aerieSprigs(vec4 leaf,sampler2D source,vec2 sourceAt,float sourceLod){
      vec2 card=barkUV.xy*8.,dx=dFdx(card),dy=dFdy(card);
      vec2 tile=floor(card),st=fract(card),pixel=abs(dx)+abs(dy);
      float span=max(pixel.x,pixel.y);
      float metres=length(fwidth(localMetres))/max(span,.00001);
      // Small sprays, and sprays small on screen, keep their own photograph.
      float closeUp=(1.-smoothstep(1./80.,1./50.,span))*smoothstep(.8,1.4,metres);
      if(barkUV.w<.5||mod(tile.y,2.)>.5||aerieGrainHash(floor(card*64.))>=closeUp)return leaf;
      #ifdef REGIONAL_NEEDLES
      vec2 count=vec2(3.5,3.)*exp2(floor(log2(clamp(metres/1.6,1.,4.))));
      #else
      vec2 count=vec2(5.,4.)*exp2(floor(log2(clamp(metres/.9,1.,4.))));
      #endif
      float outline=textureLod(source,sourceAt,max(0.,sourceLod)).a;
      vec4 upper=aerieSprigLayer(st,tile,vec2(0.),count,dx,dy);
      vec4 under=aerieSprigLayer(st,tile,vec2(.5,.47),count,dx,dy);
      // The deeper layer shows only through the upper one, and in its shade.
      vec4 shoot=upper.a>=min(under.a,canopyAlphaCut+.02)?vec4(upper.rgb*1.12,upper.a):vec4(under.rgb*.70,under.a);
      shoot.a=max(upper.a,under.a)*smoothstep(.04,.2,outline);
      float axis=abs(st.y-.5-.025*sin(st.x*9.));
      if(st.x<.8&&outline>.1&&axis<max(.016*(1.-.7*st.x),.5*span))shoot=vec4(.20,.15,.10,1.);
      return shoot;
    }
    #else
    #define aerieSprigs(leaf,source,sourceAt,sourceLod) (leaf)
    #endif
    #if defined(REGIONAL_SPECIMEN) && defined(REGIONAL_NEEDLES)
    uniform sampler2D aerieNeedleMap;
    // Read by the crown lighting: needle tone, depth in the bough, shoot.
    float aerieTwigTone=.55,aerieTwigDepth=.6,aerieTwigId=.5;
    // A spray card is metres long and its photograph a hundred texels, so up
    // close it is one smooth stroke. Keep the photograph's outline and colour,
    // and lay needled shoots of true size inside it, in two depths.
    vec4 aerieNeedleBough(vec4 leaf,sampler2D source,vec2 sourceAt){
      if(barkUV.w<.5)return leaf;
      vec2 card=barkUV.xy*8.,cx=dFdx(card),cy=dFdy(card);
      vec2 tile=floor(card),st=fract(card);
      // The lower tile is a young terminal shoot, already sharp at its size.
      aerieTwigId=aerieGrainHash(floor(localMetres.xz*3.)+floor(localMetres.y*3.)*17.);
      if(mod(tile.y,2.)>.5)return leaf;
      // Metres per card unit, so that a needle keeps its size on any spray.
      vec3 px=dFdx(localMetres),py=dFdy(localMetres);
      float det=cx.x*cy.y-cy.x*cx.y;
      if(abs(det)<1.e-14)return leaf;
      vec2 metres=clamp(vec2(length(px*cy.y-py*cx.y),length(py*cx.x-px*cy.x))/abs(det),vec2(.2,.12),vec2(7.,4.));
      vec2 reps=exp2(floor(log2(metres/.8)*2.+.5)*.5);
      // Shoots rake forward on both sides of the card's midrib.
      float side=st.y<.5?-1.:1.;
      vec2 uv=vec2(st.x*reps.x+side*.27,abs(st.y-.5)*reps.y)
             +vec2(aerieGrainHash(tile*17.+.3),aerieGrainHash(tile*31.+5.1));
      vec2 gx=vec2(cx.x*reps.x,cx.y*reps.y*side),gy=vec2(cy.x*reps.x,cy.y*reps.y*side);
      vec4 upper=textureGrad(aerieNeedleMap,uv,gx,gy);
      vec4 under=textureGrad(aerieNeedleMap,uv*1.23+vec2(.43,.19),gx*1.23,gy*1.23);
      // The lower tier is sparser, so that sky and depth show between shoots.
      under.a=max(0.,under.a*1.5-.5);
      bool over=upper.a>=canopyAlphaCut+.02;
      vec4 shoot=over?upper:under;
      // The photograph gives the bough its silhouette and species colour.
      float outline=textureLod(source,sourceAt,3.).a;
      // The photograph covers little of its card and left limbs showing as bare
      // sticks. Fill a ragged tapered core along the midrib as well.
      float core=.27*smoothstep(0.,.2,st.x+.04)*(1.-.8*smoothstep(.5,.95,st.x))+(under.g-.5)*.16*under.a;
      float inside=max(step(.095+(under.g-.5)*.07,outline),step(abs(st.y-.5),core));
      vec3 pigment=textureLod(source,sourceAt,3.5).rgb;
      aerieTwigTone=shoot.r;aerieTwigId=fract(shoot.g+tile.x*.137+tile.y*.291);
      // Shaded at the stem and lit toward the tip: tiers that survive distance.
      aerieTwigDepth=(over?.45+.55*upper.b:.4*under.b)*mix(.42,1.14,smoothstep(.08,.8,st.x));
      vec3 colour=aerieTwigTone<.07?vec3(.21,.16,.115):pigment*(.34+1.36*aerieTwigTone)*(over?1.:.68);
      float alpha=max(upper.a,under.a)*inside;
      float rib=abs(st.y-.5)*metres.y,pixel=max(length(px),length(py));
      if(st.x<.66&&outline>.11&&pixel<.03&&rib<.014*(1.-st.x)+.25*pixel){
        colour=vec3(.19,.16,.115);alpha=1.;aerieTwigTone=0.;aerieTwigDepth=.3;
      }
      return vec4(colour,alpha);
    }
    #ifdef PINE_TUFTS
    // One round tuft of long needles standing out from a twig end: most point
    // up and outward, few droop. Far off it closes into a small ragged head.
    varying float tuftSeed;
    vec4 aeriePineTuft(){
      vec2 card=barkUV.xy*8.,tile=floor(card);
      vec2 p=(fract(card)-.0664)/.8672*2.-1.;
      vec2 px=dFdx(card),py=dFdy(card);
      float span=max(length(px),length(py))*2.3;
      // The bud sits below the middle, so the brush fans upward.
      vec2 d=p+vec2(0.,.22);
      float r=length(d),turn=atan(d.y,d.x+1.e-5)*.15915494+.5;
      // Each twig end leans its own way.
      float lean=(tuftSeed-.5)*1.1;
      float up=(d.y*cos(lean)+d.x*sin(lean))/max(r,.001);
      float seed=tile.x+tile.y*8.+floor(barkUV.z)+floor(tuftSeed*61.);
      float lift=mix(.40,1.,smoothstep(-.80,.20,up));
      float cover=0.,tone=.45,depth=0.,id=0.;
      for(int k=0;k<2;k++){
        float many=k==0?23.:31.;
        float s=turn*many+float(k)*.43+.45*r*(k==0?1.:-1.);
        float h=aerieGrainHash(vec2(mod(floor(s),many)+float(k)*37.,seed));
        float off=fract(s)-.5-(h-.5)*.6;
        float reach=(.66+.46*fract(h*7.31))*lift;
        float away=abs(off)*6.2832*r/many;
        float thick=max(.022*(1.-.6*r/reach),span*.40);
        float needle=(1.-smoothstep(thick-span*.4,thick+span*.4,away))*(1.-smoothstep(reach-.05,reach+.02,r));
        if(needle>cover){cover=needle;tone=.25+.75*fract(h*3.77);depth=float(k);id=h;}
      }
      // The shaded heart, where the needles crowd and point along the view.
      float heart=1.-smoothstep(.14,.30,r);
      if(heart>cover){cover=heart;tone=.2;id=.5;}
      float distant=smoothstep(.13,.30,span);
      float ragged=aerieGrainHash(vec2(floor(turn*11.),seed));
      cover=mix(cover,1.-smoothstep(.46,.72,length(p)+(ragged-.5)*.45),distant);
      // Yellow green at the tips, dark at the bud and under the brush.
      float out2=smoothstep(.06,.80,r);
      // From blue green to yellow green, tuft by tuft; tile 1 is a dead one.
      vec3 needles=mix(vec3(.32,.43,.17),vec3(.45,.47,.13),fract(tuftSeed*7.13))*(.86+.28*fract(tuftSeed*3.71));
      if(abs(tile.x-1.)<.5&&tile.y<.5)needles=vec3(.50,.34,.17);
      vec3 colour=needles*(.52+.70*mix(out2,.55,distant))
                  *(.72+.50*mix(tone,.55,distant))*(.84+.30*smoothstep(-.45,.65,d.y));
      aerieTwigTone=.55;aerieTwigId=id;
      aerieTwigDepth=clamp(.34+.72*smoothstep(.08,.85,r)+.12*depth,0.,1.);
      return vec4(colour,cover);
    }
    #endif
    #endif
    vec4 sampleCanopyColor(){
      #ifdef PINE_TUFTS
      if(barkUV.z>59.5)return aeriePineTuft();
      #endif
      #ifdef CLOSE_NEEDLE_SHOOT
      // Opaque tissue: the needle silhouette is defined entirely by its mesh.
      if(barkUV.z>47.5){
        vec2 leafUV=(fineLeafTile+.06640625+.8671875*clamp(barkUV.xy,0.,1.))*.125;
        vec3 pigment=texture2D(photo,leafUV).rgb;
        if(!gl_FrontFacing)pigment=mix(pigment,vec3(dot(pigment,vec3(.25,.57,.18))),.21)*vec3(1.05,1.13,1.09);
        return vec4(pigment,1.);
      }
      if(barkUV.z>46.5)return vec4(mix(vec3(.274,.143,.091),vec3(.42,.32,.151),barkUV.y),1.);
      if(barkUV.z<42.5){
        vec3 oldNeedle=vec3(.16,.247,.109), newNeedle=vec3(.398,.470,.188);
        vec3 upper=mix(oldNeedle,newNeedle,barkUV.y);
        vec3 lower=mix(vec3(.249,.336,.204),vec3(.443,.504,.299),barkUV.y);
        return vec4(mix(upper,lower,barkUV.x),1.);
      }
      if(barkUV.z>44.)return vec4(mix(vec3(.288,.161,.084),vec3(.47,.31,.144),barkUV.y),1.);
      return vec4(mix(vec3(.168,.129,.081),vec3(.332,.269,.135),barkUV.y),1.);
      #endif
      #ifdef MAINE_SHOOT_DETAIL
      if(barkUV.z>3.5&&closeMaineReady>.5){
        float cell=floor((barkUV.z-4.)*.5+.5);
        vec2 st=clamp((fract(barkUV.xy*8.)-.06640625)/.8671875,0.,1.);
        // Texture was loaded by the original thicket renderer (vertical image
        // flip on upload). Its shoots stand upright; our longitudinal UV is X.
        vec2 shootUV=vec2(mod(cell,4.)+.032+.936*st.y,3.-floor(cell*.25)+.065+.91*st.x)*.25;
        // Isolate a true single terminal from each photographed balsam bough.
        // No opaque backing remains between the needle tips.
        if(cell>15.5){
          bool upright=cell>16.5;
          vec2 from=upright?vec2(242.,100.):vec2(182.,92.);
          vec2 to=upright?vec2(239.,10.):vec2(149.,10.);
          vec2 across=upright?vec2(21.,-1.):vec2(21.,-8.);
          vec2 source=(mix(from,to,st.x)+across*(2.*st.y-1.))/352.;
          shootUV=(vec2(upright?2.:0.,1.)+vec2(source.x,1.-source.y))*.25;
        }
        return aerieLeafGrain(aerieSprigs(texture2D(closeMaineShoots,shootUV),closeMaineShoots,shootUV,4.));
      }
      #endif
      vec2 leafAt=atlas(.005859375),cardStep=fwidth(barkUV.xy)*8.;
      #if defined(REGIONAL_SPECIMEN) && defined(REGIONAL_NEEDLES)
      return aerieNeedleBough(texture2D(photo,leafAt),photo,leafAt);
      #else
      return aerieLeafGrain(aerieSprigs(texture2D(photo,leafAt),photo,leafAt,log2(max(cardStep.x,cardStep.y)*128.)+2.5));
      #endif
    }
  `;
  // The prototype is in metres. The photographed crown absorbs the young
  // shoots beyond the inspection radius, where a real needle is subpixel.
  function needlePrototype(T,family,variation){
    const xyz=[],normals=[],uv=[],surfaces=[],indices=[];
    let seed=(0x821d59a3+variation*1037+family.charCodeAt(0)*31)>>>0;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const pine=family.startsWith('pine'), spruce=family==='spruce', larch=family==='larch', hemlock=family==='hemlock';
    let needles=0,leaves=0;
    function v(p,n,surface,underside,light){
      const i=xyz.length/3;xyz.push(...p);normals.push(...n);surfaces.push(surface);
      uv.push(8192*underside,8192*light);return i;
    }
    function face(a,b,c){
      const x=xyz[3*b]-xyz[3*a],y=xyz[3*b+1]-xyz[3*a+1],z=xyz[3*b+2]-xyz[3*a+2];
      const xx=xyz[3*c]-xyz[3*a],yy=xyz[3*c+1]-xyz[3*a+1],zz=xyz[3*c+2]-xyz[3*a+2];
      const flip=(y*zz-z*yy)*normals[3*a]+(z*xx-x*zz)*normals[3*a+1]+(x*yy-y*xx)*normals[3*a+2]<0;
      indices.push(a,flip?c:b,flip?b:c);
    }
    function stick(start,end,rootRadius,tipRadius,surface=43){
      const dir=unit(add(end,start,-1)),side=unit(cross(dir,Math.abs(dir[1])>.92?[1,0,0]:up)),n=cross(dir,side);
      const first=xyz.length/3;
      for(let j=0;j<5;j++){
        const angle=j*Math.PI*.4,norm=add(scale(side,Math.cos(angle)),n,Math.sin(angle));
        v(add(start,norm,rootRadius),norm,surface,0,.22+.17*random());
        v(add(end,norm,tipRadius),norm,surface,0,.63+.26*random());
      }
      for(let j=0;j<5;j++){
        const a=first+j*2,b=first+(j+1)%5*2;
        face(a,a+1,b);face(a+1,b+1,b);
      }
    }
    function needle(base,axis,sky,length,width,tint){
      const tipAxis=unit(axis),wide=unit(cross(tipAxis,sky)),normal=unit(cross(wide,tipAxis));
      const p=add(base,tipAxis,length*.44);
      const bow=hemlock?-.055:.035+random()*.078;
      const middle=add(p,normal,length*bow),tip=add(add(base,tipAxis,length),normal,length*bow*.5);
      const root=v(base,normal,42,.16,tint*.64);
      const end=v(tip,normal,42,.07,Math.min(1,tint+.18));
      // A spruce needle has a roughly quadrangular section. A fir or hemlock
      // blade has a dorsiventral section with lighter stomatal undersides.
      const thick=(spruce?.74:pine?.63:.28)*width;
      const ring=[
        v(add(middle,wide,-width),unit(add(normal,wide,-1.1)),42,.21,tint),
        v(add(middle,normal,thick),normal,42,.05,tint*.94),
        v(add(middle,wide,width),unit(add(normal,wide,1.1)),42,.21,tint),
        v(add(middle,normal,-thick),scale(normal,-1),42,hemlock||family==='fir'?.94:.38,tint)
      ];
      for(let j=0;j<4;j++){const a=ring[j],b=ring[(j+1)%4];face(root,a,b);face(b,a,end);}
      needles++;
    }
    function growth(start,dir,length,radius,vigor){
      const z=unit(dir),side=unit(cross(z,Math.abs(z[1])>.92?[1,0,0]:up)),sky=unit(cross(side,z));
      const curve=(random()-.30)*.11,lengthScale=pine?1.08:hemlock?.74:1;
      const at=t=>add(add(start,z,length*t),sky,curve*length*t*t);
      stick(start,at(.49),radius,radius*.57);stick(at(.49),at(1),radius*.57,radius*.18);
      // Leave short bare internodes. Neighbors share age and angle locally,
      // but the pitch and insertion sequence vary down each shoot.
      const nodes=Math.max(8,Math.round(length*(pine?63:larch?71:spruce?159:202)));
      const phase=random()*2*Math.PI, lean=(random()-.5)*.33;
      for(let j=0;j<nodes;j++){
        if(j>2 && j<nodes-2 && random()<.07)continue;
        const t=.07+.86*(j+.45*random())/nodes;
        const axisPoint=at(t),age=vigor*.44+t*.39+.07*random();
        const tier=pine?(family==='pine5'?5:3):larch?8:1;
        const turn=phase+j*(spruce||pine||larch?2.399963:Math.PI);
        const branchSide=scale(side,j%2?1:-1);
        const meridian=spruce||pine||larch ? add(scale(side,Math.cos(turn)),sky,Math.sin(turn)) : branchSide;
        const base=add(axisPoint,meridian,radius*(1-t*.74));
        for(let k=0;k<tier;k++){
          let radial;
          if(larch){const a=turn+k*2*Math.PI/tier;radial=add(scale(side,Math.cos(a)),sky,Math.sin(a));}
          else if(pine){const a=(k/tier-.5)*1.35+turn;radial=add(scale(side,Math.cos(a)),sky,Math.sin(a));}
          else if(spruce){radial=meridian;}
          else {radial=add(branchSide,sky,lean+.48*Math.sin(j*.61+phase)+.52*vigor);}
          const d=unit(add(radial,z,(pine?.70:larch?.39:.17)+random()*.36+t*.18));
          const mm=pine?(family==='pine5'?59:66):spruce?12:hemlock?10:larch?18:17;
          const len=.001*mm*lengthScale*(.79+random()*.47)*(1-.25*t+.22*vigor);
          const w=(pine?.00058:larch?.00058:spruce?.00080:hemlock?.00086:.00105)*(.86+.26*random());
          needle(base,d,sky,len,w,age);
        }
      }
      const bud=at(1),cap=add(bud,z,(pine?.010:.006)*(.84+.23*random()));
      stick(add(bud,z,-.003),cap,pine?.0031:.0024,.00025,45);
      return at;
    }
    function leafShoot(){
      const maple=family!=='birch',sugar=family==='sugar-maple';
      const reach=maple?.31:.235;
      const leader=unit([.11,maple?.25:.04,1]);
      const at=t=>add(scale(leader,t*reach),up,.10*reach*t*t);
      stick(at(0),at(.48),.0032,.0021);stick(at(.48),at(1),.0021,.0008);
      const tip=at(1);
      stick(tip,add(tip,leader,.007),.003,.0003,45);
      // Angles are measured away from the central lobe. Maple sinuses and
      // multiple veins radiate from one blade, rather than from a twig.
      const contour=maple ? (sugar?[[0,1],[10,.63],[18,.64],[22,.43],[36,.80],[43,.75],[52,.53],[58,.36],[76,.63],[88,.53],[98,.32],[116,.37],[133,.22],[154,.17],[180,.24]]
                                    :[[0,1],[10,.72],[18,.74],[25,.49],[35,.87],[42,.78],[50,.69],[57,.48],[65,.59],[76,.40],[92,.36],[108,.37],[134,.25],[158,.18],[180,.22]])
                          :[[0,1],[13,.72],[24,.66],[37,.63],[53,.57],[72,.48],[88,.40],[106,.33],[128,.26],[151,.20],[180,.24]];
      function leafBlade(origin,direction,sky,size,tint){
        const z=unit(direction),x=unit(cross(z,sky)),y=cross(x,z);
        const hub=add(origin,z,size*.23),center=v(add(hub,y,size*.018),y,48,.23,.5);
        const edge=[];
        const angles=[...contour.slice(0,-1),...contour.slice(1).reverse().map(([a,r])=>[360-a,r])];
        // Mid-vein and side veins lift the inner section. The outer third
        // drapes independently and curls slightly along the free margin.
        for(let j=0;j<angles.length;j++){
          const [degrees,r]=angles[j],angle=degrees*Math.PI/180;
          const radius=r*size*.77, vx=Math.sin(angle)*radius*(maple?.92:.59);
          const vz=Math.cos(angle)*radius;
          const sx=vx/size,sz=vz/size;
          const rim=add(add(hub,x,vx),z,vz);
          const curl=size*(.035*sz-.14*Math.abs(sx)-.065*sz*sz+.029*Math.sin(3*angle+tint));
          const far=add(rim,y,curl), inside=add(add(hub,add(rim,hub,-1),.47),y,.035*size-.16*size*Math.abs(sx)*.11);
          const n=unit(add(add(y,x,.18*Math.sin(angle)),z,.05*sz));
          const tex=(p,q)=>[Math.max(0,Math.min(1,.23+p)),Math.max(0,Math.min(1,.5+q/(maple?1.03:.72)))];
          const [u,w]=tex(sz,sx),[iu,iw]=tex(.47*sz,.47*sx);
          const inner=v(inside,n,48,iu,iw), outer=v(far,n,48,u,w);
          edge.push([inner,outer]);
          if(!maple){
            // Double serrations belong on a birch margin. Each tooth has
            // its own projected edge when sunlight shows through the blade.
            const [nextA,nextR]=angles[(j+1)%angles.length];
            const a2=nextA*Math.PI/180,nx=Math.sin(a2)*nextR*.77*.59,nz=Math.cos(a2)*nextR*.77;
            const bx=.45*sx+.55*nx,bz=.45*sz+.55*nz;
            const tooth=add(add(add(hub,x,bx*size*1.07),z,(bz+.015)*size),y,curl);
            const [tu,tw]=tex(bz,bx);
            edge.push([inner,v(tooth,n,48,tu,tw)]);
          }
        }
        for(let j=0;j<edge.length;j++){
          const [inner,a]=edge[j],[nextInner,b]=edge[(j+1)%edge.length];
          if(inner!==nextInner){face(center,inner,nextInner);face(a,nextInner,inner);}
          face(a,b,nextInner);
        }
        leaves++;
      }
      const sets=maple?4:8,phase=(variation?.55:-.27)+.20*random();
      for(let j=0;j<sets;j++){
        const along=.08+.80*(j+.23*random())/sets;
        const height=at(along);
        for(let k=0;k<(maple?2:1);k++){
          const angle=phase+(maple?j*Math.PI*.5+k*Math.PI:j*2.4)+.20*(random()-.5);
          const radial=[Math.cos(angle),.37*Math.sin(angle),Math.sin(angle)];
          const bladeDir=unit(add(radial,leader,(maple?.41:.68)+random()*.37));
          const normal=unit(add(up,radial,(random()-.5)*1.35));
          const petiole=(maple?.045:.018)*(.73+.54*random());
          const end=add(height,unit(add(bladeDir,up,.40)),petiole);
          stick(height,end,maple?.00112:.00077,maple?.00089:.00052,47);
          leafBlade(end,bladeDir,normal,(maple?.096:.065)*(.77+.39*random())*(1-.30*along),along);
        }
      }
    }

    if(family==='maple'||family==='sugar-maple'||family==='birch'){
      leafShoot();
    }else{
    const length=(hemlock?.125:pine?.175:.155)*(.97+.09*random());
    const leader=growth([0,0,0],[.08,.16,1],length,.0027,.32);
    for(let j=0;j<3;j++){
      const hand=j%2?1:-1,along=.33+.20*j;
      const dir=unit([hand*(.62+.32*random()),(hemlock?-.34:.18)+.27*random(),.69]);
      growth(leader(along),dir,length*(.76-.095*j)*(.89+.20*random()),.0019,.55+.12*j);
    }
    growth(leader(1),unit([.11,.29,1]),length*.63,.0018,.88);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setAttribute('surface',new T.Uint8BufferAttribute(surfaces,1));
    geo.setIndex(indices);
    return {geo,needles,leaves,triangles:indices.length/3};
  }

  function makeShootPass(T,parent,mobile){
    const limit=mobile?64:144, radius=mobile?5.5:7.8;
    const templates=new Map(),groups=new Map(),candidates=[];
    const eye={x:0,y:0,z:0};
    let epoch=0,cameraFrame=null,halfHeight=1,halfWidth=1;
    function begin(position,camera){
      cameraFrame=camera?.matrixWorld.elements;
      if(cameraFrame){
        halfHeight=Math.tan(camera.fov*Math.PI/360);
        halfWidth=halfHeight*camera.aspect;
      }
      epoch++;candidates.length=0;
      eye.x=position.x;eye.y=position.y;eye.z=position.z;
      for(const g of groups.values())g.used=0;
    }
    function collect(group,tree,record,opacity){
      const data=group.g?.userData.fineShootSites;
      if(!data||opacity<.12)return;
      const native=group.mesh.material.uniforms.nativeRadius.value[0];
      const width=tree.h*Math.min(1.65,Math.max(.24,tree.env[13]/255*1.7/Math.max(.1,native)));
      const yaw=tree.seed%104729/104729*Math.PI*2,c=Math.cos(yaw),s=Math.sin(yaw);
      const dx=eye.x-tree.x,dz=eye.z-tree.z,lx=dx*c+dz*s,lz=-dx*s+dz*c,ly=eye.y-tree.y;
      if(Math.hypot(lx,lz)>width*1.05+radius || ly < -radius || ly>tree.h+radius)return;
      const site=data.sites,unit=1/22000,xx=width*unit,yy=tree.h*unit,r2=radius*radius;
      for(let i=0;i<site.length;i+=6){
        const x=site[i]*xx-lx,y=site[i+1]*yy-ly,z=site[i+2]*xx-lz;
        const d=x*x+y*y+z*z;
        if(d>=r2)continue;
        if(cameraFrame){
          // Keep a metre-scale margin at the edge for needle length, bough
          // deflection and the short interval between canopy rebuilds.
          const m=cameraFrame,wx=c*x-s*z,wz=s*x+c*z;
          const depth=-(wx*m[8]+y*m[9]+wz*m[10]);
          const side=Math.abs(wx*m[0]+y*m[1]+wz*m[2]);
          const elevation=Math.abs(wx*m[4]+y*m[5]+wz*m[6]);
          const margin=.70+.12*Math.max(0,depth);
          if(depth<-.45||side>halfWidth*depth+margin||elevation>halfHeight*depth+margin)continue;
        }
        // Stable per-shoot priority avoids shuffling an entire branch of detail
        // during a bank or turn. Only the closest smooth transition zone competes.
        const salt=Math.imul((i+11)^tree.seed,0x9e3779b1)>>>0;
        const score=d*(.90+.10*(salt>>>24)/255);
        candidates.push({group,tree,record,opacity,width,yaw,site,i,family:data.family,score,salt});
      }
    }
    function templateFor(site){
      const variation=site.salt>>>31, id=site.family+'/'+variation;
      let proto=templates.get(id);
      if(!proto){proto=needlePrototype(T,site.family,variation);templates.set(id,proto);}
      return proto;
    }
    function groupFor(site){
      const variation=site.salt>>>31,key=site.group.g.uuid+'/'+variation;
      let g=groups.get(key);
      if(g)return g;
      const proto=templateFor(site);
      const geo=new T.InstancedBufferGeometry();
      for(const [name,attr] of Object.entries(proto.geo.attributes))geo.setAttribute(name,attr);
      geo.setIndex(proto.geo.index);
      for(const [name,components] of Object.entries({anchor:3,traits:4,tone:4,coverageLow:1,shootOrigin:3,shootForward:4,shootSide:3})){
        geo.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(limit*components),components).setUsage(T.DynamicDrawUsage));
      }
      const original=site.group.mesh.material;
      const material=new T.ShaderMaterial({side:T.DoubleSide,defines:{...original.defines,CLOSE_NEEDLE_SHOOT:1},
        vertexShader:original.vertexShader,fragmentShader:original.fragmentShader,uniforms:{...original.uniforms,
        fineLeafTile:{value:new T.Vector2((site.group.mesh.userData.aerieRegional.cell%4)*2+1,Math.floor(site.group.mesh.userData.aerieRegional.cell/4)*2+1)}}});
      const mesh=new T.Mesh(geo,material);
      mesh.name=(proto.leaves?'Individual leaves · ':'Individual needles · ')+site.family;mesh.frustumCulled=false;mesh.visible=false;
      const tag={family:site.family,variation};
      mesh.userData.aerieFineShoot=tag;
      if(proto.leaves)mesh.userData.aerieFineLeaves=tag;else mesh.userData.aerieFineNeedles=tag;
      parent.add(mesh);
      g={mesh,geo,material,proto,used:0,epoch};groups.set(key,g);return g;
    }
    function release(g){g.mesh.removeFromParent();g.geo.dispose();g.material.dispose();}
    function finish(){
      candidates.sort((a,b)=>a.score-b.score||a.salt-b.salt);
      let count=0,cost=0;
      const triangleBudget=mobile?46000:108000;
      for(const site of candidates){
        const triangles=templateFor(site).triangles;
        if(count===limit||cost+triangles>triangleBudget)break;
        count++;cost+=triangles;
      }
      const clip=count<candidates.length?candidates[count].score:radius*radius;
      let needles=0,leaves=0,triangles=0,draws=0,shoots=0;
      for(let i=0;i<count;i++){
        const v=candidates[i],fade=Math.min(1,(clip-v.score)/Math.max(.18,.34*clip));
        if(fade<.025)continue;
        const g=groupFor(v),a=g.geo.attributes,n=g.used++,data=v.site,k=v.i,t=v.tree;
        const dir=unit([data[k+3]*v.width,data[k+4]*t.h,data[k+5]*v.width]);
        const side=unit(cross(dir,Math.abs(dir[1])>.90?[1,0,0]:up)),normal=cross(dir,side);
        const roll=((v.salt>>>8)%1741/1741-.50)*(v.family==='spruce'?2.4:1.22);
        const rolled=add(scale(side,Math.cos(roll)),normal,Math.sin(roll));
        const age=.76+.47*((v.salt&255)/255);
        const size=age*fade;
        a.anchor.setXYZ(n,t.x,t.y,t.z);a.traits.setXYZW(n,t.h,v.yaw,v.record,v.opacity);
        a.tone.setXYZW(n,t.color[0],t.color[1],t.color[2],t.leafTone);
        a.shootOrigin.setXYZ(n,data[k]/22000,data[k+1]/22000,data[k+2]/22000);
        a.shootForward.setXYZW(n,dir[0],dir[1],dir[2],size);a.shootSide.setXYZ(n,...rolled);
        g.epoch=epoch;needles+=g.proto.needles;leaves+=g.proto.leaves;triangles+=g.proto.triangles;shoots++;
      }
      for(const [key,g] of groups){
        if(epoch-g.epoch>28){release(g);groups.delete(key);continue;}
        g.geo.instanceCount=g.used;g.mesh.visible=g.used>0;
        if(!g.used)continue;
        draws++;
        for(const name of ['anchor','traits','tone','shootOrigin','shootForward','shootSide']){
          const attr=g.geo.attributes[name];attr.clearUpdateRanges?.();attr.addUpdateRange?.(0,g.used*attr.itemSize);attr.needsUpdate=true;
        }
      }
      return {fineShootClusters:shoots,fineNeedles:needles,fineLeaves:leaves,fineShootTriangles:triangles,fineShootDraws:draws};
    }
    function dispose(){
      for(const g of groups.values())release(g);
      for(const p of templates.values())p.geo.dispose();
      groups.clear();templates.clear();candidates.length=0;
    }
    return {begin,collect,finish,dispose};
  }

  const shootAttributes=`
    #ifdef CLOSE_NEEDLE_SHOOT
    attribute vec3 shootOrigin;
    attribute vec4 shootForward;
    attribute vec3 shootSide;
    #endif
  `;
  const shootTransform=`
    #ifdef CLOSE_NEEDLE_SHOOT
    mat3 shootFrame=mat3(shootSide,normalize(cross(shootForward.xyz,shootSide)),shootForward.xyz);
    vec3 treeScale=vec3(width,traits.x,width);
    localMetres=shootOrigin*treeScale+shootFrame*position*shootForward.w;
    localPosition=localMetres/treeScale;
    h=clamp(localPosition.y,0.,1.);
    vec3 metricNormal=shootFrame*normal;
    sourceNormal=normalize(metricNormal*vec3(1.,traits.x/max(.001,width),1.));
    #endif
  `;
  window.aerieCloseTreeDetail={enrich,straighten,unbend,ragged,stripLimbs,shedLimbs,groundBole,boughCards,needleTile,needleMap,barkShader,normalShader,colorShader,useShootPhoto,shootAttributes,shootTransform,makeShootPass};
})();
