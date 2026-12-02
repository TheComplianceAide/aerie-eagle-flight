// Decode the published trees for the offline renderer. The game ships only
// the baked textures. KTX-Software and meshoptimizer are build tools.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const {MeshoptDecoder}=await import(process.env.AERIE_MESHOPT?pathToFileURL(process.env.AERIE_MESHOPT).href:'meshoptimizer');
await MeshoptDecoder.ready;
const folder=process.argv[2],name=path.basename(folder);
const glb=fs.readFileSync(path.join(folder,name+'.glb')),jsonLength=glb.readUInt32LE(12);
const doc=JSON.parse(glb.subarray(20,20+jsonLength));
const body=glb.subarray(28+jsonLength),views=doc.bufferViews.map(view=>{
  const v=view.extensions?.EXT_meshopt_compression;
  if(!v)return body.subarray(view.byteOffset||0,(view.byteOffset||0)+view.byteLength);
  const decoded=Buffer.alloc(v.count*v.byteStride);
  MeshoptDecoder.decodeGltfBuffer(decoded,v.count,v.byteStride,body.subarray(v.byteOffset,v.byteOffset+v.byteLength),v.mode,v.filter||'NONE');
  return decoded;
});
const widths={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
const formats={5120:[1,'getInt8',127],5121:[1,'getUint8',255],5122:[2,'getInt16',32767],5123:[2,'getUint16',65535],5125:[4,'getUint32',4294967295],5126:[4,'getFloat32',1]};
function floats(index){
  const a=doc.accessors[index],buffer=views[a.bufferView],v=new DataView(buffer.buffer,buffer.byteOffset,buffer.length);
  const [size,read,max]=formats[a.componentType],dims=widths[a.type],stride=doc.bufferViews[a.bufferView].byteStride||dims*size;
  const arr=new Float32Array(a.count*dims);
  for(let i=0;i<a.count;i++)for(let j=0;j<dims;j++){
    const n=v[read]((a.byteOffset||0)+i*stride+j*size,true);
    arr[i*dims+j]=a.normalized?Math.max(-1,n/max):n;
  }
  return arr;
}
const dest={buffers:[{uri:name+'.bin'}],accessors:[],bufferViews:[],images:[],textures:[],materials:[],meshes:[{name,primitives:[]}]};
const chunks=[];let offset=0;
function write(array,type){
  const componentType=array instanceof Float32Array?5126:5125,id=dest.accessors.length;
  const bytes=Buffer.from(array.buffer,array.byteOffset,array.byteLength);
  dest.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length});
  const dims=widths[type],acc={bufferView:id,count:array.length/dims,type,componentType};
  if(type==='VEC3'){
    acc.min=[Infinity,Infinity,Infinity];acc.max=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<array.length;i++){const n=i%3;acc.min[n]=Math.min(acc.min[n],array[i]);acc.max[n]=Math.max(acc.max[n],array[i]);}
  }
  dest.accessors.push(acc);chunks.push(bytes);offset+=bytes.length;return id;
}
fs.mkdirSync(path.join(folder,'textures'),{recursive:true});
for(const [i,material] of doc.materials.entries()){
  const src=material.pbrMetallicRoughness,slot=src.baseColorTexture,mat={...material,pbrMetallicRoughness:{...src}};
  if(slot){
    const img=doc.images[doc.textures[slot.index].extensions.KHR_texture_basisu.source];
    const uri='textures/'+i+'.png',file=path.join(folder,'textures',i+'.ktx2');
    fs.writeFileSync(file,views[img.bufferView]);
    const res=spawnSync(process.env.AERIE_KTX||'ktx',['extract','--transcode','rgba8','--level','0',file,path.join(folder,uri)],{encoding:'utf8'});
    if(res.status!==0)throw Error(res.error?.message||res.stderr||'KTX decode failed');
    const id=dest.images.length;dest.images.push({uri});dest.textures.push({source:id});mat.pbrMetallicRoughness.baseColorTexture={index:id};
  }
  dest.materials.push(mat);
}
for(const node of doc.nodes){
  if(node.mesh===undefined||node.name.includes('autumn'))continue; // seasonal colour is set by the active world
  if(node.rotation||node.matrix)throw Error('Tree source transform changed: '+node.name);
  const transform=node.translation||[0,0,0],scale=node.scale||[1,1,1];
  for(const p of doc.meshes[node.mesh].primitives){
    const positions=floats(p.attributes.POSITION),n=floats(p.attributes.NORMAL);
    for(let i=0;i<positions.length;i++)positions[i]=positions[i]*scale[i%3]+transform[i%3];
    const attrs={POSITION:write(positions,'VEC3'),NORMAL:write(n,'VEC3'),TEXCOORD_0:write(floats(p.attributes.TEXCOORD_0),'VEC2')};
    dest.meshes[0].primitives.push({attributes:attrs,indices:write(Uint32Array.from(floats(p.indices)),'SCALAR'),material:p.material,woodlandPart:node.name});
  }
}
dest.buffers[0].byteLength=offset;
fs.writeFileSync(path.join(folder,name+'.bin'),Buffer.concat(chunks));
fs.writeFileSync(path.join(folder,name+'.gltf'),JSON.stringify(dest));
