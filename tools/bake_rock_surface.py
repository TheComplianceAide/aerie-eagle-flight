"""Pack the measured colour, normal and relief of two CC0 rock surfaces in one tile each."""
import argparse
import hashlib
from io import BytesIO
from pathlib import Path

import numpy as np
import requests
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ("sandstone_cracks","rock_boulder_cracked")

def bake(asset,cache):
    response=requests.get("https://api.polyhaven.com/files/"+asset,timeout=25)
    response.raise_for_status()
    files=response.json()
    layers=[]
    for name in ("Diffuse","nor_gl","Displacement"):
        record=files[name]["1k"]["jpg"]
        path=cache/(asset+"-"+name+".jpg")
        if not path.exists() or hashlib.md5(path.read_bytes()).hexdigest()!=record["md5"]:
            response=requests.get(record["url"],timeout=(20,90))
            response.raise_for_status()
            if hashlib.md5(response.content).hexdigest()!=record["md5"]:raise ValueError("Changed source "+name)
            path.write_bytes(response.content)
        layers.append(np.asarray(Image.open(BytesIO(path.read_bytes())).convert("RGB"),dtype='f4')/255)
    albedo,normal,depth=layers
    tone=albedo@np.array([.24,.61,.15])
    tone=np.clip(.50+.87*(tone-np.median(tone))/(np.percentile(tone,95)-np.percentile(tone,5)+.08),.02,.98)
    h=depth[:,:,0]
    h=np.clip((h-np.percentile(h,2))/(np.percentile(h,98)-np.percentile(h,2)+.0001),0,1)
    # The alpha channel passes through a browser canvas, so reserve its upper
    # half for height. Premultiplication then retains >=7 bits for both normals.
    out=np.dstack([tone,normal[:,:,:2],.5+.5*h])
    im=Image.fromarray(np.uint8(np.clip(out,0,1)*255+.5))
    for tier,size in (('',768),('touch',320)):
        folder=ROOT/'game/flight-objects'/tier;folder.mkdir(exist_ok=True)
        im.resize((size,size),Image.Resampling.LANCZOS).save(folder/(asset+'.webp'),quality=92,alpha_quality=95,method=6)
    print(asset,flush=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache',type=Path);cache=parser.parse_args().cache;cache.mkdir(parents=True,exist_ok=True)
    for asset in ASSETS:bake(asset,cache)

