"""Pack CC0 aerial photogrammetry into flight-scale rock, scree and ground materials."""
import argparse,hashlib,json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image
import requests

ROOT=Path(__file__).resolve().parents[1]
NAMES=['aerial_rocks_02','aerial_rocks_01','aerial_grass_rock','rocky_terrain_03','aerial_ground_rock','aerial_sand','coast_sand_rocks_02','aerial_rocks_04']
KINDS=['Diffuse','nor_gl','AO','Displacement']

def fetch(cache,name):
    folder=cache/name;folder.mkdir(parents=True,exist_ok=True)
    base='https://api.polyhaven.com/'
    r=requests.get(base+'files/'+name,timeout=40);r.raise_for_status();files=r.json()
    r=requests.get(base+'info/'+name,timeout=40);r.raise_for_status();info=r.json()
    maps={};hashes={}
    for kind in KINDS:
        choices=files[kind]['1k'];desc=choices.get('png') or choices.get('jpg') or choices.get('exr')
        path=folder/(kind+Path(desc['url']).suffix)
        if not path.exists() or hashlib.md5(path.read_bytes()).hexdigest()!=desc['md5']:
            r=requests.get(desc['url'],timeout=75);r.raise_for_status()
            if hashlib.md5(r.content).hexdigest()!=desc['md5']:raise ValueError('Invalid source '+desc['url'])
            path.write_bytes(r.content)
        hashes[kind]=dict(url=desc['url'],sha256=hashlib.sha256(path.read_bytes()).hexdigest())
        maps[kind]=path
    return maps,dict(asset=name,source='https://polyhaven.com/a/'+name,licence='CC0-1.0',
        authors=info.get('authors'),spanMetres=info['dimensions'][0]/1000,files=hashes)

def photo(path,channels,n):
    with Image.open(path) as im:
        return np.asarray(im.convert(channels).resize((n,n),Image.Resampling.LANCZOS),dtype='f4')/255

def tile(maps,n):
    rgb=photo(maps['Diffuse'],'RGB',n)
    # Transfer local leaf, lichen and mineral contrast while the aerial
    # photograph of each destination supplies the underlying colour.
    relative=np.clip((rgb+.03)/(np.mean(rgb,axis=(0,1))+.03),.15,1.94)
    normal=photo(maps['nor_gl'],'RGB',n)[:,:,:2]
    ao=photo(maps['AO'],'L',n)
    with Image.open(maps['Displacement']) as im:
        raw=np.asarray(im,dtype='f4')
        if raw.ndim==3:raw=raw[:,:,0]
        high=max(1,float(raw.max()));raw/=high
        lo,hi=np.quantile(raw,[.006,.994]);h=np.clip((raw-lo)/max(.005,hi-lo),0,1)
        h=np.asarray(Image.fromarray(h.astype('f4')).resize((n,n),Image.Resampling.BILINEAR))
    color=np.dstack((relative*.5,.27+.73*h))
    relief=np.dstack((normal,ao,np.ones_like(ao)))
    return [Image.fromarray(np.uint8(np.clip(v,0,1)*255+.5),'RGBA') for v in (color,relief)]

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('cache',type=Path);args=p.parse_args()
    with ThreadPoolExecutor(max_workers=4) as pool:assets=list(pool.map(lambda id:fetch(args.cache,id),NAMES))
    dest=ROOT/'game/ground';dest.mkdir(exist_ok=True,parents=True)
    for small,n in [(False,512),(True,256)]:
        im=Image.new('RGBA',(4*n,4*n))
        for i,(inputs,_) in enumerate(assets):
            a,b=tile(inputs,n);im.paste(a,((i%4)*n,(i//4)*n));im.paste(b,((i%4)*n,(2+i//4)*n))
        out=dest/('touch' if small else '')/'ground-materials.webp';out.parent.mkdir(exist_ok=True,parents=True)
        im.save(out,quality=94,alpha_quality=95,method=5,exact=True)
    (ROOT/'tools/ground-material-sources.json').write_text(json.dumps([a[1] for a in assets],indent=2,ensure_ascii=False)+'\n',encoding='utf8')
    print([(a[1]['asset'],a[1]['spanMetres']) for a in assets],flush=True)
if __name__=='__main__':main()

