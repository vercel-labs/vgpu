# mis-path-tracer

Trace one camera sample per frame and combine light and surface samples using [Veach (1997)](https://graphics.stanford.edu/papers/veach_thesis/).
On four plates at 16 proposals per vertex, luminance variance was 0.034 light (16 spp), 0.232 BSDF (16), 0.023 both (8 pairs).

## Use
`access.wgsl` reads `materials` by name. The trace pass also imports `sah-bvh/access.wgsl`, which reads `nodes`, `order`, `triangles`; edit adapters and entry bindings together.
```wgsl
// In access.wgsl, not the entry:
export fn misMaterial(id: u32) -> MisMaterial { return materials[id]; }
```
```ts
import { buildSahBvh, packSahBvhTriangles } from '../sah-bvh/sah-bvh';
import { misMaterialRecord } from './materials';
import { createMisPathTracer } from './mis-path-tracer';
const { nodes, order } = buildSahBvh(positions, indices);
const triangles = packSahBvhTriangles(positions, indices); // 48 bytes each
const materials = new Float32Array(order.length * 20); // 80 bytes: colour + roughness, emission, three padded normals
faces.forEach(({ colour, roughness, a, b, c, emission }, id) => materials.set(misMaterialRecord(colour, roughness, a, b, c, emission), 20 * id));
const upload = data => { const b = storage(gpu, data.byteLength, 'read'); b.write(data); return b; };
const tr = await createMisPathTracer(gpu, { size: [1280,720], nodes: upload(nodes), order: upload(order), triangles: upload(triangles), materials: upload(materials), lights: 2 });
frame(gpu, f => { tr.encode(f); display.set({ mean: tr.output, display: { width: 1280, encode: 1 } }); f.pass(output, display); }); // demo/display.wgsl
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| eye, look, fov | [0,0,4], [0,0,0], 45 | Position, target and vertical degrees (1–175), Y up. |
| bounces, roulette | 5, true | Stop after 1–16 scatters; randomly shorten paths from scatter three. |
| mode, seed | both, 0 | `light`, `bsdf` or `both`, and a u32 scramble seed. |
## Resize and cleanup
`tr.resize([width,height])` replaces `tr.output`; rebind it. Call `tr.dispose()` when done.
## Keep in mind
- Put two-sided emitters first: `lights` is fixed at creation; each triangle is equally likely regardless of area.
- Roughness 0 is diffuse, 0.05–1 is single-scatter metal; near normal incidence a white metal loses about 1%, 18% and two thirds at 0.3, 0.6 and 1. See `multiscatter-energy-compensation` for the remedy.
- Encode once per submitted frame; call `reset()` after editing buffers or cancelling a frame.
- Output is linear `vec4f`; the two compute passes use 32 bytes per pixel plus your scene.
## Check
`pnpm exec vitest run apps/docs/registry/mis-path-tracer`
