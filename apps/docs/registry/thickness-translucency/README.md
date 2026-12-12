# thickness-translucency

Make light shine through thin parts of a leaf, a blade or a piece of wax.
This follows [Barré-Brisebois and Bouchard (2011)](https://colinbarrebrisebois.com/wp-content/uploads/2022/06/gdc2011-approximatingtranslucency-1.pdf).

## Use
```wgsl
import { thicknessTranslucency, ThicknessTranslucencyParams } from "./thickness-translucency.wgsl";
@group(0) @binding(0) var<uniform> params: ThicknessTranslucencyParams;
// Inside the fragment shader:
let glow = thicknessTranslucency(normal, toLight, toEye, mask, params);
let color = reflected + lightColor * tint * glow;
```
```ts
import { thicknessTranslucencyUniform } from './thickness-translucency';
const params = thicknessTranslucencyUniform({ power: 3 });
material.set({ params });
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| distortion | 0.2 | How much the surface normal bends the light, from 0 to 1. |
| power | 4 | Higher positive values narrow the glow. |
| scale | 1 | Strength of the directional glow, zero or more. |
| ambient | 0.05 | Glow from all angles, zero or more. |

## Keep in mind
- Normalise all three directions in one space; light and eye directions point away from the surface.
- A mask of 0 means opaque and 1 means thin, not a distance in metres.
- Multiply by light and shadow in linear colour; the result can exceed 1.
- The card shows the same leaf without transmission on the left and with it on the right.

## Check
`pnpm exec vitest run apps/docs/registry/thickness-translucency`
