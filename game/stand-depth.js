// Resolve gaps inside a mapped stand. The height survey supplies the scale;
// WorldCover, water and buildings delimit the stand before any crown is added.
window.addStandInterior=function(world,survey,left,top,size,touch,roots,append){
  if(!survey||world.region==='canyon')return;
  const cover=window.aerieCanopyProfile(world),base=world.elevation||world.height;
  const spruce=['labrador','crater','alaska','moosehead','yellowstone','yosemite','swiss'].includes(world.region);
  const pitch=spruce?(touch?15:10):(touch?18:13),spacing=10,bins=new Map();
  const key=(i,j)=>i+','+j;
  function add(x,z){
    const cell=key(Math.floor(x/spacing),Math.floor(z/spacing));
    let list=bins.get(cell);if(!list)bins.set(cell,list=[]);list.push(x,z);
  }
  function crowded(x,z,r){
    for(let j=Math.floor((z-r)/spacing);j<=Math.floor((z+r)/spacing);j++)
      for(let i=Math.floor((x-r)/spacing);i<=Math.floor((x+r)/spacing);i++){
        const list=bins.get(key(i,j));if(!list)continue;
        for(let n=0;n<list.length;n+=2)if((x-list[n])**2+(z-list[n+1])**2<r*r)return true;
      }
    return false;
  }
  function noise(i,j,salt){
    let n=Math.imul(i^salt,0x45d9f3b)^Math.imul(j,0x27d4eb2d);
    n=Math.imul(n^(n>>>16),0x85ebca6b);return ((n^(n>>>13))>>>0)/4294967296;
  }
  for(let n=0;n<roots.length;n+=4)add(roots[n],roots[n+2]);
  const needleShare={alaska:.91,yosemite:.92,crater:.97,yellowstone:.96,swiss:.86,labrador:.86,
    acadia:.65,lofoten:.17,surry:.28,dixville:.29,moosehead:.65,winnipesaukee:.42}[world.region]??.55;
  for(let j=Math.floor(top/pitch);j<Math.ceil((top+size)/pitch);j++)
    for(let i=Math.floor(left/pitch);i<Math.ceil((left+size)/pitch);i++){
      const x=(i+.11+.78*noise(i,j,21))*pitch,z=(j+.11+.78*noise(i,j,79))*pitch;
      if(x<left||z<top||x>=left+size||z>=top+size||cover.landAt(x,z)!==1)continue;
      const observed=survey.heightAt(x,z),closure=survey.closureAt(x,z);
      if(observed<4||closure<.20)continue;
      const community=.5+.26*Math.sin(.019*x+.013*z)+.16*Math.sin(.047*z-.025*x);
      if(noise(i,j,103)>.35+.49*closure+.24*community)continue;
      const needle=noise(i,j,163)<needleShare;
      const h=Math.min(49,observed)*(.67+.45*noise(i,j,41));
      const width=h*(needle?.40+.16*noise(i,j,119):.63+.25*noise(i,j,119));
      if(crowded(x,z,Math.max(3.4,Math.min(11,width*.53))))continue;
      const y=base(x,z);
      if(!Number.isFinite(y)||world.habitat?.wet(x,z,y)||world.openRoadAt?.(x,z,2.2)||
        y<(world.waterLevel??-Infinity)+.65||Number.isFinite(world.channelWater?.(x,z))||
        world.blockVegetationAt?.(x,z,y)||world.glacierDistance?.(x,z)>0||
        (world.buildings?.clearance(x,z)??-Infinity)>y+.5)continue;
      if(Math.hypot(base(x+5,z)-y,base(x,z+5)-y)>5.8)continue;
      append(x,y,z,h,width,needle,true,false,null,false);add(x,z);
    }
};

// A local, world-aligned light and shoreline field. A fourth, unused tile in
// the existing ground atlas carries it to terrain shaders with full sampler sets.
window.makeStandLightField=function(T,renderer,world,params,survey,stands,touch){
  const host=params.approachGround.value;
  if(!host){
    params.standFieldBounds.value.w=params.standFieldUV.value.w=0;
    return {stats:{updates:0,roots:0,cells:0},update(){},dispose(){}};
  }
  const size=touch?144:192,step=touch?7.5:6.25,tile=24,extent=size*step;
  const height=world.elevation||world.height,cover=window.aerieCanopyProfile(world);
  const count=size*size,base=new Float32Array(count),solid=new Float32Array(count);
  const tree=new Float32Array(count),density=new Float32Array(count),wet=new Uint8Array(count),built=new Uint8Array(count);
  const dist=new Float32Array(count),pixels=new Uint8Array(4*count),tiles=new Map();
  const data=new T.DataTexture(pixels,size,size,T.RGBAFormat);
  data.magFilter=data.minFilter=T.LinearFilter;data.flipY=false;data.needsUpdate=true;
  const region=params.standFieldBounds.value,packed=params.standFieldUV.value;
  let ix=Infinity,iz=Infinity,solarX=Infinity,solarY=Infinity,solarZ=Infinity,builds=0,closed=0;
  const pos=new T.Vector2(),sun=new T.Vector3();
  function groundTile(i,j){
    const key=i+','+j;let a=tiles.get(key);if(a)return a;
    a={g:new Float32Array(tile*tile),s:new Float32Array(tile*tile),w:new Uint8Array(tile*tile),built:new Uint8Array(tile*tile)};
    for(let v=0;v<tile;v++)for(let u=0;u<tile;u++){
      const x=(i*tile+u+.5)*step,z=(j*tile+v+.5)*step,k=v*tile+u;
      const y=height(x,z),land=cover.landAt(x,z);a.g[k]=Number.isFinite(y)?y:0;
      const water=Number.isFinite(world.waterLevel)&&y<=world.waterLevel+.60;
      const channel=world.channelWater?.(x,z);
      a.w[k]=Number.isFinite(channel)||(land===8&&(!Number.isFinite(world.waterLevel)||y<world.waterLevel+1.7))||
        (water&&world.habitat?.wet(x,z,y))?1:0;
      a.built[k]=land===5?1:0;
      let roof=a.g[k];
      if(!a.w[k]){
        const v=world.buildings?.clearance(x,z);
        if(Number.isFinite(v)&&v>y+.6&&v<y+90)roof=v;
      }
      a.s[k]=roof;
    }
    tiles.set(key,a);return a;
  }
  function update(point){
    const side=size/tile,i=Math.floor(point.x/(step*tile))-Math.floor(side/2),j=Math.floor(point.z/(step*tile))-Math.floor(side/2);
    sun.copy(world.sunDirection).normalize();
    if(i===ix&&j===iz&&Math.abs(sun.x-solarX)+Math.abs(sun.y-solarY)+Math.abs(sun.z-solarZ)<.015)return;
    ix=i;iz=j;solarX=sun.x;solarY=sun.y;solarZ=sun.z;builds++;const keep=new Set();
    const x0=i*tile*step,z0=j*tile*step;tree.fill(-Infinity);density.fill(0);
    for(let v=0;v<side;v++)for(let u=0;u<side;u++){
      const a=groundTile(i+u,j+v);keep.add((i+u)+','+(j+v));
      for(let row=0;row<tile;row++){
        const k=(v*tile+row)*size+u*tile,n=row*tile;
        base.set(a.g.subarray(n,n+tile),k);solid.set(a.s.subarray(n,n+tile),k);wet.set(a.w.subarray(n,n+tile),k);
        built.set(a.built.subarray(n,n+tile),k);
      }
    }
    for(const k of tiles.keys())if(!keep.has(k))tiles.delete(k);
    closed=0;
    stands?.visit(x0-20,z0-20,x0+extent+20,z0+extent+20,(x,y,z,h,width,variant)=>{
      const cx=(x-x0)/step-.5,cz=(z-z0)/step-.5,r=Math.max(.91,width*(variant>=4?.57:.63)/step);
      const low=Math.max(0,Math.floor(cz-r)),high=Math.min(size-1,Math.ceil(cz+r));
      for(let v=low;v<=high;v++)for(let u=Math.max(0,Math.floor(cx-r));u<=Math.min(size-1,Math.ceil(cx+r));u++){
        const d=((u-cx)**2+(v-cz)**2)/(r*r);
        if(d>=1)continue;const k=v*size+u;if(wet[k])continue;
        const crown=y+h*(variant>=4?1.-.64*Math.sqrt(d):.58+.42*Math.sqrt(1.-d));
        tree[k]=Math.max(tree[k],crown);density[k]=Math.max(density[k],.54+.42*(1.-d));
      }
      closed++;
    });
    const far=size*3;
    for(let v=0;v<size;v++)for(let u=0;u<size;u++){
      const k=v*size+u,side=wet[k];
      dist[k]=(u>0&&wet[k-1]!==side||v>0&&wet[k-size]!==side||u<size-1&&wet[k+1]!==side||v<size-1&&wet[k+size]!==side)?.5:far;
    }
    for(const dir of [1,-1])for(let vy=1;vy<size-1;vy++)for(let ux=1;ux<size-1;ux++){
      const v=dir===1?vy:size-1-vy,u=dir===1?ux:size-1-ux,k=v*size+u;
      dist[k]=Math.min(dist[k],dist[k-dir]+1,dist[k-dir*size]+1,dist[k-dir*(size+1)]+1.4142,dist[k-dir*(size-1)]+1.4142);
    }
    const hz=Math.max(.02,Math.hypot(sun.x,sun.z)),dx=sun.x/hz,dz=sun.z/hz,tan=Math.max(.07,sun.y/hz);
    const probes=[1,2,3,4,6,8,11,15,20,27].map(r=>[Math.round(dx*r),Math.round(dz*r),r*step]);
    const bounded=(t,limit)=>Math.max(0,Math.min(limit,t));
    for(let v=0;v<size;v++)for(let u=0;u<size;u++){
      const k=v*size+u,h=base[k]+.5;let shade=0,sky=0;
      for(const [du,dv,d] of probes){
        const a=u+du,b=v+dv;if(a<0||b<0||a>=size||b>=size)break;
        const n=b*size+a,ray=h+d*tan;
        shade=Math.max(shade,bounded((solid[n]-ray)/(1.3+.021*d),1),density[n]*bounded((tree[n]-ray)/(1.7+.028*d),1));
      }
      for(const [du,dv] of [[3,0],[-3,0],[0,3],[0,-3]]){
        const n=bounded(v+dv,size-1)*size+bounded(u+du,size-1);
        sky+=bounded((Math.max(solid[n],tree[n])-h)/(3*step),1);
      }
      pixels[k*4]=Math.round(255*shade);
      pixels[k*4+1]=Math.round(255*bounded(.18*sky+.24*density[k],1));
      pixels[k*4+2]=Math.round(255*(.5+(wet[k]?1:-1)*Math.min(.5,dist[k]*step/192)));
      const measured=Number.isFinite(world.waterLevel)?Math.max(0,world.waterLevel-base[k]):0;
      // Negative signed distance (blue below .5) selects the dry
      // building footprint field. Keep the water column on the wet side.
      pixels[k*4+3]=wet[k]?Math.round(255*(1-Math.exp(-Math.min(60,measured)/8))):255*built[k];
    }
    region.set(x0,z0,1/extent,1);data.needsUpdate=true;
    const width=host.image.width;pos.set(Math.floor(width*.5)+3,Math.floor(width*.5)+3);
    packed.set((pos.x+.5)/width,(pos.y+.5)/width,(size-1)/width,1);
    renderer.copyTextureToTexture(pos,data,host);
  }
  function restored(){ix=Infinity;}
  renderer.domElement.addEventListener('webglcontextrestored',restored);
  return {update,texture:data,get stats(){return {updates:builds,roots:closed,cells:count};},
    dispose(){renderer.domElement.removeEventListener('webglcontextrestored',restored);tiles.clear();data.dispose();region.w=0;packed.w=0;}};
};
