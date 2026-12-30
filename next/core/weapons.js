/* 枪械数值：纯数据，模拟、AI、界面和表现层共用。
 * dmg 每行 [起始距离, 头, 躯干, 腿]；散布单位是度；后坐力 rec 见 pattern()。
 * reach：敌人拿着它时想保持的距离，没写的按枪种。
 * bloom：连射时每发增加的散布，负数是越打越准；bloomMax 是上限，停火后按 bloomRecover（度每秒）收回。
 * spreadMove / spreadWalk / spreadSlide / spreadAir：全速移动、刚过急停线、滑铲、腾空时另加的散布。滑铲又快又矮，本身已经占便宜：
 * 冲锋枪、手枪、霰弹枪适合滑着打，步枪滑铲只比全速跑准一点，机枪和狙击要停下来打。
 * speed、adsMul：拿着它的移动速度、开镜后剩几成，枪越重越慢（机枪、狙击枪、霰弹枪、步枪、冲锋枪、手枪依次变快）。
 * unscope、work：栓动和杠杆枪每打一发要退镜上膛，unscope 是开火后多久开始退镜，work 是上膛动作的起止；按着开镜键的话，上完膛自动开镜。
 * spin：机枪按下开火先开转 up 秒才出子弹，射速从 from 成慢慢升到全速，用 ramp 秒，开着镜从 ads 成起步，松手后 down 秒停下来。
 * packs：身上另外带几个弹匣的子弹，照无畏契约；spare 是它们加起来的发数，用完就没有了。
 * heat：每发加多少热量，到 1 就过热，lock 秒打不出子弹；停火 wait 秒后每秒降 cool；过了 warn 开始变散。 */
import { MOVE } from './constants.js'
const base = {
  slot: 0, mode: 'auto', packs: 3, pellets: 1, range: 120, speed: 5.6, equip: 0.6, adsTime: 0.2, adsZoom: 1.25,
  spreadHip: 0.25, spreadAds: 0.05, spreadCrouch: 0.75, spreadMove: 2.6, spreadWalk: 0.9, spreadSlide: 2.1, spreadAir: 5.5,
  bloom: 0.075, bloomMax: 0.75, bloomRecover: 5.5, recoilAds: 0.82, recoilHold: 0.13, recoilRecover: 9.5, loud: 30, adsMul: MOVE.adsMul,
}
const def = (o) => { const w = { ...base, ...o }; w.spare = w.mag * w.packs; w.pattern = pattern(w.mag, w.rec); return w }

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
  def({ id: 'p9', name: 'WREN-9', cls: 'sidearm', slot: 1, mode: 'semi', mag: 15, interval: 1 / 6.75, dmg: [[0, 105, 30, 25], [30, 88, 25, 21]], speed: 5.85, reload: 1.5, reloadCommit: 1.05, equip: 0.45, adsZoom: 1.12, adsTime: 0.14,
    spreadHip: 0.3, spreadAds: 0.12, spreadSlide: 1.0, spreadMove: 1.7, spreadWalk: 0.7, bloom: 0.22, bloomMax: 1.3, bloomRecover: 7, loud: 14, rec: { first: 0.7, up: 0.7, peak: 0.7, hold: 0.4, drift: 0.05, sway: 0.2 }, recoilRecover: 13 }),
  def({ id: 'm8', name: 'RELIC', cls: 'sidearm', slot: 1, mode: 'semi', mag: 8, interval: 1 / 5.5, dmg: [[0, 126, 42, 35], [20, 108, 36, 30]], speed: 5.8, reload: 1.55, reloadCommit: 1.1, equip: 0.42, adsZoom: 1.12, adsTime: 0.14,
    spreadHip: 0.32, spreadAds: 0.12, spreadSlide: 1.2, spreadMove: 1.9, spreadWalk: 0.7, bloom: 0.34, bloomMax: 1.6, bloomRecover: 7, rec: { first: 1.0, up: 1.05, peak: 1.05, hold: 0.7, drift: 0.08, sway: 0.25 }, recoilRecover: 12 }),
  def({ id: 'f18', name: 'FLICKER', cls: 'sidearm', slot: 1, mag: 20, interval: 1 / 12.8, dmg: [[0, 72, 24, 20], [10, 57, 19, 16], [22, 45, 15, 12]], speed: 5.8, reload: 1.6, reloadCommit: 1.1, equip: 0.45, adsZoom: 1.1, adsTime: 0.14,
    spreadHip: 0.5, spreadAds: 0.35, spreadSlide: 0.9, spreadMove: 1.5, spreadWalk: 0.55, spreadAir: 4.5, bloom: 0.15, bloomMax: 2, bloomRecover: 7, rec: { first: 0.5, up: 0.75, peak: 0.85, rise: 8, hold: 0.12, drift: 0.12, sway: 0.7, freq: 0.7 }, recoilRecover: 11 }),
  def({ id: 'r44', name: 'BULWARK .44', cls: 'sidearm', slot: 1, mode: 'semi', mag: 6, packs: 4, interval: 1 / 4, dmg: [[0, 159, 55, 46], [30, 145, 50, 42]], speed: 5.75, reload: 2.25, reloadCommit: 1.7, equip: 0.5, adsZoom: 1.15, adsTime: 0.17,
    spreadHip: 0.25, spreadAds: 0.08, spreadSlide: 2.0, spreadMove: 2.4, spreadWalk: 1, bloom: 0.7, bloomMax: 2.2, bloomRecover: 6, rec: { first: 2.3, up: 2.3, peak: 2.3, hold: 1.8, drift: 0.12, sway: 0.4 }, recoilRecover: 9 }),
  def({ id: 'e50', name: 'GAVEL', cls: 'sidearm', slot: 1, mode: 'semi', mag: 7, interval: 1 / 3.2, dmg: [[0, 186, 62, 52], [25, 162, 54, 45]], speed: 5.7, reload: 2.1, reloadCommit: 1.5, equip: 0.6, adsZoom: 1.15, adsTime: 0.19,
    spreadHip: 0.35, spreadAds: 0.08, spreadSlide: 2.4, spreadMove: 3, spreadWalk: 1.2, bloom: 1, bloomMax: 2.8, bloomRecover: 5.5, loud: 34, rec: { first: 3, up: 3, peak: 3, hold: 2.4, drift: -0.18, sway: 0.5 }, recoilRecover: 8 }),
  def({ id: 's2', name: 'TWOFOLD', cls: 'sidearm', slot: 1, mode: 'semi', mag: 2, packs: 5, interval: 1 / 3.3, pellets: 14, dmg: [[0, 34, 17, 15], [6, 20, 10, 9], [10, 10, 5, 4]], range: 40, speed: 5.75, reload: 2, reloadCommit: 1.45, equip: 0.55, adsZoom: 1.08, adsTime: 0.16, reach: [0, 5],
    spreadHip: 3.6, spreadAds: 3.2, spreadSlide: 0.3, spreadMove: 0.45, spreadWalk: 0.15, spreadAir: 1.3, bloom: 0, rec: { first: 4, up: 4, peak: 4, hold: 4, drift: 0.25, sway: 0.4 }, recoilRecover: 6.5 }),
  def({ id: 's9', name: 'MURMUR', cls: 'smg', mag: 30, interval: 1 / 13.33, dmg: [[0, 78, 26, 22], [15, 66, 22, 18], [30, 60, 20, 17]], speed: 5.6, reload: 2.25, reloadCommit: 1.55, equip: 0.5, adsZoom: 1.15, adsTime: 0.16,
    spreadHip: 0.4, spreadAds: 0.25, spreadSlide: 0.7, spreadMove: 1.25, spreadWalk: 0.45, spreadAir: 4, bloom: 0.06, bloomMax: 0.8, loud: 14, rec: { first: 0.3, up: 0.42, peak: 0.48, rise: 10, drift: 0.09, sway: 0.4 } }),
  def({ id: 'm11', name: 'HORNET', cls: 'smg', mag: 32, interval: 1 / 16, dmg: [[0, 63, 21, 18], [10, 51, 17, 14], [20, 42, 14, 12]], speed: 5.65, reload: 2, reloadCommit: 1.4, equip: 0.45, adsZoom: 1.12, adsTime: 0.15,
    spreadHip: 0.55, spreadAds: 0.4, spreadSlide: 0.6, spreadMove: 1.1, spreadWalk: 0.4, spreadAir: 3.6, bloom: 0.07, bloomMax: 1.2, loud: 18, rec: { first: 0.28, up: 0.46, peak: 0.55, rise: 12, hold: 0.09, drift: -0.12, sway: 0.55, freq: 0.6 } }),
  def({ id: 'u45', name: 'BRUISER', cls: 'smg', mag: 25, interval: 1 / 10, dmg: [[0, 102, 34, 29], [18, 87, 29, 24], [30, 75, 25, 21]], speed: 5.55, reload: 2.35, reloadCommit: 1.65, equip: 0.55, adsZoom: 1.18, adsTime: 0.17,
    spreadHip: 0.36, spreadAds: 0.18, spreadSlide: 0.85, spreadMove: 1.45, spreadWalk: 0.5, spreadAir: 4.2, bloom: 0.07, bloomMax: 0.8, rec: { first: 0.4, up: 0.6, peak: 0.7, rise: 9, drift: 0.1, sway: 0.45 } }),
  def({ id: 'p90', name: 'OVERTURE', cls: 'smg', mag: 50, packs: 2, interval: 1 / 14.2, dmg: [[0, 69, 23, 19], [15, 57, 19, 16], [30, 51, 17, 14]], speed: 5.5, reload: 2.9, reloadCommit: 2.1, equip: 0.6, adsZoom: 1.15, adsTime: 0.18,
    spreadHip: 0.42, spreadAds: 0.28, spreadSlide: 0.85, spreadMove: 1.35, spreadWalk: 0.5, spreadAir: 4.2, bloom: 0.045, bloomMax: 0.95, rec: { first: 0.26, up: 0.38, peak: 0.44, rise: 12, drift: -0.08, sway: 0.42, freq: 0.4 } }),
  def({ id: 'g12', name: 'BREACH-12', cls: 'shotgun', mode: 'pump', mag: 5, packs: 2, interval: 1 / 1.1, pellets: 15, dmg: [[0, 40, 20, 17], [8, 26, 13, 11], [12, 18, 9, 7]], range: 50, work: [0.17, 0.62], speed: 5.35, shell: { start: 0.45, each: 0.5 }, reload: 0.95, equip: 0.7, adsZoom: 1.12,
    spreadHip: 2.6, spreadAds: 2.1, spreadSlide: 0.25, spreadMove: 0.4, spreadWalk: 0.15, spreadAir: 1.4, bloom: 0, rec: { first: 3.6, up: 3.6, peak: 3.6, hold: 3.6, drift: 0.2, sway: 0.4 }, recoilRecover: 6.5 }),
  def({ id: 'a12', name: 'HAILSTORM', cls: 'shotgun', mag: 7, interval: 1 / 3.5, pellets: 12, dmg: [[0, 34, 17, 14], [10, 20, 10, 8], [15, 14, 7, 6]], range: 50, speed: 5.25, reload: 2.4, reloadCommit: 1.7, equip: 0.75, adsZoom: 1.12,
    spreadHip: 2.5, spreadAds: 2.2, spreadSlide: 0.3, spreadMove: 0.4, spreadWalk: 0.15, spreadAir: 1.4, bloom: 0.25, bloomMax: 1.5, rec: { first: 1.7, up: 1.8, peak: 1.8, hold: 1.4, drift: -0.2, sway: 0.7 }, recoilRecover: 8 }),
  def({ id: 'b5', name: 'TRIDENT', cls: 'rifle', mag: 24, interval: 1 / 10, burst: { n: 3, gap: 0.26 }, dmg: [[0, 115, 35, 30]], speed: 5.4, reload: 2.4, reloadCommit: 1.7, adsZoom: 1.3,
    spreadHip: 0.32, spreadAds: 0.05, rec: { first: 0.4, up: 0.6, peak: 0.7, drift: 0.12, sway: 0.5 } }),
  def({ id: 'd8', name: 'WARDEN', cls: 'rifle', mode: 'semi', mag: 12, interval: 1 / 5.25, dmg: [[0, 195, 65, 48]], speed: 5.35, reload: 2.4, reloadCommit: 1.7, equip: 0.7, adsZoom: 1.5, adsTime: 0.23,
    spreadHip: 0.1, spreadAds: 0.01, spreadSlide: 2.4, spreadMove: 3, bloom: 0.35, bloomMax: 1.4, bloomRecover: 6, rec: { first: 1.3, up: 1.3, peak: 1.3, hold: 0.9, drift: 0.12, sway: 0.4 }, recoilRecover: 11 }),
  def({ id: 'f7', name: 'RASP', cls: 'rifle', mag: 35, interval: 1 / 10.6, dmg: [[0, 132, 33, 28], [20, 116, 29, 25], [35, 104, 26, 22]], speed: 5.5, reload: 2.3, reloadCommit: 1.6, equip: 0.5, adsZoom: 1.22, adsTime: 0.18,
    spreadHip: 0.28, spreadAds: 0.06, spreadSlide: 1.85, spreadMove: 2.3, spreadWalk: 0.8, bloom: 0.08, bloomMax: 0.85, rec: { first: 0.4, up: 0.66, peak: 0.78, rise: 9, drift: 0.12, sway: 0.7, freq: 0.46 } }),
  def({ id: 'nx4', name: 'NX-4', cls: 'rifle', mag: 30, interval: 1 / 11, dmg: [[0, 160, 39, 33], [15, 140, 35, 30], [30, 124, 31, 26]], speed: 5.45, reload: 2.35, reloadCommit: 1.65, equip: 0.55, adsZoom: 1.3,
    spreadHip: 0.22, spreadAds: 0.04, rec: {} }),
  def({ id: 'kv7', name: 'KV-7', cls: 'rifle', mag: 25, interval: 1 / 9.75, dmg: [[0, 160, 40, 34]], speed: 5.4, reload: 2.5, reloadCommit: 1.8, equip: 0.65, adsZoom: 1.25, adsTime: 0.22,
    spreadHip: 0.25, spreadAds: 0.06, spreadSlide: 2.3, spreadMove: 2.9, bloom: 0.09, bloomMax: 0.9, rec: { first: 0.55, up: 0.95, peak: 1.08, rise: 8, hold: 0.09, drift: 0.16, sway: -0.8, freq: 0.55 } }),
  def({ id: 'g5', name: 'LOOKOUT', cls: 'rifle', mag: 30, interval: 1 / 9.1, dmg: [[0, 156, 38, 32]], speed: 5.35, reload: 2.6, reloadCommit: 1.85, equip: 0.65, adsZoom: 1.7, adsTime: 0.26,
    spreadHip: 0.36, spreadAds: 0.03, spreadSlide: 2.35, spreadMove: 2.9, bloom: 0.08, bloomMax: 0.8, rec: { first: 0.5, up: 0.82, peak: 0.94, rise: 8, hold: 0.08, drift: -0.15, sway: 0.62, freq: 0.5 } }),
  def({ id: 'l7', name: 'DRIFTER', cls: 'sniper', mode: 'pump', mag: 5, interval: 1 / 1.25, dmg: [[0, 202, 101, 85]], range: 160, speed: 5.15, shell: { start: 0.4, each: 0.42 }, reload: 0.82, equip: 0.65, adsZoom: 2.5, adsTime: 0.24, scope: 1, work: [0.14, 0.52], unscope: 0.09, adsMul: 0.72,
    spreadHip: 1, spreadAds: 0, spreadSlide: 3, spreadMove: 3, spreadWalk: 1, bloom: 0, rec: { first: 2.2, up: 2.2, peak: 2.2, hold: 2.2, drift: 0.1, sway: 0.2 }, recoilRecover: 9 }),
  def({ id: 'm91', name: 'VETERAN', cls: 'sniper', mode: 'bolt', mag: 5, interval: 1 / 0.95, dmg: [[0, 230, 128, 100]], range: 160, speed: 5.05, reload: 2.8, reloadCommit: 2, equip: 0.75, adsZoom: 2.8, adsTime: 0.26, scope: 1, work: [0.24, 0.76], unscope: 0.11, adsMul: 0.7,
    spreadHip: 1.8, spreadAds: 0, spreadSlide: 3.6, spreadMove: 3.6, spreadWalk: 1.4, spreadAir: 6.5, bloom: 0, loud: 40, rec: { first: 3, up: 3, peak: 3, hold: 3, drift: -0.12, sway: 0.25 }, recoilRecover: 7 }),
  def({ id: 's20', name: 'METRONOME', cls: 'sniper', mode: 'semi', mag: 10, packs: 2, interval: 1 / 3, dmg: [[0, 204, 80, 64]], range: 160, speed: 4.95, reload: 2.9, reloadCommit: 2.1, equip: 0.95, adsZoom: 2.7, adsTime: 0.3, scope: 1, adsMul: 0.68,
    spreadHip: 3, spreadAds: 0, spreadSlide: 4.2, spreadMove: 4.2, spreadWalk: 1.8, spreadAir: 7, bloom: 0.9, bloomMax: 2.4, bloomRecover: 4.5, loud: 40, rec: { first: 1.9, up: 1.9, peak: 1.9, hold: 1.5, drift: 0.16, sway: 0.4 }, recoilRecover: 8 }),
  def({ id: 'x50', name: 'LONGFALL', cls: 'sniper', mode: 'bolt', mag: 5, packs: 2, interval: 1 / 0.6, dmg: [[0, 255, 150, 120]], range: 160, speed: 4.9, reload: 3.4, reloadCommit: 2.5, equip: 1.1, adsZoom: 3.4, adsTime: 0.32, scope: 2, work: [0.36, 1.18], unscope: 0.14, adsMul: 0.64,
    spreadHip: 4.5, spreadAds: 0, spreadSlide: 5, spreadMove: 5, spreadWalk: 2.2, spreadAir: 8, bloom: 0, loud: 60, rec: { first: 4.2, up: 4.2, peak: 4.2, hold: 4.2, drift: 0.15, sway: 0.3 }, recoilRecover: 5.5 }),
  def({ id: 'h2', name: 'ROLLER', cls: 'heavy', mag: 50, packs: 2, interval: 1 / 11.5, dmg: [[0, 102, 34, 29], [28, 87, 29, 24]], speed: 4.7, reload: 3.3, reloadCommit: 2.4, equip: 0.85, adsZoom: 1.2, adsTime: 0.26, adsMul: 0.7,
    spin: { up: 0.2, from: 0.6, ads: 0.8, ramp: 0.8, down: 0.5 }, heat: { shot: 1 / 46, wait: 0.4, cool: 0.36, lock: 1.8, warn: 0.65 },
    spreadHip: 0.75, spreadAds: 0.4, spreadSlide: 2.7, spreadMove: 3, spreadWalk: 1.1, spreadCrouch: 0.55, bloom: -0.02, bloomMax: 0.3, rec: { first: 0.35, up: 0.55, peak: 0.62, rise: 9, hold: 0.05, drift: 0.09, sway: 0.42, freq: 0.34 } }),
  def({ id: 'h6', name: 'ANVIL', cls: 'heavy', mag: 100, packs: 2, interval: 1 / 14.5, dmg: [[0, 95, 38, 32], [30, 77, 31, 26]], speed: 4.5, reload: 4.6, reloadCommit: 3.6, equip: 1.1, adsZoom: 1.2, adsTime: 0.3, adsMul: 0.66,
    spin: { up: 0.3, from: 0.5, ads: 0.75, ramp: 1.2, down: 0.7 }, heat: { shot: 1 / 66, wait: 0.45, cool: 0.32, lock: 2.2, warn: 0.6 },
    spreadHip: 0.9, spreadAds: 0.55, spreadSlide: 2.8, spreadMove: 3.2, spreadWalk: 1.2, spreadCrouch: 0.5, bloom: -0.015, bloomMax: 0.25, rec: { first: 0.3, up: 0.5, peak: 0.55, rise: 10, hold: 0.04, drift: -0.08, sway: 0.42, freq: 0.3 } }),
  // 手里拿的另外两样：近战和炸弹。mag 为 0 的不走开枪那一套
  /* 刀：伤害照无畏契约，轻击 50、重击 75，从背后翻倍；reach 是从眼睛到对方身体的距离，hit 是按下后多久刀到，fan 是左右扫过的角度（度） */
  def({ id: 'knife', name: 'SLIVER', cls: 'melee', slot: 2, mode: 'melee', mag: 0, interval: 0.5, dmg: [[0, 50, 50, 50]], range: 1.9, speed: 6.2, reload: 0, reloadCommit: 0, equip: 0.45, adsZoom: 1, loud: 0,
    light: { dmg: 50, reach: 1.9, hit: 0.10, every: 0.5, fan: 22 }, heavy: { dmg: 75, reach: 1.75, hit: 0.23, every: 1.05, fan: 9 }, back: 2,
    spreadHip: 0, spreadAds: 0, spreadSlide: 0, spreadMove: 0, spreadWalk: 0, spreadAir: 0, bloom: 0, rec: {} }),
  def({ id: 'c4', name: 'C4', cls: 'item', slot: 3, mode: 'semi', mag: 0, interval: 1, dmg: [[0, 0, 0, 0]], range: 1, speed: 6.15, equip: 0.45, loud: 6, rec: {} }),
].map((w) => [w.id, w]))

export const CLASSES = ['rifle', 'smg', 'shotgun', 'sniper', 'heavy', 'sidearm']
/* 按种类分组，供选枪界面用：CLASSES 决定先后，没列进去的新种类排在最后 */
export const byClass = () => [...new Set([...CLASSES, ...Object.values(WEAPONS).filter((w) => w.slot < 2).map((w) => w.cls)])].map((cls) => ({ cls, guns: Object.keys(WEAPONS).filter((k) => WEAPONS[k].cls === cls) })).filter((g) => g.guns.length)
export const DEFAULT_LOADOUT = ['nx4', 'p9']
export const validLoadout = (l) => Array.isArray(l) && l.length === 2 && WEAPONS[l[0]]?.slot === 0 && WEAPONS[l[1]]?.slot === 1
/* 手里拿的东西：0 主武器、1 副武器、2 近战、3 炸弹（只在 5v5 里） */
export const gunAt = (p, i) => (i === 3 ? 'c4' : p.load[i])
export const withKnife = (l) => [l[0], l[1], 'knife']
export const gunOf = (p) => WEAPONS[p.gun]
/* 第 k 格的枪一共还剩多少发，弹匣里的和身上带的都算 */
export const ammoOf = (p, k) => (k === p.cur ? p.mag : p.mags[k] || 0) + (p.spare[k] || 0)
export function damageAt(w, dist, zone) {
  let r = w.dmg[0]; for (const q of w.dmg) if (dist >= q[0]) r = q
  return r[zone === 'head' ? 1 : zone === 'body' ? 2 : 3]
}
