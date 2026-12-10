// Required additions for a complete flight in the combined landscape renderer.
module.exports=function landscapeReviewAssets(region,touch){
  const preset={canyon:'desert',acadia:'coast',lofoten:'coast',labrador:'coast',yellowstone:'thermal',
    alaska:'conifer',crater:'conifer',yosemite:'conifer',swiss:'conifer'}[region]||'forest';
  const base='distant-scenery/'+region,device=touch?'-touch':'';
  return ['distant-scenery/approaches.json',base+'.bin',base+'.webp',base+'-slopes.webp',base+'-approach.webp',
    'approach-botany'+device+'.webp','approach-ground/'+preset+device+'.webp'];
};
