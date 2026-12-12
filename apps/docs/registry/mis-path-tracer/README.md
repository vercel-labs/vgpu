# mis-path-tracer

Trace a triangle scene one sample at a time, blending light and surface sampling to reduce noise.
The weights follow [Veach (1997)](https://graphics.stanford.edu/papers/veach_thesis/).

## Use
```wgsl
// In access.wgsl, adapt this function to your material storage.
export fn misMaterial(id: u32) -> MisMaterial { return materials[id]; }
```
```ts
import { createMisPathTracer } from './mis-path-tracer';
const tracer = await createMisPathTracer(gpu, { size: [1280, 720], nodes, order, triangles, materials, lights: 2 });
frame(gpu, f => tracer.encode(f));
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| eye, look | [0,0,4], [0,0,0] | Camera position and target, Y up. |
| fov | 45 | Vertical field of view in degrees, 1 to 175. |
| bounces | 5 | Maximum scattering events, 1 to 16. |
| mode | both | Combine both methods, or isolate `light` or `bsdf`. |
| seed | 0 | Unsigned 32-bit scramble seed. |
## Resize and cleanup
```ts
tracer.resize([width, height]); // bind tracer.output again
tracer.dispose();
```
## Keep in mind
- Put the light triangles first and give their count in `lights`; emission is two-sided.
- Use the hierarchy's triangle layout and one material per original triangle, with three padded normals.
- Zero roughness means diffuse; 0.05 to 1 means metal with colour as normal-incidence reflectance.
- Encode once per submitted frame and call `reset()` after editing buffers or cancelling a frame.
- Read linear RGB from `tracer.output`; the two passes use 32 bytes per pixel plus your scene.
## Check
`pnpm exec vitest run apps/docs/registry/mis-path-tracer`
