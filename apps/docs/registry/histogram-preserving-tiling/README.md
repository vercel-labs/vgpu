# histogram-preserving-tiling

Cover a surface with one small height map without repeating the same landmarks or flattening the relief.
This uses the scalar form of [Heitz and Neyret (2018)](https://hal.science/hal-01824773/document).

## Use
```wgsl
import { tilingSample } from "./histogram-preserving-tiling.wgsl";
let height = tilingSample(gaussian, inverse, repeatLinear, uv);
```
```ts
import { createHistogramPreservingTiling } from './histogram-preserving-tiling';
const { dispose, ...maps } = createHistogramPreservingTiling(gpu, heights, width, height);
draw.set(maps);
// After the last submitted frame:
dispose();
```

## Keep in mind
- The page compares plain repetition, linear blending and histogram preservation from left to right.
- `tilingPrepare` alone returns two byte arrays for `r8unorm`: the original size and a 256 by 1 lookup table.
- Use a repeating linear sampler and a seamless input with irregular detail, not text or a grid.
- One call reads three patches and one table entry at level zero; minification aliases because there are no mip levels.
- Inputs are single-channel bytes, not joint colour distributions; interpolation kept 94% of the stone contrast but erased most isolated bright dots on a dark background.
- Use `tilingSampleScaled(gaussian, inverse, repeatLinear, uv, scale)` for a different grid frequency (default 2, larger means smaller patches; use 0 < scale ≤ 1024).

## Check
```sh
pnpm exec vitest run apps/docs/registry/histogram-preserving-tiling
```
