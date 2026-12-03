# gerstner-waves

Gives the position and the normal of a point on an ocean surface at a given time.
It follows Fournier and Reeves, ["A Simple Model of Ocean Waves"](https://doi.org/10.1145/15886.15894) (1986).

## Use
```wgsl
import { GerstnerWaves, gerstnerSample } from "./gerstner.wgsl";
@group(0) @binding(0) var<uniform> waves: GerstnerWaves;
let s = gerstnerSample(waves, p0, time); // p0: rest position (x, z); s.position, s.normal
```
```ts
import { DEFAULT_WAVES, gerstnerHeightAt, gerstnerUniform, prepareGerstner } from "./gerstner";
draw.set({ waves: gerstnerUniform({ waves: DEFAULT_WAVES }) });
const prepared = prepareGerstner({ waves: DEFAULT_WAVES });
const height = gerstnerHeightAt(prepared, worldX, worldZ, time); // water height at a world point
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `waves` | required | Up to 8 waves, each with `direction`, `wavelength` (metres) and `steepness` (0 to 1). |
| `gravity` | 9.81 | Wave speed. |
## Keep in mind
- Keep the steepness values adding up to 1 or less, or the crests loop. Nothing clamps them.
- `p0` is a rest position: points slide sideways as the waves pass, so use `gerstnerHeightAt` for the height at a world point.
- `gerstnerDisplacement(waves, p0, time)` returns only the offset from the rest position.
- `sampleGerstner` is the same formula on the CPU; call `prepareGerstner` once when sampling many points.
- At most 8 waves: more throws.
## Check
```sh
pnpm exec vitest run apps/docs/registry/gerstner-waves
```
