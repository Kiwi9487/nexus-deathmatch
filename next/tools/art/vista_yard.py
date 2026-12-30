"""旧厂院的远景：院子四周屋顶后面的工业街区。近处是仓库改的砖楼、水塔、烟囱、广告牌、行道树；往外是公寓和写字楼；最远处是城市中心的高楼。
院墙高 6 到 13 米，人眼最高 4.2 米，矮的楼看不见，所以只放露得出来的。坐标原点在院子西南角。"""
from vistakit import *
import sys
random.seed(33); rs=random.Random(9); CX,CY=15,12
used=[(CX,CY,27)]; TOP=[]
def free(x,y,r):
    if any((x-a)**2+(y-b)**2<(r+c)**2 for a,b,c in used): return False
    used.append((x,y,r)); return True
BRICK=((1,.95,.9),(.82,.70,.62),(.92,.84,.78),(.70,.60,.55),(1.05,1,.94))
WARM=((.95,.86,.70),(.92,.76,.58),(.88,.86,.82),(.80,.58,.46),(.93,.80,.66),(.75,.77,.78))
# ----- 屋顶上的东西 -----
def watertower(x,y,z,r=2.1,h=4.2,leg=4.5,wood=(.36,.25,.17)):
    """木桶水塔：铁架、木板桶身、铁箍、尖顶"""
    for a,b in ((-1,-1),(1,-1),(1,1),(-1,1)): beam((x+a*r*.78,y+b*r*.78,z),(x+a*r*.7,y+b*r*.7,z+leg),.2,tint=(.17,.17,.17))
    for k in (.08,.52):
        for a,b,c,d in ((-1,-1,1,-1),(1,-1,1,1),(1,1,-1,1),(-1,1,-1,-1)):
            beam((x+a*r*.75,y+b*r*.75,z+leg*k),(x+c*r*.73,y+d*r*.73,z+leg*(k+.44)),.09,tint=(.2,.2,.2)); beam((x+c*r*.75,y+d*r*.75,z+leg*k),(x+a*r*.73,y+b*r*.73,z+leg*(k+.44)),.09,tint=(.2,.2,.2))
    obox((x,y,z+leg+.12),(r*1.02,r*1.02,.12),0,'steel',(.2,.19,.18),.4,skip='')
    lathe((x,y,z+leg+.24),[(r,0),(r*.96,h)],'shed',wood,20,1,scale=.35); lathe((x,y,z+leg+.24+h),[(r*1.1,-.12),(r*1.08,.02),(0,r*.62)],'steel',(.27,.24,.22),20,.6)
    for k in (.06,.22,.38,.55,.74,.93): lathe((x,y,z+leg+.24+h*k),[(r*1.012,-.05),(r*1.012,.05)],'steel',(.14,.13,.13),20,.2)
    beam((x+r*.5,y+r*.86,z),(x+r*.5,y+r*.98,z+leg+h),.1,tint=(.2,.2,.2))
def chimney(x,y,z,r,h,tint=(1,.92,.86)):
    """砖砌的老烟囱"""
    lathe((x,y,z),[(r,0),(r*.62,h)],'brick',tint,18,1); lathe((x,y,z+h),[(r*.62,-1.8),(r*.80,-1.2),(r*.80,-.2),(r*.70,0),(r*.45,0),(r*.45,-1)],'brick',tuple(c*.8 for c in tint),18,.6)
    for k in (.3,.5,.7,.86): lathe((x,y,z+h*k),[(r*(1-.38*k)+.05,-.07),(r*(1-.38*k)+.05,.07)],'steel',(.2,.18,.17),18,.2)
    beam((x-r*.9,y,z),(x-r*.66,y,z+h),.12,tint=(.25,.24,.23))
def billboard(x,y,z,yaw,w=10,h=4.6,tint=(.62,.20,.12)):
    R=rot(yaw); p=lambda a,b,c: V3(x,y,z)+R@V3(a,b,c)
    for a in (-.42,-.14,.14,.42): beam(p(a*w,0,0),p(a*w,0,2.4+h),.16,tint=(.2,.2,.2)); beam(p(a*w,2.6,0),p(a*w,.1,2.4+h*.7),.12,tint=(.2,.2,.2))
    obox(p(0,-.12,2.4+h/2),(w/2,.1,h/2),yaw,'steel',tint,1,skip=''); [obox(p(0,-.2,2.4+k),(w/2+.1,.14,.1),yaw,'steel',(.25,.25,.25),.3,skip='') for k in (0,h)]
    obox(p(0,-.9,2.2),(w/2,.45,.04),yaw,'steel',(.3,.3,.3),.3,skip='')
def sawtooth(x,y,z,w,dp,yaw,n,tint):
    """锯齿形天窗屋顶"""
    R=rot(yaw); p=lambda a,b,c: V3(x,y,z)+R@V3(a,b,c); s=w/n
    for i in range(n):
        a=-w/2+i*s; b=a+s; h=2.7
        face([p(a,-dp/2,h),p(b,-dp/2,0),p(b,dp/2,0),p(a,dp/2,h)],'slate',(.8,.78,.76),.8); face([p(a,dp/2,0),p(a,-dp/2,0),p(a,-dp/2,h),p(a,dp/2,h)],'tower',(1,1,1),.8); face([p(a,-dp/2,0),p(b,-dp/2,0),p(a,-dp/2,h)],'brick',tint,.7); face([p(b,dp/2,0),p(a,dp/2,0),p(a,dp/2,h)],'brick',tint,.7)
def block(x,y,w,d,yaw,f,st,t,roof='flat',det=1,**k):
    used.append((x,y,max(w,d)*.62)); z=building(x,y,0,w,d,yaw,f,st,t,roof=roof,det=det,rs=rs,sink=0,**k); TOP.append((x,y,z,min(w,d))); return z
# ----- 第一圈：隔着一条街，屋顶以上看得最清楚，手工摆 -----
dens(1.15)
z=block(-4,48,30,15,0,6,'brick',BRICK[0]); watertower(-10,47,z+1); billboard(5,42.5,z+.9,0,11,4.6,(.16,.34,.42))
z=block(27,50,24,18,.03,7,'stuccoB',(.86,.80,.68)); watertower(31,52,z+1,1.8,3.6,3.8); 
z=block(54,44,24,15,0,8,'brick',BRICK[1]); watertower(50,43,z+1,2.3,4.6,5)
block(-32,44,18,15,.02,5,'stuccoA',WARM[3]); z=block(58,16,15,24,0,7,'brick',BRICK[2]); watertower(57,10,z+1); 
z=block(56,-12,15,21,0,6,'stuccoA',WARM[1]); z=block(48,-38,18,15,0,7,'brick',BRICK[4]); watertower(46,-37,z+1,2,4,4.2)
z=block(22,-30,30,15,0,5,'brick',BRICK[3]); sawtooth(22,-30,z+.9,28,13,0,5,BRICK[3]); chimney(1.5,-33,0,2.1,41)
z=block(-12,-32,18,15,0,5,'stuccoC',(.90,.84,.72)); watertower(-9,-31,z+1,1.9,3.8,4)
z=block(-31,-16,15,21,0,5,'brick',BRICK[1]); watertower(-30,-20,z+1,2.2,4.4,4.6)
z=block(-30,10,15,24,0,4,'brick',BRICK[0]); sawtooth(-30,10,z+.9,22,13,math.pi/2,4,BRICK[0]); block(-34,30,18,12,0,6,'stuccoB',WARM[2]); chimney(-46,-2,0,2.5,48,(.92,.80,.72))
billboard(-24,-14,15.9,math.pi/2,9,4.2,(.70,.46,.12))
# 院墙后面露出树梢
for (x,y,s) in ((-9,3,1.45),(-10,8.5,1.25),(-9,17,1.5),(5,-9,1.3),(11,-10,1.5),(17,-9,1.25),(25,-10,1.4),(-10,-8,1.6),(39,31,1.7),(-11,24,1.4)): tree('broad',x,y,.6,s*1.12,(random.uniform(.85,1.1),random.uniform(.9,1.1),.75))
# ----- 第二圈：六十到两百米的街区 -----
dens(.8)
for (x,y,w,d,f,st,t) in ((-70,70,24,18,13,'office',(.90,.80,.68)),(4,86,24,18,15,'office',(.82,.74,.66)),(44,96,21,18,18,'tower',(1,1,1)),(100,62,24,15,14,'flats',(.92,.84,.72)),(104,-4,24,15,16,'office',(.72,.74,.76)),(92,-58,24,18,13,'flats',(.90,.74,.60)),(20,-86,24,15,13,'office',(.94,.84,.70)),(-34,-78,24,15,12,'flats',(.88,.88,.86)),(-84,-40,24,18,14,'office',(.84,.66,.54)),(-88,26,24,15,13,'flats',(.94,.86,.74))):
    if f>14: used.append((x,y,w*.6)); z=building(x,y,0,w,d,0,f,st,t,rs=rs,sink=0); z=building(x,y,z,w*.62,d*.62,0,3,st,t,rs=rs,sink=0); watertower(x,y,z+1,2.4,4.8,3.4) if st!='tower' else beam((x,y,z),(x,y,z+16),.35,tint=(.5,.5,.5))
    else: z=block(x,y,w,d,rs.uniform(-.05,.05),f,st,t); (watertower(x+4,y,z+1,2.2,4.4,4) if rs.random()<.6 else None)
chimney(74,82,0,2.8,56); chimney(82,82,0,2.8,56); stack(-120,96,0,3.4,84)
n=0
for i in range(1400):
    a=random.uniform(0,2*math.pi); r=random.uniform(62,215); x=round((CX+r*math.cos(a))/6)*6; y=round((CY+r*math.sin(a))/6)*6
    if not free(x,y,12.5): continue
    st=random.choices(('brick','stuccoA','stuccoB','flats','office'),(5,2,2,2,2))[0]; need=(5+r*.22)/3.1; f=max(4,int(random.gauss(need,2.2))); f=min(f,20 if st in('flats','office') else 10)
    if f*3.1<need*2.3: continue
    z=building(x,y,0,random.choice((15,18,24)),random.choice((12,15,18)),random.choice((0,math.pi/2)),f,st,random.choice(BRICK if st=='brick' else WARM),det=1 if r<130 else 0,rs=rs,sink=0); n+=1
    if r<190 and random.random()<.32: watertower(x+random.uniform(-2,2),y+random.uniform(-2,2),z+1,random.uniform(1.8,2.4),random.uniform(3.6,4.8),random.uniform(3,5))
print('街区',n)
# 正在盖的楼和塔吊
z=building(-58,112,0,21,18,.1,17,'concrete' if 0 else 'office',(.75,.75,.74),rs=rs,sink=0)
def towercrane(x,y,h,yaw,reach=46,tint=(.72,.48,.08)):
    truss(V3(x,y,0),V3(x,y,h+8),(1.6,0,0),(0,1.6,0),int(h/3),.2,tint); R=rot(yaw); d=R@V3(1,0,0); s=R@V3(0,1.3,0); truss(V3(x,y,h),V3(x,y,h)+d*reach,(0,0,1.5),s,int(reach/2.6),.16,tint); truss(V3(x,y,h),V3(x,y,h)-d*14,(0,0,1.3),s,5,.16,tint)
    obox(V3(x,y,h-1.2)-d*12,(1.6,1.0,1.4),yaw,'concrete',(.7,.7,.68),.4,skip=''); obox(V3(x,y,h-1.0)+d*1.8,(1,.9,1.1),yaw,'deckhouse',(.9,.9,.88),.5,skip=''); beam((x,y,h+8),V3(x,y,h+1.4)+d*reach*.7,.1,tint=(.2,.2,.2)); beam((x,y,h+8),V3(x,y,h+1.3)-d*13,.1,tint=(.2,.2,.2)); q=V3(x,y,h)+d*reach*.62; beam(q,q-V3(0,0,22),.06,tint=(.15,.15,.15)); obox(q-V3(0,0,22.6),(1.2,.5,.5),yaw,'steel',(.5,.3,.1),.3,skip='')
towercrane(-40,120,74,-.5); towercrane(128,-70,68,2.3,40,(.62,.12,.08))
# ----- 第三圈：市中心高楼群，偏北偏东 -----
dens(.6)
for (cx,cy,sp,n,hi) in ((60,330,95,44,46),(330,150,80,26,34),(-260,250,80,16,24),(-230,-240,90,16,24),(170,-300,90,18,26)):
    k=0
    for _ in range(900):
        if k>=n: break
        x=random.gauss(cx,sp); y=random.gauss(cy,sp*.7)
        if math.hypot(x-CX,y-CY)<205 or not free(x,y,17): continue
        k+=1; pk=math.exp(-(((x-cx)/sp)**2+((y-cy)/(sp*.8))**2)/1.6); f=int(12+hi*pk*random.uniform(.6,1.3)); st=random.choices(('tower','office','flats'),(5,3,1.4))[0]; w=random.choice((21,24,30)); yw=random.choice((0,0,.25)); t=random.choice(((1,1,1),(.92,.86,.76),(.74,.78,.82),(.84,.74,.64)))
        z=building(x,y,0,w,random.choice((18,21,24)),yw,f,st,t,rs=rs,sink=0)
        if f>24 and random.random()<.75:
            z=building(x,y,z,w*.66,14,yw,random.randint(4,9),st,t,rs=rs,sink=0)
            if random.random()<.55: z=building(x,y,z,w*.4,9,yw,random.randint(2,5),st,t,rs=rs,sink=0)
            if random.random()<.6: beam((x,y,z),(x,y,z+random.uniform(16,34)),.5,tint=(.55,.55,.55))
finish('yard')
