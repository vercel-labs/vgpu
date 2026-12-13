# temporal-reprojection-aa

Combine jittered frames while keeping moving edges sharp. This follows Brian Karis, [High-Quality Temporal Supersampling](https://advances.realtimerendering.com/s2014/epic/TemporalAA.pptx) (2014).

The preview shows one jittered frame on the left and the resolve on the right.
## Use
```ts
import { createTemporalReprojectionAa, temporalReprojectionAaJitter, temporalReprojectionAaJitterProjection } from './temporal-reprojection-aa';
const aa = createTemporalReprojectionAa(gpu, { size: [1280, 720] });
const sample = temporalReprojectionAaJitter(frameIndex);
const projection = temporalReprojectionAaJitterProjection(baseProjection, sample, current.size);
// Render current with this column-major projection and motion without jitter.
frame(gpu, f => {
  aa.encode(f, current, motion);
  show.set({ src: aa.texture });
  f.pass(output, show);
});
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| size | required | Width and height in pixels. |
| feedback | 0.9 | Fraction of history to keep, from 0 to 1; change with `aa.set({feedback})`. |
| progressive | false | Average stationary samples instead of limiting history; ignores feedback. |
## Resize and cleanup
```ts
aa.resize([640, 360]); // discards history when dimensions change
aa.dispose(); // after submission
```
## Keep in mind
- Supply two matching rgba16float targets: tone-mapped linear colour in [0,1] and motion in pixels, previous position minus current, right and down positive, without jitter.
- Put motion in red and green and set blue to 1 for valid history or 0 for a newly visible surface.
- Call `aa.reset()` after cuts or cancelled frames; progressive assumes a stationary scene and ignores motion and validity, so reset the whole mean on changes.
- Read `aa.texture` again after each encode: two targets alternate, 14 MiB at 720p or 28 MiB for progressive rgba32float (read with textureLoad).
- The basic 3×3 clamp has no reconstruction filter, luma weighting or anti-flicker; lines under one pixel can fade or vanish and flicker.
## Check
`pnpm exec vitest run apps/docs/registry/temporal-reprojection-aa`
