import torch,time,sys,soundfile as sf
from qwen_tts import Qwen3TTSModel
torch.set_num_threads(3)
m=Qwen3TTSModel.from_pretrained('m/VoiceDesign',device_map='cpu',dtype=torch.bfloat16,attn_implementation='sdpa')
LOC={'zh':'说地道自然的普通话','en':'native American English speaker','es':'español nativo de España, acento castellano de Madrid'}
T={'zh':['小心，这边有人！我需要支援，快来个人帮我！','跟着我，咱们从左边绕过去，动作快一点！'],
'en':["Watch out, they're right here! I need some backup, hurry up!","Okay, follow me, we're going around the left side, move it!"],
'es':['¡Cuidado, están aquí mismo! ¡Necesito ayuda, daos prisa!','¡Venga, seguidme, vamos a rodear por la izquierda, rápido!']}
W=['一个二十五岁左右的年轻男性，音色清亮、有朝气','一个三十多岁的男性，音色低沉厚实，沉着果断','一个二十岁出头的男大学生，音色偏高，语速快，有点兴奋','一个四十岁左右的男性，嗓音沙哑粗犷，说话干脆','一个二十八岁的男性，中音，声音温和干净，冷静专注','一个二十五岁左右的年轻女性，声音清脆利落，自信']
L={'zh':'Chinese','en':'English','es':'Spanish'}
for l in sys.argv[1:]:
  for k in range(2):
    t=time.time(); torch.manual_seed(11+k)
    w,sr=m.generate_voice_design(text=[T[l][k]]*6,language=[L[l]]*6,instruct=[f'{x}，{LOC[l]}。正在和朋友联机打射击游戏，对着耳麦跟队友急促地喊话，语气紧张、真实、随口而出，像真人玩家，不是播音腔，也不是配音腔。' for x in W])
    for i,a in enumerate(w): sf.write(f'ref/{l}{i}-{k}.wav',a,sr)
    print(l,k,round(time.time()-t),[round(len(a)/sr,1) for a in w],flush=True)
