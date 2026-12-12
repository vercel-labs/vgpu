# froxel-volumetric-fog

Fog that light passes through: ground and height fog, lit by the sun and the sky, with shafts where your scene casts shadows.
It follows [Wronski (2014)](https://advances.realtimerendering.com/s2014/index.html) and [Hillaire (2015)](https://www.ea.com/frostbite/news/physically-based-unified-volumetric-rendering-in-frostbite), with sky-view-lut's sun and sky.

## Use
```wgsl
import { FroxelVolumetricFogGrid, froxelVolumetricFogSample, froxelVolumetricFogApply } from "./froxel-volumetric-fog.wgsl";
@group(0) @binding(4) var<uniform> grid: FroxelVolumetricFogGrid; // + integrated: texture_3d<f32>; fogSampler: sampler
let fog = froxelVolumetricFogSample(grid, integrated, fogSampler, screenUv, metres); // uv 0..1, v down; sky: a large distance
colour = froxelVolumetricFogApply(surface, fog); // surface * fog.transmittance + fog.inscatter
```
```ts
import { createFroxelVolumetricFog, froxelVolumetricFogUniform } from "./froxel-volumetric-fog";
const fog = await createFroxelVolumetricFog(gpu, { sky, camera: { position, forward, up: [0, 1, 0], verticalFov, aspect }, shadow: { map: sunDepth, viewProjection } });
frameLoop(gpu, (frame) => {
  fog.set({ camera }); frame.pass(sunDepth, occluders); // your sun shadow map, every frame it changes
  sky.encode(frame); fog.encode(frame);                // the sky first: the fog reads its sun and sky
  scene.set({ grid: froxelVolumetricFogUniform(fog), integrated: fog.integrated, fogSampler: fog.sampler });
});
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `medium.density` | 0.02 | Fog per metre at ground level (0.02: you see about 150 m). |
| `medium.baseHeight`, `medium.falloff` | 0, 15 | Uniform below `baseHeight` m, thinning by e every `falloff` m above. |
| `medium.anisotropy` | 0.6 | How much brighter the fog is looking towards the sun (0 to 0.95). |
| `medium.albedo`, `ambient`, `sun` | 0.9, 1, 1 | Colour of the scattered light; strength of the sky's and the sun's. |
| `shadow` | none | `{ map, viewProjection, bias }`: a depth target from the sun; without it, no shafts. |
| `maxDistance`, `size` | 150, [64, 36, 64] | Metres the fog reaches; cells across, down and in depth. |
## Keep in mind
- `viewProjection` takes world points to the map's clip space, depth 0 to 1 growing away from the sun; clear the map to 1.
- Draw the sky with a large distance (1e6): beyond `maxDistance` the last slice is read, so the sky is fogged too. Fog thinner than 1e-4 per metre loses precision (half floats).
- Thin objects need a fine map and enough cells to cast shafts; the cells are coarse, so a shaft's edge is soft, and nothing flickers.
- Cells behind a surface are in its shadow: ground seen at a grazing angle a few metres away can show a band per row of cells; raise `size[1]` or look over it.
- Two compute passes; 2.25 MiB of volumes at the default size; the inject pass takes one filtered shadow comparison per cell, and its workgroups share one read of the sky.
## Check
```sh
pnpm exec vitest run apps/docs/registry/froxel-volumetric-fog
```
