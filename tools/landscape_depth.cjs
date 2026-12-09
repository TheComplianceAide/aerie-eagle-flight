// Rasterize the source camera's first terrain surface before transferring a photograph.
const fs = require('node:fs');
const [input, output, sideArg, widthArg, heightArg, clipArg] = process.argv.slice(2);
const side = Number(sideArg), width = Number(widthArg), height = Number(heightArg);
const bytes = fs.readFileSync(input);
const points = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
const near=Number(clipArg);
const depth = new Float32Array(width * height).fill(Infinity);
function triangle(a,b,c) {
  const ax=points[a],ay=points[a+1],az=points[a+2],bx=points[b],by=points[b+1],bz=points[b+2];
  const cx=points[c],cy=points[c+1],cz=points[c+2];
  if(Math.min(az,bz,cz)<near||Math.max(ax,bx,cx)-Math.min(ax,bx,cx)>width*.5)return;
  const left=Math.max(0,Math.floor(Math.min(ax,bx,cx))),right=Math.min(width-1,Math.ceil(Math.max(ax,bx,cx)));
  const top=Math.max(0,Math.floor(Math.min(ay,by,cy))),bottom=Math.min(height-1,Math.ceil(Math.max(ay,by,cy)));
  if(right<left||bottom<top)return;
  const determinant=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
  if(Math.abs(determinant)<1e-8)return;
  for(let py=top;py<=bottom;py++)for(let px=left;px<=right;px++){
    const i=((by-cy)*(px+.5-cx)+(cx-bx)*(py+.5-cy))/determinant;
    const j=((cy-ay)*(px+.5-cx)+(ax-cx)*(py+.5-cy))/determinant, k=1-i-j;
    if(Math.min(i,j,k)<-.00002)continue;
    const z=1/(i/az+j/bz+k/cz),offset=py*width+px;
    if(z<depth[offset])depth[offset]=z;
  }
}
for(let row=0;row<side-1;row++)for(let col=0;col<side-1;col++){
  const a=3*(row*side+col),b=a+3*side;
  triangle(a,b,a+3);triangle(a+3,b,b+3);
}
fs.writeFileSync(output,Buffer.from(depth.buffer));
