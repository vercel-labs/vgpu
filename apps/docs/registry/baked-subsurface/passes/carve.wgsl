// Bake, last step with a detailed mesh: turn each detailed vertex's own light into a ratio to what the coarse
// mesh gives in its place. A later rough bake of another material can then still use it.
import { BakedSubsurfaceFace } from "../types.wgsl";
struct Anchor { triangle: u32, weights: u32 }
@group(0) @binding(0) var<storage, read> anchors: array<Anchor>;
@group(0) @binding(1) var<storage, read> faces: array<BakedSubsurfaceFace>;
@group(0) @binding(2) var<storage, read> shares: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> relief: array<vec4f>;
@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&anchors)) { return; }
  let a = anchors[id.x];
  let c = faces[a.triangle].corners;
  let uv = unpack2x16unorm(a.weights);
  let whole = (1.0 - uv.x - uv.y) * shares[2u * c.x + 1u].rgb + uv.x * shares[2u * c.y + 1u].rgb + uv.y * shares[2u * c.z + 1u].rgb;
  let own = relief[id.x];
  relief[id.x] = vec4f(clamp(own.rgb / max(own.a * whole, vec3f(1e-4)), vec3f(0.25), vec3f(4.0)), 1.0);
}
