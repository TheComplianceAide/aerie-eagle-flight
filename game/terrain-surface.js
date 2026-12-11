// Local secondary terrain. The survey fixes the macro slope; scanned material
// profiles supply the smaller shapes between its samples. Use the same mesh for
// rendering and flight clearance. All coordinates are east/up/south metres.
(() => {
  const profiles = {
    // bare rock, meadow, loose deposit, forest floor; followed by local rock
    // colour, meadow colour and vertical relief of the most exposed stone.
    alaska:        [[0,4,3,7],[.39,.43,.43],[.27,.36,.22],3.0],
    canyon:        [[10,11,5,11],[.60,.36,.23],[.47,.37,.24],2.2],
    swiss:         [[0,2,3,7],[.54,.55,.53],[.37,.45,.26],2.8],
    acadia:        [[0,4,9,7],[.56,.48,.45],[.37,.40,.22],1.6],
    winnipesaukee: [[0,4,9,7],[.51,.51,.49],[.37,.41,.22],1.8],
    yosemite:      [[0,6,3,7],[.57,.56,.52],[.47,.44,.25],2.8],
    crater:        [[1,4,5,7],[.44,.37,.34],[.32,.36,.23],3.1],
    lofoten:       [[0,2,3,7],[.46,.45,.43],[.38,.43,.25],3.2],
    labrador:      [[0,4,9,7],[.43,.45,.43],[.29,.36,.23],2.2],
    yellowstone:   [[1,6,3,7],[.49,.46,.42],[.45,.44,.28],1.6],
    dixville:      [[0,4,9,7],[.43,.44,.43],[.41,.38,.23],2.5],
    moosehead:     [[0,4,9,7],[.41,.44,.44],[.33,.39,.24],2.1],
    surry:         [[0,6,9,7],[.43,.44,.45],[.38,.42,.24],1.7]
  };
  const clamp = x => Math.max(0, Math.min(1,x));
  function ramp(a,b,x) {const v=clamp((x-a)/(b-a));return v*v*(3-2*v);}
  // One common source for JS displacement and its matching GLSL projection.
  const widths = [52,65,68,18,18,23,3.4,3.2,20,2.2,10,5];
  const means = [.33,.23,.28,.36,.32,.34,.35,.27,.38,.42,.60,.40];
  const span=48, intervals=24, spacing=span/intervals, count=intervals+1;
  const mirror = t => 1-Math.abs(2*(t*.5-Math.floor(t*.5))-1);
  const url = name => window.aerieAssetURL?.('flight-geology/'+name)||'flight-geology/'+name;

  window.installFlightTerrain = async function installFlightTerrain(T,scene,world) {
    const profile=profiles[world.region];
    if(!profile)return;
    const [tiles,rockColor,plantColor,amplitude]=profile;
    const used=[...new Set([...tiles,2])];
    const [maps,heights]=await Promise.all([
      Promise.all(used.map(async id=>{
        const t=await new T.TextureLoader().loadAsync(url('ground-'+String(id).padStart(2,'0')+'.webp'));
        t.flipY=false;t.wrapS=t.wrapT=T.MirroredRepeatWrapping;t.anisotropy=8;t.needsUpdate=true;return t;
      })),
      fetch(url('height.bin')).then(r=>{if(!r.ok)throw Error('Terrain heights '+r.status);return r.arrayBuffer();}).then(b=>new Uint8Array(b))
    ]);
    if(heights.length!==12*64*64){maps.forEach(t=>t.dispose());throw Error('Incomplete terrain profiles');}
    const texture=id=>maps[used.indexOf(id)];
    const surveyed=world.elevation||world.height;
    let fittedHeight=null,fitX=Infinity,fitZ=Infinity;
    const rockWall=world.region==='lofoten'?window.aerieRegionalLandforms.get('reinebringen'):null;
    function fitVisibleWall(point){
      if(!rockWall||Math.max(Math.abs(point.x-fitX),Math.abs(point.z-fitZ))<125)return;
      fitX=point.x;fitZ=point.z;
      const [l,t,r,b]=rockWall.rect;
      fittedHeight=point.x>l-200&&point.x<r+200&&point.z>t-200&&point.z<b+200?
        rockWall.surfacePatch(point.x,point.z,410,surveyed):null;
    }
    function ground(x,z){
      return fittedHeight&&rockWall.edge(x,z)>.97?(fittedHeight(x,z)??surveyed(x,z)):surveyed(x,z);
    }
    const landAt=window.aerieCanopyProfile(world).landAt;
    const [stone,grass,deposit,litter]=tiles;
    const level=world.waterLevel, region=world.region, sun=world.sunDirection||new T.Vector3(.35,.7,.55);
    const orientation=(Object.keys(profiles).indexOf(region)+1)*.754877666;
    const co=Math.cos(orientation),si=Math.sin(orientation);
    const group=new T.Group();group.name='Photographic ground relief';scene.add(group);
    const player=new T.Vector2(1e6,1e6);
    const shade=window.makeFlightGroundShade(T,world);
    const uniforms={shadowField:{value:shade.map},fieldCenter:{value:shade.center},rockMap:{value:texture(stone)},openMap:{value:texture(grass)},shoreMap:{value:texture(deposit)},litterMap:{value:texture(litter)},broadMap:{value:texture(2)},who:{value:player},sun:{value:sun},rockTone:{value:new T.Vector3(...rockColor)},
      grassTone:{value:new T.Vector3(...plantColor)},moon:{value:region==='acadia'?1:0},angle:{value:new T.Vector2(co,si)}};
    const [rockM,grassM,bankM,leafM]=tiles.map(i=>widths[i]);
    function texCoords(x,z) {return [co*x-si*z,si*x+co*z];}
    function sample(tile,u,v) {
      const i=tile*4096,a=mirror(u)*63,b=mirror(v)*63;
      const x=Math.min(62,Math.floor(a)),y=Math.min(62,Math.floor(b)),ix=a-x,iy=b-y,p=i+64*y+x;
      return ((heights[p]*(1-ix)+heights[p+1]*ix)*(1-iy)+(heights[p+64]*(1-ix)+heights[p+65]*ix)*iy)/255;
    }
    function relief(wx,wz,stoneW,shoreW,wood,h) {
      const x=wx/rockM+.31,z=wz/rockM+.57;
      const coarse=sample(stone,x,z), crossing=sample(stone,(.68*wx+.73*wz)/(rockM*1.43)+.71,(-.73*wx+.68*wz)/(rockM*1.43)+.16);
      const bed=(.72*coarse+.28*crossing);
      const gravel=sample(deposit,wx/bankM+.21,wz/bankM+.63);
      const meadow=sample(grass,wx/grassM+.39,wz/grassM+.12);
      const floor=sample(litter,wx/leafM+.61,wz/leafM+.27);
      const base=(1-wood)*(.11+.26*meadow)+wood*(.07+.14*floor);
      const deposits=.10+gravel*.47+bed*.14;
      return (base*(1-shoreW)+deposits*shoreW)*(1-stoneW)+stoneW*(.12+amplitude*bed**1.6)*h;
    }
    const material=new T.ShaderMaterial({
      // This is a blended veneer. Keep the opaque survey and solid rocks in the depth buffer.
      uniforms,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
      vertexShader:`attribute vec4 landMask;attribute vec2 exposure;varying vec3 wp,smoothN;varying vec4 mask;varying vec2 lightInfo;
        void main(){wp=position;smoothN=normal;mask=landMask;lightInfo=exposure;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader:`uniform sampler2D shadowField,rockMap,openMap,shoreMap,litterMap,broadMap;uniform vec2 fieldCenter;uniform vec3 sun,rockTone,grassTone;uniform vec2 who,angle;uniform float moon;
      varying vec3 wp,smoothN;varying vec4 mask;varying vec2 lightInfo;
      float lum(vec3 v){return dot(v,vec3(.27,.57,.16));}
      vec3 dyed(vec4 photo,vec3 tint,float mean,float nativeColor){
        float y=lum(photo.rgb);vec3 pigment=photo.rgb/max(.065,y);
        return tint*clamp(y/mean,.27,1.92)*mix(vec3(1.),clamp(pigment,.64,1.40),nativeColor);
      }
      void main(){
        float distanceToEagle=distance(wp.xz,who);float alpha=mask.w*(1.-smoothstep(105.,153.,distanceToEagle));
        // Keep appearance separate from the height and contact mask.
        ${world.landscape?'alpha=min(1.,alpha*(1.+.397*mask.x));':''}
        if(alpha<.012)discard;
        vec2 field=vec2(dot(wp.xz,vec2(angle.x,-angle.y)),dot(wp.xz,vec2(angle.y,angle.x)));
        vec2 stoneUV=field/${rockM.toFixed(2)}+vec2(.31,.57);
        vec4 primary=texture2D(rockMap,stoneUV);
        vec2 second=vec2(dot(field,vec2(.68,.73)),dot(field,vec2(-.73,.68)))/${(rockM*1.43).toFixed(2)}+vec2(.71,.16);
        vec4 rock=mix(primary,texture2D(rockMap,second),.28);
        vec4 pasture=texture2D(broadMap,field/57.0+vec2(.092,.739));
        vec4 meadow=texture2D(openMap,(field+vec2(1.6*sin(field.y*.11),.9*sin(field.x*.14)))/${grassM.toFixed(2)}+vec2(.39,.12));
        vec2 fineField=field+vec2(1.7*sin(field.y*.10)+.8*sin(field.x*.18),1.4*sin(field.x*.13+.71));
        vec4 gravel=texture2D(shoreMap,fineField/${bankM.toFixed(2)}+vec2(.21,.63));
        vec4 forest=texture2D(litterMap,fineField/${leafM.toFixed(2)}+vec2(.61,.27));
        meadow.rgb*=mix(.65,1.72,smoothstep(.085,.51,lum(pasture.rgb)));
        vec3 sandTone=mix(rockTone,vec3(.44,.39,.32),${region==='surry'?'0.04':'.32'});
        vec3 base=mix(dyed(meadow,grassTone,${means[grass]},.52),dyed(forest,mix(grassTone,vec3(.30,.255,.20),.70),${means[litter]},.47),mask.z);
        base=mix(base,dyed(gravel,sandTone,${means[deposit]},.35),mask.y);
        base=mix(base,dyed(rock,rockTone,${means[stone]},.38),mask.x);
        // A centred slope across a fixed patch of the scanned surface.
        // Sampling in metres keeps the light off the pixel grid in a bank.
        vec2 du=vec2(.006,0.);
        vec2 slope=vec2(texture2D(rockMap,stoneUV+du).a-texture2D(rockMap,stoneUV-du).a,
                        texture2D(rockMap,stoneUV+du.yx).a-texture2D(rockMap,stoneUV-du.yx).a);
        vec2 slopeXZ=vec2(dot(slope,angle),dot(slope,vec2(-angle.y,angle.x)));
        float fade=1.-smoothstep(.18,1.1,length(fwidth(field)));
        vec3 n=normalize(smoothN-vec3(slopeXZ.x,0.,slopeXZ.y)*mask.x*fade*1.18);
        float direct=max(0.,dot(n,sun)),sky=.52+.40*max(0.,n.y);

        vec3 shade=vec3(.54,.64,.77)*sky+vec3(1.40,1.11,.79)*direct*1.10*lightInfo.x;
        float pocket=smoothstep(.10,.68,rock.a);
        vec4 fleck=texture2D(rockMap,second*5.7+vec2(.51,.23));
        float strata=clamp(.23+.77*lum(fleck.rgb)/${means[stone]},.56,1.58);
        shade*=mix(1.,(.66+.40*pocket)*strata,mask.x)*lightInfo.y;
        ${region==='lofoten'?'shade*=vec3(.65,.69,.78);':''}
        float localLight=texture2D(shadowField,(wp.xz-fieldCenter)/512.+.5).r;
        if(moon>.5)shade=(vec3(.17,.23,.30)*sky+vec3(.24,.32,.40)*direct*lightInfo.x)*lightInfo.y;
        shade*=mix(vec3(.49,.60,.71),vec3(1.),localLight);
        shade*=1.-.19*mask.x*(1.-smoothstep(.03,.34,sun.y));
        gl_FragColor=vec4(clamp(base*shade,0.,1.),alpha);
      }`
    });
    const grid=new Map();
    let forms;
    function site(x,z) {
      const y=ground(x,z),land=landAt(x,z),shore=Number.isFinite(level)?y-level:1e5;
      const dx=(ground(x+4,z)-ground(x-4,z))*.125,dz=(ground(x,z+4)-ground(x,z-4))*.125,slope=Math.hypot(dx,dz);
      let armor=false;
      if(region==='surry'){
        const east=x+1070,south=z+2635,along=.9969*east+.07865*south,across=-.07865*east+.9969*south;
        armor=along>22&&along<515&&Math.abs(across)>10&&Math.abs(across)<41;
        if(along>0&&along<546&&Math.abs(across)<8)return [0,0,0,0,1,1];
      }
      const protectedGround=land===7||land===4||land===5||world.openRoadAt?.(x,z,1)||world.blocksLooseStone?.(x,z);
      const building=world.buildings?.clearance?.(x,z);
      const outcrop=world.landscape?.outcrops?.clearance(x,z)??-Infinity;
      const water=world.channelWater?.(x,z);
      const surveyY=rockWall?surveyed(x,z):y;
      if(!Number.isFinite(y)||(!armor&&protectedGround)||Number.isFinite(building)&&building>y+.5||
         Number.isFinite(water)&&water>y-.24||shore<.40||world.habitat?.wet(x,z,surveyY))return [0,0,0,0,1,1];
      const shoreW=(1-ramp(3.5,20,shore))*(1-ramp(.5,1.,slope));
      const bareSummit=region==='winnipesaukee'&&Math.hypot(x-991,z-7483)<130 ||region==='dixville'&&Math.hypot(x-22,z-340)<75;
      const exposed=armor?.07:Math.max(land===6||bareSummit?.78:0,ramp(.18,.86,slope));
      const rock=armor?0:clamp(exposed+(land===6?.16:0)+(region==='acadia'?.58*shoreW:0));
      const wood=land===1?1:land===2?.39:.04;
      let visible=(armor?.84:(.50+.35*rock+.31*shoreW))*(1-ramp(1.7,2.9,slope));
      if(region==='yellowstone'&&world.yellowstone?.survey){
        const v=world.yellowstone.survey.landmarks;
        if(['prismatic','excelsior','sapphire','morning','faithful','castle','hill'].some(k=>v[k]&&Math.hypot(x-v[k][0],z-v[k][1])<(k==='prismatic'?150:k==='excelsior'?66:50)))visible=0;
      }
      if(land===9&&!armor)visible*=.62;
      // The fixed surveyed surface supplies the regional color below this local relief.
      if(world.landscape)visible*=.78;
      if(outcrop>y+.18)visible=0;
      const len=Math.max(.05,Math.hypot(sun.x,sun.z)),sx=sun.x/len,sz=sun.z/len;
      let horizon=0;for(const d of [28,100,240])horizon=Math.max(horizon,(ground(x+sx*d,z+sz*d)-y)/d);
      const direct=ramp(-.13,.14,sun.y/len-horizon);
      return [rock,armor?1:shoreW,wood,visible,direct,1-.23*wood];
    }
    const indices=new Uint16Array(intervals*intervals*6);
    for(let z=0,n=0;z<intervals;z++)for(let x=0;x<intervals;x++){
      const a=z*count+x;indices.set([a,a+count,a+1,a+1,a+count,a+count+1],n);n+=6;
    }
    const key=(a,b)=>a+','+b;
    function makeTile(tx,tz) {
      const ox=tx*span,oz=tz*span, masks=[];
      for(let j=0;j<=6;j++)for(let i=0;i<=6;i++)masks.push(site(ox+i*8,oz+j*8));
      if(!masks.some(v=>v[3]>.03))return {mesh:null};
      const verts=count*count,pos=new Float32Array(verts*3),mask=new Float32Array(verts*4),illum=new Float32Array(verts*2);
      for(let j=0;j<count;j++)for(let i=0;i<count;i++){
        const idx=j*count+i,x=ox+i*spacing,z=oz+j*spacing,ix=Math.min(5,i>>2),iz=Math.min(5,j>>2),fx=i*.25-ix,fz=j*.25-iz;
        const a=iz*7+ix,m=masks[a],n=masks[a+1],o=masks[a+7],p=masks[a+8],v=[];
        for(let k=0;k<6;k++)v[k]=(m[k]*(1-fx)+n[k]*fx)*(1-fz)+(o[k]*(1-fx)+p[k]*fx)*fz;
        const [u,w]=texCoords(x,z), detail=relief(u,w,v[0],v[1],v[2],1);
        const baseline=ground(x,z);
        pos.set([x,baseline+.022+detail*ramp(.04,.48,v[3]),z],idx*3);
        mask.set(v.slice(0,4),idx*4);illum.set(v.slice(4),idx*2);
      }
      const g=new T.BufferGeometry();g.setIndex(new T.BufferAttribute(indices,1));
      g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('landMask',new T.BufferAttribute(mask,4));g.setAttribute('exposure',new T.BufferAttribute(illum,2));
      g.computeVertexNormals();g.computeBoundingSphere();const mesh=new T.Mesh(g,material);mesh.name='Ground relief '+tx+' '+tz;mesh.renderOrder=1;
      group.add(mesh);return {mesh,pos,mask};
    }
    let lx=Infinity,lz=Infinity;
    function update(point,time=0) {
      forms?.time(time);
      player.set(point.x,point.z);fitVisibleWall(point);
      const cx=Math.floor(point.x/span),cz=Math.floor(point.z/span);
      if(cx===lx&&cz===lz)return;
      lx=cx;lz=cz;
      for(const [k,v] of grid){if(Math.abs(v.x-cx)>4||Math.abs(v.z-cz)>4){if(v.mesh){group.remove(v.mesh);v.mesh.geometry.dispose();}grid.delete(k);}}
      for(let b=cz-4;b<=cz+4;b++)for(let a=cx-4;a<=cx+4;a++){
        const k=key(a,b);if(!grid.has(k))grid.set(k,Object.assign(makeTile(a,b),{x:a,z:b}));
      }
      if(forms){forms.rebuild(cx,cz);shade.update(cx,cz,forms.stones);}
    }
    function bedAt(x,z) {
      const a=Math.floor(x/span),b=Math.floor(z/span),tile=grid.get(key(a,b));
      if(!tile?.mesh)return -Infinity;
      const u=(x-a*span)/spacing,v=(z-b*span)/spacing,i=Math.min(intervals-1,Math.floor(u)),j=Math.min(intervals-1,Math.floor(v));
      const fx=u-i,fz=v-j,k=j*count+i;
      const tri=fx+fz<=1?[k,k+1,k+count,1-fx-fz,fx,fz]:[k+count+1,k+count,k+1,fx+fz-1,1-fx,1-fz];
      const val=(array,step,offset)=>array[tri[0]*step+offset]*tri[3]+array[tri[1]*step+offset]*tri[4]+array[tri[2]*step+offset]*tri[5];
      return val(tile.mask,4,3)>.25?val(tile.pos,3,1):-Infinity;
    }
    forms=await window.makeFlightLandforms(T,world,group,site,bedAt,player,rockColor,plantColor);
    function clearance(x,z){return Math.max(bedAt(x,z),forms.clearance(x,z));}
    return {update,clearance,group,stats:forms.stats,dispose(){forms.dispose();shade.dispose();for(const tile of grid.values())tile.mesh?.geometry.dispose();grid.clear();scene.remove(group);material.dispose();maps.forEach(t=>t.dispose());}};
  };
})();
