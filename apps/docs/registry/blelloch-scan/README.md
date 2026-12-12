# blelloch-scan

Turns a buffer of counts into running totals on the GPU, so each item knows where to write: compaction, sorting by buckets, grids.
It follows Guy Blelloch's [Prefix Sums and Their Applications](https://www.cs.cmu.edu/~guyb/papers/Ble93.pdf) (1990).

## Use
```ts
import { createBlellochScan } from "./blelloch-scan";
const scan = await createBlellochScan(gpu, { maxCount: 1_000_000 }); // { inclusive: true } includes each value
frame(gpu, (f) => {
  // ...a pass that writes 0 or 1 per particle into `flags`
  scan.encode(f, flags, slots, count); // slots[i] = flags[0] + ... + flags[i - 1]
  // ...a pass that copies particle i to slots[i] when flags[i] is 1; scan.total holds how many
});
```
```wgsl
// in your compaction pass: binding the scan's output
if (flags[i] == 1u) { alive[slots[i]] = particles[i]; }
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `maxCount` | required | The most values one `encode` scans (up to 16 776 960). |
| `inclusive` | `false` | Each sum includes its own value. |
## Resize and cleanup
```ts
scan.dispose(); // then create a new one with a larger maxCount
```
## Keep in mind
- `input` and `output` must be different buffers of at least `count * 4` bytes; values are u32 and sums wrap past 4 294 967 295.
- Call `encode` once per frame per instance: two scans in one frame (count, then compact) need two instances. `scan.total` (one u32) is ready for passes after it, or `await scan.total.read()`.
- It adds one compute pass of 1, 3 or 5 dispatches, set by `maxCount` (up to 256, 65 536 or 16.7 M values), whatever `count` is.
## Check
```sh
pnpm exec vitest run apps/docs/registry/blelloch-scan
```
