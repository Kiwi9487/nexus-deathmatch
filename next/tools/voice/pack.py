"""把 out/ 里的录音打成游戏用的文件：去掉头尾空白，统一音量，压成 mp3 后首尾相接。
python pack.py <public/next/snd 的路径> zh en es"""
import io, json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np, soundfile as sf
from speak import CALM, lines, path, todo

LOUD, KBPS = -19.0, 48
def level(x, sr):                                      # 只算有人声的部分，短句也准
    n = int(sr * 0.02); f = x[:len(x) // n * n].reshape(-1, n); e = (f ** 2).mean(1); return e
def clean(x, sr, calm):
    if x.ndim > 1: x = x.mean(1)
    x = x - x.mean(); n = int(sr * 0.02); e = level(x, sr); top = np.sort(e)[-max(1, len(e) // 5):].mean(); on = np.nonzero(e > top * 10 ** (-3.8))[0]
    a, b = max(0, on[0] * n - int(0.03 * sr)), min(len(x), (on[-1] + 1) * n + int(0.09 * sr)); x = x[a:b].copy(); e = level(x, sr); act = e[e > top * 0.01].mean()
    x *= 10 ** ((LOUD - (4 if calm else 0)) / 20) / np.sqrt(act); hot = np.abs(x) > 0.7; x[hot] = np.sign(x[hot]) * (0.7 + 0.25 * np.tanh((np.abs(x[hot]) - 0.7) / 0.25))      # 尖峰压圆，不硬切
    i, o = int(0.008 * sr), int(0.05 * sr); x[:i] *= np.linspace(0, 1, i); x[-o:] *= np.linspace(1, 0, o) ** 2; return x
def mp3(job):
    l, w, k = job; f = path(l, w, k)
    if not os.path.exists(f): return None
    x, sr = sf.read(f); b = io.BytesIO(); sf.write(b, clean(x, sr, k.split('@')[0].rstrip('*') in CALM), sr, format='WAV', subtype='PCM_16')
    return subprocess.run(['ffmpeg', '-v', 'error', '-i', '-', '-ac', '1', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', f'{KBPS}k', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', '-'], input=b.getvalue(), capture_output=True, check=True).stdout
if __name__ == '__main__':
    out, langs = sys.argv[1], sys.argv[2:]; bad = {tuple(x) for x in json.load(open('bad.json'))} if os.path.exists('bad.json') else set(); ix = {}
    for l in langs:
        jobs = [(l, w, k) for w in range(6) for k, _ in todo(l, w) if (l, w, k) not in bad]; at, clips = 0, {}
        with ThreadPoolExecutor(4) as pool, open(f'{out}/voice.{l}.bin', 'wb') as f:
            for (_, w, k), b in zip(jobs, pool.map(mp3, jobs)):
                if b: clips[f'{w}/{k}'] = [at, len(b)]; f.write(b); at += len(b)
        ix[l] = {'clips': clips}; print(l, len(clips), '/', len(jobs), f'{at / 1e6:.1f} MB')
    json.dump(ix, open(f'{out}/voice.json', 'w'), separators=(',', ':'), ensure_ascii=False)
