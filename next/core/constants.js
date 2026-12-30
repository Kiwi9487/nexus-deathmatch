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
  respawn: 3,                             // 阵亡后自动复活；够看完倒地，再从击杀者眼里看一会儿
  skip: 0.5,                              // 过了这么久，重新按开火或跳跃就立刻复活
  pick: 12,                               // 阵亡后挑枪最多多等这么久
  invuln: 1.0,                            // 复活后的无敌时间，一开火就结束；真人和 AI 一样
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
  walk: 0.55,            // 静步：没有脚步声，见 noise.js
  crouch: 0.45,
  adsMul: 0.76,
  landSlow: 0.55,        // 落地瞬间保留的速度比例，避免无代价连跳
  crouchRate: 7.5,
}

/* 奔跑、冲刺、滑铲、攀爬，手感参照使命召唤：奔跑时枪放低，要先抬起来才能开火；
 * 冲刺比奔跑快四分之一、枪竖起来，只能维持几秒，脚步也最响；滑铲中可以开火和开镜，能用跳跃打断并带着速度跳出去，冲刺接滑铲滑得最远；
 * 跳起来够到边沿就双手撑上去，过程中不能用枪。 */
export const RUN = {
  sprint: 1.15, dash: 1.45, dashT: 2.6, dashBack: 0.5, max: 8.4,      // 速度倍率；步枪冲刺能维持的秒数，松开后每秒恢复的比例；再轻的枪也跑不过 max
  accel: 34,
  raise: { sidearm: 0.13, smg: 0.12, shotgun: 0.2, rifle: 0.22, sniper: 0.27, heavy: 0.32, melee: 0.1 }, raiseDash: 0.09,      // 从奔跑到能开火
  again: 0.22,                                            // 开火后隔这么久才能重新跑起来
  land: 0.8,
}
/* 手里东西的分量：tire 是冲刺时体力掉多快，heft 是起步、停步、转向有多利落。最高速度在各枪的 speed 里：
 * 机枪最慢，然后是狙击枪，再是霰弹枪、步枪、冲锋枪，手枪最轻，收起枪拿刀跑得最快 */
export const WEIGHT = {
  heavy: { tire: 1.45, heft: 0.76 }, sniper: { tire: 1.2, heft: 0.88 }, shotgun: { tire: 1.05, heft: 0.96 }, rifle: { tire: 1, heft: 1 },
  smg: { tire: 0.88, heft: 1.05 }, sidearm: { tire: 0.8, heft: 1.1 }, melee: { tire: 0.72, heft: 1.15 }, item: { tire: 0.8, heft: 1.1 },
}
export const SLIDE = { speed: 1.42, dash: 1.62, need: 1.04, time: 0.8, glide: 0.2, drag: 6.4, end: 2.6, steer: 5, rest: 0.4, rate: 11, jump: 8.2 }      // speed、dash：从奔跑、从冲刺滑出去的速度；need：至少跑这么快才滑得起来
export const CLIMB = { reach: 2.0, min: 0.55, near: 0.2, over: 0.42, base: 0.26, per: 0.19, out: 2.6 }
export const HOP = { far: 1.9, tuck: 1.0, side: [0, 0.15, -0.15, 0.3, -0.3, 0.45, -0.45], per: 0.12, out: 3.2 }      // 翻过栏杆、窗台：far 是最远翻多深，tuck 是缩起身子要的净空，side 是瞄偏了左右挪多少


export const AIM = {
  accurateSpeed: 0.27,   // 低于全速的这个比例算“已停稳”
  recoilCrouch: 0.88,
  buffer: 0.11,          // 半自动枪提前这么久点击也算数
}
