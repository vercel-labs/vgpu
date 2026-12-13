# sdf-operators

Measure signed distances (negative inside), combine shapes and estimate normals.
Bounds follow [Hart (1996)](https://doi.org/10.1007/s003710050084).
Inigo Quilez: [3D SDFs](https://iquilezles.org/articles/distfunctions/), [smooth minimum](https://iquilezles.org/articles/smin/) and [numerical normals](https://iquilezles.org/articles/normalsSDF/).
Keep the [MIT](https://iquilezles.org/articles/) notice in both installed files when redistributing the snippets.

## Use
```wgsl
import { sdfSphere, sdfRepeat } from "./sdf-operators.wgsl";
fn field(p: vec3f) -> f32 {
  let local = sdfRepeat(p - vec3f(0.4,0,0), vec3f(1));
  return sdfSphere(local, 0.3);
}
```
A bound never exceeds the true distance magnitude to its own zero set. The table assumes exact input fields; all listed distance bounds are 1-Lipschitz.

| Function | Result | Condition |
| --- | --- | --- |
| `sdfSphere`, `sdfCapsule` | Exact | Nonnegative radius; coincident endpoints give a sphere. |
| `sdfBox`, `sdfRoundedBox` | Exact | Positive outside half sizes; rounding from zero to the smallest half size. |
| `sdfTorus` | Exact | XZ ring; major ≥ minor ≥ 0. |
| `sdfCone` | Exact | Positive radius and height, base at y=0, apex above. |
| `sdfPlane` | Exact | Unit normal. |
| `sdfUnion` | Exact outside, bound inside | Minimum of two fields. |
| `sdfIntersection`, `sdfSubtract` | Bound | Maximum, negating the second field for subtraction. |
| `sdfSmoothUnion`, `sdfSmoothIntersection`, `sdfSmoothSubtract` | Bound | Field differs from hard operation by ≤ k/4; no blend for gaps ≥ k. |
| `sdfRepeat` | Coordinate fold; exact copies only if nearest | Centre the shape, reflect symmetrically in each repeated axis and fit strictly within each positive half-period. |
| `sdfMirror` | Coordinate fold; bound after composition | Exact for disjoint reflected copies of a shape contained in the positive octant. |
| `sdfTwist`, `sdfTwistBound` | Coordinate warp and conservative divisor | Divide by 1 + abs(rate) × R over the entire radius-R cylinder about Y. |
| `sdfNormal`, `sdfNormalTetra` | Direction estimates, not distances | Opposite xyz samples or +++, +--, -+-, --+; zero gradient gives zero. |

## Keep in mind
- Translate before repeating: folding first can miss an adjacent copy and even flip the sign.
- For asymmetric shapes evaluate neighbouring copies too; a coordinate fold alone cannot choose the nearest.
- TypeScript throws on invalid parameters; WGSL assumes valid inputs, uses hard operations for k ≤ 0 and does not correct inverted torus radii.

## Check
`pnpm exec vitest run apps/docs/registry/sdf-operators`
