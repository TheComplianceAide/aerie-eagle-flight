// Run after fetch_flight_scans.py. Meshoptimizer is only used in the art build.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const {MeshoptSimplifier:opt}=await import(process.env.AERIE_MESHOPT ? pathToFileURL(process.env.AERIE_MESHOPT).href : 'meshoptimizer');
await opt.ready;
const dest=fileURLToPath(new URL('../game/flight-objects/',import.meta.url));
const report=[];
for(const asset of ['coastal_cliff_02','namaqualand_cliff_02','boulder_01','namaqualand_boulder_02']){
  const dir=path.join(process.argv[2],asset),doc=JSON.parse(fs.readFileSync(path.join(dir,asset+'.gltf')));
  const bytes=fs.readFileSync(path.join(dir,doc.buffers[0].uri)),prim=doc.meshes[0].primitives[0];
  function accessor(key){
    const a=doc.accessors[key],v=doc.bufferViews[a.bufferView],stride={SCALAR:1,VEC2:2,VEC3:3}[a.type];
    const Type={5126:Float32Array,5123:Uint16Array,5125:Uint32Array}[a.componentType];
    if(v.byteStride&&v.byteStride!==stride*Type.BYTES_PER_ELEMENT)throw Error('Interleaved source '+asset);
    return new Type(bytes.buffer,bytes.byteOffset+(a.byteOffset||0)+(v.byteOffset||0),a.count*stride);
  }
  const p=accessor(prim.attributes.POSITION),n=accessor(prim.attributes.NORMAL),uv=accessor(prim.attributes.TEXCOORD_0);
  const indices=new Uint32Array(accessor(prim.indices)),box=doc.accessors[prim.attributes.POSITION];
  const ext=box.max.map((v,i)=>v-box.min[i]),width=Math.max(ext[0],ext[2]);
  const origin=box.min.map((v,i)=>i===1?v:(v+box.max[i])*.5);
  const chunks=[Buffer.from('AFS1')],levels=[];
  for(const target of (asset.includes('cliff')?[8400,1450,210]:[3800,620,112])){
    const [idx,error]=opt.simplifyWithAttributes(indices,p,3,uv,2,[.09,.09],null,target*3,1,['Permissive']);
    const [remap,count]=opt.compactMesh(idx); // idx is remapped in place
    if(count>=65536||!idx.length)throw Error('Invalid scan level for '+asset);
    const header=Buffer.alloc(8),verts=Buffer.alloc(count*16);
    header.writeUInt32LE(count);header.writeUInt32LE(idx.length,4);
    for(let j=0;j<remap.length;j++){
      const next=remap[j];if(next===0xffffffff)continue;
      for(let k=0;k<3;k++){
        verts.writeInt16LE(Math.round(28000*(p[j*3+k]-origin[k])/width),next*16+k*2);
        verts.writeInt8(Math.round(Math.max(-1,Math.min(1,n[j*3+k]))*127),next*16+6+k);
      }
      for(let k=0;k<2;k++)verts.writeUInt16LE(Math.round(65535*Math.max(0,Math.min(1,uv[j*2+k]))),next*16+10+k*2);
    }
    chunks.push(header,verts,Buffer.from(new Uint16Array(idx).buffer));
    levels.push({vertices:count,triangles:idx.length/3,relativeError:error});
  }
  const packed=Buffer.concat(chunks);
  fs.writeFileSync(path.join(dest,asset+'.bin'),packed);
  report.push({asset,source:'https://polyhaven.com/a/'+asset,license:'CC0-1.0',inputFaces:indices.length/3,
    dimensionsMetres:ext,levels,meshBytes:packed.length});
  console.log(asset,levels.map(l=>l.triangles),packed.length);
}
fs.writeFileSync(fileURLToPath(new URL('./flight-scan-sources.json',import.meta.url)),JSON.stringify(report,null,2)+'\n');
