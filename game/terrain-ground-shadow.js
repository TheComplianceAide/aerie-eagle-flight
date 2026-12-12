// Local irradiance on the new terrain follows native and surveyed trees, the
// new rock footprints and the world's directional light. A one-metre texel
// remains anchored to the same ground coordinate as the local tile advances.
window.makeFlightGroundShade=function makeFlightGroundShade(T,world) {
  const size=512,ground=world.elevation||world.height;
  const field=document.createElement('canvas');field.width=field.height=size;
  const ctx=field.getContext('2d'),map=new T.CanvasTexture(field);
  map.flipY=false;map.minFilter=T.LinearMipmapLinearFilter;map.generateMipmaps=true;
  const center=new T.Vector2(),direction=world.sunDirection,sunXZ=Math.max(.01,Math.hypot(direction.x,direction.z));
  const ux=-direction.x/sunXZ,uz=-direction.z/sunXZ,angle=Math.atan2(uz,ux);
  function makeStamp(crown){
    const c=document.createElement('canvas');c.width=c.height=64;const stamp=c.getContext('2d'),stampImage=stamp.createImageData(64,64);
    for(let z=0;z<64;z++)for(let x=0;x<64;x++){
      const a=(x-31.5)/31.5,b=(z-31.5)/31.5;
      let radius=Math.hypot(a,b);
      if(crown)radius+=.08*Math.cos(a*9+b*4)+.08*Math.sin(5*a-8*b);
      const opacity=Math.max(0,Math.min(1,(1-radius)*(crown?2.5:2.8)));
      const p=(z*64+x)*4;stampImage.data[p+3]=Math.round(255*opacity);
    }
    stamp.putImageData(stampImage,0,0);return c;
  }
  const canopyStamp=makeStamp(true),stoneStamp=makeStamp(false);
  function project(stamp,x,z,length,width,opacity) {
    if(width<.25||length<.25)return;
    ctx.save();ctx.globalAlpha=opacity;
    ctx.translate(x-center.x+256,z-center.y+256);ctx.rotate(angle);
    ctx.drawImage(stamp,-length*.5,-width*.5,length,width);ctx.restore();
  }
  function update(cx,cz,stones){
    center.set(cx*48+24,cz*48+24);
    ctx.fillStyle='white';ctx.fillRect(0,0,size,size);
    const g=world.treeGrid;
    const projectLength=(x,z,height,max)=>{
      const distance=Math.max(5,Math.min(48,height*2));
      const slope=(ground(x+ux*distance,z+uz*distance)-ground(x,z))/distance;
      return Math.min(max,height/Math.max(.24,direction.y/sunXZ+slope));
    };
    if(g?.cells&&g.cell){
      const delta=288,l=g.size;
      for(let j=Math.floor((center.y-delta)/l);j<=Math.floor((center.y+delta)/l);j++)for(let i=Math.floor((center.x-delta)/l);i<=Math.floor((center.x+delta)/l);i++){
        const trees=g.cells.get(g.cell((i+.5)*l,(j+.5)*l));if(!trees)continue;
        for(const t of trees){
          if(!Number.isFinite(t.height)||!Number.isFinite(t.width)||t.height<2)continue;
          const travel=projectLength(t.x,t.z,t.height,66),w=Math.max(1,t.width);
          project(canopyStamp,t.x+ux*travel*.53,t.z+uz*travel*.53,travel*.83+w*.7,w*1.12,.53);
          project(stoneStamp,t.x,t.z,w*.75,w*.72,.17);
        }
      }
    }
    // The close relief is drawn over the regional terrain. Its own
    // light map needs the additional survey trees as well. Exclude the
    // native grid above so the same tree never casts twice.
    const stands=world.landscape?.woodland;
    if(stands?.visit){
      const reach=264; // 153 m visible, 24 m to the tile edge, up to 66 m of shade
      stands.visit(center.x-reach,center.y-reach,center.x+reach,center.y+reach,(x,y,z,h,width,id)=>{
        const w=Math.max(1,width*(id>=4?.78:.88));
        // Keep the contact patch at the foot even on a steep bank.
        project(stoneStamp,x,z,w*.96+1.1,w*.91+1.1,.68);
        if(direction.y<=.015)return;
        const run=projectLength(x,z,h,66);
        if(id>=4){
          project(canopyStamp,x+ux*run*.37,z+uz*run*.37,run*.72+w*.53,w,.66);
          project(canopyStamp,x+ux*run*.77,z+uz*run*.77,run*.49+w*.37,w*.56,.57);
        }else{
          project(canopyStamp,x+ux*run*.62,z+uz*run*.62,run*.84+w*.68,w*1.09,.76);
        }
      },true);
    }
    for(const r of stones){
      if(Math.abs(r.x-center.x)>208||Math.abs(r.z-center.y)>208)continue;
      const travel=projectLength(r.x,r.z,r.height,17);
      project(stoneStamp,r.x+ux*travel*.40,r.z+uz*travel*.40,r.width*.78+travel,r.depth*.89,.43);
    }
    map.needsUpdate=true;
  }
  return {map,center,update,dispose(){map.dispose();}};
};
