// Fit a photogrammetric rock to each free-standing native perch. Keep both feet on
// the original level seat, then use the fitted surface for nearby flight clearance.
window.makeApproachLedges=function(T,world,group,outcrops,params,touch){
  const scan=outcrops?.perchSpecimen?.();if(!scan)return null;
  const field=scan.surface;
  let ux=0,uz=0,best=-Infinity;
  for(let j=-3;j<=3;j++)for(let i=-3;i<=3;i++){
    const x=i*field.halfX*.16,z=j*field.halfZ*.16,h=field.topAt(x,z);
    const sx=field.topAt(x+.025,z)-field.topAt(x-.025,z),sz=field.topAt(x,z+.025)-field.topAt(x,z-.025);
    const score=h-.6*Math.hypot(sx,sz)-.12*Math.hypot(x,z);
    if(Number.isFinite(score)&&score>best){best=score;ux=x;uz=z;}
  }
  const crest=field.topAt(ux,uz);if(!Number.isFinite(crest))return null;
  // In the canyon a ledge is the same sandstone as the bench round it: bedded,
  // lit as the ground is lit and shaded with the wall's shadow map.
  const walled=world.region==='canyon'&&!!world.rockLight;
  const material=new T.ShaderMaterial({side:T.DoubleSide,stencilWrite:true,stencilRef:1,stencilZPass:T.ReplaceStencilOp,uniforms:{...params,scanTint:{value:scan.tint},...(walled?{rockHorizon:world.rockLight}:{})},
    vertexShader:`varying vec3 wp,wn;attribute float seatHeight;varying float seatLift;
      void main(){seatLift=seatHeight;wp=(modelMatrix*vec4(position,1.)).xyz;wn=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader:window.aerieApproachSurface.common+window.aerieSceneryRelief.fieldSource+(world.region==='lofoten'?window.aerieGneiss:'')+(walled?'uniform sampler2D rockHorizon;':'')+`uniform vec3 landscapeSky,landscapeSun,landscapeBeam,scanTint;
      varying vec3 wp,wn;varying float seatLift;
      float tuftHash(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
      // A boulder stands in its own contact shade, and where plants grow,
      // ragged blades of the sward stand in front of its foot.
      vec3 seatStone(vec3 lit,vec3 stone,vec3 n){
        lit*=mix(${world.region==='lofoten'?'.55,1.,smoothstep(.0,.45':'.20,1.,smoothstep(.0,.70'},seatLift));
        ${['canyon','yellowstone','acadia'].includes(world.region)?'':`
        // Below the turf skin only the turf shows, not a flat shelf of stone.
        if(seatLift<-.02)discard;
        vec2 along=normalize(vec2(-n.z,n.x)+vec2(1.e-4,0.));
        float u=dot(wp.xz,along)*13.+seatLift*2.1*sin(dot(wp.xz,along)*4.1),id=floor(u);
        float tall=.06+.34*tuftHash(id)*tuftHash(id+17.);
        float width=.55*(1.-clamp(seatLift/tall,0.,1.));
        float leaf=(1.-smoothstep(width*.5,width*.5+fwidth(u),abs(fract(u)-.5)))*step(seatLift,tall);
        float under=1.-smoothstep(.02,.09,seatLift);
        // Lit like the stone it stands against, so the foot can never glow.
        vec3 sward=stone*mix(vec3(.10,.19,.04),vec3(.42,.46,.14),tuftHash(id+5.)*clamp(seatLift/tall+.25,0.,1.));
        lit=mix(lit,sward,max(leaf,under*.85));`}
        return lit;
      }
      void main(){
        vec3 n=normalize(wn);
        vec3 sampleColor=rockGrain(wp,n);
        vec3 regional=mix(vec3(dot(sampleColor,vec3(.25,.61,.14))),sampleColor,.75);
        vec3 rock=pow(max(regional,vec3(.001)),vec3(2.2))*scanTint;
        ${world.region==='lofoten'?`rock=aerieGneissSkin(rock,wp,n.y,${(world.waterLevel||0).toFixed(2)});`:''}
        ${walled?`
        // Thin cross beds of salmon and buff, dipping as on the slickrock.
        float bed=(wp.y+.16*wp.x-.09*wp.z+.07*sin(wp.x*1.7+sin(wp.z*2.3))+.05*sin(wp.z*3.1))/.17;
        float breadth=fwidth(bed),row=floor(bed);
        float tone=mix(tuftHash(row),tuftHash(row+1.),smoothstep(1.-clamp(breadth,.02,1.),1.,fract(bed)));
        tone=mix(tone,.5,smoothstep(.45,1.1,breadth));
        float grain=dot(sampleColor,vec3(.25,.61,.14));
        vec3 sandstone=mix(vec3(.300,.118,.058),vec3(.500,.285,.155),tone)*clamp(.45+1.25*grain,.70,1.25);
        float inc=max(0.,dot(n,landscapeSun));
        float open=smoothstep(-.25,.55,seatLift);
        vec2 toSun=landscapeSun.xz/max(.05,length(landscapeSun.xz));
        float facingBack=.5-.5*dot(n.xz,toSun);
        float lit=mix(1.,texture2D(rockHorizon,clamp(vec2(wp.x,-wp.z)/6400.+.5,0.,1.)).b,
                      1.-smoothstep(2960.,3195.,max(abs(wp.x),abs(wp.z))));
        vec3 beam=vec3(1.,.62,.41)*.56*inc/(1.+.20*inc)*lit;
        vec3 ambient=(vec3(.43,.43,.57)*(.60+.40*n.y)+
                     vec3(.40,.215,.130)*(.28+.72*facingBack)*clamp(.22+.80*(1.-n.y),0.,1.1))*(.55+.45*open);
        vec3 shown=pow(sandstone,vec3(1./2.2))*pow(ambient+beam,vec3(1./2.2));
        shown*=mix(.55,1.,smoothstep(-.05,.45,seatLift));
        float far=distance(cameraPosition,wp);
        shown=mix(shown,vec3(.69,.63,.63),1.-exp(-far*.00006));
        gl_FragColor=vec4(standGroundLight(shown,wp),1.);
        return;`:''}
        vec3 light=landscapeSky*(.48+.44*max(0.,n.y))+landscapeBeam*(.08+.92*max(0.,dot(n,landscapeSun)));
        ${world.region==='acadia'?`
        // The fitted perch is a freestanding extension of the ledge.
        // Its source tint already includes the nighttime exposure.
        // Restore the skylight on top and a weaker return from the sea.
        vec3 viewDir=normalize(cameraPosition-wp);
        vec3 shelf=normalize(vec3(n.x,.28+abs(n.y),n.z));
        float lift=clamp(.47+.53*n.y,0.,1.);
        float slip=smoothstep(.06,.89,1.-abs(dot(shelf,viewDir)));
        float facing=clamp(.14+.86*dot(shelf,landscapeSun),0.,1.);
        float vein=clamp((dot(regional,vec3(.24,.61,.15))-.34)*1.7,-.36,.65);
        vec3 mineral=vec3(.026,.053,.091)*(.41+.59*lift)*(.71+.66*facing);
        vec3 skyReturn=vec3(.013,.043,.059)*slip*(.24+.76*lift);
        vec3 reflected=(mineral+skyReturn)*(.84+vein);
        gl_FragColor=vec4(standGroundLight(seatStone(rock*light+reflected,rock*light,n),wp),1.);
`:world.region==='lofoten'?`
        vec3 lit=aerieGneissLit(rock*light,dot(n,landscapeSun));
        gl_FragColor=vec4(standGroundLight(seatStone(lit,lit,n),wp),1.);`:'gl_FragColor=vec4(standGroundLight(seatStone(rock*light,rock*light,n),wp),1.);'}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  const pairs=new Map(),smooth=T.MathUtils.smoothstep;
  let enabled=true;
  function build(slot,p){
    const r=p.radius,source=slot.geometry,old=source.getAttribute('position'),ix=source.index.array;
    const pos=[],indices=[],surfaces=source.userData.topSurfaces;
    // Retain the surveyed supporting envelope. A resampled scan adds irregular
    // relief on the rim while the central talon pad stays level.
    function undulation(u,v){
      const a=ux+u*field.halfX/(r*1.37),b=uz+v*field.halfZ/(r*1.25);
      const H=(x,z)=>field.topAt(x,z);
      const h=H(a,b),wr=smooth(Math.hypot(u,v),.35,.86);
      if(!Number.isFinite(h))return 0;
      const around=[H(a+.055,b),H(a-.055,b),H(a,b+.055),H(a,b-.055)].filter(Number.isFinite);
      const mean=around.length?around.reduce((x,y)=>x+y,0)/around.length:h;
      return wr*Math.max(-.16,Math.min(.12,r*(1.22*(h-mean)+.13*(h-crest))));
    }
    function height(u,v){
      let top=-Infinity;
      for(const t of surfaces){
        const x=u-t[0],z=v-t[1],a=x*t[2]+z*t[3],b=x*t[4]+z*t[5];
        if(a>=-.00001&&b>=-.00001&&a+b<=1.00001)top=Math.max(top,t[6]+a*t[7]+b*t[8]);
      }
      return Number.isFinite(top)?top+undulation(u,v):-Infinity;
    }
    const divisions=touch?4:6;
    for(let f=0;f<ix.length;f+=3){
      const A=ix[f],B=ix[f+1],C=ix[f+2],rows=[];
      for(let i=0;i<=divisions;i++){
        const row=[];for(let j=0;j<=divisions-i;j++){
          const a=i/divisions,b=j/divisions,c=1-a-b;
          const x=c*old.getX(A)+a*old.getX(B)+b*old.getX(C),y=c*old.getY(A)+a*old.getY(B)+b*old.getY(C),z=c*old.getZ(A)+a*old.getZ(B)+b*old.getZ(C);
          row.push(pos.length/3);pos.push(x,y+undulation(x,z),z);
        }
        rows.push(row);
      }
      for(let i=0;i<divisions;i++)for(let j=0;j<divisions-i;j++){
        indices.push(rows[i][j],rows[i+1][j],rows[i][j+1]);
        if(j<divisions-i-1)indices.push(rows[i][j+1],rows[i+1][j],rows[i+1][j+1]);
      }
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    {
      const lift=new Float32Array(pos.length/3),c=Math.cos(slot.rotation.y),s=Math.sin(slot.rotation.y);
      for(let i=0;i<lift.length;i++){
        const x=pos[3*i],z=pos[3*i+2];
        // The meadow layer lies about .4 m over the surveyed ground.
        lift[i]=slot.position.y+pos[3*i+1]-.40-world.habitat.surface(slot.position.x+x*c+z*s,slot.position.z-x*s+z*c);
      }
      g.setAttribute('seatHeight',new T.BufferAttribute(lift,1));
    }
    g.setIndex(indices);g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
    const mesh=new T.Mesh(g,material);mesh.renderOrder=1;mesh.name=p.label+' · scanned stone';mesh.position.copy(slot.position);mesh.rotation.copy(slot.rotation);group.add(mesh);
    const body={id:p.id,mesh,height,slot,mask:slot.layers.mask};slot.userData.approachContact=body;return body;
  }
  function release(pair){
    pair.slot.layers.mask=pair.mask;
    if(pair.slot.userData.approachContact===pair)delete pair.slot.userData.approachContact;
    group.remove(pair.mesh);pair.mesh.geometry.dispose();
  }
  function visibility(pair,on){pair.mesh.visible=on;if(on)pair.slot.layers.disable(0);else pair.slot.layers.mask=pair.mask;}
  function update(){
    for(const slot of world.habitat.exposureSlots()){
      const p=slot.userData.site,old=pairs.get(slot);
      if(old&&old.id!==p?.id){release(old);pairs.delete(slot);}
      if(!slot.visible||p?.type!=='rock'||p.existingSurface||!p.radius)continue;
      if(!pairs.has(slot)){const pair=build(slot,p);pairs.set(slot,pair);visibility(pair,enabled);}
    }
  }
  return {update,setVisible(on){enabled=on;for(const pair of pairs.values())visibility(pair,on);},
    get count(){return pairs.size;},dispose(){for(const pair of pairs.values())release(pair);pairs.clear();material.dispose();}};
};
