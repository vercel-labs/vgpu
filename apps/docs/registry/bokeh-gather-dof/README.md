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
- Encode once per frame on three distinct rgba16float targets, before tone mapping.
- Use opaque linear colour and positive camera-axis depth in metres in red, not device depth.
- Four passes need about 12 bytes per pixel; lower maxRadius to gather fewer samples.
- Near blur estimates hidden colour, so thin objects can lose detail.
- Import `bokehGatherDofCoc` from the WGSL module for a signed radius (negative in front), or use the TypeScript helper with depth and options.
## Check
`pnpm exec vitest run apps/docs/registry/bokeh-gather-dof`
