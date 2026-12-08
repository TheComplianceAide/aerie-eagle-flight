// Recover individual crown peaks from the registered canopy-height image.
// Nearby and distant trees use the same rooted specimen renderer as the rest
// of the woodland. The source window and every inferred stem are world-fixed.
window.readFlightCrownSurvey=async function(world,small,station){
  const region=world.region;
  if(region==='canyon'||(!station&&region!=='lofoten'))return null; // Bare sandstone creates false high returns.
  const [cx,cz,span]=station||[840,2640,1536];
  const path='ground/'+(small?'touch/':'')+region+'-crowns.png';
  const img=new Image();img.crossOrigin='anonymous';img.src=window.aerieAssetURL?.(path)||path;await img.decode();
  const n=img.width,last=n-1;
  if(img.height!==n||n!==(small?193:321))throw Error('Invalid crown survey at '+region);
  const canvas=document.createElement('canvas');canvas.width=canvas.height=n;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
  const data=ctx.getImageData(0,0,n,n).data;canvas.width=canvas.height=1;
  const west=cx-span*.5,north=cz-span*.5,spacing=span/last;
  const floor=world.elevation||world.height,cover=window.aerieCanopyProfile?.(world);
  const blocks=new Map(),spanBlock=128;
  let total=0;
  function hash(k){const v=Math.imul(k^(k>>>15),1597334677);return ((v^(v>>>13))>>>0)/4294967296;}
  for(let j=2;j<last-1;j++)for(let i=2;i<last-1;i++){
    const k=i+j*n,h=data[4*k]/3,phase=hash(k);
    if(!data[4*k+2]||h<5)continue;
    let peak=true;
    for(let dz=-1;dz<=1&&peak;dz++)for(let dx=-1;dx<=1;dx++){
      const other=k+dz*n+dx;
      if(other!==k&&data[4*other+2]&&data[4*other]+hash(other)>data[4*k]+phase){peak=false;break;}
    }
    if(!peak)continue;
    const x=west+i*spacing,z=north+j*spacing,land=cover?.landAt(x,z)||0;
    if(land&&land!==1&&land!==10)continue;
    const y=floor(x,z);
    if(!Number.isFinite(y)||y<(world.waterLevel??-Infinity)+.7||world.habitat?.wet?.(x,z,y)||
       Number.isFinite(world.channelWater?.(x,z))||world.blockVegetationAt?.(x,z,y)||world.glacierDistance?.(x,z)>0)continue;
    const radius=Math.max(2.2,Math.min(8.5,h*.32));
    if(Math.max(Math.abs(floor(x+radius,z)-y),Math.abs(floor(x-radius,z)-y),
       Math.abs(floor(x,z+radius)-y),Math.abs(floor(x,z-radius)-y))>radius*.76+1.)continue;
    // Estimate the crown width from the distance to a height saddle in four
    // directions. Neighbouring merged crowns are bounded by plausible allometry.
    let outer=0;
    for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]){
      let r;
      for(r=1;r<=3;r++){
        const a=4*((i+di*r)+(j+dj*r)*n);
        if(!data[a+2]||data[a]/3<h*.74)break;
      }
      outer+=(r-.5)*spacing;
    }
    const width=Math.max(h*.28,Math.min(h*.78,outer*.5));
    const key=Math.floor(x/spanBlock)+','+Math.floor(z/spanBlock);
    if(!blocks.has(key))blocks.set(key,[]);
    blocks.get(key).push({x,y,z,h,width,phase});total++;
  }
  function contains(x,z){return x>=west+spacing*2&&x<west+span-spacing*2&&z>=north+spacing*2&&z<north+span-spacing*2;}
  function add(left,top,right,bottom,nearNative,append,coniferShare){
    for(let j=Math.floor(top/spanBlock);j<=Math.floor(bottom/spanBlock);j++)for(let i=Math.floor(left/spanBlock);i<=Math.floor(right/spanBlock);i++){
      for(const t of blocks.get(i+','+j)||[]){
        if(t.x<left||t.x>=right||t.z<top||t.z>=bottom||nearNative(t.x,t.z,Math.max(2.9,t.width*.5)))continue;
        const needle=t.phase<coniferShare;
        append(t.x,t.y,t.z,t.h,t.width*(needle?.81:1.),needle,true,false,null,true);
      }
    }
  }
  return {contains,add,total,spacing};
};
