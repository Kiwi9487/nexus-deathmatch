"""花丛：把 Poly Haven 的 shrub_sorrel_01 小丛种成一个半球形花丛，内部压暗，导出 out/bush_raw.glb"""
import bpy,random,math
from mathutils import Matrix,Vector
random.seed(4); PH='/home/user/art/src/ph/m/shrub_sorrel_01/shrub_sorrel_01.gltf'
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=PH)
src={o.name[-1]:o for o in bpy.data.objects if o.type=='MESH'}; S=bpy.context.scene; out=[]
def clump(k,p,s,lean):
    o=bpy.data.objects.new('c',src[k].data.copy()); S.collection.objects.link(o); L=src[k].matrix_world.copy(); L.translation=(0,0,0)
    ax=Vector((-p[1],p[0],0)); R=Matrix.Rotation(lean,4,ax) if ax.length>.01 else Matrix.Identity(4)
    o.matrix_world=Matrix.Translation(p)@R@Matrix.Rotation(random.uniform(0,6.28),4,'Z')@Matrix.Scale(s,4)@L; out.append(o)
for ring,(n,r,z,s,le) in enumerate(((2,.05,.16,6.4,.05),(6,.18,.10,6.2,.35),(11,.34,.0,6.0,.8))):
    for i in range(n):
        a=i/n*6.283+ring*.6+random.uniform(-.2,.2); clump('d' if (i%4==0) else random.choice('abce'),(r*math.cos(a),r*math.sin(a),z),s*random.uniform(.88,1.12),le)
bpy.ops.object.select_all(action='DESELECT')
for o in out: o.select_set(True)
bpy.context.view_layer.objects.active=out[0]; bpy.ops.object.transform_apply(location=True,rotation=True,scale=True); bpy.ops.object.join(); o=bpy.context.object; o.name='bush'
c=o.data.color_attributes.new('Color','FLOAT_COLOR','POINT')
for v in o.data.vertices: d=math.sqrt(v.co.x**2+v.co.y**2+(max(v.co.z,0)*1.15)**2)/.52; k=.30+.70*min(1,max(0,(d-.25)/.6)); c.data[v.index].color=(k,k,k,1)
o.data.color_attributes.active_color=c
for n in list(src.values()): bpy.data.objects.remove(n)
print('BUSH',len(o.data.polygons),[round(x,2) for x in o.dimensions])
bpy.ops.export_scene.gltf(filepath='/home/user/art/out/bush_raw.glb',use_selection=True,export_format='GLB',export_vertex_color='ACTIVE',export_yup=True)
