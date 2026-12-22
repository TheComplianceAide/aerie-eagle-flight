"""Small image toolkit: warp a plumage cell, repaint feather tracts, keep grain."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter


def as_float(im):
    a = np.asarray(im.convert('RGBA'), np.float64) / 255.
    a[:, :, :3] *= a[:, :, 3:4]
    return a


def as_image(a):
    out = a.copy()
    alpha = np.clip(out[:, :, 3:4], 1e-6, 1)
    out[:, :, :3] = np.clip(out[:, :, :3] / alpha, 0, 1)
    out[:, :, 3] = np.clip(out[:, :, 3], 0, 1)
    return Image.fromarray((out * 255 + .5).astype(np.uint8), 'RGBA')


def sample(a, x, y):
    h, w = a.shape[:2]
    x0 = np.floor(x).astype(int)
    y0 = np.floor(y).astype(int)
    fx = (x - x0)[..., None]
    fy = (y - y0)[..., None]

    def get(ix, iy):
        inside = (ix >= 0) & (ix < w) & (iy >= 0) & (iy < h)
        v = a[np.clip(iy, 0, h - 1), np.clip(ix, 0, w - 1)]
        return v * inside[..., None]

    return (get(x0, y0) * (1 - fx) * (1 - fy) + get(x0 + 1, y0) * fx * (1 - fy)
            + get(x0, y0 + 1) * (1 - fx) * fy + get(x0 + 1, y0 + 1) * fx * fy)


def tps(src, pairs, size, smooth=.0008):
    """pairs: [(from_x, from_y, to_x, to_y)]. size: output (w, h)."""
    p = np.array([(c, d) for _, _, c, d in pairs], float)
    q = np.array([(a, b) for a, b, _, _ in pairs], float)
    scale = 100.
    p_, n = p / scale, len(p)

    def kernel(u, v):
        r2 = ((u[:, None, :] - v[None, :, :]) ** 2).sum(-1)
        return .5 * r2 * np.log(r2 + 1e-12)

    A = np.zeros((n + 3, n + 3))
    A[:n, :n] = kernel(p_, p_) + smooth * np.eye(n)
    P = np.hstack([np.ones((n, 1)), p_])
    A[:n, n:] = P
    A[n:, :n] = P.T
    rhs = np.zeros((n + 3, 2))
    rhs[:n] = q - p
    coef = np.linalg.solve(A, rhs)
    W, H = size
    gy, gx = np.mgrid[0:H, 0:W].astype(float)
    pts = np.stack([gx.ravel(), gy.ravel()], 1)
    u = pts / scale
    move = kernel(u, p_) @ coef[:n] + np.hstack([np.ones((len(u), 1)), u]) @ coef[n:]
    at = pts + move
    return sample(src, at[:, 0].reshape(H, W), at[:, 1].reshape(H, W))


def rng_noise(shape, cell, seed):
    r = np.random.default_rng(seed)
    h, w = shape
    small = r.random((int(h / cell) + 3, int(w / cell) + 3))
    y, x = np.mgrid[0:h, 0:w] / cell
    x0, y0 = x.astype(int), y.astype(int)
    fx, fy = x - x0, y - y0
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    return ((small[y0, x0] * (1 - fx) + small[y0, x0 + 1] * fx) * (1 - fy)
            + (small[y0 + 1, x0] * (1 - fx) + small[y0 + 1, x0 + 1] * fx) * fy)


def mask(a, poly, soft=1.2, ragged=0., seed=1, grain=4.):
    """Soft polygon mask in pixel coordinates; ragged edges read as feathers."""
    h, w = a.shape[:2]
    big = Image.new('L', (w * 4, h * 4), 0)
    ImageDraw.Draw(big).polygon([(x * 4, y * 4) for x, y in poly], fill=255)
    m = np.asarray(big.resize((w, h), Image.LANCZOS), float) / 255.
    if ragged:
        y, x = np.mgrid[0:h, 0:w].astype(float)
        dx = (rng_noise((h, w), grain, seed) - .5) * 2 * ragged
        dy = (rng_noise((h, w), grain * .6, seed + 7) - .5) * 2 * ragged
        m = sample(m[..., None], x + dx, y + dy)[..., 0]
    if soft:
        m = blur(m, soft)
    return m


def ellipse(a, cx, cy, rx, ry, turn=0., soft=1., ragged=0., seed=1):
    t = np.linspace(0, 2 * np.pi, 48)
    c, s = np.cos(turn), np.sin(turn)
    pts = [(cx + rx * np.cos(u) * c - ry * np.sin(u) * s, cy + rx * np.cos(u) * s + ry * np.sin(u) * c) for u in t]
    return mask(a, pts, soft, ragged, seed)


def stroke(a, pts, width, soft=.6, taper=False):
    h, w = a.shape[:2]
    big = Image.new('L', (w * 4, h * 4), 0)
    d = ImageDraw.Draw(big)
    for i in range(len(pts) - 1):
        k = width * (1 - .7 * i / max(1, len(pts) - 1)) if taper else width
        d.line([(pts[i][0] * 4, pts[i][1] * 4), (pts[i + 1][0] * 4, pts[i + 1][1] * 4)], fill=255, width=max(1, int(k * 4)))
        for x, y in (pts[i], pts[i + 1]):
            d.ellipse([(x - k / 2) * 4, (y - k / 2) * 4, (x + k / 2) * 4, (y + k / 2) * 4], fill=255)
    m = np.asarray(big.resize((w, h), Image.LANCZOS), float) / 255.
    return blur(m, soft) if soft else m


def blur(m, sigma):
    r = max(1, int(sigma * 3))
    k = np.exp(-.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    out = np.apply_along_axis(lambda v: np.convolve(np.pad(v, r, mode='edge'), k, 'valid'), 0, m)
    return np.apply_along_axis(lambda v: np.convolve(np.pad(v, r, mode='edge'), k, 'valid'), 1, out)


def luminance(a):
    alpha = np.clip(a[:, :, 3], 1e-6, 1)
    return (a[:, :, :3] @ np.array([.2126, .7152, .0722])) / alpha


def hexrgb(h):
    return np.array([int(h[i:i + 2], 16) / 255. for i in (1, 3, 5)])


def split(a, sigma=4.):
    """Luminance as a broad form light and fine feather grain."""
    lum = luminance(a)
    al = a[:, :, 3]
    low = blur(lum * al, sigma) / np.maximum(blur(al, sigma), 1e-4)
    return lum, np.maximum(low, .02)


def repaint(a, m, color, keep=1., form=1., sigma=4., light=None, ref=None):
    """Replace the colour under m. keep scales feather grain, form keeps the light."""
    lum, low = split(a, sigma)
    inside = (m > .5) & (a[:, :, 3] > .5)
    mean = ref if ref is not None else (low[inside].mean() if inside.any() else .4)
    grain = np.clip(lum / low, .45, 1.8)
    shade = np.clip(low / mean, .3, 2.4) ** form
    value = shade * (1 + (grain - 1) * keep)
    target = hexrgb(color) if isinstance(color, str) else color
    rgb = np.clip(target * value[..., None], 0, 1)
    w = (m * np.clip(a[:, :, 3] * 3, 0, 1))[..., None]
    a[:, :, :3] = a[:, :, :3] * (1 - w) + rgb * a[:, :, 3:4] * w
    return a


def paint(a, m, color, amount=1.):
    target = hexrgb(color) if isinstance(color, str) else color
    w = (m * amount)[..., None]
    a[:, :, :3] = a[:, :, :3] * (1 - w) + target * a[:, :, 3:4] * w
    return a


def cover(a, m, color):
    """Paint that may also extend the silhouette (crests, bills, combs)."""
    target = hexrgb(color) if isinstance(color, str) else color
    w = np.clip(m, 0, 1)[..., None]
    a[:, :, :3] = a[:, :, :3] * (1 - w) + target * w
    a[:, :, 3:4] = a[:, :, 3:4] * (1 - w) + w
    return a


def speckle(a, m, color, cell, cover_fraction, seed, amount=1.):
    n = rng_noise(a.shape[:2], cell, seed) * .65 + rng_noise(a.shape[:2], cell * .5, seed + 3) * .35
    level = np.quantile(n, 1 - cover_fraction)
    spots = np.clip((n - level) / .06, 0, 1)
    return paint(a, m * spots, color, amount)


def bars(a, m, color, period, duty, angle=0., seed=2, amount=1., wobble=1.5):
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w].astype(float)
    t = x * np.sin(angle) + y * np.cos(angle) + (rng_noise((h, w), 5., seed) - .5) * 2 * wobble
    wave = .5 + .5 * np.cos(2 * np.pi * t / period)
    spots = np.clip((wave - (1 - duty)) * 4 + .5, 0, 1)
    return paint(a, m * spots, color, amount)


def scallops(a, m, color, cell, seed=5, amount=.8):
    """Overlapping feather tips: thin crescents on a jittered brick lattice."""
    h, w = a.shape[:2]
    r = np.random.default_rng(seed)
    big = Image.new('L', (w * 4, h * 4), 0)
    d = ImageDraw.Draw(big)
    step = cell * .66
    for j in range(int(h / step) + 2):
        for i in range(int(w / cell) + 2):
            cx = (i + .5 * (j % 2)) * cell + r.uniform(-.18, .18) * cell
            cy = j * step + r.uniform(-.15, .15) * cell
            d.arc([(cx - cell * .55) * 4, (cy - cell * .55) * 4, (cx + cell * .55) * 4, (cy + cell * .55) * 4],
                  -55, 75, fill=int(r.uniform(150, 255)), width=max(2, int(cell * .7)))
    lines = np.asarray(big.resize((w, h), Image.LANCZOS), float) / 255.
    return paint(a, m * lines, color, amount)


def eye(a, cx, cy, radius, iris, pupil_scale=.55, ring=None, ring_width=1.2):
    if ring:
        paint(a, ellipse(a, cx, cy, radius + ring_width, radius + ring_width, soft=.5), ring)
    paint(a, ellipse(a, cx, cy, radius + .5, radius + .5, soft=.3), '#16110e')
    paint(a, ellipse(a, cx, cy, radius, radius, soft=.3), iris)
    paint(a, ellipse(a, cx, cy, radius * pupil_scale, radius * pupil_scale, soft=.3), '#0c0a09')
    paint(a, ellipse(a, cx - radius * .3, cy - radius * .35, radius * .25, radius * .22, soft=.3), '#e8eef4', .85)
    return a


def shade_form(a, m, amount=.22):
    """Round a flat painted part: lit from above, darker underneath."""
    ys = np.where(m > .5)[0]
    if not len(ys):
        return a
    y = np.mgrid[0:a.shape[0], 0:a.shape[1]][0].astype(float)
    t = np.clip((y - ys.min()) / max(1, ys.max() - ys.min()), 0, 1)
    k = 1 + amount * (.45 - t)
    w = m[..., None]
    a[:, :, :3] *= 1 + (k[..., None] - 1) * w
    a[:, :, :3] = np.minimum(a[:, :, :3], a[:, :, 3:4])
    return a


def finish(a, width, margin=.006):
    """Crop so the image width is the body length and the feet sit at the bottom."""
    im = as_image(a)
    box = im.getchannel('A').point(lambda v: 255 if v > 60 else 0).getbbox()
    pad = int(round((box[2] - box[0]) * margin)) + 1
    box = (max(0, box[0] - pad), max(0, box[1] - pad), min(im.width, box[2] + pad), min(im.height, box[3] + pad))
    im = im.crop(box)
    height = max(8, round(im.height * width / im.width))
    return as_image(as_float(im)).resize((width, height), Image.LANCZOS)


def bleed(im, steps=10):
    """Carry edge colour outward so filtered texels never fringe toward black."""
    a = np.asarray(im, np.float64).copy()
    rgb, alpha = a[:, :, :3], a[:, :, 3]
    known = alpha > 24
    for _ in range(steps):
        total = np.zeros_like(rgb)
        count = np.zeros_like(alpha)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            k = np.roll(known, (dy, dx), (0, 1))
            total += np.roll(rgb, (dy, dx), (0, 1)) * k[..., None]
            count += k
        grow = (~known) & (count > 0)
        rgb[grow] = total[grow] / count[grow][..., None]
        known = known | grow
    a[:, :, :3] = rgb
    return Image.fromarray((a + .5).astype(np.uint8), 'RGBA')
