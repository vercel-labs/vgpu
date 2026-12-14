# view-dependent-tone-ramp

Fade detail with distance or light a rim without changing the direction of the light.
The second axis comes from [Barla, Thollot and Markosian (2006)](https://maverick.inria.fr/Publications/2006/BTM06a/x-toon.pdf).

## Use
```wgsl
import { BandedDiffuseBands, bandedDiffuseSoftness } from "../banded-diffuse-ramp/banded-diffuse-ramp.wgsl";
import { ToneRampMap, toneRampLookup, toneRampDetailOrientation } from "./view-dependent-tone-ramp.wgsl";
let low = BandedDiffuseBands(vec3f(.1,.4,.65),vec4f(1.,.96,.86,.79));
let high = BandedDiffuseBands(vec3f(.25,.5,.75),vec4f(.01,.12,.34,.66));
let map = ToneRampMap(low,high);
let d = toneRampDetailOrientation(dot(n,eye),.42);
let x = dot(n,light);
let tone = toneRampLookup(x,d,map,bandedDiffuseSoftness(x)+.15*bandedDiffuseSoftness(d));
```
## Keep in mind
- Read each row from shadow to light, with the first row at the silhouette.
- Brighten the shadow end of the first row for backlighting.
- Use `toneRampDetailDepth(z,nearZ,farZ)` and a flat first row to lose contrast in the distance.
- Measure all depths in the same positive units, with near less than far.
- Include the maximum boundary travel (here .15) times the detail footprint in the filter width.

## Check
```sh
pnpm exec vitest run apps/docs/registry/view-dependent-tone-ramp
```
