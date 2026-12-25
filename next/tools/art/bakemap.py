# 烘焙一张地图：bakemap.py <名字> <光照贴图边长> <采样数> [uv|probe|vc|lm:<通道>|all]
# uv 先拆分、展开并存盘；其余阶段可以分开运行（各写各的 npz），互不依赖
import bpy,bmesh,sys,math,time,json,re
import numpy as np
from mathutils import Vector,Matrix
OUT='/home/user/art/out'; NAME=sys.argv[1]; RES=int(sys.argv[2]); SPP=int(sys.argv[3]); PH=sys.argv[4] if len(sys.argv)>4 else 'uv'
meta=json.load(open(f'{OUT}/{NAME}_meta.json')); lay=json.load(open(f'{OUT}/{NAME}_layout.json')); W,D=meta['size']; UVF=f'{OUT}/{NAME}_uv.blend'
LMK=('wall_','dado_','base_','cornice','g_','back','cap','aback','a1','a2','gate','kerb','dock','step','canopy','canbeam','canarm','canpost','pavfloor','roof','beam','teal','foot','c_','decal','ship_','crane','rails','winch_h','awn','stall','fount_','cheek','pier_','imp','far_h','bench')
def join(obs,name):
    for o in obs:
        if o.data.users>1: o.data=o.data.copy()
        me=o.data
        for m in [m for m in o.modifiers]: o.modifiers.remove(m)
        a=me.attributes.get('dens') or me.attributes.new('dens','FLOAT','FACE'); a.data.foreach_set('value',np.full(len(me.polygons),o.get('dens',.5),np.float32))
        me.transform(o.matrix_world)
        if o.matrix_world.determinant()<0: me.flip_normals()
        o.matrix_world.identity()
        if not me.uv_layers: me.uv_layers.new(name='UVMap')
        me.uv_layers[0].name='UVMap'
        while len(me.uv_layers)>1: me.uv_layers.remove(me.uv_layers[1])
        for k in [x.name for x in me.color_attributes]: me.color_attributes.remove(me.color_attributes[k])
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active=obs[0]; bpy.ops.object.join(); r=obs[0]; r.name=name; return r
def pack(L):
    t0=time.time(); me=L.data
    bpy.ops.object.select_all(action='DESELECT'); L.select_set(True); bpy.context.view_layer.objects.active=L
    me.uv_layers.new(name='lm'); me.uv_layers.active=me.uv_layers['lm']
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.context.scene.tool_settings.use_uv_select_sync=False
    bpy.ops.uv.smart_project(angle_limit=math.radians(60),island_margin=0,area_weight=0,correct_aspect=False,scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT'); print('smart',round(time.time()-t0,1),flush=True)
    bm=bmesh.new(); bm.from_mesh(me); uv=bm.loops.layers.uv['lm']; dl=bm.faces.layers.float['dens']; bm.faces.ensure_lookup_table(); seen=set(); n=0
    key=lambda l: (round(l[uv].uv.x,5),round(l[uv].uv.y,5))
    for f in bm.faces:
        if f.index in seen: continue
        st=[f]; seen.add(f.index); isl=[]
        while st:
            g=st.pop(); isl.append(g)
            for lp in g.loops:
                for l2 in lp.edge.link_loops:
                    h=l2.face
                    if h.index not in seen and {key(lp),key(lp.link_loop_next)}=={key(l2),key(l2.link_loop_next)}: seen.add(h.index); st.append(h)
        wa=sum(g.calc_area() for g in isl); ua=0
        for g in isl:
            p=[l[uv].uv for l in g.loops]; ua+=abs(sum(p[i].x*p[(i+1)%len(p)].y-p[(i+1)%len(p)].x*p[i].y for i in range(len(p)))/2)
        k=math.sqrt(wa/ua)*isl[0][dl]*.02 if ua>1e-12 else .001
        n+=1; ox=(n%180)*1.0; oy=(n//180)*1.0; c0=isl[0].loops[0][uv].uv.copy()
        for g in isl:
            for l in g.loops: l[uv].uv=(l[uv].uv-c0)*k+Vector((ox,oy))
    bm.to_mesh(me); bm.free(); print('islands',n,round(time.time()-t0,1),flush=True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(udim_source='CLOSEST_UDIM',rotate=True,rotate_method='CARDINAL',scale=True,margin_method='FRACTION',margin=1.6/RES,shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT'); u=np.empty(len(me.loops)*2,np.float32); me.uv_layers['lm'].data.foreach_get('uv',u); print('pack',round(time.time()-t0,1),'uv',u.min(),u.max(),flush=True)
def ground(x,y,top):
    z=0
    for b in lay['colliders']:
        dx,dy=x-b['c'][0],y-b['c'][1]; c,s=math.cos(b.get('yaw',0)),math.sin(b.get('yaw',0))
        if abs(dx*c+dy*s)<=b['h'][0] and abs(-dx*s+dy*c)<=b['h'][1] and b['c'][2]+b['h'][2]<=top: z=max(z,b['c'][2]+b['h'][2])
    return z
def probes():
    bm=bmesh.new(); up=lay.get('spawnY') or 0          # 有二楼的地图烘两层：楼下一层、楼上一层
    for top in ([up,lay['navY']+.05] if up else [lay['navY']+.05]):
        for j in range(D):
            for i in range(W): bmesh.ops.create_cube(bm,size=.04,matrix=Matrix.Translation((i+.5,j+.5,ground(i+.5,j+.5,top)+1.25)))
    pm=bpy.data.meshes.new('PROBE'); bm.to_mesh(pm); bm.free(); P=bpy.data.objects.new('PROBE',pm); bpy.context.scene.collection.objects.link(P)
    for a in ('visible_diffuse','visible_glossy','visible_shadow'): setattr(P,a,False)
    m=bpy.data.materials.new('w'); m.use_nodes=True; pm.materials.append(m); return P
KS=('b_ind','b_sky')
if PH=='uv':
    bpy.ops.wm.open_mainfile(filepath=f'{OUT}/{NAME}_raw.blend'); S=bpy.context.scene; lm=[];vc=[];sk=[]
    for o in list(S.objects):
        if o.type!='MESH': continue
        mats=' '.join(m.name for m in o.data.materials if m)
        (sk if re.search(r'water|haze',mats) else lm if o.name.startswith(LMK) and 'jerry' not in mats else vc).append(o)
    L=join(lm,'LM'); V=join(vc,'VC'); X=join(sk,'SK') if sk else None; print('faces',len(L.data.polygons),len(V.data.polygons)); pack(L)
    P=probes()
    for o in (V,P):
        for k in KS: o.data.color_attributes.new(k,'FLOAT_COLOR','POINT' if o is V else 'CORNER')
    S.render.engine='CYCLES'; c=S.cycles; c.use_denoising=False; c.max_bounces=5; c.diffuse_bounces=5; c.glossy_bounces=2; c.caustics_reflective=False; c.use_adaptive_sampling=False; c.sample_clamp_indirect=6
    bpy.ops.wm.save_as_mainfile(filepath=UVF); sys.exit()
bpy.ops.wm.open_mainfile(filepath=UVF); S=bpy.context.scene
if len(sys.argv)>5: S.render.threads_mode='FIXED'; S.render.threads=int(sys.argv[5])
lamps=[o for o in S.objects if o.type=='LIGHT' and o.data.type=='POINT']; sun=bpy.data.objects['sun']
def run(ob,k,spp,seed=0):
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active=ob; S.cycles.samples=spp; S.cycles.seed=seed
    sun.hide_render=k!='b_ind'; t=time.time(); lmp=ob.name=='LM'
    if lmp:
        im=bpy.data.images.get('BK') or bpy.data.images.new('BK',RES,RES,float_buffer=True,alpha=False)
        for m in ob.data.materials:
            nt=m.node_tree; nd=nt.nodes.get('BK') or nt.nodes.new('ShaderNodeTexImage'); nd.name='BK'; nd.image=im; [setattr(x,'select',False) for x in nt.nodes]; nd.select=True; nt.nodes.active=nd
        ob.data.uv_layers.active=ob.data.uv_layers['lm']
    else: ob.data.color_attributes.active_color=ob.data.color_attributes[k]
    bpy.ops.object.bake(type='DIFFUSE',pass_filter={'INDIRECT'} if k=='b_ind' else {'DIRECT'},use_clear=True,margin=3 if lmp else 0,margin_type='EXTEND',target='IMAGE_TEXTURES' if lmp else 'VERTEX_COLORS'); print('bake',k,ob.name,round(time.time()-t,1),flush=True)
    if lmp: a=np.empty(RES*RES*4,np.float32); im.pixels.foreach_get(a); return a.reshape(RES,RES,4)[:,:,:3].copy()
    ca=ob.data.color_attributes[k].data; a=np.empty(len(ca)*4,np.float32); ca.foreach_get('color',a); return a.reshape(-1,4)[:,:3].copy()
if PH in ('probe','vc'):
    o=bpy.data.objects['PROBE' if PH=='probe' else 'VC']; q=4 if PH=='probe' else 1.5
    np.savez(f'{OUT}/{NAME}_{PH}.npz',**{k:run(o,k,int(SPP*q)) for k in KS})
elif PH.startswith('lm'):
    k=PH.split(':')[1]; np.save(f'{OUT}/{NAME}_lm_{k}.npy',run(bpy.data.objects['LM'],k,SPP).astype(np.float16))
print('done',PH)
