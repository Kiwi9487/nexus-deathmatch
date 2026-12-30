"""雪山基地：摆场景。平面、碰撞、地面高度来自 snow_plan.py；山和雪在 snow_land.py，车辆机械在 snow_props.py。
python3 map_snow.py → out/snow_raw.blend、snow_layout.json、snow_meta.json，并写回 next/core/maps/snow_geo.js"""
import os,sys; os.environ['NX_KITS']='0'
from snow_land import *
from snow_props import *
import snow_props as SP
H=P.terrain(); P.structure(); P.rails(H); COL.extend(P.COL); P.COL.clear()
FAST='fast' in sys.argv
# ---------- 材质 ----------
CB=pmat('conc_board','concrete_layers_02','conc_board'); CP=pmat('conc_panel','concrete_wall_008','conc_panel',nrm=1.4); CF=pmat('floor_conc','concrete_floor_02','conc_floor'); CD=pmat('conc_dark','concrete_wall_006','conc_dark')
RED=pmat('clad_red','box_profile_metal_sheet','clad_red',nrm=1.5); GRY=pmat('clad_grey','box_profile_metal_sheet','clad_grey',nrm=1.5); BLU=pmat('clad_blue','corrugated_iron_03','clad_blue',nrm=1.5)
GRATE=pbr('dock_grate','metal_plate',(.55,.62,.72)); PLK=pmat('floor_plank','brown_planks_03','plank_crate',(.62,.62,.62)); WHT=flat('trim_white',(.55,.56,.56),.55); TRM=flat('trim_dark',(.085,.095,.105),.5); GLS=flat('station_glass',(.05,.07,.08),.08)
T_=P.T
def side(s,l0,l1,a,c,z0,z1): return (a,l0,c,l1,z0,z1) if s in 'SN' else (l0,a,l1,c,z0,z1)
NV={'S':(0,-1,0),'N':(0,1,0),'W':(-1,0,0),'E':(1,0,0)}
def bx(name,b,mat,skip=(),dens=1,uv=2.4,bev=0):
    x0,y0,x1,y1,z0,z1=b
    if x1-x0<1e-3 or y1-y0<1e-3 or z1-z0<1e-3: return
    fs=[n for n in ((1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1)) if n not in skip]; return cube(name,(x0+x1)/2,(y0+y1)/2,(z0+z1)/2,(x1-x0)/2,(y1-y0)/2,(z1-z0)/2,mat,dens,uv,faces=None if bev else fs,bev=bev)
STY={ # 外墙（从下到上的分段：到多高、什么材质），内墙
 'station':([(3.0,CB),(99,RED)],GRY),'gallery':([(6.0,CB),(6.9,GRY),(99,RED)],GRY),'gstair':([(99,CB)],CP),'control':([(6.9,CB),(99,RED)],CP),'boiler':([(4.6,CB),(99,GRY)],CP),
 'tunnel':([(99,CB)],CD),'hangar':([(5.4,CB),(99,GRY)],CP),'garage':([(4.6,CB),(99,BLU)],CP),'glink':([(99,CB)],CD)}
def shellof(k):
    b=P.B[k]; x0,y0,x1,y1=b['r']; x1-=.03*(k=='glink'); lo=min(b['z'],0)-1; top=b['top']+(.25 if k!='tunnel' else 0); bands,inn=STY[k]; h=T_/2
    for s in 'SNWE':
        ns=s in 'SN'; a0,a1=(x0,x1) if ns else (y0,y1); n=NV[s]; ne=tuple(-v for v in n)
        ol,il={'S':((y0,y0+h),(y0+h,y0+T_)),'N':((y1-h,y1),(y1-T_,y1-h)),'W':((x0,x0+h),(x0+h,x0+T_)),'E':((x1-h,x1),(x1-T_,x1-h))}[s]
        ops=[o for o in b['o'] if o[0]==s]; cut=sorted({a0,a1,*[v for o in ops for v in o[1:3]]})
        for a,c in zip(cut,cut[1:]):
            q=[(o[3],o[4]) for o in ops if o[1]<=a+.01 and o[2]>=c-.01]; z=lo
            aa=a if ns or a>a0 else a+h; cc=c if ns or c<a1 else c-h; ai=a if a>a0 else a+h; ci=c if c<a1 else c-h
            for (p,t) in sorted(q)+[(top,top)]:
                if p-z>.02:
                    u=z
                    for (e,m) in bands:
                        e=min(e,p)
                        if e-u>.01: bx('wall_o',side(s,*ol,aa,cc,u,e),m,skip=(ne,)); u=e
                    if ci-ai>.02: bx('wall_i',side(s,*il,ai,ci,max(z,b['z']-.4),min(p,b['top'])),inn,skip=(n,),dens=.8)
                z=t
        for o in ops: frame(s,ol,il,*o[1:],big=o[2]-o[1]>4)
        # 外墙脚线、分段处的压条
        if k not in ('tunnel','glink'):
            f=ol[0] if s in 'SW' else ol[1]; g=(f-.03,f+.0) if s in 'SW' else (f,f+.03)
            for (e,_) in bands[:-1]:
                for a,c in zip(cut,cut[1:]):
                    if not any(o[1]<=a+.01 and o[2]>=c-.01 and o[3]<e+.05 and o[4]>e-.05 for o in ops): bx('beam_tr',side(s,*g,a,c,e-.05,e+.05),TRM,dens=.3)
    for (x,y) in ((x0,y0),(x1,y0),(x0,y1),(x1,y1)):        # 转角包边
        if k in ('station','gallery','control','boiler','garage'): bx('beam_c',(x-.05,y-.05,x+.05,y+.05,bands[0][0] if k!='gallery' else 6.0,top),TRM,dens=.4)
def frame(s,ol,il,a,c,p,t,big=False):
    lo,hi=min(ol[0],il[0])-.035,max(ol[1],il[1])+.035; w=.12 if big else .07; m=YEL if big and p<1 else TRM
    if t-p>7: return
    bx('beam_f',side(s,lo,hi,a-.02,a+w*.45,p,t),m,dens=.5); bx('beam_f',side(s,lo,hi,c-w*.45,c+.02,p,t),m,dens=.5); bx('beam_f',side(s,lo,hi,a-.02,c+.02,t-w*.45,t+.03),m,dens=.5)
    if p>2.4 and t-p<2.2: bx('beam_f',side(s,lo-.04,hi+.04,a-.02,c+.02,p-.04,p+.03),m,dens=.5)
for k in P.B: shellof(k)
# ---------- 屋顶、雪、檐口 ----------
def roof(k,over=.3,snow=.42,r=None,ceil=None,z=None,ice='SNWE',big=.8):
    x0,y0,x1,y1=r or P.B[k]['r']; z=P.B[k]['top'] if z is None else z; bx('roof',(x0-over,y0-over,x1+over,y1+over,z+.02,z+.26),TRM,dens=.35); cushion(x0-over,y0-over,x1+over,y1+over,z+.26,snow,cell=.45)
    if ceil: bx('roof_i',(x0+T_-.05,y0+T_-.05,x1-T_+.05,y1-T_+.05,z-.06,z),ceil,skip=((0,0,1),),dens=.6)
    for s in ice:
        e={'S':(x0,y0-over-.02,x1,y0-over-.02),'N':(x0,y1+over+.02,x1,y1+over+.02),'W':(x0-over-.02,y0,x0-over-.02,y1),'E':(x1+over+.02,y0,x1+over+.02,y1)}[s]; eave(*e,z+.06,1.8,big)
roof('station',ceil=GRY,ice='SNE'); roof('gallery',ceil=GRY,ice='SN',r=(56,21,78,25.8)); roof('gstair',ceil=CP,r=(56,25.8,60.4,40),ice='WE'); roof('control',over=.55,snow=.5,ceil=CP); roof('boiler',ceil=CP,ice='SW'); roof('hangar',over=.2,snow=.9,ceil=GRY,ice='S',big=1.1); roof('garage',ceil=GRY,ice='SW')
for k,m in (('tunnel',CD),('glink',CD)): x0,y0,x1,y1=P.B[k]['r']; bx('roof_i',(x0+.3,y0+.3,x1-.3,y1-.3,P.B[k]['top']-.4,P.B[k]['top']-.3),m,skip=((0,0,1),),dens=.7)
# ---------- 楼板 ----------
def floor(x0,y0,x1,y1,z,mat,uv=2.4,dens=1.,name='floor'): bx(name,(x0,y0,x1,y1,z-.04,z),mat,skip=((0,0,-1),),dens=dens,uv=uv)
floor(37.2,4.2,50.8,16.8,2.2,CF); floor(56.2,21.2,77.9,25.7,6.0,GRATE,1.2); floor(56.3,25.7,60.1,31,6.0,CF); floor(56.2,38.6,60.2,39.9,3.5,CF); floor(78.3,34.3,86.05,41.0,7.2,PLK); floor(78.3,41.0,80.2,43.3,7.2,PLK); floor(59.8,58.2,73.8,70.8,3.5,CF); floor(74.2,66.2,102.2,90.8,0,CF)
def indoor(x,y,x0,y0,x1,y1):
    """贴墙的一列顶点取往里半米处的高度：正好落在墙线上时，高度场给的是墙外雪坡的高度"""
    return map_coordinates(H,[np.clip(y,y0+.5,y1-.5)/P.CELL,np.clip(x,x0+.5,x1-.5)/P.CELL],order=1)+.012      # 比墙脚的顶面高一点，免得两层叠在一起闪
def hfloor(x0,y0,x1,y1,mat): # 跟着高度场走的地面：隧道、车库
    cx,cy=np.meshgrid((np.arange(P.NX-1)+.5)*P.CELL,(np.arange(P.NY-1)+.5)*P.CELL); V,F_=grid(H,(cx>x0)&(cx<x1)&(cy>y0)&(cy<y1),P.CELL); V[:,2]=indoor(V[:,0],V[:,1],x0,y0,x1,y1); o=obj('floor_h',V,F_,mat); o.data.uv_layers[0].data.foreach_set('uv',(V[F_.ravel()][:,:2]/2.4).astype(np.float32).ravel()); reduce(o,.12)
hfloor(56.9,71,74.1,83,CF); hfloor(107.1,56,114.7,83,CF); hfloor(102.3,75.2,107.4,82.2,CF)
# 塔台底层走廊
bx('floor',(86.4,34.4,90.3,43.2,3.4,4.0),CF,skip=((0,0,-1),)) if False else None
hx=[]; 
V,F_=grid(H,(np.add.outer(np.zeros(P.NY-1),(np.arange(P.NX-1)+.5)*P.CELL)>86.2)&(np.add.outer(np.zeros(P.NY-1),(np.arange(P.NX-1)+.5)*P.CELL)<90.5)&(np.add.outer((np.arange(P.NY-1)+.5)*P.CELL,np.zeros(P.NX-1))>33.9)&(np.add.outer((np.arange(P.NY-1)+.5)*P.CELL,np.zeros(P.NX-1))<43.7),P.CELL)
V[:,2]=np.interp(V[:,1],[36,42],[4.0,3.5])+.003; o=obj('floor_h',V,F_,CF); o.data.uv_layers[0].data.foreach_set('uv',(V[F_.ravel()][:,:2]/2.4).astype(np.float32).ravel()); reduce(o,.15)
# 塔台内墙、楼梯间、夹层
bx('wall_in',(86.0,34.4,86.4,41.0,3,7.0),CB); bx('wall_in',(86.0,34.4,86.4,41.0,7.0,10.2),CP); bx('wall_in',(86.0,41.0,86.4,43.2,6.2,10.2),CP); bx('wall_in',(90.3,34.4,90.5,43.2,3,7),CP); bx('wall_in',(80.2,40.6,86.0,41.0,3,7.2),CP); bx('wall_in',(80.2,40.6,86.0,40.8,7.2,10.2),CP); bx('ceil_in',(86.4,34.4,90.3,43.2,6.6,7.0),CP); bx('wall_in',(78.4,40.8,80.2,43.2,3.5,7.16),CP)
def steps(x0,y0,x1,y1,d,z0,z1,mat,solid=True):
    n=math.ceil((z1-z0)/.186); X=d[1]=='x'
    for i in range(n):
        p,q=(i/n,(i+1)/n) if d[0]=='+' else (1-(i+1)/n,1-i/n); z=z0+(z1-z0)*(i+1)/n; r=(x0+(x1-x0)*p,y0,x0+(x1-x0)*q,y1) if X else (x0,y0+(y1-y0)*p,x1,y0+(y1-y0)*q)
        bx('step',(*r,(z0-.3 if solid else z-.05),z),mat,skip=((0,0,-1),) if solid else (),dens=.8); w=.045; e=(r[2]-w,r[1],r[2]+.012,r[3]) if d=='-x' else (r[0]-.012,r[1],r[0]+w,r[3]) if d=='+x' else (r[0],r[1]-.012,r[2],r[1]+w) if d=='+y' else (r[0],r[3]-w,r[2],r[3]+.012); bx('step_n',(*e,z-.05,z+.006),YEL,dens=.4)
    if not solid:
        for s in (0,1):
            a,b=((x0,y0 if s==0 else y1),(x1,y0 if s==0 else y1)) if X else ((x0 if s==0 else x1,y0),(x0 if s==0 else x1,y1)); 
            if d[0]=='-': a,b=b,a
            for h in (1.02,.55): pipe(a[0],a[1],z0+.2+h,b[0],b[1],z1+h,.02,STEEL)
            for i in range(5): t=i/4; x,y=a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t; z=z0+.15+(z1-z0-.1)*t; pipe(x,y,z-.1,x,y,z+1.04,.02,STEEL)
            L=math.hypot(b[0]-a[0],b[1]-a[1]); cx,cy=(a[0]+b[0])/2,(a[1]+b[1])/2; o=cube('beam_st',0,0,0,math.hypot(L,z1-z0)/2,.025,.11,STEEL,dens=.4); an=math.atan2(z1-z0,L); o.matrix_world=Matrix.Translation((cx,cy,(z0+z1)/2-.06))@Matrix.Rotation(math.atan2(b[1]-a[1],b[0]-a[0]),4,'Z')@Matrix.Rotation(-an,4,'Y')
for (x0,y0,x1,y1,d,z0,z1,m) in P.FLIGHTS: steps(x0,y0,x1,y1,d,z0,z1,CF if m=='stone' else GRATE,m=='stone')
def plat(x0,y0,x1,y1,z,legs=()):
    cx,cy,hx,hy=(x0+x1)/2,(y0+y1)/2,(x1-x0)/2,(y1-y0)/2; cube('dock',cx,cy,z-.025,hx,hy,.025,GRATE,.8,1.2)
    for s in (-1,1): cube('beam',cx+s*(hx-.04),cy,z-.14,.04,hy,.1,STEEL,.4); cube('beam',cx,cy+s*(hy-.04),z-.14,hx-.08,.04,.1,STEEL,.4)
    n=max(2,round(max(hx,hy)*2/1.2))
    for i in range(1,n): t=-1+2*i/n; cube('beam',cx+(t*hx if hx>hy else 0),cy+(0 if hx>hy else t*hy),z-.12,*((.025,hy-.08) if hx>hy else (hx-.08,.025)),.07,STEEL,.3)
    for (x,y,b) in legs: cube('beam',x,y,(b+z-.2)/2,.08,.08,(z-.2-b)/2,STEEL,.5); cube('beam',x,y,b+.02,.16,.16,.02,STEEL,.3)
def hand(pts,kick=True):
    for p,q in zip(pts,pts[1:]):
        a,b=Vector(p),Vector(q); L=(b-a).length; c=(a+b)/2; r=math.degrees(math.atan2(b.y-a.y,b.x-a.x))
        for h in (1.08,.72,.36): pipe(*(a+Vector((0,0,h))),*(b+Vector((0,0,h))),.021 if h>1 else .013,STEEL)
        k=max(1,round(L/1.25))
        for i in range(k+1): d=a.lerp(b,i/k); pipe(*d,*(d+Vector((0,0,1.08))),.022,STEEL)
        if kick: cube('beam',c.x,c.y,c.z+.06,L/2,.006,.06,YEL,.4,r=r)
plat(74.4,66.4,84,70.4,3.5,[(79,70.2,0),(83.8,70.2,0),(83.8,66.7,0)]); hand([(74.4,70.36,3.5),(84,70.36,3.5)]); plat(78.02,21.4,80.2,25.6,6.0,[(80.05,21.55,3.7),(80.05,25.4,3.7)]); hand([(80.16,21.4,6),(80.16,25.5,6),(78.1,25.5,6)])
# ---------- 中路围墙和大门 ----------
for a,b in ((43.6,45.4),(49.9,55.2),(56.9,58.4)): bx('wall_m',(84,a,84.6,b,2.5,8.4),CB)
bx('wall_m',(84,45.4,84.6,49.9,6.9,8.4),CB,dens=.9); bx('wall_m',(84,55.2,84.6,56.9,5.9,8.4),CB); bx('roof',(83.9,43.6,84.7,58.4,8.4,8.52),TRM); cushion(83.9,43.6,84.7,58.4,8.52,.32); eave(83.86,44,83.86,58,8.42,2,.6); eave(84.74,44,84.74,58,8.42,2,.6)
for y in (44.4,50.6,54.4,57.6): bx('beam_b',(83.78,y-.22,84.82,y+.22,2.6,8.4),CB,dens=.7)       # 扶壁
for (a,b,t) in ((45.4,49.9,6.9),(55.2,56.9,5.9)): frame('W',(84,84.3),(84.3,84.6),a,b,3.3,t,big=b-a>4)
bx('beam',(83.80,43.9,83.92,51.6,6.96,7.10),STEEL); bx('dock_gate',(83.80,50.0,83.92,53.6,3.62,6.92),RED,bev=.01,uv=2.4); [bx('beam',(83.74,50.0,83.80,53.6,z,z+.1),STEEL,dens=.3) for z in (3.7,5.2,6.8)]
# 沉坡挡墙和栏杆
for x0,x1 in ((91.2,91.6),(101,101.4)): bx('wall_m',(x0,56.4,x1,66,-1,5.2),CB); bx('beam',(x0-.06,56.4,x1+.06,66,5.2,5.3),CB,dens=.5); cushion(x0-.06,56.4,x1+.06,66,5.3,.2,over=.02,cell=.25)
# 雷达塔
x0,y0,x1,y1=P.TOWER.bounds; bx('wall_t',(x0,y0,x1,y1,2.6,6.4),CB); bx('wall_t',(x0+.0,y0+.0,x1-.0,y1-.0,6.4,9.6),RED); bx('beam_tr',(x0-.04,y0-.04,x1+.04,y1+.04,6.34,6.46),TRM); roof('t',r=(x0,y0,x1,y1),z=9.6,over=.45,snow=.4,big=.9)
for x,y in ((x0,y0),(x1,y0),(x0,y1),(x1,y1)): bx('beam_c',(x-.07,y-.07,x+.07,y+.07,2.6,9.62),TRM)
SP.radar((x0+x1)/2,(y0+y1)/2,9.9,WHT)
# ---------- 山、雪、岩 ----------
ground(H); mountain(H); rocks(); cliffs(H); backfill(); hill(); cave(H)
SP.setup(globals()); SP.dress()
import snow_more; snow_more.rooms(globals())
flush()
import snow_fin; snow_fin.finish(globals(),H)
