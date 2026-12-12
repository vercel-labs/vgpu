# bezier-blade-grass

Draw a patch of grass that bends in gusts on your height grid.
Each blade follows a quadratic curve as in [Jahrmann and Wimmer (2017)](https://www.cg.tuwien.ac.at/research/publications/2017/JAHRMANN-2017-RRTG/JAHRMANN-2017-RRTG-draft.pdf).

## Use
```ts
import { createBezierBladeGrass } from './bezier-blade-grass';
const gpu = await init({ requiredLimits: { maxStorageBuffersInVertexStage: 2 } });
const grass = await createBezierBladeGrass(gpu, { maxBlades: 200000, surface: new Float32Array(4) });
frameLoop(gpu, (frame) => {
  grass.set({ camera }); // eye: [x,y,z], viewProjection: column-major Float32Array(16)
  grass.simulate(frame, 1/60);
  frame.pass({ target: picture }, pass => grass.draw(pass, camera)); // depth enabled
});
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| maxBlades | required | Integer count from 1 to 1,000,000. |
| surface | required | Square Float32Array of heights in metres, X fastest, at least 2 × 2. |
| size / height | 20 / 0.45 | Centred square side and blade height in metres. |
| wind | 1 | Gust strength, also through set; zero gives still air. |
| range / lod | 22 / 6 | Metres to fade out completely and switch to two segments. |

## Keep in mind
- Set the camera first, simulate once per frame with elapsed seconds up to 0.1, then draw with the same camera.
- Call `reset()` after discarding a frame and `dispose()` after the last submission.
- Budget 56 bytes per blade plus the grid; read `args` words 1 and 5 for near and far counts after submission.
- For custom shading, `visible` holds offsets into `blades` in two halves; each offset starts three vec4s: root/height, tip/width-axis X, middle Y/width-axis Z/tint/half-width.

## Check
`pnpm exec vitest run apps/docs/registry/bezier-blade-grass`
