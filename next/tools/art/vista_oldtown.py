"""老城广场的远景：露台下的渔港和防波堤、沿山坡层层升起的老城、山顶的城堡和城墙、海湾两侧的岬角、小岛上的要塞、远山。"""
from vistakit import *
import sys
random.seed(14); rs=random.Random(9); W,D=54,46; SEA=-12.0
S=lambda t: (lambda q: q*q*(3-2*q))(np.clip(t,0,1))
YS=lambda x: -18.5-262*S((-75-np.asarray(x,float))/270)-135*S((np.asarray(x,float)-150)/190)+5*np.sin(np.asarray(x,float)*.031+1)*S((np.abs(np.asarray(x,float)-27)-50)/60)
def H(x,y):
    x=np.asarray(x,float); y=np.asarray(y,float); s=y-YS(x); t=np.clip((s-52)/470,0,1); m=.55+.95*fbm(x,y,6,5,1/230.); rough=(fbm(x,y,4,4,1/46.)-.5)
    z=-11.2+10.7*S((s-3)/36)+t**1.12*225*m+np.exp(-((x+92)/95)**2-((y-285)/95)**2)*46+rough*9*np.clip((s-40)/80,0,1)
    z+=np.exp(-((x+300)/95)**2-((y+110)/110)**2)*52+np.exp(-((x-345)/85)**2-((y+40)/90)**2)*46          # 两侧岬角的山脊
    cl=np.clip((np.abs(x-27)-110)/120,0,1); z+=cl*np.clip((s-3)/9,0,1)*(7+16*fbm(x,y,8,3,1/70.))*np.clip(1.6-s/90,0,1)      # 岬角临海是崖壁
    near=S((np.abs(x-27)-32)/16)+S((y-48)/14)*(1-S((np.abs(x-27)-32)/16)); z=np.where(y>-1,z*near+(-.5)*(1-near),z)
    return np.where(s<1.5,np.minimum(-11.9+s*.5,-11.2),z)
gz=lambda x,y: float(H(np.array(x),np.array(y)))
inmap=lambda x,y,m=0: (-6-m<x)&(x<60+m)&(-5.6-m<y)&(y<53+m)
tn=lambda x,y,z: (1-.55*float(np.clip((230-math.hypot(x-27,y-60))/120,0,1)),1.0,.93)
# 地形：脚下一块细网格，外面是扇形网格
dens(.5); X,Y=np.meshgrid(np.linspace(-34,88,42),np.linspace(-22,0,9)); G=np.stack([X,Y,np.where((X>11)&(X<43),np.minimum(H(X,Y),-5.6),H(X,Y))],2); w,h=LAYERS['scrub']; grid(G,'scrub',(.45,1,.93),.8,uv=np.stack([X/w,Y/h],2))
dens(.42); terrain(H,(27,24),np.concatenate([np.linspace(33,240,34),np.geomspace(250,860,30)]),np.linspace(-math.pi*.30,math.pi*1.30,190),tint=tn,d=.2,skip=lambda x,y,z:(z<-12.2)|(inmap(x,y,1))|((x>-34)&(x<88)&(y>-22)&(y<0)))
# ----- 露台两侧房子的侧墙和背墙：原来是一整面灰墙，贴上带百叶窗的墙面 -----
group('near'); dens(1.6)
def dress(p,q,z0,z1,tint,u0): wall(p,q,z0,z1,'stuccoA',tint,1,u0=u0); wall(p,q,-12,z0,'stone',(.95,.88,.78),.5)
CR=(.96,.90,.78); OC=(.98,.80,.56)
dress((12.05,-5.0),(12.05,-.16),0,6.5,CR,-.92); dress((-.05,-5.05),(12.05,-5.05),0,6.5,CR,0); dress((-.05,-.1),(-.05,-5.05),0,6.5,CR,-.95)
dress((41.95,-.16),(41.95,-5.0),0,6.5,OC,-.92); dress((41.95,-5.05),(54.05,-5.05),0,6.5,OC,0); dress((54.05,-5.05),(54.05,-.1),0,6.5,OC,-.95)
for x,s in ((12.05,1),(41.95,-1)):      # 墙角的隅石和雨水管
    beam((x+s*.05,-4.86,-.1),(x+s*.05,-4.86,6.45),.3,.3,'stone',(1.05,1,.9),.5); beam((x+s*.09,-.42,-1),(x+s*.09,-.42,6.4),.1,tint=(.36,.24,.16),d=.3); obox((x+s*.06,-2.5,.16),(.07,2.34,.24),0,'stone',(1,.94,.84),.5)
group('far'); used=[]
def free(x,y,r):
    if any((x-a)**2+(y-b)**2<(r+c)**2 for a,b,c in used): return False
    used.append((x,y,r)); return True
PAL=((.97,.88,.70),(.95,.76,.52),(.90,.62,.44),(.93,.88,.80),(.85,.56,.42),(.98,.93,.84),(.94,.80,.62),(.80,.46,.34)); ROOF=((1.05,.98,.92),(.95,.86,.80),(1.12,1,.9),(.88,.82,.78))
def house(x,y,w,d,yaw,f,det,style=None,roof=None,sink=6,z=None):
    st=style or random.choices(('stuccoA','stuccoB','stuccoC'),(6,3,1))[0]; z=gz(x,y) if z is None else z
    return building(x,y,z,w,d,yaw,f,st,random.choice(PAL),roof=roof or random.choices(('gable','hip'),(3,2))[0],det=det,rs=rs,side=random.choice(('stuccoC','stuccoA')) if st!='stuccoB' else 'stuccoA',sink=sink,pitch=random.uniform(.36,.46),rtint=random.choice(ROOF))
# ----- 露台下面的渔港 -----
dens(1.1)
for x,y,w,d,f,yw in ((14,-9.5,6,6,1,.06),(21.5,-11.2,9,6,1,-.05),(30.6,-9.4,6,6,1,.1),(38.4,-11,9,6,1,-.04),(47.5,-11.4,6,6,3,.03),(56,-10.5,9,6,4,-.06),(65,-9.5,6,9,4,.05),(74,-10,9,6,4,.02),(5.5,-11.3,6,6,2,-.05),(-2.8,-10.6,9,6,3,.05),(-12,-10,6,6,4,-.03),(-20.5,-9,9,6,4,.06),(-30,-8,6,9,4,-.1),(83,-7,9,9,4,.08)):
    used.append((x,y,max(w,d)*.62)); house(x,y,w,d,yw,f,1,random.choice(('stuccoA','stuccoB')),z=-10.9+max(0,y+13)*.35)
dens(.6); QY=-18.6
wall((-46,QY),(100,QY),-13.2,-10.7,'stone',(.95,.9,.8),.6); face([(-46,QY,-10.7),(100,QY,-10.7),(100,QY+5.5,-10.72),(-46,QY+5.5,-10.72)],'quay',(1.15,1.05,.92),.6); obox((27,QY+.25,-10.62),(73,.25,.1),0,'stone',(1.1,1.04,.94),.5)
for i in range(18): lathe((-40+i*8,QY+.7,-10.6),[(.2,0),(.14,.1),(.13,.4),(.22,.5),(0,.6)],'steel',(.16,.15,.14),8,.2)
for i in range(9): x=-34+i*16; pier_lamp(x,QY+1.6,-10.7,4.6)
riprap([(104,-20),(118,-52),(112,-84),(84,-104)],8,SEA-1.6,SEA+2.0); lighthouse(83,-105,SEA+2.0,11,(.94,.92,.86),(.94,.92,.86)); riprap([(-52,-22),(-60,-46),(-50,-66)],6.5,SEA-1.6,SEA+1.6); lathe((-49.5,-67,SEA+1.6),[(1.0,0),(.7,4.6),(1.1,4.7),(1.1,5.1),(.45,5.2),(.45,6.2),(0,6.7)],'steel',(.10,.30,.17),14,.6)
SK=((.72,.70,.64),(.12,.30,.46),(.56,.12,.09),(.14,.36,.30),(.80,.76,.66),(.70,.42,.12))
dens(.7)
for i in range(17): x=-36+i*7.7+random.uniform(-1.6,1.6); skiff(x,QY-3.6-random.uniform(0,1.4),SEA,math.pi/2+random.uniform(-.25,.25),random.choice(SK),random.uniform(1.0,1.45))
for k,(x0,n) in enumerate(((-18,6),(22,8),(62,6))):      # 三条木栈桥，两边系着小船
    beam((x0,QY,-11.1),(x0,QY-27,-11.1),2.2,.22,'concrete',(.62,.50,.38),.6,caps=True); [beam((x0+s*.95,QY-2-j*4.8,-13.4),(x0+s*.95,QY-2-j*4.8,-10.4),.22,tint=(.35,.27,.2)) for j in range(6) for s in (-1,1)]
    for j in range(n):
        s=1 if j%2 else -1; y=QY-10-(j//2)*5.6; (sail(x0+s*7.2,y,SEA,0 if s>0 else math.pi,.78,(.9,.89,.85),False) if random.random()<.5 else skiff(x0+s*5.2,y,SEA,0 if s>0 else math.pi,random.choice(SK),1.5))
for x,y,a,s in ((8,-74,.8,1.1),(48,-128,2.3,1.2),(-36,-118,.3,1.1),(150,-150,1.1,1.2),(-90,-190,1.9,1.3),(18,-230,.5,1.3),(210,-250,2.7,1.2)): sail(x,y,SEA,a,s)
# ----- 山坡上的老城 -----
def slope(x,y): e=6; return math.atan2(gz(x,y+e)-gz(x,y-e),gz(x+e,y)-gz(x-e,y))-math.pi/2
dens(.8)
CAS=(-92,283); used+=[(CAS[0],CAS[1],58)]
# 山腰的圆顶教堂和三座钟楼
def dome(x,y,z,yaw=0):
    building(x,y,z,24,15,yaw,3,'stuccoC',(.97,.92,.80),roof='gable',det=1,rs=rs,sink=8); lathe((x,y,z+9),[(6.2,0),(6.2,5.4),(6.7,5.5),(6.7,6.1)],'stone',(1.05,1,.9),20,1); lathe((x,y,z+15.1),[(6.3*math.cos(a),7.4*math.sin(a)) for a in np.linspace(0,1.45,9)],'clay',(.72,.80,.74),20,1); lathe((x,y,z+22.2),[(1.2,0),(1.2,2.2),(1.5,2.3),(0,4.2)],'stone',(1,.95,.86),10,.6); beam((x,y,z+26),(x,y,z+28.6),.14,tint=(.5,.4,.2))
def belfry(x,y,z,h=22,w=2.6,t=(1.0,.93,.80)):
    obox((x,y,z+h/2-3),(w,w,h/2+3),0,'stone',t,1); obox((x,y,z+h+.2),(w+.35,w+.35,.25),0,'concrete',(1,.95,.86),.4)
    for a in (-1,1):
        for b in (-1,1): obox((x+a*(w-.5),y+b*(w-.5),z+h+2.6),(.5,.5,2.2),0,'stone',t,.6)
    obox((x,y,z+h+5.1),(w+.3,w+.3,.35),0,'stone',t,.5); lathe((x,y,z+h+5.45),[(w*1.3,0),(0,w*2.4)],'clay',(1,.92,.86),4 if w>2.4 else 12,1,smooth=False); obox((x,y,z+h+3.2),(.7,.7,.8),0,'steel',(.32,.24,.12),.3)
free(-34,118,17); dome(-34,118,gz(-34,118)-1,.35); free(-16,126,6); belfry(-14,127,gz(-14,127),25)
for x,y,h in ((104,92,20),(-128,60,22),(70,190,20),(176,40,18)): free(x,y,6); belfry(x,y,gz(x,y),h,2.2)
n=0
for i in range(9000):
    a=random.uniform(-.55,math.pi+.62); r=random.uniform(36,470)**1.0; x=27+r*math.cos(a); y=30+r*math.sin(a); s=y-float(YS(x)); z=gz(x,y)
    if inmap(x,y,8) or s<16 or y<-14 and abs(x-27)<62 or z>150 or random.random()<max(0,(math.hypot(x-27,y-30)-170)/420): continue
    if abs(gz(x+5,y)-gz(x-5,y))+abs(gz(x,y+5)-gz(x,y-5))>9.5: continue
    w=random.choice((9,9,12,12,15)); d=random.choice((6,9,9,12)); R=math.hypot(w,d)/2
    if not free(x,y,R*.80): continue
    far=math.hypot(x-27,y-30); house(x,y,w,d,slope(x,y)+random.uniform(-.16,.16)+random.choice((0,0,0,math.pi/2)),max(2,min(5,int(random.gauss(3.4-far/300,.9)))),1 if far<105 else 0,sink=7); n+=1
    if n>=900: break
print('houses',n)
# ----- 城堡、城墙 -----
dens(.7); ST=(.90,.88,.80)
def crenel(a,b,z,w=1.6,t=ST):
    a,b=V3(*a,z),V3(*b,z); L=np.linalg.norm(b-a); yaw=math.atan2(*(b-a)[[1,0]]); k=max(2,int(L/2.4))
    for i in range(k): obox(a+(b-a)*(i+.5)/k+V3(0,0,.55),(L/k*.30,w/2,.55),yaw,'stone',t,.3)
def rampart(P,h,w=2.4,cren=True,follow=True):
    for a,b in zip(P,P[1:]):
        L=math.hypot(b[0]-a[0],b[1]-a[1]); m=max(1,int(L/11))
        for i in range(m):
            p=[a[j]+(b[j]-a[j])*i/m for j in (0,1)]; q=[a[j]+(b[j]-a[j])*(i+1)/m for j in (0,1)]; c=[(p[j]+q[j])/2 for j in (0,1)]; top=(max(gz(*p),gz(*q)) if follow else follow_z)+h; bot=min(gz(*p),gz(*q))-3; yaw=math.atan2(q[1]-p[1],q[0]-p[0]); obox((c[0],c[1],(top+bot)/2),(L/m/2+.1,w/2,(top-bot)/2),yaw,'stone',ST,.8)
            if cren: crenel(p,q,top,w)
def rtower(x,y,r,h,z=None,roof=False):
    z=gz(x,y) if z is None else z; lathe((x,y,z-6),[(r*1.12,0),(r,6),(r,h+4),(r*1.14,h+5),(r*1.14,h+6.4)],'stone',ST,18,1); lathe((x,y,z+h),[(r*1.14,.4),(r*.86,.4),(r*.86,-.6),(0,-.6)],'stone',ST,18,.5)
    if roof: lathe((x,y,z+h),[(r*1.25,.2),(0,r*1.7)],'clay',(1,.92,.86),18,1)
    else: [obox((x+r*1.03*math.cos(t),y+r*1.03*math.sin(t),z+h+.9),(r*.14,.32,.55),t+math.pi/2,'stone',ST,.3) for t in np.linspace(0,6.283,int(r*3.4))[:-1]]
cx,cy=CAS; cz=gz(cx,cy); follow_z=cz; ring=[(cx-34,cy-22),(cx+6,cy-32),(cx+38,cy-16),(cx+32,cy+24),(cx-24,cy+26),(cx-34,cy-22)]
rampart(ring,9,2.8,True,None); [rtower(x,y,4.4,14,cz-2,i%2==0) for i,(x,y) in enumerate(ring[:-1])]
obox((cx+4,cy+2,cz+11),(11,8,14),.12,'stone',(1.02,.93,.80),1); obox((cx+4,cy+2,cz+25.6),(11.6,8.6,.7),.12,'stone',ST,.5); R=rot(.12); K=[(V3(cx+4,cy+2,0)+R@V3(a*11.2,b*8.2,0))[:2] for a,b in ((-1,-1),(1,-1),(1,1),(-1,1),(-1,-1))]; [crenel(a,b,cz+26.2,1.0) for a,b in zip(K,K[1:])]
rtower(cx-7,cy+10,3.6,34,cz); building(cx-18,cy-4,cz,18,9,.1,3,'stuccoC',(.95,.88,.74),roof='gable',det=1,rs=rs,sink=8); beam((cx-7,cy+10,cz+34),(cx-7,cy+10,cz+44),.18,tint=(.7,.7,.7))
W1=[(cx-34,cy-22),(-150,215),(-168,160),(-152,100),(-160,44),(-120,-6),(-84,-14)]; W2=[(cx+38,cy-16),(10,236),(76,236),(138,190),(158,128),(142,66),(126,8),(108,-10)]
for w in (W1,W2): rampart(w,6.5,2.2); [rtower(x,y,3.4,10) for x,y in w[1:]]
# ----- 岬角上的灯塔、小岛上的要塞 -----
lighthouse(-318,-232,gz(-318,-232),19); house(-306,-222,12,9,.3,2,1,'stuccoC'); 
def isle(cx,cy,r,h,seed):
    f=lambda x,y: SEA-2+(h+2)*np.clip((1-np.hypot((x-cx)/r,(y-cy)/(r*.62)))*2.6,0,1)**.55*(.78+.5*fbm(x,y,seed,4,1/22.))
    a=np.linspace(0,2*math.pi,41); q=np.linspace(1.02,0,11); X=cx+np.outer(q,np.cos(a))*r; Y=cy+np.outer(q,np.sin(a))*r*.62; w,hh=LAYERS['scrub']; grid(np.stack([X,Y,f(X,Y)],2),'scrub',(1,.98,.9),.6,uv=np.stack([X/w,Y/hh],2)); return lambda x,y: float(f(np.array(x),np.array(y)))
dens(.7); g=isle(96,-262,46,11,3); z0=SEA+10.5
FK=[(70,-272),(74,-250),(100,-244),(124,-254),(120,-274),(96,-282),(70,-272)]
for a,b in zip(FK,FK[1:]): c=((a[0]+b[0])/2,(a[1]+b[1])/2); L=math.hypot(b[0]-a[0],b[1]-a[1]); yw=math.atan2(b[1]-a[1],b[0]-a[0]); obox((*c,z0+1),(L/2,1.4,8),yw,'stone',ST,.8); crenel(a,b,z0+9,2.4)
for i,(x,y) in enumerate(FK[:-1]): rtower(x,y,4.2 if i%2 else 5.4,12 if i%2 else 14,z0)
obox((98,-264,z0+9),(9,7,9),.2,'stone',(1.02,.93,.8),1); K=[(V3(98,-264,0)+rot(.2)@V3(a*9,b*7,0))[:2] for a,b in ((-1,-1),(1,-1),(1,1),(-1,1),(-1,-1))]; [crenel(a,b,z0+18,1.0) for a,b in zip(K,K[1:])]; beam((98,-264,z0+18),(98,-264,z0+30),.2,tint=(.6,.6,.6)); building(82,-262,z0,12,9,.2,3,'stuccoC',(.95,.88,.74),roof='gable',det=1,rs=rs)
isle(-28,-480,70,24,5); isle(176,-560,120,46,7); isle(-150,-640,150,62,9); isle(20,-700,90,30,11)
# ----- 树 -----
for i in range(5200):
    a=random.uniform(-.75,math.pi+.8); r=random.uniform(34,560); x=27+r*math.cos(a); y=30+r*math.sin(a); s=y-float(YS(x))
    if inmap(x,y,5) or s<9 or (y<-6 and abs(x-27)<62) or any((x-a)**2+(y-b)**2<(c*.66)**2 for a,b,c in used if abs(x-a)<40): continue
    far=r; q=fbm(x,y,9,3,1/90.)
    if q<.40 and random.random()<.75: continue
    k=random.choices(('cypress','umbrella','broad','bush'),(4,4,3,2 if far<260 else 0))[0]; tree(k,x,y,gz(x,y)-.3,random.uniform(.85,1.45)*(1.0 if k!='cypress' else 1.15),(random.uniform(.85,1.1),random.uniform(.9,1.1),.78))
    if len(TREE)>2100: break
for i in range(60): x=random.uniform(66,128); y=random.uniform(-280,-248); q=g(x,y); q>SEA+4 and not (68<x<126 and -283<y<-243) and tree('umbrella',x,y,q-.3,random.uniform(.5,.8),(1,1,.8))
print('trees',len(TREE)); finish('oldtown')
