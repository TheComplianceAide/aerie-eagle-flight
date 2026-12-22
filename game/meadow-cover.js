// Real grass for low passes. The painted ground stays the authority: a small
// top-down copy of the terrain, drawn with the terrain's own materials, gives
// every clump the colour, shade and cloud cover of the soil it grows from. Bare
// rock, snow, sand, sinter and water have colours no grass grows on.
//
// Clumps are bent ribbons, each carrying a painted spray of fine tapered leaves.
// They blend over the ground back to front and leave the depth buffer alone, so
// every later pass treats a leaf pixel as the soil beneath it. That is what keeps
// the outer edge of the grass out of sight. Clumps sit on a world-metre hash.
window.makeMeadowCover=function makeMeadowCover(T,renderer,scene,world){
  // Yellowstone's world lays its own basin floor plants.
  if(!renderer.capabilities.isWebGL2||world.region==='yellowstone')return null;
  const gl=renderer.getContext(),region=world.region;
  const touch=matchMedia('(pointer: coarse)').matches;
  // Summer height in metres and the share of cured, straw-coloured leaves.
  const [stature,cured]=({swiss:[.25,.10],alaska:[.30,.14],yellowstone:[.30,.50],canyon:[.24,.68],
    crater:[.22,.42],lofoten:[.24,.55],acadia:[.30,.30],labrador:[.26,.24],moosehead:[.38,.14],
    surry:[.34,.16],winnipesaukee:[.33,.18],yosemite:[.36,.34],dixville:[.32,.13]})[region]??[.30,.2];
  // Near and far clumps: cell size, clumps per square metre, leaves (ribbons)
  // per clump, rows along a ribbon, width, the two fades in metres and the most
  // clumps drawn. At most 57,600 ribbons on a desktop and 14,800 on a phone.
  const rings=touch?[
    {cell:4,density:3.6,blades:4,rows:[0,.4,.74,1],girth:1.5,fade:[-2,-1,9,15],capacity:2500,order:1.31},
    {cell:8,density:.76,blades:3,rows:[0,.58,1],girth:2.3,fade:[8,14,22,34],capacity:1600,order:1.3}
  ]:[
    {cell:4,density:9,blades:6,rows:[0,.4,.74,1],girth:1,fade:[-2,-1,13,20],capacity:6800,order:1.31},
    {cell:8,density:2.2,blades:3,rows:[0,.58,1],girth:2,fade:[11,18,30,46],capacity:5600,order:1.3}
  ];
  const reach=rings[1].fade[3];
  // The copy of the ground: half a metre to a texel, so that moving it in whole
  // steps of 4 m samples the same spots and no clump changes colour.
  const resolution=touch?216:288,half=resolution/4;
  const profile=window.aerieCanopyProfile(world);
  // On the western shore the perch surface reports crown height, or misses the
  // fan's relief, over open flats: plant there on the drawn ground itself.
  const perched=world.habitat?.surface||world.elevation||world.height;
  const surface=region==='swiss'&&world.elevation?(x,z)=>x<-300?world.elevation(x,z):perched(x,z):perched;
  const level=Number.isFinite(world.waterLevel)?world.waterLevel:null;
  const wind=window.getCanopyWind(T,scene);
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));

  const ground=new T.WebGLRenderTarget(resolution,resolution,{depthBuffer:false,generateMipmaps:false,
    minFilter:T.LinearFilter,magFilter:T.LinearFilter});
  const above=new T.OrthographicCamera(-half,half,half,-half,-3000,6000);
  above.up.set(0,0,-1);

  // Sprays of leaves, painted once, four across and two up. Upper row: fine
  // fescue, broad meadow blades, stalks in seed and cured straw. Lower row: two
  // runs of short sward, a few small flowers and, seen from above, a mat of
  // short leaves with the shade between them. Red holds half the leaf's
  // brightness, green its dryness, blue its seed or petal, all multiplied by
  // coverage so that the smaller mip levels average correctly.
  function sprays(){
    const wide=512,tall=256,lane=128,paint=new Float32Array(wide*tall*2*4),mean=[];
    let seed=191;
    const random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
    function stroke(cell,ax,ay,bx,by,ra,rb,shadeA,shadeB,dryA,dryB,head){
      const column=cell%4,floor=Math.floor(cell/4)*tall,r=Math.max(ra,rb)+1;
      const dx=bx-ax,dy=by-ay,length=dx*dx+dy*dy||1;
      for(let y=Math.max(0,Math.floor(Math.min(ay,by)-r));y<=Math.min(tall-3,Math.ceil(Math.max(ay,by)+r));y++)
      for(let x=Math.max(2,Math.floor(Math.min(ax,bx)-r));x<=Math.min(lane-3,Math.ceil(Math.max(ax,bx)+r));x++){
        const px=x-ax,py=y-ay,u=clamp((px*dx+py*dy)/length,0,1);
        const ex=px-dx*u,ey=py-dy*u,distance=Math.hypot(ex,ey),radius=ra+(rb-ra)*u;
        const cover=clamp(radius-distance+.5,0,1);
        if(cover<=0)continue;
        // One half of a folded leaf catches more light than the other.
        const fold=1+.16*clamp((ex*dy-ey*dx)/(Math.sqrt(length)*radius),-1,1);
        const at=((floor+y)*wide+column*lane+x)*4,shade=clamp((shadeA+(shadeB-shadeA)*u)*fold*.5,0,1),dry=dryA+(dryB-dryA)*u;
        paint[at]=shade*cover+paint[at]*(1-cover);
        paint[at+1]=dry*cover+paint[at+1]*(1-cover);
        paint[at+2]=head*cover+paint[at+2]*(1-cover);
        paint[at+3]=cover+paint[at+3]*(1-cover);
      }
    }
    // A tapering leaf along a curve from the crown through a bend to its tip.
    function leaf(cell,from,bend,tip,girth,light,dry,tipDry,point){
      let px=from,py=0,pr=girth*.3,ps=.62*light,pd=dry;
      for(let i=1;i<=16;i++){
        const s=i/16,a=(1-s)*(1-s),b=2*s*(1-s),c=s*s;
        const x=a*from+b*bend[0]+c*tip[0],y=b*bend[1]+c*tip[1];
        const radius=girth*.5*(1-Math.pow(s,point??1.8))*Math.min(1,.6+s*2)+.3;
        const shade=(.62+.68*Math.min(1,s*1.15))*light;
        const dried=clamp(dry+tipDry*Math.max(0,s-.62)/.38,0,1);
        stroke(cell,px,py,x,y,pr,radius,ps,shade,pd,dried,0);
        px=x;py=y;pr=radius;ps=shade;pd=dried;
      }
    }
    // Leaves from one crown: spread of the tips, height and arch.
    function fan(cell,count,girth,spread,low,high,dryShare,arch){
      for(let i=0;i<count;i++){
        const side=(i+.5)/count*2-1+(random()-.5)*.5;
        const from=lane*.5+side*22+(random()-.5)*18;
        const height=tall*(low+(high-low)*random());
        const end=lane*.5+side*spread*(.45+.55*random());
        const droop=random()<arch?.22+.3*random():0;
        const dry=random()<dryShare?.75+.25*random():0;
        leaf(cell,from,[from+(end-from)*.34+(random()-.5)*16,height*(.66+droop*.9)],
          [end,height*(1-droop)],girth*(.65+.7*random()),.82+.36*random(),dry,random()<.45?.85:0);
      }
    }
    // A run of short growth rooted right across the ribbon.
    function sward(cell,count,girth,low,high,dryShare){
      for(let i=0;i<count;i++){
        const from=10+(i+random())*(lane-20)/count;
        const lean=(random()-.5)*40+(from-lane*.5)*.16;
        const height=tall*(low+(high-low)*random()*random()+.18*random())*(1-.25*Math.pow(Math.abs(from/lane*2-1),3));
        const dry=random()<dryShare?.75+.25*random():0;
        leaf(cell,from,[from+lean*.3+(random()-.5)*12,height*.7],[from+lean,height*(.82+.18*random())],
          girth*(.65+.7*random()),.76+.44*random(),dry,random()<.4?.8:0);
      }
    }
    fan(0,54,3.2,62,.38,.98,.14,.48);
    fan(1,32,5.8,60,.42,.98,.10,.58);
    // Stalks that carry seed, over a few short leaves.
    fan(2,24,3.0,58,.18,.5,.2,.4);
    for(let i=0;i<6;i++){
      const from=lane*.5+(random()-.5)*26,end=lane*.5+((i+.5)/6*2-1)*46+(random()-.5)*14;
      const top=tall*(.66+.3*random()),bend=[from+(end-from)*.3,top*.62];
      leaf(2,from,bend,[end,top],2.6,1.1,.55,.45,6);
      const lean=(end-bend[0])/(top-bend[1]);
      for(let k=0;k<13;k++){
        const down=k/13*.23*top,flank=(k%2?1:-1)*(2.2+4.5*Math.sin(Math.PI*(k+1)/14));
        const x=end-lean*down+flank*(.5+.7*random()),y=top-down+(random()-.5)*3;
        stroke(2,x,y-3,x+flank*.22,y+3.4,1.9,1.1,1.05+.3*random(),1.25,.9,1,.95);
      }
    }
    fan(3,44,3.2,62,.3,.95,1,.6);
    fan(3,12,3.0,50,.35,.7,0,.3);
    sward(4,104,3.2,.2,.72,.14);
    sward(5,66,4.6,.22,.8,.2);
    // Flowers: small heads on short stems among leaves.
    sward(6,56,3.2,.2,.55,.12);
    for(let i=0;i<7;i++){
      const from=18+random()*92,x=from+(random()-.5)*22,y=tall*(.45+.4*random());
      leaf(6,from,[from+(x-from)*.3,y*.6],[x,y],2.2,1,0,0,6);
      for(let k=0;k<5;k++){
        const a=k*1.2566+random();
        stroke(6,x,y,x+Math.cos(a)*4.4,y+Math.sin(a)*3.6,2.6,1.9,1.5,1.5,0,0,1);
      }
    }
    // The mat. Its cell is twice as tall as it is wide and lies on a square.
    for(let y=0;y<tall-3;y++)for(let x=2;x<lane-2;x++){
      const r=Math.hypot(x/lane*2-1,y/tall*2-1),at=((tall+y)*wide+3*lane+x)*4;
      const cover=.45*clamp(1-r*r,0,1);
      paint[at]=.5*.62*cover;paint[at+3]=cover;
    }
    for(let i=0;i<300;i++){
      const a=random()*6.2832,r=Math.sqrt(random())*.84,turn=a+(random()-.5)*2.6;
      let x=lane*.5+Math.cos(a)*r*lane*.5,y=tall*.5+Math.sin(a)*r*tall*.5;
      const length=7+13*random(),light=.7+.6*random(),dry=random()<.2?.8+.2*random():0;
      const bow=(random()-.5)*.9;
      let px=x,py=y,pr=1.9;
      for(let j=1;j<=4;j++){
        const s=j/4,heading=turn+bow*s;
        x+=Math.cos(heading)*length/4;y+=Math.sin(heading)*length/2;
        const radius=1.9*(1-s*s)+.3;
        stroke(7,px,py,x,y,pr,radius,(.62+.2*j)*light,(.82+.2*j)*light,dry,dry,0);
        px=x;py=y;pr=radius;
      }
    }
    for(let y=0;y<tall;y++)for(let x=0;x<lane;x++){
      const r=Math.hypot(x/lane*2-1,y/tall*2-1),at=((tall+y)*wide+3*lane+x)*4;
      const edge=clamp((1-r)/.4,0,1);
      for(let k=0;k<4;k++)paint[at+k]*=edge;
    }
    const bytes=new Uint8Array(wide*tall*2*4),sum=Array.from({length:8},()=>[0,0]);
    for(let i=0;i<paint.length;i+=4){
      for(let k=0;k<4;k++)bytes[i+k]=Math.round(255*paint[i+k]);
      const at=i/4,cell=Math.floor(at%wide/lane)+4*Math.floor(at/wide/tall);
      sum[cell][0]+=2*paint[i];sum[cell][1]+=paint[i+3];
    }
    for(const [light,cover] of sum)mean.push(cover?light/cover:1);
    const texture=new T.DataTexture(bytes,wide,tall*2,T.RGBAFormat);
    texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;
    texture.generateMipmaps=true;texture.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    texture.needsUpdate=true;
    return {texture,mean};
  }
  const painted=sprays();

  // Loose stones on one half, moss on the other. Ragged outlines, each stone
  // lit from above, so that nothing reads as a dot. Red is half the brightness.
  function rubble(){
    const lane=128,paint=new Float32Array(lane*lane*2*4);
    let seed=877;
    const random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
    function lump(side,cx,cy,r,shade,relief){
      const turn=random()*6.2832,long=.6+.4*random(),a=random()*6.2832,b=random()*6.2832;
      const co=Math.cos(turn),si=Math.sin(turn);
      for(let y=Math.max(0,Math.floor(cy-r-1));y<=Math.min(lane-1,Math.ceil(cy+r+1));y++)
      for(let x=Math.max(0,Math.floor(cx-r-1));x<=Math.min(lane-1,Math.ceil(cx+r+1));x++){
        const dx=x-cx,dy=y-cy,u=dx*co+dy*si,v=(dy*co-dx*si)/long,angle=Math.atan2(v,u);
        const edge=r*(1+.2*Math.sin(3*angle+a)+.13*Math.sin(5*angle+b));
        const cover=clamp(edge-Math.hypot(u,v)+.5,0,1);
        if(cover<=0)continue;
        const at=(y*lane*2+side*lane+x)*4;
        const light=clamp(shade*(1+relief*dy/r)*(.9+.2*random())*.5,0,1);
        paint[at]=light*cover+paint[at]*(1-cover);
        paint[at+3]=cover+paint[at+3]*(1-cover);
      }
    }
    // Scattered toward the middle, a few larger stones among much grit.
    function scatter(side,count,small,large,low,high,relief,under){
      for(let i=0;i<count;i++){
        const a=random()*6.2832,d=Math.pow(random(),.7)*lane*.45,r=small+(large-small)*Math.pow(random(),3);
        const x=lane*.5+Math.cos(a)*d,y=lane*.5+Math.sin(a)*d;
        if(under)lump(side,x+r*.25,y-r*.45,r,under,0);
        lump(side,x,y,r,low+(high-low)*random(),relief);
      }
    }
    scatter(0,120,1.2,7.5,.75,1.3,.32,.45);
    // Moss: cushions built of many small tufts.
    for(let i=0;i<11;i++){
      const a=random()*6.2832,d=Math.sqrt(random())*lane*.34,r=5+11*random();
      const x=lane*.5+Math.cos(a)*d,y=lane*.5+Math.sin(a)*d,tone=.75+.5*random();
      for(let k=0;k<r*r*.55;k++){
        const e=random()*6.2832,f=Math.sqrt(random())*r;
        lump(1,x+Math.cos(e)*f,y+Math.sin(e)*f*.8,1.1+1.4*random(),
          tone*(1.12-.45*f/r)*(.8+.45*random()),.3);
      }
    }
    const bytes=new Uint8Array(paint.length);
    for(let i=0;i<paint.length;i+=4){
      bytes[i]=Math.round(255*paint[i]);bytes[i+3]=Math.round(255*paint[i+3]);
    }
    const texture=new T.DataTexture(bytes,lane*2,lane,T.RGBAFormat);
    texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;
    texture.generateMipmaps=true;texture.needsUpdate=true;
    return texture;
  }
  const grit=rubble();

  const sunMask=world.sunMask?.isTexture?world.sunMask:null;
  const night=region==='acadia';
  const shared={...wind.uniforms,clock:{value:0},meadowPixel:{value:.002},
    meadowGround:{value:ground.texture},meadowRect:{value:new T.Vector4(0,0,1/(2*half),0)},
    meadowSun:{value:world.sunDirection},meadowShade:{value:sunMask},
    meadowSpan:{value:world.forestLightSpan||8000},
    meadowSprays:{value:painted.texture},meadowMean:{value:painted.mean},meadowGrit:{value:grit}};

  function material(ring){
    return new T.ShaderMaterial({side:T.DoubleSide,forceSinglePass:true,transparent:true,
      premultipliedAlpha:true,depthWrite:false,
      uniforms:{...shared,meadowFade:{value:new T.Vector4(...ring.fade)},meadowGirth:{value:ring.girth},
        meadowFlat:{value:Math.round(ring.blades/3)},meadowBlades:{value:ring.blades}},
      vertexShader:`${wind.glsl}
        attribute vec4 planting,trait,lay;attribute vec3 blade;
        uniform float clock,meadowPixel,meadowGirth,meadowSpan,meadowFlat,meadowBlades;
        uniform vec4 meadowRect,meadowFade;uniform float meadowMean[8];uniform vec3 meadowSun;
        uniform sampler2D meadowGround;
        ${sunMask?'uniform sampler2D meadowShade;':''}
        varying vec2 meadowAt;varying vec3 meadowBed;varying vec4 meadowLook;varying float petal;
        float meadowKey(float n){return fract(sin(n*12.9898)*43758.5453);}
        // Grass grows on olive, green and straw. Grey rock, white snow and
        // sinter, pale sand, red stone and water stay bare.
        float meadowLeaf(vec4 soil,float kind){
          float high=max(soil.r,max(soil.g,soil.b)),low=min(soil.r,min(soil.g,soil.b));
          float chroma=(high-low)/max(high,.01);
          float green=smoothstep(-.16,-.04,(soil.g-soil.r)/max(soil.g,.01));
          float straw=smoothstep(-.36,-.24,(soil.g-soil.r)/max(soil.r,.01));
          // Cured grass is a stronger yellow than sand or gravel of the same tone.
          float leafy=max(green*smoothstep(.09,.21,chroma),.72*straw*smoothstep(.23,.38,chroma))
                     *smoothstep(.03,.15,(soil.g-soil.b)/max(soil.g,.01));
          // Dry benches and beaches carry scattered bunchgrass in grit of any warm hue.
          if(kind>1.5)leafy=max(leafy,.55*smoothstep(.08,.2,chroma)*step(soil.b,soil.g)*step(soil.g,soil.r));
          return leafy*(1.-smoothstep(.54,.70,low))*(1.-smoothstep(.72,.86,high)*(1.-green))*step(.5,soil.a);
        }
        void main(){
          meadowAt=vec2(0.);meadowBed=vec3(0.);meadowLook=vec4(0.);petal=0.;
          gl_Position=vec4(2.,2.,2.,1.);
          vec3 root=planting.xyz;float height=planting.w,rank=trait.y,kind=trait.z;
          float range=distance(cameraPosition,root);
          // High ranks leave first, and each clump shrinks away on its own.
          float keep=smoothstep(meadowFade.x,meadowFade.y,range)*(1.-smoothstep(meadowFade.z,meadowFade.w,range));
          float grow=smoothstep(rank*.8,rank*.8+.2,keep);
          if(grow<=0.)return;
          vec2 at=vec2(root.x-meadowRect.x,meadowRect.y-root.z)*meadowRect.z;
          if(min(at.x,at.y)<=0.||max(at.x,at.y)>=1.)return;
          vec4 soil=textureLod(meadowGround,at*meadowRect.w,0.);
          // Each clump judges the soil a little to one side of itself, so that
          // turf gives out in a ragged margin and never along a line.
          vec2 aside=vec2(meadowKey(rank*19.7),meadowKey(rank*53.3))*2.6-1.3;
          float leafy=kind>2.5?0.:meadowLeaf(textureLod(meadowGround,(at+aside*meadowRect.z)*meadowRect.w,0.),kind)
                     *smoothstep(0.,.18,meadowLeaf(soil,kind));
          float thrive=grow*smoothstep(0.,.3,leafy*1.3-meadowKey(rank*71.3));
          if(thrive<.03){
            // Grit and moss on bare rock that has turf within a few metres.
            float low=min(soil.r,min(soil.g,soil.b));
            if(blade.z>=0.||soil.a<.5||low>.6||soil.b>soil.g*1.12)return;
            float near=0.;
            for(int k=0;k<4;k++){
              vec2 to=vec2(k<2?float(2*k-1):0.,k<2?0.:float(2*k-5))*(2.+2.5*meadowKey(rank*91.7));
              near+=.25*step(.3,meadowLeaf(textureLod(meadowGround,(at+to*meadowRect.z)*meadowRect.w,0.),0.));
            }
            if(meadowKey(rank*37.9)>near*1.5)return;
            float moss=step(meadowKey(rank*61.1),.1+.5*near);
            float radius=(.3+.4*meadowKey(rank*23.3))*sqrt(meadowGirth);
            // The painted stones are lit from one edge: that edge faces the sun.
            vec2 lit=normalize(meadowSun.xz+vec2(.00001,0.));
            vec2 q=(vec2(-lit.y,lit.x)*blade.x*sign(meadowKey(rank*83.9)-.5)+lit*blade.y)*radius;
            vec3 p=root+vec3(q.x,0.,q.y);
            p.y+=dot(lay.xy,q)+.035;
            meadowAt=vec2((moss+.5+blade.x*.49)*.5,.5+blade.y*.49);meadowBed=soil.rgb;
            meadowLook=vec4(grow,-2.-moss,0.,meadowKey(rank*47.1));
            gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
            return;
          }
          grow=thrive;
          // Living turf is a quieter olive than soil painted lemon; the two
          // meet again toward the far edge of the grass.
          float lemon=smoothstep(.40,.56,dot(soil.rgb,vec3(.25,.6,.15)))
                     *smoothstep(.40,.56,(soil.g-soil.b)/max(soil.g,.01))
                     *smoothstep(-.14,-.02,(soil.g-soil.r)/max(soil.g,.01))
                     *(1.-smoothstep(${(reach*.5).toFixed(1)},${reach.toFixed(1)},range));
          soil.rgb=mix(soil.rgb,dot(soil.rgb,vec3(.25,.6,.15))*vec3(.77,.83,.46),.8*lemon);

          float turn=trait.x,foot=trait.w,dryness=lay.z;
          vec2 sunward=meadowSun.xz/max(.001,length(meadowSun.xz));
          float sunlit=${sunMask?'textureLod(meadowShade,clamp(.5+vec2(root.x,-root.z)/meadowSpan,.001,.999),0.).r':'1.'};
          meadowBed=soil.rgb;
          if(blade.z<0.){
            // The mat at the clump's foot: short growth and the shade within it.
            float radius=(foot*1.05+height*.75)*sqrt(meadowGirth);
            vec2 q=blade.xy*radius;
            float c=cos(turn),w=sin(turn);
            vec3 p=root+vec3(c*q.x-w*q.y,0.,w*q.x+c*q.y);
            p.y+=dot(lay.xy,p.xz-root.xz)+.03;
            meadowAt=vec2((3.5+blade.x*.49)*.25,(1.5+blade.y*.49)*.5);
            meadowBed*=(.9+.2*meadowKey(rank*31.7))/meadowMean[7];
            meadowLook=vec4(grow*(kind<.5?.92:kind<1.5?1.:.6)*smoothstep(.05,.3,leafy),-1.,0.,
              smoothstep(.0,.25,dryness-meadowKey(rank*77.))*.6);
            gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
            return;
          }
          float n=blade.z,t=blade.x;
          float angle=turn+n*2.39996+1.4*(meadowKey(n+rank*91.)-.5);
          vec2 away=vec2(cos(angle),sin(angle));
          // The first leaves of each clump lie nearly flat: a thatch of old and
          // trodden growth that hides the soil between the standing ones.
          // Which spray: meadow, short turf and dry bunchgrass mix them differently.
          float pick=meadowKey(n*9.7+rank*41.),flat_=step(n+.5,meadowFlat);
          float column=flat_>.5?(pick<.45?0.:pick<.7?3.:1.)
            :kind<.5?(pick<.34?1.:pick<.6?0.:pick<.71?3.:pick<.82?2.:pick<.985?4.:6.)
            :kind<1.5?(pick<.5?4.:pick<.82?0.:pick<.91?5.:pick<.955?3.:pick<.975?2.:6.)
            :(pick<.45?3.:pick<.8?0.:pick<.9?5.:2.);
          float seeds=step(1.5,column)*step(column,2.5);
          float span=height*(1.+seeds*(kind>.5&&kind<1.5?.15:.4))*(.68+.5*meadowKey(n*7.1+rank*13.))*(.3+.7*grow)
                    *(.55+.45*smoothstep(.35,.95,leafy));
          float lean=(kind>1.5?.12:.2)+(kind>.5&&kind<1.5?.75:.6)*meadowKey(n*5.3+rank*29.);
          lean*=1.-.65*seeds;
          // One leaf stands in the middle, or each clump would open like a crater.
          float heart=step(meadowBlades-1.5,n);
          lean*=1.-.75*heart;
          float out_=foot*(.15+.85*meadowKey(n*3.7+rank*57.))*(1.-heart)+span*t*mix(lean*(.25+.75*t),.85,flat_);
          vec3 p=root+vec3(away.x*out_,0.,away.y*out_);
          float rise=mix(t*(1.-.46*lean*lean*t),t*(.34-.24*t),flat_);
          p.y+=dot(lay.xy,away*out_)+span*rise-.025+.035*flat_;
          vec2 front=plantFront(root.xz),motion=plantMotion(root.xz,front,clock,.94);
          float flutter=sin(clock*4.6+angle*3.+rank*20.+root.x*.8)*(.3+front.x);
          float free=t*t*(1.-.85*flat_);
          p.xz+=span*free*(motion*1.15+canopyDownwind*.06*flutter);
          p.y-=span*free*.5*dot(motion,motion);
          // Turn part way to the lens so that no ribbon vanishes edge on, and
          // keep it wider than a few pixels, fainter in proportion.
          vec3 across=vec3(-away.y,0.,away.x),lens=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
          across=normalize(mix(across,lens*(dot(lens,across)<0.?-1.:1.),.45*(1.-flat_)));
          float half_=max(span,.12)*(kind>.5&&kind<1.5?.72:.42)*meadowGirth;
          float least=range*meadowPixel*2.2,thin=1.;
          if(half_<least){thin=half_/least;half_=least;}
          p+=across*blade.y*half_;

          vec3 toEye=normalize(cameraPosition-p);
          vec2 look=-toEye.xz/max(.001,length(toEye.xz));
          // Thin leaves pass low sun through to an eye looking toward it.
          float back=pow(max(0.,dot(look,sunward)),3.)*(1.-.55*abs(toEye.y))*(.3+.7*sunlit);
          // Each clump and leaf has its own health.
          float own=meadowKey(rank*31.7),bright=(.86+.26*meadowKey(n*11.3+rank*5.))*(.9+.2*own);
          float dried=smoothstep(.0,.25,dryness-meadowKey(n*13.9+rank*77.))*.85;
          float row=step(3.5,column);
          // A ribbon laid flat leaves out the crowded foot of its spray.
          meadowAt=vec2((column-4.*row+.5+blade.y*.49)*.25,(row+mix(t,.1+.9*t,flat_)*.99)*.5);
          float mean=meadowMean[int(column+.5)];
          petal=step(5.5,column)*(.35+.65*meadowKey(rank*19.1));
          meadowLook=vec4(min(1.,grow*1.6)*sqrt(thin),t,back*${night?'.25':'1.'},dried);
          meadowBed*=bright*1.08*(1.-.14*flat_)*(.87+.26*lay.w)/mean;
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`
        uniform sampler2D meadowSprays,meadowGrit;
        varying vec2 meadowAt;varying vec3 meadowBed;varying vec4 meadowLook;varying float petal;
        void main(){
          if(meadowLook.y<-1.5){
            // Loose stones, or cushions of moss, where turf gives out onto rock.
            vec4 lump=texture2D(meadowGrit,meadowAt);
            float alpha=min(1.,lump.a*1.25)*meadowLook.x;
            if(alpha<.02)discard;
            float light=2.*lump.r/max(lump.a,.001),value=dot(meadowBed,vec3(.25,.6,.15));
            vec3 found=meadowLook.y<-2.5
              ?mix(meadowBed,value*mix(vec3(.62,.74,.34),vec3(.92,.82,.45),meadowLook.w),.8)*light
              :meadowBed*light*mix(vec3(.94,.95,.98),vec3(1.06,1.,.90),meadowLook.w);
            gl_FragColor=vec4(clamp(found,0.,1.)*alpha,alpha);
            return;
          }
          vec4 spray=texture2D(meadowSprays,meadowAt);
          if(spray.a<.02)discard;
          float shade=2.*spray.r/spray.a,dry=clamp(spray.g/spray.a,0.,1.),seed=spray.b/spray.a;
          float tip=clamp(meadowLook.y,0.,1.),back=meadowLook.z;
          // Roots melt into the soil they grow from. Multisampling can push a
          // varying just past its ends, so the mat is told apart well below zero.
          float root=meadowLook.y<-.5?1.:smoothstep(0.,.2,tip);
          float alpha=min(1.,spray.a*1.35)*meadowLook.x*root;
          vec3 bed=meadowBed;
          float tone=dot(bed,vec3(.25,.6,.15));
          // Living leaves lean to the green of the soil they share, cured ones to straw.
          vec3 living=bed*vec3(.97,1.03,.93);
          vec3 straw=tone*vec3(1.29,1.10,.70);
          vec3 colour=mix(living,straw,max(dry*.9,meadowLook.w))*shade;
          // Seed is pale straw; a flower head is white, yellow or mauve.
          vec3 head=tone*shade*vec3(1.40,1.22,.90);
          if(petal>0.)head=(petal<.6?vec3(.86,.85,.78):petal<.85?vec3(.90,.74,.14):vec3(.66,.46,.62))*min(1.3,tone*2.1);
          colour=mix(colour,head,seed);
          // Yellow-green light through the blade, a pale rim on the seed.
          colour+=back*tip*tone*(vec3(.95,.90,.16)*(1.-.5*seed)+seed*vec3(.5,.42,.22))*(.45+.55*shade);
          gl_FragColor=vec4(clamp(colour,0.,1.)*alpha,alpha);
        }`});
  }

  // One clump: its foot shade, then crossed ribbons. x: up, y: side, z: ribbon.
  function clump(blades,rows){
    const vertex=[-1,-1,-1, 1,-1,-1, -1,1,-1, 1,1,-1],index=[0,2,1,1,2,3];
    let base=4;
    for(let b=0;b<blades;b++){
      for(const t of rows)vertex.push(t,-1,b,t,1,b);
      for(let r=0;r<rows.length-1;r++){
        const a=base+2*r;
        index.push(a,a+1,a+2,a+2,a+1,a+3);
      }
      base+=2*rows.length;
    }
    const geometry=new T.InstancedBufferGeometry();
    geometry.setIndex(index);
    geometry.setAttribute('blade',new T.Float32BufferAttribute(vertex,3));
    // Three expects a position attribute even though the shader builds the clump.
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertex,3));
    return geometry;
  }
  const STRIDE=12,BINS=192;
  const group=new T.Group();group.name='Meadow cover';scene.add(group);
  for(const ring of rings){
    const geometry=clump(ring.blades,ring.rows);
    ring.data=new T.InstancedInterleavedBuffer(new Float32Array(ring.capacity*STRIDE),STRIDE);
    ring.data.setUsage(T.DynamicDrawUsage);
    ['planting','trait','lay'].forEach((name,i)=>
      geometry.setAttribute(name,new T.InterleavedBufferAttribute(ring.data,4,i*4)));
    geometry.instanceCount=0;
    ring.mesh=new T.Mesh(geometry,material(ring));
    window.aerieLens?.material(ring.mesh.material,.8,1.6);
    ring.mesh.name='Meadow tufts';ring.mesh.frustumCulled=false;
    // After the ground veneer, before the eagle's shadow and any spray.
    ring.mesh.renderOrder=ring.order;
    ring.mesh.userData.prepareDirectMaterial=true;
    // The lake mirror and the shadow passes leave the blades out.
    ring.mesh.layers.set(1);
    ring.cache=new Map();
    group.add(ring.mesh);
  }

  function hash(x,z,n){
    let h=Math.imul(x|0,0x27d4eb2d)^Math.imul(z|0,0x165667b1)^Math.imul(n|0,0x9e3779b1);
    h=Math.imul(h^(h>>>15),0x85ebca6b);h=Math.imul(h^(h>>>13),0xc2b2ae35);
    return ((h^(h>>>16))>>>0)/4294967296;
  }
  function patch(x,z){
    const i=Math.floor(x),j=Math.floor(z),a=x-i,b=z-j,u=a*a*(3-2*a),v=b*b*(3-2*b);
    return (hash(i,j,5)*(1-u)+hash(i+1,j,5)*u)*(1-v)+(hash(i,j+1,5)*(1-u)+hash(i+1,j+1,5)*u)*v;
  }
  // The displayed ground, or NaN where a fitted rock stands on it.
  function bedAt(x,z){
    let y=surface(x,z);
    const relief=world.flightTerrain?.clearance(x,z);
    if(relief>y){if(relief>y+.6)return NaN;y=relief;}
    return y;
  }
  function open(x,z,y){
    if(!Number.isFinite(y))return 0;
    if(level!==null&&y<level+.28)return 0;
    const flow=world.channelWater?.(x,z);
    if(Number.isFinite(flow)&&flow>y-.12)return 0;
    if(world.habitat?.wet?.(x,z,y))return 0;
    if(world.blockVegetationAt?.(x,z,y)||world.openRoadAt?.(x,z,.6))return 0;
    if(world.glacierDistance?.(x,z)>0)return 0;
    const land=profile.landAt(x,z);
    // Fields, streets, ice and open water. The Oeschinen land map is drawn at
    // high water, so ground it calls lake carries meadow well above the strand.
    const strandMeadow=region==='swiss'&&level!==null&&y>level+1.6+.7*patch(x/9,z/9);
    if(land===4||land===5||land===7||land===8&&!strandMeadow)return 0;
    if(world.buildings){
      for(const [dx,dz] of [[0,0],[11,0],[-11,0],[0,11],[0,-11]])
        if(world.buildings.clearance(x+dx,z+dz)>-Infinity)return 0;
    }
    if(world.landscape?.outcrops?.clearance(x,z)>y+.1)return 0;
    return land===1?.55:1;
  }
  // Crowns already loaded by the forest, gathered once for each 64 m square.
  const woods=new Map();
  function crowns(i,j){
    const key=i+','+j;
    let list=woods.get(key);
    if(!list){
      list=[];
      const forest=world.landscape?.woodland;
      if(forest?.visit)forest.visit(i*64,j*64,(i+1)*64,(j+1)*64,(x,y,z,h,width)=>{if(h>3)list.push(x,z,width*.45);});
      else for(const tree of world.trees||[])
        if(tree.x>=i*64&&tree.x<(i+1)*64&&tree.z>=j*64&&tree.z<(j+1)*64)list.push(tree.x,tree.z,tree.width*.45);
      if(woods.size>400)woods.clear();
      woods.set(key,list);
    }
    return list;
  }
  function shaded(x,z,near){
    let n=0;
    for(let k=0;k<near.length;k+=3){
      const dx=x-near[k],dz=z-near[k+1];
      if(dx*dx+dz*dz<near[k+2]*near[k+2]&&++n>1)break;
    }
    return n;
  }
  // Every clump of one cell, STRIDE numbers each.
  function grow(ring,ix,iz){
    const size=ring.cell,left=ix*size,top=iz*size,near=ring===rings[0];
    const spans=4,step=size/spans,row=spans+1;
    const heights=new Float32Array(row*row);
    let any=false;
    for(let j=0;j<=spans;j++)for(let i=0;i<=spans;i++){
      const y=bedAt(left+i*step,top+j*step);heights[j*row+i]=y;
      if(Number.isFinite(y)&&(level===null||y>level))any=true;
    }
    if(!any)return new Float32Array(0);
    const marks=near?3:5,part=size/(marks-1),skip=spans/(marks-1),mask=new Float32Array(marks*marks);
    let room=0;
    for(let j=0;j<marks;j++)for(let i=0;i<marks;i++){
      const v=open(left+i*part,top+j*part,heights[j*skip*row+i*skip]);mask[j*marks+i]=v;room+=v;
    }
    if(!room)return new Float32Array(0);
    const trees=[];
    for(let j=Math.floor((top-9)/64);j<=Math.floor((top+size+9)/64);j++)
    for(let i=Math.floor((left-9)/64);i<=Math.floor((left+size+9)/64);i++){
      const list=crowns(i,j);
      for(let k=0;k<list.length;k+=3)
        if(list[k]>left-list[k+2]&&list[k]<left+size+list[k+2]&&list[k+1]>top-list[k+2]&&list[k+1]<top+size+list[k+2])
          trees.push(list[k],list[k+1],list[k+2]);
    }
    const zone=profile.zone(left+size*.5,top+size*.5);
    const across=Math.ceil(size*Math.sqrt(ring.density)),gap=size/across;
    const out=[],salt=ring.cell;
    for(let j=0;j<across;j++)for(let i=0;i<across;i++){
      const id=(j*across+i)*8+salt;
      const x=left+(i+hash(ix,iz,id))*gap,z=top+(j+hash(ix,iz,id+1))*gap;
      const u=(x-left)/step,v=(z-top)/step,a=Math.min(spans-1,Math.floor(u)),b=Math.min(spans-1,Math.floor(v)),fx=u-a,fz=v-b,k=b*row+a;
      const y00=heights[k],y10=heights[k+1],y01=heights[k+row],y11=heights[k+row+1];
      const y=(y00*(1-fx)+y10*fx)*(1-fz)+(y01*(1-fx)+y11*fx)*fz;
      if(!Number.isFinite(y))continue;
      // Turf does not hold a slope steeper than about 35 degrees.
      const gx=(y10-y00+y11-y01)*.5/step,gz=(y01-y00+y11-y10)*.5/step,slope=Math.hypot(gx,gz);
      if(slope>1.15)continue;
      const chance=mask[Math.round((z-top)/part)*marks+Math.round((x-left)/part)];
      const tone=patch(x/11,z/11),fine=patch(x/2.9+40,z/2.9),tussock=patch(x/1.15+11,z/1.15+3);
      // Lush pockets and thin, worn patches a few metres across, and tussocks within them.
      let density=chance*(.42+.62*patch(x/6.5+9,z/6.5)+.5*tussock)*(1-clamp((slope-.5)/.22,0,.6));
      const under=shaded(x,z,trees);
      if(under)density*=under>1?0:.3;
      const land=profile.landAt(x,z);
      const shore=level!==null&&y<level+(region==='swiss'?1.6:1.5);
      const bunch=region==='canyon'||land===6||shore;
      const turf=!bunch&&(zone.alpine>.5||land===11);
      if(bunch)density*=(region==='canyon'?.22:.3)*(patch(x/4.3,z/4.3+7)>.45?1.8:.25);
      if(slope>.72){
        // Too steep for turf: it may still hold grit and moss by the margin.
        if(hash(ix,iz,id+2)<density*.45)
          out.push(x,y,z,.1,0,hash(ix,iz,id+5),3,.1,gx,gz,0,0);
        continue;
      }
      if(hash(ix,iz,id+2)>density)continue;
      let h=turf?.1+.11*tone:bunch?.16+.2*tone:stature*(.45+.75*tone*tone+.3*fine);
      if(land===9)h*=1.4;
      if(region==='swiss'&&land===8&&!shore)h*=1.25;
      // Here and there an old tussock stands well above its neighbours.
      const old=hash(ix,iz,id+7)<.07?1.5:1;
      h*=(.6+.55*tussock)*(.8+.4*hash(ix,iz,id+3))*old;
      const dry=clamp((bunch?cured+.3:cured)+(patch(x/4.7+23,z/4.7)-.5)*.7+(patch(x/23,z/23+31)-.5)*.5,0,1);
      // Spread of the clump's crown, metres.
      const spread=(turf?.19:bunch?.08:.15)*(near?1:1.9)*(.6+.8*hash(ix,iz,id+6))*(2-1/old);
      out.push(x,y,z,h,hash(ix,iz,id+4)*6.2832,hash(ix,iz,id+5),bunch?2:turf?1:0,spread,gx,gz,dry,
        clamp(tussock+(old-1),0,1));
    }
    const list=new Float32Array(out);
    list.middle=[left+size*.5,heights[(row*row)>>1]||0,top+size*.5];
    return list;
  }

  const view=new T.Vector3(),eye=new T.Vector3(),seen=new T.Vector3(Infinity,0,0),size=new T.Vector2();
  const frame=new T.Matrix4(),counts=new Int32Array(BINS);
  let unlaid=true,stale=false,lens=1,aspect=1,above_=0,shadowed=false;
  const laid=new Float64Array(9),here=new Float64Array(9);
  // Cells all round the bird are planted ahead of need, a few a frame, so that
  // a turn finds them ready. A jump plants them all at once.
  const SLACK=4.4,TURN=.3;
  let wanted=[],next=0;
  function survey(){
    wanted=[];next=0;
    for(const ring of rings){
      const cell=ring.cell,outer=ring.fade[3]+SLACK+cell*.71,n=Math.ceil(outer/cell);
      const cx=Math.floor(eye.x/cell),cz=Math.floor(eye.z/cell),used=new Set();
      ring.lists=[];
      for(let j=-n;j<=n;j++)for(let i=-n;i<=n;i++){
        const ix=cx+i,iz=cz+j,d=Math.hypot((ix+.5)*cell-eye.x,(iz+.5)*cell-eye.z);
        if(d>outer||Math.hypot(d+cell*.71+SLACK,above_+SLACK)<ring.fade[0])continue;
        const key=ix+','+iz,list=ring.cache.get(key);
        used.add(key);
        if(list){if(list.length)ring.lists.push(list);}
        else wanted.push([d-(ring===rings[0]?cell:0),ring,ix,iz,key]);
      }
      if(ring.cache.size>used.size*1.4)for(const key of ring.cache.keys())if(!used.has(key))ring.cache.delete(key);
    }
    wanted.sort((a,b)=>a[0]-b[0]);
  }
  function plant(limit){
    const started=performance.now();
    let added=false;
    while(next<wanted.length&&performance.now()-started<limit){
      const [,ring,ix,iz,key]=wanted[next++],list=grow(ring,ix,iz);
      ring.cache.set(key,list);
      if(list.length){ring.lists.push(list);added=true;}
    }
    return added;
  }
  // The clumps in sight, copied far to near so that nearer leaves blend over
  // farther ones.
  let places=new Int16Array(1<<15);
  function smooth(a,b,x){const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);}
  function arrange(){
    // Camera axes, and how far a point of the world may lie outside them.
    const e_=frame.elements,high_=Math.tan(lens*.5),wide_=high_*aspect;
    function outside(dx,dy,dz,radius){
      const depth=-(dx*e_[8]+dy*e_[9]+dz*e_[10]),margin=radius+SLACK+Math.sqrt(dx*dx+dy*dy+dz*dz)*TURN;
      return depth<-margin||Math.abs(dx*e_[0]+dy*e_[1]+dz*e_[2])>wide_*Math.max(0,depth)+margin
        ||Math.abs(dx*e_[4]+dy*e_[5]+dz*e_[6])>high_*Math.max(0,depth)+margin;
    }
    for(const ring of rings){
      const [f0,f1,f2,f3]=ring.fade,limit=f3+SLACK,round=ring.cell*.75,found=[],share=window.aerieGrassShare??1;
      // Whole cells out of reach or out of sight are passed over.
      for(const list of ring.lists){
        const dx=list.middle[0]-eye.x,dz=list.middle[2]-eye.z;
        if(Math.sqrt(dx*dx+dz*dz)-round<=limit&&!outside(dx,list.middle[1]-eye.y,dz,round))found.push(list);
      }
      let held=0;
      for(const list of found)held+=list.length/STRIDE;
      if(places.length<held)places=new Int16Array(held*2);
      counts.fill(0);
      const scale=(BINS-1)/limit;
      let total=0,m=0;
      for(const list of found)for(let k=0;k<list.length;k+=STRIDE,m++){
        places[m]=-1;
        const dx=list[k]-eye.x,dy=list[k+1]-eye.y,dz=list[k+2]-eye.z,flat=Math.sqrt(dx*dx+dz*dz);
        if(flat>limit||list[k+5]>share)continue;
        // The most this clump can show before the next layout.
        const range=Math.sqrt(flat*flat+dy*dy);
        if(smooth(f0,f1,range+SLACK)*(1-smooth(f2,f3,range-SLACK))<=list[k+5]*.8||outside(dx,dy,dz,.6))continue;
        const bin=BINS-1-Math.floor(flat*scale);
        places[m]=bin;counts[bin]++;total++;
      }
      // Too many to draw: the farthest go first.
      const dropped=Math.max(0,total-ring.capacity);
      for(let b=0,at=-dropped;b<BINS;b++){const count=counts[b];counts[b]=at;at+=count;}
      const array=ring.data.array;
      m=0;
      for(const list of found)for(let k=0;k<list.length;k+=STRIDE,m++){
        const bin=places[m];
        if(bin<0)continue;
        const at=counts[bin]++;
        if(at>=0)for(let e=0;e<STRIDE;e++)array[at*STRIDE+e]=list[k+e];
      }
      const count=total-dropped;
      ring.dropped=dropped;
      ring.mesh.geometry.instanceCount=count;
      ring.data.clearUpdateRanges();ring.data.addUpdateRange(0,Math.max(STRIDE,count*STRIDE));
      ring.data.needsUpdate=true;
    }
  }

  // Draw the terrain alone, straight down, with its own materials and lights,
  // so no second set of programs is compiled.
  const kinds=new WeakMap(),colour=new T.Color();
  function isGround(o){
    if(o.name.startsWith('Ground relief '))return true;
    const m=o.material;
    if(!m||Array.isArray(m)||!m.fragmentShader||o.isInstancedMesh||o.geometry.isInstancedBufferGeometry)return false;
    let known=kinds.get(m);
    if(known===undefined)kinds.set(m,known=m.fragmentShader.includes('landscapeGround(')||m.fragmentShader.includes('/* landscape '));
    return known;
  }
  const taken=new T.Vector3(Infinity,0,0);
  let takenAt=-Infinity,shots=0,failed=false;
  function photograph(seconds){
    renderer.getDrawingBufferSize(size);
    const side=Math.min(resolution,size.x,size.y);
    if(side<64)return;
    const cx=Math.round(eye.x/4)*4,cz=Math.round(eye.z/4)*4,hidden=[];
    let terrain=0;
    scene.traverseVisible(o=>{
      if(!(o.isMesh||o.isLine||o.isPoints||o.isSprite))return;
      if(o.isMesh&&isGround(o))terrain++;else hidden.push(o);
    });
    if(!terrain){
      if(!failed)console.warn('Meadow cover found no terrain to match in '+region+'.');
      failed=true;return;
    }
    const ratio=renderer.getPixelRatio(),target=renderer.getRenderTarget(),background=scene.background;
    const alpha=renderer.getClearAlpha(),clear=renderer.autoClear,shadow=renderer.shadowMap.autoUpdate;
    const viewport=renderer.getViewport(new T.Vector4()),scissor=renderer.getScissor(new T.Vector4()),cut=renderer.getScissorTest();
    renderer.getClearColor(colour);
    // Off every layer rather than invisible: a hidden parent would hide the
    // terrain tiles beneath it.
    const masks=hidden.map(o=>o.layers.mask);
    for(const o of hidden)o.layers.mask=0;
    try{
      const y=surface(cx,cz);
      above.position.set(cx,(Number.isFinite(y)?y:0)+45,cz);
      above.lookAt(cx,above.position.y-45,cz);above.updateMatrixWorld();
      scene.background=null;renderer.shadowMap.autoUpdate=false;renderer.autoClear=true;
      renderer.setRenderTarget(null);
      renderer.setViewport(0,0,(side+.01)/ratio,(side+.01)/ratio);
      renderer.setScissor(0,0,(side+.01)/ratio,(side+.01)/ratio);renderer.setScissorTest(true);
      renderer.setClearColor(0,0);
      renderer.render(scene,above);
      renderer.setRenderTarget(ground);
      // Read the canvas, as the relighting pass does. It resolves the samples.
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,null);
      gl.blitFramebuffer(0,0,side,side,0,0,side,side,gl.COLOR_BUFFER_BIT,gl.NEAREST);
      shared.meadowRect.value.set(cx-half,cz+half,1/(2*half),side/resolution);
      taken.copy(eye);takenAt=seconds;shots++;
    }finally{
      hidden.forEach((o,i)=>{o.layers.mask=masks[i];});
      scene.background=background;renderer.shadowMap.autoUpdate=shadow;renderer.autoClear=clear;
      renderer.setRenderTarget(null);
      renderer.setViewport(viewport);renderer.setScissor(scissor);renderer.setScissorTest(cut);
      renderer.setClearColor(colour,alpha);
      renderer.setRenderTarget(target);
    }
  }

  above.layers.enable(1);
  return {
    group,rings,
    get pending(){return next<wanted.length;},
    update(camera,seconds){
      camera.updateMatrixWorld();
      eye.setFromMatrixPosition(camera.matrixWorld);
      const jumped=!(eye.distanceTo(seen)<60);
      if(jumped){unlaid=true;taken.set(Infinity,0,0);shots=0;}
      seen.copy(eye);
      const under=surface(eye.x,eye.z);
      group.visible=!(eye.y-under>reach);
      if(!group.visible)return;
      above_=Math.max(0,eye.y-under)||0;
      // The bird's shadow lies on the grass as well as on the soil.
      if(!shadowed){
        const shade=scene.getObjectByName('Flying eagle ground shadow');
        if(shade){shade.renderOrder=1.6;shadowed=true;}
      }
      camera.getWorldDirection(view);
      shared.clock.value=seconds;
      renderer.getDrawingBufferSize(size);
      shared.meadowPixel.value=2*Math.tan(camera.fov*Math.PI/360)/Math.max(1,size.y);
      // A new layout after a few metres of travel or a few degrees of turn.
      // Compared in place: a key built every frame is work for the collector.
      // photo-finish.js thins the grass on a device that cannot keep up.
      const f=camera.matrixWorld.elements;
      here[0]=Math.floor(eye.x/2.5);here[1]=Math.floor(eye.y/2.5);here[2]=Math.floor(eye.z/2.5);
      here[3]=Math.round(view.x/.17);here[4]=Math.round(view.y/.17);here[5]=Math.round(view.z/.17);
      here[6]=Math.round(f[1]/.17);here[7]=Math.round(camera.aspect*8);here[8]=window.aerieGrassShare??1;
      let moved=unlaid;
      for(let i=0;i<9;i++)if(here[i]!==laid[i])moved=true;
      if(moved){
        const fresh=unlaid;unlaid=false;
        if(fresh){for(const ring of rings)ring.cache.clear();woods.clear();}
        frame.copy(camera.matrixWorld);aspect=camera.aspect;lens=camera.fov*Math.PI/180;laid.set(here);
        survey();
        if(fresh)plant(Infinity);
      }
      const added=next<wanted.length&&plant(2);
      // New cells are at the far edge, so they can wait for the queue to empty.
      stale=stale||added;
      if(moved||(stale&&next>=wanted.length)){arrange();stale=false;}
      // The ground is copied again every few seconds for the drifting cloud
      // shade and for textures that were still on the way.
      const age=seconds-takenAt;
      if(!(Math.hypot(eye.x-taken.x,eye.z-taken.z)<12)||age>(shots<3?.5:3)||age<0)photograph(seconds);
    },
    dispose(){
      scene.remove(group);
      for(const ring of rings){ring.mesh.geometry.dispose();ring.mesh.material.dispose();ring.cache.clear();}
      ground.dispose();painted.texture.dispose();grit.dispose();woods.clear();
    }
  };
};
