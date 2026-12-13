# Path-traced still life

Clay, copper, silver and chalk spheres share a soft light. Watch grain settle as evenly distributed samples or plain random numbers choose paths for light.

## Run
Live page: `/examples/still-life`.
The registry is not in the gallery download API yet, so `npx vgpu examples pull still-life --out ./still-life` is not available.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag or left/right arrows | Orbit the plinth |
| Scroll or up/down arrows | Zoom |
| Sampler | Switch between scrambled Sobol and random PCG samples |
| Sample limit | Stop at this many samples per pixel; try 16 for both samplers |
| Samples / Restart | Read the count or start over |

## How it works
- `passes/trace.wgsl` sends one jittered camera ray per pixel through the shapes in `studio.wgsl`.
- At each hit it samples the softbox for diffuse light and continues along a diffuse or glossy direction.
- `scene.ts` alternates two images so the trace pass can average the new sample with earlier ones.
- `passes/finish.wgsl` compresses highlights and encodes the result for the screen.

## Uses
`ray-primitive-intersections`, `ggx-microfacet-brdf`, `ggx-vndf-sampling`, `owen-scrambled-sobol`, `pcg-hash`, `oklab-color`.

## Keep in mind
- Moving the camera, changing sampler or resizing clears the history.
- Paths stop after four ray segments. Capping bright samples at 24 limits speckles but loses light.
- At 1280 × 720 the two half-precision images use about 14 MiB. The limit is 256 samples per pixel.

## Check
```sh
pnpm exec vitest run apps/docs/registry/still-life
```
