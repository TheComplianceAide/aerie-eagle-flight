"""Pack photographed tree flanks and aerial crown tops at a common physical extent."""
import argparse
import hashlib
import json
import zipfile
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, maximum_filter

from bake_forest_relief import read_panel
from landscape_sources import FRAMES, US_PHOTO, cache_file, image_check
import requests

GAME = Path(__file__).resolve().parents[1]/'game'
CDN = 'https://opengameart.org/sites/default/files/'
PORTRAITS = [
    ('conifer-photographs.zip','trees_1K.zip','3f1a10807206df537ec8bdddb42f724dbd42a560ca36c0ca1f9f466d2d6df2fe'),
    ('horse-chestnut-tree.png','horse-chestnut-tree.png','9b5596e9ea5781e4877520be5d5b3576a49ebe50f1e0e14ee8eeb45a5788bc8a'),
    ('purple-leaf-plum.png','purple-leaf-plum.png','882919b4efa798de52bf052113ddb575dde889b4bbef92008c3f764f50890e97')]
STANDS = {'dixville':(650,1028),'yosemite':(-2635,1991)}
LUMA=np.array([.24,.61,.15],dtype='f4')


def inputs(cache):
    for name,source,expected in PORTRAITS:
        file=cache/name
        if not file.exists():
            r=requests.get(CDN+source,timeout=(20,100));r.raise_for_status();file.write_bytes(r.content)
        if hashlib.sha256(file.read_bytes()).hexdigest()!=expected:
            raise ValueError('Tree portrait changed: '+source)


def crown_footprint(cache,world):
    x,z=STANDS[world]; crs,e,n,_=FRAMES[world]; radius=180
    bounds=(x-radius,z-radius,x+radius,z+radius)
    rect=(e+x-radius,n-z-radius,e+x+radius,n-z+radius)
    args=dict(bbox=','.join(map(str,rect)),bboxSR=crs,imageSR=crs,size='1536,1536',format='jpg',
              f='image',bandIds='0,1,2',compressionQuality=98,adjustAspectRatio='false')
    cache_file(cache,world,'crown-orthophoto.jpg',US_PHOTO,args,image_check)
    h,observations=read_panel(world,bounds,768,cache)
    source=cache/(world+'-crown-orthophoto.jpg')
    image=np.asarray(Image.open(source).convert('RGB'),dtype='f4')/255
    hf=gaussian_filter(np.where(h==255,0,h).astype('f4'),1.55)
    luminance=gaussian_filter((image@LUMA)[::2,::2],2.)
    maxima=(hf==maximum_filter(hf,17))&(hf>11)
    score=hf-gaussian_filter(hf,14)+6*(luminance-gaussian_filter(luminance,16))
    candidates=np.argwhere(maxima);order=np.argsort(score[maxima])[::-1]
    tops=[];sites=[]
    for k in order:
        iy,ix=map(int,candidates[k])
        if min(ix,iy,767-ix,767-iy)<46 or any(np.hypot(ix-cx,iy-cy)<47 for cx,cy in sites):continue
        # Mask one upper crown using its measured protrusion and the surrounding aerial shadows.
        r=int(np.clip(hf[iy,ix]*(.65 if world=='dixville' else .45),12,30))
        crop=image[2*(iy-r):2*(iy+r),2*(ix-r):2*(ix+r)]
        field=hf[iy-r:iy+r,ix-r:ix+r]
        field=np.asarray(Image.fromarray(field).resize((4*r,4*r),Image.Resampling.BILINEAR))
        yy,xx=np.mgrid[-1:1:complex(4*r),-1:1:complex(4*r)]
        edge=np.hypot(xx,yy);shade=crop@LUMA
        relief=np.clip((field-hf[iy,ix]+12.)/10.,0,1)
        pigment=np.clip((shade-np.percentile(shade,13))/(np.percentile(shade,78)-np.percentile(shade,13)+.012),0,1)
        reach=.61+.22*relief+.19*pigment
        alpha=np.clip((reach-edge)*12.+.5,0,1)*np.clip(.18+relief+.4*pigment,0,1)
        tops.append(Image.fromarray(np.uint8(np.clip(np.dstack((crop,alpha)),0,1)*255+.5)))
        sites.append((ix,iy))
        if len(tops)==8:break
    if len(tops)!=8:raise ValueError('Insufficient distinct crowns in '+world)
    record={'bounds':bounds,'epsg':crs,'source':json.loads(source.with_suffix('.jpg.json').read_text()),
            'heightSources':observations,'imageWidth':1536,
            'centresEastSouthMetres':[[bounds[0]+(ix+.5)*360/768,bounds[1]+(iy+.5)*360/768] for ix,iy in sites]}
    return tops,record


def foliage_cut(image, fraction):
    im=image.convert('RGBA')
    box=im.getchannel('A').point(lambda x:255 if x>45 else 0).getbbox()
    if not box:raise ValueError('Empty crown photograph')
    im=im.crop(box);return im.crop((0,0,im.width,max(1,round(im.height*fraction))))


def pack(cache):
    inputs(cache)
    with zipfile.ZipFile(cache/PORTRAITS[0][0]) as archive:
        pine=Image.open(BytesIO(archive.read('tree_collection_1K.png'))).convert('RGBA')
    edges=[0,494,933,1471,1980,2439,2730,pine.width]
    needles=[foliage_cut(pine.crop((a,0,b,pine.height)),.92) for a,b in zip(edges,edges[1:])]
    needles.append(needles[0].transpose(Image.Transpose.FLIP_LEFT_RIGHT))
    originals=Image.open(GAME/'hardwood-profiles.webp').convert('RGBA')
    hardwood=[foliage_cut(Image.open(cache/PORTRAITS[1][0]),.82),foliage_cut(Image.open(cache/PORTRAITS[2][0]),.82)]
    hardwood.extend(foliage_cut(originals.crop((i*512,j*512,(i+1)*512,(j+1)*512)),.80)
                    for j in range(2) for i in range(2))
    hardwood.extend([hardwood[0].transpose(Image.Transpose.FLIP_LEFT_RIGHT),hardwood[1].transpose(Image.Transpose.FLIP_LEFT_RIGHT)])
    deciduous,first=crown_footprint(cache,'dixville');evergreen,second=crown_footprint(cache,'yosemite')
    sheet=Image.new('RGBA',(2048,1024))
    for row,collection in enumerate((hardwood,deciduous,needles,evergreen)):
        for col,im in enumerate(collection):
            tile=im.resize((248,248),Image.Resampling.LANCZOS)
            # Mid-grey encodes typical exposed foliage; preserve contrast inside the photographed leaf clusters.
            arr=np.asarray(tile,dtype='f4')/255
            mask=arr[:,:,3]>.63
            grey=arr[:,:,:3]@LUMA
            typical=np.percentile(grey[mask],57)
            light=np.clip(.46*((grey+.035)/(typical+.035))**.78,.055,.90)
            hue=np.clip((arr[:,:,:3]+.025)/(grey[:,:,None]+.025),.67,1.42)
            values=np.dstack((np.clip(light[:,:,None]*(.67+.33*hue),0,1),arr[:,:,3]))
            sheet.paste(Image.fromarray(np.uint8(values*255+.5)),(col*256+4,row*256+4))
    metadata={'photographs':[{'file':CDN+source,'sha256':sha} for _,source,sha in PORTRAITS],
              'profileAuthors':{'conifers':'rubberduck, High-res tree textures, CC0',
                'broadleaf':'Onsemeliot, Horse Chestnut Tree and Purple Leaf Plum Tree, CC0 option'},
              'aerialCrowns':{'dixville':first,'yosemite':second},'delivery':{}}
    for tier,width in [('desktop',2048),('touch',1024)]:
        file=GAME/'landscape'/('touch' if tier=='touch' else '')/'crowns.webp'
        sheet.resize((width,width//2),Image.Resampling.LANCZOS).save(file,'WEBP',quality=91,method=5,alpha_quality=100)
        metadata['delivery'][tier]={'bytes':file.stat().st_size,'sha256':hashlib.sha256(file.read_bytes()).hexdigest()}
    (GAME.parent/'tools/forest-crown-sources.json').write_text(json.dumps(metadata,indent=2)+'\n',encoding='utf8')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('cache',type=Path);pack(parser.parse_args().cache)
