"""Restore photographic RGB inside the original surveyed rock/depth mask at Horseshoe Bend."""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
import requests
ROOT=Path(__file__).resolve().parents[1]
IMAGE='https://npgallery.nps.gov/GetAsset/aa4e55ce-aa2c-4c77-96da-08872c5e2c6d/proxylores.jpg'
DIGEST='eee12aa0ec7431163fbd88e872d71cedc416335af3b3a2b2876a794fcb9e516d'

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('photograph',type=Path);a=p.parse_args()
    if not a.photograph.is_file():
        response=requests.get(IMAGE,timeout=60);response.raise_for_status();a.photograph.write_bytes(response.content)
    if hashlib.sha256(a.photograph.read_bytes()).hexdigest()!=DIGEST:raise ValueError('The NPS photograph no longer matches the field-camera registration.')
    with Image.open(ROOT/'game/canyon-overlook-strata.webp') as img:original=np.array(img.convert('RGBA'))
    h=round((1-.333984)*len(original))
    with Image.open(a.photograph) as img:rgb=np.asarray(img.convert('RGB').resize((original.shape[1],h),Image.Resampling.LANCZOS),dtype='f4')/255
    depth=original[:h,:,3].copy()
    valid=(depth>=2)&(original[:h,:,2]>42)
    nearest=distance_transform_edt(~valid,return_distances=False,return_indices=True)
    rgb=rgb[tuple(nearest)]
    luma=rgb@np.array([.24,.61,.15],dtype='f4')
    broad=gaussian_filter(luma,30)
    # Reduce cast illumination while preserving the photographed stratal faces.
    gain=np.clip((.68*broad+.32*.44)/(broad+.004),.80,1.40)
    # The confidence comes from both the original registration and distance
    # to its boundary. Colour outside is padded to keep mip filters on the wall.
    confidence=(original[:h,:,2].astype('f4')/255)*np.clip(distance_transform_edt(valid)/77,0,1)
    plate=np.dstack((np.clip(rgb*gain[:,:,None],0,1),confidence))
    Image.fromarray(np.uint8(np.clip(plate,0,1)*255+.5)).resize((1500,999),Image.Resampling.LANCZOS).save(
        ROOT/'game/ground/canyon-overlook.webp',quality=96,alpha_quality=99,exact=True,method=5)
    print(int(valid.sum()),'registered sandstone pixels')
if __name__=='__main__':main()
