# hosek-wilkie-sky

A clear daytime sky from one formula: the colour of the sky in any direction, for a sun from the horizon to overhead.
It follows [Hosek and Wilkie (2012)](https://cgg.mff.cuni.cz/projects/SkylightModelling/), with the authors' fitted RGB tables.

## Use
```wgsl
import { HosekWilkieSkyState, hosekWilkieSkyRadiance } from "./hosek-wilkie-sky.wgsl";
@group(0) @binding(0) var<uniform> sky: HosekWilkieSkyState;
let colour = hosekWilkieSkyRadiance(sky, dir); // dir: unit, from the eye into the sky, y up; linear sRGB
```
```ts
import { hosekWilkieSkyState } from "./hosek-wilkie-sky";
pass.set({ sky: hosekWilkieSkyState({ sunDirection: [0.6, 0.3, 0.2], turbidity: 3, albedo: 0.1 }) }); // again when the sun moves
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `sunDirection` | required | Vector towards the sun, y up; normalised for you. |
| `turbidity` | 3 | Haze, from 1 (mountain air) to 10 (hazy). |
| `albedo` | 0.1 | How much light the ground reflects, 0 to 1; one number or one per channel. |

## Keep in mind
- There is no sun disc: draw your own at `sunDirection` (sky-view-lut's `skyViewLutSunDisc` works).
- The sky is defined for a sun at or above the horizon; a sun below it is lifted onto it (the sky at sunset). For twilight, use sky-view-lut.
- Below the horizon, directions count as on it: cover the ground yourself.
- Values are in the tables' own units, about 290 times sky-view-lut's with `sunIlluminance` 1: set your exposure near 0.003 to 0.03.
- `hosek-wilkie-sky-data.ts` holds the authors' tables under a 3-clause BSD licence: keep the notice at its top when you copy it, and in your product's notices.
- Per pixel: a few `exp`, one `pow` and one `atan2`; one 176-byte uniform. `hosekWilkieSkyState` is CPU work: call it when the sun moves, not per pixel.

## Check
```sh
pnpm exec vitest run apps/docs/registry/hosek-wilkie-sky
```
