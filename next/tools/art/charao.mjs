// 角色顶点环境光遮蔽：node charao.mjs <文件>…  对成品 GLB 逐顶点投 160 条短光线，写进 COLOR_0（其余数据原样保留）
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { meshopt } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'; import * as THREE from 'three'; import { MeshBVH } from 'three-mesh-bvh'; import fs from 'node:fs'
await MeshoptDecoder.ready; await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
const N = 160, DIR = Array.from({ length: N }, (_, i) => { const z = (i + 0.5) / N, r = Math.sqrt(1 - z), t = i * 2.399963; return [Math.cos(t) * r, Math.sin(t) * r, Math.sqrt(z)] })
for (const f of process.argv.slice(2)) {
  const d = await io.read(f), P = [], prims = d.getRoot().listMeshes().flatMap((m) => m.listPrimitives()), a = [0, 0, 0], b = [0, 0, 0]
  const mat = d.getRoot().listNodes().find((n) => n.getSkin())
  const S = Math.hypot(...(d.getRoot().listSkins()[0].getInverseBindMatrices().getElement(0, []).slice(0, 3)))              // 量化后的坐标单位 → 米
  for (const p of prims) { const I = p.getIndices(), v = p.getAttribute('POSITION'); if (/opacity/.test(p.getMaterial().getName())) continue; for (let i = 0; i < I.getCount(); i++) { v.getElement(I.getScalar(i), a); P.push(...a) } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); const bvh = new MeshBVH(g), ray = new THREE.Ray(), n = new THREE.Vector3(), t = new THREE.Vector3(), q = new THREE.Vector3()
  let lo = 1, sum = 0, cnt = 0
  for (const p of prims) {
    const v = p.getAttribute('POSITION'), nn = p.getAttribute('NORMAL'), C = new Uint8Array(v.getCount() * 4).fill(255), key = new Map()
    for (let i = 0; i < v.getCount(); i++) {
      v.getElement(i, a); nn.getElement(i, b); n.fromArray(b).normalize(); t.set(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0).cross(n).normalize(); q.crossVectors(n, t); let o = 0
      for (const e of DIR) {
        ray.origin.fromArray(a).addScaledVector(n, 0.004 / S); ray.direction.set(0, 0, 0).addScaledVector(t, e[0]).addScaledVector(q, e[1]).addScaledVector(n, e[2])
        const h = bvh.raycastFirst(ray, THREE.DoubleSide); if (h) o += Math.max(0, 1 - h.distance * S / 0.35)
      }
      const x = 1 - o / N; C[i * 4] = C[i * 4 + 1] = C[i * 4 + 2] = Math.round(x * 255); lo = Math.min(lo, x); sum += x; cnt++
    }
    const old = p.getAttribute('COLOR_0'); p.setAttribute('COLOR_0', d.createAccessor().setType('VEC4').setNormalized(true).setArray(C).setBuffer(d.getRoot().listBuffers()[0])); old?.dispose()
  }
  const size = fs.statSync(f).size; await io.write(f, d); console.log(f.split('/').pop(), 'unit', S.toFixed(3), 'min', lo.toFixed(2), 'mean', (sum / cnt).toFixed(2), size, fs.statSync(f).size)
}
