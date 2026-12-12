// Metric, tiled albedo and height from photographed ground samples. The region's
// imagery sets the large-scale colors. Rock joints, needles and duff supply relief.
window.aerieApproachSurface=(()=>{
  const preset=id=>({canyon:'desert',acadia:'coast',lofoten:'coast',labrador:'coast',yellowstone:'thermal',
    alaska:'conifer',crater:'conifer',yosemite:'conifer',swiss:'conifer'}[id]||'forest');
  function controls(T,world){
    return world.approachMaterial||(world.approachMaterial={
      standFieldBounds:{value:new T.Vector4()},standFieldUV:{value:new T.Vector4()},
      approachGround:{value:null},approachStrength:{value:0},
      approachRoot:{value:new T.Vector4(0,0,0,0)},approachSeat:{value:new T.Vector4(0,0,0,0)},approachAxis:{value:new T.Vector2(0,1)}
    });
  }
  const common=`
    uniform sampler2D approachGround;
    uniform float approachStrength;
    vec4 approachTex(vec2 q,float tile){
      vec2 cell=vec2(mod(tile,2.),floor(tile*.5));
      vec2 st=.5*(cell+.015625+fract(q)*.96875);
      #if __VERSION__ >= 300
      return textureGrad(approachGround,st,dFdx(q)*.484375,dFdy(q)*.484375);
      #elif defined(GL_EXT_shader_texture_lod)
      return texture2DGradEXT(approachGround,st,dFdx(q)*.484375,dFdy(q)*.484375);
      #else
      return texture2D(approachGround,st);
      #endif
    }
    vec3 stoneWeights(vec3 n){
      vec3 a=n*n;
      a*=a;
      return a/max(.0001,a.x+a.y+a.z);
    }
    vec3 stonePlane(vec2 uv){
      vec2 q=uv*.48;vec4 stone=approachTex(q,0.);
      vec4 seams=approachTex(mat2(.82,.57,-.57,.82)*uv*.136+vec2(.37,.83),0.);
      float light=clamp(1.+.49*(stone.a-.48)+.56*(seams.a-.47),.66,1.29);
      return mix(stone.rgb,seams.rgb,.29)*light;
    }
    vec3 rockGrain(vec3 p,vec3 n){
      vec3 w=stoneWeights(n);
      return w.x*stonePlane(vec2(p.z,-p.y))+w.y*stonePlane(p.xz)+w.z*stonePlane(vec2(-p.x,-p.y));
    }
    vec3 localSurface(vec3 base,vec3 p,vec3 n,float canopy,float wall,float cover,float protect,float d){
      float w=approachStrength*(1.-smoothstep(160.,314.,d))*protect;
      if(w<.002)return base;
      float ledge=clamp(.91*wall+.88*(1.-smoothstep(.28,.70,cover))*(1.-canopy),0.,1.);
      vec3 stone=rockGrain(p,n);
      vec2 q=mat2(.87,.49,-.49,.87)*p.xz;
      float under=smoothstep(.14,.58,canopy+.34*cover);
      float tile=under>.46?1.:2.;
      vec4 land=approachTex(q*.34+vec2(.11,.47),tile);
      vec4 broad=approachTex(mat2(.79,-.61,.61,.79)*q*.117,tile);
      vec3 organic=mix(land.rgb,broad.rgb,.28)*(.76+.44*land.a);
      vec3 swatch=mix(organic,stone,ledge);
      float y=dot(swatch,vec3(.25,.60,.15));
      vec3 ratio=clamp((swatch+.037)/(y+.037),vec3(.76),vec3(1.22));
      float contrast=clamp(pow(max(y,.04)/.457,1.24),.52,1.74);
      // The underlying photometry and lighting cover night as well as day.
      return base*mix(vec3(1.),mix(vec3(1.),ratio,.42)*contrast,w*.87);
    }`;
  function setupRock(T,material,world){
    const seed=controls(T,world);
    const prev=material.onBeforeCompile,cache=material.customProgramCacheKey.bind(material);
    const previousKey=cache();
    material.customProgramCacheKey=()=>previousKey+'|approach-substrate';
    material.onBeforeCompile=function(shader,...args){
      prev.call(this,shader,...args);Object.assign(shader.uniforms,seed);
      shader.vertexShader='varying vec3 approachPoint,approachNormal;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n approachPoint=(modelMatrix*vec4(position,1.)).xyz;approachNormal=normalize(mat3(modelMatrix)*normal);');
      shader.fragmentShader=common+'\nvarying vec3 approachPoint,approachNormal;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        if(approachStrength>.01){
          vec3 scan=rockGrain(approachPoint,normalize(approachNormal));
          float srcL=dot(scan,vec3(.25,.60,.15)),baseL=dot(diffuseColor.rgb,vec3(.25,.60,.15));
          vec3 mineral=clamp((scan+.04)/(srcL+.04),vec3(.72),vec3(1.30));
          vec3 calibrated=mix(diffuseColor.rgb,baseL*mineral,.47);
          diffuseColor.rgb=mix(diffuseColor.rgb,calibrated*clamp(pow(max(.02,srcL)/.43,1.75),.38,2.05),.94);
        }`);
    };
  }
  return {preset,common,setupRock,controls};
})();
