"""枪械工具箱：+Y 枪口，+Z 上，+X 右，枪膛轴线 z=0，握把位置所有枪一致（手型共用）。单位米。"""
import bpy,bmesh,math,sys
from mathutils import Vector,Matrix
OUT='/home/user/art/out'
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene
from collections import defaultdict
G=defaultdict(list)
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


# ---------- 通用部件 ----------
def ell(a,b,n=22,p=2.5): return [(a*math.copysign(abs(math.cos(t))**(2/p),math.cos(t)),b*math.copysign(abs(math.sin(t))**(2/p),math.sin(t))) for t in [2*math.pi*i/n for i in range(n)]]
def rrod(name,r,y0,y1,mat,grp='body',x=0,z=0,seg=20,ch=.0008): return lathe(name,[(y0,0),(y0,r-ch),(y0+ch,r),(y1-ch,r),(y1,r-ch),(y1,0)],mat,grp,seg,at=(x,0,z))
def barrel(prs,mat='steel',seg=24,z=0,grp='body'): return lathe('barrel',[(prs[0][0],0),*prs,(prs[-1][0],prs[-1][1]*.55),(prs[-1][0]-.02,prs[-1][1]*.5),(prs[-1][0]-.02,0)],mat,grp,seg,at=(0,0,z))
def rail(y0,y1,z,mat='alu',w=1.0,grp='body'):
    xext('rail_base',[(-.0078*w,z-.0055),(.0078*w,z-.0055),(.0078*w,z-.0025),(.0106*w,z),(-.0106*w,z),(-.0078*w,z-.0025)],y0,y1,mat,grp,.0003); y=y0+.003
    while y<y1-.005: xext('tooth',[(-.0106*w,z-.0001),(.0106*w,z-.0001),(.0080*w,z+.0032),(-.0080*w,z+.0032)],y,y+.0052,mat,grp,.0004); y+=.0100
def grip(mat='grip',s=1.0,dz=0,L=1.0,ribs=True,top=-.05):
    secs=[]
    for (yy,zz,a,b) in ((-.0590,-.0500,.0142,.0245),(-.0595,-.0560,.0146,.0235),(-.0630,-.0680,.0150,.0205),(-.0690,-.0850,.0156,.0205),(-.0760,-.1050,.0160,.0215),(-.0825,-.1240,.0162,.0220),(-.0880,-.1400,.0166,.0232),(-.0900,-.1465,.0160,.0225)):
        k=(zz+.05)*L-.05; M=Matrix.Translation((0,yy+(zz-k)*-.30,k+dz))@Matrix.Rotation(-math.radians(18),4,'X'); secs.append((M,ell(a*s,b)))
    loft('grip',secs,mat,bev=.0015)
    if ribs:
        for sx in (-1,1):
            for i in range(6):
                k=.25+i*.11; box('gr',(sx*.0157*s,-.060-.030*k,(-.05-.0965*k*L)+dz),(.0006,.0150,.0016),mat,bev=.0005,rot=('X',-18))
def guard(z0=-.050,w=.0125,mat='alu',y=0,h=1.0):
    f=lambda P:[(a+y,z0+(b+.05)*h) for a,b in P]
    prof('guard',f([(-.0375,-.0500),(-.0375,-.0560),(-.033,-.0775),(-.024,-.0830),(-.001,-.0830),(.0095,-.0765),(.0125,-.0500)]),w,mat,bev=.0008,holes=(f([(-.0340,-.0480),(-.0340,-.0560),(-.0302,-.0752),(-.0230,-.0800),(-.0022,-.0800),(.0066,-.0746),(.0092,-.0480)]),))
def trigger(z=0,mat='steel',w=.0072): prof('trigger',[(a,b+z) for a,b in [(-.0205,-.046),(-.0135,-.046),(-.0115,-.056),(-.0100,-.064),(-.0070,-.0725),(-.0100,-.0738),(-.0140,-.0690),(-.0162,-.0610)]],w,mat,'trigger',bev=.0011)
def pins(ps,x,r=.0021,mat='steel'):
    for (yy,zz) in ps: lathe('pin',[(-x,0),(-x,r),(x,r),(x,0)],mat,axis='X',at=(0,yy,zz),seg=12)
def screws(ps,x,r=.0034,mat='steel'):
    for sx in (-1,1):
        for (yy,zz) in ps:
            o=lathe('screw',[(-.0008,0),(-.0008,r),(.0010,r),(.0014,r*.85),(.0014,r*.5),(.0004,r*.45),(.0004,0)],mat,axis='X',at=(0,0,0),seg=12); o.data.transform(Matrix.Translation((sx*x,yy,zz))@(Matrix.Identity(4) if sx>0 else Matrix.Rotation(math.pi,4,'Z')))
def hexsec(w,z0,z1,c=.45,b=.0): h=(z1-z0)*c/2; return [(-w*.55,z1),(w*.55,z1),(w,z1-h),(w,z0+h),(w*.55,z0),(-w*.55,z0),(-w,z0+h),(-w,z1-h)]
def slots(o,ys,w,hy=.0155,hz=.0036,z=0,bottom=None):
    for yc in ys:
        for sx in (-1,1): boolean(o,cutter(bx((sx*w,yc,z),(.006,hy,hz))))
        if bottom is not None: boolean(o,cutter(bx((0,yc,bottom),(.0036,hy,.006))))
def optic(y=.006,z=.0382,s=1.0,mat='alu'):
    """反射式瞄具；返回光轴高度"""
    C=z+.0338*s; F=lambda v:v*s
    box('op_base',(0,y,z+.0038),(F(.0165),F(.0270),.0050),mat,bev=.0016); box('op_clamp',(F(.0175),y,z+.0018),(.0034,F(.0170),.0058),mat,bev=.0012); lathe('op_knob',[(0,0),(0,.0055),(.006,.0055),(.0068,.0045),(.0068,0)],'steel',axis='X',at=(F(.0205),y,z+.0018),seg=10)
    hood=xext('op_hood',rr(0,C,F(.0212),F(.0195),F(.0050),4),y-F(.0255),y+F(.020),mat,bev=.0010); i1=rr(0,C+.0002,F(.0172),F(.0155),F(.0032),4)
    bm=bmesh.new(); vs=[bm.verts.new((x,y-.06,q)) for x,q in i1]; f=bm.faces.new(vs); r=bmesh.ops.extrude_face_region(bm,geom=[f]); bmesh.ops.translate(bm,verts=[v for v in r['geom'] if isinstance(v,bmesh.types.BMVert)],vec=(0,.12,0)); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); me=bpy.data.meshes.new('cut'); bm.to_mesh(me); bm.free(); boolean(hood,cutter(me))
    box('op_neck',(0,y,z+.0118),(F(.0150),F(.0200),.0045),mat,bev=.0010)
    for sx in (-1,1): box('op_btn',(sx*F(.0216),y-.002,C-.004),(.0010,.0090,.0040),'rubber',bev=.0008)
    xext('glass',rr(0,C+.0002,F(.0173),F(.0156),F(.0032),4),y+F(.0145),y+F(.0152),'glass','glass',bev=0); return C
def tube_scope(y0,y1,z,r=.0150,ro=.0230,re=.0205,mount=(),base=.0382,mat='alu'):
    """望远瞄准镜：物镜在前，目镜在后；镜片为暗色涂层"""
    L=y1-y0; P=[(y0,re-.003),(y0,re),(y0+.004,re+.0008),(y0+.040,re),(y0+.052,r+.001),(y0+.054,r),(y1-.085,r),(y1-.062,ro-.001),(y1-.004,ro),(y1,ro-.0006),(y1,ro-.0030)]
    lathe('sc',[*P,(y1-.006,ro-.0032),(y1-.008,0)],mat,seg=32,at=(0,0,z)); lathe('sc_r',[(y0+.0005,0),(y0+.003,re-.0032),(y0,re-.0030)],'glasslens',seg=28,at=(0,0,z)); lathe('sc_l',[(y1-.0085,0),(y1-.0065,ro-.0030)],'glasslens',seg=28,at=(0,0,z))
    for k in range(18):
        a=math.pi*2*k/18; o=box('kn',(0,0,0),(.0009,.0100,.0011),mat,bev=.0004); o.data.transform(Matrix.Translation((math.cos(a)*(re+.0006),y0+.026,z+math.sin(a)*(re+.0006)))@Matrix.Rotation(-a,4,'Y'))
    m=(y0+y1)/2-.012
    lathe('tur',[(0,0),(r,.0098),(r+.004,.0098),(r+.005,.0112),(r+.0165,.0112),(r+.018,.0100),(r+.018,0)],mat,axis='Z',at=(0,m,z),seg=24); lathe('tur',[(0,0),(r,.0090),(r+.004,.0090),(r+.005,.0102),(r+.0135,.0102),(r+.015,.0092),(r+.015,0)],mat,axis='X',at=(0,m,z),seg=24); lathe('tur',[(0,0),(r+.010,.0088),(r+.0115,.0078),(r+.0115,0)],mat,axis='X',at=(0,m,z),seg=20).data.transform(Matrix.Translation((0,m,z))@Matrix.Rotation(math.pi,4,'Z')@Matrix.Translation((0,-m,-z)))
    for q in mount:
        lathe('ring',[(q-.0085,r-.001),(q-.0085,r+.0036),(q+.0085,r+.0036),(q+.0085,r-.001)],mat,seg=28,at=(0,0,z)); box('rm',(0,q,(z-r+base)/2-.001),(.0095,.0085,(z-r-base)/2+.004),mat,bev=.0012); box('rm2',(0,q,base+.003),(.0150,.0100,.0048),mat,bev=.0012)
        for sx in (-1,1): box('rs',(sx*(r+.0030),q,z),(.0026,.0070,.0032),'steel',bev=.0008)
def irons(yr,yf,z,h,mat='steel',grp='body',dot='accent'):
    """照门与准星；z 为安装面，h 为瞄准线高出安装面的距离"""
    for sx in (-1,1): box('rs',(sx*.0072,yr,z+h/2),(.0042,.0040,h/2+.0015),mat,grp,bev=.0007)
    box('rsb',(0,yr,z+h*.22),(.0105,.0046,h*.22+.001),mat,grp,bev=.0006); box('fs',(0,yf,z+h/2),(.0018,.0050,h/2+.0012),mat,grp,bev=.0005)
    for sx in (-1,1): box('rd',(sx*.0066,yr-.0041,z+h-.0022),(.0010,.0003,.0010),dot,grp,bev=0)
    box('fd',(0,yf-.0051,z+h-.0018),(.0011,.0003,.0011),dot,grp,bev=0)
def curve_mag(y,z,L,bow,ang,hx,hy,mat='poly',n=10,ribs=6,base='poly',round_=True,tab='accent',sect=.0035):
    at=lambda k:Matrix.Translation((0,y+bow*k*k,z-L*k))@Matrix.Rotation(math.radians(ang*k),4,'X')
    loft('mag',[(at(i/(n-1)),rr(0,0,hx,hy,sect,3)) for i in range(n)],mat,'mag')
    for i in range(ribs): o=box('mr',(0,0,0),(hx+.0011,hy*.80,.0022),mat,'mag',bev=.0010); o.data.transform(at(.36+i*.56/max(1,ribs)))
    o=box('mb',(0,0,-.002),(hx+.0032,hy+.0046,.0050),base,'mag',bev=.0020); o.data.transform(at(1))
    if tab: o=box('mt',(0,hy+.003,-.0035),(hx*.8,.0030,.0026),tab,'mag',bev=.0010); o.data.transform(at(1))
    if round_: lathe('round',[(0,0),(0,.0045),(.030,.0045),(.034,.0030),(.046,.0004),(.046,0)],'brass','mag',at=(0,y-hy*.75,z+.0040),seg=12)
def knurl(y0,y1,r,z=0,x=0,mat='steel',n=20,grp='body'):
    for k in range(n): a=2*math.pi*k/n; o=box('kn',(0,0,0),(.0006,(y1-y0)/2,.0008),mat,grp,bev=0); o.data.transform(Matrix.Translation((x+math.cos(a)*r,(y0+y1)/2,z+math.sin(a)*r))@Matrix.Rotation(-a,4,'Y'))
def bipod(y,z,L,mat='alu'):
    box('bp',(0,y,z),(.016,.012,.007),mat,bev=.002)
    for sx in (-1,1): rrod('bl',.0052,y-.004,y+L,mat,x=sx*.0140,z=z-.0075,seg=14); rrod('bl2',.0038,y+L-.01,y+L+.045,'steel',x=sx*.0140,z=z-.0075,seg=12); rrod('bf',.0070,y+L+.035,y+L+.055,'rubber',x=sx*.0140,z=z-.0075,seg=12)
