(() => {
  'use strict';
// Local stock stone transforms supply both receiver horizons in this atlas.
// The lower strip holds the existing aggregate scan relief and segmented stone faces.
async function installSurryRockfill(T,scene,world) {
  if(world?.region!=='surry'||!world.landformMesh)return null;
  const asset='surry-rockfill/rockfill.webp';
  const map=await new T.TextureLoader().loadAsync(window.aerieAssetURL?.(asset)||asset);
  map.flipY=false;map.colorSpace=T.NoColorSpace;
  const gain={value:1},uniforms={fillMap:{value:map},fillGain:gain};
  const shared=`
    uniform sampler2D fillMap;uniform float fillGain;
    vec2 fillStation(vec2 p){
      vec2 a=normalize(vec2(545.,43.));vec2 off=p-vec2(-1070.,-2635.);
      return vec2(dot(off,a),dot(off,vec2(-a.y,a.x)));
    }
    float fillWeight(vec2 s,float d){
      vec2 border=min(s-vec2(260.,-64.),vec2(548.,65.)-s);
      return fillGain*smoothstep(0.,8.,min(border.x,border.y))*(1.-smoothstep(170.,320.,d));
    }
    vec3 fillHorizon(vec2 s){
      return texture2D(fillMap,((s-vec2(260.,-64.))*4.+.5)/vec2(1153.,1031.)).rgb;
    }
    vec3 fillScan(vec2 uv,float x){
      // Derivatives before wrapping prevent a blurry joint at each repeat.
      // Far mip levels average in the atlas neighbours, which drew a pale grid:
      // cap the footprint and stay that far inside the scan.
      vec2 atlasSize=vec2(1153.,1031.),scale=511./atlasSize;
      vec2 gx=dFdx(uv),gy=dFdy(uv);
      float foot=max(length(gx),length(gy)),keep=min(1.,.03/max(foot,1e-6));
      float inset=min(foot*keep*.75+1./511.,.036);
      return textureGrad(fillMap,(vec2(x,518.)+.5)/atlasSize+(inset+fract(uv)*(1.-2.*inset))*scale,
        gx*keep*scale,gy*keep*scale).rgb;
    }`;
  function edgeAttributes(g){
    const pos=g.attributes.position,norm=g.attributes.normal,corner=new Map(),edges=new Map();
    const point=i=>new T.Vector3().fromBufferAttribute(pos,i);
    const key=p=>p.toArray().map(v=>Math.round(v*10000)).join(',');
    const edgeKey=(a,b)=>[key(a),key(b)].sort().join('/');
    const smooth=new Float32Array(pos.count*3),distances=new Float32Array(pos.count*3);
    for(let i=0;i<pos.count;i++){
      const p=point(i),k=key(p),n=new T.Vector3().fromBufferAttribute(norm,i);
      if(!corner.has(k))corner.set(k,new T.Vector3());corner.get(k).add(n);
      const other=point(i-i%3+(i%3+1)%3),e=edgeKey(p,other);
      if(!edges.has(e))edges.set(e,[]);edges.get(e).push(n);
    }
    for(let i=0;i<pos.count;i+=3){
      const vertices=[point(i),point(i+1),point(i+2)];
      for(let k=0;k<3;k++){
        const a=vertices[(k+1)%3],b=vertices[(k+2)%3],v=vertices[k];
        const ns=edges.get(edgeKey(a,b));
        const coplanar=ns.length>1&&ns[0].dot(ns[1])>.997;
        const altitude=v.clone().sub(a).cross(b.clone().sub(a)).length()/a.distanceTo(b);
        for(let j=0;j<3;j++)distances[(i+j)*3+k]=coplanar?5:(j===k?altitude:0);
        corner.get(key(v)).clone().normalize().toArray(smooth,(i+k)*3);
      }
    }
    g.setAttribute('fillSoft',new T.BufferAttribute(smooth,3));
    g.setAttribute('fillEdges',new T.BufferAttribute(distances,3));
  }
  const surfaces=new Set(),blocks=new Set();
  world.landformMesh.traverse(o=>{if(o.isMesh&&o.material.fragmentShader?.includes('c=mix(c,field,armor*.98);'))surfaces.add(o.material);});
  scene.traverse(o=>{
    if(o.isInstancedMesh&&o.name.startsWith('Surry graded quarry armor')){blocks.add(o.material);edgeAttributes(o.geometry);}
  });
  if(!surfaces.size||!blocks.size){
    map.dispose();
    throw new Error('Surry rockfill owners unavailable');
  }
  for(const material of surfaces){
    Object.assign(material.uniforms,uniforms);
    material.fragmentShader=shared+material.fragmentShader.replace('c=mix(c,field,armor*.98);',`
      vec2 station=vec2(along,across);float useFill=fillWeight(station,d);
      if(useFill>.002){
        vec3 cover=fillHorizon(station);
        float scaleChange=smoothstep(.36,.67,coarseWeight);
        vec2 coarseUV=coarse,fineUV=fine;
        vec3 h1=fillScan(coarseUV,0.),h2=fillScan(fineUV,0.);
        vec3 eye=normalize(cameraPosition-wp);
        vec2 projected=vec2(dot(eye.xz,damAxis),dot(eye.xz,vec2(-damAxis.y,damAxis.x)));
        float glance=1./max(.38,abs(dot(eye,normal)));
        float near=1.-smoothstep(26.,90.,d);
        coarseUV+=projected*(h1.r-.49)*glance*.031*near;
        fineUV+=projected*(h2.r-.49)*glance*.024*near;
        vec3 aggregateNew=mix(texture2D(damRiprap,fineUV).rgb,texture2D(damRiprap,coarseUV).rgb,scaleChange);
        vec3 recessed=mix(h2,h1,scaleChange);
        vec2 g1=(h1.gb-.5)*1.88,g2=mat2(.8,.6,-.6,.8)*(h2.gb-.5)*1.68;
        vec2 slope=mix(g2,g1,scaleChange);
        vec3 alongW=vec3(damAxis.x,0.,damAxis.y);
        vec3 crossW=normalize(cross(alongW,normal));
        vec3 grainN=normalize(normal-alongW*slope.x-crossW*slope.y);
        float strength=clamp((.21+max(0.,dot(grainN,sun)))/(.21+max(0.,dot(normal,sun))),.36,1.92);
        float interstice=smoothstep(.24,.69,recessed.r);
        vec3 skyFill=ambient*(.26+.74*cover.r);
        vec3 sunFill=direct*(.08+.92*cover.g)*strength;
        vec3 colored=aggregateNew*vec3(.99,.992,1.)*(1.-.21*damp);
        vec3 exposed=pow(colored,vec3(2.2))*(skyFill+sunFill)*(.39+.81*interstice)*(1.+.22*relief);
        field=mix(field,exposed,useFill);
      }
      // Runs of different stone sizes cross the embankment. The survey shows one
      // pale grey rock, so they differ in brightness far more than in hue.
      float course=along+.38*across+2.5*sin(.089*along+.05*across);
      float blend=.5+.27*cos(.47*course)+.23*sin(.19*course+.42*across);
      vec3 drift=mix(vec3(1.02,1.07,1.13),vec3(1.20,1.17,1.11),blend);
      float wetStone=1.-smoothstep(.19,2.65,wp.y-shoreLevel+.32*sin(course*.74));
      field*=mix(vec3(1.),drift*(1.-.47*wetStone),fillGain);
      c=mix(c,field,armor*.98);`);
    material.needsUpdate=true;
  }
  for(const material of blocks){
    const original=material.onBeforeCompile,oldKey=material.customProgramCacheKey();
    material.customProgramCacheKey=()=>oldKey+'-surry-rockfill-v2';
    material.onBeforeCompile=function(shader,r){
      original.call(this,shader,r);Object.assign(shader.uniforms,uniforms);
      const vary='varying vec3 fillPoint,fillSmooth,fillDist;varying float fillCrown,fillChip;';
      shader.vertexShader='attribute vec3 fillSoft,fillEdges;'+vary+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
        fillPoint=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
        fillCrown=smoothstep(-.46,.46,position.y);fillDist=fillEdges;
        mat3 fillAxes=mat3(instanceMatrix);vec3 adjusted=fillSoft/vec3(dot(fillAxes[0],fillAxes[0]),dot(fillAxes[1],fillAxes[1]),dot(fillAxes[2],fillAxes[2]));
        fillSmooth=normalize(normalMatrix*fillAxes*adjusted);
        fillChip=floor(fract(sin(dot(instanceMatrix[3].xz,vec2(.07143,.02047)))*438.3)*16.);`);
      shader.fragmentShader=vary+shared+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
        vec2 location=fillStation(fillPoint.xz);
        float localAmount=fillWeight(location,distance(cameraPosition,fillPoint));
        vec3 visibility=vec3(1.);
        if(localAmount>.002){
          vec2 chip=vec2(mod(fillChip,4.),floor(fillChip/4.));
          // Mirror the interior of one segmented grain across the bearing faces.
          vec2 uv=abs(fract(vMapUv*.72+.13)*2.-1.);
          vec2 atlas=(vec2(514.,518.)+chip*128.+2.+124.*uv)/vec2(1153.,1031.);
          vec3 mineral=texture2D(fillMap,atlas).rgb;
          diffuseColor.rgb=mix(diffuseColor.rgb,pow(mineral,vec3(2.2))*vec3(1.15,1.12,1.09),localAmount*.82);
          // Weathering follows the quarry face, independent of camera direction.
          float iron=smoothstep(.28,.83,fract(fillChip*.618034));
          vec3 granite=mix(vec3(.96,1.01,1.07),vec3(1.16,1.11,1.02),iron);
          float band=dot(fillPoint,vec3(.87,2.53,.61))+fillChip;
          float vein=1.-smoothstep(.04,.29+fwidth(band),abs(sin(band+.49*mineral.g)));
          float lightBand=vein*(1.-smoothstep(.21,1.3,fwidth(band)));
          diffuseColor.rgb*=mix(vec3(1.),granite*(.90+.22*lightBand),localAmount);
          visibility=fillHorizon(location);
        }`).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        if(localAmount>.002){
          // A short normal transition rounds the split edge without moving the
          // existing cap plane that supplies perching contact.
          float edge=min(fillDist.x,min(fillDist.y,fillDist.z));
          float rim=(1.-smoothstep(.017,.14,edge))*localAmount;
          normal=normalize(mix(normal,normalize(fillSmooth),.66*rim));
        }`).replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
        if(localAmount>.002){
          float nearGround=mix(visibility.r,visibility.b,fillCrown);
          reflectedLight.indirectDiffuse*=mix(1.,(.21+.79*nearGround)*(.38+.76*fillCrown),localAmount);
          reflectedLight.directDiffuse*=mix(1.,(.09+.91*mix(visibility.g,visibility.b,fillCrown))*(.37+.83*fillCrown),localAmount);
        }`);
    };
    material.needsUpdate=true;
  }
  return {materials:surfaces.size,blockMaterials:blocks.size,
    setEnabled(on){gain.value=on?1:0;},
    dispose(){gain.value=0;map.dispose();}
  };
}

window.installSurryRockfill=installSurryRockfill;
})();
