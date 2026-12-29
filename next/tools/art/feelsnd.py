"""喘息和碎甲的声音，单独一条音轨 feel.mp3，写进 index.json。用法：feelsnd.py <素材目录> <public/next/snd>
素材都是 CC0 实录：
  <目录>/free-sfx-library    robj1925/free-sfx-library（rubberduck 的碎裂声、Kenney 的重击声）
  <目录>/br/<编号>.wav       Freesound 录音，从 huggingface.co/datasets/Fhrozen/FSD50k 的 clips/dev 下载：
    317478 喘不上气的喘息（Drkvixn91）、344415 和 344417 倒吸一口气（jawbutch）、233606 瓷盘摔碎（Agaxly）
重跑 sound.py 会重写 index.json，之后要再跑一次这个。"""
import json, os, subprocess, sys
import numpy as np
from dsp import *

SRC, OUT = sys.argv[1], sys.argv[2]; L = SRC + '/free-sfx-library/sounds/lavender-cc0-sounds/'; BR = SRC + '/br/'
bk = lambda n: load(L + f'75-cc0-breaking-falling-hit-sfx/bfh1_{n}.ogg'); im = lambda n: load(L + f'kenney_impactsounds/Audio/{n}.ogg'); bank = {}
loud = lambda x: 10 * np.log10(np.convolve((x ** 2).mean(0) if x.ndim > 1 else x ** 2, np.ones(2400) / 2400, 'valid').max() + 1e-12) if x.shape[-1] > 2400 else -99
clip = lambda y: y / (1 + (np.abs(y) / 0.96) ** 5) ** 0.2

def add(name, db, *v):
    o = []
    for x in v:
        lo, hi = -40, 60
        for _ in range(22): m = (lo + hi) / 2; lo, hi = (m, hi) if loud(clip(x * 10 ** (m / 20))) < db else (lo, m)
        x = clip(x * 10 ** (lo / 20)); e = np.abs(x).max(0); k = min(e.size, int(np.nonzero(e > e.max() * 0.003)[0][-1]) + 960); x = x[:, :k].copy(); n = min(960, k); x[:, -n:] *= np.linspace(1, 0, n); o.append(x)
    bank[name] = o

# 喘息：每段一吸一呼。近距离、闷在头盔里：去掉低频的喷麦声，压掉太尖的齿音
P = load(BR + '317478.wav'); helmet = lambda x: lp(eq(eq(hp(x, 200, 6), 620, 3.5, 0.9), 3200, -4, 0.8), 6800)
add('pant', -21, *[squash(helmet(cut(P, a, b, 0.012, 0.10)), 0.18, -34, 0.01, 0.15) for a, b in ((0.95, 1.80), (2.56, 3.45), (3.48, 4.40), (4.76, 5.80), (5.84, 7.05))])
add('gasp', -18, *[helmet(cut(load(BR + f'{i}.wav'), a, b, 0.004, 0.08)) for i, a, b in ((344415, 0.12, 0.62), (344417, 0.08, 0.42))])

# 碎甲：先是一记重击，紧跟着陶瓷板炸开，再是碎片哗啦落下
D = cut(load(BR + '233606.wav'), 0.172, 1.2, 0.0005, 0.2)
def crack(i, r):
    pl, gl = im(f'impactPlate_heavy_00{i}'), bk(('glass_breaking_05', 'glass_breaking_02', 'glass_breaking_03')[i])
    return mix((norm(lp(rate(pl, 0.72), 190)), 0.55, 0), (norm(hp(pl, 260)), 0.50, 0), (norm(decay(hp(rate(D, r), 420), 0.05, 0.62)), 0.95, 0.006), (norm(decay(hp(rate(gl, 1.08), 2200), 0.10, 0.7)), 0.34, 0.012), (pan(norm(decay(hp(bk('rock_breaking_03'), 700), 0.2, 0.8)), (-0.4, 0.4, -0.2)[i]), 0.22, 0.11), (pan(norm(hp(bk('glass_falling_01'), 1800)), (0.5, -0.5, 0.3)[i]), 0.12, 0.20))
add('crack', -11, *[eq(crack(i, r), 3400, -2.5, 0.7) for i, r in enumerate((0.80, 0.87, 0.74))])
# 自己的护甲碎了：贴着胸口，更闷更沉
add('crackSelf', -12.5, *[mix((norm(lp(rate(im(f'impactPlate_heavy_00{i}'), 0.6), 240)), 1.0, 0), (norm(lp(decay(rate(D, r), 0.05, 0.4), 3600)), 0.75, 0.004), (norm(lp(hp(bk('rock_breaking_02'), 300), 5000)), 0.3, 0.05)) for i, r in ((0, 0.62), (2, 0.68))])

gap = np.zeros((2, int(0.03 * R))); mark = np.zeros((2, int(0.2 * R))); mark[:, 4800:4896] = 0.95 * np.sign(np.sin(np.arange(96) * 2 * np.pi * 3000 / R)); parts, at, idx = [mark], mark.shape[1], {}
for n, l in bank.items():
    for x in l:
        idx.setdefault(n, []).append([round((at - 4800) / R, 5), round(x.shape[1] / R, 5)]); parts += [x, gap]; at += x.shape[1] + gap.shape[1]
        X = np.abs(np.fft.rfft(x.mean(0))) ** 2; f = np.fft.rfftfreq(x.shape[1], 1 / R); print(f'{n:9s} {x.shape[1] / R:.2f}s pk{np.abs(x).max():.2f} {loud(x):6.1f} 低中高', '/'.join(str(round(100 * X[(f >= a) & (f < b)].sum() / X.sum())) for a, b in ((0, 200), (200, 2000), (2000, 3e4))))
p = OUT + '/feel.mp3'; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(R), '-i', '-', '-c:a', 'libmp3lame', '-b:a', '144k', '-compression_level', '0', '-map_metadata', '-1', p], input=np.concatenate(parts, 1).T.astype(np.float32).tobytes(), check=True)
j = json.load(open(OUT + '/index.json')); j['feel'] = idx; json.dump(j, open(OUT + '/index.json', 'w'), separators=(',', ':')); print(f'{at / R:.1f}s {os.path.getsize(p) / 1e3:.0f}KB')
