# sah-bvh

Skip groups of triangles with the adapter below or [drive the steps from your own buffers](./step-trial.md).
We bin all three axes, not just the widest centroid axis of [Wald (2007)](https://www.sci.utah.edu/~wald/Publications/2007/ParallelBVHBuild/fastbuild.pdf).

## Use
```wgsl
import { SahBvhNode, SahBvhTriangle } from "./types.wgsl";
import { sahBvhClosestHit, sahBvhAnyHit } from "./sah-bvh.wgsl";
@group(0) @binding(0) var<storage, read> nodes: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> order: array<u32>;
@group(0) @binding(2) var<storage, read> triangles: array<SahBvhTriangle>;
```
The linker keeps the entry globals `nodes`, `order`, `triangles` by name, not entry hooks. Edit the imported `access.wgsl` instead:
```wgsl
import { SahBvhNode, SahBvhTriangle } from "./types.wgsl";
export fn sahBvhCount() -> u32 { return arrayLength(&nodes); }
export fn sahBvhNode(i: u32) -> SahBvhNode { return nodes[i]; }
export fn sahBvhIndex(i: u32) -> u32 { return order[i]; }
export fn sahBvhTriangle(id: u32) -> SahBvhTriangle { return triangles[id]; }
```
```ts
import { buildSahBvh, packSahBvhTriangles } from "./sah-bvh";
const triangles = packSahBvhTriangles(positions, indices);
const { nodes, order } = buildSahBvh(positions, indices);
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| bins | 16 | Number of buckets per axis to try when dividing triangles, from 2 to 64. |
## Keep in mind
- Bind dummy order and triangle records for an empty mesh, and use the exact node buffer size.
- Upload all three buffers unchanged; triangles use 48 bytes each, in original order.
- Supply packed xyz positions and triangle indices; rebuild when either changes.
- A closest hit returns the original triangle number in `id`, or `id = 0xffffffffu` and `t = ray.tMax` on a miss.
- Use `sahBvhAnyHit(ray)` for shadows and set the ray end to the light distance.
## Check
```sh
pnpm exec vitest run apps/docs/registry/sah-bvh
```
