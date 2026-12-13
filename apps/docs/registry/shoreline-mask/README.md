# shoreline-mask

Shade wet banks, smooth a waterline and draw foam moving into shallow water.
This original mask takes heights you supply; no wave simulation is required.

## Use
```wgsl
import { ShorelineOptions, shorelineMask, shorelinePhase } from "./shoreline.wgsl";
@group(0) @binding(1) var<uniform> options: ShorelineOptions;
// Inside a fragment shader, before any divergent branch:
let depth = waterHeight - bedHeight;
let phase = shorelinePhase(options,time,offset);
let m = shorelineMask(options,depth,fwidth(depth),phase);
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
| spacing | 1.2 | Vertical metres between successive crests. |
| speed | 0.4 | Vertical metres per second; negative moves offshore. |

## Keep in mind
- Use lengths from 0.001 to 10000 and speed from −100 to 100.
- Supply seconds and a local offset in cycles; wrap long times before converting to f32.
- Supply zero footprint outside the fragment stage for a sharp boundary.
- Wetness is instantaneous, not a record of earlier waves.

## Check
```sh
pnpm exec vitest run apps/docs/registry/shoreline-mask
```
