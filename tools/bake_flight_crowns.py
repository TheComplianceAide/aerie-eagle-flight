"""Build view-independent crown and stem meshes from the licensed side and aerial portraits.

The photographs show representative trees. Width, height, light and positions come
from the regional surveys during flight. The unseen sides of each crown are inferred.
"""
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "game/landscape/crowns.webp"
DEST = ROOT / "game/flight-objects"


def make_field(side, top, variant, needle):
    # Padded sample volume. A tree's actual side profile constrains each radial
    # section; neighbouring azimuths have correlated and asymmetric branch tips.
    y, z, x = np.mgrid[-.035:1.035:80j, -1.10:1.10:54j, -1.10:1.10:54j]
    radius = np.hypot(x, z)
    angle = np.arctan2(z, x)
    stem_x = .065*np.sin(y*3.4+variant)*y
    stem_z = .055*np.sin(y*4.1-variant)*y
    def side_alpha(u, v):
        pixels = np.broadcast_arrays(np.clip((1-v)*255,0,255), np.clip((u*.5+.5)*255,0,255))
        return map_coordinates(side, pixels, order=1, mode="nearest")
    # Four vertical projections retain notches and natural gaps above the trunk.
    # Rotate and stagger branch tiers around the unobserved side of each tree.
    return_values = []
    for i in range(4):
        a = i*np.pi/4
        u = (x-stem_x)*np.cos(a)+(z-stem_z)*np.sin(a)
        dy = np.sin(angle*3+i*1.4+variant)*radius*(.027 if needle else .043)
        if i%2: u = -u
        return_values.append(side_alpha(u, y+dy))
    ordered = np.sort(np.stack(return_values), axis=0)
    density = .76*ordered[0]+.24*ordered[1]
    crown = map_coordinates(top, [np.clip((z*.5+.5)*255,0,255),np.clip((x*.5+.5)*255,0,255)],order=1)
    density = np.minimum(density, .16+.85*crown)
    if needle:
        # Lower faces of a whorl admit skylight between neighbouring boughs.
        density -= .10*(.5+.5*np.cos(7*angle+variant+18*y))*np.clip(radius*1.4,0,1)
    trunk = np.hypot(x-stem_x,z-stem_z)/(np.maximum(.020,.059*(1-y)**2+.013))
    density = np.maximum(density, np.clip(1.18-trunk,0,1)*(y>=0)*(y<.93))
    density[(y<0)|(y>1)] = 0
    density[[0,-1],:,:]=0
    density[:,[0,-1],:]=0
    density[:,:,[0,-1]]=0
    return density.astype("f4")


def spray_atlas():
    hardwood=Image.open(ROOT/'game/hardwood-branches.webp').convert('RGBA')
    spruce=Image.open(ROOT/'game/canopy-data/sitka-branches.webp').convert('RGBA')
    sheet=Image.new('RGBA',(1024,768))
    for row in range(3):
        for col in range(4):
            if row==0:
                sx,sy=col%2*512,col//2*512
                tile=hardwood.crop((sx,sy,sx+512,sy+512))
            else:
                sx,sy=col*256,(0 if row==1 else 2)*256
                tile=spruce.crop((sx,sy,sx+256,sy+256))
                if row==1: tile=tile.transpose(Image.Transpose.ROTATE_90)
            alpha=tile.getchannel('A').point(lambda v:255 if v>26 else 0).getbbox()
            tile=tile.crop(alpha).resize((248,248),Image.Resampling.LANCZOS)
            sheet.paste(tile,(col*256+4,row*256+4))
    sheet.save(DEST/'branch-sprays.webp',quality=93,alpha_quality=100,method=6)


def bough_mesh(needle,variant,fine,limits):
    # A bough and its attached sprays are independent, bent 3D surfaces.
    # The woody skeleton still occupies depth when the viewer sees a leaf edge-on.
    rng=np.random.default_rng(4493+variant*211+int(needle)*127)
    vertices=[];normals=[];tex=[];faces=[]
    ranks=np.array([.012,.16,.32,.48,.64,.80,.925,.988])
    def profile(y,a):
        f=(a/(2*np.pi)%1)*8;i=int(f);t=f-i
        return max(.075,np.interp(y,ranks,(limits[:,i]*(1-t)+limits[:,(i+1)%8]*t)/235))
    def point(radius,y,a):
        return np.array([radius*np.cos(a),y,radius*np.sin(a)])
    def vertex(p,n,u,v,slot):
        vertices.append(p);normals.append(n)
        tex.append(((slot%4+(4+248*u)/256)/4,(slot//4+(4+248*v)/256)/3))
        return len(vertices)-1
    def stem(path,radii,slot=8):
        sides=5 if fine else 4
        off=len(vertices)
        for j,(p,r) in enumerate(zip(path,radii)):
            tangent=path[min(j+1,len(path)-1)]-path[max(0,j-1)]
            tangent=tangent/np.linalg.norm(tangent)
            side=np.cross(tangent,[0,0,1])
            if np.linalg.norm(side)<.08:side=np.cross(tangent,[1,0,0])
            side/=np.linalg.norm(side);up=np.cross(tangent,side)
            for i in range(sides+1):
                a=i*2*np.pi/sides;n=side*np.cos(a)+up*np.sin(a)
                vertex(p+n*r,n,i/sides,1-j/(len(path)-1),slot)
            if j:
                for i in range(sides):
                    k=off+(j-1)*(sides+1)+i
                    faces.extend([[k,k+1,k+sides+1],[k+sides+1,k+1,k+sides+2]])
    def spray(base,tip,a,width,droop,slot,tilt):
        dx=point(1,0,a+np.pi/2);dx[1]=tilt
        off=len(vertices)
        # The two sides wrap around the central branch. Alternating their
        # inclinations gives the canopy holes, separated twigs and real parallax.
        for j,t in enumerate((0.,.50,1.)):
            center=base*(1-t)+tip*t;center[1]+=droop*np.sin(t*np.pi)
            for i,u in enumerate((-1.,0.,1.)):
                p=center+width*(.48+.52*t)*u*dx
                p[1]-=abs(u)*abs(droop)*.58
                n=point(.40+.32*abs(u),.66,a+u*.75);n/=np.linalg.norm(n)
                vertex(p,n,(u+1)*.5,1-t,slot)
        for j in range(2):
            for i in range(2):
                k=off+j*3+i;faces.extend([[k,k+3,k+1],[k+1,k+3,k+4]])
    stem([point(0,.0,0),point(.012,.32,.3),point(.027,.62,1.),point(.018,.96,1.4)],
         [.064 if needle else .092,.043 if needle else .068,.023,.007],8+variant)
    turns=9 if needle else 7
    for ring in range(turns):
        y=(.16 if needle else .24)+ring*((.87 if needle else .86)-(.16 if needle else .24))/(turns-1)
        spokes=(5 if needle else 4)+(ring+variant)%2
        phase=ring*2.39996+rng.uniform(-.3,.3)
        for arm in range(spokes):
            a=phase+arm*(2*np.pi/spokes)+rng.uniform(-.15,.15)
            extent=profile(y+.045,a)*rng.uniform(.91,1.14)
            if not needle:extent=max(extent,.86*np.sin(np.pi*(y-.06))**.65)
            tipY=y+(rng.uniform(-.015,.033) if needle else rng.uniform(.07,.17))
            end=point(extent,min(.993,tipY),a)
            middle=point(extent*.47,y+(-.034 if needle else .035),a-.085)
            base=point(.01,y-(.010 if needle else .082),a)
            if not fine and (ring+arm)%2:continue
            if fine or ring%2==0:stem([base,middle,end],[.020 if needle else .031,.012,.003],8+variant)
            spray(middle*.80+base*.20,end,a,max(.055,extent*(.34 if needle else .43)),
                  -.026 if needle else .048,4*int(needle)+(ring+arm)%4,(-1)**arm*.18)
            pairs=(.46,.70,.88) if fine else (.62,)
            for j,t in enumerate(pairs):
                start=base*(1-t)+end*t;start[1]+=(-.027 if needle else .035)
                for sign in (-1,1):
                    az=a+sign*(.63+.24*t)
                    tip=start+point(extent*(.48-.17*t),(.016 if needle else .073)+.023*(j%2),az)
                    spray(start,tip,az,max(.065,extent*(.19 if needle else .28)),
                          -.020 if needle else .035,4*int(needle)+(j+ring+arm)%4,sign*.41)
    p=np.array(vertices);n=np.array(normals);idx=np.asarray(faces,'<u2')
    packed=np.zeros((len(p),8),dtype='<i2')
    packed[:,:3]=np.round(p*22000).clip(-32767,32767).astype('<i2')
    packed[:,3:6]=np.round(n*32767).astype('<i2')
    packed[:,6:]=np.round(np.clip(tex,0,1)*65535).astype('<u2').view('<i2')
    return packed,idx



def pack():
    DEST.mkdir(exist_ok=True)
    spray_atlas()
    sheet = Image.open(SOURCE).convert("RGBA")
    payload = bytearray(b"AFC1")
    receipt = []
    envelope = []
    for needle in (False, True):
        for variant,col in enumerate(([0,1,3,4] if not needle else [0,2,4,6])):
            def alpha(row):
                area=(col*256,row*256,(col+1)*256,(row+1)*256)
                return gaussian_filter(np.array(sheet.crop(area),dtype="f4")[:,:,3]/255, 2.15)
            field=make_field(alpha(2*int(needle)),alpha(2*int(needle)+1),variant,needle)
            # The far model shares topology between all the trees in one tile.
            # Radial sections at eight fixed bearings still retain each portrait's outline.
            rings = (.012,.16,.32,.48,.64,.80,.925,.988)
            radius = np.linspace(.025,1.04,100)
            for level in rings:
                for sector in range(8):
                    angle = sector*np.pi/4
                    coords = np.array([np.full(len(radius),(level+.035)/1.07*79),
                        (radius*np.sin(angle)+1.1)/2.2*53,(radius*np.cos(angle)+1.1)/2.2*53])
                    samples = map_coordinates(field,coords,order=1)
                    reach = radius[samples>.33]
                    envelope.append(round(235*(reach[-1] if len(reach) else .025)))
            counts=[]
            for fine in (True,False):
                packed,idx=bough_mesh(needle,variant,fine,np.array(envelope[-64:]).reshape(8,8))
                payload.extend(struct.pack('<II',len(packed),idx.size));payload.extend(packed.tobytes())
                payload.extend(idx.tobytes());counts.append(len(idx))
            receipt.append(dict(species="conifer" if needle else "broadleaf",atlasColumn=col,triangles=counts))
    DEST.mkdir(exist_ok=True)
    payload.extend(envelope)
    (DEST/'forest-forms.bin').write_bytes(payload)
    (ROOT/'tools/flight-crown-forms.json').write_text(json.dumps(receipt,indent=2)+'\n')
    print(len(payload), 'bytes', [row['triangles'] for row in receipt])


if __name__ == '__main__':
    pack()
