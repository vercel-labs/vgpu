# filtered-stripe-mask

Draw repeated lines that fade to their average colour when they get too small to see.
Use any continuous coordinate, from thread spacing on fabric to the height of a contour map.

## Use
```wgsl
import { stripeMaskFiltered, stripeMaskFootprint } from "./filtered-stripe-mask.wgsl";
let phase = uv.x * 24.;
let ink = stripeMaskFiltered(phase, .4, stripeMaskFootprint(phase));
```
## Options
| TypeScript argument | Default | What it changes |
| --- | --- | --- |
| duty | 0.5 | Fraction of each cycle filled by ink, from zero to one. |
| width | 0 | Full width of the pixel in cycles; zero samples a point. |

## Keep in mind
- Pass the continuous phase, not its fractional part, to the footprint function.
- Take derivatives outside divergent branches in the fragment shader.
- For other stages supply a nonnegative width or use `stripeMaskPoint(phase,duty)`.
- Subtract whole cycles before phase grows too large to represent the gaps.
- The L1 footprint conservatively spans diagonal pixels; `stripeMaskFiltered` fades to duty from four to two pixels per cycle.
- Use `stripeMaskCoverage` for an exact linear box average without this contrast fade.

## Check
```sh
pnpm exec vitest run apps/docs/registry/filtered-stripe-mask
```
