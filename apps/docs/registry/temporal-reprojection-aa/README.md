# temporal-reprojection-aa

Combine jittered frames while keeping moving edges sharp. This follows Brian Karis, [High-Quality Temporal Supersampling](https://advances.realtimerendering.com/s2014/epic/TemporalAA.pptx) (2014).

## Use
```ts
import { createTemporalReprojectionAa, temporalJitter } from './temporal-reprojection-aa';
const aa = createTemporalReprojectionAa(gpu, { size: [1280, 720] });
const [dx, dy] = temporalJitter(0); // offset the sample in pixels; advance once per frame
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
- Supply two matching rgba16float targets: linear colour in [0,1] and motion in pixels, previous position minus current, right and down positive, without jitter.
- Put motion in red and green and set blue to 1 for valid history or 0 for a newly visible surface.
- Call `aa.reset()` after cuts or cancelled frames; use zero motion and valid history throughout a progressive run.
- Read `aa.texture` again after each encode: two targets alternate, about 14 MiB at 720p.
- Thin details can disappear when every neighbour misses them; long averages lose precision in half floats.
## Check
`pnpm exec vitest run apps/docs/registry/temporal-reprojection-aa`
