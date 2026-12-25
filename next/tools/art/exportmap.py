# <名字>_uv.blend + 烘焙结果 → out/<名字>_raw.glb、public/next/map/<名字>/{lm,lm.lo,sky.hi,sky.lo}.webp、probes.bin 和 next/core/maps/<名字>.js
import bpy,bmesh,sys,json,math,os,numpy as np
from PIL import Image; from mathutils import Matrix
OUT='/home/user/art/out'; REPO='/home/user/nexus-deathmatch'; NAME=sys.argv[1]; SC=3.0; STEP=sys.argv[2] if len(sys.argv)>2 else 'all'
meta=json.load(open(f'{OUT}/{NAME}_meta.json')); lay=json.load(open(f'{OUT}/{NAME}_layout.json')); W,D=meta['size']; PUB=f'{REPO}/public/next/map/{NAME}'; os.makedirs(PUB,exist_ok=True)
r4=lambda v: round(v,4)
def layout():
    A,E=math.radians(meta['sunaz']),math.radians(meta['sunel'])
    col=[{'c':[round(x,3) for x in b['c']],'h':[round(x,3) for x in b['h']],**({'yaw':r4(b['yaw'])} if b.get('yaw') else {}),'mat':b['mat']} for b in lay['colliders']]
    view=dict(sunDir=[r4(math.cos(A)*math.cos(E)),r4(math.sin(E)),r4(-math.sin(A)*math.cos(E))],sun=meta['sun'],sky=[meta['sky'],meta['skymax'],r4(math.radians(meta['skyrot']))])
    head={k:lay[k] for k in ('size','navY','spawnY','start','pose')}
    os.makedirs(f'{REPO}/next/core/maps',exist_ok=True)
    with open(f'{REPO}/next/core/maps/{NAME}.js','w') as f:
        f.write(f'/* 由 next/tools/art/exportmap.py 生成：碰撞盒、出生点（Blender 坐标，原点在西南角）和光照参数 */\nexport default {{\n')
        for k,v in {**head,'view':view,'spawns':lay['spawns']}.items(): f.write(f'  {k}: {json.dumps(v)},\n')
        f.write('  colliders: [\n'+''.join(f'    {json.dumps(b)},\n' for b in col)+'  ],\n}\n')
def sky():
    im=bpy.data.images.load(f'/home/user/art/src/ph/h/{meta["hdr"]}_4k.hdr'); w,h=im.size; a=np.empty(w*h*4,np.float32); im.pixels.foreach_get(a); a=np.clip(a.reshape(h,w,4)[:,:,:3],0,meta['skymax'])
    up=a[h//2-int(h*.06):]; e=(np.sqrt(up/meta['skymax'])*255+.5).astype('uint8')[::-1]; Image.fromarray(e).save(PUB+'/sky.hi.webp',quality=93,method=6); Image.fromarray(e).resize((2048,e.shape[0]//2),Image.LANCZOS).save(PUB+'/sky.lo.webp',quality=92,method=6); bpy.data.images.remove(im)
def light():
    a=sum(np.load(f'{OUT}/{NAME}_lm_{k}.npy').astype(np.float32) for k in ('b_ind','b_sky')); print('lm',a.shape,np.percentile(a,[50,90,99,99.9]),a.max())
    m=a.sum(2)>0
    for i in range(12):
        n=np.zeros_like(a); c=np.zeros(m.shape,np.float32)
        for dy,dx in ((0,1),(1,0),(0,-1),(-1,0),(1,1),(1,-1),(-1,1),(-1,-1)):
            s=np.roll(np.roll(a,dy,0),dx,1); k=np.roll(np.roll(m,dy,0),dx,1); n+=s*k[...,None]; c+=k
        f=(~m)&(c>0); a[f]=n[f]/c[f][:,None]; m=m|f
    import pyoidn; a=np.asarray(pyoidn.denoise(np.ascontiguousarray(np.clip(a,0,8)),hdr=True,filter_type='RTLightmap'),np.float32)
    im=Image.fromarray((np.sqrt(np.clip(a/SC,0,1))*255+.5).astype('uint8')[::-1]); im.save(PUB+'/lm.webp',quality=88,method=6); im.resize((im.size[0]//2,)*2,Image.BOX).save(PUB+'/lm.lo.webp',quality=86,method=6)
def probes():
    p=np.load(f'{OUT}/{NAME}_probe.npz'); a=p['b_ind']+p['b_sky']; n=D*W*24; open(PUB+'/probes.bin','wb').write(b''.join(layer(a[i:i+n]) for i in range(0,len(a),n)))
def layer(a):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); bm.faces.ensure_lookup_table(); me=bpy.data.meshes.new('t'); bm.to_mesh(me); N=[p.normal.copy() for p in me.polygons]
    want=[(1,0,0),(-1,0,0),(0,0,1),(0,0,-1),(0,-1,0),(0,1,0)]; idx=[min(range(6),key=lambda i:sum((N[i][j]-w[j])**2 for j in range(3))) for w in want]
    q=a.reshape(D,W,6,4,3).mean(3)[:,:,idx]; lum=q.mean((2,3)); ok=lum>max(.012,np.median(lum)*.06); print('probes ok',ok.mean(),'median',np.median(lum[ok]))
    while not ok.all():
        n=np.zeros_like(q); c=np.zeros(ok.shape)
        for dy,dx in ((0,1),(1,0),(0,-1),(-1,0)):
            k=np.roll(np.roll(ok,dy,0),dx,1).copy(); s=np.roll(np.roll(q,dy,0),dx,1)
            if dy: k[0 if dy>0 else -1]=False
            if dx: k[:,0 if dx>0 else -1]=False
            n+=s*k[...,None,None]; c+=k
        f=(~ok)&(c>0); q[f]=n[f]/c[f][:,None,None]; ok=ok|f
    return (np.sqrt(np.clip(q/SC,0,1))*255+.5).astype('uint8').tobytes()
def mesh():
    bpy.ops.wm.open_mainfile(filepath=f'{OUT}/{NAME}_uv.blend'); V=bpy.data.objects['VC']; L=bpy.data.objects['LM']; X=bpy.data.objects.get('SK'); d=np.load(f'{OUT}/{NAME}_vc.npz'); a=d['b_ind']+d['b_sky']; print('vc',a.max(),np.percentile(a,[50,99,99.9])); me=V.data
    for k in [x.name for x in me.color_attributes]: me.color_attributes.remove(me.color_attributes[k])
    c=me.color_attributes.new('irr','FLOAT_COLOR','POINT'); q=np.ones((len(a),4),np.float32); q[:,:3]=np.sqrt(np.clip(a/SC,0,1)); c.data.foreach_set('color',q.ravel()); me.color_attributes.active_color=c; me.color_attributes.render_color_index=0
    for i,m in enumerate(L.data.materials):          # 船名贴花离开弧形船壳一点，免得被埋住
        if m.name=='decal_ship':
            for p in L.data.polygons:
                if p.material_index==i:
                    for k in p.vertices: L.data.vertices[k].co.y+=.32
    L.data.uv_layers.active_index=0; bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in (L,V,X) if o]
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/{NAME}_raw.glb',use_selection=True,export_format='GLB',export_yup=True,export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_tangents=False,export_animations=False,export_image_format='AUTO',export_apply=False)
for n,f in dict(layout=layout,sky=sky,probes=probes,light=light,mesh=mesh).items():
    if STEP in ('all',n): f(); print('done',n,flush=True)
