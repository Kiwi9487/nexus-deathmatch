/* 机枪的两件事：开火前先转起来的部件（ANVIL 的六根转管、ROLLER 的弹鼓），打久了枪管发红。第一人称和第三人称共用。
 * 转多快由规则里的 spin（开转进度）和 rev（射速升到几成）决定，见 core/sim.js；哪个部件转、枪管从哪到哪会红，写在 arsenal.js 的 LOOK 里：
 *   whirl: { part, axis, at: 轴心, rate: 全速时每秒几圈 }，hot: [靠近枪身的一端 z, 枪口 z, 半径, 轴线的 y] */
import * as THREE from 'three'
import { clamp, damp } from '../core/math.js'

const Q = new THREE.Quaternion(), C = new THREE.Vector3(), A = new THREE.Vector3()

/* 转子：松手后靠惯性慢慢停。返回当前转速（0 到 1），声音和抖动都用它 */
export class Rotor {
  constructor() { this.a = 0; this.v = 0 }
  step(dt, spin = 0, rev = 0) { const to = spin > 0 ? spin * (0.55 + 0.45 * rev) : 0; this.v = damp(this.v, to, to > this.v ? 16 : 2.6, dt); if (this.v < 0.004 && !to) this.v = 0; return this.v }
  /* 把部件转到位。part 是套着网格的空节点 */
  turn(part, W, dt) {
    this.a = (this.a + this.v * W.rate * Math.PI * 2 * dt) % (Math.PI * 2); if (!part) return
    part.quaternion.copy(Q.setFromAxisAngle(A.set(...W.axis), this.a)); C.set(...W.at); part.position.copy(C).sub(C.clone().applyQuaternion(Q))
  }
}

/* 枪管受热后的颜色。node 是网格自己的还原变换（压缩过的顶点要先还原到枪身坐标），heat 是共用的 uniform：0 不热，1 过热 */
export function hotBarrel(mat, node, hot, heat) {
  const was = mat.onBeforeCompile, key = mat.customProgramCacheKey, M = { value: node.matrix.clone() }, H = { value: new THREE.Vector4(...hot) }
  mat.onBeforeCompile = (s, r) => {
    was(s, r); Object.assign(s.uniforms, { nxHeat: heat, nxHeatM: M, nxHot: H })
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 nxHeatM; varying vec3 nxHp;').replace('#include <project_vertex>', '#include <project_vertex>\nnxHp = (nxHeatM * vec4(position, 1.0)).xyz;')
    // 中段最红，往枪口和枪身两头渐暗；颜色随温度从暗红到橙
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float nxHeat; uniform vec4 nxHot; varying vec3 nxHp;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (nxHeat > 0.001) {
        float u = clamp((nxHp.z - nxHot.x) / (nxHot.y - nxHot.x), 0.0, 1.0), r = length(vec2(nxHp.x, nxHp.y - nxHot.w));
        float k = nxHeat * smoothstep(0.0, 0.40, u) * (1.0 - 0.45 * smoothstep(0.72, 1.0, u)) * (1.0 - smoothstep(nxHot.z * 0.97, nxHot.z * 1.03, r));
        totalEmissiveRadiance += (vec3(1.0, 0.060, 0.006) * k * k * 0.30 + vec3(1.0, 0.20, 0.03) * pow(k, 5.0) * 0.34) * (0.75 + 0.5 * diffuseColor.r);
      }`)
  }
  mat.customProgramCacheKey = () => key() + 'h'
  return mat
}
/* 规则里的热量换成看得见的红：前半段看不出来，过热那一刻最亮 */
export const glowOf = (p) => (p.over > 0 ? 1 : clamp(((p.heat || 0) - 0.38) / 0.62, 0, 1) ** 1.3 * 0.86)
