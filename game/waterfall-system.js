// Travel time is integrated once along the surveyed bed. The descending ropes,
// impact fan, airborne spray and the first wave leaving the pool share its phase.
window.makeWaterfallSystem=function makeWaterfallSystem(T,scene,{ground,level,clock,sun,texture,sky,streamSurvey=null}){
  const noise=texture('falls-entrainment.webp',true),waterGrain=texture('waternormals.jpg',true);
  const wind={value:new T.Vector2(.8,.4)},strength={value:.25};
  const common={fallClock:clock,fallCloud:{value:noise},fallGrain:{value:waterGrain},fallSky:{value:sky},fallWind:wind,fallGust:strength,fallSun:{value:sun}};
  const lit=`uniform float fallClock,fallGust;uniform vec2 fallWind;uniform vec3 fallSun;
    uniform sampler2D fallCloud,fallGrain;
    float release(float t,vec2 source){return .52+.30*sin(1.23*t+.031*source.x-.017*source.y)+.18*sin(2.21*t-.018*source.x+.043*source.y);}`;
  // Disposable A/B only; baseline is byte-for-byte equivalent at compile time.
  const shapedNugget=!!streamSurvey;
  // Falling water drawn as ropes, strands and threads with relief; set
  // window.aerieFallsBody=false for the earlier single veil.
  const braided=window.aerieFallsBody!==false;
  const impacts=[],outlets=[],routes=[],channelCells=new Map();
  const cell=(x,z)=>Math.floor(x/48)+','+Math.floor(z/48);
  function inChute(x,z,crown){
    for(const p of channelCells.get(cell(x,z))||[])if((x-p.x)**2+(z-p.z)**2<(p.radius+crown*.36)**2)return true;
    return false;
  }
  const sheetUniforms=streamSurvey?{...common,activeCurrent:{value:streamSurvey.map},currentBounds:{value:streamSurvey.bounds}}:common;
  const makeSheet=volumeLanes=>new T.ShaderMaterial({uniforms:sheetUniforms,side:T.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:`${lit}
      attribute vec4 hydraulics;attribute vec2 impactAt;${streamSurvey?'attribute vec2 measuredFlow;varying float metresToMouth;':''}varying vec2 st,source;varying vec3 loc;varying vec4 water;
      void main(){st=uv;source=impactAt;water=hydraulics;vec3 p=position;
        ${streamSurvey?'metresToMouth=measuredFlow.y;':''}
        float motion=fallClock-hydraulics.y;float travelling=release(motion,impactAt);
        // Flowing down a steep rock is not the same as falling through air.
        // Wind can carry a free curtain sideways; an attached sheet stays
        // on the surveyed 3D bed beneath its photographed footprint.
        float airborne=${streamSurvey?'measuredFlow.x':'hydraulics.z'};
        p.xz+=fallWind*airborne*(.23+.54*fallGust)*(.60+.33*sin(1.38*motion+hydraulics.w+uv.x*4.))*(.45+hydraulics.x*.13);
        p.y+=airborne*.09*sin(uv.x*7.2+motion*3.1)+.07*travelling;
        loc=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader:`${lit} ${streamSurvey?'uniform sampler2D activeCurrent;uniform vec4 currentBounds;varying float metresToMouth;':''} uniform sampler2D fallSky;varying vec2 st,source;varying vec3 loc;varying vec4 water;
      void main(){float t=fallClock-water.y,grade=water.z,phase=water.w;
        float u=st.x,w=water.x,d=st.y,small=1.-smoothstep(3.5,7.,w);
        float life=release(t,source);float flow=t*(.11+.08*small);
        // Coherent moving water and independently shed vortices use different
        // length scales. Exposed rubble and broad sheets break up differently.
        vec2 bed=vec2(u*.72+phase,d/max(4.,w)*.36);
        vec3 eddy=texture2D(fallCloud,bed+vec2(.022,-.018)*fallClock).rgb;
        vec2 curl=texture2D(fallCloud,vec2(u*.35+d*.004,flow*.43+phase)).rg-.5;
        vec2 chuteUV=vec2(u*.80+curl.x*.29+(eddy.r-.5)*mix(.19,.51,small),-flow*.59+phase);
        vec3 drawn=texture2D(fallCloud,chuteUV).rgb;
        float streak=texture2D(fallCloud,vec2(u*2.15+(drawn.r-.5)*.29,-flow*.90+.18*eddy.g)).g;
        vec2 groundUV=vec2(u*1.38+eddy.b*.46,d/max(1.,w)*.49-flow*.53+eddy.r*.48);
        vec3 broken=texture2D(fallCloud,groundUV).rgb;
        float aerated=smoothstep(.28,.77,.51*drawn.r+.28*streak+.21*drawn.b+.105*(life-.5));
        float rapid=smoothstep(.35,.81,.44*broken.g+.27*broken.b+.29*eddy.g+.05*(life-.5));
        float free=smoothstep(.40,.92,grade)*(1.-.69*small);
        float froth=mix(rapid,aerated,free);
        float wander=.22*(eddy.b-.5)+.085*(drawn.g-.5);
        float edge=smoothstep(-.025,.16,min(u+wander,1.-u-wander)+.15*(broken.r-.5));
        float mask=mix(smoothstep(.13,.58,broken.r*.50+eddy.b*.50),smoothstep(.12,.59,drawn.g*.74+streak*.26),free);
        float flaky=smoothstep(.24,.68,mix(broken.b,streak,free));
        // Water tumbling down a step traps air: it turns white and opaque
        // there and clears again on the flat above and below, in uneven surges.
        float tumble=smoothstep(.40,.86,grade)*smoothstep(.22,.66,drawn.b*.55+eddy.g*.25+life*.25);
        froth=mix(froth,max(froth,.92),tumble);
        mask=mix(mask,max(mask,.85),tumble);
        float alpha=edge*(.07+mask*(.12+.70*froth)+.09*flaky);
        ${streamSurvey?`
        // Optically thick, aerated water obscures the bed at the center of
        // the lower Nugget cataract. The broken fringe still exposes rock.
        float flood=smoothstep(16.,35.,w)*(.75+.25*grade);
        float streamCore=edge*(.70+.20*mask+.095*flaky);
        froth=max(froth,flood*(.73+.22*streak+.05*life));
        alpha=mix(alpha,max(alpha,streamCore),flood);
        vec2 mapUv=(loc.xz-currentBounds.xy)/currentBounds.zw;
        vec2 survey=texture2D(activeCurrent,vec2(mapUv.x,1.-mapUv.y)).rg;
        float border=min(min(mapUv.x,mapUv.y),min(1.-mapUv.x,1.-mapUv.y));
        float confidence=survey.g*smoothstep(0.,.025,border);
        // The registered photograph traces the rock islands and both banks.
        // Turbulence can wet a narrow fringe without filling an island.
        float flowingFraction=smoothstep(.10,.82,survey.r+.065*(eddy.g-.5));
        alpha*=mix(1.,flowingFraction,confidence);
        // The last cross-section is inside a moving lake. Collapse the
        // optically thick sheet over distance into the persistent foam/wake.
        float breakup=.16*w*(.55*(broken.g-.5)+.45*(drawn.r-.5));
        float releaseIntoLake=smoothstep(.035*w,.42*w,metresToMouth+breakup);

        froth=mix(froth,max(froth,.69+.21*streak+.094*flaky),confidence*flowingFraction*.79);
        `:''}
        vec3 v=normalize(cameraPosition-loc);
        vec3 geometric=normalize(cross(dFdx(loc),dFdy(loc)));if(dot(v,geometric)<0.)geometric*=-1.;
        vec3 n=normalize(geometric+vec3((broken.r-.5)*.22,(drawn.g-.5)*.16,(broken.b-.5)*.24));
        vec3 rr=reflect(-v,n);vec2 plate=vec2(.5+atan(rr.z,rr.x)*.15915494,.5+asin(clamp(rr.y,-1.,1.))*.31831);
        vec3 reflected=pow(max(texture2D(fallSky,plate).rgb,vec3(.001)),vec3(.4545));
        vec3 clear=mix(vec3(.15,.25,.25),reflected,.27+.29*pow(1.-max(0.,dot(n,v)),4.));
        float sunward=.5+.5*dot(v,-fallSun);vec3 white=mix(vec3(.64,.75,.77),vec3(.96,.97,.93),.20+.39*sunward+.27*flaky);
        vec3 base=mix(clear,white,smoothstep(.04,.87,froth)*(.80+.14*flaky));
        ${streamSurvey?`
        // Fine entrained bubbles scatter light through the depth of the
        // broad fan. Only the thin, moving margins retain a clear reflection.
        float packedBubbles=confidence*flowingFraction*smoothstep(.49,.92,froth)*(.50+.48*grade);
        float boil=.37*eddy.g+.39*streak+.24*broken.r;
        vec3 milky=mix(vec3(.76,.81,.79),vec3(.99,.98,.94),smoothstep(.26,.75,boil));
        base=mix(base,milky,.84*packedBubbles);
        alpha=max(alpha,packedBubbles*edge*(.92+.065*boil));
        `:''}
        ${volumeLanes?`
        // Leave the active channel and banks in place. Hand selected water
        // lanes to the geometry below; never paint the full sheet whiter.
        float replaceFactor=smoothstep(.43,.82,grade)*smoothstep(7.,13.,metresToMouth);
        float separation=smoothstep(.25,.74,drawn.g*.63+broken.r*.37);
        alpha*=1.-replaceFactor*(.34+.22*separation);
        `:''}
        ${braided?`
        // Ropes, strands and threads are drawn in the water's own travel time.
        // Each keeps its shape as it falls and draws out where the bed steepens,
        // and the three scales slide past one another at their own speeds.
        float span=(u-.5)*w;
        vec3 slow=texture2D(fallCloud,vec2(span*.043+phase,t*.041+.37)).rgb;
        vec3 mid=texture2D(fallCloud,vec2(span*.155+(slow.r-.5)*.30,t*.105+phase*3.1)).rgb;
        float ropes=smoothstep(.22,.78,.60*slow.g+.40*mid.r);
        float strand=1.-abs(2.*mid.g-1.);
        float thread=strand*strand;
        float steep=smoothstep(.20,.78,grade);
        // In the body of a heavy fall the ropes close up into one white mass.
        float heavy=smoothstep(.42,.82,alpha);
        float crest=.62*ropes+.22*thread+.30*(froth-.45)+.08*(life-.5)+.26*heavy+.20*tumble;
        float whitewater=smoothstep(.22-.08*steep,.74-.14*steep,crest);
        float running=smoothstep(.06,.34,crest);
        // The thick middle of each rope stands proud and catches the light; its
        // flanks and the troughs between ropes fall into blue shade.
        float sunlit=smoothstep(.20,.86,.62*ropes+.38*thread+.10*(sunward-.5));
        vec3 foam=white*mix(vec3(.78,.85,.91),vec3(1.09,1.08,1.05),sunlit);
        // Between the strands a thin film darkens the rock and returns the sky
        // at a low angle; in a heavy fall the gaps are shaded, bubbly water.
        vec3 film=mix(vec3(.060,.085,.095),reflected,.08+.46*pow(1.-max(0.,dot(n,v)),4.));
        vec3 shaded=white*vec3(.70,.78,.86)*(.88+.12*sunlit);
        // From far off the strands merge into the earlier bright sheet.
        float fine=1.-smoothstep(.5,2.6,length(dFdx(loc))+length(dFdy(loc)));
        float drawn2=.90*mix(.45,1.,fine);
        base=mix(base,mix(mix(film,shaded,heavy),foam,whitewater),drawn2);
        float strands=clamp(.09+.22*running+.70*whitewater,0.,.97);
        alpha=mix(alpha,clamp(alpha*1.6,0.,1.)*mix(strands,max(strands,.93),heavy),mix(.55,1.,fine));
        // Broken water on a step is lumpy, never a flat coat: lit crests,
        // blue hollows and holes, all carried along with the flow.
        vec3 churn=texture2D(fallCloud,vec2(span*.19+phase+(mid.r-.5)*.10,t*.52)).rgb;
        float lump=smoothstep(.30,.74,churn.r*.6+churn.g*.4);
        base=mix(base,mix(vec3(.40,.49,.57),vec3(1.04,1.03,1.),lump),.78*tumble*fine);
        alpha*=mix(1.,.48+.62*smoothstep(.24,.62,churn.b*.55+churn.r*.45),tumble*fine);
        `:''}
        // Apply the surveyed mouth handoff after both packed bubbles and
        // strands. Neither opacity term can revive the falling sheet once
        // it has mixed into the lake. Independent impact foam/spray remain.
        ${streamSurvey?'alpha*=releaseIntoLake;':''}
        gl_FragColor=vec4(base,alpha);}`});
  const sheet=makeSheet(false), volumeSheet=shapedNugget?makeSheet(true):null;
  function geometry(position,uv,index,extra){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(position,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    for(const [key,[array,dim]] of Object.entries(extra))g.setAttribute(key,new T.Float32BufferAttribute(array,dim));
    g.setIndex(index);g.computeBoundingSphere();return g;
  }
  function plungeVolume(name,nodes,positions,cols){
    const sides=10,lanes=[.22,.38,.52,.67,.80],vertex=[],tex=[],flow=[],axis=[],indices=[];
    const end=nodes.at(-1);
    for(let k=0;k<lanes.length;k++){
      const base=vertex.length/3,j=Math.round(lanes[k]*cols);
      let run=0;
      for(let i=0;i<nodes.length;i++){
        const n=nodes[i],prev=nodes[Math.max(0,i-2)],next=nodes[Math.min(i+2,nodes.length-1)];
        const offset=3*(i*(cols+1)+j),x=positions[offset],y=positions[offset+1],z=positions[offset+2];
        const grade=Math.max(0,(prev.y-next.y)/Math.max(.35,next.travel-prev.travel));
        const gate=T.MathUtils.smoothstep(grade,.48,.98)
          *T.MathUtils.smoothstep(end.travel-n.travel,8,17)
          *T.MathUtils.smoothstep(n.travel,3,10);
        if(gate>.08)run++;
        // Neighboring lobes overlap as they widen and rejoin around ledges.
        const across=n.width*(.079+.012*Math.sin(k*2.19+n.travel*.042));
        const rise=Math.min(2.0,n.width*.070);
        const o=vertex.length/3;
        for(let q=0;q<=sides;q++){
          const a=q/sides*Math.PI*2;
          vertex.push(x,y+.03,z);
          tex.push(Math.cos(a),Math.sin(a));
          flow.push(across,rise,n.time-end.time,gate);
          axis.push(-n.dz,n.dx,k*.723,n.travel);
          if(i&&q && (gate>.015||o>=base+sides+1&&flow[(o-sides-1)*4+3]>.015)){
            const c=o+q,b=c-sides-1;
            indices.push(b-1,b,c,b-1,c,c-1);
          }
        }
      }
      if(run<3) return;
    }
    if(!indices.length)return;
    const material=new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,uniforms:common,
      vertexShader:`${lit}
        attribute vec4 axis,flow;varying vec3 wp;varying vec2 part;varying float bore,life,wet,station;
        void main(){
          float t=fallClock-flow.z;
          float discharge=release(t,vec2(axis.z*11.,27.));
          float crestSurge=sin(2.2*t+axis.z)+.38*sin(4.77*t+axis.z*3.);
          vec2 lateral=axis.xy;
          float section=flow.w*(.62+.32*discharge+.20*crestSurge);
          vec3 p=position;
          float wander=sin(axis.w*.11+axis.z*3.+1.13*t);
          p.xz+=lateral*flow.x*(uv.x*section+.14*flow.w*wander);
          p.y+=flow.y*flow.w*(.73+.34*crestSurge+uv.y*.67);
          wp=p;part=uv;bore=flow.w;life=t;wet=discharge;station=axis.w;
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`${lit}
        uniform sampler2D fallSky;varying vec3 wp;varying vec2 part;varying float bore,life,wet,station;
        void main(){
          if(bore<.02)discard;
          vec3 viewDir=normalize(cameraPosition-wp);
          vec3 normal=normalize(cross(dFdx(wp),dFdy(wp)));
          if(dot(normal,viewDir)<0.)normal=-normal;
          vec2 grain=texture2D(fallCloud,vec2(part.x*.25+part.y*.11+station*.009,life*.25)).rg;
          float crest=sin(4.2*life+1.4*grain.r);
          float aerate=smoothstep(.34,.79,.48*wet+.36*grain.g+.16*crest);
          float edge=clamp(dot(viewDir,normal),0.,1.);
          float T=exp(-bore*(0.70+2.20*aerate)*sqrt(max(.035,edge)));
          vec3 reflectedRay=reflect(-viewDir,normal);
          vec2 plate=vec2(.5+atan(reflectedRay.z,reflectedRay.x)*.15915494,
            .5+asin(clamp(reflectedRay.y,-1.,1.))*.31831);
          vec3 reflected=pow(max(texture2D(fallSky,plate).rgb,vec3(.001)),vec3(.4545));
          float fresnel=.02+.98*pow(1.-edge,5.);
          vec3 transmitted=mix(vec3(.22,.35,.37),vec3(.80,.86,.85),aerate);
          vec3 color=mix(transmitted,reflected,.18+.56*fresnel);
          float veil=mix(.43,1.,smoothstep(-.33,.84,part.y));
          gl_FragColor=vec4(color,clamp((1.-T)*bore*veil*(.31+.53*aerate),0.,.83));
        }`});
    const opacity=window.aerieWaterOpacity?.bind(T,['falls_curtain'],true);
    if(opacity){
      Object.assign(material.uniforms,opacity.uniforms);
      material.fragmentShader=opacity.shader+'\n'+material.fragmentShader.replace(
        'gl_FragColor=vec4(color,clamp((1.-T)*bore*veil*(.31+.53*aerate),0.,.83));',`
        float filamentRun=floor(station/13.);
        float grainSeed=waHash(vec2(filamentRun,floor(wp.x*.12)));
        vec2 strands=waCell(vec2(.50+part.x*.45,fract(station*.0769-life*.19)),
          ${opacity.siteChoices.falls_curtain||opacity.choices.falls_curtain},grainSeed);
        float boreFade=(1.-smoothstep(.85,2.3,max(length(dFdx(wp)),length(dFdy(wp)))));
        float detail=clamp(strands.x*boreFade,0.,1.);
        float thickness=clamp((1.-T)*bore*veil*(.31+.53*aerate),0.,.83);
        thickness*=mix(1.,.62+1.05*detail,boreFade);
        gl_FragColor=vec4(color,thickness);`);
    }
    const g=geometry(vertex,tex,indices,{axis:[axis,4],flow:[flow,4]});
    g.boundingSphere.radius+=3;
    const mesh=new T.Mesh(g,material);mesh.name=name+' · stratified waterfall volume';
    mesh.userData.prepareFlightMaterial=true;mesh.renderOrder=1;scene.add(mesh);return mesh;
  }
  function bindCurtain(material,site){
    const opacity=window.aerieWaterOpacity?.bind(T,['falls_curtain'],site);
    if(!opacity)return;
    const cells=opacity.siteChoices.falls_curtain||opacity.choices.falls_curtain;
    Object.assign(material.uniforms,opacity.uniforms);
    material.fragmentShader=opacity.shader+'\n'+material.fragmentShader.replace('gl_FragColor=vec4(base,alpha);',`
      float stageKey=floor(st.y/16.);
      float eventSeed=waHash(vec2(stageKey,floor(source.x*.13)));
      float flight=fract((fallClock-hydraulics.y)/(2.7+eventSeed*2.3));
      vec2 flowDensity=waCell(vec2(.5+(u-.5)*1.10,
        fract(st.y/16.-.18*flight)),${cells},eventSeed);
      float cutoff=1.-smoothstep(.85,3.1,length(dFdx(loc))+length(dFdy(loc)));
      float filaments=flowDensity.x*edge*cutoff;
      alpha*=mix(1.,.60+1.08*filaments,cutoff*smoothstep(.52,.83,grade));
      gl_FragColor=vec4(base,alpha);`.replace('fallClock-hydraulics.y','fallClock-water.y'));
  }
  bindCurtain(sheet,!!streamSurvey);
  if(volumeSheet)bindCurtain(volumeSheet,true);

  function poolFan(source,poolLevel){
    const {x,z,y,dx,dz,width,drop}=source;
    const radius=width*(1.22+Math.min(1.5,drop/100)),up=radius*.65,down=Math.min(radius*3.75,source.foamRunout??Infinity);
    const pos=[],uv=[],index=[],cols=26,rows=37;
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const across=(i/cols*2-1)*radius*1.7,along=-up+(up+down)*j/rows;
      const px=x+dx*along-dz*across,pz=z+dz*along+dx*across;
      const py=poolLevel===undefined?Math.max(ground(px,pz)+.29,level??-1e5):poolLevel+.057;
      pos.push(px,py,pz);uv.push(across/radius,along/radius);const k=j*(cols+1)+i;
      if(i<cols&&j<rows)index.push(k,k+cols+1,k+1,k+1,k+cols+1,k+cols+2);
    }
    const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-3,
      uniforms:{...common,sourceXZ:{value:new T.Vector2(x,z)},fanRadius:{value:radius},poolY:{value:y},flowDir:{value:new T.Vector2(dx,dz)}},
      vertexShader:'varying vec2 fan;varying vec3 wp;void main(){fan=uv;wp=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
      fragmentShader:`${lit}
        ${window.aerieWaterContacts?.enabled&&source.name==='Nugget Falls'?window.aerieWaterContacts.profile:''}
        uniform vec2 sourceXZ,flowDir;uniform float fanRadius,poolY;varying vec2 fan;varying vec3 wp;
        void main(){vec2 q=fan*fanRadius;float r=length(q*vec2(1.,.85));float t=fallClock;
          float pulse=release(t-r/3.75,sourceXZ);vec2 current=flowDir*.75+fallWind*(.25+.19*fallGust);
          vec2 adv=wp.xz-current*t*.93;float broad=texture2D(fallCloud,adv*.036+vec2(.23,.84)).r;
          vec2 warp=texture2D(fallGrain,adv*.062).rg-.5;float fine=texture2D(fallGrain,adv*.185+warp*.24).g;
          float az=atan(q.x,q.y);float distort=.12*sin(az*3.+broad*2.)+.10*(broad-.4);
          float core=1.-smoothstep(.14,.71,length(fan*vec2(1.40,1.35))+distort);
          float width=.28+.25*sqrt(max(0.,fan.y));float channel=1.-smoothstep(width*.2,width+.10,abs(fan.x-.12*sin(fan.y*1.9+t*.16)));
          channel*=smoothstep(-.36,.40,fan.y)*(1.-smoothstep(.55,3.7,fan.y));
          float cell=texture2D(fallCloud,adv*.10+warp*.12).r;
          float streamers=smoothstep(.36,.75,cell*.57+fine*.43)*channel;
          float road=r*1.34-t*4.08+broad*.85+.14*sin(az*7.);
          float aa=1.-smoothstep(.7,3.1,fwidth(road));
          float crest=smoothstep(.75,.99,sin(road))*aa;
          float wave=crest*(1.-smoothstep(.72,2.25,length(fan)))*(.07+.18*pulse)*(.20+.8*smoothstep(.21,.65,broad));
          float alpha=clamp(core*(.48+.51*fine)+streamers*(.36+.39*broad)+wave,0.,.94);
          ${shapedNugget&&source.name==='Nugget Falls'?`
          // Re-shape the existing impact fan into a short arriving pulse.
          // Its perimeter remains weaker rather than raising mean brightness.
          float arrival=release(t-max(0.,q.y)/4.6,sourceXZ);
          float carry=smoothstep(.05,.40,fan.y)*(1.-smoothstep(.75,2.75,fan.y));
          float filaments=smoothstep(.43,.82,.68*cell+.32*fine)*channel;
          alpha=alpha*mix(.66,1.12,smoothstep(.26,.81,arrival))
            +.27*carry*filaments*smoothstep(.24,.82,arrival);
          alpha*=1.-.20*smoothstep(.45,1.8,length(fan));
          `:''}
          ${Number.isFinite(source.foamRunout)?'alpha*=1.-smoothstep('+(.59*down).toFixed(3)+','+down.toFixed(3)+',fan.y*fanRadius);':''}
          ${window.aerieWaterContacts?.enabled&&source.name==='Nugget Falls'?`
          float spent=mod(t+.19*sin(sourceXZ.x),3.25);
          vec2 rebound=waterContactBand(max(0.,q.y)-spent*2.45,1.12,spent,3.0,
            max(length(dFdx(wp.xz)),length(dFdy(wp.xz))));
          alpha+=rebound.y*.23*channel*smoothstep(.35,.8,cell);
          `:''}
          alpha*=1.-smoothstep(.5,2.1,wp.y-poolY);if(alpha<.012)discard;vec3 film=mix(vec3(.42,.60,.61),vec3(.94,.96,.92),.22+.47*fine+.31*core);
          gl_FragColor=vec4(film,alpha);}`});
    const coating=window.aerieWaterOpacity?.bind(T,['falls_impact'],source.name==='Nugget Falls');
    if(coating){
      const cells=coating.siteChoices.falls_impact||coating.choices.falls_impact;
      Object.assign(mat.uniforms,coating.uniforms);
      mat.fragmentShader=coating.shader+'\n'+mat.fragmentShader.replace('gl_FragColor=vec4(film,alpha);',`
        float srcSeed=waHash(floor(sourceXZ));
        float cycleSpan=(3.9+srcSeed*2.7);
        float driftAge=fract((t+.17*sourceXZ.x)/cycleSpan);
        float soften=smoothstep(.03,.18,driftAge)*(1.-smoothstep(.64,1.,driftAge));
        vec2 uvFlow=vec2(.50+fan.x*.46+warp.x*.09,
          .12+fan.y*.29-.29*driftAge);
        vec2 sprayFilm=waCell(uvFlow,${cells},srcSeed);
        float fineEdge=1.-smoothstep(.68,2.8,max(length(dFdx(wp.xz)),length(dFdy(wp.xz))));
        float contactFilm=sprayFilm.x*fineEdge*soften;
        float shallower=1.-smoothstep(.28,1.34,length(fan*vec2(.9,1.16)));
        float boundary=1.-smoothstep(1.29,1.67,abs(fan.x));
        boundary*=smoothstep(-.65,-.42,fan.y)*(1.-smoothstep(2.5,3.4,fan.y));
        alpha*=boundary*mix(1.,.41+.49*shallower+1.12*contactFilm,fineEdge);
        gl_FragColor=vec4(film,alpha);`);
    }
    const mesh=new T.Mesh(geometry(pos,uv,index,{}),mat);mesh.name=source.name+' · aerated pool and drifting foam';mesh.userData.prepareFlightMaterial=true;mesh.renderOrder=1;scene.add(mesh);
  }
  function plume(source){
    const volumeImpact=shapedNugget&&source.name==='Nugget Falls';
    const contactImpact=window.aerieWaterContacts?.enabled&&source.name==='Nugget Falls';
    const poolCollision=contactImpact&&Number.isFinite(level)&&Math.abs(source.y-level)<.8;
    const {x,y,z,width,drop,dx,dz}=source,quad=new T.PlaneGeometry(1,1),g=new T.InstancedBufferGeometry();
    const count=contactImpact?144:streamSurvey?Math.min(156,Math.ceil(58+Math.sqrt(drop)*11)):Math.min(122,Math.ceil(40+Math.sqrt(drop)*6)),seed=[];
    let n=(Math.floor(Math.abs(x*13+z*19))+631)>>>0;
    function rnd(){n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;}
    for(let i=0;i<count;i++)seed.push(rnd(),rnd(),rnd(),i%(poolCollision?2:contactImpact?3:4)===0?1:0);
    g.index=quad.index;g.setAttribute('position',quad.attributes.position);g.setAttribute('uv',quad.attributes.uv);g.setAttribute('splash',new T.InstancedBufferAttribute(new Float32Array(seed),4));g.instanceCount=count;
    g.boundingSphere=new T.Sphere(new T.Vector3(x,y,z),80+width*3.6);
    const mat=new T.ShaderMaterial({uniforms:{...common,impact:{value:new T.Vector3(x,y+.4,z)},bedDirection:{value:new T.Vector2(dx,dz)},chuteWidth:{value:width},head:{value:drop}},transparent:true,depthWrite:false,
      vertexShader:`${lit} attribute vec4 splash;uniform vec3 impact;uniform vec2 bedDirection;uniform float chuteWidth,head;
        varying vec2 st;varying vec4 puff;varying float light,abovePool;
        void main(){float droplet=splash.w,lifeSeconds=mix(3.1+3.1*splash.z,1.4+.8*splash.z,droplet);
          float cycle=fallClock/lifeSeconds+splash.x,life=fract(cycle),age=life*lifeSeconds;
          float seq=fract(splash.y+floor(cycle)*.618034),angle=6.283*(splash.z+seq*.33);
          vec2 radial=vec2(sin(angle),cos(angle));float pulse=release(fallClock-age,impact.xz);
          float impulse=clamp(sqrt(head)*.52,.72,6.8)*(.61+.54*pulse);vec3 pos=impact;
          vec2 side=vec2(-bedDirection.y,bedDirection.x);
          pos.xz+=side*(splash.y-.5)*chuteWidth*.83;
          // Impact rebounds into a low asymmetric fan. The larger drops take
          // ballistic arcs. Fine mist follows the current, then the local wind.
          vec2 jet=bedDirection*(1.25+2.0*seq)+side*(splash.y-.5)*3.6;
          pos.xz+=(radial*.49+jet)*impulse*(1.-exp(-age*.96));
          pos.xz+=(bedDirection*(.85+1.7*seq)+side*.39*sin(seq*24.))*age;
          pos.xz+=fallWind*(3.4+5.2*fallGust)*(age-.81*(1.-exp(-age/.81)))*mix(1.,.31,droplet);
          pos.y+=mix(impulse*(.40+.83*seq)*(1.-exp(-age*.94))+age*(.11+.15*fallGust),
               (2.2+impulse*(.83+.60*seq))*age-4.905*age*age,droplet);
          float size=mix(.51+chuteWidth*.087+(4.4+impulse*1.40)*life,.089+.20*seq,droplet);
          ${streamSurvey?`size*=mix(1.24+.22*pulse,1.,droplet);
          pos.y+=(1.-droplet)*impulse*.33*(1.-exp(-age));`:''}
          ${volumeImpact?`float lift=(1.-droplet)*impulse*(.46+.36*pulse)*(1.-exp(-age*1.7));
          pos.y+=lift*(1.-smoothstep(2.0,5.5,age));
          pos.xz+=bedDirection*lift*.55;`:''}
          ${contactImpact?`
          // Keep visible drops close to the collision, carrying the incoming
          // sheet momentum before gravity returns them to the pool.
          float burst=fract(fallClock/(.61+.44*splash.z)+splash.x);
          float seconds=burst*(.61+.44*splash.z);
          vec3 fanPos=impact;
          fanPos.xz+=side*((splash.y-.5)*chuteWidth*.72+(seq-.5)*12.*seconds)
            +bedDirection*((3.2+9.6*seq)*seconds-.28);
          fanPos.y+=.28+(9.+11.5*seq)*seconds-12.2*seconds*seconds;
          pos=mix(pos,fanPos,droplet);
          life=mix(life,burst,droplet);
          pos.y+=(1.-droplet)*impulse*(.83+.57*pulse)*exp(-age*.24)*smoothstep(.0,.47,age);
          size=mix(size*(.82+.26*pulse),${poolCollision?'.27+.64*seq':'.19+.47*seq'},droplet);
          `:''}
          vec2 c=position.xy;float a=seq*6.283+age*.12;
          c=mat2(cos(a),sin(a),-sin(a),cos(a))*c;
          c*=mix(vec2(1.74,.57),vec2(.79,2.12),droplet);
          vec3 displaced=pos+vec3(c*size,0.)*mat3(viewMatrix);abovePool=displaced.y-impact.y;
          vec4 v=viewMatrix*vec4(displaced,1.);
          gl_Position=projectionMatrix*v;st=uv;puff=vec4(life,seq,droplet,pulse);light=.5+.5*dot(normalize(cameraPosition-pos),-fallSun);}`,
      fragmentShader:`${lit} varying vec2 st;varying vec4 puff;varying float light,abovePool;
        void main(){vec2 q=st*2.-1.;float radius=dot(q,q);if(radius>1.)discard;
          float cloud=texture2D(fallCloud,st*.71+vec2(.5,.93)*puff.y+vec2(.026,-.043)*puff.x).r;
          float filaments=texture2D(fallGrain,st*.21+vec2(puff.y,.63)).r;
          float body=smoothstep(.035,.69,(1.-radius)*(.37+1.13*cloud+.25*filaments));
          float envelope=smoothstep(.0,.13,puff.x)*(1.-smoothstep(.42,1.,puff.x));
          float ragged=smoothstep(.13,.66,cloud*.77+filaments*.23-.13*radius);
          float a=body*envelope*mix(.028+.034*puff.w,.61,puff.z)*ragged*smoothstep(-.27,.31,abovePool);
          vec3 c=mix(vec3(.48,.60,.62),vec3(.90,.95,.94),.14+.39*cloud+.33*light);
          ${streamSurvey?`a*=mix(2.1,1.,puff.z);
          c=mix(c,vec3(.86,.90,.87),.66*(1.-puff.z));`:''}
          ${volumeImpact?`a*=mix((1.16+.90*puff.w)*(1.-.48*smoothstep(.48,.87,puff.x)),1.,puff.z);`:''}
          ${contactImpact?`
          float mistEdge=smoothstep(.19,.68,cloud*.74+filaments*.26);
          float mist=body*envelope*mistEdge*(.109+.099*puff.w)*smoothstep(.10,.83,abovePool);
          a=mix(max(a,mist),a*${poolCollision?'2.1':'1.59'},puff.z);
          c=mix(c,vec3(.92,.94,.92),.34+.36*puff.z);
          `:''}
          gl_FragColor=vec4(c,a);}`});
    const opacity=window.aerieWaterOpacity?.bind(T,['falls_plume'],source.name==='Nugget Falls');
    if(opacity){
      const cells=opacity.siteChoices.falls_plume||opacity.choices.falls_plume;
      Object.assign(mat.uniforms,opacity.uniforms);
      mat.fragmentShader=opacity.shader+'\n'+mat.fragmentShader.replace('gl_FragColor=vec4(c,a);',`
        if(puff.z<.5){
          vec2 uvCloud=vec2(.5+(st.x-.5)*1.15,.5+(st.y-.5)*1.08);
          uvCloud.x+=.09*puff.x*sin(12.*puff.y);
          vec2 mask=waCell(uvCloud,${cells},fract(puff.y*5.721));
          a*=.42+.98*mask.x;
        }
        gl_FragColor=vec4(c,a);`);
    }
    const m=new T.Mesh(g,mat);m.name=source.name+' · windborne spray';m.userData.prepareFlightMaterial=true;m.renderOrder=2;scene.add(m);
  }
  function chute(name,path,width,options={}){
    if(path.length<2)return;
    const nodes=[],spline=new T.CatmullRomCurve3(path.map(([x,z])=>new T.Vector3(x,0,z)),false,'centripetal');
    const spacing=Math.min(streamSurvey?1.2:1.8,Math.max(.27,width*.104));
    const samples=spline.getSpacedPoints(Math.ceil(spline.getLength()/spacing)).map(p=>[p.x,p.z]);
    const freeDrop=options.freeDrop;
    function nearestStation(z){
      let best=0;
      for(let i=1;i<samples.length;i++)if(Math.abs(samples[i][1]-z)<Math.abs(samples[best][1]-z))best=i;
      return best;
    }
    const lip=freeDrop?nearestStation(freeDrop.lipZ):-1;
    const toe=freeDrop?nearestStation(freeDrop.toeZ):-1;
    let fallTime=0,travel=0;
    const cols=streamSurvey?36:10,positions=[],uv=[],index=[],hydro=[],impactAt=[],freeWater=[],heights=new Float32Array(cols+1),speeds=new Float32Array(cols+1);
    const crosses=[],heightAt=(x,z)=>Math.max(ground(x,z),level??-Infinity);
    for(let i=0;i<samples.length;i++){
      const [x,z]=samples[i],a=samples[Math.max(0,i-1)],b=samples[Math.min(samples.length-1,i+1)];
      const len=Math.hypot(b[0]-a[0],b[1]-a[1])||1,dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
      const ds=i?Math.hypot(x-a[0],z-a[1]):0,y=heightAt(x,z);
      const grade=i?Math.max(0,(nodes[i-1].floor-y)/Math.max(.1,ds)):0;
      const speed=Math.min(14,1.35+Math.min(3.2,width*.26)+(2.1+Math.min(2.8,width*.22))*Math.sqrt(Math.min(5,grade)));const dt=ds/speed;
      fallTime+=dt;travel+=ds;
      const wid=options.widthAt?options.widthAt(x,z)*(1.14+.035*Math.sin(travel*.064)):
        width*(.72+.15*Math.sin(travel*.064)+.09*Math.sin(travel*.19+.6)+.08*Math.min(3,grade));
      const phase=.0043*path[0][0]+.0011*path[0][1];let air=0,collision=0,centerAir=0;
      for(let j=0;j<=cols;j++){
        const u=j/cols,cross=(u-.5)*wid,px=x-dz*cross,pz=z+dx*cross,bed=heightAt(px,pz);
        let thickness=Math.min(.66,Math.max(.053,width*.037));
        if(streamSurvey&&level!=null){
          const above=Math.max(0,Math.min(1,(bed-level)/1.5));
          thickness=.056+(thickness-.056)*above*above*(3.-2.*above);
        }
        const floor=bed+thickness;
        // A parcel leaves the ledge with its current velocity. The bed catches
        // it again when gravity has closed the gap below the free trajectory.
        const flight=i?heights[j]+speeds[j]*dt-4.905*dt*dt:floor;
        if(j===(cols>>1)){centerAir=Math.max(0,flight-floor);
          if(i&&nodes[i-1].centerAir>.2&&flight<=floor+.12)collision=(speeds[j]*speeds[j])/19.62;}
        // Past a free drop the stream starts again from the pool; the
        // ballistic track would otherwise hang a ribbon beside the fall.
        const landed=freeDrop&&i>lip&&i<=toe+1;
        speeds[j]=!landed&&flight>floor?speeds[j]-9.81*dt:-Math.min(6,grade*speed*.35);
        heights[j]=landed?floor:Math.max(floor,flight);if(!landed)air=Math.max(air,flight-floor);
        positions.push(px,heights[j],pz);uv.push(u,travel);
        if(streamSurvey)freeWater.push(Math.min(1,Math.max(0,flight-floor)*.35),travel);
        hydro.push(wid,fallTime,Math.min(1,.19+grade*.54+Math.max(0,flight-floor)*.21),phase);
        if(i&&j&&(i<=lip||i>toe)){const k=i*(cols+1)+j;index.push(k-cols-2,k-1,k,k-cols-2,k,k-cols-1);}
      }
      if(collision>1.5)crosses.push({i,energy:collision});
      if(i%3===0||i===samples.length-1){const station={x,z,radius:wid*.54+1};
        for(let a=Math.floor((x-wid-12)/48);a<=Math.floor((x+wid+12)/48);a++)for(let b=Math.floor((z-wid-12)/48);b<=Math.floor((z+wid+12)/48);b++){
          const key=a+','+b;if(!channelCells.has(key))channelCells.set(key,[]);channelCells.get(key).push(station);}}
      nodes.push({x,z,y:heights[cols>>1],dx,dz,floor:y,air,centerAir,time:fallTime,travel,width:wid});
    }
    if(freeDrop&&toe>lip)freeDrop.make({T,scene,name,common,geometry,lip:nodes[lip],foot:nodes[toe],profile:freeDrop});
    const end=nodes.at(-1);for(let i=0;i<hydro.length;i+=4){hydro[i+1]-=fallTime;impactAt.push(end.x,end.z);}
    const extras={hydraulics:[hydro,4],impactAt:[impactAt,2]};
    if(streamSurvey){
      for(let i=1;i<freeWater.length;i+=2)freeWater[i]=end.travel-freeWater[i];
      extras.measuredFlow=[freeWater,2];
    }
    const volume=volumeSheet&&name==='Nugget Falls'?plungeVolume(name,nodes,positions,cols):null;
    const mesh=new T.Mesh(geometry(positions,uv,index,extras),volume?volumeSheet:sheet);mesh.name=name+' · falling water';mesh.userData.prepareFlightMaterial=true;scene.add(mesh);
    // Also locate the foot of an attached chute where its steep, aerated
    // descent becomes a low-gradient stream. A downstream mouth gets only
    // the energy that actually remains, even after a very high upstream fall.
    for(let i=5;i<nodes.length-4;i++){
      const p=nodes[i],a=nodes[i-5],b=nodes[i+4];
      const before=(a.y-p.y)/Math.max(1,p.travel-a.travel),after=(p.y-b.y)/Math.max(1,b.travel-p.travel);
      if(before>.47&&after<before*.38&&after<.53)crosses.push({i,energy:Math.min(48,(before-after)*15)});
    }
    const chosen=[];
    for(const hit of crosses.sort((a,b)=>b.energy-a.energy)){
      if(hit.i>=lip&&hit.i<=toe||chosen.length>=3||chosen.some(c=>Math.abs(nodes[c.i].travel-nodes[hit.i].travel)<32)||end.travel-nodes[hit.i].travel<11)continue;
      chosen.push(hit);
    }
    function contact(n,w,head,pool,withFoam){const src={name,x:n.x,z:n.z,y:pool??n.floor,dx:n.dx,dz:n.dz,width:w,drop:head,foamRunout:options.foamRunout};impacts.push(src);plume(src);if(withFoam)poolFan(src,pool);return src;}
    if(freeDrop&&toe>lip)contact(nodes[toe],freeDrop.lipWidth*.68,nodes[lip].y-nodes[toe].floor,undefined,true);
    for(const hit of chosen){const site=nodes[hit.i],hz=level!=null&&site.floor<level+.35?level:undefined;
      const src=contact(site,width*.77,hit.energy,hz,true);if(hz!==undefined)outlets.push(src);}
    if(options.pool!==false){
      const hz=options.poolLevel??((level!=null&&end.floor<level+.85)?level:undefined);
      const upstream=nodes.findLast(p=>end.travel-p.travel>width*1.70)||nodes[0];
      const head=Math.max(1.1,Math.min(110,(upstream.y-end.floor)*.94));
      const src=contact(end,width,head,hz,true);
      if(level!=null&&hz!==undefined&&Math.abs(level-hz)<.5)outlets.push(src);
    }
    const route={name,nodes,width,volume};routes.push(route);return route;
  }
  function couple(lake){
    if(!lake||!outlets.length)return;
    const a=lake.material,atlas=!!a.uniforms.shoreField;
    const sites=outlets.slice(0,4).map(p=>new T.Vector4(p.x,p.z,p.width,.65+.035*Math.sqrt(p.drop)));
    Object.assign(a.uniforms,{fallsAt:{value:sites},fallsTime:clock});
    const directions=outlets.slice(0,4).map(p=>new T.Vector2(p.dx,p.dz));
    a.uniforms.waOutletDirection={value:directions};
    const fn=`uniform vec4 fallsAt[${sites.length}];uniform float fallsTime;
      uniform vec2 waOutletDirection[${sites.length}];
      vec2 plungeSlope(vec2 p,float px){vec2 sum=vec2(0.);for(int i=0;i<${sites.length};i++){
        vec4 s=fallsAt[i];vec2 d=p-s.xy;float r=length(d),w=s.z;
        float decay=exp(-r/max(4.,w*2.9))*(1.-smoothstep(w*5.,w*8.,r));
        vec2 direction=waOutletDirection[i],side=vec2(-direction.y,direction.x);
        float q=dot(d,direction),crossing=dot(d,side);
        float asymmetric=exp(-abs(crossing)/max(4.,w*.64))*smoothstep(-w*.2,w*.22,q);
        float parcel=q-fallsTime*(1.05+.12*float(i));
        float phase=parcel*.84+.7*sin(crossing*.37+.41*parcel);
        float packet=asymmetric*(.44+.54*pow(.5+.5*sin(parcel*.32+crossing*.17),1.7));
        sum+=d/max(.3,r)*.20*s.w*packet*decay*cos(phase)*(1.-smoothstep(1.,3.1,px));}return sum;}`;
    const anchor=atlas?'vec3 n=normalize(vec3(slope.x,1.,slope.y));':'vec3 surfaceNormal=normalize';
    a.fragmentShader=fn+'\n'+a.fragmentShader.replace(anchor,(atlas?'slope+=plungeSlope(p,footprint);':'slope+=plungeSlope(worldPosition.xz,pixel);')+'\n'+anchor);a.needsUpdate=true;
  }
  function update(field,time,player){if(!field)return;wind.value.set(field.direction.x,field.direction.z);
    let near,range=Infinity;for(const p of impacts){const d=Math.hypot(player.x-p.x,player.z-p.z);if(d<range){range=d;near=p;}}
    if(near)strength.value=field.gust(near.x,near.z,time);}
  return {chute,couple,update,inChute,impacts,routes};
};


// Free-falling water shares the same release, wind and impact clock as its chute.
window.makeWaterfallPlunge=function makeWaterfallPlunge({T,scene,name,common,geometry,lip,foot,profile}){
  const drop=lip.y-foot.floor;
  if(drop<12)return;
  const initialFall=1.6;
  const duration=(Math.sqrt(initialFall*initialFall+19.62*drop)-initialFall)/9.81;
  const tangent=new T.Vector2(foot.x-lip.x,foot.z-lip.z).normalize();
  const uniforms={...common,releasePoint:{value:new T.Vector3(lip.x,lip.y+.14,lip.z)},
    poolPoint:{value:new T.Vector3(foot.x,foot.floor+.15,foot.z)},runDirection:{value:tangent},
    fallSeconds:{value:duration},wallClearance:{value:profile.wallClearance||0},
    section:{value:new T.Vector3(profile.lipWidth,profile.footWidth,profile.cloudWidth)}};
  const motion=`
    uniform vec3 releasePoint,poolPoint,section,fallSun;
    uniform vec2 runDirection,fallWind;
    uniform float fallClock,fallGust,fallSeconds,wallClearance;
    float discharge(float t){
      return .52+.23*sin(.91*t+releasePoint.x*.0101)+.16*sin(2.27*t-.0035*releasePoint.z)
        +.09*sin(4.11*t+.87);
    }
    vec3 parcel(float u,float turbulence){
      float sec=u*fallSeconds;
      float advect=u+.055*u*(1.-u);
      vec3 p=mix(releasePoint,poolPoint,advect);
      p.y=releasePoint.y-1.6*sec-4.905*sec*sec;
      p.xz+=runDirection*wallClearance*sin(3.14159*u);
      vec2 across=vec2(-runDirection.y,runDirection.x);
      float windResponse=u*u*(2.-u);
      float wind=.5+.26*sin(.76*(fallClock-sec)+.09*sec)+.24*sin(.39*fallClock+.58*sec);
      p.xz+=fallWind*windResponse*section.z*(.026+.075*fallGust)*wind*turbulence;
      p.xz+=across*windResponse*section.z*.025*sin(1.05*(fallClock-sec)+u*2.4)*turbulence;
      return p;
    }`;
  const verts=[],uv=[],indices=[],cols=22,rows=drop>200?86:46;
  for(let row=0;row<=rows;row++)for(let col=0;col<=cols;col++){
    verts.push(lip.x,lip.y,lip.z);uv.push(col/cols,row/rows);
    if(col&&row){const k=row*(cols+1)+col;
      indices.push(k-cols-2,k-1,k,k-cols-2,k,k-cols-1);}
  }
  // A changing elliptical section presents real depth when the eagle
  // rounds the waterfall, even with its camera nearly parallel to the wall.
  const coreGeometry=geometry(verts,uv,indices,{});
  const midpoint=new T.Vector3((lip.x+foot.x)*.5,(lip.y+foot.floor)*.5,(lip.z+foot.z)*.5);
  const radius=midpoint.distanceTo(uniforms.releasePoint.value)+profile.cloudWidth*1.8;
  coreGeometry.boundingSphere=new T.Sphere(midpoint,radius);
  const core=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,side:T.FrontSide,
    vertexShader:motion+`
      varying vec2 at,ellipse;
      varying vec3 flowPosition;
      varying vec2 radii;
      void main(){
        float u=uv.y,t=fallClock-u*fallSeconds,angle=6.2831853*uv.x;
        float breakup=smoothstep(.07,.83,u);
        // Surges leave the lip unevenly and fall as bulges and necks.
        float radius=.52*mix(section.x,section.y+.75*section.z,breakup)
          *mix(1.,.68+.62*discharge(t),smoothstep(.02,.3,u));
        radii=vec2(radius,radius*mix(.115,.71,breakup));
        ellipse=vec2(cos(angle),sin(angle));
        vec2 crossFlow=vec2(-runDirection.y,runDirection.x);
        vec3 p=parcel(u,1.);
        p.xz+=crossFlow*ellipse.x*radii.x+runDirection*ellipse.y*radii.y;
        at=uv;flowPosition=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader:motion+`
      uniform sampler2D fallCloud;
      varying vec2 at,ellipse,radii;varying vec3 flowPosition;
      // Water parcels keep the time they left the lip, so every clump
      // accelerates and draws out exactly as fast as the fall does.
      float fallClumps(vec2 q){
        vec3 n=texture2D(fallCloud,q,.9).rgb;
        return n.r*.62+n.g*.38;
      }
      void main(){
        float u=at.y,t=fallClock-u*fallSeconds;
        vec2 crossFlow=vec2(-runDirection.y,runDirection.x);
        vec3 viewDir=normalize(cameraPosition-flowPosition);
        vec2 viewRay=normalize(vec2(dot(viewDir.xz,crossFlow),dot(viewDir.xz,runDirection))/radii);
        vec2 nearest=ellipse-viewRay*dot(ellipse,viewRay);
        float halfChord=sqrt(max(0.,1.-dot(nearest,nearest)));
        float breakup=smoothstep(.04,.50,u),spent=smoothstep(.55,1.,u);
        vec2 sunSide=vec2(dot(fallSun.xz,crossFlow),dot(fallSun.xz,runDirection));
        float density=0.,brightness=0.;
        // Three slices through the section, each shedding at its own rate.
        for(int k=0;k<3;k++){
          float kf=float(k);
          vec2 q=nearest+viewRay*halfChord*(kf-1.)*.62;
          float sway=sin(1.3*t+kf*2.1)*.6+sin(2.9*t+kf*4.7)*.4;
          // Lanes are narrow across and long in time, so clumps fall as streaks.
          vec2 lane=vec2((q.x+.05*breakup*sway)*(.92+.11*kf)+kf*.37+q.y*.21,t*(.25+.05*kf)+kf*.19);
          float fray=texture2D(fallCloud,lane*vec2(1.9,2.3)+vec2(.31,.67)).b;
          lane.x+=(fray-.5)*.06*breakup;
          // A bright head with its veil trailing above it.
          float head=fallClumps(lane);
          float tail=fallClumps(lane-vec2(0.,.055));
          float wake=fallClumps(lane-vec2(0.,.125));
          float comet=smoothstep(.40,.74,head);
          float veil=max(smoothstep(.38,.80,tail)*.66,smoothstep(.36,.84,wake)*.42);
          float reach=length(q*vec2(1.,.8))+(fray-.5)*.62*breakup;
          float body=1.-smoothstep(mix(.55,.30,breakup),.99,reach);
          float core=exp(-pow(q.x/mix(.62,.26,breakup),2.)-q.y*q.y*1.6);
          float water=mix(core*1.9+body*.45,
            body*(1.30*comet+.90*veil+.20)*(1.-.28*spent)+core*(.82-.30*spent)*(.55+head),breakup);
          // Far down the fall the clumps have shredded into drifting mist.
          water=mix(water,body*(.45+.75*smoothstep(.30,.80,head*.55+fray*.45))+core*.3,spent*.62);
          water*=.55+.75*discharge(t-kf*.31);
          density+=water;
          brightness+=water*clamp(.42+.42*comet+.10*veil+.20*dot(q,sunSide)+.18*(fray-.5),0.,1.);
        }
        // The column dissolves into its own spray before it meets the pool.
        float height=(flowPosition.y-poolPoint.y)/max(1.,releasePoint.y-poolPoint.y);
        float guard=smoothstep(0.,.42,halfChord)*smoothstep(0.,.13,height+.035*sin(ellipse.x*5.3+2.3*t));
        float thickness=2.3*halfChord*density/3.*guard;
        float scatter=1.-exp(-thickness);
        if(scatter<.004)discard;
        float backlight=max(0.,dot(viewDir,-fallSun));
        float sunward=clamp(brightness/max(density,.005),0.,1.);
        vec3 water=mix(vec3(.47,.57,.66),vec3(.98,.97,.93),sunward);
        // Thin veils glow when the sun is behind them.
        water+=vec3(.16,.13,.08)*backlight*backlight*(1.-scatter*.6);
        gl_FragColor=vec4(water,scatter);
      }`});
  const jet=new T.Mesh(coreGeometry,core);
  jet.name=name+' · aerated freefall';jet.userData.prepareFlightMaterial=true;
  scene.add(jet);

  // Parcels shed from both margins share their release time with the jet.
  // Fine droplets lose forward momentum, drift, and widen in the open air.
  const fallingCount=drop>200?440:196,impactCount=drop>200?176:84,count=fallingCount+impactCount;
  const sprayGeometry=new T.InstancedBufferGeometry();
  const quad=new T.PlaneGeometry(1,1);
  sprayGeometry.index=quad.index;for(const [key,value] of Object.entries(quad.attributes))sprayGeometry.setAttribute(key,value);
  const seeds=new Float32Array(count*4);
  let state=607103;
  const random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296);
  for(let i=0;i<count;i++){
    seeds[4*i]=i<fallingCount?(i+random())/fallingCount:-(i-fallingCount+random())/impactCount;seeds[4*i+1]=2*random()-1;
    seeds[4*i+2]=2*random()-1;seeds[4*i+3]=random();
  }
  sprayGeometry.setAttribute('parcelSeed',new T.InstancedBufferAttribute(seeds,4));
  sprayGeometry.instanceCount=count;sprayGeometry.boundingSphere=new T.Sphere(midpoint.clone(),radius);
  const vapour=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:motion+`
      attribute vec4 parcelSeed;varying vec2 st;varying vec4 life;varying float light,impactFraction,aboveImpact;
      void main(){float cycle=fallClock/fallSeconds+abs(parcelSeed.x);
        float u=fract(cycle),sec=u*fallSeconds,t=fallClock-sec;
        float seq=fract(parcelSeed.w+floor(cycle)*.6180339);
        vec3 p=parcel(u,1.7+.65*seq);vec2 side=vec2(-runDirection.y,runDirection.x);
        float spread=section.x*.32+section.z*(.15*sqrt(u)+.51*u*u);
        float lateral=parcelSeed.y*(.67+.33*abs(parcelSeed.y));
        p.xz+=side*lateral*spread+runDirection*(parcelSeed.z*.54-.30)*spread;
        p.xz+=fallWind*section.z*u*u*(.02+.10*fallGust)*(.35+seq);
        float size=(.7+section.x*.035+section.z*(.093*u+.183*u*u))*(.77+.61*seq);
        impactFraction=parcelSeed.x<0.?1.:0.;
        if(impactFraction>.5){
          // The falling column rebounds at the measured basin. Clouds start
          // narrow, rise above the rock, then fan out downwind and downstream.
          float span=3.35+4.05*parcelSeed.w;
          cycle=fallClock/span+abs(parcelSeed.x);u=fract(cycle);sec=u*span;t=fallClock-sec;
          seq=fract(parcelSeed.w+floor(cycle)*.6180339);
          float pulse=.68+.39*discharge(t-fallSeconds);
          float scale=sqrt(max(1.,releasePoint.y-poolPoint.y))*.049;
          float spreadTime=1.-exp(-sec*.84);
          p=poolPoint;
          p.xz+=side*parcelSeed.y*section.y*(.26+.36*spreadTime);
          vec2 shot=runDirection*(.54+.47*seq)+side*parcelSeed.z*.95;
          p.xz+=shot*scale*(4.5+5.*pulse)*spreadTime;
          p.xz+=runDirection*sec*(.63+1.6*seq)+fallWind*(1.75+4.9*fallGust)*scale*(sec-1.2*spreadTime);
          p.y+=scale*(3.+17.*seq*seq+3.5*pulse)*spreadTime+sec*scale*(.7+1.3*seq);
          size=(1.5+scale*(3.4+9.5*u)*(.72+.81*seq))*(.93+.22*pulse);
        }
        aboveImpact=p.y-poolPoint.y;
        float direction=parcelSeed.z*.34+.18*sin(2.05*seq+.45*t);
        vec2 c=position.xy; c=mat2(cos(direction),sin(direction),-sin(direction),cos(direction))*c;
        c*=mix(vec2(size*(.56+.22*abs(lateral)),size*(2.3+2.6*(1.-u))),vec2(size*(1.82+.24*seq),size*(1.02+.36*seq)),impactFraction);
        gl_Position=projectionMatrix*(viewMatrix*vec4(p,1.)+vec4(c,0.,0.));
        st=uv;life=vec4(u,seq,parcelSeed.w,discharge(t));light=.5+.5*dot(normalize(cameraPosition-p),-fallSun);}`,
    fragmentShader:`uniform sampler2D fallCloud;varying vec2 st;varying vec4 life;varying float light,impactFraction,aboveImpact;
      void main(){vec2 p=st*2.-1.;float radial=dot(p,p);if(radial>1.)discard;
        vec2 seat=vec2(life.y,life.z);
        float opacity,fleck;
        if(impactFraction>.5){
          // Soft billows with no rim: a broad falloff, torn by slow eddies.
          vec3 eddy=texture2D(fallCloud,st*(.30+.20*life.y)+seat+vec2(.06,-.09)*life.x).rgb;
          float soft=(exp(-radial*2.4)-.0907)*1.1;
          fleck=eddy.r;
          opacity=soft*smoothstep(.25,.78,eddy.g*.6+eddy.b*.4+soft*.3)*smoothstep(.03,.2,life.x)
            *(1.-smoothstep(.45,1.,life.x))*(.42+.24*life.w)*smoothstep(-.4,4.5,aboveImpact);
        }else{
          // A falling comet: rounded head below, fibrous tail above.
          float head=.5-.5*p.y;
          float shape=1.-smoothstep(.2,1.,length(vec2(p.x/mix(.28,1.,head),p.y)));
          vec3 fibre=texture2D(fallCloud,st*vec2(.62,.13)+seat).rgb;
          fleck=fibre.b;
          float envelope=smoothstep(.035,.32,life.x)*(1.-smoothstep(.9,1.,life.x));
          opacity=shape*smoothstep(.34,.70,fibre.r*.7+fibre.g*.3+shape*.22)*envelope
            *(.30+.30*life.x)*(.62+.43*life.w)*(.45+.75*head*head);
        }
        if(opacity<.004)discard;
        vec3 spray=mix(vec3(.54,.63,.70),vec3(.97,.97,.94),clamp(.30+.46*fleck+.26*light,0.,1.));
        gl_FragColor=vec4(spray,opacity);}`});
  const cloud=new T.Mesh(sprayGeometry,vapour);
  cloud.name=name+' · entrained moving droplets';cloud.userData.prepareFlightMaterial=true;
  cloud.renderOrder=1;scene.add(cloud);
};
