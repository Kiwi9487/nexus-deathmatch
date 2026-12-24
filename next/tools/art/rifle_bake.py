import bpy,math,sys,numpy as np
from PIL import Image,ImageDraw,ImageFont
O='/home/user/art/out/'; RES=int(sys.argv[1]); SP=int(sys.argv[2])
bpy.ops.wm.open_mainfile(filepath=O+'rifle_src.blend'); S=bpy.context.scene
obs=[o for o in S.objects if o.type=='MESH' and o.name.startswith('rifle_')]; gl=[o for o in obs if 'glass' in o.name][0]; obs=[o for o in obs if o is not gl]
bpy.ops.object.select_all(action='DESELECT')
for o in obs:
    o.select_set(True); bpy.context.view_layer.objects.active=o; o.data.uv_layers.new(name='UVMap')
    bpy.ops.object.modifier_apply(modifier='wn')
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(50),island_margin=0.0)
bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True,scale=True,margin_method='FRACTION',margin=3/RES,shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
S.render.engine='CYCLES'; S.cycles.samples=SP; S.cycles.use_denoising=False; S.cycles.use_adaptive_sampling=False
def bake(k,typ,emi=None):
    im=bpy.data.images.new(k,RES,RES,alpha=False,float_buffer=False); im.colorspace_settings.name='Non-Color' if k!='col' else 'sRGB'
    for m in {m for o in obs for m in o.data.materials}:
        nt=m.node_tree; n=nt.nodes.get('BK') or nt.nodes.new('ShaderNodeTexImage'); n.name='BK'; n.image=im
        for x in nt.nodes: x.select=False
        n.select=True; nt.nodes.active=n
        out=[x for x in nt.nodes if x.type=='OUTPUT_MATERIAL'][0]; src=nt.nodes[emi] if emi else [x for x in nt.nodes if x.type=='BSDF_PRINCIPLED'][0]; nt.links.new(src.outputs[0],out.inputs[0])
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in obs]; bpy.context.view_layer.objects.active=obs[0]
    bpy.ops.object.bake(type=typ,margin=4,use_clear=True); a=np.empty(RES*RES*4,np.float32); im.pixels.foreach_get(a); return a.reshape(RES,RES,4)[::-1,:,:3]
col=bake('col','EMIT','S_col'); rou=bake('rou','EMIT','S_rou'); met=bake('met','EMIT','S_met'); nrm=bake('nrm','NORMAL'); ao=bake('ao','AO')
sv=lambda a,n:Image.fromarray((np.clip(a,0,1)*255+.5).astype('uint8')).save(O+n,quality=95)
ao=.35+.65*ao
sv(col,'rifle_col.jpg'); sv(np.dstack([ao[...,0],rou[...,0],met[...,0]]),'rifle_orm.jpg'); sv(nrm,'rifle_nrm.jpg')
print('col mean',col.mean((0,1)),'met',met.mean())
m=bpy.data.materials.new('rifle'); m.use_nodes=True; N=m.node_tree.nodes; K=m.node_tree.links; b=N['Principled BSDF']
def ti(f,cs): i=N.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(O+f); i.image.colorspace_settings.name=cs; return i
K.new(ti('rifle_col.jpg','sRGB').outputs[0],b.inputs['Base Color']); s=N.new('ShaderNodeSeparateColor'); K.new(ti('rifle_orm.jpg','Non-Color').outputs[0],s.inputs[0]); K.new(s.outputs[1],b.inputs['Roughness']); K.new(s.outputs[2],b.inputs['Metallic'])
t=N.new('ShaderNodeNormalMap'); K.new(ti('rifle_nrm.jpg','Non-Color').outputs[0],t.inputs[1]); K.new(t.outputs[0],b.inputs['Normal'])
for o in obs:
    for p in o.data.polygons: p.material_index=0
    o.data.materials.clear(); o.data.materials.append(m)
bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in obs+[gl]]
bpy.ops.export_scene.gltf(filepath=O+'rifle_raw.glb',use_selection=True,export_format='GLB',export_animations=False,export_yup=True)
bpy.ops.wm.save_as_mainfile(filepath=O+'rifle_baked.blend')
