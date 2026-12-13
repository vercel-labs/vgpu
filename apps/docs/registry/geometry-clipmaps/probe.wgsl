import { ClipmapGrid, clipmapVertex } from "./clipmap.wgsl";
@group(0) @binding(0) var<uniform> grid: ClipmapGrid;
@group(0) @binding(1) var<storage, read_write> points: array<vec4f>;
@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let v = clipmapVertex(grid,id.x);
  points[2u*id.x+1u] = vec4f(v.relative,0,0);
  points[2u*id.x] = vec4f(v.xz,f32(v.level),v.blend);
}
