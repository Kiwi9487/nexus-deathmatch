"""地图工具箱：Poly Haven 套件拼装、碰撞盒、自制构件、天空与太阳。Blender 坐标 x 东 / y 北 / z 上，单位米。
各地图脚本 from mapkit import * 后摆场景，最后 finish()。"""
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
 'covered_car':1,'metal_trash_can':.5,'street_lamp_01':.12,'cardboard_box_01':.12,'security_camera_01':.3,'wooden_military_crate':.5,'power_box_01':.3,
 'planter_box_02':.5,'modular_fire_escape':.7,'outdoor_table_chair_set_01':.6,'modular_airduct_circular_01':.5,'metal_jerrycan_green':.4,'shrub_03':.3}
RATIO.update({'wooden_military_crate':.06,'industrial_pastic_container':.12,'portable_generator':.12,'overhead_crane':.3,'ocean_buoy':.4,'fire_hydrant':.07,'gothic_statue':.7,'modular_street_seating':.4,'lifebuoy':.25,'plastic_container':.2,'hand_truck':.1,'Barrel_02':.5,'Barrel_01':.6,'barrel_03':.45,'metal_trash_can':.25,'old_tyre':.35,'small_lpg_tank':.4,'propane_tank':.5,'wine_barrel_01':.25,'wicker_basket_01':.07,'planter_box_01':.5,'planter_box_03':.4,'covered_car':.6,'security_camera_01':.15,'outdoor_table_chair_set_01':.35,'street_lamp_02':.1,'exterior_aircon_unit':.18,'power_box_01':.15,'potted_plant_04':.8,'industrial_wall_lamp':.3,'planter_pot_clay':.4,'standing_chalkboard_01':.4,'metal_jerrycan_green':.25})
KITOF={}
def simplify(me,kit):
    KITOF[me.name]=kit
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
        me=bpy.data.meshes[key]
    o=bpy.data.objects.new(part,me); S.collection.objects.link(o)
    # 套件零件的网格原点已归位，忽略展示用的摆放位置；单体道具保留自身层级
    L=Matrix.Identity(4) if raw else mw
    if raw and kit not in (F,A): L=mw.copy(); L.translation=(0,0,0)
    o.matrix_world=M@L; o['dens']=dens; INST.append(o); return o

def T(x,y,z=0,r=0,s=1): return Matrix.Translation((x,y,z))@Matrix.Rotation(math.radians(r),4,'Z')@Matrix.Scale(s,4)
def prop(kit,x,y,z=0,r=0,s=1,parts=None,col=True,mat='wood',dens=.6,shrink=.0,wall=None):
    """整件道具：以底面中心为锚点"""
    d=load(kit); ps=parts or list(d)
    P=[mw@Vector(c) for n in ps for me,mw in [d[n]] for c in [(v.co.x,v.co.y,v.co.z) for v in me.vertices][::max(1,len(me.vertices)//400)]]
    lo=[min(p[k] for p in P) for k in range(3)]; hi=[max(p[k] for p in P) for k in range(3)]
    c=((lo[0]+hi[0])/2,(lo[1]+hi[1])/2,lo[2])
    if wall: c=((lo[0]+hi[0])/2,hi[1],lo[2])       # 背面贴墙
    M=T(x,y,z,r,s)@Matrix.Translation([-v for v in c])
    for n in ps: put(kit,n,M,dens=dens,raw=False)
    if col:
        q=Matrix.Rotation(math.radians(r),4,'Z')
        for (x0,x1,y0,y1,z0,z1) in slabs(kit,tuple(ps)):       # 按轮廓分层贴合，不再用一个大方块罩住，免得踩在空气上、子弹打在空气上
            v=q@Vector((((x0+x1)/2-c[0])*s,((y0+y1)/2-c[1])*s,0)); box(x+v.x,y+v.y,z+((z0+z1)/2-lo[2])*s,max(.03,(x1-x0)/2*s-shrink),max(.03,(y1-y0)/2*s-shrink),(z1-z0)/2*s,r,mat)
SLABS={}
def slabs(kit,ps,step=.11,tol=.07,most=5):
    """把道具从下到上切成薄片，每片取外接矩形，相近的合并"""
    if (kit,ps) in SLABS: return SLABS[kit,ps]
    d=load(kit); T_=[]
    for n in ps:
        me,mw=d[n]; me.calc_loop_triangles(); V=[mw@v.co for v in me.vertices]; T_+=[[V[i] for i in t.vertices] for t in me.loop_triangles]
    z0=min(v.z for t in T_ for v in t); z1=max(v.z for t in T_ for v in t); n=max(1,min(14,round((z1-z0)/step))); dz=(z1-z0)/n; B=[None]*n
    def grow(i,x,y):
        b=B[i]; B[i]=[x,x,y,y] if b is None else [min(b[0],x),max(b[1],x),min(b[2],y),max(b[3],y)]
    for t in T_:
        for v in t: grow(min(n-1,int((v.z-z0)/dz)),v.x,v.y)
        for a,b in ((t[0],t[1]),(t[1],t[2]),(t[2],t[0])):
            for i in range(1,n):
                h=z0+i*dz
                if (a.z-h)*(b.z-h)<0: k=(h-a.z)/(b.z-a.z); X,Y=a.x+(b.x-a.x)*k,a.y+(b.y-a.y)*k; grow(i,X,Y); grow(i-1,X,Y)
    out=[[*b,z0+i*dz,z0+(i+1)*dz] for i,b in enumerate(B) if b]
    gap=lambda a,b: max(abs(a[k]-b[k]) for k in range(4))
    while len(out)>1:
        i=min(range(len(out)-1),key=lambda i:gap(out[i],out[i+1]))
        if gap(out[i],out[i+1])>tol and len(out)<=most: break
        a,b=out[i],out[i+1]; out[i:i+2]=[[min(a[0],b[0]),max(a[1],b[1]),min(a[2],b[2]),max(a[3],b[3]),a[4],b[5]]]
    SLABS[kit,ps]=out; return out
def box(x,y,z,hx,hy,hz,r=0,mat='stone'): COL.append(dict(c=[x,y,z],h=[hx,hy,hz],yaw=math.radians(r),mat=mat))

# ---------- 材质 ----------
def tex(n,cs='sRGB'):
    im=bpy.data.images.load(n,check_existing=True)
    if cs!='sRGB': im.colorspace_settings.name='Non-Color'
    return im
TINTS={}; TEXS={}
def pbr(name,t,tint=(1,1,1),rough=1.0,metal=0.0,nrm=1.0):
    TINTS[name]=tint; TEXS[name]=t
    m=bpy.data.materials.new(name); m.use_nodes=True; N=m.node_tree.nodes; K=m.node_tree.links; b=N['Principled BSDF']
    d=f'{PH}/t/{t}/'
    i=N.new('ShaderNodeTexImage'); i.image=tex(d+'Diffuse.jpg')
    mx=N.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs[0].default_value=1; mx.inputs[7].default_value=(*tint,1)
    K.new(i.outputs[0],mx.inputs[6]); K.new(mx.outputs[2],b.inputs['Base Color'])
    a=N.new('ShaderNodeTexImage'); a.image=tex(d+'arm.jpg','n'); sp=N.new('ShaderNodeSeparateColor'); K.new(a.outputs[0],sp.inputs[0]); K.new(sp.outputs[1],b.inputs['Roughness'])
    if metal: K.new(sp.outputs[2],b.inputs['Metallic'])
    n=N.new('ShaderNodeTexImage'); n.image=tex(d+'nor_gl.jpg','n'); nm=N.new('ShaderNodeNormalMap'); nm.inputs[0].default_value=nrm; K.new(n.outputs[0],nm.inputs[1]); K.new(nm.outputs[0],b.inputs['Normal'])
    return m
def paint(name,c,tint=(1,1,1),base=None):
    """带锈蚀的喷漆铁皮：漆面换成 c，暗部露出的锈保留原色；base 复用已有颜色的贴图"""
    from PIL import Image; import numpy as np
    m=pbr(name,'rusty_painted_metal',tint); i=[n for n in m.node_tree.nodes if n.type=='TEX_IMAGE' and n.image.filepath.endswith('Diffuse.jpg')][0]
    q=f'{OUT}/tex_{base or name}.jpg'
    if not base:
        a=np.asarray(Image.open(bpy.path.abspath(i.image.filepath)).convert('RGB')).astype(np.float32)/255; g=a.mean(2); r=a[...,0]-a[...,2]; k=np.clip((g/np.median(g)-.42)/.35,0,1)[...,None]
        k=k*k*(3-2*k); L=(g/np.median(g))[...,None]; rs=np.random.RandomState(len(name)*7+3); h,w=g.shape
        nz=lambda ny,nx: np.asarray(Image.fromarray((np.pad(rs.rand(ny,nx),((0,1),(0,1)),mode='wrap')*255).astype('uint8')).resize((w+w//nx,h+h//ny),3),np.float32)[:h,:w,None]/255
        streak=nz(3,96)*.6+nz(5,40)*.4; blot=nz(6,6)*.5+nz(17,17)*.5
        P_=np.clip(L,0,1.3)*np.array(c,np.float32); P_=P_*(1-.12*blot)+.12*blot*np.clip(L,0,1.2)*.42       # 日晒褪色发白
        P_*=1-.24*np.clip((streak-.5)*3,0,1)*np.array((.8,.95,1.1),np.float32)                               # 雨水冲出的锈痕
        o=(1-k)*a*np.array((1.0,.85,.7),np.float32)+k*P_; Image.fromarray((np.clip(o,0,1)*255).astype('uint8')).save(q,quality=93)
    i.image=tex(q); return m
def flat(name,c,rough=.6,metal=0,emit=0):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if emit: b.inputs['Emission Color'].default_value=(*c,1); b.inputs['Emission Strength'].default_value=emit
    return m
COB=pbr('ground_cobble','cobblestone_floor_08',(.92,.86,.78)); ASP=pbr('ground_asphalt','asphalt_04',(.62,.62,.64)); CON=pbr('concrete','concrete_pavement'); CWL=pbr('concrete_wall','concrete_floor_02',(1.0,.97,.92))
TEAL=pbr('plaster_teal','blue_plaster_weathered',(.62,.95,.95)); PLW=pbr('plaster_worn','worn_plaster_wall',(1.25,1.2,1.1)); HAN=pbr('floor_hangar','hangar_concrete_floor',(3.2,3.0,2.8))
IRON=pbr('container_paint','worn_corrugated_iron',(1.35,.62,.16)); DARK=flat('dark_void',(.012,.013,.015),.9); STEEL=flat('steel_painted',(.09,.12,.125),.5,.0); YEL=flat('safety_yellow',(.75,.46,.04),.6)
WOODM=None
KITS=os.environ.get('NX_KITS')!='0'                    # 雪山用不到这两套楼房
if KITS: load(F); load(A)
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
if KITS: MATMAP['cream']={A+'_plaster':tintmat(A+'_plaster','plaster_cream',(.80,.70,.54),.35),A+'_trim_01':tintmat(A+'_trim_01','trim_cream',(.66,.60,.50),.3)}
MATMAP['terra']={}
if KITS: MATMAP['white']={A+'_plaster':tintmat(A+'_plaster','plaster_white',(.80,.77,.71),.25),A+'_trim_01':tintmat(A+'_trim_01','trim_white',(.70,.67,.62),.2)}
if KITS: MATMAP['teal']={A+'_objects':tintmat(A+'_objects','objects_teal',(.55,1.5,1.45))}
def merged(a,b): MATMAP[a+'+'+b]={**MATMAP[a],**MATMAP[b]}
if KITS: MATMAP['wash']={F+'_brick':tintmat(F+'_brick','brick_whitewash',(.80,.77,.72),.12)}
if KITS: merged('white','teal'); merged('cream','teal')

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


# ---------- 通用构件 ----------
def plane(name,x0,y0,x1,y1,z,mat,uv,dens=1.0,sub=1):
    o=cube(name,(x0+x1)/2,(y0+y1)/2,z-.02,(x1-x0)/2,(y1-y0)/2,.02,mat,dens,uv,faces=[(0,0,1)]); return o
def shell(side,line,start,row,z=0,mat=None,dens=1.0,dado=True):
    for i,s in enumerate(row):
        wall,ex,da=FT[s]; bay(F,side,line,start+3*i,z,wall,ex,da if dado else None,mat,dens)
def container(x,y,r=0,z=0,paint=None,col=True):
    IRONF=paint or IRONF0; M=T(x,y,z,r); L,W,H=6.06,2.44,2.59; base=z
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
        me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(IRONF); o=bpy.data.objects.new(name,me); S.collection.objects.link(o); o.matrix_world=M; o['dens']=.8; INST.append(o)
    e=.08
    corr('c_s',(-L/2+e,-W/2+.03,.16),(1,0,0),(0,0,1),(0,-1,0),L-2*e,H-.28); corr('c_n',(-L/2+e,W/2-.03,.16),(1,0,0),(0,0,1),(0,1,0),L-2*e,H-.28)
    corr('c_w',(-L/2+.03,-W/2+e,.16),(0,1,0),(0,0,1),(-1,0,0),W-2*e,H-.28)
    def b(px,py,pz,hx,hy,hz,m=None,bev=.008):
        o=cube('c_b',0,0,0,hx,hy,hz,m or IRONF,dens=.6,uv=2.3,bev=bev if max(hx,hy,hz)>.5 else 0,seg=1); o.matrix_world=M@Matrix.Translation((px,py,pz))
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
    q=M@Vector((0,0,H/2)); 
    if col: box(q.x,q.y,base+H/2,L/2,W/2,H/2,r,'metal')
    return M
IRONF0=pbr('container_paint2','rusty_painted_metal')
def crates(x,y,z,r,n,s=1.35):
    k=0
    for lv,row in enumerate(n):
        for i in range(row): prop('wooden_military_crate',x+random.uniform(-.03,.03),y+(i-(row-1)/2)*.74*math.cos(math.radians(r)),z+lv*.625,r+random.uniform(-3,3)+(180 if k%2 else 0),s=s,mat='wood',dens=.6); k+=1
def on(side,line,p,z,kit,parts=None,s=1,dens=.6,off=0):
    x,y,r={'N':(p,line-off,0),'S':(p,line+off,180),'E':(line-off,p,-90),'W':(line+off,p,90)}[side]; prop(kit,x,y,z,r,s,parts,col=False,wall=1,dens=dens)
def pipe(x0,y0,z0,x1,y1,z1,rad,mat):
    a,b=Vector((x0,y0,z0)),Vector((x1,y1,z1)); d=b-a; bm=bmesh.new(); bmesh.ops.create_cone(bm,segments=14,radius1=rad,radius2=rad,depth=d.length,cap_ends=False)
    for f in bm.faces: f.smooth=True
    l=bm.loops.layers.uv.verify()
    for f in bm.faces:
        for lp in f.loops: lp[l].uv=(math.atan2(lp.vert.co.y,lp.vert.co.x)*rad,lp.vert.co.z)
    me=bpy.data.meshes.new('pipe'); bm.to_mesh(me); bm.free(); me.materials.append(mat); o=bpy.data.objects.new('pipe',me); S.collection.objects.link(o)
    o.matrix_world=Matrix.Translation((a+b)/2)@d.to_track_quat('Z','Y').to_matrix().to_4x4(); o['dens']=.4; INST.append(o)
ZINC=flat('zinc',(.42,.45,.46),.42,.85)
flat('rubber',(.02,.02,.02),.85)
def cable(p,q,sag,n=18,rad=.011,mat=None):
    a,b=Vector(p),Vector(q); P=[a.lerp(b,i/n)-Vector((0,0,sag*4*(i/n)*(1-i/n))) for i in range(n+1)]
    for i in range(n): pipe(*P[i],*P[i+1],rad,mat or bpy.data.materials['rubber'])
    return P
BULB=flat('bulb',(1,.72,.38),.4,0,6)
def lights(p,q,s,n=14):
    P=cable(p,q,s,n)
    for v in P[1:-1:2]: ball('bulb',v-Vector((0,0,.06)),.035,BULB,.05)
def ball(name,c,r,mat,dens=.3,seg=8):
    bm=bmesh.new(); bmesh.ops.create_uvsphere(bm,u_segments=seg,v_segments=max(4,seg*3//4),radius=r,calc_uvs=True); [setattr(f,'smooth',True) for f in bm.faces]
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(mat); o=bpy.data.objects.new(name,me); S.collection.objects.link(o); o.location=c; o['dens']=dens; INST.append(o); return o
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

def poly(name,verts,faces,mat,dens=1,uv=2,smooth=False,M=None):
    """任意多边形网格，世界尺度 UV"""
    bm=bmesh.new(); V=[bm.verts.new(v) for v in verts]
    for f in faces:
        try: bm.faces.new([V[i] for i in f])
        except ValueError: pass
    bm.normal_update(); boxuv(bm,uv)
    for f in bm.faces: f.smooth=smooth
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(mat); o=bpy.data.objects.new(name,me); S.collection.objects.link(o)
    if M is not None: o.matrix_world=M
    o['dens']=dens; INST.append(o); return o
def lathe(name,x,y,z,prof,mat,seg=24,dens=.8,uv=1.5,sq=0):
    """旋转体：prof 为 [(半径, 高度)...]"""
    V=[];F_=[]
    for (r,h) in prof:
        for i in range(seg):
            a=2*math.pi*i/seg; V.append((r*math.cos(a),r*math.sin(a),h))
    for j in range(len(prof)-1):
        for i in range(seg): F_.append((j*seg+i,j*seg+(i+1)%seg,(j+1)*seg+(i+1)%seg,(j+1)*seg+i))
    bm=bmesh.new(); B=[bm.verts.new(v) for v in V]; l=bm.loops.layers.uv.verify(); acc=[0]
    for j in range(1,len(prof)): acc.append(acc[-1]+math.hypot(prof[j][0]-prof[j-1][0],prof[j][1]-prof[j-1][1]))
    for n,f in enumerate(F_):
        g=bm.faces.new([B[i] for i in f]); g.smooth=True; j=n//seg; i=n%seg; R=max(prof[j][0],prof[j+1][0])*2*math.pi
        for lp,(u,v) in zip(g.loops,((i/seg*R,acc[j]),((i+1)/seg*R,acc[j]),((i+1)/seg*R,acc[j+1]),(i/seg*R,acc[j+1]))): lp[l].uv=(u/uv,v/uv)
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(mat); o=bpy.data.objects.new(name,me); S.collection.objects.link(o); o.location=(x,y,z)
    o['dens']=dens; m=o.modifiers.new('e','EDGE_SPLIT') if False else None; INST.append(o); return o
def stairs(x,y,dx,dy,w,n,rise,run,mat,z0=0,cap=None,cm='stone'):
    """台阶：(x,y) 为最低一级前缘中点，(dx,dy) 上行方向，逐级实心"""
    r=math.degrees(math.atan2(dy,dx))
    for i in range(n):
        d=run*(i+.5); h=rise*(i+1); cx,cy=x+dx*d,y+dy*d
        cube('step',cx,cy,z0+h/2,run/2+.012,w/2,h/2,mat,dens=.8,uv=2,r=r,bev=.012); box(cx,cy,z0+h/2,run/2,w/2,h/2,r,cm)
def ramp(x,y,dx,dy,w,L,h,mat,z0=0,steps=10):
    r=math.degrees(math.atan2(dy,dx)); M=T(x,y,z0,r)
    poly('step_ramp',[(0,-w/2,0),(L,-w/2,0),(L,-w/2,h),(0,w/2,0),(L,w/2,0),(L,w/2,h)],[(0,1,2),(3,5,4),(0,2,5,3),(1,4,5,2)],mat,1,2,M=M)
    for i in range(steps): d=L*(i+.5)/steps; hh=h*(i+1)/steps; box(x+dx*d,y+dy*d,z0+hh/2-.01,L/steps/2,w/2,hh/2,r,'concrete')
def rail(p,q,h=1.05,mat=None,bars=.12,col=True,mid=True):
    """金属栏杆"""
    a,b=Vector(p),Vector(q); L=(b-a).length; m=mat or STEEL; pipe(*(a+Vector((0,0,h))),*(b+Vector((0,0,h))),.024,m)
    if mid: pipe(*(a+Vector((0,0,.09))),*(b+Vector((0,0,.09))),.014,m)
    k=max(1,round(L/1.5))
    for i in range(k+1): c=a.lerp(b,i/k); pipe(*c,*(c+Vector((0,0,h))),.022,m)
    if bars:
        n=int(L/bars)
        for i in range(1,n): c=a.lerp(b,i/n); pipe(*(c+Vector((0,0,.09))),*(c+Vector((0,0,h))),.0075,m)
    if col: c=(a+b)/2; box(c.x,c.y,c.z+h/2,L/2,.03,h/2,math.degrees(math.atan2(b.y-a.y,b.x-a.x)),'rail')
def deck(x0,y0,x1,y1,z,mat,joist=1.4,edge=None):
    """钢平台：花纹钢板、边梁和托梁；z 是走路的高度"""
    cx,cy,hx,hy=(x0+x1)/2,(y0+y1)/2,(x1-x0)/2,(y1-y0)/2; e=edge or STEEL
    cube('dock',cx,cy,z-.02,hx,hy,.02,mat,dens=.8,uv=1.2); box(cx,cy,z-.07,hx,hy,.07,0,'metal')
    for s in (-1,1): cube('beam',cx+s*(hx-.035),cy,z-.15,.035,hy,.11,e,dens=.5); cube('beam',cx,cy+s*(hy-.035),z-.15,hx,.035,.11,e,dens=.5)
    L=max(hx,hy)*2
    for i in range(1,max(2,round(L/joist))):
        t=-L/2+L*i/max(2,round(L/joist)); cube('beam',cx+(t if hx>hy else 0),cy+(0 if hx>hy else t),z-.12,*((.025,hy-.07) if hx>hy else (hx-.07,.025)),.07,e,dens=.3)
def guard(p,q,panel=None,m=None):
    """平台护栏：立柱、两道横杆、踢脚板；panel 是整块钢板的颜色，能当半身掩体"""
    a,b=Vector(p),Vector(q); L=(b-a).length; m=m or STEEL; c=(a+b)/2; r=math.degrees(math.atan2(b.y-a.y,b.x-a.x))
    for h in (1.08,.58): pipe(*(a+Vector((0,0,h))),*(b+Vector((0,0,h))),.022,m)
    k=max(1,round(L/1.3))
    for i in range(k+1): d=a.lerp(b,i/k); pipe(*d,*(d+Vector((0,0,1.08))),.024,m)
    cube('beam',c.x,c.y,c.z+.06,L/2,.008,.06,YEL,dens=.4,r=r)
    if panel: cube('dock_pn',c.x,c.y,c.z+.56,L/2-.03,.022,.47,panel,dens=.9,uv=2.3,r=r,bev=.006); box(c.x,c.y,c.z+.55,L/2,.04,.55,r,'metal')
    else: box(c.x,c.y,c.z+.55,L/2,.04,.55,r,'rail')
def flight(x,y,dx,dy,w,z0,z1,mat,run=.29,sides=(-1,1)):
    """钢楼梯：(x,y) 是最低一级前缘中点，(dx,dy) 上行方向；返回顶端位置"""
    n=math.ceil((z1-z0)/.185); rise=(z1-z0)/n; L=run*n; r=math.degrees(math.atan2(dy,dx)); M=T(x,y,z0,r)
    for i in range(n):
        d=run*(i+.5); h=rise*(i+1); X,Y=x+dx*d,y+dy*d
        o=cube('step',0,0,0,run/2+.015,w/2-.03,.016,mat,dens=.8,uv=1.2); o.matrix_world=M@Matrix.Translation((d,0,h-.016)); o=cube('step_n',0,0,0,.012,w/2-.03,.03,YEL,dens=.5); o.matrix_world=M@Matrix.Translation((d-run/2,0,h-.03))
        t=min(h,.55); box(X,Y,z0+h-t/2,run/2+.005,w/2,t/2,r,'metal')
    for s in sides:
        v=w/2*s; poly('step_st',[(p,v+q,k) for q in (-.03,.03) for (p,k) in ((-.05,0),(.22,0),(L,z1-z0-.22),(L,z1-z0+.03),(-.05,.12))],[(0,1,2,3,4),(9,8,7,6,5),(0,5,6,1),(1,6,7,2),(3,8,9,4),(4,9,5,0),(2,7,8,3)],STEEL,.5,2,M=M)
        P=lambda d,h: M@Vector((d,v,(z1-z0)*d/L+rise*.5+h))
        for h in (1.0,.52): pipe(*P(run*.5,h),*P(L,h),.022,STEEL)
        for i in range(5): d=run*.5+(L-run*.5)*i/4; pipe(*P(d,-.12),*P(d,1.0),.02,STEEL)
        for i in range(0,n,2):
            d=run*(i+1); q=M@Vector((min(d,L-run/2),v,0)); h=rise*(i+1); box(q.x,q.y,z0+h+.5,run,.03,.55,r,'rail')
    return x+dx*L,y+dy*L
def finish(name,size,spawns,hdr,sunaz,sunel,sun=(9,(1,.86,.68)),sky=1.7,skymax=4,lamps=(),navY=.8,start=None,pose=None,spawnY=0):
    """写出 <name>_raw.blend、<name>_layout.json；meta 记录运行时要用的太阳参数"""
    import numpy as np
    im=bpy.data.images.load(f'{PH}/h/{hdr}_1k.hdr'); w,h=im.size; a=np.empty(w*h*4,np.float32); im.pixels.foreach_get(a); a=a.reshape(h,w,4)[:,:,:3].sum(2); yy,xx=np.unravel_index(a.argmax(),(h,w)); us=(xx+.5)/w
    json.dump(dict(size=size,navY=navY,spawnY=spawnY,start=start,pose=pose,colliders=COL,spawns=spawns),open(f'{OUT}/{name}_layout.json','w'))
    json.dump(dict(size=size,sunaz=sunaz,sunel=sunel,sun=[sun[0],*sun[1]],sky=sky,skymax=skymax,hdr=hdr,skyrot=(1-us)*360-sunaz,tints=TINTS,texs=TEXS,lamps=[[*l[:4],*l[4]] for l in lamps]),open(f'{OUT}/{name}_meta.json','w'))
    bpy.context.view_layer.update(); tri=0; by={}
    for o in INST:
        n=sum(len(p.vertices)-2 for p in o.data.polygons); tri+=n; k=KITOF.get(o.data.name.split('|')[0],o.data.name.split('.')[0])[:26]; by[k]=by.get(k,0)+n
    print('INST',len(INST),'TRI',tri,'COL',len(COL)); print(sorted(by.items(),key=lambda t:-t[1])[:22])
    E=bpy.data.objects.new('lamps',None); S.collection.objects.link(E)
    for i,(x,y,z,e,c) in enumerate(lamps or [(0,0,-5,0,(1,1,1))]):
        lp=bpy.data.objects.new(f'lamp{i}',bpy.data.lights.new('lamp','POINT')); lp.data.energy=e; lp.data.color=c; lp.data.shadow_soft_size=.12; lp.location=(x,y,z); S.collection.objects.link(lp)
    w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; nt=w.node_tree
    e=nt.nodes.new('ShaderNodeTexEnvironment'); e.image=im
    mp=nt.nodes.new('ShaderNodeMapping'); tc=nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(tc.outputs[0],mp.inputs[0]); nt.links.new(mp.outputs[0],e.inputs[0]); mp.inputs['Rotation'].default_value=(0,0,math.radians((.5-us)*360-sunaz))
    cl=nt.nodes.new('ShaderNodeMix'); cl.data_type='RGBA'; cl.blend_type='DARKEN'; cl.inputs[0].default_value=1; cl.inputs[7].default_value=(skymax,)*3+(1,); nt.links.new(e.outputs[0],cl.inputs[6]); nt.links.new(cl.outputs[2],nt.nodes['Background'].inputs[0]); nt.nodes['Background'].inputs[1].default_value=sky
    A_,E_=math.radians(sunaz),math.radians(sunel); sd=Vector((math.cos(A_)*math.cos(E_),math.sin(A_)*math.cos(E_),math.sin(E_)))
    l=bpy.data.objects.new('sun',bpy.data.lights.new('sun','SUN')); l.data.energy=sun[0]; l.data.color=sun[1]; l.data.angle=math.radians(.6); l.rotation_euler=(-sd).to_track_quat('-Z','Y').to_euler(); S.collection.objects.link(l)
    bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/{name}_raw.blend')
