# instanced-bvh

Find the closest triangle or test for a blocker across moving copies of indexed meshes. Each copy shares its mesh as in [Physically Based Rendering §7.1.2](https://pbr-book.org/4ed/Primitives_and_Intersection_Acceleration/Primitive_Interface_and_Geometric_Primitives).

The origin transform uses a compensated dot product; see [Ogita, Rump and Oishi (2005)](https://www.tuhh.de/ti3/paper/rump/OgRuOi05.pdf).

## Use
```ts
import { frame, storage } from 'vgpu';
import { createInstancedBvh } from './instanced-bvh';

const scene = await createInstancedBvh(gpu, {
  meshes: [{ meshId: 7, positions: Float32Array.of(0,0,0, 1,0,0, 0,1,0), indices: Uint32Array.of(0,1,2) }],
  instances: [{ instanceId: 41, meshId: 7 }],
});
const rays = storage(gpu, 32, 'read');
const hits = storage(gpu, 24);
rays.write(Float32Array.of(0.25,0.25,2, 0, 0,0,-1, 2)); // origin, tMin, direction, tMax
frame(gpu, f => scene.encode(f, { rays, hits, count: 1 }));
const hit = await hits.read();
console.log(new Float32Array(hit)[0], new Uint32Array(hit)[3]); // 2, 41
scene.dispose();
```

## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `world` | identity | Column-major, invertible affine matrix from mesh to world space. |
| `mode` | `closest` | For shadows, pass `mode: 'any'` and `blocked` instead of `hits` for one 32-bit 0 or 1 per ray. |

## Keep in mind
- Assign unique IDs from 0 to 0xfffffffe separately to meshes and instances.
- Read three floats (`t, u, v`) then three unsigned integers (instance, mesh, original triangle); a miss has `tMax`, zero weights and IDs of `0xffffffff`.
- Both ends count, and `t` measures distance only for a unit direction.
- Each nonempty `scene.set({ transforms: [{ instanceId, world }] })` rebuilds the instance tree on the CPU, not the mesh trees; submit readers before updating again.
- Bind `scene.tables` in your own shader as in `demo/rings.wgsl`; you own the ray and output buffers, not the tables.

## Check
`pnpm exec vitest run apps/docs/registry/instanced-bvh`
