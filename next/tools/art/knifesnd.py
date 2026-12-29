"""刀的声音。用法: knifesnd.py <放着各素材仓库的目录> <public/next/snd>。素材和授权同 sound.py（都是 CC0 实录）。
单独一条音轨 knife.mp3，写进 index.json 的 knife 一项；重跑 sound.py 会重写 index.json，之后要再跑一次这个脚本。"""
import json, os, subprocess, sys
import numpy as np
from dsp import *

SRC, OUT = sys.argv[1], sys.argv[2]; rng = np.random.default_rng(5)
L = SRC + '/robj1925/free-sfx-library/sounds/lavender-cc0-sounds/'; S8 = SRC + '/zuujis-cc0/s8/'
WO, KN, RP, IM, WF = L + 'Micro Pack - Organic Wooshes/', L + 'Micro Pack - Kitchen Knives/', L + 'kenney_rpgaudio/Audio/', L + 'kenney_impactsounds/Audio/', L + 'warfork-cc0/sounds/weapons/'
DG, BONE = S8 + 'medieval-sound-effects-weapon-textures/medieval_sfx_textures_2_of_2/', S8 + 'fleshy-bone-breaksnap-sfx/wet_breaks/Wet Break '
bank = {}


def one(path, r=1, a=None, b=None, pre=0.004, fo=0.05):
    x = load(path, 1)[0]; a = max(0, onset(x) - pre) if a is None else a; return norm(rate(cut(x, a, b, 0.002, fo), r))


def air(path, a, b, r=1, f=240):
    """挥动的风声：去掉话筒被风吹出的低频"""
    x = hp(cut(load(path, 1)[0], a, b, 0.02, 0.07), f, 4); return norm(rate(x, r))


def add(name, db, *v):
    o = []
    for x in v:
        lo, hi = -40, 60; clip = lambda y: y / (1 + (np.abs(y) / 0.96) ** 5) ** 0.2
        for _ in range(22): m = (lo + hi) / 2; lo, hi = (m, hi) if loud(clip(x * 10 ** (m / 20))) < db else (lo, m)
        x = clip(x * 10 ** (lo / 20)); e = np.abs(x); k = min(e.size, int(np.nonzero(e > e.max() * 0.003)[0][-1]) + 960); x = x[:k].copy(); n = min(960, k); x[-n:] *= np.linspace(1, 0, n); o.append(x)
    bank[name] = o


def swell(x, peak, n):
    """风声的包络：一下子起来，刀划过眼前时最响，再收掉"""
    x = np.pad(x, (0, max(0, int(n * R) - len(x))))[:int(n * R)]; t = np.arange(len(x)) / R; return norm(x * np.where(t < peak, (t / peak) ** 1.4, np.exp(-(t - peak) / (n - peak) * 3.6)))


cl = [one(RP + f'cloth{i}.ogg') for i in (1, 2, 3)]; bone = [one(BONE + f'{i}.wav', b=0.3) for i in (5, 6, 7, 3)]; pm = [one(IM + f'impactPunch_medium_00{i}.ogg') for i in range(5)]; ph = [one(IM + f'impactPunch_heavy_00{i}.ogg') for i in range(5)]
slc = [one(RP + f'knifeSlice{i}.ogg') for i in ('', '2')]; sw = [one(WO + f'{n}.wav', fo=0.1) for n in ('Swish 1', 'Swish 5', 'Swish 6', 'Classic Swish 2', 'Swish 2', 'Classic Swish 3')]
steel = [hp(one(WF + f'blade_strike{i}.ogg'), 2200) for i in (1, 2, 3)]                      # 刀刃破风时那一点钢的声音，只垫一层
dag = [(0.46, 0.72), (0.95, 1.22), (1.5, 1.78), (2.12, 2.4)]

# 抽刀：刀刃离鞘的摩擦，末尾带一点余音；手里衣料动一下
add('knifeDraw', -23, *[mix((hp(cut(load(DG + 'Dagger Draw Slow.wav', 1)[0], a, b, 0.004, 0.18), 500) / 0.15, 0.8, 0), (lp(cl[i], 5000), 0.4, 0), (hp(one(KN + f'Small Knife - Unsheath {i + 1}.wav', 1, fo=0.2), 700), 0.55, t)) for i, (a, b, t) in enumerate(((0.30, 0.80, 0.16), (2.28, 2.80, 0.14)))])
# 轻击：短促的一下；重击：更低更长，肩膀和衣料也跟着响
add('knifeSwing', -21, *[mix((swell(hp(sw[i], 260), 0.055, 0.26), 1, 0), (swell(air(DG + 'Dagger Swing.wav', *dag[i], 1.15), 0.06, 0.24), 0.65, 0), (swell(steel[i % 3], 0.05, 0.2), 0.10, 0.008), (lp(cl[i % 3], 4000), 0.10, 0)) for i in range(4)])
add('knifeHeavy', -18.5, *[mix((swell(hp(rate(sw[4 + i % 2], 0.78), 170), 0.10, 0.42), 1, 0), (swell(air(DG + 'Seax Swing.wav', a, a + 0.35, 0.9, 180), 0.10, 0.4), 0.8, 0), (swell(steel[i], 0.09, 0.3), 0.12, 0.02), (lp(cl[i], 4500), 0.32, 0)) for i, a in enumerate((0.25, 3.18, 7.72))])
# 砍中：先是划开衣料，随后闷的一下；深的那种更沉，骨头也响
add('knifeFlesh', -15.5, *[mix((hp(slc[i % 2], 900), 0.40, 0), (pm[i], 0.95, 0.010), (hp(rate(bone[i], 0.95), 350), 0.55, 0.014), (lp(ph[i], 420), 0.45, 0.010)) for i in range(4)])
add('knifeDeep', -12.5, *[mix((hp(slc[1 - i % 2], 700), 0.40, 0), (ph[i], 1.0, 0.012), (hp(rate(bone[i + 1], 0.78), 250), 0.75, 0.018), (lp(rate(ph[i + 2], 0.7), 260), 0.7, 0.012), (hp(rate(bone[(i + 3) % 4], 0.9), 500), 0.4, 0.13)) for i in range(3)])
# 砍在硬东西上：刀刃一磕一刮，短，不拖成清脆的“叮”
tap = [one(KN + f'Big Knife - Tap {i}.wav', 0.92, b=0.22) for i in (1, 2, 3)]; scr = [one(KN + f'Small Knife - Scrape {i}.wav', 1.1, b=0.3, fo=0.15) for i in (1, 3, 5)]; ml = [one(IM + f'impactMetal_light_00{i}.ogg', 1.05) for i in range(3)]
add('knifeWall', -17.5, *[mix((decay(hp(tap[i], 300), 0.03, 0.22), 0.8, 0), (decay(ml[i], 0.015, 0.16), 0.55, 0), (decay(hp(scr[i], 1200), 0.05, 0.2), 0.38, 0.012), (lp(pm[i], 900), 0.35, 0)) for i in range(3)])

gap = int(0.03 * R); mark = np.zeros(int(0.2 * R)); mark[4800:4896] = 0.95 * np.sign(np.sin(np.arange(96) * 2 * np.pi * 3000 / R)); parts, at, idx = [mark], len(mark), {}
for n, l in bank.items():
    for x in l:
        idx.setdefault(n, []).append([round((at - 4800) / R, 5), round(len(x) / R, 5)]); parts += [x, np.zeros(gap)]; at += len(x) + gap
        X = np.abs(np.fft.rfft(x)) ** 2; f = np.fft.rfftfreq(len(x), 1 / R); print(f'{n:11s} {len(x) / R:.2f}s pk{np.abs(x).max():.2f} {loud(x):6.1f} 低中高', '/'.join(str(round(100 * X[(f >= a) & (f < b)].sum() / X.sum())) for a, b in ((0, 200), (200, 2000), (2000, 3e4))))
p = OUT + '/knife.mp3'; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '1', '-ar', str(R), '-i', '-', '-c:a', 'libmp3lame', '-b:a', '128k', '-compression_level', '0', '-map_metadata', '-1', p], input=np.concatenate(parts).astype(np.float32).tobytes(), check=True)
j = json.load(open(OUT + '/index.json')); j['knife'] = idx; json.dump(j, open(OUT + '/index.json', 'w'), separators=(',', ':')); print(f'{at / R:.1f}s {os.path.getsize(p) / 1e3:.0f}KB')
