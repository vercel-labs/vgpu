// Pass 1 of `blelloch-scan` at one level: each workgroup scans one block of 512 values of `source`
// (values past `level.count` read as 0), writes the exclusive prefix sums to `scanned` (plus the value
// itself when `level.inclusive` is 1) and the block's total to `totals[block]`.
import {
  BLELLOCH_SCAN_BLOCK,
  BLELLOCH_SCAN_THREADS,
  blellochScanDownSweep,
  blellochScanUpSweep,
} from "../blelloch-scan.wgsl";

struct Level {
  count: u32,
  inclusive: u32,
  _pad0: u32,
  _pad1: u32,
}

@group(0) @binding(0) var<uniform> level: Level;
@group(0) @binding(1) var<storage, read> source: array<u32>;
@group(0) @binding(2) var<storage, read_write> scanned: array<u32>;
@group(0) @binding(3) var<storage, read_write> totals: array<u32>;

var<workgroup> block: array<u32, 512>;

@compute @workgroup_size(256)
fn cs_main(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) thread: u32) {
  let base = group.x * BLELLOCH_SCAN_BLOCK;
  let i0 = base + thread;
  let i1 = base + thread + BLELLOCH_SCAN_THREADS;
  let v0 = select(0u, source[min(i0, level.count - 1u)], i0 < level.count);
  let v1 = select(0u, source[min(i1, level.count - 1u)], i1 < level.count);
  block[thread] = v0;
  block[thread + BLELLOCH_SCAN_THREADS] = v1;
  blellochScanUpSweep(&block, thread);
  if (thread == 0u) {
    totals[group.x] = block[BLELLOCH_SCAN_BLOCK - 1u];
    block[BLELLOCH_SCAN_BLOCK - 1u] = 0u;
  }
  blellochScanDownSweep(&block, thread);
  let own = level.inclusive == 1u;
  if (i0 < level.count) {
    scanned[i0] = block[thread] + select(0u, v0, own);
  }
  if (i1 < level.count) {
    scanned[i1] = block[thread + BLELLOCH_SCAN_THREADS] + select(0u, v1, own);
  }
}
