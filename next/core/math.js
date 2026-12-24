export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
export const lerp = (a, b, t) => a + (b - a) * t
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))
export const approach = (v, to, d) => (v < to ? Math.min(v + d, to) : Math.max(v - d, to))
export const RAD = Math.PI / 180
export const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a }

/* 可复现随机数：状态是一个 32 位整数，随快照同步，客户端与服务器结果一致 */
export function rand(s) {
  s.seed = (s.seed + 0x6d2b79f5) | 0
  let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/* 视线方向：yaw=0 朝 -Z，向左为正；pitch 向上为正 */
export function dirFrom(yaw, pitch) {
  const c = Math.cos(pitch)
  return [-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c]
}

export function raySphere(o, d, c, r) {
  const x = o[0] - c[0], y = o[1] - c[1], z = o[2] - c[2]
  const b = x * d[0] + y * d[1] + z * d[2]
  const q = x * x + y * y + z * z - r * r
  if (q > 0 && b > 0) return Infinity
  const h = b * b - q
  return h < 0 ? Infinity : Math.max(0, -b - Math.sqrt(h))
}

export function rayCapsule(o, d, a, b, r) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2]
  const ox = o[0] - a[0], oy = o[1] - a[1], oz = o[2] - a[2]
  const bb = bx * bx + by * by + bz * bz
  const bd = bx * d[0] + by * d[1] + bz * d[2]
  const bo = bx * ox + by * oy + bz * oz
  const od = ox * d[0] + oy * d[1] + oz * d[2]
  const oo = ox * ox + oy * oy + oz * oz
  const A = bb - bd * bd, B = bb * od - bo * bd, C = bb * oo - bo * bo - r * r * bb
  const h = B * B - A * C
  if (h >= 0 && A > 1e-9) {
    const t = (-B - Math.sqrt(h)) / A
    const y = bo + t * bd
    if (y > 0 && y < bb && t >= 0) return t
  }
  return Math.min(raySphere(o, d, a, r), raySphere(o, d, b, r))
}
