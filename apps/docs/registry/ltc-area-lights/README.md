# ltc-area-lights

Lights surfaces with rectangles and flat polygons, like softboxes and windows, with the right soft highlights and no noise.
It follows [Heitz, Dupuy, Hill and Neubelt (2016)](https://eheitzresearch.wordpress.com/415-2/).

## Use
```ts
import { createLtcTables } from "./ltc-area-lights";
const tables = createLtcTables(gpu); // bind tables.matrix, tables.amplitude, tables.sampler
```
```wgsl
import { LTC_IDENTITY, ltcInverseMatrix, ltcRectLight, ltcSpecularScale, ltcTableUv } from "./ltc-area-lights.wgsl";
let uv = ltcTableUv(roughness, saturate(dot(n, v)));
let minv = ltcInverseMatrix(textureSampleLevel(matrixTable, samp, uv, 0.0));
let spec = ltcRectLight(n, v, p, minv, centre, halfX, halfY, false) * ltcSpecularScale(textureSampleLevel(amplitudeTable, samp, uv, 0.0), f0);
let diff = ltcRectLight(n, v, p, LTC_IDENTITY, centre, halfX, halfY, false) * albedo;
let radiance = lightColor * (spec + diff);
```
## Keep in mind
- A light emits towards `cross(halfX, halfY)`, or for `ltcPolygonLight` the side where its vertices run counter-clockwise; pass `twoSided` for both.
- Polygons must be flat and convex, 3 to 8 vertices.
- There are no shadows: a light behind a sphere still lights what is in front of it.
- The fitted tables are close to GGX (within 7%) where the highlight falls, but at grazing views (75 to 85 degrees) smooth surfaces (roughness 0.4 or less) come out 24 to 77% too dark, and roughness 0.6 to 0.7 up to 20% too bright.
- `ltc-tables.ts` holds the authors' fitted tables under their BSD-style licence: keep its notice when you copy it.
- Line and disc lights are not included.
## Check
```sh
pnpm exec vitest run apps/docs/registry/ltc-area-lights
```
