# Ferris wheel at night

Spin a Ferris wheel over concrete that is still wet from the rain. Every one of its 724 bulbs is a real light: it moves, changes, and throws light and reflections of its own.

## Run
Open `/examples/ferris-wheel` or run `npx vgpu registry pull example:ferris-wheel --out ./ferris-wheel`.
Call `mount(canvas)` from `live.ts` with a focusable canvas inside a positioned container. Await `ready` and call `dispose()` on removal.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag inside the wheel | Spin it. The cabins swing, and the motor takes over again. |
| Drag elsewhere, or use Left and Right | Look around. |
| Wheel | Zoom. |
| Lights, or L | Steady, Waves, Chase or Twinkle. |
| Speed, or Space | Set the motor, or stop and start it. |
| Exposure, Reset view | Change the brightness, or go back to the first view. |

## How it works
- `model.ts` hangs 16 cabins and strings the bulbs along rims, spokes, legs, tents and wires.
- `scene.ts` turns the wheel, keeps the cabins upright and sets how bright each bulb is. It passes both to the tracer once per frame.
- With more than four lights, `mis-path-tracer` sorts them into a tree. Each point it shades then looks for the bulbs that matter there.
- `passes/paint.wgsl` paints concrete, puddles, boards and awnings. `passes/dusk.wgsl` paints the sky.

## Uses
- `mis-path-tracer` builds the parts, traces the scene, carries light from frame to frame and adds the glow.
- `improved-perlin-noise` breaks up the ground and clouds.

## Keep in mind
While the bulbs move, light on the ground lags a few frames behind them. Lower `motion.relit` in `scene.ts` for less lag and more noise.
Turning the wheel takes about 10 ms of script per frame on an M5 Max, on top of the GPU.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/ferris-wheel
```
