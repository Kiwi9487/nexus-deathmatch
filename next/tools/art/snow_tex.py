"""雪山专用贴图，全部现算，不需要 Blender。python3 snow_tex.py [trail|ice|grade|pad|signs|all]
trail.png  整片雪地一张（4096×3072，每像素 3 厘米）：RG 法线（含地形坡度、脚印、车辙、风纹），B 踩实程度，A 积雪厚度（0 是露出的地面）
ice_*.png  冰洞的贝壳状凹面、裂纹和气泡；snowd_*.png 雪的细颗粒；其余是给 Poly Haven 贴图调色和自己画的标牌"""
import sys,os,math,json
import numpy as np
from PIL import Image,ImageDraw,ImageFont,ImageFilter
from scipy.ndimage import gaussian_filter,map_coordinates,distance_transform_edt,zoom
from scipy.spatial import cKDTree
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import snow_plan as P
OUT='/home/user/art/out'; PH='/home/user/art/src/ph/t'; os.makedirs(OUT,exist_ok=True)
RS=np.random.RandomState(11)
def save(a,n): Image.fromarray((np.clip(a,0,1)*255+.5).astype('uint8')).save(f'{OUT}/{n}.png')
def tnoise(N,f,seed,oct=5,gain=.5,ani=(1,1)):
    """首尾相接的噪声，0 到 1"""
    r=np.random.RandomState(seed); o=np.zeros((N,N),np.float32); a=1; t=0
    for k in range(oct):
        fy,fx=int(f*2**k*ani[1]),int(f*2**k*ani[0]); g=r.rand(fy,fx).astype(np.float32); g=np.pad(g,2,mode='wrap')
        y=(np.arange(N)+.5)/N*fy+1.5; x=(np.arange(N)+.5)/N*fx+1.5; Y,X=np.meshgrid(y,x,indexing='ij'); o+=a*map_coordinates(g,[Y,X],order=3,mode='nearest'); t+=a; a*=gain
    return o/t
def nor(h,px,k=1.):
    """h 和 px 都用米；y 轴朝上（第 0 行在最下）"""
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))/(2*px)*k; dy=(np.roll(h,-1,0)-np.roll(h,1,0))/(2*px)*k; l=np.sqrt(dx*dx+dy*dy+1); return np.dstack([-dx/l,-dy/l,1/l])

# ---------- 雪地 ----------
WALKS=[ # 踩出来的小路：(点, 宽, 人次)
 ([(9,52),(10,40),(10,26),(12,14),(21,9.4),(30,9.8),(38,9.8)],1.1,34),([(50,7),(58,7.6),(66,8.4),(76,10.4),(84,13)],1.1,30),
 ([(12,50),(24,51.4),(33,50.6),(44,50),(52,46),(58.2,41)],1.3,36),([(52,46),(62,44.6),(74,45.6),(87,47.8),(98,50),(110,49.6),(117,47)],1.3,40),([(47,50),(56,56.2),(63,57.4),(72,56.4),(84,56)],1.0,24),
 ([(9.6,54),(10,64),(11,74)],1.1,26),([(42.4,18),(42.6,30),(43,40),(47,46)],.9,20),([(48,57),(48,66),(48.6,76)],.9,18),([(88.3,44),(94,50)],.9,14),([(88.3,33.6),(89,28),(85,24),(79.4,23.4)],1.0,22),
 ([(89,28),(95,24),(102,19.6),(110,18.4),(111,28),(111,39),(114,46)],1.1,28),([(112,50),(111,56)],1.2,18),([(96,57),(98,52),(104,50)],1.2,16),([(84,13),(92,8.6),(101,7)],.9,12),([(82,15),(84,24)],.9,12),
]
TRACKS=[ # 履带和车轮：(点, 轮距, 每条宽, 齿距, 深)
 ([(12,57),(20,53.6),(30,53),(41,51.6),(50,50.4)],2.1,.42,.10,.045),([(119,47),(110,52.6),(101,53.4),(96.6,58),(96.4,65)],1.9,.80,.16,.055),([(117.6,41),(113,49),(111,56.4)],2.0,.42,.10,.04),([(117,51),(119.6,54)],.9,.32,.08,.03),
]
def curve(p,step):
    p=np.array(p,float); q=np.vstack([p[0]*2-p[1],p,p[-1]*2-p[-2]]); o=[]
    for i in range(1,len(q)-2):
        n=max(2,int(np.hypot(*(q[i+1]-q[i]))/step)); t=np.linspace(0,1,n,endpoint=False)[:,None]; a,b,c,d=q[i-1],q[i],q[i+1],q[i+2]
        o.append(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t**2+(3*b-a-3*c+d)*t**3))
    o=np.vstack(o+[p[-1:]]); s=np.r_[0,np.cumsum(np.hypot(*np.diff(o,axis=0).T))]; u=np.arange(0,s[-1],step); return np.c_[np.interp(u,s,o[:,0]),np.interp(u,s,o[:,1])],u
def trail(NX=4096,NY=3072):
    px=P.W/NX; H,_=P.build(); P.COL.clear()
    y=(np.arange(NY)+.5)*px/P.CELL; x=(np.arange(NX)+.5)*px/P.CELL; Y,X=np.meshgrid(y,x,indexing='ij'); base=map_coordinates(H.astype(np.float32),[Y,X],order=3,mode='nearest').astype(np.float32); X=(X*P.CELL).astype(np.float32); Y=(Y*P.CELL).astype(np.float32)
    walk=np.asarray(Image.fromarray((P.inside(P.WALK).astype('uint8')*255)).resize((NX,NY),Image.BILINEAR))>127; edge=(distance_transform_edt(zoom(walk[::4,::4],1)).astype(np.float32)*px*4); edge=np.asarray(Image.fromarray(edge).resize((NX,NY),Image.BILINEAR))
    comp=np.zeros((NY,NX),np.float32); m=np.zeros((NY,NX),np.float32)
    def stamp(cx,cy,r,f):
        i0,i1,j0,j1=max(0,int((cx-r)/px)),min(NX,int((cx+r)/px)+2),max(0,int((cy-r)/px)),min(NY,int((cy+r)/px)+2)
        if i1<=i0 or j1<=j0: return
        s=np.s_[j0:j1,i0:i1]; f(s,X[s]-cx,Y[s]-cy)
    # 踩实的小路：中间压平
    for (p,w,n) in WALKS:
        c,u=curve(p,.25)
        for (a,b) in c:
            def f(s,dx,dy): comp[s]=np.maximum(comp[s],np.exp(-(dx*dx+dy*dy)/(w*w)*1.3)*.85)
            stamp(a,b,w*2,f)
    f1=P.fbm(X[::4,::4]*.55,Y[::4,::4]*.55,3).astype(np.float32); f1=np.asarray(Image.fromarray(f1).resize((NX,NY),Image.BICUBIC)); comp=np.clip(comp+f1*.45*(comp>.04),0,1)
    # 风纹：只留在没人踩的地方；斜着吹的风，顺风拉长
    a=math.radians(18); U=X*math.cos(a)+Y*math.sin(a); V=-X*math.sin(a)+Y*math.cos(a); half=np.s_[::2,::2]
    up=lambda q: np.asarray(Image.fromarray(q.astype(np.float32)).resize((NX,NY),Image.BICUBIC))
    w1=up(P.fbm(U[half]*.55,V[half]*2.1,1,3)); w2=up(P.fbm(U[half]*2.6,V[half]*.9,5,3)); wild=np.clip(1-comp*2.2,0,1); m+=wild*(.055*w1+.022*np.maximum(w2+.08,0))
    # 踩过的雪：小坑洼
    l1=up(P.fbm(X[half]*3.1,Y[half]*3.1,2,3)); m+=np.clip(comp*1.6,0,1)*.030*l1
    # 边上堆着铲开的雪块
    k=np.clip(1-abs(edge-.7)/.8,0,1); l2=up(np.abs(P.fbm(X[half]*2.2,Y[half]*2.2,7,3))); m+=k*.11*np.clip(l2*2.6-.18,0,.6)
    # 车辙：两条，齿纹横着；两侧挤出一道边
    for (p,g,tw,pit,dep) in TRACKS:
        c,u=curve(p,.02); t=np.gradient(c,axis=0); t/=np.hypot(*t.T)[:,None]+1e-9; nn=np.c_[-t[:,1],t[:,0]]
        for sd in (-1,1):
            q=c+nn*sd*g/2; tr=cKDTree(q); lo=q.min(0)-tw*1.6; hi=q.max(0)+tw*1.6; s=np.s_[max(0,int(lo[1]/px)):int(hi[1]/px)+1,max(0,int(lo[0]/px)):int(hi[0]/px)+1]
            pts=np.c_[X[s].ravel(),Y[s].ravel()]; dd,ii=tr.query(pts,distance_upper_bound=tw*1.5); ok=np.isfinite(dd); v=np.zeros(len(pts),np.float32); cc=v.copy(); jj=ii[ok]; lat=((pts[ok]-q[jj])*nn[jj]).sum(1); d=dd[ok]
            fade=np.clip(.75+.9*(np.interp(u[jj],np.arange(0,u[-1]+2,1.5),RS.rand(len(np.arange(0,u[-1]+2,1.5))))-.5),0,1); ins=np.clip((tw/2-d)/.04,0,1); rim=np.exp(-((d-tw/2-.05)/.06)**2)
            tooth=np.clip(np.sin((u[jj]+np.abs(lat)*(.7 if tw<.6 else 0))*2*np.pi/pit)*1.6+.3,-.4,1); v[ok]=(-dep*ins*(.62+.38*tooth)+dep*.55*rim)*fade; cc[ok]=ins*.95*fade
            sh=X[s].shape; v=v.reshape(sh); cc=cc.reshape(sh); m[s]=np.where(cc>.05,v+m[s]*.25,m[s]+v); comp[s]=np.maximum(comp[s],cc)
    # 脚印：左右交替，前掌和后跟，边上微微鼓起；越走越多的地方互相盖住
    def foot(cx,cy,an,sc,dep):
        ca,sa=math.cos(an),math.sin(an)
        def f(s,dx,dy):
            u=(dx*ca+dy*sa)/sc; v=(-dx*sa+dy*ca)/sc
            q=np.minimum(((u-.055)/.105)**2+(v/.056)**2,((u+.085)/.062)**2+(v/.045)**2); ins=np.clip((1.25-q)/.6,0,1); rim=np.exp(-(q-1.9)**2/.5)*.35; m[s]=m[s]*(1-.6*ins)-dep*ins*(1+.25*np.cos(u*170)*(u>-.03))+dep*rim*(1-ins); comp[s]=np.maximum(comp[s],ins*.7)
        stamp(cx,cy,.32*sc,f)
    for (p,w,n) in WALKS:
        for i in range(round(n*.5)):
            c,u=curve(p,.05); age=RS.uniform(.35,1); off=RS.randn()*w*.55; back=RS.rand()<.45; st=RS.uniform(.68,.82); L=u[-1]; a0,a1=sorted(RS.uniform(-.2*L,1.2*L,2)); wob=RS.uniform(0,6.28); s=max(a0,0); k=0
            if back: c=c[::-1]
            while s<min(a1,L-.3):
                j=int(s/.05); d=c[min(j+4,len(c)-1)]-c[max(j-4,0)]; an=math.atan2(d[1],d[0]); o=off+.28*math.sin(s*.35+wob)+(.095 if k%2 else -.095); foot(c[j][0]-math.sin(an)*o+RS.randn()*.02,c[j][1]+math.cos(an)*o,an+RS.randn()*.10+(-.12 if k%2 else .12),RS.uniform(.95,1.12),RS.uniform(.024,.042)*age); s+=st*RS.uniform(.92,1.08); k+=1
    for i in range(46):      # 离开小路乱走的几串
        q=(RS.uniform(5,121),RS.uniform(6,60)); an=RS.uniform(0,6.28)
        if not P.WALK.contains(P.Point(*q)): continue
        for k in range(RS.randint(8,30)):
            an+=RS.randn()*.08; q=(q[0]+math.cos(an)*.74,q[1]+math.sin(an)*.74)
            if not P.WALK.buffer(-.6).contains(P.Point(*q)): break
            o=.1 if k%2 else -.1; foot(q[0]-math.sin(an)*o,q[1]+math.cos(an)*o,an,1.05,.05)
    # 雪的厚度：停机坪被旋翼吹干净，门口和热源旁化开，风口薄
    th=np.clip(.75+f1*1.1+up(P.fbm(X[half]*.13,Y[half]*.13,4,3))*1.0,.42,1); hx,hy,_=P.HELI; d=np.hypot(X-hx,Y-hy); swept=np.clip((8.6-d)/3.0,0,1); th=th*(1-swept)+swept*np.clip(.40+f1*1.5+l1*.5,0,1)
    for (x0,y0,r,k) in [(57.6,41.2,1.8,.75),(62.7,57.2,2.2,.85),(88.4,33,1.9,.7),(88.4,44.6,1.8,.7),(96.3,57.4,3.0,.45),(110.9,55,2.4,.6),(37.0,9.9,1.8,.7),(52,6.7,1.8,.7),(42.2,17.9,1.7,.7),(80,23,1.6,.6),(71,57.6,1.6,.7),(66,56.4,1.4,.5),(80.6,29.8,1.7,.6)]: q=np.clip(1-np.hypot(X-x0,Y-y0)/r,0,1)**.7; th-=q*k*(1+f1*1.2)
    th-=np.clip(comp-.72,0,1)*.55*np.clip(f1*2+.6,0,1); ice=np.zeros_like(th)
    th=np.clip(th,0,1); m*=np.clip(th*2.2,.12,1)
    n=nor(base+m,px); a=np.dstack([n[...,0]*.5+.5,n[...,1]*.5+.5,np.clip(comp,0,1),.06+.94*th]); save(a[::-1],'trail')
    np.save(OUT+'/trail_h.npy',(base+m)[1::2,1::2].astype(np.float16)); print('trail',m.min(),m.max(),comp.mean(),th.mean())

# ---------- 冰和雪的细节，首尾相接 ----------
def worley(N,n,seed,ani=1.):
    r=np.random.RandomState(seed); p=r.rand(n,2); q=np.vstack([p+[i,j] for i in (-1,0,1) for j in (-1,0,1)]); t=cKDTree(q*[1,ani]); y,x=np.mgrid[0:N,0:N]/N; d,i=t.query(np.c_[x.ravel(),y.ravel()*ani],k=3); return d.reshape(N,N,3).astype(np.float32),i.reshape(N,N,3)
def ice(N=1024):
    # 冰川冰洞的壁面是融水和风刻出来的贝壳状浅坑，坑和坑之间是锐利的脊
    y,x=np.mgrid[0:N,0:N]/N; wx,wy=(tnoise(N,4,21)-.5)*.10,(tnoise(N,4,22)-.5)*.10
    def scal(n,s,ani):
        d,_=worley(N,n,s,ani); f=np.minimum(d[...,0]*math.sqrt(n),1.2); f=map_coordinates(f,[((y+wy)%1)*N,((x+wx)%1)*N],order=1,mode='wrap'); return f**1.7
    h=scal(26,1,1.35)*.62+scal(110,2,1.3)*.20+tnoise(N,9,23,4)*.10; h=gaussian_filter(h,1.2,mode='wrap'); n=nor(h*.20,2.4/N); save(np.dstack([n*.5+.5])[::-1],'ice_nor')
    # 冰里面：发白的裂面、一串串气泡、深浅云絮
    cr=np.zeros((N,N),np.float32)
    for (n_,s,w) in ((7,3,.0045),(16,4,.0025),(40,5,.0014)):
        d,_=worley(N,n_,s); e=d[...,1]-d[...,0]; e=map_coordinates(e,[((y+wy*1.6)%1)*N,((x+wx*1.6)%1)*N],order=1,mode='wrap'); cr=np.maximum(cr,np.exp(-e/w)*(.9 if n_<10 else .55)*np.clip(tnoise(N,3,30+n_)*2.4-.7,0,1))
    bub=np.zeros((N,N),np.float32); r=np.random.RandomState(8)
    for i in range(900): cx,cy=r.rand(2)*N; R_=r.uniform(1,4.5)**1.0; j0,i0=int(cy),int(cx); k=int(R_)+2; yy,xx=np.mgrid[-k:k+1,-k:k+1]; dd=np.hypot(xx,yy); v=np.clip(1-np.abs(dd-R_*.75)/1.1,0,1)*.7+np.clip(1-dd/R_,0,1)*.35; bub[(j0+yy)%N,(i0+xx)%N]=np.maximum(bub[(j0+yy)%N,(i0+xx)%N],v)
    save(np.dstack([cr,bub*np.clip(tnoise(N,3,41)*3-1.1,0,1),tnoise(N,3,42,6,.55)]),'ice_in'); print('ice')
def snowd(N=1024):
    # 雪的细部：结块、颗粒；B 通道是会闪的雪晶（每颗一个随机方向由着色器给）
    h=tnoise(N,6,51,4,.55)*.022+np.clip(tnoise(N,26,52,3,.6)-.45,0,1)*.022+tnoise(N,120,53,2,.6)*.0035; d,_=worley(N,1500,54); h-=np.clip(.35-d[...,0]*math.sqrt(1500),0,1)*.004*(tnoise(N,5,55)>.5); n=nor(h,1.6/N); cav=np.clip((h-gaussian_filter(h,14,mode='wrap'))/.012+.5,0,1); save(np.dstack([n[...,0]*.5+.5,n[...,1]*.5+.5,cav])[::-1],'snowd_nor'); print('snowd')

# ---------- 调色 ----------
def grade(name,src,mean,sat=.2,con=1.,res=None,tint=(1,1,1)):
    p=src if src.startswith('/') else f'{PH}/{src}/Diffuse.jpg'; a=np.asarray(Image.open(p).convert('RGB')).astype(np.float32)/255; a=a**2.2; g=(a@np.array([.3,.59,.11],np.float32))[...,None]; m=g.mean(); q=a.mean((0,1))/m
    o=(g/m)**con*(1-sat)+(a/m/q*(1+(q-1)*.35))*sat; o=o*np.array(mean,np.float32)*np.array(tint,np.float32); Image.fromarray((np.clip(o,0,1)**(1/2.2)*255+.5).astype('uint8')).save(f'{OUT}/tex_{name}.jpg',quality=94)
def grades():
    M='/home/user/art/src/ph/m/'
    for k,f in (('rock_face_01','rock_face_01_diff'),('rock_face_02','rock_face_02_diff'),('namaqualand_cliff_01','namaqualand_cliff_01_diff'),('namaqualand_cliff_02','namaqualand_cliff_02_diff'),('mountainside','mountainside_diff'),('boulder_01','boulder_01_diff'),('namaqualand_boulder_03','namaqualand_boulder_03_diff'),('namaqualand_boulder_04','namaqualand_boulder_04_diff'),('namaqualand_boulder_02','namaqualand_boulder_02_diff')):
        c=[os.path.join(d,x) for d,_,l in os.walk(M+k) for x in l if 'diff' in x]; grade('rk_'+k,c[0],(.135,.138,.147),.22,.92)       # 高山片麻岩：冷灰，留一点原来的锈色
    grade('rk_far','rock_face_03',(.135,.138,.147),.2,1.1)
    grade('conc_board','concrete_layers_02',(.27,.275,.275),.5,1.15); grade('conc_panel','concrete_wall_008',(.33,.335,.33),.25,1.5); grade('conc_floor','concrete_floor_02',(.255,.255,.25),.35,.8); grade('conc_dark','concrete_wall_006',(.17,.165,.16),.6,1.)
    grade('clad_red','box_profile_metal_sheet',(.36,.055,.028),.9,1.1); grade('clad_grey','box_profile_metal_sheet',(.25,.275,.29),.0,1.15); grade('clad_blue','corrugated_iron_03',(.105,.17,.225),.6,1.2); grade('plank_crate','brown_planks_03',(.27,.19,.115),.75,1.0); grade('bag','hessian_230',(.22,.20,.15),.5,1.1); grade('canvas','rough_linen',(.085,.098,.066),.2,1.1); grade('gravel','gray_rocks',(.15,.15,.15),.35,1.)
    # 车漆：同一张旧漆底子换颜色，漆面掉落处露出锈
    a=np.asarray(Image.open(PH+'/green_metal_rust/Diffuse.jpg').convert('RGB')).astype(np.float32)/255; a=a**2.2; rust=np.clip((a[...,0]-a[...,1]*1.05)/.05+.2,0,1)[...,None]; g=a.mean(2,keepdims=True); g=g/np.median(g)
    for n,c in dict(orange=(.60,.150,.018),red=(.40,.030,.022),olive=(.075,.088,.050),white=(.56,.57,.56),grey=(.15,.175,.19)).items(): o=np.array(c,np.float32)*np.clip(g,.5,1.5)**.7*(1-rust)+np.array([.16,.065,.025],np.float32)*rust*g; Image.fromarray((np.clip(o,0,1)**(1/2.2)*255+.5).astype('uint8')).save(f'{OUT}/tex_paint_{n}.jpg',quality=94)
    print('grades')

# ---------- 停机坪和标牌 ----------
FONT='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def worn(N,seed,lo=.34): return np.clip((tnoise(N,10,seed,5,.6)-lo)*7,0,1)
def pad(N=2048,S=20.):
    q=N/S; im=Image.new('L',(N,N),0); d=ImageDraw.Draw(im); c=N/2
    for r,w in ((7.6,.32),): d.ellipse([c-r*q,c-r*q,c+r*q,c+r*q],outline=255,width=int(w*q))
    h,w,t=2.6*q,1.5*q,.55*q
    for s in (-1,1): d.rectangle([c+s*w-t/2,c-h,c+s*w+t/2,c+h],fill=255)
    d.rectangle([c-w,c-t/2,c+w,c+t/2],fill=255)
    white=np.asarray(im,np.float32)/255; im2=Image.new('L',(N,N),0); d=ImageDraw.Draw(im2); r=8.9
    for k in range(24): d.arc([c-r*q,c-r*q,c+r*q,c+r*q],k*15,k*15+8,fill=255,width=int(.22*q))
    org=np.asarray(im2,np.float32)/255; w_=worn(N,61); base=np.asarray(Image.open(f'{OUT}/tex_conc_floor.jpg').resize((N//4,N//4)),np.float32)/255; base=np.tile(base,(4,4,1)); g=base.mean(2,keepdims=True)/base.mean(); crack=np.exp(-np.abs(tnoise(N,5,62,6,.6)-.5)/.0022)[...,None]*.5
    yel=np.array([.72,.70,.64]); og=np.array([.80,.27,.06]); o=base*(1-.35*tnoise(N,4,63)[...,None]); a=(white*w_)[...,None]; b=(org*w_)[...,None]; o=o*(1-a)+yel*g*a; o=o*(1-b)+og*g*b; o*=1-crack
    sl=np.zeros((N,N),np.float32)
    for k in range(0,int(S)+1,4): sl[max(0,int(k*q)-2):int(k*q)+3]=1; sl[:,max(0,int(k*q)-2):int(k*q)+3]=1
    save(o*(1-.6*sl[...,None]),'tex_pad'); print('pad')
def text(name,w,h,items,bg=None,seed=70,wear=.17):
    """喷漆字：items 为 (字, 中心 x, 中心 y, 高, 颜色) 或 ('poly', 点, 颜色)"""
    im=Image.new('RGBA',(w,h),(*(bg or (0,0,0)),255 if bg else 0)); d=ImageDraw.Draw(im)
    for it in items:
        if it[0]=='poly': d.polygon(it[1],fill=(*it[2],255)); continue
        s,x,y,H_,c=it; f=ImageFont.truetype(FONT,int(H_*1.37)); b=d.textbbox((0,0),s,font=f); d.text((x-(b[0]+b[2])/2,y-(b[1]+b[3])/2),s,font=f,fill=(*c,255))
    a=np.asarray(im,np.float32)/255; N=max(w,h); k=np.asarray(Image.fromarray(worn(512,seed,wear)).resize((N,N),Image.BICUBIC))[:h,:w]
    if bg: a[...,:3]*=(.72+.28*k)[...,None]
    else: a[...,3]*=np.clip(k,0,1)*.94
    save(a,'tex_decal_'+name)
def signs():
    O=(214,92,30); W_=(214,214,206); K=(26,28,30); Y=(222,168,40)
    text('A',512,512,[('A',256,256,400,O)]); text('B',512,512,[('B',256,256,400,O)],seed=71)
    text('toA',1024,384,[('A',250,192,250,W_),('poly',[(430,150),(720,150),(720,80),(900,192),(720,304),(720,234),(430,234)],W_)],seed=72); text('toB',1024,384,[('B',250,192,250,W_),('poly',[(430,150),(720,150),(720,80),(900,192),(720,304),(720,234),(430,234)],W_)],seed=73)
    text('toBl',1024,384,[('B',774,192,250,W_),('poly',[(594,150),(304,150),(304,80),(124,192),(304,304),(304,234),(594,234)],W_)],seed=74); text('toAl',1024,384,[('A',774,192,250,W_),('poly',[(594,150),(304,150),(304,80),(124,192),(304,304),(304,234),(594,234)],W_)],seed=75)
    text('station',2048,256,[('KARSTEIN  2870 m',1024,128,150,W_)],seed=76); text('hangar',1024,512,[('02',512,256,380,W_)],seed=77); text('radar',1024,512,[('R-7',512,256,330,W_)],seed=78)
    text('warn',512,512,[('poly',[(256,40),(480,440),(32,440)],Y),('poly',[(256,96),(432,412),(80,412)],K),('!',256,300,190,Y)],seed=79); text('fuel',1024,256,[('JET A-1',512,128,150,(180,40,30))],seed=80); text('ex',1024,256,[('KARSTEIN',512,88,96,W_),('ARCTIC SURVEY',512,190,54,W_)],seed=81,wear=.15); text('cargo',512,256,[('KSB 114',256,90,70,K),('NO STEP',256,190,46,K)],seed=82)
    text('heli',1024,256,[('RESCUE',512,128,150,W_)],seed=83); s=Image.new('L',(1024,64),0); d=ImageDraw.Draw(s); [d.polygon([(x,64),(x+64,64),(x+128,0),(x+64,0)],fill=255) for x in range(-128,1024,128)]; k=worn(1024,84)[:64]; a=np.asarray(s,np.float32)[...,None]/255; save(np.dstack([a*np.array(Y)/255+(1-a)*np.array(K)/255,np.clip(k+.25,0,1)]),'tex_decal_haz'); print('signs')
if __name__=='__main__':
    w=sys.argv[1:] or ['all']
    for k,f in dict(ice=ice,snowd=snowd,grade=grades,pad=pad,signs=signs,trail=trail).items():
        if k in w or 'all' in w: f()
