# Caller-driven traversal trial

Use `steps.wgsl` without `access.wgsl` to read your own buffers. `loadTriangle(id)` below is yours; it returns a `SahBvhTriangle` in original triangle order.

```wgsl
import { sahBvhStart, sahBvhStep, sahBvhTriangleStep } from "./steps.wgsl";
var s = sahBvhStart(ray, arrayLength(&tree), false);
while (!s.done) {
  if (s.first < s.end) {
    let id = ids[s.first];
    s = sahBvhTriangleStep(s, id, loadTriangle(id));
  } else {
    s = sahBvhStep(s, tree[s.node]);
  }
}
let hit = s.best;
```

For shadow rays, pass `true` instead of `false` and read `s.best.id != 0xffffffffu`. The half-open range indexes the permutation, not the input triangles. A pending leaf can still have work when `s.node` equals the node count. Stop only at `s.done`; do not advance the cursors yourself.

## What changes for indexed storage

Here is the common part for positions in a tightly packed array and separate triangle indices. The four bindings always belong in the entry shader. No triangle repacking is needed.

```wgsl
import { Ray } from "../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { SahBvhNode, SahBvhTriangle } from "./types.wgsl";
@group(0) @binding(0) var<storage, read> tree: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> ids: array<u32>;
@group(0) @binding(2) var<storage, read> xyz: array<f32>;
@group(0) @binding(3) var<storage, read> indices: array<u32>;
```

Put these readers in the entry for steps, or in `access.wgsl` for the adapter. Keep all imports before declarations.

```wgsl
fn vertex(i: u32) -> vec3f {
  let k = 3u * indices[i];
  return vec3f(xyz[k], xyz[k+1u], xyz[k+2u]);
}
fn loadTriangle(id: u32) -> SahBvhTriangle {
  let i = 3u * id;
  return SahBvhTriangle(vertex(i), vertex(i+1u), vertex(i+2u));
}
```

The adapter alternative to the first block is two lines in the entry and five in `access.wgsl`:

```wgsl
// Entry: import at the top and call inside your shader.
import { sahBvhClosestHit } from "./sah-bvh.wgsl";
let hit = sahBvhClosestHit(ray);
```

```wgsl
// access.wgsl: import at the top and add these hooks beside the readers.
import { SahBvhNode, SahBvhTriangle } from "./types.wgsl";
export fn sahBvhCount() -> u32 { return arrayLength(&tree); }
export fn sahBvhNode(i: u32) -> SahBvhNode { return tree[i]; }
export fn sahBvhIndex(i: u32) -> u32 { return ids[i]; }
export fn sahBvhTriangle(id: u32) -> SahBvhTriangle { return loadTriangle(id); }
```

Counting nonblank code lines as shown, including braces, this is 14 common lines plus 11 for steps or 7 for the adapter. The adapter saves four lines but its hooks depend on exact global names. For steps, two differently named sets of bindings can coexist without changing the module. See `step-probe.wgsl` for a complete entry that handles both queries.

## State and composition

The state carries a shortened ray, inverse direction, node count, best hit, next node, two range cursors and two flags. It is local to the caller, not a buffer layout. Both forms need the same traversal data; the step version makes the pending range and control flow explicit. Advancing the wrong cursor or ignoring a returned state can stall the loop. Supply the original triangle ID, not the slot. A mismatched step kind is a no-op, not an error detector for bad indices.

Wrap the loop once in an entry-local `trace(ray, stopEarly)` as in the probe. A bounce loop can then call that helper twice, for an intersection and a shadow query. The traversal loop still executes inside the bounce loop; the user need not inline it. A reusable bounce step would have to yield ray requests and accept results. The existing path tracer cannot call a caller-local helper by an undeclared name.

## Reproduce

`pnpm exec vitest run apps/docs/registry/sah-bvh` compares both forms against exhaustive intersections. On a native device with timestamp queries, run `SAH_BVH_TRIAL=1 pnpm exec vitest run apps/docs/registry/sah-bvh/step-cost.test.ts` to compare the same indexed mesh and ray buffer. The first pass checks IDs, distances and traversal counts per pixel; separate timed passes omit the triangle counter and readback. The workload uses coherent camera rays, not secondary rays in a dense scene.
