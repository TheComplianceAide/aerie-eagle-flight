"""Build the geographic photograph, terrain illumination, and flight-scale material samples."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image
import rasterio
from scipy.ndimage import gaussian_filter, distance_transform_edt, shift

from landscape_sources import FRAMES
from landscape_oblique import capture, REFERENCES

GAME=Path(__file__).resolve().parents[1]/"game"
# Bearings use Aerie's east/south frame and the daylight or moonlight of each world.
LIGHT = {
    "acadia":(31,15), "canyon":(139.4,13.1), "crater":(-70,8), "dixville":(7.5,8.5),
    "labrador":(-84,15.5), "lofoten":(-115,4.3), "moosehead":(-84,15.5),
    "surry":(167,19), "winnipesaukee":(-112,4.2), "yosemite":(157,12.4),
    "swiss":(155.5,15.8), "alaska":(-132.2,17.8), "yellowstone":(-161.3,10.6)
}
WEIGHTS=np.array([.24,.61,.15],dtype="f4")

def atlas_photo(world,size):
    # The two Sentinel mosaics use the same origin but different surveyed spans.
    data=(GAME/f"atlas-{world}-survey.js").read_text()
    import re
    half=int(re.search(r'"half":(\d+)',data).group(1))
    far=int(re.search(r'"farHalf":(\d+)',data).group(1))
    _,_,_,(left,top,right,bottom)=FRAMES[world]
    x=left+(np.arange(size,dtype="f4")+.5)*(right-left)/size
    z=top+(np.arange(size,dtype="f4")+.5)*(bottom-top)/size
    cover=np.clip((half-np.maximum(abs(x)[None,:],abs(z)[:,None]))/120,0,1)[:,:,None]
    def panel(file,span):
        with Image.open(GAME/file) as im:
            box=((left/span+.5)*im.width,(top/span+.5)*im.height,(right/span+.5)*im.width,(bottom/span+.5)*im.height)
            out=im.convert("RGB").transform((size,size),Image.Transform.EXTENT,box,Image.Resampling.BILINEAR)
            return np.asarray(out,dtype="f4")/255
    return cover*panel(f"atlas-{world}-photo.webp",2*half)+(1-cover)*panel(f"atlas-{world}-ranges.webp",2*far)

def source_photo(cache,world,size):
    path=cache/(world+"-photo.jpg")
    if path.exists():
        with Image.open(path) as im: return np.asarray(im.convert("RGB").resize((size,size),Image.Resampling.LANCZOS),dtype="f4")/255
    if world=="alaska":
        photo=Image.new("RGB",(size,size));t=size//4
        for row in range(4):
            for col in range(4):
                with Image.open(GAME/f"alaska-ridge-{row}-{col}.webp") as im:
                    cell=im.convert("RGB").crop((1,1,im.width-1,im.height-1)).resize((t,t),Image.Resampling.LANCZOS)
                    photo.paste(cell,(col*t,row*t))
        return np.asarray(photo,dtype="f4")/255
    return atlas_photo(world,size)

def illumination(h,dx,dz,bearing,altitude):
    z,x=np.gradient(gaussian_filter(h,.65),dz,dx)
    length=np.sqrt(x*x+z*z+1)
    az,el=np.radians([bearing,altitude]);sx,sz=np.cos(az),np.sin(az)
    direct=np.clip((np.sin(el)-np.cos(el)*(sx*x+sz*z))/length,0,1)
    def horizon(ax,az,distances):
        maximum=np.zeros_like(h)
        for distance in distances:
            neighbor=shift(h,(-az*distance/dz,-ax*distance/dx),order=1,mode="nearest",prefilter=False)
            maximum=np.maximum(maximum,(neighbor-h)/distance)
        return maximum
    # Terrain intercepts the direct beam. Diffuse skylight reaches open ridges
    # from a wider hemisphere than coves or gullies.
    sun_horizon=horizon(sx,sz,(20,50,100,200,400,800,1500,2600,4300))
    visible=np.clip((np.tan(el)-sun_horizon+.05)/.12,0,1)
    occlusion=np.zeros_like(h)
    for angle in np.arange(0,2*np.pi,np.pi/4):
        occlusion+=np.arctan(horizon(np.cos(angle),np.sin(angle),(28,90,300,850)))/(np.pi/2*8)
    convex=np.clip((h-gaussian_filter(h,4.,mode="nearest"))/(3.+.35*min(dx,dz)),-1,1)
    broad=np.clip((h-gaussian_filter(h,15.,mode="nearest"))/(8.+min(dx,dz)),-1,1)
    # Backlit rock still shows the orientation of its facets in skylight.
    lateral=np.clip((.36+.58*sx*x+.58*sz*z)/length,-.65,.8)
    return np.clip(.36+.18/length+.40*direct*(.16+.84*visible)-.42*occlusion+.15*convex+.09*broad+.14*lateral,.04,.99)

def material_tiles(size):
    # The federal El Capitan frame supplies ledges and fracture spacing on a real
    # wall. Kineo is a NAIP forest stand. The remaining CC0 scans describe open
    # heath and loose gravel. Geographic colour stays with each destination.
    with Image.open(GAME/"atlas-yosemite-west-face.webp") as im:
        rock=im.convert("RGB").crop((520,790,980,1500))
    with Image.open(GAME/"landform-kineo-aerial.webp") as im:
        crown=im.convert("RGB").crop((100,320,475,695))
    with Image.open(GAME/"field-ground-scans.webp") as im:
        # Native gallery uses bottom-left UV origin. Tiles 8 and 13.
        heath=im.convert("RGB").crop((8,520,504,1016))
        gravel=im.convert("RGB").crop((520,8,1016,504))
    result=[]
    for image in (rock,crown,heath,gravel):
        lum=np.asarray(image.resize((size,size),Image.Resampling.LANCZOS),dtype="f4")/255@WEIGHTS
        broad=gaussian_filter(lum,max(3,size*.085))
        contrast=np.log((lum+.045)/(broad+.045))
        contrast/=max(.075,np.std(contrast))
        # The three channels hold different spatial scales of the actual photo.
        detail=contrast-gaussian_filter(contrast,max(1,size*.012))
        wide=gaussian_filter(contrast,max(1,size*.014))
        grain=np.stack((.5+.176*contrast,.5+.22*detail,.5+.235*wide),axis=2)
        result.append(Image.fromarray(np.uint8(np.clip(grain,0,1)*255)).convert("RGBA"))
    return result

def bake(cache,world,size,tiles):
    _,_,_,(left,top,right,bottom)=FRAMES[world]
    photo=source_photo(cache,world,size)
    with rasterio.open(cache/(world+"-dem.tif")) as ds:
        field=ds.read(1,out_shape=(size,size),masked=True).astype("f4")
    h=np.asarray(field.filled(np.nan));good=np.isfinite(h)&(h>-600)&(h<9000)
    if np.mean(good)<.22: raise ValueError(f"Too little usable elevation in {world}: {np.mean(good):.1%}")
    if not np.all(good):
        _,idx=distance_transform_edt(~good,return_indices=True)
        h=h[tuple(idx)]
    exposure=illumination(h,(right-left)/size,(bottom-top)/size,*LIGHT[world])
    y=photo@WEIGHTS
    local=gaussian_filter(y,14,mode="nearest")
    # Recover colour and detail in aerial shadows without flattening individual
    # bright trees, snow or ground markings. Preserve the geographic texture.
    lifted=.48*local+.52*np.sqrt(np.maximum(local,0))*.88
    adjusted=lifted*np.clip((y+.026)/(local+.026),.32,2.5)**.87
    chroma=(photo+.02)/(y[:,:,None]+.02)
    reflectance=np.clip(adjusted[:,:,None]*(.16+.84*chroma),0,1)
    tile=size//4
    field_record={}
    extra=size*3//8 if world in REFERENCES else 0
    sheet=Image.new("RGBA",(size,size+tile+extra))
    for i,sample in enumerate(tiles): sheet.paste(sample,(i*tile,size))
    if extra:
        xx=left+(np.arange(size,dtype="f4")+.5)*(right-left)/size
        zz=top+(np.arange(size,dtype="f4")+.5)*(bottom-top)/size
        field,colour,weight,field_record=capture(cache,world,xx[None,:],zz[:,None],h,size)
        reflectance+=(colour-reflectance)*(.92*weight[:,:,None])
        sheet.paste(field,(0,size+tile))
    # Keep alpha above 0.4 to preserve sufficient RGB precision in image decoders.
    surface=Image.fromarray(np.uint8(np.clip(np.dstack((reflectance,.40+.59*exposure)),0,1)*255+.5))
    sheet.paste(surface,(0,0))
    for small in (False,True):
        out=GAME/"landscape"/("touch" if small else "")/(world+".webp");out.parent.mkdir(parents=True,exist_ok=True)
        delivery=sheet.resize((size//2,sheet.height//2),Image.Resampling.LANCZOS) if small else sheet
        delivery.save(out,"WEBP",quality=86 if small else 90,method=4,alpha_quality=92)
    return {"world":world,"epsg":FRAMES[world][0],"origin":FRAMES[world][1:3],"bounds":[left,top,right,bottom],
            "validElevationPercent":round(float(good.mean()*100),2),
            "sources":{path.name:json.loads(path.read_text()) for path in sorted(cache.glob(world+"-*.*.json"))},
            "fieldPhotograph":field_record,"packSha256":hashlib.sha256((GAME/"landscape"/(world+".webp")).read_bytes()).hexdigest()}

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache",type=Path);parser.add_argument("worlds",nargs="*")
    args=parser.parse_args()
    size=2048;tiles=material_tiles(size//4)
    for world in (args.worlds or FRAMES):
        record=bake(args.cache,world,size,tiles)
        (args.cache/(world+"-receipt.json")).write_text(json.dumps(record,indent=2),encoding="utf8")
        print(world,record["validElevationPercent"],record["packSha256"][:10],flush=True)
