"""The photographs of the starter library, built and lit by code.

    python scenes.py list
    python scenes.py phone-hall phone-lit --out ../../assets/backgrounds
    python scenes.py all --samples 96
    python scenes.py beach --preview            (small and fast, to judge the framing)
"""
import argparse
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *  # noqa: F401,F403,E402
from kit import _math, _tree  # noqa: E402

W, H = 1296, 2304


# ---------------------------------------------------------------- props

def coil(path, turns, radius, r, m):
    """A telephone cord: a helix wound around a polyline."""
    pts = []
    P = [Vector(p) for p in path]
    lens = [0]
    for a, b in zip(P, P[1:]):
        lens.append(lens[-1] + (b - a).length)
    n = turns * 14
    for i in range(n + 1):
        d = lens[-1] * i / n
        k = max(j for j in range(len(lens)) if lens[j] <= d + 1e-9)
        k = min(k, len(P) - 2)
        u = (d - lens[k]) / max(1e-6, lens[k + 1] - lens[k])
        c = P[k].lerp(P[k + 1], u)
        t = (P[k + 1] - P[k]).normalized()
        s = t.cross(Vector((0.3, 0.2, 1))).normalized()
        q = t.cross(s)
        a = 2 * math.pi * turns * i / n
        edge = min(1, i / 20, (n - i) / 20)
        pts.append(c + (s * math.cos(a) + q * math.sin(a)) * radius * edge)
    return tube([tuple(p) for p in pts], r, m, res=4)


def telephone(at, hung=True, drop=None, turn=0):
    ivory = mat('ivory', (0.60, 0.52, 0.38), 0.3, coat=0.6, color2=(0.52, 0.44, 0.31), scale=9)
    dark = mat('bakelite', (0.012, 0.011, 0.010), 0.3, coat=0.4)
    paper = mat('paper', (0.72, 0.68, 0.58), 0.7)
    prof = [(-0.115, 0), (-0.115, 0.026), (0.015, 0.092), (0.095, 0.096), (0.112, 0.07), (0.115, 0)]
    vs, fs, n = [], [], len(prof)
    for x, k in ((-0.108, 1), (0.108, 1)):
        vs += [(x * (1 if z < 0.03 else 0.88), y, z) for y, z in prof]
    fs = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    me = bpy.data.meshes.new('base')
    me.from_pydata(vs, [], fs)
    body = bevel(add(me, ivory), 0.014, 4)
    th = 26.9
    ny, nz = -math.sin(D(th)), math.cos(D(th))
    cy, cz = -0.052, 0.0585
    at_n = lambda k: (0, cy + ny * k, cz + nz * k)
    parts = [body, cyl(0.056, 0.005, at_n(0), (th, 0, 0), paper, bev=0.001), cyl(0.05, 0.005, at_n(0.0075), (th, 0, 0), ivory, bev=0.0015)]
    for i in range(10):
        a = D(62 + i * 29.5)
        x, y = 0.0365 * math.cos(a), 0.0365 * math.sin(a)
        c = Vector(at_n(0.0118)) + Vector((x, y * math.cos(D(th)), y * math.sin(D(th))))
        parts.append(cyl(0.0082, 0.0012, c, (th, 0, 0), dark, seg=24))
    parts.append(cyl(0.019, 0.003, at_n(0.0125), (th, 0, 0), paper))
    for x in (-0.058, 0.058):
        for y in (0.032, 0.078):
            parts.append(box((0.018, 0.011, 0.022), (x, y, 0.09), m=ivory, bev=0.003))
    bar = tube([(-0.092, 0, 0), (-0.078, 0, 0.018), (-0.04, 0, 0.026), (0, 0, 0.028), (0.04, 0, 0.026), (0.078, 0, 0.018), (0.092, 0, 0)], 0.0135, ivory, res=10)
    cups = []
    for s in (-1, 1):
        cups.append(cyl(0.031, 0.026, (s * 0.092, 0, -0.018), (0, s * 14, 0), ivory, r2=0.022, bev=0.005))
        cups.append(cyl(0.024, 0.002, (s * 0.0925 - s * 0.0045, 0, -0.0195), (0, s * 14, 0), dark))
    hs = group([bar] + cups)
    if hung:
        hs.parent = None
        hs.location = (0, 0.055, 0.118)
    base = group(parts + ([hs] if hung else []), at, (0, 0, turn))
    a = Vector(at)
    c, q = math.cos(D(turn)), math.sin(D(turn))
    on = lambda x, y, z: a + Vector((x * c - y * q, x * q + y * c, z))
    if hung:
        coil([on(0.106, 0.03, 0.02), on(0.165, 0.02, 0.011), on(0.20, -0.05, 0.011), on(0.175, -0.10, 0.011), on(0.15, -0.02, 0.03), on(0.118, 0.045, 0.07), on(0.097, 0.055, 0.098)], 46, 0.0062, 0.0019, ivory)
    else:
        hs.location = drop
        hs.rotation_euler = Euler((D(8), D(86), D(28)))
        d = Vector(drop)
        coil([on(0.106, 0.03, 0.02), on(0.16, 0.0, 0.011), on(0.17, -0.10, 0.011), Vector((a.x - 0.24, a.y - 0.13, a.z + 0.006)), Vector((d.x + 0.01, d.y, a.z - 0.05)), d + Vector((0.004, 0, 0.115))], 74, 0.0055, 0.0019, ivory)
    return base


def slippers(at):
    red = mat('felt', (0.16, 0.018, 0.022), 0.95, sheen=0.6, bump=0.6, bump_scale=300)
    fur = mat('fur', (0.55, 0.48, 0.38), 1.0, sheen=1, bump=1.2, bump_scale=220)
    for dx, r in ((-0.055, 5), (0.055, -7)):
        g = [ball(0.05, (0, 0, 0.012), red, (0.9, 2.4, 0.22)), ball(0.05, (0, 0.045, 0.024), red, (0.94, 1.45, 0.78)), tube([(-0.042, 0.0, 0.03), (-0.03, -0.012, 0.05), (0, -0.016, 0.058), (0.03, -0.012, 0.05), (0.042, 0, 0.03)], 0.011, fur)]
        group(g, (at[0] + dx, at[1], at[2]), (0, 0, r))


def photographer(at=(0, 0, 0), hat=True):
    """Somebody holding a camera to his face. Never seen: only his shadow is."""
    m = mat('nobody', (0, 0, 0))
    o = [
        tube([(-0.10, 0, 0.9), (-0.14, 0.02, 0.45), (-0.15, 0, 0)], 0.082, m), tube([(0.10, 0, 0.9), (0.13, 0.04, 0.45), (0.16, 0.05, 0)], 0.082, m),
        ball(0.2, (0, 0, 1.13), m, (1.0, 0.62, 1.75)), ball(0.13, (0, 0, 1.40), m, (1.75, 0.8, 0.72)), cyl(0.055, 0.14, (0, 0.01, 1.44), m=m), ball(0.108, (0, 0.03, 1.63), m, (0.88, 1, 1.12)),
        tube([(-0.2, 0, 1.42), (-0.31, 0.06, 1.33), (-0.40, 0.13, 1.23)], 0.052, m), tube([(-0.40, 0.13, 1.23), (-0.24, 0.2, 1.42), (-0.075, 0.2, 1.60)], 0.043, m),
        tube([(0.2, 0, 1.42), (0.31, 0.06, 1.33), (0.40, 0.13, 1.23)], 0.052, m), tube([(0.40, 0.13, 1.23), (0.24, 0.2, 1.42), (0.075, 0.2, 1.60)], 0.043, m),
        box((0.17, 0.08, 0.10), (0, 0.2, 1.58), m=m), cyl(0.035, 0.07, (0, 0.23, 1.63), (-90, 0, 0), m),
    ]
    if hat:
        o.append(lathe([(0, 1.86), (0.09, 1.855), (0.105, 1.80), (0.112, 1.735), (0.21, 1.715), (0.215, 1.708), (0, 1.705)], (0, 0.02, 0), m))
    for x in o:
        x.visible_camera = False
        x.visible_diffuse = False
        x.visible_glossy = False
        x.location = Vector(x.location) + Vector(at)
    return o


def frame_oval(at, facing=-90):
    """An oval portrait gone brown: a silhouette is all that is left."""
    gold = mat('gilt', (0.32, 0.19, 0.06), 0.35, metal=0.8, bump=0.5, bump_scale=90)
    sepia = mat('sepia', (0.36, 0.27, 0.17), 0.6, color2=(0.25, 0.17, 0.10), scale=6)
    ink = mat('ink', (0.06, 0.038, 0.024), 0.6)
    ring = tube([(0.115 * math.cos(a), 0, 0.155 * math.sin(a)) for a in [2 * math.pi * i / 40 for i in range(40)]], 0.013, gold, closed=True, res=8)
    back = cyl(0.115, 0.004, (0, 0.004, 0), (90, 0, 0), sepia)
    back.scale = (1, 1.348, 1)
    head = ball(0.034, (0.004, 0.001, 0.035), ink, (0.92, 0.05, 1.18))
    bun = ball(0.017, (0.034, 0.001, 0.06), ink, (1, 0.05, 1))
    bust = ball(0.075, (0, 0.001, -0.075), ink, (1.05, 0.03, 0.88))
    return group([ring, back, head, bun, bust], at, (0, 0, facing))


def tree(at, height, m, seed=1, spread=0.62, depth=7, r0=0.11, lean=0.0):
    """Bare winter tree."""
    rn = random.Random(seed)
    c = bpy.data.curves.new('tree', 'CURVE')
    c.dimensions = '3D'
    c.bevel_depth = 1
    c.bevel_resolution = 2
    c.materials.append(m)

    def grow(p, d, l, r, k):
        n = 5
        s = c.splines.new('POLY')
        s.points.add(n)
        q, dd = Vector(p), Vector(d)
        for i in range(n + 1):
            s.points[i].co = (*q, 1)
            s.points[i].radius = r * (1 - 0.36 * i / n)
            if i < n:
                dd = (dd + Vector((rn.gauss(0, 0.11), rn.gauss(0, 0.11), rn.gauss(0.03, 0.06)))).normalized()
                q = q + dd * l / n
        if k <= 0:
            return
        for j in range(rn.choice((2, 2, 3)) if k > 1 else 2):
            ax = Vector((rn.gauss(0, 1), rn.gauss(0, 1), rn.gauss(0, 0.4))).normalized()
            grow(q, (dd + ax * spread * rn.uniform(0.7, 1.25)).normalized(), l * rn.uniform(0.66, 0.86), r * rn.uniform(0.5, 0.66), k - 1)
    grow(Vector(at), Vector((lean, 0, 1)).normalized(), height * 0.27, r0, depth)
    o = bpy.data.objects.new('tree', c)
    bpy.context.scene.collection.objects.link(o)
    return o


def suitcase(size, at, rot=(0, 0, 0), color=(0.12, 0.055, 0.03)):
    x, y, z = size
    leather = mat('leather', color, 0.5, color2=tuple(c * 0.55 for c in color), scale=7, bump=0.4, bump_scale=130)
    dark = mat('strap', tuple(c * 0.3 for c in color), 0.55)
    brass = mat('brass', (0.45, 0.3, 0.1), 0.3, metal=1)
    o = [box((x, y, z), m=leather, bev=min(0.028, y * 0.2)), box((x + 0.004, y * 0.06, z + 0.004), (0, 0, -0.002), m=dark)]
    for s in (-1, 1):
        o.append(box((0.03, y + 0.008, z + 0.008), (s * x * 0.27, 0, -0.004), m=dark, bev=0.002))
        o.append(box((0.03, 0.012, 0.035), (s * x * 0.27, -y / 2 - 0.006, z * 0.62), m=brass, bev=0.002))
    o.append(tube([(-0.06, 0, z), (-0.055, 0, z + 0.03), (0, 0, z + 0.04), (0.055, 0, z + 0.03), (0.06, 0, z)], 0.008, dark))
    return group(o, at, rot)


def clock(r, at, hour, minute, face=(0.75, 0.70, 0.58), rim=(0.16, 0.09, 0.04), rot=(90, 0, 0)):
    rm = mat('rim', rim, 0.35, metal=0.4, coat=0.5)
    fc = mat('face', face, 0.6, color2=tuple(c * 0.8 for c in face), scale=5)
    bk = mat('hand', (0.012, 0.011, 0.01), 0.5)
    o = [lathe([(0, 0), (r, 0), (r * 1.06, r * 0.05), (r * 1.06, r * 0.22), (r * 0.98, r * 0.27), (r * 0.92, r * 0.2), (r * 0.92, r * 0.14), (0, r * 0.14)], m=rm), cyl(r * 0.92, r * 0.015, (0, 0, r * 0.14), m=fc)]
    for i in range(12):
        a = 2 * math.pi * i / 12
        l = r * (0.16 if i % 3 == 0 else 0.09)
        k = r * 0.84 - l / 2
        o.append(box((r * 0.022, l, r * 0.01), (k * math.sin(a), k * math.cos(a), r * 0.155), (0, 0, -math.degrees(a)), bk))
    for a, l, w in ((2 * math.pi * (hour + minute / 60) / 12, r * 0.46, r * 0.055), (2 * math.pi * minute / 60, r * 0.72, r * 0.036)):
        o.append(box((w, l, r * 0.012), (l * 0.42 * math.sin(a), l * 0.42 * math.cos(a), r * 0.17), (0, 0, -math.degrees(a)), bk))
    o.append(cyl(r * 0.05, r * 0.03, (0, 0, r * 0.17), m=bk))
    return group(o, at, rot)


def umbrella(at, rot=(0, 0, 0), color=(0.02, 0.022, 0.03), l=0.62):
    cloth = mat('cloth', color, 0.8, sheen=0.5, bump=0.7, bump_scale=50, bump_stretch=(6, 6, 0.3))
    w = wood('cane', (0.10, 0.04, 0.015), (0.25, 0.12, 0.05), axis='Z')
    return group([cyl(0.012, l, m=cloth, r2=0.038), cyl(0.006, 0.09, (0, 0, -0.08), m=w), tube([(0, 0, l - 0.01), (0, 0, l + 0.13), (0, 0.015, l + 0.17), (0, 0.045, l + 0.185), (0, 0.075, l + 0.165), (0, 0.08, l + 0.12)], 0.0095, w)], at, rot)


def carton(size, at, rz=0.0, tone=1.0, label=True):
    x, y, z = size
    c = mat('carton', (0.30 * tone, 0.19 * tone, 0.10 * tone), 0.85, color2=(0.22 * tone, 0.135 * tone, 0.07 * tone), scale=3.5, bump=0.15, bump_scale=90)
    o = [box((x, y, z), m=c, bev=0.004), box((x + 0.006, y + 0.006, z * 0.24), (0, 0, z * 0.78), m=c, bev=0.003)]
    if label:
        p = mat('label', (0.66, 0.62, 0.50), 0.75, color2=(0.55, 0.49, 0.37), scale=8)
        o.append(box((min(0.11, x * 0.42), 0.002, 0.05), (0, -y / 2 - 0.0015, z * 0.38), m=p))
    return group(o, at, (0, 0, rz))


# ---------------------------------------------------------------- the hallway telephone

def hallway(lit):
    paper = stripes('wall', (0.20, 0.235, 0.20), (0.27, 0.30, 0.245), 0.17, motif=0.035)
    wains = wood('wains', (0.05, 0.026, 0.013), (0.10, 0.052, 0.026), axis='Z', coat=0.2)
    floor = wood('floor', (0.075, 0.036, 0.016), (0.17, 0.085, 0.04), axis='Y', planks=0.11, rough=0.32, coat=0.35)
    ceil = mat('ceil', (0.42, 0.40, 0.35), 0.9, color2=(0.33, 0.30, 0.25), scale=1.4)
    X, L, HH = 0.78, 7.0, 2.85
    box((2 * X + 0.4, L + 2, 0.05), (0, L / 2 - 0.6, -0.05), m=floor)
    box((2 * X + 0.4, L + 2, 0.05), (0, L / 2 - 0.6, HH), m=ceil)
    box((0.12, L + 2, HH), (X + 0.06, L / 2 - 0.6, 0), m=paper)
    for y0, y1, z0 in ((-1.6, 1.85, 0), (2.75, L + 0.4, 0), (1.85, 2.75, 2.08)):
        box((0.12, y1 - y0, HH - z0), (-X - 0.06, (y0 + y1) / 2, z0), m=paper)
    for s in (-1, 1):
        spans = ((-1.6, L + 0.4),) if s > 0 else ((-1.6, 1.78), (2.82, L + 0.4))
        for y0, y1 in spans:
            box((0.022, y1 - y0, 0.17), (s * (X - 0.011), (y0 + y1) / 2, 0), m=wains, bev=0.004)
            box((0.03, y1 - y0, 0.05), (s * (X - 0.013), (y0 + y1) / 2, 0.98), m=wains, bev=0.008)
    for y in (1.82, 2.78):
        box((0.05, 0.075, 2.12), (-X + 0.01, y, 0), m=wains, bev=0.006)
    box((0.05, 1.03, 0.08), (-X + 0.01, 2.3, 2.08), m=wains, bev=0.006)
    # the door at the end, half of it frosted glass
    glass = mat('frost', (0.92, 0.95, 0.93), 0.42, trans=1.0, ior=1.12, bump=0.35, bump_scale=42)
    ye = L
    for x in (-0.47, 0.47):
        box((0.09, 0.09, 2.12), (x, ye, 0), m=wains, bev=0.008)
    box((1.03, 0.09, 0.1), (0, ye, 2.06), m=wains, bev=0.008)
    for x in (-X / 2 - 0.26, X / 2 + 0.26):
        box((X - 0.5, 0.09, HH), (x, ye + 0.02, 0), m=paper)
    box((2 * X, 0.09, HH - 2.16), (0, ye + 0.02, 2.16), m=paper)
    box((0.85, 0.045, 0.95), (0, ye, 0), m=wains, bev=0.006)
    box((0.62, 0.05, 0.62), (0, ye - 0.012, 0.16), m=wains, bev=0.02)
    for x in (-0.37, 0.37, 0):
        box((0.11 if x else 0.035, 0.045, 1.12), (x, ye, 0.95), m=wains, bev=0.005)
    for z in (0.95, 1.47, 1.98):
        box((0.85, 0.045, 0.07 if z != 1.47 else 0.035), (0, ye, z), m=wains, bev=0.005)
    box((0.66, 0.008, 1.06), (0, ye, 0.98), m=glass)
    cyl(0.018, 0.05, (0.36, ye - 0.05, 1.02), (90, 0, 0), mat('knob', (0.5, 0.34, 0.12), 0.25, metal=1))
    wall = add(_quad(3, 3), emission('beyond', (1.0, 0.56, 0.22) if lit else (0.20, 0.34, 0.52), 9.0 if lit else 0.55), (0, ye + 1.0, 1.4), (90, 0, 0))
    wall.name = 'beyond'
    if lit:
        # somebody small, with her hair up, on the other side of the glass
        k = mat('her', (0.01, 0.008, 0.007), 0.9)
        her = [
            ball(0.098, (0, 0, 1.435), k, (0.86, 0.8, 1.12)), ball(0.05, (-0.108, 0, 1.475), k, (1, 1, 0.94)), ball(0.02, (0.088, 0, 1.42), k, (1.1, 0.8, 0.9)), ball(0.03, (0.055, 0, 1.352), k),
            cyl(0.045, 0.16, (-0.012, 0, 1.24), (0, 10, 0), k), ball(0.165, (-0.045, 0, 1.12), k, (0.86, 1.0, 1.05)), ball(0.2, (-0.02, 0, 0.82), k, (0.86, 0.9, 1.8)),
        ]
        group(her, (-0.02, ye + 0.16, -0.09), (0, 0, 0))
    # carpet runner
    rug = mat('rug', (0.15, 0.020, 0.022), 0.98, color2=(0.09, 0.013, 0.015), scale=30, sheen=0.05, bump=0.8, bump_scale=260)
    edge = mat('rugedge', (0.25, 0.17, 0.07), 0.98, bump=0.8, bump_scale=260)
    box((0.66, 6.1, 0.012), (-0.12, 3.35, 0), m=rug, bev=0.004)
    for s in (-1, 1):
        box((0.035, 6.1, 0.0135), (-0.12 + s * 0.265, 3.35, 0), m=edge)
    # half-moon table
    ty, tz = 2.62, 0.79
    top = wood('console', (0.055, 0.022, 0.010), (0.13, 0.055, 0.024), axis='Y', coat=0.7, rough=0.25)
    t = cyl(0.42, 0.026, (X, ty, tz - 0.026), m=top, bev=0.006, seg=72)
    t.scale = (1.0, 1.12, 1)
    a = cyl(0.36, 0.10, (X, ty, tz - 0.125), m=top, seg=72)
    a.scale = (1, 1.12, 1)
    for x, y in ((X - 0.33, ty), (X - 0.05, ty - 0.34), (X - 0.05, ty + 0.34)):
        cyl(0.012, tz - 0.12, (x, y, 0), m=top, r2=0.021)
    doily = mat('cotton', (0.74, 0.70, 0.60), 0.95, bump=1.0, bump_scale=170, sheen=0.4)
    n = 192
    vs = [(0, 0, 0)] + [(0.165 * (1 + 0.045 * abs(math.sin(9 * a))) * math.cos(a), 0.165 * (1 + 0.045 * abs(math.sin(9 * a))) * math.sin(a), 0) for a in [2 * math.pi * i / n for i in range(n)]]
    me = bpy.data.meshes.new('doily')
    me.from_pydata(vs, [], [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)])
    add(me, doily, (X - 0.19, ty, tz + 0.0015))
    telephone((X - 0.19, ty, tz + 0.003), hung=not lit, drop=(X - 0.47, ty - 0.10, 0.44), turn=-62)
    frame_oval((X - 0.012, ty + 0.02, 1.56), 90)
    if not lit:
        slippers((0.17, 2.95, 0.012))  # in the last shot they are gone
    # street light through the open side door
    area((-3.1, 0.75, 2.75), (X, 2.75, 1.0), 0.30, 150, (0.50, 0.70, 1.0))
    if lit:
        area((0, ye - 0.12, 1.45), (0.1, 3.0, 0.4), 0.62, 9, (1.0, 0.58, 0.25), 1.0)
    else:
        area((0, ye - 0.12, 1.45), (0.0, 3.0, 0.4), 0.62, 1.4, (0.45, 0.66, 1.0), 1.0)
    area((-0.2, -0.9, 2.5), (0.2, 3, 1.2), 1.0, 1.3, (0.55, 0.68, 1.0))
    world((0.02, 0.03, 0.05), 0.22)
    haze(0.045, (2 * X, L + 1.5, HH), (0, L / 2 - 0.6, 0), aniso=0.5)


def _quad(w, h):
    me = bpy.data.meshes.new('q')
    me.from_pydata([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], [], [(0, 1, 2, 3)])
    return me


def phone_hall():
    hallway(False)
    camera((-0.40, -0.25, 1.36), (0.13, 2.9, 1.27), 31, 2.8, (0.58, 2.6, 0.86))
    return dict(exposure=0.9, near=1.6)


def phone_close():
    hallway(False)
    camera((-0.08, 1.88, 1.10), (0.585, 2.63, 0.99), 50, 2.2, (0.56, 2.58, 0.87))
    return dict(exposure=0.55, near=0.6)


def phone_lit():
    hallway(True)
    camera((-0.40, -0.25, 1.36), (0.13, 2.9, 1.27), 31, 4.0, (0.2, 4.0, 1.2))
    return dict(exposure=0.75, near=1.6)


# ---------------------------------------------------------------- the family slides

def balloon(at, color, knot):
    m = mat('balloon', color, 0.18, coat=0.4, sss=0.25)
    ball(0.13, at, m, (1, 1, 1.2))
    cyl(0.012, 0.02, (at[0], at[1], at[2] - 0.172), m=m, r2=0.004)
    tube([(at[0], at[1], at[2] - 0.17), ((at[0] + knot[0]) / 2 + 0.04, (at[1] + knot[1]) / 2, (at[2] + knot[2]) / 2 - 0.05), knot], 0.0012, mat('string', (0.8, 0.8, 0.8)))


def birthday():
    wall = mat('lime', (0.80, 0.77, 0.70), 0.95, color2=(0.70, 0.66, 0.57), scale=1.8, bump=0.8, bump_scale=14)
    tile = mat('tile', (0.40, 0.155, 0.075), 0.75, color2=(0.30, 0.11, 0.055), scale=3, bump=0.2, bump_scale=60)
    grout = mat('grout', (0.33, 0.27, 0.21), 0.95)
    blue = wood('blue', (0.035, 0.12, 0.22), (0.055, 0.17, 0.29), axis='Z', planks=0.13, rough=0.6)
    y = 3.05
    box((9, 0.2, 5), (0, y + 0.1, 0), m=wall)
    box((9, 8, 0.02), (0, 0, -0.03), m=grout)
    for i in range(-14, 15):
        for j in range(0, 13):
            box((0.243, 0.243, 0.02), (i * 0.25 + (0.125 if j % 2 else 0), y - 0.125 - j * 0.25, -0.02), m=tile, bev=0.004)
    box((0.92, 0.06, 2.05), (-1.32, y - 0.01, 0), m=blue, bev=0.01)
    box((1.12, 0.05, 0.1), (-1.32, y - 0.015, 2.05), m=mat('lintel', (0.25, 0.2, 0.15), 0.8), bev=0.01)
    # table, cloth and cake
    cloth = mat('cloth', (0.80, 0.78, 0.74), 0.9, sheen=0.3, bump=0.3, bump_scale=300)
    tx, ty = 0.60, 2.32
    vs, fs, n = [], [], 160
    prof = [(0.0, 0.752), (0.40, 0.752), (0.425, 0.745), (0.44, 0.70), (0.45, 0.60), (0.462, 0.48), (0.47, 0.40)]
    for i in range(n):
        a = 2 * math.pi * i / n
        for k, (r, z) in enumerate(prof):
            f = max(0, k - 2) / 4
            w = 1 + f * 0.085 * math.sin(a * 11 + math.sin(a * 3) * 1.4)
            vs.append((r * w * math.cos(a), r * w * math.sin(a), z))
    for i in range(n):
        for k in range(len(prof) - 1):
            j = (i + 1) % n
            fs.append((i * 7 + k, j * 7 + k, j * 7 + k + 1, i * 7 + k + 1))
    me = bpy.data.meshes.new('cloth')
    me.from_pydata(vs, [], fs)
    add(me, cloth, (tx, ty, 0), smooth=True)
    cyl(0.03, 0.74, (tx, ty, 0), m=mat('leg', (0.1, 0.05, 0.02)))
    cream = mat('cream', (0.86, 0.80, 0.70), 0.6, sss=0.3, bump=0.35, bump_scale=25)
    choc = mat('choc', (0.10, 0.038, 0.016), 0.4, coat=0.3)
    lathe([(0, 0), (0.165, 0), (0.165, 0.008), (0, 0.008)], (tx - 0.04, ty - 0.05, 0.755), mat('plate', (0.8, 0.8, 0.78), 0.2, coat=0.6))
    lathe([(0, 0.0), (0.128, 0.0), (0.134, 0.012), (0.134, 0.085), (0.126, 0.097), (0, 0.10)], (tx - 0.04, ty - 0.05, 0.763), choc)
    lathe([(0, 0.0), (0.134, 0.0), (0.139, 0.012), (0.128, 0.022), (0, 0.022)], (tx - 0.04, ty - 0.05, 0.853), cream)
    for i in range(16):
        a = 2 * math.pi * i / 16
        ball(0.017, (tx - 0.04 + 0.12 * math.cos(a), ty - 0.05 + 0.12 * math.sin(a), 0.878), cream)
    for i in range(5):
        a = 2 * math.pi * i / 5 + 0.4
        q = (tx - 0.04 + 0.062 * math.cos(a), ty - 0.05 + 0.062 * math.sin(a), 0.872)
        cyl(0.0042, 0.07, q, m=mat('candle', [(0.75, 0.12, 0.12), (0.8, 0.6, 0.1), (0.1, 0.3, 0.6), (0.75, 0.12, 0.12), (0.2, 0.5, 0.25)][i], 0.5))
        ball(0.0055, (q[0], q[1], q[2] + 0.083), emission('flame', (1, 0.55, 0.15), 30), (0.8, 0.8, 1.7))
    # a small chair with balloons, a paper hat, bunting
    red = mat('redpaint', (0.45, 0.045, 0.03), 0.4, coat=0.3)
    cx, cy = 1.24, 2.2
    for x in (-0.13, 0.13):
        for yy in (-0.12, 0.13):
            cyl(0.013, 0.34 if yy < 0 else 0.66, (cx + x, cy + yy, 0), m=red)
    box((0.31, 0.3, 0.022), (cx, cy, 0.33), m=red, bev=0.006)
    for z in (0.45, 0.58):
        box((0.27, 0.014, 0.05), (cx, cy + 0.13, z), m=red, bev=0.005)
    knot = (cx + 0.13, cy + 0.13, 0.66)
    for p, c in (((1.05, 2.32, 1.62), (0.62, 0.03, 0.03)), ((1.33, 2.2, 1.75), (0.75, 0.47, 0.03)), ((1.22, 2.4, 1.42), (0.03, 0.16, 0.45))):
        balloon(p, c, knot)
    cyl(0.06, 0.16, (tx + 0.24, ty - 0.10, 0.756), m=stripes('hat', (0.8, 0.75, 0.65), (0.6, 0.06, 0.05), 0.04, axis='Z'), r2=0.002)
    cols = [mat('f%d' % i, c, 0.85) for i, c in enumerate(((0.62, 0.06, 0.05), (0.78, 0.52, 0.06), (0.06, 0.24, 0.45), (0.12, 0.38, 0.2)))]
    for i in range(15):
        u = i / 14
        x = -1.9 + 3.8 * u
        z = 2.42 - 0.34 * math.sin(math.pi * u) + 0.02 * math.sin(i * 2.1)
        me = bpy.data.meshes.new('flag')
        me.from_pydata([(-0.09, 0, 0), (0.09, 0, 0), (0, 0.004, -0.2)], [], [(0, 1, 2)])
        add(me, cols[i % 4], (x, y - 0.045, z), (6, 5 * math.sin(i), 0))
    tube([(-1.98, y - 0.045, 2.45)] + [(-1.9 + 3.8 * i / 14, y - 0.045, 2.42 - 0.34 * math.sin(math.pi * i / 14)) for i in range(15)] + [(1.98, y - 0.045, 2.45)], 0.003, mat('cord', (0.6, 0.55, 0.45)))
    terra = mat('terra', (0.42, 0.16, 0.08), 0.8)
    leaf = mat('leaf', (0.05, 0.14, 0.03), 0.6, color2=(0.09, 0.21, 0.05), scale=9)
    petal = mat('petal', (0.65, 0.02, 0.05), 0.6)
    for px in (-0.60,):
        lathe([(0, 0), (0.09, 0), (0.125, 0.2), (0.14, 0.2), (0.14, 0.235), (0.12, 0.235), (0.11, 0.2), (0, 0.2)], (px, y - 0.2, 0), terra)
        for i in range(70):
            a, r = random.uniform(0, 6.28), random.uniform(0, 0.17)
            ball(0.045, (px + r * math.cos(a), y - 0.2 + r * math.sin(a) * 0.7, 0.26 + random.uniform(0, 0.2)), leaf, (1, 1, 0.25), (random.uniform(-40, 40), random.uniform(-40, 40), 0), seg=10)
        for i in range(16):
            a, r = random.uniform(0, 6.28), random.uniform(0, 0.15)
            ball(0.024, (px + r * math.cos(a), y - 0.24 + r * math.sin(a) * 0.6, 0.42 + random.uniform(0, 0.12)), petal, seg=10)
    photographer((-0.10, 0, 0))
    sun((-0.05, 1, -0.235), 4.6, (1.0, 0.80, 0.55), 0.7)
    world((0.62, 0.70, 0.86), 0.55, (0.25, 0.42, 0.75))
    camera((0.02, 0.28, 1.55), (0.04, 3.05, 1.30), 30)
    return dict(exposure=-0.25, near=1.2)


def snowman():
    snow = mat('snow', (0.86, 0.89, 0.94), 0.65, sss=0.35, bump=0.25, bump_scale=160)
    def ground(x, y):
        p = Vector((x * 0.35, y * 0.35, 1.7))
        q = Vector((x * 2.6, y * 2.6, 4.2))
        path = 0.05 * math.exp(-((x + 0.75 + 0.12 * math.sin(y * 1.7)) / 0.2) ** 2) * (1 if y > 3 else 0)
        return noise.noise(p) * 0.14 + noise.noise(q) * 0.016 - path + max(0, y - 9) * 0.045
    terrain(26, 34, ground, snow, nx=260, ny=420, warp=1.6)
    coal = mat('coal', (0.012, 0.012, 0.014), 0.7, bump=0.6, bump_scale=60)
    sx, sy = 0.62, 5.2
    z = ground(sx, sy)
    ball(0.36, (sx, sy, z + 0.28), snow, (1, 1, 0.9), seg=120, rough=0.028)
    ball(0.255, (sx + 0.01, sy, z + 0.76), snow, (1, 1, 0.94), seg=120, rough=0.02)
    ball(0.18, (sx, sy, z + 1.12), snow, seg=96, rough=0.012)
    for dx, dz in ((-0.062, 1.17), (0.062, 1.17)):
        ball(0.021, (sx + dx, sy - 0.165, z + dz), coal, rough=0.004)
    for k in range(3):
        ball(0.023, (sx + 0.01, sy - 0.25 + 0.012 * k, z + 0.66 + 0.1 * k), coal, rough=0.004)
    cyl(0.024, 0.2, (sx, sy - 0.17, z + 1.115), (96, 0, 8), mat('carrot', (0.72, 0.22, 0.03), 0.6, bump=0.3, bump_scale=60), r2=0.003)
    wool = stripes('wool', (0.55, 0.03, 0.03), (0.72, 0.66, 0.52), 0.09, axis='X', rough=1)
    tube([(sx + 0.16 * math.cos(a), sy + 0.16 * math.sin(a), z + 0.965 + 0.012 * math.sin(3 * a)) for a in [2 * math.pi * i / 16 for i in range(16)]], 0.037, wool, closed=True, res=8)
    box((0.09, 0.03, 0.32), (sx - 0.10, sy - 0.205, z + 0.62), (8, 6, 0), wool, 0.012)
    pot = mat('enamel', (0.05, 0.12, 0.22), 0.3, coat=0.6)
    lathe([(0, 0.22), (0.125, 0.22), (0.14, 0.02), (0.15, 0.0), (0.15, 0.008), (0, 0.01)], (sx, sy, z + 1.255), pot, (0, -8, 0))
    bark = mat('twig', (0.05, 0.03, 0.02), 0.9)
    for s in (-1, 1):
        tube([(sx + s * 0.22, sy, z + 0.82), (sx + s * 0.42, sy - 0.04, z + 0.95), (sx + s * 0.6, sy - 0.02, z + 1.12)], 0.011, bark)
        for d in (0.05, -0.04):
            tube([(sx + s * 0.5, sy - 0.03, z + 1.03), (sx + s * (0.6 + d), sy - 0.06, z + 1.05 + d)], 0.006, bark)
    # sledge
    w = wood('sled', (0.22, 0.10, 0.04), (0.42, 0.22, 0.09), axis='Y', coat=0.3)
    gx, gy = -0.72, 5.5
    gz = ground(gx, gy)
    s = [box((0.055, 0.86, 0.018), ((i - 2) * 0.068, 0, 0.17), m=w, bev=0.004) for i in range(5)]
    for x in (-0.15, 0.15):
        s.append(tube([(x, 0.45, 0.03), (x, 0.0, 0.02), (x, -0.4, 0.03), (x, -0.55, 0.1), (x, -0.57, 0.2)], 0.012, mat('iron', (0.3, 0.05, 0.03), 0.4, metal=0.5)))
        for q in (-0.28, 0.28):
            s.append(cyl(0.012, 0.15, (x, q, 0.02), m=w))
    s.append(tube([(-0.12, -0.45, 0.19), (-0.02, -0.75, 0.04), (0.1, -0.95, 0.03), (0.03, -0.8, 0.035), (0.12, -0.45, 0.19)], 0.006, mat('rope', (0.5, 0.4, 0.25), 0.9)))
    group(s, (gx, gy, gz + 0.02), (0, 0, 24))
    # firs with snow on their shoulders
    fir = mat('fir', (0.022, 0.05, 0.035), 0.9, color2=(0.04, 0.085, 0.055), scale=10, bump=1.5, bump_scale=18)
    for i in range(46):
        x, y = random.uniform(-13, 13), random.uniform(13, 30)
        if abs(x) < 1.4 and y < 18:
            continue
        hgt = random.uniform(3.2, 6.8)
        g0 = ground(x, y)
        for k in range(6):
            u = k / 6
            r = hgt * 0.235 * (1 - u) ** 0.85 + 0.08
            cyl(r, hgt * 0.27, (x, y, g0 + hgt * (0.1 + 0.77 * u)), (random.uniform(-3, 3), random.uniform(-3, 3), random.uniform(0, 360)), fir, r2=r * 0.12, seg=11, smooth=False)
            cyl(r * 0.9, hgt * 0.10, (x + 0.02, y, g0 + hgt * (0.1 + 0.77 * u) + hgt * 0.13), (0, 0, random.uniform(0, 360)), snow, r2=r * 0.2, seg=9, smooth=False)
    photographer((0.12, 0, 0))
    sun((-0.12, 1, -0.33), 3.6, (1.0, 0.86, 0.68), 0.6)
    world((0.78, 0.83, 0.92), 0.6, (0.22, 0.42, 0.78))
    haze(0.004, (30, 30, 8), (0, 18, 0), (0.85, 0.9, 1))
    camera((0.02, 0.28, 1.56), (0.0, 5.0, 0.83), 32)
    return dict(exposure=-0.55, near=1.8)


def beach():
    sand = mat('sand', (0.60, 0.45, 0.28), 0.95, color2=(0.50, 0.36, 0.215), scale=2.2, bump=0.5, bump_scale=420)
    wet = 9.6
    def ground(x, y):
        dry = min(1, max(0, (wet - y) / 1.5))
        n = noise.fractal(Vector((x * 0.9, y * 0.9, 3.1)), 0.8, 2.1, 5) * 0.05 + noise.noise(Vector((x * 5.5, y * 5.5, 7.7))) * 0.014
        return n * (0.15 + 0.85 * dry) - max(0, y - wet) * 0.035
    terrain(20, 15, ground, sand, nx=520, ny=560, warp=1.35)
    sea = mat('sea', (0.012, 0.115, 0.135), 0.16, bump=1.0, bump_scale=1.1, bump_stretch=(0.35, 2.2, 1))
    box((400, 400, 0.01), (0, 200 + wet + 1.0, -0.035), m=sea)
    foam = mat('foam', (0.88, 0.90, 0.90), 0.9, bump=0.8, bump_scale=30)
    rn = random.Random(4)
    for band, (y0, th) in enumerate(((wet + 1.05, 0.16), (wet + 2.3, 0.10), (wet + 4.6, 0.13), (wet + 8.5, 0.2))):
        ph = rn.uniform(0, 6)
        top, bot = [], []
        n = 240
        for i in range(n + 1):
            x = -14 + 28 * i / n
            yy = y0 + 0.28 * math.sin(x * 0.55 + ph) + 0.12 * math.sin(x * 1.7 + ph * 2) + 0.05 * noise.noise(Vector((x * 4, band, 0)))
            t = th * (0.55 + 0.9 * abs(noise.noise(Vector((x * 1.3, band * 9.1, 2)))))
            top.append((x, yy + t, 0.0))
            bot.append((x, yy, 0.0))
        me = bpy.data.meshes.new('foam')
        me.from_pydata(top + bot, [], [(i, i + 1, n + 2 + i, n + 1 + i) for i in range(n)])
        add(me, foam, (0, 0, -0.012 + 0.004 * band))
    # bucket, spade, castle, ball
    bx, by = 0.52, 5.15
    bz = ground(bx, by)
    redp = mat('redplastic', (0.62, 0.035, 0.025), 0.35, coat=0.3)
    yel = mat('yellow', (0.80, 0.50, 0.03), 0.35, coat=0.3)
    group([lathe([(0, 0.004), (0.082, 0.004), (0.085, 0.0), (0.118, 0.2), (0.126, 0.2), (0.126, 0.21), (0.112, 0.21), (0.08, 0.012), (0, 0.012)], m=redp), tube([(-0.12, 0, 0.19), (-0.115, -0.05, 0.26), (0, -0.09, 0.30), (0.115, -0.05, 0.26), (0.12, 0, 0.19)], 0.0055, yel)], (bx, by, bz - 0.012), (0, -7, 20), 1.15)
    group([cyl(0.011, 0.26, m=yel), box((0.10, 0.012, 0.13), (0, 0, -0.12), m=yel, bev=0.004), box((0.075, 0.018, 0.018), (0, 0, 0.25), m=yel, bev=0.005)], (bx - 0.36, by - 0.25, bz + 0.09), (14, -22, 30))
    damp = mat('damp', (0.33, 0.225, 0.13), 0.95, color2=(0.27, 0.18, 0.10), scale=6, bump=1.0, bump_scale=90)
    cx, cy = -0.42, 5.65
    cz = ground(cx, cy)
    ball(0.52, (cx, cy, cz - 0.05), damp, (1, 1, 0.26), rough=0.05)
    for dx, dy, r, hh in ((-0.2, -0.12, 0.085, 0.19), (0.2, -0.14, 0.085, 0.18), (0.19, 0.2, 0.085, 0.19), (-0.2, 0.2, 0.085, 0.2), (0, 0.03, 0.115, 0.3)):
        cyl(r * 1.12, hh, (cx + dx, cy + dy, cz + 0.05), m=damp, r2=r * 0.86, seg=28)
        for i in range(7):
            a = 2 * math.pi * i / 7
            box((0.026, 0.026, 0.024), (cx + dx + r * 0.78 * math.cos(a), cy + dy + r * 0.78 * math.sin(a), cz + 0.05 + hh), (0, 0, math.degrees(a)), damp, 0.004)
    for a, b in (((-0.2, -0.12), (0.2, -0.14)), ((0.2, -0.14), (0.19, 0.2)), ((-0.2, 0.2), (-0.2, -0.12))):
        l = math.hypot(b[0] - a[0], b[1] - a[1])
        box((l, 0.05, 0.12), (cx + (a[0] + b[0]) / 2, cy + (a[1] + b[1]) / 2, cz + 0.05), (0, 0, math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))), damp, 0.01)
    cyl(0.003, 0.2, (cx, cy + 0.03, cz + 0.34), m=mat('stick', (0.4, 0.28, 0.15)))
    me = bpy.data.meshes.new('flag')
    me.from_pydata([(0, 0, 0), (0.12, 0.01, -0.035), (0, 0, -0.075)], [], [(0, 1, 2)])
    add(me, redp, (cx, cy + 0.03, cz + 0.535))
    # striped ball further off
    me = _bm_ball(0.17, 36, 18)
    o = add(me, mat('b1', (0.8, 0.78, 0.72), 0.35, coat=0.3), (1.28, 7.5, ground(1.28, 7.5) + 0.16), (25, 38, 0), True)
    for c in ((0.62, 0.04, 0.03), (0.03, 0.2, 0.45), (0.8, 0.5, 0.03)):
        me.materials.append(mat('b', c, 0.35, coat=0.3))
    for p in me.polygons:
        a = math.atan2(p.center.y, p.center.x)
        k = int((a + math.pi) / (2 * math.pi) * 6) % 6
        p.material_index = [1, 0, 2, 0, 3, 0][k]
    towel = stripes('towel', (0.72, 0.66, 0.52), (0.06, 0.26, 0.38), 0.13, axis='Y', rough=1)
    terrain(0.8, 1.6, lambda x, y: ground(x - 1.75, y + 6.3) + 0.022, towel, (-1.75, 6.3, 0), 30, 50)
    photographer((0.10, 0, 0))
    sun((-0.10, 1, -0.36), 4.4, (1.0, 0.83, 0.62), 0.6)
    world((0.86, 0.80, 0.70), 0.72, (0.16, 0.42, 0.70))
    camera((0.02, 0.28, 1.56), (0.0, 5.0, 0.80), 32)
    return dict(exposure=-0.45, near=1.8)


def _bm_ball(r, u, v):
    b = bmesh.new()
    bmesh.ops.create_uvsphere(b, u_segments=u, v_segments=v, radius=r)
    me = bpy.data.meshes.new('ball')
    b.to_mesh(me)
    b.free()
    return me


# ---------------------------------------------------------------- the lost property office

def fill_shelf(x0, x1, y, z, h, rn, mostly=None):
    x = x0 + rn.uniform(0.01, 0.05)
    while x < x1 - 0.1:
        k = mostly or rn.choice(('box', 'box', 'box', 'case', 'clock', 'clock', 'umb', 'hat', 'gap'))
        if k == 'box':
            w = rn.uniform(0.2, 0.36)
            if x + w > x1:
                break
            hh = min(h - 0.05, rn.uniform(0.16, 0.30))
            carton((w, 0.32, hh), (x + w / 2, y + rn.uniform(-0.01, 0.03), z), rn.uniform(-3, 3), rn.uniform(0.7, 1.15))
            if hh < h * 0.45 and rn.random() < 0.6:
                carton((w * 0.8, 0.28, h * 0.32), (x + w / 2, y + 0.02, z + hh), rn.uniform(-6, 6), rn.uniform(0.7, 1.1))
            x += w + 0.015
        elif k == 'case':
            w = rn.uniform(0.36, 0.5)
            if x + w > x1:
                break
            suitcase((w, 0.16, min(h - 0.09, 0.30)), (x + w / 2, y, z), (0, 0, rn.uniform(-3, 3)), rn.choice(((0.13, 0.06, 0.03), (0.05, 0.07, 0.05), (0.09, 0.03, 0.02), (0.17, 0.11, 0.05))))
            x += w + 0.02
        elif k == 'clock':
            r = rn.uniform(0.09, 0.145)
            if x + 2 * r > x1:
                break
            clock(r, (x + r, y - 0.05, z + r * 1.06), rn.uniform(0, 12), rn.uniform(0, 60), rn.choice(((0.75, 0.70, 0.58), (0.68, 0.66, 0.60), (0.72, 0.62, 0.42))), rn.choice(((0.16, 0.09, 0.04), (0.03, 0.03, 0.03), (0.3, 0.2, 0.08), (0.10, 0.02, 0.02))), (90 - 7, 0, rn.uniform(-8, 8)))
            x += 2 * r + 0.03
        elif k == 'umb':
            umbrella((x + 0.05, y - 0.02, z + 0.02 if h > 0.8 else z + 0.04), (0, rn.uniform(-5, 9), rn.uniform(0, 360)), rn.choice(((0.02, 0.022, 0.03), (0.09, 0.012, 0.012), (0.015, 0.04, 0.03))), min(0.62, h - 0.24))
            x += 0.1
        elif k == 'hat':
            c = rn.choice(((0.05, 0.04, 0.03), (0.12, 0.09, 0.06), (0.02, 0.02, 0.025)))
            lathe([(0, 0.12), (0.05, 0.125), (0.082, 0.115), (0.092, 0.02), (0.155, 0.006), (0.158, 0.0), (0, 0.0)], (x + 0.16, y - 0.02, z), mat('felt', c, 0.95, sheen=0.7), (0, 0, 0), scale=(1, 1.15, 1))
            x += 0.34
        else:
            x += rn.uniform(0.06, 0.16)


def shelf_unit(x0, x1, y, boards, rn, depth=0.42, mostly=None, wd=None):
    wd = wd or wood('shelf', (0.055, 0.028, 0.013), (0.14, 0.075, 0.035), axis='X', rough=0.6)
    top = boards[-1] + 0.4
    for x in (x0, x1):
        box((0.035, depth, top), (x, y, 0), m=wd, bev=0.003)
    for i, z in enumerate(boards):
        box((x1 - x0, depth, 0.03), ((x0 + x1) / 2, y, z - 0.03), m=wd, bev=0.003)
        h = (boards[i + 1] - z - 0.03) if i + 1 < len(boards) else 0.38
        fill_shelf(x0 + 0.03, x1 - 0.03, y, z, h, rn, mostly)


def office():
    rn = random.Random(11)
    wallm = mat('oldwall', (0.10, 0.085, 0.062), 0.95, color2=(0.065, 0.055, 0.04), scale=2)
    box((8, 0.1, 5), (0, 3.6, 0), m=wallm)
    box((8, 8, 0.05), (0, 0, -0.05), m=wood('floor', (0.05, 0.027, 0.014), (0.1, 0.055, 0.028), axis='X', planks=0.14))
    shelf_unit(-1.35, 1.35, 3.2, [0.35, 0.85, 1.32, 1.76, 2.2, 2.66, 3.1], rn)
    top = wood('counter', (0.075, 0.032, 0.013), (0.20, 0.095, 0.04), axis='X', rough=0.28, coat=0.5)
    box((3.6, 0.62, 0.05), (0, 1.55, 1.0), m=top, bev=0.012)
    box((3.6, 0.5, 1.0), (0, 1.58, 0), m=top)
    for x in (-1.05, -0.35, 0.35, 1.05):
        box((0.6, 0.02, 0.7), (x, 1.325, 0.14), m=top, bev=0.012)
    # bell, ledger, lamp
    brass = mat('brass', (0.62, 0.42, 0.14), 0.18, metal=1)
    lathe([(0, 0.062), (0.012, 0.0615), (0.03, 0.055), (0.042, 0.04), (0.047, 0.018), (0.05, 0.014), (0.05, 0.011), (0, 0.011)], (0.13, 1.40, 1.05), brass)
    cyl(0.056, 0.011, (0.13, 1.40, 1.05), m=mat('foot', (0.02, 0.02, 0.02), 0.3, coat=0.5), bev=0.003)
    cyl(0.005, 0.016, (0.13, 1.40, 1.11), m=brass)
    ball(0.0085, (0.13, 1.40, 1.13), brass)
    pg = mat('pages', (0.62, 0.55, 0.42), 0.85)
    group([box((0.24, 0.33, 0.018), (-0.123, 0, 0), (0, -3, 0), pg, 0.003), box((0.24, 0.33, 0.018), (0.123, 0, 0), (0, 3, 0), pg, 0.003), box((0.52, 0.36, 0.006), (0, 0, -0.004), m=mat('cover', (0.06, 0.015, 0.012), 0.7))], (-0.36, 1.50, 1.056), (0, 0, 9))
    tube([(-0.30, 1.42, 1.09), (-0.18, 1.50, 1.092)], 0.0045, mat('pen', (0.01, 0.01, 0.012), 0.2, coat=1))
    green = mat('green', (0.012, 0.10, 0.045), 0.15, coat=0.8, trans=0.15)
    lx = 0.50
    lathe([(0, 0), (0.085, 0), (0.085, 0.012), (0.03, 0.03), (0.012, 0.05), (0.010, 0.33), (0, 0.33)], (lx, 1.62, 1.05), brass)
    sh = lathe([(0.055, 0.0), (0.075, -0.012), (0.078, -0.05), (0.072, -0.052), (0.066, -0.016), (0.05, -0.006)], (lx, 1.57, 1.43), green)
    sh.scale = (1.9, 1, 1)
    area((lx, 1.57, 1.385), (lx - 0.05, 1.50, 1.0), 0.2, 9.5, (1.0, 0.68, 0.36), 0.05)
    spot((0.0, 2.2, 3.95), (0.0, 3.2, 1.9), 120, 72, 0.9, (1.0, 0.70, 0.42), 0.12)
    area((-2.6, 0.3, 2.6), (0, 2.6, 1.3), 1.4, 16, (0.45, 0.62, 0.9))
    world((0.02, 0.022, 0.03), 0.25)
    haze(0.035, (7, 3.4, 4.6), (0, 1.9, 0), aniso=0.4)


def lost_counter():
    office()
    camera((-0.10, -1.05, 1.66), (0.04, 2.6, 1.52), 34, 3.2, (0.13, 1.40, 1.09))
    return dict(exposure=0.75, near=1.6)


def lost_bell():
    office()
    camera((-0.06, 0.62, 1.34), (0.13, 1.42, 1.17), 50, 2.0, (0.13, 1.40, 1.09))
    return dict(exposure=0.65, near=0.55)


def lost_aisle():
    rn = random.Random(23)
    wd = wood('shelf', (0.05, 0.026, 0.012), (0.13, 0.07, 0.033), axis='Y', rough=0.6)
    fl = wood('floor', (0.05, 0.027, 0.014), (0.11, 0.06, 0.03), axis='Y', planks=0.16, rough=0.4, coat=0.15)
    box((6, 60, 0.05), (0, 28, -0.05), m=fl)
    # two bays modelled once, then repeated into the dark
    bays = []
    for s in (-1, 1):
        for v in range(2):
            before = set(bpy.data.objects)
            shelf_unit(-0.95, 0.95, 0, [0.12, 0.56, 1.0, 1.44, 1.88, 2.32, 2.76, 3.2], rn, mostly=None if v == 0 else 'box', wd=wd)
            new = [o for o in bpy.data.objects if o not in before]
            col = bpy.data.collections.new('bay%d%d' % (s, v))
            for o in new:
                for c in list(o.users_collection):
                    c.objects.unlink(o)
                col.objects.link(o)
            bays.append(col)
    for i in range(17):
        for s in (-1, 1):
            e = bpy.data.objects.new('i', None)
            e.instance_type = 'COLLECTION'
            e.instance_collection = bays[(0 if s < 0 else 2) + (i * 7 + (s > 0)) % 2]
            bpy.context.scene.collection.objects.link(e)
            e.location = (s * 1.02, 0.9 + i * 1.93, 0)
            e.rotation_euler = (0, 0, D(-90 * s))
    tin = mat('tin', (0.03, 0.045, 0.04), 0.4, metal=0.3)
    for i in range(9):
        y = 2.0 + i * 3.2
        lathe([(0.02, 0.09), (0.03, 0.075), (0.17, 0.0), (0.175, 0.0), (0.035, 0.09)], (0, y, 2.82), tin)
        tube([(0, y, 2.9), (0, y, 4.4)], 0.004, tin)
        ball(0.032, (0, y, 2.835), emission('bulb', (1, 0.66, 0.32), 60))
        spot((0, y, 2.80), (0, y, 0), 150, 124, 0.6, (1.0, 0.70, 0.38), 0.04)
    world((0.012, 0.014, 0.02), 0.2)
    haze(0.05, (2.6, 40, 4.4), (0, 18, 0), aniso=0.2)
    camera((-0.12, -0.8, 1.5), (0.03, 9, 1.72), 30, 5.6, (0, 5, 1.5))
    return dict(exposure=0.95, near=1.6)


# ---------------------------------------------------------------- places for other stories

def bench():
    ground = mat('asphalt', (0.028, 0.030, 0.034), 0.22, color2=(0.05, 0.052, 0.055), scale=5, bump=0.6, bump_scale=90, coat=0.6)
    terrain(24, 30, lambda x, y: noise.fractal(Vector((x * 0.4, y * 0.4, 2)), 1, 2, 3) * 0.02, ground, (0, -2, 0), 120, 160)
    w = wood('slat', (0.05, 0.02, 0.01), (0.12, 0.055, 0.025), axis='X', coat=0.4)
    iron = mat('iron', (0.012, 0.014, 0.013), 0.4, metal=0.6)
    o = [box((1.6, 0.055, 0.03), (0, -0.2 + i * 0.075, 0.44), m=w, bev=0.006) for i in range(6)]
    o += [box((1.6, 0.03, 0.055), (0, 0.24 + 0.035 * i, 0.55 + i * 0.09), (-18, 0, 0), w, 0.006) for i in range(4)]
    for x in (-0.68, 0.68):
        o += [tube([(x, -0.24, 0), (x, -0.2, 0.2), (x, -0.22, 0.42), (x, 0.0, 0.43), (x, 0.2, 0.42), (x, 0.28, 0.6), (x, 0.37, 0.9)], 0.018, iron), tube([(x, 0.2, 0.42), (x, 0.24, 0.2), (x, 0.32, 0)], 0.018, iron), tube([(x, -0.2, 0.43), (x, -0.24, 0.62), (x, -0.12, 0.68), (x, 0.25, 0.66)], 0.014, iron)]
    group(o, (-0.25, 4.6, 0), (0, 0, 9))
    # lamp post
    px, py = 0.95, 5.3
    lathe([(0.13, 0), (0.13, 0.08), (0.075, 0.2), (0.06, 0.6), (0.045, 0.7), (0.036, 3.1), (0.055, 3.14), (0.03, 3.2), (0, 3.2)], (px, py, 0), iron)
    lathe([(0.20, 3.63), (0.205, 3.65), (0.05, 3.84), (0.03, 3.9), (0, 3.97)], (px, py, 0), iron, seg=6)
    lathe([(0, 3.2), (0.10, 3.2), (0.10, 3.23), (0, 3.23)], (px, py, 0), iron, seg=6)
    for i in range(6):
        a = 2 * math.pi * i / 6
        tube([(px + 0.095 * math.cos(a), py + 0.095 * math.sin(a), 3.22), (px + 0.19 * math.cos(a), py + 0.19 * math.sin(a), 3.64)], 0.007, iron)
    lamp = ball(0.075, (px, py, 3.42), emission('lamp', (1, 0.72, 0.40), 60), (0.8, 0.8, 1.3))
    lamp.visible_shadow = False
    point((px, py, 3.42), 150, (1, 0.72, 0.42), 0.09)
    area((-3.5, 1.0, 4.5), (-0.2, 4.6, 0.6), 2.5, 60, (0.50, 0.66, 1.0))
    bark = mat('bark', (0.02, 0.018, 0.016), 0.95)
    tree((-1.7, 7.2, 0), 8.2, bark, 5, lean=0.12, r0=0.17)
    tree((2.7, 9.5, 0), 8.5, bark, 9, r0=0.16)
    tree((-3.6, 11.5, 0), 9, bark, 3, r0=0.18)
    leaf = mat('dead', (0.13, 0.05, 0.015), 0.8)
    for i in range(140):
        x, y = random.uniform(-3, 3), random.uniform(1.4, 9)
        ball(0.045, (x, y, 0.012), leaf, (1, 0.6, 0.06), (random.uniform(-16, 16), random.uniform(-16, 16), random.uniform(0, 360)), seg=8)
    world((0.10, 0.15, 0.22), 0.10)
    haze(0.085, (22, 24, 9), (0, 8.5, 0), (0.86, 0.92, 1.0), 0.3)
    camera((0.1, -0.6, 1.35), (0.17, 5.0, 1.72), 32)
    return dict(exposure=0.55, near=2.2)


def boat():
    water = mat('water', (0.006, 0.012, 0.016), 0.04, bump=0.35, bump_scale=2.2, bump_stretch=(0.35, 2.6, 1))
    box((300, 300, 0.01), (0, 140, -0.01), m=water)
    wd = wood('hull', (0.10, 0.045, 0.02), (0.23, 0.12, 0.055), axis='Y', planks=0.0, rough=0.5)
    inn = mat('inner', (0.12, 0.17, 0.17), 0.7, color2=(0.17, 0.12, 0.08), scale=5)
    L, n, k = 3.3, 34, 14
    def ring(u, inset=0.0):
        half = (0.62 * math.sin(math.pi * min(1, 0.16 + 0.84 * u) ** 0.8) ** 0.75 if u < 0.999 else 0.0) * (1 - inset * 0.09)
        half = max(half, 0.004)
        sheer = 0.34 + 0.20 * (2 * u - 0.9) ** 2
        keel = -0.10 + 0.20 * max(0, u - 0.72) ** 1.3 * 3 + inset * 0.03
        out = []
        for j in range(k + 1):
            a = math.pi * j / k
            x = -half * math.cos(a)
            z = keel + (sheer - keel) * (abs(math.cos(a)) ** 2.3)
            out.append((x, (u - 0.5) * L, z))
        return out
    for inset, m in ((0, wd), (1, inn)):
        vs = [p for i in range(n + 1) for p in ring(i / n, inset)]
        fs = [(i * (k + 1) + j, i * (k + 1) + j + 1, (i + 1) * (k + 1) + j + 1, (i + 1) * (k + 1) + j) for i in range(n) for j in range(k)]
        me = bpy.data.meshes.new('hull')
        me.from_pydata(vs, [], fs)
        o = add(me, m, smooth=True)
        o.name = 'hull%d' % inset
    parts = [o for o in bpy.data.objects if o.name.startswith('hull')]
    for s in (0, k):
        parts.append(tube([ring(i / n)[s] for i in range(n + 1)], 0.022, wd))
    for u, w in ((0.24, 1.0), (0.52, 1.18), (0.76, 0.86)):
        parts.append(box((w, 0.2, 0.028), (0, (u - 0.5) * L, 0.2), m=wd, bev=0.006))
    for s in (-1, 1):
        parts.append(tube([(s * 0.10, -1.0, 0.27), (s * 0.40, 0.1, 0.34), (s * 0.66, 1.15, 0.43)], 0.02, wd))
        parts.append(box((0.13, 0.42, 0.014), (s * 0.70, 1.30, 0.44), (4, 0, -14 * s), wd, 0.005))
    group(parts, (0.12, 6.2, -0.01), (0, 2, 158))
    dk = mat('far', (0.012, 0.017, 0.018), 1)
    rn = random.Random(3)
    for layer, (y, hh) in enumerate(((34, 4.5), (52, 8), (80, 13))):
        for i in range(70):
            x = rn.uniform(-1, 1) * y * 0.8
            ball(1, (x, y + rn.uniform(-3, 3), 0), dk, (rn.uniform(1.4, 3.4), 1, hh * rn.uniform(0.3, 0.8)), seg=32, rough=0.22, freq=2.2)
    reed = mat('reed', (0.05, 0.05, 0.025), 0.9)
    for i in range(90):
        x = rn.choice((-1, 1)) * rn.uniform(1.25, 2.6)
        y = rn.uniform(3.4, 6.5)
        hh = rn.uniform(0.5, 1.25)
        b = rn.uniform(-0.25, 0.25)
        tube([(x, y, -0.05), (x + b * 0.3, y, hh * 0.6), (x + b, y + 0.02, hh)], 0.0045, reed, res=2)
    sx = 0.9
    ball(1.15, (sx * 6, 95, 13.5), emission('sun', (1.0, 0.62, 0.34), 26))
    world((0.60, 0.44, 0.36), 0.60, (0.13, 0.20, 0.30))
    sun((-0.06, -1, -0.14), 1.6, (1, 0.66, 0.42), 1)
    haze(0.017, (200, 120, 16), (0, 62, 0), (1, 0.93, 0.88), 0.6)
    camera((-0.1, 0, 1.75), (0.12, 7.2, 1.35), 36)
    return dict(exposure=0.1, near=3.5)


def door():
    sand = mat('wet', (0.055, 0.060, 0.066), 0.07, color2=(0.085, 0.082, 0.08), scale=0.5, bump=0.25, bump_scale=3, bump_stretch=(0.4, 2.2, 1), coat=0.9)
    terrain(60, 80, lambda x, y: noise.noise(Vector((x * 0.25, y * 0.6, 1))) * 0.018, sand, (0, -2, 0), 140, 220, warp=1.7)
    box((900, 900, 0.01), (0, 500, -0.02), m=mat('sea', (0.02, 0.032, 0.045), 0.12, bump=0.8, bump_scale=1.0, bump_stretch=(0.3, 2, 1)))
    paint = wood('paint', (0.045, 0.085, 0.082), (0.075, 0.125, 0.118), axis='Z', rough=0.55)
    y = 6.2
    f = [box((0.1, 0.13, 2.16), (s * 0.5, 0, 0), m=paint, bev=0.012) for s in (-1, 1)] + [box((1.18, 0.15, 0.12), (0, 0, 2.12), m=paint, bev=0.014), box((0.9, 0.14, 0.035), (0, 0, 0), m=paint, bev=0.006)]
    leaf = [box((0.86, 0.045, 2.06), (0.43, 0, 0.04), m=paint, bev=0.006)]
    for z, hh in ((0.22, 0.62), (1.02, 0.86)):
        for x in (0.235, 0.625):
            for s in (-1, 1):
                leaf.append(box((0.27, 0.014, hh), (x, s * 0.024, z), m=paint, bev=0.013))
    brass = mat('brass', (0.6, 0.4, 0.13), 0.22, metal=1)
    leaf += [ball(0.028, (0.80, -0.065, 1.02), brass), cyl(0.011, 0.05, (0.80, -0.02, 1.02), (90, 0, 0), brass)]
    group(leaf, (-0.45, y - 0.02, 0), (0, 0, 24))
    group(f, (0, y, 0))
    # light from a room that is not there
    glow = add(_quad(0.88, 2.06), emission('inside', (1.0, 0.63, 0.28), 7.5), (0, y + 0.075, 1.08), (90, 0, 0))
    glow.name = 'glow'
    area((0.18, y - 0.06, 1.1), (0.45, 1.2, 0.0), 0.5, 46, (1, 0.64, 0.30), 1.9)
    world((0.46, 0.40, 0.42), 0.42, (0.045, 0.085, 0.17))
    haze(0.012, (80, 70, 12), (0, 34, 0), (0.9, 0.92, 1), 0.3)
    camera((-0.15, -0.5, 1.25), (0.08, 6.2, 1.62), 34)
    return dict(exposure=0.55, near=2.6)


def stairs():
    st = mat('stone', (0.42, 0.40, 0.37), 0.8, color2=(0.30, 0.285, 0.26), scale=3, bump=0.4, bump_scale=30)
    pl = mat('plaster', (0.50, 0.48, 0.44), 0.95, color2=(0.38, 0.36, 0.33), scale=1.2, bump=0.4, bump_scale=9)
    iron = mat('iron', (0.012, 0.012, 0.013), 0.35, metal=0.7)
    rail = wood('rail', (0.05, 0.02, 0.01), (0.12, 0.05, 0.02), axis='X', coat=0.6)
    per, rise, turns, r0, r1 = 24, 0.17, 6, 0.95, 2.3
    n = per * turns
    hand, low = [], []
    for i in range(n):
        a0, a1 = 2 * math.pi * i / per, 2 * math.pi * (i + 1.08) / per
        z = -i * rise
        vs = []
        for zz in (z, z - 0.17):
            for r, a in ((r0, a0), (r1, a0), (r1, a1), (r0, a1)):
                vs.append((r * math.cos(a), r * math.sin(a), zz))
        me = bpy.data.meshes.new('step')
        me.from_pydata(vs, [], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)])
        add(me, st)
        am = (a0 + a1) / 2
        cyl(0.011, 0.88, (0.99 * r0 * 1.03 * math.cos(am), 0.99 * r0 * 1.03 * math.sin(am), z), m=iron, seg=8)
        hand.append((r0 * 1.02 * math.cos(am), r0 * 1.02 * math.sin(am), z + 0.9))
    tube(hand, 0.03, rail)
    c = cyl(r1 + 0.02, n * rise + 4, (0, 0, -n * rise - 1), m=pl, seg=96)
    c.data.flip_normals()
    cyl(r1, 0.05, (0, 0, -n * rise - 0.4), m=st)
    # somebody left a chair and a lamp at the bottom
    zb = -n * rise - 0.35
    spot((0, 0, zb + 3.2), (0, 0, zb), 420, 70, 0.8, (1, 0.74, 0.44), 0.05)
    k = mat('chair', (0.10, 0.05, 0.025), 0.6)
    group([box((0.4, 0.4, 0.03), (0, 0, 0.45), m=k)] + [cyl(0.018, 0.45 if q < 0 else 0.95, (p, q, 0), m=k) for p in (-0.17, 0.17) for q in (-0.17, 0.17)] + [box((0.36, 0.02, 0.09), (0, 0.17, zz), m=k) for zz in (0.62, 0.8)], (0.05, 0, zb), (0, 0, 35))
    for i in range(turns):
        a = i * 2.1 + 0.8
        z = -(i + 0.55) * per * rise + 1.9
        area((1.9 * math.cos(a), 1.9 * math.sin(a), z), (0, 0, z - 1.0), 0.5, 34, (1.0, 0.90, 0.76))
    world((0.3, 0.32, 0.35), 0.05)
    camera((0.10, -0.12, 2.35), (0.02, 0.0, -9), 21)
    return dict(exposure=0.55, near=1.6)


def swing():
    grass = mat('grass', (0.045, 0.055, 0.025), 0.95, color2=(0.085, 0.08, 0.04), scale=8, bump=1.6, bump_scale=70)
    terrain(26, 30, lambda x, y: noise.fractal(Vector((x * 0.6, y * 0.6, 5)), 1, 2, 4) * 0.05 - 0.05 * math.exp(-((x - 0.1) ** 2 + (y - 5) ** 2) / 0.4), grass, (0, -1, 0), 240, 260)
    rn = random.Random(8)
    blade = mat('blade', (0.07, 0.075, 0.03), 0.9)
    for i in range(1500):
        x, y = rn.uniform(-3.2, 3.2), rn.uniform(1.3, 8)
        if (x - 0.1) ** 2 + (y - 5) ** 2 < 0.35:
            continue
        hh, b = rn.uniform(0.05, 0.16), rn.uniform(-0.05, 0.05)
        me = bpy.data.meshes.new('b')
        me.from_pydata([(-0.004, 0, -0.02), (0.004, 0, -0.02), (b, 0.01, hh)], [], [(0, 1, 2)])
        add(me, blade, (x, y, 0), (0, 0, rn.uniform(-60, 60)))
    steel = mat('steel', (0.10, 0.035, 0.022), 0.6, metal=0.3, color2=(0.05, 0.06, 0.05), scale=14)
    chain = mat('chain', (0.16, 0.15, 0.14), 0.4, metal=0.9)
    y, h = 5.0, 2.75
    for s in (-1, 1):
        for q in (-0.75, 0.75):
            tube([(s * 1.35, y + q, 0), (s * 1.22, y, h)], 0.035, steel)
    tube([(-1.3, y, h), (1.3, y, h)], 0.035, steel)
    # it is still moving
    a = D(17)
    L = 2.15
    px, dy, dz = 0.08, L * math.sin(a), L * math.cos(a)
    for s in (-0.24, 0.24):
        n = 62
        for i in range(n):
            u = (i + 0.5) / n
            o = tube([(0.007 * math.cos(t), 0, 0.019 * math.sin(t)) for t in [2 * math.pi * j / 8 for j in range(8)]], 0.0032, chain, closed=True, res=2, loc=(px + s, y - dy * u, h - dz * u), rot=(-math.degrees(a), 0, 90 * (i % 2)))
    w = wood('seat', (0.09, 0.045, 0.02), (0.2, 0.11, 0.055), axis='X')
    box((0.56, 0.2, 0.035), (px, y - dy, h - dz - 0.02), (-17, 0, 0), w, 0.008)
    bark = mat('bark', (0.02, 0.018, 0.016), 0.95)
    for i, (x, yy, hh) in enumerate(((-3.4, 13, 9), (2.9, 12, 8.5), (5.2, 16, 10), (-6, 17, 10), (0.6, 19, 10))):
        tree((x, yy, 0), hh, bark, 20 + i, r0=0.2)
    ball(1.3, (-2.2, 40, 6.4), emission('sun', (1, 0.76, 0.5), 30))
    sun((0.10, -1, -0.24), 3.4, (1.0, 0.72, 0.46), 1.2)
    world((0.50, 0.44, 0.38), 0.55, (0.24, 0.30, 0.36))
    haze(0.05, (34, 40, 12), (0, 18, 0), (1, 0.95, 0.88), 0.62)
    camera((0.35, 0.2, 1.02), (0.12, 5.0, 1.62), 34)
    return dict(exposure=-0.1, near=2.4)


SCENES = {
    'phone-hall': (phone_hall, W, H), 'phone-close': (phone_close, W, H), 'phone-lit': (phone_lit, W, H),
    'slide-birthday': (birthday, 1200, 1800), 'slide-snow': (snowman, 1200, 1800), 'slide-beach': (beach, 1200, 1800),
    'lost-counter': (lost_counter, W, H), 'lost-bell': (lost_bell, W, H), 'lost-aisle': (lost_aisle, W, H),
    'bench-fog': (bench, W, H), 'boat-dawn': (boat, W, H), 'door-shore': (door, W, H), 'stairwell': (stairs, W, H), 'swing-fog': (swing, W, H),
}

if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    p = argparse.ArgumentParser()
    p.add_argument('names', nargs='+')
    p.add_argument('--out', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../assets/backgrounds'))
    p.add_argument('--samples', type=int, default=80)
    p.add_argument('--preview', action='store_true')
    a = p.parse_args(argv)
    if a.names == ['list']:
        print('\n'.join(SCENES))
        sys.exit()
    os.makedirs(a.out, exist_ok=True)
    for name in (SCENES if a.names == ['all'] else a.names):
        fn, w, h = SCENES[name]
        reset(sum(map(ord, name)))
        o = fn()
        k = 0.28 if a.preview else 1
        out = os.path.abspath(os.path.join(a.out, name))
        shoot(out + '.jpg', int(w * k), int(h * k), 20 if a.preview else a.samples, depth_path=out + '.depth.png', **o)
        print('done', name, flush=True)
