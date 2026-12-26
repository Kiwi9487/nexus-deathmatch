/* 中断后接着玩：对局中每隔几秒把状态记在本机。打完或退回菜单会清掉；下次打开时记录还在，就接回那一局。
 * 如果上次连“离开页面”都没来得及发生，说明是显卡中断、内存不足或崩溃，再降一档画质。 */
const KEY = 'nexus-next-match', SAFE = 'nexus-next-safe', EVERY = 3, FRESH = 30 * 60e3, SHAKY = 10 * 60e3
const LADDER = ['low', 'medium', 'high']
const read = (box, k) => { try { return JSON.parse(box().getItem(k)) } catch { return null } }
const write = (box, k, v) => { try { v === null ? box().removeItem(k) : box().setItem(k, JSON.stringify(v)) } catch { /* 隐私模式或空间不足：照常玩，只是不能接回 */ } }
const disk = () => localStorage, tab = () => sessionStorage          // 对局记在本机，浏览器整个关掉也还在；画质上限只管这个标签页
/* 浏览器会攒着 localStorage，最久约一分钟才写进硬盘；整个浏览器突然没了就会丢，所以另存一份到写得更快的 IndexedDB */
let base = null
const db = () => (base ??= new Promise((ok, no) => { const q = indexedDB.open(KEY, 1); q.onupgradeneeded = () => q.result.createObjectStore('m'); q.onsuccess = () => ok(q.result); q.onerror = no }))
const copy = async (v) => { try { const m = (await db()).transaction('m', 'readwrite').objectStore('m'); v ? m.put(v, 0) : m.delete(0) } catch { /* 没有也能玩 */ } }
const copied = async () => { try { const q = (await db()).transaction('m').objectStore('m').get(0); return await new Promise((ok) => { q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null) }) } catch { return null } }
let wait = 0, leaving = false, mine = null, drop = null

/* 同时开着几个页面时，只有先开打的那个写记录，别的页面也不会去接它的局 */
function claim() {
  if (mine !== null) return mine
  if (!navigator.locks) return (mine = true)
  mine = false
  navigator.locks.request(KEY, { ifAvailable: true }, (lock) => { if (!lock) { mine = null; return } mine = true; return new Promise((r) => { drop = r }) }).catch(() => { mine = true })
  return false
}
function free() { drop?.(); drop = null; mine = null }
async function busy() {
  for (let i = 0; i < 3; i++) {
    try { if (!(await navigator.locks.query()).held.some((l) => l.name === KEY)) return false } catch { return false }
    await new Promise((r) => setTimeout(r, 200))                       // 刚刷新时，旧页面的锁可能还没放开
  }
  return true
}

export const keep = {
  /* 打开页面时调用一次：返回上次没打完的记录 { map, level, state, lower }，没有就是 null */
  async open() {
    const near = read(disk, KEY), far = await copied(), r = (far?.at || 0) > (near?.at || 0) ? far : near
    if (!r || await busy()) return null
    write(disk, KEY, null); copy(null); if (!(Date.now() - r.at < FRESH)) return null
    // 自己关掉或刷新、浏览器为省内存回收后台标签页，都不算崩溃，不降画质
    const i = LADDER.indexOf(r.tier); r.lower = i > 0 && (r.lost || !(r.left || r.hidden || document.wasDiscarded))
    if (r.lower) write(tab, SAFE, { ...read(tab, SAFE), tier: LADDER[i - 1] })
    return r
  },
  /* 这个标签页里崩溃过，画质就不超过降档后的那一档 */
  limit(tier) { const cap = LADDER.indexOf(read(tab, SAFE)?.tier); return cap >= 0 && cap < LADDER.indexOf(tier) ? LADDER[cap] : tier },
  /* 玩家自己重新选了画质 */
  unlimit() { write(tab, SAFE, null) },
  tick(dt, make) { if (claim() && (wait -= dt) < 0) { wait = EVERY; this.save(make()) } },
  save(data) { if (leaving) return; const r = { ...data, at: Date.now(), hidden: document.hidden }; write(disk, KEY, r); copy(r) },
  clear() { wait = 0; if (mine && !leaving) { write(disk, KEY, null); copy(null) } free() },
  /* 最近十分钟里显卡中断过几次。浏览器停用网页要等约两分钟，所以要看得比那更久 */
  shaky() { return (read(tab, SAFE)?.lost || []).filter((t) => Date.now() - t < SHAKY).length },
  /* 显卡中断：记下来并重新载入。十分钟内连着三次就不再自动重试，返回 false */
  reload(data) {
    const now = Date.now(), old = (read(tab, SAFE)?.lost || []).filter((t) => now - t < SHAKY)
    this.save({ ...data, lost: true }); write(tab, SAFE, { ...read(tab, SAFE), lost: [...old, now] }); leaving = true; free()
    if (old.length >= 2) return false
    location.reload(); return true
  },
}
const mark = (o) => { const r = mine && !leaving && read(disk, KEY); if (r) write(disk, KEY, { ...r, ...o }) }
addEventListener('pagehide', () => mark({ left: true }))
document.addEventListener('visibilitychange', () => mark({ hidden: document.hidden }))
