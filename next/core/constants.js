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
  respawn: 2.8,                           // 看完倒地和击杀者的镜头
  skip: 1.2,                              // 过了这么久，重新按开火或跳跃就立刻重生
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


export const AIM = {
  accurateSpeed: 0.27,   // 低于全速的这个比例算“已停稳”
  recoilCrouch: 0.88,
  buffer: 0.11,          // 半自动枪提前这么久点击也算数
}
