# histogram-preserving-tiling

Cover a surface with one small height map without repeating the same landmarks or flattening the relief.
This uses the scalar form of [Heitz and Neyret (2018)](https://hal.science/hal-01824773/document).

## Use
```wgsl
import { tilingSample } from "./histogram-preserving-tiling.wgsl";
let height = tilingSample(gaussian, inverse, repeatLinear, uv);
```
```ts
import { tilingPrepare } from './histogram-preserving-tiling';
const { gaussian, inverse } = tilingPrepare(heights, width, height);
```

## Keep in mind
- Upload the two byte arrays as `r8unorm`: the original size and a 256 by 1 lookup table, respectively.
- Use a repeating linear sampler and a seamless input with irregular detail, not text or a grid.
- One call reads three patches and one table entry at level zero; filter separately for distant surfaces.
- Inputs are single-channel bytes, not joint colour distributions; interpolation and correlated patches can change the histogram.

## Check
```sh
pnpm exec vitest run apps/docs/registry/histogram-preserving-tiling
```
