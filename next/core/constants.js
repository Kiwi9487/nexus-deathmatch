/* 样板的全部手感参数。core/ 不依赖 three.js 与 DOM，浏览器和服务器跑同一份代码。 */
import { CFG } from '../../src/config.js'

export const TICK_RATE = 64
export const DT = 1 / TICK_RATE
export const HISTORY_TICKS = 32          // 命中回溯窗口（0.5 秒），联机时用于延迟补偿

export const BTN = {
  FWD: 1, BACK: 2, LEFT: 4, RIGHT: 8, JUMP: 16, CROUCH: 32, WALK: 64, FIRE: 128, ADS: 256, RELOAD: 512, INSPECT: 1024,
}

export const MATCH = {
  firstTo: CFG.match.firstTo,
  timeSec: CFG.match.timeMinutes * 60,
  respawn: 1.5,                           // 死斗要快：原版是 3 秒
  invuln: 1.0,
  countdown: CFG.match.countdown,
}

export const BODY = {
  radius: CFG.player.radius,
  height: CFG.player.height,
  crouchHeight: CFG.player.crouchHeight,
  eyeStand: CFG.player.eyeStand,
  eyeCrouch: CFG.player.eyeCrouch,
  hp: CFG.player.hp,
  armor: CFG.player.armor,
}

export const MOVE = {
  accel: 46,             // 起步：约 0.12 秒到全速
  friction: 62,          // 松键滑停：约 0.09 秒
  counter: 125,          // 反向键急停：约 0.04 秒
  airAccel: 7,
  gravity: 17.5,
  jumpV: 5.9,
  stepH: CFG.player.stepH,
  walk: 0.5,
  crouch: 0.45,
  adsMul: 0.76,
  landSlow: 0.55,        // 落地瞬间保留的速度比例，避免无代价连跳
  crouchRate: 7.5,
}

const src = CFG.weapons.m4
export const RIFLE = {
  id: 'nx4', name: 'NX-4',
  mag: src.mag,
  interval: 60 / src.rpm,
  dmg: { head: 160, body: 39, legs: 33 },
  range: 120,
  speed: src.speed,
  reload: 2.35,
  reloadCommit: 1.65,    // 过了这一刻弹匣已换好，可以取消后摇
  equip: 0.55,
  adsTime: 0.2,
  adsZoom: 1.3,
  spreadHip: 0.22, spreadAds: 0.04, spreadCrouch: 0.75,
  spreadMove: 2.6, spreadWalk: 0.9, spreadAir: 5.5,   // 度
  accurateSpeed: 0.27,   // 低于全速的这个比例算“已停稳”
  bloom: 0.075, bloomMax: 0.75, bloomRecover: 5.5,
  recoilAds: 0.82, recoilCrouch: 0.88,
  recoilRecover: 9.5,    // 停火后准星回落速度
  recoilHold: 0.13,      // 最后一发后多久开始回落
}

/* 后坐力图案（度，累计增量）：前 8 发上抬，之后左右摆动。固定图案，可以练。 */
export const RECOIL = (() => {
  const p = []
  for (let i = 0; i < 30; i++) {
    const up = i < 1 ? 0.42 : i < 4 ? 0.72 : i < 9 ? 0.86 : i < 13 ? 0.34 : 0.07
    const side = i < 3 ? 0.05 * (i % 2 ? -1 : 1) : i < 9 ? -0.13 : Math.sin((i - 9) * 0.52) * 0.62
    p.push([up, side])
  }
  return p
})()
