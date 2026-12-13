import { octEncode, octEncodePrecise, octDecode, octWrap } from "./octahedral-encoding.wgsl";
@group(0) @binding(0) var<storage, read> inputs: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> outputs: array<vec4f>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let v = inputs[id.x];
  let p = octEncode(v.xyz);
  outputs[3u * id.x] = vec4f(p, octEncodePrecise(v.xyz, u32(v.w)));
  outputs[3u * id.x + 1u] = vec4f(octDecode(v.xy * 1.5), 0);
  outputs[3u * id.x + 2u] = vec4f(octWrap(v.xy * 3.0), 0, 0);
}
