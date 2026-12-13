# sdf-operators

Measure a signed distance, combine shapes and find the outward normal.
The distance bounds follow [Hart (1996)](https://doi.org/10.1007/s003710050084).

## Use
```wgsl
import { sdfSphere, sdfRoundedBox, sdfSmoothUnion } from "./sdf-operators.wgsl";
fn field(p: vec3f) -> f32 {
  let tile = sdfRoundedBox(p, vec3f(0.5), 0.1);
  return sdfSmoothUnion(tile, sdfSphere(p - vec3f(0.6,0,0), 0.3), 0.15);
}
```

## Keep in mind
- Distances are negative inside; the cone rises from its base at y=0 and the torus lies in XZ.
- Pass outside half sizes to the rounded box and a unit normal to the plane.
- The last blend argument is the distance gap where blending stops; zero gives a sharp edge.
- Match opposite repeat faces and divide twisted distances by `sdfTwistBound(rate, radius)` for the whole domain.
- Pass samples along +xyz and −xyz to `sdfNormal`, or in order +++, +--, -+-, --+ to `sdfNormalTetra`.

## Check
`pnpm exec vitest run apps/docs/registry/sdf-operators`
