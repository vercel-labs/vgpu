// Demo pass of `blelloch-scan`: stream compaction. Every live cell writes its own index at the slot the
// exclusive scan gave it: compacted[ranks[i]] = i.
import { GRID_H, GRID_W } from "./grid.wgsl";

@group(0) @binding(0) var<storage, read> flags: array<u32>;
@group(0) @binding(1) var<storage, read> ranks: array<u32>;
@group(0) @binding(2) var<storage, read_write> compacted: array<u32>;

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i < GRID_W * GRID_H && flags[i] == 1u) {
    compacted[ranks[i]] = i;
  }
}
