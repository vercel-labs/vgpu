# shoreline-mask

Shade wet banks, smooth a waterline and fade foam into deeper water.
This original mask takes heights you supply; no wave simulation is required.

## Use
```wgsl
import { ShorelineOptions, shorelineMask } from "./shoreline.wgsl";
@group(0) @binding(1) var<uniform> options: ShorelineOptions;
// Before branching: heights in metres, colours as linear vec3f.
let depth = waterHeight - bedHeight;
let m = shorelineMask(options,depth,fwidth(depth));
let bank = mix(drySand,wetSand,m.wet);
let color = mix(mix(bank,water,m.water),vec3f(1.0),m.foam);
```
```ts
import { shorelineUniform } from './shoreline';
shore.set({options: shorelineUniform()});
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| wetHeight | 0.6 | Metres of damp ground above the surface. |
| surfDepth | 3 | Metres of water where foam fades out. |

## Using the mask

Lengths are vertical, in the same units as depth (0.001 to 10000 for both options).
Use zero footprint outside a fragment shader for a sharp boundary. Wetness is instantaneous.
Foam is already weighted by water coverage. For a broken edge, multiply it by a
noise value in [0,1] before mixing colours. This does not displace the surface.

When updating a copy, remove `spacing`, `speed`, the phase argument and calls to
`shorelinePhase` and `shorelineCrest` (including CPU twins). Update the uniform
and shader together. `shorelineMaskCpu(options, depth, footprint)` uses the same fade.

## Screening

[US8878856B2, claim 23](https://patents.google.com/patent/US8878856B2/en#claims)
is recorded as `unsure` for review in [meta.ts](./meta.ts).

## Check
```sh
pnpm exec vitest run apps/docs/registry/shoreline-mask
```
