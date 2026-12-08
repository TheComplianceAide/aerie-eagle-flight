"""Render view-independent layers of real tree specimens for the flight renderer.

Run with Python, ModernGL, NumPy and Pillow after fetch_woodland_models.py.
Each layer is a cross-section of one source mesh. In game the layers occupy
those same positions; there is no camera-facing billboard or per-tree LOD swap.
"""
import argparse
import json
from pathlib import Path

import moderngl
import numpy as np
from PIL import Image
from fetch_woodland_models import SPECIMENS, PINNED_GLB

ROOT = Path(__file__).resolve().parents[1]
SLICES, TILE, PAD = 6, 192, 4
SKY_VIEWS = np.array([[1, 1.6, .4], [-.4, 1.6, 1], [-1, 1.6, -.4], [.4, 1.6, -1]], 'f4')
SKY_VIEWS /= np.linalg.norm(SKY_VIEWS, axis=1)[:, None]

COMMON = """
vec3 orthoPoint(vec3 q,vec3 light) {
    vec3 right=normalize(cross(vec3(0,1,0),light)),up=cross(light,right);
    return vec3(dot(q,right),dot(q,up),-dot(q,light))/1.74;
}
"""
VERTEX = """#version 330
in vec3 posit,normal; in vec2 texCoord;
uniform vec3 origin,scale,viewLight; uniform int axis;
out vec3 q,face; out vec2 st;
""" + COMMON + """
void main(){
    q=(posit-origin)*scale; face=normal; st=texCoord;
    vec3 p=axis<0?orthoPoint(q,viewLight):
        axis==0?vec3(q.xy,-q.z):axis==1?vec3(q.zy,-q.x):vec3(q.xz,-q.y);
    gl_Position=vec4(p,1);
}
"""
FRAGMENT = """#version 330
in vec3 q,face; in vec2 st;
uniform sampler2D diffuse,opacity,sky0,sky1,sky2,sky3;
uniform vec3 lights[4]; uniform int axis,layer; uniform bool foliage,hasColor;
uniform vec2 uvScale,uvOffset; uniform vec3 baseColor;
layout(location=0) out vec4 albedo;
layout(location=1) out vec4 direction;
""" + COMMON + """
float skyVisibility(sampler2D map,vec3 light) {
    vec3 probe=orthoPoint(q,light)*.5+.5;
    return smoothstep(-.032,-.008,texture(map,probe.xy).r-probe.z);
}
void main(){
    vec2 uv=st*uvScale+uvOffset;
    // Scanned bark can include part of the ground. Keep the rooted stem.
    if(q.y<-.83 && length(q.xz)>.075+max(0.,q.y+1.)*.42)discard;
    if(foliage && texture(opacity,uv).r<.31)discard;
    if(axis<0){albedo=vec4(1);direction=vec4(0);return;}
    float depth=axis==0?q.z:axis==1?q.x:q.y;
    if(clamp(int(floor((depth*.5+.5)*6.)),0,5)!=layer)discard;
    vec3 c=baseColor*(hasColor?texture(diffuse,uv).rgb:vec3(1));
    float vis=.25*(skyVisibility(sky0,lights[0])+skyVisibility(sky1,lights[1])+
                   skyVisibility(sky2,lights[2])+skyVisibility(sky3,lights[3]));
    vec3 shell=normalize(vec3(q.x,(q.y+.12)*.70,q.z)+vec3(0,.001,0));
    vec3 n=normalize(face);
    if(foliage){
        if(dot(n,shell)<0.)n=-n;
        n=normalize(n*.38+shell*.62);
    }
    albedo=vec4(c*(.53+.52*sqrt(vis)),1);
    direction=vec4(n*.5+.5,1);
}
"""


def accessor(doc, buffer, index):
    a = doc['accessors'][index]
    view = doc['bufferViews'][a['bufferView']]
    if view.get('buffer', 0) != 0:
        raise ValueError('Unexpected second source buffer')
    dtype = np.dtype({5121:'u1', 5123:'<u2', 5125:'<u4', 5126:'<f4'}[a['componentType']])
    components = {'SCALAR':1, 'VEC2':2, 'VEC3':3}[a['type']]
    start = view.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.ndarray((a['count'], components), dtype, buffer, start,
                      (view.get('byteStride', dtype.itemsize * components), dtype.itemsize))


def texture(ctx, image):
    tex = ctx.texture(image.size, len(image.getbands()), image.tobytes())
    tex.build_mipmaps()
    return tex


def bake_tree(ctx, program, cache, name, tree, ordinal, sheets):
    folder = cache / name
    doc = json.loads((folder/(name+'.gltf')).read_bytes())
    model = doc['meshes'][tree]
    raw = np.memmap(folder/doc['buffers'][0]['uri'], dtype='u1', mode='r')
    minimum = np.min([doc['accessors'][p['attributes']['POSITION']]['min'] for p in model['primitives']], axis=0)
    maximum = np.max([doc['accessors'][p['attributes']['POSITION']]['max'] for p in model['primitives']], axis=0)
    trunk = next((p for p in model['primitives'] if p.get('woodlandPart')=='trunk' or 'trunk' in doc['materials'][p['material']]['name'].lower()
                  or doc['materials'][p['material']]['name'] == name),
                 min(model['primitives'], key=lambda p: doc['accessors'][p['attributes']['POSITION']]['min'][1]))
    wood = accessor(doc, raw, trunk['attributes']['POSITION'])
    foot = wood[wood[:,1] < minimum[1]+.04*(maximum[1]-minimum[1])]
    if not len(foot):
        foot = wood[wood[:,1] < np.percentile(wood[:,1], 2)]
    center = np.array([np.median(foot[:,0]), (maximum[1]+minimum[1])/2, np.median(foot[:,2])])
    rad = max(abs(maximum[[0,2]]-center[[0,2]]).max(), abs(minimum[[0,2]]-center[[0,2]]).max())
    program['origin'].value = tuple(center)
    program['scale'].value = (.997/rad, 1.994/(maximum[1]-minimum[1]), .997/rad)
    program['lights'].write(SKY_VIEWS.tobytes())
    white = texture(ctx, Image.new('RGB',(1,1),'white'))
    mask = texture(ctx, Image.open(folder/'foliage-opacity.jpg').convert('L')) if name not in PINNED_GLB else white
    items, allocated = [], ([white,mask] if mask is not white else [white])
    faces = 0
    for prim in model['primitives']:
        attrs = prim['attributes']
        mat = doc['materials'][prim['material']]
        indices = accessor(doc, raw, prim['indices'])
        faces += indices.size//3
        fields = [accessor(doc, raw, attrs[k]) for k in ('POSITION','NORMAL')]
        fields.append(accessor(doc, raw, attrs['TEXCOORD_0']) if 'TEXCOORD_0' in attrs
                      else np.zeros((len(fields[0]),2), dtype='f4'))
        vertices = ctx.buffer(np.column_stack(fields).astype('f4',copy=False).tobytes())
        index = ctx.buffer(indices.tobytes())
        vao = ctx.vertex_array(program, [(vertices, '3f 3f 2f', 'posit','normal','texCoord')],
                               index_buffer=index, index_element_size=indices.dtype.itemsize)
        cfg = mat['pbrMetallicRoughness']
        slot = cfg.get('baseColorTexture')
        tex = white
        opacity = mask
        if slot:
            uri = doc['images'][doc['textures'][slot['index']]['source']]['uri']
            picture = Image.open(folder/uri).convert('RGBA')
            tex = texture(ctx,picture.convert('RGB'))
            if name in PINNED_GLB and mat.get('alphaMode')=='MASK':
                opacity=texture(ctx,picture.getchannel('A'))
                allocated.append(opacity)
            allocated.append(tex)
        transform = (slot or {}).get('extensions', {}).get('KHR_texture_transform', {})
        is_leaf = any(word in mat['name'].lower() for word in ('leaves','needles','twig')) if name not in PINNED_GLB else mat.get('alphaMode')=='MASK'
        items.append((vao,tex,opacity,is_leaf,cfg.get('baseColorFactor',[1,1,1])[:3],transform))
        allocated.extend((vertices,index,vao))
    def draw(axis, layer):
        program['axis'].value, program['layer'].value = axis, layer
        for vao, tex, opacity, is_leaf, color, transform in items:
            tex.use(0)
            opacity.use(1)
            program['foliage'].value = is_leaf
            program['hasColor'].value = tex is not white
            program['baseColor'].value = tuple(color)
            program['uvScale'].value = tuple(transform.get('scale', (1,1)))
            program['uvOffset'].value = tuple(transform.get('offset', (0,0)))
            vao.render()
    shadows = []
    for view in SKY_VIEWS:
        shadow = ctx.depth_texture((512,512))
        shadow.compare_func = ''
        shadow.repeat_x = shadow.repeat_y = False
        framebuffer = ctx.framebuffer(depth_attachment=shadow)
        framebuffer.use()
        framebuffer.clear(depth=1)
        program['viewLight'].value = tuple(view)
        draw(-1,0)
        shadows.append(shadow)
        allocated.extend((framebuffer,shadow))
    for i, shadow in enumerate(shadows):
        shadow.use(i+2)
    size = (TILE-PAD*2)*3
    buffers = [ctx.texture((size,size),4) for _ in sheets]
    depth = ctx.depth_renderbuffer((size,size))
    fb = ctx.framebuffer(buffers,depth)
    allocated.extend([fb,depth,*buffers])
    fb.use()
    for axis in range(3):
        for layer in range(SLICES):
            fb.clear(0,0,0,0,depth=1)
            draw(axis,layer)
            x = (ordinal%2*SLICES+layer)*TILE+PAD
            y = (ordinal//2*3+axis)*TILE+PAD
            for idx, sheet in enumerate(sheets):
                data=fb.read(attachment=idx,components=4,alignment=1)
                tile=Image.frombytes('RGBA',(size,size),data).transpose(Image.Transpose.FLIP_TOP_BOTTOM)
                tile=tile.resize((TILE-2*PAD,TILE-2*PAD),Image.Resampling.LANCZOS)
                sheet.paste(tile,(x,y))
    for obj in reversed(allocated):
        obj.release()
    return dict(asset=name, mesh=model.get('name',tree), sourceTriangles=faces,
                sourceHeightM=round(float(maximum[1]-minimum[1]),3), url=('https://tevy.dev/models/' if name in PINNED_GLB else 'https://polyhaven.com/a/')+name)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('cache',type=Path)
    args=p.parse_args()
    ctx=moderngl.create_standalone_context(require=330)
    ctx.enable(moderngl.DEPTH_TEST)
    program=ctx.program(vertex_shader=VERTEX,fragment_shader=FRAGMENT)
    for slot, name in enumerate(['diffuse','opacity','sky0','sky1','sky2','sky3']):
        program[name].value=slot
    sheets=[Image.new('RGBA',(12*TILE,12*TILE)) for _ in range(2)]
    records=[]
    for i,(name,mesh) in enumerate(SPECIMENS):
        record=bake_tree(ctx,program,args.cache,name,mesh,i,sheets)
        print(record,flush=True)
        records.append(record)
    for mobile in (False,True):
        folder=ROOT/'game'/'flight-objects'/('touch' if mobile else '')
        for sheet,name in zip(sheets,('woodland-colour','woodland-normals')):
            result=sheet.resize((1152,1152),Image.Resampling.LANCZOS) if mobile else sheet
            result.save(folder/(name+'.webp'),quality=91 if not mobile else 87,alpha_quality=100,method=6)
    (ROOT/'tools'/'woodland-models.json').write_text(json.dumps(records,indent=2)+'\n',encoding='utf8')


if __name__=='__main__':
    main()
