"""python knife.py <贴图边长，0=只出预览图> <采样> [只看特写的机位]。近战刀，原创造型：刃部朝 +Y，刃口朝 -Z，刀柄在原点后方。
磨面、涂层面、刃口是同一块实心钢，按截面放样，每条棱都是真的几何；刀柄是夹着橙色垫片的两片 G10。"""
import sys,os
NAME='knife'; RES,SP=int(sys.argv[1]),int(sys.argv[2]); VIEWS=eval(sys.argv[3]) if len(sys.argv)>3 else None
H=os.path.dirname(os.path.abspath(__file__)); exec(open(H+'/gunkit.py').read())
MK=[]
def mark(s,y,z,text,h,kind='eng',col=(.62,.62,.60)): MK.append((s,y,z,text,h,kind,col))

L=.172                                                       # 刃长
def interp(P,y):
    P=[(a,b) for a,b in P]
    for (a,b),(c,d) in zip(P,P[1:]):
        if y<=c: t=(y-a)/(c-a); return b+(d-b)*t
    return P[-1][1]
def curve(P,y):                                              # 过这些点的光滑曲线（单调的 y）
    n=len(P)-1; i=max(0,min(n-1,next((k for k in range(n) if y<=P[k+1][0]),n-1))); g=lambda k:P[min(max(k,0),n)]
    p0,p1,p2,p3=g(i-1),g(i),g(i+1),g(i+2); h=p2[0]-p1[0]; t=(y-p1[0])/h; m1=(p2[1]-p0[1])/max(1e-9,p2[0]-p0[0])*h; m2=(p3[1]-p1[1])/max(1e-9,p3[0]-p1[0])*h
    return (2*t**3-3*t*t+1)*p1[1]+(t**3-2*t*t+t)*m1+(-2*t**3+3*t*t)*p2[1]+(t**3-t*t)*m2
SPINE=[(-.004,.0142),(.030,.0148),(.070,.0150),(.104,.0142),(.122,.0116),(.140,.0078),(.158,.0036),(L,.0002)]      # 刀背：前段收成弧形的剪尖
EDGE=[(-.004,-.0152),(.018,-.0156),(.050,-.0150),(.085,-.0152),(.112,-.0146),(.136,-.0112),(.156,-.0058),(L,-.0002)]    # 刃口：中段微收，前段带肚
GRIND=[(-.004,-.0125),(.0165,-.0122),(.0215,.0010),(.060,.0030),(.105,.0024),(.135,.0012),(.158,.0004),(L,0)]          # 磨面和涂层面的分界
SWEDGE=[(-.004,.0138),(.074,.0143),(.082,.0112),(.110,.0086),(.128,.0060),(.146,.0036),(.160,.0016),(L,.0001)]          # 刀背假刃的下沿
TH=[(-.004,.0025),(.100,.0024),(.140,.0017),(.160,.0010),(L,.0002)]                                                  # 半厚
def section(y):
    sp,ed,gr,sw,t=curve(SPINE,y),curve(EDGE,y),interp(GRIND,y),interp(SWEDGE,y),interp(TH,y); f=min(1,max(0,(y-.074)/.010)); k=min(1,max(0,(y-.0165)/.005))
    gr=max(ed+.0004*(1-y/L)+.00005,min(gr,sp-.0002)); sw=min(sp-.00006,max(gr+.00006,sw))
    ts=t*(1-.80*f); e2=ed+(gr-ed)*.13*k+.00003; te=max(.00002,t*(.92-.80*k)); t0=max(.00002,t*(.80*(1-k)))
    if y>L-.0005: ts=te=t0=.00003
    R=[(ts,sp),(t,sw),(t,gr),(te,e2),(t0,ed)]                # 从刀背到刃口
    return R+[(-x,z) for x,z in reversed(R)]
YS=sorted({*[round(-.004+(L+.004)*i/92,6) for i in range(93)],.0165,.018,.0195,.0215,.074,.077,.080,.082,.084,L-.0012})
bm=bmesh.new(); RR=[[bm.verts.new((x,y,z)) for x,z in section(y)] for y in YS]; n=10; MI=['satin','blade','satin','edge','edge','edge','satin','blade','satin','spine']
MATS=['blade','satin','edge','spine']
for a,b in zip(RR,RR[1:]):
    for k in range(n):
        f=bm.faces.new((a[k],a[(k+1)%n],b[(k+1)%n],b[k])); f.material_index=MATS.index(MI[k])
bm.faces.new(RR[0]); bm.faces.new(RR[-1]); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); me=bpy.data.meshes.new('blade'); bm.to_mesh(me); bm.free()
for m in MATS: me.materials.append(bpy.data.materials.get('R_'+m) or bpy.data.materials.new('R_'+m))
b=add(me,'blade','blade',bev=0); b['mats']=MATS
# 刃根的三个减重孔（由大到小）、刀背的防滑齿
for y,r in ((.0345,.0036),(.0455,.0029),(.0545,.0022)):
    c=cutter(cyl_me(r,-.02,.02,seg=28)); c.data.transform(Matrix.Translation((0,y,.0088))@Matrix.Rotation(math.pi/2,4,'Z')); boolean(b,c)
for k in range(7): c=cutter(cyl_me(.00085,-.02,.02,seg=12)); c.data.transform(Matrix.Translation((0,.0065+k*.0029,.0150))@Matrix.Rotation(math.pi/2,4,'Z')); boolean(b,c)
# 龙骨：从刃根一直到尾端，四周露出一圈钢边；下面是护手，尾端是破窗锥和绳孔
TANG=[(.004,.0142,.001),(.004,-.0150,.001),(.0036,-.0222,.0022),(-.0024,-.0236,.0022),(-.0052,-.0205,.004),(-.0078,-.0150,.006),(-.030,-.0136,.02),(-.052,-.0156,.02),(-.076,-.0142,.02),(-.098,-.0156,.01),(-.112,-.0204,.004),(-.1215,-.0186,.003),(-.1262,-.0090,.003),(-.1310,-.0036,.0008),(-.1310,.0006,.0008),(-.1262,.0060,.003),(-.1190,.0128,.005),(-.096,.0142,.02),(-.060,.0152,.03),(-.024,.0136,.02),(-.008,.0128,.006)]
t=pf('tang',TANG,.0050,'blade',bev=.0008,r=.004,seg=2); through(t,[(-.1205+.0032*math.cos(a),-.0040+.0032*math.sin(a),0) for a in [2*math.pi*i/20 for i in range(20)]],0)
for k in range(5): c=cutter(cyl_me(.0009,-.02,.02,seg=12)); c.data.transform(Matrix.Translation((0,-.0085-k*.0030,.0141+k*.0003))@Matrix.Rotation(math.pi/2,4,'Z')); boolean(t,c)
# 垫片和握片：两头收窄，掌心处鼓起，下缘有三道指槽
def scale(w0,dz,mat,name):
    S_=[]; N=54; A,B=-.1115,-.0078
    for i in range(N+1):
        u=i/N; y=A+(B-A)*u; zt=interp([(p[0],p[1]) for p in sorted([(-.119,.0128),(-.096,.0142),(-.060,.0152),(-.024,.0136),(-.0078,.0128)])],y); zb=curve([(-.1115,-.0196),(-.104,-.0168),(-.098,-.0156),(-.087,-.0142),(-.076,-.0142),(-.063,-.0156),(-.052,-.0156),(-.041,-.0140),(-.030,-.0136),(-.018,-.0148),(-.0078,-.0150)],y)
        e=min(1,(y-A)/.006+.05,(B-y)/.007+.05); e=math.sqrt(1-(1-e)**2); hw=w0*(1+.09*math.sin((u-.05)*math.pi)-.10*u**6)*(.45+.55*e); zt-=dz+.0016*(1-e); zb+=dz+.0016*(1-e)
        S_.append((Matrix(((1,0,0,0),(0,0,1,y),(0,1,0,(zt+zb)/2),(0,0,0,1))),egg(hw,(zt-zb)/2,(zt-zb)/2,48,3.0,3.0)))
    return loft(name,S_,mat)
sc=scale(.0112,.0010,'g10','scale')
for s_ in (-1,1):                                            # 握片上斜着铣出的防滑槽
    for k in range(9):
        if k==4: continue                                    # 中间那颗螺母的位置
        y=-.0985+k*.0096; m=cyl_me(.0021,-.0135,.0135,seg=14); m.transform(Matrix.Translation((s_*.0133,y,-.0002))@Matrix.Rotation(math.radians(58),4,'X')); boolean(sc,cutter(m))
ln=pf('liner',[(-.0085,.0132,.004),(-.0085,-.0144,.005),(-.030,-.0131,.02),(-.052,-.0151,.02),(-.076,-.0137,.02),(-.098,-.0151,.01),(-.1115,-.0192,.004),(-.1130,-.0100,.004),(-.1125,.0110,.005),(-.096,.0137,.02),(-.060,.0147,.03),(-.024,.0131,.02)],.0070,'liner',bev=.0004,r=.004)
for y in (-.0205,-.0600,-.0990):
    for s_ in (-1,1):
        o=lathe('nut',[(-.0030,0),(-.0030,.0034),(.0002,.0034),(.0007,.0029),(.0007,.0017),(-.0006,.0017),(-.0006,0)],'satin',axis='X',seg=26)
        o.data.transform(Matrix.Translation((s_*(.0121 if y==-.0600 else .0112),y,-.0003))@(Matrix.Identity(4) if s_>0 else Matrix.Rotation(math.pi,4,'Z')))
mark('L',.0470,-.0007,'SLIVER',.0030,'paint',(.50,.50,.48)); mark('R',.0470,-.0007,'SLIVER',.0030,'paint',(.50,.50,.48))
src=open(H+'/gunfin.py').read()
src=src.replace("        if o['mat'] not in names: names.append(o['mat'])\n        for p in me.polygons: p.material_index=names.index(o['mat'])","        ms=o.get('mats') or [o['mat']]; names+=[m for m in ms if m not in names]; ix=[names.index(m) for m in ms]; ids=[ix[min(p.material_index,len(ix)-1)] for p in me.polygons]\n        for p,i in zip(me.polygons,ids): p.material_index=i")
src=src.replace("P={ # 基色","PX={'blade':((.050,.051,.054),.75,.40,.75,.05,(.52,.51,.50)),'satin':((.47,.465,.455),1,.25,.12,.03,(.62,.61,.59)),'edge':((.66,.655,.645),1,.13,.05,0,(.7,.7,.7)),'spine':((.050,.051,.054),.75,.42,.85,.05,(.52,.51,.50)),'g10':((.040,.043,.043),0,.66,.30,.9,None),'liner':((.62,.17,.035),0,.45,.15,.05,None)}\nP={ # 基色").replace("for n in PHT: P[n]=","P.update(PX)\nfor n in PHT: P[n]=")
src=src.replace("Y0,Y1,Z0,Z1=-.36,.84,-.26,.14; PXM=6000 if RES else 3400","Y0,Y1,Z0,Z1=-.15,.21,-.06,.06; PXM=16000 if RES else 9000").replace("bv.inputs[0].default_value=.0013","bv.inputs[0].default_value=.00035").replace("b2.inputs[0].default_value=.0022","b2.inputs[0].default_value=.0009")
exec(src)
