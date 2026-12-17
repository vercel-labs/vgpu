# depth-point-obscurance

Darken ambient light where visible surfaces meet, from one linear camera depth image.
An original primitive: it estimates the cosine-weighted obscurance of [Zhukov, Iones and Kronin (1998)](https://doi.org/10.1007/978-3-7091-6453-2_5) from surface points around each pixel.

## Use
```ts
import { createDepthPointObscurance } from './depth-point-obscurance';
const ao = createDepthPointObscurance(gpu, { size: output.size });
ao.encode(frame, depth.color);
show.set({ image: ao.visibility });
```
```wgsl
@group(0) @binding(0) var image: texture_2d<f32>;
let ambientScale = textureLoad(image, vec2i(p.xy), 0).r;
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| size | required | Width and height in pixels, matching the depth texture. |
| radius | 0.5 | Distance in metres to look for neighbours. |
| strength | 1 | Darkening scale; zero turns shading off. |
| bias | 0.001 | Fraction of camera distance ignored to reduce self-shadowing. |
| edge | 0.1 | Depth difference in metres that stops the filter. |
| fovY / focal | π/3 | Vertical radians or focal length in pixels; set one, not both. |
| contrast | 1 | Positive visibility exponent; higher darkens creases. |
| taps | 12 | Points read per pixel, 1 to 64; more is smoother and costs in proportion. |
## Resize and cleanup
```ts
ao.set({ radius: 0.8 });
ao.resize(output.size); // bind ao.visibility again after resizing
ao.dispose(); // after the last submission
```
## Keep in mind
- Store positive axial depth in metres in a float colour texture’s red channel, zero for sky; the green channel of `visibility` returns it.
- Multiply ambient only; for custom passes import `depthPointObscuranceEstimate` and `DepthPointObscuranceSettings` from `depth-point-obscurance.wgsl`.
- Render a guard band at least as wide as the projected radius; missing taps brighten borders.
- Every tap reads the full-resolution depth: a radius that covers hundreds of pixels costs more per pixel and shows streaks sooner, so raise `taps` with it. Three passes use about 21.1 MiB at 720p.
## Check
`pnpm exec vitest run apps/docs/registry/depth-point-obscurance`
