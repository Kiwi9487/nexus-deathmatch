"""把 CC0 实录剪成游戏用的音效。用法: sound.py <放着各素材仓库的目录> <输出目录> [只做这些名字的前缀...]
素材（都是 CC0，先把用到的文件从 GitHub 取到 <目录>/<作者>/<仓库>）：
  buddingmonkey/freefirearmssfxlibrary   真枪实录：枪声与拉栓、装弹匣等机械声
  robj1925/free-sfx-library              撞击、脚步、金属、水声等（Kenney、rubberduck、Lavender 等人的录音）
  zuujis-cc0/opengameart-sound-effect-N  刀剑相击、心跳、快门、公园环境声、雾笛（本机目录名写成 sN）
  sgossner/VSCO-2-CE                     管弦乐器和打击乐器，只用在五杀连击里
  StarKnightt/skate-park、BrenoBertucci/terrarium  海鸥、海浪、鸟、风
每把枪三样东西：shot 近处的爆震（单声道），tail 户外的回声（立体声，进屋会减弱），far 远处听到的（弹道音爆、枪口、回声连在一起）。"""
import glob, json, os, sys
import numpy as np
from dsp import *
from ace import Ace

SRC, OUT = sys.argv[1], sys.argv[2]; ONLY = sys.argv[3:]
GUNS, SFX = SRC + '/buddingmonkey/freefirearmssfxlibrary', SRC + '/robj1925/free-sfx-library'; OGA = SRC + '/zuujis-cc0/'
P = lambda s: glob.glob(f'{glob.escape(GUNS)}/*/*/{s}.wav')[0]
L = SFX + '/sounds/lavender-cc0-sounds/'
rng = np.random.default_rng(7)
bank = {}


def clip(x): return x / (1 + (np.abs(x) / 0.96) ** 5) ** 0.2


def add(name, *v, db=None):
    """登记一组变体；db 是 50 毫秒窗里最响处的目标响度"""
    o = []
    for x in v:
        lo, hi = -40, 60
        for _ in range(22 if db is not None else 0):                    # 软削顶之后仍要刚好到目标响度
            m = (lo + hi) / 2; lo, hi = (m, hi) if loud(clip(x * 10 ** (m / 20))) < db else (lo, m)
        x = clip(x * 10 ** (lo / 20)) if db is not None else clip(x)
        if not name.startswith('bed'):                                  # 尾巴低到听不见就截掉，省体积
            e = np.abs(x).max(0) if x.ndim > 1 else np.abs(x); k = min(e.size, int(np.nonzero(e > e.max() * 0.0025)[0][-1]) + 960); x = x[..., :k].copy(); n = min(960, k); x[..., -n:] *= np.linspace(1, 0, n)
        o.append(x)
    bank[name] = o


# 近录音 [(文件, 起点)]，中距离录音 [(文件, 起点)]
AR = [('D_32P', 0.7), ('D_32P', 5.64)], [('D_24P', 0.54), ('D_24P', 3.9)]
AK = [('C_28P', 0.61), ('C_28P', 3.25), ('C_28P', 6.02), ('C_28P', 9.15)], [('C_31P', 0.33), ('C_31P', 4.4)]
SKS = [('U_14P', 3.57), ('U_14P', 6.75), ('U_14P', 10.21), ('U_14P', 13.29)], [('U_19P', 2.61), ('U_19P', 8.01)]
BLK = [('T_27P', 0.95), ('T_27P', 4.96)], [('T_17P', 0.86), ('T_17P', 4.25)]
TIK = [('W_29P', 0.57), ('W_29P', 5.66)], [('W_24P', 0.75), ('W_24P', 5.37)]
MOS = [('M_21P', 1.03), ('M_21P', 5.01), ('M_21P', 9.15)], [('M_26P', 1.13), ('M_26P', 6.1)]
LEV = [('L_23P', 0.57), ('L_23P', 4.12)], [('L_17P', 0.59), ('L_17P', 4.36)]
MAR = [('I_22P', 0.74), ('I_22P', 7.0)], [('I_17P', 0.6), ('I_17P', 6.84)]
NOV = [('O_21P', 0.43), ('O_21P', 3.46)], [('O_17P', 0.69), ('O_17P', 3.7)]
M12 = [('K_22P', 0.84), ('K_22P', 7.44)], [('K_17P', 0.9), ('K_17P', 7.05)]
SW = [('V_27P', 0.8), ('V_27P', 6.21)], [('V_22P', 0.67), ('V_22P', 5.5)]
A45 = [('A_42P', 0.94), ('A_42P', 5.0)], [('A_34P', 1.54), ('A_34P', 6.65)]
SUP = [('J_0', 1.05), ('J_0', 3.52), ('J_0', 5.94), ('J_0', 8.09)], [('J_3', 1.09), ('J_3', 3.4)]
CG = [('G_31P', 0.31), ('G_31P', 3.5), ('G_31P', 6.72)], [('G_20P', 0.34), ('G_20P', 2.25)]

# src 主录音；lay 叠在下面的第二支枪（变速, 音量）；low 低频重量；air 高频撕裂；len 近声长度；db/tail/far 响度；sup 消音
SPEC = {
    'nx4': dict(src=AR, lay=(SKS, 1.12, 0.55), low=0.50, air=3, len=0.24, db=-9.7, tail=-17),
    'kv7': dict(src=AK, lay=(BLK, 0.9, 0.6), low=0.65, air=1, len=0.29, db=-8.6, tail=-15),
    'b5': dict(src=AR, r=1.1, lay=(CG, 1.0, 0.6), low=0.40, air=4, len=0.2, db=-10.4, tail=-18),
    'd8': dict(src=SKS, r=0.95, lay=(TIK, 1.05, 0.7), low=0.68, air=3, len=0.36, db=-8.0, tail=-13),
    's9': dict(src=SUP, r=0.86, lay=(CG, 0.8, 0.5), low=0.31, air=0, len=0.17, db=-12.5, tail=-34, sup=1),
    'p9': dict(src=SUP, r=1.0, lay=(CG, 0.95, 0.42), low=0.28, air=0, len=0.18, db=-13.0, tail=-34, sup=1),
    'r44': dict(src=SW, r=0.86, lay=(A45, 0.8, 0.8), low=0.78, air=7, len=0.4, db=-7.4, tail=-12.5),
    'g12': dict(src=NOV, r=0.95, lay=(M12, 0.8, 0.8), low=0.87, air=0, len=0.44, db=-6.4, tail=-11.5),
    'a12': dict(src=M12, r=1.05, lay=(NOV, 1.1, 0.5), low=0.71, air=1, len=0.32, db=-7.4, tail=-13.5),
    'l7': dict(src=LEV, lay=(MAR, 0.95, 0.7), low=0.68, air=2, len=0.38, db=-7.8, tail=-12.5),
    'x50': dict(src=MOS, r=0.82, lay=(TIK, 0.72, 0.9), low=0.8, air=6, len=0.62, db=-5.6, tail=-9),
    'h6': dict(src=AK, r=0.92, lay=(SKS, 0.84, 0.7), low=0.71, air=0, len=0.25, db=-9.0, tail=-15.5),
}


def blast(f, t, r=1, n=0.4):
    x = load(P(f)); x = cut(x, t - 0.03, t + n + 0.05); o = onset(x, 0.1); return rate(hp(cut(x, max(0, o - 0.0012), o + n, 0.0006, 0.05).mean(0), 38), r)


def gun(id, s):
    near, mid = s['src']; r0 = s.get('r', 1); shots, tails, fars = [], [], []; sup = s.get('sup')
    for i in range(4 if id in ('nx4', 'kv7', 's9', 'h6') else 3):
        j = 1 + rng.uniform(-0.015, 0.015); a = norm(blast(*near[i % len(near)], r0 * j)); n2, k, g = s['lay'][0][0], s['lay'][1], s['lay'][2]
        b = norm(blast(*n2[i % len(n2)], k * j)); n = max(len(a), len(b)); a, b = np.pad(a, (0, n - len(a))), np.pad(b, (0, n - len(b)))
        if sup:
            # 消音：上层是真实消音器的“噗”和枪机声，下面垫一层只剩低频的无消音枪声
            x = squash(a, 0.45, -34, rel=0.012); x = eq(x, 2600, -3, 0.7); body = decay(lp(squash(b, 0.4), 620, 3), 0.02, 0.16); x = norm(x) * 0.75 + norm(body) * g * 1.3
            x = lp(x, 9500, 1); low = decay(norm(lp(rate(b, 0.6), 170)), 0.02, 0.2); x = mix((x, 1, 0), (low, s['low'], 0)); x = sat(norm(x), 1.6)
        else:
            c = norm(blast(*near[(i + 1) % len(near)], r0 * 0.93 * j)); c = np.pad(c, (0, max(0, n - len(c))))[:n]
            x = mix((norm(squash(a, 0.42, -40, rel=0.02)), 1, 0), (norm(squash(b, 0.42, -40, rel=0.02)), g, 0.003), (hp(norm(squash(c, 0.5, -40, rel=0.02)), 160), 0.55, 0.011))   # 三声错开几毫秒，爆震才有厚度
            low = decay(norm(lp(rate(b, 0.5), 150, 2)), 0.03, 0.11 + s['len'] * 0.5)                            # 放慢一半的同一声枪响，只留低频，当作胸口那一下
            x = eq(eq(x, 380, -2.5, 0.9), 5200, s['air'], 0.7, 'high'); x = mix((norm(x), 1, 0), (hp(low, 42), s['low'] * 0.75, 0.001))
            x = sat(norm(x), 1.7); crack = hp(a, 2200); x = norm(x) + norm(crack[:len(x)] if len(crack) >= len(x) else np.pad(crack, (0, len(x) - len(crack)))) * 0.35
        x = decay(x, s['len'] * 0.25, s['len'] * 1.5); x = x[:int(s['len'] * 1.6 * R)]; x[-1200:] *= np.linspace(1, 0, min(1200, len(x))); shots.append(x)
    for i in range(2):
        f, t = mid[i % len(mid)]; x = load(P(f)); o = t - 0.03 + onset(cut(x, t - 0.03, t + 0.2), 0.1); d = 2.6 if s['tail'] > -14 else 2.1; y = hp(cut(x, o - 0.001, o + d * r0, 0.001, 0.7), 60); y = rate(y, r0)
        if not sup:
            z = y.copy(); q = int(0.075 * R); z[:, :q] = 0; z[:, q:q + 960] *= np.linspace(0, 1, 960); z = squash(z, 0.12, -36, 0.004, 0.12); z = eq(eq(z, 220, 7, 0.6, 'low'), 3500, -2, 0.7, 'high'); tails.append(z)
        w = decay(squash(y.mean(0), 0.2, -34, rel=0.03), 0.06, 2.2); w = lp(eq(w, 240, 3, 0.8), 2600 if sup else 6500, 1); fars.append(w[:int((0.5 if sup else 1.6) * R)] * np.concatenate([np.ones(int((0.2 if sup else 1.1) * R)), np.linspace(1, 0, int((0.3 if sup else 0.5) * R)) ** 2]))
    add('shot_' + id, *shots, db=s['db']); add('far_' + id, *fars, db=-20 if sup else -11 + (s['db'] + 8) * 0.6)
    if tails: add('tail_' + id, *tails, db=s['tail'])


want = lambda name: not ONLY or any(name.startswith(o) for o in ONLY)
for k, s in SPEC.items():
    if want('shot_' + k): gun(k, s)

# ------------------------------------------------------------------ 其他声音
IM, WM, BF, HS = L + 'kenney_impactsounds/Audio/', L + '100-CC0-wood-metal-SFX/', L + '75-cc0-breaking-falling-hit-sfx/bfh1_', L + '100-CC0-SFX/'
TB, SM, RP, S2, SP = L + 'bb - Toolbox Rummaging (Sept 2021)/', L + 'bb - Smol Mechanisms (May 2021)/', L + 'kenney_rpgaudio/Audio/', L + '100-cc0-sfx-2/sfx100v2_', L + '40-cc0-water-splash-slime-sfx/splash_'
FZ, WS = OGA + "s11/fantozzis-footsteps-grasssand-stone/Fantozzi-footsteps/Fantozzi-footsteps/ogg/Fantozzi-", OGA + "s11/68-workshop-sounds/workshop/workshop/workshop - "; WF, GEM = L + 'warfork-cc0/sounds/weapons/', L + '80-CC0-RPG-SFX/'; FS = SFX + '/sounds/stargate-sample-pack/freesound/drums/'
STEEL = OGA + 's8/medieval-sound-effects-weapon-impacts/medieval_sfx_weapon_on_weapon_1_of_2/'; BOOT = OGA + 's8/metal-footsteps-on-concrete/metal_steps_48k24b/metal_steps_%02d.wav'
SKATE, TERRA = SRC + '/starknightt/skate-park/public/audio/', SRC + '/brenobertucci/terrarium/assets/audio/'


def one(path, r=1, a=None, b=None, pre=0.001, fo=0.04):
    """单声道取一段：没给起点就从起音前一毫秒开始，响度统一到 1"""
    x = load(path, 1)[0]; a = max(0, onset(x) - pre) if a is None else a; return norm(rate(cut(x, a, b, 0.001, fo), r))


def g(s, a, b, r=1): return norm(hp(rate(cut(load(P(s)).mean(0), a, b, 0.003, 0.04), r), 60))      # 枪声库里的机械声
def two(s, a, b, t):
    """拉开、放回两下，中间隔 t 秒，和手上的动作对齐"""
    x, y = g(s, *a), g(s, *b); return mix((x, np.abs(x).max() * 0.55, 0), (y, 1, t))
def j(k=0.05): return 1 + rng.uniform(-k, k)
def shape(x, hold, t60): return decay(x, hold, t60)


def resonate(x, modes, t60):
    """让一块板跟着 x 振动：每个固有频率各自衰减，越高的收得越快"""
    n = int(t60 * 1.6 * R); t = np.arange(n) / R; ir = sum(np.sin(2 * np.pi * f * t + 0.7 * k) * np.exp(-6.9 * t / (t60 / (1 + 0.28 * k))) * (1 / (1 + 0.12 * k)) for k, f in enumerate(modes)); m = len(x) + n
    y = np.fft.irfft(np.fft.rfft(x, m) * np.fft.rfft(ir, m), m); return norm(y[:n] * np.minimum(1, (n - np.arange(n)) / (0.05 * R)))


def foley():
    # 机械声：每类供弹具用自己的录音。素材里峰值前面的刮擦也留着，听得出是插进去的
    add('magout', g('D_5', 1.21, 1.72), g('D_3', 1.40, 1.80), db=-21); add('magin', g('D_4', 1.20, 1.62), g('D_2', 1.88, 2.30), db=-17.5)
    add('magout_ak', g('C_11', 0.21, 0.60), db=-20); add('magin_ak', g('C_10', 0.21, 0.55), db=-17)
    add('magout_pistol', g('X_5', 1.33, 1.70), g('X_3', 0.78, 1.10), db=-22.5); add('magin_pistol', g('X_4', 0.84, 1.10), g('X_2', 0.62, 0.95), db=-19)
    add('magout_big', g('W_5', 1.05, 1.45), g('P_7', 0.08, 0.7), db=-20); add('magin_big', g('W_4', 0.95, 1.38), g('P_6', 0.42, 0.75, 0.9), db=-17)
    add('bolt', two('D_14', (0.53, 0.63), (0.68, 0.98), 0.09), two('D_14', (0.53, 0.63), (0.69, 0.98), 0.11), db=-17); add('bolt_ak', two('C_14', (0.28, 0.40), (0.49, 0.80), 0.08), db=-16); add('bolt_pistol', g('X_23', 0.74, 1.12), db=-18.5)
    add('drop', g('D_7', 0.362, 0.62), g('D_12', 0.305, 0.6), db=-16.5); add('drop_pistol', g('X_17', 1.145, 1.4), g('X_15', 0.665, 0.9), db=-18)
    add('pump', g('O_6', 1.02, 1.52), db=-15); add('pump_auto', g('O_4', 1.02, 1.5), db=-16); add('lever', g('L_11', 0.82, 1.40), db=-16); add('slide', g('W_16', 0.36, 1.32), db=-16)
    add('shell', g('O_3', 7.10, 7.45), g('O_3', 12.02, 12.32), g('O_3', 14.97, 15.36), db=-19.5)
    add('dry', g('D_16', 0.35, 0.55), g('X_18', 0.56, 0.75), db=-24); add('low', hp(g('D_16', 0.35, 0.45, 1.25), 1500), db=-30)
    add('scope', mix((g('D_19', 0.30, 0.42, 1.3), 1, 0), (one(RP + 'cloth4.ogg'), 0.25, 0)), db=-28)
    cl = [one(RP + f'cloth{i}.ogg', j()) for i in (1, 2, 3)]; be = [one(RP + f'clothBelt{i}.ogg', j()) for i in ('', '2')]; ha = [one(RP + f'handleSmallLeather{i}.ogg', 1) for i in ('', '2')]
    add('cloth', *[lp(c, 5200, 1) for c in cl], db=-29); add('gear', *[mix((ha[i % 2], 1, 0), (hp(be[i % 2], 1500), 0.22, 0.02), (cl[i % 3], 0.3, 0)) for i in range(4)], db=-30)
    add('draw', *[mix((cl[i], 0.55, 0), (g('D_3', 5.70 - 0.05, 6.0), 0.35, 0.05), (g('D_10', 0.30, 0.55), 0.5, 0.2)) for i in (0, 1)], db=-23)
    # 脚步：靴跟落地的实录打底，叠一层橡胶底的闷声和沙粒
    grit = [one(BF + f'rock_falling_0{i}.ogg', 1.2, 0.05, 0.3) for i in (3, 5, 7)]; tap = [one(BOOT % i, 0.82) for i in (1, 4, 5, 9, 12, 17, 21)]; con = [one(IM + f'footstep_concrete_00{i}.ogg', 0.9) for i in range(5)]
    add('step', *[mix((lp(tap[i], 5200), 0.9, 0), (con[i], 0.75, 0.001), (hp(shape(grit[i % 3], 0.02, 0.16), 2000), 0.42, 0.014)) for i in range(5)], db=-18.5)
    add('stepWood', *[mix((one(IM + f'footstep_wood_00{i}.ogg', j()), 1, 0), (lp(tap[i + 1], 4200), 0.8, 0), (one(S2 + f'footstep_wood_0{i % 4 + 1}.ogg'), 0.5, 0)) for i in range(5)], db=-17.5)
    stone = [one(FZ + f'Stone{k}.ogg', 0.92 * j(0.03)) for k in ('L1', 'R1', 'L2', 'R2', 'R3')]; plate = [one(IM + f'impactMetal_heavy_00{i}.ogg', 0.5 * j()) for i in range(5)]
    # 钢板：靴子落地的实录激起整块板的共振，低沉、有空腔感，收得快；不要清脆的“叮”
    hollow = [resonate(lp(mix((stone[i], 1, 0), (con[i], 0.8, 0)), 1600), [m * j(0.025) for m in (146, 203, 278, 362, 471, 618, 836, 1130)], 0.30) for i in range(5)]
    add('stepMetal', *[mix((stone[i], 0.55, 0), (lp(con[i], 2600), 0.7, 0), (hp(hollow[i], 110), 0.62, 0.002), (hp(lp(shape(plate[i], 0.01, 0.16), 2600), 160), 0.34, 0.001), (hp(shape(ge2, 0.005, 0.06), 1500), 0.05, 0.035)) for i, ge2 in enumerate(tap[:5])], db=-17)
    # 滑铲：身体压下去的一声，衣料和鞋底一路磨着沙粒，越来越慢
    scr = load(WS + 'quiet scrape.wav', 1)[0]; sand = [one(FZ + f'Sand{k}.ogg', 1) for k in ('L1', 'L2', 'L3', 'R1', 'R2', 'R3')]
    def skid(k):
        n = int(0.95 * R); t = np.arange(n) / R; env = np.minimum(1, t / 0.03) * np.exp(-t * 2.3) * np.minimum(1, (0.95 - t) / 0.25); a = (0.55, 2.1)[k]
        body = norm(hp(cut(scr, a, a + 0.95), 220)[:n]) ; body = np.pad(body, (0, n - len(body))) * env
        dots = [(hp(sand[(i * 5 + k) % 6], 500), 0.62 * (1 - i / 11) ** 0.8, 0.02 + 0.075 * i + rng.uniform(0, 0.03)) for i in range(10)]
        return mix((lp(soft[k], 700), 0.55, 0), (norm(body), 1.0, 0.01), *dots, (cl[k], 0.55, 0.0), (hp(be[k], 1500), 0.16, 0.05), (lp(tap[k], 3000), 0.35, 0))

    wet = [one(S2 + f'footstep_wet_0{i}.ogg') for i in (1, 2, 3)]; add('stepWet', *[mix((lp(con[i], 1500), 0.6, 0), (wet[i % 3], 0.9, 0), (one(SP + f'{i + 3:02d}.ogg', 0.9 * j()), 0.35, 0.01)) for i in range(5)], db=-20)
    add('splash', *[mix((one(SP + f'{i:02d}.ogg', 0.85), 1, 0), (one(SP + f'{i + 3:02d}.ogg', 1.15), 0.5, 0.05)) for i in (3, 6, 9)], db=-19)
    soft = [one(IM + f'impactSoft_heavy_00{i}.ogg') for i in range(3)]; lea = one(RP + 'dropLeather.ogg', 0.9)
    add('land', *[mix((lp(soft[i], 900), 1, 0), (con[i], 0.7, 0), (con[i + 2], 0.5, 0.035), (cl[i], 0.18, 0.04), (hp(shape(grit[i], 0.02, 0.2), 1800), 0.4, 0.02), (lp(tap[i], 5000), 0.6, 0.004)) for i in range(2)], db=-13)
    add('skid', skid(0), skid(1), db=-16)
    # 攀爬：手掌拍上边沿，撑起身体时衣料和装备的摩擦，靴子蹬一下墙
    pat = [one(IM + f'impactSoft_medium_00{i}.ogg', 1.1) for i in (0, 2)]
    add('climb', *[mix((pat[i], 0.9, 0), (hp(con[i], 400), 0.3, 0.004), (pat[1 - i], 0.6, 0.07), (cl[i], 0.7, 0.10), (ha[i], 0.7, 0.16), (hp(be[i], 1200), 0.25, 0.2), (hp(sand[i * 3], 400), 0.45, 0.28), (lp(tap[i + 2], 3000), 0.4, 0.27), (cl[i + 1], 0.5, 0.36)) for i in (0, 1)], db=-19)
    add('body', *[mix((lp(lea, 1400), 1, 0), (soft[i], 0.8, 0.09), (lp(tap[i], 1500), 0.4, 0.17), (cl[i], 0.35, 0.02), (hp(be[0], 2000), 0.10, 0.12)) for i in range(2)], db=-13)
    # 弹着点
    rk = [one(BF + f'rock_hit_01.ogg', r) for r in (0.62, 0.8, 1, 0.7)]; rf = [one(BF + f'rock_falling_0{i}.ogg', 1, 0.05, 0.75, fo=0.3) for i in (1, 3, 5, 8)]; sn = one(TB + 'SNAP.wav', 0.8, b=0.12)
    add('stone', *[mix((rk[i], 1, 0), (lp(sn, 5000), 0.7, 0), (con[i], 0.5, 0), (rf[i], 0.22, 0.05)) for i in range(4)], db=-18.5)
    mh = [one(WM + f'metal_hit_0{i}.ogg', r) for i, r in ((2, 0.55), (4, 0.9), (5, 0.8), (1, 0.75))]; ms = [one(WM + f'metal_sheet_0{i}.ogg', 0.85) for i in (1, 2, 4, 5)]
    add('metal', *[mix((mh[i], 1, 0), (ms[i], 0.45, 0.001), (lp(sn, 6000), 0.4, 0)) for i in range(4)], db=-15); wh = [one(BF + f'wood_hit_0{i}.ogg', 0.95) for i in (1, 2, 3)]
    add('wood', *[mix((wh[i], 1, 0), (one(WM + f'wood_cracking_0{i + 1}.ogg', 1.2, b=0.22), 0.4, 0.004), (lp(sn, 4500), 0.4, 0)) for i in range(3)], db=-17.5)
    add('ricochet', one(WF + 'ric1.ogg', 1.15), one(WF + 'ric2.ogg', 1.3), one(WF + 'ric1.ogg', 0.9), db=-21)
    # 子弹擦过：就是超音速弹头的激波，从中距离录音里切出枪口声到达之前的那一下
    cr = [norm(hp(cut(load(P(f)).mean(0), t, t + d, 0.0005, 0.012), 900)) for f, t, d in (('D_24P', 0.536, 0.03), ('C_31P', 0.326, 0.02), ('M_26P', 1.126, 0.018))]; wo = one(L + 'Micro Pack - Organic Wooshes/Twirl Smol 3.wav', 3.2, 0.2, 0.75, fo=0.2)
    add('whiz', *[mix((c, 1, 0), (hp(wo, 900), 0.35, 0.0)) for c in cr], db=-20)
    co = one(GEM + 'item_coins_01.ogg', 1.5); mt = one(HS + 'metal_11.ogg', 1.55)
    add('casing', *[hp(mix((co, 1, 0) if i % 2 else (mt, 1, 0), (one(HS + 'metal_11.ogg', 1.75 * j(0.08)), 0.4, rng.uniform(0.09, 0.13)), (mt, 0.18, rng.uniform(0.18, 0.24))), 1800) for i in range(4)], db=-24)
    pl = [one(SM + f'Spring Loaded Plastic {i}.wav', 1.1) for i in (4, 3)]; ge = [one(IM + f'impactGeneric_light_00{i}.ogg', 1.2) for i in range(3)]; add('hull', *[mix((ge[i], 1, 0), (ge[i + 1], 0.45, 0.11), (ge[i], 0.2, 0.2), (hp(pl[i], 700), 0.2, 0)) for i in range(2)], db=-24)
    # 打在人身上：对方那里是闷的一声，自己耳边另有一声短促的确认
    pm = [one(IM + f'impactPunch_medium_00{i}.ogg', j()) for i in range(5)]; ph = [one(IM + f'impactPunch_heavy_00{i}.ogg') for i in range(5)]; bo = [one(OGA + f's8/fleshy-bone-breaksnap-sfx/wet_breaks/Wet Break {i}.wav', b=0.2) for i in (5, 6, 7)]
    add('flesh', *[mix((pm[i], 1, 0), (hp(bo[i], 500), 0.5, 0.003), (cl[i], 0.2, 0)) for i in range(3)], db=-15)
    ham = one(WM + 'hammer_04.ogg'); hz = one(WM + 'metal_hit_05.ogg'); tink = one(HS + 'bell_02.ogg'); gl = one(HS + 'glass_02.ogg')
    add('hit', *[mix((hp(pm[i], 150), 0.8, 0), (hp(ge[i], 900), 0.55, 0), (hp(sn, 2500), 0.35, 0)) for i in range(3)], db=-17)
    add('head', *[mix((hz, 0.9, 0), (rate(ham, r), 0.8, 0.001), (shape(tink, 0.02, 0.35), 0.5, 0.002), (hp(ph[i], 90), 0.6, 0), (hp(bo[i], 800), 0.25, 0.012)) for i, r in ((0, 1), (1, 0.94))], db=-12.5)
    add('hurt', *[mix((ph[i], 1, 0), (hp(bo[i], 400), 0.35, 0.004), (lp(cl[i], 3000), 0.3, 0.01), (lp(soft[i], 300), 0.6, 0)) for i in range(3)], db=-11.5)
    hb = load(OGA + 's11/heartbeat-sounds/heartbeat_slow_0.wav', 1)[0]; add('beat', norm(cut(hb, 0, 1.0, 0.002, 0.1)), db=-14)
    # 自己倒下：重重一声，枪落地，低沉的余响
    tim = one(FS + 'rimshot/573256__sorinious-genious__timpani-rimshot-4.wav', 0.5, fo=0.5); gong = one(HS + 'gong_02.ogg', 0.42, fo=0.5)
    add('down', mix((lp(ph[1], 1500), 1, 0), (lp(tim, 420), 0.9, 0), (lp(gong, 700), 0.35, 0.03), (lp(lea, 1200), 0.5, 0.32), (one(WM + 'metal_falling_02.ogg', 0.8), 0.2, 0.42))[:int(2.2 * R)] * np.linspace(1, 0, int(2.2 * R)) ** 0.7, db=-10)
    ph0 = one(OGA + 's10/camera/photo.ogg', 0.92, 0.1, 0.32); add('freeze', mix((ph0, 1, 0), (lp(rate(ph[0], 0.7), 300), 0.45, 0.03), (hp(one(STEEL + 'Sabre Norse Sword Blade on Blade.wav', 0.5, 12.47, 12.9), 1500), 0.12, 0.04)), db=-16)
    ck = one(TB + 'Flashlight Clicky 1.wav', 1.1, b=0.08); add('click', hp(ck, 250), db=-27); add('hover', hp(one(SM + 'Click Button 3.wav', 1.5, b=0.05), 900), db=-36)


# ------------------------------------------------------------------ 击杀与对局
LADDER = [293.66, 349.23, 392, 440, 523.25, 587.33]                    # 连杀往上走的音高


def ring(f, r, g=1, p=0, t=0, to=None):
    """真铃铛变调到 f：bell_01 的低分音在 1856 Hz"""
    x = load(HS + 'bell_01.ogg', 1)[0]; x = cut(x, 0.028, 1.28, 0.0015, 0.5); y = norm(rate(x, f * r / 1856)); return pan(decay(y, 0.05, to) if to else y, p), g, t


def score():
    ph = one(IM + 'impactPunch_heavy_001.ogg'); ph2 = one(IM + 'impactPunch_heavy_003.ogg'); hit = one(WM + 'metal_hit_05.ogg'); ham = one(WM + 'hammer_04.ogg'); snap = one(TB + 'SNAP.wav', b=0.1); rim = one(FS + 'rimshot/511382__pjhedman__se1-rim.wav')
    steel = lambda r: norm(rate(cut(load(STEEL + 'Sabre Norse Sword Blade on Blade.wav'), 12.468, 13.0, 0.0005, 0.25), r)); tink = one(HS + 'bell_02.ogg'); glass = one(HS + 'glass_02.ogg'); bone = one(OGA + 's8/fleshy-bone-breaksnap-sfx/wet_breaks/Wet Break 7.wav', b=0.14); slam = g('D_7', 0.36, 0.5)
    crash = load(FS + 'cymbal/crash/104210__minorr__crash-paiste-pst5-17-left-ff.wav'); crash = norm(hp(cut(crash, 0.1, 2.0, 0.004, 1.2), 1800)); tim = one(FS + 'rimshot/573256__sorinious-genious__timpani-rimshot-4.wav', 0.75, fo=0.4)
    for head in (0, 1):
        for i, f in enumerate(LADDER):
            if i == 4: continue                                           # 五杀另有专门的连击
            q = f / LADDER[0]
            # 第一下：拳头般的闷击、枪机砸上的脆响、钢刀相击的嘶鸣，三样同时到
            p = [(pan(shape(hp(ph, 60), 0.03, 0.3), 0), 0.66, 0), (pan(shape(lp(rate(ph2, 0.62), 170), 0.03, 0.25), 0), 0.42, 0), (pan(hp(snap, 1200), 0), 0.45, 0), (pan(hp(slam, 900), 0.15), 0.45, 0.002), (steel(0.5 * q ** 0.5), 0.6, 0.004), (pan(rim, -0.1), 0.4, 0)]
            # 紧跟着的钟声给出音高，连杀时一声比一声高，也更亮、更长
            p += [ring(f, 2, 0.72 + 0.05 * i, -0.2, 0.012, 1.5 + 0.1 * i), ring(f, 4, 0.28 + 0.05 * i, 0.3, 0.016, 0.8 + 0.1 * i)]
            if i: p.append(ring(f, 3, 0.26 + 0.04 * i, -0.4, 0.085, 1.1))
            if i == 5: p += [(crash, 0.18, 0.01), (pan(lp(tim, 900), 0), 0.5, 0)]
            if head: p += [(pan(hit, 0), 0.55, 0), (pan(ham, 0.1), 0.5, 0.001), (pan(rate(tink, 0.94), -0.1), 0.42, 0.002), (pan(hp(glass, 1500), 0.35), 0.28, 0.018), (pan(hp(bone, 600), -0.3), 0.3, 0.006)]
            x = mix(*p); x = sat(norm(x), 1.5); add(('killh' if head else 'kill') + str(i), decay(x[:, :int(1.7 * R)], 0.9, 1.6), db=-6.8 if head else -7.4)
    ace = Ace(SRC + '/sgossner/VSCO-2-CE', SFX, STEEL + 'Sabre Norse Sword Blade on Blade.wav')
    add('ace_heavy', ace('heavy'), db=-6.4)
    # 对局提示：定音鼓、铃和吊镲
    add('beep', pan(mix((rim, 0.6, 0), (one(FS + 'bongo/579853__curesforbrokenhearts__lp-matador-bongo-drum-hembra.wav', 1.14, b=0.4), 1, 0)), 0), db=-20)
    add('go', mix((pan(tim, 0), 1, 0), (pan(lp(rate(ph, 0.6), 220), 0), 0.8, 0), (crash, 0.35, 0), (pan(hp(slam, 600), 0), 0.4, 0), ring(293.66, 2, 0.25, -0.2, 0.01), ring(440, 2, 0.2, 0.2, 0.09))[:, :int(2.2 * R)] * np.linspace(1, 0, int(2.2 * R)), db=-12)
    add('win', mix((pan(tim, 0), 1, 0), (crash, 0.4, 0), *[ring(f, 2, 0.32, p, t) for f, t, p in ((293.66, 0, -0.3), (440, 0.13, 0.3), (587.33, 0.26, -0.2), (739.99, 0.39, 0.2), (880, 0.56, 0))], (pan(tim, 0), 0.7, 0.56), (crash, 0.3, 0.56))[:, :int(3.8 * R)] * np.minimum(1, np.linspace(3, 0, int(3.8 * R))), db=-12)
    add('lose', mix((pan(rate(tim, 0.7), 0), 1, 0), *[ring(f, 1, 0.4, p, t) for f, t, p in ((440, 0, -0.2), (349.23, 0.24, 0.2), (293.66, 0.5, 0))], (pan(lp(one(HS + 'gong_02.ogg', 0.5, fo=0.6), 800), 0), 0.5, 0.5))[:, :int(3.6 * R)] * np.minimum(1, np.linspace(2.5, 0, int(3.6 * R))), db=-12)


# ------------------------------------------------------------------ 环境：循环的底声和偶尔的叫声
def loop(x, a, n, x_=2.0):
    """首尾等功率交叉淡化，循环处听不出接缝"""
    k = int(x_ * R); y = x[:, int(a * R):int((a + n) * R) + k].copy(); m = int(n * R); t = np.linspace(0, np.pi / 2, k); y[:, :k] = y[:, :k] * np.sin(t) + y[:, m:m + k] * np.cos(t); return y[:, :m]


def even(x, amt=0.6):
    """把底声里忽大忽小的部分压平"""
    e = np.sqrt(np.convolve((x ** 2).mean(0), np.ones(R // 2) / (R // 2), 'same')); return x * (np.maximum(e, e.mean() * 0.2) / e.mean()) ** -amt


def ambience():
    OG = OGA + 's8/park-ambiences/park_ambience_'; birds = load(OG + 'birds.wav'); wind = load(OG + 'wind.wav')
    add('bed_wind', even(loop(hp(wind, 70), 60, 17)), db=-27); add('bed_birds', even(loop(hp(birds, 180), 240, 18), 0.5), db=-27)
    add('bed_sea', loop(hp(load(SKATE + 'waves.mp3', 1), 150), 2, 18), db=-20); add('bed_surf', even(loop(lp(hp(load(TERRA + 'waves.ogg'), 60), 1400), 2, 12), 0.4), db=-27)
    add('bed_fountain', loop(hp(load(S2 + 'loop_water_02.ogg', 1), 200), 0, 7, 1), db=-20); add('bed_city', even(loop(lp(hp(load(S2 + 'loop_highway.ogg'), 50), 900), 0, 14)) , db=-28)
    gu = hp(load(SKATE + 'seagulls.mp3', 1)[0], 700); add('gull', *[norm(cut(gu, a, b, 0.05, 0.3)) for a, b in ((0.3, 6.0), (6.6, 8.9), (7.4, 12.2), (12.3, 14.4))], db=-20)
    bi = hp(load(TERRA + 'birds.ogg', 1)[0], 1200); add('bird', *[norm(cut(bi, a, b, 0.03, 0.2)) for a, b in ((0.1, 3.0), (5.0, 7.6), (15.0, 17.4), (24.4, 27.9))], db=-22)
    fog = load(OGA + 's4/foghorn-kinda-gross/foghorn_kinda_gross.mp3', 1)[0]; fog = norm(lp(rate(fog, 0.8), 700, 3)); add('horn', fog, db=-15)
    # 教堂钟：真钟声放慢一倍多，再叠一次高八度的泛音
    b = one(IM + 'impactBell_heavy_001.ogg', 0.62, fo=0.8); b2 = one(HS + 'bell_01.ogg', 0.33, fo=0.8); toll = mix((lp(b, 2600), 1, 0), (lp(b2, 3000), 0.18, 0.004)); add('bell', mix((toll, 1, 0), (toll, 0.9, 2.1)), db=-14)
    add('creak', *[norm(hp(one(RP + f'creak{i}.ogg', 0.5, fo=0.2), 120)) for i in (1, 2, 3)], db=-24)


for f, names in ((foley, 'mag bolt drop pump lever slide shell dry low scope cloth gear draw step splash land skid climb body stone metal wood ricochet whiz casing hull flesh hit head hurt beat down freeze click hover'), (score, 'kill ace beep go win lose'), (ambience, 'bed gull bird horn bell creak')):
    if not ONLY or any(n.startswith(o) or o.startswith(n) for o in ONLY for n in names.split()): f()

# ------------------------------------------------------------------ 打包：接成四条长音轨，开头放一声定位脉冲，网页里按它对齐解码延迟
def pack(file, names, ch, kbps):
    import subprocess
    gap = int(0.03 * R); mark = np.zeros(int(0.2 * R)); mark[4800:4800 + 96] = 0.95 * np.sign(np.sin(np.arange(96) * 2 * np.pi * 3000 / R)); parts, at, idx = [np.tile(mark, (ch, 1))], len(mark), {}
    for n in names:
        for x in bank[n]:
            x = x[0] if x.ndim > 1 and x.shape[0] == 1 else x; y = (x if x.ndim > 1 else np.tile(x, (2, 1))) if ch == 2 else (x.mean(0) if x.ndim > 1 else x)[None]
            idx.setdefault(n, []).append([round((at - 4800) / R, 5), round(y.shape[1] / R, 5)]); parts += [y, np.zeros((ch, gap))]; at += y.shape[1] + gap
    pcm = np.clip(np.concatenate(parts, 1), -1, 1).T.astype(np.float32).tobytes(); p = f'{OUT}/{file}.mp3'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', str(ch), '-ar', str(R), '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', '-compression_level', '0', '-map_metadata', '-1', p], input=pcm, check=True)
    print(file, f'{at / R:.0f}s', f'{os.path.getsize(p) / 1e6:.2f}MB'); return idx


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); np.savez(OUT + '/bank.npz', **{f'{k}#{i}': x.astype(np.float32) for k, v in bank.items() for i, x in enumerate(v)})
    for k, v in bank.items():
        x = v[0].mean(0) if v[0].ndim > 1 else v[0]; X = np.abs(np.fft.rfft(x[:int(0.3 * R)])) ** 2; f = np.fft.rfftfreq(min(len(x), int(0.3 * R)), 1 / R); t = X.sum()
        print(f'{k:14s} x{len(v)} {len(x) / R:.2f}s pk{np.abs(x).max():.2f} {loud(v[0]):6.1f} 低中高', '/'.join(str(round(100 * X[(f >= a) & (f < b)].sum() / t)) for a, b in ((0, 200), (200, 2000), (2000, 3e4))), '削顶%.1f%%' % (100 * np.mean(np.abs(x[:4800]) > 0.9)))
    if not ONLY:
        wide = [k for k in bank if k.startswith(('tail', 'kill', 'ace')) or k in ('beep', 'go', 'win', 'lose')]; amb = [k for k in bank if k.startswith('bed')]; far = ['gull', 'bird', 'horn', 'bell', 'creak']; core = [k for k in bank if k not in wide + amb + far]
        json.dump({'core': pack('core', core, 1, 128), 'wide': pack('wide', wide, 2, 160), 'amb': pack('amb', amb, 2, 112), 'far': pack('far', far, 1, 80)}, open(f'{OUT}/index.json', 'w'), separators=(',', ':'))
