/* 地图表：enemies 是可选的敌人数量，crowd 是默认值（大地图人多才热闹）。
 * look：fog 是空气的颜色和浓度，ambient 是阴影里的亮度倍数，wet 是地面积水的比例，rays 是逆光时光束的强度，lit 是亮着灯的房间比例
 * climbY 是能翻上去的最高处，再往上是没做内部的屋顶
 * menu：主菜单里人物站的位置 [x, z] 和朝向，镜头在他正前方
 * sound：beds 是循环环境声和它的位置（null 表示跟着人走），calls 是偶尔响起的声音和间隔秒数 */
import harbor from './harbor.js'
import oldtown from './oldtown.js'
import yard from './yard.js'

const map = (m, climbY, look, sound, menu, enemies, crowd) => ({ ...m, climbY, view: { ...m.view, ...look }, sound, menu, enemies, crowd })
export const MAPS = {
  harbor: map(harbor, 5.3, { fog: [0.95, 0.86, 0.74, 0.0018], ambient: 1.4, wet: 0.34, rays: 0.26, lit: 0.12 },
    { beds: [['wind', null, 0.7], ['surf', null, 0.6], ['sea', [null, -1, 27]]], calls: [['gull', 28, 70, 0.7], ['horn', 70, 150], ['creak', 18, 40]] }, { at: [-6, 17.5], yaw: 1.05 }, [1, 3, 5, 7, 9], 7),
  oldtown: map(oldtown, 4.7, { fog: [0.8, 0.62, 0.56, 0.002], ambient: 1.55, wet: 0.26, rays: 0.2, lit: 0.42 },
    { beds: [['wind', null, 0.55], ['birds', null, 0.2], ['city', null, 0.8], ['fountain', [0, 1, -1]]], calls: [['bird', 45, 110, 0.4], ['bell', 80, 160]] }, { at: [9, -1.5], yaw: 4.55 }, [1, 3, 5, 7, 9], 7),
  yard: map(yard, 2.7, { fog: [0.62, 0.74, 0.9, 0.0012], ambient: 1, wet: 0, rays: 0.12, lit: 0.06 },
    { beds: [['wind'], ['city']], calls: [['bird', 25, 70, 0.6]] }, { at: [1.5, -7.5], yaw: 1.18 }, [1, 2, 3, 4], 2),
}
export const DEFAULT_MAP = 'harbor'
