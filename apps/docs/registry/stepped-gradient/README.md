# stepped-gradient

Give contours, light falloffs and colour ramps a fixed number of bands.
This original helper rounds a scalar before mixing the two colours.

## Use
```wgsl
import { steppedGradientRamp, steppedGradientBox } from "./stepped-gradient.wgsl";
let t = steppedGradientBox(offset, vec2f(8, 4), 16.0, 6u);
let color = steppedGradientRamp(dark, bright, t, 6u);
```
```ts
const light = steppedGradientBoxCpu([3, 1], [2, 2], 4, 5); // 0.75
```
## Options
| Name | CPU default | What it changes |
| --- | --- | --- |
| levels | 6 | Number of values including zero and one, 2–256. |
| falloff | 1 | Width of the bands together, in the same units as offset and half size. |
## Keep in mind
- Scalars clamp to [0,1]; an exact midpoint picks the higher step.
- Supply linear colours; their components can go above one.
- Box half sizes must be nonnegative; zero falloff gives a hard inclusive edge.
- The shader takes all arguments explicitly and does not smooth moving edges.
## Check
`pnpm exec vitest run apps/docs/registry/stepped-gradient`
