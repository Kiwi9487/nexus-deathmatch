"""雪山的天然部分：雪地、山体、岩壁、冰洞。map_snow.py 调用；平面数据都来自 snow_plan.py。"""
from mapkit import *
import numpy as np, snow_plan as P
from scipy.ndimage import gaussian_filter,distance_transform_edt,map_coordinates
from scipy.spatial import cKDTree
from shapely.geometry import Point,LineString,box as RECT
from shapely.ops import unary_union
from shapely import contains_xy
RS=np.random.RandomState(23)
HOLE=unary_union([P.NAT,P.CUT]).difference(P.FP)                     # 露天、看得见雪地的地方
ROOF={'station':7.6,'gallery':9.6,'gstair':9.6,'control':10.9,'boiler':8.3,'tunnel':6.6,'hangar':9.6,'garage':7.7,'glink':6.4}

def pmat(name,t,diff,tint=(1,1,1),rough=1.,metal=0.,nrm=1.):
    """Poly Haven 的法线和粗糙度，换上自己调过色的底色"""
    m=pbr(name,t,tint,rough,metal,nrm); i=next(n for n in m.node_tree.nodes if n.type=='TEX_IMAGE' and n.image.filepath.endswith('Diffuse.jpg')); i.image=tex(f'{OUT}/tex_{diff}.jpg'); return m
SNOW=flat('snow_ground',(.86,.88,.90),.7); CAP=flat('snowcap',(.86,.88,.90),.7); ICE=flat('ice_wall',(.46,.68,.80),.15); ICEF=flat('ice_floor',(.55,.68,.76),.2); ICIC=flat('ice_icicle',(.62,.76,.84),.1)
for m_,e_ in ((ICE,.075),(ICEF,.03)): b_=m_.node_tree.nodes['Principled BSDF']; b_.inputs['Emission Color'].default_value=(.10,.46,.80,1); b_.inputs['Emission Strength'].default_value=e_      # 冰层透进来的天光
FAR=flat('rock_far',(.45,.47,.5),.9)
def obj(name,V,F_,mat,dens=1,smooth=True,uv=None):
    me=bpy.data.meshes.new(name); V=np.asarray(V,np.float32); F_=np.asarray(F_,np.int32); k=F_.shape[1]
    me.vertices.add(len(V)); me.vertices.foreach_set('co',V.ravel()); me.loops.add(F_.size); me.loops.foreach_set('vertex_index',F_.ravel()); me.polygons.add(len(F_)); me.polygons.foreach_set('loop_start',np.arange(0,F_.size,k,dtype=np.int32)); me.polygons.foreach_set('loop_total',np.full(len(F_),k,np.int32))
    me.update(calc_edges=True); me.validate(); me.polygons.foreach_set('use_smooth',np.full(len(me.polygons),smooth))
    u=me.uv_layers.new(name='UVMap'); q=V[F_.ravel()]; u.data.foreach_set('uv',(np.c_[q[:,0],q[:,1]]/2. if uv is None else uv(q)).astype(np.float32).ravel())
    me.materials.append(mat); o=bpy.data.objects.new(name,me); S.collection.objects.link(o); o['dens']=dens; INST.append(o); return o
def reduce(o,ratio):
    o.modifiers.new('t','TRIANGULATE'); m=o.modifiers.new('d','DECIMATE'); m.ratio=ratio; dg=bpy.context.evaluated_depsgraph_get(); me=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); old=o.data; o.data=me; bpy.data.meshes.remove(old); return o
def grid(z,ok,cell,x0=0,y0=0):
    """高度场中 ok 的格子变成四边形"""
    ny,nx=z.shape; idx=np.full(z.shape,-1); c=ok; use=np.zeros(z.shape,bool); use[:-1,:-1]|=c; use[1:,:-1]|=c; use[:-1,1:]|=c; use[1:,1:]|=c; idx[use]=np.arange(use.sum()); j,i=np.nonzero(use); V=np.c_[x0+i*cell,y0+j*cell,z[use]]; j,i=np.nonzero(c)
    return V,np.c_[idx[j,i],idx[j,i+1],idx[j+1,i+1],idx[j+1,i]]

# ---------- 雪地 ----------
def ground(H):
    cx,cy=np.meshgrid((np.arange(P.NX-1)+.5)*P.CELL,(np.arange(P.NY-1)+.5)*P.CELL); near=HOLE.buffer(1.7); inn=contains_xy(P.FP.buffer(-.55),cx,cy); cave=contains_xy(P.CAVE.difference(P.NAT.buffer(.01)).buffer(.9),cx,cy)&~contains_xy(P.NAT.buffer(-.1),cx,cy)&~inn
    ok=contains_xy(near,cx,cy)&~inn&~cave; G=H.copy(); gx,gy=np.meshgrid(np.arange(P.NX)*P.CELL,np.arange(P.NY)*P.CELL); core=contains_xy(P.CUT.buffer(-.35),gx,gy); rim=contains_xy(RECT(91.35,56.6,101.25,66.8),gx,gy)&~core; _,(iy,ix)=distance_transform_edt(~core,return_indices=True); G[rim]=G[iy,ix][rim]      # 坡道两侧的雪面在挡墙底下收住，不顺着墙爬上来
    V,F_=grid(G,ok,P.CELL); a=reduce(obj('terrain',V,F_,SNOW),.34); V,F_=grid(G,cave,P.CELL); b=reduce(obj('terrain_ice',V,F_,ICEF),.4); print('ground',len(a.data.polygons),len(b.data.polygons)); return a,b

def boxed(o,sc):
    me=o.data; n=np.empty(len(me.polygons)*3,np.float32); me.polygons.foreach_get('normal',n); n=np.repeat(n.reshape(-1,3),3,0) if len(me.loops)==3*len(me.polygons) else None
    if n is None: return
    li=np.empty(len(me.loops),np.int32); me.loops.foreach_get('vertex_index',li); v=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get('co',v); v=v.reshape(-1,3)[li]; a=np.abs(n)*[1,1,.8]; k=a.argmax(1); u=np.where((k==0)[:,None],v[:,[1,2]],np.where((k==1)[:,None],v[:,[0,2]],v[:,[0,1]])); me.uv_layers[0].data.foreach_set('uv',(u/sc).astype(np.float32).ravel())
# ---------- 山体 ----------
IC=[]
MC=.5; MX0,MY0,MX1,MY1=-44,-34,172,150
def mountain(H):
    x=np.arange(MX0,MX1+.01,MC); y=np.arange(MY0,MY1+.01,MC); X,Y=np.meshgrid(x,y); hole=contains_xy(HOLE,X,Y); fp=contains_xy(P.FP,X,Y); hole|=~fp&contains_xy(HOLE.buffer(1.05).intersection(P.FP.buffer(1.05)),X,Y)&(contains_xy(HOLE.buffer(.8),X,Y)|contains_xy(HOLE.buffer(1.05),X,Y)&contains_xy(P.FP.buffer(.55),X,Y)); src=hole|fp
    d,(iy,ix)=distance_transform_edt(~src,return_indices=True); d=d*MC; hx,hy=x[ix],y[iy]; h0=map_coordinates(H,[np.clip(hy/P.CELL,0,P.NY-1),np.clip(hx/P.CELL,0,P.NX-1)],order=1); roof=np.zeros_like(X)
    for k,(x0,y0,x1,y1) in ((k,P.B[k]['r']) for k in P.B): m=(hx>=x0-.01)&(hx<=x1+.01)&(hy>=y0-.01)&(hy<=y1+.01); roof=np.where(m,ROOF[k]+.25,roof)
    cv=contains_xy(P.CAVE.buffer(.6),X,Y)&~hole; incave=contains_xy(P.CAVE.buffer(.6),hx,hy)|cv
    isroof=(roof>0)&~hole[iy,ix]; ny=np.where(d>0,(Y-hy)/np.maximum(d,1e-6),0); nn=gaussian_filter(ny,3)
    hc=np.interp(nn,[-1,-.45,.25,1],[3.5,4.6,6.2,8.6])+2.4*P.fbm(X*.09,Y*.09,2)*np.interp(nn,[-1,1],[.6,1.6])
    base=np.where(isroof,roof,h0); top=gaussian_filter(np.where(isroof,roof,h0+hc),2.2)
    inland=np.clip(d-3,0,9); z=top+inland*.30*np.interp(nn,[-1,1],[.35,1.])+2.6*P.fbm(X*.12,Y*.12,5)*np.clip(d/4,0,1)+.5*P.fbm(X*.5,Y*.5,1)*np.clip(d/1.5,0,1)
    n_=np.clip(Y-90,0,99); w_=np.clip(3-X,0,99); e_=np.clip(X-121,0,99); s=np.clip((Y-2)/40,.0,1); rid=1-np.abs(P.fbm(X*.035,Y*.035,7)*2.6)
    z+=n_*.60*rid.clip(.3,1.2)+w_*(.05+.34*s)*rid.clip(.3,1)+e_*(.12+.36*s)*rid.clip(.3,1)+np.clip(np.hypot(n_,w_+e_)-6,0,99)*.10*P.fbm(X*.05,Y*.05,4)*3
    # 南面是断崖
    lip=5.0+1.0*P.fbm(X*.12,X*0+3.3,3); so=np.clip(lip-Y,0,99); keep=np.interp(X,[-44,-6,4,122,134,172],[.0,.25,1,1,.4,.1]); drop=h0+.25*np.clip(so/.6,0,1)*(1+2*P.fbm(X*.5,Y*.5,3))-np.clip(so-.9,0,99)*2.7*(1+.9*P.fbm(X*.16,Y*.10,6))-1.5; k=np.clip(so/1.2,0,1); k=k*k*(3-2*k)
    top=0; side=np.interp(X,[-44,3,5,121,123,172],[1,1,0,0,1,1]); zs=np.where(side>0,z*(1)-so*2.2*(1+.8*P.fbm(X*.12,Y*.1,2)),0); z=np.where((side==0)&(Y<6.5),h0,z)*(1-k)+(drop*(1-side)+zs*side)*k
    # 贴着空地的一圈放低一点：前面由扫描岩壁挡住
    t_=np.clip((d-np.where(isroof,0,1.7+.9*P.fbm(X*.3,Y*.3,6)))/1.5,0,1); t_=t_*t_*(3-2*t_); z=np.where(src,base,np.where((Y<5.6)&(side==0),z,base+(z-base)*t_))
    z=np.where(cv,np.maximum(z,map_coordinates(H,[np.clip(Y/P.CELL,0,P.NY-1),np.clip(X/P.CELL,0,P.NX-1)],order=1)+4.9+1.2*np.exp(-((X-26.5)**2+(Y-80.4)**2)/60)+.8*P.fbm(X*.3,Y*.3,4)),z)      # 冰洞上面要盖得住
    z=np.where((X>35.4)&(X<52.6)&(Y<4.4)&~src,np.minimum(z,.4-np.clip(4.4-Y,0,99)*2.4*(1+.5*P.fbm(X*.2,Y*.12,8))),z)      # 缆车站朝南的大门外面是悬空的
    z=np.where(hole&~isroof,h0-.35,z); z=np.where(fp,np.where(roof>0,roof-.6,z),z); P.MZ=(x,y,z); P.MK=(hole,fp,cv); return z
def tuck(v,cap=False):
    """藏起几处从墙角、雪面下露出来的边：坡道挡墙里的山体压低，冰洞口的积雪檐往墙里收"""
    if cap: v[(v[:,0]>50.9)&(v[:,0]<52.4)&(v[:,1]>75.6)&(v[:,1]<76.7)&(v[:,2]<4.4),1]-=.45; v[(v[:,0]>14.7)&(v[:,0]<16.6)&(v[:,1]>70.6)&(v[:,1]<72.3)&(v[:,2]>2.9)&(v[:,2]<4.1),2]-=3
    else: v[(v[:,0]>91.4)&(v[:,0]<101.2)&(v[:,1]>55.5)&(v[:,1]<66.9),2]-=3; v[(v[:,0]>37)&(v[:,0]<51)&(v[:,1]>4.1)&(v[:,1]<5.1)&(v[:,2]>2),2]=-.6
    return v
def hill():
    x,y,z=P.MZ; hole,fp,cv=P.MK; q=lambda f,m: f(f(m[:-1,:-1],m[1:,1:]),f(m[:-1,1:],m[1:,:-1])); A,O=np.logical_and,np.logical_or
    ok=~q(A,hole)&~q(A,fp)&~(q(O,hole)&(q(O,fp)|q(O,cv)))
    V,F_=grid(z,ok,MC,MX0,MY0); o=reduce(obj('hill',V,F_,ROCK,dens=.3),.36); w=np.empty(len(o.data.vertices)*3,np.float32); o.data.vertices.foreach_get('co',w); o.data.vertices.foreach_set('co',tuck(w.reshape(-1,3)).ravel()); boxed(o,3.); print('mountain',len(o.data.polygons))
def backfill():
    """岩壁是开口的壳：把背后的山垫到刚好低于它的顶面，侧面和背面就不会露空"""
    from mathutils.bvhtree import BVHTree; from scipy.ndimage import minimum_filter
    bpy.context.view_layer.update(); V=[];F_=[]
    for o in INST:
        if o.name.split('.')[0]=='rock': b=len(V); M=o.matrix_world; V+=[M@v.co for v in o.data.vertices]; F_+=[[i+b for i in p.vertices] for p in o.data.polygons]
    t=BVHTree.FromPolygons(V,F_); x,y,z=P.MZ; hole,fp,cv=P.MK; top=np.full(z.shape,-99.); d=Vector((0,0,-1))
    for j,i in zip(*np.nonzero(~hole&~fp)):
        if -8<x[i]<134 and -4<y[j]<104:
            r=t.ray_cast(Vector((x[i],y[j],60)),d)
            if r[0] is not None: top[j,i]=r[0].z
    raw=top.copy(); near=distance_transform_edt(~(hole|fp))*MC<2.6; T_=np.where(hole|fp,99,top); top=np.where(near,minimum_filter(T_,5),minimum_filter(T_,3)); top=np.where((top>90)|(raw<-50),-99,top); z=np.where(~hole&~fp,np.maximum(z,np.minimum(top,raw)-.45),z); P.MZ=(x,y,z)
def mz(px,py):
    x,y,z=P.MZ; return map_coordinates(z,[(np.asarray(py)-MY0)/MC,(np.asarray(px)-MX0)/MC],order=1)

# ---------- 扫描岩壁 ----------
WALLS={'rock_face_01':5200,'rock_face_02':4400,'namaqualand_cliff_01':5200,'namaqualand_cliff_02':9000,'mountainside':7500}; BOUL={'boulder_01':2600,'namaqualand_boulder_03':3000,'namaqualand_boulder_04':3000,'namaqualand_boulder_02':4200}
MOD={}; PEB=('boulder_01','namaqualand_boulder_03','namaqualand_boulder_04')
def rocks():
    for k,n in {**WALLS,**BOUL}.items():
        d=load(k); me,mw=max(d.values(),key=lambda t:len(t[0].polygons)); bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=2e-4); bm.to_mesh(me); bm.free()      # 贴图接缝处的点先焊上，简化时才不会裂开
        o=bpy.data.objects.new('t',me); S.collection.objects.link(o); md=o.modifiers.new('d','DECIMATE'); md.ratio=min(1,n/sum(len(p.vertices)-2 for p in me.polygons)); dg=bpy.context.evaluated_depsgraph_get(); m2=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); m2.transform(mw); bpy.data.objects.remove(o)
        m=m2.materials[0]; m.name='rk_'+k
        for nd in m.node_tree.nodes:
            if nd.type=='TEX_IMAGE' and 'diff' in (nd.image.filepath+nd.image.name).lower(): nd.image=tex(f'{OUT}/tex_rk_{k}.jpg')
        TINTS[m.name]=(1,1,1); V=np.empty(len(m2.vertices)*3,np.float32); m2.vertices.foreach_get('co',V); V=V.reshape(-1,3); lo,hi=V.min(0),V.max(0); c=(lo+hi)/2; T_=np.array([c[0],c[1],lo[2]]); m2.transform(Matrix.Translation(-Vector(T_.tolist()))); m2.polygons.foreach_set('use_smooth',np.ones(len(m2.polygons),bool)); MOD[k]=(m2,V-T_,hi-lo)
        if k in PEB:      # 碎石用很省的一档
            o=bpy.data.objects.new('t',m2); S.collection.objects.link(o); md=o.modifiers.new('d','DECIMATE'); md.ratio=170/len(m2.polygons); MOD['s_'+k]=(bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())),V-T_,hi-lo); bpy.data.objects.remove(o)
    for k in WALLS: print(k,MOD[k][2],[round(float(np.percentile(MOD[k][1][MOD[k][1][:,2]<q*MOD[k][2][2]][:,1],3)),2) for q in (.25,.5,1)])
def putrock(k,x,y,z,yaw,sc,tilt=0,mirror=False,name='rock'):
    me=MOD[k][0]; o=bpy.data.objects.new(name,me); S.collection.objects.link(o); M=Matrix.Translation((x,y,z))@Matrix.Rotation(yaw,4,'Z')@Matrix.Rotation(tilt,4,'X')@Matrix.Diagonal((-sc[0] if mirror else sc[0],sc[1],sc[2],1)); o.matrix_world=M; o['dens']=.5; INST.append(o); return o
def cliffs(H):
    at=lambda x,y: float(map_coordinates(H,[[np.clip(y/P.CELL,0,P.NY-1)],[np.clip(x/P.CELL,0,P.NX-1)]],order=1)[0]); hard=unary_union([P.FP,P._hard]).buffer(.35); n=0
    for poly_ in (P.NAT.geoms if P.NAT.geom_type=='MultiPolygon' else [P.NAT]):
        for ring in (poly_.exterior,*poly_.interiors):
            L=LineString(ring.coords); s=RS.uniform(0,2)
            while s<L.length:
                p=L.interpolate(s); a=L.interpolate((s-1.6)%L.length); b=L.interpolate((s+1.6)%L.length); tx_,ty=b.x-a.x,b.y-a.y; l=math.hypot(tx_,ty) or 1; nx,ny=ty/l,-tx_/l
                if P.NAT.contains(Point(p.x+nx*.4,p.y+ny*.4)): nx,ny=-nx,-ny      # 朝外
                if hard.contains(p) or P.CAVE.buffer(-.4).contains(p) or P.CUT.buffer(.5).contains(p) or (p.y<6.6 and ny<-.6): s+=1.2; continue
                gz=at(p.x,p.y); need=float(np.interp(ny,[-1,-.45,.25,1],[3.6,4.6,6.0,8.2]))+RS.uniform(-.4,.9); r=RS.rand()
                k=('namaqualand_cliff_02' if r<.3 else 'mountainside' if r<.72 else 'rock_face_01') if need>5.8 else ('rock_face_01' if r<.40 else 'rock_face_02' if r<.62 else 'namaqualand_cliff_01' if r<.80 else 'mountainside')
                me,V,dim=MOD[k]; hs=(need+.9)/dim[2]; ws=np.clip(hs*RS.uniform(.9,1.2),.55,1.25); sc=np.array([ws,min(ws,hs)*RS.uniform(.75,1.0),hs]); yaw=math.atan2(ny,nx)-math.pi/2+RS.uniform(-.16,.16); mir=RS.rand()<.5
                q=V*sc*np.array([-1 if mir else 1,1,1]); c,s_=math.cos(yaw),math.sin(yaw); lowv=q[q[:,2]<3.0]; W=np.c_[lowv[:,0]*c-lowv[:,1]*s_,lowv[:,0]*s_+lowv[:,1]*c]; push=0.
                for it in range(40):      # 往外推，直到低处不再明显伸进能走的范围
                    e=W+[p.x+nx*push,p.y+ny*push]; bad=contains_xy(P.WALK.buffer(-.28),e[:,0],e[:,1]).mean()
                    if bad<.004: break
                    push+=.15
                e=W+[p.x+nx*push,p.y+ny*push]; full=np.c_[q[:,0]*c-q[:,1]*s_,q[:,0]*s_+q[:,1]*c][::7]+[p.x+nx*push,p.y+ny*push]; over=contains_xy(P.FP.buffer(.25),full[:,0],full[:,1]).mean()
                if push<4.6 and over<.03: putrock(k,p.x+nx*push,p.y+ny*push,gz-.75,yaw,sc,RS.uniform(-.04,.05),mir); n+=1
                s+=max(1.6,dim[0]*ws*(.52 if need>5.8 else .62))
    print('cliff modules',n)
    # 岩脚的碎石，半埋在雪里
    B_=list(P.NAT.buffer(-.15).boundary.geoms) if P.NAT.buffer(-.15).boundary.geom_type!='LineString' else [P.NAT.buffer(-.15).boundary]; m=0
    for L in B_:
        s=0
        while s<L.length:
            s+=RS.exponential(3.0); p=L.interpolate(min(s,L.length)); 
            if hard.buffer(.6).contains(p) or P.CUT.buffer(1).contains(p): continue
            k='s_'+PEB[RS.randint(3)]; z=RS.uniform(.14,.36); dim=MOD[k][2]; f=z/max(dim)*2; putrock(k,p.x,p.y,at(p.x,p.y)-f*dim[2]*.35,RS.uniform(0,6.28),(f,f,f),RS.uniform(-.3,.3),name='pebble'); m+=1
    print('pebbles',m)

# ---------- 冰洞 ----------
def noise3(x,y,z,k):
    return (P.noise(x+z*.71,y+z*.43,k)+P.noise(y*1.03+9.1,z*1.1+x*.37,k+1)+P.noise(z*.97+4.7,x*1.05-y*.31,k+2))/3-.5
def cave(H):
    from skimage.measure import marching_cubes
    c=.2; b=P.CAVE.bounds; x=np.arange(b[0]-2,b[2]+2.01,c); y=np.arange(b[1]-2,b[3]+2.01,c); z=np.arange(-1.6,8.4,c); X,Y=np.meshgrid(x,y,indexing='ij'); ins=contains_xy(P.CAVE,X,Y); di=(distance_transform_edt(ins)-distance_transform_edt(~ins))*c
    fl=map_coordinates(H,[np.clip(Y/P.CELL,0,P.NY-1),np.clip(X/P.CELL,0,P.NX-1)],order=1); big=np.exp(-((X-26.5)**2+(Y-80.4)**2)/42); mid=np.exp(-((X-47.6)**2+(Y-79.4)**2)/20); Hc=3.1+2.1*big+1.0*mid; R=np.clip(2.7+1.6*big,0,9); f=np.empty((len(x),len(y),len(z)),np.float32); inn=contains_xy(P.NAT,X,Y); da=(distance_transform_edt(inn)-distance_transform_edt(~inn))*c; TOPZ=mz(X,Y)
    for k,zz in enumerate(z):
        r=zz-fl; u=np.maximum(0,R-(di+.40))/R; v=np.maximum(r-.9,0)/(Hc-.4); s=(1-np.sqrt(u*u+v*v))*np.minimum(R,Hc)
        s=np.minimum(s,di+.55); d3=.62*noise3(X*.55,Y*.55,zz*.7,1)+.34*noise3(X*1.3,Y*1.3,zz*1.6,4)-.25*np.abs(noise3(X*.8,Y*.8,zz*.35,6))*2; s=s+d3*np.clip(.35+r*.3,.2,1)
        shaft=1.15+.5*P.fbm(X*.6,Y*.6,3)-np.hypot((X-25.2)/1.5,Y-81.6)+max(0,zz-5)*.12; s=np.where(r>2.2,np.maximum(s,shaft),s)      # 顶上塌出来的天窗
        s=np.maximum(s,np.minimum(da+.25+.5*d3,2)); s=np.maximum(s,zz-TOPZ); f[:,:,k]=s
    V,F_,_,_=marching_cubes(f,0.); V=V*c+[x[0],y[0],z[0]]; F_=F_[:,::-1]; C=V[F_].mean(1)
    fz=map_coordinates(H,[np.clip(C[:,1]/P.CELL,0,P.NY-1),np.clip(C[:,0]/P.CELL,0,P.NX-1)],order=1); bad=contains_xy(P.FP.buffer(-.1),C[:,0],C[:,1])|(C[:,2]<fz-.5)|(C[:,2]>mz(C[:,0],C[:,1])-.12)|(C[:,2]<-1.4)|~contains_xy(P.CAVE.buffer(1.3),C[:,0],C[:,1])
    F_=F_[~bad]; u=np.unique(F_); re=np.full(len(V),-1); re[u]=np.arange(len(u)); o=obj('cave',V[u],re[F_],ICE,dens=.6); nrm=np.empty(len(o.data.polygons)*3,np.float32); o.data.polygons.foreach_get('normal',nrm); ce=np.empty_like(nrm); o.data.polygons.foreach_get('center',ce); nrm=nrm.reshape(-1,3); ce=ce.reshape(-1,3)
    up=nrm[ce[:,2]>4.0][:,2].mean()
    if up>0: o.data.flip_normals()
    reduce(o,.30); print('cave',len(o.data.polygons),'ceil nz',up); brow(o,H)
    # 洞顶垂下来的冰锥、洞底的冰笋
    return o
def brow(o,H):
    """冰洞口和天窗的边沿：压一圈积雪的檐，把冰和山坡相交的碎边盖住"""
    from skimage.measure import marching_cubes
    bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-3); E=[]
    for e in bm.edges:
        if len(e.link_faces)!=1: continue
        a,b=e.verts[0].co,e.verts[1].co; n=max(1,int((b-a).length/.12)); E+=[tuple(a.lerp(b,i/n)) for i in range(n)]
    bm.free(); E=np.array(E); at=lambda q: map_coordinates(H,[np.clip(q[:,1]/P.CELL,0,P.NY-1),np.clip(q[:,0]/P.CELL,0,P.NX-1)],order=1); r=E[:,2]-at(E); g=mz(E[:,0],E[:,1])-E[:,2]; ok=(r>.55)&(g<1.3)&~contains_xy(P.FP.buffer(.4),E[:,0],E[:,1]); E=E[ok]; r=r[ok]
    low=E[(r<1.9)&(contains_xy(P.NAT.buffer(1.2),E[:,0],E[:,1]))]; solid=unary_union([P.WALK,P.CAVE]).buffer(-.15); pick=[]      # 洞口两侧靠大石头挡住接缝
    for q in low[RS.permutation(len(low))]:
        if all(np.hypot(*(q[:2]-w[:2]))>1.7 for w in pick): pick.append(q)
    for q in pick:
        kk='namaqualand_boulder_03' if RS.rand()<.5 else 'boulder_01'; me,V0,dim=MOD[kk]; h_=RS.uniform(2.0,2.9); sc=h_/dim[2]; yaw=RS.uniform(0,6.28); c,s_=math.cos(yaw),math.sin(yaw); W=V0*sc; W=W[(W[:,2]>.4)&(W[:,2]<2.2)]; W=np.c_[W[:,0]*c-W[:,1]*s_,W[:,0]*s_+W[:,1]*c]; best=None
        for a in np.arange(0,6.28,.39):
            for ph in np.arange(0,2.4,.2):
                e=W+q[:2]+[ph*math.cos(a),ph*math.sin(a)]; bad=contains_xy(solid,e[:,0],e[:,1]).mean()
                if bad<.01 and (best is None or ph<best[0]): best=(ph,a); break
        if best: x_,y_=q[:2]+best[0]*np.array([math.cos(best[1]),math.sin(best[1])]); putrock(kk,x_,y_,float(at(np.array([[x_,y_,0.]]))[0])-.35,yaw,(sc,sc,sc),name='rock')
    print('mouth rocks',len(pick)); E=E[r>1.3]; r=r[r>1.3]; t=cKDTree(E); E=np.array([E[i].mean(0) for i in t.query_ball_point(E,.75)]); r=E[:,2]-at(E)
    R=.27+.13*P.fbm(E[:,0]*.45+E[:,2]*.3,E[:,1]*.45,3)*2; R=np.clip(R,.12,.42); E=E+[0,0,.06]; t=cKDTree(E); c=.1; lo,hi=E.min(0)-1.3,E.max(0)+1.6; ax=[np.arange(lo[i],hi[i],c) for i in range(3)]; sh=tuple(map(len,ax)); f=np.full(sh,1.,np.float32); st=E[::3]
    idx=np.unique(np.concatenate([np.clip(((st-lo)/c).astype(int)+np.array(d),0,np.array(sh)-1) for d in [(i-7,j-7,k-6) for i in range(15) for j in range(15) for k in range(18)] if d[0]**2+d[1]**2+(d[2]*(.55 if d[2]>0 else 1.3))**2<=52]),axis=0); q=lo+idx*c; _,j=t.query(q,k=10); dv=q[:,None]-E[j]; dv[...,2]*=np.where(dv[...,2]>0,.50,1.5); d=np.sqrt((dv**2).sum(2)); k=7.; w=-np.log(np.exp(-k*(d-R[j])).sum(1)/4.)/k
    w+=.16*noise3(q[:,0]*1.1,q[:,1]*1.1,q[:,2]*1.1,5)+.09*noise3(q[:,0]*3.1,q[:,1]*3.1,q[:,2]*3.1,2)+.04*noise3(q[:,0]*8,q[:,1]*8,q[:,2]*8,7); f[idx[:,0],idx[:,1],idx[:,2]]=w
    V,F_,_,_=marching_cubes(f,0.); V=V*c+lo; V=tuck(V,True); m=obj('cap_brow',V,F_[:,::-1],CAP,dens=.35); nz=np.empty(len(m.data.polygons)*3,np.float32); m.data.polygons.foreach_get('normal',nz); ce=np.empty_like(nz); m.data.polygons.foreach_get('center',ce); nz=nz.reshape(-1,3); ce=ce.reshape(-1,3); _,j=t.query(ce); 
    if ((ce-E[j])*nz).sum(1).mean()<0: m.data.flip_normals()
    reduce(m,.34); print('brow',len(E),len(m.data.polygons))
    for p,rr,h in zip(E,R,r):
        if h>2.0 and RS.rand()<.16: icicle(p[0]+RS.uniform(-.12,.12),p[1]+RS.uniform(-.12,.12),p[2]-rr*.75,RS.gamma(2.4,.16),RS.uniform(.02,.05))
def icicle(x,y,z,L,r,up=False,mat=None):
    seg=6; pr=[(r,0),(r*.72,L*.22),(r*.42,L*.55),(r*.18,L*.85),(0.002,L)]; s=1 if up else -1; ax,ay=RS.uniform(-.03,.03,2)*L; V=[(x+rr*math.cos(i*2*math.pi/seg)*(1+.2*math.sin(i*2.4+L*9))+ax*h/L,y+rr*math.sin(i*2*math.pi/seg)+ay*h/L,z+s*h) for rr,h in pr for i in range(seg)]
    F_=[(j*seg+i,j*seg+(i+1)%seg,(j+1)*seg+(i+1)%seg,(j+1)*seg+i) for j in range(len(pr)-1) for i in range(seg)]; F_=[f[::-1] for f in F_] if not up else F_; IC.append((V,F_))
def flush():
    if not IC: return
    V=[];F_=[]
    for v,f in IC: b=len(V); V+=v; F_+=[[i+b for i in q] for q in f]
    obj('icicles',V,F_,ICIC,dens=.2); print('icicles',len(IC),len(F_)); IC.clear()
def eave(x0,y0,x1,y1,z,n=2.2,big=.7):
    """屋檐下一排冰锥，疏密长短成簇"""
    L=math.hypot(x1-x0,y1-y0); k=int(L*n); ph=RS.uniform(0,9)
    for i in range(k):
        t=(i+RS.rand())/k; c=max(0,math.sin(t*L*.9+ph)*.6+math.sin(t*L*.37+ph*2)*.6+.1)
        if RS.rand()<c+.12: icicle(x0+(x1-x0)*t,y0+(y1-y0)*t,z,max(.06,RS.gamma(2.2,.10)*(.4+c))*big/.7,RS.uniform(.014,.034))

# ---------- 屋顶和台面上的积雪 ----------
def cushion(x0,y0,x1,y1,z,h,cell=.3,over=.12,name='cap_snow',seed=None,r=0,edge=.35):
    """一层有厚度的雪：边缘圆，表面起伏，稍微探出边沿。z 可以是函数"""
    w,l=x1-x0+2*over,y1-y0+2*over; nx,ny=max(4,round(w/cell)),max(4,round(l/cell)); u=np.linspace(0,1,nx+1); v=np.linspace(0,1,ny+1)
    f=lambda t,W: np.concatenate([[0,min(.08/W,.1),min(.2/W,.2)],t[2:-2],[1-min(.2/W,.2),1-min(.08/W,.1),1]]) if len(t)>6 else t
    u,v=f(u,w),f(v,l); U_,V_=np.meshgrid(u,v); X=x0-over+U_*w; Y=y0-over+V_*l; d=np.minimum(np.minimum(U_,1-U_)*w,np.minimum(V_,1-V_)*l); e=np.clip(d/edge,0,1); k=np.sqrt(1-(1-e)**2); s=RS.uniform(0,99) if seed is None else seed
    n=P.fbm(X*.35+s,Y*.35,2)*.5+P.fbm(X*1.1,Y*1.1+s,4)*.25; Z=(z(X,Y) if callable(z) else z)+h*k*(1+n)-.02; jx=P.fbm(X*.8+s,Y*.8,6)*.16*(e<.3); jy=P.fbm(X*.8,Y*.8+s,7)*.16*(e<.3); X=X+jx; Y=Y+jy; Z=np.where(d<=1e-6,Z-.05-h*.12,Z)
    ny_,nx_=X.shape; I=np.arange(nx_*ny_).reshape(ny_,nx_); V=np.c_[X.ravel(),Y.ravel(),Z.ravel()]
    if r: cx,cy=(x0+x1)/2,(y0+y1)/2; a=math.radians(r); q=V[:,:2]-[cx,cy]; V[:,0]=cx+q[:,0]*math.cos(a)-q[:,1]*math.sin(a); V[:,1]=cy+q[:,0]*math.sin(a)+q[:,1]*math.cos(a)
    return obj(name,V,np.c_[I[:-1,:-1].ravel(),I[:-1,1:].ravel(),I[1:,1:].ravel(),I[1:,:-1].ravel()],CAP,dens=.35)
ROCK=pmat('rock_hill','rock_face_03','rk_far',nrm=1.3)
for f in ROCK.node_tree.nodes: pass
