# adaptive-cloud-layer

Draw a cloud layer and a reflection map from the same weather, without screen history.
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
let cloud = textureSampleLevel(view, linear, uv, 0.0); // for reflections instead: adaptiveCloudLayerReflect(reflection, reflectionSampler, reflectedDirection)
let colour = cloud.rgb + cloud.a * skyColour;
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| sky | required | The sky-view-lut supplying the light |
| size | required | Output width and height in pixels |
| coverage | 0.6 | Amount of cloud, from 0 to 1, also through `set` |
| bottom, top | 1.6, 4.2 | Base and ceiling in km |
| density, seed | 1, 0 | Thickness (0–4) and integer weather offset |
| windSpeed | 0.03 | Signed wind in km/s |
| renderScale | 4 | Divide each side by 2 or 4 |
## Resize and cleanup
```ts
clouds.resize(output.size, 2); // bind clouds.view again
clouds.dispose(); // after submitting the final frame
```
## Keep in mind
- Encode once per frame with absolute seconds and a raymarched-cloud-layer camera in metres, Y up.
- Submit each encoded frame: if you discard a noise bake or chart refresh, recreate the layer.
- Bind `view` and `sampler` for the primary sky; never use the cached `reflection` there.
- Wind ticks every 0.5 s; position, weather, 0.25° sun or 0.01 light bins also refresh the full chart (up to 0.98 ms measured, 0.04 ms/frame at 0.1°/s).
- Same 720p half-size shot on M5 Max: independent review measured 0.9–1.3 ms vs 1.45–1.7 ms original; timings vary. Our artistic powder term uses sun depth.
## Check
`pnpm exec vitest run apps/docs/registry/adaptive-cloud-layer`
