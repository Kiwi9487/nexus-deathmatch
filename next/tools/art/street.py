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
 drifter=dict(src=SRC+'Male_Adult_18', skin=(1.05,1.05,1.05), sat=.8, top=dict(mul=(.60,.55,.47)), legs=dict(mul=(1.5,1.3,1.02)), shoe=dict(mul=(.8,.7,.55)), glove=None, knee=.45,
   atlas=dict(base=(.16,.135,.10), strap=(.12,.105,.08), cloth=(.50,.13,.09), band=(.36,.035,.028), pattern=2)),
 boss=dict(src=SRC+'Male_Adult_05', drop=('opacity',), skin=(.62,.60,.585), sat=.7, top=dict(mul=(.42,.40,.34)), legs=dict(mul=(1.05,1.0,.86)), shoe=dict(mul=(.6,.52,.45)), glove=(.17,.12,.075), knee=.35,
   atlas=dict(base=(.10,.095,.08), strap=(.075,.072,.065), cloth=(.33,.31,.24), band=(.36,.035,.028), pattern=1)),
 viper=dict(src=SRC+'Male_Adult_20', skin=(.56,.56,.555), sat=.85, top=dict(mul=(1.18,.98,.80)), legs=dict(mul=(.92,.90,.86)), shoe=dict(mul=(.55,.5,.45)), glove=(.06,.058,.055), tips=1, mask='hood', knee=.4,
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
                ex,ez = np.abs(X), Z-EYE; o = np.maximum(np.abs(ez+.003)/.0185,(ex)/.060); m = smooth(o,.93,1.03)*sk; rimm = np.exp(-((o-1.10)/.09)**2)*sk; y,x = np.mgrid[0:S,0:S]; knit = .75+.25*np.abs(np.sin(x*np.pi/7))*np.abs(np.sin((y+(x//7%2)*4)*np.pi/8)); base = np.array((.052,.050,.048))*(.72+.55*np.clip(l/.4,0,1.5))*(.8+.45*nz[...,None])*knit[...,None]; c = c*(1-m[...,None])+base*m[...,None]; c *= (1-.35*np.exp(-((o-.98)/.05)**2)*sk)[...,None]; n = n*(1-.45*m[...,None])+np.array((.5,.5,1))*.45*m[...,None]; h = knit*m*.8+rimm*3.0; gx,gy = np.gradient(blur(np.repeat((h/4)[...,None],3,2),1)[...,0]*4,axis=(1,0)); n[...,0] -= gx*.35; n[...,1] += gy*.35; s = s*(1-m); hat = np.maximum(hat,m)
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
def bandana(k, ME, A, z_nose=1.652, full=False):
    """蒙面巾：鼻梁以下绕脸一圈，下摆成三角垂到胸口"""
    B = Body(ME,A,('head',)); n = 40; P=[]; UV=[]; W=[]; import gear as g; x0,y0,x1,y1 = g.A['cloth']; rows = 13; Hd = {'Bip01 Head':1.0}; Nk = {'Bip01 Neck':.5,'Bip01 Spine2':.5}; R = np.zeros((rows,n+1)); cy = -.005
    zt = lambda a: z_nose-.030*(1-math.cos(a))*.5-.012*math.exp(-(a/.25)**2)*0; zb = lambda a: 1.525-.070*max(0,math.cos(a))**3
    for j in range(rows):
        for i in range(n+1):
            a = (i/n-.5)*math.radians(250); t = j/(rows-1); z = zt(a)+(zb(a)-zt(a))*t; d = Vector((math.sin(a),-math.cos(a),0)); o = Vector((0,cy,z)); h = B.cast(o+d*.3,-d,.3); R[j,i] = (h[0]-o).length if h and (h[0]-o).dot(d) > 0 else .07
    for j in range(1,rows): R[j] = np.maximum(R[j],R[j-1]-.012)          # 布从鼻尖和下巴垂下，不会贴进凹处
    for _ in range(3): Q = np.pad(R,1,mode='edge'); R = np.maximum(R,(Q[:-2,1:-1]+Q[2:,1:-1]+Q[1:-1,:-2]+Q[1:-1,2:])/4)
    for inner in (0,1):
        for j in range(rows):
            for i in range(n+1):
                a = (i/n-.5)*math.radians(250); t = j/(rows-1); z = zt(a)+(zb(a)-zt(a))*t; d = Vector((math.sin(a),-math.cos(a),0)); fold = .0022*math.sin(a*9+t*7)*t+.0016*math.sin(a*17-t*11)*t; P.append(Vector((0,cy,z))+d*(R[j,i]+.0045+fold-inner*.0035)); UV.append((x0+(x1-x0)*(.02+.96*i/n),y0+(y1-y0)*(.02+.96*t))); f = smoothstep((1.565-z)/.05); W.append({'Bip01 Head':1-f*.85,'Bip01 Neck':f*.85} if f < 1 else {'Bip01 Head':.15,'Bip01 Neck':.85})
    m = n+1; F = [(j*m+i+1,j*m+i,(j+1)*m+i,(j+1)*m+i+1) for j in range(rows-1) for i in range(n)]; F = [f[::-1] for f in F]; o = rows*m
    F2 = [tuple(v+o for v in f[::-1]) for f in F]; E_ = [(i,i+1,o+i+1,o+i) for i in range(n)]+[(o+(rows-1)*m+i,o+(rows-1)*m+i+1,(rows-1)*m+i+1,(rows-1)*m+i) for i in range(n)]
    k.add(P,F+F2+E_,UV,W)
def smoothstep(x): x = min(1,max(0,x)); return x*x*(3-2*x)
def kneepad(k, ME, A, side):
    J = {b.name:b.head_local for b in A.data.bones}; c = J[f'Bip01 {side} Calf']; B = Body(ME,A,('body',),(f'{side} Thigh',f'{side} Calf')); L = Body(ME,A,('body',),(f'{side} Calf',f'{side} Thigh')); W = {f'Bip01 {side} Calf':.65,f'Bip01 {side} Thigh':.35}
    M,_ = frame(B,0,c.z+.005,.006,r=.3,c=(c.x,c.y)); k.box(M,.130,.165,.020,'rubber',W,side='rubber',bev=.020,bulge=.004,curve=-.016,wrap=-.040)
    for z in (c.z+.055,c.z-.055): k.ring(B,z-.014,z+.014,.003,.004,'web',cx=c.x,cy=c.y,n=28,rows=3,smooth=2,r=.16,span=.55)
def outfit(id, C, ME, A, mat):
    B = Body(ME,A,('body',),TORSO); k = Kit(); k.low = Body(ME,A,('body',),('Spine','Pelvis','Thigh')); rig(k,B,C,id)
    armband(k,ME,A,'L')
    if id == 'drifter': bandana(k,ME,A); pack(k,B)
    if id == 'raider': pack(k,B,.25,.30,.11,1.25)
    if id == 'viper': [kneepad(k,ME,A,s) for s in 'LR']; armband(k,ME,A,'R')
    if id == 'boss': kneepad(k,ME,A,'R')
    k.mesh(ME,mat)
