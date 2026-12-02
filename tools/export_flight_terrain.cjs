// Export the existing game's ground in its own coordinate system for survey registration.
const fs=require('node:fs'),path=require('node:path');
module.exports=async function exportTerrain(page,directory,region){
 const windows=JSON.parse(fs.readFileSync(path.join(__dirname,'../game/ground/windows.json'),'utf8'));
 const source=JSON.parse(fs.readFileSync(path.join(__dirname,'landscape-sources.json'),'utf8'));
 fs.mkdirSync(directory,{recursive:true});
 const result=await page.evaluate(({near,far,region})=>{
   const {world,scene}=window.landQA,habitat=window.aerieCanopyProfile(world);
   const [x,z,width]=near,nearBox=[x-width/2,z-width/2,x+width/2,z+width/2];
   const version=document.querySelector('meta[name=application-version]').content;
   function encode(array){
     const bytes=new Uint8Array(array.buffer),chunks=[];
     for(let i=0;i<bytes.length;i+=16384)chunks.push(String.fromCharCode(...bytes.subarray(i,i+16384)));
     return btoa(chunks.join(''));
   }
   function grid(box,n,mask){
     const heights=new Float32Array(n*n),use=mask?new Uint8Array(n*n):null;
     const floor=world.elevation||world.height;
     for(let j=0;j<n;j++)for(let i=0;i<n;i++){
       const px=box[0]+(box[2]-box[0])*i/(n-1),pz=box[1]+(box[3]-box[1])*j/(n-1),k=j*n+i;
       const y=floor(px,pz);if(!Number.isFinite(y))throw Error('Nonfinite terrain at '+px+', '+pz);
       heights[k]=y;
       if(mask){
         const cover=habitat.landAt(px,pz);
         use[k]=cover===5||world.openRoadAt?.(px,pz,2)?2:
           Number.isFinite(world.channelWater?.(px,pz))||world.habitat?.wet?.(px,pz,y)?1:0;
       }
     }
     return {bounds:box,n,height:encode(heights),mask:use?encode(use):null};
   }
   const surfaces=[],protectedAreas=[];
   scene.traverse(o=>{
     if(o.userData?.aerieLandform?.rect)protectedAreas.push({name:o.name,rect:o.userData.aerieLandform.rect});
     const materials=Array.isArray(o.material)?o.material:[o.material];
     if(!o.geometry?.index||!materials.some(m=>m?.fragmentShader?.includes('vec3 landscapeGround(')))return;
     const g=o.geometry;if(!g.boundingBox)g.computeBoundingBox();
     const [lo,hi]=[g.boundingBox.min.toArray(),g.boundingBox.max.toArray()];
     surfaces.push({name:o.name,parent:o.parent?.name||'',points:g.attributes.position.count,faces:g.index.count/3,
       attributes:Object.keys(g.attributes),box:[lo,hi],kind:g.type});
   });
   return {region,version,near:grid(nearBox,1025,false),far:grid(far,513,false),landUse:grid(nearBox,257,true),
     sun:world.sunDirection?.toArray(),water:world.waterLevel,bounds:world.bounds,protectedAreas,surfaces};
 },{near:windows[region],far:source[region].bounds,region});
 for(const key of ['near','far','landUse']){
   const data=result[key];
   if(key!=='landUse')fs.writeFileSync(path.join(directory,region+'-'+key+'.f32'),Buffer.from(data.height,'base64'));
   if(data.mask)fs.writeFileSync(path.join(directory,region+'-use.u8'),Buffer.from(data.mask,'base64'));
   delete data.height;delete data.mask;
 }
 fs.writeFileSync(path.join(directory,region+'.json'),JSON.stringify(result,null,2));
 return {nativeVersion:result.version,terrainMeshes:result.surfaces.length,protectedTerrain:result.protectedAreas.length};
};
