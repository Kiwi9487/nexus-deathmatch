/* 自动审查的公用部分：打包、起服务、开浏览器、进游戏。由 run.mjs 调用。 */
import { spawn, execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const CI = !!process.env.GITHUB_ACTIONS
/* 要审查的那份代码：默认就是当前仓库，--root 可以指到别的副本（prove.mjs 用它查旧版本） */
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
export const ROOT = path.resolve(arg('root', path.join(import.meta.dirname, '../..')))
export const opts = { arg, flag: (k) => process.argv.includes('--' + k) }
export const load = (f) => import(pathToFileURL(path.join(ROOT, f)).href)
export const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8')
export const has = (f) => fs.existsSync(path.join(ROOT, f))

/* 每张能玩的地图：死斗的，加上 5v5 和单挑自己的 */
export async function places() {
  const { MAPS } = await load('next/core/maps/index.js'), l = Object.keys(MAPS).map((map) => ({ map, mode: 'dm' }))
  if (has('next/core/maps/bomb.js')) for (const map of Object.keys((await load('next/core/maps/bomb.js')).BOMB_MAPS)) l.push({ map, mode: 'bomb' })
  if (has('next/core/maps/duel.js')) for (const map of Object.keys((await load('next/core/maps/duel.js')).DUEL_MAPS)) l.push({ map, mode: 'duel' })
  return l
}

export const sh = (cmd, args, o = {}) => new Promise((ok) => execFile(cmd, args, { cwd: ROOT, maxBuffer: 1 << 26, ...o }, (e, out, err) => ok({ code: e ? e.code || 1 : 0, out: String(out), err: String(err) })))

/* 只读地提供打包结果；不用 vite preview，少一个要等、要关的进程 */
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain' }
export function serve(dir) {
  return new Promise((ok) => {
    const s = http.createServer((q, r) => {
      let f = path.join(dir, path.normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname))); if (f.endsWith(path.sep)) f += 'index.html'
      if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end() }
      r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r)
    }).listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${s.address().port}/`, close: () => s.close() }))
  })
}

/* 本机装的 playwright，或 CI 里临时装的 playwright-core */
function playwright() {
  for (const from of [path.join(ROOT, 'x.js'), import.meta.filename]) for (const n of ['playwright', 'playwright-core']) { try { return createRequire(from)(n) } catch { /* 换下一个 */ } }
  throw new Error('没有 playwright：先运行 npm i --no-save playwright-core')
}
const WIN = process.platform === 'win32'
export async function browser() {
  const { chromium } = playwright(), log = []
  const args = WIN ? ['--use-angle=d3d11-warp', '--ignore-gpu-blocklist', '--enable-logging=stderr', '--disable-gpu-watchdog', '--disable-gpu-shader-disk-cache'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
  const b = await chromium.launch({ channel: CI ? 'chrome' : undefined, args: [...args, '--autoplay-policy=no-user-gesture-required'],
    logger: WIN ? { isEnabled: () => true, log: (n, s, m) => { m = String(m); if (/error X\d{4}|exit_code|context lost/i.test(m) && !/--use-angle/.test(m)) log.push(m.slice(0, 600)) } } : undefined })
  b.gpuLog = log; return b
}

/* 浏览器自己的提醒，和游戏对错无关 */
const NOISE = /GPU stall due to ReadPixels|KHR_parallel_shader_compile|GPU stall|Automatic fallback to software|AudioContext was not allowed|swiftshader/i
/* 打开游戏，停在主菜单。返回的 page.bad 收集页面报的每一个错误 */
export async function open(b, url, { map, mode = 'dm', tier = 'low', view = { width: 640, height: 360 }, touch = false, lang = 'zh', opt = {}, seed = 7, scale = 1 } = {}) {
  const c = await b.newContext({ viewport: view, hasTouch: touch, isMobile: touch, deviceScaleFactor: scale }), p = await c.newPage(), bad = p.bad = []
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !NOISE.test(m.text())) bad.push(m.text().split('\n').slice(0, 2).join(' ').slice(0, 400)) })
  p.on('pageerror', (e) => bad.push('未捕获的错误：' + e.message.slice(0, 300) + ' ' + (e.stack || '').split('\n')[1]?.trim().slice(0, 120)))
  p.on('response', (r) => { if (r.status() >= 400) bad.push(`下载失败 ${r.status()}：${new URL(r.url()).pathname}`) })
  await p.addInitScript(([map, mode, lang, opt, seed]) => {
    // 固定随机数，同一份代码每次结果一样
    let a = seed; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
    HTMLCanvasElement.prototype.requestPointerLock = async function () { Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => this }); document.dispatchEvent(new Event('pointerlockchange')) }
    document.exitPointerLock = () => { Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => null }); document.dispatchEvent(new Event('pointerlockchange')) }
    localStorage.setItem('nexus-next-settings', JSON.stringify({ map, mode, lang, opt: { res: 100, adapt: false, ...opt } }))
  }, [map, mode, lang, opt, seed])
  const t0 = Date.now(); await p.goto(url + '?q=' + tier)
  // 显卡进程已经报错就不用再等，它不会自己好
  for (const end = Date.now() + (WIN ? 420000 : 120000); ;) { const st = await p.evaluate(() => window.__nx?.game.state).catch(() => null); if (st === 'menu' || st === 'failed' || b.gpuLog.some((l) => /error X/.test(l))) break; if (Date.now() > end) { bad.push('等了很久也没有进到主菜单'); break } await new Promise((r) => setTimeout(r, 150)) }
  p.ready = await p.evaluate(() => window.__nx?.game.state) === 'menu'; p.secs = (Date.now() - t0) / 1000
  if (p.ready) await p.evaluate(() => { __nx.frozen = true })
  return p
}
