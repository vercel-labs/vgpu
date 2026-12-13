# sdf-soft-shadows

Smoothly approximate light visibility from signed clearance, not exact disc coverage.
This uses [Inigo Quilez’s soft shadows](https://iquilezles.org/articles/rmshadows/) with the inner penumbra credited to nurof3n.

## Use
Use the step API so `myScene` stays in your shader. Use unit directions and an outward normal.
```wgsl
import { SdfSoftShadowsOptions, sdfSoftShadowsStart, sdfSoftShadowsStep, sdfSoftShadowsVisibility } from "./sdf-soft-shadows.wgsl";
// Near, far, disc radius / range, minimum step, sample budget.
let opt = SdfSoftShadowsOptions(0.002, 8.0, 0.04, 0.004, 256u);
let origin = p + 0.001 * normal;
var s = sdfSoftShadowsStart(opt);
while (!s.done) {
  s = sdfSoftShadowsStep(s, opt, myScene(origin + s.t * lightDirection));
}
let sun = sdfSoftShadowsVisibility(s);
```
For ambient visibility, average four clearance samples in the same entry shader.
```wgsl
import { sdfSoftShadowsOcclusionSample } from "./sdf-soft-shadows.wgsl";
var ambient = 0.0;
for (var i = 1; i <= 4; i++) {
  let h = radius * 0.25 * f32(i);
  ambient += 0.25 * sdfSoftShadowsOcclusionSample(myScene(p + h * normal), h);
}
```

## Keep in mind
- Zero means blocked and one means open; the direct term smooths the minimum signed clearance divided by distance and disc slope.
- Fine steps preserve thin casters but need a larger sample budget to cross the soft edge.
- The preview scales both distance and disc slope by 1/8 for shorter strides without changing the ratio.
- The four ambient samples measure local clearance; a conservative bound darkens even flat surfaces (half the plane distance gives 0.5).

## Check
`pnpm exec vitest run apps/docs/registry/sdf-soft-shadows`
