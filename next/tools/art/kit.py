# render each root object of a kit, gridded with names
import bpy,sys,math,mathutils
n=sys.argv[1]; out=sys.argv[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.samples=8; s.cycles.use_denoising=True; s.cycles.max_bounces=2
w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.7,.75,.8,1)
bpy.ops.import_scene.gltf(filepath=f'/home/user/art/src/ph/m/{n}/{n}.gltf')
ob=sorted([o for o in bpy.data.objects if o.type=='MESH'],key=lambda o:o.name); bpy.context.view_layer.update()
import json
cols=16
for i,o in enumerate(ob):
    P=[mathutils.Vector(c) for c in o.bound_box]; lo=[min(p[k] for p in P) for k in range(3)]; hi=[max(p[k] for p in P) for k in range(3)]
    print('PART',i,o.name.replace(n+'_',''),[round(hi[k]-lo[k],2) for k in range(3)],'min',[round(x,2) for x in lo],len(o.data.polygons))
    sc=.85/max(hi[k]-lo[k] for k in range(3)); c=[(hi[k]+lo[k])/2 for k in range(3)]
    o.parent=None; o.matrix_world=mathutils.Matrix.Translation((i%cols,0,-(i//cols)))@mathutils.Matrix.Rotation(math.radians(20),4,'Z')@mathutils.Matrix.Scale(sc,4)@mathutils.Matrix.Translation([-x for x in c])
    t=bpy.data.curves.new('t','FONT'); t.body=str(i); t.size=.18; to=bpy.data.objects.new('t',t); to.rotation_euler=(math.pi/2,0,0); to.location=(i%cols-.48,-1,-(i//cols)+.32); s.collection.objects.link(to)
rows=(len(ob)-1)//cols+1
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c')); s.collection.objects.link(cam); s.camera=cam
cam.data.type='ORTHO'; cam.data.ortho_scale=max(cols,rows); cam.location=((cols-1)/2,-20,-(rows-1)/2); cam.rotation_euler=(math.pi/2,0,0)
s.render.resolution_x=1900; s.render.resolution_y=int(1900*rows/cols); s.render.filepath=out; s.render.image_settings.file_format='JPEG'; bpy.ops.render.render(write_still=True)
