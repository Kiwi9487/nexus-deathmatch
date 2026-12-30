"""雪山基地的声音 → snow.mp3 和 snow.json，单独一条音轨，进雪山才下载，不动 sound.py 写的 index.json。
用法: snowsnd.py <素材目录> <输出目录>。素材全是 CC0：Kenney 踩雪和玻璃撞击、Fantozzi 踩沙、OpenGameArt 的风声和滴水（仓库见 sound.py 开头）。"""
import glob, json, sys, subprocess
import numpy as np
SRC, OUT = sys.argv[1], sys.argv[2]
from dsp import *
OGA = SRC + '/zuujis-cc0/'; L = SRC + '/robj1925/free-sfx-library/sounds/lavender-cc0-sounds/'; IM, BF, SP, RP = L + 'kenney_impactsounds/Audio/', L + '75-cc0-breaking-falling-hit-sfx/bfh1_', L + '40-cc0-water-splash-slime-sfx/splash_', L + 'kenney_rpgaudio/Audio/'
FZ = OGA + 's11/fantozzis-footsteps-grasssand-stone/Fantozzi-footsteps/Fantozzi-footsteps/ogg/Fantozzi-'; BOOT = OGA + 's8/metal-footsteps-on-concrete/metal_steps_48k24b/metal_steps_%02d.wav'; AV = OGA + 's3/25-sounds-from-avalanche-minigame/25_sounds_from_avalanche_minigame/'
rng = np.random.default_rng(11); bank = {}
clip = lambda x: x / (1 + (np.abs(x) / 0.96) ** 5) ** 0.2
j = lambda k=0.05: 1 + rng.uniform(-k, k)
def add(name, *v, db):
    o = []
    for x in v:
        lo, hi = -40, 60
        for _ in range(22): m = (lo + hi) / 2; lo, hi = (m, hi) if loud(clip(x * 10 ** (m / 20))) < db else (lo, m)
        o.append(clip(x * 10 ** (lo / 20)))
    bank[name] = o
def one(path, r=1, a=None, b=None, fo=0.04): x = load(path, 1)[0]; a = max(0, onset(x) - 0.001) if a is None else a; return norm(rate(cut(x, a, b, 0.001, fo), r))
pad = lambda x, n: np.pad(x, (0, max(0, n - len(x))))[:n]

snow = [one(IM + f'footstep_snow_00{i}.ogg') for i in range(5)]; sand = [one(FZ + f'Sand{k}.ogg') for k in ('L1', 'R1', 'L2', 'R2', 'L3', 'R3')]; stone = [one(FZ + f'Stone{k}.ogg', 0.92) for k in ('L1', 'R1', 'L2', 'R2', 'R3')]
soft = [one(IM + f'impactSoft_heavy_00{i}.ogg') for i in range(5)]; con = [one(IM + f'footstep_concrete_00{i}.ogg', 0.9) for i in range(5)]; tap = [one(BOOT % i, 0.82) for i in (1, 4, 5, 9, 12)]
gl = [one(IM + f'impactGlass_light_00{i}.ogg') for i in range(5)]; gm = [one(IM + f'impactGlass_medium_00{i}.ogg') for i in range(5)]; gh = [one(IM + f'impactGlass_heavy_00{i}.ogg') for i in range(5)]; grit = [one(BF + f'rock_falling_0{i}.ogg', 1.2, 0.05, 0.4) for i in (3, 5, 7)]; rock = [one(BF + 'rock_hit_01.ogg', r) for r in (0.62, 0.8, 1, 0.7)]
def crunch(i, n=0.30):
    """干雪被一层层压碎：几十个极短的沙粒声，先密后疏，叠在踩雪实录上"""
    N = int(n * R); t = 0.004; p = []; s = sand[i % 6]; h = hp(s, 1700)
    while t < n * 0.72: k = int(rng.uniform(0.002, 0.008) * R); a = rng.integers(0, max(1, len(h) - k - 1)); g = h[a:a + k] * np.hanning(k); p.append((norm(g), rng.uniform(0.25, 1) * (1 - t / n) ** 0.7, t)); t += rng.exponential(0.0042 + t * 0.022)
    return pad(mix(*p), N)
# 踩雪：靴底先压出闷响，再是一串干脆的咯吱，前掌蹬离时又一小串
add('stepSnow', *[mix((snow[i % 5], 0.9, 0), (rate(snow[(i + 2) % 5], 1.12), 0.35, 0.085), (norm(crunch(i)), 0.62, 0.002), (norm(crunch(i + 3, 0.18)), 0.30, 0.13), (hp(rate(sand[i], 0.78), 500), 0.40, 0.006), (lp(soft[i % 5], 260), 0.55, 0)) for i in range(6)], db=-18.0)
add('stepIce', *[mix((con[i], 0.8, 0), (lp(tap[i], 6000), 0.6, 0), (decay(hp(gl[i], 1800), 0.01, 0.12), 0.20, 0.002), (hp(norm(crunch(i, 0.14)), 2500), 0.24, 0.01), (decay(norm(lp(gm[i], 900)), 0.01, 0.16), 0.35, 0)) for i in range(5)], db=-18.5)
add('landSnow', *[mix((lp(soft[i], 700), 1, 0), (snow[i], 0.9, 0), (snow[i + 2], 0.5, 0.05), (norm(crunch(i, 0.42)), 0.6, 0.004), (hp(rate(sand[i], 0.7), 300), 0.5, 0.01)) for i in range(2)], db=-13.5)
def skid(k):
    n = int(0.95 * R); t = np.arange(n) / R; env = np.minimum(1, t / 0.03) * np.exp(-t * 2.0) * np.minimum(1, (0.95 - t) / 0.25); w = np.zeros(n)
    for i in range(34): s = hp(rate(sand[(i * 5 + k) % 6], rng.uniform(0.7, 1.1)), 350); a = int(rng.uniform(0, 0.85) * R); s = s[:n - a]; w[a:a + len(s)] += s * rng.uniform(0.4, 1)
    return mix((norm(w * env), 1, 0), (norm(pad(crunch(k, 0.9), n) * env), 0.4, 0), (lp(soft[k], 600), 0.6, 0), (snow[k], 0.5, 0))
add('skidSnow', skid(0), skid(1), db=-16)
# 弹着：雪是噗的一声闷响加散落，冰是崩裂加碎冰渣
add('hitSnow', *[mix((lp(soft[i], 1500), 1, 0), (snow[i], 0.7, 0), (norm(crunch(i, 0.34)), 0.5, 0.008), (hp(rate(sand[i], 0.9), 900), 0.45, 0.03)) for i in range(4)], db=-19)
add('hitIce', *[mix((rock[i], 0.8, 0), (gh[i], 0.6, 0), (hp(gm[i], 1500), 0.45, 0.012), (hp(gl[(i + 1) % 5], 2500), 0.30, 0.07), (hp(gl[(i + 3) % 5], 3000), 0.18, 0.14), (hp(grit[i % 3], 2500), 0.35, 0.04)) for i in range(4)], db=-17)
# 屋檐掉雪：一捧雪落到雪上
add('sift', *[mix((lp(soft[i], 420), 0.9, 0.05), (hp(rate(sand[i], 0.6), 250), 0.7, 0.04), (hp(rate(sand[i + 2], 0.66), 300), 0.5, 0.16), (norm(crunch(i, 0.5)), 0.35, 0.08), (rate(snow[i], 0.7), 0.8, 0.05)) for i in range(3)], db=-21)
# 阵风：从真实风声里取，慢起慢落，贴地的雪沙沙响
wind = load(OGA + 's3/windy-ambient-noise/windy_ambiance_0.ogg'); low = load(OGA + 's8/park-ambiences/park_ambience_wind.wav'); far = load(OGA + 's10/beansjam-mobile-soundpack-by-m1chiboi/sounds beansjam mobile by m1chiboi/background wind.wav')
def hiss(n, a, b):
    """被风卷着跑的雪粒打在地上：白噪声取一小段高频，随风的强弱起伏"""
    x = rng.standard_normal((2, int(n * R))); return lp(hp(x, a), b, 1)
def swell(n, a, k): t = np.linspace(0, 1, int(n * R)); return np.clip(t / a, 0, 1) ** 1.4 * np.clip((1 - t) / (1 - a), 0, 1) ** k
def bend(x, sw):
    """风越大音越高：按强弱推一条低通"""
    a, b = lp(x, 420), lp(x, 1500); return a * (1 - sw) + b * sw
def gust(i):
    n = (5.5, 7.0, 6.2)[i]; s = swell(n, (0.42, 0.5, 0.36)[i], 1.3); m = int(n * R); a = [18, 61, 107][i]; w = cut(wind, a, a + n + .01, 0.01, 0.1)[:, :m]; lo = cut(rate(low, 1), a + 20, a + 20 + n + .01, 0.01, 0.1)[:, :m]
    return (norm(bend(w, s)) * 0.8 + norm(hp(lo, 60)) * 0.35 + norm(hiss(n, 3200, 9000)) * 0.10 * s) * s
add('gust', *[gust(i) for i in range(3)], db=-20)
def loop(x, a, n, x_=3.0): k = int(x_ * R); y = x[:, int(a * R):int((a + n) * R) + k].copy(); m = int(n * R); t = np.linspace(0, np.pi / 2, k); y[:, :k] = y[:, :k] * np.sin(t) + y[:, m:m + k] * np.cos(t); return y[:, :m]
from scipy.ndimage import uniform_filter1d
def even(x, amt): e = np.sqrt(np.maximum(uniform_filter1d((x ** 2).mean(0), R // 2), 0)); return x * (np.maximum(e, e.mean() * 0.2) / e.mean()) ** -amt
def bed(n=22):
    m = int((n + 3) * R); a = norm(lp(hp(cut(wind, 30, 33.1 + n), 90), 900, 1))[:, :m]; b = norm(even(hp(cut(low, 60, 63.1 + n), 55), 0.6))[:, :m]; c = norm(cut(far, 4, 7.1 + n))[:, :m]; t = np.arange(m) / R; w = 0.72 + 0.28 * np.sin(2 * np.pi * t * 3 / n) * np.sin(2 * np.pi * t / n + 1); return loop(a * 0.34 * w + b * 0.7 + c * 0.42 + norm(hiss(n + 3, 4200, 9000)) * 0.028 * w, 0, n)
add('bed_alpine', bed(), db=-26)
# 冰洞里：风在洞口外呜咽，只剩低频；水滴另放
def cave(n=18): m = int((n + 3) * R); a = norm(lp(cut(wind, 90, 93.1 + n), 300, 3))[:, :m]; b = norm(lp(hp(cut(low, 120, 123.1 + n), 38), 140))[:, :m]; return loop(a * 0.5 + even(b, 0.7) * 0.7, 0, n)
add('bed_cave', cave(), db=-28)
# 机房的低沉嗡鸣：配电柜和暖风机，几个固定频率加一点气流
def hum(n=12): t = np.arange(int((n + 3) * R)) / R; x = sum(g * np.sin(2 * np.pi * f * t + p) for f, g, p in ((50, 1, 0), (100, .8, 1), (150, .35, 2), (200, .28, .5), (300, .12, 1.4), (400, .07, .2), (49.2, .4, 0))); a = lp(hiss(n + 3, 90, 700), 500, 1); return loop(np.stack([x, np.roll(x, 90)]) * 0.12 + norm(a) * 0.5 + norm(low[:, 40 * R:40 * R + len(t)]) * 0.2, 0, n)
add('bed_hum', hum(), db=-30)
d = load(OGA + 's10/water-drops/water drops.mp3', 1)[0][:int(150 * R)]; e = np.abs(d); hit = []; i = 0
while i < len(e) - R and len(hit) < 60:
    k = i + int(np.argmax(e[i:i + 2 * R] > 0.25)); 
    if e[k] > 0.25: hit.append(k); i = k + int(0.45 * R)
    else: i += 2 * R
hit = sorted(hit, key=lambda k: -e[k:k + 2000].max())[:5]; print('水滴', [round(k / R, 1) for k in hit])
add('drip', *[decay(hp(rate(cut(d, max(0, k / R - 0.002), k / R + 0.35, 0.001, 0.1), 0.82 * j(0.12)), 300), 0.03, 0.35) for k in hit], db=-24)
# 冰层里偶尔的低沉开裂
add('groan', *[lp(mix((rate(gh[i], 0.22), 1, 0), (rate(rock[i], 0.35), 0.7, 0.05), (rate(gm[i + 1], 0.3), 0.4, 0.35)), 900, 1) for i in range(3)], db=-22)
add('rope', *[norm(hp(one(RP + f'creak{i}.ogg', 0.62, fo=0.2), 140)) for i in (1, 2, 3)], db=-25)

gap = int(0.03 * R); mark = np.zeros(int(0.2 * R)); mark[4800:4896] = 0.95 * np.sign(np.sin(np.arange(96) * 2 * np.pi * 3000 / R)); parts, at, idx = [np.tile(mark, (2, 1))], len(mark), {}
for n, v in bank.items():
    for x in v: y = x if x.ndim > 1 else np.tile(x, (2, 1)); idx.setdefault(n, []).append([round((at - 4800) / R, 5), round(y.shape[1] / R, 5)] + ([1] if x.ndim == 1 else [])); parts += [y, np.zeros((2, gap))]; at += y.shape[1] + gap
pcm = np.clip(np.concatenate(parts, 1), -1, 1).T.astype(np.float32).tobytes(); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(R), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '128k', '-joint_stereo', '1', OUT + '/snow.mp3'], input=pcm, check=True)
json.dump(idx, open(OUT + '/snow.json', 'w'), separators=(',', ':')); print({k: len(v) for k, v in idx.items()}, round(at / R, 1), '秒')
