# Ceramic keyboard

Press a porcelain key and watch its shadow move across the switch plate. The keyboard uses one mesh for 56 of its 67 caps.

## Run
Open `/examples/ceramic-keyboard` or run `npx vgpu registry pull example:ceramic-keyboard --out ./ceramic-keyboard`.
Call `mount(canvas)` from `live.ts` with a focusable canvas inside a positioned container. Await `ready` and call `dispose()` on removal.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Click, touch or type while focused | Press a key. Release it to let it return. |
| Drag or wheel | Orbit or zoom. |
| Exposure | Adjust the displayed brightness. |
| Reset view | Return to the initial camera. |

## How it works
- `demo/model.py` exports a milled case, cap shapes and separate lettering to `model.ts`.
- `live.ts` traces a ray to find the touched part. `scene.ts` moves both cap and ink along the tilted switch axis.
- `createMisView` in `mis-path-tracer/view.ts` draws the surfaces, traces their light and averages it over the frames before. Once nothing moves, the exact picture builds up and takes over.

## Uses
- `instanced-bvh` updates the hierarchy of moving parts while reusing their triangle trees.
- `mis-path-tracer` samples both light sources and reflecting surfaces.

## Keep in mind
WebGPU needs eight storage bindings. The image buffers use about 200 MiB at 1280 × 720, and 300 MiB on a display twice as dense. Light around a pressed key follows it within a few frames.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/ceramic-keyboard
```
