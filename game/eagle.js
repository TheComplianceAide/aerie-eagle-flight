// Anatomical shell and feather rig for a 2.2 m bald eagle, facing -Z.
// Each shell vertex retains its photographic coordinates as the skeleton moves it.
window.makeEagle = function makeEagle(THREE) {
  const object = new THREE.Group();
  object.name = 'Bald eagle';
  const rig = new THREE.Group();
  object.add(rig);
  const bones = [];
  const reference = new Map();
  const span = 2.2;
  const length = span * 763 / 2003;
  const center = .44;
  const zAt = v => (v - center) * length;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function smooth(a, b, v) {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function sample(points, v) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      if (v <= b[0]) return a[1] + (b[1] - a[1]) * smooth(a[0], b[0], v);
    }
    return points[points.length - 1][1];
  }
  function bone(name, parent, x, y, z) {
    const b = new THREE.Bone();
    b.name = name;
    const at = new THREE.Vector3(x, y, z);
    b.position.copy(at);
    if (parent) b.position.sub(reference.get(parent));
    reference.set(b, at);
    b.userData.index = bones.length;
    bones.push(b);
    (parent || rig).add(b);
    return b;
  }
  const chest = bone('Thorax', null, 0, 0, 0);
  const neckBase=bone('Cervical base',chest,0,.012,zAt(.325));
  const neck=bone('Neck',neckBase,0,.019,zAt(.226));
  const rudder = bone('Tail base', chest, 0, -.004, zAt(.66));
  const tailRays=Array.from({length:12},(_,i)=>{
    const side=(2*i-11)/11;
    return {side,ray:bone('Rectrix '+(i+1),rudder,side*.018,-.003,zAt(.69))};
  });
  const wings = [-1, 1].map(sign => {
    const shoulder = bone('Shoulder ' + sign, chest, sign * .093, .015, zAt(.33));
    const elbow = bone('Elbow ' + sign, shoulder, sign * .316, .031, zAt(.403));
    const wrist = bone('Carpus ' + sign, elbow, sign * .625, .022, zAt(.278));
    const fan = Array.from({length: 6}, (_, i) =>
      bone('Primary fan ' + sign + '/' + i, wrist, sign * .714, .014, zAt(.29 + i * .033)));
    const alula=bone('Alula '+sign,wrist,sign*.634,.032,zAt(.214));
    return {sign, shoulder, elbow, wrist, fan, alula, wristLoad:0, tipLoad:0, bend:0, bendRate:0};
  });
  // Body radii and wing sections are expressed in physical metres. The head,
  // breast, mantle and tail overlap in plan but have different volumes.
  const radiusProfile = [[0,.003],[.034,.016],[.07,.034],[.13,.058],[.20,.077],
    [.265,.088],[.33,.123],[.44,.151],[.57,.145],[.66,.117],[.73,.064],[.775,0],[1,0]];
  const depthProfile = [[0,.001],[.045,.020],[.10,.044],[.155,.059],[.205,.064],[.26,.061],
    [.35,.087],[.47,.105],[.57,.097],[.67,.065],[.75,.018],[.79,0],[1,0]];
  const frontProfile = [[0,.25],[.15,.265],[.26,.25],[.42,.219],[.59,.208],[.78,.19],[.95,.13],[1.12,.19]];
  const rearProfile = [[0,.67],[.16,.693],[.33,.696],[.52,.674],[.74,.609],[.89,.563],[1.1,.405]];
  const skullProfile=[
    [.049,.014,.029,.014,.014],[.073,.025,.028,.024,.023],[.097,.039,.028,.044,.037],
    [.130,.056,.028,.057,.050],[.174,.067,.028,.060,.055],[.209,.063,.023,.060,.057],
    [.244,.055,.017,.058,.056],[.273,.058,.012,.059,.055],[.304,.076,.008,.055,.051]
  ];
  const skullProfiles=[1,2,3,4].map(k=>skullProfile.map(p=>[p[0],p[k]]));
  // A flying eagle carries its head about level with its back. Lift the skull,
  // its feathers and the bill together, fading out along the neck.
  const headLift=v=>.037*(1-smooth(.20,.36,v));
  // The photographed skin is cut under the skull. Draw that cut in under the
  // cheeks and chin so no flat face or loose flap shows around the throat.
  const neckPinch=(x,v)=>1-.32*(1-smooth(.255,.355,v))*(1-smooth(.108,.150,Math.abs(x)));
  function anatomy(u, v, edgeFade) {
    const x = (u - .5) * span, ax = Math.abs(x);
    const radius = sample(radiusProfile, v);
    const round = radius > 0 ? Math.pow(Math.max(0, 1 - (ax / radius) ** 2), .65) : 0;
    const trunk = round * sample(depthProfile, v);
    const front = sample(frontProfile, ax), rear = sample(rearProfile, ax);
    const chord = clamp((v - front) / (rear - front), 0, 1);
    const arm = 1 - smooth(.49, 1.06, ax);
    const airfoil = Math.pow(Math.sin(Math.PI * Math.pow(chord, .72)), .70);
    const wing = smooth(.03, .15, ax) * (1 - smooth(.69, .755, v));
    const rootRise = .019 * Math.sin(clamp(ax / 1.1, 0, 1) * Math.PI);
    // Arch the outer flight feathers around the wrist. The forward
    // primaries bend more sharply than the shorter, sheltered inner ones.
    // Both skins and the contour rows must meet on the same curved edge.
    const reach=clamp((ax-.747)/.35,0,1);
    const sweepBack=smooth(.16,.49,v);
    const tipFlex=reach*reach*(.091-.062*sweepBack)-.014*smooth(.49,.81,ax);
    const tailCamber = -.021 * smooth(.61, .99, v) + .022 * Math.abs(x) * smooth(.67, .83, v);
    const sweep = wing * (rootRise + tipFlex - .017 * chord * chord) + tailCamber;
    const cranialRise = .026 * (1 - smooth(.20, .34, v)) * (.38 + .62 * round) * (1 - smooth(.080,.103,ax));
    const hook = -.019 * (1 - smooth(.0, .037, v));
    const seamInset=.017*(1-smooth(.25,.32,v))*(1-smooth(.070,.106,ax));
    const top = sweep - seamInset + cranialRise + hook + trunk + wing * airfoil * (.012 + arm * .032) * edgeFade;
    let bottom = sweep + cranialRise + hook - trunk * 1.15 - wing * airfoil * (.003 + arm * .021) * edgeFade;
    const throat=(1-smooth(.253,.43,v))*(1-smooth(.090,.130,ax));
    if(throat>0){
      const chin=sample(skullProfiles[1],v)-.84*sample(skullProfiles[3],v)+headLift(v);
      bottom+=Math.max(0,chin-bottom)*throat;
    }
    // The flanks end squarely beside the tail. Thin them so that end is not a wall.
    const vent=smooth(.615,.690,v)*smooth(.045,.080,ax)*(1-smooth(.135,.170,ax));
    bottom+=(top-.006-bottom)*.85*vent;
    const taper=smooth(.575,.735,v)*(1-smooth(.11,.17,ax));
    bottom+=Math.max(0,top-.022-bottom)*.82*taper;
    return {x:x*neckPinch(x,v), bindX:x, z:zAt(v), top, bottom};
  }
  function influences(x, v) {
    const ax = Math.abs(x), wing = wings[x < 0 ? 0 : 1];
    const result = new Map();
    function add(bone, amount) {
      if (amount > 0) result.set(bone.userData.index, (result.get(bone.userData.index) || 0) + amount);
    }
    const tailWidth=.17+.14*smooth(.66,.785,v);
    const tail=smooth(.62,.76,v)*(1-smooth(tailWidth,tailWidth+.068,ax));
    const head=(1-smooth(.192,.272,v))*(1-smooth(.085,.116,ax));
    const collar=(1-head)*(1-smooth(.262,.369,v))*(1-smooth(.077,.121,ax));
    const wingPortion = smooth(.060, .196, ax) * (1 - smooth(.681, .733, v)) * (1-head-collar) * (1 - tail);
    const intoElbow = smooth(.222, .418, ax);
    const intoWrist = smooth(.494, .723, ax);
    const primary = smooth(.710, .94, ax);
    add(chest, Math.max(0,1-tail-head-collar-wingPortion));
    add(neck, head);
    add(neckBase,collar);
    if(tail>0){
      const bearing=Math.atan2(x,Math.max(.025,zAt(v)-zAt(.625)));
      const ray=(clamp(bearing/.96,-1,1)+1)*5.5;
      const i=Math.min(10,Math.floor(ray)),part=ray-i;
      add(tailRays[i].ray,tail*(1-part));add(tailRays[i+1].ray,tail*part);
    }
    add(wing.shoulder, wingPortion * (1 - intoElbow));
    add(wing.elbow, wingPortion * intoElbow * (1 - intoWrist));
    add(wing.wrist, wingPortion * intoWrist * (1 - primary));
    // From the carpus, each slotted primary points in a slightly different
    // direction. The remiges can flex and separate during the recovery stroke.
    const primaryAngle = Math.atan2((v - .315) * length, Math.max(.035, ax - .632));
    const ray = clamp((primaryAngle + .46) / 1.22, 0, 1) * (wing.fan.length - 1);
    const lower = Math.floor(ray), upper = Math.min(lower + 1, wing.fan.length - 1);
    add(wing.fan[lower], wingPortion * primary * (upper === lower ? 1 : upper - ray));
    if (upper !== lower) add(wing.fan[upper], wingPortion * primary * (ray - lower));
    const strongest = [...result.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = strongest.reduce((sum, entry) => sum + entry[1], 0);
    while (strongest.length < 4) strongest.push([0, 0]);
    return {index:strongest.map(entry => entry[0]), weight:strongest.map(entry => entry[1] / total)};
  }
  // Wing bones fold the elbow against the flank and return the carpus toward
  // the shoulder. A corrective shape keys the vanes into overlapping tracts
  // once those joints approach one another, as on a closed avian wing.
  const closedRotation=new Map();
  for(const {sign,shoulder,elbow,wrist,fan} of wings){
    closedRotation.set(shoulder,new THREE.Euler(.14,-sign*1.15,sign*.15,'YZX'));
    closedRotation.set(elbow,new THREE.Euler(0,sign*2.20,-sign*.11,'YZX'));
    closedRotation.set(wrist,new THREE.Euler(-.12,-sign*2.54,-sign*.19,'YZX'));
    fan.forEach((b,i)=>{
      const line=i/(fan.length-1);
      closedRotation.set(b,new THREE.Euler(.025-.045*line,-sign*(.55-line)*.34,sign*(line-.45)*.13,b.rotation.order));
    });
  }
  // In a stoop the humerus lies back, the forearm and hand fold forward and
  // back again and the fingers close: a teardrop with the wrists widest.
  const stoopRotation=new Map();
  for(const {sign,shoulder,elbow,wrist,fan} of wings){
    stoopRotation.set(shoulder,new THREE.Euler(.30,-sign*1.30,-sign*.05,'YZX'));
    stoopRotation.set(elbow,new THREE.Euler(0,sign*1.66,-sign*.08,'YZX'));
    stoopRotation.set(wrist,new THREE.Euler(-.08,-sign*2.19,sign*.08,'YZX'));
    fan.forEach((b,i)=>{
      const line=i/(fan.length-1);
      stoopRotation.set(b,new THREE.Euler(.35*(1-.58*line),-sign*(.5-line)*.55,0,b.rotation.order));
    });
  }
  function bindInPose(rotations){
    const posed=new Map();
    return bones.map(b=>{
      const r=rotations.get(b),m=r?new THREE.Matrix4().makeRotationFromEuler(r):new THREE.Matrix4();
      m.setPosition(b.position);
      if(posed.has(b.parent))m.premultiply(posed.get(b.parent));
      posed.set(b,m);
      const p=reference.get(b);
      return m.clone().multiply(new THREE.Matrix4().makeTranslation(-p.x,-p.y,-p.z));
    });
  }
  const bindInFold=bindInPose(closedRotation),bindInStoop=bindInPose(stoopRotation);
  const featherMeshes=[];
  const foldedLeading=[[.08,-.139],[.22,-.139],[.39,-.115],[.58,-.067],[.76,.021],[.90,.129],[1.10,.305]];
  const foldedTrailing=[[.08,.170],[.22,.187],[.39,.211],[.58,.246],[.76,.296],[.90,.343],[1.10,.383]];
  const mantleWidth=[[-.14,.122],[-.080,.153],[.0,.170],[.09,.158],[.17,.135],[.25,.113],[.337,.078],[.39,.045]];
  const mantleDepth=[[-.14,.090],[-.075,.115],[.0,.123],[.09,.112],[.17,.082],[.25,.048],[.33,.028],[.39,.015]];
  function addFoldShape(g,firstRemex=Infinity,endRemex=Infinity){
    const {position,skinIndex,skinWeight,normal}=g.attributes;
    const foldedPosition=new Float32Array(position.array.length);
    const point=new THREE.Vector3(),target=new THREE.Vector3(),mat=new THREE.Matrix4();
    const skinned=(poses,i)=>{
      mat.elements.fill(0);
      for(let j=0;j<4;j++){
        const m=poses[skinIndex.array[i*4+j]],weight=skinWeight.array[i*4+j];
        if(!weight)continue;
        for(let k=0;k<16;k++)mat.elements[k]+=m.elements[k]*weight;
      }
      return mat;
    };
    for(let i=0;i<position.count;i++){
      point.fromBufferAttribute(position,i);
      const ax=Math.abs(point.x),v=point.z/length+center;
      // Long secondaries reach the tail in plan view, but are bound
      // to the arm and must close against the flank with their shafts.
      const remex=i>=firstRemex&&i<endRemex;
      const w=smooth(.083,.185,ax)*(remex?1:1-smooth(.69,.75,v));
      if(w>.00001){
        const chord=clamp((v-sample(frontProfile,ax))/(sample(rearProfile,ax)-sample(frontProfile,ax)),0,1);
        // Closed secondaries lie side by side along the flank, innermost on top
        // and rearmost: without that spread they all fuse into one flat sheet.
        const armVane=remex&&i<firstRemex+2*14*12*7;
        const z=sample(foldedLeading,ax)+(sample(foldedTrailing,ax)-sample(foldedLeading,ax))*chord
          +(armVane?.17*(.40-ax):0);
        const arch=.47+.99*(1-chord)+.19*smooth(.31,.92,ax);
        const h=point.y-anatomy(.5+point.x/span,v,1).top;
        // Offset each covert row from the underlying primary and secondary vanes.
        const overlay=.009*(1-smooth(.28,.87,ax));
        // The raised tips lie flat in the closed wing.
        const coat=overlay+(remex?clamp(h,-.008,.011):h)
          +(armVane?-.0007*(Math.floor((i-firstRemex)/84)%14-6.5)+.0014*((i-firstRemex)%7/3-1):0);
        const a=Math.sin(arch),b=Math.cos(arch);
        target.set(Math.sign(point.x)*(sample(mantleWidth,z)+coat)*a,
          (sample(mantleDepth,z)+coat)*b+.008-.031*smooth(.15,.37,z),z);
        target.applyMatrix4(skinned(bindInFold,i).invert());point.lerp(target,w);
      }
      const rectrix=remex?0:smooth(.655,.810,v)*(1-smooth(.27,.34,ax));
      point.x*=1-.61*rectrix;
      point.z+=.012*rectrix;
      point.toArray(foldedPosition,i*3);
    }
    const closedGeometry=new THREE.BufferGeometry();
    closedGeometry.setAttribute('position',new THREE.BufferAttribute(foldedPosition,3));
    closedGeometry.setIndex(g.index);closedGeometry.computeVertexNormals();
    // A second shape for the stoop: the folded arm presses its vanes in against
    // the flank. Drawn in the stoop pose itself and carried back to rest, so no
    // vane can turn inside out; the tail fan stays with its own bones.
    const stooped=position.array.slice();
    for(let i=0;i<Math.min(endRemex,position.count);i++){
      point.fromBufferAttribute(position,i);
      const w=smooth(.083,.185,Math.abs(point.x))*(1-smooth(.69,.75,point.z/length+center));
      if(w<=.00001)continue;
      // The arm's trailing edge slides in under the coverts so that only the
      // primary tips stand out behind it.
      const hand=i>=firstRemex+2*14*12*7&&i<endRemex;
      if(!hand)point.z-=.3*w*Math.max(0,point.z-(.43-center)*length);
      target.copy(point).applyMatrix4(skinned(bindInStoop,i));
      target.x-=Math.sign(target.x)*Math.max(0,Math.abs(target.x)-.09)*.24*w;
      target.applyMatrix4(mat.invert()).toArray(stooped,i*3);
    }
    g.morphAttributes.position=[closedGeometry.attributes.position,new THREE.BufferAttribute(stooped,3)];
    // Keep the contour vanes' authored normal at their unmoved head and neck.
    for(let i=0;i<position.count;i++){
      const ax=Math.abs(position.getX(i)),v=position.getZ(i)/length+center;
      if(ax<.084||v>.75)closedGeometry.attributes.normal.setXYZ(i,normal.getX(i),normal.getY(i),normal.getZ(i));
    }
    g.morphAttributes.normal=[closedGeometry.attributes.normal,normal];
  }
  // The coverts and hackles have their own shafts and vanes. They share the
  // shell's skeleton, so their roots stay planted throughout a turn or stroke.
  const featherTime={value:0}, featherWind={value:1}, separatedFlow={value:0};
  const featherLoads={value:new THREE.Vector2()}, napeTwist={value:new THREE.Vector2()};
  // How far the free ends of the left and right primaries are bowed upward.
  const primaryFlex={value:new THREE.Vector2()};
  // Driven by eagle-motion.js: turbulence, sideslip airflow, plumage fluff, and
  // per-eye nictitating membrane (x,y) and eyelid (z,w) closure.
  const featherTurb={value:0}, featherSlip={value:0}, featherFluff={value:0}, eyeLids={value:new THREE.Vector4()};
  let featherAtlas;
  function contourAtlas(){
    if(!featherAtlas){
      featherAtlas=new THREE.TextureLoader().load('eagle-contours.webp');
      featherAtlas.colorSpace=THREE.SRGBColorSpace;featherAtlas.anisotropy=8;
    }
    return featherAtlas;
  }
  function addContourFeathers(skeleton) {
    const positions=[], normals=[], uv=[], indices=[], skinIndices=[], skinWeights=[], aero=[], colors=[];
    let seed=682197;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    function surface(x,v,white,pale){
      function height(x,v){
        // Tail coverts lie out over the rectrices where the body ends beneath them.
        if(pale)return Math.max(anatomy(.5+x/span,v,1).top,.004-.55*x*x-.007*smooth(.73,.83,v));
        if(!white)return anatomy(.5+x/span,v,1).top;
        const radius=sample(skullProfiles[0],v), height=sample(skullProfiles[2],v);
        const crown=sample(skullProfiles[1],v)+height*Math.sqrt(Math.max(.002,1-(x/radius)**2));
        const shoulder=anatomy(.5+x/span,v,1).top;
        return crown+(Math.max(crown,shoulder+.0005)-crown)*smooth(.222,.29,v)+headLift(v);
      }
      const dx=.00035,dv=dx/length;
      const sx=(height(x+dx,v)-height(x-dx,v))/(2*dx);
      const sz=(height(x,v+dv)-height(x,v-dv))/(2*dx);
      return {point:new THREE.Vector3(white?x:x*neckPinch(x,v),height(x,v),zAt(v)),
        normal:new THREE.Vector3(-sx,1,-sz).normalize()};
    }
    // pale: a white feather rooted on the body; raise: how far a tract rides
    // above the one below; tone: how dark that tract is on a living bird.
    // round: stop sampling the vane before its painted point and end it in an arc.
    function feather(path, white, wing=false, anchor=null, {pale=false,raise=0,tone=1,round=0,fray=0,margin=0,smoothSides=false}={}){
      const atlasCell=(white||pale?4:0)+Math.floor(random()*4);
      // Neighbours share their wear, so a bird is mottled in patches rather
      // than evenly tiled. Each feather also leans a little warm or cool.
      const home=path(0,0);
      const patch=Math.sin(home.x*41+3.1*Math.sin(home.v*29))*Math.sin(home.v*47+2.2*Math.sin(home.x*23));
      const phase=random()*6.283, variation=white||pale?1.08+.10*random():tone*(.80+.30*random())*(1+.20*patch);
      const warmth=white||pale?0:.055*(random()-.45)+.035*patch;
      const amplitude=(white?.0020:wing?.0027:.0023)*(.65+.65*random());
      const start=positions.length/3;
      const rows=8, cols=5;
      for(let i=0;i<=rows;i++){
        const t=i/rows;
        for(let j=0;j<=cols;j++){
          const a=j/cols*2-1;
          let {x,v}=path(t,a);
          if(round)v-=round*a*a*t*t*t;
          const {point,normal}=surface(x,v,white,pale);
          // Lift the centre of each overlapping wing covert. Its normal
          // rolls across the shaft, including where the tract changes
          // from running aft on the arm to running outward on the hand.
          if(wing&&!anchor){
            const epsilon=.01,plus=path(t,a+epsilon),minus=path(t,a-epsilon);
            const across=new THREE.Vector3(plus.x-minus.x,0,(plus.v-minus.v)*length).normalize();
            const roll=(.07+.12*t)*a;
            normal.addScaledVector(across,roll).normalize();
          }
          const arch=(1-a*a)*(.0006+.0011*t);
          const liftAtTip = amplitude*(white?1.4:1.65);
          let lift=white?-.0039+.0041*t+t*t*liftAtTip+arch*.25:-.0024+.0027*t+t*t*liftAtTip+arch*(wing?1.3:.60);
          if(white){
            const orbit=Math.hypot((point.z-zAt(.140))/.026,(point.y-headLift(.140)-.047)/.020);
            lift-=.008*(1-smooth(.70,1.18,orbit))*smooth(.48,.75,Math.abs(x)/sample(radiusProfile,v));
          }
          point.addScaledVector(normal,lift+raise*(.45+.55*t));
          if(!white){
            const collar=(1-smooth(.32,.38,v))*(1-smooth(.06,.14,Math.abs(x)));
            point.y-=.007*collar;
          }
          positions.push(...point.toArray());normals.push(...normal.toArray());
          const weights=anchor?{index:[anchor.userData.index,0,0,0],weight:[1,0,0,0]}:influences(x,v);
          skinIndices.push(...weights.index);skinWeights.push(...weights.weight);
          // smoothSides samples inside the painted vane: the outline is then the
          // geometry's own, without the ragged print at its sides.
          uv.push((atlasCell+.5+.492*a*(smoothSides?.70:1))/8,.004+.992*(1-t*(round?.70:1)));
          // The exposed tips flex. The covered proximal vane stays against the skin.
          // A negative fourth value is the strength of a brown feather's pale margin.
          aero.push(t*t,phase,amplitude,white?smooth(.13,.25,v):pale?-2:-margin);
          // A worn feather is bleached and ragged toward its end.
          // The row ahead shades the root of every brown vane.
          const shade=variation*(white?.94+.08*t:pale?.86+.14*t:.72+.30*smooth(.10,.62,t))*(1+fray*smooth(.62,1,t)*(.55+.45*a*a));
          colors.push(shade*(1+warmth),shade,shade*(1-1.4*warmth));
          if(i<rows&&j<cols){
            const k=start+i*(cols+1)+j;
            indices.push(k,k+cols+1,k+1,k+1,k+cols+1,k+cols+2);
          }
        }
      }
    }
    // Crown and nape feather tracts follow the curvature of the skull and
    // spread over the shoulder seam as the neck widens.
    function bodyRow(v0, count, white, halfWidth, featherLength, offset, look, scatter=0){
      for(let i=0;i<count;i++){
        const a0=-1.28+(i+.5+offset+(random()-.5)*(white?.76:.26))/count*2.56;
        const vRoot=v0+(random()-.5)*(white?.025:.008);
        const size=featherLength*(white?.72+.52*random():.90+.22*random())*(1+scatter*(random()-.55)), w=halfWidth*(white?.80+.36*random():.98+.12*random());
        const splay=white? .12*Math.sin(a0*1.8)+.04*Math.sin(vRoot*42)+(random()-.5)*.06 :
          .04*Math.sin(a0*2)+(random()-.5)*.13;
        // vee: feathers beside the spine stop short of the middle ones.
        const reach=size*(1-(look?.vee||0)*Math.pow(Math.min(1,Math.abs(a0)/1.1),1.3));
        feather((t,side)=>{
          const v=vRoot+t*reach;
          const radius=sample(white?skullProfiles[0]:radiusProfile,v);
          const angle=a0*(look?.spread||1)+t*splay+side*w/Math.max(.04,radius);
          return {x:radius*Math.sin(clamp(angle,-1.52,1.52)),v};
        },white,false,null,look);
      }
    }
    // Fine skull feathers lie flat. The nape carries loosely overlapping hackles
    // whose long tips part over the scapulars when the head swivels.
    for(let r=0;r<6;r++){
      const f=r/5;
      bodyRow(.146+r*.0167,Math.round(10+f*8),true,.0030+f*.0026,.039+.038*f,(random()-.5)*.95,{smoothSides:true});
    }
    for(let r=0;r<9;r++){
      const f=r/8;
      bodyRow(.31+r*.036,Math.round(13+Math.sin(f*Math.PI)*6),false,.0085+.003*Math.sin(f*Math.PI),.054+.032*f,(r%2?.25:-.25)+(random()-.5)*.1,
        {round:.020+.012*f,margin:.45,tone:.96+.08*f});
    }
    // White hackles run back over the brown mantle in a ragged bib, so the
    // head joins the body without a ruled edge.
    bodyRow(.250,15,true,.0046,.062,0,{raise:.0022,vee:.30,spread:.62,smoothSides:true,round:.022});
    bodyRow(.274,12,true,.0050,.064,.45,{raise:.0028,vee:.55,spread:.55,smoothSides:true,round:.018});
    // A few long, lanceolate tips break the point of the V into separate ends.
    bodyRow(.290,13,true,.0034,.056,.20,{raise:.0030,vee:.75,spread:.45},.9);
    // Wear and age run over the wing in blotches that cross the covert rows, so
    // no row reads as one band. Hashed apart from the shared random sequence.
    const grain=n=>{const x=Math.sin(n*91.7+17.3)*43758.5453;return x-Math.floor(x);};
    const blotch=(x,row,side)=>Math.sin(x*21+row*2.3+side*2.1)*Math.sin(x*8.3-row*1.7+side*.9);
    // Coverts grow from short marginals on the leading edge to long median
    // feathers. Rows: distance aft of the edge, length, half width, count, tone.
    const coverts=[[.006,.056,.0112,40,.78],[.038,.066,.0130,34,.88],
      [.082,.080,.0154,28,.98],[.136,.098,.0182,23,1.06]];
    for(const side of [-1,1]){
      for(const [k,[aft,reach,half,count,tone]] of coverts.entries()){
        for(let i=0;i<count;i++){
          // Alternate rows are offset by half a feather, as shingles are laid.
          const root=.105+(i+.25+.5*(k%2)+(random()-.5)*.16)*.655/count;
          const start=sample(frontProfile,root)+aft+(random()-.5)*.004;
          const width=half*(.95+.12*random()), extent=reach*(.93+.14*random());
          const sweep=.012+root*.073+(random()-.5)*.004;
          const key=side*(aft*1000+i);
          const patchy=1+.09*blotch(root,aft*22,side)+.08*(grain(key+7)-.5);
          feather((t,a)=>({x:side*(root+sweep*t)+a*width,
            v:start+t*extent-a*side*width*.40/length}),false,true,null,
            {tone:tone*patchy,round:reach*.30,margin:[.30,.48,.82,.92][k]*(.40+1.1*grain(key+9)),fray:.05});
        }
      }
    }
    // Long scapulars drape from each shoulder over the wing root. They carry
    // the width of the back into the wing instead of leaving a narrow body.
    for(const side of [-1,1]){
      for(let row=0;row<3;row++){
        for(let i=0;i<6;i++){
          const root=.030+(i+.5+(row%2)*.5+(random()-.5)*.4)*.024;
          const start=.312+row*.052+root*.22+(random()-.5)*.006;
          const extent=.130+.010*random(), width=.0200+.002*random();
          feather((t,a)=>({x:side*(root+t*(.014+.20*root)+.016*t*t)+a*width,
            v:start+t*extent-a*side*width*.30/length}),false,true,null,
            {raise:.0048-.0010*row,tone:.90+.07*row,round:.036,margin:.75});
        }
      }
    }
    // White upper tail coverts begin under the last brown rump feathers and
    // lie flat over the roots of the rectrices in three even, rounded tiers.
    for(const [v0,count,across,reach] of [[.648,7,.128,.090],[.684,6,.112,.094],[.718,5,.084,.096]]){
      for(let i=0;i<count;i++){
        const x0=((i+.5+(random()-.5)*.10)/count-.5)*across;
        const start=v0+(random()-.5)*.003+1.9*x0*x0, extent=reach*(.95+.10*random());
        feather((t,a)=>({x:x0*(1+.24*t)+a*.0146,v:start+t*extent}),false,false,null,
          {pale:true,raise:-.0004,round:.044,smoothSides:true});
      }
    }
    // The greater coverts bridge the mantle and the long flight feathers: two
    // even rows, their ends following the line of the trailing edge behind.
    for(const side of [-1,1]){
      for(let i=0;i<15;i++){
        const root=.141+i*.038, sweep=.016+.068*root;
        const start=sample(rearProfile,root+sweep)-.262+.004*random();
        const extent=.112+.006*random(), width=.0222+.0015*random();
        const key=side*(500+i);
        feather((t,a)=>({x:side*(root+t*sweep)+a*width,
          v:start+t*extent-a*side*width*.47/length}),false,true,null,
          {tone:.94*(1+.07*blotch(root,4.2,side)+.08*(grain(key+7)-.5)),round:.038,margin:.8,fray:.05,raise:.0034});
      }
      for(let i=0;i<20;i++){
        const key=side*(900+i),root=.135+i*.0280,sweep=.020+.052*root;
        const start=sample(rearProfile,root+sweep)-.200+.005*(grain(key+2)-.5);
        const extent=.112+.008*grain(key+4),width=.0172+.0012*grain(key+6);
        feather((t,a)=>({x:side*(root+t*sweep)+a*width,
          v:start+t*extent-a*side*width*.45/length}),false,true,null,
          {raise:.0056+.0006*grain(key+10),tone:1.04*(1+.08*(grain(key+12)-.5)),round:.036,margin:1,fray:.05});
      }
    }
    // Three overlapping thumb feathers pivot from the leading edge of each hand.
    for(const {sign,alula} of wings){
      for(let i=0;i<3;i++){
        const reach=.098-i*.014;
        feather((t,a)=>({x:sign*(.634+t*reach),
          v:.216+i*.012+t*(.013+i*.007)+a*.009/length}),false,true,alula);
      }
    }
    // A shorter staggered row sweeps over the roots of the primaries.
    // The same contour atlas supplies light and dark edges on both wings.
    for(const side of [-1,1])for(let i=0;i<10;i++){
      const r=i/9,start=.230+.247*r;
      const root=.681-.091*r*r,reach=.162-.05*r+.014*random();
      const width=.020+.002*random();
      feather((t,a)=>({
        x:side*(root+reach*t-.013*t*t*a*a),
        v:start+.074*r*t+a*width/length
      }),false,true,null,{tone:.72,margin:.45});
    }
    const geo=new THREE.BufferGeometry();
    for(const [name,values,size] of [['position',positions,3],['normal',normals,3],['uv',uv,2],
      ['color',colors,3],['aero',aero,4],['skinWeight',skinWeights,4]]){
      geo.setAttribute(name,new THREE.Float32BufferAttribute(values,size));
    }
    geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(skinIndices,4));geo.setIndex(indices);
    const atlas=contourAtlas();
    const material=new THREE.MeshStandardMaterial({map:atlas,alphaTest:.36,alphaToCoverage:true,
      vertexColors:true,side:THREE.DoubleSide,roughness:.69,bumpMap:atlas,bumpScale:.00021});
    material.userData.flightPlumage=true;
    material.defines.AERIE_CONTOUR_ATLAS=1;
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{featherTime,featherWind,separatedFlow,featherLoads,napeTwist,featherTurb,featherSlip,featherFluff});
      shader.vertexShader=shader.vertexShader.replace('#include <common>',
        '#include <common>\nvarying vec3 aerieVane; attribute vec4 aero; uniform float featherTime,featherWind,separatedFlow,featherTurb,featherSlip,featherFluff; uniform vec2 featherLoads,napeTwist;')
        .replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
        // Bend the normal as well as the vane: its reflection changes as the tip peels.
        float sideLoad=mix(featherLoads.x,featherLoads.y,step(0.,position.x));
        float outerCovert=smoothstep(.12,.28,abs(position.x))*smoothstep(-.15,.07,position.z);
        float reverseFlow=clamp(separatedFlow+.53*max(0.,sideLoad),0.,1.);
        float scapular=smoothstep(.066,.10,abs(position.x))*(1.-smoothstep(.20,.33,abs(position.x)))
          *smoothstep(-.14,-.074,position.z)*(1.-smoothstep(.12,.20,position.z));
        float eddy=sin(featherTime*2.1+position.z*36.+aero.y*.58)
          +.51*sin(featherTime*3.7+position.x*17.-position.z*12.)+.24*sin(featherTime*8.3+aero.y);
        float caught=scapular*smoothstep(.94,1.54,eddy+.34*abs(sideLoad))*clamp(featherWind-.31,0.,1.2);
        objectNormal.z-=aero.x*(outerCovert*reverseFlow*.19+caught*.15);`)
        // After the closed-wing shape, which would otherwise cancel all of this on a perch.
        .replace('#include <morphtarget_vertex>',`#include <morphtarget_vertex>
        float wave=sin(featherTime*6.8-position.z*30.+position.x*15.+aero.y*.43);
        float flutter=sin(featherTime*12.3+aero.y+position.x*28.);
        float gust=sin(featherTime*2.85-position.z*61.+position.x*17.);
        float agitation=featherWind*(.25+.60*abs(sideLoad)*outerCovert)*(1.+.4*featherTurb);
        float bend=aero.x*aero.z*(.45+.33*wave+.18*flutter+.21*gust)*agitation;
        float lifting=aero.x*(outerCovert*reverseFlow*(.008+.004*sin(featherTime*18.+aero.y))
          +caught*(.004+.005*aero.z/.003));
        float neckSide=clamp(position.x/.045,-1.,1.);
        float outside=max(0.,neckSide*napeTwist.x);
        aerieVane=vec3(aero.x,max(0.,-aero.w),normal.y-.40*normal.x*normal.x);
        float hackle=aero.x*max(0.,aero.w);
        // Crossflow lifts the windward feather edges; turbulence adds a fast,
        // uncorrelated ruffle; negative G and rousing float the whole plumage.
        float windward=max(0.,featherSlip*sign(position.x));
        float ruffle=featherTurb*sin(featherTime*23.+aero.y*3.1+position.x*41.)*sin(featherTime*7.3+position.z*53.);
        lifting+=aero.x*(windward*(.0025+.0015*sin(featherTime*15.+aero.y))+abs(ruffle)*.0016);
        // Nape hackles: gusts riffle them, crossflow raises the windward side.
        float hackleWind=featherTurb*(.0005+.0004*sin(featherTime*31.+aero.y*2.3+position.x*60.))+windward*.0008+featherFluff*.0010;
        transformed+=normal*(bend+lifting+hackle*(outside*.0016+abs(napeTwist.y)*.0012+hackleWind));
        transformed.z-=lifting*.31;
        transformed.x+=aero.x*aero.z*wave*.32*agitation+hackle*napeTwist.y*.0053;
        transformed.z+=hackle*(abs(napeTwist.y)*.0026-outside*.0020);
        // Erected plumage stands out from the body all round, each tip by its own amount.
        vec2 aerieOut=vec2(transformed.x,transformed.y-.012);
        aerieOut/=max(length(aerieOut),.02);
        float aerieTrunk=(1.-smoothstep(.15,.25,abs(position.x)))*smoothstep(-.145,-.085,position.z)*(1.-smoothstep(.10,.19,position.z));
        transformed.xy+=aerieOut*featherFluff*(.012*aerieTrunk+aero.x*(.006+.018*fract(aero.y*2.7)));
`);
      shader.fragmentShader='varying vec3 aerieVane;\n'+shader.fragmentShader.replace('#include <map_fragment>',
        `#include <map_fragment>
        {
          float melanin=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
          if(vMapUv.x<.5){
            diffuseColor.rgb=mix(vec3(melanin),diffuseColor.rgb,.52)*.90/(1.+8.5*max(0.,melanin-.052));
            // Each brown contour feather is bleached at its margin, so the
            // overlapping rows read as rows. across runs -1 to 1 over the vane.
            float across=(fract(vMapUv.x*8.)-.5)*2.03, along=sqrt(max(0.,aerieVane.x));
            float margin=smoothstep(.74,.97,along+.10*across*across)
              +.45*smoothstep(.62,.96,abs(across))*smoothstep(.45,.75,along);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.132,.098,.070),min(1.,margin)*.68*aerieVane.y);
          }else{
            diffuseColor.rgb=mix(vec3(.62,.615,.59),mix(vec3(melanin),diffuseColor.rgb,.55),.80);
            // A fourth value of -2 marks the upper tail coverts: the same cool
            // white as the fan, each vane told apart by its shaded edges.
            float coverWhite=step(1.5,aerieVane.y);
            float coverAcross=abs(fract(vMapUv.x*8.)-.5)*2.9;
            diffuseColor.rgb*=mix(vec3(1.),vec3(.87,.89,.91)*(1.-.14*smoothstep(.45,1.,coverAcross)),coverWhite);
            diffuseColor.rgb*=mix(.64,1.,smoothstep(-.10,.95,aerieVane.z));
          }
        }`);
      // Thin vanes transmit some skylight when viewed along their lower face.
      // This keeps the ivory fringe legible in grazing-angle shoulder views.
      shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        #ifdef AERIE_NIGHT
          // This term is not tied to any light, so at night it must stay faint.
          if(!gl_FrontFacing) reflectedLight.indirectDiffuse+=diffuseColor.rgb*mix(.015,.060,step(.50,vMapUv.x));
        #else
          if(!gl_FrontFacing) reflectedLight.indirectDiffuse+=diffuseColor.rgb*mix(.12,.54,step(.50,vMapUv.x));
        #endif`);
    };
    addFoldShape(geo);
    const mesh=new THREE.SkinnedMesh(geo,material);featherMeshes.push(mesh);
    mesh.name='Individual crown, neck, mantle and wing feathers';
    mesh.frustumCulled=false;rig.add(mesh);mesh.bind(skeleton,new THREE.Matrix4());
  }
  const legSkin=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.76});
  legSkin.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #ifdef USE_MAP
      if(vMapUv.y>=0.)diffuseColor.rgb*=texture2D(map,vMapUv).rgb;
      #endif`);
  };
  const sidePortrait=new THREE.TextureLoader().load('eagle-profile.webp');
  sidePortrait.colorSpace=THREE.SRGBColorSpace;sidePortrait.anisotropy=10;
  function buildShell(photo) {
    // Close the photographic skins under the hand. Individual primaries
    // continue past the joint and define the slotted outer silhouette.
    const columns = 195, rows = 75, stride = columns + 1;
    const canvas = document.createElement('canvas');
    canvas.width = stride; canvas.height = rows + 1;
    const context = canvas.getContext('2d', {willReadFrequently:true});
    context.drawImage(photo.image, 1, 1, columns - 1, rows - 1);
    const rgba = context.getImageData(0, 0, stride, rows + 1).data;
    const mask = new Float32Array(stride * (rows + 1));
    for (let i = 0; i < mask.length; i++) {
      // The rigid keratin bill has a separate upper hook and lower mandible.
      const v = Math.floor(i / stride)/rows, ax=Math.abs((i%stride/columns-.5)*span);
      // End the photographic skin under the rump. The long tail feathers
      // overlap from inside this volume and keep their own trailing edges.
      const afterRump=v>.684+.081*(1-smooth(.037,.084,ax));
      const cuff=.825-.106*smooth(.36,.64,v)+.015*Math.sin(98*v);
      const pastRemiges=ax>.16&&ax<.66&&v>.717-.079*smooth(.46,.754,ax)-.052;
      mask[i] = ax>cuff || afterRump || pastRemiges || (v < .252 && ax < sample(radiusProfile,v)+.017) ? 0 : rgba[i * 4 + 3] / 255;
    }
    const pos = [], uv = [], skinIndex = [], skinWeight = [];
    const upper = [], lower = [], seam = [];
    const threshold = .32;
    const cache = new Map();
    function vertex(a, b) {
      const key = a < b ? a * mask.length + b : b * mask.length + a;
      if (cache.has(key)) return cache.get(key);
      const fraction = a === b ? 0 : (threshold - mask[a]) / (mask[b] - mask[a]);
      const col = a % stride + (b % stride - a % stride) * fraction;
      const row = Math.floor(a / stride) + (Math.floor(b / stride) - Math.floor(a / stride)) * fraction;
      const u = clamp((col - .5) / (columns - 1), 0, 1);
      const v = clamp((row - .5) / (rows - 1), 0, 1);
      const form = anatomy(u, v, a === b ? 1 : .15);
      const bind = influences(form.bindX, v);
      const index = pos.length / 3;
      for (const y of [form.top, form.bottom - .0007]) {
        pos.push(form.x, y, form.z);
        uv.push(u, 1 - v);
        skinIndex.push(...bind.index);
        skinWeight.push(...bind.weight);
      }
      cache.set(key, index);
      return index;
    }
    function triangle(a, b, c) {
      const corners = [a, b, c], clipped = [], intersections = [];
      for (let i = 0; i < 3; i++) {
        const first = corners[i], next = corners[(i + 1) % 3];
        const inside = mask[first] >= threshold;
        if (inside) clipped.push(vertex(first, first));
        if (inside !== (mask[next] >= threshold)) {
          const edge = vertex(first, next);
          clipped.push(edge);
          intersections.push(edge);
        }
      }
      for (let i = 1; i + 1 < clipped.length; i++) {
        upper.push(clipped[0], clipped[i], clipped[i + 1]);
        lower.push(clipped[i + 1] + 1, clipped[i] + 1, clipped[0] + 1);
      }
      if (intersections.length === 2) {
        const [p, q] = intersections;
        seam.push(p, q, p + 1, q, q + 1, p + 1);
      }
    }
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < columns; j++) {
        const n = i * stride + j;
        triangle(n, n + stride, n + 1);
        triangle(n + 1, n + stride, n + stride + 1);
      }
    }
    // Secondary flight feathers overlap inboard from the wrist. Sample
    // the same cambered surface and bone weights as the photographic
    // wing so their roots disappear under the greater coverts in a fold.
    const remexStart=pos.length/3,remiges=[],wingWeb=[];
    // Their ends lie on one smooth curve. The innermost are short tertials that
    // lie along the flank, so the white tail comes out from under them cleanly.
    const trailing=[[.10,.668],[.17,.690],[.25,.707],[.38,.716],[.50,.711],[.60,.690],[.70,.655]];
    for(const sign of [-1,1])for(let i=0;i<14;i++){
      const start=pos.length/3,r=i/13,station=.133+.556*r;
      const kin=n=>{const x=Math.sin((i+1)*n*12.9898+sign*n*4.1414)*43758.5453;return x-Math.floor(x);};
      // Wear shortens a vane by a few millimetres, never enough to break the row.
      const tip=sample(trailing,station)+.009*(kin(3)-.5)-(i===(sign<0?5:8)?.009:0);
      const sweep=.036+.036*r+.003*(kin(5)-.5);
      // Width, the bend of the shaft, the round of the tip and the tilt of the vane.
      const half=.0332+.0026*kin(7),curl=.010*(kin(11)-.5),point=.0205+.006*kin(13),lean=.0016*(kin(17)-.5);
      for(let j=0;j<=11;j++)for(let k=0;k<=6;k++){
        const t=j/11,u=k/3-1;
        const width=half*(1-.13*smooth(.76,1.,t));
        const v=.416+(tip-.416)*t-(point*u*u+.010*u*u*u*u)*smooth(.74,1,t);
        const x=sign*(station-sweep*(1-t)+u*width+.006*t*(1-t)+curl*t*t);
        const body=anatomy(.5+x/span,v,1),bind=influences(x,Math.min(v,.615));
        // The inner web of each vane lies over its neighbour toward the body.
        const arch=.0040*(1-u*u)-.0022*u;
        const lift=smooth(.21,.52,t)*(.004+arch+.0004*Math.sin(i*2.1)+lean*u)-.006*(1-smooth(.19,.44,t));
        pos.push(x,body.top+lift,body.z);
        uv.push(clamp(.5+x/span,.01,.99),1.-Math.min(tip-.047,v));
        wingWeb.push(u,t,Math.sin(2.73*i+sign),r);
        skinIndex.push(...bind.index);skinWeight.push(...bind.weight);
        if(k<6&&j<11){
          const a=start+7*j+k,b=a+7;
          if(sign>0)remiges.push(a,b,a+1,b,b+1,a+1);
          else remiges.push(a,a+1,b,b,a+1,b+1);
        }
      }
    }
    // The ten primaries on each hand run out from under the coverts.
    // Stations are (reach in metres, chord in photo coordinates) at the
    // shoulder of each slot and at the end of its shaft, outermost first.
    const hand=[
      [.811,.226,.982,.148],[.830,.266,1.067,.201],
      [.844,.306,1.099,.287],[.843,.352,1.088,.379],
      [.826,.400,1.060,.473],[.815,.444,1.011,.554],
      [.786,.487,.943,.589],[.759,.510,.885,.593],
      [.721,.531,.823,.611],[.679,.538,.759,.626]
    ];
    for(const sign of [-1,1])for(const [i,[mx,mv,tx,tv]] of hand.entries()){
      const dv=[.027,.015,.008,.003,-.009,-.013,-.018,-.028,-.018,-.015][i];
      const first=pos.length/3,r=i/9;
      const baseX=.645-.061*r,baseV=.253+.194*r;
      const bendX=mx-.5*(baseX+tx),bendV=mv-.5*(baseV+tv);
      const free=1-smooth(2,8,i),splay=1-.88*r;
      for(let j=0;j<=20;j++){
        // Shorter intervals at the free end give each tip a round margin.
        const t=j<=15?j/20:1-.25*((20-j)/5)**2,arc=4*t*(1-t);
        const cx=baseX+(tx-baseX)*t+bendX*arc;
        const cv=baseV+(tv-baseV)*t+bendV*arc;
        const dx=tx-baseX+bendX*(4-8*t),dz=(tv-baseV+bendV*(4-8*t))*length;
        const inv=1/Math.hypot(dx,dz);
        // Each exposed shaft follows a single line of action rather than
        // stretching its two edges apart as the wing opens in a flare.
        const bind=influences(sign*cx,cv);
        const notch=smooth(.50,.79,t)*free;
        const taper=Math.sqrt(1-.994*Math.pow(t,19))*(1-.30*smooth(.74,1,t)*free);
        const width=(.019+.016*smooth(.04,.39,t)-.0138*notch)*taper;
        const body=anatomy(.5+sign*cx/span,cv,1);
        const curve=smooth(.16,.66,t);
        const lift=.043*free*t*t-.016*r*t*t;
        const shaft=body.top-.014+curve*(.022-.015*r)+lift;
        for(let k=0;k<=8;k++){
          const u=k/4-1;
          // Leading web is narrower than the trailing web. Torsion
          // opens a vertical slot even when neighbouring vanes overlap.
          const nick=1-.067*smooth(.64,.92,t)*Math.max(0,Math.cos(j*2.35+i*5.1+sign))*u*u;
          const across=u*width*(u<0?.79:1.19)*nick;
          const x=cx-across*dz*inv,v=cv+across*dx*inv/length;
          const arch=.004*(1-u*u)*taper;
          const roll=(.23+.41*splay*t)*across;
          pos.push(sign*x,shaft+arch-roll,zAt(v));
          uv.push(.5+sign*(x-.014*t*t)/span,1-v-dv*t);
          wingWeb.push(u,t,Math.sin(1.64*i+.31*sign),2+r);
          skinIndex.push(...bind.index);skinWeight.push(...bind.weight);
          if(k<8&&j<20){
            const a=first+j*9+k,b=a+9;
            if(sign>0)remiges.push(a,a+1,b,b,a+1,b+1);
            else remiges.push(a,b,a+1,b,b+1,a+1);
          }
        }
      }
    }
    // Twelve overlapping rectrices. Give each shaft its own arched section
    // and curved tip. Coupling adjacent feathers lets the fan carry a gust
    // without gaps opening all the way to the rump. The outer pair sets
    // the spread, the local ray still drives the free end of each vane.
    const tailStart=pos.length/3,tailFaces=[],closedFan=[];
    const sections=18,facets=8;
    const wear=[.009,.002,.007,.014,.002,.008,.001,.004,.003,.011,.005,.017];
    const rectrixData=[],fanHalf=.77;
    for(const [i,{side,ray}] of tailRays.entries()){
      const start=pos.length/3,outer=Math.abs(side),sign=Math.sign(side);
      const angle=fanHalf*side,reach=.272-.028*outer*outer-wear[i];
      const onTop=outer<.1&&sign>0,shadeSeed=Math.abs(Math.sin((i+1)*12.9898)*43758.5453)%1;
      const root=reference.get(ray),crown=onTop?.0022:0;
      const adjacent=tailRays[i-sign].ray,steer=tailRays[side<0?0:11].ray;
      for(let j=0;j<=sections;j++){
        const t=j/sections;
        for(let k=0;k<=facets;k++){
          const u=k*2/facets-1,edge=Math.abs(u);
          const web=(.016+.019*smooth(.00,.43,t))*(1-.36*smooth(.76,1,t));
          // Each shaft bows a little its own way, and old tips are not perfect arcs.
          const across=web*u*(1-.11*u*sign)-sign*.004*t*t+(shadeSeed-.5)*.007*Math.sin(t*Math.PI*.9)*t;
          const round=.020*edge*edge+.020*edge**4;
          const along=(reach-round*smooth(.74,1,t)-.0035*edge*Math.sin(u*5.3+shadeSeed*19)*t**6)*t;
          const arch=.0017*(1-edge*edge)-.0012*u*sign;
          const lift=arch+crown-.022*outer-.006*t+.007*Math.sin(t*Math.PI);
          function place(dst,a,b){
            dst.push(root.x+Math.sin(a)*along+Math.cos(a)*b,root.y+lift,
                     root.z+Math.cos(a)*along-Math.sin(a)*b);
          }
          place(pos,angle,across);
          place(closedFan,.181*side,.86*across);
          uv.push(.5+.5*u*sign,t);
          rectrixData.push(shadeSeed,onTop?1:0,0,0);
          const load=.61*outer,tip=.052+.05*t*t;
          skinIndex.push(steer.userData.index,ray.userData.index,adjacent.userData.index,rudder.userData.index);
          skinWeight.push(load,tip,.062,1-load-tip-.062);
          if(k<facets&&j<sections){
            const n=start+j*(facets+1)+k,b=n+facets+1;
            tailFaces.push(n,b,n+1,n+1,b,b+1);
          }
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
    geometry.setIndex([...upper, ...lower, ...seam, ...tailFaces, ...remiges]);
    const bladeData=new Float32Array(pos.length/3*4);
    bladeData.set(wingWeb,tailStart*4-wingWeb.length);
    bladeData.set(rectrixData,tailStart*4);
    geometry.setAttribute('bladeData',new THREE.BufferAttribute(bladeData,4));
    geometry.addGroup(0, upper.length, 0);
    geometry.addGroup(upper.length, lower.length, 1);
    geometry.addGroup(upper.length + lower.length, seam.length, 1);
    const fanOffset=upper.length+lower.length+seam.length;
    geometry.addGroup(fanOffset,tailFaces.length,2);
    geometry.addGroup(fanOffset+tailFaces.length,remiges.length,3);
    geometry.computeVertexNormals();
    photo.colorSpace = THREE.SRGBColorSpace;
    photo.anisotropy = 8;
    const plumage = new THREE.MeshStandardMaterial({
      map:photo, bumpMap:photo, bumpScale:.0007, roughness:.81, metalness:0,
      alphaTest:.16, side:THREE.DoubleSide
    });
    const textureLoader = new THREE.TextureLoader();
    function tractTexture(file){
      const texture=textureLoader.load(file);
      texture.colorSpace=THREE.SRGBColorSpace;
      texture.wrapS=THREE.MirroredRepeatWrapping;
      texture.wrapT=THREE.RepeatWrapping;
      texture.anisotropy=12;
      return texture;
    }
    const mantle=tractTexture('eagle-mantle.webp'), nape=tractTexture('eagle-nape.webp');
    legSkin.map=mantle;legSkin.needsUpdate=true;
    // A rousing or wind-ruffled eagle visibly grows: the trunk skin swells with its feathers.
    function plumePuff(shader){
      shader.uniforms.aeriePlumeFluff=featherFluff;
      shader.vertexShader='uniform float aeriePlumeFluff;\n'+shader.vertexShader.replace('#include <morphtarget_vertex>',`#include <morphtarget_vertex>
        vec2 aeriePuffOut=vec2(transformed.x,transformed.y-.012);
        float aeriePuffTrunk=(1.-smoothstep(.15,.25,abs(position.x)))*smoothstep(-.145,-.085,position.z)*(1.-smoothstep(.10,.19,position.z));
        transformed.xy+=aeriePuffOut/max(length(aeriePuffOut),.02)*aeriePlumeFluff*.012*aeriePuffTrunk;`);
    }
    function dorsalShading(shader){
      plumePuff(shader);
      Object.assign(shader.uniforms,{mantleMap:{value:mantle},napeMap:{value:nape}});
      shader.vertexShader=shader.vertexShader.replace('#include <common>',
        '#include <common>\nvarying vec3 restPlumage; varying vec3 restNormal;')
        .replace('#include <begin_vertex>','#include <begin_vertex>\nrestPlumage=position;restNormal=normal;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
        varying vec3 restPlumage,restNormal;
        uniform sampler2D mantleMap,napeMap;`)
        .replace('#include <map_fragment>',`#include <map_fragment>
          float v=restPlumage.z/${length.toFixed(6)}+.44;
          float ax=abs(restPlumage.x);
          float circumference=restPlumage.x*(1.+.85*(1.-max(restNormal.y,0.)));
          float ratio=max(dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)),.0001);
          float white=smoothstep(.23,.45,ratio)*(1.-smoothstep(.31,.375,v))*(1.-smoothstep(.055,.100,ax));
          // Stagger the tips over the curved boundary where the mantle lifts
          // in front of the nape in the close shoulder projection.
          // Pointed locks of unequal width and length, never a ruled sawtooth.
          float aerieLock=restPlumage.x*70.+.85*sin(restPlumage.x*131.)+.3*sin(restPlumage.x*347.);
          float aerieReach=fract(sin(floor(aerieLock)*91.7+4.1)*437.5);
          float aeriePoint=pow(1.-abs(fract(aerieLock)-.5)*2.,1.5)*(.004+.027*aerieReach);
          float edge=.318-.070*smoothstep(.008,.085,ax)+aeriePoint+.004*sin(restPlumage.x*155.);
          float neckTract=(1.-smoothstep(edge-.005,edge+.003,v))*(1.-smoothstep(.048,.088,ax));
          white=max(white,neckTract);
          vec2 mantleUv=vec2(circumference*10.2+.45,1.-v*8.8+ax*2.1);
          vec3 mantleBase=texture2D(mantleMap,mantleUv).rgb;
          vec2 collarUv=vec2(circumference*15.+.61,1.-v*12.+.07);
          vec3 napeBase=texture2D(napeMap,collarUv).rgb;
          vec3 layers=mix(mantleBase,napeBase,white*.89);
          float coverage=(1.-smoothstep(.17,.54,ax))*smoothstep(.055,.084,v)*(1.-smoothstep(.52,.70,v));
          // Retain broad variations in the original dorsal photograph.
          diffuseColor.rgb=mix(diffuseColor.rgb,napeBase,white*.72);
          vec3 mapped=layers*mix(.86,1.12,smoothstep(.045,.52,ratio));
          diffuseColor.rgb=mix(diffuseColor.rgb,mapped,coverage*.76);
          // Darker secondaries emerge from below the shorter coverts.
          // Their shafts sweep out toward the wrist as the wing fans.
          float chord=smoothstep(.33,.60,v+.31*max(.0,ax-.53));
          float blade=(ax-(.061+.24*ax)*(v-.38))/.044;
          float bladeWidth=fwidth(blade);
          float featherShade=cos(6.2831853*blade);
          float vane=smoothstep(.17,.27,ax)*(1.-smoothstep(.70,.85,ax));
          float line=vane*chord*(1.-smoothstep(.26,.68,bladeWidth));
          diffuseColor.rgb*=1.+line*(.10*featherShade-.09);
          float tip=smoothstep(.63,1.04,ax);
          diffuseColor.rgb*=mix(vec3(1.),vec3(.58,.63,.69),tip);
          diffuseColor.rgb*=1.-.22*vane*smoothstep(.38,.451,v)*(1.-smoothstep(.451,.53,v));
          float shellLuma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(shellLuma),.34*(1.-white));
          float rump=smoothstep(.650,.688,v+.012*sin(restPlumage.x*190.)+.007*sin(restPlumage.x*431.))
            *(1.-smoothstep(.056,.086,ax));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.50,.49,.455),rump);
          float flank=smoothstep(.074,.092,ax)*(1.-smoothstep(.20,.26,ax))*smoothstep(.600,.640,v);
          diffuseColor.rgb=mix(diffuseColor.rgb,min(diffuseColor.rgb*.5,vec3(.050,.036,.026)),flank);
        `);
    }
    // An elliptical throat and a vaulted cranium provide a continuous profile as
    // the bird looks sideways. The dorsal shell meets this volume at the nape.
    function sculptHead(skeleton) {
      const positions=[],uv=[],colors=[],indices=[],skinIndex=[],skinWeight=[];
      const rings=55, facets=80;
      for(let j=0;j<=rings;j++){
        const t=j/rings;
        for(let k=0;k<=facets;k++){
          const a=k/facets*2*Math.PI, top=Math.cos(a), side=Math.sin(a);
          const fringe=.004*Math.sin(a*17.)+.004*Math.sin(a*31.+1.);
          const v=.049+t*(.255+fringe*t*t);
          const [rx,cy,ry,depth]=skullProfiles.map(p=>sample(p,v));
          // The shelf of bone over each eye, and the socket beneath it.
          const bearing=Math.acos(clamp(top,-1,1));
          const brow=.0042*Math.exp(-(((v-.120)/.022)**2)-(((bearing-1.04)/.28)**2));
          const socket=.0024*Math.exp(-(((v-.140)/.018)**2)-(((bearing-1.38)/.19)**2));
          // Under the throat the tube draws in, so its open end stays inside the breast.
          const hem=smooth(.236,.300,v)*smooth(.20,-.45,top);
          const x=(rx*side+Math.sign(side)*(brow-socket))*(1-.20*hem);
          const y=cy+top*(top>0?ry:depth*(1-.45*hem))+.55*brow;
          const bind=influences(x,v);
          positions.push(x,y+headLift(v),zAt(v));skinIndex.push(...bind.index);skinWeight.push(...bind.weight);
          // Dorsal feathers point down the neck and turn around both cheeks.
          const periodicAngle=k===facets?0:a;
          const arch=periodicAngle<=Math.PI?periodicAngle:periodicAngle-2*Math.PI;
          uv.push(.61+arch*rx*15.,1.-v*12.+.07*top+.14*side*side);
          const collar=1-.38*smooth(.256,.305,v);
          colors.push(collar*1.22,collar*1.20,collar*1.17);
          if(j<rings&&k<facets){const b=j*(facets+1)+k;indices.push(b,b+facets+1,b+1,b+1,b+facets+1,b+facets+2);}
        }
      }
      const g=new THREE.BufferGeometry();
      for (const [key,data,size] of [['position',positions,3],['color',colors,3],['uv',uv,2],['skinWeight',skinWeight,4]])g.setAttribute(key,new THREE.Float32BufferAttribute(data,size));
      g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(skinIndex,4));g.setIndex(indices);g.computeVertexNormals();
      const mat=new THREE.MeshStandardMaterial({map:nape,vertexColors:true,bumpMap:nape,bumpScale:.00030,roughness:.75});
      mat.userData.flightPlumage=true;
      mat.onBeforeCompile=shader=>{
        shader.uniforms.sidePortrait={value:sidePortrait};shader.uniforms.eyeLids=eyeLids;
        shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 skull; varying float skullUp;')
          .replace('#include <begin_vertex>','#include <begin_vertex>\nskull=position;skullUp=normal.y-.40*normal.x*normal.x;');
        shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 skull; varying float skullUp; uniform sampler2D sidePortrait; uniform vec4 eyeLids;')
          .replace('#include <map_fragment>',`#include <map_fragment>
            vec2 px=vec2(499.+(skull.z-(${zAt(.136).toFixed(6)}))*3980.,257.-(skull.y-${(.040+headLift(.136)).toFixed(6)})*3550.);
            float aerieRidge=216.+max(0.,320.-px.x)*.45;
            float aerieOnBill=1.-smoothstep(360.,388.,px.x);
            vec3 eye=texture2D(sidePortrait,vec2(px.x/960.,1.-mix(px.y,max(px.y,aerieRidge+4.),aerieOnBill)/640.)).rgb;
            float eyeRegion=length((px-vec2(498.,253.))/vec2(98.,76.));
            float orbit=1.-smoothstep(.57,1.,eyeRegion);
            // The portrait includes the nostril, the gape below the eye,
            // and the short cheek feathers. Keep them in one rigid skull frame.
            float cheek=(1.-smoothstep(690.,790.,px.x))
                       *smoothstep(134.,182.,px.y)*(1.-smoothstep(421.,487.,px.y))
                       *mix(1.,smoothstep(aerieRidge-8.,aerieRidge+8.,px.y),aerieOnBill);
            float tissue=smoothstep(.012,.07,max(eye.r,max(eye.g,eye.b)));
            float billBase=1.-smoothstep(322.,416.,px.x);
            float sideWeight=mix(smoothstep(.012,.033,abs(skull.x)),1.,billBase);
            float mask=max(orbit,cheek*tissue*mix(.94,1.,billBase))*sideWeight;
            float aerieSkull=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
            diffuseColor.rgb=mix(vec3(.64,.635,.61),mix(vec3(aerieSkull),diffuseColor.rgb,.55),.76);
            // The flanks of head and neck turn from the sky, and the neck sinks
            // into the shoulders: this is what draws its contour from behind.
            diffuseColor.rgb*=mix(.64,1.,smoothstep(-.10,.95,skullUp))
              *(1.-.12*smoothstep(.235,.300,skull.z/${length.toFixed(6)}+.44));
            float lum=dot(eye,vec3(.2126,.7152,.0722));
            eye=mix(vec3(lum),eye,.78);
            eye=mix(eye,mix(vec3(lum*.99,lum*.92,lum*.65),eye,.64),billBase);
            // Third eyelid: a translucent, bluish-white membrane sweeping from
            // the front (rostral, toward the bill) corner back across the cornea.
            // The lower lid rises for slow blinks and a squint in steep dives.
            vec2 e=(px-vec2(496.,261.))/vec2(25.,22.);
            float inEye=1.-smoothstep(.86,1.02,length(e));
            float side=step(0.,skull.x);
            float nict=mix(eyeLids.x,eyeLids.y,side),lid=mix(eyeLids.z,eyeLids.w,side);
            float sweep=-1.15+2.35*nict-.22*e.y-.18*e.y*e.y;
            float membrane=inEye*(1.-smoothstep(sweep-.16,sweep,e.x))*step(.002,nict);
            float rim=inEye*smoothstep(sweep-.16,sweep-.05,e.x)*(1.-smoothstep(sweep-.05,sweep,e.x))*step(.002,nict);
            vec3 film=mix(eye,vec3(.70,.76,.82)*(.78+.40*lum),.52)+vec3(.04,.05,.06)*(1.-length(e));
            eye=mix(eye,film,membrane)*(1.-.18*rim);
            float lidLine=1.-2.*lid*1.08;
            float lidCover=(1.-smoothstep(1.,1.25,length(e)))*smoothstep(lidLine-.06,lidLine+.06,e.y)*step(.002,lid);
            vec3 base=diffuseColor.rgb;
            diffuseColor.rgb=mix(diffuseColor.rgb,eye,mask);
            diffuseColor.rgb=mix(diffuseColor.rgb,base*.92,lidCover*mask);
            // The lid margin is a fine dark line of bare skin.
            float lidEdge=(1.-smoothstep(.0,.09,abs(e.y-lidLine)))*inEye*step(.02,lid);
            diffuseColor.rgb*=1.-.45*lidEdge*mask;
            // The cornea and the membrane over it are wet and glossy.
            float cornea=inEye*mask*(1.-lidCover);
          `).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.055,cornea);')
          // A cornea is a smooth dome: it keeps none of the feather bumps and
          // picks up the sun and sky wherever they mirror toward the lens.
          .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
            float aerieDome=sqrt(max(0.,1.-.80*dot(e,e)))*.0050*cornea;
            normal=normalize(mix(normal,nonPerturbedNormal,cornea));
            normal=perturbNormalArb(-vViewPosition,normal,vec2(dFdx(aerieDome),dFdy(aerieDome)),faceDirection);`)
          .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
            // The small window of bright sky that any living eye holds.
            float aerieCatch=(1.-smoothstep(.10,.27,length(e-vec2(-.30,-.38))))*cornea;
            float aerieDay=dot(reflectedLight.indirectDiffuse+reflectedLight.directDiffuse,vec3(.333))
              /max(.04,dot(diffuseColor.rgb,vec3(.333)));
            reflectedLight.indirectSpecular+=vec3(.62,.70,.80)*aerieCatch*min(1.4,aerieDay);`);
      };
      const mesh=new THREE.SkinnedMesh(g,mat);mesh.name='Crown, cheeks and throat';mesh.frustumCulled=false;
      mesh.castShadow=true;rig.add(mesh);mesh.bind(skeleton,new THREE.Matrix4());
    }
    plumage.userData.flightPlumage=true;
    plumage.onBeforeCompile=dorsalShading;
    const ventral = plumage.clone();
    ventral.color.setHex(0xd6c9b4);
    ventral.roughness = .88;
    // Under the bird the back's photograph is the wrong coat: an adult is a
    // deep, cool brown below, greyer on the flight feathers, and white from
    // the vent to the tail tip.
    ventral.onBeforeCompile = shader => {
      plumePuff(shader);
      shader.vertexShader='varying vec3 aerieUnder;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\naerieUnder=position;');
      shader.fragmentShader='varying vec3 aerieUnder;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
        {
          float v=aerieUnder.z/${length.toFixed(6)}+.44, ax=abs(aerieUnder.x);
          float tone=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
          vec3 coat=mix(vec3(tone),diffuseColor.rgb,.42)*.64;
          // Coverts stay darkest; the flight feathers behind them turn grey.
          float flight=smoothstep(.16,.24,ax)*smoothstep(.45,.56,v+.25*max(0.,ax-.55));
          coat=mix(coat,vec3(tone*.95),.55*flight);
          // The print under the mask breaks the edge into feather ends.
          float ragged=clamp((tone-.045)*.20,-.008,.014)+.0025*sin(aerieUnder.x*263.+1.3);
          float undertail=smoothstep(.614,.650,v+ragged-.9*ax*ax)*(1.-smoothstep(.070,.096,ax));
          // The back's print would show as spots on white, so only a trace of it.
          float barb=.93+.07*smoothstep(.01,.12,tone);
          coat=mix(coat,min(coat,vec3(.045,.036,.030)),smoothstep(.074,.092,ax)*smoothstep(.600,.640,v));
          diffuseColor.rgb=mix(coat,vec3(.43,.42,.39)*barb,undertail);
        }`);
    };
    addFoldShape(geometry,remexStart,tailStart);
    // Fold by rotating the shaft toward the centreline, preserving the
    // length of the feather when it comes to rest above the branch.
    geometry.morphAttributes.position[0].array.set(closedFan,tailStart*3);
    const ivory=new THREE.MeshStandardMaterial({color:0xd3d1c9,roughness:.73,side:THREE.DoubleSide});
    ivory.userData.flightPlumage=true;
    ivory.defines.AERIE_IVORY_FAN=1;
    // Radians between neighbouring rectrices. The fan opens and closes in
    // flight, and each overlap's shade has to move with it.
    const rectrixStep={value:.09};
    ivory.onBeforeCompile=shader=>{
      shader.uniforms.rectrixStep=rectrixStep;
      shader.vertexShader='attribute vec4 bladeData; varying vec2 fanUV; varying vec2 rectrixKind;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\nfanUV=uv;rectrixKind=bladeData.xy;');
      shader.fragmentShader='varying vec2 fanUV; varying vec2 rectrixKind; uniform float rectrixStep;\n'+shader.fragmentShader.replace(
        '#include <map_fragment>',`#include <map_fragment>
          float web=fanUV.x*2.-1.,root=fanUV.y;
          float footprint=fwidth(web);
          float vaneHalf=(.016+.019*smoothstep(0.,.43,root))*(1.-.36*smoothstep(.76,1.,root));
          // Each rectrix lies under its neighbour toward the middle of the fan:
          // the shadow starts where that neighbour's outer edge ends now.
          float past=.89*vaneHalf-(rectrixStep*root*.262+.0033);
          float lap=past/(vaneHalf*(past<0.?1.11:.89));
          lap+=.22*(rectrixKind.x-.5)+.07*sin(root*23.+rectrixKind.x*17.);
          float under=1.-step(.5,rectrixKind.y);
          float contact=under*(1.-smoothstep(lap,lap+.46+footprint,web))*smoothstep(.06,.30,root);
          // A second, tight line right at the edge of the covering vane.
          contact+=.20*under*(1.-smoothstep(.03,.14+footprint,abs(web-lap-.05)))*smoothstep(.16,.45,root);
          float shaft=(1.-smoothstep(.012,.05+.5*footprint,abs(web)))*min(1.,.12/max(.01,footprint));
          float margin=smoothstep(.74-footprint,1.,abs(web))*smoothstep(.40,.9,root);
          float hatch=root*45.-abs(web)*3.;
          float barbs=cos(hatch*6.2831853)*(1.-smoothstep(.21,.53,fwidth(hatch)));
          float tipRim=smoothstep(.955-fwidth(root),1.,root);
          float light=.93*(1.-.30*min(1.,contact)-.14*shaft-.07*margin-.14*tipRim+.008*barbs)*mix(.76,1.,smoothstep(.08,.50,root));
          light*=1.+.17*(rectrixKind.x-.5);
          // Fine streaking and a soiled wash where the vanes leave the coverts.
          float streak=sin(web*11.+rectrixKind.x*40.+sin(root*13.)*1.3)*sin(web*29.+root*7.+rectrixKind.x*9.);
          light*=1.+.030*streak*(1.-smoothstep(.3,.8,footprint*5.));
          light*=1.-.16*(1.-smoothstep(.12,.55,root+.12*streak))*step(.35,fract(rectrixKind.x*7.));
          vec3 lapTint=mix(vec3(1.),vec3(.90,.94,1.),min(1.,contact));
          diffuseColor.rgb*=light*lapTint*mix(vec3(.93,.95,.98),vec3(1.,.995,.975),smoothstep(.2,.7,root));`);
    };
    const remex=new THREE.MeshStandardMaterial({map:photo,roughness:.76,side:THREE.DoubleSide});
    remex.userData.flightPlumage=true;
    remex.onBeforeCompile=shader=>{
      shader.uniforms.primaryFlex=primaryFlex;
      shader.uniforms.aerieVaneAtlas={value:contourAtlas()};
      // Each primary bows along its free length, the leading fingers most.
      // Only the primaries (bladeData.w from 2) move; their roots stay put.
      shader.vertexShader='attribute vec4 bladeData; varying vec4 vaneCoord; varying float vaneKin; uniform vec2 primaryFlex;\n'+shader.vertexShader.replace(
        '#include <beginnormal_vertex>',`#include <beginnormal_vertex>
        float vaneFree=step(1.5,bladeData.w)*max(0.,bladeData.y-.34)/.66;
        float vaneBow=mix(primaryFlex.x,primaryFlex.y,step(0.,position.x))*(1.18-.62*clamp(bladeData.w-2.,0.,1.));
        objectNormal.x-=sign(position.x)*.58*vaneBow*vaneFree*objectNormal.y;`).replace(
        '#include <begin_vertex>',`#include <begin_vertex>
        vaneCoord=bladeData;
        // One number for each feather: every vertex of a vane computes the same.
        vaneKin=fract(sin(floor(bladeData.w*18.+.5)*12.9898+step(0.,position.x)*78.233)*43758.5453);
        float vaneRise=vaneBow*vaneFree*vaneFree;
        transformed.y+=.088*vaneRise;
        transformed.x-=sign(position.x)*.016*vaneRise*vaneRise;`);
      shader.fragmentShader='#define AERIE_FLIGHT_WEB\nvarying vec4 vaneCoord; varying float vaneKin; uniform sampler2D aerieVaneAtlas;\n'+shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
          // Some vanes are fresh and glossy, some old and dull.
          roughnessFactor=clamp(roughnessFactor*(.74+.52*vaneKin),.52,1.);`).replace(
        '#include <normal_fragment_maps>',`#include <normal_fragment_maps>
          // Each vane is a shallow trough-and-ridge in section, so neighbours
          // catch the sky differently and never merge into one flat board.
          float vaneCamber=.0042*(1.-vaneCoord.x*vaneCoord.x)*smoothstep(.12,.45,vaneCoord.y);
          vec3 vaneDx=dFdx(-vViewPosition),vaneDy=dFdy(-vViewPosition);
          vec3 vaneR1=cross(vaneDy,normal),vaneR2=cross(normal,vaneDx);
          float vaneDet=dot(vaneDx,vaneR1)*faceDirection;
          normal=normalize(abs(vaneDet)*normal-sign(vaneDet)*(dFdx(vaneCamber)*vaneR1+dFdy(vaneCamber)*vaneR2));`).replace(
        '#include <map_fragment>',`#include <map_fragment>
          vec4 webPhoto=diffuseColor;
          float xWeb=vaneCoord.x,extent=vaneCoord.y;
          float pixelWeb=max(.012,fwidth(xWeb));
          float quill=(1.-smoothstep(.012,.040+.55*pixelWeb,abs(xWeb)))*min(1.,.11/pixelWeb);
          float barbPhase=extent*52.-abs(xWeb)*3.71;
          float barbRib=cos(6.2831853*barbPhase)*(1.-smoothstep(.20,.47,fwidth(barbPhase)));
          vec3 vaneInk;
          if(vaneCoord.w<1.5){
            // Secondaries: an even dark row, a little browner toward the root.
            vaneInk=mix(vec3(.050,.036,.027),vec3(.033,.027,.023),smoothstep(.45,.90,extent));
            // Contact shade under the neighbour that lies over the outer web.
            vaneInk*=1.-.26*smoothstep(.02,.30,xWeb)*(1.-.6*smoothstep(.34,.9,xWeb));
            vaneInk+=vec3(.007,.005,.0035)*quill*(1.-.5*extent);
            // The coverts shade their roots.
            vaneInk*=.78+.22*smoothstep(.44,.66,extent);
            // Each vane has its own age, within a narrow range.
            float aged=smoothstep(.80,.92,fract(vaneKin*7.31));
            vaneInk=mix(vaneInk,vaneInk*vec3(1.16,1.12,1.07),aged*smoothstep(.35,.85,extent));
            vaneInk*=(.93+.14*vaneKin)*(1.+.05*sin(vaneCoord.w*14.3+vaneCoord.z*1.9));
            // A narrow paler margin round the free end and down the inner web
            // tells one vane from the next and draws the trailing edge.
            float rim=smoothstep(.935,.990,extent+.012*xWeb*xWeb);
            float side=(1.-smoothstep(-.97+pixelWeb,-.70+pixelWeb,xWeb))*smoothstep(.55,.80,extent);
            vaneInk=mix(vaneInk,vec3(.118,.089,.064),max(.80*rim,.22*side)*(.35+.90*fract(vaneKin*5.3)));
          }else{
            // Primaries: near black at the fingers, a darker narrow leading web.
            vaneInk=mix(vec3(.056,.038,.027),vec3(.023,.021,.019),smoothstep(.40,.80,extent));
            vaneInk*=mix(.80,1.16,smoothstep(-.55,.35,xWeb));
            vaneInk+=vec3(.026,.019,.012)*quill*(1.-.65*extent);
          }
          vaneInk*=(1.+.07*vaneCoord.z)*(1.+.08*barbRib)*(.92+.16*fract(vaneKin*3.17));
          // Barbs, splits and mottling from a photographed body feather, laid
          // down each shaft; gradients are given so feather edges stay sharp.
          float atlasCell=step(.5,fract(vaneKin*5.7)),atlasFlip=step(.5,fract(vaneKin*11.3))*2.-1.;
          vec2 atlasAt=vec2((atlasCell+.5+.30*xWeb*atlasFlip)/8.,.90-.70*extent);
          vec3 barbPhoto=textureGrad(aerieVaneAtlas,atlasAt,
            vec2(dFdx(xWeb)*.0375*atlasFlip,-.70*dFdx(extent)),vec2(dFdy(xWeb)*.0375*atlasFlip,-.70*dFdy(extent))).rgb;
          float barbTone=clamp(dot(barbPhoto,vec3(.2126,.7152,.0722))/.052,.35,2.4);
          vaneInk*=mix(1.,barbTone,mix(.20,.40,step(1.5,vaneCoord.w)));
          // Seen from below the flight feathers are a greyer, satin brown.
          if(!gl_FrontFacing){
            float belowTone=dot(vaneInk,vec3(.2126,.7152,.0722));
            vaneInk=mix(vaneInk,vec3(belowTone*1.45),.6);
          }
          // The photograph carries the roots into the coverts above them.
          float webRoot=(1.-smoothstep(.30,.62,extent))*.55*webPhoto.a;
          // Barb ends leave the edge soft and uneven, and here and there they
          // have parted into a narrow split.
          float vaneInner=1.-step(1.5,vaneCoord.w);
          float vaneKinA=fract(vaneKin*13.7),vaneKinB=fract(vaneKin*29.3);
          // Uneven notches: smoothed noise along the vane, different on each side.
          float vaneAt=extent*31.+vaneKin*57.+sign(xWeb)*13.;
          float vaneRagged=mix(fract(sin(floor(vaneAt)*91.7)*4375.85),fract(sin((floor(vaneAt)+1.)*91.7)*4375.85),
            smoothstep(0.,1.,fract(vaneAt)));
          vaneRagged*=vaneRagged;
          float vaneReach=1.-abs(xWeb)-(.02+.035*vaneInner)*vaneRagged*smoothstep(.30,.75,extent);
          float vaneCover=clamp(vaneReach/max(.02,1.6*fwidth(xWeb))+.5,0.,1.);
          float vaneSlitAt=.56+.34*vaneKinA+.11*(abs(xWeb)-.5),vaneSlitSide=vaneKinB<.5?-1.:1.;
          float vaneSlit=vaneInner*step(.34,xWeb*vaneSlitSide)*step(.90,fract(vaneKin*7.9))*
            (1.-smoothstep(.004,.004+fwidth(extent)*1.5+.012*(abs(xWeb)-.34),abs(extent-vaneSlitAt)));
          vaneCover*=1.-vaneSlit;
          if(vaneCover<.5)discard;
          // The thin edge of a vane is paler where light comes through the barbs.
          vaneInk*=1.+.12*vaneInner*smoothstep(.62,.98,abs(xWeb))*smoothstep(.45,.8,extent);
          diffuseColor=vec4(mix(vaneInk,min(webPhoto.rgb,vec3(.10,.065,.045)),webRoot),1.);
        `);
    };
    const skin = new THREE.SkinnedMesh(geometry, [plumage, ventral, ivory, remex]);featherMeshes.push(skin);
    skin.name = 'Dorsal and ventral plumage';
    skin.onBeforeRender=()=>{
      const open=fanHalf+.36*(tailRays[11].ray.rotation.y-tailRays[0].ray.rotation.y);
      const closed=skin.morphTargetInfluences[0];
      rectrixStep.value=Math.max(0,open*(1-closed)+.181*closed)*2/11;
    };
    skin.castShadow = true;
    skin.frustumCulled = false;
    rig.add(skin);
    // The photograph can arrive after the bird has launched. Bind using
    // the neutral LOCAL transforms, independent of the current flight pose.
    const inverse = bones.map(b => new THREE.Matrix4().makeTranslation(
      -reference.get(b).x, -reference.get(b).y, -reference.get(b).z));
    skin.bind(new THREE.Skeleton(bones, inverse), new THREE.Matrix4());
    skin.bindMode = 'attached';
    sculptHead(skin.skeleton);
    addContourFeathers(skin.skeleton);
    object.userData.plumageReady = true;
  }
  new THREE.TextureLoader().load('eagle-plumage.png', buildShell);

  // Separate keratin shells follow measured sections of the CC0 reference portrait;
  // the lower bill ends behind the downward hook of the upper mandible.
  function bill(upper) {
    const profile = upper ? [
      [-.010,-.004,-.011,.0018],[-.006,.009,-.016,.0036],[.001,.019,-.015,.0066],
      [.012,.029,-.001,.012],[.032,.043,.007,.0175],[.061,.054,.010,.0245],
      [.082,.055,.009,.0315],[.101,.051,.008,.0385],[.114,.043,.010,.029]
    ] : [
      [.010,.001,-.004,.002],[.020,.006,-.002,.008],[.042,.010,-.003,.013],
      [.070,.009,-.006,.020],[.097,.008,-.009,.025],[.115,.012,-.005,.027]
    ];
    // Each station also has an upper and lower pixel on the lateral photograph.
    const swatches=upper?[[169,336,345],[174,307,380],[183,285,383],[206,256,334],[243,229,323],[280,216,316],[315,208,313],[345,206,314],[367,210,318]]
      :[[196,340,344],[209,336,345],[246,325,348],[292,317,347],[347,317,347],[379,318,346]];
    const points=[],uv=[],cereUV=[],indices=[],sides=32,steps=(profile.length-1)*6;
    for(let j=0;j<=steps;j++){
      const f=j/6, i=Math.min(profile.length-2,Math.floor(f)), t=f-i;
      const section=profile[i].map((mid,k)=>{
        const prev=profile[Math.max(0,i-1)][k], next=profile[i+1][k], after=profile[Math.min(profile.length-1,i+2)][k];
        const tangentA=(next-prev)*.5, tangentB=(after-mid)*.5;
        return mid*(2*t-3)*t*t+mid+next*(3-2*t)*t*t+t*(1-t)*((1-t)*tangentA-t*tangentB);
      });
      const [v,top,bottom,width]=section;
      for(let k=0;k<=sides;k++){
        const angle=2*Math.PI*k/sides, vertical=(1+Math.cos(angle))*.5;
        const y=.018+(bottom+(top-bottom)*vertical-.018)*.79;
        const x=Math.sin(angle)*width*(1.17-.40*vertical);
        points.push(x,y+headLift(v)-reference.get(neck).y,zAt(v)-reference.get(neck).z);
        const swatch=swatches[i], next=swatches[i+1];
        const peak=THREE.MathUtils.lerp(swatch[1],next[1],t);
        const lip=THREE.MathUtils.lerp(swatch[2],next[2],t);
        uv.push(THREE.MathUtils.lerp(swatch[0],next[0],t)/960,1-THREE.MathUtils.lerp(lip,peak,vertical)/640);
        cereUV.push(upper?(499+(zAt(v)-zAt(.136))*3980)/960:0,1-(257-(y-.040)*3550)/640);
        if(j<steps&&k<sides){const a=j*(sides+1)+k;indices.push(a,a+sides+1,a+1,a+1,a+sides+1,a+sides+2);}
      }
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setAttribute('cereUV',new THREE.Float32BufferAttribute(cereUV,2));g.setIndex(indices);g.computeVertexNormals();
    const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({map:sidePortrait,bumpMap:sidePortrait,bumpScale:.00019,roughness:upper?.34:.46,side:THREE.DoubleSide}));
    m.material.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec2 cereUV; varying vec2 joinedCere;')
        .replace('#include <begin_vertex>','#include <begin_vertex>\njoinedCere=cereUV;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 joinedCere;')
        .replace('#include <map_fragment>',`#include <map_fragment>
        vec3 root=texture2D(map,joinedCere).rgb;
        float overlap=smoothstep(.246,.338,joinedCere.x)*smoothstep(.016,.082,max(root.r,max(root.g,root.b)));
        diffuseColor.rgb=mix(diffuseColor.rgb,root,overlap);
        float pigment=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
        diffuseColor.rgb=mix(vec3(pigment*.99,pigment*.92,pigment*.65),diffuseColor.rgb,.88);
        diffuseColor.rgb*=vec3(1.0,.93,.70);
        diffuseColor.rgb=max(diffuseColor.rgb,vec3(.125,.053,.008));
        ${upper?'':'diffuseColor.rgb=mix(diffuseColor.rgb,dot(diffuseColor.rgb,vec3(.2126,.7152,.0722))*vec3(1.46,1.04,.30),.82);'}
      `);
    };
    m.material.customProgramCacheKey=()=>upper?'bill-upper':'bill-lower';
    m.name=upper?'Hooked upper bill':'Lower mandible';neck.add(m);
  }
  bill(true);bill(false);

  const gold = new THREE.MeshStandardMaterial({color:0xc6a74f, roughness:.62});
  const claw = new THREE.MeshStandardMaterial({color:0x332d22, roughness:.49});
  function oval(parent, name, mat, x, y, z, sx, sy, sz) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), mat);
    m.name = name;
    m.position.set(x, y, z).sub(reference.get(parent));
    m.scale.set(sx, sy, sz); parent.add(m);
    return m;
  }
  const tuckedFeet=[];
  for (const side of [-1, 1]) {
    // Held close under the tail coverts, out of sight from above.
    const foot = oval(chest, 'Tucked tarsus', gold, side * .026, -.042, zAt(.668), .0095, .0090, .028);
    foot.rotation.y = side * .11;
    tuckedFeet.push(foot);
    for (let n = -1; n <= 1; n++) {
      const toe = oval(chest, 'Curled toe', claw, side * .027 + n * .0052, -.043, zAt(.700), .0029, .0036, .011);
      toe.rotation.x = -.54;
      tuckedFeet.push(toe);
    }
  }
  // Hind talon opposes the three forward toes. Rings follow each toe's curve
  // to carry the gold scales into a pointed, recurved horn tip.
  const scute=new THREE.MeshStandardMaterial({color:0xb89343,roughness:.69});
  const scuteShape=new THREE.SphereGeometry(1,8,5).scale(.0072,.0046,.0034);
  function taperedCurve(parent,name,sections,material){
    const points=sections.map(p=>new THREE.Vector3(...p.slice(0,3)));
    const vertices=[],indices=[],sides=9;
    const up=new THREE.Vector3(1,0,0);
    for(let i=0;i<points.length;i++){
      const tangent=points[Math.min(i+1,points.length-1)].clone().sub(points[Math.max(i-1,0)]).normalize();
      const u=new THREE.Vector3().crossVectors(tangent,up).normalize(),v=new THREE.Vector3().crossVectors(tangent,u);
      for(let j=0;j<sides;j++){
        const angle=j*Math.PI*2/sides;
        const pt=points[i].clone().addScaledVector(u,Math.cos(angle)*sections[i][3]).addScaledVector(v,Math.sin(angle)*sections[i][3]);
        vertices.push(pt.x,pt.y,pt.z);
        if(i){
          const a=(i-1)*sides+j,b=(i-1)*sides+(j+1)%sides;
          indices.push(a,b,a+sides,b,b+sides,a+sides);
        }
      }
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.setIndex(indices);geo.computeVertexNormals();
    const mesh=new THREE.Mesh(geo,material);mesh.name=name;mesh.castShadow=true;parent.add(mesh);
    return mesh;
  }
  function scaledLeg(ankle,sign){
    const positions=[],uv=[],colors=[],index=[],sides=28;
    const ochre=new THREE.Color(0xdfab4f);
    // The tibiotarsal plumage narrows into the bare, straight tarsometatarsus.
    // The irregular last feather row shares its seam with the yellow skin.
    const cuff=[[.067,-.012,.013,.016],[.041,-.004,.035,.037],[.012,.004,.040,.041],
      [-.016,.010,.036,.037],[-.038,.011,.030,.033],[-.054,.007,.023,.026],[-.060,.006,.0132,.0142]];
    function ring(y,z,rx,rz,fringe,v,shade){
      const base=positions.length/3;
      for(let j=0;j<=sides;j++){
        const u=j/sides,a=u*2*Math.PI,side=Math.cos(a),rear=Math.sin(a);
        const tip=.0037*Math.cos(a*7+sign*.7+.4*Math.sin(a*3))+.0024*Math.sin(a*4+sign*.6)-.0055*rear;
        const front=smooth(-.3,.95,-rear),plate=v<0?front:0;
        const width=1+fringe*.07*Math.cos(a*7+sign*.7);
        const relief=v<0?(shade-.89)*.0035*plate:0;
        positions.push(sign*.005+(rx+relief)*side*width,y+tip*fringe+.0015*plate*Math.cos(2*a+y*60),z+(rz+relief)*rear*width);
        uv.push(u*2.7+sign*.19,v);
        if(v>=0)colors.push(.67,.62,.59);
        else{
          const tone=.96+(shade-.89)*front,distal=smooth(.059,.129,-y);
          colors.push(THREE.MathUtils.lerp(ochre.r,gold.color.r,distal)*tone,THREE.MathUtils.lerp(ochre.g,gold.color.g,distal)*tone,THREE.MathUtils.lerp(ochre.b,gold.color.b,distal)*tone);
        }
        if(base&&j){const k=base+j,q=k-sides-1;index.push(q-1,q,k-1,k-1,q,k);}
      }
    }
    for(let i=0;i<cuff.length;i++)ring(...cuff[i],smooth(2,5,i),1.46-i*.224,1);
    const hem=cuff.at(-1);
    ring(...hem,1,-1,1);
    // Shallow transverse scutes break up the front of the taper without a second draw.
    for(let i=0;i<=11;i++){
      const t=i/11,y=-.070-.059*t,z=.003-.040*t;
      const r=.0118+.0013*t;
      ring(y+.0013,z,r+.0006,r,0,-1,.99);
      ring(y,z,r,r-.0004,0,-1,.79);
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setIndex(index);g.computeVertexNormals();
    const mesh=new THREE.Mesh(g,legSkin);mesh.name='Scaled tarsus';mesh.castShadow=true;ankle.add(mesh);
    mesh.position.sub(ankle.position);
    const rest=positions.slice(0,cuff.length*(sides+1)*3),root=new THREE.Vector3(sign*.005,cuff[0][0],cuff[0][1]);
    const along=new THREE.Vector3(),around=new THREE.Vector3(),point=new THREE.Vector3();
    const hip=new THREE.Vector3(sign*.039,.020,-.012),delta=new THREE.Vector3(),last=new THREE.Vector3(Infinity,0,0),inverse=new THREE.Quaternion();
    return function attachThigh(chest,leg){
      // The hip follows the thorax. The lower joint and all toes stay with their planted foot.
      delta.copy(hip).applyQuaternion(chest.quaternion).add(chest.position)
        .sub(leg.position).applyQuaternion(inverse.copy(leg.quaternion).invert())
        .sub(ankle.position).applyQuaternion(inverse.copy(ankle.quaternion).invert()).add(ankle.position).sub(root);
      if(delta.distanceToSquared(last)<.00015**2)return;
      last.copy(delta);
      const p=g.attributes.position;
      for(let i=0;i<cuff.length;i++){
        const influence=1-smooth(0,cuff.length-1,i);
        for(let j=0;j<=sides;j++){
          const k=i*(sides+1)+j;p.setXYZ(k,rest[k*3]+influence*delta.x,rest[k*3+1]+influence*delta.y,rest[k*3+2]+influence*delta.z);
        }
      }
      // Only the cuff deforms. The scutes and toe end retain their original normals.
      const normal=g.attributes.normal;
      for(let i=0;i<cuff.length;i++)for(let j=0;j<=sides;j++){
        const row=i*(sides+1),a=Math.max(0,i-1)*(sides+1)+j,b=Math.min(cuff.length,i+1)*(sides+1)+j;
        around.fromBufferAttribute(p,row+(j+1)%sides).sub(point.fromBufferAttribute(p,row+(j+sides-1)%sides));
        along.fromBufferAttribute(p,b).sub(point.fromBufferAttribute(p,a));
        around.cross(along).normalize();normal.setXYZ(row+j,around.x,around.y,around.z);
      }
      p.needsUpdate=normal.needsUpdate=true;g.computeBoundingSphere();
    };
  }
  const perchFeet=[-1,1].map(sign=>{
    const leg=new THREE.Group();rig.add(leg);leg.name='Reaching leg '+sign;
    leg.position.set(sign*.065,-.038,.09);leg.visible=false;
    // Let the hock tip backward about a planted foot as the legs take weight.
    // The tarsus stays rigid and the opposing toes keep their grip.
    const ankle=new THREE.Group();leg.add(ankle);ankle.name='Planted ankle '+sign;
    ankle.position.set(sign*.007,-.129,-.037);
    const attachThigh=scaledLeg(ankle,sign);
    const toes=[],sole=[],headings=[];
    for(let j=0;j<4;j++){
      const rear=j===3,heading=rear?Math.PI+sign*.12:(j-1)*.48+sign*.04;
      const toe=new THREE.Group();leg.add(toe);
      toe.position.set(sign*.007+(rear?0:(j-1)*.007),-.129,-.037+(rear?.009:0));
      toe.rotation.order='YXZ';toe.rotation.y=heading;toes.push(toe);headings.push(heading);
      const len=rear?.045:j===1?.058:.046;
      // Sample the bearing surfaces of the pads and the hook around the branch.
      for(const [height,reach] of [[-.033,.94],[-.027,1.06],[-.020,1.13],[-.011,.78],[-.010,.30],[-.007,0]]){
        sole.push(new THREE.Vector3(0,height,-reach*len).applyQuaternion(toe.quaternion).add(toe.position).add(leg.position));
      }
      taperedCurve(toe,'Toe pad',[[0,.002,0,.009],[0,-.003,-len*.30,.008],[0,-.001,-len*.55,.0072],[0,-.004,-len*.78,.0068],[0,-.004,-len*.86,.0058]],gold);
      const scales=new THREE.InstancedMesh(scuteShape,scute,3);
      for(let k=0;k<3;k++)scales.setMatrixAt(k,new THREE.Matrix4().makeTranslation(0,.002,-len*(.32+k*.21)));
      scales.computeBoundingSphere();toe.add(scales);
      taperedCurve(toe,'Hooked claw',[[0,-.004,-len*.80,.0055],[0,-.005,-len*.97,.0053],[0,-.011,-len*1.09,.0044],[0,-.020,-len*1.13,.0031],[0,-.027,-len*1.06,.0016],[0,-.033,-len*.94,.00035]],claw);
    }
    return {leg,ankle,toes,headings,sign,attachThigh,hip:leg.position.clone(),sole,stance:null,bearing:0,oldHeight:0,height:0};
  });
  function seatOnBranch(foot,stance,bearing,s){
    if(!stance?.supportAt)return 0;
    const moving=stance.moving===foot.sign;
    const target=moving?(stance.landingYaw??bearing):bearing;
    if(foot.stance!==stance||Math.abs(foot.bearing-target)>.00001){
      const cos=Math.cos(target),sin=Math.sin(target);
      let highest=-Infinity;
      for(const p of foot.sole){
        const surface=stance.supportAt(s.x+p.x*cos+p.z*sin,s.z-p.x*sin+p.z*cos);
        highest=Math.max(highest,surface-(s.y+p.y));
      }
      const height=Number.isFinite(highest)?clamp(highest,-.034,.015):0;
      // Sample the actual branch triangles only when a foot chooses new footing.
      foot.oldHeight=foot.stance===stance?foot.height:height;
      foot.height=height;foot.bearing=target;foot.stance=stance;
    }
    return moving?blend(foot.oldHeight,foot.height,smooth(.12,.88,stance.progress)):foot.height;
  }
  const tiltAngles=new THREE.Euler(),bodyTilt=new THREE.Quaternion(),levelFeet=new THREE.Quaternion(),bodyUp=new THREE.Vector3();
  const tailClear={stance:null,heading:0,folded:0,limit:0},tailRoot=new THREE.Vector3();
  const neckLean=new THREE.Quaternion(),sideAxis=new THREE.Vector3(1,0,0);
  const stepRotation=new THREE.Quaternion(),standingAxis=new THREE.Vector3(0,1,0),weightShift=new THREE.Vector3();
  const blend=(flight,landing,amount)=>flight+(landing-flight)*amount;
  let phase = 0, effort = 0, tuck = 0, lastBank = 0, turnDemand = 0;
  let armSweep=0,handSweep=0,tailBrake=0,wingBrake=0,handBrake=0,glideFlex=0,legHang=0;
  let previousHeading,previousFlight,perchPivot=0;
  const wrap = angle => Math.atan2(Math.sin(angle),Math.cos(angle));
  const lastPosition=new THREE.Vector3(),gazeOrigin=new THREE.Vector3();
  const localHead=new THREE.Quaternion(),worldHead=new THREE.Quaternion(),headAngles=new THREE.Euler(0,0,0,'YXZ');
  const neckPose=new THREE.Euler(0,0,0,'YXZ'),neckOrientation=new THREE.Quaternion();
  let gazeTime=-1,trackYaw=0,lockedYaw=0,lockedPitch=0,allowedShift=0,scanAt=3,scanEnds=0,scanNumber=0,lastAim=null;
  // Median normalized yaw excursion from 31 measured head turns in eight
  // Harris's hawk flights. CC0 head orientations: doi:10.17617/3.LVTWX0.
  // Retarget the timing to the eagle's actual bearing and neck limits.
  const headTurnCurve=[0,.0413,.0902,.1624,.2703,.4076,.5354,.6606,.7755,.8650,.9284,.9662,1];
  let shiftStart=-1,shiftTime=.082,fromYaw=0,fromPitch=0,shiftYaw=0,shiftPitch=0,wasWatchingSubject=false;

  function updateGaze(time,step,pitch,bank,focus,fold,s,reset){
    const course=s.yaw??0,heading=course+(s.yawSlip??0), x=s.x??0, y=s.y??0, z=s.z??0;
    const dx=x-lastPosition.x,dz=z-lastPosition.z,planar=Math.hypot(dx,dz);
    const path=s.path??pitch;
    if(reset){
      trackYaw=course;lockedYaw=heading;lockedPitch=.66*path;
      shiftStart=-1;allowedShift=time;scanAt=time+3.6;scanEnds=0;scanNumber=0;lastAim=null;wasWatchingSubject=false;
    }else if(planar>.002){
      // Flight direction includes crosswind drift. Filter frame-to-frame motion
      // so head and body can briefly disagree without a twitch at yaw wraparound.
      trackYaw+=wrap(Math.atan2(-dx,-dz)-trackYaw)*(1-Math.exp(-7*step));
    }else if(fold>=.98){
      // Standing still, the bird may turn right round on its perch. Keep the
      // flying gaze facing forward so the launch does not begin by looking
      // back along the way it arrived.
      trackYaw=course;lockedYaw=heading;lockedPitch=.66*path;shiftStart=-1;allowedShift=time;
    }
    lastPosition.set(x,y,z);gazeTime=time;
    localHead.setFromEuler(headAngles.set(pitch,heading,bank,'YXZ'));
    gazeOrigin.copy(neck.position).applyQuaternion(neckBase.quaternion).add(neckBase.position)
      .applyQuaternion(chest.quaternion).add(chest.position).applyQuaternion(localHead).add(lastPosition);
    const turn=clamp(s.gazeTurn??0,-1,1);
    const looking=clamp(s.gazeLook??0,-1,1);
    let tracking=false,watchingSubject=false,desiredYaw=trackYaw,desiredPitch=.74*path;
    if(shiftStart>=0){
      const at=clamp((time-shiftStart)/shiftTime,0,1)*(headTurnCurve.length-1);
      const i=Math.min(headTurnCurve.length-2,Math.floor(at));
      const fraction=blend(headTurnCurve[i],headTurnCurve[i+1],at-i);
      lockedYaw=fromYaw+shiftYaw*fraction;lockedPitch=fromPitch+shiftPitch*fraction;
      if(time>=shiftStart+shiftTime)shiftStart=-1;
    }
    // 0 the selected perch, 1 the attention chosen by eagle-motion.js (a perch,
    // animal or landmark, held through a bank for as long as the neck can
    // reach), 2 an arrival landmark, 3 a passing animal on a quiet glide.
    for(let i=0;i<4&&!looking&&!tracking&&fold<.98;i++){
      const subject=i===3,intent=i===1;
      if(subject&&(Math.abs(turn)>.06||focus>.28||fold>.05||Math.abs(s.climb??0)>.13))continue;
      const aim=i===0?s.gazeTarget:intent?s.gazeIntent:i===2?s.gazeLandmark:s.gazeSubject;
      if(!aim||!Number.isFinite(aim.x)||!Number.isFinite(aim.y)||!Number.isFinite(aim.z))continue;
      const offsetX=aim.x-gazeOrigin.x,offsetZ=aim.z-gazeOrigin.z,distance=Math.hypot(offsetX,offsetZ);
      const bearing=Math.atan2(-offsetX,-offsetZ);
      const offset=wrap(bearing-heading),elevation=Math.atan2(aim.y-gazeOrigin.y,distance);
      const landing=i===0&&s.gazeLanding,hold=lastAim===aim;
      const range=landing||intent?Infinity:i===2?1800:130,arc=landing?1.38:intent?1.28:i===2?1.12:.84;
      tracking=distance>.24&&distance<range*(hold?1.14:1)&&Math.abs(offset)<arc+(hold?.075:0)
        &&(landing||intent||(Math.abs(elevation-path)<.68&&turn*offset<.28));
      if(tracking){
        desiredYaw=bearing;desiredPitch=elevation;lastAim=aim;watchingSubject=subject;
        scanEnds=0;scanAt=time+2.4;
      }
    }
    if(wasWatchingSubject&&!watchingSubject){shiftStart=-1;allowedShift=time;}
    wasWatchingSubject=watchingSubject;
    if(!tracking){
      // The eyes go into a turn ahead of the body, as soon as it is asked for.
      const turnAngle=clamp(.50*bank-.80*turn,-.89,.89);
      lastAim=null;
      // A gliding or circling eagle keeps searching: short, uneven looks to
      // the side, some of them down at the ground.
      const commuting=Math.abs(turnAngle)<.34&&focus<.25&&fold<.2&&Math.abs(path)<.25&&!looking;
      if(commuting&&time>=scanAt){
        ++scanNumber;scanEnds=time+.95+.6*Math.abs(Math.sin(scanNumber*3.1));
        scanAt=time+3.2+1.4*Math.sin(scanNumber*2.4);
      }
      if(!commuting){scanEnds=0;scanAt=time+2.3;}
      const inspecting=time<scanEnds;
      // Sides come in no fixed order; far enough round to show the bill.
      const scan=inspecting?(Math.sin(scanNumber*2.9+.4)>-.1?1:-1)*(.80+.20*Math.sin(scanNumber*1.73)):0;
      desiredYaw=trackYaw+turnAngle+scan+looking*.98;
      // Mostly a level look; every third one goes down to the ground.
      desiredPitch=clamp(.74*path-.022+(inspecting?(scanNumber%3===0?-.30:.06):0),-.88,.52);
    }
    const yawError=wrap(desiredYaw-lockedYaw),pitchError=desiredPitch-lockedPitch;
    if(shiftStart<0){
      if(time>=allowedShift&&(Math.abs(yawError)>.195||Math.abs(pitchError)>.103)){
        fromYaw=lockedYaw;fromPitch=lockedPitch;
        shiftYaw=clamp(yawError,-.44,.44);shiftPitch=clamp(pitchError,-.29,.29);
        shiftTime=.073+.026*smooth(.12,.46,Math.hypot(shiftYaw,shiftPitch));
        shiftStart=time;allowedShift=time+shiftTime+.12;
      }else if(tracking&&Math.abs(yawError)<.195&&Math.abs(pitchError)<.103){
        // Keep the perch in view as its bearing drifts, between reacquisitions.
        const follow=1-Math.exp(-21*step);
        lockedYaw+=yawError*follow;lockedPitch+=pitchError*follow;
      }
    }
    // Convert the desired nearly level world head into the moving thorax's
    // frame. This stabilizes a fixation even while bank and pitch change together.
    localHead.multiply(chest.quaternion).invert();
    // The neck cannot nod more than 68 degrees below the breast. Ask for no
    // more than that here: past a right angle the conversion below flips, and
    // in the last moment of a flare, with the breast reared up and the perch
    // under the bill, the head jerked aside and tilted.
    worldHead.setFromEuler(headAngles.set(Math.max(lockedPitch,pitch+chest.rotation.x-1.19),lockedYaw,bank*.17,'YXZ'));
    headAngles.setFromQuaternion(localHead.multiply(worldHead),'YXZ');
    const flightYaw=clamp(headAngles.y,-1.33,1.33),flightNod=clamp(headAngles.x,s.gazeLanding?-1.19:-.72,.62),flightRoll=clamp(headAngles.z,-.98,.98);
    // Perched, the head is aimed in the bird's level frame, not the frame of
    // its upright breast: it turns about the world's vertical and nods about
    // its own level axis, so it stays level over a shoulder and can look well
    // down below the perch. The breast's pitch is taken back out where the
    // bones are set, below.
    const yaw=blend(flightYaw,clamp(s.perchLook??0,-1.42,1.42),fold);
    const nod=blend(flightNod,clamp(s.perchLookPitch??0,-1,1.05),fold);
    const roll=blend(flightRoll,0,fold);
    const settle=reset?1:1-Math.exp(-65*step),maxMotion=reset?Math.PI:8.6*step;
    neckPose.y+=clamp((yaw-neckPose.y)*settle,-maxMotion,maxMotion);
    neckPose.x+=clamp((nod-neckPose.x)*settle,-maxMotion,maxMotion);
    neckPose.z+=clamp((roll-neckPose.z)*settle,-maxMotion,maxMotion);
    // Share flexion along the cervical column. The upper nape turns with
    // the rigid cranium; the lower hackles stay in contact with the mantle.
    const lean=fold*chest.rotation.x;
    neckBase.rotation.set((neckPose.x-lean*.45)*.37,neckPose.y*.36,neckPose.z*.29,'YXZ');
    neck.quaternion.copy(neckBase.quaternion).invert().multiply(neckLean.setFromAxisAngle(sideAxis,-lean)).multiply(neckOrientation.setFromEuler(neckPose));
  }
  // Slow, irregular trim of a gliding wing. Two incommensurate waves and a
  // quicker one never line up, so no pose returns on a visible cycle.
  const neckHome=neckBase.position.clone();
  const trimWave=(t,a,b,c)=>.56*Math.sin(t*a+c)+.31*Math.sin(t*b+c*2.3)+.13*Math.sin(t*(a+b)*1.7+c*4.1);
  // Every few seconds one hand, or both, flexes and reopens to spill lift.
  function handFlex(t,sign){
    const slot=Math.floor(t/4.7),n=Math.sin(slot*127.1+3.7)*43758.5453,h=n-Math.floor(n);
    const m=Math.sin(slot*311.7+1.3)*24634.6345,k=m-Math.floor(m);
    if(h<.22)return 0;
    const at=t-slot*4.7-.4-2.4*k,length=.62+.55*h;
    if(at<=0||at>=length)return 0;
    const side=h<.52?-1:h<.82?1:0;
    const pulse=Math.sin(Math.PI*Math.pow(at/length,.8));
    return pulse*pulse*(side===0||side===sign?1:.22)*(.55+.45*k);
  }
  // One wingbeat as posed keys, starting at the top of the stroke. The arm
  // starts up while the hand still trails down, the wrist then leads the
  // recovery with the hand hanging folded behind it, and the hand flicks open
  // last. The wing pronates going down and supinates coming up.
  const beatAt=[0,.14,.28,.42,.54,.66,.77,.88];
  const beatKeys={
    lift:      [0.64, 0.48, 0.08, -0.36, -0.62, -0.33, 0.1, 0.46],
    sweep:     [ .04,-.13,-.19,-.13, .01, .21, .29, .18],
    twist:     [ .00,-.09,-.13,-.11,-.01, .11, .15, .09],
    elbowUp:   [ .02,-.02,-.03,-.06,-.07, .05, .17, .11],
    elbowFold: [ .03, .00,-.02, .01, .11, .37, .47, .27],
    wristUp:   [0.07, 0.05, 0.09, 0.04, -0.18, -0.44, -0.42, -0.12],
    wristBack: [0.05, -0.05, -0.07, 0, 0.3, 0.7, 0.72, 0.3],
    wristTwist:[ .00,-.13,-.19,-.14, .00, .10, .12, .07],
    open:      [ .12, .19, .23, .19, .02,-.22,-.24,-.02],
    vane:      [ .00,-.03,-.05,-.04, .02, .10, .12, .06]
  };
  const beatPose={};
  function poseBeat(phase){
    const u=(((phase+.22)/(2*Math.PI))%1+1)%1,n=beatAt.length;
    let i=n-1;while(beatAt[i]>u)i--;
    const t0=beatAt[i],t1=i+1<n?beatAt[i+1]:1,h=t1-t0,a=(u-t0)/h,a2=a*a,a3=a2*a;
    const before=beatAt[(i+n-1)%n]-(i?0:1),after=beatAt[(i+2)%n]+(i+2<n?0:1);
    for(const name in beatKeys){
      const k=beatKeys[name],p=k[(i+n-1)%n],q=k[i],r=k[(i+1)%n],w=k[(i+2)%n];
      const m0=(r-p)/(t1-before)*h,m1=(w-q)/(after-t0)*h;
      beatPose[name]=(2*a3-3*a2+1)*q+(a3-2*a2+a)*m0+(3*a2-2*a3)*r+(a3-a2)*m1;
    }
    // Where the air presses on the hand, and where it is carried back up unloaded.
    beatPose.pressing=Math.max(0,Math.sin(Math.PI*(u-.02)/.52))*(u<.54?1:0);
    beatPose.unloaded=u>.58&&u<.94?Math.sin(Math.PI*(u-.58)/.36):0;
    return beatPose;
  }
  // Bumps of rough air: each arrives unannounced, lifts one hand or both and is
  // caught within half a second. Slot timing is hashed, so there is no cycle.
  const hashed=n=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x);};
  function airBump(t,sign){
    let sum=0;
    for(const [every,seed,size] of [[.83,3,1],[1.91,41,.8]]){
      const slot=Math.floor(t/every);
      for(let k=slot-1;k<=slot;k++){
        const h=hashed(k+seed);if(h<.18)continue;
        const at=(t-(k+.7*hashed(k*3+seed))*every)/(.45+.3*hashed(k*5+seed));
        if(at<=0||at>=1)continue;
        const side=h<.48?-1:h<.78?1:0;
        sum+=size*(.45+.55*hashed(k*7+seed))*(h<.6?1:-1)*Math.sin(2*Math.PI*Math.pow(at,.7))*(1-at)*(1-at)*2.2
          *(side===0?1:side===sign?1:.12);
      }
    }
    return clamp(sum,-1.3,1.3);
  }
  // A gliding bird is never quite level: every second or two rising air takes
  // one wing, or drops out from under it, and the bird catches it. Smooth
  // pulses placed by a hash, so nothing repeats and nothing shakes.
  const AIR_SLOT=1.6;
  function airLift(t,sign){
    let sum=0;
    const slot=Math.floor(t/AIR_SLOT);
    for(let k=slot-2;k<=slot;k++){
      const h=hashed(k+17.3);
      if(h<.10)continue;
      const u=(t-(k+.7*hashed(k*3+5.1))*AIR_SLOT)/(1.5+1.3*hashed(k*5+2.7));
      if(u<=0||u>=1)continue;
      const side=(k&1?1:-1)*(hashed(k*7+1.9)<.24?-1:1);
      const strength=(.66+.34*hashed(k*11+.7))*(h<.34?-.75:1);
      const share=side===sign?1:hashed(k*13+4.2)<.2?.7:-.24;
      sum+=strength*share*smooth(0,.30,u)*(1-smooth(.30,1,u));
    }
    return clamp(sum,-1.15,1.15);
  }
  // Now and then a glide is broken by half a stroke, a shrug that settles the
  // wings: the arms lift a little, push down and come back.
  const hump=(u,a,m,b)=>smooth(a,m,u)*(1-smooth(m,b,u));
  const shrugPose={arm:0,hand:0,fold:0};
  function shrug(t){
    const slot=Math.floor(t/8.6),u=(t-(slot*8.6+1.2+5.6*hashed(slot+.5)))/(.85+.2*hashed(slot*3+1.5));
    const size=.7+.3*hashed(slot*5+2.5);
    shrugPose.arm=size*(.75*hump(u,0,.22,.46)-hump(u,.26,.52,.92));
    shrugPose.hand=size*(.75*hump(u,.08,.30,.54)-hump(u,.34,.60,1));
    shrugPose.fold=size*hump(u,0,.24,.55);
    return shrugPose;
  }
  // Balance state: how quiet the real air is, the speed the wrists have settled
  // to, the look being held, and the count of strokes.
  let calm=1,swift=.3,surge=0,lastSpeed=NaN,neckRaise=0,strokes=0,lastStroke=0,eased=0,bodyRoll=0,bodyHeave=0;
  let rollCue=0,tailCue=0,swayAt=0,swayRate=0,rough=0;
  const motion=window.makeEagleMotion?.(THREE,{object,chest,neckBase,neck,rudder,tailRays,wings,feet:tuckedFeet,
    uniforms:{eyeLids,featherTurb,featherSlip,featherFluff}});
  function update(dt, time, flapping, pitch = 0, bank = 0, air = {}) {
    const step = clamp(dt, 0, .1);
    const approach = rate => 1 - Math.exp(-rate * step);
    const reset=gazeTime<0||time<gazeTime||(step===0&&air!==previousFlight)||lastPosition.distanceToSquared(gazeOrigin.set(air.x??0,air.y??0,air.z??0))>
      Math.max(9,(air.airspeed??18)*step*3+4)**2;
    previousFlight=air;
    // Choose what the eagle is attending to before the head is posed.
    motion?.attend?.(step,time,air,bank);
    if(reset){
      lastBank=bank;previousHeading=air.yaw??0;turnDemand=perchPivot=0;napeTwist.value.set(0,0);
      for(const wing of wings)wing.wristLoad=wing.tipLoad=0;
      lastSpeed=NaN;neckRaise=0;bodyRoll=bodyHeave=0;calm=1;
      rollCue=tailCue=swayRate=rough=0;swayAt=bank;
    }
    phase = Number.isFinite(air.phase) ? air.phase : (phase + step * 11.4) % (2 * Math.PI);
    const requestedEffort = Number.isFinite(air.effort) ? air.effort : (flapping ? 1 : 0);
    effort = reset?requestedEffort:effort+(requestedEffort-effort)*approach(9);
    const dive = Number.isFinite(air.tuck) ? air.tuck : smooth(.20, .68, -pitch);
    const desiredTuck=dive*(1-effort);
    tuck=reset?desiredTuck:tuck+(desiredTuck-tuck)*approach(3.6);
    const stall = clamp(air.stall || 0, 0, 1);
    const load = clamp((air.loadFactor ?? 1) - 1, -.6, 1.7);
    const rollRate = step > .0001 ? clamp((bank - lastBank) / step, -2.3, 2.3) : 0;
    lastBank = bank;
    turnDemand += (rollRate - turnDemand) * approach(5);
    const fold=clamp(air.perchFold||0,0,1),grip=clamp(air.perchGrip||0,0,1),flare=clamp(air.perchFlare||0,0,1);
    const folded=smooth(0,1,fold);
    // Projected span governs an opposing elbow/carpus linkage. The primaries
    // follow the upper arm through reversal as the wing unloads and opens.
    const extension=clamp(air.wingExtension??(1-.53*tuck),.38,1);
    const desiredSweep=Math.acos(extension);
    const brake=Math.max(clamp(air.brakeSpread||0,0,1),flare);
    if(reset){
      // A restart or landmark arrival starts a new flight in this same rig.
      armSweep=handSweep=desiredSweep;tailBrake=wingBrake=handBrake=brake;glideFlex=NaN;legHang=0;
    }else{
      armSweep+=(desiredSweep-armSweep)*approach(12);
      handSweep+=(armSweep-handSweep)*approach(9);
      tailBrake+=(brake-tailBrake)*approach(17);
      wingBrake+=(brake-wingBrake)*approach(11);
      handBrake+=(wingBrake-handBrake)*approach(8);
    }
    // How far into the closed stoop shape the wings are. Braking opens it.
    const stoop=smooth(.22,.94,tuck)*(1-folded)*(1-smooth(.12,.55,wingBrake));
    // The closed-wing shape lends its stacked vanes to the stoop.
    const shut=smooth(.40,.97,fold);
    for(const mesh of featherMeshes){mesh.morphTargetInfluences[0]=shut;mesh.morphTargetInfluences[1]=stoop*(1-shut);}
    // The wrist comes forward before the hand opens during the pitch-up.
    // This briefly gives the planform an M between approach and full flare.
    const flareFlex=clamp((tailBrake-handBrake)*2.4,0,1);
    const rollTrim=clamp(air.turnTrim??(-turnDemand*.45),-1,1);
    const arrest=smooth(.15,.92,wingBrake);
    const speed=air.airspeed??17.5;
    // A gliding eagle sheds span as dynamic pressure builds: the wrists come
    // forward and the hands sweep back. Strokes, brakes and a tuck override it.
    const flexWanted=smooth(19,32,speed)*(1-brake)*(1-.85*effort)*(1-tuck)*(1-folded);
    glideFlex=Number.isFinite(glideFlex)?glideFlex+(flexWanted-glideFlex)*approach(2.6):flexWanted;
    const fixation=Math.max(tuck,arrest*.86,smooth(21,36,speed)*.75,stall*.5);
    // Strokes ease in and die away, and no two have the same depth or rhythm.
    const strokeU=(((phase+.22)/(2*Math.PI))%1+1)%1;
    if(reset){strokes=0;eased=effort;}
    else if(strokeU<lastStroke-.5)strokes++;
    lastStroke=strokeU;
    eased+=(effort-eased)*approach(effort>eased?7:4.2);
    if(reset)eased=effort;
    const depthOf=k=>.68+.44*hashed(k*9+3.3);
    const depth=blend(depthOf(strokes),depthOf(strokes+1),smooth(.55,1,strokeU));
    const rhythm=(hashed(strokes*5+1.7)-.5)*.10;
    const liftStroke=Math.cos(phase),beat=poseBeat(phase+2*Math.PI*rhythm*Math.sin(2*Math.PI*strokeU));
    // The air is never quite still under a gliding eagle; rough air says so more.
    const unrest=(.75+.55*clamp(Math.abs(air.gust??0),0,1)+.9*clamp(Math.abs((air.wingLoadLeft??0)-(air.wingLoadRight??0)),0,1));
    const separation=Math.max(stall,arrest);
    separatedFlow.value=separation*(1-folded);
    const footPlant=smooth(.37,.95,grip);
    // Stand taller and carry the tail while shuffling around a cross-branch.
    const heading=air.yaw??0,yawChange=heading-(previousHeading??heading);
    previousHeading=heading;
    const yawSpeed=Math.abs(Math.atan2(Math.sin(yawChange),Math.cos(yawChange)))/Math.max(.001,step);
    const branchTurn=air.perchOnRock ? 0 : folded*footPlant*smooth(.3,1.9,yawSpeed);
    perchPivot+=(branchTurn-perchPivot)*approach(branchTurn>perchPivot?14:7);
    // The bird stands into the grip while the outer primaries pass its flanks.
    const gatheringWings=smooth(.34,.66,fold)*(1-smooth(.87,1,fold));
    const legSupport=footPlant*(.061*(1-folded)+.032*gatheringWings+.026*perchPivot);
    // The breast heaves against each stroke, and nods as the wings pass ahead
    // of it at the bottom and behind it at the top.
    const breastHeave = -.008 * effort * liftStroke, breastNod = -.045 * effort * Math.cos(phase - .45);
    chest.position.y = breastHeave;
    chest.rotation.x = breastNod;
    const soaring=(1-folded)*(1-.75*effort)*(1-.8*tuck)*(1-.7*wingBrake);
    chest.rotation.x+=.016*soaring*trimWave(time,.57,1.19,.8);
    chest.position.y=blend(chest.position.y,.053+.002*Math.sin(time*2.2),folded)+legSupport*Math.cos(pitch);
    chest.position.z=-legSupport*Math.sin(pitch);
    // A bald eagle at rest on a limb sits nearly upright, breast over its
    // feet and tail hanging behind the branch. On a ledge it stands lower,
    // so the tail clears the rock.
    const stand=air.perchOnRock ? .9 : 1.15;
    chest.rotation.x=blend(chest.rotation.x+.11*flare,stand+.006*Math.sin(time*2.2),folded);
    for (const part of tuckedFeet)part.visible=grip<.18;
    // As the breast pitches up the feet keep reaching toward the perch. The
    // yaw belongs to the bird; the ankles counter the body's pitch and bank.
    if(footPlant>0){
      bodyTilt.setFromEuler(tiltAngles.set(pitch,0,bank,'YXZ')).invert();
      levelFeet.identity().slerp(bodyTilt,footPlant);
    }else levelFeet.identity();
    const compression=clamp(air.perchCompression??0,0,1)*footPlant;
    const stance=air.perchStep;
    const swing=stance?.moving ? Math.sin(Math.PI*clamp(stance.progress,0,1))**2 : 0;
    // Where the glide is left to itself the bird balances. Real gusts, strokes,
    // braking and perching all take over from it.
    const rawCalm=1-smooth(.08,.40,Math.max(Math.abs(air.wingLoadLeft??0),Math.abs(air.wingLoadRight??0)));
    calm=reset?rawCalm:calm+(rawCalm-calm)*approach(rawCalm<calm?5:1.2);
    const glide=(1-folded)*(1-smooth(.04,.45,effort))*(1-.85*tuck)*(1-wingBrake)*(1-flare)*(1-smooth(0,.3,grip));
    const balance=glide*(1-.45*smooth(.35,.9,Math.abs(bank)))*(.55+.45*calm);
    // The hands come back as the speed builds and spread again as it bleeds off.
    const swiftWanted=smooth(14.5,21,speed);
    swift=Number.isFinite(lastSpeed)?swift+(swiftWanted-swift)*approach(1.6):swiftWanted;
    const surgeNow=Number.isFinite(lastSpeed)&&step>.0001?clamp((speed-lastSpeed)/step,-4,4):0;
    surge+=(surgeNow-surge)*approach(2.5);lastSpeed=speed;
    const quick=glide*(swift-.3+.06*surge);
    const shrugging=shrug(time),shrugged=balance*(1-smooth(.3,.8,Math.abs(bank)));
    // The body rocks toward the lifted wing, then is brought back a moment later.
    const tipping=(airLift(time-.14,1)-airLift(time-.14,-1))-.55*(airLift(time-.70,1)-airLift(time-.70,-1));
    const rising=airLift(time-.14,1)+airLift(time-.14,-1);
    bodyRoll=.046*balance*tipping;
    bodyHeave=.015*balance*rising-.018*shrugged*shrugging.arm;
    // A turn is a sequence. The head goes first; the physics is already
    // asking for roll, so the wings shape for it, then the tail, and the body
    // trails them and swings a little past as it arrives or levels out.
    const ordered=glide*(1-.8*tuck)*(1-wingBrake);
    const asked=Math.sign(-rollTrim)*smooth(.10,.85,Math.abs(rollTrim))*ordered;
    rollCue+=(asked-rollCue)*approach(8);
    tailCue+=(rollCue-tailCue)*approach(5);
    if(reset){rollCue=tailCue=swayRate=0;swayAt=bank;}
    else for(let left=step;left>1e-6;left-=1/240){
      const h=Math.min(left,1/240);
      swayRate+=(49*(bank-swayAt)-5.2*swayRate)*h;swayAt+=swayRate*h;
    }
    const sway=clamp(swayAt-bank,-.19,.19)*ordered;
    // Held in a steep bank the wings are working against the load.
    const holding=ordered*smooth(.42,.85,Math.abs(bank))*(1-Math.min(1,1.5*Math.abs(rollCue)));
    const strainAt=time*1.45+11.3;
    const breathe=.5*(airLift(time*1.1+23,1)+airLift(time*1.1+23,-1));
    // Rough air, as the wind field reports it: calm between patches, then busy.
    const roughNow=Math.max(smooth(.06,.6,Math.abs(air.gust??0)),
      smooth(.05,.35,.5*(Math.abs(air.wingLoadLeft??0)+Math.abs(air.wingLoadRight??0))));
    rough+=(roughNow-rough)*approach(roughNow>rough?3:.8);
    const rougher=rough*glide,gustAt=time*1.9+37.7;
    const gustPair=airLift(gustAt-.15,1)-airLift(gustAt-.15,-1),gustBoth=airLift(gustAt-.1,1)+airLift(gustAt-.1,-1);
    // Quick kicks, half a second or so each, ride on the slower heave.
    const kickAt=time*3.1+71;
    const kickPair=airLift(kickAt-.22,1)-airLift(kickAt-.22,-1),kickBoth=airLift(kickAt-.2,1)+airLift(kickAt-.2,-1);
    const strainPair=airLift(strainAt-.14,1)-airLift(strainAt-.14,-1),strainBoth=airLift(strainAt-.3,1)+airLift(strainAt-.3,-1);
    bodyRoll+=sway+.030*holding*strainPair+.055*rougher*gustPair+.040*rougher*kickPair;
    bodyHeave+=.010*holding*breathe+.013*rougher*gustBoth+.008*rougher*kickBoth;
    chest.position.x=0;
    chest.position.y+=bodyHeave;
    chest.position.addScaledVector(bodyUp.set(0,1,0).applyQuaternion(levelFeet),-.038*compression);
    chest.rotation.x-=.15*compression;
    if(swing>0){
      // Unweight the moving foot. The breast stays over the one clasping the limb.
      weightShift.set(-stance.moving*.020,.007,0).applyQuaternion(levelFeet);
      chest.position.addScaledVector(weightShift,swing);
    }
    const closing=Math.max(smooth(.48,.96,fold),smooth(.90,1,grip));
    // Over the last half second the feet swing out ahead of the breast with the
    // talons spread wide, then come back under it as they take the perch.
    const reach=clamp(flare*1.5,0,1)*smooth(.04,.42,grip)*(1-smooth(.90,1,grip));
    for(const foot of perchFeet){
      const {leg,ankle,toes,headings,sign,hip}=foot;
      leg.visible=grip>.012;
      // Each planted claw holds its own compass bearing around the common
      // perch point, even as the breast yaws and the near wing folds.
      const footYaw=sign<0?stance?.leftYaw:stance?.rightYaw;
      const localYaw=Number.isFinite(footYaw)?wrap(footYaw-heading-(air.yawSlip??0)):0;
      stepRotation.setFromAxisAngle(standingAxis,localYaw).premultiply(levelFeet);
      const inSwing=stance?.moving===sign?swing:0;
      const seat=seatOnBranch(foot,stance,footYaw,air);
      // A reaching leg is fully extended, so the foot clears the breast feathers.
      leg.position.set(hip.x,hip.y,hip.z-.025*reach).applyQuaternion(stepRotation)
        .addScaledVector(bodyUp,seat+.050*inSwing-.056*reach);
      leg.rotation.set(blend(blend(-1.78,0,smooth(.025,.96,grip)),.48,reach),0,sign*(.10*Math.sin(grip*Math.PI)+.09*reach));
      leg.quaternion.premultiply(stepRotation);
      ankle.rotation.x=.48*compression+.31*inSwing;
      if(leg.visible)foot.attachThigh(chest,leg);
      toes.forEach((toe,j)=>{
        toe.rotation.x=blend(-.33,0,closing)+.19*(1-grip)-.27*inSwing+.62*reach;
        toe.rotation.y=headings[j]+(j<3?(j-1)*.34*reach:0);
      });
    }
    // The landing sequence places the feet itself; this is for a slow check
    // in open air.
    const hanging=smooth(.45,.9,wingBrake)*(1-smooth(12,16,speed))*(1-folded)*(flare>0||grip>.012?0:1);
    legHang+=(hanging-legHang)*approach(4);
    if(legHang>.04&&grip<=.012){
      for (const part of tuckedFeet)part.visible=false;
      for(const {leg,ankle,toes,headings,sign,hip,attachThigh} of perchFeet){
        leg.visible=true;
        leg.position.set(hip.x,hip.y-.022*legHang,hip.z+.03*(1-legHang));
        leg.rotation.set(blend(-1.62,-.62,legHang)+.03*Math.sin(time*5.3+sign),0,sign*.07*legHang);
        ankle.rotation.x=0;
        attachThigh(chest,leg);
        toes.forEach((toe,j)=>{toe.rotation.x=-.25;toe.rotation.y=headings[j];});
      }
    }
    for(const wing of wings){
      const {sign,shoulder,elbow,wrist,fan,alula}=wing;
      // Pressure raises the arm first. The outer hand and primary shafts
      // follow it with successively longer time constants and twist to unload.
      const sideLoad=clamp((sign<0?air.wingLoadLeft:air.wingLoadRight)??0,-1,1)*(1-folded);
      wing.wristLoad+=(sideLoad-wing.wristLoad)*approach(11);
      wing.tipLoad+=(wing.wristLoad-wing.tipLoad)*approach(8);
      const wristLoad=wing.wristLoad,tipLoad=wing.tipLoad;
      featherLoads.value.setComponent(sign<0?0:1,tipLoad);
      const gustTuck=clamp(air.wingGustTuck??0,0,1)*(1-folded);
      const innerBank=clamp(-sign*bank,0,1);
      const roll=sign*rollTrim; // positive on the wing whose lift must fall
      const trim=.0014*Math.sin(time*1.73+sign*.82);
      // A quiver runs through the hands when the air is tearing past them.
      const tremble=smooth(24,40,speed)*(1-folded)*(.6*Math.sin(time*71+sign*2.1)+.4*Math.sin(time*113+sign));
      const unloaded=Math.max(0,roll);
      const soar=soaring*(1-.3*smooth(.35,.9,Math.abs(bank)));
      // Both arms ride up and down together; the hands also correct each side.
      const ride=soar*trimWave(time,.43,1.07,.3),correct=soar*trimWave(time,.83,1.91,1.7+sign*1.9);
      const flex=soar*handFlex(time,sign);
      const bump=soaring*unrest*(1-folded)*airBump(time,sign),lagged=soaring*unrest*(1-folded)*airBump(time-.07,sign);
      // Raised wings brake a slow flare. At speed the same pull is met with
      // the wing held flatter, its hands swept and the fingers bowing.
      const fast=smooth(19,30,speed),hardPull=fast*smooth(1.25,2.1,air.loadFactor??1)*(1-tuck)*(1-folded);
      const cup=1-.75*fast,heft=load*(1-.55*fast);
      const pull=smooth(1.12,1.85,air.loadFactor??1)*(1-effort)*(1-tuck)*(1-folded)*(1-.7*fast)*(1-wingBrake);
      // The two wings do different work in a turn. The outer one is held out
      // and slightly high; the inner one is drawn in, its hand rolled nose
      // down, and both keep making small corrections of their own.
      const turning=smooth(.16,.75,Math.abs(bank))*(1-effort)*(1-tuck)*(1-folded)*(1-wingBrake);
      const inside=turning*(sign*bank<0?1:0),outside=turning*(sign*bank>0?1:0);
      const busy=turning*trimWave(time,2.3,3.7,sign*2.9+1.2),feel=turning*trimWave(time,3.1,4.9,sign*1.3);
      // The arm feels the air first, the hand a moment later, and the bird's own
      // answer follows: the lifted wrist gives way, the sinking one reaches out.
      const lift=balance*airLift(time,sign),handLift=balance*airLift(time-.10,sign),caught=balance*airLift(time-.46,sign);
      const spill=Math.max(0,caught),reaching=Math.max(0,-caught);
      const half=shrugged*(sign>0?.86:1);
      // Rolling in, the inner wing drops and draws in and the outer one reaches
      // out with its fingers bent up; rolling out, the two trade places.
      const drawnIn=Math.max(0,-sign*rollCue),reachOut=Math.max(0,sign*rollCue);
      const strain=holding*airLift(strainAt,sign),strainHand=holding*airLift(strainAt-.12,sign);
      const buffet=rougher*airLift(gustAt,sign),buffetHand=rougher*airLift(gustAt-.15,sign);
      const kick=rougher*airLift(kickAt,sign),kickHand=rougher*airLift(kickAt-.16,sign);
      const armLift=.047+.10*ride+.062*correct+.048*bump-.075*flex+trim+.053*heft-.13*roll+.28*wingBrake*cup+.245*sideLoad-.30*gustTuck+
        .102*lift-.036*caught+.13*half*shrugging.arm-.30*drawnIn+.015*reachOut+.09*strain+.14*buffet+.115*kick;
      // Each arm beats a touch differently; no two strokes are twins.
      const drive=eased*depth*(1+.035*Math.sin(time*1.9+sign*1.3)+.025*Math.sin(time*3.1+sign*.4));
      // Under load the whole wing bows upward from the arm outward.
      const bow=clamp(load,0,1.2)*(1-.5*fast)*(1-folded)*(1-tuck)*(1-effort);
      // The fingers bow under whatever they carry and spring back past level
      // when it comes off: the stroke, the pull of a turn, a bump of air.
      const carried=(air.loadFactor??1)*(1-effort)+effort;
      const bendWanted=(1-folded)*(1-.92*tuck)*(.34*clamp(carried,-.6,2.6)+effort*(.82*beat.pressing-.55*beat.unloaded)
        +.45*tipLoad+.25*stall+.55*pull+.14*outside-.10*inside)+.16*tremble*smooth(.3,1.6,Math.abs(carried))+.18*bump
        +.55*handLift-.60*half*shrugging.hand+.36*reachOut-.36*drawnIn+.34*strainHand+.65*buffetHand+.75*kickHand+.23*holding*breathe
        +(1-folded)*(1-tuck)*.10*feel;
      if(reset){wing.bend=bendWanted;wing.bendRate=0;}
      else for(let left=step;left>1e-6;left-=1/240){
        const h=Math.min(left,1/240);
        wing.bendRate+=(1150*(bendWanted-wing.bend)-24*wing.bendRate)*h;wing.bend+=wing.bendRate*h;
      }
      primaryFlex.value.setComponent(sign<0?0:1,clamp(wing.bend,-.7,1.9));
      const humerusSweep=(.70+.18*tuck)*armSweep+.135*roll+.035*innerBank-.14*wingBrake-.19*flareFlex;
      shoulder.rotation.order=elbow.rotation.order=wrist.rotation.order='YZX';
      // The hands describe a loop: forward and down under load, then back and
      // up with the elbow drawn in.
      shoulder.rotation.z=sign*(armLift+drive*beat.lift+.035*bow+.020*pull+.045*outside-.030*inside+.030*busy);
      shoulder.rotation.y=-sign*(humerusSweep+.10*glideFlex+.055*correct+.11*flex+drive*beat.sweep);
      shoulder.rotation.x=.23*wingBrake-.071*roll+drive*beat.twist-.19*gustTuck+.030*correct+.030*lagged-.035*inside+.022*feel
        -.048*lift+.064*caught;
      elbow.rotation.z=sign*(-.055+.14*tuck+.12*heft+.17*wingBrake*cup+.105*wristLoad-.10*gustTuck+.065*bow+.045*pull+.035*outside+
        .070*soar*trimWave(time,.61,1.33,2.2+sign)+.045*bump+.075*flex+drive*beat.elbowUp+.040*lift+.05*half*shrugging.arm);
      elbow.rotation.y=sign*((.22+.20*tuck)*armSweep+.40*glideFlex-.16*innerBank-.20*unloaded+.26*hardPull+
        .095*correct+.20*flex+.06*inside+drive*beat.elbowFold+.10*spill+.085*quick+.11*half*shrugging.fold
        +.44*drawnIn-.21*reachOut+.07*buffet);
      // The outer hand feathers twist and lag. On recovery the wrist turns
      // back toward the tail, reducing area exposed during the upstroke.
      wrist.rotation.z=sign*(.025-.26*tuck+.105*heft-.22*wingBrake+.155*tipLoad+.06*bow+.016*tremble+
        .075*pull+.055*outside-.090*inside+.060*feel+
        .125*soar*trimWave(time,.77,1.71,4.4+sign*.7)+.070*lagged-.09*flex+drive*beat.wristUp
        +.205*handLift-.060*caught+.19*half*shrugging.hand-.15*drawnIn+.23*reachOut+.10*strainHand+.26*buffetHand+.27*kickHand);
      wrist.rotation.y=-sign*((1.02+.15*tuck)*handSweep+.78*glideFlex+.30*unloaded+.14*innerBank+.52*flareFlex+.42*hardPull+
        .15*ride+.16*correct+.06*bump+.42*flex+.20*inside-.04*outside+.07*busy+drive*beat.wristBack
        +.23*spill-.08*reaching+.22*quick+.27*half*shrugging.fold
        +.78*drawnIn-.31*reachOut+.15*Math.max(0,strain)-.08*Math.max(0,-strain)+.18*Math.max(0,buffet)+.13*Math.max(0,kick));
      wrist.rotation.x=.10*wingBrake-.05*load-.064*roll-.145*tipLoad-.08*gustTuck+.045*lagged+drive*beat.wristTwist
        -.085*inside+.030*outside+.045*feel-.070*handLift+.060*spill;
      // The tuck keeps a little roll trim and the quiver of fast air.
      if(stoop>0){
        const quiver=.014*tremble,arm=stoopRotation.get(shoulder),forearm=stoopRotation.get(elbow),hand=stoopRotation.get(wrist);
        shoulder.rotation.set(blend(shoulder.rotation.x,arm.x-.05*roll,stoop),blend(shoulder.rotation.y,arm.y-sign*.07*roll,stoop),
          blend(shoulder.rotation.z,arm.z+sign*.012*trimWave(time,2.3,3.9,sign*2.1),stoop),'YZX');
        elbow.rotation.y=blend(elbow.rotation.y,forearm.y,stoop);
        elbow.rotation.z=blend(elbow.rotation.z,forearm.z+sign*quiver,stoop);
        wrist.rotation.set(blend(wrist.rotation.x,hand.x,stoop),blend(wrist.rotation.y,hand.y-sign*.06*roll,stoop),
          blend(wrist.rotation.z,hand.z+sign*2*quiver,stoop),'YZX');
      }
      alula.rotation.z=sign*(.48*separation)*(1-folded);
      alula.rotation.y=sign*(.43*separation)*(1-folded);
      const f=smooth(sign>0?.065:0,sign>0?.97:.91,fold);
      const armPose=closedRotation.get(shoulder),forearmPose=closedRotation.get(elbow),wristPose=closedRotation.get(wrist);
      shoulder.rotation.z=blend(shoulder.rotation.z,armPose.z,f);
      shoulder.rotation.y=blend(shoulder.rotation.y,armPose.y,f);
      shoulder.rotation.x=blend(shoulder.rotation.x,armPose.x,f);
      // A low ledge leaves no room to drop the primaries during the fold.
      // Carry them above the surface until they lie along the flanks.
      if(air.perchOnRock)shoulder.rotation.z+=sign*.22*footPlant*Math.sin(f*Math.PI);
      elbow.rotation.y=blend(elbow.rotation.y,forearmPose.y,f);
      elbow.rotation.z=blend(elbow.rotation.z,forearmPose.z,f);
      wrist.rotation.y=blend(wrist.rotation.y,wristPose.y,f);
      wrist.rotation.z=blend(wrist.rotation.z,wristPose.z,f);
      wrist.rotation.x=blend(wrist.rotation.x,wristPose.x,f);
      for (let i = 0; i < fan.length; i++) {
        const s = i / (fan.length - 1),fanPose=closedRotation.get(fan[i]);
        const fingerDelay=1.45+.45*s;
        const sweptLoad=Math.max(0.,tipLoad);
        // The slots open under the load of the downstroke and again as the
        // hand lets air through on the way up.
        const spread=.53*wingBrake+.16*stall+drive*beat.open-.29*tuck-.12*glideFlex+.14*sweptLoad+.07*Math.max(0,lagged)
          +.14*pull+.07*outside-.10*inside+.24*handLift-.12*spill-.17*quick-.10*half*shrugging.fold
          +.31*reachOut-.44*drawnIn+.18*strainHand+.22*buffetHand+.18*kickHand;
        // Each primary answers on its own, the leading ones first and furthest.
        // In rough air single fingers flick, each on its own beat.
        const own=hashed(i*11+sign*3+29),flick=rougher*Math.max(0,Math.sin(time*(2.1+1.4*own)+i*2.3+sign))**2*
          Math.sin(time*(12.5+4.5*hashed(i*5+sign*2+41))+i*1.9);
        const finger=balance*airLift(time-.12-.035*i-.10*hashed(i*7+sign+13),sign)*(.55+.9*own)+
          holding*airLift(strainAt-.2-.05*i,sign)*(.2+.5*own)+2.6*flick+
          .7*rougher*airLift(kickAt-.1-.11*i-.4*own,sign)*(.4+own);
        const fingerTwist=(.16+.09*(1-s))*wingBrake+drive*beat.vane-.10*tipLoad-.07*finger;
        fan[i].rotation.z=blend(sign*((.039-.077*s)*(1+.72*heft)*(1-tuck)+
          (.5-s)*(.24*wingBrake*cup+.14*effort*beat.pressing)+(.05+.06*s)*tipLoad+.081*effort*Math.cos(phase-fingerDelay)
          +(.135-.045*s)*finger+.06*half*shrugging.hand*(1-.5*s)+.15*reachOut*(1-.45*s)),fanPose.z,f);
        fan[i].rotation.y=blend(sign*((.5-s)*spread+.035*finger*(own-.5)),fanPose.y,f);
        fan[i].rotation.x=blend(fingerTwist*(1-.58*s),fanPose.x,f);
        if(stoop>0){
          const shutHand=stoopRotation.get(fan[i]);
          fan[i].rotation.y=blend(fan[i].rotation.y,shutHand.y,stoop);
          fan[i].rotation.x=blend(fan[i].rotation.x,shutHand.x,stoop);
          fan[i].rotation.z=blend(fan[i].rotation.z,shutHand.z,stoop);
        }
      }
    }
    // Braking and take-off are strokes of their own, laid over the flight pose.
    const braking=flare*(1-folded),raise=clamp(air.perchRaise??0,0,1);
    if(braking>0||raise>0)for(const {sign,shoulder,elbow,wrist,fan} of wings){
      // Into the landing the arms ride high and the hands stay open: an eagle
      // checks its speed with spread, forward-cupped wings, not folded ones.
      shoulder.rotation.z+=sign*.22*braking;
      wrist.rotation.y=blend(wrist.rotation.y,-sign*.24,.55*braking);
      // Before the leap both wings go up over the back, ready for a full
      // downstroke as the legs drive off.
      shoulder.rotation.set(blend(shoulder.rotation.x,-.06,raise),blend(shoulder.rotation.y,-sign*.28,raise),
        blend(shoulder.rotation.z,sign*.98,raise),'YZX');
      elbow.rotation.y=blend(elbow.rotation.y,sign*.30,raise);
      elbow.rotation.z=blend(elbow.rotation.z,sign*.12,raise);
      wrist.rotation.set(blend(wrist.rotation.x,0,raise),blend(wrist.rotation.y,-sign*.26,raise),
        blend(wrist.rotation.z,sign*.30,raise),'YZX');
      fan.forEach((b,i)=>{
        const s=i/(fan.length-1);
        b.rotation.y=blend(b.rotation.y+sign*(.5-s)*.22*braking,sign*(.5-s)*.34,raise);
        b.rotation.x=blend(b.rotation.x,0,raise);
      });
    }
    if(raise>0)for(const mesh of featherMeshes)mesh.morphTargetInfluences[0]*=1-raise;
    // The rectrices are built as a partial fan. Overlap their vanes in
    // ordinary transit, then open the outer rectrices under yaw and braking.
    const slowStroke=effort*(1-.82*smooth(10,24,speed))*(1-.9*footPlant);
    // Wing-induced downwash arrives at the tail after the power stroke.
    // The outer rectrices spread and cup through that load, then overlap
    // again on recovery. At cruising speed far less area is needed.
    const wakePhase=phase-clamp(5.8/Math.max(5,speed),.16,.78);
    const wake=Math.sin(wakePhase);
    const spread=-.44+.32*smooth(.14,1.08,Math.abs(bank))+.21*Math.abs(rollTrim)+.27*stall+
      .095*effort+slowStroke*(.18+.23*wake)-.24*tuck+
      // A soaring eagle holds its tail broadly fanned, wider still in a thermal.
      soaring*(1-smooth(17,27,speed))*(.27+.24*smooth(.5,2.4,air.thermal??0));
    const answerL=balance*airLift(time-.30,-1),answerR=balance*airLift(time-.30,1);
    const tailFan=blend(clamp(spread+1.01*tailBrake+.085*soaring*trimWave(time,.49,1.21,5.1)
      +.11*(Math.abs(answerL)+Math.abs(answerR))-.05*quick+.42*Math.abs(tailCue)+.10*rougher+.09*holding*strainBoth,
      -.68,.65),-.04,folded)+(air.perchBalance||0)*.34;
    const cup=(.072*tailBrake+slowStroke*(.055+.072*wake))*(1-folded);
    for(const {side,ray} of tailRays){
      const outer=Math.abs(side);
      ray.rotation.y=side*tailFan;
      ray.rotation.z=side*cup;
      ray.rotation.x=outer*slowStroke*.065*Math.sin(wakePhase-outer*.36)*(1-folded);
    }
    // The tail is the fine control: it swings and tilts all through a glide.
    rudder.rotation.y=blend(-.105*bank+.11*rollTrim+.075*soaring*trimWave(time,.69,1.49,.2)-.040*(answerR-answerL),0,folded);
    rudder.rotation.x=.085*pitch+.045*(air.climb||0)+.08*stall+.08*Math.abs(rollTrim)-.18*slowStroke*wake-.055*effort*wake+
      .055*soaring*trimWave(time,.55,1.43,3.9)+.030*soaring*smooth(.2,.8,Math.abs(bank))*trimWave(time,2.1,3.3,1.1)+
      .07*clamp(load,0,1)*(1-effort)*(1-tuck)+.055*(answerL+answerR)
      +.06*Math.abs(tailCue)+.06*holding*strainBoth+.07*rougher*gustBoth+.055*rougher*kickBoth;
    rudder.rotation.x=blend(rudder.rotation.x-.30*tailBrake,-.19,folded)-(air.perchBalance||0)*.12;
    // Long rectrices clear a ledge as the eagle loads its legs. From a tree
    // limb they can hang further below its feet as the breast rises.
    const tailDownLimit=air.perchOnRock ? .14+.14*folded-.11*compression : .56+(.10+stand-.64)*folded-.42*perchPivot;
    // On a thick limb the hanging tail still has to clear the wood behind the feet.
    const limb=air.perchOnRock?null:air.perchStep;
    if(limb?.supportAt&&folded>.6){
      // Searched again as the bird settles: the tail's root and the breast are still moving for a moment after touchdown.
      if(tailClear.stance!==limb||Math.abs(wrap(heading-tailClear.heading))>.04||Math.abs(folded-tailClear.folded)>.05){
        tailClear.stance=limb;tailClear.heading=heading;tailClear.folded=folded;tailClear.limit=tailDownLimit;
        rudder.getWorldPosition(tailRoot);
        const bx=Math.sin(heading),bz=Math.cos(heading);
        for(let down=tailDownLimit;down>.3;down-=.08){
          let clear=true;
          for(const reach of [.14,.26,.38]){
            const surface=limb.supportAt(tailRoot.x+bx*reach*Math.cos(down),tailRoot.z+bz*reach*Math.cos(down));
            if(Number.isFinite(surface)&&surface>tailRoot.y-reach*Math.sin(down)-.025){clear=false;break;}
          }
          tailClear.limit=down;
          if(clear)break;
        }
      }
    }else if(!limb)tailClear.stance=null;
    const tailDown=pitch+chest.rotation.x+rudder.rotation.x;
    rudder.rotation.x-=footPlant*Math.max(0,tailDown-(tailClear.stance?Math.min(tailDownLimit,tailClear.limit):tailDownLimit));
    const rocked=soaring*unrest*(airBump(time-.05,1)-airBump(time-.05,-1));
    const corner=smooth(.2,.8,Math.abs(bank));
    const twist=.34*bank+1.35*(air.tailTwist??-.12*rollTrim)-.27*rollTrim+soaring*(.20*trimWave(time,.63,1.57,2.9)
      +.09*corner*trimWave(time,1.9,3.1,4.2))-.11*rocked-.16*(answerR-answerL)
      +.58*tailCue-.14*holding*strainPair-.18*rougher*gustPair-.14*rougher*kickPair;
    rudder.rotation.z=blend(clamp(twist,-.55,.55),0,folded);
    const priorYaw=neckPose.y;
    chest.rotation.z=bodyRoll;
    updateGaze(time,step,pitch,bank,fixation,folded,air,reset);
    featherTime.value=time;
    const airflow=clamp((air.airspeed || 17.5)/17.5,.4,2.3);
    featherWind.value+=(blend(airflow+.65*effort,.185,folded)*(.87+.13*Math.sin(time*1.37))-featherWind.value)*approach(5);
    const neckVelocity=step>.0001&&!reset?(neckPose.y-priorYaw)/step:0;
    napeTwist.value.x=neckPose.y;
    napeTwist.value.y+=(clamp(neckVelocity*.60,-1,1)-napeTwist.value.y)*approach(12);
    // What the wingbeat moves the neck root by, here and in the ride above the
    // camera, for the neck to take up so that the eyes stay level.
    const headDrop=(breastHeave+(air.beatHeave||0)+.26*(breastNod+(air.beatPitch||0)))*(1-folded);
    motion?.update(step,time,air,{folded,effort,tuck,stall,separation,reset,headDrop,headNod:(air.beatPitch||0)*(1-folded)});
    // The motion layer returns these to rest before adding its own, so the roll
    // and the lifted head of a look are laid over it here.
    if(motion)chest.rotation.z+=bodyRoll;
    neckRaise+=((time<scanEnds?1:0)*(1-folded)-neckRaise)*approach(6);
    if(!motion)neckBase.position.copy(neckHome);
    neckBase.position.y+=.014*neckRaise;
  }
  return {object, update, motion};
};
