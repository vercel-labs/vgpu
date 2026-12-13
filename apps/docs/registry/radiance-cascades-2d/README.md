# radiance-cascades-2d

Light a plane with any arrangement of emitters and opaque walls. Based on [Sannikov’s 2023 draft](https://github.com/Raikiri/RadianceCascadesPaper).

## Use
```ts
import { createRadianceCascades2d } from './radiance-cascades-2d';
const rc = createRadianceCascades2d(gpu, { size: emission.size });
frame(gpu, f => rc.encode(f, emission, occlusion));
const light = rc.light;
```

## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `size` | required | Matching input sizes in pixels, 1–2048 on each side. |
| `spacing` | 4 | Probe spacing in pixels: 1, 2, 4 or 8; raise it if the atlas exceeds 8192 rows. |

## Resize and cleanup
```ts
rc.resize(emission.size); // bind rc.light again
rc.dispose(); // after the last submission
```

## Keep in mind
- Supply linear nonnegative RGB in single-sample targets; red ≥ 0.5 in the wall mask blocks even a lamp.
- Read linear RGB from `light` before tone mapping; this is first-hit light, not repeated bounces.
- Each level doubles the spacing, interval length and number of directions, starting with eight directions.
- Spacing 4 and 8 use a half-size distance field but check hits at full size.
- Expect ringing near small lights, leaks behind thin walls and missed hits after 64 steps per interval.

## Check
`pnpm exec vitest run apps/docs/registry/radiance-cascades-2d`

[Error maps](demo/errors.png): tracer, cascades, absolute error (black to orange, 0–0.11); point above, slit below.
