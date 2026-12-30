"""雪山基地的平面：哪里能走、地面多高、墙和门在哪、掩体摆在哪。只用 numpy、scipy、shapely，不需要 Blender。
python3 snow_plan.py → next/core/maps/snow_geo.js（碰撞盒、雪地高度场）。map_snow.py 摆场景时 import 它，两边用的是同一份数据。
坐标：x 向东、y 向北、z 向上，单位米。南面是悬崖和太阳，北面是山体。"""
import json,math,base64,os,sys
import numpy as np
from scipy.ndimage import gaussian_filter,distance_transform_edt
from shapely.geometry import box as R,Point,LineString,Polygon,MultiPolygon
from shapely.ops import unary_union
from shapely import affinity,contains_xy
W,D=128,96; CELL=.25; NX,NY=int(W/CELL)+1,int(D/CELL)+1
XX,YY=np.meshgrid(np.arange(NX)*CELL,np.arange(NY)*CELL)
REPO=os.path.abspath(os.path.dirname(os.path.abspath(__file__))+'/../../..')
COL=[]
def box(x,y,z,hx,hy,hz,r=0,mat='stone'): COL.append(dict(c=[x,y,z],h=[hx,hy,hz],yaw=math.radians(r),mat=mat))
def slab(x0,y0,x1,y1,z0,z1,mat='stone'): box((x0+x1)/2,(y0+y1)/2,(z0+z1)/2,(x1-x0)/2,(y1-y0)/2,(z1-z0)/2,0,mat)
_rs=np.random.RandomState(5); _T=_rs.rand(8,64,64).astype(np.float32)
def noise(x,y,k=0):
    xi,yi=np.floor(x).astype(int),np.floor(y).astype(int); fx,fy=x-xi,y-yi; fx=fx*fx*(3-2*fx); fy=fy*fy*(3-2*fy); t=_T[k%8]
    return (t[yi&63,xi&63]*(1-fx)+t[yi&63,(xi+1)&63]*fx)*(1-fy)+(t[(yi+1)&63,xi&63]*(1-fx)+t[(yi+1)&63,(xi+1)&63]*fx)*fy
def fbm(x,y,k=0,o=4): return sum(noise(x*2**i+7.3*i,y*2**i+3.1*i,k+i)*.5**i for i in range(o))/(2-2**(1-o))-.5

# ---------- 建筑：外框、地面、墙顶、门窗 ----------
# 门窗：(哪面墙, 起, 止, 底, 顶)，底和顶是绝对高度；T 是墙厚，墙在外框以内
T=.4
B={
 'station':dict(r=(37,4,51,17),z=2.2,top=7.0,o=[('W',8.4,11.4,2.2,5.0),('E',5.3,8.1,2.2,5.0),('N',40.8,43.6,2.2,5.0),('E',11.0,13.8,3.25,4.9),('S',40.6,47.4,2.2,6.2)]),
 'gallery':dict(r=(56,21,78,25.8),z=6.0,top=9.2,o=[('E',21.9,24.9,6.0,8.6),('S',66.0,69.4,7.0,8.4),('N',56.4,60.0,6.0,8.8)]),
 'gstair':dict(r=(56,25.4,60.4,40),z=3.5,top=9.2,o=[('N',56.8,59.6,3.5,6.2),('S',56.4,60.0,6.0,8.8)]),
 'control':dict(r=(78,34,92,43.6),z=4.0,top=10.6,o=[('N',87.0,89.7,3.5,6.2),('S',87.0,89.7,4.0,6.6),('S',79.4,84.8,8.2,9.8),('W',41.2,43.0,8.2,9.7)]),
 'boiler':dict(r=(59.6,58,74,71),z=3.5,top=8.0,o=[('S',61.4,64.1,3.5,6.1),('E',66.9,69.6,3.5,6.2),('N',62.2,64.8,4.5,6.2)]),
 'tunnel':dict(r=(57,71,74,83),z=0,top=4.6,o=[('W',77.6,81.6,-1,3.6),('E',73.4,77.4,0,3.2),('S',62.2,64.8,4.5,6.2)]),
 'hangar':dict(r=(74,66,102.4,91),z=0,top=9.4,o=[('W',73.4,77.4,0,3.2),('W',66.9,69.6,3.5,6.2),('S',92.2,100.4,0,4.7),('E',76.8,80.8,0,3.2)]),
 'garage':dict(r=(107,56,114.8,83),z=0,top=7.6,o=[('S',108.6,113.2,3.5,6.4),('W',75.2,82.2,0,3.2)]),
 'glink':dict(r=(102.4,75.2,107.4,82.2),z=0,top=4.4,o=[('W',76.8,80.8,0,3.2),('E',75.6,81.8,0,3.2)]),
}
def fp(k): return R(*B[k]['r'])
def walls(k):
    b=B[k]; x0,y0,x1,y1=b['r']; lo=min(b['z'],0)-1; hi=b['top']; m=b.get('mat','stone')
    for s in 'SNWE':
        ns=s in 'SN'; a0,a1=(x0,x1) if ns else (y0,y1)
        l0,l1={'S':(y0,y0+T),'N':(y1-T,y1),'W':(x0,x0+T),'E':(x1-T,x1)}[s]
        cut=sorted({a0,a1,*[v for o in b['o'] if o[0]==s for v in o[1:3]]})
        for a,c in zip(cut,cut[1:]):
            q=[(o[3],o[4]) for o in b['o'] if o[0]==s and o[1]<=a+.01 and o[2]>=c-.01]; z=lo
            for (p,t) in sorted(q)+[(hi,hi)]:
                if p-z>.02: slab(*((a,l0,c,l1) if ns else (l0,a,l1,c)),z,p,m)
                z=t
# ---------- 室外能走的范围 ----------
def smooth(p,a=1.4,b=2.2): return p.buffer(-a).buffer(b).buffer(a-b)
def rough(p,amp=.5,step=.8,k=0):
    """把直边变成天然的岩壁走向"""
    out=[]
    for q in (p.geoms if isinstance(p,MultiPolygon) else [p]):
        def ring(c):
            l=LineString(c); n=max(8,int(l.length/step)); P=[l.interpolate(i/n,normalized=True) for i in range(n)]; o=[]
            for i in range(n):
                a,b=P[i-1],P[(i+1)%n]; nx,ny=b.y-a.y,-(b.x-a.x); h=math.hypot(nx,ny) or 1; v=float(fbm(np.array(P[i].x*.16),np.array(P[i].y*.16),k)); o.append((P[i].x+nx/h*v*amp*2,P[i].y+ny/h*v*amp*2))
            return o
        out.append(Polygon(ring(q.exterior.coords),[ring(i.coords) for i in q.interiors]).buffer(0))
    return unary_union(out)
OPEN={ # 名字: (范围, 高度)
 'atk':(R(4,38,20,61),2.0),'cliff':(R(5.2,5.5,14.2,40).union(R(5.2,5.5,38,14.8)),2.0),
 'link':(R(39.4,16.5,45.8,46),('y',18,42,2.2,3.3)),'long':(R(50.5,4.6,78,14.8),('x',53,75,2.2,4.0)),'A':(R(76,4.6,104.6,34.4),4.0),
 'aeast':(R(103,13.4,114.6,22.6),4.0),'trench':(R(107.4,14,114.6,40),('y',36,24,3.5,4.0)),'def':(R(107,38.4,122,56.2).union(R(105,48.8,110,56.2)),3.5),
 'defmid':(R(84,43.6,103.6,57).union(R(100,48.8,107,57)),3.5),'mid':(R(44,39.6,84.2,58),3.5),'gate':(R(18,47.8,46,56.6),('x',22,42,2.0,3.5)),
 'crev':(Polygon([(44.6,56),(50.4,56),(51.2,78),(45.6,78)]),('y',59,74,3.5,.8)),'north':(R(5.6,60,15,74),('y',62,74,2.0,1.8)),
}
CUT=R(91.6,56,101,66.2)                                            # 机库前的下沉坡道，两侧是混凝土挡墙
CAVEL=LineString([(10.2,72),(12.4,79.4),(24,81.6),(36,78.6),(47,80.4),(57.6,79.6)])
CAVE=rough(unary_union([CAVEL.buffer(3.6),Point(26.5,80.4).buffer(6.6),Point(47.6,79.4).buffer(4.6)]),.7,.8,3)
PILLAR=rough(affinity.scale(Point(27,80.2).buffer(1.9),1.35,1),.35,.5,2); CAVE=CAVE.difference(PILLAR)
FP=unary_union([fp(k) for k in B])
_hard=R(84,43.6,84.6,58)                                           # 中路和防守区之间的混凝土墙
NAT=rough(smooth(unary_union([p for p,_ in OPEN.values()])),.8)
apron=unary_union([R(36,8,37.5,11.8),R(40.4,16.8,44,18.5),R(50.8,4.8,52,14.2),R(56.4,39.5,60,41),R(86.6,43,90.1,44.5),R(86.6,33,90.1,34.5),R(61,57,64.5,58.2),R(108.2,55,113.6,56.4),R(77.8,21.4,79.5,25.4),R(91.6,55,101,57)])
NAT=unary_union([NAT,apron]).difference(FP); NAT=NAT.difference(CUT.buffer(.01)).union(CUT.difference(FP))
CAVE=unary_union([CAVE,R(55.8,77.4,57.05,81.8)]).difference(fp('tunnel'))
TOWER=R(58.4,47.0,67.4,54.4)                                       # 雷达塔
WALK=unary_union([NAT,CAVE]).buffer(.02).buffer(-.02)
WALK=max(WALK.geoms,key=lambda g:g.area) if isinstance(WALK,MultiPolygon) and False else WALK
# ---------- 高度 ----------
def heightin(s): return np.full_like(XX,s) if not isinstance(s,tuple) else s[3]+(s[4]-s[3])*np.clip(((XX if s[0]=='x' else YY)-s[1])/(s[2]-s[1]),0,1)
def inside(p,pad=0): return contains_xy(p.buffer(pad) if pad else p,XX,YY)
def terrain(raw=False):
    num=np.zeros_like(XX); den=np.zeros_like(XX)
    for k,(p,s) in OPEN.items(): m=inside(p,.4).astype(float); num+=heightin(s)*m; den+=m
    c=inside(CAVE,.4).astype(float)*3; hc=2.0-1.4*np.clip((XX-12)/40,0,1); num+=hc*c; den+=c
    known=den>0; z=np.where(known,num/np.maximum(den,1e-9),0)
    i=distance_transform_edt(~known,return_distances=False,return_indices=True); z=z[i[0],i[1]]
    z=gaussian_filter(z,.9/CELL)
    z=z+.16*fbm(XX*.22,YY*.22,1)+.05*fbm(XX*.9,YY*.9,4)              # 平地也有轻微起伏
    # 雪被风吹到墙根，堆成缓坡
    edge=distance_transform_edt(inside(WALK))*CELL; bank=.42*np.exp(-edge/.55)*(.5+1.1*np.clip(fbm(XX*.3,YY*.3,6)+.5,0,1)); z=z+np.where(inside(NAT),bank,0)
    for (x,y,r,h,sx,a) in DRIFT:
        c_,s_=math.cos(math.radians(a)),math.sin(math.radians(a)); u=((XX-x)*c_+(YY-y)*s_)/(r*sx); v=(-(XX-x)*s_+(YY-y)*c_)/r; z=z+h*np.exp(-(u*u+v*v)*1.6)*(1+.5*fbm(XX*.7,YY*.7,2))
    # 沉坡、车库坡道、隧道：硬地面，直来直去
    for (r,s) in HARD: m=inside(R(*r)); z=np.where(m,heightin(s),z)
    for k,(x0,y0,x1,y1) in ((k,B[k]['r']) for k in ('station','gallery','gstair','control','boiler','hangar')): m=inside(R(x0+.1,y0+.1,x1-.1,y1-.1)); z=np.where(m,B[k]['z']-.35,z)
    return z
HARD=[((91.6,56.4,101,66.4),('y',57,66,3.5,0.0)),((107,56,114.8,83),('y',59,71,3.5,0.0)),((102.4,75.2,107.4,82.2),0.0),((57,71,74,83),('x',57,66,.7,0.0))]
DRIFT=[(66,13.4,1.5,.75,1.6,10),(33,13.6,1.6,.7,1.8,-6),(103,31.5,2.0,.9,1.3,30),(120,41,2.2,.8,1.3,0),(49.6,44.0,1.5,.6,1.4,20),(18,40.6,1.7,.7,1.3,0),(98.5,5.8,1.6,.6,2.0,0),(6.6,58.8,1.8,.6,1.2,0),(112.6,26,1.3,.5,1.8,90),(81.8,56.6,1.2,.5,1.6,0)]
# ---------- 掩体：(种类, x, y, 朝向, 长, 宽, 高, 材质, 底的高度或 None) ----------
COVER=[
 # A 停机坪
 ('crateL',83.6,19.4,8,2.3,2.2,2.5,'wood',None),('crate',85.4,20.0,-6,1.25,1.3,1.25,'wood',None),
 ('barrier',80.4,11.2,84,2.9,.62,1.1,'concrete',None),('barrier',88.4,27.8,6,2.9,.62,1.1,'concrete',None),
 ('tank',98.6,28.4,0,5.6,2.2,2.5,'metal',None),('container',99.6,8.6,78,6.06,2.44,2.59,'metal',None),
 ('rock',77.4,16.0,20,2.6,2.2,1.9,'rock',None),('genset',80.6,29.8,90,2.8,1.4,1.75,'metal',None),
 ('crate',101.6,18.6,12,1.3,1.3,1.25,'wood',None),('bags',88.6,8.0,-12,3.2,.8,1.1,'cloth',None),
 # B 地下机库
 ('snowcat',88.4,78.4,14,5.4,2.9,2.8,'metal',0),('container',80.2,86.8,3,6.06,2.44,2.59,'metal',0),('crateL',95.6,85.4,-8,2.3,2.2,2.5,'wood',0),('crate',93.6,86.0,10,1.25,1.3,1.25,'wood',0),
 ('crate',79.6,74.4,0,1.3,2.2,1.25,'wood',0),('barrels',98.8,72.4,0,1.9,1.3,1.15,'metal',0),('crate',89.6,71.6,20,1.9,1.3,1.25,'wood',0),('rack',90.4,89.6,0,7.0,1.1,2.6,'metal',0),('engine',84.6,83.0,60,2.2,1.4,1.3,'metal',0),
 # 中路
 ('container',52.6,41.6,4,6.06,2.44,2.59,'metal',None),('barrier',71.4,42.6,80,2.9,.62,1.1,'concrete',None),('bags',79.6,46.6,92,3.2,.8,1.1,'cloth',None),('crate',75.4,55.0,6,1.3,1.3,1.25,'wood',None),('crate',50.2,53.6,30,1.9,1.3,1.25,'wood',None),('rock',70.6,49.4,40,2.4,1.8,1.5,'rock',None),
 # 正门坡道
 ('truck',30.8,54.4,4,6.6,2.4,2.8,'metal',None),('barrier',25.6,50.0,86,2.9,.62,1.1,'concrete',None),('barrier',38.0,50.4,70,2.9,.62,1.1,'concrete',None),
 # 悬崖栈道和 A 大道
 ('rock',12.8,29.4,10,2.6,2.6,2.4,'rock',None),('crate',7.4,20.6,8,1.9,1.3,1.25,'wood',None),('rock',24.6,13.2,60,3.0,2.0,2.1,'rock',None),('barrier',31.6,8.0,82,2.9,.62,1.1,'concrete',None),
 ('rock',68.6,13.2,15,4.2,3.0,3.0,'rock',None),('barrier',62.4,7.0,84,2.9,.62,1.1,'concrete',None),('crate',56.2,12.6,0,1.9,1.3,1.25,'wood',None),
 # 小路、冰洞、隧道
 ('crate',44.4,31.6,4,1.3,1.9,1.25,'wood',None),('ice',17.0,83.0,30,2.0,1.6,1.7,'ice',None),('ice',39.4,75.8,-20,2.2,1.6,1.8,'ice',None),('ice',49.6,82.4,10,1.8,1.6,1.4,'ice',None),
 ('crate',62.0,74.4,0,1.3,1.3,1.25,'wood',None),('crate',70.2,80.6,0,1.9,1.3,1.25,'wood',None),
 # 锅炉房、管廊、缆车站
 ('boiler',66.6,64.8,0,4.6,2.6,2.7,'metal',3.5),('pump',61.2,68.4,90,1.8,1.1,1.2,'metal',3.5),('gondola',44.2,9.4,0,3.4,2.2,2.5,'metal',2.2),('winch',39.4,14.4,0,1.9,1.5,1.4,'metal',2.2),('crate',49.4,15.2,0,1.3,1.3,1.25,'wood',2.2),
 ('pipes',72.6,25.0,0,3.6,.6,1.1,'metal',6.0),
 # 防守方
 ('snowmob',119.4,53.6,25,2.8,1.2,1.2,'metal',None),('truck',117.6,40.8,2,6.6,2.4,2.8,'metal',None),('container',97.4,46.0,84,6.06,2.44,2.59,'metal',None),('crateL',90.0,55.6,4,1.9,1.9,2.3,'wood',None),('bags',104.6,51.0,90,3.2,.8,1.1,'cloth',None),('crate',109.0,29.0,80,1.9,1.3,1.25,'wood',None),
 ('crate',104.2,81.4,0,1.3,1.0,1.25,'wood',0),('barrels',113.2,72.0,0,1.9,1.3,1.15,'metal',0),
]
HELI=(92.4,16.4,24)                                                # 直升机：机身中心和朝向
def place(H):
    at=lambda x,y: float(H[int(round(y/CELL)),int(round(x/CELL))])
    for (k,x,y,r,l,w,h,m,z) in COVER: z=at(x,y) if z is None else z; box(x,y,z+h/2-.15,l/2,w/2,h/2+.15,r,m)
    x,y,r=HELI; z=4.0; c,s=math.cos(math.radians(r)),math.sin(math.radians(r))
    for (u,v,q,hu,hv,hz) in ((0,0,1.55,2.6,1.05,1.05),(3.1,0,1.35,.6,.8,.75),(-4.6,0,2.25,2.2,.22,.3),(-6.7,0,2.9,.45,.1,.8),(.2,1.15,.2,1.9,.1,.2),(.2,-1.15,.2,1.9,.1,.2)): box(x+u*c-v*s,y+u*s+v*c,z+q,hu,hv,hz,r,'metal')
# ---------- 楼梯、楼板、屋顶、内墙 ----------
def flight(x0,y0,x1,y1,d,z0,z1,mat='metal'):
    n=math.ceil((z1-z0)/.186); X=d[1]=='x'
    for i in range(n):
        a,b=i/n,(i+1)/n; p,q=(a,b) if d[0]=='+' else (1-b,1-a); z=z0+(z1-z0)*b
        slab(*((x0+(x1-x0)*p,y0,x0+(x1-x0)*q,y1) if X else (x0,y0+(y1-y0)*p,x1,y0+(y1-y0)*q)),max(z0-.4,z-.7),z,mat)
FLIGHTS=[(56.4,31,60,39,'-y',3.5,6.0,'stone'),(80.2,41.0,85.8,43.2,'-x',3.75,7.2,'metal'),(84.0,66.4,89.6,68.8,'-x',0,3.5,'metal'),(78.1,16.4,80.3,21.4,'+y',4.0,6.0,'metal')]
GUARD=[(74.4,70.4,84,3.5,'x'),(80.2,20.0+1.4,25.6,6.0,'y')]          # 夹层边缘的栏杆
def structure():
    for k in B: walls(k)
    slab(37,4,51,17,1.2,2.2,'stone'); slab(37,4,51,17,7.0,7.5)
    slab(56,21,78,25.8,5.4,6.0,'metal'); slab(56,21,78,25.8,9.0,9.5); slab(56,25.4,60.4,31,5.4,6.0); slab(56,25.4,60.4,40,9.0,9.5); slab(56.4,38.6,60,40,2.5,3.5)
    # 塔台：底层走廊、楼梯间、上层塔台
    slab(78,34,92,43.6,10.2,10.8); slab(78.4,34.4,86.2,40.8,3,7.2); slab(78.4,40.8,80.2,43.2,3,7.2); slab(80.2,40.6,86.2,41.0,7.2,10.2); slab(80.2,40.6,86.2,41.0,3,7.2)
    slab(86.0,34.4,86.4,41.0,3,10.2); slab(86.0,41.0,86.4,43.2,6.2,10.2); slab(90.3,34,92,43.6,3,10.2); slab(86.4,34.4,90.3,43.2,6.6,7.0)
    slab(59.6,58,74,71,2.5,3.5); slab(59.6,58,74,71,7.6,8.2); slab(57,71,74,83,4.2,4.8); slab(74,66,102.4,91,-1,0); slab(74,66,102.4,91,8.6,9.4)
    slab(107,56,114.8,83,6.9,7.6); slab(102.4,75.2,107.4,82.2,3.9,4.4)
    slab(74,66.4,84,70.4,3.3,3.5,'metal'); slab(78.0,21.4,80.2,25.6,5.7,6.0,'metal')
    for (x,y) in ((79,70.2),(83.8,70.2)): slab(x-.1,y-.1,x+.1,y+.1,0,3.3,'metal')
    for f in FLIGHTS: flight(*f)
    slab(74.4,70.36,84,70.44,3.5,4.6,'rail'); slab(80.16,21.4,80.24,25.6,6.0,7.1,'rail'); slab(78.1,25.52,80.2,25.6,6.0,7.1,'rail'); slab(84,68.8,89.6,68.88,0,3.2,'rail'); slab(80.26,16.4,80.34,21.4,4.0,6.4,'rail')
    slab(40.6,4.0,47.4,4.12,1,3.3,'metal')                              # 缆车站台的矮挡板
    slab(*TOWER.bounds,2,9.6)
    # 中路围墙：大门和小门
    for a,b in ((43.6,45.4),(49.9,55.2),(56.9,58.4)): slab(84,a,84.6,b,2.5,8.4)
    slab(84,45.4,84.6,49.9,6.9,8.4); slab(84,55.2,84.6,56.9,5.9,8.4)
    slab(91.2,56.4,91.6,66.4,-1,5.2); slab(101,56.4,101.4,66.4,-1,5.2)     # 沉坡挡墙
def rails(H):
    """天然地面的边界：看不见的护栏，只挡人；冰洞的洞壁是实心的"""
    S=[]
    for q in (WALK.geoms if isinstance(WALK,MultiPolygon) else [WALK]):
        if q.area<4: continue
        for c in (q.exterior,*q.interiors):
            P=list(LineString(c.coords).simplify(.07).coords); S+=list(zip(P,P[1:]))
    hard=unary_union([FP,_hard,CUT]).buffer(.12)
    for (a,b) in S:
        L=math.hypot(b[0]-a[0],b[1]-a[1]); 
        if L<.02: continue
        mx,my=(a[0]+b[0])/2,(a[1]+b[1])/2; nx,ny=(b[1]-a[1])/L,-(b[0]-a[0])/L
        if WALK.contains(Point(mx+nx*.05,my+ny*.05)): nx,ny=-nx,-ny     # 朝外
        if hard.contains(Point(mx,my)): continue
        ice=CAVE.buffer(.05).contains(Point(mx-nx*.1,my-ny*.1)) and not NAT.contains(Point(mx-nx*.3,my-ny*.3)); t=.45 if ice else .25
        box(mx+nx*t,my+ny*t,5.5 if not ice else 2.4,L/2+(.12 if ice else .06),t,8.5 if not ice else 4.0,math.degrees(math.atan2(b[1]-a[1],b[0]-a[0])),'ice' if ice else 'rail')
    b=CAVE.bounds; slab(b[0]-1,72.6,56.9,b[3]+1,6.0,7.5,'ice')
def cliffs(H):
    """能走的地方以外：北、东、西是往上的山，南面往下掉。只在没有 Blender 结果时用，画面做好以后换成从模型量出来的高度"""
    d=distance_transform_edt(~inside(WALK.union(FP)))*CELL; up=np.where(YY<4.8,-9.,9.); south=np.clip((5.2-YY)/1.2,0,1); g=H+np.clip(d/1.3,0,1)*(7.5+3*fbm(XX*.2,YY*.2,3)); g=g*(1-south)+south*(-12)
    return np.where(d>0,g,H)
def pack(H):
    q=np.round(H*100).astype(np.int64); p=np.zeros_like(q); p[0,0]=q[0,0]; p[0,1:]=q[0,1:]-q[0,:-1]; p[1:,0]=q[1:,0]-q[:-1,0]; p[1:,1:]=q[1:,1:]-q[1:,:-1]-q[:-1,1:]+q[:-1,:-1]
    z=np.where(p<0,-2*p-1,2*p).ravel(); out=bytearray()
    for v in z.tolist():
        while v>127: out.append(v&127|128); v>>=7
        out.append(v)
    return base64.b64encode(bytes(out)).decode()
def write(H,cols=None):
    r3=lambda l:[round(v,3) for v in l]; C=[{'c':r3(b['c']),'h':r3(b['h']),**({'yaw':round(b['yaw'],4)} if abs(b['yaw'])>1e-6 else {}),'mat':b['mat']} for b in (cols or COL)]
    outline=lambda g:[[[round(v,1) for v in p] for p in q.exterior.simplify(.25).coords] for q in (g.geoms if isinstance(g,MultiPolygon) else [g]) if q.area>3]
    with open(REPO+'/next/core/maps/snow_geo.js','w') as f:
        f.write('/* 由 next/tools/art/snow_plan.py 生成，不要手改：碰撞盒、雪地高度场（每格 0.25 米，厘米，差分压缩）、小地图轮廓 */\n')
        f.write(f'export const ground = {{ cell: {CELL}, nx: {NX}, ny: {NY}, data: \'{pack(H)}\', mats: {json.dumps([[*r,"stone"] for r,_ in HARD]+[[8,75,57,88,"ice"]])} }}\n')
        f.write('export const plan = '+json.dumps(dict(open=outline(NAT),cave=outline(CAVE),rooms={k:B[k]['r'] for k in B},tower=list(TOWER.bounds)))+'\n')
        f.write('export const colliders = [\n'+''.join(f'  {json.dumps(b)},\n' for b in C)+']\n')
    print('colliders',len(C),'bytes',os.path.getsize(REPO+'/next/core/maps/snow_geo.js'))
def build(final=None):
    H=terrain(); structure(); place(H); rails(H); G=cliffs(H) if final is None else final; return H,G
def clip():
    """能玩的范围（player clip）：雪地、冰洞、建筑占地合起来，雪地往外放 0.3 米，建筑外墙不放，不然墙根外会留一条能掉下去的缝。人、AI 和攀爬都出不去，不管站在多高的地方。南沿收到 4.25：缆车站外面是悬崖，留一条缝人会卡在下面"""
    P=WALK.buffer(.3).union(FP.buffer(-.05)).buffer(-.04).buffer(.04).simplify(.08).intersection(R(0,4.25,128,96)); f3=lambda r:[[round(x,2),round(y,2)] for x,y in list(r.coords)[:-1]]
    open(REPO+'/next/core/maps/snow_clip.js','w').write('/* 由 next/tools/art/snow_plan.py clip 生成，不要手改：能玩的范围，第一圈是外沿，其余是中间的山体。坐标 [东, 北]，米 */\nexport const clip = '+json.dumps([f3(P.exterior)]+[f3(i) for i in P.interiors if Polygon(i).area>.5])+'\n')
if __name__=='__main__':
    if 'clip' in sys.argv: clip()
    else: H,G=build(); write(G); clip()
