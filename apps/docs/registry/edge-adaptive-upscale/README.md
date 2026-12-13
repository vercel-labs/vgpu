# edge-adaptive-upscale

Enlarge a frame along its edges and restore local contrast. This follows the [2021 spatial reconstruction filter](https://github.com/GPUOpen-Effects/FidelityFX-FSR/blob/a21ffb8f6c13233ba336352bdff293894c706575/ffx-fsr/ffx_fsr1.h).

## Use
```ts
import { createEdgeAdaptiveUpscale } from './edge-adaptive-upscale';
const upscale = createEdgeAdaptiveUpscale(gpu, { size: output.size });
frame(gpu, f => upscale.encode(f, input, output));
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| size | required | Output dimensions in pixels, up to twice the input on each axis. |
| strength | 0.5 | Sharpening from 0 to 1; change with `upscale.set({ strength })`. |
## Resize and cleanup
```ts
upscale.resize(output.size); // after changing the output
upscale.dispose(); // after submission
```
## Keep in mind
- Supply opaque display-encoded colour after tone mapping and anti-aliasing.
- Use separate rgba8unorm, bgra8unorm or rgba16float targets without automatic colour conversion.
- Two passes need one full-size rgba16float intermediate, about 28 MiB at 1440p.
- Keep the MIT notice at the top of `edge-adaptive-upscale.wgsl` with the filter.
## Check
`pnpm exec vitest run apps/docs/registry/edge-adaptive-upscale`
