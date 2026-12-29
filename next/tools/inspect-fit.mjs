/* 检视动作的手型微调和穿模检查。先开 dev server（5173 端口，改过模块以后要重启，否则页面里会有两份 FIT），本机装有 playwright。
 *   node next/tools/inspect-fit.mjs            逐把枪搜手型，写回 next/client/inspect-fit.js（改了某把枪的动作就重跑它）
 *   node next/tools/inspect-fit.mjs nx4,kv7    只跑这几把
 *   node next/tools/inspect-fit.mjs check all  只检查：手和手臂陷进枪里多深、在哪一段时间 */
import fs from 'node:fs'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url'
import { CLIPS } from '../client/inspect-clips.js'; import { FIT } from '../client/inspect-fit.js'
const { chromium } = createRequire(import.meta.url)('playwright'), at = (f) => fileURLToPath(new URL(f, import.meta.url))
const args = process.argv.slice(2), check = args[0] === 'check', pick = args[check ? 1 : 0], ids = !pick || pick === 'all' ? Object.keys(CLIPS) : pick.split(','), queue = ids.slice()
const OUT = at('../client/inspect-fit.js'), head = fs.readFileSync(OUT, 'utf8').split('export const')[0]

await Promise.all([0, 1, 2, 3].map(async () => {
  if (!queue.length) return
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 320, height: 180 } })
  await p.goto('http://127.0.0.1:5173/next/tools/lab.html?t=low'); await p.waitForFunction(() => window.ready); await p.evaluate(() => mv()); await p.evaluate(fs.readFileSync(at('inspect-page.js'), 'utf8'))
  for (let id; (id = queue.shift());) {
    if (check) {
      const r = await p.evaluate((id) => clipcheck(id, 6), id); console.log(`${id}  手离镜头 ${(r.near * 100).toFixed(0)} 厘米，枪离镜头 ${(r.gn * 100).toFixed(0)} 厘米`)
      for (const [k, e] of Object.entries(r.rows)) if (e.spans.length) console.log(`   ${k}  平时 ${e.base[0].toFixed(0)} 毫米，最深 ${e.max.toFixed(0)} 毫米，在 ${e.at.toFixed(2)} 秒`)
    } else {
      FIT[id] = (await p.evaluate(async (id) => fitgun(id, (await import('/next/client/inspect-fit.js')).FIT, (await import('/next/client/inspect-clips.js')).CLIPS, 40), id)).F; console.log(id)
    }
  }
  await b.close()
}))
if (!check) fs.writeFileSync(OUT, head + 'export const FIT = {\n' + Object.keys(CLIPS).map((k) => `  ${k}: { ${Object.entries(FIT[k] || {}).filter(([, v]) => v).map(([a, v]) => `${a}: ${JSON.stringify(v).replace(/,/g, ', ')}`).join(', ')} },\n`).join('') + '}\n')
