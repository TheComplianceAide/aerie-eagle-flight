// Shallow, geographically anchored volumes are integrated in view-aligned slabs.
// Opaque terrain, trees and the eagle test each slab against the scene depth.
window.addValleyMist = function addValleyMist(THREE, scene, world) {
  const banks = {
    // Thin morning banks sit below the forest canopy in sheltered lake coves.
    dixville: [[-222,-124,3.4, 93,4,23,-.18,.0034,'water'],[56,-62,3.5, 64,4,18,.22,.0027,'water']],
    labrador: [[275,-1155,7, 265,10,72,-.28,.0021,'water'],[-90,1710,6, 160,8,55,.35,.0018,'water']],
    moosehead: [
      [440,112,7, 265,9,75,-.32,.0046,'water'],
      [-182,652,10, 370,13,115,-.50,.0028,'water'],
      [14610,10580,8, 500,12,150,.44,.0030,'water']
    ],
    winnipesaukee: [[582,1940,9, 360,11,100,.56,.0026,'water'],[5300,12280,8, 315,11,100,-.12,.003,'water']],
    surry: [[-1187,-3706,8, 275,11,85,-.65,.0034,'water'],[-505,-113,10, 210,15,90,-.38,.0025,'ground']],
    crater: [[-2100,1390,12, 425,15,125,-.12,.0024,'water']],
    swiss: [[48,265,9, 245,13,72,.10,.0033,'water'],[472,922,12, 72,27,60,-.25,.0041,'foot']],
    canyon: [[-950,-2450,29, 330,30,100,-.46,.0013,'ground']],
    alaska: [
      [-220,-910,13, 265,22,150,-.35,.0026,'water'],
      [650,-2850,57, 290,62,780,.19,.0018,'ground'],
      [-2460,-3750,102, 440,81,230,-.60,.0016,'ground'],
      [515,655,11, 66,17,42,-.45,.0070,'foot']
    ],
    milford: [
      [1210,1920,34, 790,42,270,-.66,.00175,'water'],
      [1750,170,81, 480,104,220,.21,.0019,'water'],
      [-1090,4070,205, 385,108,285,.22,.0017,'ground']
    ],
    lofoten: [
      [560,1190,22, 490,31,180,-.58,.0021,'water'],
      [-1270,-455,65, 600,65,240,.58,.0018,'water'],
      [-1280,-1780,108, 400,95,240,-.63,.0016,'water']
    ],
    yosemite: [
      [-1060,1090,27, 610,39,210,-.26,.00155,'ground'],
      [-1910,1757,26, 117,58,86,-.24,.0041,'foot'],
      [2584,-2515,42, 182,85,110,-.40,.0030,'foot']
    ]
  }[world.region];
  if (!banks) return () => {};
  // Moist air crossing the saddle condenses along the crest. These volumes
  // are held at a height above the water. Wind moves the vapour through them.
  const caps={
    lofoten:[[1280,1490,478,790,142,237,-.69,.0036],[-1150,805,412,850,117,300,.6,.0029],
      [532,-1228,318,1090,147,422,.41,.0038]],
    swiss:[[-380,-905,704,1120,190,520,-.29,.0033],[-1230,1342,427,1140,149,414,.32,.0035],
      [-2680,133,344,540,174,1100,.27,.0029]],
    crater:[[-1350,3580,465,1300,248,630,.53,.0024],[1190,2360,310,1030,220,550,-.93,.0033],
      [-1920,-863,306,860,153,491,-.47,.0028]]
  }[world.region];
  if(caps)for(const bank of caps)banks.push([...bank,'cap']);

  // Two channels hold neighboring Z slices of a periodic 3-D noise lattice.
  // Hardware interpolates X and Y, leaving one read per octave in the shader.
  const size=128, randomBytes=new Uint8Array(size*size);
  const rgba=new Uint8Array(size*size*4);
  let seed=40733;
  for(let i=0;i<randomBytes.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    randomBytes[i]=seed>>>24;
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*size+x;
    rgba[4*i]=randomBytes[i];
    rgba[4*i+1]=randomBytes[((y+17)%size)*size+(x+37)%size];
    rgba[4*i+3]=255;
  }
  const noise=new THREE.DataTexture(rgba,size,size);
  noise.wrapS=noise.wrapT=THREE.RepeatWrapping;
  noise.magFilter=noise.minFilter=THREE.LinearFilter;
  noise.generateMipmaps=false;
  noise.needsUpdate=true;

  const slices=20, vertices=[];
  for(let i=0;i<slices;i++){
    // Submit the far slab first for physically ordered source-over blending.
    const z=1-2*(i+.5)/slices;
    vertices.push(-1,-1,z,1,-1,z,-1,1,z,-1,1,z,1,-1,z,1,1,z);
  }
  const position=new THREE.Float32BufferAttribute(vertices,3);
  const clock={value:0}, sun=world.sunDirection;
  const vertexShader=`
    uniform vec3 radii;
    uniform vec2 orientation;
    varying vec3 fieldPosition;
    varying vec3 worldPoint;
    varying float interval;
    vec3 toField(vec3 v){
      return vec3(v.x*orientation.x+v.z*orientation.y,v.y,-v.x*orientation.y+v.z*orientation.x);
    }
    void main(){
      vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
      vec3 up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
      vec3 ahead=-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
      float depth=length(toField(ahead)*radii);
      vec3 offset=position.x*right*length(toField(right)*radii)
                 +position.y*up*length(toField(up)*radii)+position.z*ahead*depth;
      worldPoint=modelMatrix[3].xyz+offset;
      fieldPosition=toField(offset)/radii;
      interval=depth*${(2/slices).toFixed(4)};
      gl_Position=projectionMatrix*viewMatrix*vec4(worldPoint,1.);
    }`;
  const fragmentShader=`
    uniform sampler2D lattice;
    uniform vec3 sun,mistAmbient,mistSun;
    uniform vec2 mistWind;
    uniform float condensation;
    uniform float clock,section,frequency,extinction,direct;
    varying vec3 fieldPosition;
    varying vec3 worldPoint;
    varying float interval;
    float densityNoise(vec3 p){
      vec3 cell=floor(p),f=fract(p);
      f=f*f*(3.-2.*f);
      vec2 uv=(cell.xy+cell.z*vec2(37.,17.)+f.xy+.5)/128.;
      vec2 pair=texture2D(lattice,uv).rg;
      return mix(pair.x,pair.y,f.z);
    }
    void main(){
      vec3 q=fieldPosition;
      q.y+=.19*sin(q.x*3.3+q.z*2.7+section)+.10*sin(q.x*4.9-q.z*5.7);
      float edge=1.-dot(q,q);
      if(edge<=0.)discard;
      vec3 eyeRay=worldPoint-cameraPosition;
      float range=length(eyeRay);
      vec3 ray=eyeRay/max(range,.01);
      vec3 p=(worldPoint-vec3(mistWind.x*clock,clock*.11,mistWind.y*clock))*frequency+section;
      p.y*=1.7;
      float billow=densityNoise(p);
      float curl=densityNoise(p*2.37+vec3(.6,3.8,5.4)+billow*.7);
      float wisp=densityNoise(p*5.8+vec3(4.9,1.7,0.)+curl*.45);
      float folds=smoothstep(.27,.75,.57*billow+.30*curl+.13*wisp);
      float volume=smoothstep(0.,.67,edge)*folds;
      if(condensation>.5){
        float lifting=smoothstep(-.85,-.23,q.y+.21*curl);
        float ribbon=densityNoise(p*.48+vec3(curl*.66,billow,.30*wisp));
        float moisture=.31*billow+.25*curl+.15*wisp+.29*ribbon+.205*edge;
        volume=smoothstep(.57,.82,moisture)*smoothstep(0.,.34,edge)*lifting;
        volume*=smoothstep(105.,440.,range);
      }
      vec3 ahead=-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
      float pathLength=interval/max(.48,dot(ray,ahead));
      float opacity=1.-exp(-extinction*pathLength*volume*smoothstep(3.,35.,range));
      if(opacity<.0005)discard;
      float forward=pow(max(0.,dot(ray,sun)),4.);
      float rim=clamp(.48+.28*q.y+.28*(1.-folds),0.,1.);
      vec3 light=mix(mistAmbient,mistSun,direct*(.23+.57*forward+.17*rim));
      if(condensation>.5){
        // Shadow the underside using density samples along the solar ray.
        vec3 stepSun=vec3(sun.x,sun.y*1.7,sun.z);
        float depth=.95*densityNoise(p+stepSun*.36)+.57*densityNoise(p+stepSun*.95);
        float beam=exp(-2.7*depth*max(0.,.73-q.y));
        vec3 fill=mix(vec3(.099,.13,.194),mistAmbient,smoothstep(-.56,.81,q.y));
        vec3 scatter=mistSun*(beam*(.41+.43*forward)+.051)*(.45+.55*direct);
        light=fill*vec3(.85,.84,.88)+scatter*vec3(1.07,.92,.84);
      }
      gl_FragColor=vec4(light*(.76+.27*rim),opacity);
      #include <colorspace_fragment>
    }`;

  const direction=world.windField.direction;
  const mistWind={value:new THREE.Vector2(direction.x,direction.z).multiplyScalar(world.windField.advection*.55)};
  // Sky-lit mist stays cool in terrain shadow. The long path through a lit
  // wisp takes on the transmitted color of the low sun at that shoreline.
  const mistColors=world.region==='lofoten'?[0x807a91,0xe6b99f]:null;
  const mistAmbient={value:mistColors?new THREE.Color(mistColors[0]):new THREE.Color(.415,.51,.58)};
  const mistSun={value:mistColors?new THREE.Color(mistColors[1]):new THREE.Color(.90,.77,.64)};
  const volumes=[];
  banks.forEach(([cx,cz,rise,rx,ry,rz,yaw,extinction,base],index)=>{
    let x=cx,z=cz;
    if(base==='foot'){
      // Locate the receiving pool below the mapped lip within the survey.
      let lowest=Infinity;
      const radius=world.region==='alaska'?32:175;
      for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){
        const dx=i*radius*.49,dz=j*radius*.49;
        const score=world.height(cx+dx,cz+dz)+.045*Math.hypot(dx,dz);
        if(score<lowest){x=cx+dx;z=cz+dz;lowest=score;}
      }
    }
    const y=(base==='water'||base==='cap'?(world.waterLevel??0):world.height(x,z))+rise;
    let direct=1;
    for(const distance of [70,160,330,650,1200,2200,4200,7600]){
      const clearance=y+sun.y*distance-world.elevation(x+sun.x*distance,z+sun.z*distance);
      direct=Math.min(direct,THREE.MathUtils.smoothstep(clearance,-15,38));
    }
    const radius=Math.max(rx,ry,rz);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',position);
    geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(),radius*1.18);
    const mat=new THREE.ShaderMaterial({
      uniforms:{condensation:{value:base==='cap'?1:0},radii:{value:new THREE.Vector3(rx,ry,rz)},
        orientation:{value:new THREE.Vector2(Math.cos(yaw),Math.sin(yaw))},
        section:{value:2.7+5.31*index}, frequency:{value:(base==='cap'?6.25:2.6)/radius},
        direct:{value:direct}, extinction:{value:extinction}, clock, mistWind, mistAmbient,mistSun,
        lattice:{value:noise},sun:{value:sun}},
      vertexShader,fragmentShader,depthTest:true,depthWrite:false,transparent:true,side:THREE.FrontSide
    });
    const mesh=new THREE.Mesh(geometry,mat);
    mesh.position.set(x,y,z);
    mesh.name='Valley mist '+(index+1);
    scene.add(mesh);volumes.push(mesh);
  });
  return (player,elapsed)=>{
    clock.value=elapsed;
    for(const mesh of volumes)mesh.visible=mesh.position.distanceToSquared(player)<9500*9500;
  };
};
