"""Draws the flat part of the library: textures, overlays, particles and loose objects.

Nothing here is photographed or downloaded: every pixel comes from noise and geometry, so the files can be
redistributed. Only needed to make them again or to add more:

    python3 tools/imagery/surfaces.py --out assets            all of them
    python3 tools/imagery/surfaces.py --out assets snow linen some of them

Needs numpy and opencv-python-headless.
"""
import argparse
import math
import os

import cv2
import numpy as np

W, H = 1080, 1920


def noise(rng, cell, w=W, h=H, octaves=4, gain=0.5):
    """Value noise between 0 and 1 that repeats at the edges."""
    out = np.zeros((h, w), np.float32)
    amp, total = 1.0, 0.0
    for o in range(octaves):
        cw = max(2, round(w / cell * 2 ** o))
        ch = max(2, round(h / cell * 2 ** o))
        if cw > w or ch > h:
            break
        g = np.pad(rng.random((ch, cw), np.float32), 3, mode="wrap")
        sx, sy = w / cw, h / ch
        m = np.float32([[1 / sx, 0, 3 - 0.5 + 0.5 / sx], [0, 1 / sy, 3 - 0.5 + 0.5 / sy]])
        out += amp * cv2.warpAffine(g, m, (w, h), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP)
        total += amp
        amp *= gain
    return np.clip(out / total, 0, 1)


def level(x, lo, hi):
    a, b = np.percentile(x, [1, 99])
    return np.clip((x - a) / max(1e-6, b - a), 0, 1) * (hi - lo) + lo


def tint(v, rgb):
    """Grey values to colour; rgb multiplies."""
    return np.stack([v * c for c in rgb], -1)


def soft(x, s):
    return cv2.GaussianBlur(x, (0, 0), s)


def fibres(rng, n, length, width, w=W, h=H, bend=0.8):
    """Short bent threads that also wrap around the edges."""
    big = np.zeros((h, w), np.uint8)
    for _ in range(n):
        x, y, a = rng.uniform(0, w), rng.uniform(0, h), rng.uniform(0, math.tau)
        k, pts = rng.normal(0, bend), []
        steps = 10
        for i in range(steps):
            pts.append((x, y))
            a += k / steps
            x += math.cos(a) * length / steps
            y += math.sin(a) * length / steps
        p = np.array(pts)
        for dx in (-w, 0, w):
            for dy in (-h, 0, h):
                q = p + (dx, dy)
                if q[:, 0].max() < 0 or q[:, 0].min() > w or q[:, 1].max() < 0 or q[:, 1].min() > h:
                    continue
                cv2.polylines(big, [np.int32(q * 16)], False, int(rng.uniform(70, 255)), width, cv2.LINE_AA, 4)
    return big.astype(np.float32) / 255


# ------------------------------------------------------------------ textures: middle grey changes nothing

def paper_rag(r):
    v = 0.5 + (noise(r, 6, octaves=2) - 0.5) * 0.16 + (noise(r, 260) - 0.5) * 0.16
    v += (fibres(r, 1500, 46, 1) - fibres(r, 1500, 60, 1)) * 0.09
    return tint(v, (1.05, 1.0, 0.92))


def linen(r):
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    wx = (noise(r, 90) - 0.5) * 7
    wy = (noise(r, 90) - 0.5) * 7
    a = 0.5 + 0.5 * np.sin((x + wx) * math.tau / 7.2)
    b = 0.5 + 0.5 * np.sin((y + wy) * math.tau / 7.2)
    over = 0.5 + 0.5 * np.sin((x + wx) * math.pi / 7.2) * np.sin((y + wy) * math.pi / 7.2)
    v = a * over + b * (1 - over)
    slub = cv2.resize(noise(r, 40, 270, H, 2), (W, H)) * 0.5 + cv2.resize(noise(r, 40, W, 480, 2), (W, H)) * 0.5
    return tint(0.5 + (v - 0.5) * 0.30 + (slub - 0.5) * 0.35, (1.03, 1.0, 0.95))


def plaster(r):
    base = noise(r, 420, octaves=6, gain=0.55)
    gy, gx = np.gradient(soft(base, 1.2))
    v = 0.52 + (base - 0.5) * 0.35 + (gx + gy) * 9
    crack = np.abs(noise(r, 520, octaves=5, gain=0.6) - 0.5)
    line = np.clip(1 - crack / 0.0035, 0, 1) * np.clip((noise(r, 700, octaves=2) - 0.52) * 7, 0, 1)
    v -= soft(line, 0.8) * 0.5
    flake = np.clip((noise(r, 300, octaves=5) - 0.70) * 30, 0, 1)
    return tint(v * (1 - flake * 0.28), (1.02, 1.0, 0.96))


def concrete(r):
    v = 0.5 + (noise(r, 700, octaves=7, gain=0.6) - 0.5) * 0.55 + (r.random((H, W), np.float32) - 0.5) * 0.10
    img = np.zeros((H, W), np.uint8)
    for _ in range(700):
        cv2.circle(img, (int(r.uniform(0, W * 16)), int(r.uniform(0, H * 16))), int(16 * abs(r.normal(0, 2.2)) + 8), 255, -1, cv2.LINE_AA, 4)
    return tint(v - soft(img.astype(np.float32) / 255, 0.7) * 0.22, (0.99, 1.0, 1.01))


def newsprint(r):
    v = 0.52 + (noise(r, 5, octaves=2) - 0.5) * 0.22 + (noise(r, 340) - 0.5) * 0.14 - fibres(r, 1300, 26, 1) * 0.16
    ghost = np.zeros((H, W), np.float32)  # the other side of the page, showing through
    y = 40
    while y < H - 40:
        x = 60
        while x < W - 60:
            n = int(r.uniform(12, 70))
            if r.random() > 0.12:
                cv2.rectangle(ghost, (x, y), (min(W - 60, x + n), y + 12), 1, -1)
            x += n + 12
        y += 31
    return tint(v - soft(ghost, 5) * 0.075, (1.04, 1.0, 0.90))


def blackboard(r):
    v = 0.44 + (noise(r, 500, octaves=3) - 0.5) * 0.2
    chalk = np.zeros((H, W), np.float32)
    for _ in range(46):  # what the eraser left behind
        s = np.zeros((H, W), np.float32)
        c, a = (r.uniform(0, W), r.uniform(0, H)), r.normal(0.25, 0.35)
        n, t = r.uniform(140, 420), r.uniform(26, 60)
        box = cv2.boxPoints(((c[0], c[1]), (n * 2, t * 2), math.degrees(a)))
        cv2.fillPoly(s, [np.int32(box)], float(r.uniform(0.2, 1)))
        chalk = np.maximum(chalk, soft(s, 13))
    streak = cv2.resize(noise(r, 26, W, 160, 2), (W, H), interpolation=cv2.INTER_LINEAR)
    return tint(v + chalk * (0.25 + 0.75 * streak) * noise(r, 7, octaves=2) * 0.30, (0.97, 1.02, 1.0))


# ------------------------------------------------------------------ overlays

def film_damage(r):
    v = np.zeros((H, W), np.uint8)
    for _ in range(260):
        cv2.circle(v, (int(r.uniform(0, W * 16)), int(r.uniform(0, H * 16))), int(16 * min(6, r.lognormal(0.1, 0.7))), int(r.uniform(60, 255)), -1, cv2.LINE_AA, 4)
    for _ in range(9):  # hairs caught in the gate
        a, x, y, k, pts = r.uniform(0, math.tau), r.uniform(0, W), r.uniform(0, H), r.normal(0, 1.5), []
        for _ in range(26):
            pts.append((x * 16, y * 16))
            a += k / 26 + r.normal(0, 0.09)
            x += math.cos(a) * 7
            y += math.sin(a) * 7
        cv2.polylines(v, [np.int32(pts)], False, int(r.uniform(120, 230)), int(r.integers(1, 3)), cv2.LINE_AA, 4)
    img = v.astype(np.float32) / 255
    for _ in range(5):  # scratches of the projector
        x, s = r.uniform(0, W), np.zeros((H, W), np.float32)
        y0 = r.uniform(-400, H * 0.6)
        cv2.line(s, (int(x), int(y0)), (int(x + r.normal(0, 14)), int(y0 + r.uniform(500, 1900))), 1, 1, cv2.LINE_AA)
        img = np.maximum(img, s * noise(r, 60, octaves=3) * r.uniform(0.35, 0.8))
    return tint(soft(img, 0.7), (1.0, 0.98, 0.93))


def leak(r, inner, outer, side):
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    d = (x if side < 0 else W - x) / W + (noise(r, 1100, octaves=3) - 0.5) * 0.9
    a = np.exp(-np.maximum(d, -0.2) * 4.6) * (0.35 + 0.65 * noise(r, 1500, octaves=2))
    b = np.exp(-np.maximum(d + 0.12, -0.2) * 9.5) * (0.4 + 0.6 * noise(r, 900, octaves=2))
    img = tint(np.clip(a, 0, 1), outer) + tint(np.clip(b, 0, 1), inner)
    return np.clip(soft(img, 18) + (r.random((H, W, 1), np.float32) - 0.5) / 255, 0, 1)


def light_leak_amber(r):
    return leak(r, (1.0, 0.82, 0.42), (0.95, 0.38, 0.10), 1)


def light_leak_rose(r):
    return leak(r, (1.0, 0.70, 0.62), (0.80, 0.16, 0.30), -1)


def window_light(r):
    """What the afternoon leaves on a wall: multiply."""
    img = np.zeros((H, W), np.float32)
    m = lambda x, y: (int((210 + x * 640 + y * 210) * 16), int((330 + y * 1230 + x * 170) * 16))
    for i in range(2):
        for j in range(3):
            q = [m(i * 0.5 + 0.03, j / 3 + 0.02), m(i * 0.5 + 0.47, j / 3 + 0.02), m(i * 0.5 + 0.47, j / 3 + 0.31), m(i * 0.5 + 0.03, j / 3 + 0.31)]
            cv2.fillPoly(img, [np.int32(q)], 1.0, cv2.LINE_AA, 4)
    y = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    v = soft(img, 7) * (1 - y * 0.45) + soft(img, 26) * y * 0.45
    v *= 0.86 + 0.28 * (noise(r, 500, octaves=3) - 0.5)
    return np.clip(tint(v, (1.0, 0.93, 0.78)) * 0.66 + np.array([0.34, 0.37, 0.44], np.float32), 0, 1)


def leaf_shade(r):
    """The shadow of a tree, slightly out of focus: multiply."""
    img = np.zeros((H, W), np.float32)
    for layer, (n, size, blur) in enumerate([(120, 74, 17), (190, 48, 8)]):
        s = np.zeros((H, W), np.uint8)
        for _ in range(9 + layer * 4):  # twigs, each with its leaves
            x, y, a = r.uniform(-100, W + 100), r.uniform(-200, H * 0.8), r.uniform(0.6, 2.4)
            for _ in range(n // 9):
                a += r.normal(0, 0.16)
                x2, y2 = x + math.cos(a) * 42, y + math.sin(a) * 42
                cv2.line(s, (int(x), int(y)), (int(x2), int(y2)), 255, 5, cv2.LINE_AA)
                b = a + r.choice([-1, 1]) * r.uniform(0.5, 1.2)
                c = (int(x2 + math.cos(b) * size * 0.8), int(y2 + math.sin(b) * size * 0.8))
                cv2.ellipse(s, c, (size, int(size * r.uniform(0.32, 0.5))), math.degrees(b), 0, 360, 255, -1, cv2.LINE_AA)
                x, y = x2, y2
        img = np.maximum(img, soft(s.astype(np.float32) / 255, blur) * (0.62 + 0.2 * layer))
    return np.clip(1 - img[..., None] * np.array([0.62, 0.55, 0.46], np.float32), 0, 1)


def worn_edges(r):
    """The border of a print that has been in a wallet: multiply."""
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    d = np.minimum(np.minimum(x, W - x), np.minimum(y, H - y)) + (noise(r, 240, octaves=5, gain=0.6) - 0.5) * 190
    dark = np.clip(1 - d / 170, 0, 1) ** 1.6
    stain = np.clip((noise(r, 760, octaves=5) - 0.60) * 4, 0, 1)
    rim = np.clip(1 - np.abs(stain - 0.12) / 0.06, 0, 1) * 0.35
    v = 1 - soft(np.clip(dark * 0.80 + stain * 0.16 + rim * 0.3, 0, 1), 1.2)
    return np.stack([0.42 + 0.58 * v, 0.31 + 0.69 * v, 0.20 + 0.80 * v], -1)


def wet_glass(r):
    v = np.zeros((H, W), np.float32)
    for _ in range(900):
        x, y, s = r.uniform(20, W - 20), r.uniform(20, H - 20), min(26, r.lognormal(1.5, 0.6))
        n = int(s * 1.5) + 4
        x0, y0 = int(x) - n, int(y) - n
        if x0 < 0 or y0 < 0 or x0 + 2 * n >= W or y0 + 2 * n >= H:
            continue
        yy, xx = np.mgrid[-n:n, -n:n].astype(np.float32)
        d = np.sqrt((xx / 1.0) ** 2 + (yy / r.uniform(1.0, 1.25)) ** 2) / s
        body = np.clip((1 - d) * s * 0.5, 0, 1)
        shine = body * (0.05 + 0.55 * np.clip(yy / s, 0, 1) ** 2 * np.clip(1.15 - d, 0, 1)) + np.exp(-(((xx + s * 0.35) ** 2 + (yy + s * 0.42) ** 2) / (s * 0.16) ** 2)) * body
        v[y0:y0 + 2 * n, x0:x0 + 2 * n] = np.maximum(v[y0:y0 + 2 * n, x0:x0 + 2 * n], shine)
    return tint(v, (0.92, 0.97, 1.0))


# ------------------------------------------------------------------ particles: they repeat at the edges

def spray(r, n, draw):
    img = np.zeros((H, W, 3), np.float32)
    for _ in range(n):
        s, tile, colour = draw()
        k = tile.shape[0] // 2
        x, y = int(r.uniform(0, W)), int(r.uniform(0, H))
        ys = np.arange(y - k, y - k + tile.shape[0]) % H
        xs = np.arange(x - k, x - k + tile.shape[1]) % W
        img[np.ix_(ys, xs)] = np.maximum(img[np.ix_(ys, xs)], tile[..., None] * np.array(colour, np.float32) * s)
    return np.clip(img, 0, 1)


def disc(radius, edge, squash=1.0, turn=0.0, hole=0.0):
    k = int(radius + edge * 2 + 2)
    y, x = np.mgrid[-k:k + 1, -k:k + 1].astype(np.float32)
    c, s = math.cos(turn), math.sin(turn)
    d = np.sqrt((x * c + y * s) ** 2 + ((-x * s + y * c) / squash) ** 2)
    v = 1 / (1 + np.exp(np.clip((d - radius) / max(0.35, edge) * 3, -40, 40)))
    return v * (1 - hole * np.clip(1 - d / max(1, radius), 0, 1))


def dust_motes(r):
    return spray(r, 420, lambda: (r.uniform(0.12, 0.8) ** 1.5, disc(abs(r.normal(0, 2.3)) + 0.7, r.uniform(0.5, 4)), (1.0, 0.93, 0.80)))


def snow(r):
    def flake():
        near = r.random() ** 5
        return r.uniform(0.35, 0.95) * (1 - near * 0.5), disc(1.6 + near * 17, 0.8 + near * 8, r.uniform(0.8, 1), r.uniform(0, 3)), (0.95, 0.98, 1.0)
    return spray(r, 520, flake)


def embers(r):
    def spark():
        s = r.random()
        return r.uniform(0.4, 1.0), disc(0.9 + s ** 4 * 5, 0.7 + s ** 4 * 5, r.uniform(0.5, 1), r.uniform(0, 3)), (1.0, r.uniform(0.35, 0.7), r.uniform(0.05, 0.25))
    return spray(r, 260, spark)


def ash(r):
    def scrap():
        k = r.random() ** 3
        return r.uniform(0.18, 0.5), disc(1.4 + k * 10, 0.7 + k * 1.5, r.uniform(0.25, 0.7), r.uniform(0, 3)), (0.86, 0.84, 0.82)
    return spray(r, 330, scrap)


def bokeh(r):
    def lamp():
        s = r.uniform(26, 120)
        c = [(1.0, 0.72, 0.38), (1.0, 0.55, 0.30), (0.70, 0.82, 1.0), (1.0, 0.86, 0.66)][int(r.integers(0, 4))]
        return r.uniform(0.10, 0.42), disc(s, 3.5, 1, 0, r.uniform(0.2, 0.5)), c
    return spray(r, 34, lamp)


# ------------------------------------------------------------------ loose objects, with transparency

def cut(rgb, alpha):
    return np.dstack([np.clip(rgb, 0, 1), np.clip(alpha, 0, 1)])


def polar(n, r=None):
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)
    x, y = (x - n / 2) / (n / 2), (y - n / 2) / (n / 2)
    return np.sqrt(x * x + y * y), np.arctan2(y, x), x, y


def coffee_ring(r):
    n = 760
    d, a, _, _ = polar(n)
    w = (noise(r, 200, n, n, 4) - 0.5) * 0.05
    q = d + w * 0.6
    ring = np.exp(-(((q - 0.80) / 0.012) ** 2)) * 0.95 + np.exp(-(((q - 0.765) / 0.035) ** 2)) * 0.45
    ring *= 0.45 + 0.75 * noise(r, 330, n, n, 3)
    ring *= 1 - 0.8 * np.clip(np.cos(a - 0.7) - 0.86, 0, 1) / 0.14
    inside = (q < 0.77) * 0.055 * noise(r, 160, n, n, 4)
    drop = np.zeros((n, n), np.float32)
    for x, y, s in ((652, 662, 15), (690, 630, 6), (612, 704, 5)):
        cv2.circle(drop, (x, y), s, 1, -1, cv2.LINE_AA)
    edge = np.clip(soft(drop, 1) - soft(drop, 5) * 0.65, 0, 1)
    return cut(tint(np.ones((n, n), np.float32), (0.36, 0.20, 0.09)), ring + inside + edge * 1.1)


def ink_blots(r):
    n = 700
    base = np.zeros((n, n), np.float32)
    cv2.circle(base, (330, 340), 108, 1, -1, cv2.LINE_AA)
    for _ in range(16):
        a, l, s = r.uniform(0, math.tau), r.uniform(110, 270), r.uniform(4, 22)
        tip = (330 + math.cos(a) * l, 340 + math.sin(a) * l)
        cv2.line(base, (330, 340), (int(tip[0]), int(tip[1])), 1, max(2, int(s * 0.35)), cv2.LINE_AA)
        cv2.circle(base, (int(tip[0]), int(tip[1])), int(s), 1, -1, cv2.LINE_AA)
    for _ in range(38):
        a, l = r.uniform(0, math.tau), r.uniform(150, 335)
        cv2.circle(base, (int(330 + math.cos(a) * l), int(340 + math.sin(a) * l)), int(1 + abs(r.normal(0, 4))), 1, -1, cv2.LINE_AA)
    v = np.clip((soft(base, 7) + (noise(r, 40, n, n, 3) - 0.5) * 0.12 - 0.40) * 14, 0, 1)
    pool = 0.82 + 0.18 * np.clip(v - soft(v, 9), 0, 1) * 4 - 0.2 * noise(r, 150, n, n, 3) * soft(v, 16)
    return cut(tint(np.ones((n, n), np.float32), (0.055, 0.065, 0.115)), v * pool)


def postmark(r):
    w, h = 1100, 520
    img = np.zeros((h * 2, w * 2), np.uint8)
    c = (520, 520)
    for rad, t in ((430, 12), (270, 7)):
        cv2.circle(img, c, rad, 255, t, cv2.LINE_AA)
    for k in range(24):  # rays instead of letters: it belongs to no post office
        a = k * math.tau / 24
        cv2.line(img, (int(c[0] + math.cos(a) * 310), int(c[1] + math.sin(a) * 310)), (int(c[0] + math.cos(a) * 392), int(c[1] + math.sin(a) * 392)), 255, 13 if k % 6 == 0 else 6, cv2.LINE_AA)
    star = [(c[0] + math.cos(-math.pi / 2 + k * math.pi / 5) * (150 if k % 2 == 0 else 62), c[1] + math.sin(-math.pi / 2 + k * math.pi / 5) * (150 if k % 2 == 0 else 62)) for k in range(10)]
    cv2.polylines(img, [np.int32(star)], True, 255, 11, cv2.LINE_AA)
    for k in range(6):
        x = np.linspace(985, 2170, 120)
        y = 250 + k * 108 + 30 * np.sin((x - 985) / 1185 * math.tau * 2.5)
        cv2.polylines(img, [np.int32(np.stack([x, y], 1))], False, 255, 13, cv2.LINE_AA)
    v = cv2.resize(img, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    worn = np.clip(0.25 + 1.5 * noise(r, 14, w, h, 3) * (0.35 + noise(r, 300, w, h, 2)), 0, 1)
    return cut(tint(np.ones((h, w), np.float32), (0.10, 0.09, 0.14)), soft(v, 0.8) * worn)


def adhesive_tape(r):
    w, h = 900, 260
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    left = 22 + 9 * (np.abs((y / 17) % 2 - 1) * 2 - 1) + (noise(r, 60, w, h, 2) - 0.5) * 8
    right = w - 22 - 9 * (np.abs((y / 17 + 0.6) % 2 - 1) * 2 - 1) + (noise(r, 60, w, h, 2) - 0.5) * 8
    a = np.clip(x - left, 0, 1) * np.clip(right - x, 0, 1) * np.clip(y - 14, 0, 1) * np.clip(h - 14 - y, 0, 1)
    wrinkles = np.abs(noise(r, 340, w, h, 4) - 0.5)
    v = 0.86 + 0.10 * noise(r, 220, w, h, 4) + np.clip(1 - wrinkles / 0.012, 0, 1) * 0.10
    return cut(tint(v, (0.96, 0.88, 0.66)), a * (0.55 + 0.16 * noise(r, 120, w, h, 3) + 0.12 * np.clip(1 - np.minimum(y - 14, h - 14 - y) / 10, 0, 1)))


def pressed_fern(r):
    """Barnsley's fern, dried between two pages."""
    w, h, n = 620, 1240, 900000
    x = np.zeros(6000)
    y = np.zeros(6000)
    acc = np.zeros((h, w), np.float32)
    maps = np.array([[0, 0, 0, .16, 0, 0], [.85, .045, -.045, .85, 0, 1.6], [.2, -.26, .23, .22, 0, 1.6], [-.15, .28, .26, .24, 0, .44]])
    for i in range(n // 6000 + 20):
        k = np.searchsorted([0.01, 0.86, 0.93], r.random(6000))
        m = maps[k]
        x, y = m[:, 0] * x + m[:, 1] * y + m[:, 4], m[:, 2] * x + m[:, 3] * y + m[:, 5]
        if i > 20:
            px = np.clip((w * 0.47 + x * w / 6.4), 0, w - 1).astype(int)
            py = np.clip((h - 22 - y * (h - 60) / 10), 0, h - 1).astype(int)
            np.add.at(acc, (py, px), 1)
    v = np.clip(soft(acc, 1.1) * 1.6, 0, 1)
    tone = 0.55 + 0.5 * noise(r, 140, w, h, 4)
    rgb = np.stack([0.36 * tone, 0.33 * tone, 0.15 * tone], -1)
    return cut(rgb, np.clip((v - 0.12) * 2.2, 0, 1) * 0.95)


def thumbprint(r):
    w, h = 520, 720
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = (x - w / 2) / (w / 2), (y - h * 0.52) / (h / 2)
    bend = (noise(r, 420, w, h, 2) - 0.5) * 0.34
    core = np.sqrt((u * 1.18 + 0.05) ** 2 + ((v + 0.10) * (0.78 + 0.3 * (v < -0.1))) ** 2)
    phase = (core + bend) * 62 + np.clip(v - 0.25, 0, 1) * np.abs(u) * 26
    ridge = 0.5 + 0.5 * np.sin(phase)
    pores = noise(r, 9, w, h, 2)
    a = np.clip((ridge - 0.42 + (pores - 0.5) * 0.8) * 4, 0, 1)
    shape = np.clip((1 - np.sqrt((u / 0.90) ** 2 + (v / 0.94) ** 2)) * 6, 0, 1)
    press = np.clip(0.2 + 1.1 * noise(r, 260, w, h, 3), 0, 1)
    return cut(tint(np.ones((h, w), np.float32), (0.09, 0.08, 0.10)), a * shape * press * 0.92)


ALL = {
    "textures": {"paper-rag": paper_rag, "linen": linen, "plaster": plaster, "concrete": concrete, "newsprint": newsprint, "blackboard": blackboard},
    "overlays": {"film-damage": film_damage, "light-leak-amber": light_leak_amber, "light-leak-rose": light_leak_rose, "window-light": window_light, "leaf-shade": leaf_shade, "worn-edges": worn_edges, "wet-glass": wet_glass},
    "particles": {"dust-motes": dust_motes, "snow": snow, "embers": embers, "ash": ash, "bokeh": bokeh},
    "elements": {"coffee-ring": coffee_ring, "ink-blots": ink_blots, "postmark": postmark, "adhesive-tape": adhesive_tape, "pressed-fern": pressed_fern, "thumbprint": thumbprint},
}

if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("names", nargs="*")
    ap.add_argument("--out", default="assets")
    o = ap.parse_args()
    known = {n for group in ALL.values() for n in group}
    if set(o.names) - known:
        raise SystemExit(f"unknown: {', '.join(set(o.names) - known)}. Known: {', '.join(sorted(known))}")
    for folder, group in ALL.items():
        os.makedirs(os.path.join(o.out, folder), exist_ok=True)
        for i, (name, make) in enumerate(group.items()):
            if o.names and name not in o.names:
                continue
            img = make(np.random.default_rng(1000 + i * 17 + len(folder)))
            px = np.clip(img * 255 + 0.5, 0, 255).astype(np.uint8)
            alpha = px.shape[2] == 4
            px = cv2.cvtColor(px, cv2.COLOR_RGBA2BGRA if alpha else cv2.COLOR_RGB2BGR)
            # particles are compared with black: PNG keeps it clean
            ext = "png" if alpha or folder == "particles" else "jpg"
            cv2.imwrite(os.path.join(o.out, folder, f"{name}.{ext}"), px, [] if ext == "png" else [cv2.IMWRITE_JPEG_QUALITY, 88])
            print(f"{folder}/{name}.{ext}", flush=True)
