# shoreline-mask

Shade wet banks, smooth a waterline and draw foam moving into shallow water.
This original mask takes heights you supply; no wave simulation is required.

## Use
```wgsl
import { ShorelineOptions, shorelineMask, shorelinePhase } from "./shoreline.wgsl";
@group(0) @binding(1) var<uniform> options: ShorelineOptions;
// Before branching: heights in metres, time in seconds, offset in cycles, colours as linear vec3f.
let depth = waterHeight - bedHeight;
let phase = shorelinePhase(options,time,offset);
let span = length(vec2f(dpdx(depth),dpdy(depth))) + options.spacing*fwidth(offset);
let m = shorelineMask(options,depth,span,phase);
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
- On a 1:20 slope, 0.4 vertical m/s moves a crest 8 m/s along the beach.
- Supply zero footprint outside the fragment stage for a sharp boundary.
- Wetness is instantaneous; the ramps and crest fades approximate filtering, not exact pixel averages.

## Check
```sh
pnpm exec vitest run apps/docs/registry/shoreline-mask
```
