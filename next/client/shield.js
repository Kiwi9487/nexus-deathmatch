/* 复活后一秒的无敌护膜：比身体大一圈、微微透明的一层，边缘亮、中间淡，看得见里面的人；结束时从上往下碎开散掉。
 * 人物和第一人称的手、枪用同一种材质，自己和别人看到的是一回事。 */
import * as THREE from 'three'
import { LINE } from './outline.js'
import { U } from './shading.js'

export const shieldMaterial = (k, { swell = 0.014, attr = 'edge', gain = LINE.gain, thin = { value: 0.45 } } = {}) => new THREE.ShaderMaterial({
  uniforms: { k, gain, thin, time: U.nxTime },
  vertexShader: `
    ${attr === 'edge' ? 'attribute vec4 edge;' : ''} varying vec3 vN; varying vec3 vV; varying vec3 vP;
    #include <common>
    #include <skinning_pars_vertex>
    void main(){
      vec3 objectNormal = ${attr}.xyz;
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <begin_vertex>
      #include <skinning_vertex>
      vec4 mv = modelViewMatrix * vec4(transformed, 1.0); vec3 n = normalize(normalMatrix * objectNormal);
      mv.xyz += n * ${swell.toFixed(4)}; vN = n; vV = -mv.xyz; vP = (modelMatrix * vec4(transformed, 1.0)).xyz;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    uniform float k, gain, time, thin; varying vec3 vN; varying vec3 vV; varying vec3 vP;
    float h(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
    float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0);
      return mix(mix(mix(h(i), h(i + e.yxx), f.x), mix(h(i + e.xyx), h(i + e.yyx), f.x), f.y), mix(mix(h(i + e.xxy), h(i + e.yxy), f.x), mix(h(i + e.xyy), h(i + 1.0), f.x), f.y), f.z); }
    void main(){
      float f = 1.0 - clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), rim = f * f * (0.35 + 0.65 * f);
      float n = n3(vP * 26.0 + vec3(0.0, -time * 1.4, 0.0)) * 0.6 + n3(vP * 61.0) * 0.4, flow = smoothstep(0.55, 1.0, sin(vP.y * 9.0 - time * 7.0 + n * 2.0) * 0.5 + 0.5);
      float cut = 1.0 - k, edge = 1.0 - smoothstep(0.0, 0.10, n - cut * 1.15); if (n < cut * 1.15 - 0.02) discard;
      vec3 c = mix(vec3(0.30, 0.66, 1.0), vec3(0.86, 0.96, 1.0), rim) * (0.5 + 1.5 * rim + 0.4 * flow) + vec3(0.7, 0.9, 1.0) * edge * step(0.001, cut) * 1.6;
      float a = clamp(thin * (0.10 + 0.62 * rim + 0.08 * flow) + edge * step(0.001, cut) * 0.45, 0.0, 0.85);
      gl_FragColor = vec4(c * gain, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  transparent: true, depthWrite: true,
})
