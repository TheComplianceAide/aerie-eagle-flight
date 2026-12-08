// Recorded settlement footprints. Roof profiles and joinery supply typological detail
// where building heights and roof tags are absent from the OpenStreetMap record.
(() => {
  const surveys=new Map(),binSize=40;
  const resolve=name=>window.aerieAssetURL?.('world-buildings/districts/'+name)||'world-buildings/districts/'+name;
  const key=(x,z)=>Math.floor(x/binSize)+','+Math.floor(z/binSize);
  function inside(r,x,z){let ok=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[j],b=r[i];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])ok=!ok;}return ok;}
  window.prepareParkSettlements=async reg=>{
    if(surveys.has(reg))return;
    const response=await fetch(resolve(reg+'.json'));if(!response.ok)throw Error('Missing '+reg+' settlement survey');
    const sites=await response.json(),cells=new Map();
    for(const site of sites)for(const rec of site.records){
      const xs=rec.r.map(p=>p[0]),zs=rec.r.map(p=>p[1]);
      rec.bounds=[Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)];
      const [l,t,r,b]=rec.bounds;
      for(let x=Math.floor(l/binSize);x<=Math.floor(r/binSize);x++)for(let z=Math.floor(t/binSize);z<=Math.floor(b/binSize);z++){
        const k=x+','+z;if(!cells.has(k))cells.set(k,[]);cells.get(k).push(rec);
      }
    }
    surveys.set(reg,{sites,cells});
  };
  function footprint(reg,x,z){const candidates=surveys.get(reg)?.cells.get(key(x,z));return candidates?.find(o=>x>=o.bounds[0]&&x<=o.bounds[2]&&z>=o.bounds[1]&&z<=o.bounds[3]&&inside(o.r,x,z));}
  window.parkSettlementElevation=(reg,x,z,stock)=>{
    const sites=surveys.get(reg)?.sites;
    if(!sites)return stock;
    for(const site of sites){
      const [l,t,r,b]=site.bounds,dtm=site.dtm;
      if(!dtm||x<l||x>r||z<t||z>b)continue;
      const u=Math.min(dtm.w-1.00001,(x-l)/(r-l)*(dtm.w-1)),v=Math.min(dtm.h-1.00001,(z-t)/(b-t)*(dtm.h-1));
      const ix=Math.floor(u),iz=Math.floor(v),fx=u-ix,fz=v-iz,k=iz*dtm.w+ix;
      const y=((dtm.v[k]*(1-fx)+dtm.v[k+1]*fx)*(1-fz)+(dtm.v[k+dtm.w]*(1-fx)+dtm.v[k+dtm.w+1]*fx)*fz)*.1;
      const blend=Math.min(1,Math.min(x-l,r-x,z-t,b-z)/22);
      return stock+(y-stock)*blend*blend*(3-2*blend);
    }
    return stock;
  };
  window.parkBuildingAt=(reg,x,z)=>Boolean(footprint(reg,x,z));
  window.installParkSettlements=async function(T,scene,world){
    const reg=world.region,{sites}=surveys.get(reg),report=[],stats={buildings:0,windows:0,dormers:0,localities:report};
    const root=new T.Group();root.name='Mapped park settlements';scene.add(root);
    const color=new T.Color(),length=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
    const maps={};
    for(const [name,url] of Object.entries({board:'building-boards.webp',stone:'building-fieldstone.webp'})){
      const tex=new T.TextureLoader().load(window.aerieAssetURL?.(url)||url);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;maps[name]=tex;
    }
    const solid={};for(const k of ['board','stone','paint','glass']){
      solid[k]=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:k==='glass'?.28:.88,map:maps[k]||null,metalness:k==='glass'?.14:0});
    }
    if(reg==='acadia')solid.warm=new T.MeshStandardMaterial({color:0xf4ce94,emissive:0xffc080,emissiveIntensity:.73,roughness:.38,side:T.DoubleSide});
    for(const site of sites){
      const ortho=await new T.TextureLoader().loadAsync(resolve(site.photo));ortho.colorSpace=T.SRGBColorSpace;ortho.anisotropy=8;
      const [l,t,r,b]=site.bounds,uv=(x,z)=>[(x-l)/(r-l),1-(z-t)/(b-t)],roofMat=new T.MeshStandardMaterial({map:ortho,vertexColors:true,side:T.DoubleSide,roughness:.84});
      // The terrain photograph carries streets, building aprons, paths and local
      // vegetation. Feather its edge into the existing world terrain.
      const groundPositions=[],groundUv=[],groundColors=[],groundIndex=[];
      const step=reg==='swiss'?10:8,cols=Math.ceil((r-l)/step)+1,rows=Math.ceil((b-t)/step)+1;
      for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
        const u=i/(cols-1),v=j/(rows-1),x=l+(r-l)*u,z=t+(b-t)*v;
        const fade=Math.max(0,Math.min(1,Math.min(x-l,r-x,z-t,b-z)/20));
        groundPositions.push(x,world.elevation(x,z)+.22,z);groundUv.push(u,1-v);groundColors.push(1,1,1,fade);
        if(j<rows-1&&i<cols-1){const n=j*cols+i;groundIndex.push(n,n+cols,n+1,n+1,n+cols,n+cols+1);}
      }
      const groundGeo=new T.BufferGeometry();groundGeo.setAttribute('position',new T.Float32BufferAttribute(groundPositions,3));
      groundGeo.setAttribute('uv',new T.Float32BufferAttribute(groundUv,2));groundGeo.setAttribute('color',new T.Float32BufferAttribute(groundColors,4));
      groundGeo.setIndex(groundIndex);groundGeo.computeVertexNormals();
      const ground=new T.Mesh(groundGeo,new T.MeshLambertMaterial({map:ortho,vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
      ground.name=site.name+' · mapped streets and building grounds';ground.renderOrder=-1;root.add(ground);
      const cells=new Map();
      function bucket(cx,cz,mat){const k=Math.floor(cx/130)+','+Math.floor(cz/130)+','+mat;if(!cells.has(k))cells.set(k,{mat,p:[],c:[],u:[]});return cells.get(k);}
      for(const rec of site.records){
        const ring=rec.r, edges=ring.map((p,i)=>[length(p,ring[(i+1)%ring.length]),p,ring[(i+1)%ring.length]]).sort((a,b)=>b[0]-a[0]);
        const [long,A,B]=edges[0];if(long<.25)continue;
        const [dx,dz]=[(B[0]-A[0])/long,(B[1]-A[1])/long],coords=ring.map(([x,z])=>[x*dx+z*dz,-x*dz+z*dx]);
        const us=coords.map(p=>p[0]),vs=coords.map(p=>p[1]),lo=Math.min(...us),hi=Math.max(...us),vs0=Math.min(...vs),vs1=Math.max(...vs),mid=(vs0+vs1)/2;
        const cx=(rec.bounds[0]+rec.bounds[2])/2,cz=(rec.bounds[1]+rec.bounds[3])/2,vOf=(x,z)=>-x*dz+z*dx;
        const frame=(u,y,v)=>[u*dx-v*dz,y,u*dz+v*dx];
        const grade=ring.map(([x,z])=>world.elevation(x,z)).sort((a,b)=>a-b),floor=grade[Math.floor(grade.length*.60)]+.16;
        const town=reg==='acadia'||reg==='moosehead',hangar=rec.u==='hangar',park=!town,tent=rec.u==='tent'||(site.name==='Curry Village'&&rec.a<33),shelter=rec.u==='roof',isLodge=/Crater Lake Lodge|Ahwahnee Hotel/.test(rec.n);
        const floors=rec.l|| (isLodge?4:hangar?1:tent||rec.a<75?1:town?(rec.a>680?4:rec.a>100?2:1):rec.a>500?2:1);
        const flat=rec.s==='flat'||(!park&&(rec.u==='retail'||rec.u==='commercial'||rec.a>1400));
        const rise=flat?.26:Math.min(isLodge?8:5.9,Math.max(1.0,(vs1-vs0)*(tent?.48:.30)));
        const eave=floor+(hangar?Math.min(9.8,4.1+Math.sqrt(rec.a)*.087):rec.h?Math.max(2.2,rec.h-rise):tent?1.8:Math.min(20,floors*(park?2.9:3.16)));
        const profile=(x,z)=>eave+rise*(1-Math.min(1,Math.abs(vOf(x,z)-mid)/Math.max(.25,(vs1-vs0)/2)));
        rec.clear=profile;
        const id=Number(rec.i),wallColor=hangar?0xa7a69a:tent?0xd2c9aa:town?[0x9a5c47,0xd2c9ad,0xc7c9b9,0xb09c7e,0xa6b7ae][id%5]:[0x8b7360,0x8d795f,0x75654f,0xa18e72][id%4];
        const trim=tent?0xb1a68b:park?0x6d5845:0xdbd8c2;
        function face(m,arr,c=0xffffff,custom){
          const dest=bucket(cx,cz,m);color.setHex(c);const order=arr.length===3?[0,1,2]:[0,1,2,0,2,3];
          const ab=arr[1].map((v,i)=>v-arr[0][i]),len=Math.max(.001,Math.hypot(ab[0],ab[2]));
          for(const i of order){const [x,y,z]=arr[i];dest.p.push(x,y,z);dest.c.push(color.r,color.g,color.b);dest.u.push(...(custom?custom(x,z):[(x*ab[0]+z*ab[2])/(len*3.3),y/3.3]));}
        }
        const orientation=Math.sign(ring.reduce((v,a,i)=>{const b=ring[(i+1)%ring.length];return v+a[0]*b[1]-b[0]*a[1];},0));
        for(let i=0;i<ring.length;i++){
          const a=ring[i],e=ring[(i+1)%ring.length],span=length(a,e);if(span<.1)continue;
          const x=(e[0]-a[0])/span,z=(e[1]-a[1])/span,ex=orientation*z,ez=-orientation*x;
          const P=(u,y,depth=0)=>[a[0]+x*u+ex*depth,y,a[1]+z*u+ez*depth];
          const panel=(m,c,u0,y0,u1,y1,d)=>face(m,[P(u0,y0,d),P(u1,y0,d),P(u1,y1,d),P(u0,y1,d)],c);
          if(shelter){panel('board',trim,0,floor,.27,eave,0);continue;}
          panel(isLodge?'stone':'board',wallColor,0,Math.min(grade[0]-.52,floor-.6),span,eave,0);
          const ha=profile(...a),hb=profile(...e),va=vOf(...a)-mid,vb=vOf(...e)-mid;
          if(va*vb<0){const u=span*va/(va-vb);face('board',[P(0,eave),P(u,eave),P(u,eave+rise),P(0,ha)],wallColor);face('board',[P(u,eave),P(span,eave),P(span,hb),P(u,eave+rise)],wallColor);}
          else face('board',[P(0,eave),P(span,eave),P(span,hb),P(0,ha)],wallColor);
          panel('paint',trim,0,eave-.19,span,eave+.03,.09);
          if(tent){
            if(span<2)continue;
            if(i%2===0){panel('board',0x705c46,span*.39,floor,span*.61,eave-.12,.09);}
            continue;
          }
          if(hangar){
            const outward=ex+ez;
            for(let u=.32;u<span;u+=.67)panel('paint',0xb7b6ad,u-.040,floor,u+.040,eave-.19,.055);
            if(span>7&&outward>-.1){
              const doorHalf=Math.min(span*.43,15),center=span*.5,lo=center-doorHalf,hi=center+doorHalf;
              panel('paint',0x535a59,lo-.14,floor,hi+.14,eave-.34,.10);
              panel('paint',id%3?0x9a9e99:0x9c887b,lo,floor+.07,hi,eave-.55,.14);
              for(let seam=lo+1.9;seam<hi;seam+=1.9)panel('paint',0x727a75,seam-.035,floor+.08,seam+.035,eave-.58,.16);
              panel('glass',0x506265,lo+.16,eave-2.1,hi-.16,eave-1.62,.18);
            }
            continue;
          }
          const bays=Math.min(28,Math.floor(span/(reg==='acadia'?3.4:4.4)));
          for(let row=0;row<floors;row++)for(let k=0;k<bays;k++){
            const u=span*(k+.5)/bays,band=(eave-floor)/floors,bot=floor+row*band+Math.min(.78,band*.24),top=Math.min(eave-.26,bot+band*.55);
            const storefront=town&&row===0&&['commercial','retail','hotel'].includes(rec.u)&&span>8;
            if(storefront&&k%3===0){
              const half=Math.min(1.68,span/bays*.44),shade=(id%3===0?0x865443:id%3===1?0x65766d:0xac966e);
              face('paint',[P(u-half,top+.35,.12),P(u+half,top+.35,.12),P(u+half,top-.08,1.0),P(u-half,top-.08,1.0)],shade);
            }
            const half=storefront?Math.min(1.4,span/bays*.41):Math.min(.78,span/bays*.23),door=row===0&&k===Math.floor(bays/2)&&span>5&&i%3===0;
            panel('paint',trim,u-half-.12,door?floor:bot-.08,u+half+.12,top+.10,.075);
            panel(reg==='acadia'&&!door&&(id+row*3+k*7)%11<4?'warm':'glass',door?0x4b514b:((id+k+row)%3===0?0x779398:0x475c62),u-half,door?floor+.10:bot,u+half,top,.105);
            panel('paint',trim,u-.028,door?floor+.16:bot,u+.028,top,.13);stats.windows++;
          }
        }
        // Split each roof polygon at its ridge, including concave footprints, so
        // the inclined planes meet at a continuous, geographically mapped ridge.
        const cut=(poly,sgn)=>{const out=[];for(let j=0;j<poly.length;j++){const a=poly[j],q=poly[(j+1)%poly.length],av=(vOf(...a)-mid)*sgn,bv=(vOf(...q)-mid)*sgn;if(av>=0)out.push(a);if((av<0)!==(bv<0)){const f=av/(av-bv);out.push([a[0]+(q[0]-a[0])*f,a[1]+(q[1]-a[1])*f]);}}return out;};
        const tr=T.ShapeUtils.triangulateShape(ring.map(p=>new T.Vector2(...p)),[]);
        for(const tri of tr)for(const s of [-1,1]){const pts=cut(tri.map(i=>ring[i]),s);for(let j=1;j<pts.length-1;j++){const p=[pts[0],pts[j],pts[j+1]];face('roof',p.map(([x,z])=>[x,profile(x,z)+.09,z]),0xffffff,uv);}}
        if(isLodge){
          for(const vSide of [-1,1])for(let i=1;i<Math.min(10,Math.floor((hi-lo)/5));i++){
            const u=lo+(hi-lo)*i/Math.min(10,Math.floor((hi-lo)/5)),v=mid+vSide*(vs1-vs0)*.36,foot=frame(u,0,v);
            if(!inside(ring,foot[0],foot[2]))continue;
            const y=profile(foot[0],foot[2]),P=(uu,yy,vv)=>frame(u+uu,yy,v+vv*vSide);
            face('board',[P(-1,y-.33,.6),P(1,y-.33,.6),P(1,y+1.54,.6),P(-1,y+1.54,.6)],wallColor);
            face('glass',[P(-.68,y+.12,.64),P(.68,y+.12,.64),P(.68,y+1.32,.64),P(-.68,y+1.32,.64)],0x53696a);
            for(const side of [-1,1])face('board',[P(side*1.15,y+1.57,.85),P(0,y+2.38,.85),P(0,y+2.38,-2.2),P(side*1.15,y+1.57,-2.2)],0x685a4d);stats.dormers++;
          }
        }
        stats.buildings++;
      }
      for(const batch of cells.values()){
        const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(batch.p,3));geo.setAttribute('color',new T.Float32BufferAttribute(batch.c,3));geo.setAttribute('uv',new T.Float32BufferAttribute(batch.u,2));geo.computeVertexNormals();geo.computeBoundingSphere();
        const m=new T.Mesh(geo,batch.mat==='roof'?roofMat:solid[batch.mat]);m.name=site.name+' · '+batch.mat;m.receiveShadow=true;root.add(m);
      }
      report.push({name:site.name,count:site.records.length});
    }
    return {stats,clearance(x,z){return footprint(reg,x,z)?.clear?.(x,z)??-Infinity;}};
  };
})();
