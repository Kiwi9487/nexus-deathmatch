/* 省时间但不改画面的底层处理：骨骼一帧只算一次、镜头外的人不画、开打前把着色器和模型都备好 */
import * as THREE from 'three'

export const tick = { n: 0 }                             // 当前是第几帧，每次 stage.render 加一
const base = THREE.Skeleton.prototype.update
function once() { if (this.tick === tick.n) return; this.tick = tick.n; base.call(this) }

/* 同一个人的头、身体、装备各带一副一样的骨架：合成一副。影子和画面共用同一帧算好的结果，不各算一遍 */
export function shareBones(root) {
  const all = []
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return
    const k = o.skeleton, same = all.find((s) => s === k || s.bones.length === k.bones.length && s.bones.every((b, i) => b === k.bones[i] && s.boneInverses[i].equals(k.boneInverses[i])))
    if (same) o.skeleton = same; else { k.update = once; all.push(k) }
  })
}

/* 人物连枪在内的范围：站着时以腰为中心；倒下后枪会掉到别处，一起算进去 */
const S = new THREE.Sphere(), F = new THREE.Frustum(), M = new THREE.Matrix4()
function reach(c) {
  if (c.dead) { S.center.copy(c.root.position); S.center.y += 0.3; S.radius = Math.max(2.6, (c.gunP ? c.gunP.distanceTo(S.center) : 0) + 1.6) } else { S.center.copy(c.root.position); S.center.y += 0.95; S.radius = 2.2 }
  return S
}
const seen = (cam) => F.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
/* 从 roots 里挑出这个镜头看得到的；不是人物的照旧全留 */
export function visible(roots, cam) { seen(cam); return roots.filter((r) => !r.userData.who || F.intersectsSphere(reach(r.userData.who))) }

/* 备料：把 root 里的网格和贴图提前传进显存、着色器在后台编译好，真正出现在画面里的那一帧就不会顿一下。
 * 每帧开画之前处理几个网格，画到一个像素里，随后整个缓冲会清掉，看不见 */
export class Primer {
  constructor(stage) { this.stage = stage; this.list = [] }
  /* 编译完、全部传完后兑现。root 不必在场景里 */
  async add(root) {
    const { r, scene, camera } = this.stage, main = this.stage.post?.main || null
    r.setRenderTarget(main); const job = r.compileAsync(root, camera, scene); r.setRenderTarget(null); await job
    const left = []; root.traverse((o) => { if (o.isMesh) left.push(o) })
    return new Promise((done) => this.list.push({ root, left, done }))
  }
  /* 在 stage.render 里调用：此时已经选好了要画的缓冲，还没有清空 */
  run(n = 3) {
    const j = this.list[0]; if (!j) return
    const { root, left, done } = j; this.draw(root, new Set(left.splice(0, n))); if (!left.length) { this.list.shift(); done() }
  }
  draw(root, only) {
    const { r, scene, camera } = this.stage, main = this.stage.post?.main, was = [], up = root.parent, rest = scene.children.filter((o) => !o.isLight && o.visible && o !== root)
    for (const o of rest) o.visible = false
    root.traverse((o) => { was.push([o, o.visible, o.frustumCulled]); o.visible = o.isMesh ? only.has(o) : true; if (o.isMesh) o.frustumCulled = false }); if (up !== scene) scene.add(root)
    if (main) main.viewport.set(0, 0, 1, 1); else r.setViewport(0, 0, 1, 1)
    r.setRenderTarget(main || null); r.render(scene, camera)
    if (main) main.viewport.set(0, 0, main.width, main.height); else r.setViewport(0, 0, this.stage.w, this.stage.h)
    r.setRenderTarget(main || null); if (up !== scene) { scene.remove(root); up?.add(root) }
    for (const [o, v, f] of was) { o.visible = v; o.frustumCulled = f } for (const o of rest) o.visible = true
  }
  /* 载入画面里用：整个场景一次传完，之后转身看到新的一角也不用现传 */
  all() {
    const { r, scene, camera } = this.stage, main = this.stage.post?.main, was = []
    const walk = (o) => { if (o.isLight || o.userData.idle) return; was.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; o.children.forEach(walk) }; walk(scene)      // idle：这张地图用不到的（雪山以外的飘雪），贴图可能已经释放
    if (main) main.viewport.set(0, 0, 1, 1); else r.setViewport(0, 0, 1, 1)
    r.setRenderTarget(main || null); r.render(scene, camera); r.setRenderTarget(null)
    if (main) main.viewport.set(0, 0, main.width, main.height); else r.setViewport(0, 0, this.stage.w, this.stage.h)
    for (const [o, v, f] of was) { o.visible = v; o.frustumCulled = f }
  }
}
