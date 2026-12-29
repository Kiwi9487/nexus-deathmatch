"""货运港口的远景：靠泊的货轮、东西两侧的集装箱码头、北面的城区和山、对岸的城市、防波堤、跨海大桥、海上的船。"""
from vistakit import *
import sys
random.seed(21); rs=random.Random(5); W,D=60,46; SEA=-2.4
COL=[(.50,.13,.09),(.10,.22,.36),(.10,.30,.27),(.58,.36,.10),(.55,.55,.52),(.62,.60,.55),(.14,.15,.17),(.44,.09,.08),(.13,.34,.20)]
CRANE=(.12,.24,.38); RED=(.52,.12,.08)
# ----- 靠泊的货轮（近景，会往码头上投影子）-----
group('near')
NC=8.35; T,half=ship(34.0,92,6.65,SEA,4.0,(.10,.17,.27),at=(0,-NC),fore=.8,d=2.2)
for s in (1,-1): railing([T(x,s*(half(x,4.0+.8*max(0,1-(x-34)/7.5)**.6)-.12),4.0+.85*max(0,1-(x-34)/7.5)**.6) for x in (35.2,36.4,38,40,42.5,46,50,54,58,62,66,70,74,78,82,86,91)])
for s in (1,-1): x=39.2; p=T(x,s*(half(x,2.6)+.10),2.6); lathe(p-V3(0,0,.3),[(.0,0),(.45,0),(.45,.6),(0,.6)],'steel',(.05,.05,.05),12,.4); beam(p+V3(.05,s*.12,.1),p+V3(.05,s*.12,-1.0),.16,tint=(.09,.09,.09)); beam(p+V3(-.55,s*.14,-1.0),p+V3(.65,s*.14,-1.0),.2,tint=(.09,.09,.09))
boxes(46.5,-NC-5.1,4.55,2,4,lambda i,j: [3,3,2,3][j] if i else [2,2,2,1][j],0,COL,rs,d=1.5); boxes(72.2,-NC-5.1,4.55,1,4,lambda i,j: [2,3,3,2][j],0,COL,rs)
for x in (45.8,59.0,71.6): obox(T(x,0,4.3),(.25,5.6,.35),0,'steel',(.36,.16,.1),.6,skip=''); [beam(T(x,s*5.4,4.2),T(x,s*5.4,8.2),.28,tint=(.7,.68,.62)) for s in (-1,1)]
def deckcrane(x):      # 甲板吊
    lathe(T(x,0,4),[(1.0,0),(1.0,7.5),(1.35,7.6),(1.35,8.4),(0,8.6)],'steel',(.85,.82,.74),14,.8); obox(T(x,0,13.4),(1.4,1.2,1.1),0,'deckhouse',(.92,.9,.84),.8,skip=''); truss(T(x+1.2,0,12.6),T(x+15,0,17.4),(0,0,1.1),(0,1.2,0),9,.16,(.85,.82,.74)); beam(T(x,0,14.4),T(x+14.6,0,18.4),.06,tint=(.1,.1,.1))
deckcrane(65.2)
tower_block(T,84,-4.6,4.6,4.0,4.0,4,0); obox(T(89.4,0,14),(1.5,1.8,3.2),0,'steel',(.10,.17,.27),.6); obox(T(89.4,0,16.2),(1.55,1.85,.5),0,'steel',(.9,.9,.88),.4,skip='')
obox(T(37.6,0,5.2),(1.3,1.6,.45),0,'steel',(.36,.16,.1),.5); [lathe(T(38.4+k*2.2,s*1.7,4.0),[(.28,0),(.28,.8),(.4,.85),(0,.95)],'steel',(.12,.12,.12),10,.3) for k in (0,1) for s in (-1,1)]; beam(T(36.6,0,4.7),T(36.6,0,10.5),.22,tint=(.85,.82,.74))
def rope(a,b,sag,w=.034):
    a,b=np.array(a,float),np.array(b,float); P=[a+(b-a)*i/14-V3(0,0,sag*4*(i/14)*(1-i/14)) for i in range(15)]; t=norm(b-a); u=norm(np.cross(t,UP)); v=np.cross(u,t)
    grid([[p+u*w*math.cos(q)+v*w*math.sin(q) for p in P] for q in np.linspace(0,2*math.pi,8)],'concrete',(.62,.52,.36),1,smooth=True,scale=.12)
rope(T(40.2,half(40.2,4.2),4.7),(32,.75,.45),.5); rope(T(40.6,half(40.6,4.2),4.7),(39,.75,.45),.12); rope(T(61,6.55,4.1),(46,.75,.45),.7); rope(T(62,6.55,4.1),(53,.75,.45),.4)
group('far')
# ----- 陆地：码头面、岸壁、堆场 -----
dens(.5)
face([(-430,.0,-.06),(0,.0,-.06),(0,46,-.06),(-430,46,-.06)],'quay',(.8,.8,.8),.3); face([(60,.0,-.06),(430,.0,-.06),(430,46,-.06),(60,46,-.06)],'quay',(.8,.8,.8),.3); face([(-430,46,-.06),(430,46,-.06),(430,120,-.06),(-430,120,-.06)],'quay',(.62,.62,.62),.2)
for a,b in ((-430,0),(60,430)):
    wall((a,0),(b,0),SEA-1.2,.35,'concrete',(.8,.78,.72),.6); obox(((a+b)/2,.3,.17),((b-a)/2,.3,.18),0,'concrete',(.95,.92,.86),.5)
    for x in range(int(a)+4,int(b),8): lathe((x,.8,0),[(.25,0),(.16,.1),(.15,.35),(.26,.45),(0,.55)],'steel',(.7,.48,.08),8,.2); obox((x+4,-.18,-.9),(.45,.2,.75),0,'steel',(.04,.04,.04),.2,skip='')
def yard(x0,x1,y0,rows,hmax,seed,L=12.19):
    q=random.Random(seed); n=int((x1-x0)/12.6); H=[[max(1,min(hmax,int(q.gauss(hmax*.75,1.1)))) if q.random()<.93 else 0 for _ in range(rows)] for _ in range(n)]; boxes(x0,y0,-.05,n,rows,lambda i,j:H[i][j],0,COL,q,L)
dens(1)
yard(-55,-6,12,6,4,1); yard(-55,-6,32,5,5,2); yard(-190,-62,14,6,4,3); yard(-190,-62,34,6,5,4); yard(-330,-198,16,8,4,5)
yard(68,118,22,6,4,6); yard(126,240,18,7,4,7); yard(126,240,40,5,5,8); yard(-120,-8,54,6,4,9); yard(250,330,20,8,4,10)
for (x,y,s) in ((-30,20,17),(-100,22,18),(-150,42,18),(92,30,18),(170,27,20)): straddle(x,y,0,math.pi/2*0,s if False else 15,18.5 if y<60 else 16)
hook=[sts(-44,3.2,0,0,CRANE,46,False,.35),sts(-92,3.2,0,0,CRANE,46,False,.75),sts(-168,3.2,0,0,RED,46,True,.5,1),sts(-215,3.2,0,0,RED,46,False,.6,0),sts(128,3.2,0,0,CRANE,46,True,.5,1),sts(176,3.2,0,0,CRANE,46,False,.7,0),sts(226,3.2,0,0,CRANE,46,False,.4,0)]
c=hook[1]; [beam(c+V3(a,b,-.4),V3(c[0]+a,c[1]+b,17.0),.05,tint=(.1,.1,.1)) for a in (-2,2) for b in (-1,1)]; obox((c[0],c[1],16.8),(6.1,1.2,.25),0,'steel',(.65,.42,.08),.4,skip=''); boxes(c[0]-6.1,c[1]-1.2,13.95,1,1,lambda i,j:1,0,[COL[0]],rs)
# 西侧泊位的集装箱大船
T2,h2=ship(-238,-58,15,SEA,9.5,(.40,.08,.06),at=(0,-19.5),fore=3.5,n=30,d=.8)
q=random.Random(3)
for k in range(9):
    x=-216+k*14.6; 
    if k==6: continue
    ny=9 if k>1 else 5+2*k; boxes(x,-19.5-ny*1.28,10.6,1,ny,lambda i,j,k=k:[3,4,5,5,5,4,4,4,4][k]+q.randint(-1,1),0,COL,q); obox(T2(x-.7,0,12),(.3,12.5,3),0,'steel',(.6,.6,.58),.3)
tower_block(T2,-122.4,-13,13,5.4,9.5,8,0,wing=2.2); obox(T2(-75,0,20),(4.5,4,10),0,'deckhouse',(.93,.92,.88),.6); obox(T2(-75,0,32),(3,3,3),0,'steel',(.40,.08,.06),.4)
for m in ((-22,30),(-75,29.5),(-140,31),(72,18),(122,34),(200,36),(-22,50),(100,52)): mast(*m,0,30)
# 东侧：筒仓、油罐、大仓库
for i in range(6):
    for j in range(2): silo(98+i*8.2,58+j*8.2,0,4.0,31)
obox((118,62,36.5),(27,3,2.4),0,'shed',(.75,.75,.72),.8); obox((92,62,21),(3.4,4.5,21),0,'concrete',(.86,.83,.76),.8); beam((92,62,38),(40,75,4),2.2,2.4,'shed',(.7,.7,.66),.6)
for (x,y,r,h) in ((168,66,11,14),(194,68,11,14),(180,90,9,12),(204,92,9,12),(224,70,12,15)): tank(x,y,0,r,h)
def hangar(x,y,w,d,h,tint,yaw=0):
    R=rot(yaw); K=[V3(x,y,0)+R@V3(a*w/2,b*d/2,0) for a,b in ((-1,-1),(1,-1),(1,1),(-1,1))]; [wall(K[i],K[(i+1)%4],0,h,'shed',tint,.8) for i in range(4)]; tiled(K,h,yaw,w,d,.18,rs,'shed',tuple(c*.8 for c in tint),det=0,over=.3,wl='shed',wt=tint)
    for i in range(int(w/9)): p=V3(x,y,0)+R@V3(-w/2+5+i*9,-d/2-.06,2.4); obox(p,(1.9,.05,2.4),yaw,'steel',(.30,.33,.35),.4)
hangar(20,66,64,22,9,(.42,.52,.58)); hangar(-34,82,48,24,10,(.72,.70,.64)); hangar(88,86,40,24,9,(.62,.32,.24)); hangar(270,70,90,30,12,(.7,.7,.66))
# ----- 北面城区：沿坡而上 -----
def H(x,y):
    y=np.asarray(y,float); x=np.asarray(x,float); t=np.clip((y-120)/520,0,1); m=1-np.exp(-((x-60)/420)**2)*.35
    return np.where(y<118,-.4,t**1.35*150*m*(.62+.75*fbm(x,y,3,5,1/210.))+np.clip((y-120)/60,0,1)*(fbm(x,y,4,3,1/60.)-.5)*5-.4*np.clip(1-(y-118)/10,0,1))
gz=lambda x,y: float(H(np.array(x),np.array(y)))
dens(.4); terrain(H,(30,60),np.concatenate([np.linspace(58,300,26),np.geomspace(315,830,22)]),np.linspace(-.12,math.pi+.12,96),tint=lambda x,y,z:(1-.6*float(np.clip((400-y)/160,0,1)*np.clip((330-abs(x-30))/90,0,1)),1.0,.95),d=.16,skip=lambda x,y,z:y<112)
dens(1); used=[]
def free(x,y,r):
    if any((x-a)**2+(y-b)**2<(r+c)**2 for a,b,c in used): return False
    used.append((x,y,r)); return True
for (x,y,w,d,f,st,t) in ((-28,136,24,18,17,'tower',(1,1,1)),(4,152,21,21,25,'tower',(1,1,1)),(38,140,24,18,14,'office',(.95,.88,.78)),(66,158,18,18,21,'office',(.72,.74,.76)),(96,138,24,15,13,'flats',(.95,.86,.72)),(-66,150,24,15,14,'flats',(.88,.90,.92)),(-104,140,30,14,11,'panel',(1.05,1,.94)),(132,150,30,14,12,'panel',(1.05,.98,.9)),(-140,160,24,15,15,'flats',(1,.82,.66)),(172,164,24,15,14,'flats',(.92,.92,.9)),(20,186,18,18,30,'tower',(1,1,1)),(-46,192,24,14,18,'office',(.85,.83,.8)),(84,196,24,14,20,'flats',(.96,.93,.88))):
    free(x,y,w*.75); z=gz(x,y); building(x,y,z,w,d,rs.uniform(-.12,.12),f,st,t,rs=rs)
    if st in('tower','office') and f>16: building(x,y,z+FL[st][1]*f+.5,w*.6,d*.6,0,3,st,t,rs=rs,sink=0)
stack(-78,112,0,3.4,72); stack(150,118,0,3.0,64); stack(162,118,0,3.0,64)
for i in range(420):      # 街区
    y=random.uniform(122,430); x=random.uniform(-300,360); r=11
    if not free(x,y,r*.92): continue
    far=(y-120)/300; z=gz(x,y); w=random.choice((12,15,18,24)); d=random.choice((9,12,12)); st=random.choices(('stuccoA','stuccoB','brick','flats','panel'),(4,3,2,3,2.5))[0]; f=max(2,int(random.gauss(6-3*far,1.8))); t=random.choice(((.95,.86,.70),(.92,.78,.60),(.88,.86,.82),(.80,.58,.46),(.97,.92,.84),(.75,.77,.78))) if st!='brick' else (random.uniform(.7,1),)*3
    building(x,y,z,w,d,random.choice((0,math.pi/2))+random.uniform(-.2,.2),f,st,t,roof=random.choice(('flat','hip','gable')) if f<7 and st!='panel' else 'flat',det=1 if y<230 else 0,rs=rs,side='stuccoC' if 'stucco' in st else None,sink=5)
for i in range(1500):
    x=random.uniform(-430,480); y=random.uniform(118,560)
    if y<430 and any((x-a)**2+(y-b)**2<(c*.62)**2 for a,b,c in used): continue
    if fbm(x,y,9,3,1/90.)<.47: continue
    tree(random.choice(('broad','broad','fir','broad')),x,y,gz(x,y)-.3,random.uniform(.9,1.7),(random.uniform(.8,1.1),random.uniform(.85,1.1),.8))
# ----- 南面：防波堤、灯塔、航标 -----
riprap([(-120,-128),(-60,-140),(10,-146),(52,-142)],9,SEA-1.5,1.0); lighthouse(48,-142,1.4,15); riprap([(92,-128),(140,-150),(230,-164)],9,SEA-1.5,1.0); lathe((95,-129,1),[(1.1,0),(.8,6),(1.2,6.1),(1.2,6.6),(.5,6.7),(.5,8),(0,8.6)],'steel',(.08,.32,.17),14,.6)
for i in range(8): pier_lamp(-110+i*20,-129.5-1.9*i if i<4 else -139-.9*(i-3),1.7,5)
# ----- 对岸：山、城市、码头 -----
SH=lambda x: -250-34*np.sin(np.asarray(x)*.0062+.6)-16*np.sin(np.asarray(x)*.019)
def H2(x,y):
    x=np.asarray(x,float); y=np.asarray(y,float); t=SH(x)-y; r=np.clip((t-90)/430,0,1); m=.25+1.0*fbm(x,y,12,5,1/240.)+.55*np.exp(-((x+190)/150)**2)
    return np.where(t<0,np.maximum(-6,-2.6+t*.4),np.minimum(1.6,t*.5-1.0)+r**1.25*150*m+np.clip(t/60,0,1)*(fbm(x,y,14,3,1/50.)-.5)*4)
g2=lambda x,y: float(H2(np.array(x),np.array(y)))
dens(.4); terrain(H2,(20,30),np.concatenate([np.linspace(225,520,40),np.geomspace(535,860,18)]),np.linspace(math.pi+.05,2*math.pi-.05,130),tint=lambda x,y,z:(1-.6*float(np.clip((230-(SH(x)-y))/110,0,1)*np.clip((330-abs(x-30))/110,0,1)),1.0,.98),d=.14,skip=lambda x,y,z:z<-5)
for i in range(60):       # 岸壁
    a,b=-420+i*14,-420+(i+1)*14; ya,yb=float(SH(a))+2.2,float(SH(b))+2.2; wall((b,yb),(a,ya),SEA-1,1.7,'concrete',(.8,.76,.7),.3); face([(a,ya,1.7),(a,ya-14,1.7),(b,yb-14,1.7),(b,yb,1.7)],'quay',(.8,.8,.8),.3)
dens(.8); used=[]
for i in range(46):       # 滨水一排
    x=-300+i*14+random.uniform(-2,2); 
    if -190<x<-120: continue
    y=float(SH(x))-22; st=random.choice(('stuccoA','stuccoB','brick','office','flats','stuccoA')); f=random.randint(3,7) if st!='office' else random.randint(5,9); free(x,y,8); building(x,y,1.5,12 if st!='stuccoB' else 12,12,random.uniform(-.06,.06),f,st,random.choice(((.95,.86,.70),(.92,.76,.58),(.88,.86,.82),(.80,.56,.44),(.97,.92,.84))) if st!='brick' else (1,.95,.9),roof=random.choice(('flat','hip','gable','hip')) if f<7 else 'flat',det=1,rs=rs,shop=random.random()<.5 and 'stucco' in st,sink=2)
for i in range(46):       # 高楼群
    x=random.gauss(70,95); y=float(SH(x))-random.uniform(52,170)
    if not free(x,y,15): continue
    st=random.choices(('tower','office','flats'),(4,3,2))[0]; pk=math.exp(-((x-80)/80)**2); f=int((9+24*pk*random.uniform(.6,1.25))); w=random.choice((18,21,24)); z=max(1,g2(x,y)); t=random.choice(((.95,.9,.82),(.75,.78,.82),(.88,.80,.70),(1,1,1))); yw=random.uniform(-.4,.4); building(x,y,z,w,random.choice((15,18,21)),yw,f,st,t,rs=rs,sink=6)
    if f>16 and random.random()<.6: zt=z+FL[st][1]*f; building(x,y,zt,w*.62,11,yw,random.randint(3,6),st,t,rs=rs,sink=0); beam((x,y,zt+12),(x,y,zt+34),.4,tint=(.5,.5,.5))
for i in range(520):
    x=random.uniform(-360,400); y=float(SH(x))-random.uniform(42,330)
    if not free(x,y,8.6): continue
    z=g2(x,y); st=random.choices(('stuccoA','stuccoB','flats','panel','brick'),(5,3,2,2,1))[0]; far=float(SH(x))-y; building(x,y,max(1,z),random.choice((12,12,15,18)),random.choice((9,12)),random.uniform(-.5,.5),max(2,int(random.gauss(5.5-far/90,1.4))),st,random.choice(((.95,.86,.70),(.92,.76,.58),(.88,.86,.82),(.80,.58,.46),(.97,.92,.84),(.93,.80,.66))),roof=random.choice(('hip','gable','flat')),det=0,rs=rs,sink=6)
for i in range(1700):
    x=random.uniform(-420,460); y=float(SH(x))-random.uniform(36,420)
    if any((x-a)**2+(y-b)**2<(c*.6)**2 for a,b,c in used) or fbm(x,y,19,3,1/80.)<.46: continue
    tree(random.choice(('broad','broad','fir')),x,y,g2(x,y)-.3,random.uniform(1.0,1.8),(random.uniform(.8,1.1),random.uniform(.85,1.1),.8))
for x,up in ((-182,0),(-158,1),(-132,0)): dens(.6); sts(x,float(SH(x))-1,1.7,math.pi,RED if x<-150 else CRANE,40,bool(up),.5,0)      # 对岸也有码头
q=random.Random(8); [boxes(-196+k*26,float(SH(-196+k*26+12))-46,1.7,2,7,lambda i,j:q.randint(2,5),0,COL,q,d=.4) for k in range(3)]
# ----- 跨海大桥 -----
dens(.6); B0,B1=V3(330,40,0),V3(150,-330,0); bd=norm(B1-B0); bs=V3(-bd[1],bd[0],0); BL=np.linalg.norm(B1-B0); dk=lambda s: B0+bd*s+V3(0,0,26-((s-BL/2)/(BL/2))**2*8); by=math.atan2(bd[1],bd[0]); WHT=(.86,.85,.82)
for i in range(24): a,b=dk(BL*i/24),dk(BL*(i+1)/24); beam(a,b,13,1.8,'concrete',(.8,.79,.75),.4); [beam(a+bs*s*6.6+V3(0,0,1.5),b+bs*s*6.6+V3(0,0,1.5),.12,1.0,tint=(.6,.62,.62)) for s in (-1,1)]
for s in (.02,.12,.21,.79,.88,.98): p=dk(BL*s); [beam((p[0]+bs[0]*e,p[1]+bs[1]*e,SEA-1),(p[0]+bs[0]*e,p[1]+bs[1]*e,p[2]),2.2,2.6,'concrete',WHT,.4) for e in (-4,4)]
for s in (.32,.68):
    p=dk(BL*s); t=p+V3(0,0,62); [ (beam(V3(p[0],p[1],SEA-1)+bs*e*7.5,p+bs*e*8.6,3.2,4,'concrete',WHT,.5),beam(p+bs*e*8.6,t+bs*e*2.2,2.6,3.4,'concrete',WHT,.5)) for e in (-1,1)]; beam(t-bs*3,t+bs*3,3,4,'concrete',WHT,.4,caps=True); beam(p-bs*8.6-V3(0,0,2.4),p+bs*8.6-V3(0,0,2.4),2.4,3,'concrete',WHT,.4)
    for e in (-1,1):
        for k in range(1,9):
            for g in (-1,1): beam(t-V3(0,0,k*2.2)+bs*e*(2.2+k*.22),dk(np.clip(BL*s+g*k*BL*.0205,0,BL))+bs*e*6.4,.22,tint=(.9,.9,.88),d=.1)
# ----- 海上的船 -----
dens(.8); T3,h3=ship(-60,60,9,SEA,5.5,(.09,.10,.12),boot=(.40,.09,.06),yaw=.32,at=(-96,-196),fore=2.4,n=22,d=.7)
for k in range(5): obox(T3(-42+k*17,0,6.2),(6.6,6.4,.8),.32,'steel',(.30,.36,.30),.4)
for k in range(4): lathe(T3(-33.5+k*17,0,5.5),[(.9,0),(.9,8),(1.2,8.1),(0,9)],'steel',(.82,.8,.7),10,.3); beam(T3(-33.5+k*17,0,13),T3(-21+k*17,0,17),.7,tint=(.82,.8,.7))
tower_block(T3,49,-7.4,7.4,4.5,5.5,5,.32)
def tug(x,y,yaw,tint):
    T,h=ship(-11,11,3.7,SEA,.3,tint,yaw=yaw,at=(x,y),fore=1.6,n=14,d=.8,flare=.5); obox(T(-1,0,2.0),(4.6,2.5,1.6),yaw,'deckhouse',(.93,.92,.88),.8); obox(T(-2.2,0,4.8),(2.1,2.0,1.2),yaw,'tower',(1,1,1),.6,top='steel'); obox(T(3,0,5),(.8,1.1,1.5),yaw,'steel',(.75,.40,.08),.4); beam(T(-1.2,0,6),T(-1.2,0,11),.2,tint=(.85,.85,.8)); [lathe(T(e*8,s*3.1,0),[(.42,0),(.42,.5),(0,.5)],'steel',(.05,.05,.05),8,.2) for e in (-.6,0,.5) for s in (-1,1)]
tug(-34,-52,2.5,(.42,.09,.07)); tug(70,-92,.4,(.10,.24,.20))
for (x,y,a,s) in ((18,-104,.7,1.1),(-12,-176,2.4,1.2),(120,-108,1.2,1.0),(60,-196,.2,1.3),(-150,-96,.9,1.0),(-64,-112,2.0,1.0)): sail(x,y,SEA,a,s)
for (x,y,c) in ((4,-66,(.55,.10,.07)),(26,-88,(.08,.32,.17)),(-10,-112,(.55,.10,.07))): lathe((x,y,SEA),[(1.1,-.3),(1.2,.5),(.5,.7),(.32,3.4),(.5,3.5),(.3,4.1),(0,4.3)],'steel',c,14,.8)
finish('harbor')
