/* 打包成一个可以双击打开的 HTML（只含高画质资源）：node next/tools/standalone.mjs 输出.html
 * 加 --bomb 只带 5v5 爆破和它的地图，文件小很多。 */
import fs from 'node:fs'
import path from 'node:path'
import { build } from 'vite'

const root = path.resolve(import.meta.dirname, '../..'), pub = path.join(root, 'public/next'), out = process.argv[2] || 'nexus.html'
const bomb = process.argv.includes('--bomb'), { MAPS } = await import('../core/maps/index.js'), skip = (k) => bomb && (Object.keys(MAPS).some((m) => k.startsWith(`map/${m}/`)) || /^(map\/(hi|lo)|vista)\//.test(k))
const res = await build({ root, configFile: false, base: './', logLevel: 'warn', publicDir: false, build: { write: false, target: 'esnext', assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false, rollupOptions: { input: path.join(root, 'index.html'), output: { inlineDynamicImports: true } } } })
const files = res.output, js = files.find((f) => f.type === 'chunk').code, css = files.find((f) => f.fileName.endsWith('.css')).source
const pack = {}
const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name), k = path.relative(pub, p).split(path.sep).join('/'); if (f.isDirectory()) walk(p); else if (!/(^|\/)lo\/|\.lo\.|LICENSES/.test(k) && !skip(k)) pack[k] = fs.readFileSync(p).toString('base64') } }
walk(pub)
const lic = fs.readFileSync(path.join(pub, 'LICENSES.txt'), 'utf8')
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/\s*<script type="module"[^>]*><\/script>/, '')
html = html.replace('<head>', () => '<head>\n<!--\n' + lic.replace(/--+/g, (m) => '='.repeat(m.length)) + '\n-->').replace('</head>', () => `<style>${css}</style>\n</head>`)
  .replace('</body>', () => `<script>${bomb ? "globalThis.__nxOnly='bomb';" : ''}globalThis.__nxFiles=${JSON.stringify(pack)}</script>\n<script type="module">${js.replace(/<\/script/g, '<\\/script')}</script>\n</body>`)
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); fs.writeFileSync(out, html)
console.log(out, (html.length / 1e6).toFixed(1) + ' MB')
