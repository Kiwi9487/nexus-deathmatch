// 远景打包：node vista.mjs <地图>（先跑 vista_<地图>.py 和 vistabake.py）→ public/next/map/<地图>/vista.glb、vista.lm.webp、vista.sun.webp
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import sharp from 'sharp'
import { Document, NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { weld, meshopt } from '@gltf-transform/functions'; import { MeshoptEncoder } from 'meshoptimizer'
const ID = process.argv[2], A = '/home/user/art/out/', T = `${A}vp_${ID}/`, OUT = `/home/user/nexus-deathmatch/public/next/map/${ID}/`, SIZE = /size: (\[.*?\])/.exec(fs.readFileSync(`/home/user/nexus-deathmatch/next/core/maps/${ID}.js`, 'utf8'))[1]; fs.mkdirSync(T, { recursive: true })
execFileSync('python3', ['-c', `
import numpy as np,json,sys
from scipy.ndimage import median_filter,gaussian_filter
A,ID,T=sys.argv[1:4]; Z=np.load(A+'vista_'+ID+'.npz'); info={}
up=lambda a: np.stack([a[:,0],a[:,2],-a[:,1]],1)      # Blender 是 z 朝上，换成 y 朝上
def put(n,a,t): a.astype(t).tofile(T+n+'.bin'); info[n]=len(a)
CX,CY=np.array(json.loads(sys.argv[4]))/2; SEC=8
def sector(p): return np.floor((np.arctan2(p[:,1]-CY,p[:,0]-CX)/(2*np.pi)+.5)*SEC).astype(int)%SEC
def part(g,k,I):      # 按方位切成八块，转身时看不到的那几块整块跳过
    u,I=np.unique(I,return_inverse=True); I=I.reshape(-1,3); n=g+str(k)
    put(n+'_P',up(Z[g+'_P'][u]),'<f4'); put(n+'_N',up(Z[g+'_N'][u]),'<f4'); put(n+'_U',Z[g+'_UV'][u],'<f4'); put(n+'_L',Z[g+'_L'][u],'<f4'); put(n+'_C',np.round(Z[g+'_C'][u]*255),'u1'); put(n+'_I',I,'<u4')
if 'near_P' in Z: part('near',0,Z['near_I'])
I=Z['far_I']; q=sector(Z['far_P'][I].mean(1))
for k in range(SEC): part('far',k,I[q==k])
T_=Z['tree']; q=sector(T_[:,1:4]) if len(T_) else []
for k in range(SEC):
    t=T_[q==k] if len(T_) else T_; n=len(t)
    if not n: continue
    P=np.repeat(t[:,1:4],4,0); U=np.tile(np.array([(0,0),(1,0),(1,1),(0,1)],float),(n,1)); L=np.stack([np.repeat(t[:,4]/4,4),np.repeat(t[:,8],4)],1); C=np.repeat(np.c_[np.clip(t[:,5:8]*.8,0,1)*255,t[:,0]],4,0); I=(np.arange(n)[:,None]*4+np.array([0,1,2,0,2,3])).reshape(-1); N='tree'+str(k)
    put(N+'_P',up(P),'<f4'); put(N+'_N',np.tile([0.,0.,1.],(n*4,1)),'<f4'); put(N+'_U',U,'<f4'); put(N+'_L',L,'<f4'); put(N+'_C',np.round(C),'u1'); put(N+'_I',I.reshape(-1,3),'<u4')
B=np.load(A+'vista_'+ID+'_lm.npz'); e=B['e'].astype(np.float32); v=B['vis'].astype(np.float32); R=e.shape[0]
for c in range(3): m=median_filter(e[...,c],3); e[...,c]=m
info['res']=R; e=np.sqrt(np.clip(e/3,0,1)); (e*255+.5).astype('u1').tofile(T+'lm.bin'); (np.clip(v,0,1)*255+.5).astype('u1').tofile(T+'sun.bin'); json.dump(info,open(T+'info.json','w'))
`, A, ID, T, SIZE], { stdio: 'inherit' })
const info = JSON.parse(fs.readFileSync(T + 'info.json')), rd = (n, K) => { const b = fs.readFileSync(T + n + '.bin'); return new K(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)) }
await MeshoptEncoder.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }), d = new Document(), buf = d.createBuffer(), scene = d.createScene()
const mats = {}
for (const g of Object.keys(info).filter((k) => k.endsWith('_P')).map((k) => k.slice(0, -2))) {
  const kind = g.replace(/\d+$/, '')
  const acc = (n, t, K, nz) => { const a = d.createAccessor().setType(t).setArray(rd(`${g}_${n}`, K)).setBuffer(buf); if (nz) a.setNormalized(true); return a }
  const p = d.createPrimitive().setIndices(acc('I', 'SCALAR', Uint32Array)).setAttribute('POSITION', acc('P', 'VEC3', Float32Array)).setAttribute('NORMAL', acc('N', 'VEC3', Float32Array)).setAttribute('TEXCOORD_0', acc('U', 'VEC2', Float32Array)).setAttribute('TEXCOORD_1', acc('L', 'VEC2', Float32Array)).setAttribute('COLOR_0', acc('C', 'VEC4', Uint8Array, true)).setMaterial(mats[kind] ||= d.createMaterial(kind))
  scene.addChild(d.createNode(g).setMesh(d.createMesh(g).addPrimitive(p)))
}
await d.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 14, quantizeColor: 8 }))
await io.write(OUT + 'vista.glb', d); const kb = (f) => (fs.statSync(OUT + f).size / 1024 | 0) + 'KB'
const R = info.res; for (const [n, c, q] of [['lm', 3, 82], ['sun', 1, 80]]) await sharp(rd(n, Uint8Array), { raw: { width: R, height: R, channels: c } }).webp({ quality: q, effort: 5 }).toFile(OUT + `vista.${n}.webp`)
console.log(ID, kb('vista.glb'), kb('vista.lm.webp'), kb('vista.sun.webp'))
