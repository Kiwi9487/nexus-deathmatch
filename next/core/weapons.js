/* 枪械数值：纯数据，模拟、AI、界面和表现层共用。
 * dmg 每行 [起始距离, 头, 躯干, 腿]；散布单位是度；后坐力 rec 见 pattern()。
 * bloom：连射时每发增加的散布，负数是越打越准；bloomMax 是上限，停火后按 bloomRecover（度每秒）收回。
 * spreadMove / spreadWalk / spreadSlide / spreadAir：全速移动、刚过急停线、滑铲、腾空时另加的散布。滑铲又快又矮，本身已经占便宜：
 * 冲锋枪、手枪、霰弹枪适合滑着打，步枪滑铲只比全速跑准一点，机枪和狙击要停下来打。 */
const base = {
  slot: 0, mode: 'auto', pellets: 1, range: 120, speed: 5.6, equip: 0.6, adsTime: 0.2, adsZoom: 1.25,
  spreadHip: 0.25, spreadAds: 0.05, spreadCrouch: 0.75, spreadMove: 2.6, spreadWalk: 0.9, spreadSlide: 2.1, spreadAir: 5.5,
  bloom: 0.075, bloomMax: 0.75, bloomRecover: 5.5, recoilAds: 0.82, recoilHold: 0.13, recoilRecover: 9.5, loud: 30,
}
const def = (o) => { const w = { ...base, ...o }; w.pattern = pattern(w.mag, w.rec); return w }

/* 固定图案（每发的上抬、横移增量）：先上抬，再左右摆动，可以练熟 */
function pattern(n, { first = 0.42, up = 0.72, peak = 0.86, rise = 9, hold = 0.07, drift = -0.13, sway = 0.62, freq = 0.52 }) {
  const p = []
  for (let i = 0; i < Math.max(n, 12); i++) {
    const u = i < 1 ? first : i < rise * 0.45 ? up : i < rise ? peak : i < rise + 4 ? peak * 0.4 : hold
    p.push([u, i < 3 ? 0.05 * (i % 2 ? -1 : 1) : i < rise ? drift : Math.sin((i - rise) * freq) * sway])
  }
  return p
}

export const WEAPONS = Object.fromEntries([
  def({ id: 'p9', name: 'WREN-9', cls: 'sidearm', slot: 1, mode: 'semi', mag: 15, interval: 1 / 6.75, dmg: [[0, 105, 30, 25], [30, 88, 25, 21]], speed: 5.75, reload: 1.5, reloadCommit: 1.05, equip: 0.45, adsZoom: 1.12, adsTime: 0.14,
    spreadHip: 0.3, spreadAds: 0.12, spreadSlide: 1.0, spreadMove: 1.7, spreadWalk: 0.7, bloom: 0.22, bloomMax: 1.3, bloomRecover: 7, loud: 14, rec: { first: 0.7, up: 0.7, peak: 0.7, hold: 0.4, drift: 0.05, sway: 0.2 }, recoilRecover: 13 }),
  def({ id: 'r44', name: 'BULWARK .44', cls: 'sidearm', slot: 1, mode: 'semi', mag: 6, interval: 1 / 4, dmg: [[0, 159, 55, 46], [30, 145, 50, 42]], speed: 5.7, reload: 2.25, reloadCommit: 1.7, equip: 0.5, adsZoom: 1.15, adsTime: 0.17,
    spreadHip: 0.25, spreadAds: 0.08, spreadSlide: 2.0, spreadMove: 2.4, spreadWalk: 1, bloom: 0.7, bloomMax: 2.2, bloomRecover: 6, rec: { first: 2.3, up: 2.3, peak: 2.3, hold: 1.8, drift: 0.12, sway: 0.4 }, recoilRecover: 9 }),
  def({ id: 's9', name: 'MURMUR', cls: 'smg', mag: 30, interval: 1 / 13.33, dmg: [[0, 78, 26, 22], [15, 66, 22, 18], [30, 60, 20, 17]], speed: 5.75, reload: 2.25, reloadCommit: 1.55, equip: 0.5, adsZoom: 1.15, adsTime: 0.16,
    spreadHip: 0.4, spreadAds: 0.25, spreadSlide: 0.7, spreadMove: 1.25, spreadWalk: 0.45, spreadAir: 4, bloom: 0.06, bloomMax: 0.8, loud: 14, rec: { first: 0.3, up: 0.42, peak: 0.48, rise: 10, drift: 0.09, sway: 0.4 } }),
  def({ id: 'g12', name: 'BREACH-12', cls: 'shotgun', mode: 'pump', mag: 5, interval: 1 / 1.1, pellets: 15, dmg: [[0, 40, 20, 17], [8, 26, 13, 11], [12, 18, 9, 7]], range: 50, speed: 5.4, shell: { start: 0.45, each: 0.5 }, reload: 0.95, equip: 0.7, adsZoom: 1.12,
    spreadHip: 2.6, spreadAds: 2.1, spreadSlide: 0.3, spreadMove: 0.6, spreadWalk: 0.2, spreadAir: 2.2, bloom: 0, rec: { first: 3.6, up: 3.6, peak: 3.6, hold: 3.6, drift: 0.2, sway: 0.4 }, recoilRecover: 6.5 }),
  def({ id: 'a12', name: 'HAILSTORM', cls: 'shotgun', mag: 7, interval: 1 / 3.5, pellets: 12, dmg: [[0, 34, 17, 14], [10, 20, 10, 8], [15, 14, 7, 6]], range: 50, speed: 5.3, reload: 2.4, reloadCommit: 1.7, equip: 0.75, adsZoom: 1.12,
    spreadHip: 2.5, spreadAds: 2.2, spreadSlide: 0.4, spreadMove: 0.6, spreadWalk: 0.2, spreadAir: 2.2, bloom: 0.25, bloomMax: 1.5, rec: { first: 1.7, up: 1.8, peak: 1.8, hold: 1.4, drift: -0.2, sway: 0.7 }, recoilRecover: 8 }),
  def({ id: 'b5', name: 'TRIDENT', cls: 'rifle', mag: 24, interval: 1 / 10, burst: { n: 3, gap: 0.26 }, dmg: [[0, 115, 35, 30]], reload: 2.4, reloadCommit: 1.7, adsZoom: 1.3,
    spreadHip: 0.32, spreadAds: 0.05, rec: { first: 0.4, up: 0.6, peak: 0.7, drift: 0.12, sway: 0.5 } }),
  def({ id: 'd8', name: 'WARDEN', cls: 'rifle', mode: 'semi', mag: 12, interval: 1 / 5.25, dmg: [[0, 195, 65, 48]], speed: 5.45, reload: 2.4, reloadCommit: 1.7, equip: 0.7, adsZoom: 1.5, adsTime: 0.23,
    spreadHip: 0.1, spreadAds: 0.01, spreadSlide: 2.4, spreadMove: 3, bloom: 0.35, bloomMax: 1.4, bloomRecover: 6, rec: { first: 1.3, up: 1.3, peak: 1.3, hold: 0.9, drift: 0.12, sway: 0.4 }, recoilRecover: 11 }),
  def({ id: 'nx4', name: 'NX-4', cls: 'rifle', mag: 30, interval: 1 / 11, dmg: [[0, 160, 39, 33], [15, 140, 35, 30], [30, 124, 31, 26]], reload: 2.35, reloadCommit: 1.65, equip: 0.55, adsZoom: 1.3,
    spreadHip: 0.22, spreadAds: 0.04, rec: {} }),
  def({ id: 'kv7', name: 'KV-7', cls: 'rifle', mag: 25, interval: 1 / 9.75, dmg: [[0, 160, 40, 34]], reload: 2.5, reloadCommit: 1.8, equip: 0.65, adsZoom: 1.25, adsTime: 0.22,
    spreadHip: 0.25, spreadAds: 0.06, spreadSlide: 2.3, spreadMove: 2.9, bloom: 0.09, bloomMax: 0.9, rec: { first: 0.55, up: 0.95, peak: 1.08, rise: 8, hold: 0.09, drift: 0.16, sway: -0.8, freq: 0.55 } }),
  def({ id: 'l7', name: 'DRIFTER', cls: 'sniper', mode: 'pump', mag: 5, interval: 1 / 1.5, dmg: [[0, 202, 101, 85]], range: 160, speed: 5.4, shell: { start: 0.4, each: 0.42 }, reload: 0.82, equip: 0.65, adsZoom: 2.5, adsTime: 0.24, scope: 1,
    spreadHip: 1, spreadAds: 0, spreadSlide: 3, spreadMove: 3, spreadWalk: 1, bloom: 0, rec: { first: 2.2, up: 2.2, peak: 2.2, hold: 2.2, drift: 0.1, sway: 0.2 }, recoilRecover: 9 }),
  def({ id: 'x50', name: 'LONGFALL', cls: 'sniper', mode: 'bolt', mag: 5, interval: 1 / 0.65, dmg: [[0, 255, 150, 120]], range: 160, speed: 4.6, reload: 3.4, reloadCommit: 2.5, equip: 1.1, adsZoom: 3.4, adsTime: 0.32, scope: 2,
    spreadHip: 4.5, spreadAds: 0, spreadSlide: 5, spreadMove: 5, spreadWalk: 2.2, spreadAir: 8, bloom: 0, loud: 60, rec: { first: 4.2, up: 4.2, peak: 4.2, hold: 4.2, drift: 0.15, sway: 0.3 }, recoilRecover: 5.5 }),
  def({ id: 'h6', name: 'ANVIL', cls: 'heavy', mag: 100, interval: 1 / 13, dmg: [[0, 95, 38, 32], [30, 77, 31, 26]], speed: 4.9, reload: 4.6, reloadCommit: 3.6, equip: 1.1, adsZoom: 1.2, adsTime: 0.3,
    spreadHip: 0.9, spreadAds: 0.55, spreadSlide: 2.8, spreadMove: 3.2, spreadWalk: 1.2, spreadCrouch: 0.5, bloom: -0.015, bloomMax: 0.25, rec: { first: 0.3, up: 0.5, peak: 0.55, rise: 10, hold: 0.04, drift: -0.08, sway: 0.42, freq: 0.3 } }),
].map((w) => [w.id, w]))

export const CLASSES = ['rifle', 'smg', 'shotgun', 'sniper', 'heavy', 'sidearm']
/* 按种类分组，供选枪界面用：CLASSES 决定先后，没列进去的新种类排在最后 */
export const byClass = () => [...new Set([...CLASSES, ...Object.values(WEAPONS).map((w) => w.cls)])].map((cls) => ({ cls, guns: Object.keys(WEAPONS).filter((k) => WEAPONS[k].cls === cls) })).filter((g) => g.guns.length)
export const DEFAULT_LOADOUT = ['nx4', 'p9']
export const validLoadout = (l) => Array.isArray(l) && l.length === 2 && WEAPONS[l[0]]?.slot === 0 && WEAPONS[l[1]]?.slot === 1
export const gunOf = (p) => WEAPONS[p.gun]
export function damageAt(w, dist, zone) {
  let r = w.dmg[0]; for (const q of w.dmg) if (dist >= q[0]) r = q
  return r[zone === 'head' ? 1 : zone === 'body' ? 2 : 3]
}
