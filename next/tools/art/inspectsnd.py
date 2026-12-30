"""检视枪械的声音。用法: inspectsnd.py <放着各素材仓库的目录> <public/next/snd>。素材都是 CC0：机械声是真枪实录（freefirearmssfxlibrary），
手套、甩动、拍打来自 robj1925/free-sfx-library 和 zuujis-cc0 的合集。单独一条音轨 inspect.mp3，写进 index.json 的 inspect 一项；重跑 sound.py 之后要再跑一次。
名字带 _ak、_big、_pistol、_auto 的是给那一类枪单独用的录音，见 audio.js 的 KIT。"""
import glob, json, os, subprocess, sys
import numpy as np
from dsp import *

SRC, OUT = sys.argv[1], sys.argv[2]
GUN = glob.glob(SRC + '/*freefirearmssfxlibrary*/Master Tracks')[0] + '/'; LAV = glob.glob(SRC + '/robj1925*/**/lavender-cc0-sounds', recursive=True)[0] + '/'
WO, IM = LAV + 'Micro Pack - Organic Wooshes/', LAV + 'kenney_impactsounds/Audio/'; FAB = LAV + 'BB_Retail Therapy Sample Pack/'
LE = glob.glob(SRC + '/**/fantasy-weapons-and-apparel-sfx-library/weapons-apparel/sfx', recursive=True)[0] + '/'; ACT = glob.glob(SRC + '/**/action-sounds/actions/Actions', recursive=True)[0] + '/'
bank = {}


def g(k, a, b, r=1, f=90, fo=None):
    """真枪录音里的一段，a 到 b 秒；去掉话筒的低频噪声"""
    x = hp(load(glob.glob(f'{GUN}*/{k}.wav')[0], 1)[0], f); return norm(rate(cut(x, a, b, 0.004, fo or min(0.12, (b - a) * 0.45)), r))


def heft(x, k):
    """近距离录的金属声只有脆的一层；垫上同一声放低一半的闷响，才像一整块钢撞在手里"""
    m = len(x) + int(0.06 * R); low = lambda r, f: norm(cut(hp(lp(rate(x, r), f), 70), 0, m / R, 0.001, 0.16))
    return norm(mix((x, 1, 0), (low(0.5, 1100), k, 0), (low(0.33, 420), k * 0.6, 0)))


HEFT = dict(rackf=0.42, slidef=0.30, cylclose=0.36, brkclose=0.48, brkopen=0.32, pumpf=0.42, pumpb=0.30, boltfwd=0.40, boltback=0.28, rackb=0.25, boltdown=0.30, boltlift=0.20, leverin=0.34, leverout=0.24, foldlock=0.36, foldopen=0.30, leglock=0.36, legout=0.26, maglock=0.28, shellin=0.22, cylopen=0.24, slideb=0.18, hook=0.2)


def s(path, a=0, b=None, r=1, fo=0.05):
    return norm(rate(cut(load(path, 1)[0], a, b, 0.003, fo), r))


def add(name, db, *v):
    o, h = [], HEFT.get(name.split('_')[0], 0)
    for x in v:
        if h: x = heft(x, h * (1.25 if name.endswith('_big') else 0.8 if name.endswith('_pistol') else 1))
        x = x[max(0, int((onset(x, 0.06) - 0.004) * R)):].copy(); x[:96] *= np.linspace(0, 1, 96)          # 开头的空白剪掉，声音和手上的动作才对得齐
        lo, hi = -40, 60; clip = lambda y: y / (1 + (np.abs(y) / 0.96) ** 5) ** 0.2
        for _ in range(22): m = (lo + hi) / 2; lo, hi = (m, hi) if loud(clip(x * 10 ** (m / 20))) < db else (lo, m)
        x = clip(x * 10 ** (lo / 20)); e = np.abs(x); k = min(e.size, int(np.nonzero(e > e.max() * 0.004)[0][-1]) + 960); x = x[:k].copy(); n = min(960, k); x[-n:] *= np.linspace(1, 0, n); o.append(x)
    bank[name] = o


sq = lambda i, a=0, b=None, r=1: s(LE + f'quiver-leather-squeeze-{i:02d}.wav', a, b, r)
pm = [s(IM + f'impactPunch_medium_00{i}.ogg') for i in range(4)]; ml = [s(IM + f'impactMetal_light_00{i}.ogg') for i in range(4)]
rub = [hp(s(ACT + f, a, b, r, 0.08), 500) for f, a, b, r in (('Metal Rub 2.wav', 0.02, 0.5, 1.15), ('Metal Rub 1.wav', 0.5, 0.86, 1.2), ('Metal Rub 2.wav', 0.2, 0.6, 1.3))]

# 手套握上金属：皮革轻轻一紧，带一点枪身的回应
add('grab', -29, *[mix((lp(sq(i, b=0.34), 6500), 0.9, 0), (lp(pm[j], 700), 0.35, 0.02), (decay(ml[j], 0.01, 0.07), 0.10, 0.02)) for j, i in enumerate((8, 7, 13, 5))])
# 小开关、卡榫
add('latch', -25, g('D_19', 0.30, 0.46), g('D_19', 1.07, 1.24), g('D_19', 1.95, 2.12)); add('latch_ak', -23.5, g('C_3', 0.34, 0.52), g('C_3', 1.16, 1.34)); add('latch_big', -23.5, g('G_4', 0.85, 1.12), g('W_17', 0.40, 0.7))
add('magclick', -26, g('D_5', 1.205, 1.325), g('D_3', 1.43, 1.565)); add('magclick_ak', -24.5, g('C_11', 0.27, 0.36, 1.1)); add('magclick_pistol', -26, g('A_5', 0.18, 0.27, 1.15), g('A_3', 1.24, 1.34)); add('magclick_big', -24, g('W_3', 0.92, 1.05, 0.9), g('D_5', 1.205, 1.325, 0.8))
add('maglock', -23, g('D_4', 1.245, 1.42), g('D_2', 8.045, 8.25)); add('maglock_ak', -21.5, g('C_10', 0.29, 0.52)); add('maglock_pistol', -24, g('A_4', 0.89, 1.05), g('A_2', 2.34, 2.52)); add('maglock_big', -21, g('C_10', 0.29, 0.52, 0.82), g('M_9', 0.93, 1.25, 0.9))
# 弹匣在手里翻看：手套蹭着金属，里面的子弹轻轻一响
add('magturn', -30, *[mix((lp(sq(i, b=0.45), 5000), 0.7, 0), (hp(g('C_15', a, a + 0.2, r), 900), 0.35, 0.10)) for i, a, r in ((11, 0.90, 1), (5, 3.62, 1.1), (15, 0.90, 0.92))])
# 掌根把弹匣拍到底
add('magtap', -20.5, *[mix((lp(pm[i], 1500), 0.9, 0), (hp(g('C_10', 0.28, 0.5, r), 500), 0.55, 0.004), (decay(ml[i], 0.02, 0.12), 0.16, 0.004)) for i, r in ((0, 1.0), (1, 1.08), (2, 0.94))])
# 拉机柄：拉到底、松手砸回；锁在缺口里、一巴掌拍下来
add('rackb', -20.5, g('D_6', 0.38, 0.80), g('D_9', 0.33, 0.72)); add('rackb_ak', -19.5, g('C_0', 0.29, 0.68), g('C_12', 0.19, 0.56)); add('rackb_big', -19, g('W_9', 0.34, 0.75, 0.86), g('P_8', 0.83, 1.22, 0.92)); add('rackb_pistol', -21, g('G_10', 0.21, 0.6, 1.12), g('D_6', 0.38, 0.8, 1.15)); add('rackb_auto', -20, g('O_4', 0.99, 1.35))
add('rackf', -17.5, g('D_7', 0.35, 0.68), g('D_10', 0.32, 0.66)); add('rackf_ak', -16.5, g('C_1', 0.895, 1.2), g('C_13', 0.145, 0.5)); add('rackf_big', -16, g('C_13', 0.145, 0.5, 0.82), g('W_12', 2.44, 2.85, 0.88)); add('rackf_pistol', -18, g('D_10', 0.32, 0.66, 1.16), g('D_7', 0.35, 0.68, 1.12)); add('rackf_auto', -17, g('O_5', 1.18, 1.5))
add('hook', -22, g('G_10', 0.45, 0.68), g('A_12', 1.0, 1.35)); add('slap', -17.5, *[mix((g(k, a, a + 0.32), 0.9, 0.006), (lp(pm[i], 1600), 0.7, 0)) for i, (k, a) in enumerate((('D_11', 0.405), ('D_13', 0.345)))])
# 托：打开、扣住
add('foldlock', -20.5, g('G_1', 0.79, 1.15), g('D_18', 0.47, 0.8)); add('foldopen', -20.5, g('G_0', 0.46, 0.85), g('D_17', 9.83, 10.15))
# 两脚架：弹簧腿甩下来、卡住
add('legout', -21, g('D_17', 9.02, 9.4, 0.85), g('G_0', 0.46, 0.85, 0.82)); add('leglock', -20, g('D_17', 12.75, 13.1, 0.86), g('G_1', 0.79, 1.15, 0.84))
# 消音器：螺纹一圈圈蹭着转，摘下来、套回去
add('unscrew', -26, *[mix((lp(r, 7000), 0.8, 0), (lp(sq(i, b=0.3), 3500), 0.35, 0.02)) for r, i in zip(rub, (7, 8, 13))]); add('canoff', -24, *[mix((rub[i], 0.5, 0), (decay(rate(ml[i + 1], 0.8), 0.02, 0.2), 0.6, 0.10)) for i in (0, 1)]); add('canon', -23, *[mix((decay(rate(ml[i], 0.7), 0.02, 0.18), 0.8, 0), (rub[2 - i], 0.45, 0.05)) for i in (0, 1)])
# 子弹：捏出来、推回去、抛出来。霰弹是塑料壳，用装填霰弹的录音
add('shellpick', -27, *[mix((hp(g('C_16', a, a + 0.22), 700), 0.7, 0), (lp(sq(i, b=0.3), 5000), 0.4, 0)) for a, i in ((0.50, 8), (2.57, 7))]); add('shellin', -21.5, g('C_15', 0.52, 0.8), g('M_0', 0.53, 0.95), g('B_14', 1.30, 1.6))
add('hullpick', -26, *[mix((lp(g('H_7', 0.94, 1.12), 6000), 0.6, 0), (lp(sq(i, b=0.3), 4500), 0.5, 0)) for i in (8, 13)]); add('hullin', -20.5, g('H_7', 1.155, 1.55), g('H_7', 1.155, 1.55, 0.93)); add('eject', -24, hp(g('C_16', 1.90, 2.2), 1200), hp(g('C_16', 1.08, 1.4, 1.1), 1200))
# 泵动、杠杆、栓动，来回各是各的录音
add('pumpb', -18.5, g('O_0', 1.30, 1.75), g('O_4', 0.99, 1.4)); add('pumpf', -17.5, g('O_1', 1.42, 1.85), g('O_5', 1.06, 1.5))
add('leverout', -19.5, g('L_1', 0.82, 1.25), g('L_2', 0.73, 1.2)); add('leverin', -18.5, g('L_3', 0.85, 1.25), g('I_3', 0.53, 0.95))
add('boltlift', -20.5, g('M_2', 0.65, 0.95), g('B_1', 0.70, 1.05)); add('boltback', -19.5, g('M_4', 0.83, 1.25), g('B_3', 0.41, 0.82)); add('boltfwd', -18.5, g('M_6', 0.77, 1.15), g('M_5', 0.82, 1.28)); add('boltdown', -19.5, g('M_7', 0.69, 0.98), g('B_6', 0.33, 0.72))
add('boltlift_big', -19.5, g('W_6', 1.02, 1.4, 0.86), g('W_6', 4.32, 4.65, 0.86)); add('boltback_big', -18.5, g('W_9', 2.07, 2.5, 0.84), g('W_9', 0.34, 0.75, 0.84)); add('boltfwd_big', -17.5, g('W_12', 0.51, 1.0, 0.84), g('W_10', 0.39, 0.8, 0.84)); add('boltdown_big', -18.5, g('W_12', 2.44, 2.8, 0.82), g('B_6', 0.33, 0.72, 0.84))
# 折开双管、合上
add('brkopen', -19.5, g('H_0', 1.44, 1.9), g('H_4', 5.07, 5.55)); add('brkclose', -17, g('H_1', 1.07, 1.5), g('H_5', 1.17, 1.65))
# 套筒
add('slideb', -20.5, g('A_8', 0.43, 0.78), g('X_7', 1.06, 1.42), g('A_7', 0.23, 0.6)); add('slidef', -18, g('A_17', 0.88, 1.2), g('X_16', 0.90, 1.22), g('A_15', 0.94, 1.3))
# 左轮：推开、棘爪一格一格、顶退壳杆、甩合、击锤
add('cylopen', -20.5, g('V_0', 1.46, 1.8), g('V_11', 1.48, 1.82)); add('cylclose', -17.5, g('V_10', 1.44, 1.8), g('V_1', 1.19, 1.55)); add('tick', -27, *[hp(g('S_2', a, a + 0.07), 1100) for a in (0.645, 3.055, 5.735)])
add('rodin', -24, g('V_3', 0.75, 1.08)); add('rodout', -22, g('V_3', 1.14, 1.5)); add('cock', -20.5, g('S_5', 0.66, 1.0), g('S_6', 2.18, 2.6)); add('decock', -23, g('S_7', 0.45, 0.9), g('S_7', 1.78, 2.2))
# 绕指转枪：每转过一圈，枪身划过一阵风，护圈在手套上蹭一下；转完拍进掌心


def pass_(k, at, n=0.17):
    x = hp(cut(load(WO + f'{k}.wav', 1)[0], at - n, at + n, 0.01, 0.02), 220, 3); return norm(x * np.hanning(len(x)) ** 0.8)


def tops(k, m):
    e = lp(np.abs(load(WO + f'{k}.wav', 1)[0]), 12); o = []
    for _ in range(m): i = int(np.argmax(e)); o.append(i / R); e[max(0, i - int(0.12 * R)):i + int(0.12 * R)] = 0
    return [t for t in o if t > 0.18]


add('swish', -27, *[mix((pass_(k, t), 1, 0), (lp(sq(i, b=0.18), 3000), 0.10, 0.08)) for (k, t), i in zip([('Twirl 1', t) for t in tops('Twirl 1', 3)] + [('Twirl 3', t) for t in tops('Twirl 3', 2)], (7, 8, 13, 5, 12))])
add('palm', -20.5, *[mix((lp(pm[i], 2200), 0.9, 0), (lp(sq(j, b=0.3), 6000), 0.4, 0.004), (g('V_7', 0.20, 0.32), 0.14, 0.012)) for i, j in ((0, 8), (1, 7), (3, 13))])

gap = int(0.03 * R); mark = np.zeros(int(0.2 * R)); mark[4800:4896] = 0.95 * np.sign(np.sin(np.arange(96) * 2 * np.pi * 3000 / R)); parts, at, idx = [mark], len(mark), {}
for n, l in bank.items():
    for x in l:
        idx.setdefault(n, []).append([round((at - 4800) / R, 5), round(len(x) / R, 5)]); parts += [x, np.zeros(gap)]; at += len(x) + gap
        X = np.abs(np.fft.rfft(x)) ** 2; f = np.fft.rfftfreq(len(x), 1 / R); n in ('rackf','slidef','cylclose','latch','magclick_big','swish','boltfwd_big') and print(f'{n:15s} {len(x) / R:.2f}s 起{onset(x):.3f} pk{np.abs(x).max():.2f} {loud(x):6.1f} 低中高', '/'.join(str(round(100 * X[(f >= a) & (f < b)].sum() / X.sum())) for a, b in ((0, 200), (200, 2000), (2000, 3e4))))
p = OUT + '/inspect.mp3'; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '1', '-ar', str(R), '-i', '-', '-c:a', 'libmp3lame', '-b:a', '112k', '-compression_level', '0', '-map_metadata', '-1', p], input=np.concatenate(parts).astype(np.float32).tobytes(), check=True)
j = json.load(open(OUT + '/index.json')); j['inspect'] = idx; json.dump(j, open(OUT + '/index.json', 'w'), separators=(',', ':')); print(f'{at / R:.1f}s {os.path.getsize(p) / 1e3:.0f}KB')
