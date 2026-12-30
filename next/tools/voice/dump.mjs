/* 把要录的台词导出成 json：node next/tools/voice/dump.mjs 输出.json。台词在 next/client/chat-text.js，地名在各张 5v5 地图里 */
import fs from 'node:fs'
import { script } from '../../client/chat-text.js'
import { BOMB_MAPS } from '../../core/maps/bomb.js'

const out = {}
for (const [i, l] of ['zh', 'en', 'es'].entries()) { const names = {}; for (const m of Object.values(BOMB_MAPS)) for (const [k, v] of Object.entries(m.tac.names)) names[k] = v[i]; out[l] = { own: script(l, false), mate: script(l, true, names) } }
fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1))
for (const l in out) console.log(l, out[l].own.length, out[l].mate.length)
