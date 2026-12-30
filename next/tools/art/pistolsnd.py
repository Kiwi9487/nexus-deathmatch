"""标配手枪 DUTY 的枪声。用法: pistolsnd.py <放着各素材仓库的目录> <public/next/snd>。素材同 sound.py：瓦尔特 PPQ（9 毫米）的真枪实录，CC0。
做法和 sound.py 里别的枪一样，单独一条音轨 pistol.mp3，写进 index.json 的 pistol 一项；重跑 sound.py 会重写 index.json，之后要再跑一次这个脚本。"""
import json, os, subprocess, sys
import numpy as np
exec(open(os.path.dirname(os.path.abspath(__file__)) + '/sound.py').read().split('want = lambda')[0])      # 只借用切声、分层的函数

PPQ = [('X_39P', 1.40), ('X_39P', 6.44), ('X_39P', 10.66)], [('X_31P', 1.08), ('X_31P', 5.24)]
gun('k9', dict(src=PPQ, r=1.0, lay=(A45, 1.12, 0.5), low=0.46, air=3, len=0.26, db=-10.2, tail=-17.5))

gap = int(0.03 * R); mark = np.zeros((2, int(0.2 * R))); mark[:, 4800:4896] = 0.95 * np.sign(np.sin(np.arange(96) * 2 * np.pi * 3000 / R)); parts, at, idx = [mark], mark.shape[1], {}
for n, l in bank.items():
    for x in l:
        idx.setdefault(n, []).append([round((at - 4800) / R, 5), round(x.shape[-1] / R, 5)] + ([1] if x.ndim == 1 else [])); y = np.stack([x, x]) if x.ndim == 1 else x; parts += [y, np.zeros((2, gap))]; at += y.shape[1] + gap
        X = np.abs(np.fft.rfft(y[0])) ** 2; f = np.fft.rfftfreq(y.shape[1], 1 / R); print(f'{n:9s} {y.shape[1] / R:.2f}s pk{np.abs(x).max():.2f} {loud(x):6.1f} 低中高', '/'.join(str(round(100 * X[(f >= a) & (f < b)].sum() / X.sum())) for a, b in ((0, 200), (200, 2000), (2000, 3e4))))
p = OUT + '/pistol.mp3'; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(R), '-i', '-', '-c:a', 'libmp3lame', '-b:a', '128k', '-compression_level', '0', '-map_metadata', '-1', p], input=np.concatenate(parts, 1).T.astype(np.float32).tobytes(), check=True)
j = json.load(open(OUT + '/index.json')); j['pistol'] = idx; json.dump(j, open(OUT + '/index.json', 'w'), separators=(',', ':')); print(f'{at / R:.1f}s {os.path.getsize(p) / 1e3:.0f}KB')
