# banded-diffuse-ramp

Turn smooth lighting into flat tones without stair steps at their borders.
The colour row follows [Lake et al., section 3.1](https://markmark.net/npar/npar2000_lake_et_al.pdf).

## Use
```wgsl
import { BandedDiffuseBands, bandedDiffuse, bandedDiffuseSoftness } from "./banded-diffuse-ramp.wgsl";
let bands = BandedDiffuseBands(vec3f(.16,.54,.84), vec4f(0,.52,1,1));
let x = dot(normal, toLight);
let light = bandedDiffuse(x, bands, bandedDiffuseSoftness(x));
```
## Options
| bandedDiffuseUniform | Default | Meaning |
| --- | --- | --- |
| thresholds | [.25,.75,.9] | Three increasing boundaries from zero to one. |
| levels | [.2,.6,1,1] | Brightness on each side of those boundaries. |

## Keep in mind
- Use unit vectors pointing out of the surface and toward the light.
- Take derivatives before branching in the fragment shader, or supply a width yourself.
- Repeat the last brightness to remove a boundary.
- Use `bandedDiffuseRamp(x,row)` for four equal cells without filtering.

## Check
```sh
pnpm exec vitest run apps/docs/registry/banded-diffuse-ramp
```
