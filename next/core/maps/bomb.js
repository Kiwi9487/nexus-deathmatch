/* 5v5 爆破用的地图，和死斗的 MAPS 分开；字段含义见 index.js。grey 表示还是白方块版，画面由 client/greybox.js 生成 */
import snow from './snow.js'

export const BOMB_MAPS = {
  snow: { ...snow, grey: true, view: { ...snow.view, fog: [0.80, 0.88, 1.0, 0.0022], ambient: 1.15, wet: 0, rays: 0.16, lit: 0 }, menu: { at: [12.6, -28.7], yaw: 2.36 }, enemies: [5], crowd: 5,
    sound: { beds: [['wind', null, 1]], calls: [['creak', 25, 60, 0.6]] } },
}
