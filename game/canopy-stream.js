/* Regional near-flight vegetation. Distances and signed cell coordinates are local metres.
   The far forest stays with each world's original renderer. A coverage texture identifies
   individual original roots replaced by finished, visible specimen geometry. */
(() => {
  const CELL = 128, TAU = Math.PI * 2, maskSide = 256;
  const key = (x,z) => x + ',' + z;
  const clamp = (n,lo,hi) => Math.min(hi,Math.max(lo,n));
  const rangeFade = (a,b,n) => {
    const t=clamp((n-a)/(b-a),0,1);
    return t*t*(3-2*t);
  };
  const urlFor = name => {
    const path='canopy-data/'+name;
    return window.aerieAssetURL?.(path)||path;
  };
  async function unpack(name,signal,url=urlFor(name)) {
    const response=await fetch(url,{signal});
    if(!response.ok)throw Error('Canopy asset '+name+' returned '+response.status);
    if(typeof DecompressionStream==='function' && response.body){
      return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    }
    if(window.pako)return window.pako.inflate(new Uint8Array(await response.arrayBuffer())).buffer;
    throw Error('Gzip decoding is unavailable for canopy assets');
  }
  // These original models resolve to public files on the production site. Keep the
  // allowlist explicit so a new or access-controlled specimen never gains a public alias.
  const publicModels=new Set(`alaska-alder alaska-cottonwood alaska-hemlock alaska-tree
    canyon-mormon-tea canyon-sand-sage canyon-tree crater-red-fir crater-tree crater-whitebark
    dixville-balsam dixville-beech dixville-birch dixville-spruce dixville-tree
    labrador-birch labrador-fir labrador-labrador-tea labrador-tree lofoten-heath lofoten-tree lofoten-willow
    moosehead-birch moosehead-cedar moosehead-mature moosehead-red-spruce moosehead-tree
    surry-birch surry-maple surry-tree surry-white-pine swiss-dwarf-willow swiss-spruce swiss-stone-pine swiss-tree
    winnipesaukee-birch winnipesaukee-maple winnipesaukee-oak winnipesaukee-tree
    yosemite-cottonwood yosemite-incense yosemite-oak yosemite-tree yosemite-white-fir`.split(/\s+/));
  const packedDir='regional-packed-v1/';
  const marker=0xc7;
  const blockCount=4096;
  let scratch;
  function meshLayout(buffer,packed){
    const view=new DataView(buffer);
    const size=view.getUint32(0,true);
    if((size>>>24)!==(packed?marker:0))throw Error('Unrecognized canopy mesh format');
    const length=size&0xffffff;
    const base=4+length;
    if(base>buffer.byteLength)throw Error('Incomplete canopy header');
    const records=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,length)));
    if(!Array.isArray(records))throw Error('Invalid canopy record list');
    let end=base;
    for(const {p,v,i} of records){
      const offset=base+p;
      if(![p,v,i].every(n=>Number.isSafeInteger(n)&&n>=0)||offset<end)
        throw Error('Invalid canopy mesh layout');
      end=offset+v*16+i*(v>65535?4:2);
      if(end>buffer.byteLength)throw Error('Incomplete canopy model');
    }
    return {base,records};
  }
  function* blocks(layout){
    for(const {p,v,i} of layout.records){
      let start=layout.base+p;
      for(const [count,stride] of [[v,16],[i,v>65535?4:2]]){
        for(let first=0;first<count;first+=blockCount){
          const n=Math.min(blockCount,count-first);
          yield [start,n,stride];
          start+=n*stride;
        }
      }
    }
  }
  function restoreBlock(bytes,start,count,stride){
    // A shared 64 KiB scratch buffer suffices for every model, including concurrent loads.
    // The byte planes and their deltas are independent within each block.
    for(let c=0;c<stride;c++){
      let previous=0;
      let dst=c;
      for(let i=start+c*count,end=i+count;i<end;i++,dst+=stride){
        previous=(previous+bytes[i])&255;
        scratch[dst]=previous;
      }
    }
    bytes.set(scratch.subarray(0,count*stride),start);
  }
  function checkAbort(signal){
    if(signal?.aborted)throw signal.reason||new DOMException('Aborted','AbortError');
  }
  async function restoreMesh(buffer,signal){
    checkAbort(signal);
    const layout=meshLayout(buffer,true);
    const bytes=new Uint8Array(buffer);
    scratch ||= new Uint8Array(blockCount*16);
    let slice=performance.now();
    for(const [start,n,stride] of blocks(layout)){
      restoreBlock(bytes,start,n,stride);
      if(performance.now()-slice>=4){
        if(globalThis.scheduler?.yield)await globalThis.scheduler.yield();
        else await new Promise(resolve=>setTimeout(resolve,0));
        checkAbort(signal);
        slice=performance.now();
      }
    }
    bytes[3]=0;
    return buffer;
  }
  async function regionalMesh(id,signal){
    const original='regional/'+id+'.bin';
    const originalURL=urlFor(original);
    // Offline HTML serves embedded originals. Custom pass/signed URLs stay on their
    // existing route even if an entitlement policy changes for a listed specimen.
    if(publicModels.has(id)&&window.location.protocol!=='file:'){
      const local=originalURL==='canopy-data/'+original;
      const repo='https://raw.githubusercontent.com/TheComplianceAide/aerie-eagle-flight/';
      const suffix='/game/canopy-data/'+original;
      const revision=originalURL.slice(repo.length,-suffix.length);
      const publicRaw=originalURL.startsWith(repo)&&originalURL.endsWith(suffix)&&/^[a-f0-9]{40}$/.test(revision);
      if(local||publicRaw){
        const variant=packedDir+id+'.bin';
        const url=urlFor(variant);
        // Hosted releases publish a pinned variant alias. An older overlay can
        // still run the new script without paying for a failing variant request.
        if(local||url!=='canopy-data/'+variant){
          try{return await restoreMesh(await unpack(variant,signal,url),signal);}
          catch(error){checkAbort(signal);if(error?.name==='AbortError')throw error;}
        }
      }
    }
    return unpack(original,signal,originalURL);
  }
  // The deterministic baker and fixtures exercise the exact decoder shipped to browsers.
  if(typeof window==='undefined'&&typeof module!=='undefined'){
    module.exports={publicModels,packedDir,marker,blocks,meshLayout,restoreMesh,regionalMesh};
    return;
  }
  const shadowGLSL=`
    uniform sampler2D regionalCanopyDepth;
    uniform mat4 regionalCanopyTransform;
    uniform float regionalCanopyShadowOn;
    uniform vec2 regionalCanopyTexel;
    float regionalCanopySun(vec3 point,float bias){
      if(regionalCanopyShadowOn<.5)return 1.;
      vec3 uv=(regionalCanopyTransform*vec4(point,1.)).xyz*.5+.5;
      float margin=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
      if(margin<=.002||uv.z<=0.||uv.z>=1.)return 1.;
      // Interpolate four *comparisons* at texel centres. Sampling raw depth
      // across a gap in a spray would cast a solid shadow through the gap.
      vec2 pixel=uv.xy/regionalCanopyTexel-.5;
      vec2 base=(floor(pixel)+.5)*regionalCanopyTexel,f=fract(pixel);
      float receiver=uv.z-bias;
      float a=step(receiver,texture2D(regionalCanopyDepth,base).r);
      float b=step(receiver,texture2D(regionalCanopyDepth,base+vec2(regionalCanopyTexel.x,0.)).r);
      float c=step(receiver,texture2D(regionalCanopyDepth,base+vec2(0.,regionalCanopyTexel.y)).r);
      float d=step(receiver,texture2D(regionalCanopyDepth,base+regionalCanopyTexel).r);
      float lit=mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
      return mix(1.,lit,smoothstep(.015,.1,margin));
    }`;
  const screenHash='fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))))';
  const branchCoverage=window.aerieCanopyBranchCoverage=`
    float branchHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float branchCoverage(vec3 local){
      vec2 p=local.xz*8.+local.y*vec2(13.,-17.);
      vec2 base=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      float noise=mix(mix(branchHash(base),branchHash(base+vec2(1.,0.)),f.x),
                      mix(branchHash(base+vec2(0.,1.)),branchHash(base+vec2(1.)),f.x),f.y);
      return clamp((noise-.20)*1.34+.11*local.y,.001,.999);
    }`;
  const closeBoughWind=`
    #ifdef CLOSE_BOUGH_WIND
    void bendCloseBough(inout vec3 p,inout vec3 n,vec2 offset,float h,float height,float phase,vec2 front){
      float arm=length(offset);
      float flex=smoothstep(.06,.84,arm/max(.32,.24*height))*smoothstep(.015,.24,h);
      vec2 across=vec2(-canopyDownwind.y,canopyDownwind.x);
      float along=dot(offset,canopyDownwind),side=dot(offset,across);
      // The field supplies both current wind pressure and its recent history.
      // Outer limbs take the leading gust first and spring back in its wake.
      float load=clamp(.65*front.x+.35*front.y,0.,1.);
      float impulse=clamp(front.x-front.y,-.5,.5);
      float spring=sin(2.07*clock+phase+4.1*h-.48*along+.29*side);
      float turn=flex*side/max(.15,arm)*(.007+.103*load+.048*impulse+(.005+.038*load)*spring);
      vec2 rot=vec2(1.,turn)*inversesqrt(1.+turn*turn);
      p.xz+=offset*(rot.x-1.)+vec2(offset.y,-offset.x)*rot.y;
      n.xz=n.xz*rot.x+vec2(n.z,-n.x)*rot.y;
      float pitch=flex*(.004+.044*load+.031*impulse+(.003+.024*load)*spring);
      // A short wave travels through the connected shoot. Sampling position
      // continuously keeps coincident leaf bases and fine woody forks welded.
      #ifdef REGIONAL_BROADLEAF
      const float flutterHz=7.4,flutterSize=.014;
      #else
      const float flutterHz=5.3,flutterSize=.006;
      #endif
      vec2 wave=canopyDownwind*6.2+across*3.7;
      float ripple=clock*flutterHz+phase*2.7-dot(offset,wave)+h*height*3.1;
      float amplitude=flex*min(1.,height*.6)*(.001+flutterSize*load);
      p.y+=-along*pitch+amplitude*sin(ripple);
      // Tilt the surface with the animated shoot. Its sunward and shaded
      // faces now exchange light without a change to the world exposure.
      float gradient=amplitude*cos(ripple);
      n.xz+=n.y*(canopyDownwind*pitch+wave*gradient);
      n.y*=1.-3.1*gradient;
      n=normalize(n);
    }
    #endif`;
  const vertex=`
    varying vec3 canopyLocal;
    uniform sampler2D envelope;
    uniform float envRows, clock, nativeRadius[9], lightSpan, useSurveyLight, approachStrength;uniform vec4 approachRoot;
    uniform sampler2D terrainIllumination;
    #ifdef SIERRA_CONIFER
    uniform vec3 sunVector;
    #endif
    attribute float surface;
    #ifdef PINE_TUFTS
    varying float tuftSeed;
    #endif
    ${window.aerieCloseTreeDetail.shootAttributes||''}
    varying float fadeLow;
    #ifdef REGIONAL_BATCH
    #include <batching_pars_vertex>
    uniform sampler2D rootParameters;
    #else
    attribute float coverageLow;
    attribute vec3 anchor;
    attribute vec4 traits,tone;
    #endif
    varying vec3 wp, wn;
    #if defined(MENDENHALL_SITKA) || defined(REGIONAL_SPECIMEN)
    varying vec3 localMetres;
    #endif
    varying vec4 barkUV, foliage, lighting;
    ${closeBoughWind}
    void main(){
      #ifdef REGIONAL_BATCH
      mat4 rootTransform=getBatchingMatrix(batchId);
      vec4 rootProps=texelFetch(rootParameters,ivec2(0,int(batchId)),0);
      vec4 tone=texelFetch(rootParameters,ivec2(1,int(batchId)),0);
      vec3 anchor=rootTransform[3].xyz;
      vec4 traits=vec4(rootTransform[1].y,rootProps.x,rootProps.y,rootProps.z);
      float coverageLow=rootProps.w;
      #endif
      if(approachStrength*approachRoot.w>.9&&distance(anchor.xz,approachRoot.xz)<.55){gl_Position=vec4(2.,2.,2.,1.);return;}
      #ifdef REGIONAL_SPECIMEN
      vec3 localPosition=position*(1./22000.);
      vec2 materialUV=uv*(1./8192.);
      #else
      vec3 localPosition=position;
      vec2 materialUV=uv;
      #endif
      vec3 sourceNormal=normal;
      #ifdef CLOSE_NEEDLE_SHOOT
      localPosition=shootOrigin.xyz;
      #endif
      float h=clamp(localPosition.y,0.,1.);
      float azimuth=atan(localPosition.z,localPosition.x)+traits.y;
      float sector=fract(azimuth*.1591549431+1.)*8.;
      float level=clamp((h-.22)/.205,0.,4.);
      float radius=texture2D(envelope,vec2((sector+.5)/9.,(traits.z*5.+level+.5)/envRows)).r*1.7*traits.x;
      #ifdef REGIONAL_BATCH
      float width=length(rootTransform[0].xz);
      localMetres=localPosition*vec3(width,traits.x,width);
      #else
      float slice=h*7.9999;
      float native=mix(nativeRadius[int(floor(slice))],nativeRadius[int(ceil(slice))],fract(slice));
      float width=mix(traits.x,clamp(radius/max(.055,native),traits.x*.26,traits.x*4.8),smoothstep(.04,.36,h)*.92);
      #if defined(MENDENHALL_SITKA) || defined(REGIONAL_SPECIMEN)
      // Keep the photographed lean and damaged tops in all three levels. Scale
      // the entire crown to the original habitat footprint about its fixed root.
      float radiusRatio=texture2D(envelope,vec2(4.5/9.,(traits.z*5.+1.5)/envRows)).r*1.7;
      width=traits.x*clamp(radiusRatio/max(.10,nativeRadius[0]),.24,1.65);
      localMetres=localPosition*vec3(width,traits.x,width);
      #endif
      #endif
      ${window.aerieCloseTreeDetail.shootTransform||''}
      mat2 yaw=mat2(cos(traits.y),sin(traits.y),-sin(traits.y),cos(traits.y));
      vec2 offset=yaw*localPosition.xz*width;
      wp=anchor+vec3(offset.x,h*traits.x,offset.y);
      canopyLocal=(wp-anchor)/max(.001,traits.x);
      vec2 front=plantFront(anchor.xz);
      vec2 movement=plantMotion(anchor.xz,front,clock,.16);
      wp.xz+=movement*.23*traits.x*h*h;
      float leaf=1.-mod(surface,2.);
      vec2 nxz=yaw*sourceNormal.xz;
      wn=normalize(vec3(nxz.x,sourceNormal.y*width/traits.x,nxz.y));
      #ifdef CLOSE_BOUGH_WIND
      bendCloseBough(wp,wn,offset,h,traits.x,traits.y,front);
      #else
      float flutter=sin(clock*2.9+traits.y+dot(offset,vec2(1.6,1.05)));
      wp.y+=length(offset)*leaf*(.004+.023*front.x)*flutter;
      #endif
      #ifdef PINE_TUFTS
      tuftSeed=0.;
      // A needle tuft is round from every side. Open each card from its bud to
      // face the camera, keeping the tree's upright as its own.
      if(surface>59.5){
        vec3 own=fract(position*.1031);
        own+=dot(own,own.yzx+33.33);
        tuftSeed=fract((own.x+own.y)*own.z);
        vec2 corner=(fract(materialUV*8.)-.06640625)/.8671875*2.-1.;
        vec3 back=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
        vec3 across=normalize(cross(vec3(0.,1.,0.),back)+vec3(1.e-4,0.,0.));
        vec3 upright=cross(back,across);
        wp+=(across*corner.x+upright*corner.y)*((surface-60.)*.00025*traits.x);
        wn=normalize(across*corner.x*.8+upright*(corner.y*.8+.35)+back*.6);
        canopyLocal=(wp-anchor)/max(.001,traits.x);
      }
      #endif
      barkUV=vec4(materialUV,surface,leaf);
      foliage=vec4(tone.rgb,traits.w);fadeLow=coverageLow;
      float illumination=1.;
      vec2 sunUV=vec2(.5+anchor.x/lightSpan,.5-anchor.z/lightSpan);
      #ifdef SIERRA_CONIFER
      // The baked sun is for the ground. A crown leaves a wall's shadow before
      // the ground does: read the ground that shares this height's sun ray.
      vec2 rayGround=anchor.xz-sunVector.xz*(h*traits.x/max(.08,sunVector.y));
      sunUV=vec2(.5+rayGround.x/lightSpan,.5-rayGround.y/lightSpan);
      #endif
      if(useSurveyLight>.5&&all(greaterThanEqual(sunUV,vec2(0.)))&&all(lessThanEqual(sunUV,vec2(1.))))
        illumination=texture2D(terrainIllumination,sunUV).r;
      #ifdef SIERRA_CONIFER
      // A grazing beam and the light off the sunlit granite still reach the tops.
      illumination=mix(illumination,1.,.22+.50*smoothstep(.15,.80,h));
      #endif
      #ifdef CANOPY_CALDERA
      illumination*=1.-.82*craterShade(anchor);
      #endif
      lighting=vec4(h,clamp(length(offset)/max(radius,.15),0.,1.),tone.a,illumination);
      gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
    }`;
  const sampleSurface=`
    varying vec3 canopyLocal;
    ${branchCoverage}
    #define COVERAGE_VALUE branchCoverage(canopyLocal)
    uniform sampler2D photo;
    uniform float canopyAlphaCut;
    #ifdef LOCAL_LEAF_SPRAY
    uniform sampler2D leafSpray;
    // Secondary clusters stay fixed in the tree before wind displacement.
    // Scrolling over the pixels would crawl as the eagle turns.
    vec4 brokenSpray(){
      vec2 p=vec2(dot(canopyLocal,vec3(7.1,2.6,-4.1)),dot(canopyLocal,vec3(-2.3,6.1,-4.7)));
      vec2 q=vec2(dot(canopyLocal,vec3(-2.8,3.8,10.1)),dot(canopyLocal,vec3(-9.6,5.3,-2.2)));
      vec4 a=textureGrad(leafSpray,vec2(.007,.507)+.486*fract(p),dFdx(p)*.486,dFdy(p)*.486);
      vec4 b=textureGrad(leafSpray,vec2(.507,.007)+.486*fract(q),dFdx(q)*.486,dFdy(q)*.486);
      return mix(a,b,.55);
    }
    #endif
    varying float fadeLow;
    varying vec4 barkUV,foliage;
    #if defined(MENDENHALL_SITKA) || defined(REGIONAL_SPECIMEN)
    varying vec3 localMetres;
    #endif
    vec2 atlas(float inset){
      #if defined(REGIONAL_SPECIMEN)
      if(abs(barkUV.z-3.)<.1){
        // Each cell has its own bark crop. Sample in metres along trunk and
        // limbs; a tall tree does not stretch a single scan from root to tip.
        vec2 tile=floor(barkUV.xy*8.);
        vec2 grain=vec2(2.*barkUV.x*8.,localMetres.y*.92+length(localMetres.xz)*.78);
        return (tile+.5+(fract(grain)-.5)*.84)/8.;
      }
      return barkUV.xy;
      #elif defined(MENDENHALL_SITKA)
      if(abs(barkUV.z-3.)<.1){
        // Meter-scale bark detail continues along both trunk and lateral limbs.
        vec2 tile=floor(barkUV.xy*4.);
        vec2 grain=vec2(barkUV.x*6.3,localMetres.y*.86+length(localMetres.xz)*.77);
        return (tile+.5+(fract(grain)-.5)*vec2(.72,.63))*.25;
      }
      return barkUV.xy;
      #else
      float slot=floor(barkUV.z+.5);
      vec2 st=clamp(barkUV.xy,0.,1.);
      if(slot>2.5)st=fract(barkUV.xy);
      return (mix(vec2(inset),vec2(1.-inset),st)+vec2(mod(slot,2.),floor(slot*.5)))*.5;
      #endif
    }
    ${window.aerieCloseTreeDetail.colorShader}
    // Broadleaf boughs wear the photographed branch: real leaf outlines, twigs
    // and sky between them, in place of a flat painted fan.
    #ifdef AERIE_PHOTO_LEAF
    uniform vec2 aerieLeafSpec;
    bool aerieBough(){return barkUV.w>.5&&barkUV.z<2.5&&mod(floor(barkUV.y*8.),2.)<.5;}
    vec4 aerieCanopySample(){
      // The photograph is mirrored to repeat over a fan, so a leaf is near life size.
      #ifdef LEAF_CLUMPS
      const float repeats=2.9;
      #else
      const float repeats=1.8;
      #endif
      vec2 dx=dFdx(barkUV.xy).yx*(8./.8671875*.49*repeats),dy=dFdy(barkUV.xy).yx*(8./.8671875*.49*repeats);
      if(!aerieBough())return sampleCanopyColor();
      vec2 st=clamp((fract(barkUV.xy*8.)-.06640625)/.8671875,0.,1.).yx;
      #ifdef LEAF_CLUMPS
      // Bend the repeats, or the mirrored copies line up into a lattice.
      float bend=dot(canopyLocal,vec3(23.,31.,19.));
      st+=.16*vec2(sin(st.y*8.3+st.x*3.1+bend),sin(st.x*7.1-st.y*4.7+bend*1.7));
      #endif
      vec2 tile=vec2(mod(aerieLeafSpec.x,2.),1.-floor(aerieLeafSpec.x*.5))*.5;
      vec2 fold=mod(st*repeats+vec2(.12,.08),2.)-1.,flip=1.-2.*step(0.,fold);
      // A mirrored copy needs mirrored gradients, or oblique views smear the wrong way.
      vec4 leaf=textureGrad(leafSpray,tile+.005+.49*(1.-abs(fold)),dx*flip,dy*flip);
      // A ragged outline, or the repeated photograph ends in the card's straight edge.
      leaf.a*=1.-smoothstep(.72,1.08,length(st*2.-1.)+.17*sin(st.x*23.)*sin(st.y*19.));
      return leaf;
    }
    #else
    #define aerieCanopySample() sampleCanopyColor()
    #endif`;
  const fragment=`
    ${sampleSurface}
    ${window.aerieCloseBark?.pars||''}
    uniform sampler2D relief;
    uniform vec3 sunlight, sunVector, aerialTint;
    #ifdef SIERRA_CONIFER
    uniform vec3 sierraLeaf, sierraBark;
    #endif
    uniform float fogStrength,leafSeason;
    varying vec3 wp,wn;
    varying vec4 lighting;
    ${shadowGLSL}
    ${window.aerieLens?.pieces||'float aerieLensOpen(vec3 p,float a,float b){return 1.;}'}
    // Close to the lens a tree opens a limb or a leaf cluster at a time. One
    // number per piece, fixed in the tree, so nothing crawls as the bird turns.
    float lensPiece(){
      vec3 at;
      if(barkUV.w<.5){
        float reach=length(canopyLocal.xz);
        at=reach<.012?vec3(3.):vec3(floor(atan(canopyLocal.z,canopyLocal.x)*2.55),floor((canopyLocal.y-.45*reach)*13.),5.);
      }else at=floor(canopyLocal*34.+.38*sin(canopyLocal.yzx*83.));
      return fract(sin(dot(at+lighting.z*7.,vec3(12.9898,78.233,37.719)))*4375.85);
    }
    #ifdef AERIE_PHOTO_LEAF
    /* aerie leaf look */
    vec3 aerieSprayLight(vec3 photograph,vec3 n,vec3 toEye,float sunReach){
      bool bough=aerieBough();
      float value=dot(photograph,vec3(.24,.61,.15));
      float tileMean=aerieLeafSpec.x<.5?.31:aerieLeafSpec.x<1.5?.37:.46;
      // Without the photograph's own light and dark, a leaf card is a flat cut-out.
      float grain=bough?clamp(value/tileMean,.45,1.6):clamp(value/.40,.55,1.4);
      float height=lighting.x,radial=lighting.y,own=fract(lighting.z*4.);
      vec3 place=canopyLocal+lighting.z*3.7;
      float clump=aerieLeafClump(place);
      vec3 pigment;
      if(leafSeason==1.){
        float kind=floor(lighting.z*4.);
        float turn=.36+.36*smoothstep(.25,1.,radial)+.40*(height-.62)+.40*clump+(own-.5)*.40;
        // Sugar maple turns further than the rest: orange to brick outside.
        if(kind<.5)turn+=.10;
        pigment=aerieAutumnLeaf(kind,turn);
        if(aerieLeafSpec.y>.5)pigment=mix(pigment,
          aerieLeafSpec.y<1.5?aerieAutumnLeaf(1.,turn):aerieRussetLeaf(turn),.62);
      }else{
        pigment=aerieLeafSpec.y>.5&&aerieLeafSpec.y<1.5?vec3(.39,.47,.18):vec3(.33,.42,.15);
        pigment*=1.+clump*vec3(.22,.10,-.14)+(own-.5)*vec3(.14,.02,-.08);
        pigment*=mix(vec3(1.),foliage.rgb,.35);
      }
      #ifdef LEAF_CLUMPS
      // Small leaves seen from the bird average to one green: little spread
      // from leaf to leaf, as dark as the forest around.
      grain=mix(1.,grain,.22);
      pigment=(aerieLeafSpec.y>.5&&aerieLeafSpec.y<1.5?vec3(.29,.37,.16):vec3(.26,.34,.15))*(1.+clump*vec3(.06,.04,-.03)+(own-.5)*vec3(.06,.03,-.03));
      #endif
      vec3 leaf=pow(pigment*grain,vec3(2.2));
      // Twigs in the photograph stay wood.
      if(bough)leaf=mix(leaf,vec3(.030,.020,.013),smoothstep(.0,.05,photograph.r-photograph.g));
      #ifdef LOFOTEN_LEAF_ON
      leaf*=vec3(.78,.92,1.02);
      #endif
      // The crown is lit as one volume: leaves deep inside and underneath see
      // little sky, and the sun reaches them through the leaves in the way.
      vec3 outward=vec3(canopyLocal.x*2.4,(canopyLocal.y-.55)*1.7,canopyLocal.z*2.4);
      float shell=smoothstep(.22,.98,radial+.45*(height-.55));
      vec3 face=normalize(normalize(outward+vec3(.001))*1.25+n*.55);
      float along=dot(outward,sunVector);
      float path=sqrt(max(0.,1.-dot(outward,outward))+along*along)-along;
      float beam=sunReach*exp2(-.70*max(0.,path))*(1.+.45*clump);
      float toward=clamp(dot(face,sunVector)*.62+.45,0.,1.);
      float forward=max(0.,-dot(toEye,sunVector));
      // The shadow map calls every far-side leaf dark, yet thin outer leaves pass light on.
      float through=mix(.35,1.,sunReach)*forward*forward*(1.-.75*toward)*(.25+.75*shell);
      vec3 sunTint=mix(vec3(1.18,.90,.66),vec3(1.14,1.07,.94),smoothstep(.15,.60,sunVector.y));
      // Inside a crown the fill has already passed through leaves, so it is less blue than open sky.
      vec3 skyLight=vec3(.31,.33,.33)*mix(.30,1.,shell)*(.80+.25*face.y);
      #ifdef LEAF_CLUMPS
      through*=.25;
      #endif
      vec3 lit=leaf*(skyLight+sunTint*toward*beam)+leaf*vec3(1.5,1.25,.45)*sunTint*through;
      #ifdef LEAF_CLUMPS
      // The heart and underside of each lobe sit in the leaves' own shade.
      lit*=mix(.42,1.,smoothstep(-.55,.65,normalize(wn).y));
      #endif
      return pow(lit,vec3(.4545));
    }
    #endif
    void main(){
      #if defined(REGIONAL_NEEDLES) || defined(REGIONAL_BROADLEAF)
      // Resolve clusters of shoots in metres, before bending the branch.
      // Keep the relief stable through yaw, gusts and changes of model detail.
      vec3 limb=localMetres;
      float spread=length(limb.xz);
      #ifdef REGIONAL_NEEDLES
      // Whorls droop towards the tips, then turn up into the light.
      vec3 axes=vec3(1.73,3.58,1.61);
      limb.y+=.31*spread-.12*sin(4.1*spread);
      #else
      vec3 axes=vec3(1.87,1.62,1.77);
      limb.y-=.43*spread;
      #endif
      vec3 spray=limb*axes+lighting.z*vec3(7.4,5.3,8.1);
      spray.xz+=vec2(.27,-.35)*spray.y;
      vec3 footprint=fwidth(spray);
      float resolved=1.-smoothstep(.21,.85,max(max(footprint.x,footprint.z),footprint.y));
      #endif
      if((foliage.a<.998||fadeLow>.0)&&(COVERAGE_VALUE>=foliage.a||COVERAGE_VALUE<fadeLow))discard;
      // Foliage brushing past the lens would fill the frame with one flat leaf.
      #ifdef REGIONAL_NEEDLES
      // A card nearer than this shows its picture magnified, as flat torn shapes.
      float lens=smoothstep(barkUV.w>.5?3.6:1.6,barkUV.w>.5?9.:4.5,distance(wp,cameraPosition));
      #else
      float lens=smoothstep(barkUV.w>.5?3.6:1.6,barkUV.w>.5?10.:4.5,distance(wp,cameraPosition));
      #ifdef AERIE_PHOTO_LEAF
      // Life-size leaves may come nearer before they thin.
      lens=smoothstep(.8,3.,distance(wp,cameraPosition));
      #endif
      #endif
      // Nothing within reach of the lens, or in front of the bird, stays whole.
      lens=min(lens,aerieLensOpen(wp,1.8,barkUV.w>.5?5.:3.4));
      #if defined(REGIONAL_NEEDLES) && !defined(CLOSE_NEEDLE_SHOOT)
      // Needled cards open by whole shoots. A per-pixel screen looks like netting.
      if(lens<1.&&barkUV.w<.5&&lensPiece()>=lens)discard;
      vec4 albedo=sampleCanopyColor();
      if(lens<1.&&barkUV.w>.5&&aerieTwigId>=lens)discard;
      #else
      if(lens<1.&&lensPiece()>=lens)discard;
      vec4 albedo=aerieCanopySample();
      #endif
      bool aerieLeaf=false;
      #ifdef AERIE_PHOTO_LEAF
      aerieLeaf=barkUV.w>.5;
      #endif
      #ifdef LOCAL_LEAF_SPRAY
      if(barkUV.w>.5&&!aerieLeaf){
        vec4 detail=brokenSpray();
        float nearTip=1.-smoothstep(29.,83.,distance(wp,cameraPosition));
        float cluster=dot(detail.rgb,vec3(.25,.6,.15));
        albedo.a*=mix(1.,.21+.98*detail.a,nearTip);
        albedo.rgb*=mix(1.,clamp(.37+.51*detail.a+.67*cluster,.57,1.31),nearTip);
      }
      #endif
      float aerieCut=canopyAlphaCut;
      #ifdef SIERRA_BROAD
      // A leaf card seen edge-on is a smear, so it thins away.
      vec3 sheetFace=cross(dFdx(wp),dFdy(wp));
      if(barkUV.w>.5)aerieCut+=.55*(1.-smoothstep(.08,.42,abs(dot(normalize(sheetFace),normalize(cameraPosition-wp)))));
      #endif
      #ifdef AERIE_PHOTO_LEAF
      // A spray seen edge-on is a hard streak, so it thins away.
      // Derivatives are taken outside the branch so every pixel of a quad has them.
      vec3 aerieSheet=cross(dFdx(wp),dFdy(wp));
      if(aerieBough())aerieCut=.40+.55*(1.-smoothstep(.10,.55,abs(dot(normalize(aerieSheet),normalize(cameraPosition-wp)))));
      #endif
      if(barkUV.w>.5&&albedo.a<aerieCut)discard;
      #if defined(MAINE_CROWN) && defined(CLOSE_TREE_DETAIL)
      // A broad photo proxy can cross the shoulder lens even when the
      // eagle's collision volume remains clear. Within close foreground
      // replace that proxy with air rather than a flat canopy across the
      // eye: smaller independent opaque shoots remain to read like twigs.
      if(barkUV.w>.5 && distance(wp,cameraPosition)<1.62){
        float blend=smoothstep(.77,1.62,distance(wp,cameraPosition));
        if(COVERAGE_VALUE>=blend)discard;
      }
      #endif
      vec3 n=normalize(wn)*(gl_FrontFacing?1.:-1.),leafFront=n;
      #ifdef PINE_TUFTS
      // A tuft's normals fan out from its bud and read the same from either side.
      if(barkUV.z>59.5)n=leafFront=normalize(wn);
      #endif
      #ifndef CLOSE_SCANNED_BARK
      ${window.aerieCloseTreeDetail.normalShader}
      #endif
      #if !defined(MENDENHALL_SITKA) && !defined(REGIONAL_SPECIMEN)
      vec3 dx=dFdx(wp),dy=dFdy(wp);
      vec2 du=dFdx(barkUV.xy),dv=dFdy(barkUV.xy);
      vec3 t=dx*dv.y-dy*du.y,b=dy*du.x-dx*dv.x;
      float inv=inversesqrt(max(max(dot(t,t),dot(b,b)),1.e-8));
      vec3 bump=texture2D(relief,atlas(.01171875)).xyz*2.-1.;
      n=normalize(n*max(.5,bump.z)+.36*inv*(t*bump.x+b*bump.y)*sign(du.x*dv.y-du.y*dv.x));
      #endif
      vec3 c=albedo.rgb;
      ${window.aerieCloseBark?.apply||''}
      ${window.aerieCloseTreeDetail.barkShader||''}
      #ifdef MENDENHALL_SITKA
      c*=mix(vec3(.66,.62,.58),vec3(1.17,1.06,.99),barkUV.w);
      #endif
      #ifdef REGIONAL_BROADLEAF
      float broad=barkUV.w;
      #else
      float broad=1.-smoothstep(.1,1.1,barkUV.z);
      #endif
      if(broad>.5&&leafSeason>.5){
        float leafValue=dot(c,vec3(.24,.61,.15));
        float leafMask=smoothstep(.005,.072,c.g-min(c.r,c.b));
        float species=floor(lighting.z*4.);
        vec3 pigment=species<.5?vec3(1.98,.92,.33):species<1.5?vec3(1.83,1.31,.48):species<2.5?vec3(1.64,.71,.29):vec3(1.28,1.13,.63);
        if(leafSeason>1.5)pigment=mix(vec3(.67,.89,.64),vec3(.86,1.02,.71),lighting.z);
        c=mix(c,leafValue*pigment,leafMask*.96);
        c*=mix(vec3(1.),foliage.rgb,.31);
      }else{
        c*=mix(vec3(.94,.94,.95),foliage.rgb,barkUV.w);
      }
      #ifdef MENDENHALL_SITKA
      // Cone clusters, kept dull so they do not show as one pale lump.
      if(abs(barkUV.z-4.)<.1)c=albedo.rgb*vec3(.80,.66,.46);
      #endif
      #if defined(REGIONAL_NEEDLES) || defined(REGIONAL_BROADLEAF)
      float opening=.5,tip=.5,blades=.5;
      if(barkUV.w>.5&&!aerieLeaf){
        // Two offset layers overlap. The closest shoot controls the
        // normal, while diffuse light reaches both outer shoulders.
        vec3 a=fract(spray)-.5,b=fract(spray+vec3(.47,.51,.42))-.5;
        float da=dot(a,a),db=dot(b,b);
        vec3 local=mix(a,b,smoothstep(-.083,.083,da-db));
        float field=smoothstep(.045,.29,min(da,db));
        // Follow the rachis of each scanned fan. The atlas occupies
        // eight cells across and has a padding band at either end.
        vec2 fan=clamp((fract(8.*barkUV.xy)-.0664)/.8672,0.,1.);
        float vane=abs(fan.y*2.-1.);
        float tooth=sin(37.*fan.x-8.*vane+1.2*sin(13.*spray.y));
        float fine=1.-smoothstep(.055,.26,length(footprint));
        blades=.5+fine*.5*tooth;
        opening=mix(.5,field,resolved);
        tip=mix(.5,clamp(.20+1.04*local.y+.23*field+.36*fan.x+.18*vane,0.,1.),resolved);
        vec3 outward=normalize(vec3(canopyLocal.x,.045+.15*lighting.x,canopyLocal.z));
        vec3 lobe=normalize(outward+local*vec3(1.53,2.65,1.53)*resolved+vec3(.001));
        // A two-sided shoot has one outward lobe even as the viewer
        // passes beneath it. Avoid flipping an entire spray in a bank.
        n=normalize(lobe+1.18*n*dot(n,lobe));
      }
      #endif
      float lit=regionalCanopySun(wp+n*.05,.00034)*mix(.12,1.,lighting.w);
      #ifdef LOFOTEN_LEAF_ON
      // July birch and willow in Reine's field photograph have a cool dark
      // interior. The photographed heath's older wood keeps its own colour.
      float leafLight=clamp(.39*lighting.x+.38*lighting.y+.23*lit,0.,1.);
      vec3 leafResponse=mix(vec3(.42,.56,.48),vec3(.67,.80,.62),leafLight);
      vec3 coastalLeaf=mix(vec3(dot(c,vec3(.25,.61,.14))),c,.32)*leafResponse;
      c=mix(c,coastalLeaf,barkUV.w);
      #endif
      #ifdef OESCHINEN_SUMMER_NEEDLES
      // Under the high valley wall the summer canopy reflects mainly cool sky.
      // Keep the lighter new growth on the outer sprays in direct sunlight.
      float needleBrightness=dot(c,vec3(.24,.61,.15));
      vec3 summerNeedle=mix(vec3(needleBrightness),c,.43)*mix(vec3(.52,.72,.67),vec3(.72,.85,.68),lit*lighting.y);
      c=mix(c,summerNeedle,barkUV.w);
      #endif
      #ifdef MAINE_NEEDLES
      c*=mix(vec3(.73,.72,.68),mix(vec3(.49,.72,.55),vec3(.75,.89,.76),lit),barkUV.w);
      #endif
      #ifdef COTTONWOOD_BARK
      // Old cottonwood bark is furrowed grey, not the pale skin of a sapling.
      c=mix(vec3(dot(c,vec3(.3,.6,.1)))*vec3(.66,.65,.62),c,barkUV.w);
      #endif
      #ifdef SHRUB_BARK
      c*=mix(vec3(.50,.47,.43),vec3(1.),barkUV.w);
      #endif
      #ifdef BIRCH_LIMBS
      // Only the bole and the roots of the thick branches are paper white;
      // the outer limbs keep their dark young bark. A leaning bole stands off
      // the axis, so the dark starts well out. Shaded bole bark is a little dull.
      c*=mix(vec3(.93,.92,.89),vec3(1.),barkUV.w);
      float outer=smoothstep(.24,.42,lighting.y);
      float leader=smoothstep(.52,.94,lighting.x)*.77;
      // Up in the crown everything off the bole is a limb.
      float twig=max(max(outer,leader),smoothstep(.36,.52,lighting.x)*smoothstep(.06,.18,lighting.y));
      c*=mix(vec3(1.),vec3(.36,.31,.27),twig*(1.-barkUV.w));
      #endif
      #ifdef MAINE_CROWN
      // The outer leaf sprays see much more sky than the underside of a
      // dense lakeshore crown, even where the terrain receives diffuse light.
      float openSky=clamp(.13+.47*lighting.y+.41*lighting.x+.22*lit,0.,1.);
      float branchShade=mix(.47,.97,openSky);
      c*=mix(vec3(.83+.15*lit),vec3(.93,1.,.94)*branchShade,barkUV.w);
      #endif
      #if defined(REGIONAL_NEEDLES) && !defined(SIERRA_CONIFER)
      // Conifer bark is dark grey-brown and takes the crown's own shade.
      c*=mix(vec3(.60,.55,.50),vec3(1.),barkUV.w);
      #endif
      float cosine=dot(n,sunVector),sky=.5+.5*n.y;
      float ao=mix(.62,1.,clamp(.51*lighting.x+.58*lighting.y,0.,1.));
      float transmission=barkUV.w*.18*max(0.,-cosine);
      vec3 toEye=normalize(cameraPosition-wp);
      float rim=pow(1.-abs(dot(n,toEye)),2.)*barkUV.w;
      #ifdef CLOSE_BOUGH_WIND
      // Thin sun-facing margins transmit warm light through an exposed leaf;
      // dense interior leaves and bark retain their normal canopy shade.
      float through=max(0.,-dot(toEye,sunVector));
      float exposed=smoothstep(.22,1.,.53*lighting.x+.64*lighting.y);
      transmission+=.24*barkUV.w*exposed*through*through*(.22+.78*max(0.,-cosine));
      #endif
      float directSun=lit;
      #ifdef AERIE_CLOUD_SHADE
        // The streamed branch atlas stores display-referred colours.
        directSun*=sqrt((1.-.89*smoothstep(.0,.64,AERIE_CLOUD_SHADE))*
                         (1.+1.32*smoothstep(.0,.45,-AERIE_CLOUD_SHADE)));
      #endif
      vec3 light=vec3(.65,.72,.80)+sky*.09+directSun*sunlight*(.54*max(0.,cosine)+.43*(.52+.48*cosine)+transmission+rim*.10);
      float dist=distance(wp,cameraPosition);
      vec3 crown=c*light*ao;
      // Resolve the whole bough as well as its individual leaves. The porous
      // outer shell admits warm sunlight, the center sees diffuse skylight.
      if(barkUV.w>.5&&!aerieLeaf){
        float shell=smoothstep(.20,.98,.56*lighting.x+.61*lighting.y);
        vec3 radial=normalize(vec3(canopyLocal.x,.61*canopyLocal.y-.35,canopyLocal.z)+vec3(.0001));
        float edgeSun=smoothstep(-.39,.88,dot(radial,sunVector));
        float forward=max(.0,-dot(toEye,sunVector));
        float trans=forward*forward*max(.0,-cosine);
        float value=dot(c,vec3(.23,.62,.15));
        vec3 pigment=mix(vec3(value),c,leafSeason==1. ? .94 : .64);
        vec3 ambient=mix(vec3(.31,.39,.52),vec3(.69,.77,.86),shell)*(.81+.28*sky);
        vec3 direct=sunlight*directSun*(.13+.87*shell)*(.17+.65*edgeSun+.80*max(.0,cosine)+.26*rim);
        vec3 transmitted=directSun*shell*vec3(1.35,1.02,.48)*(.22+.78*edgeSun)*(.16+.73*trans);
        #ifdef REGIONAL_NEEDLES
        // Needles shade one another inside the whorl. Give exposed outer
        // tips more light without turning an entire tier into a white fan.
        float tips=smoothstep(.25,.95,lighting.y);
        float coverage=smoothstep(canopyAlphaCut,.95,albedo.a);
        float exposure=.60+.24*tips+.16*lighting.x;
        float shelter=.67+.25*tips+.08*coverage;
        float compression=1./(1.+1.27*max(0.,value-.19));
        pigment*=mix(vec3(.81,.93,.99),vec3(.98,1.,.89),exposure*edgeSun)*compression;
        ambient*=.82+.18*exposure;
        direct*=shelter*exposure*(.72+.22*coverage);
        transmitted*=.54*exposure;
        #endif
        crown=pigment*(ambient+direct+transmitted);
        #if defined(REGIONAL_NEEDLES) || defined(REGIONAL_BROADLEAF)
        // Light the upper shoots over the cooler core. A soft grazing
        // glint reveals the waxed tips on the shaded side of the crown.
        float gaps=clamp(.68*tip+.32*opening,0.,1.);
        float outside=smoothstep(.22,1.,.51*lighting.x+.66*lighting.y);
        float exposureToSky=.17+.83*outside;
        float face=smoothstep(-.47,.85,cosine);
        float reliefWeight=(1.-smoothstep(72.,238.,dist));
        float air=directSun*(.24+.65*edgeSun);
        vec3 cool=vec3(.36,.44,.52),warm=vec3(.89,.95,.74);
        #ifdef REGIONAL_NEEDLES
        float green=clamp(.42+.75*(c.g-c.r),.33,.84);
        vec3 live=mix(vec3(.56,.85,.84),vec3(.92,1.13,.63),green*tip);
        vec3 wax=vec3(.022,.039,.055)*pow(max(0.,dot(reflect(-toEye,n),vec3(0.,1.,0.))),3.);
        vec3 branch=mix(pigment,value*live,.46);
        vec3 scatter=vec3(.29,.34,.12)*air*tip*exposureToSky;
        #else
        vec3 branch=pigment;
        vec3 wax=vec3(.064,.085,.073)*rim;
        vec3 scatter=vec3(.54,.36,.13)*air*tip*exposureToSky;
        #endif
        vec3 diffuseSky=mix(cool,warm,gaps)*(.42+.63*exposureToSky)*(.68+.47*sky);
        vec3 shaft=air*sunlight*(.26+1.19*face)*(.38+.76*gaps);
        vec3 colour=branch*(diffuseSky+shaft+scatter)+wax*outside*tip;
        colour*=clamp(.46+.78*gaps+.33*blades,.49,1.56);
        // Keep highlights on the buds below the glint on open water.
        colour/=1.+1.6*max(0.,dot(colour,vec3(.24,.61,.15))-.28);
        crown=mix(crown,colour,.78*reliefWeight);
        #endif
        #ifdef LOCAL_LEAF_SPRAY
        vec3 blush=mix(vec3(.83,.90,.98),vec3(1.12,1.07,.98),edgeSun*shell);
        crown*=blush*(.90+.22*shell);
        #endif
      }
      // Approximate the distance sunlight travels inside the crown. Work
      // in the still specimen frame so banking and wind cannot move the
      // shadow across a bough. Use the measured radius at this elevation.
      #ifdef SIERRA_CONIFER
      float aerieNeedleNear=1.-smoothstep(300.,460.,dist);
      #elif defined(REGIONAL_NEEDLES)
      float aerieNeedleNear=1.-smoothstep(90.,170.,dist);
      #else
      const float aerieNeedleNear=0.;
      #endif
      if(barkUV.w>.5&&aerieNeedleNear<1.&&!aerieLeaf){
        float h=lighting.x,edge=lighting.y;
        vec2 spoke=canopyLocal.xz/max(.001,length(canopyLocal.xz));
        float centre=mix(.57,.69,broad);
        float lift=clamp((h-centre)/(1.-centre),-1.,1.);
        vec3 q=vec3(spoke.x*edge,lift,spoke.y*edge);
        vec3 ray=normalize(sunVector*vec3(1.,mix(.48,.82,broad),1.));
        float along=dot(q,ray);
        float inside=max(0.,1.-dot(q,q));
        float path=sqrt(inside+along*along)-along;
        // Vary the intervening foliage at branch scale. Filter small
        // clusters before they can sparkle during a fast bank.
        vec3 fork=canopyLocal*vec3(18.,33.,18.)+lighting.z*17.;
        float winding=sin(fork.x+sin(fork.z))+.7*cos(fork.z-.6*fork.x);
        float whorl=cos(fork.y+winding+edge*2.);
        float tip=.5+.5*whorl*(1.-smoothstep(39.,132.,dist));
        float gap=mix(.38,1.,tip)*smoothstep(.04,.77,h+.25*edge);
        float pass=exp2(-path*mix(3.7,2.6,broad))*gap;
        float skyPath=sqrt(inside+lift*lift)-lift;
        float vault=exp2(-1.29*skyPath)*(.23+.77*tip);
        float facet=smoothstep(-.51,.87,dot(n,sunVector));
        float forwards=pow(max(0.,-dot(toEye,sunVector)),4.);
        float through=directSun*pass*(.39+.67*facet+.56*forwards);
        float blades=clamp(.18+.54*tip+.53*lighting.z,0.,1.);
        vec3 spruce=mix(vec3(.39,.73,.79),vec3(.80,1.12,.56),blades);
        vec3 aspen=mix(vec3(.54,.76,.21),vec3(.80,1.13,.40),blades);
        if(leafSeason==1.)aspen=mix(vec3(1.32,.16,.038),vec3(1.55,.94,.09),blades);
        vec3 pigment=mix(spruce,aspen,broad);
        vec3 tissue=mix(c,dot(c,vec3(.23,.61,.16))*pigment,.66);
        vec3 diffuse=vec3(.34,.58,.88)*(.19+1.23*vault);
        vec3 direct=vec3(1.72,1.62,1.22)*through;
        vec3 shoot=tissue*(diffuse+direct);
        shoot+=pigment*(vec3(.104,.132,.078)*vault+vec3(.13,.16,.075)*through);
        shoot+=vec3(.011,.016,.014)*(.49+.51*h);
        shoot/=1.+2.7*max(.0,dot(shoot,vec3(.24,.61,.15))-.18);
        crown=mix(crown,shoot,.87*(1.-smoothstep(107.,249.,dist)));
      }
      if(leafSeason==1.&&broad>.5&&barkUV.w>.5){
        // Sunlit autumn leaves are duller than paint, and no two sprays match.
        float own=fract(sin(dot(floor(canopyLocal*42.),vec3(12.99,78.23,37.72)))*437.585);
        crown=mix(vec3(dot(crown,vec3(.24,.61,.15))),crown,.74)
          *(.70+.60*own)*mix(vec3(1.05,.95,.90),vec3(.93,1.06,1.),fract(own*7.3));
      }
      #ifdef REGIONAL_NEEDLES
      if(barkUV.w>.5&&aerieNeedleNear>0.){
        // Needles reflect little, mostly green. Summed as linear light, so sunlit
        // shoots and the shade within a bough keep their true ratio.
        vec3 tissue=pow(max(c,vec3(0.)),vec3(2.2))*vec3(.57,.78,.43);
        #ifdef SIERRA_CONIFER
        tissue*=sierraLeaf;
        #endif
        vec3 outward=normalize(vec3(canopyLocal.x,0.,canopyLocal.z)+vec3(.0001));
        vec3 bough=normalize(mix(normalize(outward+vec3(0.,.6,0.)),n,.40));
        #ifdef PINE_TUFTS
        // Each tuft takes the light as a ball of its own.
        if(barkUV.z>59.5)bough=normalize(mix(bough,n,.65));
        #endif
        float edge=lighting.y,height=lighting.x;
        float shell=smoothstep(.10,.95,.72*edge+.36*height);
        // How much of this crown stands between the shoot and the sun.
        vec3 q=vec3(outward.x*edge,clamp(2.*height-1.2,-1.,1.),outward.z*edge);
        vec3 ray=normalize(sunVector*vec3(1.,.5,1.));
        float ahead=dot(q,ray),inner=max(0.,1.-dot(q,q));
        float sunSee=exp2(-2.3*(sqrt(inner+ahead*ahead)-ahead))*mix(.20,1.,directSun)*(.22+.78*aerieTwigDepth);
        vec3 beam=sunlight*vec3(4.0,3.6,3.0);
        float open=(.15+.85*shell*shell)*(.34+.66*aerieTwigDepth);
        vec3 skylight=mix(vec3(.24,.23,.16),vec3(.42,.53,.68),.5+.5*bough.y)*1.15*open;
        #ifdef SIERRA_CONIFER
        // Open shade under a clear sky is blue, and far from black.
        skylight=mix(vec3(.30,.32,.24),vec3(.46,.70,1.02),.5+.5*bough.y)*2.0*(.34+.66*open);
        #endif
        // Seen from the side away from the sun a card shows only what it passes.
        float facing=clamp((dot(bough,sunVector)+.30)/1.30,0.,1.)
                     *mix(.40,1.,smoothstep(-.3,.2,dot(leafFront,sunVector)));
        float back=max(0.,-dot(toEye,sunVector));
        vec3 lin=tissue*(beam*facing*sunSee+skylight);
        // Sun behind the tree: the thin shoots at the crown's outline pass it on.
        float limb=1.-abs(dot(outward,normalize(vec3(toEye.x,.001,toEye.z))));
        float rim=limb*limb*smoothstep(.35,.95,edge);
        // A needle passes less than it reflects, so this stays below front light.
        lin+=tissue*vec3(.48,.68,.17)*beam*pow(back,4.)*shell*(.10+.90*rim)*(.35+.65*aerieTwigDepth)*mix(.35,1.,directSun);
        // Waxed needles catch a cool glance from the sky.
        lin+=vec3(.008,.012,.017)*open*pow(1.-abs(dot(bough,toEye)),3.);
        // Mipmaps average away the shade between shoots; give it back afar.
        #ifdef SIERRA_CONIFER
        lin*=mix(1.,.86,smoothstep(9.,45.,dist));
        #else
        lin*=mix(1.,.55,smoothstep(9.,45.,dist));
        #endif
        lin/=1.+1.3*max(0.,dot(lin,vec3(.21,.72,.07))-.13);
        crown=mix(crown,pow(lin,vec3(1./2.2)),aerieNeedleNear);
      }
      // Wood under a crown sees a dim sky; only the sun gives it shape.
      if(barkUV.w<.5){
        vec3 wood=pow(max(c,vec3(0.)),vec3(2.2));
        float buried=smoothstep(.16,.42,lighting.x)*(1.-.5*smoothstep(.3,.9,lighting.y));
        #ifdef SIERRA_CONIFER
        // Ponderosa and cedar show their orange and red boles in the open.
        #ifdef PINE_TUFTS
        // Young limb bark is grey brown; only the old bole weathers to orange.
        wood*=mix(sierraBark,vec3(.74,.66,.55),smoothstep(.10,.22,lighting.y));
        #else
        wood*=sierraBark;
        #endif
        buried=smoothstep(.34,.66,lighting.x)*(1.-.5*smoothstep(.3,.9,lighting.y));
        #endif
        vec3 lit3=mix(vec3(.26,.26,.22),vec3(.50,.62,.84),.5+.5*n.y)*mix(1.,.30,buried)
                 +sunlight*3.2*max(0.,cosine)*directSun*mix(1.,.35,buried);
        crown=pow(wood*lit3,vec3(1./2.2));
      }
      #endif
      #ifdef SIERRA_BROAD
      // Broad crowns are lit as rounded masses: warm sun on one side, sky in the
      // shade, and thin leaves glowing when the sun is behind them.
      if(barkUV.w>.5){
        vec3 mass=normalize(wn);
        float grain=clamp(dot(albedo.rgb,vec3(.24,.61,.15))/.30,.55,1.45);
        float own=fract(sin(dot(floor(canopyLocal*23.),vec3(12.99,78.23,37.72)))*437.585);
        vec3 blade=pow(sierraLeaf*grain*mix(vec3(.86,.91,.96),vec3(1.12,1.08,.90),own),vec3(2.2));
        float facing=clamp(dot(mass,sunVector)*.88+.18,0.,1.);
        float open=.25+.75*smoothstep(.10,.90,lighting.y+.55*(lighting.x-.55));
        vec3 fill=mix(vec3(.34,.40,.22),vec3(.50,.70,1.00),.5+.5*mass.y)*1.30*open;
        float back=pow(max(0.,-dot(toEye,sunVector)),3.);
        vec3 lin=blade*(sunlight*vec3(4.0,3.6,3.0)*facing*mix(.14,1.,directSun)*(.35+.65*open)+fill)
                +blade*vec3(1.1,1.25,.6)*back*directSun;
        lin/=1.+1.1*max(0.,dot(lin,vec3(.21,.72,.07))-.16);
        crown=pow(lin,vec3(1./2.2));
      }else{
        vec3 wood=pow(max(c,vec3(0.)),vec3(2.2))*sierraBark;
        crown=pow(wood*(mix(vec3(.26,.26,.22),vec3(.50,.62,.84),.5+.5*n.y)
                        +sunlight*3.2*max(0.,cosine)*directSun),vec3(1./2.2));
      }
      #endif
      #ifdef AERIE_PHOTO_LEAF
      if(aerieLeaf)crown=aerieSprayLight(albedo.rgb,n,toEye,directSun);
      // Hardwood bark is a dark grey brown; only the birches stay pale.
      else crown*=aerieLeafSpec.y>.5&&aerieLeafSpec.y<1.5?vec3(.86,.83,.78):vec3(.64,.56,.49);
      #endif
      #ifdef STARLIT_CANOPY
      crown=mix(crown,vec3(dot(crown,vec3(.22,.67,.11))),.48)*vec3(.36,.44,.55);
      #endif
      gl_FragColor=vec4(mix(crown,aerialTint,clamp(dist*fogStrength,0.,.25)),1.);
    }`;
  const depthFragment=`
    ${sampleSurface}
    void main(){
      if((foliage.a<.998||fadeLow>.0)&&(COVERAGE_VALUE>=foliage.a||COVERAGE_VALUE<fadeLow))discard;
      if(barkUV.w>.5&&aerieCanopySample().a<canopyAlphaCut+.06)discard;
      gl_FragColor=vec4(1.);
    }`;
  // Yellowstone ships no tree pack of its own. Its forest is made from the shared
  // forms every world loads: 0 is the slender broadleaf (aspen), 1 to 3 conifers.
  // Model numbers from here up are the shared pines with every bough kept.
  const OPEN_PINE=100;
  // Lodgepole pine in a closed stand sheds its shaded boughs, so forms 1 and 2
  // keep their dead limbs and lose the leaves low down.
  function yellowstoneForms(T,specimens,map){
    const form=m=>pictureForm(T,specimens.find(r=>r.m===m&&r.l===1),map,m);
    // Spruce and fir stay clothed to the ground, so picture them before pruning.
    const spruce=[form(3),form(2)];
    // One in the open keeps them. Take those two forms before they are pruned:
    // the same vertices, with their own list of triangles.
    const open=specimens.filter(r=>r.m===1||r.m===2).map(r=>{
      const geometry=new T.InstancedBufferGeometry();
      for(const [name,attribute] of Object.entries(r.geometry.attributes))geometry.setAttribute(name,attribute);
      geometry.setIndex(r.geometry.index);
      return {...r,m:r.m+OPEN_PINE,geometry};
    });
    // These pines were only ever seen under a second, nearer tree. Alone, their
    // stems are hairlines and their sprays thin: give them a bole and body.
    const filled=new Set();
    for(const record of specimens){
      if(record.m!==1&&record.m!==2)continue;
      const {position,surface,normal}=record.geometry.attributes,p=position.array,n=normal.array,
        index=record.geometry.index.array;
      for(let i=0;i<position.count;i++){
        if(surface.getX(i)%2===0||Math.hypot(p[3*i],p[3*i+2])>.022)continue;
        // The stem stands a little off the axis, so swell it along its normals.
        // The crown's width scale shrinks it above the butt; swell more there.
        const y=p[3*i+1],side=Math.hypot(n[3*i],n[3*i+2]);
        const bole=(.012+.007*clamp((y-.04)/.32,0,1))*(1-.8*Math.max(0,y-.36));
        const grow=side?Math.max(0,bole-.005)/side:0;
        p[3*i]+=n[3*i]*grow;p[3*i+2]+=n[3*i+2]*grow;
      }
      if(filled.has(position))continue;
      filled.add(position);
      // Enlarge each spray about the end nearest the stem, so it stays attached.
      const parent=Int32Array.from({length:position.count},(_,i)=>i),root=new Map();
      const find=i=>{while(parent[i]!==i)i=parent[i]=parent[parent[i]];return i;};
      for(let k=0;k<index.length;k+=3){
        if(surface.getX(index[k])%2)continue;
        const a=find(index[k]);parent[find(index[k+1])]=a;parent[find(index[k+2])]=a;
      }
      const reach=i=>Math.hypot(p[3*i],p[3*i+2]);
      for(let i=0;i<position.count;i++){
        if(surface.getX(i)%2)continue;
        const id=find(i);if(!root.has(id)||reach(i)<reach(root.get(id)))root.set(id,i);
      }
      for(const [id,i] of root)root.set(id,[p[3*i],p[3*i+1],p[3*i+2]]);
      for(let i=0;i<position.count;i++){
        if(surface.getX(i)%2)continue;
        const at=root.get(find(i));
        for(let a=0;a<3;a++)p[3*i+a]=at[a]+(p[3*i+a]-at[a])*1.35;
      }
    }
    for(const record of specimens){
      const bole={1:.40,2:.50}[record.m];
      if(!bole)continue;
      const {position,surface}=record.geometry.attributes,index=record.geometry.index.array,kept=[];
      for(let i=0;i<index.length;i+=3){
        const a=index[i],b=index[i+1],c=index[i+2];
        if(surface.getX(a)%2===0&&position.getY(a)+position.getY(b)+position.getY(c)<3*bole)continue;
        kept.push(a,b,c);
      }
      record.geometry.setIndex(new T.BufferAttribute(new index.constructor(kept),1));
    }
    specimens.push(...open);
    return [{sheet:'shared-spruce-fir',family:'spruce',models:spruce},
      {sheet:'shared-lodgepole',family:'pine',models:[form(1),form(2)]},
      {sheet:'shared-aspen',family:'broad',models:[form(0)]}];
  }
  // The distant pictures are taken from packed units and a single sheet, as the
  // regional packs are stored. The shared forms use one quarter per surface.
  function pictureForm(T,record,map,cell){
    const {position,uv,normal,surface}=record.geometry.attributes,used=new Map();
    const order=Array.from(record.geometry.index.array,from=>{if(!used.has(from))used.set(from,used.size);return used.get(from);});
    const n=used.size,points=new Int16Array(3*n),sheet=new Uint16Array(2*n),normals=new Int8Array(3*n),wood=new Uint8Array(n);
    for(const [from,to] of used){
      const quarter=surface.getX(from);
      // Conifer bark repeats about four times round a limb; squeeze it into one.
      const u=Math.min(1,uv.getX(from)*(quarter===3?.235:1)),v=Math.min(1,uv.getY(from));
      sheet[2*to]=Math.round((.006+.988*u+quarter%2)*4096);
      sheet[2*to+1]=Math.round((.006+.988*v+(quarter>>1))*4096);
      for(let a=0;a<3;a++){points[3*to+a]=Math.round(position.array[3*from+a]*22000);normals[3*to+a]=normal.array[3*from+a];}
      wood[to]=quarter%2;
    }
    const geometry=new T.BufferGeometry();
    geometry.setIndex(new T.BufferAttribute(new (n>65535?Uint32Array:Uint16Array)(order),1));
    geometry.setAttribute('position',new T.BufferAttribute(points,3));
    geometry.setAttribute('uv',new T.BufferAttribute(sheet,2));
    geometry.setAttribute('normal',new T.BufferAttribute(normals,3,true));
    geometry.setAttribute('surface',new T.BufferAttribute(wood,1));
    return {geometry,map,cell};
  }
  // UVs, normal, vertex positions and material selector are packed together on disk.
  // Decode once per flight. Each level shares one indexed draw call per specimen.
  // Yosemite's conifers are built the same way, each to its own habit. A tile is
  // column plus eight times row, picked for clean foliage on that sheet.
  const sierraForms={
    // Ponderosa: a long clear orange bole, separate upswept boughs ending in tufts.
    'yosemite-tree':{foot:[.38,.14],whorls:46,arms:[5,4],tiers:8,gappy:.16,girth:.20,taper:.80,droop:[.20,-.55],lift:.26,
      bare:.40,wide:.36,deep:[.15,.19],stem:.023,leaf:[1.22,1.22,.86],bole:[2.3,1.20,.62],tiles:[2,3,36,37,2,3,36,37,4,7,17,33]},
    // Incense cedar: a flame-shaped crown over a long, wide red base when mature.
    'yosemite-incense':{foot:[.30,.15],whorls:44,arms:[5,4],tiers:11,gappy:.11,girth:.21,taper:.92,droop:[.14,-.70],lift:.20,
      bare:.14,wide:.36,deep:[.09,.30],stem:.027,leaf:[1.30,1.38,.80],bole:[1.9,.86,.62],tiles:[0,1,3,7,16,17,19,21,23,32,34,38,39,49,50,52]},
    // White fir: level whorls with shadow between them and a sharp spire.
    'yosemite-white-fir':{foot:[.17,.13],whorls:36,arms:[6,5],tiers:11,gappy:.07,girth:.18,taper:.86,droop:[.26,-.28],lift:.08,
      bare:.08,wide:.46,deep:[.07,.19],stem:.020,leaf:[.92,1.22,1.55],bole:[1.05,1.15,1.40],tiles:[0,1,2,3,5,6,7,16,17,19,32,33,35,48,49,54]},
    // Broad crowns are built as a few leafy masses on forking limbs, from the
    // same sheet's sprays. Here the leaf colour is that of a sunlit leaf.
    // Black oak: a short bole and a wide, deeply lobed round head.
    'yosemite-oak':{broad:true,fork:[.19,.09],lobes:9,wide:[.35,.09],tall:[.28,.07],stem:.032,leaf:[.222,.320,.166],bole:[.92,.80,.64],
      tiles:[0,1,2,3,5,6,7,16,17,19,22,32,33,34,35,36,37,48,49,50,52,54,55]},
    // Black cottonwood: taller and narrower, yellowing green, pale bark.
    'yosemite-cottonwood':{broad:true,fork:[.26,.10],lobes:11,wide:[.21,.08],tall:[.35,.06],stem:.024,leaf:[.272,.368,.204],bole:[1.65,1.45,1.15],
      tiles:[0,1,2,3,4,5,6,7,32,33,34,37,38,39,48,49,50,52,53,54,55]},
  };
  // Crater's mountain hemlock, red fir and whitebark are built here from whole
  // photographed boughs. Near trees and their distant pictures are then one
  // shape, with needle detail instead of torn pieces of the scanned cards.
  function madeConifer(T,record,cell,sheet,tufted){
    const sierra=sierraForms[sheet];
    const pine=/whitebark/.test(sheet),fir=/fir/.test(sheet),far=record.l===2;
    // The same seed for every level, so a level change keeps every bough.
    let seed=(cell*7919+(pine?131:fir?53:17))*48271%2147483647;
    const rand=()=>(seed=seed*48271%2147483647)/2147483647;
    const P=[],N=[],U=[],S=[],I=[];
    let reachMost=.1;
    const vert=(x,y,z,nx,ny,nz,u,v,slot)=>{
      const n=127/Math.hypot(nx,ny,nz);
      reachMost=Math.max(reachMost,Math.hypot(x,z));
      P.push(Math.round(x*22000),Math.round(Math.min(1,y)*22000),Math.round(z*22000));
      N.push(Math.round(nx*n),Math.round(ny*n),Math.round(nz*n));
      U.push(Math.round(u*8192),Math.round(v*8192));S.push(slot);
      return S.length-1;
    };
    // A strip through the given pairs of points, textured along one atlas tile.
    const strip=(pairs,column,row,normal,slot)=>{
      let last=null;
      pairs.forEach(([t,a,b])=>{
        const u=(column+.0664+.8672*t)/8;
        const now=[vert(...a,...normal,u,(row+.0664)/8,slot),vert(...b,...normal,u,(row+.9336)/8,slot)];
        if(last)I.push(last[0],last[1],now[1],last[0],now[1],now[0]);
        last=now;
      });
    };
    const girth=(pine?.19:fir?.165:.185)*(.84+.32*rand()),taper=pine?.55:.82;
    const foot=pine?.17+.08*rand():.06+.09*rand(),phase=rand()*6.28,whorls=40;
    // A bare run of limb or the stem itself, in the sheet's bark tile.
    const bark=(u,v)=>[(.05+.9*u)/8,(1.05+.9*v)/8];
    if(sierra?.broad)broadCrown();else if(tufted)pineCrown();else if(sierra)sierraCrown();else
    for(let level=0;level<whorls;level++){
      const f=level/(whorls-1),arms=f<.82?6:4;
      const y=foot+(.945-foot)*f+(rand()-.5)*.012;
      // Fuller and thinner whorls in turn make the tiers.
      const tier=1+.24*Math.sin(level*1.38+phase);
      const droop=.46-.95*Math.max(0,Math.min(1,(f-.5)/.5));
      for(let arm=0;arm<arms;arm++){
        const angle=level*2.39996+arm*6.2832/arms+(rand()-.5)*.75;
        const length=(girth*Math.pow(1-f,taper)+.020)*tier*(.70+.48*rand());
        const column=Math.floor(rand()*8),row=2*Math.floor(rand()*4),roll=(rand()-.5)*.7;
        if(far&&level%2)continue;
        const c=Math.cos(angle),n=Math.sin(angle),half=length*(far?.50:.38);
        const at=t=>[c*length*t,y-droop*length*(t*(1.15-.5*t))+length*.10*t*t,n*length*t];
        const steps=far?[0,1]:[0,.55,1];
        strip(steps.map(t=>{const q=at(t);return [t,
          [q[0]-n*half,q[1]+roll*half*.5,q[2]+c*half],[q[0]+n*half,q[1]-roll*half*.5,q[2]-c*half]];}),
          column,row,[c*.45,.90,n*.45],2);
        // A second spray hangs under the bough, so it has depth seen level.
        strip(steps.map(t=>{const q=at(t);return [t,[q[0],q[1]+length*.13,q[2]],[q[0],q[1]-length*(far?.36:.27),q[2]]];}),
          (column+3)%8,row,[c*.80-n*.25,.36,n*.80+c*.25],2);
      }
    }
    // A broadleaf head is no ball. Heavy limbs fork into leaf masses of very
    // different sizes, ragged at the edge, with sprigs standing out of them and
    // sky and wood between. Black oak spreads in flat open tiers; cottonwood
    // goes up in loose upright masses.
    function broadCrown(){
      const {fork:[low,lift],lobes,wide,tall,tiles,stem}=sierra,oak=sheet==='yosemite-oak';
      const base=low+lift*rand(),across=wide[0]+wide[1]*(rand()-.5)*2,deep=tall[0]+tall[1]*(rand()-.5)*2;
      const mid=Math.min(.96-deep,base+deep*.86),leanX=(rand()-.5)*.13,leanZ=(rand()-.5)*.13;
      const flat=oak?.66:1.15,mains=oak?4:5,swell=.90+.20*rand();
      const unit=(up,angle)=>{const round=Math.sqrt(Math.max(0,1-up*up));return [Math.cos(angle)*round,up,Math.sin(angle)*round];};
      const lobe=(x,y,z,R,parent)=>({x,y:Math.min(y,.985-R*flat*1.15),z,R,parent,
        axis:rand()*3.1416,stretch:.76+.62*rand(),
        knots:Array.from({length:3},(_,i)=>{const a=i*2.09+rand()*1.6,off=R*(.40+.34*rand());
          return {size:.54+.26*rand(),shift:[Math.cos(a)*off,(rand()-.5)*R*flat*.9,Math.sin(a)*off]};}),
        bumps:Array.from({length:7},(_,i)=>[unit(rand()*1.6-.7,rand()*6.2832),i<4?.30+.50*rand():-.20-.25*rand()]),
        sprigs:Array.from({length:9},()=>[unit(rand()*1.3-.5,rand()*6.2832),.028+.038*rand(),(rand()-.5)*1.6])});
      // How far the leaves of one mass stand from its heart in a given direction.
      const shape=(q,d)=>Math.max(.42,q.bumps.reduce((r,[f,a])=>{const k=Math.max(0,d[0]*f[0]+d[1]*f[1]+d[2]*f[2]);return r+a*k*k*k;},.78))*q.R;
      const reach=(q,d,r)=>{
        const c=Math.cos(q.axis),n=Math.sin(q.axis),a=(d[0]*c+d[2]*n)*q.stretch,b=(d[2]*c-d[0]*n)/q.stretch;
        return [q.x+(a*c-b*n)*r,q.y+d[1]*r*flat,q.z+(a*n+b*c)*r];
      };
      // Nothing may float free of its own mass.
      const hold=(q,p,most)=>{
        const x=p[0]-q.x,y=(p[1]-q.y)/flat,z=p[2]-q.z,k=Math.min(1,most*q.R/Math.max(1e-6,Math.hypot(x,y,z)));
        return [q.x+x*k,q.y+y*k*flat,q.z+z*k];
      };
      const clumps=[];
      // The crown's head, then one mass at the end of each heavy limb.
      clumps.push(lobe(leanX*1.4,mid+deep*(oak?.62:.96),leanZ*1.4,(.100+.030*rand())*swell,null));
      for(let i=0;i<mains;i++){
        const angle=phase+i*6.2832/mains+(rand()-.5)*.8,out=across*(.60+.24*rand());
        const rise=((i*3)%mains)/(mains-1)-.5;
        clumps.push(lobe(leanX+Math.cos(angle)*out,mid+deep*(rise*(oak?.78:1.15)-(oak?.04:.02))+(rand()-.5)*.04,
          leanZ+Math.sin(angle)*out,(.108+.040*rand())*swell*(oak?1:.92),{angle}));
      }
      // Smaller masses on side branches, each put where there is most room.
      for(let i=mains+1;i<lobes+(oak?2:2);i++){
        const R=(.054+.056*rand())*swell;
        let best=null,misfit=1e9;
        for(let k=0;k<10;k++){
          const from=clumps[1+Math.floor(rand()*mains)],angle=from.parent.angle+(rand()-.5)*2.4,out=across*(.22+.78*rand());
          const q=[leanX+Math.cos(angle)*out,Math.min(.95,Math.max(mid-deep*.46,mid+deep*((rand()-.5)*(oak?1.5:1.8)))),leanZ+Math.sin(angle)*out];
          const space=Math.min(...clumps.map(o=>Math.hypot(q[0]-o.x,(q[1]-o.y)/flat,q[2]-o.z)/(R+o.R)));
          if(Math.abs(space-.62)<misfit){misfit=Math.abs(space-.62);best=[q,from];}
        }
        clumps.push(lobe(...best[0],R,{from:best[1]}));
      }
      // Fewer and broader cards further away keep the same outline.
      const level=record.l,total=(lobes+1)*[92,30,9][level]*[.78,.84,1][level];
      const size=[.035,.060,.104][level],area=clumps.reduce((a,q)=>a+q.R*q.R,0);
      // Tapering wood through the given points.
      const tube=(points,radii,sides)=>{
        const rings=points.map((q,i)=>Array.from({length:sides+1},(_,side)=>{
          const a=side/sides*6.2832;
          return vert(q[0]+Math.cos(a)*radii[i],q[1],q[2]+Math.sin(a)*radii[i],Math.cos(a),.2,Math.sin(a),...bark(side/sides,i*.34),3);
        }));
        for(let i=1;i<rings.length;i++)for(let side=0;side<sides;side++){
          const a=rings[i-1],b=rings[i];I.push(a[side],a[side+1],b[side+1],a[side],b[side+1],b[side]);
        }
      };
      const crook=()=>(rand()-.5)*.05;
      // The limbs: up from a low fork, crooked, thinning into each mass.
      for(const [index,q] of clumps.entries()){
        const end=[q.x,q.y-q.R*flat*.20,q.z];
        if(!q.parent){
          q.path=[[0,.47,0],[end[0]*.45+crook(),.47+(end[1]-.47)*.55,end[2]*.45+crook()],end];
          if(level<2)tube(q.path,[stem*.42,stem*.24,stem*.08],level?3:4);
        }else if(!q.parent.from){
          const y0=Math.max(.08,Math.min(.50,base*(.62+.62*((index*.618)%1))));
          q.path=[[0,y0,0],[end[0]*.30+crook(),y0+(end[1]-y0)*(oak?.50:.58),end[2]*.30+crook()],
            [end[0]*.68+crook(),y0+(end[1]-y0)*(oak?.84:.86)+crook()*.5,end[2]*.68+crook()],end];
          if(level<2)tube(q.path,[stem*.58,stem*.38,stem*.24,stem*.09],level?3:4);
        }else{
          const from=q.parent.from.path,start=end[1]>from[2][1]?from[2]:from[1];
          q.path=[start,[(start[0]+end[0])/2+crook(),(start[1]+end[1])/2+.012+crook()*.5,(start[2]+end[2])/2+crook()],end];
          if(level<2)tube(q.path,[stem*.24,stem*.14,stem*.05],3);
        }
      }
      for(const [index,q] of clumps.entries()){
        const centre=[q.x,q.y,q.z];
        // Bare forks reaching out through the leaves of the mass.
        if(!level)for(let k=0;k<4;k++){
          const d=unit(rand()*1.4-.4,rand()*6.2832),from=q.path[q.path.length-1],knot=q.knots[k%3];
          const tip=hold(q,reach(q,d,shape(q,d)*knot.size*.9).map((v,i)=>v+knot.shift[i]),1.1);
          const ids=[[from[0],from[1]+stem*.07,from[2]],[from[0],from[1]-stem*.07,from[2]],tip].map((p,i)=>
            vert(p[0],p[1],p[2],0,.4,.1,...bark(.2+.3*i,.5),3));
          I.push(ids[0],ids[1],ids[2]);
        }
        const count=Math.max(level===2?3:8,Math.round(total*q.R*q.R/area)),loose=[.022,.026,.020][level];
        let d=null,heart=null,inner=false,stray=false;
        for(let k=0;k<count;k++){
          if(k%4===0){
            d=unit(rand()*1.75-.75,rand()*6.2832);
            const knot=q.knots[Math.floor(rand()*3)],edge=shape(q,d)*knot.size,pick=rand();inner=pick<.22;stray=level<2&&pick>.92;
            heart=reach(q,d,edge*(inner?.20+.45*rand():stray?1.06+.24*rand():.60+.50*Math.sqrt(rand())))
              .map((v,i)=>v+knot.shift[i]);
            heart=hold(q,heart,1.22);
          }
          const x=heart[0]+(rand()-.5)*loose*2,y=Math.min(.978,heart[1]+(rand()-.5)*loose*1.4),z=heart[2]+(rand()-.5)*loose*2;
          // Two axes across the card, turned at random about its outward face.
          const angle=Math.atan2(d[2],d[0]),up=d[1],round=Math.sqrt(Math.max(0,1-up*up));
          const spin=rand()*6.2832,ax=-Math.sin(angle),az=Math.cos(angle),bx=-up*Math.cos(angle),by=round,bz=-up*Math.sin(angle);
          const c=Math.cos(spin),n=Math.sin(spin),half=size*(.62+.66*rand())*(inner?1.18:stray?.72:1);
          const e=[(ax*c+bx*n)*half,by*n*half,(az*c+bz*n)*half],f=[(bx*c-ax*n)*half*.80,by*c*half*.80,(bz*c-az*n)*half*.80];
          // Lit as part of its own mass first. The heart and the underside of a
          // mass face down, so they sit in the leaves' own shade.
          let nx=d[0]+(x-leanX)*.9,ny=up+(y-mid)*.9+.14,nz=d[2]+(z-leanZ)*.9;
          if(inner){nx=d[0]*.25;ny=-.75;nz=d[2]*.25;}
          else if(up<-.15)ny-=.55;
          const tile=tiles[Math.floor(rand()*tiles.length)];
          strip([0,1].map(t=>{const m=2*t-1,p=[x+e[0]*m,y+e[1]*m,z+e[2]*m];
            return [t,[p[0]-f[0],p[1]-f[1],p[2]-f[2]],[p[0]+f[0],p[1]+f[1],p[2]+f[2]]];}),tile%8,Math.floor(tile/8),[nx,ny,nz],2);
        }
        // Small bunches standing just past the rim break its round edge. Square
        // cards: long ones read as streaks when seen edge on.
        for(const [index,[d,length]] of (level===2||q.R<.062?[]:q.sprigs.slice(0,level?3:6)).entries()){
          const knot=q.knots[index%3],p=hold(q,reach(q,d,shape(q,d)*knot.size+length*.35).map((v,i)=>v+knot.shift[i]),1.3);
          for(let k=0;k<(level?1:2);k++){
            const a=rand()*6.2832,up=rand()*1.4-.7,half=size*(level?.80:.50);
            const e=unit(up,a).map(v=>v*half),f=unit((rand()-.5)*1.2,a+1.57).map(v=>v*half*.85);
            const c=[p[0]+(rand()-.5)*.028,Math.min(.978,p[1]+(rand()-.5)*.022),p[2]+(rand()-.5)*.028];
            const tile=tiles[Math.floor(rand()*tiles.length)];
            strip([0,1].map(t=>{const m=2*t-1,o=[c[0]+e[0]*m,c[1]+e[1]*m,c[2]+e[2]*m];
              return [t,[o[0]-f[0],o[1]-f[1],o[2]-f[2]],[o[0]+f[0],o[1]+f[1],o[2]+f[2]]];}),tile%8,Math.floor(tile/8),[d[0],d[1]+.5,d[2]],2);
          }
        }
      }
      // Strays and sprigs overhang the crown; the planted width is the crown's own.
      reachMost*=.87;
    }
    function sierraCrown(){
      const {foot:[low,spread],whorls,arms,droop,lift,bare,wide,deep,tiles,tiers,gappy}=sierra;
      // Young and overtopped stems keep their boughs nearly to the ground.
      const young=cell===1||cell===6||cell===12;
      const girth=sierra.girth*(.86+.28*rand()),taper=sierra.taper,bottom=young?.07+.08*rand():low+spread*rand();
      const pine=sheet==='yosemite-tree';
      // Boughs come in tiers with sky between, each tier its own reach.
      const reaches=Array.from({length:tiers},()=>.74+.52*rand());
      for(let level=0;level<whorls;level++){
        const f=level/(whorls-1),step=Math.min(tiers-1,Math.floor(f*tiers));
        const y=bottom+(.955-bottom)*(step+.14+.50*(f*tiers-step))/tiers+(rand()-.5)*(pine?.018:.010);
        // A pine carries its greatest width a quarter of the way up its crown;
        // cedar and fir narrow steadily from the lowest boughs.
        const profile=pine&&f<.24?.70+1.25*f:Math.pow(1-f,taper)*(pine?1.246:1);
        const tier=reaches[step];
        const fall=droop[0]+(droop[1]-droop[0])*Math.max(0,Math.min(1,(f-.30)/.60));
        const count=f<.82?arms[0]:arms[1];
        for(let arm=0;arm<count;arm++){
          const angle=level*2.39996+arm*6.2832/count+(rand()-.5)*.75;
          const length=(girth*profile+.018)*tier*(.66+.56*rand());
          const pick=Math.floor(rand()*tiles.length),roll=(rand()-.5)*.8;
          // A few missing boughs let the sky into a pine's side.
          const missing=rand()<gappy&&f<.86;
          if(missing||far&&level%2)continue;
          const c=Math.cos(angle),n=Math.sin(angle),half=length*wide*(far?1.28:1);
          const at=t=>[c*length*t,y-fall*length*(t*(1.15-.5*t))+length*lift*t*t,n*length*t];
          const from=young?0:bare,steps=far?[0,1]:[0,.55,1];
          const spray=(tile,left,right,normal)=>strip(steps.map(t=>{const q=at(from+(1-from)*t);
            return [t,left(q),right(q)];}),tile%8,Math.floor(tile/8),normal,2);
          spray(tiles[pick],q=>[q[0]-n*half,q[1]+roll*half*.5,q[2]+c*half],q=>[q[0]+n*half,q[1]-roll*half*.5,q[2]-c*half],
            [c*.50,.86,n*.50]);
          // The hanging half of the bough, so that it has depth seen level.
          spray(tiles[(pick+5)%tiles.length],q=>[q[0],q[1]+length*deep[0],q[2]],
            q=>[q[0],q[1]-length*deep[1]*(far?1.3:1),q[2]],[c*.80-n*.25,.36,n*.80+c*.25]);
          if(bare&&!record.l){
            const limb=[0,from+.12].map(t=>{const q=at(t),r=length*.022*(1-t);
              return [q[0]+n*r,q[1],q[2]-c*r,q[0]-n*r,q[1]+r,q[2]+c*r];});
            const ids=limb.flatMap((q,i)=>[
              vert(q[0],q[1],q[2],c,.4,n,...bark(.1,i),3),vert(q[3],q[4],q[5],c,.4,n,...bark(.9,i),3)]);
            I.push(ids[0],ids[2],ids[3],ids[0],ids[3],ids[1]);
          }
        }
      }
    }
    // A ponderosa near the eye: open irregular tiers of limbs that sag and then
    // lift their ends, bare behind, each ending in a clump of small round needle
    // tufts with sky between. A tuft is one card the shader turns to the eye.
    function pineCrown(){
      const {foot:[low,spread],tiers,gappy,tiles}=sierra,mid=record.l===1;
      const young=cell===1||cell===6||cell===12;
      const girth=sierra.girth*(.86+.28*rand()),bottom=young?.07+.08*rand():low+spread*rand();
      const reaches=Array.from({length:tiers},()=>.70+.62*rand());
      // All four corners sit at the bud. The surface code carries the size.
      const tuft=(x,y,z,size,dead)=>{
        // Atlas tile 1 marks a dead brown tuft; the live ones never use it.
        const tile=dead?1:tiles[Math.floor(rand()*tiles.length)],code=60+2*Math.max(1,Math.min(97,Math.round(size/.0005)));
        const ids=[[0,0],[1,0],[1,1],[0,1]].map(([a,b])=>vert(x,y,z,0,1,0,
          (tile%8+(a?956:68)/1024)/8,(Math.floor(tile/8)+(b?956:68)/1024)/8,code));
        I.push(ids[0],ids[1],ids[2],ids[0],ids[2],ids[3]);
      };
      // Tapering three sided wood through the given points.
      const limb=(points,radii)=>{
        const rings=points.map((q,i)=>[0,1,2,3].map(side=>{
          const a=side/3*6.2832,nx=Math.cos(a),nz=Math.sin(a);
          return vert(q[0]+nx*radii[i],q[1]+(side%3===0?radii[i]:-radii[i]*.6),q[2]+nz*radii[i],nx,.25,nz,...bark(side/3,i*.45),3);
        }));
        for(let i=1;i<rings.length;i++)for(let side=0;side<3;side++){
          const a=rings[i-1],b=rings[i];I.push(a[side],a[side+1],b[side+1],a[side],b[side+1],b[side]);
        }
      };
      // One sliver of bare twig from the limb out to a tuft.
      const twig=(from,to)=>{
        const ids=[[from[0],from[1]+.0009,from[2]],[from[0],from[1]-.0009,from[2]],to].map((q,i)=>
          vert(q[0],q[1],q[2],0,1,0,...bark(.2+.3*i,.5),3));
        I.push(ids[0],ids[1],ids[2]);
      };
      // The middle model keeps fewer, larger tufts.
      const levels=mid?19:25,big=mid?1.65:1;
      for(let level=0;level<levels;level++){
        const f=level/(levels-1),step=Math.min(tiers-1,Math.floor(f*tiers));
        const y=bottom+(.935-bottom)*(step+.12+.56*(f*tiers-step))/tiers+(rand()-.5)*.018;
        const profile=f<.24?.72+1.17*f:Math.pow(1-f,sierra.taper)*1.246;
        const count=f<.82?3+(level%3===0?1:0):3;
        for(let arm=0;arm<count;arm++){
          const angle=level*2.39996+arm*6.2832/count+(rand()-.5)*1.1;
          const length=(girth*profile+.022)*reaches[step]*(.62+.62*rand());
          if(rand()<gappy*.8&&f<.86)continue;
          const c=Math.cos(angle),n=Math.sin(angle);
          // Low limbs sag and turn up at the end; high ones climb.
          const rise=-.20+.72*f+(rand()-.5)*.18,sag=.20*(1-f);
          const at=t=>[c*length*t,y+length*(rise*t-sag*Math.sin(3.1416*t*.9)+.24*t*t*t),n*length*t];
          const knee=at(.55);knee[1]+=(rand()-.5)*.014;
          if(mid)limb([at(0),at(.96)],[.0010+length*.0045,.0004]);
          else limb([at(0),knee,at(.97)],[.0010+length*.0045,.0006+length*.0022,.00025]);
          const size=(.019+.0048*rand())*big*(1-.22*f);
          // The clump at the end of the limb: buds above and beside its tip.
          const tip=at(1),buds=mid?2:5;
          for(let k=0;k<buds;k++){
            const turn=angle+(k*1.9+rand())*1.2,out=k?size*(.9+.7*rand()):0;
            const q=[tip[0]+Math.cos(turn)*out,tip[1]+size*(.15+1.1*rand()),tip[2]+Math.sin(turn)*out];
            if(!mid&&k)twig(at(.88),q);
            tuft(q[0],q[1],q[2],size*(.70+.60*rand()));
          }
          // Short side shoots back along the outer half.
          const sides=length<.07?0:mid?1:length<.14?2:4;
          for(let k=0;k<sides;k++){
            const t=.90-.44*(k+.5*rand())/sides,q=at(t);
            const aside=(k%2?1:-1)*size*(1.1+1.0*rand()),p=[q[0]-n*aside,q[1]+size*(.4+.9*rand()),q[2]+c*aside];
            if(!mid)twig(q,p);
            tuft(p[0],p[1],p[2],size*(.62+.56*rand()),f<.26&&rand()<.24);
          }
        }
      }
      // The leader carries a small spire of tufts.
      for(let k=0;k<7;k++)tuft((rand()-.5)*.02,.912+.012*k,(rand()-.5)*.02,.015*big*(1-.07*k));
    }
    // Only a spire has a leading shoot.
    for(let k=0;k<(sierra?.broad||tufted?0:3);k++){
      const c=Math.cos(k*1.047+phase)*.018,n=Math.sin(k*1.047+phase)*.018,y0=.9;
      const tile=sierra?sierra.tiles[(cell+k)%sierra.tiles.length]:(cell+k)%8+16*(k%4);
      strip([0,1].map(t=>[t,[-c,y0+.1*t,-n],[c,y0+.1*t,n]]),tile%8,Math.floor(tile/8),[-n,.012,c],2);
    }
    // The stem, in one of the bark tiles.
    const sides=far?3:6,rings=far?3:8;
    let below=null;
    for(let step=0;step<=rings;step++){
      const t=step/rings,y=-.004+(sierra?.broad?.52:.97)*t,r=(sierra?sierra.stem:.017)*Math.pow(1-t,.8)+.0022;
      const ring=Array.from({length:sides+1},(_,side)=>{
        const a=side/sides*6.2832;
        return vert(Math.cos(a)*r,y,Math.sin(a)*r,Math.cos(a),0,Math.sin(a),...bark(side/sides,t),3);
      });
      if(below)for(let side=0;side<sides;side++)
        I.push(below[side],below[side+1],ring[side+1],below[side],ring[side+1],ring[side]);
      below=ring;
    }
    const geometry=new T.InstancedBufferGeometry();
    geometry.setIndex(new T.BufferAttribute(new Uint16Array(I),1));
    geometry.setAttribute('position',new T.BufferAttribute(new Int16Array(P),3));
    geometry.setAttribute('normal',new T.BufferAttribute(new Int8Array(N),3,true));
    geometry.setAttribute('surface',new T.BufferAttribute(new Uint8Array(S),1));
    geometry.setAttribute('uv',new T.BufferAttribute(new Uint16Array(U),2));
    geometry.userData.madeConifer=true;
    record.geometry.dispose();
    Object.assign(record,{geometry,v:S.length,i:I.length,r:Array(record.r?.length||9).fill(reachMost),made:true});
  }

  function readGeometries(T,buffer,packed=false){
    const length=new DataView(buffer).getUint32(0,true),header=new TextDecoder().decode(new Uint8Array(buffer,4,length));
    return JSON.parse(header).map(record=>{
      const {v,i,p}=record,offset=4+length+p,src=new DataView(buffer,offset,v*16);
      const positions=packed?new Int16Array(v*3):new Float32Array(v*3);
      const uv=packed?new Uint16Array(v*2):new Float32Array(v*2);
      const normals=new Int8Array(v*3),slot=new Uint8Array(v);
      const positionUnit=packed?1:1/22000,uvUnit=packed?1:1/8192;
      for(let j=0;j<v;j++){
        const start=j*16;
        for(let a=0;a<3;a++){
          positions[j*3+a]=src.getInt16(start+a*2,true)*positionUnit;
          normals[j*3+a]=src.getInt8(start+6+a);
        }
        slot[j]=src.getUint8(start+9);
        uv[j*2]=src.getUint16(start+10,true)*uvUnit;
        uv[j*2+1]=src.getUint16(start+12,true)*uvUnit;
      }
      const indexType=v>65535?Uint32Array:Uint16Array;
      // Detach the final indices so they do not retain the entire inflated pack.
      const idx=new indexType(new indexType(buffer,offset+v*16,i));
      const geometry=new T.InstancedBufferGeometry();
      geometry.setIndex(new T.BufferAttribute(idx,1));
      geometry.setAttribute('position',new T.BufferAttribute(positions,3));
      geometry.setAttribute('normal',new T.BufferAttribute(normals,3,true));
      geometry.setAttribute('surface',new T.BufferAttribute(slot,1));
      geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
      return {...record,geometry};
    });
  }
  function measuredRows(ix,iz,buffer){
    const src=new DataView(buffer),rows=[];
    if(src.byteLength%56)throw Error('Truncated crown survey');
    for(let p=0;p<src.byteLength;p+=56){
      const radii=Uint8Array.from(new Uint8Array(buffer,p+16,40));
      let radius=0;
      for(let i=0;i<40;i++)radius=Math.max(radius,radii[i]/24);
      rows.push({x:ix*CELL+src.getUint16(p,true)*.01,z:iz*CELL+src.getUint16(p+2,true)*.01,
        y:src.getUint16(p+4,true)*.02,height:src.getUint16(p+6,true)*.01,width:radius*2,
        seed:src.getUint32(p+8,true),conifer:src.getUint8(p+12)===0,radii,
        photoGain:.89+.43*(src.getUint8(p+13)+src.getUint8(p+14)+src.getUint8(p+15))/765});
    }
    return rows;
  }
  // The broadleaf packs lay nearly every spray flat and stay as wide at the top
  // as at the waist: from a low eagle that reads as stacked horizontal strokes.
  // Dome the crown and roll each spray about its own twig. Wood moves with it.
  function shapeBroadleaf(record){
    const g=record.geometry,p=g.attributes.position.array,n=g.attributes.normal.array,
      uv=g.attributes.uv.array,surface=g.attributes.surface.array,index=g.index.array;
    const count=surface.length,parent=new Int32Array(count);
    for(let i=0;i<count;i++){
      parent[i]=i;
      // Let the lowest sprays hang, so the trunk runs up into the leaves.
      if(surface[i]===2&&p[3*i+1]>1760){
        const low=clamp((.5-p[3*i+1]/22000)/.35,0,1);
        p[3*i+1]=Math.max(1760,p[3*i+1]-Math.round(1320*low));
      }
      const t=clamp((p[3*i+1]/22000-.62)/.40,0,1),dome=1-.46*t*t*(3-2*t);
      p[3*i]=Math.round(p[3*i]*dome);p[3*i+2]=Math.round(p[3*i+2]*dome);
    }
    const find=i=>{while(parent[i]!==i)i=parent[i]=parent[parent[i]];return i;};
    // Only the sprays: even atlas rows of the leaf surface.
    const spray=i=>surface[i]===2&&((uv[2*i+1]>>10)&1)===0;
    for(let k=0;k<index.length;k+=3){
      if(!spray(index[k]))continue;
      const a=find(index[k]);parent[find(index[k+1])]=a;parent[find(index[k+2])]=a;
    }
    const sprays=new Map();
    for(let i=0;i<count;i++){
      if(!spray(i))continue;
      const id=find(i);let list=sprays.get(id);if(!list)sprays.set(id,list=[]);
      list.push(i);
    }
    for(const list of sprays.values()){
      const base=[0,0,0],tip=[0,0,0];let bases=0,tips=0;
      for(const i of list){
        const along=((uv[2*i]%1024)/1024-.0664)/.8672;
        if(along<.2){bases++;for(let a=0;a<3;a++)base[a]+=p[3*i+a];}
        else if(along>.8){tips++;for(let a=0;a<3;a++)tip[a]+=p[3*i+a];}
      }
      if(!bases||!tips)continue;
      const axis=[0,0,0];
      for(let a=0;a<3;a++){base[a]/=bases;tip[a]/=tips;axis[a]=tip[a]-base[a];}
      const length=Math.hypot(...axis);if(!length)continue;
      for(let a=0;a<3;a++)axis[a]/=length;
      const hash=(Math.imul(Math.round(base[0])^0x45d9f3b,73856093)^Math.imul(Math.round(base[1]+base[2]*3),19349663))>>>0;
      const angle=(.35+.85*((hash>>>8)%1000)/1000)*(hash&1?1:-1),c=Math.cos(angle),sn=Math.sin(angle);
      const turn=(v,o,at,limit)=>{
        const x=v[at]-o[0],y=v[at+1]-o[1],z=v[at+2]-o[2],d=(axis[0]*x+axis[1]*y+axis[2]*z)*(1-c);
        const r=[o[0]+x*c+(axis[1]*z-axis[2]*y)*sn+axis[0]*d,
          o[1]+y*c+(axis[2]*x-axis[0]*z)*sn+axis[1]*d,o[2]+z*c+(axis[0]*y-axis[1]*x)*sn+axis[2]*d];
        for(let a=0;a<3;a++)v[at+a]=clamp(Math.round(r[a]),-limit,limit);
      };
      for(const i of list){turn(p,base,3*i,32767);turn(n,[0,0,0],3*i,127);}
    }
  }
  // The Maine broadleaf packs carry each spray as one ribbon several metres long
  // and a quarter as wide, so close to a crown read as flat green paddles. Swap
  // every ribbon for a few short leaf clusters along the same stem line, turned
  // every way. The clusters stay in the sprays' own atlas column, on the even
  // (bough) row, where the shader lays the photographed leafy branch over them.
  function leafClumps(record){
    const scanned=record.geometry,src=scanned.attributes,surface=src.surface.array,uv=src.uv.array,
      pos=src.position.array,index=scanned.index.array,count=surface.length;
    const parent=Int32Array.from({length:count},(_,i)=>i);
    const find=i=>{while(parent[i]!==i)i=parent[i]=parent[parent[i]];return i;};
    // Ribbons already handed to a Maine shore photograph (even codes above
    // wood) are the same long strips, so they are rebuilt with the rest.
    const spray=i=>(surface[i]===2||surface[i]>=4&&surface[i]%2===0)&&((uv[2*i+1]>>10)&1)===0;
    for(let k=0;k<index.length;k+=3){
      if(!spray(index[k]))continue;
      const a=find(index[k]);parent[find(index[k+1])]=a;parent[find(index[k+2])]=a;
    }
    const sprays=new Map(),kept=[];
    for(let i=0;i<count;i++){
      if(!spray(i))continue;
      const id=find(i);let list=sprays.get(id);if(!list)sprays.set(id,list=[]);
      list.push(i);
    }
    for(let k=0;k<index.length;k+=3)if(!spray(index[k]))kept.push(index[k],index[k+1],index[k+2]);
    if(!sprays.size)return 0;
    // Spacing and size of a cluster, as shares of the tree's height.
    const step=[.108,.130,.175][record.l],side=[.058,.073,.105][record.l];
    const made={position:[],normal:[],uv:[],surface:[]},fresh=[];
    let seed=0x2f6b1d;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const unit=v=>{const n=Math.hypot(v[0],v[1],v[2])||1;return [v[0]/n,v[1]/n,v[2]/n];};
    const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    let clumps=0;
    const spots=[];
    for(const list of sprays.values()){
      const base=[0,0,0],tip=[0,0,0];let bases=0,tips=0,column=uv[2*list[0]]>>10,row=uv[2*list[0]+1]>>10;
      for(const i of list){
        const along=((uv[2*i]%1024)/1024-.0664)/.8672;
        if(along<.3){bases++;for(let a=0;a<3;a++)base[a]+=pos[3*i+a];}
        else if(along>.7){tips++;for(let a=0;a<3;a++)tip[a]+=pos[3*i+a];}
      }
      if(!bases||!tips)continue;
      for(let a=0;a<3;a++){base[a]/=bases;tip[a]/=tips;}
      const axis=[tip[0]-base[0],tip[1]-base[1],tip[2]-base[2]],length=Math.hypot(...axis)/22000;
      if(!length)continue;
      const many=Math.max(1,Math.floor(length/step+random()));
      for(let c=0;c<many;c++){
        // Toward the outer end, where a bough carries its leaves.
        const t=many===1?.75:.34+.72*(c+.2+.6*random())/many;
        const size=side*(.78+.48*random())*22000,centre=base.map((v,a)=>v+axis[a]*t+(random()-.5)*size*(a===1?.55:.75));
        spots.push({centre,size,column,row});
      }
    }
    // The stem lines alone fill a square-topped column. Gather their clusters
    // into a domed head of unequal lobes, with sky between at the rim.
    const heights=spots.map(q=>q.centre[1]).sort((a,b)=>a-b),radii=spots.map(q=>Math.hypot(q.centre[0],q.centre[2])).sort((a,b)=>a-b);
    const at=(list,f)=>list[Math.min(list.length-1,Math.floor(list.length*f))]||0;
    const low=at(heights,.02),high=at(heights,.99),reach=at(radii,.90),mid=low+(high-low)*.46,phase=random()*6.28;
    const lobes=Array.from({length:11},(_,i)=>{
      const h=1-2*(i+.5)/11,ring=Math.sqrt(1-h*h),angle=i*2.39996+phase,out=.62+.34*random();
      return {c:[Math.cos(angle)*ring*reach*out,mid+h*(h>0?high-mid:mid-low)*out,Math.sin(angle)*ring*reach*out],r:reach*(.24+.22*random())};
    });
    lobes.push({c:[0,high-reach*.34,0],r:reach*.34},{c:[0,mid,0],r:reach*.46});
    // Wood stays where the new leaves cover or frame it. Bare upper twigs, which
    // the long ribbons used to hide, would stand out of the head.
    const held=[];
    for(let k=0;k<kept.length;k+=3){
      const tri=[kept[k],kept[k+1],kept[k+2]],m=[0,1,2].map(a=>(pos[3*tri[0]+a]+pos[3*tri[1]+a]+pos[3*tri[2]+a])/3);
      const bare=surface[tri[0]]===3&&(m[1]>high-reach*.55||m[1]>mid-reach*.3&&Math.hypot(m[0],m[2])>reach*.16&&
        !lobes.some(q=>Math.hypot(m[0]-q.c[0],m[1]-q.c[1],m[2]-q.c[2])<q.r*.72));
      if(!bare)held.push(...tri);
    }
    kept.length=0;for(const i of held)kept.push(i);
    for(const {centre:was,size,column,row} of spots){
      let lobe=lobes[0],nearest=1e9;
      for(const q of lobes){const d=Math.hypot(was[0]-q.c[0],was[1]-q.c[1],was[2]-q.c[2])/q.r;if(d<nearest){nearest=d;lobe=q;}}
      const inner=random()<.22,dir=unit(was.map((w,a)=>w-lobe.c[a]+(random()-.5)*lobe.r*.4));
      const depth=lobe.r*(inner?.20+.45*random():.68+.40*Math.sqrt(random()));
      const centre=lobe.c.map((w,a)=>w+dir[a]*depth*(a===1?.86:1));
      {
        const out=unit([centre[0],0,centre[2]]);
        // Most leaf layers face up and out; some hang and show their faces level.
        const face=unit([out[0]*(.35+.7*random())+(random()-.5)*1.1,random()<.34?.15:.55+.6*random(),
          out[2]*(.35+.7*random())+(random()-.5)*1.1]);
        const spin=random()*Math.PI*2,flat=unit(cross(face,Math.abs(face[1])>.92?[1,0,0]:[0,1,0])),other=cross(face,flat);
        const u=flat.map((v,a)=>v*Math.cos(spin)+other[a]*Math.sin(spin)),v=cross(face,u);
        const flip=random()<.5,first=made.surface.length,fold=(.16+.16*random())*size;
        // A shallow roof: two halves about a raised middle line.
        for(const [s,q] of [[0,0],[0,1],[.5,0],[.5,1],[1,0],[1,1]]){
          const x=(s-.5)*size,y=(q-.5)*size,lift=(s===.5?fold:0)-fold*.5;
          const p=centre.map((w,a)=>w+u[a]*x+v[a]*y+face[a]*lift);
          made.position.push(...p.map(w=>clamp(Math.round(w),-32767,32767)));
          // Normals fan out from the cluster, so one card is lit as a mound.
          made.normal.push(...unit(face.map((w,a)=>inner?(a===1?-.8:dir[a]*.25):dir[a]*1.1+w*.35+(u[a]*x+v[a]*y)/size*.5)).map(w=>Math.round(w*127)));
          made.uv.push(column*1024+68+Math.round((flip?1-s:s)*888),row*1024+68+Math.round(q*888));
          made.surface.push(2);
        }
        for(const [a,b,d] of [[0,2,1],[1,2,3],[2,4,3],[3,4,5]])fresh.push(first+a,first+b,first+d);
        clumps++;
      }
    }
    // Keep only the vertices still drawn, then add the clusters after them.
    const remap=new Int32Array(count).fill(-1);let used=0;
    for(const i of kept)if(remap[i]<0)remap[i]=used++;
    const total=used+made.surface.length;
    // A new geometry: the distant pictures keep the scanned one, to redraw from.
    const g=new scanned.constructor();
    for(const [name,size] of [['position',3],['normal',3],['uv',2],['surface',1]]){
      const from=src[name],data=new from.array.constructor(total*size);
      for(let i=0;i<count;i++)if(remap[i]>=0)for(let a=0;a<size;a++)data[remap[i]*size+a]=from.array[i*size+a];
      data.set(made[name],used*size);
      g.setAttribute(name,new from.constructor(data,size,from.normalized));
    }
    const Index=total>65535?Uint32Array:Uint16Array,indices=new Index(kept.length+fresh.length);
    for(let k=0;k<kept.length;k++)indices[k]=remap[kept[k]];
    for(let k=0;k<fresh.length;k++)indices[kept.length+k]=used+fresh[k];
    g.setIndex(new scanned.index.constructor(indices,1));
    Object.assign(g.userData,scanned.userData,{leafClumps:clumps});
    scanned.dispose();
    Object.assign(record,{geometry:g,v:total,i:indices.length});
    return clumps;
  }
  // The packs hold forest forms too: poles, suppressed stems, bare spires. A
  // tree standing by itself grows a low, full crown. List the forms that look
  // wrong alone, and the sound, full ones that can stand in for them.
  const forestForm=/crowded|suppressed|pole|column|narrow|juvenile|sapling|seedling|understory/i;
  const notOpenGrown=/wind ?throw|nurse|snag|dead|broken|top break|hollow|fire|lightning|lean|cantilever|talus|toppled|shade|arch|flag|storm|bare/i;
  function openForms(records,base,labels){
    const forms=records.filter(r=>r.l===0).map(r=>{
      const p=r.geometry.attributes.position.array,surface=r.geometry.attributes.surface.array,index=r.geometry.index.array;
      // Fullness: cells of a coarse grid that wood and leaf cover, from two sides.
      const seen=new Uint8Array(2*64*64),height=new Float64Array(64);let covered=0,area=0;
      const mark=(side,u,y)=>{
        const i=(side*64+clamp(Math.floor(u*24)+32,0,63))*64+clamp(Math.floor(y*24)+8,0,63);
        if(!seen[i]){seen[i]=1;covered++;}
      };
      for(let k=0;k<index.length;k+=3){
        const a=3*index[k],b=3*index[k+1],c=3*index[k+2];
        if(surface[index[k]]===3)continue;
        const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2],vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2];
        const size=Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx);
        const x=(p[a]+p[b]+p[c])/66000,y=(p[a+1]+p[b+1]+p[c+1])/66000,z=(p[a+2]+p[b+2]+p[c+2])/66000;
        mark(0,p[a]/22000,p[a+1]/22000);mark(1,p[a+2]/22000,p[a+1]/22000);
        mark(0,p[b]/22000,p[b+1]/22000);mark(1,p[b+2]/22000,p[b+1]/22000);
        mark(0,p[c]/22000,p[c+1]/22000);mark(1,p[c+2]/22000,p[c+1]/22000);
        mark(0,x,y);mark(1,z,y);
        height[clamp(Math.floor(y*48),0,63)]+=size;area+=size;
      }
      // Where the lowest tenth of the foliage ends, as a share of tree height.
      let low=0;for(let sum=0;low<63&&(sum+=height[low])<.1*area;)low++;
      return {cell:r.m-base,label:labels[r.m-base]||'',covered,low:low/48};
    });
    const sound=forms.filter(f=>!notOpenGrown.test(f.label)&&!forestForm.test(f.label));
    const full=sound.map(f=>f.covered).sort((a,b)=>b-a)[2]||0;
    // A snag stays a snag: it is dead on purpose.
    const thin=forms.filter(f=>!/dead|snag/i.test(f.label)&&
      (forestForm.test(f.label)||f.covered<.55*full||f.low>.5));
    return {thin:new Set(thin.map(f=>f.cell)),
      open:sound.filter(f=>f.covered>=.8*full&&f.low<=.37).map(f=>f.cell)};
  }
  const inSurvey=(region,x,z)=>region==='dixville'&&x>=-2&&x<=1&&z>=1&&z<=3;
  const rootSeed=t=>(Math.imul(Math.round(t.x*4),73856093)^Math.imul(Math.round(t.z*4),19349663))>>>0;
  const sitkaLabels=['cone-bearing adult','open juvenile','broom-bearing spruce','broken-top survivor'];
  function sitkaModel(seed,height){
    const variation=(Math.imul(seed^(seed>>>16),0x45d9f3b)>>>0)/4294967296;
    const juvenile=height<13?.61:height<22?.26:.08;
    if(variation<juvenile)return 6;
    if(variation<.66)return 5;
    return variation<.84?7:8;
  }
  // One multi-draw per species and LOD chunk. Stable root slots retain their
  // real indexed branch meshes as the forest streams past. Three frustum-culls
  // each tree separately for the eagle, the reflected camera and the sun.
  function createCrownBatch(T,world,parent,lod,sheet,forms,beauty,depth){
    // Sparse species should not each allocate a complete block of
    // geometry. Size each block when the first visible group arrives.
    const maxSlots=lod===1?14:52;
    const maxV=Math.max(...forms.map(f=>f.geometry.attributes.position.count));
    const maxI=Math.max(...forms.map(f=>f.geometry.index.count));
    const chunks=[],live=new Map(),queue=[],spares=[];
    const matrix=new T.Matrix4(),sizes=new T.Vector3();
    let epoch=0;
    for(const form of forms){
      const g=form.geometry,positions=g.attributes.position;
      const attr=new Uint8Array(positions.count);attr.fill(form.cell);
      g.setAttribute('aerieCell',new T.BufferAttribute(attr,1));
      g.computeBoundingBox();g.boundingBox.min.multiplyScalar(1/22000);g.boundingBox.max.multiplyScalar(1/22000);
      // Real wind can move a terminal bough just beyond the still source extent.
      g.boundingBox.expandByScalar(.10);g.boundingSphere=g.boundingBox.getBoundingSphere(new T.Sphere());
    }
    function makeChunk(){
      const demand=Math.max(0,queue.length-live.size);
      const chunkSize=Math.min(maxSlots,Math.max(4,Math.ceil(demand*1.25)));
      const props=new Float32Array(8*chunkSize);
      const texture=new T.DataTexture(props,2,chunkSize,T.RGBAFormat,T.FloatType);
      texture.minFilter=texture.magFilter=T.NearestFilter;texture.generateMipmaps=false;texture.needsUpdate=true;
      const mat=beauty.clone(),caster=depth.clone();
      // Global wind, shadows, envelope rows and palette are shared by reference.
      mat.uniforms={...beauty.uniforms,rootParameters:{value:texture}};
      caster.uniforms={...depth.uniforms,rootParameters:{value:texture}};
      const mesh=new T.BatchedMesh(chunkSize,chunkSize*maxV,chunkSize*maxI,mat);
      mesh.frustumCulled=false;mesh.sortObjects=false;mesh.perObjectFrustumCulled=true;
      mesh.boundingSphere=new T.Sphere();mesh.name=sheet+' '+(lod===1?'middle':'far')+' crowns';
      mesh.userData.aerieRegional={sheet,lod:lod===1?'mid':'far',cellAttribute:'aerieCell',cellComponent:0};
      mat.userData.crownLight=true;
      mesh.visible=false;world.receiveWeather?.(mesh);parent.add(mesh);
      const c={mesh,mat,caster,texture,props,chunkSize,slots:0,used:0,lastUsed:0};chunks.push(c);return c;
    }
    function finish(now){
      epoch++;
      for(const q of queue){const slot=live.get(q.tree.id);if(slot)slot.epoch=epoch;}
      for(const [id,slot] of live){
        if(slot.epoch===epoch)continue;
        slot.chunk.mesh.setVisibleAt(slot.id,false);spares.push(slot);live.delete(id);
      }
      for(const c of chunks)c.used=0;
      for(const q of queue){
        const {tree:t,form,record,low,high}=q;
        let slot=live.get(t.id);
        if(!slot){
          const same=spares.findIndex(s=>s.cell===form.cell);
          slot=same>=0?spares.splice(same,1)[0]:spares.pop();
          if(!slot){
            let c=chunks.at(-1);
            if(!c||c.slots===c.chunkSize)c=makeChunk();
            const id=c.mesh.addGeometry(form.geometry,maxV,maxI);c.slots++;
            slot={id,chunk:c,cell:form.cell,epoch};
          }else if(slot.cell!==form.cell){
            slot.chunk.mesh.setGeometryAt(slot.id,form.geometry);slot.cell=form.cell;
          }
          slot.chunk.mesh.setVisibleAt(slot.id,true);live.set(t.id,slot);
        }
        const c=slot.chunk,id=slot.id,base=id*8;
        const yaw=t.turn??(t.seed%104729)/104729*TAU;
        const width=t.h*clamp((t.env[13]/255*1.7)/Math.max(.10,form.r[0]),.24,1.65);
        matrix.makeRotationY(-yaw).scale(sizes.set(width,t.h,width)).setPosition(t.x,t.y,t.z);
        c.mesh.setMatrixAt(id,matrix);
        c.props[base]=yaw;c.props[base+1]=record;c.props[base+2]=high;c.props[base+3]=low;
        c.props[base+4]=t.color[0];c.props[base+5]=t.color[1];c.props[base+6]=t.color[2];c.props[base+7]=t.leafTone;
        c.used++;
      }
      for(const c of chunks){
        c.mesh.visible=c.used>0;
        if(c.used){c.texture.needsUpdate=true;c.lastUsed=now;}
      }
      queue.length=0;
    }
    function release(c){
      c.mesh.removeFromParent();c.mesh.dispose();c.texture.dispose();c.mat.dispose();c.caster.dispose();
    }
    function retireIdleChunk(now){
      let spare=null;
      // Leave the most recently used empty chunk warm for this species and LOD.
      for(const c of chunks)if(!c.used&&(!spare||c.lastUsed>spare.lastUsed))spare=c;
      const index=chunks.findIndex(c=>!c.used&&c!==spare&&now-c.lastUsed>=12000);
      if(index<0)return false;
      const [chunk]=chunks.splice(index,1);
      for(let i=spares.length-1;i>=0;i--)if(spares[i].chunk===chunk)spares.splice(i,1);
      release(chunk);
      return true;
    }
    function shadow(scene,on){
      for(const c of chunks)if(c.mesh.visible){
        c.mesh.material=on?c.caster:c.mat;(on?scene:parent).add(c.mesh);
      }
    }
    function dispose(){
      for(const c of chunks)release(c);
      chunks.length=0;
      beauty.dispose();depth.dispose();live.clear();spares.length=0;queue.length=0;
    }
    return {queue,finish,retireIdleChunk,shadow,dispose};
  }
  // Pale birch beside dark spruce and fir, as the Maine shore reads from the air.
  const MAINE_HUE={'Paper birch':[1.18,1.16,.94],'Yellow birch':[1.14,1.10,.90],
    'Red spruce':[.92,.90,.90],'Balsam fir':[.90,.95,.98]};
  window.makeCanopyStream=function(T,renderer,scene,world){
    const mobile=window.matchMedia('(pointer: coarse)').matches;
    const maine=world.region==='moosehead';
    const limit=mobile?150:350,far=mobile?99:146;
    const capacity=maine?[mobile?4:10,mobile?20:64,limit]:[mobile?4:8,mobile?12:26,limit];
    const spill=mobile?32:72,envCapacity=limit+spill;
    // Mapped-forest stems get a full crown only near the lens, as far as their
    // old limb stand-ins reached; farther off their pictures carry them.
    // At Surry the eagle looks level into the crowns below the dam from 60 to
    // 110 m, where their pictures read as black masses, so real crowns reach farther.
    const standReach=mobile?36:world.region==='surry'?110:56;
    const surveyRegion=world.region;
    const profile=window.aerieCanopyProfile(world);
    const grid=world.treeGrid;
    const trees=world.trees||[],firs=!grid&&world.firTrees?new Set(world.firTrees):null;
    const index=new Map(),cells=new Map(),obstacles=new Map(),measurements=new Map(),requests=new Set(),patched=new Map();
    const regionalSpecies=new Map(),modelSources=new Map(),regionalBatches=[];
    let needles=null;
    const canBatch=!!(T.BatchedMesh&&renderer.capabilities.isWebGL2&&renderer.extensions.has('WEBGL_multi_draw'));
    const ab=new AbortController(),owned=[],groups=[],photos=new Map();
    // A streamed optional canopy image must not reject the main world loader.
    const loader=new T.TextureLoader(new T.LoadingManager());
    const foliageGroup=new T.Group(),shadowScene=new T.Scene(),camera=new T.OrthographicCamera(-53,53,53,-53,.1,280);
    foliageGroup.name='Regional close canopy';scene.add(foliageGroup);
    const fineShoots=window.aerieCloseTreeDetail.makeShootPass?.(T,foliageGroup,mobile);
    const wind=window.getCanopyWind(T,scene),sun=(world.sunDirection||new T.Vector3(.4,.62,-.45)).clone().normalize();
    const squall=scene.userData.calderaCanopy;
    const size=mobile?512:1024;
    const target=new T.WebGLRenderTarget(size,size,{minFilter:T.NearestFilter,magFilter:T.NearestFilter});
    target.depthTexture=new T.DepthTexture(size,size,T.UnsignedIntType);
    target.depthTexture.format=T.DepthFormat;
    const shadows={regionalCanopyDepth:{value:target.depthTexture},regionalCanopyTransform:{value:new T.Matrix4()},
      regionalCanopyShadowOn:{value:0},regionalCanopyTexel:{value:new T.Vector2(1/size,1/size)}};
    const shadowAPI={uniforms:shadows,glsl:shadowGLSL};
    scene.userData.regionalCanopyShadow=shadowAPI;
    const envelopeBytes=new Uint8Array(9*5*envCapacity),envelope=new T.DataTexture(envelopeBytes,9,5*envCapacity,T.RedFormat);
    const maskBytes=new Uint8Array(4*maskSide*maskSide),mask=new T.DataTexture(maskBytes,maskSide,maskSide,T.RGBAFormat);
    envelope.minFilter=envelope.magFilter=T.LinearFilter;mask.minFilter=mask.magFilter=T.NearestFilter;
    for(const map of [envelope,mask]){map.unpackAlignment=1;map.needsUpdate=true;}
    const maskStep=mobile?1:2,maskWorld=maskSide*maskStep,maskStart={value:new T.Vector2()},maskEnabled={value:0};
    const sunlight=new T.Color(.69,.57,.38).lerp(new T.Color(.58,.64,.67),rangeFade(.15,.60,sun.y));
    const approach=window.aerieApproachSurface?.controls(T,world)||{approachStrength:{value:0},approachRoot:{value:new T.Vector4()}};
    const common={...(window.aerieLens?{aerieLensBird:window.aerieLens.bird}:{}),approachStrength:approach.approachStrength,approachRoot:approach.approachRoot,...wind.uniforms,...squall?.uniforms,...shadows,envelope:{value:envelope},envRows:{value:5*envCapacity},
      leafSeason:{value:surveyRegion==='dixville'?1:surveyRegion==='surry'?2:0},clock:{value:0},photo:{value:null},relief:{value:null},sunVector:{value:sun},sunlight:{value:sunlight},
      terrainIllumination:{value:world.sunMask||null},lightSpan:{value:world.forestLightSpan||8000},useSurveyLight:{value:world.sunMask?1:0},
      aerialTint:{value:scene.fog?.color.clone()||new T.Color(.6,.64,.68)},fogStrength:{value:scene.fog?.density?Math.min(.001,scene.fog.density*.65):.00029}};
    const veteranAPI=window.aerieVeteranTrees;
    const veteranDefinition=veteranAPI?.definitions[surveyRegion];
    let veteranRoot=null,veteranSprite=null;
    const veteranRiparian=veteranAPI?.makeRiparian?.(T,foliageGroup,shadowScene,world,photo,common,screenHash,shadowGLSL);
    const counters={region:surveyRegion,ready:false,error:null,activeTiles:0,surveyTiles:0,overviewCells:grid?.cells.size||0,indexCellSize:grid?.size||CELL,drawnCrowns:0,
      measuredCrowns:0,ordinaryCrowns:0,addedCrowns:0,species:{},sitkaReady:false,sitkaForms:{},regionalSheets:[],regionalForms:{},lod:[0,0,0],shadowDraws:0,lastBuildMs:0,cacheCells:0,indexedTrees:grid?trees.length:0,maskedMaterials:0};
    let stopped=false,offset=grid?trees.length:0,lastCheck=-Infinity,lastBuild=-Infinity,lastShadow=-Infinity,dirty=true,pendingAssets=false,assetRetry=0;
    const previous=new T.Vector3(Infinity,Infinity,Infinity),eye=new T.Vector3(),shadowEye=new T.Vector3(Infinity,Infinity,Infinity);
    let detailCamera=null;
    let warmIdle=null,warmTimer=null;
    const detailEye=new T.Vector3(),lastDetailEye=new T.Vector3(Infinity,Infinity,Infinity);
    const lead=new T.Vector2();
    let lodState=new Map(),idleIndex=null;
    let nextChunkRetirement=0;
    function maskMaterial(material,rootExpression){
      if(!material||!rootExpression||patched.has(material))return;
      const old=material.onBeforeCompile,oldKey=material.customProgramCacheKey,oldId=oldKey.call(material);
      material.onBeforeCompile=function(shader,engine){
        old.call(this,shader,engine);
        Object.assign(shader.uniforms,{approachStrength:approach.approachStrength,approachRoot:approach.approachRoot,regionalMask:{value:mask},regionalMaskStart:maskStart,regionalMaskOn:maskEnabled});
        const main=/void\s+main\s*\(\s*(?:void)?\s*\)\s*\{/;
        const maskLookup=`
          uniform sampler2D regionalMask;uniform vec2 regionalMaskStart;uniform float regionalMaskOn,approachStrength;uniform vec4 approachRoot;
          float regionalRootCover(vec2 root){
            if(approachStrength*approachRoot.w>.9&&distance(root,approachRoot.xz)<.55)return 1.;
            if(regionalMaskOn<.5)return 0.;
            vec2 grid=(root-regionalMaskStart)/${maskStep.toFixed(1)};
            // Surveyed stems stand on whole metres. Interpolation can put such a
            // root a hair inside the next texel and draw its old crown as well.
            grid=floor(grid*1024.+.5)/1024.;
            if(all(greaterThanEqual(grid,vec2(0.)))&&all(lessThan(grid,vec2(${maskSide}.)))){
              vec4 stem=texture2D(regionalMask,(floor(grid)+.5)/${maskSide}.);
              vec2 error=abs(fract(grid)-stem.gb);
              float exact=max(error.x,error.y)<.024?stem.r:0.;
              return max(exact,stem.a);
            }
            return 0.;
          }`;
        // Keep the replacement boundary on the plant during a pan. The
        // geometric models and the cards both have stationary local vertices.
        const local=shader.fragmentShader.includes('float branchCoverage(');
        if(!local){
          const varying='varying vec3 regionalCutPosition;\n';
          shader.vertexShader=varying+shader.vertexShader.replace(main,match=>match+' regionalCutPosition=position;');
          shader.fragmentShader=varying+branchCoverage+shader.fragmentShader;
        }
        const cut=local?'branchCoverage(canopyLocal)':'branchCoverage(regionalCutPosition)';
        if(rootExpression==='root'||rootExpression==='rootPosition'){
          // Card corners all belong to one stem. Test its coverage four times,
          // before sampling its atlas, and clip a completely replaced card.
          const varying='varying float regionalCardCover;\n';
          shader.vertexShader=maskLookup+varying+shader.vertexShader.replace(main,match=>match+`
            regionalCardCover=regionalRootCover((${rootExpression}).xz);
            if(regionalCardCover>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}`);
          shader.fragmentShader=varying+shader.fragmentShader.replace(main,match=>match+`
            if(regionalCardCover>0.&&regionalCardCover>${cut})discard;`);
        }else{
          shader.vertexShader='varying vec2 regionalRootXZ;\n'+shader.vertexShader.replace(main,match=>match+' regionalRootXZ=('+rootExpression+').xz;');
          shader.fragmentShader=maskLookup+'varying vec2 regionalRootXZ;\n'+shader.fragmentShader.replace(main,match=>match+`
            float regionalCover=regionalRootCover(regionalRootXZ);
            if(regionalCover>0.&&regionalCover>${cut})discard;`);
        }
      };
      material.customProgramCacheKey=()=>oldId+'-regional-canopy-'+rootExpression;
      patched.set(material,{old,oldKey});material.needsUpdate=true;counters.maskedMaterials=patched.size;
    }
    function installTags(){
      scene.traverse(object=>{
        if(!object.isMesh)return;
        const list=Array.isArray(object.material)?object.material:[object.material];
        for(const mat of list)if(mat?.userData.canopyRoot)maskMaterial(mat,mat.userData.canopyRoot);
      });
    }
    function buildIndex(){
      const start=performance.now();
      while(offset<trees.length){
        const end=Math.min(offset+512,trees.length);
        for(;offset<end;offset++){
          const t=trees[offset];if(!Number.isFinite(t.y)||!(t.height>.6))continue;
          const id=key(Math.floor(t.x/CELL),Math.floor(t.z/CELL));
          if(!index.has(id))index.set(id,[]);
          index.get(id).push(t);
        }
        if(performance.now()-start>2.4)break;
      }
      counters.indexedTrees=offset;counters.overviewCells=index.size;
      if(offset===trees.length)dirty=true;
    }
    function indexDuringLoad(){
      if(!window.requestIdleCallback||offset>=trees.length||stopped)return;
      idleIndex=window.requestIdleCallback(deadline=>{
        idleIndex=null;
        if(stopped)return;
        if(deadline.timeRemaining()>2||deadline.didTimeout)buildIndex();
        indexDuringLoad();
      },{timeout:220});
    }
    function photo(name){
      if(!photos.has(name)){
        const lookup=loader.loadAsync(urlFor(name)).then(texture=>{
          if(stopped){texture.dispose();throw Error('Canopy disposed');}
          texture.flipY=false;texture.anisotropy=Math.min(mobile?4:8,renderer.capabilities.getMaxAnisotropy());
          owned.push(texture);return texture;
        }).catch(error=>{photos.delete(name);throw error;});
        photos.set(name,lookup);
      }
      return photos.get(name);
    }
    // Regional artwork is requested only for the world being entered. A
    // missing optional family cannot suppress either the legacy canopy or its neighbors.
    async function regionalAssets(){
      try{
        const response=await fetch(urlFor('regional-vegetation.json'),{signal:ab.signal});
        if(!response.ok)throw Error('Regional vegetation index returned '+response.status);
        // The same red spruce, balsam fir and paper birch occur on both Maine coasts and inland.
        const catalog=(await response.json()).filter(row=>row.region===(surveyRegion==='acadia'?'moosehead':surveyRegion));
        if(maine&&window.mooseheadMatureCanopy)catalog.push(window.mooseheadMatureCanopy);
        const packs=await Promise.all(catalog.map(async meta=>{
          try{
            const stem='regional/'+meta.id;
            const [data,map]=await Promise.all([regionalMesh(meta.id,ab.signal),photo(stem+'.webp')]);
            return {meta,data,map};
          }catch(error){
            if(!stopped)console.warn('Regional specimen '+meta.id+':',error.message||error);
            return null;
          }
        }));
        return packs.filter(Boolean);
      }catch(error){
        if(!stopped)console.warn('Regional vegetation:',error.message||error);
        return [];
      }
    }
    async function assets(){
      pendingAssets=true;
      const allocated=[];
      try{
        const localForms=surveyRegion==='alaska'
          ? Promise.all([unpack('sitka-forms.bin',ab.signal),photo('sitka-branches.webp')]).catch(error=>{
              if(!stopped)console.warn('Mendenhall Sitka assets:',error.message||error);
              return null;
            })
          : null;
        const closeBark=Promise.resolve().then(()=>window.aerieCloseBark?.load(photo,T)).catch(error=>{
          if(!stopped)console.warn('Close tree bark:',error.message||error);
          return null;
        });
        const [bytes,color,normal,sitka,packs,bark]=await Promise.all([
          unpack('specimens.bin',ab.signal),photo('surfaces.webp'),photo('relief.webp'),localForms,regionalAssets(),closeBark
        ]);
        if(stopped)return;
        common.photo.value=color;common.relief.value=normal;
        const specimens=readGeometries(T,bytes);
        window.aerieCloseTreeDetail.unbend(specimens.filter(record=>record.m===0));
        if(sitka){
          const tall=readGeometries(T,sitka[0]);
          window.aerieCloseTreeDetail.stripLimbs(tall);
          specimens.push(...tall);
        }
        let nextModel=9;
        const loadedRegional=[];
        for(const {meta,data,map} of packs){
          let models;
          try{
            models=readGeometries(T,data,true);
            const records=new Set(models.map(record=>record.m*3+record.l));
            if(!Array.isArray(meta.cells)||meta.cells.length!==16||models.length!==48||
                records.size!==48||models.some(r=>!Number.isInteger(r.m)||r.m<0||r.m>15||
                  !Number.isInteger(r.l)||r.l<0||r.l>2||r.v<3||r.i<3)){
              throw Error('Incomplete specimen/LOD data');
            }
          }catch(error){
            for(const rec of models||[])rec.geometry.dispose();
            if(!stopped)console.warn('Regional specimen '+meta.id+':',error.message||error);
            continue;
          }
          const entry={...meta,base:nextModel};
          regionalSpecies.set(meta.species,entry);
          for(const rec of models){
            const cell=rec.m,kindOf=meta.families?.[cell]||meta.family;
            if(meta.id.startsWith('crater-')||sierraForms[meta.id])madeConifer(T,rec,cell,meta.id);
            // Broadleaves too: some forms stand on two leaning stubs below the bole.
            else if(kindOf!=='brush'){
              window.aerieCloseTreeDetail.straighten(rec.geometry,meta.species==='Black cottonwood'?2.2:1);
              window.aerieCloseTreeDetail.groundBole(rec.geometry);
              // Before the reshaping and the close shoots, which both sort by atlas row.
              window.aerieCloseTreeDetail.boughCards(rec.geometry);
              window.aerieCloseTreeDetail.shedLimbs(rec.geometry,kindOf==='broad');
            }
            if(meta.species==='Sitka alder')window.aerieCloseTreeDetail.ragged(rec.geometry);
            if(scene.userData.hardwoodBoughs&&!rec.made&&meta.id!=='moosehead-mature'&&kindOf==='broad')shapeBroadleaf(rec);
            if(rec.l===0&&!rec.made){
              // Close shoots are optional. Their builder validates its private
              // arrays before attaching them; retain the source form on error.
              const source={...rec.geometry.attributes},index=rec.geometry.index,v=rec.v,i=rec.i;
              try{window.aerieCloseTreeDetail.enrich(rec,meta,cell);}
              catch(error){
                rec.geometry.attributes=source;rec.geometry.setIndex(index);rec.v=v;rec.i=i;
                delete rec.geometry.userData.closeTreeDetail;
                console.warn('Close tree '+meta.id+'/'+cell+':',error.message||error);
              }
            }
            rec.m=nextModel+cell;rec.map=map;
            modelSources.set(rec.m,{sheet:meta.id,cell,label:meta.cells[cell],species:meta.species,family:meta.families?.[cell]||meta.family});
          }
          if(!maine)entry.openForms=openForms(models,entry.base,meta.cells);
          specimens.push(...models);nextModel+=meta.cells.length;loadedRegional.push(meta.id);
        }
        const park=surveyRegion==='yellowstone'?yellowstoneForms(T,specimens,color):null;
        // The Maine lake country takes its near and middle broadleaves as leaf
        // clusters. They need the photographed branch to wear.
        const clumped=new Set();
        const clumpable=record=>{
          const kind=modelSources.get(record.m);
          return surveyRegion==='moosehead'&&kind?.family==='broad'&&record.l<2&&
            !!(window.aerieLeafLook&&scene.userData.hardwoodBoughs);
        };
        // Photograph this region's own trees for the forest beyond the models.
        if(!world.forestViews&&window.aerieForestViews){
          const families=new Map();
          for(const record of specimens){
            const kind=modelSources.get(record.m);
            if(!kind||record.l!==1)continue;
            // One sheet may hold several families, as the mature Maine forest does.
            const group=kind.sheet+'/'+kind.family;
            if(!families.has(group))families.set(group,{sheet:kind.sheet,family:kind.family,species:kind.species,models:[]});
            families.get(group).models.push({...record,cell:kind.cell,label:kind.label});
          }
          try{world.forestViews=window.aerieForestViews.bake(T,renderer,park||[...families.values()],mobile);}
          catch(error){console.warn('Distant forest keeps its scanned sections:',error);}
        }
        // After the distant pictures, which read the scanned sprays as they are.
        const tufted=new Set();
        for(const record of specimens){
          const kind=modelSources.get(record.m);
          // Yosemite's near and middle ponderosas trade flat boughs for limbs and needle tufts.
          if(kind?.sheet==='yosemite-tree'&&record.l<2){
            madeConifer(T,record,kind.cell,kind.sheet,true);tufted.add(record.m*3+record.l);
          }
          if(!clumpable(record))continue;
          try{if(leafClumps(record))clumped.add(record.m);}
          catch(error){console.warn('Leaf clusters '+record.m+':',error.message||error);}
        }
        const batchInputs=new Map(),lakeBatches=new Map();
        const lakeCrowns=surveyRegion==='moosehead'?window.mooseheadCrowns(T,scene,common.clock):null;
        for(const record of specimens){
          const regional=modelSources.get(record.m),pilot=!regional&&record.m>=5&&record.m<OPEN_PINE;
          const g=record.geometry,uniforms={...common,photo:regional?{value:record.map}:pilot?{value:sitka[1]}:common.photo,nativeRadius:{value:record.r}};
          // A sparse model's thinner photographed shoots lose coverage to mip
          // filtering. Preserve crown mass as the player crosses each LOD.
          uniforms.canopyAlphaCut={value:regional?[.34,.27,.17][record.l]:record.m>=OPEN_PINE?.2:.34};
          const defines=regional?{REGIONAL_SPECIMEN:1}:pilot?{MENDENHALL_SITKA:1}:{};
          if(surveyRegion==='acadia')defines.STARLIT_CANOPY=1;
          if(surveyRegion==='lofoten'&&regional)defines.LOFOTEN_LEAF_ON=1;
          if(surveyRegion==='swiss'&&regional&&['swiss-tree','swiss-spruce','swiss-stone-pine'].includes(regional.sheet))defines.OESCHINEN_SUMMER_NEEDLES=1;
          if(record.l===0){
            defines.CLOSE_BOUGH_WIND=1;
            const scan=regional&&regional.family!=='brush'&&(regional.family==='broad'?bark?.hardwood:bark?.pine);
            if(scan){
              defines.CLOSE_SCANNED_BARK=1;uniforms.closeBark={value:scan};
              if(/birch/i.test(regional.sheet)||regional.sheet==='lofoten-tree'||
                 regional.sheet==='moosehead-mature'&&regional.cell===13)defines.CLOSE_BIRCH_BARK=1;
            }
          }
          if(regional&&record.l===0&&g.userData.closeTreeDetail){
            defines.CLOSE_TREE_DETAIL=1;
            window.aerieCloseTreeDetail.useShootPhoto(world,defines,uniforms);
          }
          if(maine)defines.MAINE_CROWN=1;
          if(regional&&(/birch/i.test(regional.sheet)||regional.sheet==='lofoten-tree'||
             regional.sheet==='moosehead-mature'&&regional.cell===13))defines.BIRCH_LIMBS=1;
          if(regional?.family==='broad')defines.REGIONAL_BROADLEAF=1;
          if(/cottonwood/.test(regional?.sheet))defines.COTTONWOOD_BARK=1;
          if(regional?.family==='brush')defines.SHRUB_BARK=1;
          if(regional&&regional.family!=='brush'&&regional.family!=='broad'){
            defines.REGIONAL_NEEDLES=1;
            if(!needles){needles=window.aerieCloseTreeDetail.needleMap(T,Math.min(mobile?2:4,renderer.capabilities.getMaxAnisotropy?.()||1));owned.push(needles);}
            uniforms.aerieNeedleMap={value:needles};
          }
          const habit=regional&&sierraForms[regional.sheet];
          if(scene.userData.hardwoodBoughs&&!habit&&(regional?.family==='broad'||!regional&&record.m===0)){
            defines.LOCAL_LEAF_SPRAY=1;
            uniforms.leafSpray=scene.userData.hardwoodBoughs.closeMat.uniforms.leaves;
          }
          if(maine&&['fir','spruce','cedar','pine','hemlock'].includes(regional?.family))defines.MAINE_NEEDLES=1;
          if(tufted.has(record.m*3+record.l))defines.PINE_TUFTS=1;
          if(habit){
            // Colours go in as uniforms so that the species share programs.
            defines.SIERRA_CONIFER=1;
            if(habit.broad)defines.SIERRA_BROAD=1;
            uniforms.sierraLeaf={value:new T.Vector3(...habit.leaf)};uniforms.sierraBark={value:new T.Vector3(...habit.bole)};
          }
          let shade=fragment;
          if(window.aerieLeafLook&&!habit&&scene.userData.hardwoodBoughs&&regional?.family==='broad'&&
             (regional.sheet!=='moosehead-mature'||clumped.has(record.m))){
            defines.AERIE_PHOTO_LEAF=1;shade=fragment.replace('/* aerie leaf look */',window.aerieLeafLook);
            if(clumped.has(record.m)&&record.l<2)defines.LEAF_CLUMPS=1;
            // The mature Maine sheet mixes genera, so its forms go by their own names.
            const name=(regional.sheet==='moosehead-mature'?regional.label:regional.species)||'';
            // Which photographed branch the boughs wear, and how the genus turns.
            const genus=/birch|aspen|cottonwood|poplar/i.test(name)?1:/beech|oak/i.test(name)?2:0;
            uniforms.aerieLeafSpec={value:new T.Vector2([0,3,1][genus],genus)};
          }
          if(lakeCrowns&&record.l===2&&lakeCrowns.localSheets.includes(regional?.sheet)){
            let batch=lakeBatches.get(regional.sheet);
            if(!batch){
              batch=lakeCrowns.farBatch(foliageGroup,regional.sheet,envCapacity*2);
              lakeBatches.set(regional.sheet,batch);regionalBatches.push(batch);
            }
            groups[record.m*3+record.l]={batch,form:{cell:regional.cell},used:0};
            allocated.push(g);continue;
          }
          if(canBatch&&regional&&record.l>0){
            // One batch shares one photographed branch, so split the leaves by genus.
            const id=regional.sheet+'/'+record.l+(regional.sheet==='moosehead-mature'?(regional.cell===13?'/birch':
              regional.family==='broad'?'/leaf'+(uniforms.aerieLeafSpec?.value.y??''):'/needle'):'');
            let b=batchInputs.get(id);
            if(!b){
              const vs=(squall?'#define CANOPY_CALDERA\n'+squall.glsl:'')+wind.glsl+vertex;
              const config={side:T.DoubleSide,defines:{...defines,REGIONAL_BATCH:1},uniforms,vertexShader:vs};
              b={sheet:regional.sheet,lod:record.l,forms:[],mat:new T.ShaderMaterial({...config,fragmentShader:shade}),
                depth:new T.ShaderMaterial({...config,fragmentShader:depthFragment})};batchInputs.set(id,b);
              b.mat.userData.landscapeCrownRoot='anchor';world.landscape?.crown(b.mat,'anchor');
            }
            const form={...record,cell:regional.cell};
            b.forms.push(form);allocated.push(g);continue;
          }
          for(const [attr,n] of [['anchor',3],['traits',4],['tone',4],['coverageLow',1]]){
            g.setAttribute(attr,new T.InstancedBufferAttribute(new Float32Array(envCapacity*n),n).setUsage(T.DynamicDrawUsage));
          }
          const vs=(squall?'#define CANOPY_CALDERA\n'+squall.glsl:'')+wind.glsl+vertex;
          const material=new T.ShaderMaterial({side:T.DoubleSide,defines,vertexShader:vs,fragmentShader:shade,uniforms});
          material.userData.landscapeCrownRoot='anchor';world.landscape?.crown(material,'anchor');
          const depth=new T.ShaderMaterial({side:T.DoubleSide,defines,vertexShader:vs,fragmentShader:depthFragment,uniforms});
          const mesh=new T.Mesh(g,material),caster=new T.Mesh(g,depth);
          if(regional)mesh.userData.aerieRegional={sheet:regional.sheet,cell:regional.cell,lod:['near','mid','far'][record.l]};
          g.instanceCount=0;mesh.frustumCulled=caster.frustumCulled=!!(regional||pilot);
          let radial=0;
          if(mesh.frustumCulled){
            // These vertices are positioned in world space by the shader.
            // Include the actual enriched tip extents, not the unbranched LOD.
            const p=g.attributes.position.array,unit=regional?1/22000:1;
            for(let i=0;i<p.length;i+=3)radial=Math.max(radial,p[i]*p[i]+p[i+2]*p[i+2]);
            radial=Math.sqrt(radial)*unit;g.boundingSphere=new T.Sphere();
          }
          material.userData.crownLight=true;
          mesh.visible=caster.visible=false;world.receiveWeather?.(mesh);foliageGroup.add(mesh);shadowScene.add(caster);
          groups[record.m*3+record.l]={g,mesh,caster,used:0,radial,nativeWidth:Math.max(.10,record.r[0])};
          allocated.push(g,material,depth);
        }
        for(const b of batchInputs.values()){
          const batch=createCrownBatch(T,world,foliageGroup,b.lod,b.sheet,b.forms,b.mat,b.depth);
          regionalBatches.push(batch);
          for(const f of b.forms)groups[f.m*3+f.l]={batch,form:f,used:0};
        }
        // Select a single existing native root, outside measured/perch corridors.
        // An incomplete optional veteran leaves all existing scenery intact.
        if(veteranDefinition&&!veteranRiparian){
          try{
            const model=[...modelSources].find(([,s])=>s.sheet===veteranDefinition.sheet&&s.cell===veteranDefinition.cell)?.[0];
            const tree=model==null?null:veteranAPI.choose(world,profile,(x,z)=>inSurvey(surveyRegion,Math.floor(x/CELL),Math.floor(z/CELL)),T);
            if(tree){
              veteranRoot={tree,model};
              veteranSprite=veteranAPI.makeSprite(T,foliageGroup,shadowScene,world,photo,common,screenHash,shadowGLSL);
              counters.veteran={species:veteranDefinition.species,x:tree.x,y:tree.y,z:tree.z,height:tree.height,
                sheet:modelSources.get(model).sheet,cell:modelSources.get(model).cell};
            }else counters.veteran={species:veteranDefinition.species,reserved:veteranDefinition.reserve||'No suitable existing tree root or model'};
          }catch(error){
            counters.veteran={species:veteranDefinition.species,reserved:'Placement unavailable'};
            console.warn('Veteran tree:',error.message||error);
          }
        }
        counters.regionalSheets=loadedRegional;
        counters.sitkaReady=!!sitka;installTags();owned.push(...allocated);dirty=true;counters.ready=true;counters.error=null;
      }catch(error){
        foliageGroup.clear();shadowScene.clear();groups.length=0;regionalSpecies.clear();modelSources.clear();
        for(const item of allocated)item.dispose();
        if(!stopped){counters.error=String(error.message||error);assetRetry=performance.now()+10000;console.warn('Regional canopy:',counters.error);}
      }finally{pendingAssets=false;}
    }
    // The flight collision grid already owns every original tree. Query its bins
    // at the requested radius, without indexing an entire lake again on a phone.
    function originalTrees(ix,iz,pad=0,any=false){
      const x0=ix*CELL-pad,z0=iz*CELL-pad,x1=(ix+1)*CELL+pad,z1=(iz+1)*CELL+pad;
      const size=grid?.size||CELL,out=[];
      for(let j=Math.floor(z0/size);j<Math.ceil(z1/size);j++){
        for(let i=Math.floor(x0/size);i<Math.ceil(x1/size);i++){
          const bucket=grid?grid.cells.get(grid.cell((i+.5)*size,(j+.5)*size)):index.get(key(i,j));
          if(!bucket)continue;
          for(const t of bucket){
            if(t.height<=.6||!Number.isFinite(t.y)||t.x<x0||t.x>=x1||t.z<z0||t.z>=z1)continue;
            if(any)return true;
            out.push(t);
          }
        }
      }
      return any?false:out;
    }
    function getNearby(ix,iz){return originalTrees(ix,iz,10);}
    // Drawn crowns near a point, for the chase camera to steer around.
    function trunks(x,z,reach,out){
      const seen=new Set();
      for(let j=Math.floor((z-reach)/obstacleSize);j<=Math.floor((z+reach)/obstacleSize);j++)
        for(let i=Math.floor((x-reach)/obstacleSize);i<=Math.floor((x+reach)/obstacleSize);i++){
          for(const t of obstacles.get(obstacleKey(i,j))||[]){
            if(seen.has(t)||Math.abs(t.x-x)>reach||Math.abs(t.z-z)>reach)continue;
            seen.add(t);out.push({x:t.x,y:t.y,z:t.z,h:t.h,trunk:t.trunk,crown:t.innerRadius*1.5});
          }
        }
    }
    function style(t,kind,alone){
      const seed=kind==='survey'?t.seed:rootSeed(t),isFir=t.conifer??(firs?firs.has(t):true);
      const s=profile.species(t,seed/4294967296,isFir);
      if(!s||!Array.isArray(s.tint)||!Array.isArray(s.shape))return null;
      const veteran=kind==='original'&&t===veteranRoot?.tree;
      // A mapped-forest stem keeps the height its distant picture was drawn at.
      const tall=t.height*(veteran||kind==='survey'||kind==='stand'?1:(s.stature||1));
      // Alder is a 2 to 5 m shrub wherever it stands.
      const h=s.name==='Sitka alder'&&tall>.38?clamp(tall,2,5):tall;
      let y=t.y;
      if(kind==='survey'){
        const land=world.elevation(t.x,t.z);
        if(!Number.isFinite(land)||!Number.isFinite(y)||Math.abs(land-y)>14)return null;
        // The survey also contains cliff returns. Reject sheer unvegetated faces using
        // ground slope in metres per metre, leaving isolated shelves and ridges available.
        const gx=world.elevation(t.x+2,t.z)-world.elevation(t.x-2,t.z),gz=world.elevation(t.x,t.z+2)-world.elevation(t.x,t.z-2);
        if(Math.hypot(gx,gz)>10.5)return null;
        y=Math.max(land-.12,Math.min(land+1.25,y));
      }
      if(!(h>.38)||!Number.isFinite(y))return null;
      // A lodgepole with room spreads far wider than one drawn up in a stand.
      const openPine=alone&&!t.radii&&surveyRegion==='yellowstone'&&/pine/i.test(s.name);
      const shrub=s.family==='shrub',radius=Math.max(.18,(t.width?t.width*(h===tall?1:h/tall):h*.53)*.5*(s.aspect||1),openPine?h*.16:0);
      // Oak and beech have no specimen of their own here; the bare shared form stood in.
      // Young red spruce and western hemlock grow from a neighbour's fuller
      // models, keeping their own tint: theirs read as bare rods and as leaves.
      const grown=(surveyRegion==='moosehead'||surveyRegion==='acadia')&&s.name==='Red spruce'?'Balsam fir'
        :surveyRegion==='alaska'&&s.name==='Western hemlock'?'Sitka spruce'
        :maine&&s.name==='Yellow birch'?'Paper birch':s.name;
      const authored=regionalSpecies.get(grown)||surveyRegion==='surry'&&s.family==='broad'&&regionalSpecies.get('Red maple')||undefined;
      const pilot=counters.sitkaReady&&s.name==='Sitka spruce';
      const variation=Math.imul(seed^(seed>>>16),0x45d9f3b)>>>0;
      // Preserve a portion of the four original high-detail Mendenhall trees.
      // Species and dimensions come from the existing habitat or lidar record.
      let cell=maine&&window.mooseheadSourceCell?window.mooseheadSourceCell(grown,variation,t.height):variation>>>28;
      // Surry's woods stand full behind these, so every near tree takes an open-grown
      // form; the bent and high-crowned ones read as miniature trees there.
      const filled=surveyRegion==='surry';
      const forms=(alone||filled)&&authored?.openForms;
      if(forms&&forms.open.length&&(forms.thin.has(cell)||filled&&!forms.open.includes(cell)))cell=forms.open[cell%forms.open.length];
      // Some black spruce and birch forms read as bare poles or sweep out from
      // the root. A sound form takes their place; turn, height and tint still vary.
      const spare={'labrador-tree':[[0,5,8,12,13],[1,2,3,4,6,7,9,10,11,14,15]],
        'labrador-birch':[[8,10],[0,1,4,7,11,13,15]],
        'alaska-cottonwood':[[8],[0,1,2,3,7,11,15]],'yosemite-cottonwood':[[8],[0,1,2,3,7,11,15]]}[authored?.id];
      if(spare&&spare[0].includes(cell))cell=spare[1][(variation>>>4)%spare[1].length];
      const mature=maine&&regionalSpecies.get('Mature Maine forest');
      const matureCell=mature?window.mooseheadMatureCanopy.cellFor(s.name,variation,t.height):-1;
      // Downtown's shade trees are upright young maples with a full oval crown.
      const shade=filled&&s.family==='broad'&&Math.abs(t.x-1916)<380&&Math.abs(t.z-4550)<400&&regionalSpecies.get('Red maple');
      const model=veteran?veteranRoot.model:shade?shade.base+(variation%3?14:0):matureCell>=0?mature.base+matureCell:authored&&(!pilot||variation%13!==0)?authored.base+cell
        :pilot?sitkaModel(seed,h):shrub?4:s.family!=='needle'?0
        :surveyRegion!=='yellowstone'?1+((seed>>>8)%3):/pine/i.test(s.name)?1+((seed>>>8)&1)+(alone?OPEN_PINE:0):3;
      const env=new Uint8Array(45),phase=(seed%1039)*.0178;
      // The broadleaf forms are already about as wide as their leaves are deep, so a
      // wide survey footprint stretched them flat. Keep every hardwood an oval.
      const oval=s.family==='broad'&&h>=5?h*(.37+.08*((seed>>>5)%101)/100):Infinity;
      for(let ring=0;ring<5;ring++){
        for(let az=0;az<8;az++){
          const variation=1+.12*Math.sin(az*.84+phase+ring*.87)+.10*Math.cos(az*2.26+phase*1.7);
          // A narrow survey footprint squeezed a hardwood crown to a tuft on a thick bole.
          const floor=filled&&s.family==='broad'&&ring>0&&ring<4?h*.24:0;
          const r=shade?h*[.15,.27,.31,.26,.14][ring]*(.5+.5*variation):
            Math.max(floor,Math.min(oval,t.radii?t.radii[ring*8+az]/24:radius*s.shape[ring]*variation));
          env[ring*9+az]=clamp(Math.round(255*r/(1.7*h)),1,255);
        }
        env[ring*9+8]=env[ring*9];
      }
      let drawn=model,turn;
      const views=world.region==='crater'&&kind==='stand'&&t.span?world.forestViews:null;
      if(views){
        const form=Math.round(t.form),[sheet,pick]=views.forms[form%views.forms.length].split('/');
        const entry=[...regionalSpecies.values()].find(e=>e.id===sheet);
        if(entry){
          // The card's own arithmetic, so nothing changes shape at the handover.
          const spread=Math.max(.1,views.shape[form].y);
          const wide=clamp(t.span*.74/(2*views.shape[form].y),h*.20,h*1.55)*(.90+.24*((t.phase*23.17)%1));
          drawn=entry.base+Number(pick);turn=TAU*(1-(t.phase*17.319)%1);
          env[13]=clamp(Math.round(255*spread*wide/(1.7*h)),1,255);
        }
      }
      let leafTone=(seed%997)/997;
      if(surveyRegion==='dixville'){
        // Continue the original range's autumn pigment patches across the LOD boundary.
        const patch=.5+.26*Math.sin(t.x*.0072+t.z*.0033)+.18*Math.cos(t.z*.011-t.x*.003)+(seed/4294967296-.5)*.74;
        const variant=kind==='original'&&Number.isFinite(t.species)?t.species:patch<.24?3:patch<.48?1:patch<.80?0:2;
        leafTone=(variant+.12+.73*leafTone)/4;
      }
      // The same age and health spread as the distant Moosehead pictures.
      const vigor=maine?((seed%104729)/104729*6.2831853*7.717)%1:0;
      const gain=(t.photoGain||(.90+(seed%997)/997*.19))*(maine?.84+.32*vigor:1);
      return {id:(kind==='survey'?'s':'')+key(t.x,t.z),leafTone,x:t.x,y:y-Math.min(.16,h*.025),z:t.z,h,seed,model:drawn,turn,env,kind,veteran,
        species:veteran?veteranDefinition.species:s.name||s.family,broad:s.family==='broad',
        color:s.tint.map((v,i)=>clamp(v*gain*(t.photoTint?.[i]??1)*(maine?MAINE_HUE[s.name]?.[i]??1:1),.25,2.4)),radius:Math.min(radius,oval),shrub};
    }
    const obstacleSize=16;
    const obstacleKey=(i,j)=>(i+4096)*8192+j+4096;
    function indexObstacles(rows){
      const links=[];
      for(const t of rows){
        // Mapped-forest stems were never solid; drawing them fully keeps it so.
        if(t.kind==='original'||t.kind==='stand'||t.shrub||t.h<2.8)continue;
        let maxCode=0;
        for(const code of t.env)maxCode=Math.max(maxCode,code);
        t.innerScale=t.h*1.7/255*(t.broad?.58:.55);
        t.innerRadius=Math.max(.22,maxCode*t.innerScale);
        t.trunk=clamp(t.h*.012,.07,.36);
        // Conservative solid geometry becomes active after the initial appearance.
        // A late tile may load right beneath or around the bird's starting position.
        t.solidAfter=common.clock.value+.48;t.armed=false;
        const radius=t.innerRadius;
        for(let j=Math.floor((t.z-radius)/obstacleSize);j<=Math.floor((t.z+radius)/obstacleSize);j++){
          for(let i=Math.floor((t.x-radius)/obstacleSize);i<=Math.floor((t.x+radius)/obstacleSize);i++){
            const bin=obstacleKey(i,j);
            if(!obstacles.has(bin))obstacles.set(bin,new Set());
            obstacles.get(bin).add(t);links.push([bin,t]);
          }
        }
      }
      return links;
    }
    function evict(id){
      const cell=cells.get(id);
      if(!cell)return;
      for(const [bin,t] of cell.links){
        const set=obstacles.get(bin);
        set.delete(t);if(!set.size)obstacles.delete(bin);
      }
      cells.delete(id);
    }
    function clearance(x,z,altitude){
      const rows=obstacles.get(obstacleKey(Math.floor(x/obstacleSize),Math.floor(z/obstacleSize)));
      if(!rows)return -Infinity;
      let top=-Infinity;
      const sampleHeight=Number.isFinite(altitude)?altitude:Math.abs(x-eye.x)+Math.abs(z-eye.z)<38?eye.y:Infinity;
      for(const t of rows){
        if(!t.armed||t.solidAfter>common.clock.value)continue;
        const dx=x-t.x,dz=z-t.z,d=Math.hypot(dx,dz);
        if(d>t.innerRadius)continue;
        if(d<t.trunk){top=Math.max(top,t.y+t.h*.965);continue;}
        if(sampleHeight<t.y+t.h*(t.broad?.35:.15))continue;
        // The highest intersection of the query ray with the five inner crown
        // rings. The tapered top is separate from the measured last ring.
        const sector=((Math.atan2(dz,dx)/TAU+1)%1)*8;
        const i=Math.floor(sector),fraction=sector-i;
        let above=0,upper=1;
        for(let k=4;k>=0;k--){
          const level=k===4?.935:.22+k*.205,base=9*k+i;
          const radius=(t.env[base]*(1-fraction)+t.env[base+1]*fraction)*t.innerScale;
          if(d<=radius){
            const f=clamp((radius-d)/Math.max(.001,radius-above),0,1);
            top=Math.max(top,t.y+t.h*(level+(upper-level)*f));break;
          }
          upper=level;above=radius;
        }
      }
      return top;
    }
    function makeCell(ix,iz){
      const id=key(ix,iz),original=originalTrees(ix,iz),survey=measurements.get(id)?.rows;
      const nearby=survey?[]:getNearby(ix,iz),around=survey||nearby;
      const supplemental=survey?[]:profile.fillCell(ix,iz,CELL,nearby)||[];
      // No neighbour of any size within a crown's reach: a lawn or pasture tree.
      const alone=t=>{
        const reach=clamp(t.height*.55,5,9.5);
        return !around.some(o=>o!==t&&o.height>t.height*.5&&(o.x-t.x)**2+(o.z-t.z)**2<reach*reach&&
          (o.x!==t.x||o.z!==t.z));
      };
      const rows=[],seen=new Set();
      function add(t,kind){
        const id=key(t.x,t.z);
        if(seen.has(id))return;
        // Town trees with their own model keep their root but take no second crown.
        if(t.street){seen.add(id);return;}
        // Nor does generated infill grow on Main Street, which the town plants.
        if((kind==='fill'||kind==='stand')&&world.region==='surry'&&window.keeneStreetTree?.(t.x,t.z))return;
        const tree=style(t,kind,kind!=='fill'&&kind!=='stand'&&alone(t));
        if(tree){seen.add(id);rows.push(tree);}
      }
      for(const t of survey||original)add(t,survey?'survey':'original');
      for(const t of supplemental)add(t,'fill');
      // The mapped forest between the native trees, at the roots and sizes of
      // its distant pictures, which dissolve as each full crown appears.
      const stands=world.landscape?.woodland;
      let waiting=false;
      if(stands?.stems&&surveyRegion!=='canyon'&&!inSurvey(surveyRegion,ix,iz))
        waiting=!stands.stems(ix*CELL,iz*CELL,(ix+1)*CELL,(iz+1)*CELL,(x,y,z,height,width,form,phase)=>
          (world.mountMajorFocus?.veneer(x,z)??1)<.5||add({x,y,z,height,width:width*(form>=4?.78:.86),conifer:form>=4,form,span:width,phase},'stand'));
      return {ix,iz,id,rows,links:indexObstacles(rows),survey:!!survey,stands,waiting};
    }
    function fetchSurvey(ix,iz,now){
      const id=key(ix,iz),record=measurements.get(id);
      if(requests.size>=2||requests.has(id)||record?.rows||record?.retry>now)return;
      requests.add(id);
      unpack(ix+'_'+iz+'.bin',ab.signal).then(bytes=>{
        if(stopped)return;
        measurements.set(id,{rows:measuredRows(ix,iz,bytes)});evict(id);dirty=true;
      }).catch(()=>{if(!stopped)measurements.set(id,{retry:performance.now()+15000});}).finally(()=>requests.delete(id));
    }
    function stampRoot(t,value,spread){
      const u=(Math.fround(t.x)-maskStart.value.x)/maskStep,v=(Math.fround(t.z)-maskStart.value.y)/maskStep;
      const x=Math.floor(u),z=Math.floor(v),q=Math.round(255*value);
      if(x<0||z<0||x>=maskSide||z>=maskSide)return;
      const at=4*(z*maskSide+x);
      // A neighbor in the same map texel keeps its own crown. The green and
      // blue channels identify the actual stem down to a fraction of a metre.
      if(q>=maskBytes[at]){
        maskBytes[at]=q;maskBytes[at+1]=Math.round(255*(u-x));maskBytes[at+2]=Math.round(255*(v-z));
      }
      if(!spread)return;
      // Only the independent lidar survey can replace a different inferred
      // stem. Keep its approximate match separate from exact-root coverage.
      const r=Math.ceil(4/maskStep);
      for(let j=Math.max(0,z-r);j<=Math.min(maskSide-1,z+r);j++)for(let i=Math.max(0,x-r);i<=Math.min(maskSide-1,x+r);i++){
        const d=maskStep*Math.hypot(i+.5-u,j+.5-v),a=4*(j*maskSide+i)+3;
        maskBytes[a]=Math.max(maskBytes[a],Math.round(q*(1-rangeFade(2,4,d))));
      }
    }
    const treeSphere=new T.Sphere();
    function draw(t,lod,record,lo,hi){
      const group=groups[t.model*3+lod];
      if(lod===0&&!group.batch)fineShoots?.collect(group,t,record,hi);
      if(group.batch){group.batch.queue.push({tree:t,form:group.form,record,low:lo,high:hi});return;}
      const j=group.used++,attrs=group.g.attributes;
      attrs.anchor.setXYZ(j,t.x,t.y,t.z);
      attrs.traits.setXYZW(j,t.h,t.turn??(t.seed%104729)/104729*TAU,record,hi);
      attrs.tone.setXYZW(j,t.color[0],t.color[1],t.color[2],t.leafTone);
      attrs.coverageLow.setX(j,lo);
      if(group.radial){
        const width=t.h*clamp((t.env[13]/255*1.7)/group.nativeWidth,.24,1.65);
        const r=group.radial*width;
        // The close bough rotation preserves horizontal radius. Vertical
        // flex is bounded by .091r plus 1.5 cm, and coarser flutter by .027r.
        // The same conservative sphere serves eye, reflection and sun.
        treeSphere.center.set(t.x,t.y+.5*t.h,t.z);
        treeSphere.radius=Math.hypot(r+.17*t.h,.5*t.h+(lod===0?.10:.03)*r)+.14;
        if(j===0)group.g.boundingSphere.copy(treeSphere);else group.g.boundingSphere.union(treeSphere);
      }
    }
    function drawLevels(t,record,opacity,near,solid){
      // These cumulative weights survive a reversal mid-transition. Each
      // representation gets a disjoint coverage interval at the same root.
      const a=opacity*near,b=opacity*solid;
      if(a>.001)draw(t,0,record,0,a);
      if(b-a>.001)draw(t,1,record,a,b);
      if(opacity-b>.001){
        const start=t.veteran&&veteranSprite?veteranSprite.draw(t,detailEye,b,opacity):b;
        if(opacity-start>.001)draw(t,2,record,start,opacity);
      }
    }
    // On a deliberate departure the previous camera view is already gone. Fill the
    // first visible neighborhood at its normal opacity, with a one-time work cap.
    let firstView=false;
    function prepareDeparture(){
      // Indexing gets its last bounded work slice in update(), before this
      // frame is drawn. If the canopy is still unavailable, that very first
      // frame consumes the fill; a later pack uses the ordinary opacity ramp.
      firstView=!stopped&&(world.region==='moosehead'||world.region==='winnipesaukee');
    }
    function refresh(now,seconds,opening=false){
      const started=performance.now(),cx=Math.floor(eye.x/CELL),cz=Math.floor(eye.z/CELL),active=[],rows=[];
      const elapsed=seconds-lastBuild,dx=eye.x-previous.x,dz=eye.z-previous.z;
      if(elapsed>0&&elapsed<=.65&&Math.hypot(dx,dz)<=90){
        // Prepare roots about 1.5 flight seconds ahead, but build current
        // cells first after launch, a fast turn, or a landmark teleport.
        const scale=Math.min(1.5/elapsed,(mobile?62:96)/Math.max(.001,Math.hypot(dx,dz)));
        const mix=1-Math.exp(-elapsed*5);
        lead.x+=(dx*scale-lead.x)*mix;lead.y+=(dz*scale-lead.y)*mix;
      }else lead.set(0,0);
      const bounds=world.bounds,lookX=eye.x+lead.x,lookZ=eye.z+lead.y;
      const distanceToCell=(px,pz,x,z)=>Math.hypot(Math.max(x-px,px-x-CELL,0),Math.max(z-pz,pz-z-CELL,0));
      for(let iz=cz-3;iz<=cz+3;iz++)for(let ix=cx-3;ix<=cx+3;ix++){
        const x=ix*CELL,z=iz*CELL;
        if(bounds&&(x>bounds.maxX||x+CELL<bounds.minX||z>bounds.maxZ||z+CELL<bounds.minZ))continue;
        const d=distanceToCell(eye.x,eye.z,x,z),ahead=distanceToCell(lookX,lookZ,x,z);
        if(d<far+32||ahead<far+20)active.push({ix,iz,id:key(ix,iz),d,priority:Math.min(d,ahead+34)});
      }
      active.sort((a,b)=>a.priority-b.priority||a.d-b.d);
      for(const a of active)if(inSurvey(surveyRegion,a.ix,a.iz))fetchSurvey(a.ix,a.iz,now);
      const cellLimit=opening?(mobile?6:10):2;
      const cellBudgetMs=opening?(mobile?8:14):2.5;
      let made=0,remaining=false;
      for(const a of active){
        const held=cells.get(a.id);
        // A cell built before the mapped forest arrived is rebuilt in place.
        if(!held||held.waiting||held.stands!==world.landscape?.woodland){
          if(made>=cellLimit||(made&&performance.now()-started>cellBudgetMs)){remaining=true;if(!held)continue;}
          else{evict(a.id);cells.set(a.id,makeCell(a.ix,a.iz));made++;}
        }
        const cell=cells.get(a.id);cell.lastUse=now;
        if(a.d>=far+32)continue;
        for(const t of cell.rows){
          const dx=t.x-eye.x,dz=t.z-eye.z;
          if(t.armed===false&&seconds>=t.solidAfter&&(dx*dx+dz*dz>(t.innerRadius+2)**2||eye.y>t.y+t.h+2))t.armed=true;
          const dy=Math.max(t.y-eye.y,eye.y-(t.y+t.h),0);
          const d=Math.hypot(Math.max(0,Math.hypot(dx,dz)-t.radius*.6),dy*.90);
          if(d<(t.kind==='stand'?standReach:far))rows.push({t,d,old:lodState.get(t.id)});
        }
      }
      for(const [id,cell] of cells)if(Math.abs(cx-cell.ix)>3||Math.abs(cz-cell.iz)>3||now-cell.lastUse>35000)evict(id);
      // A small incumbent advantage prevents adjoining crowns from swapping
      // the last resident slot as the eagle circles or shifts by centimetres.
      rows.sort((a,b)=>(a.d-(a.old?2.5:0))-(b.d-(b.old?2.5:0))||a.t.seed-b.t.seed);
      const selected=rows.slice(0,limit),highLimit=maine?(mobile?22:36):(mobile?20:32);
      const midLimit=maine?(mobile?43:76):(mobile?32:48);
      const capEdge=rows.length>limit?clamp(selected[limit-1].d,14,far):far;
      // A bank rolls the short axis of the frame across the trees. Test
      // both axes in the actual lens, including the width of the boughs,
      // before allocating the limited high and middle detail slots.
      const rotation=detailCamera?.quaternion;
      const gaze=rotation?new T.Vector3(0,0,-1).applyQuaternion(rotation):null;
      const right=gaze&&new T.Vector3(1,0,0).applyQuaternion(rotation);
      const up=gaze&&new T.Vector3(0,1,0).applyQuaternion(rotation);
      const projection=detailCamera?.projectionMatrix?.elements;
      const fx=projection?.[0]||1,fy=projection?.[5]||1;
      for(const row of selected){
        const t=row.t,dx=t.x-detailEye.x,dy=t.y+.58*t.h-detailEye.y,dz=t.z-detailEye.z;
        const range=Math.max(1,Math.hypot(dx,dy,dz));
        const depth=gaze?dx*gaze.x+dy*gaze.y+dz*gaze.z:range;
        const side=right?Math.abs(dx*right.x+dy*right.y+dz*right.z):0;
        const rise=up?Math.abs(dx*up.x+dy*up.y+dz*up.z):0;
        const pad=t.radius+.26*t.h;
        const edge=Math.min(depth-(side-pad)*fx,depth-(rise-pad)*fy);
        // Leave a margin for entering trees. Avoid a hard frustum cut
        // which would swap entire ranks when a branch crosses an edge.
        const alignment=rangeFade(-.30,.22,edge/range)*rangeFade(-.38,.24,depth/range);
        const span=Math.sqrt(t.h*Math.min(t.h,2*t.radius));
        const scale=clamp((.44*t.h+.56*span)/9,.48,2.65);
        const viewRange=Math.max(1,range-.42*pad);
        const apparent=(.22*row.d+.78*viewRange)/(scale*(.23+1.38*alignment));
        row.detailDistance=apparent-(row.old?.lod===0?5:0);
        row.branchDistance=.80*apparent-(row.old?.lod===1?6:0);
      }
      // On a phone a mapped stem stops at the middle model, about the cost of
      // the limb stand-in it replaces.
      const high=selected.filter(r=>r.detailDistance<highLimit&&(r.t.kind!=='stand'||!mobile)).sort((a,b)=>a.detailDistance-b.detailDistance);
      const nearRoots=new Set(high.slice(0,capacity[0]).map(r=>r.t));
      const middle=selected.filter(r=>!nearRoots.has(r.t)&&r.branchDistance<midLimit);
      middle.sort((a,b)=>a.branchDistance-b.branchDistance);
      const middleRoots=new Set(middle.slice(0,capacity[1]).map(r=>r.t));
      // After holding still the previous rebuild can be over a second old.
      // Spend at most one visible blend increment on the first moving frame.
      const nextState=new Map(),counts=[0,0,0],species={},sitkaForms={},regionalForms={},timeStep=Number.isFinite(lastBuild)?clamp(elapsed,0,.08):.05;
      const move=(value,target,step)=>value+clamp(target-value,-step,step);
      let measured=0,ordinary=0,added=0,drawn=0,animating=false;
      for(const g of groups)if(g)g.used=0;
      veteranSprite?.reset();
      fineShoots?.begin(detailEye,detailCamera);
      maskBytes.fill(0);maskStart.value.set(Math.floor(eye.x/maskStep)*maskStep-maskWorld*.5,Math.floor(eye.z/maskStep)*maskStep-maskWorld*.5);
      const settled=world.region==='winnipesaukee';
      for(const {t,d,old} of selected){
        const lod=nearRoots.has(t)?0:middleRoots.has(t)?1:2;
        const outer=Math.min(far,capEdge),fadeDist=Math.max(9,outer*.18);
        const reach=outer-fadeDist*((t.seed%997)/997);
        let wanted=maine?1-rangeFade(reach-4,reach+4,d):1-rangeFade(outer-fadeDist,outer,d);
        if(t.kind==='stand')wanted*=1-rangeFade(standReach*.88,standReach,d);
        // Seen against the lake, a tree held part way through its fade is loose
        // sprigs in the air. Settle each one; the blend below still eases it.
        if(settled)wanted=wanted>.5?1:0;
        const opacity=opening?wanted:move(old?.opacity||0,wanted,timeStep*2.5);
        if(opacity<.004)continue;
        const near=move(old?.near??(lod===0?1:0),lod===0?1:0,timeStep*2.4);
        const solid=move(old?.solid??(lod<2?1:0),lod<2?1:0,timeStep*2.4);
        if(Math.abs(opacity-wanted)>.003||near!==(lod===0?1:0)||solid!==(lod<2?1:0))animating=true;
        drawLevels(t,drawn,opacity,near,solid);
        envelopeBytes.set(t.env,drawn*45);drawn++;counts[lod]++;
        species[t.species]=(species[t.species]||0)+1;
        const source=modelSources.get(t.model);
        if(source){
          const cells=regionalForms[source.sheet]||(regionalForms[source.sheet]=new Array(16).fill(0));
          cells[source.cell]++;
        }else if(t.model>=5&&t.model<OPEN_PINE){
          const label=sitkaLabels[t.model-5];
          sitkaForms[label]=(sitkaForms[label]||0)+1;
        }
        if(t.kind==='survey')measured++;else if(t.kind==='fill')added++;else ordinary++;
        // The measured inventory needs a wider root match; infill uses its exact
        // seeded root so distant regional stand cards also give way to the live specimen.
        stampRoot(t,opacity,t.kind==='survey');
        nextState.set(t.id,{t,lod,opacity,near,solid});
      }
      // A measured tile can finish while its inferred stand is on screen. Let the old
      // silhouettes recede over several frames while the surveyed crowns appear.
      let outgoing=0;
      for(const [id,entry] of lodState){
        if(nextState.has(id)||outgoing>=spill)continue;
        const {t,lod}=entry;
        const opacity=entry.opacity-timeStep*2.5;
        if(opacity<=.004||Math.abs(t.x-eye.x)>far+20||Math.abs(t.z-eye.z)>far+20||eye.y-t.y-t.h>far+20)continue;
        const slot=drawn+outgoing++;
        envelopeBytes.set(t.env,slot*45);drawLevels(t,slot,opacity,entry.near,entry.solid);
        stampRoot(t,opacity,t.kind==='survey');
        nextState.set(id,{...entry,opacity});animating=true;
      }
      for(const batch of regionalBatches)batch.finish(now);
      if(fineShoots)Object.assign(counters,fineShoots.finish());
      for(const g of groups){
        if(!g||g.batch)continue;
        g.g.instanceCount=g.used;g.mesh.visible=g.used>0;g.caster.visible=g.used>0;
        if(!g.used)continue;
        for(const name of ['anchor','traits','tone','coverageLow']){
          const attribute=g.g.attributes[name];
          attribute.clearUpdateRanges?.();
          attribute.addUpdateRange?.(0,g.used*attribute.itemSize);
          attribute.needsUpdate=true;
        }
      }
      envelope.needsUpdate=drawn+outgoing>0;mask.needsUpdate=true;maskEnabled.value=drawn+outgoing>0?1:0;
      lodState=nextState;lastBuild=seconds;previous.copy(eye);lastDetailEye.copy(detailEye);dirty=remaining||animating;
      Object.assign(counters,{activeTiles:active.filter(a=>cells.has(a.id)).length,surveyTiles:active.filter(a=>cells.get(a.id)?.survey).length,
        drawnCrowns:drawn,measuredCrowns:measured,ordinaryCrowns:ordinary,addedCrowns:added,species,sitkaForms,regionalForms,lod:counts,cacheCells:cells.size,lastBuildMs:Math.round((performance.now()-started)*10)/10});
    }
    function shadowPass(seconds){
      if(!counters.drawnCrowns){shadows.regionalCanopyShadowOn.value=0;return;}
      const moved=shadowEye.distanceToSquared(eye)>4;
      if(seconds-lastShadow<(mobile ? .65 : .37)||(!moved&&seconds-lastShadow<1.0))return;
      const focus=eye.clone();focus.y-=7;
      camera.position.copy(focus).addScaledVector(sun,130);camera.lookAt(focus);camera.updateMatrixWorld();
      // Snap the orthographic light grid to world space. A small camera
      // translation must not resample every needle when the shadow updates.
      const cell=(camera.right-camera.left)/size,view=camera.matrixWorldInverse.elements;
      camera.translateX(view[12]-Math.round(view[12]/cell)*cell);
      camera.translateY(view[13]-Math.round(view[13]/cell)*cell);
      camera.updateMatrixWorld();
      shadows.regionalCanopyTransform.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      const previousTarget=renderer.getRenderTarget(),clear=renderer.autoClear;
      try{
        for(const batch of regionalBatches)batch.shadow(shadowScene,true);
        renderer.setRenderTarget(target);renderer.autoClear=true;renderer.render(shadowScene,camera);
      }finally{
        for(const batch of regionalBatches)batch.shadow(shadowScene,false);
        renderer.setRenderTarget(previousTarget);renderer.autoClear=clear;
      }
      shadowEye.copy(eye);lastShadow=seconds;shadows.regionalCanopyShadowOn.value=1;counters.shadowDraws++;
    }
    function update(position,seconds,view=position,camera=null){
      const opening=firstView;firstView=false;
      detailCamera=camera;
      if(stopped||!Number.isFinite(position?.y))return;
      eye.copy(position);detailEye.copy(view||position);common.clock.value=seconds;
      if(veteranRoot)veteranSprite?.prime(Math.hypot(eye.x-veteranRoot.tree.x,eye.z-veteranRoot.tree.z));
      if(veteranRiparian){
        veteranRiparian.update(detailEye,eye,seconds);
        if(!counters.veteran)counters.veteran=veteranRiparian.stats();
      }
      if(offset<trees.length)buildIndex();
      const now=performance.now();
      if(!counters.ready){if(!pendingAssets&&now>=assetRetry)assets();return;}
      if(offset<trees.length)return;
      if(seconds<lastCheck){
        lastCheck=lastBuild=lastShadow=-Infinity;dirty=true;
        for(const cell of cells.values())for(const t of cell.rows)if(t.solidAfter!=null){t.solidAfter=seconds+.48;t.armed=false;}
      }
      if(opening||(seconds-lastCheck>=(mobile?.07:.055)&&(dirty||previous.distanceToSquared(eye)>3||
          lastDetailEye.distanceToSquared(detailEye)>.36||seconds-lastBuild>1.25))){
        refresh(now,seconds,opening);lastCheck=seconds;
      }
      // Spread resource destruction across frames, outside departure work.
      if(!opening&&now>=nextChunkRetirement){
        regionalBatches.some(batch=>batch.retireIdleChunk?.(now));
        nextChunkRetirement=now+150;
      }
      shadowPass(seconds);
    }
    // Use only already loaded trees. Never hold departure for a scenery pack.
    // The sun has a separate scene and target, even for the same crown.
    function primeCrownPrograms(viewCamera,programs){
      if(stopped||!counters.ready||maine||mobile)return;
      const variants=new Map();
      for(const g of groups){
        if(!g?.mesh)continue;
        const defines=g.mesh.material.defines;
        if(defines.REGIONAL_SPECIMEN)variants.set(JSON.stringify(defines),g);
      }
      if(!variants.size)return;
      function prepare(object,view,lighting){
        renderer.compile(object,view,lighting);
        programs.add(renderer.properties.get(object.material).currentProgram);
      }
      for(const g of variants.values())prepare(g.mesh,viewCamera,scene);
      try{
        renderer.setRenderTarget(target);
        for(const g of variants.values())prepare(g.caster,camera,shadowScene);
      }finally{renderer.setRenderTarget(null);}
    }
    // The crossing from open water at Kineo first encounters these programs
    // in quick succession. Compile one real material/pass per idle opportunity
    // and let KHR_parallel_shader_compile report when the driver has finished.
    function warmApproachPrograms(viewCamera){
      if(!maine||mobile||stopped||!counters.ready||counters.nearWarmup||
         !window.requestIdleCallback||!renderer.extensions?.has('KHR_parallel_shader_compile'))return;
      const fallback=groups.find(g=>g?.mesh?.material.defines.MAINE_CROWN&&Object.keys(g.mesh.material.defines).length===1);
      if(!fallback)return;
      const passes=[[fallback.mesh,scene,viewCamera,null],[fallback.mesh,scene,viewCamera,target],[fallback.caster,shadowScene,camera,target]];
      const limb=world.habitat?.branchShaderMesh?.();
      if(limb)passes.push([limb,scene,viewCamera,null]);
      const done=new Set();
      scene.traverse(o=>{
        const mat=o.material;
        if(!o.isInstancedMesh||mat?.userData.canopyRoot!=='instanceMatrix[3].xyz'||done.has(mat))return;
        // Surveyed spruce receives an instance color when its first tree is promoted.
        if(o.geometry.hasAttribute('nearBand')&&!o.instanceColor)o.setColorAt(0,new T.Color());
        done.add(mat);passes.push([o,scene,viewCamera,null]);
      });
      const progress=counters.nearWarmup={submitted:0,ready:0,total:passes.length};
      let pending=null;
      const schedule=()=>{if(!stopped)warmIdle=window.requestIdleCallback(next);};
      function next(deadline){
        warmIdle=null;
        if(stopped||renderer.getContext().isContextLost())return;
        if(deadline.timeRemaining()<4){schedule();return;}
        try{
          if(pending){
            if(pending.isReady()){
              pending.getUniforms();progress.ready++;pending=null;
            }
          }else{
            const [object,lighting,view,output]=passes[progress.submitted];
            const prior=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
            try{
              if(prior!==output)renderer.setRenderTarget(output);
              renderer.compile(object,view,lighting);
              pending=renderer.properties.get(object.material).currentProgram;
              progress.submitted++;
            }finally{if(prior!==output)renderer.setRenderTarget(prior,face,mip);}
          }
        }catch(error){progress.error=String(error?.message||error);return;}
        if(pending||progress.submitted<passes.length)schedule();
      }
      warmTimer=setTimeout(()=>{warmTimer=null;schedule();},1800);
    }
    function dispose(){
      if(warmTimer!==null)clearTimeout(warmTimer);
      if(warmIdle!==null)window.cancelIdleCallback?.(warmIdle);
      stopped=true;if(idleIndex!=null)window.cancelIdleCallback?.(idleIndex);ab.abort();maskEnabled.value=shadows.regionalCanopyShadowOn.value=0;
      for(const [mat,hooks] of patched){mat.onBeforeCompile=hooks.old;mat.customProgramCacheKey=hooks.oldKey;mat.needsUpdate=true;}
      for(const batch of regionalBatches)batch.dispose();
      fineShoots?.dispose();veteranSprite?.dispose();veteranRiparian?.dispose();
      for(const resource of owned)resource.dispose();
      patched.clear();photos.clear();index.clear();cells.clear();obstacles.clear();measurements.clear();lodState.clear();scene.remove(foliageGroup);
      foliageGroup.clear();shadowScene.clear();
      mask.dispose();envelope.dispose();target.depthTexture.dispose();target.dispose();
      if(scene.userData.regionalCanopyShadow===shadowAPI)delete scene.userData.regionalCanopyShadow;
    }
    installTags();indexDuringLoad();
    const ready=assets();
    function hasOriginalCell(ix,iz){
      // Outer silhouettes wait until coverage is known, including independent lidar cells.
      return offset<trees.length||inSurvey(surveyRegion,ix,iz)||originalTrees(ix,iz,0,true);
    }
    // The canyon keeps its own desert stand-ins until they are looked at.
    return {drawsStands:world.region!=='canyon',ready,prepareDeparture,primeCrownPrograms,warmApproachPrograms,getCanopyNeighbors:getNearby,trunks,hasOriginalCell,isSurveyCell:(ix,iz)=>inSurvey(surveyRegion,ix,iz),clearance,update,dispose,maskMaterial,invalidateShadows:()=>{lastShadow=-Infinity;},stats:()=>({...counters,lod:[...counters.lod],species:{...counters.species},sitkaForms:{...counters.sitkaForms},regionalSheets:[...counters.regionalSheets],regionalForms:Object.fromEntries(Object.entries(counters.regionalForms).map(([k,v])=>[k,[...v]]))})};
  };
})();
