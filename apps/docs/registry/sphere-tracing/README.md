# sphere-tracing

Trace a signed distance field with a sample limit; brighter preview bands mean more samples.
The march follows [Hart (1996)](https://doi.org/10.1007/s003710050084) with [Keinert et al. (2014)](https://diglib.eg.org/server/api/core/bitstreams/49b646cd-d4bd-4a55-ad25-ffe05830f0ee/content).

## Use
Prefer the step API: call your own `myScene` in the entry shader with origin `o` and unit direction `d`.
```wgsl
import { SphereTracingOptions, sphereTracingStart, sphereTracingStep } from "./sphere-tracing.wgsl";
import { sdfOperatorsNormalTetra } from "../sdf-operators/sdf-operators.wgsl";
// Near, far, tolerance, pixel radius per unit range, step multiplier, sample budget.
let opt = SphereTracingOptions(0.0, 10.0, 0.0001, 0.0, 1.0, 128u);
var s = sphereTracingStart(opt);
while (!s.done) {
  s = sphereTracingStep(s, opt, myScene(o + s.t * d));
}
if (s.hit) {
  let p = o + s.t * d;
  let e = vec2f(0.001, -0.001);
  let n = sdfOperatorsNormalTetra(vec4f(myScene(p+e.xxx), myScene(p+e.xyy),
                              myScene(p+e.yxy), myScene(p+e.yyx)));
}
```
For `sphereTracingCpu` and `sphereTracingNormalCpu`, instead define `export fn sphereTracingScene(p: vec3f) -> f32` in `access.wgsl`.

## Keep in mind
- Use a conservative field; a ray starting inside a solid seeks the exit.
- For distance scaled by 0 < factor ≤ 1, surface clearance at acceptance can reach max(tolerance, cone × t) / factor; grazing ray range error can be larger.
- Start at 1; a multiplier between 1 and 2 can help on grazing rays and loose bounds but cost an extra retry on head-on rays.
- `s.steps` includes rejected trials and the final refinement, which keeps the smaller absolute field value.

## Check
`pnpm exec vitest run apps/docs/registry/sphere-tracing`
