# bezier-blade-grass

Draw wind-only grass on a square height grid, without mesh placement or collisions.
Each blade follows a quadratic curve as in [Jahrmann and Wimmer (2017)](https://www.cg.tuwien.ac.at/research/publications/2017/JAHRMANN-2017-RRTG/JAHRMANN-2017-RRTG-draft.pdf).

## Use
```ts
import { frame, init, target } from 'vgpu';
import { createBezierBladeGrass } from './bezier-blade-grass';
import { grassCamera } from './demo/view'; // or your own eye and column-major viewProjection
const gpu = await init({ requiredLimits: { maxStorageBuffersInVertexStage: 2 } });
const picture = target(gpu, { size: [1280, 720], format: 'rgba16float', depth: true });
const camera = grassCamera(16 / 9);
const grass = await createBezierBladeGrass(gpu, { maxBlades: 200000, surface: new Float32Array(4) });
grass.set({ camera, wind: 1.4, windDirection: [1, 0] });
frame(gpu, f => {
  grass.simulate(f, 1/60);
  f.pass({ target: picture }, pass => grass.draw(pass, camera));
});
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| maxBlades | required | Integer count from 1 to 1,000,000; budget 56 bytes each. |
| surface | required | Square Float32Array of heights in metres, X fastest, at least 2 × 2. |
| size / height | 20 / 0.45 | Centred square side and blade height in metres. |
| wind / windDirection | 1 / [1, 0] | Nonnegative strength and nonzero XZ direction, normalised for you. |
| stiffness | 4 | Recovery rate per second; change it and both wind inputs through `set`. |
| range / lod | 22 / 6 | Metres to fade out completely and switch to two segments. |
| tolerance | 0.05 | Clip-space padding at the sides and far plane. |
## Keep in mind
- Gusts change the slope, not a free tip. An upward direction sets the bend; the chord and control polygon set the scale. A zero-time step only refreshes visibility after placement.
- Request two vertex storage slots at init; without them the draw fails with `VGPU-LIMIT-STORAGE-VERTEX` and has no fallback.
- Encoding is split so you can draw inside your own depth pass; another draw camera reuses the last cull and cannot recover off-camera shadows.
- Simulate once per frame with 0–0.1 seconds; substeps of at most 1/30 s preserve estimated, not exact, length.
- For custom shading adapt `passes/draw.wgsl`: bind `blades` and `visible`, call `bezierBladeSlot`, `bezierBladeUnpack` and `bezierBladeStripVertex`, and draw strips indirectly from `args` at bytes 0 and 16.
- Call `reset()` after discarding a frame and `dispose()` after the last submission.
## Check
`pnpm exec vitest run apps/docs/registry/bezier-blade-grass`
