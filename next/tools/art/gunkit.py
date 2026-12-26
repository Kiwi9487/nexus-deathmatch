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
    if tuple(pr[0])!=tuple(pr[-1]):                             # 首尾相同是一圈管壁，中间要透空，不能封口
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

def fil(P,r=.003,step=15):
    """把折线轮廓的每个拐角倒成圆弧；点可以写成 (y,z,半径) 单独指定"""
    out=[]; m=len(P)
    for i,p in enumerate(P):
        q=p[2] if len(p)>2 else r; a,b,c=Vector(P[i-1][:2]),Vector(p[:2]),Vector(P[(i+1)%m][:2]); u,v=a-b,c-b; lu,lv=u.length,v.length
        if q<=0 or lu<1e-6 or lv<1e-6: out.append(tuple(b)); continue
        u/=lu; v/=lv; ang=math.acos(max(-1,min(1,u.dot(v))))
        if ang>math.radians(174) or ang<.02: out.append(tuple(b)); continue
        t=min(q/math.tan(ang/2),.485*lu,.485*lv); R=t*math.tan(ang/2); o=b+(u+v).normalized()*(R/math.sin(ang/2)); p0,p1=b+u*t-o,b+v*t-o
        a0,a1=math.atan2(p0.y,p0.x),math.atan2(p1.y,p1.x); d=(a1-a0+math.pi)%(2*math.pi)-math.pi; k=max(1,math.ceil(abs(d)/math.radians(step)))
        out+=[(o.x+R*math.cos(a0+d*j/k),o.y+R*math.sin(a0+d*j/k)) for j in range(k+1)]
    return out
def pf(name,pts,w,mat,grp='body',bev=.0010,x=0,r=.003,holes=(),hr=.003,seg=2,taper=None): return prof(name,fil(pts,r),w,mat,grp,bev,x,seg,[fil(h,hr) for h in holes],taper)
def side(name,pts,x,t,mat,grp='body',bev=.0006,r=.002,holes=(),hr=.0015,sides=(-1,1)):
    """贴在两侧的薄板：x 是板外表面到中心的距离，t 是厚度"""
    return [pf(name,pts,t,mat,grp,bev,s*(x-t/2),r,holes,hr) for s in sides]
def prism(pts,x0,x1):
    bm=bmesh.new(); pts=fil(pts,0); vs=[bm.verts.new((x0,y,z)) for y,z in pts]; f=bm.faces.new(vs); r=bmesh.ops.extrude_face_region(bm,geom=[f]); bmesh.ops.translate(bm,verts=[v for v in r['geom'] if isinstance(v,bmesh.types.BMVert)],vec=(x1-x0,0,0)); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); me=bpy.data.meshes.new('pr'); bm.to_mesh(me); bm.free(); return me
def pocket(o,pts,x,depth,r=.0015,sides=(-1,1)):
    """在两侧挖浅槽，不穿透"""
    for s in sides: boolean(o,cutter(prism(fil(pts,r),s*(x-depth),s*(x+.02))))
def through(o,pts,r=.0015,w=.1): boolean(o,cutter(prism(fil(pts,r),-w,w)))
def rect(y0,y1,z0,z1): return [(y0,z0),(y1,z0),(y1,z1),(y0,z1)]
def slot(yc,zc,l,h): return [(yc-l/2,zc-h/2,h*.49),(yc+l/2,zc-h/2,h*.49),(yc+l/2,zc+h/2,h*.49),(yc-l/2,zc+h/2,h*.49)]
def tube_cut(o,r,y0,y1,x=0,z=0,seg=28): boolean(o,cutter(cyl_me(r,y0,y1,x,z,seg)))
def cyl_me(r,y0,y1,x=0,z=0,seg=28):
    bm=bmesh.new(); R=[[bm.verts.new((x+r*math.cos(t),y,z+r*math.sin(t))) for t in [2*math.pi*i/seg for i in range(seg)]] for y in (y0,y1)]
    for k in range(seg): bm.faces.new((R[0][k],R[0][(k+1)%seg],R[1][(k+1)%seg],R[1][k]))
    bm.faces.new(R[0]); bm.faces.new(R[1]); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); me=bpy.data.meshes.new('cy'); bm.to_mesh(me); bm.free(); return me
def move(o,M): o.data.transform(M); return o
def sec_cut(o,sec,y0,y1):
    """按正面截面 (x,z) 沿 Y 掏空"""
    bm=bmesh.new(); R=[[bm.verts.new((x,y,z)) for x,z in sec] for y in (y0,y1)]; n=len(sec)
    for k in range(n): bm.faces.new((R[0][k],R[0][(k+1)%n],R[1][(k+1)%n],R[1][k]))
    bm.faces.new(R[0]); bm.faces.new(R[1]); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); me=bpy.data.meshes.new('sc'); bm.to_mesh(me); bm.free(); boolean(o,cutter(me))
def cr(vals,t):
    """按站点做 Catmull-Rom 插值；vals 是等长元组列表"""
    n=len(vals)-1; f=min(max(t,0),1)*n; i=min(int(f),n-1); u=f-i; g=lambda k:vals[min(max(k,0),n)]
    return [.5*((2*b)+(c-a)*u+(2*a-5*b+4*c-d)*u*u+(3*b-a-3*c+d)*u**3) for a,b,c,d in zip(g(i-1),g(i),g(i+1),g(i+2))]
def egg(a,bt,bb,n=32,p=2.4,pb=None):
    o=[]
    for i in range(n):
        t=2*math.pi*i/n; c,s=math.cos(t),math.sin(t); q=p if s>=0 else (pb or p); o.append((a*math.copysign(abs(c)**(2/q),c),(bt if s>=0 else bb)*math.copysign(abs(s)**(2/q),s)))
    return o
def bodyY(name,st,mat,grp='body',n=28,seg=32,p=2.4,pb=None,bev=0,lin=False):
    """沿枪身方向放样的流线件；st: (y, 中心z, 半宽, 上半高, 下半高)。用于木托、护木"""
    S_=[]
    for i in range(n+1):
        if lin:
            t=i/n*(len(st)-1); k=min(int(t),len(st)-2); y,zc,a,bt,bb=[u+(v-u)*(t-k) for u,v in zip(st[k],st[k+1])]
        else: y,zc,a,bt,bb=cr(st,i/n)
        S_.append((Matrix(((1,0,0,0),(0,0,1,y),(0,1,0,zc),(0,0,0,1))),egg(a,bt,bb,seg,p,pb)))
    return loft(name,S_,mat,grp,bev)

# ---------- 通用部件 ----------
def ell(a,b,n=22,p=2.5): return [(a*math.copysign(abs(math.cos(t))**(2/p),math.cos(t)),b*math.copysign(abs(math.sin(t))**(2/p),math.sin(t))) for t in [2*math.pi*i/n for i in range(n)]]
def rrod(name,r,y0,y1,mat,grp='body',x=0,z=0,seg=20,ch=.0008): return lathe(name,[(y0,0),(y0,r-ch),(y0+ch,r),(y1-ch,r),(y1,r-ch),(y1,0)],mat,grp,seg,at=(x,0,z))
def xrod(name,r,x0,x1,y,z,mat,grp='body',seg=16,ch=.0005): return lathe(name,[(x0,0),(x0,r-ch),(x0+ch,r),(x1-ch,r),(x1,r-ch),(x1,0)],mat,grp,seg,'X',(0,y,z))
def zrod(name,r,z0,z1,x,y,mat,grp='body',seg=16,ch=.0005): return lathe(name,[(z0,0),(z0,r-ch),(z0+ch,r),(z1-ch,r),(z1,r-ch),(z1,0)],mat,grp,seg,'Z',(x,y,0))
def barrel(prs,bore=.0046,mat='park',seg=28,z=0,grp='body',x=0):
    """prs: [(y,半径)]，枪口带内倒角和看得见的膛孔"""
    y1,r1=prs[-1]; return lathe('barrel',[(prs[0][0],0),*prs[:-1],(y1-.0008,r1),(y1,r1-.0008),(y1,bore+.0012),(y1-.0012,bore),(y1-.03,bore),(y1-.03,0)],mat,grp,seg,at=(x,0,z))
def rail(y0,y1,z,mat='alu',w=1.0,grp='body',pitch=.0100):
    """皮卡汀尼导轨；z 是齿根高度，齿顶高 3.2 毫米"""
    xext('rail_base',[(-.0074*w,z-.0062),(.0074*w,z-.0062),(.0074*w,z-.0030),(.0106*w,z-.0002),(.0106*w,z+.0004),(.0100*w,z+.0008),(-.0100*w,z+.0008),(-.0106*w,z+.0004),(-.0106*w,z-.0002),(-.0074*w,z-.0030)],y0,y1,mat,grp,.0003); y=y0+.0022
    while y<y1-.0050: xext('tooth',[(-.0106*w,z+.0002),(.0106*w,z+.0002),(.0106*w,z+.0009),(.0082*w,z+.0032),(-.0082*w,z+.0032),(-.0106*w,z+.0009)],y,y+.0050,mat,grp,.00045); y+=pitch
def rail_x(y0,y1,x,zc,mat='alu',sd=-1):
    """侧面短导轨"""
    n0=len(G['body']); rail(y0,y1,0,mat); M=Matrix.Translation((sd*x,0,zc))@Matrix.Rotation(math.radians(90*sd),4,'Y')
    for o in G['body'][n0:]: o.data.transform(M)
GP=((-.0563,-.0470,.0138,.0195,.0215),(-.0593,-.0560,.0144,.0186,.0212),(-.0633,-.0680,.0151,.0182,.0207),(-.0690,-.0850,.0156,.0186,.0206),(-.0757,-.1050,.0158,.0189,.0207),(-.0821,-.1240,.0157,.0188,.0207),(-.0874,-.1400,.0156,.0188,.0208),(-.0901,-.1480,.0156,.0189,.0207))
def grip(mat='grip',s=1.0,dz=0,L=1.0,depth=1.0,groove=.0010,cap='poly',grp='body',top=True,base=True,n=30):
    """人机握把：掌心处鼓、前沿有浅指槽、背面有虎口弧。位置各枪一致，手型共用"""
    secs=[]
    for i in range(n+1):
        t=i/n; yy,zz,a,bf,bb=cr(GP,t); k=(zz+.05)*L-.05; g=math.sin((t-.16)*math.pi*2*3.1)*groove if .16<t<.92 else 0
        secs.append((Matrix.Translation((0,yy+(zz-k)*-.30,k+dz))@Matrix.Rotation(-math.radians(18),4,'X'),egg(a*s,(bf+g)*depth,bb*depth,36,2.5,2.9)))
    loft('grip',secs,mat,grp)
    if base:
        yy,zz,a,bf,bb=GP[-1]; k=(zz+.05)*L-.05; M=Matrix.Translation((0,yy+(zz-k)*-.30,k+dz))@Matrix.Rotation(-math.radians(18),4,'X')
        o=loft('gcap',[(Matrix.Translation((0,0,.0012)),egg((a+.0007)*s,(bf+.0007)*depth,(bb+.0007)*depth,36,2.5,2.9)),(Matrix.Translation((0,0,-.0028)),egg((a+.0007)*s,(bf+.0007)*depth,(bb+.0007)*depth,36,2.5,2.9)),(Matrix.Translation((0,0,-.0042)),egg((a-.0014)*s,(bf-.0014)*depth,(bb-.0014)*depth,36,2.5,2.9))],cap,grp); o.data.transform(M)
def guard(z0=-.050,w=.0125,mat='alu',y=0,h=1.0,t=.0030,y1=.0125):
    """扳机护圈：等厚圆角"""
    f=lambda P:[(a+y,z0+(b+.05)*h,*c) for a,b,*c in P]
    pf('guard',f([(-.0385,-.0480,.001),(-.0385,-.0600,.012),(-.0310,-.0830,.012),(y1-.0090,-.0830,.014),(y1,-.0680,.02),(y1+.0004,-.0480,.001)]),w,mat,bev=.0010,holes=(f([(-.0385+t,-.0460,.001),(-.0385+t,-.0595,.010),(-.0310+t*.8,-.0830+t,.010),(y1-.0090-t*.6,-.0830+t,.012),(y1-t,-.0680,.018),(y1-t,-.0460,.001)]),),hr=.004)
def trigger(z=0,mat='steel',w=.0070,flat=False):
    P=[(-.0205,-.046,.0005),(-.0128,-.046,.0005),(-.0118,-.054),(-.0112,-.0625,.01) if not flat else (-.0118,-.0625),(-.0075,-.0730,.001),(-.0098,-.0748,.001),(-.0146,-.0690,.008),(-.0172,-.0600,.01)]
    pf('trigger',[(p[0],p[1]+z,*p[2:]) for p in P],w,mat,'trigger',bev=.0014,r=.004,seg=3)
def pins(ps,x,r=.0021,mat='steel',lip=.0004):
    """销钉：两头略凸，中间有凹点"""
    for (yy,zz) in ps: lathe('pin',[(-x,0),(-x+.0004,r*.42),(-x-lip,r*.55),(-x-lip,r*.86),(-x+.0001,r),(x-.0001,r),(x+lip,r*.86),(x+lip,r*.55),(x-.0004,r*.42),(x,0)],mat,axis='X',at=(0,yy,zz),seg=16)
def ring(ps,x,r,mat='alu',h=.0008):
    """销孔四周的凸台"""
    for s in (-1,1):
        for (yy,zz) in ps: o=lathe('boss',[(-.001,0),(-.001,r),(h*.6,r),(h,r-.0006),(h,0)],mat,axis='X',seg=22); o.data.transform(Matrix.Translation((s*x,yy,zz))@Matrix.Rotation(0 if s>0 else math.pi,4,'Z'))
def screws(ps,x,r=.0034,mat='steel',kind='hex',sides=(-1,1),axis='X'):
    """螺丝：内六角或一字槽"""
    for sx in sides:
        for (yy,zz) in ps:
            q=.52 if kind=='hex' else 0; bm=[(-.0008,0),(-.0008,r),(.0006,r),(.0012,r*.86),(.0012,r*q),(-.0004,r*q),(-.0004,0)] if q else [(-.0008,0),(-.0008,r),(.0006,r),(.0012,r*.8),(.0012,0)]
            o=lathe('screw',bm,mat,axis='X',seg=18 if q==0 else 18)
            if not q: boolean(o,cutter(bx((.0012,0,0),(.0009,r*1.1,r*.13),('X',(yy*7919+zz*104729)%1*180))))
            T=Matrix.Translation((sx*x,yy,zz))@(Matrix.Identity(4) if sx>0 else Matrix.Rotation(math.pi,4,'Z'))
            o.data.transform(T)
            if not q: CUT[-1].data.transform(T)
def zscrews(ps,z,r=.0030,mat='steel',up=1):
    for (x,y) in ps:
        o=lathe('screw',[(-.0008,0),(-.0008,r),(.0006,r),(.0012,r*.86),(.0012,r*.52),(-.0004,r*.52),(-.0004,0)],mat,axis='Z',seg=16); o.data.transform(Matrix.Translation((x,y,z))@Matrix.Rotation(0 if up>0 else math.pi,4,'X'))
def hexsec(w,z0,z1,c=.45,b=.0): h=(z1-z0)*c/2; return [(-w*.55,z1),(w*.55,z1),(w,z1-h),(w,z0+h),(w*.55,z0),(-w*.55,z0),(-w,z0+h),(-w,z1-h)]
def fsec(P,r=.003,step=18): return fil(P,r,step)
def mlok(o,ys,x,z,l=.032,h=.0070,depth=.004,sides=(-1,1)):
    for yc in ys: pocket(o,slot(yc,z,l,h),x,depth,.003,sides)
def slots(o,ys,w,hy=.0155,hz=.0036,z=0,bottom=None):
    for yc in ys:
        pocket(o,slot(yc,z,hy*2,hz*2),w,.005)
        if bottom is not None: boolean(o,cutter(bx((0,yc,bottom),(hz,hy,.006))))
def knurl(y0,y1,r,z=0,x=0,mat='steel',n=20,grp='body',t=.0007,h=.0007):
    for k in range(n): a=2*math.pi*k/n; o=box('kn',(0,0,0),(h,(y1-y0)/2,t),mat,grp,bev=.0003,seg=1); o.data.transform(Matrix.Translation((x+math.cos(a)*r,(y0+y1)/2,z+math.sin(a)*r))@Matrix.Rotation(-a,4,'Y'))
def knurlX(x0,x1,r,y,z,mat='steel',n=16,grp='body',t=.0006):
    for k in range(n): a=2*math.pi*k/n; o=box('kn',(0,0,0),((x1-x0)/2,.0006,t),mat,grp,bev=.0002,seg=1); o.data.transform(Matrix.Translation(((x0+x1)/2,y+math.cos(a)*r,z+math.sin(a)*r))@Matrix.Rotation(a,4,'X'))
def spring(name,r,wire,y0,y1,turns,mat='steel',grp='body',x=0,z=0,n=10):
    N=int(turns*n); secs=[]
    for i in range(N+1):
        a=2*math.pi*i/n; p=Vector((x+r*math.cos(a),y0+(y1-y0)*i/N,z+r*math.sin(a))); t=Vector((-math.sin(a)*r,(y1-y0)/N*n/(2*math.pi),math.cos(a)*r)).normalized(); q=t.to_track_quat('Z','Y'); secs.append((Matrix.Translation(p)@q.to_matrix().to_4x4(),[(wire*math.cos(k*math.pi/3),wire*math.sin(k*math.pi/3)) for k in range(6)]))
    return loft(name,secs,mat,grp)
def pipe(name,pts,r,mat,grp='body',seg=12,sm=10):
    """沿三维折线走的圆管（圆滑过弯）"""
    n=(len(pts)-1)*sm; C=[Vector(cr(pts,i/n)) for i in range(n+1)]; secs=[]; up=Vector((1,0,0))
    for i,c in enumerate(C):
        t=(C[min(i+1,n)]-C[max(i-1,0)]).normalized(); u=(up-t*up.dot(t)).normalized(); v=t.cross(u); secs.append((Matrix(((u.x,v.x,t.x,c.x),(u.y,v.y,t.y,c.y),(u.z,v.z,t.z,c.z),(0,0,0,1))),[(r*math.cos(2*math.pi*k/seg),r*math.sin(2*math.pi*k/seg)) for k in range(seg)]))
    return loft(name,secs,mat,grp)

# ---------- 枪口装置 ----------
def birdcage(y0,y1,r=.0110,mat='park',n=5,z=0,x=0):
    o=lathe('fh',[(y0,0),(y0,r*.94),(y0+.0010,r),(y0+.0075,r),(y0+.0085,r*.93),(y0+.0110,r*.93),(y0+.0120,r),(y1-.0022,r),(y1,r-.0018),(y1,.0062),(y0+.012,.0062),(y0+.012,0)],mat,seg=32,at=(x,0,z))
    for i in range(n): a=math.pi/2+(i-(n-1)/2)*2*math.pi/(n+1); boolean(o,cutter(move_me(bx((0,(y0+.0165+y1-.0050)/2,0),(.0055,(y1-y0-.0215)/2,.0016)),Matrix.Translation((x+math.cos(a)*r,0,z+math.sin(a)*r))@Matrix.Rotation(-a,4,'Y'))))
    for s in (-1,1): boolean(o,cutter(bx((x+s*(r+.0012),y0+.0042,z),(.0020,.0028,.02))))
    return o
def move_me(me,M): me.transform(M); return me
def brake(y0,y1,r=.0125,mat='park',n=3,z=0,bore=.0056,flat=.86,ports=.55):
    """侧开口制退器：两侧平面，斜开口，顶上小孔"""
    sec=[(math.cos(t)*r*(flat if abs(math.cos(t))>.80 else 1)/(abs(math.cos(t)) if False else 1),math.sin(t)*r) for t in [2*math.pi*i/36 for i in range(36)]]; sec=[(max(-r*flat,min(r*flat,a)),b) for a,b in sec]
    o=xext('brk',[(a,b+z) for a,b in sec],y0+.010,y1,mat,bev=.0009); lathe('bnut',[(y0,0),(y0,r*.86),(y0+.001,r*.92),(y0+.0092,r*.92),(y0+.0092,0)],mat,seg=30,at=(0,0,z)); tube_cut(o,bore,y0+.012,y1+.01,0,z)
    L=(y1-y0-.016)/n
    for i in range(n):
        yc=y0+.014+L*(i+.5); m=bx((0,0,0),(.04,L*.30,r*ports),None); boolean(o,cutter(move_me(m,Matrix.Translation((0,yc,z))@Matrix.Shear('XY',4,(0,0)))))
        for sx in (-1,1): boolean(o,cutter(move_me(cyl_me(.0011,0,.02,seg=10),Matrix.Translation((sx*.0036,yc,z+r*.5))@Matrix.Rotation(math.pi/2,4,'X'))))
    return o
def suppressor(y0,y1,r=.0205,mat='alu',z=0,rings=(),flute=0,cap='steel',bore=.0056):
    P=[(y0,0),(y0,r*.70),(y0+.0015,r*.76),(y0+.010,r*.76),(y0+.0125,r-.0010),(y0+.0145,r)]
    for y in sorted([*rings,y1-.0092]): P+=[(y,r),(y+.0006,r-.0008),(y+.0016,r-.0008),(y+.0022,r)]
    o=lathe('supp',[*P,(y1-.0028,r),(y1-.0004,r-.0024),(y1,r-.0036),(y1,r*.42),(y1-.0024,bore),(y1-.03,bore),(y1-.03,0)],mat,seg=48,at=(0,0,z))
    if flute:
        for i in range(flute): a=2*math.pi*i/flute; boolean(o,cutter(cyl_me(.0026,y0+.034,y1-.022,math.cos(a)*(r+.0013),z+math.sin(a)*(r+.0013),12)))
    knurl(y0+.0016,y0+.0094,r*.765,z,mat=mat,n=30,t=.0008,h=.0006)
    for k in range(4): a=math.pi/4+k*math.pi/2; lathe('sh',[(y1-.0004,0),(y1-.0004,.0016),(y1+.0002,.0016),(y1+.0002,0)],'dark',seg=10,at=(math.cos(a)*r*.68,0,z+math.sin(a)*r*.68))
    return o

# ---------- 瞄具 ----------
def lens(y,sec,name='glass',t=.0007,grp='glass'): return xext(name,sec,y,y+t,'glass',grp,bev=0)
def circ(r,n=32,x=0,z=0): return [(x+r*math.cos(2*math.pi*i/n),z+r*math.sin(2*math.pi*i/n)) for i in range(n)]
def qd_mount(y,z,l=.038,mat='alu',h=.010,w=.0150):
    """瞄具底座：卡住导轨两侧，带快拆扳把和横栓"""
    xext('mt',[(-.0128,z-.0040),(-.0106,z-.0040),(-.0106,z+.0032),(.0106,z+.0032),(.0106,z-.0040),(.0135,z-.0040),(.0146,z-.0020),(.0146,z+.0040),(w*.86,z+h),(-w*.86,z+h),(-.0136,z+.0040),(-.0136,z-.0020)],y-l/2,y+l/2,mat,bev=.0008)
    for d in (-1,1): xrod('mb',.0029,.0140,.0172,y+d*l*.28,z-.0002,'steel',seg=6,ch=.0004); xrod('mb2',.0022,-.0146,-.0134,y+d*l*.28,z-.0002,'steel',seg=14)
def holo(y=.004,z=.0382,mat='alu'):
    """全息瞄具：宽窗、护罩、电池仓；返回光轴高度"""
    C=z+.0338; qd_mount(y-.004,z-.0032,.052,mat,.0115,.0170)
    b=xext('ho_b',fsec([(-.0170,z+.0068),(.0170,z+.0068),(.0185,z+.0095),(.0185,z+.0150),(.0172,z+.0172),(-.0172,z+.0172),(-.0185,z+.0150),(-.0185,z+.0095)],.0015),y-.040,y+.026,mat,bev=.0010)
    out=fsec([(-.0218,z+.0140),(.0218,z+.0140),(.0218,z+.0440,.004),(.0185,z+.0535,.007),(-.0185,z+.0535,.007),(-.0218,z+.0440,.004)],.002); win=fsec([(-.0176,z+.0176),(.0176,z+.0176),(.0176,z+.0435,.004),(.0156,z+.0496,.006),(-.0156,z+.0496,.006),(-.0176,z+.0435,.004)],.0022)
    h=xext('ho_h',out,y-.010,y+.026,mat,bev=.0011); sec_cut(h,win,y-.05,y+.05)
    pocket(h,[(y-.004,z+.022),(y+.020,z+.022),(y+.020,z+.040),(y+.004,z+.040)],.0218,.0009,.002)
    screws([(y-.0060,z+.0190),(y+.0210,z+.0190),(y+.0210,z+.0440)],.0214,.0021)
    lathe('ho_bat',[(-.0206,0),(-.0206,.0056),(-.0195,.0066),(.0195,.0066),(.0206,.0056),(.0206,0)],mat,axis='X',at=(0,y+.0225,z+.0095),seg=24); knurlX(.0150,.0196,.0067,y+.0225,z+.0095,mat,18)
    for sx in (-1,1): box('ho_k',(sx*.0082,y-.0402,z+.0122),(.0056,.0010,.0026),'rubber',bev=.0008)
    box('ho_w',(0,y-.0100,z+.0172),(.0150,.0010,.0008),'dark',bev=0); lens(y+.0205,win); return C
def micro(y=.004,z=.0382,mat='alu',rise=.0335,r=.0165):
    """小红点：圆筒、调节帽、升高座；返回光轴高度"""
    C=z+rise; qd_mount(y,z-.0032,.036,mat,.0110,.0140); xext('mi_n',[(-.0095,z+.0060),(.0095,z+.0060),(.0074,C-r*.80),(-.0074,C-r*.80)],y-.0165,y+.0165,mat,bev=.0012)
    o=lathe('mi_t',[(y-.0330,r-.0034),(y-.0330,r-.0004),(y-.0320,r+.0006),(y-.0270,r+.0006),(y-.0258,r-.0004),(y+.0256,r-.0004),(y+.0268,r+.0008),(y+.0330,r+.0008),(y+.0340,r-.0002),(y+.0340,r-.0034),(y-.0330,r-.0034)],mat,seg=44,at=(0,0,C)); lathe('mi_i',[(y-.0322,r-.0037),(y+.0332,r-.0037),(y+.0332,r-.0032),(y-.0322,r-.0032),(y-.0322,r-.0037)],'dark',seg=44,at=(0,0,C))
    zrod('mi_c',.0068,C+r-.0030,C+r+.0052,0,y,mat,seg=22); xrod('mi_c2',.0068,r-.0030,r+.0052,y,C,mat,seg=22); xrod('mi_c3',.0092,-r-.0072,-r+.0030,y,C,mat,seg=28)
    knurlX(-r-.0064,-r-.0016,.0092,y,C,mat,22); box('cs',(0,y,C+r+.0050),(.0048,.0008,.0006),'dark',bev=0); box('cs',(r+.0050,y,C),(.0006,.0048,.0008),'dark',bev=0); lens(y+.0290,circ(r-.0036,36,0,C)); return C
def prism_sight(y=-.004,z=.0382,mat='alu',rise=.0372):
    """低倍棱镜瞄具：短粗镜身，前大后小；返回光轴高度"""
    C=z+rise; qd_mount(y+.006,z-.0032,.058,mat,.0110,.0150)
    bd=pf('pr_b',[(y-.034,z+.0070),(y+.044,z+.0070),(y+.050,z+.0130),(y+.052,C-.004),(y+.036,C+.0150,.006),(y-.014,C+.0150,.006),(y-.030,C+.0060),(y-.036,C-.010)],.0300,mat,bev=.0030,r=.004,seg=3); tube_cut(bd,.0138,y-.08,y+.09,0,C,36)
    pocket(bd,[(y-.022,z+.0125),(y+.034,z+.0125),(y+.038,C-.012),(y-.022,C-.012)],.0150,.0010,.002)
    lathe('pr_f',[(y+.040,.0140),(y+.040,.0172),(y+.046,.0186),(y+.066,.0186),(y+.0672,.0176),(y+.0672,.0150),(y+.040,.0140)],mat,seg=44,at=(0,0,C)); lathe('pr_r',[(y-.056,.0140),(y-.056,.0160),(y-.0546,.0174),(y-.0400,.0174),(y-.0385,.0162),(y-.028,.0162),(y-.028,.0140),(y-.056,.0140)],'rubber',seg=44,at=(0,0,C)); lathe('pr_i',[(y-.0550,.0136),(y+.0660,.0146),(y+.0660,.0152),(y-.0550,.0142),(y-.0550,.0136)],'dark',seg=44,at=(0,0,C))
    zrod('pr_t',.0082,C+.0140,C+.0212,0,y+.012,mat,seg=24); xrod('pr_t2',.0082,.0140,.0208,y+.012,C,mat,seg=24); knurlX(.0166,.0202,.0082,y+.012,C,mat,20); xrod('pr_t3',.0104,-.0222,-.0140,y+.012,C,mat,seg=26); knurlX(-.0216,-.0160,.0104,y+.012,C,mat,24)
    for k in range(3): box('pr_k',(0,y-.004+.010*k+.012 if False else y-.010+.005*k,C+.0152),(.0068,.0012,.0008),mat,bev=.0004)
    lens(y+.058,circ(.0144,36,0,C)); return C
def tube_scope(y0,y1,z,r=.0150,ro=.0230,re=.0205,mount=(),base=.0382,mat='alu',cap=False):
    """望远瞄准镜：物镜在前，目镜在后；镜片为暗色镀膜"""
    P=[(y0,re-.0040),(y0,re-.0006),(y0+.0012,re+.0008),(y0+.0065,re+.0008),(y0+.0078,re-.0004),(y0+.0300,re),(y0+.0320,re+.0008),(y0+.0440,re+.0008),(y0+.0455,re-.0004),(y0+.0560,r+.0014),(y0+.0600,r),(y1-.090,r),(y1-.064,ro-.0014),(y1-.056,ro-.0004),(y1-.0060,ro),(y1-.0048,ro+.0008),(y1-.0010,ro+.0008),(y1,ro-.0002),(y1,ro-.0034)]
    lathe('sc',[*P,(y1-.013,ro-.0038),(y1-.014,0)],mat,seg=52,at=(0,0,z)); lathe('sc_r',[(y0+.0040,0),(y0+.0050,re-.0060),(y0+.0036,re-.0042),(y0,re-.0040)],'glasslens',seg=44,at=(0,0,z)); lathe('sc_l',[(y1-.0125,0),(y1-.0110,ro*.5),(y1-.0090,ro-.0036)],'glasslens',seg=44,at=(0,0,z))
    knurl(y0+.0325,y0+.0435,re+.0011,z,mat=mat,n=40,t=.0007,h=.0006); knurl(y0+.0016,y0+.0062,re+.0010,z,mat='rubber',n=52,t=.0006,h=.0005)
    m=(y0+y1)/2-.010; k=lathe('hub',[(m-.0200,r-.001),(m-.0170,r+.0022),(m+.0170,r+.0022),(m+.0200,r-.001)],mat,seg=40,at=(0,0,z))
    lathe('tur',[(0,0),(r,.0104),(r+.0040,.0104),(r+.0048,.0116),(r+.0145,.0116),(r+.0162,.0100),(r+.0162,.0040),(r+.0156,.0036),(r+.0156,0)],mat,axis='Z',at=(0,m,z),seg=32); lathe('tur',[(0,0),(r,.0096),(r+.0040,.0096),(r+.0048,.0108),(r+.0125,.0108),(r+.0140,.0092),(r+.0140,0)],mat,axis='X',at=(0,m,z),seg=32); q=lathe('tur',[(0,0),(r+.0080,.0108),(r+.0095,.0100),(r+.0095,0)],mat,axis='X',seg=32); q.data.transform(Matrix.Translation((0,m,z))@Matrix.Rotation(math.pi,4,'Z'))
    for i in range(24): a=2*math.pi*i/24; o=box('kn',(0,0,0),(.0006,.0007,.0040),mat,bev=.0002,seg=1); o.data.transform(Matrix.Translation((math.cos(a)*.0117,m+math.sin(a)*.0117,z+r+.0098))@Matrix.Rotation(a,4,'Z'))
    knurlX(r+.0056,r+.0118,.0109,m,z,mat,22)
    for q in mount:
        lathe('rg',[(q-.0090,r-.001),(q-.0090,r+.0040),(q-.0082,r+.0046),(q+.0082,r+.0046),(q+.0090,r+.0040),(q+.0090,r-.001)],mat,seg=44,at=(0,0,z)); pf('rm',[(q-.0090,base-.001),(q+.0090,base-.001),(q+.0080,z-r*.7),(q-.0080,z-r*.7)],.0185,mat,bev=.0014); xext('rm2',[(-.0136,base-.0070),(-.0106,base-.0070),(-.0106,base-.0002),(.0106,base-.0002),(.0106,base-.0070),(.0140,base-.0070),(.0148,base-.0050),(.0136,base+.0050),(-.0136,base+.0050)],q-.0100,q+.0100,mat,bev=.0007)
        for sx in (-1,1): box('rs',(sx*(r+.0044),q,z),(.0030,.0088,.0034),mat,bev=.0008)
        zscrews([(sx*(r+.0044),q+d*.0046) for sx in (-1,1) for d in (-1,1)],z+.0032,.0019); xrod('rn',.0042,.0140,.0180,q,base-.0035,'steel',seg=6)
def irons(yr,yf,z,h,mat='steel',grp='body',dot='accent',w=.0112):
    """手枪机瞄：U 形照门、斜坡准星；瞄准线高出安装面 h"""
    r=pf('rs',[(yr-.0045,z-.0014),(yr+.0060,z-.0014),(yr+.0050,z+h*.45),(yr-.0010,z+h),(yr-.0045,z+h)],w*2,mat,grp,bev=.0006,r=.001); boolean(r,cutter(bx((0,yr,z+h),(.0019,.02,.0034))))
    pf('fs',[(yf-.0060,z-.0012),(yf+.0050,z-.0012),(yf+.0044,z+.001),(yf-.0030,z+h),(yf-.0055,z+h)],.0036,mat,grp,bev=.0004,r=.0006)
    for sx in (-1,1): lathe('rd',[(0,0),(0,.0011),(.0004,.0011),(.0004,0)],dot,grp,12,at=(sx*.0058,yr-.0048,z+h-.0024))
    lathe('fd',[(0,0),(0,.0011),(.0004,.0011),(.0004,0)],dot,grp,12,at=(0,yf-.0058,z+h-.0020))
def flipup(y,z,front=False,mat='alu'):
    """折倒的备用机瞄"""
    s=-1 if front else 1; qd_mount(y,z-.0032,.019,mat,.0066,.0132)
    pf('bu',[(y-s*.004,z+.0030),(y+s*.034,z+.0030),(y+s*.036,z+.0050),(y+s*.034,z+.0078),(y-s*.004,z+.0092)],.0150,mat,bev=.0010,r=.002); xrod('bup',.0024,-.0092,.0092,y,z+.0062,'steel')

# ---------- 供弹具 ----------
def mag_at(y,z,L,bow,ang): return lambda k:Matrix.Translation((0,y+bow*k*k,z-L*k))@Matrix.Rotation(math.radians(ang*k),4,'X')
def rounds(y,z,hy,mat='brass',tip='copper',r=.0047,l=.034,n=2,hx=.0052,ln=.052):
    for i in range(n): lathe('round',[(0,0),(0,r*.96),(.0012,r*.80),(.0024,r),(l*.88,r*.96),(l,r*.72),(l+.003,r*.72)],mat,'mag',18,at=((-1)**i*hx*.55,y-hy*.80,z+.0052-i*.0062)); lathe('tip',[(l+.003,r*.68),(l+.010,r*.52),(ln-.002,r*.16),(ln,0)],tip,'mag',18,at=((-1)**i*hx*.55,y-hy*.80,z+.0052-i*.0062))
def pmag(y,z,L,bow,ang,hx,hy,mat='poly',n=18,win=True,base='poly',cal=(.0047,.034,.052),ribs=True,floor=1.0):
    """聚合物弯匣：前后脊、方格防滑、透窗、带爪底盖"""
    at=mag_at(y,z,L,bow,ang); loft('mag',[(at(i/(n-1)),rr(0,0,hx-.0009,hy-.0006,.0030,4)) for i in range(n)],mat,'mag')
    lo=lambda k0,k1,u0,u1,x,t,m=mat,r=.0008,nn=8:[loft('mp',[(at(k0+(k1-k0)*i/nn),[(sx*(x-t),u0),(sx*x,u0+t*.5),(sx*x,u1-t*.5),(sx*(x-t),u1)] if sx>0 else [(sx*(x-t),u1),(sx*x,u1-t*.5),(sx*x,u0+t*.5),(sx*(x-t),u0)]) for i in range(nn+1)],m,'mag',bev=.0003) for sx in (-1,1)]
    lo(.0,.96,hy*.62,hy*.98,hx,.0016); lo(.0,.96,-hy*.98,-hy*.66,hx,.0016)
    if ribs:
        for k in range(int(L*62)):
            k0=.34+k*.0135/L
            if k0>.90: break
            for u0,u1 in ((-hy*.60,-hy*.08),(hy*.02,hy*.56)): lo(k0,k0+.0080/L,u0,u1,hx+.0002,.0014,nn=1)
    if win:
        for sx in (-1,1):
            loft('mw',[(at(.12+.7*i/8),[(sx*(hx-.0014),-hy*.06),(sx*(hx-.0003),-hy*.05),(sx*(hx-.0003),hy*.0),(sx*(hx-.0014),hy*.01)][::sx]) for i in range(9)],'dark','mag')
    o=pf('mb',[(-hy-.0030,.0040),(hy+.0010,.0046),(hy+.0048,.0010),(hy+.0052,-.0050),(-hy-.0036,-.0058),(-hy-.0046,-.0030)],(hx+.0030)*2,base,'mag',bev=.0018,r=.0016,seg=3); o.data.transform(at(1)); 
    o=box('mb2',(0,0,-.0058),(hx*.55,hy*.70,.0008),base,'mag',bev=.0004); o.data.transform(at(1))
    rounds(y,z,hy,r=cal[0],l=cal[1],ln=cal[2],hx=hx)
def smag(y,z,L,bow,ang,hx,hy,mat='blued',n=18,flutes=3,base=None,cal=(.0052,.034,.050),holes=0,ribw=.0028):
    """冲压钢弯匣：竖向压筋、卷边、底板"""
    at=mag_at(y,z,L,bow,ang); loft('mag',[(at(i/(n-1)),rr(0,0,hx-.0010,hy,.0026,4)) for i in range(n)],mat,'mag')
    for sx in (-1,1):
        for f in range(flutes):
            u=(-.46+.92*f/max(1,flutes-1))*hy if flutes>1 else 0
            loft('mf',[(at(.20+.72*i/10),[(sx*(hx-.0018),u-ribw),(sx*(hx+.0004),u-ribw*.45),(sx*(hx+.0004),u+ribw*.45),(sx*(hx-.0018),u+ribw)][::sx]) for i in range(11)],mat,'mag',bev=.0004)
    loft('ms',[(at(i/10),[(-.0022,-hy-.0012),(.0022,-hy-.0012),(.0022,-hy+.001),(-.0022,-hy+.001)]) for i in range(11)],mat,'mag',bev=.0005)
    for h in range(holes):
        for sx in (-1,1): o=lathe('mh',[(-.0003,0),(-.0003,.0022),(.0002,.0022),(.0002,0)],'dark','mag',12,'X',(sx*(hx-.0008),0,0)); o.data.transform(at(.25+h*.62/max(1,holes)))
    o=pf('mb',[(-hy-.0024,.0022),(hy+.0024,.0022),(hy+.0030,-.0030),(-hy-.0030,-.0030)],(hx+.0016)*2,base or mat,'mag',bev=.0010,r=.0012); o.data.transform(at(1)); rounds(y,z,hy,r=cal[0],l=cal[1],ln=cal[2],hx=hx)
def bipod(y,z,L,mat='alu',foot='rubber'):
    """收起的两脚架"""
    pf('bp',[(y-.012,z-.010),(y+.012,z-.010),(y+.014,z+.002),(y-.014,z+.002)],.0300,mat,bev=.0016); xrod('bpx',.0040,-.0185,.0185,y,z-.0050,'steel')
    for sx in (-1,1):
        rrod('bl',.0054,y-.006,y+L*.62,mat,x=sx*.0150,z=z-.0090,seg=20); rrod('bl2',.0040,y+L*.60,y+L,'steel',x=sx*.0150,z=z-.0090,seg=16); lathe('blk',[(y+L*.58,.0054),(y+L*.58,.0066),(y+L*.64,.0066),(y+L*.64,.0040)],mat,seg=20,at=(sx*.0150,0,z-.0090)); lathe('bf',[(y+L-.004,0),(y+L-.004,.0062),(y+L+.004,.0074),(y+L+.012,.0068),(y+L+.014,.0040),(y+L+.014,0)],foot,seg=20,at=(sx*.0150,0,z-.0090))
        for k in range(4): lathe('bn',[(y+L*.70+k*.012,.0040),(y+L*.70+k*.012,.0046),(y+L*.70+.003+k*.012,.0046),(y+L*.70+.003+k*.012,.0040)],'steel',seg=16,at=(sx*.0150,0,z-.0090))
def qd(y,z,x,mat='steel',sides=(-1,1)):
    for s in sides: o=lathe('qd',[(-.002,0),(-.002,.0066),(.0006,.0066),(.0010,.0056),(-.0012,.0050),(-.0012,0)],mat,axis='X',seg=24); o.data.transform(Matrix.Translation((s*x,y,z))@Matrix.Rotation(0 if s>0 else math.pi,4,'Z'))
def loop(y,z,mat='steel',r=.0085,w=.0016,rot=0):
    """背带环"""
    pipe('sl',[(-r,y,z),(-r,y,z-r*.6),(-r*.6,y,z-r*1.2),(r*.6,y,z-r*1.2),(r,y,z-r*.6),(r,y,z)],w,mat,seg=8,sm=4)
def wood_grip(mat='walnut',cap='steel',check=True):
    """木握把：下粗上细，侧面滚花，底部圆头"""
    grip(mat,1.04,groove=0,cap=mat,base=False); yy,zz,a,bf,bb=GP[-1]; M=Matrix.Translation((0,yy,zz))@Matrix.Rotation(-math.radians(18),4,'X')
    o=loft('gend',[(Matrix.Translation((0,0,-.0004-d)),egg(a*1.04*k,bf*k,bb*k,36,2.5,2.9)) for d,k in ((0,1),(.0020,.97),(.0036,.88),(.0045,.70))],mat); o.data.transform(M); 
    if cap: o=lathe('gsc',[(-.0010,0),(-.0010,.0036),(.0006,.0036),(.0012,.0030),(.0012,0)],cap,axis='Z',seg=18); o.data.transform(M@Matrix.Translation((0,0,-.0052))@Matrix.Rotation(math.pi,4,'X'))
def pgrip(a=.0142,bf=.0235,bb=.0245,z0=-.0400,z1=-.1420,mat='poly',panel='grip',s=.30,ang=17,swell=.0012,px=.0010,pan=(.16,.92),bev=0,hole=(.0108,.0190),cy=-.0635):
    """手枪握把：和套筒座一体，两侧贴防滑片，中间是弹匣井；cy 是 z=-.05 处的中心"""
    at=lambda t,dz=0:(lambda z:Matrix.Translation((0,cy+(z+.05)*s+.0,z))@Matrix.Rotation(-math.radians(ang),4,'X'))(z0+(z1-z0)*t+dz)
    sh=lambda t:(a*(.90+.10*min(1,t/.22)**.7)+swell*math.sin(math.pi*min(1,t*1.1)),bf-.0016*math.sin(math.pi*t),bb+.0010*math.sin(math.pi*t*.9)); N_=16
    o=loft('pg',[(at(i/N_),egg(*sh(i/N_),36,3.0,3.0)) for i in range(N_+1)],mat); c=cutter(bpy.data.meshes.new('e')) if 0 else None
    if panel:
        for sx in (-1,1):
            S_=[]
            for i in range(N_+1):
                t=pan[0]+(pan[1]-pan[0])*i/N_; A,F,B_=sh(t); e=min(1,min(i,N_-i)/1.2+.25); arc=[(A*abs(math.cos(q))**(2/3)*1,(F if q>=0 else B_)*math.copysign(abs(math.sin(q))**(2/3),q)) for q in [math.radians(-62+124*k/14) for k in range(15)]]
                S_.append((at(t),[(sx*(u+px*e*(1 if 0<k<14 else 0)),v) for k,(u,v) in enumerate(arc)]+[(sx*(A*.45),F*.75),(sx*(A*.45),-B_*.75)]))
            loft('pan',S_,panel,bev=.0003)
    return at,sh
# ---------- 标记：刻字、漆字 ----------
MK=[]
def mark(sd,y,z,text,h=.0032,kind='eng',col=(.75,.74,.70)): MK.append((sd,y,z,text,h,kind,col))
def line(sd,pts,w=.0005,kind='eng',col=(.75,.74,.70)): MK.append((sd,pts,None,None,w,kind,col))
