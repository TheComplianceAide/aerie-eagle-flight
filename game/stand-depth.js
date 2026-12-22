// Resolve gaps inside a mapped stand. The height survey supplies the scale;
// WorldCover, water and buildings delimit the stand before any crown is added.
window.addStandInterior=function(world,survey,left,top,size,touch,roots,append){
  if(!survey||world.region==='canyon')return;
  const cover=window.aerieCanopyProfile(world),base=world.elevation||world.height;
  const spruce=['labrador','crater','alaska','moosehead','yellowstone','yosemite','swiss'].includes(world.region);
  // Short black spruce often grow in groups between the mature leaders.
  // Confine the extra stems to mapped forest. Keep clearings, roads, peat,
  // water and buildings open, using the same exclusions as the wider grid.
  const boreal=world.region==='labrador';
  // The closed spruce forest on the Oeschinen shores carries several hundred
  // stems a hectare on ground up to about fifty-five degrees.
  const oeschinen=world.region==='swiss',steepest=oeschinen?7.2:5.8;
  const pitch=boreal?(touch?8:5):oeschinen?(touch?10:6.5):spruce?(touch?15:10):(touch?18:13),spacing=10,bins=new Map();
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
      // Wind-exposed ground has isolated clumps below survey resolution.
      const low=observed<4||closure<.20;
      if(low&&!boreal)continue;
      // Keep groups of short spruce around sheltered patches. The two
      // fine scales follow the same terrain even across a block boundary.
      const community=.5+.26*Math.sin(.019*x+.013*z)+.16*Math.sin(.047*z-.025*x);
      if(boreal){
        const shelter=community+.23*Math.sin(.18*x-.12*z)+.14*Math.cos(.27*z+.11*x);
        if(shelter<.22&&noise(i,j,608)>.19)continue;
      }
      if(low){
        if(community<.39||noise(i,j,103)>.99*community||cover.zone(x,z).cover<.68)continue;
      }else if(noise(i,j,103)>.35+.49*closure+.24*community)continue;
      const needle=noise(i,j,163)<needleShare;
      // Keep tall stands near their survey height. Shorter seedlings
      // cluster where the canopy is less continuous.
      const sapling=boreal&&needle&&noise(i,j,277)<.19+.47*(1.-community);
      const h=low?2.1+2.8*noise(i,j,41):Math.min(49,observed)*(sapling?.62+.34*noise(i,j,41):.67+.45*noise(i,j,41));
      const width=h*(sapling?.52+.21*noise(i,j,137):needle?.40+.16*noise(i,j,119):.63+.25*noise(i,j,119));
      if(crowded(x,z,Math.max(sapling?2.2:boreal?2.9:3.4,Math.min(11,width*.53))))continue;
      const y=base(x,z);
      if(!Number.isFinite(y)||world.habitat?.wet(x,z,y)||world.openRoadAt?.(x,z,2.2)||
        y<(world.waterLevel??-Infinity)+.65||Number.isFinite(world.channelWater?.(x,z))||
        world.blocksInfillTree?.(x,z)||world.blockVegetationAt?.(x,z,y)||world.glacierDistance?.(x,z)>0||
        (world.buildings?.clearance(x,z)??-Infinity)>y+.5)continue;
      if(Math.hypot(base(x+5,z)-y,base(x,z+5)-y)>steepest)continue;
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
  // Keep the coarser survey for water depth, buildings and sky exposure.
  // Fill the available atlas quadrant with finer, sun-aligned silhouettes.
  // Each ground-tile shift is an integer number of texels on both devices.
  const resolution=touch?240:480,metres=extent/resolution;
  const fine=new Uint8Array(4*resolution*resolution);
  const data=new T.DataTexture(fine,resolution,resolution,T.RGBAFormat);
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
  // Resample the four survey channels at texel centres. In particular, do
  // not blend building occupancy into water depth across the bank.
  const lo=new Int32Array(resolution),hi=new Int32Array(resolution),mix=new Float32Array(resolution);
  for(let i=0;i<resolution;i++){
    const s=Math.max(0,Math.min(size-1,(i+.5)*size/resolution-.5));
    lo[i]=Math.floor(s);hi[i]=Math.min(size-1,lo[i]+1);mix[i]=s-lo[i];
  }
  function projectCrowns(x0,z0,dx,dz,tan){
    for(let j=0;j<resolution;j++)for(let i=0;i<resolution;i++){
      const a=(lo[j]*size+lo[i])*4,b=(lo[j]*size+hi[i])*4,c=(hi[j]*size+lo[i])*4,d=(hi[j]*size+hi[i])*4;
      const out=(j*resolution+i)*4;
      for(let ch=0;ch<3;ch++){
        const top=pixels[a+ch]+mix[i]*(pixels[b+ch]-pixels[a+ch]);
        const bottom=pixels[c+ch]+mix[i]*(pixels[d+ch]-pixels[c+ch]);
        fine[out+ch]=Math.round(top+mix[j]*(bottom-top));
      }
      const nearest=(mix[j]<.5?(mix[i]<.5?a:b):(mix[i]<.5?c:d));
      fine[out+3]=pixels[nearest+3];
    }
    if(!stands)return;
    // Step down-sun from the root. Correct the apparent solar elevation
    // using the local ground gradient, so uphill shadows are shorter.
    const stride=1/metres;
    stands.visit(x0-120,z0-120,x0+extent+120,z0+extent+120,(x,y,z,h,width,id)=>{
      if(h<1.8||width<.60)return;
      const px=(x-x0)*stride-.5,pz=(z-z0)*stride-.5;
      const u=Math.max(1,Math.min(size-2,Math.floor((x-x0)/step)));
      const v=Math.max(1,Math.min(size-2,Math.floor((z-z0)/step))),k=v*size+u;
      // Sky blocked at the foot of a tree is independent of the
      // direction of its cast shadow. Accumulate cover at the original
      // root in the green channel. Keep wet and building fields intact.
      const shadeRadius=Math.max(1.24,Math.min(5.25,(.41*width+.95)*stride));
      const inv=1/(shadeRadius*shadeRadius);
      for(let row=Math.max(0,Math.ceil(pz-shadeRadius));row<=Math.min(resolution-1,pz+shadeRadius);row++){
        for(let col=Math.max(0,Math.ceil(px-shadeRadius));col<=Math.min(resolution-1,px+shadeRadius);col++){
          const q=((col-px)**2+(row-pz)**2)*inv;
          if(q>=1)continue;
          const channel=(row*resolution+col)*4+1;
          if(fine[channel+1]>=128||fine[channel+2])continue;
          fine[channel]+=Math.round((255-fine[channel])*(1-q)*(1-q)*.95);
        }
      }
      if(h<3||width<1||sun.y<=.015)return;
      const grade=((base[k+1]-base[k-1])*dx+(base[k+size]-base[k-size])*dz)/(2*step);
      const length=Math.min(118,h/Math.max(.13,tan-grade))*stride;
      const fir=id>=4,spread=Math.min(5.2,Math.max(.55,width*stride*(fir?.48:.54)));
      const count=Math.max(1,Math.ceil(length/Math.max(.92,spread*.55)));
      for(let n=0;n<=count;n++){
        const t=n/count;
        const arc=fir?Math.min(1,.19+3.8*t)*(1.-.82*t*t):Math.sqrt(Math.max(0,1-((t-.63)/.42)**2));
        const r=.69+spread*Math.max(.095,arc);
        const cx=px-dx*t*length,cz=pz-dz*t*length;
        const top=Math.max(0,Math.ceil(cz-r)),end=Math.min(resolution-1,Math.floor(cz+r));
        const start=Math.max(0,Math.ceil(cx-r)),right=Math.min(resolution-1,Math.floor(cx+r));
        const opacity=(n===0?.76:.34+.56*arc)*(1.-.15*t);
        for(let j=top;j<=end;j++)for(let i=start;i<=right;i++){
          const q=((i-cx)**2+(j-cz)**2)/(r*r);
          if(q>=1)continue;
          const a=4*(j*resolution+i);
          const dark=opacity*Math.min(1,(1.-q)*1.7);
          fine[a]=Math.max(fine[a],Math.round(255*dark));
        }
      }
    });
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
        shade=Math.max(shade,bounded((solid[n]-ray)/(1.3+.021*d),1),.48*density[n]*bounded((tree[n]-ray)/(1.7+.028*d),1));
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
    projectCrowns(x0,z0,dx,dz,tan);
    region.set(x0,z0,1/extent,1);data.needsUpdate=true;
    const width=host.image.width;pos.set(Math.floor(width*.5)+3,Math.floor(width*.5)+3);
    packed.set(pos.x/width,pos.y/width,resolution/width,1);
    // Three can skip a redundant bind when the atlas is already on unit 0.
    // Its subimage upload still writes to the active unit, which can be a
    // depth map after the previous draw. Select the atlas unit explicitly.
    renderer.state.activeTexture(renderer.getContext().TEXTURE0);
    renderer.copyTextureToTexture(pos,data,host);
  }
  function restored(){ix=Infinity;}
  renderer.domElement.addEventListener('webglcontextrestored',restored);
  return {update,texture:data,get stats(){return {updates:builds,roots:closed,cells:count};},
    dispose(){renderer.domElement.removeEventListener('webglcontextrestored',restored);tiles.clear();data.dispose();region.w=0;packed.w=0;}};
};
