# bokeh-gather-dof

Focus a linear HDR image with a thin lens and a round or polygonal aperture.
The two fields follow Jimenez, [Next Generation Post Processing](https://advances.realtimerendering.com/s2014/index.html).

## Use
```ts
import { createBokehGatherDof } from './bokeh-gather-dof';
const dof = createBokehGatherDof(gpu, { size: color.size, focusDistance: 0.85, blades: 7 });
dof.set({ aperture: 2 });
dof.encode(frame, color, depth, output);
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| size | required | Image width and height in pixels |
| focusDistance | 2 | Sharp plane in metres, beyond the focal length |
| focalLength | 50 | Lens length in mm |
| aperture | 2.8 | F-number; lower for more blur |
| sensorWidth | 36 | Sensor width in mm |
| blades | 0 | Round, or 3–12 straight sides |
| maxRadius | 16 | Blur cap in pixels, 1–16 |
## Resize and cleanup
```ts
dof.resize(color.size); // after resizing all three targets
dof.dispose(); // after the last frame has been submitted
```
## Keep in mind
- Encode once per frame before tone mapping with distinct rgba16float colour and output; depth can also be r16float.
- Store positive axial metres in red; convert perspective depth with `bokehGatherDofLinearDepth(d,near,far)` (use 1−d for reversed depth). Half precision loses distant detail.
- Five passes use about 12 bytes per pixel; at 720p on M5 Max the round lens took 0.45 ms sharp, 1.25 ms mixed and 3.01 ms fully far-blurred.
- Near blur estimates hidden colour; the half-size gather groups four pixels, so small bokeh can shift by about a pixel.
- Pass `bokehGatherDofScale(options)` as `scale` to WGSL `bokehGatherDofCoc(depth,focus,scale,limit)` for the signed radius (negative near).
## Check
`pnpm exec vitest run apps/docs/registry/bokeh-gather-dof`
