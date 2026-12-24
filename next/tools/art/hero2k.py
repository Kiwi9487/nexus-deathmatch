import json,urllib.request,os,concurrent.futures as cf
R='/home/user/art/src/h2'; os.makedirs(R,exist_ok=True)
def get(u): return urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'asset-fetch/1.0'}),timeout=120).read()
J=[]
for a in ('cobblestone_floor_08','asphalt_04','concrete_floor_02','concrete_pavement','worn_plaster_wall','blue_plaster_weathered','hangar_concrete_floor'):
    d=json.loads(get(f'https://api.polyhaven.com/files/{a}'))
    for k,n in (('Diffuse','diff'),('nor_gl','nor'),('arm','arm')): J.append((d[k]['2k']['jpg']['url'],f'{R}/{a}_{n}.jpg'))
for a in ('modular_factory_facade','modular_urban_apartments_facade','wooden_military_crate'):
    d=json.loads(get(f'https://api.polyhaven.com/files/{a}'))['gltf']['2k']['gltf']['include']
    for k,v in d.items():
        if k.endswith('.jpg') and any(s in k for s in ('_brick_','_plaster_','crate_','_trim_01_')): J.append((v['url'],f'{R}/{os.path.basename(k)}'))
with cf.ThreadPoolExecutor(12) as ex: list(ex.map(lambda j: open(j[1],'wb').write(get(j[0])),J))
