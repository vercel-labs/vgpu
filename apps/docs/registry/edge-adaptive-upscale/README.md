# edge-adaptive-upscale

Enlarge a frame along its edges and restore local contrast. This follows the 2021 published spatial upscaler (source in `meta.ts`).

## Use
```ts
import { createEdgeAdaptiveUpscale } from './edge-adaptive-upscale';
const upscale = createEdgeAdaptiveUpscale(gpu, { size: output.size });
frame(gpu, f => upscale.encode(f, input, output));
```
For sharpening alone use two targets of the same size:
```ts
import { createEdgeAdaptiveSharpen } from './edge-adaptive-upscale';
const sharp = createEdgeAdaptiveSharpen(gpu, { strength: 0.5 });
frame(gpu, f => sharp.encode(f, input, output));
sharp.dispose();
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| size | required | Output dimensions in pixels, up to twice the input on each axis. |
| strength | 0.5 | Sharpening from 0 to 1; change with `upscale.set({ strength })`. |
Strength is linear, not stops: 0.2 stops gives `2 ** -0.2` (about 0.87).
## Resize and cleanup
```ts
upscale.resize(output.size); // after changing the output
upscale.dispose(); // after submission
```
## Keep in mind
- Anti-alias first, then upscale opaque display-encoded colour after tone mapping.
- On Night street, 720p to 1440p reduced RGB error versus bilinear by about 15% with anti-aliased input; without it, error rose slightly.
- Use separate rgba8unorm, bgra8unorm or rgba16float targets without automatic colour conversion.
- Two passes need one full-size rgba16float intermediate, about 28 MiB at 1440p.
- Keep the MIT notice at the top of `edge-adaptive-upscale.wgsl` with the filter.
## Check
`pnpm exec vitest run apps/docs/registry/edge-adaptive-upscale`
