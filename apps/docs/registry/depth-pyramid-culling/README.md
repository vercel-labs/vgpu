# depth-pyramid-culling

Keep only instances that might be visible behind opaque surfaces.
The test follows [Hierarchical Z-Buffer Visibility](https://www.cs.cmu.edu/afs/cs/academic/class/15869-f11/www/readings/greene93_hierarchicalz.pdf), section 3.2.

## Use
Give the pass a colour copy of the current depth buffer and conservative screen rectangles.

```ts
const cull = await createDepthPyramid(gpu, { size: depth.size, maxCount: 100000 });
frame(gpu, f => cull.encode(f, depth, bounds, count));
// cull.visible holds the first cull.total[0] indices in input order.
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| size | required | Width and height in pixels, each 1–4096. |
| maxCount | required | Capacity from 1 to 1,000,000. |

## Resize and cleanup
```ts
cull.resize(depth.size);
cull.dispose();
```
## Keep in mind
- Use an r32float colour copy once per frame; depth increases away from the camera, clear to one, ties survive.
- Pack eight floats per box: left, top, right, bottom (inclusive pixels), nearest depth, three zeros.
- `depthPyramidProjectBox` takes a world-to-clip matrix, box corners, size and minimum w; near crossings stay visible.
- For custom tests use `depthPyramidLevel`, `depthPyramidCells` and `depthPyramidVisible` with `cull.pyramid` and `cull.levels` after encoding, rebinding on resize.
- At 720p even cheap boxes pay for the whole pyramid: the first city took 8.65 ms vs 8.05 ms off, so prefer a cheap occluder pass and expensive draws.

## Check
`pnpm exec vitest run apps/docs/registry/depth-pyramid-culling`
