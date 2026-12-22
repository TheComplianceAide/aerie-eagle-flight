// Branches are solid wood. Leaf and needle sprays bend across two planes, so a
// banking camera sees into a crown and the individual clusters occlude each other.
window.makeApproachSpecimen=function(T,form,variant,autumn,contactNeedles=false,altonBlades=false){
  const rolls=[],positions=[],uvs=[],normals=[],surface=[],indices=[];
  const alton=altonBlades?{tips:[[],[],[]],wood:[],fans:[],profiles:null}:null;
  const packing=altonBlades?{q:new T.Quaternion(),m:new T.Matrix4()}:null;
  function altonTwig(a,b,r0,r1,shade){
    const z=b.clone().sub(a),len=z.length();z.normalize();
    const x=new T.Vector3(0,1,0).cross(z).normalize(),y=z.clone().cross(x).normalize();
    const q=packing.q.setFromRotationMatrix(packing.m.makeBasis(x,y,z));
    alton.wood.push(a.x,a.y,a.z,q.x,q.y,q.z,q.w,len,r0,r1,shade);
  }
  let seed=(variant+11)*5171+form.charCodeAt(0)*67;
  const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const vec=(x,y,z)=>new T.Vector3(x,y,z);
  const tau=Math.PI*2;
  function vertex(p,n,u,v,tile,shade,flex,dy=0,dx=0,dz=0){
    rolls.push(dx,dy,dz);
    const i=positions.length/3;positions.push(p.x,p.y,p.z);normals.push(n.x,n.y,n.z);
    uvs.push(u,v);surface.push(tile,shade,flex);return i;
  }
  function limb(a,b,r0,r1,shade,sides=5,barkTile=12){
    const axis=b.clone().sub(a).normalize(),right=vec(0,1,0).cross(axis);
    if(right.lengthSq()<.00001)right.set(1,0,0);else right.normalize();
    const up=axis.clone().cross(right).normalize(),start=positions.length/3;
    for(let j=0;j<2;j++)for(let k=0;k<=sides;k++){
      const angle=k*tau/sides,n=right.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up,Math.sin(angle));
      vertex((j?b:a).clone().addScaledVector(n,j?r1:r0),n,k/sides,j,barkTile,shade,.005);
    }
    for(let k=0;k<sides;k++){const q=start+k;indices.push(q,q+sides+1,q+1,q+1,q+sides+1,q+sides+2);}
  }
  const woody=form==='fir'||form==='pine'||form==='broad'||form==='shrub';
  function spray(base,tip,side,width,camber,tile,shade,bend){
    const along=tip.clone().sub(base),across=side.clone().normalize();
    const normal=along.clone().cross(across).normalize();
    if(normal.y<0)normal.multiplyScalar(-1);
    if(altonBlades&&tile>=2&&tile<=4){
      // Variations from the accompanying editable Blender leaf unit file.
      // These metre-space units are authored for the registered Alton tree,
      // then folded back into this existing specimen's scaled coordinates.
      const profiles=[{"pos":[[0.0,0.0,0.0],[0.016635,0.01743,0.000135],[0.024389,0.03984,-0.002936],[0.01482,0.06059,0.000977],[0.00169,0.083,0.0],[-0.01302,0.06059,-0.002319],[-0.023611,0.03984,-0.001787],[-0.016485,0.01743,-0.004119],[0.000284,0.0415,0.007719]],"norm":[[0.126599,0.180554,-0.975383],[-0.263992,0.122142,-0.95676],[-0.40422,0.001341,-0.914661],[-0.291368,-0.113594,-0.949843],[0.110727,-0.185362,-0.976412],[0.399701,-0.192657,-0.896171],[0.368195,0.022705,-0.929471],[0.382053,0.179659,-0.906509],[0.03358,-0.008457,-0.9994]],"uv":[[0.5,1.0],[0.845,0.79],[1.0,0.52],[0.79,0.27],[0.5,0.0],[0.21,0.27],[0.0,0.52],[0.155,0.79],[0.5,0.5]],"tri":[8,1,0,8,2,1,8,3,2,8,4,3,8,5,4,8,6,5,8,7,6,8,0,7]},{"pos":[[0.0,0.0,0.0],[0.019588,0.02226,-0.003944],[0.028096,0.05088,-0.005839],[0.015594,0.07738,-0.000555],[-0.001756,0.106,0.0],[-0.017466,0.07738,0.000538],[-0.028904,0.05088,-0.00054],[-0.019742,0.02226,-0.00281],[-0.000295,0.053,0.009858]],"norm":[[-0.029246,0.182628,-0.982747],[-0.410848,0.138831,-0.901072],[-0.482386,0.023556,-0.875642],[-0.387997,-0.136443,-0.911505],[-0.028574,-0.18355,-0.982595],[0.29982,-0.149047,-0.942281],[0.33796,0.049118,-0.939878],[0.327385,0.17549,-0.928452],[-0.058852,0.009376,-0.998223]],"uv":[[0.5,1.0],[0.845,0.79],[1.0,0.52],[0.79,0.27],[0.5,0.0],[0.21,0.27],[0.0,0.52],[0.155,0.79],[0.5,0.5]],"tri":[8,1,0,8,2,1,8,3,2,8,4,3,8,5,4,8,6,5,8,7,6,8,0,7]},{"pos":[[0.0,0.0,0.0],[0.014948,0.01533,-0.001321],[0.022088,0.03504,0.001021],[0.013831,0.05329,0.000767],[0.002554,0.073,0.0],[-0.011109,0.05329,-0.000935],[-0.020912,0.03504,-0.005382],[-0.014722,0.01533,-0.003177],[0.00043,0.0365,0.006789]],"norm":[[0.063261,0.181778,-0.981303],[-0.257702,0.18646,-0.948062],[-0.253883,0.050095,-0.965937],[-0.23848,-0.153563,-0.95893],[0.058758,-0.185853,-0.980819],[0.40313,-0.139069,-0.904514],[0.494939,0.008662,-0.868885],[0.417205,0.125151,-0.900154],[0.101215,0.004827,-0.994853]],"uv":[[0.5,1.0],[0.845,0.79],[1.0,0.52],[0.79,0.27],[0.5,0.0],[0.21,0.27],[0.0,0.52],[0.155,0.79],[0.5,0.5]],"tri":[8,1,0,8,2,1,8,3,2,8,4,3,8,5,4,8,6,5,8,7,6,8,0,7]}];
      alton.profiles=profiles;
      const offsets=alton.tips.map(a=>a.length/10),woodOffset=alton.wood.length/11;
      const ratio=vec(4.876504421234131,14.,4.876504421234131);
      const lift=vec(.0,1.,.0),aa=along.clone().multiply(ratio);
      const lat=vec(across.x,across.y,across.z).multiply(ratio).normalize();
      const rng=(n)=>.5+.5*Math.sin(n*12.873+variant*7.131+base.x*15.371+base.z*21.569+base.y*9.316);
      const woodStart=base.clone();
      const mainStem=base.clone().lerp(tip,.49);mainStem.y+=camber;
      altonTwig(base,mainStem,.0017,.00080,shade*.89);
      altonTwig(mainStem,tip,.00080,.00013,shade*.88);
      for(let row=0;row<9;row++)for(const hand of [-1,1]){
        const t=.055+(row+.25*rng(row*4+hand))*.102;
        const origin=woodStart.clone().addScaledVector(along,t);
        origin.y+=Math.sin(t*Math.PI)*camber;
        const lateral=(.52+.51*rng(row*7+hand))*(.58+.43*Math.sin(t*Math.PI));
        const end=origin.clone().addScaledVector(across,hand*width*lateral).addScaledVector(along,.068+.12*rng(row*3+hand));
        end.y+=(rng(row+16+hand)-.59)*camber*1.64;
        altonTwig(origin,end,.00067,.00007,shade*.78);
        const twig=end.clone().sub(origin).multiply(ratio).normalize();
        const leafAcross=twig.clone().cross(lift).normalize();
        for(let k=0;k<12;k++){
          const j=row*71+k*17+hand;
          const point=origin.clone().lerp(end,.071+.078*k);
          const axis=twig.clone().addScaledVector(leafAcross,((k%2?1:-1)*(.52+.61*rng(j)))+hand*.11);
          axis.y+=.52*(rng(j+9)-.48);axis.normalize();
          const edge=axis.clone().cross(lift).normalize();
          const up=edge.clone().cross(axis).normalize();
          const lean=(rng(j+32)-.49)*1.23;
          edge.applyAxisAngle(axis,lean);up.applyAxisAngle(axis,lean);
          const variantId=(row+k+variant+(hand===1?1:0))%profiles.length;
          const age=1.04+.30*rng(j-5);
          const q=packing.q.setFromRotationMatrix(packing.m.makeBasis(edge,axis,up));
          alton.tips[variantId].push(point.x,point.y,point.z,q.x,q.y,q.z,q.w,age,shade*(.75+.33*rng(j+8)),bend);
        }
      }
      alton.fans.push({ranges:offsets.map((first,i)=>[first,alton.tips[i].length/10]),wood:[woodOffset,alton.wood.length/11]});
      // Use the original fan at ordinary/far view; local 3D foliage fades in.
      tile+=15;
    }
    const start=positions.length/3;
    for(let row=0;row<3;row++){
      const t=row*.5;
      const mid=base.clone().addScaledVector(along,t);mid.y+=Math.sin(Math.PI*t)*camber;
      for(let col=0;col<3;col++){
        const x=col-1,p=mid.clone().addScaledVector(across,x*width);
        p.y-=Math.abs(x)*camber*(.32+.32*t);
        const n=normal.clone().addScaledVector(across,.29*x).normalize();
        const light=shade*(.86+.14*t),flex=bend*(.45+.55*t);
        if(!woody){vertex(p,n,col*.5,t,tile,light,flex);continue;}
        // Only the stem and its connecting twig span a fraction of full
        // tree height. The fan rolls about that twig in crown-radius units.
        // Store the normal as a sum of unrolled and rolled contributions,
        // so each instance can correct its own slope without a new mesh.
        const axis=base.y+t*along.y;
        const tangent=along.clone(),lateral=across.clone();
        tangent.y+=camber*(Math.PI*Math.cos(Math.PI*t)-.32*Math.abs(x));
        lateral.y-=x*camber*(.32+.32*t)/width;
        const flat=along.clone().cross(vec(across.x,0,across.z));
        const bent=tangent.cross(lateral);
        const scale=(bent.y<0?-1:1)/Math.max(.00001,bent.length());
        flat.multiplyScalar(scale);bent.multiplyScalar(scale);
        vertex(p,bent,col*.5,t,tile,light,flex,p.y-axis,bent.x-flat.x,bent.z-flat.z);
      }
    }
    for(let y=0;y<2;y++)for(let x=0;x<2;x++){const j=start+3*y+x;indices.push(j,j+3,j+1,j+1,j+3,j+4);}
  }
  const dir=(ang)=>vec(Math.cos(ang),0,Math.sin(ang));
  function conifer(){
    const pine=form==='pine',y0=pine?.29+.12*rnd():.085+.10*rnd(),lean=(rnd()-.5)*.23;
    const trunk=y=>vec(lean*y*y,y,.065*Math.sin(y*4+variant)*y);
    let prev=trunk(-.03);
    for(let i=1;i<=6;i++){const y=i/6,cur=trunk(y);limb(prev,cur,.065*(1-(i-1)/6)+.008,.065*(1-y)+.004,.77,7);prev=cur;}
    const tiers=contactNeedles?(pine?9:10):(pine?7:8);
    for(let k=0;k<tiers;k++){
      const h=(k+.25*rnd())/tiers,y=y0+(1-y0)*h;
      const spread=pine?(1.02-.7*h)*(.7+.3*Math.sin(Math.PI*(h+.03))):Math.pow(1-h,.73);
      const count=pine?6:6+((k+variant)%2);
      const az=k*2.39996+rnd()*.86;
      const sweep=.5+.5*Math.sin(k*2.6+variant);
      for(let j=0;j<count;j++){
        const a=az+(j+(rnd()-.5)*.42)*tau/count,r=spread*(.62+.42*rnd())*(.87+.17*sweep+.12*Math.sin(2*a+variant));
        const d=dir(a),root=trunk(y+(rnd()-.5)*.063);
        const joint=root.clone().addScaledVector(d,r*.48);
        // Drooping lower whorls turn up at the tips. Alternate longer
        // horizontal pine boughs with short, ascending secondary limbs.
        joint.y-=r*((pine?.032:.054)*(1.-h)+.013*sweep);
        joint.addScaledVector(dir(a+Math.PI/2),r*(.089*Math.sin(a*4.1+k)));
        const tip=root.clone().addScaledVector(d,r);
        tip.y+=r*((pine?.086:.064)*h-.047+.067*(rnd()-.5));
        // The survey scales Y by full height and XZ by crown radius.
        // Slim the lateral wood and seat each spray on the bent limb.
        limb(root,joint,.010*(1-h)+.002,.004,.52,4);
        limb(joint,tip,.004,.0016,.54,3);
        const tufts=contactNeedles?5:3;
        for(let tuft=0;tuft<tufts;tuft++){
          const last=tuft===tufts-1;
          const progress=last?.63:.17+.49*tuft/(tufts-1),sign=(tuft+j)%2?1:-1;
          const axis=last?a:a+sign*(.28+.61*rnd()),outward=dir(axis),across=dir(axis+Math.PI/2);
          const base=progress<.48?root.clone().lerp(joint,progress/.48):joint.clone().lerp(tip,(progress-.48)/.52);
          const length=r*(last?.54:(contactNeedles?.36:.48)+.18*rnd());
          const end=last?tip.clone().addScaledVector(d,.15*r):base.clone().addScaledVector(outward,length);
          // Older, hanging side shoots flank an upturned terminal bud.
          end.y+=length*(last?.054+.077*h:-.146+.139*rnd()+.075*h);
          const tilted=vec(across.x,sign*(last?.28:.25+.41*rnd()),across.z);
          const tile=pine&&(tuft+j)%3===0?1:0;
          spray(base,end,tilted,length*(.31+.15*rnd()),length*(.064+.075*rnd()),tile,.76+.18*h+.09*rnd(),.027);
        }
      }
    }
  }
  function hardwood(){
    const brush=form==='shrub',leaders=brush?8:20;
    // A single, tapering spine carries ascending scaffold branches.
    // Move the centre of growth towards an opening higher up the trunk.
    const lean=dir(variant*2.31+.4).multiplyScalar(brush?.20:.15);
    const levels=brush?4:10;
    const spine=[vec(0,-.035,0)];
    for(let j=1;j<=levels;j++){
      const t=j/levels,bend=dir(variant+j*2.1).multiplyScalar(.049*t);
      const node=lean.clone().multiplyScalar(t*t).add(bend);
      node.y=brush?.07+.51*t:.20+.51*t;
      limb(spine[j-1],node,(brush?.042:.064)*(1-(j-1)/levels)+.012,
           (brush?.042:.064)*(1-t)+.012,.78,7);
      spine.push(node);
    }
    for(let j=0;j<leaders;j++){
      const rank=Math.floor(j/2)+1,h=rank/levels;
      const a=2.39996*j+.55*rnd(),d=dir(a),side=dir(a+Math.PI/2);
      const start=spine[rank-1].clone().lerp(spine[rank],.62+.38*rnd());
      const rise=.132+.143*rnd()-.067*h;
      const spread=Math.sqrt(1-h*h);
      const radius=(.18+.70*spread)*(.71+.37*rnd());
      const shoulder=start.clone().addScaledVector(d,radius*.45);
      shoulder.y+=rise*(.37+.25*rnd());
      const fork=start.clone().addScaledVector(d,radius*.76).addScaledVector(side,(rnd()-.5)*.26);
      fork.y+=rise;
      limb(start,shoulder,brush?.021:.031,.017,.74,5);
      limb(shoulder,fork,.018,.009,.78,4);
      const arms=brush?5:3;
      for(let k=0;k<arms;k++){
        // A lower lateral emerges along the shoulder. The others share
        // a fork, with an upright shoot between hooked outer twigs.
        const upright=k===Math.floor(arms/2),lateral=k===0;
        const base=lateral?shoulder.clone().lerp(fork,.36+.35*rnd()):fork;
        const ang=a+(k-Math.floor(arms/2))*(brush?.81:1.19)+.49*(rnd()-.5),forward=dir(ang),across=dir(ang+Math.PI/2);
        const length=.134+.15*rnd(),height=(upright?.087:.05)+.058*rnd();
        const twig=base.clone().addScaledVector(forward,length);
        twig.y+=height;
        limb(base,twig,.011,.003,.76,4);
        const tip=twig.clone().addScaledVector(forward,.129+.14*rnd());
        tip.y+=upright?.048+.037*rnd():.121*rnd()-.011;
        const tile=brush?(k%2?5:11):autumn?(j%3?4:3):j%3?2:3;
        const width=(brush?.099:.132)+.084*rnd(),shade=.72+.18*h+.22*rnd();
        const roll=Math.sin(ang*4.3+variant)*.59,hand=k%2?1:-1;
        const top=across.clone();top.y=roll;
        spray(twig,tip,top,width,brush?.025:.056,tile,shade,.043);
        if(!brush){
          const bud=twig.clone().addScaledVector(across,-hand*width*1.49);
          bud.y+=.047+.032*roll;
          const normal=dir(ang+Math.PI/2-hand*.94);
          normal.y=-hand*.53+.28*roll;
          spray(base.clone().lerp(twig,.33),bud,normal,width*.87,.054,tile,shade*.86,.038);
        }
        const outside=tip.clone().addScaledVector(across,hand*width*1.09);
        outside.y-=.092+.068*roll;
        const underside=vec(.68*across.x,-hand*.62+.21*roll,.68*across.z);
        spray(twig,outside,underside,width*.78,brush?.018:.054,tile,shade*.88,.055);
      }
    }
  }
  // Interlocking fans, dense in the centre with individual overhanging
  // shoots at the edge. Keep all variants on the existing leaf atlas.
  function coppice(){
    for(let j=0;j<16;j++){
      const a=j*2.39996+rnd()*.34,axis=dir(a),side=dir(a+Math.PI/2);
      const r=.18+.73*Math.sqrt((j+.5)/16),h=(1.14-r*.5)*(.8+.24*rnd());
      const start=axis.clone().multiplyScalar(.16*r);start.y=-.07;
      const tip=axis.clone().multiplyScalar(r);tip.y=h;
      const fork=start.clone().lerp(tip,.53);
      const tile=autumn?(j%3===0?3:4):j%3===0?11:5;
      spray(start,tip,side,.26+.17*rnd(),.11,tile,.58+.18*rnd(),.03);
      const end=tip.clone().addScaledVector(axis,.25);end.y-=.22;
      spray(fork,end,side,.18+.13*rnd(),.12,tile,.75+.30*rnd(),.065);
    }
  }
  function groundPlant(){
    const grass=['sedge','grass'].includes(form),tile={sedge:10,grass:7,fern:8,heath:6,sapling:9,willow:5}[form];
    const blades=grass?6:form==='sapling'?7:8;
    for(let k=0;k<blades;k++){
      const a=k*2.39996+1.1*rnd(),d=dir(a),side=dir(a+Math.PI/2),r=.33+.66*rnd();
      const foot=d.clone().multiplyScalar(.03+.18*rnd());foot.y=-.035;
      const tip=d.clone().multiplyScalar(r);tip.y=.39+.61*rnd();
      if(form==='sapling'){foot.y=k*.09;tip.y=.29+k*.09;tip.multiplyScalar(1-.30*k/blades);}
      spray(foot,tip,side,(grass?.28:.35)+.14*rnd(),.07,tile,.78+.19*rnd(),.08);
    }
  }
  // Blackbrush and rabbitbrush: leafy twigs radiating from one root into a low
  // dome. Two triangles each, so it costs no more than a grass tuft.
  function mound(){
    const twigs=24;
    for(let k=0;k<twigs;k++){
      const up=.10+.88*(1-(k+.5)/twigs),a=k*2.39996+.7*rnd(),ring=Math.sqrt(1-up*up);
      const out=vec(Math.cos(a)*ring,up,Math.sin(a)*ring),reach=.90+.30*rnd();
      const tip=vec(out.x*reach,out.y*.86*reach,out.z*reach),root=tip.clone().multiplyScalar(.10);
      const side=dir(a+Math.PI/2),rise=side.clone().cross(out).normalize(),turn=(rnd()-.5)*2.4;
      side.multiplyScalar(Math.cos(turn)).addScaledVector(rise,Math.sin(turn));
      const half=.27+.10*rnd(),shade=.80+.20*rnd(),first=positions.length/3;
      for(let j=0;j<2;j++)for(let i=0;i<2;i++){
        const p=(j?tip:root).clone().addScaledVector(side,(i*2-1)*half*(j?1:.3));
        p.y=Math.max(-.05,p.y);
        vertex(p,out,i,j,11,shade*(j?1:.55),.012);
      }
      indices.push(first,first+1,first+2,first+1,first+3,first+2);
    }
  }
  function sward(){
    const count=18,tile={reeds:10,drymeadow:7,heathbed:6,meadow:8}[form];
    for(let j=0;j<count;j++){
      const r=.94*Math.sqrt((j+.42*rnd())/count),a=j*2.39996+.42*rnd();
      const root=dir(a).multiplyScalar(r),h=.41+.52*rnd(),w=.095+.055*rnd();
      for(let k=0;k<2;k++){
        const axis=dir(a+k*1.97+.52*rnd()),side=dir(a+k*1.97+Math.PI/2);
        const tip=root.clone().addScaledVector(axis,w*(.70+.42*rnd()));tip.y=h*(1-.16*k);
        spray(root,tip,side,w,.05,tile,.84+.18*rnd(),.11);
      }
    }
  }
  function stone(){
    const id=form==='sandstone'?14:13,n=8,rot=rnd()*tau,radii=Array.from({length:n},()=>.61+.39*rnd());
    const levels=[[-.56,.83],[.04,1],[.44,.87],[.61,.55]],start=positions.length/3;
    for(let j=0;j<levels.length;j++)for(let i=0;i<n;i++){
      const a=rot+i*tau/n,r=radii[i]*levels[j][1],x=Math.cos(a)*r,z=Math.sin(a)*r*(.54+.11*variant);
      // The high lip follows one inclined bed. Keeping its points
      // coplanar avoids a sawtooth highlight along the top fan.
      const y=levels[j][0]+.16*x-.12*z+(j===3?0:.12*Math.sin(2*a+variant));
      vertex(vec(x,y,z),vec(x,.38+j*.25,z).normalize(),.5+.44*x,.5+.44*z,id,.72+.09*j,0);
    }
    for(let j=0;j<3;j++)for(let i=0;i<n;i++){
      const a=start+j*n+i,b=start+j*n+(i+1)%n;indices.push(a,b,a+n,b,b+n,a+n);
    }
    for(let i=1;i<n-1;i++)indices.push(start+3*n,start+3*n+i,start+3*n+i+1);
  }
  if(form==='fir'||form==='pine')conifer();else if(form==='broad'||form==='shrub')hardwood();
  else if(form==='coppice')coppice();
  else if(form==='stone'||form==='sandstone')stone();
  else if(form==='mound')mound();
  else if(['meadow','drymeadow','reeds','heathbed'].includes(form))sward();else groundPlant();
  const g=new T.InstancedBufferGeometry();
  g.setAttribute('sprayRoll',new T.Float32BufferAttribute(rolls,3));
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));g.setAttribute('organ',new T.Float32BufferAttribute(surface,3));g.setIndex(indices);
  if(alton)g.userData.altonData=alton;
  return g;
};
