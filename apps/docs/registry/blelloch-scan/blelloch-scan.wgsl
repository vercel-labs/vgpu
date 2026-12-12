// The work-efficient scan of one block in workgroup memory (Blelloch, "Prefix Sums and Their
// Applications", 1990, section 1.4), shared by the passes of `blelloch-scan`. Pure primitive module:
// constants and functions only, no bindings, no entry points.
//
// A block is BLELLOCH_SCAN_BLOCK = 512 u32 values held by a workgroup of 256 invocations, two values
// each. Sums wrap modulo 2^32. Call both sweeps from uniform control flow (every invocation of the
// workgroup, the same number of times): they contain workgroup barriers.
//
//   up-sweep,   step = 1, 2, 4, ... 256:  a[k + 2 step - 1] += a[k + step - 1]   (k = 2 step j)
//   clear:      total = a[511]; a[511] = 0
//   down-sweep, step = 256, ... 2, 1:     t = a[k + step - 1]; a[k + step - 1] = a[k + 2 step - 1];
//                                         a[k + 2 step - 1] += t
// After the down-sweep a[i] = a0[0] + ... + a0[i - 1], the exclusive prefix sum of the block.

export const BLELLOCH_SCAN_BLOCK: u32 = 512u;
export const BLELLOCH_SCAN_THREADS: u32 = 256u;

// How many blocks `count` values take.
export fn blellochScanBlockCount(count: u32) -> u32 {
  return (count + BLELLOCH_SCAN_BLOCK - 1u) / BLELLOCH_SCAN_BLOCK;
}

// Reduces the block in place to partial sums; returns nothing. `thread` is local_invocation_index.
export fn blellochScanUpSweep(block: ptr<workgroup, array<u32, 512>>, thread: u32) {
  var step = 1u;
  for (var workers = BLELLOCH_SCAN_THREADS; workers > 0u; workers = workers >> 1u) {
    workgroupBarrier();
    if (thread < workers) {
      let k = 2u * step * thread;
      (*block)[k + 2u * step - 1u] += (*block)[k + step - 1u];
    }
    step = step << 1u;
  }
  workgroupBarrier();
}

// Turns the partial sums of the up-sweep into the exclusive prefix sums. The caller reads the block's
// total from block[511] and sets block[511] = 0 before calling it (between the two sweeps).
export fn blellochScanDownSweep(block: ptr<workgroup, array<u32, 512>>, thread: u32) {
  var step = BLELLOCH_SCAN_THREADS;
  for (var workers = 1u; workers <= BLELLOCH_SCAN_THREADS; workers = workers << 1u) {
    workgroupBarrier();
    if (thread < workers) {
      let k = 2u * step * thread;
      let t = (*block)[k + step - 1u];
      (*block)[k + step - 1u] = (*block)[k + 2u * step - 1u];
      (*block)[k + 2u * step - 1u] += t;
    }
    step = step >> 1u;
  }
  workgroupBarrier();
}
