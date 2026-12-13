# sdf-soft-shadows

Smoothly approximate light visibility from signed clearance, not exact disc coverage.
This uses [Inigo Quilez’s soft shadows](https://iquilezles.org/articles/rmshadows/) with the inner penumbra credited to nurof3n.

## Use
Prefer the step API so `myScene` stays in your shader. Use unit directions and an outward normal.
```wgsl
import { SdfShadowOptions, sdfShadowStart, sdfShadowStep, sdfShadowVisibility } from "./sdf-soft-shadows.wgsl";
// Near, far, disc radius / range, minimum step, sample budget.
let opt = SdfShadowOptions(0.002, 8.0, 0.04, 0.004, 256u);
let origin = p + 0.001 * normal;
var s = sdfShadowStart(opt);
while (!s.done) {
  s = sdfShadowStep(s, opt, myScene(origin + s.t * lightDirection));
}
let sun = sdfShadowVisibility(s);
```
For `sdfSoftShadow` and `sdfAmbientOcclusion`, instead define `export fn sdfShadowScene(p: vec3f) -> f32` in `access.wgsl`.

## Keep in mind
- Zero means blocked and one means open; the direct term smooths the minimum signed clearance divided by distance and disc slope.
- Fine steps preserve thin casters but need a larger sample budget to cross the soft edge.
- The preview scales both distance and disc slope by 1/8 for shorter strides without changing the ratio.
- The four ambient samples measure local clearance; a conservative bound darkens even flat surfaces (half the plane distance gives 0.5).

## Check
`pnpm exec vitest run apps/docs/registry/sdf-soft-shadows`
