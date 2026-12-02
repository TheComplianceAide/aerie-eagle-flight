// Run from check_landscape_flights.cjs with --woodland=PATH. The recorded path
// includes a low approach, a turn across the trees, and crossings of stream cells.
// For takeoffs over open water, --near-stand starts a second path at the nearest woodland.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
module.exports=async function checkWoodland(page,directory,id,side,long,nearStand,fullForest=false){
  const root=path.join(directory,id);fs.mkdirSync(root,{recursive:true});
  const track=path.join(root,'poses.json'),frames=long?144:40;
  let poses;
  if(fs.existsSync(track))poses=JSON.parse(fs.readFileSync(track));
  else{
    poses=await page.evaluate(({count,nearStand})=>{
      const T=THREE,{world,camera,scene}=window.landQA,origin=camera.position.clone(),forward=camera.getWorldDirection(new T.Vector3());
      const level=p=>Math.max(world.elevation(p.x,p.z),world.waterLevel??-Infinity);
      if(nearStand){
        let nearest=Infinity;const tree=new T.Vector3();
        scene.traverseVisible(o=>{
          if(o.name!=='Photographed forest crowns')return;
          const roots=o.geometry.attributes.treeRoot;
          for(let i=0;i<roots.count;i++){
            const x=roots.getX(i),z=roots.getZ(i);
            const distance=(x-origin.x)**2+(z-origin.z)**2;
            if(distance<nearest){nearest=distance;tree.set(x,roots.getY(i),z);}
          }
        });
        if(!Number.isFinite(nearest))throw Error('Could not locate a nearby stand');
        forward.subVectors(tree,origin);forward.y=0;forward.normalize();
        origin.copy(tree).addScaledVector(forward,-95);
        origin.y=Math.max(level(origin)+48,tree.y+32);
      }
      forward.y=0;forward.normalize();const right=new T.Vector3(-forward.z,0,forward.x);
      const track=[],travel=410;let height=origin.y;
      for(let i=0;i<count;i++){
        const t=i/(count-1),fraction=.5-.5*Math.cos(2*Math.PI*t),p=origin.clone().addScaledVector(forward,travel*fraction);
        p.addScaledVector(right,105*Math.sin(t*2*Math.PI));
        const target=Math.max(level(p)+38,origin.y-60);
        height+=.11*(target-height);p.y=height;
        const yaw=.82*Math.sin(2*Math.PI*t);
        const gaze=forward.clone().applyAxisAngle(new T.Vector3(0,1,0),yaw);gaze.y=-.23;
        track.push([p.toArray(),p.clone().addScaledVector(gaze,200).toArray()]);
      }
      return track;
    },{count:frames,nearStand});
    fs.writeFileSync(track,JSON.stringify(poses));
  }
  if(poses.length!==frames)throw Error('The woodland trajectory changed length for '+id);
  const framesDir=path.join(root,side);if(long)fs.mkdirSync(framesDir,{recursive:true});
  await page.evaluate(()=>{
    const {renderer,eagle,scene}=window.landQA;eagle.object.visible=false;
    window.aerieSkipReflection=()=>true;
    scene.traverse(o=>{if(o.name==='Scanned rock exposures')o.visible=false;});
    const c=document.createElement('canvas');c.width=384;c.height=216;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    window.sampleWoods=()=>{ctx.drawImage(renderer.domElement,0,0,c.width,c.height);return ctx.getImageData(0,0,c.width,c.height).data;};
  });
  const records=[];
  for(let i=0;i<poses.length;i++){
    const r=await page.evaluate(({pose,first,makeFrame,fullForest,frame})=>{
      const T=THREE,{world,renderer,scene,camera}=window.landQA;
      camera.position.fromArray(pose[0]);camera.lookAt(new T.Vector3(...pose[1]));camera.updateMatrixWorld(true);
      const draw=()=>renderer.render(scene,camera),refresh=()=>fullForest?window.landQA.refreshWoods(camera.position,window.landQA.dynamics.state.elapsed+frame/30):world.landscape.update(camera.position,camera);
      if(first)refresh();
      const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      const sphere=new T.Sphere();
      function signatures(){
        const shapes=new Map(),fixed=!!world.landscape.woodland;
        scene.traverseVisible(o=>{
          const old=o.parent?.name==='Resolved tree crowns',stable=fixed&&o.name==='Photographed forest crowns';
          if(!stable&&!old)return;
          const g=o.geometry,root=g.attributes[stable?'treeRoot':'stem'],size=g.attributes[stable?'crownSize':'sizeLight'];
          if(!root||(stable&&!frustum.intersectsSphere(g.boundingSphere)))return;
          for(let j=0;j<g.instanceCount;j++){
            const x=root.getX(j),y=root.getY(j),z=root.getZ(j),h=size.getX(j);
            sphere.center.set(x,y+.5*h,z);sphere.radius=Math.hypot(h*.5,size.getY(j));
            const range=camera.position.distanceTo(sphere.center);
            if(range>390||range<12||!frustum.intersectsSphere(sphere)||(!stable&&size.getW(j)<.52))continue;
            shapes.set(Math.round(x*8)+','+Math.round(z*8),stable?size.getZ(j):o.name);
          }
        });
        return shapes;
      }
      const before=signatures();draw();const a=window.sampleWoods();
      refresh();draw();const b=window.sampleWoods();draw();const c=window.sampleWoods();
      const after=signatures();
      let keyChanges=0;
      for(const [key,value] of before)if(after.get(key)!==value)keyChanges++;
      for(const key of after.keys())if(!before.has(key))keyChanges++;
      function delta(first,second){
        let over12=0,over32=0,total=0;
        for(let i=0;i<first.length;i+=4){
          const v=Math.max(Math.abs(first[i]-second[i]),Math.abs(first[i+1]-second[i+1]),Math.abs(first[i+2]-second[i+2]));
          if(v>12)over12++;if(v>32)over32++;total+=v;
        }
        return {over12,over32,mean:total/(first.length/4)};
      }
      return {changed:delta(a,b),still:delta(b,c),keyChanges,visibleTrees:after.size,
        image:makeFrame?renderer.domElement.toDataURL('image/jpeg',.90).split(',')[1]:null};
    },{pose:poses[i],first:i===0,makeFrame:long,fullForest,frame:i});
    if(long)fs.writeFileSync(path.join(framesDir,String(i).padStart(4,'0')+'.jpg'),Buffer.from(r.image,'base64'));
    delete r.image;records.push(r);
  }
  if(nearStand&&!records.some(r=>r.visibleTrees>0))throw Error('No tree appeared in the woodland test frustum for '+id);
  const report={fullForest,matchedFrames:poses.length,previewSize:[384,216],posesSha256:crypto.createHash('sha256').update(fs.readFileSync(track)).digest('hex'),
    cellCount:new Set(poses.map(([p])=>Math.floor(p[0]/320)+','+Math.floor(p[2]/320))).size,records};
  fs.writeFileSync(path.join(root,side+'.json'),JSON.stringify(report,null,2));
  const visibleTreeMembershipChanges=records.reduce((total,frame)=>total+frame.keyChanges,0);
  if(side==='after'&&visibleTreeMembershipChanges>0)throw Error(id+' changed '+visibleTreeMembershipChanges+' nearby tree models on scenery refresh; see '+path.join(root,side+'.json'));
  return {frames:poses.length,cells:report.cellCount,visibleTreeMembershipChanges,
    worstChangedPixelsAbove32:Math.max(...records.map(r=>r.changed.over32)),worstStillAbove32:Math.max(...records.map(r=>r.still.over32))};
};
