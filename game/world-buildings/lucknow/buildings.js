/* Lucknow estate survey and exterior reconstruction. */
(() => {
const landmark={name:'Castle in the Clouds',x:-1056,z:-16520,discoveryRadius:155,
  approach:[-1025,-16574,-1074.61,-16400.97,41,-14,25]};
window.prepareLucknowBuildings=async function(){
  if(window.lucknowSurvey)return;
  try{
    const [meta,bytes]=await Promise.all(['site.json','ground.bin'].map(async name=>{
      const r=await fetch(window.aerieAssetURL?.('world-buildings/lucknow/'+name)||'world-buildings/lucknow/'+name);
      if(!r.ok)throw Error(name+' returned '+r.status);
      return name.endsWith('.json')?r.json():r.arrayBuffer();
    }));
    if(meta.grid.join(',')!=='113,104'||bytes.byteLength!==2*113*104||meta.step!==2)throw Error('Invalid Lucknow survey');
    window.lucknowSurvey={meta,raw:new Int16Array(bytes)};
    window.lucknowLandmark=landmark;
  }catch(e){console.warn('Lucknow survey unavailable',e);}
};

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;
const fade=t=>(t=clamp(t,0,1),t*t*(3-2*t));
function polygon(points,x,z){
  let inside=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const [a,b]=points[i],[c,d]=points[j];
    if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)inside=!inside;
  }
  return inside;
}

window.makeLucknowSite=function(T){
  if(!window.lucknowSurvey)return null;
  const {meta,raw}=window.lucknowSurvey,[l,t,r,b]=meta.bounds,[w,h]=meta.grid;
  const heights=new Float32Array(w*h);
  const local=(x,z)=>x>=l&&x<=r&&z>=t&&z<=b;
  const project=(u,v,y=0)=>[-1223+u*.5,y,-16667+v*.5];
  const cleared=[[[290,200],[374,212],[395,286],[386,324],[345,348],[292,344],[253,305],[250,261]].map(([u,v])=>[-1223+u*.5,-16667+v*.5])];
  const noTree=(x,z)=>local(x,z)&&cleared.some(shape=>polygon(shape,x,z));
  function openLawn(x,z){
    if(!local(x,z))return false;
    const u=2*(x+1223),v=2*(z+16667);
    return ((u-350)/15.6)**2+((v-244)/28)**2<1.06||((u-311)/28)**2+((v-318)/17)**2<1.00;
  }
  let established=false,terrainMeshes=[],buildingGroup=null,triangleCount=0;
  function sample(x,z){
    const u=clamp((x-l)/2,0,w-1),v=clamp((z-t)/2,0,h-1),i=Math.min(Math.floor(u),w-2),j=Math.min(Math.floor(v),h-2);
    const a=u-i,b=v-j,k=j*w+i,p=heights[k],q=heights[k+1],s=heights[k+w],r=heights[k+w+1];
    return a+b<=1?p+(q-p)*a+(s-p)*b:r+(s-r)*(1-a)+(q-r)*(1-b);
  }
  function addGround(scene,carrier,stock,texture){
    const photo=texture('world-buildings/lucknow/estate-ground.webp');photo.anisotropy=8;
    const mat=carrier.clone();
    mat.uniforms={...carrier.uniforms,aerial:{value:photo},estateRect:{value:new T.Vector4(l,t,r-l,b-t)}};
    const marker='vec3 photo=mix(texture2D(aerial,photoUv).rgb,texture2D(ranges,vec2(xz.x,-xz.y)/farSpan+.5).rgb,smoothstep(halfMap-160.,halfMap,extent));';
    if(!mat.fragmentShader.includes(marker))throw Error('Lucknow terrain shader hook changed');
    mat.fragmentShader='uniform vec4 estateRect;\n'+mat.fragmentShader.replace(marker,`
        vec2 siteUV=(xz-estateRect.xy)/estateRect.zw,lip=min(siteUV,1.-siteUV)*estateRect.zw;
        float surveyedSite=smoothstep(3.,32.,min(lip.x,lip.y));
        vec3 patchColour=texture2D(aerial,vec2(siteUV.x,1.-siteUV.y)).rgb;
        vec3 terrainCarrier=texture2D(ranges,vec2(xz.x,-xz.y)/farSpan+.5).rgb;
        vec3 photo=mix(terrainCarrier,patchColour,surveyedSite*.93);
    `);
    for(let j=0,k=0;j<h;j++)for(let i=0;i<w;i++,k++){
      const x=l+i*2,z=t+j*2,old=stock(x,z),border=Math.min(x-l,r-x,z-t,b-z);
      heights[k]=mix(old,raw[k]*.02,fade(border/31));
    }
    for(let j0=0;j0<h-1;j0+=35)for(let i0=0;i0<w-1;i0+=38){
      const nw=Math.min(38,w-1-i0),nh=Math.min(35,h-1-j0),stride=nw+1;
      const pos=new Float32Array((nw+1)*(nh+1)*3),norm=new Float32Array(pos.length),index=new Uint16Array(nw*nh*6);
      for(let j=0,k=0;j<=nh;j++)for(let i=0;i<=nw;i++,k++){
        const gx=i+i0,gz=j+j0,p=gz*w+gx;
        pos.set([l+gx*2,heights[p],t+gz*2],k*3);
        const dx=heights[gz*w+Math.max(0,gx-1)]-heights[gz*w+Math.min(w-1,gx+1)];
        const dz=heights[Math.max(0,gz-1)*w+gx]-heights[Math.min(h-1,gz+1)*w+gx];
        const inv=1/Math.hypot(dx,4,dz);norm.set([dx*inv,4*inv,dz*inv],k*3);
        if(i<nw&&j<nh)index.set([k,k+stride,k+1,k+stride,k+stride+1,k+1],(j*nw+i)*6);
      }
      const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(pos,3));
      geo.setAttribute('normal',new T.BufferAttribute(norm,3));geo.setIndex(new T.BufferAttribute(index,1));geo.computeBoundingSphere();
      const mesh=new T.Mesh(geo,mat);mesh.name='Lucknow · measured ledge and lawn';mesh.userData.terrainCaster=true;
      scene.add(mesh);terrainMeshes.push(mesh);
    }
    established=true;
  }
  const roofTriangles=[];
  function addHouse(scene,texture){
    const silver=(file,normal,tint,roughness)=>{
      const map=texture(file,true);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
      const normalMap=normal?texture(normal,true):null;
      return new T.MeshStandardMaterial({map,normalMap,vertexColors:true,color:tint,side:T.DoubleSide,
        roughness,normalScale:new T.Vector2(.79,.79),emissive:0x414b4d,emissiveIntensity:.12});
    };
    const stone=silver('building-fieldstone.webp','building-fieldstone-normal.webp',0xc6bcaf,.94);
    const tile=silver('hampshire-tile.webp','hampshire-tile-normal.webp',0xbd9d8d,.83);
    const oak=silver('rockwood-dock-timber.webp',null,0x777371,.94);
    const detail=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.58,emissive:0x57626b,emissiveIntensity:.17});
    const buckets=new Map([stone,tile,oak,detail].map(m=>[m,{positions:[],colors:[],uv:[]}]));
    const color=new T.Color(),white=0xffffff,granite=0xb1a69a,glass=0x303933,trim=0x605242,wallY=416.50;
    function roofFace(p,q,r){
      const [x,,z]=p,[a,,b]=q,[c,,d]=r;
      const cross=(a-x)*(d-z)-(c-x)*(b-z);
      if(Math.abs(cross)>.001)roofTriangles.push({p,q,r,cross,bounds:[Math.min(x,a,c),Math.min(z,b,d),Math.max(x,a,c),Math.max(z,b,d)]});
    }
    function face(m,points,tint=white,uv=[[0,0],[1,0],[1,1],[0,1]]){
      const {positions,colors,uv:coords}=buckets.get(m);
      color.setHex(tint);
      if(m===tile){roofFace(points[0],points[1],points[2]);if(points.length===4)roofFace(points[0],points[2],points[3]);}
      for(const i of (points.length===3?[0,1,2]:[0,1,2,0,2,3])){
        positions.push(...points[i]);colors.push(color.r,color.g,color.b);coords.push(...uv[i]);
      }
    }
    function beam(a,b,height,width,m=oak,tint=white,cap=false){
      const p=new T.Vector3(...a),q=new T.Vector3(...b),axis=q.clone().sub(p).normalize();
      const right=new T.Vector3().crossVectors(axis,Math.abs(axis.y)>.92?new T.Vector3(1,0,0):new T.Vector3(0,1,0)).normalize().multiplyScalar(width*.5);
      const up=new T.Vector3().crossVectors(axis,right).normalize().multiplyScalar(height*.5);
      const offsets=[right.clone().add(up),right.clone().sub(up),right.clone().negate().sub(up),right.clone().negate().add(up)];
      const uv=[[0,0],[p.distanceTo(q)*.44,0],[p.distanceTo(q)*.44,.13],[0,.13]];
      for(let i=0;i<4;i++){const u=offsets[i],v=offsets[(i+1)%4];face(m,[p.clone().add(u).toArray(),q.clone().add(u).toArray(),q.clone().add(v).toArray(),p.clone().add(v).toArray()],tint,uv);}
      if(cap){
        const cap=offsets.map(v=>q.clone().add(v).toArray());face(m,cap,tint);
        roofFace(cap[0],cap[1],cap[2]);roofFace(cap[0],cap[2],cap[3]);
      }
    }
    function wallSwatch(m,a,b,c,d,tint=white){
      const u=Math.hypot(b[0]-a[0],b[2]-a[2])*.42,v=Math.hypot(d[0]-a[0],d[1]-a[1],d[2]-a[2])*.47;
      face(m,[a,b,c,d],tint,[[0,0],[u,0],[u,v],[0,v]]);
    }
    const transform=(a,b)=>{
      const d=Math.hypot(b[0]-a[0],b[1]-a[1]),x=(b[0]-a[0])/d,z=(b[1]-a[1])/d;
      return {length:d*.5,P:(s,v,y)=>project(a[0]+(s*x-v*z)*2,a[1]+(s*z+v*x)*2,y)};
    };
    function windows(P,along,edge,low,high,span=1.25){
      const [a,b]=[along-span/2,along+span/2],v=edge,make=(x,y)=>P(x,v,y);
      face(detail,[make(a,low),make(b,low),make(b,high),make(a,high)],glass);
      for(const x of [a,a+span*.34,a+span*.66,b])beam(make(x,low-.04),make(x,high+.04),.068,.070,oak);
      for(const y of [low,high,low+(high-low)*.34,low+(high-low)*.66])beam(make(a-.06,y),make(b+.06,y),.066,.076,oak);
    }
    function gableRoof(P,length,w,low,peak,over=.50){
      const segments=[[0,peak],[.75,low+(peak-low)*.36],[1,low+.13],[1+over/w,low-.10]];
      for(const side of [-1,1])for(let k=1;k<segments.length;k++){
        const [v0,y0]=segments[k-1],[v1,y1]=segments[k];
        wallSwatch(tile,P(-over,side*w*v0,y0),P(length+over,side*w*v0,y0),
          P(length+over,side*w*v1,y1),P(-over,side*w*v1,y1));
      }
      for(const along of [-over,length+over]){
        face(stone,[P(along,-w,low),P(along,w,low),P(along,0,peak-.06)],granite);
        for(const s of [-1,1])beam(P(along,s*(w+over),low-.07),P(along,0,peak+.01),.21,.23,oak);
        for(const v of [-.72,-.37,0,.37,.72])beam(P(along,v*w,low),P(along,v*w,mix(peak,low,Math.abs(v))),.13,.12,oak);
      }
    }
    function wing(a,b,w,low,peak){
      const {P,length}=transform(a,b);
      const ring=[[0,-w],[length,-w],[length,w],[0,w]];
      for(let i=0;i<4;i++){
        const p=ring[i],q=ring[(i+1)%4],u=P(...p,wallY),v=P(...q,wallY);
        const base=k=>{const s=P(...k,wallY);s[1]=Math.min(wallY-.4,sample(s[0],s[2])-.22);return s;};
        wallSwatch(stone,base(p),base(q),P(...q,low+.18),P(...p,low+.18));
        beam(u,v,.19,.23,oak);
      }
      gableRoof(P,length,w,low,peak);
      for(const side of [-1,1]){
        const v=side*(w+.035);
        for(let s=1.2;s<length-.9;s+=2.6)windows(P,s,v,wallY+.32,wallY+2.18);
        for(let s=.2;s<=length;s+=.53)beam(P(s,side*(w-.12),low+.01),P(s,side*(w+.61),low-.18),.16,.11);
      }
      return {P,length};
    }
    wing([296,297],[322,290],4.05,419.27,423.46);
    const central=wing([317,274],[339,308],3.94,419.42,424.46);
    wing([339,302],[367,298],4.25,419.46,423.19);
    function tower(u,v,r,low,peak){
      const P=(theta,dist,y)=>project(u+Math.cos(theta)*dist*2,v+Math.sin(theta)*dist*2,y);
      const ring=radius=>Array.from({length:8},(_,i)=>P(Math.PI/8+Math.PI*i/4,radius,0));
      const ends=ring(r);
      function floor(p){return [p[0],Math.min(wallY-.18,sample(p[0],p[2])-.22),p[2]];}
      for(let i=0;i<8;i++){
        const a=ends[i],b=ends[(i+1)%8],at=(f,y,off=0)=>{
          const p=a.map((n,j)=>mix(n,b[j],f));p[1]=y;
          const c=project(u,v);const k=1+off/r;
          p[0]=mix(c[0],p[0],k);p[2]=mix(c[2],p[2],k);return p;
        };
        wallSwatch(stone,floor(a),floor(b),at(1,low+.1),at(0,low+.1));
        for(const lo of [wallY+.39,low-2.05]){
          const hi=lo+1.42;
          face(detail,[at(.28,lo,.044),at(.72,lo,.044),at(.72,hi,.044),at(.28,hi,.044)],glass);
          for(const f of [.28,.50,.72])beam(at(f,lo-.07,.06),at(f,hi+.04,.06),.086,.094);
          for(const y of [lo,(lo+hi)/2,hi])beam(at(.25,y,.07),at(.75,y,.07),.092,.081);
        }
        const ang=Math.PI/8+Math.PI*i/4,next=ang+Math.PI/4;
        const bell=[[r+.54,low-.14],[r*.78,low+.53],[r*.49,mix(low,peak,.58)],[r*.17,mix(low,peak,.875)],[.06,peak]];
        for(let j=1;j<bell.length;j++)wallSwatch(tile,P(ang,...bell[j-1]),P(next,...bell[j-1]),P(next,...bell[j]),P(ang,...bell[j]));
      }
      const finial=project(u,v,peak+.36);beam(project(u,v,peak-.06),finial,.14,.11,tile);
    }
    tower(317.8,273.2,3.32,421.65,425.58);
    tower(337.5,310.2,3.24,421.48,425.43);
    for(const [u,v,y] of [[302,292,425.1],[330,285,426.1],[344,299,426.35],[362,292,425.33]]){
      beam(project(u,v,420.07),project(u,v,y),1.22,1.12,stone,granite);
      beam(project(u,v,y-.09),project(u,v,y+.11),1.46,1.38,stone,white,true);
    }
    function porch(from,to,w,h,front){
      const {P,length}=transform(from,to),low=wallY+h;
      wallSwatch(tile,P(0,-w,wallY-.05),P(length,-w,wallY-.05),P(length,w,wallY-.05),P(0,w,wallY-.05));
      for(let s=.14;s<length+.12;s+=Math.min(2.65,length-.28))for(const side of [-1,1]){
        const v=side*(w-.15);
        beam(P(s,v,wallY-.01),P(s,v,wallY+.48),.39,.42,stone);
        beam(P(s,v,wallY+.27),P(s,v,low+.06),.27,.30);
        beam(P(s,v,low-.58),P(clamp(s+.45,0,length),v,low-.02),.13,.17);
      }
      if(front){
        gableRoof(P,length,w,low,low+2.4,.32);
        for(const s of [0,length]){beam(P(s,-w,low-1.14),P(s,w,low-1.14),.20,.23);beam(P(s,-w,low-.52),P(s,w,low-.52),.16,.19);}
      }else wallSwatch(tile,P(-.22,-w-.27,low+.38),P(length+.22,-w-.27,low+.38),P(length+.22,w+.27,low),P(-.22,w+.27,low));
    }
    porch([330,286],[338,280],2.28,4.92,true);
    porch([298,305],[335,307],1.35,2.75,false);
    porch([363,300],[376,299],3.0,2.92,false);
    for(const s of [4.2,8.0,12.64]){
      const {P}=central;
      windows(P,s,3.1,wallY+2.83,wallY+3.76,1.22);
      const [p,q]=[P(s-.75,3.75,wallY+3.85),P(s+.75,3.75,wallY+3.85)];
      wallSwatch(tile,p,q,P(s+.67,2.17,wallY+4.57),P(s-.67,2.17,wallY+4.57));
    }
    // The photographed curved terrace sits above the lower path and native ledge.
    const terrace=[[270,311],[279,324],[290,333],[302,338],[314,340],[327,337],[338,332],[350,324],[360,314]];
    for(let i=1;i<terrace.length;i++){
      const [u,v]=terrace[i-1],[x,z]=terrace[i],a=project(u,v,416.26),b=project(x,z,416.26);
      const fa=[a[0],sample(a[0],a[2])-.10,a[2]],fb=[b[0],sample(b[0],b[2])-.10,b[2]];
      wallSwatch(stone,fa,fb,b,a,granite);beam(a,b,.15,.64,stone,granite);
      if(i%2===1)beam(a,project(u,v,416.92),.36,.39,stone,granite);
    }
    const pool=(u,v,i,r,y)=>project(u+Math.cos(i)*r*2,v+Math.sin(i)*r*2,y);
    for(let i=0;i<32;i++){
      const a=i*Math.PI/16,b=(i+1)*Math.PI/16;
      wallSwatch(stone,pool(311,318,a,2.16,416.53),pool(311,318,b,2.16,416.53),pool(311,318,b,1.70,416.42),pool(311,318,a,1.70,416.42));
      face(detail,[pool(311,318,a,1.71,416.40),pool(311,318,b,1.71,416.40),project(311,318,416.40)],0x375248);
    }
    buildingGroup=new T.Group();buildingGroup.name='Lucknow · the Castle in the Clouds';
    for(const [material,{positions,colors,uv}] of buckets){
      const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      g.computeVertexNormals();g.computeBoundingSphere();
      const mesh=new T.Mesh(g,material);mesh.userData.terrainReceiver=true;
      mesh.name=material===stone?'Lucknow fitted masonry':material===tile?'Lucknow tiled ridges and turrets':material===oak?'Lucknow oak structure':'Lucknow leaded windows and pool';
      buildingGroup.add(mesh);triangleCount+=positions.length/9;
    }
    scene.add(buildingGroup);
  }
  function clearance(x,z){
    if(x<-1081||x>-1031||z<-16539||z>-16504)return -Infinity;
    let y=-Infinity;
    for(const {p,q,r,cross,bounds:[l,t,right,bottom]} of roofTriangles){
      if(x<l||x>right||z<t||z>bottom)continue;
      const [a,h,b]=p,[c,i,d]=q,[e,j,f]=r;
      const u=((x-a)*(f-b)-(z-b)*(e-a))/cross,v=((c-a)*(z-b)-(d-b)*(x-a))/cross;
      if(u>=0&&v>=0&&u+v<=1)y=Math.max(y,h+(i-h)*u+(j-h)*v);
    }
    return y;
  }
  function report(){return {terrain:terrainMeshes.length,buildingDraws:buildingGroup?.children.length??0,
    triangleCount,regions:meta.bounds,roofProbes:meta.surveyRoofProbes};}
  return {rect:meta.bounds,noTree,openLawn,addGround,addHouse,clearance,report,
    height:(x,z,old)=>established&&local(x,z)?sample(x,z):old};
};
})();
