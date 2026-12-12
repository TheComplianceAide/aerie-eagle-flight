// Vehicle shells in metre coordinates, shared by streets, docks and visitor sites.
// Each builder places the wheels on its own grade and batches the resulting faces.
window.makeSurveyCarEmitter=function(T,face){
  const paint=value=>new T.Color(value);
  const trim=paint(0x161a20),rubber=paint(0x151619),metal=paint(0xaab2b6),rim=paint(0x646970);
  const sky=paint(0x698595),shade=paint(0x132129),glass=paint(0x223542);
  const tail=paint(0xad1512),light=paint(0xe7ecdc),indicator=paint(0xdd7726);
  const colors=[0x315879,0xc9c8c1,0x2b323a,0x949ca3,0xe2dfd6,0x92252a,0x305549,0x272730,0xb1a388,0x486e95,0x2c2526];
  return function emit(vertex,variant,id,scale,dimensions={}){
    const van=variant==='van',high=variant==='suv'||van,truck=variant==='pickup';
    const len=dimensions.length??(van?4.9:truck?5:high?4.54:4.36)*scale;
    const w=high||truck?.94:.885,roofH=dimensions.height??(van?1.88:high||truck?1.68:1.46)+.024;
    const belt=high||truck?1.01:.865,half=len*.5;
    const coat=paint(colors[id%colors.length]);
    const highlight=coat.clone().lerp(metal,.21);
    const low=coat.clone().multiplyScalar(.43);
    const p=vertex,quad=(kind,c,a,b,d,e)=>face(kind,c,[a,b,d,e]);
    const panel=(kind,c,a,b)=>quad(kind,c,a[0],a[1],b[1],b[0]);
    function band(a,b,kind,color){
      for(let i=0;i<a.length;i++){
        const j=(i+1)%a.length;
        quad(kind,color,a[i],a[j],b[j],b[i]);
      }
    }
    // A rounded bumper, a recessed rocker and a crease below the door handles.
    function outline(y,width,f,r){
      return [[-r+.21,-width],[f-.32,-width],[f,-width*.69],[f,width*.69],
        [f-.32,width],[-r+.21,width],[-r,width*.75],[-r,-width*.75]].map(([x,z])=>p(x,z,y));
    }
    const base=outline(.19,w*.91,half-.105,half-.11);
    const bumper=outline(.38,w,half,half);
    const shoulder=outline(belt-.11,w,half-.095,half-.08);
    const lip=outline(belt,w*.944,half-.18,half-.11);
    band(base,bumper,'smooth',rubber);
    band(bumper,shoulder,'carPaint',[low,low,coat,coat]);
    band(shoulder,lip,'carPaint',[coat,coat,highlight,highlight]);
    const front=half*.44,rear=truck?-half*.33:high?-half*.81:-half*.63;
    const topFront=van?.72:high?.51:truck?.46:.29;
    const topRear=truck?-.60:high?-half*.74:-half*.46;
    const width=w*.944,rw=w*(van?.87:high?.821:.79);
    const rail=high&&id%3!==1;
    const crown=roofH-(rail?.087:0);
    // The bonnet rolls into two fenders. End the rear deck at the
    // tailgate, leaving a recessed load box on the pickup.
    const row=(u,a,h)=>[p(u,-a,h),p(u,a,h)];
    for(const sign of [-1,1]){
      const f=sign>0,start=f?front:rear,cut=f?half-.50:-half+.32;
      const edge=f?half-.18:-half+.11;
      const deck=row(start,width,belt), outer=row(cut,w*.944,belt);
      const end=row(edge,w*.944*(f?.69:.75),belt);
      if(sign<0&&truck){
        const well=row(start-.06,w*.76,belt),gate=row(edge+.15,w*.76,belt);
        const bottom=row(start-.06,w*.76,belt-.29),floor=row(edge+.15,w*.76,belt-.29);
        panel('smooth',rubber,bottom,floor);
        panel('smooth',trim,well,bottom);panel('smooth',trim,gate,floor);
        panel('carPaint',coat,well,deck);panel('carPaint',coat,gate,end);
        for(let j=0;j<2;j++){
          quad('smooth',trim,well[j],gate[j],floor[j],bottom[j]);
          quad('carPaint',highlight,well[j],deck[j],outer[j],gate[j]);
          face('carPaint',coat,[outer[j],end[j],gate[j]]);
        }
      }else{
        const inset=row(start,width*.83,belt+.035),nose=row(cut,w*.68,belt+.021);
        panel('carPaint',coat,deck,inset);panel('carPaint',[highlight,highlight,coat,coat],inset,nose);
        panel('carPaint',coat,nose,end);
        for(let j=0;j<2;j++){
          quad('carPaint',highlight,deck[j],outer[j],nose[j],inset[j]);
          face('carPaint',coat,[outer[j],end[j],nose[j]]);
        }
      }
    }
    panel('carPaint',coat,row(front,width,belt),row(rear,width,belt));
    // The rake of each screen meets the roof bow. The rubber seal is
    // cut into the same surface as the glass so no coplanar panes flash.
    for(const sign of [-1,1]){
      const start=sign>0?front:rear,top=sign>0?topFront:topRear;
      const screen=(t,r)=>p(start+(top-start)*r+.105*sign*(1-t*t)*r*(1-r),
        t*(width+(rw-width)*r),belt+(crown-.069-belt)*r);
      const columns=[-1,-.919,-.42,.42,.919,1];
      for(let i=1;i<columns.length;i++){
        const a=columns[i-1],b=columns[i],side=i===1||i===5;
        const strip=r=>[screen(a,r),screen(b,r)];
        if(side)panel('carPaint',coat,strip(0),strip(1));
        else{
          panel('smooth',trim,strip(0),strip(.112));
          panel('autoGlass',[shade,shade,glass,glass],strip(.112),strip(.54));
          panel('autoGlass',[glass,glass,sky,sky],strip(.54),strip(.928));
          panel('smooth',trim,strip(.928),strip(1));
        }
      }
    }
    const roofBow=(t,r)=>p(topRear+(topFront-topRear)*t,r*rw,
      crown-.069*r*r-.037*(1-r*r)*(2*t-1)**2);
    for(const side of [-1,1]){
      const sill=(t,r)=>{
        const a=rear+(front-rear)*t,b=topRear+(topFront-topRear)*t;
        return p(a+(b-a)*r,side*(width+(rw-width)*r),belt+(crown-.069-belt)*r);
      };
      const border=truck?.1:.06;
      const posts=truck?[0,border,.921,1]:high?[0,.097,.296,.327,.604,.64,.94,1]:[0,.102,.483,.531,.933,1];
      for(let i=1;i<posts.length;i++){
        const a=posts[i-1],b=posts[i],edge=i===1||i===posts.length-1;
        const strip=r=>[sill(a,r),sill(b,r)];
        if(i%2===1)panel(edge?'carPaint':'smooth',edge?coat:trim,strip(0),strip(1));
        else{
          panel('smooth',rim,strip(0),strip(.052));
          panel('autoGlass',[shade,shade,glass,glass],strip(.052),strip(.73));
          panel('autoGlass',[glass,glass,sky,sky],strip(.73),strip(.925));
          panel('smooth',trim,strip(.925),strip(1));
        }
      }
      // Opposite side of the mirror is shaded. Keep the stalk joined to
      // the lower corner of the window even on the short pickup cab.
      const mirror=[sill(.895,.08),sill(.975,.08),p(front-.14,(w+.144)*side,belt+.12),p(front-.32,(w+.144)*side,belt+.1)];
      face('carPaint',highlight,mirror);
      quad('smooth',trim,mirror[2],mirror[3],p(front-.32,(w+.144)*side,belt+.03),p(front-.14,(w+.144)*side,belt+.045));
      const door=(u,h)=>p(u,side*(w+.005),h);
      for(const u of truck?[-.40]:[-1.04,.08]){
        quad('smooth',metal,door(u,belt-.16),door(u+.17,belt-.16),door(u+.17,belt-.12),door(u,belt-.12));
      }
      if(!truck){
        const split=high?.06:-.13;
        quad('smooth',low,door(split-.014,.39),door(split+.014,.39),door(split+.014,belt-.11),door(split-.014,belt-.11));
      }
      // Transverse roof bows and the darker sunroof are tessellated
      // together. Both halves meet at the centre of the raised crown.
      const inset=!van&&!truck&&id%3!==0;
      const cuts=[0,.23,.46,.5,.87,1];
      for(let i=1;i<cuts.length;i++){
        const a=cuts[i-1],b=cuts[i],tinted=inset&&(i===2||i===4);
        const ribbon=r=>[roofBow(a,side*r),roofBow(b,side*r)];
        panel(tinted?'autoGlass':'carPaint',tinted?glass:coat,ribbon(0),ribbon(.773));
        panel('carPaint',highlight,ribbon(.773),ribbon(1));
      }
      if(rail){
        const runner=(r,h)=>[p(topRear+.12,side*rw*r,h),p(topFront-.12,side*rw*r,h)];
        panel('smooth',trim,runner(.87,crown-.064),runner(.87,roofH));
        panel('smooth',metal,runner(.87,roofH),runner(.967,roofH));
        panel('carPaint',low,runner(.967,roofH),runner(.967,crown-.077));
      }
      // Lights wrap around the curved bumper, following the two actual
      // rings so neither lens sinks into the bonnet.
      for(const end of [-1,1]){
        const at=(t,h,lift)=>{
          const r=(h-.38)/(belt-.11-.38);
          const u=half-(end>0?.095:.08)*r;
          const corner=end>0?.69:.75;
          const bend=Math.max(0,(t-corner)/(1-corner));
          return p(end*(u+lift-(end>0?.32:.21)*bend),w*side*t+.006*side,h);
        };
        const lens=(a,b,c,lo,hi,lift=.009)=>quad('smooth',c,at(a,lo,lift),at(b,lo,lift),at(b,hi,lift),at(a,hi,lift));
        const hi=belt-.119,lo=hi-.138;
        lens(.37,end>0?.69:.75,end>0?light:tail,lo,hi);
        lens(end>0?.69:.75,.96,end>0?indicator:tail,lo+.023,hi);
        lens(0,.367,end>0?trim:low,.396,hi);
        lens(0,.18,light,.439,.536,.022);
        if(end>0)lens(0,.35,metal,.59,.616,.021);
      }
    }
    for(const end of [-1,1]){
      const t=end<0?0:1;
      for(const side of [-1,1]){
        const foot=r=>p(end<0?topRear:topFront,r*side*rw,crown-.069);
        quad('carPaint',coat,foot(0),foot(.773),roofBow(t,.773*side),roofBow(t,0));
        face('carPaint',coat,[foot(.773),foot(1),roofBow(t,.773*side)]);
      }
    }
    // Recess the inner tread, then expose a thin sidewall and alternating
    // machined spokes. Bottom centre of the tyre stays at road height.
    for(const side of [-1,1]){
      const radius=high||truck?.35:.309;
      for(const axle of [-len*.31,len*.306]){
        const ring=(track,r)=>Array.from({length:12},(_,i)=>{
          const a=i*Math.PI/6;
          return p(axle+r*Math.cos(a),track*side,radius+r*Math.sin(a));
        });
        const tread=ring(w+.033,radius),back=ring(w-.161,radius),hub=ring(w+.046,radius*.58);
        band(tread,back,'smooth',rubber);band(tread,hub,'smooth',rubber);
        const center=p(axle,(w+.058)*side,radius);
        for(let i=0;i<hub.length;i++)face('smooth',i%2?rim:metal,[center,hub[i],hub[(i+1)%12]]);
      }
    }
    return {shoulder,roofH,len,w};
  };
};
