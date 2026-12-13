import { DepthPyramidBounds, depthPyramidLevel, depthPyramidCells, depthPyramidVisible } from "../depth-pyramid-culling.wgsl";
@group(0) @binding(0) var<uniform> grid: vec4u;
@group(0) @binding(1) var<storage, read> pyramid: array<f32>;
@group(0) @binding(2) var<storage, read> boxes: array<DepthPyramidBounds>;
@group(0) @binding(3) var<storage, read_write> flags: array<u32>;
@compute @workgroup_size(128) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= grid.z) { return; }
  let box = boxes[id.x];
  let r = vec4u(clamp(box.rect,vec4f(0),vec4f(grid.xyxy-1u)));
  let cells = depthPyramidCells(grid.xy,r,depthPyramidLevel(r));
  let z = vec4f(pyramid[cells.x],pyramid[cells.y],pyramid[cells.z],pyramid[cells.w]);
  flags[id.x] = select(0u, 1u, depthPyramidVisible(box,z));
}
