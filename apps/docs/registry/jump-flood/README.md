# jump-flood

Turn a mask into two distance fields in one texture. Based on [Rong and Tan, 2006](https://www.comp.nus.edu.sg/~tants/jfa/i3d06.pdf).

## Use
```ts
import { createJumpFlood } from './jump-flood';
const flood = createJumpFlood(gpu, { size: mask.size });
frame(gpu, f => flood.encode(f, mask));
const field = flood.distance;
```

## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `size` | required | Mask width and height, each 1 to 2048 pixels. |
| `extraPass` | true | Spend one more pass correcting missed neighbours. |

## Resize and cleanup
```ts
flood.resize(mask.size); // bind flood.distance again after a resize
flood.dispose(); // after submitting the last frame
```

## Keep in mind
- Use a separate single-sample colour target; red at or above 0.5 counts as inside.
- Red is distance to the nearest inside pixel and green is signed distance, negative inside.
- Green jumps from −1 to +1 between adjacent inside and outside centres, never zero; use `g - 0.5 * sign(g)` for the half-pixel edge convention.
- A missing class is one image diagonal away; half-float distances step by 1 pixel from 1024 and 2 from 2048.
- For a custom seed pass, call `jumpFloodSeed(p, inside)` with an integer pixel centre and your own mask test.
- The result can overestimate distance, so do not assume a ray step is safe.
- Allow 24 bytes per pixel for three half-float targets.

## Check
`pnpm exec vitest run apps/docs/registry/jump-flood`
