"""Cache Poly Haven's CC0 rock scans for the close-flight models."""
import argparse
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests
from PIL import Image

ASSETS = ("coastal_cliff_02", "namaqualand_cliff_02", "boulder_01", "namaqualand_boulder_02")
GAME = Path(__file__).resolve().parents[1] / "game" / "flight-objects"


def fetch(asset, cache):
    directory = cache / asset
    directory.mkdir(parents=True, exist_ok=True)
    api = requests.get("https://api.polyhaven.com/files/" + asset, timeout=25)
    api.raise_for_status()
    gltf = api.json()["gltf"]["1k"]["gltf"]
    files = {asset + ".gltf": gltf, **gltf["include"]}
    for key, record in files.items():
        if key.startswith("textures/") and "_diff_" not in key and "_nor_gl_" not in key:
            continue
        target = directory / key
        target.parent.mkdir(exist_ok=True)
        if not target.exists() or hashlib.md5(target.read_bytes()).hexdigest() != record["md5"]:
            response = requests.get(record["url"], timeout=(20, 120))
            response.raise_for_status()
            if hashlib.md5(response.content).hexdigest() != record["md5"]:
                raise ValueError("Scan digest mismatch: " + key)
            target.write_bytes(response.content)
    return asset, directory


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("cache", type=Path)
    cache = cli.parse_args().cache
    GAME.mkdir(exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        for asset, folder in pool.map(lambda name: fetch(name, cache), ASSETS):
            image = Image.open(next((folder / "textures").glob("*_diff_*.jpg"))).convert("RGB")
            image.save(GAME / (asset + ".webp"), quality=88, method=6)
            normal = Image.open(next((folder / "textures").glob("*_nor_gl_*.jpg"))).convert("RGB")
            normal.resize((512, 512), Image.Resampling.LANCZOS).save(GAME / (asset + "-normal.webp"), quality=92, method=6)
            print(asset, image.size, flush=True)

