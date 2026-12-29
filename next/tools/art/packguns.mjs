// node packguns.mjs id... ：把 <id>_raw.glb 压成 fp（hi/lo）与第三人称 tp
import fs from 'node:fs'; import sharp from 'sharp'; import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { weld, meshopt, prune, textureCompress, simplify, flatten, join, dedup } from '@gltf-transform/functions'; import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'; await MeshoptEncoder.ready; await MeshoptSimplifier.ready
const Loose = { ...MeshoptSimplifier, simplify: (i, p, n, c, e, f = []) => MeshoptSimplifier.simplify(i, p, n, c, e, [...f, 'Prune']) }      // 第三人称：螺丝一类的小零件整个去掉
const OUT = '/home/user/nexus-deathmatch/public/next/gun/'; fs.mkdirSync(OUT, { recursive: true })
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
const TURN = /spin|drum/                                  // 机枪会转的部件：第三人称也单独留着
const tris = (d) => { let n = 0; for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) n += p.getIndices().getCount() / 3; return n }
for (const id of process.argv.slice(2)) for (const t of (process.env.T || 'hi,lo,tp').split(',')) {
  const d = await io.read(`/home/user/art/out/${id}_raw.glb`), r = d.getRoot(), N = t === 'hi' ? 2048 : t === 'lo' ? 1024 : 512
  for (const m of r.listMeshes()) for (const p of m.listPrimitives()) { p.setAttribute('COLOR_0', null); p.setAttribute('COLOR_1', null) }
  const go = (re, s, q) => textureCompress({ encoder: sharp, targetFormat: 'webp', slots: re, resize: [s, s], quality: q, effort: 5 })
  const tp = t === 'tp'
  if (tp) for (const n of r.listNodes()) if (n.getName() === 'rifle_glass') n.dispose()
  // 手机和低画质用减面的模型；第三人称离得远，减得更多
  await d.transform(prune(), dedup(), ...(tp ? [flatten(), join({ filter: (n) => !TURN.test(n.getName()) })] : []), weld(), ...(t === 'hi' ? [] : [simplify({ simplifier: tp ? Loose : MeshoptSimplifier, ratio: tp ? (id === 'knife' ? 0.3 : Math.min(0.14, 6000 / tris(d))) : 0.5, error: tp ? 0.03 : 0.0015 })]),
    go(/baseColor|normal/, N, tp ? 62 : 86), go(/occlusion|metallicRoughness/, t === 'hi' ? 1536 : N / 2, 80), prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 13 }))
  if (tp) r.listNodes().forEach((n) => { if (n.getMesh() && !TURN.test(n.getName())) n.setName('rifle_body') })
  await io.write(`${OUT}${id}.${t}.glb`, d); let tri = 0; for (const m of r.listMeshes()) for (const p of m.listPrimitives()) tri += p.getIndices().getCount() / 3
  console.log(id, t, (fs.statSync(`${OUT}${id}.${t}.glb`).size / 1e3).toFixed(0) + 'KB', Math.round(tri) + 'tri', r.listMeshes().length + 'mesh')
}
