"""Bake the body relief in game/fauna-shapes.js from each model's side picture.

The model is a 25x16 vertex mesh per side. Each entry is a 49x31 byte grid laid
over it: samples on even rows and columns are the half thickness at a vertex
(0 outside the outline); the samples between two vertices say where the outline
crosses that mesh edge. The profile is round (a neck comes out as narrow as it
is tall) and reaches zero on the outline, so the two skins meet there.

Run: python3 tools/fauna/build_fauna_shapes.py   (needs pillow and numpy)
Optional arguments: a folder of replacement pictures and the output file.
"""
import base64
import json
import re
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image

GAME = Path(os.environ.get('AERIE_GAME') or Path(__file__).resolve().parents[2] / 'game')
OVERLAY = Path(sys.argv[1]) if len(sys.argv) > 1 else GAME
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else GAME / 'fauna-shapes.js'
SOURCE = GAME / 'fauna-shapes.js'
MARKER = '// Original regional animal patch silhouettes.'
# Working pixels between two stored samples.
STEP = 4
COLS, ROWS = 48 * STEP + 1, 30 * STEP + 1
# The mesh edge sits just inside the alpha the shader keeps, so no hairline
# opens between the two skins where the texture is filtered.
CUT = 140


def picture(name):
    path = OVERLAY / name
    return Image.open(path if path.exists() else GAME / name).convert('RGBA')


def half_widths(alpha, aspect):
    """Round-section half width, in body lengths, on the working grid."""
    ys, xs = np.mgrid[0:ROWS, 0:COLS]
    inside = np.asarray(Image.fromarray(alpha).resize((COLS, ROWS), Image.BILINEAR)) > CUT
    point = np.stack([xs / (COLS - 1), ys / (ROWS - 1) * aspect], -1)
    pad = np.pad(inside, 1)
    ring = ~pad & (np.roll(pad, 1, 0) | np.roll(pad, -1, 0) | np.roll(pad, 1, 1) | np.roll(pad, -1, 1))
    ry, rx = np.nonzero(ring)
    edge = np.stack([(rx - 1) / (COLS - 1), (ry - 1) / (ROWS - 1) * aspect], -1).astype(np.float32)
    q = point[inside].astype(np.float32)
    near = np.concatenate([np.sqrt(((q[i:i + 400, None] - edge[None]) ** 2).sum(-1)).min(1)
                           for i in range(0, len(q), 400)])
    # Radius of the widest inscribed circle covering each pixel: the local girth.
    radius = np.zeros(len(q), np.float32)
    for k in np.argsort(-near):
        reach = near[k]
        if radius[k] >= reach:
            continue
        hit = ((q - q[k]) ** 2).sum(-1) <= reach * reach
        radius[hit] = np.maximum(radius[hit], reach)
    radius = np.maximum(radius, near)
    out = np.zeros((ROWS, COLS))
    out[inside] = np.sqrt(np.maximum(near * (2 * radius - near), 0))
    return out


def relief(key, kind, aspect, alpha):
    fish = kind == 'fish'
    thickness = min(.106, aspect * .32) if fish else min(.17, aspect * .30)
    # Width against height of the body's cross section.
    ratio = .7 if fish else 1.1 if 'seal' in key else 1.3 if re.search('frog|peeper', key) else \
        .85 if re.search('heron|cormorant|shag', key) else 1.0
    z = half_widths(alpha, aspect) * ratio
    # A deep body is narrowed as a whole: clipping it would leave flat sides.
    z *= min(1., thickness / max(np.percentile(z[z > 0], 98.5), 1e-6))
    height, width = alpha.shape
    a = alpha.astype(float)

    def covered(u, v):
        x, y = u * (width - 1), v * (height - 1)
        i, j = np.minimum(x.astype(int), width - 2), np.minimum(y.astype(int), height - 2)
        fx, fy = x - i, y - j
        return ((a[j, i] * (1 - fx) + a[j, i + 1] * fx) * (1 - fy)
                + (a[j + 1, i] * (1 - fx) + a[j + 1, i + 1] * fx) * fy) > CUT

    data = np.zeros((31, 49), np.uint8)
    gu, gv = np.meshgrid(np.linspace(0, 1, 25), np.linspace(0, 1, 16))
    inside = covered(gu, gv)
    for j in range(16):
        for i in range(25):
            if inside[j, i]:
                border = i in (0, 24) or j in (0, 15)
                half = 0 if border else z[j * 2 * STEP, i * 2 * STEP] / thickness
                data[j * 2, i * 2] = max(1, min(255, round(255 * half)))
    # Mesh edges, each from its first vertex: across, down, and the diagonal
    # that splits a cell from lower left to upper right.
    steps = np.linspace(0, 1, 33)
    for j in range(16):
        for i in range(25):
            for (i0, j0), (i1, j1), at in (((i, j), (i + 1, j), (j * 2, i * 2 + 1)),
                                           ((i, j), (i, j + 1), (j * 2 + 1, i * 2)),
                                           ((i, j + 1), (i + 1, j), (j * 2 + 1, i * 2 + 1))):
                if i1 > 24 or j0 > 15 or j1 > 15 or inside[j0, i0] == inside[j1, i1]:
                    continue
                # Walk out from the covered end to the first gap.
                walk = steps if inside[j0, i0] else 1 - steps
                seen = covered((i0 + (i1 - i0) * walk) / 24, (j0 + (j1 - j0) * walk) / 15)
                gap = int(np.argmin(seen)) if not seen.all() else len(walk) - 1
                t = walk[max(gap, 1)]
                data[at] = 1 + round(254 * float(t))
    return base64.b64encode(data.tobytes()).decode()


def blocks(text):
    """Every JSON object literal holding shapes, with its span in the file."""
    for match in re.finditer(r'(?:window\.faunaShapes=|Object\.assign\(window\.faunaShapes,)', text):
        start = text.index('{', match.end())
        value, length = json.JSONDecoder().raw_decode(text[start:])
        yield start, start + length, value


def main():
    text = SOURCE.read_text()
    atlas = {kind: picture('fauna-' + kind + '.webp') for kind in ('birds', 'fish')}
    out, last = [], 0
    for start, end, shapes in blocks(text):
        patch = MARKER in text[last:start]
        for key, shape in shapes.items():
            kind, aspect, rect = shape[:3]
            if len(shape) > 4:
                image = picture(shape[4])
                if patch:
                    aspect = shape[1] = image.height / image.width
            else:
                sheet = atlas[kind]
                left, top, w, h = rect
                image = sheet.crop((round(left * sheet.width), round(top * sheet.height),
                                    round((left + w) * sheet.width), round((top + h) * sheet.height)))
            shape[3] = relief(key, kind, aspect, np.asarray(image)[..., 3])
        dump = lambda v: json.dumps(v, separators=(',', ':'))
        if patch:
            body = '{\n' + ',\n'.join('  ' + dump(k) + ':' + dump(v) for k, v in shapes.items()) + '\n}'
        else:
            body = dump(shapes)
        out += [text[last:start], body]
        last = end
    out.append(text[last:])
    OUT.write_text(''.join(out))
    print(OUT, OUT.stat().st_size, 'bytes')


if __name__ == '__main__':
    main()
