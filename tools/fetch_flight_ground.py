"""Fetch flight-scale ground surveys in each destination's established map frame."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path

import numpy as np
import rasterio
from rasterio.enums import Resampling
from rasterio.transform import from_bounds
from rasterio.vrt import WarpedVRT
from rasterio.warp import transform_bounds
import requests

from landscape_sources import FRAMES, NORWAY_ELEVATION, US_ELEVATION, cache_file, dem_check

# East, south and full width in game metres. Each window straddles the normal
# departure and the landscape ahead. The regional raster continues beyond it.
WINDOWS = json.loads((Path(__file__).resolve().parents[1] / 'game/ground/windows.json').read_text())
SIZE = 2048


def bounds(region):
    epsg, east, north, _ = FRAMES[region]
    x, z, span = WINDOWS[region]
    r = span / 2
    return epsg, (east + x-r, north-z-r, east + x+r, north-z+r)


def stac_tiles(region, epsg, box):
    geo = transform_bounds(epsg, 4326, *box)
    args = {'bbox': ','.join(map(str, geo)), 'limit': 100}
    if region == 'swiss':
        url = 'https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissalti3d/items'
    else:
        url = 'https://datacube.services.geo.ca/stac/api/search'
        args['collections'] = 'hrdem-mosaic-1m'
    features = []
    while url:
        response = requests.get(url, params=args, timeout=55)
        response.raise_for_status()
        page = response.json()
        features.extend(page['features'])
        url = next((link['href'] for link in page['links'] if link['rel'] == 'next'), None)
        args = {}
    if region == 'labrador':
        return [feature['assets']['dtm']['href'] for feature in features]
    # Same squares can appear in multiple releases. Use the newest observation.
    tiles = {}
    for feature in sorted(features, key=lambda f: f['id']):
        square = feature['id'].split('_')[-1]
        tiles[square] = next(asset['href'] for name, asset in feature['assets'].items()
                             if name.endswith('_2_2056_5728.tif'))
    return sorted(tiles.values())


def fetch(cache, region):
    epsg, box = bounds(region)
    dest = cache / (region + '-ground.tif')
    receipt = dest.with_suffix('.tif.json')
    if dest.is_file() and receipt.is_file():
        if hashlib.sha256(dest.read_bytes()).hexdigest() != json.loads(receipt.read_text())['sha256']:
            raise ValueError('Cached survey checksum mismatch for ' + region)
        return
    if region not in ('swiss', 'labrador'):
        url = NORWAY_ELEVATION if region == 'lofoten' else US_ELEVATION
        arguments = dict(bbox=','.join(map(str, box)), bboxSR=epsg, imageSR=epsg,
                         size=f'{SIZE},{SIZE}', adjustAspectRatio='false', f='image',
                         format='tiff', pixelType='F32', interpolation='RSP_BilinearInterpolation')
        if region != 'lofoten':
            arguments['renderingRule'] = '{"rasterFunction":"None"}'
        cache_file(cache, region, 'ground.tif', url, arguments, dem_check)
    else:
        urls = stac_tiles(region, epsg, box)
        transform = from_bounds(*box, SIZE, SIZE)
        ground = np.full((SIZE, SIZE), -9999, dtype='f4')
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MAX_RETRY='3'):
            for url in urls:
                with rasterio.open('/vsicurl/' + url) as src, WarpedVRT(
                    src, crs=f'EPSG:{epsg}', transform=transform, width=SIZE, height=SIZE,
                    resampling=Resampling.bilinear, nodata=-9999
                ) as tile:
                    data = tile.read(1)
                    valid = np.isfinite(data) & (data > -600) & (data < 9000)
                    ground[valid] = data[valid]
        if not np.any(ground > -600):
            raise RuntimeError('The national ground survey has no coverage within ' + region)
        with rasterio.open(dest, 'w', driver='GTiff', width=SIZE, height=SIZE, count=1,
                           dtype='float32', crs=epsg, transform=transform, nodata=-9999,
                           compress='deflate', predictor=3) as output:
            output.write(ground, 1)
        receipt.write_text(json.dumps(dict(urls=urls, sha256=hashlib.sha256(dest.read_bytes()).hexdigest()), indent=2))
    with rasterio.open(dest) as dataset:
        sample = dataset.read(1, masked=True)
        print(region, dataset.shape, sample.count() / sample.size, flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache', type=Path)
    parser.add_argument('regions', nargs='*')
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        jobs = {r: pool.submit(fetch, args.cache, r) for r in args.regions or WINDOWS}
        errors = []
        for name, job in jobs.items():
            try:
                job.result()
            except Exception as error:
                print(name, str(error), flush=True)
                errors.append(name)
        if errors:
            raise SystemExit('Incomplete sources: ' + ', '.join(errors))
