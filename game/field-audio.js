// Regional recordings, world-space wildlife voices, and exposed-air wind.
(() => {
  // The player travels with the same voice. Wild callers belong to their
  // destination and are emitted from a suitable place in the terrain.
  const scenes = {
    yellowstone:{beds:{},birds:[],wildlifeBirds:['yellowstone-dipper','yellowstone-goose','yellowstone-raven'],animals:[]},
    alaska:{beds:{lake:'lapping-glacial',ice:'ice',cascade:'falls-spray'},birds:['jay','ak-goose','ak-raven','ak-mallard','ak-dipper'],animals:['juneau-red-squirrel']},
    swiss:{beds:{},birds:['chough','dunnock','ch-accentor','ch-wagtail','ch-raven','ch-mallard'],animals:['alpine-marmot']},
    canyon:{beds:{river:'stream-rock'},birds:['canyon-wren','poorwill','az-raven','az-peregrine','az-rock-wren','az-merganser'],animals:['canyon-treefrog']},
    yosemite:{beds:{},birds:['nutcracker','thrush','jay','yo-chickadee','yo-dipper','yo-acorn'],animals:['douglas-squirrel']},
    crater:{beds:{lake:'lapping-caldera',canopy:'leaves-montane'},birds:['jay','cl-bluebird','cl-junco','cl-robin','cl-raven'],animals:['american-pika']},
    lofoten:{beds:{inlet:'inlet'},birds:['kittiwake','oystercatcher','meadow-pipit','no-eider','no-tern'],animals:['norwegian-sheep']},
    acadia:{beds:{},birds:['no-eider'],animals:['harbor-seal']},
    dixville:{beds:{},birds:['me-chickadee','me-kinglet','thrush','nh-kingfisher','nh-mallard','nh-vireo','ak-raven'],animals:['juneau-red-squirrel']},
    labrador:{beds:{canopy:'leaves-boreal'},birds:['ne-goose'],animals:['juneau-red-squirrel']},
    winnipesaukee:{beds:{lake:'lapping-islands',canopy:'leaves-hardwood'},birds:['loon-winnipesaukee','nh-vireo','ne-goose','nh-mallard','me-black-duck','nh-heron','nh-kingfisher'],animals:['nh-bullfrog']},
    surry:{beds:{lake:'lapping-reservoir',river:'stream-forest'},birds:['nh-kingfisher','nh-vireo','ne-goose','nh-mallard','nh-heron','nh-wood-duck'],animals:['nh-spring-peeper']},
    moosehead:{beds:{lake:'lapping-boreal'},birds:['loon-moosehead','me-kinglet','ne-goose','me-black-duck','nh-mallard','nh-kingfisher','me-chickadee'],animals:['maine-green-frog']}
  };
  // These are encounter additions, separate from the existing ambient mix.
  // Weirs cormorants use a named local shore instead of lake-wide streaming.
  const patchBirds={
    moosehead:['az-peregrine','patch-osprey','patch-ruffed-grouse'],
    dixville:['az-peregrine','loon-winnipesaukee','patch-cliff-swallow','patch-black-backed-woodpecker'],
    surry:['patch-osprey','patch-broad-winged-hawk','patch-wild-turkey'],
    alaska:['no-tern'],
    yellowstone:['patch-osprey','nh-heron','patch-killdeer'],
    canyon:['nh-heron','patch-osprey','nh-mallard','patch-california-condor'],
    yosemite:['nh-mallard','nh-kingfisher'],
    crater:['patch-osprey','az-merganser','nutcracker','golden-mantled-squirrel','patch-california-gull'],
    swiss:['patch-bearded-vulture','patch-griffon-vulture'],
    labrador:['patch-spruce-grouse'],
    lofoten:['patch-black-guillemot','patch-european-shag','patch-great-black-backed-gull','patch-rock-ptarmigan','gray-seal']
  };
  for(const [region,ids] of Object.entries(patchBirds))scenes[region].patchWildlife=ids;
  const patchRecording={
    'patch-osprey':'voice-labrador-1147350.m4a',
    'patch-broad-winged-hawk':'voice-dixville-2107726.m4a'
  };
  // Sound source, useful audible range in metres, and source gain.
  const birds={
    'yellowstone-dipper':['dipper','bank',0],
    'yellowstone-goose':['goose','water',0],
    'yellowstone-raven':['raven','tree',0],
    'patch-osprey':['osprey','bank',175],
    'patch-cormorant':['double-crested-cormorant','coast',0],
    'patch-killdeer':['killdeer','bank',0],
    'patch-ruffed-grouse':['ruffed-grouse','understory',0],
    'patch-cliff-swallow':['cliff-swallow','cliff',0],
    'patch-black-backed-woodpecker':['black-backed-woodpecker','coniferTree',0],
    'patch-broad-winged-hawk':['broad-winged-hawk','tree',160],
    'patch-wild-turkey':['wild-turkey','understory',0],
    'patch-california-condor':['california-condor','cliff',0],
    'patch-california-gull':['california-gull','bank',0],
    'patch-bearded-vulture':['bearded-vulture','alpine',0],
    'patch-griffon-vulture':['griffon-vulture','alpine',0],
    'patch-spruce-grouse':['spruce-grouse','understory',0],
    'patch-black-guillemot':['black-guillemot','water',0],
    'patch-european-shag':['european-shag','coast',0],
    'patch-great-black-backed-gull':['great-black-backed-gull','coast',0],
    'patch-rock-ptarmigan':['rock-ptarmigan','upland',0],
    "ak-goose":["goose","grazing",370],
    "ne-goose":["goose","grazing",370],
    "ak-mallard":["mallard","water",220],
    "ch-mallard":["mallard","water",220],
    "nh-mallard":["mallard","water",220],
    "ak-raven":["raven","rock",265],
    "ch-raven":["raven","rock",265],
    "az-raven":["raven","rock",265],
    "cl-raven":["raven","rock",265],
    "ak-dipper":["dipper","bank",110],
    "yo-dipper":["dipper","bank",110],
    "ch-accentor":["accentor","rock",115],
    "ch-wagtail":["wagtail","bank",95],
    "az-peregrine":["peregrine","rock",230],
    "az-rock-wren":["rock-wren","rock",115],
    "az-merganser":["merganser","water",145],
    "yo-chickadee":["mountain-chickadee","tree",90],
    "yo-acorn":["acorn-woodpecker","tree",115],
    "cl-bluebird":["bluebird","ground",110],
    "cl-junco":["junco","ground",100],
    "cl-robin":["robin","tree",130],
    "no-eider":["eider","water",175],
    "acadia-barred-owl":["barred-owl","tree",420],
    "no-gull":["common-gull","coast",250],
    "no-tern":["tern","coast",180],
    "nz-tui":["tui","tree",150],
    "nz-tomtit":["tomtit","lowTree",85],
    "nz-fantail":["fantail","lowTree",85],
    "nz-shelduck":["shelduck","water",165],
    "me-black-duck":["black-duck","water",150],
    "me-chickadee":["chickadee","tree",95],
    "nh-heron":["heron","bank",175],
    "nh-wood-duck":["wood-duck","water",135],
    "jay":["jay","tree",155],
    "thrush":["thrush","lowTree",120],
    "nutcracker":["nutcracker","tree",150],
    "chough":["chough","rock",220],
    "dunnock":["dunnock","lowTree",90],
    "canyon-wren":["canyon-wren","rock",135],
    "poorwill":["poorwill","ground",135],
    "kittiwake":["kittiwake","coast",275],
    "oystercatcher":["oystercatcher","coast",220],
    "meadow-pipit":["pipit","ground",100],
    "bellbird":["bellbird","tree",140],
    "kea":["kea","rock",225],
    "loon-moosehead":["loon","water",540],
    "loon-winnipesaukee":["loon","water",540],
    "nh-vireo":["vireo","tree",105],
    "nh-kingfisher":["kingfisher","bank",160],
    "me-kinglet":["kinglet","tree",85]
  };
  const sizes={
    osprey:[.57,1.65],
    'double-crested-cormorant':[.80,1.27],
    killdeer:[.25,.47],
    'ruffed-grouse':[.45,.63], 'cliff-swallow':[.145,.30], 'black-backed-woodpecker':[.235,.43],
    'broad-winged-hawk':[.39,.90], 'wild-turkey':[1.04,1.39], 'california-condor':[1.22,2.88],
    'california-gull':[.56,1.34], 'bearded-vulture':[1.10,2.63], 'griffon-vulture':[1.05,2.55],
    'spruce-grouse':[.40,.58], 'black-guillemot':[.34,.55], 'european-shag':[.76,.99],
    'great-black-backed-gull':[.71,1.61], 'rock-ptarmigan':[.35,.55],
    "goose":[0.95,1.72],
    "mallard":[0.58,0.88],
    "raven":[0.65,1.31],
    "dipper":[0.18,0.28],
    "accentor":[0.18,0.32],
    "wagtail":[0.18,0.28],
    "peregrine":[0.46,1.03],
    "rock-wren":[0.15,0.23],
    "merganser":[0.63,0.88],
    "shama":[0.25,0.29],
    "plover":[0.26,0.66],
    "nene":[0.64,1.26],
    "cardinal":[0.19,0.3],
    "mountain-chickadee":[0.14,0.2],
    "acorn-woodpecker":[0.22,0.43],
    "nuthatch":[0.11,0.2],
    "hairy-woodpecker":[0.24,0.39],
    "tanager":[0.18,0.28],
    "bluebird":[0.18,0.35],
    "junco":[0.16,0.23],
    "robin":[0.25,0.37],
    "eider":[0.61,0.97],
    "barred-owl":[0.26,1.08],
    "common-gull":[0.42,1.13],
    "tern":[0.35,0.81],
    "tui":[0.3,0.43],
    "tomtit":[0.13,0.22],
    "fantail":[0.16,0.23],
    "shelduck":[0.64,1.1],
    "black-duck":[0.57,0.88],
    "chickadee":[0.14,0.2],
    "heron":[1.02,1.72],
    "wood-duck":[0.49,0.74],
    "jay":[0.32,0.47],
    "thrush":[0.18,0.3],
    "nutcracker":[0.3,0.59],
    "chough":[0.38,0.8],
    "dunnock":[0.14,0.21],
    "canyon-wren":[0.15,0.2],
    "poorwill":[0.2,0.41],
    "shearwater":[0.42,1.02],
    "kittiwake":[0.4,0.96],
    "oystercatcher":[0.42,0.83],
    "pipit":[0.15,0.24],
    "bellbird":[0.2,0.28],
    "kea":[0.47,0.91],
    "loon":[0.8,1.3],
    "vireo":[0.15,0.25],
    "kingfisher":[0.33,0.52],
    "kinglet":[0.1,0.17]
  };
  const species=Object.fromEntries(Object.entries(birds).map(([id,[,habitat,reach]])=>[id,[habitat,reach,habitat==='water'?.96:.82]]));
  Object.assign(species,{
    'gray-seal':['exposed',0,0],
    'harbor-seal':['coast',120,0],'nh-bullfrog':['bank',125,.64],'maine-green-frog':['bank',100,.63],'nh-spring-peeper':['bank',140,.63],
    'canyon-treefrog':['bank',95,.64],'hawaiian-monk-seal':['beach',135,.73],'nz-fur-seal':['coast',180,.78],
    'american-pika':['rock',115,.62],'alpine-marmot':['meadow',230,.77],'norwegian-sheep':['meadow',145,.66],
    'golden-mantled-squirrel':['meadow',90,.64],'juneau-red-squirrel':['tree',95,.68],'douglas-squirrel':['tree',110,.69]
  });
  // How often each animal is heard. One entry per kind of animal:
  //   idle   seconds between its undisturbed call bouts, for those in earshot;
  //          left out for animals that are silent unless disturbed
  //   night  how much rarer those bouts are in full daylight (Infinity: never
  //          by day), for animals that call from dusk to dawn
  //   alarm  what it does when the eagle comes close; left out for animals
  //          that do not call at an eagle (songbirds and frogs go quiet instead)
  //     chance  that it calls at all on a given encounter
  //     clips   recordings in one bout [fewest, most]
  //     gap     seconds from the end of one recording to the start of the
  //             next; negative where a flock calls over itself
  //     bouts   bouts before it gives up: dives, hides, flies off or settles
  //     rest    seconds between bouts
  //     range   metres at which it reacts (otherwise 45% of its audible range, 40 to 130 m)
  // The figures come from field studies where one exists and from species
  // accounts otherwise; game/call-timing-sources.txt lists them one by one.
  const flock={chance:1,clips:[2,4],gap:[.5,2.5],bouts:3,rest:[6,14]};
  const duck={idle:[90,240],alarm:{chance:.8,clips:[1,2],gap:[1.5,4],bouts:1,rest:[30,60]}};
  const squirrel={idle:[400,800],alarm:{chance:.8,clips:[3,5],gap:[5,12],bouts:1,rest:[60,120]}};
  const timing={
    // A loon pair gives 4.4 loud calls an hour by day (Mennill 2014); with an
    // eagle about, a wail or tremolo as it passes and one every few minutes after.
    'barred-owl':{idle:[72,210],night:Infinity},
    'harbor-seal':{}, // Hauled-out adults are silent on this late-summer flight.
    loon:{idle:[300,800],alarm:{chance:.7,clips:[1,1],gap:[4,9],bouts:3,rest:[60,240]}},
    goose:{idle:[50,145],alarm:{chance:1,clips:[3,5],gap:[-3.4,-2.2],bouts:2,rest:[14,28],range:195}},
    mallard:{idle:[65,175],alarm:{chance:.85,clips:[1,2],gap:[1.5,4],bouts:1,rest:[30,60],range:125}},
    'black-duck':duck,
    'wood-duck':{idle:[300,900],alarm:{chance:.85,clips:[1,2],gap:[1,3],bouts:1,rest:[30,60]}},
    merganser:{alarm:{chance:.4,clips:[1,1],gap:[2,4],bouts:1,rest:[60,120]}},
    eider:{idle:[90,240],alarm:{chance:.5,clips:[1,2],gap:[2,5],bouts:1,rest:[30,60]}},
    shelduck:{idle:[60,150],alarm:{chance:1,clips:[2,4],gap:[1,3],bouts:3,rest:[8,18]}},
    heron:{alarm:{chance:.7,clips:[1,1],gap:[2,4],bouts:1,rest:[60,120]}},
    kingfisher:{idle:[120,300],alarm:{chance:.9,clips:[1,2],gap:[2,5],bouts:1,rest:[30,60]}},
    dipper:{idle:[60,180],alarm:{chance:.4,clips:[1,1],gap:[2,4],bouts:1,rest:[30,60]}},
    'common-gull':{idle:[30,90],alarm:flock},
    tern:{idle:[15,40],alarm:flock},
    kittiwake:{idle:[12,30],alarm:{chance:.9,clips:[2,3],gap:[.5,2],bouts:2,rest:[8,16]}},
    oystercatcher:{idle:[40,110],alarm:flock},
    raven:{idle:[120,360],alarm:{chance:.85,clips:[1,2],gap:[2,6],bouts:2,rest:[20,45]}},
    jay:{idle:[60,160],alarm:{chance:.9,clips:[2,3],gap:[1,3],bouts:2,rest:[10,25]}},
    nutcracker:{idle:[40,110],alarm:{chance:.7,clips:[1,2],gap:[1.5,4],bouts:2,rest:[12,30]}},
    chough:{idle:[25,70],alarm:{chance:.8,clips:[1,3],gap:[1,3],bouts:2,rest:[10,25]}},
    kea:{idle:[70,180],alarm:{chance:.6,clips:[1,2],gap:[2,5],bouts:1,rest:[30,60]}},
    peregrine:{alarm:{chance:.9,clips:[2,3],gap:[1,3],bouts:3,rest:[6,15]}},
    tui:{idle:[30,70],alarm:{chance:.6,clips:[1,2],gap:[2,4],bouts:1,rest:[30,60]}},
    // A red squirrel rattles once in 9.8 minutes (Siracusa et al. 2019) and
    // scolds a predator for about a minute (Digweed and Rendall 2009).
    'juneau-red-squirrel':squirrel,'douglas-squirrel':squirrel,
    'alpine-marmot':{alarm:{chance:.9,clips:[1,1],gap:[1,3],bouts:1,rest:[60,120]}},
    'american-pika':{idle:[90,240],alarm:{chance:.7,clips:[1,2],gap:[3,8],bouts:1,rest:[40,90]}},
    'norwegian-sheep':{idle:[120,360]},'nz-fur-seal':{idle:[30,90]},
    // Songbirds, by their song rates: a red-eyed vireo sings some 37 phrases
    // a minute, a hermit thrush 6 to 8 songs. They fall silent near the eagle.
    vireo:{idle:[6,20]},thrush:{idle:[15,40]},robin:{idle:[20,50]},bellbird:{idle:[25,60]},'rock-wren':{idle:[30,80]},
    chickadee:{idle:[40,100]},'mountain-chickadee':{idle:[40,100]},'acorn-woodpecker':{idle:[35,90]},
    kinglet:{idle:[45,110]},junco:{idle:[40,100]},dunnock:{idle:[40,100]},fantail:{idle:[40,100]},tomtit:{idle:[45,110]},
    'canyon-wren':{idle:[45,120]},accentor:{idle:[45,120]},pipit:{idle:[45,110]},wagtail:{idle:[60,150]},bluebird:{idle:[90,240]},
    poorwill:{idle:[40,100],night:Infinity},
    // Frogs: a green frog calls once in 18 s by day or night; bullfrogs,
    // peepers and treefrogs are mostly heard from dusk.
    'maine-green-frog':{idle:[14,30]},'nh-bullfrog':{idle:[20,45],night:6},'nh-spring-peeper':{idle:[4,12],night:8},
    'canyon-treefrog':{idle:[10,30],night:6},
    // Large mammals, by the name of their recording. Most are silent outside
    // the rut; an ibex whistles at an eagle, which takes its kids.
    moose:{idle:[900,2400]},'white-tailed-deer':{idle:[900,2400]},'red-deer':{idle:[240,900]},
    'alpine-ibex':{idle:[900,2400],alarm:{chance:.8,clips:[1,1],gap:[2,5],bouts:1,rest:[60,120],range:120}},
    'desert-bighorn':{idle:[600,1800]},'eurasian-otter':{idle:[240,600]}
  };
  const defaultTiming=id=>timing[birds[id]?.[0]]||timing[id]||{idle:[60,150]};
  const phrases={
    departure:['eagle-yellowstone','eagle-peale-long'],
    encounter:['eagle-peale-long','eagle-lake-series','eagle-yellowstone'],
    perched:['eagle-chirp','eagle-peale-short'],
    shoreline:['eagle-lake-double','eagle-lake-series'],
    climbing:['eagle-young-rise','eagle-young-contact'],
    soaring:['eagle-alaska','eagle-peale-answer']
  };
  const playerCalls=Object.values(phrases).flat();
  // Short, credited bald-eagle takes already shipped with the flight.
  const manualCalls=['eagle-yellowstone','eagle-peale-short','eagle-lake-series'];
  const isWaterfowl=id=>/-(goose|mallard)$/.test(id);
  // The eagle's bill follows each of its own calls: the loudness envelope of
  // the recording (60 frames a second, peak 1, noise floor gated) goes out
  // with an 'aerie-eagle-call' event when the phrase starts.
  const callEnvelopes=new Map();
  function callEnvelope(id,b){
    if(callEnvelopes.has(id))return callEnvelopes.get(id);
    const d=b.getChannelData(0),hop=Math.max(1,Math.round(b.sampleRate/60)),n=Math.ceil(d.length/hop),e=new Float32Array(n);
    let peak=1e-6;
    for(let i=0;i<n;i++){let sum=0;const a=i*hop,z=Math.min(d.length,a+hop);for(let j=a;j<z;j++)sum+=d[j]*d[j];e[i]=Math.sqrt(sum/Math.max(1,z-a));peak=Math.max(peak,e[i]);}
    for(let i=0;i<n;i++)e[i]=Math.max(0,(e[i]/peak-.14)/.86);
    callEnvelopes.set(id,e);return e;
  }
  function announceCall(id,buffer){
    try{window.dispatchEvent(new CustomEvent('aerie-eagle-call',{detail:{id,envelope:callEnvelope(id,buffer),rate:60}}));}catch(e){}
  }
  const aacCalls=new Set(['apapane','meadow-pipit','dunnock','land-alpine-ibex','land-desert-bighorn','land-eurasian-otter',...playerCalls.filter(id=>!['eagle-yellowstone','eagle-chirp','eagle-alaska'].includes(id))]);
  const random=(a,b)=>a+(b-a)*Math.random();
  const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
  const attenuation=(meters,reach)=>1/(1+(meters/reach)**2);

  function feature(points,pattern,x,z){
    let distance=Infinity,dx=0,dz=0;
    for(const point of points){
      if(!pattern.test(point.name))continue;
      const a=point.x-x,b=point.z-z,d=Math.hypot(a,b);
      if(d<distance){distance=d;dx=a;dz=b;}
    }
    return {distance,dx,dz};
  }
  function nearestShore(edges,x,z){
    let best=Infinity,point=null;
    for(const ring of edges)for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const a=ring[j],b=ring[i],dx=b.x-a.x,dz=b.z-a.z;
      const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1),0,1);
      const px=a.x+t*dx,pz=a.z+t*dz,dist=(px-x)**2+(pz-z)**2;
      if(dist<best){best=dist;point={x:px,z:pz};}
    }
    return point;
  }
  function airStream(context){
    const rate=context.sampleRate,len=Math.floor(rate*5.3),buffer=context.createBuffer(2,len,rate);
    for(let ear=0;ear<2;ear++){
      const samples=buffer.getChannelData(ear);let low=0,mid=0;
      for(let i=0;i<len;i++){
        const white=Math.random()*2-1;
        low=.987*low+.13*white;mid=.84*mid+.16*white;
        samples[i]=.52*low+.38*mid+.06*white;
      }
      // Crossfade the seam of the noise loop.
      for(let i=0;i<512;i++)samples[len-512+i]+=(samples[i]-samples[len-512+i])*i/512;
    }
    return buffer;
  }
  function place(node,x,y,z){
    if(node.positionX){node.positionX.value=x;node.positionY.value=y;node.positionZ.value=z;}
    else node.setPosition(x,y,z);
  }
  function sourceSite(id,s,world,shore,waterY){
    const [kind,reach,gain]=species[id],habitat=world.habitat,ground=world.elevation||world.height;
    const anchor=(x,y,z)=>({x,y,z,reach,gain});
    const wet=(x,z)=>habitat.wet(x,z,ground(x,z));
    if(kind==='bank'||kind==='beach'||kind==='coast'){
      if(!shore)return null;
      if(kind==='beach'){
        const beach=feature(world.landmarks||[],/beach/i,shore.x,shore.z);
        if(beach.distance>600)return null;
      }
      const level=Math.max(ground(shore.x,shore.z),Number.isFinite(world.waterLevel)?waterY:world.height(shore.x,shore.z));
      return anchor(shore.x,level+(kind==='coast'?1.5:.3),shore.z);
    }
    // Fixed sites keep a voice on its lake or hillside as the eagle passes.
    const spacing=kind==='water'?200:35;
    const ix=Math.round(s.x/spacing),iz=Math.round(s.z/spacing);
    const phase=id.charCodeAt(0)+id.length*17;
    for(const [dx,dz] of [[0,0],[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,-1]]){
      const col=ix+dx,row=iz+dz;
      const x=spacing*(col+.27*Math.sin(col*37+row*19+phase));
      const z=spacing*(row+.30*Math.sin(row*31+col*23+phase));
      if(kind==='water'){
        const level=world.wildlife?.waterAt(x,z)??waterY;
        if(wet(x,z)&&Number.isFinite(level))return anchor(x,level+.4,z);
        continue;
      }
      if(wet(x,z))continue;
      const y=habitat.surface(x,z);
      if(kind==='tree'||kind==='lowTree'||kind==='highTree'){
        if(kind==='highTree'&&y<800)continue;
        const tree=habitat.nearestTree(x,z,52);
        if(tree)return anchor(tree.x,tree.y+tree.height*(kind==='lowTree'?.18:.64),tree.z);
        continue;
      }
      const slope=Math.hypot(habitat.surface(x+5,z)-y,habitat.surface(x,z+5)-y)/5;
      const cover=world.groundCover?.(x,z)||0;
      if(kind==='meadow'&&(slope>.75||cover>.88))continue;
      if(id==='norwegian-sheep'&&(y<1||y>330))continue;
      if(id==='alpine-marmot'&&y+(world.altitudeOffset||0)<1550)continue;
      if(kind==='rock'&&slope<.16&&cover>.22)continue;
      return anchor(x,y+(kind==='rock'?1.25:.42),z);
    }
    if(kind==='water'&&shore)return anchor(shore.x,waterY+.4,shore.z);
    return null;
  }
  window.aerieFauna={scenes,species,birds,sizes,sourceSite,nearestShore,timing,timingOf:defaultTiming};
  window.makeFieldAudio=function makeFieldAudio(context,region){
    const profile=scenes[region];
    // Coastal eiders are mostly quiet on summer nights. Harbor seals on a
    // haul-out are visible; underwater breeding roars do not carry into air.
    const lateSummerEider={idle:[300,800]};
    const timingOf=id=>region==='acadia'&&id==='no-eider'?lateSummerEider:defaultTiming(id);
    // The white-tailed deer recording peaks 11 dB below the others; its level makes that up.
    const calls={moose:[134,.81],'white-tailed-deer':[97,2.3],'red-deer':[185,.84],
      'alpine-ibex':[170,.74],'desert-bighorn':[125,.70],'eurasian-otter':[115,.66]};
    const localMammals=(window.aerieLandWildlife?.regions[region]?.animals||[]).filter(id=>calls[id]);
    if(!profile)throw new Error('Missing wildlife profile for '+region);
    const master=context.createGain();
    master.gain.value=0;
    // Peaks above 0.7 of full scale are rounded off, not clipped (see aerieSoftKnee).
    const knee=window.aerieSoftKnee?.(context);
    if(knee)master.connect(knee.input);
    else master.connect(context.destination);
    const environmentMix=context.createGain();
    environmentMix.gain.value=1;
    environmentMix.connect(master);
    const airBuffer=airStream(context),air=context.createGain(),shelf=context.createBiquadFilter();
    shelf.type='lowpass';shelf.frequency.value=600;air.gain.value=0;
    shelf.connect(air).connect(environmentMix);let windSource=null;
    const forward=new THREE.Vector3(),up=new THREE.Vector3();
    const buffers=new Map(), loading=new Map(), loops=new Map(), shots=new Set();
    let enabled=false, generation=0, tick=0, started=false;
    // Regional 3D soundscape (soundscapes.js): created once the world exists.
    let scape=null,scapeExtras={},scapeBeds=new Set();
    let eagleDue=0, wildlifeUntil=0, idleTurn=0;
    let manualDue=0, manualPending=false, lastManual='', playerShot=null;
    // Each kind of animal keeps its own time: when its next undisturbed bout is due.
    const encounterVoices=new Set((profile.patchWildlife||[]).filter(id=>species[id]?.[1]>0&&!profile.birds.includes(id)&&!profile.animals.includes(id)));
    const idleIds=[...profile.birds,...profile.animals,...encounterVoices].filter(id=>species[id]&&(timingOf(id).idle||timingOf(id).alarm)),idleDue=new Map(),mammalDue=new Map();
    const between=([a,b])=>random(a,b);
    let alarmCheck=0;
    // Species-appropriate quiet. Frogs and small songbirds fall silent when a
    // raptor is close: they keep to the ordinary rotation and say nothing
    // while the eagle is inside their hush radius; chickadees give a thin
    // 'seet' and freeze for a raptor on the wing. Waterfowl, corvids, jays,
    // kingfishers, herons, loons and squirrels call out instead.
    const hushOf=id=>/frog|peeper/.test(id)?60:/accentor|wagtail|wren|bluebird|junco|robin|pipit|bellbird|vireo|kinglet|thrush|dunnock|tomtit|fantail|apapane|poorwill|chickadee/.test(id)?35:0;
    const alarms=new Map(), alarmIds=idleIds.filter(id=>timingOf(id).alarm&&!hushOf(id));
    const nextPhrase=new Map();
    let previousStage=null,pending=null,quietUntil=0,loonTake=0;
    let lastEncounter=-Infinity,nextWildlifeScan=0;
    let recognized=new WeakMap();
    function resetEncounters(){
      recognized=new WeakMap();lastEncounter=-Infinity;nextWildlifeScan=0;
      if(pending==='encounter')pending=null;
    }
    function load(id){
      if(buffers.has(id))return Promise.resolve(buffers.get(id));
      if(loading.has(id))return loading.get(id);
      const format=aacCalls.has(id)?'.m4a':'.mp3';
      const name=patchRecording[id]||'field-'+id+format;
      const task=fetch(window.aerieAssetURL?.(name)||name)
        .then(response=>{if(!response.ok)throw Error('Missing audio '+name);return response.arrayBuffer();})
        .then(data=>context.decodeAudioData(data))
        .then(buffer=>{buffers.set(id,buffer);return buffer;})
        .catch(error=>{console.warn('Aerie recording unavailable',name,error.message);return null;})
        .finally(()=>loading.delete(id));
      loading.set(id,task);
      return task;
    }
    function channel(buffer,anchor,bus=anchor?environmentMix:master){
      const source=context.createBufferSource(),gain=context.createGain();
      const pan=anchor?context.createPanner():context.createStereoPanner(),filter=context.createBiquadFilter();
      if(anchor){
        pan.panningModel='HRTF';pan.distanceModel='inverse';
        pan.refDistance=clamp(anchor.reach*.18,12,95);pan.maxDistance=anchor.reach;pan.rolloffFactor=.90;place(pan,anchor.x,anchor.y,anchor.z);
      }
      filter.type='lowpass';filter.frequency.value=16000;
      source.buffer=buffer;
      source.connect(filter).connect(pan).connect(gain).connect(bus);
      return {source,gain,pan,filter,anchor,bus};
    }
    function release(c){
      c.source.disconnect();c.filter.disconnect();c.pan.disconnect();c.gain.disconnect();
    }
    function startBed(id,buffer,token){
      if(!enabled||generation!==token||!buffer||loops.has(id))return;
      if(scape&&scape.adopt(id,buffer)){scapeBeds.add(id);return;}
      const bed=channel(buffer,null,environmentMix);
      bed.source.loop=true;
      bed.gain.gain.value=0;
      bed.source.start(0,Math.random()*buffer.duration);
      bed.source.onended=()=>release(bed);
      loops.set(id,bed);
    }
    function setEnabled(value){
      if(enabled===value)return;
      enabled=value;generation++;
      scape?.setEnabled(value);
      const now=context.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(enabled?.86:0,now,.055);
      if(!enabled){
        manualPending=false;manualDue=now;playerShot=null;
        environmentMix.gain.cancelScheduledValues(now);
        environmentMix.gain.setTargetAtTime(1,now,.055);
        if(windSource){windSource.stop(now+.32);windSource=null;}
        for(const bed of loops.values())bed.source.stop(now+.32);
        for(const shot of shots)shot.source.stop(now+.32);
        loops.clear();retireEchoes(true);
        return;
      }
      windSource=context.createBufferSource();windSource.buffer=airBuffer;windSource.loop=true;
      const breeze=windSource;breeze.connect(shelf);breeze.onended=()=>breeze.disconnect();breeze.start(0,Math.random()*airBuffer.duration);
      const token=generation;
      for(const [role,id] of Object.entries(profile.beds))load(id).then(buffer=>startBed(role,buffer,token));
      if(profile.birds.includes('loon-moosehead'))load('maine-loon-reply');
      for(const id of [...idleIds,...playerCalls])load(id);
      for(const id of localMammals)load('land-'+id);
      previousStage=null;pending=null;quietUntil=now;
      eagleDue=now+(started?random(14,24):random(3.9,5.4));
      // Every animal starts somewhere in its own cycle, so a flight does not open with a chorus.
      idleDue.clear();mammalDue.clear();alarms.clear();
      for(const id of idleIds)idleDue.set(id,timingOf(id).idle?
        now+(isWaterfowl(id)?random(5,22):random(.04,1)*between(timingOf(id).idle)):Infinity);
      for(const id of localMammals)mammalDue.set(id,timingOf(id).idle?now+random(.1,1)*between(timingOf(id).idle):Infinity);
      wildlifeUntil=now;
      started=true;tick=0;
    }
    const actorIds=new WeakMap();let actorCount=0;
    function voice(id,gain,pan,cutoff,anchor=null,priority=false){
      const buffer=buffers.get(id);
      if(!buffer)return false;
      if(anchor&&scape?.engine){
        // Delay, Doppler, ISO air absorption, terrain shading and the world's
        // simulated reverberation are applied by the spatial engine.
        // The voice belongs to one individual: the visible animal it follows, or a fixed site.
        const who=anchor.actor?id+' animal '+(actorIds.get(anchor.actor)??(actorIds.set(anchor.actor,++actorCount),actorCount)):id+' site '+Math.round(anchor.x)+','+Math.round(anchor.z);
        // An animal that calls again gives a different run of its calls, at a slightly different pitch.
        // A mammal's single long call is never cut into; a bird's dense chatter can start anywhere.
        const excerpt=scape.engine.excerpt?.(buffer,Math.random,!id.startsWith('land-'));
        // The credited Maine goose recording starts with distant chatter. A
        // close alarm uses its intact late honks, before the eagle passes the
        // flock. Ordinary calls retain their full, varied phrasing.
        const part=priority&&id==='ne-goose'&&buffer.duration>=4.44
          ? {offset:3.06,duration:1.38}
          : excerpt;
        const waterfowl=isWaterfowl(id), emphasis=waterfowl?(id.endsWith('-goose')?1.40:1.18):1;
        const s=scape.engine.play(buffer,{x:anchor.x,y:anchor.y,z:anchor.z},{label:id,id:who,follows:!!anchor.actor,gain:gain*1.1*emphasis,
          ref:clamp(anchor.reach*(waterfowl?.23:.18),12,95),masking:waterfowl?.78:1,
          reach:anchor.reach*1.3,wet:.42,echo:anchor.reach>=220,rate:random(.965,1.035),offset:part?.offset,duration:part?.duration});
        if(s&&anchor.actor)s.onUpdate=()=>{s.x=anchor.actor.x;s.y=anchor.actor.y;s.z=anchor.actor.z;};
        // A songbird or frog that is already singing stops if the eagle closes inside its hush radius.
        if(s&&hushOf(id))scape.hush?.(s,hushOf(id));
        if(s)scape.noteVoice?.(s,priority ? .7 : random(1.1,2.6),priority);
        return s;
      }
      const c=channel(buffer,anchor);
      c.gain.gain.value=gain;
      if(!anchor)c.pan.pan.value=pan;
      c.filter.frequency.value=cutoff;
      c.source.playbackRate.value=random(.982,1.015);
      shots.add(c);reflectCall(c,anchor);
      if(!anchor&&id.startsWith('eagle-'))playerShot=c;
      c.source.onended=()=>{if(playerShot===c)playerShot=null;shots.delete(c);release(c);};
      c.source.start();return true;
    }
    function callEagle() {
      const now=context.currentTime;
      const running=()=>!context.state||context.state==='running';
      if(!enabled||context.state==='closed'||now<manualDue||manualPending)return false;
      if(!running()){
        if(!context.resume)return false;
        const token=generation, requestedAt=Date.now();
        manualPending=true;
        context.resume().then(()=>{
          if(token!==generation)return;
          manualPending=false;
          if(running()&&Date.now()-requestedAt<=1100)callEagle();
        }).catch(()=>{if(token===generation)manualPending=false;});
        return true;
      }
      const play=()=>{
        const choices=manualCalls.filter(id=>buffers.has(id));
        if(!choices.length)return false;
        const id=choices.find(id=>id!==lastManual)||choices[0], buffer=buffers.get(id), at=context.currentTime;
        // The requested phrase takes priority over an automatic call, without a pop.
        if(playerShot){
          playerShot.gain.gain.setTargetAtTime(0,at,.009);
          playerShot.source.stop(at+.045);
        }
        if(!voice(id,1.17,0,15500))return false;
        const duration=buffer.duration/playerShot.source.playbackRate.value;
        lastManual=id;
        manualDue=at+Math.max(3.6,duration+.5);
        pending=null;
        quietUntil=Math.max(quietUntil,at+duration+.4);
        scape?.noteVoice?.(null,duration+.65,true);
        wildlifeUntil=Math.max(wildlifeUntil,at+duration+.3);
        eagleDue=Math.max(eagleDue,at+duration+8);
        const gain=environmentMix.gain;
        gain.cancelScheduledValues(at);
        gain.setTargetAtTime(.68,at,.035);
        gain.setTargetAtTime(1,at+duration,.14);
        announceCall(id,buffer);
        return true;
      };
      if(play())return true;
      // The filter graph may be ready before the first decode. Do not let a slow
      // load play a stale gesture after pause, mute, or a different flight.
      const token=generation;
      manualPending=true;
      let awaiting=manualCalls.length;
      for(const id of manualCalls)load(id).then(buffer=>{
        if(token!==generation||!manualPending)return;
        if(buffer&&enabled&&running()&&context.currentTime-now<=1.1&&play())manualPending=false;
        else if(!--awaiting)manualPending=false;
      });
      return true;
    }
    function callWildlife(list,index,s,world,shore,waterY,agl){
      for(let n=0;n<list.length;n++){
        const slot=(index+n)%list.length,id=list[slot],[,reach,gain]=species[id];
        const visible=world.wildlife?.nearest(id,s,reach);
        if(!visible&&(agl>reach||encounterVoices.has(id)))continue;
        const a=visible?{...visible,reach,gain}:sourceSite(id,s,world,shore,waterY);
        if(!a)continue;
        const d=Math.hypot(s.x-a.x,s.y-a.y,s.z-a.z);
        if(d>reach*.94||d<hushOf(id))continue;
        const signal=gain*(1-clamp((d/reach-.54)/.46,0,1));
        const clip=id==='loon-moosehead'&&loonTake%2&&buffers.has('maine-loon-reply')?'maine-loon-reply':id;
        const played=voice(clip,signal,0,14000,a);
        if(played){
          if(id==='loon-moosehead')loonTake++;
          return {index:(slot+1)%list.length,duration:played.endsAt ? played.endsAt-context.currentTime : buffers.get(clip).duration};
        }
      }
      return null;
    }
    const ears={x:0,y:0,z:0},gustSample={},returns=new Set();
    let walls=[],lastWorld=null,nextWalls=-1,wallX=Infinity,wallY=Infinity,wallZ=Infinity;
    function reflectCall(c,anchor){
      const now=context.currentTime;
      if(!lastWorld||!window.aerieCliffReturn)return;
      for(const wall of walls){
        const source=anchor||ears;
        const bounce=window.aerieCliffReturn(lastWorld,source,ears,wall);
        if(!bounce)continue;
        const direct=Math.hypot(source.x-ears.x,source.y-ears.y,source.z-ears.z);
        const path=Math.hypot(bounce.x-ears.x,bounce.y-ears.y,bounce.z-ears.z);
        const delay=(path-direct)/343;
        if(delay<.018||delay>1.9)continue;
        const level=bounce.strength*(anchor?.gain||.77)*16/(16+path);
        if(level<.012)continue;
        const lag=context.createDelay(2),muffle=context.createBiquadFilter(),pan=context.createStereoPanner(),send=context.createGain();
        lag.delayTime.value=delay;muffle.type='lowpass';muffle.frequency.value=bounce.cutoff/(1+path/700);
        const x=bounce.hit.x-ears.x,z=bounce.hit.z-ears.z;
        pan.pan.value=clamp((x*(-forward.z)+z*forward.x)/Math.max(1,Math.hypot(x,z)),-1,1)*.92;send.gain.value=level;
        c.source.connect(lag).connect(muffle).connect(pan).connect(send).connect(c.bus);
        const endAt=now+c.source.buffer.duration/c.source.playbackRate.value+delay+.12;
        returns.add({lag,muffle,pan,send,endAt});
      }
    }
    function retireEchoes(all=false){
      for(const e of returns)if(all||context.currentTime>=e.endAt){
        e.lag.disconnect();e.muffle.disconnect();e.pan.disconnect();e.send.disconnect();returns.delete(e);
      }
    }
    let lastShore=null,shoreX=Infinity,shoreZ=Infinity,shoreSearchLow=false;
    function update(s,world,dt,camera,stage='free',perch=null){
      if(!enabled||!s||!world)return;
      if(scape===null&&window.makeSoundscape){
        try{
          scape=window.makeSoundscape(context,world,region,environmentMix);scape.setEnabled(true);window.aerieSoundscapeDebug=scape;
          // Beds that started before the soundscape existed move into 3D now.
          for(const [id,c] of [...loops])if(scape.adopt(id,c.source.buffer)){c.source.stop();loops.delete(id);scapeBeds.add(id);}
        }catch(error){console.warn('Aerie soundscape unavailable',error);scape=false;}
      }
      if(scape){
        scapeExtras.perchStage=stage;scapeExtras.perch=perch;
        scape.update(s,camera,dt,scapeExtras);
      }
      if(camera){
        const listener=context.listener,eye=camera.position;
        place(listener,eye.x,eye.y,eye.z);
        forward.set(0,0,-1).applyQuaternion(camera.quaternion);up.set(0,1,0).applyQuaternion(camera.quaternion);
        if(listener.forwardX){
          listener.forwardX.value=forward.x;listener.forwardY.value=forward.y;listener.forwardZ.value=forward.z;
          listener.upX.value=up.x;listener.upY.value=up.y;listener.upZ.value=up.z;
        }else listener.setOrientation(forward.x,forward.y,forward.z,up.x,up.y,up.z);
      }
      tick-=dt;
      if(tick>0)return;
      tick=.18;
      const now=context.currentTime,points=world.landmarks||[];
      const listener=camera?.position||s;
      ears.x=listener.x;ears.y=listener.y;ears.z=listener.z;
      lastWorld=world;
      if(scape)walls=scape.engine.walls||[];
      else if(now>=nextWalls||Math.hypot(ears.x-wallX,ears.y-wallY,ears.z-wallZ)>25){
        walls=window.aerieEchoSurfaces(world,ears);nextWalls=now+.54;wallX=ears.x;wallY=ears.y;wallZ=ears.z;
      }
      retireEchoes();
      const agl=Math.max(0,s.y-world.height(s.x,s.z));
      const waterY=world.waterLevel??world.lakeLevel??(region==='canyon'?8:0);
      const waterGap=Math.max(0,s.y-waterY);
      const ground=attenuation(agl,64);
      if(Math.hypot(s.x-shoreX,s.z-shoreZ)>7||(!shoreSearchLow&&agl<365)){
        shoreX=s.x;shoreZ=s.z;shoreSearchLow=agl<365;
        lastShore=nearestShore(world.shorelines||(world.lakePolygon?[world.lakePolygon]:[]),s.x,s.z);
        // Some coastal surveys encode the waterline as an elevation contour.
        if(!lastShore&&(Number.isFinite(world.waterLevel)||region==='canyon')&&agl<365){
          const floor=world.elevation||world.height;
          const wetAt=(x,z)=>region==='canyon'?world.habitat.wet(x,z,floor(x,z)):floor(x,z)<=waterY+.3;
          const originWet=wetAt(s.x,s.z);
          outer:for(const rad of [10,22,38,64,100,165,285])for(let i=0;i<12;i++){
            const dx=Math.cos(i*Math.PI/6),dz=Math.sin(i*Math.PI/6);
            if(wetAt(s.x+dx*rad,s.z+dz*rad)===originWet)continue;
            let lo=0,hi=rad;
            for(let j=0;j<6;j++){const m=(lo+hi)/2;if(wetAt(s.x+dx*m,s.z+dz*m)===originWet)lo=m;else hi=m;}
            lastShore={x:s.x+dx*hi,z:s.z+dz*hi};break outer;
          }
        }
      }
      const shore=lastShore?Math.hypot(lastShore.x-s.x,lastShore.z-s.z):Infinity;
      const shoreGain=attenuation(Math.hypot(waterGap,shore*.65),120);
      const tree=agl<145?world.habitat.nearestTree(s.x,s.z,80):null;
      const canopy=tree?attenuation(Math.hypot(s.x-tree.x,s.y-tree.y-tree.height*.63,s.z-tree.z),30):0;
      const land=world.elevation||world.height,here=land(s.x,s.z);
      const ridge=clamp((here-(land(s.x-90,s.z-42)+land(s.x+74,s.z-53)+land(s.x+21,s.z+99))/3-3)/37,0,1);
      // The wind drops in the lee of a rock face: its own sound falls away
      // and what it was masking comes through.
      const open=clamp((agl-12)/190+.51*ridge*(1-.63*canopy),0,1),exposure=open*(1-.7*(scape?.lee?.(s)??0));
      const gust=world.windField?.sample(s.x,s.y,s.z,s.elapsed||0,gustSample)?.gust??window.aerieWind(s.x,s.z,s.elapsed||0);
      const speed=clamp((s.airspeed||0)/32,0,1.3);
      scapeExtras={exposure,open,gust,canopy,shore:lastShore,perchStage:stage,perch};
      air.gain.setTargetAtTime((.018+.09*speed+.57*exposure)*(.51+.53*gust)*(1-.52*canopy)*(window.aerieWindTrim??1)*(scape?.ambientWindTrim??1),now,.55);
      shelf.frequency.setTargetAtTime(550+1320*speed+2850*exposure+530*gust,now,.55);
      for(const shot of shots){
        if(!shot.anchor)continue;
        const a=shot.anchor;
        if(a.actor){a.x=a.actor.x;a.y=a.actor.y;a.z=a.actor.z;place(shot.pan,a.x,a.y,a.z);}
        const d=Math.hypot(s.x-a.x,s.y-a.y,s.z-a.z);
        const cover=window.aerieSoundPath(world,ears,a);
        shot.gain.gain.setTargetAtTime(a.gain*(1-.57*cover)*(1-clamp((d/a.reach-.54)/.46,0,1)),now,.20);
        shot.filter.frequency.setTargetAtTime((2400+12400*attenuation(d,a.reach*.57))*Math.exp(-2.45*cover),now,.18);
      }
      const falls=profile.beds.cascade?window.aerieCascadeSource(world,ears):null;
      const ice=feature(points,/ice passage|mendenhall glacier|crevass|terminus/i,s.x,s.z);
      const rivers=feature(points,/river|sandbar|meadow|riverbank/i,s.x,s.z);
      for(const [id,c] of loops){
        let g=0,pan=0,cover=0;
        if(id==='canopy')g=(.24+.47*gust)*canopy;
        if(id==='crickets')g=.31*ground;
        if(id==='lake')g=.59*shoreGain;
        if(id==='surf')g=.73*shoreGain;
        if(id==='inlet')g=.66*shoreGain;
        if(id==='river')g=.57*ground*attenuation(rivers.distance,1200);
        if(id==='ice'&&Number.isFinite(ice.distance)){
          g=.80*attenuation(Math.hypot(ice.distance,agl*.8),960);
          if(ice.distance>1)pan=clamp((ice.dx*Math.cos(s.yaw)-ice.dz*Math.sin(s.yaw))/ice.distance,-1,1)*.68;
        }
        if(id==='cascade'&&falls){
          const dx=falls.x-ears.x,dz=falls.z-ears.z;
          cover=window.aerieSoundPath(world,ears,falls);
          const pulse=window.aerieChutePulse(falls.x,falls.z,s.elapsed||0);
          g=(.59+.14*pulse)*attenuation(falls.distance,falls.reach)*(1-.40*cover);
          pan=clamp((dx*(-forward.z)+dz*forward.x)/Math.max(1,Math.hypot(dx,dz)),-1,1)*(.88-.26*cover);
        }
        c.pan.pan.setTargetAtTime(pan,now,.45);
        c.gain.gain.setTargetAtTime(g,now,.55);
        c.filter.frequency.setTargetAtTime((2200+12000*clamp(g*1.7,0,1))*Math.exp(-2.92*cover),now,.26);
      }
      if(stage!==previousStage){
        if(stage==='push'||stage==='perched'){
          pending=stage==='push'?'departure':'perched';
          eagleDue=Math.max(quietUntil,now+(stage==='push'?.08:.8));
        }else if(previousStage===null&&stage==='free'&&!nextPhrase.size)pending='departure';
        else if(pending==='perched'&&stage!=='perched')pending=null;
        previousStage=stage;
      }
      // An animal crossing the eagle's field of view is an event in its own
      // right. The periodic cruising voice can otherwise be silent for 48s.
      if(stage==='free'&&now>=nextWildlifeScan&&now>=lastEncounter+45&&now>=quietUntil){
        nextWildlifeScan=now+.4;
        const fx=-Math.sin(s.yaw),fz=-Math.cos(s.yaw);
        const wildlife=world.wildlife?.nearby(s,88)||[];
        const sighted=wildlife.find(a=>{
          if(!a.actor||now<(recognized.get(a.actor)??-Infinity)+60)return false;
          const dx=a.x-s.x,dz=a.z-s.z,along=dx*fx+dz*fz,flat=Math.hypot(dx,dz);
          const length=a.actor.length||a.actor.height||.35;
          if(a.distance>Math.min(88,20+length*58)||(flat>5&&along<flat*.10))return false;
          if(a.kind==='Fish'&&Number.isFinite(a.actor.level)&&a.actor.level-a.y>.45)return false;
          for(let j=1;j<8;j++){
            const u=j/8;
            if(world.height(s.x+dx*u,s.z+dz*u)>s.y+(a.y-s.y)*u+.6)return false;
          }
          return true;
        });
        if(sighted){recognized.set(sighted.actor,now);lastEncounter=now;pending='encounter';eagleDue=now;}
      }
      if(now>=eagleDue&&now>=quietUntil&&(pending==='encounter'||now>=wildlifeUntil&&(scape?.canVoice?.(now)??true))){
        const nearWater=waterGap<62&&(shore<115||Number.isFinite(world.waterLevel)&&here<waterY+.12);
        const occasion=pending||(stage==='perched'?'perched':nearWater?'shoreline':
          s.effort>.5||s.verticalSpeed>2.6?'climbing':'soaring');
        const choices=phrases[occasion];
        let index=nextPhrase.get(occasion)??Math.floor(Math.random()*choices.length);
        // A slow or missing download should never silence the other available phrase.
        if(!buffers.has(choices[index])){const available=choices.findIndex(id=>buffers.has(id));if(available>=0)index=available;}
        const id=choices[index];
        if(voice(id,occasion==='encounter'?.95:occasion==='perched'?.59:.70,-.10,15500)){
          announceCall(id,buffers.get(id));
          wildlifeUntil=Math.max(wildlifeUntil,now+buffers.get(id).duration+.3);
          scape?.noteVoice?.(null,buffers.get(id).duration+.8,occasion==='encounter');
          nextPhrase.set(occasion,(index+1)%choices.length);pending=null;
          quietUntil=now+buffers.get(id).duration+2.8;
          // Bald eagles call from perches and at the nest; on the wing they are mostly silent.
          eagleDue=now+random(stage==='perched'?40:90,stage==='perched'?100:240);
        }else eagleDue=now+.5;
      }
      // wildlifeUntil already covers the complete eagle phrase. Give a nearby
      // mammal its turn before an ambient bird starts during the eagle's rest.
      // Animals of the dusk and the night call seldom, or not at all, under a high sun.
      const daylight=region==='acadia'?0:clamp(((world.sunDirection?.y??.4)-.05)/.2,0,1);
      const pause=id=>{const manner=timingOf(id);return between(manner.idle)*(daylight>0&&manner.night?1+(manner.night-1)*daylight:1);};
      for(const id of localMammals){
        if(now<wildlifeUntil||now<mammalDue.get(id)||scape?.canVoice?.(now)===false)continue;
        const [reach,gain]=calls[id],actor=world.wildlife?.land?.caller(id,s,reach);
        if(!actor){mammalDue.set(id,now+random(2,5));continue;}
        const anchor={x:actor.x,y:actor.y,z:actor.z,actor,reach,gain};
        if(voice('land-'+id,gain,0,11500,anchor)){
          wildlifeUntil=now+buffers.get('land-'+id).duration+.5;
          mammalDue.set(id,now+pause(id));
        }else mammalDue.set(id,now+random(2,5));
      }
      // Undisturbed calling. One animal is considered each frame, in turn: if
      // its bout is due and one of its kind is in earshot, it calls and its
      // own clock starts again. An animal the eagle is beside is left to the
      // alarm below: it is watching the eagle, not singing.
      if(now>=wildlifeUntil&&idleIds.length&&(scape?.canVoice?.(now)??true)){
        const id=idleIds[idleTurn++%idleIds.length],wary=alarms.get(id);
        if(now>=idleDue.get(id)&&pause(id)<1e6&&!(wary&&now-wary.seen<8)){
          const call=callWildlife([id],0,s,world,lastShore,waterY,agl);
          idleDue.set(id,now+(call?pause(id):random(2,5)));
          if(call)wildlifeUntil=now+call.duration+.6;
        }
      }
      // Approach alarm. An animal that calls at an eagle does so as it comes
      // close, without waiting for its usual turn, in the way of its kind: a
      // flock of geese honks over itself and settles, a loon gives a tremolo
      // or two and dives, a marmot whistles once and is gone. Each encounter
      // is decided afresh; a new encounter begins after 20 seconds away or
      // with animals well apart from the last ones.
      if(now>=alarmCheck){
        alarmCheck=now+.3;
        let voiced=false;
        const answer=(id,near,manner,reach,gain,clip)=>{
          const state=alarms.get(id)||alarms.set(id,{seen:-Infinity,due:0,bouts:0,left:0,calls:false,x:0,z:0}).get(id);
          // A new encounter: back after 20 seconds away, or a different group
          // of animals (the nearest one jumps by more than 180 m).
          if(now-state.seen>20||Math.hypot(near.x-state.x,near.z-state.z)>180){
            state.bouts=state.left=0;state.calls=Math.random()<manner.chance;state.due=now;
          }
          state.seen=now;state.x=near.x;state.z=near.z;
          if(!state.calls||now<state.due||voiced)return;
          if(!state.left){
            if(state.bouts>=manner.bouts)return;
            state.bouts++;state.left=Math.round(between(manner.clips));
          }
          const range=manner.range??clamp(reach*.45,40,130);
          const d=Math.hypot(s.x-near.x,s.y-near.y,s.z-near.z),close=1-clamp((d-.2*range)/(.8*range),0,1);
          const length=buffers.get(clip)?.duration||2;
          if(voice(clip,gain*(.62+.38*close),0,14000,{...near,reach,gain},true)){
            state.left--;
            state.due=now+(state.left?Math.max(.8,length+between(manner.gap)):length+between(manner.rest));
            wildlifeUntil=Math.max(wildlifeUntil,now+Math.min(length,1.4)+.2);
            voiced=true;
          }
        };
        for(const id of alarmIds){
          const [,reach,gain]=species[id],manner=timingOf(id).alarm;
          const near=world.wildlife?.nearest(id,s,manner.range??clamp(reach*.45,40,130));
          if(near)answer(id,near,manner,reach,gain,id);
        }
        for(const id of localMammals){
          const manner=timingOf(id).alarm;
          if(!manner)continue;
          const [reach,gain]=calls[id],actor=world.wildlife?.land?.caller(id,s,manner.range??120);
          if(actor)answer(id,{x:actor.x,y:actor.y,z:actor.z,actor},manner,reach,gain,'land-'+id);
        }
      }
    }
    return {setEnabled,update,resetEncounters,callEagle,output:master};
  };
})();
