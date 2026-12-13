import { perlinWorley3, perlinWorleyDetail, perlinWorleyErode } from "./cloud.wgsl";
@group(0) @binding(0) var<storage, read_write> errors: array<vec4f>;
@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec3f(f32(id.x), f32(id.x*7u%64u), f32(id.x*13u%64u)) / 64.0;
  let q = p + vec3f(1,-2,3);
  let baseError = abs(perlinWorley3(p)-perlinWorley3(q));
  let detailError = abs(perlinWorleyDetail(p)-perlinWorleyDetail(q));
  errors[id.x] = vec4f(baseError.xyz + detailError + baseError.w, perlinWorleyErode(0.5,vec3f(0.5)));
}
