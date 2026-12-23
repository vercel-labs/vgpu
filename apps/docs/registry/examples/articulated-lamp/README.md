# Articulated lamp

Aim the red enamel shade and watch the pool of light move. The light comes from the same bulb you see inside the reflector.

## Run
Open `/examples/articulated-lamp` or run `npx vgpu registry pull example:articulated-lamp --out ./articulated-lamp`.
Call `mount(canvas)` from `live.ts` with a focusable canvas inside a positioned container. Await `ready` and call `dispose()` on removal.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag left or right, or use Left and Right | Tilt the shade. |
| Drag vertically, or use Up and Down | Raise or lower the arm. |
| Toggle close-up or C | Inspect the spray finish or return to the wide shot. |
| Shift-drag or wheel | Orbit or zoom. The camera follows the shade up close. |
| Arm, Shade | Set either joint angle in degrees. |
| Exposure | Change the displayed brightness. |
| Reset or Home | Restore the original pose, camera and brightness. |

## How it works
- `demo/model.py` exports the enamel shell, metal links and diffuser to `model.ts`. Only the painted parts carry grain settings.
- `scene.ts` rotates the upper arm about the elbow, then carries the shade and bulb on the wrist. `live.ts` publishes the new poses together.
- `createMisView` in `mis-path-tracer/view.ts` draws the surfaces, traces their light and averages it over the frames before. Once nothing moves, the exact picture builds up and takes over.

## Uses
- `instanced-bvh` updates the hierarchy of moving parts while reusing their triangle trees.
- `mis-path-tracer` samples both light sources and reflecting surfaces.

## Keep in mind
The scene uses one bounce: the bulb lights the desk directly and appears in glossy reflections, but there is no indirect light from the shade.
WebGPU needs eight storage bindings. The image buffers use about 200 MiB at 1280 × 720, and 460 MiB on a display twice as dense. Moving the shade shifts the light a few frames after the lamp.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/articulated-lamp
```
