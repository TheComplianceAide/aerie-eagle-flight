// Resolve canopy groups from a registered height map. Their coordinates remain
// fixed as the eagle flies; the existing tree grid owns the close, interactive trees.
window.makeForestSurvey = function(world, image, bounds, site, measured) {
  if (!image) return null;
  const side=image.width, rows=image.height/side;
  if(rows!==1&&rows!==2)throw Error('Invalid regional canopy height map: '+world.region);
  const canvas=document.createElement('canvas');canvas.width=side;canvas.height=image.height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);
  const rgba=ctx.getImageData(0,0,side,image.height).data;
  const heights=new Uint8Array(side*image.height),exposure=new Uint8Array(heights.length),closure=new Uint8Array(heights.length);
  for(let i=0;i<heights.length;i++){heights[i]=rgba[4*i];exposure[i]=rgba[4*i+2];closure[i]=rgba[4*i+1];}
  canvas.width=canvas.height=1;
  const panels=[panel(bounds,0)];
  const close=site&&rows===2?[site[0]-site[2],site[1]-site[2],site[0]+site[2],site[1]+site[2]]:null;
  if(close)panels.push(panel(close,1));
  const coniferShare={acadia:.71,alaska:.88,canyon:.20,crater:.97,dixville:.27,labrador:.88,
    lofoten:.13,moosehead:.60,surry:.32,swiss:.89,winnipesaukee:.37,yellowstone:.98,yosemite:.96};
  const habitat=window.aerieCanopyProfile?.(world);
  const elevation=world.elevation||world.height;
  function panel(rect,row) {
    const [x,z,right,bottom]=rect,dx=(right-x)/side,dz=(bottom-z)/side;
    return {x,z,right,bottom,dx,dz,offset:row*side*side};
  }
  function hash(i,j) {
    let k=Math.imul(i,0x1f123bb5)^Math.imul(j,0x6c8e9cf5);
    k=Math.imul(k^(k>>>16),0x45d9f3b);return ((k^(k>>>16))>>>0)/4294967296;
  }
  // A sample records canopy height, not individual stem positions. Take the
  // tallest observed sample in a crown-sized neighborhood, keeping narrow gaps.
  function addInBlock(left,top,right,bottom,containsNative,append) {
    measured?.add(left,top,right,bottom,containsNative,append,coniferShare[world.region]);
    for(const p of panels){
      if(right<=p.x||left>=p.right||bottom<=p.z||top>=p.bottom)continue;
      const stepX=Math.max(1,Math.round(10.5/p.dx)),stepZ=Math.max(1,Math.round(10.5/p.dz));
      const i0=Math.max(0,Math.floor((left-p.x)/p.dx/stepX)*stepX);
      const j0=Math.max(0,Math.floor((top-p.z)/p.dz/stepZ)*stepZ);
      const i1=Math.min(side,Math.ceil((right-p.x)/p.dx)),j1=Math.min(side,Math.ceil((bottom-p.z)/p.dz));
      for(let j=j0;j<j1;j+=stepZ)for(let i=i0;i<i1;i+=stepX){
        let best=0,h=0,peakI=i,peakJ=j;
        const endX=Math.min(side,i+stepX),endZ=Math.min(side,j+stepZ);
        for(let py=j;py<endZ;py++)for(let px=i;px<endX;px++){
          const value=heights[p.offset+py*side+px];if(value<5)continue;
          const score=value+hash(px,py)*.85;
          if(score>best){best=score;h=value;peakI=px;peakJ=py;}
        }
        if(!best)continue;
        // Adjacent cells often see the same crown. Require the chosen return
        // to stand above six neighbours around it at a crown-scale radius.
        let higher=0,relief=0;
        const radius=Math.min(7.5,2.+h*.16);
        for(let k=0;k<6;k++){
          const a=k*Math.PI/3;
          const ox=Math.max(0,Math.min(side-1,peakI+Math.round(Math.cos(a)*radius/p.dx)));
          const oz=Math.max(0,Math.min(side-1,peakJ+Math.round(Math.sin(a)*radius/p.dz)));
          const neighbour=heights[p.offset+oz*side+ox];
          if(neighbour>h+1)higher++;
          relief+=h-neighbour;
        }
        if(higher>1||(p.dx<radius&&p.dz<radius&&relief<3))continue;
        const seed=hash(i+19,j-7),other=hash(i-31,j+53);
        // For overview pixels wider than a crown, only the stand is observed.
        // Vary the inferred position within that same pixel.
        const x=p.x+(peakI+.5)*p.dx+(seed-.5)*Math.max(0,p.dx-3)*.9;
        const z=p.z+(peakJ+.5)*p.dz+(other-.5)*Math.max(0,p.dz-3)*.9;
        if(x<left||x>=right||z<top||z>=bottom||measured?.contains(x,z))continue;
        if(p.offset===0&&close&&x>=close[0]&&x<close[2]&&z>=close[1]&&z<close[3])continue;
        // A positive height return alone can also be a bank, building or ice
        // edge. Cross-check with the game's independent WorldCover map.
        const land=habitat?.landAt(x,z)||0;
        if(land&&land!==1&&land!==10)continue;
        if(world.region==='canyon'&&land!==1)continue;
        const fir=other<coniferShare[world.region],width=h*(fir?.24+.23*seed:.48+.31*seed);
        if(containsNative(x,z,Math.max(3.2,width*.66)))continue;
        const y=elevation(x,z);
        if(!Number.isFinite(y)||y<(world.waterLevel??-100000)+.7||world.habitat?.wet?.(x,z,y)||
          world.glacierDistance?.(x,z)>0||Number.isFinite(world.channelWater?.(x,z))||world.blockVegetationAt?.(x,z,y))continue;
        const check=8;
        if(Math.hypot(elevation(x+check,z)-y,elevation(x,z+check)-y)>check*.98)continue;
        append(x,y,z,h,width,fir,true);
      }
    }
  }
  function fieldIndex(x,z){
    const p=close&&x>=close[0]&&x<close[2]&&z>=close[1]&&z<close[3]?panels[1]:panels[0];
    if(x<p.x||x>=p.right||z<p.z||z>=p.bottom)return -1;
    return p.offset+Math.floor((z-p.z)/p.dz)*side+Math.floor((x-p.x)/p.dx);
  }
  return {addInBlock,
    heightAt(x,z){const i=fieldIndex(x,z);return i<0?0:heights[i];},
    lightAt(x,z){const i=fieldIndex(x,z);return i<0 ? .7 : exposure[i]/255;},
    closureAt(x,z){const i=fieldIndex(x,z);return i<0?0:closure[i]/255;}
  };
};
