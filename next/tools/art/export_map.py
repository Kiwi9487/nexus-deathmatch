# map_baked.blend → out/map_raw.glb（几何、材质、贴图）+ 光照贴图 + 探针
import bpy,sys,json
import numpy as np
from PIL import Image
OUT='/home/user/art/out'
bpy.ops.wm.open_mainfile(filepath=f'{OUT}/map_baked.blend')
SC=float(sys.argv[1]) if len(sys.argv)>1 else 3.0          # 编码上限（E/π）
enc=lambda a: np.sqrt(np.clip(a/SC,0,1))
L=bpy.data.objects['LM']; V=bpy.data.objects['VC']
me=V.data; d=np.load(f'{OUT}/vc_raw.npz'); a=enc(d['b_ind']+d['b_sky']); print('vc max',(d['b_ind']+d['b_sky']).max(),np.percentile(d['b_ind']+d['b_sky'],[50,99,99.9]))
for k in [x.name for x in me.color_attributes]: me.color_attributes.remove(me.color_attributes[k])
c=me.color_attributes.new('irr','FLOAT_COLOR','POINT'); q=np.ones((len(a),4),np.float32); q[:,:3]=a; c.data.foreach_set('color',q.ravel()); me.color_attributes.active_color=c; me.color_attributes.render_color_index=0
for m in bpy.data.materials:
    if m.use_nodes and m.node_tree.nodes.get('BK'): m.node_tree.nodes.remove(m.node_tree.nodes['BK'])
L.data.uv_layers.active_index=0
bpy.ops.object.select_all(action='DESELECT'); L.select_set(True); V.select_set(True)
bpy.ops.export_scene.gltf(filepath=f'{OUT}/map_raw.glb',use_selection=True,export_format='GLB',export_yup=True,export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_tangents=False,export_animations=False,export_image_format='AUTO',export_apply=False)
