# Record player

Play a record in the last sun of the day. The grooves catch the light and stay put while the label turns beneath them.

## Run
Open `/examples/record-player` or run `npx vgpu registry pull example:record-player --out ./record-player`.
Call `mount(canvas)` from `live.ts` with a focusable canvas inside a positioned container. Await `ready` and call `dispose()` on removal.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Click the record, arm or large knob, or press Space | Play or stop. The arm lifts, swings and lowers. |
| Drag the record | Turn it by hand. |
| Click the front keys, press 3 or 4, or use Speed | Switch between 33 1/3 and 45 turns a minute. |
| Drag elsewhere, or use Left and Right | Look around. |
| Wheel | Zoom. |
| Exposure, Reset view | Change the brightness, or go back to the first view. |

## How it works
- `passes/paint.wgsl` paints walnut, vinyl, plaster, the label and the sleeve once, on the GPU. `lettering.ts` draws the type with strokes.
- `passes/room.wgsl` paints the sun, sky and room as one panorama. A window and leaves outside the picture cut the sunlight.
- `model.ts` puts turned, bent and rounded parts together; the vinyl is `brushed` around its u coordinate, which stretches the glints.
- `player.ts` moves the motor, arm and hand. `scene.ts` marks the spinning record as a move that changes no light.

## Uses
- `mis-path-tracer` builds the rounded parts, traces them under the panorama and carries light from frame to frame.
- `improved-perlin-noise` gives the wood, plaster and grooves their irregularities.

## Keep in mind
Light bounces twice. Reflections of reflections, such as the chrome in the lacquer, stop there.
The maps and panorama take about 80 MiB, and the image buffers about 200 MiB at 1280 × 720, or 300 MiB on a display twice as dense.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/record-player
```
