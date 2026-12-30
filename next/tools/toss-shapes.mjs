/* 丢在地上的东西用什么外形去碰撞：从第三人称模型取凸出来的点，写进 next/core/toss-shapes.js。
 * 枪的模型换了、放大了、加了新枪，都要重跑：node next/tools/toss-shapes.mjs。test/toss.mjs 会检查对不对得上。 */
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { WEAPONS } from '../core/weapons.js'

globalThis.self ||= globalThis
/* node 里解不了贴图，只要几何：把材质和贴图从文件里拿掉再解析 */
function bare(buf) {
  const n = buf.readUInt32LE(12), J = JSON.parse(buf.subarray(20, 20 + n)); for (const k of ['materials', 'textures', 'images', 'samplers']) delete J[k]; for (const m of J.meshes) for (const p of m.primitives) delete p.material
  const t = Buffer.from(JSON.stringify(J).padEnd(n, ' ')), out = Buffer.concat([buf.subarray(0, 20), t, buf.subarray(20 + n)]); return out.buffer.slice(out.byteOffset, out.byteOffset + out.length)
}
export async function vertices(id) {
  const buf = fs.readFileSync(new URL(`../../public/next/gun/${id}.tp.glb`, import.meta.url)), g = await new Promise((ok, no) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(bare(buf), '', ok, no)), T = []
  g.scene.updateMatrixWorld(true)
  g.scene.traverse((o) => { if (!o.isMesh || o.name === 'rifle_glass') return; const P = o.geometry.attributes.position, I = o.geometry.index, v = o.position.clone(); for (let i = 0; i < (I ? I.count : P.count); i++) { v.fromBufferAttribute(P, I ? I.getX(i) : i).applyMatrix4(o.matrixWorld); T.push([v.x, v.y, v.z]) } })
  return T
}
const G = 0.008      // 碰撞点的半径，点往里收这么多
export function shape(T) {
  // 重心按面积算
  let A = 0; const o = [0, 0, 0]
  for (let i = 0; i < T.length; i += 3) { const [a, b, c] = [T[i], T[i + 1], T[i + 2]], u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]), s = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]); A += s; for (let k = 0; k < 3; k++) o[k] += s * (a[k] + b[k] + c[k]) / 3 }
  for (let k = 0; k < 3; k++) o[k] /= A
  const lo = [0, 1, 2].map((k) => Math.min(...T.map((v) => v[k]))), hi = [0, 1, 2].map((k) => Math.max(...T.map((v) => v[k]))), size = hi.map((v, k) => v - lo[k])
  const P = [], raw = [], far = (L, d) => L.reduce((m, v) => (v[0] * d[0] + v[1] * d[1] + v[2] * d[2] > m[0] * d[0] + m[1] * d[1] + m[2] * d[2] ? v : m))
  const put = (v, d, gap = 0.02) => { const l = Math.hypot(...d); if (raw.some((p) => Math.hypot(...p.map((x, k) => x - v[k])) < gap)) return; raw.push(v); P.push(v.map((x, k) => x - d[k] / l * G)) }
  // 整体最外面的点决定躺在地上的姿势：方向按长宽高拉匀，又扁又长的枪两侧才取得到够多的点
  for (let i = 0; i < 90; i++) { const y = 1 - (i + 0.5) / 45, r = Math.sqrt(1 - y * y), a = i * 2.39996, n = [y / size[0], Math.cos(a) * r / size[1], Math.sin(a) * r / size[2]]; put(far(T, n), n) }
  // 再沿枪身每 14 厘米取一圈，窄的栏杆、箱角才不会从中间穿过去
  const z0 = Math.min(...T.map((v) => v[2])), z1 = Math.max(...T.map((v) => v[2])), N = Math.max(2, Math.round((z1 - z0) / 0.14))
  for (let i = 0; i < N; i++) { const a = z0 + (z1 - z0) * i / N, L = T.filter((v) => v[2] >= a - 1e-6 && v[2] <= a + (z1 - z0) / N + 1e-6); if (L.length) for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]]) put(far(L, d), d, 0.045) }
  const r = (v) => +v.toFixed(4)
  return { o: o.map(r), size: size.map(r), pts: P.map((p) => p.map(r)) }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = {}; for (const id in WEAPONS) if (WEAPONS[id].mag) out[id] = shape(await vertices(id))
  // 炸弹是代码搭的（client/props.js）：一个 30 × 9.6 × 20 厘米的扁盒子，键盘凸出来一点
  out.c4 = { o: [0, -0.008, 0], size: [0.3, 0.096, 0.206], pts: [-1, 1].flatMap((x) => [-1, 1].flatMap((z) => [[x * 0.141, -0.035, z * 0.091], [x * 0.127, 0.028, z * 0.086], [x * 0.052 - 0.004, 0.046, z * 0.040 + 0.008]])) }
  fs.writeFileSync(new URL('../core/toss-shapes.js', import.meta.url), `/* 由 next/tools/toss-shapes.mjs 生成，不要手改：丢在地上的枪和炸弹的碰撞外形，枪本地坐标（米）。\n * o 重心，size 长宽高，pts 外形上凸出来的点（半径 ${G} 米的小球） */\nexport const GRAIN = ${G}\nexport const SHAPES = {\n${Object.entries(out).map(([k, s]) => `  ${k}: ${JSON.stringify(s)},\n`).join('')}}\n`)
  for (const k in out) console.log(k, out[k].size.join(' × '), out[k].pts.length, '点')
}
