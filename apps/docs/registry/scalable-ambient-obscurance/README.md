# scalable-ambient-obscurance

Darken ambient light where visible surfaces meet using only linear camera depth.
This follows [McGuire, Mara and Luebke (2012)](https://research.nvidia.com/sites/default/files/pubs/2012-06_Scalable-Ambient-Obscurance/McGuire12SAO.pdf).

## Use
```ts
import { createScalableAmbientObscurance } from './scalable-ambient-obscurance';
const ao = createScalableAmbientObscurance(gpu, { size: output.size });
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
| strength | 0.15 | Darkening scale in metres; zero turns shading off. |
| bias | 0.001 | Fraction of camera distance ignored to reduce self-shadowing. |
| edge | 0.1 | Depth difference in metres that stops the blur. |
| fovY / focal | π/3 | Vertical radians or focal length in pixels; set one, not both. |
| contrast | 1 | Positive visibility exponent; higher darkens creases. |
## Resize and cleanup
```ts
ao.set({ radius: 0.8 });
ao.resize(output.size); // bind ao.visibility again after resizing
ao.dispose(); // after the last submission
```
## Keep in mind
- Store positive axial depth in metres in a float colour texture’s red channel, zero for sky.
- Multiply ambient only; for custom passes import `scalableAmbientEstimate` and `ScalableAmbientSettings` from `obscurance.wgsl`.
- Render a guard band at least as wide as the projected radius; missing taps brighten borders. Coarse depths can slightly darken flat walls.
- Seven passes use about 29.3 MiB at 720p; the 2×2 prefilter and stride-three blur trade fine detail for less grain.
## Check
`pnpm exec vitest run apps/docs/registry/scalable-ambient-obscurance`
