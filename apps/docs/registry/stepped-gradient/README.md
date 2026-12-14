# stepped-gradient

Give contours, light falloffs and colour ramps a fixed number of bands.
This original helper rounds a scalar before mixing the two colours.

## Use
```wgsl
import { steppedGradientFiltered, steppedGradientBoxFiltered } from "./stepped-gradient.wgsl";
let t = steppedGradientBoxFiltered(offset, vec2f(8, 4), 16.0, pixelWidth, 6u);
let color = mix(dark, bright, t);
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
- `steppedGradientFiltered(value, fwidth(value), levels)` averages the clamped staircase over the full pixel width. Compute derivatives before branching.
- Boxes have square corners (Chebyshev distance). Pass the full width of the signed distance, not of the quantized result. This is a one-dimensional approximation at corners.
- Width must be finite and nonnegative. Zero selects the point functions `steppedGradient` and `steppedGradientBox`. CPU names append `Cpu`.
## Check
`pnpm exec vitest run apps/docs/registry/stepped-gradient`
