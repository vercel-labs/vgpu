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
- Use an r32float colour target; call once per frame after rendering opaque occluders.
- Pack eight floats per instance: left, top, right, bottom, nearest depth, three zeros.
- Clip to the viewport first; for near-plane crossings use the entire viewport at depth zero.
- Depth increases away from the camera; clear empty pixels to one.
- Round the top left outwards and include the last covered pixel.
- Equal depth stays visible.

## Check
`pnpm exec vitest run apps/docs/registry/depth-pyramid-culling`
