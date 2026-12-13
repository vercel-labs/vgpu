# spatial-hash-grid

Group nearby points so a particle only checks its own cell and the 26 around it.
This dense grid uses counting sort rather than the hash in [Teschner et al. (2003)](https://matthias-research.github.io/pages/publications/tetraederCollision.pdf).

## Use
```wgsl
import { SpatialHashGridParams, spatialHashCell, spatialHashGridStart, spatialHashGridStep } from "./spatial-hash-grid.wgsl";
@group(0) @binding(0) var<uniform> params: SpatialHashGridParams;
let d = params.dimensions;
let start = spatialHashGridStart(spatialHashCell(p, d, params.cellSize));
for (var i = 0u; i < 27u; i++) {
  let key = spatialHashGridStep(start, i, d);
  if (key >= arrayLength(&counts)) { continue; }
  // Visit indices[offsets[key] + k] for k from zero up to but not including counts[key].
}
```
```ts
const grid = await createSpatialHashGrid(gpu, { count: 100000, dimensions: [32,32,32] });
frame(gpu, f => grid.encode(f, positions)); // finite xyz padded to vec4f
```
## Options
| Name | Default | Meaning |
| --- | --- | --- |
| count | required | Number of points, up to 8,388,608. |
| dimensions | required | Cells per axis from zero, at most 16,776,960 cells in all. |
| cellSize | 1 | Cell width in world units, at least your search radius. |
## Resize and cleanup
```ts
grid.dispose(); // recreate for a new size
```
## Keep in mind
- Bind grid.params, grid.counts, grid.offsets and grid.indices after encode, once per frame.
- Keep points inside dimensions × cellSize: outside points crowd the edges and queries there can cost quadratic time.
- Check distance and skip yourself; order within a cell is unstable between builds, so never depend on it.
## Check
`pnpm exec vitest run apps/docs/registry/spatial-hash-grid`
