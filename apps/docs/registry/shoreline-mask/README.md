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

## Keep in mind
- Both options use vertical depth units (0.001 to 10000). Wetness is instantaneous.
- Use zero footprint outside a fragment shader for a sharp boundary.
- Foam includes water coverage. Multiply by noise in [0,1] to break up the edge without displacement.
- Update the uniform and shader together. Remove `spacing`, `speed`, the phase argument,
  `shorelinePhase` and `shorelineCrest` (including CPU twins). The CPU call is now
  `shorelineMaskCpu(options, depth, footprint)`.
- [US8878856B1, claim 23](https://patents.google.com/patent/US8878856B1/en#claims)
  is marked `unsure` for review in [meta.ts](./meta.ts).

## Check
```sh
pnpm exec vitest run apps/docs/registry/shoreline-mask
```
