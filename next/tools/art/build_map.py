"""样板地图 "Patio"：Blender 坐标 x 东 / y 北 / z 上，单位米。输出 map.blend + colliders.json"""
import bpy, bmesh, math, json, random, sys, os
from mathutils import Matrix, Vector, Euler
PH='/home/user/art/src/ph'; OUT='/home/user/art/out'
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene
LIB={}; COL=[]; INST=[]
F='modular_factory_facade'; A='modular_urban_apartments_facade'

def load(kit):
    if kit in LIB: return LIB[kit]
    before=set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f'{PH}/m/{kit}/{kit}.gltf')
    new=[o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    d={}
    for o in new:
        if o.type!='MESH': continue
        n=o.name.split('.')[0].replace(kit+'_','')
        d[n]=(o.data, o.matrix_world.copy())
    for o in new:
        for c in list(o.users_collection): c.objects.unlink(o)
    LIB[kit]=d
    for me,_ in d.values(): simplify(me,kit)
    return d

RATIO={'large_iron_gate':.35,'street_lamp_02':.14,'hand_truck':.2,'modular_industrial_pipes_01':.4,'barrel_03':.8,'exterior_aircon_unit':.35,'concrete_road_barrier':.05,'concrete_road_barrier_02':.09,
 'covered_car':1,'metal_trash_can':.5,'street_lamp_01':.45,'cardboard_box_01':.12,'security_camera_01':.3,'wooden_military_crate':.2,'power_box_01':.3,
 'planter_box_02':.5,'modular_fire_escape':.7,'outdoor_table_chair_set_01':.6,'modular_airduct_circular_01':.5,'metal_jerrycan_green':.4,'shrub_03':.6}
def simplify(me,kit):
    if kit in (F,A):
        bm=bmesh.new(); bm.from_mesh(me)
        bmesh.ops.dissolve_limit(bm,angle_limit=math.radians(1.0),verts=bm.verts,edges=bm.edges,delimit={'MATERIAL','UV','SHARP'})
        bmesh.ops.triangulate(bm,faces=bm.faces); bm.to_mesh(me); bm.free()
    elif RATIO.get(kit,1)<1:
        o=bpy.data.objects.new('tmp',me); S.collection.objects.link(o)
        m=o.modifiers.new('d','DECIMATE'); m.ratio=RATIO[kit]
        dg=bpy.context.evaluated_depsgraph_get(); nm=bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        bm=bmesh.new(); bm.from_mesh(nm); bm.to_mesh(me); bm.free(); bpy.data.objects.remove(o)

def put(kit,part,M,mat=None,dens=1.0,raw=True):
    me,mw=load(kit)[part]
    if mat: 
        key=me.name+'|'+mat
        if key not in bpy.data.meshes:
            me2=me.copy(); me2.name=key
            for i,m in enumerate(me2.materials): 
                if m and m.name in MATMAP.get(mat,{}): me2.materials[i]=MATMAP[mat][m.name]
            if mat=='wash' and part=='wall_window_tall_large_04':      # 砖亭内外两层墙背靠背：里层拱洞的侧壁收浅，只和外层刚好接上，不再叠在同一个面上烘黑
                for v in me2.vertices:
                    if v.co.y>.06: v.co.y=.06+(v.co.y-.06)*.225
        me=bpy.data.meshes[key]
    o=bpy.data.objects.new(part,me); S.collection.objects.link(o)
    # 套件零件的网格原点已归位，忽略展示用的摆放位置；单体道具保留自身层级
    L=Matrix.Identity(4) if raw else mw
    if raw and kit not in (F,A): L=mw.copy(); L.translation=(0,0,0)
    o.matrix_world=M@L; o['dens']=dens; INST.append(o); return o

def T(x,y,z=0,r=0,s=1): return Matrix.Translation((x,y,z))@Matrix.Rotation(math.radians(r),4,'Z')@Matrix.Scale(s,4)
LAYERS={      # 异形道具按轮廓分层：(中心 x, y, z, 半长, 半宽, 半高)，由 mapkit.slabs 量出
 'covered_car':[(0,0.05,0.105,0.8,1.55,0.105),(0,0.0,0.255,0.83,1.9,0.045),(0,0.035,0.54,0.72,2.135,0.24),(0,0.15,0.54,0.87,1.75,0.24),(0,0.14,0.82,0.8,1.99,0.04),(0,0.325,0.895,0.8,1.775,0.035),(0,0.485,0.965,0.77,1.515,0.035),(0,0.515,1.035,0.74,1.345,0.035),(0,0.52,1.105,0.71,1.2,0.035),(0,0.51,1.175,0.68,1.07,0.035),(0,0.49,1.245,0.65,0.95,0.035),(0,0.475,1.315,0.62,0.825,0.035),(0,0.485,1.38,0.54,0.635,0.03)],
 'concrete_road_barrier':[(0,0.001,0.104,0.772,0.318,0.104),(0,-0.005,0.26,0.772,0.236,0.052),(-0.001,-0.003,0.572,0.771,0.167,0.26)],
 'concrete_road_barrier_02':[(-0.005,-0.001,0.222,0.779,0.22,0.222),(0.006,-0.029,0.665,0.775,0.164,0.222),(0.017,-0.056,0.944,0.764,0.097,0.055),(-0.059,-0.062,1.055,0.682,0.078,0.055)]}
def prop(kit,x,y,z=0,r=0,s=1,parts=None,col=True,mat='wood',dens=.6,shrink=.0,wall=None):
    """整件道具：以底面中心为锚点"""
    d=load(kit); ps=parts or list(d)
    P=[mw@Vector(c) for n in ps for me,mw in [d[n]] for c in [(v.co.x,v.co.y,v.co.z) for v in me.vertices][::max(1,len(me.vertices)//400)]]
    lo=[min(p[k] for p in P) for k in range(3)]; hi=[max(p[k] for p in P) for k in range(3)]
    c=((lo[0]+hi[0])/2,(lo[1]+hi[1])/2,lo[2])
    if wall: c=((lo[0]+hi[0])/2,hi[1],lo[2])       # 背面贴墙
    M=T(x,y,z,r,s)@Matrix.Translation([-v for v in c])
    for n in ps: put(kit,n,M,dens=dens,raw=False)
    if col and kit in LAYERS:
        for (a,b,c,hx,hy,hz) in LAYERS[kit]: v=Matrix.Rotation(math.radians(r),4,'Z')@Vector((a*s,b*s,0)); box(x+v.x,y+v.y,z+c*s,hx*s-shrink,hy*s-shrink,hz*s,r,mat)
    elif col:
        h=[(hi[k]-lo[k])/2*s for k in range(3)]
        cy=0 if not wall else -h[1]
        q=Matrix.Rotation(math.radians(r),4,'Z')@Vector((0,cy,0))
        box(x+q.x,y+q.y,z+h[2],h[0]-shrink,h[1]-shrink,h[2],r,mat)
def box(x,y,z,hx,hy,hz,r=0,mat='stone'): COL.append(dict(c=[x,y,z],h=[hx,hy,hz],yaw=math.radians(r),mat=mat))

# ---------- 材质 ----------
def tex(n,cs='sRGB'):
    im=bpy.data.images.load(n,check_existing=True)
    if cs!='sRGB': im.colorspace_settings.name='Non-Color'
    return im
def pbr(name,t,tint=(1,1,1),rough=1.0,metal=0.0,nrm=1.0):
    m=bpy.data.materials.new(name); m.use_nodes=True; N=m.node_tree.nodes; K=m.node_tree.links; b=N['Principled BSDF']
    d=f'{PH}/t/{t}/'
    i=N.new('ShaderNodeTexImage'); i.image=tex(d+'Diffuse.jpg')
    mx=N.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs[0].default_value=1; mx.inputs[7].default_value=(*tint,1)
    K.new(i.outputs[0],mx.inputs[6]); K.new(mx.outputs[2],b.inputs['Base Color'])
    a=N.new('ShaderNodeTexImage'); a.image=tex(d+'arm.jpg','n'); sp=N.new('ShaderNodeSeparateColor'); K.new(a.outputs[0],sp.inputs[0]); K.new(sp.outputs[1],b.inputs['Roughness'])
    if metal: K.new(sp.outputs[2],b.inputs['Metallic'])
    n=N.new('ShaderNodeTexImage'); n.image=tex(d+'nor_gl.jpg','n'); nm=N.new('ShaderNodeNormalMap'); nm.inputs[0].default_value=nrm; K.new(n.outputs[0],nm.inputs[1]); K.new(nm.outputs[0],b.inputs['Normal'])
    return m
def flat(name,c,rough=.6,metal=0,emit=0):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if emit: b.inputs['Emission Color'].default_value=(*c,1); b.inputs['Emission Strength'].default_value=emit
    return m
COB=pbr('ground_cobble','cobblestone_floor_08',(.92,.86,.78)); ASP=pbr('ground_asphalt','asphalt_04',(.62,.62,.64)); CON=pbr('concrete','concrete_pavement'); CWL=pbr('concrete_wall','concrete_floor_02',(1.0,.97,.92))
TEAL=pbr('plaster_teal','blue_plaster_weathered',(.62,.95,.95)); PLW=pbr('plaster_worn','worn_plaster_wall',(1.25,1.2,1.1)); HAN=pbr('floor_hangar','hangar_concrete_floor',(3.2,3.0,2.8))
IRON=pbr('container_paint','worn_corrugated_iron',(1.35,.62,.16)); DARK=flat('dark_void',(.012,.013,.015),.9); STEEL=flat('steel_painted',(.09,.12,.125),.5,.0); YEL=flat('safety_yellow',(.75,.46,.04),.6)
WOODM=None
load(F); load(A)
# 灰泥楼换色：克隆材质并乘色
MATMAP={}
def tintmat(src,name,c,sat=None):
    m=bpy.data.materials[src].copy(); m.name=name; nt=m.node_tree; b=[n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'][0]
    l=b.inputs['Base Color'].links[0]; s=l.from_socket
    if sat is not None:
        # 去饱和版本直接生成新贴图，glTF 才能带走
        im=[n for n in nt.nodes if n.type=='TEX_IMAGE' and n.outputs[0]==s][0]; im.image=desat(im.image,name,c,sat); return m
    mx=nt.nodes.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs[0].default_value=1; mx.inputs[7].default_value=(*c,1)
    nt.links.new(s,mx.inputs[6]); nt.links.new(mx.outputs[2],b.inputs['Base Color']); return m
def desat(im,name,c,sat):
    from PIL import Image; import numpy as np
    p=bpy.path.abspath(im.filepath); a=np.asarray(Image.open(p).convert('RGB')).astype(np.float32)/255
    g=a.mean(2,keepdims=True); g=g/g.mean(); d=a/a.mean((0,1)); out=np.clip((g*(1-sat)+d*sat)*np.array(c,np.float32),0,1)
    q=f'{OUT}/tex_{name}.jpg'; Image.fromarray((out*255).astype('uint8')).save(q,quality=93); return tex(q)
MATMAP['cream']={A+'_plaster':tintmat(A+'_plaster','plaster_cream',(.80,.70,.54),.35),A+'_trim_01':tintmat(A+'_trim_01','trim_cream',(.66,.60,.50),.3)}
MATMAP['terra']={}
MATMAP['white']={A+'_plaster':tintmat(A+'_plaster','plaster_white',(.80,.77,.71),.25),A+'_trim_01':tintmat(A+'_trim_01','trim_white',(.70,.67,.62),.2)}
MATMAP['teal']={A+'_objects':tintmat(A+'_objects','objects_teal',(.55,1.5,1.45))}
def merged(a,b): MATMAP[a+'+'+b]={**MATMAP[a],**MATMAP[b]}
MATMAP['wash']={F+'_brick':tintmat(F+'_brick','brick_whitewash',(.80,.77,.72),.12)}
merged('white','teal'); merged('cream','teal')

# ---------- 立面 ----------
def bay(kit,side,line,pos,z,wall,extra=(),dado=None,mat=None,dens=1.0,w=3):
    if side=='N': M=T(pos+w,line,z,0)
    if side=='S': M=T(pos,line,z,180)
    if side=='E': M=T(line,pos,z,-90)
    if side=='W': M=T(line,pos+w,z,90)
    for p in (wall,*extra): put(kit,p,M,mat,dens)
    if dado: put(kit,dado,M,mat,dens)
    return M
FT={ # 工厂砖墙
 'S':('wall_standard_standard_01',(), 'dado_standard_standard_01'),
 'W2':('wall_window_centered_double_01',('window_centered_double_01',),'dado_standard_standard_01'),
 'WL':('wall_window_centered_large_02',('window_centered_large_02',),'dado_standard_standard_01'),
 'WM':('wall_window_centered_medium_02',('window_centered_medium_02',),'dado_standard_standard_01'),
 'WB':('wall_window_centered_large_05',(),'dado_standard_standard_01'),
 'D':('wall_door_recessed_small_01',('door_recessed_small_01',),'dado_door_recessed_small_01'),
 'DL':('wall_door_recessed_large_01',('door_recessed_large_01',),'dado_door_recessed_large_01'),
 'G':('wall_door_garage_centered_01',('door_garage_centered_01',),'dado_garage_centered_01'),
 'ARCH':('wall_window_tall_large_04',(),None)}
AT={ 'S':('wall_standard_standard_01',(),'dado_standard_standard_01'),
 'W1':('wall_window_centered_small_02',('window_centered_small_02',),'dado_standard_standard_01'),
 'W2':('wall_window_centered_double_02',('window_centered_double_02',),'dado_standard_standard_01'),
 'WL':('wall_window_centered_large_02',('window_centered_large_02',),'dado_standard_standard_01'),
 'D':('wall_door_centered_small_01',('door_centered_small_01',),'dado_door_centered_small_01'),
 'DL':('wall_door_centered_large_01',('door_centered_large_01',),'dado_door_centered_large_01')}
def facade(kit,side,line,start,floors,z0=0,mat=None,piers=2,back=True):
    t=FT if kit==F else AT; n=0
    for f,row in enumerate(floors):
        p=start; dens=1.0 if f==0 else (.7 if f==1 else .45)
        for s in row:
            w=6 if s=='G' else 3
            wall,ex,da=t[s]; bay(kit,side,line,p,z0+3*f,wall,ex,da if f==0 else None,mat,dens,w)
            for k in range(w//3):
                q=p+3*k
                if f>0: bay(kit,side,line,q,z0+3*f-.075,'cornice01_standard_standard_01' if kit==F else 'cornice_standard_standard_01',(),None,mat,.4)
                if f==len(floors)-1: bay(kit,side,line,q,z0+3*f+3,'crown_standard_standard_01',(),None,mat,.4)
            p+=w
        n=p-start
    H=z0+3*len(floors)+(.32 if kit==F else .7)
    # 墙柱压住接缝
    i=0
    while i*3<=n:
        if i%piers==0:
            for f in range(len(floors)):
                q=start+3*i
                if any(abs(q-g)<.1 for g in NOPIER.get((side,start,f),[])): continue
                M={'N':T(q,line,z0+3*f,0),'S':T(q,line,z0+3*f,180),'E':T(line,q,z0+3*f,-90),'W':T(line,q,z0+3*f,90)}[side]
                put(kit,'wall_pier_standard_01',M,mat,.5)
                if f==0: put(kit,'dado_pier_pedestal_01',M,mat,.5)
                if f==len(floors)-1: put(kit,'crown_pier_pedestal_01',M@Matrix.Translation((0,0,3)),mat,.4)
        i+=1
    if back:
        d=4; g=.42; c=start+n/2
        b={'N':(c,line+g+d/2,n/2,d/2),'S':(c,line-g-d/2,n/2,d/2),'E':(line+g+d/2,c,d/2,n/2),'W':(line-g-d/2,c,d/2,n/2)}[side]
        cube('back',b[0],b[1],H/2,b[2],b[3],H/2,DARK,dens=.02)
        # 女儿墙顶
        t2={'N':(c,line+.2,n/2,.3),'S':(c,line-.2,n/2,.3),'E':(line+.2,c,.3,n/2),'W':(line-.2,c,.3,n/2)}[side]
        cube('cap',t2[0],t2[1],H-.03,t2[2],t2[3],.05,CWL,dens=.2,uv=2)
    box(*{'N':(c,line+1,H/2,n/2,1,H/2),'S':(c,line-1,H/2,n/2,1,H/2),'E':(line+1,c,H/2,1,n/2,H/2),'W':(line-1,c,H/2,1,n/2,H/2)}[side],0,'brick' if kit==F else 'plaster')
NOPIER={}

def cube(name,x,y,z,hx,hy,hz,mat,dens=1.0,uv=2.0,r=0,bev=0,faces=None,seg=2):
    """世界尺度 UV 的盒子；faces 可限定生成哪些面"""
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=2)
    for v in bm.verts: v.co=Vector((v.co.x*hx,v.co.y*hy,v.co.z*hz))
    if faces is not None:
        dl=[f for f in bm.faces if not any(f.normal.dot(Vector(n))>.9 for n in faces)]; bmesh.ops.delete(bm,geom=dl,context='FACES')
    if bev: bmesh.ops.bevel(bm,geom=bm.edges,offset=bev,segments=seg,affect='EDGES',profile=.5)
    bm.normal_update(); boxuv(bm,uv,(x,y,z)); me=bpy.data.meshes.new(name); 
    if bev:
        for f in bm.faces: f.smooth=True
    bm.to_mesh(me); bm.free(); me.materials.append(mat)
    o=bpy.data.objects.new(name,me); S.collection.objects.link(o); o.matrix_world=T(x,y,z,r); o['dens']=dens; INST.append(o); return o
def boxuv(bm,scale,off=(0,0,0)):
    l=bm.loops.layers.uv.verify()
    for f in bm.faces:
        n=f.normal; a=max(range(3),key=lambda k:abs(n[k]))
        for lp in f.loops:
            p=lp.vert.co+Vector(off)
            u=(p.y,p.z) if a==0 else (p.x,p.z) if a==1 else (p.x,p.y)
            if a==0 and n.x<0: u=(-u[0],u[1])
            if a==1 and n.y>0: u=(-u[0],u[1])
            lp[l].uv=(u[0]/scale,u[1]/scale)

# ===== 建筑 =====
# 北：红砖厂房 3 层（x0-21） + 装卸台后的奶油色楼（x21-30）
facade(F,'N',24,0,[['WL','G','WM','S','D','WL'],['WL']*7,['W2','WM','WM','W2','WM','WM','W2']],piers=2)
facade(A,'N',24,21,[['WL','DL','W1'],['W2','WL','W2'],['W2','WL','W2'],['W1','W2','W1']],z0=.75,mat='cream+teal',piers=3)
# 东：装卸台侧面 + 陶土色公寓，中间留一条 3 米宽的巷子
facade(A,'E',30,18,[['W1','S'],['W2','W1'],['W2','W1'],['W1','W1']],z0=.75,mat='cream+teal',piers=2)
facade(A,'E',30,9,[['W2','D','W1'],['W2','WL','W2'],['W2','WL','W2']],piers=3)
facade(A,'E',30,0,[['W2','S'],['WL','W2'],['WL','W2']],piers=2)
# 南：白灰泥 2 层 + 红砖 2 层（低，让阳光进来）
facade(A,'S',0,0,[['W1','D','S','W2'],['W2','W1','W2','W1']],mat='white+teal',piers=2)
facade(F,'S',0,12,[['WM','S','D','S','WL','WM'],['WL','WM','W2','WM','WL','W2']],piers=2)
# 西：红砖 2 层
facade(F,'W',0,0,[['S','WL','DL','WL','G','WM','S'],['WM','WL','W2','WL','WL','WM','W2','WM']],piers=2)
# 巷子（东，y6-9）：两侧墙 + 尽头楼
def alleywall(side,line,row,floors):
    for f in range(floors):
        for i,s in enumerate(row if f==0 else ['WM']*len(row)):
            wall,ex,da=FT[s]; bay(F,side,line,30.3+3*i,3*f,wall,ex,da if f==0 else None,None,.35)
        for i in range(len(row)):
            bay(F,side,line,30.3+3*i,3*f+3,'crown_standard_standard_01' if f==floors-1 else 'cornice01_standard_standard_01',(),None,None,.3)
alleywall('S',6,['S','D','S'],3); alleywall('N',9,['WM','S','D'],3)
for f in range(4): bay(A,'E',39.2,6,3*f,AT['WL'][0],AT['WL'][1],None,'cream+teal',.3)
cube('aback',39.9,7.5,6,.2,3,6,DARK,dens=.02); cube('a1',35.6,5.2,4.9,5,.2,4.9,DARK,dens=.02); cube('a2',35.6,9.8,4.9,5,.2,4.9,DARK,dens=.02)
d=load('large_iron_gate')
for n in d: put('large_iron_gate',n,T(30.12,7.5,0,-90),dens=.35)
box(30.4,7.5,3,.25,1.5,3,0,'metal')
cube('gateLintel',30.15,7.5,2.98+.2,.2,1.55,.2,CWL,dens=.6,uv=2,bev=.015); cube('gateWall',30.3,7.5,6.4,.16,1.5,3.0,PLW,dens=.4,uv=3)

# ===== 地面 =====
def plane(name,x0,y0,x1,y1,z,mat,uv,dens=1.0,sub=1):
    o=cube(name,(x0+x1)/2,(y0+y1)/2,z-.02,(x1-x0)/2,(y1-y0)/2,.02,mat,dens,uv,faces=[(0,0,1)]); return o
plane('g_main',-.3,5.4,30.3,24.3,0,COB,2); plane('g_lane',-.3,-.3,30.3,4.7,-.0,ASP,4); plane('g_alley',30.3,5.4,40,9.6,0,ASP,4,.35)
# 路缘排水沟：石条 + 铸铁篦子
for i in range(26):
    cube('kerb',i*1.18+.4,5.05,-.03+random.uniform(-.004,.004),.58,.34,.045,CON,dens=.7,uv=2,bev=.012)
box(15,12,-.5,20,16,.5,0,'stone')

# ===== 装卸台（东北，高 0.75） =====
cube('dock',25.5,21,.36,4.5,3,.39,CWL,dens=1,uv=2,bev=.02); box(25.5,21,.375,4.5,3,.375,0,'concrete')
cube('dockedge',25.5,18.0,.70,4.5,.035,.05,YEL,dens=.5); cube('dockedge2',21.0,21,.70,.035,3,.05,YEL,dens=.5)
for i in range(2):
    cube('step',20.8-.35*i,20.6,.25-.125*i,.18+0,1.4,.25-.125*i,CWL,dens=.7,uv=2,bev=.015); box(20.82-.35*i,20.6,.25-.125*i,.18,1.4,.25-.125*i,0,'concrete')
cube('bump1',23.2,17.9,.45,.12,.09,.2,flat('rubber',(.02,.02,.02),.85),dens=.5,bev=.02); cube('bump2',27.2,17.9,.45,.12,.09,.2,bpy.data.materials['rubber'],dens=.5,bev=.02)
# 装卸台雨棚
CAN=pbr('canopy_iron','worn_corrugated_iron',(.75,.95,.95))
cube('canopy',25.6,22.6,3.98,4.3,1.5,.03,CAN,dens=.5,uv=1.6); cube('canbeam',25.6,21.12,3.93,4.3,.05,.09,STEEL,dens=.3)
for x in (21.5,25.6,29.7): cube('canarm',x,22.6,3.9,.04,1.5,.05,STEEL,dens=.3)
for x in (21.5,29.6): cube('canpost',x,21.12,2.33,.045,.045,1.58,STEEL,dens=.4); box(x,21.12,2.33,.06,.06,1.58,0,'metal')

# ===== 中央砖亭（x12-18, y9-15）：东西贯通的拱门，屋顶有天窗 =====
X0,X1,Y0,Y1=12,18,9,15
def shell(side,line,start,row,z=0,mat=None,dens=1.0,dado=True):
    for i,s in enumerate(row):
        wall,ex,da=FT[s]; bay(F,side,line,start+3*i,z,wall,ex,da if dado else None,mat,dens)
# 外皮朝外：东面朝东 = 'W' 侧（法线 +x）
shell('W',X1,Y0,['ARCH','ARCH']); shell('E',X0,Y0,['ARCH','ARCH']); shell('S',Y1,X0,['ARCH','WL']); shell('N',Y0,X0,['WL','WB'])
t=.4
[shell(*a,mat='wash',dado=False) for a in (('E',X1-t,Y0,['ARCH','ARCH']),('W',X0+t,Y0,['ARCH','ARCH']),('N',Y1-t,X0,['ARCH','S']),('S',Y0+t,X0,['S','S']))]
for (x,y,r) in ((X0,Y0,0),(X1,Y0,90),(X1,Y1,180),(X0,Y1,270)):
    put(F,'wall_pier_corner_01',T(x,y,0,r+90),None,.6); put(F,'crown_pier_corner_01',T(x,y,3,r+90),None,.4); put(F,'dado_pier_corner_01',T(x,y,0,r+90),None,.6)
for i in range(2):
    for sd,ln,st in (('W',X1,Y0),('E',X0,Y0),('S',Y1,X0),('N',Y0,X0)): bay(F,sd,ln,st+3*i,3,'crown_standard_standard_01',(),None,None,.4)
put(F,'wall_pier_standard_01',T(X1,12,0,90),None,.6); put(F,'wall_pier_standard_01',T(X0,12,0,-90),None,.6)
plane('pavfloor',X0+.05,Y0+.05,X1-.05,Y1-.05,.015,HAN,3)
# 屋顶：四块板围出 1.8x1.8 天窗
sx0,sx1,sy0,sy1=14.1,15.9,11.1,12.9
for (a,b,c,e) in ((X0,Y0,X1,sy0),(X0,sy1,X1,Y1),(X0,sy0,sx0,sy1),(sx1,sy0,X1,sy1)):
    cube('roof',(a+c)/2,(b+e)/2,3.12,(c-a)/2,(e-b)/2,.12,CWL,dens=.6,uv=2); box((a+c)/2,(b+e)/2,3.12,(c-a)/2,(e-b)/2,.12,0,'concrete')
for i in range(4): cube('bar',sx0+.36*(i+1),12,3.2,.014,.92,.02,STEEL,dens=.3)
for x in (13.3,16.7): cube('beam',x,12,2.94,.07,2.62,.09,STEEL,dens=.5)
for (cx,cy,hx,hy) in ((X1-.2,Y0+.25,.2,.25),(X1-.2,12,.2,.5),(X1-.2,Y1-.25,.2,.25),(X0+.2,Y0+.25,.2,.25),(X0+.2,12,.2,.5),(X0+.2,Y1-.25,.2,.25),(X0+.25,Y1-.2,.25,.2),(16.25,Y1-.2,1.75,.2),(15,Y0+.2,3,.2)):
    box(cx,cy,1.6,hx,hy,1.6,0,'brick')
for (cx,cy,hx,hy) in ((X1-.2,12,.2,3),(X0+.2,12,.2,3),(15,Y1-.2,3,.2)): box(cx,cy,2.95,hx,hy,.35,0,'brick')

# ===== 青绿色隔墙（西南） =====
def lowwall(x,y,hx,hy,h,mat=None):
    cube('teal',x,y,h/2,hx,hy,h/2,mat or TEAL,dens=1,uv=2.4); cube('cap',x,y,h+.05,hx+.05,hy+.05,.05,CON,dens=.6,uv=2,bev=.015); box(x,y,(h+.1)/2,hx,hy,(h+.1)/2,0,'plaster')
    cube('foot',x,y,.09,hx+.03,hy+.03,.09,CON,dens=.6,uv=2,bev=.012)
lowwall(8.28,5.55,3.88,.16,2.5); lowwall(12.0,4.33,.16,1.05,2.496)      # 两段墙的面错开几毫米到几厘米：叠在同一平面上会烘出一条黑缝
# 单挑模式的隔墙：西边一队用青绿，东边一队用土黄，一眼知道自己在哪头。两道长墙挡住出生点，其余三道截断贯穿全场的视线（test/duel.mjs 量）
lowwall(4.9,12.1,.16,3.2,2.5); lowwall(25.1,12.1,.16,3.2,2.5,PLW)
lowwall(14.8,7.0,.16,1.98,2.5); lowwall(20.4,16.2,.16,1.2,2.5,PLW); lowwall(18.2,2.4,.16,2.4,2.3,PLW)

# ===== 集装箱（原创建模，西北） =====
def container(x,y,r,mat=None):
    P=mat or IRONF
    M=T(x,y,0,r); L,W,H=6.06,2.44,2.59; o0=len(INST)
    def corr(name,p0,ux,uz,n,length,height,pitch=.278,depth=.036):
        k=int(length/pitch); pts=[]
        for i in range(k):
            for a,dv in ((0,0),(.26,0),(.38,1),(.62,1),(.74,0)): pts.append(((i+a)*length/k,dv*depth))
        pts.append((length,0)); bm=bmesh.new(); uvl=bm.loops.layers.uv.verify(); V=[]
        for (a,dv) in pts:
            b=Vector(p0)+Vector(ux)*a-Vector(n)*dv; V.append((bm.verts.new(b),bm.verts.new(b+Vector(uz)*height),a))
        for i in range(len(V)-1):
            f=bm.faces.new((V[i][0],V[i+1][0],V[i+1][1],V[i][1]))
            for lp,(u,v) in zip(f.loops,((V[i][2],0),(V[i+1][2],0),(V[i+1][2],height),(V[i][2],height))): lp[uvl].uv=(u/2.3,v/2.3)
        bm.normal_update()
        if bm.faces[:] and sum((f.normal.dot(Vector(n)) for f in bm.faces))<0: bmesh.ops.reverse_faces(bm,faces=bm.faces)
        me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(P); o=bpy.data.objects.new(name,me); S.collection.objects.link(o); o.matrix_world=M; o['dens']=.8; INST.append(o)
    e=.08
    corr('c_s',(-L/2+e,-W/2+.03,.16),(1,0,0),(0,0,1),(0,-1,0),L-2*e,H-.28); corr('c_n',(-L/2+e,W/2-.03,.16),(1,0,0),(0,0,1),(0,1,0),L-2*e,H-.28)
    corr('c_w',(-L/2+.03,-W/2+e,.16),(0,1,0),(0,0,1),(-1,0,0),W-2*e,H-.28)
    def b(px,py,pz,hx,hy,hz,m=None,bev=.008):
        o=cube('c_b',0,0,0,hx,hy,hz,m or P,dens=.6,uv=2.3,bev=bev); o.matrix_world=M@Matrix.Translation((px,py,pz))
    for sx in (-1,1):
        for sy in (-1,1):
            b(sx*(L/2-e/2),sy*(W/2-e/2),H/2,e/2,e/2,H/2)
            for z in (.06,H-.06): b(sx*(L/2-.08),sy*(W/2-.08),z,.09,.085,.062,STEEL)
    for sy in (-1,1):
        for z in (.09,H-.06): b(0,sy*(W/2-.035),z,L/2-.1,.035,.06)
    for sx in (-1,1):
        for z in (.09,H-.06): b(sx*(L/2-.035),0,z,.035,W/2-.1,.06)
    b(0,0,H-.05,L/2-.05,W/2-.05,.02)
    for sy in (-1,1): # 箱门
        b(L/2-.05,sy*(W/4-.02),H/2+.02,.022,W/4-.06,H/2-.2,None,.01)
        for q in (.18,.42):
            cy=sy*(W/2-.06-q*1.1); b(L/2+.012,cy,H/2,.014,.014,H/2-.08,STEEL,.005)
            for z in (.35,1.05,1.75,2.3): b(L/2+.0,cy,z,.022,.045,.03,STEEL,.004)
            b(L/2+.03,cy-.09*sy,1.12,.01,.11,.018,STEEL,.004)
    q=M@Vector((0,0,H/2)); box(q.x,q.y,H/2,L/2,W/2,H/2,r,'metal')
IRONF=pbr('container_paint2','rusty_painted_metal')
def fixiron():
    from PIL import Image; import numpy as np
    a=np.asarray(Image.open(f'{PH}/t/rusty_painted_metal/Diffuse.jpg').convert('RGB')).astype(np.float32)/255; print('IRON mean',a.mean((0,1)))
fixiron()
container(6.0,18.3,8); container(15.0,19.9,93,flat('container_teal',(.06,.20,.24),.55))

# ===== 掩体与道具 =====
prop('covered_car',23.6,6.9,0,82,mat='cloth',shrink=.01,dens=.8)
prop('concrete_road_barrier',20.9,11.6,0,88,mat='concrete',shrink=.04,dens=.8,s=1.15); prop('concrete_road_barrier',21.0,13.5,0,93,mat='concrete',shrink=.04,dens=.8,s=1.15)
prop('concrete_road_barrier',9.1,11.0,0,92,mat='concrete',shrink=.04,dens=.8,s=1.15); prop('concrete_road_barrier',9.0,13.0,0,87,mat='concrete',shrink=.04,dens=.8,s=1.15)
def crates(x,y,z,r,n,s=1.35):
    k=0
    for lv,row in enumerate(n):
        for i in range(row): prop('wooden_military_crate',x+random.uniform(-.03,.03),y+(i-(row-1)/2)*.74*math.cos(math.radians(r)),z+lv*.625,r+random.uniform(-3,3)+(180 if k%2 else 0),s=s,mat='wood',dens=.6); k+=1
crates(26.6,20.4,.75,0,[2,2]); crates(10.0,21.9,0,0,[2,1]); crates(15.0,12.0,.015,0,[2,2,2]); crates(9.7,16.2,0,0,[3,3,3]); crates(8.0,2.4,0,0,[2,2])
prop('barrel_03',3.0,21.6,0,20,mat='metal',shrink=.03); prop('barrel_03',3.75,21.9,0,70,mat='metal',shrink=.03); prop('Barrel_01',3.3,22.5,0,200,mat='metal',shrink=.03)
prop('barrel_03',19.0,8.2,0,120,mat='metal',shrink=.03); prop('Barrel_01',19.2,7.45,0,10,mat='metal',shrink=.03)
prop('utility_box_02',29.55,13.5+2.0,0,-90,mat='metal',shrink=.0,wall=1); prop('utility_box_01',16.5,.4,0,180,mat='metal'); prop('utility_box_02',17.6,.4,0,180,mat='metal')
prop('metal_trash_can',28.9,2.4,0,-60,mat='metal',shrink=.1); prop('trashbag',29.3,3.6,0,30,mat='cloth',shrink=.08); prop('trashbag',28.75,3.9,0,130,s=.9,mat='cloth',shrink=.08)
prop('cardboard_box_01',28.6,22.9,.75,15,s=1.2,mat='wood'); prop('cardboard_box_01',29.2,22.4,.75,70,s=1.1,mat='wood'); prop('cardboard_box_01',28.8,22.75,1.16,40,mat='wood')
prop('hand_truck',22.6,23.5,.75,180,col=False); prop('old_tyre',1.0,14.6,0,0,col=False); prop('old_tyre',.35,15.2,.0,80,col=False)
prop('plastic_crate_02',2.0,3.6,0,15,s=1.2,mat='wood'); prop('plastic_crate_02',2.05,3.6,.3,-10,s=1.2,mat='wood'); prop('plastic_crate_02',2.8,3.5,0,60,s=1.2,mat='wood')
prop('metal_jerrycan_green',9.3,20.9,0,30,col=False); prop('propane_tank',19.8,23.4,0,0,mat='metal',s=1.3)
prop('planter_box_02',29.6,10.0,0,90,mat='wood'); prop('planter_box_02',3.6,.45,0,0,mat='wood'); prop('planter_box_02',8.2,.45,0,0,mat='wood')
sh=load('shrub_03')
for (x,y) in ((29.6,10.0),(3.6,.45),(8.2,.45)):
    for i in range(9):
        n=list(sh)[i%len(sh)]; ax=(-.5+i/8*1.0); dx,dy=(0,ax) if x>20 else (ax,0)
        put('shrub_03',n,T(x+dx,y+dy,.36,random.uniform(0,360),random.uniform(1.3,2.0)),dens=.3)
prop('outdoor_table_chair_set_01',28.4,11.9,0,8,mat='wood',shrink=.12)
# 墙面
def on(side,line,p,z,kit,parts=None,s=1,dens=.6,off=0):
    x,y,r={'N':(p,line-off,0),'S':(p,line+off,180),'E':(line-off,p,-90),'W':(line+off,p,90)}[side]; prop(kit,x,y,z,r,s,parts,col=False,wall=1,dens=dens)
R3=list(load('rollershutter_window_03')); R1=list(load('rollershutter_window_01')); RD=list(load('rollershutter_door')); AC=list(load('exterior_aircon_unit'))
print('shutters',R3,R1,RD,AC)
on('N',24,13.5,0,'rollershutter_door',[RD[1]],s=1.0); on('S',0,16.5,1.0,'rollershutter_window_01',[R1[1]]) if False else None
on('S',0,22.5,.05,'rollershutter_door',[RD[1]]); on('E',30,4.5,.05,'rollershutter_door',[RD[0]]); on('E',30,22.5,.8,'rollershutter_door',[RD[0]])
on('S',0,7.5,1.0,'rollershutter_window_01',[R1[1]])
on('W',0,1.6,3.4,'exterior_aircon_unit',[AC[0]]); on('N',24,16.0,3.35,'exterior_aircon_unit',[AC[1]]); on('E',30,16.6,3.4,'exterior_aircon_unit',[AC[0]]); on('S',0,21.1,3.3,'exterior_aircon_unit',[AC[1]]); on('E',30,1.4,3.4,'exterior_aircon_unit',[AC[1]])
for sd,ln,p in (('N',24,10.5),('W',0,12.0),('S',0,12.0),('E',30,15.0),('S',0,24.0),('E',30,5.9)): on(sd,ln,p,2.2,'street_lamp_02',s=.8,off=.05 if sd!='E' else .1)
on('N',24,12.0,2.75,'security_camera_01',s=1.1,off=.08); on('E',30,18.2,3.1,'security_camera_01',s=1.1,off=.06)
on('N',14.6,17.2,1.0,'power_box_01',s=1.0); on('W',0,4.6,1.1,'power_box_01')
fe=load('modular_fire_escape')
for (n,z) in (('platform_middle',3.2),('railing_middle',3.2),('platform_middle',6.2),('railing_middle',6.2)): put('modular_fire_escape',n,T(30-.52,13.4,z,-90),dens=.3)
on('N',14.6,16.9,2.15,'industrial_wall_lamp',s=1.0); on('S',9.4,13.1,2.15,'industrial_wall_lamp',s=1.0)
# 管道与落水管
pi=load('modular_industrial_pipes_01'); print('pipes',list(pi))
def pipe(x0,y0,z0,x1,y1,z1,rad,mat):
    a,b=Vector((x0,y0,z0)),Vector((x1,y1,z1)); d=b-a; bm=bmesh.new(); bmesh.ops.create_cone(bm,segments=14,radius1=rad,radius2=rad,depth=d.length,cap_ends=False)
    for f in bm.faces: f.smooth=True
    l=bm.loops.layers.uv.verify()
    for f in bm.faces:
        for lp in f.loops: lp[l].uv=(math.atan2(lp.vert.co.y,lp.vert.co.x)*rad,lp.vert.co.z)
    me=bpy.data.meshes.new('pipe'); bm.to_mesh(me); bm.free(); me.materials.append(mat); o=bpy.data.objects.new('pipe',me); S.collection.objects.link(o)
    o.matrix_world=Matrix.Translation((a+b)/2)@d.to_track_quat('Z','Y').to_matrix().to_4x4(); o['dens']=.4; INST.append(o)
ZINC=flat('zinc',(.42,.45,.46),.42,.85)
for (x,y,h) in ((.12,11.6,6.1),(20.8,23.88,9.2),(29.88,17.8,9.6),(11.9,.12,6.4),(29.88,9.25,9.6),(29.88,5.75,9.6)):
    pipe(x,y,.15,x,y,h,.05,ZINC)
    for z in (.5,2.4,4.6,6.0): pipe(x,y,z,x,y,z+.05,.062,STEEL)
# 横跨院子的电缆与灯串
def cable(p,q,sag,n=18,rad=.011,mat=None):
    a,b=Vector(p),Vector(q); P=[a.lerp(b,i/n)-Vector((0,0,sag*4*(i/n)*(1-i/n))) for i in range(n+1)]
    for i in range(n): pipe(*P[i],*P[i+1],rad,mat or bpy.data.materials['rubber'])
    return P
bpy.data.materials['rubber']
BULB=flat('bulb',(1,.72,.38),.4,0,6)
for (p,q,s) in (((0,12.0,7.2),(12.2,12.6,3.5),.12),((17.8,11.6,3.5),(29.9,13.6,7.2),.12),((0.1,20,6.3),(20.9,23.8,6.6),.5),((12,.1,6),(14,9.1,3.5),.35)):
    P=cable(p,q,s,14)
    for v in P[1:-1:2]:
        bm=bmesh.new(); bmesh.ops.create_uvsphere(bm,u_segments=8,v_segments=6,radius=.035); [setattr(f,'smooth',True) for f in bm.faces]; bm.loops.layers.uv.verify()
        me=bpy.data.meshes.new('bulb'); bm.to_mesh(me); bm.free(); me.materials.append(BULB); o=bpy.data.objects.new('bulb',me); S.collection.objects.link(o); o.location=v-Vector((0,0,.06)); o['dens']=.05; INST.append(o)

# ===== 喷绘标识 =====
from PIL import Image,ImageDraw,ImageFont,ImageFilter
import numpy as np
def stencil(name,text,w,h,col,size):
    im=Image.new('L',(w,h),0); d=ImageDraw.Draw(im); f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',size); b=d.textbbox((0,0),text,font=f)
    d.text(((w-b[2]-b[0])/2,(h-b[3]-b[1])/2),text,font=f,fill=255)
    rs=np.random.RandomState(3); n=np.zeros((h,w),np.float32)
    for k,a in ((4,.25),(16,.4),(64,.35)): n+=a*np.asarray(Image.fromarray((rs.rand(h//k+2,w//k+2)*255).astype('uint8')).resize((w,h),3),np.float32)/255
    a=np.asarray(im,np.float32)/255*np.clip((n-.36)*7,0,1)*.93
    rgba=np.dstack([np.full((h,w),c,np.uint8) for c in col]+[(a*255).astype('uint8')]); q=f'{OUT}/tex_{name}.png'; Image.fromarray(rgba).save(q)
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; i=m.node_tree.nodes.new('ShaderNodeTexImage'); i.image=tex(q)
    m.node_tree.links.new(i.outputs[0],b.inputs['Base Color']); m.node_tree.links.new(i.outputs[1],b.inputs['Alpha']); b.inputs['Roughness'].default_value=.8; m.blend_method='BLEND'; return m
def decal(name,mat,M,w,h):
    me=bpy.data.meshes.new(name); me.from_pydata([(-w/2,0,-h/2),(w/2,0,-h/2),(w/2,0,h/2),(-w/2,0,h/2)],[],[(0,1,2,3)]); u=me.uv_layers.new(name='UVMap')
    for i,c in enumerate(((0,0),(1,0),(1,1),(0,1))): u.data[i].uv=c
    me.materials.append(mat); o=bpy.data.objects.new(name,me); S.collection.objects.link(o); o.matrix_world=M; o['dens']=.5; INST.append(o)
decal('decal_nexus',stencil('decal_nexus','NEXUS',1024,256,(236,226,204),250),T(8.0,5.717,1.45,180),5.2,1.3)
decal('decal_nx',stencil('decal_nx','NX-04',512,128,(238,230,214),118),T(6.0,18.3,0,8)@Matrix.Translation((-1.1,-1.232,1.75)),2.1,.52)
decal('decal_a',stencil('decal_a','B2',256,256,(240,200,70),190),T(18.012,12,2.2,90)@Matrix.Translation((0,-.09,.25)),.5,.5)

# ===== 出生点（中心化前坐标） =====
SP=[(2.2,8.2,0),(2.0,2.0,0),(12.8,22.0,180),(27.5,4.2,90),(27.6,16.0,120),(23.6,22.2,200),(21.5,2.2,60),(1.6,23.0-1.2,230),(9.0,14.5,-90),(27.0,10.2,80)]
json.dump(dict(colliders=COL,spawns=SP),open(f'{OUT}/layout.json','w'))
bpy.context.view_layer.update()
tri=0; by={}
for o in INST:
    n=sum(len(p.vertices)-2 for p in o.data.polygons); tri+=n; k=o.data.name.split('|')[0][:26]; by[k]=by.get(k,0)+n
print('INST',len(INST),'TRI',tri,'COL',len(COL)); print(sorted(by.items(),key=lambda t:-t[1])[:22])
lp=bpy.data.objects.new('lamp',bpy.data.lights.new('lamp','POINT')); lp.data.energy=45; lp.data.color=(1,.72,.42); lp.data.shadow_soft_size=.12; lp.location=(16.9,13.6,2.6); S.collection.objects.link(lp)
l2=lp.copy(); l2.name='lamp2'; l2.location=(13.1,10.4,2.6); S.collection.objects.link(l2)
# 天空与太阳
w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; nt=w.node_tree
im=bpy.data.images.load(f'{PH}/h/kloofendal_48d_partly_cloudy_puresky_1k.hdr'); e=nt.nodes.new('ShaderNodeTexEnvironment'); e.image=im
mp=nt.nodes.new('ShaderNodeMapping'); tc=nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(tc.outputs[0],mp.inputs[0]); nt.links.new(mp.outputs[0],e.inputs[0])
cl=nt.nodes.new('ShaderNodeMix'); cl.data_type='RGBA'; cl.blend_type='DARKEN'; cl.inputs[0].default_value=1; cl.inputs[7].default_value=(4,4,4,1); nt.links.new(e.outputs[0],cl.inputs[6]); nt.links.new(cl.outputs[2],nt.nodes['Background'].inputs[0]); nt.nodes['Background'].inputs[1].default_value=1.7
SUNAZ=math.radians(218); SUNEL=math.radians(40)  # 方位角：从 +x 逆时针，太阳在西南
sd=Vector((math.cos(SUNAZ)*math.cos(SUNEL),math.sin(SUNAZ)*math.cos(SUNEL),math.sin(SUNEL)))
mp.inputs['Rotation'].default_value=(0,0,math.radians(0)); S['skyrot']=0
l=bpy.data.objects.new('sun',bpy.data.lights.new('sun','SUN')); l.data.energy=9.0; l.data.color=(1,.86,.68); l.data.angle=math.radians(.6); l.rotation_euler=(-sd).to_track_quat('-Z','Y').to_euler(); S.collection.objects.link(l)
bpy.ops.file.pack_all() if False else None
bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/map_raw.blend')
