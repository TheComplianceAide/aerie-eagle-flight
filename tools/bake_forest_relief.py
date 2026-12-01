"""Bake the modeled top of the real canopy at the same coordinates as the aerial photographs."""
import argparse
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

import numpy as np
import rasterio
import requests
from PIL import Image
from rasterio.enums import Resampling
from rasterio.transform import from_bounds
from rasterio.vrt import WarpedVRT
from rasterio.warp import transform_bounds
from scipy.ndimage import distance_transform_edt, gaussian_filter, shift

from bake_approach import SITES
from bake_landscape import LIGHT
from bake_spectral_geodata import CHM_ROOT, quadkeys
from landscape_sources import FRAMES

GAME = Path(__file__).resolve().parents[1] / 'game'
SOURCE = 'https://registry.opendata.aws/dataforgood-fb-forestsv2/'


def read_panel(region, bounds, size, cache):
    crs, east, north, _ = FRAMES[region]
    left, top, right, bottom = bounds
    geo_bounds = east + left, north - bottom, east + right, north - top
    transform = from_bounds(*geo_bounds, size, size)
    rect = transform_bounds(crs, 4326, *geo_bounds, densify_pts=21)
    label = region + '-' + '-'.join(str(n) for n in bounds) + '-' + str(size)
    dest = cache / (label + '.npz')
    meta = cache / (label + '.json')
    if dest.exists() and meta.exists():
        with np.load(dest) as data:
            return data['height'], json.loads(meta.read_text())

    field = np.full((size, size), 255, dtype=np.uint8)
    files = []
    for key in quadkeys(rect):
        url = f'{CHM_ROOT}/chm/{key}.tif'
        header = requests.head(url, timeout=25)
        if header.status_code == 404:
            files.append({'url':url, 'status':404})
            continue
        header.raise_for_status()
        # Read only intersecting COG blocks, using the overviews for the regional field.
        with rasterio.open(url) as ds, WarpedVRT(ds, crs=f'EPSG:{crs}', transform=transform,
                width=size, height=size, src_nodata=255, nodata=255, resampling=Resampling.bilinear) as window:
            values = window.read(1)
        valid = values != 255
        field[valid] = values[valid]
        files.append({'url':url, 'etag':header.headers.get('ETag', '').strip('"'),
                      'observationMetadata':f'{CHM_ROOT}/metadata/{key}.geojson'})
    np.savez_compressed(dest, height=field)
    meta.write_text(json.dumps(files, indent=2))
    return field, files


def ground_panel(region, bounds, size, terrain_cache):
    crs,east,north,_=FRAMES[region]
    left,top,right,bottom=bounds
    transform=from_bounds(east+left,north-bottom,east+right,north-top,size,size)
    file=terrain_cache/(region+'-dem.tif')
    with rasterio.open(file) as source, WarpedVRT(source,crs=f'EPSG:{crs}',transform=transform,
            width=size,height=size,resampling=Resampling.bilinear) as window:
        ground=window.read(1,masked=True).astype('f4').filled(np.nan)
    valid=np.isfinite(ground)&(ground>-600)&(ground<9000)
    if not valid.any():raise ValueError('Missing ground survey for '+region)
    if not valid.all():
        nearest=distance_transform_edt(~valid,return_distances=False,return_indices=True)
        ground=ground[tuple(nearest)]
    return ground


def encode(region, height, bounds, ground):
    left, top, right, bottom = bounds
    size = height.shape[0]
    dx, dz = (right-left)/size, (bottom-top)/size
    valid = height != 255
    h = np.where(valid, height, 0).astype('f4')
    crowns = np.clip((h - 2.5) / 5., 0, 1)
    closure = gaussian_filter(crowns, (max(.60, 11/dz), max(.60, 11/dx)))
    az, el = np.radians(LIGHT[region])
    horizon = np.zeros_like(h)
    shade = np.zeros_like(h)
    for metres in (4, 8, 14, 22, 32, 46, 64, 88, 119, 157, 200):
        offset = (-metres*np.sin(az)/dz,-metres*np.cos(az)/dx)
        neighbour = shift(h, offset,
                          order=1, mode='nearest', prefilter=False)
        rise=shift(ground,offset,order=1,mode='nearest',prefilter=False)-ground
        horizon=np.maximum(horizon,(rise+neighbour-h)/metres)
        # Follow the light ray from the floor. A crown can shade an open
        # clearing downhill; bare terrain gets its own existing shadow model.
        clearance=neighbour+rise-metres*np.tan(el)
        shade=np.maximum(shade,np.clip((neighbour-2)/6,0,1)*np.clip((clearance+1.5)/(4.+.025*metres),0,1))
    sky = np.clip(.80 + .025*(h-gaussian_filter(h, (max(.8,14/dz), max(.8,14/dx)))), .14, 1)
    sunlight = np.clip((np.tan(el) - horizon + .10) / .32, 0, 1)
    exposure = .58*sky + .42*sunlight
    transmission=1.-np.maximum(gaussian_filter(shade,.58),.82*crowns)
    pixels = np.stack((h, 255*closure, 255*exposure, 150+105*transmission), axis=-1)
    pixels[~valid] = (0,0,0,255)
    return Image.fromarray(np.rint(pixels).astype(np.uint8)), {
        'size':size, 'bounds':list(bounds), 'metresPerPixel':[dx,dz],
        'validPixels':int(valid.sum()), 'pixelsOverFourMetres':int((valid & (height>4)).sum()),
        'maximumHeightM':int(h.max())}


def bake(cache, terrain_cache, region):
    bounds = FRAMES[region][3]
    size = 1024
    rows = [bounds]
    if region in SITES:
        x,z,r = SITES[region]
        rows.append((x-r,z-r,x+r,z+r))
    sheet = Image.new('RGBA', (size, size*len(rows)))
    result = {'world':region, 'catalog':SOURCE, 'accessed':str(date.today()), 'panels':[]}
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_TIMEOUT=30,
                      GDAL_HTTP_MAX_RETRY=3, GDAL_HTTP_RETRY_DELAY=1):
        for i, rect in enumerate(rows):
            heights, sources = read_panel(region, rect, size, cache)
            ground=ground_panel(region,rect,size,terrain_cache)
            image, info = encode(region, heights, rect, ground)
            sheet.paste(image, (0, i*size))
            info['files'] = sources
            result['panels'].append(info)
    for tier, side in [('desktop',size),('touch',size//2)]:
        folder = GAME/'landscape'/('touch' if tier=='touch' else '')
        file = folder/(region+'-forest.webp')
        sheet.resize((side, side*len(rows)), Image.Resampling.BOX).save(file, 'WEBP', lossless=True, method=4)
        result[tier] = {'sha256':hashlib.sha256(file.read_bytes()).hexdigest(), 'bytes':file.stat().st_size}
    result['groundSurvey']=json.loads((terrain_cache/(region+'-dem.tif.json')).read_text())
    (cache/(region+'-forest.json')).write_text(json.dumps(result, indent=2))
    print(region, 'forest', [(p['validPixels'],p['pixelsOverFourMetres']) for p in result['panels']],flush=True)


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache', type=Path)
    parser.add_argument('worlds', nargs='*')
    parser.add_argument('--terrain-cache',type=Path,help='DEM cache from landscape_sources.py, required for baking')
    parser.add_argument('--record-only',action='store_true',help='Write the combined provenance from the completed regional bakes')
    args=parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    if not args.record_only:
        if not args.terrain_cache:parser.error('--terrain-cache is required when baking the canopy shadows')
        with ThreadPoolExecutor(max_workers=3) as pool:
            list(pool.map(lambda name:bake(args.cache,args.terrain_cache,name), args.worlds or sorted(FRAMES)))
    if not args.worlds or set(args.worlds)==set(FRAMES):
        records={region:json.loads((args.cache/(region+'-forest.json')).read_text()) for region in sorted(FRAMES)}
        for region,item in records.items():
            for tier,sub in [('desktop',''),('touch','touch')]:
                shipped=GAME/'landscape'/sub/(region+'-forest.webp')
                if hashlib.sha256(shipped.read_bytes()).hexdigest()!=item[tier]['sha256']:
                    raise ValueError('Mismatched canopy field for '+region+' '+tier)
        record={'source':SOURCE, 'license':'https://creativecommons.org/licenses/by/4.0/',
                'attribution':'Meta and World Resources Institute (WRI), 2026, Version 2 High Resolution Canopy Height Maps. Source imagery for CHM © 2016 Vantor.',
                'method':'Modeled canopy heights in metres, reprojected into Aerie east/south coordinates. Green stores neighborhood closure. Blue stores modeled crown exposure. Alpha records light reaching the terrain through the canopy, tracing rays up to 200 metres along the local sun or moon direction using the regional elevation survey.',
                'worlds':records}
        (GAME.parent/'tools/forest-height-sources.json').write_text(json.dumps(record,indent=2)+'\n',encoding='utf8')
