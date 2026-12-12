# scalable-ambient-obscurance

Darken ambient light where visible surfaces meet using only linear camera depth.
This follows [McGuire, Mara and Luebke (2012)](https://research.nvidia.com/sites/default/files/pubs/2012-06_Scalable-Ambient-Obscurance/McGuire12SAO.pdf).

## Use
```ts
import { createScalableAmbientObscurance } from './scalable-ambient-obscurance';
const ao = createScalableAmbientObscurance(gpu, { size: output.size });
// In your frame, after drawing depth:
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
| fovY | π/3 | Vertical field of view in radians, between zero and π. |
## Resize and cleanup
```ts
ao.set({ radius: 0.8 });
ao.resize(output.size); // bind ao.visibility again after resizing
ao.dispose(); // after the last submission
```
## Keep in mind
- Store positive axial depth in metres in a float colour texture’s red channel, zero for sky.
- Multiply only ambient light by visibility; one is fully open.
- Off-screen objects cannot contribute and thin edges may show grain.
- Six passes use about 22.25 MiB at 1280 × 720; pass a timer as the third argument to time them once per frame.
## Check
`pnpm exec vitest run apps/docs/registry/scalable-ambient-obscurance`
