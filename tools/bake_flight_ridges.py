"""Resample the three alpine bare-earth records at native game coordinates."""
import argparse
import base64
import gzip
import json
from pathlib import Path
import re

import numpy as np
import rasterio
from scipy.ndimage import map_coordinates
from landscape_sources import FRAMES

GAME=Path(__file__).resolve().parents[1]/"game"
WORLDS=("lofoten","yosemite","crater")

def bake(folder,region):
    data=(GAME/f"atlas-{region}-survey.js").read_text()
    half=float(re.search(r'"half":([\d.]+)',data).group(1))
    old=np.frombuffer(base64.b64decode(re.search(r'"terrain":"([A-Za-z0-9+/=]+)"',data).group(1)),dtype="<i2")
    n=round(np.sqrt(old.size));old=old.reshape(n,n)*.25
    _,cx,cy,(left,top,right,bottom)=FRAMES[region]
    side=1025
    z,x=np.meshgrid(np.linspace(-half,half,side),np.linspace(-half,half,side),indexing="ij")
    with rasterio.open(folder/(region+"-dem.tif")) as ds:
        v=(ds.transform.f-(cy-z))/(-ds.transform.e)-.5
        u=((cx+x)-ds.transform.c)/ds.transform.a-.5
        survey=map_coordinates(ds.read(1),[v,u],order=1,mode="nearest")
    original=map_coordinates(old,[(z/(2*half)+.5)*(n-1),(x/(2*half)+.5)*(n-1)],order=1,mode="nearest")
    valid=np.isfinite(survey)&(survey>-500)&(survey<9000)
    if np.mean(valid)<.97: raise ValueError(region+" elevations do not overlap the existing terrain")
    diff=survey-original
    land=valid&(survey>({"lofoten":8,"yosemite":800,"crater":1885}[region]))
    delta=np.percentile(diff[land],[5,50,95]);print(region,"previous grid",n,"new",side,"difference P05/P50/P95 metres",delta,flush=True)
    if abs(delta[1])>6: raise ValueError(region+" vertical registration needs review")
    quarter=np.rint(np.where(valid,survey,original)*4).astype("<i2")
    packed=quarter.copy()
    packed[:,1:]=np.diff(quarter,axis=1)
    output=GAME/"landscape"/(region+"-ridges.bin")
    output.write_bytes(gzip.compress(packed.tobytes(),compresslevel=9,mtime=0))
    (folder/(region+"-ridges.json")).write_text(json.dumps({"world":region,"previousGrid":n,"newGrid":side,"halfSpanM":half,
        "spacingM":2*half/(side-1),"differencePercentilesM":delta.tolist(),"bytes":output.stat().st_size},indent=2),encoding="utf8")

if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument("cache",type=Path);args=ap.parse_args()
    for world in WORLDS:bake(args.cache,world)
