import bpy,sys
for n in ['modular_factory_facade','modular_urban_apartments_facade','modular_fire_escape','covered_car']:
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f'/home/user/art/src/ph/m/{n}/{n}.gltf')
    for m in bpy.data.materials:
        print('MAT',n,m.name,m.blend_method,[ (x.type,getattr(getattr(x,'image',None),'name','')) for x in m.node_tree.nodes if x.type in('TEX_IMAGE','MAPPING','MIX','ATTRIBUTE')])
    o=[o for o in bpy.data.objects if o.type=='MESH'][0]; print('ATTR',[a.name for a in o.data.attributes],[u.name for u in o.data.uv_layers])
    for o in bpy.data.objects:
        if o.type=='MESH' and any(k in o.name for k in('wall_window_tall_large_04','window_tall_large_04','wall_standard_standard_01','door_garage_centered_01')): 
            uv=o.data.uv_layers[0].data; us=[u.uv[0] for u in uv];vs=[u.uv[1] for u in uv]
            print('UV',o.name,[m.name for m in o.data.materials],min(us),max(us),min(vs),max(vs))
