import numpy as np
from PIL import Image,ImageFilter,ImageDraw
T='/home/user/microsoft/microsoft-rocketbox/Assets/Avatars/Professions/Police_Male_02/Textures/m158_'; O='/home/user/art/out/char/'
L=lambda n:np.asarray(Image.open(T+n+'.tga').convert('RGB')).astype(np.float32)/255
def save(a,n,s=None,q=93):
    i=Image.fromarray((np.clip(a,0,1)*255+.5).astype('uint8')); i=i.resize((s,s),Image.LANCZOS) if s else i; i.save(O+n+'.jpg',quality=q)
def blur(a,r): return np.asarray(Image.fromarray((np.clip(a,0,1)*255).astype('uint8')).filter(ImageFilter.GaussianBlur(r))).astype(np.float32)/255
def remap(a,mask,col,gain,gamma=.85):
    """把近黑布料重新上色：保留褶皱明暗，换成目标颜色"""
    g=a.mean(2,keepdims=True); m=g[mask[...,0]>.5].mean(); r=(g/m)**gamma; r=np.clip(r,.25,2.4); return a*(1-mask)+mask*np.array(col,np.float32)*r*gain
def weave(h,w,seed=1):
    y,x=np.mgrid[0:h,0:w]; rs=np.random.RandomState(seed); return (.5+.25*np.sin(x*2*np.pi/6)+.25*np.sin(y*2*np.pi/6))*.6+rs.rand(h,w)*.4
def regions(S):
    """按 UV 分区：袖子、裤腿、皮肤、其余（背心/靴子）"""
    v,u=np.mgrid[0:S,0:S]/S; return u,v
b=L('body_color'); S=b.shape[0]; u,v=regions(S)
skin=((b[...,0]-b[...,2])>.16)&(b[...,0]>.3)&(v>.8); skin=blur(np.repeat(skin[...,None].astype(np.float32),3,2),1.5)
# 袖子：u<.29 或 >.755，v .42-.825；裤腿：v<.42，u<.265 / >.695（排除 .30 处弹链）
sl=((u<.285)|(u>.757))&(v>.425)&(v<.818); pants=(v<=.425)&((u<.268)|(u>.692))
cl=(sl|pants)&~((v<.42)&(v>.13)&(u>.79)&(u<.95)&(v<.215)); m=blur(np.repeat(cl[...,None].astype(np.float32),3,2),2)*(1-skin)
# 去掉胸背文字：用下方布料覆盖
def patch(a,x0,y0,x1,y1,dy):
    a[y0:y1,x0:x1]=a[y0+dy:y1+dy,x0:x1]
c=b.copy(); X=lambda f:int(f*S)
for (x0,y0,x1,y1) in ((.435,.258,.562,.312),(.396,.424,.480,.466)):
    x0,y0,x1,y1=map(X,(x0,y0,x1,y1)); med=np.median(c[y0-14:y0-4,x0:x1],axis=(0,1)); rs=np.random.RandomState(2); c[y0:y1,x0:x1]=med*(1+.35*(weave(y1-y0,x1-x0)[...,None]-.5))
vest=(1-m)*(1-skin)
c=remap(c,m,(.355,.315,.245),1.0)           # 沙褐色作战服
g=c.mean(2,keepdims=True); c=c*(1-vest)+vest*(np.clip(g*1.35+.012,0,1)*np.array((1.02,1.02,.92)))   # 背心提亮成炭灰
# 袖袋臂章：橙色，敌我识别
for x0 in (.108,.822):
    x0i,y0i,x1i,y1i=map(X,(x0,.503,x0+.066,.584)); a=c[y0i:y1i,x0i:x1i]; k=a.mean(2,keepdims=True); c[y0i:y1i,x0i:x1i]=np.array((.80,.23,.05))*np.clip(k/k.mean(),.5,1.5)
c*= (1+.10*(weave(S,S)[...,None]-.5))*1.0
save(c,'body_col'); 
def orm(n,lo,hi,s=None,out=None):
    s_=L(n+'_specular').mean(2); r=hi-(hi-lo)*np.clip(s_*1.6,0,1); a=np.dstack([np.ones_like(r),r,np.zeros_like(r)]); save(a,(out or n)+'_orm',s); return r
def nrm(n,s=None): a=L(n+'_normal'); save(a,n+'_nrm',s,95); return a
rb=orm('body',.55,.95); nb=L('body_normal').copy()
for R in ((.435,.258,.562,.312),(.396,.424,.480,.466)):
    x0,y0,x1,y1=map(X,R); nb[y0:y1,x0:x1]=(.5,.5,1)
save(nb,'body_nrm',q=95)
h=L('head_color'); hs=((h[...,0]-h[...,2])>.12)&(h[...,0]>.3); hs=blur(np.repeat(hs[...,None].astype(np.float32),3,2),2); h=h*hs+(1-hs)*np.clip(h*1.5+.01,0,1); save(h,'head_col',1024); orm('head',.6,.95,1024); nrm('head',1024)
k=L('helmet_color'); uu,vv=regions(k.shape[0]); sh=((vv>.55)&(np.abs(uu-.5)<.5)).astype(np.float32); sh=blur(np.repeat(sh[...,None],3,2),4); g=k.mean(2,keepdims=True); k2=np.clip(g/.105,.3,2.2)**.8*np.array((.30,.265,.205)); k=k2*sh+(1-sh)*np.clip(k*1.4,0,1); save(k,'helmet_col',1024); orm('helmet',.4,.85,1024); nrm('helmet',1024)
e=L('equipment_color'); save(np.clip(e*1.5+.01,0,1),'equipment_col'); orm('equipment',.4,.9); nrm('equipment')
p=L('pistol_color'); save(p,'pistol_col',512); orm('pistol',.25,.6,512); nrm('pistol',512)
save(np.full((64,64,3),.02),'opacity_col'); save(np.dstack([np.ones((64,64)),np.full((64,64),.08),np.zeros((64,64))]),'opacity_orm')
# 第一人称手臂贴图：左右两块裁出放大 2 倍，加布纹细节
def crop(a): 
    A=a[X(.42):S]; l=A[:,:X(.29)]; r=A[:,X(1-.29):]; return np.concatenate([l,r],1)
def up(a,w,h): return np.asarray(Image.fromarray((np.clip(a,0,1)*255).astype('uint8')).resize((w,h),Image.LANCZOS)).astype(np.float32)/255
W,H=2048,2048; ac=up(crop(c),W,H); an=up(crop(nb),W,H); ar=up(np.repeat(crop(rb[...,None]),3,2),W,H)
sk=up(crop(skin),W,H)[...,:1]; y,x=np.mgrid[0:H,0:W]; 
# 斜纹布 + 防撕裂格
tw=np.sin((x+y)*2*np.pi/7); rip=((x%56)<3)|((y%56)<3); hgt=tw*.5+rip*1.2; gx=np.gradient(hgt,axis=1); gy=np.gradient(hgt,axis=0); fab=(1-sk)
rs=np.random.RandomState(5); pore=blur(np.repeat(rs.rand(H,W,1).astype(np.float32),3,2),1.2)[...,:1]
ac=ac*(1+fab*(.09*tw[...,None]+.08*rip[...,None]))*(1+sk*(pore-.5)*.5); ac=ac*(1-sk)+sk*ac*np.array((.93,.86,.82))
an[...,0:1]+=-gx[...,None]*.10*fab; an[...,1:2]+=gy[...,None]*.10*fab
# 上臂口袋原本是亮橙色，检视时手臂前伸会露出来：换成袖子的颜色，保留明暗
def pocket(a):
    r,g,b=a[...,0],a[...,1],a[...,2]; yy,xx=y/H,x/W; box=(yy>.13)&(yy<.30)&(((xx>.17)&(xx<.32))|((xx>.675)&(xx<.825)))
    m=np.clip(((r-b)/np.maximum(r,.004)-.36)/.12,0,1)*(r>.235)*box; ref=a[int(H*.30):int(H*.34),int(W*.2):int(W*.3)].reshape(-1,3).mean(0); L=(r+g)/2
    return a*(1-m[...,None])+ref*.92*np.clip(L/np.median(L[m>.5]),.35,1.5)[...,None]*m[...,None]
ac=pocket(ac); save(ac,'arms_col'); save(an,'arms_nrm',q=94); save(np.dstack([np.ones((H,W)),np.clip(ar[...,0]*(1-sk[...,0])+sk[...,0]*.52,0,1),np.zeros((H,W))]),'arms_orm')
o=Image.new('RGB',(1500,750)); o.paste(Image.open(O+'body_col.jpg').resize((750,750)),(0,0)); o.paste(Image.open(O+'arms_col.jpg').resize((750,750)),(750,0)); o.save('/home/user/art/shots/ct.jpg')
