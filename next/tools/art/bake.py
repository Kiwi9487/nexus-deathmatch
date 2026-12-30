import bpy,bmesh,sys,math,time,json
import numpy as np
from mathutils import Vector
OUT='/home/user/art/out'; RES=int(sys.argv[1]); SPP=int(sys.argv[2])
bpy.ops.wm.open_mainfile(filepath=f'{OUT}/map_raw.blend'); S=bpy.context.scene
LMK=('wall_','dado_','base_','cornice01','cornice_standard','g_','back','cap','aback','a1','a2','gate','kerb','dock','step','canopy','canbeam','pavfloor','roof','beam','teal','foot','c_','decal')
lm=[];vc=[]
for o in list(S.objects):
    if o.type!='MESH': continue
    (lm if o.name.startswith(LMK) and not any('jerry' in m.name for m in o.data.materials) else vc).append(o)
def bake_join(obs,name):
    for o in obs:
        o.data=o.data.copy(); me=o.data
        a=me.attributes.get('dens') or me.attributes.new('dens','FLOAT','FACE'); a.data.foreach_set('value',np.full(len(me.polygons),o.get('dens',.5),np.float32))
        me.transform(o.matrix_world); 
        if o.matrix_world.determinant()<0: me.flip_normals()
        o.matrix_world.identity()
        if not me.uv_layers: me.uv_layers.new(name='UVMap')
        me.uv_layers[0].name='UVMap'
        for k in [x.name for x in me.color_attributes]: me.color_attributes.remove(me.color_attributes[k])
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active=obs[0]; bpy.ops.object.join(); r=obs[0]; r.name=name; return r
L=bake_join(lm,'LM'); V=bake_join(vc,'VC'); print('faces',len(L.data.polygons),len(V.data.polygons))
# --- 光照贴图 UV ---
t0=time.time()
bpy.ops.object.select_all(action='DESELECT'); L.select_set(True); bpy.context.view_layer.objects.active=L
L.data.uv_layers.new(name='lm'); L.data.uv_layers.active=L.data.uv_layers['lm']
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.context.scene.tool_settings.use_uv_select_sync=False
bpy.ops.uv.smart_project(angle_limit=math.radians(60),island_margin=0,area_weight=0,correct_aspect=False,scale_to_bounds=False)
bpy.ops.object.mode_set(mode='OBJECT'); print('smart',time.time()-t0)
# 按 dens 缩放 UV 岛，再重排
me=L.data; bm=bmesh.new(); bm.from_mesh(me); uv=bm.loops.layers.uv['lm']; dl=bm.faces.layers.float['dens']; bm.faces.ensure_lookup_table()
seen=set(); n=0
for f in bm.faces:
    if f.index in seen: continue
    st=[f]; seen.add(f.index); isl=[]
    while st:
        g=st.pop(); isl.append(g)
        for lp in g.loops:
            for l2 in lp.edge.link_loops:
                h=l2.face
                if h.index in seen: continue
                a={tuple(round(c,5) for c in lp[uv].uv),tuple(round(c,5) for c in lp.link_loop_next[uv].uv)}; b={tuple(round(c,5) for c in l2[uv].uv),tuple(round(c,5) for c in l2.link_loop_next[uv].uv)}
                if a==b: seen.add(h.index); st.append(h)
    # 归一化到世界面积
    wa=sum(g.calc_area() for g in isl); ua=0
    for g in isl:
        p=[l[uv].uv for l in g.loops]; ua+=abs(sum(p[i].x*p[(i+1)%len(p)].y-p[(i+1)%len(p)].x*p[i].y for i in range(len(p)))/2)
    k=math.sqrt(wa/ua)*isl[0][dl]*.02 if ua>1e-12 else .001
    n+=1
    ox=(n%180)*1.0; oy=(n//180)*1.0; c0=isl[0].loops[0][uv].uv.copy()
    for g in isl:
        for l in g.loops: l[uv].uv=(l[uv].uv-c0)*k+Vector((ox,oy))
bm.to_mesh(me); bm.free(); print('islands',n,time.time()-t0)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.pack_islands(udim_source='CLOSEST_UDIM',rotate=True,rotate_method='CARDINAL',scale=True,margin_method='FRACTION',margin=1.6/RES,shape_method='AABB')
bpy.ops.object.mode_set(mode='OBJECT'); print('pack',time.time()-t0)
u=np.empty(len(me.loops)*2,np.float32); me.uv_layers['lm'].data.foreach_get('uv',u); print('uv range',u.min(),u.max())
# --- 环境光探针：每格一个小立方体（6 面顶点色） ---
bm=bmesh.new(); PX=[(x,y) for y in np.arange(.5,24,1.0) for x in np.arange(.5,30,1.0)]
for (x,y) in PX:
    z=1.25+(.75 if x>21 and y>18 else 0); bmesh.ops.create_cube(bm,size=.04,matrix=__import__('mathutils').Matrix.Translation((x,y,z)))
pm=bpy.data.meshes.new('PROBE'); bm.to_mesh(pm); bm.free(); P=bpy.data.objects.new('PROBE',pm); S.collection.objects.link(P)
for a in ('visible_diffuse','visible_glossy','visible_shadow'): setattr(P,a,False)
W=bpy.data.materials.new('w'); W.use_nodes=True; pm.materials.append(W)
for o in (V,P): 
    for k in ('b_ind','b_sky','b_sun'): o.data.color_attributes.new(k,'FLOAT_COLOR','POINT' if o is V else 'CORNER')
# --- 烘焙 ---
S.render.engine='CYCLES'; S.cycles.use_denoising=False; S.cycles.max_bounces=5; S.cycles.diffuse_bounces=5; S.cycles.glossy_bounces=2; S.cycles.caustics_reflective=False; S.cycles.use_adaptive_sampling=False
S.cycles.sample_clamp_indirect=6
bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/map_uv.blend')
sun=bpy.data.objects['sun']; lamps=[o for o in S.objects if o.name.startswith('lamp')]; bg=S.world.node_tree.nodes['Background']; sky=bg.inputs[1].default_value
ims={k:bpy.data.images.new(k,RES,RES,float_buffer=True,alpha=False) for k in ('b_ind','b_sky','b_sun')}

import os; KEEP=len(sys.argv)>3 and sys.argv[3]=='resume'      # 中途断了：加 resume 从烘好的那一步接着来
def data(k,ob,lightmap): return (ims[k].pixels,RES*RES*4,'') if lightmap else (ob.data.color_attributes[k].data,len(ob.data.color_attributes[k].data)*4,'color')
def run(k,ob,lightmap,spp,direct,indirect):
    part=f'{OUT}/part_{ob.name}_{k}.npy'; px,n,at=data(k,ob,lightmap)
    if KEEP and os.path.exists(part): a=np.load(part); px.foreach_set(*((at,a) if at else (a,))); print('kept',part,flush=True); return
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active=ob; S.cycles.samples=spp
    if lightmap:
        for m in ob.data.materials:
            nt=m.node_tree; nd=nt.nodes.get('BK') or nt.nodes.new('ShaderNodeTexImage'); nd.name='BK'; nd.image=ims[k]; [setattr(x,'select',False) for x in nt.nodes]; nd.select=True; nt.nodes.active=nd
        ob.data.uv_layers.active=ob.data.uv_layers['lm']
    else: ob.data.color_attributes.active_color=ob.data.color_attributes[k]
    t=time.time(); f=set(['COLOR']); f=set(); 
    if direct: f.add('DIRECT')
    if indirect: f.add('INDIRECT')
    bpy.ops.object.bake(type='DIFFUSE',pass_filter=f,use_clear=True,margin=3 if lightmap else 0,margin_type='EXTEND',target='IMAGE_TEXTURES' if lightmap else 'VERTEX_COLORS'); print('bake',k,ob.name,round(time.time()-t,1),flush=True)
    px,n,at=data(k,ob,lightmap); a=np.empty(n,np.float32); px.foreach_get(*((at,a) if at else (a,))); np.save(part,a)
def three(ob,lightmap,q):
    sun.hide_render=False; [setattr(o,'hide_render',False) for o in lamps]; bg.inputs[1].default_value=sky; run('b_ind',ob,lightmap,int(SPP*q),False,True)
    sun.hide_render=True; run('b_sky',ob,lightmap,int(SPP*q),True,False)
    sun.hide_render=False; [setattr(o,'hide_render',True) for o in lamps]; bg.inputs[1].default_value=0; run('b_sun',ob,lightmap,max(8,int(SPP*q/3)),True,False)
three(P,False,4); three(V,False,1.5); three(L,True,1)
A={}
for k,i in ims.items():
    a=np.empty(RES*RES*4,np.float32); i.pixels.foreach_get(a); A[k]=a.reshape(RES,RES,4)[:,:,:3]
np.savez(f'{OUT}/lm_raw.npz',**A)
for o,nm in ((V,'vc'),(P,'probe')):
    d={}
    for k in ims:
        ca=o.data.color_attributes[k].data; a=np.empty(len(ca)*4,np.float32); ca.foreach_get('color',a); d[k]=a.reshape(-1,4)[:,:3]
    np.savez(f'{OUT}/{nm}_raw.npz',**d)
bpy.data.objects.remove(P)
bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/map_baked.blend')
print('done',time.time()-t0)
