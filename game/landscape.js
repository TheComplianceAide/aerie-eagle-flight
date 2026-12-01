// A regional photograph and its measured grazing light cover the landscape.
(() => {
  const bounds = {
    acadia: [-4800,-4800,4800,4800], alaska: [-7200,-7200,7200,7200],
    canyon: [-3500,-3500,3500,3500], crater: [-7400,-7100,7500,7150],
    dixville: [-4400,-4400,4400,4400], labrador: [-4800,-4800,4800,4800],
    lofoten: [-6500,-6500,6500,6500], moosehead: [-9300,-8800,18200,12400],
    surry: [-9200,-6600,6600,9400], swiss: [-5000,-5000,5000,5000],
    winnipesaukee: [-17700,-10400,12200,8400], yellowstone: [-6200,-12200,6200,6300],
    yosemite: [-6100,-5900,6100,5900]
  };
  const approaches={
    acadia:[120,380,1350],canyon:[-360,-20,1425],crater:[-2910,1140,1675],
    dixville:[-230,125,1300],moosehead:[760,-260,1400],surry:[-400,-2240,1350],
    swiss:[360,120,1280],winnipesaukee:[1110,7060,1420],
    yellowstone:[-350,-260,1350],yosemite:[-3500,1280,1720]
  };

  window.prepareLandscapeRidges=async function(region) {
    if(!['lofoten','yosemite','crater'].includes(region))return null;
    const file='landscape/'+region+'-ridges.bin';
    const response=await fetch(window.aerieAssetURL?.(file)||file);
    if(!response.ok)throw Error('Ridge survey returned '+response.status+' for '+region);
    let buffer;
    if(typeof DecompressionStream==='function')buffer=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    else if(window.pako)buffer=window.pako.inflate(new Uint8Array(await response.arrayBuffer())).buffer;
    else throw Error('This browser cannot inflate the additional ridge survey.');
    const grid=new Int16Array(buffer);
    const size=1025,last=size-1;
    if(grid.length!==size*size)throw Error('Invalid ridge survey dimensions for '+region);
    for(let start=0;start<grid.length;start+=size){
      for(let i=start+1;i<start+size;i++)grid[i]+=grid[i-1];
    }
    // Samples share the near survey's exact endpoints and quarter-metre datum.
    // Charted shore and inset surveys keep their own more detailed elevation.
    return (x,z,half,native,water)=>{
      const fade=Math.min(1,Math.max(0,(half-Math.max(Math.abs(x),Math.abs(z)))/140),
        Number.isFinite(water)?Math.min(1,Math.max(0,(native-water-3)/15)):1);
      if(fade===0)return native;
      const col=(.5+x/(2*half))*last,row=(.5+z/(2*half))*last;
      const i=Math.min(last-1,Math.floor(col)),j=Math.min(last-1,Math.floor(row)),k=j*size+i;
      const a=col-i,b=row-j;
      const metres=.25*((1-b)*(grid[k]+a*(grid[k+1]-grid[k]))+
        b*(grid[k+size]+a*(grid[k+size+1]-grid[k+size])));
      return native+(metres-native)*fade*fade*(3-2*fade);
    };
  };

  const uniforms = `
    uniform sampler2D landscapeSheet;
    uniform vec4 landscapeBounds;
    uniform vec2 landscapeScale;
    uniform vec3 landscapeSky,landscapeBeam,landscapeAir;
    uniform vec3 landscapeStation;
    uniform vec4 landscapeInset,landscapeForest,landscapeMineral;
    uniform float landscapeLevel;
    vec2 landscapeUV(vec2 xz) {return (xz-landscapeBounds.xy)*landscapeBounds.zw;}
    vec4 landscapeSurvey(vec2 uv) {
      return texture2D(landscapeSheet,clamp(uv,.0005,.9995)*landscapeScale);
    }
    vec2 approachUV(vec2 xz){return .5+(xz-landscapeStation.xy)*landscapeStation.z;}
    float approachWeight(vec2 uv){vec2 edge=min(uv,1.-uv);return smoothstep(.0,.062,min(edge.x,edge.y));}
    vec4 approachPhoto(vec2 uv){return texture2D(landscapeSheet,landscapeInset.xy+clamp(uv,.001,.999)*landscapeInset.zw);}
    vec4 canopyObservation(vec2 xz){
      if(landscapeForest.z<=0.)return vec4(0.,0.,0.,1.);
      vec2 uv=clamp(landscapeUV(xz),.001,.999);
      vec4 h=texture2D(landscapeSheet,landscapeForest.xy+uv*landscapeForest.zw);
      if(landscapeStation.z>0.){
        vec2 local=approachUV(xz);float amount=approachWeight(local);
        if(amount>0.)h=mix(h,texture2D(landscapeSheet,landscapeForest.xy+
          (vec2(1.,0.)+clamp(local,.001,.999))*landscapeForest.zw),amount);
      }
      return h;
    }
  `;

  // Both projections return coordinates within the field photograph and the
  // source-camera depth in metres. Coordinates use the offline camera fits.
  const fieldCameras={
    lofoten:`vec3 fieldPosition(vec3 p){
      vec3 q=p-vec3(1347.75521,443.533,4966.44678);
      float depth=max(1.,length(q.xz)),a=atan(q.x,-q.z);
      float u=625.+366.15111*(mod(a-radians(17.647453)+3.14159265,6.28318531)-3.14159265);
      float v=115.977273-366.15111*q.y/depth-4.97965*sin(a)-1.64980*cos(a);
      return vec3((u-274.)/420.,(v-76.)/157.5,depth);
    }`,
    yosemite:`vec3 fieldPosition(vec3 p){
      vec3 q=p-vec3(-4628.,1338.978,1787.);
      float depth=dot(q,vec3(.987007,.144950,-.069329));
      vec2 xy=vec2(dot(q,vec3(.0761854,-.0422918,.996196)),dot(q,vec3(-.141467,.988535,.0527855)))/max(1.,depth);
      xy*=725.25389*(1.+.01541452*dot(xy,xy));
      return vec3((450.+xy.x)/900.,(253.125-xy.y-65.)/337.5,depth);
    }`
  };
  const fieldSample=`
    vec3 fieldStone(vec3 ground,vec3 p,vec3 daylight,float strength){
      vec3 position=fieldPosition(p);
      vec2 edge=min(position.xy,1.-position.xy);
      if(min(edge.x,edge.y)<=0.||position.z<=0.)return ground;
      vec2 uv=vec2(position.x,1.25+.375*position.y)*landscapeScale;
      vec4 capture=texture2D(landscapeSheet,uv);
      float d=(capture.a-.24)/.70;float metres=16000.*d*d;
      float tolerance=23.+.018*position.z;
      float visible=(1.-smoothstep(tolerance,2.8*tolerance,abs(metres-position.z)))*
        (1.-smoothstep(.94,.975,capture.a))*smoothstep(0.,.028,min(edge.x,edge.y));
      // Keep the flight's broad illumination across the source camera's
      // disocclusions. Only registered structure has full local contrast.
      vec3 broad=texture2D(landscapeSheet,uv,4.2).rgb;
      vec3 coarse=pow(max(broad,vec3(.001)),vec3(2.2))*daylight;
      vec3 luma=vec3(.24,.61,.15);
      float gain=clamp((dot(coarse,luma)+.018)/(dot(ground,luma)+.018),.84,1.17);
      vec3 fine=clamp((capture.rgb+.045)/(broad+.045),vec3(.57),vec3(1.61));
      return mix(ground,ground*gain*pow(fine,vec3(1.35)),visible*strength);
    }`;

  const surface = `
    float landscapeLuma(vec3 rgb) {return dot(rgb,vec3(.24,.61,.15));}
    vec3 landscapeCapture(vec2 p,float material) {
      // Mirror real photo intervals rather than restarting a stripe at the tile border.
      vec2 uv=.007+.986*(1.-abs(2.*fract(p*.5)-1.));
      return texture2D(landscapeSheet,landscapeScale*vec2((material+uv.x)*.25,1.+uv.y*.25)).rgb*2.-1.;
    }
    vec4 aerieMineralSample(vec2 uv) {
      vec2 tile=1.-abs(2.*fract(uv*.5)-1.);
      return texture2D(landscapeSheet,landscapeMineral.xy+(.004+.992*tile)*landscapeMineral.zw);
    }
    vec3 aerieSurfaceFractures(vec3 ground,vec3 p,vec3 n,vec3 sun,vec3 ray,float exposed,float d) {
      float side=smoothstep(.20,.80,abs(n.x)/(abs(n.x)+abs(n.z)+.001));
      vec2 v0=vec2(-p.x,p.y+.09*p.x),v1=vec2(p.z,p.y-.075*p.z);
      // The joints run up each face in world metres. A broad fracture pattern
      // meets a finer mineral surface as the eagle approaches the wall.
      vec2 view0=vec2(-ray.x,ray.y),view1=vec2(ray.z,ray.y);
      float drift=.105*(1.-smoothstep(110.,390.,d));
      vec2 a=v0/19.6+vec2(.39,.15),b=v1/22.4+vec2(.18,.57);
      vec4 major=mix(aerieMineralSample(a),aerieMineralSample(b),side);
      float h=2.*major.a-1.;
      vec4 cut=mix(aerieMineralSample(a+view0*(h-.5)*drift),aerieMineralSample(b+view1*(h-.5)*drift),side);
      vec2 shear=vec2(.11*p.y,-.04*(p.x+p.z));
      vec4 grain=mix(aerieMineralSample((v0+shear)/3.43),aerieMineralSample((v1+shear)/4.07),side);
      float fine=1.-smoothstep(140.,920.,d);
      vec2 normalXY=(cut.gb*2.-1.)*.76+(grain.gb*2.-1.)*.35*fine;
      vec3 tangent=normalize(mix(vec3(-1.,0.,0.),vec3(0.,0.,1.),side));
      vec3 resolved=normalize(n+tangent*normalXY.x+vec3(0.,normalXY.y,0.));
      float relight=.83*(max(0.,dot(resolved,sun))-max(0.,dot(n,sun)))*(.32+.68*exposed);
      float recess=mix(.74,1.05,smoothstep(.16,.74,2.*cut.a-1.));
      float mineral=.52+1.07*cut.r+(grain.r-.5)*.55*fine;
      return max(ground,vec3(.009))*(mineral+relight)*recess;
    }
    vec3 landscapeGround(vec3 native,vec3 p,vec3 n,vec3 sun,float forest,float protection) {
      float d=distance(p,cameraPosition);
      vec2 uv=landscapeUV(p.xz);
      vec2 edge=min(uv,1.-uv)/landscapeBounds.zw;
      float coverage=smoothstep(0.,165.,min(edge.x,edge.y));
      vec4 observation=landscapeSurvey(uv);
      float exposed=clamp((observation.a-.40)/.59,0.,1.);
      float nativeY=landscapeLuma(native);
      vec3 ray=normalize(p-cameraPosition);
      float woody=clamp(forest,0.,1.);
      float cliff=(1.-smoothstep(.43,.84,n.y))*(1.-.82*woody);
      float shore=1.-smoothstep(1.2,11.,abs(p.y-landscapeLevel));
      float eyeFade=1.-smoothstep(4900.,18700.,d);
      vec4 treeField=canopyObservation(p.xz);
      float heightMetres=treeField.r*255.;
      float closure=smoothstep(.18,.72,treeField.g)*smoothstep(2.5,11.,heightMetres)*smoothstep(.36,.64,n.y);
      float approach=0.;
      #ifdef LANDSCAPE_APPROACH
      vec2 station=approachUV(p.xz);
      approach=approachWeight(station);
      if(approach>0.){
        vec4 local=approachPhoto(station);
        if(closure>.08){
          float normalAngle=max(.29,dot(n,-ray)/max(.3,n.y));
          vec2 apparent=-ray.xz*min(60.,heightMetres/normalAngle);
          vec3 canopy=approachPhoto(station+landscapeStation.z*apparent).rgb;
          local.rgb=mix(local.rgb,canopy,closure*.69*smoothstep(28.,180.,d));
        }
        float water=smoothstep(.035,.19,local.b-local.r)*smoothstep(.008,.11,local.b-local.g);
        observation.rgb=mix(observation.rgb,local.rgb,approach*(1.-shore*water));
      }
      #endif

      // Project fractures up the rock face in metres. Mapped canopy and gravel
      // stay on the ground plane. The different source widths match the scale
      // of joints, groups of tree crowns and gravel bars seen in a flight.
      // Two fixed side projections keep features attached across curved ridges.
      vec2 px=vec2(p.z+.14*p.x,-p.y+.11*p.x),pz=vec2(-p.x+.16*p.z,-p.y+.08*p.z);
      float side=smoothstep(.20,.80,abs(n.x)/(abs(n.x)+abs(n.z)+.001));
      vec3 rock=mix(landscapeCapture(pz/vec2(212.,167.),0.),landscapeCapture(px/vec2(212.,167.),0.),side);
      vec2 wide=mat2(.921,.390,-.390,.921)*p.xz;
      vec3 leaves=landscapeCapture(wide/139.+vec2(.26,.17),1.);
      vec3 floorDetail=mix(landscapeCapture(wide/94.,2.),landscapeCapture((p.xz+.18*p.y)/51.,3.),shore);
      vec3 grain=mix(mix(floorDetail,leaves,woody),rock,cliff);
      float textureContrast=clamp(.83*grain.r+.47*grain.b+.20*grain.g,-.68,.77);
      vec3 raw=observation.rgb;
      float photoY=landscapeLuma(raw);
      float incidence=max(0.,dot(n,sun));
      vec3 light=landscapeSky*(.47+.50*exposed+.19*max(0.,n.y))+
        landscapeBeam*incidence*(.23+1.32*smoothstep(.25,.70,exposed));
      vec3 photo=pow(max(raw,vec3(.0001)),vec3(2.2))*light;
      // The orthophoto has an increasingly narrow footprint on steep slopes.
      // Retain the material of the native wall, with measured light and the
      // oblique rock capture supplying the features an overhead camera loses.
      float rockValue=max(nativeY,.016+.086*photoY)*(.72+.53*exposed);
      vec3 nativeHue=(native+.016)/(nativeY+.016);
      vec3 rockBase=rockValue*mix(vec3(.99,.99,1.02),clamp(nativeHue,.57,1.45),.70);
      photo=mix(photo,rockBase,cliff*.36);
      #ifdef LANDSCAPE_SANDSTONE
      vec3 beds=clamp((native+.006)/(nativeY+.006),vec3(.22),vec3(2.9));
      photo=mix(photo,landscapeLuma(photo)*beds,.72);
      #endif
      float regional=coverage*mix(.14+.71*smoothstep(26.,380.,d),.54+.36*smoothstep(45.,390.,d),approach);
      vec3 ground=mix(native,photo,regional*protection);
      // Features below the map's sampling interval retain their original
      // materials. Cavity, crowns and lithology remain visible at ridge distance.
      float detailWeight=(.12+.58*smoothstep(18.,110.,d))*eyeFade;
      ground*=1.+textureContrast*detailWeight*(.70+.42*cliff)*protection;
      // Surveyed canopy blocks skylight at the forest floor. Exposed rock,
      // roads, water and openings retain their own light.
      float stand=coverage*protection*closure*(1.-.68*shore);
      vec3 leafLight=landscapeSky*(.38+.52*treeField.b)+landscapeBeam*incidence*(.12+.36*exposed);
      vec3 forestFloor=pow(max(raw,vec3(.001)),vec3(2.2))*leafLight;
      forestFloor*=.78+.32*clamp(.8*leaves.r+.42*leaves.b,-.65,.8);
      ground=mix(ground,forestFloor,stand*(.46+.45*smoothstep(34.,250.,d)));
      float crownShadow=1.-clamp((treeField.a*255.-150.)/105.,0.,1.);
      float beamShare=(.18+.55*incidence)*(.28+.72*exposed);
      ground*=mix(vec3(1.),vec3(.31,.37,.48),coverage*protection*crownShadow*beamShare);
      float bankHeight=p.y-landscapeLevel;
      float damp=(1.-smoothstep(.12,1.6+.95*grain.g,bankHeight))*smoothstep(-.38,.0,bankHeight);
      float grazing=pow(1.-max(.0,dot(n,-ray)),4.);
      ground=ground*(1.-.32*damp*protection)+landscapeSky*(.007+.015*grazing)*damp*protection;
      #ifdef LANDSCAPE_SANDSTONE
      ground=mix(native,ground,.28+.57*smoothstep(.31,.90,n.y));
      #endif
      float stoneMask=coverage*protection*(1.-smoothstep(.55,.85,n.y))*(1.-.80*woody)*(1.-.78*closure)*
        smoothstep(-.20,1.6,p.y-landscapeLevel)*(1.-smoothstep(1600.,4500.,d));
      if(landscapeMineral.z>0.&&stoneMask>.025)
        ground=mix(ground,aerieSurfaceFractures(ground,p,n,sun,ray,exposed,d),min(.96,stoneMask));
      float shelter=1.-exposed;
      ground+=coverage*protection*landscapeSky*vec3(.010,.013,.017)*shelter*(.32+.68*cliff);
      #ifdef LANDSCAPE_FIELD_PHOTO
      ground=fieldStone(ground,p,light,coverage*protection*(.83+.15*cliff));
      #endif
      // Additional optical depth between overlapping ridges. The photographed
      // sky and the mirror see the same landscape from their own eye position.
      float forward=pow(max(0.,dot(ray,sun)),3.);
      float air=(1.-exp(-max(0.,d-160.)*.000088))*(.51+.32*forward);
      return mix(ground,landscapeAir,air*protection);
    }
  `;

  // These markers are carried through the world builders' derived materials.
  // Their renderers use either display-referred inputs or linear radiance.
  const calls = {
    atlas: 'c=landscapeGround(c,wp,normal,sun,max(veg,dense),1.-.73*snow);',
    uplands: 'earth=landscapeGround(earth,wp,n,sun,smoothstep(.014,.09,ortho.g-.93*ortho.r),1.);',
    alaska: 'base=pow(max(landscapeGround(pow(max(base,vec3(0.)),vec3(2.2)),p,nn,sun,forest,1.-.87*sheet),vec3(0.)),vec3(1./2.2));',
    swiss: 'rgb=pow(max(landscapeGround(pow(max(rgb,vec3(0.)),vec3(2.2)),wp,n,sun,vegetation,(1.-.76*snow)*(1.-.78*wallCoverage)),vec3(0.)),vec3(1./2.2));',
    canyon: 'color=pow(max(landscapeGround(pow(max(color,vec3(0.)),vec3(2.2)),wp,normal,sun,0.,1.-wet),vec3(0.)),vec3(1./2.2));',
    yellowstone: 'rgb=landscapeGround(rgb,wp,normal,sun,plant,1.-.63*chalk);'
  };
  const lightSlot = {alaska:'lightMap',swiss:'karstLight',canyon:'terrainField',yellowstone:null};

  function lightCrown(mat,params,root,card,linear,autumn) {
    if(!mat?.isShaderMaterial||mat.userData.landscapeLit)return false;
    const projection=mat.vertexShader.lastIndexOf('gl_Position');
    const output=mat.fragmentShader.lastIndexOf('gl_FragColor=');
    if(projection<0||output<0)return false;
    const end=mat.fragmentShader.indexOf(';',output)+1;
    const reach=mat.userData.pairedCrownReach;
    const leafyBranches=root==='anchor'&&mat.fragmentShader.includes('regionalCanopySun(wp+n');
    const vary='varying vec4 crownObservation,crownFrame;varying vec2 crownPhase;\n';
    const vertex=`
      {vec3 treeBase=${root};vec3 view=cameraPosition-treeBase;
      ${reach?`float distToRoot=length(view);
      float stagger=fract(dot(treeBase.xz,vec2(.0713,.0449)));
      if(pairedCrown>.5&&distToRoot>65.+42.*stagger&&distToRoot<${reach.toFixed(1)}*(.76+.10*stagger)){
        gl_Position=vec4(2.,2.,2.,1.);return;
      }`:''}
      vec2 geo=landscapeUV(treeBase.xz);
      vec4 survey=landscapeSurvey(geo);
      ${params.landscapeStation.value.z>0?'vec2 station=approachUV(treeBase.xz);survey.rgb=mix(survey.rgb,approachPhoto(station).rgb,approachWeight(station));':''}
      float beam=clamp((survey.a-.40)/.59,0.,1.);
      vec3 daylight=landscapeSky*(.58+.63*beam)+landscapeBeam*max(0.,(.98*beam-.21)*1.58);
      crownObservation=vec4(pow(max(survey.rgb,vec3(.001)),vec3(2.2))*daylight,
        smoothstep(.0,.012,min(min(geo.x,geo.y),min(1.-geo.x,1.-geo.y))));
      vec2 right=normalize(vec2(view.z+.001,-view.x));
      crownPhase=fract(treeBase.xz*vec2(.0171,.0239));
      crownFrame=vec4(${card?'uv*2.-1.':'vec2(0.)'},length(view),dot(right,landscapeSun.xz));}
    `;
    mat.vertexShader=uniforms+'uniform vec3 landscapeSun;\n'+(reach?'attribute float pairedCrown;\n':'')+vary+
      mat.vertexShader.slice(0,projection)+vertex+mat.vertexShader.slice(projection);
    const fragment=`
      {vec3 native=${linear?'gl_FragColor.rgb':'pow(max(gl_FragColor.rgb,vec3(0.)),vec3(2.2))'};
      vec3 obs=crownObservation.rgb;
      float y=dot(native,vec3(.24,.61,.15)),oy=dot(obs,vec3(.24,.61,.15));
      vec3 hue=clamp((obs+.010)/(oy+.010),vec3(.48),vec3(1.55));
      float canopy=smoothstep(.001,.036,obs.g-.70*obs.b)*(1.-smoothstep(.26,.59,oy));
      float dist=smoothstep(65.,1200.,crownFrame.z),weight=crownObservation.a*canopy;
      vec3 foliage=mix(native,y*hue,${autumn?'.10':'.37'}*weight);
      float fieldY=mix(y,clamp(oy,.012,.29)*(.52+.61*clamp(y/(oy+.018),.3,1.7)),(.13+.38*dist)*weight);
      foliage*=fieldY/max(.003,y);
      ${leafyBranches?`float shell=clamp(.40*lighting.x+.60*lighting.y,0.,1.);
      float sunward=max(0.,dot(n,landscapeSun))*lit;
      float through=pow(max(0.,dot(normalize(wp-cameraPosition),landscapeSun)),4.)*lit;
      float opening=clamp(.62*shell+.48*sunward+.17*through,0.,1.);
      vec3 leaf=mix(vec3(dot(foliage,vec3(.24,.61,.15))),foliage,${autumn?'.92':'.76'});
      leaf*=mix(vec3(.49,.56,.65),vec3(1.07,1.01,.94),opening);
      foliage=mix(foliage,leaf,clamp(barkUV.w,0.,1.));`:''}
      ${card?`float rim=sqrt(max(.0,1.-dot(crownFrame.xy*vec2(.96,.80),crownFrame.xy*vec2(.96,.80))));
      float shape=.76+.22*rim+.17*crownFrame.x*crownFrame.w+.13*crownFrame.y;
      vec2 sourceUV=.01+.98*(1.-abs(2.*fract(.5*(crownPhase*1.17+crownFrame.xy*.19))-1.));
      vec3 clusters=texture2D(landscapeSheet,landscapeScale*vec2((1.+sourceUV.x)*.25,1.+sourceUV.y*.25)).rgb*2.-1.;
      foliage*=mix(1.,shape,.80-.28*dist)*(1.+clamp(.79*clusters.r+.41*clusters.b,-.51,.72)*(1.-.48*dist));`:''}
      float air=.43*(1.-exp(-max(0.,crownFrame.z-160.)*.000088));
      foliage=mix(foliage,landscapeAir,air);
      gl_FragColor.rgb=${linear?'foliage':'pow(max(foliage,vec3(0.)),vec3(1./2.2))'};}
    `;
    mat.fragmentShader=vary+'uniform vec3 landscapeAir,landscapeSun;uniform vec2 landscapeScale;uniform sampler2D landscapeSheet;\n'+mat.fragmentShader.slice(0,end)+fragment+mat.fragmentShader.slice(end);
    Object.assign(mat.uniforms,params);mat.userData.landscapeLit=true;mat.needsUpdate=true;
    return true;
  }

  function sheetTexture(T,renderer,image,light,approach,forest,mineral) {
    const source=light?.image;
    const max=renderer.capabilities.maxTextureSize;
    const oldScale=source?Math.min(1,(max*.5)/source.width,(max*.58)/source.height):1;
    const oldWidth=Math.round((source?.width||0)*oldScale),oldHeight=Math.round((source?.height||0)*oldScale);
    const width=Math.min(image.width,max-oldWidth,Math.floor(max*image.width/image.height));
    if(width<256)throw Error('Insufficient room for the regional landscape photograph');
    const height=Math.round(image.height*width/image.width);
    const canvas=document.createElement('canvas');
    const insetWidth=approach?Math.max(0,Math.min(approach.width,max-width-8,max-oldHeight-8)):0;
    const gap=source||insetWidth?Math.min(8,max-width-Math.max(insetWidth,oldWidth)):0;
    canvas.width=width+gap+Math.max(insetWidth,oldWidth);
    const photoHeight=Math.max(height,oldHeight+(insetWidth?8+insetWidth:0));
    const panels=forest?forest.height/forest.width:0;
    const forestWidth=panels?Math.max(0,Math.min(forest.width,Math.round(width*.38),
      Math.floor(canvas.width/panels),max-photoHeight-8)):0;
    const mineralX=panels*forestWidth+(forestWidth?8:0);
    const mineralSize=mineral?Math.max(0,Math.min(mineral.width,canvas.width-mineralX-4,max-photoHeight-12)):0;
    const stripHeight=Math.max(forestWidth,mineralSize);
    canvas.height=photoHeight+(stripHeight?8+stripHeight:0);
    const ctx=canvas.getContext('2d');
    ctx.drawImage(image,0,0,width,height);
    if(source)ctx.drawImage(source,width+gap,0,oldWidth,oldHeight);
    if(insetWidth)ctx.drawImage(approach,width+gap,oldHeight+8,insetWidth,insetWidth);
    for(let i=0;i<panels&&forestWidth;i++)ctx.drawImage(forest,0,i*forest.width,forest.width,forest.width,
      i*forestWidth,photoHeight+8,forestWidth,forestWidth);
    if(mineralSize)ctx.drawImage(mineral,mineralX,photoHeight+8,mineralSize,mineralSize);
    const tex=new T.CanvasTexture(canvas);
    tex.name='Regional landscape photograph and survey light';
    tex.flipY=false;tex.colorSpace=T.NoColorSpace;
    tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    tex.minFilter=T.LinearMipmapLinearFilter;
    const scale=new T.Vector2(width/canvas.width,width/canvas.height);
    // The original light map is opaque linear data. Preserve its orientation
    // and native pixel dimensions on hardware with sixteen fragment units.
    let lightReader='';
    if(source) {
      const number=n=>Number(n).toFixed(9);
      lightReader='vec4 previousSurveyLight(vec2 uv){ vec2 pixel=clamp(vec2(uv.x,1.-uv.y)*vec2('+
        number(oldWidth)+','+number(oldHeight)+'),vec2(.5),vec2('+number(oldWidth-.5)+','+number(oldHeight-.5)+')); return texture2D(landscapeSheet,(pixel+vec2('+
        number(width+gap)+',0.))/vec2('+number(canvas.width)+','+number(canvas.height)+'));}\n';
    }
    const inset=new T.Vector4((width+gap)/canvas.width,(oldHeight+8)/canvas.height,insetWidth/canvas.width,insetWidth/canvas.height);
    const forestRect=new T.Vector4(0,(photoHeight+8)/canvas.height,forestWidth/canvas.width,forestWidth/canvas.height);
    const mineralRect=new T.Vector4(mineralX/canvas.width,(photoHeight+8)/canvas.height,mineralSize/canvas.width,mineralSize/canvas.height);
    return {tex,scale,lightReader,inset,forestRect,mineralRect};
  }

  window.installFlightLandscape=async function(T,renderer,scene,world) {
    const region=world.region,box=bounds[region];
    if(!box)return null;
    const mats=new Map();
    scene.traverse(o=>{
      for(const mat of Array.isArray(o.material)?o.material:[o.material]){
        if(!mat?.isShaderMaterial||mats.has(mat))continue;
        const marker=mat.fragmentShader.match(/\/\* landscape (atlas|uplands|alaska|swiss|canyon|yellowstone) \*\//);
        if(marker)mats.set(mat,marker);
      }
    });
    if(!mats.size)throw Error('The region has no registered photographic terrain material: '+region);
    const touch=matchMedia('(pointer: coarse)').matches||renderer.capabilities.maxTextureSize<4096;
    const file='landscape/'+(touch?'touch/':'')+region+'.webp';
    async function openImage(name){
      const image=new Image(),resolved=window.aerieAssetURL?.(name)||name;
      image.src=resolved===name?name+'?v=0.40.1.1':resolved;
      await image.decode();return image;
    }
    const [image,approach,profiles,forest,mineral]=await Promise.all([openImage(file),approaches[region]?
      openImage(file.replace('.webp','-approach.webp')).catch(error=>{console.warn('Using regional imagery at this approach.',error);return null;}):null,
      openImage('landscape/'+(touch?'touch/':'')+'crowns.webp').catch(error=>{console.warn('Using the original forest silhouettes.',error);return null;}),
      openImage(file.replace('.webp','-forest.webp')).catch(error=>{console.warn('Using individual trees without the regional canopy height field.',error);return null;}),
      openImage('flight-objects/'+(touch?'touch/':'')+(region==='canyon'?'sandstone_cracks':'rock_boulder_cracked')+'.webp')
        .catch(error=>{console.warn('Using the previous exposed rock surface.',error);return null;})]);
    const field=fieldCameras[region];
    if(image.height!==image.width*(field?1.625:1.25))throw Error('Invalid landscape photograph for '+region);
    const slot=Object.hasOwn(lightSlot,region)?lightSlot[region]:'terrainLight';
    const original=slot&&Array.from(mats.keys()).find(m=>m.uniforms[slot]?.value?.image)?.uniforms[slot].value;
    const pack=sheetTexture(T,renderer,image,original,approach,forest,mineral);
    const night=region==='acadia',fjord=region==='lofoten';
    const v=(day,dusk,dark)=>new T.Vector3(...(night?dark:fjord?dusk:day));
    const params={
      landscapeSheet:{value:pack.tex},landscapeScale:{value:pack.scale},landscapeForest:{value:pack.forestRect},landscapeMineral:{value:pack.mineralRect},
      landscapeBounds:{value:new T.Vector4(box[0],box[1],1/(box[2]-box[0]),1/(box[3]-box[1]))},
      landscapeSky:{value:v([.64,.75,.88],[.57,.56,.69],[.11,.15,.22])},
      landscapeBeam:{value:v([.85,.64,.42],[1.06,.62,.39],[.18,.24,.36])},
      landscapeAir:{value:scene.fog?.color?.clone()||new T.Color(.28,.37,.46)},
      landscapeLevel:{value:Number.isFinite(world.waterLevel)?world.waterLevel:-10000}
    };
    const site=approach&&pack.inset.z>0?approaches[region]:null;
    params.landscapeStation={value:site?new T.Vector3(site[0],site[1],.5/site[2]):new T.Vector3()};
    params.landscapeInset={value:pack.inset};
    params.landscapeSun={value:world.sunDirection||new T.Vector3(-.45,.55,-.70)};
    for(const [mat,marker] of mats){
      let fragment=mat.fragmentShader;
      const packed=original&&mat.uniforms[slot]?.value?.image===original.image;
      if(packed)fragment=fragment.replaceAll('texture2D('+slot+',','previousSurveyLight(');
      Object.assign(mat.uniforms,params);
      const fieldShader=field?'#define LANDSCAPE_FIELD_PHOTO\n'+field+fieldSample:'';
      const geology=(region==='canyon'?'#define LANDSCAPE_SANDSTONE\n':'')+(site?'#define LANDSCAPE_APPROACH\n':'');
      mat.fragmentShader=uniforms+geology+(packed?pack.lightReader:'')+fieldShader+surface+fragment.replace(marker[0],calls[marker[1]]);
      mat.needsUpdate=true;
    }
    const branches=profiles?new T.Texture(profiles):null;
    if(branches){branches.name='Photographic crown profiles';branches.flipY=false;branches.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());branches.needsUpdate=true;}
    const survey=window.makeForestSurvey(world,forest,box,approaches[region]);
    const optional=(label,job)=>job.catch(error=>{console.warn('Using the previous '+label+' in '+region+'.',error);return null;});
    const [forms,outcrops]=await Promise.all([
      branches?optional('tree shapes',(async()=>{
        const model=await window.aerieFlightForms.read(T,'forest-forms','crown');
        try{
          const sprays=new T.Texture(await openImage('flight-objects/branch-sprays.webp'));
          sprays.flipY=false;sprays.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());sprays.needsUpdate=true;
          model.sprays=sprays;return model;
        }catch(error){for(const g of model)g.dispose();throw error;}
      })()):null,
      optional('rock geometry',window.makeFlightOutcrops(T,scene,world,params,touch))
    ]);
    const stands=window.makeLandscapeCanopy(T,scene,world,params,uniforms,touch,branches,survey,forms);
    const raster=new T.Vector2();
    const result={materials:mats.size,crowns:0,texture:pack.tex,
      outcrops,
      update(player,camera){
        const height=renderer.getDrawingBufferSize(raster).y;
        const focal=.5*height/Math.tan(camera.fov*Math.PI/360);
        stands?.update(player,camera,focal);outcrops?.update(camera.position,focal);
      },
      dispose(){forms?.sprays.dispose();outcrops?.dispose();stands?.dispose();branches?.dispose();pack.tex.dispose();},
      crown(mat,root,card=false){
        const linear=mat.fragmentShader?.includes('#include <colorspace_fragment>');
        if(lightCrown(mat,params,root,card,linear,region==='dixville'))result.crowns++;
      }};
    scene.traverse(o=>{
      for(const mat of Array.isArray(o.material)?o.material:[o.material]){
        const root=mat?.userData.landscapeCrownRoot||mat?.userData.canopyRoot;
        if(mat?.isShaderMaterial&&root)result.crown(mat,root,['root','rootPosition','root.xyz'].includes(root));
      }
    });
    return result;
  };
})();
