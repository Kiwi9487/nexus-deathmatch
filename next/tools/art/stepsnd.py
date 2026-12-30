"""每种地面的脚步和落地声 → steps.mp3 和 steps.json，单独一条音轨，不动 sound.py 写的 index.json。
用法: stepsnd.py <素材目录> <输出目录>。素材全是 CC0：Kenney 脚步、Fantozzi 石板和沙地、[kdd] 与 rubberduck 的木板和水、皮靴踩水泥实录（仓库见 sound.py 开头）。
每一步都是真实录音叠成的：靴跟落地、前掌跟着压下去（隔六七十毫秒，轻一些）、鞋底带起的沙粒，再加这种地面自己的回应。每种 8 个变体，左右脚略有轻重。"""
import json, sys, subprocess
import numpy as np
SRC, OUT = sys.argv[1], sys.argv[2]
sys.path.insert(0, __file__.rsplit('/', 1)[0]); from dsp import *
OGA = SRC + '/zuujis-cc0/'; L = SRC + '/robj1925/free-sfx-library/sounds/lavender-cc0-sounds/'; IM, S2, SP, RP, BF = L + 'kenney_impactsounds/Audio/', L + '100-cc0-sfx-2/sfx100v2_', L + '40-cc0-water-splash-slime-sfx/splash_', L + 'kenney_rpgaudio/Audio/', L + '75-cc0-breaking-falling-hit-sfx/bfh1_'
FZ = OGA + 's11/fantozzis-footsteps-grasssand-stone/Fantozzi-footsteps/Fantozzi-footsteps/ogg/Fantozzi-'; BOOT = OGA + 's8/metal-footsteps-on-concrete/metal_steps_48k24b/metal_steps_%02d.wav'; KD = OGA + 's11/different-steps-on-wood-stone-leaves-gravel-and-mud/[kdd]DifferentSteps_0/'
rng = np.random.default_rng(23); bank = {}; N = 8
clip = lambda x: x / (1 + (np.abs(x) / 0.96) ** 5) ** 0.2
j = lambda k=0.05: 1 + rng.uniform(-k, k)
def add(name, *v, db, low=0, top=0):
    """low、top 是低频和高频各抬多少分贝：手机喇叭放不出低频，中高频要留够，才分得清踩的是什么"""
    o = []
    for x in v:
        x = norm(eq(eq(hp(x, 45), 230, low, kind='low'), 1500, top, kind='high'))
        lo, hi = -40, 60
        for _ in range(22): m = (lo + hi) / 2; lo, hi = (m, hi) if loud(clip(x * 10 ** (m / 20))) < db else (lo, m)
        x = clip(x * 10 ** (lo / 20)); e = np.abs(x); k = min(len(x), int(np.nonzero(e > e.max() * 0.003)[0][-1]) + 960); x = x[:k].copy(); n = min(960, k); x[-n:] *= np.linspace(1, 0, n); o.append(x)
    bank[name] = o
def one(path, r=1, a=None, b=None, fo=0.04): x = load(path, 1)[0]; a = max(0, onset(x) - 0.001) if a is None else a; return norm(rate(cut(x, a, b, 0.001, fo), r))
def ring(x, modes, t60):
    """让地板跟着这一脚振动：每个固有频率各自衰减，越高的收得越快"""
    n = int(t60 * 1.6 * R); t = np.arange(n) / R; ir = sum(np.sin(2 * np.pi * f * t + .7 * k) * np.exp(-6.9 * t / (t60 / (1 + .28 * k))) / (1 + .12 * k) for k, f in enumerate(modes)); m = len(x) + n
    y = np.fft.irfft(np.fft.rfft(x, m) * np.fft.rfft(ir, m), m); return norm(y[:n] * np.minimum(1, (n - np.arange(n)) / (.05 * R)))
pick = lambda l, i: l[i % len(l)]

tap = [one(BOOT % i, 0.82) for i in (1, 4, 5, 9, 12, 17, 21, 24)]; toe = [one(BOOT % i, 1.02) for i in (2, 7, 11, 14, 19, 22, 3, 13)]; con = [one(IM + f'footstep_concrete_00{i}.ogg', 0.9) for i in range(5)]; soft = [one(IM + f'impactSoft_heavy_00{i}.ogg') for i in range(5)]
stone = [one(FZ + f'Stone{k}.ogg', 0.92) for k in ('L1', 'R1', 'L2', 'R2', 'L3', 'R3')]; sand = [one(FZ + f'Sand{k}.ogg') for k in ('L1', 'R1', 'L2', 'R2', 'L3', 'R3')]; grit = [one(BF + f'rock_falling_0{i}.ogg', 1.2, 0.05, 0.3) for i in (3, 5, 7)]
wood = [one(IM + f'footstep_wood_00{i}.ogg') for i in range(5)]; wd2 = [one(S2 + f'footstep_wood_0{i}.ogg') for i in (1, 2, 3, 4)]; wd3 = [one(KD + f'wood0{i}.ogg') for i in (1, 2, 3)]; plate = [one(IM + f'impactMetal_heavy_00{i}.ogg', 0.5) for i in range(5)]
wet = [one(S2 + f'footstep_wet_0{i}.ogg') for i in (1, 2, 3)]; spl = [one(SP + f'{i:02d}.ogg', 0.95) for i in (3, 4, 5, 6, 7, 8)]; cl = [one(RP + f'cloth{i}.ogg') for i in (1, 2, 3)]; belt = [one(RP + f'clothBelt{i}.ogg') for i in ('', '2')]; carp = [one(IM + f'footstep_carpet_00{i}.ogg') for i in (0, 1, 3)]
grain = lambda i, hold, t60, f: hp(decay(pick(grit, i), hold, t60), f)
r = lambda x, k=0.05: rate(x, j(k))
roll = lambda i: 0.062 + 0.016 * ((i * 5) % 4) / 3         # 前掌晚落地多久
foot = lambda i: 1.0 if i % 2 else 0.92                   # 右脚略重

# 水泥和柏油：结实、偏闷，鞋底碾着细沙
add('step', *[mix((lp(r(tap[i]), 4800), 0.85 * foot(i), 0), (r(pick(con, i)), 0.85, 0.001), (lp(pick(soft, i), 190), 0.35, 0), (grain(i, .02, .15, 2200), 0.34, 0.012), (lp(r(toe[i]), 3600), 0.30, roll(i)), (hp(r(pick(sand, i), .1), 1800), 0.20, roll(i) - .012)) for i in range(N)], low=-7, top=3, db=-18.5)
# 石板和铺路石：硬、脆一点，有石头本身的高音，尾巴里有巷子般的一点空
add('stepStone', *[mix((r(pick(stone, i)), 0.95 * foot(i), 0), (r(tap[i], .06), 0.62, 0.001), (pick(con, i), 0.55, 0), (lp(ring(tap[i], [m * j(.03) for m in (310, 520, 910, 1480)], .05), 2600), 0.16, 0), (r(pick(stone, i + 3), .08), 0.26, roll(i)), (grain(i + 1, .01, .10, 2800), 0.14, 0.02)) for i in range(N)], low=5, db=-18.5)
# 木板：下面是空的，一脚下去整块板嗡一下，偶尔吱呀
add('stepWood', *[mix((r(pick(wood, i)), 1, 0), (lp(r(tap[i]), 3800), 0.62 * foot(i), 0), (r(pick(wd2, i)), 0.45, 0.001), (r(pick(wd3, i)), 0.5, 0), (ring(lp(pick(wood, i + 1), 900), [m * j(.05) for m in (92, 141, 208, 317)], .16), 0.38, 0.001), (lp(r(toe[i]), 2600), 0.24, roll(i)), (r(pick(wood, i + 2), .1), 0.24, roll(i))) for i in range(N)], low=-6, top=7, db=-17.5)
# 铁皮和集装箱顶：低沉、有空腔感，收得快，不要清脆的“叮”
hol = [ring(lp(mix((pick(stone, i), 1, 0), (pick(con, i), .8, 0)), 1600), [m * j(.035) for m in (131, 188, 262, 355, 471, 640, 880, 1190)], .30) for i in range(N)]
add('stepMetal', *[mix((r(pick(stone, i)), 0.42, 0), (lp(pick(con, i), 2600), 0.7, 0), (lp(r(tap[i]), 4200), 0.34, 0), (hp(hol[i], 105), 0.64 * foot(i), 0.002), (hp(lp(decay(r(pick(plate, i), .08), .01, .16), 2600), 160), 0.32, 0.001), (hp(lp(hol[(i + 3) % N], 900), 105), 0.20, roll(i)), (lp(r(toe[i]), 3000), 0.18, roll(i))) for i in range(N)], low=-1, top=2, db=-17)
# 帆布、雨棚：绷紧的布砰地一闷，布面抖一下
add('stepCloth', *[mix((lp(pick(soft, i), 620), 0.9, 0), (r(pick(carp, i)), 0.8, 0), (ring(lp(pick(soft, i + 1), 400), [m * j(.05) for m in (74, 112, 171)], .14), 0.45, 0), (hp(r(pick(cl, i), .08), 700), 0.42, 0.012), (hp(r(pick(cl, i + 1), .1), 1500), 0.2, roll(i) + .04)) for i in range(N)], low=-5, top=9, db=-18.5)
# 水洼：鞋底先拍到底下的石头，水再往外溅，抬脚时带起几滴
add('stepWet', *[mix((lp(pick(con, i), 1700), 0.62, 0), (lp(r(tap[i]), 2600), 0.30, 0), (r(pick(wet, i)), 0.88 * foot(i), 0.001), (decay(r(pick(spl, i), .1), .04, .35), 0.30, 0.010), (hp(decay(r(pick(spl, i + 2), .15), .02, .25), 1400), 0.13, roll(i) + .05), (r(pick(wet, i + 1), .1), 0.22, roll(i))) for i in range(N)], db=-20)
# 落地：两脚前后脚砸下去，装备一颠
def land(a, b, extra, i): return mix((lp(pick(soft, i), 800), 1, 0), (a, 0.95, 0), (b, 0.72, 0.028 + .008 * i), (pick(cl, i), 0.2, 0.04), (hp(pick(belt, i), 1400), 0.12, 0.05), *extra)
raw = {k: bank[k] for k in bank}; q = lambda k, i: norm(rate(raw[k][i], 0.9))
for name, k in (('land', 'step'), ('landStone', 'stepStone'), ('landWood', 'stepWood'), ('landMetal', 'stepMetal'), ('landCloth', 'stepCloth')):
    ex = {'stepMetal': lambda i: [(hol[i], 0.55, 0.002), (hol[i + 4], 0.35, 0.03)], 'stepWood': lambda i: [(ring(lp(pick(wood, i), 900), [84, 126, 190, 288], .24), 0.6, 0)]}.get(k, lambda i: [(grain(i, .03, .22, 1700), 0.32, 0.02)])
    add(name, *[land(q(k, i), q(k, i + 4), ex(i), i) for i in range(3)], low=-5, top=5, db=-13)

gap = int(0.03 * R); mark = np.zeros(int(0.2 * R)); mark[4800:4896] = 0.95 * np.sign(np.sin(np.arange(96) * 2 * np.pi * 3000 / R)); parts, at, idx = [mark], len(mark), {}
for n, v in bank.items():
    for x in v: idx.setdefault(n, []).append([round((at - 4800) / R, 5), round(len(x) / R, 5), 1]); parts += [x, np.zeros(gap)]; at += len(x) + gap
pcm = np.clip(np.concatenate(parts), -1, 1).astype(np.float32).tobytes(); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(R), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '96k', OUT + '/steps.mp3'], input=pcm, check=True)
json.dump(idx, open(OUT + '/steps.json', 'w'), separators=(',', ':')); print({k: len(v) for k, v in idx.items()}, round(at / R, 1), '秒')
for k, v in bank.items():      # 核对：响度、长度、低中高频各占多少、变体之间差别有多大
    B = []
    for x in v: S = np.abs(np.fft.rfft(x, 48000)) ** 2; B.append([S[a:b].sum() for a, b in ((20, 250), (250, 1000), (1000, 4000), (4000, 16000))] / S.sum())
    B = np.array(B); print(f'{k:10s} {np.mean([loud(x) for x in v]):6.1f} dB  {np.mean([len(x) for x in v]) / R * 1000:4.0f} ms  低/中低/中/高 {(B.mean(0) * 100).round().astype(int)}  变体差 {(B.std(0) * 100).round().astype(int)}')
