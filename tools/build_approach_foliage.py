"""Pack the project's photographed bough, understory and substrate samples for the approach meshes."""
from pathlib import Path
from PIL import Image, ImageOps

game = Path(__file__).resolve().parents[1] / 'game'
# The first twelve tiles have their stem attachment at the bottom.
cells = [
    ('canopy-data/sitka-branches.webp',4,0,0,90),
    ('canopy-data/regional/moosehead-cedar.webp',8,6,2,90),
    ('hardwood-branches.webp',2,0,0,0), ('hardwood-branches.webp',2,1,1,0),
    ('hardwood-branches.webp',2,0,1,0), ('moosehead-bank-sprays.webp',4,1,1,0),
    ('canopy-data/regional/lofoten-heath.webp',8,5,4,0),
    ('field-data/canyon-ricegrass.webp',4,0,0,0), ('field-data/dixville-fern.webp',4,1,2,0),
    ('moosehead-bank-sprays.webp',4,0,2,0), ('field-data/yosemite-sedge.webp',4,1,1,0),
    ('moosehead-bank-sprays.webp',4,2,3,0), ('shore-bark.webp',1,0,0,0),
    ('atlas-jointed-rock.webp',1,0,0,0), ('atlas-bedded-rock.webp',1,0,0,0),
    ('soil-temperate.webp',2,0,0,0),
]
def bake(size):
    atlas = Image.new('RGBA',(4*size,4*size))
    for i,(name,grid,x,y,rotation) in enumerate(cells):
        with Image.open(game/name) as src:
            w,h=src.size
            tile=src.crop((w*x//grid,h*y//grid,w*(x+1)//grid,h*(y+1)//grid)).convert('RGBA')
        if rotation: tile=tile.rotate(rotation,expand=True)
        if i<12:
            box=tile.getchannel('A').point(lambda v:255 if v>35 else 0).getbbox()
            if not box: raise ValueError('Empty plant '+name)
            tile=tile.crop(box).resize((size-12,size-12),Image.Resampling.LANCZOS)
            # Premultiplied mips avoid dark outlines at a distance.
            edge=Image.new('RGBA',(size,size));edge.paste(tile,(6,6))
        else:
            tile=tile.convert('RGB').resize((size-12,size-12),Image.Resampling.LANCZOS)
            edge=ImageOps.expand(tile,6).convert('RGBA')
            for a,where in [(0,0),(size-13,size-6)]:
                edge.paste(tile.crop((a,0,a+1,size-12)).resize((6,size-12)),(where,6))
            edge.paste(edge.crop((0,6,size,7)).resize((size,6)),(0,0))
            edge.paste(edge.crop((0,size-7,size,size-6)).resize((size,6)),(0,size-6))
        atlas.paste(edge,(i%4*size,i//4*size))
    name='approach-botany'+('-touch' if size==192 else '')+'.webp'
    atlas.save(game/name,quality=93,method=6,exact=True)
if __name__=='__main__':
    bake(384)
    bake(192)
