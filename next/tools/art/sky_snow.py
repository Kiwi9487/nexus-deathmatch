# 雪山基地的天空：Poly Haven 的 pizzo_pernice_puresky（CC0）把太阳压到地图用的高度，再在天边算出一圈雪山
# 用法：python3 sky_snow.py sky.hdr 输出目录 → sky.hi.webp、sky.lo.webp（画面用）和 sky.f32（greybox.mjs 烘光照用，512×256，三通道线性）
import sys, numpy as np
from PIL import Image
SUN = np.array([-0.32, 0.42, 0.85]); SUN /= np.linalg.norm(SUN); GAIN = 1.25      # 和 snow.js 的 view 一致
src, out = sys.argv[1], sys.argv[2]

def read_hdr(p):
    b = open(p, 'rb').read(); i = b.index(b'\n\n') + 2; j = b.index(b'\n', i); t = b[i:j].split(); h, w = int(t[1]), int(t[3]); d = np.frombuffer(b, np.uint8, offset=j + 1); o = np.empty((h, w, 4), np.uint8); k = 0
    for y in range(h):
        k += 4
        for c in range(4):
            x = 0
            while x < w:
                n = int(d[k]); k += 1
                if n > 128: o[y, x:x + n - 128, c] = d[k]; k += 1; x += n - 128
                else: o[y, x:x + n, c] = d[k:k + n]; k += n; x += n
    return o[..., :3].astype(np.float32) * np.exp2(o[..., 3:].astype(np.float32) - 136)

H = read_hdr(src); h, w = H.shape[:2]; L = H.sum(2); sy, sx = np.unravel_index(L.argmax(), L.shape); se = 90 - (sy + .5) / h * 180; sa = (sx + .5) / w; print('sun', se, sa)
el, az = np.degrees(np.arcsin(SUN[1])), np.arctan2(-SUN[2], SUN[0]); pw = np.log(se / 90) / np.log(el / 90)
W, R = 4096, int(4096 * 0.5 * 0.55957); E = (0.5 - (np.arange(R) + .5) / R * 0.55957) * 180                    # 每行的仰角
U = (np.arange(W) + .5) / W; A = (1 - U) * 2 * np.pi                                                        # 每列的方位角
row = np.clip((90 - 90 * np.sign(E) * (np.abs(E) / 90) ** pw) / 180 * h - .5, 0, h / 2 - 2); col = ((sa + U - (1 - az / 2 / np.pi)) % 1) * w - .5
def samp(r, c):
    r0 = np.floor(r).astype(int); c0 = np.floor(c).astype(int); fr = (r - r0)[..., None]; fc = (c - c0)[..., None]; g = lambda a, b: H[np.clip(a, 0, h - 1), b % w]
    return (g(r0, c0) * (1 - fc) + g(r0, c0 + 1) * fc) * (1 - fr) + (g(r0 + 1, c0) * (1 - fc) + g(r0 + 1, c0 + 1) * fc) * fr
S = np.stack([samp(np.full(W, r), col) for r in row]); S = np.minimum(S, 1.6)
# 晴空本来就没有细节：缩小再放大，抹掉镜头在太阳周围拍出的星芒
S = np.stack([np.asarray(Image.fromarray(np.concatenate([S[..., k]] * 3, 1)).resize((90 * 3, 26), Image.BOX).resize((W * 3, R), Image.BICUBIC))[:, W:2 * W] for k in range(3)], -1); S = np.maximum(S, 0)
print('median', np.median(S.reshape(-1, 3), 0))

# 雪山：山脊噪声堆出的高度场，按方位一列列往外走，记下每个仰角最先碰到的地方
rng = np.random.default_rng(11); T = rng.random((8, 256, 256)).astype(np.float32)
def noise(x, z, o):
    xi, zi = np.floor(x).astype(int), np.floor(z).astype(int); fx, fz = x - xi, z - zi; fx, fz = fx * fx * fx * (fx * (fx * 6 - 15) + 10), fz * fz * fz * (fz * (fz * 6 - 15) + 10); t = T[o % 8]
    return (t[zi & 255, xi & 255] * (1 - fx) + t[zi & 255, (xi + 1) & 255] * fx) * (1 - fz) + (t[(zi + 1) & 255, xi & 255] * (1 - fx) + t[(zi + 1) & 255, (xi + 1) & 255] * fx) * fz
def height(x, z):
    d = np.hypot(x, z); s, a, f, k, m = 0, 1, 1 / 2300, 1, 1
    for o in range(9):
        n = 1 - np.abs(noise(x * f + o * 17.3, z * f + o * 9.1, o) * 2 - 1); n = n * n * k; s = s + n * a; k = np.clip(n * 1.7, 0, 1); a *= .47; f *= 2.07
    th = np.arctan2(-z, x); lift = .62 + .38 * np.sin(th * 2 + 1.1) * np.sin(th * 3 - .4)                    # 有的方向高有的方向低，西南边放低让太阳露出来
    low = np.exp(-((np.angle(np.exp(1j * (th - az)))) / .55) ** 2)
    return s * 1350 * lift * (1 - .45 * low) * np.clip((d - 900) / 3600, 0, 1) ** 1.25 - 330
SEA = -190                                                                                                    # 云海的高度：山谷全被云填满，只露出山头
def cloud(x, z):
    s = 0
    for o in range(6): s = s + (1 - np.abs(noise(x / 900 * 2.1 ** o + 5.7 * o, z / 900 * 2.1 ** o, o + 1) * 2 - 1)) * .5 ** o
    return SEA + (s - 1.1) * 75
D = np.geomspace(900, 16000, 900); band = E < 26; Eb = np.tan(np.radians(E[band])); hit = np.full((band.sum(), W), -1, int)
X, Z = np.cos(A)[None] * D[:, None], -np.sin(A)[None] * D[:, None]; Yh, Yc = height(X, Z), cloud(X, Z); Y = np.maximum(Yh, Yc); tan = Y / D[:, None]; top = np.maximum.accumulate(tan, 0)
for c in range(W): i = np.searchsorted(top[:, c], Eb); hit[:, c] = np.where(i < len(D), i, -1)
ok = hit >= 0; ri, ci = np.nonzero(ok); i = hit[ok]; prev = np.maximum(i - 1, 0); t0, t1 = top[prev, ci], tan[i, ci]; fr = np.clip((Eb[ri] - t0) / np.maximum(t1 - t0, 1e-6), 0, 1); d = D[prev] + (D[i] - D[prev]) * fr; x, z = np.cos(A[ci]) * d, -np.sin(A[ci]) * d
e = np.maximum(6, d * .0016); y0 = height(x, z); yc = cloud(x, z); wet = np.clip((yc - y0) / 25 + .5, 0, 1)[:, None]; n = np.stack([y0 - height(x + e, z), e, y0 - height(x, z + e)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
ns = np.stack([height(x - e * 5, z) - height(x + e * 5, z), e * 10, height(x, z - e * 5) - height(x, z + e * 5)], -1); ns /= np.linalg.norm(ns, axis=-1, keepdims=True)
lit = np.clip(n @ SUN, 0, 1) * np.clip((ns @ SUN) * 5 + .4, 0, 1); mot = noise(x / 70, z / 70, 3) * .4 + noise(x / 23, z / 23, 4) * .35 + noise(x / 8, z / 8, 5) * .25 - .5; snow = np.clip((n[:, 1] * .55 + ns[:, 1] * .45 - .66 + mot * .5) * 9, 0, 1)[:, None]
alb = snow * np.array([.86, .89, .94]) + (1 - snow) * np.array([.105, .10, .10]) * (.7 + .9 * noise(x / 40 + 3, y0 / 9, 6) * noise(x / 14, z / 14 + y0 / 5, 7) * 1.6)[:, None]; amb = np.median(S[(E > 15) & (E < 70)].reshape(-1, 3), 0) * 1.0
c = alb * (lit[:, None] * np.array([1, .9, .78]) * 6.4 / np.pi / GAIN * .95 + amb * (.55 + .45 * n[:, 1:2])); 
ec = 40; cn = np.stack([yc - cloud(x + ec, z), np.full_like(x, ec * .8), yc - cloud(x, z + ec)], -1); cn /= np.linalg.norm(cn, axis=-1, keepdims=True); cl = np.clip((cn @ SUN) * .75 + .32, 0, 1)[:, None]      # 云海：光能钻进去，明暗都软
c = c * (1 - wet) + wet * .95 * (cl * np.array([1, .9, .79]) * 6.4 / np.pi / GAIN * .72 + amb * 1.1)
hz = S[np.searchsorted(-E, -2.5)][ci]; fog = (1 - np.exp(-d / 11000))[:, None] * .82; c = c * (1 - fog) + hz * fog
b0 = np.nonzero(band)[0]
# 高空几缕卷云，顺风拉长，靠近太阳更亮
def flow(u, v, k): return sum(noise(u * 2 ** o, v * 2 ** o, k + o) * .55 ** o for o in range(6)) / 2.1
eg = np.radians(np.maximum(E, .6))[:, None]; px, pz = np.cos(A)[None] / np.tan(eg), -np.sin(A)[None] / np.tan(eg); wx = flow(px * .5 + 9, pz * .5, 2) * 1.6; ci_ = np.clip((flow(px * .55 + wx + 31, pz * 1.9 + wx * .6 + 12, 0) - .50) * 3.4, 0, 1) ** 1.4 * np.clip((E[:, None] - 5) / 14, 0, 1) * np.clip(flow(px * .22, pz * .22 + 5, 5) * 3.2 - 1.2, 0, 1)
sd = np.clip(np.cos(np.radians(E))[:, None] * np.cos(A - az)[None] * np.cos(np.radians(el)) + np.sin(np.radians(E))[:, None] * np.sin(np.radians(el)), 0, 1); S = S + (ci_ * .62)[..., None] * (np.array([.52, .57, .66]) * (1 + 1.1 * sd[..., None] ** 6) - S * .8)
S[b0[ri], ci] = c
S = np.clip(S, 0, 2); img = Image.fromarray((np.sqrt(S / 2) * 255 + .5).astype(np.uint8)); img.save(f'{out}/sky.hi.webp', quality=93, method=6); img.resize((2048, R // 2), Image.LANCZOS).save(f'{out}/sky.lo.webp', quality=92, method=6)
np.save(f'{out}/sky_full.npy', (S * GAIN).astype(np.float32)[::4, ::4])      # map_snow.py 烘光照用：仰角 90 到 -10.7 度，方位角从右往左
f = np.zeros((256, 512, 3), np.float32); r2 = (0.5 - (np.arange(256) + .5) / 256) * 180
for k in range(256): s = np.abs(E - r2[k]) < .36; f[k] = (S[s].mean(0).reshape(512, 8, 3).mean(1) if s.any() else S[-1].reshape(512, 8, 3).mean(1)) * GAIN
f.astype(np.float32).tofile(f'{out}/sky.f32')
el2 = np.radians(r2); wt = np.cos(el2) * np.sin(el2); m = el2 > 0; print('E up', (f[m].mean(1) * wt[m, None]).sum(0) / wt[m].sum())
