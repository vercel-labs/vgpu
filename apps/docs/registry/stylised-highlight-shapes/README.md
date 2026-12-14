# stylised-highlight-shapes

Move, stretch, split or square a bright spot while the surface stays still.
The operators follow [Anjyo and Hiramitsu (2003)](http://dalab.se.sjtu.edu.cn/gp2019/reference/stylized_highlight.pdf).

## Use
```wgsl
import { highlightLocalAuto, HighlightShapeParams, highlightHalfVector, highlightMask } from "./stylised-highlight-shapes.wgsl";
let h = highlightLocalAuto(n,toLight,toEye);
let shape = HighlightShapeParams(vec2f(.13,.17),vec2f(.54,.03),vec2f(0),.6,0.);
let z = highlightHalfVector(h,shape).z;
let shine = highlightMask(z,.015,fwidth(z));
```
## Options
| highlightShapeUniform | Default | What it changes |
| --- | --- | --- |
| shift | [0,0] | Offset along the tangent axes. |
| angle | 0 | Positive radians rotate the field counterclockwise and the shape clockwise. |
| scale | [0,0] | Stretch along each axis from 0 to 1. |
| split | [0,0] | Separation along each axis from 0 to 1. |
| square | 0 | Pull the sides toward a square from 0 to 1 (exponent 2 only). |

## Keep in mind
- Use `highlightLocal(n,tangent,toLight,toEye)` for continuous orientation across poles; the automatic frame switches axes near vertical.
- Supply unit directions; opposite light and eye return local negative z, so the mask stays dark.
- Evaluate derivatives before branching and keep size small for tight glints.

## Check
```sh
pnpm exec vitest run apps/docs/registry/stylised-highlight-shapes
```
