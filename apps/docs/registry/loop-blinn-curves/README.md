# loop-blinn-curves

Fill a shape bounded by quadratic or cubic Bézier segments without flattening the curves to pixels.
Based on [Loop and Blinn (2005)](https://www.microsoft.com/en-us/research/wp-content/uploads/2005/01/p1000-loop.pdf).

## Use
```wgsl
import { loopBlinnCoverage } from "./loop-blinn-curves.wgsl";
let opacity = loopBlinnCoverage(v.field.xyz, round(v.field.w));
```
```ts
import { loopBlinnTriangulate } from './loop-blinn-curves';
const vertices = loopBlinnTriangulate([[[0,0],[0.5,1],[1,0]]]);
```
## Keep in mind
- Give two, three or four points per segment and repeat the last point at the start of the next segment.
- The path closes with a line; a line or a point alone paints nothing.
- Interpolate `klm` and `mode` across each triangle, with culling disabled.
- Draw coverage over zero with `src: 'one-minus-dst', dst: 'one-minus-src'` to toggle the fill on each crossing.
- Use multisampling for straight edges; the derivatives smooth the curves only.
## Check
```sh
pnpm exec vitest run apps/docs/registry/loop-blinn-curves
```
