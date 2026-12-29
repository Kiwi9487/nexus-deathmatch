"""弹孔的素材：python3 holes.py 输出目录
holes.webp  4 列变体 × 5 行材质（砖石、灰泥、金属、木头、布）。
  红 = 高低（0.5 是原来的表面，越小越深，越大越往外翻）；绿 = 原来的颜色还剩几成（0.5 是不变）；蓝 = 露出多少里面的新茬
颜色和明暗不写在图里：画的时候乘在原来的墙面上，再按当地的光照算起伏，所以弹孔总和所在的墙一样亮。"""
import sys
import numpy as np
from scipy.ndimage import gaussian_filter, zoom
from PIL import Image

rng = np.random.default_rng(23); OUT = sys.argv[1] if len(sys.argv) > 1 else '.'
S = 256; Y, X = np.mgrid[0:S, 0:S].astype(np.float32); X = (X - S / 2 + 0.5) / (S / 2); Y = (Y - S / 2 + 0.5) / (S / 2); R = np.hypot(X, Y); T = np.arctan2(Y, X)      # 半宽为 1，实际约 8 厘米

def fbm(f0, oct=5, g=0.5):
    o = np.zeros((S, S), np.float32); a = t = 1.0; t = 0
    for i in range(oct):
        f = f0 * 2 ** i
        if f > S: break
        n = np.pad(rng.random((f, f)), 2, mode='wrap'); z = zoom(n, S / f, order=3); k = int(2 * S / f); o += a * (z[k:k + S, k:k + S] - 0.5); t += a; a *= g
    return o / t * 2
def ring(n, amp):                       # 不圆的边界：半径随角度起伏，带棱角
    a = np.sort(rng.random(n)) * 2 * np.pi - np.pi; r = 1 + rng.uniform(-amp, amp, n); return np.interp(T, np.r_[a[-1] - 2 * np.pi, a, a[0] + 2 * np.pi], np.r_[r[-1], r, r[0]]).astype(np.float32)
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def cracks(n, r0, r1, w=0.010):         # 从坑边往外裂的细纹，越远越细，会拐弯
    A = np.zeros((S, S), np.float32)
    for _ in range(n):
        a = rng.random() * 6.28; L = rng.uniform(0.6, 1) * r1; x, y = np.cos(a) * r0 * 0.6, np.sin(a) * r0 * 0.6; d = a
        for t in np.linspace(0, 1, 60):
            d += rng.normal() * 0.16; d += (a - d) * 0.12; x += np.cos(d) * L / 60; y += np.sin(d) * L / 60; q = w * (1 - 0.75 * t); A = np.maximum(A, np.exp(-((X - x) ** 2 + (Y - y) ** 2) / (q * q)) * (1 - 0.6 * t))
    return A

def masonry():                          # 崩掉一块浅口的碎茬，正中一个深坑，四周裂纹和石粉
    n = fbm(5, 6, 0.6); f = fbm(22, 4, 0.65); q = R / ring(11, 0.30) + n * 0.10 + f * 0.05; r0 = rng.uniform(0.36, 0.46); bowl = 1 - sm(r0 * 0.25, r0, q); edge = 1 - sm(r0 * 0.94, r0 * 1.03, q)
    facet = np.abs(((T * rng.integers(4, 7) / 6.283 + n * 0.8) % 1) - 0.5) * 2                 # 贝壳状断口
    bore = 1 - sm(0.055, 0.125, R + f * 0.03); second = (1 - sm(r0 * 1.06, r0 * 1.32, q + fbm(7) * 0.22)) * (1 - edge); C = cracks(rng.integers(3, 6), 0.42, 0.42)
    H = 0.5 - 0.17 * bowl * edge - 0.045 * edge * (0.5 + 0.7 * facet) - 0.028 * second + f * 0.030 * np.maximum(edge, second * 0.6) - 0.25 * bore - 0.10 * C * (1 - edge)
    dust = np.exp(-(R / 0.62) ** 2) * (0.5 + 0.9 * np.clip(fbm(6) + 0.3, 0, 1)); G = 0.5 + 0.055 * dust - 0.16 * C - 0.46 * bore; G -= 0.10 * np.exp(-((R - 0.14) / 0.10) ** 2) * edge
    return H, G, np.clip(edge * 0.88 + second * 0.55 + dust * 0.07, 0, 1) * (1 - 0.93 * bore) * (1 - 0.35 * np.exp(-((R - 0.13) / 0.09) ** 2))

def plaster():                          # 灰泥一片片掉皮，边缘成台阶
    n = fbm(5, 6, 0.6); f = fbm(24, 4, 0.6); q = R / ring(9, 0.36) + n * 0.13; r0 = rng.uniform(0.44, 0.56); a = 1 - sm(r0 * 0.975, r0 * 1.015, q); b = 1 - sm(r0 * 0.56, r0 * 0.62, q + f * 0.06); bore = 1 - sm(0.06, 0.12, R + f * 0.03); C = cracks(rng.integers(4, 8), 0.5, 0.42, 0.008)
    H = 0.5 - 0.085 * a - 0.085 * b + f * (0.014 * a + 0.03 * b) - 0.24 * bore - 0.09 * C * (1 - a); dust = np.exp(-(R / 0.7) ** 2) * np.clip(fbm(6) + 0.4, 0, 1)
    return H, 0.5 + 0.04 * dust - 0.15 * C - 0.46 * bore - 0.03 * a, np.clip(a * 0.62 + b * 0.30 + dust * 0.06, 0, 1) * (1 - 0.93 * bore)

def metal():                            # 圆孔，边缘被撑开往外翻成几瓣；漆面崩掉一圈，露出亮的金属
    f = fbm(20, 4, 0.6); n = fbm(5, 5, 0.6); w = ring(9, 0.10); r0 = rng.uniform(0.165, 0.20); q = R / w; hole = 1 - sm(r0 * 0.93, r0 * 1.02, q); k = rng.integers(5, 8); pet = 0.62 + 0.38 * np.abs(np.sin(T * k / 2 + rng.random() * 6)); lip = np.exp(-((q - r0 * 1.20) / 0.052) ** 2) * pet; dent = np.exp(-(R / 0.44) ** 2)
    bare = 1 - sm(0.30, 0.335, R / ring(15, 0.24) + n * 0.10); chips = (1 - sm(0.40, 0.42, R / ring(24, 0.5) + f * 0.12)) * (1 - bare) * (f > 0.12)
    H = 0.5 - 0.085 * dent + 0.16 * lip - 0.42 * hole - 0.012 * np.maximum(bare, chips) + f * 0.006; soot = np.exp(-(R / 0.40) ** 2) * (0.7 + 0.5 * n)
    return H, np.clip(0.5 - 0.17 * soot - 0.5 * hole, 0, 1), np.clip(np.maximum(bare, chips * 0.8) * (0.80 + 0.5 * f), 0, 1) * (1 - hole)

def wood():                             # 顺着木纹（上下方向）劈开，翘起几根细刺
    f = fbm(20, 4, 0.6); g = zoom(rng.random((6, 72)), (S / 6, S / 72), order=1)[:S, :S] - 0.5; w = ring(12, 0.12); hole = 1 - sm(0.105, 0.135, np.hypot(X, Y * 0.86) / w)
    span = 0.14 + 0.32 * np.clip(zoom(rng.random((1, 52)) ** 1.7, (S, S / 52), order=1)[:S, :S], 0, 1); wide = 1 - sm(0.20, 0.27, np.abs(X) + g * 0.05); torn = wide * (1 - sm(span * 0.86, span, np.abs(Y) * (1 + 1.6 * np.abs(X)))); fib = np.sin(X * 150 + g * 9) * 0.5 + g
    H = 0.5 - 0.10 * torn * (0.6 + 0.5 * fib) - 0.36 * hole + 0.05 * np.exp(-((np.hypot(X, Y * 0.8) - 0.17) / 0.035) ** 2) * (0.5 + fib * 0.6); split = np.exp(-(X + g * 0.03) ** 2 / 0.00016) * (1 - sm(0.26, 0.52, np.abs(Y)))
    return H - 0.10 * split, np.clip(0.5 - 0.5 * hole - 0.26 * split - 0.06 * np.exp(-(R / 0.3) ** 2), 0, 1), np.clip(torn * (0.82 + 0.45 * fib), 0, 1) * (1 - hole)

def cloth():                            # 小洞，边上散开的线头
    n = fbm(6); hole = 1 - sm(0.085, 0.115, R / ring(14, 0.28)); A = np.zeros((S, S), np.float32)
    for _ in range(22):
        a = rng.random() * 6.28; d = a; x, y = np.cos(a) * 0.10, np.sin(a) * 0.10; L = rng.uniform(0.05, 0.16) * rng.choice([1, -0.6])
        for t in range(18): d += rng.normal() * 0.2; x += np.cos(d) * L / 18; y += np.sin(d) * L / 18; A = np.maximum(A, np.exp(-((X - x) ** 2 + (Y - y) ** 2) / 0.00007))
    pull = np.exp(-(R / 0.32) ** 2) * np.abs(np.sin(T * 5 + n * 2)); return 0.5 - 0.3 * hole + 0.06 * A - 0.05 * pull * (1 - hole), np.clip(0.5 - 0.5 * hole * (1 - A) - 0.09 * np.exp(-(R / 0.28) ** 2), 0, 1), A * 0.5

rows = []
for f in (masonry, plaster, metal, wood, cloth):
    row = []
    for _ in range(4):
        H, G, B = f(); k = sm(1.0, 0.80, np.maximum(np.abs(X), np.abs(Y)))      # 边上一定回到「没有变化」
        row.append(np.stack([0.5 + (gaussian_filter(H, 0.7) - 0.5) * k, 0.5 + (G - 0.5) * k, np.clip(B, 0, 1) * k], -1))
    rows.append(np.concatenate(row, 1))
A = (np.clip(np.concatenate(rows, 0), 0, 1) * 255 + 0.5).astype(np.uint8); im = Image.fromarray(A)
im.save(f'{OUT}/holes.hi.webp', quality=92, method=6, exact=True); im.resize((512, 640), Image.BOX).save(f'{OUT}/holes.lo.webp', quality=92, method=6); im.save('/tmp/holes.png')
