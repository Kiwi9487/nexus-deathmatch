"""远景工具箱：玩家走不到的地方（对岸、街区、山、船）怎么搭、怎么烘光、怎么导出。
坐标和地图脚本一致：x 东、y 北、z 上，原点在地图西南角，单位米。每个面只记一个图层号和一个染色，贴图见 vistatex.py。
vista_<地图>.py 里 from vistakit import * 摆场景，最后 finish(地图名)。"""
import math,random,json,re,sys,os
import numpy as np
from vistatex import LAYERS,TREES,OUT as VT
OUT='/home/user/art/out'; REPO='/home/user/nexus-deathmatch'; LN=list(LAYERS)
V3=lambda *a: np.array(a,float); UP=V3(0,0,1)
norm=lambda v: v/max(np.linalg.norm(v),1e-9)
class Pile:
    """一批面。每块（patch）在光照贴图里占一个矩形：w、h 是米，dens 是每米几个像素的相对值"""
    def __init__(s): s.P=[];s.N=[];s.UV=[];s.C=[];s.L=[];s.I=[];s.n=0;s.R=[];s.T=[]
PILES={'far':Pile(),'near':Pile()}; CUR='far'; TREE=[]; DENS=1.0
def group(g):
    global CUR; CUR=g
def dens(d):
    global DENS; DENS=d
def _add(P,N,UV,layer,tint,I,lm,w,h,d):
    s=PILES[CUR]; k=len(P); s.P.append(P); s.N.append(N); s.UV.append(UV); s.C.append(np.tile([*np.clip(tint,0,1),LN.index(layer)/255],(k,1))); s.L.append(lm); s.R.append((s.n,k,w,h,d*DENS)); s.I.append(np.asarray(I)+s.n); s.n+=k
def face(pts,layer,tint=(1,1,1),d=1.0,org=None,scale=1.0,shift=(0,0)):
    """平面多边形（逆时针朝外）。贴图按朝向自动铺：横向水平、纵向朝上，org 是贴图原点"""
    P=np.asarray(pts,float); n=V3(0,0,0)
    for i in range(1,len(P)-1): n+=np.cross(P[i]-P[0],P[i+1]-P[0])
    if np.linalg.norm(n)<1e-9: return
    n=norm(n); t=norm(np.cross(UP,n)) if abs(n[2])<.999 else V3(1,0,0); b=np.cross(n,t); o=P[0] if org is None else np.asarray(org,float); W,H=LAYERS[layer]
    q=np.stack([(P-o)@t,(P-o)@b],1); uv=q/np.array([W,H])/scale+np.array(shift); lo=q.min(0); wh=np.maximum(q.max(0)-lo,.01)
    _add(P,np.tile(n,(len(P),1)),uv,layer,tint,[(0,i,i+1) for i in range(1,len(P)-1)],(q-lo)/wh,wh[0],wh[1],d)
def grid(G,layer,tint=(1,1,1),d=1.0,uv=None,smooth=True,flip=False,scale=1.0):
    """曲面：G[j][i] 是点阵。贴图按弧长铺"""
    G=np.asarray(G,float); m,n=G.shape[:2]; du=np.zeros((m,n)); dv=np.zeros((m,n)); du[:,1:]=np.linalg.norm(np.diff(G,axis=1),axis=2).cumsum(1); dv[1:]=np.linalg.norm(np.diff(G,axis=0),axis=2).cumsum(0)
    W,H=LAYERS[layer]; U=np.stack([du/W/scale,dv/H/scale],2) if uv is None else uv
    I=[]; N=np.zeros_like(G)
    for j in range(m-1):
        for i in range(n-1): a,b,c,e=j*n+i,j*n+i+1,(j+1)*n+i+1,(j+1)*n+i; I+=[(a,b,c),(a,c,e)] if not flip else [(a,c,b),(a,e,c)]
    P=G.reshape(-1,3); N=np.zeros_like(P); I=np.array(I); f=np.cross(P[I[:,1]]-P[I[:,0]],P[I[:,2]]-P[I[:,0]])
    for k in range(3): np.add.at(N,I[:,k],f)
    # 首尾重合的点（管子、桅杆）法线要一致
    Q={}; key=[tuple(np.round(p,4)) for p in P]
    for i,k in enumerate(key): Q[k]=Q.get(k,0)+N[i]
    N=np.array([norm(Q[k]) for k in key]); lm=np.stack(np.meshgrid(np.linspace(0,1,n),np.linspace(0,1,m)),2).reshape(-1,2)
    if not smooth:
        P=P[I].reshape(-1,3); U=U.reshape(-1,2)[I].reshape(-1,2); lm=lm[I].reshape(-1,2); N=np.repeat([norm(x) for x in f],3,0); I=np.arange(len(P)).reshape(-1,3)
    _add(P,N,U.reshape(-1,2),layer,tint,I,lm,du.max(),dv.max(),d)
def wall(p,q,z0,z1,layer,tint=(1,1,1),d=1.0,u0=0.0,v0=0.0,scale=1.0):
    """竖墙：站在外面看，p 在左、q 在右"""
    p=V3(p[0],p[1],z0); q=V3(q[0],q[1],z0); h=V3(0,0,z1-z0); face([p,q,q+h,p+h],layer,tint,d,scale=scale,shift=(u0/LAYERS[layer][0],v0/LAYERS[layer][1]))
def rot(yaw): c,s=math.cos(yaw),math.sin(yaw); return np.array([[c,-s,0],[s,c,0],[0,0,1]])
def obox(c,h,yaw=0,layer='concrete',tint=(1,1,1),d=1.0,skip='b',top=None,ttint=None,scale=1.0):
    """朝向可转的方块；skip 里的面不画：b 底 t 顶"""
    R=rot(yaw); c=np.asarray(c,float); hx,hy,hz=h; K=[c+R@V3(sx*hx,sy*hy,0) for sx,sy in ((-1,-1),(1,-1),(1,1),(-1,1))]
    for i in range(4): wall(K[i],K[(i+1)%4],c[2]-hz,c[2]+hz,layer,tint,d,scale=scale)
    if 't' not in skip: face([k+V3(0,0,hz) for k in K],top or layer,ttint or tint,d,scale=scale)
    if 'b' not in skip: face([k-V3(0,0,hz) for k in K[::-1]],layer,tint,d*.5)
def beam(a,b,w=.3,h=None,layer='steel',tint=(.6,.6,.6),d=.3,caps=False):
    a,b=np.asarray(a,float),np.asarray(b,float); t=norm(b-a); s=norm(np.cross(t,UP)) if abs(t[2])<.95 else V3(1,0,0); u=np.cross(s,t); h=h or w; K=[s*w/2*i+u*h/2*j for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))]
    for i in range(4): k,l=K[i],K[(i+1)%4]; face([a+l,a+k,b+k,b+l],layer,tint,d)
    if caps: face([a+k for k in K[::-1]][::-1],layer,tint,d); face([b+k for k in K][::-1],layer,tint,d)
def lathe(c,prof,layer,tint=(1,1,1),seg=16,d=.5,smooth=True,scale=1.0):
    c=np.asarray(c,float); A=np.linspace(0,2*math.pi,seg+1); grid([[c+V3(r*math.cos(a),r*math.sin(a),h) for a in A] for r,h in prof],layer,tint,d,smooth=smooth,scale=scale)
def tree(kind,x,y,z,s=1.0,tint=(1,1,1)): TREE.append((kind,x,y,z,s,tint,random.random()<.5))
# ---------- 楼 ----------
FL=dict(brick=(3,3),stuccoA=(3,3),stuccoB=(4,3),stuccoC=(3,3),office=(6,3.5),tower=(1.5,3.6),flats=(6,3),panel=(3,2.8))
def flatroof(K,z,layer,tint,det,rs):
    """女儿墙、屋面和屋顶设备"""
    ph=.9; C=sum(K)/4; I=[C+(k-C)*(1-.35/max(.8,np.linalg.norm(k-C)*.7)) for k in K]
    for i in range(4):
        a,b,c,e=K[i],K[(i+1)%4],I[(i+1)%4],I[i]; up=V3(0,0,z+ph); wall(a,b,z,z+ph,'concrete',tint,.6); face([a+up,b+up,c+up,e+up],'concrete',tint,.5)
        if det: wall(c,e,z+.1,z+ph,'concrete',tint,.5)
    face([k+V3(0,0,z+.1) for k in I],'flatroof',(1,1,1),.6)
    if not det: return
    e1,e2=K[1]-K[0],K[3]-K[0]; w,dp=np.linalg.norm(e1),np.linalg.norm(e2); yaw=math.atan2(e1[1],e1[0]); at=lambda u,v,h: K[0]+e1*u+e2*v+V3(0,0,z+.1+h)
    if min(w,dp)>8: h=1.4; obox(at(rs.uniform(.3,.7),rs.uniform(.35,.65),h),(1.6,2.2,h),yaw,'concrete',tint,.6,top='flatroof')
    for _ in range(rs.randint(2,3+int(w*dp/90))): s=rs.uniform(.5,1.2); obox(at(rs.uniform(.12,.88),rs.uniform(.15,.85),s*.6),(s,s*rs.uniform(.5,1),s*.6),yaw,'steel',(.62,.63,.62),.4)
    for _ in range(rs.randint(1,4)): p=at(rs.uniform(.1,.9),rs.uniform(.1,.9),0); beam(p,p+V3(0,0,rs.uniform(1.2,2.4)),.22,layer='steel',tint=(.45,.45,.44))
    if rs.random()<.5: p=at(rs.uniform(.2,.8),rs.uniform(.2,.8),0); q=p+V3(0,0,rs.uniform(3,6)); beam(p,q,.07,tint=(.25,.25,.25)); [beam(q-V3(.5,0,.3+i*.35),q-V3(-.5,0,.3+i*.35),.04,tint=(.3,.3,.3)) for i in range(4)]
    if rs.random()<.3: c=at(rs.uniform(.2,.8),rs.uniform(.2,.8),0); lathe(c+V3(0,0,1.2),[(1.3,0),(1.3,2.4),(0,3.0)],'steel',(.5,.44,.38),12,.4); [beam(c+V3(a,b,0),c+V3(a,b,1.3),.12,tint=(.3,.3,.3)) for a in (-.8,.8) for b in (-.8,.8)]
def tiled(K,z,yaw,w,dp,pitch,rs,layer='clay',tint=(1,1,1),hip=False,det=1,over=.45,wl='stuccoC',wt=(1,1,1)):
    """瓦顶：双坡或四坡，出檐，加烟囱"""
    R=rot(yaw); C=sum(K)/4; long=w>=dp; a,b=(w/2,dp/2) if long else (dp/2,w/2); R=R if long else R@rot(math.pi/2); A,B=a+over,b+over; h=b*pitch; oh=over*pitch; P=lambda x,y,zz: C+R@V3(x,y,0)+V3(0,0,z+zz); r=max(.0,A-B) if hip else A
    face([P(-A,-B,-oh),P(A,-B,-oh),P(r,0,h),P(-r,0,h)],layer,tint,1); face([P(A,B,-oh),P(-A,B,-oh),P(-r,0,h),P(r,0,h)],layer,tint,1)
    if hip: face([P(A,-B,-oh),P(A,B,-oh),P(r,0,h)],layer,tint,1); face([P(-A,B,-oh),P(-A,-B,-oh),P(-r,0,h)],layer,tint,1)
    else: face([P(a,-b,0),P(a,b,0),P(a,0,h)],wl if wl!='stuccoA' else 'stuccoC',wt,.8,shift=(0,.38)); face([P(-a,b,0),P(-a,-b,0),P(-a,0,h)],wl if wl!='stuccoA' else 'stuccoC',wt,.8,shift=(0,.38))
    E=[P(-A,-B,-oh),P(A,-B,-oh),P(A,B,-oh),P(-A,B,-oh)]; t=V3(0,0,.16)
    for i in range(4 if hip else 0): face([E[i]-t,E[(i+1)%4]-t,E[(i+1)%4],E[i]],'concrete',(.55,.5,.42),.2)
    if not hip:
        for s in (-1,1): p,q=P(-A*s,-B*s*1,-oh),P(A*s,-B*s*1,-oh); face([p-t,q-t,q,p],'concrete',(.55,.5,.42),.2)
        for s in (-1,1):
            for e in (-1,1): p,q=P(s*A,e*B,-oh),P(s*A,0,h); pts=[p-t,q-t,q,p]; face(pts if s*e<0 else pts[::-1],'concrete',(.6,.55,.46),.2)
    face([e-t for e in E[::-1]],'concrete',(.42,.37,.30),.3)
    if det:
        for _ in range(rs.randint(1,2)): x=rs.uniform(-.7,.7)*a; y=rs.uniform(-.5,.5)*b; zz=h*(1-abs(y)/b)+.5; obox(P(x,y,zz-.3),(.32,.45,.9),yaw,'concrete',wt,.4); obox(P(x,y,zz+.66),(.42,.55,.07),yaw,'concrete',(.6,.55,.5),.3)
def building(x,y,z,w,dp,yaw=0,floors=3,style='stuccoA',tint=(1,1,1),roof='flat',det=1,rs=random,pitch=.42,side=None,shop=False,sink=3.0,rtint=None):
    """z 是地面；墙往下多埋 sink 米，坡地上不露底"""
    b,fh=FL[style]; w=max(b,round(w/b)*b); dp=max(b,round(dp/b)*b); R=rot(yaw); C=V3(x,y,0); K=[C+R@V3(sx*w/2,sy*dp/2,0) for sx,sy in ((-1,-1),(1,-1),(1,1),(-1,1))]; H=fh*floors; o=rs.randint(0,3)*b; g=0
    if shop: g=4.0; [wall(K[i],K[(i+1)%4],z,z+g,'shop',tint,1,u0=o) for i in range(4)]
    for i in range(4):
        st=side if side and i%2 else style; wall(K[i],K[(i+1)%4],z+g,z+g+H,st,tint,1,u0=o if st==style else rs.randint(0,2)*3)
        if sink: wall(K[i],K[(i+1)%4],z-sink,z,'stone' if 'stucco' in style else 'concrete',(.9,.85,.78),.3)
    H+=g
    if det and 'stucco' in style:      # 檐口线
        e=.14; J=[C+R@V3(sx*(w/2+e),sy*(dp/2+e),0) for sx,sy in ((-1,-1),(1,-1),(1,1),(-1,1))]
        for zz in ([z+g] if shop else [])+[z+H-.02]:
            for i in range(4): wall(J[i],J[(i+1)%4],zz-.22,zz,'concrete',(1.0,.95,.85),.3); a,c=J[i],J[(i+1)%4]; face([a+V3(0,0,zz),c+V3(0,0,zz),K[(i+1)%4]+V3(0,0,zz),K[i]+V3(0,0,zz)],'concrete',(1,.95,.85),.2)
    if roof=='flat': flatroof(K,z+H,style,tint,det,rs)
    else: tiled(K,z+H,yaw,w,dp,pitch,rs,'slate' if roof=='slate' else 'clay',rtint or tuple(rs.uniform(.82,1.12)*c for c in (1,.97,.93)),hip=roof=='hip' or roof=='slate',det=det,wl=side or style,wt=tint)
    return z+H
# ---------- 港口设备 ----------
def boxes(x,y,z,nx,ny,h,yaw,cols,rs,L=12.19,W=2.44,H=2.59,gap=.12,d=.7):
    """一片集装箱堆：h(i,j) 返回层数，只画露在外面的面"""
    R=rot(yaw); O=V3(x,y,z); hh=[[h(i,j) for j in range(ny)] for i in range(nx)]; at=lambda i,j: hh[i][j] if 0<=i<nx and 0<=j<ny else 0; S=6.06/8.5; bw=LAYERS['box'][0]
    for i in range(nx):
        for j in range(ny):
            for k in range(hh[i][j]):
                c=rs.choice(cols); f=rs.uniform(.82,1.1); c=tuple(f*q for q in c); x0,x1,y0,y1,z0,z1=i*(L+.35),i*(L+.35)+L,j*(W+gap),j*(W+gap)+W,k*H,k*H+H; P=lambda a,b,e: O+R@V3(a,b,e)
                def put(pts,u0,u1):
                    s=PILES[CUR]; pts=np.array(pts); n=norm(np.cross(pts[1]-pts[0],pts[3]-pts[0])); uv=np.array([(u0,0),(u1,0),(u1,1),(u0,1)],float); w=np.linalg.norm(pts[1]-pts[0]); _add(pts,np.tile(n,(4,1)),uv,'box',c,[(0,1,2),(0,2,3)],np.array([(0,0),(1,0),(1,1),(0,1)],float),w,H,d)
                m=rs.random()<.5; half=L>8
                if at(i,j-1)<=k:
                    if half: put([P(x0,y0,z0),P((x0+x1)/2,y0,z0),P((x0+x1)/2,y0,z1),P(x0,y0,z1)],0,S); put([P((x0+x1)/2,y0,z0),P(x1,y0,z0),P(x1,y0,z1),P((x0+x1)/2,y0,z1)],.02*S,S)
                    else: put([P(x0,y0,z0),P(x1,y0,z0),P(x1,y0,z1),P(x0,y0,z1)],0,S)
                if at(i,j+1)<=k:
                    if half: put([P(x1,y1,z0),P((x0+x1)/2,y1,z0),P((x0+x1)/2,y1,z1),P(x1,y1,z1)],0,S); put([P((x0+x1)/2,y1,z0),P(x0,y1,z0),P(x0,y1,z1),P((x0+x1)/2,y1,z1)],.02*S,S)
                    else: put([P(x1,y1,z0),P(x0,y1,z0),P(x0,y1,z1),P(x1,y1,z1)],0,S)
                if at(i+1,j)<=k: put([P(x1,y0,z0),P(x1,y1,z0),P(x1,y1,z1),P(x1,y0,z1)],S+.004,1)
                if at(i-1,j)<=k: put([P(x0,y1,z0),P(x0,y0,z0),P(x0,y0,z1),P(x0,y1,z1)],S+.004,1)
                if k==hh[i][j]-1: face([P(x0,y0,z1),P(x1,y0,z1),P(x1,y1,z1),P(x0,y1,z1)],'steel',tuple(.8*q for q in c),d*.6)
def truss(a,b,h,w,n,s,tint,lay='steel'):
    """矩形截面桁架：四根弦杆加斜腹杆；h、w 是截面高宽向量"""
    a,b,h,w=[np.asarray(q,float) for q in (a,b,h,w)]
    for u in (-.5,.5):
        for v in (0,1): beam(a+w*u+h*v,b+w*u+h*v,s,layer=lay,tint=tint)
        for i in range(n): p,q=a+(b-a)*i/n+w*u,a+(b-a)*(i+1)/n+w*u; beam(p+(h if i%2 else 0),q+(0 if i%2 else h),s*.6,tint=tint); beam(p,p+h,s*.6,tint=tint)
    for i in range(0,n+1,2): p=a+(b-a)*i/n+h; beam(p-w/2,p+w/2,s*.6,tint=tint)
def sts(x,y,z=0,yaw=0,tint=(.13,.27,.42),reach=46,up=False,trolley=.5,det=1):
    """岸边集装箱起重机：y 是海侧轨道，臂架朝 -y 伸出"""
    R=rot(yaw); O=V3(x,y,z); P=lambda a,b,c: O+R@V3(a,b,c); G=24; W=9; H=31; W2=(.8,.8,.78); T=tint
    for sx in (-1,1):
        for b in (0,G):
            beam(P(sx*W,b,1.6),P(sx*W*.86,b,H+3),1.3,1.3,tint=T,d=.6); obox(P(sx*W,b,.9),(3.6,.7,.8),yaw,'steel',(.6,.42,.08),.4)
            for k in (-2.6,-.9,.9,2.6): lathe(P(sx*W+k,b-.4,.4),[(.4,0),(.4,.01)],'steel',(.05,.05,.05),8)
        beam(P(sx*W*.94,0,11),P(sx*W*.94,G,11),1.0,1.5,tint=T,d=.5); beam(P(sx*W*.86,-.6,H+3),P(sx*W*.86,G+.6,H+3),1.1,1.6,tint=T,d=.5); beam(P(sx*W*.93,0,11.5),P(sx*W*.87,G,H+2),.6,tint=T); beam(P(sx*W*.86,0,H+3),P(sx*2.4,3,H+20),.8,tint=T); beam(P(sx*W*.86,G,H+3),P(sx*2.4,3,H+20),.45,tint=T)
    for b in (0,G): beam(P(-W*.94,b,11),P(W*.94,b,11),1.0,1.5,tint=T,d=.5); beam(P(-W*.86,b,H+3),P(W*.86,b,H+3),1.1,1.7,tint=T,d=.5)
    beam(P(-3.2,3,H+20),P(3.2,3,H+20),.9,tint=T); zb=H+1.0
    def boom(l): return P(0,-2-l*(.18 if up else 1),zb+l*(.98 if up else 0)) if l>0 else P(0,-2-l,zb)
    for sx in (-1,1):
        w=R@V3(sx*2.9,0,0); beam(P(sx*2.9,G+17,zb),P(sx*2.9,-2,zb),.8,1.9,tint=T,d=.4); beam(boom(.1)+w,boom(reach)+w,.8,1.9,tint=T,d=.4); [beam(boom(l)+w+V3(0,0,.9),P(sx*2.4,3,H+20),.22,tint=T) for l in ((reach*.45,reach*.92) if not up else (reach*.4,))]; beam(P(sx*2.9,G+16,zb+1),P(sx*2.4,3,H+20),.22,tint=T)
        if det: # 走道栏杆
            for h in (1.6,2.1): beam(P(sx*3.6,G+16,zb+h),P(sx*3.6,-2,zb+h),.05,tint=(.7,.6,.1)); beam(boom(.1)+R@V3(sx*3.6,0,h),boom(reach)+R@V3(sx*3.6,0,h),.05,tint=(.7,.6,.1))
    for i in range(12 if det else 5): l=reach*(i+.5)/(12 if det else 5); beam(boom(l)-R@V3(2.9,0,0),boom(l)+R@V3(2.9,0,0),.3,tint=T)
    obox(P(0,G+8,zb+3.4),(3.6,6.5,2.4),yaw,'shed',(.85,.85,.82),.5,skip=''); obox(P(4.6,14,8.8),(.1,.1,.1),yaw)
    if det:      # 之字楼梯、电缆卷筒、灯
        for k in range(7): a,b=(G-1.2,G-6.2) if k%2 else (G-6.2,G-1.2); beam(P(W*.92+1.6,a,2+k*4.2),P(W*.92+1.6,b,6.2+k*4.2),.7,.12,tint=(.45,.45,.43)); beam(P(W*.92+2,a,3+k*4.2),P(W*.92+2,b,7.2+k*4.2),.05,tint=(.7,.6,.1)); obox(P(W*.92+1.6,b,6.2+k*4.2),(.6,.8,.06),yaw,'steel',(.45,.45,.43),.2,skip='')
        lathe(P(-W-1.2,G-3,9),[(0,0),(2.2,0),(2.2,.6),(0,.6)],'steel',(.3,.3,.3),14)
    if not up:
        l=reach*trolley; c=boom(l)-V3(0,0,1.4); obox(c,(2.6,1.8,.5),yaw,'steel',(.3,.3,.3),.3,skip=''); obox(c+R@V3(1.6,2.8,-1.8),(1.1,1.2,1.2),yaw,'deckhouse',(.9,.9,.9),.4,skip='')
        return c
def straddle(x,y,z,yaw,span,h,tint=(.62,.40,.07)):
    """轮胎吊"""
    R=rot(yaw); P=lambda a,b,c: V3(x,y,z)+R@V3(a,b,c)
    for sx in (-1,1):
        for sy in (-1,1): beam(P(sx*span/2,sy*3.4,1.2),P(sx*span/2,sy*2.6,h),.8,tint=tint,d=.5); obox(P(sx*span/2,sy*3.6,.7),(.5,1.3,.7),yaw,'steel',(.08,.08,.08),.3)
        beam(P(sx*span/2,-3.4,1.8),P(sx*span/2,3.4,1.8),.7,1.0,tint=tint); beam(P(sx*span/2,-2.8,h),P(sx*span/2,2.8,h),.7,1.0,tint=tint)
    for sy in (-1,1): beam(P(-span/2-1,sy*2.0,h+.8),P(span/2+1,sy*2.0,h+.8),.7,1.5,tint=tint,d=.5)
    obox(P(rnd(-.3,.3)*span,0,h+2),(1.6,2.2,.6),yaw,'steel',(.3,.3,.3),.3,skip='')
def rnd(a,b): return random.uniform(a,b)
def mast(x,y,z,h=28,n=6):
    """高杆灯"""
    lathe((x,y,z),[(.32,0),(.14,h)],'steel',(.55,.56,.55),8,.2); lathe((x,y,z+h),[(1.5,-.1),(1.5,.1)],'steel',(.4,.4,.4),10,.2)
    for i in range(n): a=i/n*6.283; obox((x+1.6*math.cos(a),y+1.6*math.sin(a),z+h-.2),(.3,.18,.25),a,'steel',(.3,.3,.3),.2,skip='')
def silo(x,y,z,r,h,tint=(.8,.78,.72)): lathe((x,y,z),[(r,0),(r,h),(r*.55,h+r*.45),(0,h+r*.5)],'concrete',tint,20,.8)
def tank(x,y,z,r,h,tint=(.8,.8,.78)):
    lathe((x,y,z),[(r,0),(r,h)],'hull',tint,28,.8); lathe((x,y,z+h),[(r,0),(0,r*.12)],'steel',tint,28,.6)
    for k in (.35,.68,1): lathe((x,y,z+h*k),[(r+.08,-.12),(r+.08,.12)],'steel',(.5,.5,.5),28,.2)
    for i in range(14): a=.3+i*.09; p=V3(x+(r+.5)*math.cos(a),y+(r+.5)*math.sin(a),z+h*i/14); beam(p,V3(x+(r+.5)*math.cos(a+.09),y+(r+.5)*math.sin(a+.09),z+h*(i+1)/14),.7,.1,tint=(.4,.4,.4))
def stack(x,y,z,r,h):
    """红白相间的烟囱"""
    n=9
    for i in range(n): a,b=i/n,(i+1)/n; f=lambda t: r*(1-.42*t); lathe((x,y,z),[(f(a),h*a),(f(b),h*b)],'concrete',(.95,.93,.9) if i%2 or i<4 else (.55,.10,.07),16,.6)
    for k in (.66,.97): lathe((x,y,z+h*k),[(r*.95,0),(r*.95,.9)],'steel',(.35,.35,.35),16,.2)
def pier_lamp(x,y,z,h=7): beam((x,y,z),(x,y,z+h),.14,tint=(.3,.3,.3)); beam((x,y,z+h),(x,y-1.6,z+h+.2),.1,tint=(.3,.3,.3))
# ---------- 船 ----------
def ship(bow,stern,hb,zw,deck,tint,boot=(.42,.10,.07),yaw=0,at=(0,0),fore=1.6,n=26,d=1.0,flare=.52,sheer=1.0):
    """船壳：船艏朝 -x。返回把船体坐标换到世界坐标的函数和半宽函数。bow、stern 是 x，zw 水线，deck 甲板高"""
    R=rot(yaw); O=V3(at[0],at[1],0); T=lambda x,y,z: O+R@V3(x,y,z); L=stern-bow; top=deck+fore
    def half(x,z):
        x0=bow+(top-z)*flare; t=min(1,max(0,(x-x0)/(L*.21+(top-z)*1.1))); e=1-max(0,(x-stern+L*.10)/(L*.10))**2*.18*max(0,1-(z-zw)/(deck-zw)); return hb*(math.sin(t*math.pi/2)**.82 if t>0 else 0)*e
    rise=lambda x: fore*max(0,1-(x-bow)/(L*.13))**.6 if (x-bow)<L*.13 else 0
    def side(zs,layer,tn,cap=False):
        for s in (1,-1):
            G=[]
            for z in zs:
                x0=bow+(top-z)*flare; row=[]
                for i in range(n+1): x=x0+(stern-x0)*(i/n)**1.7; zz=z; row.append(T(x,s*half(x,z),zz))
                G.append(row)
            grid(G,layer,tn,d,flip=s>0,smooth=True)
        G=[[T(stern,-half(stern,z),z),T(stern,half(stern,z),z)] for z in zs]; grid(G,layer,tn,d,smooth=True)
    side([zw-1.4,zw-.2,zw+.55],'hull',boot); side([zw+.55,zw+.7],'hull',(.9,.9,.88)); hs=np.linspace(zw+.7,deck,5); side(list(hs),'hull',tint)
    # 舷墙：船艏高起一截
    X=np.array([bow+(stern-bow)*(i/n)**1.7 for i in range(n+1)])
    for s in (1,-1):
        rows=[]
        for k in (0,1): rows.append([T(max(x,bow+(top-deck-k*rise(x))*flare),s*half(max(x,bow+(top-deck-k*rise(x))*flare),deck+k*rise(x)),deck+k*(rise(x)+.05)) for x in X])
        grid(rows,'hull',tint,d,flip=s>0); grid(rows,'hull',tuple(.9*c for c in tint),d*.4,flip=s<0)
    grid([[T(x,-half(x,deck)*.99,deck-.05) for x in X],[T(x,half(x,deck)*.99,deck-.05) for x in X]],'steel',(.33,.13,.09),d*.7,smooth=True)
    return T,half
def railing(P,h=1.05,tint=(.75,.75,.72),step=1.5,w=.045):
    for a,b in zip(P,P[1:]):
        a,b=np.asarray(a,float),np.asarray(b,float); u=V3(0,0,1)
        for k in (1,.66,.33): beam(a+u*h*k,b+u*h*k,w*.8,tint=tint,d=.1)
        for i in range(max(1,int(np.linalg.norm(b-a)/step))): p=a+(b-a)*i/max(1,int(np.linalg.norm(b-a)/step)); beam(p,p+u*h,w,tint=tint,d=.1)
def tower_block(T,x,y0,y1,w,z,floors,yaw,tint=(.93,.92,.88),wing=1.5):
    """船楼：一层层带走廊，顶上是驾驶台、桅杆和雷达"""
    hy=(y1-y0)/2; yc=(y0+y1)/2; h=2.8*floors; obox(T(x,yc,z+h/2),(w,hy,h/2),yaw,'deckhouse',tint,.9,top='steel')
    for k in range(1,floors+1): obox(T(x,yc,z+2.8*k),(w+.9,hy+.9,.08),yaw,'steel',tint,.3,skip='')
    b=z+h; obox(T(x-.4,yc,b+1.5),(w*.8,hy+wing,.0+1.3),yaw,'deckhouse',tint,.8,top='steel'); obox(T(x-.4-w*.8-.02,yc,b+1.75),(.05,hy+wing-.2,.55),yaw,'tower',(1,1,1),.4)
    m=T(x,yc,b+2.8); beam(m,m+V3(0,0,6),.35,tint=tint); beam(m+V3(-1.4,0,3.6),m+V3(1.4,0,3.6),.16,tint=tint); beam(m+V3(-1.0,0,5),m+V3(1.0,0,5),.12,tint=tint); obox(m+V3(0,0,4.2),(.2,1.3,.12),yaw,'steel',(.8,.8,.8),.2,skip='')
    for s in (-1,1): lathe(T(x+w*.5,yc+s*hy*.5,b+2.8),[(.5,0),(.62,.5),(.5,1.0),(0,1.2)],'steel',(.9,.9,.88),8,.2)
    return b+2.8
def sail(x,y,z,yaw,s=1.0,tint=(.9,.9,.88),up=True):
    T,half=ship(-4.4*s,4.4*s,1.45*s,z,z+1.0*s,tint,boot=(.08,.12,.2),yaw=yaw,at=(x,y),fore=.25*s,n=9,d=.5,flare=.7); obox(T(.4*s,0,z+1.25*s),(1.5*s,.8*s,.3*s),yaw,'deckhouse',(.9,.9,.88),.3); m=T(-.6*s,0,z+1*s); beam(m,m+V3(0,0,11*s),.13*s,tint=(.75,.75,.74)); beam(m+V3(0,0,1.2*s),T(3.6*s,0,z+2.2*s),.12*s,tint=(.75,.75,.74))
    for e in (-4.2,4.2): beam(T(e*s,0,z+1.2*s),m+V3(0,0,10.9*s),.035*s,tint=(.4,.4,.4))
    if up: a,b,c=T(-.5*s,.02,z+2.4*s),T(3.5*s,.3*s,z+2.5*s),m+V3(0,0,10.8*s); face([a,b,c],'concrete',(1.3,1.28,1.2),.6); face([b,a,c],'concrete',(1.3,1.28,1.2),.6); a,b=T(-4.1*s,0,z+1.4*s),T(-.7*s,.3*s,z+2*s); c=m+V3(0,0,9.6*s); face([a,b,c],'concrete',(1.3,1.28,1.2),.6); face([b,a,c],'concrete',(1.3,1.28,1.2),.6)
def skiff(x,y,z,yaw,tint,s=1.0):
    T,h=ship(-2.6*s,2.6*s,.95*s,z,z+.65*s,tint,boot=tint,yaw=yaw,at=(x,y),fore=.3*s,n=8,d=.5,flare=.7)
    if random.random()<.45: obox(T(.6*s,0,z+1.2*s),(.75*s,.6*s,.6*s),yaw,'deckhouse',(.9,.88,.82),.4)
def lighthouse(x,y,z,h=14,tint=(.93,.92,.88),band=(.55,.09,.06)):
    n=5
    for i in range(n): a,b=i/n,(i+1)/n; f=lambda t: 2.1-.75*t; lathe((x,y,z),[(f(a),h*a),(f(b),h*b)],'concrete',tint if i%2==0 else band,18,1)
    lathe((x,y,z+h),[(1.35,0),(2.0,.25),(2.0,.45),(1.2,.45),(1.2,.9)],'concrete',tint,18,.6); lathe((x,y,z+h+.9),[(1.05,0),(1.05,1.8)],'tower',(1,1,1),12,.4); lathe((x,y,z+h+2.7),[(1.35,0),(.7,.8),(0,1.2)],'steel',band,14,.4)
    railing([(x+1.95*math.cos(a),y+1.95*math.sin(a),z+h+.45) for a in np.linspace(0,6.2832,13)],.95,(.85,.85,.82),9)
def riprap(path,w,z0,z1,cap=True,rs=random,rough=1.1):
    """防波堤：乱石坡加混凝土堤顶"""
    P=[V3(*p,0) for p in path]; n=[]; S=[]
    for a,b in zip(P,P[1:]):
        k=max(1,int(np.linalg.norm(b-a)/3)); S+=[a+(b-a)*i/k for i in range(k)]
    S.append(P[-1]); prof=[(-1,0),(-.8,.35),(-.62,.65),(-.42,1),(.42,1),(.62,.65),(.8,.35),(1,0)]; G=[]
    for u,h in prof:
        row=[]
        for i,p in enumerate(S): t=norm(S[min(i+1,len(S)-1)]-S[max(i-1,0)]); s=V3(-t[1],t[0],0); j=0 if h==1 and abs(u)<.4 else rough; row.append(p+s*w*u+V3(rs.uniform(-j,j)*.8,rs.uniform(-j,j)*.6,z0+(z1-z0)*h+rs.uniform(-j,j)*.5))
        G.append(row)
    grid(G,'riprap',(1,1,1),.8,smooth=False,flip=True)
    if cap:
        for a,b in zip(P,P[1:]): m=(a+b)/2; L=np.linalg.norm(b-a); obox((m[0],m[1],z1+.35),(L/2+.6,w*.3,.7),math.atan2(b[1]-a[1],b[0]-a[0]),'concrete',(.95,.92,.86),.8)
# ---------- 地形 ----------
def fbm(x,y,seed=0,oct=5,f=1.0):
    r=np.random.RandomState(seed); v=0; a=1; t=0
    for o in range(oct):
        g=r.rand(64,64); X,Y=np.asarray(x)*f+o*17.3,np.asarray(y)*f+o*9.1; i,j=np.floor(X).astype(int),np.floor(Y).astype(int); u,w=X-i,Y-j; u,w=u*u*(3-2*u),w*w*(3-2*w); q=lambda a_,b_: g[b_%64,a_%64]
        v=v+a*((q(i,j)*(1-u)+q(i+1,j)*u)*(1-w)+(q(i,j+1)*(1-u)+q(i+1,j+1)*u)*w); t+=a; a*=.5; f*=2.03
    return v/t
def terrain(H,c,rad,ang,layer='scrub',tint=lambda x,y,z:(1,1,1),d=.18,skip=None):
    """扇形地形网格：越远格子越大。H(x,y) 给高度；rad 是半径列表，ang 是角度列表"""
    A,Rr=np.meshgrid(ang,rad); X=c[0]+Rr*np.cos(A); Y=c[1]+Rr*np.sin(A); Z=H(X,Y); G=np.stack([X,Y,Z],2); W,Hh=LAYERS[layer]; uv=np.stack([X/W,Y/Hh],2); n0=PILES[CUR].n; grid(G,layer,(1,1,1),d,uv=uv,smooth=True,flip=False)
    s=PILES[CUR]; C=s.C[-1]; C[:,:3]=np.clip(np.array([tint(x,y,z) for x,y,z in G.reshape(-1,3)]),0,1)
    if skip is not None: I=s.I[-1]; m=G.reshape(-1,3)[(I-n0)].mean(1); keep=~skip(m[:,0],m[:,1],m[:,2]); s.I[-1]=I[keep]
# ---------- 烘焙和导出 ----------
def pack(R,size):
    """架式装箱：找到能放下的最大比例，返回每块的 (x,y,w,h) 像素"""
    def tryk(k):
        S=[(max(1,min(size-4,round(w*d*k))),max(1,min(size-4,round(h*d*k))),i) for i,(_,_,w,h,d) in enumerate(R)]; S.sort(key=lambda t:(-t[1],-t[0])); x=y=1; row=0; o=[None]*len(S)
        for w,h,i in S:
            if x+w+2>size: x=1; y+=row+2; row=0
            if y+h+2>size: return None
            o[i]=(x,y,w,h); x+=w+2; row=max(row,h)
        return o
    lo,hi=.01,40.; best=None
    for _ in range(22):
        m=(lo*hi)**.5; o=tryk(m)
        if o: best=o; lo=m
        else: hi=m
    print('光照贴图每米',round(lo,2),'像素（dens=1）'); return best
def finish(name,size=2048,spp=48,occluders=True):
    M=[]; 
    for g,s in PILES.items():
        if s.n: M.append((g,s))
    R=[r for _,s in M for r in s.R]; at=pack(R,size); k=0; out={}; Q=[]
    for g,s in M:
        L=np.concatenate(s.L)
        for (o,n,*_) in s.R: x,y,w,h=at[k]; L[o:o+n]=(np.array([x,y])+.0+L[o:o+n]*np.array([w,h]))/size; k+=1
        a=dict(P=np.concatenate(s.P),N=np.concatenate(s.N),UV=np.concatenate(s.UV),C=np.concatenate(s.C),L=L,I=np.concatenate(s.I)); out[g]=a; print(g,'顶点',len(a['P']),'三角',len(a['I']),'块',len(s.R))
    np.savez(f'{OUT}/vista_{name}.npz',**{f'{g}_{k}':v for g,a in out.items() for k,v in a.items()},tree=np.array([[LN.index(t[0]),*t[1:5],*t[5],t[6]] for t in TREE],float).reshape(-1,9)); json.dump(dict(size=size,spp=spp),open(f'{OUT}/vista_{name}.json','w')); print('树',len(TREE))
