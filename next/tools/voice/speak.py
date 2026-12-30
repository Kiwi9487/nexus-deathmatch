"""按台词生成队友语音，再用语音识别逐句核对，念错的换随机数重做。
模型：Qwen3-TTS 1.7B（VoiceDesign 设计嗓音，Base 用同一段嗓音念全部台词）和 whisper-large-v3-turbo（核对），都从 Hugging Face 下载到 m/ 下。
先跑 design.py 得到 ref/<语言><人>-<k>.wav，再：python speak.py gen zh en es ；python speak.py check zh en es ；重复到 bad.json 为空，最后跑 pack.py。
输出 out/<语言>/<人>/<语音名>.wav，已经有的不重做。"""
import json, os, re, sys, time, unicodedata
import numpy as np, soundfile as sf, torch

LANG = {'zh': 'Chinese', 'en': 'English', 'es': 'Spanish'}
# 每个人用哪段参考录音，和那段录音里说的话
TEXT = {'zh': ['小心，这边有人！我需要支援，快来个人帮我！', '跟着我，咱们从左边绕过去，动作快一点！'], 'en': ["Watch out, they're right here! I need some backup, hurry up!", "Okay, follow me, we're going around the left side, move it!"], 'es': ['¡Cuidado, están aquí mismo! ¡Necesito ayuda, daos prisa!', '¡Venga, seguidme, vamos a rodear por la izquierda, rápido!']}
REF = json.load(open('refs.json'))
CALM = ('quiet', 'wait', 'sorry', 'free', 'welcome')
torch.set_num_threads(int(os.environ.get('THREADS', 4)))
lines = json.load(open('script.json'))
path = lambda l, w, k: f"out/{l}/{w}/{k.replace('/', '_').replace('*', '+')}.wav"
def todo(l, w): return lines[l]['own' if w == 0 else 'mate']

def gen(langs, size=int(os.environ.get("SIZE", 32))):
    from qwen_tts import Qwen3TTSModel
    m = Qwen3TTSModel.from_pretrained('m/Base', device_map='cpu', dtype=torch.bfloat16, attn_implementation='sdpa')
    bad = {tuple(x) for x in json.load(open('bad.json'))} if os.path.exists('bad.json') else set(); seed = int(os.environ.get('SEED', 1))
    for l in langs:
        for w in range(6):
            os.makedirs(f'out/{l}/{w}', exist_ok=True); k = REF[l][w]
            job = sorted([(n, t) for n, t in todo(l, w) if not os.path.exists(path(l, w, n)) or (l, w, n) in bad], key=lambda x: len(x[1]))
            if not job: continue
            p = m.create_voice_clone_prompt(ref_audio=f'ref/{l}{w}-{k}.wav', ref_text=TEXT[l][min(k, 1)])
            for i in range(0, len(job), size):
                b = job[i:i + size]; t = time.time(); torch.manual_seed(seed * 1000 + i)
                a, sr = m.generate_voice_clone(text=[x[1] for x in b], language=[LANG[l]] * len(b), voice_clone_prompt=p, max_new_tokens=90, temperature=0.8)
                for (n, _), x in zip(b, a): sf.write(path(l, w, n), x, sr)
                print(l, w, f'{i + len(b)}/{len(job)}', f'{time.time() - t:.0f}s', f'{sum(map(len, a)) / sr:.0f}s', flush=True)

NUM = {'es': {'2': 'dos', '3': 'tres', '4': 'cuatro', '5': 'cinco', '1': 'uno'}, 'en': {'2': 'two', '3': 'three', '4': 'four', '5': 'five', '1': 'one'}, 'zh': {'2': '两', '3': '三', '4': '四', '5': '五', '1': '一', '二': '两'}}
def norm(s, l):
    s = unicodedata.normalize('NFKD', s.lower()); s = ''.join(c for c in s if not unicodedata.combining(c)); s = re.sub(r'\d|二', lambda m: NUM[l].get(m[0], m[0]), s)
    s = re.sub(r'[^\w]', '', s)
    if l == 'zh':
        from pypinyin import lazy_pinyin
        s = s.replace('a', '诶').replace('b', '必'); s = ''.join(lazy_pinyin(s))      # 同音字算对
    return s
def once(got, want):                                   # 识别常把句尾重复好几遍，只比最像的那一段开头；真念了两遍的话时长会超，另外能查出来
    if want == 'si' and got == 'c': return want
    return min([got] + [got[:k] for k in range(max(1, len(want) - 2), len(got))], key=lambda g: far(want, g))
def far(a, b):
    d = list(range(len(b) + 1))
    for i, x in enumerate(a):
        q, d[0] = d[0], i + 1
        for j, y in enumerate(b): q, d[j + 1] = d[j + 1], min(d[j + 1] + 1, d[j] + 1, q + (x != y))
    return d[-1] / max(1, len(a))
def ear(ctx):
    """whisper 平时按 30 秒一段来听；台词都不到三秒，只留前 ctx 格（50 格一秒），快好几倍"""
    from transformers import WhisperForConditionalGeneration, WhisperProcessor
    m = WhisperForConditionalGeneration.from_pretrained('m/w', dtype=torch.bfloat16, attn_implementation='sdpa').eval(); pr = WhisperProcessor.from_pretrained('m/w'); e = m.model.encoder
    if ctx < 1500: e.config.max_source_positions = e.max_source_positions = e.embed_positions.num_embeddings = ctx; e.embed_positions.weight = torch.nn.Parameter(e.embed_positions.weight[:ctx].clone())
    def hear(xs, l):
        f = pr.feature_extractor(xs, sampling_rate=16000, return_tensors='pt').input_features[:, :, :ctx * 2].to(torch.bfloat16)
        with torch.inference_mode(): return pr.batch_decode(m.generate(f, language=l, task='transcribe', max_new_tokens=36, return_timestamps=False), skip_special_tokens=True)
    return hear
def check(langs, size=32):
    import librosa
    from zhconv import convert
    hear = ear(int(os.environ.get('CTX', 500))); bad, log = [], []
    ok = set(map(tuple, json.load(open('ok.json')))) if os.path.exists('ok.json') else set()
    for l in langs:
        for w in range(6):
            job = sorted([(n, t) for n, t in todo(l, w) if (l, w, n) not in ok and os.path.exists(path(l, w, n))], key=lambda x: len(x[1]))
            for i in range(0, len(job), size):
                b = job[i:i + size]; A = [librosa.resample(x.astype('f'), orig_sr=sr, target_sr=16000) for x, sr in (sf.read(path(l, w, n)) for n, _ in b)]
                for (n, t), a, r in zip(b, A, hear(A, l)):
                    got = convert(r, 'zh-cn') if l == 'zh' else r; want = norm(t, l); d = far(want, once(norm(got, l), want)); s = len(a) / 16000; long = s > 1.6 + len(t) * (0.3 if l == 'zh' else 0.11)
                    log.append((l, w, n, t, got, round(d, 2), round(s, 2)))
                    if d > 0.3 or long: bad.append((l, w, n))
                    else: ok.add((l, w, n))
                json.dump(sorted(ok), open('ok.json', 'w')); json.dump(bad, open('bad.json', 'w')); json.dump(log, open('log.json', 'w'), ensure_ascii=False, indent=0)
            if job: print(l, w, len(job), 'bad', sum(1 for b in bad if b[:2] == (l, w)), flush=True)
if __name__ == '__main__': {'gen': gen, 'check': check}[sys.argv[1]](sys.argv[2:])
