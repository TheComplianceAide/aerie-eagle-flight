"""Bake real surface reflectance and height photographs into repeatable browser material sheets."""
import hashlib,io,json,sys,urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image, ImageOps, ImageStat

root=Path(__file__).resolve().parents[1]/'game'/'approach-ground'
cache=Path(sys.argv[1]) if len(sys.argv)>1 else Path('/tmp/aerie-approach-ground-src')
presets={'forest':['lichen_rock','forest_ground_04','forest_floor','coast_sand_rocks_02'],
 'conifer':['lichen_rock','forest_floor','forest_ground_06','coast_sand_rocks_02'],
 'desert':['sandstone_cracks','red_sand','coast_sand_rocks_02','red_sand'],
 'coast':['mossy_rock','forest_ground_06','coast_sand_rocks_02','lichen_rock'],
 'thermal':['lichen_rock','forest_floor','coast_sand_rocks_02','red_sand']}
headers={'User-Agent':'Aerie flight game material build'}
def read(url):
 for i in range(3):
  try:
   with urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=30) as f:return f.read()
  except Exception:
   if i==2:raise
def source(asset):
 manifest=json.loads(read('https://api.polyhaven.com/files/'+asset))
 imgs=[]
 for channel in ['Diffuse','Displacement']:
  file=cache/(asset+'-'+channel+'.jpg');record=manifest[channel]['1k']['jpg']
  if not file.is_file():file.write_bytes(read(record['url']))
  data=file.read_bytes()
  if hashlib.md5(data).hexdigest()!=record['md5']:raise ValueError('Source mismatch '+str(file))
  imgs.append(Image.open(io.BytesIO(data)).copy())
 return asset,imgs
root.mkdir(exist_ok=True);cache.mkdir(parents=True,exist_ok=True)
with ThreadPoolExecutor(max_workers=4) as pool: sources=dict(pool.map(source,sorted(set(sum(presets.values(),[])))))
for sz in [496,240]:
 for name,ids in presets.items():
  size=sz+16;sheet=Image.new('RGBA',(size*2,size*2))
  for i,id in enumerate(ids):
   photo,relief=sources[id]
   rgb=photo.convert('RGB').resize((sz,sz),Image.Resampling.LANCZOS);height=relief.convert('L').resize((sz,sz),Image.Resampling.LANCZOS)
   median=ImageStat.Stat(ImageOps.grayscale(rgb)).mean[0]
   rgb=rgb.point(lambda x:round(max(0,min(255,x*118/max(30,median)))))
   rgb.putalpha(ImageOps.autocontrast(height,cutoff=.6))
   tile=Image.new('RGBA',(size,size))
   for a in [-1,0,1]:
    for b in [-1,0,1]:tile.paste(rgb,(8+a*sz,8+b*sz))
   sheet.paste(tile,((i%2)*size,(i//2)*size))
  sheet.save(root/(name+('-touch' if sz==240 else '')+'.webp'),quality=93,method=5,exact=True)
(root/'sources.txt').write_text('Approach substrates use these CC0 photographic materials from Poly Haven. They represent material classes and are not site surveys. Albedo and displacement are packed in RGB and alpha.\nhttps://polyhaven.com/license\n'+'\n'.join('https://polyhaven.com/a/'+s for s in sorted(sources))+'\n')
