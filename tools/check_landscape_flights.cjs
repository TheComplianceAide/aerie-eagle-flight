// Compare two real game builds at the same time, eagle pose and camera.
// node tools/check_landscape_flights.cjs --baseline=PATH --profile=PATH --output=PATH [--touch] [--poses=PATH] [--film=PATH] [--bank] [--missing-woodland=colour|normals] [world ...]
// Set AERIE_CHROME and optionally AERIE_PLAYWRIGHT for a local browser installation.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{once}=require('node:events');
const {chromium}=require(process.env.AERIE_PLAYWRIGHT||'playwright');
const args=process.argv.slice(2);
function required(key) {
  const argument=args.find(item=>item.startsWith('--'+key+'='));
  if(!argument)throw Error('Missing --'+key+'=PATH');
  return path.resolve(argument.slice(key.length+3));
}
const landscapeReviewAssets=require('./landscape-review-assets.cjs');
const touch=args.includes('--touch'),alt=args.includes('--alt'),perf=true,failureTest=args.includes('--missing');
const out=required('output'),profile=required('profile');
const poseSource=args.some(item=>item.startsWith('--poses='))?required('poses'):null;
const film=args.some(item=>item.startsWith('--film='))?required('film'):null;
const bank=args.includes('--bank');
const missingWoodland=args.find(item=>item.startsWith('--missing-woodland='))?.split('=')[1];
if(missingWoodland&&!['colour','normals'].includes(missingWoodland))throw Error('Unknown woodland texture '+missingWoodland);
const roots={before:required('baseline'),after:path.resolve(__dirname,'../game')};
fs.mkdirSync(out,{recursive:true});
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.json':'application/json','.ogg':'audio/ogg','.bin':'application/octet-stream'};
const servers=[];
async function start(root) {
 const s=http.createServer((req,res)=>{
  const key=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const file=path.resolve(root,'.'+(key==='/'?'/index.html':key));
  if(!file.startsWith(root+path.sep)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile()){res.writeHead(404).end();return;}
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
  if(key==='/game.js'){
   const source=fs.readFileSync(file,'utf8')
    .replaceAll('dynamics=makeFlight(launch,world);','dynamics=makeFlight(launch,world);window.landQA={world,scene,renderer,camera,eagle,dynamics,refreshWoods:(p,t)=>{updateForest?.(p,t);world.landscape?.update?.(p,camera);canopy?.update(p,t,camera.position,camera);},step:n=>{for(let i=0;i<n;i++)advance(1/30);}};')
    .replace('advance(Math.min(realDt,.18));','if((window.qaTicks||0)>=75)return;window.qaTicks=(window.qaTicks||0)+1;advance(1/30);');
   res.end(source);
  }else{const stream=fs.createReadStream(file);res.on('close',()=>stream.destroy());stream.pipe(res);}
 });servers.push(s);s.listen(0,'127.0.0.1');await once(s,'listening');return 'http://127.0.0.1:'+s.address().port;
}
const launches={winnipesaukee:'mount-major',alaska:'lake',canyon:'lake',dixville:'dawn',labrador:'rainbow',yellowstone:'faithful'};
const alternates={lofoten:'ridge',winnipesaukee:'lake',canyon:'wall',yosemite:'ridge',alaska:'spray',labrador:'ridge',swiss:'shore',crater:'ridge',dixville:'ridge',acadia:'shore',moosehead:'ridge',surry:'ridge',yellowstone:'biscuit'};
async function captureFilm(page,id,side){
 const directory=path.join(film,id,side),track=path.join(film,id,'camera.json');
 fs.mkdirSync(directory,{recursive:true});
 const poses=side==='before'?[]:JSON.parse(fs.readFileSync(track));
 const gameplayMilliseconds=[];
 for(let i=0;i<(bank?180:96);i++){
  if(bank){
   if(i===5)await page.keyboard.down('ArrowLeft');
   if(i===52)await page.keyboard.up('ArrowLeft');
   if(i===65)await page.keyboard.down('ArrowRight');
   if(i===133)await page.keyboard.up('ArrowRight');
  }
  const frame=await page.evaluate(reference=>{
   const {step,camera,eagle,renderer,scene}=window.landQA;
   const gl=renderer.getContext(),pixel=new Uint8Array(4);
   const synchronize=()=>gl.readPixels(1,1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
   synchronize();const started=performance.now();step(2);synchronize();
   const tickCost=(performance.now()-started)/2;
   const bird=eagle.object;
   if(reference){
    camera.position.fromArray(reference[0]);camera.quaternion.fromArray(reference[1]);camera.fov=reference[2];
    camera.updateProjectionMatrix();bird.position.fromArray(reference[3]);bird.quaternion.fromArray(reference[4]);
   }
   camera.updateMatrixWorld(true);bird.updateMatrixWorld(true);
   const previous=window.aerieSkipReflection;
   try{window.aerieSkipReflection=()=>false;renderer.render(scene,camera);}
   finally{window.aerieSkipReflection=previous;}
   return {gameplayMs:Math.round(tickCost*100)/100,pose:[camera.position.toArray(),camera.quaternion.toArray(),camera.fov,bird.position.toArray(),bird.quaternion.toArray()],
     image:renderer.domElement.toDataURL('image/jpeg',.90).split(',')[1]};
  },side==='after'?poses[i]:null);
  gameplayMilliseconds.push(frame.gameplayMs);
  if(side==='before')poses.push(frame.pose);
  else if(JSON.stringify(frame.pose)!==JSON.stringify(poses[i]))throw Error('Unmatched movie camera at '+id+' frame '+i);
  fs.writeFileSync(path.join(directory,String(i).padStart(4,'0')+'.jpg'),Buffer.from(frame.image,'base64'));
 }
 if(side==='before')fs.writeFileSync(track,JSON.stringify(poses));
 return {frames:poses.length,fps:15,gameplayMilliseconds,matchedCameraSha256:require('node:crypto').createHash('sha256').update(fs.readFileSync(track)).digest('hex')};
}
async function main(){
 const urls={before:await start(roots.before),after:await start(roots.after)};
 const ctx=await chromium.launchPersistentContext(profile,{
  executablePath:process.env.AERIE_CHROME,headless:true,viewport:touch?{width:844,height:390}:{width:1280,height:720},deviceScaleFactor:1,
  hasTouch:touch,isMobile:touch,ignoreDefaultArgs:['--disable-gpu'],args:['--enable-gpu','--ignore-gpu-blocklist','--use-gl=angle',...(process.platform==='darwin'?['--use-angle=metal']:process.platform==='win32'?['--use-angle=d3d11']:[]),'--mute-audio','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
 const errors=[];
 try{
  const home=ctx.pages()[0];await home.goto(urls.after+'/?play=1',{waitUntil:'domcontentloaded'});
  const named=args.filter(x=>!x.startsWith('--'));
  const worlds=named.length?named:await home.locator('#worldPicker option').evaluateAll(es=>es.map(e=>e.value));
  for(const region of worlds){
   const launchId=region+(alt?'-alt':'')+(touch?'-touch':'')+(failureTest?'-missing':'');
   const id=launchId+(missingWoodland?'-missing-'+missingWoodland:'');
   let pose=poseSource?JSON.parse(fs.readFileSync(path.join(poseSource,launchId+'-before.json'))).pose:null;
   if(!pose&&args.includes('--only-after')&&fs.existsSync(path.join(out,id+'-before.json')))pose=JSON.parse(fs.readFileSync(path.join(out,id+'-before.json'))).pose;
   for(const side of (failureTest||missingWoodland||args.includes('--only-after')?['after']:args.includes('--only-before')?['before']:['before','after'])){
    const hash=require('node:crypto').createHash('sha256');
    for(const file of ['game.js','landscape.js','landscape-canopy.js','forest-relief.js','flight-object-forms.js','flight-crown-meshes.js','woodland.js','forest-views.js','distant-scenery.js','stand-depth.js','scenery-relief.js','approach-botany.js','approach-canopy.js','approach-ledges.js','approach-surface.js','moosehead-crowns.js','forest.js','regional-forest.js','flight-outcrops.js','range-loader.js','atlas-worlds.js','canopy-stream.js','flight-ground.js','flight-crown-survey.js','ground-light.js','landscape-sheet.js']){
     if(fs.existsSync(path.join(roots[side],file)))hash.update(fs.readFileSync(path.join(roots[side],file)));
    }
    const page=await ctx.newPage(),record={region,side,touch,engineHash:hash.digest('hex'),errors:[],warnings:[],missing:[],landscapeRequests:[]};
    const filename=path.join(out,id+'-'+side);
    try{
     await page.addInitScript(()=>{let rng=191023;Math.random=()=>((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296);});
     page.on('pageerror',e=>record.errors.push(e.message));page.on('console',m=>{
      if(m.type()==='error'&&!m.text().includes('Failed to load resource'))record.errors.push(m.text());
      if(m.type()==='warning'&&/original land|native ground|native slope lighting|wider departure photography|wider regional photography|previous departure crown survey|original sandstone registration|previous terrain relief|previous native forest|previous tree shapes|previous rock geometry|previous exposed rock surface|regional elevation|Shader Error|uniform|WebGL/.test(m.text()))record.warnings.push(m.text());
     });
     page.on('response',r=>{const name=new URL(r.url()).pathname;if(r.status()>=400)record.missing.push([name,r.status()]);if(/^\/(distant-scenery\/|approach-(ground\/|botany.*\.webp$))/.test(name))(record.approachRequests??=[]).push([name,r.status()]);if(name.startsWith('/ground/'))(record.groundRequests??=[]).push([name,r.status()]);if(name.startsWith('/flight-objects/'))(record.objectRequests??=[]).push([name,r.status()]);if(name.startsWith('/landscape/'))record.landscapeRequests.push([name,r.status()]);});
     if(failureTest)await page.route('**/landscape/**',r=>r.fulfill({status:404,body:'QA missing optional survey'}));
     if(missingWoodland)await page.route(url=>url.pathname.endsWith('/woodland-'+missingWoodland+'.webp'),r=>r.fulfill({status:404,body:'QA missing optional tree texture'}));
     const launch=(alt?alternates:launches)[region]||'lake';
     await page.goto(urls[side]+'/?play=1#world='+region+'&launch='+launch,{waitUntil:'domcontentloaded'});
     await page.locator('#fly').waitFor();record.launch=await page.locator('#launchPoint').inputValue();
     await page.locator('#fly').click();
     await page.waitForFunction(()=>window.qaTicks>=75||window.aerieLaunchFailure,null,{timeout:220000,polling:220});
     if(await page.evaluate(()=>window.aerieLaunchFailure))throw Error('Cannot launch: '+await page.locator('#summary').innerText());
     const sample=await page.evaluate(({pose,perf})=>{
      const {world,scene,camera,renderer,eagle,dynamics}=window.landQA;
      const actual=camera.position.toArray();const model=eagle.object;
      if(pose){camera.position.fromArray(pose.eye);camera.quaternion.fromArray(pose.q);camera.fov=pose.fov;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
       model.position.fromArray(pose.bird);model.quaternion.fromArray(pose.bq);model.updateMatrixWorld(true);}
      const packet={eye:camera.position.toArray(),q:camera.quaternion.toArray(),fov:camera.fov,bird:model.position.toArray(),bq:model.quaternion.toArray()};
      const gl=renderer.getContext(),dbg=gl.getExtension('WEBGL_debug_renderer_info'),pixel=new Uint8Array(4),times=[];
      const fence=()=>gl.readPixels(1,1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      const draw=()=>renderer.render(scene,camera);
      const prior=window.aerieSkipReflection;window.aerieSkipReflection=()=>false;
      try{draw();draw();fence();if(perf)for(let i=0;i<12;i++){const t=performance.now();draw();fence();times.push(Math.round((performance.now()-t)*100)/100);}}
      finally{window.aerieSkipReflection=prior;}
      const png=renderer.domElement.toDataURL('image/png').split(',')[1];
      let standRoots=0,standBlocks=0,surveyCrowns=0,nativeRoots=0,pairedNativeMaterials=0;
      scene.traverseVisible(o=>{
        if(o.name==='Photographed forest crowns'){standBlocks++;standRoots+=o.geometry.instanceCount;surveyCrowns+=o.userData.surveyCrowns||0;}
        if(o.name==='Hardwood canopy'||o.name==='Surveyed spruce stand'){
          nativeRoots+=o.geometry.instanceCount;
          if(o.material.userData.pairedCrownReach)pairedNativeMaterials++;
        }
      });
      const objects={crownInstances:0,rockInstances:0,nearCrownFaces:0,farCrownFaces:0,rockFaces:0,visibleRocks:0,visibleCrowns:0};
      const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      const matrix=new THREE.Matrix4(),sphere=new THREE.Sphere(),pt=new THREE.Vector3();
      scene.traverseVisible(o=>{
        const g=o.geometry;if(!g?.index)return;
        if(o.name==='Photographed forest crowns'){
          const faces=g.index.count/3;objects.farCrownFaces=Math.max(faces,objects.farCrownFaces);
          (objects.farBands??={})[faces]=(objects.farBands[faces]||0)+1;
        }
        if(o.parent?.name==='Scanned rock exposures'){
          objects.rockInstances+=o.count;objects.rockFaces+=o.count*g.index.count/3;
          for(let i=0;i<o.count;i++){o.getMatrixAt(i,matrix);sphere.copy(g.boundingSphere).applyMatrix4(matrix);if(frustum.intersectsSphere(sphere))objects.visibleRocks++;}
        }
        if(o.parent?.name==='Resolved tree crowns'){
          objects.crownInstances+=g.instanceCount;objects.nearCrownFaces+=g.instanceCount*g.index.count/3;
          const root=g.attributes.stem,size=g.attributes.sizeLight;
          for(let i=0;i<g.instanceCount;i++){sphere.center.set(root.getX(i),root.getY(i)+size.getX(i)*.5,root.getZ(i));sphere.radius=Math.hypot(size.getX(i)*.5,size.getY(i));if(frustum.intersectsSphere(sphere))objects.visibleCrowns++;}
        }
      });
      const ground=scene.userData.flightGround;let refinedVisible=0,refinedDrawnFaces=0,surfaceShaders=0,mappedCrowns=0;
      scene.traverseVisible(o=>{
        if(o.material?.fragmentShader?.includes('ground=aerieRelightGround('))surfaceShaders++;
        mappedCrowns+=o.userData.measuredCrowns||0;
        if(o.geometry?.userData.surveyedGround&&frustum.intersectsObject(o)){
          refinedVisible++;refinedDrawnFaces+=o.geometry.userData.surveyedGround.faces;
        }
      });
      const registered=ground?{geometryAvailable:ground.geometryAvailable,lightWidth:ground.lightWidth,materialWidth:ground.materialWidth,photoWidth:ground.photoWidth,
        mappedCrowns,peakLocations:world.landscape?.measured?.total||0,peakSpacing:world.landscape?.measured?.spacing||0,
        near:ground.near,far:ground.far,stats:ground.stats,refinedVisible,refinedDrawnFaces,surfaceShaders,
        textureSize:[world.landscape?.texture?.image?.width,world.landscape?.texture?.image?.height]}:null;
      const approach={reach:world.landscape?.distant?.halfWidth||0,field:world.standLight?.stats||null,
        canopyInstalled:!!world.approachCanopy,instances:world.approachCanopy?.counts.instances||0,groundActive:world.approachMaterial?.approachStrength.value===1};
      return {approach,registered,objects,woodlandReach:world.landscape?.woodland?.reach,pose:packet,actual,elapsed:dynamics.state.elapsed,draws:renderer.info.render.calls,triangles:renderer.info.render.triangles,standRoots,standBlocks,surveyCrowns,nativeRoots,pairedNativeMaterials,
       terrain:world.landscape?.materials||0,crowns:world.landscape?.crowns||0,ridges:typeof scene.userData.flightRidges==='function',
       raster:renderer.getDrawingBufferSize(new THREE.Vector2()).toArray(),times,gl:gl.getError(),lost:gl.isContextLost(),
       renderer:dbg?gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),version:document.querySelector('meta[name=application-version]').content,
       png};
     },{pose,perf});
     fs.writeFileSync(filename+'.png',Buffer.from(sample.png,'base64'));delete sample.png;
     if(!pose)pose=sample.pose;
     Object.assign(record,sample);
     if(record.gl||record.lost||record.errors.length||(!failureTest&&side==='after'&&!record.terrain))throw Error(JSON.stringify({gl:record.gl,errors:record.errors.map(x=>x.slice(0,900)),terrain:record.terrain}));
     if(side==='after'&&!failureTest){
      const prefix='/landscape/'+(touch?'touch/':'');
      for(const file of [region+'.webp',region+'-forest.webp']){
       if(!record.landscapeRequests.some(([name,status])=>name===prefix+file&&status===200))throw Error('Missing in-flight asset: '+prefix+file);
      }
     }
     if(missingWoodland){
      const absent=record.missing.filter(([name,status])=>name.endsWith('/woodland-'+missingWoodland+'.webp')&&status===404);
      if(absent.length!==1||record.missing.length!==1||record.woodlandReach||record.standRoots||record.pairedNativeMaterials||
        !(record.nativeRoots>0&&record.crowns>0&&record.objects.rockInstances>0)||!record.warnings.some(w=>w.includes('previous native forest')))
        throw Error('Missing woodland texture did not keep the previous forest and the scanned rocks');
     }
     if(side==='after'&&!failureTest&&!missingWoodland){
      const prefix='/flight-objects/'+(touch?'touch/':'');
      for(const channel of ['colour','normals'])if(!record.objectRequests?.some(([name,code])=>name===prefix+'woodland-'+channel+'.webp'&&code===200))throw Error('Missing woodland '+channel);
      if(!record.woodlandReach||record.warnings.some(w=>/previous native forest|previous rock geometry/.test(w)))throw Error('The woodland or rocks fell back');
      for(const file of landscapeReviewAssets(region,touch)){
        if(!record.approachRequests?.some(([name,code])=>name==='/'+file&&code===200))throw Error('Missing landscape asset '+file);
      }
      if(!record.approach.canopyInstalled||!record.approach.groundActive||record.approach.reach<=0||!record.approach.field?.updates||!record.approach.field.cells)
        throw Error('The distant survey, approach canopy or local light field did not reach the rendered scene');
     }
     if(side==='after'&&!failureTest){
      const prefix='/ground/'+(touch?'touch/':'');
      for(const f of [prefix+region+'-height.png',prefix+region+'-light.webp',prefix+'ground-materials.webp','/ground/windows.json'])
        if(!record.groundRequests?.some(([name,status])=>name===f&&status===200))throw Error('Missing ground survey '+f);
      if(!record.registered?.geometryAvailable||!record.registered.lightWidth||!record.registered.materialWidth||!record.registered.surfaceShaders)throw Error('Terrain detail did not reach the flight');
      if(region!=='lofoten'&&(record.registered.photoWidth!==(touch?1024:2048)))throw Error('High-resolution departure photograph is missing');
      if(region!=='canyon'&&(!record.registered.peakSpacing||!record.groundRequests?.some(([p,s])=>p.endsWith('-crowns.png')&&s===200)))throw Error('Local crown heights unavailable');
     }
     if(args.includes('--kineo-field')&&region==='moosehead'){
       const samples=await page.evaluate(()=>{
         const {camera,renderer,scene,eagle,world}=window.landQA,T=THREE;
         const yaw=-.153239734155,pitch=.154812004852,f=715.490878124;
         const saved={position:camera.position.clone(),rotation:camera.quaternion.clone(),fov:camera.fov,aspect:camera.aspect,size:renderer.getSize(new T.Vector2()),bird:eagle.object.visible,reflection:window.aerieSkipReflection};
         const draw=()=>{renderer.render(scene,camera);return renderer.domElement.toDataURL('image/png').split(',')[1];};
         try{
           window.aerieSkipReflection=()=>false;eagle.object.visible=false;
           renderer.setSize(960,720,false);camera.aspect=4/3;camera.fov=2*Math.atan(240/f)*180/Math.PI;
           camera.position.set(-124.37132,315.23,911.90602);
           camera.lookAt(camera.position.clone().add(new T.Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch))));
           camera.rotateZ(.0198198318765);camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
           world.landscape.update(camera.position,camera);
           return draw();
         } finally{
           window.aerieSkipReflection=saved.reflection;eagle.object.visible=saved.bird;
           camera.position.copy(saved.position);camera.quaternion.copy(saved.rotation);camera.aspect=saved.aspect;camera.fov=saved.fov;
           renderer.setSize(saved.size.x,saved.size.y,false);camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
           world.landscape.update(camera.position,camera);
         }
       });
       fs.writeFileSync(filename+'-field-camera.png',Buffer.from(samples,'base64'));
     }
     if(args.includes('--inspect'))record.inspection=await require('./inspect_flight_objects.cjs')(page,out,id,side);
     if(args.some(item=>item.startsWith('--export-terrain=')))record.groundSurvey=await require('./export_flight_terrain.cjs')(page,required('export-terrain'),region);
     if(film)record.movie=await captureFilm(page,id,side);
     if(args.some(item=>item.startsWith('--woodland=')))record.woodlandMotion=await require('./check_woodland_transitions.cjs')(page,required('woodland'),id,side,args.includes('--long-trees'),args.includes('--near-stand'),args.includes('--full-forest'));
     console.log('FLEW',id,side,record.version,record.terrain,record.crowns,record.ridges,record.times.join(','));
    }catch(e){record.failure=e.message;errors.push(id+' '+side);console.error('FLIGHT ERROR',id,side,e.message.slice(0,2400));}
    finally{fs.writeFileSync(filename+'.json',JSON.stringify(record,null,2));await page.close();}
   }
  }
 }finally{await ctx.close();for(const s of servers)await new Promise(r=>s.close(r));}
 if(errors.length)throw Error(errors.join('; '));
}
main().catch(e=>{console.error(e);process.exitCode=1;for(const s of servers)s.close();});
