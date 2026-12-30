// 旧厂院的碰撞盒：跑完 build_map.py 之后 node yardcol.mjs，把 out/layout.json 写进 next/core/maps/yard.js，其余字段不动
import fs from 'node:fs'
const f = new URL('../../core/maps/yard.js', import.meta.url), s = fs.readFileSync(f, 'utf8'), { colliders } = JSON.parse(fs.readFileSync('/home/user/art/out/layout.json')), k = (v) => +v.toFixed(4)
const rows = colliders.map((b) => `    ${JSON.stringify({ c: b.c.map(k), h: b.h.map(k), yaw: k(b.yaw), mat: b.mat })},`).join('\n'), a = s.indexOf('  colliders: [\n')
fs.writeFileSync(f, s.slice(0, a) + '  colliders: [\n' + rows + '\n  ],\n}\n'); console.log('碰撞盒', colliders.length)
