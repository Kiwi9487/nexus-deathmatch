/* 枪械外观：每把枪的瞄线、枪口、手型、换弹方式，以及按需加载。
 * 坐标系与手型一致：-Z 枪口，+Y 上，+X 右，单位米。kind: fp 第一人称（按画质分 hi/lo），tp 第三人称。 */
const DOWN = [0, -1, -0.12], GRIP = [0, -0.95, 0.31]
export const LOOK = {
  nx4: { rack: { at: [-0.075, -0.075, 0.035], travel: 0, part: 'catch' }, hold: 1, sight: 0.0722, z: -0.185, muzzle: [0, 0, -0.455], eject: [0.022, 0.004, -0.03], bolt: 0.052, kick: 1, sup: {}, mag: { axis: DOWN, gate: 0.05, p: [-0.045, -0.235, 0.03] } },
  kv7: { rack: { at: [0.104, 0.004, 0.012], right: true, travel: 0.06, part: 'bolt' }, sight: 0.0709, z: -0.175, muzzle: [0, 0, -0.472], eject: [0.018, 0.008, -0.03], bolt: 0.062, kick: 1.3, sup: { p: [-0.038, -0.104, -0.105] }, mag: { axis: [0, -0.9, -0.44], gate: 0.05, p: [-0.045, -0.225, 0.02] }, reticle: [1, 0.12, 0.05] },
  b5: { rack: { at: [-0.075, 0.03, -0.045], travel: 0.05, part: 'charge' }, hold: 1, sight: 0.0745, z: -0.2, muzzle: [0, 0, -0.457], eject: [0.025, 0.001, 0.196], bolt: 0.004, kick: 0.9, view: [-0.01, 0.075, -0.16, 0.22, 0.30, -0.18], sup: { p: [-0.034, -0.118, -0.085] }, mag: { axis: DOWN, gate: 0.05, p: [-0.045, -0.2, 0.235] }, reticle: [1, 0.55, 0.08] },
  d8: { rack: { at: [-0.075, -0.075, 0.035], travel: 0, part: 'catch' }, hold: 1, sight: 0.0727, z: -0.18, muzzle: [0, 0, -0.618], eject: [0.02, 0.004, -0.032], bolt: 0.055, kick: 1.5, sup: { p: [-0.038, -0.093, -0.17] }, mag: { axis: DOWN, gate: 0.045, p: [-0.045, -0.19, 0.03] }, reticle: [1, 0.12, 0.05] },
  s9: { rack: { at: [-0.075, 0.03, -0.015], travel: 0.034, part: 'charge' }, sight: 0.0677, z: -0.19, muzzle: [0, 0, -0.295], eject: [0.02, 0.006, -0.03], bolt: 0.034, kick: 0.6, shell: 0.6, sup: { kind: 'vgrip', p: [-0.022, -0.052, -0.078] }, mag: { axis: [0, -1, -0.1], gate: 0.045, p: [-0.045, -0.24, 0.04] }, reticle: [0.1, 0.9, 1] },
  p9: { hold: 1, sight: 0.0226, z: -0.33, muzzle: [0, 0, -0.228], eject: [0.014, 0.014, -0.01], bolt: 0.036, kick: 0.85, shell: 0.6, hip: [-0.022, 0.018, -0.055], view: [0, 0.055, -0.03, 0.12, 0.16, -0.24], sup: { kind: 'cup' }, mag: { axis: GRIP, gate: 0.115, p: [-0.04, -0.2, 0.125] }, pistol: true },
  r44: { sight: 0.0322, z: -0.32, muzzle: [0, 0, -0.202], eject: null, bolt: 0, kick: 2.6, hip: [-0.022, 0.012, -0.05], sup: { kind: 'cup' }, mag: { axis: [-1, -0.2, 0], pull: 0.034, p: [0, 0.006, -0.03], cyl: true }, hammer: [0.078, 0.02], pistol: true },
  g12: { sight: 0.0482, z: -0.3, muzzle: [0, 0.006, -0.522], eject: [0.02, 0.006, -0.03], bolt: 0, kick: 2.8, hull: true, sup: { p: [-0.038, -0.122, -0.2] }, shellAt: [0, -0.045, -0.02], load: [-0.03, 0.105, 0.02, 0.34, 0.30, -1.05], cycle: { kind: 'pump', part: 'charge', travel: 0.085, t: [0.17, 0.62] } },
  a12: { rack: { at: [-0.08, 0.025, -0.055], travel: 0.06, part: 'charge' }, hold: 1, sight: 0.0754, z: -0.19, muzzle: [0, 0.004, -0.436], eject: [0.026, 0.006, -0.04], bolt: 0.06, kick: 2.1, hull: true, sup: { p: [-0.036, -0.108, -0.165] }, mag: { axis: DOWN, gate: 0.045, p: [-0.06, -0.22, 0.03] }, reticle: [1, 0.55, 0.08] },
  l7: { sight: 0.064, z: -0.12, muzzle: [0, 0.007, -0.565], eject: [0.012, 0.03, -0.02], bolt: 0, kick: 2.2, sup: { p: [-0.038, -0.1, -0.12] }, shellAt: [0, -0.045, -0.04], load: [-0.03, 0.105, 0.02, 0.34, 0.30, -1.05], cycle: { kind: 'lever', part: 'charge', pivot: [0, -0.05, -0.05], t: [0.12, 0.52] } },
  x50: { sight: 0.076, z: -0.1, muzzle: [0, 0.004, -0.798], eject: [0.022, 0.006, -0.03], bolt: 0, kick: 4.2, shell: 1.5, sup: { p: [-0.04, -0.112, -0.17] }, mag: { axis: DOWN, gate: 0.045, p: [-0.05, -0.18, 0.02] }, cycle: { kind: 'bolt', part: 'bolt', travel: 0.085, t: [0.34, 1.16] } },
  h6: { rack: { at: [0.097, 0.003, 0.004], right: true, travel: 0.05, part: 'charge' }, sight: 0.0904, z: -0.2, muzzle: [0, 0, -0.645], eject: [0.024, -0.004, -0.03], bolt: 0.05, kick: 0.95, sup: { p: [-0.04, -0.112, -0.13] }, mag: { axis: [-0.25, -1, 0], gate: 0.085, p: [-0.075, -0.21, 0.03] }, reticle: [1, 0.55, 0.08] },
}

export class Arsenal {
  constructor(glb, q) { this.glb = glb; this.tier = q.tex; this.got = {}; this.wait = {} }
  file(id, kind) { return `gun/${id}.${kind === 'tp' ? 'tp' : this.tier}.glb` }
  get(id, kind) { return this.got[id + kind] || null }
  drop(id, kind) { delete this.got[id + kind]; delete this.wait[id + kind] }
  load(id, kind) {
    const k = id + kind
    return this.wait[k] ||= this.glb(this.file(id, kind)).then((g) => (this.got[k] = g.scene)).catch((e) => { delete this.wait[k]; throw e })
  }
}
