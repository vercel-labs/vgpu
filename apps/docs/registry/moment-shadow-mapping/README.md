# moment-shadow-mapping

Soften shadows by blurring four powers of depth before testing how much light reaches a surface.
This uses [Peters and Klein (2015)](https://momentsingraphics.de/I3D2015.html), Algorithm 3.

## Use
```wgsl
import { momentShadow } from "./moments.wgsl";
@group(0) @binding(0) var image: texture_2d<f32>;
// In a fragment: texel coordinates at mip level 0, normalized receiver depth.
let visibility = momentShadow(textureLoad(image, vec2i(p.xy), 0), 0.75);
```
```ts
import { createMomentShadowMap } from './moment-shadow-map';
const map = createMomentShadowMap(gpu);
// Inside your frame, after drawing depths:
map.encode(frame, depths.color);
shade.set({ image: map.moments });
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| size | 512 | Square side in texels, a power of two from 2 to 4096 within device limits. |

## Resize and cleanup
```ts
map.resize(1024); // also resize depths, then bind map.moments again
map.dispose(); // after the last submission
```
## Keep in mind
- Supply a square colour texture with nearest light depth in red from zero to one; clear to one.
- The preview compares filtered depth on the left with filtered moments on the right.
- Three or more overlapping depths can leak light; use a finer mip near thin objects.
- Use a small receiver offset for sloping surfaces, not enough to lift the shadow.
- At 512 the two blur passes and nine reductions (plus nine copies in compatibility mode) need about 9.33 MiB; load the full-float texture without a filtering sampler.
## Check
`pnpm exec vitest run apps/docs/registry/moment-shadow-mapping`
