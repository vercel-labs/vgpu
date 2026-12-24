# refit-bvh

Trace rays among thousands of boxes, spheres or other shapes that all move every frame. The split rule is from [Wald (2007)](https://www.sci.utah.edu/~wald/Publications/2007/ParallelBVHBuild/fastbuild.pdf) and the rounding margin from [Ize (2013)](https://jcgt.org/published/0002/02/02/).

## Use
```wgsl
import { RefitBvhNode, refitBvhStart, refitBvhVisit, REFIT_BVH_INNER } from "./refit-bvh.wgsl";
var walk = refitBvhStart(ray, arrayLength(&nodes)); // a Ray from ray-primitive-intersections
while (!walk.done) {
  let near = refitBvhVisit(&walk, nodes[walk.node]);
  if (walk.first == REFIT_BVH_INNER) { continue; }
  for (var c = 0u; c < 4u; c++) {
    if (near[c] > walk.tMax) { continue; }
    let item = order[walk.first + c];
    let t = myShape(item, ray, walk.tMax); // yours: the distance, or -1
    if (t >= 0.0) { walk.tMax = t; closest = item; } // for a shadow ray, stop here instead
  }
}
```
```ts
import { createRefitBvh } from './refit-bvh';
const tree = await createRefitBvh(gpu, { count, bounds }); // bounds: min xyz, 0, max xyz, 0 per item
tree.set({ boxes });       // the same numbers on the CPU, to choose a good arrangement
tree.encode(frame);        // every frame, after you wrote bounds
trace.set({ nodes: tree.nodes, order: tree.order });
```
## Keep in mind
- Answers stay right however far items move, but rays slow down: call `set` again a few times a second, or run `arrangeRefitBvh` in a worker and pass its `order`.
- An item with min above max on any axis is absent, and costs rays nothing.
- `refitBvhBoxBounds` gives the box around a turned box, for a compute pass that writes `bounds`.
- For triangle meshes use `sah-bvh` or `instanced-bvh`: this tree only knows boxes, and your shader tests what is inside.
- 10,000 items take 1.1 MiB, and a refit about 0.03 ms on an Apple M5 Max.
## Check
```sh
pnpm exec vitest run apps/docs/registry/refit-bvh
```
