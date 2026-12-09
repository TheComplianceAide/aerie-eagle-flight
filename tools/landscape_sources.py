"""Acquire public, co-registered imagery and relief for Aerie. No services are contacted during play."""
from concurrent.futures import ThreadPoolExecutor, as_completed
from io import BytesIO
from pathlib import Path
import argparse
import hashlib
import json
import math
import time

import numpy as np
from PIL import Image
import rasterio
from rasterio.io import MemoryFile
from rasterio.transform import from_bounds
from rasterio.warp import reproject, Resampling, transform_bounds
import requests

# Site frame: easting/northing at (0,0), then west/north/east/south in world metres.
# Positive game Z points south. Include the actual departures, not just the map centre.
FRAMES = {
    "acadia": (32619,564651,4907768,(-4800,-4800,4800,4800)),
    "alaska": (32608,526511,6477009,(-7200,-7200,7200,7200)),
    "canyon": (32612,454517,4081578,(-3500,-3500,3500,3500)),
    "crater": (32610,571464,4755190,(-7400,-7100,7500,7150)),
    "dixville": (32619,318030,4970779,(-4400,-4400,4400,4400)),
    "labrador": (32619,535259,5621856,(-4800,-4800,4800,4800)),
    "lofoten": (25833,417891.40852244536,7541045.9268330615,(-6500,-6500,6500,6500)),
    "moosehead": (32619,442772,5060090,(-9300,-8800,18200,12400)),
    "surry": (32618,720171,4761465,(-9200,-6600,6600,9400)),
    "swiss": (2056,2622000,1150000,(-5000,-5000,5000,5000)),
    "winnipesaukee": (32619,314043,4827803,(-17700,-10400,12200,8400)),
    "yellowstone": (32612,514000,4923000,(-6200,-12200,6200,6300)),
    "yosemite": (32611,268678,4179436,(-6100,-5900,6100,5900))
}
US_ELEVATION = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage"
US_PHOTO = "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage"
NORWAY_ELEVATION = "https://hoydedata.no/arcgis/rest/services/DTM/ImageServer/exportImage"
SWISS_PHOTO = "https://wms.geo.admin.ch/"

def coordinates(world):
    crs,east,north,(left,top,right,bottom) = FRAMES[world]
    return crs,(east+left,north-bottom,east+right,north-top)

def request(url, params, check):
    for attempt in range(3):
        try:
            response = requests.get(url,params=params,headers={"User-Agent":"Aerie public terrain builder/1.0"},timeout=(18,105))
            response.raise_for_status()
            check(response.content)
            return response
        except (requests.RequestException, OSError, ValueError) as error:
            if attempt == 2:
                raise RuntimeError(f"{url} failed: {error}") from error
            time.sleep(1.5 * (attempt + 1))

def image_check(data):
    with Image.open(BytesIO(data)) as img:
        img.verify()

def dem_check(data):
    with MemoryFile(data) as mem, mem.open() as dataset:
        if dataset.count != 1 or dataset.width < 32 or dataset.dtypes[0] != "float32":
            raise ValueError(f"Expected float elevations, got {dataset.dtypes}")

def cache_file(folder, world, name, url, params, check):
    dest = folder / (world+"-"+name)
    info = dest.with_suffix(dest.suffix+".json")
    if dest.exists() and info.exists():
        check(dest.read_bytes())
        return
    response = request(url,params,check)
    dest.write_bytes(response.content)
    info.write_text(json.dumps({"url":response.url,"sha256":hashlib.sha256(response.content).hexdigest()},indent=2),encoding="utf8")

def copernicus(folder, world, size):
    dest = folder/(world+"-dem.tif")
    if dest.exists() and dest.with_suffix(".tif.json").exists():
        return
    crs,bounds = coordinates(world)
    lon0,lat0,lon1,lat1=transform_bounds(crs,4326,*bounds)
    elev=np.full((size,size),-9999,np.float32)
    urls=[]
    for lat in range(math.floor(lat0),math.floor(lat1)+1):
        for lon in range(math.floor(lon0),math.floor(lon1)+1):
            tile = f"Copernicus_DSM_COG_10_{'N' if lat>=0 else 'S'}{abs(lat):02d}_00_{'E' if lon>=0 else 'W'}{abs(lon):03d}_00_DEM"
            url = "https://copernicus-dem-30m.s3.amazonaws.com/"+tile+"/"+tile+".tif"
            local=folder/(tile+".tif")
            if not local.exists():
                answer=requests.get(url,timeout=(20,120));answer.raise_for_status();local.write_bytes(answer.content)
            with rasterio.open(local) as ds:
                reproject(rasterio.band(ds,1),elev,dst_transform=from_bounds(*bounds,size,size),dst_crs=crs,dst_nodata=-9999,
                          init_dest_nodata=False,resampling=Resampling.bilinear)
            urls.append({"url":url,"sha256":hashlib.sha256(local.read_bytes()).hexdigest()})
    if np.mean(elev>-9990)<.98:
        raise ValueError(f"Incomplete terrain coverage in {world}")
    with rasterio.open(dest,"w",driver="GTiff",width=size,height=size,count=1,dtype="float32",crs=crs,
                       transform=from_bounds(*bounds,size,size),nodata=-9999,compress="deflate") as out:
        out.write(elev,1)
    dest.with_suffix(".tif.json").write_text(json.dumps({"inputs":urls,"sha256":hashlib.sha256(dest.read_bytes()).hexdigest()},indent=2),encoding="utf8")

def acquire(folder, world, source, size):
    crs,bounds=coordinates(world)
    bbox=",".join(f"{v:.3f}" for v in bounds)
    arguments={"bbox":bbox,"bboxSR":crs,"imageSR":crs,"size":f"{size},{size}","adjustAspectRatio":"false","f":"image"}
    if source=="dem":
        if world in ("swiss","labrador"):
            copernicus(folder,world,size)
        else:
            url=NORWAY_ELEVATION if world=="lofoten" else US_ELEVATION
            arguments.update(format="tiff",pixelType="F32",interpolation="RSP_BilinearInterpolation")
            if world!="lofoten":
                arguments["renderingRule"]='{"rasterFunction":"None"}'
            cache_file(folder,world,"dem.tif",url,arguments,dem_check)
    elif world=="swiss":
        arguments={"SERVICE":"WMS","REQUEST":"GetMap","VERSION":"1.1.1","LAYERS":"ch.swisstopo.swissimage",
                   "STYLES":"","SRS":"EPSG:2056","BBOX":bbox,"WIDTH":size,"HEIGHT":size,"FORMAT":"image/jpeg"}
        cache_file(folder,world,"photo.jpg",SWISS_PHOTO,arguments,image_check)
    elif world not in ("lofoten","labrador","alaska"):
        arguments.update(format="jpg",bandIds="0,1,2",compressionQuality=96,interpolation="RSP_BilinearInterpolation")
        cache_file(folder,world,"photo.jpg",US_PHOTO,arguments,image_check)
    print(world,source,"ready",flush=True)

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache",type=Path)
    parser.add_argument("worlds",nargs="*")
    parser.add_argument("--size",type=int,default=2048)
    args=parser.parse_args()
    args.cache.mkdir(parents=True,exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures=[pool.submit(acquire,args.cache,world,kind,args.size) for world in (args.worlds or FRAMES) for kind in ("dem","photo")]
        errors=[]
        for f in as_completed(futures):
            try: f.result()
            except Exception as error:
                errors.append(str(error)); print("SOURCE ERROR",error,flush=True)
        if errors: raise SystemExit(f"{len(errors)} source downloads failed.")
