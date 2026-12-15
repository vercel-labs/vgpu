import { cdlodMorph } from "./cdlod.wgsl";
@group(0) @binding(0) var<storage, read_write> results: array<vec2f>;
@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  let grid = vec2u(i % 8u, (i / 8u) % 8u);
  let band = select(vec2f(12,16), vec2f(0), i >= 448u);
  results[i] = cdlodMorph(grid, 11.0 + f32(i / 64u), band);
}
