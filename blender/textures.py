"""Tileable surface detail, computed from periodic noise so nothing has a seam.

Each surface gets four grey maps in one atlas row: normal x, normal y, roughness, tint.
  python blender/textures.py  ->  src/assets/surfaces.webp
"""
import os
import numpy as np
import bpy

N = 512
SURFACES = ['brick', 'wood', 'asphalt', 'concrete', 'plaster', 'fabric', 'metal', 'grass', 'gravel']
rs = np.random.RandomState(5)
Y, X = np.mgrid[0:N, 0:N] / N
fx = np.fft.fftfreq(N) * N
FX, FY = np.meshgrid(fx, fx)


def noise(lo, hi, beta=1.0, ax=1.0, ay=1.0):
    """Band-limited noise, zero mean, unit spread. ax/ay stretch it."""
    f = np.hypot(FX * ax, FY * ay); f[0, 0] = 1e9
    amp = np.where((f >= lo) & (f <= hi), f ** -beta, 0)
    v = np.fft.ifft2(np.fft.fft2(rs.randn(N, N)) * amp).real
    return (v - v.mean()) / (v.std() + 1e-9)


def cells(n, jitter=.9):
    """Distance to nearest and second nearest point, plus a random value per cell, on an n x n wrapped grid."""
    px, py, pv = rs.rand(n, n) * jitter, rs.rand(n, n) * jitter, rs.rand(n, n)
    gx, gy = X * n, Y * n
    ix, iy = gx.astype(int), gy.astype(int)
    d1 = np.full((N, N), 9.); d2 = d1.copy(); val = np.zeros((N, N))
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            cx, cy = ix + a, iy + b
            qx, qy = cx + px[cy % n, cx % n], cy + py[cy % n, cx % n]
            d = np.hypot(gx - qx, gy - qy)
            near = d < d1
            d2 = np.where(near, d1, np.minimum(d2, d)); val = np.where(near, pv[cy % n, cx % n], val); d1 = np.minimum(d1, d)
    return d1, d2, val


step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def cracks(n, width):
    """Thin wandering lines, present only in patches."""
    d1, d2, _ = cells(n)
    return (1 - step(0, width, d2 - d1 + noise(8, 60) * width * .35)) * step(.2, 1.1, noise(1, 4))


def brick():
    rows, cols = 24, 8
    wob = noise(4, 40) * .012
    gy = Y * rows + wob * 3; r = np.floor(gy).astype(int)
    gx = X * cols + (r % 2) * .5 + wob; c = np.floor(gx).astype(int)
    u, v = gx - c, gy - r
    edge = np.minimum(np.minimum(u, 1 - u) * 23, np.minimum(v, 1 - v) * 7.7)  # in cm
    face = step(.35, 1.0, edge + noise(20, 120) * .1)
    val = rs.rand(rows, cols)[r % rows, c % cols]
    h = face * (1 + val * .35) + noise(12, 200, .9) * .07 * face + noise(60, 250, .3) * .05
    # mortar is stored darkest; the shader swaps it for its own pale colour
    tint = face * (.84 + val * .30 + noise(2, 30) * .03 - (val > .9) * .14) + (1 - face) * .30
    return h * 2.2, .86 + (1 - face) * .1 + noise(10, 100) * .03, tint


def wood():
    grain = noise(3, 220, .75, ax=22, ay=1)          # long along x
    rings = np.sin((Y * 9 + noise(1, 5, 1.5, ax=3) * .16) * 2 * np.pi * 1.0 + grain * .8)
    pores = step(1.3, 2.2, noise(30, 250, .1, ax=16, ay=1))
    h = grain * .16 + rings * .10 - pores * .5
    return h, .58 + pores * .22 + grain * .035, .93 + rings * .055 + grain * .045 - pores * .13


def asphalt():
    d1, _, v = cells(74); e1, _, w = cells(34)
    stones = np.maximum(1 - d1 * 1.45, 0) * (.5 + v * .8) + np.maximum(1 - e1 * 1.9, 0) * (w > .6)
    cr = cracks(5, .035)
    h = stones * .85 + noise(2, 14) * .12 - cr * 2.2
    return h, .90 - stones * .10 + cr * .08, .90 + (v - .5) * .22 + noise(1, 8) * .045 - cr * .34


def concrete():
    fine = noise(30, 250, .4); cloud = noise(1, 9, 1.2)
    d1, _, v = cells(26); pits = step(.75, .95, 1 - d1 * 2.6) * (v > .72)
    cr = cracks(3, .016)
    h = fine * .09 + cloud * .06 - pits * .9 - cr * 1.6
    stain = step(.7, 2.0, noise(1, 7, 1.1))
    return h, .84 + fine * .03 - stain * .06, .96 + cloud * .035 + fine * .025 - pits * .16 - cr * .32 - stain * .09


def plaster():
    big = noise(3, 26, 1.1); trowel = noise(6, 120, .9, ax=.5, ay=1)
    return big * .22 + trowel * .14, .88 + trowel * .025, .97 + big * .018 + noise(1, 4) * .018


def fabric():
    n = 64
    u, v = X * n, Y * n
    over = ((np.floor(u) + np.floor(v)) % 2) == 0
    a, b = np.abs(np.sin(u * np.pi)), np.abs(np.sin(v * np.pi))
    h = np.where(over, a * (.6 + .4 * b), b * (.6 + .4 * a)) + noise(40, 250, .3) * .12
    return h * .8, .93 + noise(20, 90) * .02, .88 + h * .13 + noise(2, 12) * .025


def metal():
    dents = noise(2, 9, 1.4); scr = step(2.1, 3.0, noise(20, 250, .1, ax=.05, ay=1)) + step(2.4, 3.2, noise(20, 250, .1, ax=1, ay=.06))
    chips = step(1.9, 2.5, noise(8, 80, .8))
    return dents * .35 - scr * .25 - chips * .5, .36 + noise(3, 40) * .05 + scr * .25 + chips * .35, 1 - chips * .28 - scr * .05 + dents * .012


def grass():
    a = noise(12, 200, .7, ax=1, ay=.35); b = noise(12, 200, .7, ax=.4, ay=1); c = noise(1, 9, 1.0)
    h = np.maximum(a, b)
    return h * .55, .93 - h * .02, .90 + h * .075 + c * .05


def gravel():
    d1, _, v = cells(48)
    h = np.maximum(1 - d1 * 1.3, 0)
    return h * 1.6, .95 - h * .05, .78 + v * .3 + noise(1, 6) * .04


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    atlas = np.zeros((N * len(SURFACES), N * 4))
    for i, s in enumerate(SURFACES):
        h, rough, tint = globals()[s]()
        nx = (np.roll(h, 1, 1) - np.roll(h, -1, 1)) * .5; ny = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * .5
        k = 1 / np.sqrt(1 + nx * nx + ny * ny)
        # tint is stored halved so a surface can also brighten
        atlas[i * N:(i + 1) * N] = np.hstack([nx * k * .5 + .5, ny * k * .5 + .5, rough, tint * .5])
    px = np.ones((atlas.shape[0], atlas.shape[1], 4), np.float32)
    px[..., :3] = np.clip(atlas, 0, 1)[::-1, :, None]
    img = bpy.data.images.new('surfaces', atlas.shape[1], atlas.shape[0], alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(px.ravel()); img.update()
    s = bpy.context.scene.render.image_settings
    img.filepath_raw = os.path.join(here, '..', 'src', 'assets', 'surfaces.webp'); img.file_format = 'WEBP'
    img.save(quality=86)
    print('surfaces.webp', os.path.getsize(img.filepath_raw) // 1024, 'kB')


if __name__ == '__main__':
    main()
