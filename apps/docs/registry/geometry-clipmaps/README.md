# geometry-clipmaps

Draw the terrain underfoot with smaller triangles than the hills on the horizon.
Based on [Losasso and Hoppe (2004)](https://www.hhoppe.com/geomclipmap.pdf).

## Use
```wgsl
import { ClipmapGrid, clipmapVertex } from "./clipmap.wgsl";
@group(0) @binding(0) var<uniform> grid: ClipmapGrid;
// Inside the vertex shader, i is vertex_index.
let v = clipmapVertex(grid,i);
let position = vec3f(v.xz.x,altitude(v.xz),v.xz.y);
```
```ts
const mesh = createGeometryClipmaps(gpu);
const terrain = draw(gpu, { shader, vertices: mesh.vertices });
terrain.set({grid: mesh.uniform([x,z])});
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| levels | 8 | Each extra ring doubles the spacing (1 to 16). |
| size | 128 | Cells across each square, a multiple of four from 32 to 512. |

## Keep in mind
- Give the camera in finest grid cells, with y up and x and z within ±1048576.
- Project `v.relative` to avoid rounding the morph at world scale; rebase the camera before f32 conversion for large worlds.
- Unlike the paper, the smooth transition collapses horizontal positions instead of blending heights and stitching triangles.
- Use the same height for a shared position on both levels to avoid cracks.
- The default draw submits 204800 triangles including collapsed edges and owns no buffers.
- Dispose your draw and call `mesh.dispose()` when finished.

## Check
```sh
pnpm exec vitest run apps/docs/registry/geometry-clipmaps
```
