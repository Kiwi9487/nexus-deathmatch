/* 崩溃后接着玩：对局中每隔几秒把状态记在这个标签页里。正常离开会清掉；
 * 下次打开时如果记录还在，说明显卡中断、内存不足或标签页崩溃，就降一档画质并接回那一局。 */
const KEY = 'nexus-next-match', SAFE = 'nexus-next-safe', EVERY = 3, FRESH = 30 * 60e3
const LADDER = ['low', 'medium', 'high']
const read = (k) => { try { return JSON.parse(sessionStorage.getItem(k)) } catch { return null } }
const write = (k, v) => { try { v === null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, JSON.stringify(v)) } catch { /* 隐私模式或空间不足：照常玩，只是不能接回 */ } }
let wait = 0, leaving = false

export const keep = {
  /* 打开页面时调用一次：返回上次没正常结束的记录 { map, level, state, lower }，没有就是 null */
  open() {
    const r = read(KEY); write(KEY, null)
    if (!r || !(Date.now() - r.at < FRESH)) return null
    // 浏览器为省内存回收后台标签页不算崩溃，不降画质
    const i = LADDER.indexOf(r.tier); r.lower = i > 0 && (r.lost || !(r.hidden || document.wasDiscarded))
    if (r.lower) write(SAFE, { ...read(SAFE), tier: LADDER[i - 1] })
    return r
  },
  /* 这个标签页里崩溃过，画质就不超过降档后的那一档 */
  limit(tier) { const cap = LADDER.indexOf(read(SAFE)?.tier); return cap >= 0 && cap < LADDER.indexOf(tier) ? LADDER[cap] : tier },
  /* 玩家自己重新选了画质 */
  unlimit() { write(SAFE, null) },
  tick(dt, make) { if ((wait -= dt) < 0) { wait = EVERY; this.save(make()) } },
  save(data) { if (!leaving) write(KEY, { ...data, at: Date.now(), hidden: document.hidden }) },
  clear() { wait = 0; if (!leaving) write(KEY, null) },
  /* 显卡中断：记下来并重新载入。两分钟内连着三次就不再自动重试，返回 false */
  reload(data) {
    const now = Date.now(), old = (read(SAFE)?.lost || []).filter((t) => now - t < 120e3)
    this.save({ ...data, lost: true }); write(SAFE, { ...read(SAFE), lost: [...old, now] }); leaving = true
    if (old.length >= 2) return false
    location.reload(); return true
  },
}
addEventListener('pagehide', () => { if (!leaving) write(KEY, null) })
document.addEventListener('visibilitychange', () => { const r = read(KEY); if (r && !leaving) write(KEY, { ...r, hidden: document.hidden }) })
