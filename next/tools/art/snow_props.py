"""雪山的机械和陈设：雷达罩、直升机、雪地车、卡车、摩托雪橇、缆车、锅炉、木箱、沙袋、灯和标牌。"""
from mapkit import *
import numpy as np, snow_plan as P
from scipy.interpolate import PchipInterpolator
RATIO.update({'old_military_compressor':.2,'metal_toolbox':.12,'plastic_jerrycan':.12,'korean_fire_extinguisher_01':.08,'portable_welding_cart':.3,'tool_cart':.3,'vintage_radio_transceiver':.25,'utility_box_02':.4,'security_camera_01':.25,'ladder_sectioned_01':.35,'barrel_stove':.4,'medical_box':.3,'metal_office_desk':.6,'metal_tool_chest':.4,'hand_truck':.12,'old_tyre':.25})
RS=np.random.RandomState(31); G={}; LAMPS=[]
def setup(g):
    G.update(g); m=G['pmat']; f=flat
    G.update(ORG=m('paint_orange','green_metal_rust','paint_orange'),RDP=m('paint_red','green_metal_rust','paint_red'),OLV=m('paint_olive','green_metal_rust','paint_olive'),WHP=m('paint_white','green_metal_rust','paint_white'),GRN=m('paint_grey','green_metal_rust','paint_grey'),
     CAN=m('canvas_olive','rough_linen','canvas'),BAG=m('sandbag','hessian_230','bag'),PLC=m('crate_plank','brown_planks_03','plank_crate'),RUBR=f('rubber_track',(.022,.022,.024),.85),VGL=f('veh_glass',(.02,.028,.032),.06),CHR=f('metal_bright',(.55,.56,.57),.3,.9),IRN=f('metal_dark',(.10,.105,.11),.45,.7),RUST=pbr('metal_rust','rusty_metal_sheet',(.8,.75,.7)),TUBE=f('lamp_tube',(.85,.93,1.),.4,0,9),WARM=f('lamp_warm',(1.,.60,.27),.4,0,9),REDL=f('lamp_red',(1.,.06,.03),.4,0,9),FIRE=f('lamp_fire',(1.,.32,.06),.4,0,8),FAB=f('fabric_red',(.42,.05,.03),.85))
class K:
    """局部坐标里的拼装：x 朝前"""
    def __init__(s,x,y,z,r=0,dens=.55): s.M=T(x,y,z,r); s.d=dens
    def b(s,x,y,z,hx,hy,hz,mat,bev=.012,rx=0,ry=0,rz=0,uv=1.6,seg=1,name='pr'):
        o=cube(name,0,0,0,hx,hy,hz,mat,s.d,uv,bev=min(bev,.45*min(hx,hy,hz)) if bev else 0,seg=seg); o.matrix_world=s.M@Matrix.Translation((x,y,z))@Euler((math.radians(rx),math.radians(ry),math.radians(rz))).to_matrix().to_4x4(); return o
    def p(s,pts,r,mat,seg=10,cap=True,name='pr'):
        """沿折线的圆管，转角连续"""
        pts=[Vector(p) for p in pts]; V=[];F_=[]; up=Vector((.13,.27,.95)); prev=None
        for i,p in enumerate(pts):
            t=((pts[min(i+1,len(pts)-1)]-p).normalized()+(p-pts[max(i-1,0)]).normalized()).normalized() if 0<i<len(pts)-1 else (pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized()
            a=(prev-t*prev.dot(t)).normalized() if prev is not None else t.cross(up).normalized(); prev=a; b=t.cross(a); rr=r[i] if isinstance(r,(list,tuple)) else r
            V+=[p+a*math.cos(k*2*math.pi/seg)*rr+b*math.sin(k*2*math.pi/seg)*rr for k in range(seg)]
        n=len(pts); F_=[(j*seg+k,j*seg+(k+1)%seg,(j+1)*seg+(k+1)%seg,(j+1)*seg+k) for j in range(n-1) for k in range(seg)]
        return s.mesh(V,F_,mat,name,caps=(range(seg),range((n-1)*seg,n*seg)) if cap else ())
    def mesh(s,V,F_,mat,name='pr',caps=(),smooth=True,uv=1.4,mats=None):
        bm=bmesh.new(); B=[bm.verts.new(v) for v in V]; mi=[]
        for f in F_:
            try: q=bm.faces.new([B[i] for i in f]); q.smooth=smooth
            except ValueError: pass
        for c in caps:
            C=[bm.verts.new(V[i]) for i in c]; bm.faces.new(C)
        bm.normal_update(); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); boxuv(bm,uv); me=bpy.data.meshes.new(name)
        ms=mats[0] if mats else [mat]
        if mats:
            for f in bm.faces: f.material_index=mats[1](f.calc_center_median(),f.normal)
        bm.to_mesh(me); bm.free(); [me.materials.append(m) for m in ms]; o=bpy.data.objects.new(name,me); S.collection.objects.link(o); o.matrix_world=s.M; o['dens']=s.d; INST.append(o); return o
    def loft(s,xs,hy,z0,z1,mat,n=26,N=28,pw=2.6,axis='x',mats=None,cy=0,pinch=None):
        """沿 x 放样：半宽 hy、底 z0、顶 z1 都是控制点，截面是超椭圆"""
        u=np.linspace(xs[0],xs[-1],n); f=[PchipInterpolator(xs,v)(u) for v in (hy,z0,z1)]; V=[]
        for x,h,a,b in zip(u,*f):
            for k in range(N):
                t=2*math.pi*k/N; c,q=math.cos(t),math.sin(t); y=h*math.copysign(abs(c)**(2/pw),c); z=(a+b)/2+(b-a)/2*math.copysign(abs(q)**(2/pw),q)
                if pinch: y*=1-pinch*max(0,(z-(a+b)/2)/((b-a)/2+1e-6))
                V.append((x,y+cy,z))
        F_=[(j*N+k,j*N+(k+1)%N,(j+1)*N+(k+1)%N,(j+1)*N+k) for j in range(n-1) for k in range(N)]; return s.mesh(V,F_,mat,caps=(range(N),range((n-1)*N,n*N)),mats=mats)
    def wheel(s,x,y,z,r,w,hub=None):
        t=[(r*.62,-w/2),(r*.93,-w/2),(r,-w*.36),(r,w*.36),(r*.93,w/2),(r*.62,w/2)]; N=22; V=[(x+q*math.cos(2*math.pi*k/N),y+h,z+q*math.sin(2*math.pi*k/N)) for q,h in t for k in range(N)]; s.mesh(V,[(j*N+k,j*N+(k+1)%N,(j+1)*N+(k+1)%N,(j+1)*N+k) for j in range(5) for k in range(N)],G['RUBR'])
        for k in range(N): a=2*math.pi*(k+.5)/N; s.b(x+r*.995*math.cos(a),y,z+r*.995*math.sin(a),.018,w*.42,.035,G['RUBR'],0,ry=-math.degrees(a))
        s.p([(x,y-w*.36,z),(x,y+w*.36,z)],r*.62,hub or G['OLV'],16); s.p([(x,y-w*.44,z),(x,y+w*.44,z)],r*.22,G['IRN'],10)
    def cap(s,x0,y0,x1,y1,z,h=.16,**k): # 顶上的积雪
        o=G['cushion'](x0,y0,x1,y1,z,h,cell=.22,over=.02,**k); o.matrix_world=s.M; return o
    def text(s,mat,x,y,z,w,h,rz=0,rx=0): decal('decal',mat,s.M@Matrix.Translation((x,y,z))@Euler((math.radians(rx),0,math.radians(rz))).to_matrix().to_4x4(),w,h)
DEC={}
def dec(n):
    if n in DEC: return DEC[n]
    m=bpy.data.materials.new('decal_'+n); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; i=m.node_tree.nodes.new('ShaderNodeTexImage'); i.image=tex(f'{OUT}/tex_decal_{n}.png'); m.node_tree.links.new(i.outputs[0],b.inputs['Base Color']); m.node_tree.links.new(i.outputs[1],b.inputs['Alpha']); b.inputs['Roughness'].default_value=.75; m.blend_method='BLEND'; DEC[n]=m; return m
def lamp(x,y,z,e,c=(1,.62,.32)): LAMPS.append((x,y,z,e,c))

def radar(x,y,z,WHT):
    # 玻璃钢雷达罩：三角板拼的球，板缝凸起
    dome=flat('radome',(.72,.73,.73),.5); bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=3,radius=3.25); [bm.verts.remove(v) for v in list(bm.verts) if v.co.z<-1.35]; boxuv(bm,2)
    me=bpy.data.meshes.new('radome'); ed=[(e.verts[0].co.copy(),e.verts[1].co.copy()) for e in bm.edges]; bm.to_mesh(me); bm.free(); me.materials.append(dome); o=bpy.data.objects.new('radome',me); S.collection.objects.link(o); o.location=(x,y,z+1.7); o['dens']=.5; INST.append(o)
    c=Vector((x,y,z+1.7))
    for a,b in ed: pipe5(c+a*1.002,c+b*1.002,.022,dome)
    lathe('radome_b',x,y,z,[(3.15,0),(3.15,.42),(2.98,.46)],STEEL,32,.5)
def pipe5(a,b,r,mat):
    d=b-a; bm=bmesh.new(); bmesh.ops.create_cone(bm,segments=4,radius1=r,radius2=r,depth=d.length,cap_ends=False); boxuv(bm,1); me=bpy.data.meshes.new('pipe'); bm.to_mesh(me); bm.free(); me.materials.append(mat); o=bpy.data.objects.new('pipe',me); S.collection.objects.link(o); o.matrix_world=Matrix.Translation((a+b)/2)@d.to_track_quat('Z','Y').to_matrix().to_4x4(); o['dens']=.2; INST.append(o)

# ---------- 直升机 ----------
def heli(x,y,z,r):
    k=K(x,y,z,r); R_,W_,g=G['RDP'],G['WHP'],G['VGL']
    def pick(c,n):
        X,Y,Z=c
        if X>1.62 and Z>1.28+.10*(X-1.6) and Z<2.62 and not (abs(Y)<.05): return 1          # 风挡
        if -.95<X<1.45 and abs(n.y)>.55 and 1.55<Z<2.28 and not (.18<X<.36): return 1       # 侧窗
        return 2 if Z<1.12 else 0
    k.loft([-3.1,-2.5,-1.7,-.6,.8,1.9,2.8,3.4,3.68],[.20,.50,.92,1.06,1.06,1.0,.80,.50,.16],[2.02,1.55,.86,.62,.58,.60,.68,.84,1.06],[2.50,2.72,2.72,2.72,2.70,2.56,2.10,1.66,1.34],R_,n=44,N=36,pw=2.9,mats=([R_,g,W_],pick))
    k.loft([-2.7,-2.2,-1.2,.2,1.0,1.35],[.18,.46,.60,.56,.38,.10],[2.5]*6,[2.72,3.05,3.22,3.18,2.98,2.76],R_,n=20,N=22,pw=2.6)      # 发动机整流罩
    k.p([(-2.8,0,2.27),(-4.8,0,2.33),(-6.5,0,2.40)],[.27,.20,.13],W_,16); k.p([(-6.6,-.12,2.55),(-6.6,.12,2.55)],.60,R_,26); k.p([(-6.6,-.13,2.55),(-6.6,.13,2.55)],.47,G['IRN'],24)      # 涵道尾桨
    k.b(-6.85,0,3.28,.30,.045,.52,R_,.02,ry=-22); k.b(-5.5,0,2.34,.17,.95,.022,W_,.01); [k.b(-5.5,s*.95,2.38,.20,.02,.24,R_,.01) for s in (-1,1)]
    for s in (-1,1):
        k.p([(-2.05,s*1.16,.13),(1.7,s*1.16,.13),(2.15,s*1.16,.20),(2.42,s*1.16,.38)],.042,G['IRN'])
        for X in (-1.0,1.1): k.p([(X,0,.72),(X,s*.62,.66),(X,s*1.02,.42),(X,s*1.16,.15)],.034,G['IRN'])
        k.p([(-1.5,s*1.02,.46),(1.5,s*1.02,.46)],.028,G['IRN']); k.b(-2.75,s*.30,2.86,.22,.10,.10,G['RUST'],.03)
        for X in (-1.0,.27,1.50): k.b(X,s*1.062,1.55,.008,.006,.78,G['TRM'],0)
        k.b(.27,s*1.075,.78,1.25,.008,.012,G['CHR'],0); k.b(1.30,s*1.075,1.45,.09,.012,.02,G['CHR'],.004)
        k.text(dec('heli'),-.15,s*1.082,1.30,1.7,.42,rz=0 if s<0 else 180)
    k.p([(-.35,0,3.1),(-.35,0,3.62)],.09,G['IRN'],12); k.p([(-.35,0,3.52),(-.35,0,3.66)],.26,G['IRN'],14); k.p([(.9,-.02,2.95),(1.2,0,3.25)],.02,G['IRN'],6)
    for i in range(4):
        a=math.radians(38+90*i); c,s=math.cos(a),math.sin(a); L=5.1; V=[]
        for j in range(9):
            t=j/8; rr=.25+L*t; dz=3.60-.52*t*t; w=.13 if t>.08 else .07
            for (q,h) in ((-w,0),(-w*.3,.018),(w,.006),(w*.2,-.014)): V.append((-.35+c*rr-s*q,s*rr+c*q,dz+h))
        k.mesh(V,[(j*4+m,j*4+(m+1)%4,(j+1)*4+(m+1)%4,(j+1)*4+m) for j in range(8) for m in range(4)],G['IRN'],caps=(range(4),range(32,36)))
    k.cap(-1.9,-.42,.7,.42,3.12,.10); k.cap(-.9,.5,1.2,.92,2.62,.07); k.cap(-.9,-.92,1.2,-.5,2.62,.07); k.p([(2.2,0,.56),(2.2,0,.50)],.09,G['CHR'],12)
    [k.b(-6.9,0,3.84,.03,.02,.03,G['REDL'],0)]

# ---------- 履带 ----------
def track(k,cx,cy,L,H_,w,z=0,wheels=5):
    r=H_/2; n=int((2*(L-2*r)+2*math.pi*r)/.17); per=2*(L-2*r)+2*math.pi*r; mat=G['RUBR']
    def at(s):
        s%=per; a=L-2*r
        if s<a: return (cx-a/2+s,z+.03,0)
        s-=a
        if s<math.pi*r: t=s/r; return (cx+a/2+math.sin(t)*(r-.03),z+r-math.cos(t)*(r-.03),t)
        s-=math.pi*r
        if s<a: return (cx+a/2-s,z+2*r-.03,math.pi)
        t=(s-a)/r; return (cx-a/2-math.sin(t)*(r-.03),z+r+math.cos(t)*(r-.03),math.pi+t)
    V=[]; N=60
    for i in range(N): x_,z_,t=at(per*i/N); V+=[(x_,cy-w/2,z_),(x_,cy+w/2,z_)]
    k.mesh(V,[(2*i,2*i+1,(2*i+3)%(2*N),(2*i+2)%(2*N)) for i in range(N)],mat)
    for i in range(n): x_,z_,t=at(per*(i+.5)/n); k.b(x_+math.sin(t)*.02,cy,z_-math.cos(t)*.02,.022,w/2+.01,.035,G['CHR'] if i%2 else G['IRN'],0,ry=-math.degrees(t))
    for i in range(wheels):
        X=cx-(L-2*r)/2+(L-2*r)*i/(wheels-1); rr=r*.78; k.p([(X,cy-w*.40,z+rr+.07),(X,cy+w*.40,z+rr+.07)],rr,G['RUBR'],18); k.p([(X,cy-w*.43,z+rr+.07),(X,cy+w*.43,z+rr+.07)],rr*.55,G['ORG'],14)
def snowcat(x,y,z,r):
    k=K(x,y,z,r); O,g=G['ORG'],G['VGL']
    for s in (-1,1): track(k,-.25,s*1.02,4.3,.92,.82); k.b(-.25,s*1.02,1.02,2.0,.44,.03,G['IRN'],.01)
    k.b(-.3,0,.72,1.95,.60,.30,G['IRN'],.04); k.b(-.45,0,1.10,1.9,1.35,.10,O,.03)
    k.loft([-.25,-.12,.4,1.0,1.42,1.52],[.95,1.10,1.12,1.10,1.0,.86],[1.18]*6,[2.62,2.72,2.74,2.70,2.18,1.75],O,n=26,N=32,pw=5,mats=([O,g],lambda c,n: 1 if c.z>1.68 and c.z<2.56 and abs(abs(c.y)-1.02)>.055 and not(abs(n.y)>.6 and (c.x<-.02 or abs(c.x-.55)<.05)) and n.z<.8 and c.x>-.1 else 0),pinch=.10)
    k.b(-1.55,0,1.50,.95,1.02,.34,O,.05); [k.b(-1.55,s*1.03,1.50,.70,.012,.20,G['IRN'],.004) for s in (-1,1)]; [k.b(-1.0-i*.18,0,1.85,.05,.80,.015,G['IRN'],.004) for i in range(6)]
    k.p([(-2.2,.7,1.8),(-2.2,.7,2.55),(-2.32,.7,2.72)],.07,G['RUST'],12)
    # 推雪铲
    V=[]; 
    for yy in (-1.45,1.45):
        for (a,b) in ((2.32,.10),(2.20,.30),(2.16,.60),(2.22,.92),(2.36,1.06)): V.append((a,yy,b))
    k.mesh(V,[(i,i+1,i+6,i+5) for i in range(4)],O); V2=[(a-.05,b,c) for a,b,c in V]; k.mesh(V2,[(i,i+1,i+6,i+5) for i in range(4)],O); k.b(2.34,0,.10,.03,1.45,.05,G['CHR'],.006); [k.b(2.10,q,.55,.05,.03,.42,G['IRN'],.01) for q in (-1.1,-.4,.4,1.1)]
    for s in (-1,1): k.p([(1.3,s*.42,.62),(2.12,s*.5,.45)],.06,G['IRN']); k.p([(1.35,s*.3,.95),(2.12,s*.35,.75)],.035,G['CHR'])
    k.b(-2.55,0,.42,.16,1.35,.20,G['IRN'],.03); k.p([(-2.62,-1.35,.25),(-2.62,1.35,.25)],.13,G['IRN'],12)
    for q in (-.75,-.35,.35,.75): k.b(1.02,q,2.80,.06,.10,.075,G['IRN'],.02); k.b(1.085,q,2.80,.008,.085,.06,G['WARM'],0)
    k.p([(.2,0,2.74),(.2,0,2.92)],.07,G['WARM'],12); k.p([(1.3,1.12,2.0),(1.55,1.30,2.05),(1.55,1.30,2.3)],.014,G['IRN'],6); k.b(1.56,1.32,2.28,.02,.07,.14,G['IRN'],.01); k.text(dec('cargo'),-1.55,-1.05,1.62,.7,.35)
# ---------- 卡车 ----------
def truck(x,y,z,r):
    k=K(x,y,z,r); O=G['OLV']; 
    for X in (2.15,-1.05,-2.35):
        for s in (-1,1): k.wheel(X,s*.96,.52,.52,.36)
        k.p([(X,-.8,.52),(X,.8,.52)],.09,G['IRN'],10)
    for s in (-1,1): k.b(-.2,s*.42,.80,3.05,.06,.12,G['IRN'],.01)
    k.b(2.55,0,1.20,.70,.72,.36,O,.07); k.b(3.24,0,.86,.07,1.12,.14,G['IRN'],.03); [k.b(3.255,0,1.02+i*.075,.02,.52,.018,G['IRN'],0) for i in range(6)]
    for s in (-1,1): k.p([(3.2,s*.88,1.18),(3.28,s*.88,1.18)],.125,G['CHR'],16); k.loft([1.35,1.7,2.15,2.6,2.95],[.19]*5,[.95,1.05,1.12,1.05,.85],[1.05,1.16,1.24,1.16,.95],O,n=12,N=10,cy=s*.96,pw=4); k.b(1.15,s*1.06,.62,.32,.14,.05,G['IRN'],.01); k.p([(1.95,s*1.05,1.5),(2.1,s*1.24,1.62),(2.1,s*1.24,1.9)],.012,G['IRN'],6); k.b(2.12,s*1.26,1.84,.015,.08,.15,G['IRN'],.01)
    g=G['VGL']; k.loft([.72,.78,1.3,1.78,2.0],[1.06,1.10,1.10,1.08,1.02],[.92]*5,[2.28,2.36,2.38,2.32,1.52],O,n=22,N=30,pw=6,mats=([O,g],lambda c,n: 1 if 1.62<c.z<2.2 and ((n.x>.35 and abs(c.y)<.96 and abs(c.y)>.03) or (abs(n.y)>.7 and .95<c.x<1.72)) else 0),pinch=.06)
    k.b(-1.35,0,1.10,2.0,1.16,.07,O,.02); [k.b(-1.35,s*1.17,1.36,2.0,.025,.24,O,.01) for s in (-1,1)]; [k.b(X,0,1.36,.025,1.16,.24,O,.01) for X in (-3.33,.63)]
    [k.b(-3.2+i*.62,s*1.20,1.36,.03,.02,.26,O,.005) for i in range(7) for s in (-1,1)]
    V=[]; N=15; X_=np.linspace(-3.34,.64,21)
    for i,X in enumerate(X_):
        sag=.045*abs(math.sin(i*math.pi/4))
        for j in range(N):
            t=math.pi*j/(N-1); c,s=math.cos(t),math.sin(t); yy=(1.19-sag*.6)*math.copysign(abs(c)**.42,c); zz=1.52+(1.27-sag)*abs(s)**.42; V.append((X,yy,zz+.012*math.sin(j*2.3+i*1.7)))
    k.mesh(V,[(i*N+j,i*N+j+1,(i+1)*N+j+1,(i+1)*N+j) for i in range(20) for j in range(N-1)],G['CAN'],caps=(range(N),range(20*N,21*N)))
    for i in (4,8,12,16): k.p([(X_[i],(1.20)*math.copysign(abs(math.cos(math.pi*j/14))**.42,math.cos(math.pi*j/14)),1.52+1.275*abs(math.sin(math.pi*j/14))**.42) for j in range(15)],.014,G['TRM'],6)
    k.cap(-3.3,-.95,.6,.95,2.70,.20); k.cap(.85,-.95,1.7,.95,2.34,.16); k.cap(2.0,-.62,3.1,.62,1.54,.12); k.b(-3.0,-1.24,.95,.22,.05,.16,G['IRN'],.02); k.p([(.4,-1.0,.72),(1.0,-1.0,.72)],.20,O,14)
def snowmob(x,y,z,r):
    k=K(x,y,z,r); track(k,-.45,0,1.75,.34,.42,0,4); R_=G['RDP']
    k.loft([-1.35,-.9,-.3,.2],[.20,.24,.22,.17],[.42,.40,.40,.42],[.66,.70,.70,.66],G['RUBR'],n=14,N=16,pw=3.4); k.loft([-.1,.25,.7,1.1,1.36],[.22,.44,.46,.32,.08],[.34,.24,.24,.28,.36],[.72,.92,.86,.64,.44],R_,n=20,N=24,pw=2.7); k.loft([.28,.42,.62],[.20,.22,.16],[.86,.84,.82],[1.22,1.18,.90],G['VGL'],n=8,N=14)
    k.p([(.16,-.36,1.03),(.16,-.1,1.0),(.16,.1,1.0),(.16,.36,1.03)],.018,G['IRN'],8)
    for s in (-1,1): V=[(u,s*.48+w,h) for u,h in ((.35,.06),(1.1,.06),(1.38,.14),(1.52,.28)) for w in (-.08,.08)]; k.mesh(V,[(2*i,2*i+1,2*i+3,2*i+2) for i in range(3)],G['RUBR']); k.p([(.85,s*.48,.08),(.8,s*.34,.42)],.028,G['CHR']); k.b(-.3,s*.33,.27,.62,.08,.018,G['IRN'],.005); k.b(1.24,s*.13,.56,.05,.06,.04,G['CHR'],.02)
    k.cap(-1.25,-.18,-.2,.18,.69,.05)

# ---------- 缆车 ----------
def gondola(x,y,z,r):
    k=K(x,y,z,r); g=G['VGL']; R_=G['RDP']
    k.loft([-1.68,-1.55,-1.1,0,1.1,1.55,1.68],[.70,.95,1.06,1.10,1.06,.95,.70],[.30,.16,.10,.10,.10,.16,.30],[2.02,2.18,2.26,2.28,2.26,2.18,2.02],R_,n=40,N=36,pw=4.2,mats=([R_,g,G['WHP']],lambda c,n: 1 if .98<c.z<1.98 and min(abs(c.x-q) for q in (-1.18,-.40,.40,1.18))>.045 and n.z<.6 else 2 if .82<c.z<.98 else 0))
    for s in (-1,1): k.b(0,s*1.115,1.1,.012,.008,.95,G['TRM'],0); k.b(0,s*1.10,.10,1.2,.05,.04,G['IRN'],.01); k.p([(-.9,s*1.13,.78),(.9,s*1.13,.78)],.016,G['CHR'],8)
    k.p([(0,0,2.28),(0,0,2.62),(0,.16,3.0),(0,.16,4.0)],.055,G['IRN'],10); k.b(0,.16,4.02,.95,.07,.09,G['IRN'],.02); [k.p([(q,.10,4.13),(q,.22,4.13)],.13,G['CHR'],14) for q in (-.8,-.4,.4,.8)]; k.b(0,0,2.30,.5,.35,.05,G['IRN'],.02); k.text(dec('station'),0,-1.128,.55,1.9,.24)
def station():
    # 承载索和牵引索穿过南面的大窗，跨过云海，拉向对面山头
    k=K(44.2,9.4,2.2); far=(34,-420,-46); IR=G['IRN']
    for dx in (-1.35,1.35):
        a=Vector((44.2+dx,16.4,6.45)); b=Vector((44.2+dx,4.0,6.10)); P_=[a,b]+[b.lerp(Vector((far[0]+dx*2,far[1],far[2])),t/30)-Vector((0,0,4*20*(t/30)*(1-t/30))) for t in range(1,31)]
        for u,v in zip(P_,P_[1:]): pipe5(u,v,.026,IR)
        for u,v in zip(P_[:20],P_[1:21]): pipe5(u-Vector((0,0,.34)),v-Vector((0,0,.34)),.012,IR)
    # 天花板下的大绞轮
    c=(44.2,13.9,6.35); lathe('dock_wheel',*c,[(1.45,-.09),(1.52,-.05),(1.42,0),(1.52,.05),(1.45,.09),(1.30,.06),(1.30,-.06),(1.45,-.09)],G['ORG'],40,.5); lathe('dock_hub',*c,[(.24,-.22),(.24,.5),(.0,.5)],IR,16,.4)
    for i in range(6): a=i*math.pi/3; pipe(c[0],c[1],c[2],c[0]+1.32*math.cos(a),c[1]+1.32*math.sin(a),c[2],.045,G['ORG'])
    for y in (6.2,9.0,11.8,16.2): cube('beam',44,y,6.80,6.6,.09,.14,STEEL,.4); cube('beam',44,y,6.94,6.6,.16,.015,STEEL,.3); cube('beam',44,y,6.66,6.6,.16,.015,STEEL,.3)
    # 站台边的黄黑线和矮挡板
    cube('dock',44,4.06,2.75,3.4,.05,.55,G['ORG'],.6,uv=1.6); decal('decal',dec('haz'),Matrix.Translation((44,5.0,2.206))@Matrix.Rotation(-math.pi/2,4,'X'),6.6,.26)
    # 远处支架
    for t,hh in ((.16,26),): p=Vector((44.2,4,6.1)).lerp(Vector(far),t); [pipe(p.x+s*1.6,p.y,p.z-hh,p.x+s*.9,p.y,p.z-9.5,.22,IR) for s in (-1,1)]; cube('mast',p.x,p.y,p.z-10.4,2.6,.25,.2,IR,.05)
def winch(x,y,z,r):
    k=K(x,y,z,r); k.b(0,0,.12,.95,.75,.12,G['CF'],.02); k.p([(-.15,-.55,.72),(-.15,.55,.72)],.46,G['IRN'],24); [k.p([(-.15,s*.55,.72),(-.15,s*.60,.72)],.60,G['ORG'],26) for s in (-1,1)]
    for i in range(12): k.p([(-.15,-.5+i*.09,.72),(-.15,-.44+i*.09,.72)],.485,G['CHR'],24,cap=False)
    k.b(.62,0,.62,.26,.34,.30,G['GRN'],.05); [k.b(.62,0,.40+i*.1,.275,.36,.012,G['GRN'],0) for i in range(6)]; k.b(.55,.55,1.0,.14,.10,.36,G['GRN'],.02); k.b(.55,.445,1.18,.10,.008,.07,G['VGL'],0)
# ---------- 锅炉房 ----------
def boiler(x,y,z,r):
    k=K(x,y,z,r); I=G['IRN']
    for s in (-.66,.66):
        k.p([(-2.0,s,1.18),(1.7,s,1.18)],.60,G['GRN'],30); [k.p([(q,s,1.18),(q+.05,s,1.18)],.62,G['CHR'],30) for q in (-1.95,-1.0,0,1.0,1.62)]; k.p([(1.7,s,1.18),(1.78,s,1.18)],.66,I,30); k.p([(1.78,s,1.02),(1.86,s,1.02)],.24,G['RUST'],18); k.b(1.865,s,1.02,.004,.11,.045,G['FIRE'],0)
        for q in (-1.4,1.1): k.b(q,s,.34,.10,.46,.34,I,.02)
        for j in range(3): k.p([(1.79,s-.26+j*.26,1.58),(1.83,s-.26+j*.26,1.58)],.07,G['CHR'],14); k.p([(1.832,s-.26+j*.26,1.58),(1.836,s-.26+j*.26,1.58)],.058,G['WHP'],14)
        k.p([(-1.2,s,1.75),(-1.2,s,2.4),(-1.2,s,4.6)],.17,G['CHR'],16); [k.p([(-1.2,s,h),(-1.2,s,h+.05)],.20,G['CHR'],16) for h in (2.1,3.2)]
        k.p([(.5,s,1.75),(.5,s,2.25),(.5,s*2.1,2.5),(.5,s*2.1,3.6)],.075,G['RDP'],12); k.p([(.5,s-.13,2.02),(.5,s+.13,2.02)],.10,G['RDP'],14); k.p([(.32,s,2.08),(.36,s,2.08)],.14,G['ORG'],16)
    k.b(-.1,0,.05,2.2,1.28,.05,G['CF'],.02); lamp(x+2.6,y,z+.9,26,(1,.36,.10))
def pump(x,y,z,r):
    k=K(x,y,z,r); k.b(0,0,.07,.88,.52,.07,G['CF'],.01); k.p([(-.65,0,.55),(.1,0,.55)],.25,G['GRN'],20); [k.p([(-.62+i*.09,0,.55),(-.60+i*.09,0,.55)],.275,G['GRN'],20) for i in range(8)]; k.p([(.2,0,.55),(.55,0,.55)],.33,G['RDP'],20); k.p([(.38,0,.8),(.38,0,1.25),(.38,0,2.6)],.085,G['RDP'],14); k.p([(.5,0,.55),(.82,0,.55),(.88,0,.42),(.88,0,.0)],.085,G['RDP'],14); k.p([(.38,0,1.05),(.38,0,1.13)],.15,G['RDP'],16); k.p([(.2,0,1.0),(.26,0,1.0)],.12,G['ORG'],16)
# ---------- 箱子、沙袋、油罐 ----------
def bigcrate(x,y,z,r,l,w,h,label='ex',snow=True):
    k=K(x,y,z,r); p=G['PLC']; hx,hy=l/2,w/2; e=.045; k.b(0,0,h/2,hx-e*.6,hy-e*.6,h/2-.02,p,0,uv=1.1)
    for s in (-1,1):
        for u in (-hx+.07,0,hx-.07) if l>1.6 else (-hx+.06,hx-.06): k.b(u,s*(hy-.012),h/2,.07 if l>1.6 else .05,.022,h/2,p,.006,uv=.9)
        for v in (-hy+.07,0,hy-.07) if w>1.6 else (-hy+.06,hy-.06): k.b(s*(hx-.012),v,h/2,.022,.07 if w>1.6 else .05,h/2,p,.006,uv=.9)
        for q in (.07,h-.07)+((h/2,) if h>1.8 else ()): k.b(0,s*(hy-.004),q,hx,.022,.065 if h>1.6 else .05,p,.006,uv=.9); k.b(s*(hx-.004),0,q,.022,hy,.065 if h>1.6 else .05,p,.006,uv=.9)
        for t in (-1,1):
            for q in (.06,h-.06): k.b(s*(hx-.02),t*(hy-.02),q,.05,.05,.06,G['IRN'],.004)
        k.text(dec('cargo'),(-.27*l if l>1.6 else 0),s*(hy-.036 if l>1.6 else hy-.04),h*(.72 if h>1.8 else .55),min(l*.36,.74) if l>1.6 else .62,min(l*.18,.37) if l>1.6 else .31,rz=0 if s<0 else 180)
    for s in (-1,1): k.b(s*hx*.55,0,.0,.06,hy*.98,.05,p,.004)
    if snow: k.cap(-hx,-hy,hx,hy,h,.17 if l>1.6 else .10)
def bags(x,y,z,r,l,w,h):
    k=K(x,y,z,r); rows=7; hh=h/rows; n=6; L=l/n
    for i in range(rows):
        for j in range(n+(i%2==0)):
            for t in ((-1,1) if i<rows-1 else (0,)):
                X=-l/2+L*(j+(.5 if i%2 else 0)); 
                if abs(X)>l/2-.1: continue
                a,b,c=L*.56,.215,hh*.66; N=10; V=[]; jit=RS.uniform(-.02,.02,3); rz=RS.uniform(-.08,.08); 
                for q in range(6):
                    ph=-math.pi/2+math.pi*q/5
                    for m in range(N): th=2*math.pi*m/N; cp=max(math.cos(ph),.02)**.55; u=a*cp*math.copysign(abs(math.cos(th))**.55,math.cos(th)); v=b*cp*math.copysign(abs(math.sin(th))**.6,math.sin(th)); V.append((X+jit[0]+u-rz*v,t*(w/2-.21-.03*i/rows*2)+jit[1]+v+rz*u,hh*(i+.5)+jit[2]*.4+c*math.copysign(abs(math.sin(ph))**.75,math.sin(ph))-.02*abs(u/a)**3))
                k.mesh(V,[(q*N+m,q*N+(m+1)%N,(q+1)*N+(m+1)%N,(q+1)*N+m) for q in range(5) for m in range(N)],G['BAG'],uv=.6)
    k.cap(-l/2+.1,-.17,l/2-.1,.17,h-.03,.10)
def tank(x,y,z,r,l,w,h):
    k=K(x,y,z,r); R_=w*.45; c=R_+.42; W_=G['WHP']; xs=[-l/2+.02,-l/2+.12,-l/2+.34,l/2-.34,l/2-.12,l/2-.02]; k.p([(q,0,c) for q in xs],[R_*.35,R_*.78,R_,R_,R_*.78,R_*.35],W_,34); [k.p([(q,0,c),(q+.06,0,c)],R_+.012,G['RDP'],34) for q in (-1.5,1.44)]
    for q in (-1.6,1.6): k.b(q,0,.25,.16,w*.42,.27,G['CF'],.02)
    k.p([(0,0,c+R_-.05),(0,0,c+R_+.14)],.26,G['IRN'],18); k.p([(1.2,-R_*.5,.62),(1.2,-w/2+.02,.42),(1.9,-w/2+.02,.42)],.05,G['IRN'],10); k.b(2.1,-w/2+.16,.55,.22,.16,.40,G['RDP'],.02)
    for s in (-1,1): k.text(dec('fuel'),-.1,s*(R_+.012),c,2.2,.55,rz=0 if s<0 else 180); k.p([(-2.1+(.2 if s>0 else -.2),-R_*.98,.0),(-2.1+(.2 if s>0 else -.2),-R_*1.02,c+.2),(-2.1+(.2 if s>0 else -.2),-R_*.5,c+R_)],.018,G['CHR'],8)
    [k.p([(-2.3,-R_*1.0,.25+i*.28),(-1.9,-R_*1.0,.25+i*.28)],.013,G['CHR'],6) for i in range(6)]; k.cap(-l/2+.35,-.52,l/2-.35,.52,c+R_-.13,.20)
def genset(x,y,z,r,l,w,h):
    k=K(x,y,z,r); O=G['ORG']; k.b(0,0,.12,l/2,w/2,.12,G['IRN'],.02); k.b(0,0,.95,l/2-.04,w/2-.03,.72,O,.04)
    for s in (-1,1):
        for q in (-.72,.08): k.b(q,s*(w/2-.024),.92,.34,.012,.55,O,.01); k.b(q+.27,s*(w/2-.008),.95,.02,.012,.07,G['IRN'],.004)
        [k.b(.95,s*(w/2-.02),.55+i*.075,.26,.018,.02,G['IRN'],0,rx=s*28) for i in range(11)]
    [k.b(-l/2+.03,0,.5+i*.085,.018,w*.36,.024,G['IRN'],0,ry=-28) for i in range(11)]; k.p([(.6,.2,1.66),(.6,.2,1.98),(.5,.2,2.1)],.055,G['RUST'],12); k.b(l/2-.02,-.25,1.2,.012,.18,.2,G['VGL'],0); k.text(dec('warn'),-.32,-w/2+.012,1.05,.26,.26); k.cap(-l/2+.05,-w/2+.05,l/2-.9,w/2-.05,1.68,.15)
def barrels(x,y,z,r,l,w,h):
    c,s=math.cos(math.radians(r)),math.sin(math.radians(r))
    for i,(u,v,m) in enumerate(((-.62,-.3,'Barrel_01'),(.02,-.32,'Barrel_01'),(.64,-.26,'barrel_03'),(-.3,.32,'barrel_03'),(.36,.3,'Barrel_01'))): prop(m,x+u*c-v*s,y+u*s+v*c,z,RS.uniform(0,360),s=h/ (max(q.co.z for q in load(m)[list(load(m))[0]][0].vertices)-min(q.co.z for q in load(m)[list(load(m))[0]][0].vertices)) if False else 1.18,col=False)
def rack(x,y,z,r,l,w,h):
    for i in range(3):
        X=x-l/2+l/6+i*l/3; K_=K(X,y,z,0); a=l/6-.04
        for sx in (-1,1):
            for sy in (-1,1): K_.b(sx*a,sy*(w/2-.05),h/2,.035,.035,h/2,G['ORG'] if sy<0 else G['ORG'],.004)
        for q in (.12,.95,1.75,h-.08): [K_.b(0,sy*(w/2-.05),q,a,.025,.05,G['IRN'],.004) for sy in (-1,1)]; K_.b(0,0,q+.045,a,w/2-.06,.012,G['GRATE'],0,uv=1.2)
        for q in (.18,1.01,1.81):
            u=-a+.05
            while u<a-.3:
                t=RS.rand(); 
                if t<.25: s=RS.uniform(.28,.42); K_.b(u+s/2,RS.uniform(-.1,.1),q+.17,s/2,.24,.17,G['OLV'] if RS.rand()<.5 else G['PLC'],.01,rz=RS.uniform(-5,5)); u+=s+.05
                elif t<.45: prop('metal_toolbox',X+u+.3,y,z+q,RS.uniform(-12,12),col=False); u+=.62
                elif t<.62: prop('cardboard_box_01',X+u+.25,y,z+q,RS.uniform(-9,9),col=False); u+=.55
                elif t<.78: prop('plastic_jerrycan',X+u+.15,y,z+q,RS.uniform(-30,30),col=False); u+=.36
                else: u+=.4
def engine(x,y,z,r):
    k=K(x,y,z,r); I=G['IRN']; [k.p([(-.9,s*.45,.08),(.9,s*.45,.08)],.04,G['ORG'],8) for s in (-1,1)]; [k.p([(q,s*.45,.08),(q,s*.28,.62)],.035,G['ORG'],8) for s in (-1,1) for q in (-.6,.6)]
    k.p([(-.95,0,.78),(-.8,0,.78),(-.45,0,.78),(.1,0,.78),(.5,0,.78),(.95,0,.78)],[.24,.38,.40,.30,.34,.22],G['CHR'],26); [k.p([(q,0,.78),(q+.03,0,.78)],.42 if q<-.3 else .36,I,26) for q in (-.8,-.45,.1,.5)]
    for i in range(9): a=i*.7; k.p([(-.4,.40*math.cos(a),.78+.40*math.sin(a)),(.0,.42*math.cos(a+.3),.78+.42*math.sin(a+.3)),(.5,.36*math.cos(a+.2),.78+.36*math.sin(a+.2))],.016,G['RUST'] if i%3 else I,6)
    k.b(-.1,-.36,.62,.22,.10,.14,I,.02); [k.p([(-.96,0,.78),(-.955,.2*math.cos(i*.42),.78+.2*math.sin(i*.42))],.012,I,4) for i in range(15)]
def pipesv(x,y,z,l): # 管廊靠墙的阀组
    k=K(x,y,z,0)
    for i,(q,m) in enumerate(((.24,'RDP'),(.50,'CHR'),(.76,'ORG'))):
        k.p([(-l/2,-.14+.1*(i%2),q),(l/2,-.14+.1*(i%2),q)],.095,G[m],14)
        for u in (-1.1,.2,1.3): k.p([(u,-.14+.1*(i%2),q),(u+.05,-.14+.1*(i%2),q)],.13,G[m],16)
        u=-.5+i*.55; k.p([(u,-.14+.1*(i%2),q),(u,-.14+.1*(i%2)-.02,q+.26)],.02,G['CHR'],6); k.p([(u,-.14+.1*(i%2)-.02,q+.25),(u,-.14+.1*(i%2)-.02,q+.28)],.12,G['RDP'],16)
    for u in (-1.7,0,1.7): k.b(u,0,.48,.04,.24,.48,G['IRN'],.01)
    k.b(0,0,.98,l/2,.29,.02,G['GRATE'],0,uv=1.2)

def cover(H):
    at=lambda x,y: float(H[int(round(y/P.CELL)),int(round(x/P.CELL))]); B=len(COL)
    P.place(H); COL.extend(P.COL); P.COL.clear(); MOD,putrock=G['MOD'],G['putrock']; Fz={}
    for (k,x,y,r,l,w,h,m,z) in P.COVER:
        g=z is None; z=at(x,y)-.05 if g else z
        if k in ('crateL','crate'): out=g and not (57<x<74 and 71<y<83); bigcrate(x,y,z,r,l,w,h+(.05 if g else 0),'ex' if l>1.6 else 'cargo' if RS.rand()<.0 else 'ex',snow=out)
        elif k=='barrier': prop('concrete_road_barrier_02' if RS.rand()<.5 else 'concrete_road_barrier',x,y,z,r,col=False,s=1.0) if False else barrier(x,y,z,r,l,w,h+.05)
        elif k=='tank': tank(x,y,z,r,l,w,h)
        elif k=='container':
            pm={52.6:'RDP',99.6:'BLU',80.2:'GRN',97.4:'ORG'}.get(x,'GRN'); container(x,y,r,z,G[pm],col=False)
            if g: k_=K(x,y,z,r); k_.cap(-3.0,-1.2,3.0,1.2,2.6,.30); c,s=math.cos(math.radians(r)),math.sin(math.radians(r)); [G['eave'](x+(-3*c-q*s),y+(-3*s+q*c),x+(3*c-q*s),y+(3*s+q*c),z+2.55,2.,.5) for q in (-1.24,1.24)]
            K(x,y,z,r).text(dec('ex'),0,-1.235,1.6,2.6,.65); K(x,y,z,r).text(dec('ex'),0,1.235,1.6,2.6,.65,rz=180)
        elif k=='rock': 
            kk='namaqualand_boulder_04' if h>1.9 else 'namaqualand_boulder_03'; d=MOD[kk][2]; putrock(kk,x,y,z-.25,math.radians(r),(l*1.10/d[0],w*1.10/d[1],(h+.45)/d[2]),name='rock_c')
        elif k=='ice': iceblock(x,y,z,r,l,w,h)
        elif k=='genset': genset(x,y,z,r,l,w,h)
        elif k=='bags': bags(x,y,z,r,l,w,h+.04)
        elif k=='snowcat': snowcat(x,y,z,r)
        elif k=='barrels': barrels(x,y,z,r,l,w,h)
        elif k=='rack': rack(x,y,z,r,l,w,h)
        elif k=='engine': engine(x,y,z,r)
        elif k=='truck': truck(x,y,z,r)
        elif k=='boiler': boiler(x,y,z,r)
        elif k=='pump': pump(x,y,z,r)
        elif k=='gondola': gondola(x,y,z+.12,r)
        elif k=='winch': winch(x,y,z,r)
        elif k=='pipes': pipesv(x,y,z,l)
        elif k=='snowmob': snowmob(x,y,z,r)
        else: print('??',k)
    x,y,r=P.HELI; heli(x,y,4.0,r)
def barrier(x,y,z,r,l,w,h):
    """新泽西护栏：截面拉伸，两头有吊装缺口，角上磕掉一点"""
    pr=[(-.5,0),(-.5,.09),(-.24,.36),(-.15,1),(.15,1),(.24,.36),(.5,.09),(.5,0)]; k=K(x,y,z,r); xs=[-.5,-.488,0,.488,.5]; V=[]
    for i,u in enumerate(xs):
        q=.96 if i in (0,4) else 1
        for (a,b) in pr: V.append((u*l,a*w*q,b*h*(q if b==1 else 1)))
    n=len(pr); k.mesh(V,[(j*n+i,j*n+i+1,(j+1)*n+i+1,(j+1)*n+i) for j in range(4) for i in range(n-1)],G['CF'],caps=(range(n),range(4*n,5*n)),smooth=False,uv=1.8); k.b(0,0,.02,l*.18,w*.5,.03,G['CD'],0); k.cap(-l/2+.03,-.13,l/2-.03,.13,h,.09); decal('decal',dec('haz'),k.M@Matrix.Translation((0,-w*.196,h*.67))@Matrix.Rotation(-math.atan2(.09*w,.64*h),4,'X'),l*.6,.16)
def iceblock(x,y,z,r,l,w,h):
    bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=4,radius=1); a=math.radians(r)
    pl=[Vector(RS.randn(3)).normalized() for _ in range(13)]
    for v in bm.verts:
        d=v.co.normalized(); s=min(1.15,min((.80+.16*(i%3)/2)/max(d.dot(p),1e-3) for i,p in enumerate(pl))); v.co=d*s; n=P.fbm(np.array(d.x*2+x),np.array(d.y*2+d.z*3),3)*.10; v.co*=1+float(n)
    boxuv(bm,1.5); [setattr(f,'smooth',True) for f in bm.faces]; me=bpy.data.meshes.new('ice_block'); bm.to_mesh(me); bm.free(); me.materials.append(G['ICE']); o=bpy.data.objects.new('ice_block',me); S.collection.objects.link(o); o.matrix_world=Matrix.Translation((x,y,z+h*.42))@Matrix.Rotation(a,4,'Z')@Matrix.Diagonal((l*.53,w*.53,h*.60,1)); o['dens']=.4; INST.append(o)

# ---------- 灯 ----------
def tube(x,y,z,r=0,l=1.3,e=36,c=(.86,.93,1.)):
    k=K(x,y,z,r); k.b(0,0,.035,l/2,.085,.03,G['WHP'],.01); [k.b(0,s*.04,-.01,l/2-.05,.014,.014,G['TUBE'],0) for s in (-1,1)]; [k.b(s*(l/2-.02),0,.0,.02,.08,.035,G['IRN'],.004) for s in (-1,1)]; lamp(x,y,z-.14,e,c)
def bulk(x,y,z,s,e=14):
    """门口的防爆壁灯"""
    r={'S':0,'N':180,'E':90,'W':-90}[s]; k=K(x,y,z,r); k.b(0,-.03,0,.09,.03,.15,G['IRN'],.01); k.b(0,-.10,0,.062,.05,.11,G['WARM'],.03); [k.b(q,-.155,0,.006,.006,.13,G['IRN'],0) for q in (-.04,0,.04)]; [k.b(0,-.10,q,.075,.062,.006,G['IRN'],0) for q in (-.07,.07)]; k.b(0,-.10,.145,.10,.10,.012,G['IRN'],.004); k.cap(-.10,-.20,.10,0,.155,.05); a=math.radians(r); lamp(x+math.sin(a)*.32,y-math.cos(a)*.32,z-.05,e,(1,.60,.28))
def high(x,y,z,e=70,c=(1,.80,.55)):
    """高棚灯"""
    lathe('lamp',x,y,z,[(.06,.34),(.12,.30),(.14,.16),(.30,.0),(.31,-.02)],G['IRN'],18,.3); K(x,y,z).p([(0,0,.04),(0,0,.0)],.20,G['WARM'] if c[2]<.7 else G['TUBE'],16); lamp(x,y,z-.2,e,c)
def sign(n,s,line,p,z,w,h):
    a,b,r={'S':(p,line-.012,0),'N':(p,line+.012,180),'E':(line+.012,p,90),'W':(line-.012,p,-90)}[s]; decal('decal',dec(n),T(a,b,z,r),w,h)
def run(pts,rad,mat,every=2.2):
    k=K(0,0,0); k.p(pts,rad,G[mat] if isinstance(mat,str) else mat,12)
    for a,b in zip(pts,pts[1:]):
        a,b=Vector(a),Vector(b); L=(b-a).length
        for i in range(int(L/every)): c=a.lerp(b,(i+.5)/max(1,int(L/every))); d=(b-a).normalized()*.03; k.p([c-d,c+d],rad*1.28,G['IRN'],12)
def dress():
    H=G['H']; at=lambda x,y: float(H[int(round(y/P.CELL)),int(round(x/P.CELL))]); cover(H); station()
    # 灯：缆车站、管廊、塔台、锅炉房、隧道、机库、车库
    for x,y in ((40.6,7.6),(47.8,7.6),(40.6,13.4),(47.8,13.4)): tube(x,y,6.52,90,1.5,150)
    for x in (59.2,63.4,67.6,71.8,75.6): tube(x,23.4,8.86,0,1.4,85)
    for y in (28.6,36.4): tube(58.2,y,8.8,90,1.2,85)
    for x,y in ((80.6,37.4),(84.2,37.4)): tube(x,y,10.06,90,1.2,60,(1,.80,.58))
    for y in (36.2,41.0): tube(88.35,y,6.5,90,1.2,70)
    tube(83,42.1,10.05,0,1.2,50)
    for x,y in ((62.6,61.6),(71.0,61.6),(62.6,68),(71.0,68)): high(x,y,7.0,170)
    for x in (60,65,70): tube(x+1.2,73.1,4.0,0,1.4,110); tube(x+1.2,80.6,4.0,0,1.4,110)
    for x in (79.5,88.2,96.9):
        for y in (71.8,78.6,85.4): high(x,y,7.3,330,(1,.86,.66))
    for y in (61.3,67.1,72.9,78.7): [tube(x,y,6.72,90,1.5,150) for x in (109.2,112.6)]
    tube(105,78.7,3.75,0,1.2,80)
    for a in ((36.96,12.2,4.7,'W'),(51.04,4.7,4.9,'E'),(42.2,17.04,5.4,'N'),(58.2,40.04,6.6,'N'),(62.75,57.96,6.5,'S'),(88.35,43.64,6.6,'N'),(88.35,33.96,7.0,'S'),(110.9,55.96,6.8,'S'),(78.04,20.8,8.9,'E'),(83.76,47.6,7.4,'W'),(84.84,47.6,7.4,'E'),(91.0,65.96,4.6,'S'),(101.6,65.96,4.6,'S'),(62.9,46.96,5.2,'S'),(62.9,54.44,5.2,'N')): bulk(*a)
    # 冰洞里的工作灯：一路挂过去
    C=[(12.8,80.6),(18.6,83.0),(24.2,75.4),(31.0,83.6),(38.6,80.2),(45.0,81.6),(52.4,81.6)]
    for i,(x,y) in enumerate(C):
        z=at(min(x,127),min(y,95))+2.35; k=K(x,y,z,RS.uniform(0,360)); k.b(0,0,0,.05,.05,.09,G['WARM'],.02); k.b(0,0,.11,.07,.07,.02,G['IRN'],.004); [k.b(a*.055,b*.055,0,.005,.005,.10,G['IRN'],0) for a in (-1,1) for b in (-1,1)]; k.p([(0,0,.12),(0,0,.9)],.008,G['IRN'],5); lamp(x,y,z-.1,40,(1,.55,.24))
    G['cable_runs']=[cable((x0,y0,at(x0,y0)+3.2),(x1,y1,at(x1,y1)+3.2),.35,10) for (x0,y0),(x1,y1) in zip(C,C[1:])]
    # 机库：桁架、行车、地面标线、大字
    for y in (69,74,79,84,89):
        cube('beam',88.2,y,8.42,13.9,.10,.09,STEEL,.35); cube('beam',88.2,y,7.62,13.9,.10,.07,STEEL,.35)
        for i in range(14): x=75.2+i*2; a=Vector((x,y,7.66)); b=Vector((x+1,y,8.36)); c=Vector((x+2,y,7.66)); pipe5(a,b,.035,STEEL); pipe5(b,c,.035,STEEL)
        for x in (74.55,101.85):
            if (x<80 and y in (69,74)) or (x>80 and y==79): cube('beam',x,y,7.3,.13,.17,.45,STEEL,.5); continue      # 门洞前不立柱子
            cube('beam',x,y,3.75,.13,.17,3.75,STEEL,.5)
    for y in (71,86): cube('beam',88.2,y,7.38,13.6,.12,.16,G['ORG'],.5)
    k=K(82.6,78.5,7.35); k.b(0,0,.22,.28,7.7,.20,G['ORG'],.02); k.b(0,1.8,.44,.5,.45,.14,G['ORG'],.03); k.p([(0,1.8,.3),(0,1.8,-1.5)],.015,G['IRN'],6); k.b(0,1.8,-1.62,.10,.07,.14,G['ORG'],.02); k.p([(0,1.8,-1.76),(.08,1.8,-1.9),(0,1.8,-2.02),(-.09,1.8,-1.92)],.025,G['CHR'],8)
    fl=lambda n,x,y,w,h,r=0: decal('decal',dec(n),Matrix.Translation((x,y,.006))@Matrix.Rotation(math.radians(r),4,'Z')@Matrix.Rotation(-math.pi/2,4,'X'),w,h)
    fl('B',86.4,74.6,2.9,2.9); fl('haz',96.3,67.2,8.6,.5); fl('haz',74.95,75.4,4.2,.4,90); fl('haz',101.5,78.8,4.2,.4,90)
    for x0,y0,x1,y1 in ((78.4,71.4,96.6,71.5),(78.4,85.3,96.6,85.4),(78.4,71.4,78.5,85.4),(96.5,71.4,96.6,85.4)): cube('floor_ln',(x0+x1)/2,(y0+y1)/2,.004,(x1-x0)/2,(y1-y0)/2,.003,G['YELP'] if 'YELP' in G else YEL,.3,faces=[(0,0,1)])
    sign('hangar','S',66,96.3,6.6,3.2,1.6); sign('B','S',66,90.6,3.0,1.9,1.9); sign('toB','W',84,53.0,5.4,2.4,.9); sign('A','S',34,83.4,6.2,2.6,2.6); sign('station','E',51,11.2,6.0,5.6,.7); sign('station','W',37,10,6.1,5.4,.68); sign('station','S',4,42.2,6.72,0.01,0.01); sign('radar','W',58.4,50.7,7.9,4.4,2.2); sign('radar','E',67.4,50.7,7.9,4.4,2.2)
    sign('toA','N',40,57.0,6.6,2.0,.75) if False else sign('toAl','N',40,58.2,7.4,2.2,.82); sign('toBl','S',58,66.8,6.6,2.6,.97); sign('A','E',78,24.0,8.0,.01,.01); sign('B','W',57,80.0,3.95,.01,.01); sign('A','E',92,38.8,6.0,2.4,2.4); sign('toA','N',43.6,85.0,5.6,2.2,.82); sign('warn','S',66,102.0,3.2,.5,.5); sign('warn','E',74,65,6.2,.01,.01); sign('B','N',83,65.6,3.2,.01,.01)
    # 管线
    run([(56.35,31.2,8.7),(56.35,39.6,8.7)],.07,'CHR'); run([(56.4,21.55,8.55),(77.6,21.55,8.55)],.10,'RDP'); run([(56.4,21.55,8.25),(65.8,21.55,8.25)],.07,'CHR'); run([(56.4,25.25,8.6),(77.6,25.25,8.6)],.12,'ORG'); run([(56.4,25.35,8.3),(77.6,25.35,8.3)],.06,'CHR')
    run([(57.4,71.6,3.9),(73.8,71.6,3.9)],.13,'RDP'); run([(57.4,71.55,3.55),(73.8,71.55,3.55)],.09,'CHR'); run([(57.4,82.5,3.8),(73.8,82.5,3.8)],.16,'GRN'); run([(60.1,58.6,7.2),(73.4,58.6,7.2),(73.4,66.6,7.2)],.10,'RDP'); run([(60.1,70.5,7.1),(73.4,70.5,7.1)],.12,'ORG'); run([(60.1,63,7.3),(60.1,70.4,7.3)],.08,'CHR')
    run([(107.6,57,7.0),(107.6,82.5,7.0)],.10,'RDP'); run([(114.3,57,6.9),(114.3,82.5,6.9)],.12,'GRN'); run([(74.6,90.4,6.6),(101.8,90.4,6.6)],.18,'GRN'); run([(74.6,90.5,6.1),(101.8,90.5,6.1)],.09,'RDP')
    # 外墙：锅炉烟囱、爬梯、配电箱、摄像头
    for s in (-.66,.66): k=K(65.4,64.8+s,8.2); k.p([(0,0,0),(0,0,2.6)],.20,G['CHR'],16); k.p([(0,0,2.75),(0,0,2.95)],[.30,.02],G['IRN'],16); [k.p([(a,b,2.5),(a,b,2.8)],.012,G['IRN'],5) for a,b in ((.17,0),(-.17,0),(0,.17),(0,-.17))]
    for (kk,x,y,z,r) in (('power_box_01',51.02,8.9,3.6,90),('utility_box_01',60.4,41.0,4.3,90),('utility_box_02',74.03,60.6,4.6,90),('power_box_01',92.03,41.0,4.9,90),('utility_box_01',106.97,58.0,4.4,-90),('utility_box_02',58.36,49.0,4.3,-90),('power_box_01',67.44,52.4,4.3,90),('utility_box_01',73.0,57.97,4.4,0)): prop(kk,x,y,z,r,col=False,wall=1)
    for (x,y,z,r) in ((83.9,45.0,7.6,-90),(92.05,34.6,8.2,60),(77.9,21.2,9.3,90),(36.95,5.0,6.6,-90),(91.6,65.95,5.0,0)): prop('security_camera_01',x,y,z,r,s=1.2,col=False,wall=1)
    for (kk,x,y,z,r) in (('korean_fire_extinguisher_01',50.2,10.6,2.2,-90),('korean_fire_extinguisher_01',73.2,66.2,3.5,-90),('korean_fire_extinguisher_01',101.6,76.0,0,-90),('metal_tool_chest',75.2,88.6,0,90),('tool_cart',86.2,81.2,0,40),('portable_welding_cart',78.0,82.8,0,10),('barrel_stove',84.6,36.0,7.2,90),('worn_metal_rack',60.6,70.0,3.5,0),('metal_jerrycan_green',87.2,82.0,0,20),('metal_jerrycan_green',87.5,82.3,0,70),('hand_truck',57.6,80.8,.6,90),('old_tyre',113.6,66.0,1.45,0),('old_tyre',113.6,66.0,1.66,30),('medical_box',38.0,16.2,2.2,0),('ladder_sectioned_01',107.5,70.5,0.1,90),('old_military_compressor',113.6,79.4,0,90)): prop(kk,x,y,z,r,col=False)
    # 塔台里的操作台和大窗
    k=K(83.4,40.15,7.2,180); box(83.4,40.15,7.75,2.25,.36,.55,0,'metal'); [k.b(-1.8+i*.9,0,.42,.43,.36,.42,G['GRN'],.02) for i in range(5)]; [k.b(-1.8+i*.9,.16,.92,.40,.20,.12,G['GRN'],.02,rx=-24) for i in range(5)]; [k.b(-1.8+i*.9,.315,.93,.30,.008,.075,G['TUBE'] if i==2 else G['VGL'],0,rx=-24) for i in range(5)]
    # 悬崖边：立柱和钢缆，雪杆
    k=K(0,0,0); E=[(x,5.05+.0*x) for x in np.arange(6.5,36.6,2.5)]; E2=[(x,4.95) for x in np.arange(52.2,104,2.6)]
    for L_ in (E,E2):
        for (x,y) in L_: z=at(x,y+.5); k.b(x,y,z+.45,.035,.035,.72,G['ORG'],.006); k.cap(x-.045,y-.045,x+.045,y+.045,z+1.17,.05)
        for q in (.55,1.02): 
            for a,b in zip(L_,L_[1:]): cable((a[0],a[1],at(a[0],a[1]+.5)+q),(b[0],b[1],at(b[0],b[1]+.5)+q),.05,4,.011,STEEL)
    for x,y in ((15.0,43),(14.6,24),(19.6,46.6),(39.0,24),(46.4,34),(52,58.6),(104.4,30),(106.6,31),(118.6,38.8),(5.2,62.5),(15.2,66),(33,47.4),(41,57)): z=at(min(x,127),y); k.p([(x,y,z-.3),(x+.05,y,z+2.3)],.022,G['ORG'],6); k.b(x+.045,y,z+2.12,.026,.026,.09,G['WHP'],0)
    # 风向袋、天线、旗
    x,y=103.6,30.2; z=at(x,y); k=K(x,y,z,0); k.p([(0,0,-.3),(0,0,5.6)],.045,G['WHP'],10); N=12; V=[]
    for i in range(11): t=i/10; rr=.30-.17*t; cz=5.45-.55*t*t+.05*math.sin(t*9); V+=[(.12+2.3*t,rr*math.cos(2*math.pi*j/N),cz+rr*math.sin(2*math.pi*j/N)) for j in range(N)]
    G['FAB'].name='fabric_sock'; k.mesh(V,[(i*N+j,i*N+(j+1)%N,(i+1)*N+(j+1)%N,(i+1)*N+j) for i in range(10) for j in range(N)],None,mats=([G['FAB'],G['WHP']],lambda c,n:int((c.x-.12)/.46)%2))
    for (x,y,z,h) in ((61.0,48.6,9.9,5.2),(66.2,53.0,9.9,3.6),(80.0,42.4,11.2,4.4),(49.8,15.8,7.7,3.4)):
        for a in range(3): t=a*2.094; pipe(x+.22*math.cos(t),y+.22*math.sin(t),z,x+.05*math.cos(t),y+.05*math.sin(t),z+h,.018,STEEL)
        for i in range(int(h/.45)): q=z+i*.45; f=1-(q-z)/h*.77; [pipe5(Vector((x+.22*f*math.cos(a*2.094),y+.22*f*math.sin(a*2.094),q)),Vector((x+.22*f*math.cos((a+1)*2.094),y+.22*f*math.sin((a+1)*2.094),q+.4)),.008,STEEL) for a in range(3)]
        K(x,y,z+h).b(0,0,.06,.05,.05,.06,G['REDL'],.02); lamp(x,y,z+h+.2,3,(1,.1,.05))
