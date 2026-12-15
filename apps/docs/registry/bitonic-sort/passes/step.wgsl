import { bitonicSortGreater, bitonicSortWires } from "../bitonic-sort.wgsl";

struct BitonicSortStep {
  count: u32,
  stride: u32,
  mirror: u32,
  first: u32,
}

@group(0) @binding(0) var<uniform> params: BitonicSortStep;
@group(0) @binding(1) var<storage, read> source: array<vec2u>;
@group(0) @binding(2) var<storage, read_write> sorted: array<vec2u>;

@compute @workgroup_size(128)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let wires = bitonicSortWires(id.x, params.stride, params.mirror != 0u);
  // Missing wires are greater than every real pair. Every comparator
  // sends the smaller pair left, so padding never enters the array.
  if (wires.y >= params.count) {
    if (params.first != 0u && wires.x < params.count) {
      sorted[wires.x] = source[wires.x];
    }
    return;
  }
  var a: vec2u;
  var b: vec2u;
  if (params.first != 0u) {
    a = source[wires.x];
    b = source[wires.y];
  } else {
    a = sorted[wires.x];
    b = sorted[wires.y];
  }
  let swap = bitonicSortGreater(a, b);
  sorted[wires.x] = select(a, b, swap);
  sorted[wires.y] = select(b, a, swap);
}
