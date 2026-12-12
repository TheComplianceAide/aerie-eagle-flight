// Cast the actual pitched roof and two porch posts onto the deck, doorway,
// loose furniture and jambs. The rest of the scene keeps its native lighting.
window.installSouthCampLight=function(T,scene,world,architecture,originals){
  const house=scene.getObjectByName('Lakeside camp cabin');
  if(!house||!world.sunDirection)return;
  house.updateWorldMatrix(true,false);
  const toLocal=house.matrixWorld.clone().invert();
  const sun=world.sunDirection.clone().transformDirection(toLocal);
  const enabled={value:1},materials=new Set(),restores=[];
  for(const mesh of house.children){
    if(mesh.isMesh&&mesh.name.startsWith('Cabin ')&&mesh.material.isMeshStandardMaterial)materials.add(mesh.material);
  }
  for(const mesh of architecture.children){
    if(mesh.isMesh&&mesh.material.isMeshStandardMaterial)materials.add(mesh.material);
  }
  const shade=`
    uniform vec3 campLightRay;
    uniform float campLightEnabled;
    varying vec3 campLightPoint;
    float campOcclusion(vec3 p){
      float coverage=0.;
      for(int side=0;side<2;side++){
        float s=side==0?-1.:1.;
        float denominator=campLightRay.y+s*(.73/2.33)*campLightRay.x;
        if(denominator<=.001)continue;
        float t=(3.11-s*(.73/2.33)*p.x-p.y)/denominator;
        vec3 hit=p+t*campLightRay;
        float inside=min(min(s*hit.x+.012,2.33-s*hit.x),min(hit.z+2.98,2.99-hit.z));
        float edge=max(.025,t*.013);
        coverage=max(coverage,smoothstep(-edge,edge,inside)*smoothstep(.045,.11,t));
      }
      float lengthSquared=dot(campLightRay.xz,campLightRay.xz);
      if(lengthSquared>.001){
        for(int i=0;i<2;i++){
          vec2 center=vec2(i==0?-1.97:1.97,2.645);
          float t=dot(center-p.xz,campLightRay.xz)/lengthSquared;
          vec3 hit=p+t*campLightRay;
          float radius=.073-length(hit.xz-center),edge=.015+max(0.,t)*.012;
          float post=smoothstep(-edge,edge,radius)*smoothstep(.07,.14,t);
          coverage=max(coverage,post*smoothstep(-.01,.04,hit.y)*(1.-smoothstep(2.26,2.33,hit.y)));
        }
      }
      return coverage;
    }
  `;
  for(const material of materials){
    const zinc=architecture.children.some(o=>o.material===material&&o.name.endsWith(' · campZinc'));
    const original=material.onBeforeCompile,key=material.customProgramCacheKey;
    const previousKey=key.call(material);
    material.onBeforeCompile=function(shader,renderer){
      original.call(this,shader,renderer);
      shader.uniforms.campLightFrame={value:toLocal};shader.uniforms.campLightRay={value:sun};shader.uniforms.campLightEnabled=enabled;
      shader.vertexShader='uniform mat4 campLightFrame;varying vec3 campLightPoint;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        #include <project_vertex>
        campLightPoint=(campLightFrame*modelMatrix*vec4(transformed,1.)).xyz;`);
      if(zinc){
        // Sample the thirteen physical sheet widths in cabin space. The
        // ridge folds overlap the long seams, so keep their finish clean.
        shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
          #include <color_fragment>
          float sheet=(campLightPoint.z+2.98)*(13./5.97);
          float coverage=fwidth(sheet);
          float distanceToFold=min(fract(sheet),1.-fract(sheet));
          float fold=1.-smoothstep(.035,.13+.32*coverage,distanceToFold);
          float panel=floor(sheet);
          float stock=fract(sin(7.1*panel+2.5)*317.14);
          float grain=sin(9.3*sheet+.51*campLightPoint.x+6.*stock);
          float wear=smoothstep(.32,2.32,abs(campLightPoint.x)+.22*grain);
          float film=.21+.32*stock+.26*wear+.21*fold;
          float face=smoothstep(.12,.18,abs(campLightPoint.x));
          float close=face*(1.-smoothstep(.17,.65,coverage))*campLightEnabled;
          vec3 finish=mix(vec3(.67,.76,.82),vec3(.28,.19,.12),film*wear);
          diffuseColor.rgb*=mix(vec3(1.),finish*(1.16-.52*film),close);
        `);
      }
      shader.fragmentShader=shade+shader.fragmentShader.replace('#include <lights_fragment_end>',`
        #include <lights_fragment_end>
        if(campLightEnabled>.5&&abs(campLightPoint.x)<2.55&&campLightPoint.z>.90&&campLightPoint.z<3.85&&campLightPoint.y<3.05){
          float blocked=campOcclusion(campLightPoint);
          float interior=max(0.,min(2.33-abs(campLightPoint.x),2.99-campLightPoint.z));
          float shelter=smoothstep(0.,1.36,interior)*(1.-smoothstep(2.27,2.56,campLightPoint.y));
          reflectedLight.directDiffuse*=1.-.91*blocked;
          reflectedLight.directSpecular*=1.-.96*blocked;
          reflectedLight.indirectDiffuse*=mix(vec3(1.),vec3(.52,.57,.62),shelter);
        }`);
    };
    material.customProgramCacheKey=()=>previousKey+(zinc?'-south-camp-zinc':'-south-camp-canopy');
    material.needsUpdate=true;
    restores.push(()=>{material.onBeforeCompile=original;material.customProgramCacheKey=key;material.needsUpdate=true;});
  }
  originals.push({apply:on=>{enabled.value=on?1:0;},dispose:()=>restores.forEach(f=>f())});
};
