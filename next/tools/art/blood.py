"""血的素材：python3 blood.py 输出目录
spatter.webp  血迹图集 4×4 格。红 = 厚度，绿 = 什么时候流到这里（0 一落地就有，1 最后才到）。图的上方是「上」或飞溅的前方。
  0-3 墙面，中间密、四周散，重的地方往下流；4-7 顺着弹道拉长，落在地上或斜着打在墙上；8-11 零星血滴（8、9 圆，10、11 斜着落的）；12-15 血泊
spray.webp    喷血的连续画面，上半是侧面（往右喷），下半是正对着看，各 8×4 格。红 = 厚度，绿 = 表面离镜头多近，用来算反光
两张都是自己算出来的：上千滴血按弹道和大小分布落在平面上；喷血是一束束液流越拉越细、断成血珠，再加细雾。"""
import sys, os
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates, zoom
from PIL import Image

rng = np.random.default_rng(11)
OUT = sys.argv[1] if len(sys.argv) > 1 else '.'
C, SS = 512, 2; N = C * SS

def fbm(n, f0, oct=5, gain=0.5):
    o = np.zeros((n, n), np.float32); a = 1.0; t = 0.0
    for i in range(oct):
        f = f0 * 2 ** i
        if f > n: break
        g = rng.random((f, f), dtype=np.float32); g = np.pad(g, 2, mode='wrap')
        z = zoom(g, n / f, order=3)[int(2 * n / f):int(2 * n / f) + n, int(2 * n / f):int(2 * n / f) + n]
        o += a * (z - 0.5); t += a; a *= gain
    return o / t * 2                     # 大约 -1 到 1

def stamp(R, x, y, r, e=1.0, ang=0.0, tail=1.0, h=1.0, wob=0.10, add=False):
    """一滴血：e 拉长几倍，tail 前端再拖出多长；边缘略不圆"""
    L = r * e * max(1.0, tail) + 3; x0, x1, y0, y1 = int(max(0, x - L)), int(min(N, x + L + 1)), int(max(0, y - L)), int(min(N, y + L + 1))
    if x1 <= x0 or y1 <= y0: return
    Y, X = np.mgrid[y0:y1, x0:x1].astype(np.float32); X -= x; Y -= y; c, s = np.cos(ang), np.sin(ang); u, v = X * c + Y * s, -X * s + Y * c
    au = np.where(u > 0, r * e * tail, r * e); k = np.clip(u / au, 0, 1); v = v / (1 - 0.62 * k * (tail > 1.05))
    t = np.arctan2(v, u); p = rng.random(3) * 6.28; q = np.hypot(u / au, v / r) * (1 + wob * (np.sin(3 * t + p[0]) * 0.5 + np.sin(5 * t + p[1]) * 0.35 + np.sin(9 * t + p[2]) * 0.25))
    H = h * np.sqrt(np.clip(1 - q * q, 0, 1)); W = R[y0:y1, x0:x1]
    if add: W += H
    else: np.maximum(W, H, out=W)

def sizes(n, lo, hi, p):                 # 小滴远多于大滴
    u = rng.random(n); return (lo ** (1 - p) + u * (hi ** (1 - p) - lo ** (1 - p))) ** (1 / (1 - p))
thick = lambda r: np.clip(0.20 + (r / 26) ** 0.75 * 0.62, 0, 0.9)

def warp(A, amp, f=24):                  # 粗糙的表面让边缘不规则
    Y, X = np.mgrid[0:N, 0:N].astype(np.float32); a, b = fbm(N, f, 4, 0.6), fbm(N, f, 4, 0.6)
    return [map_coordinates(a_, [Y + a * amp, X + b * amp], order=1) for a_ in A]

def wet(R, cx, cy, spread, n, stretch=1.0, fwd=None):
    """中间那片：许多大小不一的血滴叠在一起连成片，边上伸出尖刺，不是一整块圆"""
    A = np.zeros_like(R)
    for r in sizes(n, 7, 34, 1.9):
        d = abs(rng.normal()) * spread; a = rng.random() * 6.28; dx, dy = np.cos(a) * d, np.sin(a) * d
        if fwd is not None: dy = dy * stretch - abs(rng.normal()) * spread * 0.9 * (stretch - 1); a = -np.pi / 2 + rng.normal() * 0.35
        stamp(A, cx + dx, cy + dy, r, 1 + rng.random() * 0.5 * stretch, a, 1 + rng.random() * 1.4, 0.34, 0.16, add=True)
    for _ in range(int(n * 0.55)):       # 尖刺：细长、越往外越细，末端常带一滴
        a = rng.random() * 6.28 if fwd is None else -np.pi / 2 + rng.normal() * 0.55; L = spread * rng.uniform(0.9, 2.3) * (stretch if fwd else 1); w = rng.uniform(2.2, 6.5); s0 = spread * 0.5
        for t in np.linspace(0, 1, int(L / 3) + 2): stamp(A, cx + np.cos(a) * (s0 + L * t), cy + np.sin(a) * (s0 + L * t), w * (1 - 0.72 * t) + 0.7, 1.5, a, 1, 0.3, 0.2)
        stamp(A, cx + np.cos(a) * (s0 + L * 1.06), cy + np.sin(a) * (s0 + L * 1.06), w * rng.uniform(0.6, 1.1) + 1, 1.7, a, 1.4, 0.5)
    np.maximum(R, 0.92 * (1 - np.exp(-gaussian_filter(A, 1.6) * 1.35)), out=R)

def wall(heavy):
    R, G = np.zeros((N, N), np.float32), np.zeros((N, N), np.float32); cx, cy = N * 0.5 + rng.normal() * 20, N * 0.36
    n = 2600 if heavy else 1700; sc = N * (0.150 if heavy else 0.125)
    a = rng.random(n) * 6.28; d = np.abs(rng.standard_t(2.6, n)) * sc; r = sizes(n, 1.1, 17 if heavy else 13, 2.35) * np.clip(1.25 - d / (N * 0.55), 0.45, 1.2)
    lobes = 1 + 0.45 * np.sin(a * 2 + rng.random() * 6) + 0.3 * np.sin(a * 5 + rng.random() * 6); d *= np.clip(lobes, 0.35, 1.8)
    for x, y, q, k, t in zip(cx + np.cos(a) * d, cy + np.sin(a) * d * 0.92, r, a, d):
        e = 1 + min(1.7, (t / (N * 0.30)) ** 1.5) * rng.uniform(0.4, 1.1); stamp(R, x, y, q, e, k + rng.normal() * 0.12, 1 + (e - 1) * rng.random() * 1.6, thick(q))
    wet(R, cx, cy, N * (0.040 if heavy else 0.028), 30 if heavy else 16)
    m = fbm(N, 64, 3); Y, X = np.mgrid[0:N, 0:N]; f = np.exp(-((X - cx) ** 2 + (Y - cy) ** 2) / (2 * (N * 0.10) ** 2)); np.maximum(R, np.clip(f * 1.2 + m * 0.75 - 0.80, 0, 0.16), out=R)      # 细雾糊在墙上的一层薄血
    R, = warp([R], 5)
    # 往下流：从积得厚的地方开始，细而曲折，快慢长短不一，末端聚成一滴
    B = gaussian_filter(R, 9); starts = []
    for _ in range(4000):
        x, y = int(rng.normal(cx, N * 0.12)), int(rng.normal(cy, N * 0.09))
        if 20 < x < N - 20 and 20 < y < N * 0.6 and B[y, x] > (0.30 if heavy else 0.26) and R[y, x] > 0.42 and all(abs(x - q[0]) > 17 for q in starts): starts.append((x, y, B[y, x]))
        if len(starts) >= (13 if heavy else 8): break
    for x, y, b in starts:
        L = min(N * 0.97 - y - 24, N * rng.lognormal(-2.0, 0.75) * (0.7 + b)); w0 = rng.uniform(3.2, 6.6) * (0.75 + 0.6 * b); k = 0.0; px = float(x); T = max(0.25, min(1, L / (N * 0.42))) * rng.uniform(0.75, 1.0); n = int(L)
        ph = rng.random(4) * 6.28
        for j in range(n):
            t = j / n; k = k * 0.95 + rng.normal() * 0.045; px += np.clip(k, -0.30, 0.30); w = w0 * (1.15 - 0.45 * t + 0.14 * np.sin(j * 0.05 + ph[0]) + 0.10 * np.sin(j * 0.13 + ph[1]))
            if t > 0.93: w += w0 * 0.75 * np.sin((t - 0.93) / 0.07 * np.pi * 0.75)
            yy, xx = y + j, np.arange(int(px - w * 2.6), int(px + w * 2.6) + 1); xx = xx[(xx > 0) & (xx < N)]
            if yy >= N: break
            q = np.abs(xx - px) / w; h = np.where(q < 1, (0.30 + 0.12 * b + (0.42 if t > 0.90 else 0.0) * min(1, (t - 0.90) / 0.05 + 0.01)) * np.sqrt(np.clip(1 - q * q, 0, 1)), 0)
            new = R[yy, xx] < 0.06; G[yy, xx] = np.where(new, 0.06 + 0.94 * T * t ** 1.25, G[yy, xx]); R[yy, xx] = np.maximum(R[yy, xx], h)
    return R, G

def cast(long):
    """弹道斜着扫过的一片：近端密，远端拉成细长的滴，尖头都朝前"""
    R = np.zeros((N, N), np.float32); cx, y0 = N * 0.5, N * 0.86; n = 1900
    t = rng.beta(1.35, 2.3, n); a = rng.normal(0, 0.20 if long else 0.30, n) * (0.55 + t); d = t * N * 0.80; r = sizes(n, 1.1, 15, 2.25) * (1.15 - 0.6 * t)
    for u, k, q, s in zip(d, a, r, t):
        x, y = cx + np.sin(k) * u + rng.normal() * 15 * (1 - s), y0 - np.cos(k) * u; e = 1 + (1.6 if long else 0.9) * (0.25 + s) * rng.uniform(0.5, 1.3); stamp(R, x, y, q, e, -np.pi / 2 + k + rng.normal() * 0.06, 1 + rng.random() * 1.8 * s, thick(q))
    wet(R, cx, y0 - N * 0.13, N * 0.034, 24, 1.9 if long else 1.45, True)
    for _ in range(4):                   # 甩出去的几串
        a = rng.normal() * 0.30; x = cx; y = y0 - N * 0.12; g = rng.uniform(0.55, 0.95)
        for s in np.sort(rng.random(16)): stamp(R, x + np.sin(a) * s * g * N * 0.72 + rng.normal() * 4, y - np.cos(a) * s * g * N * 0.72, rng.uniform(2, 9) * (1.1 - 0.6 * s), rng.uniform(1.6, 3.2), -np.pi / 2 + a, rng.uniform(1.2, 2.4), 0.5)
    R, = warp([R], 5); return R, np.zeros_like(R)

def drops(slanted, many):
    R = np.zeros((N, N), np.float32); m = rng.integers(9, 14) if many else 1
    for i in range(m):
        x, y = (N * rng.uniform(0.14, 0.86), N * rng.uniform(0.18, 0.84)) if many else (N * 0.5, N * (0.60 if slanted else 0.5)); r = sizes(1, 11, 62, 1.7)[0] if many else N * (0.125 if slanted else 0.21)
        e = rng.uniform(1.3, 2.0) if slanted else rng.uniform(1.0, 1.15); a = -np.pi / 2 + rng.normal() * (0.10 if slanted else 3); stamp(R, x, y, r, e, a, rng.uniform(1.2, 1.7) if slanted else 1, 0.74, 0.10 if slanted else 0.075)
        if slanted:                      # 斜着落的：尖头前面再甩出一小串
            q = r * e * 1.5
            for j in range(rng.integers(1, 5)): q += r * rng.uniform(0.25, 0.9); s = r * rng.uniform(0.07, 0.24); b = a + rng.normal() * 0.07; stamp(R, x + np.cos(b) * q, y + np.sin(b) * q, s, rng.uniform(1.4, 3.2), b, 1.5, 0.45)
        for _ in range(int(rng.integers(12, 26) * (0.5 if many else 1.6))):      # 边上一圈细齿，和溅开的小点
            b = a + rng.normal() * 0.75 if slanted else rng.random() * 6.28; c = b - a; f = r * (np.hypot(np.cos(c) * e, np.sin(c)) if slanted else 1.0); s = r * rng.uniform(0.025, 0.085)
            stamp(R, x + np.cos(b) * f * 0.98, y + np.sin(b) * f * 0.98, s, rng.uniform(1.4, 3.0), b, 1.9, 0.5)
            if rng.random() < 0.75: q = f + r * rng.exponential(0.55) + s * 2; stamp(R, x + np.cos(b) * q, y + np.sin(b) * q, s * rng.uniform(0.3, 0.9), rng.uniform(1, 2.2), b, 1.4, 0.42)
    R, = warp([R], 7, 16); return np.maximum(R, 0), np.zeros_like(R)

def pool(i):
    Y, X = np.mgrid[0:N, 0:N].astype(np.float32); X = (X - N / 2) / (N / 2); Y = (Y - N / 2) / (N / 2)
    r = np.hypot(X, Y); x, y = X + 0.055 * fbm(N, 5, 3), Y + 0.055 * fbm(N, 5, 3); f = np.exp(-(x * x + y * y) / 0.105)              # 几团血连成一滩：边缘圆润，又不是椭圆
    for k in range(6): c = (k + rng.uniform(-0.35, 0.35)) * 1.047; d = rng.uniform(0.22, 0.50); f += rng.uniform(0.35, 0.8) * np.exp(-((x - np.cos(c) * d) ** 2 + (y - np.sin(c) * d) ** 2) / rng.uniform(0.010, 0.040))
    q = np.sqrt(np.maximum(-np.log(np.maximum(f, 1e-9) / f.max()), 0) / 2.5) * (1 + 0.06 * fbm(N, 8, 3) + 0.025 * fbm(N, 28, 4, 0.55)) + 0.02; q = np.maximum(q, (r - 0.80) * 6)
    G = np.clip(q, 0, 1); G = G * G + (1 - G) * np.clip(r * 1.5, 0.02, 0.95); R = np.where(q < 1, 0.86 + 0.10 * fbm(N, 5, 3), 0).astype(np.float32); rim = np.hypot(X, Y); R *= rim < 0.98; S = np.zeros_like(R)
    for r in sizes(60, 2, 12, 1.8): a = rng.random() * 6.28; d = rng.uniform(0.55, 0.92) * N / 2; stamp(S, N / 2 + np.cos(a) * d, N / 2 + np.sin(a) * d, r, 1.2, a, 1, 0.5)
    k = (R <= 0) & (S > 0); R = np.where(k, S, R); G = np.where(k, 0, G); return R, G

def atlas():
    A = np.zeros((C * 4, C * 4, 3), np.uint8)
    f = [lambda: wall(0), lambda: wall(0), lambda: wall(1), lambda: wall(1), lambda: cast(0), lambda: cast(0), lambda: cast(1), lambda: cast(1), lambda: drops(0, 0), lambda: drops(0, 1), lambda: drops(1, 0), lambda: drops(1, 1), *[lambda i=i: pool(i) for i in range(4)]]
    e = np.minimum(np.arange(N), np.arange(N)[::-1]) / N; e = np.clip(np.minimum(e[:, None], e[None]) / 0.02 - 0.3, 0, 1)
    for i, g in enumerate(f):
        R, G = g(); R = np.clip(R * e, 0, 1); R, G = [x.reshape(C, SS, C, SS).mean((1, 3)) for x in (R, G)]; y, x = divmod(i, 4); A[y * C:y * C + C, x * C:x * C + C, 0] = np.round(R * 255); A[y * C:y * C + C, x * C:x * C + C, 1] = np.round(np.clip(G, 0, 1) * 255); print('格', i, flush=True)
    for s, n in ((2048, 'hi'), (1024, 'lo')): Image.fromarray(A).resize((s, s), Image.BOX).save(f'{OUT}/spatter.{n}.webp', lossless=True, quality=100, method=6)

# ---------- 喷血 ----------
F, S, T = 256, 2, 32; M = F * S
def spray():
    """单位：一格画面宽约 1；从 x=0.12 处往 +x 喷"""
    jets, P = 64, []
    for _ in range(jets):
        a = abs(rng.normal()) * 0.34 + rng.random() * 0.05; b = rng.random() * 6.28; d = np.array([np.cos(a), np.sin(a) * np.cos(b), np.sin(a) * np.sin(b)]); v = rng.uniform(3.2, 12.5) * np.exp(-a * 0.8); m = 100
        s = np.linspace(0.30 * rng.random() + 0.12, 1, m); w = rng.normal(size=(3, 3)) * 0.055; q = d[None] * (v * s[:, None]) + (np.sin(s[:, None] * 9 + rng.random() * 6) * w[0] + np.sin(s[:, None] * 21 + rng.random() * 6) * w[1] + w[2] * s[:, None]) * v * 0.42
        P.append((q, rng.uniform(0.0035, 0.0115) * (1.1 - 0.65 * s), rng.random(m) * 6.28, s, rng.uniform(26, 60), np.full(m, rng.uniform(8, 13)), rng.uniform(0, 0.018)))
    n = 900; a = np.abs(rng.normal(size=n)) * 0.42; b = rng.random(n) * 6.28; bead = np.stack([np.cos(a), np.sin(a) * np.cos(b), np.sin(a) * np.sin(b)], 1) * (rng.gamma(2.2, 3.0, n) + 1.0)[:, None]; br = sizes(n, 0.0016, 0.0085, 2.1); bk = rng.uniform(6, 12, n)
    k = 260000; a = np.abs(rng.normal(size=k)) * 0.50; b = rng.random(k) * 6.28; mist = np.stack([np.cos(a), np.sin(a) * np.cos(b), np.sin(a) * np.sin(b)], 1) * (rng.gamma(1.6, 2.6, k) + 0.3)[:, None]; mk = rng.uniform(13, 22, k)
    # 细雾成团成缕：用低频噪声把方向分成一束束，再让乱流慢慢把它撕开
    g = [np.pad(gaussian_filter(rng.normal(size=(48, 48, 48)), 2.0, mode='wrap'), 0) for _ in range(3)]; g = [x / x.std() for x in g]
    curl = lambda p, f: np.stack([map_coordinates(x, ((p * f) % 1 * 48).T, order=1, mode='wrap') for x in g], 1)
    keep = map_coordinates(g[0], ((mist * 0.42 + 0.3) % 1 * 48).T, order=1, mode='wrap') + rng.normal(size=k) * 0.35 > 0.15; mist, mk = mist[keep], mk[keep]
    A = np.zeros((F * 8, F * 8, 3), np.uint8); D0 = np.array([0.0, 1.0, 0.0])
    for i in range(T):
        t = 0.012 + (i / (T - 1)) ** 1.5 * 0.56; fall = np.array([0, -1.0, 0]) * 0.5 * 2.0 * t * t
        X, Rr, H = [], [], []
        for q, r, ph, s, f, kd, dt in P:
            u = max(0.0, t - dt); go = (1 - np.exp(-kd * u)) / kd; x = q * go[:, None] + fall; thin = 1 / np.sqrt(1 + 14 * u); brk = np.clip((u - 0.02) / 0.09, 0, 1)      # 越拉越细，然后断成珠子
            rr = r * thin * np.clip(1 + brk * 2.2 * np.sin(s * f + ph[0]) - brk * 0.6, 0, 3) * np.clip((0.36 - t) / 0.26, 0, 1) ** 0.6; X.append(x); Rr.append(rr)
        go = (1 - np.exp(-bk * t)) / bk; X.append(bead * go[:, None] + fall); Rr.append(br * np.clip((0.44 - t) / 0.24, 0, 1) ** 0.5); X = np.concatenate(X); Rr = np.concatenate(Rr); ok = Rr > 0.0008; X, Rr = X[ok], Rr[ok]
        go = (1 - np.exp(-mk * t)) / mk; m = mist * go[:, None]; m = m + curl(m + 0.5, 1.1) * 0.040 * (t * 3.2) ** 0.8 + curl(m + 0.1, 2.7) * 0.026 * (t * 3.2) ** 0.7 + curl(m + 0.7, 6.0) * 0.011 * (t * 3.2) ** 0.6 + fall * 0.10
        for view in (0, 1):
            pr = (lambda p: (0.10 + p[:, 0] * 1.02, 0.5 - p[:, 1] * 1.02, p[:, 2])) if view == 0 else (lambda p: (0.5 + p[:, 2] * 1.55, 0.5 - p[:, 1] * 1.55, p[:, 0]))
            z = 1.0 if view == 0 else 1.45; R, Hh = np.zeros((M, M), np.float32), np.zeros((M, M), np.float32); x, y, d = pr(X) if len(X) else (np.zeros(0),) * 3; d = (d - d.min(initial=0)) / (np.ptp(d) + 1e-6 if len(X) else 1)
            for a_, b_, r_, d_ in zip(x * M, y * M, Rr * z * M, d):
                L = r_ + 1.5; x0, x1, y0, y1 = int(max(0, a_ - L)), int(min(M, a_ + L + 1)), int(max(0, b_ - L)), int(min(M, b_ + L + 1))
                if x1 <= x0 or y1 <= y0: continue
                YY, XX = np.mgrid[y0:y1, x0:x1]; q = ((XX - a_) ** 2 + (YY - b_) ** 2) / max(r_, 0.75) ** 2; h = np.sqrt(np.clip(1 - q, 0, 1)) * min(1, r_ / 0.75)
                R[y0:y1, x0:x1] += h * min(1.0, 0.25 + r_ / 9); np.maximum(Hh[y0:y1, x0:x1], h * min(1, r_ / 7), out=Hh[y0:y1, x0:x1])
            x, y, _ = pr(m); h, _, _ = np.histogram2d(y * M, x * M, bins=M, range=[[0, M], [0, M]]); h = gaussian_filter(h.astype(np.float32), 1.5 + 3.4 * t) * 0.55 + gaussian_filter(h.astype(np.float32), 6 + 10 * t) * 0.45
            fade = np.clip((0.575 - t) / 0.46, 0, 1) ** 1.25; den = h * 0.24 * (M / 512) ** 2 * (0.75 if view else 1.0)
            Q = np.arange(M) / M; ed = np.clip(np.minimum(Q, 1 - Q) / 0.07, 0, 1); ed = np.minimum(ed[:, None], ed[None])
            tot = (1 - np.exp(-(den * fade * 0.85 + np.clip(gaussian_filter(R, 0.7), 0, 3) * 1.1))) * ed; Hh = gaussian_filter(Hh, 0.9) * ed
            tot, Hh = [q.reshape(F, S, F, S).mean((1, 3)) for q in (tot, Hh)]; r_, c_ = divmod(i, 8); r_ += view * 4; A[r_ * F:r_ * F + F, c_ * F:c_ * F + F, 0] = np.round(tot * 255); A[r_ * F:r_ * F + F, c_ * F:c_ * F + F, 1] = np.round(np.clip(Hh, 0, 1) * 255)
        print('帧', i, flush=True)
    for s, n in ((2048, 'hi'), (1024, 'lo')): Image.fromarray(A).resize((s, s), Image.BOX).save(f'{OUT}/spray.{n}.webp', lossless=True, quality=100, method=6)

what = sys.argv[2] if len(sys.argv) > 2 else 'all'
if what != 'spray': atlas()
if what != 'spatter': spray()
