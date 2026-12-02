"""Recover the shape and outer edge of stands close to the flight from WRI/Meta canopy heights."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import argparse
import json
import numpy as np
from PIL import Image
import rasterio
from scipy.ndimage import gaussian_filter, maximum_filter, map_coordinates
from bake_forest_relief import read_panel

ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/'game/ground'

def bake(cache,region,station):
    x,z,span=station
    box=[int(x-span/2),int(z-span/2),int(x+span/2),int(z+span/2)]
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',GDAL_HTTP_TIMEOUT=40,GDAL_HTTP_MAX_RETRY=2):
        chm,sources=read_panel(region,box,1024,cache)
    source=np.where(chm==255,0,chm).astype('f4')
    coverage=gaussian_filter((source>=4).astype('f4'),3.2/(span/1024))
    # Isolated returns can be buildings or steep bare rock. Preserve gaps rather
    # than spanning from one treetop to the next across an opening.
    near=gaussian_filter(source,.85);peak=maximum_filter(near,5)
    record={'region':region,'window':station,'catalog':'https://registry.opendata.aws/dataforgood-fb-forestsv2/','inputs':sources,'valid':int(np.sum(chm!=255)),'tiers':{}}
    for sub,n in (('',321),('touch',193)):
        y,x=np.meshgrid(np.linspace(0,1023,n),np.linspace(0,1023,n),indexing='ij')
        def sample(f):return map_coordinates(f,[y,x],order=1,prefilter=False)
        h=sample(near*.82+peak*.18)
        closed=sample(coverage)
        occupied=(h>=4)&(closed>.41)
        data=np.zeros((n,n,3),dtype='u1')
        data[:,:,0]=np.uint8(np.clip(h*3,0,255)+.5)
        data[:,:,1]=np.uint8(np.clip(closed*255,0,255)+.5)
        data[:,:,2]=np.where(occupied,255,0)
        target=DATA/sub/(region+'-crowns.png')
        Image.fromarray(data).save(target,optimize=True)
        record['tiers'][sub or 'desktop']={'width':n,'usableSamples':int(occupied.sum())}
    (cache/(region+'-crown-receipt.json')).write_text(json.dumps(record,indent=2)+'\n')
    print(region,record['tiers'],flush=True)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('cache',type=Path);p.add_argument('regions',nargs='*');a=p.parse_args()
    a.cache.mkdir(exist_ok=True,parents=True)
    sites=json.loads((DATA/'departure-windows.json').read_text())
    # The registered wooded shore of Moskenes is southeast of the mountain launch.
    sites['lofoten']=[840,2640,1536]
    sites.pop('canyon')  # Steep bare walls create false tree returns at Horseshoe Bend.
    with ThreadPoolExecutor(max_workers=4) as pool:
        jobs={r:pool.submit(bake,a.cache,r,sites[r]) for r in a.regions or sites}
        for job in jobs.values():job.result()
