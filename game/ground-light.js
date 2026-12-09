// Terrain normals, horizon visibility and the photographed material all use metres
// in the world's east/up/south coordinates. The lake mirror uses the same shader.
window.aerieGroundLight=`
  uniform vec4 groundNearRect,groundFarRect,groundNearWindow,groundScanRect;
  uniform vec3 groundScanMetres;
  vec3 aerieTerrainNormal(vec2 encoded){
    vec2 a=encoded*2.-1.;
    return normalize(vec3(a.x,max(.001,1.-abs(a.x)-abs(a.y)),a.y));
  }
  vec4 aerieTerrainField(vec2 xz){
    vec2 uv=clamp(landscapeUV(xz),.0008,.9992);
    vec4 far=texture2D(landscapeSheet,groundFarRect.xy+uv*groundFarRect.zw);
    vec2 local=(xz-groundNearWindow.xy)*groundNearWindow.zw;
    vec2 edge=min(local,1.-local)/groundNearWindow.zw;
    float close=smoothstep(0.,85.,min(edge.x,edge.y));
    if(close>0.){
      vec4 fine=texture2D(landscapeSheet,groundNearRect.xy+clamp(local,.001,.999)*groundNearRect.zw);
      far=mix(far,fine,close);
    }
    return far;
  }
  vec2 aerieScanUV(vec2 p){
    return .005+.99*(1.-abs(2.*fract(p*.5)-1.));
  }
  void aerieReadScan(vec2 st,float slot,out vec3 tone,out vec3 shading){
    vec2 uv=aerieScanUV(st);
    vec4 colour=texture2D(landscapeSheet,groundScanRect.xy+(vec2(slot,0.)+uv)*groundScanRect.zw);
    vec3 normal=texture2D(landscapeSheet,groundScanRect.xy+(vec2(slot,1.)+uv)*groundScanRect.zw).rgb;
    vec2 direction=vec2(1.)-2.*mod(floor(st),2.);
    tone=colour.rgb*2.;
    shading=vec3((normal.rg*2.-1.)*direction,normal.b);
  }
  vec3 aerieRelightGround(vec3 old,vec3 p,vec3 n,vec3 sun,vec3 previousLight,vec3 raw,float coverage,
                         float protectedWeight,float woody,float closure,float shore,float distanceToEye){
    if(coverage<.001||groundFarRect.z<=0.)return old;
    vec4 site=aerieTerrainField(p.xz);
    vec3 face=aerieTerrainNormal(site.rg);
    float skyView=clamp((site.a-.52)/.48,0.,1.);
    float meet=smoothstep(-.20,.75,dot(face,n));
    vec3 measured=normalize(mix(n,face,.53+.45*meet));
    float slope=1.-max(0.,measured.y);
    float forest=clamp(max(closure,.65*woody),0.,1.);
    float ridge=smoothstep(.13,.62,slope);
    float beach=shore*(1.-smoothstep(.15,.65,slope));
    vec3 colour=vec3(1.);float occlusion=1.;
    if(groundScanRect.z>0.&&distanceToEye<6200.){
      // The two projections keep photograph scale on both the floor and steep
      // faces. Variation spans several capture widths and is continuous in space.
      vec2 groundPlane=vec2(.91*p.x+.41*p.z,-.41*p.x+.91*p.z);
      vec2 wall=vec2(.82*p.x-.57*p.z,-p.y+.21*p.x+.16*p.z);
      vec2 rock=mix(groundPlane,wall,smoothstep(.18,.68,slope));
      vec2 warp=vec2(sin(.0081*p.x+.0032*p.z)+.46*sin(.0137*p.z),
                     sin(.0053*p.z-.0071*p.x)+.39*sin(.0183*p.x));
      vec3 rockTone,rockN,lowTone,lowN;
      aerieReadScan(rock/groundScanMetres.x+warp*.19,0.,rockTone,rockN);
      float deposited=clamp(max(beach,.53*ridge+.40*smoothstep(.04,.23,slope))*(1.-.55*forest),0.,1.);
      vec2 uvFlat=groundPlane+vec2(.095*p.y,.17*p.y);
      vec3 looseTone,looseN,soilTone,soilN;
      aerieReadScan(uvFlat/groundScanMetres.y+warp*.23+vec2(.37,.71),1.,looseTone,looseN);
      aerieReadScan(uvFlat/groundScanMetres.z-warp*.16+vec2(.28,.17),2.,soilTone,soilN);
      lowTone=mix(soilTone,looseTone,deposited);lowN=mix(soilN,looseN,deposited);
      float bed=clamp(ridge*(1.-.77*forest),0.,1.);
      colour=mix(lowTone,rockTone,bed);vec3 micro=mix(lowN,rockN,bed);
      float detail=(1.-smoothstep(700.,6200.,distanceToEye))*(1.-.70*forest);
      colour=mix(vec3(1.),clamp(colour,vec3(.34),vec3(1.78)),detail);
      vec3 tangent=vec3(.91,0.,.41);tangent=normalize(tangent-measured*dot(tangent,measured));
      vec3 across=normalize(cross(tangent,measured));
      measured=normalize(measured+(tangent*micro.x+across*micro.y)*(.54+.46*bed)*detail);
      occlusion=mix(1.,micro.z,.67*detail);
    }
    vec3 skyAxis=normalize(vec3(-sun.x*.65,1.,-sun.z*.65));
    float underSky=(.46+.54*max(0.,dot(measured,skyAxis)))*(.38+.62*skyView);
    float beam=max(0.,dot(measured,sun))*site.b;
    vec3 observed=landscapeSky*(.16+.98*underSky)*occlusion+landscapeBeam*(.035+1.58*beam);
    vec3 relative=clamp((observed+vec3(.12))/(previousLight+vec3(.12)),vec3(.58),vec3(1.53));
    float l=dot(colour,vec3(.24,.61,.15));
    vec3 mineral=vec3(l)*mix(vec3(1.),colour/max(.05,l),.30);
    vec3 albedo=pow(max(raw,vec3(.003)),vec3(2.2));
    vec3 photographic=albedo*observed;
    float sideWall=smoothstep(.21,.68,slope);
    float photoWeight=(.32+.14*forest)*(1.-.73*sideWall)*(1.-.75*smoothstep(450.,2400.,distanceToEye));
    vec3 substrate=mix(old*relative,photographic,photoWeight);
    vec3 physical=substrate*pow(max(vec3(.035),mineral),vec3(1.52));
    // Ground already carries registered aerial colour. A small diffuse component
    // preserves terrain form in shadow without tinting the lake or the sky.
    vec3 bounce=pow(max(raw,vec3(.001)),vec3(2.2))*landscapeSky*.07*(1.-site.b)*(.35+.65*skyView);
    float strength=coverage*protectedWeight*(.82-.40*forest)*mix(1.,.38,smoothstep(800.,3000.,distanceToEye));
    return mix(old,physical+bounce,strength);
  }
`;
