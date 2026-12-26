"""货运港口：60 x 46 米。南侧码头面海，中央车库式仓库，两侧集装箱堆场，北侧装卸平台。"""
from mapkit import *
load(F); load(A)
random.seed(11)
W,D=60,46
QUAY=pbr('ground_quay','concrete_floor_worn_001',(1.05,1.0,.92)); PLATE=pbr('metal_plate','metal_plate_02',(.9,.9,.9))
RED=paint('paint_red',(.40,.135,.10)); BLUE=paint('paint_blue',(.13,.225,.315)); TEALP=paint('paint_teal',(.145,.31,.29)); OCH=paint('paint_ochre',(.56,.375,.145)); GREY=paint('paint_grey',(.47,.47,.44)); CRANE=paint('paint_crane',None,(1.05,.92,.75),base='paint_ochre'); HULL=paint('paint_hull',None,(.55,.62,.72),base='paint_blue'); BOOT=paint('paint_boot',None,(.75,.7,.7),base='paint_red'); SHIPW=flat('ship_white',(.72,.72,.69),.5)
P=[RED,BLUE,TEALP,OCH,GREY]
# ----- 地面与水 -----
plane('g_yard',-9,8.2,W+9,D,0,ASP,4); plane('g_quay',0,.6,W,7.6,0,QUAY,3)
cube('kerb_rail',W/2,7.9,-.02,W/2,.32,.02,CWL,uv=2)
for y in (7.75,8.05): cube('kerb_r2',W/2,y,-.004,W/2,.035,.012,STEEL,dens=.4)
cube('kerb_edge',W/2,.3,-.35,W/2,.32,.40,CWL,uv=2,bev=.03,dens=.8); cube('back_quay',W/2,.02,-2.4,W/2,.05,1.8,CWL,uv=2,dens=.4); box(W/2,D/2+2,-.5,W/2+4,D/2+2,.5,0,'concrete')      # 南边齐着岸线，朝海里打的子弹不会停在水面上空
WAT=flat('water',(.02,.05,.06),.08); w=poly('water',[(-160,-220,-2.4),(220,-220,-2.4),(220,.05,-2.4),(-160,.05,-2.4)],[(0,1,2,3)],WAT,.01,8)
for x in range(4,60,7):       # 系船柱与轮胎护舷
    lathe('bollard',x,.75,0,[(.24,0),(.24,.06),(.15,.10),(.14,.32),(.24,.40),(.25,.47),(.17,.53),(0,.54)],YEL if x%2 else STEEL,16,.5); box(x,.75,.27,.17,.17,.27,0,'metal')
    prop('old_tyre',x+3,-.02,-.9,0,s=1.3,col=False)
box(W/2,.0,20,W/2,.12,20.4,0,'rail')     # 看不见的护栏，防止掉海；不挡子弹，也踩不上去
# ----- 北：红砖库房 -----
NOPIER.clear()
facade(F,'N',D,0,[['WL','S','G','WM','G','WM','D','WM','G','WM','G','S','WL','S','WM','WL'],['WL','W2']*9+['WL','WL'] ,['W2','WM']*10],piers=2)
facade(F,'W',0,16,[['WL','S','D','WL','G','S','WM','WL','S'],['WL','WM']*5],piers=2)
facade(F,'E',W,22,[['S','WL','D','WL','S','WM','S','WL'],['WM','WL']*4,['W2','WM']*4],piers=2)
# ----- 装卸平台 -----
DZ=1.05
def dock(x0,y0,x1,y1,z=DZ):
    cube('dock',(x0+x1)/2,(y0+y1)/2,z/2-.02,(x1-x0)/2,(y1-y0)/2,z/2+.02,CWL,dens=1,uv=2,bev=.02); box((x0+x1)/2,(y0+y1)/2,z/2,(x1-x0)/2,(y1-y0)/2,z/2,0,'concrete')
    cube('dockedge',(x0+x1)/2,y0,z-.05,(x1-x0)/2,.035,.05,YEL,dens=.5)
dock(9,39,51,46)
RUB=bpy.data.materials['rubber']
for x in (14,20,27,33,40,46): cube('bump',x,38.93,.62,.12,.09,.22,RUB,dens=.4,bev=.02)
ramp(4.2,42.5,1,0,7,4.8,DZ,CWL); ramp(55.8,42.5,-1,0,7,4.8,DZ,CWL)      # 和月台同宽，贴着墙，不留坑
stairs(30,39-6*.32,0,1,3.4,6,DZ/6,.32,CWL,cm='concrete'); stairs(17,39-6*.32,0,1,2.0,6,DZ/6,.32,CWL,cm='concrete'); stairs(43,39-6*.32,0,1,2.0,6,DZ/6,.32,CWL,cm='concrete')
CAN=pbr('canopy_iron','worn_corrugated_iron',(.75,.95,.95))
cube('canopy',30,42.6,5.05,21,3.4,.03,CAN,dens=.5,uv=1.6); cube('canbeam',30,39.3,4.95,21,.06,.11,STEEL,dens=.3)
for x in range(10,51,8):
    cube('canpost',x,39.3,DZ+1.9,.07,.07,1.95,STEEL,dens=.4); box(x,39.3,DZ+1.9,.08,.08,1.95,0,'metal'); cube('canarm',x,42.6,4.9,.05,3.3,.08,STEEL,dens=.3)
# ----- 中央仓库（两层高，南北各一个大门，东西拱门） -----
X0,X1,Y0,Y1=21,36,14,26
def hall(rows,z,dado):
    for sd,ln,st,row in rows: shell(sd,ln,st,row,z,None,1.0 if z==0 else .6,dado)
hall((('W',X1,Y0,['WL','ARCH','WL','ARCH']),('E',X0,Y0,['ARCH','WL','ARCH','WL']),('S',Y1,X0,['WL','WL','ARCH','ARCH','WL']),('N',Y0,X0,['WL','ARCH','ARCH','WL','WL'])),0,False)
hall((('W',X1,Y0,['WL','ARCH','WL','WL']),('E',X0,Y0,['WL','ARCH','WL','WL']),('S',Y1,X0,['WL']*5),('N',Y0,X0,['WL']*5)),3,False)
t=.4
for z in (0,3):
    a=(('E',X1-t,Y0,['S','ARCH','S','ARCH'] if z==0 else ['WB','ARCH','WB','WB']),('W',X0+t,Y0,['ARCH','S','ARCH','S'] if z==0 else ['WB','ARCH','WB','WB']),('N',Y1-t,X0,['S','S','ARCH','ARCH','S'] if z==0 else ['WB']*5),('S',Y0+t,X0,['S','ARCH','ARCH','S','S'] if z==0 else ['WB']*5))
    for r in a: shell(*r,z=z,mat='wash',dado=False,dens=.9 if z==0 else .5)
for (x,y,r) in ((X0,Y0,0),(X1,Y0,90),(X1,Y1,180),(X0,Y1,270)):
    for z in (0,3): put(F,'wall_pier_corner_01',T(x,y,z,r+90),None,.6)
    put(F,'crown_pier_corner_01',T(x,y,6,r+90),None,.4)
for sd,ln,st,n in (('W',X1,Y0,4),('E',X0,Y0,4),('S',Y1,X0,5),('N',Y0,X0,5)):
    for i in range(n):
        bay(F,sd,ln,st+3*i,6,'crown_standard_standard_01',(),None,None,.4); bay(F,sd,ln,st+3*i,2.925,'cornice01_standard_standard_01',(),None,None,.4)
        if i:
            q=st+3*i
            for z in (0,3): put(F,'wall_pier_standard_01',{'N':T(q,ln,z,0),'S':T(q,ln,z,180),'E':T(ln,q,z,-90),'W':T(ln,q,z,90)}[sd],None,.5)
def wallcol(side,ln,st,row,up=()):   # 拱门处留 2.3 米宽的通道；up 是二楼也开门洞的那几段
    ns=side in 'NS'; o=.2 if side in 'NE' else -.2
    def seg(c,q,z0,z1,h): px,py=(c+q,ln+o) if ns else (ln+o,c+q); box(px,py,(z0+z1)/2,*((h,.2) if ns else (.2,h)),(z1-z0)/2,0,'brick')
    for i,k in enumerate(row):
        c=st+3*i+1.5; top=3 if i in up else 6
        if k!='ARCH': seg(c,0,0,top,1.5)
        else: seg(c,0,2.6,top,1.5); [seg(c,q,0,2.6,.18) for q in (-1.32,1.32)]
        if i in up: seg(c,0,5.6,6,1.5); [seg(c,q,3,5.6,.18) for q in (-1.32,1.32)]
wallcol('W',X1,Y0,['WL','ARCH','WL','ARCH'],(1,)); wallcol('E',X0,Y0,['ARCH','WL','ARCH','WL'],(1,)); wallcol('S',Y1,X0,['WL','WL','ARCH','ARCH','WL']); wallcol('N',Y0,X0,['WL','ARCH','ARCH','WL','WL'])
plane('g_hall',X0+.05,Y0+.05,X1-.05,Y1-.05,.015,HAN,3)
for (a,b,c,e) in ((X0,Y0,X1,16.2),(X0,18.6,X1,21.4),(X0,23.8,X1,Y1),(X0,16.2,X0+1.6,23.8),(X1-1.6,16.2,X1,23.8)): cube('roof',(a+c)/2,(b+e)/2,6.2,(c-a)/2,(e-b)/2,.09,CWL,dens=.5,uv=2)
for y in (17.4,22.6):
    for i in range(12): cube('bar',X0+2.0+i*1.0,y,6.24,.018,1.2,.025,STEEL,dens=.2)
for x in (24,27,30,33):
    cube('beam',x,20,5.9,.08,5.6,.14,STEEL,dens=.4)
    for i in range(6): pipe(x,15+i*1.9,5.2,x,15.95+i*1.9,5.8,.03,STEEL); pipe(x,15.95+i*1.9,5.8,x,16.9+i*1.9,5.2,.03,STEEL)
    cube('beam',x,20,5.2,.06,5.6,.06,STEEL,dens=.3)
prop('overhead_crane',28.2,20,3.35,90,s=.88,col=False,dens=.3)
# 二楼：西、北、东三面的钢平台，西侧有楼梯，东西各有一座天桥通到集装箱顶
MZ=3.0; TOP=2.59; WX0,WX1,WY0,WY1=X0+.42,X1-.42,Y0+.42,Y1-.42; AX,BX,CY=24.2,33.0,23.7
deck(WX0,WY0,AX,WY1,MZ,PLATE); deck(AX,CY,BX,WY1,MZ,PLATE); deck(BX,WY0,WX1,WY1,MZ,PLATE); deck(AX,22.42,25.6,CY,MZ,PLATE)
flight(24.9,17.49,0,1,1.36,0,MZ,PLATE)
for (x,y) in ((AX-.08,15.6),(AX-.08,19.6),(AX-.08,CY+.08),(27.1,CY+.08),(30.0,CY+.08),(BX+.08,CY+.08),(BX+.08,19.6),(BX+.08,15.6)): cube('canpost',x,y,MZ/2-.13,.07,.07,MZ/2-.13,STEEL,dens=.6); cube('canpost',x,y,.02,.15,.15,.02,STEEL,dens=.3); box(x,y,MZ/2,.08,.08,MZ/2,0,'metal')
guard((AX,WY0,MZ),(AX,18.6,MZ),BLUE); guard((AX,18.6,MZ),(AX,22.42,MZ)); guard((25.6,22.42,MZ),(25.6,CY,MZ)); guard((25.6,CY,MZ),(27.6,CY,MZ)); guard((27.6,CY,MZ),(30.2,CY,MZ),OCH); guard((30.2,CY,MZ),(BX,CY,MZ)); guard((BX,CY,MZ),(BX,21.2,MZ)); guard((BX,21.2,MZ),(BX,18.0,MZ),BLUE); guard((BX,18.0,MZ),(BX,WY0,MZ))
crates(34.9,24.8,MZ,90,[2,1]); crates(22.1,15.2,MZ,0,[2,1]); prop('Barrel_02',21.9,24.9,MZ,30,mat='metal',shrink=.03); prop('Barrel_02',22.5,25.1,MZ,70,mat='metal',shrink=.03); prop('industrial_pastic_container',34.9,15.1,MZ,85,mat='wood'); prop('utility_box_01',31.0,25.3,MZ,0,mat='metal')
def gantry(x0,x1,y0,y1):
    deck(x0,y0,x1,y1,MZ,PLATE)
    for y in (y0,y1): guard((x0,y,MZ),(x1,y,MZ))
    for y in (y0+.08,y1-.08): cube('canpost',(x0+x1)/2,y,MZ/2-.13,.07,.07,MZ/2-.13,STEEL,dens=.6); cube('canpost',(x0+x1)/2,y,.02,.15,.15,.02,STEEL,dens=.3); box((x0+x1)/2,y,MZ/2,.08,.08,MZ/2,0,'metal')
gantry(17.62,X0+.02,17.7,19.3); gantry(X1-.02,40.17,17.7,19.3)
for x in (17.42,40.37): cube('step',x,18.5,TOP+.11,.2,.75,.11,PLATE,dens=.6,uv=1.2,bev=.008); box(x,18.5,TOP+.1,.2,.75,.1,0,'metal')
flight(16.4,26.09,0,-1,1.36,0,TOP,PLATE); flight(44.75,24.28,0,-1,1.36,0,TOP,PLATE)
crates(16.3,16.8,TOP,0,[2]); crates(42.6,18.3,TOP,0,[1]); prop('plastic_container',16.0,20.6,TOP,8,mat='wood')
for yy in (14.62,25.38): cube('beam_rail',28.5,yy,4.98,7.1,.12,.12,STEEL,dens=.3)
# 仓库里的货架和货物
crates(22.6,24.7,.015,90,[3,2]); crates(33.6,15.6,.015,90,[2,1]); crates(28.6,19.6,.015,20,[2,2]); crates(34.4,21.2,.015,0,[1])
prop('industrial_pastic_container',24.6,16.0,.015,12,mat='wood'); prop('industrial_pastic_container',25.2,15.8,.015,-8,mat='wood'); prop('portable_generator',21.9,18.7,.015,95,s=1.15,mat='metal'); prop('hand_truck',30.4,25.1,.015,200,col=False)
for (x,y) in ((26.2,24.8),(26.8,25.1),(26.5,24.3)): prop('Barrel_02',x,y,.015,random.uniform(0,360),mat='metal',shrink=.03)
# ----- 集装箱堆场 -----
C=[ # x,y,旋转,颜色,层数
 # 西堆场
 (5.2,13.2,0,1,2),(12.6,12.4,90,0,1),(4.6,19.6,90,3,1),(9.6,22.0,0,2,2),(16.4,19.0,90,1,1),(4.2,27.6,90,0,2),(11.2,28.4,0,4,1),(17.0,29.8,8,3,1),(8.6,36.0,0,1,1),(16.2,35.0,0,2,1),
 # 东堆场
 (41.2,12.6,90,3,1),(48.4,13.0,0,0,2),(55.6,14.6,90,2,2),(43.2,19.0,0,1,1),(51.6,20.6,90,4,1),(41.0,27.2,90,0,2),(47.4,27.6,0,2,1),(55.0,28.6,90,3,1),(47.6,36.2,0,1,1),(54.2,35.4,-6,0,1),
 # 码头和月台：错开摆，截断从头看到尾的直线
 (12.4,3.7,90,3,1),(47.0,5.6,90,2,1),(20.2,43.7,0,0,1,DZ),(37.5,41.25,0,3,1,DZ),
 # 北侧中段
 (28.6,31.6,4,4,1)]
CM={}
for (x,y,r,c,n,*z) in C:
    for k in range(n): CM[(x,y,k)]=container(x,y,r+(random.uniform(-1.5,1.5) if k else 0),2.6*k+(z[0] if z else 0),P[(c+k*2)%5])
# 边界：叠放三层的集装箱墙
for x,y1 in ((-3.4,17),(63.6,23)): cube('back_wall',x,(y1+.6)/2,4.2,.15,(y1-.6)/2,4.2,CWL,uv=2,dens=.4)      # 集装箱缝里看出去也有墙
container(-1.3,15.8,90,0,P[4]); container(-1.3,15.8,90,2.6,P[1]); container(-1.3,15.8,90,5.2,P[2]); container(61.4,20.4,0,5.2,P[4])
for i in range(2):
    for k in range(3):
        container(-1.3,3.3+i*6.2+(.2 if k%2 else 0),90,2.6*k,P[(i*2+k)%5]); container(61.3,3.3+i*6.2,90,2.6*k,P[(i+k*2+1)%5])
for k in range(3): container(61.3,16.0,90,2.6*k,P[(k+3)%5]); 
for k in range(2): container(61.4,20.4,0,2.6*k,P[(k+1)%5])
# ----- 码头门式起重机 -----
gx0,gx1,gy0,gy1=25.5,35.5,2.0,11.2
for x in (gx0,gx1):
    for y in (gy0,gy1): cube('crane',x,y,6.6,.32,.32,6.0,CRANE,dens=.4,uv=2.3,bev=.03); cube('crane_foot',x,y,.34,.75,.5,.34,CRANE,dens=.7,uv=2.3,bev=.04); box(x,y,3.2,.34,.34,3.2,0,'metal'); box(x,y,.34,.75,.5,.34,0,'metal')
    cube('crane',x,(gy0+gy1)/2,3.6,.18,(gy1-gy0)/2,.2,CRANE,dens=.3,uv=2.3); cube('crane',x,(gy0+gy1)/2,12.4,.3,(gy1-gy0)/2+.3,.4,CRANE,dens=.2,uv=2.3)
    pipe(x,gy0,3.8,x,(gy0+gy1)/2,12.0,.1,CRANE); pipe(x,gy1,3.8,x,(gy0+gy1)/2,12.0,.1,CRANE)
for y in (gy0,gy1): cube('crane',(gx0+gx1)/2,y,12.4,5,.3,.4,CRANE,dens=.2,uv=2.3)
for x in (29.4,31.6):
    cube('crane',x,-2,13.4,.22,19,.45,CRANE,dens=.15,uv=2.3)
    for i in range(12): pipe(x,-20+i*3.2,13.8,x,-18.4+i*3.2,15.4,.05,CRANE); pipe(x,-18.4+i*3.2,15.4,x,-16.8+i*3.2,13.8,.05,CRANE)
    pipe(x,-19,15.4,x,16,15.4,.07,CRANE)
cube('crane_cab',30.5,-.5,12.0,1.0,1.2,1.0,SHIPW,dens=.2,bev=.05); cube('crane_win',30.5,-1.72,12.1,.85,.03,.6,DARK,dens=.1)
for y in (-9.0,): 
    for dx in (-.4,.4): pipe(30.5+dx,y,13.0,30.5+dx,y,5.6,.03,STEEL)
M=container(30.5,-9.0,0,2.95,RED,col=False)
# ----- 停靠的货轮 -----
YC,HB=-8.35,6.65           # 船体中线、半宽
def hull(x,z):             # 船艏前倾、上宽下窄，往后渐渐变直
    t=max(0,min(1,(x-(34.0+(4.8-z)*.52))/(9.5+(4.8-z)*1.1))); return HB*(math.sin(t*math.pi/2)**.82 if t>0 else 0)
def side(name,zs,mat,x1=78,n=26):
    V=[];F=[]
    for z in zs:
        x0=34.0+(4.8-z)*.52
        for sgn in (1,-1):
            for i in range(n+1): k=(i/n)**1.7; x=x0+(x1-x0)*k; V.append((x,YC+sgn*hull(x,z),z))
    m=n+1
    for j in range(len(zs)-1):
        for q in (0,1):
            for i in range(n): a=(2*j+q)*m+i; c=(2*j+2+q)*m+i; F.append((a,a+1,c+1,c) if q else (a,c,c+1,a+1))
    o=poly(name,V,F,mat,.4,2.3)
    uv=o.data.uv_layers.active.data; A=[0]*len(V)            # 贴图沿船壳的弧长铺，锈迹竖直往下淌
    for r in range(0,len(V),m):
        for i in range(n-1,-1,-1): A[r+i]=A[r+i+1]+math.hypot(V[r+i+1][0]-V[r+i][0],V[r+i+1][1]-V[r+i][1])
    K={tuple(round(c,4) for c in v):A[i] for i,v in enumerate(V)}
    for f in o.data.polygons:
        f.use_smooth=True
        for l in f.loop_indices: c=o.data.vertices[o.data.loops[l].vertex_index].co; uv[l].uv=(K[tuple(round(q,4) for q in c)]/2.3,c.z/2.3)
    return o
side('ship_boot',(-3.6,-2.7,-1.9),BOOT); side('ship_hull',(-1.9,-.6,.9,2.4,3.7,4.8),HULL)
DK=[34.6+(78-34.6)*(i/18)**1.6 for i in range(19)]
poly('ship_deck',[(x,YC+hull(x,4.0),4.0) for x in DK]+[(x,YC-hull(x,4.0),4.0) for x in DK],[(i,i+1,19+i+1,19+i) for i in range(18)],PLATE,.1,2)
RX=[34.2,34.9,36.0,37.6,39.6,42.0,45.0]+list(range(48,79,3))
for sg in (1,-1):
    for a,b in zip(RX,RX[1:]): rail((a,YC+sg*(hull(a,4.8)-.05),4.8),(b,YC+sg*(hull(b,4.8)-.05),4.8),1.0,SHIPW,bars=0,col=False)
for sg in (1,):            # 锚和锚链孔
    x=37.9; y=YC+sg*hull(x,3.1); lathe('hawse',x,y,3.1,[(.0,-.05),(.34,-.05),(.36,.05),(0,.05)],DARK,12,.3); cube('anchor',x+.1,y+.12,2.35,.07,.07,.62,DARK,dens=.4); cube('anchor',x+.1,y+.14,1.76,.52,.08,.11,DARK,dens=.4,bev=.03)
cube('ship_sup',66,-8,9.0,5,5.2,5.0,SHIPW,dens=.12,uv=3); cube('ship_sup',66,-8,15.0,3.6,6.4,1.4,SHIPW,dens=.12); cube('ship_win',66,-1.58,15.2,3.3,.03,.5,DARK,dens=.05); cube('ship_win',62.37,-8,15.2,.03,5.8,.5,DARK,dens=.05)
for k in range(4): cube('ship_win',61.0,-8,5.8+k*2.2,.04,4.4,.32,DARK,dens=.05)
cube('ship_fun',69,-8,17.6,1.2,1.6,2.0,RED,dens=.1)
for (x,k) in ((49,0),(49,1),(56,0),(43.5,0)): container(x,-7.0,0,4.1+2.6*k,P[(int(x)+k)%5],col=False); container(x,-10.2,0,4.1+2.6*k,P[(int(x)+k+2)%5],col=False)
for x in (47,58): pipe(x,-1.7,4.2,x-3,.75,.45,.022,RUB)
decal('decal_ship',stencil('decal_ship','NORDKAP',1024,192,(232,228,216),140),T(50.4,-1.692,3.0,180),4.4,.82)
# ----- 码头与场地道具 -----
def drum(x,y,r=0,s=1):      # 电缆盘
    M=T(x,y,.75*s,r)@Matrix.Rotation(math.pi/2,4,'X')
    for o in (lathe('drum',0,0,-.45*s,[(0,0),(.74*s,0),(.74*s,.08*s),(0,.08*s)],WOOD,24,.5),lathe('drum',0,0,.37*s,[(0,0),(.74*s,0),(.74*s,.08*s),(0,.08*s)],WOOD,24,.5),lathe('drum',0,0,-.38*s,[(.45*s,0),(.45*s,.76*s)],RUB,24,.5)): o.matrix_world=M@Matrix.Translation(o.location)
    box(x,y,.75*s,.7*s,.44*s,.75*s,r,'wood')
WOOD=pbr('plank_wood','brown_planks_03',(1,1,1))
drum(8.2,4.6,15); drum(10.0,5.0,-20,.85); drum(50.5,5.2,80)
def pallet(x,y,z,r,n=1):
    for k in range(n):
        M=T(x,y,z+k*.145,r+random.uniform(-4,4))
        for i in range(6): o=cube('pallet',0,0,0,.055,.5,.011,WOOD,dens=.4); o.matrix_world=M@Matrix.Translation((-.52+i*.208,0,.133))
        for i in range(3): o=cube('pallet',0,0,0,.6,.045,.05,WOOD,dens=.3); o.matrix_world=M@Matrix.Translation((0,-.44+i*.44,.06))
    box(x,y,z+n*.0725,.6,.5,n*.0725,r,'wood')
pallet(18.6,4.6,0,10,3); pallet(22.4,34.4,0,30,5); pallet(38.6,33.4,0,-15,4); pallet(12.8,42.6,DZ,5,2); pallet(47.2,43.4,DZ,85,6)
for i in range(3):
    for j in range(2): cube('sack',18.35+i*.27,4.4+j*.42,.52,.13,.2,.08,CWL,dens=.4,bev=.05)
crates(14.6,3.8,0,0,[2,1]); crates(21.6,4.4,0,30,[2,2]); crates(39.2,4.6,0,0,[3,2]); crates(43.4,3.2,0,-15,[2,1]); crates(56.6,5.0,0,90,[2,2]); crates(26.4,43.8,DZ,90,[3,2]); crates(33.6,44.4,DZ,0,[2,1]); crates(40.0,44.6,DZ,90,[2,2])
for (x,y,r) in ((19.6,11.4,86),(19.7,13.3,92),(37.8,17.4,88),(37.9,23.0,93),(24.6,29.0,0),(33.2,28.6,4)): prop('concrete_road_barrier',x,y,0,r,mat='concrete',shrink=.04,dens=.8,s=1.4)
for (x,y,r) in ((30.0,10.4,3),(8.6,9.6,-4),(50.4,9.4,6),(22.4,9.0,92),(38.4,9.0,88)): prop('concrete_road_barrier_02',x,y,0,r,mat='concrete',shrink=.03,dens=.8,s=1.1)
for (x,y,k) in ((1.0,16.6,0),(1.6,17.2,1),(.95,17.6,2),(13.8,25.4,1),(14.5,25.7,0),(47.3,24.4,2),(48.0,24.7,1),(58.6,24.6,0),(58.9,25.4,1),(37.0,11.6,2),(20.2,27.4,1),(20.0,28.2,0),(12.0,45.2,3),(12.7,45.3,3)):
    prop(['barrel_03','Barrel_01','Barrel_02','Barrel_02'][k],x,y,DZ if y>39 else 0,random.uniform(0,360),mat='metal',shrink=.03)
prop('covered_car',22.6,37.0-.6,0,172,mat='cloth',shrink=.12,dens=.8)
prop('small_lpg_tank',37.2,24.8,0,0,mat='metal'); prop('small_lpg_tank',37.55,25.2,0,80,mat='metal'); prop('propane_tank',58.9,31.0,0,0,mat='metal',s=1.3); prop('portable_generator',10.2,16.0,0,20,s=1.2,mat='metal')
prop('utility_box_01',31.6,45.6,DZ,0,mat='metal'); prop('utility_box_02',32.7,45.6,DZ,0,mat='metal'); prop('utility_box_02',.45,34.6,0,90,mat='metal')
prop('ocean_buoy',2.6,5.2,0,20,mat='metal',shrink=.12); prop('ocean_buoy',3.9,6.0,0,140,s=.9,mat='metal',shrink=.12)
prop('trashbag',59.2,40.2,0,30,mat='cloth',shrink=.08); prop('metal_trash_can',58.9,39.2,0,-60,mat='metal',shrink=.1); prop('old_tyre',2.6,31.8,0,0,col=False); prop('old_tyre',2.7,31.7,.2,40,col=False); prop('old_tyre',1.6,32.2,.0,80,col=False)
for (x,y) in ((27.0,38.2),(51.6,37.6)): prop('hand_truck',x,y,0,150,col=False)
for y in (44.2,45.0): prop('industrial_pastic_container',14.4,y,DZ,random.uniform(-9,9),mat='wood'); prop('plastic_container',15.3,y,DZ,random.uniform(-9,9),mat='wood')
# 墙面
AC=list(load('exterior_aircon_unit')); RD=list(load('rollershutter_door'))
for (sd,ln,p,z) in (('N',D,4.6,3.4),('N',D,33.2,3.4),('E',W,33.4,3.4),('W',0,27.0,3.4)): on(sd,ln,p,z,'exterior_aircon_unit',[AC[0]])
for sd,ln,p in (('N',D,6),('N',D,18.0),('N',D,30),('N',D,42.0),('N',D,54),('W',0,22),('W',0,34),('E',W,28),('E',W,40)): on(sd,ln,p,3.3 if sd=='N' else 2.4,'street_lamp_02',s=.8,off=.1)
on('N',14,28.4,3.0,'security_camera_01',s=1.1,off=.08); on('W',36,20,3.0,'security_camera_01',s=1.1,off=.08)
on('N',D,28.4,1.2+DZ,'power_box_01'); on('W',0,18.4,1.1,'power_box_01'); on('W',36.0,15.4,1.1,'power_box_01')
prop('lifebuoy',21.0-.12,17.9+.6,1.35,90,col=False); 
for (x,y,h) in ((.12,28.05,6.1),(12.05,45.88,9.2),(48.05,45.88,9.2),(59.88,34.05,9.2)):
    pipe(x,y,.15,x,y,h,.05,flat('zinc',(.42,.45,.46),.42,.85) if 'zinc' not in bpy.data.materials else bpy.data.materials['zinc'])
    for z in (.5,2.4,4.6,6.0): pipe(x,y,z,x,y,z+.05,.062,STEEL)
# 高杆灯
LAMPS=[(28.7,24.6,2.72,34,(1,.74,.45)),(34.3,19.4,2.72,34,(1,.74,.45)),(28.5,22.6,4.6,60,(1,.74,.45)),(28.5,15.8,4.6,60,(1,.74,.45)),(18,43.4,4.5,45,(1,.74,.45)),(42,43.4,4.5,45,(1,.74,.45)),(30,43.4,4.5,45,(1,.74,.45))]
HL=flat('lampshade',(.05,.09,.08),.4)
for (x,y,z,_,_) in LAMPS:
    lathe('lamp',x,y,z+.02,[(.05,.30),(.09,.26),(.27,.04),(.28,0)],HL,16,.3); ball('bulb',(x,y,z+.06),.06,BULB,.05); pipe(x,y,z+.3,x,y,z+.02+.1 if z<3 else min(z+1.2,5.0 if y>39 else 5.9),.012,RUB)
for (x,y) in ((1.4,9.2),(58.6,9.2)):
    pipe(x,y,0,x,y,10,.09,STEEL); cube('mast',x,y,10.1,.9,.06,.06,STEEL,dens=.2); box(x,y,2,.12,.12,2,0,'metal')
    for dx in (-.7,0,.7): cube('mast',x+dx,y-.12,9.9,.22,.08,.16,STEEL,dens=.2)
# 远景：防波堤、灯塔、远处吊机与城区剪影
HAZE=flat('haze_far',(.34,.40,.46),1); HAZ2=flat('haze_near',(.20,.235,.26),1)
cube('far',-20,-150,-1.2,70,3,1.8,HAZ2,dens=.002); lathe('far_light',44,-150,.4,[(2,0),(1.5,9),(2.1,9.1),(2.1,9.6),(1.1,9.7),(1.1,12),(0,13.4)],SHIPW,14,.005)
for i,(x,h) in enumerate(((-120,26),(-104,30),(-60,28))):
    for dx in (0,7): cube('far',x+dx,-190,h/2,.8,.8,h/2,HAZE,dens=.002)
    cube('far',x+3.5,-190,h,14,1,1,HAZE,dens=.002); pipe(x+3.5,-190,h+8,x+17,-190,h,.35,HAZE)
random.seed(4)
for i in range(60):
    x=-150+i*6; h=random.uniform(5,16)*(1.3 if 20<i<34 else 1); cube('far',x,-214,h/2-1,random.uniform(2,3.6),3,h/2+1,HAZE,dens=.002)
decal('decal_n1',stencil('decal_n1','NEXUS',1024,256,(236,226,204),250),CM[(5.2,13.2,1)]@Matrix.Translation((-.4,-1.232,1.45)),4.0,1.0)
decal('decal_n2',stencil('decal_n2','HARBOR 07',1024,192,(236,226,204),160),T(28.5,13.60,4.95+.05,0) if False else CM[(48.4,13.0,1)]@Matrix.Translation((0,-1.232,1.45)),4.6,.86)
decal('decal_a',stencil('decal_a','A1',256,256,(240,200,70),190),T(36.012,20,2.45,90)@Matrix.Translation((0,-.09,.2)),.55,.55)
SP=[(3.0,10.4,0),(2.2,24.0,0),(2.4,37.6,0),(14.2,16.6,0),(20.2,40.8,0),(30.0,41.6,0),(45.6,41.2,0),(57.6,37.4,0),(57.8,10.8,0),(44.2,16.0,0),(50.2,24.6,0),(33.0,7.0,0),(16.8,6.6,0),(30.4,17.4,0),(33.4,24.2,0),(13.4,33.0,0),(43.0,30.4,0),(49.8,31.0,0)]
finish('harbor',[W,D],SP,'qwantani_late_afternoon_puresky',222,24,sun=(9.5,(1,.76,.50)),sky=1.15,skymax=3.5,lamps=LAMPS,navY=3.1,spawnY=1.3,start=[33-30,-(7-23)],pose=[30,7])
