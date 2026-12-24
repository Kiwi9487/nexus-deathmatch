import bpy,bmesh,math,json,sys
from mathutils import Vector,Matrix,Quaternion
R='/home/user/microsoft/microsoft-rocketbox/Assets/'; O='/home/user/art/out/'; C=O+'char/'
FACE=('Eyebrow','lip','Lip','Mouth','Cheek','Blink','Tongue','Jaw','Nose','Masset','Canin','REye','LEye')
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene
bpy.ops.import_scene.fbx(filepath=R+'Avatars/Professions/Police_Male_02/Export/Police_Male_02.fbx')
A=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]; ME=[o for o in bpy.data.objects if o.type=='MESH'][0]
A.animation_data_clear()
for b in A.pose.bones: b.matrix_basis.identity()
bpy.context.view_layer.update()
# 应用缩放/朝向，骨架改成单位空间（米）
bpy.ops.object.select_all(action='DESELECT'); 
mw=ME.matrix_world.copy(); ME.parent=None; ME.matrix_world=mw
for o in (A,ME): o.select_set(True)
bpy.context.view_layer.objects.active=A; bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
for m in ME.modifiers: 
    if m.type=='ARMATURE': m.object=A
# 面部骨骼权重并入头骨
vg=ME.vertex_groups; hd=vg['Bip01 Head'].index; fi={g.index for g in vg if any(k in g.name for k in FACE)}
for v in ME.data.vertices:
    w=0; 
    for g in v.groups:
        if g.group in fi: w+=g.weight
    if w: 
        cur=sum(g.weight for g in v.groups if g.group==hd); vg['Bip01 Head'].add([v.index],min(1,w+cur),'REPLACE')
for g in [g for g in vg if any(k in g.name for k in FACE)]: vg.remove(g)
bpy.ops.object.select_all(action='DESELECT'); A.select_set(True); bpy.context.view_layer.objects.active=A; bpy.ops.object.mode_set(mode='EDIT')
for b in [b for b in A.data.edit_bones if any(k in b.name for k in FACE)]: A.data.edit_bones.remove(b)
bpy.ops.object.mode_set(mode='OBJECT')
SH=lambda n:n.replace('Bip01 ','').replace(' ','')
def mat(n,c,o,nr,metal=0):
    m=bpy.data.materials.new('C_'+n); m.use_nodes=True; N=m.node_tree.nodes; K=m.node_tree.links; b=N['Principled BSDF']
    i=N.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(C+c); K.new(i.outputs[0],b.inputs['Base Color'])
    r=N.new('ShaderNodeTexImage'); r.image=bpy.data.images.load(C+o); r.image.colorspace_settings.name='Non-Color'; s=N.new('ShaderNodeSeparateColor'); K.new(r.outputs[0],s.inputs[0]); K.new(s.outputs[1],b.inputs['Roughness'])
    if nr: q=N.new('ShaderNodeTexImage'); q.image=bpy.data.images.load(C+nr); q.image.colorspace_settings.name='Non-Color'; t=N.new('ShaderNodeNormalMap'); K.new(q.outputs[0],t.inputs[1]); K.new(t.outputs[0],b.inputs['Normal'])
    return m
for i,m in enumerate(ME.data.materials):
    n=m.name.replace('m158_',''); ME.data.materials[i]=mat(n,n+'_col.jpg',n+'_orm.jpg',None if n=='opacity' else n+'_nrm.jpg')
ME.name='enemy'
# ---- 动画：骨架空间中相对静止姿势的旋转增量（转换到 y 朝上坐标） ----
LOW=['Pelvis','Spine','Spine1','Spine2','Neck','Head','L Thigh','L Calf','L Foot','L Toe0','R Thigh','R Calf','R Foot','R Toe0']
CV=Matrix(((1,0,0),(0,0,1),(0,-1,0)))
rest={b.name:(b.matrix_local.to_3x3().normalized(),b.head_local.copy()) for b in A.data.bones}
def clip(f,name,loop,start=None,end=None):
    pre=set(bpy.data.objects); bpy.ops.import_scene.fbx(filepath=R+f'Animations/all_animations_max_motextr_{f}.max.fbx'); new=[o for o in bpy.data.objects if o not in pre]
    r=[o for o in new if o.type=='ARMATURE'][0]; fr=r.animation_data.action.frame_range; f0=int(start or fr[0]); f1=int(end or fr[1]); out={SH(n):[] for n in LOW}; pos=[]
    S.frame_set(1); 
    for k in range(f0,f1+1):
        S.frame_set(k); M=r.matrix_world
        for n in LOW:
            q=(M@r.pose.bones['Bip01 '+n].matrix).to_3x3().normalized(); D=CV@(q@rest['Bip01 '+n][0].transposed())@CV.transposed(); z=D.to_quaternion(); out[SH(n)].append([round(z.x,4),round(z.y,4),round(z.z,4),round(z.w,4)])
        p=(M@r.pose.bones['Bip01 Pelvis'].matrix).translation; pos.append([round(p.x,4),round(p.z,4),round(-p.y,4)])
    n=len(pos); sp=math.dist(pos[0],pos[-1])/((n-1)/30)
    if loop:  # 去掉根位移
        dz=(pos[-1][2]-pos[0][2])/(n-1); dx=(pos[-1][0]-pos[0][0])/(n-1)
        for i,p in enumerate(pos): p[2]=round(p[2]-dz*i-pos[0][2]*0,4); p[0]=round(p[0]-dx*i,4)
    for o in new: bpy.data.objects.remove(o)
    print('CLIP',name,n,'speed',round(sp,2),'first/last',pos[0],pos[-1]); return dict(fps=30,n=n,speed=round(sp,3),pos=pos,rot=out)
clips=dict(idle=clip('static/m_idle_breathe_01','idle',False),walk=clip('xy/m_walk_neutral','walk',True),run=clip('xy/m_run_neutral','run',True),sprint=clip('xy/m_run_fast_01','sprint',True))
json.dump(clips,open(O+'clips.json','w'),separators=(',',':'))
# ---- 第一人称手臂 ----
AR=ME.copy(); AR.data=ME.data.copy(); AR.name='arms'; S.collection.objects.link(AR)
arm={g.index for g in AR.vertex_groups if any(k in g.name for k in('Forearm','UpperArm','Hand','Finger'))}
keep=set()
for v in AR.data.vertices:
    w=sum(g.weight for g in v.groups if g.group in arm); 
    if w>.5: keep.add(v.index)
bm=bmesh.new(); bm.from_mesh(AR.data); bm.verts.ensure_lookup_table(); uv=bm.loops.layers.uv.active
bi=[i for i,m in enumerate(ME.data.materials) if m.name=='C_body'][0]
bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.material_index!=bi or not all(v.index in keep for v in f.verts)],context='FACES')
bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
bad=0
for f in bm.faces:
    f.material_index=0
    for l in f.loops:
        u,v=l[uv].uv; vt=1-v
        nv=(vt-.42)/.58; 
        if u<.5: nu=u/.29*.5
        else: nu=.5+(u-.71)/.29*.5
        if nu<-.02 or nu>1.02 or nv<-.02: bad+=1
        l[uv].uv=(nu,1-nv)
bm.to_mesh(AR.data); bm.free(); print('ARMS faces',len(AR.data.polygons),'bad uv',bad)
AR.data.materials.clear(); AR.data.materials.append(mat('arms','arms_col.jpg','arms_orm.jpg','arms_nrm.jpg'))
bpy.ops.object.select_all(action='DESELECT'); AR.select_set(True); bpy.context.view_layer.objects.active=AR
m=AR.modifiers.new('ss','SUBSURF'); m.levels=1; m.subdivision_type='CATMULL_CLARK'; m.boundary_smooth='ALL'
while AR.modifiers[0].name!='ss': bpy.ops.object.modifier_move_up(modifier='ss')
bpy.ops.object.modifier_apply(modifier='ss'); print('ARMS sub',len(AR.data.polygons))
def exp(ob,f):
    bpy.ops.object.select_all(action='DESELECT'); A.select_set(True); ob.select_set(True); bpy.context.view_layer.objects.active=ob
    bpy.ops.export_scene.gltf(filepath=f,use_selection=True,export_format='GLB',export_animations=False,export_skins=True,export_yup=True,export_image_format='AUTO',export_tangents=False)
exp(AR,O+'arms_raw.glb'); exp(ME,O+'enemy_raw.glb')
