"""匪方四人：便装底子 + gear.py 的装备。衣服重新配色做旧，手套、头套、泥点按三维位置画进贴图。"""
import glob, math
import numpy as np
from PIL import Image, ImageFilter
from mathutils import Vector
from gear import Body, Kit, TORSO, frame, strap, limb, blur, fbm
SRC = '../Adults/'
# top/legs/shoe：按亮度重新上色的目标色；skin：肤色倍率；glove：手套颜色；mask：蒙住的部位
STREET = dict(
 raider=dict(src='Delivery_Male_01', skin=(.70,.675,.655), sat=.62, top=dict(mul=(.62,.50,.46)), legs=dict(mul=(.60,.60,.62)), shoe=dict(mul=(1.5,1.25,1.0)), hat=dict(mul=(1.15,1.05,.95)), glove=(.075,.068,.06), tips=1, knee=.5,
   atlas=dict(base=(.195,.19,.145), strap=(.17,.165,.13), cloth=(.42,.36,.27), band=(.36,.035,.028))),
 drifter=dict(src=SRC+'Male_Adult_18', skin=(1.05,1.05,1.05), sat=.8, top=dict(mul=(.60,.55,.47)), legs=dict(mul=(1.5,1.3,1.02)), shoe=dict(mul=(.8,.7,.55)), glove=None, wrap=('print',(.27,.035,.028),(.50,.44,.36)), knee=.45,
   atlas=dict(base=(.16,.135,.10), strap=(.12,.105,.08), cloth=(.50,.13,.09), band=(.36,.035,.028), pattern=2)),
 boss=dict(src=SRC+'Male_Adult_05', drop=('opacity',), skin=(.62,.60,.585), sat=.7, top=dict(mul=(.42,.40,.34)), legs=dict(mul=(1.05,1.0,.86)), shoe=dict(mul=(.6,.52,.45)), glove=(.17,.12,.075), knee=.35,
   atlas=dict(base=(.10,.095,.08), strap=(.075,.072,.065), cloth=(.33,.31,.24), band=(.36,.035,.028), pattern=1)),
 viper=dict(src=SRC+'Male_Adult_20', skin=(.56,.56,.555), sat=.85, top=dict(mul=(1.18,.98,.80)), legs=dict(mul=(.92,.90,.86)), shoe=dict(mul=(.55,.5,.45)), glove=(.06,.058,.055), tips=1, mask='hood', wrap=('knit',(.115,.110,.104),None), knee=.4,
   atlas=dict(base=(.235,.20,.15), strap=(.155,.135,.105), cloth=(.10,.095,.09), band=(.36,.035,.028))),
)
def posmap(ME, mi, N=1024):
    """每个贴图像素对应的三维位置和主要骨骼"""
    me = ME.data; me.calc_loop_triangles(); uv = me.uv_layers[0].data; vg = [g.name for g in ME.vertex_groups]; dom = [vg[max(v.groups,key=lambda g:g.weight).group] if v.groups else '' for v in me.vertices]; ids = {n:i for i,n in enumerate(sorted(set(dom)))}
    P = np.zeros((N,N,3),np.float32); B = np.full((N,N),-1,np.int16); co = np.array([v.co for v in me.vertices],np.float32)
    for t in me.loop_triangles:
        if t.material_index != mi: continue
        q = np.array([uv[l].uv for l in t.loops]); q = np.column_stack([q[:,0]*N,(1-q[:,1])*N]); lo = np.floor(q.min(0)-1).astype(int).clip(0,N-1); hi = np.ceil(q.max(0)+1).astype(int).clip(0,N-1); y,x = np.mgrid[lo[1]:hi[1]+1,lo[0]:hi[0]+1]; a,b,c = q; D = (b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
        if abs(D) < 1e-9: continue
        w0 = ((b[1]-c[1])*(x+.5-c[0])+(c[0]-b[0])*(y+.5-c[1]))/D; w1 = ((c[1]-a[1])*(x+.5-c[0])+(a[0]-c[0])*(y+.5-c[1]))/D; w2 = 1-w0-w1; e = -1.2/max(1,math.sqrt(abs(D))); k = (w0 >= e)&(w1 >= e)&(w2 >= e); v = co[list(t.vertices)]
        P[y[k],x[k]] = w0[k][:,None]*v[0]+w1[k][:,None]*v[1]+w2[k][:,None]*v[2]; w = np.stack([w0[k],w1[k],w2[k]]).argmax(0); B[y[k],x[k]] = np.array([ids[dom[i]] for i in t.vertices])[w]
    return P, B, ids
def smooth(x,a,b): t = np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def up(a, S): return np.asarray(Image.fromarray(a).resize((S,S),Image.BILINEAR))
def street(ME, A, C, T, names, D):
    J = {b.name.replace('Bip01 ','').replace(' ',''):np.array(b.head_local) for b in A.data.bones}
    def save(a,n,q=93): Image.fromarray((np.clip(a,0,1)*255+.5).astype('uint8')).save(f'{D}/{n}.jpg',quality=q)
    for mi,p in enumerate(names):
        if p in C.get('drop',()): continue
        L = lambda k: np.asarray(Image.open(glob.glob(f'{T}*_{p}_{k}.tga')[0]).convert('RGB').resize((2048,2048),Image.LANCZOS)).astype(np.float32)/255
        c = L('color'); n = L('normal').copy(); s = L('specular').mean(2); S = 2048; P,B,ids = posmap(ME,mi); X,Y,Z = [up(P[...,i],S) for i in range(3)]; has = lambda *k: np.asarray(Image.fromarray(np.isin(B,[i for b,i in ids.items() if any(q in b for q in k)]).astype('uint8')*255).resize((S,S),Image.BILINEAR)).astype(np.float32)/255
        g = c.mean(2); rough = (.55,.95); lum = lambda a: a@np.array((.3,.59,.11),np.float32); nz = fbm(S,S,256,7); fine = fbm(S,S,24,8)
        skin = np.zeros((S,S),np.float32)
        if p == 'body':
            sat = (c[...,0]-c[...,2] > .10)&(c[...,0] > .16)|(g > .5)&(c[...,0]-c[...,2] > .06); wr = has('Hand','Finger'); fore = has('Forearm')*(1 if 'Adult_20' in C['src'] else 0); skin = np.clip(wr+fore*sat,0,1); skin *= 1-smooth(-Z,-.95-.35*(fore > .5),-.9-.35*(fore > .5))*0
            if 'Adult_20' in C['src']: skin = np.clip(wr+fore*smooth(c[...,0],.30,.42),0,1)
            else: skin = wr*smooth(c[...,0]-c[...,2],.05,.10)
            yy,xx = np.mgrid[0:S,0:S]/S; leg = ((np.abs(xx-.5) > .205)&(yy < .47)).astype(np.float32)*has('Thigh','Calf','Pelvis','Spine'); shoe = has('Foot','Toe'); shoe = np.maximum(shoe, has('Calf')*(Z < .13)) if 'Delivery' not in C['src'] else np.maximum(shoe,has('Calf')*(g < .16)); leg = leg*(1-shoe); top = np.clip(1-leg-shoe-skin,0,1)
            if C['src'].endswith('Male_Adult_05'):      # 旧马甲：浅色布压成深橄榄，里面的绿毛衣压暗
                v = smooth(c[...,0]-c[...,1],.02,.08)*top; c = c*(1-v[...,None])+v[...,None]*(lum(c)[...,None]*np.array((.50,.46,.33))*.92)
            if C['src'].endswith('Male_Adult_18'): c = np.where(((g > .72)&(yy > .30))[...,None],c*.4,c)      # 露出的白色内衣
            def dye(m,k): nonlocal c; l = lum(c)[...,None]; c2 = (l+(c-l)*C['sat'])*np.array(k['mul'],np.float32); c = c*(1-m[...,None])+c2*m[...,None]
            dye(top,C['top']); dye(leg,C['legs']); dye(shoe,C['shoe']); c = np.where(((shoe > .5)&(c.mean(2) > .42))[...,None],c*.5,c)
            c = c*(1-skin[...,None])+skin[...,None]*c*np.array(C['skin'],np.float32)*(.90+.25*fine[...,None])
            if C.get('glove') is not None:        # 半指战术手套：手背一块硬护板，指根以下是布，露出指节
                tip = has('Finger02','Finger12','Finger22','Finger32','Finger42') if C.get('tips') else 0; arm = {s_: (J[s_+'Forearm'],J[s_+'Hand']) for s_ in 'LR'}; f = np.zeros((S,S),np.float32)
                for s_,(a,b) in arm.items(): d = (b-a)/np.linalg.norm(b-a); t = (X-b[0])*d[0]+(Y-b[1])*d[1]+(Z-b[2])*d[2]; side = (X > .3 if s_ == 'L' else X < -.3); f = np.maximum(f,side*smooth(t,-.045,-.040)); cuff = side*np.exp(-((t+.036)/.007)**2); f = np.maximum(f,cuff)
                f = f*(B_up(has,('Hand','Finger','Forearm')))*(1-tip); gc = np.array(C['glove'],np.float32)*(.65+.9*np.clip(lum(c)/.38,.3,1.6))[...,None]*(.82+.36*fine[...,None]); c = c*(1-f[...,None])+gc*f[...,None]; skin = skin*(1-f)
            # 泥和灰：裤脚、膝盖、鞋、袖口
            low = np.clip(1-Z/.42,0,1)**1.4; kn = np.exp(-(((Z-.50)/.075)**2))*(Y < .02); mud = np.clip((low*1.05+kn*C['knee']+.10)*(nz*1.7-.25)+.30*np.clip(nz-.62,0,1)*3*(Z > .5)*(1-skin),0,.72)*(P_ok(X,Y,Z)); c = c*(1-mud[...,None])+mud[...,None]*(np.array((.33,.265,.18),np.float32)*(.65+.6*fine[...,None])); s = s*(1-.8*mud)
            c *= (1+.06*np.sin((np.mgrid[0:S,0:S].sum(0))*2*np.pi/5))[...,None]*(1-skin[...,None]*.0)
        else:
            rough = (.58,.92); eye = (np.mgrid[0:S,0:S][1]/S < .36)&(np.mgrid[0:S,0:S][0]/S > .60); sk = ~eye; hat = np.zeros((S,S),np.float32)
            if 'Delivery' in C['src']: hat = smooth(-(c[...,0]-c[...,2]),-.075,-.045)*(Z > 1.60)*((np.abs(X) > .05)|(Z > 1.735)); hat = blur(np.repeat(hat[...,None],3,2),3)[...,0]
            tone = np.array(C['skin'],np.float32)*(1+.22*(fine[...,None]-.5))*(1+.16*(nz[...,None]-.5)); l = lum(c)[...,None]; c2 = (l+(c-l)*.86)*tone; c = np.where(sk[...,None],c2,c*np.array((.62,.58,.55)))
            if hat.any(): c = c*(1-hat[...,None])+(np.array((.115,.10,.082))*(l/.20)*(.8+.4*nz[...,None]))*hat[...,None]
            if 'Adult_18' in C['src']: w = (g > .55)&(Z < 1.52); c = np.where(w[...,None],c*.35,c)
            if C.get('mask') == 'hood':        # 针织头套：只露眼睛一条，边缘收口
                ex,ez = np.abs(X), Z-EYE; o = np.maximum(np.abs(ez+.003)/.0185,(ex)/.060); m = smooth(o,1.30,1.42)*sk; rimm = np.exp(-((o-1.10)/.09)**2)*sk; y,x = np.mgrid[0:S,0:S]; knit = .75+.25*np.abs(np.sin(x*np.pi/7))*np.abs(np.sin((y+(x//7%2)*4)*np.pi/8)); base = np.array((.052,.050,.048))*(.72+.55*np.clip(l/.4,0,1.5))*(.8+.45*nz[...,None])*knit[...,None]; c = c*(1-m[...,None])+base*m[...,None]; c *= (1-.55*smooth(o,.80,1.12)*sk)[...,None]; n = n*(1-.45*m[...,None])+np.array((.5,.5,1))*.45*m[...,None]; h = knit*m*.8+rimm*3.0; gx,gy = np.gradient(blur(np.repeat((h/4)[...,None],3,2),1)[...,0]*4,axis=(1,0)); n[...,0] -= gx*.35; n[...,1] += gy*.35; s = s*(1-m); hat = np.maximum(hat,m)
        save(c,p+'_col'); save(n,p+'_nrm',95); lo,hi = rough; r = hi-(hi-lo)*np.clip(s*1.6,0,1); r = r*(1-skin)+skin*(.52+.12*fine) if p == 'body' else np.maximum(r,hat*.95); save(np.dstack([np.ones((S,S)),r,skin]),p+'_orm')
EYE = 1.684
def B_up(has, k): return has(*k)
def P_ok(X,Y,Z): return ((np.abs(X)+np.abs(Y)+np.abs(Z)) > 1e-4).astype(np.float32)

# ---------- 各人的装备 ----------
back = lambda a: abs(a-math.pi/2) < 1.15      # 环从左侧(+x)量起，背后是 90 度
front = lambda a: not abs(a-math.pi/2) < 1.25
def rig(k, B, C, id):
    boss = id == 'boss'
    pk = lambda *a, **q: frame(B,*a,**q)
    if id in ('raider','drifter','viper'):            # 三联弹匣胸挂
        z0,z1 = (1.135,1.275); k.ring(B,z0,z1,.004,.010,'fabric',gap=back); k.ring(B,1.185,1.225,.003,.006,'web',span=.55,rows=3,gap=front)
        for a in (-27,0,27):
            M,W = pk(a,1.205,.012); k.box(M,.088,.150,.030,'pouch',W,bulge=.005)
            for dx in (-.0205,.0205): m = M.copy(); m.translation = M@Vector((dx,.004,.055)); k.box(m,.034,.150,.024,'mag',W,side='mag',bev=.004,bulge=.001,nx=2,ny=3,curve=.010)
        for a,t,w,h,d in ((-58,'flap',.082,.105,.045),(58,'flap',.082,.105,.045)): M,W = pk(a,1.20,.012); k.box(M,w,h,d,t,W,bulge=.010)
    if boss:                                          # 斜挎弹药带 + 前胸板
        k.ring(B,1.10,1.36,.004,.014,'fabric',rows=8,smooth=6,gap=back); [k.ring(B,z,z+.04,.003,.006,'web',span=.55,rows=3,gap=front) for z in (1.13,1.24)]; M,W = frame(B,0,1.235,.006,back=True); k.box(M,.27,.30,.022,'pack',W,bulge=.004,wrap=-.025)
        for a,t in ((-24,'pouch'),(0,'pouch'),(24,'pouch')): M,W = pk(a,1.165,.018); k.box(M,.080,.125,.028,t,W); m = M.copy(); m.translation = M@Vector((0,.004,.040)); k.box(m,.062,.130,.022,'mag',W,side='mag',bev=.004,bulge=.001,nx=2,ny=3,curve=.010)
        M,W = pk(-20,1.300,.018); k.box(M,.070,.085,.024,'flap',W); M,W = pk(55,1.17,.018); k.box(M,.090,.12,.05,'flap',W,bulge=.012)
    # 背带：左右各一条，翻过肩膀，在背后收拢到腰侧
    for sx in (-1,1):
        P = strap(B,sx*.088,.006,8 if not boss else 22,172,c=(0,1.27 if not boss else 1.33),x1=sx*.066); k.ribbon(P,.046 if not boss else .058,.007)
        i = 4; p,nm,w = P[i]; f = (P[i+1][0]-P[i-1][0]).normalized(); s = f.cross(nm).normalized(); from_ = np.array
        k.ribbon([(p-f*.018+nm*.006,nm,w),(p+nm*.0065,nm,w),(p+f*.018+nm*.006,nm,w)],.058,.007,'rubber',.2,W=w)
    M,W = pk(16 if id != 'raider' else -14,1.395,.012); 
    if id != 'drifter': k.box(M,.055,.105,.030,'radio',W,side='rubber',bev=.006,bulge=.001); a = M@Vector((-.016,.014,.05)); k.tube([a,a+Vector((0,0,.03)),a+Vector((0,.004,.16))],lambda t:.0052-.002*t,'rubber',W,6)
    # 腰带和腰包
    k.ring(B_low(k),.955,1.000,.003,.007,'web',span=.55,rows=3)
    L = B_low(k)
    for a,t,w,h,d in ((-62,'flap',.080,.105,.036),(64,'flap',.088,.115,.040),(118,'flap',.11,.12,.046)): M,W = frame(L,a,.965,.010); k.box(M,w,h,d,t,W,bulge=.010)
def B_low(k): return k.low
def pack(k, B, w=.27, h=.36, d=.13, z=1.235):
    M,W = frame(B,0,z,.010,back=True); k.box(M,w,h,d*.72,'pack',{'Bip01 Spine2':.65,'Bip01 Spine1':.35},bev=.034,bulge=.020,nx=5,ny=5,wrap=-.022,curve=-.010); m = M.copy(); m.translation = M@Vector((0,d*.72,-.075)); k.box(m,w*.80,h*.46,.050,'flap',{'Bip01 Spine2':.55,'Bip01 Spine1':.45},bev=.022,bulge=.012,wrap=-.018)
    m = M.copy(); m.translation = M@Vector((0,d*.32,h*.5+.040)); a = [m@Vector((x*w*.44,0,.0)) for x in np.linspace(-1,1,7)]; k.tube(a,.042,'wrap',{'Bip01 Spine2':1},10)
def armband(k, ME, A, side='L', f0=.28, f1=.52):
    J = {b.name:b.head_local for b in A.data.bones}; a,b = J[f'Bip01 {side} UpperArm'],J[f'Bip01 {side} Forearm']; L = (b-a).length; B = Body(ME,A,('body',),(f'{side} UpperArm',f'{side} Forearm',f'{side} Clavicle'))
    k.ring(B,L*f0,L*f1,.003,.004,'band',n=28,rows=6,smooth=2,axis=limb(ME,a,b,side),r=.16,span=.5,lift=lambda a,t:.0012*math.sin(t*9+3*math.sin(a*2)))
    ax = limb(ME,a,b,side); s = 1 if side == 'L' else -1; o = a+ax[1]*L*(f0+f1)/2; d = Vector((s*.75,.45,.3)).normalized(); d = (d-ax[1]*d.dot(ax[1])).normalized(); h = B.cast(o+d*.16,-d,.16); p = h[0]+d*.008; W = B.weights(h[0],h[2]); q = ax[1].cross(d)
    for u in (-1,1): k.ribbon([(p,d,W),(p+q*u*.012+ax[1]*.02+d*.010,d,W),(p+q*u*.022+ax[1]*.055+d*.006,d,W),(p+q*u*.026+ax[1]*.085+d*.001,d,W)],.026,.003,'band',.5,W=W)
TILE = dict(hood=.075, scarf=.13)      # 布纹一次重复的边长（米）
def shell(k, pts, tile, W, close=False, thick=.0028, hole=None):
    """一片有厚度的布：pts[行][列] 是外表面的点；里外两层，四边和开口都封上边，贴图按实际长度铺"""
    J,I = len(pts),len(pts[0]); P = [p for r in pts for p in r]; N = [Vector((0,0,0)) for _ in P]; id = lambda j,i: j*I+i; F = [(id(j,i),id(j,i+1),id(j+1,i+1),id(j+1,i)) for j in range(J-1) for i in range(I-1) if not (hole and hole(j,i))]
    for f in F:
        n = (P[f[2]]-P[f[0]]).cross(P[f[3]]-P[f[1]])
        for v in f: N[v] += n
    if close:
        for j in range(J): n = N[id(j,0)]+N[id(j,I-1)]; N[id(j,0)] = n.copy(); N[id(j,I-1)] = n.copy()
    c = sum(P,Vector((0,0,0)))/len(P); s = 1 if sum((p-c).dot(n) for p,n in zip(P,N)) > 0 else -1; N = [(n*s).normalized() if n.length > 1e-9 else Vector((0,0,1)) for n in N]
    if s < 0: F = [f[::-1] for f in F]
    mid = J//2; U = [0]; [U.append(U[-1]+(pts[mid][i]-pts[mid][i-1]).length) for i in range(1,I)]; V = [[0]*I]; [V.append([V[-1][i]+(pts[j][i]-pts[j-1][i]).length for i in range(I)]) for j in range(1,J)]; vm = [sum(r)/I for r in V]
    L = round(U[-1]/tile) if close else U[-1]/tile; uv = [(U[i]/U[-1]*L, 1-(V[j][i]*.5+vm[j]*.5)/tile) for j in range(J) for i in range(I)]; o = len(P); E = {}
    for f in F:
        for a,b in zip(f,f[1:]+f[:1]): E[a,b] = E.get((a,b),0)+1
    wt = [W(p) for p in P]; k.add(P+[p-n*thick for p,n in zip(P,N)],F+[tuple(v+o for v in f[::-1]) for f in F]+[(b,a,a+o,b+o) for a,b in E if (b,a) not in E and not (close and a%I in (0,I-1) and b%I in (0,I-1))],uv+uv,wt+wt)
def soften(R, n, wrap, keep=None):
    for _ in range(n):
        Q = np.pad(R,((1,1),(0,0)),mode='edge'); Q = np.pad(Q,((0,0),(1,1)),mode='wrap' if wrap else 'edge'); M = (Q[:-2,1:-1]+Q[2:,1:-1]+Q[1:-1,:-2]+Q[1:-1,2:])/4; R = M*.5+R*.5 if keep is None else np.maximum(keep,M*.5+R*.5)
    return R
def cheek(a, z): return smoothstep((-.12-a)/.30)*smoothstep((a+2.5)/.4)*smoothstep((1.592-z)/.022)      # 右腮下面抵着枪托，布在这里压平
def headweight(p): f = smoothstep((1.570-p.z)/.06); return {'Bip01 Head':1-f*.8,'Bip01 Neck':f*.8} if f > 0 else {'Bip01 Head':1.0}
def hull(ME, A, z0):
    """头的凸包：绷在脸上的布会跨过眼窝、鼻翼和嘴，不会贴进去"""
    import bpy, bmesh; from mathutils.bvhtree import BVHTree
    B = Body(ME,A,('head',)); bm = bmesh.new(); used = {i for t in B.T for i in t}; [bm.verts.new(B.P[i]) for i in used if B.P[i].z > z0]; r = bmesh.ops.convex_hull(bm,input=bm.verts); T = BVHTree.FromBMesh(bm); return B,T
def balaclava(k, ME, A):
    """针织头套：单独一层布，绷过五官，下巴以下松垮堆叠，眼口有卷边"""
    B,T = hull(ME,A,1.565); cols = 57; half = math.radians(33); H = .0175; ze = EYE-.001; zc = 1.712; zl = 1.462
    # 列：眼口范围内密一些；最后一列与第一列重合（在后脑）
    f = [i/22 for i in range(23)]; front = [-half+2*half*t for t in f]; side = [half+(math.pi-half)*(t/17)**.92 for t in range(1,18)]; az = [-a for a in side[::-1]]+front+side; cols = len(az); i0 = 17; i1 = i0+22
    def lid(a): u = min(1,abs(a)/half); return H*max(.34,(1-u**3.4)**.5)*(1.0 if abs(a) <= half else math.exp(-(abs(a)-half)*2.2)+.34)
    rows = []        # 每行给出 (起点高度函数, 仰角函数)
    nb,nt = 20,15; low = [(j/(nb-1)) for j in range(nb)]
    grid = []; meta = []
    for t in low: grid.append([(zl+(ze-lid(a)-zl)*t**.92,0.0) for a in az])
    for t in range(nt): u = t/(nt-1); grid.append([(ze+lid(a) if u == 0 else zc, 0.0 if u == 0 else (u**.95)*math.pi/2) for a in az])
    J = len(grid); hz = nb-1; R = np.zeros((J,cols)); RAW = np.zeros((J,cols)); O = {}; Dv = {}
    for j in range(J):
        for i,a in enumerate(az):
            z,e = grid[j][i]; cy = -.004+.030*smoothstep((1.60-z)/.10); o = Vector((0,cy,z)); d = Vector((math.sin(a)*math.cos(e),-math.cos(a)*math.cos(e),math.sin(e))); O[j,i],Dv[j,i] = o,d
            h = B.cast(o+d*.35,-d,.35); raw = (h[0]-o).length if h and (h[0]-o).dot(d) > 0 else .062; q = T.ray_cast(o+d*.35,-d,.35); hu = (q[0]-o).length if q[0] and (q[0]-o).dot(d) > 0 else raw; RAW[j,i] = raw; edge = max(0,abs(a)-half)*.10+(abs(z-ze) if e == 0 else .02+e*.1); near = math.exp(-(edge/.030)**2)*.55; R[j,i] = max(raw,hu*(1-near)+raw*near) if z > 1.56 else raw
    for j in range(nb-2,-1,-1):       # 布从下巴往下垂，收进脖子
        for i in range(cols): dz = grid[j+1][i][0]-grid[j][i][0]; R[j,i] = max(R[j,i],R[j+1,i]-dz*(1.5 if abs(az[i]) < 1.0 else 2.1))
    R = soften(R[:,:-1],5,True,RAW[:,:-1]); R = np.concatenate([R,R[:,:1]],1); pts = []
    for j in range(J):
        row = []
        for i,a in enumerate(az):
            z = grid[j][i][0]; e = grid[j][i][1]; loose = smoothstep((1.585-z)/.05); w = 0
            w += loose*(.0040*math.sin(z*330+1.6*math.sin(a*2+.5)+.8*math.sin(a*5))+.0025*math.sin(z*190+a*3))                                   # 脖子处一圈圈堆叠
            w += .0011*math.sin(a*7+z*140)*(1-loose)*smoothstep((abs(a)-.5)/.5)*(1 if e == 0 else math.cos(e))                                    # 太阳穴到腮边的细褶
            w += .0016*math.exp(-((abs(a)-.62)/.16)**2)*math.sin((z-1.60)*260-abs(a)*6)*(z < 1.67)*(e == 0)                                         # 鼻翼到嘴角的拉扯褶
            q = cheek(a,z); row.append(O[j,i]+Dv[j,i]*((R[j,i]+.0052+w)*(1-q)+(RAW[j,i]+.0032)*q))
        row[-1] = row[0].copy(); pts.append(row)
    top = sum((p for p in pts[-1]),Vector((0,0,0)))/cols; pts[-1] = [top.copy() for _ in range(cols)]
    shell(k,pts,TILE['hood'],headweight,True,hole=lambda j,i: j == hz and i0 <= i < i1)
    # 眼口卷边：一圈双层的罗纹
    loop = [pts[hz][i] for i in range(i0,i1+1)]+[pts[hz+1][i] for i in range(i1,i0-1,-1)]; c = sum(loop,Vector((0,0,0)))/len(loop); n = len(loop); P=[]; UV=[]; Wt=[]; run = 0; m = 8
    for q in range(n+1):
        p = loop[q%n]; t = (loop[(q+1)%n]-loop[(q-1)%n]).normalized(); out = Vector((p.x,p.y+.0,0)).normalized(); s = t.cross(out).normalized(); s = -s if s.dot(p-c) < 0 else s; out = s.cross(t).normalized() if s.cross(t).dot(out) > 0 else t.cross(s).normalized(); run += (p-loop[(q-1)%n]).length if q else 0
        for j in range(m+1): b = j/m*2*math.pi; P.append(p+s*(.0010+.0042*math.cos(b))+out*(-.0004+.0030*math.sin(b))); UV.append((run/TILE['hood'],j/m*.026/TILE['hood'])); Wt.append({'Bip01 Head':1.0})
    F = [(q*(m+1)+j,q*(m+1)+j+1,(q+1)*(m+1)+j+1,(q+1)*(m+1)+j) for q in range(n) for j in range(m)]; a,b,d = (P[F[0][x]] for x in (0,1,3)); ctr = sum(P[:m],Vector((0,0,0)))/m; F = F if (b-a).cross(d-a).dot(a-ctr) > 0 else [f[::-1] for f in F]; k.add(P,F,UV,Wt)
def bandana(k, ME, A, z_nose=1.654):
    """三角巾：从鼻梁绷过脸颊，在后脑打结，下摆垂到胸口，有真正的褶"""
    B,T = hull(ME,A,1.565); n = 48; rows = 17; span = math.radians(250); az = [(i/n-.5)*span for i in range(n+1)]; R = np.zeros((rows,n+1)); RAW = R.copy(); G = []
    zt = lambda a: z_nose-.016*(1-math.cos(a))-.004*math.exp(-(a/.16)**2); zb = lambda a: 1.522-.078*max(0,math.cos(a))**3
    for j in range(rows):
        for i,a in enumerate(az):
            t = j/(rows-1); z = zt(a)+(zb(a)-zt(a))*t; d = Vector((math.sin(a),-math.cos(a),0)); o = Vector((0,-.005,z)); G.append((o,d,z,a,t)); h = B.cast(o+d*.3,-d,.3); raw = (h[0]-o).length if h and (h[0]-o).dot(d) > 0 else .07; q = T.ray_cast(o+d*.3,-d,.3); RAW[j,i] = raw; R[j,i] = max(raw,(q[0]-o).length*(.75 if j else .35)+raw*(.25 if j else .65)) if q[0] else raw
    for j in range(1,rows): R[j] = np.maximum(R[j],R[j-1]-.0035)
    R = soften(R,4,False,RAW); pad = np.pad(RAW,((1,1),(0,0)),'edge'); RAW = np.maximum(np.maximum(pad[:-2],pad[2:]),RAW); pts = []      # 相邻两排取大值，下颌的棱角不会从两排之间戳出来
    for j in range(rows): pts.append([o+d*((R[j,i]*(1-cheek(a,z))+RAW[j,i]*cheek(a,z))+.0042-.001*cheek(a,z)+(1-cheek(a,z))*t*(.0052*math.sin(a*5.5+t*2.2)+.0034*math.sin(a*11-t*4+1))+.0018*math.sin(a*3+t*16)*math.sin(math.pi*min(1,t*1.4))) for i,(o,d,z,a,t) in enumerate(G[j*(n+1):(j+1)*(n+1)])])
    # 上沿往里折一道边
    pts[0] = [p+(pts[1][i]-p)*.0 for i,p in enumerate(pts[0])]; shell(k,pts,TILE['scarf'],headweight,thick=.0022)
def smoothstep(x): x = min(1,max(0,x)); return x*x*(3-2*x)
def kneepad(k, ME, A, side):
    J = {b.name:b.head_local for b in A.data.bones}; c = J[f'Bip01 {side} Calf']; B = Body(ME,A,('body',),(f'{side} Thigh',f'{side} Calf')); L = Body(ME,A,('body',),(f'{side} Calf',f'{side} Thigh')); W = {f'Bip01 {side} Calf':.65,f'Bip01 {side} Thigh':.35}
    M,_ = frame(B,0,c.z+.005,.006,r=.3,c=(c.x,c.y)); k.box(M,.130,.165,.020,'rubber',W,side='rubber',bev=.020,bulge=.004,curve=-.016,wrap=-.040)
    for z in (c.z+.055,c.z-.055): k.ring(B,z-.014,z+.014,.003,.004,'web',cx=c.x,cy=c.y,n=28,rows=3,smooth=2,r=.16,span=.55)
def outfit(id, C, ME, A, mat):
    B = Body(ME,A,('body',),TORSO); k = Kit(); k.low = Body(ME,A,('body',),('Spine','Pelvis','Thigh')); rig(k,B,C,id)
    armband(k,ME,A,'L')
    h = Kit()
    if id == 'drifter': bandana(h,ME,A); pack(k,B)
    if id == 'raider': pack(k,B,.25,.30,.11,1.25)
    if id == 'viper': [kneepad(k,ME,A,s) for s in 'LR']; armband(k,ME,A,'R')
    if id == 'boss': kneepad(k,ME,A,'R')
    if id == 'viper': balaclava(h,ME,A)
    if h.v: h.mesh(ME,mat['hood'])
    k.mesh(ME,mat['gear'])
