// Match the inset's edge to the actual linear edges of neighboring rendered
// triangles. Sampling the original DEM at finer intervals would leave cracks.
window.aeriePumiceBoundary=([left,top,right,bottom])=>{
  const lines=[
    {axis:0,position:left,min:top,max:bottom,points:new Map()},
    {axis:0,position:right,min:top,max:bottom,points:new Map()},
    {axis:2,position:top,min:left,max:right,points:new Map()},
    {axis:2,position:bottom,min:left,max:right,points:new Map()},
  ];
  const epsilon=.006;
  const nearby=(a,b)=>Math.abs(a-b)<epsilon;
  function collect(geometry,x,z,width,depth,nx,nz){
    const source=geometry?.attributes?.position;
    if(!source||x>right+epsilon||x+width<left-epsilon||z>bottom+epsilon||z+depth<top-epsilon)return;
    const limits=[[x,x+width],[z,z+depth]];
    const stride=nx+1;
    for(const line of lines){
      const idx=line.axis===0?0:1;
      const min=limits[1-idx][0],max=limits[1-idx][1];
      if(max<line.min-epsilon||min>line.max+epsilon)continue;
      const [near,far]=limits[idx];
      if(!nearby(near,line.position)&&!nearby(far,line.position))continue;
      const farSide=nearby(far,line.position);
      const segments=idx===0?nz:nx;
      for(let i=0;i<=segments;i++){
        const index=idx===0?i*stride+(farSide?nx:0):(farSide?nz*stride:0)+i;
        const coordinate=idx===0?source.getZ(index):source.getX(index);
        line.points.set(Math.round(coordinate*1024),[coordinate,source.getY(index)]);
      }
    }
  }
  function finish(fallback){
    const sorted=lines.map(line=>[...line.points.values()].sort((a,b)=>a[0]-b[0]));
    if(sorted.some(points=>points.length<2))throw Error('Pumice Castle native boundary was incomplete');
    const counts=sorted.map(points=>points.length);
    function edgeAt(which,t){
      const points=sorted[which];
      if(t<=points[0][0])return points[0][1];
      if(t>=points.at(-1)[0])return points.at(-1)[1];
      let lower=0,upper=points.length-1;
      while(upper-lower>1){
        const middle=(lower+upper)>>1;
        if(points[middle][0]<=t)lower=middle;else upper=middle;
      }
      const [a,ay]=points[lower], [b,by]=points[upper];
      return ay+(by-ay)*(t-a)/(b-a);
    }
    function height(x,z){
      const distance=[x-left,right-x,z-top,bottom-z];
      const lo=Math.min(...distance);
      const base=fallback(x,z);
      if(lo>=14||lo<-.01)return base;
      const i=distance.indexOf(lo),line=lines[i];
      const edgeX=line.axis===0?line.position:x;
      const edgeZ=line.axis===0?z:line.position;
      const join=edgeAt(i,line.axis===0?z:x);
      const t=Math.min(1,Math.max(0,lo/14.));
      return base+(join-fallback(edgeX,edgeZ))*(1.-t*t*(3.-2.*t));
    }
    let maxCorrection=0;
    for(let i=0;i<lines.length;i++){
      const line=lines[i];
      for(let t=line.min;t<=line.max;t+=.50){
        const x=line.axis===0?line.position:t,z=line.axis===0?t:line.position;
        maxCorrection=Math.max(maxCorrection,Math.abs(edgeAt(i,t)-fallback(x,z)));
      }
    }
    return {height,edgeAt,counts,maxCorrection};
  }
  return {collect,finish};
};
