// Terrain-rooted forest meshes share photographed branch colour and canopy heights.
window.makeLandscapeCanopy=function(T,scene,world,params,surveyGLSL,touch,profiles,survey,models) {
  const grid=world.treeGrid;
  if(!profiles||(!grid?.cell&&!survey))return null;
  const firs=world.firTrees?new WeakSet(world.firTrees):null;
  const reach=touch?780:1380, span=320, extent=Math.ceil(reach/span);
  const volume=models?window.makeFlightCrownMeshes(T,scene,world,params,surveyGLSL,touch,models):null;
  // The same cheap indexed cage is shared by a whole stand. A lookup places its
  // vertices on eight different photographed profiles. Its silhouette, normals,
  // and texture projection are fixed in the world, including in the lake reflection.
  const radii=models?.envelope||Uint8Array.from({length:512},(_,i)=>{
    const y=(Math.floor(i/8)%8)/7;
    return Math.round(225*(i>=256?Math.max(.045,(1-y)*Math.min(1,12*y+.13)):Math.max(.06,Math.sin(Math.PI*y)**.53)));
  });
  const shape=new T.DataTexture(radii,8,64,T.RedFormat);shape.needsUpdate=true;
  const material=new T.ShaderMaterial({alphaToCoverage:true,uniforms:{...params,branchProfiles:{value:profiles},
    crownEnvelope:{value:shape},standSun:{value:world.sunMask||null}},
    vertexShader:surveyGLSL+`
      uniform vec3 landscapeSun;uniform sampler2D standSun,crownEnvelope;
      attribute vec4 treeRoot,crownSize;attribute float volumeCover;
      varying vec3 localPoint,worldNormal,pigment;varying vec4 crown;varying vec2 visibility,aspect;
      float section(float sector,float level,float variant){
        return texture2D(crownEnvelope,vec2((mod(sector+8.,8.)+.5)/8.,(variant*8.+clamp(level,0.,7.)+.5)/64.)).r*1.0851064;
      }
      void main(){
        float h=crownSize.x,r=crownSize.y*.56,needle=crownSize.z,phase=treeRoot.w;
        vec3 center=treeRoot.xyz+vec3(0.,h*.52,0.);
        float d=length(cameraPosition-center);
        float nearFade=mix(smoothstep(max(26.,r*2.5),max(60.,r*4.7),d),1.,step(1.5,crownSize.w));
        float horizon=${reach}.*(.92+.08*phase);
        float coverage=nearFade*(1.-smoothstep(.79*horizon,horizon,d));
        if(volumeCover>.999||d>horizon||coverage<.01){gl_Position=vec4(2.,2.,2.,1.);return;}
        visibility=vec2(volumeCover,coverage);
        float row=floor(min(3.99,4.*phase)),variant=row+4.*needle;
        float column=needle>.5?2.*row:row+step(1.5,row);
        float radius=section(uv.x,uv.y,variant);
        localPoint=vec3(position.x*radius,position.y,position.z*radius);
        float yaw=phase*6.283185;
        mat2 spin=mat2(cos(yaw),-sin(yaw),sin(yaw),cos(yaw));
        vec2 offset=spin*localPoint.xz*r;
        vec3 look=normalize(cameraPosition-center+vec3(.0001));
        vec2 bearing=vec2(dot(look.xz,spin[0]),dot(look.xz,spin[1]));
        aspect=vec2(abs(bearing.x)/(abs(bearing.x)+abs(bearing.y)+.0001),abs(look.y));
        vec3 p=treeRoot.xyz+vec3(offset.x,h*localPoint.y,offset.y);
        float delta=section(uv.x,uv.y-1.,variant)-section(uv.x,uv.y+1.,variant);
        float twist=(section(uv.x-1.,uv.y,variant)-section(uv.x+1.,uv.y,variant))*.55;
        vec2 radial=spin*(position.xz+vec2(-position.z,position.x)*twist);
        worldNormal=normalize(vec3(radial.x,delta*r/(h*.24),radial.y));
        vec4 field=landscapeSurvey(landscapeUV(treeRoot.xz));
        ${params.landscapeStation.value.z>0?'vec2 site=approachUV(treeRoot.xz);field.rgb=mix(field.rgb,approachPhoto(site).rgb,approachWeight(site));':''}
        float l=dot(field.rgb,vec3(.24,.61,.15));
        vec3 hue=clamp((field.rgb+.025)/(l+.025),vec3(.54),vec3(1.46));
        vec3 native=mix(vec3(.98,1.035,.85),vec3(.91,1.015,.90),needle);
        ${world.region==='dixville'?'native=mix(mix(vec3(1.55,1.03,.54),vec3(1.25,.78,.38),phase),native,needle);':''}
        pigment=pow(clamp(.56*l+.06,.15,.35)*mix(native,hue,${world.region==='dixville'?'.31':'.53'}),vec3(2.2));
        float direct=${world.sunMask?'texture2D(standSun,clamp(.5+vec2(center.x,-center.z)/'+(world.forestLightSpan||8000).toFixed(1)+',.001,.999)).r':'clamp((field.a-.4)/.59,0.,1.)'};
        crown=vec4(column,needle,d,direct*fract(crownSize.w));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform sampler2D branchProfiles;uniform vec3 landscapeSun,landscapeSky,landscapeBeam,landscapeAir;
      varying vec3 localPoint,worldNormal,pigment;varying vec4 crown;varying vec2 visibility,aspect;
      vec4 portrait(vec2 p,float row){return texture2D(branchProfiles,(vec2(crown.x,row)+.016+.968*clamp(p,0.,1.))/vec2(8.,4.));}
      void main(){
        float noise=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
        if(noise<visibility.x||noise>visibility.y)discard;
        vec3 p=localPoint,n=normalize(worldNormal);
        float side=smoothstep(.20,.80,aspect.x);
        vec4 leaf=mix(portrait(vec2(.5+.5*p.x,1.-p.y),2.*crown.y),portrait(vec2(.5-.5*p.z,1.-p.y),2.*crown.y),side);
        leaf=mix(leaf,portrait(.5+.5*p.xz,2.*crown.y+1.),smoothstep(.24,.79,aspect.y)*smoothstep(.18,.62,p.y)*.83);
        float band=clamp(fwidth(leaf.a),.025,.18),alpha=smoothstep(.10-band,.10+band,leaf.a);
        if(alpha<.12)discard;
        float detail=clamp(dot(leaf.rgb,vec3(.24,.61,.15))/.46,.14,1.90),sun=max(0.,dot(n,landscapeSun));
        float skyView=clamp(.38+.32*n.y+.31*p.y,.12,1.);
        vec3 light=landscapeSky*(.40+.33*skyView)+landscapeBeam*sun*(.19+.88*crown.w);
        vec3 hue=clamp((leaf.rgb+.02)/(dot(leaf.rgb,vec3(.24,.61,.15))+.02),vec3(.60),vec3(1.46));
        vec3 c=pigment*mix(vec3(1.),hue,.77)*light*pow(detail,1.17);
        vec3 bounce=mix(vec3(.84,1.03,.77),hue,.48);
        c+=landscapeSky*bounce*(.007+.013*skyView)*sqrt(detail)*(.72+.28*crown.w);
        gl_FragColor=vec4(mix(c,landscapeAir,.28*(1.-exp(-crown.z*.00009))),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  const base=new T.BufferGeometry(),pts=[],coords=[];
  const rings=[.012,.16,.32,.48,.64,.80,.925,.988];
  for(let j=0;j<rings.length;j++)for(let i=0;i<8;i++){
    const angle=i*Math.PI/4;
    pts.push(Math.cos(angle),rings[j],Math.sin(angle));coords.push(i,j);
  }
  base.setAttribute('position',new T.Float32BufferAttribute(pts,3));
  base.setAttribute('uv',new T.Float32BufferAttribute(coords,2));
  function ringIndex(rows,columns){
    const faces=[],n=columns.length;
    for(let j=1;j<rows.length;j++)for(let i=0;i<n;i++){
      const u=columns[i],v=columns[(i+1)%n],a=rows[j-1]*8,b=rows[j]*8;
      faces.push(a+u,b+u,a+v,a+v,b+u,b+v);
    }
    const top=8*rows[rows.length-1];
    for(let i=1;i<n-1;i++)faces.push(columns[0],columns[i],columns[i+1],top+columns[0],top+columns[i+1],top+columns[i]);
    return new T.Uint16BufferAttribute(faces,1);
  }
  const shapeIndices=[ringIndex([0,1,2,3,4,5,6,7],[0,1,2,3,4,5,6,7]),
    ringIndex([0,1,3,5,6,7],[0,1,3,4,5,7]),ringIndex([0,2,4,6,7],[0,2,4,6])];
  base.setIndex(shapeIndices[0]);
  const blocks=new Map();let lastX=Infinity,lastZ=Infinity;
  function eligible(t){return Number.isFinite(t.y)&&t.height>=5&&t.width>=2;}
  // Some persistent sprites belong to the same measured trees as the new
  // photographs. Pair by root so a dark second outline cannot protrude
  // through the photograph. Independent survey and close models keep their LOD.
  if(grid?.cell)scene.traverse(mesh=>{
    if(mesh.name!=='Hardwood canopy'&&mesh.name!=='Surveyed spruce stand')return;
    const geo=mesh.geometry,root=geo?.attributes.root||geo?.attributes.rootPosition;
    const mat=mesh.material;
    if(!root||!mat?.isShaderMaterial||!mat.userData.canopyRoot)return;
    const paired=new Uint8Array(root.count);
    for(let i=0;i<root.count;i++){
      const x=root.getX(i),z=root.getZ(i);
      const originals=grid.cells.get(grid.cell(x,z));
      if(originals?.some(t=>eligible(t)&&Math.abs(t.x-x)<.03&&Math.abs(t.z-z)<.03))paired[i]=1;
    }
    geo.setAttribute('pairedCrown',new T.InstancedBufferAttribute(paired,1));
    mat.userData.pairedCrownReach=reach;
  });

  function block(bx,bz){
    const left=bx*span,top=bz*span,right=left+span,bottom=top+span;
    const roots=[],forms=[];let low=Infinity,high=-Infinity,surveyCount=0,totalWidth=0;
    function append(x,y,z,height,width,needle,fromSurvey){
      const phase=Math.sin(x*.0729+z*.0397)*1543.71;
      roots.push(x,y,z,phase-Math.floor(phase));
      forms.push(height,width,needle?1:0,(fromSurvey?2:0)+.999*(survey?.lightAt(x,z)??.8));
      totalWidth+=width;low=Math.min(low,y);high=Math.max(high,y+height);if(fromSurvey)surveyCount++;
    }
    function cells(x0,z0,x1,z1,visit){
      if(!grid?.cell)return false;
      for(let j=Math.floor(z0/grid.size);j<=Math.floor(z1/grid.size);j++)for(let i=Math.floor(x0/grid.size);i<=Math.floor(x1/grid.size);i++){
        const cell=grid.cells.get(grid.cell((i+.5)*grid.size,(j+.5)*grid.size));
        if(cell)for(const tree of cell)if(visit(tree))return true;
      }
      return false;
    }
    function containsNative(x,z,r){
      return cells(x-r,z-r,x+r,z+r,t=>t.height>=4&&Math.abs(t.x-x)<=r&&Math.abs(t.z-z)<=r&&
        (t.x-x)*(t.x-x)+(t.z-z)*(t.z-z)<r*r);
    }
    cells(left,top,right,bottom,t=>{
      if(t.x>=left&&t.x<right&&t.z>=top&&t.z<bottom&&eligible(t)){
        const fir=t.conifer??(firs?firs.has(t):world.region==='swiss'||world.region==='alaska');
        append(t.x,t.y,t.z,t.height,t.width,fir,false);
      }
      return false;
    });
    survey?.addInBlock(left,top,right,bottom,containsNative,append);
    if(!roots.length)return null;
    const geo=new T.InstancedBufferGeometry();
    geo.setAttribute('position',base.attributes.position);geo.setAttribute('uv',base.attributes.uv);geo.setIndex(base.index);
    geo.setAttribute('treeRoot',new T.InstancedBufferAttribute(new Float32Array(roots),4));
    geo.setAttribute('crownSize',new T.InstancedBufferAttribute(new Float32Array(forms),4));
    geo.instanceCount=forms.length/4;
    geo.setAttribute('volumeCover',new T.InstancedBufferAttribute(new Float32Array(geo.instanceCount),1).setUsage(T.DynamicDrawUsage));
    const mid=(high+low)*.5;
    geo.boundingSphere=new T.Sphere(new T.Vector3(left+.5*span,mid,top+.5*span),Math.hypot(.735*span,high-mid)+30);
    geo.userData.crownSpan=totalWidth/geo.instanceCount;geo.userData.altitudes=[low,high];
    const mesh=new T.Mesh(geo,material);mesh.name='Photographed forest crowns';mesh.userData.surveyCrowns=surveyCount;scene.add(mesh);
    return mesh;
  }
  const lodEye=new T.Vector3(Infinity,Infinity,Infinity);let lodFocal=0;
  function setDetail(eye,focal,force){
    if(!force&&lodEye.distanceToSquared(eye)<625&&Math.abs(lodFocal-focal)<.04*focal)return;
    lodEye.copy(eye);lodFocal=focal;
    for(const block of blocks.values()){
      if(!block)continue;
      const g=block.geometry,c=g.boundingSphere.center,[low,high]=g.userData.altitudes;
      const range=Math.max(1,Math.hypot(Math.max(0,Math.abs(eye.x-c.x)-span*.5),
        Math.max(0,Math.abs(eye.z-c.z)-span*.5),Math.max(low-eye.y,eye.y-high,0)));
      const size=g.userData.crownSpan*focal/range;
      const current=g.index===shapeIndices[0]?0:g.index===shapeIndices[1]?1:2;
      const next=size>(current===0?12:16)?0:size>(current===1?4.5:6)?1:2;
      if(current!==next)g.setIndex(shapeIndices[next]);
    }
  }
  function free(mesh){if(mesh){scene.remove(mesh);mesh.geometry.dispose();}}
  return {
    update(p,camera,focal){
      const x=Math.floor(p.x/span),z=Math.floor(p.z/span);
      if(x===lastX&&z===lastZ){setDetail(camera.position,focal,false);volume?.update(blocks,camera,focal,false);return;}
      lastX=x;lastZ=z;const keep=new Set();
      for(let j=z-extent;j<=z+extent;j++)for(let i=x-extent;i<=x+extent;i++){
        if(Math.hypot(Math.max(0,Math.abs(i-x)-1)*span,Math.max(0,Math.abs(j-z)-1)*span)>reach)continue;
        const key=i+','+j;keep.add(key);
        if(!blocks.has(key))blocks.set(key,block(i,j));
      }
      for(const [key,mesh] of blocks)if(!keep.has(key)){free(mesh);blocks.delete(key);}
      setDetail(camera.position,focal,true);volume?.update(blocks,camera,focal,true);
    },
    dispose(){volume?.dispose();for(const mesh of blocks.values())free(mesh);blocks.clear();base.dispose();shape.dispose();material.dispose();}
  };
};
