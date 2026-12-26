/* 5v5 爆破的文字。at 是地点名，n 是数字，k 是按键名 */
import { settings } from '../../src/config.js'

const D = {
  zh: {
    dm: '死斗', bomb: '5v5 爆破', skill: 'AI 水平（队友和对手）', skills: ['菜鸟', '老手', '高手', '职业'], skillH: ['会慌、会乱扫，常忘了看角落', '会查角、会停下来架枪，也会失误', '枪法稳，会预瞄，懂得转点和回防', '反应快，配合好，很少失误'], len: '赛制', long: '长局', short: '短局', longH: '先赢 13 回合，约 30 分钟', shortH: '先赢 7 回合，约 15 分钟', sub: '一边装弹一边拆弹，四个 AI 队友和你一队',
    round: '第 {n} 回合', atk: '进攻', def: '防守', atkTask: '把炸弹装到 A 点或 B 点', defTask: '守住 A 点和 B 点', carry: '炸弹在你手上', swap: '换边，现在你们{k}',
    buy: '买枪', buyHint: '买枪', ready: '准备好了', readyWait: '马上开始', close: '关闭', refund: '右键退掉刚买的', refundT: '再点一次退掉', mates: '队友', poor: '钱不够', owned: '已有', armor: '护甲', light: '轻甲', heavy: '重甲', money: '金钱', time: '买枪时间', giveHint: '把主武器丢给队友',
    plant: '按住安装炸弹', planting: '正在安装', defuse: '按住拆除炸弹', defusing: '正在拆除', grab: '捡起 {n}', drop: '丢下', live: '炸弹已安装', left: '剩余 {n} 秒',
    won: '回合胜利', lost: '回合失败', whyKill: '{k}方全部倒下', whyBoom: '炸弹爆炸', whyDefuse: '炸弹已拆除', whyTime: '时间到，炸弹没有装上', victory: '胜利', defeat: '失败', match: '赛点', over: '加时',
    watch: '正在看', next: '换一个队友', gone: '等待下一回合', us: '我方', them: '对方', board: '先赢 {n} 回合', give: '丢枪', order: '指令', use: '使用', shop: '买枪',
    orders: ['去 A 点', '去 B 点', '跟着我', '守在原地', '自由行动'], stay: '守在原地',
    say: { roger: '收到', grab: '我去捡炸弹', switch: '那边人多，转 {at}', hit: '一起进 {at}', plant: '我来装，掩护我', planted: '守住 {at}', defusing: '他在拆弹', help: '{at} 人多，过去支援', retake: '准备夺回 {at}', save: '这回合保枪', defuse: '我来拆，掩护我', bomb: '{at}，带炸弹的', many: '{at}，{n} 个人', one: '{at}，一个人', down: '{at} 有队友倒下' },
  },
  en: {
    dm: 'Deathmatch', bomb: '5v5 Bomb', skill: 'AI skill (both teams)', skills: ['Rookie', 'Regular', 'Veteran', 'Pro'], skillH: ['Panics, sprays, forgets corners', 'Checks corners and holds angles, still slips up', 'Steady aim, pre-aims, rotates well', 'Fast, coordinated, rarely slips'], len: 'Length', long: 'Long', short: 'Short', longH: 'First to 13 rounds, about 30 minutes', shortH: 'First to 7 rounds, about 15 minutes', sub: 'One side plants, the other defuses. Four AI teammates play with you',
    round: 'Round {n}', atk: 'Attack', def: 'Defend', atkTask: 'Plant the bomb at A or B', defTask: 'Hold A and B', carry: 'You have the bomb', swap: 'Sides switched. You now {k}',
    buy: 'Buy', buyHint: 'Buy', ready: 'Ready', readyWait: 'Starting', close: 'Close', refund: 'Right-click to undo a purchase', refundT: 'Tap again to undo', mates: 'Team', poor: 'Not enough money', owned: 'Owned', armor: 'Armor', light: 'Light armor', heavy: 'Heavy armor', money: 'Money', time: 'Buy time', giveHint: 'Throw your primary to a teammate',
    plant: 'Hold to plant', planting: 'Planting', defuse: 'Hold to defuse', defusing: 'Defusing', grab: 'Pick up {n}', drop: 'Drop', live: 'Bomb planted', left: '{n} seconds left',
    won: 'Round won', lost: 'Round lost', whyKill: 'All {k} down', whyBoom: 'The bomb went off', whyDefuse: 'Bomb defused', whyTime: 'Time ran out before the plant', victory: 'Victory', defeat: 'Defeat', match: 'Match point', over: 'Overtime',
    watch: 'Watching', next: 'Next teammate', gone: 'Waiting for the next round', us: 'Your team', them: 'Enemy team', board: 'First to {n} rounds', give: 'DROP', order: 'ORDER', use: 'USE', shop: 'BUY',
    orders: ['Go A', 'Go B', 'Follow me', 'Hold here', 'Play freely'], stay: 'Hold here',
    say: { roger: 'Copy', grab: 'Getting the bomb', switch: 'Too many there, going {at}', hit: 'Going in, {at}', plant: 'Planting, cover me', planted: 'Hold {at}', defusing: 'They are defusing', help: 'Need help at {at}', retake: 'Retaking {at}', save: 'Save your gun', defuse: 'Defusing, cover me', bomb: 'Bomb at {at}', many: '{n} at {at}', one: 'One at {at}', down: 'Teammate down, {at}' },
  },
  es: {
    dm: 'Todos contra todos', bomb: 'Bomba 5v5', skill: 'Nivel de la IA (ambos equipos)', skills: ['Novato', 'Habitual', 'Veterano', 'Pro'], skillH: ['Se asusta, dispara sin control y olvida esquinas', 'Revisa esquinas y aguanta ángulos, aún falla', 'Buena puntería, anticipa y rota bien', 'Rápido, coordinado, casi no falla'], len: 'Duración', long: 'Larga', short: 'Corta', longH: 'Gana quien llegue a 13 rondas, unos 30 minutos', shortH: 'Gana quien llegue a 7 rondas, unos 15 minutos', sub: 'Un equipo planta y el otro desactiva. Juegas con cuatro compañeros de IA',
    round: 'Ronda {n}', atk: 'Ataque', def: 'Defensa', atkTask: 'Planta la bomba en A o B', defTask: 'Defiende A y B', carry: 'Llevas la bomba', swap: 'Cambio de lado. Ahora: {k}',
    buy: 'Comprar', buyHint: 'Comprar', ready: 'Listo', readyWait: 'Empezando', close: 'Cerrar', refund: 'Clic derecho para devolver', refundT: 'Toca otra vez para devolver', mates: 'Equipo', poor: 'Falta dinero', owned: 'Comprado', armor: 'Blindaje', light: 'Blindaje ligero', heavy: 'Blindaje pesado', money: 'Dinero', time: 'Tiempo de compra', giveHint: 'Pasa tu arma principal a un compañero',
    plant: 'Mantén para plantar', planting: 'Plantando', defuse: 'Mantén para desactivar', defusing: 'Desactivando', grab: 'Coger {n}', drop: 'Soltar', live: 'Bomba plantada', left: 'Quedan {n} segundos',
    won: 'Ronda ganada', lost: 'Ronda perdida', whyKill: '{k}: todos eliminados', whyBoom: 'La bomba ha explotado', whyDefuse: 'Bomba desactivada', whyTime: 'Se acabó el tiempo sin plantar', victory: 'Victoria', defeat: 'Derrota', match: 'Punto de partida', over: 'Prórroga',
    watch: 'Viendo a', next: 'Siguiente compañero', gone: 'Esperando la próxima ronda', us: 'Tu equipo', them: 'Rivales', board: 'Gana quien llegue a {n} rondas', give: 'SOLTAR', order: 'ORDEN', use: 'USAR', shop: 'TIENDA',
    orders: ['Id a A', 'Id a B', 'Seguidme', 'Quedaos aquí', 'Jugad libres'], stay: 'Quedaos aquí',
    say: { roger: 'Recibido', grab: 'Voy a por la bomba', switch: 'Hay muchos, vamos a {at}', hit: 'Entramos en {at}', plant: 'Planto, cubridme', planted: 'Defended {at}', defusing: 'Está desactivando', help: 'Ayuda en {at}', retake: 'Recuperamos {at}', save: 'Guardad el arma', defuse: 'Desactivo, cubridme', bomb: 'La bomba, en {at}', many: '{n} en {at}', one: 'Uno en {at}', down: 'Compañero caído, {at}' },
  },
}
export const lang = () => (settings.lang === 'zh' ? 0 : settings.lang === 'es' ? 2 : 1)
export function b(key, v) { const d = D[settings.lang] || D.en, t = key.startsWith('say.') ? d.say[key.slice(4)] : d[key]; return v && typeof t === 'string' ? t.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '') : t }
