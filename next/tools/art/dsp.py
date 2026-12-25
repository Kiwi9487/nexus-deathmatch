"""音效加工用的小工具：读素材、切片、均衡、压缩、饱和、变速。全部以 48 kHz、声道在前的数组处理。"""
import subprocess
import numpy as np
from scipy.signal import butter, sosfilt, lfilter, resample

R = 48000
_cache = {}


def load(path, ch=2):
    if (path, ch) not in _cache:
        b = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', str(ch), '-ar', str(R), '-'], capture_output=True, check=True).stdout
        _cache[path, ch] = np.frombuffer(b, np.float32).reshape(-1, ch).T.astype(np.float64)
    return _cache[path, ch].copy()


def cut(x, a, b=None, fi=0.002, fo=0.03):
    """切出 a 到 b 秒，两端淡入淡出"""
    i, j = max(0, int(a * R)), int(b * R) if b else x.shape[-1]
    y = x[..., i:j].copy()
    if y.shape[-1] < j - i: y = np.pad(y, [(0, 0)] * (y.ndim - 1) + [(0, j - i - y.shape[-1])])
    n, m = max(1, int(fi * R)), max(1, int(fo * R)); n, m = min(n, y.shape[-1]), min(m, y.shape[-1])
    y[..., :n] *= np.linspace(0, 1, n); y[..., -m:] *= np.cos(np.linspace(0, np.pi / 2, m)) ** 2
    return y


def hp(x, f, o=2): return sosfilt(butter(o, f, 'highpass', fs=R, output='sos'), x)
def lp(x, f, o=2): return sosfilt(butter(o, min(f, R * 0.49), 'lowpass', fs=R, output='sos'), x)


def eq(x, f, db, q=0.8, kind='peak'):
    A, w = 10 ** (db / 40), 2 * np.pi * f / R; c, s = np.cos(w), np.sin(w); al = s / (2 * q)
    if kind == 'peak': b, a = [1 + al * A, -2 * c, 1 - al * A], [1 + al / A, -2 * c, 1 - al / A]
    else:
        k = 2 * np.sqrt(A) * al; g = 1 if kind == 'low' else -1
        b = [A * ((A + 1) - g * (A - 1) * c + k), g * 2 * A * ((A - 1) - g * (A + 1) * c), A * ((A + 1) - g * (A - 1) * c - k)]
        a = [(A + 1) + g * (A - 1) * c + k, -g * 2 * ((A - 1) + g * (A + 1) * c), (A + 1) + g * (A - 1) * c - k]
    return lfilter(np.array(b) / a[0], np.array(a) / a[0], x)


def follow(x, atk=0.0005, rel=0.03):
    """包络：快起慢落"""
    m = np.abs(x).max(0) if x.ndim > 1 else np.abs(x); k = 16; n = len(m); p = np.pad(m, (0, -n % k)).reshape(-1, k).max(1)
    a, r, e = np.exp(-k / R / atk), np.exp(-k / R / rel), 0.0; o = np.empty(len(p))
    for i, v in enumerate(p): e = v + (e - v) * (a if v > e else r); o[i] = e
    return np.interp(np.arange(n), np.arange(len(p)) * k + k / 2, o)


def squash(x, amt, floor=-50, atk=0.0005, rel=0.03):
    """往上托：小的声音被抬起来，amt 0 到 1；floor 以下不再继续抬，免得把底噪托上来"""
    e = follow(x, atk, rel); e = np.maximum(e / e.max(), 10 ** (floor / 20)); return x * e ** -amt


def sat(x, k): return np.tanh(x * k) / np.tanh(k)
def norm(x, pk=1.0): return x * (pk / max(1e-9, np.abs(x).max()))


def rate(x, r):
    """变速变调：r 大于 1 更高更短"""
    return resample(x, max(8, int(x.shape[-1] / r)), axis=-1) if r != 1 else x


def mix(*parts):
    """(片段, 音量, 起始秒) 叠到一起"""
    st = any(p[0].ndim > 1 for p in parts); n = max(int(t * R) + p.shape[-1] for p, _, t in parts); o = np.zeros((2, n)) if st else np.zeros(n)
    for p, g, t in parts: i = int(t * R); o[..., i:i + p.shape[-1]] += p * g
    return o


def pan(x, p):
    m = x.mean(0) if x.ndim > 1 else x; a = (p + 1) * np.pi / 4; return np.stack([m * np.cos(a), m * np.sin(a)]) * 1.414


def decay(x, hold, t60):
    t = np.arange(x.shape[-1]) / R; return x * 10 ** (-3 * np.maximum(0, t - hold) / t60)


def onset(x, thr=0.12):
    m = np.abs(x).max(0) if x.ndim > 1 else np.abs(x); return int(np.argmax(m > m.max() * thr)) / R


def loud(x, ms=50):
    m = (x ** 2).mean(0) if x.ndim > 1 else x ** 2; w = int(R * ms / 1000); c = np.cumsum(np.pad(m, (w, 0))); return 10 * np.log10(max(1e-12, (c[w:] - c[:-w]).max() / w))
