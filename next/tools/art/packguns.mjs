// node packguns.mjs id... ：把 <id>_raw.glb 压成 fp（hi/lo）与第三人称 tp
import fs from 'node:fs'; import sharp from 'sharp'; import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { weld, meshopt, prune, textureCompress, simplify, flatten, join, dedup } from '@gltf-transform/functions'; import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'; await MeshoptEncoder.ready; await MeshoptSimplifier.ready
const OUT = '/home/user/nexus-deathmatch/public/next/gun/'; fs.mkdirSync(OUT, { recursive: true })
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
for (const id of process.argv.slice(2)) for (const t of ['hi', 'lo', 'tp']) {
  const d = await io.read(`/home/user/art/out/${id === 'nx4' ? 'rifle' : id}_raw.glb`), r = d.getRoot(), N = t === 'hi' ? 2048 : t === 'lo' ? 1024 : 512
  for (const m of r.listMeshes()) for (const p of m.listPrimitives()) { p.setAttribute('COLOR_0', null); p.setAttribute('COLOR_1', null) }
  const go = (re, s, q) => textureCompress({ encoder: sharp, targetFormat: 'webp', slots: re, resize: [s, s], quality: q, effort: 5 })
  const tp = t === 'tp'
  if (tp) for (const n of r.listNodes()) if (n.getName() === 'rifle_glass') n.dispose()
  await d.transform(prune(), dedup(), ...(tp ? [flatten(), join()] : []), weld(), ...(tp ? [simplify({ simplifier: MeshoptSimplifier, ratio: 0.3, error: 0.004 })] : []),
    go(/baseColor|normal/, N, tp ? 72 : 84), go(/occlusion|metallicRoughness/, N / 2, 78), prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }))
  if (tp) r.listNodes().forEach((n) => { if (n.getMesh()) n.setName('rifle_body') })
  await io.write(`${OUT}${id}.${t}.glb`, d); let tri = 0; for (const m of r.listMeshes()) for (const p of m.listPrimitives()) tri += p.getIndices().getCount() / 3
  console.log(id, t, (fs.statSync(`${OUT}${id}.${t}.glb`).size / 1e3).toFixed(0) + 'KB', tri + 'tri', r.listMeshes().length + 'mesh')
}
