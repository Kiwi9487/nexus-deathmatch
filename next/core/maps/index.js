/* 地图表：enemies 是可选的敌人数量，crowd 是默认值（大地图人多才热闹）。
 * look：fog 是空气的颜色和浓度，ambient 是阴影里的亮度倍数，wet 是地面积水的比例，rays 是逆光时光束的强度，lit 是亮着灯的房间比例
 * climbY 是能翻上去的最高处，再往上是没做内部的屋顶
 * menu：主菜单里人物站的位置 [x, z] 和朝向，镜头在他正前方；light 是给他单独打的灯和背景的调色：
 *   a、b 是身后两侧勾轮廓的灯（方向以镜头为准：右、上、朝镜头），颜色是 rim、cool，k 是正面的主光；ak、bk、kk 是亮度；sun、env、amb 是原来的阳光、反射、环境光留几成；tint、glow 是背景的染色和人物背后的光
 * sound：beds 是循环环境声和它的位置（null 表示跟着人走），calls 是偶尔响起的声音和间隔秒数 */
import { FIT } from './fit.js'
import harbor from './harbor.js'
import oldtown from './oldtown.js'
import yard from './yard.js'

const fit = (id) => (FIT[id] || []).map(([x, y, z, a, b, c, mat, grab]) => ({ c: [x, y, z], h: [a, b, c], mat, fit: !grab }))      // 顶棚、横梁、屋檐这些补上的碰撞
const map = (id, m, climbY, look, sound, menu, enemies, crowd) => ({ ...m, colliders: [...m.colliders, ...fit(id)], climbY, view: { ...m.view, ...look }, sound, menu, enemies, crowd })
export const MAPS = {
  harbor: map('harbor', harbor, 5.3, { fog: [0.95, 0.86, 0.74, 0.0018], ambient: 1.4, wet: 0.34, rays: 0.26, lit: 0.12 },
    { beds: [['wind', null, 0.7], ['surf', null, 0.6], ['sea', [null, -1, 27]]], calls: [['gull', 28, 70, 0.7], ['horn', 70, 150], ['creak', 18, 40]] }, { at: [-6, 17.5], yaw: 1.05, light: { a: [0.85, 0.45, -0.6], rim: [1, 0.62, 0.28], ak: 60, b: [-0.9, 0.35, -0.55], cool: [0.45, 0.72, 1], bk: 28, k: [-0.8, 0.55, 0.4], key: [1, 0.93, 0.84], kk: 3.6, sun: 0, env: 0.75, amb: 0.4, tint: [0.62, 0.78, 0.92], glow: [0.10, 0.12, 0.13] } }, [1, 3, 5, 7, 9], 7),
  oldtown: map('oldtown', oldtown, 5.2, { fog: [0.8, 0.62, 0.56, 0.002], ambient: 1.55, wet: 0.26, rays: 0.2, lit: 0.42 },
    { beds: [['wind', null, 0.55], ['birds', null, 0.2], ['city', null, 0.8], ['fountain', [0, 1, -1]]], calls: [['bird', 45, 110, 0.4], ['bell', 80, 160]] }, { at: [9, -1.5], yaw: 4.55, light: { a: [0.85, 0.45, -0.6], rim: [1, 0.5, 0.2], ak: 60, b: [-0.9, 0.35, -0.55], cool: [0.62, 0.72, 1], bk: 24, k: [-0.8, 0.55, 0.4], key: [1, 0.88, 0.76], kk: 3.6, sun: 0, env: 0.75, amb: 0.4, tint: [0.86, 0.70, 0.62], glow: [0.24, 0.11, 0.05] } }, [1, 3, 5, 7, 9], 7),
  yard: map('yard', yard, 2.7, { fog: [0.62, 0.74, 0.9, 0.0012], ambient: 1, wet: 0, rays: 0.12, lit: 0.06 },
    { beds: [['wind'], ['city']], calls: [['bird', 25, 70, 0.6]] }, { at: [1.5, -7.5], yaw: 1.18, light: { a: [0.85, 0.45, -0.6], rim: [1, 0.74, 0.42], ak: 60, b: [-0.9, 0.35, -0.55], cool: [0.62, 0.8, 1], bk: 28, k: [-0.8, 0.55, 0.4], key: [1, 0.95, 0.88], kk: 3.6, sun: 0, env: 0.75, amb: 0.4, tint: [0.80, 0.74, 0.66], glow: [0.16, 0.12, 0.07] } }, [1, 2, 3, 4], 2),
}
export const DEFAULT_MAP = 'harbor'
