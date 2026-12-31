"""Makes the pictures of the detective screens. Needs: pip install numpy pillow scipy

  python scripts/art.py press photo.jpg worker 900 1100   any photo, printed the way a newspaper prints it
  python scripts/art.py sheet sheet1 1 1100 800           a torn piece of newsprint (name, seed, width, height)
  python scripts/art.py plain                             the empty newsprint behind the case
  python scripts/art.py specks                            the holes in the ink of the headlines

Suspects are: memory, worker, database, letter, web, clock, unknown.
Everything is saved over the picture of that name in web/src/art, and the app picks it up.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps
from scipy import ndimage as nd

ART = Path(__file__).parent.parent / "web/src/art"


def noise(rng, h, w, size):
    small = rng.normal(size=(h // size + 3, w // size + 3))
    big = nd.zoom(small, size, order=3)[:h, :w]
    return big / big.std()


def save(array, name, quality=82):
    Image.fromarray(np.clip(array, 0, 255).astype("uint8")).save(ART / f"{name}.webp", quality=quality)


def sheet(name, seed, w, h):
    """A torn piece of newsprint with a see-through outside and a white, furry edge where it was ripped."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[:h, :w]
    inside = np.minimum.reduce([x, y, w - 1 - x, h - 1 - y]).astype(float)
    # Corners get lost in a tear, so round them off a little.
    cx, cy = np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y)
    inside = np.minimum(inside, (cx + cy) * 0.55 - 6)
    rip = inside - 24 - 10 * noise(rng, h, w, 120) - 4.5 * noise(rng, h, w, 34) - 2.2 * noise(rng, h, w, 9) - 1.1 * noise(rng, h, w, 3)
    core = np.clip(4 + 7 * np.abs(noise(rng, h, w, 90)) + 2.5 * noise(rng, h, w, 10) + 1.2 * noise(rng, h, w, 3), 1, 26)
    alpha = np.clip(rip + 0.5, 0, 1)
    printed = np.clip((rip - core) / 1.6, 0, 1)
    tone = 1 + 0.011 * noise(rng, h, w, 150) + 0.008 * noise(rng, h, w, 14) + 0.012 * rng.normal(size=(h, w))
    fibres = nd.gaussian_filter(rng.normal(size=(h, w)), (0.7, 2.4)); fibres /= fibres.std()
    tone += 0.012 * fibres
    fold = h * rng.uniform(0.35, 0.65) + rng.uniform(-0.05, 0.05) * x
    tone += -0.05 * np.exp(-((y - fold) / 1.8) ** 2) + 0.02 * np.exp(-((y - fold - 5) / 5) ** 2)
    # The top layer is lifted a touch where it stops, so it throws a hair of shade on the core.
    tone = np.where(printed > 0.5, tone, tone * (1 - 0.13 * np.exp(-np.clip(core - rip, 0, None) / 2.2)))
    face, white = np.array([236, 231, 219.0]), np.array([250, 248, 242.0])
    rgb = (face * printed[..., None] + white * (1 - printed[..., None])) * tone[..., None]
    for _ in range(int(w * h / 26000)):  # flecks in the pulp
        px, py = int(rng.uniform(30, w - 30)), int(rng.uniform(30, h - 30))
        n = int(rng.integers(1, 4)); rgb[py:py + n, px:px + int(rng.integers(1, 4))] *= rng.uniform(0.45, 0.8)
    out = np.dstack([np.clip(rgb, 0, 255), alpha * 255]).astype("uint8")
    Image.fromarray(out, "RGBA").save(ART / f"{name}.webp", quality=86, alpha_quality=90)


def plain(w=2200, h=1360):
    """One empty sheet of newsprint, lit from the upper left. No words on it, so nothing competes with the case."""
    rng = np.random.default_rng(27)
    y, x = np.mgrid[:h, :w]
    fibres = nd.gaussian_filter(rng.normal(size=(h, w)), (0.8, 3.2)); fibres /= fibres.std()
    tone = 1 + 0.005 * noise(rng, h, w, 260) + 0.006 * noise(rng, h, w, 24) + 0.011 * fibres + 0.009 * rng.normal(size=(h, w))
    tone *= 1.02 - 0.42 * np.clip(np.hypot((x - w * 0.45) / w, (y - h * 0.42) / h) - 0.2, 0, None) ** 1.5
    save(np.array([212, 205, 191.0]) * tone[..., None], "plain", 78)


def specks():
    """A mask with small holes in it: ink that did not take. Headlines are drawn through it."""
    rng = np.random.default_rng(3)
    n = 720
    grain = sum(nd.gaussian_filter(rng.normal(size=(n, n)), s, mode="wrap") * s * k for s, k in ((0.8, 1.0), (1.8, 1.1), (4, 0.7)))
    patch = nd.gaussian_filter(rng.normal(size=(n, n)), 60, mode="wrap"); patch /= patch.std()
    hole = np.clip((grain / grain.std() + 0.45 * patch - 2.15) * 2.4, 0, 1)
    Image.fromarray(np.dstack([np.zeros((n, n, 3)), 255 * (1 - 0.92 * hole)]).astype("uint8"), "RGBA").save(ART / "specks.webp", quality=80, alpha_quality=80)


def press(path, name, w=1200, h=800):
    """A photo as a newspaper prints it: hard contrast, deep blacks, fine grain."""
    rng = np.random.default_rng(sum(map(ord, name)))
    img = ImageOps.fit(ImageOps.exif_transpose(Image.open(path)).convert("L"), (int(w), int(h)))
    a = nd.gaussian_filter(np.asarray(ImageOps.autocontrast(img, cutoff=1), float) / 255, 0.8)
    y, x = np.mgrid[:int(h), :int(w)]
    a *= 1.05 - 0.75 * np.hypot((x - w * rng.uniform(0.35, 0.65)) / w, (y - h * 0.45) / h) ** 1.6
    a = 1 / (1 + np.exp(-(a - 0.47) * 7.5))
    dots = (np.cos(x * 1.45 + y * 0.62) + np.cos(y * 1.45 - x * 0.62)) / 4
    a = np.clip(a + 0.2 * dots * (a > 0.06) * (a < 0.94) + 0.075 * rng.normal(size=a.shape) + 0.03 * noise(rng, int(h), int(w), 40), 0, 1)
    a = np.where(rng.random(a.shape) > 0.9994, 1, a)
    ink, pulp = np.array([27, 23, 25.0]), np.array([233, 227, 214.0])
    save(ink + (pulp - ink) * a[..., None], name, 80)


if __name__ == "__main__":
    kind, *rest = sys.argv[1:] or [""]
    if kind not in ("press", "sheet", "plain", "specks"):
        sys.exit(__doc__)
    globals()[kind](*(int(r) if r.isdigit() else r for r in rest))
