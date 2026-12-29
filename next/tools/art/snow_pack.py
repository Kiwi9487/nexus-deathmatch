"""雪山专用贴图和光照 → public/next/map。python3 snow_pack.py tex|light|probes|all"""
import sys,os,numpy as np
from PIL import Image; Image.MAX_IMAGE_PIXELS=None
OUT='/home/user/art/out'; MAP='/home/user/nexus-deathmatch/public/next/map'; PUB=MAP+'/snow'; SC=3.0; W,D=128,96
def tex():
    def put(src,dst,hi,lo,q=86,mode='RGB'):
        a=Image.open(f'{OUT}/{src}').convert(mode)
        for t,w in (('hi',hi),('lo',lo)): p=dst.replace('*',t); im=a if a.width==w else a.resize((w,round(a.height*w/a.width)),Image.LANCZOS); im.save(p,quality=q if t=='hi' else q-4,method=6,exact=True,alpha_quality=88); print(p,os.path.getsize(p)//1024,'KB')
    put('trail.png',PUB+'/trail.*.webp',4096,2048,90,'RGBA'); put('tex_pad.png',PUB+'/pad.*.webp',2048,1024,84); put('snowd_nor.png',MAP+'/*/ns_snow.webp',1024,512,88); put('ice_nor.png',MAP+'/*/ns_ice.webp',1024,512,88); put('ice_in.png',MAP+'/*/ns_icein.webp',1024,512,86); put('tex_gravel.jpg',MAP+'/*/tex_gravel.webp',1024,512,80)
    for t in ('hi','lo'): Image.open(f'{OUT}/sky.{t}.webp').save(f'{PUB}/sky.{t}.webp',quality=93,method=6)
def fill(a,n=12):
    m=a.sum(2)>0
    for i in range(n):
        s=np.zeros_like(a); c=np.zeros(m.shape,np.float32)
        for dy,dx in ((0,1),(1,0),(0,-1),(-1,0),(1,1),(1,-1),(-1,1),(-1,-1)): k=np.roll(np.roll(m,dy,0),dx,1); s+=np.roll(np.roll(a,dy,0),dx,1)*k[...,None]; c+=k
        f=(~m)&(c>0); a[f]=s[f]/c[f][:,None]; m|=f
    return a
def light():
    import pyoidn
    for k in ('lm','gr'):
        if not os.path.exists(f'{OUT}/snow_{k}_b_sky.npy'): print('没有',k); continue
        a=fill(sum(np.load(f'{OUT}/snow_{k}_{c}.npy').astype(np.float32) for c in ('b_ind','b_sky')),12 if k=='lm' else 40); print(k,a.shape,np.percentile(a,[5,50,90,99,99.9]),a.max())
        a=np.asarray(pyoidn.denoise(np.ascontiguousarray(np.clip(a,0,8)),hdr=True,filter_type='RTLightmap'),np.float32); im=Image.fromarray((np.sqrt(np.clip(a/SC,0,1))*255+.5).astype('uint8')[::-1])
        hi,lo=(PUB+'/lm.webp',PUB+'/lm.lo.webp') if k=='lm' else (PUB+'/gr.hi.webp',PUB+'/gr.lo.webp'); im.save(hi,quality=88,method=6); im.resize((im.size[0]//2,im.size[1]//2),Image.BOX).save(lo,quality=86,method=6); print(os.path.getsize(hi)//1024,'KB')
if __name__=='__main__':
    for n,f in dict(tex=tex,light=light).items():
        if n in sys.argv[1:] or 'all' in sys.argv[1:]: f()
