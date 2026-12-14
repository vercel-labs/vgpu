# variance-shadow-maps

Soften opaque shadows by blurring depth and squared depth before shading.
This follows [Donnelly and Lauritzen (2006)](https://pierremezieres.github.io/site-co-master/references/vsm_paper.pdf).

## Use
```wgsl
import { varianceShadow, varianceShadowSample } from "./variance-shadow-maps.wgsl";
let light = varianceShadow(varianceShadowSample(image, uv), receiver - 0.0008, 2e-7, 0.38);
```
```ts
const map = createVarianceShadowMaps(gpu);
map.encode(frame, depth.color);
shade.set({ image: map.moments });
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| size | 512 | Side of the square map in texels, 1–4096. |
| mipmaps | true | Build separate full-precision targets down to 1×1; bind `map.levels[i]` for a wider footprint. |
## Resize and cleanup
```ts
map.resize(1024); // resize depth and bind map.moments again
map.dispose();
```
## Keep in mind
- Render the nearest opaque light depth into r32float (not a depth attachment) and clear to one.
- Manual bilinear loads preserve rg32float precision without requiring float filtering support.
- The example subtracts 0.0008 from receiver depth and floors variance at 2e-7; scale bias inversely with depth range and variance with its square.
- Hard shadows are on the left; blurred moments on the right can leak light between overlapping blockers.
- Raise the bleed argument toward one to hide leaks at the cost of darker edges.
## Check
`pnpm exec vitest run apps/docs/registry/variance-shadow-maps`
