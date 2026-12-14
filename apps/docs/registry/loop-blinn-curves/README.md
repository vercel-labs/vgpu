# loop-blinn-curves

Fill a shape bounded by quadratic or cubic Bézier segments without flattening the curves to pixels.
Based on [Loop and Blinn (2005)](https://www.microsoft.com/en-us/research/wp-content/uploads/2005/01/p1000-loop.pdf).

## Use
```wgsl
import { loopBlinnCoverage } from "./loop-blinn-curves.wgsl";
let opacity = loopBlinnCoverage(v.field.xyz, round(v.field.w));
```
```ts
import { createLoopBlinnFill } from './fill';
const fill = createLoopBlinnFill(gpu, [[[[0.5,0.2],[1,0.9],[0,0.9],[0.5,0.2]]]]);
frame.pass(mask, pass => pass.draw(fill.shape)); // read mask.color's red channel
// When finished: fill.dispose();
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| units | 1 | Coordinate span mapped to the mask width and height, with (0,0) at top left. |
## Keep in mind
- Give two, three or four points per segment and repeat the last point at the start of the next segment.
- The path closes with a line; a line or a point alone paints nothing.
- Paths in one draw use even-odd parity: overlapping shapes punch holes, not nonzero winding.
- Draw coverage over zero with `src: 'one-minus-dst', dst: 'one-minus-src'` to toggle the fill on each crossing.
- Use multisampling for straight edges; the derivatives smooth the curves only.
## Check
```sh
pnpm exec vitest run apps/docs/registry/loop-blinn-curves
```
