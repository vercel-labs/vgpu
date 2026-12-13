# spatial-hash-grid

Group nearby points so a particle only checks its own cell and the 26 around it.
The grid follows [Teschner et al. (2003)](https://matthias-research.github.io/pages/publications/tetraederCollision.pdf).

## Use
```wgsl
import { spatialHashCell, spatialHashGridStart, spatialHashGridStep } from "./spatial-hash-grid.wgsl";
let d = vec3u(32);
let start = spatialHashGridStart(spatialHashCell(p, d, 1.0));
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
- Bind grid.counts, grid.offsets and grid.indices after encode, once per frame.
- Points outside the box collect in edge cells; a crowded cell can still cost quadratic time.
- Check distance and skip yourself; order within each cell may change.
## Check
`pnpm exec vitest run apps/docs/registry/spatial-hash-grid`
