"""远景贴图：把真实部件搭成的立面、屋顶、岩石、树正对着拍成 512 见方的无缝小图。
python3 vistatex.py <层名,层名|all> [采样]  → out/vt/<层名>_{c,n,m}.png（颜色含环境遮蔽、法线、遮罩）
python3 vistatex.py pack                    → public/next/vista/{c,n}.{hi,lo}.webp
遮罩：0 原色，0.5 跟着顶点颜色染色，1 玻璃；树（TREES）的遮罩是透明度。层的顺序就是 LAYERS 的顺序，着色器和 vistakit.py 都按它取。"""
import bpy,bmesh,sys,math,random,os
import numpy as np
from mathutils import Matrix,Vector
PH='/home/user/art/src/ph'; OUT='/home/user/art/out/vt'; REPO='/home/user/nexus-deathmatch'
# 层名: (宽, 高) 米
LAYERS=dict(brick=(12,9),stuccoA=(12,9),stuccoB=(12,9),stuccoC=(9,9),office=(12,10.5),tower=(9,10.8),flats=(12,9),panel=(12,8.4),shed=(6,6),box=(8.5,2.59),flatroof=(8,8),clay=(4,4),concrete=(4,4),steel=(3,3),quay=(8,8),riprap=(8,8),scrub=(24,24),cliff=(14,14),stone=(4,4),broad=(7,7),cypress=(3,9),umbrella=(13,7.5),fir=(7,14),canopy=(24,24),hull=(8,8),deckhouse=(9,8.4),shop=(12,4),slate=(4,4),bush=(5,3),field=(30,30))
TREES={'broad','cypress','umbrella','fir','bush'}
RES=512
if __name__=='__main__' and sys.argv[1]=='pack':
    from PIL import Image
    n=len(LAYERS); C=6; R=math.ceil(n/C); D=f'{REPO}/public/next/vista'; os.makedirs(D,exist_ok=True); c=Image.new('RGB',(C*RES,R*RES)); q=Image.new('RGB',(C*RES,R*RES))
    for i,k in enumerate(LAYERS):
        at=(i%C*RES,i//C*RES); c.paste(Image.open(f'{OUT}/{k}_c.png').convert('RGB'),at); a=np.asarray(Image.open(f'{OUT}/{k}_n.png').convert('RGB')).copy(); a[...,2]=np.asarray(Image.open(f'{OUT}/{k}_m.png').convert('L')); q.paste(Image.fromarray(a),at)
    for t,s in (('hi',1),('lo',.5)):
        for im,f,ql in ((c,'c',84),(q,'n',86)): im.resize((int(C*RES*s),int(R*RES*s)),Image.LANCZOS).save(f'{D}/{f}.{t}.webp',quality=ql,method=5); print(f,t,os.path.getsize(f'{D}/{f}.{t}.webp')//1024,'KB')
    sys.exit()
SPP=int(sys.argv[2]) if len(sys.argv)>2 else 24
F='modular_factory_facade'; A='modular_urban_apartments_facade'
def reset():
    global S,LIB,MATS
    bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; LIB={}; MATS={}
def img(p,nc=False):
    i=bpy.data.images.load(p,check_existing=True)
    if nc: i.colorspace_settings.name='Non-Color'
    return i
def material(name,col=(.5,.5,.5),tex=None,uvs=1.0,tint=0.0,glass=False,sat=1.0,nrm=1.0,var=.0,streak=0.0,norm=None):
    """col 乘在贴图上；tint 是遮罩里“跟着染色”的比例；norm 给出目标平均亮度，贴图先归一再乘 col"""
    if name in MATS: return MATS[name]
    if glass: col=(.014,.018,.022)
    m=bpy.data.materials.new(name); m.use_nodes=True; N=m.node_tree.nodes; K=m.node_tree.links; N.clear(); tc=N.new('ShaderNodeTexCoord'); mp=N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1/uvs,1/uvs,1); K.new(tc.outputs['UV'],mp.inputs[0])
    def mul(a,c,t='MULTIPLY',f=1.0):
        x=N.new('ShaderNodeMix'); x.data_type='RGBA'; x.blend_type=t; x.inputs[0].default_value=f; K.new(a,x.inputs[6])
        if isinstance(c,tuple): x.inputs[7].default_value=(*c,1)
        else: K.new(c,x.inputs[7])
        return x.outputs[2]
    nor=None
    if tex:
        i=N.new('ShaderNodeTexImage'); i.image=img(f'{PH}/t/{tex}/Diffuse.jpg'); K.new(mp.outputs[0],i.inputs[0]); s=i.outputs[0]
        if sat!=1: h=N.new('ShaderNodeHueSaturation'); h.inputs['Saturation'].default_value=sat; K.new(s,h.inputs['Color']); s=h.outputs[0]
        if norm:
            a=np.empty(len(i.image.pixels),np.float32); i.image.pixels.foreach_get(a); a=a.reshape(-1,4)[:,:3].mean(0); L=float(a@np.array((.2126,.7152,.0722))); k=norm/L; col=tuple(c*k for c in col)
        s=mul(s,col); t=N.new('ShaderNodeTexImage'); t.image=img(f'{PH}/t/{tex}/nor_gl.jpg',True); K.new(mp.outputs[0],t.inputs[0]); q=N.new('ShaderNodeNormalMap'); q.inputs[0].default_value=nrm; K.new(t.outputs[0],q.inputs[1]); nor=q.outputs[0]
    else: c=N.new('ShaderNodeRGB'); c.outputs[0].default_value=(*col,1); s=c.outputs[0]
    if var:      # 每个物体深浅略有不同
        o=N.new('ShaderNodeObjectInfo'); r=N.new('ShaderNodeMapRange'); r.inputs[3].default_value=1-var; r.inputs[4].default_value=1+var; K.new(o.outputs['Random'],r.inputs[0]); s=mul(s,r.outputs[0])
    finish(m,s,nor,1.0 if glass else tint*.5); MATS[name]=m; return m
def finish(m,s,nor,mask,alpha=None):
    N=m.node_tree.nodes; K=m.node_tree.links; ao=N.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value=.9; ao.samples=8; pw=N.new('ShaderNodeMath'); pw.operation='POWER'; pw.inputs[1].default_value=1.15; K.new(ao.outputs['AO'],pw.inputs[0])
    if nor: K.new(nor,ao.inputs['Normal'])
    x=N.new('ShaderNodeMix'); x.data_type='RGBA'; x.blend_type='MULTIPLY'; x.inputs[0].default_value=1; K.new(s,x.inputs[6]); K.new(pw.outputs[0],x.inputs[7])
    if not nor: nor=N.new('ShaderNodeNewGeometry').outputs['Normal']
    v=N.new('ShaderNodeVectorMath'); v.operation='MULTIPLY_ADD'; v.inputs[1].default_value=(.5,.5,.5); v.inputs[2].default_value=(.5,.5,.5); K.new(nor,v.inputs[0]); k=N.new('ShaderNodeRGB'); k.outputs[0].default_value=(mask,)*3+(1,)
    e=N.new('ShaderNodeEmission'); o=N.new('ShaderNodeOutputMaterial'); end=e.outputs[0]
    if alpha is not None: t=N.new('ShaderNodeBsdfTransparent'); y=N.new('ShaderNodeMixShader'); K.new(alpha,y.inputs[0]); K.new(t.outputs[0],y.inputs[1]); K.new(e.outputs[0],y.inputs[2]); end=y.outputs[0]
    K.new(end,o.inputs[0]); m['ch']=1; CH[m.name]=(x.outputs[2],v.outputs[0],k.outputs[0],e.inputs[0])
CH={}
def adopt(m,glass=False,tint=0.0,mulc=None,desat=None,norm=None):
    """套件自带的材质改成可分通道输出的版本"""
    if m.name in CH: return
    N=m.node_tree.nodes; K=m.node_tree.links; b=[n for n in N if n.type=='BSDF_PRINCIPLED'][0]; l=b.inputs['Base Color'].links; al=b.inputs['Alpha'].links; a=al[0].from_socket if al else None
    if glass or not l: c=N.new('ShaderNodeRGB'); c.outputs[0].default_value=(.012,.016,.02,1) if glass else b.inputs['Base Color'].default_value; s=c.outputs[0]
    else: s=l[0].from_socket
    if desat is not None: h=N.new('ShaderNodeHueSaturation'); h.inputs['Saturation'].default_value=desat; K.new(s,h.inputs['Color']); s=h.outputs[0]
    if mulc: x=N.new('ShaderNodeMix'); x.data_type='RGBA'; x.blend_type='MULTIPLY'; x.inputs[0].default_value=1; K.new(s,x.inputs[6]); x.inputs[7].default_value=(*mulc,1); s=x.outputs[2]
    q=b.inputs['Normal'].links; nor=q[0].from_socket if q and not glass else None
    for n in [n for n in N if n.type=='OUTPUT_MATERIAL']: N.remove(n)
    finish(m,s,nor,1.0 if glass else tint*.5,a)
def load(kit):
    if kit in LIB: return LIB[kit]
    old=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{PH}/m/{kit}/{kit}.gltf'); bpy.context.view_layer.update(); new=[o for o in bpy.data.objects if o not in old]
    LIB[kit]={o.name.split('.')[0].replace(kit+'_',''):(o.data,o.matrix_world.copy()) for o in new if o.type=='MESH'}
    for o in new:
        for c in list(o.users_collection): c.objects.unlink(o)
    return LIB[kit]
def put(kit,part,M): o=bpy.data.objects.new(part,load(kit)[part][0]); S.collection.objects.link(o); o.matrix_world=M; return o
T=lambda x,y,z,r=0: Matrix.Translation((x,y,z))@Matrix.Rotation(math.radians(r),4,'Z')
def cube(x,y,z,hx,hy,hz,mat,bev=0,rx=0):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=2)
    for v in bm.verts: v.co=Vector((v.co.x*hx,v.co.y*hy,v.co.z*hz))
    if bev: bmesh.ops.bevel(bm,geom=bm.edges,offset=bev,segments=2,affect='EDGES')
    bm.normal_update(); l=bm.loops.layers.uv.verify()
    for f in bm.faces:
        a=max(range(3),key=lambda k:abs(f.normal[k]))
        for p in f.loops: c=p.vert.co; q=(c.x+x,c.y+y,c.z+z); p[l].uv=(q[1],q[2]) if a==0 else (q[0],q[2]) if a==1 else (q[0],q[1])
    me=bpy.data.meshes.new('c'); bm.to_mesh(me); bm.free(); me.materials.append(mat); o=bpy.data.objects.new('c',me); S.collection.objects.link(o); o.location=(x,y,z); o.rotation_euler.x=rx; return o
def ring(x,z,w,h,t,y0,y1,mat):      # 窗框：四根条
    for (a,b,c,d) in ((x,z+h/2-t/2,w/2,t/2),(x,z-h/2+t/2,w/2,t/2),(x-w/2+t/2,z,t/2,h/2),(x+w/2-t/2,z,t/2,h/2)): cube(a,(y0+y1)/2,b,c,abs(y1-y0)/2,d,mat)
def hole(W,H,holes,mat,y=0,depth=.35):
    """带洞的墙：按洞的边界切格子，洞的位置不放面，再给洞口加侧壁"""
    xs=sorted({0,W,*[v for a,b,c,d in holes for v in (a-c/2,a+c/2)]}); zs=sorted({0,H,*[v for a,b,c,d in holes for v in (b-d/2,b+d/2)]})
    inside=lambda x,z: any(abs(x-a)<c/2 and abs(z-b)<d/2 for a,b,c,d in holes)
    for x0,x1 in zip(xs,xs[1:]):
        for z0,z1 in zip(zs,zs[1:]):
            if not inside((x0+x1)/2,(z0+z1)/2): cube((x0+x1)/2,y+depth/2,(z0+z1)/2,(x1-x0)/2,depth/2,(z1-z0)/2,mat)
def factory(W,rows):
    for k,g in (('brick',0),('brick_doors',0),('garage',0),('trim_01',0),('windows',0),('windows_glass',1)):
        load(F); m=bpy.data.materials.get(f'{F}_{k}'); m and adopt(m,glass=bool(g),tint=.8 if k=='brick' else 0)
    P={'WL':('wall_window_centered_large_02','window_centered_large_02'),'WM':('wall_window_centered_medium_02','window_centered_medium_02'),'W2':('wall_window_centered_double_01','window_centered_double_01'),'S':('wall_standard_standard_01',)}
    for f,row in enumerate(rows):
        for i in range(-1,len(row)+1):
            for p in P[row[i%len(row)]]: put(F,p,T(3*i+3,0,3*f))
            put(F,'wall_pier_standard_01',T(3*i,0,3*f)); put(F,'cornice01_standard_standard_01',T(3*i+3,0,3*f+2.92))
def shutter(x,z,w,h,mat):
    for s in (-1,1): cube(x+s*(w/2+.24),-.06,z,.235,.02,h/2,mat); [cube(x+s*(w/2+.24),-.085,z-h/2+.09+j*.09,.19,.012,.028,mat,rx=.5) for j in range(int((h-.12)/.09))]
def stucco(W,H,wins,balc=(),shut=1,extra=None):
    """灰泥楼：洞口、窗框、玻璃、百叶、窗台；wins=[(x,z,宽,高,有百叶)]"""
    pl=material('pl',(1,1,1),'painted_plaster_wall',4,tint=1,sat=.35,norm=.62); tr=material('tr',(1,1,1),'white_stucco',2,sat=.4,norm=.55); gl=material('gl',glass=True); fr=material('fr',(.42,.40,.36),var=.2); sh=material('sh',(.10,.17,.14),'green_metal_rust',2,sat=.6,norm=.12,var=.25); ir=material('ir',(.035,.037,.04)); dk=material('dk',(.03,.028,.026))
    hole(W,H,[(x,z,w,h) for x,z,w,h,*_ in wins],pl,0,.3)
    for x,z,w,h,s in wins:
        cube(x,.24,z,w/2,.01,h/2,gl); ring(x,z,w,h,.07,.14,.22,fr); cube(x,.19,z,.03,.03,h/2,fr); [cube(x,.2,z+h*q,w/2,.02,.02,fr) for q in (-.17,.17)]; ring(x,z,w+.24,h+.24,.12,-.03,.02,tr); cube(x,-.06,z-h/2-.09,w/2+.2,.09,.05,tr)
        if s==1: shutter(x,z,w,h,sh)
        if s==2: cube(x,.1,z+h*.2,w/2,.02,h*.3,sh)      # 半落的卷帘
    for x,z,w in balc:
        cube(x,-.45,z-.08,w/2,.45,.07,tr); [cube(x-w/2+.03+i*.11,-.87,z+.45,.009,.009,.47,ir) for i in range(int(w/.11)+1)]; cube(x,-.87,z+.93,w/2,.02,.02,ir); [cube(x+s*w/2,-.45,z+.93,.02,.43,.02,ir) for s in (-1,1)]
def glassgrid(W,H,nx,nz,fr,y=.1,t=.05,d=.08):
    gl=material('gl',glass=True); cube(W/2,y+.05,H/2,W/2,.01,H/2,gl)
    for i in range(nx+1): cube(W*i/nx,y,H/2,t/2,d,H/2,fr)
    for j in range(nz+1): cube(W/2,y,H*j/nz,W/2,d*.8,t/2,fr)
def mapped(t,W,uv,**k):      # 直接用一张贴图铺满
    m=material('flat',tex=t,uvs=uv,**k); cube(W/2,.5,W/2,W/2,.5,W/2,m)
def tree(kit,W,H,pick=None,scale=None,parts=None):
    d=load(kit); it=[(n,v) for n,v in d.items() if (parts is None or n in parts)]; 
    for m in bpy.data.materials:
        if m.use_nodes and m.name not in CH and any(n.type=='BSDF_PRINCIPLED' for n in m.node_tree.nodes): adopt(m)
    C=np.array([mw@Vector(v.co) for n,(me,mw) in it for v in me.vertices[::50] if True]) if False else np.concatenate([np.array([mw@me.vertices[i].co for i in range(0,len(me.vertices),max(1,len(me.vertices)//3000))]) for n,(me,mw) in it])
    lo,hi=C.min(0),C.max(0); s=scale or min(W*.97/(hi[0]-lo[0]),H*.98/(hi[2]-lo[2])); M=Matrix.Translation((W/2,0,0))@Matrix.Scale(s,4)@Matrix.Translation((-(lo[0]+hi[0])/2,-(lo[1]+hi[1])/2,-lo[2]))
    for n,(me,mw) in it: o=bpy.data.objects.new(n,me); S.collection.objects.link(o); o.matrix_world=M@mw
    print(kit,'size',(hi-lo).round(2),'scale',round(s,3),flush=True)
def build(k):
    W,H=LAYERS[k]; rs=random.Random(k)
    if k=='brick': factory(W,[['WL']*4,['WM']*4,['W2']*4])
    if k=='stuccoA': stucco(W,H,[(x,z,1.0,1.75,1) for z in (1.55,4.55,7.55) for x in (1.5,4.5,7.5,10.5) if (x,z)!=(4.5,7.55)]+[(4.5,7.55,1.0,1.75,2)],[(7.5,3.62,2.0),(1.5,6.62,2.0)]); [cube(6,-.05,z,6,.07,.08,MATS['tr']) for z in (.05,3.03,6.03)]
    if k=='stuccoB': stucco(W,H,[(x,z,1.15,2.15,s) for z,s in ((1.35,1),(4.35,2),(7.35,1)) for x in (2,6,10)],[(6,.22,9.6),(6,3.22,9.6),(2,6.22,2.4),(10,6.22,2.4)]); ac=material('ac',(.55,.55,.52)); cube(4.1,-.2,8.2,.4,.16,.28,ac); cube(4.1,-.37,8.2,.2,.01,.2,MATS['dk'])
    if k=='stuccoC': stucco(W,H,[(2.2,1.6,.8,1.2,0),(6.6,4.7,.8,1.3,1),(2.2,7.6,.7,1.1,1)]); cube(4.6,-.06,4.5,.05,.05,4.5,material('pipe',(.30,.26,.22)))
    if k=='office':
        c=material('cc',(1,1,1),'concrete_wall_008',4,tint=.8,sat=.6,norm=.42); al=material('al',(.10,.11,.12)); gl=material('gl',glass=True); bl=material('bl',(.42,.41,.38),var=.15)
        for f in range(3):
            z=3.5*f; cube(6,.0,z+.55,6,.2,.55,c); cube(6,.0,z+3.3,6,.2,.2,c); cube(6,.22,z+2.1,6,.01,1.0,gl); cube(6,-.23,z+1.12,6,.06,.04,c)
            for i in range(9): cube(1.5*i,.14,z+2.1,.035,.07,1.0,al)
            cube(6,.16,z+2.65,6,.05,.03,al)
            for i in range(8):
                if rs.random()<.45: h=rs.uniform(.2,.85); cube(1.5*i+.75,.195,z+3.1-h,.7,.005,h,bl)
        for i in range(3): cube(6*i,-.12,5.25,.28,.25,5.25,c)
    if k=='tower':
        al=material('al',(.33,.35,.36)); sp=material('sp',(.055,.075,.085)); glassgrid(W,H,6,1,al,.08,.07,.12)
        for f in range(4):
            z=3.6*f; cube(4.5,.08,z,4.5,.03,.42,sp); [cube(4.5,.03,z+q,4.5,.09,.03,al) for q in (-.42,.42)]; cube(4.5,.09,z+2.75,4.5,.05,.018,al)
        bl=material('bl',(.30,.30,.28),var=.2)
        for f in range(3):
            for i in range(6):
                if rs.random()<.4: h=rs.uniform(.2,.9); cube(1.5*i+.75,.135,3.6*f+3.15-h,.7,.004,h,bl)
    if k=='flats':
        c=material('cc',(1,1,1),'painted_plaster_wall',4,tint=1,sat=.3,norm=.58); w2=material('w2',(1,1,1),'concrete_wall_003',4,sat=.5,norm=.40); gl=material('gl',glass=True); fr=material('fr',(.55,.55,.52)); rl=material('rl',(.20,.24,.27),var=.3); ac=material('ac',(.55,.55,.52)); dk=material('dk',(.03,.03,.03)); CL=[material(f'cl{i}',q) for i,q in enumerate(((.5,.48,.45),(.35,.08,.06),(.08,.16,.32),(.45,.36,.12)))]
        for f in range(3):
            z=3*f; cube(6,0,z,6,1.2,.11,w2)
            for i in range(2):
                x=6*i; cube(x+1.3,.0,z+1.5,1.3,.18,1.5,c); [ (cube(x+1.3,-.17,z+1.65,.62,.02,.68,gl),ring(x+1.3,z+1.65,1.32,1.44,.07,-.24,-.16,fr),cube(x+1.3,-.21,z+1.65,.03,.03,.7,fr)) ]
                cube(x+4.3,1.2,z+1.5,1.7,.1,1.5,c); cube(x+4.0,1.09,z+1.25,1.0,.01,1.1,gl); ring(x+4.0,z+1.25,2.05,2.25,.07,1.0,1.08,fr); cube(x+4.0,1.04,z+1.25,.035,.03,1.1,fr); cube(x+5.95,.0,z+1.5,.09,1.2,1.5,c); cube(x+2.62,.0,z+1.5,.06,1.2,1.5,c)
                if rs.random()<.6: cube(x+4.3,-1.16,z+.55,1.62,.03,.42,rl)
                else: [cube(x+2.75+j*.13,-1.17,z+.55,.012,.012,.5,fr) for j in range(25)]
                cube(x+4.3,-1.17,z+1.07,1.66,.03,.025,fr)
                if rs.random()<.6: cube(x+5.4,.7,z+2.3,.38,.15,.26,ac); cube(x+5.4,.54,z+2.3,.18,.01,.18,dk)
                if rs.random()<.7: [cube(x+3.1+j*.42,-.9,z+1.75+rs.uniform(-.05,.05),.17,.01,.3,rs.choice(CL)) for j in range(rs.randint(3,6))]
    if k=='panel':
        c=material('cc',(1,1,1),'precast_concrete_wall',4,tint=.9,sat=.5,norm=.45); gl=material('gl',glass=True); fr=material('fr',(.6,.6,.58)); dk=material('dk',(.05,.05,.05)); bl=material('bl',(.45,.43,.4),var=.2)
        hole(W,H,[(3*i+1.5,2.8*f+1.5,1.7,1.45) for i in range(4) for f in range(3)],c,0,.3)
        for i in range(4):
            for f in range(3):
                x,z=3*i+1.5,2.8*f+1.5; cube(x,.24,z,.85,.01,.73,gl); ring(x,z,1.7,1.45,.07,.15,.22,fr); cube(x+.25,.19,z,.03,.03,.72,fr)
                if rs.random()<.5: h=rs.uniform(.1,.5); cube(x,.22,z+.7-h,.8,.004,h,bl)
        for i in range(5): cube(3*i,-.003,4.2,.02,.01,4.2,dk)
        for f in range(4): cube(6,-.003,2.8*f,6,.01,.02,dk)
    if k=='shed': mapped('box_profile_metal_sheet',W,3,tint=1,sat=.2,norm=.55)
    if k=='box':
        c=material('cc',(1,1,1),'rusty_painted_metal',2.6,tint=1,sat=.12,norm=.62); st=material('st',(.12,.12,.12)); dk=material('dk',(.02,.02,.02))
        cube(3.03,.12,1.3,3.03,.02,1.3,c)
        for i in range(22): cube(.14+i*.2755,.06,1.3,.07,.045,1.16,c,.02)
        for z in (.07,2.52): cube(3.03,.0,z,3.03,.08,.07,c)
        for x in (.07,5.99,6.13,8.43): cube(x,-.01,1.3,.07,.09,1.3,c); [cube(x,-.03,z,.09,.1,.07,st) for z in (.07,2.52)]
        cube(7.28,.05,1.3,1.18,.02,1.3,c); [cube(7.28,.0,z,1.1,.05,.06,c) for z in (.07,2.52)]; cube(7.28,.02,1.3,.012,.06,1.22,dk)
        for x in (6.5,7.0,7.56,8.06): cube(x,-.05,1.3,.02,.02,1.2,st); [cube(x,-.04,z,.05,.03,.03,st) for z in (.4,1.2,2.2)]; cube(x+.12,-.07,1.05,.13,.01,.02,st)
        cube(8.0,-.0,2.1,.2,.022,.14,material('lb',(.6,.6,.58)))
    if k=='flatroof': mapped('bitumen',W,4,tint=.5,sat=.4,norm=.16)
    if k=='clay': mapped('clay_roof_tiles_02',W,4,tint=.6,sat=.85,norm=.19)
    if k=='slate': mapped('grey_roof_tiles_02',W,4,tint=.6,sat=.8,norm=.13)
    if k=='concrete': mapped('concrete_wall_008',W,4,tint=1,sat=.4,norm=.50)
    if k=='steel': mapped('metal_plate_02',W,3,tint=1,sat=.1,norm=.55,nrm=.6)
    if k=='quay': mapped('concrete_floor_worn_001',W,4,tint=.5,sat=.7,norm=.30)
    if k=='riprap': mapped('aerial_rocks_02',W,8,tint=.6,sat=.7,norm=.24,nrm=1.4)
    if k=='scrub': mapped('aerial_grass_rock',W,24,tint=.4,sat=.8,norm=.15,nrm=1.4)
    if k=='field': mapped('rocky_terrain_02',W,30,tint=.5,sat=.8,norm=.20,nrm=1.2)
    if k=='cliff': mapped('rock_face_03',W,14,tint=.6,sat=.7,norm=.28,nrm=1.5)
    if k=='stone': mapped('medieval_blocks_02',W,4,tint=.6,sat=.8,norm=.34)
    if k=='hull':
        c=material('cc',(1,1,1),'painted_plaster_wall',5,tint=1,sat=.1,norm=.55,nrm=.25); g=material('g',(.42,.42,.42),tint=1); ru=material('ru',(.20,.09,.045))
        cube(4,.1,4,4,.1,4,c); [cube(4,-.004,z,4,.006,.012,g) for z in (0,2,4,6,8)]
        for j in range(4): [cube(x+(j%2)*2,-.004,2*j+1,.010,.006,1,g) for x in (-2,2,6,10)]
    if k=='deckhouse':
        c=material('cc',(1,1,1),'white_stucco',4,tint=1,sat=.1,norm=.70,nrm=.4); gl=material('gl',glass=True); fr=material('fr',(.35,.36,.36)); rl=material('rl',(.6,.6,.58)); hole(W,H,[(1.5*i+.75,2.8*f+1.65,.75,.85) for i in range(6) for f in range(3)],c,0,.2)
        for i in range(6):
            for f in range(3): cube(1.5*i+.75,.15,2.8*f+1.65,.38,.01,.43,gl); ring(1.5*i+.75,2.8*f+1.65,.85,.95,.05,-.02,.05,fr)
        for f in range(3): cube(4.5,-.5,2.8*f,4.5,.5,.05,c); [cube(4.5,-.98,2.8*f+q,4.5,.015,.015,rl) for q in (.4,.75,1.1)]; [cube(1.5*i,-.98,2.8*f+.55,.018,.018,.55,rl) for i in range(7)]
    if k=='shop':
        stucco(W,H,[(2,1.45,2.2,2.6,0),(6,1.35,1.2,2.5,0),(10,1.45,2.2,2.6,0)]); aw=[material('aw1',(.30,.06,.045)),material('aw2',(.62,.58,.5))]; [cube(2+(j-6.5)*.19,-.55,3.0,.094,.55,.02,aw[j%2],rx=.35) for j in range(14)]; [cube(10+(j-6.5)*.19,-.55,3.0,.094,.55,.02,material('aw3',(.07,.16,.12)) if j%2 else aw[1],rx=.35) for j in range(14)]; cube(6,-.05,3.9,6,.1,.09,MATS['tr'])
    if k=='broad': tree('tree_small_02',W,H)
    if k=='umbrella': tree('island_tree_01',W,H)
    if k=='bush': tree('island_tree_03',W,H)
    if k=='fir': tree('fir_tree_01',W,H,parts=pickone('fir_tree_01'))
    if k=='cypress':      # 用矮树的叶子堆成细高的柏树
        d=load('tree_small_02'); 
        for m in list(bpy.data.materials):
            if m.use_nodes and any(n.type=='BSDF_PRINCIPLED' for n in m.node_tree.nodes): adopt(m,mulc=(.55,.75,.62))
        n,(me,mw)=max(d.items(),key=lambda t:len(t[1][0].vertices)); P=np.array([mw@me.vertices[i].co for i in range(0,len(me.vertices),max(1,len(me.vertices)//3000))]); lo,hi=P.min(0),P.max(0); c=(lo+hi)/2; R=(hi-lo).max()
        for i in range(34):
            z=.35+8.2*(i/33); r=1.15*math.sin(min(1,(z+.4)/2.4)*math.pi/2)*(1-(z/9.2)**2.4)**.6; s=(1.1+r*1.1)/R; o=bpy.data.objects.new('l',me); S.collection.objects.link(o)
            o.matrix_world=Matrix.Translation((1.5+rs.uniform(-.3,.3)*r,rs.uniform(-.3,.3)*r,z))@Matrix.Rotation(rs.uniform(0,6.3),4,'Z')@Matrix.Diagonal((s*.8,s*.8,s*1.35,1))@Matrix.Translation(-Vector(c))@mw
    if k=='canopy':      # 树林从高处看：各种树冠紧挨着，边缘绕回去才能无缝
        d=load('tree_small_02'); [adopt(m,mulc=(.72,.80,.62)) for m in list(bpy.data.materials) if m.use_nodes and any(n.type=='BSDF_PRINCIPLED' for n in m.node_tree.nodes)]
        P=np.concatenate([np.array([mw@me.vertices[i].co for i in range(0,len(me.vertices),max(1,len(me.vertices)//3000))]) for me,mw in d.values()]); lo,hi=P.min(0),P.max(0); c=(lo+hi)/2; pts=[]
        while len(pts)<46:
            p=(rs.uniform(0,24),rs.uniform(0,24))
            if all(min(abs(p[0]-q[0]),24-abs(p[0]-q[0]))**2+min(abs(p[1]-q[1]),24-abs(p[1]-q[1]))**2>5.5 for q in pts) or rs.random()<.02: pts.append(p)
        for x,z in pts:
            s=rs.uniform(1.0,1.65); a=rs.uniform(0,6.3)
            for dx in (-24,0,24):
                for dz in (-24,0,24):
                    if -4<x+dx<28 and -4<z+dz<28:
                        for me,mw in d.values(): o=bpy.data.objects.new('t',me); S.collection.objects.link(o); o.matrix_world=Matrix.Translation((x+dx,0,z+dz))@Matrix.Rotation(math.pi/2,4,'X')@Matrix.Rotation(a,4,'Z')@Matrix.Scale(s,4)@Matrix.Translation(-Vector(c))@mw
        cube(12,4,12,16,.1,16,material('gd',(.035,.04,.02)))
def pickone(kit):
    d=load(kit); print([ (n,len(me.vertices)) for n,(me,mw) in d.items()]); k=sorted(d)[0]; b=k.rsplit('_LOD',1)[0]; return [k]
def shoot(k):
    W,H=LAYERS[k]; cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); S.collection.objects.link(cam); S.camera=cam; cam.data.type='ORTHO'; cam.location=(W/2,-40,H/2); cam.rotation_euler=(math.pi/2,0,0); cam.data.clip_end=100
    R=S.render; q=1024/max(W,H); R.resolution_x=round(W*q); R.resolution_y=round(H*q); cam.data.ortho_scale=max(W,H); R.engine='CYCLES'; c=S.cycles; c.samples=SPP; c.use_denoising=False; c.max_bounces=0; c.transparent_max_bounces=24; c.use_adaptive_sampling=False; c.pixel_filter_type='BLACKMAN_HARRIS'
    R.film_transparent=True; w=bpy.data.worlds.new('w'); S.world=w; S.view_settings.view_transform='Raw'; R.image_settings.file_format='PNG'; R.image_settings.color_depth='16'; R.image_settings.color_mode='RGBA'
    from PIL import Image
    out={}
    for i,ch in enumerate('cnm'):
        for m in bpy.data.materials:
            if m.name in CH and m.users: s=CH[m.name]; m.node_tree.links.new(s[i],s[3])
        c.samples=SPP if i==0 else max(8,SPP//2); R.filepath=f'{OUT}/_{k}_{ch}.png'; bpy.ops.render.render(write_still=True)
        im=bpy.data.images.load(R.filepath); im.colorspace_settings.name='Non-Color'; w_,h_=im.size; a=np.empty(w_*h_*4,np.float32); im.pixels.foreach_get(a); a=a.reshape(h_,w_,4)[::-1]; out[ch]=a; os.remove(R.filepath)
    fit=lambda a: np.dstack([np.asarray(Image.fromarray(a[...,j].astype(np.float32)).resize((RES,RES),Image.BOX if False else Image.LANCZOS)) for j in range(a.shape[2])])
    al=out['c'][...,3:4]; c=out['c'][...,:3]
    if k in TREES:      # 叶子外面填成平均色，缩小后边缘不发黑
        A=al; L=np.clip(c/np.maximum(A,1e-3) if False else c,0,1); mean=(L*A).sum((0,1))/A.sum(); col=L
        from scipy.ndimage import gaussian_filter
        acc,wt=col*A,A.copy(); fill=np.zeros_like(col); fw=np.zeros_like(A)
        for s in (2,6,18): b=np.dstack([gaussian_filter(col[...,j]*A[...,0],s) for j in range(3)]); g=gaussian_filter(A[...,0],s)[...,None]; w=np.clip(g*20,0,1)*(1-fw); fill+=b/np.maximum(g,1e-4)*w; fw+=w
        c=col*A+(1-A)*(fill+(1-fw)*mean); n=out['n'][...,:3]; m=A
        n=n*A+(1-A)*np.array((.5,0,.5))
    else: n=out['n'][...,:3]; m=out['m'][...,:1]
    c=fit(np.clip(c,0,1)); n=fit(n)*2-1; m=fit(m); n/=np.maximum(np.linalg.norm(n,axis=2,keepdims=True),1e-4)
    # 立面朝 -Y：切线 x = 世界 x，副切线 y = 世界 z
    srgb=np.where(c<=.0031308,c*12.92,1.055*np.clip(c,1e-6,1)**(1/2.4)-.055); u8=lambda a: (np.clip(a,0,1)*255+.5).astype('uint8')
    Image.fromarray(u8(srgb)).save(f'{OUT}/{k}_c.png'); Image.fromarray(u8(np.dstack([n[...,0]*.5+.5,n[...,2]*.5+.5,np.ones(n.shape[:2])]))).save(f'{OUT}/{k}_n.png'); Image.fromarray(u8(m[...,0])).save(f'{OUT}/{k}_m.png'); print('ok',k,flush=True)
if __name__=='__main__':
    for k in (LAYERS if sys.argv[1]=='all' else sys.argv[1].split(',')): CH.clear(); reset(); build(k); shoot(k)
