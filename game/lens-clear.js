// The eagle stays in sight among trees. Three parts: a shader chunk that opens
// foliage and trunks close to the lens or in front of the bird, a boom that
// steers the chase camera round trunks, and a nudge for low departures.
(function(){
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  // World position of the bird; w is 1 while there is a bird to keep in view.
  const bird={value:{x:0,y:0,z:0,w:0}};
  // Whole clusters fixed in the tree drop out. A screen pattern would crawl.
  const pieces=`
    uniform vec4 aerieLensBird;
    float aerieLensOpen(vec3 at,float begin,float full){
      vec3 ray=at-cameraPosition;
      float open=smoothstep(begin,full,length(ray));
      vec3 aim=aerieLensBird.xyz-cameraPosition;
      float span=max(.01,dot(aim,aim));
      // A reflection's eye sits far from the bird and gets no opening cut in it.
      if(aerieLensBird.w>0.&&span<400.){
        float t=dot(ray,aim)/span;
        // Only what stands between the lens and the bird; its perch stays.
        if(t>0.&&t<1.-.7/sqrt(span)){
          float spread=.2+.95*t;
          open=min(open,smoothstep(spread*.8,spread*1.5,length(ray-aim*t)));
        }
      }
      return open;
    }
    float aerieLensPiece(vec3 at){
      vec3 q=mat3(.80,.48,-.36,-.60,.64,-.48,0.,.60,.80)*at*3.;
      vec3 cell=mod(floor(q+.35*sin(q.yzx*3.1+q.zxy*1.7)),97.);
      return fract(sin(dot(cell,vec3(12.9898,78.233,37.719)))*4375.85);
    }`;
  const main=/void\s+main\s*\(\s*(?:void)?\s*\)\s*\{/;
  // Gives any vegetation material the same opening. The view position is read
  // back from the clip position, so it follows whatever the shader did.
  const opened=new WeakSet();
  function material(mat,begin=3.2,full=7.5){
    if(!mat||opened.has(mat))return mat;
    opened.add(mat);
    const before=mat.onBeforeCompile,key=mat.customProgramCacheKey?.call(mat)??String(before);
    mat.onBeforeCompile=function(shader,renderer){
      before?.call(this,shader,renderer);
      if(!main.test(shader.vertexShader)||!main.test(shader.fragmentShader))
        throw new Error('Lens opening found no main() in '+(this.name||this.type));
      shader.uniforms.aerieLensBird=bird;
      shader.vertexShader='varying vec3 aerieLensAt;\n'+shader.vertexShader.replace(main,'void aerieLensBody(){')+`
        void main(){
          aerieLensBody();
          vec3 eye=vec3((gl_Position.x+projectionMatrix[2][0]*gl_Position.w)/projectionMatrix[0][0],
            (gl_Position.y+projectionMatrix[2][1]*gl_Position.w)/projectionMatrix[1][1],-gl_Position.w);
          aerieLensAt=eye*mat3(viewMatrix);
        }`;
      shader.fragmentShader='varying vec3 aerieLensAt;\n'+pieces+'\n'+shader.fragmentShader.replace(main,found=>found+`
        {
          vec3 at=cameraPosition+aerieLensAt;
          float open=aerieLensOpen(at,${begin.toFixed(2)},${full.toFixed(2)});
          if(open<1.&&aerieLensPiece(at)>=open)discard;
        }`);
    };
    mat.customProgramCacheKey=()=>key+'-lens-'+begin+'-'+full;
    mat.needsUpdate=true;
    return mat;
  }

  // ---- Trunks and crowns near a point -------------------------------------
  const trunkRadius=h=>clamp(h*.012,.07,.36);
  function gather(world,canopy,x,z,reach,out){
    out.length=0;
    const grid=world.treeGrid;
    if(grid)for(let i=Math.floor((x-reach)/grid.size);i<=Math.floor((x+reach)/grid.size);i++){
      for(let j=Math.floor((z-reach)/grid.size);j<=Math.floor((z+reach)/grid.size);j++){
        const bucket=grid.cells.get(grid.cell((i+.5)*grid.size,(j+.5)*grid.size));
        if(!bucket)continue;
        for(const t of bucket){
          if(!(t.height>2.8)||Math.abs(t.x-x)>reach||Math.abs(t.z-z)>reach)continue;
          out.push({x:t.x,y:t.y,z:t.z,h:t.height,trunk:trunkRadius(t.height),
            crown:(t.width||t.height*.55)*(t.crownScale||1)*.5});
        }
      }
    }
    canopy?.trunks?.(x,z,reach,out);
    return out;
  }
  // Distance from the trunk axis to the camera, and to the line of sight.
  function look(trees,cx,cy,cz,bx,by,bz){
    let near=0,line=0,leaves=0;
    const dx=bx-cx,dz=bz-cz,length=dx*dx+dz*dz||1;
    for(const t of trees){
      const top=t.y+t.h*.97;
      const ox=t.x-cx,oz=t.z-cz,flat=Math.hypot(ox,oz);
      if(cy<top&&cy>t.y-1){
        const gap=flat-t.trunk;
        if(gap<1.2)near=Math.max(near,1.2-gap);
      }
      const u=clamp((ox*dx+oz*dz)/length,0,1),height=cy+(by-cy)*u;
      if(height<top&&Math.hypot(ox-dx*u,oz-dz*u)<t.trunk+.25)line++;
      const rise=(cy-t.y)/t.h;
      if(rise>.18&&rise<1){
        const radius=t.crown*Math.min(1,(1-rise)*1.6);
        if(flat<radius)leaves=Math.max(leaves,1-flat/radius);
      }
    }
    return [near,line,leaves];
  }

  // ---- The boom ------------------------------------------------------------
  const swings=[0,-.16,.16,-.34,.34,-.56,.56,-.85,.85],reaches=[1,.76,.55],rises=[0,.9,2.1];
  function boom(world,canopy){
    const gathered=[],trees=[];let gx=Infinity,gz=Infinity,age=0,turn=0,best=[0,1,0];
    return function(sight,s,yaw,back,vert,lateral,dt){
      age+=dt;
      const speed=s.airspeed||0,aheadX=-Math.sin(s.yaw),aheadZ=-Math.cos(s.yaw);
      const span=Math.hypot(back,lateral);
      // Trees are gathered afresh as the bird moves on, not every frame.
      if(Math.hypot(s.x-gx,s.z-gz)>3||age>.6){
        gx=s.x;gz=s.z;age=0;
        gather(world,canopy?.(),s.x,s.z,span+Math.min(12,speed*.45)+8,gathered);
      }
      // Only trees beside the next half second of the lens's path are weighed.
      trees.length=0;
      const run=speed*.45,runX=aheadX*run,runZ=aheadZ*run;
      for(const t of gathered){
        const ox=t.x-s.x,oz=t.z-s.z,u=clamp((ox*runX+oz*runZ)/Math.max(1,run*run),0,1);
        if(Math.hypot(ox-runX*u,oz-runZ*u)<span+2+t.crown*.6)trees.push(t);
      }
      if(!trees.length&&Math.abs(sight.swing)<.002&&sight.reach>.998&&sight.rise<.002&&
         Math.hypot(sight.pushX||0,sight.pushZ||0)<.002){
        sight.swing=0;sight.reach=1;sight.rise=0;sight.pushX=sight.pushZ=0;return sight;
      }
      const spot=(swing,reach,later)=>{
        const h=yaw+swing,hx=Math.sin(h),hz=Math.cos(h);
        const bx=s.x+aheadX*speed*later,bz=s.z+aheadZ*speed*later;
        return [bx+(hx*back+hz*lateral)*reach,bz+(hz*back-hx*lateral)*reach,bx,bz];
      };
      const score=(swing,reach,rise)=>{
        let cost=Math.abs(swing)*9+(1-reach)*13+rise*1.8+
          Math.abs(swing-sight.swing)*4+Math.abs(reach-sight.reach)*5+Math.abs(rise-sight.rise)*.8;
        for(const [later,weight] of [[0,1],[.14,.8],[.28,.6],[.45,.35]]){
          const [x,z,bx,bz]=spot(swing,reach,later);
          const [near,line,leaves]=look(trees,x,s.y+vert*reach+rise,z,bx,s.y,bz);
          cost+=weight*((near?30+45*near:0)+line*34+leaves*5);
        }
        return cost;
      };
      // Every other frame is often enough to choose; easing runs on all.
      if(++turn&1){
        best=[0,1,0];let cost=score(0,1,0);
        if(cost>.6+Math.abs(sight.swing)*4+Math.abs(1-sight.reach)*5+sight.rise*.8){
          for(const swing of swings)for(const reach of reaches)for(const rise of rises){
            const c=score(swing,reach,rise);
            if(c<cost){cost=c;best=[swing,reach,rise];}
          }
        }
      }
      // Ease towards the choice at a bounded rate, so the view never jumps.
      // A trunk already at the lens allows a brisker move.
      const [x,z]=spot(sight.swing,sight.reach,0);
      const [pressed]=look(trees,x,s.y+vert*sight.reach+sight.rise,z,s.x,s.y,s.z);
      const haste=1+.8*Math.min(1,pressed);
      const ease=(value,goal,rate,limit)=>value+clamp((goal-value)*(1-Math.exp(-rate*haste*dt)),-limit*haste*dt,limit*haste*dt);
      sight.swing=ease(sight.swing,best[0],5,1.25);
      sight.reach=ease(sight.reach,best[1],4.5,1.15);
      sight.rise=ease(sight.rise,best[2],3.5,2.3);
      // A trunk still inside 1.2 m pushes the lens straight off it.
      const [ahead0,ahead1]=spot(sight.swing,sight.reach,.07),cy=s.y+vert*sight.reach+sight.rise;
      let px=0,pz=0;
      for(let pass=0;pass<2;pass++)for(const t of trees){
        if(cy>t.y+t.h*.97||cy<t.y-1)continue;
        const ox=ahead0+px-t.x,oz=ahead1+pz-t.z,d=Math.hypot(ox,oz),want=t.trunk+1.25;
        if(d<want){const k=(want-d)/Math.max(d,.25);px+=ox*k;pz+=oz*k;}
      }
      const long=Math.hypot(px,pz),keep=long>1.3?1.3/long:1;
      const follow=(value,goal)=>value+clamp((goal-value)*(1-Math.exp(-14*dt)),-4.2*dt,4.2*dt);
      sight.pushX=follow(sight.pushX||0,px*keep);sight.pushZ=follow(sight.pushZ||0,pz*keep);
      return sight;
    };
  }

  // ---- Departures ----------------------------------------------------------
  // A low start moves sideways, then along its heading, into a gap with no
  // trunk within 12 m of the bird or the lens. Failing that, the widest gap.
  function launch(world,canopy,start,range=2.4){
    const y=start.y,yaw=start.yaw||0,sideX=Math.cos(yaw),sideZ=-Math.sin(yaw);
    const backX=Math.sin(yaw),backZ=Math.cos(yaw),trees=[];
    gather(world,canopy,start.x,start.z,60,trees);
    const reaching=trees.filter(t=>t.y+t.h>y-1.5);
    if(!reaching.length)return start;
    const room=(x,z)=>{
      let least=Infinity;
      for(const t of reaching)least=Math.min(least,Math.hypot(t.x-x,t.z-z)-t.trunk,
        Math.hypot(t.x-x-backX*range,t.z-z-backZ*range)-t.trunk);
      return least;
    };
    let best=start,most=room(start.x,start.z),worth=most;
    if(most>=12)return start;
    for(let step=1;step<=20;step++)for(const [side,along] of [[2,0],[-2,0],[2,-1],[-2,-1],[0,-2],[0,2]]){
      const x=start.x+sideX*side*step+backX*along*step,z=start.z+sideZ*side*step+backZ*along*step;
      const ground=world.height(x,z);
      // The start must stay above the ground by as much as before, near enough.
      if(y-ground<Math.min(8,y-world.height(start.x,start.z)))continue;
      const gap=room(x,z),score=Math.min(12,gap)-.02*Math.hypot(x-start.x,z-start.z);
      if(score>worth){worth=score;most=gap;best={...start,x,z};}
      if(gap>=12)return best;
    }
    return best;
  }

  window.aerieLens={bird,pieces,material,boom,launch,gather,look};
})();
