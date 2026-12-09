"""Write the published landscape source record from the completed, verified bakes."""
import argparse
import hashlib
import json
from pathlib import Path
from landscape_sources import FRAMES

ROOT=Path(__file__).resolve().parents[1]
def digest(filename):return hashlib.sha256(filename.read_bytes()).hexdigest()

def main(cache):
    records={}
    for world in sorted(FRAMES):
        record=json.loads((cache/(world+"-receipt.json")).read_text())
        if not any(name.endswith("photo.jpg.json") for name in record["sources"]):
            files=sorted((ROOT/"game").glob("alaska-ridge-?-?.webp")) if world=="alaska" else [
                ROOT/"game"/f"atlas-{world}-{k}.webp" for k in ("photo","ranges")]
            record["existingImagery"]={p.relative_to(ROOT).as_posix():digest(p) for p in files}
        for key,name in (("ridgeGrid","-ridges.json"),("approach","-approach-receipt.json")):
            extra=cache/(world+name)
            if extra.exists():record[key]=json.loads(extra.read_text())
        record["delivery"]={}
        for tier in ("desktop","touch"):
            folder=ROOT/"game/landscape"/("touch" if tier=="touch" else "")
            file=folder/(world+".webp")
            if tier=="desktop" and digest(file)!=record["packSha256"]:raise ValueError(world+" survey bake changed")
            record["delivery"][tier]={"bytes":file.stat().st_size,"sha256":digest(file)}
        records[world]=record
    (ROOT/"tools/landscape-sources.json").write_text(json.dumps(records,indent=2)+"\n",encoding="utf8")

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("cache",type=Path);main(parser.parse_args().cache)
