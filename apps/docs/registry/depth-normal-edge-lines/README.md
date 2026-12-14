# depth-normal-edge-lines

Draw thick silhouettes and finer folds in a darker shade of each surface.
The pass compares adjacent depth and normal samples as in [Nienhaus and Döllner, §15.1](https://developer.nvidia.com/gpugems/gpugems2/part-ii-shading-lighting-and-shadows/chapter-15-blueprint-rendering-and-sketchy).

## Use
```ts
import { createDepthNormalEdgeLines } from './depth-normal-edge-lines';
const ink = createDepthNormalEdgeLines(gpu, { width: 3 });
ink.encode(frame, colour, geometry, output);
```
```wgsl
import { EdgeLinesParams, edgeLinesGuide, edgeLinesFiltered, edgeLinesTint } from "./depth-normal-edge-lines.wgsl";
// Write edgeLinesGuide(n,z) in the geometry pass, then in the colour pass:
let opt = EdgeLinesParams(2.,.04,.22,.25,8.,.88);
let paint = edgeLinesTint(rgb,edgeLinesFiltered(guide,p,opt),opt.ink);
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| width | 2 | Silhouette width in pixels from 0 to 3, before filtering. |
| depth | .04 | Relative reciprocal-depth curvature threshold, positive. |
| crease | .22 | Positive threshold on one minus the normal dot product. |
| creaseWidth | .25 | Fraction of width on each side of a fold, 0 to 1. |
| taperZ | 8 | Positive distance in metres where strokes start thinning. |
| ink | .88 | Fraction of colour removed at full coverage, 0 to 1. |

## Keep in mind
- Store unit normals in xyz and positive camera depth in metres in w of a floating-point target.
- Clear empty space to a unit normal and far depth, not zero.
- Use three distinct images of the same size and resize them together.
- The pass resolves opaque colour and ink with a three-pixel tent; use `edgeLinesFiltered` for coverage only.
- Call `ink.dispose()` when finished; the images stay yours.

## Check
```sh
pnpm exec vitest run apps/docs/registry/depth-normal-edge-lines
```
