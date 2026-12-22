// Simplified buildings follow footprint centers, bearings, and dimensions.
// Local aerial color is retained on pitched roofs. Piers follow mapped paths.
window.addLakesideBuildings=function addLakesideBuildings(T,scene,data,elevation,waterLevel){
  if(!data.rockwoodPart&&window.splitRockwoodBuildings?.accepts(data))return window.splitRockwoodBuildings(T,scene,data,elevation,waterLevel,addLakesideBuildings);
  const groups=new Map(),blocks=new Map(),loader=new T.TextureLoader(),step=48;
  const detail=window.makeBuildingFittings(T,scene);
  const lake=data.region==='winnipesaukee',lots=[];
  const key=(x,z)=>(x+3000)*8192+z+3000;
  const palettes=[0xc2b495,0xb5b7af,0xf4ecda,0x87958d,0xa59488,0xc8c4b5];
  const waterfrontPalettes=[0xe3d5bb,0xacb9b7,0xe5e1d5,0xa38e73,0xc3aba0,0xb9b9a4,0xb3c0be,0x8f5d4f];
  function buffer(name){
    if(!groups.has(name))groups.set(name,{pos:[],uv:[],rgb:[]});return groups.get(name);
  }
  function face(material,c,p,uv){
    const b=buffer(material);
    for(const i of (p.length===4?[0,1,2,0,2,3]:[0,1,2])){
      b.pos.push(...p[i]);b.uv.push(...uv[i]);b.rgb.push(c.r,c.g,c.b);
    }
  }
  for(const [box,rgb,profile] of data.buildings){
    const x=box.reduce((s,q)=>s+q[0],0)/4,z=box.reduce((s,q)=>s+q[1],0)/4;
    const length=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
    let j=length(box[0],box[1])>=length(box[0],box[3])?1:3;
    const l=length(box[0],box[j]),w=length(box[0],box[4-j]);
    if(w<1.4||l>130)continue;
    const dx=(box[j][0]-box[0][0])/l,dz=(box[j][1]-box[0][1])/l;
    const at=(a,b,y)=>[x+dx*a-dz*b,y,z+dz*a+dx*b];
    const rand=Math.abs(Math.sin(x*19.3+z*53.1)*4798)%1;
    const heights=box.map(([bx,bz])=>elevation(bx,bz));
    const base=Math.max(waterLevel+.18,...heights),bottom=Math.min(...heights,base)-.65;
    const wallH=profile?.[0]??(l*w>260?5.6:3.1+rand*1.5),top=base+wallH;
    if(lake)lots.push([box,base]);
    const flat=Boolean(profile?.[1]),rise=flat?.14:Math.min(4.2,w*(.17+.12*rand));
    const colors=profile?waterfrontPalettes:palettes;
    // Here the lower storey meets the detailed walls, so both use one paint box.
    const siding=new T.Color(lake?(rand>.74?0x9d8a70:[0xe9d9b9,0xc0c6b7,0x80938f,0x9d694f,0xafb5b1,0xc4ac83][Math.floor(rand*6)]):colors[Math.floor(rand*colors.length)]);
    const roof=new T.Color().setRGB(...rgb.map(v=>Math.min(.98,.45+v/255*(profile ? .84 : .77))),T.SRGBColorSpace);
    const metal=flat||rand>.81,cover=metal?'metal':'roof';
    for(const k of [-1,1]){
      const a=at(-l/2,k*w/2,bottom),b=at(l/2,k*w/2,bottom),c=at(l/2,k*w/2,top),d=at(-l/2,k*w/2,top);
      const repeats=Math.max(1,Math.round(l/(profile?4.3+rand*2.2:5)));
      // These lots are steep. A stone skirt down to the low corner read as a house
      // standing in the lake, so keep a low footing and side the walk-out storey.
      const sill=lake?Math.min(base+.24,Math.max(waterLevel,Math.min(...heights))+.45):base+.24;
      const foot_v=-.08-(base+.24-sill)/(top-base-.24)*1.08;
      const sa=at(-l/2,k*w/2,sill),sb=at(l/2,k*w/2,sill),foot=new T.Color(lake?0xc9ced3:0xe1ddd0);
      face('foundation',foot,[a,b,sb,sa],[[0,0],[l/2,0],[l/2,(sill-bottom)/2],[0,(sill-bottom)/2]]);
      face('siding',siding,[sa,sb,c,d],[[0,foot_v],[repeats,foot_v],[repeats,1],[0,1]]);
      const baseA=at(k*l/2,-w/2,bottom),baseB=at(k*l/2,w/2,bottom),e=at(k*l/2,w/2,top),f=at(k*l/2,-w/2,top),g=at(k*l/2,0,top+rise);
      const end=Math.max(1,Math.round(w/5));
      const endA=at(k*l/2,-w/2,sill),endB=at(k*l/2,w/2,sill);
      face('foundation',foot,[baseA,baseB,endB,endA],[[0,0],[w/2,0],[w/2,(sill-bottom)/2],[0,(sill-bottom)/2]]);
      face('siding',siding,[endA,endB,e,f],[[0,foot_v+.08],[end,foot_v+.08],[end,1],[0,1]]);
      if(!flat)face('siding',siding,[f,e,g],[[0,.81],[end,.81],[end/2,.98]]);
      const roofL=l/2+.38,roofW=w/2+.33;
      face(cover,roof,[at(-roofL,k*roofW,top-.1),at(roofL,k*roofW,top-.1),at(roofL,0,top+rise+.06),at(-roofL,0,top+rise+.06)],
        // Seven shingle courses per tile, each about a quarter metre.
        metal?[[0,0],[l/3.2,0],[l/3.2,roofW/2.4],[0,roofW/2.4]]:
              [[0,0],[l/2.43,0],[l/2.43,roofW/1.82],[0,roofW/1.82]]);
    }
    const shed=w<4.5||l<6.5,trim=rand>.72?0xb8c2b5:0xe1dbcb;
    const frontage=rand>.5?1:-1;
    const porchDepth=!flat&&!shed&&w>6&&l>9&&rand>.32?1.62:0;
    const porchWidth=Math.min(l*.50,5.5),doorU=l*.18;
    const chimney=(!shed&&w>4.8)?{u:l*(rand*.39-.20),v:w*.15}:null;
    if(chimney)chimney.top=top+rise*(1-2*Math.abs(chimney.v)/w)+(flat?1.08:1.42);
    const block={x,z,dx,dz,l:l/2,w:w/2,height:top+rise+.065,chimney,frontage,porchDepth,porchWidth,doorU,porchTop:base+2.80};
    // Fixed world coordinates keep the windows, porches and flues attached
    // to their surveyed roof as higher detail enters the camera's range.
    const low=Math.min(...heights),pick=k=>(rand*k)%1;
    const frame=lake?[0xe6e2d6,0xe6e2d6,0xe6e2d6,0xd9d0b8,0x46604e,0x74392f,0x34383a][Math.floor(pick(29.3)*7)]:trim;
    const wide=lake?.80+.38*pick(13.7):1,tall=lake?.86+.26*pick(7.9):1;
    // Curtains, sky in the glass, dark rooms and a few lamps.
    const pane=h=>h<.08?0xd8b276:h<.20?0xb4b0a2:h<.40?0x66767f:h<.72?0x424946:0x272d31;
    detail(x,z,(box,sash)=>{
      function fitting(a,b,y,l,h,w,tint){box(...at(a,b,y),dx,dz,l,h,w,tint);}
      for(const side of [-1,1]){
        const floors=Math.max(1,Math.min(3,Math.round(wallH/3.1)));
        fitting(0,side*w/2,top-.11,l+.10,.15,.11,trim);
        for(const u of [-l/2+.04,l/2-.04])fitting(u,side*w/2,base+wallH/2,.11,wallH,.10,trim);
        // Vary window counts by measured frontage. Sheds retain a single light.
        const rows=Math.max(1,Math.min(14,Math.floor(l/(shed?6:3.85))));
        for(let f=0;f<floors;f++)for(let i=0;i<rows;i++){
          const u=l*((i+.5)/rows-.5);
          if(f===0&&side===frontage&&Math.abs(u-doorU)<1.44)continue;
          const lit=lake?pane((rand*91.7+i*.618+f*.377+side*.21+1)%1):(i+f+Math.round(rand*15))%7===0?0x77705a:0x424946;
          sash(...at(u,side*(w/2+.07),base+.58+(f+.32)*wallH/floors),side*dx,side*dz,
            Math.min(1.85,l/rows*.50)*wide,Math.min(1.60,wallH/floors*.53)*tall,frame,lit);
        }
        // Walk-out storeys, only where the ground has fallen clear of the glass.
        if(lake&&base-low>2.3)for(let y=base-1.35;y>low+.9;y-=2.7)for(let i=0;i<rows;i++){
          const p=at(l*((i+.5)/rows-.5),side*(w/2+.07),y);
          if(elevation(p[0],p[2])<y-.95)sash(...p,side*dx,side*dz,Math.min(1.6,l/rows*.46)*wide,1.15*tall,frame,pane((rand*53.3+i*.618+y*.29)%1));
        }
        const endRows=Math.max(1,Math.min(6,Math.floor(w/3.4)));
        for(let col=0;col<endRows;col++){
          const v=w*((col+.5)/endRows-.5);
          sash(...at(side*(l/2+.07),v,base+1.68),side*dz,-side*dx,Math.min(1.42,w/endRows*.46)*wide,1.37*tall,frame,lake?pane((rand*37.9+col*.618+side*.31+1)%1):0x424946);
        }
      }
      fitting(doorU,frontage*(w/2+.085),base+1.03,1.08,2.08,.15,trim);
      fitting(doorU,frontage*(w/2+.175),base+1.0,.87,1.97,.055,rand>.5?0x444e42:0x805849);
      if(porchDepth){
        const outer=frontage*(w/2+porchDepth);
        fitting(doorU,frontage*(w/2+porchDepth*.52),base+.16,porchWidth,.24,porchDepth,0x918572);
        fitting(doorU,frontage*(w/2+porchDepth*.56),base+2.64,porchWidth+.48,.27,porchDepth+.30,0x746f65);
        fitting(doorU,outer,base+2.49,porchWidth+.28,.16,.21,trim);
        for(const pos of [-1,1])fitting(doorU+pos*(porchWidth/2-.14),outer,base+1.34,.15,2.26,.15,trim);
      }
      if(chimney){
        const {u,v,top:h}=chimney,hw=flat?1.65:.69,hd=flat?1.13:.83;
        fitting(u,v,h-.77,hw,1.55,hd,flat?0x858780:0x8a5946);
        fitting(u,v,h-.09,hw+.16,.18,hd+.16,flat?0xabb0a9:0xb2a48f);
        fitting(u,v,h+.009,hw*.66,.038,hd*.67,0x343938);
      }
    });
    const rad=Math.hypot(l,w)/2+3;
    for(let i=Math.floor((x-rad)/step);i<=Math.floor((x+rad)/step);i++)for(let k=Math.floor((z-rad)/step);k<=Math.floor((z+rad)/step);k++){
      const idx=key(i,k);if(!blocks.has(idx))blocks.set(idx,[]);blocks.get(idx).push(block);
    }
  }
  // The banks rise steeply behind the waterline and the photograph draped there
  // shows lake colour. A granite wall and a lawn give the town its edge.
  if(data.shore){
    const town=new Map(),cell=(x,z)=>key(Math.floor(x/32),Math.floor(z/32));
    for(const [box,base] of lots)box.forEach((a,i)=>{
      const b=box[(i+1)%box.length];
      for(const q of [a,[(a[0]+b[0])/2,(a[1]+b[1])/2]]){const k=cell(...q);if(!town.has(k))town.set(k,[]);town.get(k).push([...q,base]);}
    });
    const nearest=(x,z,reach)=>{
      let found=null;
      for(let i=-1;i<2;i++)for(let k=-1;k<2;k++)for(const q of town.get(cell(x+i*32,z+k*32))||[]){
        const d=Math.hypot(q[0]-x,q[1]-z);if(d<reach){reach=d;found=q;}
      }
      return found;
    };
    const ring=data.shore,samples=[];
    let area=0;
    ring.forEach((a,i)=>{const b=ring[(i+1)%ring.length];area+=a[0]*b[1]-b[0]*a[1];});
    const turn=area>0?1:-1;
    ring.forEach((a,i)=>{
      const b=ring[(i+1)%ring.length],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/5.5));
      for(let j=0;j<n;j++)samples.push([a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n]);
    });
    // Water lies inside the outline, so the land side is its outward normal.
    const section=(p,i)=>{
      const a=samples[(i+samples.length-2)%samples.length],b=samples[(i+2)%samples.length];
      const len=Math.hypot(b[0]-a[0],b[1]-a[1])||1,nx=turn*(b[1]-a[1])/len,nz=-turn*(b[0]-a[0])/len;
      // Weirs Beach keeps its sand.
      if(data.ownShore?.(p[0]+nx*4,p[1]+nz*4)||!nearest(p[0]+nx*9,p[1]+nz*9,30)||Math.hypot(p[0]+12267,p[1]+3164)<120)return null;
      return [[-.45,-.5],[-.05,.64],[.7,.66],[4.5],[9],[14,-1]].map(([d,h],j)=>{
        const x=p[0]+nx*d,z=p[1]+nz*d;
        if(j<3)return [x,waterLevel+h,z];
        if(h===-1)return [x,elevation(x,z)-.4,z];
        // Bank up towards the house floor so no gully opens under its wall.
        const house=nearest(x,z,7),fill=house?Math.min(house[2]-1.2,waterLevel+.7+d*.6):-Infinity;
        return [x,Math.max(waterLevel+.6,elevation(x,z)+.3,fill),z];
      });
    };
    const stone=new T.Color(0xe4e9ee),turf=new T.Color(0xffffff);
    let run=0,first=null,prev=null;
    for(let i=0;i<=samples.length;i++){
      const s=i<samples.length?section(samples[i],i):first;
      if(!i)first=s;
      if(s&&prev&&Math.hypot(s[1][0]-prev[1][0],s[1][2]-prev[1][2])<9){
        const u=run/2.4,v=(run+=5.5)/2.4;
        for(let j=0;j<5;j++){
          const quad=[prev[j],s[j],s[j+1],prev[j+1]];
          if(j<2)face('seawall',stone,quad,[[u,j*.5],[v,j*.5],[v,j*.5+.5],[u,j*.5+.5]]);
          else{
            // Either way round the outline runs, wind the grass to face the sky.
            const [a,b,c]=quad,up=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]),q=up<0?[quad[3],quad[2],quad[1],quad[0]]:quad;
            face('lawn',turf,q,q.map(p=>[p[0]/9,p[2]/9]));
          }
        }
      }
      prev=s;
    }
  }
  const deck=new T.Color(0xc3bdaf);
  for(const [closed,pts] of data.piers){
    const y=waterLevel+.70;
    if(closed&&pts.length>=3){
      const triangles=T.ShapeUtils.triangulateShape(pts.map(p=>new T.Vector2(...p)),[]);
      for(const tri of triangles){const corners=tri.map(i=>pts[i]);face('dock',deck,corners.map(([x,z])=>[x,y,z]),corners.map(([x,z])=>[x/3,z/3]));}
    }else for(let i=1;i<pts.length;i++){
      const [a,b]=[pts[i-1],pts[i]],dx=b[0]-a[0],dz=b[1]-a[1],d=Math.hypot(dx,dz);if(!d)continue;
      const right=.95/d,rx=dz*right,rz=-dx*right;
      const ends=[[a[0]-rx,y,a[1]-rz],[a[0]+rx,y,a[1]+rz],[b[0]+rx,y,b[1]+rz],[b[0]-rx,y,b[1]-rz]];
      face('dock',deck,ends,[[0,0],[0,1],[d/2,1],[d/2,0]]);
    }
  }
  for(const [name,b] of groups){
    const tex=name==='lawn'?mownGrass(T):loader.load(name==='foundation'||name==='seawall'?'building-fieldstone.webp':name==='siding'?'building-clapboard.webp':'lakeside-'+name+'.webp');tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;
    tex.wrapS=tex.wrapT=T.RepeatWrapping;
    const mat=new T.MeshStandardMaterial({map:tex,vertexColors:true,side:T.DoubleSide,roughness:name==='metal'?.58:.91,bumpMap:name==='siding'||name==='roof'?tex:null,bumpScale:name==='roof'?.027:.019});
    if(name==='foundation'||name==='seawall')scene.userData.buildingLight.finish(mat,'fieldstone',2.08);
    if(name==='lawn')Object.assign(mat,{polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
    // Ten lap boards per tile, 185 mm exposed, as milled clapboard is.
    if(name==='siding')scene.userData.buildingLight.finish(mat,'clapboard',1.85);
    const geo=new T.BufferGeometry();
    for(const [k,attr,n] of [['position',b.pos,3],['uv',b.uv,2],['color',b.rgb,3]])geo.setAttribute(k,new T.Float32BufferAttribute(attr,n));
    geo.computeVertexNormals();geo.computeBoundingSphere();const mesh=new T.Mesh(geo,mat);
    // Mown grass shades evenly; the strip's own facets would read as folds.
    if(name==='lawn'){const n=geo.attributes.normal;for(let i=0;i<n.count;i++)n.setXYZ(i,0,1,0);mat.side=T.FrontSide;}mesh.name='Lakeside '+name;scene.add(mesh);
  }
  return (x,z)=>{
    let y=-Infinity;
    for(const b of blocks.get(key(Math.floor(x/step),Math.floor(z/step)))||[]){
      const dx=x-b.x,dz=z-b.z;
      const u=dx*b.dx+dz*b.dz,v=dz*b.dx-dx*b.dz;
      if(Math.abs(u)<=b.l+.5&&Math.abs(v)<=b.w+.5)y=Math.max(y,b.height);
      if(b.chimney&&Math.abs(u-b.chimney.u)<.93&&Math.abs(v-b.chimney.v)<.72)y=Math.max(y,b.chimney.top+.04);
      if(b.porchDepth&&Math.abs(u-b.doorU)<b.porchWidth*.5+.24&&v*b.frontage>b.w&&v*b.frontage<b.w+b.porchDepth+.28)y=Math.max(y,b.porchTop);
    }
    return y;
  };
};

// Grown here so the shore strip costs no download: clumps, blades and bare patches.
function mownGrass(T){
  const n=128,data=new Uint8Array(n*n*4),hash=(x,y)=>Math.abs(Math.sin(x*127.1+y*311.7)*43758.5453)%1;
  const value=(x,y,cells)=>{
    const u=x/n*cells,v=y/n*cells,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,at=(p,q)=>hash(p%cells,q%cells);
    return (at(i,j)*(1-a)+at(i+1,j)*a)*(1-b)+(at(i,j+1)*(1-a)+at(i+1,j+1)*a)*b;
  };
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const tone=.80+.34*value(x,y,7)+.22*(value(x,y,31)-.5)+.20*(hash(x,y)-.5),dry=Math.max(0,value(x+41,y+17,5)-.58)*1.8;
    [86+44*dry,108+18*dry,58+12*dry].forEach((c,k)=>data[4*(y*n+x)+k]=Math.max(0,Math.min(255,c*tone)));
    data[4*(y*n+x)+3]=255;
  }
  const tex=new T.DataTexture(data,n,n,T.RGBAFormat);
  Object.assign(tex,{magFilter:T.LinearFilter,minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true,needsUpdate:true});
  return tex;
}
