# Radiance Cascades

A dark grid with a lit triangle in the middle, where you paint coloured light with the pointer. It shows 2D lighting with radiance cascades: probes at growing spacing trace short to long rays through a distance field, and the levels merge from the coarsest down to one result per pixel.

## Run
```sh
npx vgpu registry pull example:radiance-cascades --out ./radiance-cascades
```

Live page: `/examples/radiance-cascades`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag on the canvas (mouse or one touch) | Paints a light stroke 5 px in radius; each stroke gets a new colour, a click paints a dot |
| View | Final, Emitters, Distance field, or one `Cascade N atlas` per cascade (only those that exist) |
| Clear canvas | Removes the painted light; the triangle stays |

## How it works
The chain below runs only when something changed (a stroke, View, Clear, resize). Other frames run only the last step.
- `paint-emitter.wgsl` adds the stroke and the triangle to the emitter texture: RGB is radiance, alpha marks painted pixels, which also block light. Strokes combine with `max`, not a sum.
- `jfa-init.wgsl` seeds every painted pixel with its own position, then `jfa-pass.wgsl` runs a jump flood (JFA): each pass keeps the nearest seed found `jump` texels away. The jumps halve from `2^(n-1)` down to 1, where `n = ceil(log2(longest side))`, then two more passes with jump 1.
- `sdf-finalize.wgsl` turns the seeds into a distance field (distance in pixels to the nearest painted pixel).
- `radiance-cascade.wgsl` runs once per cascade, highest first. Cascade `c` has a probe every `2^c` px with `4^(c+1)` rays; each probe sphere-traces its ray interval through the field (`sdf-sample.wgsl`, at most 16 steps), then merges the four rays of the next cascade that split its direction, each interpolated between the four nearest probes of that cascade. `rc-directions.wgsl` maps probes and rays to atlas texels.
- `present.wgsl` averages cascade 0's four rays per pixel, lights the grid, tone-maps (ACES) and writes sRGB.

## Keep in mind
- There is no bounce: painted shapes emit and block light, and the grid does not reflect any.
- Cascades: 6 when the canvas diagonal in device pixels exceeds about 682, otherwise 5 (`createScene` in `simulation.ts`).
- JFA seeds use an `rgba32float` render target (pixel coordinates need f32); everything else is `rgba16float`.
- A changed frame costs 1 paint, 1 init, `ceil(log2(longest side)) + 2` JFA, 1 finalize, 5 or 6 cascade passes and 1 present. Each cascade pass covers an atlas of about twice the canvas width and height.
- A resize or pixel-ratio change (up to 2) rebuilds all targets and clears the painting.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/radiance-cascades
```
