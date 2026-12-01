// Photographed branches at side-on angles and aerial crown tops when the eagle
// looks down. The center of each crown protrudes in depth, above its own ground.
window.makeLandscapeCanopy=function(T,scene,world,params,surveyGLSL,touch,profiles,survey) {
  const grid=world.treeGrid;
  if(!profiles||(!grid?.cell&&!survey))return null;
  const firs=world.firTrees?new WeakSet(world.firTrees):null;
  const reach=touch?780:1380, span=320, extent=Math.ceil(reach/span);
  const material=new T.ShaderMaterial({
    alphaToCoverage:true,
    uniforms:{...params,branchProfiles:{value:profiles},standSun:{value:world.sunMask||null}},
    vertexShader:surveyGLSL+`
      uniform vec3 landscapeSun;uniform sampler2D standSun;
      attribute vec4 treeRoot;attribute vec4 crownSize;
      varying vec2 crownUV;
      varying vec3 crownPigment,rightEye,upEye,toEye;
      varying vec4 form;varying vec4 viewChoice;varying vec3 crownSite;
      varying float crownRange,ridgeLight,exposure;
      void main(){
        float h=crownSize.x,r=crownSize.y*.56,needle=crownSize.z;
        vec3 center=treeRoot.xyz+vec3(0.,.5*h,0.);
        crownRange=length(cameraPosition-center);
        if(crownRange>${reach}.){
          gl_Position=vec4(2.,2.,2.,1.);return;
        }
        toEye=normalize(cameraPosition-center);
        rightEye=normalize(vec3(toEye.z+.00001,0.,-toEye.x));upEye=cross(toEye,rightEye);
        float high=toEye.y*toEye.y,height=.5*h;
        center.y+=h*.23*max(0.,toEye.y)*max(0.,toEye.y);
        float projected=sqrt(height*height*(1.-high)+r*r*high);
        float nearFade=mix(smoothstep(max(26.,r*2.5),max(60.,r*4.7),crownRange),
          smoothstep(50.,135.,crownRange),step(1.5,crownSize.w));
        float horizon=${reach}.*(.92+.08*treeRoot.w);
        float handoff=nearFade*(1.-smoothstep(.79*horizon,horizon,crownRange));
        if(handoff<=.015){gl_Position=vec4(2.,2.,2.,1.);return;}
        float breadth=mix(.72,1.,handoff);
        vec3 pos=center+breadth*(rightEye*position.x*r+upEye*position.y*projected+
          toEye*position.z*r*.76);
        crownUV=position.xy;crownSite=center;form=vec4(r,projected,treeRoot.w,needle);
        float bearing=atan(toEye.x,toEye.z)+treeRoot.w*6.2831853;
        viewChoice=vec4(floor(min(7.99,treeRoot.w*8.)),smoothstep(.26,.78,max(toEye.y,0.)),bearing,handoff);
        vec4 field=landscapeSurvey(landscapeUV(center.xz));
        ${params.landscapeStation.value.z>0?'vec2 local=approachUV(center.xz);field.rgb=mix(field.rgb,approachPhoto(local).rgb,approachWeight(local));':''}
        float l=dot(field.rgb,vec3(.24,.61,.15));
        vec3 observed=clamp((field.rgb+.02)/(l+.02),vec3(.52),vec3(1.48));
        vec3 pigment=mix(vec3(.98,1.035,.85),vec3(.91,1.015,.90),needle);
        ${world.region==='dixville'?'pigment=mix(mix(vec3(1.56,1.03,.55),vec3(1.23,.78,.36),treeRoot.w),pigment,needle);':''}
        pigment=mix(pigment,observed,${world.region==='dixville'?'.29':'.55'});
        crownPigment=pow(clamp(.56*l+.054,.14,.32)*pigment,vec3(2.2));
        exposure=clamp((field.a-.40)/.59,0.,1.);
        ridgeLight=${world.sunMask?'texture2D(standSun,clamp(.5+vec2(center.x,-center.z)/'+(world.forestLightSpan||8000).toFixed(1)+',.001,.999)).r':'exposure'};
        float canopyLight=fract(crownSize.w);
        ridgeLight*=smoothstep(.17,.83,canopyLight);
        crownPigment*=.72+.35*canopyLight;
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }`,
    fragmentShader:`
      uniform sampler2D branchProfiles;
      uniform vec3 landscapeSun,landscapeSky,landscapeBeam,landscapeAir;
      varying vec2 crownUV;varying vec3 crownPigment,rightEye,upEye,toEye,crownSite;
      varying vec4 form,viewChoice;varying float crownRange,ridgeLight,exposure;
      void main(){
        if(viewChoice.w<=.001)discard;
        vec2 v=crownUV;
        vec2 sideUV=vec2(.5+.5*v.x,.5-.5*v.y);
        if(fract(form.z*17.63)>.5)sideUV.x=1.-sideUV.x;
        vec4 flank=texture2D(branchProfiles,(vec2(viewChoice.x,2.*form.w)+.0156+.9688*sideUV)/vec2(8.,4.));
        float a=viewChoice.z;vec2 spin=mat2(cos(a),-sin(a),sin(a),cos(a))*v;
        vec2 topUV=clamp(.5+.5*spin,0.,1.);
        vec4 top=texture2D(branchProfiles,(vec2(viewChoice.x,2.*form.w+1.)+.0156+.9688*topUV)/vec2(8.,4.));
        if(max(abs(spin.x),abs(spin.y))>1.)top.a=0.;
        vec2 weights=vec2(flank.a*(1.-viewChoice.y),top.a*viewChoice.y);
        float cover=weights.x+weights.y;
        float edge=.105+(1.-viewChoice.w)*.82;
        float band=clamp(fwidth(cover),.035,.25);
        float opacity=smoothstep(edge-band,edge+band,cover)*viewChoice.w;
        if(opacity<.12)discard;
        vec3 observed=(flank.rgb*weights.x+top.rgb*weights.y)/max(.01,cover);
        float cluster=clamp(dot(observed,vec3(.24,.61,.15))/.46,.16,1.84);
        float cap=sqrt(max(.04,1.-dot(v,v)));
        vec3 normal=normalize(rightEye*v.x*.84+upEye*v.y*.78+toEye*cap);
        float direct=max(0.,dot(normal,landscapeSun));
        float back=pow(max(0.,dot(-toEye,landscapeSun)),3.)*(1.-cap);
        vec3 light=landscapeSky*(.30+.16*normal.y+.11*cap+.28*exposure)+
          landscapeBeam*(.045+.80*direct+.18*back)*(.14+.86*ridgeLight);
        // The parts facing away from the sun still see the sky. A small
        // diffuse term keeps shaded needles and fine branches distinguishable.
        vec3 foliage=crownPigment*(pow(cluster,1.34)*light+
          landscapeSky*(.20+.16*cap)*sqrt(cluster));
        vec3 bounceHue=crownPigment/max(.001,dot(crownPigment,vec3(.24,.61,.15)));
        foliage+=mix(vec3(1.),bounceHue,.74)*landscapeSky*(.019+.012*cap)*
          (.43+.57*min(1.65,cluster))*(.68+.32*exposure);
        float air=.29*(1.-exp(-max(0.,crownRange-160.)*.000075));
        gl_FragColor=vec4(mix(foliage,landscapeAir,air),opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const base=new T.BufferGeometry();
  base.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0,0,0,1],3));
  base.setIndex([0,1,4,1,2,4,2,3,4,3,0,4]);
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
    const roots=[],forms=[];let low=Infinity,high=-Infinity,surveyCount=0;
    function append(x,y,z,height,width,needle,fromSurvey){
      const phase=Math.sin(x*.0729+z*.0397)*1543.71;
      roots.push(x,y,z,phase-Math.floor(phase));
      forms.push(height,width,needle?1:0,(fromSurvey?2:0)+.999*(survey?.lightAt(x,z)??.8));
      low=Math.min(low,y);high=Math.max(high,y+height);if(fromSurvey)surveyCount++;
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
    geo.setAttribute('position',base.attributes.position);geo.setIndex(base.index);
    geo.setAttribute('treeRoot',new T.InstancedBufferAttribute(new Float32Array(roots),4));
    geo.setAttribute('crownSize',new T.InstancedBufferAttribute(new Float32Array(forms),4));
    geo.instanceCount=forms.length/4;
    const mid=(high+low)*.5;
    geo.boundingSphere=new T.Sphere(new T.Vector3(left+.5*span,mid,top+.5*span),Math.hypot(.735*span,high-mid)+30);
    const mesh=new T.Mesh(geo,material);mesh.name='Photographed forest crowns';mesh.userData.surveyCrowns=surveyCount;scene.add(mesh);
    return mesh;
  }
  function free(mesh){if(mesh){scene.remove(mesh);mesh.geometry.dispose();}}
  return {
    update(p){
      const x=Math.floor(p.x/span),z=Math.floor(p.z/span);
      if(x===lastX&&z===lastZ)return;
      lastX=x;lastZ=z;const keep=new Set();
      for(let j=z-extent;j<=z+extent;j++)for(let i=x-extent;i<=x+extent;i++){
        if(Math.hypot(Math.max(0,Math.abs(i-x)-1)*span,Math.max(0,Math.abs(j-z)-1)*span)>reach)continue;
        const key=i+','+j;keep.add(key);
        if(!blocks.has(key))blocks.set(key,block(i,j));
      }
      for(const [key,mesh] of blocks)if(!keep.has(key)){free(mesh);blocks.delete(key);}
    },
    dispose(){for(const mesh of blocks.values())free(mesh);blocks.clear();base.dispose();material.dispose();}
  };
};
