"""雪山收尾：从模型量出场外的高度写回碰撞数据，放灯、天空和太阳，存 blend。"""
from mapkit import *
import numpy as np, snow_plan as P, snow_props as SP
from mathutils.bvhtree import BVHTree
SUN=(-.32,-.85,.42)      # Blender 坐标，和 snow.js 的 view.sunDir 是同一个方向
def world():
    a=np.load(f'{OUT}/sky_full.npy'); h,w=a.shape[:2]; full=int(round(h/.55957)); W_=w; im=bpy.data.images.new('sky',W_,full,float_buffer=True,alpha=False); q=np.empty((full,W_,4),np.float32); q[...,3]=1; q[:h,:,:3]=a; q[h:,:,:3]=a[-1]
    az=(1-(np.arange(W_)+.5)/W_)*2*np.pi; u=(.5-az/(2*np.pi))%1; o=np.argsort(u); q=q[:,o]; im.pixels.foreach_set(q[::-1].ravel()); im.pack()
    w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; nt=w.node_tree; e=nt.nodes.new('ShaderNodeTexEnvironment'); e.image=im; nt.links.new(e.outputs[0],nt.nodes['Background'].inputs[0]); nt.nodes['Background'].inputs[1].default_value=1
def finish(g,H):
    bpy.context.view_layer.update(); tri=0; by={}
    for o in INST:
        n=sum(len(p.vertices)-2 for p in o.data.polygons); tri+=n; k=o.name.split('.')[0]; by[k]=by.get(k,0)+n
    print('INST',len(INST),'TRI',tri,'COL',len(COL)); print(sorted(by.items(),key=lambda t:-t[1])[:24])
    # 场外高度：从山体和岩壁上量，子弹打在看得见的石头上
    V=[];F_=[]
    for o in INST:
        if o.name.split('.')[0] in ('hill','rock'):
            b=len(V); M=o.matrix_world; V+=[M@v.co for v in o.data.vertices]; F_+=[[i+b for i in p.vertices] for p in o.data.polygons]
    t=BVHTree.FromPolygons(V,F_); inn=P.inside(P.WALK.union(P.FP)); Z=P.cliffs(H); d=Vector((0,0,-1))
    for j,i in zip(*np.nonzero(~inn)):
        r=t.ray_cast(Vector((i*P.CELL,j*P.CELL,60)),d); 
        if r[0] is not None: Z[j,i]=max(-30,min(40,r[0].z))
    P.write(Z,COL); np.save(f'{OUT}/snow_H.npy',H)
    lamps=SP.LAMPS; s=Vector(SUN).normalized(); az,el=math.degrees(math.atan2(s.y,s.x)),math.degrees(math.asin(s.z)); sun=(6.4,(1,.86,.70))
    json.dump(dict(size=[P.W,P.D],navY=7.55,spawnY=4.9,colliders=COL),open(f'{OUT}/snow_layout.json','w')); json.dump(dict(size=[P.W,P.D],sunaz=az,sunel=el,sun=[sun[0],*sun[1]],sky=1,skymax=2,hdr='',skyrot=0,tints=TINTS,texs=TEXS,lamps=[[*l[:4],*l[4]] for l in lamps]),open(f'{OUT}/snow_meta.json','w'))
    for i,(x,y,z,e,c) in enumerate(lamps): lp=bpy.data.objects.new(f'lamp{i}',bpy.data.lights.new('lamp','POINT')); lp.data.energy=e; lp.data.color=c; lp.data.shadow_soft_size=.12; lp.location=(x,y,z); S.collection.objects.link(lp)
    world(); l=bpy.data.objects.new('sun',bpy.data.lights.new('sun','SUN')); l.data.energy=sun[0]; l.data.color=sun[1]; l.data.angle=math.radians(.6); l.rotation_euler=(-s).to_track_quat('-Z','Y').to_euler(); S.collection.objects.link(l)
    bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/snow_raw.blend'); print('saved',len(lamps),'lamps')
