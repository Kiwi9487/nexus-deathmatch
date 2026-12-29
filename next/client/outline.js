/* 敌人描边：沿着整个人的外轮廓画一圈粗细固定的线，颜色在设置里选。
 * 人物画的时候先在模板缓冲里占位，再把同一个网格沿法线撑开几个像素、只画在占位以外的地方，所以手臂、装备这些身体内侧的边不会出线。
 * 线照常受遮挡，隔着墙看不见。 */
import * as THREE from 'three'

export const LINE = { px: { value: new THREE.Vector2(0.003, 0.003) }, gain: { value: 1 } }

/* 粗细按画面高度算，分辨率不同看起来一样；最细一个像素 */
export function lineScale(w, h, k, gain) { const t = Math.max(1, k * h / 1080); LINE.px.value.set(2 * t / w, 2 * t / h); LINE.gain.value = gain }

/* 同一位置的法线合在一起：硬边、贴图接缝处撑开后才不会断开 */
export function edgeNormals(g) {
  if (g.attributes.edge) return
  const P = g.attributes.position, N = g.attributes.normal, n = P.count, at = new Map(), of = new Uint32Array(n), S = []
  for (let i = 0; i < n; i++) {
    const k = (Math.round(P.getX(i) * 4096) + 65536) * 1.7179869184e10 + (Math.round(P.getY(i) * 4096) + 65536) * 131072 + Math.round(P.getZ(i) * 4096) + 65536
    let j = at.get(k); if (j === undefined) { j = S.length; at.set(k, j); S.push(0, 0, 0) }
    of[i] = j; S[j] += N.getX(i); S[j + 1] += N.getY(i); S[j + 2] += N.getZ(i)
  }
  const A = new Int8Array(n * 4)
  for (let i = 0; i < n; i++) { const j = of[i], l = Math.hypot(S[j], S[j + 1], S[j + 2]); for (let c = 0; c < 3; c++) A[i * 4 + c] = Math.round((l > 1e-5 ? S[j + c] / l : N.getComponent(i, c)) * 127) }
  g.setAttribute('edge', new THREE.BufferAttribute(A, 4, true))
}

/* 人物自己的材质：画到哪里，模板就占到哪里 */
export function claim(m) { m.stencilWrite = true; m.stencilRef = 1; m.stencilFunc = THREE.AlwaysStencilFunc; m.stencilZPass = THREE.ReplaceStencilOp; return m }

/* color 的 xyz 是颜色，w 是人物描边的开关和强度（和身体边缘的泛光共用） */
export const lineMaterial = (color) => new THREE.ShaderMaterial({
  uniforms: { color, px: LINE.px, gain: LINE.gain },
  vertexShader: `
    attribute vec4 edge; uniform vec2 px; varying float far;
    #include <common>
    #include <skinning_pars_vertex>
    void main(){
      vec3 objectNormal = edge.xyz;
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <begin_vertex>
      #include <skinning_vertex>
      #include <project_vertex>
      vec2 d = (projectionMatrix * vec4(normalMatrix * objectNormal, 0.0)).xy / px; float l = length(d);
      gl_Position.xy += (l > 1e-5 ? d / l : vec2(0.0)) * px * gl_Position.w;
      far = gl_Position.w;
    }`,
  fragmentShader: `
    uniform vec4 color; uniform float gain; varying float far;
    void main(){
      gl_FragColor = vec4(color.rgb * gain, step(0.001, color.a) * mix(1.0, 0.62, smoothstep(18.0, 60.0, far)));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  side: THREE.DoubleSide, transparent: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthWrite: false,
  stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
})
