# Path-traced sculpture

A folded bronze loop stands on a stone plinth between a cool soft light and a warm lamp.
Move around it to see reflections and shadows settle as the camera stops.

## Run
Open `/examples/path-traced-sculpture` or `/preview/examples/path-traced-sculpture` in the docs app.
The gallery command `npx vgpu examples pull path-traced-sculpture --out ./path-traced-sculpture` does not yet serve registry examples.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag or arrow keys | Orbit around the sculpture. |
| Wheel or Distance | Move in for a detail or back to the room. |
| Exposure | Adjust brightness without losing samples. |
| Reset | Restore the first camera and exposure. |

## How it works
- `geometry.ts` expands the triangle strip in `public/models/path-traced-sculpture/fold.glb`, adds the room and builds the hierarchy.
- `gallery.ts` supplies scene buffers to `createMisPathTracer`; its trace pass answers BVH and material requests, then accumulation averages still frames.
- `passes/display.wgsl` fades out smoothing between samples 4 and 64, leaving just the film curve and vignette.

## Uses
- `sah-bvh` skips groups of triangles a ray misses.
- `mis-path-tracer` combines light and surface sampling for up to four scattering events.

## Keep in mind
- A camera move or resize starts accumulation again; the view stops sampling after 512 samples.
- At 1280 × 720 the two image buffers use about 28 MiB, in addition to the mesh and hierarchy.
- The camera stays inside the walls, so side views are closer than the starting view.

## Check
```sh
pnpm exec vitest run apps/docs/registry/path-traced-sculpture
```
