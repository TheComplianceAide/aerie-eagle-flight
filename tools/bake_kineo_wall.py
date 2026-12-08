"""Register the Mount Kineo field photograph onto exposed, first-visible cliff faces."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, minimum_filter
import requests
ROOT=Path(__file__).resolve().parents[1]
URL='https://upload.wikimedia.org/wikipedia/commons/6/65/Mt_Kineo.jpg'
SHA='e542f6add015c19ac9d5b9ae53a45f6d1fd59221c48afdff5c0d602b90236372'
# The 640-pixel measurement frame is retained in the playable projection. Yaw
# is in the east/south map frame; the source station is three metres above water.
STATION=(-124.37132,315.23,911.90602)
YAW,PITCH,FOCAL,ROLL=-.153239734155,.154812004852,715.490878124,.0198198318765
TOP,BOTTOM=214,358

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('photo',type=Path);p.add_argument('native',type=Path);a=p.parse_args()
 if not a.photo.exists():
  r=requests.get(URL,headers={'User-Agent':'Aerie terrain registration'},timeout=55);r.raise_for_status();a.photo.write_bytes(r.content)
 if hashlib.sha256(a.photo.read_bytes()).hexdigest()!=SHA:raise ValueError('The registered Mt Kineo photograph changed.')
 record=json.loads((a.native/'moosehead.json').read_text());box=record['near']['bounds'];n=record['near']['n']
 ground=np.fromfile(a.native/'moosehead-near.f32',dtype='<f4').reshape(n,n)
 x,z=np.meshgrid(np.linspace(box[0],box[2],n),np.linspace(box[1],box[3],n))
 dx=x-STATION[0];dz=z-STATION[2];dy=ground-STATION[1]
 depth=dx*np.sin(YAW)-dz*np.cos(YAW);safe=np.maximum(depth,1)
 u=320+FOCAL*(dx*np.cos(YAW)+dz*np.sin(YAW))/safe
 slope=dy/safe;v=240-FOCAL*(slope-np.tan(PITCH))/np.maximum(.1,1+slope*np.tan(PITCH))+(u-320)*ROLL
 width=2048;height=round(width*(BOTTOM-TOP)/640);scale=width/640
 points=np.stack((u*scale,(v-TOP)*scale,depth),axis=2).astype('<f4')
 with tempfile.TemporaryDirectory() as tmp:
  vertices=Path(tmp)/'vertices.bin';output=Path(tmp)/'depth.bin';points.tofile(vertices)
  subprocess.run(['node',str(ROOT/'tools/landscape_depth.cjs'),str(vertices),str(output),str(n),str(width),str(height),'120'],check=True)
  visible=np.fromfile(output,dtype='<f4').reshape(height,width)
 with Image.open(a.photo) as im:
  ratio=im.width/640;rgb=np.asarray(im.convert('RGB').resize((width,height),Image.Resampling.LANCZOS,box=(0,TOP*ratio,im.width,BOTTOM*ratio)),dtype='f4')/255
 r,g,b=rgb.transpose(2,0,1);l=rgb@np.array([.24,.61,.15],dtype='f4')
 # The photograph has bright blue sky, green foliage and pale fractured rhyolite.
 rock=np.clip((.118-(g-.5*(r+b))/(l+.035))/.075,0,1)*np.clip((l-.18)/.19,0,1)
 excluded=(b>1.14*g)&(b>1.29*r)
 hard=(rock>.26)&~excluded
 valid=(visible>330)&(visible<3450)&hard&(visible<minimum_filter(visible,5)*1.045+10)
 if valid.sum()<12000:raise ValueError('Insufficient visibly registered rock.')
 # Separate confidence from depth so filtering a field boundary never draws a sky stripe.
 conf=gaussian_filter(valid.astype('f4'),4.)*np.clip(distance_transform_edt(~excluded)/13,0,1)*np.clip(rock,0,1)
 index=distance_transform_edt(~valid,return_distances=False,return_indices=True)
 colour=rgb[tuple(index)]
 broad=gaussian_filter(colour@np.array([.24,.61,.15],dtype='f4'),24)
 albedo=colour*np.clip((.53*broad+.47*.48)/(broad+.006),.65,1.43)[:,:,None]
 depthSafe=np.clip(visible[tuple(index)],0,3600)
 field=np.dstack((np.clip(albedo,0,1),.24+.70*np.sqrt(depthSafe/3600)))
 support=np.uint8(np.clip(conf,0,1)*255+.5)
 metadata=np.full((height,width,4),255,dtype='u1');metadata[:,:,:3]=support[:,:,None]
 image=Image.fromarray(np.vstack((np.uint8(np.clip(field,0,1)*255+.5),metadata)))
 for sub,w in (('',2048),('touch',1024)):
  out=ROOT/'game/ground'/sub/'kineo-wall.webp'
  image.resize((w,image.height*w//width),Image.Resampling.LANCZOS).save(out,'WEBP',quality=94,alpha_quality=100,exact=True,method=5)
 print(int(valid.sum()),'field pixels on first visible rock',flush=True)

if __name__=='__main__':main()
