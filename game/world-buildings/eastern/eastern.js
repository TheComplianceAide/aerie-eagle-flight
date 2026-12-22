/* Eastern building surveys. Local assets and attribution are listed in eastern/SOURCES.md. */
(() => {
  'use strict';
  const captured=new WeakMap();
  function observe(name,handler){
    const wrap=fn=>typeof fn==='function'?function(...args){handler(...args);return fn.apply(this,args);}:fn;
    let value=wrap(window[name]);
    Object.defineProperty(window,name,{configurable:true,enumerable:true,get(){return value;},set(fn){value=wrap(fn);}});
  }
  function save(scene,key,value){if(!captured.has(scene))captured.set(scene,{});captured.get(scene)[key]=value;}
  observe('addLakesideBuildings',(T,scene,data,height,level)=>save(scene,'lake',{data,height,level}));
  observe('makeKeeneCity',(T,scene,{height})=>save(scene,'height',height));
  observe('addDixvilleLandmarks',(T,scene,sites,height)=>save(scene,'height',height));
  const active=new Set(['surry','moosehead','winnipesaukee','dixville']);
  const mean=r=>r.reduce(([x,z],[a,b])=>[x+a/r.length,z+b/r.length],[0,0]);
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const area=p=>p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-b[0]*a[1]},0)/2;
  function frame(cx,cz,dx,dz){return (u,v)=>[cx+u*dx-v*dz,cz+u*dz+v*dx];}
  function rectangle(F,l,w){return [[-l/2,-w/2],[l/2,-w/2],[l/2,w/2],[-l/2,w/2]].map(q=>F(...q));}
  function axes(poly){
    let edge=0;const lengths=poly.map((a,i)=>distance(a,poly[(i+1)%poly.length]));
    for(let i=1;i<lengths.length;i++)if(lengths[i]>lengths[edge])edge=i;
    const a=poly[edge],b=poly[(edge+1)%poly.length],dx=(b[0]-a[0])/lengths[edge],dz=(b[1]-a[1])/lengths[edge];
    const us=poly.map(([x,z])=>x*dx+z*dz),vs=poly.map(([x,z])=>z*dx-x*dz);
    const u=(Math.max(...us)+Math.min(...us))*.5,v=(Math.max(...vs)+Math.min(...vs))*.5;
    const cx=u*dx-v*dz,cz=u*dz+v*dx;
    return {cx,cz,dx,dz,l:Math.max(...us)-Math.min(...us),w:Math.max(...vs)-Math.min(...vs),F:frame(cx,cz,dx,dz)};
  }
  function inside(p,x,z){let yes=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])yes=!yes;}return yes;}
  const pi=Math.PI;
  // Native photo fronts can span several shops on one municipal wall.
  const photoFronts=new Set(['1919.9,4652.6','1868.2,4661.1','1916.5,4631.3','1902.2,4634.5','1923.7,4675.2','1912.5,4602.7','1907.1,4590.8','1953.7,4584.4','1952.8,4593.6','1954.8,4602.3','1942.6,4505.6','1945.6,4534.1','1899.9,4543.5','1896.5,4519','1905.1,4571.7','1934.6,4422.4','1883.3,4446.1','1885.9,4460.3','1850.5,4344.1','1848.3,4403.1','1855.5,4421.7','1957.6,4623.9','1968.1,4695.2','1968,4704.1','1928.6,4703.4','1925.3,4686.1','1957.6,4312.7','1948.9,4348.8']);
  window.installEasternBuildings=function installEasternBuildings(T,scene,world,renderer){
    if(!active.has(world.region))return null;
    if(scene.userData.easternBuildings)return scene.userData.easternBuildings;
    const reg=world.region,stage=captured.get(scene)||{},ground=stage.height||stage.lake?.height||world.elevation,level=world.waterLevel;
    const byId=new Map(),cells=new Map(),regionAudit={sources:{},excluded:{},references:{},rows:[]};
    const key=(x,z)=>Math.floor(x/360)+','+Math.floor(z/360);
    const register=(id,group,p,base,eave,kind,shape,options={})=>{
      if(byId.has(id))throw Error('Duplicate eastern building '+id);
      const [x,z]=mean(p),slot=key(x,z),seed=Math.abs(Math.sin(x*19.3+z*53.1)*4798)%1,s={id,group,p,base,eave,kind,shape,x,z,rand:seed,...options};
      if(!cells.has(slot))cells.set(slot,{slot,cx:(Math.floor(x/360)+.5)*360,cz:(Math.floor(z/360)+.5)*360,records:[],mesh:null});
      cells.get(slot).records.push(s);byId.set(id,s);regionAudit.sources[group]=(regionAudit.sources[group]||0)+1;
      return s;
    };
    function no(id,reason){(regionAudit.excluded[reason]||=[]).push(id);}
    function named(id,x,z,dx,dz,length,width,base,eave,kind,options={}){
      const F=frame(x,z,dx,dz),p=rectangle(F,length,width);return register(id,'named',p,base,eave,kind,'special',{F,length,width,...options});
    }
    if(reg==='surry'){
      window.KEENE_CITY.buildings.forEach(([p,h,kind],i)=>{
        const [x,z]=mean(p),rand=Math.abs(Math.sin(x*19.3+z*53.1)*4798)%1,base=ground(x,z),H=h||(kind==='church'?10.34:kind==='house'?3.7+rand*2.4:5.9+Math.min(4.8,Math.sqrt(Math.abs(area(p)))*.035));
        const protectedParcel=[[2039.2,4585.7],[2005.6,4521.6]].some(([x,z])=>p[0][0]===x&&p[0][1]===z);
        const roof=kind==='house'?'gable':kind==='church'?'special':'flat';
        register('k'+i,'Keene city',p,base,base+H,kind,roof,{rise:kind==='house'?2.25+rand*1.24:0,rand,protectRoof:protectedParcel||(kind!=='house'&&p.every(([x,z])=>x>1642&&x<2278&&z>4212&&z<4928))||kind==='church'||(kind==='brick'&&p.some(([x,z])=>x===1938&&z===4404.6)),nativePhoto:kind!=='house'&&Math.max(Math.abs(x-1930),Math.abs(z-4400))<1360});
      });
      const span=Math.hypot(545,43);named('Surry gatehouse',-1059,-2645,545/span,43/span,7.65,6.12,172.65,176.55,'dam gatehouse');
    }
    if(reg==='moosehead'||reg==='winnipesaukee'){
      if(!stage.lake)throw Error('Load eastern.js before the selected lake world initializes');
      const ids=new Map();window.ATLAS_SURVEYS[reg].settlement.buildings.forEach((row,i)=>ids.set(row,'s'+i));
      if(reg==='winnipesaukee')window.WINNIPESAUKEE_WATERFRONT.settlement.buildings.forEach((row,i)=>ids.set(row,'w'+i));
      const retained=new Set(stage.lake.data.buildings);
      for(const [row,id] of ids){
        if(reg==='moosehead'&&scene.userData.rockwoodBuildingState&&(id==='s63'||id==='s132')){no(id,'dedicated Rockwood reconstruction');continue;}
        if(!retained.has(row)){no(id,'native replacement or overlap');continue;}
        const [p,rgb,profile]=row, [x,z]=mean(p),j=distance(p[0],p[1])>=distance(p[0],p[3])?1:3;
        const l=distance(p[0],p[j]),w=distance(p[0],p[4-j]);if(w<1.4||l>130){no(id,'native minimum width or maximum length');continue;}
        const dx=(p[j][0]-p[0][0])/l,dz=(p[j][1]-p[0][1])/l,F=frame(x,z,dx,dz),rand=Math.abs(Math.sin(x*19.3+z*53.1)*4798)%1;
        const base=Math.max(level+.18,...p.map(q=>ground(...q))),H=profile?.[0]??(l*w>260?5.6:3.1+rand*1.5),flat=Boolean(profile?.[1]);
        register(id,id.startsWith('s')?'atlas settlement':'waterfront settlement',rectangle(F,l,w),base,base+H,l<6.5||w<4.5?'outbuilding':'lakeside',flat?'lakeside flat':'lakeside gable',{F,length:l,width:w,rise:flat?.14:Math.min(4.2,w*(.17+.12*rand)),rand,protectRoof:reg==='moosehead'&&(id==='s63'||id==='s132'),keepFront:reg==='moosehead'&&(id==='s63'||id==='s132')});
      }
      for(const [site,f] of Object.entries(window.aerieLakeHabitatData[reg]))f.buildings.forEach((roof,i)=>{
        if(!Number.isFinite(roof.base))throw Error('Native roof was not registered: '+site+i);
        const measured=!!roof.measuredHeight,namedFront=reg==='winnipesaukee'&&Object.values(window.winniTownDocks.wolfeboro.fronts).some(q=>Math.hypot(q[0]-roof.center[0],q[1]-roof.center[1])<1);
        const kind=roof.wolfeboroName||(roof.shoreNative?'Rotary timber pavilion':'measured shore'),shape=roof.wolfeboroName||roof.shoreNative?'special':'survey';
        register(site+i,site+' surveyed footprints',roof.p,roof.base,roof.base+roof.eave,kind,shape,{roof,rise:roof.rise,protectRoof:measured||roof.projectedPlate,keepFront:measured||namedFront,shoreArchitecture:roof.shoreArchitecture});
      });
      if(reg==='winnipesaukee'){
        const feature=window.WINNIPESAUKEE_WATERFRONT.features;
        for(const [id,p] of [['weirs pavilion',feature.weirs.station],['Alton water bandstand',feature.alton.bandstand],...feature.weirs.terminal.map((q,i)=>['weirs terminal '+i,q])]){
          const base=level+(id==='Alton water bandstand'?.4:.76);register(id,'named',p,base,base+(id==='Alton water bandstand'?2.48:id.startsWith('weirs terminal')?4.1:3.42),id,'special');
        }
        named('Alton depot',4979.52,11979.83,.543,.83975,15.24,7.9248,156.1,158.98,'depot');
        for(const [site,s] of Object.entries(window.winniTownDocks)){const [x,z]=s.gazebo,p=Array.from({length:8},(_,i)=>[x+s.gazeboRadius*Math.sin((i+.5)*pi/4),z+s.gazeboRadius*Math.cos((i+.5)*pi/4)]);const base=ground(x,z)+.32,overlook=site==='hesky'&&!!window.shorelineSites;register(site+' gazebo','named',p,base,base+(overlook?.99:2.80),overlook?'shoreline overlook':'gazebo','special',{shoreArchitecture:s.shoreArchitecture});}
      }
    }
    if(reg==='dixville'){
      window.ATLAS_SURVEYS.dixville.sites.houses.forEach((p,i)=>{
        if(!p.length){no('d'+i,'empty stock placeholder');return;}
        const a=axes(p),base=ground(a.cx,a.cz),H=Math.min(6.4,Math.max(3.2,a.w*.39));
        if(i===0||i===3||i===4){
          register('d'+i,'Dixville bespoke',p,base,i===4?573.27:i===3?574.1:base+13.1,i===0?'Dix House resort':i===3?'Hale House':'Hale garage','special',{protectRoof:true});return;
        }
        if(i===15){
          const native=scene.userData.dixvilleTillotson;
          register('d15','Dixville subsidiary',native.footprint,base,576.91,'Tillotson House','special',{protectRoof:true,nativeArchitecture:native});
          return;
        }
        const F=a.F,poly=rectangle(F,a.l,a.w);register('d'+i,'Dixville subsidiary',poly,base,base+H,'resort outbuilding','hip',{F,length:a.l,width:a.w,rise:Math.min(3.6,a.w*.31)});
      });
    }
    const collisionCells=new Map();
    function indexSolid(r){if(r.solidIndexed||(!r.projected&&!r.scannedTriangles&&!r.surveyForm))return;r.solidIndexed=true;
      const points=r.p,xs=points.map(q=>q[0]),zs=points.map(q=>q[1]);
      for(let i=Math.floor((Math.min(...xs)-4)/48);i<=Math.floor((Math.max(...xs)+4)/48);i++)for(let j=Math.floor((Math.min(...zs)-4)/48);j<=Math.floor((Math.max(...zs)+4)/48);j++){const k=i+','+j;if(!collisionCells.has(k))collisionCells.set(k,[]);collisionCells.get(k).push(r);}}
    const previousClearance=world.clearance||world.height,clearFn=(x,z,...args)=>{
      let floor=previousClearance.call(world,x,z,...args);if(!enabled||disposed)return floor;
      for(const r of collisionCells.get(Math.floor(x/48)+','+Math.floor(z/48))||[]){const a=r.projected;
        if(r.surveyForm&&inside(r.surveyForm.roofRing,x,z))floor=Math.max(floor,r.surveyForm.height([x,z])+.06);
        if(a){const dx=x-a.ox,dz=z-a.oz,u=dx*a.dx+dz*a.dz,v=dx*a.nx+dz*a.nz;if(v>=-.12&&v<=a.depth+.06&&Math.abs(u-a.u)<=a.half+.05){const y=a.gable?a.peak-(a.peak-a.edge)*Math.abs(u-a.u)/a.half:a.peak-(a.peak-a.edge)*Math.max(0,v)/a.depth;floor=Math.max(floor,y+.07);}}
        if(r.scannedTriangles&&inside(r.p,x,z))for(const [a,b,c] of r.scannedTriangles){const x1=b[0]-a[0],z1=b[2]-a[2],x2=c[0]-a[0],z2=c[2]-a[2],det=x1*z2-z1*x2;
          if(Math.abs(det)<.003)continue;const px=x-a[0],pz=z-a[2],u=(px*z2-pz*x2)/det,v=(x1*pz-z1*px)/det;if(u>=0&&v>=0&&u+v<=1)floor=Math.max(floor,a[1]+u*(b[1]-a[1])+v*(c[1]-a[1])+.055);}
      }return floor;};
    const root=new T.Group();root.name='Eastern building roof surveys and dimensional facades';scene.add(root);
    const grain=new T.TextureLoader().load('building-boards.webp');grain.wrapS=grain.wrapT=T.RepeatWrapping;grain.colorSpace=T.SRGBColorSpace;
    const masonry=new T.TextureLoader().load('building-fieldstone.webp');masonry.wrapS=masonry.wrapT=T.RepeatWrapping;masonry.colorSpace=T.SRGBColorSpace;
    const facadeTextures=new Map();
    function wallTexture(key,url,repeat=true){
      const tex=new T.TextureLoader().load(url);tex.colorSpace=T.SRGBColorSpace;
      tex.anisotropy=Math.min(8,renderer?.capabilities?.getMaxAnisotropy?.()||1);
      if(repeat)tex.wrapS=tex.wrapT=T.RepeatWrapping;facadeTextures.set(key,tex);return tex;
    }
    const swatchPath=window.easternBuildingAssetBase||'world-buildings/eastern/assets/';
    const facadeMaterials={};
    for(const [key,url] of Object.entries({boards:'building-clapboard.webp',shakes:'hale-shakes.webp',roofShingle:'building-shingles.webp',roofMetal:'lakeside-metal.webp',brick:'keene-brick.webp',panes:swatchPath+'eastern-window-lights.webp'})){
      const map=wallTexture(key,url,key!=='panes'),pane=key==='panes';
      facadeMaterials[key]=new T.MeshStandardMaterial({map,vertexColors:true,side:T.DoubleSide,roughness:pane?.49:.92,bumpMap:pane?null:map,bumpScale:pane?0:.028});
    }
    const mats={...facadeMaterials,roof:new T.MeshStandardMaterial({roughness:.88,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4}),
      solid:new T.MeshStandardMaterial({vertexColors:true,roughness:.80,side:T.DoubleSide}),timber:new T.MeshStandardMaterial({vertexColors:true,map:grain,roughness:.85,side:T.DoubleSide}),stone:new T.MeshStandardMaterial({vertexColors:true,map:masonry,roughness:.95,side:T.DoubleSide})};
    // Camp roofs up here weather to brown and dull green, not bright zinc.
    if(reg==='moosehead'){mats.roofMetal.color.setRGB(.66,.55,.40);mats.roofShingle.color.setRGB(.74,.64,.52);}
    // Weathered asphalt shingle and painted metal, not sunlit capture colour.
    if(reg==='winnipesaukee'){mats.roofMetal.color.setRGB(.72,.72,.72);mats.roofShingle.color.setRGB(.86,.85,.83);}
    // The overlay previously hid the native modeled sash behind an opaque print.
    // Keep the painted ring and hardware in front of the pane. Only the optical
    // inset uses the world's actual photographed horizon and current sky.
    const joins=mats.panes;
    joins.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
        vec2 bay=fract(vMapUv*4.);
        bool inner=bay.x>.122 && bay.x<.887 && bay.y>.126 && bay.y<.903;
        if(inner)discard;`);
    };
    joins.customProgramCacheKey=()=>'eastern-open-window-surround';
    mats.glass=new T.MeshStandardMaterial({roughness:.23,vertexColors:true,side:T.DoubleSide});
    mats.glass.userData.aerieOpening='sash';
    scene.userData.buildingLight?.glaze(mats.glass,1.16);
    const roofGrain=wallTexture('roof relief',swatchPath+'eastern-roof-relief.webp');
    roofGrain.colorSpace=T.NoColorSpace;
    mats.roof.onBeforeCompile=shader=>{
      shader.uniforms.eastRoofGrain={value:roofGrain};
      shader.vertexShader='attribute vec3 eastCourse; varying vec3 eastFinish;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n eastFinish=eastCourse;');
      shader.fragmentShader='varying vec3 eastFinish; uniform sampler2D eastRoofGrain;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
        vec2 surface=texture2D(eastRoofGrain,eastFinish.xy).rg;
        float sheet=step(.5,eastFinish.z), membrane=step(1.5,eastFinish.z);
        float facet=mix(surface.r,surface.g,sheet);
        float relief=mix(facet,.5,membrane);
        // Keep the mapped roof photograph and resolve individual, lapped
        // courses in its plane. Each shake carries its own grain. Smooth
        // the rain channel to a pixel before the joints disappear at range.
        vec2 metres=eastFinish.xy*mix(1.62,2.65,sheet);
        vec2 st=metres/vec2(.22,.247);
        vec2 footprint=max(fwidth(st),vec2(.001));
        float row=floor(st.y);
        float rise=fract(st.y);
        float along=st.x+.5*mod(row,2.)+.17*sin(row*.71);
        vec2 cell=floor(vec2(along,st.y));
        vec3 id=fract(cell.xyx*vec3(.1031,.11369,.13787));
        id+=dot(id,id.yzx+19.19);
        float tone=fract((id.x+id.y)*id.z)-.5;
        float gap=abs(fract(along+.5)-.5);
        float seam=(1.-smoothstep(.009,.035+footprint.x*.36,gap))*min(1.,.071/footprint.x);
        float butt=1.-smoothstep(.012,.13+footprint.y*.35,rise);
        float edge=1.-smoothstep(.0,.095+footprint.y*.27,1.-rise);
        float reliefScale=1.-smoothstep(.19,.89,max(footprint.x,footprint.y));
        float layer=(1.+.66*tone-.61*seam-.68*butt+.24*edge)*(.52+.81*facet);
        float joint=abs(fract(metres.x/.54+.5)-.5);
        float fold=1.-smoothstep(.018,.066+footprint.x*.16,joint);
        float strip=1.+.17*cos(metres.x*11.635)-.51*fold;
        vec3 coating=mix(vec3(.82,.74,.67),vec3(.41,.48,.56),smoothstep(.10,.86,diffuseColor.g));
        // Roll-formed steel has a quieter, darker finish than the bright
        // ortho capture. Fade individual weathered panels before minification.
        float panel=floor(metres.x/.54+.5);
        float wear=fract(.75487766*panel+.067*panel*panel)-.5;
        vec3 zinc=mix(vec3(.66,.67,.66),vec3(.40,.42,.43),smoothstep(.16,.62,diffuseColor.g));
        zinc*=1.+.35*wear*(1.-smoothstep(.28,.82,footprint.x*.41));
        ${reg==='winnipesaukee'?`
        // Surveyed roofs here were photographed in full sun at two to four times
        // the albedo of asphalt shingle; from the lake the town looked snowed on.
        // Keep each roof's hue family and detail at a real roofing reflectance.
        // The sheet holds one roof per 64 px cell, 63 cells a side.
        vec3 eastMean=textureLod(map,(floor(vMapUv*63.)+.5)/63.,6.).rgb;
        float eastL=max(.02,dot(eastMean,vec3(.2126,.7152,.0722)));
        float eastPick=fract(eastFinish.z)*2.5;
        float warm=(eastMean.r-eastMean.b)/eastL, leafy=(eastMean.g-max(eastMean.r,eastMean.b))/eastL;
        vec3 roofing=eastPick<.30?vec3(.112,.110,.106):eastPick<.52?vec3(.072,.074,.078):eastPick<.70?vec3(.044,.046,.050):
          eastPick<.80?vec3(.026,.026,.028):eastPick<.91?vec3(.092,.063,.043):vec3(.062,.080,.064);
        if(warm>.18)roofing=eastPick<.72?vec3(.096,.066,.047):vec3(.118,.060,.045);
        else if(leafy>.035)roofing=vec3(.062,.082,.064);
        if(sheet>.5)roofing=eastPick<.45?vec3(.150,.166,.176):eastPick<.68?vec3(.064,.102,.080):eastPick<.84?vec3(.145,.058,.042):vec3(.215,.210,.195);
        if(membrane>.5)roofing=eastPick<.55?vec3(.215,.215,.205):vec3(.070,.072,.076);
        roofing*=mix(.84,1.18,smoothstep(.12,.50,eastL));
        diffuseColor.rgb=roofing*mix(1.,clamp(dot(diffuseColor.rgb,vec3(.2126,.7152,.0722))/eastL,.55,1.5),.6);
        coating=vec3(1.); zinc=vec3(.92)*(1.+.25*wear*(1.-smoothstep(.28,.82,footprint.x*.41)));
        `:''}
        vec3 profile=mix(coating*clamp(layer,.12,1.7),zinc*strip,sheet);
        diffuseColor.rgb=(diffuseColor.rgb+vec3(.004))*mix(.70,1.34,relief);
        diffuseColor.rgb*=mix(vec3(1.),profile,reliefScale*(1.-membrane));
        ${reg==='moosehead'?`
        // Separate the white lake glint in the orthophoto from the
        // base finish before the live light adds its own reflection.
        float glint=smoothstep(.047,.53,dot(diffuseColor.rgb,vec3(.28,.62,.10)));
        diffuseColor.rgb*=mix(vec3(1.),vec3(.34,.35,.36),glint);
        // North woods camp roofs are weathered brown, green and grey; the
        // zinc tint above reads as blue sheeting from the air.
        float slate=dot(diffuseColor.rgb,vec3(.28,.62,.10));
        diffuseColor.rgb=mix(diffuseColor.rgb,slate*vec3(1.04,1.,.92),.65)*.80;
        `:''}`)
        .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition);
        vec3 cx=cross(py,normal),cy=cross(normal,px);
        float det=dot(px,cx), bumpHeight=mix(.020,.038,sheet)*relief;
        vec3 gradient=sign(det)*(dFdx(bumpHeight)*cx+dFdy(bumpHeight)*cy);
        normal=normalize(max(abs(det),.00000001)*normal-gradient);`);
    };
    const assetBase=window.easternBuildingAssetBase||'world-buildings/eastern/assets/';
    let atlas=null,profileData={},enabled=true,finished=false,focus=null,disposed=false;
    const tint=new T.Color(),shadeTone=new T.Color(),pal={shadow:0x48453d,soffit:0xc5bfb0,cedar:0xb4a48d,stone:0xbcb8a7,lead:0x747d7a,wood:0xc4b6a4,brick:0xb1856b};
    function makeSurveyForm(r,model){
      const [style,orientation,offset,low,rise]=model;
      const A=axes(r.p),axis0=[A.dx,A.dz],axis1=[-A.dz,A.dx];
      const along=orientation?axis1:axis0,across=orientation?axis0:axis1;
      const halfU=(orientation?A.w:A.l)/2,halfV=(orientation?A.l:A.w)/2;
      const u=q=>((q[0]-A.cx)*along[0]+(q[1]-A.cz)*along[1])/halfU;
      const v=q=>((q[0]-A.cx)*across[0]+(q[1]-A.cz)*across[1])/halfV;
      const planes=style===0?[()=>0]:style===3?[q=>(1+v(q))/2]:[q=>(1+v(q))/(1+offset),q=>(1-v(q))/(1-offset)];
      if(style===2)planes.push(q=>(1+u(q))*halfU/halfV,q=>(1-u(q))*halfU/halfV);
      const height=q=>r.base+low+rise*Math.min(...planes.map(f=>f(q)));
      // The original eaves and fascia project up to 0.38 m beyond the wall.
      // Close the raised band around those solids and carry the new roof to its drip edge.
      const complete=Boolean(model[5]),sign=area(r.p)>0?1:-1;
      function expanded(amount){
        return r.p.map((a,i)=>{
          const b=r.p[(i+1)%r.p.length],z=r.p[(i+r.p.length-1)%r.p.length],l0=distance(z,a),l1=distance(a,b);
          const nx0=(a[1]-z[1])*sign/l0,nz0=(z[0]-a[0])*sign/l0,nx1=(b[1]-a[1])*sign/l1,nz1=(a[0]-b[0])*sign/l1;
          const scale=Math.min(amount*2.3,amount/Math.max(.20,1+nx0*nx1+nz0*nz1));
          return [a[0]+(nx0+nx1)*scale,a[1]+(nz0+nz1)*scale];
        });
      }
      const wallRing=complete?expanded(.43):r.p,roofRing=complete?expanded(.54):r.p;
      const footprint=T.ShapeUtils.triangulateShape(roofRing.map(([x,z])=>new T.Vector2(x,z)),[]),faces=[];
      for(const triangle of footprint){
        for(let i=0;i<planes.length;i++){
          let polygon=triangle.map(k=>roofRing[k]);
          for(let j=0;j<planes.length&&polygon.length;j++){
            if(i===j)continue;
            const above=q=>planes[j](q)-planes[i](q),clipped=[];
            let a=polygon.at(-1),fa=above(a);
            for(const b of polygon){
              const fb=above(b);
              if((fa>=0)!==(fb>=0)){const t=fa/(fa-fb);clipped.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);}
              if(fb>=0)clipped.push(b);a=b;fa=fb;
            }
            polygon=clipped;
          }
          for(let j=1;j<polygon.length-1;j++){const face=[polygon[0],polygon[j],polygon[j+1]];if(Math.abs(area(face))>.003)faces.push(face);}
        }
      }
      return {planes,height,faces,complete,wallRing,roofRing,mono:style===3};
    }

    function geometryFor(cell,probe=false){
      const bins={};const add=(m,pts,color,uv)=>{if(probe)return;const B=bins[m]||=( {p:[],c:[],uv:[]} );const each=Array.isArray(color);if(!each)tint.setHex(color);for(const k of (pts.length===3?[0,1,2]:[0,1,2,0,2,3])){B.p.push(...pts[k]);if(each)tint.setHex(color[k]);if(m!=='roof')B.c.push(tint.r,tint.g,tint.b);else if(courses)(B.course||=[]).push(...courses[k]);if(uv)B.uv.push(...uv[k]);else if(m==='timber'||m==='stone')B.uv.push((k===1||k===2)?distance([pts[0][0],pts[0][2]],[pts[1][0],pts[1][2]])/2.2:0,k<2?0:Math.abs(pts[2][1]-pts[0][1])/2.2);}};
      const point=(q,y)=>[q[0],y,q[1]];
      const uvRoof=(r,pts)=>{const a=atlas?.entries[r.id];if(!a)return null;const [index,left,top,right,bottom]=a,[cols,rows,size,pad]=atlas.grid,u=(index%cols)*size+pad,v=Math.floor(index/cols)*size+pad;return pts.map(([x,y,z])=>[(u+(size-2*pad)*Math.max(0,Math.min(1,(x-left)/(right-left))))/(cols*size),1-(v+(size-2*pad)*Math.max(0,Math.min(1,(z-top)/(bottom-top))))/(rows*size)]);};
      const representations=[];let courses=null;
      for(const r of cell.records){
        if(r.shoreArchitecture||r.nativeArchitecture){const native=r.shoreArchitecture||r.nativeArchitecture;r.plates=0;r.details=native.draws;r.triangles=native.triangles;r.fullWalls=false;r.windowLights=0;r.porch=false;representations.push([r.id,r.group,r.kind,0,r.details,r.triangles,false,0,false,0]);continue;}
        r.windowLights=0;r.fullWalls=false;r.porch=false;const p=r.p,h=r.eave,base=r.base,ccw=area(p)>0?1:-1,shape=r.shape,photo=atlas?.entries[r.id]&&!atlas.rejected?.[r.id]&&!r.protectRoof;let triangles=0,plates=0,details=0;
        const decorate=(m,pts,c,uv)=>{add(m,pts,c,uv);triangles+=pts.length-2;details++;};
        // Where the overhead camera sees only foliage, finish the existing roof
        // with a regional cladding sample. Its true outline still guides the UVs.
        const regionalRoof=!photo&&!r.protectRoof&&Boolean(atlas?.rejected?.[r.id])&&shape!=='special';
        const roofAxis=regionalRoof?axes(p):null;
        const plate=pts=>{
          if(!photo&&!regionalRoof)return;
          const lifted=pts.map(q=>[q[0],q[1]+.055,q[2]]);
          if(photo){
            const a=lifted[0],b=lifted[1],c=lifted[2],p1=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]),p2=new T.Vector3(c[0]-a[0],c[1]-a[1],c[2]-a[2]);
            const normal=p1.cross(p2).normalize();if(normal.y<0)normal.negate();
            const fallback=r.roofAxes||=(axes(p)),pitch=Math.hypot(normal.x,normal.z);
            // Courses follow each physical roof plane. Metal panels run downslope.
            const tx=pitch>.025?normal.z/pitch:fallback.dx,tz=pitch>.025?-normal.x/pitch:fallback.dz;
            const finish=shape.includes('flat')?2:(r.surveyForm?.mono||shape==='lakeside gable'&&r.rand>.81)?1:0;
            const scale=finish===1?2.65:1.62;
            // The fraction carries each building's own roofing choice to the shader.
            const choice=reg==='winnipesaukee'?((r.rand*7.317)%1)*.4:0;
            courses=lifted.map(([x,y,z])=>[((x-r.x)*tx+(z-r.z)*tz)/scale,(-(x-r.x)*tz+(z-r.z)*tx)/(scale*Math.max(.43,normal.y)),finish+choice]);
            add('roof',lifted,0xffffff,uvRoof(r,lifted));courses=null;plates++;
          }
          else{
            const A=roofAxis,metal=r.kind==='outbuilding'||shape.includes('flat')||r.rand>.84;
            const scale=metal?3.1:2.15,uv=lifted.map(([x,y,z])=>[((x-A.cx)*A.dx+(z-A.cz)*A.dz)/scale,((z-A.cz)*A.dx-(x-A.cx)*A.dz)/scale]);
            const pigment=reg==='winnipesaukee'?(metal?[0x7d878c,0x8a8a86,0x55705f,0x84473b]:[0x6c6a66,0x55565a,0x404144,0x695647,0x556354,0x77746d])[Math.floor(((r.rand*7.317)%1)*(metal?4:6))]
              :metal?(r.rand>.68?0xafaba0:0xa3b0ac):[0xbcb7a8,0xb1ada4,0xb0a393,0xaab1aa][Math.min(3,Math.floor(r.rand*4))];
            add(metal?'roofMetal':'roofShingle',lifted,pigment,uv);details++;
          }
          triangles+=pts.length-2;
        };
        const land=shape==='survey'?r.roof:null;
        const cross=(x,z)=>land?-(x-land.center[0])*land.axis[1]+(z-land.center[1])*land.axis[0]:0;
        const roofY=(x,z)=>land?(land.measuredHeight?land.measuredHeight(x,z):h+land.rise*Math.max(0,1-Math.abs(cross(x,z))/land.halfWidth)):h;
        if(!r.surveyForm?.complete){
        if(shape==='lakeside gable'||shape==='lakeside flat'||shape==='hip'){
          const a=r.length/2+(shape==='hip'?.45:.38),b=r.width/2+(shape==='hip'?.45:.33),k=shape==='hip'?Math.max(.05,a-b*.85):a;
          const F=(u,v,y)=>point(r.F(u,v),y),z0=h+(shape==='hip'?0:-.10),top=h+r.rise+(shape==='hip'?0:.06);
          const A=F(-a,-b,z0),B=F(a,-b,z0),C=F(a,b,z0),D=F(-a,b,z0),E=F(-k,0,top),G=F(k,0,top);
          plate([A,B,G,E]);plate([D,C,G,E]);if(k<a){plate([B,C,G]);plate([D,A,E]);}
          if(shape==='lakeside gable'&&!r.protectRoof){
            // Fold a ridge cap over both measured roof planes. Keep its edges
            // against the slope even on tiny outbuildings.
            const capWidth=Math.min(.19,b*.085),slope=(top-z0)/b;
            for(const side of [-1,1]){
              const z=side*capWidth;
              decorate('solid',[F(-a,z,top+.08-capWidth*slope),F(a,z,top+.08-capWidth*slope),F(a,0,top+.12),F(-a,0,top+.12)],0x958d7d);
            }
            if(r.kind==='lakeside'&&r.width>4.8){
              // Match the native stack center and cap height in lakeside.js.
              // Model the apron flashing and bonded masonry around that stack.
              const u=r.length*(r.rand*.39-.20),v=r.width*.15;
              const cap=h+r.rise*(1-2*Math.abs(v)/r.width)+1.42;
              const corners=[[-.357,-.425],[.357,-.425],[.357,.425],[-.357,.425]];
              const stack=corners.map(([x,z])=>F(u+x,v+z,top-Math.abs(v+z)*slope+.13));
              const apron=corners.map(([x,z])=>F(u+x*1.85,v+z*1.70,top-Math.abs(v+z*1.70)*slope+.095));
              for(let edge=0;edge<4;edge++){
                const next=(edge+1)%4,upper=j=>F(u+corners[j][0],v+corners[j][1],cap-.175);
                decorate('solid',[apron[edge],apron[next],stack[next],stack[edge]],0x94958a);
                decorate('brick',[stack[edge],stack[next],upper(next),upper(edge)],0xdac8b1,[[0,0],[.38,0],[.38,.82],[0,.82]]);
              }
            }
          }
        }else if(shape==='gable'&&p.length===4){
          const j=distance(p[0],p[1])>=distance(p[0],p[3])?1:3;const [a,b,c,d]=[p[0],p[j],p[2],p[4-j]];
          const e=point(mean([a,d]),h+r.rise),f=point(mean([b,c]),h+r.rise);plate([point(a,h),point(b,h),f,e]);plate([point(d,h),point(c,h),f,e]);
        }else if(shape==='flat'){
          const tris=T.ShapeUtils.triangulateShape(p.map(([x,z])=>new T.Vector2(x,z)),[]);
          for(const tri of tris)plate(tri.map(i=>point(p[i],h)));
        }else if(land){
          for(const sign of [-1,1]){let a=p.at(-1),fa=sign*cross(...a);const poly=[];
            for(const b of p){const fb=sign*cross(...b);if((fa>0)!==(fb>0)){const t=fa/(fa-fb);poly.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);}if(fb>0)poly.push(b);a=b;fa=fb;}
            if(poly.length>2){const tris=T.ShapeUtils.triangulateShape(poly.map(([x,z])=>new T.Vector2(x,z)),[]);for(const t of tris)plate(t.map(i=>point(poly[i],roofY(...poly[i]))));}
          }
        }
        }
        // Lidar residuals retain only the contiguous pieces that rise above the
        // native roof. Lower returns leave the existing watertight roof in place.
        r.measuredFacets=0;
        const scan=profileData[r.id];
        if(scan&&(!r.surveyForm||!r.surveyForm.complete)&&(land||shape==='hip')&&!r.protectRoof&&photo){
          const measured=scan.p,indices=scan.i,offset=scan.o,verts=[],supported=[],edge=new Map();
          let minShape;
          if(land)minShape=roofY;
          else{const dx=r.F(1,0)[0]-r.x,dz=r.F(1,0)[1]-r.z;
            minShape=(x,z)=>{const a=r.length/2+.45,b=r.width/2+.45,k=Math.max(.05,a-b*.85),u=Math.abs((x-r.x)*dx+(z-r.z)*dz),v=Math.abs(-(x-r.x)*dz+(z-r.z)*dx);
              return h+r.rise*Math.max(0,Math.min(1-v/b,(a-u)/Math.max(.05,a-k)));};
          }
          for(let j=0;j<measured.length;j+=3){const x=offset[0]+measured[j]/100,z=offset[1]+measured[j+2]/100,native=minShape(x,z),level=base+measured[j+1]/100,d=level-native;
            // Beyond this envelope tree tops and neighboring features cannot
            // be distinguished from an ordinary roof by 1 m returns alone.
            supported.push(d>.18&&d<4.0);verts.push([x,native+(d>.18&&d<4.0?d:0),z]);}
          if(supported.filter(Boolean).length>=3){
            const tris=[];for(let j=0;j<indices.length;j+=3){const a=indices[j],b=indices[j+1],c=indices[j+2];if(!supported[a]&&!supported[b]&&!supported[c])continue;
              const triangle=[verts[a],verts[b],verts[c]];plate(triangle);tris.push(triangle);r.measuredFacets++;
              for(const [u,v] of [[a,b],[b,c],[c,a]]){const key=Math.min(u,v)+','+Math.max(u,v);if(edge.has(key))edge.delete(key);else edge.set(key,[u,v]);}
            }
            for(const [u,v] of edge.values()){const a=verts[u],b=verts[v],ya=minShape(a[0],a[2]),yb=minShape(b[0],b[2]);if(a[1]-ya<.085&&b[1]-yb<.085)continue;
              decorate('boards',[[a[0],ya,a[2]],[b[0],yb,b[2]],b,a],0xd5cbb4,[[0,0],[distance([a[0],a[2]],[b[0],b[2]])/1.85,0],[distance([a[0],a[2]],[b[0],b[2]])/1.85,(b[1]-yb)/1.85],[0,(a[1]-ya)/1.85]]);
            }
            if(r.measuredFacets&&!r.scannedTriangles)r.scannedTriangles=tris;
          }
        }
        if(r.surveyForm){
          const form=r.surveyForm;
          for(const tri of form.faces)plate(tri.map(q=>point(q,form.height(q))));
        }
        const civic=r.kind==='brick'||r.kind==='theatre',domestic=r.kind==='house'||r.kind==='lakeside'||r.kind==='resort outbuilding'||r.kind==='measured shore';
        // Fascias, soffits and sheet-metal drip edges are separate surfaces. Use
        // measured plan returns, including the re-entrant corners on lakefronts.
        const compact=Math.abs(area(p))<54,frontRun=p.map((a,i)=>distance(a,p[(i+1)%p.length]));
        const longest=frontRun.indexOf(Math.max(...frontRun));
        for(let i=0;i<p.length;i++){
          const a=p[i],b=p[(i+1)%p.length],L=frontRun[i];if(L<.55)continue;
          const dx=(b[0]-a[0])/L,dz=(b[1]-a[1])/L,nx=ccw*dz,nz=-ccw*dx;
          let upperBand=null;
          const P=(u,y,n)=>{
            if(!upperBand)return [a[0]+dx*u+nx*n,y,a[1]+dz*u+nz*n];
            const [first,last]=upperBand,t=u/L;
            return [first[0]+(last[0]-first[0])*t+nx*n,y,first[1]+(last[1]-first[1])*t+nz*n];
          };
          const face=(m,l,rr,lo,hi,offset,c)=>decorate(m,[P(l,lo,offset),P(rr,lo,offset),P(rr,hi,offset),P(l,hi,offset)],c);
          if(shape==='special')continue;
          const rand=r.rand,H=h-base;
          const quad=(mat,l,rr,lo,hi,offset,c,uv)=>decorate(mat,[P(l,lo,offset),P(rr,lo,offset),P(rr,hi,offset),P(l,hi,offset)],c,uv);
          const frontProtected=civic&&photoFronts.has(b.join(',')),lakeProtected=Boolean(r.keepFront);
          // Finish boards stop on the measured plane. Original corner posts,
          // registered commercial fronts, doors and window hardware stay proud.
          const coast=r.kind==='lakeside'||r.kind==='measured shore',house=r.kind==='house',resort=r.kind==='resort outbuilding';
          const dwelling=(house||coast||resort)&&!lakeProtected,industrial=r.kind==='hall',flat=shape==='flat'||shape==='lakeside flat';
          const brickFront=civic&&!frontProtected;
          const painted=reg==='moosehead'?[0xf2e3c8,0x73806f,0x975a46,0xb2b4a4,0x788991,0xc1ad91]:reg==='dixville'?[0xeadfbe,0xe7e0cb,0xb2ac9b,0xccc4b5,0xb5ad95,0xd2bd9f]:[0xe9d9b9,0xc0c6b7,0x80938f,0x9d694f,0xafb5b1,0xc4ac83];
          const bodyColor=painted[Math.min(painted.length-1,Math.floor(rand*painted.length))];
          const isShake=dwelling&&!resort&&!flat&&(r.rand>.74||(reg==='moosehead'&&r.rand>.50));
          const walls=!r.keepFront&&(dwelling||industrial||brickFront||r.kind==='outbuilding')&&H>1.5;
          // Courses follow world height at their real size: 185 mm lap
          // boards and 98 mm brick, in step with the drawn joints.
          const metre=m=>m==='boards'?1.85:2.35;
          const course=(m,y)=>y/metre(m)+(m==='boards'?.0676:m==='brick'?.0215:0.);
          // Walls see less sky under an eave and less light at the ground.
          const dim=(hex,k)=>shadeTone.setHex(hex).multiplyScalar(k).getHex();
          const clad=(m,l,rr,lo,hi,offset,c)=>{
            const rows=hi-lo>1.3?[[lo,.68],[lo+.45,1],[hi-.5,1],[hi,.55]]:[[lo,.68],[hi,.62]];
            for(let k=1;k<rows.length;k++){
              const [y0,f0]=rows[k-1],[y1,f1]=rows[k],a=dim(c,f0),b=dim(c,f1);
              quad(m,l,rr,y0,y1,offset,[a,a,b,b],[[l/metre(m),course(m,y0)],[rr/metre(m),course(m,y0)],[rr/metre(m),course(m,y1)],[l/metre(m),course(m,y1)]]);
            }
          };
          if(walls){
            r.fullWalls=true;
            const useBrick=brickFront||(industrial&&H>6&&rand<.32),mat=useBrick?'brick':isShake?'shakes':'boards';
            // A photograph of aged cedar retains its own brown hue. Other
            // painted surfaces use a body color selected once for the building.
            const tint=useBrick?(rand>.5?0xf0dfc7:0xe1c5b3):isShake?0xe4d9c4:industrial?(rand<.33?0xc0bbae:0xd0cebd):bodyColor;
            const lo=base+(dwelling?.23:.14),hi=h-.18;
            if(hi>lo)clad(mat,.015,L-.015,lo,hi,.028,tint);
            const edge=dwelling?.14:.10;
            if(H>5&&dwelling&&L>5){const band=base+Math.min(3.14,H*.55);face('solid',.01,L-.01,band-.06,band+.06,.05,0xded6bf);}
            for(const u of [edge*.5,L-edge*.5])if(L>1.2)face('solid',u-edge/2,u+edge/2,lo,hi,.065,0xd5cdbc);
            // The centre’s mill fronts already carry their own projecting piers.
            if(industrial&&L>8&&!(reg==='surry'&&Math.hypot(r.x-1933,r.z-4530)<560&&L>9&&H>4.5)){
              const count=Math.min(16,Math.max(2,Math.round(L/(7+rand*2))));
              for(let j=0;j<=count;j++){const u=.22+(L-.44)*j/count;face('solid',u-.14,u+.14,lo,h-.23,.16,0xaaa99a);}
            }
          }
          if(r.surveyForm){
            const form=r.surveyForm;upperBand=[form.wallRing[i],form.wallRing[(i+1)%p.length]];
            // The added storey wraps the native roof overhang. Close the
            // exposed underside back to the original wall, including corners.
            const framed=form.complete&&dwelling&&!frontProtected&&L>2.4;
            const ceiling=u=>{const q=P(u,0,0);return form.height([q[0],q[2]]);};
            if(framed){
              const underside=h-.14;
              decorate('solid',[point(a,underside),point(b,underside),P(L,underside,0),P(0,underside,0)],pal.shadow);
              face('solid',0,L,underside,h+.05,.052,pal.soffit);
              face('solid',0,L,h+.05,h+.115,.063,pal.lead);
              for(const u of [0,L-.18]){
                const top=Math.min(ceiling(u),ceiling(u+.18))-.09;
                if(top>h+.115)face('solid',u,u+.18,h+.115,top,.068,pal.soffit);
              }
            }
            // The virtual form is continuous. Its edge intersections provide true
            // gable and hip returns along this surveyed exterior wall.
            const stations=[0,L];
            for(let f=0;f<form.planes.length;f++)for(let j=f+1;j<form.planes.length;j++){
              const A=form.planes[f](a)-form.planes[j](a),B=form.planes[f](b)-form.planes[j](b);
              if(A*B<0)stations.push(L*A/(A-B));
            }
            stations.sort((a,b)=>a-b);
            for(let j=0;j+1<stations.length;j++){
              const l=stations[j],rr=stations[j+1];if(rr-l<.015)continue;
              const low=h-.14,yl=Math.max(low,ceiling(l)),yr=Math.max(low,ceiling(rr));
              const wall=brickFront?'brick':isShake?'shakes':'boards';
              const palette=brickFront?(r.rand>.5?0xf0dfc7:0xe1c5b3):isShake?0xe4d9c4:industrial?(r.rand<.33?0xc0bbae:0xd0cebd):bodyColor;
              if(Math.max(yl,yr)>low+.03)decorate(wall,[P(l,low,.035),P(rr,low,.035),P(rr,yr,.035),P(l,yl,.035)],palette,[[l/metre(wall),course(wall,low)],[rr/metre(wall),course(wall,low)],[rr/metre(wall),course(wall,yr)],[l/metre(wall),course(wall,yl)]]);
              decorate('solid',[P(l,yl-.12,.05),P(rr,yr-.12,.05),P(rr,yr+.03,.05),P(l,yl+.03,.05)],pal.soffit);
              if(framed&&Math.min(yl,yr)>h+.4){
                decorate('solid',[P(l,yl-.24,.044),P(rr,yr-.24,.044),P(rr,yr-.12,.044),P(l,yl-.12,.044)],pal.shadow);
                decorate('solid',[P(l,yl-.12,.05),P(rr,yr-.12,.05),P(rr,yr-.12,.099),P(l,yl-.12,.099)],pal.cedar);
                decorate('solid',[P(l,yl-.12,.099),P(rr,yr-.12,.099),P(rr,yr-.046,.099),P(l,yl-.046,.099)],pal.wood);
              }
            }
            // An entire additional storey can continue existing registered bay
            // stations. Partial slopes and unfenestrated industrial walls stay closed.
            const central=reg==='surry'&&Math.hypot(r.x-1933,r.z-4530)<560;
            if(!frontProtected&&!lakeProtected&&L>4.6&&(dwelling||brickFront||industrial&&central)){
              const count=Math.min(20,Math.max(1,house?(central?Math.round(L/4.25):Math.floor(L/3.8)):industrial?Math.round(L/4.96):Math.floor(L/3.45)));
              for(let col=0;col<count;col++){
                const u=(col+.5)*L/count,peak=form.height([a[0]+u*dx,a[1]+u*dz]);
                if(framed){
                  // Fit the head and both jambs below the actual pitch. A
                  // clerestory can fit at the low end of a mono-pitch roof.
                  const short=ceiling(u)-h<2.45;
                  const width=Math.min(short?1.17:1.76,L/count*.52),half=width*.5;
                  const room=Math.min(ceiling(u-half-.14),ceiling(u+half+.14));
                  const sill=h+(short?.36:.55),span=Math.min(1.83,room-sill-.43);
                  if(span<.73)continue;
                  const head=sill+span;
                  light(u,sill+span/2,width,span,col+9);
                  face('solid',u-.036,u+.036,sill+.07,head-.07,.078,0xdbcdb7);
                  const rail=head-span*.35;
                  face('solid',u-half+.08,u+half-.08,rail-.038,rail+.038,.079,pal.soffit);
                  face('solid',u-half-.08,u+half+.08,head,head+.104,.089,pal.soffit);
                  if(span>1.18&&L/count>width+1.46){
                    const shade=rand>.6?0x435559:0x645142;
                    for(const sign of [-1,1]){
                      const middle=u+sign*(half+.33);
                      face('timber',middle-.22,middle+.22,sill,head,.061,shade);
                      for(const y of [sill+.14,head-.24])
                        face('solid',middle-.22,middle+.22,y,y+.098,.086,0x625b4a);
                    }
                  }
                  continue;
                }
                if(peak-h<2.60||industrial&&((col+Math.round(rand*12))%9===0))continue;
                const width=Math.min(industrial?1.75:1.33,L/count*.47),cy=h+1.36;
                light(u,cy,width,1.47,col+9);
                face('solid',u-width*.39,u+width*.39,cy-.032,cy+.032,.095,0xb8b5a5);
                face('solid',u-.029,u+.029,cy-.57,cy+.57,.095,0xc4bdae);
              }
            }
            upperBand=null;
          }
          const gabled=shape==='gable'||shape==='lakeside gable';
          if(reg==='moosehead'&&gabled&&dwelling&&L>4.6&&H>2.62&&L<24){
            // Project trim at the wall corners and cap the water table
            // below the sills. Leave original window and door recesses clear.
            const rim=0xdaceb7;
            for(const u of [.145,L-.145]){
              face('solid',u-.075,u+.075,base+.21,h-.18,.078,rim);
              for(const side of [-1,1]){
                const v=u+side*.075;
                decorate('solid',[P(v,base+.21,.045),P(v,h-.18,.045),P(v,h-.18,.078),P(v,base+.21,.078)],0x938475);
              }
            }
            face('timber',.04,L-.04,base+.165,base+.32,.08,0xa38b70);
            decorate('solid',[P(0,base+.36,.045),P(L,base+.36,.045),P(L,base+.32,.105),P(0,base+.32,.105)],rim);
          }
          if(!r.surveyForm?.complete&&gabled&&dwelling&&p.length===4&&L<Math.max(...frontRun)*.88&&r.rise>.58&&L>=3.5){
            const rise=r.rise,top=h+rise,mid=L*.5,shade=rand>.49?0xc6bba2:bodyColor;
            const gm=isShake?'shakes':'boards';
            decorate(gm,[P(0,h-.08,.041),P(L,h-.08,.041),P(mid,top-.075,.041)],shade,[[0,course(gm,h-.08)],[L/metre(gm),course(gm,h-.08)],[mid/metre(gm),course(gm,top-.075)]]);
            for(const u of [0,L]){
              decorate('solid',[P(u,h-.16,.115),P(mid,top-.16,.115),P(mid,top+.075,.115),P(u,h+.075,.115)],0xd3cab4);
              if(shape==='lakeside gable'&&L>5.3){
                // Return the gable trim to the outermost pitch, inside the
                // 38 cm native overhang. Expose its shaded underside in a bank.
                decorate('solid',[P(u,h-.16,.04),P(mid,top-.16,.04),P(mid,top-.16,.35),P(u,h-.16,.35)],pal.shadow);
                decorate('solid',[P(u,h-.16,.35),P(mid,top-.16,.35),P(mid,top+.05,.35),P(u,h+.05,.35)],pal.soffit);
              }
            }
            if(rise>1.65&&L>5.3){const y=h+rise*.41,w=Math.min(.6,L*.065);face('solid',mid-w,mid+w,y-.26,y+.38,.085,0xacaa98);
              face('solid',mid-w+.08,mid+w-.08,y-.20,y+.30,.109,0x676b60);for(let j=0;j<3;j++)face('solid',mid-w+.07,mid+w-.07,y-.13+j*.13,y-.09+j*.13,.13,0xa9aa99);}
          }
          function light(u,cy,w,hh,num){
            // One joiner's sizes and paint per house; each room lit its own way.
            const lake=reg==='winnipesaukee';
            if(lake){w*=.82+.26*((rand*13.7)%1);hh*=.86+.14*((rand*7.9)%1);}
            if(w<.65||hh<.61||u-w/2<.05||u+w/2>L-.05)return;
            const v=(Math.floor(rand*16)+num*3+i*5)%16,col=v%4,row=Math.floor(v/4),l=(col+.02)/4,rgt=(col+.98)/4,t=1-(row+.02)/4,bot=1-(row+.98)/4;
            const t0=cy-hh/2,t1=cy+hh/2,hal=w/2;
            // Physical reveal between the exterior casing and the inset reflective glass.
            // The native sash stays in front of the glazing where its trim is built in 3D.
            const left=u-hal+w*.106,right=u+hal-w*.108,low=t0+hh*.107,high=t1-hh*.097;
            // Only eleven centimetres separate a surveyed upper wall and
            // its drip line. Keep the sill under the registered roof outline.
            const upper=upperBand&&r.surveyForm.complete&&dwelling;
            const rebate=upper?.046:.07,casing=upper?.073:.13,sillLip=upper?.103:.17;
            const sillBack=upper?t0:t0-.07,sillFront=upper?t0-.025:t0-.07;
            const room=(rand*57.31+num*.618+i*.3797+cy*.117)%1;
            face('glass',left,right,low,high,rebate,!lake?0x465454:room<.08?0xd8b276:room<.20?0xaeb0a6:room<.40?0x66787f:room<.72?0x3c4648:0x262d31);
            for(const side of [left,right])decorate('solid',[P(side,low,rebate),P(side,high,rebate),P(side,high,casing),P(side,low,casing)],0xb7aa91);
            decorate('solid',[P(left,high,rebate),P(right,high,rebate),P(right,high,casing),P(left,high,casing)],0x888474);
            quad('panes',u-hal,u+hal,t0,t1,casing,lake?[0xf2efe5,0xf2efe5,0xf2efe5,0xe4d6b6,0x7f9a86,0xa96355,0x767c80][Math.floor(((rand*29.3)%1)*7)]:0xf2efe5,[[l,bot],[rgt,bot],[rgt,t],[l,t]]);
            decorate('solid',[P(u-hal-.09,sillBack,rebate),P(u+hal+.09,sillBack,rebate),P(u+hal+.09,sillFront,sillLip),P(u-hal-.09,sillFront,sillLip)],0xcfbf9e);
            face('solid',u-hal-.09,u+hal+.09,sillFront-(upper?.084:.07),sillFront,sillLip,0x9b9685);r.windowLights=(r.windowLights||0)+1;
          }
          if(!lakeProtected&&L>=4&&!frontProtected){
            if(brickFront&&H>5.4){const levels=Math.max(1,Math.round((H-3.2)/3.05)),stride=(H-3.55)/levels,count=Math.max(2,Math.round(L/3.24));
              for(let f=0;f<levels;f++){const low=3.75+f*stride,high=Math.min(H-.42,low+stride*.65);for(let j=0;j<count;j++)light((j+.5)*L/count,base+(low+high)/2,Math.min(1.03,L/count*.53)*(.9+rand*.18)+.14,high-low+.12,j+f);}
            }else if(house){const central=Math.hypot(r.x-1933,r.z-4530)<560;const count=central?Math.min(18,Math.max(1,Math.round(L/4.25))):Math.max(1,Math.floor(L/3.8));
              if(!central||L>=4.8)for(let j=0;j<count;j++)light((j+.5)*L/count,base+(central?2.005:Math.min(H*.52,2.25)),central?1.36:1.46,1.66,j);
            }else if(coast&&!land){const long=i%2===0,rows=Math.max(1,Math.min(long?14:6,Math.floor(L/(long?3.85:3.4)))),floors=long?Math.max(1,Math.min(3,Math.round(H/3.1))):1;
              for(let f=0;f<floors;f++)for(let j=0;j<rows;j++){const u=(j+.5)*L/rows,sign=i===0?-1:1,localU=i===2?(L/2-u):(u-L/2);
                if(long&&f===0&&sign===(rand>.5?1:-1)&&Math.abs(localU-r.length*.18)<1.44)continue;
                light(u,base+(long?.58+(f+.32)*H/floors:1.68),Math.min(long?1.85:1.42,L/rows*(long?.50:.46))+.13,(long?Math.min(1.60,H/floors*.53):1.37)+.14,j+f);}
            }else if(land){const rows=Math.max(1,Math.min(12,Math.floor(L/3.45))),floors=Math.max(1,Math.min(3,Math.round(H/3)));
              for(let f=0;f<floors;f++)for(let j=0;j<rows;j++){if(f===0&&i===longest&&j===Math.floor(rows*.55))continue;light((j+.5)*L/rows,base+(f+.52)*H/floors,Math.min(1.55,L/rows*.5)+.14,Math.min(1.57,H/floors*.50)+.13,j+f);}
            }else if(resort){const wallHeight=H+1.5,floors=Math.max(1,Math.round(wallHeight/3.25)),rows=Math.max(1,Math.round(L/3.1));
              for(let f=0;f<floors;f++)for(let j=0;j<rows;j++)light((j+.5)*L/rows,base-1.5+(f+.52)*wallHeight/floors,Math.min(L/rows*.59,1.68)+.17,Math.min(wallHeight/floors*.63,2.05)+.17,j+f);
            }
          }
          // Articulated roof and posts over an existing documented lake
          // entrance. The new roof rests on the original porch, where present.
          const front=i===(rand>.5?2:0),lakeDeck=!r.keepFront&&r.kind==='lakeside'&&shape==='lakeside gable'&&front&&r.width>6&&r.length>9&&rand>.32;
          const landDeck=land&&i===longest&&L>8.5&&L<32&&!lakeProtected&&H>=2.8&&H<9&&rand>.30;
          const keeneEntry=house&&atlas.streetEdges?.[r.id]===i&&L>=6&&L<27&&H>=3.2;
          if(lakeDeck||landDeck||keeneEntry){
            const cols=Math.max(1,Math.min(12,Math.floor(L/3.45)));
            const u=lakeDeck?(i===2?.32:.68)*L:landDeck?(Math.floor(cols*.55)+.5)*L/cols:L*(rand>.5?.48:.52);
            const width=lakeDeck?Math.min(r.length*.50,5.5):Math.min(L*.49,rand>.72?5.55:3.2+rand*1.25),half=width/2,deep=lakeDeck?1.79:landDeck?1.55:1.72;
            const low=base+.26,edge=base+2.62,peak=Math.min(h+.14,edge+.69+Math.min(.46,width*.08));
            const x1=u-half,x2=u+half;

            if(x1>.35&&x2<L-.35&&peak>edge+.28){
              r.porch=true;
              if(!lakeDeck){decorate('timber',[P(x1,low,-.03),P(x2,low,-.03),P(x2,low,deep),P(x1,low,deep)],0xb3a488);
                face('solid',x1,x2,base-.10,low,deep,0x776c59);
                for(const pos of [x1+.17,x2-.17]){face('solid',pos-.08,pos+.08,low,edge,deep,0xe4d9bf);decorate('solid',[P(pos+.08,low,deep),P(pos+.08,low,deep-.15),P(pos+.08,edge,deep-.15),P(pos+.08,edge,deep)],0xacaa94);}
              }
              const margin=.20,back=-.09,fore=deep+.22;
              const shingled=(w,d)=>[[0,0],[w/2.43,0],[w/2.43,d/1.82],[0,d/1.82]],slateTone=reg==='winnipesaukee'?(rand>.55?0x4d4e52:0x5d5045):rand>.55?0x716f68:0x857c6e;
              if(rand>.46){decorate('roofShingle',[P(x1-margin,edge,back),P(u,peak,back),P(u,peak,fore),P(x1-margin,edge,fore)],slateTone,shingled(half+margin,fore-back));
                decorate('roofShingle',[P(u,peak,back),P(x2+margin,edge,back),P(x2+margin,edge,fore),P(u,peak,fore)],slateTone,shingled(half+margin,fore-back));
                decorate('boards',[P(x1-margin,edge,fore),P(x2+margin,edge,fore),P(u,peak,fore)],0xe5dcc7,[[0,course('boards',edge)],[width/1.85,course('boards',edge)],[width/3.7,course('boards',peak)]]);
                for(const v of [x1-margin,x2+margin])decorate('solid',[P(v,edge-.10,fore+.045),P(u,peak-.10,fore+.045),P(u,peak+.045,fore+.045),P(v,edge+.045,fore+.045)],0xe5dcc7);
              }else{decorate('roofShingle',[P(x1-margin,peak,back),P(x2+margin,peak,back),P(x2+margin,edge,fore),P(x1-margin,edge,fore)],slateTone,shingled(width+2*margin,fore-back));for(const v of [x1-margin,x2+margin])decorate('solid',[P(v,edge,back),P(v,edge,fore),P(v,peak,back)],0xd4c8ae);}
              face('solid',x1-margin,x2+margin,edge-.15,edge+.015,fore,0xdad2be);
              // Fit a glazed upper door panel and paired braces to the
              // existing entry. All pieces sit under the registered canopy.
              const threshold=lakeDeck?base:low;
              const glassLo=threshold+1.08,glassHi=threshold+1.79;
              face('solid',u-.361,u+.361,glassLo-.074,glassHi+.074,.225,pal.wood);
              face('glass',u-.298,u+.298,glassLo,glassHi,.24,0x374a4a);
              face('solid',u-.027,u+.027,glassLo,glassHi,.256,pal.soffit);
              const depth=lakeDeck?1.62:deep-.08;
              if(!lakeDeck){
                face('solid',x1,x2,edge-.17,edge,depth+.08,pal.soffit);
                decorate('solid',[P(x1,edge-.17,depth-.08),P(x2,edge-.17,depth-.08),P(x2,edge-.17,depth+.08),P(x1,edge-.17,depth+.08)],pal.shadow);
              }
              for(const end of [-1,1]){
                const post=end===-1?x1+.17:x2-.17,inner=post-end*.51;
                for(const v of [depth-.072,depth+.072])
                  decorate('solid',[P(post,edge-.74,v),P(inner,edge-.17,v),P(inner,edge-.036,v),P(post,edge-.52,v)],pal.wood);
                decorate('solid',[P(post,edge-.74,depth-.072),P(inner,edge-.17,depth-.072),P(inner,edge-.17,depth+.072),P(post,edge-.74,depth+.072)],pal.shadow);
              }
              if(!lakeDeck){const dw=.53;face('solid',u-dw-.13,u+dw+.13,low,low+2.02,.11,0xd6cfb9);face('timber',u-dw,u+dw,low+.03,low+1.94,.15,rand>.5?0x4f5c53:0x845c48);
                const st=Math.max(base-.3,Math.min(base+.03,ground(P(u,base,deep+.52)[0],P(u,base,deep+.52)[2])));
                decorate('stone',[P(u-.79,st+.08,deep),P(u+.79,st+.08,deep),P(u+.79,st+.08,deep+.58),P(u-.79,st+.08,deep+.58)],0xbcb7a3);}
              if(!r.projected)r.projected={ox:a[0],oz:a[1],dx,dz,nx,nz,u,half:half+margin,depth:fore,edge,peak,gable:rand>.46};
            }
          }

          const isGable=shape==='gable'||shape==='lakeside gable',actualEdge=isGable?L>=Math.max(...frontRun)*.88:true;
          const rim=(t,off)=>land?roofY(a[0]+dx*t+nx*off,a[1]+dz*t+nz*off):civic?h+.58:h;
          if(actualEdge&&!r.surveyForm?.complete){
            const over=land?.24:shape==='gable'?.24:shape==='hip'?.48:shape.startsWith('lakeside')?.36:.15,upper=shape.startsWith('lakeside')?-.10:0;
            const A=rim(0,over)+upper,B=rim(L,over)+upper;
            decorate('solid',[P(0,A-.14,over),P(L,B-.14,over),P(L,B+.016,over),P(0,A+.016,over)],civic?0x9c9482:pal.soffit);
            decorate('solid',[P(0,A-.14,over),P(L,B-.14,over),P(L,B-.14,-.04),P(0,A-.14,-.04)],pal.shadow);
            decorate('solid',[P(0,A+.022,over+.04),P(L,B+.022,over+.04),P(L,B+.022,-.06),P(0,A+.022,-.06)],civic?0xbdb9ae:pal.lead);
            if(L>7&&L<48&&!compact){const u=.55;face('solid',u-.034,u+.034,base+.22,Math.min(A,B)-.18,.085,0x8a8c84);}
          }
          // Do not put openings or house trim on utility shells, open gazebos,
          // or a bespoke/photo-registered commercial front.
          if(civic||compact||!domestic||L<4)continue;
          if(H>=2.3&&H<14){
            const dat=land?base+.12:base+.24;
            face('stone',.04,L-.04,Math.max(base-.21,dat-.4),dat,.075,pal.stone);
            face('solid',.03,L-.03,dat,dat+.09,.092,pal.wood);
            for(const u of [.09,L-.09])face('timber',Math.max(0,u-.085),Math.min(L,u+.085),dat+.08,h-.24,.07,0xd0c6ad);
          }
          // Shutters are tied to known native sash stations on the long walls
          // of full-sized four-sided houses; only alternate suitable façades.
          if(r.kind==='house'&&p.length===4&&L>8&&L<27&&r.rand>.45&&Math.hypot(r.x-1933,r.z-4530)>=560){
            const k=Math.max(1,Math.floor(L/3.8)),cy=base+Math.min(H*.52,2.25),shade=r.rand>.77?0x4e6056:0x626b6b;
            for(let c=0;c<k;c++){const u=(c+.5)*L/k;for(const dir of [-1,1]){
              const at=u+dir*.92;face('timber',at-.16,at+.16,cy-.72,cy+.72,.114,shade);for(const dy of [-.49,.45])face('solid',at-.16,at+.16,cy+dy,cy+dy+.06,.13,shade);
            }}
          }
          if(land&&i===longest&&L>9&&!land.measuredHeight){const cols=Math.max(1,Math.min(12,Math.floor(L/3.45))),u=(Math.floor(cols*.55)+.5)*L/cols;
            decorate('solid',[P(u-.83,base+.13,.12),P(u+.83,base+.13,.12),P(u+.83,base+.13,.72),P(u-.83,base+.13,.72)],pal.stone);
            face('solid',u-.83,u+.83,base-.05,base+.13,.72,pal.lead);
          }
        }
        if((shape==='lakeside gable')&&r.width>6&&r.length>9&&r.rand>.32){
          const F=(u,v,y)=>point(r.F(u,v),y),side=r.rand>.5?1:-1,u=r.length*.18,w=Math.min(r.length*.50,5.5),v=side*(r.width/2+1.62);
          for(const dir of [-1,1]){const lo=u+dir*w*.25;
            for(const h0 of [base+.52,base+1.06])decorate('timber',[F(lo-w*.20,v,h0),F(lo+w*.20,v,h0),F(lo+w*.20,v,h0+.072),F(lo-w*.20,v,h0+.072)],pal.soffit);
            for(let j=0;j<5;j++){const q=lo+(j-2)*w*.071;decorate('solid',[F(q-.028,v,base+.47),F(q+.028,v,base+.47),F(q+.028,v,base+1.12),F(q-.028,v,base+1.12)],pal.soffit);}
          }
        }
        if(shape==='special'){
          // Bespoke city, park and railway roofs keep their registered native
          // shape and photo. Their true triangles supply the enhanced edge here.
          for(const tri of r.facets||[]){const [a,b,c]=tri,ya=Math.min(a[1],b[1],c[1]);
            const pairs=[[a,b],[b,c],[c,a]];
            for(const [u,v] of pairs){const length=distance([u[0],u[2]],[v[0],v[2]]);if(length<1.5||Math.abs(u[1]-v[1])>.05||u[1]>ya+.1)continue;
              const drop=(p,h)=>[p[0],p[1]-h,p[2]];decorate('solid',[drop(u,.015),drop(v,.015),drop(v,.155),drop(u,.155)],pal.lead);
            }
          }
        }
        if(!probe)indexSolid(r);r.plates=plates;r.details=details;r.triangles=triangles;representations.push([r.id,r.group,r.kind,plates,details,triangles,Boolean(r.fullWalls),r.windowLights,Boolean(r.porch),r.measuredFacets||0]);
      }
      if(probe)return representations;
      const g=new T.Group();g.name='Eastern roofs and receivers '+cell.slot;
      for(const [m,b] of Object.entries(bins)){
        const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(b.p,3));if(b.course)geo.setAttribute('eastCourse',new T.Float32BufferAttribute(b.course,3));if(b.uv.length)geo.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2));if(b.c.length)geo.setAttribute('color',new T.Float32BufferAttribute(b.c,3));geo.computeVertexNormals();geo.computeBoundingSphere();const mesh=new T.Mesh(geo,mats[m]);mesh.name='Eastern '+m;mesh.receiveShadow=true;g.add(mesh);
      }return g;
    }
    // Exact roof edges for the small number of individually modelled structures.
    // All transforms, including the dam's rotated gatehouse and railway instances,
    // are taken from the game's native scene. Horizontal ground and roads fail
    // the wall-height and polygon tests.
    function findSpecialSurfaces(){
      const wants=Array.from(byId.values()).filter(r=>r.shape==='special'&&!r.shoreArchitecture&&!r.nativeArchitecture);if(!wants.length)return;
      for(const r of wants){r.facets=[];const xs=r.p.map(p=>p[0]),zs=r.p.map(p=>p[1]);r.box=[Math.min(...xs)-1.5,Math.min(...zs)-1.5,Math.max(...xs)+1.5,Math.max(...zs)+1.5];}
      scene.updateMatrixWorld(true);const temp=new T.Matrix4(),matrix=new T.Matrix4(),v=[new T.Vector3(),new T.Vector3(),new T.Vector3()];
      scene.traverse(m=>{
        if(!m.isMesh||!m.geometry?.attributes?.position)return;
        let a=m,ancestry='';while(a){ancestry+=' '+a.name;if(reg==='surry'&&Math.abs(a.position.x+1059)<.01&&Math.abs(a.position.z+2645)<.01)ancestry+=' gatehouse';a=a.parent;}
        const names=Array.isArray(m.material)?m.material:[m.material],map=names.map(m=>m?.map?.image?.currentSrc||m?.map?.image?.src||'').join(' ');
        const match=reg==='surry'?/Keene (church|roof|smooth)|gatehouse/.test(ancestry):reg==='dixville'?/Dixville Notch landmarks|Hale House|Hampshire House/.test(ancestry):/Weirs Beach and Alton Bay waterfronts|Town landing|gazebo|Wolfeboro|Meredith|Alton/.test(ancestry);
        if(!match)return;
        const pos=m.geometry.attributes.position,idx=m.geometry.index,count=idx?.count||pos.count;
        const env=/roof|shingle|tile|slate|stone|granite|shake|alton|concrete|cream|rail|white|smooth|trim/i.test(ancestry+' '+names.map(m=>m?.name||'').join(' ')+' '+map)||!map;
        if(!env)return;
        for(let instance=0;instance<(m.isInstancedMesh?m.count:1);instance++){
          if(m.isInstancedMesh){m.getMatrixAt(instance,temp);matrix.multiplyMatrices(m.matrixWorld,temp);}else matrix.copy(m.matrixWorld);
          for(let i=0;i<count;i+=3){for(let k=0;k<3;k++)v[k].fromBufferAttribute(pos,idx?idx.getX(i+k):i+k).applyMatrix4(matrix);
            const [a,b,c]=v,cx=(a.x+b.x+c.x)/3,cz=(a.z+b.z+c.z)/3,cy=(a.y+b.y+c.y)/3;
            const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,vx=c.x-a.x,vy=c.y-a.y,vz=c.z-a.z,ny=uz*vx-ux*vz;
            if(Math.abs(ny)<.08||Math.abs(ny)<.42*Math.hypot(uy*vz-uz*vy,ny,ux*vy-uy*vx))continue;
            for(const r of wants){const [l,n,e,s]=r.box;if(cx<l||cx>e||cz<n||cz>s||cy<r.base+1.75||cy>r.base+65||!inside(r.p,cx,cz))continue;r.facets.push(v.map(p=>p.toArray()));}
          }
        }
      });
    }
    function clearCell(cell){if(!cell.mesh)return;cell.mesh.removeFromParent();cell.mesh.traverse(o=>{if(o.isMesh)o.geometry.dispose();});cell.mesh=null;}
    let lastBuilt=null;
    const loaded=new Set(),reach=(renderer?.capabilities?.maxTextureSize<4096||window.matchMedia?.('(pointer: coarse)').matches)?440:720;
    function update(pos,z){const x=typeof pos==='number'?pos:pos?.x;z=typeof pos==='number'?z:pos?.z;if(!Number.isFinite(x)||!Number.isFinite(z))return;focus=[x,z];if(!finished||!enabled||disposed)return;
      if(lastBuilt&&Math.hypot(x-lastBuilt[0],z-lastBuilt[1])<38)return;lastBuilt=[x,z];
      const near=new Set();const [i,j]=[Math.floor(x/360),Math.floor(z/360)],radius=Math.ceil((reach+260)/360);
      for(let a=i-radius;a<=i+radius;a++)for(let b=j-radius;b<=j+radius;b++){
        const n=cells.get(a+','+b);if(!n||Math.hypot(n.cx-x,n.cz-z)>reach+255)continue;near.add(n);
        if(!n.mesh){n.mesh=geometryFor(n);root.add(n.mesh);loaded.add(n);}
      }
      for(const n of loaded)if(!near.has(n)&&Math.hypot(n.cx-x,n.cz-z)>reach+550){clearCell(n);loaded.delete(n);}
    }
    const stats={world:reg,sourceGroups:regionAudit.sources,registered:byId.size,nearDistanceMetres:reach,sourceAtlas:null};
    const api={group:root,stats,update,ready:null,
      setEnabled(on){enabled=Boolean(on);root.visible=enabled;if(enabled&&focus)update(...focus);},
      auditAll(){if(!finished)throw Error('Await the eastern building atlas before auditAll');const rows=[];for(const cell of cells.values())rows.push(...geometryFor(cell,true));return {world:reg,registered:byId.size,rendered:rows.filter(a=>a[5]>0).length,surveyedRoofs:rows.filter(a=>a[3]>0).length,withDimensionalDetail:rows.filter(a=>a[4]>0).length,fullWallExteriors:rows.filter(a=>a[6]).length,upgradedWindowAssemblies:rows.reduce((v,a)=>v+a[7],0),articulatedEntries:rows.filter(a=>a[8]).length,buildingLidarAdditions:rows.filter(a=>a[9]>0).length,buildingLidarFacets:rows.reduce((t,a)=>t+a[9],0),groups:regionAudit.sources,excluded:regionAudit.excluded,records:rows,facets:Object.fromEntries([...byId].filter(([_,r])=>r.shape==='special').map(([id,r])=>[id,r.facets?.length||0]))};},
      dispose(){disposed=true;if(world.clearance===clearFn)world.clearance=previousClearance;for(const n of loaded)clearCell(n);loaded.clear();root.removeFromParent();for(const m of Object.values(mats))m.dispose();mats.roof.map?.dispose();grain.dispose();masonry.dispose();for(const tex of facadeTextures.values())tex.dispose();delete scene.userData.easternBuildings;}
    };
    scene.userData.easternBuildings=api;world.clearance=clearFn;
    api.ready=Promise.all([fetch(window.aerieAssetURL?.(assetBase+reg+'-roofs.json')||assetBase+reg+'-roofs.json').then(r=>{if(!r.ok)throw Error('Eastern roof lookup '+r.status);return r.json()}),new T.TextureLoader().loadAsync(assetBase+reg+'-survey-roofs.webp'),reg==='surry'?Promise.resolve({}):fetch(window.aerieAssetURL?.(assetBase+reg+(reg==='dixville'?'-lidar':'-profiles')+'.json')||assetBase+reg+(reg==='dixville'?'-lidar':'-profiles')+'.json').then(r=>{if(!r.ok)throw Error('Eastern roof profile '+r.status);return r.json()})]).then(([index,texture,profiles])=>{
      if(disposed){texture.dispose();return api;}
      atlas=index;profileData=profiles;
      const forms=index.measuredForms||{};
      for(const [id,model] of Object.entries(forms)){
        const r=byId.get(id);if(r&&!r.protectRoof&&!r.keepFront&&r.shape!=='special'){r.surveyForm=makeSurveyForm(r,model);indexSolid(r);}
      }
      stats.surveyedRoofForms=Object.keys(forms).length;stats.lidarCandidateCount=Object.keys(profiles).length;stats.sourceAtlas=Object.keys(index.entries).length;texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=Math.min(8,renderer?.capabilities?.getMaxAnisotropy?.()||1);mats.roof.map=texture;mats.roof.needsUpdate=true;
      findSpecialSurfaces();finished=true;if(focus)update(...focus);return api;
    });
    return api;
  };
})();
