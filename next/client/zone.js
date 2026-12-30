/* 人站在露天、冰洞还是屋里，连续的 0 到 1。画面的曝光、倒影、光束和声音都从这里取，进出洞口时才会在同一处一起变。
 * 平面图来自地图自己的 plan（open 露天、cave 洞、rooms 屋，单位米，原点在西南角），没有 plan 的地图一律当露天。 */
const seg = (x, y, [ax, ay], [bx, by]) => { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - ax - dx * t, y - ay - dy * t) }
/* 离多边形边界多远，里面为正 */
function depth(l, x, y) { let d = 1e9, s = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const a = l[i], b = l[j]; d = Math.min(d, seg(x, y, a, b)); if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) s = !s } return s ? d : -d }
const ease = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
export class Zone {
  constructor(layout) { this.p = layout.plan; const s = layout.size || [0, 0]; this.w = s[0]; this.h = s[1]; this.rooms = Object.entries(this.p?.rooms || {}); this.doors = layout.snowy?.doors || [] }
  /* cave：洞口外 1.5 米开始变，进洞 4 米变完；room：门槛处变一半，里外各 3.5 米变完 */
  at(x, y, z) {
    const P = this.p; if (!P) return { cave: 0, room: 0, name: '' }
    const px = x + this.w / 2, py = this.h / 2 - z, out = Math.max(...P.open.map((l) => depth(l, px, py))), under = Math.max(...P.cave.map((l) => depth(l, px, py)))
    const hit = this.rooms.find(([, r]) => px > r[0] && px < r[2] && py > r[1] && py < r[3]), door = Math.max(0, Math.min(9, ...this.doors.map(([a, b, c]) => Math.abs(y - b) < 3 ? Math.hypot(x - a, z - c) : 9)) - 1)
    const room = ease(-2.5, 2.5, hit ? door : -door), cave = hit ? ease(-7, -2, under) : ease(-1.5, 4, under > 0 ? -out : Math.min(under, out > 0 ? -out : under))
    return { cave: cave * (1 - room), room, name: hit ? hit[0] : cave > 0.5 ? 'cave' : '' }
  }
}
