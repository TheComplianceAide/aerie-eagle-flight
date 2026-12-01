// Replace projected portraits with world-fixed, branched crown geometry where
// the tree subtends enough pixels to resolve its shape. Territory distant from
// the flight keeps the original packed photographs and their depth order.
window.makeFlightCrownMeshes=function(T,scene,world,params,surveyGLSL,touch,models){
  const group=new T.Group();group.name='Resolved tree crowns';scene.add(group);
  const sky=params.landscapeSky,shade=params.landscapeBeam,air=params.landscapeAir;
  const material=new T.ShaderMaterial({side:T.DoubleSide,alphaToCoverage:true,uniforms:{...params,portraits:{value:models.sprays},
    crownSky:sky,crownBeam:shade,crownAir:air},
    vertexShader:surveyGLSL+`
      uniform vec3 landscapeSun;
      attribute vec4 stem;attribute vec4 sizeLight;attribute float needle;
      varying vec2 sprayUV;varying vec3 localPoint,worldNormal,pigment;varying vec4 crown;varying float range;
      void main(){
        float ang=stem.w*6.2831853;
        mat2 yaw=mat2(cos(ang),-sin(ang),sin(ang),cos(ang));
        vec2 offset=yaw*position.xz*sizeLight.y;
        vec3 p=stem.xyz+vec3(offset.x,position.y*sizeLight.x,offset.y);
        vec2 n=yaw*normal.xz;
        worldNormal=normalize(vec3(n.x,normal.y*sizeLight.y/sizeLight.x,n.y));
        sprayUV=uv;localPoint=position;range=length(p-cameraPosition);
        crown=vec4(0.,needle,sizeLight.z,sizeLight.w);
        vec2 uv=landscapeUV(stem.xz);vec3 photo=landscapeSurvey(uv).rgb;
        ${params.landscapeStation.value.z>0?'vec2 local=approachUV(stem.xz);photo=mix(photo,approachPhoto(local).rgb,approachWeight(local));':''}
        float l=dot(photo,vec3(.24,.61,.15));
        vec3 hue=clamp((photo+.02)/(l+.02),vec3(.56),vec3(1.45));
        vec3 season=mix(vec3(.98,1.035,.85),vec3(.91,1.015,.90),needle);
        ${world.region==='dixville'?'season=mix(mix(vec3(1.60,1.03,.55),vec3(1.25,.79,.38),stem.w),season,needle);':''}
        pigment=pow(clamp(.56*l+.06,.15,.35)*mix(season,hue,${world.region==='dixville'?'.31':'.53'}),vec3(2.2));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform sampler2D portraits;uniform vec3 landscapeSun,crownSky,crownBeam,crownAir;
      varying vec2 sprayUV;varying vec3 localPoint,worldNormal,pigment;varying vec4 crown;varying float range;
      void main(){
        float noise=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
        if(noise>=crown.w)discard;
        vec3 n=normalize(worldNormal),p=localPoint;
        vec4 leaves=texture2D(portraits,sprayUV);
        float width=clamp(fwidth(leaves.a),.025,.20);
        float alpha=smoothstep(.22-width,.22+width,leaves.a);
        if(alpha<.15)discard;
        float detail=clamp(dot(leaves.rgb,vec3(.24,.61,.15))/.37,.16,2.15);
        bool bark=sprayUV.y>.6667;
        float direct=max(0.,dot(n,landscapeSun));
        float skyView=clamp(.48+.30*n.y+.25*p.y,.12,1.);
        vec3 lighting=crownSky*(.42+.32*skyView)+crownBeam*direct*(.17+.88*crown.z);
        vec3 hue=clamp((leaves.rgb+.035)/(dot(leaves.rgb,vec3(.24,.61,.15))+.035),vec3(.55),vec3(1.48));
        vec3 col=pigment*mix(vec3(1.),hue,.81)*lighting*pow(detail,1.17);
        if(bark)col=mix(col,vec3(.058,.040,.027)*lighting*detail,.76);
        col+=crownSky*mix(vec3(.82,1.04,.76),hue,.48)*(.007+.014*skyView)*sqrt(detail)*(.72+.28*crown.z);
        gl_FragColor=vec4(mix(col,crownAir,.25*(1.-exp(-range*.00009))),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const batches=new Map(),smooth=T.MathUtils.smoothstep;
  const budget=touch?62000:164000;
  const radius=touch?365:570;
  let previous=new T.Vector3(Infinity,Infinity,Infinity),lastFocal=0;
  const lastDirection=new T.Vector3(),direction=new T.Vector3(),frustum=new T.Frustum(),matrix=new T.Matrix4(),sphere=new T.Sphere();
  function batch(id,count){
    let b=batches.get(id);
    if(b&&b.capacity>=count)return b;
    if(b){group.remove(b.mesh);b.mesh.geometry.dispose();}
    const g=new T.InstancedBufferGeometry(),model=models[id];
    g.setIndex(model.index);
    for(const a of ['position','normal','uv'])g.setAttribute(a,model.attributes[a]);
    const capacity=2**Math.ceil(Math.log2(Math.max(4,count)));
    for(const [a,n] of [['stem',4],['sizeLight',4],['needle',1]])
      g.setAttribute(a,new T.InstancedBufferAttribute(new Float32Array(capacity*n),n).setUsage(T.DynamicDrawUsage));
    const mesh=new T.Mesh(g,material);mesh.frustumCulled=false;mesh.name='Crown mesh · '+(id<8?'hardwood':'conifer')+(id%2?' middle':' near');
    group.add(mesh);b={mesh,g,capacity};batches.set(id,b);return b;
  }
  function update(blocks,camera,focal,force){
    const eye=camera.position;camera.getWorldDirection(direction);
    if(!force&&previous.distanceToSquared(eye)<64&&direction.dot(lastDirection)>.998&&Math.abs(lastFocal-focal)<Math.max(1,.035*focal))return;
    previous.copy(eye);lastDirection.copy(direction);lastFocal=focal;
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));const candidates=[];
    for(const block of blocks.values()){
      if(!block)continue;
      const g=block.geometry,f=g.attributes.crownSize,r=g.attributes.treeRoot,fade=g.attributes.volumeCover;
      if(fade.userDataActive){fade.array.fill(0);fade.needsUpdate=true;fade.userDataActive=false;}
      const bounds=g.boundingSphere;
      if(Math.hypot(Math.max(0,Math.abs(bounds.center.x-eye.x)-160),Math.max(0,Math.abs(bounds.center.z-eye.z)-160))>radius)continue;
      for(let i=0;i<r.count;i++){
        const x=r.getX(i),y=r.getY(i),z=r.getZ(i),h=f.getX(i),w=f.getY(i)*.56,source=f.getW(i);
        const distance=Math.max(1,Math.hypot(x-eye.x,y+.60*h-eye.y,z-eye.z));
        sphere.center.set(x,y+.5*h,z);sphere.radius=Math.hypot(w,.5*h)+14;
        if(distance>radius||!frustum.intersectsSphere(sphere))continue;
        const px=focal*Math.min(h,2.35*w)/distance;
        const weight=smooth(px,8,15)*(1-smooth(distance,radius*.87,radius));
        if(weight<=.015)continue;
        const native=source<1.5?smooth(distance,Math.max(26,w*2.5),Math.max(60,w*4.7)):1;
        if(native<.015)continue;
        const phase=r.getW(i),variant=(f.getZ(i)>.5?4:0)+Math.min(3,Math.floor(phase*4));
        candidates.push({i,fade,x,y,z,h,w,phase,light:source%1,variant,px,weight,native});
      }
    }
    candidates.sort((a,b)=>b.px-a.px);
    let remaining=budget;const lists=new Map();
    for(const t of candidates){
      let level=t.px>(touch?60:48)?0:1;
      if(!level&&remaining<models[t.variant*2].index.count/3+5000)level=1;
      const id=t.variant*2+level,cost=models[id].index.count/3;
      if(remaining<cost)break;
      remaining-=cost;
      t.fade.setX(t.i,t.weight);t.fade.userDataActive=true;t.fade.needsUpdate=true;
      if(!lists.has(id))lists.set(id,[]);lists.get(id).push(t);
    }
    for(const [id,b] of batches)if(!lists.has(id))b.mesh.visible=false;
    for(const [id,list] of lists){
      const b=batch(id,list.length),a=b.g.attributes;
      list.forEach((t,j)=>{
        a.stem.setXYZW(j,t.x,t.y,t.z,t.phase);
        a.sizeLight.setXYZW(j,t.h,t.w,t.light,t.weight*t.native);
        a.needle.setX(j,+(t.variant>=4));
      });
      for(const name of ['stem','sizeLight','needle'])a[name].needsUpdate=true;
      b.g.instanceCount=list.length;b.mesh.visible=true;
    }
  }
  return {update,dispose(){for(const b of batches.values())b.g.dispose();for(const g of models)g.dispose();material.dispose();group.removeFromParent();}};
};
