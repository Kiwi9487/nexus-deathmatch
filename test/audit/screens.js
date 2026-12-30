/* 界面检查：把每个页面都打开一遍，用浏览器排好的实际位置来判断，字有没有被切掉、跑出屏幕、叠在一起，面板下面有没有漏出准星。 */
window.SCREENS = (() => {
  const n = window.__nx, wait = (ms) => new Promise((r) => setTimeout(r, ms)), settle = async () => { step(2); await wait(60); for (const a of document.getAnimations()) try { a.finish() } catch { /* 无限循环的动画 */ } await wait(30) }, step = (c = 6) => { for (let i = 0; i < c; i++) n.step(1 / 60) }
  const shown = (e) => { for (let o = e; o && o !== document.documentElement; o = o.parentElement) { const c = getComputedStyle(o); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) return false } return true }
  const path = (e) => { const l = []; for (let o = e; o && o.id !== 'ui' && o !== document.body && l.length < 4; o = o.parentElement) { l.unshift(o.id ? '#' + o.id : o.tagName.toLowerCase() + (typeof o.className === 'string' && o.className ? '.' + o.className.split(' ')[0] : '')); if (o.id) break } return l.join(' ') }
  const scroller = (e) => { for (let o = e.parentElement; o && o !== document.body; o = o.parentElement) { const c = getComputedStyle(o); if (/auto|scroll/.test(c.overflowY + c.overflowX)) return o } return null }
  function scan() {
    const W = innerWidth, H = innerHeight, T = [], out = [], walk = document.createTreeWalker(document.body, 4)
    while (walk.nextNode()) { const t = walk.currentNode, e = t.parentElement, s = t.textContent.trim(); if (!s || /^(STYLE|SCRIPT|OPTION|TITLE)$/.test(e.tagName) || !shown(e)) continue
      const r = document.createRange(); r.selectNodeContents(t); let b = r.getBoundingClientRect(); if (b.width < 2 || b.height < 2) continue; const sc = scroller(e), k = path(e), txt = s.slice(0, 24)
      if (sc) { const q = sc.getBoundingClientRect(); if (b.top < q.top + 2 || b.bottom > q.bottom - 2 || b.right < q.left + 2 || b.left > q.right - 2) continue }
      let clip = e; for (let o = e, i = 0; o && i < 3; o = o.parentElement, i++) if (/hidden|clip/.test(getComputedStyle(o).overflowX) && o.id !== 'ui' && o !== document.body) { clip = o; const q = o.getBoundingClientRect(); if (b.right > q.right + 2 || b.left < q.left - 2 || b.bottom > q.bottom + b.height * 0.35) out.push({ k: `切掉 ${k}`, m: `“${txt}”被切掉一截（${k}）`, b }); break }
      if (!sc && (b.left < -2 || b.right > W + 2 || b.top < -2 || b.bottom > H + 2)) out.push({ k: `出界 ${k}`, m: `“${txt}”跑出屏幕（${k}）`, b })
      T.push({ e, b, k, txt, sc, layer: e.closest('.layer, #touch-ui > *, #ui > *') }) }
    for (const [i, a] of T.entries()) for (const c of T.slice(i + 1)) { if (a.layer !== c.layer || a.e === c.e || a.sc !== c.sc || a.e.contains(c.e) || c.e.contains(a.e)) continue
      const w = Math.min(a.b.right, c.b.right) - Math.max(a.b.left, c.b.left), h = Math.min(a.b.bottom, c.b.bottom) - Math.max(a.b.top, c.b.top); if (w > 4 && h > Math.min(a.b.height, c.b.height) * 0.4) out.push({ k: `重叠 ${a.k}|${c.k}`, m: `“${a.txt}”和“${c.txt}”叠在一起（${a.k} / ${c.k}）`, b: a.b }) }
    const p = document.getElementById('panel'), open = !p.hidden || document.getElementById('hud').classList.contains('dead')
    if (open && !document.getElementById('hud').hidden) for (const id of ['cross', 'marker', 'scope']) { const e = document.getElementById(id); if (!shown(e) || !e.getClientRects().length) continue; const b = e.getBoundingClientRect(), bg = getComputedStyle(p).backgroundColor.match(/[\d.]+/g) || []; if (p.hidden || +(bg[3] ?? 1) < 0.9) out.push({ k: `露出 ${id}`, m: `面板打开时，${{ cross: '准星', marker: '命中标记', scope: '瞄准镜' }[id]}还露在画面上`, b }) }
    return out.map(({ b, ...o }) => ({ ...o, box: [b.left, b.top, b.width, b.height].map(Math.round) }))
  }
  /* 依次打开的页面。做不到的（旧版本没有的功能）会跳过 */
  const fight = () => { n.ui.el.panel.hidden = true; n.ui.el.ask.hidden = true; n.ui.view = null; n.ui.shown = null; n.game.state = 'play' }
  const L = {
    主菜单: () => { n.ui.menu() },
    制作名单: () => { n.ui.credits() },
    设置: async (hit) => { n.ui.close(); n.ui.settings('menu'); await settle(); for (const t of [...document.querySelectorAll('#panel [data-do^="page:"], #panel [data-do^="tab:"]')].map((b) => b.dataset.do)) { document.querySelector(`#panel [data-do="${t}"]`)?.click(); await settle(); hit('设置 ' + t.split(':')[1]) } n.ui.close() },
    选枪: () => { n.ui.menu(); n.ui.arsenal('menu') },
    战斗: () => { n.ui.close(); n.start(); step(10); for (const p of n.ses.state.players.slice(1)) p.name = 'MarcoPolo_1999'; const S = n.ses.state; if (S.phase !== 'live' && (!S.rd || S.mode === 'duel')) S.phase = 'live'; n.ui.kill('MarcoPolo_1999', 'NightHawk', true, false, 'nx4'); n.ui.killed('MarcoPolo_1999', true, 3); step(30) },
    战绩: () => { n.ui.board(true, n.ses.state, n.ses.me, n.five) },
    暂停: () => { n.ui.board(false, n.ses.state, n.ses.me, n.five); n.ui.paused() },
    退出确认: () => { n.ui.leave() },
    暂停里选枪: () => { n.ui.no(); n.ui.arsenal('hold') },
    阵亡: () => { fight(); const S = n.ses, me = S.me, f = S.state.players.find((p) => p !== me && (p.team === undefined || p.team !== me.team)); me.invuln = 0; me.hp = 0; me.alive = false; me.killer = f.id; me.respawnT = 9; S.events.push({ t: 'kill', id: me.id, by: f.id, zone: 'body', at: [...me.pos], dir: [0, 0, 1], gun: 'nx4' }); step(90) },
    结算: () => { n.ui.result(n.ses.me, n.ses.state, n.five) },
  }
  return async (shoot) => {
    const all = [], hit = (name) => { for (const o of scan()) if (!all.some((x) => x.k === o.k)) all.push({ ...o, where: name }) }, broke = []
    for (const [name, go] of Object.entries(L)) try { await go(hit); await settle(); hit(name); if (shoot) await shoot(name) } catch (e) { broke.push({ name, m: String(e.stack).split('\n').slice(0, 2).join(' ').slice(0, 260) }) }
    return { all, broke }
  }
})()
