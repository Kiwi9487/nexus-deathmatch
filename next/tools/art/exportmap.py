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
# 换材质不动光照：按 raw.blend 里的物体名认出面，改成新材质（贴图在 mapx.mjs 里配）；wall_kp 是报亭的海报，另排 UV
DRESS={'oldtown':{'stone_carved':('balus','ball','pot','fount_ped','fount_bowl','fount_rim','kerb_bb','kerb_bt','kerb_cp','kerb_cope','rose','rose_c','pier_b','cornice_sl','cornice_ch','cornice_tw'),'kiosk_paint':('wall_ki',),'posters':('wall_kp',)}}
def dress(*objs):
    want=DRESS.get(NAME)
    if not want: return
    import re; near={}
    with bpy.data.libraries.load(f'{OUT}/{NAME}_raw.blend') as (src,dst): names=list(src.objects); dst.objects=[n for n in names if any(re.sub(r'\.\d+$','',n) in g for g in want.values())]
    for o in dst.objects:
        if o.type!='MESH': continue
        n=re.sub(r'\.\d+$','',o.name); m=next(k for k,g in want.items() if n in g); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.update()
        # 源物体的修改器可能没应用，用包围盒认面最稳
        near.setdefault(m,[]).append((o,o.matrix_world.inverted(),[min(c[i] for c in o.bound_box)-.012 for i in range(3)],[max(c[i] for c in o.bound_box)+.012 for i in range(3)])); bpy.context.scene.collection.objects.unlink(o)
    for ob in objs:
        me=ob.data; n=len(me.vertices); co=np.empty(n*3,np.float32); me.vertices.foreach_get('co',co); co=co.reshape(n,3); fl=len(me.polygons); mi=np.empty(fl,np.int32); me.polygons.foreach_get('material_index',mi)
        ls=np.empty(fl,np.int32); lt=np.empty(fl,np.int32); me.polygons.foreach_get('loop_start',ls); me.polygons.foreach_get('loop_total',lt); lv=np.empty(len(me.loops),np.int32); me.loops.foreach_get('vertex_index',lv)
        for m,L_ in near.items():
            hit=np.zeros(fl,bool)
            for (o,inv,lo,hi) in L_:
                src={re.sub(r'\.\d+$','',x.name) for x in o.data.materials if x}; ok=np.array([(x.name if x else '') in src for x in me.materials]); q=co@np.array(inv.to_3x3()).T+np.array(inv.translation); inn=((q>=lo)&(q<=hi)).all(1); f=np.logical_and.reduceat(inn[lv],ls)&ok[mi]; hit|=f
                if m=='posters' and f.any():
                    vi=np.unique(lv[np.repeat(f,lt)]); cx,cy=27,6.2; d=co[vi,:2]-(cx,cy); A=math.pi/8; me.vertices.foreach_get('co',(z3:=np.empty(n*3,np.float32))); z3=z3.reshape(n,3); z3[vi,0]=cx+d[:,0]*math.cos(A)-d[:,1]*math.sin(A); z3[vi,1]=cy+d[:,0]*math.sin(A)+d[:,1]*math.cos(A); me.vertices.foreach_set('co',z3.ravel())      # 转到八角的平面上
                    uv=me.uv_layers[0].data; k=[x[0] for x in L_].index(o); lx,hx,lz,hz=lo[0]+.012,hi[0]-.012,lo[2]+.012,hi[2]-.012
                    for p in np.nonzero(f)[0]:
                        for i in range(ls[p],ls[p]+lt[p]): x,_y,z=q[lv[i]]; uv[i].uv=((k%4+.02+.96*((x-lx)/(hx-lx)))/4,(1-k//4+.02+.96*((z-lz)/(hz-lz)))/2)
            if hit.any():
                g=bpy.data.materials.get(m) or bpy.data.materials.new(m); g.use_nodes=True; me.materials.append(g); mi[hit]=len(me.materials)-1; print('dress',ob.name,m,int(hit.sum()))
        me.polygons.foreach_set('material_index',mi); me.update()
def fill(me,a):
    """埋在别的东西里面的顶点烘出来是黑的，会顺着三角形洇到看得见的一边：用连着的亮顶点补上"""
    e=np.empty(len(me.edges)*2,np.int64); me.edges.foreach_get('vertices',e); e=e.reshape(-1,2); l=a.mean(1); n=len(a)
    sm=np.zeros(n); ct=np.zeros(n); np.add.at(sm,e[:,0],l[e[:,1]]); np.add.at(sm,e[:,1],l[e[:,0]]); np.add.at(ct,e.ravel(),1); hi=[i for i,m in enumerate(me.materials) if m.name.startswith('rock_hill')]; mi=np.empty(len(me.polygons),np.int32); me.polygons.foreach_get('material_index',mi); lt=np.empty(len(mi),np.int32); me.polygons.foreach_get('loop_total',lt); li=np.empty(len(me.loops),np.int32); me.loops.foreach_get('vertex_index',li); hill=np.zeros(n,bool); hill[li[np.isin(np.repeat(mi,lt),hi)]]=1      # 山体是露天的大三角形，暗一点就是被埋住了
    bad=(l<np.where(hill,.05,.012))&(ct>0); a=a.copy(); todo=bad.copy()
    for _ in range(6):
        if not todo.any(): break
        s=np.zeros((n,3)); c=np.zeros(n)
        for i,j in ((0,1),(1,0)): k=~todo[e[:,i]]; np.add.at(s,e[k,j],a[e[k,i]]); np.add.at(c,e[k,j],1)
        k=todo&(c>0); a[k]=s[k]/c[k][:,None]*.8; todo&=~k
    print('补暗点',int(bad.sum()),'剩',int(todo.sum())); return a
def mesh():
    bpy.ops.wm.open_mainfile(filepath=f'{OUT}/{NAME}_uv.blend'); V=bpy.data.objects['VC']; L=bpy.data.objects['LM']; X=bpy.data.objects.get('SK'); G=bpy.data.objects.get('GR'); d=np.load(f'{OUT}/{NAME}_vc.npz'); a=d['b_ind']+d['b_sky']; print('vc',a.max(),np.percentile(a,[50,99,99.9])); me=V.data; a=fill(me,a)
    for k in [x.name for x in me.color_attributes]: me.color_attributes.remove(me.color_attributes[k])
    c=me.color_attributes.new('irr','FLOAT_COLOR','POINT'); q=np.ones((len(a),4),np.float32); q[:,:3]=np.sqrt(np.clip(a/SC,0,1)); c.data.foreach_set('color',q.ravel()); me.color_attributes.active_color=c; me.color_attributes.render_color_index=0
    for i,m in enumerate(L.data.materials):          # 船名贴花离开弧形船壳一点，免得被埋住
        if m.name=='decal_ship':
            for p in L.data.polygons:
                if p.material_index==i:
                    for k in p.vertices: L.data.vertices[k].co.y+=.32
    dress(L,V)
    L.data.uv_layers.active_index=0
    if G: G.data.uv_layers.active_index=0
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in (L,V,X,G) if o]
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/{NAME}_raw.glb',use_selection=True,export_format='GLB',export_yup=True,export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_tangents=False,export_animations=False,export_image_format='AUTO',export_apply=False)
for n,f in dict(layout=layout,sky=sky,probes=probes,light=light,mesh=mesh).items():
    if STEP in ('all',n): f(); print('done',n,flush=True)
