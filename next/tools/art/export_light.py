# 光照贴图与探针 → 运行时文件（sqrt 编码，上限 SC，单位 E/π）
import bpy,bmesh,sys,numpy as np; from PIL import Image; from mathutils import Matrix
OUT='/home/user/art/out'; PUB='/home/user/nexus-deathmatch/public/next/map/yard'; SC=3.0
d=np.load(f'{OUT}/lm_raw.npz'); a=(d['b_ind']+d['b_sky']).astype(np.float32); print('lm',a.shape,np.percentile(a,[50,90,99,99.9]),a.max())
# 填充岛外黑边，避免 mip 与双线性渗黑
m=a.sum(2)>0
for i in range(12):
    n=np.zeros_like(a); c=np.zeros(m.shape,np.float32)
    for dy,dx in ((0,1),(1,0),(0,-1),(-1,0),(1,1),(1,-1),(-1,1),(-1,-1)):
        s=np.roll(np.roll(a,dy,0),dx,1); k=np.roll(np.roll(m,dy,0),dx,1); n+=s*k[...,None]; c+=k
    f=(~m)&(c>0); a[f]=n[f]/c[f][:,None]; m=m|f
import pyoidn; a=np.asarray(pyoidn.denoise(np.ascontiguousarray(np.clip(a,0,8)),hdr=True,filter_type='RTLightmap'),np.float32); print('dn',a.shape,a.mean())
e=(np.sqrt(np.clip(a/SC,0,1))*255+.5).astype('uint8')[::-1]; im=Image.fromarray(e)
im.save(PUB+'/lm.webp',quality=90,method=6); im.resize((e.shape[1]//2,)*2,Image.BOX).save(PUB+'/lm.lo.webp',quality=88,method=6)
bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); bm.faces.ensure_lookup_table(); me=bpy.data.meshes.new('t'); bm.to_mesh(me)
N=[p.normal.copy() for p in me.polygons]
# 目标顺序：three 坐标 +X -X +Y -Y +Z -Z ；three = (bx, bz, -by)
want=[(1,0,0),(-1,0,0),(0,0,1),(0,0,-1),(0,-1,0),(0,1,0)]; idx=[min(range(6),key=lambda i:(N[i][0]-w[0])**2+(N[i][1]-w[1])**2+(N[i][2]-w[2])**2) for w in want]
p=np.load(f'{OUT}/probe_raw.npz'); q=(p['b_ind']+p['b_sky']).reshape(24,30,6,4,3).mean(3)[:,:,idx]; lum=q.mean((2,3)); ok=lum>.03; print('probes ok',ok.mean(),'median',np.median(lum[ok]))
while not ok.all():
    n=np.zeros_like(q); c=np.zeros(ok.shape)
    for dy,dx in ((0,1),(1,0),(0,-1),(-1,0)):
        k=np.roll(np.roll(ok,dy,0),dx,1).copy(); s=np.roll(np.roll(q,dy,0),dx,1)
        if dy: k[0 if dy>0 else -1]=False
        if dx: k[:,0 if dx>0 else -1]=False
        n+=s*k[...,None,None]; c+=k
    f=(~ok)&(c>0); q[f]=n[f]/c[f][:,None,None]; ok=ok|f
(np.sqrt(np.clip(q/SC,0,1))*255+.5).astype('uint8').tofile(PUB+'/probes.bin')
print('yard probe',q[8,8].round(2).tolist())
