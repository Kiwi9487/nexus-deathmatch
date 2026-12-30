"""python3 vistabake.py <地图> [采样]：给远景烘光照。红绿蓝是天光和反弹光，另一张是阳光照到多少（含影子）。
→ out/vista_<地图>_lm.npz；接着 node vista.mjs <地图> 打包"""
import bpy,sys,json,math,time,re
import numpy as np
from mathutils import Matrix,Vector
sys.path.insert(0,__file__.rsplit('/',1)[0]); from vistatex import LAYERS,OUT as VT
from PIL import Image
OUT='/home/user/art/out'; REPO='/home/user/nexus-deathmatch'; PH='/home/user/art/src/ph'; NAME=sys.argv[1]; J=json.load(open(f'{OUT}/vista_{NAME}.json')); RES=J['size']; SPP=int(sys.argv[2]) if len(sys.argv)>2 else J['spp']
src=open(f'{REPO}/next/core/maps/{NAME}.js').read(); view=json.loads(re.search(r'view: (\{.*\}),',src).group(1)); W,D=json.loads(re.search(r'size: (\[.*?\])',src).group(1)); COLS=[json.loads(l.strip().rstrip(',')) for l in src[src.index('colliders: ['):].splitlines()[1:] if l.strip().startswith('{')]
HDR=dict(harbor='qwantani_late_afternoon_puresky',oldtown='belfast_sunset_puresky',yard='kloofendal_48d_partly_cloudy_puresky')[NAME]
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; Z=np.load(f'{OUT}/vista_{NAME}.npz')
avg={}
for k in LAYERS: a=np.asarray(Image.open(f'{VT}/{k}_c.png').convert('RGB')).astype(np.float32)/255; m=np.asarray(Image.open(f'{VT}/{k}_m.png').convert('L')).astype(np.float32)/255; avg[k]=((a**2.2).mean((0,1)),float((1-np.abs(m-.5)*2).clip(0,1).mean()))
A=np.array([avg[k][0] for k in LAYERS]); TW=np.array([avg[k][1] for k in LAYERS])
def mesh(P,I,name,L=None,C=None,N=None):
    me=bpy.data.meshes.new(name); me.vertices.add(len(P)); me.vertices.foreach_set('co',P.astype(np.float32).ravel()); me.loops.add(len(I)*3); me.loops.foreach_set('vertex_index',I.astype(np.int32).ravel()); me.polygons.add(len(I)); me.polygons.foreach_set('loop_start',np.arange(0,len(I)*3,3,dtype=np.int32)); me.update(calc_edges=True)
    if L is not None: u=me.uv_layers.new(name='lm'); u.data.foreach_set('uv',L[I.ravel()].astype(np.float32).ravel())
    if C is not None: c=me.color_attributes.new('alb','FLOAT_COLOR','POINT'); c.data.foreach_set('color',C.astype(np.float32).ravel())
    if N is not None: me.normals_split_custom_set_from_vertices(N.astype(np.float32).tolist())
    o=bpy.data.objects.new(name,me); S.collection.objects.link(o); return o
def mat(name,attr=None,col=(.4,.4,.4)):
    m=bpy.data.materials.new(name); m.use_nodes=True; N=m.node_tree.nodes; b=N['Principled BSDF']; b.inputs['Roughness'].default_value=1; b.inputs['Base Color'].default_value=(*col,1); b.inputs['Specular IOR Level'].default_value=0
    if attr: a=N.new('ShaderNodeAttribute'); a.attribute_name=attr; m.node_tree.links.new(a.outputs[0],b.inputs['Base Color'])
    return m
g=[k for k in ('far','near') if f'{k}_P' in Z]; P=[];I=[];L=[];C=[];N=[];n=0
for k in g:
    c=Z[f'{k}_C']; i=np.round(c[:,3]*255).astype(int); t=TW[i][:,None]; al=A[i]*(1-t+t*c[:,:3]); C.append(np.c_[al,np.ones(len(al))]); P.append(Z[f'{k}_P']); L.append(Z[f'{k}_L']); N.append(Z[f'{k}_N']); I.append(Z[f'{k}_I']+n); n+=len(c)
ob=mesh(np.concatenate(P),np.concatenate(I),'V',np.concatenate(L),np.concatenate(C),np.concatenate(N)); ob.data.materials.append(mat('v','alb'))
# 树当成小椭球挡光；可玩的地图用碰撞盒代替；海面反一点蓝光
T=Z['tree']; TP=[];TI=[];k=0; LW=np.array(list(LAYERS.values()))
for t in T:
    w,h=LW[int(t[0])]*t[4]; c=t[1:4]+np.array([0,0,h*.6]); r=np.array([w*.36,w*.36,h*.40]); v=np.array([(1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1)]); TP.append(c+v*r); TI+=[[k+a for a in f] for f in ((0,2,4),(2,1,4),(1,3,4),(3,0,4),(2,0,5),(1,2,5),(3,1,5),(0,3,5))]; k+=6
if len(T): mesh(np.concatenate(TP),np.array(TI),'T').data.materials.append(mat('t',col=(.05,.07,.03)))
BP=[];BI=[];k=0
for b in COLS:
    if b['mat']=='rail': continue
    y=b.get('yaw',0); c,s=math.cos(y),math.sin(y); h=b['h']; BP.append(np.array([(b['c'][0]+c*x*h[0]-s*q*h[1],b['c'][1]+s*x*h[0]+c*q*h[1],b['c'][2]+z*h[2]) for z in (-1,1) for x,q in ((-1,-1),(1,-1),(1,1),(-1,1))])); BI+=[[k+a for a in f] for f in ((0,1,5),(0,5,4),(1,2,6),(1,6,5),(2,3,7),(2,7,6),(3,0,4),(3,4,7),(4,5,6),(4,6,7))]; k+=8
mesh(np.concatenate(BP),np.array(BI),'B').data.materials.append(mat('b',col=(.3,.28,.25))); sz=dict(harbor=-2.45,oldtown=-12.05,yard=-.2)[NAME]
mesh(np.array([(-900,-900,sz),(900,-900,sz),(900,900,sz),(-900,900,sz)],float),np.array([(0,1,2),(0,2,3)]),'sea').data.materials.append(mat('s',col=(.05,.09,.11)))
sd=view['sunDir']; sd=Vector((sd[0],-sd[2],sd[1])); l=bpy.data.objects.new('sun',bpy.data.lights.new('sun','SUN')); l.data.energy=1; l.data.angle=math.radians(.6); l.rotation_euler=(-sd).to_track_quat('-Z','Y').to_euler(); S.collection.objects.link(l)
w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; nt=w.node_tree; e=nt.nodes.new('ShaderNodeTexEnvironment'); e.image=bpy.data.images.load(f'{PH}/h/{HDR}_1k.hdr'); mp=nt.nodes.new('ShaderNodeMapping'); tc=nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(tc.outputs[0],mp.inputs[0]); nt.links.new(mp.outputs[0],e.inputs[0]); mp.inputs['Rotation'].default_value=(0,0,view['sky'][2]+math.pi); 
cl=nt.nodes.new('ShaderNodeMix'); cl.data_type='RGBA'; cl.blend_type='DARKEN'; cl.inputs[0].default_value=1; cl.inputs[7].default_value=(view['sky'][1],)*3+(1,); nt.links.new(e.outputs[0],cl.inputs[6]); bg=nt.nodes['Background']; nt.links.new(cl.outputs[2],bg.inputs[0])
S.render.engine='CYCLES'; c=S.cycles; c.use_denoising=False; c.max_bounces=3; c.diffuse_bounces=3; c.glossy_bounces=0; c.use_adaptive_sampling=False; c.sample_clamp_indirect=6; im=bpy.data.images.new('BK',RES,RES,float_buffer=True,alpha=False)
nd=ob.data.materials[0].node_tree; q=nd.nodes.new('ShaderNodeTexImage'); q.image=im; nd.nodes.active=q; bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active=ob
def run(f,spp,sun,sky):
    l.data.energy=sun; l.hide_render=not sun; bg.inputs[1].default_value=sky; c.samples=spp; t=time.time(); bpy.ops.object.bake(type='DIFFUSE',pass_filter=f,use_clear=True,margin=2,margin_type='EXTEND',target='IMAGE_TEXTURES'); a=np.empty(RES*RES*4,np.float32); im.pixels.foreach_get(a); print(f,round(time.time()-t,1),flush=True); return a.reshape(RES,RES,4)[:,:,:3].copy()
s=view['sun']; l.data.color=(1,1,1); vis=run({'DIRECT'},max(6,SPP//5),1,0)[...,0]*math.pi; sky=run({'DIRECT'},SPP,0,view['sky'][0]); l.data.color=s[1:]; ind=run({'INDIRECT'},SPP,s[0],view['sky'][0])
np.savez(f'{OUT}/vista_{NAME}_lm.npz',vis=vis.astype(np.float16),e=(sky+ind).astype(np.float16)); print('done',vis.max(),np.percentile(sky+ind,[5,50,95]))
