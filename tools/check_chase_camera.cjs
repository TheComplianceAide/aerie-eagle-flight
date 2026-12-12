// Verify the chase camera against the full 2.2 m span. A mirror pair of
// turns checks both sides of the bird at phone, tablet and desktop sizes.
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const game=path.join(__dirname,'../game');
const T=require(path.join(game,'three.min.js'));
const source=fs.readFileSync(path.join(game,'game.js'),'utf8');
const code=source.slice(source.indexOf('function positionChase('),source.indexOf('function positionPerched('));
const clamp=(x,l,h)=>Math.max(l,Math.min(h,x));
const ground={height:()=>0};
function run(aspect,sign,glance=0,down=0,fps=30){
  const dt=1/fps,camera=new T.PerspectiveCamera(76,aspect,.16,9000);
  const ctx=vm.createContext({camera,clamp,world:ground,easing:(rate,t)=>1-Math.exp(-rate*t),
    cameraYaw:0,cameraPath:0,cameraBank:0,cameraFov:76,glanceTime:0,panoramaHold:0,
    arrivalGlance:glance,arrivalLookDown:down,cameraTarget:new T.Vector3(),gaze:new T.Vector3()});
  vm.runInContext(code,ctx);
  const state={bank:0,yaw:0,x:0,y:60,z:0,airspeed:15,path:0,effort:0};
  const results=[];
  for(let i=0;i<6*fps;i++){
    const t=i*dt;
    state.bank=sign*1.07*Math.sin(t*1.28);
    state.airspeed=18+9*Math.sin(t);
    state.path=.16*Math.sin(t*.96);
    state.yaw+=dt*state.bank*.76;
    state.effort=Math.max(0,Math.cos(2.46*t));
    ctx.positionChase(state,dt);camera.updateMatrixWorld();
    const attitude=new T.Euler(state.path+.05,state.yaw,state.bank,'YXZ');
    const points=[];
    for(const [x,y,z] of [[-1.1,.045,-.08],[1.1,.045,-.08],[0,.06,-.34],[0,0,.448]]){
      const a=new T.Vector3(x,y,z).applyEuler(attitude);
      a.y+=state.y;
      const b=a.project(camera);
      points.push([b.x,b.y]);
    }
    results.push(points);
  }
  return results;
}
for(const aspect of [390/844,3/4,4/3,16/9,844/390,21/9]){
 let maxX=0,maxY=0;
 for(const fps of [15,60])for(const [glance,down] of [[0,0],[.42,.28],[-.66,.80]]){
  const left=run(aspect,1,glance,down,fps),right=run(aspect,-1,-glance,down,fps);
  for(const [i,poses] of left.entries())for(const [n,[x,y]] of poses.entries()){
    const mirror=right[i][n<2?1-n:n];
    assert.ok(Math.abs(x+mirror[0])<1e-7&&Math.abs(y-mirror[1])<1e-7);
    maxX=Math.max(maxX,Math.abs(x));maxY=Math.max(maxY,Math.abs(y));
  }
 }
 assert.ok(maxX<.95&&maxY<.95,'Keep both wings, head and tail inside the frame');
 console.log('aspect',aspect,'max',maxX,maxY);
}
