// Give the photographed outer foliage of each surveyed stand a three-dimensional
// crown. Inner branches and the silhouettes at the tips remain the native trees.
window.makeLandscapeCanopy=function(T,scene,world,params,surveyGLSL,touch,profiles) {
  const grid=world.treeGrid;
  if(!grid?.cells?.size||!grid.cell||!profiles)return null;
  const reach=touch?720:1320,span=360,extent=Math.ceil(reach/span);
  const material=new T.ShaderMaterial({uniforms:{...params,branchProfiles:{value:profiles},standSun:{value:world.sunMask||null}},
    vertexShader:surveyGLSL+`
      uniform vec3 landscapeSun;uniform sampler2D standSun;
      attribute vec4 treeRoot;attribute vec3 crownSize;
      varying vec2 crownUV;
      varying vec3 standLight,rightEye,upEye,toEye,treeSite;
      varying vec4 form;varying vec2 profileCell;
      varying float crownRange,ridgeLight;
      void main(){
        float h=crownSize.x,r=crownSize.y*.54;float species=crownSize.z;
        vec3 center=treeRoot.xyz+vec3(0.,h*mix(.66,.62,species),0.);
        toEye=normalize(cameraPosition-center);
        rightEye=normalize(vec3(toEye.z+.00001,0.,-toEye.x));upEye=cross(toEye,rightEye);
        float high=toEye.y*toEye.y,height=h*mix(.36,.40,species);
        float projected=sqrt(height*height*(1.-high)+r*r*high);
        vec3 pos=center+rightEye*position.x*r+upEye*position.y*projected;
        crownUV=position.xy;treeSite=center;form=vec4(r,projected,treeRoot.w,species*(1.-high));
        profileCell=vec2(species*2.+step(.50,treeRoot.w),smoothstep(.25,.77,max(toEye.y,0.)));
        crownRange=length(cameraPosition-center);
        vec4 field=landscapeSurvey(landscapeUV(center.xz));
        ${params.landscapeStation.value.z>0?'vec2 local=approachUV(center.xz);field.rgb=mix(field.rgb,approachPhoto(local).rgb,approachWeight(local));':''}
        float l=dot(field.rgb,vec3(.24,.61,.15));
        vec3 observed=clamp((field.rgb+.025)/(l+.025),vec3(.55),vec3(1.36));
        vec3 pigment=mix(vec3(.84,1.10,.73),vec3(.66,1.02,.83),species);
        ${world.region==='dixville'?'pigment=mix(vec3(1.52,.98,.52),pigment,species);':''}
        float exposure=clamp((field.a-.40)/.59,0.,1.);
        ridgeLight=${world.sunMask?'texture2D(standSun,clamp(.5+vec2(center.x,-center.z)/'+(world.forestLightSpan||8000).toFixed(1)+',.001,.999)).r':'exposure'};
        standLight=mix(pigment,observed,.40)*pow(clamp(l,.13,.46),2.2)*
          (landscapeSky*(.64+.44*exposure)+landscapeBeam*(.11+.49*exposure));
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }`,
    fragmentShader:`
      uniform sampler2D landscapeSheet,branchProfiles;uniform vec2 landscapeScale;uniform vec3 landscapeSun,landscapeAir;
      varying vec2 crownUV;varying vec3 standLight,rightEye,upEye,toEye,treeSite;
      varying vec4 form;varying vec2 profileCell;varying float crownRange,ridgeLight;
      void main(){
        float handoff=smoothstep(58.,124.,crownRange)*(1.-smoothstep(${Math.round(reach*.72)}.,${reach}.,crownRange));
        if(handoff<=0.)discard;
        float stipple=fract(dot(floor(gl_FragCoord.xy),vec2(.75487767,.5698403)));
        if(stipple>handoff)discard;
        vec2 v=crownUV;
        float asymmetry=.064*sin(4.7*v.y+6.28*form.z)+.040*sin(10.8*v.y+4.3*form.z);
        v.x=(v.x+asymmetry)*(1.+form.w*(.50*v.y+.22*v.y*v.y));
        float radius=dot(v,v);
        vec2 tile=.018+.964*(crownUV*.5+.5);if(form.z>.5)tile.x=1.-tile.x;
        vec4 flank=texture2D(branchProfiles,vec2((profileCell.x+tile.x)*.25,(1.+tile.y)*.5));
        vec4 top=texture2D(branchProfiles,vec2((profileCell.x+tile.x)*.25,tile.y*.5));
        vec2 weights=vec2(flank.a*(1.-profileCell.y),top.a*profileCell.y);
        float cover=weights.x+weights.y;
        if(cover<.24+.16*smoothstep(.65,1.12,radius))discard;
        vec3 captured=(flank.rgb*weights.x+top.rgb*weights.y)/cover;
        float value=dot(captured,vec3(.24,.61,.15));
        captured=mix(value*vec3(.82,1.025,.88),captured,${world.region==='dixville'?'.66':'.30'});
        float cap=sqrt(max(.0,1.-radius));
        vec3 p=treeSite+rightEye*(crownUV.x*form.x)+upEye*(crownUV.y*form.y)+toEye*(cap*form.x);
        vec2 station=(p.xz+vec2(.48,-.22)*p.y)/43.+form.z;
        vec2 uv=.01+.98*(1.-abs(2.*fract(station*.5)-1.));
        vec3 leaves=texture2D(landscapeSheet,landscapeScale*vec2((1.+uv.x)*.25,1.+uv.y*.25)).rgb*2.-1.;
        float cluster=clamp(.79*leaves.r+.44*leaves.b,-.72,.86);
        vec3 normal=normalize(rightEye*v.x+upEye*v.y+toEye*cap);
        float direct=max(0.,dot(normal,landscapeSun));
        float sky=.45+.36*normal.y+.21*cap;
        vec3 localLight=clamp(standLight/vec3(.084,.105,.075),vec3(.14),vec3(.91));
        vec3 foliage=pow(max(captured,vec3(.001)),vec3(2.2))*localLight*
          (vec3(.43,.54,.68)*sky+vec3(.94,.78,.57)*(.06+.68*direct)*ridgeLight)*(1.+cluster*.47);
        float air=.33*(1.-exp(-max(0.,crownRange-180.)*.000075));
        gl_FragColor=vec4(mix(foliage,landscapeAir,air),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const quad=new T.PlaneGeometry(2,2),blocks=new Map();
  let lastX=Infinity,lastZ=Infinity;
  function block(bx,bz){
    const left=bx*span,top=bz*span,right=left+span,bottom=top+span;
    const roots=[],forms=[];let low=Infinity,high=-Infinity;
    for(let j=Math.floor(top/grid.size);j<Math.ceil(bottom/grid.size);j++)for(let i=Math.floor(left/grid.size);i<Math.ceil(right/grid.size);i++){
      const cell=grid.cells.get(grid.cell((i+.5)*grid.size,(j+.5)*grid.size));
      if(!cell)continue;
      for(const t of cell){
        if(t.x<left||t.x>=right||t.z<top||t.z>=bottom||!Number.isFinite(t.y)||!(t.height>=5)||!(t.width>=2))continue;
        const seed=Math.sin(t.x*.0729+t.z*.0397)*1543.71;
        roots.push(t.x,t.y,t.z,seed-Math.floor(seed));forms.push(t.height,t.width,t.conifer?1:0);
        low=Math.min(low,t.y);high=Math.max(high,t.y+t.height);
      }
    }
    if(!roots.length)return null;
    const geo=new T.InstancedBufferGeometry();
    geo.setAttribute('position',quad.attributes.position);geo.setIndex(quad.index);
    geo.setAttribute('treeRoot',new T.InstancedBufferAttribute(new Float32Array(roots),4));
    geo.setAttribute('crownSize',new T.InstancedBufferAttribute(new Float32Array(forms),3));
    geo.instanceCount=forms.length/3;
    const mid=(high+low)*.5;
    geo.boundingSphere=new T.Sphere(new T.Vector3(left+.5*span,mid,top+.5*span),Math.hypot(.71*span+.025*span,high-mid)+25);
    const mesh=new T.Mesh(geo,material);mesh.name='Photographed forest crowns';scene.add(mesh);return mesh;
  }
  function free(mesh){if(mesh){scene.remove(mesh);mesh.geometry.dispose();}}
  return {update(p){
    const x=Math.floor(p.x/span),z=Math.floor(p.z/span);
    if(x===lastX&&z===lastZ)return;
    lastX=x;lastZ=z;
    const keep=new Set();
    for(let j=z-extent;j<=z+extent;j++)for(let i=x-extent;i<=x+extent;i++){
      if(Math.hypot(Math.max(0,Math.abs(i-x)-1)*span,Math.max(0,Math.abs(j-z)-1)*span)>reach)continue;
      const key=i+','+j;keep.add(key);
      if(!blocks.has(key))blocks.set(key,block(i,j));
    }
    for(const [key,mesh] of blocks)if(!keep.has(key)){free(mesh);blocks.delete(key);}
  },dispose(){for(const mesh of blocks.values())free(mesh);blocks.clear();quad.dispose();material.dispose();}};
};
