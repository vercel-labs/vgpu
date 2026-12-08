# pyramid-bloom

Makes the bright parts of an HDR image glow (HDR: pixel values above 1 are allowed).
It follows J. Jimenez, ["Next Generation Post Processing in Call of Duty: Advanced Warfare"](https://advances.realtimerendering.com/s2014/index.html) (2014).

## Use
```ts
import { createPyramidBloom } from "./pyramid-bloom";
const bloom = createPyramidBloom(gpu, { size: scene.size }); // scene: your rgba16float HDR target
frameLoop(gpu, (frame) => {
  frame.pass(scene, sceneDraw);
  bloom.encode(frame, scene, output); // output: a surface or a target, not `scene`
});
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `levels` | 6 | How many times the image is halved; read `bloom.levels` for the count used. |
| `intensity` | 0.04 | Mix of blur into the picture, 0 to 1. Also `bloom.set({ intensity })`. |
| `radius` | 1 | How far the glow spreads. Also `bloom.set({ radius })`. |
| `fireflySuppression` | false | Stops one very bright pixel from flickering. |
## Resize and cleanup
```ts
bloom.resize([width, height]); // after scene.resize; bloom.texture is now a new target
bloom.dispose(); // frees only what bloom made; scene and output stay yours
```
## Keep in mind
- The output is linear light and is not tone-mapped: map it to the screen yourself.
- The mix makes lit mid-tones slightly darker, because the blur replaces part of the picture.
- After `resize`, read `bloom.texture` again.
- The input must have the size given to the primitive; otherwise `encode` throws and names `resize`.
- `fireflySuppression` stops one very bright pixel from flickering, but large bright areas glow less.
## Check
```sh
pnpm exec vitest run apps/docs/registry/pyramid-bloom
```
