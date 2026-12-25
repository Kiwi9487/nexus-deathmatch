/* 让画面活着的小东西：阳光里漂浮的灰尘，远处屋顶上空盘旋的鸟。全部在显卡上算，每帧只更新时间 */
import * as THREE from 'three'
import { U, SUN_DIR } from './shading.js'

const BOX = 9                                                            // 灰尘跟着镜头走的立方体边长（米）
export class Alive {
  constructor(scene, q, sun) {
    this.t = { value: 0 }; this.k = { value: 1 }; const add = (m) => { m.frustumCulled = false; m.userData.noCast = true; scene.add(m); return m }
    if (q.post) {
      const n = 420, g = new THREE.InstancedBufferGeometry(), s = new Float32Array(n * 4); for (let i = 0; i < s.length; i++) s[i] = Math.random()
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('seed', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n
      this.dust = add(new THREE.Mesh(g, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
        uniforms: { t: this.t, k: this.k, nxSunMap: U.nxSunMap, nxSunMat: U.nxSunMat, nxSunW: U.nxSunW, sunC: { value: sun.color } },
        vertexShader: `attribute vec4 seed; uniform float t; uniform float k; uniform highp sampler2DShadow nxSunMap; uniform mat4 nxSunMat; uniform vec3 nxSunW; varying vec2 q; varying float a;
          void main(){ q = position.xy;
            vec3 w = seed.xyz * ${BOX.toFixed(1)} + vec3(t * 0.05 + sin(t * 0.31 + seed.w * 40.0) * 0.25, sin(t * 0.23 + seed.x * 30.0) * 0.18 - t * 0.012, cos(t * 0.27 + seed.y * 50.0) * 0.25);
            vec3 p = cameraPosition + mod(w - cameraPosition, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(2)};
            vec3 s = (nxSunMat * vec4(p, 1.0)).xyz * 0.5 + 0.5; float lit = all(greaterThan(s, vec3(0.0))) && all(lessThan(s, vec3(1.0))) ? texture(nxSunMap, s) : 1.0;
            vec3 v = p - cameraPosition; float d = length(v), c = dot(v / d, nxSunW);
            a = lit * k * (0.05 + 0.95 * pow(max(c * 0.5 + 0.5, 0.0), 7.0)) * smoothstep(${(BOX / 2).toFixed(2)}, 2.2, d) * smoothstep(0.35, 0.9, d) * (0.4 + 0.6 * seed.w) * (0.75 + 0.25 * sin(t * 2.0 + seed.z * 60.0));
            vec4 m = viewMatrix * vec4(p, 1.0); float r = max(0.0011 + 0.0014 * seed.w * seed.w, d * 0.00075); a *= pow((0.0011 + 0.0014 * seed.w * seed.w) / r, 1.4); m.xy += q * r; gl_Position = a < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * m; }`,
        fragmentShader: 'uniform vec3 sunC; varying vec2 q; varying float a; void main(){ float r = 1.0 - dot(q, q); if (r <= 0.0) discard; gl_FragColor = vec4(sunC * (r * a * 2.4), 0.0); }',
      }))); this.dust.renderOrder = 6
    }
    // 鸟：两片会扇的翅膀，三五成群绕着大圈
    const N = 26, W = [], S = [], F = [], G = new THREE.BufferGeometry()
    for (let i = 0; i < N; i++) {
      const flock = i % 3, r = Math.random, sd = [flock + r() * 0.16, r(), r(), r()]
      for (const [x, y, z] of [[0, 0, -0.32], [0.0, 0, 0.3], [0.62, 1, 0.04], [0, 0, -0.32], [-0.62, 1, 0.04], [0, 0, 0.3]]) { W.push(x, y, z); S.push(...sd); F.push(0) }
    }
    G.setAttribute('position', new THREE.Float32BufferAttribute(W, 3)); G.setAttribute('seed', new THREE.Float32BufferAttribute(S, 4))
    this.birds = add(new THREE.Mesh(G, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { t: this.t, fog: U.nxFog },
      vertexShader: `attribute vec4 seed; uniform float t; varying float d;
        void main(){ float f = floor(seed.x), o = fract(seed.x) * 6.0 + f * 2.1, R = 55.0 + f * 24.0 + seed.y * 9.0, sp = (0.115 - f * 0.018) * (f > 0.5 && f < 1.5 ? -1.0 : 1.0), a = t * sp + o;
          vec3 c = vec3(cos(a) * R + 14.0 * f, 27.0 + f * 8.0 + seed.z * 5.0 + sin(t * 0.4 + seed.w * 9.0) * 1.2, sin(a) * R * 0.8 - 10.0);
          vec3 fw = normalize(vec3(-sin(a) * sign(sp), 0.0, cos(a) * 0.8 * sign(sp))), rt = vec3(-fw.z, 0.0, fw.x); float glide = smoothstep(-0.2, 0.5, sin(t * 0.5 + seed.w * 20.0)), flap = sin(t * 11.0 + seed.w * 30.0) * mix(0.15, 1.0, glide);
          vec3 p = c + rt * position.x * (1.0 - 0.2 * abs(flap)) + fw * position.z + vec3(0.0, position.y * (0.12 + flap * 0.42) - abs(position.x) * 0.0, 0.0); d = distance(p, cameraPosition); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform vec4 fog; varying float d; void main(){ gl_FragColor = vec4(mix(vec3(0.05, 0.05, 0.055), fog.rgb, 0.25 + 0.4 * smoothstep(40.0, 130.0, d)), d); }` })))
  }
  update(dt) { this.t.value += dt }
}
