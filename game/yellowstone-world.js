// All horizontal distances are UTM Zone 12N metres, east and south from the
// survey origin. Heights are NAVD88 metres above 2100 m.
(() => {
  'use strict';
  const DIR = 'yellowstone-data/';
  const SPAN = 2000, DATUM = 2100;
  const fairyApproach=[-3558,-7350,-3718,-7298,48,34,4];
  const clamp = (v, a, b) => Math.max(a, Math.min(v, b));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const path = name => window.aerieAssetURL?.(DIR + name) || DIR + name;
  async function data(name, type) {
    const response = await fetch(path(name));
    if (!response.ok) throw new Error('Yellowstone survey ' + name + ': ' + response.status);
    return response[type]();
  }

  const names = [
    ['Old Faithful', 'faithful', 'A measured siliceous sinter mound and one of the most reliably recurring major eruptions in the Upper Basin.'],
    ['Geyser Hill', 'Beehive Geyser', 'Boardwalks thread the white sinter and shallow runoff beside the Firehole River.'],
    ['Castle Geyser', 'Castle Geyser', 'Fly beside the massive sinter cone. Its recorded steam phase carries farther than the splash.'],
    ['Grand Geyser', 'Grand Geyser', 'The geyser’s broad terrace and quieter pools sit directly above the Firehole.'],
    ['Giant Geyser', 'Giant Geyser', 'The irregular cone stands among the vents on the west side of the river.'],
    ['Morning Glory Pool', 'morning', 'A compact thermal pool sits in pale sinter at the north end of the Upper Geyser Basin.'],
    ['Black Sand Basin', 'black-sand', 'Iron Spring Creek cuts the orange and white thermal apron near Cliff Geyser.'],
    ['Biscuit Basin', 'sapphire', 'The historic 2022 survey shows blue Sapphire Pool and its pale terraces before the 2024 hydrothermal explosion.'],
    ['Grand Prismatic Spring', 'prismatic', 'Warm turquoise gives way to orange microbial mats and branching runoff on the way to the Firehole.'],
    ['Excelsior Geyser Crater', 'excelsior', 'Steam lifts from the turquoise basin while warm water crosses the mineral shelf into the river.'],
    ['Fairy Falls', 'fairy', 'A thin column of water falls from the volcanic plateau west of Midway Geyser Basin.'],
    ['Fountain Paint Pot', 'fountain', 'Fountain Paint Pot’s bubbling mud and the surrounding fumaroles change as the soil dries.'],
    ['Kepler Cascades', 'Kepler Cascades', 'Three short drops cut into rhyolite on the upper Firehole.'],
    ['Lone Star Geyser', 'Lone Star Geyser', 'A sinter cone stands on a log-bordered flat above the upper Firehole.']
  ];

  function elevationReader(meta, heights) {
    function sample(name, x, z, west, north, span, spacing) {
      const values = heights.get(name), end = Math.round(span / spacing), n = end + 1;
      const a = clamp((x - west) / spacing, 0, end), b = clamp((z - north) / spacing, 0, end);
      const i = Math.min(Math.floor(a), end - 1), j = Math.min(Math.floor(b), end - 1);
      const offset = j * n + i;
      return lerp(lerp(values[offset], values[offset + 1], a - i),
        lerp(values[offset + n], values[offset + n + 1], a - i), b - j) / 32;
    }
    const tiles = new Map(meta.tiles.map(([x, z, step]) => [x + '_' + z, step]));
    return (ex, ez, detail = true) => {
      const x = clamp(ex, -6000, 5999.995), z = clamp(ez, -12000, 5999.995);
      const a = Math.floor(x / SPAN) * SPAN, b = Math.floor(z / SPAN) * SPAN;
      const name = a + '_' + b, step = tiles.get(name);
      const height = sample(name, x, z, a, b, SPAN, step);
      if (!detail) return height;
      for (const [key, west, north] of meta.details) {
        const edge = Math.min(x - west, 1000 - x + west, z - north, 1000 - z + north);
        if (edge > 0) return lerp(height, sample(key, x, z, west, north, 1000, 2), smooth(0, 35, edge));
      }
      return height;
    };
  }

  async function loadElevations(meta){
    const keys=[...meta.tiles.map(([x,z,step])=>[x+'_'+z,(Math.round(SPAN/step)+1)**2]),
      ...meta.details.map(([name])=>[name,501**2])];
    if(typeof DecompressionStream==='function'){
      try{
        const packed=await data('heights-v1.bin','arrayBuffer');
        const stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
        const bytes=await new Response(stream).arrayBuffer();
        const expected=keys.reduce((total,[,length])=>total+2*length,0);
        if(bytes.byteLength!==expected)throw Error('Incorrect Yellowstone height pack size');
        let cursor=0;
        return new Map(keys.map(([name,count])=>{
          const grid=new Uint16Array(bytes,cursor,count);
          cursor+=2*count;
          return [name,grid];
        }));
      }catch(error){console.warn('Loading Yellowstone heights tile by tile.',error);}
    }
    return new Map(await Promise.all(keys.map(async([name])=>[name,new Uint16Array(await data(name+'.bin','arrayBuffer'))])));
  }

  function configureSky(T, scene, loader, sun) {
    const skyMap = loader.load(path('evening-sky.webp'));
    skyMap.colorSpace = T.SRGBColorSpace;
    skyMap.wrapS = T.RepeatWrapping;
    skyMap.generateMipmaps = false;
    skyMap.minFilter = T.LinearFilter;
    const material = new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false,
      uniforms: {panorama: {value: skyMap}, sun: {value: sun}},
      vertexShader: 'varying vec3 ray;void main(){ray=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}',
      fragmentShader: `
        varying vec3 ray; uniform sampler2D panorama; uniform vec3 sun;
        void main(){
          vec3 v=normalize(ray);
          vec3 sky=texture2D(panorama,vec2(fract(.5+atan(v.z,v.x)*.15915494+.565),clamp(.474+asin(v.y)*.31830989,.012,.995))).rgb;
          float facing=max(0.,dot(sun,v));
          float veil=(1.-smoothstep(0.,.23,v.y));
          vec3 hue=mix(vec3(.58,.69,.77),vec3(.98,.70,.42),.49*pow(facing,4.));
          float thin=smoothstep(.16,.62,dot(sky,vec3(.25,.6,.15)));
          float aureole=pow(facing,420.);
          sky=mix(sky*.96,hue,.17*veil)*(1.+vec3(1.25,.92,.55)*aureole)+vec3(1.,.76,.45)*
            (.08*pow(facing,51.)+(.35+.90*thin)*(.07*aureole+.16*pow(facing,1700.)+.30*thin*thin*pow(facing,6000.)));
          gl_FragColor=vec4(sky,1.);
          #include <colorspace_fragment>
        }`
    });
    const sky = new T.Mesh(new T.SphereGeometry(1, 46, 24), material);
    sky.name = 'Yellowstone · sky and late-afternoon sun';
    sky.frustumCulled = false;
    sky.renderOrder = -1000;
    scene.add(sky);
    return skyMap;
  }

  // The basin floor is drawn from the survey photograph and world-fixed detail
  // for each cover it shows: sinter crust, dry meadow, forest litter and paving.
  const floorShader=`
    varying float ystgStand;
    float ystgHash(vec2 c){
      c=mod(c,1289.);vec3 h=fract(c.xyx*vec3(.1031,.11369,.09733));
      h+=dot(h,h.yzx+33.33);return fract((h.x+h.y)*h.z);
    }
    float ystgNoise(vec2 p){
      vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);
      return mix(mix(ystgHash(i),ystgHash(i+vec2(1.,0.)),f.x),
                 mix(ystgHash(i+vec2(0.,1.)),ystgHash(i+vec2(1.,1.)),f.x),f.y);
    }
    // How much of a feature of this size a pixel footprint still resolves.
    float ystgSeen(float size,float fp){return 1.-smoothstep(.28*size,.9*size,fp);}
    // One rounded object per cell. x cover, y its shadow, z sunward side, w tone.
    vec4 ystgScatter(vec2 q,float cell,float density,float fp,vec2 sunward,float reach){
      vec2 base=floor(q/cell-.5);vec4 found=vec4(0.);
      float ragged=.30+.70*ystgNoise(q*(3.1/cell))+.70*ystgNoise(mat2(.80,.60,-.60,.80)*q*(8.7/cell));
      for(int j=0;j<2;j++)for(int i=0;i<2;i++){
        vec2 c=base+vec2(float(i),float(j));
        float d=ystgHash(c+41.3);
        if(d>density)continue;
        float a=ystgHash(c),b=ystgHash(c+17.7);
        vec2 rel=q-(c+.22+.56*vec2(a,b))*cell;
        float r=cell*(.09+.20*fract(a*7.31+b));
        float soft=max(.015*cell,.7*fp);
        float body=1.-smoothstep(r-soft,r+soft,length(rel)*ragged);
        float along=clamp(-dot(rel,sunward),0.,reach*r);
        float shade=1.-smoothstep(.75*r-soft,.75*r+soft,length(rel+sunward*along)*ragged);
        found.y=max(found.y,shade);
        if(body>found.x){found.x=body;found.z=clamp(dot(rel,sunward)/r,-1.,1.);found.w=fract(b*13.7+a*5.3);}
      }
      found.y*=1.-found.x;
      return found;
    }
    // Metres to the nearest joint in a field of dried plates of this size.
    float ystgJoint(vec2 q,float cell){
      vec2 g=q/cell,i=floor(g),f=g-i;float a=8.,b=8.;
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
        vec2 o=vec2(float(x),float(y)),c=i+o;
        vec2 r=o+.1+.8*vec2(ystgHash(c+3.1),ystgHash(c+57.9))-f;
        float d=dot(r,r);
        if(d<a){b=a;a=d;}else b=min(b,d);
      }
      return (sqrt(b)-sqrt(a))*cell*.5;
    }
    float ystgLine(float away,float width,float fp){
      return (1.-smoothstep(width,width+max(width*.6,fp*.8),away))*min(1.,1.5*width/(width+fp*.6));
    }
    // Thin plates of broken crust. x metres to the nearest joint, y the plate's
    // own tone, z how far this point lies toward the sun side of its plate.
    vec3 ystgPlate(vec2 q,float cell,vec2 sunward){
      vec2 g=q/cell,i=floor(g),f=g-i,near_=vec2(0.),own=vec2(0.);float a=8.,b=8.;
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
        vec2 o=vec2(float(x),float(y)),c=i+o;
        vec2 r=o+.1+.8*vec2(ystgHash(c+3.1),ystgHash(c+57.9))-f;
        float d=dot(r,r);
        if(d<a){b=a;a=d;near_=r;own=c;}else b=min(b,d);
      }
      return vec3((sqrt(b)-sqrt(a))*cell*.5,ystgHash(own+11.7),-dot(near_,sunward));
    }
    // One of a ring of crooked channels round a vent. x metres from the nearest,
    // y its own random number.
    vec2 ystgChannel(float turn,float away,float count,float seed){
      float f=turn*count/6.2831853+seed,id=floor(f+.5);
      return vec2(abs(f-id)*6.2831853*away/count,ystgHash(vec2(mod(id,count),seed*31.)));
    }
    vec3 ystgFloor(vec3 ortho,float blurred,vec3 p,vec3 n,vec3 sun,float grain){
      vec2 q=p.xz,qx=dFdx(q),qy=dFdy(q);
      float fp=max(sqrt(abs(qx.x*qy.y-qx.y*qy.x)),.3*max(length(qx),length(qy)));
      vec2 sunward=sun.xz/max(.001,length(sun.xz));
      float lum=dot(ortho,vec3(.25,.6,.15));
      float high=max(ortho.r,max(ortho.g,ortho.b)),low=min(ortho.r,min(ortho.g,ortho.b));
      float sat=(high-low)/max(.001,high);
      float green=(ortho.g-max(ortho.r,ortho.b*1.15))/max(.02,lum);
      // Break the photograph's 60 cm texels along cover boundaries.
      float ragged=(ystgNoise(q/1.9)-.5)*.07*ystgSeen(1.9,fp)+(ystgNoise(q/.47)-.5)*.05*ystgSeen(.47,fp);
      ystgVents(q);
      float thermal=1.-smoothstep(.55,1.,ystgVent);
      float sinter=smoothstep(.23-.10*thermal,.44-.13*thermal,lum+ragged)*(1.-smoothstep(-.02+.02*thermal,.13+.03*thermal,green));
      float forest=(1.-smoothstep(.055,.14,lum+ragged*.5))*(1.-sinter);
      float paved=(1.-smoothstep(.13,.24,sat))*(1.-sinter)*(1.-forest);
      float meadow=max(0.,1.-sinter-forest-paved);
      // Silica sinter is grey white. The aerial print is white on white there,
      // so lift its own local contrast to bring out the surveyed channels.
      float relief0=clamp((lum-blurred)/max(.06,blurred),-.4,.4);
      vec3 silica=mix(ortho,vec3(lum)*vec3(.975,1.,1.015),.92)*(.62+.05*thermal)*(1.+1.5*relief0);
      vec3 turf=mix(ortho*mix(vec3(1.10,.98,.80),vec3(.98,.98,.86),smoothstep(.0,.25,green)),
        lum*mix(vec3(1.18,1.02,.68),vec3(1.05,1.01,.68),smoothstep(.02,.22,green)),.72);
      vec3 duff=mix(mix(ortho,vec3(lum)*vec3(1.18,1.,.74),.38)*.80,vec3(.105,.083,.052),.72*ystgSeen(.8,fp));
      vec3 road=mix(ortho,vec3(lum)*vec3(1.03,1.,.94),.85)*.86;
      vec3 base=silica*sinter+turf*meadow+duff*forest+road*paved;
      // Patches of moisture and age at two sizes, on every cover.
      float tone=1.+(ystgNoise(q/11.3+4.1)-.5)*.22*ystgSeen(11.3,fp)+(ystgNoise(q/2.9)-.5)*.17*ystgSeen(2.9,fp);
      vec3 colour=base*tone;
      if(sinter>.02){
        float slope=length(n.xz)/max(.25,n.y);
        // Rimstone steps follow the contours, scalloped where water lingered.
        float step_=.13;
        float level=p.y/step_+1.6*(ystgNoise(q/3.1)-.5)+.3*(ystgNoise(q/.83+7.)-.5);
        float f=fract(level);
        float terraces=.85*smoothstep(.030,.090,slope)*(1.-smoothstep(.30,.55,slope))*
          (1.-smoothstep(.10,.34,fp*max(slope,.03)/step_))*smoothstep(.42,.70,ystgNoise(q/13.+2.7));
        float lip=smoothstep(.0,.08,f)*(1.-smoothstep(.08,.30,f));
        float drop=smoothstep(.68,.90,f)*(1.-smoothstep(.93,1.,f));
        float relief=terraces*(.17*lip-.22*drop+.05*(f-.5));
        // Knobby geyserite catches the low sun on one side of every nodule.
        vec2 toSun=sunward;
        float s1=ystgSeen(.55,fp),s2=ystgSeen(.19,fp);
        float knobs=0.;
        if(s1>0.){mat2 turn=mat2(.80,.60,-.60,.80);knobs+=(ystgNoise(turn*q/.55)-ystgNoise(turn*(q+toSun*.16)/.55))*.40*s1;}
        if(s2>0.){mat2 turn=mat2(.37,.93,-.93,.37);knobs+=(ystgNoise(turn*q/.19+5.3)-ystgNoise(turn*(q+toSun*.055)/.19+5.3))*.28*s2;}
        float detail=1.+relief+knobs*.80;
        // The crust has parted into thin plates. Each has its own tone and a
        // raised edge: pale toward the sun, shadowed away from it.
        float ps=ystgSeen(2.6,fp);
        if(ps>0.){
          vec2 bent=q+.8*(vec2(ystgNoise(q/1.4),ystgNoise(q/1.4+19.))-.5)+.2*(vec2(ystgNoise(q/.37),ystgNoise(q/.37+5.))-.5);
          float broken=.30+.70*smoothstep(.36,.62,ystgNoise(q/15.+2.));
          vec3 plate=ystgPlate(bent,2.4,sunward);
          float edge=1.-smoothstep(.04,.26+.6*fp,plate.x);
          detail+=ps*broken*((plate.y-.5)*.18+edge*clamp(plate.z*3.,-1.,1.)*.21
            -.38*ystgLine(plate.x,.028,fp)*smoothstep(.22,.52,ystgNoise(q/2.3+8.)));
        }
        // Small scalloped rims step round shallow basins.
        float rs=ystgSeen(1.3,fp);
        float basins=rs*smoothstep(.50,.70,ystgNoise(q/11.+40.));
        if(basins>0.){
          vec2 sc=q+1.3*(vec2(ystgNoise(q/1.9+5.),ystgNoise(q/1.9+71.))-.5);
          float here=ystgNoise(sc/5.3)*.72+ystgNoise(sc/1.9+3.)*.28;
          vec2 sd=sc+sunward*.12;
          float there=ystgNoise(sd/5.3)*.72+ystgNoise(sd/1.9+3.)*.28;
          float rim=1.-smoothstep(.03,.15+fp*.4,abs(fract(here*7.+.5)-.5));
          detail+=basins*rim*(there<here?.17:-.24);
        }
#ifndef YSTG_LIGHT
        // Loose slabs of broken crust, then grit between them.
        float ru=ystgSeen(.6,fp);
        if(ru>0.){
          vec4 slab=ystgScatter(q+71.3,.93,.04+.30*smoothstep(.44,.72,ystgNoise(q/6.1+29.)),fp,sunward,2.0);
          detail*=1.+ru*(slab.x*(mix(.80,1.16,slab.w)-1.+.18*slab.z)-.16*slab.y);
        }
        float ch=ystgSeen(.2,fp);
        if(ch>0.){
          vec4 chip=ystgScatter(q+9.1,.31,.10+.32*smoothstep(.40,.75,ystgNoise(q/3.7+1.)),fp,sunward,2.2);
          detail*=1.+ch*(chip.x*(mix(.72,1.24,chip.w)-1.+.20*chip.z)-.20*chip.y);
        }
#endif
        // Faint buff films where warm water has spread.
        float film=smoothstep(.72,.92,ystgNoise(q/vec2(7.3,6.1)+13.))*.30;
        // Older crust weathers grey in ragged, sharp edged sheets.
        float aged=smoothstep(.50,.57,ystgNoise(q/1.6+19.)*.66+ystgNoise(q/.43)*.34)*
          smoothstep(.42,.66,ystgNoise(q/9.+3.))*ystgSeen(1.6,fp);
        vec3 crust=colour*mix(vec3(1.),vec3(1.04,.96,.85),film)*mix(vec3(1.),vec3(.83,.85,.87),aged)*clamp(detail,.45,1.45);
        float bleach=ystgNoise(q/31.+8.)*.65+ystgNoise(q/9.7)*.35;
        crust*=mix(vec3(.80,.80,.80),vec3(1.07,1.08,1.10),smoothstep(.30,.68,bleach));
        colour=mix(colour,crust,sinter);
      }
      if(meadow>.02){
        float thick=smoothstep(.25,.75,ystgNoise(q/4.3+17.));
        vec3 sward=colour;
        float ts=ystgSeen(.36,fp);
        if(ts>0.){
          vec4 tuft=ystgScatter(q,.62,.38+.58*thick,fp,sunward,2.8);
          vec3 straw=mix(vec3(.76,.88,.68),vec3(1.30,1.19,.92),tuft.w);
          tuft.x*=clamp(.25+1.5*ystgNoise(q/.055),0.,1.);
          sward*=1.+ts*(tuft.x*(straw*(1.+.34*tuft.z)-1.)-.24*tuft.y)-.03*ts;
        }
        float bs=ystgSeen(.09,fp);
        if(bs>0.){
          // Bent blades and dry stems.
          vec2 lay=mat2(.83,.56,-.56,.83)*q+.25*vec2(ystgNoise(q*2.1),ystgNoise(q*2.1+7.));
          sward*=1.+bs*((ystgNoise(lay*23.)-.5)*.26+(ystgNoise(lay.yx*11.)-.5)*.20);
        }
#ifndef YSTG_LIGHT
        float ss=ystgSeen(.9,fp);
        if(ss>0.){
          vec4 shrub=ystgScatter(q+31.7,2.3,.16+.30*(1.-thick),fp,sunward,2.0);
          vec3 sage=vec3(.085,.105,.072)*(.75+.6*shrub.w)*(1.+.5*shrub.z)*(.7+.6*ystgNoise(q/.11));
          shrub.x*=smoothstep(.22,.62,ystgNoise(q/.17+3.));
          sward=mix(sward,sage,ss*shrub.x*.85);
          sward*=1.-ss*shrub.y*.40;
        }
#endif
        // Bare pale soil shows between the clumps. By the vents the plants break
        // into ragged tussocks with white crust between them.
        float bare=smoothstep(.62,.80,ystgNoise(q/1.7+23.))*(1.-thick)*ystgSeen(1.7,fp);
        sward=mix(sward,vec3(dot(sward,vec3(.25,.6,.15)))*vec3(1.32,1.12,.88),bare*.55);
        float clump=ystgNoise(q/1.45+2.)*.55+ystgNoise(q/.43+9.)*.45;
        float gap=(1.-smoothstep(.40,.60,clump+.35*(thick-.5)))*ystgSeen(1.45,fp);
        vec3 soil=vec3(dot(sward,vec3(.25,.6,.15)))*vec3(1.42,1.38,1.28)+vec3(.05);
        sward=mix(sward,soil,gap*(.30+.55*thermal));
        // Turquoise in the photograph is water over a bare bed.
        colour=mix(colour,sward,meadow*(1.-smoothstep(-.03,.09,(ortho.b-ortho.r)/max(.02,lum))));
      }
#ifndef YSTG_LIGHT
      // Bare crust near the bird: jointed plates, little run-off channels, grit.
      float hard=max(sinter,max(paved*smoothstep(.14,.24,lum),.6*meadow*smoothstep(.20,.34,lum)))*(1.-ystgStand);
      if(hard>.02&&fp<.30){
        vec2 wander=q+.16*(vec2(ystgNoise(q*3.3),ystgNoise(q*3.3+7.))-.5);
        float wide=ystgSeen(.55,fp),fine=ystgSeen(.16,fp),mark=1.;
        if(wide>0.){
          float away=ystgJoint(wander,.83);
          float some=smoothstep(.34,.58,ystgNoise(q/6.5+5.))*wide;
          float open_=.25+.75*smoothstep(.30,.62,ystgNoise(q/.55+3.));
          mark+=some*open_*(.06*(1.-smoothstep(.02,.09,away))-.17*ystgLine(away,.012,fp));
        }
        if(fine>0.){
          float some=smoothstep(.46,.70,ystgNoise(q/2.4+11.))*fine;
          mark-=some*.26*smoothstep(.34,.66,ystgNoise(q/.31+9.))*ystgLine(ystgJoint(wander*1.07+4.3,.24),.006,fp);
        }
        float gs=ystgSeen(.10,fp);
        if(gs>0.){
          vec4 grit=ystgScatter(q+3.7,.14,.12+.40*smoothstep(.42,.72,ystgNoise(q/2.2+41.)),fp,sunward,2.6);
          mark+=gs*(grit.x*(mix(.55,1.30,grit.w)-1.+.26*grit.z)-.30*grit.y);
        }
        colour*=mix(1.,clamp(mark,.50,1.45),hard);
      }
#endif
      if(forest>.02){
        float fs=ystgSeen(.3,fp);
        vec3 litter=colour;
        if(fs>0.){
          vec4 bit=ystgScatter(q+57.,.46,.55,fp,sunward,2.4);
          litter*=1.+fs*(bit.x*(mix(.74,1.50,bit.w)-1.)-.22*bit.y);
          litter*=1.+fs*(ystgNoise(mat2(.80,.60,-.60,.80)*q*9.)-.5)*.45;
        }
        colour=mix(colour,litter,forest);
      }
      colour*=1.+paved*(ystgNoise(q/.07)-.5)*.30*ystgSeen(.07,fp)+paved*(ystgNoise(q/.4)-.5)*.12*ystgSeen(.4,fp);
      // Chalky crust, buff where it has aged, with patches of gravel.
      float pale=max(sinter,max(paved*smoothstep(.12,.22,lum),meadow*smoothstep(.22,.40,lum)*(1.-smoothstep(.0,.14,green))));
      pale*=1.-ystgStand;
      if(pale>.02){
        float buff=smoothstep(.47,.58,ystgNoise(q/23.+5.)*.62+ystgNoise(q/6.5)*.38);
        vec3 tint=mix(vec3(1.),vec3(1.00,.95,.87),buff*.34);
        float gravel=smoothstep(.55,.63,ystgNoise(q/11.+31.)*.6+ystgNoise(q/2.7)*.4);
        float grit=ystgNoise(q/.31)*.6+ystgNoise(q/.9+4.)*.4;
        tint*=mix(1.,.79+(grit-.5)*.85*ystgSeen(.7,fp),gravel);
        colour*=mix(vec3(1.),tint,pale);
      }
      // Mapped stands: needle litter close by, closed dark canopy from afar.
      float wood=ystgStand*(1.-sinter*.7);
      if(wood>.01){
        float crowns=ystgNoise(q/5.1+61.)*.62+ystgNoise(q/2.1+7.)*.38;
        vec3 canopy=vec3(.028,.047,.026)*(1.+(crowns-.5)*1.7*ystgSeen(5.1,fp));
        canopy*=1.+(ystgNoise(q/27.+3.)-.5)*.45;
        vec3 under=vec3(.064,.052,.031)*(1.+(ystgNoise(q/.6)-.5)*.7*ystgSeen(.6,fp));
        under=mix(under,colour*.55,smoothstep(.55,.75,ystgNoise(q/6.7+9.))*.5);
        colour=mix(colour,mix(under,canopy,smoothstep(.10,.60,fp)),wood);
      }
      // Mineral grain of the ground scan, only where it is resolved. Sinter takes
      // plain grit: the deposit picture's pits all lie one way and read as ripples.
      colour*=1.+mix((grain-.37)*.55,(ystgNoise(mat2(.80,.60,-.60,.80)*q/.12)-.5)*.17,sinter)*ystgSeen(.25,fp)*(1.-forest);
      // Water leaves each vent in a few crooked channels that fork as they go.
      // It runs clear by the source and stains its margins tan, then brown and
      // orange, where it has cooled. Colour stays in the channels.
      float hot=sinter*(1.-ystgStand),wet=0.;
      if(hot>.02&&ystgVent<1.){
        float away=length(ystgRay);vec2 ray=ystgRay/max(away,.5);
        float within=1.-smoothstep(.60,1.,ystgVent);
        vec2 kink=vec2(ystgNoise(q/7.),ystgNoise(q/7.+41.))-.5;
        float turn=atan(ystgRay.y,ystgRay.x+1e-4)+.34*kink.x*smoothstep(2.,14.,away)
          +.55*(ystgNoise(ray*2.3+vec2(away/19.,7.))-.5)+.07*(ystgNoise(q/2.1)-.5);
        float stain=0.,water=0.;
        for(int k=0;k<2;k++){
          float finer=float(k),start_=finer*16.;
          vec2 run=ystgChannel(turn+finer*.16*kink.y,away,k==0?9.:23.,finer*.37+.11);
          float carries=step(run.y,k==0?.62:.42)*smoothstep(start_,start_+9.,away)*within;
          float width=(.16+.011*min(away,50.))*(k==0?1.:.55)*(.35+1.3*ystgNoise(q/4.3+run.y*17.));
          water=max(water,carries*ystgLine(run.x,width,fp));
          stain=max(stain,carries*ystgLine(run.x,width*1.35+.20+.70*ystgNoise(q/1.9),fp)
            *(.30+.70*smoothstep(.22,.78,ystgNoise(q/3.3+5.))));
        }
        float cooled=smoothstep(9.,30.,away);
        vec3 mat_=mix(vec3(.40,.31,.19),mix(vec3(.23,.135,.065),vec3(.41,.21,.07),smoothstep(.35,.70,ystgNoise(q/5.9+27.))),
          smoothstep(20.,44.,away))*(.72+.56*ystgNoise(q/.47))*(.85+.30*ystgNoise(q/.16+3.));
        float level_=max(.25,1.-smoothstep(.10,.30,length(n.xz)/max(.25,n.y)));
        colour=mix(colour,mat_,stain*cooled*hot*.70*level_);
        // The crust stays dark and shining right round the vent.
        float apron=(1.-smoothstep(1.5,7.+6.*kink.x,away))*(.55+.45*ystgNoise(q/1.1));
        wet=max(water*.80,apron*.40)*hot;
        colour*=mix(1.,.68,wet);
      }
      float sunny=clamp(dot(n,sun)/max(.25,sun.y),0.,1.25);
      vec3 shown=colour*(vec3(.71,.72,.75)+vec3(.53,.44,.31)*sunny);
      if(wet>.01){
        // A film of water returns the sky at grazing angles and flashes toward
        // the sun. Knobs of crust stand through it.
        vec3 eye=normalize(cameraPosition-p);
        float ripple=(ystgNoise(q/1.3)-.5)*.11*ystgSeen(1.3,fp)+(ystgNoise(q/.37)-.5)*.07*ystgSeen(.37,fp);
        float mirror=pow(clamp(1.-eye.y+ripple,0.,1.),3.);
        shown=mix(shown,vec3(.40,.47,.58),wet*clamp(.04+.70*mirror,0.,.64));
        vec3 back=reflect(-eye,normalize(vec3(ripple,1.,-ripple)));
        shown+=vec3(1.,.70,.38)*pow(clamp(dot(back,sun),0.,1.),48.)*wet*.55;
      }
      return shown;
    }`;

  function terrainMaterial(T, photo, details, rock, soil, sinter, rect, sun, fog, poolBounds, cliffPhoto, vents=[], scan=null) {
    const uniforms = {
      photo: {value: photo.image}, frame: {value: new T.Vector4(...rect)},
      stone: {value: rock}, soil: {value: soil}, deposit: {value: sinter},
      sun: {value: sun}, haze: {value: fog}
    };
    let declarations = '', sampler = '';
    if(scan){uniforms.ystgScan={value:scan};uniforms.ystgScanVent={value:new T.Vector2(vents[0][0],vents[0][1])};
      declarations+='uniform sampler2D ystgScan;uniform vec2 ystgScanVent;varying vec2 ystgScanUv;\n';}
    // Hot ground: the vents whose runoff reaches this tile.
    const ystgVentCode=vents.filter(([x,z,r])=>x+r>=rect[0]&&z+r>=rect[1]&&x-r<=rect[0]+rect[2]&&z-r<=rect[1]+rect[2])
      .map(([x,z,r])=>`{vec2 d=q-vec2(${x.toFixed(2)},${z.toFixed(2)});float r=length(d)/${r.toFixed(1)};if(r<ystgVent){ystgVent=r;ystgRay=d;}}`).join('');
    if(cliffPhoto){
      uniforms.fairyStone={value:cliffPhoto};
      declarations+='uniform sampler2D fairyStone;\n';
    }
    if(photo.upgrade){
      uniforms.finePhoto=photo.upgrade.texture;
      uniforms.fineBlend=photo.upgrade.mix;
      declarations+='uniform sampler2D finePhoto;uniform float fineBlend;\n';
      sampler+='if(fineBlend>0.)rgb=mix(rgb,texture2D(finePhoto,vec2(uv.x,1.-uv.y)).rgb,fineBlend);\n';
    }
    for (const [i, detail] of details.entries()) {
      uniforms['localMap' + i] = {value: detail.photo.image};
      uniforms['localRect' + i] = {value: new T.Vector4(detail.x, detail.z, 1000, 0)};
      declarations += 'uniform sampler2D localMap' + i + ';uniform vec4 localRect' + i + ';';
      const upgrade=detail.photo.upgrade;
      if(upgrade){
        uniforms['localFine'+i]=upgrade.texture;
        uniforms['localFineBlend'+i]=upgrade.mix;
        declarations+=`uniform sampler2D localFine${i};uniform float localFineBlend${i};\n`;
      }
      sampler += `{
        vec2 sub=(xz-localRect${i}.xy)/1000.;
        vec2 edge=min(sub,1.-sub);
        float weight=smoothstep(.003,.028,min(edge.x,edge.y));
        if(weight>0.){
          vec2 localUV=vec2(sub.x,1.-sub.y);
          vec3 localColor=texture2D(localMap${i},localUV).rgb;
          ${upgrade?`if(localFineBlend${i}>0.)localColor=mix(localColor,texture2D(localFine${i},localUV).rgb,localFineBlend${i});`:''}
          rgb=mix(rgb,localColor,weight);
          ystgBlurred=mix(ystgBlurred,dot(texture2D(localMap${i},localUV,3.4).rgb,vec3(.25,.6,.15)),weight);
        }
      }`;
    }
    // Only compile spring deposits into tiles touching a surveyed vent.
    // The orthophoto locates the branching outflow, including across seams.
    const aprons=poolBounds.flatMap(([x,z,radius])=>{
      const r=radius*3.45;
      if(x+r<rect[0]||z+r<rect[1]||x-r>rect[0]+rect[2]||z-r>rect[1]+rect[2])return [];
      return [`{vec2 delta=xz-vec2(${x.toFixed(2)},${z.toFixed(2)});float reach=length(delta)/${r.toFixed(2)};nextApron=min(nextApron,max(apron,reach));if(reach<apron){apron=reach;outflow=delta;}}`];
    }).join('\n');
    const poolGuard=poolBounds.filter(([x,z,radius])=>x>=rect[0]-radius&&z>=rect[1]-radius&&
      x<=rect[0]+rect[2]+radius&&z<=rect[1]+rect[2]+radius)
      .map(([x,z,radius])=>`close*=smoothstep(${radius-3}.,${radius}.,length(xz-vec2(${Number(x).toFixed(2)},${Number(z).toFixed(2)})));`).join('\n');
    return new T.ShaderMaterial({
      uniforms,
      vertexShader: `
        varying vec3 wp, n;attribute float ystgWood;varying float ystgStand;${scan?'varying vec2 ystgScanUv;':''}void main(){ystgStand=ystgWood;${scan?'ystgScanUv=uv;':''}wp=(modelMatrix*vec4(position,1.)).xyz;n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
      `,
      fragmentShader: `
        uniform sampler2D photo, stone, soil, deposit;
        uniform vec4 frame;
        uniform vec3 sun,haze;
        varying vec3 wp,n;
        ${declarations}
        ${aprons?`
        // Smooth noise on the ground. Stretch it downstream to connect
        // successive pools of runoff without adding straight radial rays.
        float sinterSeed(vec2 cell){
          vec3 h=fract(cell.xyx*vec3(.1031,.11369,.13787));
          h+=dot(h,h.yzx+19.19);
          return fract((h.x+h.y)*h.z);
        }
        float sinterField(vec2 p){
          vec2 i=floor(p),u=fract(p);
          u=u*u*(3.-2.*u);
          return mix(mix(sinterSeed(i),sinterSeed(i+vec2(1.,0.)),u.x),
                     mix(sinterSeed(i+vec2(0.,1.)),sinterSeed(i+1.),u.x),u.y);
        }`:''}
        ${window.aerieCloseMaterial?.fieldShader||''}
        ${window.matchMedia('(pointer: coarse)').matches?'#define YSTG_LIGHT':''}
        float ystgVent=1.;vec2 ystgRay=vec2(0.,1.);
        void ystgVents(vec2 q){${ystgVentCode}}
        ${floorShader}
        void main(){
          vec2 xz=wp.xz;
          vec2 uv=(xz-frame.xy)/frame.z;
          vec3 rgb=texture2D(photo,vec2(uv.x,1.-uv.y)).rgb;
          float ystgBlurred=dot(texture2D(photo,vec2(uv.x,1.-uv.y),2.2).rgb,vec3(.25,.6,.15));
          ${sampler}
          vec3 ystgSurvey=rgb;
          vec3 normal=normalize(n);
          float dist=length(cameraPosition-wp);
          vec3 rockDx=dFdx(wp),rockDy=dFdy(wp);
          float near=1.-smoothstep(25.,270.,dist);
          float mid=1.-smoothstep(80.,670.,dist);
          float grey=dot(rgb,vec3(.25,.6,.15));
          float plant=smoothstep(.001,.065,rgb.g-.92*rgb.r)*smoothstep(.009,.067,rgb.g-rgb.b);
          ${aprons?`
          // Pale silica looks greener than stone in the aerial survey. Separate
          // warm outflow from living foliage before the woodland lighting pass.
          float apron=1.,nextApron=1.;vec2 outflow=vec2(0.);
          ${aprons}
          float basin=(1.-smoothstep(.58,1.,apron))*(1.-smoothstep(710.,1840.,dist));
          vec3 source=rgb;
          float bleach=smoothstep(.19,.44,grey)*(1.-smoothstep(.01,.065,rgb.g-rgb.r));
          plant*=1.-basin*bleach;
          `:''}
          float chalk=smoothstep(.24,.55,grey)*(1.-plant)*smoothstep(-.01,.13,rgb.r-.83*rgb.b);
          float steep=1.-smoothstep(.37,.81,normal.y);
          vec2 diag=vec2(xz.x*.62+xz.y*.79,-xz.x*.79+xz.y*.62);
          vec3 mineral=texture2D(stone,xz*.40+wp.y*.11).rgb;
          float grain=dot(texture2D(soil,xz*.36+vec2(-.19,.2)).rgb,vec3(.299,.587,.114));
          float gravel=dot(texture2D(stone,diag*1.24+vec2(wp.y*.14)).rgb,vec3(.299,.587,.114));
          float terrace=texture2D(deposit,diag*.25).r;
          float sinter=texture2D(deposit,xz*.64).r;
          float ledges=texture2D(deposit,xz*.054+vec2(terrace*.11,0.)).r;
          float micro=chalk*(.63*terrace+.37*sinter)+(1.-chalk)*(.55*gravel+.45*grain);
          ${window.aerieCloseMaterial?.fieldShader?`
          // Continue the registered deposit and gravel at close range. Leave
          // the optically distinctive thermal water to its own native shader.
          float close=closeFieldWeight(rockDx,rockDy,dist)*(1.-.55*plant);
          ${poolGuard}
          if(close>.005){
            vec2 uv=xz*.64, dx=rockDx.xz*.64, dy=rockDy.xz*.64;
            vec4 soilDetail=fieldCloseCapture(stone,uv,dx,dy,-1.);
            float nativeRock=dot(soilDetail.rgb,vec3(.299,.587,.114));
            if(chalk>.018){
              float crust=fieldCloseCapture(deposit,uv+vec2(.41,1.8),dx,dy,-1.).r;
              nativeRock=mix(nativeRock,crust,chalk);
            }
            micro=mix(micro,nativeRock,.70*close);
          }`:''}
          vec3 rgbWarm=rgb*vec3(1.13,1.04,.87);
          rgb=mix(rgb,rgbWarm,.62*chalk+.27*plant);
          rgb*=1.+(micro-.37)*1.02*near+(ledges-.38)*.45*chalk*mid;
          if(steep>.06&&mid>0.){
            // Project mineral grain onto the wall along its actual slope.
            // An aerial projection stretches across nearly vertical faces.
            vec2 walls=abs(normal.xz);
            walls/=max(.01,walls.x+walls.y);
            vec3 rockFace=texture2D(stone,wp.zy*.53).rgb*walls.x
              +texture2D(stone,wp.xy*.53+vec2(.31,.57)).rgb*walls.y;
            mineral=mix(mineral,rockFace,steep*mid);
          }
          vec3 weathered=mix(vec3(.23,.20,.17),vec3(.49,.411,.318),chalk);
          rgb=mix(rgb,weathered*(.51+mineral*1.41),steep*(.41+.34*near));
          ${cliffPhoto?`
          float face=steep*(1.-smoothstep(82.,162.,length(xz-vec2(-3686.,-7178.))));
          if(face>.012){
            vec2 weights=abs(normal.xz);weights/=max(.001,weights.x+weights.y);
            vec2 vz=wp.zy*.116+vec2(.071*sin(wp.y*.47+wp.z*.056),.19*sin(wp.z*.105));
            vec2 vx=wp.xy*.117+vec2(.33+.14*sin(wp.y*.52+wp.x*.049),.51+.14*sin(wp.x*.082));
            vec3 rhyolite=texture2D(fairyStone,vz).rgb*weights.x+texture2D(fairyStone,vx).rgb*weights.y;
            vec3 coarse=texture2D(fairyStone,vz*.39+vec2(.47,.31)).rgb*weights.x
              +texture2D(fairyStone,vx*.41+vec2(.25,.41)).rgb*weights.y;
            vec3 weatheredRock=mix(rhyolite,coarse,.49);
            rgb=mix(rgb,vec3(.075,.052,.042)+weatheredRock*.71,face*.86);
          }`:''}
          float gradeLight=clamp(dot(normal,sun)/max(.25,sun.y),.0,1.);
          float visible=1. /* direct terrain visibility */;
          rgb*=vec3(.70,.74,.85)+vec3(.46,.34,.205)*gradeLight*visible;
          // In the sinter basins the native orthophoto locates the coloured
          // microbial runoff. Preserve its branching pattern through lighting.
          vec3 mineralMap=rgb;
          /* landscape yellowstone */
          float iron=smoothstep(.016,.14,min(mineralMap.r-mineralMap.g,.58*(mineralMap.g-mineralMap.b)));
          float gypsum=smoothstep(.32,.62,grey)*(1.-plant);
          float drain=clamp(.82+(.48*ledges+.54*terrace-.31),.55,1.47);
          rgb=mix(rgb,rgb*vec3(1.21,1.10,1.03)*drain,gypsum*.83);
          vec3 runnel=mix(rgb,mineralMap,.58)*vec3(1.51,.76,.32)*drain;
          rgb=mix(rgb,runnel,iron*chalk*(1.-smoothstep(800.,2250.,dist)));
          // Level and rolling ground takes the floor material. Faces too
          // steep for the overhead photograph keep the rock treatment above.
          rgb=mix(ystgFloor(ystgSurvey,ystgBlurred,wp,normal,sun,micro),rgb,smoothstep(.06,.45,steep)*(1.-ystgStand));
          ${scan?`
          // The mound is the park's scan in the basin's own crust and light. Its
          // picture adds only the small knobs, not the colour of the capture day.
          rgb=ystgFloor(ystgSurvey,ystgBlurred,wp,normal,sun,micro);
          {float here=dot(texture2D(ystgScan,ystgScanUv).rgb,vec3(.25,.6,.15));
           float round_=dot(texture2D(ystgScan,ystgScanUv,4.5).rgb,vec3(.25,.6,.15));
           rgb*=mix(1.,clamp(here/max(.02,round_),.60,1.40),.75);
           // Fresh geyserite on the cone is paler than the flat, in knobs.
           float high_=1.-smoothstep(4.,17.,length(wp.xz-ystgScanVent));
           float knob=(ystgNoise(wp.xz/.85+wp.y)-.5)*.62+(ystgNoise(wp.xz/.31+2.*wp.y)-.5)*.38;
           rgb*=1.+high_*(.16+knob*.55);}`:''}
          ${aprons?`
          // Estimate a small relief normal across the photographed drainages.
          // Recover the horizontal gradient in metres from both pixel axes so
          // the lit side stays attached to the bank during a roll.
          float hue=(source.r-source.b)/(.035+grey);
          float spill=smoothstep(.15,.56,hue);
          float groove=grey-.13*spill;
          vec2 dd=vec2(dFdx(groove),dFdy(groove));
          if(basin>.001){
            float det=rockDx.x*rockDy.z-rockDx.z*rockDy.x;
            vec2 slope=vec2(dd.x*rockDy.z-dd.y*rockDx.z,dd.y*rockDx.x-dd.x*rockDy.x);
            slope*=sign(det)/max(.000001,abs(det));
            float face=clamp(-dot(slope,sun.xz)*2.3,-.44,.35);
            float lip=smoothstep(.34,.67,grey);
            float mat=spill*(1.-smoothstep(.017,.081,source.g-source.r));
            float wet=1.-smoothstep(.29,.64,groove);
            float edge=texture2D(deposit,diag*.053+ledges*.035).r;
            float tooth=clamp(.76*(edge-.36)+.47*(ledges-.33)+.68*near*(micro-.37),-.33,.39);
            // Clear terraces, damp channels and branching microbial fans
            // retain the positions of the original Midway and Biscuit surveys.
            vec3 salt=mix(vec3(.17,.145,.123),vec3(.85,.79,.68),lip);
            float flame=smoothstep(.15,.59,grey+.067*tooth);
            vec3 amber=mix(vec3(.125,.021,.007),vec3(.99,.328,.015),flame);
            amber=mix(amber,vec3(.98,.615,.084),.80*lip*smoothstep(.4,.96,hue));
            vec3 bed=mix(salt,amber,mat);
            bed*=max(.17,1.+tooth+face)*mix(vec3(.48,.56,.71),vec3(1.04,.97,.87),gradeLight*visible);
            // Shallow water reflects the low sky along the dark outflows.
            vec3 eye=normalize(cameraPosition-wp);
            float horizon=pow(clamp(1.-dot(eye,normal),0.,1.),3.);
            float shine=pow(clamp(dot(reflect(-eye,normal),sun),0.,1.),36.);
            bed=mix(bed,vec3(.31,.41,.55),wet*horizon*.49);
            bed+=wet*shine*visible*vec3(.32,.21,.12);
            float bare=smoothstep(.09,.26,grey)*(1.-plant)*(1.-smoothstep(.0,.105,source.b-source.r));
            // Keep the fine crust of the mineral survey on the broad apron.
            float crust=clamp(1.+.68*(terrace-.37)+.38*(sinter-.37),.67,1.38);
            bed*=mix(1.,crust,.67*(1.-wet*.61));
            // Sunlight grazes broken sinter, with the warm iron-stained
            // edges following the photo's branching dark channels.
            vec2 mineralUv=diag*vec2(.016,.024);
            float ridge=texture2D(deposit,mineralUv+.017*terrace).r;
            float seam=texture2D(deposit,diag.yx*.097+.11*ridge).r;
            float crest=smoothstep(.23,.55,.41*ridge+.31*seam+.28*ledges);
            float stream=smoothstep(.18,.56,hue+.27*(crest-.5));
            float flow=stream*(1.-smoothstep(.01,.087,source.g-source.r));
            float lipWet=smoothstep(.14,.43,grey)*(1.-smoothstep(.36,.63,grey));
            vec3 silica=mix(vec3(.26,.25,.23),vec3(.94,.902,.809),smoothstep(.26,.75,grey));
            vec3 rust=mix(vec3(.108,.018,.006),vec3(.98,.287,.021),smoothstep(.08,.44,grey));
            rust=mix(rust,vec3(.97,.53,.053),lipWet*crest*.59);
            vec3 mineralBed=mix(silica,rust,flow);
            mineralBed*=mix(vec3(.39,.49,.61),vec3(1.17,1.04,.98),gradeLight*visible);
            mineralBed*=clamp(.61+.61*crest+face+.53*tooth,.28,1.65);
            mineralBed=mix(mineralBed,vec3(.17,.285,.365),lipWet*wet*horizon*.56);
            // Rusty runnels darken where several narrow branches join.
            float ribbon=smoothstep(.15,.45,hue+.15*(crest-.5));
            float seamLight=clamp(.56+.59*crest+.31*face+.51*tooth,.31,1.23);
            vec3 runoff=mix(vec3(.105,.026,.006),vec3(.97,.267,.035),
                            smoothstep(.095,.52,grey+.11*face));
            mineralBed=mix(mineralBed,runoff*seamLight,.72*ribbon);
            mineralBed*=mix(vec3(.78,.91,1.07),vec3(1.05,1.01,.91),crest);
            bed=mix(bed,mineralBed,.77);
            // A hot outflow cuts through the crust. Its large branches
            // follow the photo. Only the smaller channels are inferred.
            float metres=max(length(rockDx.xz),length(rockDy.xz));
            vec2 bend=vec2(sinterField(xz*.074),sinterField(xz.yx*.081))-.5;

            // Warped, elongated streaks of mineral sediment. Flow follows
            // a spring out to its fan, breaking into short fingers as it cools.
            float lengthScale=pow(100./max(38.,length(outflow)),.25);
            vec2 crossFlow=vec2(-outflow.y,outflow.x)/max(28.,length(outflow));
            vec2 axis=outflow*lengthScale+2.83*bend+crossFlow*2.4*(hue-.26);
            float furrow=sinterField(axis*.81);
            vec2 fault=axis+vec2(furrow-.5,ledges-.35)*.82;
            float grainDetail=1.-smoothstep(.39,1.7,metres);
            float run=.51*furrow+.32*sinterField(fault*1.53)
                      +.17*mix(.5,sinterField(fault*3.13),grainDetail);
            float rivulet=1.-smoothstep(.25,.47,run+.12*tooth);
            float border=smoothstep(.53,.76,run-.17*tooth);
            // Fade out the inferred pattern where competing vents meet.
            float detail=(1.-smoothstep(.96,3.26,metres))*smoothstep(.0,.10,nextApron-apron);
            run=mix(.5,run,detail);
            float hot=smoothstep(.113,.425,hue+.16*(run-.5)+.18*tooth);
            float flood=smoothstep(.07,.27,hue+.18*(run-.5));
            float sunlit=clamp(gradeLight*visible,0.,1.);
            vec3 daylight=mix(vec3(.58,.65,.82),vec3(1.13,1.02,.88),sunlit);
            vec3 ochre=mix(vec3(.29,.034,.004),vec3(1.15,.235,.008),
                           smoothstep(.12,.56,.67*grey+.43*run+.22*tooth));
            vec3 crustBed=mix(vec3(.35,.316,.27),vec3(.96,.874,.724),
                              smoothstep(.23,.71,grey+.32*(run-.5)+.23*tooth));
            vec3 bank=mix(crustBed,ochre,hot);
            bank*=clamp(.91+.9*tooth+.61*(crest-.5)+.88*face,.43,1.36);
            bank=mix(bank,mix(vec3(.97,.866,.68),vec3(1.,.544,.081),hot),
                     border*(.17+.51*flood)*detail);
            vec3 brook=mix(vec3(.205,.163,.122),vec3(.173,.029,.004),hot);
            brook=mix(brook,vec3(.37,.53,.65),horizon*.78);
            bank=mix(bank,brook,detail*rivulet*(.31+.69*flood));
            bank*=daylight;
            bank+=rivulet*detail*wet*shine*vec3(.71,.46,.25);
            // Follow the photographed outflow across the broad fan.
            // Compress only its radial coordinate. Neighbouring threads
            // split as they travel, without a seam at a polar angle.
            vec2 spoke=outflow/max(18.,length(outflow));
            vec2 fan=spoke*(9.+length(outflow)*.046)+.69*bend;
            float fork=sinterField(fan);
            float vein=sinterField(fan*2.46+vec2(fork,1.-fork)*1.29);
            float split=sinterField(fan*5.27+vec2(vein,-vein)*1.87);
            float spread=.42*fork+.34*vein+.24*mix(.5,split,grainDetail);
            float ribbonEdge=1.-smoothstep(.015,.084,abs(spread-.49));
            float rimLine=1.-smoothstep(.008,.039,abs(abs(spread-.49)-.088));
            float apronLight=smoothstep(.18,.64,grey+.20*tooth+.23*(spread-.5));
            float flowMask=smoothstep(.066,.37,hue+.23*(spread-.5));
            vec3 orangeMat=mix(vec3(.27,.057,.006),vec3(1.15,.42,.028),apronLight);
            vec3 runoffBed=mix(vec3(.54,.52,.48),vec3(.96,.89,.74),apronLight);
            runoffBed=mix(runoffBed,orangeMat,flowMask);
            runoffBed*=daylight*clamp(.67+.59*spread+.56*face+.35*tooth,.34,1.37);
            runoffBed=mix(runoffBed,vec3(.106,.033,.015)*daylight,
                          ribbonEdge*flowMask*(.31+.48*wet));
            runoffBed*=clamp(.99+.39*(run-.5)+.57*(crest-.5)+.71*tooth,.45,1.51);
            runoffBed+=vec3(.36,.234,.049)*rimLine*detail*flowMask;
            runoffBed=mix(runoffBed,vec3(.29,.384,.486),ribbonEdge*flowMask*horizon*.49);
            float defined=smoothstep(.015,.13,nextApron-apron)*(1.-smoothstep(1.4,5.6,metres));
            bank=mix(bank,runoffBed,.67*defined);
            bed=mix(bed,bank,.48+.41*detail);
            rgb=mix(rgb,bed,basin*bare*.97);
          }`:''}
          float hazeMix=1.-exp(-dist*.000069);
          rgb=mix(rgb,haze*(.84+.16*smoothstep(0.,300.,wp.y-110.)),hazeMix);
          gl_FragColor=vec4(rgb,1.);
          #include <colorspace_fragment>
        }
      `
    });
  }

  function terrainPatch(T, height, x, z, span, cells, material, summary, seams) {
    const v = (cells + 1) * (cells + 1);
    const points = new Float32Array(v * 3), normals = new Float32Array(v * 3);
    const indices = new (v > 65535 ? Uint32Array : Uint16Array)(cells * cells * 6);
    const step = span / cells;
    let p = 0, k = 0;
    for (let j = 0; j <= cells; j++) {
      for (let i = 0; i <= cells; i++) {
        const a = x + i * step, b = z + j * step;
        const e = height(a, b);
        let y = e;
        // Match the coarser neighbor so denser survey meshes do not crack
        // where two levels of detail meet.
        const vertical=(i===0||i===cells)&&j!==0&&j!==cells;
        const edge=vertical?seams[i===0?0:1]:j===0?seams[2]:j===cells?seams[3]:0;
        if(edge){
          const line = vertical ? b : a;
          const m=Math.floor(line/edge)*edge,f=(line-m)/edge;
          if(f)y=vertical?lerp(height(a,m),height(a,m+edge),f):lerp(height(m,b),height(m+edge,b),f);
        }
        const radius=Math.min(3,step*.68),rise=radius*2;
        const dx=height(a-radius,b)-height(a+radius,b);
        const dz=height(a,b-radius)-height(a,b+radius);
        const length=Math.hypot(dx,rise,dz);
        points[p] = a; normals[p++] = dx / length;
        points[p] = y; normals[p++] = rise / length;
        points[p] = b; normals[p++] = dz / length;
        if (i < cells && j < cells) {
          const at = j * (cells + 1) + i, row = at + cells + 1;
          indices[k++] = at; indices[k++] = row; indices[k++] = at + 1;
          indices[k++] = at + 1; indices[k++] = row; indices[k++] = row + 1;
        }
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(points, 3));
    geometry.setAttribute('normal', new T.BufferAttribute(normals, 3));
    geometry.setIndex(new T.BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();
    const mesh = new T.Mesh(geometry, material);
    mesh.name = 'Yellowstone · 3DEP ' + summary;
    mesh.userData.reliefBase=true;
    mesh.userData.terrainCaster = true;
    mesh.userData.prepareFlightMaterial = true;
    return mesh;
  }

  function positionSeed(x, z) {
    let seed = Math.imul(Math.round(x * 137), 73856093) ^ Math.imul(Math.round(z * 151), 19349663);
    seed = Math.imul(seed ^ (seed >>> 15), 0x45d9f3b);
    return ((seed ^ seed >>> 16) >>> 0) / 4294967296;
  }

  function mappedHabitat(buffer){
    const bytes=buffer?new Uint8Array(buffer):null;
    const valid=bytes?.length===400*600*3;
    const at=(x,z)=>{
      const i=Math.floor((x+6000)/30),j=Math.floor((z+12000)/30);
      return valid&&i>=0&&i<400&&j>=0&&j<600?3*(i+400*j):-1;
    };
    const read=(x,z,field)=>{const i=at(x,z);return i<0?0:bytes[i+field];};
    return {sample:(x,z)=>read(x,z,0),form:(x,z)=>read(x,z,1),
      cover:(x,z)=>read(x,z,2)/100,source:valid?'USGS LANDFIRE 2025 EVT and EVC':null};
  }

  // Canopy fraction of the mapped forest, blended between 30 m cell centres.
  function standCover(habitat,x,z){
    let total=0;
    const i=Math.floor((x+5985)/30),j=Math.floor((z+11985)/30);
    const u=(x+5985)/30-i,v=(z+11985)/30-j;
    for(let b=0;b<2;b++)for(let a=0;a<2;a++){
      const cx=(i+a)*30-5985,cz=(j+b)*30-11985;
      if(habitat.form(cx,cz)>0)total+=habitat.cover(cx,cz)*(a?u:1-u)*(b?v:1-v);
    }
    return total;
  }

  // Standing dead lodgepole: a weathered grey pole with broken limbs.
  function raiseSnags(T,scene,snags,sun,haze){
    if(!snags.length)return [];
    const p=[],n=[];
    const face=(a,b,c,m)=>{p.push(...a,...b,...c);for(let k=0;k<3;k++)n.push(...m);};
    for(let i=0;i<5;i++){
      const a=i/5*6.2831853,b=(i+1)/5*6.2831853,m=[Math.cos((a+b)/2),.05,Math.sin((a+b)/2)];
      const A=[Math.cos(a)*.011,0,Math.sin(a)*.011],B=[Math.cos(b)*.011,0,Math.sin(b)*.011];
      const C=[A[0]*.22,1,A[2]*.22],D=[B[0]*.22,1,B[2]*.22];
      face(A,B,D,m);face(A,D,C,m);
    }
    for(let i=0;i<9;i++){
      const a=i*2.399,y=.38+.064*i,r=.035+.03*((i*.618)%1),dx=Math.cos(a),dz=Math.sin(a);
      face([0,y,0],[0,y+.012,0],[dx*r,y+.018,dz*r],[-dz,0,dx]);
    }
    const material=new T.ShaderMaterial({uniforms:{sun:{value:sun},haze:{value:haze}},side:T.DoubleSide,
      vertexShader:`attribute vec4 stem;varying vec3 face,at;
        void main(){float c=cos(stem.w*7.),q=sin(stem.w*7.);vec3 v=position*stem.w;
          at=stem.xyz+vec3(c*v.x-q*v.z,v.y,q*v.x+c*v.z);face=vec3(c*normal.x-q*normal.z,normal.y,q*normal.x+c*normal.z);
          gl_Position=projectionMatrix*viewMatrix*vec4(at,1.);}`,
      fragmentShader:`uniform vec3 sun,haze;varying vec3 face,at;
        void main(){float lit=abs(dot(normalize(face),sun));
          vec3 wood=vec3(.19,.18,.165)*(vec3(.55,.64,.82)+vec3(1.0,.78,.52)*lit);
          gl_FragColor=vec4(mix(wood,haze,1.-exp(-distance(cameraPosition,at)*.000069)),1.);
          #include <colorspace_fragment>
        }`});
    const cells=new Map();
    for(const snag of snags){
      const key=Math.floor(snag[0]/960)+':'+Math.floor(snag[2]/960);
      if(!cells.has(key))cells.set(key,[]);
      cells.get(key).push(snag);
    }
    return [...cells.values()].map(values=>{
      const g=new T.InstancedBufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('normal',new T.Float32BufferAttribute(n,3));
      g.setAttribute('stem',new T.InstancedBufferAttribute(new Float32Array(values.flat()),4));
      g.instanceCount=values.length;
      const [x,y,z]=values[0];
      g.boundingSphere=new T.Sphere(new T.Vector3(Math.floor(x/960)*960+480,y,Math.floor(z/960)*960+480),760);
      window.aerieLens?.material(material);
      const mesh=new T.Mesh(g,material);mesh.name='Yellowstone · standing dead lodgepole';
      scene.add(mesh);return mesh;
    });
  }

  // Where trees stand apart, a stem and a patch of shade tie each to the ground.
  function rootOpenTrees(T,scene,list,elevation,sun,haze){
    const flat=Math.max(.05,Math.hypot(sun.x,sun.z)),away=new T.Vector2(-sun.x/flat,-sun.z/flat);
    const stem=[];
    for(let i=0;i<4;i++){
      const a=i*1.5707963,b=a+1.5707963,A=[Math.cos(a),0,Math.sin(a)],B=[Math.cos(b),0,Math.sin(b)];
      const C=[A[0]*.5,1,A[2]*.5],D=[B[0]*.5,1,B[2]*.5];
      stem.push(...A,...B,...D,...A,...D,...C);
    }
    const uniforms={sun:{value:sun},haze:{value:haze},away:{value:away}};
    const trunk=new T.ShaderMaterial({uniforms,side:T.DoubleSide,
      vertexShader:`attribute vec4 root;uniform vec2 away;varying vec3 at;varying float side;
        void main(){vec3 v=position*vec3(.017*root.w,.34*root.w,.017*root.w);at=root.xyz+v;
          side=-dot(position.xz,away);gl_Position=projectionMatrix*viewMatrix*vec4(at,1.);}`,
      fragmentShader:`uniform vec3 haze;varying vec3 at;varying float side;
        void main(){vec3 bark=vec3(.070,.046,.030)*(vec3(.75,.80,.95)+vec3(1.2,.85,.5)*max(0.,side));
          gl_FragColor=vec4(mix(bark,haze,1.-exp(-distance(cameraPosition,at)*.000069)),1.);
          #include <colorspace_fragment>
        }`});
    const shade=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,
      polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3,
      vertexShader:`attribute vec4 root;attribute vec2 lie;uniform vec2 away;varying vec2 card;varying float near;
        void main(){card=position.xy;
          float h=root.w,along=(position.x*.5+.36)*min(30.,h*1.7),across=position.y*h*.14;
          vec2 offset=away*along+vec2(-away.y,away.x)*across;
          vec3 at=root.xyz+vec3(offset.x,dot(offset,lie)+.12,offset.y);
          near=1.-smoothstep(900.,1500.,distance(cameraPosition,at));
          gl_Position=projectionMatrix*viewMatrix*vec4(at,1.);}`,
      fragmentShader:`varying vec2 card;varying float near;
        void main(){float a=(1.-smoothstep(.35,1.,length(card)))*.44*near;
          gl_FragColor=vec4(.010,.014,.022,a);}`});
    const plane=new T.PlaneGeometry(2,2),cells=new Map(),meshes=[];
    for(const t of list){
      const key=Math.floor(t.x/480)+':'+Math.floor(t.z/480);
      if(!cells.has(key))cells.set(key,[]);
      cells.get(key).push(t);
    }
    for(const values of cells.values()){
      const roots=new Float32Array(values.length*4),lie=new Float32Array(values.length*2);
      values.forEach((t,i)=>{
        roots.set([t.x,t.y-.1,t.z,t.height],i*4);
        lie.set([(elevation(t.x+3,t.z)-elevation(t.x-3,t.z))/6,(elevation(t.x,t.z+3)-elevation(t.x,t.z-3))/6],i*2);
      });
      const first=values[0];
      const centre=new T.Vector3(Math.floor(first.x/480)*480+240,first.y,Math.floor(first.z/480)*480+240);
      for(const [material,range] of [[trunk,800],[shade,1700]]){
        const g=new T.InstancedBufferGeometry();
        if(material===trunk)g.setAttribute('position',new T.Float32BufferAttribute(stem,3));
        else{g.setIndex(plane.index);g.setAttribute('position',plane.attributes.position);g.setAttribute('lie',new T.InstancedBufferAttribute(lie,2));}
        g.setAttribute('root',new T.InstancedBufferAttribute(roots,4));
        g.instanceCount=values.length;g.boundingSphere=new T.Sphere(centre,400);
        const mesh=new T.Mesh(g,material);mesh.name='Yellowstone · open tree '+(material===trunk?'stems':'shade');
        mesh.userData.range=range;if(material===shade)mesh.renderOrder=1;
        scene.add(mesh);meshes.push(mesh);
      }
    }
    return meshes;
  }

  function growForest(T, scene, packed, elevation, sun, river, thermal, habitat, structureAt, stands=[]) {
    const trees=[],structureRoots=[];
    const types=[null,
      {name:'Lodgepole pine',family:'needle',shape:[.39,.76,1,.78,.17],aspect:.86,tint:[.88,1.04,.76],stature:1},
      {name:'Engelmann spruce',family:'needle',shape:[.96,1,.84,.55,.10],aspect:1,tint:[.76,.94,.83],stature:1},
      {name:'Quaking aspen',family:'broad',shape:[.46,.82,1,.79,.24],aspect:1.05,tint:[1.06,1.15,.71],stature:1},
      {name:'Rocky Mountain Douglas-fir',family:'needle',shape:[.85,1,.81,.53,.18],aspect:1.04,tint:[.81,.97,.72],stature:1},
      {name:'Riparian cottonwood',family:'broad',shape:[.36,.71,1,.86,.27],aspect:1.10,tint:[1.04,1.1,.77],stature:1},
      {name:'Limber pine',family:'needle',shape:[.57,.93,1,.72,.22],aspect:1.14,tint:[.83,.98,.76],stature:1}
    ];
    const data = packed ? new Int16Array(packed) : new Int16Array();
    for (let i = 0; i < data.length; i += 4) {
      const x = data[i] * .5, z = data[i + 1] * .5, height = data[i + 2] * .1;
      // Reject survey returns on roofs and boardwalks before creating either
      // the canopy grid or the distant instances. Both use these same roots.
      if (thermal(x, z) || Number.isFinite(river.at(x, z))) continue;
      if(Number.isFinite(structureAt(x,z))){structureRoots.push([x,z]);continue;}
      const seed=positionSeed(x,z),type=habitat.form(x,z);
      const aerieSpecies=types[type]||types[seed>.87?2:1];
      const conifer=aerieSpecies.family==='needle';
      trees.push({x,z,y:elevation(x,z),height,width:conifer?Math.min(data[i+3]*.1,height*.25):data[i+3]*.1,conifer,aerieSpecies});
    }
    // The height survey kept only tops that stood out. LANDFIRE maps the closed
    // stands, so fill them out around the basins that are flown low.
    const snags=[],filled=new Set(),rich=window.matchMedia('(pointer: coarse)').matches?22:48;
    for(const [hx,hz,radius] of stands){
      for(let j=Math.floor((hz-radius+12000)/30);j<=(hz+radius+12000)/30;j++)
      for(let i=Math.floor((hx-radius+6000)/30);i<=(hx+radius+6000)/30;i++){
        const west=i*30-6000,north=j*30-12000,key=i+400*j;
        const far=Math.hypot(west+15-hx,north+15-hz)/radius;
        if(far>1||filled.has(key))continue;
        filled.add(key);
        const cover=habitat.form(west+15,north+15)>0?habitat.cover(west+15,north+15):0;
        const around=standCover(habitat,west+15,north+15);
        if(cover<.15&&around<.02)continue;
        // Thin toward the edge of the filled ground, so no ring shows.
        const count=Math.round(Math.max(cover<.15?.12:cover,around*.8)*rich*(far<.75?1:1-(far-.75)*2.8));
        for(let k=0;k<count;k++){
          const x=west+30*positionSeed(west+k*7.31,north+k*1.77),z=north+30*positionSeed(north+k*3.13,west-k*5.9);
          // The margin wanders tens of metres off the mapped cells.
          const stand=standCover(habitat,x+(patchNoise(x/41,z/41)-.5)*60,z+(patchNoise(z/41+9,x/41)-.5)*60);
          const full=stand>=.14;
          if(!full&&positionSeed(z+9,x-4)>.05+stand*2)continue;
          if(thermal(x,z)||Number.isFinite(river.at(x,z))||Number.isFinite(structureAt(x,z)))continue;
          const seed=positionSeed(x,z),size=positionSeed(z,x),y=elevation(x,z);
          if(full&&seed>.945){snags.push([x,y-.2,z,9+9*size]);continue;}
          const height=full?(12+11*size*(.5+.5*size))*(stand<.24?.45+.55*positionSeed(x-7,z):1):1.6+6*size*size;
          const aerieSpecies=types[seed<.11?2:1];
          trees.push({x,z,y,height,width:height*(.17+.06*positionSeed(x+3,z)),conifer:true,aerieSpecies});
        }
      }
    }
    // Young growth crowds the feet of older trees standing in the open.
    const open=[],grown=trees.length;
    for(let n=0;n<grown;n++){
      const t=trees[n];
      if(!t.conifer||!stands.some(([x,z,r])=>(t.x-x)**2+(t.z-z)**2<r*r)||standCover(habitat,t.x,t.z)>.30)continue;
      open.push(t);
      if(t.height<6||positionSeed(t.x+5,t.z-5)>.42)continue;
      for(let k=0;k<2;k++){
        const a=6.2831853*positionSeed(t.x+k,t.z),d=2+5*positionSeed(t.z+k,t.x),x=t.x+d*Math.cos(a),z=t.z+d*Math.sin(a);
        if(thermal(x,z)||Number.isFinite(river.at(x,z))||Number.isFinite(structureAt(x,z)))continue;
        const height=1.4+3.6*positionSeed(x,z);
        const young={x,z,y:elevation(x,z),height,width:height*.34,conifer:true,aerieSpecies:t.aerieSpecies};
        trees.push(young);open.push(young);
      }
    }
    const feet=rootOpenTrees(T,scene,open,elevation,sun,scene.fog.color);
    const dead=raiseSnags(T,scene,snags,sun,scene.fog.color);
    const treeGrid = {cells:new Map(), size:50, cell:(x,z)=>Math.floor(x/50)+':'+Math.floor(z/50)};
    for (const tree of trees) {
      const key=treeGrid.cell(tree.x,tree.z);
      if (!treeGrid.cells.has(key)) treeGrid.cells.set(key,[]);
      treeGrid.cells.get(key).push(tree);
    }
    // Project the measured stands with multiple silhouettes and retain translucent
    // edges as they hand off to the shared close-up 3D tree renderer.
    const image = new T.TextureLoader().load('regional-crowns.webp');
    image.colorSpace = T.SRGBColorSpace;
    image.anisotropy = 6;
    const batches = new Map();
    for (const t of trees) {
      const key = Math.floor(t.x / 480) + ':' + Math.floor(t.z / 480);
      if (!batches.has(key)) batches.set(key, []);
      batches.get(key).push(t);
    }
    const meshList = [];
    const groundHaze = scene.fog.color;
    const radius=window.matchMedia('(pointer: coarse)').matches ? 2850 : 4650;
    const wind={value:new T.Vector2()},clock={value:0};
    const material = new T.ShaderMaterial({
      uniforms:{photo:{value:image},haze:{value:groundHaze},sun:{value:sun},wind,clock},
      side:T.DoubleSide,
      vertexShader:`
        attribute vec4 root;
        attribute vec3 tree;
        uniform vec2 wind;uniform float clock;
        varying vec2 canopyUV;
        varying float angle,variant,distanceFromEye, projected;
        void main(){
          vec3 center=root.xyz+vec3(0.,root.w*.48,0.);
          vec3 view=normalize(cameraPosition-center);
          vec3 right=normalize(vec3(view.z+.00001,0.,-view.x));
          vec3 up=cross(view,right);
          float raised=max(view.y,0.);
          float silhouette=sqrt(max(.03,1.-raised*raised))+raised*tree.x/root.w;
          vec3 point=center+1.2*(right*position.x*tree.x+up*position.y*root.w*silhouette);
          float gust=sin(clock*1.24+dot(root.xz,vec2(.025,.032)));
          point.xz+=wind*root.w*.013*(.63+.37*gust)*pow(max(0.,position.y+.5),1.8);
          canopyUV=uv;angle=cos(atan(view.x,view.z)-tree.y);
          variant=tree.z; projected=raised;distanceFromEye=length(cameraPosition-center);
          gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
        }`,
      fragmentShader:`
        uniform sampler2D photo;
        uniform vec3 haze,sun;
        varying vec2 canopyUV; varying float angle,variant,distanceFromEye,projected;
        vec4 crown(float side){return texture2D(photo,vec2((side+.006+.988*canopyUV.x)*.25,(7.-variant+.006+.988*canopyUV.y)*.125));}
        void main(){
          // The close tree mask tracks each stem. Keep a substitute
          // until that stem actually has a model, including sparse groves.
          float distant=1.-smoothstep(2900.,4100.,distanceFromEye);
          vec4 a=mix(crown(0.),crown(1.),.5-.5*angle);
          vec4 b=crown(2.);
          vec4 crownColor=mix(a,b,smoothstep(.28,.81,projected));
          float inside=1.-max(abs(2.*canopyUV.x-1.),abs(2.*canopyUV.y-1.));
          if(crownColor.a<.31||inside*.61+crownColor.a*.39<1.-distant)discard;
          vec3 palette=mix(vec3(.94,1.04,.71),vec3(.75,.88,.69),step(2.5,variant));
          vec3 treeColor=crownColor.rgb*palette*(1.02+.27*angle*sun.y);
          gl_FragColor=vec4(mix(treeColor,haze,1.-exp(-distanceFromEye*.000069)),1.);
          #include <colorspace_fragment>
        }`
    });
    material.userData.landscapeCrownRoot='root.xyz';
    material.userData.canopyRoot='root';
    material.userData.surveyedFallback=true;
    for (const values of batches.values()) {
      const g = new T.InstancedBufferGeometry(), plane = new T.PlaneGeometry(1,1);
      g.setAttribute('position',plane.attributes.position);g.setAttribute('uv',plane.attributes.uv);g.setIndex(plane.index);
      const roots = new Float32Array(values.length * 4), form = new Float32Array(values.length * 3);
      for (const [i,t] of values.entries()) {
        roots.set([t.x,t.y,t.z,t.height],i*4);
        const seed=positionSeed(t.x,t.z);
        form.set([t.width,seed*6.283,(t.conifer?3:0)+Math.floor(seed*3)],i*3);
      }
      g.setAttribute('root',new T.InstancedBufferAttribute(roots,4));
      g.setAttribute('tree',new T.InstancedBufferAttribute(form,3));
      g.instanceCount=values.length;
      const first=values[0], cx=Math.floor(first.x/480)*480+240,cz=Math.floor(first.z/480)*480+240;
      const center=new T.Vector3(cx,elevation(cx,cz)+38,cz);
      g.boundingSphere=new T.Sphere(center,500);
      window.aerieLens?.material(material);
      const mesh=new T.Mesh(g,material);
      mesh.name='Yellowstone · surveyed lodgepole and spruce stands';
      scene.add(mesh);meshList.push(mesh);
    }
    const air={};
    return {trees,treeGrid,structureRoots,update(player,field,t){
      clock.value=t;
      const breeze=field?.sample(player.x,player.y,player.z,t,air);
      if(breeze)wind.value.set(clamp(breeze.windX,-10,10),clamp(breeze.windZ,-10,10));
      for(const mesh of meshList)mesh.visible=mesh.geometry.boundingSphere.center.distanceToSquared(player)<radius*radius;
      for(const mesh of dead)mesh.visible=mesh.geometry.boundingSphere.center.distanceToSquared(player)<2200*2200;
      for(const mesh of feet)mesh.visible=mesh.geometry.boundingSphere.center.distanceToSquared(player)<mesh.userData.range**2;
    }};
  }

  // Height of the drawn terrain triangle under a point, so nothing rooted floats.
  function drawnSurface(chunks,fallback){
    const CELL=8, lookup=new Map();
    for(const chunk of chunks)
      for(let i=0;i<chunk.size;i+=500)for(let j=0;j<chunk.size;j+=500)
        lookup.set((chunk.west+i)/500+':'+(chunk.north+j)/500,chunk);
    function sort(chunk){
      const p=chunk.geometry.attributes.position.array,index=chunk.geometry.index.array;
      const n=Math.ceil(chunk.size/CELL),cells=Array.from({length:n*n},()=>[]);
      const at=(v,from)=>clamp(Math.floor((v-from)/CELL),0,n-1);
      for(let t=0;t<index.length;t+=3){
        const a=3*index[t],b=3*index[t+1],c=3*index[t+2];
        const i1=at(Math.max(p[a],p[b],p[c]),chunk.west),j1=at(Math.max(p[a+2],p[b+2],p[c+2]),chunk.north);
        for(let j=at(Math.min(p[a+2],p[b+2],p[c+2]),chunk.north);j<=j1;j++)
          for(let i=at(Math.min(p[a],p[b],p[c]),chunk.west);i<=i1;i++)cells[j*n+i].push(t);
      }
      // Keep the arrays these cells index, in case the mesh is given new ones.
      return {n,cells,at,p,index};
    }
    return (x,z)=>{
      const chunk=lookup.get(Math.floor(x/500)+':'+Math.floor(z/500));
      if(!chunk)return fallback(x,z);
      const {n,cells,at,p,index}=chunk.sorted??=sort(chunk);
      for(const t of cells[at(z,chunk.north)*n+at(x,chunk.west)]){
        const a=3*index[t],b=3*index[t+1],c=3*index[t+2];
        const d=(p[b+2]-p[c+2])*(p[a]-p[c])+(p[c]-p[b])*(p[a+2]-p[c+2]);
        const u=((p[b+2]-p[c+2])*(x-p[c])+(p[c]-p[b])*(z-p[c+2]))/d;
        const v=((p[c+2]-p[a+2])*(x-p[c])+(p[a]-p[c])*(z-p[c+2]))/d;
        if(u>-1e-4&&v>-1e-4&&u+v<1.0001)return u*p[a+1]+v*p[b+1]+(1-u-v)*p[c+1];
      }
      return fallback(x,z);
    };
  }

  // Tufts, sagebrush, stones and fallen lodgepole around the eagle, rooted on
  // the covers the survey photograph shows. The crust beside the vents stays bare.
  function patchNoise(x,z){
    const i=Math.floor(x),j=Math.floor(z),u=x-i,v=z-j,a=u*u*(3-2*u),b=v*v*(3-2*v);
    const at=(p,q)=>positionSeed(p*7.31+.5,q*3.77+.25);
    return lerp(lerp(at(i,j),at(i+1,j),a),lerp(at(i,j+1),at(i+1,j+1),a),b);
  }

  function growFloorCover(T, scene, ground, sun, haze, photos, blocked, small) {
    const reach=small?42:78, block=16, step=1.35;
    const farReach=small?150:280, farBlock=48, farStep=2.4;
    const clock={value:0};
    function blades(){
      const p=[],n=[],shade=[];
      for(let i=0;i<28;i++){
        const a=i*2.399,r=.34*Math.sqrt((i+.5)/28),lean=.22+.5*((i*.618)%1),h=.55+.45*((i*.414)%1);
        const x=Math.cos(a)*r,z=Math.sin(a)*r,dx=Math.cos(a),dz=Math.sin(a),w=.046;
        const tip=[x+dx*lean*h,h,z+dz*lean*h];
        p.push(x-dz*w,0,z+dx*w, x+dz*w,0,z-dx*w, ...tip);
        for(let k=0;k<3;k++){n.push(dx*.45,.89,dz*.45);shade.push(k===2?1.28:.55);}
      }
      return [p,n,shade];
    }
    function sage(){
      // A woody core inside a loose shell of leaf sprays, so no ground shows through.
      const p=[],n=[],shade=[],core=new T.IcosahedronGeometry(1,0),q=core.attributes.position.array;
      for(let i=0;i<q.length;i+=3){
        const x=q[i]*.44,y=q[i+1]*.36+.34,z=q[i+2]*.44;
        p.push(x,y,z);n.push(q[i]*.6,.8,q[i+2]*.6);shade.push(.50+.22*y);
      }
      core.dispose();
      for(let i=0;i<130;i++){
        const a=i*2.399+1.7*Math.sin(i*5.3),y=.06+.90*((i*.7548776)%1);
        const r=.62*Math.sqrt(Math.max(.06,1-(y-.36)*(y-.36)*2.2))*(.60+.52*((i*.5698403)%1));
        const x=Math.cos(a)*r,z=Math.sin(a)*r,s=.10+.08*((i*.618034)%1),lean=(i*.414214)%1-.5;
        const nx=Math.cos(a)*.7,nz=Math.sin(a)*.7,ny=.3+y,l=Math.hypot(nx,ny,nz);
        p.push(x-s*Math.sin(a),y-.4*s+lean*s,z+s*Math.cos(a), x+s*Math.sin(a),y-.4*s-lean*s,z-s*Math.cos(a), x+nx*s,y+s,z+nz*s);
        for(let k=0;k<3;k++){n.push(nx/l,ny/l,nz/l);shade.push(.66+.46*y+(k===2?.14:0));}
      }
      return [p,n,shade];
    }
    function stone(){
      const g=new T.IcosahedronGeometry(1,0),p=[],n=[],shade=[];
      const q=g.attributes.position.array;
      for(let i=0;i<q.length;i+=9){
        const face=[0,3,6].map(k=>{
          const x=q[i+k],y=q[i+k+1],z=q[i+k+2],j=1+.36*Math.sin(x*5.1+y*7.7+z*3.3);
          return [x*j,y*j*.55+.18,z*j*.8];
        });
        const [a,b,c]=face,u=b.map((v,k)=>v-a[k]),w=c.map((v,k)=>v-a[k]);
        const m=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],l=Math.hypot(...m)||1;
        for(const v of face){p.push(...v);n.push(m[0]/l,m[1]/l,m[2]/l);shade.push(.95+.12*Math.sin(i*1.7));}
      }
      g.dispose();
      return [p,n,shade];
    }
    function log(){
      // One metre long along x, one metre thick. Instances stretch it.
      const p=[],n=[],shade=[],sides=7;
      for(let i=0;i<sides;i++){
        const a=i/sides*6.2831853,b=(i+1)/sides*6.2831853;
        const A=[Math.cos(a)*.5,Math.sin(a)*.5],B=[Math.cos(b)*.5,Math.sin(b)*.5];
        const quad=[[-.5,A],[.5,A],[.5,B],[-.5,A],[.5,B],[-.5,B]];
        for(const [x,c] of quad){
          const taper=x>0?.62:1;
          p.push(x,c[0]*taper+.3,c[1]*taper);n.push(0,c[0]*2,c[1]*2);shade.push(.86+.3*((i*.618)%1));
        }
      }
      return [p,n,shade];
    }
    function clump(){
      // Several tufts read as one from far off.
      const p=[],n=[],shade=[];
      for(let i=0;i<16;i++){
        const a=i*2.399,r=.62*Math.sqrt((i+.3)/16),h=.45+.55*((i*.414)%1),w=.105,dx=Math.cos(a),dz=Math.sin(a);
        const x=dx*r,z=dz*r;
        p.push(x-dz*w,0,z+dx*w, x+dz*w,0,z-dx*w, x+dx*.24*h,h,z+dz*.24*h);
        for(let k=0;k<3;k++){n.push(dx*.45,.89,dz*.45);shade.push(k===2?.98:.66);}
      }
      return [p,n,shade];
    }
    const vertex=`
      attribute float shade;attribute vec4 root,form,tint;
      uniform float clock,fallen;uniform vec4 fade;
      varying vec3 face,pigment,at;
      void main(){
        float away=distance(cameraPosition.xz,root.xz);
        float grow=smoothstep(fade.x,fade.y,away)*(1.-smoothstep(fade.z,fade.w,away));
        vec3 scale=fallen>.5?vec3(form.z,form.w,form.w):vec3(form.z,form.w,form.z);
        vec3 q=position*scale*root.w*grow;
        vec3 m=normalize(normal/max(vec3(.001),scale));
        vec2 turn=form.xy;
        vec3 w=vec3(turn.x*q.x-turn.y*q.z,q.y,turn.y*q.x+turn.x*q.z);
        // Wind moves only the free tips of the tufts.
        w.xz+=vec2(.05,.03)*tint.w*position.y*position.y*root.w*sin(clock*1.9+dot(root.xz,vec2(.31,.17)));
        face=vec3(turn.x*m.x-turn.y*m.z,m.y,turn.y*m.x+turn.x*m.z);
        at=root.xyz+w;
        pigment=tint.rgb*shade;
        gl_Position=projectionMatrix*viewMatrix*vec4(at,1.);
      }`;
    const fragment=`
      uniform vec3 sun,haze;
      varying vec3 face,pigment,at;
      void main(){
        vec3 m=normalize(face);
        if(!gl_FrontFacing)m=-m;
        m.y=abs(m.y);
        float direct=max(0.,dot(m,sun))+.16*max(0.,dot(-m,sun));
        vec3 light=vec3(.66,.67,.74)*(.62+.38*m.y)+vec3(1.28,.96,.60)*direct;
        float d=distance(cameraPosition,at);
        gl_FragColor=vec4(mix(pigment*light,haze,1.-exp(-d*.000069)),1.);
        #include <colorspace_fragment>
      }`;
    const close=[-2,-1,reach*.72,reach],distant=[reach*.72,reach,farReach*.78,farReach];
    const [upright,prone,remote]=[[0,close],[1,close],[0,distant]].map(([fallen,span])=>new T.ShaderMaterial({
      uniforms:{clock,fallen:{value:fallen},fade:{value:new T.Vector4(...span)},sun:{value:sun},haze:{value:haze}},
      vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide}));
    for(const m of [upright,prone])window.aerieLens?.material(m,.8,1.6);
    const group=new T.Group();group.name='Yellowstone · ground plants and stones';scene.add(group);
    const kinds=[[blades(),small?2600:7600],[sage(),small?260:900],[stone(),small?600:1800],[log(),small?60:160],[clump(),small?2600:11000]].map(([[p,n,shade],limit],kind)=>{
      const g=new T.InstancedBufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(p,3));
      g.setAttribute('normal',new T.Float32BufferAttribute(n,3));
      g.setAttribute('shade',new T.Float32BufferAttribute(shade,1));
      const data=['root','form','tint'].map(name=>{
        const a=new T.InstancedBufferAttribute(new Float32Array(limit*4),4).setUsage(T.DynamicDrawUsage);
        g.setAttribute(name,a);return a;
      });
      g.instanceCount=0;
      const mesh=new T.Mesh(g,kind===3?prone:kind===4?remote:upright);mesh.frustumCulled=false;group.add(mesh);
      return {g,data,limit};
    });
    // Long soft shadows under the late sun, laid on the slope beside each root.
    const flat=Math.max(.05,Math.hypot(sun.x,sun.z)),away=[-sun.x/flat,-sun.z/flat];
    const stretch=Math.min(3.6,flat/Math.max(.05,sun.y));
    const shadowGeometry=new T.InstancedBufferGeometry(),plane=new T.PlaneGeometry(2,2);
    shadowGeometry.setIndex(plane.index);shadowGeometry.setAttribute('position',plane.attributes.position);
    const shadowLimit=small?2400:6000;
    const cast=['root','size'].map(name=>{
      const a=new T.InstancedBufferAttribute(new Float32Array(shadowLimit*4),4).setUsage(T.DynamicDrawUsage);
      shadowGeometry.setAttribute(name,a);return a;
    });
    shadowGeometry.instanceCount=0;
    const shadowMesh=new T.Mesh(shadowGeometry,new T.ShaderMaterial({transparent:true,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,
      uniforms:{away:{value:new T.Vector2(...away)}},
      vertexShader:`
        attribute vec4 root,size;uniform vec2 away;
        varying vec2 card;varying float strength;
        void main(){
          // size: half width, length, slope east, slope south
          card=position.xy;
          vec2 across=vec2(-away.y,away.x);
          vec2 offset=away*(position.x*.5+.42)*size.y+across*position.y*size.x;
          vec3 w=root.xyz+vec3(offset.x,dot(offset,size.zw)+.025,offset.y);
          strength=root.w*(1.-smoothstep(${(reach*.55).toFixed(1)},${(reach*.9).toFixed(1)},distance(cameraPosition.xz,root.xz)));
          gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
        }`,
      fragmentShader:`
        varying vec2 card;varying float strength;
        void main(){
          float body=(1.-smoothstep(.25,1.,abs(card.y)))*(1.-smoothstep(.45,1.,abs(card.x)));
          gl_FragColor=vec4(.010,.016,.032,body*strength);
        }`}));
    shadowMesh.frustumCulled=false;shadowMesh.renderOrder=1;group.add(shadowMesh);

    const pixels=new Map();let unreadable=false,starved=false,held=0;
    // The colour under a root; undefined while its photograph is still on the way.
    function cover(x,z){
      for(const photo of photos){
        const u=(x-photo.x)/photo.size,v=(z-photo.z)/photo.size;
        if(u<0||u>=1||v<0||v>=1)continue;
        let entry=pixels.get(photo);
        if(!entry){
          const image=photo.texture.image;
          if(unreadable)return null;
          if(!image?.width||image.complete===false)return undefined;
          try{
            const canvas=document.createElement('canvas'),size=Math.min(1000,image.width);
            canvas.width=canvas.height=size;
            const context=canvas.getContext('2d',{willReadFrequently:true});
            context.drawImage(image,0,0,size,size);
            entry={size,data:context.getImageData(0,0,size,size).data};pixels.set(photo,entry);
          }catch(error){unreadable=true;console.warn('Yellowstone ground plants need a readable survey photograph.',error);return null;}
        }
        const i=4*(Math.floor(v*entry.size)*entry.size+Math.floor(u*entry.size));
        return [0,1,2].map(k=>Math.pow(entry.data[i+k]/255,2.2));
      }
      return null;
    }
    const blocks=new Map(),farBlocks=new Map();
    // Straw, sage grey and olive, all dulled by late summer.
    const hues=[[.160,.168,.138],[.255,.218,.128],[.108,.124,.056]];
    // What the ground offers a plant: soil in the photograph, damper where it
    // shows green, and little near the bare crust of hot ground.
    function site(x,z){
      const rgb=cover(x,z);
      if(!rgb){starved||=rgb===undefined;return null;}
      const [r,g,b]=rgb,lum=.25*r+.6*g+.15*b,high=Math.max(r,g,b),sat=(high-Math.min(r,g,b))/Math.max(.001,high);
      const green=(g-Math.max(r,b*1.15))/Math.max(.02,lum);
      const sinter=smooth(.23,.44,lum)*(1-smooth(-.02,.13,green));
      const forest=(1-smooth(.055,.14,lum))*(1-sinter);
      const paved=(1-smooth(.13,.24,sat))*(1-sinter)*(1-forest);
      const meadow=Math.max(0,1-sinter-forest-paved);
      let hot=0;
      for(const [dx,dz] of [[11,4],[-9,8],[-5,-11],[8,-9]]){
        const q=cover(x+dx,z+dz);
        if(q&&.25*q[0]+.6*q[1]+.15*q[2]>.50)hot+=.25;
      }
      // Patches of every size, with no lattice to them.
      const u=x*.8+z*.6,v=z*.8-x*.6;
      const thick=smooth(.34,.70,.6*patchNoise(u/17,v/17)+.4*patchNoise(v/4.3+19,u/4.3));
      const fertile=smooth(.02,.46,meadow)*(.55+.6*smooth(-.06,.10,green));
      // Single plants stray well beyond the patches.
      const chance=clamp(fertile*(.34+.95*thick)*(1-.55*hot)+.085*(1-hot)*(1-.6*sinter)+.016,0,.95);
      return {rgb,lum,green,sinter,forest,paved,meadow,hot,thick,fertile,chance};
    }
    function leafColour(x,z,tone,rgb,sage){
      const h=patchNoise(x/19+7,z/19)+(tone-.5)*.7;
      const hue=hues[sage?0:h<.24?0:h<.76?1:2],shade=.74+.52*positionSeed(x,z);
      return hue.map((v,k)=>lerp(v,rgb[k]*1.1,.22)*shade);
    }
    function*plantFar(bx,bz){
      const items=[[],[],[],[],[]];
      let done=0;
      let state=(Math.imul(bx,19349663)^Math.imul(bz,83492791))>>>0;
      const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
      for(let j=0;j*farStep<farBlock;j++)for(let i=0;i*farStep<farBlock;i++){
        if(++done%100===0)yield;
        const x=bx*farBlock+(i+1.4*rand()-.2)*farStep,z=bz*farBlock+(j+1.4*rand()-.2)*farStep;
        const pick=rand(),size=rand(),angle=rand()*6.2831853,tone=rand();
        const at=site(x,z);
        if(!at||(at.paved>.5&&at.lum<.13)||pick>at.chance||blocked(x,z))continue;
        const h=(.20+.66*size*size)*(.65+.7*at.thick),wide=.8+1.0*positionSeed(z,x);
        items[4].push({root:[x,ground(x,z)-.05,z,h],form:[Math.cos(angle),Math.sin(angle),wide,1],
          tint:[...leafColour(x,z,tone,at.rgb,false).map(v=>v*.94),0]});
      }
      return {items,shadows:[]};
    }
    function plant(bx,bz){
      const items=[[],[],[],[],[]],shadows=[];
      let state=(Math.imul(bx,73856093)^Math.imul(bz,19349663))>>>0;
      const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
      for(let j=0;j*step<block;j++)for(let i=0;i*step<block;i++){
        const x=bx*block+(i+1.4*rand()-.2)*step,z=bz*block+(j+1.4*rand()-.2)*step;
        const pick=rand(),size=rand(),angle=rand()*6.2831853,tone=rand();
        const at=site(x,z);
        if(!at)continue;
        const {rgb,sinter,forest,paved,meadow,thick,fertile,hot,chance}=at;
        if((paved>.5&&at.lum<.13)||blocked(x,z))continue;
        const shrub=fertile*(.085-.04*thick)+.008*(1-hot)*(1-sinter)+.03*forest;
        let kind=-1;
        if(pick<chance)kind=0;
        else if(pick<chance+shrub)kind=1;
        else if(pick>1-(.020+.045*(1-thick))*sinter-.022*meadow-.02*forest)kind=2;
        else if(pick>.93&&pick<.93+.008*forest)kind=3;
        else if(forest>.5&&pick<.22)kind=0;
        if(kind<0)continue;
        const y=ground(x,z),sx=(ground(x+.7,z)-ground(x-.7,z))/1.4,sz=(ground(x,z+.7)-ground(x,z-.7))/1.4;
        if(Math.hypot(sx,sz)>.8)continue;
        const c=Math.cos(angle),q=Math.sin(angle);
        let root,wide=1,tall=1,colour,sway=0,shadow=null;
        if(kind===0){
          const h=(.10+.46*size*size)*(.7+.6*thick)*(forest>.5?.6:1);
          colour=leafColour(x,z,tone,rgb,false);
          root=[x,y-.02,z,h];wide=1.6;sway=1;shadow=[h*.62,h*stretch*.75,.34];
        }else if(kind===1){
          const h=.22+.70*size*size;
          colour=tone<.8?leafColour(x,z,tone,rgb,true):[.21,.17,.085];
          root=[x,y-.03,z,h];wide=1.05;shadow=[h*.66,h*stretch,.46];
        }else if(kind===2){
          const h=.035+.13*size*size*size+(tone>.985?.22:0);
          colour=sinter>.5?[.44+.1*tone,.42+.1*tone,.38+.09*tone]:[.15+.11*tone,.135+.1*tone,.115+.085*tone];
          root=[x,y-.01,z,h];shadow=[h*.8,h*stretch*.8,.42];
        }else{
          const length=2.6+6.2*size,thickness=.16+.2*tone;
          colour=[.13+.07*tone,.115+.06*tone,.095+.05*tone];
          const ex=c*length*.5,ez=q*length*.5,rise=(ground(x+ex,z+ez)-ground(x-ex,z-ez))/length;
          if(Math.abs(rise)>.12)continue;
          root=[x,y-.04,z,1];
          items[3].push({root,form:[c,q,length,thickness],tint:[...colour,0]});
          for(let k=-2;k<=2;k++){
            const along=k*length*.19;
            shadows.push([x+c*along,y+rise*along,z+q*along,.46,thickness*.9,thickness*stretch,sx,sz]);
          }
          continue;
        }
        items[kind].push({root,form:[c,q,wide,tall],tint:[...colour,sway]});
        // Grass grows in bunches, so smaller shoots crowd beside most tufts.
        if(kind===0)for(let k=0,more=Math.floor(3*positionSeed(z,x));k<more;k++){
          const turn=angle+2.4*(k+1),off=.18+.55*positionSeed(x+k,z-k),grow=.45+.4*positionSeed(x-k,z+k);
          items[0].push({root:[x+Math.cos(turn)*off,y-.03,z+Math.sin(turn)*off,root[3]*grow],
            form:[Math.cos(turn),Math.sin(turn),wide,tall],tint:[...colour.map(n=>n*(.86+.1*k)),sway]});
        }
        if(shadow&&shadow[0]>.05)shadows.push([x,y,z,shadow[2],shadow[0],shadow[1],sx,sz]);
      }
      return {items,shadows};
    }
    function fill(){
      const near=[...blocks.values()].sort((a,b)=>a.far-b.far);
      kinds.forEach(({g,data,limit},kind)=>{
        if(kind===4)return;
        let n=0;
        for(const tile of near)for(const item of tile.items[kind]){
          if(n>=limit)break;
          data[0].array.set(item.root,4*n);data[1].array.set(item.form,4*n);
          data[2].array.set(item.tint,4*n);n++;
        }
        g.instanceCount=n;for(const a of data)a.needsUpdate=true;
      });
      let n=0;
      for(const tile of near)for(const item of tile.shadows){
        if(n>=shadowLimit)break;
        cast[0].array.set(item.slice(0,4),4*n);cast[1].array.set(item.slice(4),4*n);n++;
      }
      shadowGeometry.instanceCount=n;for(const a of cast)a.needsUpdate=true;
    }
    function fillFar(){
      const {g,data,limit}=kinds[4];
      let n=0;
      for(const tile of [...farBlocks.values()].sort((a,b)=>a.far-b.far))for(const item of tile.items[4]){
        if(n>=limit)break;
        data[0].array.set(item.root,4*n);data[1].array.set(item.form,4*n);data[2].array.set(item.tint,4*n);n++;
      }
      g.instanceCount=n;for(const a of data)a.needsUpdate=true;
    }
    function spread(player,jumped){
      let changed=false,budget=jumped?1e4:1;
      if(jumped)growing=null;
      // Run the block in hand a slice further; all of it after a jump.
      const advance=all=>{
        let step=growing.job.next();
        while(all&&!step.done)step=growing.job.next();
        if(!step.done)return;
        const {key,bx,bz,far}=growing;
        farBlocks.set(key,{bx,bz,far,...step.value});growing=null;changed=true;
      };
      if(growing){advance(false);budget=0;}
      const span=Math.ceil((farReach+farBlock)/farBlock),cx=Math.floor(player.x/farBlock),cz=Math.floor(player.z/farBlock);
      const away=(bx,bz)=>Math.hypot((bx+.5)*farBlock-player.x,(bz+.5)*farBlock-player.z);
      for(const [key,tile] of farBlocks){
        tile.far=away(tile.bx,tile.bz);
        if(tile.far>farReach+farBlock*1.5){farBlocks.delete(key);changed=true;}
      }
      for(let ring=0;ring<=span&&budget>0;ring++)for(let j=-ring;j<=ring&&budget>0;j++)for(let i=-ring;i<=ring&&budget>0;i++){
        if(Math.max(Math.abs(i),Math.abs(j))!==ring)continue;
        const bx=cx+i,bz=cz+j,key=bx+':'+bz,far=away(bx,bz);
        if(far>farReach+farBlock*.8||farBlocks.has(key))continue;
        growing={key,bx,bz,far,job:plantFar(bx,bz)};advance(jumped);budget--;
      }
      if(changed)fillFar();
    }
    let last=null,growing=null;
    return (player,t)=>{
      clock.value=t;
      group.visible=player.y-ground(player.x,player.z)<130;
      if(!group.visible){last=null;return;}
      // Replant once a late photograph arrives.
      if(starved&&++held>20&&cover(player.x,player.z)!==undefined){starved=false;held=0;blocks.clear();farBlocks.clear();growing=null;last=null;}
      const jumped=!last||Math.hypot(player.x-last.x,player.z-last.z)>35;
      last={x:player.x,z:player.z};
      let changed=false,budget=jumped?1e4:2;
      const span=Math.ceil((reach+block)/block),cx=Math.floor(player.x/block),cz=Math.floor(player.z/block);
      for(const [key,tile] of blocks){
        tile.far=Math.hypot((tile.bx+.5)*block-player.x,(tile.bz+.5)*block-player.z);
        if(tile.far>reach+block*1.5){blocks.delete(key);changed=true;}
      }
      for(let ring=0;ring<=span&&budget>0;ring++)for(let j=-ring;j<=ring&&budget>0;j++)for(let i=-ring;i<=ring&&budget>0;i++){
        if(Math.max(Math.abs(i),Math.abs(j))!==ring)continue;
        const bx=cx+i,bz=cz+j,key=bx+':'+bz,far=Math.hypot((bx+.5)*block-player.x,(bz+.5)*block-player.z);
        if(far>reach+block*.8||blocks.has(key))continue;
        blocks.set(key,{bx,bz,far,...plant(bx,bz)});budget--;changed=true;
      }
      if(changed)fill();
      spread(player,jumped);
    };
  }

  function launchAt(elevation, [x,z], [tx,tz], lift, down, glance = 0) {
    return {x,z,y:elevation(x,z)+lift,yaw:Math.atan2(x-tx,z-tz),lookDown:down,glance};
  }

  window.makeYellowstone = async function makeYellowstone(T, scene, departure='faithful') {
    const [meta,crowns,vegetation] = await Promise.all([
      data('terrain.json','json'),data('crowns.bin','arrayBuffer').catch(()=>null),data('landfire-cover.bin','arrayBuffer').catch(()=>null)
    ]);
    const habitat=mappedHabitat(vegetation);
    if(habitat.source){
      scene.userData.geodata??={};
      scene.userData.geodata.landCover=habitat;
    }
    // Old Faithful erupts from the summit of its lidar mound, where the vent of
    // the park's scan lands. The published point is 14 m down the west flank.
    meta.vent=[meta.landmarks.faithful[0]+14.14,meta.landmarks.faithful[1]+1.70];
    const heights=await loadElevations(meta);
    const nativeElevation=elevationReader(meta,heights);
    const ground=scene.userData.flightGround;
    const elevation=ground?(x,z)=>ground.height(x,z,nativeElevation(x,z)):nativeElevation;
    const fog=new T.Color(0xaab9c2);
    const sun=new T.Vector3(-.931,.183,-.315).normalize();
    const sunLight=new T.DirectionalLight(0xffd7a4,2.26);
    sunLight.position.copy(sun).multiplyScalar(1500);
    scene.add(sunLight,new T.HemisphereLight(0xe1edff,0x846f51,1.30));
    scene.fog=new T.FogExp2(fog,.000061);
    const loader=new T.TextureLoader();
    const isTouch=window.matchMedia('(pointer: coarse)').matches;
    function texture(name,local=true){
      const map=loader.load(local?path(name):name);
      map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
      return map;
    }
    const skyTexture=configureSky(T,scene,loader,sun);
    const rock=texture('atlas-jointed-rock.webp',false), soil=texture('field-ground-scans.webp',false);
    const river=window.makeYellowstoneWater(T,scene,meta,elevation,sun,fog,skyTexture,soil);
    const sinter=texture('geyser-sinter.webp');
    const fairyStone=texture('fairy-rhyolite.webp');
    for(const t of [rock,soil,sinter,fairyStone])t.wrapS=t.wrapT=T.RepeatWrapping;
    // The compact registered imagery establishes the entire watershed. Start
    // with the departure's best photo and stream the rest along the flight.
    const launchAnchors={faithful:meta.landmarks.faithful,river:[-832,-471],biscuit:meta.landmarks.sapphire,
      midway:meta.landmarks.prismatic,steam:meta.landmarks.prismatic,lone:meta.landmarks['Lone Star Geyser'],
      fairy:fairyApproach,game:[-2390,-3240],grand:[-2250,-6200],lookout:[-1450,-6860],wildlife:[-748,-443]};
    const [anchorX,anchorZ]=launchAnchors[departure]||meta.landmarks.faithful;
    const contains=(x,z,size)=>anchorX>=x&&anchorX<x+size&&anchorZ>=z&&anchorZ<z+size;
    const streaming=new T.TextureLoader(new T.LoadingManager());
    const queue=[];
    let pendingPhotos=0,photoClock=0,nextPhoto=0;
    function surfacePhoto(name,x,z,size){
      const eager=!isTouch&&contains(x,z,size);
      const image=texture((eager?'':'touch/')+name+'.webp');
      if(isTouch||eager)return {image};
      const upgrade={name,x,z,size,image,mix:{value:0},texture:{value:image},status:'low',retry:0};
      queue.push(upgrade);
      return {image,upgrade};
    }
    function focusPhotos(dt,player){
      if(!queue.length)return;
      photoClock+=dt;
      function distance(p){
        return Math.hypot(Math.max(0,p.x-player.x,player.x-p.x-p.size),Math.max(0,p.z-player.z,player.z-p.z-p.size));
      }
      for(const p of queue){
        if(p.status!=='high')continue;
        const goal=1-smooth(p.size*.40,p.size*.69,distance(p));
        p.mix.value+=(goal-p.mix.value)*Math.min(1,Math.max(0,dt)*2.55);
        if(goal===0&&p.mix.value<.003){
          p.texture.value.dispose();p.texture.value=p.image;p.mix.value=0;p.status='low';
        }
      }
      if(photoClock<nextPhoto||pendingPhotos>=2)return;
      nextPhoto=photoClock+.38;
      const available=queue.filter(p=>p.status==='low'&&p.retry<=photoClock&&distance(p)<p.size*.36);
      available.sort((a,b)=>distance(a)-distance(b)||a.size-b.size);
      for(const p of available.slice(0,2-pendingPhotos)){
        pendingPhotos++;p.status='loading';
        streaming.load(path(p.name+'.webp'),fine=>{
          pendingPhotos--;p.status='high';fine.colorSpace=T.SRGBColorSpace;fine.anisotropy=8;p.texture.value=fine;
        },undefined,()=>{pendingPhotos--;p.status='low';p.retry=photoClock+28;});
      }
    }
    const details=meta.details.map(([key,x,z])=>({x,z,photo:surfacePhoto(key,x,z,1000)}));
    // Preserve the distinctive submerged colors and mineral bands around the pools.
    const poolBounds=Object.entries({prismatic:84,excelsior:66,runoff:16,morning:20,sapphire:27,'black-sand':23,fountain:19})
      .map(([name,radius])=>[...meta.landmarks[name],radius]);
    const focus=[...['faithful','prismatic','sapphire','morning','excelsior','Lone Star Geyser','Kepler Cascades']
      .map(name=>meta.landmarks[name]).filter(Boolean),[-3690,-7182],[-693,-441],[-1110,-1720],[-2415,-3020]];
    const tilePhotos=[],drawn=[];
    // Erupting and flowing vents, with the reach of their runoff in metres.
    const vents=Object.entries({faithful:95,'Castle Geyser':70,'Grand Geyser':75,'Giant Geyser':60,
      'Beehive Geyser':50,'Sawmill Geyser':40,'Anemone Geyser':28,'Riverside Geyser':40,'White Dome Geyser':55,
      'Great Fountain Geyser':70,'Cliff Geyser':45,'Lone Star Geyser':40,morning:34,sapphire:48,'black-sand':42,fountain:36})
      .flatMap(([key,r])=>meta.landmarks[key]?[[...(key==='faithful'?meta.vent:meta.landmarks[key]),r]]:[]);
    let moundTile=null;
    for(const [x,z,step] of meta.tiles){
      const targets=details.filter(d=>d.x<x+SPAN&&d.x+1000>x&&d.z<z+SPAN&&d.z+1000>z);
      const stone=x===-4000&&z===-8000?fairyStone:null;
      const tilePhoto=surfacePhoto(x+'_'+z,x,z,SPAN);
      tilePhotos.push({x,z,size:SPAN,texture:tilePhoto.image});
      const mat=terrainMaterial(T,tilePhoto,targets,rock,soil,sinter,[x,z,SPAN,0],sun,fog,poolBounds,stone,vents);
      if(meta.vent[0]>=x&&meta.vent[0]<x+SPAN&&meta.vent[1]>=z&&meta.vent[1]<z+SPAN)
        moundTile={photo:{image:tilePhoto.image},targets:targets.filter(d=>meta.vent[0]>=d.x&&meta.vent[0]<d.x+1000&&meta.vent[1]>=d.z&&meta.vent[1]<d.z+1000),rect:[x,z,SPAN,0]};
      // Split the route tiles for visibility while using the same ortho and sample grid.
      const chunks=step===8?4:2;
      const size=SPAN/chunks;
      const grid=Array.from({length:chunks*chunks},(_,i)=>{
        const west=x+(i%chunks)*size,north=z+Math.floor(i/chunks)*size;
        const close=targets.some(d=>d.x<west+size&&d.x+1000>west&&d.z<north+size&&d.z+1000>north);
        const fine=step===8&&close&&focus.some(([u,v])=>u>=west&&u<west+size&&v>=north&&v<north+size);
        const cells=fine?(isTouch?80:160):step===8&&!isTouch&&close?80:40;
        return {west,north,cells,close};
      });
      for(const [n,p] of grid.entries()){
        const {west,north,cells,close}=p;
        const seam=index=>size/Math.min(cells,grid[index].cells);
        const seams=[n%chunks===0?25:seam(n-1),n%chunks===chunks-1?25:seam(n+1),
          n<chunks?25:seam(n-chunks),n>=grid.length-chunks?25:seam(n+chunks)];
        const mesh=terrainPatch(T,river.terrainAt,west,north,size,cells,mat,close?'geyser terrace':'Firehole relief',seams);
        ground?.refine(T,mesh.geometry,river.terrainAt,cells,cells);
        const at=mesh.geometry.attributes.position,wood=new Float32Array(at.count);
        for(let i=0;i<at.count;i++)wood[i]=smooth(.10,.30,standCover(habitat,at.getX(i),at.getZ(i)));
        mesh.geometry.setAttribute('ystgWood',new T.BufferAttribute(wood,1));
        scene.add(mesh);
        drawn.push({west,north,size,geometry:mesh.geometry});
      }
    }
    const locate=(key,backup)=>meta.landmarks[key]||backup;
    const mid=locate('prismatic',[-1142,-7204]), faithful=locate('faithful',[-329,-31]);
    const castle=locate('Castle Geyser',[-1008,-421]), hill=locate('Beehive Geyser',[-374,-294]);
    const lone=locate('Lone Star Geyser',[2503,3750]);
    const poolKeys=['prismatic','excelsior','morning','sapphire','black-sand','fountain','runoff'];
    const poolMarks=poolKeys.map(key=>[key,...meta.landmarks[key]]);
    const dry=(x,z) => Math.hypot(x-faithful[0],z-faithful[1])<155 || Math.hypot(x-hill[0],z-hill[1])<97 || poolMarks.some(([key,a,b])=>Math.hypot(x-a,z-b)<(key==='prismatic'?125:key==='excelsior'?55:20));
    // Metres from the NW corner of the 1 km Midway orthophoto. A
    // site-specific outline avoids classifying wet mineral crust as reeds.
    const sinterEdge=[
      [283,0],[452,0],[494,150],[524,0],[557,0],[574,113],[613,6],
      [646,0],[702,96],[672,154],[730,119],[780,183],[757,263],[813,204],
      [906,324],[991,465],[1000,530],[1000,844],[926,859],[830,750],[739,657],
      [639,583],[439,493],[370,422],[283,293],[252,243],[261,120]
    ];
    function midwayCover(x,z){
      const u=x+1720,v=z+7600;
      if(u<215||v< -32||u>1032||v>896)return 1;
      let inside=false,d2=32*32;
      for(let i=0,j=sinterEdge.length-1;i<sinterEdge.length;j=i++){
        const [a,b]=sinterEdge[j],[c,d]=sinterEdge[i],dx=c-a,dz=d-b;
        if((b>v)!==(d>v)&&u<a+dx*(v-b)/dz)inside=!inside;
        const t=Math.max(0,Math.min(1,((u-a)*dx+(v-b)*dz)/(dx*dx+dz*dz)));
        d2=Math.min(d2,(u-a-t*dx)**2+(v-b-t*dz)**2);
      }
      return smooth(-18,16,(inside?-1:1)*Math.sqrt(d2));
    }
    const features=await window.makeYellowstoneFeatures(T,scene,meta,elevation,river,sun,fog,loader);
    if(features.mound&&moundTile){
      const {mesh,map}=features.mound;
      mesh.material.dispose();
      mesh.material=terrainMaterial(T,moundTile.photo,moundTile.targets,rock,soil,sinter,moundTile.rect,sun,fog,poolBounds,null,vents,map);
      mesh.geometry.setAttribute('ystgWood',new T.BufferAttribute(new Float32Array(mesh.geometry.attributes.position.count),1));
    }
    const forest=growForest(T,scene,crowns,elevation,sun,river,dry,habitat,features.clearance,[[...faithful,1750],[...mid,1300]]);
    const fallsClock={value:0};
    const waterfalls=window.makeWaterfallSystem(T,scene,{
      ground:elevation,clock:fallsClock,sun,sky:skyTexture,
      texture:(file,repeat)=>{const t=texture(file,false);if(repeat)t.wrapS=t.wrapT=T.RepeatWrapping;return t;}
    });
    waterfalls.chute('Fairy Falls',[
      [-3697,-7110],[-3693,-7138],[-3686,-7158],[-3685,-7166],
      [-3689,-7189],[-3692,-7204],[-3688,-7218],[-3673,-7240]
    ],2.7,{foamRunout:15,pool:false,freeDrop:{
      lipZ:-7164.6,toeZ:-7191.7,lipWidth:2.55,footWidth:3.6,cloudWidth:6,wallClearance:6.5,make:window.makeWaterfallPlunge
    }});
    waterfalls.chute('Kepler Cascades',[
      [1475,1676],[1462,1652],[1451,1617],[1435,1607],[1419,1597],
      [1408,1584],[1399,1574],[1392,1559],[1388,1530],[1385,1518]
    ],7.4,{foamRunout:28});
    const landmarks=names.flatMap(([name,key,description])=>{
      const point=meta.landmarks[key];
      if(!point)return [];
      const [x,z]=key==='fairy'?[-3689,-7189]:point;
      const place={name,x,z,y:elevation(x,z),description};
      if(key==='fairy')place.approach=fairyApproach;
      return [place];
    });
    const spawn=launchAt(elevation,[faithful[0]+74,faithful[1]+111],[faithful[0]-40,faithful[1]-73],29,10);
    const steamTarget=[mid[0]+24,mid[1]-17];
    const steamStart=[steamTarget[0]+sun.x*154,steamTarget[1]+sun.z*154];
    const steamSight=elevation(...steamTarget)+13;
    const steamY=Math.max(elevation(...steamStart)+22,steamSight+sun.y*154);
    const steam=launchAt(elevation,steamStart,steamTarget,steamY-elevation(...steamStart),
      Math.atan2(steamY-steamSight,154)*180/Math.PI);
    const launches={
      faithful:spawn,
      river:launchAt((x,z)=>river.at(x,z)??elevation(x,z),[-832,-471],[-952,-487],13,11),
      biscuit:launchAt(elevation,[meta.landmarks.sapphire[0]+84,meta.landmarks.sapphire[1]+137],meta.landmarks.sapphire,24,9),
      midway:launchAt(elevation,[mid[0]+124,mid[1]+205],mid,67,19),
      lone:launchAt(elevation,[lone[0]-93,lone[1]+75],lone,21,12),
      fairy: launchAt(elevation,fairyApproach.slice(0,2),fairyApproach.slice(2,4),fairyApproach[4],fairyApproach[6],fairyApproach[5]),
      steam,
      wildlife:launchAt(elevation,[hill[0]+187,hill[1]-178],castle,20,10)
    };
    const surfaceElevation=features.castleSurface?.elevation??river.terrainAt;
    const height=(x,z)=>Math.max(surfaceElevation(x,z),river.at(x,z)??-Infinity);
    const orthos=[...details.map(d=>({x:d.x,z:d.z,size:1000,texture:d.photo.image})),...tilePhotos];
    const floorCover=growFloorCover(T,scene,drawnSurface(drawn,river.terrainAt),sun,fog,orthos,(x,z)=>Number.isFinite(river.at(x,z))||
      river.pools.some(p=>Math.hypot(x-p.x,z-p.z)<p.limit*1.6)||features.managed(x,z)||features.clearance(x,z)>elevation(x,z)+.2,isTouch);
    const world={
      region:'yellowstone',altitudeOffset:DATUM,waterfalls,
      bounds:{minX:-5400,maxX:5450,minZ:-11350,maxZ:5730},
      spawn,launches,landmarks,height,elevation:surfaceElevation,castleSurface:features.castleSurface,
      clearance:(x,z)=>Math.max(height(x,z),features.clearance(x,z)),riverSurfaceAt:river.at,channelWater:river.at,
      trees:forest.trees,treeGrid:forest.treeGrid,skyTexture,skyTurn:.565,sunDirection:sun,forestLightSpan:16000,
      atmosphericOptics:{phenomenon:'Steam glory at Grand Prismatic Spring',setEnabled:features.setGlory},
      groundCover(x,z){
        if(dry(x,z)||midwayCover(x,z)<.5||Number.isFinite(river.at(x,z))||features.managed(x,z))return -.8;
        const land=habitat.sample(x,z),cover=habitat.cover(x,z);
        return land===3||land===9?.53+.39*cover:land===6?.04:land===5||land===8?-.8:land===1?.59-.42*cover:.45;
      },
      blocksInfillTree(x,z){return dry(x,z)||Number.isFinite(river.at(x,z))||features.managed(x,z);},
      blocksWildlifeAt(x,z){return dry(x,z)||features.managed(x,z);},
      blockVegetationAt(x,z){return dry(x,z)||Number.isFinite(river.at(x,z))||features.managed(x,z);},
      openRoadAt:features.managed,blocksLooseStone:(x,z)=>dry(x,z)||midwayCover(x,z)<.20,
      // Boulders lie on the rhyolite slopes, never on the sinter flats or meadows.
      blocksPerchStone:(x,z)=>Math.hypot(elevation(x+6,z)-elevation(x-6,z),elevation(x,z+6)-elevation(x,z-6))<3.2,visibleRelief:'USGS Yellowstone National Park 2020 lidar',
      yellowstone:{survey:meta,river,thermal:features,midwayCover,structureRoots:forest.structureRoots},
      update(dt,t,player){
        fallsClock.value=t;waterfalls.update(world.windField,t,player);
        focusPhotos(dt,player);forest.update(player,world.windField,t);river.update(t,player);features.update(dt,t,player,world.windField);
        floorCover(player,t);
      }
    };
    return world;
  };
})();
