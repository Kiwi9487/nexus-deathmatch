"""丢出去的东西碰到地面的声音 → toss.mp3 和 toss.json，单独一条音轨，不动 sound.py 写的 index.json。
用法: tosssnd.py <素材目录> <输出目录>。素材全是 CC0，仓库见 sound.py 开头；背包晃动那一段是 FSD50K 的 264653 号（Michael Klier，CC0），放在 <素材目录>/fsd/264653.wav。
一件东西落地会连着碰好几下，每一下由 next/core/toss.js 按真实的碰撞时刻报出来，所以这里每个变体只录一下，不带后面的弹跳。
三种东西 × 五种地面，每种 4 个变体：
  枪     塑料枪托先磕一下，紧跟着枪机、弹匣在枪里一震；
  手枪   轻、脆、短，几乎没有低频；
  包     一整块沉的东西隔着布砸下去，闷，没有金属声，背带和扣子跟着抖一下。
Slide 是贴着地面滑的那一下。"""
import glob, json, sys, subprocess
import numpy as np
SRC, OUT = sys.argv[1], sys.argv[2]
sys.path.insert(0, __file__.rsplit('/', 1)[0]); from dsp import *
L = SRC + '/robj1925/free-sfx-library/sounds/lavender-cc0-sounds/'; IM, RP, BF, RT = L + 'kenney_impactsounds/Audio/', L + 'kenney_rpgaudio/Audio/', L + '75-cc0-breaking-falling-hit-sfx/bfh1_', L + 'BB_Retail Therapy Sample Pack/'
OGA = SRC + '/zuujis-cc0/'; FZ = OGA + 's11/fantozzis-footsteps-grasssand-stone/Fantozzi-footsteps/Fantozzi-footsteps/ogg/Fantozzi-'; WS = OGA + 's11/68-workshop-sounds/workshop/workshop/workshop - '
P = lambda s: glob.glob(f'{SRC}/buddingmonkey/freefirearmssfxlibrary/*/*/{s}.wav')[0]
rng = np.random.default_rng(41); bank = {}; N = 4
clip = lambda x: x / (1 + (np.abs(x) / 0.96) ** 5) ** 0.2
def add(name, *v, db):
    o = []
    for x in v:
        x = norm(hp(x, 45)); lo, hi = -40, 60
        for _ in range(22): m = (lo + hi) / 2; lo, hi = (m, hi) if loud(clip(x * 10 ** (m / 20))) < db else (lo, m)
        x = clip(x * 10 ** (lo / 20)); e = np.abs(x); k = min(len(x), int(np.nonzero(e > e.max() * 0.004)[0][-1]) + 960); x = x[:k].copy(); n = min(1200, k); x[-n:] *= np.linspace(1, 0, n); o.append(x)
    bank[name] = o
def one(path, r=1, a=None, b=None, fo=0.04): x = load(path, 1)[0]; a = max(0, onset(x) - 0.001) if a is None else a; return norm(rate(cut(x, a, b, 0.001, fo), r))
def g(s, a, b, r=1): return norm(hp(rate(cut(load(P(s)).mean(0), a, b, 0.002, 0.04), r), 70))
def ring(x, modes, t60):
    n = int(t60 * 1.6 * R); t = np.arange(n) / R; ir = sum(np.sin(2 * np.pi * f * t + .7 * k) * np.exp(-6.9 * t / (t60 / (1 + .28 * k))) / (1 + .12 * k) for k, f in enumerate(modes)); m = len(x) + n
    y = np.fft.irfft(np.fft.rfft(x, m) * np.fft.rfft(ir, m), m); return norm(y[:n] * np.minimum(1, (n - np.arange(n)) / (.05 * R)))
pick = lambda l, i: l[i % len(l)]
j = lambda k=0.05: 1 + rng.uniform(-k, k)
r = lambda x, k=0.05: rate(x, j(k))

# 枪身上的零件：真枪的枪机、弹匣碰撞录音，只取碰的那一下
clunk = [g('D_7', .362, .62, .94), g('D_12', .305, .6, .97), g('D_7', .362, .62, 1.05), g('D_12', .305, .6, 1.08)]; rattle = [g('D_4', 1.20, 1.45, 1.1), g('D_2', 1.88, 2.12, 1.15), g('C_10', .21, .42, 1.12)]
tick = [g('X_17', 1.145, 1.4), g('X_15', .665, .9), g('X_17', 1.145, 1.4, 1.1), g('X_15', .665, .9, 1.12)]; frame = [g('X_4', .84, 1.05, 1.08), g('X_2', .62, .85, 1.1)]
stock = [one(RT + 'Plastic Case 3.wav', .9), one(IM + 'impactPlank_medium_000.ogg', 1.15), one(RT + 'Plastic Clatter 1.wav', .85, b=.2), one(IM + 'impactPlank_medium_002.ogg', 1.25)]
knock = [one(IM + f'impactGeneric_light_00{i}.ogg', .95) for i in range(5)]; soft = [one(IM + f'impactSoft_heavy_00{i}.ogg') for i in range(5)]
# 包：皮革砸地、行军背包晃动、背带、扣子
lea = [one(RP + 'dropLeather.ogg', k) for k in (.78, .86, .72, .92)]; sack = one(SRC + '/fsd/264653.wav', .9, .08, .5, .1); belt = [one(RP + f'clothBelt{i}.ogg', .9, b=.35) for i in ('', '2')]; ring_ = [one(RP + f'beltHandle{i}.ogg', .8, b=.25) for i in (1, 2)]; cl = [one(RP + f'cloth{i}.ogg', .9) for i in (1, 2, 3)]
# 地面
crunch = [one(IM + f'footstep_snow_00{i}.ogg', .92) for i in range(5)]; con = [one(IM + f'footstep_concrete_00{i}.ogg') for i in range(5)]; stone = [one(FZ + f'Stone{k}.ogg') for k in ('L1', 'R1', 'L2', 'R2')]; grit = [one(BF + f'rock_falling_0{i}.ogg', 1.2, .05, .3) for i in (3, 5, 7)]
wood = [one(IM + f'footstep_wood_00{i}.ogg') for i in range(5)]; plate = [one(IM + f'impactMetal_heavy_00{i}.ogg', .55) for i in range(5)]; pl2 = [one(IM + f'impactPlate_light_00{i}.ogg', .8) for i in range(4)]; carp = [one(IM + f'footstep_carpet_00{i}.ogg') for i in (0, 1, 3)]
board = lambda x, i, k=1: ring(lp(x, 1100), [m * k * j(.05) for m in (104, 158, 231, 346)], .15)
tank = lambda x, i, k=1: ring(lp(x, 2200), [m * k * j(.035) for m in (163, 238, 331, 452, 610, 830, 1130)], .26)

def gun(i, dull=0):
    """枪自己的声音；dull 越大，软的地面吸掉的高频越多"""
    c = lambda x, f: lp(x, f) if dull else x
    return [(hp(c(r(stock[i]), 5200 - 2200 * dull), 150), .74, 0), (c(r(clunk[i]), 9000 - 3500 * dull), .84, .003), (c(hp(r(pick(rattle, i)), 700), 9500 - 3000 * dull), .40, .026 + .006 * i), (lp(soft[i], 260), .22, 0)]
def pistol(i, dull=0):
    c = lambda x, f: lp(x, f) if dull else x
    return [(c(r(tick[i]), 9500 - 3500 * dull), .90, 0), (c(hp(r(pick(frame, i)), 400), 9500 - 3500 * dull), .36, .014 + .004 * i), (hp(lp(r(pick(knock, i)), 2400), 180), .34, 0)]
def bag(i, dull=0):
    return [(lp(soft[i], 420), .72, 0), (lp(r(lea[i]), 3000 - 700 * dull), 1.0, .002), (lp(r(pick(stock, i * 2 + 1)), 520), .50, .004), (hp(lp(r(sack), 4800), 260), .46, .010), (hp(r(pick(belt, i)), 900), .11, .05 + .01 * i), (hp(r(pick(ring_, i)), 2500), .028, .07), (lp(r(pick(cl, i)), 3000), .16, .02)]
ITEMS = {'Gun': (gun, -15.5), 'Pistol': (pistol, -18.5), 'Bag': (bag, -14)}
def under(kind, i, w):
    """地面自己的回应；w 是这件东西有多沉"""
    if kind == 'Snow': return [(hp(lp(r(pick(crunch, i)), 7500), 160), .56 * w, 0), (hp(lp(r(pick(crunch, i + 2), .1), 5000), 300), .26 * w, .045), (lp(soft[i], 200), .32 * max(0, w - .8), 0)]
    if kind == 'Hard': return [(r(pick(con, i)), .42 * w, 0), (r(pick(stone, i)), .34, .001), (hp(decay(r(pick(grit, i)), .01, .10), 2400), .13, .012)]
    if kind == 'Metal': return [(hp(tank(pick(stone, i), i, .9 + .1 / w), 110), .62 * w, .001), (lp(decay(r(pick(plate, i), .08), .01, .18), 3200), .40, 0), (r(pick(pl2, i)), .20, .002)]
    if kind == 'Wood': return [(hp(r(pick(wood, i)), 90), .55, 0), (board(pick(wood, i + 1), i, .95 + .25 / w), .34 * w, .001)]
    return [(r(pick(carp, i)), .70, 0), (lp(r(pick(cl, i)), 2600), .30, .01), (lp(soft[i], 320), .40 * w, 0)]
for it, (f, db) in ITEMS.items():
    for kind, dull, cutdb in (('Snow', 1, -2.5), ('Hard', 0, 0), ('Metal', 0, .5), ('Wood', .4, 0), ('Soft', 1, -2.5)):
        add('toss' + it + kind, *[mix(*f(i, dull), *under(kind, i, {'Gun': 1, 'Pistol': .55, 'Bag': 1.15}[it])) for i in range(N)], db=db + cutdb)
# 滑：硬地上金属和塑料蹭着地皮，雪里只有沙沙的一下
scr = [one(WS + f'scrape{k}.wav', 1.1, a, a + .42, .2) for k, a in ((3, .3), (5, .4), (3, 1.0))]; env = lambda x: x * np.minimum(1, np.arange(len(x)) / (.03 * R)) * np.exp(-np.arange(len(x)) / (.16 * R))
add('tossSlideHard', *[mix((env(lp(hp(r(scr[i]), 350), 5200)), 1, 0), (env(hp(r(pick(grit, i)), 1500)), .25, .02)) for i in range(3)], db=-25)
add('tossSlideSnow', *[env(lp(mix((r(pick(crunch, i), .1), 1, 0), (r(pick(crunch, i + 1), .1), .8, .07), (r(pick(crunch, i + 2), .1), .6, .15)), 5200)) for i in range(3)], db=-25)

gap = int(0.03 * R); mark = np.zeros(int(0.2 * R)); mark[4800:4896] = 0.95 * np.sign(np.sin(np.arange(96) * 2 * np.pi * 3000 / R)); parts, at, idx = [mark], len(mark), {}
for n, v in bank.items():
    for x in v: idx.setdefault(n, []).append([round((at - 4800) / R, 5), round(len(x) / R, 5), 1]); parts += [x, np.zeros(gap)]; at += len(x) + gap
pcm = np.clip(np.concatenate(parts), -1, 1).astype(np.float32).tobytes(); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(R), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '96k', OUT + '/toss.mp3'], input=pcm, check=True)
json.dump(idx, open(OUT + '/toss.json', 'w'), separators=(',', ':')); print({k: len(v) for k, v in idx.items()}, round(at / R, 1), '秒')
for k, v in bank.items():      # 核对：响度、长度、低中高频各占多少、重心频率
    B, C = [], []
    for x in v: S = np.abs(np.fft.rfft(x, 48000)) ** 2; B.append([S[a:b].sum() for a, b in ((20, 250), (250, 1000), (1000, 4000), (4000, 16000))] / S.sum()); m = np.sqrt(S); C.append((m * np.arange(len(m))).sum() / m.sum())
    print(f'{k:16s} {np.mean([loud(x) for x in v]):6.1f} dB  {np.mean([len(x) for x in v]) / R * 1000:4.0f} ms  低/中低/中/高 {(np.array(B).mean(0) * 100).round().astype(int)}  重心 {np.mean(C):5.0f} Hz')
