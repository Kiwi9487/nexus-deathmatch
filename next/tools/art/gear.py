"""匪方装备：贴着身体生成胸挂、弹匣包、背带、腰带、腿包、背包、面巾、臂带，外加一张装备图集。
坐标为 Blender 空间（z 朝上，脸朝 -y，右手在 -x），单位米；每块布都沿身体表面投射，跟着骨骼权重走。"""
import numpy as np, math
from PIL import Image, ImageDraw, ImageFilter
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

# ---------- 图集 ----------
# 名称: (x0,y0,x1,y1)，左上角为原点，0-1；布料区每 0.30 米铺满一次
A = dict(fabric=(0,0,.5,.5), pouch=(.5,0,.75,.25), flap=(.75,0,1,.25), mag=(.5,.25,.625,.5), radio=(.625,.25,.75,.5), cloth=(.75,.25,1,.5),
         web=(0,.5,1,.5625), band=(0,.5625,.5,.75), pack=(0,.75,.5,1), rib=(.5,.5625,.75,.8125), rubber=(.75,.5625,1,.8125), metal=(.5,.8125,.75,1), wrap=(.75,.8125,1,1))
S = 2048
def blur(a, r): return np.asarray(Image.fromarray((np.clip(a,0,1)*255).astype('uint8')).filter(ImageFilter.GaussianBlur(r))).astype(np.float32)/255
def fbm(h, w, cell, seed):
    o = np.zeros((h,w),np.float32); k = 1; t = 0; rs = np.random.RandomState(seed)
    while cell >= 3: a = rs.rand(h//cell+3, w//cell+3); o += k*np.asarray(Image.fromarray((a*255).astype('uint8')).resize((w+cell*2,h+cell*2),Image.BICUBIC)).astype(np.float32)[:h,:w]/255; t += k; k *= .55; cell //= 2
    return o/t
class Tile:
    """一块贴图：高度、颜色、粗糙度一起画，最后由高度算法线"""
    def __init__(t, name, base, rough):
        x0,y0,x1,y1 = [int(round(v*S)) for v in A[name]]; t.box = (x0,y0,x1,y1); t.w, t.h = x1-x0, y1-y0
        t.y, t.x = np.mgrid[0:t.h,0:t.w].astype(np.float32); t.H = np.zeros((t.h,t.w),np.float32); t.C = np.ones((t.h,t.w,3),np.float32)*np.array(base,np.float32); t.R = np.full((t.h,t.w),rough,np.float32); t.seed = sum(map(ord,name))
    def weave(t, p=8, k=.5):
        """粗尼龙：经纬交错"""
        c = np.floor(t.x/p)+np.floor(t.y/p); a = np.abs(np.sin(t.x*np.pi/p)); b = np.abs(np.sin(t.y*np.pi/p)); e = c%2 < 1; t.H += k*np.where(e, a*.6+b*.4, b*.6+a*.4)**.6; t.C *= (1+.10*(np.where(e,1,-1)))[...,None]; n = fbm(t.h,t.w,64,t.seed); t.C *= (.86+.28*n)[...,None]; return t
    def line(t, pts, w, h, dark=1.0, soft=1.5):
        im = Image.new('L',(t.w,t.h),0); ImageDraw.Draw(im).line([tuple(p) for p in pts], fill=255, width=int(w), joint='curve'); m = np.asarray(im.filter(ImageFilter.GaussianBlur(soft))).astype(np.float32)/255; t.H += h*m; t.C *= (1-(1-dark)*m)[...,None]; return m
    def rect(t, x0, y0, x1, y1, h, col=None, dark=1.0, r=10, soft=2.0, rough=None, edge=.30):
        im = Image.new('L',(t.w,t.h),0); ImageDraw.Draw(im).rounded_rectangle([x0,y0,x1,y1], r, fill=255); m = np.asarray(im.filter(ImageFilter.GaussianBlur(soft))).astype(np.float32)/255
        s = np.asarray(im.filter(ImageFilter.GaussianBlur(9))).astype(np.float32)/255*(1-m); t.C *= (1-edge*2*s)[...,None]; t.H += h*m; t.C = t.C*(1-m[...,None]) + m[...,None]*(t.C*dark if col is None else np.array(col,np.float32)*(t.C/np.maximum(t.C.mean((0,1)),.001))**.7)
        if rough is not None: t.R = t.R*(1-m)+rough*m
        return m
    def stitch(t, x0, y0, x1, y1, col=.62, dash=15, gap=9, w=4):
        """车线：一段一段陷在布里"""
        L = math.hypot(x1-x0,y1-y0); n = max(1,int(L/(dash+gap))); im = Image.new('L',(t.w,t.h),0); d = ImageDraw.Draw(im)
        for i in range(n): a = (i*(dash+gap)+gap/2)/L; b = min(1,a+dash/L); d.line([(x0+(x1-x0)*a,y0+(y1-y0)*a),(x0+(x1-x0)*b,y0+(y1-y0)*b)], fill=255, width=w)
        m = np.asarray(im.filter(ImageFilter.GaussianBlur(.9))).astype(np.float32)/255; g = np.asarray(im.filter(ImageFilter.GaussianBlur(6))).astype(np.float32)/255; t.H += .55*m-1.0*g; t.C = t.C*(1-.35*g[...,None]); t.C = t.C*(1-m[...,None]*.6)+m[...,None]*.6*(t.C.mean((0,1))*1.55*col/.62)
    def box4(t, x0, y0, x1, y1, **k): t.stitch(x0,y0,x1,y0,**k); t.stitch(x0,y1,x1,y1,**k); t.stitch(x0,y0,x0,y1,**k); t.stitch(x1,y0,x1,y1,**k)
    def out(t, col, nrm, orm, amp=3.2):
        H = t.H; gx = np.gradient(H,axis=1)*amp; gy = np.gradient(H,axis=0)*amp; n = np.dstack([-gx,gy,np.ones_like(H)]); n /= np.linalg.norm(n,axis=2,keepdims=True); x0,y0,x1,y1 = t.box
        col[y0:y1,x0:x1] = np.clip(t.C,0,1); nrm[y0:y1,x0:x1] = n*.5+.5; orm[y0:y1,x0:x1,1] = np.clip(t.R,.2,1)
def atlas(D, base, strap, cloth, band, mud=(.30,.24,.16), pattern=0):
    """base 胸挂布色，strap 织带色，cloth 面巾色，band 臂带色"""
    col = np.zeros((S,S,3),np.float32); nrm = np.ones((S,S,3),np.float32)*(.5,.5,1); orm = np.ones((S,S,3),np.float32)*(1,.85,0); base = np.array(base,np.float32); strap = np.array(strap,np.float32)*1.2; T = []
    def tile(n,c,r=.88): t = Tile(n,c,r); T.append(t); return t
    t = tile('fabric',base).weave(9,.55); t.H += 1.6*fbm(t.h,t.w,256,3)
    # 弹匣包正面：两道织带、松紧绳、底部加固
    t = tile('pouch',base).weave(8,.5); W,H = t.w,t.h; t.box4(16,14,W-16,H-14)
    for y in (.40,.70): t.rect(0,H*y,W,H*y+46,1.5,col=strap,r=2); t.stitch(0,H*y+7,W,H*y+7); t.stitch(0,H*y+39,W,H*y+39); [t.stitch(W*k,H*y+4,W*k,H*y+42,dash=8,gap=4) for k in (.06,.35,.65,.94)]
    t.rect(W*.40,0,W*.60,H*.34,1.6,col=strap,r=3); t.box4(W*.40+9,8,W*.60-9,H*.34-9)
    # 带盖的包：盖子、插扣、边缘包边
    t = tile('flap',base).weave(8,.5); W,H = t.w,t.h; t.box4(14,14,W-14,H-14); t.rect(4,4,W-4,H*.52,3.0,dark=1.04,r=26,soft=2.5); t.box4(22,20,W-22,H*.52-18); t.rect(W*.43,H*.18,W*.57,H*.92,1.6,col=strap,r=3)
    t.rect(W*.37,H*.44,W*.63,H*.62,4.5,col=(.045,.045,.045),r=14,rough=.42,soft=2); t.rect(W*.41,H*.485,W*.47,H*.575,-2,dark=.6,r=6); t.rect(W*.53,H*.485,W*.59,H*.575,-2,dark=.6,r=6)
    # 弹匣：竖筋和磨亮的边
    t = tile('mag',(.075,.07,.066),.46); W,H = t.w,t.h; [t.rect(W*k,H*.05,W*k+W*.09,H*.97,3.0,dark=1.15,r=12,soft=3) for k in (.16,.45,.74)]; n = fbm(H,W,40,5); t.C += (np.clip(n-.56,0,1)*.5)[...,None]*np.array((.9,.75,.6)); t.H += 1.2*n
    # 对讲机：机身、旋钮、喇叭孔
    t = tile('radio',(.05,.052,.055),.55); W,H = t.w,t.h; t.rect(10,10,W-10,H-10,3,r=24); [t.rect(W*.22,H*(.50+i*.055),W*.78,H*(.50+i*.055)+10,-3,dark=.4,r=5) for i in range(7)]; t.rect(W*.20,H*.14,W*.80,H*.36,-2.5,col=(.10,.13,.11),r=8,rough=.25); t.H += .5*fbm(H,W,6,2)
    # 面巾布：细密织纹 + 褪色的格纹或回纹
    t = tile('cloth',cloth,.95).weave(5,.35); W,H = t.w,t.h
    if pattern == 1: g = (np.sin(t.x*np.pi/32)*np.sin(t.y*np.pi/32) > .25) | ((t.x%128) < 9) | ((t.y%128) < 9); t.C = t.C*np.where(g[...,None],.42,1.12)
    if pattern == 2: r = np.hypot((t.x%84)-42,(t.y%84)-42); g = ((r > 15) & (r < 21)) | (r < 6) | (np.hypot(((t.x+42)%84)-42,((t.y+42)%84)-42) < 5); t.C = np.where(g[...,None], t.C*.35+.42, t.C)
    t.H += 2.4*fbm(H,W,120,8)
    t = tile('web',strap,.82); W,H = t.w,t.h; t.H += .5*np.abs(np.sin((t.x+t.y*.0)*np.pi/7))+.4*np.abs(np.sin((t.y+np.floor(t.x/7)%2*4)*np.pi/8)); t.C *= (.9+.2*fbm(H,W,40,4))[...,None]; t.H -= 3*np.exp(-np.minimum(t.y,H-t.y)/5); t.stitch(0,18,W,18); t.stitch(0,H-18,W,H-18)
    t = tile('band',band,.93).weave(5,.35); W,H = t.w,t.h; t.H += 3*fbm(H,W,200,12)+1.2*np.sin(t.y*.055+3*fbm(H,W,200,5)*2); t.C *= (.80+.4*fbm(H,W,90,6))[...,None]
    # 背包正面：上袋、拉链、两排织带
    t = tile('pack',base*.95).weave(9,.55); W,H = t.w,t.h; t.H += 2*fbm(H,W,256,9); t.rect(60,H*.44,W-60,H*.95,7,dark=1.02,r=60,soft=5); t.box4(90,H*.44+26,W-90,H*.95-26)
    for y in (.10,.21,.32): t.rect(40,H*y,W-40,H*y+38,1.8,col=strap,r=2); [t.stitch(W*(.08+k*.14),H*y+2,W*(.08+k*.14),H*y+36,dash=8,gap=4) for k in range(7)]
    t.rect(130,H*.55-9,W-130,H*.55+9,2.5,col=(.05,.05,.05),r=6,rough=.5); [t.rect(130+i*11,H*.55-4,135+i*11,H*.55+4,2,col=(.35,.33,.3),r=1,rough=.35,soft=.6,edge=0) for i in range((W-260)//11)]
    for x in (.24,.76): t.rect(W*x-16,H*.36,W*x+16,H,2.0,col=strap,r=2); t.rect(W*x-26,H*.62,W*x+26,H*.70,4,col=(.045,.045,.045),r=8,rough=.45)
    t = tile('rib',base*.5,.9); t.H += 2*np.abs(np.sin(t.x*np.pi/13)); t = tile('rubber',(.055,.054,.052),.62); W,H = t.w,t.h; t.H += .7*fbm(H,W,8,3); [t.rect(W*.12,H*(.12+.2*i),W*.88,H*(.12+.2*i)+H*.12,3.5,r=16) for i in range(4)]
    t = tile('metal',(.34,.32,.29),.38); t.H += .8*fbm(t.h,t.w,20,3); t = tile('wrap',np.array(cloth)*.8,.95).weave(5,.4); t.H += 1.6*np.sin(t.y*np.pi/70+3*fbm(t.h,t.w,160,4))
    for t in T: t.out(col,nrm,orm)
    n = fbm(S,S,300,21); d = np.clip((n-.45)*2.6,0,1)[...,None]*.42; col = col*(1-d)+d*(col*.55+np.array(mud,np.float32)*.42)      # 用旧的灰土
    sv = lambda a,f,q: Image.fromarray((np.clip(a,0,1)*255+.5).astype('uint8')).save(f'{D}/gear_{f}.jpg',quality=q); sv(col,'col',93); sv(nrm,'nrm',95); sv(orm,'orm',92)

def cloth(D, wrap):
    """头套、面巾的布：一小块可无缝重复的贴图（边长见 street.py 的 TILE），近看一针一线都清楚。wrap = (种类, 颜色, 花纹色)"""
    if not wrap: return False
    kind,base,ink = wrap; N = 512; y,x = np.mgrid[0:N,0:N].astype(np.float32)/N; rs = np.random.RandomState(4); f = lambda cell,seed: tiled(N,cell,seed); base = np.array(base,np.float32)
    if kind == 'knit':          # 平针：一列列 V 字形线圈，两列凸两列凹
        c = x*20; m = np.abs((c%1)-.5)*2; r = (y*26+.85*m)%1; leaf = np.clip(np.sin(np.pi*np.clip(m*1.02,0,1)),0,1)**.55*np.sin(np.pi*r)**.55; twist = .5+.5*np.sin((r*2.2+m*1.5+np.floor(c))*2*np.pi); H = 5.2*leaf+.5*twist*leaf+2.0*np.cos(x*10*np.pi)+1.0*(f(6,1)-.5); C = base*(.42+.72*leaf)[...,None]*(.86+.28*f(10,2))[...,None]*(1+.55*np.clip(f(3,3)-.70,0,1))[...,None]; R = np.full((N,N),.94)
    else:                       # 印花棉布：平纹，边缘是手绘的涡纹、圆点
        w = 170; a = np.sin(x*w*np.pi)**2; b = np.sin(y*w*np.pi)**2; q = (np.floor(x*w)+np.floor(y*w))%2; H = .9*np.where(q > 0,a,b)+1.6*(f(64,1)-.5); ink = np.array(ink,np.float32); P = np.zeros((N,N),np.float32)
        for cx,cy,s,t in ((.25,.27,1,0),(.75,.77,1,math.pi)):
            for ox in (-1,0,1):
                for oy in (-1,0,1):
                    u,v = x-cx-ox,y-cy-oy; u,v = u*math.cos(t)-v*math.sin(t),u*math.sin(t)+v*math.cos(t); u2 = u+.35*v*np.abs(v)*4; e = np.hypot(u2/(.095*(1-np.clip(v,-.2,.2)*2.6)),v/.155); P = np.maximum(P,np.exp(-((e-1)/.075)**2)); P = np.maximum(P,np.exp(-((e-.62)/.06)**2)*(np.sin(np.arctan2(v,u2)*9) > -.2)); P = np.maximum(P,(np.hypot(u2,v+.02) < .022)*1.0); P = np.maximum(P,np.exp(-((e-1.28)/.05)**2)*(np.sin(np.arctan2(v,u2)*16) > .25))
        for cx,cy in ((.75,.25),(.25,.77),(0,0),(.5,.5),(0,.5),(.5,0)):
            du,dv = (x-cx+.5)%1-.5,(y-cy+.5)%1-.5; r = np.hypot(du,dv); k = r/(.030*(1+.35*np.cos(np.arctan2(dv,du)*5))) if (cx,cy) in ((.75,.25),(.25,.77)) else r/.012; P = np.maximum(P,1/(1+np.exp((k-1)*9)))
        P *= .72+.4*f(12,5); C = (base*(1-P[...,None])+ink*P[...,None])*(.80+.24*np.where(q > 0,a,b))[...,None]*(.88+.24*f(32,6))[...,None]; R = np.full((N,N),.90)
    gx = (np.roll(H,-1,1)-np.roll(H,1,1))/2; gy = (np.roll(H,-1,0)-np.roll(H,1,0))/2; k = .62; n = np.dstack([-gx*k,gy*k,np.ones_like(H)]); n /= np.linalg.norm(n,axis=2,keepdims=True)
    sv = lambda a,q,s: Image.fromarray((np.clip(a,0,1)*255+.5).astype('uint8')).save(f'{D}/hood_{q}.jpg',quality=s); sv(C,'col',95); sv(n*.5+.5,'nrm',96); sv(np.dstack([np.ones((N,N)),R,np.zeros((N,N))]),'orm',92); return True
def tiled(N, cell, seed):
    """四边能接上的噪声"""
    o = np.zeros((N,N),np.float32); k = 1; t = 0; rs = np.random.RandomState(seed); g = max(2,N//max(cell,2))
    for _ in range(3):
        if g > N: break
        a = np.pad(rs.rand(g,g).astype(np.float32),2,mode='wrap'); p = N//g*2 if N%g == 0 else int(round(N/g*2)); b = np.asarray(Image.fromarray(a).resize((N+2*p,N+2*p),Image.BICUBIC)); o += k*b[p:p+N,p:p+N]; t += k; k *= .5; g *= 2
    return np.clip(o/t,0,1)

# ---------- 网格 ----------
class Body:
    """按骨骼或材质挑一部分三角形，向它投射，取得表面点、法线和蒙皮权重"""
    def __init__(b, ME, arm, mats=None, bones=None):
        me = ME.data; vg = [g.name for g in ME.vertex_groups]; b.P = [v.co.copy() for v in me.vertices]; b.W = [{vg[g.group]:g.weight for g in v.groups if g.weight > 0} for v in me.vertices]
        dom = [max(w,key=w.get) if w else '' for w in b.W]; me.calc_loop_triangles(); names = [m.name for m in me.materials]
        b.T = [tuple(t.vertices) for t in me.loop_triangles if (mats is None or any(k in names[t.material_index] for k in mats)) and (bones is None or any(any(k in dom[i] for k in bones) for i in t.vertices))]
        b.tree = BVHTree.FromPolygons(b.P, b.T)
    def cast(b, o, d, far=2.0): p,n,i,_ = b.tree.ray_cast(o, d, far); return (p, n if n.dot(d) < 0 else -n, i) if p else None
    def near(b, p): q,n,i,_ = b.tree.find_nearest(p); return q,n,i
    def weights(b, p, i):
        a = [b.P[k] for k in b.T[i]]; e0,e1,e2 = a[1]-a[0],a[2]-a[0],p-a[0]; d00,d01,d11,d20,d21 = e0.dot(e0),e0.dot(e1),e1.dot(e1),e2.dot(e0),e2.dot(e1); D = d00*d11-d01*d01 or 1e-9; v = (d11*d20-d01*d21)/D; w = (d00*d21-d01*d20)/D; o = {}
        for k,c in zip(b.T[i],(1-v-w,v,w)):
            for n,x in b.W[k].items(): o[n] = o.get(n,0)+max(0,c)*x
        o = dict(sorted(o.items(),key=lambda q:-q[1])[:4]); s = sum(o.values()) or 1; return {n:x/s for n,x in o.items()}
class Kit:
    def __init__(k): k.v = []; k.f = []; k.uv = []; k.w = []
    def add(k, P, F, UV, W): n = len(k.v); k.v += [Vector(p) for p in P]; k.w += W if isinstance(W,list) else [W]*len(P); k.f += [tuple(i+n for i in f) for f in F]; k.uv += UV
    # 贴身的一圈布：绕竖轴投射，中间略鼓，上下收边
    def ring(k, B, z0, z1, off, thick, tile, cx=0, cy=0, n=56, rows=5, smooth=3, span=.30, axis=None, r=.6, lift=None, gap=None):
        G = []; ax = axis or (Vector((cx,cy,0)),Vector((0,0,1)),Vector((1,0,0)),Vector((0,1,0))); O,Z,X,Y = ax
        for j in range(rows):
            z = z0+(z1-z0)*j/(rows-1); row = []
            for i in range(n):
                a = i/n*2*math.pi; d = X*math.cos(a)+Y*math.sin(a); c = O+Z*z; h = B.cast(c+d*r,-d,r); row.append((h[0]-c).dot(d) if h else None)
            ok = [x for x in row if x]; m = sum(ok)/len(ok); row = [x or m for x in row]
            for _ in range(smooth): row = [max(row[i], (row[i-1]+row[i]+row[(i+1)%n])/3) if smooth > 1 else row[i] for i in range(n)]
            G.append(row)
        for _ in range(2): G = [[max(G[j][i], (G[max(j-1,0)][i]+G[j][i]+G[min(j+1,rows-1)][i])/3) for i in range(n)] for j in range(rows)]
        P = []; W = []; UV = []; F = []; x0,y0,x1,y1 = A[tile]; per = sum(G[0])/n*2*math.pi
        prof = [(0,-.004)]+[(j,off+(thick if 0 < j < rows-1 else thick*.75)) for j in range(rows)]+[(rows-1,-.004)]
        for q,(j,o) in enumerate(prof):
            z = z0+(z1-z0)*j/(rows-1)
            for i in range(n+1):
                a = i/n*2*math.pi; d = X*math.cos(a)+Y*math.sin(a); R = G[j][i%n]+o+(lift(a,j/(rows-1)) if lift else 0); p = O+Z*z+d*R; P.append(p); s = B.near(O+Z*z+d*G[j][i%n]); W.append(B.weights(s[0],s[2]))
                u = i/n*per/span; u = u%2; u = 2-u if u > 1 else u; v = min(1,abs((z1-z)/(span if tile in('fabric','cloth') else (z1-z0)))); UV.append((x0+(x1-x0)*(.01+.98*u), y0+(y1-y0)*(.02+.96*v)))
        m = n+1; L = []
        for q in range(len(prof)-1):
            for i in range(n):
                if gap and gap((i+.5)/n*2*math.pi): continue
                L.append((q*m+i,q*m+i+1,(q+1)*m+i+1,(q+1)*m+i))
        k.add(P,L,UV,W); return G
    # 圆角盒子：正面用指定图块，侧面用布料
    def box(k, M, w, h, d, front, W, side='fabric', bev=.007, bulge=.006, nx=4, ny=4, taper=1.0, curve=0.0, wrap=0.0):
        """M: 局部 x 向右、y 朝外、z 向上，原点在贴身一面的中心"""
        x0,y0,x1,y1 = A[front]; sx0,sy0,sx1,sy1 = A[side]; P=[]; F=[]; UV=[]
        us = [-1,-1+bev*2/w]+[(-1+bev*2/w)+(2-bev*4/w)*i/nx for i in range(1,nx)]+[1-bev*2/w,1]; vs = [-1,-1+bev*2/h]+[(-1+bev*2/h)+(2-bev*4/h)*i/ny for i in range(1,ny)]+[1-bev*2/h,1]; g = {}
        for j,v in enumerate(vs):
            for i,u in enumerate(us):
                e = (i in(0,len(us)-1))+(j in(0,len(vs)-1)); y = d-(bev*(.55 if e == 1 else 1.0) if e else -bulge*(1-u*u)*(1-v*v)); tp = 1+(taper-1)*(1-v)/2
                g[i,j] = len(P); P.append(M@Vector((u*w/2*tp, y+curve*(v*v)+wrap*(u*u), v*h/2))); UV.append((x0+(x1-x0)*(.02+.96*(1+u)/2), y0+(y1-y0)*(.02+.96*(1-v)/2)))
        nu,nv = len(us),len(vs); F += [(g[i,j],g[i+1,j],g[i+1,j+1],g[i,j+1]) for i in range(nu-1) for j in range(nv-1)]
        loop = [(i,0) for i in range(nu)]+[(nu-1,j) for j in range(1,nv)]+[(i,nv-1) for i in range(nu-2,-1,-1)]+[(0,j) for j in range(nv-2,0,-1)]; n = len(loop); a = len(P); run = 0
        for q in range(n+1):
            i,j = loop[q%n]; u,v = us[i],vs[j]; tp = 1+(taper-1)*(1-v)/2
            if q: i0,j0 = loop[q-1]; run += math.hypot((u-us[i0])*w/2,(v-vs[j0])*h/2)
            t = (run/.30)%2; t = 2-t if t > 1 else t
            for y in (d-bev*(.55 if not((i in(0,nu-1)) and (j in(0,nv-1))) else 1.0), -.004): P.append(M@Vector((u*w/2*tp, y+curve*(v*v)+wrap*(u*u), v*h/2))); UV.append((sx0+(sx1-sx0)*(.01+.98*t), sy0+(sy1-sy0)*(.02+min(.9,max(0,d-y)/.30))))
        F += [(a+q*2+1,a+q*2+3,a+q*2+2,a+q*2) for q in range(n)]
        k.add(P,F,UV,W)
    # 织带：沿一串表面点铺开的扁带子
    def ribbon(k, pts, w, t, tile='web', scale=.55, W=None):
        """pts: [(位置, 外法线, 权重)]"""
        x0,y0,x1,y1 = A[tile]; P=[]; UV=[]; Ws=[]; run = 0; n = len(pts)
        for i,(p,nm,wt) in enumerate(pts):
            f = (pts[min(i+1,n-1)][0]-pts[max(i-1,0)][0]).normalized(); s = f.cross(nm).normalized(); nm = s.cross(f).normalized()
            if i: run += (p-pts[i-1][0]).length
            u = (run/scale)%2; u = 2-u if u > 1 else u
            for a,b,v in ((-1,-.35,0),(-1,.8,.03),(-.86,1,.10),(.86,1,.90),(1,.8,.97),(1,-.35,1)): P.append(p+s*(a*w/2)+nm*(b*t)); UV.append((x0+(x1-x0)*(.005+.99*u),y0+(y1-y0)*(.03+.94*v))); Ws.append(W or wt)
        k.add(P,[(i*6+j,i*6+j+1,i*6+j+7,i*6+j+6) for i in range(n-1) for j in range(5)],UV,Ws)
    def tube(k, pts, r, tile, W, n=8):
        x0,y0,x1,y1 = A[tile]; P=[]; UV=[]; N = len(pts); up = Vector((0,0,1))
        for i,p in enumerate(pts):
            f = (pts[min(i+1,N-1)]-pts[max(i-1,0)]).normalized(); s = f.cross(up if abs(f.z) < .9 else Vector((1,0,0))).normalized(); q = s.cross(f); rr = r(i/(N-1)) if callable(r) else r
            for j in range(n+1): a = j/n*2*math.pi; P.append(p+(s*math.cos(a)+q*math.sin(a))*rr); UV.append((x0+(x1-x0)*(.05+.9*j/n),y0+(y1-y0)*(.05+.9*i/(N-1))))
        F = [(i*(n+1)+j+1,i*(n+1)+j,(i+1)*(n+1)+j,(i+1)*(n+1)+j+1) for i in range(N-1) for j in range(n)]
        for e,i in ((0,0),(1,N-1)): c = len(P); P.append(pts[i]); UV.append(((x0+x1)/2,(y0+y1)/2)); F += [((i*(n+1)+j,i*(n+1)+j+1,c) if e == 0 else (i*(n+1)+j+1,i*(n+1)+j,c)) for j in range(n)]
        k.add(P,F,UV,W)
    def mesh(k, ME, mat):
        """并进角色网格：追加顶点、面、UV、权重"""
        import bpy
        me = bpy.data.meshes.new('part'); me.from_pydata(k.v,[],k.f); uv = me.uv_layers.new(name=ME.data.uv_layers[0].name)
        for l in me.loops: u,v = k.uv[l.vertex_index]; uv.data[l.index].uv = (u,1-v)
        me.materials.append(mat); o = bpy.data.objects.new('part',me); bpy.context.collection.objects.link(o)
        for g in ME.vertex_groups: o.vertex_groups.new(name=g.name)
        for i,w in enumerate(k.w):
            for n,x in w.items(): o.vertex_groups[n].add([i],x,'REPLACE')
        for p in me.polygons: p.use_smooth = True
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); ME.select_set(True); bpy.context.view_layer.objects.active = ME; bpy.ops.object.join(); print('GEAR',len(k.v),sum(len(f)-2 for f in k.f))

TORSO = ('Spine','Neck','Clavicle','Pelvis')
def frame(B, x, z, off, back=False, tilt=0, r=.6, c=(0,0)):
    """躯干某高度某角度的贴身坐标系：x 为绕身体的角度（度，0 在正前方，正数朝角色左侧）"""
    a = math.radians(x); d = Vector((math.sin(a),-math.cos(a),0)) if not back else Vector((math.sin(a),math.cos(a),0)); o = Vector((c[0],c[1],z)); h = B.cast(o+d*r,-d,r); p = h[0]
    n = Vector((d.x,d.y,0)).normalized(); up = Vector((0,0,1)); X = n.cross(up); X = -X; M = Matrix.Translation(p+n*off)@Matrix((( X.x,n.x,up.x),(X.y,n.y,up.y),(X.z,n.z,up.z))).to_4x4()
    if tilt: M = M@Matrix.Rotation(math.radians(tilt),4,'Y')
    return M, B.weights(h[0],h[2])
def strap(B, x, off, a0, a1, n=22, c=(0,1.30), x1=None):
    """背带：在竖直平面里从胸前翻过肩膀到背后。角度以正前方为 0，头顶为 90，背后为 180"""
    P = []
    for i in range(n):
        k = i/(n-1); a = math.radians(a0+(a1-a0)*k); xx = x+((x1 if x1 is not None else x)-x)*k; d = Vector((0,-math.cos(a),math.sin(a))); o = Vector((xx,c[0],c[1])); h = B.cast(o+d*.6,-d,.6)
        if h: P.append([h[0]+h[1]*off, h[1], B.weights(h[0],h[2])])
    for _ in range(3):
        Q = [p[0].copy() for p in P]
        for i in range(1,len(P)-1): m = (Q[i-1]+Q[i+1])/2; P[i][0] = Q[i]+max(0,(m-Q[i]).dot(P[i][1]))*P[i][1]*.8
    return [tuple(p) for p in P]
def limb(ME, a, b, side):
    """手臂或腿的局部坐标轴：Z 沿骨头"""
    Z = (b-a).normalized(); X = Vector((0,-1,0)).cross(Z).normalized(); Y = Z.cross(X); return (a,Z,X,Y)
