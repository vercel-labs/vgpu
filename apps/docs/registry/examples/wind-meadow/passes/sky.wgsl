import { MeadowView, meadowGlow } from "../wind-meadow.wgsl";
import { SkyViewLut, skyViewLutLuminance, skyViewLutSunDisc } from "../../../sky-view-lut/sky-view-lut.wgsl";
import { perlinNoise2 } from "../../../improved-perlin-noise/improved-perlin-noise.wgsl";
@group(0) @binding(0) var<uniform> view: MeadowView;
@group(0) @binding(1) var<uniform> sky: SkyViewLut;
@group(0) @binding(2) var transmittance: texture_2d<f32>;
@group(0) @binding(3) var skyView: texture_2d<f32>;
@group(0) @binding(4) var skySampler: sampler;
struct Vertex { @builtin(position) clip: vec4f, @location(0) ray: vec3f }
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> Vertex {
  let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  return Vertex(vec4f(q, 1, 1), view.forward + q.x * view.right + q.y * view.up);
}
fn ridge(x: f32, seed: u32) -> f32 {
  return 0.064 * perlinNoise2(vec2f(x * 3.3, 2.3), seed) + 0.012 * perlinNoise2(vec2f(x * 16.0, 0.6), seed) + 0.003 * perlinNoise2(vec2f(x * 125.0, 0.7), seed);
}
@fragment fn fs_main(v: Vertex) -> @location(0) vec4f {
  let dir = normalize(v.ray);
  let x = atan2(dir.x, -dir.z);
  let glow = meadowGlow(dir, view.sun);
  let skyColor = skyViewLutLuminance(sky, skyView, skySampler, dir) * vec3f(8.5, 7.4, 6.3);
  let disc = skyViewLutSunDisc(sky, transmittance, skySampler, dir);
  var col = skyColor + glow + min(disc,vec3f(24,16,7));
  // Stretched noise on a distant horizontal layer, drifting independently of the camera.
  let plane = dir.xz / max(0.056, dir.y) + vec2f(view.time * 0.04, 0);
  let cloudUV = plane * vec2f(0.32, 0.94);
  let vapor = perlinNoise2(cloudUV, 3u) + 0.42*perlinNoise2(cloudUV*2.7, 7u) + 0.2*perlinNoise2(cloudUV*8.1, 31u) + 0.092*perlinNoise2(cloudUV*19.2, 54u);
  let cover = smoothstep(0.05,0.8,vapor) * smoothstep(0.04,0.17,dir.y);
  col += (vec3f(0.46,0.27,0.13)+glow) * cover * 0.52;
  let far = 0.054 + ridge(x, 3u);
  let mid = 0.022 + ridge(x, 12u);
  let near = -0.012 + ridge(x, 71u);
  let fold = perlinNoise2(vec2f(x*35.0+dir.y*24.0,dir.y*8.0),44u);
  let trees = perlinNoise2(vec2f(x*260.0,dir.y*112.0),62u);
  let mist = vec3f(0.84,0.47,0.24) + glow;
  let farColor = mix(vec3f(0.29,0.21,0.19) + glow * 0.75, mist, smoothstep(0.0,0.12,far-dir.y));
  let middleColor = mix(vec3f(0.115,0.106,0.095) + glow * 0.49, mist, smoothstep(-0.015,0.16,mid-dir.y+fold*0.009));
  let closeColor = mix(vec3f(0.048,0.059,0.031) + glow * 0.27, mist, smoothstep(0.0,0.18,near-dir.y+trees*0.01+fold*0.015));
  col = mix(col, farColor, 1.0 - smoothstep(far,far+0.003,dir.y));
  col = mix(col, middleColor, 1.0 - smoothstep(mid,mid+0.002,dir.y));
  col = mix(col, closeColor, 1.0 - smoothstep(near,near+0.002,dir.y+trees*0.009));
  col = mix(vec3f(0.014,0.021,0.005), col, smoothstep(-0.21,-0.032,dir.y));
  return vec4f(col,1);
}
