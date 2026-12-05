# raymarched-cloud-layer

One layer of ray-marched clouds, 1.6 to 4.2 km up, lit by the sun and the sky of `sky-view-lut`, drawn into a small texture that you put behind your scene. It follows A. Schneider and N. Vos, ["The Real-Time Volumetric Cloudscapes of Horizon Zero Dawn"](https://www.guerrilla-games.com/read/the-real-time-volumetric-cloudscapes-of-horizon-zero-dawn) (SIGGRAPH 2015).
## Use
```wgsl
import { raymarchedCloudLayerDiscVisibility, raymarchedCloudLayerOver, raymarchedCloudLayerSample } from "./raymarched-cloud-layer.wgsl";
@group(0) @binding(0) var cloudView: texture_2d<f32>; @group(0) @binding(1) var cloudSampler: sampler; // `clouds.view`, `clouds.sampler`
let cloud = raymarchedCloudLayerSample(cloudView, cloudSampler, fragCoord.xy / outputSize); // rgb: light of the clouds, a: how much of what is behind shows
let colour = raymarchedCloudLayerOver(cloud, skyColour + sunDisc * raymarchedCloudLayerDiscVisibility(cloud)); // skyColour * cloud.a + cloud.rgb: clouds go over the sky, under everything else
```
```ts
import { createRaymarchedCloudLayer } from "./raymarched-cloud-layer";
const clouds = await createRaymarchedCloudLayer(gpu, { sky, size: [width, height] }); // async: it compiles five shaders; `sky` comes from `createSkyViewLut`
const scene = effect(gpu, shader, { set: { cloudView: clouds.view, cloudSampler: clouds.sampler } });
frameLoop(gpu, (frame) => {
  sky.encode(frame); // first: the clouds read its tables
  clouds.encode(frame, { time: clock(gpu).time, camera: { position, rayForward, rayRight, rayUp } }); // once per frame, before the pass that samples `clouds.view`
  frame.pass(output, scene);
});
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `coverage` | 0.45 | How much of the sky is cloud, 0 to 1; 0 draws nothing. |
| `detail` | 1 | Wispy, eroded edges, 0 (smooth billows) to 2. |
| `type` | 0 | -1 flat stratus, +1 tall cumulus. |
| `seed` | 0 | Another patch of the repeating weather; any finite number. |
| `renderScale` | 2 | Divides the output size, 1 to 4: 2 marches a quarter of the pixels. |
All but `renderScale` go through `clouds.set({ ... })`; the scale changes only with `clouds.resize(size, renderScale)`. `camera.position` is in metres, y up, sea at y = 0; `rayRight` and `rayUp` are scaled by `tan(fovY / 2)` (times the aspect for `rayRight`). `time` is in seconds and moves the clouds.
## Resize and cleanup
```ts
clouds.resize([width, height]); scene.set({ cloudView: clouds.view }); // after your output changes size; then bind the view again
clouds.dispose(); // after the last frame that encoded it was submitted
```
## Keep in mind
- Create `sky` with the camera's altitude and `encode` it first (a sky never encoded gives black clouds). The first `encode` also makes the noise (4 compute passes, 12 MiB): if that frame is discarded, the clouds stay empty for good, so `dispose` them and create them again.
- Every pixel of the small texture is marched every frame, in one render pass, with no history: the result depends only on `time` and the camera, and it has a little fixed grain. It costs 2.3 ms of GPU time at 1280 x 720 and `renderScale` 2 (Apple M5 Max) and grows with the pixels; `size` need not be the canvas size.
- With `sunIlluminance` above about 190,000 the brightest cloud edges clip; keep `time` and `seed` under 1e7.
## Check
`pnpm exec vitest run apps/docs/registry/raymarched-cloud-layer`
