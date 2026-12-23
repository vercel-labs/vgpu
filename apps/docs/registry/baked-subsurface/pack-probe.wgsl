import { bakedSubsurfacePack, bakedSubsurfaceUnpack } from "./types.wgsl";
@group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  // Brightest channel from 1e-6 to about 2; the others at fixed fractions of it.
  let top = exp2(-20.0 + 21.0 * f32(id.x) / 255.0);
  let c = top * vec3f(1.0, 0.37, 0.004);
  let d = abs(bakedSubsurfaceUnpack(bakedSubsurfacePack(c)) - c);
  out[id.x] = vec4f(c, max(d.r, max(d.g, d.b)) / top);
}
