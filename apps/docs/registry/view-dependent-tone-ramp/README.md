# view-dependent-tone-ramp

Fade detail with distance or light a rim without changing the direction of the light.
The second axis comes from [Barla, Thollot and Markosian (2006)](https://maverick.inria.fr/Publications/2006/BTM06a/x-toon.pdf).

## Use
```wgsl
import { ToneRampMap, toneRampLookup, toneRampDetailOrientation } from "./view-dependent-tone-ramp.wgsl";
let map = ToneRampMap(vec4f(1.,.96,.86,.79),vec4f(.01,.12,.34,.66));
let d = toneRampDetailOrientation(dot(n,eye),.42);
let tone = toneRampLookup(dot(n,light),d,map);
```
## Keep in mind
- Read each row from shadow to light, with the first row at the silhouette.
- Brighten the shadow end of the first row for backlighting.
- Use `toneRampDetailDepth(z,nearZ,farZ)` and a flat first row to lose contrast in the distance.
- Measure all depths in the same positive units, with near less than far.
- The horizontal cells are hard; filter the coordinate separately for moving silhouettes.

## Check
```sh
pnpm exec vitest run apps/docs/registry/view-dependent-tone-ramp
```
