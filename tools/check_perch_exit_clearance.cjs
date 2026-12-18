// Replay open, newly obstructed and impossible initial departure corridors.
const assert=require('node:assert/strict'),T=require('../game/three.min.js'),fs=require('node:fs'),vm=require('node:vm');
const scope={window:{}};
vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname,'../game/perch-flight.js'),'utf8'),scope);
const make=scope.window.makePerchFlight;
function scenario(type,ceiling,tickRate){
  const ground={height:()=>0,clearance:()=>0,flightClearance:(x,z,y)=>Math.max(0,ceiling(x,z,y))};
  const perch={type,x:0,y:5,z:0,yaw:0,direction:{x:0,z:1},approach:{x:0,y:6,z:9},exit:{x:0,y:11,z:-25}};
  const habitat={select(){},clearance:()=>0,surface:()=>0,resolveRoute:()=>perch};
  const sim=make(T,ground,habitat,{perch,approach:perch.approach});
  const s={x:0,y:7,z:20,yaw:0,pitch:0,bank:0,airspeed:15,path:-.12,wingExtension:1,effort:0,brakeSpread:0,
    elapsed:0,verticalSpeed:0,distance:0,phase:0,turnTrim:0};
  const control={climb:0,turn:0,look:0},tick=1/tickRate;
  sim.reset(s,true);sim.land(s);
  for(let i=0;i<25*tickRate&&sim.stage!=='perched';i++)sim.advance(s,tick,control);
  assert.equal(sim.stage,'perched');for(let i=0;i<4*tickRate;i++)sim.advance(s,tick,control);
  const start=[s.x,s.y,s.z];
  sim.push(s);
  let min=Infinity,wasBlocked=false,release;
  for(let i=0;i<12*tickRate;i++){
    if(s.perchExitBlocked){wasBlocked=true;break;}
    sim.advance(s,tick,control);
    if(sim.stage==='push'){
      min=Math.min(min,s.y-ground.flightClearance(s.x,s.z,s.y));
    }else if(sim.stage==='free'){
      release=[s.x,s.y,s.z];
      for(let d=.1;d<6;d+=.1)assert(release[1]-(ground.flightClearance(release[0],release[2]-d,release[1]))>.25);
      break;
    }
  }
  return {release,wasBlocked,min,stationary:JSON.stringify(start)===JSON.stringify([s.x,s.y,s.z])};
}
for(const type of ['branch','rock'])for(const rate of [30,60,120]){
  const safe=scenario(type,()=>0,rate);
  assert(safe.release&&safe.release[1]<11.01);
  assert(!safe.wasBlocked&&safe.min>.25);
  const crown=scenario(type,(x,z)=>z<-25&&z>-32?13.6:0,rate);
  assert(crown.release&&crown.release[1]>14.15);
  assert(!crown.wasBlocked&&crown.min>.25);
  const noExit=scenario(type,(_x,z)=>z<-.15?22:0,rate);
  assert(noExit.wasBlocked&&!noExit.release&&noExit.stationary);
}
console.log('18 branch/ledge departures: clear path unchanged, new crown cleared, impossible path stays on support.');
