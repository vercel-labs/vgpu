# sah-bvh

Groups triangles into nested boxes so a ray can skip the ones it cannot hit.
The CPU builder follows [Wald (2007)](https://www.sci.utah.edu/~wald/Publications/2007/ParallelBVHBuild/fastbuild.pdf).

## Use
```wgsl
import { SahBvhNode, SahBvhTriangle } from "./types.wgsl";
import { sahBvhClosestHit, sahBvhAnyHit } from "./sah-bvh.wgsl";
@group(0) @binding(0) var<storage, read> nodes: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> order: array<u32>;
@group(0) @binding(2) var<storage, read> triangles: array<SahBvhTriangle>;
// In access.wgsl, not the entry shader, supply these hooks:
export fn sahBvhCount() -> u32 { return arrayLength(&nodes); }
export fn sahBvhNode(i: u32) -> SahBvhNode { return nodes[i]; }
export fn sahBvhIndex(i: u32) -> u32 { return order[i]; }
export fn sahBvhTriangle(id: u32) -> SahBvhTriangle { return triangles[id]; }
```
```ts
import { buildSahBvh } from "./sah-bvh";
const { nodes, order } = buildSahBvh(positions, indices);
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| bins | 16 | Number of buckets per axis to try when dividing triangles, from 2 to 64. |
## Keep in mind
- Bind dummy order and triangle records for an empty mesh, and use the exact node buffer size.
- Upload nodes and order unchanged; pad each triangle vertex to four floats and keep the original order.
- Supply packed xyz positions and triangle indices; rebuild when either changes.
- A closest hit returns the original triangle number in `id`, or `0xffffffffu` for a miss.
- Use `sahBvhAnyHit(ray)` for shadows and set the ray end to the light distance.
## Check
```sh
pnpm exec vitest run apps/docs/registry/sah-bvh
```
