"""原创卡宾枪 NX-4：+Y 为枪口方向，+Z 上，+X 右；枪膛轴线 z=0。单位米。"""
import bpy,bmesh,math,sys
from mathutils import Vector,Matrix
OUT='/home/user/art/out'
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene
G={'body':[], 'mag':[], 'bolt':[], 'charge':[], 'glass':[], 'trigger':[]}
def add(me,name,mat,grp='body',bev=.0012,seg=2,smooth=True,angle=28):
    o=bpy.data.objects.new(name,me); S.collection.objects.link(o); o['mat']=mat; G[grp].append(o)
    if bev:
        m=o.modifiers.new('b','BEVEL'); m.width=bev; m.segments=seg; m.limit_method='ANGLE'; m.angle_limit=math.radians(angle); m.harden_normals=False; m.miter_outer='MITER_ARC'
    return o
def prof(name,pts,w,mat,grp='body',bev=.0012,x=0,seg=2,holes=(),taper=None):
    """侧面轮廓 (y,z) 沿 X 挤出，宽 w；holes 为减去的轮廓"""
    bm=bmesh.new(); vs=[bm.verts.new((x-w/2,y,z)) for y,z in pts]; f=bm.faces.new(vs)
    r=bmesh.ops.extrude_face_region(bm,geom=[f]); bmesh.ops.translate(bm,verts=[v for v in r['geom'] if isinstance(v,bmesh.types.BMVert)],vec=(w,0,0))
    if taper:
        for v in bm.verts: v.co.x=x+(v.co.x-x)*taper(v.co.y,v.co.z)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o=add(me,name,mat,grp,0)
    for h in holes: cut(o,h,w*3,x)
    m=o.modifiers.new('b','BEVEL'); m.width=bev; m.segments=seg; m.limit_method='ANGLE'; m.angle_limit=math.radians(28); m.miter_outer='MITER_ARC'
    return o
CUT=[]
def cutter(me):
    c=bpy.data.objects.new('cut',me); S.collection.objects.link(c); c.hide_render=True; CUT.append(c); return c
def boolean(o,c,op='DIFFERENCE'):
    m=o.modifiers.new('x','BOOLEAN'); m.object=c; m.operation=op; m.solver='EXACT'
    # 布尔要排在倒角前
    i=[k for k,q in enumerate(o.modifiers) if q.type=='BEVEL']
    if i: o.modifiers.move(len(o.modifiers)-1,i[0])
def cut(o,pts,w,x=0):
    bm=bmesh.new(); vs=[bm.verts.new((x-w/2,y,z)) for y,z in pts]; f=bm.faces.new(vs); r=bmesh.ops.extrude_face_region(bm,geom=[f]); bmesh.ops.translate(bm,verts=[v for v in r['geom'] if isinstance(v,bmesh.types.BMVert)],vec=(w,0,0)); bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    me=bpy.data.meshes.new('cut'); bm.to_mesh(me); bm.free(); boolean(o,cutter(me))
def bx(c,h,rot=None):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=2); bmesh.ops.scale(bm,verts=bm.verts,vec=h)
    if rot: bmesh.ops.rotate(bm,verts=bm.verts,matrix=Matrix.Rotation(math.radians(rot[1]),3,rot[0]))
    bmesh.ops.translate(bm,verts=bm.verts,vec=c); me=bpy.data.meshes.new('bx'); bm.to_mesh(me); bm.free(); return me
def box(name,c,h,mat,grp='body',bev=.0009,rot=None,seg=2): return add(bx(c,h,rot),name,mat,grp,bev,seg)
def lathe(name,pr,mat,grp='body',seg=28,axis='Y',at=(0,0,0),bev=0):
    """pr: [(轴向,半径)]"""
    bm=bmesh.new(); R=[]
    for a,r in pr: R.append([bm.verts.new((r*math.cos(t),a,r*math.sin(t))) for t in [2*math.pi*i/seg for i in range(seg)]])
    for i in range(len(R)-1):
        for k in range(seg): bm.faces.new((R[i][k],R[i][(k+1)%seg],R[i+1][(k+1)%seg],R[i+1][k]))
    if pr[0][1]>1e-5: bm.faces.new(R[0])
    if pr[-1][1]>1e-5: bm.faces.new(R[-1])
    bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-6); bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    if axis=='X': bmesh.ops.rotate(bm,verts=bm.verts,matrix=Matrix.Rotation(-math.pi/2,3,'Z'))
    if axis=='Z': bmesh.ops.rotate(bm,verts=bm.verts,matrix=Matrix.Rotation(math.pi/2,3,'X'))
    bmesh.ops.translate(bm,verts=bm.verts,vec=at); me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); return add(me,name,mat,grp,bev,1,angle=40)
def rr(cx,cz,hx,hz,r,n=5):
    P=[]
    for (sx,sz,a0) in ((1,1,0),(-1,1,90),(-1,-1,180),(1,-1,270)):
        for i in range(n+1):
            a=math.radians(a0+90*i/n); P.append((cx+sx*(hx-r)+r*math.cos(a),cz+sz*(hz-r)+r*math.sin(a)))
    return P
def loft(name,secs,mat,grp='body',bev=0):
    """secs: [(Matrix, [(u,v)...])] 同点数截面放样"""
    bm=bmesh.new(); R=[[bm.verts.new(M@Vector((u,v,0))) for u,v in p] for M,p in secs]; n=len(R[0])
    for i in range(len(R)-1):
        for k in range(n): bm.faces.new((R[i][k],R[i][(k+1)%n],R[i+1][(k+1)%n],R[i+1][k]))
    bm.faces.new(R[0]); bm.faces.new(R[-1]); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); return add(me,name,mat,grp,bev,2,angle=40)
def xext(name,sec,y0,y1,mat,grp='body',bev=.0012):
    """正面截面 (x,z) 沿 Y 挤出"""
    M=lambda y: Matrix(((1,0,0,0),(0,0,1,y),(0,1,0,0),(0,0,0,1)))
    return loft(name,[(M(y0),sec),(M(y1),sec)],mat,grp,bev)

# ---- 上机匣 ----
sec=[(-.0125,.030),(.0125,.030),(.0175,.024),(.0205,.012),(.0205,-.012),(.017,-.0185),(-.017,-.0185),(-.0205,-.012),(-.0205,.012),(-.0175,.024)]
up=xext('upper',sec,-.103,.100,'alu')
boolean(up,cutter(bx((.022,.030,.0035),(.012,.036,.0095))))    # 抛壳窗
box('port_floor',(.0075,.030,.0035),(.001,.036,.0095),'steel',bev=0)
box('port_lip',(.0212,.030,-.0085),(.0016,.038,.0018),'alu'); box('port_def',(.0215,-.013,.004),(.0035,.0055,.0085),'alu',bev=.002)
lathe('fwd_assist',[(-.009,.0),(-.009,.0052),(-.006,.0062),(.012,.0062),(.012,0)],'steel',at=(.0215,-.062,.0095),seg=18)
box('brass_def',(.0,.0,.0215),(.0212,.10,.0010),'alu',bev=.0004)
# 枪机（可动）
xext('bolt',[(.0085,-.0045),(.0165,-.0045),(.0165,.0115),(.0085,.0115)],-.002,.064,'bolt','bolt',.0008)
box('bolt_cut',(.0168,.040,.0065),(.0006,.012,.0022),'dark','bolt',bev=0); 
# ---- 皮卡汀尼导轨 ----
xext('rail_base',[(-.0078,.0295),(.0078,.0295),(.0078,.0325),(.0106,.0350),(-.0106,.0350),(-.0078,.0325)],-.100,.352,'alu',bev=.0003)
y=-.0965
while y<.350:
    xext('tooth',[(-.0106,.0349),(.0106,.0349),(.0080,.0382),(-.0080,.0382)],y,y+.0052,'alu',bev=.0004); y+=.0100
# ---- 护木：八边形 + M-LOK 槽 ----
hs=[(-.0125,.0300),(.0125,.0300),(.0232,.0165),(.0232,-.0165),(.0125,-.0275),(-.0125,-.0275),(-.0232,-.0165),(-.0232,.0165)]
hg=xext('handguard',hs,.1035,.352,'poly2',bev=.0018)
boolean(hg,cutter(bx((0,.23,.001),(.0165,.20,.0205))))
for i in range(5):
    yc=.132+i*.045
    for sx in (-1,1): boolean(hg,cutter(bx((sx*.0232,yc,0),(.006,.0155,.0036))))
    boolean(hg,cutter(bx((0,yc,-.0275),(.0036,.0155,.006))))
    for sx in (-1,1): 
        boolean(hg,cutter(bx((sx*.0178,yc+.022,.0232),(.0030,.0075,.009),('Y',sx*52))))
box('hg_nut',(0,.1015,0),(.0205,.0022,.0235),'steel',bev=.002)
for sx in (-1,1):
    for yy in (.114,.343): lathe('screw',[(-.0008,.0),(-.0008,.0034),(.0012,.0034),(.0016,.0028),(.0016,.0018),(.0006,.0016),(.0006,0)],'steel',axis='X',at=(sx*.0230 if sx>0 else -.0230,yy,-.0118),seg=12)
# ---- 枪管与制退器 ----
lathe('barrel',[(.10,.0),(.10,.0095),(.30,.0092),(.300,.0082),(.405,.0080),(.405,0)],'steel',seg=24)
lathe('gasblock',[(.30,.0),(.30,.0128),(.303,.0135),(.322,.0135),(.325,.0128),(.325,0)],'steel',seg=20)
br=lathe('brake',[(.398,.0),(.398,.0105),(.401,.0122),(.448,.0122),(.4505,.0112),(.4505,.0046),(.425,.0046),(.425,0)],'steel',seg=32)
for i in range(3):
    boolean(br,cutter(bx((0,.412+i*.0125,.001),(.03,.0032,.0048)))); boolean(br,cutter(bx((0,.412+i*.0125,.0125),(.0026,.0032,.005))))
# ---- 下机匣 ----
low=prof('lower',[(-.106,-.0165),(-.106,-.034),(-.098,-.046),(-.070,-.0520),(-.036,-.0520),(-.020,-.050),(.008,-.050),(.012,-.074),(.016,-.0775),(.074,-.0775),(.078,-.072),(.0795,-.030),(.0795,-.0165)],.034,'alu',bev=.0022,seg=3)
boolean(low,cutter(bx((0,.0455,-.070),(.0118,.0290,.03))))
box('magwell_lip',(0,.0452,-.0760),(.0185,.0342,.0030),'alu',bev=.0016)
box('ridge',(0,.075,-.047),(.0178,.0035,.026),'alu',bev=.0012)
lathe('pivot',[(-.0186,.0),(-.0186,.0036),(-.0175,.0042),(.0175,.0042),(.0186,.0036),(.0186,0)],'steel',axis='X',at=(0,.070,-.0225),seg=16)
lathe('takedown',[(-.0186,.0),(-.0186,.0036),(-.0175,.0042),(.0175,.0042),(.0186,.0036),(.0186,0)],'steel',axis='X',at=(0,-.092,-.0235),seg=16)
for (yy,zz) in ((-.032,-.036),(-.050,-.037)): lathe('pin',[(-.0177,.0),(-.0177,.0021),(.0177,.0021),(.0177,0)],'steel',axis='X',at=(0,yy,zz),seg=12)
for sx in (-1,1):
    lathe('selector',[(-.002,.0),(-.002,.0060),(.0022,.0056),(.0026,.0046),(.0026,0)],'steel',axis='X',at=(sx*.0178,-.068,-.0335),seg=18); box('sel_lever',(sx*.0200,-.0595,-.0325),(.0016,.0105,.0027),'accent',bev=.001,rot=None)
lathe('magrel',[(0,.0),(0,.0052),(.0026,.0050),(.003,.0040),(.003,0)],'accent',axis='X',at=(.0172,-.0005,-.040),seg=18); box('magrel_f',(.0176,-.0005,-.040),(.0014,.0085,.0068),'alu',bev=.0014)
box('boltcatch',(-.0184,.004,-.0335),(.0018,.0048,.0105),'steel',bev=.0012)
# 扳机护圈 + 扳机
pts=[(-.0375,-.0500),(-.0375,-.0560),(-.033,-.0775),(-.024,-.0830),(-.001,-.0830),(.0095,-.0765),(.0125,-.0500)]
inn=[(-.0340,-.0480),(-.0340,-.0560),(-.0302,-.0752),(-.0230,-.0800),(-.0022,-.0800),(.0066,-.0746),(.0092,-.0480)]
prof('guard',pts,.0125,'alu',bev=.0008,holes=(inn,))
prof('trigger',[(-.0205,-.048),(-.0135,-.048),(-.0115,-.056),(-.0100,-.064),(-.0070,-.0725),(-.0100,-.0738),(-.0140,-.0690),(-.0162,-.0610)],.0072,'accent','trigger',bev=.0011)
# ---- 握把（椭圆截面放样） ----
def ell(a,b,n=22,p=2.5): return [(a*math.copysign(abs(math.cos(t))**(2/p),math.cos(t)),b*math.copysign(abs(math.sin(t))**(2/p),math.sin(t))) for t in [2*math.pi*i/n for i in range(n)]]
secs=[]; 
for (yy,zz,a,b) in ((-.0590,-.0500,.0142,.0245),(-.0595,-.0560,.0146,.0235),(-.0630,-.0680,.0150,.0205),(-.0690,-.0850,.0156,.0205),(-.0760,-.1050,.0160,.0215),(-.0825,-.1240,.0162,.0220),(-.0880,-.1400,.0166,.0232),(-.0900,-.1465,.0160,.0225)):
    ang=math.radians(18); M=Matrix.Translation((0,yy,zz))@Matrix.Rotation(-ang,4,'X'); secs.append((M,ell(a,b)))
loft('grip',secs,'grip',bev=.0015); box('beaver',(0,-.088,-.0535),(.0118,.011,.0042),'grip',bev=.003,rot=None)
# ---- 缓冲管 + 枪托 ----
lathe('tube',[(-.26,0),(-.26,.0135),(-.257,.0148),(-.107,.0148),(-.107,0)],'alu',at=(0,0,.004),seg=28); lathe('castle',[(-.119,.0),(-.119,.0182),(-.110,.0182),(-.110,0)],'steel',at=(0,0,.004),seg=16)
st=prof('stock',[(-.150,.0240),(-.292,.0240),(-.301,.0215),(-.306,.0150),(-.306,-.0900),(-.300,-.0985),(-.289,-.0985),(-.262,-.0660),(-.225,-.0400),(-.190,-.0290),(-.152,-.0240),(-.147,-.0180),(-.147,.0190)],.037,'poly2',bev=.004,seg=3,holes=([(-.286,-.0220),(-.244,-.0215),(-.250,-.0350),(-.276,-.0560),(-.286,-.0650)],))
prof('cheek',[(-.158,.0232),(-.290,.0232),(-.290,.0300),(-.284,.0325),(-.165,.0325),(-.158,.0285)],.029,'poly2',bev=.004,seg=3)
prof('buttpad',[(-.305,.0205),(-.3155,.0170),(-.3190,.0060),(-.3190,-.0830),(-.3150,-.0940),(-.305,-.0980)],.0345,'rubber',bev=.003,seg=2)
for i in range(8): box('padrib',(0,-.3192,-.0045-.0100*i),(.0150,.0009,.0022),'rubber',bev=.0006)
for sx in (-1,1):
    lathe('qd',[(-.001,.0),(-.001,.0062),(.0010,.0062),(.0012,.0050),(-.0004,.0046),(-.0004,0)],'steel',axis='X',at=(sx*.0186,-.178,-.0080),seg=18)
    for k in range(3): box('st_rib',(sx*.0187,-.204-.014*k,.004),(.0008,.0032,.0110),'poly2',bev=.0006)
# ---- 拉机柄（可动） ----
box('ch_bar',(0,-.108,.0245),(.0085,.012,.0040),'alu','charge'); box('ch_wing',(0,-.1175,.0245),(.0265,.0048,.0046),'accent','charge',bev=.002)
for sx in (-1,1):
    for k in range(4): box('ch_rib',(sx*(.0150+.0030*k),-.1228,.0245),(.0008,.0008,.0040),'alu','charge',bev=.0003)
# ---- 弹匣（可动，弧形放样） ----
ms=[]; 
def msec(w,l): return rr(0,0,w,l,.0035,3)
for i in range(9):
    k=i/8; zz=-.052-.158*k; yy=.0450+.0230*k*k; ang=math.radians(16*k); M=Matrix.Translation((0,yy,zz))@Matrix.Rotation(ang,4,'X'); ms.append((M,msec(.0108,.0278)))
loft('mag',ms,'poly','mag',bev=0)
for i in range(6):
    k=.38+i*.095; zz=-.052-.158*k; yy=.0450+.0230*k*k; M=Matrix.Translation((0,yy,zz))@Matrix.Rotation(math.radians(16*k),4,'X')
    o=box('mag_rib',(0,0,0),(.0121,.0225,.0026),'poly','mag',bev=.0012); o.data.transform(M)
for sx in (-1,1):
    M=Matrix.Translation((sx*.0109,.0466,-.118))@Matrix.Rotation(math.radians(5),4,'X'); o=box('mag_win',(0,0,0),(.0004,.0036,.026),'dark','mag',bev=0); o.data.transform(M)
M=Matrix.Translation((0,.0690,-.2130))@Matrix.Rotation(math.radians(16),4,'X'); o=box('mag_base',(0,0,0),(.0140,.0325,.0052),'poly','mag',bev=.0022); o.data.transform(M)
o=box('mag_tab',(0,.034,-.0015),(.0085,.0035,.0028),'accent','mag',bev=.0012); o.data.transform(M)
lathe('round',[(.0,.0),(.0,.0047),(.034,.0047),(.037,.0030),(.046,.0024),(.054,.0004),(.054,0)],'brass','mag',at=(0,.019,-.0475),seg=14)
# ---- 前握把 / 激光模块 / 背带环 ----
fg=prof('foregrip',[(.262,-.0285),(.166,-.0285),(.166,-.0330),(.196,-.0430),(.214,-.0600),(.224,-.0655),(.236,-.0640),(.262,-.0340)],.023,'poly2',bev=.0035,seg=3)
box('laser',(.0305,.303,.0015),(.0070,.030,.0125),'alu',bev=.0024,seg=3); lathe('lens',[(0,0),(0,.0050),(.0030,.0058),(.004,.0058),(.004,.0044),(.0024,.0040),(.0024,0)],'glasslens',at=(.0305,.3325,.0065),seg=18); lathe('lens2',[(0,0),(0,.0032),(.003,.0036),(.003,0)],'accent',at=(.0305,.3328,-.0060),seg=14)
box('laser_btn',(.0305,.296,.0148),(.0040,.009,.0014),'rubber'); box('laser_mt',(.0245,.303,0),(.0030,.018,.0050),'steel')
# ---- 反射式瞄具 ----
CZ=.0720
box('op_base',(0,.006,.0420),(.0165,.0270,.0050),'alu',bev=.0016,seg=2); box('op_clamp',(.0175,.006,.0400),(.0034,.0170,.0058),'alu',bev=.0012); lathe('op_knob',[(0,0),(0,.0055),(.006,.0055),(.0068,.0045),(.0068,0)],'steel',axis='X',at=(.0205,.006,.0400),seg=10)
o1=rr(0,CZ,.0212,.0195,.0050,4); i1=rr(0,CZ+.0002,.0172,.0155,.0032,4)
hood=xext('op_hood',o1,-.0195,.0260,'alu',bev=.0010); 
bm=bmesh.new(); vs=[bm.verts.new((x,-.05,z)) for x,z in i1]; f=bm.faces.new(vs); r=bmesh.ops.extrude_face_region(bm,geom=[f]); bmesh.ops.translate(bm,verts=[v for v in r['geom'] if isinstance(v,bmesh.types.BMVert)],vec=(0,.12,0)); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); me=bpy.data.meshes.new('cut'); bm.to_mesh(me); bm.free(); boolean(hood,cutter(me))
box('op_neck',(0,.006,.0500),(.0150,.0200,.0045),'alu',bev=.0010)
for sx in (-1,1): box('op_btn',(sx*.0216,.004,CZ-.004),(.0010,.0090,.0040),'rubber',bev=.0008)
lathe('op_turret',[(0,0),(0,.0056),(.0030,.0052),(.0030,0)],'steel',axis='Z',at=(0,.004,CZ+.0193),seg=14)
xext('glass',rr(0,CZ+.0002,.0173,.0156,.0032,4),.0205,.0212,'glass','glass',bev=0)
# 刻字：真实几何微凸太贵，放到贴图里

bpy.context.view_layer.update()
dg=bpy.context.evaluated_depsgraph_get(); final=[]; GN={'body':'rifle_body','mag':'rifle_mag','bolt':'rifle_bolt','charge':'rifle_charge','glass':'rifle_glass','trigger':'rifle_trigger'}
mats={}
def M_(n):
    if n not in mats: mats[n]=bpy.data.materials.new('R_'+n)
    return mats[n]
for g,obs in G.items():
    bm=bmesh.new(); names=[]
    for o in obs:
        me=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); 
        if o['mat'] not in names: names.append(o['mat'])
        for p in me.polygons: p.material_index=names.index(o['mat'])
        bm.from_mesh(me)
    bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>4])
    bmesh.ops.dissolve_degenerate(bm,dist=1e-6,edges=bm.edges)
    me=bpy.data.meshes.new(GN[g]); bm.to_mesh(me); bm.free()
    for n in names: me.materials.append(M_(n))
    o=bpy.data.objects.new(GN[g],me); S.collection.objects.link(o); me.shade_smooth(); 
    me.set_sharp_from_angle(angle=math.radians(32)); w=o.modifiers.new('wn','WEIGHTED_NORMAL'); w.keep_sharp=True; w.weight=60
    final.append(o); print('RIFLE',o.name,sum(len(p.vertices)-2 for p in me.polygons))
for g in G.values():
    for o in g: bpy.data.objects.remove(o)
for c in CUT: bpy.data.objects.remove(c)

# ---------- 程序材质 ----------
P={ # 基色, 金属, 粗糙, 磨损强度, 颗粒凹凸
 'alu':((.060,.064,.070),.75,.44,.75,.0),'poly2':((.115,.108,.094),0,.58,.18,.35),'poly':((.045,.047,.050),0,.55,.15,.35),'grip':((.050,.050,.050),0,.72,.05,1.0),
 'steel':((.085,.085,.09),1,.33,.7,0),'bolt':((.38,.37,.36),1,.28,.3,0),'rubber':((.022,.022,.023),0,.85,0,.3),'accent':((.78,.27,.05),.35,.38,.6,0),
 'brass':((.80,.52,.22),1,.28,0,0),'dark':((.01,.01,.01),0,.6,0,0),'glasslens':((.05,.09,.16),0,.06,0,0),'glass':((.03,.05,.06),0,.03,0,0)}
for n,m in mats.items():
    c,me_,ro,we,gr=P[n]; m.use_nodes=True; nt=m.node_tree; N=nt.nodes; K=nt.links; N.clear()
    out=N.new('ShaderNodeOutputMaterial'); b=N.new('ShaderNodeBsdfPrincipled'); K.new(b.outputs[0],out.inputs[0])
    def V(v): x=N.new('ShaderNodeValue'); x.outputs[0].default_value=v; return x.outputs[0]
    def MA(op,a,q,cl=False):
        x=N.new('ShaderNodeMath'); x.operation=op; x.use_clamp=cl
        for i,s in enumerate((a,q)):
            if isinstance(s,(int,float)): x.inputs[i].default_value=s
            else: K.new(s,x.inputs[i])
        return x.outputs[0]
    tc=N.new('ShaderNodeTexCoord').outputs['Object']
    def noise(sc,det=4,r=.6): x=N.new('ShaderNodeTexNoise'); x.inputs['Scale'].default_value=sc; x.inputs['Detail'].default_value=det; x.inputs['Roughness'].default_value=r; K.new(tc,x.inputs['Vector']); return x.outputs[0]
    geo=N.new('ShaderNodeNewGeometry'); bv=N.new('ShaderNodeBevel'); bv.samples=8; bv.inputs[0].default_value=.0016
    dt=N.new('ShaderNodeVectorMath'); dt.operation='DOT_PRODUCT'; K.new(bv.outputs[0],dt.inputs[0]); K.new(geo.outputs['True Normal'],dt.inputs[1])
    edge=MA('MULTIPLY',MA('SUBTRACT',1,dt.outputs['Value']),9,True)
    ao=N.new('ShaderNodeAmbientOcclusion'); ao.samples=8; ao.inputs['Distance'].default_value=.012; occ=MA('SUBTRACT',1,ao.outputs['AO'],True)
    big=noise(38,5); fine=noise(420,3); scr=noise(120,6,.75)
    wear=MA('MULTIPLY',MA('MULTIPLY',edge,MA('MULTIPLY',MA('SUBTRACT',scr,.40),5,True)),we,True)
    dust=MA('MULTIPLY',occ,.35)
    def mix(a,bc,f):
        x=N.new('ShaderNodeMix'); x.data_type='RGBA'
        for i,s in ((6,a),(7,bc)):
            if isinstance(s,tuple): x.inputs[i].default_value=(*s,1)
            else: K.new(s,x.inputs[i])
        K.new(f,x.inputs[0]) if not isinstance(f,(int,float)) else setattr(x.inputs[0],'default_value',f); return x.outputs[2]
    col=mix(tuple(v*.82 for v in c),tuple(v*1.2 for v in c),big); col=mix(col,(.17,.14,.105),dust); col=mix(col,(.46,.45,.43) if me_>.3 or n=='alu' else tuple(min(1,v*2.6) for v in c),wear)
    rou=MA('ADD',MA('ADD',ro,MA('MULTIPLY',MA('SUBTRACT',big,.5),.30)),MA('MULTIPLY',occ,.25),True); rou=MA('SUBTRACT',rou,MA('MULTIPLY',wear,.12),True)
    met=MA('MAXIMUM',MA('MULTIPLY',me_,MA('SUBTRACT',1,dust)),MA('MULTIPLY',wear,1 if n in('alu','steel','accent') else 0),True)
    K.new(col,b.inputs['Base Color']); K.new(rou,b.inputs['Roughness']); K.new(met,b.inputs['Metallic'])
    bp=N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.10+.5*gr; bp.inputs['Distance'].default_value=.0004; K.new(fine if gr<.9 else noise(260,2),bp.inputs['Height']); K.new(bv.outputs[0],bp.inputs['Normal']); K.new(bp.outputs[0],b.inputs['Normal'])
    m['io']=1
    # 供烘焙：命名节点
    for nm,s in (('S_col',col),('S_rou',rou),('S_met',met)):
        e=N.new('ShaderNodeEmission'); e.name=nm; K.new(s,e.inputs[0])
bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/rifle_src.blend')
