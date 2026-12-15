# CDLOD terrain

Draw a height map with smaller triangles near the camera and smooth transitions in the distance.
Based on [Filip Strugar’s CDLOD paper](https://aggrobird.com/files/cdlod_latest.pdf).

## Use

```wgsl
import { cdlodMorph } from "./cdlod.wgsl";
// In a vertex shader, halfway through the transition:
let local = cdlodMorph(vec2u(3, 2), 14.0, vec2f(12, 16)); // (2.5, 2)
```

```ts
import { selectCdlod } from './cdlod';
const patches = selectCdlod([0, 28, 0], 1024, 6, [-16, 16]);
```

## Keep in mind

- Pass the camera in XYZ, square width centered at XZ zero, maximum split depth (0–20) and full height range in the same units.
- Draw an identical even number of cells per side on every patch, starting at `(patch.x, patch.z)` with spacing `patch.size / cells`.
- Pass integer grid indices, the original vertex’s 3D distance to the camera and `patch.band` to `cdlodMorph`, then sample height at the moved position.
- Use consistent height filtering across patches and reduce depth if the height range triggers a `RangeError`.
- Run selection again when the camera moves; the helper owns no GPU resources.

## Check

```sh
pnpm registry:check cdlod-terrain
```
