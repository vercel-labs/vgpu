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
| `emissionCoverage` | `false` | Enable for antialiased lamps with RGB premultiplied by coverage in alpha. |

## Resize and cleanup
```ts
rc.resize(emission.size); // bind rc.light again
rc.dispose(); // after the last submission
```

## Keep in mind
- Supply linear nonnegative RGB in single-sample targets; red ≥ 0.5 in the wall mask blocks even a lamp.
- By default any positive RGB blocks the ray, regardless of alpha. For moving lamps, enable `emissionCoverage` and write `vec4f(color * coverage, coverage)` with coverage in [0,1]. A partly covered edge then transmits the remaining light instead of hiding its own bright interior. Zero RGB stays empty.
- Walls remain opaque. There are no repeated bounces or accumulated frames.
- Each level doubles the spacing, interval length and number of directions, starting with eight directions.
- Spacing 4 and 8 use a half-size distance field but check hits at full size.
- Probes inside lights or walls are excluded; nearby halos, dark gaps without a valid probe and missed hits after 64 steps can remain.
- At spacing 4, the thinnest tested width keeping both wall leaks below 0.001 was three spacings (12 px across x); this is not a guarantee.
- For custom scenes, use `radianceCascades2dMarchStart(start)` and `radianceCascades2dMarchStep(state, stepPx, hit)` in your own loop.
- Supply a safe step in pixels and `hit` as premultiplied RGB plus transmittance; stop at zero transmittance or the interval end.

## Check
`pnpm exec vitest run apps/docs/registry/radiance-cascades-2d`

[Error maps](demo/errors.png): tracer, cascades, absolute error (black to orange, 0–0.5); point and slit at pitch 1, repeated at default 4.
