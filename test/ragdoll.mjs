/* 倒地测试：布娃娃在每张图上反复倒下，查穿墙、穿地、关节脱开、停不下来。不需要浏览器。node test/ragdoll.mjs [每张图次数] [地图] */
import assert from 'node:assert/strict'
import { Ragdoll, blow } from '../next/core/ragdoll.js'
import { createWorld } from '../next/core/world.js'
import { MAPS } from '../next/core/maps/index.js'
import { DUEL_MAPS } from '../next/core/maps/duel.js'
import { BOMB_MAPS } from '../next/core/maps/bomb.js'

// 人物骨架站直时各关节的位置（米），和 character.js 里的模型一致
const REST = {Pelvis:[0,0.895,0],Spine:[0,1.015,-0.002],Spine1:[0,1.169,-0.009],Spine2:[0,1.321,-0.02],Neck:[0,1.521,-0.012],Head:[0,1.587,0.008],LUpperArm:[0.22,1.426,-0.025],LForearm:[0.426,1.228,-0.019],LHand:[0.597,1.043,0.081],LThigh:[0.088,0.895,0],LCalf:[0.11,0.479,0.017],LFoot:[0.118,0.066,-0.015],LToe0:[0.152,-0.033,0.119],RUpperArm:[-0.22,1.426,-0.025],RForearm:[-0.426,1.228,-0.019],RHand:[-0.597,1.043,0.081],RThigh:[-0.088,0.895,0],RCalf:[-0.11,0.479,0.017],RFoot:[-0.118,0.066,-0.015],RToe0:[-0.152,-0.033,0.119]}
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pct = (a, p) => a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) * p)]
const N = +(process.argv[2] || 60), only = process.argv[3], CLS = ['rifle', 'shotgun', 'sniper', 'sidearm', 'melee'], ZONE = ['body', 'head', 'legs', 'body']
const push = {}
for (const [id, map] of Object.entries({ ...MAPS, ...BOMB_MAPS, ...DUEL_MAPS })) {
  if (only && id !== only) continue
  const W = createWorld(map), [sx, sz] = W.size, deep = [], gap = [], rest = []; let n = 0, ms = 0, live = 0
  while (n < N) {
    const x = (rnd() - 0.5) * sx, z = (rnd() - 0.5) * sz, y = W.groundAt(x, z, rnd() < 0.3 ? 6 : 2.5, 0.2); if (y < -3 || W.blocked(x, z, y + 0.45, y + 1.75, 0.33)) continue
    const cls = CLS[n % 5], zone = ZONE[(n >> 2) % 4], yaw = rnd() * 6.28, q = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], c = Math.cos(yaw), s = Math.sin(yaw), a = rnd() * 6.28, v = rnd() * 5, da = rnd() * 6.28; n++
    const pose = (k) => { const p = REST[k]; return { p: [x + p[0] * c + p[2] * s, y + p[1] + 0.04, z - p[0] * s + p[2] * c], q: [...q] } }
    const r = new Ragdoll(W, REST, pose, [Math.cos(a) * v, 0, Math.sin(a) * v], rnd), at = pose(zone === 'head' ? 'Head' : zone === 'legs' ? 'LCalf' : 'Spine2').p
    r.arm({ p: pose('RHand').p, q, box: [[-0.03, -0.2, -0.5], [0.03, 0.1, 0.35]] }); r.hit(at, [Math.cos(da), -0.05, Math.sin(da)], blow({ cls, zone, dist: 8 })); let t = 0, g = 0; const p0 = r.joint('pel')
    for (; t < 600; t++) { const t0 = performance.now(), on = r.step(1 / 60); ms += performance.now() - t0; if (!on) break; live++; if (t % 6 === 0) g = Math.max(g, r.check().gap) }
    const k = r.check(), pel = r.joint('pel'), where = `${id} 第 ${n} 次 ${cls}/${zone} @${[x, y, z].map((v) => v.toFixed(1))}`
    assert.ok(r.list.every((b) => Number.isFinite(b.x + b.y + b.z)), `算飞了 ${where}`); assert.ok(k.deep < 0.03, `停在墙或地里 ${k.deep.toFixed(3)} 米（${k.where}） ${where}`); assert.ok(g < 0.08, `关节拉开 ${g.toFixed(3)} 米 ${where}`); assert.ok(t < 540, `9 秒还没停 ${where}`)
    deep.push(k.deep); gap.push(g); rest.push(t / 60); if (id !== 'snow' && zone === 'body' && v < 2.5) (push[cls] ||= []).push(Math.hypot(pel[0] - p0[0], pel[2] - p0[2]))
  }
  console.log(`✅ ${id}：倒 ${N} 次，最深 ${(Math.max(...deep) * 100).toFixed(1)} 厘米，关节最多拉开 ${(Math.max(...gap) * 100).toFixed(1)} 厘米，停稳中位 ${pct(rest, 0.5).toFixed(1)} 秒，每帧 ${(ms / live).toFixed(2)} 毫秒`)
}
console.log('   打在身上时推开的距离（中位，米）', Object.entries(push).map(([k, v]) => `${k} ${pct(v, 0.5).toFixed(2)}`).join('  '))
