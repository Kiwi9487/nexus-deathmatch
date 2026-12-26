"""其他敌人外形：cast.py <id>…  重新配色 Rocketbox 士兵/特警，去掉文字和国旗，整理骨架后导出 out/<id>_raw.glb"""
import bpy,sys,os,glob,math
import numpy as np
from mathutils import Vector
from PIL import Image,ImageFilter
R='/home/user/microsoft/microsoft-rocketbox/Assets/Avatars/Professions/'; O='/home/user/art/out/'
FACE=('Eyebrow','lip','Lip','Mouth','Cheek','Blink','Tongue','Jaw','Nose','Masset','Canin','REye','LEye')
PATCH=np.array((.022,.155,.34))      # 警方：蓝色臂章
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import gear
from street import STREET, outfit, street
# ramp：迷彩由暗到亮的三个目标色；mark：换成橙色敌我识别章的矩形；wipe：抹掉文字的矩形（都是 0-1 的贴图坐标）
CAST=dict(
 ranger=dict(src='Military_Male_01',ramp=((.055,.068,.062),(.185,.215,.190),(.37,.41,.365)),vest=(.60,.62,.62),boot=(.55,.52,.5),mark=[(.145,.53,.2,.618),(.798,.53,.86,.625)],wipe=dict(helmet=[(.60,.548,.67,.595)])),
 breaker=dict(src='Military_Male_03',tone=(.74,.72,.70),ramp=((.028,.036,.055),(.095,.120,.175),(.23,.275,.36)),vest=(.62,.62,.64),boot=(.5,.48,.45),mark=[(.143,.495,.21,.588),(.79,.488,.875,.59)],wipe=dict(helmet=[(.59,.535,.68,.60)])),
 scout=dict(src='Military_Female_01',scale=1.043,tone=(.68,.62,.575),whole=1,eyes=[(.432,.284),(.570,.284)],ramp=((.10,.118,.14),(.275,.315,.365),(.50,.55,.61)),vest=(.42,.42,.42),boot=(.42,.42,.42),mark=[(.145,.53,.2,.62),(.798,.53,.86,.632)],wipe=dict(helmet=[(.59,.535,.68,.60)])),
 warden=dict(src='Police_Female_01',tint=(1.0,1.20,1.58),gain=1.45,mark=[(.115,.515,.19,.553),(.818,.515,.895,.553)],wipe=dict(body=[(.435,.42,.52,.47),(.505,.83,.58,.97)]),drop=('shotgun','machinegun')),
)
def blur(a,r): return np.asarray(Image.fromarray((np.clip(a,0,1)*255).astype('uint8')).filter(ImageFilter.GaussianBlur(r))).astype(np.float32)/255
def noise(h,w,cell,seed):
    a=np.random.RandomState(seed).rand(h//cell+2,w//cell+2); return np.asarray(Image.fromarray((a*255).astype('uint8')).resize((w,h),Image.BICUBIC)).astype(np.float32)/255
def smooth(x,a,b): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def head(c,C):
    """脸：原贴图是影棚打光拍的，直接晒太阳会发白。压到真实肤色的反照率，加风吹日晒的不均匀和汗渍。不画迷彩油：几米外它会把五官切碎，看着不像人脸"""
    H,W=c.shape[:2]; v,u=np.mgrid[0:H,0:W]; v=v/H; u=u/W; eye=(u>.18)&(u<.36)&(v>.82); k=((v<.86)|bool(C.get('whole')))[...,None]&~eye[...,None]
    n=noise(H,W,90,1)*.6+noise(H,W,34,2)*.4; t=np.array(C['tone'],np.float32)*(1+.22*(n[...,None]-.5)); t=t*(1-.10*np.exp(-((v-.36)/.05)**2)[...,None]*np.array((0,.6,.8)))
    out=np.where(k,c*t,c); out=np.where(eye[...,None],c*np.array((.62,.58,.55)),out)
    if C.get('eyes'):   # 眼窝、上睫毛和眉毛加深：远看才认得出眼睛
        n=noise(H,W,5,9)
        for (x,y) in C['eyes']:
            r=np.sqrt(((u-x)/.052)**2+((v-y)/.030)**2); out=out*(1-(.34*np.exp(-r**2*1.1))[...,None]*np.array((.8,1,1),np.float32))
            b=np.exp(-((v-(y-.036-.10*np.abs(u-x)*0+((u-x)/.055)**2*.008))/.0062)**2)*(1-smooth(np.abs(u-x),.030,.046))*(.65+.5*n); out=out*(1-.62*np.clip(b,0,1)[...,None])
    return out
def shield(x,y):
    """臂章图案：盾牌里一颗五角星，不带文字"""
    w=np.where(y<.05,.62,.62*np.sqrt(np.clip(1-((y-.05)/.72)**2,0,1))); d=np.minimum(w-np.abs(x),np.minimum(y+.72,.78-y)); rim=smooth(d,.0,.04)*(1-smooth(d,.09,.13))
    a=np.arctan2(x,-(y+.02)); r=np.hypot(x,y+.02); t=(a+np.pi/5)%(2*np.pi/5)-np.pi/5; star=.36*np.cos(np.pi/5*2)/np.cos(2*np.pi/5-np.abs(t)); return np.clip(rim+1-smooth(r-star,-.02,.02),0,1)
def textures(cid,C,parts,D):
    T=R+C['src']+'/Textures/'
    def L(p,k):
        f=glob.glob(f'{T}*_{p}_{k}.tga') or glob.glob(f'{T}*_{p}_{k}_acu.tga'); f=[x for x in f if x.endswith('_acu.tga')] or f
        im=Image.open(f[0]).convert('RGB'); s=2048 if p in('body','head') else 1024; im=im.resize((s,max(256,s*im.height//im.width)),Image.LANCZOS) if im.width>s else im
        return np.asarray(im).astype(np.float32)/255
    def save(a,n,q=93): Image.fromarray((np.clip(a,0,1)*255+.5).astype('uint8')).save(f'{D}/{n}.jpg',quality=q)
    for p in parts:
        if p=='opacity': save(np.full((64,64,3),.05),'opacity_col'); save(np.dstack([np.ones((64,64)),np.full((64,64),.06),np.zeros((64,64))]),'opacity_orm'); continue
        c=L(p,'color'); n=L(p,'normal').copy(); s=L(p,'specular').mean(2); H,W=c.shape[:2]; g=c.mean(2); rs=np.random.RandomState(3); bare=np.zeros((H,W),np.float32)
        v,u=np.mgrid[0:H,0:W]; v=v/H; u=u/W
        q=np.abs(u-.5); shoe=(q>.09)&(q<np.where(v<.855,.225,.31))
        if 'ramp' in C and p in('body','helmet','equipment'):
            sk=(c[...,0]-c[...,2])>.135
            if p=='body': sk&=~((u>.4)&(u<.6)&(v<.75))
            if p=='body': sk&=~((v>.70)&shoe)     # 靴子也换色
            if p=='body': bare=blur(np.repeat((sk&(g>.14))[...,None].astype(np.float32),3,2),2)[...,0]
            m=blur(np.repeat((~sk&(g>.10))[...,None].astype(np.float32),3,2),1.5)
            x=np.clip((g-.12)/.62,0,1)[...,None]; a,b,d=[np.array(k,np.float32) for k in C['ramp']]
            t=np.where(x<.5,a+(b-a)*x*2,b+(d-b)*(x*2-1)); c=c*(1-m)+t*m
            if p=='body': r=blur(np.repeat(((u>.272)&(u<.728)&(v>.10)&(v<.735))[...,None].astype(np.float32),3,2),2); c=c*(1+r*(np.array(C['vest'],np.float32)-1)); r=blur(np.repeat(((v>.735)&shoe)[...,None].astype(np.float32),3,2),2); c=c*(1+r*(np.array(C['boot'],np.float32)-1))
        if 'tint' in C:
            sk=blur(np.repeat(((c[...,0]-c[...,2])>.07)[...,None].astype(np.float32),3,2),2) if p in('head',) else 0
            c=c*sk+(1-sk)*(np.clip(c*C['gain']+.012,0,1)*(np.array(C['tint'])*.35+.65))
        if p=='head' and 'tone' in C: c=head(c,C)
        for (x0,y0,x1,y1) in C.get('wipe',{}).get(p,[]):
            X0,Y0,X1,Y1=int(x0*W),int(y0*H),int(x1*W),int(y1*H); e=np.concatenate([c[Y0-6:Y0,X0:X1].reshape(-1,3),c[Y1:Y1+6,X0:X1].reshape(-1,3)]); c[Y0:Y1,X0:X1]=np.median(e,0)*(1+.22*(rs.rand(Y1-Y0,X1-X0,1)-.5)); n[Y0:Y1,X0:X1]=(.5,.5,1)
        if p=='body':
            for (x0,y0,x1,y1) in C['mark']:
                X0,Y0,X1,Y1=int(x0*W),int(y0*H),int(x1*W),int(y1*H); k=g[Y0:Y1,X0:X1,None]; k=np.clip(blur(np.repeat(k,3,2),6)[...,:1]/k.mean(),.90,1.10); n[Y0:Y1,X0:X1]=n[Y0:Y1,X0:X1]*.35+np.array((.5,.5,1))*.65; y,x=np.mgrid[Y0:Y1,X0:X1]; w=1+.12*np.sin(x*1.05)*np.sin(y*1.05)
                yy=(y-Y0)/(Y1-Y0)*2-1; xx=(x-X0)/(X1-X0)*2-1; b=shield(xx*1.25,yy)[...,None]
                c[Y0:Y1,X0:X1]=(PATCH*(1-b)+np.array((.62,.64,.66))*b)*k*w[...,None]; e=max(3,W//400); 
                for sl in ((slice(Y0,Y0+e),slice(X0,X1)),(slice(Y1-e,Y1),slice(X0,X1)),(slice(Y0,Y1),slice(X0,X0+e)),(slice(Y0,Y1),slice(X1-e,X1))): c[sl]*=.75
        if p in('body','equipment'):   # 布纹
            tw=np.sin((u*W+v*H)*2*np.pi/5); c=c*(1+.05*tw[...,None]+.05*(rs.rand(H,W,1)-.5))
        lo,hi=dict(body=(.55,.95),head=(.58,.90),helmet=(.45,.9)).get(p,(.3,.85))
        save(c,p+'_col'); save(n,p+'_nrm',95); save(np.dstack([np.ones((H,W)),hi-(hi-lo)*np.clip(s*1.6,0,1),bare]),p+'_orm')
def build(cid):
    C=(CAST|STREET)[cid]; D=O+'cast/'+cid; os.makedirs(D,exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=f"{R}{C['src']}/Export/{C['src'].split('/')[-1]}.fbx")
    A=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]; ME=[o for o in bpy.data.objects if o.type=='MESH'][0]
    A.animation_data_clear()
    for b in A.pose.bones: b.matrix_basis.identity()
    bpy.context.view_layer.update(); bpy.ops.object.select_all(action='DESELECT'); mw=ME.matrix_world.copy(); ME.parent=None; ME.matrix_world=mw
    for o in (A,ME): o.select_set(True)
    bpy.context.view_layer.objects.active=A; bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    if C.get('scale'):   # 头部和其他人一样高，命中判定才对得上
        A.scale=(C['scale'],)*3; ME.scale=(C['scale'],)*3; bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    for m in ME.modifiers:
        if m.type=='ARMATURE': m.object=A
    vg=ME.vertex_groups; hd=vg['Bip01 Head'].index; fi={g.index for g in vg if any(k in g.name for k in FACE)}
    for v in ME.data.vertices:
        w=sum(g.weight for g in v.groups if g.group in fi)
        if w: vg['Bip01 Head'].add([v.index],min(1,w+sum(g.weight for g in v.groups if g.group==hd)),'REPLACE')
    for g in [g for g in vg if any(k in g.name for k in FACE)]: vg.remove(g)
    bpy.ops.object.select_all(action='DESELECT'); A.select_set(True); bpy.context.view_layer.objects.active=A; bpy.ops.object.mode_set(mode='EDIT')
    for b in [b for b in A.data.edit_bones if any(k in b.name for k in FACE)]: A.data.edit_bones.remove(b)
    bpy.ops.object.mode_set(mode='OBJECT')
    names=[m.name.split('_',1)[1] for m in ME.data.materials]; drop=C.get('drop',())
    if drop:
        import bmesh; bm=bmesh.new(); bm.from_mesh(ME.data); bmesh.ops.delete(bm,geom=[f for f in bm.faces if names[f.material_index] in drop],context='FACES'); bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS'); bm.to_mesh(ME.data); bm.free()
    if cid in STREET: street(ME,A,C,R+C['src']+'/Textures/',names,D); gear.atlas(D,**C['atlas']); names+=['gear']+(['hood'] if gear.cloth(D,C.get('wrap')) else [])
    else: textures(cid,C,[n for n in names if n not in drop],D)
    extra={}
    for i,n in enumerate(names):
        m=bpy.data.materials.new('C_'+n)
        if n in('gear','hood'): extra[n]=m
        else: ME.data.materials[i]=m
        if n in drop: continue
        m.use_nodes=True; N=m.node_tree.nodes; K=m.node_tree.links; b=N['Principled BSDF']
        def tex(f,data):
            i=N.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(f'{D}/{f}.jpg'); i.image.name=f'{f}'; 
            if data: i.image.colorspace_settings.name='Non-Color'
            return i
        K.new(tex(n+'_col',0).outputs[0],b.inputs['Base Color']); s=N.new('ShaderNodeSeparateColor'); K.new(tex(n+'_orm',1).outputs[0],s.inputs[0]); K.new(s.outputs[1],b.inputs['Roughness']); K.new(s.outputs[2],b.inputs['Metallic'])
        if n!='opacity': t=N.new('ShaderNodeNormalMap'); K.new(tex(n+'_nrm',1).outputs[0],t.inputs[1]); K.new(t.outputs[0],b.inputs['Normal'])
        else: b.inputs['Alpha'].default_value=.35
    if extra: outfit(cid,C,ME,A,extra)
    ME.name='enemy'; bpy.ops.object.select_all(action='DESELECT'); A.select_set(True); ME.select_set(True); bpy.context.view_layer.objects.active=ME
    bpy.ops.export_scene.gltf(filepath=f'{O}{cid}_raw.glb',use_selection=True,export_format='GLB',export_animations=False,export_skins=True,export_yup=True,export_image_format='AUTO',export_tangents=False)
    print('CAST',cid,len(ME.data.polygons),names)
for c in sys.argv[1:] or [*CAST,*STREET]: build(c)
