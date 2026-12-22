"""Derive the patch species from the game's own plumage cells.

Each texture starts from a related bird (or the harbor seal) already shipped with
the game: the cell is warped to the new outline, then every feather tract is
recoloured while its grain and form light are kept. No other outside pixels
are used. Requires pillow and numpy.

Run from anywhere: python3 tools/fauna/build_animal_patch.py
It writes the fauna-<species>.webp files, then run build_fauna_shapes.py.
"""
import json
import re
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import plumage as kit  # noqa: E402

GAME = Path(os.environ.get('AERIE_GAME') or Path(__file__).resolve().parents[2] / 'game')
W = 256


def cells():
    src = (GAME / 'fauna-shapes.js').read_text()
    rects = {m[1]: [float(v) for v in m[2].split(',')]
             for m in re.finditer(r'"([a-z-]+)":\["(?:birds|fish)",[0-9.]+,\[([0-9.,]+)\]', src)}
    atlas = Image.open(GAME / 'fauna-birds.webp').convert('RGBA')

    def cell(name):
        if name == 'harbor-seal':
            return kit.as_float(Image.open(GAME / 'fauna-acadia-harbor-seal.webp'))
        left, top, w, h = rects[name]
        aw, ah = atlas.size
        return kit.as_float(atlas.crop((round(left * aw), round(top * ah),
                                        round((left + w) * aw), round((top + h) * ah))))
    return cell


def warp(a, moves, fixed, pad=(0, 0, 0, 0)):
    """moves: (from, to) pairs; fixed: points that stay. pad: left, top, right, bottom."""
    left, top, right, bottom = pad
    pairs = [(x, y, x + left, y + top) for x, y in fixed]
    pairs += [(f[0], f[1], t[0] + left, t[1] + top) for f, t in moves]
    return kit.tps(a, pairs, (a.shape[1] + left + right, a.shape[0] + top + bottom))


def shift(pts, pad):
    return [(x + pad[0], y + pad[1]) for x, y in pts]


# ---------------------------------------------------------------- gulls
GULL_MANTLE = [(62, 66), (71, 50), (88, 37), (118, 47), (160, 77), (207, 103), (212, 108), (190, 112),
               (150, 116), (112, 112), (84, 101), (68, 84)]


def california_gull(cell):
    a = cell('common-gull')
    kit.repaint(a, kit.mask(a, GULL_MANTLE, 1.), '#7c838c', sigma=3)
    kit.paint(a, kit.ellipse(a, 13.5, 33.5, 2.8, 2.2, soft=.5), '#c23b2a')
    kit.paint(a, kit.ellipse(a, 9.5, 34.5, 1.8, 2., soft=.4), '#201a18', .9)
    kit.eye(a, 45, 19.3, 3.3, '#2a1c12', .6, ring='#a3362a', ring_width=.8)
    return a


def great_black_backed_gull(cell):
    a = cell('common-gull')
    a = warp(a, [((14, 30), (13, 28)), ((18, 37), (18, 40)), ((4, 37), (2, 39))],
             [(45, 19), (60, 2), (30, 26), (32, 36), (90, 50), (150, 120), (260, 126), (80, 130), (80, 170),
              (100, 170), (20, 100), (200, 30), (0, 0), (263, 0), (0, 176), (263, 176)])
    mantle = kit.mask(a, [(60, 66), (70, 49), (88, 36), (118, 46), (162, 76), (214, 104), (216, 112),
                          (190, 112), (150, 117), (112, 113), (82, 102), (66, 84)], 1.)
    kit.repaint(a, mantle, '#2f3237', sigma=3, form=.8)
    bill = kit.mask(a, [(1, 35), (10, 30), (31, 25), (33, 34), (18, 40), (8, 40), (2, 41)], .6)
    kit.repaint(a, bill, '#d8b64a', sigma=3, ref=.45)
    kit.paint(a, kit.ellipse(a, 13, 35.5, 3.2, 2.4, soft=.5), '#c4382a')
    legs = kit.mask(a, [(52, 128), (110, 126), (112, 176), (50, 176)], .8)
    kit.repaint(a, legs, '#c6a196', sigma=3)
    kit.eye(a, 45, 19.3, 3.3, '#cbb26a', .5, ring='#a8332a', ring_width=1.)
    return a


# ---------------------------------------------------------------- raptors from the peregrine
P_WING = [(61, 55), (72, 40), (88, 33), (112, 40), (134, 52), (178, 88), (222, 130), (263, 166), (234, 160),
          (190, 142), (158, 128), (118, 112), (84, 90), (66, 70)]
P_UNDER = [(24, 36), (44, 38), (64, 42), (62, 68), (84, 90), (118, 112), (158, 128), (190, 143), (212, 164),
           (170, 152), (150, 162), (128, 172), (102, 168), (72, 133), (44, 96), (28, 62)]
P_TAIL = [(178, 128), (206, 134), (263, 176), (264, 186), (248, 190), (200, 168), (176, 148)]
P_HEAD = [(14, 20), (30, 4), (52, 0), (72, 7), (86, 24), (90, 38), (72, 44), (56, 42), (40, 36), (28, 34),
          (18, 30)]
P_LEGS = [(46, 156), (92, 150), (104, 162), (130, 150), (142, 168), (140, 193), (44, 193)]


def osprey(cell):
    a = cell('peregrine')
    # Underparts lose the falcon's barring: large sigma keeps it as grain, then drop grain.
    kit.repaint(a, kit.mask(a, P_UNDER, 1.2), '#e6e1d5', keep=.22, form=.35, sigma=7)
    kit.repaint(a, kit.mask(a, P_WING, 1.), '#4d3a2c', keep=.9, sigma=3, form=.8)
    kit.repaint(a, kit.mask(a, P_HEAD, 1.), '#ebe6da', keep=.3, form=.3, sigma=5)
    crown = kit.mask(a, [(40, 3), (58, 2), (74, 9), (68, 14), (50, 8)], 1.2, 2., 4)
    kit.paint(a, crown, '#5a4636', .7)
    stripe = kit.mask(a, [(14, 20), (26, 11), (40, 11), (58, 20), (78, 30), (96, 46), (86, 50), (66, 38),
                          (46, 27), (30, 22), (18, 25)], .8, 2., 3)
    kit.paint(a, stripe, '#3b2b22', .95)
    kit.speckle(a, kit.mask(a, [(44, 52), (78, 56), (76, 76), (50, 78)], 3.), '#5b4331', 3.5, .28, 9, .85)
    tail = kit.mask(a, P_TAIL, .8)
    kit.repaint(a, tail, '#8d7c68', keep=.6, sigma=3)
    kit.bars(a, tail, '#3a2c21', 13, .45, .87, amount=.9)
    cere = kit.mask(a, [(10, 19), (20, 13), (27, 18), (22, 27), (13, 27)], .5)
    kit.repaint(a, cere, '#76828a', keep=.6, sigma=2, ref=.55)
    kit.paint(a, kit.mask(a, [(1, 30), (4, 22), (11, 19), (13, 27), (7, 30), (6, 33)], .4), '#24262a', .85)
    kit.repaint(a, kit.mask(a, P_LEGS, .8), '#b9b7ac', keep=.8, sigma=3)
    for x0 in (48, 92, 118):
        kit.paint(a, kit.ellipse(a, x0, 188, 5, 3, soft=1.), '#2b2620', .45)
    kit.eye(a, 31.2, 13.6, 4.4, '#d9ad2c', .5, ring='#2a211b', ring_width=1.)
    return a


def broad_winged_hawk(cell):
    a = cell('peregrine')
    kit.repaint(a, kit.mask(a, P_WING, 1.), '#54402f', keep=.95, sigma=3, form=.85)
    under = kit.mask(a, P_UNDER, 1.2)
    kit.repaint(a, under, '#dccbb1', keep=.45, form=.55, sigma=6)
    chest = under * kit.mask(a, [(34, 58), (80, 60), (120, 116), (150, 130), (140, 168), (80, 150), (40, 100)], 6.)
    kit.bars(a, chest, '#8c4f30', 8.5, .42, .12, amount=.85, wobble=2.5)
    kit.speckle(a, kit.mask(a, [(36, 56), (76, 58), (80, 82), (48, 86)], 4.), '#8a4a2c', 4., .55, 11, .8)
    head = kit.mask(a, P_HEAD, 1.)
    kit.repaint(a, head, '#5d4838', keep=.8, sigma=3)
    kit.paint(a, kit.mask(a, [(18, 29), (30, 30), (50, 40), (56, 50), (36, 46), (26, 38)], 2., 1.5, 5), '#e3d6c0', .85)
    kit.paint(a, kit.stroke(a, [(26, 27), (38, 36), (44, 46)], 3.6, 1.), '#342519', .7)
    tail = kit.mask(a, P_TAIL, .8)
    kit.repaint(a, tail, '#2f2620', keep=.5, sigma=3, ref=.3)
    kit.bars(a, tail, '#d9cfbc', 34, .34, .87, seed=4, amount=.92, wobble=.6)
    kit.eye(a, 31.2, 13.6, 4.2, '#8a5a22', .55, ring='#c99b2e', ring_width=1.2)
    return a


# ---------------------------------------------------------------- large soarers from the raven
R_HEAD = [(28, 14), (44, 3), (66, 1), (84, 10), (94, 28), (88, 40), (70, 42), (50, 36), (34, 30)]
R_BILL = [(1, 28), (8, 17), (22, 8), (34, 9), (40, 22), (44, 30), (26, 31), (12, 30), (4, 33)]
R_WING = [(72, 68), (90, 56), (118, 58), (168, 84), (212, 112), (204, 130), (168, 128), (120, 110), (86, 92)]
R_FLIGHT = [(128, 100), (172, 98), (214, 118), (258, 160), (264, 176), (232, 172), (190, 144), (146, 122)]
R_UNDER = [(30, 40), (52, 40), (80, 46), (74, 70), (90, 94), (124, 114), (168, 132), (186, 146), (140, 152),
           (100, 152), (62, 132), (40, 96), (34, 62)]
R_LEGS = [(56, 144), (130, 142), (134, 174), (54, 174)]
R_ANCHOR = [(100, 60), (150, 90), (210, 120), (256, 170), (120, 150), (64, 172), (118, 172), (60, 120),
            (160, 40), (0, 80), (0, 173), (263, 0), (263, 173)]


def california_condor(cell):
    a = cell('raven')
    # Smaller, hook-billed head carried low on a thick ruff.
    a = warp(a, [((2, 27), (12, 36)), ((10, 16), (18, 22)), ((32, 10), (36, 14)), ((65, 3), (64, 11)),
                 ((90, 22), (86, 27)), ((40, 34), (44, 34))], R_ANCHOR + [(40, 70), (100, 30)])
    kit.repaint(a, kit.mask(a, [(20, 30), (90, 30), (263, 150), (263, 174), (60, 174), (20, 90)], 2.),
                '#211f1e', keep=.95, sigma=3, form=.8)
    head = kit.mask(a, [(34, 17), (46, 9), (64, 9), (80, 20), (86, 34), (72, 44), (56, 38), (42, 34)], 1., 1.5, 3)
    kit.repaint(a, head, '#c4614a', keep=.25, form=.35, sigma=4, ref=.16)
    kit.speckle(a, head, '#8e3a34', 4., .3, 21, .55)
    kit.paint(a, kit.ellipse(a, 58, 33, 15, 7, .3, soft=3.), '#d98a4c', .65)
    bill = kit.mask(a, [(12, 36), (14, 27), (24, 18), (36, 17), (43, 30), (30, 33), (19, 33), (17, 38)], .5)
    kit.repaint(a, bill, '#cfc3ac', keep=.5, form=.45, sigma=3, ref=.17)
    kit.paint(a, kit.mask(a, [(30, 17), (38, 16), (44, 31), (34, 32)], 1.5), '#3c3430', .75)
    kit.eye(a, 53, 21, 3.4, '#8e2a22', .5)
    ruff = kit.mask(a, [(44, 36), (70, 42), (92, 32), (104, 48), (92, 64), (62, 62), (42, 52)], 1., 4., 9, 3.)
    kit.repaint(a, ruff, '#171514', keep=1.3, sigma=2)
    kit.speckle(a, kit.stroke(a, [(108, 90), (140, 99), (170, 114), (188, 124)], 10., 4.), '#8f8b83', 2.4, .5, 23, .6)
    kit.repaint(a, kit.mask(a, R_LEGS, .8), '#9a8f82', keep=.9, sigma=3, ref=.2)
    return a


def griffon_vulture(cell):
    pad = (20, 10, 2, 0)
    a = cell('raven')
    a = warp(a, [((2, 27), (34, 38)), ((32, 10), (50, 30)), ((65, 3), (70, 26))],
             R_ANCHOR + [(40, 70), (100, 30)], pad)
    body = kit.mask(a, shift([(20, 26), (80, 30), (160, 66), (216, 110), (200, 140), (150, 152), (90, 156),
                              (50, 130), (30, 80)], pad), 2.)
    kit.repaint(a, body, '#a2805a', keep=1., sigma=3, form=.6, ref=.14)
    kit.repaint(a, kit.mask(a, shift(R_FLIGHT, pad), 1.), '#46362a', keep=1., sigma=3, form=.8)
    kit.speckle(a, body, '#c9ac82', 6., .22, 31, .55)
    old = kit.mask(a, shift([(0, 0), (92, 0), (86, 30), (66, 44), (42, 56), (0, 60)], pad), 2.)
    a *= (1 - old)[..., None]
    # The long downy neck and small head, lifted from the goose cell.
    g = cell('goose')
    neck = g.copy()
    cut = kit.mask(neck, [(0, 0), (66, 0), (72, 36), (80, 62), (82, 74), (50, 78), (34, 56), (0, 46)], 1.5)
    neck *= cut[..., None]
    kit.repaint(neck, np.clip(neck[:, :, 3] * 3, 0, 1), '#d5ccb8', keep=.18, form=0., sigma=12)
    kit.speckle(neck, np.clip(neck[:, :, 3] * 2, 0, 1), '#bcae96', 2.2, .3, 37, .6)
    kit.shade_form(neck, np.clip(neck[:, :, 3] * 2, 0, 1), .3)
    canvas = np.zeros_like(a)
    h, w = min(a.shape[0], neck.shape[0]), neck.shape[1]
    canvas[2:h, 4:4 + w] = neck[:h - 2, :w]
    a = canvas + a * (1 - canvas[:, :, 3:4])
    ruff = kit.ellipse(a, 80, 78, 30, 15, -.35, soft=2.2, ragged=2., seed=17)
    kit.cover(a, ruff * .98, '#d6c9b0')
    kit.speckle(a, ruff, '#a8977c', 3.2, .3, 19, .5)
    kit.shade_form(a, ruff, .3)
    bill = kit.mask(a, [(5, 34), (10, 25), (24, 20), (32, 24), (32, 36), (20, 36), (14, 40), (7, 43)], .5)
    kit.cover(a, bill * .99, '#b6a780')
    kit.paint(a, kit.stroke(a, [(8, 36), (20, 31), (32, 31)], 1.4, .4), '#4d4231', .8)
    kit.paint(a, kit.ellipse(a, 14, 27, 5, 3, -.4, soft=.8), '#d5c9a4', .7)
    kit.eye(a, 41, 19, 3.4, '#a8701e', .5, ring='#55483a', ring_width=1.)
    kit.repaint(a, kit.mask(a, shift(R_LEGS, pad), .8), '#8d8172', keep=.9, sigma=3, ref=.2)
    return a


def bearded_vulture(cell):
    pad = (0, 0, 24, 6)
    a = cell('raven')
    a = warp(a, [((256, 170), (284, 178)), ((230, 150), (250, 158)), ((2, 27), (4, 30))],
             [(100, 60), (150, 90), (120, 150), (64, 172), (118, 172), (60, 120), (160, 40), (0, 80),
              (0, 173), (65, 3), (32, 10), (54, 16), (40, 70), (180, 100), (263, 0)], pad)
    kit.repaint(a, kit.mask(a, R_UNDER, 2.), '#bd7b42', keep=.7, form=.45, sigma=4, ref=.14)
    wing = kit.mask(a, [(72, 62), (92, 50), (124, 52), (176, 84), (226, 120), (284, 174), (280, 182),
                        (228, 168), (170, 132), (116, 110), (84, 90)], 1.5)
    kit.repaint(a, wing, '#4a4b50', keep=1.1, sigma=3, form=.8)
    for k, x0 in enumerate((96, 110, 124, 138, 154, 118, 136)):
        y0 = 72 + 6 * k if k < 5 else 66 + 8 * (k - 4)
        kit.paint(a, kit.stroke(a, [(x0, y0), (x0 + 22, y0 + 12)], 1.3, .5, True), '#bfb8a8', .6)
    head = kit.mask(a, R_HEAD + [(90, 50), (50, 56), (30, 42)], 1., 2., 6)
    kit.repaint(a, head, '#dcae72', keep=.35, form=.35, sigma=4, ref=.13)
    kit.paint(a, kit.stroke(a, [(34, 18), (50, 15), (62, 19), (74, 28)], 7., 1.2, True), '#1b1614', .95)
    bill = kit.mask(a, R_BILL, .5)
    kit.repaint(a, bill, '#6e655a', keep=.7, form=.6, sigma=3, ref=.17)
    for dx in range(4):
        kit.cover(a, kit.stroke(a, [(34 + dx * 3, 30), (30 + dx * 3, 40 + dx), (27 + dx * 3, 47 + dx)],
                                2.6, 1.2, True) * .85, '#1a1513')
    kit.eye(a, 54, 16.5, 3.6, '#d9c78a', .5, ring='#a62e1e', ring_width=1.3)
    kit.repaint(a, kit.mask(a, R_LEGS, .8), '#8b6b4e', keep=.9, sigma=3, ref=.2)
    return a


# ---------------------------------------------------------------- cormorants from the heron
H_FIXED = [(75, 98), (112, 52), (200, 74), (256, 150), (176, 140), (130, 44), (0, 219), (260, 0), (260, 219),
           (0, 90), (130, 126)]


def cormorant_body(cell, pad):
    a = cell('heron')
    # Short legs set far back, a shorter hooked bill and a thicker neck.
    return warp(a, [((4, 13), (34, 18)), ((40, 4), (60, 4)), ((40, 12), (60, 16)),
                    ((96, 214), (122, 168)), ((190, 212), (184, 167)), ((142, 180), (148, 158)),
                    ((168, 180), (170, 158)), ((150, 140), (152, 140)), ((110, 40), (116, 40)),
                    ((78, 34), (72, 35)), ((82, 62), (74, 66))], H_FIXED, pad)


def cormorant(cell, shag=False):
    pad = (0, 14, 0, 0)
    a = cormorant_body(cell, pad)
    everything = np.clip(a[:, :, 3] * 3, 0, 1)
    kit.repaint(a, everything, '#232a28' if shag else '#232326', keep=1., sigma=3.5, form=.55)
    back = kit.mask(a, shift([(108, 62), (136, 42), (186, 60), (232, 108), (250, 138), (200, 130), (150, 112)], pad), 2.)
    kit.repaint(a, back, '#26332e' if shag else '#41372c', keep=1.1, sigma=3, form=.7)
    kit.scallops(a, back, '#111212', 12., 41, .75)
    kit.repaint(a, kit.mask(a, shift([(96, 132), (215, 134), (210, 176), (96, 178)], pad), 1.) * everything,
                '#1f1c1b', keep=.9, sigma=3)
    dark = '#1f2926' if shag else '#212124'
    kit.cover(a, kit.ellipse(a, 103, 16, 25, 11, .1, soft=.6), dark)
    kit.paint(a, kit.ellipse(a, 100, 19, 20, 9, soft=2.) * np.clip(a[:, :, 3] * 2, 0, 1), dark)
    kit.cover(a, kit.stroke(a, [(79, 16), (58, 21), (38, 30)], 8., .4, True), '#514b41')
    bill = kit.mask(a, [(32, 31), (48, 23), (66, 14), (82, 11), (82, 22), (62, 24), (40, 33)], .5)
    kit.repaint(a, bill * everything, '#54503f' if shag else '#7d7568', keep=.7, form=.5, sigma=3, ref=.3)
    kit.cover(a, kit.stroke(a, [(38, 30), (33, 33), (34, 38)], 3.2, .4, True), '#3f3a32')
    kit.paint(a, kit.stroke(a, [(80, 18), (60, 23), (40, 31)], 1., .4), '#15130f', .8)
    if shag:
        kit.paint(a, kit.stroke(a, [(62, 24), (76, 23), (90, 20)], 3.6, .5, True), '#d5b23c', .95)
        for k in range(4):
            kit.cover(a, kit.stroke(a, [(90 + k * 3, 9), (84 + k * 3, 1 + k % 2), (87 + k * 3, -3)], 3.4, .5, True),
                      '#1d2623')
        kit.eye(a, 91, 16, 3.6, '#3fa978', .48, ring='#5a6a55')
    else:
        pouch = kit.mask(a, [(64, 16), (86, 13), (100, 17), (99, 29), (90, 35), (80, 26), (62, 24)], .8, 1.2, 5)
        kit.paint(a, pouch * everything, '#cf842a', .93)
        kit.eye(a, 91, 16, 3.6, '#3fc4a8', .48, ring='#7a5a24')
    return a


def european_shag(cell):
    return cormorant(cell, True)


# ---------------------------------------------------------------- guillemot, killdeer
def black_guillemot(cell):
    a = cell('shearwater')
    a = warp(a, [((3, 41), (5, 35)), ((14, 34), (16, 32))],
             [(47, 19), (62, 2), (34, 30), (42, 40), (100, 60), (180, 100), (261, 138), (80, 150), (100, 162),
              (130, 120), (0, 0), (263, 0), (0, 166), (263, 166)])
    body = kit.mask(a, [(0, 0), (263, 0), (263, 140), (190, 136), (130, 134), (80, 136), (30, 100), (0, 60)], 1.5)
    kit.repaint(a, body * np.clip(a[:, :, 3] * 3, 0, 1), '#211e20', keep=.75, form=.22, sigma=5)
    patch = kit.mask(a, [(92, 70), (108, 60), (134, 62), (168, 78), (178, 90), (152, 95), (120, 92), (99, 84)],
                     1., 2.5, 8)
    kit.repaint(a, patch, '#e4e0d6', keep=.8, form=.3, sigma=3, ref=.1)
    legs = kit.mask(a, [(52, 137), (120, 131), (122, 167), (50, 167)], .8)
    kit.repaint(a, legs, '#c9362a', keep=.8, form=.4, sigma=3)
    kit.paint(a, kit.stroke(a, [(2, 37), (16, 33), (32, 30)], 2., .6), '#0f0d0d', .85)
    kit.eye(a, 47, 19, 3.2, '#2b1a10', .6, ring='#35302f')
    return a


def killdeer(cell):
    a = cell('plover')
    al = np.clip(a[:, :, 3] * 3, 0, 1)
    back = kit.mask(a, [(52, 2), (80, 16), (92, 36), (128, 52), (180, 82), (263, 104), (263, 114), (190, 118),
                        (150, 100), (112, 80), (90, 58), (72, 34), (58, 14)], 1.)
    kit.repaint(a, back * al, '#7b634a', keep=.22, form=.3, sigma=4)
    under = kit.mask(a, [(30, 44), (52, 46), (80, 40), (100, 70), (130, 94), (180, 112), (180, 126), (120, 128),
                         (80, 122), (50, 96), (36, 66)], 1.)
    kit.repaint(a, under * al, '#ece8de', keep=.18, form=.1, sigma=8)
    head = kit.mask(a, [(18, 36), (28, 14), (50, 2), (72, 6), (86, 26), (84, 40), (64, 46), (40, 44)], 1.)
    kit.repaint(a, head * al, '#7b634a', keep=.2, form=.15, sigma=8)
    white = '#ece8de'
    black = '#1d1a18'
    kit.paint(a, kit.ellipse(a, 30, 25, 7, 5.5, -.2, soft=.8), white)
    kit.paint(a, kit.stroke(a, [(30, 16), (42, 8), (54, 9)], 5., .7), black, .95)
    kit.paint(a, kit.stroke(a, [(26, 33), (40, 29), (56, 31), (66, 36)], 6., .8, True), '#3a2c22', .9)
    kit.paint(a, kit.stroke(a, [(53, 18), (66, 21), (76, 30)], 3., .8, True), white, .9)
    kit.paint(a, kit.mask(a, [(32, 40), (58, 38), (84, 40), (88, 50), (60, 52), (38, 50)], .8, 1., 3) * al, white)
    kit.paint(a, kit.mask(a, [(38, 49), (60, 51), (90, 46), (96, 57), (68, 64), (42, 61)], .8, 1.5, 5) * al, black, .96)
    kit.paint(a, kit.mask(a, [(44, 70), (66, 74), (100, 66), (108, 76), (74, 87), (50, 80)], .8, 1.5, 7) * al, black, .96)
    rump = kit.mask(a, [(172, 98), (214, 100), (236, 108), (206, 116), (176, 110)], 2.)
    kit.repaint(a, rump * al, '#b4662d', keep=.5, form=.3, sigma=4)
    kit.paint(a, kit.stroke(a, [(218, 106), (250, 108)], 5., 1.), black, .8)
    legs = kit.mask(a, [(60, 126), (132, 126), (134, 184), (58, 184)], .8)
    kit.repaint(a, legs * al, '#b9a290', keep=.8, sigma=3)
    kit.paint(a, kit.mask(a, [(0, 40), (16, 34), (28, 33), (30, 40), (14, 44), (2, 45)], .5) * al, '#17140f', .92)
    kit.eye(a, 48, 23, 4., '#2a170c', .62, ring='#d4461f', ring_width=1.5)
    return a


# ---------------------------------------------------------------- gamebirds from the mallard hen
M_HEAD = [(30, 32), (38, 12), (56, 2), (80, 8), (92, 28), (90, 50), (76, 56), (56, 50), (40, 44)]
M_LEGS = [(70, 142), (146, 140), (148, 179), (66, 179)]


def grouse_body(cell, pad):
    a = cell('mallard-hen')
    # Short gallinaceous bill, small head, shorter legs and a full tail.
    return warp(a, [((3, 53), (25, 36)), ((12, 46), (28, 31)), ((24, 47), (32, 38)), ((64, 4), (66, 10)),
                    ((90, 30), (86, 32)), ((86, 170), (86, 160)), ((132, 172), (130, 162)),
                    ((258, 107), (258, 118))],
                [(52, 18), (40, 30), (40, 70), (60, 120), (130, 60), (130, 140), (200, 70), (210, 120),
                 (0, 0), (0, 100), (0, 178), (263, 0), (263, 178), (80, 144), (140, 144)], pad)


def gamebird(cell, base, belly, bar, comb=False, crest=False):
    pad = (0, 12, 8, 0)
    a = grouse_body(cell, pad)
    al = np.clip(a[:, :, 3] * 3, 0, 1)
    body = kit.mask(a, shift([(20, 30), (60, 0), (100, 30), (270, 90), (270, 150), (150, 150), (60, 140), (30, 90)], pad), 2.)
    kit.repaint(a, body * al, base, keep=1.15, form=.45, sigma=6)
    under = kit.mask(a, shift([(36, 62), (70, 70), (110, 110), (180, 122), (220, 118), (190, 146), (110, 152), (52, 126)], pad), 4.)
    kit.repaint(a, under * al, belly, keep=.9, form=.45, sigma=6)
    kit.bars(a, under * al, bar, 9., .4, .12, amount=.6, wobble=3.)
    kit.speckle(a, body * al, bar, 3.4, .16, 51, .6)
    if crest:
        tuft = kit.mask(a, shift([(54, 10), (66, -1), (82, -3), (80, 6), (86, 12), (68, 14)], pad), .7, 2.5, 27, 1.8)
        kit.cover(a, tuft * .94, '#7d6a53')
        kit.speckle(a, tuft, '#3d3024', 2.2, .4, 29, .8)
    erase = kit.mask(a, shift([(0, 20), (30, 20), (31, 28), (27, 34), (32, 42), (30, 56), (0, 56)], pad), .6)
    a *= (1 - erase)[..., None]
    al = np.clip(a[:, :, 3] * 3, 0, 1)
    kit.cover(a, kit.mask(a, shift([(24, 35), (31, 27), (40, 28), (40, 38), (31, 39), (26, 39)], pad), .5), '#5d4f3d')
    kit.paint(a, kit.stroke(a, shift([(26, 36), (40, 36)], pad), 1., .4), '#241c14', .8)
    if comb:
        kit.paint(a, kit.stroke(a, shift([(44, 10), (52, 7), (62, 11)], pad), 4.2, .7, True), '#c8321f', .95)
    kit.eye(a, 52 + pad[0], 18 + pad[1], 3.8, '#3a2413', .6, ring='#cdbb98', ring_width=.9)
    legs = kit.mask(a, shift(M_LEGS, pad), .8)
    kit.repaint(a, legs * al, '#a2917a', keep=1., sigma=3)
    return a, pad


def ruffed_grouse(cell):
    a, pad = gamebird(cell, '#86705a', '#cdbb9c', '#47382b', crest=True)
    al = np.clip(a[:, :, 3] * 3, 0, 1)
    tail = kit.mask(a, shift([(196, 92), (232, 96), (262, 108), (270, 122), (262, 134), (232, 130), (198, 118)], pad),
                    1., 2., 3)
    kit.cover(a, tail * (1 - al), '#8a7762')
    kit.repaint(a, tail, '#86705a', keep=1., form=.35, sigma=5)
    kit.bars(a, tail, '#4a3b2e', 9., .35, 1.3, amount=.65, wobble=2.5)
    kit.paint(a, tail * kit.stroke(a, shift([(248, 96), (256, 140)], pad), 11., 2.), '#1c1613', .82)
    ruff = kit.mask(a, shift([(70, 44), (86, 40), (94, 56), (90, 74), (76, 70)], pad), 1., 3.5, 13)
    kit.paint(a, ruff * al, '#33271f', .72)
    return a


def spruce_grouse(cell):
    a, pad = gamebird(cell, '#585049', '#3a332f', '#201b19', comb=True)
    al = np.clip(a[:, :, 3] * 3, 0, 1)
    throat = kit.mask(a, shift([(34, 40), (60, 38), (82, 62), (88, 92), (66, 100), (44, 78)], pad), 2., 2.5, 5)
    kit.paint(a, throat * al, '#161211', .92)
    kit.paint(a, kit.stroke(a, shift([(38, 44), (56, 52), (74, 50)], pad), 2.4, .6), '#ded6c6', .8)
    belly = kit.mask(a, shift([(60, 96), (100, 100), (160, 124), (130, 150), (76, 134)], pad), 4.)
    kit.speckle(a, belly * al, '#e3ddcf', 4., .26, 61, .9)
    tail = kit.mask(a, shift([(212, 98), (268, 104), (270, 132), (214, 126)], pad), 1.)
    kit.repaint(a, tail * al, '#1d1817', keep=.6, sigma=3, ref=.3)
    kit.paint(a, tail * al * kit.stroke(a, shift([(256, 96), (258, 140)], pad), 10., 1.), '#a2592c', .9)
    return a


def rock_ptarmigan(cell):
    a, pad = gamebird(cell, '#8c7a62', '#c8bba4', '#4a3f34', comb=True)
    al = np.clip(a[:, :, 3] * 3, 0, 1)
    # Summer male: white wings and belly under a grey-brown mantle.
    white = kit.mask(a, shift([(80, 106), (120, 100), (176, 108), (222, 114), (196, 146), (120, 154), (70, 134)], pad), 1.5, 3., 9)
    kit.repaint(a, white * al, '#e9e6de', keep=.45, form=.25, sigma=5)
    tail = kit.mask(a, shift([(222, 104), (268, 108), (270, 130), (222, 122)], pad), 1.)
    kit.repaint(a, tail * al, '#1c1917', keep=.6, sigma=3, ref=.3)
    kit.paint(a, kit.mask(a, shift(M_LEGS, pad), 1.5, 3., 21, 2.5) * al, '#e4e0d4', .92)
    kit.paint(a, kit.stroke(a, shift([(30, 34), (44, 24), (52, 19)], pad), 3., .6), '#1d1712', .85)
    return a


# ---------------------------------------------------------------- turkey from the goose
def wild_turkey(cell):
    pad = (0, 0, 0, 22)
    a = cell('goose')
    # Longer legs, a slimmer bare neck, a deeper breast and a short bill.
    a = warp(a, [((262, 125), (262, 140)), ((250, 140), (252, 158)), ((2, 32), (14, 30)), ((20, 26), (22, 24)), ((40, 8), (40, 10)), ((56, 22), (52, 22)),
                 ((40, 40), (43, 40)), ((74, 44), (68, 46)), ((48, 66), (50, 66)), ((76, 72), (72, 68)),
                 ((90, 198), (88, 220)), ((124, 200), (126, 222)), ((100, 170), (98, 184)), ((130, 170), (132, 184)),
                 ((40, 110), (34, 106)), ((150, 70), (150, 58)), ((200, 90), (200, 82))],
             [(70, 156), (150, 158), (230, 135), (0, 0), (0, 203), (263, 0), (263, 203), (0, 100)], pad)
    al = np.clip(a[:, :, 3] * 3, 0, 1)
    body = kit.mask(a, [(26, 88), (52, 70), (90, 72), (150, 50), (230, 92), (263, 112), (250, 140), (190, 160),
                        (100, 172), (44, 140)], 2.)
    kit.repaint(a, body * al, '#3d2b1d', keep=1.2, form=.5, sigma=5)
    kit.scallops(a, body * al, '#140d09', 15., 71, .85)
    kit.speckle(a, kit.mask(a, [(40, 90), (120, 70), (150, 120), (80, 140)], 8.) * al, '#8a5a2c', 5., .2, 73, .55)
    wing = kit.mask(a, [(118, 108), (170, 100), (240, 122), (262, 140), (200, 146), (140, 138)], 2.)
    kit.repaint(a, wing * al, '#4a3d31', keep=.8, sigma=3)
    kit.bars(a, wing * al, '#b9ad98', 9., .34, 1.35, seed=75, amount=.6, wobble=2.5)
    tail = kit.mask(a, [(218, 94), (264, 112), (264, 144), (226, 132)], 2.)
    kit.repaint(a, tail * al, '#5a3c26', keep=1., sigma=3)
    kit.paint(a, tail * al * kit.stroke(a, [(258, 100), (256, 148)], 11., 1.5), '#a5713f', .85)
    neck = kit.mask(a, [(24, 26), (44, 30), (70, 28), (76, 52), (80, 72), (56, 76), (44, 60), (34, 46)], 1.5, 2., 4)
    kit.repaint(a, neck * al, '#8c605c', keep=.7, form=.4, sigma=4, ref=.14)
    head = kit.mask(a, [(14, 24), (26, 6), (46, 2), (66, 14), (66, 34), (48, 38), (30, 36)], 1.)
    kit.repaint(a, head * al, '#77808c', keep=.3, form=.03, sigma=14)
    kit.shade_form(a, head * al, .35)
    kit.speckle(a, neck * al, '#b8453a', 3.5, .28, 81, .8)
    wattle = kit.mask(a, [(27, 34), (38, 36), (43, 48), (40, 57), (34, 52), (29, 44)], 1., 2.5, 83, 2.)
    kit.cover(a, wattle * .97, '#96362e')
    kit.speckle(a, wattle, '#7e221e', 3., .35, 85, .8)
    bill = kit.mask(a, [(13, 29), (18, 21), (30, 20), (32, 30), (22, 33), (15, 32)], .5)
    kit.paint(a, bill * al, '#c3b08c', .95)
    kit.cover(a, kit.stroke(a, [(22, 22), (19, 29), (20, 37)], 2.8, .6, True), '#944038')
    for k in range(4):
        kit.cover(a, kit.stroke(a, [(48 + k * 2, 112), (38 + k * 2, 128), (36 + k * 3, 142 + k)], 2.2, .5, True), '#120c08')
    kit.eye(a, 40, 14.5, 3., '#3a2010', .6)
    legs = kit.mask(a, [(66, 168), (146, 166), (150, 226), (60, 226)], 1.)
    kit.repaint(a, legs * al, '#8a675a', keep=1., sigma=3)
    return a


# ---------------------------------------------------------------- small birds
def cliff_swallow(cell):
    a = cell('bluebird')
    a = warp(a, [((3, 30), (13, 30)), ((90, 176), (92, 163)), ((112, 178), (112, 165)), ((95, 160), (96, 154))],
             [(52, 25), (50, 3), (30, 30), (40, 90), (100, 50), (150, 110), (260, 179), (200, 150), (60, 140),
              (130, 145), (0, 0), (263, 0), (0, 182), (263, 182)])
    al = np.clip(a[:, :, 3] * 3, 0, 1)
    kit.repaint(a, kit.mask(a, [(0, 0), (263, 0), (263, 182), (130, 150), (0, 150)], 1.) * al, '#232b42', keep=1.1, form=.6, sigma=4)
    under = kit.mask(a, [(26, 58), (50, 66), (80, 92), (130, 128), (178, 146), (130, 152), (80, 140), (40, 110)], 2., 2., 3)
    kit.repaint(a, under * al, '#d5cab6', keep=.8, form=.35, sigma=6)
    wing = kit.mask(a, [(68, 62), (110, 68), (180, 120), (262, 176), (250, 182), (170, 152), (100, 118), (70, 90)], 1.5)
    kit.repaint(a, wing * al, '#35302e', keep=1.1, form=.7, sigma=3)
    throat = kit.mask(a, [(18, 32), (40, 28), (66, 34), (76, 46), (66, 64), (40, 66), (24, 50)], 1.5, 2.5, 5)
    kit.repaint(a, throat * al, '#8e4124', keep=.7, form=.25, sigma=6)
    kit.paint(a, kit.ellipse(a, 36, 16, 9, 6, -.5, soft=1.), '#eee3c8', .95)
    kit.paint(a, kit.ellipse(a, 56, 70, 9, 8, soft=3.), '#1c1719', .8)
    rump = kit.mask(a, [(162, 114), (184, 112), (208, 140), (188, 146), (166, 134)], 1.5, 2., 9)
    kit.repaint(a, rump * al, '#c48a55', keep=.8, form=.2, sigma=6)
    kit.paint(a, kit.mask(a, [(10, 30), (20, 24), (30, 24), (30, 33), (18, 33)], .5) * al, '#141112', .92)
    kit.eye(a, 52, 25, 5.2, '#1f120c', .65, ring='#1a1418')
    return a


def black_backed_woodpecker(cell):
    a = cell('hairy-woodpecker')
    al = np.clip(a[:, :, 3] * 3, 0, 1)
    black = '#171518'
    back = kit.mask(a, [(96, 44), (128, 52), (176, 92), (222, 150), (206, 156), (160, 138), (110, 108), (90, 76)], 1.5)
    kit.repaint(a, back * al, black, keep=.28, form=.15, sigma=6)
    for x0, y0 in ((188, 132), (196, 140), (204, 147), (176, 130), (186, 139)):
        kit.paint(a, kit.ellipse(a, x0, y0, 3.2, 1.3, .7, soft=.5), '#ddd8cc', .85)
    head = kit.mask(a, [(36, 18), (48, 5), (76, 1), (100, 12), (108, 36), (112, 56), (96, 60), (76, 44), (56, 36)], .8)
    kit.repaint(a, head * al, black, keep=.3, form=.15, sigma=6)
    kit.paint(a, kit.stroke(a, [(42, 29), (62, 37), (82, 40), (100, 46)], 5.2, .7, True), '#e8e3d8', .95)
    kit.paint(a, kit.ellipse(a, 58, 8, 11, 4.6, .1, soft=1.), '#d9a71f', .95)
    flank = kit.mask(a, [(100, 86), (120, 104), (170, 144), (150, 152), (112, 136), (96, 108)], 3.)
    kit.bars(a, flank * al, '#2a2628', 9., .42, -.35, seed=91, amount=.8, wobble=1.5)
    kit.eye(a, 62, 23, 4.6, '#3c1a10', .65, ring='#2c282a', ring_width=1.)
    return a


# ---------------------------------------------------------------- gray seal
def gray_seal(cell):
    a = cell('harbor-seal')
    al = np.clip(a[:, :, 3] * 3, 0, 1)
    # Darker pelage with the harbor spots broken up under broad irregular blotches.
    kit.repaint(a, al, '#6f665d', keep=.34, form=.75, sigma=9)
    kit.speckle(a, al, '#3b3531', 26., .3, 101, .8)
    kit.speckle(a, al, '#2a2624', 11., .1, 103, .75)
    kit.speckle(a, al, '#948a7e', 15., .14, 105, .5)
    belly = kit.mask(a, [(40, 190), (200, 165), (420, 175), (480, 195), (300, 222), (90, 222)], 14.)
    kit.paint(a, belly * al, '#8d8478', .45)
    fur = a[70:165, 250:370].copy()
    head = [(2, 56), (3, 40), (15, 30), (38, 22), (58, 12), (80, 9), (102, 15), (122, 30), (150, 52), (184, 58),
            (210, 70), (220, 214), (128, 218), (100, 208), (78, 182), (64, 146), (54, 116), (40, 96), (14, 76), (3, 66)]
    erase = kit.mask(a, [(0, 0), (150, 0), (160, 56), (60, 130), (0, 130)], 1.5)
    a *= (1 - erase)[..., None]
    shape = kit.mask(a, head, 1.)
    y, x = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    fur = np.concatenate([fur, fur[:, ::-1]], 1)
    fur = np.concatenate([fur, fur[::-1]], 0)
    tile = fur[((y + 17) % fur.shape[0]), ((x + 40) % fur.shape[1])]
    fade = shape * np.clip((215 - x) / 90. + (1 - np.clip(a[:, :, 3] * 2, 0, 1)), 0, 1)
    a = a * (1 - fade[..., None]) + tile * fade[..., None]
    face = kit.mask(a, [(0, 30), (40, 16), (82, 6), (112, 20), (130, 60), (90, 100), (40, 96), (0, 74)], 9.) * shape
    kit.repaint(a, face, '#5d544b', keep=.8, form=.2, sigma=9)
    kit.shade_form(a, shape * np.clip((170 - x) / 60., 0, 1), .45)
    kit.paint(a, kit.ellipse(a, 20, 58, 20, 11, .1, soft=4.), '#8f867a', .55)
    kit.paint(a, kit.stroke(a, [(6, 62), (22, 66), (44, 68)], 2.4, .7, True), '#1d1917', .85)
    kit.paint(a, kit.stroke(a, [(7, 42), (12, 46), (11, 52)], 2.6, .6), '#171412', .92)
    kit.eye(a, 58, 33, 6., '#24160e', .7, ring='#3a322c', ring_width=2.)
    r = np.random.default_rng(107)
    for k in range(16):
        x0, y0 = 16 + r.uniform(-6, 10), 56 + r.uniform(-5, 8)
        kit.cover(a, kit.stroke(a, [(x0, y0), (x0 - 7, y0 + 8 + r.uniform(0, 6)), (x0 - 8, y0 + 19 + r.uniform(0, 8))],
                                .9, .3, True) * .75, '#cfc6b4')
    return a


SPECIES = {
    'california-gull': california_gull, 'great-black-backed-gull': great_black_backed_gull,
    'osprey': osprey, 'broad-winged-hawk': broad_winged_hawk, 'california-condor': california_condor,
    'griffon-vulture': griffon_vulture, 'bearded-vulture': bearded_vulture,
    'double-crested-cormorant': cormorant, 'european-shag': european_shag,
    'black-guillemot': black_guillemot, 'killdeer': killdeer, 'ruffed-grouse': ruffed_grouse,
    'spruce-grouse': spruce_grouse, 'rock-ptarmigan': rock_ptarmigan, 'wild-turkey': wild_turkey,
    'cliff-swallow': cliff_swallow, 'black-backed-woodpecker': black_backed_woodpecker, 'gray-seal': gray_seal,
}


def save(name, art, out):
    width = {'gray-seal': 320, 'osprey': 216, 'double-crested-cormorant': 216, 'killdeer': 232, 'ruffed-grouse': 224,
             'rock-ptarmigan': 224, 'wild-turkey': 232, 'broad-winged-hawk': 240}.get(name, W)
    im = kit.bleed(kit.finish(art, width))
    path = out / f'fauna-{name}.webp'
    for quality in (86, 80, 74, 68, 62, 56, 50, 44, 38):
        im.save(path, quality=quality, alpha_quality=88, method=6, exact=True)
        # Each plate stays a small fetch; tools/check_animal_patch.cjs holds three to 8 KB.
        strict = name in ('osprey', 'double-crested-cormorant', 'killdeer')
        if path.stat().st_size < (8100 if strict else 10800):
            break
    return im.size, path.stat().st_size, quality


if __name__ == '__main__':
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else GAME
    only = sys.argv[2:]
    cell = cells()
    total = 0
    for name, make in SPECIES.items():
        if only and name not in only:
            continue
        size, bytes_, quality = save(name, make(cell), out)
        total += bytes_
        print(name, size, bytes_, 'q', quality)
    print('total', total)
