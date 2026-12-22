// Last blue of dusk behind the trees, and the first stars.
import { Camera } from "../campfire.wgsl";
import { pcgHash3d } from "../../../pcg-hash/pcg-hash.wgsl";
import { simplexNoise2 } from "../../../simplex-noise/simplex-noise.wgsl";
@group(0) @binding(0) var<uniform> camera: Camera;
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 1.0, 1.0);
}
// Height of a far line of pines at a bearing: a row of narrow spires over a rolling base.
fn treeline(bearing: f32, spacing: f32, seed: f32) -> f32 {
  var top = 0.0;
  for (var i = -1; i <= 1; i++) {
    let k = floor(bearing / spacing) + f32(i);
    let h = vec3f(pcgHash3d(bitcast<vec3u>(vec3i(i32(k), i32(seed), 3))) >> vec3u(8u)) / 16777216.0;
    let away = abs(bearing - (k + 0.2 + 0.6 * h.x) * spacing) / spacing;
    // Boughs step in and out along each side.
    let side = away * (2.0 + 0.7 * sin(away * 34.0 + 20.0 * h.z));
    top = max(top, (0.55 + 0.65 * h.y) * (1.0 - side));
  }
  return top;
}
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = (pos.xy / camera.size * 2.0 - 1.0) * vec2f(camera.aspect, -1.0) / camera.focal;
  let d = normalize(camera.forward + camera.right * uv.x + camera.up * uv.y);
  let up = max(d.y, 0.0);
  var c = mix(vec3f(0.040, 0.075, 0.155), vec3f(0.0085, 0.017, 0.050), pow(smoothstep(0.0, 0.62, up), 0.7));
  let cloud = simplexNoise2(vec2f(atan2(d.x, -d.z) * 3.0, up * 9.0), 71u) + 0.5 * simplexNoise2(vec2f(atan2(d.x, -d.z) * 8.0, up * 21.0), 72u);
  c *= 1.0 + 0.16 * cloud;
  let grid = vec3f(d * 160.0);
  let cell = floor(grid);
  let h = pcgHash3d(bitcast<vec3u>(vec3i(cell)));
  if (h.x % 97u == 0u && up > 0.12) {
    let offset = (vec3f(h >> vec3u(24u)) / 255.0 - 0.5) * 0.5;
    let s = length(grid - cell - 0.5 - offset);
    c += vec3f(0.5, 0.58, 0.75) * f32(h.y & 255u) / 255.0 * (1.0 - smoothstep(0.05, 0.24, s));
  }
  let bearing = atan2(d.x, -d.z);
  let roll = 0.012 * simplexNoise2(vec2f(bearing * 2.4, 5.0), 73u);
  let far = 0.040 + roll + 0.060 * treeline(bearing, 0.016, 1.0);
  let mid = 0.018 - roll + 0.085 * treeline(bearing + 0.3, 0.030, 2.0);
  c = mix(c, vec3f(0.0175, 0.0320, 0.0680), 1.0 - smoothstep(-0.004, 0.004, d.y - far));
  c = mix(c, vec3f(0.0088, 0.0165, 0.0360), 1.0 - smoothstep(-0.004, 0.004, d.y - mid));
  return vec4f(c, 40.0);
}
