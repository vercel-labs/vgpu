// While a rough bake is in use: average each coarse vertex with its neighbours, a few times over. Scattered
// light varies slowly along the surface, so this removes the grain of few walks and little else. The light that
// leaves right beside where it entered can change fast; the first round sets it aside, the last adds it back.
import { BakedSubsurfaceFace } from "../types.wgsl";
struct Smooth { vertices: u32, first: u32, last: u32 }
@group(0) @binding(0) var<storage, read> faces: array<BakedSubsurfaceFace>;
@group(0) @binding(1) var<storage, read> fanStart: array<u32>;
@group(0) @binding(2) var<storage, read> fans: array<u32>;
@group(0) @binding(3) var<storage, read> shares: array<vec4f>;
@group(0) @binding(4) var<storage, read> light: array<vec4f>;
@group(0) @binding(5) var<storage, read> source: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> result: array<vec4f>;
@group(0) @binding(7) var<uniform> smoothing: Smooth;
fn value(v: u32) -> vec3f {
  if (smoothing.first == 0u) { return source[v].rgb; }
  return source[v].rgb - shares[2u * v].rgb * light[v].rgb;
}
@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let v = id.x;
  if (v >= smoothing.vertices) { return; }
  var sum = value(v) * 2.0;
  var weight = 2.0;
  for (var i = fanStart[v]; i < fanStart[v + 1u]; i++) {
    let entry = fans[i];
    let c = faces[entry >> 2u].corners;
    let k = entry & 3u;
    sum += value(c[(k + 1u) % 3u]) + value(c[(k + 2u) % 3u]);
    weight += 2.0;
  }
  sum /= weight;
  if (smoothing.last == 1u) { sum += shares[2u * v].rgb * light[v].rgb; }
  result[v] = vec4f(max(sum, vec3f(0.0)), 1.0);
}
