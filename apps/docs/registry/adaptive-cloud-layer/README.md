# adaptive-cloud-layer

Draw a cloud layer and a reflection map from the same weather, without sampling older frames.
It follows Schneider and Vos, [Real-Time Volumetric Cloudscapes](https://advances.realtimerendering.com/s2015/index.html).

## Use
```ts
import { createAdaptiveCloudLayer } from './adaptive-cloud-layer';
const clouds = await createAdaptiveCloudLayer(gpu, { size: output.size, sky });
sky.encode(frame);
clouds.encode(frame, { time, camera });
```
```wgsl
import { adaptiveCloudLayerReflect } from "./adaptive-cloud-layer.wgsl";
let cloud = adaptiveCloudLayerReflect(reflection, reflectionSampler, reflectedDirection);
let colour = cloud.rgb + cloud.a * skyColour;
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| sky | required | The sky-view-lut supplying the light |
| size | required | Output width and height in pixels |
| coverage | 0.6 | Amount of cloud, from 0 to 1, also through `set` |
| renderScale | 4 | Divide each side by 2 or 4 |
## Resize and cleanup
```ts
clouds.resize(output.size, 2); // bind clouds.view again
clouds.dispose(); // after submitting the final frame
```
## Keep in mind
- Encode once per frame with absolute seconds and a raymarched-cloud-layer camera in metres, Y up.
- Submit each encoded frame: if you discard a noise bake or chart refresh, recreate the layer.
- Sample `view` with `sampler` and screen UVs; alpha is transmission, not opacity.
- Sample `reflection` with `reflectionSampler` and a unit direction above the horizon; the table follows the wind at half-second ticks, not camera turns.
- Quarter size softens small clouds; the view filters only this frame, without scene depth or screen history.
## Check
`pnpm exec vitest run apps/docs/registry/adaptive-cloud-layer`
