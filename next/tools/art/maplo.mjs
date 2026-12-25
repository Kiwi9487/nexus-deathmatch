// 低档画质（手机）用的简模：node maplo.mjs <名字>…；读 map.glb，合并后按误差减面，写 map.lo.glb
import fs from 'node:fs'
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dequantize, weld, simplify, meshopt } from '@gltf-transform/functions'; import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer'
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready])
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder }), POOL = '/home/user/nexus-deathmatch/public/next/map'
for (const id of process.argv.slice(2)) {
  const d = await io.read(`${POOL}/${id}/map.glb`), count = () => d.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((k, p) => k + p.getIndices().getCount() / 3, 0), 0), a = count()
  await d.transform(dequantize(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.3, error: 0.0006, lockBorder: false }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 14, quantizeColor: 8 }))
  const f = `${POOL}/${id}/map.lo.glb`; await io.write(f, d); console.log(id, a, '→', count(), (fs.statSync(f).size / 1e6).toFixed(1) + 'MB')
}
