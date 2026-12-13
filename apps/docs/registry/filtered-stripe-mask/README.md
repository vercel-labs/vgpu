# filtered-stripe-mask

Draw repeated lines that fade to their average colour when they get too small to see.
Use any continuous coordinate, from thread spacing on fabric to the height of a contour map.

## Use
```wgsl
import { stripeMaskCoverage, stripeMaskFootprint } from "./filtered-stripe-mask.wgsl";
let phase = uv.x * 24.;
let ink = stripeMaskCoverage(phase, .4, stripeMaskFootprint(phase));
```
## Options
| CPU argument | Default | What it changes |
| --- | --- | --- |
| duty | 0.5 | Fraction of each cycle filled by ink, from zero to one. |
| width | 0 | Full width of the pixel in cycles; zero samples a point. |

## Keep in mind
- Pass the continuous phase, not its fractional part, to the footprint function.
- Take derivatives outside divergent branches in the fragment shader.
- For other stages supply a nonnegative width or use `stripeMaskPoint(phase,duty)`.
- Subtract whole cycles before phase grows too large to represent the gaps.
- The box average is exact along a linear phase interval, not across arbitrary curved pixels.

## Check
```sh
pnpm exec vitest run apps/docs/registry/filtered-stripe-mask
```
