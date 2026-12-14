# Distance-field garden

A camera circles a garden with a pond, a stone lantern and a path through a gate.
The same distance field draws their surfaces, reflections and shadows without a mesh.

## Run
Open `/examples/distance-field-garden` or `/preview/examples/distance-field-garden` in the docs app.
The gallery command `npx vgpu examples pull distance-field-garden --out ./distance-field-garden` does not yet serve registry examples.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag or arrow keys | Turn and tilt the camera, stopping the orbit. |
| Orbit | Turn slowly, off initially with reduced motion. |
| Zoom or wheel | Change focal length. |
| Exposure | Brighten or darken the image. |
| Reset | Restore the starting camera and exposure. |

## How it works
- `garden.ts` prepares the sunlight and sky tables once.
- `garden.wgsl` measures the nearest surface along each camera ray.
- `passes/garden.wgsl` samples the same field toward the sun and along the normal, then traces a reflection in the pond.
- The same pass maps the light to display colours.

## Uses
`sdf-operators`, `sphere-tracing`, `sdf-soft-shadows`, `sky-view-lut`, `simplex-noise`, `oklab-color`, `filmic-tone-curves`.

## Keep in mind
- One pixel per CSS pixel; grazing angles can exhaust the sample budget.
- Add `?measure` to store 120 frame times in the canvas `data-timings`, including queue completion.

## Check
```sh
pnpm exec vitest run apps/docs/registry/distance-field-garden
```
