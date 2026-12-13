# parallel-split-shadow-maps

Give nearby surfaces more shadow detail by splitting the camera view into depth ranges.
The split distances follow [Zhang and colleagues (2006)](https://doi.org/10.1145/1128923.1128975).

## Use
```wgsl
import { parallelSplitShadowSelect, parallelSplitShadowBlend } from "./parallel-split-shadow-maps.wgsl";
let s = parallelSplitShadowSelect(depth, near, ends, 4u);
// Sample maps s.index and s.next with the same filter.
let visibility = parallelSplitShadowBlend(s, first, second);
```
```ts
const { matrices, ends } = parallelSplitShadowSplits(camera, { direction: [1,-2,0] }, 4);
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| camera | required | Position, forward, up, vertical field of view `fovY` in radians, aspect, near and far. |
| light.direction | required | Direction the light travels. |
| light.resolution | 1024 | Side of each square map in texels. |
| light.casterPadding | camera.far | Extra distance toward the light for offscreen blockers. |
| count | required | Number of maps from one to four. |
## Keep in mind
- Use positive forward distance, not the depth buffer; pad unused ends with far.
- Render the same scene into every map with its column-major matrix, then call `parallelSplitShadowCoord` and `parallelSplitShadowInside`.
- Compare depth directly or use variance shadows or percentage-closer soft shadows before blending.
- The last tenth of each range overlaps the next; the final range never blends.
- Padding extends the depth range toward the light at the cost of precision; set it to the reach of remote casters or use `unclippedDepth` where supported.
## Check
`pnpm exec vitest run apps/docs/registry/parallel-split-shadow-maps`
