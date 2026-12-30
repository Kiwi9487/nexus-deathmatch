"""冲刺时耳边的风，单独一条音轨 rush.mp3 和索引 rush.json。用法：rushsnd.py <素材目录> <public/next/snd>
素材是 CC0 实录，从 huggingface.co/datasets/Fhrozen/FSD50k 的 clips/dev 下载：
  351503 海边的风（elliotrambach）、432056 吹进话筒的低沉风声（otreck）、152983 塑料袋在风里抖（dianser72）
三层各是一段能无缝循环的录音，游戏里按速度分别推起来，这样从跑到冲刺是一点点变厚，不是忽然打开一个开关：
  rushLow  贴着耳朵的低频扑动    rushAir  流过去的气流    rushFlap  衣服和背带被风带得抖"""
import json, os, subprocess, sys
import numpy as np
from dsp import *

SRC, OUT = sys.argv[1], sys.argv[2]; one = lambda n: load(f'{SRC}/{n}.wav', 1)[0]


def loop(x, a, n, k_=1.2):
    """首尾等功率交叉淡化"""
    k = int(k_ * R); m = int(n * R); s = int(a * R); y = x[s:s + m + k].copy(); t = np.linspace(0, np.pi / 2, k); y[:k] = y[:k] * np.sin(t) + y[m:m + k] * np.cos(t); return y[:m]


def even(x, amt, w=0.4):
    """压平忽大忽小的部分，起伏交给游戏里按速度和步子来做"""
    k = int(w * R); e = np.sqrt(np.convolve(np.r_[x[-k:], x, x[:k]] ** 2, np.ones(k) / k, 'same')[k:-k]); return x * (np.maximum(e, e.mean() * 0.2) / e.mean()) ** -amt


def wide(x, side):
    """左右耳各听同一段风的不同时刻，中间留一部分共同的，既宽又不空"""
    y = np.roll(x, int(x.size * 0.43)); a, b = np.cos(side), np.sin(side); return np.stack([x * a + y * b, x * b + y * a])


def level(x, db): return x * 10 ** (db / 20) / np.sqrt((x ** 2).mean())


sea, puff, bag = one(351503), one(432056), one(152983)
low = wide(even(loop(lp(hp(puff, 45), 420), 0.1, 4.9), 0.5), 0.35)
# 海边的风里 4 千赫以上是话筒底噪，去掉；中频稍微托一下，不然只剩轰轰声
air = wide(even(loop(lp(eq(eq(hp(sea, 110), 700, 2.5, 0.6), 2200, 4, 0.7), 3600, 4), 0.6, 7.2), 0.6), 0.5)
flap = wide(even(loop(lp(hp(bag, 320), 5200), 0.4, 5.9), 0.55, 0.25), 0.3)
bank = {'rushLow': level(low, -24), 'rushAir': level(air, -24), 'rushFlap': level(flap, -28)}

# 每段首尾多带一小截自己的循环内容，mp3 编码在边上的失真就落不到真正播放的那一段里
pad = int(0.06 * R); gap = np.zeros((2, int(0.03 * R))); mark = np.zeros((2, int(0.2 * R))); mark[:, 4800:4896] = 0.95 * np.sign(np.sin(np.arange(96) * 2 * np.pi * 3000 / R)); parts, at, idx = [mark], mark.shape[1], {}
for n, x in bank.items():
    y = np.concatenate([x[:, -pad:], x, x[:, :pad]], 1); idx[n] = [[round((at + pad - 4800) / R, 5), round(x.shape[1] / R, 5)]]; parts += [y, gap]; at += y.shape[1] + gap.shape[1]
    X = np.abs(np.fft.rfft(x.mean(0))) ** 2; f = np.fft.rfftfreq(x.shape[1], 1 / R); print(f'{n:9s} {x.shape[1] / R:.2f}s pk{np.abs(x).max():.2f} 左右相关 {np.corrcoef(x)[0, 1]:.2f}', '/'.join(str(round(100 * X[(f >= a) & (f < b)].sum() / X.sum())) for a, b in ((0, 120), (120, 400), (400, 1000), (1000, 2500), (2500, 2e4))))
p = OUT + '/rush.mp3'; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(R), '-i', '-', '-c:a', 'libmp3lame', '-b:a', '112k', '-compression_level', '0', '-map_metadata', '-1', p], input=np.concatenate(parts, 1).T.astype(np.float32).tobytes(), check=True)
json.dump(idx, open(OUT + '/rush.json', 'w'), separators=(',', ':')); print(f'{at / R:.1f}s {os.path.getsize(p) / 1e3:.0f}KB')
