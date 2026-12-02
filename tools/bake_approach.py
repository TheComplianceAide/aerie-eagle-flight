"""Metre-scale photography of the ground and canopy around the principal approaches."""
import argparse
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from landscape_sources import FRAMES, US_PHOTO, SWISS_PHOTO, cache_file, image_check

GAME=Path(__file__).resolve().parents[1]/"game"
# Local east/south station and half-width in metres. Water and settlement are
# retained in the source photograph; their own game surfaces remain on top.
SITES={"acadia":(120,380,1350),"canyon":(-360,-20,1425),"crater":(-2910,1140,1675),
       "dixville":(-230,125,1300),"moosehead":(760,-260,1400),"surry":(-400,-2240,1350),
       "swiss":(360,120,1280),"winnipesaukee":(1110,7060,1420),
       "yellowstone":(-350,-260,1350),"yosemite":(-3500,1280,1720)}

def bake(cache,region):
    x,z,half=SITES[region];crs,cx,cy,_=FRAMES[region]
    bbox=','.join(str(n) for n in (cx+x-half,cy-z-half,cx+x+half,cy-z+half))
    size=2048
    if region=="swiss":
        url=SWISS_PHOTO
        args=dict(SERVICE="WMS",REQUEST="GetMap",VERSION="1.1.1",LAYERS="ch.swisstopo.swissimage",STYLES="",
                  SRS="EPSG:2056",BBOX=bbox,WIDTH=size,HEIGHT=size,FORMAT="image/jpeg")
    else:
        url=US_PHOTO
        args=dict(bbox=bbox,bboxSR=crs,imageSR=crs,size=f"{size},{size}",adjustAspectRatio="false",format="jpg",
                  f="image",bandIds="0,1,2",compressionQuality=96,interpolation="RSP_BilinearInterpolation")
    cache_file(cache,region,"approach.jpg",url,args,image_check)
    input_file=cache/(region+"-approach.jpg")
    with Image.open(input_file) as source: rgb=np.asarray(source.convert("RGB"),dtype="f4")/255
    y=rgb@np.array([.24,.61,.15],dtype="f4");broad=gaussian_filter(y,14)
    # Recorded crown tops and open ground approach the light differently from
    # the shaded spaces between them. This is optical relative relief, in
    # normalized units, not a measurement of individual tree height.
    crown=np.clip(.48+.78*(y-broad)/(broad+.085),.10,.93)
    # Some NAIP mosaics have blue shadows. Keep actual local variation while
    # allowing the world's sky and direct sunlight to determine broad colour.
    colour=rgb*(1.+.13*(1.-broad))[:,:,None]
    packing=np.uint8(np.clip(np.dstack((colour,.42+.56*crown)),0,1)*255+.5)
    image=Image.fromarray(packing);hashes={}
    for sub,n in (("",1536),("touch",768)):
        out=GAME/"landscape"/sub/(region+"-approach.webp")
        image.resize((n,n),Image.Resampling.LANCZOS).save(out,"WEBP",quality=90,method=4,alpha_quality=98)
        hashes[sub or "desktop"]=hashlib.sha256(out.read_bytes()).hexdigest()
    result={"station":[x,z],"halfWidthM":half,"source":json.loads(input_file.with_suffix(".jpg.json").read_text()),"delivery":hashes}
    (cache/(region+"-approach-receipt.json")).write_text(json.dumps(result,indent=2))
    print(region,round(half*2/1536,2),"metres per delivered pixel",flush=True)

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("cache",type=Path);args=parser.parse_args()
    with ThreadPoolExecutor(max_workers=3) as pool:list(pool.map(lambda region:bake(args.cache,region),SITES))
