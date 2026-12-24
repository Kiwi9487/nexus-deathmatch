// 只重做几何（贴图已处理）：供重新烘焙后快速更新
import fs from 'node:fs'; import { NodeIO, PropertyType } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { weld, meshopt, prune, unpartition } from '@gltf-transform/functions'; import { MeshoptEncoder } from 'meshoptimizer'
const OUT='/home/user/nexus-deathmatch/public/next/map'; await MeshoptEncoder.ready
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder})
const d=await io.read('/home/user/art/out/map_raw.glb'), root=d.getRoot()
for(const m of root.listMaterials()){m.setBaseColorTexture(null).setNormalTexture(null).setMetallicRoughnessTexture(null).setEmissiveTexture(null); m.listExtensions().forEach(e=>m.setExtension(e.extensionName,null))}
for(const t of root.listTextures()) t.dispose(); for(const x of root.listExtensionsUsed()) x.dispose()
await d.transform(weld(),prune({keepAttributes:true,propertyTypes:[PropertyType.ACCESSOR,PropertyType.TEXTURE]}),meshopt({encoder:MeshoptEncoder,level:'high',quantizePosition:16,quantizeNormal:10,quantizeTexcoord:14,quantizeColor:8}),unpartition())
await io.write(OUT+'/map.glb',d)
let v=0; for(const m of root.listMeshes())for(const p of m.listPrimitives()){v+=p.getAttribute('POSITION').getCount()}
for(const m of root.listMeshes()){const p=m.listPrimitives()[0]; console.log(m.getName(),p.listSemantics().map(s=>s+':'+p.getAttribute(s).getComponentType()+(p.getAttribute(s).getNormalized()?'n':'')).join())}
console.log((fs.statSync(OUT+'/map.glb').size/1e6).toFixed(1),'MB verts',v)
