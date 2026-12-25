"""五杀连击「登登、登登——」：三下往上走的重击，第四下开成一片。
用真实乐器录音叠出来：VSCO 2 Community Edition（CC0，sgossner/VSCO-2-CE）的低音鼓、定音鼓、铁砧、刹车鼓、管钟、钢琴、长号、小号、吊镲和大锣。
三种音色：steel 金属，brass 铜管，heavy 更低更快。"""
import glob
import numpy as np
from dsp import *

# kiwi 哼的调子：登登，停一拍，登登——。(音高, 每一下落在第几秒, 音头之后往下滑几个半音)；秒数要和 client/audio.js 的 ACE 一致
DEF = ((392, 415.3, 466.2, 523.25), (0, 0.125, 0.39, 0.5), (0, 1.0, 0))
STYLE = {'steel': (0.13, 0.045, 2.2), 'brass': (0.13, 0.045, 1.9), 'heavy': (0.108, 0.06, 2.8)}      # 每下的间隔、最后一下前多留的一口气、饱和
BR = 'Brass/Tenor Trombone/stac/tenortbn_stac_{}_v4_rr1.wav'; TP = 'Brass/Trumpet/stac/Sum_SHTrumpet_stac_{}_v3_rr1.wav'; UP = 'Keys/Upright Nr1/UR1_{}_f_RR1.wav'
SET = {                                                                   # 每样乐器的 (实测音高, 文件)
    'piano': [(f, UP.format(n)) for f, n in ((65.4, 'C2'), (98, 'G2'), (130.8, 'C3'), (196, 'G3'), (261.6, 'C4'), (392, 'G4'), (523.3, 'C5'))],
    'bone': [(f, BR.format(n)) for f, n in ((116.5, 'A#1'), (174.6, 'F2'), (233, 'A#2'), (292, 'D3'), (348, 'F3'))],
    'trumpet': [(f, TP.format(n)) for f, n in ((312, 'D#3'), (466, 'A#3'), (590.5, 'D4'), (698, 'F4'), (880, 'A4'))],
    'bell': [(f, f'Percussion/TB_hit_{n}_v4_rr1.wav') for f, n in ((523.3, 'C4'), (784, 'G4'), (1046.5, 'C5'))],
    'brake': [(524.5, 'Percussion/BrakeDrum1_Hammer_v3_Sum.wav')],
}


class Ace:
    def __init__(self, vsco, sfx, blade):
        self.V = vsco + '/'; P = self.V + 'Percussion/'; find = lambda n: glob.glob(f'{glob.escape(sfx)}/**/{n}', recursive=True)[0]
        self.drum = self.src(P + 'BDrumNewhit_v7_rr1_Sum.wav', 1.6); self.timp = self.src(P + 'Timpani/Timpani3_Hit_v4_rr1_Sum.wav', 1); self.anvil = hp(self.src(P + 'Anvil_Hit1_v3_Sum.wav', 1.2), 2400)
        self.punch = hp(self.src(find('impactPunch_heavy_001.ogg'), 0.5), 65); self.snap = hp(self.src(find('SNAP.wav'), 0.1), 1400); self.blade = cut(load(blade, 1)[0], 12.468, 13.0, 0.0005, 0.25)
        self.crash = hp(self.src(P + 'cymbal-crash1_ff_rr1.wav', 2.8, fo=1.8, ch=2), 500); self.gong = lp(self.src(P + 'gongHit_fff.wav', 2.8, fo=1.8, ch=2), 1500); self.swell = load(P + 'susCymb1-cresc-Short_v1.wav', 2)

    def src(self, p, n=1.5, r=1, fo=0.05, ch=1):
        x = load(p, ch); x = x[0] if ch == 1 else x; o = max(0, onset(x, 0.06) - 0.002); return norm(rate(cut(x, o, o + n * r, 0.0008, fo), r))

    def note(self, kind, f, n=1.2, fo=0.08):
        f0, p = min(SET[kind], key=lambda s: abs(np.log(s[0] / f))); return self.src(self.V + p, n, f / f0, fo)

    def steel(self, r): return norm(hp(rate(self.blade, r), 1200))

    @staticmethod
    def crisp(x): return eq(eq(eq(x, 220, -3, 0.8), 3200, 5, 0.7), 7500, 7, 0.7, 'high')

    def strike(self, style, f, vol, side, L, fall=0):
        """一下「登」：鼓和拳的闷击，同时是带音高的金属或铜管；L 秒内收干净，给下一下让位置"""
        g = lambda x, p=0, h=0.6: pan(decay(x, L * h, L * 1.5), p); N = self.note
        low = [(g(self.drum, 0, 0.35), 0.75, 0), (g(self.punch, 0, 0.3), 0.7, 0), (g(rate(self.timp, f / (4 if f > 400 else 2) / 212.75)), 0.45, 0), (g(self.steel((f / 293.66) ** 0.5 * 0.8), -side, 0.35), 0.5, 0.001), (pan(self.snap, 0), 0.6, 0)]
        body = {
            'steel': lambda: [(g(N('brake', f), side), 0.38, 0), (g(N('bell', f * 2), -side), 0.42, 0.001), (g(N('piano', f / 2)), 0.75, 0), (g(N('piano', f), side / 2), 0.8, 0), (g(N('bone', f / 2), 0, 0.8), 0.4, 0), (g(self.anvil, -side / 2, 0.15), 0.35, 0), (g(hp(N('trumpet', f), 300), 0, 0.8), 0.45, 0.002)],
            'brass': lambda: [(g(N('bone', f / 2), -0.35, 0.8), 0.75, 0), (g(N('bone', f), 0.35, 0.8), 0.6, 0), (g(N('trumpet', f), 0, 0.8), 0.6, 0), (g(N('bell', f * 2)), 0.3, 0.001), (g(N('piano', f / 4)), 0.5, 0), (g(self.anvil, side, 0.1), 0.18, 0)],
            'heavy': lambda: [(g(N('brake', f / 2), side), 0.8, 0), (g(N('piano', f / 4)), 0.95, 0), (g(N('piano', f / 2)), 0.6, 0), (g(N('bone', f / 2), -side), 0.5, 0), (g(N('bell', f)), 0.45, 0.001), (g(self.anvil, 0, 0.12), 0.3, 0)],
        }[style]()
        x = mix(*low, *body)
        if fall:                                                           # 音头之后往下滑 fall 个半音
            n = x.shape[1]; t = np.arange(n) / R; r = 2 ** (-fall / 12 * np.clip((t - 0.03) / 0.11, 0, 1)); at = np.cumsum(r) - r[0]; x = np.stack([np.interp(at, np.arange(n), c) for c in x])
        return sat(norm(self.crisp(x)), STYLE[style][2]) * vol

    def final(self, style, T):
        """收尾：最重的一下，五度和弦敞开，吊镲、大锣和低音鼓一起往外推"""
        A = T * 0.75
        chord = {
            'steel': [('brake', T, 0.3, 0), ('bell', T * 2, 0.45, 0.3), ('piano', T / 4, 0.7, 0), ('piano', T / 2, 0.6, -0.2), ('piano', A, 0.25, 0.2), ('piano', T, 0.8, 0), ('piano', T * 2, 0.4, 0.2), ('trumpet', T, 0.55, 0.1), ('bone', T / 2, 0.4, -0.2)],
            'brass': [('bone', T / 4, 0.6, -0.3), ('bone', T / 2, 0.6, 0.3), ('bone', A / 2, 0.5, 0), ('trumpet', T, 0.62, 0), ('trumpet', A, 0.4, -0.3), ('trumpet', T * 1.5, 0.3, 0.3), ('bell', T * 2, 0.4, 0), ('piano', T / 8, 0.6, 0)],
            'heavy': [('brake', T / 2, 0.6, 0), ('piano', T / 8, 0.95, 0), ('piano', T / 4, 0.7, 0), ('piano', T / 2, 0.5, 0.2), ('bone', T / 4, 0.6, -0.2), ('bone', A / 2, 0.5, 0.2), ('bell', T, 0.5, 0), ('bell', A * 2, 0.3, -0.3), ('trumpet', T, 0.25, 0)],
        }[style]
        x = mix((pan(decay(self.drum, 0.12, 1.0), 0), 1, 0), (pan(decay(self.punch, 0.05, 0.4), 0), 0.75, 0), (pan(decay(rate(self.timp, 73.4 / 212.75), 0.2, 1.4), 0), 0.7, 0), (pan(lp(rate(self.drum, 0.6), 110), 0), 0.55, 0.004), (pan(decay(self.anvil, 0.05, 0.6), 0), 0.35, 0),
                (pan(decay(self.steel(1.1), 0.08, 0.8), 0.2), 0.55, 0), (pan(self.snap, 0), 0.7, 0), *[(pan(decay(self.note(k, f, 2.6, 0.8), 0.35, 2.2), p), v, 0) for k, f, v, p in chord])
        return mix((sat(norm(self.crisp(x)), STYLE[style][2] * 0.92), 1, 0), (self.crash, 0.75, 0), (self.gong, 0.35, 0.01))

    def __call__(self, style, tune=DEF):
        gap, breath, _ = STYLE[style]; notes, at, *fall = tune; k = len(notes) - 1; at = at or [i * gap for i in range(k)] + [k * gap + breath]; fall = fall[0] if fall else [0] * k; end = at[-1]; tail = 2.4
        p = [(self.strike(style, notes[i], 0.62 + 0.2 * i / max(1, k - 1), (-1) ** (i + 1) * 0.35, min(0.26, at[i + 1] - at[i]), fall[i]), 1, at[i]) for i in range(k)]
        # 吊镲的渐强垫在下面，正好在最后一下之前收住，像吸了一口气
        s = self.swell; m0 = int(np.argmax(np.convolve((s ** 2).mean(0), np.ones(960) / 960, 'same'))); n = int((end + 0.02) * R); w = norm(hp(s[:, max(0, m0 - n):m0].copy(), 900)); m = w.shape[1]; w *= np.linspace(0, 1, m) ** 2.2; w[:, -240:] *= np.linspace(1, 0, 240)
        x = mix(*p, (w, 0.42, max(0, end - m / R)), (self.final(style, notes[-1]), 1.12, end))[:, :int((end + tail) * R)]; x *= np.minimum(1, np.linspace((end + tail) / 1.1, 0, x.shape[1]))
        return squash(norm(x), 0.22, -22, 0.003, 0.12)
