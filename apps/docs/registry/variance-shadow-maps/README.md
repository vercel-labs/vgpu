# variance-shadow-maps

Soften opaque shadows by blurring depth and squared depth before shading.
This follows [Donnelly and Lauritzen (2006)](https://pierremezieres.github.io/site-co-master/references/vsm_paper.pdf).

## Use
```wgsl
import { varianceShadow } from "./variance-shadow-maps.wgsl";
let light = varianceShadow(textureLoad(image, pixel, 0).rg, receiver, 0.00001, 0.2);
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
## Resize and cleanup
```ts
map.resize(1024); // resize depth and bind map.moments again
map.dispose();
```
## Keep in mind
- Render the nearest opaque depth into r32float from zero to one and clear to one.
- Call once per frame; the two passes need 4 MiB at the default size.
- Light bleeding means overlapping blockers can look partly lit even in full shadow.
- Raise the last argument toward one to suppress leaks at the cost of darker edges.
## Check
`pnpm exec vitest run apps/docs/registry/variance-shadow-maps`
