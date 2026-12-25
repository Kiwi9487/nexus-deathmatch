"""厚漆钢构件的贴图（吊机、龙门架）：painttex.py <输出目录>。整面匀净的漆，只在磕碰处露底漆和锈，锈水往下淌一小段。四方连续。"""
import sys
import numpy as np
from PIL import Image

N = 1024; rng = np.random.default_rng(11)
fy, fx = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.rfftfreq(N) * N, indexing='ij'); fr = np.hypot(fx, fy) + 1e-6


def noise(lo, hi, p=1.0, sx=1, sy=1):
    """带通的周期噪声，均值 0、方差 1"""
    f = np.hypot(fx * sx, fy * sy) + 1e-6; X = np.fft.rfft2(rng.standard_normal((N, N))) * f ** -p * np.exp(-(f / hi) ** 2) * (1 - np.exp(-(f / lo) ** 2)); x = np.fft.irfft2(X, (N, N)); return (x - x.mean()) / x.std()


def smooth(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def painted(c, name, out, wear=1.0):
    big, mid, fine, grain = noise(1, 5, 1), noise(5, 26, 1.0), noise(40, 260, 0.6), noise(200, 500, 0)
    field = fine * 0.55 + mid * 0.85 + big * 0.45; chip = smooth(field, 2.35 - 0.25 * wear, 2.5 - 0.25 * wear); rim = smooth(field, 2.0 - 0.25 * wear, 2.4 - 0.25 * wear)
    run = np.zeros((N, N)); s = chip * smooth(mid, 1.2, 2.2); acc = np.zeros(N)
    for _ in range(2):                                                     # 走两遍，让上下接得上
        for y in range(N): acc = np.maximum(acc * 0.988, s[y]); run[y] = acc
    run = run * np.clip(0.55 + 0.4 * noise(6, 200, 0.5, 1, 9), 0, 1)
    base = np.array(c)[None, None] * (1 + 0.05 * big + 0.035 * mid + 0.02 * fine + 0.012 * grain)[..., None]
    fade = smooth(big, 0.2, 2.2)[..., None]; base = base * (1 - 0.1 * fade) + 0.1 * fade * base.mean(2, keepdims=True) * 1.25          # 褪色
    dirt = smooth(noise(3, 60, 0.9, 1, 5), 0.3, 2.4)[..., None]; base *= 1 - 0.2 * dirt * np.array([0.9, 1, 1.1])                       # 雨水带下来的灰
    base = base * (1 - 0.45 * run[..., None]) + 0.45 * run[..., None] * np.array([0.27, 0.13, 0.06])
    rust = np.array([0.21, 0.115, 0.07]) * (1 + 0.28 * fine + 0.18 * grain)[..., None]; col = base * (1 - rim[..., None] * 0.35) * (1 - chip[..., None]) + rust * chip[..., None]
    Image.fromarray((np.clip(col, 0, 1) * 255).astype('uint8')).save(f'{out}/tex_{name}.png')
    rough = 0.42 + 0.05 * mid + 0.14 * dirt[..., 0] + 0.03 * grain + 0.4 * chip + 0.2 * run; Image.fromarray((np.clip(np.stack([np.ones((N, N)) - 0.25 * chip, rough, chip * 0], 2), 0, 1) * 255).astype('uint8')).save(f'{out}/{name}_arm.png')
    h = -chip * 1.1 + 0.035 * fine + 0.02 * grain + chip * fine * 0.12; dx, dy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)), (np.roll(h, -1, 0) - np.roll(h, 1, 0)); n = np.stack([-dx * 1.1, dy * 1.1, np.ones_like(h)], 2); n /= np.linalg.norm(n, axis=2, keepdims=True); Image.fromarray(((n * 0.5 + 0.5) * 255).astype('uint8')).save(f'{out}/{name}_nor.png')


if __name__ == '__main__': painted((0.66, 0.44, 0.10), 'crane', sys.argv[1])
