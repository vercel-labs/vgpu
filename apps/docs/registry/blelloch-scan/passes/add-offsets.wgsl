// Pass 2 of `blelloch-scan` at one level: adds to every value of block b of `scanned` the scanned total
// of the blocks before it, `offsets[b]` (the next level's result).
import { BLELLOCH_SCAN_BLOCK, BLELLOCH_SCAN_THREADS } from "../blelloch-scan.wgsl";

struct Level {
  count: u32,
  inclusive: u32,
  _pad0: u32,
  _pad1: u32,
}

@group(0) @binding(0) var<uniform> level: Level;
@group(0) @binding(1) var<storage, read> offsets: array<u32>;
@group(0) @binding(2) var<storage, read_write> scanned: array<u32>;

@compute @workgroup_size(128)
fn cs_main(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) thread: u32) {
  let offset = offsets[group.x];
  let base = group.x * BLELLOCH_SCAN_BLOCK;
  let i0 = base + thread;
  let i1 = base + thread + BLELLOCH_SCAN_THREADS;
  if (i0 < level.count) {
    scanned[i0] += offset;
  }
  if (i1 < level.count) {
    scanned[i1] += offset;
  }
}
