"""Draws the night side of the earth from real city positions: python3 scripts/night.py cities.json land.json web/src/art/night.webp
cities.json comes from the npm package cities.json (GeoNames, CC BY 4.0), land.json from world-atlas (Natural Earth, public domain).
Red holds the lights, green the land, blue the distance glow around the lights."""
import json, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

W, H = 4096, 2048
rng = np.random.default_rng(7)
topo = json.load(open(sys.argv[2]))
scale, move = topo["transform"]["scale"], topo["transform"]["translate"]
arcs = []
for arc in topo["arcs"]:
    pts = np.cumsum(np.array(arc), axis=0) * scale + move
    arcs.append([tuple(p) for p in pts])
def ring(ids):
    out = []
    for i in ids: out += arcs[i] if i >= 0 else arcs[~i][::-1]
    x = np.array([p[0] for p in out]); steps = np.diff(x, prepend=x[0])
    x = x[0] + np.cumsum(steps - 360 * np.round(steps / 360))  # a coast may cross the date line
    return [((a + 180) / 360 * W, (90 - p[1]) / 180 * H) for a, p in zip(x, out)]
def fill(points, colour):
    if abs(points[-1][0] - points[0][0]) > W / 2: points = points + [(points[-1][0], H), (points[0][0], H)]  # Antarctica goes all the way round
    for shift in (-W, 0, W): d.polygon([(x + shift, y) for x, y in points], fill=colour)
land = Image.new("L", (W, H)); d = ImageDraw.Draw(land)
def walk(g):
    if g["type"] == "GeometryCollection": [walk(x) for x in g["geometries"]]
    for poly in ([g["arcs"]] if g["type"] == "Polygon" else g["arcs"] if g["type"] == "MultiPolygon" else []):
        fill(ring(poly[0]), 255)
        for hole in poly[1:]: fill(ring(hole), 0)
walk(topo["objects"]["land"])
land = gaussian_filter(np.asarray(land, float) / 255, 0.8)

c = json.load(open(sys.argv[1]))
lat, lng = np.array([float(x["lat"]) for x in c]), np.array([float(x["lng"]) for x in c])
def splat(la, lo, weight):
    grid = np.zeros((H, W))
    x, y = ((lo + 180) / 360 * W).astype(int) % W, np.clip(((90 - la) / 180 * H).astype(int), 0, H - 1)
    np.add.at(grid, (y, x), weight)
    return grid
size = rng.pareto(1.25, len(c)).clip(0, 60) + 0.35
# Each town spills a few smaller lights around it, along the way to its neighbours.
towns = splat(lat, lng, size)
for spread in (0.12, 0.35):
    towns += splat(lat + rng.normal(0, spread, len(c)), lng + rng.normal(0, spread, len(c)), size * 0.3)
dense = gaussian_filter(splat(lat, lng, np.ones(len(c))), 5)
# Some countries list every village and others only towns, so crowded lists are turned down.
towns *= (dense / np.percentile(dense[dense > 1e-4], 75)).clip(0.12, 400) ** -0.5
here = lambda la, lo, r: np.exp(-(((90 - np.arange(H)[:, None] / H * 180 - la) / r) ** 2 + ((np.arange(W)[None] / W * 360 - 180 - lo) / r) ** 2))
towns *= 1 + 2.2 * here(22, 79, 13) + 1.8 * here(33, 114, 11) + 0.8 * here(38, -84, 14) + 0.8 * here(36, 138, 6)
big = [(28.61,77.21),(19.08,72.88),(12.97,77.59),(22.57,88.36),(13.08,80.27),(17.38,78.48),(23.02,72.57),(18.52,73.86),(26.85,80.95),(51.5,-0.12),(48.85,2.35),(40.71,-74),(34.05,-118.24),(41.88,-87.63),(43.65,-79.38),(19.43,-99.13),(-23.55,-46.63),(-34.6,-58.38),(6.52,3.38),(-1.29,36.82),(-26.2,28.04),(30.04,31.24),(41.01,28.98),(55.75,37.62),(25.2,55.27),(24.71,46.67),(24.86,67.0),(31.52,74.36),(23.81,90.41),(13.75,100.5),(1.35,103.82),(-6.2,106.85),(14.6,120.98),(22.32,114.17),(31.23,121.47),(39.9,116.4),(37.57,126.98),(35.68,139.69),(34.69,135.5),(-33.87,151.21),(-37.81,144.96),(-36.85,174.76)]
b = np.array(big)
for _ in range(200):
    r = rng.exponential(0.32, len(b)); t = rng.uniform(0, 6.283, len(b))
    towns += splat(b[:, 0] + r * np.sin(t), b[:, 1] + r * np.cos(t), 5.0)
sharp = gaussian_filter(towns, 0.75)
glow = gaussian_filter(towns, 9)
lights = (np.log1p(sharp * 1.5) / 3.6).clip(0, 1) ** 1.25
haze = (np.log1p(glow * 3) / 4).clip(0, 1)
out = np.stack([lights, land, haze], -1)
Image.fromarray(np.uint8(out * 255)).save(sys.argv[3], quality=86)
Image.fromarray(np.uint8(np.stack([lights, lights * 0.8 + haze * 0.2, land * 0.2 + haze * 0.3], -1).clip(0, 1) * 255)).resize((1536, 768)).save("/tmp/globe/night.png")
