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
  // Interpretive roof metalwork. Derive each run from the installed mesh,
  // including the site's rotation and grade. The windows limit mixed-material
  // meshes to the neighbourhoods where the upper surfaces were checked.
  function roofDetails(T,scene,region){
    const site=({
      surry:[1980,4553,/surry · membrane$|^Keene (roofing|shingle)$/],
      acadia:[-1374,-7408,/^Bar Harbor waterfront · (roof|siteShakes)$/],
      moosehead:[-500,1724,/^Lakeside roof(Shingle|Metal)?$/],
      dixville:[-204,-507,/^Dixville · (slate|clay) roof$/],
      winnipesaukee:[-12458,-3518,/^(Lakeside|Weirs historic pier ·) roof(Shingle)?$/],
      lofoten:[3023,3526,/^Western building detail$/],
      yellowstone:[-572,22,/^Old Faithful · cedar shingle roof$/],
      crater:[-1343,4030,/^Rim Village · shake$/],
      swiss:[-855,398,/^Oeschinensee · measured hotel roofs/],
      labrador:[-28,1752,/^Cabin roof$/],
      yosemite:[4509,-1338,/^(The )?Ahwahnee · roof$/],
      canyon:[706,166,/^Horseshoe Bend trail buildings · (darkMetal|roof|redRoof)$/],
      alaska:[15,1752,/^Visitor center roof · Juneau laser survey$/]
    })[region];
    if(!site)return;
    const [x0,z0,pattern]=site;
    const scan=region==='alaska';
    const edges=new Map(),planes=[],positions=[],colors=[],indices=[];
    const stats={eaves:0,ridges:0,returns:0,vents:0,guards:0,brackets:0,members:0};
    const key=v=>[v.x,v.y,v.z].map(x=>Math.round(x*100)).join(',');
    scene.updateMatrixWorld(true);
    scene.traverseVisible(o=>{
      if(!o.isMesh||o.isInstancedMesh||!pattern.test(o.name)||o.material?.transparent)return;
      const g=o.geometry,attr=g?.attributes?.position,ix=g?.index;
      if(!attr)return;
      const count=ix?ix.count:attr.count;
      const a=new T.Vector3(),b=a.clone(),c=a.clone(),n=a.clone(),v=a.clone();
      const read=(p,j)=>p.fromBufferAttribute(attr,ix?ix.getX(j):j).applyMatrix4(o.matrixWorld);
      for(let j=0;j+2<count;j+=3){
        read(a,j);
        if(Math.abs(a.x-x0)>125||Math.abs(a.z-z0)>125)continue;
        read(b,j+1);read(c,j+2);
        n.subVectors(b,a).cross(v.subVectors(c,a));
        const area=n.length()/2;
        if(!(area>(scan ? .00001 : .12)&&area<1800&&Math.abs(n.y)>area*(scan ? .005 : .88)))continue;
        const pitch=Math.hypot(n.x,n.z)/Math.abs(n.y);
        if((region==='lofoten'||region==='swiss')&&pitch<.14)continue;
        const face=[a.clone(),b.clone(),c.clone()];
        // Streamed receiver meshes may unload as the eagle flies away.
        // Fit only to persistent buildings and leave photographed equipment
        // and the existing Rockwood rafter and gutter model in place.
        if(area>15&&!o.name.endsWith('membrane'))planes.push({face,area,pitch});
        if(region==='moosehead'&&o.name==='Lakeside roof'&&Math.hypot(a.x-x0,a.z-z0)<110)continue;
        const ids=face.map(key);
        for(let i=0;i<3;i++){
          const k=(i+1)%3,id=[ids[i],ids[k]].sort().join('|');
          const entry=edges.get(id);
          if(entry){
            entry.adjacent++;
            entry.opposite=face[(k+1)%3];
            continue;
          }
          edges.set(id,{a:face[i],b:face[k],c:face[(k+1)%3],pitch,area,adjacent:0});
        }
      }
    });
    // Use the same oriented footprint and interpolated top for lighting,
    // drawing and flight clearance. A sloping bargeboard is never a flat wall.
    const bins=new Map(),cell=(x,z)=>x*65536+z;
    const tint=new T.Color();
    function beam(a,b,width,bottom,top,colour){
      const len=Math.hypot(b.x-a.x,b.z-a.z);
      if(len<.01)return;
      const dx=(b.x-a.x)/len,dz=(b.z-a.z)/len,r=width/2;
      const run={a,b,len,dx,dz,r,top};
      stats.members++;
      for(let x=Math.floor((Math.min(a.x,b.x)-r)/8);x<=Math.floor((Math.max(a.x,b.x)+r)/8);x++)
        for(let z=Math.floor((Math.min(a.z,b.z)-r)/8);z<=Math.floor((Math.max(a.z,b.z)+r)/8);z++){
          const k=cell(x,z);
          if(!bins.has(k))bins.set(k,[]);
          bins.get(k).push(run);
        }
      // Local X follows the run, local Z points across it. Duplicate the
      // four corners per side to retain the break in the surface normals.
      const pts=[];
      for(const h of [bottom,top])for(const s of [-r,r])for(const p of [a,b])
        pts.push([p.x-dz*s,p.y+h,p.z+dx*s]);
      tint.setHex(colour);
      for(const side of [[0,1,3,2],[4,6,7,5],[0,4,5,1],[2,3,7,6],[0,2,6,4],[1,5,7,3]]){
        const first=positions.length/3;
        for(const v of side){positions.push(...pts[v]);colors.push(tint.r,tint.g,tint.b);}
        indices.push(first,first+1,first+2,first,first+2,first+3);
      }
    }
    const alpine=['crater','swiss','yellowstone'].includes(region);
    const light=['lofoten','acadia','moosehead','labrador'].includes(region);
    const trim=light?0xd1c7ae:alpine?0x704c34:0x857a69;
    const zinc=light?0x9aa3a5:alpine?0x786859:0x7e8586;
    const offset=(a,dx,dz,s,t)=>new T.Vector3(a.x+s*dx-t*dz,a.y,a.z+s*dz+t*dx);
    const candidates=[...edges.values()].sort((a,b)=>b.area-a.area);
    for(const {a,b,c,pitch,area,adjacent,opposite} of candidates){
      const len=Math.hypot(b.x-a.x,b.z-a.z);
      if(scan){
        if(!adjacent&&len>.12&&Math.abs(a.y-b.y)<.6*len){
          beam(a,b,.28,-.075,.17,0x5b5249);
          beam(a,b,.39,.16,.24,0xbcb4a2);
          stats.eaves++;
        }
        continue;
      }
      if(area<1.1||len<3.4||len>62||stats.members>1450)continue;
      const dx=(b.x-a.x)/len,dz=(b.z-a.z)/len;
      const cross=dx*(c.z-a.z)-dz*(c.x-a.x);
      const rim=region==='crater'&&Math.abs(cross)<.57;
      if(Math.abs(cross)<(rim ? .37 : 1.25))continue;
      const slope=Math.abs(a.y-b.y)/len;
      const apron=adjacent&&region==='crater'&&slope<.007&&pitch>.18&&area>28&&
         c.y>a.y+.75&&opposite.y<a.y-.2;
        // A separate shallow apron extends the lower edge at Rim Village.
        // The main plane still carries the rail, inside the apron.
      if(adjacent&&!apron){
        // Only a level crest shared by two pitches gets a ridge cap.
        if(slope<.007&&pitch>.15&&Math.min(a.y,b.y)-Math.max(c.y,opposite.y)>.52){
          beam(a,b,.32,-.14,.065,zinc);
          beam(a,b,.12,.06,.128,0xaca597);
          stats.ridges++;
        }
        continue;
      }
      if(slope>.1){
        if(slope>1.35||pitch<.16||slope<pitch*.91)continue;
        beam(a,b,.14,-.245,.038,trim);
        beam(a,b,.21,.034,.086,zinc);
        stats.returns++;
        continue;
      }
      if(slope>.05||c.y<Math.min(a.y,b.y)-.38)continue;
      const side=-Math.sign(cross),at=(p,t)=>offset(p,dx,dz,0,t*side);
      const flat=pitch<.085;
      if(flat&&region==='surry'){
        beam(a,b,.305,-.14,.37,0x795e50);
        beam(a,b,.415,.36,.45,0xa59e8c);
      }else if(!apron){
        // Project the soffit out over the wall. Leave
        // the apron of a dormer unobstructed on the higher pitches.
        const over=flat ? .18 : rim ? .11 : alpine ? .43 : .33;
        const edge=(p,t)=>at(p,t).setY(p.y-t*Math.min(.45,pitch));
        beam(edge(a,over*.5),edge(b,over*.5),over+.06,-.165,.012,alpine?0x533f2b:0x5a5651);
        beam(edge(a,over),edge(b,over),.145,-.315,.043,trim);
        beam(edge(a,over+.14),edge(b,over+.14),.17,-.15,.018,0x404348);
        beam(edge(a,over+.213),edge(b,over+.213),.055,-.135,.054,zinc);
        if(!flat&&area>10&&len<50&&stats.brackets<320){
          const count=Math.ceil(len/(alpine?1.23:1.6));
          for(let j=0;j<count;j++){
            const p=a.clone().lerp(b,(j+.5)/count);
            beam(at(p,-.14),edge(p,over+.07),.135,-.39,-.20,alpine?0x573827:0x766854);
            const end=edge(p,over);end.y-=.33;
            beam(at(p,-.08).setY(p.y-.84),end,
              .119,-.08,.08,alpine?0x805f45:0x9a8e76);
            stats.brackets++;
          }
        }
      }
      if(!adjacent)stats.eaves++;
      // Snow stops sit on the pitch, tied down by dark steel shoes.
      // Leave the ends of hips open and keep away from the dormers.
      if(alpine&&pitch>.18&&pitch<1.32&&len>7&&area>20&&slope<.005){
        const along=(c.x-a.x)*dx+(c.z-a.z)*dz;
        const t=.78/Math.abs(cross);
        const start=Math.max(.48,along*t+.12),end=Math.min(len-.48,len+(along-len)*t-.12);
        if(end-start<3)continue;
        const seat=s=>offset(a,dx,dz,s,-.78*side).setY(a.y+(c.y-a.y)*t+(b.y-a.y)*(s-along*t)/len);
        beam(seat(start),seat(end),.105,.14,.25,0x574537);
        const count=Math.ceil((end-start)/1.65);
        for(let j=0;j<=count;j++){
          const p=seat(start+(end-start)*j/count);
          beam(p,at(p,.13),.094,-.13,.19,zinc);
        }
        stats.guards++;
      }
    }
    // Set ventilators inside broad roof faces only. The triangle's incenter
    // keeps the flashing clear of every edge, including diagonal hips.
    const stacks=[];
    if(['surry','moosehead','dixville','lofoten','acadia','winnipesaukee'].includes(region)){
      for(const {face:[a,b,c],area,pitch} of planes.sort((a,b)=>b.area-a.area)){
        if(stacks.length>=28||pitch>.78||area<17)continue;
        const broad=pitch<.11;
        if(broad&&area<60)continue;
        const span=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
        const ab=span(a,b),bc=span(b,c),ca=span(c,a),perimeter=ab+bc+ca;
        if(2*area/Math.hypot(1,pitch)/perimeter<(broad?1.5:.68))continue;
        const p=a.clone().multiplyScalar(bc).addScaledVector(b,ca).addScaledVector(c,ab).divideScalar(perimeter);
        if(stacks.some(q=>span(p,q)<(broad?20:13)))continue;
        const [l,r]=[[a,b],[b,c],[c,a]].sort(([a,b],[c,d])=>
          Math.abs(a.y-b.y)/span(a,b)-Math.abs(c.y-d.y)/span(c,d))[0];
        const dx=(r.x-l.x)/span(l,r),dz=(r.z-l.z)/span(l,r);
        const box=(w,d,lo,hi,col,s=0,t=0)=>beam(offset(p,dx,dz,s-w/2,t),offset(p,dx,dz,s+w/2,t),d,lo,hi,col);
        if(broad){
          box(2.12,1.54,-.21,.24,0x474742);
          box(1.96,1.39,.23,.97,0x767c79);
          for(const t of [-.70,.70]){
            box(1.17,.042,.35,.86,0x282d31,-.26,t);
            for(let i=0;i<4;i++)box(1.17,.098,.36+.13*i,.405+.13*i,0x98a198,-.26,t);
          }
          box(2.09,1.52,.955,1.04,0xadb1aa);
        }else{
          const h=.99+.49*Math.abs(Math.sin(p.x+p.z));
          box(.80,.66,-.45,h,region==='lofoten'?0x6d6159:0x884e37);
          box(.93,.78,h-.21,h-.10,0x623c2e);
          box(1.00,.84,h,h+.115,0xb0a894);
          for(const side of [-1,1]){
            box(.264,.29,h+.11,h+.38,0x59443a,side*.19);
            box(.186,.21,h+.375,h+.391,0x272624,side*.19);
          }
        }
        stats.vents++;stacks.push(p);
      }
    }
    if(stats.members){
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      geo.setIndex(indices);geo.computeVertexNormals();geo.computeBoundingSphere();
      const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.76}));
      mesh.name='Fitted eaves and flashing · '+region;
      mesh.userData.structureCaster=true;
      scene.add(mesh);
    }
    function clearance(x,z){
      const bin=bins.get(cell(Math.floor(x/8),Math.floor(z/8)));
      let y=-Infinity;
      if(bin)for(const {a,b,dx,dz,len,r,top} of bin){
        const along=(x-a.x)*dx+(z-a.z)*dz;
        if(along>=0&&along<=len&&Math.abs((z-a.z)*dx-(x-a.x)*dz)<=r)
          y=Math.max(y,a.y+(b.y-a.y)*along/len+top);
      }
      return y;
    }
    return {stats,clearance};
  }
  window.installWorldBuildings=async (T,scene,world,renderer)=>{
    const region=world.region, parts={};
    // Before the weather and light passes visit the scene.
    for(const seal of scene.userData.buildingFittings?.seals||[])seal();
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
    parts.rooflines=roofDetails(T,scene,region);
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
