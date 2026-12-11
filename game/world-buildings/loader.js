// Load only the architecture used by the selected range.
(() => {
  const eastern=new Set(['surry','dixville','moosehead','winnipesaukee']);
  const western=new Set(['swiss','crater','acadia','lofoten','labrador','yellowstone','yosemite']);
  const featured=new Set(['swiss','crater','acadia','labrador','dixville','moosehead','surry']);
  const settlements=new Set(['acadia','crater','yosemite','swiss','moosehead','dixville','surry']);
  const visitor=new Set(['alaska','canyon']);
  const root='world-buildings/';
  const modules=new Map();
  function script(name) {
    if (!modules.has(name)) {
      modules.set(name,new Promise((resolve,reject)=>{
        const node=document.createElement('script');
        node.src=window.aerieAssetURL?.(root+name)||root+name;
        node.onload=resolve;
        node.onerror=()=>{modules.delete(name);reject(new Error('Building scenery unavailable: '+name));};
        document.head.appendChild(node);
      }));
    }
    return modules.get(name);
  }
  window.prepareWorldBuildings=async region=>{
    const names=[];
    if(region==='winnipesaukee') names.push('eastern/shoreline.js','eastern/wolfeboro.js');
    if(settlements.has(region)) names.push('districts.js');
    if(eastern.has(region)) names.push('eastern/eastern.js');
    if(western.has(region)) names.push('western/western.js');
    if(featured.has(region)) names.push('architecture/architecture.js');
    if(visitor.has(region)) names.push('visitor-sites-data.js','visitor-sites.js');
    if(region==='labrador')names.push('architecture/south-camp-light.js');
    if(region==='canyon')names.push('canyon-entrance.js');
    if(region==='surry') names.push('keene-relations/keene.js');
    if(region==='acadia') names.push('acadia-hotel/hotel.js');
    if(region==='alaska') names.push('mendenhall.js','skaters/skaters.js');
    if(region==='yellowstone') names.push('inn.js');
    if(region==='yosemite') names.push('chapel.js','ahwahnee/hotel.js');
    if(region==='lofoten') names.push('hamnoy/survey.js','hamnoy/settlement.js','hamnoy/rorbuer.js');
    if(region==='winnipesaukee') names.push('lucknow/buildings.js','eastern/weirs-pier.js');
    await Promise.all(names.map(script));
    if(settlements.has(region)) await window.prepareParkSettlements(region);
    if(region==='winnipesaukee') await window.prepareLucknowBuildings();
  };
  window.installWorldBuildings=async (T,scene,world,renderer)=>{
    const region=world.region, parts={};
    const original=new Map();
    scene.traverse(o=>{if(o.isMesh)original.set(o,[o.material,o.geometry]);});
    if(settlements.has(region)) parts.settlements=await window.installParkSettlements(T,scene,world);
    if(visitor.has(region)) parts.visitor=await window.installVisitorBuildings(T,scene,world);
    if(region==='surry') parts.keeneRelations=await window.installKeeneRelations(T,scene,world,renderer,root+'keene-relations/');
    if(region==='acadia') parts.acadiaHotel=await window.installAcadiaHotel(T,scene,world,renderer,root+'acadia-hotel/');
    if(region==='alaska') parts.skaters=await window.installSkatersCabin(T,scene,world,renderer,root+'skaters/');
    if(western.has(region)) parts.western=await window.installWesternBuildings(T,scene,world,renderer,root+'western/');
    if(eastern.has(region)) {
      window.easternBuildingAssetBase=root+'eastern/assets/';
      parts.eastern=await window.installEasternBuildings(T,scene,world,renderer);
    }
    if(featured.has(region)) parts.architecture=await window.installWorldArchitecture(T,scene,world,renderer,root+'architecture/');
    if(region==='yosemite') parts.chapel=window.installChapel(T,world,scene);
    if(region==='yellowstone' && scene.getObjectByName('Old Faithful Inn · steep timber roof') ) {
      parts.inn=window.installOldFaithfulInn(T,scene,world,await window.prepareOldFaithfulInn());
      parts.inn?.setEnabled(true);
    }
    const places={
      surry:[['Keene airport hangars',3010,8306],['Keene Middle School',-1094,2135],['Keene Church of the Nazarene',-1613,2688],['The Keene Inn',804,4425]],
      moosehead:[['Greenville waterfront',11006,25905]],
      dixville:[['Balsams ski base lodge',-1709,593]],
      alaska:[['Mendenhall Glacier Visitor Center',35,1756],['Civilian Conservation Corps shelter',287,2131],['Skaters Cabin',-2666.98,2071.45]],
      canyon:[['Horseshoe Bend fee plaza',706,165],['Horseshoe Bend trailhead',699,277],['Trail shade pavilion',287,3]],
      lofoten:[['Western Reine fishing quay',1487,4396]],
      acadia:[['Bar Harbor waterfront',-1490,-7828],['The Acadia Hotel',-1374.1,-7408.1],["St. Saviour's Episcopal Church",-1484.5,-7420]],
      crater:[['Crater Lake Lodge',-1343,4030],['Steel Visitor Center',-782,5444]],
      yosemite:[['Yosemite Valley Chapel',2967,-807],['Curry Village',4705,-365],['The Ahwahnee',4510,-1338],['Yosemite Museum',3311,-1639]],
      swiss:[['Oeschinen mountain station',-2168,-116],['Underbärgli',609,-570]]
    };
    for(const [name,x,z] of places[region]||[]){
      if(!world.landmarks.some(v=>v.name===name))world.landmarks.push({name,x,z,discoveryRadius:100,approach:[x+85,z-115,x,z,38,0,14]});
    }
    await Promise.all(Object.values(parts).map(p=>p?.ready));
    // Remember the geometry installed by each regional builder, including
    // extensions to existing groups. Reuse those meshes for local shadows.
    scene.traverse(o=>{
      if(!o.isMesh||o.isSkinnedMesh)return;
      const prior=original.get(o);
      // Several regions retain the native mesh and fit the photographed
      // facade or surveyed roof by swapping a material or the geometry.
      if(!prior||o.material!==prior[0]||o.geometry!==prior[1])o.userData.builtScenery=true;
    });
    const ticking=Object.values(parts).filter(p=>p?.update);
    const obstacles=Object.values(parts).filter(p=>p?.clearance);
    return {parts,update(pos){for(const part of ticking)part.update(pos.x,pos.z);},
      clearance(x,z){let y=-Infinity;for(const part of obstacles)y=Math.max(y,part.clearance(x,z));return y;}};
  };
})();
