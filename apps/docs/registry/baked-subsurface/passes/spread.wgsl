// Every frame, with a detailed mesh: read the coarse result at each detailed vertex, and swap the light
// that leaves right beside where it entered for the light that falls on the detail itself. `relief` holds how
// much more light each detailed vertex shows than the coarse one: more on edges, less in creases.
import { BakedSubsurfaceFace } from "../types.wgsl";
struct Anchor { triangle: u32, weights: u32 }
@group(0) @binding(0) var<storage, read> anchors: array<Anchor>;
@group(0) @binding(1) var<storage, read> faces: array<BakedSubsurfaceFace>;
@group(0) @binding(2) var<storage, read> coarse: array<vec4f>;
@group(0) @binding(3) var<storage, read> coarseLight: array<vec4f>;
@group(0) @binding(4) var<storage, read> shares: array<vec4f>;
@group(0) @binding(5) var<storage, read> light: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> scattered: array<vec4f>;
@group(0) @binding(7) var<storage, read> relief: array<vec4f>;
// 0 to 1: how foreign a borrowed relief is. At 1 only its light and dark count, not its colour.
@group(0) @binding(8) var<uniform> borrowed: f32;
@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&anchors)) { return; }
  let a = anchors[id.x];
  let c = faces[a.triangle].corners;
  let uv = unpack2x16unorm(a.weights);
  let w = vec3f(1.0 - uv.x - uv.y, uv);
  let all = w.x * coarse[c.x].rgb + w.y * coarse[c.y].rgb + w.z * coarse[c.z].rgb;
  let even = w.x * coarseLight[c.x].rgb + w.y * coarseLight[c.y].rgb + w.z * coarseLight[c.z].rgb;
  let share = w.x * shares[2u * c.x].rgb + w.y * shares[2u * c.y].rgb + w.z * shares[2u * c.z].rgb;
  let carved = mix(relief[id.x].rgb, vec3f(dot(relief[id.x].rgb, vec3f(1.0 / 3.0))), borrowed);
  scattered[id.x] = vec4f(max(vec3f(0.0), all + share * (light[id.x].rgb - even)) * carved, 1.0);
}
