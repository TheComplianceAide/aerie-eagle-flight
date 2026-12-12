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
  // The orthophoto contains the original daylight as well as ground colour.
  // Recover a diffuse surface before the moving sun lights the survey again.
  // Exposed pale granite and green forest floor have different reflectance.
  rock.material.customProgramCacheKey=()=>'mendenhall-ground-albedo';
  rock.material.onBeforeCompile=shader=>{
    // Reuse the same packed stone scan as the surrounding shore. Estimate
    // the surface normal in its own coordinates, before camera projection.
    const scan=world.approachMaterial?.approachGround;
    if(scan?.value){
      shader.uniforms.graniteSurvey=scan;
      const rockSheet=world.flightTerrain?.groundMaterial.uniforms.rockMap;
      const ledges=world.flightTerrain?.ledges;
      if(ledges&&rockSheet){
        shader.uniforms.shelfRock=rockSheet;
        shader.uniforms.shelfLight={value:world.sunDirection};
      }
      const point='varying highp vec3 shelfPoint;\n';
      shader.vertexShader=point+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nshelfPoint=position;');
      shader.fragmentShader=point+`
        ${ledges&&rockSheet?'uniform sampler2D shelfRock;uniform vec3 shelfLight;'+ledges:''}
        uniform sampler2D graniteSurvey;
        float graniteHeight(vec2 uv,vec2 dx,vec2 dy){
          vec4 chip=textureGrad(graniteSurvey,.008+.484*fract(uv),dx,dy);
          return .45*chip.g+.55*chip.a;
        }
      `+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec2 q=(shelfPoint.xz+vec2(.36,.13)*shelfPoint.y)*vec2(.093,.18);
        vec2 dx=dFdx(q)*.484,dy=dFdy(q)*.484;
        vec2 offset=vec2(.009,0.);
        float east=graniteHeight(q+offset,dx,dy)-graniteHeight(q-offset,dx,dy);
        float south=graniteHeight(q+offset.yx,dx,dy)-graniteHeight(q-offset.yx,dx,dy);
        float rangeFade=1.-smoothstep(42.,139.,distance(cameraPosition,shelfPoint));
        vec3 gradient=mat3(viewMatrix)*vec3(east,0.,south);
        ${ledges&&rockSheet?`
        // The original ortho resolves the stairs and trail alignment but
        // spans whole metres per pixel. Keep the paths smooth and carry
        // granite, deposited grit and moss across the surveyed slope.
        vec3 up=normalize(normal*mat3(viewMatrix));
        float stone=smoothstep(.018,.20,reflectance)*(1.-.88*moss);
        float slope=smoothstep(.014,.14,1.-up.y);
        float outcrop=max(stone*.51,slope*smoothstep(.011,.13,reflectance)*(1.-.97*moss));
        vec3 block=brokenSlab(shelfRock,shelfPoint,up,shelfLight,.82);
        vec4 skin=texture2D(shelfRock,(shelfPoint.xz+vec2(.32,-.73)*shelfPoint.y)/9.8);
        float seam=clamp(.46+.55*skin.a+.90*skin.g,.47,1.59);
        float lightness=dot(block,vec3(.26,.61,.13));
        vec3 glacial=mix(vec3(.057,.068,.075),vec3(.33,.34,.348),skin.a);
        vec3 slab=mix(diffuseColor.rgb,glacial,.61)*block*seam;
        float damp=smoothstep(.15,.69,.61*(1.-skin.a)+.4*(1.-lightness));
        slab=mix(slab,slab*vec3(.46,.61,.45),.81*damp);
        vec3 mulch=mix(vec3(.021,.018,.011),vec3(.065,.1,.033),skin.a);
        vec3 soil=mix(diffuseColor.rgb,mulch*seam,.74*moss);
        diffuseColor.rgb=mix(diffuseColor.rgb,mix(soil,slab,outcrop),
                             1.-smoothstep(130.,295.,distance(cameraPosition,shelfPoint)));
        `:''}
        normal=normalize(normal-1.84*rangeFade*(1.-.79*moss)*gradient);
      `);
    }
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec3 photo=diffuseColor.rgb;
      float reflectance=dot(photo,vec3(.24,.64,.12));
      float moss=smoothstep(.005,.083,photo.g-photo.r);
      vec3 mineral=mix(photo,vec3(reflectance)*vec3(1.07,1.01,.94),.47);
      vec3 litter=mix(photo,vec3(reflectance)*vec3(.81,1.03,.52),.61);
      diffuseColor.rgb=mix(mineral,litter,moss)*(.86/(1.+1.24*reflectance));
    `);
  };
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

// Carry the lookout's sloping glass and projecting slab down to the rock.
// Keep the existing survey footprint and gallery floor, including the
// recessed foundation and the cantilever on the lake side.
function mendenhallGalleryDetails(ground,face,beam){
  const ring=window.aerieVisitorSites.alaska.buildings.find(b=>b.id===227450525).pts;
  const floor=16.55;
  for(let k=2;k<=13;k++){
    const a=ring[k],b=ring[k+1],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
    // Positive projection faces outside.
    const P=(u,y,p)=>[a[0]+dx*u+dz*p,y,a[1]+dz*u-dx*p];
    const run=(key,y,p,w,d,u=.09,v=len-.09)=>beam(key,P(u,y,p),P(v,y,p),w,d);
    const post=(key,u,p,lo,hi,w)=>beam(key,P(u,lo,p),P(u,hi,p),w);
    if(k>=7&&k<=12){
      const bays=Math.max(1,Math.round(len/2.05));
      run('rail',floor-.055,.59,.15,.15);
      run('coping',floor+.57,.59,.15,.078);
      run('metal',floor+3.29,.50,.094,.084);
      for(let i=0;i<bays;i++){
        const u=(i+.5)*len/bays;
        const foot=P(u,0,-.60),bottom=Math.min(floor-2,ground(foot[0],foot[2])-.48);
        // Piers have a broad foot, a narrower stem and a projecting steel shoe.
        post('stairStone',u,-.71,bottom,floor-.24,.54);
        post('concrete',u,-.69,bottom,bottom+1.02,.72);
        run('concrete',floor-.29,-.50,.86,.35,u-.38,u+.38);
        for(const t of [-.135,.135]){
          beam('rail',P(u+t,floor-1.78,-.5),P(u+t,floor-.20,.42),.115,.20);
        }
        run('rail',floor-.165,.16,.69,.13,u-.25,u+.25);
        run('wood',floor+.26,.602,.09,.36,u-len/(2*bays)+.1,u+len/(2*bays)-.1);
        for(const t of [-.35,.35]){
          run('coping',floor+.26,.666,.044,.057,u+t-.032,u+t+.032);
        }
      }
      // Recessed louver panels between the piers in the lower masonry wall.
      for(let i=1;i<bays;i++){
        const u=i*len/bays;
        face('interior',[P(u-.52,14.63,-.84),P(u+.52,14.63,-.84),P(u+.52,15.84,-.84),P(u-.52,15.84,-.84)]);
        for(let j=0;j<7;j++)run('rail',14.76+j*.16,-.76,.17,.062,u-.5,u+.5);
        run('coping',14.58,-.77,.25,.13,u-.60,u+.60);
      }
    }else{
      const opening=len>4.5,mid=len/2;
      run('wood',floor+3.51,.14,.31,.33);
      run('coping',floor+3.72,.15,.35,.08);
      // Cedar fins follow the return walls and flank the west doors.
      for(let u=.32;u<len-.15;u+=.315){
        if(opening&&Math.abs(u-mid)<1.13)continue;
        post('wood',u,.082,floor+.03,floor+3.39,.137);
      }
      if(!opening)continue;
      for(const side of [-1,1]){
        post('rail',mid+side*.94,.11,floor+.09,floor+2.76,.14);
        post('coping',mid+side*.15,.18,floor+.92,floor+1.49,.046);
        beam('steel',P(mid+side*1.23,floor+2.21,.095),P(mid+side*1.23,floor+2.88,1.11),.09,.11);
      }
      run('rail',floor+2.33,.095,.14,.1,mid-.92,mid+.92);
      run('coping',floor+.19,.15,.31,.13,mid-1,mid+1);
      run('soffit',floor+2.83,.64,1.32,.14,mid-1.46,mid+1.46);
      run('metal',floor+2.91,1.28,.14,.19,mid-1.48,mid+1.48);
    }
  }
}

// Follow the mapped flights of steps up the bedrock to the west entry.
window.addMendenhallStairs=function({lanes,ground,face,beam,cover}){
  mendenhallGalleryDetails(ground,face,beam);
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
        beam('wood',P(0,rv,railA+.024),P(length,rv,railB+.024),.088,.067);
        beam('rail',P(0,rv,railA-.32),P(length,rv,railB-.32),.035,.035);
        beam('rail',P(0,rv,railA),P(length,rv,railB),.055,.055);
        cover([P(0,rv-.03,railA+.035),P(0,rv+.03,railA+.035),P(length,rv+.03,railB+.035),P(length,rv-.03,railB+.035)],.01);
        const posts=Math.max(1,Math.ceil(length/1.9));
        for(let k=0;k<=posts;k++){const f=k/posts,y=base+(top-base)*f;beam('rail',P(f*length,rv,y+.26),P(f*length,rv,y+.91),.047);}
      }
    }
  }
  return count;
};
