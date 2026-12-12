/* Acadia Hotel, Bar Harbor · two field-documented components and their covered link. */
window.installAcadiaHotel=async function installAcadiaHotel(T,scene,world,renderer,base='world-buildings/acadia-hotel/'){
  if(world.region!=='acadia')return null;
  const asset=n=>window.aerieAssetURL?.(base+n)||base+n;
  const [data,roofMap]=await Promise.all([fetch(asset('hotel.json')).then(r=>{if(!r.ok)throw Error('Acadia Hotel survey '+r.status);return r.json();}),new T.TextureLoader().loadAsync(asset('hotel-roofs.webp'))]);
  roofMap.colorSpace=T.SRGBColorSpace;roofMap.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  const root=new T.Group();root.name='Bar Harbor · Acadia Hotel Main House and Boat House';const mat=(o={})=>new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.85,...o});
  const paint=mat(),glass=mat({roughness:.22,metalness:.12}),litGlass=mat({roughness:.38,emissive:0xffce8c,emissiveIntensity:.79}),softGlass=mat({roughness:.42,emissive:0xe8b97c,emissiveIntensity:.48}),roof=mat({map:roofMap}),metal=mat({metalness:.28,roughness:.54}),warm=mat({color:0xffe5ba,emissive:0xffd89e,emissiveIntensity:1.1});
  for(const pane of [glass,litGlass,softGlass])pane.userData.aerieOpening='clear';
  for(const pane of [litGlass,softGlass])pane.userData.occupiedHotel=true;
  const bags=new Map(),color=new T.Color(),[ox,oz]=data.origin,[ux,uz]=data.axis,vx=-uz,vz=ux,y0=world.elevation(-1376.28,-7404.13);
  const P=(u,v,h)=>[ox+u*ux+v*vx,y0+h,oz+u*uz+v*vz],tri=[];
  const shades={white:0xe3dfd3,gray:0xa5a6a2,trim:0xe6e3dc,charcoal:0x555659,stone:0x8a897f,glass:0x3b4c50,porch:0xaa9e8c};
  function face(m,coords,shade,clear=false){
    let b=bags.get(m);if(!b){b={p:[],c:[],uv:[]};bags.set(m,b);}color.setHex(shade);const order=coords.length===3?[0,1,2]:[0,1,2,0,2,3],[x0,z0,x1,z1]=data.imagery;
    const pts=coords.map(q=>P(...q));for(const k of order){const [x,y,z]=pts[k];b.p.push(x,y,z);b.c.push(color.r,color.g,color.b);b.uv.push((x-x0)/(x1-x0),1-(z-z0)/(z1-z0));}
    if(clear)for(let i=0;i<order.length;i+=3)tri.push(order.slice(i,i+3).map(j=>coords[j]));
  }
  function beam(a,b,width,depth,tint,m=paint){
    const A=new T.Vector3(...a),B=new T.Vector3(...b),d=B.clone().sub(A);if(d.lengthSq()<.0001)return;d.normalize();
    const up=new T.Vector3(0,0,1),s=d.clone().cross(Math.abs(d.z)>.985?new T.Vector3(1,0,0):up).normalize().multiplyScalar(width*.5),t=d.clone().cross(s).normalize().multiplyScalar(depth*.5);
    const ends=q=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>q.clone().addScaledVector(s,i).addScaledVector(t,j).toArray());const pts=[...ends(A),...ends(B)];
    for(const f of [[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7],[4,5,6,7]])face(m,f.map(i=>pts[i]),tint);
  }
  function frame(a,v,b,w){const L=Math.hypot(b-a,w-v);return {L,F:(s,h,n=0)=>[a+(b-a)/L*s+(w-v)/L*n,v+(w-v)/L*s-(b-a)/L*n,h]};}
  function flat(f,s0,s1,lo,hi,out,shade,m=paint){
    if(s1-s0<.01||hi-lo<.01)return;const P=f.F;face(m,[P(s0,lo,out),P(s1,lo,out),P(s1,hi,out),P(s0,hi,out)],shade);}
  function plank(f,s0,s1,lo,hi,out,thick,shade){flat(f,s0,s1,lo,hi,out+thick,shade);const F=f.F;
    face(paint,[F(s0,hi,out),F(s1,hi,out),F(s1,hi,out+thick),F(s0,hi,out+thick)],shade);}
  let windows=0;
  function glazing(f,c,lo,w,h,isDoor=false,lit=false){
    const a=c-w*.5,b=c+w*.5,hi=lo+h;flat(f,a-.09,b+.09,lo-.075,hi+.095,.050,0x4b5050);flat(f,a,b,lo,hi,.073,lit?0xe8d3a8:shades.glass,lit?litGlass:(windows%5<2?softGlass:glass));
    for(const u of [a-.04,b+.04])plank(f,u-.045,u+.045,lo-.065,hi+.08,.06,.10,shades.white);
    plank(f,a-.10,b+.10,hi,hi+.12,.07,.13,shades.white);plank(f,a-.14,b+.14,lo-.09,lo+.035,.07,.16,shades.trim);
    plank(f,c-.027,c+.027,lo,hi,.08,.03,shades.white);plank(f,a,b,lo+h*(isDoor?.62:.5)-.03,lo+h*(isDoor?.62:.5)+.03,.08,.027,shades.white);windows++;
  }
  function clad(f,lo,hi,shade){
    flat(f,0,f.L,lo,hi,0,shade);for(let h=lo+.19;h<hi-.09;h+=.21)flat(f,0,f.L,h,h+.014,.012,0x868b88);
    for(const x of [.08,f.L-.08])plank(f,x-.075,x+.075,lo,hi,.02,.07,shades.white);
  }
  function block(u,v,b,w,lo,hi,shade,holes){
    const sides=[frame(u,v,b,v),frame(b,v,b,w),frame(b,w,u,w),frame(u,w,u,v)];
    for(const [i,f] of sides.entries()){
      clad(f,lo,hi,shade);if(holes?.includes(i)){
        for(let y=lo+.93;y+1.5<hi-.22;y+=3.15){const count=Math.max(1,Math.floor(f.L/3.35));for(let k=0;k<count;k++)glazing(f,(k+.5)*f.L/count,y,1.0,1.42);}
      }
    }return sides;
  }
  function floor(u,v,b,w,y,tint){face(paint,[[u,v,y],[b,v,y],[b,w,y],[u,w,y]],tint,true);}
  function rails(f,level,breaks,shade=shades.white){
    for(const [a,b] of breaks){beam(f.F(a,level+1.0),f.F(b,level+1.0),.096,.095,shade);beam(f.F(a,level+.15),f.F(b,level+.15),.069,.072,shade);
      const count=Math.ceil((b-a)/.205);for(let i=0;i<=count;i++)beam(f.F(a+(b-a)*i/count,level+.15),f.F(a+(b-a)*i/count,level+.99),.041,.043,shade);}
  }
  const parts=data.roofParts;
  function profile(axis,ranges,u,v){const s=axis==='u'?u:v;let k=0;while(k<ranges.length-2&&s>ranges[k+1][0])k++;
    const [a,lo]=ranges[k],[b,hi]=ranges[k+1];return lo+Math.max(0,Math.min(1,(s-a)/(b-a)))*(hi-lo);}
  for(const [name,[u,v,b,w],axis,range] of parts){
    if(axis==='hip'){
      const c=(u+b)/2,t=(v+w)/2,H=range[1][1],E=range[0][1];for(const e of [[[u,v,E],[b,v,E]],[[b,v,E],[b,w,E]],[[b,w,E],[u,w,E]],[[u,w,E],[u,v,E]]]){
        face(roof,[...e,[c,t,H]],0x999b9b,true);beam(e[0],e[1],.16,.17,shades.trim);}
      continue;
    }
    for(let i=0;i<range.length-1;i++){const [a,ha]=range[i],[z,hz]=range[i+1];let q;
      if(axis==='u')q=[[a,v,ha],[a,w,ha],[z,w,hz],[z,v,hz]];else q=[[u,a,ha],[b,a,ha],[b,z,hz],[u,z,hz]];
      face(roof,q,name==='boat-house'?0xb1aeaa:0xb1b1ad,true);
      if(axis==='u'){for(const t of [v,w])beam([a,t,ha-.04],[z,t,hz-.04],.15,.14,shades.trim);}
      else for(const s of [u,b])beam([s,a,ha-.04],[s,z,hz-.04],.15,.14,shades.trim);
    }
    for(const E of [[u,v,b,v],[b,v,b,w],[b,w,u,w],[u,w,u,v]]){
      const [a1,c1,a2,c2]=E,h1=profile(axis,range,a1,c1),h2=profile(axis,range,a2,c2);if(Math.abs(h1-h2)<.25)beam([a1,c1,h1-.05],[a2,c2,h2-.05],.16,.14,shades.trim);}
  }
  // Main House stone foundation, clapboard gables, covered inn porch, adjoining historic rear wing.
  const main=block(-4.13,1.86,10.52,11.94,-.45,7.80,0xafada1,[1,2,3]);const street=main[0];
  for(const x of [1.54,4.65,8.22,11.56])glazing(street,x,4.84,1.72,1.94,false,x<5);
  for(const x of [1.64,4.33,10.5])glazing(street,x,.88,1.52,1.73);glazing(street,7.28,.12,1.20,2.40,true);
  const sideG=(s,v,E,pv,ph,vv,F)=>face(paint,[[s,v,E],[s,pv,ph],[s,vv,F],[s,vv,E]],0xb1b0a3);
  for(const s of [-4.13,10.52])sideG(s,1.86,7.78,7.45,10.75,11.94,8.40);
  block(1.14,12.02,11.94,22.65,-.43,7.84,0xa9a99f,[1,2,3]);block(4.2,22.27,11.68,29.54,-.43,5.20,0xaaaba4,[1,2,3]);
  const porch=frame(-4.28,-.04,10.55,-.04);floor(-4.26,-.16,10.56,1.91,.28,shades.porch);
  for(let s=.13;s<porch.L;s+=2.99){beam(porch.F(s,.24),porch.F(s,4.42),.14,.15,shades.white);beam(porch.F(s,3.64),porch.F(s+.49,4.43),.085,.085,shades.white);}
  rails(porch,.29,[[.11,5.46],[7.03,14.66]]);
  // The measured lower connecting roof runs between the two independently mapped shells.
  block(10.75,.56,18.71,5.87,-.41,4.54,0xa4a69f,[1,3]);for(const c of [1.5,3.6,5.63])glazing(frame(10.75,.56,18.71,.56),c,1.10,1.22,1.58);
  // Boat House: open street galleries on two floors, a three-storey projecting tower and ground-level inn entrance.
  const tall=block(18.68,-3.86,31.95,9.00,-.45,10.32,0xa5a5a3,[1,2,3]);
  const gallery=frame(23.47,-7.03,31.95,-7.03),front=tall[0];
  for(const y of [3.49,6.67])for(const s of [5.85,8.14,10.30,12.23])glazing(front,s,y+.16,1.27,2.41,true,s===8.14||s===12.23&&y<6);
  for(const x of [5.93,8.36,11.2])glazing(front,x,.28,1.72,2.68,true,x<9);
  for(const y of [.21,3.45,6.62]){floor(23.46,-7.06,31.96,-3.85,y,0xb5b1a7);plank(gallery,0,gallery.L,y-.20,y+.03,0,.10,shades.white);
    if(y>2)rails(gallery,y+.03,[[.07,gallery.L-.09]]);
    for(const x of [.13,2.69,5.60,gallery.L-.12])beam(gallery.F(x,y+.02),gallery.F(x,y+3.13),.15,.16,shades.white);}
  const tower=block(18.63,-8.11,23.50,-3.98,-.42,10.42,0xb0b0ae,[]);
  for(const y of [3.57,6.74])for(const c of [1.44,2.41,3.40])glazing(tower[0],c,y+.28,.86,1.78,false,c===1.44||c===3.40&&y>6);
  for(const c of [1.75,2.90])glazing(tower[0],c,.30,.89,2.19,true);
  for(const y of [3.41,6.58,10.23])for(const f of tower)plank(f,-.05,f.L+.05,y,y+.16,.04,.11,shades.white);
  // Individual heads, transoms and mullions stay in front of the illuminated rooms.
  for(const [f,positions] of [[front,[5.85,8.14,10.30,12.23]],[tower[0],[1.44,2.41,3.40]]]){
    const isTower=f===tower[0];for(const y of [3.49,6.67])for(const c of positions){
      const width=isTower?.85:1.26,at=y+(isTower?1.96:2.15);plank(f,c-width/2,c+width/2,at,at+.045,.10,.025,shades.white);
    }
  }
  const rearEave=12.80;const upperRear=frame(31.95,9.0,18.68,9.0);clad(upperRear,10.32,rearEave,0xa5a5a1);
  for(const s of [18.69,31.94])for(const [a,b] of [[-3.86,1.82],[1.82,9.0]])face(paint,[[s,a,10.31],[s,b,10.31],[s,b,profile('v',parts[4][3],s,b)-.11],[s,a,profile('v',parts[4][3],s,a)-.11]],0xa3a3a1);
  // A few small warm porch luminaires follow the occupied hotel's documented street entrance.
  for(const [u,v,h] of [[19.05,-8.21,2.19],[23.03,-8.21,2.19],[25.1,-3.91,2.57],[29.53,-3.91,2.57]])face(warm,[[u-.06,v,h-.12],[u+.06,v,h-.12],[u+.06,v,h+.12],[u-.06,v,h+.12]],0xffe3aa);
  // A reconstructed approach between the museum and the two hotel doors.
  // Keep each light tied to the model so banking never moves a highlight.
  const pavement=mat({roughness:.81}),lamps=[];
  function grade(u,v){
    const [x,,z]=P(u,v,0);
    // Meet the district photograph past the last streetlight.
    const taper=Math.min(1,Math.max(0,(Math.abs(u-9)-25)/5));
    return world.elevation(x,z)-y0+.48-.42*taper;
  }
  function paving(u,v,b,w,h,tint){
    const pt=(a,c)=>[a,c,grade(a,c)+h];
    face(pavement,[pt(u,v),pt(u,w),pt(b,w),pt(b,v)],tint);
  }
  for(let i=-11;i<20;i++){
    const a=i*2;
    for(let lane=0;lane<6;lane++)paving(a,-21+1.5*lane,a+2,-19.5+1.5*lane,0,0x585652);
    for(const edge of [-12,-21]){
      const dir=edge===-12?1:-1;
      paving(a,edge,a+2,edge+dir*2.4,.04,0x4c453b);
      paving(a+.025,edge,a+1.975,edge+dir*2.4,.085,i%3?0xaea290:0xb3aa9e);
      beam([a,edge,grade(a,edge)],[a+2,edge,grade(a+2,edge)],.19,.21,0xb4af9f,pavement);
    }
    if(i%3===0&&i!==0)paving(a,-16.55,a+1.85,-16.41,.035,0xcda973);
  }
  for(let j=0;j<10;j++)paving(.34,-20.8+j*.88,3.76,-20.33+j*.88,.045,0xd0cdc1);
  for(const [a,b,end] of [[.37,3.49,-.14],[18.82,23.46,-8.07],[24.36,30.48,-7.06]]){
    const N=Math.ceil((end+9.6)/1.4);
    for(let j=0;j<N;j++)paving(a,-9.6+j*(end+9.6)/N,b,-9.6+(j+1)*(end+9.6)/N,.065,0x9e9485);
  }
  for(const [u,v] of [[-16,-21.5],[-5,-11.45],[9,-21.5],[16,-11.45],[32,-11.45]]){
    const y=grade(u,v),at=h=>[u,v,h+y];
    for(const [lo,hi,d] of [[0,.52,.34],[.52,3.47,.117],[3.47,3.6,.42],[4,4.1,.61],[4.1,4.24,.23]])
      beam(at(lo),at(hi),d,d,0x373534,metal);
    beam(at(3.6),at(4),.39,.39,0xffdd99,warm);
    for(const s of [-.21,.21])for(const t of [-.21,.21])
      beam([u+s,v+t,y+3.6],[u+s,v+t,y+4],.036,.036,0x302e29,metal);
    lamps.push([u,v,y+3.8]);
    floor(u-.21,v-.21,u+.21,v+.21,y+4.24,0x373534);
  }
  // Porch lights are embedded in the gallery and covered walk.
  for(const [u,v,h] of [[2,-.33,3.12],[19,-8.4,2.3],[23,-8.4,2.3],[27,-4.3,2.6],
      [19.9,-8.42,5.65],[22.15,-8.42,8.85],[26.68,-4.24,5.54],[30.58,-4.24,8.68]]){
    lamps.push([u,v,h]);
    beam([u,v,h-.15],[u,v,h+.15],.2,.2,0xffdfa1,warm);
  }
  // All batches use world coordinates. Resolve the lampposts and porch
  // bulbs at each fragment so long faces still catch the nearest fixture.
  const lights=lamps.map(p=>new T.Vector3(...P(...p)));
  function lamplight(m){
    if(m!==pavement&&m!==paint&&m!==metal)return;
    const road=m===pavement;
    m.customProgramCacheKey=()=>road?'harbor-asphalt':'harbor-siding';
    m.onBeforeCompile=s=>{
      s.uniforms.hotelLights={value:lights};
      if(road){
        s.uniforms.hotelGrid={value:new T.Vector4(ox,oz,ux,uz)};
        s.fragmentShader='uniform vec4 hotelGrid;\n'+s.fragmentShader;
      }
      s.vertexShader='varying vec3 hotelPoint;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nhotelPoint=position;');
      s.fragmentShader='varying vec3 hotelPoint;\nuniform vec3 hotelLights['+lights.length+'];\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 front=normalize(normal*mat3(viewMatrix));
        vec3 viewer=normalize(cameraPosition-hotelPoint);
        float amber=0.,shinePool=0.;
        for(int i=0;i<`+lights.length+`;i++){
          vec3 ray=hotelLights[i]-hotelPoint;
          float d2=dot(ray,ray);
          if(d2>=324.)continue;
          vec3 L=ray*inversesqrt(max(.001,d2));
          float cone=max(0.,1.-d2/324.);
          float energy=cone*cone/(3.5+d2);
          if(i>=9)energy*=.54*max(0.,1.-d2/32.);
          amber+=energy*(.14+.86*max(0.,dot(front,L)));
          `+(road?`
          vec3 H=normalize(viewer+L);
          float lobe=max(.0,dot(front,H));
          shinePool+=energy*(14.*pow(lobe,20.)+39.*pow(lobe,112.));
          `:'')+`
        }
        vec3 tungsten=vec3(1.,.485,.155);
        outgoingLight+=tungsten*(diffuseColor.rgb*amber*`+(road?'40.':'18.')+`+shinePool);
        `+(road?`
        vec2 along=hotelGrid.zw;
        float lane=abs(dot(hotelPoint.xz-hotelGrid.xy,vec2(-along.y,along.x))+16.5);
        float edgePx=max(.018,.44*fwidth(lane));
        float shoulder=1.-smoothstep(.08,.44+edgePx,abs(lane-4.28));
        float path=abs(abs(lane-2.25)-.82);
        float rubber=1.-smoothstep(.04,.37+edgePx,path);
        outgoingLight*=1.-.46*shoulder-.24*rubber;
        `:'')+`
        #include <opaque_fragment>`);
    };
  }
  for(const [m,b] of bags){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));g.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2));g.setAttribute('color',new T.Float32BufferAttribute(b.c,3));lamplight(m);g.computeVertexNormals();g.computeBoundingSphere();const mesh=new T.Mesh(g,m);mesh.name=m===pavement?'Bar Harbor pavement':'Acadia Hotel · architecture';root.add(mesh);}
  scene.add(root);let enabled=true;
  function clearance(x,z){if(!enabled||x<-1416||x>-1343||z<-7443||z>-7373)return -Infinity;const dx=x-ox,dz=z-oz,u=dx*ux+dz*uz,v=dx*vx+dz*vz;let best=-Infinity;
    if(u>=-22&&u<=40&&v>=-23.4&&v<=-9.6)best=y0+grade(u,v)+.11;
    for(const [a,b,c] of tri){const ab=b[0]-a[0],av=b[1]-a[1],bc=c[0]-a[0],bv=c[1]-a[1],det=ab*bv-av*bc;if(Math.abs(det)<.00001)continue;const x0=u-a[0],z0=v-a[1],m=(x0*bv-z0*bc)/det,n=(ab*z0-av*x0)/det;
      if(m>=0&&n>=0&&m+n<=1)best=Math.max(best,y0+a[2]+m*(b[2]-a[2])+n*(c[2]-a[2]));}return best;}
  return {stats:{buildings:2,property:'Acadia Hotel',osmRelation:data.relation,outerWays:data.components.map(o=>o.way),innerWays:0,roofParts:parts.length,windows,footprintOverlap:data.refinedOverlapWithCandidate},clearance,setEnabled(on){enabled=!!on;root.visible=enabled;},dispose(){enabled=false;root.removeFromParent();root.traverse(o=>o.geometry?.dispose());for(const m of [paint,glass,litGlass,softGlass,roof,metal,warm,pavement])m.dispose();roofMap.dispose();}};
};
