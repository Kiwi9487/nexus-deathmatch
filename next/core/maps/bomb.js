/* 5v5 爆破用的地图，和死斗的 MAPS 分开；字段含义见 index.js。grey 表示还是白方块版，画面由 client/greybox.js 生成 */
import snow from './snow.js'

export const BOMB_MAPS = {
  snow: { ...snow, grey: true, view: { ...snow.view, fog: [0.80, 0.88, 1.0, 0.0022], ambient: 1.15, wet: 0, rays: 0.16, lit: 0 }, menu: { at: [12.6, -28.7], yaw: 2.36, light: { a: [0.85, 0.45, -0.6], rim: [1, 0.82, 0.6], ak: 54, b: [-0.9, 0.35, -0.55], cool: [0.55, 0.78, 1], bk: 32, k: [-0.8, 0.55, 0.4], key: [0.96, 0.97, 1], kk: 3.6, sun: 0, env: 0.75, amb: 0.4, tint: [0.62, 0.72, 0.84], glow: [0.08, 0.11, 0.15] } }, enemies: [5], crowd: 5,
    sound: { beds: [['wind', null, 1]], calls: [['creak', 25, 60, 0.6]] } },
}
