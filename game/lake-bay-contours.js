// Each survey replaces only the portions of the chart for which imagery
// provides a measured wet/dry boundary. Both aircraft contact and lake
// triangulation consume the same corrected chart.
window.aerieLakeBankSites={
  moosehead:['spencer','lily','rockwood'],
  winnipesaukee:['meredith','wolfeboro','hesky','diamond','sleepers']
};
window.refineLakeBays=function(region,survey){
  if(survey.baysMapped)return;
  const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
  for(const run of window.aerieLakeBankRuns[region]||[]){
    const ring=run.ring?survey.shoreHoles[run.ring-1]:survey.shore;
    const first=ring.findIndex(p=>same(p,run.start)),end=ring.findIndex(p=>same(p,run.end));
    if(first<0||end<0)continue;
    const points=[];
    for(let i=0;i<run.points.length;i+=2)points.push([run.points[i]/5,run.points[i+1]/5]);
    if(run.closed)ring.splice(0,ring.length,run.start,...points);
    else if(first<end)ring.splice(first+1,end-first-1,...points);
    else{
      ring.splice(first+1,ring.length-first-1,...points);
      ring.splice(0,end);
    }
  }
  if(region==='moosehead'){
    window.fitRockwoodLanding(survey);
    // The quadrilateral off Kineo is open water in both aerial surveys.
    // Even its highest sample is below the lake plane. Finish all numbered
    // shoreline edits before removing it from the contact and water meshes.
    const submerged=[[1277,-650],[1283,-628],[1252,-631],[1260,-649]];
    survey.chartIslands=survey.shoreHoles;
    survey.shoreHoles=survey.chartIslands.filter(ring=>
      ring.length!==4||!submerged.every(point=>ring.some(p=>same(p,point))));
  }
  survey.baysMapped=true;
};
