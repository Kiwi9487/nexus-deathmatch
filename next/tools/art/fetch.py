import json,sys,os,urllib.request,concurrent.futures as cf
R='/home/user/art/src/ph'
def get(u):
    r=urllib.request.Request(u,headers={'User-Agent':'asset-fetch/1.0'}); return urllib.request.urlopen(r,timeout=120).read()
def save(u,p):
    if os.path.exists(p): return
    os.makedirs(os.path.dirname(p),exist_ok=True); d=get(u); open(p,'wb').write(d)
jobs=[]
def model(a,res):
    d=json.loads(get(f'https://api.polyhaven.com/files/{a}'))['gltf'][res]['gltf']
    b=f'{R}/m/{a}'; J=[(d['url'],f'{b}/{a}.gltf')]
    for k,v in d['include'].items():
        q=os.path.normpath(f'{b}/{k}'); assert q.startswith(b+'/'); J.append((v['url'],q))
    return J
def tex(a,res):
    d=json.loads(get(f'https://api.polyhaven.com/files/{a}')); J=[]
    for k in ('Diffuse','nor_gl','arm','Displacement','AO','Rough'):
        if k in d and res in d[k] and 'jpg' in d[k][res]: J.append((d[k][res]['jpg']['url'],f'{R}/t/{a}/{k}.jpg'))
    return J
def hdri(a,res):
    d=json.loads(get(f'https://api.polyhaven.com/files/{a}')); return [(d['hdri'][res]['hdr']['url'],f'{R}/h/{a}_{res}.hdr')]
fs={'m':model,'t':tex,'h':hdri}
def one(s):
    k,a,r=s.split(':')
    try: return fs[k](a,r)
    except Exception as e: print('FAIL',s,repr(e)); return []
with cf.ThreadPoolExecutor(12) as ex:
    J=[j for l in ex.map(one,sys.argv[1:]) for j in l]; list(ex.map(lambda j:save(*j),J))
print(len(J),'files')
