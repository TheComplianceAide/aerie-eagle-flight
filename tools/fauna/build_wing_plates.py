"""Paint the open-wing plates: upper and under surface for each plumage pattern.

A plate is span (left root, right tip) by chord (top leading edge, bottom
trailing edge). Alpha cuts the feather outline: scalloped secondaries, pointed or
slotted primaries. wildlife-models.js holds the same ORDER list.

Run: python3 tools/fauna/build_wing_plates.py   (needs pillow and numpy)
"""
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import plumage as kit  # noqa: E402

GAME = Path(os.environ.get('AERIE_GAME') or Path(__file__).resolve().parents[2] / 'game')
W, H, COLUMNS = 160, 56, 4
u, v = np.meshgrid((np.arange(W * 2) + .5) / (W * 2), (np.arange(H * 2) + .5) / (H * 2))


def smooth(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def rgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float) / 255.


class Wing:
    def __init__(self, coverts, secondaries, primaries, seed):
        self.seed = seed
        self.color = np.zeros(u.shape + (3,))
        self.fill(np.ones_like(u), coverts)
        flight = smooth(.40, .52, v + .05 * np.sin(u * 9))
        self.flight = flight
        self.fill(flight * (1 - smooth(.50, .56, u)), secondaries)
        self.hand = smooth(.50, .58, u - .10 * (v - .5))
        self.fill(self.hand * smooth(.16, .34, v), primaries)

    def fill(self, m, color, amount=1.):
        k = np.clip(m * amount, 0, 1)[..., None]
        self.color = self.color * (1 - k) + rgb(color) * k

    def band(self, u0, u1, v0, v1, color, amount=1., soft=.012):
        self.fill(smooth(u0 - soft, u0 + soft, u) * (1 - smooth(u1 - soft, u1 + soft, u))
                  * smooth(v0 - soft, v0 + soft, v) * (1 - smooth(v1 - soft, v1 + soft, v)), color, amount)

    def oval(self, cu, cv, ru, rv, color, amount=1.):
        d = np.sqrt(((u - cu) / ru) ** 2 + ((v - cv) / rv) ** 2)
        self.fill(1 - smooth(.82, 1.12, d), color, amount)

    def spots(self, color, region, cell, fraction, amount=1.):
        n = kit.rng_noise(u.shape, cell, self.seed + 11)
        level = np.quantile(n, 1 - fraction)
        self.fill(region * smooth(level, level + .05, n), color, amount)

    def barred(self, color, region, count, duty=.4, lean=.25, amount=.8):
        wave = .5 + .5 * np.cos(2 * np.pi * (v + lean * u) * count)
        self.fill(region * smooth(1 - duty - .12, 1 - duty + .12, wave), color, amount)

    def feathers(self, strength):
        # Shafts and overlapping vanes: chordwise on the arm, raked toward the tip on the hand.
        wander = kit.rng_noise(u.shape, 14., self.seed + 5) - .5
        arm = u * 21. + 1.3 * wander
        hand = (v + (u - .55) * -.95) * 11. + .9 * wander
        t = np.where(u < .55, arm, hand)
        f = t - np.floor(t)
        ridge = 1. + .16 * np.exp(-((f - .08) / .09) ** 2) - .17 * smooth(.6, 1., f)
        covert_rows = v * 6.5 + .35 * np.abs(np.sin(np.pi * (u * 15. + 2 * wander))) + .8 * wander
        g = covert_rows - np.floor(covert_rows)
        coverts = 1. + .11 * smooth(.7, .95, g) - .09 * (1 - smooth(.0, .3, g))
        flight = np.maximum(self.flight, self.hand * smooth(.2, .4, v))
        tone = 1 + (flight * (ridge - 1) + (1 - flight) * (coverts - 1)) * strength
        grain = 1 + (kit.rng_noise(u.shape, 3.2, self.seed) - .5) * .16 * strength
        light = 1.07 - .13 * v
        self.color = np.clip(self.color * (tone * grain * light)[..., None], 0, 1)

    def scallop(self, count):
        # Rounded feather ends with uneven spacing, not a saw edge.
        phase = count * u + 1.1 * (kit.rng_noise(u.shape, 30., self.seed + 7) - .5)
        return 1 - np.abs(np.sin(np.pi * phase)) ** .5

    def outline(self, shape):
        a = smooth(0., .012 + .0 * u, v - .012)
        if shape == 'slotted':
            # Separate emarginated primaries over the outer quarter.
            trail = 1. - .025 * self.scallop(17.) - .05 * smooth(.55, .75, u)
            a *= 1 - smooth(trail - .02, trail, v)
            start = .70
            fingers = np.zeros_like(u)
            tips = (.90, .965, 1.0, .99, .95, .885)
            for i, reach in enumerate(tips):
                t = np.clip((u - start) / (reach - start), 0, 1)
                centre = (i + .5) / 6. * (1 - .08 * t) + .11 * t * t
                half = .096 * (1 - .55 * smooth(.25, 1., t)) * (1 - smooth(.93, 1., t) * .8)
                fingers = np.maximum(fingers, (1 - smooth(half - .016, half, np.abs(v - centre)))
                                     * (1 - smooth(reach - .012, reach, u)))
            a *= np.where(u > start, fingers, 1)
        elif shape == 'pointed':
            tip_trail = 1. - .72 * smooth(.62, 1.0, u) ** 1.3
            trail = tip_trail - .03 * self.scallop(19.) - .04 * smooth(.48, .62, u) * (1 - smooth(.62, .8, u))
            a *= 1 - smooth(trail - .025, trail, v)
            a *= 1 - smooth(.985, 1., u + .04 * v)
        else:  # rounded
            trail = 1. - .035 * self.scallop(13.)
            a *= 1 - smooth(trail - .03, trail, v)
            a *= 1 - smooth(.97, 1., np.sqrt(np.maximum(u - .62, 0) ** 2 / .38 ** 2 + ((v - .5) / .56) ** 2))
        return a


def plate(upper, under, shape, seed, strength=(1., .7)):
    out = []
    for k, (wing, s) in enumerate(((upper, strength[0]), (under, strength[1]))):
        wing.feathers(s)
        a = wing.outline(shape)
        arr = np.dstack([wing.color * 255, a * 255])
        out.append(Image.fromarray((arr + .5).astype(np.uint8), 'RGBA').resize((W, H), Image.LANCZOS))
    return out


def simple(c, s, p, seed):
    return Wing(c, s, p, seed)


def speculum(w, color, edge='#e8e6de'):
    w.band(.08, .50, .56, .82, '#14121a')
    w.band(.08, .50, .60, .78, color)
    w.band(.08, .50, .53, .575, edge)
    w.band(.08, .50, .80, .855, edge)


def tips(w, black='#141316', mirror=True, start=.74):
    m = smooth(start - .03, start + .03, u + .10 * (v - .4)) * smooth(.14, .3, v)
    w.fill(m, black)
    w.fill(smooth(.88, .93, u) * smooth(.14, .3, v), black)
    if mirror:
        w.oval(.905, .36, .030, .11, '#f1f0ea')
        w.oval(.952, .46, .015, .06, '#f1f0ea')


def build():
    plates = {}

    def add(name, up, dn, shape, **kw):
        plates[name] = plate(up, dn, shape, up.seed, **kw)

    # waterfowl and divers
    w = simple('#6d5a46', '#41372d', '#27211c', 1)
    w.spots('#8f7b62', 1 - w.flight, 5., .22, .7)
    add('goose', w, simple('#8a7b69', '#554a40', '#3b332d', 2), 'pointed')
    w = simple('#7b7166', '#6b6258', '#4f4841', 3)
    speculum(w, '#3b4ea8')
    add('mallard', w, simple('#dcd8cf', '#8d877e', '#6e675f', 4), 'pointed')
    w = simple('#6f5a43', '#5d4b39', '#48392c', 5)
    w.spots('#a48a64', 1 - w.flight, 4., .3, .8)
    speculum(w, '#3f4f9e', '#d9d3c4')
    add('mallard-hen', w, simple('#d8d2c4', '#8b8172', '#6b6054', 6), 'pointed')
    w = simple('#3b2f27', '#332a24', '#2c2420', 7)
    speculum(w, '#4a3c8e', '#151119')
    add('black-duck', w, simple('#dedad0', '#77706a', '#514a45', 8), 'pointed')
    w = simple('#2b282a', '#22242c', '#2c2c34', 9)
    w.band(.06, .50, .56, .80, '#294a78')
    w.band(.06, .50, .88, .99, '#e6e4dc')
    w.band(.56, .92, .60, .72, '#8d98ab', .6)
    add('wood-duck', w, simple('#6a5c56', '#34323a', '#3a383d', 10), 'pointed')
    w = simple('#e9e7df', '#efede6', '#1b191b', 11)
    w.band(0, .56, 0, .16, '#2a282a', .9)
    w.band(.04, .50, .38, .43, '#1c1a1c')
    w.band(.04, .50, .60, .64, '#1c1a1c', .8)
    add('merganser', w, simple('#e8e5dd', '#d8d5ce', '#56524e', 12), 'pointed')
    w = simple('#eeeae0', '#1a181a', '#1b191a', 13)
    w.band(0, .20, .38, .92, '#e8e4da', soft=.04)
    add('eider', w, simple('#e4e0d6', '#3d3937', '#34302f', 14), 'pointed')
    w = simple('#6e5742', '#3f3127', '#382c23', 15)
    w.barred('#9d7f5c', 1 - w.flight, 7)
    w.band(.08, .50, .53, .565, '#d9d2c2')
    w.band(.08, .50, .81, .85, '#d9d2c2')
    add('eider-hen', w, simple('#b7a98f', '#574a3d', '#43382f', 16), 'pointed')
    w = simple('#e9e6de', '#1b1a1a', '#171617', 17)
    w.band(.06, .50, .58, .78, '#1f5a3c')
    w.band(.04, .52, .82, .96, '#8a4a2a')
    add('shelduck', w, simple('#ded9ce', '#33302f', '#272424', 18), 'pointed')
    w = simple('#17171a', '#141416', '#131315', 19)
    w.spots('#dcdcd6', (1 - w.flight) * (1 - w.hand), 3., .2)
    add('loon', w, simple('#e2e1da', '#6d6b69', '#4a4847', 20), 'pointed')
    w = simple('#1b191b', '#191719', '#161416', 21)
    w.oval(.27, .40, .23, .27, '#ebe8df')
    add('guillemot', w, simple('#e4e0d6', '#5d5754', '#38332f', 22), 'pointed', strength=(.8, .6))
    w = simple('#3f342a', '#2b2420', '#201b18', 23)
    w.spots('#5e4a34', 1 - w.flight, 5., .3, .7)
    add('cormorant', w, simple('#39322b', '#2b2623', '#231f1d', 24), 'pointed')
    # gulls, terns, shearwater
    for name, grey, seed in (('common-gull', '#939aa1', 25), ('california-gull', '#7b838c', 27)):
        w = simple(grey, grey, grey, seed)
        w.band(0, .56, .87, 1.02, '#efeee8')
        tips(w)
        d = simple('#efeee9', '#d9dad8', '#c4c6c8', seed + 1)
        tips(d, '#46464a', True, .80)
        add(name, w, d, 'pointed', strength=(.6, .5))
    w = simple('#a6adb4', '#a6adb4', '#b6bcc1', 29)
    w.band(0, .56, .90, 1.02, '#efeee9')
    tips(w, mirror=False, start=.84)
    d = simple('#f1f0eb', '#e0e1de', '#d5d7d8', 30)
    tips(d, mirror=False, start=.86)
    add('kittiwake', w, d, 'pointed', strength=(.55, .45))
    w = simple('#303338', '#2b2e33', '#27292d', 31)
    w.band(0, .56, .86, 1.02, '#e8e7e1')
    tips(w, '#16161a', True, .76)
    d = simple('#eeede8', '#8a8c8f', '#66686b', 32)
    tips(d, '#333438', True, .80)
    add('black-backed-gull', w, d, 'pointed', strength=(.7, .5))
    w = simple('#b2b8be', '#b9bfc4', '#c0c5ca', 33)
    w.band(.60, 1., .74, 1., '#5a5e64', .75)
    d = simple('#f0efea', '#e6e7e4', '#dcdedd', 34)
    d.band(.60, 1., .80, 1., '#55585d', .8)
    add('tern', w, d, 'pointed', strength=(.5, .4))
    w = simple('#4b4038', '#3a322c', '#2c2622', 35)
    d = simple('#e6e2d8', '#9b948a', '#655e55', 36)
    add('shearwater', w, d, 'pointed')
    # black birds, heron, raptors and vultures
    add('raven', simple('#1a1a20', '#15161c', '#111218', 37), simple('#222126', '#1c1b20', '#161519', 38), 'slotted')
    w = simple('#76828f', '#454d5a', '#2c313b', 39)
    w.band(0, .50, 0, .12, '#c6c3bd', .6)
    add('heron', w, simple('#8b929b', '#59606b', '#383d47', 40), 'slotted')
    w = simple('#1c1b1b', '#242222', '#131212', 41)
    w.band(.03, .50, .46, .58, '#a9a69e', .8, .03)
    d = simple('#1d1b1b', '#201e1e', '#151414', 42)
    edge = np.clip(.62 - .55 * u, .08, .6)
    d.fill(smooth(.06, .12, u) * (1 - smooth(.58, .68, u)) * smooth(.08, .14, v) * (1 - smooth(edge - .04, edge + .04, v)),
           '#e2ddd0')
    add('condor', w, d, 'slotted', strength=(1., .5))
    w = simple('#a3825a', '#4a3a2b', '#2d251e', 43)
    w.spots('#c4a67a', 1 - w.flight, 6., .3, .8)
    d = simple('#a98b66', '#564536', '#33291f', 44)
    d.band(0, .62, .22, .27, '#ddd0b4', .7)
    d.band(0, .58, .38, .42, '#d5c6a8', .55)
    add('griffon', w, d, 'slotted')
    w = simple('#3c3d43', '#37383f', '#25262b', 45)
    w.barred('#8f8a80', 1 - w.flight, 3, .14, 1.9, .55)
    add('bearded-vulture', w, simple('#2e2d31', '#45464c', '#333439', 46), 'slotted')
    w = simple('#4a382b', '#3f3027', '#2b221d', 47)
    d = simple('#e6e1d4', '#b9ae9c', '#b9ae9c', 48)
    d.barred('#4d4036', d.flight, 7, .4, .35)
    d.spots('#6b5848', (1 - d.flight) * smooth(.2, .45, v), 4., .2)
    ragged = kit.rng_noise(u.shape, 5., 91) - .5
    patch = np.sqrt(((u - .545 + .03 * ragged) / .085) ** 2 + ((v - .30 - .9 * (u - .545) + .12 * ragged) / .15) ** 2)
    d.fill(1 - smooth(.6, 1.25, patch), '#2b221d', .9)
    d.fill(smooth(.82, .9, u), '#2a221e')
    add('osprey', w, d, 'slotted')
    w = simple('#5a4432', '#4a382a', '#332720', 49)
    d = simple('#e3d5bc', '#e0d6c2', '#d9d0bd', 50)
    d.spots('#9a5a37', 1 - d.flight, 4., .28, .9)
    d.barred('#6b5a4a', d.flight, 5, .3, .3, .6)
    d.fill(smooth(.82, .9, v), '#2b231e')
    d.fill(smooth(.86, .94, u), '#2b231e')
    add('hawk', w, d, 'slotted')
    w = simple('#515b68', '#434b57', '#2e333c', 51)
    w.barred('#232830', 1 - w.flight, 8, .3, .3, .55)
    d = simple('#cfc7b6', '#a69f92', '#8a8378', 52)
    d.barred('#3f3b37', np.ones_like(u), 10, .42, .5, .75)
    add('peregrine', w, d, 'pointed')
    w = simple('#685a4c', '#4e4339', '#40372f', 53)
    w.barred('#cabca4', w.flight, 5, .3, .3, .7)
    w.spots('#d8ccb6', 1 - w.flight, 4., .18, .8)
    d = simple('#c9bba3', '#b3a48c', '#94866f', 54)
    d.barred('#4c4035', np.ones_like(u), 6, .36, .3, .7)
    add('owl', w, d, 'rounded')
    # gamebirds, shorebirds
    w = simple('#765f47', '#5b4a39', '#463a2e', 55)
    w.spots('#ab9272', np.ones_like(u), 4., .3, .8)
    w.barred('#2f251c', w.flight, 8, .25, .3, .6)
    add('grouse', w, simple('#a3917a', '#786857', '#5c5044', 56), 'rounded')
    w = simple('#e9e6de', '#e6e3da', '#dfdbd1', 57)
    w.fill((1 - smooth(.20, .34, v)) * (1 - w.hand), '#85725b')
    add('ptarmigan', w, simple('#ece9e2', '#e4e1da', '#d9d5cc', 58), 'rounded')
    w = simple('#46311f', '#3a2b20', '#2a221c', 59)
    w.spots('#8a5c2c', 1 - w.flight, 5., .25, .7)
    stripes = (.5 + .5 * np.cos(2 * np.pi * (u * 13 + v * 1.5))) > .62
    w.fill(w.flight * stripes, '#cdc3ae', .85)
    add('turkey', w, simple('#4a3a2e', '#665b50', '#5a5047', 60), 'slotted')
    w = simple('#765f46', '#57462f', '#3d3124', 61)
    w.band(.10, .92, .55, .66, '#e9e6dd', .9)
    add('plover', w, simple('#ebe8e0', '#d6d2c9', '#8d867c', 62), 'pointed')
    w = simple('#181718', '#171617', '#151415', 63)
    w.band(.04, .80, .54, .70, '#eeebe3')
    add('oystercatcher', w, simple('#e8e5dd', '#cfccc5', '#4b4846', 64), 'pointed')
    # small land birds
    w = simple('#705a44', '#5c4a39', '#453829', 65)
    w.band(.04, .52, .42, .49, '#c2ac88', .75)
    add('brown', w, simple('#c6b69a', '#94836a', '#73654f', 66), 'rounded')
    w = simple('#6f7176', '#55575d', '#3f4046', 67)
    w.band(.04, .52, .42, .48, '#c9c9c4', .6)
    add('grey', w, simple('#c4c3bf', '#8d8d8c', '#6c6b6c', 68), 'rounded')
    w = simple('#2a2a2f', '#232328', '#1b1b20', 69)
    w.band(.02, .46, .76, .99, '#eeebe4')
    add('nutcracker', w, simple('#57585d', '#3f3f45', '#29292e', 70), 'rounded')
    w = simple('#27466f', '#2a5b94', '#223b60', 71)
    w.barred('#10131c', w.flight, 10, .2, 1.6, .65)
    add('jay', w, simple('#3b3f4a', '#4d6282', '#3c4f6b', 72), 'rounded')
    w = simple('#2f6cc4', '#245bb0', '#1f3f74', 73)
    add('bluebird', w, simple('#9ab4d6', '#77839a', '#55607a', 74), 'rounded')
    w = simple('#4d6178', '#3f5167', '#2a3645', 75)
    w.spots('#e8eaea', w.flight, 3., .1)
    w.oval(.62, .45, .06, .2, '#ebeae4', .9)
    add('kingfisher', w, simple('#e6e4dc', '#9aa2aa', '#4b5560', 76), 'pointed')
    w = simple('#141316', '#131215', '#111013', 77)
    stripes = ((u * 17) % 1 < .34) & ((v * 7) % 1 < .55)
    w.fill(w.flight * stripes, '#e8e5de')
    add('woodpecker', w, simple('#b4b1aa', '#4c4a4b', '#2f2e30', 78), 'rounded')
    w = simple('#201d20', '#1c1a1c', '#171517', 79)
    w.band(.04, .55, .28, .38, '#e6c229')
    w.band(.04, .50, .52, .58, '#eeeae0', .85)
    add('tanager', w, simple('#d9bc3c', '#77726a', '#4c4842', 80), 'rounded')
    w = simple('#66653f', '#55543a', '#3d3c2b', 81)
    w.band(.04, .52, .40, .47, '#e8e5d8', .9)
    w.band(.06, .46, .60, .65, '#d8c14a', .7)
    add('olive', w, simple('#d5d3c4', '#9b9884', '#706d5c', 82), 'rounded')
    w = simple('#2c2a33', '#272430', '#1f1d24', 83)
    add('swallow', w, simple('#d3c6ae', '#6b6258', '#4a433d', 84), 'pointed')
    w = simple('#62682f', '#4d5a30', '#2f3a3c', 85)
    add('kea', w, simple('#d26a26', '#c2881f', '#57503a', 86), 'slotted')
    return plates


ORDER = ['goose', 'mallard', 'mallard-hen', 'black-duck', 'wood-duck', 'merganser', 'eider', 'eider-hen', 'shelduck',
         'loon', 'guillemot', 'cormorant', 'common-gull', 'california-gull', 'kittiwake', 'black-backed-gull', 'tern',
         'shearwater', 'raven', 'heron', 'condor', 'griffon', 'bearded-vulture', 'osprey', 'hawk', 'peregrine', 'owl',
         'grouse', 'ptarmigan', 'turkey', 'plover', 'oystercatcher', 'brown', 'grey', 'nutcracker', 'jay', 'bluebird',
         'kingfisher', 'woodpecker', 'tanager', 'olive', 'swallow', 'kea']


def main(out):
    plates = build()
    assert sorted(plates) == sorted(ORDER), set(plates) ^ set(ORDER)
    rows = (len(ORDER) + COLUMNS - 1) // COLUMNS
    atlas = Image.new('RGBA', (W * 2 * COLUMNS, H * rows), (0, 0, 0, 0))
    for i, name in enumerate(ORDER):
        x, y = (i % COLUMNS) * W * 2, (i // COLUMNS) * H
        for k, im in enumerate(plates[name]):
            atlas.paste(kit.bleed(im, 6), (x + k * W, y))
    atlas.save(out, quality=72, alpha_quality=70, method=6, exact=True)
    print('rows', rows, 'size', atlas.size, 'bytes', out.stat().st_size)


if __name__ == '__main__':
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else GAME / 'fauna-wings.webp')
