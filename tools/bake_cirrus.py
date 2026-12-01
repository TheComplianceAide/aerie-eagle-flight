"""Bake the repeating optical-density map from the credited cirrus photograph."""

import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps


def overlap_edges(field, width):
    """Overlap the two ends along the first axis; the new boundary is continuous."""
    t = np.linspace(0, 1, width)[:, None]
    weight = t * t * (3 - 2 * t)
    join = field[-width:] * (1 - weight) + field[:width] * weight
    return np.concatenate((join, field[width:-width]))


def bake(source, output):
    with Image.open(source) as image:
        rgb = np.asarray(ImageOps.exif_transpose(image).convert('RGB').resize(
            (864, 1152), Image.Resampling.LANCZOS), dtype=np.float32) / 255
    # Thin white ice scatters red light into a blue sky. Subtract the measured
    # clear-sky red/blue ratio, including its gradient toward the lower frame.
    clear = np.linspace(.22, .40, rgb.shape[0])[:, None]
    excess = (rgb[:, :, 0] - clear * rgb[:, :, 2]) / (1 - clear)
    density = np.clip((excess - .028) / .60, 0, 1)
    tile = overlap_edges(overlap_edges(density, 176).T, 144)
    # Long axis along the wind. Power-of-two sides allow filtered repeats on WebGL 1.
    image = Image.fromarray(np.uint8(np.rint(tile * 255)))
    image.resize((1024, 512), Image.Resampling.LANCZOS).save(output, quality=94, method=6)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='Cirrus clouds on a sunny day.jpg by Shocksingularity')
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    bake(args.source, args.output)
