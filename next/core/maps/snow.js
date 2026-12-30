/* 雪山基地（5v5 爆破图）。西侧进攻，东侧防守；南面是悬崖和阳光，北面是山体。
 * A 停机坪在南侧高处，开阔，适合远距离；B 机库挖在北侧山体里，低三米半，封闭，适合近战。
 * 每个点三条进攻路线：
 *   A：悬崖大道（long，长直道，能架狙）、管廊（short，从中路上楼，从高处跳进点）、塔台走廊（tower，拿下中路大门后走）
 *   B：冰洞（cave，主路）、锅炉房（boiler，从中路后巷进，落在机库夹层上）、机库坡道（ramp，拿下中路大门后走）
 * 中路连着其余五条路里的四条，所以值得抢；缆车站北门的小路和冰洞里的冰缝让进攻方在两侧和中路之间转点。
 * 碰撞盒和雪地高度由 next/tools/art/snow_plan.py 生成（snow_geo.js）；这里是规则和 AI 用的点位。坐标 [x 东, y 北, z 上]，原点在西南角。 */
import { colliders, ground, plan } from './snow_geo.js'
import { clip } from './snow_clip.js'
import { FIT } from './fit.js'
import { createGround } from '../ground.js'

const size = [128, 96], land = createGround(ground, size), sloped = (axis, from, to, a, b) => ({ axis, from, to, a, b })
/* z 是地面高度；in 表示有屋顶；up 是楼上，算地面高度时不看它 */
const zones = [
  { id: 'atk', r: [4, 38, 20, 61] }, { id: 'cliff', r: [4, 15, 16, 38] }, { id: 'cliff', r: [4, 5, 37, 15.6] },
  { id: 'station', r: [37, 4, 51, 17], z: 2.2, in: true }, { id: 'link', r: [39.4, 17, 45.8, 40] }, { id: 'long', r: [51, 4.6, 76, 15] },
  { id: 'gate', r: [20, 47.6, 44, 57] }, { id: 'mid', r: [44, 39.6, 84, 47.6] }, { id: 'mid', r: [44, 47.6, 58.4, 58] }, { id: 'mid', r: [67.4, 47.6, 84, 54.4] }, { id: 'alley', r: [58.4, 54.4, 84, 58] },
  { id: 'crack', r: [45, 58, 51, 75] }, { id: 'north', r: [5.6, 61, 15, 74] }, { id: 'cave', r: [6, 74, 57, 88], in: true },
  { id: 'gallery', r: [56, 25.8, 60.4, 40], z: sloped('y', 39, 31, 3.5, 6), in: true }, { id: 'gallery', r: [56, 21, 80.2, 25.8], z: 6, in: true },
  { id: 'boiler', r: [59.6, 58, 74, 71], z: 3.5, in: true }, { id: 'tunnel', r: [57, 71, 74, 83], z: sloped('x', 57, 66, 0.7, 0), in: true },
  { id: 'A', r: [76, 4.6, 104, 34] }, { id: 'B', r: [74, 66, 102.4, 91], z: 0, in: true },
  { id: 'tower', r: [86.4, 34, 90.3, 43.6], z: sloped('y', 42, 36, 3.5, 4), in: true }, { id: 'heaven', r: [78, 34, 86.4, 43.6], z: 7.2, in: true, up: true }, { id: 'mezz', r: [74, 66, 84, 70.4], z: 3.5, in: true, up: true },
  { id: 'defmid', r: [84.6, 43.6, 106, 57] }, { id: 'ramp', r: [91.6, 57, 101, 66], z: sloped('y', 57, 66, 3.5, 0) }, { id: 'def', r: [105.6, 38.4, 122, 56] },
  { id: 'trench', r: [107.4, 22, 114.6, 39] }, { id: 'trench', r: [104, 13.4, 114.6, 22.4] },
  { id: 'garage', r: [107, 56, 114.8, 83], z: sloped('y', 59, 71, 3.5, 0), in: true }, { id: 'garage', r: [102.4, 75.2, 107.4, 82.2], z: 0, in: true },
]
const flat = (s, x, y) => (typeof s === 'number' ? s : s.a + (s.b - s.a) * Math.min(1, Math.max(0, ((s.axis === 'x' ? x : y) - s.from) / (s.to - s.from))))
/* 地面高度：雪地取高度场，屋里取地板；走不到的地方是负无穷 */
const floorAt = (x, y) => { let z = -Infinity; for (const q of zones) if (!q.up && x >= q.r[0] && x <= q.r[2] && y >= q.r[1] && y <= q.r[3]) z = Math.max(z, q.z === undefined ? land.at(x - size[0] / 2, size[1] / 2 - y) : flat(q.z, x, y)); return z }

/* 给 AI 用的点位：都是 [x, y] 或 [x, y, 高度]，look 是要盯住的方向 */
const at = (x, y, lx, ly, z, lz) => ({ p: [x, y, z], look: [lx, ly, lz] })
const tac = {
  // 进攻路线：via 是中途要经过的点，wait 是等人的位置，in 是冲进包点后的落点
  routes: {
    long: { site: 'A', via: [[10, 26], [21, 9.4], [39.4, 9.8], [49, 6.8]], wait: [[60.6, 6.6], [57, 10.6], [55, 8], [63.6, 9.2], [58.6, 13]], in: [[79, 9.4], [82.4, 14.4], [79.4, 14.4]] },
    short: { site: 'A', via: [[30, 50.6], [48, 48], [58.2, 41]], wait: [[63, 23.4], [60, 23.4], [66, 24.4], [58, 27, 6], [69, 22.4]], in: [[79.2, 23.4, 6], [82, 25.4], [79.4, 15.4]] },
    tower: { site: 'A', via: [[30, 50.6], [56, 45.4], [72, 45], [86.4, 47.6]], wait: [[88.3, 42], [87.4, 45.6], [90.4, 46.6]], in: [[88.3, 31.6], [85.4, 29.6], [92, 30.6]] },
    cave: { site: 'B', via: [[10.4, 68], [13, 79], [34, 79]], wait: [[60, 79.6], [62, 77], [59.4, 78.4], [64.4, 79.4], [54, 79.6]], in: [[77, 77.4], [77.4, 71.8], [77.4, 81.4]] },
    boiler: { site: 'B', via: [[30, 50.6], [47.6, 52], [57, 56.2], [62.8, 59.6]], wait: [[71.8, 68.2], [69.6, 69.6], [64.8, 61.4], [71.6, 61.6]], in: [[80.4, 68.4, 3.5], [91, 68.4], [82.6, 72.6]] },
    ramp: { site: 'B', via: [[30, 50.6], [56, 45.4], [72, 45], [86.4, 47.6]], wait: [[94.6, 56.4], [92.4, 54], [97.4, 57]], in: [[94, 69.4], [98.4, 70.2], [91.4, 74.4]] },
  },
  plant: { A: [[81.6, 21.6], [86.6, 18], [87.4, 24.4], [95, 24.4]], B: [[84.4, 78.4], [82.4, 81.6], [92.4, 81.4], [85.8, 73.6]] },
  // 防守站位
  hold: {
    A: [at(101.8, 6.6, 77, 9.4, undefined, 4), at(82.2, 35.4, 77, 9.4, 7.2, 4), at(101.6, 20.6, 78, 10, undefined, 4), at(86.6, 21.6, 80, 23.4, undefined, 6), at(96.4, 26.6, 79, 23, undefined, 6), at(91, 32.4, 78, 12, undefined, 4)],
    B: [at(97.4, 86.4, 74, 75.4), at(91.6, 80.8, 74, 75.4), at(83.4, 87, 74, 75.4), at(82.4, 68.4, 74, 68.2, 3.5, 3.5), at(98.8, 74.4, 74, 75.4)],
    mid: [at(89.4, 49.6, 60, 45, undefined, 3.5), at(79, 42, 50, 45, 7.2, 3.5), at(86.4, 53.2, 80, 56.4, undefined, 3.5)],
  },
  // 装好包以后进攻方回头架点；防守方回防时先在这里会合
  post: {
    A: [at(64, 9.4, 90, 18, undefined, 4), at(70.6, 23.4, 90, 22, 6, 4), at(82.6, 35.6, 92, 20, 7.2, 4), at(78.6, 13.4, 103, 18, undefined, 4), at(100.6, 5.8, 104, 18, undefined, 4)],
    B: [at(66, 78, 86, 78), at(76.4, 68.4, 96, 70, 3.5, 0), at(77, 84.6, 101, 79), at(93.4, 87, 101, 79), at(76.4, 72.4, 96, 68)],
  },
  retake: { A: [[107, 18], [88.4, 38.4], [106, 20.4], [88.4, 41]], B: [[104.6, 79], [96, 60], [105.8, 78], [94, 58.6]] },
  // 报点用的名字
  names: { atk: ['进攻出生点', 'attacker spawn', 'zona de ataque'], cliff: ['悬崖栈道', 'cliff walk', 'el acantilado'], station: ['缆车站', 'cable car', 'el teleférico'], link: ['缆车小路', 'station path', 'el sendero'], long: ['悬崖大道', 'A long', 'A larga'], gate: ['正门坡道', 'gate ramp', 'la rampa'], mid: ['中路雷达院', 'mid', 'medio'], alley: ['后巷', 'back alley', 'el callejón'], crack: ['冰缝', 'crevasse', 'la grieta'], north: ['北坡', 'north slope', 'la ladera norte'], cave: ['冰洞', 'ice cave', 'la cueva'], gallery: ['管廊', 'A short', 'A corta'], boiler: ['锅炉房', 'boiler room', 'calderas'], tunnel: ['机库隧道', 'B tunnel', 'el túnel'], A: ['A 点', 'A site', 'A'], B: ['B 点', 'B site', 'B'], tower: ['塔台走廊', 'tower hall', 'la torre'], heaven: ['塔台二楼', 'heaven', 'la cabina'], mezz: ['机库夹层', 'B catwalk', 'la pasarela'], defmid: ['防守中路', 'defender mid', 'medio de defensa'], ramp: ['机库坡道', 'hangar ramp', 'la bajada'], def: ['防守出生点', 'defender spawn', 'zona de defensa'], trench: ['雪沟', 'trench', 'la zanja'], garage: ['车库', 'garage', 'el garaje'] },
}

export default {
  size, colliders: [...colliders, { c: [63.5, 70.8, 5.35], h: [1.3, 0.05, 0.85], mat: 'rail' }, ...(FIT.snow || []).map(([x, y, z, a, b, c, mat, grab]) => ({ c: [x, y, z], h: [a, b, c], mat, fit: !grab && mat !== 'rail' }))], ground, plan, clip, floorAt, zones: zones.map((q) => { const m = [(q.r[0] + q.r[2]) / 2, (q.r[1] + q.r[3]) / 2]; return { ...q, z: q.z === undefined ? floorAt(...m) : typeof q.z === 'number' ? q.z : (q.z.a + q.z.b) / 2, in: !!q.in } }),
  navY: 7.55, climbY: 6.8, hopY: 8.5, spawnY: 4.9, start: [-53, -1], mode: 'bomb', pose: [14, 78],
  sites: { A: [79.4, 10, 97.4, 28], B: [78.4, 71.4, 96.6, 85.4] }, mark: { A: [87.4, 20.6], B: [86.4, 74.6] },
  teams: { atk: [[8, 48, 0], [8, 51, 0], [11.2, 49.4, 0], [11.2, 52.6, 0], [8, 54, 0]], def: [[118.4, 46.4, 0], [118.4, 49.4, 0], [115.2, 47.8, 0], [115.2, 51, 0], [112.4, 49.4, 0]] },
  bombAt: [13.6, 50.8], buyArea: { atk: [[4, 38, 20, 61]], def: [[84.6, 43.6, 122, 57], [76, 4.6, 114.6, 39], [78, 34, 92, 43.6], [74, 57, 114.8, 91]] },
  spawns: [[8, 48, 0], [8, 51, 0], [118.4, 46.4, 0], [118.4, 49.4, 0]], tac,
  view: { sunDir: [-0.32, 0.42, 0.85], sun: [4.7, 1, 0.86, 0.70], sky: [1.55, 2, 0], tall: [-1, 24] },
}
