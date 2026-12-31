"""Turns a photo into something that belongs on the board. Needs: pip install numpy pillow scipy

  python scripts/art.py suspect photo.jpg worker     a grainy, badly photocopied print
  python scripts/art.py paper   photo.jpg paper1     only the creases, stains and shadows of a sheet
  python scripts/art.py cork    photo.jpg            the board itself, any cork, cardboard or wall
  python scripts/art.py cork                         no photo: draws cork from thousands of granules

Suspects are: memory, worker, database, letter, web, clock, unknown. Papers are: paper1 to paper4.
Everything is saved over the picture of that name in web/src/art, and the app picks it up.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps
from scipy import ndimage as nd
from scipy.spatial import cKDTree

ART = Path(__file__).parent.parent / "web/src/art"


def noise(rng, h, w, size):
    small = rng.normal(size=(h // size + 3, w // size + 3))
    big = nd.zoom(small, size, order=3)[:h, :w]
    return big / big.std()


def save(array, name, quality=82):
    Image.fromarray(np.clip(array, 0, 255).astype("uint8")).save(ART / f"{name}.webp", quality=quality)


def suspect(path, name):
    rng = np.random.default_rng(sum(map(ord, name)))
    w, h = 800, 1100
    img = ImageOps.fit(ImageOps.exif_transpose(Image.open(path)).convert("L"), (w, h))
    a = np.asarray(ImageOps.autocontrast(img, cutoff=1).rotate(rng.uniform(-1.6, 1.6), Image.BICUBIC, fillcolor=235), float) / 255
    a = nd.gaussian_filter(a, 1.6)
    y, x = np.mgrid[:h, :w]
    # A cheap flash: bright in one spot, dark in the corners.
    fx, fy = rng.uniform(0.3, 0.7) * w, rng.uniform(0.3, 0.5) * h
    a = a * (1.12 - 0.62 * (np.hypot((x - fx) / w, (y - fy) / h) ** 1.7))
    # Newspaper dots in the grey parts.
    s, c = np.sin(0.42), np.cos(0.42)
    u, v = (x * c + y * s) / 8.5, (y * c - x * s) / 8.5
    dots = (np.cos(2 * np.pi * u) + np.cos(2 * np.pi * v)) / 4 + 0.5
    a = np.clip((a - 0.5) * 1.35 + 0.5, 0, 1)
    a = 1 / (1 + np.exp(-(a - (0.22 + 0.56 * dots)) * 7))
    # Toner that did not take, streaks from the roller, dust.
    a += 0.05 * rng.normal(size=a.shape) + np.clip(noise(rng, h, w, 7) * 0.5 + noise(rng, h, w, 170) - 1.5, 0, 1) * 0.35
    for _ in range(5):
        at = rng.integers(0, w)
        a[:, at:at + rng.integers(1, 4)] += rng.uniform(-0.16, 0.22) * (noise(rng, h, 8, 90)[:, :1] > 0)
    out = Image.fromarray(np.clip(a * 255, 14, 255).astype("uint8"))
    pen = ImageDraw.Draw(out)
    for _ in range(9):
        px, py, turn, size = rng.uniform(0, w), rng.uniform(0, h), rng.uniform(0, 6), rng.uniform(8, 50)
        pen.line([(px, py), (px + np.cos(turn) * size, py + np.sin(turn) * size)], fill=int(rng.choice([30, 250])), width=1)
    save(np.asarray(out.filter(ImageFilter.GaussianBlur(0.7)), float), name, 78)


def paper(path, name):
    """Keeps the light and dark of the sheet and drops its colour, so the app can tint it."""
    img = ImageOps.fit(ImageOps.exif_transpose(Image.open(path)).convert("L"), (900, 900))
    a = np.asarray(img, float)
    flat = a / nd.gaussian_filter(a, 160)
    save(np.clip(flat / np.percentile(flat, 92), 0, 1) * 255, name)


def worn(name, seed):
    """Paper without a photo: folds, crumples, a dirty edge, sometimes a mug ring."""
    rng = np.random.default_rng(seed)
    n = 900
    y, x = np.mgrid[:n, :n]
    a = np.ones((n, n))
    # Crumples: many flat facets, each catching the light differently.
    spots = rng.uniform(-80, n + 80, (int(rng.integers(26, 70)), 2))
    _, near = cKDTree(spots).query(np.c_[y.ravel() + 5 * noise(rng, n, n, 90).ravel(), x.ravel() + 5 * noise(rng, n, n, 90).ravel()], k=2)
    tone = rng.normal(0, 0.022, len(spots))
    facets = nd.gaussian_filter(tone[near[:, 0]].reshape(n, n), 2.2)
    gx = nd.sobel(facets, 1) + nd.sobel(facets, 0)
    a += facets * (0.4 + 0.6 * (noise(rng, n, n, 220) > -0.4)) + np.clip(gx * 0.55, -0.09, 0.06) * np.clip(0.6 + 0.6 * noise(rng, n, n, 60), 0, 1.4)
    for axis in range(2):  # letter folds
        at = n * rng.uniform(0.3, 0.68) + rng.uniform(-0.03, 0.03) * (x if axis else y)
        d = (y if axis else x) - at
        a += -0.13 * np.exp(-(d / 2.2) ** 2) + 0.05 * np.exp(-((d - 5) / 4) ** 2) - 0.035 * (d > 0) * np.exp(-d / 90)
    edge = np.minimum.reduce([x, y, n - x, n - y]) + 16 * noise(rng, n, n, 60)
    a -= 0.17 * np.exp(-np.clip(edge, 0, None) / 26)
    a -= 0.03 * np.clip(noise(rng, n, n, 130), 0, 2) + 0.012 * rng.normal(size=a.shape)
    rgb = np.repeat(a[..., None], 3, 2)
    if seed % 2 == 0:
        cx, cy = rng.uniform(0.62, 0.95) * n, rng.uniform(0.6, 0.95) * n
        d = np.hypot(x - cx, (y - cy) * 1.04) + 1.1 * noise(rng, n, n, 60)
        breaks = np.clip(noise(rng, n, n, 110) + 1.1, 0.1, 1.4)
        ring = (np.exp(-((d - 172) / 5) ** 2) + 0.35 * np.exp(-((d - 160) / 11) ** 2) + 0.12 * (d < 168)) * breaks
        rgb -= ring[..., None] * np.array([0.16, 0.27, 0.40])
    save(rgb / np.percentile(rgb, 90) * 252, name)


def cork(path=None):
    w, h = 3000, 1600
    rng = np.random.default_rng(27)
    if path:
        a = np.asarray(ImageOps.fit(ImageOps.exif_transpose(Image.open(path)).convert("RGB"), (w, h)), float)
    else:
        y, x = np.mgrid[:h, :w]
        spots = rng.uniform((0, 0), (h, w), (62000, 2))
        warp = [y + 3.2 * noise(rng, h, w, 9), x + 3.2 * noise(rng, h, w, 9)]
        far, near = cKDTree(spots).query(np.c_[warp[0].ravel(), warp[1].ravel()], k=2, workers=-1)
        gap = (far[:, 1] - far[:, 0]).reshape(h, w)
        own = near[:, 0].reshape(h, w)
        shades = np.array([[196, 150, 98], [181, 132, 82], [207, 166, 116], [165, 115, 68], [142, 95, 54], [98, 62, 36]], float)
        pick = shades[rng.choice(6, len(spots), p=[0.3, 0.25, 0.2, 0.14, 0.08, 0.03])] * rng.normal(1, 0.045, (len(spots), 1))
        a = pick[own]
        a *= (1 + 0.05 * noise(rng, h, w, 3) + 0.03 * rng.normal(size=(h, w)))[..., None]
        a *= (1 - 0.24 * np.exp(-gap / 1.2))[..., None]
        bump = nd.gaussian_filter(rng.normal(size=len(spots))[own] - 1.4 * np.exp(-gap / 2), 1.3)
        a *= (1 + 0.07 * np.clip(nd.sobel(bump, 0) + nd.sobel(bump, 1), -1.4, 1.4))[..., None]
        a = nd.gaussian_filter(a, (0.6, 0.6, 0))
    y, x = np.mgrid[:h, :w]
    # Years on a wall: the cork has faded, except where old papers used to hang.
    fade = np.ones((h, w))
    for _ in range(11):
        cx, cy, pw, ph, t = rng.uniform(100, w - 100), rng.uniform(100, h - 100), rng.uniform(130, 330), rng.uniform(130, 260), rng.uniform(-0.09, 0.09)
        dx, dy = (x - cx) * np.cos(t) + (y - cy) * np.sin(t), (y - cy) * np.cos(t) - (x - cx) * np.sin(t)
        fade -= rng.uniform(0.05, 0.12) / (1 + np.exp(np.maximum(abs(dx) - pw, abs(dy) - ph) / 5))
    a *= (fade * (1 + 0.05 * noise(rng, h, w, 260)))[..., None]
    for _ in range(420):  # holes left by old pins, mostly in clumps
        cx, cy = rng.uniform(60, w - 60), rng.uniform(60, h - 60)
        for _ in range(int(rng.choice([1, 1, 2, 4]))):
            px, py = int(np.clip(cx + rng.normal(0, 26), 9, w - 9)), int(np.clip(cy + rng.normal(0, 26), 9, h - 9))
            yy, xx = np.mgrid[-7:8, -7:8]
            d = np.hypot(xx, yy)
            a[py - 7:py + 8, px - 7:px + 8] *= (1 - 0.8 * np.exp(-(d / 2.3) ** 2) + 0.16 * np.exp(-((d - 5) / 1.5) ** 2))[..., None]
    # The wooden frame.
    frame = 62
    edge = np.minimum.reduce([x, y, w - 1 - x, h - 1 - y])
    a *= (1 - 0.6 * np.exp(-np.clip(edge - frame, 0, None) / 26) * (edge >= frame))[..., None]
    along = np.where(np.minimum(y, h - 1 - y) <= np.minimum(x, w - 1 - x), 0, 1)
    grain = []
    for length, across in ((w, h), (h, w)):
        g = nd.gaussian_filter(rng.normal(size=(across, length)), (1.1, 90)); g /= g.std()
        grain.append(g + 0.5 * nd.gaussian_filter(rng.normal(size=(across, length)), (0.6, 14)) * 6)
    g = np.where(along == 0, grain[0], grain[1].T)
    bevel = np.interp(edge, [0, 6, 46, 58, 62], [0.6, 1.1, 1, 1.35, 0.45])
    wood = np.array([88, 57, 35.0]) * ((1 + 0.13 * g) * bevel)[..., None]
    a = np.where((edge < frame)[..., None], wood, a)
    save(a, "cork", 74)


if __name__ == "__main__":
    kind, *rest = sys.argv[1:] or [""]
    if kind not in ("suspect", "paper", "worn", "cork"):
        sys.exit(__doc__)
    globals()[kind](*(int(r) if r.isdigit() else r for r in rest))
