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
  const material=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{...params,scanTint:{value:scan.tint}},
    vertexShader:`varying vec3 wp,wn;
      void main(){wp=(modelMatrix*vec4(position,1.)).xyz;wn=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader:window.aerieApproachSurface.common+window.aerieSceneryRelief.fieldSource+`uniform vec3 landscapeSky,landscapeSun,landscapeBeam,scanTint;
      varying vec3 wp,wn;
      void main(){
        vec3 n=normalize(wn);
        vec3 sampleColor=rockGrain(wp,n);
        vec3 regional=mix(vec3(dot(sampleColor,vec3(.25,.61,.14))),sampleColor,.75);
        vec3 rock=pow(max(regional,vec3(.001)),vec3(2.2))*scanTint;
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
        gl_FragColor=vec4(standGroundLight(rock*light+reflected,wp),1.);
`:'gl_FragColor=vec4(standGroundLight(rock*light,wp),1.);'}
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
    g.setIndex(indices);g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
    const mesh=new T.Mesh(g,material);mesh.name=p.label+' · scanned stone';mesh.position.copy(slot.position);mesh.rotation.copy(slot.rotation);group.add(mesh);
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
