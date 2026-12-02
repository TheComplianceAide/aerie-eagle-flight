// Capture two builds at the same inspection camera. The updated build selects
// a subject from the objects already present around the normal departure.
const fs=require('node:fs'),path=require('node:path');
module.exports=async function capture(page,output,region,side){
  const tag=region+'-inspection',routeFile=path.join(output,tag+'-route.json');
  const route=side==='before'?JSON.parse(fs.readFileSync(routeFile)):await page.evaluate(region=>{
    const {scene,camera,world}=landQA,T=THREE,eye=camera.position,candidates=[];
    const preferStone=region==='canyon'||region==='yosemite',matrix=new T.Matrix4(),p=new T.Vector3();
    function score(x,y,z,size){
      p.set(x,y,z);const distance=p.distanceTo(eye);p.project(camera);
      return distance*(1+.20*Math.abs(p.x)+.1*Math.abs(p.y))*(Math.abs(p.x)<1.1&&Math.abs(p.y)<1.2&&p.z<1?1:2.6)/Math.min(size,42);
    }
    scene.traverseVisible(o=>{
      if(preferStone&&o.parent?.name==='Scanned rock exposures'){
        for(let i=0;i<o.count;i++){
          o.getMatrixAt(i,matrix);const e=matrix.elements,x=e[12],z=e[14],width=Math.hypot(e[0],e[2]),cliff=o.name.includes('cliff');
          if(region==='canyon'&&!cliff||region==='yosemite'&&cliff)continue;
          const y=e[13]+o.geometry.boundingBox.max.y*e[5]*.56,ground=world.elevation(x,z);
          if(y<ground-1)continue;
          candidates.push({x,y,z,size:width,angle:Math.atan2(e[8],e[10]),kind:cliff?'cliff':'boulder',score:score(x,y,z,width)});
        }
      }
      if(!preferStone&&o.name==='Photographed forest crowns'){
        const g=o.geometry,root=g.attributes.treeRoot,size=g.attributes.crownSize;
        for(let i=0;i<g.instanceCount;i++){
          const x=root.getX(i),y=root.getY(i),z=root.getZ(i),h=size.getX(i);
          if(size.getW(i)<1.5||h<12||Math.hypot(x-eye.x,z-eye.z)>450)continue;
          const cx=world.elevation(x+9,z)-world.elevation(x-9,z),cz=world.elevation(x,z+9)-world.elevation(x,z-9);
          candidates.push({x,y:y+.58*h,z,size:h,base:y,form:size.getZ(i),phase:root.getW(i),width:size.getY(i),
            kind:'tree',angle:Math.hypot(cx,cz)>1?Math.atan2(-cx,-cz):Math.atan2(eye.x-x,eye.z-z),score:score(x,y+.58*h,z,h)});
        }
      }
    });
    candidates.sort((a,b)=>a.score-b.score);
    const object=candidates[0];if(!object)throw Error('No eligible '+(preferStone?'scan':'survey tree')+' near '+region);
    const poses=[];const ground=world.elevation||world.height;
    for(let i=0;i<36;i++){
      const f=i/35,a=object.angle-.38+.72*f,distance=object.size*((object.kind==='tree'?2.20:1.46)-.16*Math.sin(f*Math.PI));
      const x=object.x+Math.sin(a)*distance,z=object.z+Math.cos(a)*distance;
      const y=Math.max(ground(x,z)+Math.max(2,object.size*.08),object.y+object.size*(object.kind==='tree'?.56:.31));
      poses.push({position:[x,y,z],target:[object.x,object.y,object.z],fov:52});
    }
    return {region,object,poses};
  },region);
  if(side==='after')fs.writeFileSync(routeFile,JSON.stringify(route,null,2));
  const directory=path.join(output,tag,side);fs.mkdirSync(directory,{recursive:true});
  const failures=[];
  for(let i=0;i<route.poses.length;i++){
    const frame=await page.evaluate(pose=>{
      const {scene,renderer,world,camera,eagle}=landQA,T=THREE;
      camera.position.fromArray(pose.position);camera.lookAt(new T.Vector3(...pose.target));camera.fov=pose.fov;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      eagle.object.visible=false;world.landscape?.update?.(camera.position,camera);
      const previous=window.aerieSkipReflection;window.aerieSkipReflection=()=>false;
      try{
        renderer.render(scene,camera);
        const gl=renderer.getContext(),error=gl.getError();
        return {image:renderer.domElement.toDataURL('image/jpeg',.92).split(',')[1],error,lost:gl.isContextLost()};
      }finally{window.aerieSkipReflection=previous;}
    },route.poses[i]);
    if(frame.error||frame.lost)failures.push(i);
    fs.writeFileSync(path.join(directory,String(i).padStart(3,'0')+'.jpg'),Buffer.from(frame.image,'base64'));
  }
  const wire=await page.evaluate(({object,pose})=>{
    const {camera,scene,renderer,world}=landQA,T=THREE,coord=new T.Vector3(object.x,object.y,object.z);
    camera.position.fromArray(pose.position);camera.lookAt(coord);camera.updateMatrixWorld(true);world.landscape?.update?.(camera.position,camera);
    const before=document.querySelector('meta[name=application-version]').content==='0.40.1',previous=window.aerieSkipReflection;
    const saved=new Map(),targetMaterials=new Set();
    scene.traverseVisible(o=>{
      let keep=object.kind==='tree'?(o.parent?.name==='Resolved tree crowns'||o.name==='Photographed forest crowns'):
        (o.parent?.name==='Scanned rock exposures'||(before&&o.userData.terrainCaster));
      if(keep&&o.material&&!Array.isArray(o.material))targetMaterials.add(o.material);
    });
    const subjectMeshes=[];
    scene.traverseVisible(mesh=>{
      const geo=mesh.geometry;
      if(!geo?.index)return;
      const roots=mesh.parent?.name==='Resolved tree crowns'?geo.attributes.stem:
        (mesh.name==='Photographed forest crowns'?geo.attributes.treeRoot:null);
      if(object.kind==='tree'&&roots){
        for(let i=0;i<geo.instanceCount;i++){
          if(Math.abs(roots.getX(i)-object.x)<.04&&Math.abs(roots.getZ(i)-object.z)<.04){
            subjectMeshes.push({name:mesh.name,triangles:geo.index.count/3});
            break;
          }
        }
      }else if(object.kind!=='tree'&&mesh.parent?.name==='Scanned rock exposures'){
        const matrix=new T.Matrix4();
        for(let i=0;i<mesh.count;i++){
          mesh.getMatrixAt(i,matrix);
          if(Math.abs(matrix.elements[12]-object.x)<.04&&Math.abs(matrix.elements[14]-object.z)<.04){
            subjectMeshes.push({name:mesh.name,triangles:geo.index.count/3});
            break;
          }
        }
      }
    });
    try{window.aerieSkipReflection=()=>false;for(const m of targetMaterials){saved.set(m,m.wireframe);m.wireframe=true;}
      renderer.render(scene,camera);return {png:renderer.domElement.toDataURL('image/png').split(',')[1],subjectMeshes};
    }finally{window.aerieSkipReflection=previous;for(const [m,v] of saved)m.wireframe=v;}
  },{object:route.object,pose:route.poses[17]});
  fs.writeFileSync(path.join(output,tag+'-'+side+'-wire.png'),Buffer.from(wire.png,'base64'));
  if(failures.length)throw Error('WebGL errors in inspection frames '+failures);
  const receipt={object:route.object.kind,subjectMeshesAtFrame17:wire.subjectMeshes,frames:route.poses.length,route:tag+'-route.json',routeSHA256:require('node:crypto').createHash('sha256').update(JSON.stringify(route)).digest('hex')};
  fs.writeFileSync(path.join(output,tag+'-'+side+'-capture.json'),JSON.stringify(receipt,null,2));
  return receipt;
};
