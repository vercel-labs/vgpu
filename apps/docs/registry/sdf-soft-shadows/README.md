# sdf-soft-shadows

Estimate how much of a light reaches a point and how open the space above it is.
This follows [Quilez (2010)](https://iquilezles.org/articles/rmshadows/) and the refinements credited there.

## Use
```wgsl
// Supply this function in access.wgsl, importing your field there.
export fn sdfShadowScene(p: vec3f) -> f32 { return length(p - vec3f(0,2,0)) - 1.0; }
```
```wgsl
import { SdfShadowOptions, sdfSoftShadow, sdfAmbientOcclusion } from "./sdf-soft-shadows.wgsl";
let settings = SdfShadowOptions(0.002, 8.0, 0.04, 0.004, 256u);
let sun = sdfSoftShadow(p + 0.001 * normal, lightDirection, settings);
let ambient = sdfAmbientOcclusion(p, normal, 0.25);
```

## Keep in mind
- Give near, far, light radius divided by distance, minimum step and sample budget in that order.
- Use unit directions and outward normals; both outputs run from zero for blocked to one for open.
- Smaller minimum steps preserve thin casters but need more samples inside the soft edge.
- The four normal samples measure local clearance, not the whole sky.
- To leave the adapter untouched, feed distances at `state.t` to `sdfShadowStep` from `sdfShadowStart` until `state.done`, then call `sdfShadowVisibility`.

## Check
`pnpm exec vitest run apps/docs/registry/sdf-soft-shadows`
