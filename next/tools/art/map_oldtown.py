"""老城广场：54 x 46 米。中央喷泉广场，西侧拱廊，北侧高台，东侧巷道，南侧观景矮墙朝向落日。"""
from mapkit import *
random.seed(5)
W,D=54,46
PAV=pbr('ground_paving','patterned_cobblestone',(1.0,.93,.84)); SLAB=pbr('stone_slab','patterned_paving_02',(1.0,.95,.88)); STONE=pbr('stone_block','white_sandstone_bricks_03',(1.0,.93,.82)); OLD=pbr('stone_old','medieval_blocks_02',(1.05,.98,.88))
YP=pbr('plaster_yellow','yellow_plaster_02',(1.0,.92,.78)); WP=pbr('plaster_white2','white_plaster_rough_02',(.95,.90,.82)); TILE=pbr('roof_clay','clay_roof_tiles_02',(1.05,.98,.92)); WOOD=pbr('plank_wood','brown_planks_03')
RUB=bpy.data.materials['rubber']; GREEN=flat('wood_green',(.055,.12,.10),.55); BRZ=flat('bronze',(.10,.13,.10),.45,.6)
MATMAP['ochre']={A+'_plaster':tintmat(A+'_plaster','plaster_ochre',(.80,.56,.30),.35),A+'_trim_01':MATMAP['cream'][A+'_trim_01']}
MATMAP['rose']={A+'_plaster':tintmat(A+'_plaster','plaster_rose',(.76,.50,.40),.4),A+'_trim_01':MATMAP['white'][A+'_trim_01']}
for k in ('ochre','rose'): merged(k,'teal')
# ----- 地面 -----
plane('g_main',0,0,W,34.4,0,PAV,2.4); plane('g_ring',19.5,17.5,34.5,30.5,.006,SLAB,2.2)
for y in (34.25,): pass
box(W/2,D/2,-.5,W/2+4,D/2+4,.5,0,'stone')
TZ=1.5     # 北侧高台
def terrace(x0,y0,x1,y1):
    cube('dock',(x0+x1)/2,(y0+y1)/2,TZ/2-.05,(x1-x0)/2,(y1-y0)/2,TZ/2+.0,OLD,dens=1,uv=2.4); plane('g_ter',x0,y0,x1,y1,TZ-.03,SLAB,2.2); box((x0+x1)/2,(y0+y1)/2,TZ/2-.015,(x1-x0)/2,(y1-y0)/2,TZ/2-.015,0,'stone')
    cube('kerb_cope',(x0+x1)/2,y0-.02,TZ-.08,(x1-x0)/2,.20,.08,STONE,dens=.7,uv=2,bev=.025)
terrace(0,36.2,W,D)
# ----- 栏杆：石质宝瓶柱 -----
BAL=[(.085,0),(.085,.05),(.05,.08),(.045,.14),(.085,.26),(.09,.34),(.05,.48),(.045,.56),(.085,.60),(.085,.66)]
def balus(x0,y0,x1,y1,z,mat=STONE):
    L=math.hypot(x1-x0,y1-y0); ux,uy=(x1-x0)/L,(y1-y0)/L; r=math.degrees(math.atan2(uy,ux)); cx,cy=(x0+x1)/2,(y0+y1)/2
    cube('kerb_bb',cx,cy,z+.06,L/2,.16,.06,mat,dens=.6,uv=1.5,r=r,bev=.012); cube('kerb_bt',cx,cy,z+.86,L/2,.17,.07,mat,dens=.7,uv=1.5,r=r,bev=.02)
    n=int(L/.3)
    for i in range(n): d=(i+.5)*L/n; lathe('balus',x0+ux*d,y0+uy*d,z+.12,BAL,mat,10,.3)
    for d in (0,L): cube('pier_b',x0+ux*d,y0+uy*d,z+.5,.2,.2,.5,mat,dens=.6,uv=1.5,r=r,bev=.02); ball('ball',(x0+ux*d,y0+uy*d,z+1.16),.17,mat,.3,14)
    box(cx,cy,z+.47,L/2+.2,.17,.47,r,'stone')
balus(5.4,36.2,18.8,36.2,TZ-.02); balus(35.2,36.2,48.6,36.2,TZ-.02)
stairs(27,36.2-9*.34,0,1,15.6,9,TZ/9-.003,.34,STONE)
stairs(2.7,36.2-9*.34,0,1,4.6,9,TZ/9-.003,.34,STONE); stairs(51.3,36.2-9*.34,0,1,4.6,9,TZ/9-.003,.34,STONE)
for x in (18.95,35.05): cube('pier_big',x,33.6,.85,.32,.32,.85,STONE,dens=.8,uv=1.5,bev=.03); ball('ball',(x,33.6,1.98),.30,STONE,.4,16); box(x,33.6,.85,.32,.32,.85,0,'stone'); cube('cheek',x,34.75,.55,.2,.95,.55,OLD,dens=.6,uv=2.4); box(x,34.75,.6,.2,.95,.6,0,'stone')
# ----- 瓦檐屋顶 -----
def roof(x0,y0,x1,y1,z,over=.55,rise=1.5,hip=True):
    a,b,c,d=x0-over,y0-over,x1+over,y1+over; w=min(c-a,d-b)/2; h=rise*w/3
    if c-a>=d-b: R=[(a+w,(b+d)/2,z+h),(c-w,(b+d)/2,z+h)]; f=[((a,b,z),(c,b,z),R[1],R[0]),((c,d,z),(a,d,z),R[0],R[1]),((a,d,z),(a,b,z),R[0]),((c,b,z),(c,d,z),R[1])]
    else: R=[((a+c)/2,b+w,z+h),((a+c)/2,d-w,z+h)]; f=[((c,b,z),(c,d,z),R[1],R[0]),((a,d,z),(a,b,z),R[0],R[1]),((a,b,z),(c,b,z),R[0]),((c,d,z),(a,d,z),R[1])]
    for q in f:     # 每个坡面单独展 UV：u 沿檐口，v 沿坡向上
        P=[Vector(p) for p in q]; u=(P[1]-P[0]).normalized(); n=u.cross(P[-1]-P[0]).normalized(); v=n.cross(u)
        me=bpy.data.meshes.new('roof_t'); me.from_pydata(P,[],[list(range(len(P)))]); l=me.uv_layers.new(name='UVMap')
        for i,p in enumerate(P): e=p-P[0]; l.data[i].uv=(e.dot(u)/2.2,e.dot(v)/2.2)
        me.materials.append(TILE); o=bpy.data.objects.new('roof_t',me); S.collection.objects.link(o); o['dens']=.35; INST.append(o)
    cube('roof_soffit',(a+c)/2,(b+d)/2,z-.07,(c-a)/2-.04,(d-b)/2-.04,.07,WP,dens=.35,uv=2)
# ----- 四周房屋 -----
def house(side,line,start,floors,mat,z0=0,piers=3,depth=5,rf=True):
    facade(A,side,line,start,floors,z0=z0,mat=mat,piers=piers); n=3*len(floors[0]); H=z0+3*len(floors)+.62
    if rf: roof(*{'N':(start,line,start+n,line+depth),'S':(start,line-depth,start+n,line),'E':(line,start,line+depth,start+n),'W':(line-depth,start,line,start+n)}[side],H)
# 北：高台上的长楼 + 中央教堂立面
house('N',D,0,[['WL','D','W1','WL','S','WL'],['W2','WL','W2','W1','WL','W2'],['W1','W2','W1','W2','W1','W2']],'ochre+teal',TZ)
house('N',D,36,[['WL','S','WL','W1','D','WL'],['W2','W1','WL','W2','WL','W2'],['W1','W2','W1','W2','W1','W2']],'rose+teal',TZ)
house('E',W,27,[['W1','D','S','WL'],['W2','WL','W1','W2'],['W1','W2','W1','W2']],'cream+teal',0); house('E',W,12,[['WL','S','D','W1','WL'],['W2','W1','WL','W2','W1']],'ochre+teal',0); house('E',W,0,[['S','W1','D','WL'],['W2','WL','W2','W1'],['W1','W2','W2','W1']],'rose+teal',0)
house('W',0,24,[['WL','D','S','W1','WL'],['W2','W1','WL','W2','W1'],['W1','W2','W1','W2','W1']],'rose+teal',0); house('W',0,12,[['S','WL','D','W1'],['WL','W2','W1','W2']],'white+teal',0); house('W',0,0,[['W1','D','WL','S'],['W2','WL','W2','W2'],['W1','W2','W1','W1']],'cream+teal',0)
# 高台东西两端（y39-46 是 z0=0 的墙向上补齐）
for sd,ln,m in (('E',W,'cream+teal'),('W',0,'rose+teal')):
    facade(A,sd,ln,39,[['WL','W1'],['W2','W1'],['W1','W2']],z0=TZ,mat=m,piers=3) ; roof(*((ln,39,ln+5,46) if sd=='E' else (ln-5,39,ln,46)),TZ+9.62)
# 教堂：石砌正面、三角楣、玫瑰窗、钟楼
cx0,cx1=18.0,36.0
def solid(name,x0,y0,z0,x1,y1,z1,mat,dens=.7,uv=2.2,bev=0,col=None): 
    cube(name,(x0+x1)/2,(y0+y1)/2,(z0+z1)/2,(x1-x0)/2,(y1-y0)/2,(z1-z0)/2,mat,dens=dens,uv=uv,bev=bev)
    if col: box((x0+x1)/2,(y0+y1)/2,(z0+z1)/2,(x1-x0)/2,(y1-y0)/2,(z1-z0)/2,0,col)
def archface(name,M,w,h,aw,spring,depth,mat,dens=.8,uv=2.2,seg=14,ends=True):
    """宽 w 高 h 的墙段，中间开宽 aw、起拱高 spring 的半圆拱；沿 x 展开，前脸 y=0，厚 depth"""
    r=aw/2; arc=[(-r,0),(-r,spring)]+[(-r*math.cos(math.pi*i/seg),spring+r*math.sin(math.pi*i/seg)) for i in range(1,seg)]+[(r,spring),(r,0)]
    V=[];Fc=[]
    def quad(*q): b=len(V); V.extend(q); Fc.append(tuple(range(b,b+len(q))))
    for y,fl in ((0,0),(depth,1)):
        def f(*p):
            q=[(a,y,b) for a,b in p]; quad(*(q if not fl else q[::-1]))
        f((-w/2,0),(-r,0),(-r,spring),(-w/2,spring)); f((r,0),(w/2,0),(w/2,spring),(r,spring))
        top=arc[1:-1]
        f((-w/2,spring),(-r,spring),(-r,h),(-w/2,h)); f((r,spring),(w/2,spring),(w/2,h),(r,h))
        for i in range(len(top)-1): f(top[i],top[i+1],(top[i+1][0],h),(top[i][0],h))
    for i in range(len(arc)-1): (a,b),(c,d)=arc[i],arc[i+1]; quad((a,0,b),(a,depth,b),(c,depth,d),(c,0,d))
    if ends: quad((-w/2,depth,0),(-w/2,0,0),(-w/2,0,h),(-w/2,depth,h)); quad((w/2,0,0),(w/2,depth,0),(w/2,depth,h),(w/2,0,h))
    quad((-w/2,0,h),(w/2,0,h),(w/2,depth,h),(-w/2,depth,h)); return poly(name,V,Fc,mat,dens,uv,M=M)
solid('wall_ch',cx0,44.6,TZ,24.6,46,TZ+9.6,STONE); solid('wall_ch',29.4,44.6,TZ,cx1,46,TZ+9.6,STONE)
archface('wall_ch',T(27,44.6,TZ),4.8,9.6,2.6,3.0,1.4,STONE); solid('wall_ch',24.6,45.5,TZ,29.4,46,TZ+6,WOOD,uv=1.4); box(27,45.6,TZ+5,9,1.0,5,0,'stone')
for i in range(3): archface('wall_ch',T(27,44.6-.12*(3-i),TZ),3.5+.5*i+.6,4.95+.26*i,2.6+.36*i,3.0,.12,OLD,dens=.8)
for x in (18.45,24.0,30.0,35.55): solid('wall_pil',x-.35,44.25,TZ,x+.35,44.7,TZ+9.6,WP,bev=.02); solid('wall_pil',x-.47,44.13,TZ,x+.47,44.7,TZ+.5,STONE,bev=.03); solid('wall_pil',x-.45,44.15,TZ+9.0,x+.45,44.7,TZ+9.6,STONE,bev=.03); box(x,44.4,TZ+1,.45,.28,1,0,'stone')
solid('cornice_ch',17.8,43.95,TZ+9.6,36.2,45.2,TZ+10.05,STONE,bev=.04)
poly('wall_ped',[(18.0,44.4,TZ+10.05),(36.0,44.4,TZ+10.05),(27,44.4,TZ+14.2),(18.0,45.4,TZ+10.05),(36.0,45.4,TZ+10.05),(27,45.4,TZ+14.2)],[(0,1,2),(4,3,5),(1,4,5,2),(3,0,2,5)],STONE,.5,2.2)
for s in (-1,1):
    a=Vector((27+s*9.3,44.3,TZ+10.0)); b=Vector((27,44.3,TZ+14.45)); m=(a+b)/2; d=b-a; o=cube('cornice_rk',0,0,0,d.length/2,.5,.16,STONE,dens=.4,uv=2,bev=.03); o.matrix_world=Matrix.Translation(m)@Matrix.Rotation(-math.atan2(d.z,d.x),4,'Y')
ROSE=lathe('rose',0,0,0,[(1.5,.0),(1.62,.10),(1.38,.16),(1.28,.0)],STONE,32,.5); ROSE.matrix_world=T(27,44.6,TZ+7.5)@Matrix.Rotation(math.pi/2,4,'X')
o=lathe('rose_g',0,0,0,[(1.3,.02),(0,.02)],DARK,32,.2); o.matrix_world=T(27,44.6,TZ+7.5)@Matrix.Rotation(math.pi/2,4,'X')
for i in range(12): q=math.pi*i/6; pipe(27+.3*math.cos(q),44.55,TZ+7.5+.3*math.sin(q),27+1.35*math.cos(q),44.55,TZ+7.5+1.35*math.sin(q),.035,STONE)
o=lathe('rose_c',0,0,0,[(.36,.0),(.36,.09),(.22,.09),(.22,0)],STONE,20,.3); o.matrix_world=T(27,44.6,TZ+7.5)@Matrix.Rotation(math.pi/2,4,'X')
for x in (21.2,32.8):
    archface('wall_nic',T(x,44.48,TZ+1.6),1.5,3.5,1.0,2.2,.12,WP,dens=.6); solid('wall_nicd',x-.5,44.58,TZ+1.6,x+.5,44.62,TZ+4.4,DARK,dens=.1)
solid('wall_tow',36.4,46.2,0,41.6,51.4,20,OLD,dens=.25)      # 钟楼
for sx,sy,r in ((39,46.2,0),(36.4,48.8,-90),(41.6,48.8,90)): archface('wall_tow',T(sx,sy,20,r),5.2 if r==0 else 5.2,4.4,2.2,2.4,.7,STONE,dens=.2)
solid('cornice_tw',36.0,45.8,19.7,42.0,51.8,20.1,STONE,dens=.2); solid('cornice_tw',36.0,45.8,24.3,42.0,51.8,24.8,STONE,dens=.2)
poly('roof_t',[(36.1,45.9,24.8),(41.9,45.9,24.8),(41.9,51.7,24.8),(36.1,51.7,24.8),(39,48.8,30)],[(0,1,4),(1,2,4),(2,3,4),(3,0,4)],TILE,.1,2.2)
lathe('bell',39,48.8,21.6,[(.75,0),(.62,.15),(.5,.7),(.36,1.1),(0,1.2)],BRZ,18,.1)
# ----- 西侧拱廊楼（x 9-16，y 9-33）：一层拱廊可通行，二层住宅 -----
ax0,ax1,ay0,ay1=9.0,16.0,9.0,33.0; AH=4.1
def arcade(side,line,s,n,span=3.0,aw=2.3,sp=2.35):
    for i in range(n):
        c=s+span*(i+.5); M={'E':T(line,c,0,90),'W':T(line,c,0,-90),'N':T(c,line,0,180),'S':T(c,line,0,0)}[side]
        archface('wall_arc',M,span,AH,aw,sp,.5,STONE,dens=1.0,ends=i in (0,n-1))
    for i in range(n+1):
        p=s+span*i; hx=(span-aw)/2 if 0<i<n else (span-aw)/2; q=p if 0<i<n else (p+hx/2 if i==0 else p-hx/2); w=hx if 0<i<n else hx/2
        off=.25; cx,cy={'E':(line-off,q),'W':(line+off,q),'N':(q,line-off),'S':(q,line+off)}[side]; a,b=(.27,w+.02) if side in 'EW' else (w+.02,.27)
        box(cx,cy,1.5,a,b,1.5,0,'stone')
        cube('foot',cx,cy,.16,a+.05,b+.05,.16,OLD,dens=.6,uv=2,bev=.02); cube('imp',cx,cy,sp-.03,a+.045,b+.045,.07,STONE,dens=.5,uv=2,bev=.015)
    L=span*n; c=s+L/2; bx={'E':(line-.25,c,.25,L/2),'W':(line+.25,c,.25,L/2),'N':(c,line-.25,L/2,.25),'S':(c,line+.25,L/2,.25)}[side]; box(bx[0],bx[1],3.75,bx[2],bx[3],.4,0,'stone')
arcade('E',ax1,ay0,8); arcade('W',ax0,ay0,8); arcade('N',ay1,10.0,2,2.5,1.9,2.55) if False else None
for y0,s in ((ay0,1),(ay1-.5,1)):    # 两端：中间开门洞
    for (a,b) in ((ax0+.5,ax0+2.1),(ax1-2.1,ax1-.5)): solid('wall_end',a,y0,0,b,y0+.5,AH,STONE,dens=.9,col='stone')
    archface('wall_arc',T(12.5,y0,0),2.8,AH,2.2,2.4,.5,STONE,dens=.9,ends=False); box(12.5,y0+.25,3.8,1.4,.25,.35,0,'stone')
    for q in (11.25,13.75): box(q,y0+.25,1.5,.15,.25,1.5,0,'stone')
plane('g_arc',ax0+.1,ay0+.1,ax1-.1,ay1-.1,.012,SLAB,2.2)
cube('roof_ceil',12.5,21,AH-.06,3.0,11.6,.06,WP,dens=.8,uv=2)
for i in range(16): cube('beam',12.5,9.9+i*1.48,AH-.22,3.0,.08,.11,WOOD,dens=.5,uv=1.4)
cube('cornice_ar',12.5,21,AH+.1,3.72,12.22,.12,STONE,dens=.5,uv=2,bev=.03)
for sd,ln,st,row in (('W',ax1,9,['W2','WL','W2','W1','WL','W2','WL','W2']),('E',ax0,9,['W2','W1','W2','WL','W2','W1','W2','W2'])):
    for i,s_ in enumerate(row):
        for f in (0,1): wall,ex,_=AT[s_ if f==0 else 'W1']; bay(A,sd,ln,st+3*i,AH+.2+3*f,wall,ex,None,'ochre+teal',.6)
        bay(A,sd,ln,st+3*i,AH+3.12,'cornice_standard_standard_01',(),None,'ochre',.3); bay(A,sd,ln,st+3*i,AH+6.2,'crown_standard_standard_01',(),None,'ochre',.3)
for sd,ln in (('N',ay0),('S',ay1)):
    for f in (0,1):
        for i in range(2): wall,ex,_=AT['W2' if f==0 else 'W1']; bay(A,sd,ln,9.5+3*i,AH+.2+3*f,wall,ex,None,'ochre+teal',.5)
        for x in (9.24,15.76): cube('wall_fill',x,ln+(.1 if sd=='N' else -.1),AH+1.7+3*f,.27,.12,1.5,MATMAP['ochre'][A+'_plaster'],dens=.4,uv=2)
roof(ax0,ay0,ax1,ay1,AH+6.95,.7,1.5); box(12.5,21,7,3.5,12,2.9,0,'plaster')
# ----- 东侧街区（x 41-47，y 9-33）：实心楼 + 中间拱道 -----
bx0,bx1=41.0,47.0
def block(y0,rows,mat):
    n=len(rows[0]); y1=y0+3*n
    for sd,ln,rr in (('W',bx1,rows),('E',bx0,[r[::-1] for r in rows])):
        for f,row in enumerate(rr):
            for i,s_ in enumerate(row):
                wall,ex,da=AT[s_]; bay(A,sd,ln,y0+3*i,3*f,wall,ex,da if f==0 else None,mat,1.0 if f==0 else .5)
                if f: bay(A,sd,ln,y0+3*i,3*f-.075,'cornice_standard_standard_01',(),None,mat,.3)
                if f==len(rr)-1: bay(A,sd,ln,y0+3*i,3*f+3,'crown_standard_standard_01',(),None,mat,.3)
    for sd,ln in (('N',y0),('S',y1)):
        for f in range(len(rows)):
            for i in range(2): s_=['S','W1'][(i+f)%2] if f==0 else ['W2','W1'][(i+f)%2]; wall,ex,da=AT[s_]; bay(A,sd,ln,bx0+3*i,3*f,wall,ex,da if f==0 else None,mat,.9 if f==0 else .4)
            for x in (bx0,bx1): put(A,'wall_pier_standard_01',T(x,ln,3*f,0 if sd=='N' else 180),mat,.5)
        for i in range(2): bay(A,sd,ln,bx0+3*i,3*len(rows),'crown_standard_standard_01',(),None,mat,.3)
    H=3*len(rows); roof(bx0,y0,bx1,y1,H+.62,.5); cube('back',(bx0+bx1)/2,(y0+y1)/2,H/2,2.5,(y1-y0)/2-.45,H/2,DARK,dens=.02); box((bx0+bx1)/2,(y0+y1)/2,H/2,3,(y1-y0)/2,H/2,0,'plaster')
block(9,[['WL','D','W1'],['W2','WL','W2'],['W1','W2','W1']],'cream+teal'); block(24,[['W1','DL','WL'],['WL','W2','W2']],'white+teal')
# 两楼之间 y18-24：石拱通道，上面架着过街楼
for y,s in ((18.0,0),(21.0,0)): pass
for x,r in ((bx0,-90),(bx1,90)):
    for c in (19.5,22.5): archface('wall_arc',T(x,c,0,r),3.0,3.6,2.4,2.0,.5,OLD,dens=1,ends=False)
for x in (bx0+.25,bx1-.25):
    for (y,h) in ((18.13,.15),(21,.3),(23.87,.15)): box(x,y,1.5,.27,h,1.5,0,'stone')
    box(x,21,3.4,.25,3,.35,0,'stone')
cube('roof_ceil',44,21,3.54,3.0,3.0,.06,WOOD,dens=.8,uv=1.4)
for sd,ln,r_ in (('W',bx1,1),('E',bx0,1)):
    for i,s_ in enumerate(('W2','W2')): wall,ex,_=AT[s_]; bay(A,sd,ln,18+3*i,3.6,wall,ex,None,'rose+teal',.6); bay(A,sd,ln,18+3*i,6.6,'crown_standard_standard_01',(),None,'rose',.3)
roof(bx0,18.3,bx1,23.7,7.15,.4,1.2); box(44,21,5.4,3,3,1.8,0,'plaster')
plane('g_tun',bx0-.2,18.05,bx1+.2,23.95,.012,SLAB,2.2)
# ----- 南侧观景矮墙与海湾 -----
balus(12.4,.25,24.6,.25,0); balus(25.0,.25,37.2,.25,0); balus(37.6,.25,41.8,.25,0); 
box(27,.1,2.2,16,.12,2.2,0,'metal')
facade(A,'S',0,0,[['W1','D','WL','S'],['W2','W1','W2','W2']],mat='white+teal',piers=2); roof(0,-5,12,0,6.62)
facade(A,'S',0,42,[['WL','S','W1','D'],['W2','W2','WL','W1']],mat='ochre+teal',piers=2); roof(42,-5,54,0,6.62)
cube('back_wall',27,-.1,-6,15.2,.12,6.0,OLD,dens=.1,uv=2.4)
WAT=flat('water',(.03,.055,.075),.08); poly('water',[(-300,-420,-12),(360,-420,-12),(360,-16,-12),(-300,-16,-12)],[(0,1,2,3)],WAT,.004,8)
HAZE=flat('haze_far',(.34,.30,.38),1); HAZ2=flat('haze_near',(.19,.17,.19),1)
random.seed(8)
def hills(y,x0,x1,h,seed,mat):
    rs=random.Random(seed); n=44; ph=[rs.uniform(0,6.28) for _ in range(5)]; V=[];Q=[]
    for i in range(n+1):
        u=i/n; x=x0+(x1-x0)*u; e=sum(math.sin(u*(3+k*4.3)+ph[k])/(1+k) for k in range(5)); z=max(-12,-10+h*(.55+.35*e)*math.sin(math.pi*u)**.5); V+=[(x,y,-12.5),(x,y+12,z)]
    for i in range(n): Q.append((2*i,2*i+2,2*i+3,2*i+1))
    poly('far',V,Q,mat,.002,20,True)
hills(-400,-300,120,42,3,HAZE); hills(-380,60,360,30,6,HAZE); hills(-150,-160,-46,20,9,HAZ2)
for i in range(26):      # 岸边层层红瓦小屋
    x=random.uniform(-26,80); y=random.uniform(-15,-8); 
    if 9<x<45: continue
    w=random.uniform(3,5); h=random.uniform(3,7); cube('far_h',x,y,-6+h/2,w,3,h/2+3,random.choice([YP,WP]),dens=.02,uv=3); roof(x-w,y-3,x+w,y+3,-3+h,.4,1.3)
for i in range(12): x=11+i*3+random.uniform(-.6,.6); y=random.uniform(-15,-7); w=random.uniform(1.8,2.6); cube('far_h',x,y,-7,w,2.4,3.2,random.choice([YP,WP]),dens=.03,uv=3); roof(x-w,y-2.4,x+w,y+2.4,-3.8,.35,1.3)
# ----- 喷泉 -----
FX,FY=27,24
def octa(name,r0,r1,h0,h1,mat,n=8): 
    V=[];Q=[]
    for i in range(n):
        a=2*math.pi*(i+.5)/n
        for r,z in ((r1,h0),(r1,h1),(r0,h1),(r0,h0)): V.append((r*math.cos(a),r*math.sin(a),z))
    for i in range(n):
        j=(i+1)%n
        for k in range(3): Q.append((4*i+k,4*j+k,4*j+k+1,4*i+k+1))
    return poly(name,V,Q,mat,1,1.6,M=T(FX,FY))
octa('fount_step',0,3.35,0,.16,OLD); octa('fount_wall',2.25,2.62,.16,.74,STONE); octa('fount_rim',2.12,2.75,.72,.86,STONE); poly('fount_fl',[(FX+2.3*math.cos(k*math.pi/4+.39),FY+2.3*math.sin(k*math.pi/4+.39),.3) for k in range(8)],[tuple(range(8))],OLD,.5)
FW=flat('fountain_water',(.03,.06,.07),.06); poly('fwater',[(FX+2.3*math.cos(k*math.pi/4+.39),FY+2.3*math.sin(k*math.pi/4+.39),.64) for k in range(8)],[tuple(range(8))],FW,.3)
lathe('fount_ped',FX,FY,.3,[(.62,0),(.62,.5),(.42,.62),(.34,1.2),(.42,1.35),(.55,1.42)],STONE,20,.6); lathe('fount_bowl',FX,FY,1.62,[(.3,.0),(.9,.12),(1.32,.32),(1.42,.40),(1.34,.42),(.9,.30),(.0,.26)],STONE,28,.7)
poly('fwater',[(FX+1.3*math.cos(k*math.pi/12),FY+1.3*math.sin(k*math.pi/12),2.0) for k in range(24)],[tuple(range(24))],FW,.2)
lathe('fount_ped',FX,FY,1.85,[(.34,0),(.28,.3),(.40,.42),(.42,.5),(0,.5)],STONE,18,.5); prop('gothic_statue',FX,FY,2.33,-90,s=.62,col=False,dens=.4)
for k in range(4): a=k*45; box(FX,FY,.43,2.62,1.085,.43,a+0,'stone')
box(FX,FY,1.2,.6,.6,1.2,0,'stone'); box(FX,FY,2.0,1.1,1.1,.2,0,'stone'); box(FX,FY,.08,3.1,1.3,.08,0,'stone'); box(FX,FY,.08,1.3,3.1,.08,0,'stone'); box(FX,FY,.08,2.3,2.3,.08,0,'stone')
# ----- 集市摊位（条纹雨棚） -----
def stripes(name,a,b):
    from PIL import Image as I
    im=np.zeros((256,256,3),np.float32); rs=np.random.RandomState(2)
    for i in range(256): im[:,i]=a if (i//32)%2 else b
    im*=.88+.12*np.asarray(I.fromarray((rs.rand(32,32)*255).astype('uint8')).resize((256,256),3),np.float32)[...,None]/255; q=f'{OUT}/tex_{name}.jpg'; I.fromarray((np.clip(im,0,1)*255).astype('uint8')).save(q,quality=92)
    m=bpy.data.materials.new(name); m.use_nodes=True; i=m.node_tree.nodes.new('ShaderNodeTexImage'); i.image=tex(q); bs=m.node_tree.nodes['Principled BSDF']; m.node_tree.links.new(i.outputs[0],bs.inputs['Base Color']); bs.inputs['Roughness'].default_value=.9; return m
import numpy as np
AW=[stripes('awning_red',(.52,.08,.06),(.82,.76,.66)),stripes('awning_green',(.07,.26,.19),(.82,.77,.67)),stripes('awning_blue',(.09,.17,.34),(.82,.77,.68))]
def awning(M,w,d,mat,drop=.55,sag=.06,front=.24):
    V=[];Q=[];n=10
    for j in range(5):
        t=j/4
        for i in range(n+1): V.append((-w/2+w*i/n,-d*t,-drop*t-sag*math.sin(math.pi*t)-(.02*math.sin(i*math.pi) if 0 else 0)))
    for i in range(n+1): V.append((-w/2+w*i/n,-d-.01,-drop-front+(.05 if i%2 else 0)))
    for j in range(5):
        for i in range(n): Q.append((j*(n+1)+i,j*(n+1)+i+1,(j+1)*(n+1)+i+1,(j+1)*(n+1)+i))
    bm=bmesh.new(); B=[bm.verts.new(v) for v in V]; l=bm.loops.layers.uv.verify()
    for q in Q:
        f=bm.faces.new([B[i] for i in q]); f.smooth=True
        for lp in f.loops: lp[l].uv=(lp.vert.co.x/1.6,(lp.vert.co.y+lp.vert.co.z)/1.6)
    me=bpy.data.meshes.new('awn'); bm.to_mesh(me); bm.free(); me.materials.append(mat); o=bpy.data.objects.new('awn',me); S.collection.objects.link(o); o.matrix_world=M; o['dens']=.5; INST.append(o)
def stall(x,y,r,k,goods=0):
    M=T(x,y,0,r); w,d=2.8,1.5
    for sx in (-1,1):
        for (yy,h) in ((d/2,2.55),(-d/2,2.1)): p=M@Vector((sx*w/2,yy,0)); pipe(p.x,p.y,0,p.x,p.y,h,.032,WOOD)
    awning(M@Matrix.Translation((0,d/2+.1,2.6)),w+.3,d+.55,AW[k%3])
    o=cube('stall',0,0,0,w/2,.42,.03,WOOD,dens=.7,uv=1.4); o.matrix_world=M@Matrix.Translation((0,-.2,.86)); o=cube('stall',0,0,0,w/2-.05,.02,.36,GREEN,dens=.6,uv=1.4); o.matrix_world=M@Matrix.Translation((0,-.58,.46))
    for sx in (-1,1): o=cube('stall',0,0,0,.02,.36,.4,GREEN,dens=.5,uv=1.4); o.matrix_world=M@Matrix.Translation((sx*(w/2-.07),-.2,.44))
    p=M@Vector((0,-.2,0)); box(p.x,p.y,.45,w/2,.44,.45,r,'wood')
    o=cube('stall',0,0,0,w/2,.018,1.12,AW[k%3],dens=.6,uv=1.6); o.matrix_world=M@Matrix.Translation((0,d/2+.02,1.2)); p=M@Vector((0,d/2+.02,0)); box(p.x,p.y,1.2,w/2,.06,1.2,r,'cloth')
    for i in range(4):
        q=M@Vector((-1.05+i*.7,-.22,.89)); prop('wicker_basket_01',q.x,q.y,.89,r+random.uniform(-8,8),s=1.25,col=False)
        for j in range(7): c=[(.62,.10,.05),(.70,.38,.06),(.35,.42,.10),(.55,.05,.12)][(i+goods)%4]; m=bpy.data.materials.get(f'fruit{(i+goods)%4}') or flat(f'fruit{(i+goods)%4}',c,.45); ball('fruit',(q.x+random.uniform(-.15,.15),q.y+random.uniform(-.12,.12),1.0+random.uniform(0,.05)),.05,m,.1,7)
for (x,y,r,k) in ((20.2,6.6,8,0),(23.6,15.6,-4,1),(34.6,7.6,176,2),(37.6,15.4,95,0),(18.9,16.2,-88,1)): stall(x,y,r,k,k)
for (sd,ln,p,z,k,w) in (('E',W,34.5,2.75,0,2.8),('W',bx1,13.5,2.75,1,2.8),('E',bx0,31.5,2.7,2,2.8),('E',bx0,13.5,2.75,0,2.8),('W',0,28.5,2.75,1,2.8),('S',0,4.5,2.75,2,2.8)):
    M={'E':T(ln-.02,p,z,-90),'W':T(ln+.02,p,z,90),'S':T(p,ln+.02,z,180),'N':T(p,ln-.02,z,0)}[sd]; awning(M,w,1.2,AW[k],.42)
# ----- 道具 -----
for (x,y,r) in ((37.6,30.6,10),(35.2,31.2,70),(38.4,27.2,-20),(21.4,40.4,5),(32.4,40.2,40)): prop('outdoor_table_chair_set_01',x,y,TZ-.03 if y>36 else 0,r,mat='wood',shrink=.12)
def umbrella(x,y,z,k):
    pipe(x,y,z,x,y,z+2.75,.03,WOOD); V=[(0,0,2.72)]+[(1.55*math.cos(i*math.pi/4),1.55*math.sin(i*math.pi/4),2.2) for i in range(8)]+[(1.55*math.cos(i*math.pi/4),1.55*math.sin(i*math.pi/4),2.02) for i in range(8)]
    poly('awn',V,[(0,1+i,1+(i+1)%8) for i in range(8)]+[(1+i,9+i,9+(i+1)%8,1+(i+1)%8) for i in range(8)],WP if k else AW[0],.4,2,M=T(x,y,z)); cube('foot',x,y,z+.05,.26,.26,.05,CON,dens=.4,bev=.02)
umbrella(36.4,29.4,0,1); umbrella(21.4,41.6,TZ-.03,1); umbrella(32.6,41.4,TZ-.03,1)
SH=load('shrub_03')
def bush(x,y,z,s=1.5,n=3,spread=.25):
    for i in range(n): put('shrub_03',list(SH)[(i+int(x))%len(SH)],T(x+random.uniform(-spread,spread),y+random.uniform(-spread,spread),z,random.uniform(0,360),s*random.uniform(.8,1.2)),dens=.3)
def bigpot(x,y,z=0,s=1):      # 石花坛
    lathe('pot',x,y,z,[(.30*s,0),(.34*s,.06),(.26*s,.12),(.44*s,.50*s),(.52*s,.62*s),(.52*s,.70*s),(.44*s,.70*s),(.40*s,.6*s),(0,.6*s)],STONE,18,.6); bush(x,y,z+.55*s,1.9*s,4,.18); box(x,y,z+.45*s,.42*s,.42*s,.45*s,0,'stone')
for (x,y) in ((17.6,31.8),(36.4,31.9),(17.4,10.2),(17.4,26.0),(39.4,17.0),(39.4,25.0),(25.0,1.4),(37.4,1.4)): bigpot(x,y,0,1.1)
for (x,y) in ((22.6,42.9),(31.4,42.9),(8.4,37.4),(45.4,37.4)): bigpot(x,y,TZ-.03,1.1)
for (x,y,r) in ((6.9,37.0,0),(49.2,40.4,90),(1.0,8.6,90),(8.0,28.0,90),(53.1,22.2,90),(40.4,27.4,90),(47.6,11.4,90)):
    z=TZ-.03 if y>36 else 0; prop('planter_box_01',x,y,z,r,s=1.2,mat='wood'); 
    for i in range(4): dx=(-.35+i*.23) if r==0 else 0; dy=(-.35+i*.23) if r else 0; put('shrub_03',list(SH)[i%len(SH)],T(x+dx,y+dy,z+.42,random.uniform(0,360),random.uniform(1.2,1.7)),dens=.3)
SB=[n for n in load('modular_street_seating')]
for (x,y,r) in ((25.6,31.2,180),(32.2,17.2,0),(26.0,17.2,0),(30.0,1.6,180),(18.0,20.0,90)):       # 长椅：自制，与石材呼应
    M=T(x,y,0,r)
    for i in range(4): o=cube('bench',0,0,0,.85,.05,.022,WOOD,dens=.5,uv=1.4,bev=.006); o.matrix_world=M@Matrix.Translation((0,-.18+i*.12,.45))
    for i in range(3): o=cube('bench',0,0,0,.85,.018,.05,WOOD,dens=.5,uv=1.4,bev=.006); o.matrix_world=M@Matrix.Translation((0,.27+i*.02,.62+i*.13))
    for sx in (-.65,.65):
        o=cube('bench',0,0,0,.03,.22,.22,STEEL,dens=.3,bev=.008); o.matrix_world=M@Matrix.Translation((sx,0,.21)); o=cube('bench',0,0,0,.025,.02,.26,STEEL,dens=.3); o.matrix_world=M@Matrix.Translation((sx,.29,.68))
    p=M@Vector((0,.05,0)); box(p.x,p.y,.25,.85,.28,.25,r,'wood'); p=M@Vector((0,.3,0)); box(p.x,p.y,.68,.85,.05,.25,r,'wood')
for (x,y) in ((8.2,14.0),(8.35,14.9),(8.1,15.7),(48.1,28.2),(48.3,29.1),(52.9,9.6),(9.9,31.6),(10.7,31.9),(1.0,34.4)): prop('wine_barrel_01',x,y,.012 if 9<x<16 else 0,random.uniform(0,360),mat='wood',shrink=.06)
crates(52.4,18.2,0,0,[2,1]); crates(3.0,20.0,0,90,[2,2]); crates(6.6,5.6,0,20,[2,1]); crates(12.8,14.2,.012,0,[2,1]); crates(12.2,24.6,.012,90,[2,2]); crates(48.6,5.4,0,0,[2,2]); crates(27.4,11.0,0,30,[2,1]); crates(43.6,43.6,TZ-.03,0,[2,1]); crates(12.0,40.6,TZ-.03,90,[3,2]); crates(51.0,31.2,0,0,[2])
for (x,y,r) in ((18.0,33.0,20),(38.6,33.0,-30),(40.2,30.0,-100),(6.2,40.4,30)): prop('standing_chalkboard_01',x,y,TZ-.03 if y>36 else 0,r,mat='wood',shrink=.12)
prop('fire_hydrant',40.3,11.0,0,90,parts=[n for n in load('fire_hydrant')][:5],mat='metal') if False else None
for (x,y) in ((28.5,15.6),(30.2,30.9),(20.6,20.8),(34.0,21.4)): bigpot(x,y,0,1.45)
prop('covered_car',50.6,13.0,0,88,mat='cloth',shrink=.12,dens=.8); prop('covered_car',3.2,30.0,0,95,mat='cloth',shrink=.12,dens=.8)
prop('hand_truck',22.4,12.0,0,110,col=False); prop('metal_trash_can',47.7,24.8,0,60,mat='metal',shrink=.1); prop('cardboard_box_01',21.0,7.8,0,20,s=1.2,mat='wood'); prop('cardboard_box_01',34.8,7.2,0,60,s=1.2,mat='wood'); prop('cardboard_box_01',35.2,7.7,0,10,mat='wood')
# ----- 挡视线的实体：木屋、报亭、隔墙、拱门 -----
def hut(x,y,r,w=3.4,d=2.4,h=2.5):
    M=T(x,y,0,r); q=lambda n,a,b,c,hx,hy,hz,m,de=.8,uv=1.4,bv=0: setattr(cube(n,0,0,0,hx,hy,hz,m,dens=de,uv=uv,bev=bv),'matrix_world',M@Matrix.Translation((a,b,c)))
    q('wall_hut',0,0,h/2,w/2,d/2,h/2,WOOD); q('foot',0,0,.1,w/2+.06,d/2+.06,.1,OLD,.6,2,.02)
    for sx in (-1,1):
        for sy in (-1,1): q('beam_h',sx*w/2,sy*d/2,h/2,.07,.07,h/2+.02,GREEN,.5)
    for sy in (-1,1):
        q('beam_h',0,sy*(d/2+.02),1.0,w/2-.1,.05,.05,GREEN,.5); q('beam_h',0,sy*(d/2+.02),2.15,w/2-.1,.05,.05,GREEN,.5)
        for i in range(3): q('wall_hs',-w/3+i*w/3,sy*(d/2+.03),1.58,w/6-.07,.025,.5,GREEN,.6)
        awning(M@Matrix.Rotation(math.pi if sy>0 else 0,4,'Z')@Matrix.Translation((0,-d/2-.02,2.32)),w-.1,.85,AW[int(x+y)%3],.3)
    a,b,c=w/2+.3,d/2+.3,h; V=[(-a,-b,c),(a,-b,c),(a,b,c),(-a,b,c),(-a+b*.9,0,c+.95),(a-b*.9,0,c+.95)]
    for f in ((0,1,5,4),(2,3,4,5),(3,0,4),(1,2,5)):
        P=[Vector(V[i]) for i in f]; u=(P[1]-P[0]).normalized(); n=u.cross(P[-1]-P[0]).normalized(); v=n.cross(u); me=bpy.data.meshes.new('roof_t'); me.from_pydata(P,[],[list(range(len(P)))]); l=me.uv_layers.new(name='UVMap')
        for i,p in enumerate(P): l.data[i].uv=((p-P[0]).dot(u)/2.2,(p-P[0]).dot(v)/2.2)
        me.materials.append(TILE); o=bpy.data.objects.new('roof_t',me); S.collection.objects.link(o); o.matrix_world=M; o['dens']=.4; INST.append(o)
    q('roof_soffit',0,0,h-.03,a-.03,b-.03,.03,WOOD,.4); box(x,y,h/2+.2,w/2+.05,d/2+.05,h/2+.2,r,'wood')
for a in ((21.6,11.6,4),(32.6,12.4,-86),(22.0,28.6,92),(33.2,28.8,176),(5.0,37.9-26.6,3),(50.6,34.0-1.2,90)): hut(*a)
def kiosk(x,y):      # 八角报亭
    lathe('wall_ki',x,y,0,[(1.42,0),(1.42,.5),(1.32,.56),(1.32,2.35),(1.45,2.42),(1.45,2.6)],GREEN,8,.9); lathe('roof_ki',x,y,2.58,[(1.85,0),(1.8,.08),(1.1,.55),(.42,.95),(.2,1.1),(.12,1.5),(0,1.75)],flat('copper',(.14,.27,.24),.55,.2),8,.5)
    for i in range(8): q=math.pi*(i+.5)/4+math.pi/8; c=cube('wall_kp',0,0,0,.36,.02,.72,[YP,WP][i%2],dens=.6,uv=1.6); c.matrix_world=T(x+1.25*math.cos(q),y+1.25*math.sin(q),1.45,math.degrees(q)+90)
    for r in (0,45): box(x,y,1.5,1.38,.6,1.5,r,'wood'); box(x,y,1.5,.6,1.38,1.5,r,'wood')
kiosk(27,6.2)
def wall(x0,y0,x1,y1,h=3.3,z=0,arch=0):      # 石隔墙；arch 为拱门宽度
    L=math.hypot(x1-x0,y1-y0); r=math.degrees(math.atan2(y1-y0,x1-x0)); cx,cy=(x0+x1)/2,(y0+y1)/2; M=T(cx,cy,z,r)
    if arch:
        archface('wall_gt',M@Matrix.Translation((0,-.3,0)),L,h,arch,h-1.0-arch/2+.3,.6,STONE,dens=.9)
        for s in (-1,1): c=M@Vector((s*(arch/2+(L-arch)/4),0,0)); box(c.x,c.y,z+h/2,(L-arch)/4,.3,h/2,r,'stone')
        c=M@Vector((0,0,0)); box(c.x,c.y,z+h-.35,arch/2,.3,.35,r,'stone')
    else: o=cube('wall_gt',0,0,0,L/2,.28,h/2,OLD,dens=.9,uv=2.4); o.matrix_world=M@Matrix.Translation((0,0,h/2)); box(cx,cy,z+h/2,L/2,.28,h/2,r,'stone')
    o=cube('kerb_cp',0,0,0,L/2+.08,.38,.09,STONE,dens=.6,uv=2,bev=.025); o.matrix_world=M@Matrix.Translation((0,0,h+.07))
    for s in (-1,1):
        if not arch: o=cube('pier_w',0,0,0,.34,.36,h/2+.12,STONE,dens=.8,uv=1.8,bev=.02); o.matrix_world=M@Matrix.Translation((s*(L/2-.2),0,h/2+.12)); p=M@Vector((s*(L/2-.2),0,0)); ball('ball',(p.x,p.y,z+h+.45),.24,STONE,.4,14)
wall(.0,17.2,4.6,17.2); wall(4.9,26.2,9.0,26.2); wall(47.0,15.4,50.3,15.4); wall(50.9,23.6,54.0,23.6)
wall(15.6,36.5,15.6,46,3.9,TZ-.03,2.8); wall(38.6,36.5,38.6,46,3.9,TZ-.03,2.8)
wall(24.6,34.0-1.6-.8,29.4,34.0-1.6-.8,2.3) if False else None
for (x,ys) in ((ax1-.25,(16.5,25.5)),(ax0+.25,(13.5,19.5,28.5))):      # 拱廊里封上几个拱：木隔板
    for y in ys: cube('wall_pl',x,y,1.75,.05,1.16,1.75,WOOD,dens=.8,uv=1.4); box(x,y,1.75,.06,1.2,1.75,0,'wood')
# 路灯与灯串
LAMPS=[]
def lamp(x,y,z=0):
    prop('street_lamp_01',x,y,z,0,s=1,col=False); box(x,y,z+1.5,.11,.11,1.5,0,'metal'); LAMPS.append((x,y,z+3.3,55,(1,.62,.30)))
for (x,y) in ((18.2,17.6),(36.0,17.6),(18.2,29.4),(35.9,26.2),(30.6,5.0),(49.8,20.8),(5.4,17.0)): lamp(x,y)
for (x,y) in ((16.0,38.4),(38.0,38.4)): lamp(x,y,TZ-.03)
for y in (13,21,29): lathe('lamp',12.5,y,2.85,[(.05,.30),(.10,.24),(.16,.02),(.15,0)],STEEL,8,.3); ball('bulb',(12.5,y,2.92),.06,BULB,.05); pipe(12.5,y,3.1,12.5,y,3.8,.012,RUB); LAMPS.append((12.5,y,2.7,40,(1,.62,.30)))
LAMPS.append((44,21,2.7,40,(1,.62,.30))); ball('bulb',(44,21,2.9),.06,BULB,.05); pipe(44,21,2.9,44,21,3.5,.012,RUB)
for (p,q,s) in (((16.0,14,5.4),(41,14,5.6),1.2),((16.0,20,5.4),(27,33.6,5.9),1.0) if False else ((16.0,29,5.4),(41,28,5.4),1.3),((16.0,14,5.4),(27,0.4,3.6),.6),((41,11,5.4),(37.4,.4,3.4),.5),((47,14,4.6),(54,15.5,4.8),.4),((47,28,4.6),(54,30,4.8),.4),((0,18,4.6),(9,17,4.4),.4)): lights(p,q,s,22 if abs(p[0]-q[0])>15 else 12)
for sd,ln,p in (('W',ax1,12),('W',ax1,30),('E',bx0,24.0+4.4),('W',bx1,16.4),('W',0,20.6),('E',W,24.6)): on(sd,ln,p,2.9 if ln!=ax1 else 4.6,'street_lamp_02',s=.8,off=.1)
AC=list(load('exterior_aircon_unit'))
for (sd,ln,p,z) in (('W',bx1,10.4,3.4),('E',W,16.4,3.4),('W',0,14.0,3.4)): on(sd,ln,p,z,'exterior_aircon_unit',[AC[0]])
# 晾衣绳
CL=[flat('cloth_a',(.62,.58,.52),.95),flat('cloth_b',(.42,.12,.09),.95),flat('cloth_c',(.13,.22,.33),.95)]
for (p,q) in (((47,26,6.2),(54,26.6,6.4)),((0,24,6.2),(9,23.4,6.0)),((47,11.4,6.4),(54,11,6.4))):
    P=cable(p,q,.18,10)
    for i in range(1,9):
        if random.random()<.75: a,b=P[i],P[i+1]; h=random.uniform(.5,.95); t_=(b-a)*.86; poly('awn',[a,a+t_,a+t_+Vector((0,.05,-h)),a+Vector((0,.05,-h))],[(0,1,2,3)],random.choice(CL),.3,1)
decal('decal_a',stencil('decal_a','B1',256,256,(240,200,70),190),T(40.9,24.6,1.9,-90),.5,.5)
SP=[(2.6,3.0,0),(3.0,15.0,0),(3.2,25.6,0),(2.6,41.0,0),(13.0,42.6,0),(27.0,41.4,0),(41.6,42.0,0),(51.0,41.4,0),(50.4,26.2,0),(50.6,7.6,0),(39.0,6.0,0),(30.0,5.0,0),(16.2,4.4,0),(12.6,19.0,0),(20.6,24.6,0),(34.0,23.4,0),(44.2,21.0,0),(27.0,31.4,0)]
finish('oldtown',[W,D],SP,'belfast_sunset_puresky',246,17,sun=(9,(1,.60,.32)),sky=.62,skymax=3.5,lamps=LAMPS,navY=1.65,start=[3,14],pose=[24,6])
