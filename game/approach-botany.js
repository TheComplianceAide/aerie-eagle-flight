// Branches are solid wood. Leaf and needle sprays bend across two planes, so a
// banking camera sees into a crown and the individual clusters occlude each other.
window.makeApproachSpecimen=function(T,form,variant,autumn,contactNeedles=false){
  const rolls=[],positions=[],uvs=[],normals=[],surface=[],indices=[];
  let seed=(variant+11)*5171+form.charCodeAt(0)*67;
  const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const vec=(x,y,z)=>new T.Vector3(x,y,z);
  const tau=Math.PI*2;
  function vertex(p,n,u,v,tile,shade,flex,dy=0,dx=0,dz=0){
    rolls.push(dx,dy,dz);
    const i=positions.length/3;positions.push(p.x,p.y,p.z);normals.push(n.x,n.y,n.z);
    uvs.push(u,v);surface.push(tile,shade,flex);return i;
  }
  function limb(a,b,r0,r1,shade,sides=5){
    const axis=b.clone().sub(a).normalize(),right=vec(0,1,0).cross(axis);
    if(right.lengthSq()<.00001)right.set(1,0,0);else right.normalize();
    const up=axis.clone().cross(right).normalize(),start=positions.length/3;
    for(let j=0;j<2;j++)for(let k=0;k<=sides;k++){
      const angle=k*tau/sides,n=right.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up,Math.sin(angle));
      vertex((j?b:a).clone().addScaledVector(n,j?r1:r0),n,k/sides,j,12,shade,.005);
    }
    for(let k=0;k<sides;k++){const q=start+k;indices.push(q,q+sides+1,q+1,q+1,q+sides+1,q+sides+2);}
  }
  const woody=form==='fir'||form==='pine'||form==='broad'||form==='shrub';
  function spray(base,tip,side,width,camber,tile,shade,bend){
    const along=tip.clone().sub(base),across=side.clone().normalize();
    const normal=along.clone().cross(across).normalize();
    if(normal.y<0)normal.multiplyScalar(-1);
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
      const az=k*2.39996+rnd()*.47;
      for(let j=0;j<count;j++){
        const a=az+(j+(rnd()-.5)*.42)*tau/count,r=spread*(.65+.44*rnd());
        const d=dir(a),root=trunk(y+(rnd()-.5)*.063);
        const joint=root.clone().addScaledVector(d,r*.48);
        joint.y-=r*(pine?.019:.035);
        const tip=root.clone().addScaledVector(d,r);
        tip.y+=r*((pine?.064:.042)*h-.033+.035*(rnd()-.5));
        // The survey scales Y by full height and XZ by crown radius.
        // Slim the lateral wood and seat each spray on the bent limb.
        limb(root,joint,.010*(1-h)+.002,.004,.52,4);
        limb(joint,tip,.004,.0016,.54,3);
        const tufts=contactNeedles?5:3;
        for(let tuft=0;tuft<tufts;tuft++){
          const last=tuft===tufts-1;
          const progress=last?.61:.12+.52*tuft/(tufts-1),sign=(tuft+j)%2?1:-1;
          const axis=last?a:a+sign*(.28+.61*rnd()),outward=dir(axis),across=dir(axis+Math.PI/2);
          const base=progress<.48?root.clone().lerp(joint,progress/.48):joint.clone().lerp(tip,(progress-.48)/.52);
          const length=r*(last?.54:(contactNeedles?.36:.48)+.18*rnd());
          const end=last?tip.clone().addScaledVector(d,.15*r):base.clone().addScaledVector(outward,length);
          // Older, hanging side shoots flank an upturned terminal bud.
          end.y+=length*(last?.038+.057*h:-.102+.097*rnd()+.055*h);
          const tilted=vec(across.x,sign*(last?.28:.25+.41*rnd()),across.z);
          const tile=pine&&(tuft+j)%3===0?1:0;
          spray(base,end,tilted,length*(.24+.14*rnd()),length*(.064+.075*rnd()),tile,.76+.18*h+.09*rnd(),.027);
        }
      }
    }
  }
  function hardwood(){
    const brush=form==='shrub',y0=brush?.10:.26,stem=vec((rnd()-.5)*.16,y0,(rnd()-.5)*.14);
    limb(vec(0,-.035,0),stem,brush?.035:.078,brush?.025:.055,.78,7);
    const leaders=brush?8:12;
    for(let j=0;j<leaders;j++){
      const a=j*2.39996+rnd()*.48,d=dir(a),side=dir(a+Math.PI/2);
      const radius=.36+.57*rnd(),start=stem.clone().multiplyScalar(.4+.59*rnd());
      const shoulder=start.clone().addScaledVector(d,radius*.39);shoulder.y=.29+.20*rnd();
      const fork=shoulder.clone().addScaledVector(d,radius*.41);fork.y=.57+.21*rnd();
      limb(start,shoulder,brush?.022:.043,.023,.78,5);limb(shoulder,fork,.025,.013,.78,4);
      for(let k=0;k<5;k++){
        const ang=a+(k-1.5)*.65+(.45*rnd()-.225),forward=dir(ang),across=dir(ang+Math.PI/2);
        const twig=fork.clone().addScaledVector(forward,.19+.23*rnd());twig.y+=.09+.11*rnd();
        limb(fork,twig,.014,.005,.77,4);
        const tip=twig.clone().addScaledVector(forward,.16+.26*rnd());tip.y+=.044+.12*rnd();
        const tile=brush?(k%2?5:11):autumn?(j%3?4:3):j%3?2:3;
        const width=(brush?.095:.13)+.085*rnd(),shade=.68+.27*rnd();
        const subRoot=fork.clone().lerp(twig,.46);
        // The terminal cluster grows from the twig. A smaller fan grows
        // from its base with the petioles facing up into the crown.
        const roll=Math.sin(ang*4.3+variant)*.44,hand=k%2?1:-1;
        const top=across.clone();top.y=roll;
        spray(twig,tip,top,width*.82,brush?.022:.064,tile,shade,.055);
        if(!brush){
          const bud=twig.clone().addScaledVector(across,-hand*width*1.16);
          bud.y+=.028+.022*roll;
          const normal=dir(ang+Math.PI/2-hand*.79);
          normal.y=-hand*.47+.26*roll;
          spray(subRoot,bud,normal,width*.74,.068,tile,shade*.89,.043);
        }
        const outside=tip.clone().addScaledVector(across,hand*width*.96);
        outside.y-=.089+.041*roll;
        const underside=vec(.63*across.x,-hand*.68+.28*roll,.63*across.z);
        spray(twig,outside,underside,width*.72,brush?.018:.062,tile,shade*.91,.06);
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
    const id=form==='sandstone'?14:13,n=8,rot=rnd()*tau,radii=Array.from({length:n},()=>.72+.28*rnd());
    const levels=[[-.33,.81],[.06,1],[.62,.83],[.85,.48]],start=positions.length/3;
    for(let j=0;j<levels.length;j++)for(let i=0;i<n;i++){
      const a=rot+i*tau/n,r=radii[i]*levels[j][1],x=Math.cos(a)*r,z=Math.sin(a)*r;
      const y=levels[j][0]+.095*Math.sin(2*a+variant);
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
  else if(['meadow','drymeadow','reeds','heathbed'].includes(form))sward();else groundPlant();
  const g=new T.InstancedBufferGeometry();
  g.setAttribute('sprayRoll',new T.Float32BufferAttribute(rolls,3));
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));g.setAttribute('organ',new T.Float32BufferAttribute(surface,3));g.setIndex(indices);
  return g;
};
