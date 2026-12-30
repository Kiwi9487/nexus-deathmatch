/* 单挑模式的文字；和 5v5 共用的（回合、胜负、我方对方）在 bomb-text.js */
import { settings } from '../../src/config.js'

const D = {
  zh: { size: '人数', solo: '1v1', duo: '2v2', soloH: '你和一个对手，没有队友', duoH: '你带一个 AI 队友，对面两个人', skill: 'AI 水平', skillD: 'AI 水平（队友和对手）', rule: '规则', rules: '先赢 {n} 回合', ruleH: '每回合 {t} 秒，阵亡后等下一回合',
    deal: '这回合的武器，双方相同', pistols: '手枪局', ready: '准备', left: '双方血量', ot: '占领区', open: '占领区已开启', openH: '去中间的砖亭站住 {t} 秒，或者打倒对面', capture: '占领', taking: '正在占领', losing: '对方正在占领', both: '双方都在里面', point: '赛点', swap: '换场地',
    whyWipe: '对方全部倒下', whyWiped: '我方全部倒下', whyTook: '占下了中间', whyLost: '对方占下了中间', whyMore: '时间到，我方剩余血量更多', whyLess: '时间到，对方剩余血量更多', draw: '平手', drawH: '两边一样，这回合重打', wait: '等待下一回合' },
  en: { size: 'Players', solo: '1v1', duo: '2v2', soloH: 'You against one opponent', duoH: 'You and an AI teammate against two', skill: 'AI skill', skillD: 'AI skill (both teams)', rule: 'Rules', rules: 'First to {n} rounds', ruleH: '{t}-second rounds, no respawn until the next one',
    deal: 'This round, both sides get', pistols: 'Pistols only', ready: 'Get ready', left: 'Health', ot: 'Capture zone', open: 'Capture zone is open', openH: 'Hold the brick pavilion for {t} seconds, or take them down', capture: 'Capture', taking: 'Capturing', losing: 'Enemy is capturing', both: 'Contested', point: 'Match point', swap: 'Sides switched',
    whyWipe: 'Enemy eliminated', whyWiped: 'Your side was eliminated', whyTook: 'You captured the zone', whyLost: 'The enemy captured the zone', whyMore: 'Time up. Your side had more health', whyLess: 'Time up. The enemy had more health', draw: 'Draw', drawH: 'Even health. The round is replayed', wait: 'Waiting for the next round' },
  es: { size: 'Jugadores', solo: '1v1', duo: '2v2', soloH: 'Tú contra un rival', duoH: 'Tú y un compañero de IA contra dos', skill: 'Nivel de la IA', skillD: 'Nivel de la IA (ambos equipos)', rule: 'Reglas', rules: 'Gana quien llegue a {n} rondas', ruleH: 'Rondas de {t} segundos, sin reaparición',
    deal: 'En esta ronda, los dos lados llevan', pistols: 'Solo pistolas', ready: 'Prepárate', left: 'Vida', ot: 'Zona', open: 'Zona de captura abierta', openH: 'Aguanta {t} segundos en el pabellón de ladrillo o elimina al rival', capture: 'Captura', taking: 'Capturando', losing: 'El rival está capturando', both: 'En disputa', point: 'Punto de partida', swap: 'Cambio de lado',
    whyWipe: 'Rival eliminado', whyWiped: 'Tu lado ha sido eliminado', whyTook: 'Habéis capturado la zona', whyLost: 'El rival ha capturado la zona', whyMore: 'Tiempo. Tu lado tenía más vida', whyLess: 'Tiempo. El rival tenía más vida', draw: 'Empate', drawH: 'Misma vida. Se repite la ronda', wait: 'Esperando la próxima ronda' },
}
export const d = (k, v) => { const t = (D[settings.lang] || D.en)[k]; return v ? t.replace(/\{(\w+)\}/g, (_, q) => v[q] ?? '') : t }
