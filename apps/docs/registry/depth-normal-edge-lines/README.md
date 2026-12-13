# depth-normal-edge-lines

Draw thick silhouettes and finer folds in a darker shade of each surface.
The pass compares adjacent depth and normal samples as in [Nienhaus and Döllner, §15.1](https://developer.nvidia.com/gpugems/gpugems2/part-ii-shading-lighting-and-shadows/chapter-15-blueprint-rendering-and-sketchy).

## Use
```ts
import { createDepthNormalEdgeLines } from './depth-normal-edge-lines';
const ink = createDepthNormalEdgeLines(gpu, { width: 3 });
ink.encode(frame, colour, geometry, output);
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| width | 2 | Silhouette width in pixels from 0 to 3, tapering beyond 8 metres. |

## Keep in mind
- Store unit normals in xyz and positive camera depth in metres in w of a floating-point target.
- Clear empty space to a unit normal and far depth, not zero.
- Use three distinct images of the same size and resize them together.
- Resolve supersampled lines after this pass to soften movement across pixel boundaries.
- Call `ink.dispose()` when finished; the images stay yours.

## Check
```sh
pnpm exec vitest run apps/docs/registry/depth-normal-edge-lines
```
