/* 手里拿的、不是枪的东西：用代码搭出来的模型，不用下载。坐标系和枪一样：-Z 朝前，+Y 上，+X 右 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const mat = (color, roughness, metalness = 0, glow = 0) => { const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: 0.8 }); if (glow) m.emissive.setRGB(0.9 * glow, 0.25 * glow, 0.05 * glow); return m }
/* 圆角方块：边缘有一圈倒角，近看才有高光 */
function block(w, h, d, x, y, z, r = 0.004) {
  const s = new THREE.Shape(), a = w / 2 - r, b = d / 2 - r; r = Math.min(r, w / 3, d / 3, h / 3)
  s.moveTo(-a, -d / 2 + r * 0.2); s.lineTo(a, -d / 2 + r * 0.2); s.quadraticCurveTo(w / 2 - r * 0.2, -d / 2 + r * 0.2, w / 2 - r * 0.2, -b); s.lineTo(w / 2 - r * 0.2, b); s.quadraticCurveTo(w / 2 - r * 0.2, d / 2 - r * 0.2, a, d / 2 - r * 0.2); s.lineTo(-a, d / 2 - r * 0.2); s.quadraticCurveTo(-w / 2 + r * 0.2, d / 2 - r * 0.2, -w / 2 + r * 0.2, b); s.lineTo(-w / 2 + r * 0.2, -b); s.quadraticCurveTo(-w / 2 + r * 0.2, -d / 2 + r * 0.2, -a, -d / 2 + r * 0.2)
  const g = new THREE.ExtrudeGeometry(s, { depth: h - r * 2, bevelEnabled: true, bevelThickness: r, bevelSize: r * 0.2, bevelSegments: 2, curveSegments: 3 }); g.rotateX(-Math.PI / 2); g.translate(x, y - h / 2 + r, z); return g
}
const wire = (pts, r = 0.0028) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 14, r, 6).toNonIndexed()
const pack = (list) => { const g = new THREE.Group(); for (const [name, geos, m] of list) { const o = new THREE.Mesh(mergeGeometries(geos.map((x) => { x.deleteAttribute('uv1'); return x })), m); o.name = name; g.add(o) } return g }

/* 炸弹：硬壳底座、三块炸药、绑带、键盘和屏幕。原点在正中 */
export function bomb() {
  const keys = []; for (let i = 0; i < 12; i++) keys.push(block(0.0135, 0.007, 0.0105, -0.040 + (i % 3) * 0.0185, 0.052, 0.006 + Math.floor(i / 3) * 0.0135, 0.0016))
  return pack([
    ['shell', [block(0.30, 0.042, 0.20, 0, -0.022, 0, 0.008), block(0.13, 0.026, 0.105, -0.004, 0.036, 0.006, 0.005)], mat(0x1f2321, 0.62)],
    ['clay', [-0.062, 0, 0.062].map((z) => block(0.27, 0.040, 0.056, 0, 0.012, z, 0.009)), mat(0x8a6a48, 0.86)],
    ['strap', [block(0.020, 0.062, 0.206, -0.098, 0.006, 0, 0.002), block(0.020, 0.062, 0.206, 0.098, 0.006, 0, 0.002)], mat(0x0f100f, 0.92)],
    ['keys', keys, mat(0xa9a69c, 0.55)],
    ['wire', [wire([[0.05, 0.045, 0.02], [0.082, 0.07, 0.03], [0.112, 0.055, 0.045], [0.12, 0.034, 0.06]])], mat(0x9c1f12, 0.5)],
    ['wire2', [wire([[0.05, 0.045, 0.0], [0.078, 0.062, -0.02], [0.105, 0.052, -0.045], [0.12, 0.034, -0.06]])], mat(0x23456e, 0.5)],
    ['screen', [block(0.092, 0.005, 0.030, -0.006, 0.050, -0.026, 0.001)], mat(0x050302, 0.25, 0, 1)],
    ['lamp', [block(0.010, 0.010, 0.010, 0.046, 0.052, 0.034, 0.003)], mat(0x300000, 0.3, 0, 1.4)],
  ])
}
/* 剪线钳：两片钳口、一根转轴、两条红色胶套手柄。原点在手柄中段，钳口朝 -Z。返回的 jaw 用来开合 */
export function cutters() {
  const g = new THREE.Group(), steel = mat(0x8d9296, 0.34, 1), red = mat(0xa3150c, 0.5), jaw = []
  for (const s of [1, -1]) {
    const o = new THREE.Group(); o.position.z = -0.062
    const blade = new THREE.Shape(); blade.moveTo(0, 0.010); blade.lineTo(s * 0.011, 0.004); blade.lineTo(s * 0.0095, -0.020); blade.lineTo(s * 0.0012, -0.038); blade.lineTo(0, -0.036); blade.closePath()
    const b = new THREE.ExtrudeGeometry(blade, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.001, bevelSize: 0.0008, bevelSegments: 2 }); b.rotateX(Math.PI / 2); b.translate(0, 0.003, 0)
    const h = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-s * 0.002, 0, 0.004], [-s * 0.013, 0, 0.026], [-s * 0.017, 0, 0.066], [-s * 0.011, 0, 0.112]].map((p) => new THREE.Vector3(...p))), 16, 0.0056, 8); o.add(new THREE.Mesh(b, steel), new THREE.Mesh(h, red)); g.add(o); jaw.push(o)
  }
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.010, 16), steel); pin.position.z = -0.062; g.add(pin); g.jaw = jaw
  g.open = (k) => { jaw[0].rotation.y = -k * 0.26; jaw[1].rotation.y = k * 0.26 }; g.open(0); return g
}
export const PROPS = { c4: bomb }
