/* 尸体：人复活以后，原来那具还留在地上，过一阵再淡出。角色模型循环使用：倒下的交给这里，复活的人从这里领一个新的。 */
import { clamp } from '../core/math.js'

export const LIFE = 20, FADE = 2.4                  // 躺多久、多久淡完（秒）；普通模式留到回合结束

export class Corpses {
  /* max：最多同时留几具；make：新建一个角色；onGone：某具开始淡出时叫一次 */
  constructor({ max, make, onGone = () => {} }) { Object.assign(this, { max, make, onGone }); this.list = []; this.free = []; this.keep = false }
  fill(n = this.max + 2) { while (this.free.length + this.list.length < n) this.free.push(this._new()) }
  _new() { const c = this.make(); c.setVisible(false); return c }
  /* 领一个空着的角色，尽量是同一套衣服，不用现换 */
  take(skin) {
    let i = this.free.findIndex((c) => (c.next || c.skin) === skin); if (i < 0) i = this.free.length - 1
    if (i < 0) { const c = this.list.shift(); if (!c) return this._new(); if (!c.leaving) this.onGone(c); c.setVisible(false); this.free.push(c); i = 0 }
    const c = this.free.splice(i, 1)[0]; if (skin && (c.next || c.skin) !== skin) c.wear(skin); return c
  }
  /* 刚倒下 */
  add(c) { if (this.list.includes(c)) return; c.leaving = false; c.melt(0); this.list.push(c); const live = this.list.filter((q) => !q.leaving); for (let i = 0; i < live.length - this.max; i++) this._leave(live[i]) }
  _leave(c) { if (c.leaving) return; c.leaving = true; c.left = 0; this.onGone(c) }
  drop(c) { const i = this.list.indexOf(c); if (i >= 0) this.list.splice(i, 1); c.melt(0); return c }
  update(dt, used = () => false) {
    for (const c of [...this.list]) {
      c.lie(dt); if (!this.keep && c.age > LIFE) this._leave(c); if (!c.leaving) continue
      c.left += dt; c.melt(clamp(c.left / FADE, 0, 1)); if (c.left >= FADE) { c.setVisible(false); if (!used(c)) { this.drop(c); this.free.push(c) } }
    }
  }
  /* 换局、换回合：全部收回。mine 是还归场上的人用的那些，不放进备用里 */
  clear(mine = []) { for (const c of this.list) { this.onGone(c); c.melt(0); c.setVisible(false); if (!mine.includes(c)) this.free.push(c) } this.list = [] }
  /* 子弹打中地上的尸体：返回最近的一具和距离 */
  ray(o, d, far) { let best = null; for (const c of this.list) { if (c.leaving) continue; const t = c.rag.ray(o, d, far); if (t !== null && t < far) { far = t; best = { c, t } } } return best }
}
