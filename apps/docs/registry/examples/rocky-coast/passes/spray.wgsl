import { CoastCamera, coastGridUv, coastProject } from "../rocky-coast.wgsl";
import { pcgHash4d, pcgHashToUnit } from "../../../pcg-hash/pcg-hash.wgsl";
import { simplexNoise2 } from "../../../simplex-noise/simplex-noise.wgsl";
@group(0) @binding(0) var<uniform> camera: CoastCamera;
@group(0) @binding(1) var land: texture_2d<f32>;
@group(0) @binding(2) var linear: sampler;
@group(0) @binding(3) var field: texture_2d<f32>;
@group(0) @binding(4) var repeated: sampler;

struct Spray {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) opacity: f32,
  @location(2) seed: vec2f,
}

// A population of soft, wind-blown sheets at the intersection of the two grids.
// The same cell is reused throughout a flight; opacity falls to zero at wrap.
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> Spray {
  let id = i / 6u;
  let cell = vec2u(id % 160u, id / 160u);
  let h = pcgHash4d(vec4u(cell, 71u, 38u));
  let random = vec2f(pcgHashToUnit(h.x), pcgHashToUnit(h.y));
  let life = fract(camera.time * 0.76 + pcgHashToUnit(h.z));
  let d = 8.0 * exp2(4.0 * (f32(cell.y) + random.y) / 128.0);
  let p = vec2f(((f32(cell.x) + random.x) / 160.0 - 0.5) * 1.92 * d, -d);
  let floorHeight = textureSampleLevel(land, linear, coastGridUv(p), 0).r;
  let wave = textureSampleLevel(field, repeated, p / 160.0, 0).y;
  let contact = 1.0 - smoothstep(0.15, 1.6, abs(floorHeight - wave));
  let energy = contact * smoothstep(-0.22, 1.5, wave) * (1.0 - smoothstep(47.0, 80.0, d)) * smoothstep(8.0, 14.0, d);
  let corners = array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(-1,1),vec2f(1,-1),vec2f(1,1));
  let corner = corners[i % 6u];
  let scale = (0.4 + pcgHashToUnit(h.w)) * (0.54 + 0.024 * d);
  let lift = (3.4 * life * (1.0 - life) + 0.04) * scale;
  let origin = vec3f(p.x - life * scale, wave + lift, p.y + 1.8 * life * scale);
  let size = scale * (0.28 + 1.1 * life) * step(0.001, energy);
  let world = origin + size * (camera.right * corner.x + camera.up * corner.y);
  let alpha = energy * life * (1.0 - life) * 0.67;
  return Spray(coastProject(camera, world), corner, alpha, 64.0 * random);
}

@fragment fn fs_main(s: Spray) -> @location(0) vec4f {
  let p = s.uv + s.seed;
  let n = simplexNoise2(3.0 * p, 13u) + 0.54 * simplexNoise2(9.0 * p, 49u) + 0.28 * simplexNoise2(27.0 * p, 52u);
  let falloff = saturate(1.0 - dot(s.uv,s.uv));
  return vec4f(0.79, 0.91, 0.98, s.opacity * falloff * falloff * saturate(0.62 + n));
}
