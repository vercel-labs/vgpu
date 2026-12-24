// The lowest level: put each item's box into its slot, a hair wider, so that a ray along a face still meets it.
import { RefitBvhBounds, RefitBvhNode } from "../refit-bvh.wgsl";

@group(0) @binding(0) var<storage, read> bounds: array<RefitBvhBounds>;
@group(0) @binding(1) var<storage, read> order: array<u32>;
@group(0) @binding(2) var<storage, read_write> nodes: array<RefitBvhNode>;
override INNER: u32 = 0u;

@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (4u * id.x >= arrayLength(&order)) { return; }
  var node: RefitBvhNode;
  for (var c = 0u; c < 4u; c++) {
    let item = order[4u * id.x + c];
    var low = vec3f(1e30);
    var high = vec3f(-1e30);
    if (item < arrayLength(&bounds)) {
      let box = bounds[item];
      if (all(box.min <= box.max)) {
        let hair = max(abs(box.min), abs(box.max)) * 1e-6 + 1e-18;
        low = box.min - hair;
        high = box.max + hair;
      }
    }
    node.minX[c] = low.x;
    node.minY[c] = low.y;
    node.minZ[c] = low.z;
    node.maxX[c] = high.x;
    node.maxY[c] = high.y;
    node.maxZ[c] = high.z;
  }
  nodes[INNER + id.x] = node;
}
