import { CellularNoise, cellularNoise2, cellularNoise3, cellularNoise2Tiled, cellularNoise3Tiled } from "./cellular-noise.wgsl";
@group(0) @binding(0) var<storage, read_write> results: array<vec4u>;
fn pack(c: CellularNoise) -> vec4u { return vec4u(bitcast<u32>(c.f1), bitcast<u32>(c.f2), c.id, 0u); }
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let j = i * 6u;
  let p = (vec3f(f32(i%257u), f32(i*41u%313u), f32(i*73u%349u)) - vec3f(128,156,174)) / 16.0;
  let t = vec3i(5,3,7);
  let q = p + vec3f(5,-3,7);
  results[j] = pack(cellularNoise2(p.xy));
  results[j+1u] = pack(cellularNoise3(p));
  results[j+2u] = pack(cellularNoise2Tiled(p.xy,t.xy));
  results[j+3u] = pack(cellularNoise3Tiled(p,t));
  results[j+4u] = pack(cellularNoise2Tiled(q.xy,t.xy));
  results[j+5u] = pack(cellularNoise3Tiled(q,t));
}
