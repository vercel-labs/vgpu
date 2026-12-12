# sah-bvh

Groups triangles into nested boxes so a ray can skip the ones it cannot hit.
The CPU builder follows [Wald (2007)](https://www.sci.utah.edu/~wald/Publications/2007/ParallelBVHBuild/fastbuild.pdf).

## Use
```wgsl
import { SahBvhNode, SahBvhTriangle, sahBvhClosestHit, sahBvhAnyHit } from "./sah-bvh.wgsl";
fn sahBvhCount() -> u32 { return arrayLength(&nodes); }
fn sahBvhNode(i: u32) -> SahBvhNode { return nodes[i]; }
fn sahBvhIndex(i: u32) -> u32 { return order[i]; }
fn sahBvhTriangle(id: u32) -> SahBvhTriangle { return triangles[id]; }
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
- Upload nodes and order unchanged and keep triangles in their original order.
- Supply packed xyz positions and triangle indices; rebuild when either changes.
- A closest hit returns the original triangle number in `id`, or `0xffffffffu` for a miss.
- Use `sahBvhAnyHit(ray)` for shadows and set the ray end to the light distance.
## Check
```sh
pnpm exec vitest run apps/docs/registry/sah-bvh
```
