"""Registered field photographs of Reinefjorden and Yosemite Valley, with visibility depth."""
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, minimum_filter, map_coordinates, distance_transform_edt
import requests

HERE=Path(__file__).resolve().parent
REFERENCES={
    "lofoten":("reinebringen-panorama.jpg","https://upload.wikimedia.org/wikipedia/commons/0/0e/Blick_vom_Reinebringen.jpg",
               "c54dde042cde7c069d27656c909e42684bdc656ed04f1e615c27e046f36aa8a4"),
    "yosemite":("reference-tunnel.jpg","https://www.nps.gov/common/uploads/cropped_image/primary/0CFC2E25-B7B1-A12D-8621A2F88303D8EF.jpg?width=1600&quality=90&mode=crop",
                "5b7c6484b20a6cfdcb1e712985a17313296e1282ef6ad485afd1a6fb1056bd08")
}
REINE_TRACE=[(8,28),(33,68),(65,77),(100,73),(152,65),(175,60),(184,77),(217,66),(229,78),(248,106),
    (270,111),(297,126),(307,113),(325,105),(336,114),(353,108),(369,106),(382,118),(396,122),(416,106),
    (430,105),(451,102),(469,97),(481,92),(499,101),(512,99),(531,89),(547,92),(556,90),(573,105),
    (585,103),(598,107),(615,118),(634,98),(648,98),(658,96),(679,97),(701,94),(726,99),(753,105),
    (780,108),(809,113),(857,117)]

def capture(cache,region,x,z,h,width,focused=False):
    name,url,digest=REFERENCES[region]
    file=cache/name
    if not file.exists():
        response=requests.get(url,timeout=90);response.raise_for_status();file.write_bytes(response.content)
    if hashlib.sha256(file.read_bytes()).hexdigest()!=digest:
        raise ValueError("The field photograph changed. Recheck its camera registration.")
    if region=="lofoten":
        # Cylindrical panorama fitted to 43 surveyed silhouette stations. Yaw is
        # clockwise from grid north. The two harmonic terms level the pan axis.
        dx,dz=x-1347.75521,z-4966.44678
        distance=np.maximum(1,np.hypot(dx,dz));a=np.arctan2(dx,-dz)
        u=625+366.15111*((a-np.deg2rad(17.647453)+np.pi)%(2*np.pi)-np.pi)
        v=115.977273-366.15111*(h-443.533)/distance-4.97965*np.sin(a)-1.64980*np.cos(a)
        reference_width=1250
        left,top,span=(274,76,420) if focused else (0,20,860)
    else:
        calibration=json.loads((HERE/"geology/tunnel-view/sources.json").read_text())["wall"]
        camera=calibration["camera"];right,up,forward=calibration["basis"]
        dx,dy,dz=x-camera[0],h-camera[1],z-camera[2]
        dot=lambda b:dx*b[0]+dy*b[1]+dz*b[2]
        distance=dot(forward);denom=np.maximum(distance,1)
        rx,ry=dot(right)/denom,dot(up)/denom;fac=1+camera[7]*(rx*rx+ry*ry)
        u=450+camera[6]*rx*fac;v=253.125-camera[6]*ry*fac
        reference_width=900;left,top,span=0,65,900
    height=width*3//8;scale=width/span
    points=np.stack(((u-left)*scale,(v-top)*scale,distance),axis=-1).astype("<f4")
    with tempfile.TemporaryDirectory() as scratch:
        vertices=Path(scratch)/"field.bin";out=Path(scratch)/"depth.bin"
        points.tofile(vertices)
        subprocess.run(["node",str(HERE/"landscape_depth.cjs"),str(vertices),str(out),str(h.shape[0]),str(width),str(height),
                        "230" if region=="lofoten" else "15"],check=True)
        depth=np.fromfile(out,dtype="<f4").reshape(height,width)
    with Image.open(file) as im:
        factor=im.width/reference_width
        photo=im.convert("RGB").resize((width,height),Image.Resampling.LANCZOS,box=tuple(factor*i for i in (left,top,left+span,top+height/scale)))
    rgb=np.asarray(photo,dtype="f4")/255
    rows,cols=np.mgrid[:height,:width];px=left+(cols+.5)/scale;py=top+(rows+.5)/scale
    valid=(depth>350)&(depth<15950)
    if region=="lofoten":
        a,b=np.array(REINE_TRACE).T
        valid&=py>np.interp(px,a,b)+3
        angle=np.radians(17.647453)+(px-625)/366.15111
        metres=443.533+((115.977273-4.97965*np.sin(angle)-1.6498*np.cos(angle)-py)/366.15111)*depth
        r,g,b=rgb.transpose(2,0,1)
        blue_water=(b>1.29*r+.035)&(b>1.09*g+.015)
        valid&=(metres>4)&((metres>48)|~blue_water)
    else:
        # Foreground trees at the two edges are between the NPS camera and
        # the surveyed walls. The upper sky trace is in the original 900 frame.
        from importlib.util import spec_from_file_location,module_from_spec
        spec=spec_from_file_location("tunnel_registration",HERE/"geology/tunnel-view/register.py")
        registration=module_from_spec(spec);spec.loader.exec_module(registration)
        a,b=registration.TRACES.T
        valid&=(py>np.interp(px,a,b)+5)&(px>28)&(py<391)&((px>70)|(py<273))
    # Reject the mixed foreground/background neighbourhood at occlusion edges.
    nearby=minimum_filter(depth,5)
    valid&=depth<nearby*1.035+18
    light=rgb@np.array([.24,.61,.15],dtype="f4")
    # Ease broad daylight shadows while keeping the marbling and fissures
    # observed along each surface. In-game beam and skylight relight this plate.
    broad=gaussian_filter(light,12)
    gain=np.clip((.76*broad+.24*np.sqrt(broad))/(broad+.006),.85,1.38)
    rgb=np.clip(rgb*gain[:,:,None],0,1)
    alpha=np.ones_like(light);alpha[valid]=.24+.70*np.sqrt(depth[valid]/16000)
    # Transfer broad reflectance in world coordinates. Per-fragment projection
    # only contributes high-frequency detail. This avoids patches at depth
    # discontinuities on surfaces seen at a grazing angle from the source.
    coords=np.stack(((v-top)*scale-.5,(u-left)*scale-.5))
    def sample(array):
        return map_coordinates(array,coords,order=1,prefilter=False,mode="constant",cval=0)
    front=sample(np.where(valid,depth,0))
    edge=sample(np.minimum(1,distance_transform_edt(valid)/12).astype("f4"))
    close=np.clip(1-np.abs(front-distance)/np.maximum(60,.054*distance),0,1)
    weight=(edge*close*(distance>310)).astype("f4")
    weight=gaussian_filter(weight,1.0)*np.sqrt(weight)
    geography=np.stack([sample(rgb[:,:,i]) for i in range(3)],axis=-1)
    # A source pixel may mix water and rock at the strandline. Discard the
    # unsurveyed fraction before applying both visible texture bands.
    log=np.log(rgb+.042)
    bands=log-gaussian_filter(log,(8.,8.,0))
    detail=.5+np.clip(bands,-.95,.95)*.48
    detail=np.where(valid[:,:,None],detail,.5)
    result=Image.fromarray(np.uint8(np.dstack((detail,alpha))*255+.5))
    record={"photo":url,"sha256":digest,"visibleLandPixels":int(valid.sum()),
        "geographicTexelsWithMajorityFieldWeight":int(np.sum(weight>.5)),"projectionSize":[width,height],
        "sourcePixelWindow":[left,top,span,height/scale],"sourceWidthForWindow":reference_width}
    if region=="lofoten" and not focused:
        # Keep the countryside in the world map, while the narrower GPU panel
        # devotes more of the original 18,101 pixels to the main fjord walls.
        result,_,_,focus_record=capture(cache,region,x,z,h,width,focused=True)
        record["flightWallDetail"]=focus_record
    return result,geography,weight,record
