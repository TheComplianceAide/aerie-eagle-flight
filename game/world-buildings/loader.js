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
  // Local landscaping, interpreted from the paths and open ground in each
  // survey. These are decorative plantings and rails, not surveyed features.
  // Each run follows x,z pairs, in metres. Keep the fronts of the buildings open.
  function courtEdges(T,scene,world,parts){
    const lines=({
      yellowstone:[
        ['rail',-524,8,-533,12,-543,12],['pine',-524,10,-534,14,-544,14],
        ['pine',-620,22,-631,12,-637,1],['dry',-566,-7,-573,-14]],
      moosehead:[
        ['picket',-464,1731,-472,1731,-484,1723],['hedge',-464,1733,-473,1733,-485,1725],
        ['picket',-501,1708,-501,1702,-496,1691],['hedge',-502,1708,-502,1702,-497,1691],
        ['fern',-473,1710,-481,1716]],
      swiss:[
        ['rail',-874,438,-874,428,-870,417,-870,406],['meadow',-872,438,-872,428,-868,417,-868,406],
        ['meadow',-846,429,-849,422,-853,416,-857,413],['meadow',-836,420,-840,411,-847,404],
        ['rail',-839,390,-821,379,-809,376],['pine',-838,391,-822,381,-810,378]],
      surry:[['hedge',1964,4566,1981,4566],['hedge',1996,4566,2006,4566],['hedge',1999,4542,2012,4541]],
      canyon:[['desert',698,130,718,143,726,151,739,163],['desert',715,107,726,113],['desert',688,155,703,140,717,135,729,148]],
      labrador:[['fern',-22,1741,-17,1747],['pine',-26,1770,-31,1767,-35,1763],
        ['fern',-20,1790,-34,1770,-40,1765]],
      alaska:[['fern',23,1715,35,1717,42,1721],['pine',46,1729,57,1735],
        ['fern',6,1778,-1,1782,-10,1772,-9,1760],['heath',-5,1756,-1,1758,4,1761],
        ['fern',3,1740,10,1742,14,1740],['heath',3,1737,-5,1731,-8,1738]],
      crater:[['rail',-1381,3973,-1380,3986],['pine',-1383,3973,-1382,3984],['fern',-1388,3983,-1395,3978,-1404,3973],
        ['pine',-1406,4014,-1414,4008,-1420,4004],['fern',-1422,4040,-1430,4027]],
      yosemite:[['fern',4461,-1335,4449,-1357],['pine',4574,-1370,4593,-1339]],
      dixville:[['maple',-225,-479,-243,-467,-270,-448]],
      acadia:[['hedge',-1342,-7450,-1355,-7444,-1366,-7439]],
      winnipesaukee:[['hedge',-12506,-3500,-12503,-3506,-12497,-3513]],
      lofoten:[['heath',3000,3589,3008,3575,3019,3563,3023,3556],
        ['heath',3029,3512,3036,3508,3050,3503,3061,3504,3073,3508]]
    })[world.region];
    if(!lines||!world.habitat)return;
    const group=new T.Group(),wood=[],barriers=[],beds=[];
    group.name='Lodge grounds and pasture boundaries';
    // At Mendenhall the regional terrain is below a separate measured
    // granite shelf. Use the same surface as the building foundations.
    const floor=parts.visitor?.groundLevel||world.elevation||world.height;
    const structures=Object.values(parts).filter(p=>p?.clearance);
    function grade(x,z){
      const y=floor(x,z);
      if(!Number.isFinite(y)||world.habitat.wet(x,z,y))return null;
      if(structures.some(s=>s.clearance(x,z)>y+.22))return null;
      return y;
    }
    const axis=new T.Vector3(1,0,0);
    function beam(a,b,h,d,tint){
      const diff=b.clone().sub(a);
      const m=new T.Matrix4().compose(a.clone().lerp(b,.5),
        new T.Quaternion().setFromUnitVectors(axis,diff.clone().normalize()),
        new T.Vector3(diff.length()+.035,h,d));
      wood.push([m,tint]);
    }
    for(const [style,...points] of lines){
      const picket=style==='picket',fence=style==='rail'||picket;
      let last=null;
      for(let j=2;j<points.length;j+=2){
        const x=points[j-2],z=points[j-1],dx=points[j]-x,dz=points[j+1]-z;
        const count=Math.ceil(Math.hypot(dx,dz)/(fence?2.7:1.42));
        for(let k=j===2?0:1;k<=count;k++){
          const u=x+dx*k/count,v=z+dz*k/count,y=grade(u,v);
          if(y===null){last=null;continue;}
          if(!fence){beds.push([style,u,v]);continue;}
          const tone=picket?0xd6cdb4:0x907050;
          const point=new T.Vector3(u,y,v),raise=(p,h)=>new T.Vector3(p.x,p.y+h,p.z);
          beam(raise(point,-.24),raise(point,1.18),.165,.165,tone);
          barriers.push({a:point,b:point,height:1.20});
          if(last&&Math.abs(last.y-y)<1.4){
            for(const h of [.38,.92])beam(raise(last,h),raise(point,h),.15,.10,picket?0xbab59d:0x816048);
            barriers.push({a:last,b:point,height:picket?1.15:1.02});
            if(picket){
              for(let l=1;l<11;l++){
                const stick=last.clone().lerp(point,l/11);
                beam(raise(stick,.13),raise(stick,1.12),.11,.11,tone);
              }
            }
          }
          last=point;
        }
      }
    }
    if(wood.length){
      const mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.94}),wood.length);
      mesh.name='Pasture rails and painted pickets';
      wood.forEach(([m,tint],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,new T.Color(tint).multiplyScalar(.87+.21*Math.sin(i*17)));});
      mesh.computeBoundingSphere();group.add(mesh);scene.add(group);
    }
    const bounds=new T.Box3();
    for(const {a} of barriers)bounds.expandByPoint(a);
    bounds.expandByScalar(.18);
    function clearance(x,z){
      if(!barriers.length||x<bounds.min.x||z<bounds.min.z||x>bounds.max.x||z>bounds.max.z)return -Infinity;
      let top=-Infinity;
      for(const {a,b,height} of barriers){
        const dx=b.x-a.x,dz=b.z-a.z;
        const r=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1)));
        if((x-a.x-r*dx)**2+(z-a.z-r*dz)**2<.145**2)top=Math.max(top,a.y+r*(b.y-a.y)+height);
      }
      return top;
    }
    return {beds,clearance,group,floor};
  }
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
    parts.grounds=courtEdges(T,scene,world,parts);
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
