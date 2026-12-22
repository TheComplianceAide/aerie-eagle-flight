// Refine the existing reflective sea along the surveyed coast so crests can cross
// the ledges and Sand Beach. Each fan ends on unchanged offshore grid edges.
(() => {
  const patches=[];
  const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
  const smooth=(a,b,n)=>{const u=clamp((n-a)/(b-a),0,1);return u*u*(3-2*u);};
  window.prepareAcadiaLedgeField=async function(){
    if(patches.length)return;
    const name='acadia-surf-field.bin',response=await fetch(window.aerieAssetURL?.(name)||name);
    if(!response.ok)throw Error('Cannot open Acadia coastal wave survey');
    const data=await response.arrayBuffer(),d=new DataView(data),loaded=[];
    if(d.getUint32(0)!==0x41534631||d.getUint32(4,true)!==2)throw Error('Invalid coastal wave survey');
    let at=8;
    for(let tile=0;tile<2;tile++){
      const [x,z,width,depth]=[0,4,8,12].map(i=>d.getInt32(at+i,true));
      const nx=d.getUint16(at+16,true)-1,nz=d.getUint16(at+18,true)-1;at+=20;
      if(nx!==Math.ceil(width/1.5)||nz!==Math.ceil(depth/1.5))throw Error('Invalid wave sampling grid');
      const n=(nx+1)*(nz+1),samples=new Uint8Array(data,at,n*4),field=new Float32Array(n*4);
      const exposure=tile?1:.64;
      for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
        const k=(j*(nx+1)+i)*4,edge=Math.min(i*width/nx,(nx-i)*width/nx,j*depth/nz,(nz-j)*depth/nz);
        const facing=clamp((samples[k+1]/127.5-1)*.64+(samples[k+2]/127.5-1)*.77,-1,1);
        field[k]=smooth(0,19,edge)*exposure*(.72+.28*facing);
        field[k+1]=samples[k]/255*116-12;field[k+2]=22*clamp((samples[k+3]/255-.50)/.495,0,1)**2;
      }
      loaded.push({x,z,width,depth,exposure,nx,nz,field});at+=samples.byteLength;
    }
    if(at!==data.byteLength)throw Error('Incomplete wave sampling grid');
    patches.splice(0,patches.length,...loaded);
  };
  // Sand Beach spans two adjacent offshore cells. The interior join
  // is a single column of shared vertices. Keep the original boundary
  // vertices on both sides of the seam when stitching back to open sea.
  function beachGrid(){
    const nx=228,nz=220,field=new Float32Array(4*(nx+1)*(nz+1));
    for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
      const k=4*(j*(nx+1)+i),x=2*i-268,z=2*j-264;
      const edge=2*Math.min(i,nx-i,j,nz-j);
      const radius=Math.hypot((x+42)/265,(z+32)/275);
      field[k]=smooth(0,28,edge)*(1-smooth(.64,1,radius));
      field[k+3]=1;
    }
    return {x:600,z:-834,width:456,depth:440,nx,nz,field,cove:true};
  }
  function makeGrid(T,base,p){
    const {width,widthSegments:n}=base.parameters,step=width/n;
    const col=Math.floor((p.x-(p.cove?p.width/2:0)+width/2)/step),row=Math.floor((p.z+width/2)/step);
    const cell=(col+row*n)*6,source=base.index.array;
    const idx=Array.from(source.subarray(0,cell)).concat(Array.from(source.subarray(cell+(p.cove?12:6))));
    const pos=Array.from(base.attributes.position.array),norm=Array.from(base.attributes.normal.array);
    const uv=Array.from(base.attributes.uv.array),field=Array(base.attributes.position.count*4).fill(0);
    const anchor=pos.length/3,nx=p.nx,nz=p.nz;
    const west=p.x-p.width/2,north=p.z-p.depth/2;
    const coord=(x,z)=>anchor+x+(nx+1)*z;
    for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
      const x=west+p.width*i/nx,z=north+p.depth*j/nz;
      const at=(j*(nx+1)+i)*4;
      pos.push(x,-z,0);norm.push(0,0,1);uv.push(.5+x/width,.5-z/width);
      field.push(p.field[at],p.field[at+1],p.field[at+2],p.field[at+3]);
      if(i<nx&&j<nz){const a=coord(i,j),b=a+nx+1;idx.push(a,b,a+1,b,b+1,a+1);}
    }
    const a=col+row*(n+1),b=a+n+1,c=b+1,d=a+1;
    // Clockwise perimeter in map coordinates. Winding viewed from the air is opposite.
    const half=nx/2;
    const rim=(x,z,dx,dz,count)=>Array.from({length:count+1},(_,i)=>coord(x+i*dx,z+i*dz));
    const edges=p.cove?[
      [a,d,rim(0,0,1,0,half)],[d,d+1,rim(half,0,1,0,half)],
      [d+1,c+1,rim(nx,0,0,1,nz)],
      [c+1,c,rim(nx,nz,-1,0,half)],[c,b,rim(half,nz,-1,0,half)],
      [b,a,rim(0,nz,0,-1,nz)]
    ]:[
      [a,d,Array.from({length:nx+1},(_,i)=>coord(i,0))],
      [d,c,Array.from({length:nz+1},(_,j)=>coord(nx,j))],
      [c,b,Array.from({length:nx+1},(_,i)=>coord(nx-i,nz))],
      [b,a,Array.from({length:nz+1},(_,j)=>coord(0,nz-j))]
    ];
    for(const [left,right,border] of edges){
      idx.push(left,border[border.length-1],right);
      for(let i=0;i+1<border.length;i++)idx.push(left,border[i],border[i+1]);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('surfGrid',new T.Float32BufferAttribute(field,4));
    g.setIndex(idx);g.computeBoundingSphere();return g;
  }
  // The phase turns toward the local bathymetric contour near the beach. Two
  // slightly different periods make individual sets build and pass in groups.
  const waves=`
    float ledgePhase(vec2 p,float bank,float t){
      return .036*dot(p,vec2(.69,.72))+.22*clamp(bank,-5.,80.)+.47*sin(dot(p,vec2(.066,-.052)))+.91*t;
    }
    float ledgeSet(vec2 p,float t){return .71+.18*sin(.178*t+dot(p,vec2(.011,-.016)))+.10*cos(.296*t+dot(p,vec2(.024,.008)));}
  `;
  // Travel time in seconds from the mouth of the cove. As the
  // water shallows, the fronts shorten and bend around Great Head.
  const shoaling=`
    vec3 sandSwell(vec2 pos,float seconds){
      float x=pos.x-640.,z=pos.y+790.,shelf=min(0.,z);
      float delay=-.124*z+.00037*shelf*shelf+.00013*x*x-.026*x;
      float train=6.2831853*((seconds-delay)/7.6+.72);
      float crossing=.146*z-.071*x+1.06*seconds+.59*sin(.064*x+.019*z);
      float fold=train+.43*sin(crossing)+.26*sin(.104*x+.087*z+.63*seconds);
      float setSize=.65+.23*cos(crossing-.3)+.12*sin(.035*x+.068*z+.38*seconds);
      return vec3(fold,crossing,setSize);
    }
    float sandHeight(vec3 wave){
      float f=wave.x;
      // A sheltered cove carries a low swell; taller sets read as dunes.
      return .62*(wave.z*(.91*cos(f)+.31*cos(2.*f+.28)+.13*cos(3.*f+.52))+.12*cos(wave.y));
    }
  `;
  function modifyWater(water){
    const m=water.material;
    m.defaultAttributeValues.surfGrid=[0,0,0,0];
    m.uniforms.coveGain={value:0};
    m.uniforms.ledgeActive={value:0};
    m.vertexShader='uniform float coveGain; attribute vec4 surfGrid; varying vec3 ledgeSea; varying vec2 ledgeFront;\n'+waves+shoaling+m.vertexShader
      .replace('mirrorCoord = modelMatrix * vec4( position, 1.0 );',`
        vec3 wavePoint=position;
        ledgeSea=vec3(0.);ledgeFront=vec2(0.);
        if(surfGrid.w>.5){
          vec3 wave=sandSwell(vec2(position.x,-position.y),time/.65);
          if(surfGrid.x>=.0001)wavePoint.z+=sandHeight(wave)*surfGrid.x*coveGain;
        }else if(surfGrid.x>.0001){
          vec2 p=vec2(position.x,-position.y);
          float bank=surfGrid.y,depth=surfGrid.z,t=time/.65;
          float phase=ledgePhase(p,bank,t),setSize=ledgeSet(p,t);
          float crest=sin(phase),shore=1.-smoothstep(4.,30.,bank);
          float strength=surfGrid.x;
          float height=(.34+.27*shore)*setSize*(crest+.26*(crest*crest-.5))+
                       .094*sin(dot(p,vec2(.080,.145))+1.31*t);
          wavePoint.z+=height*strength*smoothstep(-6.,-.7,bank);
          ledgeFront=vec2(cos(phase),bank);
          ledgeSea=vec3(strength,crest,setSize*(.72+.28*(1.-smoothstep(.3,4.,depth))));
        }
        mirrorCoord = modelMatrix * vec4( wavePoint, 1.0 );`)
      .replace('modelViewMatrix * vec4( position, 1.0 )','modelViewMatrix * vec4( wavePoint, 1.0 )');
    m.fragmentShader='uniform float ledgeActive; varying vec3 ledgeSea; varying vec2 ledgeFront;\n'+shoaling+m.fragmentShader
      .replace('vec3 n=normalize(vec3(slope.x,1.,slope.y));',`
        if(ledgeActive>.5){
          vec3 geometric=cross(dFdx(worldPosition.xyz),dFdy(worldPosition.xyz));
          if(abs(geometric.y)>.000001)slope+=clamp(geometric.xz/geometric.y,vec2(-.34),vec2(.34))*smoothstep(0.,.15,ledgeSea.x);
        }
        // Extend Sand Beach's surveyed 7.6 s swell across the deeper cove.
        // Bend the arrivals around Great Head and shorten their spacing
        // over the shallows. Positive phase is the wake behind the crest.
        vec2 covePos=p-vec2(640.,-790.);
        float coveEdge=length((covePos+vec2(42.,32.))/vec2(265.,275.));
        float cove=(1.-smoothstep(.62,1.,coveEdge))*smoothstep(5.,24.,bank)*
                   (1.-smoothstep(1.4,4.,footprint));
        // The eddies warp the sample coordinates. Use the underlying
        // water footprint for mip selection so adjacent pixels agree.
        vec2 coveDx=dFdx(covePos),coveDy=dFdy(covePos);
        vec3 coveSurf=vec3(0.);
        if(cove>.001){
          float seconds=time/.65,x=covePos.x,z=covePos.y;
          float shelf=min(0.,z);
          vec3 swellAt=sandSwell(p,seconds);
          float fold=swellAt.x,crossing=swellAt.y,setSize=swellAt.z;
          vec2 waveVector=vec2(.0215-.000215*x,.1025-.00061*shelf);
          slope+=.62*cove*(waveVector*sin(fold)*(.81+.47*cos(fold))*setSize+
                       vec2(-.022,.046)*sin(crossing));
          // A broken lip runs faster than the drifting foam it leaves behind.
          // Filter the bubble film in world space, even during steep banks.
          vec2 drift=covePos+vec2(-.47,1.32)*seconds;
          vec2 chop=textureGrad(normalSampler,drift*.014,coveDx*.014,coveDy*.014).rg-.5;
          vec2 flow=drift+chop*3.8+vec2(.48,.84)*sin(crossing);
          vec2 eddy=textureGrad(normalSampler,flow*.048,coveDx*.061,coveDy*.061).rg-.5;
          float froth=textureGrad(foamCells,flow*vec2(.041,.061)+eddy*.072,coveDx*vec2(.061,.088),coveDy*vec2(.061,.088)).r;
          float web=textureGrad(foamCells,flow*.136+eddy*.098,coveDx*.19,coveDy*.19).r;
          float curl=.16*sin(.43*flow.x+.29*flow.y+chop.y*3.)+.09*sin(.77*flow.x-.63*flow.y);
          float broken=fold+1.12*chop.x+.63*eddy.y+curl;
          float breaking=smoothstep(.36,.92,setSize+.66*chop.y+.64*eddy.x);
          float lip=smoothstep(.89,.999,cos(broken));
          float ridge=smoothstep(.975,.999,cos(broken+.12));
          float wake=smoothstep(.19,.96,cos(broken-.86))*(1.-.89*lip);
          float film=.22*froth+.78*web;
          float white=(lip*(.19+.68*film)+ridge*.34)*(.14+.86*breaking)+
                      wake*(.022+.69*film)*breaking;
          // The wind shears spray back off the crest. Below it, the
          // steep forward wall transmits blue-green light while the
          // trough falls into shadow. Resolve the thin rim only up close.
          float nearFace=1.-smoothstep(.28,1.24,footprint);
          float face=smoothstep(.36,1.,cos(fold+.62))*setSize;
          float curlShadow=smoothstep(.71,.995,cos(broken+.43));
          float undercut=clamp(.83*curlShadow+.50*smoothstep(-.2,.9,-cos(fold)),0.,1.);
          float spilling=smoothstep(.36,.82,.53*film+.36*breaking+.26*setSize);
          float cascade=smoothstep(.47,.995,cos(broken+.18+.16*eddy.x))*spilling;
          float spindrift=smoothstep(.33,.91,cos(broken-.56-.61*chop.x))*
                           smoothstep(.29,.69,web)*(.12+.55*breaking);
          white+=nearFace*(cascade*(.29+.62*web)+spindrift);
          // The curl top fragments before the foam slides down its
          // forward face. Older rafts turn in the eddies behind it.
          vec2 along=vec2(x+.17*z,z-.17*x);
          float pulse=sin(.074*along.x+.017*z+.37*seconds+1.2*sin(.032*x-.21*seconds));
          float reach=smoothstep(.23,.9,setSize+.26*pulse+.31*chop.x);
          float peel=fold+.46*pulse+.54*sin(.121*x+.42*seconds)+1.68*chop.y;
          float sheet=smoothstep(.51,.98,cos(peel+.32+.87*eddy.x));
          float flood=smoothstep(-.31,.93,cos(peel-1.03))*(1.-.67*sheet);
          float fizz=smoothstep(.18,.71,.24*froth+.76*web+.67*eddy.y);
          float tendrils=flood*reach*(.21+.93*fizz);
          float tip=sheet*(.42+.75*fizz)*(.18+.82*reach);
          float waterfall=tip+tendrils+.36*white*reach;
          float crestLight=smoothstep(.31,1.,cos(fold+.86))*setSize;
          float groove=smoothstep(.23,.99,cos(fold+1.85))*(.56+.37*reach);
          // A breaking sheet entrains tiny bubbles. As the sheet drains
          // it separates into streaks sheared along the advancing front.
          // Resolve the bubble field in metres so it recedes during a bank.
          vec2 drawdown=along+vec2(.41,1.59)*seconds+vec2(1.4*chop.y,.78*pulse);
          vec2 shear=drawdown*vec2(.083,.157)+eddy*.22;
          vec2 lather=textureGrad(normalSampler,shear,coveDx*.19,coveDy*.19).rg-.5;
          float foamGrain=textureGrad(foamCells,shear*2.16+lather*.37,coveDx*.49,coveDy*.49).r;
          float aerated=smoothstep(.12,.69,.13*web+.53*foamGrain+.11*froth+.81*lather.y+.23*reach);
          float holes=smoothstep(.19,.76,.52*reach+.45*breaking+1.35*chop.x+.85*eddy.y);
          float breakup=.37+.63*holes;
          float oldWake=smoothstep(-.39,.84,cos(peel-1.23))*(1.-.78*sheet);
          float brokenLip=smoothstep(.63,.98,cos(peel+.29+1.09*eddy.x+.43*lather.y));
          float feather=brokenLip*(.46+.47*breaking)+oldWake*reach*(.12+.84*aerated);
          float churn=feather*(.59+.94*aerated)+.31*white*(.47+.72*foamGrain);
          waterfall=mix(waterfall,churn*breakup,.98*nearFace);
          // Under the broken lip the sea darkens between separate
          // wakes. The foam above the surface keeps its own brightness.
          groove=max(groove,nearFace*(.50+.33*holes+.14*lather.y));
          crestLight*=.63+.42*aerated;
          // Break selectively as the wave enters the measured coastal
          // margin. Keep swell height, phase, and the existing wet film.
          float surfZone=1.-smoothstep(7.,40.,bank);
          float spillingSet=smoothstep(.43,.77,.40*reach+.22*aerated+.21*holes+.18*pulse+.27*eddy.x);
          float caps=mix(.035+.27*spillingSet,.78+.22*spillingSet,surfZone);
          float transmitted=mix(.20+.19*spillingSet,1.,surfZone);
          // Only the breaking line and a few torn rafts catch the moon.
          // A crest filled with foam reads as a pale dome.
          float lipLine=smoothstep(.945,.998,cos(broken+.06))*smoothstep(.12,.55,aerated)*(.45+.55*breaking);
          float rafts=smoothstep(.45,.95,waterfall*caps)*smoothstep(.55,.88,foamGrain)*.30;
          float moonFoam=mix(max(lipLine,rafts),.10*waterfall*caps,smoothstep(.9,3.,footprint));
          coveSurf=cove*vec3(moonFoam,crestLight*(.91+.63*film)*transmitted,
                            max(groove,undercut*.83)*mix(.67,1.,surfZone));
        }
        vec3 n=normalize(vec3(slope.x,1.,slope.y));`)
      .replace('gl_FragColor=vec4(radiance,alpha);',`
        // At the islands the bathymetric grid carries a pair of quadrature
        // samples. Follow that crest over the shelf, even at the phase wrap.
        vec2 tideDx=dFdx(p),tideDy=dFdy(p);
        float reach=smoothstep(.002,.29,ledgeSea.x)*(1.-smoothstep(3.,13.,footprint));
        if(reach>.001){
          float seconds=time/.65;
          vec2 offshore=away*inversesqrt(max(.001,dot(away,away)));
          // Do not integrate a spatially varying current forever. The
          // uniform drift can travel indefinitely, the eddy stays local.
          vec2 flow=p+vec2(.71,.88)*seconds+offshore*(1.34*sin(seconds*.64));
          vec2 trail=textureGrad(normalSampler,flow*.038,tideDx*.038,tideDy*.038).rg-.5;
          vec2 stream=flow+2.88*trail+vec2(.91,.63)*sin(dot(p,vec2(.17,.33))+.37*seconds);
          float cells=textureGrad(foamCells,stream*.086,tideDx*.123,tideDy*.123).r;
          float streak=textureGrad(foamCells,stream*.031,tideDx*.047,tideDy*.047).r;
          float shift=1.8*trail.x+.52*trail.y+.26*sin(.48*p.x-.38*p.y+.41*seconds);
          vec2 waveTurn=vec2(ledgeSea.y,ledgeFront.x);
          float rim=dot(waveTurn,vec2(cos(shift),sin(shift)));
          float wake=dot(waveTurn,vec2(cos(shift-.98),sin(shift-.98)));
          float shelf=1.-smoothstep(6.,35.,ledgeFront.y);
          float run=1.-smoothstep(.85,9.,abs(ledgeFront.y-1.+3.*trail.y));
          float force=smoothstep(.27,.83,ledgeSea.z+.41*trail.y+.34*(streak-.5));
          float spilling=smoothstep(.63,.97,rim)*(.28+.72*force);
          float frothing=smoothstep(.22,.79,.50*cells+.36*streak+.38*trail.y+.21*force);
          float lace=spilling*(.49+.61*frothing)+smoothstep(.05,.98,wake)*(.08+.79*frothing);
          // Secondary wind waves steepen on the face of the incoming swell.
          float runnel=.43*ledgeFront.y+dot(p,vec2(-.14,.096))+1.36*seconds+shift;
          float spill=cos(runnel)*(1.-smoothstep(2.1,7.,footprint));
          float spume=smoothstep(.42,.98,spill)*(.50+.50*rim);
          float sheet=max(shelf*lace,run*(.31+1.8*frothing));
          sheet+=spume*(.25+1.28*frothing)*(.47+.53*force);
          float wall=smoothstep(.1,1.,ledgeFront.x)*shelf;
          vec3 sea=radiance*mix(vec3(.025,.07,.112),vec3(.37,.56,.59),smoothstep(-.31,.83,rim+.81*spill));
          sea+=vec3(.001,.010,.009)*wall*(.32+.68*force);
          vec3 milk=vec3(.062,.074,.092)*(.54+.83*cells+.19*streak);
          radiance=mix(radiance,mix(sea,milk,min(.96,smoothstep(.09,.62,sheet))*(1.-.91*cove)),reach);
        }
        gl_FragColor=vec4(radiance,alpha);`)
      .replace('float surfLine=outerBar*','float surfLine=outerBar*(1.-.92*cove)*')
      // Foam sits above the reflected sky. Composite in linear light after
      // the landscape and shore passes have adjusted the water's radiance.
      .replace('#include <colorspace_fragment>',`
        gl_FragColor.rgb*=1.-.69*coveSurf.z;
        gl_FragColor.rgb+=vec3(.001,.009,.010)*coveSurf.y;
        gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.096,.114,.138),min(.90,coveSurf.x));
        #include <colorspace_fragment>`)
      .replace(/float white=oceanSurf[^;]+;/,`$&
        if(ledgeSea.x>.001){
          float distanceToRock=island.r*116.-12.;
          float breakerLip=smoothstep(.46,.93,ledgeSea.y)*ledgeSea.z*(1.-smoothstep(1.,14.,distanceToRock));
          float draining=(1.-smoothstep(.1,5.,abs(distanceToRock+.65)))*(.26+.16*max(0.,-ledgeSea.y));
          float localFoam=(breakerLip+draining)*(.14+.62*lace+.22*bubbles)*(.61+.39*foamPatch);
          white=mix(white,localFoam,smoothstep(0.,.40,ledgeSea.x));
        }`);
    m.needsUpdate=true;
  }
  // Use the same diagonal as the rendered triangles. Interpolating four water
  // samples bilinearly would leave flying wingtips on a different surface.
  function seaSurface(p,x,z,t){
    const west=p.x-p.width/2,north=p.z-p.depth/2;
    const u=clamp((x-west)*p.nx/p.width,0,p.nx),v=clamp((z-north)*p.nz/p.depth,0,p.nz);
    const i=Math.min(p.nx-1,Math.floor(u)),j=Math.min(p.nz-1,Math.floor(v)),a=u-i,b=v-j;
    function h(ii,jj){
      const k=4*(jj*(p.nx+1)+ii),strength=p.field[k];if(strength<.0001)return 0;
      const px=west+ii*p.width/p.nx,pz=north+jj*p.depth/p.nz,bank=p.field[k+1];
      if(p.cove){
        const x=px-640,z=pz+790,shelf=Math.min(0,z);
        const delay=-.124*z+.00037*shelf*shelf+.00013*x*x-.026*x;
        const crossing=.146*z-.071*x+1.06*t+.59*Math.sin(.064*x+.019*z);
        const f=2*Math.PI*((t-delay)/7.6+.72)+.43*Math.sin(crossing)+.26*Math.sin(.104*x+.087*z+.63*t);
        const size=.65+.23*Math.cos(crossing-.3)+.12*Math.sin(.035*x+.068*z+.38*t);
        return .62*strength*(size*(.91*Math.cos(f)+.31*Math.cos(2*f+.28)+.13*Math.cos(3*f+.52))+.12*Math.cos(crossing));
      }
      const phase=.036*(.69*px+.72*pz)+.22*clamp(bank,-5,80)+.47*Math.sin(.066*px-.052*pz)+.91*t;
      const set=.71+.18*Math.sin(.178*t+.011*px-.016*pz)+.10*Math.cos(.296*t+.024*px+.008*pz);
      const c=Math.sin(phase),crest=(.34+.27*(1-smooth(4,30,bank)))*set*(c+.26*(c*c-.5));
      return (crest+.094*Math.sin(.08*px+.145*pz+1.31*t))*strength*smooth(-6,-.7,bank);
    }
    if(a+b<=1)return (1-a-b)*h(i,j)+a*h(i+1,j)+b*h(i,j+1);
    return (a+b-1)*h(i+1,j+1)+(1-b)*h(i+1,j)+(1-a)*h(i,j+1);
  }
  function throwSpray(T,scene,p,ground){
    const origins=[],directions=[],seeds=[];
    const anchors=[],rise=.16;
    const height=(x,z)=>ground(x,z)-rise;
    for(let z=p.z-p.depth/2+15;z<p.z+p.depth/2-15;z+=3.2)for(let x=p.x-p.width/2+15;x<p.x+p.width/2-15;x+=3.2){
      const h=height(x,z);if(h<-.45||h>1.05)continue;
      const dx=(height(x+1.3,z)-height(x-1.3,z))/2.6,dz=(height(x,z+1.3)-height(x,z-1.3))/2.6;
      const s=Math.hypot(dx,dz);if(s<.21||s>4.3||anchors.some(a=>Math.hypot(a[0]-x,a[1]-z)<6.2))continue;
      const nx=dx/s,nz=dz/s;
      const contact=[x-clamp(h/s,-1.6,1.6)*nx,z-clamp(h/s,-1.6,1.6)*nz];
      if(ground(contact[0]-3*nx,contact[1]-3*nz)>.1)continue;
      anchors.push(contact);
      for(let j=0;j<14;j++){
        const r=(j*.61803+anchors.length*.381966)%1;
        origins.push(contact[0],rise,contact[1]);directions.push(nx,nz);
        seeds.push(r,((j+3)*.754877+anchors.length*.193)%1,((j+7)*.56984+anchors.length*.287)%1);
      }
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(origins,3));
    g.setAttribute('landward',new T.Float32BufferAttribute(directions,2));g.setAttribute('grain',new T.Float32BufferAttribute(seeds,3));
    const uniforms={seconds:{value:0},pixelHeight:{value:1080},exposure:{value:p.exposure}};
    const m=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
      vertexShader:'attribute vec2 landward;attribute vec3 grain;uniform float seconds,pixelHeight,exposure;varying float opacity;'+waves+`
        void main(){
          float phase=ledgePhase(position.xz,0.,seconds),strength=ledgeSet(position.xz,seconds);
          float age=mod(phase-1.28-1.15*grain.x,6.2831853)/.91;
          float alive=1.-smoothstep(.22,.83,age);
          vec2 tangent=vec2(-landward.y,landward.x);
          vec3 q=position;
          q.xz+=tangent*((grain.x-.5)*2.6+age*(grain.z-.5)*1.6)+landward*(.27+age*(.67+grain.y));
          q.y+=.23+age*(2.9+2.7*grain.y)*strength-4.905*age*age;
          vec4 view=modelViewMatrix*vec4(q,1.);
          float diameter=(.045+.16*grain.z)*pixelHeight*projectionMatrix[1][1]/(2.*max(1.,-view.z));
          gl_Position=projectionMatrix*view;gl_PointSize=clamp(diameter,1.,24.);
          opacity=alive*strength*exposure*clamp(diameter,.03,1.)*smoothstep(.01,.22,q.y)*
                  (1.-smoothstep(100.,230.,length(view.xyz)));
        }`,
      fragmentShader:`varying float opacity;void main(){
        float r=length(gl_PointCoord-.5)*2.;float alpha=(1.-smoothstep(.18,1.,r))*opacity*.49;
        if(alpha<.006)discard;gl_FragColor=vec4(.18,.225,.275,alpha);
        #include <colorspace_fragment>
      }`});
    m.userData.acadiaNight=true;
    const spray=new T.Points(g,m);spray.name='Surveyed ledge · breaking spray';spray.visible=false;
    spray.renderOrder=7;scene.add(spray);const size=new T.Vector2();
    spray.onBeforeRender=renderer=>{renderer.getDrawingBufferSize(size);uniforms.pixelHeight.value=size.y;};
    return spray;
  }
  window.makeAcadiaLedgeSurf=function(T,scene,water,ground){
    const base=water.geometry,grids=[],spray=[];
    // The coarse mesh is unchanged outside the visible cove.
    const regions=patches.slice();
    if(base.parameters?.width===38400&&base.parameters.widthSegments===64)regions.push(beachGrid());
    let active=-1,coveGain=0;
    return {
      lightWater(){
        modifyWater(water);
        water.material.uniforms.ledgeActive.value=active<0?0:1;
        water.material.uniforms.coveGain.value=coveGain;
      },
      seaSurface(x,z,t){
        const p=regions[active];
        if(!p||Math.abs(x-p.x)>p.width/2||Math.abs(z-p.z)>p.depth/2)return water.position.y;
        return water.position.y+seaSurface(p,x,z,t)*(p.cove?coveGain:1);
      },
      update(t,player){
        const distances=regions.map(p=>Math.hypot(player.x-p.x,player.z-p.z,player.y||0));
        const next=distances.findIndex((d,i)=>d<(i===active?850:740));
        if(next!==active){
          if(active>=0&&spray[active])spray[active].visible=false;
          if(next>=0&&!grids[next])grids[next]=makeGrid(T,base,regions[next]);
          water.geometry=next<0?base:grids[next];active=next;
          if(water.material.uniforms.ledgeActive)water.material.uniforms.ledgeActive.value=active<0?0:1;
        }
        // Reach still water before either mesh switch, including on the way in.
        coveGain=regions[active]?.cove?1-smooth(355,715,distances[active]):0;
        if(water.material.uniforms.coveGain)water.material.uniforms.coveGain.value=coveGain;
        if(active>=0&&!regions[active].cove&&distances[active]<245&&!spray[active])spray[active]=throwSpray(T,scene,patches[active],ground);
        if(active>=0&&spray[active]){
          spray[active].visible=distances[active]<245;
          spray[active].material.uniforms.seconds.value=t;
        }
      }
    };
  };
  window.makeAcadiaLedgeSurf.bedWeight=function(x,z){
    for(const p of patches){
      const margin=Math.min(p.width/2-Math.abs(x-p.x),p.depth/2-Math.abs(z-p.z));
      if(margin>0){const u=clamp(margin/14,0,1);return u*u*(3-2*u);}
    }
    return 0;
  };
})();
