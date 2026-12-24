"""合并部件、写程序材质、烘焙贴图并导出 <枪>_raw.glb。被 guns.py 以 exec 方式调用（共享变量）。"""
bpy.context.view_layer.update()
dg=bpy.context.evaluated_depsgraph_get(); final=[]; GN={g:'rifle_'+g for g in G}
mats={}
def M_(n):
    if n not in mats: mats[n]=bpy.data.materials.new('R_'+n)
    return mats[n]
for g,obs in G.items():
    bm=bmesh.new(); names=[]
    for o in obs:
        me=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); 
        if o['mat'] not in names: names.append(o['mat'])
        for p in me.polygons: p.material_index=names.index(o['mat'])
        bm.from_mesh(me)
    bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>4])
    bmesh.ops.dissolve_degenerate(bm,dist=1e-6,edges=bm.edges)
    me=bpy.data.meshes.new(GN[g]); bm.to_mesh(me); bm.free()
    for n in names: me.materials.append(M_(n))
    o=bpy.data.objects.new(GN[g],me); S.collection.objects.link(o); me.shade_smooth(); 
    me.set_sharp_from_angle(angle=math.radians(32)); w=o.modifiers.new('wn','WEIGHTED_NORMAL'); w.keep_sharp=True; w.weight=60
    final.append(o); print('RIFLE',o.name,sum(len(p.vertices)-2 for p in me.polygons))
for g in list(G.values()):
    for o in g: bpy.data.objects.remove(o)
for c in CUT: bpy.data.objects.remove(c)

# ---------- 程序材质 ----------
P={ # 基色, 金属, 粗糙, 磨损强度, 颗粒凹凸
 'alu':((.060,.064,.070),.75,.44,.75,.0),'poly2':((.115,.108,.094),0,.58,.18,.35),'poly':((.045,.047,.050),0,.55,.15,.35),'grip':((.050,.050,.050),0,.72,.05,1.0),
 'steel':((.085,.085,.09),1,.33,.7,0),'bolt':((.38,.37,.36),1,.28,.3,0),'rubber':((.022,.022,.023),0,.85,0,.3),'accent':((.78,.27,.05),.35,.38,.6,0),
 'brass':((.80,.52,.22),1,.28,0,0),'dark':((.01,.01,.01),0,.6,0,0),'glasslens':((.05,.09,.16),0,.06,0,0),'glass':((.03,.05,.06),0,.03,0,0),
 'tan':((.30,.225,.145),0,.60,.16,.4),'olive':((.105,.115,.070),0,.60,.16,.4),'walnut':((.20,.085,.035),0,.42,.12,.15),'nickel':((.42,.41,.40),1,.24,.25,0),'blued':((.040,.043,.052),1,.30,.8,0),
 'green':((.10,.75,.22),0,.4,0,0),'red':((.42,.035,.02),0,.45,.05,.1),'grey':((.17,.175,.18),0,.55,.2,.35),'sand':((.42,.36,.27),0,.6,.2,.4)}
for n,m in mats.items():
    c,me_,ro,we,gr=P[n]; m.use_nodes=True; nt=m.node_tree; N=nt.nodes; K=nt.links; N.clear()
    out=N.new('ShaderNodeOutputMaterial'); b=N.new('ShaderNodeBsdfPrincipled'); K.new(b.outputs[0],out.inputs[0])
    def V(v): x=N.new('ShaderNodeValue'); x.outputs[0].default_value=v; return x.outputs[0]
    def MA(op,a,q,cl=False):
        x=N.new('ShaderNodeMath'); x.operation=op; x.use_clamp=cl
        for i,s in enumerate((a,q)):
            if isinstance(s,(int,float)): x.inputs[i].default_value=s
            else: K.new(s,x.inputs[i])
        return x.outputs[0]
    tc=N.new('ShaderNodeTexCoord').outputs['Object']
    def noise(sc,det=4,r=.6): x=N.new('ShaderNodeTexNoise'); x.inputs['Scale'].default_value=sc; x.inputs['Detail'].default_value=det; x.inputs['Roughness'].default_value=r; K.new(tc,x.inputs['Vector']); return x.outputs[0]
    geo=N.new('ShaderNodeNewGeometry'); bv=N.new('ShaderNodeBevel'); bv.samples=8; bv.inputs[0].default_value=.0016
    dt=N.new('ShaderNodeVectorMath'); dt.operation='DOT_PRODUCT'; K.new(bv.outputs[0],dt.inputs[0]); K.new(geo.outputs['True Normal'],dt.inputs[1])
    edge=MA('MULTIPLY',MA('SUBTRACT',1,dt.outputs['Value']),9,True)
    ao=N.new('ShaderNodeAmbientOcclusion'); ao.samples=8; ao.inputs['Distance'].default_value=.012; occ=MA('SUBTRACT',1,ao.outputs['AO'],True)
    big=noise(38,5); fine=noise(420,3); scr=noise(120,6,.75)
    wear=MA('MULTIPLY',MA('MULTIPLY',edge,MA('MULTIPLY',MA('SUBTRACT',scr,.40),5,True)),we,True)
    dust=MA('MULTIPLY',occ,.35)
    def mix(a,bc,f):
        x=N.new('ShaderNodeMix'); x.data_type='RGBA'
        for i,s in ((6,a),(7,bc)):
            if isinstance(s,tuple): x.inputs[i].default_value=(*s,1)
            else: K.new(s,x.inputs[i])
        K.new(f,x.inputs[0]) if not isinstance(f,(int,float)) else setattr(x.inputs[0],'default_value',f); return x.outputs[2]
    col=mix(tuple(v*.82 for v in c),tuple(v*1.2 for v in c),big)
    if n=='walnut':
        mp=N.new('ShaderNodeVectorMath'); mp.operation='MULTIPLY'; K.new(tc,mp.inputs[0]); mp.inputs[1].default_value=(190,9,190); gn=N.new('ShaderNodeTexNoise'); gn.inputs['Scale'].default_value=1; gn.inputs['Detail'].default_value=6; gn.inputs['Distortion'].default_value=1.2; K.new(mp.outputs[0],gn.inputs['Vector']); col=mix((.030,.011,.005),(.21,.085,.032),MA('MULTIPLY',MA('SUBTRACT',gn.outputs[0],.30),2.4,True)); fine=gn.outputs[0]
    base=col
    col=mix(col,(.17,.14,.105),dust); col=mix(col,(.46,.45,.43) if me_>.3 or n=='alu' else tuple(min(1,v*2.6) for v in c),wear)
    rou=MA('ADD',MA('ADD',ro,MA('MULTIPLY',MA('SUBTRACT',big,.5),.30)),MA('MULTIPLY',occ,.25),True); rou=MA('SUBTRACT',rou,MA('MULTIPLY',wear,.12),True)
    met=MA('MAXIMUM',MA('MULTIPLY',me_,MA('SUBTRACT',1,dust)),MA('MULTIPLY',wear,1 if n in('alu','steel','accent','blued','nickel') else 0),True)
    K.new(col,b.inputs['Base Color']); K.new(rou,b.inputs['Roughness']); K.new(met,b.inputs['Metallic'])
    bp=N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.10+.5*gr; bp.inputs['Distance'].default_value=.0004; K.new(fine if gr<.9 else noise(260,2),bp.inputs['Height']); K.new(bv.outputs[0],bp.inputs['Normal']); K.new(bp.outputs[0],b.inputs['Normal'])
    cb=N.new('ShaderNodeCombineColor'); K.new(rou,cb.inputs[0]); K.new(met,cb.inputs[1]); rm=cb.outputs[0]
    # 供烘焙：底色、噪声、材质参数三张图不含光线追踪节点，磨损和积灰烘完后再合成
    def pack(r,g,bl): x=N.new('ShaderNodeCombineColor'); [K.new(q,x.inputs[i]) if not isinstance(q,(int,float)) else setattr(x.inputs[i],'default_value',q) for i,q in enumerate((r,g,bl))]; return x.outputs[0]
    for nm,q in (('S_col',base),('S_noi',pack(big,scr,1 if (me_>.3 or n=='alu') else 0)),('S_par',pack(ro,we,me_)),('S_msk',pack(1 if n in('alu','steel','accent','blued','nickel') else 0,0,0))):
        e=N.new('ShaderNodeEmission'); e.name=nm; K.new(q,e.inputs[0])
bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/{NAME}_src.blend')
O=OUT+'/'
if RES:
    import numpy as np; from PIL import Image
    obs=[o for o in S.objects if o.type=='MESH' and o.name.startswith('rifle_')]; gl=[o for o in obs if o.name=='rifle_glass']; obs=[o for o in obs if o not in gl]
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True); bpy.context.view_layer.objects.active=o; o.data.uv_layers.new(name='UVMap')
        bpy.ops.object.modifier_apply(modifier='wn')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(50),island_margin=0.0)
    bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True,scale=True,margin_method='FRACTION',margin=3/RES,shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
    S.render.engine='CYCLES'; S.cycles.samples=SP; S.cycles.use_denoising=False; S.cycles.use_adaptive_sampling=False
    def bake(k,typ,emi=None,sp=SP):
        S.cycles.samples=sp
        im=bpy.data.images.new(k,RES,RES,alpha=False,float_buffer=False); im.colorspace_settings.name='Non-Color' if k!='col' else 'sRGB'
        for m in {m for o in obs for m in o.data.materials}:
            nt=m.node_tree; n=nt.nodes.get('BK') or nt.nodes.new('ShaderNodeTexImage'); n.name='BK'; n.image=im
            for x in nt.nodes: x.select=False
            n.select=True; nt.nodes.active=n
            out=[x for x in nt.nodes if x.type=='OUTPUT_MATERIAL'][0]; src=nt.nodes[emi] if emi else [x for x in nt.nodes if x.type=='BSDF_PRINCIPLED'][0]; nt.links.new(src.outputs[0],out.inputs[0])
        bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in obs]; bpy.context.view_layer.objects.active=obs[0]
        bpy.ops.object.bake(type=typ,margin=4,use_clear=True); a=np.empty(RES*RES*4,np.float32); im.pixels.foreach_get(a); return a.reshape(RES,RES,4)[::-1,:,:3]
    base=bake('col','EMIT','S_col',2); noi=bake('noi','EMIT','S_noi',2); par=bake('par','EMIT','S_par',1); msk=bake('msk','EMIT','S_msk',1)[...,:1]; nrm=bake('nrm','NORMAL'); ao=bake('ao','AO')
    lin=lambda a:np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4); srgb=lambda a:np.where(a<=.0031308,a*12.92,1.055*np.clip(a,0,1)**(1/2.4)-.055)
    base=lin(base); big,scr,ism=noi[...,:1],noi[...,1:2],noi[...,2:]; ro,we,me_=par[...,:1],par[...,1:2],par[...,2:]
    edge=np.clip((1-(nrm[...,2:]*2-1)-.012)*9,0,1); occ=1-ao[...,:1]; wear=np.clip(edge*np.clip((scr-.40)*5,0,1)*we*1.15,0,1); dust=occ*.35; mx=lambda a,b,f:a*(1-f)+b*f
    col=mx(base,np.array((.17,.14,.105),np.float32),dust); col=mx(col,np.where(ism>.5,np.array((.46,.45,.43),np.float32),np.minimum(1,base*2.6)),wear); col=srgb(col)
    rou=np.clip(np.clip(ro+(big-.5)*.30+occ*.25,0,1)-wear*.12,0,1); met=np.maximum(me_*(1-dust),wear*msk)
    ao=.35+.65*ao
    sv=lambda a,n:Image.fromarray((np.clip(a,0,1)*255+.5).astype('uint8')).save(O+n,quality=95)
    sv(col,NAME+'_col.jpg'); sv(np.dstack([ao[...,0],rou[...,0],met[...,0]]),NAME+'_orm.jpg'); sv(nrm,NAME+'_nrm.jpg')
    print('col mean',col.mean((0,1)))
    m=bpy.data.materials.new('rifle'); m.use_nodes=True; N=m.node_tree.nodes; K=m.node_tree.links; b=N['Principled BSDF']
    def ti(f,cs): i=N.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(O+f); i.image.colorspace_settings.name=cs; return i
    K.new(ti(NAME+'_col.jpg','sRGB').outputs[0],b.inputs['Base Color']); s=N.new('ShaderNodeSeparateColor'); K.new(ti(NAME+'_orm.jpg','Non-Color').outputs[0],s.inputs[0]); K.new(s.outputs[1],b.inputs['Roughness']); K.new(s.outputs[2],b.inputs['Metallic'])
    t=N.new('ShaderNodeNormalMap'); K.new(ti(NAME+'_nrm.jpg','Non-Color').outputs[0],t.inputs[1]); K.new(t.outputs[0],b.inputs['Normal'])
    for o in obs:
        for p in o.data.polygons: p.material_index=0
        o.data.materials.clear(); o.data.materials.append(m)
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in obs+gl]
    bpy.ops.export_scene.gltf(filepath=O+NAME+'_raw.glb',use_selection=True,export_format='GLB',export_animations=False,export_yup=True)

