"""厚漆钢构件的贴图（吊机、龙门架）：painttex.py <输出目录> <粗体字体.ttf>。还有老铜皮和报亭海报。整面匀净的漆，只在磕碰处露底漆和锈，锈水往下淌一小段。四方连续。"""
import sys
import numpy as np
from PIL import Image

N = 1024; rng = np.random.default_rng(11)
fy, fx = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.rfftfreq(N) * N, indexing='ij'); fr = np.hypot(fx, fy) + 1e-6


def noise(lo, hi, p=1.0, sx=1, sy=1):
    """带通的周期噪声，均值 0、方差 1"""
    f = np.hypot(fx * sx, fy * sy) + 1e-6; X = np.fft.rfft2(rng.standard_normal((N, N))) * f ** -p * np.exp(-(f / hi) ** 2) * (1 - np.exp(-(f / lo) ** 2)); x = np.fft.irfft2(X, (N, N)); return (x - x.mean()) / x.std()


def smooth(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def normal(h, name, out, k=1.1):
    dx, dy = np.roll(h, -1, 1) - np.roll(h, 1, 1), np.roll(h, -1, 0) - np.roll(h, 1, 0); n = np.stack([-dx * k, dy * k, np.ones_like(h)], 2); n /= np.linalg.norm(n, axis=2, keepdims=True)
    Image.fromarray(((n * 0.5 + 0.5) * 255).astype('uint8')).save(f'{out}/{name}_nor.png')


def verdigris(out):
    """老铜皮：底色发褐，铜绿深浅成片，顺着坡往下流"""
    big, mid, fine, grain = noise(1, 5, 1), noise(5, 30, 1.0), noise(40, 260, 0.6), noise(200, 500, 0); run = noise(8, 160, 0.7, 1, 12)
    k = smooth(big * 0.5 + mid * 0.6 + run * 0.6 + fine * 0.2, -2.2, 0.5)[..., None]; pale = smooth(run * 0.7 + mid * 0.6, 0.7, 2.4)[..., None]
    col = np.array([0.27, 0.27, 0.22]) * (1 - k) + np.array([0.27, 0.40, 0.355]) * k; col = col * (1 - pale * 0.6) + np.array([0.46, 0.57, 0.51]) * pale * 0.6; col = col * (1 + 0.05 * fine + 0.03 * grain)[..., None]
    x = np.arange(N) % (N // 4); seam = np.exp(-((x - 6) / 3.0) ** 2)[None]; col *= (1 - 0.45 * seam)[..., None]                          # 咬口接缝
    Image.fromarray((np.clip(col, 0, 1) * 255).astype('uint8')).save(f'{out}/tex_verdigris.png')
    rough = 0.42 + 0.3 * k[..., 0] + 0.05 * fine; Image.fromarray((np.clip(np.stack([1 - 0.4 * seam * np.ones((N, 1)), rough, 0.75 * (1 - k[..., 0])], 2), 0, 1) * 255).astype('uint8')).save(f'{out}/verdigris_arm.png')
    normal(0.25 * k[..., 0] + 0.03 * fine + 0.1 * mid - 1.6 * seam, 'verdigris', out)


def posters(out, font):
    """报亭上的旧海报，4 x 2 张；内容全是虚构的"""
    from PIL import ImageDraw, ImageFont, ImageFilter
    W, H = 256, 512; S = 3; A = Image.new('RGB', (W * 4, H * 2)); F = lambda n: ImageFont.truetype(font, n * S); r = np.random.default_rng(4)
    P = [('FERIA', 'DE OTOÑO', '12 - 19 OCT', (206, 92, 44), (240, 214, 160), 'sun'), ('REGATA', 'DEL PUERTO', 'DOMINGO 10:00', (28, 74, 104), (226, 218, 196), 'sail'), ('CONCIERTO', 'EN LA PLAZA', 'SÁBADO 21:30', (58, 26, 40), (232, 186, 86), 'moon'), ('MERCADO', 'VIEJO', 'TODOS LOS DÍAS', (78, 104, 58), (238, 226, 190), 'fruit'),
         ('CINE', 'DE VERANO', 'ENTRADA LIBRE', (22, 26, 34), (214, 62, 44), 'beam'), ('CAFÉ', 'CENTRAL', 'DESDE 1921', (122, 66, 36), (240, 222, 188), 'cup'), ('VUELTA', 'A LA COSTA', 'ETAPA 7', (222, 178, 60), (40, 44, 58), 'wheel'), ('MUSEO', 'DEL FARO', 'SALA 3', (190, 198, 192), (156, 48, 38), 'tower')]
    for i, (a, b, c, bg, fg, art) in enumerate(P):
        im = Image.new('RGB', (W * S, H * S), bg); d = ImageDraw.Draw(im); w, h = W * S, H * S; cx, cy = w // 2, int(h * 0.52); R = int(w * 0.32); mix = tuple((x * 2 + y) // 3 for x, y in zip(bg, fg))
        if art == 'sun':
            for k in range(24): t = k * np.pi / 12; d.polygon([(cx + R * 1.1 * np.cos(t - .05), cy + R * 1.1 * np.sin(t - .05)), (cx + R * 1.75 * np.cos(t), cy + R * 1.75 * np.sin(t)), (cx + R * 1.1 * np.cos(t + .05), cy + R * 1.1 * np.sin(t + .05))], fill=fg)
            d.ellipse((cx - R, cy - R, cx + R, cy + R), fill=fg); d.ellipse((cx - R * .8, cy - R * .8, cx + R * .8, cy + R * .8), outline=bg, width=S * 3)
        elif art == 'sail':
            d.polygon([(cx + 8, cy - R * 1.5), (cx + 8, cy + R * .7), (cx + R * 1.1, cy + R * .7)], fill=fg); d.polygon([(cx - 8, cy - R * 1.1), (cx - 8, cy + R * .7), (cx - R * .9, cy + R * .7)], fill=(196, 78, 52)); d.polygon([(cx - R * 1.1, cy + R * .85), (cx + R * 1.2, cy + R * .85), (cx + R * .8, cy + R * 1.2), (cx - R * .8, cy + R * 1.2)], fill=fg)
            for k in range(5): d.line([(x, cy + R * (1.35 + k * .16) + 8 * np.sin(x / 30 + k)) for x in range(0, w, 6)], fill=mix, width=S * 3)
        elif art == 'moon':
            d.ellipse((cx - R, cy - R, cx + R, cy + R), fill=fg); d.ellipse((cx - R * .55, cy - R * 1.15, cx + R * 1.4, cy + R * .8), fill=bg)
            for k in range(6): x = int(w * (.2 + .12 * k)); d.rectangle((x, cy + R * (1.5 - .1 * (k % 3)), x + S * 9, cy + R * 1.9), fill=mix)
        elif art == 'fruit':
            for (x, y, q) in ((-.5, .3, .5), (.5, .3, .5), (0, -.35, .55)): d.ellipse((cx + R * (x - q), cy + R * (y - q), cx + R * (x + q), cy + R * (y + q)), fill=(214, 122, 42) if y < 0 else (190, 60, 40)); d.line((cx + R * x, cy + R * (y - q), cx + R * (x + .15), cy + R * (y - q - .3)), fill=fg, width=S * 3)
        elif art == 'beam':
            d.polygon([(w * .1, cy - R), (w * .1, cy - R * .8), (w, cy + R * 1.6), (w, cy - R * 2)], fill=(232, 206, 140)); d.rectangle((w * .04, cy - R * 1.2, w * .2, cy - R * .6), fill=fg)
        elif art == 'cup':
            d.pieslice((cx - R, cy - R, cx + R, cy + R), 0, 180, fill=fg); d.ellipse((cx + R * .75, cy - R * .02, cx + R * 1.3, cy + R * .5), outline=fg, width=S * 6); d.rectangle((cx - R * 1.2, cy + R * 1.1, cx + R * 1.2, cy + R * 1.18), fill=fg)
            for k in (-.4, 0, .4): d.line([(cx + R * k + 12 * np.sin(y / 26), cy - R * .2 - y) for y in range(0, int(R), 5)], fill=mix, width=S * 4)
        elif art == 'wheel':
            for x in (-.75, .75): d.ellipse((cx + R * (x - .62), cy - R * .1, cx + R * (x + .62), cy + R * 1.14), outline=fg, width=S * 4)
            d.line([(cx - R * .75, cy + R * .5), (cx - R * .3, cy - R * .4), (cx + R * .55, cy - R * .4), (cx, cy + R * .5), (cx - R * .75, cy + R * .5)], fill=fg, width=S * 4); d.line([(cx + R * .75, cy + R * .5), (cx + R * .5, cy - R * .7), (cx + R * .8, cy - R * .75)], fill=fg, width=S * 4)
        else:
            d.polygon([(cx - R * .5, cy + R * 1.5), (cx - R * .28, cy - R * .8), (cx + R * .28, cy - R * .8), (cx + R * .5, cy + R * 1.5)], fill=fg); [d.polygon([(cx - R * .45, cy + R * y), (cx + R * .45, cy + R * (y - .2)), (cx + R * .45, cy + R * (y + .1)), (cx - R * .45, cy + R * (y + .3))], fill=bg) for y in (0, .8)]; d.rectangle((cx - R * .22, cy - R * 1.2, cx + R * .22, cy - R * .85), fill=(226, 180, 70)); d.pieslice((cx - R * .34, cy - R * 1.6, cx + R * .34, cy - R * .9), 180, 360, fill=fg)
        for (t, y, n) in ((a, .055, 62), (b, .175, 30), (c, .89, 24)):
            f = F(n)
            while d.textlength(t, font=f) > w * .84: n -= 2; f = F(n)
            d.text((cx, h * y), t, font=f, fill=fg, anchor='mt')
        d.rectangle((w * .035, h * .018, w * .965, h * .982), outline=fg, width=S * 2); im = im.resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(.4)); x = np.asarray(im, float) / 255
        n1 = noise(2, 12, 1)[:H, :W, None]; n2 = noise(30, 200, .6, 1, .4)[:H, :W, None]; x = x * .80 + .20 * np.array([.80, .74, .62]); x *= 1 + .06 * n1 + .025 * n2          # 晒褪、受潮起皱
        for _ in range(3): q = int(r.integers(40, H - 40)); x[q:q + 2] *= .82; x[q + 2:q + 3] *= 1.1                                    # 折痕
        tear = smooth(noise(4, 40, 1.0)[:H, :W] + 2.2 * np.maximum(np.abs(np.linspace(-1, 1, W))[None] ** 12, np.abs(np.linspace(-1, 1, H))[:, None] ** 20), 2.3, 2.45)[..., None]; x = x * (1 - tear) + tear * np.array([.56, .52, .44]) * (1 + .05 * n2)
        A.paste(Image.fromarray((np.clip(x, 0, 1) * 255).astype('uint8')), (i % 4 * W, i // 4 * H))
    A.save(f'{out}/tex_posters.png')


def painted(c, name, out, wear=1.0, seed=None, maps=True):
    global rng
    if seed is not None: rng = np.random.default_rng(seed)                  # 同一颗种子磕碰的位置相同，几种颜色共用一套法线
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
    if not maps: return
    rough = 0.42 + 0.05 * mid + 0.14 * dirt[..., 0] + 0.03 * grain + 0.4 * chip + 0.2 * run; Image.fromarray((np.clip(np.stack([np.ones((N, N)) - 0.25 * chip, rough, chip * 0], 2), 0, 1) * 255).astype('uint8')).save(f'{out}/{name}_arm.png')
    h = -chip * 1.1 + 0.035 * fine + 0.02 * grain + chip * fine * 0.12; dx, dy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)), (np.roll(h, -1, 0) - np.roll(h, 1, 0)); n = np.stack([-dx * 1.1, dy * 1.1, np.ones_like(h)], 2); n /= np.linalg.norm(n, axis=2, keepdims=True); Image.fromarray(((n * 0.5 + 0.5) * 255).astype('uint8')).save(f'{out}/{name}_nor.png')


def container(c, name, out, maps):
    """集装箱：海上跑旧的漆。大片褪色、棱上磨白、成片的锈斑、锈水长长地往下淌、蹭出来的划痕"""
    global rng
    rng = np.random.default_rng(41); big, mid, fine, grain, tall = noise(1, 4, 1), noise(5, 26, 1.0), noise(40, 300, 0.5), noise(220, 512, 0), noise(6, 200, 0.7, 1, 14)
    f = fine * 0.5 + mid * 0.95 + big * 0.6; rust = smooth(f, 2.05, 2.25); halo = smooth(f, 1.55, 2.2); spots = smooth(noise(60, 200, 0.3) + 0.35 * mid, 3.1, 3.4); rust = np.maximum(rust, spots)
    run = np.zeros((N, N)); s = np.maximum(rust * smooth(mid, 0.4, 1.4), spots * 0.9); acc = np.zeros(N)
    for _ in range(2):
        for y in range(N): acc = np.maximum(acc * 0.9962, s[y]); run[y] = acc
    run = run * np.clip(0.62 + 0.5 * tall, 0, 1); scr = np.zeros((N, N))
    for _ in range(46):                                                    # 吊具和邻箱蹭的划痕
        x, y, l, a, w = rng.integers(0, N), rng.integers(0, N), rng.integers(40, 260), rng.normal(0, 0.12) + (np.pi / 2 if rng.random() < 0.35 else 0), rng.uniform(0.3, 1.0)
        for k in range(l): scr[int(y + k * np.sin(a)) % N, int(x + k * np.cos(a)) % N] = w
    c = np.array(c); base = c[None, None] * (1 + 0.07 * big + 0.05 * mid + 0.045 * fine + 0.03 * grain + 0.04 * tall)[..., None]
    fade = smooth(big + 0.5 * tall, -0.2, 2.4)[..., None]; base = base * (1 - 0.32 * fade) + 0.32 * fade * (base.mean(2, keepdims=True) * 0.7 + 0.24)
    dirt = smooth(tall + 0.5 * mid, 0.2, 2.2)[..., None]; base *= 1 - 0.30 * dirt * np.array([0.9, 1, 1.08])
    base = base * (1 - 0.18 * scr[..., None]) + 0.16 * scr[..., None]; base = base * (1 - 0.35 * halo[..., None]) + 0.35 * halo[..., None] * np.array([0.30, 0.17, 0.10])
    base = base * (1 - 0.78 * run[..., None]) + 0.78 * run[..., None] * np.array([0.24, 0.13, 0.075])
    r = np.array([0.23, 0.125, 0.075]) * (1 + 0.38 * fine + 0.25 * grain + 0.2 * mid)[..., None]; col = base * (1 - rust[..., None]) + r * rust[..., None]
    Image.fromarray((np.clip(col, 0, 1) * 255).astype('uint8')).save(f'{out}/tex_{name}.png')
    if not maps: return
    rough = 0.62 + 0.05 * mid + 0.12 * dirt[..., 0] + 0.05 * grain + 0.36 * rust + 0.2 * run - 0.08 * scr; Image.fromarray((np.clip(np.stack([1 - 0.25 * rust, rough, rust * 0], 2), 0, 1) * 255).astype('uint8')).save(f'{out}/cont_arm.png')
    normal(-0.9 * rust + rust * fine * 0.35 + 0.022 * fine + 0.012 * grain + 0.10 * mid - 0.35 * scr, 'cont', out)


CONT = dict(red=(0.44, 0.165, 0.13), blue=(0.17, 0.27, 0.38), teal=(0.17, 0.34, 0.315), ochre=(0.62, 0.42, 0.165), grey=(0.53, 0.525, 0.49))
if __name__ == '__main__':
    out, font = sys.argv[1:3]; painted((0.66, 0.44, 0.10), 'crane', out); verdigris(out); posters(out, font)
    for i, (c, n) in enumerate((((0.33, 0.375, 0.385), 'steel'), ((0.80, 0.62, 0.19), 'yellow'), ((0.25, 0.39, 0.35), 'shutter'))): painted(c, n, out, 0.7, 23, i == 0)
    for i, (k, c) in enumerate(CONT.items()): container(c, 'cont_' + k, out, i == 0)
