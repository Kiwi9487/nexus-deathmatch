/* 样板的全部手感参数。core/ 不依赖 three.js 与 DOM，浏览器和服务器跑同一份代码。 */
import { CFG } from '../../src/config.js'

export const TICK_RATE = 64
export const DT = 1 / TICK_RATE
export const HISTORY_TICKS = 32          // 命中回溯窗口（0.5 秒），联机时用于延迟补偿

export const BTN = {
  FWD: 1, BACK: 2, LEFT: 4, RIGHT: 8, JUMP: 16, CROUCH: 32, WALK: 64, FIRE: 128, ADS: 256, RELOAD: 512, INSPECT: 1024, SPRINT: 2048, DASH: 4096, RISE: 8192, USE: 16384, DROP: 32768, PLANT: 65536,      // USE：装弹、拆弹、捡枪；DROP：丢枪、丢包（只在 5v5 里有用）
}

export const MATCH = {
  firstTo: 30,                            // 死斗：先拿到这么多击杀的人赢；时间到了就是击杀最多的人
  timeSec: 300,
  respawn: 1.9,                           // 看完倒地和击杀者的镜头
  skip: 0.8,                              // 过了这么久，重新按开火或跳跃就立刻重生
  pick: 12,                               // 阵亡后挑枪最多多等这么久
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

/* 奔跑、冲刺、滑铲、攀爬，手感参照使命召唤：奔跑时枪放低，要先抬起来才能开火；
 * 冲刺更快、枪竖起来，只能维持几秒；滑铲中可以开火和开镜，能用跳跃打断并带着速度跳出去；
 * 跳起来够到边沿就双手撑上去，过程中不能用枪。 */
export const RUN = {
  sprint: 1.2, dash: 1.36, dashT: 2.4, dashBack: 0.5,      // 速度倍率；冲刺能维持的秒数，松开后每秒恢复的比例
  accel: 34,
  raise: { sidearm: 0.13, smg: 0.12, shotgun: 0.2, rifle: 0.22, sniper: 0.27, heavy: 0.32, melee: 0.1 }, raiseDash: 0.09,      // 从奔跑到能开火
  again: 0.22,                                            // 开火后隔这么久才能重新跑起来
  land: 0.8,
}
export const SLIDE = { speed: 1.5, need: 0.95, time: 0.8, glide: 0.2, drag: 6.4, end: 2.6, steer: 5, rest: 0.4, rate: 11, jump: 8.2 }
export const CLIMB = { reach: 2.0, min: 0.55, near: 0.2, over: 0.42, base: 0.26, per: 0.19, out: 2.6 }
export const HOP = { far: 1.9, tuck: 1.0, side: [0, 0.15, -0.15, 0.3, -0.3, 0.45, -0.45], per: 0.12, out: 3.2 }      // 翻过栏杆、窗台：far 是最远翻多深，tuck 是缩起身子要的净空，side 是瞄偏了左右挪多少


/* 声音能传多远（米）。只有跑动、落地、换弹、开枪会被对手听见；静步和蹲走没有声音。AI 和画面、音效都用这一份。
 * gun 是枪声距离相对 weapons.js 里 loud 的倍数 */
export const SOUND = { step: 26, land: 22, slide: 24, reload: 9, plant: 12, defuse: 16, gun: 2 }

export const AIM = {
  accurateSpeed: 0.27,   // 低于全速的这个比例算“已停稳”
  recoilCrouch: 0.88,
  buffer: 0.11,          // 半自动枪提前这么久点击也算数
}
