/* 样板新增的文案；其余沿用 src/i18n.js */
import { settings } from '../../src/config.js'
import { t as base } from '../../src/i18n.js'

const D = {
  zh: { sub: '死斗样板', play: '开始', loading: '载入场景', diff: '敌人水平', easy: '入门', normal: '标准', hard: '强敌', enemies: '敌人数量', auto: '自动', reloadNote: '更改画质会重新载入', clickResume: '点击继续', killed: '被 {n} 击倒', by: '击倒 {n}', head: '爆头', low: '弹药不足', win: '你赢了', lose: '你输了', first: '先到 {n} 分', enemy: '猎手', wait: '准备', credits: '素材与授权', k: '击杀', d: '死亡', hs: '爆头率', acc: '命中率', best: '最长连杀', keys: [['W A S D', '移动'], ['左键 / 右键', '射击 / 开镜'], ['Shift', '静步'], ['Ctrl / C', '下蹲'], ['空格', '跳跃'], ['R', '换弹'], ['Y', '检视'], ['Tab', '计分板']], failed: '载入失败，请刷新重试', nogl: '这台设备的浏览器不支持 WebGL 2，无法运行', classic: '回到原版', old: '原版' },
  en: { sub: 'Deathmatch sample', play: 'Play', loading: 'Loading scene', diff: 'Enemy skill', easy: 'Easy', normal: 'Normal', hard: 'Hard', enemies: 'Enemies', auto: 'Auto', reloadNote: 'Changing quality reloads the page', clickResume: 'Click to continue', killed: 'Eliminated by {n}', by: 'Eliminated {n}', head: 'Headshot', low: 'Low ammo', win: 'You win', lose: 'You lose', first: 'First to {n}', enemy: 'Hunter', wait: 'Get ready', credits: 'Assets and licences', k: 'Kills', d: 'Deaths', hs: 'Headshot %', acc: 'Accuracy', best: 'Best streak', keys: [['W A S D', 'Move'], ['LMB / RMB', 'Fire / Aim'], ['Shift', 'Walk'], ['Ctrl / C', 'Crouch'], ['Space', 'Jump'], ['R', 'Reload'], ['Y', 'Inspect'], ['Tab', 'Scoreboard']], failed: 'Loading failed. Refresh to try again', nogl: 'This browser does not support WebGL 2, so the game cannot run', classic: 'Classic version', old: 'Classic' },
  es: { sub: 'Muestra de duelo', play: 'Jugar', loading: 'Cargando escena', diff: 'Nivel del enemigo', easy: 'Fácil', normal: 'Normal', hard: 'Difícil', enemies: 'Enemigos', auto: 'Auto', reloadNote: 'Cambiar la calidad recarga la página', clickResume: 'Haz clic para continuar', killed: 'Te ha eliminado {n}', by: 'Has eliminado a {n}', head: 'Cabeza', low: 'Poca munición', win: 'Has ganado', lose: 'Has perdido', first: 'Primero a {n}', enemy: 'Cazador', wait: 'Prepárate', credits: 'Recursos y licencias', k: 'Bajas', d: 'Muertes', hs: '% cabeza', acc: 'Precisión', best: 'Mejor racha', keys: [['W A S D', 'Moverse'], ['Clic izq. / der.', 'Disparar / Apuntar'], ['Shift', 'Caminar'], ['Ctrl / C', 'Agacharse'], ['Espacio', 'Saltar'], ['R', 'Recargar'], ['Y', 'Inspeccionar'], ['Tab', 'Marcador']], failed: 'Error al cargar. Actualiza la página', nogl: 'Este navegador no admite WebGL 2 y el juego no puede ejecutarse', classic: 'Versión clásica', old: 'Clásica' },
}
export function s(key, vars) {
  let v = (D[settings.lang] || D.en)[key] ?? base(key)
  if (vars && typeof v === 'string') for (const k in vars) v = v.replace(`{${k}}`, vars[k])
  return v
}
