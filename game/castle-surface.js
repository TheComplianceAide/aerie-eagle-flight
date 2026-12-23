/* Reconstruct the top of the registered NPS Castle Geyser scan. */
(() => {
  'use strict';
  const packetFile = 'yellowstone-data/castle-surface.bin';
  const colorFile = 'yellowstone-data/castle-surface.webp';
  const surveyRange = {
    min:{x:-1004.525634765625,z:-401.8730163574219},
    max:{x:-968.2647094726562,z:-366.2025451660156},
  };

  async function readSurface() {
    const response = await fetch(window.aerieAssetURL?.(packetFile) || packetFile);
    if (!response.ok) throw new Error(`Castle Geyser surface HTTP ${response.status}`);
    const packet = typeof DecompressionStream === 'function' && response.body
      ? await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      : window.pako?.inflate(new Uint8Array(await response.arrayBuffer()));
    const w = 366, h = 359, length = 28 + 4 * w * h;
    if (packet?.byteLength !== length) throw new Error('Castle Geyser surface size does not match its survey');
    const bytes = new Uint8Array(packet.buffer || packet, packet.byteOffset || 0, length);
    const data = new DataView(bytes.buffer, bytes.byteOffset, length);
    if (data.getUint32(0) !== 0x43473031 || data.getUint16(4,true) !== w || data.getUint16(6,true) !== h)
      throw new Error('Invalid Castle Geyser survey header');
    const coords = Array.from({length:5}, (_,index) => data.getFloat32(8 + 4*index,true));
    const [left,top,step,min,tick] = coords;
    if (!coords.every(Number.isFinite) || step < .099 || step > .101 || tick <= 0)
      throw new Error('Invalid Castle Geyser survey coordinates');
    return {w,h,left,top,step,min,tick,rgba:bytes.subarray(28)};
  }

  window.prepareCastleSurface = async function prepareCastleSurface(T, scene, loader, ground) {
    const colorURL = window.aerieAssetURL?.(colorFile) || colorFile;
    const [survey, photograph] = await Promise.allSettled([readSurface(), loader.loadAsync(colorURL)]);
    if (survey.status !== 'fulfilled' || photograph.status !== 'fulfilled') {
      photograph.value?.dispose();
      throw survey.reason || photograph.reason;
    }
    const {w,h,left,top,step,min,tick,rgba} = survey.value;
    const map = photograph.value, width = w*step, depth = h*step;
    const materials = new Map();
    const terrainAnchor = 'uniform sampler2D photo, stone, soil, deposit;';
    scene.traverse(object => {
      const material = object.material, frame = material?.uniforms?.frame?.value;
      if (!object.userData.terrainCaster || !frame || !material.isShaderMaterial ||
          !material.fragmentShader.includes(terrainAnchor) || !material.fragmentShader.includes('void main(){')) return;
      if (frame.x+frame.z >= left && frame.x <= left+width && frame.y+frame.z >= top && frame.y <= top+depth)
        materials.set(material,material.fragmentShader);
    });
    if (!materials.size) {
      map.dispose();
      throw new Error('Castle Geyser terrain is unavailable');
    }

    const heights = new Float32Array(w*h), position = new Float32Array(w*h*3), uv = new Float32Array(w*h*2);
    const triangles = [], present = index => rgba[index*4+2] > 0;
    for (let z = 0, i = 0; z < h; z++) for (let x = 0; x < w; x++, i++) {
      const u = x+.5, v = z+.5, wx = left+u*step, wz = top+v*step;
      const measured = min + (rgba[i*4] + rgba[i*4+1]*256)*tick;
      const edge = rgba[i*4+2]*.01;
      const y = edge < 1.25 ? T.MathUtils.lerp(ground(wx,wz)-.08,measured,T.MathUtils.smoothstep(edge,.09,1.25)) : measured;
      heights[i] = y;
      position.set([wx,y,wz],i*3);
      uv.set([u/w,v/h],i*2);
      if (x+1 >= w || z+1 >= h) continue;
      if (present(i) && present(i+w) && present(i+1)) triangles.push(i,i+w,i+1);
      if (present(i+w) && present(i+w+1) && present(i+1)) triangles.push(i+w,i+w+1,i+1);
    }
    map.flipY=false;map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;map.needsUpdate=true;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(position,3));
    geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
    geometry.setIndex(new T.BufferAttribute(Uint32Array.from(triangles),1));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    // The ground round the cone is lit brighter than a standard surface;
    // return the same share of sky so pale sinter does not read as a dark ring.
    const material = new T.MeshStandardMaterial({map,roughness:.88,metalness:0,color:0xf0eee3,side:T.FrontSide,
      emissive:0xa8adb8,emissiveMap:map});
    const mesh = new T.Mesh(geometry,material);
    mesh.name='Yellowstone · Castle Geyser joined scan';
    mesh.userData.terrainCaster=true;
    mesh.userData.prepareFlightMaterial=true;
    const mask = new T.DataTexture(rgba,w,h,T.RGBAFormat,T.UnsignedByteType);
    mask.needsUpdate=true;
    const bounds = new T.Vector4(left,top,width,depth);
    for (const [terrain,fragment] of materials) {
      terrain.uniforms.castleMask={value:mask};
      terrain.uniforms.castleBounds={value:bounds};
      terrain.fragmentShader='uniform sampler2D castleMask;uniform vec4 castleBounds;\n'+fragment.replace('void main(){',`void main(){
        vec2 castleFootprint=(wp.xz-castleBounds.xy)/castleBounds.zw;
        if(all(greaterThanEqual(castleFootprint,vec2(0.)))&&all(lessThan(castleFootprint,vec2(1.)))&&
            texture2D(castleMask,castleFootprint).a>.9)discard;`);
      terrain.needsUpdate=true;
    }
    scene.add(mesh);

    function reconstructed(x,z) {
      const u=(x-left)/step-.5,v=(z-top)/step-.5,ix=Math.floor(u),iz=Math.floor(v);
      if(ix<0||iz<0||ix>=w-1||iz>=h-1)return null;
      const at=iz*w+ix,a=u-ix,b=v-iz;
      if(a+b<=1){
        if(!(present(at)&&present(at+1)&&present(at+w)))return null;
        return heights[at]*(1-a-b)+a*heights[at+1]+b*heights[at+w];
      }
      if(!(present(at+1)&&present(at+w)&&present(at+w+1)))return null;
      return heights[at+1]*(1-b)+heights[at+w]*(1-a)+heights[at+w+1]*(a+b-1);
    }

    function clipped(x,z) {
      const u=Math.floor((x-left)/step),v=Math.floor((z-top)/step);
      return u>=0&&u<w&&v>=0&&v<h&&rgba[(v*w+u)*4+3]===255;
    }

    return {mesh, range:surveyRange, reconstructed, clipped, patched:materials.size,
      bounds:[left,top,left+width,top+depth],
      elevation(x,z) {
        const stock=ground(x,z), surface=reconstructed(x,z);
        return surface===null ? stock : clipped(x,z) ? surface : Math.max(stock,surface);
      },
      dispose() {
        for (const [terrain,fragment] of materials) {
          terrain.fragmentShader=fragment;
          delete terrain.uniforms.castleMask;
          delete terrain.uniforms.castleBounds;
          terrain.needsUpdate=true;
        }
        materials.clear();
        mesh.removeFromParent();
        geometry.dispose();material.dispose();map.dispose();mask.dispose();
      },
    };
  };
})();
