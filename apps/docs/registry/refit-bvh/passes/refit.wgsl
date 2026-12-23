// One level above another: each child's box is the box around its own four children.
import { RefitBvhNode } from "../refit-bvh.wgsl";

@group(0) @binding(0) var<storage, read_write> nodes: array<RefitBvhNode>;
override FIRST: u32 = 0u;
override COUNT: u32 = 1u;
override TOP: u32 = 1u;

fn least(v: vec4f) -> f32 { return min(min(v.x, v.y), min(v.z, v.w)); }
fn most(v: vec4f) -> f32 { return max(max(v.x, v.y), max(v.z, v.w)); }

@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= COUNT) { return; }
  let k = FIRST + id.x;
  var node: RefitBvhNode;
  for (var c = 0u; c < 4u; c++) {
    let child = nodes[4u * k + TOP + c];
    node.minX[c] = least(child.minX);
    node.minY[c] = least(child.minY);
    node.minZ[c] = least(child.minZ);
    node.maxX[c] = most(child.maxX);
    node.maxY[c] = most(child.maxY);
    node.maxZ[c] = most(child.maxZ);
  }
  nodes[k] = node;
}
