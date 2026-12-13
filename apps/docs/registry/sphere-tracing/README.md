# sphere-tracing

Find where a ray meets a signed distance field, with a limit on field evaluations.
The march follows [Hart (1996)](https://doi.org/10.1007/s003710050084) with [Keinert et al. (2014)](https://diglib.eg.org/server/api/core/bitstreams/49b646cd-d4bd-4a55-ad25-ffe05830f0ee/content).

## Use
```wgsl
// In access.wgsl, replace the unit sphere with your field.
export fn sphereTracingScene(p: vec3f) -> f32 { return length(p) - 1.0; }
```
```wgsl
import { sphereTrace, SphereTraceOptions } from "./sphere-tracing.wgsl";
let settings = SphereTraceOptions(0.0, 6.0, 0.0001, 0.0, 1.25, 128u);
let h = sphereTrace(vec3f(0,0,3), vec3f(0,0,-1), settings);
```

## Keep in mind
- Supply near, far, positive tolerance, pixel radius per unit distance, step multiplier and sample limit in that order.
- Use a unit direction and a field whose absolute value never exceeds the nearest surface distance.
- Check `h.hit` before using `h.t`; `h.steps` includes retries and the final refinement.
- Start at multiplier 1 and try less than 2 for grazing rays; a rejected step costs an extra sample.
- To keep the adapter untouched, start with `sphereTraceStart(settings)` and feed `sphereTraceStep(state, settings, distanceAtStateT)` until `state.done`.

## Check
`pnpm exec vitest run apps/docs/registry/sphere-tracing`
