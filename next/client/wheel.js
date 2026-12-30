/* 按住 T 的快捷消息圆盘：移动鼠标选一格，松开发出去；滚轮换一组，开火或右键取消。手机上按住“消息”拖动手指，另一根手指点一下换组。
 * 只管选哪一条，发送由 bomb.js 放进指令里。开着时鼠标不转视角，走路照常。 */
import './wheel.css'
import { label } from './chat-text.js'
import { isAtk } from '../core/rounds.js'

const P = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`
const PIN = '<path d="M12 2.8a6.7 6.7 0 0 0-6.7 6.7c0 4.7 6.7 11.7 6.7 11.7s6.7-7 6.7-11.7A6.7 6.7 0 0 0 12 2.8z"/>', site = (t) => P(`${PIN}<text class="c" x="12" y="13.1" text-anchor="middle">${t}</text>`)
/* 图标都是实心剪影，线条粗细一致，暗底亮底都认得出 */
const ICON = {
  go: P('<path d="M3.5 4.5 11 12l-7.5 7.5V15L6.5 12l-3-3zM12 4.5l7.5 7.5-7.5 7.5V15l3-3-3-3z"/>'),
  a: site('A'), b: site('B'),
  follow: P('<circle cx="8.6" cy="6.2" r="3"/><path d="M3 20v-4.6c0-3 2.2-5 5.6-5 1.8 0 3.3.6 4.3 1.6L10.6 15v5zM15 10.5l6 5-6 5v-3.2h-3.2v-3.6H15z"/>'),
  hold: P('<path d="M12 2.6 4.4 5.4v6.2c0 4.6 3.1 8.3 7.6 9.8 4.5-1.5 7.6-5.2 7.6-9.8V5.4z"/>'),
  back: P('<path d="M10 4 2.8 10.6 10 17.2v-4h4.6c2 0 3.2 1.2 3.2 2.9 0 1.6-1.2 2.9-3.2 2.9H11v2.6h3.8c3.7 0 6.2-2.3 6.2-5.5S18.5 8 14.8 8H10z"/>'),
  help: P('<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>'),
  enemy: P('<path fill-rule="evenodd" d="M10.9 1.8h2.2v2.6a7.7 7.7 0 0 1 6.5 6.5h2.6v2.2h-2.6a7.7 7.7 0 0 1-6.5 6.5v2.6h-2.2v-2.6a7.7 7.7 0 0 1-6.5-6.5H1.8v-2.2h2.6a7.7 7.7 0 0 1 6.5-6.5zM12 6.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z"/><circle cx="12" cy="12" r="2.3"/>'),
  wait: P('<path d="M6 4h4.2v16H6zM13.8 4H18v16h-4.2z"/>'),
  quiet: P('<path d="M3.5 9.2h3.7L12.5 4.5v15l-5.3-4.7H3.5zM15 9.7l1.5-1.5 2.3 2.3 2.3-2.3 1.5 1.5-2.3 2.3 2.3 2.3-1.5 1.5-2.3-2.3-2.3 2.3-1.5-1.5 2.3-2.3z"/>'),
  bag: P('<path fill-rule="evenodd" d="M8 7V4.8C8 3.8 8.8 3 9.8 3h4.4c1 0 1.8.8 1.8 1.8V7h3.4c.6 0 1.1.5 1.1 1.1v11.3c0 .6-.5 1.1-1.1 1.1H4.6c-.6 0-1.1-.5-1.1-1.1V8.1C3.5 7.5 4 7 4.6 7zm2-2v2h4V5zM7 10.5v3h6.5v-3zm9 0v1.8h1.8v-1.8zM7 15.8v1.5h10.8v-1.5z"/>'),
  gun: P('<path d="M1.8 8.5h13.7V7h1.7v1.5h5v2.3h-6.2v2.1h-2.6l1.3 5.6h-3.4l-1.3-5.6H7.9L6 16.3H1.8z"/>'),
  save: P('<path fill-rule="evenodd" d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19zm-1 3.3h2v1.3c1.7.3 2.9 1.5 3 3.2h-2.2c-.1-.9-.8-1.4-1.8-1.4s-1.7.4-1.7 1.1c0 .8.8 1 2.1 1.3 2 .4 3.8 1.1 3.8 3.2 0 1.7-1.2 2.9-3.2 3.2v1.4h-2v-1.4c-2-.3-3.3-1.5-3.4-3.5h2.3c.1 1 .9 1.6 2.2 1.6 1.1 0 1.8-.4 1.8-1.2s-.8-1.1-2.2-1.4c-1.9-.4-3.6-1-3.6-3 0-1.6 1.1-2.8 2.9-3.1z"/>'),
  free: P('<path d="M12 2l3.6 4.3h-2.3v4.4h4.4V8.4L22 12l-4.3 3.6v-2.3h-4.4v4.4h2.3L12 22l-3.6-4.3h2.3v-4.4H6.3v2.3L2 12l4.3-3.6v2.3h4.4V6.3H8.4z"/>'),
  nice: P('<path d="M2.8 10.2h4v10.3h-4zM8.3 20.5V10.3L12 2.8c1.7 0 2.8 1.2 2.8 2.9L14.2 9H20c1.2 0 2 1.1 1.7 2.2l-2 7.6c-.3 1-1.1 1.7-2.2 1.7z"/>'),
  thanks: P('<path d="M12 20.8 4.2 13c-2.1-2.1-2.1-5.4 0-7.4 2-2 5.2-2 7.2 0l.6.6.6-.6c2-2 5.2-2 7.2 0 2.1 2 2.1 5.3 0 7.4z"/>'),
  sorry: P('<path fill-rule="evenodd" d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19zM8.7 8a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zm6.6 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM7.2 17.5c.8-2.2 2.6-3.5 4.8-3.5s4 1.3 4.8 3.5l-2 .5c-.6-1.2-1.5-1.9-2.8-1.9s-2.2.7-2.8 1.9z"/>'),
  yes: P('<path d="M9.3 19.7 2.5 13l2.7-2.7 4.1 4.1 9.5-9.5 2.7 2.7z"/>'), no: P('<path d="M5.7 3 12 9.3 18.3 3 21 5.7 14.7 12l6.3 6.3-2.7 2.7L12 14.7 5.7 21 3 18.3 9.3 12 3 5.7z"/>'),
}
ICON.bagme = ICON.bag; ICON.keep = ICON.hold

/* 从正上方开始顺时针。A 总在左、B 总在右，肌肉记得住 */
const SETS = {
  duel: ['go', 'enemy', 'wait', 'help', 'hold', 'back', 'free', 'follow'],
  live: ['go', 'enemy', 'b', 'help', 'hold', 'back', 'a', 'follow'], down: ['go', 'enemy', 'quiet', 'help', 'hold', 'back', 'wait', 'follow'],
  buyAtk: ['gun', 'go', 'b', 'save', 'hold', 'bag', 'a', 'follow'], buyDef: ['gun', 'go', 'b', 'save', 'hold', 'quiet', 'a', 'follow'],
  talk: ['nice', 'thanks', 'yes', 'wait', 'sorry', 'quiet', 'no', 'free'], talkLate: ['nice', 'thanks', 'yes', 'keep', 'sorry', 'quiet', 'no', 'free'],
}
const ORDER = { A: 'a', B: 'b', stay: 'hold' }
const R0 = 88, R1 = 190, GAP = 2.4, DEAD = 34, MAX = 120, STEP = Math.PI / 4, TAU = Math.PI * 2
const at = (r, a) => `${(Math.sin(a) * r).toFixed(2)} ${(-Math.cos(a) * r).toFixed(2)}`
/* 一格扇形：两边留等宽的缝，不是等角的缝，看起来才整齐 */
const slice = (i) => { const c = i * STEP, h = STEP / 2, o = GAP / R1, n = GAP / R0; return `M${at(R1, c - h + o)}A${R1} ${R1} 0 0 1 ${at(R1, c + h - o)}L${at(R0, c + h - n)}A${R0} ${R0} 0 0 0 ${at(R0, c - h + n)}Z` }

export class Wheel {
  constructor(hud) {
    hud.insertAdjacentHTML('beforeend', `<div id="wheel" hidden><div class="pad"></div><svg class="ring" viewBox="-200 -200 400 400"><g>${SETS.live.map((_, i) => `<path d="${slice(i)}"/>`).join('')}</g><g class="aim"><path d="M0 -${R0 - 5}L6.5 -${R0 - 16}H-6.5Z"/></g></svg><div class="lab"></div><div class="foot"><b></b><span></span></div></div>`)
    const r = this.el = hud.querySelector('#wheel'), q = (x) => r.querySelector(x); this.cut = [...r.querySelectorAll('.ring g:first-child path')]; this.aim = q('.aim'); this.lab = q('.lab'); this.foot = q('.foot'); this.on = false; this.pick = -1
  }
  open(st, me) { if (this.on) return; this.on = true; this.page = 0; this.x = this.y = 0; this.st = st; this.me = me; this.el.hidden = false; document.body.classList.add('chatting'); this._fill() }
  close() { if (!this.on) return; this.on = false; this.pick = -1; this.el.hidden = true; document.body.classList.remove('chatting') }
  turn() { this.page ^= 1; this.x = this.y = 0; this._fill() }
  /* 现在该给哪八条：看阶段、攻守、炸弹在谁手上，正在执行的命令变成“自由行动” */
  _keys() {
    const { st, me } = this, B = st.rd.bomb, buy = st.phase === 'buy', atk = isAtk(st, me), now = st.rd.order?.[me.team]?.k, cur = ORDER[now] || now
    if (st.mode === 'duel' && !this.page && st.phase !== 'after') return { list: SETS.duel, cur: SETS.duel.indexOf(cur) }
    if (this.page || st.phase === 'after') return { list: this.page && st.phase === 'after' ? SETS.live : B.st === 'live' ? SETS.talkLate : SETS.talk }
    const list = (buy ? (atk ? SETS.buyAtk : SETS.buyDef) : B.st === 'live' ? SETS.down : SETS.live).map((k) => (k === 'bag' && B.st === 'held' && B.id !== me.id ? 'bagme' : k)), i = list.indexOf(cur)
    if (i >= 0) list[i] = 'free'; return { list, cur: i }
  }
  _fill() {
    const { list, cur = -1 } = this._keys(); this.keys = list; this.pick = -1
    this.lab.innerHTML = list.map((k, i) => { const a = i * STEP, r = (R0 + R1) / 2; return `<div class="${i === cur ? 'cur' : ''}" style="left:${(50 + Math.sin(a) * r / 4).toFixed(2)}%;top:${(50 - Math.cos(a) * r / 4).toFixed(2)}%">${ICON[k]}<span>${label(k)}</span></div>` }).join('')
    this.cut.forEach((p, i) => p.classList.toggle('cur', i === cur)); this._show()
  }
  /* 鼠标走过的路累加成一根指针；往回拉马上有反应，不会甩过头 */
  move(dx, dy) {
    if (!(dx || dy)) return; this.x += dx; this.y += dy; const l = Math.hypot(this.x, this.y); if (l > MAX) { this.x *= MAX / l; this.y *= MAX / l }
    let a = Math.atan2(this.x, -this.y); if (a < 0) a += TAU; this.a = a; let n = l < DEAD ? -1 : Math.round(a / STEP) % 8
    if (n >= 0 && this.pick >= 0 && n !== this.pick) { const d = Math.abs(((a - this.pick * STEP + Math.PI * 3) % TAU) - Math.PI); if (d < STEP / 2 + 0.06) n = this.pick }      // 压在分界线上时不来回跳
    this.aim.style.transform = `rotate(${a}rad)`; if (n !== this.pick) { this.pick = n; this._show(); return n >= 0 }
  }
  _show() {
    const n = this.pick, t = document.body.classList.contains('touch'); this.cut.forEach((p, i) => p.classList.toggle('on', i === n)); [...this.lab.children].forEach((e, i) => e.classList.toggle('on', i === n)); this.el.classList.toggle('sel', n >= 0)
    this.foot.firstChild.textContent = label(n >= 0 ? 'send' : t ? 'noneT' : 'none'); this.foot.lastChild.innerHTML = `<i class="${this.page ? '' : 'on'}"></i><i class="${this.page ? 'on' : ''}"></i><em>${label(t ? 'pageT' : 'page')}</em>`
  }
  /* 松开：返回选中的键，没选就是 null */
  release() { const k = this.pick >= 0 ? this.keys[this.pick] : null; this.close(); return k }
}
export { ICON }
