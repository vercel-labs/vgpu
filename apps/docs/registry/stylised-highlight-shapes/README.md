# stylised-highlight-shapes

Move, stretch, split or square a bright spot while the surface stays still.
The operators follow [Anjyo and Hiramitsu (2003)](http://dalab.se.sjtu.edu.cn/gp2019/reference/stylized_highlight.pdf).

## Use
```wgsl
import { HighlightShapeParams, highlightHalfVector, highlightMask } from "./stylised-highlight-shapes.wgsl";
let shape = HighlightShapeParams(vec2f(.13,.17),vec2f(.54,.03),vec2f(0),.6,0.);
let z = highlightHalfVector(h,shape).z;
let shine = highlightMask(z,.015,fwidth(z));
```
## Options
| highlightShapeUniform | Default | What it changes |
| --- | --- | --- |
| shift | [0,0] | Offset along the tangent axes. |
| angle | 0 | Rotation of the field in radians before stretching. |
| scale | [0,0] | Stretch along each axis from 0 to 1. |
| split | [0,0] | Separation along each axis from 0 to 1. |
| square | 0 | Pull the sides toward a square from 0 to 1. |

## Keep in mind
- Express the unit halfway vector in a frame with the normal along positive z.
- Avoid opposite light and eye directions because their sum has no direction.
- Evaluate derivatives before branching and keep size small for tight glints.

## Check
```sh
pnpm exec vitest run apps/docs/registry/stylised-highlight-shapes
```
