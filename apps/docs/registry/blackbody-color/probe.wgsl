import { blackbodyChroma, blackbodyLuminance } from "./blackbody-color.wgsl";
@group(0) @binding(0) var<storage, read_write> results: array<vec4f>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let kelvin = 700.0 + 50.0 * f32(id.x);
  results[id.x] = vec4f(blackbodyChroma(kelvin), blackbodyLuminance(kelvin, 1500.0));
}
