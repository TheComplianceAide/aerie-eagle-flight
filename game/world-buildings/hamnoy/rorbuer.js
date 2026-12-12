// The six bridge-facing rorbuer and the decks in Eric Kilby's 2023 photograph.
// Positions and long axes come from the game's OSM footprint table.
window.makeEliassenCabins=function makeEliassenCabins(T,group,ground){
  const ids=[99,100,101,14,30,27];
  const inputs=new Map(),decks=[],batches=[[],[],[],[],[]];
  const lightOffsets=[];let porch=null;
  const color=new T.Color();
  function polygon(m,pts,colorHex,uv){
    color.setHex(colorHex);
    const data=batches[m],j=pts.length===3?[0,1,2]:[0,1,2,0,2,3];
    for(const k of j)data.push(...pts[k],...(uv?.[k]||[0,0]),color.r,color.g,color.b);
    if(m===1)for(const k of j){
      const p=pts[k];
      lightOffsets.push(p[0]-porch[0],p[1]-porch[1],p[2]-porch[2]);
    }
  }
  const dist=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
  const point=(p,q,t)=>p.map((x,i)=>x+(q[i]-x)*t);
  const up=(p,d)=>[p[0],p[1]+d,p[2]];
  function post(a,b,w,thick,tint){
    const va=new T.Vector3(...a),vb=new T.Vector3(...b),dir=vb.clone().sub(va).normalize();
    const side=new T.Vector3().crossVectors(dir,Math.abs(dir.y)>.92?new T.Vector3(1,0,0):new T.Vector3(0,1,0)).normalize().multiplyScalar(w*.5);
    const second=new T.Vector3().crossVectors(side,dir).normalize().multiplyScalar(thick*.5);
    const ring=(o)=>[[-1,-1],[-1,1],[1,1],[1,-1]].map(([u,v])=>o.clone().addScaledVector(side,u).addScaledVector(second,v).toArray());
    const lo=ring(va),hi=ring(vb);
    for(let k=0;k<4;k++)polygon(0,[lo[k],lo[(k+1)%4],hi[(k+1)%4],hi[k]],tint);
    polygon(0,hi,tint);
  }
  function model(i,record,base,hStock,rStock){
    if(!ids.includes(i))return null;
    const [x,z,len,width,yaw]=record;const l=len/2,w=width/2;
    const sign=Math.cos(yaw)<0?1:-1,c=sign*Math.cos(yaw),s=sign*Math.sin(yaw);
    const P=(u,y,v)=>[x+c*u-s*v,base+y,z+s*u+c*v];
    const h=i===27?2.35:i===30||i===14?2.65:2.55;
    const rise=i===27?1.90:width*.275;
    const facePaint=0xfff9f0,ivory=0xf5eee0,redRail=0x87372a,aged=0x675343;
    const board=(a,b,d,e,tint=facePaint)=>{
      const L=dist(a,b)/2.25,H=dist(a,e)/2.65;
      polygon(1,[a,b,d,e],tint,[[0,0],[L,0],[L,H],[0,H]]);
    };
    const beam=(u,y,v,U,Y,V,a,b,col)=>post(P(u,y,v),P(U,Y,V),a,b,col);
    // Arrays run left to right when viewed from the fjord. Two of the middle
    // cottages have their entrance on the gable facing the red-railed deck.
    const facades={
      99:[[-.44,'small'],[.47,'small']],100:[[-.51,'small'],[.50,'wide']],
      101:[[.53,'small']],14:[[-.52,'wide'],[.48,'door']],
      30:[[-.50,'door'],[.48,'wide']],27:[[-.57,'wide'],[.55,'wide']]
    };
    // Inferred fittings on the existing decks. The lamp and its pool on the
    // painted boards share a world-space origin, even on rotated gables.
    const hook=i===101?.39*w:0;
    porch=P(l+.19,2.09,hook);
    if(i!==27){
      beam(l,2.26,hook,l+.24,2.26,hook,.065,.07,0x31363a);
      for(let n=0;n<10;n++){
        const arc=(k,y,r)=>P(l+.19+r*Math.cos(k*Math.PI/5),y,hook+r*Math.sin(k*Math.PI/5));
        polygon(0,[arc(n,2.26,.05),arc(n+1,2.26,.05),arc(n+1,2.17,.18),arc(n,2.17,.18)],0x273133);
        polygon(4,[arc(n,2.17,.081),arc(n+1,2.17,.081),arc(n+1,2.01,.064),arc(n,2.01,.064)],0xffedb6);
      }
    }else porch=[x,base+100,z];
    const front=facades[i].map(([pos,type])=>{
      const half=type==='wide'?.68:type==='door'?.49:.48,center=-pos*w;
      return {type,left:center-half,right:center+half,low:type==='door'?.07:.78,top:type==='door'?2.03:1.92};
    });
    function rect(face,a,b,y,Y,depth,tint,m=0){
      polygon(m,[face(a,y,depth),face(b,y,depth),face(b,Y,depth),face(a,Y,depth)],tint);
    }
    function wall(a,b,face,windows){
      const postAt=(u,y,U,Y,d,w,tint)=>post(face(u,y,d),face(U,Y,d),w,w,tint);
      const xs=[a,...windows.flatMap(q=>[q.left,q.right]),b].sort((a,b)=>a-b);
      const ys=[...new Set([0,...windows.flatMap(q=>[q.low,q.top]),h])].sort((a,b)=>a-b);
      for(let k=1;k<xs.length;k++)for(let j=1;j<ys.length;j++){
        const x0=xs[k-1],x1=xs[k],y0=ys[j-1],y1=ys[j];
        if(windows.some(q=>x0>=q.left&&x1<=q.right&&y0>=q.low&&y1<=q.top))continue;
        const uv=[[x0/2.25,y0/2.65],[x1/2.25,y0/2.65],[x1/2.25,y1/2.65],[x0/2.25,y1/2.65]];
        polygon(1,[face(x0,y0,0),face(x1,y0,0),face(x1,y1,0),face(x0,y1,0)],facePaint,uv);
      }
      for(let u=a+.14;u<b;u+=.225){
        const spans=[0,h,...windows.filter(q=>u>q.left-.05&&u<q.right+.05).flatMap(q=>[q.low,q.top])].sort((a,b)=>a-b);
        for(let k=1;k<spans.length;k++){
          const low=spans[k-1],top=spans[k],mid=(low+top)/2;
          if(windows.some(q=>u>q.left-.05&&u<q.right+.05&&mid>q.low&&mid<q.top))continue;
          const shade=k%2?0x9c3c2f:0x97372d;
          // Shallow folded seams project from the main dark painted boards.
          polygon(0,[face(u-.014,low,0),face(u+.004,low,.018),face(u+.004,top,.018),face(u-.014,top,0)],shade);
          polygon(0,[face(u+.004,low,.018),face(u+.018,low,0),face(u+.018,top,0),face(u+.004,top,.018)],0x883426);
        }
      }
      for(const q of windows){
        const {left:A,right:B,low:y,top:Y,type}=q;
        for(const [x0,y0,x1,y1] of [[A,y,B,y],[B,y,B,Y],[B,Y,A,Y],[A,Y,A,y]]){
          polygon(0,[face(x0,y0,0),face(x1,y1,0),face(x1,y1,-.12),face(x0,y0,-.12)],0x86645a);
          postAt(x0,y0,x1,y1,.009,.095,ivory);
        }
        if(type==='door'){rect(face,A,B,y,Y,-.122,0xd3cec3);rect(face,A+.16,B-.16,y+.61,Y-.13,-.115,0x536373,3);postAt(B-.11,.92,B-.11,1.00,-.075,.036,0x4f453e);}
        else {
          const lit=i!==27&&(type==='wide'||(i===101&&b===w)||(i===99&&A<0));
          polygon(lit?4:3,[face(A,y,-.12),face(B,y,-.12),face(B,Y,-.12),face(A,Y,-.12)],lit?(i%2?0xffc590:0xffdba7):0xffffff,[[0,0],[1,0],[1,1],[0,1]]);
          postAt((A+B)/2,y,(A+B)/2,Y,-.084,.065,ivory);
          postAt(A,y+(Y-y)*.49,B,y+(Y-y)*.49,-.085,.044,ivory);
          if(type==='wide')postAt(A,y+(Y-y)*.74,B,y+(Y-y)*.74,-.085,.036,ivory);
          postAt(A-.07,y-.035,B+.07,y-.035,.038,.10,ivory);
        }
      }
    }
    const gable=(end,details)=>{
      const S=Math.sign(end),F=(v,y,d)=>P(end+S*d,y,v);
      wall(-w,w,F,details);
      polygon(1,[F(-w,h,0),F(w,h,0),F(0,h+rise,0)],facePaint,[[-w/2.25,h/2.65],[w/2.25,h/2.65],[0,(h+rise)/2.65]]);
      for(const v of [-w,w])post(F(v,0,.01),F(v,h,.01),.11,.11,ivory);
      for(const v of [-1,1])post(F(v*(w+.18),h-.09,.23),F(0,h+rise,.23),.135,.14,ivory);
    };
    gable(l,front);gable(-l,[]);
    for(const v of [-w,w]){
      const S=Math.sign(v),F=(u,y,d)=>P(u,y,v+S*d);
      wall(-l,l,F,[-.49,.43].map((k,idx)=>({type:idx?'wide':'small',left:k*l-.52,right:k*l+.52,low:.83,top:1.91})));
      const L=(len+.45)/2.20,W=(w+.19)/1.9;
      polygon(2,[P(-l-.22,h-.07,v+S*.19),P(l+.22,h-.07,v+S*.19),P(l+.22,h+rise+.08,0),P(-l-.22,h+rise+.08,0)],i===27?0xe8dfd2:i===30?0x757271:0x96908b,[[0,0],[L,0],[L,W],[0,W]]);
      beam(-l-.25,h-.08,v+S*.18,l+.25,h-.08,v+S*.18,.135,.16,0xc1b4a2);
    }
    if(i===14||i===27){
      const a=-l*.85,b=-l*.15,inner=-w+.05,out=-w-1.20;
      board(P(a,0,out),P(b,0,out),P(b,2.12,out),P(a,2.12,out));board(P(b,0,out),P(b,0,inner),P(b,2.4,inner),P(b,2.12,out));
      polygon(2,[P(a-.11,2.1,out-.13),P(b+.11,2.1,out-.13),P(b+.11,2.43,inner),P(a-.11,2.43,inner)],0xc1bbb1,[[0,0],[1,0],[1,1],[0,1]]);
      for(const u of [a,b])beam(u,0,out,u,2.12,out,.10,.10,ivory);
    }
    const vertical=(u,v,hgt)=>{
      const top=P(u,0,v);return [top[0],Math.min(ground(top[0],top[2])-.17,top[1]-.22),top[2]];
    };
    for(const u of [-l+.25,0,l-.22]){
      for(const v of [-w+.28,w-.28]){const b=vertical(u,v);post(b,P(u,-.035,v),.20,.20,aged);}
      for(const v of [-w+.28,w-.28]){const dest=-v;post(vertical(u,v),P(u,-.11,dest),.11,.16,0x6a5b48);}
      beam(u,-.15,-w+.05,u,-.15,w-.05,.24,.23,0x54483b);
    }
    inputs.set(i,{id:i,P,l,w,h,rise,base,x,z,s,c});return {h,rise};
  }
  function decking(a,b,rails,red){
    const diff=new T.Vector3(b[0]-a[0],0,b[2]-a[2]),len=diff.length();diff.normalize();
    const nx=-diff.z,nz=diff.x,wide=.83;
    const Q=(t,v,d=0)=>{const p=point(a,b,t);return [p[0]+nx*v,p[1]+d,p[2]+nz*v];};
    const groundAt=p=>[p[0],Math.min(p[1]-.20,ground(p[0],p[2])-.2),p[2]];
    const n=Math.ceil(len/.215);
    for(let k=0;k<n;k++){
      const t=k/n,Tt=(k+.975)/n;
      const pigment=[0x937858,0xa18b68,0x9d8868,0x958062][k%4];
      polygon(0,[Q(t,-wide),Q(Tt,-wide),Q(Tt,wide),Q(t,wide)],pigment);
    }
    for(const v of [-wide,wide]){
      post(Q(0,v,-.12),Q(1,v,-.12),.19,.23,0x756049);
      const spans=Math.max(1,Math.ceil(len/2.1));
      for(let j=0;j<=spans;j++){
        const p=Q(j/spans,v);post(groundAt(p),Q(j/spans,v,.025),.15,.15,0x61523f);
        if(rails&&(rails!=='outer'||v===-wide))post(p,Q(j/spans,v,.83),.080,.080,red?0x973e32:0x917655);
        if(j<spans&&j%2===0)post(groundAt(p),Q((j+1)/spans,v,-.18),.10,.12,0x716048);
      }
      if(rails&&(rails!=='outer'||v===-wide))for(const y of [.31,.58,.84])post(Q(0,v,y),Q(1,v,y),.068,.075,red?0x9d4437:0xa18761);
    }
    decks.push({a,b,wide});
  }
  function finish(){
    const all=ids.map(i=>inputs.get(i));
    if(all.some(x=>!x))throw Error('Incomplete Hamnøy controls');
    for(const c of all.filter(k=>k.id!==27)){
      const u=c.l+.80, start=c.P(u,.016,-c.w),end=c.P(u,.016,c.w);
      decking(start,end,'outer',[14,30].includes(c.id));
      if([99,101,14].includes(c.id)){
        // A striped flotation ring hung just outside the existing rail.
        const rim=(n,k)=>{
          const a=n*Math.PI/16,b=k*Math.PI/3,r=.334+.079*Math.sin(b);
          return c.P(u+.96+.079*Math.cos(b),.47+r*Math.sin(a),c.w*.45+r*Math.cos(a));
        };
        for(let n=0;n<32;n++)for(let k=0;k<6;k++)
          polygon(0,[rim(n,k),rim(n+1,k),rim(n+1,k+1),rim(n,k+1)],n%8<2?0xfff3dc:0xff4e19);
      }
    }
    // A short inferred timber walk on the landward slope. Fit each landing
    // to the terrain and reuse the same deck segments for flight clearance.
    const walk=[99,100,101].map(id=>{
      const cabin=inputs.get(id),rear=cabin.P(-cabin.l,.025,0);
      const p=cabin.P(-cabin.l-2.65,0,0);
      p[1]=ground(p[0],p[2])+.18;
      decking(rear,p,false,false);
      return p;
    });
    for(let j=1;j<walk.length;j++){
      const a=walk[j-1],b=walk[j],steps=Math.ceil(dist(a,b)/2);
      let last=a;
      for(let n=1;n<=steps;n++){
        const p=point(a,b,n/steps);
        p[1]=ground(p[0],p[2])+.18;
        decking(last,p,'outer',false);
        last=p;
      }
    }
    // The photo shows a single continuous red-railed span between the
    // two center cabins. The first three have separate weathered balconies.
    const c=inputs.get(14),d=inputs.get(30);decking(c.P(c.l+.80,.016,-c.w),d.P(d.l+.80,.016,d.w),true,true);
    for(const idx of [14,30]){const c=inputs.get(idx);decking(c.P(-c.l-1,.015,-c.w-.82),c.P(c.l+.83,.015,-c.w-.82),false,false);}
    const far=inputs.get(27);decking(d.P(-d.l+1,.01,-d.w),far.P(-far.l+.3,.01,far.w),true,true);
    for(let k=0;k<batches.length;k++){
      const data=batches[k],g=new T.BufferGeometry(),pos=[],uv=[],col=[];
      for(let j=0;j<data.length;j+=8){pos.push(...data.slice(j,j+3));uv.push(...data.slice(j+3,j+5));col.push(...data.slice(j+5,j+8));}
      g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.computeVertexNormals();g.computeBoundingSphere();
      const material=k===3?new T.MeshStandardMaterial({vertexColors:true,roughness:.27,metalness:.16,side:T.DoubleSide}):new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
      if(k===1||k===2){const map=new T.TextureLoader().load(k===1?'world-buildings/hamnoy/eliassen-painted-timber.webp':'world-buildings/hamnoy/eliassen-roof.webp');map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;map.wrapS=map.wrapT=T.RepeatWrapping;material.map=map;}
      if(k===3){const win=new T.TextureLoader().load('world-buildings/hamnoy/eliassen-window.webp');win.colorSpace=T.SRGBColorSpace;material.map=win;material.envMapIntensity=.65;}
      if(k===1){
        g.setAttribute('lampOffset',new T.Float32BufferAttribute(lightOffsets,3));
        material.onBeforeCompile=shader=>{
          shader.vertexShader='attribute vec3 lampOffset; varying vec3 toLamp;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n toLamp=lampOffset;');
          shader.fragmentShader='varying vec3 toLamp;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
            float dist2=dot(toLamp,toLamp);
            float shade=1.-smoothstep(-.24,.17,toLamp.y);
            outgoingLight+=diffuseColor.rgb*(vec3(.23,.127,.094)+vec3(2.4,1.17,.48)*shade/(.23+dist2*.94));
            #include <opaque_fragment>`);
        };
      }
      if(k===3)group.userData.buildingLight?.glaze(material,.92);
      if(k===4){
        // Curtains live in each recessed pane's UVs. The lamp lenses have
        // no UV span, so they use the bright center without the fabric.
        material.onBeforeCompile=shader=>{
          shader.vertexShader='varying vec2 roomUV;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n roomUV=uv;');
          shader.fragmentShader='varying vec2 roomUV;\n'+shader.fragmentShader.replace('#include <tonemapping_fragment>',`
            vec2 q=roomUV;
            float edge=abs(q.x-.5);
            float pleat=.42+.25*sin(57.*q.x+q.y*.8);
            float linen=mix(1.,pleat,smoothstep(.27,.32,edge-.07*q.y));
            float glow=.22+.76*exp(-5.*dot(q-vec2(.37,.42),q-vec2(.37,.42)));
            gl_FragColor.rgb+=diffuseColor.rgb*(all(equal(q,vec2(0.)))?2.4:glow*linen);
            #include <tonemapping_fragment>`);
        };
      }
      const mesh=new T.Mesh(g,material);mesh.receiveShadow=true;mesh.name='Eliassen cabin '+['timber framing and decks','board siding','corrugated roofs','recessed glass','lamplit rooms'][k];group.add(mesh);
    }
  }
  function deckTop(x,z){
    let y=-Infinity;
    for(const {a,b,wide} of decks){
      const dx=b[0]-a[0],dz=b[2]-a[2],l=dx*dx+dz*dz,t=((x-a[0])*dx+(z-a[2])*dz)/l;
      if(t<0||t>1)continue;
      if(Math.hypot(x-a[0]-t*dx,z-a[2]-t*dz)<=wide)y=Math.max(y,a[1]+t*(b[1]-a[1]));
    }
    return y;
  }
  return {model,finish,deckTop,inputs,decks};
};
