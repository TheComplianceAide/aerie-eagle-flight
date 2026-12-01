"""Pack side and high-angle photographs of foliage into one matched delivery sheet."""
import json
from pathlib import Path
from PIL import Image

GAME=Path(__file__).resolve().parents[1]/"game"

def main():
    data=(GAME/"fir-data.js").read_text()
    records=json.loads(data[data.index("{"):data.rindex("}")+1])["variants"]
    out=Image.new("RGBA",(1024,512))
    with Image.open(GAME/"hardwood-profiles.webp") as sides,Image.open(GAME/"hardwood-crowns.webp") as tops,Image.open(GAME/"fir-distant.webp") as fir:
        for row in range(2):
            for col in range(4):
                if col<2:
                    src=tops if row else sides
                    tile=src.crop((col*512,0,(col+1)*512,512))
                else:
                    x0,y0,x1,y1=records[col-2]["farViews"][row*4]["uv"]
                    tile=fir.crop(tuple(round(v) for v in (x0*fir.width,(1-y1)*fir.height,x1*fir.width,(1-y0)*fir.height)))
                tile=tile.convert("RGBA")
                box=tile.getchannel("A").point(lambda a:255 if a>48 else 0).getbbox()
                tile=tile.crop(box)
                if row==0:tile=tile.crop((0,0,tile.width,round(tile.height*.80)))
                # Each species has its own physical width and height in game.
                tile=tile.resize((248,248),Image.Resampling.LANCZOS)
                out.paste(tile,(col*256+4,row*256+4))
    out.save(GAME/"landscape"/"crowns.webp","WEBP",quality=94,method=5,alpha_quality=100)

if __name__=="__main__":main()
