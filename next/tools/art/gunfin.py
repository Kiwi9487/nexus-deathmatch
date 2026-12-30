"""合并部件、写程序材质、烘焙贴图并导出 <枪>_raw.glb。被 guns.py 以 exec 方式调用（共享变量）。"""
import numpy as np, time, zlib; from PIL import Image,ImageDraw,ImageFont
bpy.context.view_layer.update()
# ---------- 按真枪长度拉长 ----------
# 早先的长枪截面和高度接近真枪，前后却短了一到两成，看着像玩具。这里只拉没有机构的直段：左手前面的枪管、护木和握把后面的枪托；
# 握把、扳机、弹匣、拉柄、瞄具、左手位置都不动，共用的手型和换弹动作照旧。每段 (起, 止, 加长)，米；负的一侧往枪托方向加
WARP={'kv7':((.150,.250,.035),(.338,.368,.030),(-.280,-.110,.025)),'d8':((.468,.545,.062),(-.133,-.118,.022)),'s9':((.165,.285,.060),(-.165,-.122,.040)),
 'g12':((.385,.440,.020),(.467,.487,.065),(-.280,-.140,.045)),'a12':((.250,.320,.025),(.338,.368,.070),(-.145,-.116,.030)),'l7':((.360,.460,.030),(-.300,-.110,.020)),
 'x50':((.545,.700,.085),(-.280,-.150,.025)),'m11':((.150,.205,.030),(-.240,-.140,.025)),'u45':((.207,.222,.048),(-.280,-.140,.038)),'p90':((.156,.178,.017),),
 'g5':((.160,.285,.045),(.360,.405,.050),(-.280,-.140,.035)),'f7':((.300,.340,.070),(-.280,-.130,.045)),'s20':((.480,.605,.055),(-.300,-.130,.025)),
 'h2':((.250,.365,.030),(.375,.460,.060),(-.140,-.120,.025)),'h6':((.530,.620,.070),(-.165,-.140,.030)),'s2':((.100,.220,.050),)}.get(NAME,())
def stretch(y):
    return y+sum(e*min(1,max(0,(y-a)/(b-a))) if a>0 else -e*min(1,max(0,(b-y)/(b-a))) for a,b,e in WARP)
def warp(me):                                                                         # 螺丝、导轨齿这类小件整体平移，不跟着变形
    if not WARP or not me.vertices: return
    ys=[v.co.y for v in me.vertices]; lo,hi=min(ys),max(ys); d=stretch((lo+hi)/2)-(lo+hi)/2 if hi-lo<.024 else None
    for v in me.vertices: v.co.y=stretch(v.co.y) if d is None else v.co.y+d
MK=[(s_,[(stretch(p[0]),p[1]) for p in a] if text is None else stretch(a),z,text,h,kind,col) for s_,a,z,text,h,kind,col in MK]
dg=bpy.context.evaluated_depsgraph_get(); final=[]; GN={g:'rifle_'+g for g in G}
mats={}
def M_(n):
    if n not in mats: mats[n]=bpy.data.materials.new('R_'+n)
    return mats[n]
rng=np.random.default_rng(zlib.crc32(NAME.encode()))
for g,obs in G.items():
    if not obs: continue
    bm=bmesh.new(); names=[]; tone=bm.faces.layers.float.new('tone'); n0=0
    for o in obs:
        me=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); warp(me)
        if o['mat'] not in names: names.append(o['mat'])
        for p in me.polygons: p.material_index=names.index(o['mat'])
        bm.from_mesh(me); bm.faces.ensure_lookup_table(); tone=bm.faces.layers.float['tone']; t=float(rng.uniform(-1,1))      # 每个零件的深浅略有不同，像分别做出来再装到一起的
        for i in range(n0,len(bm.faces)): bm.faces[i][tone]=t
        n0=len(bm.faces)
    bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>4])
    bmesh.ops.dissolve_degenerate(bm,dist=1e-6,edges=bm.edges)
    me=bpy.data.meshes.new(GN[g]); bm.to_mesh(me); bm.free()
    for n in names: me.materials.append(M_(n))
    o=bpy.data.objects.new(GN[g],me); S.collection.objects.link(o); me.shade_smooth(); 
    me.set_sharp_from_angle(angle=math.radians(34)); w=o.modifiers.new('wn','WEIGHTED_NORMAL'); w.keep_sharp=True; w.weight=60
    final.append(o); print('PART',o.name,sum(len(p.vertices)-2 for p in me.polygons))
for g in list(G.values()):
    for o in g: bpy.data.objects.remove(o)
for c in CUT: bpy.data.objects.remove(c)

# ---------- 刻字与漆字：两侧各一张投影图 ----------
Y0,Y1,Z0,Z1=-.36,.84,-.26,.14; PXM=6000 if RES else 3400; MW,MH=int((Y1-Y0)*PXM),int((Z1-Z0)*PXM); mk={}
FONT='/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'; MONO='/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Bold.ttf'
for sd in ('L','R'):
    en=Image.new('L',(MW,MH),0); pa=Image.new('RGBA',(MW,MH),(0,0,0,0)); de,dp=ImageDraw.Draw(en),ImageDraw.Draw(pa); X=lambda y:(y-Y0)*PXM if sd=='R' else (Y1-y)*PXM; Z=lambda z:(Z1-z)*PXM
    for s_,a,z,text,h,kind,col in MK:
        if s_ not in (sd,'B'): continue
        c=tuple(int(255*v) for v in col)+(255,)
        if text is None: (de if kind=='eng' else dp).line([(X(p[0]),Z(p[1])) for p in a],fill=255 if kind=='eng' else c,width=max(1,int(h*PXM)),joint='curve'); continue
        f=ImageFont.truetype(MONO if kind.endswith('m') else FONT,int(h*PXM*1.38)); t=Image.new('L',(int(f.getlength(text))+8,int(h*PXM*2)),0); ImageDraw.Draw(t).text((4,0),text,font=f,fill=255); t=t.crop(t.getbbox()); t=t.resize((max(1,int(t.width*.84)),t.height),Image.LANCZOS); x0,y0=int(X(a)-t.width/2),int(Z(z)-t.height/2)
        if kind.startswith('eng'): en.paste(255,(x0,y0),t)
        else: pa.paste(c,(x0,y0),t)
        if kind=='fill': en.paste(140,(x0,y0),t)
    for k,im in (('e',en),('p',pa)): im.save(f'{OUT}/{NAME}_mk{sd}{k}.png',compress_level=1); q=bpy.data.images.load(f'{OUT}/{NAME}_mk{sd}{k}.png'); q.colorspace_settings.name='Non-Color' if k=='e' else 'sRGB'; q.alpha_mode='CHANNEL_PACKED' if k=='p' else 'STRAIGHT'; mk[sd+k]=q

# ---------- 程序材质 ----------
P={ # 基色, 金属, 粗糙, 磨损强度, 颗粒凹凸, 磨损后露出的颜色（None 为同色变浅）
 'alu':((.040,.041,.044),.45,.46,.62,.10,(.34,.34,.34)),'alu2':((.052,.053,.056),.45,.50,.6,.12,(.36,.36,.36)),
 'park':((.058,.058,.060),.80,.44,.60,.16,(.40,.39,.38)),'steel':((.12,.12,.122),1,.34,.45,.04,(.50,.49,.47)),'blued':((.040,.041,.045),.92,.25,.62,.02,(.42,.41,.40)),
 'nickel':((.46,.45,.43),1,.22,.18,.02,(.62,.61,.59)),'bolt':((.36,.35,.34),1,.26,.25,.02,(.60,.59,.57)),'chrome':((.60,.60,.59),1,.12,.1,0,(.7,.7,.7)),'gold':((.70,.47,.20),1,.27,.2,.02,(.86,.66,.36)),
 'poly':((.026,.027,.028),0,.56,.30,.34,None),'poly2':((.205,.160,.106),0,.58,.30,.34,None),'tan':((.255,.195,.125),0,.60,.30,.34,None),'olive':((.082,.088,.052),0,.60,.30,.34,None),'grey':((.105,.112,.118),0,.55,.30,.34,None),'sand':((.36,.30,.215),0,.6,.3,.34,None),
 'fde':((.225,.172,.112),.15,.52,.62,.12,(.33,.32,.31)),'od':((.078,.084,.052),.15,.52,.62,.12,(.33,.32,.31)),'gray':((.115,.120,.126),.2,.50,.6,.10,(.38,.38,.38)),'white':((.50,.50,.48),.05,.46,.5,.10,(.30,.30,.30)),
 'phbody':((.060,.056,.0515),.22,.47,.58,.14,(.30,.275,.25)),'phdark':((.030,.0295,.029),.10,.54,.40,.20,(.20,.19,.18)),'phgrip':((.040,.0385,.037),0,.62,.20,.60,None),'orange':((.86,.27,.020),0,.40,.04,.02,None),
 'smoke':((.055,.046,.034),0,.24,.20,.04,None),
 'grip':((.024,.024,.025),0,.70,.12,1,None),'gripT':((.175,.135,.088),0,.70,.12,1,None),'gripG':((.072,.077,.046),0,.70,.12,1,None),'rubber':((.018,.018,.019),0,.86,0,.4,None),
 'walnut':((.20,.085,.035),0,.34,.30,.05,None),'check':((.16,.066,.027),0,.44,.25,2,None),'checkP':((.026,.026,.027),0,.58,.15,2,None),
 'bake':((.115,.034,.014),0,.33,.3,.10,None),'accent':((.62,.17,.035),0,.42,.3,.05,None),'red':((.42,.032,.018),0,.42,.05,.08,None),'green':((.10,.75,.22),0,.4,0,0,None),'brass':((.74,.50,.22),1,.25,.1,0,(.8,.6,.3)),'copper':((.72,.36,.20),1,.27,.05,0,(.8,.5,.3)),
 'dark':((.008,.008,.008),0,.7,0,0,None),'glasslens':((.030,.045,.085),0,.05,0,0,None),'glass':((.03,.05,.06),0,.03,0,0,None)}
PHT={'ph_pistol':('service_pistol','service_pistol'),'ph_rifle':('bolt_action_rifle_7_62','bolt_action_rifle_7_62'),'ph_acc':('bolt_action_rifle_7_62','bolt_action_rifle_7_62_accesories')}
for n in PHT: P[n]=((.1,.1,.1),0,.5,0,0,None)
for n,m in mats.items():
    c,me_,ro,we,gr,wc=P[n]; m.use_nodes=True; nt=m.node_tree; N=nt.nodes; K=nt.links; N.clear()
    out=N.new('ShaderNodeOutputMaterial'); b=N.new('ShaderNodeBsdfPrincipled'); K.new(b.outputs[0],out.inputs[0])
    def lk(s,i):
        if isinstance(s,(int,float)): i.default_value=s
        elif isinstance(s,tuple): i.default_value=(*s,1) if len(i.default_value)==4 else s
        else: K.new(s,i)
    def MA(op,a,q=0,cl=False,r=None):
        x=N.new('ShaderNodeMath'); x.operation=op; x.use_clamp=cl; lk(a,x.inputs[0]); lk(q,x.inputs[1]); r is not None and lk(r,x.inputs[2]); return x.outputs[0]
    def VM(op,a,q): x=N.new('ShaderNodeVectorMath'); x.operation=op; lk(a,x.inputs[0]); lk(q,x.inputs[1]); return x.outputs['Value' if op=='DOT_PRODUCT' else 'Vector']
    def mix(a,bc,f): x=N.new('ShaderNodeMix'); x.data_type='RGBA'; lk(a,x.inputs[6]); lk(bc,x.inputs[7]); lk(f,x.inputs[0]); return x.outputs[2]
    def SS(v,a,q): x=N.new('ShaderNodeMapRange'); x.interpolation_type='SMOOTHSTEP'; lk(v,x.inputs[0]); x.inputs[1].default_value=a; x.inputs[2].default_value=q; return x.outputs[0]
    tc=N.new('ShaderNodeTexCoord').outputs['Object']; geo=N.new('ShaderNodeNewGeometry'); TN=geo.outputs['True Normal']; sp=N.new('ShaderNodeSeparateXYZ'); K.new(tc,sp.inputs[0]); sn=N.new('ShaderNodeSeparateXYZ'); K.new(TN,sn.inputs[0])
    def noise(sc,det=4,r=.6,vec=None,dis=0): x=N.new('ShaderNodeTexNoise'); x.inputs['Scale'].default_value=sc; x.inputs['Detail'].default_value=det; x.inputs['Roughness'].default_value=r; x.inputs['Distortion'].default_value=dis; K.new(vec or tc,x.inputs['Vector']); return x.outputs[0]
    # 侧面投影的刻字、漆字
    def side_img(k,flip):
        u=MA('DIVIDE',MA('SUBTRACT',sp.outputs[1],Y0) if not flip else MA('SUBTRACT',Y1,sp.outputs[1]),Y1-Y0); v=MA('DIVIDE',MA('SUBTRACT',sp.outputs[2],Z0),Z1-Z0); cb=N.new('ShaderNodeCombineXYZ'); K.new(u,cb.inputs[0]); K.new(v,cb.inputs[1]); t=N.new('ShaderNodeTexImage'); t.image=mk[k]; t.extension='CLIP'; t.interpolation='Cubic'; K.new(cb.outputs[0],t.inputs[0]); return t
    eng,pa,pc=0,0,None
    if n not in ('dark','glass','glasslens','rubber') and MK:
        R_,L_=SS(sn.outputs[0],.55,.75),SS(MA('MULTIPLY',sn.outputs[0],-1),.55,.75); er,el,pr_,pl=side_img('Re',0),side_img('Le',1),side_img('Rp',0),side_img('Lp',1)
        eng=MA('ADD',MA('MULTIPLY',er.outputs[0],R_),MA('MULTIPLY',el.outputs[0],L_)); pa=MA('ADD',MA('MULTIPLY',pr_.outputs[1],R_),MA('MULTIPLY',pl.outputs[1],L_)); pc=mix(pl.outputs[0],pr_.outputs[0],R_)
    bv=N.new('ShaderNodeBevel'); bv.samples=8; bv.inputs[0].default_value=.0013
    b2=N.new('ShaderNodeBevel'); b2.samples=8; b2.inputs[0].default_value=.0022; edge=MA('MULTIPLY',MA('SUBTRACT',1,VM('DOT_PRODUCT',b2.outputs[0],TN)),7,True)
    ao=N.new('ShaderNodeAmbientOcclusion'); ao.samples=8; ao.inputs['Distance'].default_value=.014; occ=MA('SUBTRACT',1,ao.outputs['AO'],True)
    big=noise(26,5,.62); scr=noise(210,5,.7); strk=noise(1,3,.55,VM('MULTIPLY',tc,(900,26,900)))
    tn=N.new('ShaderNodeAttribute'); tn.attribute_name='tone'; tone=tn.outputs['Fac']; k=MA('ADD',1,MA('MULTIPLY',tone,.13)); vk=N.new('ShaderNodeCombineXYZ'); [K.new(k,i) for i in vk.inputs]
    base=mix(tuple(v*.86 for v in c),tuple(v*1.14 for v in c),big); fine=noise(1500,2,.5)
    if n in ('walnut','check'):
        gr_=noise(1,7,.62,VM('MULTIPLY',tc,(150,7,150)),1.6); ringv=noise(1,3,.5,VM('MULTIPLY',tc,(46,3.2,46)),.8); w=N.new('ShaderNodeMath'); w.operation='PINGPONG'; K.new(MA('MULTIPLY',ringv,9),w.inputs[0]); w.inputs[1].default_value=1; pore=SS(noise(1,2,.5,VM('MULTIPLY',tc,(1300,46,1300))),.58,.70)
        base=mix((.085,.030,.012),(.275,.112,.043),SS(MA('ADD',MA('MULTIPLY',w.outputs[0],.55),MA('MULTIPLY',gr_,.62)),.28,.92)); base=mix(base,(.035,.012,.006),MA('MULTIPLY',pore,.62)); fine=MA('SUBTRACT',1,pore)
    base=VM('MULTIPLY',base,vk.outputs[0])
    if n in PHT:                                                 # 自带贴图的模型：直接读原贴图
        d_,f_=PHT[n]; uvn=N.new('ShaderNodeUVMap'); uvn.uv_map='src'
        def tx(k_,cs): t=N.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(f'{H}/../src/ph/m/{d_}/textures/{f_}_{k_}_2k.jpg',check_existing=True); t.image.colorspace_settings.name=cs; K.new(uvn.outputs[0],t.inputs[0]); return t.outputs[0]
        base=tx('diff','sRGB'); sc=N.new('ShaderNodeSeparateColor'); K.new(tx('arm','Non-Color'),sc.inputs[0]); ro,me_=sc.outputs[1],sc.outputs[2]
    if pc is not None: base=mix(mix(base,pc,MA('MULTIPLY',pa,SS(scr,.30,.42))),VM('MULTIPLY',base,(.45,.45,.45)),eng)
    # 握把：细颗粒；木握把和手枪握片：菱形滚花
    if gr==1: v=N.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value=820; K.new(tc,v.inputs['Vector']); hgt,dist=MA('SUBTRACT',1,v.outputs['Distance']),.00042
    elif gr==2:
        s=lambda e:MA('PINGPONG',MA('MULTIPLY',e,1/.00115),.5); q1=MA('ADD',MA('MULTIPLY',sp.outputs[1],.80),MA('MULTIPLY',sp.outputs[2],.60)); q2=MA('SUBTRACT',MA('MULTIPLY',sp.outputs[1],.80),MA('MULTIPLY',sp.outputs[2],.60)); hgt,dist=MA('MINIMUM',s(q1),s(q2)),.0009
    else: hgt,dist=fine,.00006+.00016*gr
    bp=N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.55 if gr>=1 else .5; bp.inputs['Distance'].default_value=dist; K.new(hgt,bp.inputs['Height']); K.new(bv.outputs[0],bp.inputs['Normal']); nr=bp.outputs[0]
    if n in PHT: nm_=N.new('ShaderNodeNormalMap'); nm_.uv_map='src'; K.new(tx('nor_gl','Non-Color'),nm_.inputs[1]); nr=nm_.outputs[0]
    if pc is not None: be=N.new('ShaderNodeBump'); be.inputs['Strength'].default_value=1; be.inputs['Distance'].default_value=.00035; K.new(MA('SUBTRACT',1,eng),be.inputs['Height']); K.new(nr,be.inputs['Normal']); nr=be.outputs[0]
    # 预览用的近似合成；正式贴图在烘焙后用 numpy 合成同一套公式
    wear=MA('MULTIPLY',SS(MA('MULTIPLY',edge,MA('ADD',.25,MA('MULTIPLY',scr,1.35))),.42,.80),MA('MULTIPLY',SS(big,.38,.60),we),True); streak=MA('MULTIPLY',SS(strk,.66,.74),MA('MULTIPLY',SS(big,.46,.60),.22*(isinstance(me_,(int,float)) and me_>.3)),True)
    col=mix(base,(.016,.014,.012),MA('MULTIPLY',occ,.72)); col=mix(col,wc or tuple(min(1,v*1.9+.02) for v in c),MA('ADD',wear,streak,True))
    rou=MA('ADD',MA('ADD',ro,MA('MULTIPLY',MA('SUBTRACT',big,.5),.34)),MA('MULTIPLY',occ,.30),True); rou=MA('SUBTRACT',rou,MA('MULTIPLY',wear,.12),True); met=MA('MAXIMUM',MA('MULTIPLY',me_,MA('SUBTRACT',1,MA('MULTIPLY',occ,.5))),wear if wc else 0,True)
    K.new(col,b.inputs['Base Color']); lk(rou,b.inputs['Roughness']); lk(met,b.inputs['Metallic']); K.new(nr,b.inputs['Normal'])
    def pack(*q):
        x=N.new('ShaderNodeCombineColor'); [lk(v,x.inputs[i]) for i,v in enumerate(q)]; return x.outputs[0]
    for nm,q in (('S_col',base),('S_noi',pack(big,scr,strk)),('S_par',pack(ro,we,me_)),('S_wc',wc or tuple(min(1,v*1.9+.02) for v in c)),('S_edg',pack(edge,1.0 if wc else 0.0,eng))):
        e=N.new('ShaderNodeEmission'); e.name=nm; lk(q,e.inputs[0])
    e=N.new('ShaderNodeBsdfDiffuse'); e.name='S_nrm'; K.new(nr,e.inputs['Normal'])
    e=N.new('ShaderNodeBsdfDiffuse'); e.name='S_ao'                 # 烘焙遮蔽只看形状：接上整套材质会慢十倍
O=OUT+'/'
if RES:
    from mathutils.bvhtree import BVHTree
    obs=[o for o in final if o.name!='rifle_glass']; gl=[o for o in final if o.name=='rifle_glass']
    # 贴图分配：玩家看得到的面多分一些，藏在里面的面少分
    B=bmesh.new(); [B.from_mesh(o.data) for o in obs]; tree=BVHTree.FromBMesh(B); B.free(); DIRS=[Vector(d).normalized() for d in rng.normal(size=(26,3))]; EYE=Vector((-.13,-.40,.15))
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True); bpy.context.view_layer.objects.active=o; u_=o.data.uv_layers.new(name='UVMap'); o.data.uv_layers.active=o.data.uv_layers['UVMap']; o.data.uv_layers['UVMap'].active_render=True; bpy.ops.object.modifier_apply(modifier='wn')
    # UV operators correct for the aspect of the material's active image (the engraving sheets are 3:1), so make a square one active first
    sq=bpy.data.images.new('sq',RES,RES)
    for m in {m for o in obs for m in o.data.materials if m}:
        nt=m.node_tree; n=nt.nodes.new('ShaderNodeTexImage'); n.name='BK'; n.image=sq
        for q in nt.nodes: q.select=False
        n.select=True; nt.nodes.active=n
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(52),island_margin=0.0,correct_aspect=False); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    for o in obs:
        me=o.data; bm=bmesh.new(); bm.from_mesh(me); uv=bm.loops.layers.uv['UVMap']; seen=set()
        for f in bm.faces:
            if f.index in seen: continue
            st=[f]; seen.add(f.index); isl=[]
            while st:
                q=st.pop(); isl.append(q)
                for lp in q.loops:
                    l2=lp.link_loop_radial_next
                    if l2 is lp or l2.face.index in seen: continue
                    a,b_=lp[uv].uv,lp.link_loop_next[uv].uv; c_,d_=l2[uv].uv,l2.link_loop_next[uv].uv
                    if min((a-d_).length+(b_-c_).length,(a-c_).length+(b_-d_).length)<1e-5: seen.add(l2.face.index); st.append(l2.face)
            w=0; A=0
            for q in sorted(isl,key=lambda q:-q.calc_area())[:6]:
                p=q.calc_center_median()+q.normal*.0002; ar=q.calc_area(); hit=[d for d in DIRS if d.dot(q.normal)>.05]; op=sum(tree.ray_cast(p,d,.5)[0] is None for d in hit)/max(1,len(hit)); v=EYE-p; fc=q.normal.dot(v.normalized()); k=(.42 if op<.02 else .8 if fc<-.1 else 1.0+.55*min(1,.30/max(.12,v.length)))*(1 if op>.12 else .75); w+=k*ar; A+=ar
            k=w/A if A else .5
            c0=isl[0].loops[0][uv].uv.copy()
            for q in isl:
                for l in q.loops: l[uv].uv=c0+(l[uv].uv-c0)*k
        bm.to_mesh(me); bm.free()
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True,scale=True,margin_method='FRACTION',margin=3/RES,shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
    S.render.engine='CYCLES'; S.cycles.use_denoising=False; S.cycles.use_adaptive_sampling=False
    def bake(k,typ,emi=None,sp=SP):
        S.cycles.samples=sp
        im=bpy.data.images.new(k,RES,RES,alpha=False,float_buffer=False); im.colorspace_settings.name='Non-Color' if k not in ('col','wc') else 'sRGB'
        for m in {m for o in obs for m in o.data.materials}:
            nt=m.node_tree; n=nt.nodes.get('BK') or nt.nodes.new('ShaderNodeTexImage'); n.name='BK'; n.image=im
            for x in nt.nodes: x.select=False
            n.select=True; nt.nodes.active=n
            out=[x for x in nt.nodes if x.type=='OUTPUT_MATERIAL'][0]; src=nt.nodes[emi] if emi else [x for x in nt.nodes if x.type=='BSDF_PRINCIPLED'][0]; nt.links.new(src.outputs[0],out.inputs[0])
        bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in obs]; bpy.context.view_layer.objects.active=obs[0]
        t0_=time.time(); bpy.ops.object.bake(type=typ,margin=5,use_clear=True); print('BAKE',k,round(time.time()-t0_),flush=True); a=np.empty(RES*RES*4,np.float32); im.pixels.foreach_get(a); return a.reshape(RES,RES,4)[::-1,:,:3]
    for o in obs:                                                # 烘焙时所有活动部件都在原位，接触处的阴影才对
        pass
    base=bake('col','EMIT','S_col',4); noi=bake('noi','EMIT','S_noi',2); par=bake('par','EMIT','S_par',1); wcl=bake('wc','EMIT','S_wc',1); eg=bake('edg','EMIT','S_edg',max(4,SP//2)); nrm=bake('nrm','NORMAL','S_nrm',6); S.world=bpy.data.worlds.new('w') if not S.world else S.world; S.world.light_settings.distance=.05; ao=bake('ao','AO','S_ao')
    from PIL import ImageFilter
    blur=lambda a,r:np.asarray(Image.fromarray((np.clip(a,0,1)*255).astype('uint8')).filter(ImageFilter.GaussianBlur(r)),np.float32)/255
    lin=lambda a:np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4); srgb=lambda a:np.where(a<=.0031308,a*12.92,1.055*np.clip(a,0,1)**(1/2.4)-.055); ss=lambda v,a,b:(lambda t:t*t*(3-2*t))(np.clip((v-a)/(b-a),0,1)); mx=lambda a,b,f:a*(1-f)+b*f
    base,wcl=lin(base),lin(wcl); big,scr,strk=noi[...,:1],noi[...,1:2],noi[...,2:]; ro,we,me_=par[...,:1],par[...,1:2],par[...,2:]; edge,ism,eng=eg[...,:1],eg[...,1:2],eg[...,2:]
    aob=blur(ao[...,0],RES/2048*1.2)[...,None]; occ=np.clip(1-aob,0,1)
    wear=ss(edge*(.25+scr*1.35),.42,.80)*ss(big,.38,.60)*we; rub=ss(strk,.66,.74)*ss(big,.46,.60)*.22*(isinstance(me_,(int,float)) and me_>.3); wr=np.clip(wear+rub,0,1)*(1-eng)
    col=mx(base,np.array((.016,.014,.012),np.float32),occ**1.3*.72); col=mx(col,wcl,wr); col=srgb(col)
    rou=np.clip(np.clip(ro+(big-.5)*.34+occ*.30+(scr-.5)*.10,0,1)-wear*.12+eng*.2,.05,1); met=np.maximum(me_*(1-occ*.5),wear*ism)
    aoo=.30+.70*aob
    sv=lambda a,n:Image.fromarray((np.clip(a,0,1)*255+.5).astype('uint8')).save(O+n,quality=96)
    sv(col,NAME+'_col.jpg'); sv(np.dstack([aoo[...,0],rou[...,0],met[...,0]]),NAME+'_orm.jpg'); sv(nrm,NAME+'_nrm.jpg')
    m=bpy.data.materials.new('rifle'); m.use_nodes=True; N=m.node_tree.nodes; K=m.node_tree.links; b=N['Principled BSDF']
    def ti(f,cs): i=N.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(O+f); i.image.colorspace_settings.name=cs; return i
    K.new(ti(NAME+'_col.jpg','sRGB').outputs[0],b.inputs['Base Color']); s=N.new('ShaderNodeSeparateColor'); K.new(ti(NAME+'_orm.jpg','Non-Color').outputs[0],s.inputs[0]); K.new(s.outputs[1],b.inputs['Roughness']); K.new(s.outputs[2],b.inputs['Metallic'])
    t=N.new('ShaderNodeNormalMap'); K.new(ti(NAME+'_nrm.jpg','Non-Color').outputs[0],t.inputs[1]); K.new(t.outputs[0],b.inputs['Normal'])
    for o in obs:
        [o.data.uv_layers.remove(o.data.uv_layers[u]) for u in [u.name for u in o.data.uv_layers if u.name!='UVMap']]
        for p in o.data.polygons: p.material_index=0
        o.data.materials.clear(); o.data.materials.append(m)
        for a in [a.name for a in o.data.attributes if a.name=='tone']: o.data.attributes.remove(o.data.attributes[a])
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in obs+gl]
    bpy.ops.export_scene.gltf(filepath=O+NAME+'_raw.glb',use_selection=True,export_format='GLB',export_animations=False,export_yup=True)
else:
    if 'glass' in mats: mats['glass'].node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value=.18
    S.render.engine='CYCLES'; S.cycles.samples=SP or 14; S.cycles.use_denoising=True; S.render.resolution_x=1500; S.render.resolution_y=640; S.view_settings.view_transform='AgX'; S.view_settings.look='AgX - Medium High Contrast'; S.render.image_settings.file_format='JPEG'; S.render.image_settings.quality=93
    w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.42,.45,.50,1); w.node_tree.nodes['Background'].inputs[1].default_value=.75
    ys=[(o.matrix_world@Vector(v)) for o in final for v in o.bound_box]; lo,hi=[min(v.y for v in ys),min(v.z for v in ys)],[max(v.y for v in ys),max(v.z for v in ys)]; mid=Vector((0,(lo[0]+hi[0])/2,(lo[1]+hi[1])/2)); L=max(hi[0]-lo[0],(hi[1]-lo[1])*2.2)
    for sx,sy,sz,e,sc in ((-1,.4,1.6,34,1.6),(1,-.5,1.5,30,1.6),(0,1.6,.5,14,.8),(0,-1.7,.7,12,.8)):
        l=bpy.data.objects.new('a',bpy.data.lights.new('a','AREA')); S.collection.objects.link(l); l.data.energy=e*L*L; l.data.size=sc*L*.8; l.location=mid+Vector((sx,sy,sz))*L; l.rotation_euler=(mid-l.location).to_track_quat('-Z','Y').to_euler()
    c=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); S.collection.objects.link(c); S.camera=c; c.data.clip_start=.005; c.data.lens=62
    if VIEWS=='o':                                                                    # 正交侧视图：1 像素 1 毫米，左边缘是 y=.90，用来量长短
        c.data.type='ORTHO'; c.data.ortho_scale=1.4; S.render.resolution_x=1400; S.render.resolution_y=360; c.location=(-2,.20,-.05); c.rotation_euler=(Vector((0,.20,-.05))-c.location).to_track_quat('-Z','Y').to_euler(); S.render.filepath=f'/home/user/art/shots/{NAME}_o.jpg'; bpy.ops.render.render(write_still=True)
    for tag,d in (VIEWS or {'l':(-1,.16,.16),'r':(1,-.30,.30)}).items() if isinstance(VIEWS,dict) or VIEWS is None else []:
        t=mid if len(d)<4 else Vector(d[4:7]); R=(d[3] if len(d)>3 else 1.80)*L if len(d)<4 else d[3]; c.location=t+Vector(d[:3]).normalized()*R; c.rotation_euler=(t-c.location).to_track_quat('-Z','Y').to_euler(); S.render.filepath=f'/home/user/art/shots/{NAME}_{tag}.jpg'; bpy.ops.render.render(write_still=True)
