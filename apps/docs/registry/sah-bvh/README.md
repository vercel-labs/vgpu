# sah-bvh
Skip groups of triangles with a stackless, caller-driven loop for camera and shadow rays. We bin all three axes, not just the widest centroid axis of [Wald (2007)](https://www.sci.utah.edu/~wald/Publications/2007/ParallelBVHBuild/fastbuild.pdf).
## Use
```wgsl
import { Ray } from "../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { SahBvhNode, SahBvhTriangle, SahBvhHit } from "./types.wgsl";
import { sahBvhStart, sahBvhStep, sahBvhTriangleStep } from "./sah-bvh.wgsl";
@group(0) @binding(0) var<storage, read> nodes: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> order: array<u32>;
@group(0) @binding(2) var<storage, read> triangles: array<SahBvhTriangle>;
fn trace(ray: Ray, stopEarly: bool) -> SahBvhHit {
  var s = sahBvhStart(ray, arrayLength(&nodes), stopEarly);
  while (!s.done) {
    if (s.first < s.end) {
      let id = order[s.first];
      s = sahBvhTriangleStep(s, id, triangles[id]);
    } else {
      s = sahBvhStep(s, nodes[s.node]);
    }
  }
  return s.best;
}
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
- Copy `trace` into your entry. Use `trace(ray, false)` for closest or `trace(ray, true).id != 0xffffffffu` for visibility blockers.
- `first` is a permutation slot, not a triangle ID. Replace `triangles[id]` with your own fetch for indexed storage.
- Always assign the returned state; never advance its cursors yourself.
- Stop only at `done`: the final leaf can still need triangles after `node` reaches the node count.
- A miss keeps `ray.tMax`; for empty meshes bind dummy order and triangle records, keeping the exact node buffer size.
## Check
`pnpm exec vitest run apps/docs/registry/sah-bvh`
