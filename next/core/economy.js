/* 经济：这一回合该怎么花钱。界面上的建议和 AI 的买法用同一份判断。
 * 思路照无畏契约：钱和枪会带到下一回合，所以要看的是「全队下一回合能不能一起全起」。
 *   pistol 手枪局：每半场第一回合，只有 800
 *   full   全起：四个人以上买得起步枪加重甲
 *   bonus  奖励局：赢了手枪局之后，留着便宜枪再打一回合，把钱攒下来
 *   half   半起：花一点，但保证下一回合还能全起
 *   eco    省钱局：几乎不花，下一回合全起
 *   force  强起：再省也来不及，或者输了就换边、就结束，有多少花多少 */
import { ARMOR, PRICE, RULES, nextMin, total } from './rounds.js'
import { WEAPONS } from './weapons.js'

export const FULL = 3900                                       // 全起：一把主力步枪加重甲
export const KEEP = 2000                                       // 手里的枪值这么多就不用再买主武器
const worth = (p) => PRICE[p.load[0]] || 0
export const index = (state) => { const T = total(state.rd.first); return state.rd.n > T ? -1 : (state.rd.n - 1) % (T / 2) }      // 半场里的第几回合，加时是 -1
/* 输了这回合就没有以后了：半场最后一回合钱会清零，对方拿到赛点输了就结束 */
export function noFuture(state, team) { const rd = state.rd, T = total(rd.first); return rd.n >= T || rd.n === T / 2 || rd.score[1 - team] >= rd.first - 1 }
const rich = (p, m) => worth(p) >= KEEP ? m >= PRICE.light || p.armor > 0 : m >= FULL

export function kindOf(state, team) {
  const rd = state.rd, i = index(state), men = state.players.filter((p) => p.team === team), most = Math.max(1, men.length - 1)
  if (i < 0) return 'full'
  if (i === 0) return 'pistol'
  if (men.filter((p) => rich(p, p.money)).length >= most) return 'full'
  if (noFuture(state, team)) return 'force'
  if (i === 1 && rd.log.at(-1)?.[0] === team) return 'bonus'
  if (men.filter((p) => worth(p) >= KEEP || nextMin(state, p) >= FULL).length < most) return 'force'
  return men.reduce((a, p) => a + budget(state, p), 0) / men.length >= 900 ? 'half' : 'eco'
}
/* 这回合最多花多少，下回合就算输了也还能全起 */
export const budget = (state, p) => (noFuture(state, p.team) ? p.money : Math.max(0, Math.min(p.money, nextMin(state, p) - (worth(p) >= KEEP ? PRICE.heavy : FULL))))

const under = (list, m) => list.find((g) => PRICE[g] <= m)
/* 建议买什么，按先后顺序。o：rifle 喜欢的步枪，smg 喜欢的便宜枪，side 手枪局想买的 */
export function suggest(state, p, kind = state.rd.kind?.[p.team] || kindOf(state, p.team), o = {}) {
  const out = []; let m = p.money; const buy = (k) => { if (!k || PRICE[k] > m) return false; const slot = WEAPONS[k]?.slot; if (slot === undefined ? p.armor >= ARMOR[k] : p.load[slot] === k) return false; out.push(k); m -= PRICE[k]; return true }
  const shield = () => buy('heavy') || buy('light'), gun = worth(p), cheap = [o.smg, 's9', 'u45', 'm11', 'g12'].filter(Boolean), rifle = o.rifle || 'nx4'
  if (p.bag?.length && !o.more) return out
  switch (kind) {
    case 'pistol': buy(o.side || 'm8') || shield(); if (o.side === 'light') buy('s2'); return out
    case 'full':
      if (gun < KEEP) buy(under([rifle, 'nx4', 'b5', ...cheap], m >= PRICE[rifle] + PRICE.light ? m : m - PRICE.light))
      shield(); if (p.load[1] === 'p9' && m >= FULL) buy('m8'); return out
    case 'force':
      if (gun < 1000) buy(under([rifle, 'nx4', 'b5', ...cheap], m - PRICE.light) || under(['e50', 'm8'], m))
      shield(); return out
    case 'bonus': m = Math.max(PRICE.light, budget(state, p)); m = Math.min(m, p.money); if (!gun) buy(under(cheap, m - PRICE.light)); shield(); return out
    default: {                                                 // 半起、省钱：只动用不影响下回合的那部分
      m = budget(state, p); if (!gun && kind === 'half') buy(under(cheap, m - PRICE.light)); if (gun || out.length) shield(); else if (p.load[1] === 'p9') buy(under(['r44', 'e50', 'm8', 's2'], m)); return out
    }
  }
}
