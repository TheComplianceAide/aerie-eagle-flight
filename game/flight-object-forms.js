// Scanned rock positions are normalized to the capture's horizontal extent.
window.aerieFlightForms=(()=>{
  async function read(T,name){
    const url='flight-objects/'+name+'.bin';
    const res=await fetch(window.aerieAssetURL?.(url)||url);
    if(!res.ok)throw Error(name+' returned HTTP '+res.status);
    const data=await res.arrayBuffer(),v=new DataView(data);
    const forms=[];
    if(v.getUint32(0)!==0x41465331)throw Error('Invalid flight model '+name);
    let pos=4;
    for(let k=0;k<3;k++){
      const nv=v.getUint32(pos,true),ni=v.getUint32(pos+4,true),stride=16;pos+=8;
      if(!nv||nv>=65536||!ni||ni%3||pos+nv*stride+ni*2>data.byteLength)throw Error('Truncated flight model '+name);
      const p=new Float32Array(3*nv),n=new Int16Array(3*nv),uv=new Uint16Array(2*nv);
      for(let i=0;i<nv;i++,pos+=stride){
        for(let a=0;a<3;a++){
          p[3*i+a]=v.getInt16(pos+2*a,true)/28000;
          n[3*i+a]=v.getInt8(pos+6+a)*258;
        }
        uv[2*i]=v.getUint16(pos+10,true);uv[2*i+1]=v.getUint16(pos+12,true);
      }
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.BufferAttribute(p,3));g.setAttribute('normal',new T.BufferAttribute(n,3,true));
      g.setAttribute('uv',new T.BufferAttribute(uv,2,true));
      g.setIndex(new T.BufferAttribute(new Uint16Array(data,pos,ni),1));pos+=2*ni;
      g.computeBoundingBox();g.computeBoundingSphere();forms.push(g);
    }
    if(pos!==data.byteLength)throw Error('Unexpected bytes after '+name);
    return forms;
  }
  return {read};
})();
