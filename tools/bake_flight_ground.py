"""Register national terrain observations against Aerie's shipped flight surface.

The height map stores the part of the observed relief that the playable surface
does not already contain, in centimetres. The lighting map retains the surface
normal, direct sun visibility and open sky at the same geographic location.
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image
import rasterio
from scipy.ndimage import gaussian_filter, distance_transform_edt, map_coordinates

ROOT = Path(__file__).resolve().parents[1]
WINDOWS = json.loads((ROOT/'game/ground/windows.json').read_text())


def smooth(a, b, v):
    f = np.clip((v-a)/(b-a), 0, 1)
    return f*f*(3-2*f)


def resample(array, size, pixel_centres=False):
    if len(array)==size and not pixel_centres:
        return array
    axis = np.linspace(-.5 if pixel_centres else 0, len(array)-(.5 if pixel_centres else 1), size, dtype='f4')
    z, x = np.meshgrid(axis, axis, indexing='ij')
    return map_coordinates(array, [z,x], order=1, mode='nearest', prefilter=False)


def load_dem(path):
    with rasterio.open(path) as src:
        grid = src.read(1,masked=True).astype('f4').filled(np.nan)
    valid = np.isfinite(grid)&(grid>-600)&(grid<9000)
    if not valid.any():
        raise ValueError('No usable elevation in '+str(path))
    if not np.all(valid):
        indices=distance_transform_edt(~valid, return_indices=True,return_distances=False)
        grid=grid[tuple(indices)]
    return grid,float(valid.mean())


def registered(raw, native, box, region, meta, use, near):
    n=len(native)
    h=resample(raw,n,True)
    left,top,right,bottom=box
    pitch=(right-left)/(n-1)
    px=np.linspace(left,right,n,dtype='f4')[None,:]
    pz=np.linspace(top,bottom,n,dtype='f4')[:,None]
    weight=np.ones_like(h)
    if 'water' in meta:
        weight*=smooth(.35,6,native-meta['water'])
    if near:
        # Flight's actual road, wetland and channel masks keep locally modelled
        # structures and standing water in their own surveyed vertical datum.
        allowed=distance_transform_edt(use==0).astype('f4')*(right-left)/(len(use)-1)
        weight*=smooth(1.5,15,resample(allowed,n))
    for site in meta['protectedAreas']:
        if 'rect' not in site:  # Vegetation groups can also carry landmark attribution.
            continue
        l,t,r,b=site['rect']
        outside=np.hypot(np.maximum(np.maximum(l-px,px-r),0),np.maximum(np.maximum(t-pz,pz-b),0))
        weight*=smooth(0,25,outside)
    if region=='dixville':
        outside=np.hypot(np.maximum(np.abs(px)-256,0),np.maximum(np.abs(pz-320)-192,0))
        weight*=smooth(0,25,outside)
    # Old lakes may include a deep underwater mesh while the national DTM sees
    # the level water surface. Exclude those points from the vertical alignment.
    delta=h-native
    sigma=max(2,(72 if near else 170)/pitch)
    reliable=weight>.60
    baseline=float(np.median(delta[reliable])) if np.any(reliable) else float(np.median(delta))
    residual=delta-baseline
    denominator=gaussian_filter(reliable.astype('f4'),sigma,mode='nearest')
    local=gaussian_filter(np.where(reliable,residual,0),sigma,mode='nearest')/np.maximum(denominator,.001)
    error=residual-local
    # Keep coarse-datum mismatches from creating an isolated spike at a data edge.
    limit=48 if near else 35
    correction=limit*np.tanh(error/limit)*weight*smooth(.01,.16,denominator)
    border=np.minimum(np.minimum(px-left,right-px),np.minimum(pz-top,bottom-pz))
    correction*=smooth(0,65 if near else 170,border)
    if region in ('labrador','swiss') and not near:
        # The regional reference is a surface model. Suppress canopy-scale noise.
        correction=gaussian_filter(correction,.9)*.65
    return correction.astype('f4'),baseline


def pack_heights(near,far,out):
    # Delta coding in each row keeps the high byte sparse in PNG. The browser
    # unpacks integers and interpolates in metres, without an image colour curve.
    n=len(near);m=len(far);pixels=np.zeros((n+m,n,3),'u1')
    for correction,top in [(near,0),(far,n)]:
        values=np.rint(correction*100).astype('<i2').view('<u2')
        delta=values.copy();delta[:,1:]=values[:,1:]-values[:,:-1]
        pixels[top:top+len(values),:len(values),0]=delta>>8
        pixels[top:top+len(values),:len(values),1]=delta&255
    Image.fromarray(pixels).save(out,optimize=True)


def terrain_light(raw, box, sun, n):
    h=resample(raw,n,True)
    dx=(box[2]-box[0])/(n-1);dz=(box[3]-box[1])/(n-1)
    # The horizon ray is sampled at the surface and out to neighbouring ridges;
    # left/right and uphill/downhill use the same east/south frame as the eagle.
    gz,gx=np.gradient(gaussian_filter(h,.48),dz,dx)
    denom=1+abs(gx)+abs(gz)
    normal_x=-gx/denom;normal_z=-gz/denom
    sx,sy,sz=sun;flat=max(.001,np.hypot(sx,sz));az=(sx/flat,sz/flat)
    axis=np.arange(n)
    def horizon(ax,az,distances):
        rise=np.zeros_like(h)
        for distance in distances:
            ix=int(round(ax*distance/dx));iz=int(round(az*distance/dz))
            length=np.hypot(ix*dx,iz*dz)
            if length<.01:continue
            zy=np.clip(axis+iz,0,n-1);xx=np.clip(axis+ix,0,n-1)
            other=h[np.ix_(zy,xx)]
            np.maximum(rise,(other-h)/length,out=rise)
        return rise
    scale=max(dx,dz)
    steps=[scale*k for k in (1.5,3.,5.,8.,13.,21.,34.,55.,89.,144.,233.)]
    # A finite solar disc and map resolution soften the shadow edge.
    visible=smooth(-.032,.038,sy/flat-horizon(*az,steps))
    visible=gaussian_filter(visible,.60)
    sky=np.zeros_like(h)
    for direction in range(8):
        a=direction*np.pi/4
        horizon_slope=horizon(np.cos(a),np.sin(a),steps[1::2])
        sky+=1/(1+horizon_slope*horizon_slope)
    sky/=8
    data=np.stack((normal_x*.5+.5,normal_z*.5+.5,visible,.52+.48*sky),axis=2)
    return Image.fromarray(np.uint8(np.clip(data,0,1)*255+.5),'RGBA')


def bake(region,args):
    base=args.native
    meta=json.loads((base/(region+'.json')).read_text(encoding='utf8'))
    if meta['version']!='0.41.1':raise ValueError('Registration requires the unmodified 0.41.1 flight, found '+meta['version'])
    inputs=[args.near/(region+'-ground.tif'),args.far/(region+'-dem.tif')]
    fields=[load_dem(p) for p in inputs]
    use=np.fromfile(base/(region+'-use.u8'),dtype='u1').reshape((257,257))
    corrections=[];datums=[]
    for (raw,_),key in zip(fields,('near','far')):
        n=meta[key]['n'];native=np.fromfile(base/(region+'-'+key+'.f32'),dtype='<f4').reshape((n,n))
        correction,datum=registered(raw,native,meta[key]['bounds'],region,meta,use,key=='near')
        corrections.append(correction);datums.append(datum)
    result={'region':region,'windows':{k:meta[k]['bounds'] for k in ('near','far')},
        'sourceCoverage':[f[1] for f in fields],'sourceHashes':[hashlib.sha256(p.read_bytes()).hexdigest() for p in inputs],
        'sourceReceipts':[json.loads(p.with_suffix('.tif.json').read_text(encoding='utf8')) for p in inputs],
        'nativeRegistration':'0.41.1','dryDatumOffsetsMetres':datums,'groundChangeMetres':[
        {'rms':float(np.sqrt(np.mean(m*m))),'max':float(np.max(abs(m))),'samplesOver25cm':int(np.count_nonzero(abs(m)>.25))} for m in corrections]}
    for mobile in (False,True):
        target=ROOT/'game'/'ground'/('touch' if mobile else '')
        target.mkdir(exist_ok=True,parents=True);step=2 if mobile else 1
        pack_heights(corrections[0][::step,::step],corrections[1][::step,::step],target/(region+'-height.png'))
        ns,fs=(576,384) if mobile else (1280,768)
        near=terrain_light(fields[0][0],meta['near']['bounds'],meta['sun'],ns)
        far=terrain_light(fields[1][0],meta['far']['bounds'],meta['sun'],fs)
        image=Image.new('RGBA',(ns,ns+fs),(128,128,255,255));image.paste(near,(0,0));image.paste(far,(0,ns))
        image.save(target/(region+'-light.webp'),quality=91,alpha_quality=99,method=5,exact=True)
    args.receipts.mkdir(exist_ok=True,parents=True)
    (args.receipts/(region+'.json')).write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    print(region,[(round(x['rms'],2),round(x['max'],2)) for x in result['groundChangeMetres']],flush=True)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for k in ('near','far','native','receipts'):p.add_argument('--'+k,type=Path,required=True)
    p.add_argument('regions',nargs='*');args=p.parse_args()
    for region in args.regions or WINDOWS:bake(region,args)

