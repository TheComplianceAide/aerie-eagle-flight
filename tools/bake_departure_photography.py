"""Build the high-resolution orthophotography used beneath the first flight and its canopy.
The camera windows are fixed in the site's map frame and independent of any camera at runtime.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from landscape_sources import FRAMES, SWISS_PHOTO, US_PHOTO, cache_file, image_check

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'game/ground'
SIZE = 2048
ALASKA = 'https://imagery.geoplatform.gov/iipp/rest/services/Aerial_Imagery/RGBI_post2000_USFS_R10_Alaska_multiRes_Public/ImageServer/exportImage'
QUEBEC = ('https://servicesmatriciels.mern.gouv.qc.ca/erdas-iws/ogc/wmts/'
          'Imagerie_Aeroportee_Forestiere_Historique/Inventaire_Ecoforestier_2022_2022_Inv_Ecofor_Cote-Nord_15cm_RVB/'
          'default/GoogleMapsCompatibleExt2:epsg:3857/')

def quebec(cache, box):
    from math import floor
    import rasterio
    from rasterio.transform import from_bounds, from_origin
    from rasterio.warp import reproject, transform_bounds, Resampling
    crs = 32619
    west, south, east, north = transform_bounds(crs, 3857, *box)
    extent = 20037508.342789244
    z = 18
    span = 2*extent/(2**z)
    xs = range(floor((extent+west)/span),floor((extent+east)/span)+1)
    ys = range(floor((extent-north)/span),floor((extent-south)/span)+1)
    canvas = np.zeros((len(ys)*256,len(xs)*256,3),dtype='u1')
    files=[]
    def tile(pos):
        x,y=pos
        url=f'{QUEBEC}{z}/{y}/{x}.png'
        key=f'quebec-{z}-{x}'
        cache_file(cache,key,str(y)+'.png',url,{},image_check)
        p=cache/(key+'-'+str(y)+'.png')
        with Image.open(p) as image:
            return x,y,np.asarray(image.convert('RGB')),json.loads(p.with_suffix('.png.json').read_text())
    with ThreadPoolExecutor(max_workers=4) as pool:
        for x,y,rgb,receipt in pool.map(tile,((x,y) for y in ys for x in xs)):
            row=(y-ys.start)*256;col=(x-xs.start)*256
            canvas[row:row+256,col:col+256]=rgb;files.append(receipt)
    rgb=np.zeros((SIZE,SIZE,3),dtype='u1')
    for c in range(3):
        reproject(canvas[:,:,c],rgb[:,:,c],src_crs=3857,src_transform=from_origin(-extent+xs.start*span,extent-ys.start*span,span/256,span/256),
                  dst_crs=crs,dst_transform=from_bounds(*box,SIZE,SIZE),resampling=Resampling.bilinear)
    return rgb,files

def bake(cache, region, station):
    x,z,width=station
    epsg,east,north,_=FRAMES[region]
    half=width/2
    box=(east+x-half,north-z-half,east+x+half,north-z+half)
    coords=','.join(format(n,'.2f') for n in box)
    if region=='labrador':
        rgb,source=quebec(cache,box)
    else:
        if region=='swiss':
            url=SWISS_PHOTO
            args=dict(SERVICE='WMS',REQUEST='GetMap',VERSION='1.1.1',LAYERS='ch.swisstopo.swissimage',STYLES='',
                      SRS='EPSG:2056',BBOX=coords,WIDTH=SIZE,HEIGHT=SIZE,FORMAT='image/jpeg')
        else:
            url=ALASKA if region=='alaska' else US_PHOTO
            args=dict(bbox=coords,bboxSR=epsg,imageSR=epsg,size=f'{SIZE},{SIZE}',adjustAspectRatio='false',f='image',
                      format='jpg',compressionQuality=98,interpolation='RSP_BilinearInterpolation',bandIds='0,1,2')
        cache_file(cache,region,'departure.jpg',url,args,image_check)
        p=cache/(region+'-departure.jpg')
        with Image.open(p) as im:rgb=np.asarray(im.convert('RGB'))
        source=json.loads(p.with_suffix('.jpg.json').read_text())
    # Reject missing tiles; water and ice are valid parts of a geographic photograph.
    if rgb.shape!=(SIZE,SIZE,3) or np.percentile(rgb,95)-np.percentile(rgb,5)<9:
        raise ValueError('Missing geographic photograph at '+region)
    # Store ungraded sRGB and a crown-scale estimate of local occlusion. Absolute
    # height is provided independently by the region's registered vegetation survey.
    f=rgb.astype('f4')/255
    y=f@np.array([.24,.61,.15],dtype='f4');broad=gaussian_filter(y,4.5/(width/SIZE))
    openness=np.clip(.54+1.22*(y-broad)/(broad+.084),.06,.97)
    plate=Image.fromarray(np.dstack((rgb,np.uint8(255*(.52+.47*openness)))),'RGBA')
    checks={}
    for sub,n in (('',2048),('touch',1024)):
        target=DEST/sub/(region+'-departure.webp')
        plate.resize((n,n),Image.Resampling.LANCZOS).save(target,'WEBP',quality=94,alpha_quality=94,method=4)
        checks[sub or 'desktop']=hashlib.sha256(target.read_bytes()).hexdigest()
    (cache/(region+'-receipt.json')).write_text(json.dumps(dict(window=station,source=source,desktopGroundSampleMetres=width/SIZE,sha256=checks),indent=2)+'\n')
    print(region,'ready',width/SIZE,flush=True)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('cache',type=Path);p.add_argument('regions',nargs='*');args=p.parse_args()
    args.cache.mkdir(exist_ok=True,parents=True)
    sites=json.loads((DEST/'departure-windows.json').read_text())
    with ThreadPoolExecutor(max_workers=4) as pool:
        jobs={r:pool.submit(bake,args.cache,r,sites[r]) for r in args.regions or sites}
        failures=[]
        for r,job in jobs.items():
            try:job.result()
            except (OSError,ValueError,RuntimeError) as e:
                print(r,'FAILED',e,flush=True);failures.append(r)
        if failures:raise SystemExit('Missing flight photography: '+', '.join(failures))
