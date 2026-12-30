/* 快捷消息的文字。L 是圆盘上的短标签；V 是说出口的话，每条几种说法，语音就照这些字录，所以左侧文字和听到的一致。
 * V 里带 {at} 的是地点；语音只有 A、B 两个点，其他地名念不带地名的那句（键名后面加 *）。改了 V 要重跑 next/tools/voice。 */
import { settings } from '../../src/config.js'

export const L = {
  zh: { go: '一起上', a: '去 A 点', b: '去 B 点', follow: '跟着我', hold: '守在这里', back: '先撤', help: '需要支援', enemy: '这里有敌人', wait: '等一下', quiet: '放轻脚步', bag: '你们拿炸弹', bagme: '炸弹给我', gun: '给我把枪', save: '这回合省钱', keep: '保枪', free: '自由行动', nice: '打得漂亮', thanks: '谢谢', sorry: '我的错', yes: '好', no: '不行', send: '松开发送', none: '移动鼠标选择', noneT: '拖动手指选择', page: '换一组', pageT: '另一只手点一下换一组', cancel: '取消', chat: '消息' },
  en: { go: 'Go together', a: 'Go A', b: 'Go B', follow: 'Follow me', hold: 'Hold here', back: 'Fall back', help: 'Need backup', enemy: 'Enemy here', wait: 'Wait', quiet: 'Go quiet', bag: 'Take the bomb', bagme: 'Give me the bomb', gun: 'Need a gun', save: 'Save money', keep: 'Save guns', free: 'Play freely', nice: 'Nice one', thanks: 'Thanks', sorry: 'My bad', yes: 'Yes', no: 'No', send: 'Release to send', none: 'Move the mouse to pick', noneT: 'Drag to pick', page: 'More', pageT: 'Tap for more', cancel: 'Cancel', chat: 'CHAT' },
  es: { go: 'Vamos juntos', a: 'Id a A', b: 'Id a B', follow: 'Seguidme', hold: 'Quedaos aquí', back: 'Retirada', help: 'Necesito ayuda', enemy: 'Enemigo aquí', wait: 'Esperad', quiet: 'Sin ruido', bag: 'Coged la bomba', bagme: 'Dame la bomba', gun: 'Necesito un arma', save: 'Ahorrad', keep: 'Guardad armas', free: 'Jugad libres', nice: 'Bien hecho', thanks: 'Gracias', sorry: 'Culpa mía', yes: 'Sí', no: 'No', send: 'Suelta para enviar', none: 'Mueve el ratón para elegir', noneT: 'Arrastra para elegir', page: 'Más', pageT: 'Toca para ver más', cancel: 'Cancelar', chat: 'CHAT' },
}
export const V = {
  zh: {
    go: ['走，一起上！', '上上上！'], a: ['去 A 点！', '打 A，走！'], b: ['去 B 点！', '打 B，走！'], follow: ['跟着我！', '跟我来！'], hold: ['守在这里！', '就守这儿，别动！'], back: ['先撤，先撤！', '快撤！'], help: ['我需要支援！', '来个人帮我！'], enemy: ['这里有敌人！', '小心，这边有人！'], wait: ['等一下！', '先别急。'], quiet: ['放轻脚步。', '小声点，慢慢走。'], bag: ['你们拿一下炸弹。', '谁去拿包？'], bagme: ['炸弹给我。', '包给我，我来带。'], gun: ['给我买把枪！', '谁有钱，给我来一把。'], save: ['这回合省钱。', '这把别买了。'], keep: ['把枪保住！', '打不了了，保枪。'], free: ['大家自由行动。', '各打各的吧。'],
    nice: ['打得漂亮！', '漂亮！', '可以啊！'], thanks: ['谢谢！', '谢了兄弟！', '谢啦！'], sorry: ['我的错。', '不好意思。'], yes: ['好！', '行！', '没问题！'], no: ['不行！', '我走不开！', '不行，我这边有人！'],
    roger: ['收到！', '好，来了！', '明白！', '马上到！'], welcome: ['没事！', '小意思。'], grab: ['我去拿炸弹。', '包我来捡。'], plant: ['我来装，掩护我！', '我下包了，帮我看着！'], planted: ['炸弹装好了，守住！'], defusing: ['他们在拆弹！', '有人在拆包！'], defuse: ['我来拆，掩护我！', '我在拆，帮我挡一下！'],
    switch: ['那边人多，转 {at} 点！'], hit: ['进 {at} 点，一起上！'], retake: ['准备夺回 {at} 点！'], 'help@': ['{at} 点人多，快来支援！'], bomb: ['炸弹在 {at} 点！'], many: ['{at} 点，{c}个人！'], one: ['{at} 点，一个人！'], down: ['{at} 点有队友倒了！'],
    'switch*': ['那边人多，换一边！'], 'hit*': ['进点，一起上！'], 'retake*': ['准备打回去！'], 'help@*': ['这边人多，快来支援！'], 'bomb*': ['带炸弹的在这边！'], 'many*': ['这边{c}个人！'], 'one@': ['{at}，一个！'], 'many@': ['{at}，好几个！'], 'one*': ['这边有一个！', '看见一个！'], 'down*': ['有队友倒了！', '我们倒了一个！'],
    eco: ['这回合省钱，下回合全起！', '先存钱，下把再买。'], force: ['强起吧，别省了！', '钱全花了，拼一把！'], bonus: ['枪留着，先别换步枪。', '这把接着用手上的枪。'], fullbuy: ['钱够了，全起！', '这回合都买好点！'],
    gift: ['给你买了把枪，接着！', '枪给你了！'], need: ['谁给我买把枪？', '我没钱了，来把枪！'],
  },
  en: {
    go: ['Go, go, go!', "Let's move, together!"], a: ['Go to A!', "We're hitting A, move!"], b: ['Go to B!', "We're hitting B, move!"], follow: ['Follow me!', 'On me!'], hold: ['Hold here!', 'Hold this spot!'], back: ['Fall back!', 'Get out of there!'], help: ['I need backup!', 'Need some help over here!'], enemy: ['Enemy here!', 'Watch out, right here!'], wait: ['Wait!', 'Hold on a second.'], quiet: ['Keep it quiet.', 'Slow down, no noise.'], bag: ['Somebody take the bomb.', 'Pick up the bomb, guys.'], bagme: ['Give me the bomb.', "I'll carry the bomb."], gun: ['Can someone buy me a gun?', 'I need a weapon!'], save: ['Save your money this round.', "Don't buy this round."], keep: ['Save your guns!', "We can't win this, save."], free: ['Do your own thing.', 'Play it your way.'],
    nice: ['Nice shot!', 'Nice one!', 'Well played!'], thanks: ['Thanks!', 'Thanks, man!', 'Appreciate it!'], sorry: ['My bad.', 'Sorry about that.'], yes: ['Yes!', 'Sure!', 'Okay!'], no: ['Negative!', "I can't, I'm busy!", 'No, I got one here!'],
    roger: ['Copy that!', 'On my way!', 'Got it!', 'Roger!'], welcome: ['No problem!', 'Anytime.'], grab: ["I'll get the bomb.", "I've got the bomb."], plant: ['Planting, cover me!', "I'm planting, watch my back!"], planted: ['Bomb is down, hold it!'], defusing: ["They're defusing!", 'Someone is on the bomb!'], defuse: ['Defusing, cover me!', "I'm on the bomb, cover me!"],
    switch: ['Too many of them, switch to {at}!'], hit: ['Going in, {at}!'], retake: ["We're retaking {at}!"], 'help@': ['Need help at {at}!'], bomb: ['Bomb is at {at}!'], many: ['{c} at {at}!'], one: ['One at {at}!'], down: ['Man down at {at}!'],
    'switch*': ['Too many of them, switch!'], 'hit*': ['Going in, now!'], 'retake*': ["We're taking it back!"], 'help@*': ['Need help over here!'], 'bomb*': ["I see the bomb carrier!"], 'many*': ['{c} of them, over here!'], 'one@': ['One, {at}!'], 'many@': ['Several, {at}!'], 'one*': ['I see one!', 'One over here!'], 'down*': ['Man down!', 'We lost one!'],
    eco: ["Save this round, we buy next.", "Eco round, keep your money."], force: ["Force buy, spend it all!", "Let's force it, no saving!"], bonus: ["Keep your guns, no rifles yet.", "Just use what you've got."], fullbuy: ["We've got money, full buy!", "Full buy, get your rifles!"],
    gift: ['Bought you a gun, catch!', "Here, it's yours!"], need: ['Can anyone spare a gun?', "I'm broke, need a gun!"],
  },
  es: {
    go: ['¡Vamos, vamos, vamos!', '¡Todos juntos, venga!'], a: ['¡Vamos a A!', '¡A por A, venga!'], b: ['¡Vamos a B!', '¡A por B, venga!'], follow: ['¡Seguidme!', '¡Venid conmigo!'], hold: ['¡Quedaos aquí!', '¡Aguantad aquí!'], back: ['¡Retirada!', '¡Atrás, atrás!'], help: ['¡Necesito ayuda!', '¡Que venga alguien!'], enemy: ['¡Enemigo aquí!', '¡Cuidado, aquí hay uno!'], wait: ['¡Esperad!', 'Un momento.'], quiet: ['Sin hacer ruido.', 'Despacio, en silencio.'], bag: ['Que alguien coja la bomba.', 'Coged la bomba, chicos.'], bagme: ['Dame la bomba.', 'La bomba la llevo yo.'], gun: ['¿Alguien me compra un arma?', '¡Necesito un arma!'], save: ['Esta ronda ahorramos.', 'No compréis esta ronda.'], keep: ['¡Guardad las armas!', 'Esta está perdida, guardad.'], free: ['Cada uno a lo suyo.', 'Jugad como queráis.'],
    nice: ['¡Buen tiro!', '¡Muy bien!', '¡Qué bueno!'], thanks: ['¡Gracias!', '¡Gracias, tío!', '¡Muchas gracias!'], sorry: ['Culpa mía.', 'Perdón, chicos.'], yes: ['¡Sí!', '¡Vale!', '¡Claro!'], no: ['¡Negativo!', '¡No puedo, estoy liado!', '¡No, aquí tengo a uno!'],
    roger: ['¡Recibido!', '¡Voy para allá!', '¡Entendido!', '¡Ya voy!'], welcome: ['¡De nada!', 'Nada, hombre.'], grab: ['Voy a por la bomba.', 'La bomba la cojo yo.'], plant: ['¡Estoy plantando, cubridme!', '¡Planto yo, vigilad!'], planted: ['¡Bomba plantada, a defender!'], defusing: ['¡Están desactivando!', '¡Hay alguien en la bomba!'], defuse: ['¡Desactivo, cubridme!', '¡Estoy en la bomba, cubridme!'],
    switch: ['¡Hay muchos, cambiamos a {at}!'], hit: ['¡Entramos en {at}!'], retake: ['¡Vamos a recuperar {at}!'], 'help@': ['¡Ayuda en {at}!'], bomb: ['¡La bomba está en {at}!'], many: ['¡{c} en {at}!'], one: ['¡Uno en {at}!'], down: ['¡Compañero caído en {at}!'],
    'switch*': ['¡Hay muchos, cambiamos!'], 'hit*': ['¡Entramos ya!'], 'retake*': ['¡Vamos a recuperarlo!'], 'help@*': ['¡Ayuda por aquí!'], 'bomb*': ['¡Veo al de la bomba!'], 'many*': ['¡{c} por aquí!'], 'one@': ['¡Uno en {at}!'], 'many@': ['¡Varios en {at}!'], 'one*': ['¡Veo a uno!', '¡Uno por aquí!'], 'down*': ['¡Compañero caído!', '¡Hemos perdido a uno!'],
    eco: ['Ahorramos, compramos en la próxima.', 'Esta ronda, a ahorrar.'], force: ['¡Compra forzada, gastadlo todo!', '¡Nada de ahorrar, a comprar!'], bonus: ['Guardad las armas, sin fusiles aún.', 'Seguid con lo que tenéis.'], fullbuy: ['¡Hay dinero, compra completa!', '¡Comprad todos, fusiles y chaleco!'],
    gift: ['¡Te he comprado un arma, toma!', '¡Toma, para ti!'], need: ['¿Quién me compra un arma?', '¡No tengo dinero, necesito un arma!'],
  },
}
/* 带包的、倒下的队友：左侧写出地名，语音只说大意 */
const PLACE = { zh: { bomb: '带炸弹的在{at}！', down: '{at}有队友倒了！', 'help@': '{at}人多，快来支援！', switch: '那边人多，转{at}！', hit: '进{at}，一起上！', retake: '准备打回{at}！' }, en: { bomb: 'Bomb carrier, {at}!', down: 'Man down, {at}!', 'help@': 'Need help, {at}!', switch: 'Switch, {at}!', hit: 'Going in, {at}!', retake: 'Retaking, {at}!' }, es: { bomb: '¡La bomba, en {at}!', down: '¡Compañero caído en {at}!', 'help@': '¡Ayuda en {at}!', switch: '¡Cambiamos a {at}!', hit: '¡Entramos en {at}!', retake: '¡Recuperamos {at}!' } }
const ARM = { zh: { gift: '给你买了 {g}，接着！', need: '谁给我买把 {g}？' }, en: { gift: 'Bought you the {g}, catch!', need: 'Can anyone buy me the {g}?' }, es: { gift: '¡Te he comprado la {g}, toma!', need: '¿Quién me compra la {g}?' } }
/* 几个人：下标是人数，0 是数不清 */
const COUNT = { zh: ['好几', '', '两', '三', '四', '五'], en: ['Several', '', 'Two', 'Three', 'Four', 'Five'], es: ['Varios', '', 'Dos', 'Tres', 'Cuatro', 'Cinco'] }

export const tongue = () => (V[settings.lang] ? settings.lang : 'en')
export const label = (k) => L[tongue()][k] || k
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '')
/* 随机挑一种说法，但不重复最近说过的，免得两个队友接连说出同一句 */
const last = {}
function pick(k, n) { const old = last[k] ||= [], left = [...Array(n).keys()].filter((i) => !old.includes(i)), i = left[Math.floor(Math.random() * left.length)]; old.push(i); if (old.length >= Math.min(n, 3)) old.shift(); return i }
/* 一条消息说成什么：返回 { text 左侧显示的字, clip 语音名, spare 没有那段语音时改放哪段 }。
 * site 是 A 或 B；zone 是其他地方的编号，place 是它的名字；n 是人数，gun 是枪名 */
export function phrase(k, { site, zone, place, n, gun } = {}) {
  const l = tongue(), key = k === 'help' && (site || zone) ? 'help@' : k; if (!V[l][key]) return null
  const c = key === 'many' ? (COUNT[l][n] ? n : 0) : '', any = V[l][key + '*'], at = zone && place
  if (at && V[l][key + '@']) return { text: fill(V[l][key + '@'][0], { at: place }), clip: `${key}@${zone}/0`, spare: `${key}${c}*/0` }
  const form = any && !site ? key + '*' : key, list = V[l][form], i = pick(form, list.length); let text = fill(list[i], { at: site, c: COUNT[l][c] })
  if (at && PLACE[l][key]) text = fill(PLACE[l][key], { at: place }); if (gun && ARM[l][k]) text = fill(ARM[l][k], { g: gun })
  return { text, clip: `${key}${any && site ? site : ''}${c}${any && !site ? '*' : ''}/${i}` }
}
/* 只有自己会说的（圆盘上的命令），队友不用录；其余的每个队友都录一遍 */
const MINE = ['go', 'a', 'b', 'follow', 'hold', 'back', 'quiet', 'bag', 'bagme', 'gun', 'save', 'free'], BOTH = ['help', 'enemy', 'wait', 'keep', 'nice', 'thanks', 'sorry', 'yes', 'no']
/* 要录的全部句子：[语音名, 文字]。mate 为真是队友的台词；names 是地图里的地名 { 编号: 名字 } */
export function script(l, mate, names = {}) {
  const o = []
  for (const [form, list] of Object.entries(V[l])) {
    const key = form.replace(/[@*]$/, ''), end = form.slice(key.length); if (mate ? MINE.includes(form) : !MINE.includes(form) && !BOTH.includes(form)) continue
    if (end === '@' && key !== 'help') { for (const [id, at] of Object.entries(names)) if (id !== 'A' && id !== 'B') o.push([`${form}${id}/0`, fill(list[0], { at })]); continue }
    list.forEach((t, i) => { for (const c of t.includes('{c}') ? [0, 2, 3, 4, 5] : ['']) for (const at of t.includes('{at}') ? ['A', 'B'] : ['']) o.push([`${key}${key === 'help' && end ? '@' : ''}${at}${c}${end === '*' ? '*' : ''}/${i}`, fill(t, { at, c: COUNT[l][c] })]) })
  }
  return o
}
