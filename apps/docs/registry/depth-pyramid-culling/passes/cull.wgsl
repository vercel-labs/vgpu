import { DepthPyramidBounds, depthPyramidVisible } from "../depth-pyramid-culling.wgsl";
@group(0) @binding(0) var<uniform> grid: vec4u;
@group(0) @binding(1) var<storage, read> pyramid: array<f32>;
@group(0) @binding(2) var<storage, read> boxes: array<DepthPyramidBounds>;
@group(0) @binding(3) var<storage, read_write> flags: array<u32>;
@compute @workgroup_size(128) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= grid.z) { return; }
  let box = boxes[id.x];
  let r = vec4u(box.rect);
  let span = max(r.z - r.x, r.w - r.y) + 1u;
  var size = grid.xy;
  var base = 0u;
  var cell = 1u;
  while (cell < span) {
    base += size.x * size.y;
    size = (size + 1u) / 2u;
    cell *= 2u;
  }
  let q = r / cell;
  let top = base + q.y * size.x;
  let bottom = base + q.w * size.x;
  let z = vec4f(pyramid[top+q.x], pyramid[top+q.z], pyramid[bottom+q.x], pyramid[bottom+q.z]);
  flags[id.x] = select(0u, 1u, depthPyramidVisible(box,z));
}
