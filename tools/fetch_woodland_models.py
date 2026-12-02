"""Fetch the CC0 source meshes and colour textures used to bake woodland foliage."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path

import requests

# Mature temperate specimens, fitted to the actual world tree's dimensions.
SPECIMENS = [('sugar-maple', 0), ('european-beech', 0), ('silver-birch', 0), ('aspen', 0), ('norway-spruce', 0), ('young-spruce', 0), ('fir_tree_01', 0), ('scots-pine', 0)]
PINNED_GLB = {
    "sugar-maple": "d547bb9c13356e0fa67bbc7e1a344b602d43aabe8afe93f7adfbffd74179449d",
    "european-beech": "f0dc876f2eaebc9ee71777e3f459f9e0d4e5b70996e402db4b435d99d09fc526",
    "silver-birch": "e12466d3c07083acdbb248b252b8129fb72808d4d2bf9d08580ff646ab34e44b",
    "aspen": "28eee34f667fefcfcedbc8952ee29d9d40845d1b01f3438501d07ddf1c6eaefc",
    "norway-spruce": "63d364cdec9bbcef366c25ed0397d17f3cff57d3e62cf8aff2ce06fc987fbbf7",
    "young-spruce": "13b6e8804fca9fc62bac48634dc8978c49855c692ecefdf03f7d69ebc6739fe3",
    "scots-pine": "937d65ec30f47b72800e684d9cb1c1b4524bcfbb1bcd65bd4532c1e28dd47f7b"
}

def download(folder, name, asset):
    path = folder / name
    path.parent.mkdir(parents=True, exist_ok=True)
    def digest():
        with path.open('rb') as f:
            return hashlib.file_digest(f, 'md5').hexdigest()
    if path.is_file() and digest() == asset['md5']:
        return
    with requests.get(asset['url'], timeout=(20, 130), stream=True) as response:
        response.raise_for_status()
        tmp = path.with_suffix(path.suffix + '.part')
        hasher = hashlib.md5()
        with tmp.open('wb') as f:
            for chunk in response.iter_content(1024 * 1024):
                hasher.update(chunk)
                f.write(chunk)
        if hasher.hexdigest() != asset['md5']:
            raise ValueError('Source checksum mismatch for ' + name)
        tmp.replace(path)


def fetch(cache, name):
    folder = cache / name
    if name in PINNED_GLB:
        import subprocess
        folder.mkdir(parents=True,exist_ok=True)
        glb=folder/(name+'.glb')
        if not glb.exists() or hashlib.sha256(glb.read_bytes()).hexdigest()!=PINNED_GLB[name]:
            response=requests.get('https://tevy.dev/models/'+name+'/v1/lod0.glb',timeout=60)
            response.raise_for_status()
            if hashlib.sha256(response.content).hexdigest()!=PINNED_GLB[name]:
                raise ValueError('Pinned specimen changed: '+name)
            glb.write_bytes(response.content)
        subprocess.run(['node',str(Path(__file__).with_name('unpack_woodland_glb.mjs')),str(folder)],check=True)
        return
    response = requests.get('https://api.polyhaven.com/files/' + name, timeout=30)
    response.raise_for_status()
    catalogue = response.json()
    asset = catalogue['gltf']['1k']['gltf']
    download(folder, name + '.gltf', asset)
    scene = json.loads((folder / (name + '.gltf')).read_bytes())
    required = {buffer['uri'] for buffer in scene['buffers']}
    for material in scene['materials']:
        color = material['pbrMetallicRoughness'].get('baseColorTexture')
        if color is not None:
            required.add(scene['images'][scene['textures'][color['index']]['source']]['uri'])
    for uri in sorted(required):
        download(folder, uri, asset['include'][uri])
    opacity = next(key for key in catalogue if key.endswith('_alpha'))
    download(folder, 'foliage-opacity.jpg', catalogue[opacity]['1k']['jpg'])
    print(name, sum(asset['include'][u]['size'] for u in required), flush=True)


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('cache', type=Path)
    args = p.parse_args()
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(lambda a: fetch(args.cache, a), dict.fromkeys(a for a, _ in SPECIMENS)))
