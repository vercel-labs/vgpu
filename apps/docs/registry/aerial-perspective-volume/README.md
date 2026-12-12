# aerial-perspective-volume

Hazes what you draw with the air between it and the camera: far hills turn blue, and warm towards a low sun.
It follows the aerial-perspective volume of [Hillaire (2020)](https://sebh.github.io/publications/), with the air of sky-view-lut.

## Use
```wgsl
import { AerialPerspectiveVolume, aerialPerspectiveVolumeSample, aerialPerspectiveVolumeApply } from "./aerial-perspective-volume.wgsl";
@group(0) @binding(4) var<uniform> air: AerialPerspectiveVolume; // + inscatter, transmittance: texture_3d<f32>; airSampler: sampler
let a = aerialPerspectiveVolumeSample(air, inscatter, transmittance, airSampler, screenUv, metres); // uv: 0..1, v down
colour = aerialPerspectiveVolumeApply(surface, a); // surface * a.transmittance + a.inscatter
```
```ts
import { createAerialPerspectiveVolume, aerialPerspectiveVolumeUniform } from "./aerial-perspective-volume";
const volume = await createAerialPerspectiveVolume(gpu, { sky, camera: { forward, up: [0, 1, 0], verticalFov, aspect } });
frameLoop(gpu, (frame) => { volume.set({ camera }); // when the camera turns
  sky.encode(frame); volume.encode(frame);   // the sky first: the volume reads its tables
  scene.set({ air: aerialPerspectiveVolumeUniform(volume), inscatter: volume.inscatter, transmittance: volume.transmittance, airSampler: volume.sampler });
});
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `camera` | required | `forward`, `up`, `verticalFov` (radians) and `aspect` of the picture it lies over. |
| `maxDistance` | 64 000 | Metres the volume reaches; beyond 97% of it the last slice is read. |
| `size` | [32, 32, 32] | Texels across, down and in depth. |
## Resize and cleanup
```ts
volume.set({ camera: { ...camera, aspect: width / height } }); volume.dispose();
```
## Keep in mind
- Keep the sky's `altitude` at the camera's height: the volume starts at the sky's observer, and a camera that moves sideways changes nothing.
- `metres` is the true distance along the view ray: a scaled distance is cut at the ground and draws rings.
- In clear air it is subtle: from a few metres up, water 8 km away keeps 85% of its light, so a sea horizon stays a line. A hazier sky `medium` softens it, and dims the sun and sky too.
- Where the volume ends it does not blend into the sky: hide the seam with distance or terrain. No shadows in the air (shafts are froxel-volumetric-fog's).
- One compute pass of 32 x 32 threads, 32 steps each with two table reads; two 32^3 `rgba16float` textures (512 KiB).
## Check
```sh
pnpm exec vitest run apps/docs/registry/aerial-perspective-volume
```
