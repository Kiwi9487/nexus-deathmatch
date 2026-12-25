/* 花丛：位置 [x, 高度, z, 大小]，由地图里花坛和花箱的摆放算出；整张地图合成几次实例化绘制，随风轻摆 */
import * as THREE from 'three'
import { IRR_SCALE, patch } from './shading.js'

const AT = {
  oldtown: [[-9.36, 0.6, -8.73, 0.92], [9.47, 0.6, -8.91, 0.92], [-9.59, 0.6, 12.81, 0.92], [-9.62, 0.6, -3.0, 0.92], [12.42, 0.6, 5.9, 0.92], [12.47, 0.6, -2.03, 0.92], [-1.96, 0.6, 21.56, 0.92], [10.46, 0.6, 21.54, 0.92], [-4.27, 2.07, -19.94, 0.92], [4.37, 2.07, -19.96, 0.92], [-18.59, 2.07, -14.52, 0.92], [18.45, 2.07, -14.31, 0.92], [-20.43, 1.89, -14.0, 0.42], [-20.13, 1.89, -14.0, 0.42], [-19.83, 1.89, -14.0, 0.42], [22.21, 1.89, -17.68, 0.42], [22.21, 1.89, -17.38, 0.42], [22.21, 1.89, -17.08, 0.42], [-26.0, 0.42, 14.12, 0.42], [-26.0, 0.42, 14.42, 0.42], [-26.0, 0.42, 14.72, 0.42], [-19.0, 0.42, -5.28, 0.42], [-19.0, 0.42, -4.98, 0.42], [-19.0, 0.42, -4.68, 0.42], [26.11, 0.42, 0.52, 0.42], [26.11, 0.42, 0.82, 0.42], [26.11, 0.42, 1.12, 0.42], [13.4, 0.42, -4.67, 0.42], [13.4, 0.42, -4.37, 0.42], [13.4, 0.42, -4.07, 0.42], [20.59, 0.42, 11.33, 0.42], [20.59, 0.42, 11.63, 0.42], [20.59, 0.42, 11.93, 0.42], [1.47, 0.79, 7.37, 1.2], [3.24, 0.79, -7.82, 1.2], [-6.38, 0.79, 2.2, 1.2], [6.97, 0.79, 1.56, 1.2]],
  yard: [[14.6, 0.36, 1.7, 0.42], [14.6, 0.36, 2.0, 0.42], [14.6, 0.36, 2.3, 0.42], [-11.67, 0.36, 11.56, 0.42], [-11.37, 0.36, 11.56, 0.42], [-11.07, 0.36, 11.56, 0.42], [-7.07, 0.36, 11.55, 0.42], [-6.77, 0.36, 11.55, 0.42], [-6.47, 0.36, 11.55, 0.42]],
}

export const hasPlants = (id) => !!AT[id]
export function plants(id, gltf, q, probes) {
  const src = gltf.scene.getObjectByProperty('isMesh', true), g = src.geometry, group = new THREE.Group(), at = AT[id]
  gltf.scene.updateMatrixWorld(true)
  const m = patch(src.material.clone(), 'vertex', { taps: q.taps, sway: true, spec: 1.2 })
  m.side = THREE.DoubleSide; m.alphaTest = 0.4; m.transparent = false; m.metalnessMap = null; m.metalness = 0; m.color.setRGB(1.15, 1.15, 1.05); m.vertexColors = true
  // 按 16 米方格分组，镜头外的不画
  const cells = new Map(); for (const p of at) { const k = Math.floor(p[0] / 16) + ',' + Math.floor(p[2] / 16); cells.set(k, [...(cells.get(k) || []), p]) }
  const v = Array.from({ length: 6 }, () => new THREE.Vector3()), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0)
  for (const list of cells.values()) {
    const geo = new THREE.BufferGeometry(); for (const k in g.attributes) geo.setAttribute(k, g.attributes[k]); geo.setIndex(g.index)
    const irr = new Float32Array(list.length * 3), o = new THREE.InstancedMesh(geo, m, list.length)
    list.forEach(([x, y, z, s], i) => {
      M.compose(new THREE.Vector3(x, y + s * 0.06, z), Q.setFromAxisAngle(Y, (x * 7.3 + z * 3.1) % 6.28), new THREE.Vector3(s, s * 1.25, s)).multiply(src.matrixWorld); o.setMatrixAt(i, M)
      probes.sample(x, z, v); const e = v[2].clone().multiplyScalar(0.7).add(v[0].clone().add(v[1]).add(v[4]).add(v[5]).multiplyScalar(0.12)); e.toArray(irr, i * 3)
    })
    for (let i = 0; i < irr.length; i++) irr[i] = Math.sqrt(Math.min(1, irr[i] / IRR_SCALE))
    geo.setAttribute('irr', new THREE.InstancedBufferAttribute(irr, 3)); o.computeBoundingSphere(); o.name = 'plants'; group.add(o)
  }
  return group
}
